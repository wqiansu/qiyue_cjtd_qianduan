const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const distFile = path.join(root, 'dist', '前端悬浮球V1', 'index.js');
const checks = [];

function run(label, command, args, opts = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    // Prompt and receipt fixtures intentionally print complete messages. The
    // release gate only needs exit status; discard stdout for validators,
    // while capturing diagnostics for tsc/build so failures are actionable.
    stdio: opts.capture ? 'pipe' : 'ignore',
    shell: Boolean(opts.shell),
    encoding: opts.capture ? 'utf8' : undefined,
    maxBuffer: opts.capture ? 20 * 1024 * 1024 : undefined,
  });
  checks.push({ label, ok: result.status === 0, exitCode: result.status });
  if (result.status !== 0) {
    const detail = opts.capture
      ? [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n').trim().slice(0, 1200)
      : (result.error?.message || '');
    throw new Error(`${label} failed (exit ${result.status})${detail ? `\n${detail}` : ''}`);
  }
}

async function main() {
  const selfName = path.basename(__filename);
  const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  const pnpmOpts = { shell: process.platform === 'win32', capture: true };
  const validators = fs.readdirSync(path.join(root, 'scripts'))
    .filter(name => /^verify-floating-v1-.*\.cjs$/.test(name) && name !== selfName)
    .sort();
  for (const name of validators) run(name, process.execPath, [path.join(root, 'scripts', name)]);
  run('typescript', pnpmCmd, ['exec', 'tsc', '--noEmit'], pnpmOpts);
  run('world-boundary', process.execPath, [path.join(root, 'scripts', 'verify-world-app-api-boundary.cjs')]);
  run('production-build', pnpmCmd, ['build'], pnpmOpts);
  run('cdn', process.execPath, [path.join(root, 'scripts', 'check_cdn_imports.mjs')], { capture: true });

  if (!fs.existsSync(distFile)) throw new Error(`missing production artifact: ${distFile}`);
  const bytes = fs.readFileSync(distFile);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase();
  const artifact = { path: path.relative(root, distFile), bytes: bytes.length, sha256, checkedAt: new Date().toISOString() };
  const receipt = { kind: 'floating-v1-release-gate', version: 1, status: 'passed', validators: validators.length, checks, artifact };
  const outDir = path.join(root, 'tmp', 'release-gate');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `release-gate-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(outFile, `${JSON.stringify(receipt, null, 2)}\n`);
  console.log(`PASS V1 release gate: ${validators.length} validators + tsc + boundary + cdn + production build`);
  console.log(`ARTIFACT ${artifact.path} ${artifact.bytes} bytes sha256=${artifact.sha256}`);
  console.log(`RECEIPT ${path.relative(root, outFile)}`);
}

main().catch(error => {
  console.error(`FAIL V1 release gate: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

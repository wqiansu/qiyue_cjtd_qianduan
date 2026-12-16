/**
 * 大同层（《此间天地》伪 0 层沉浸式同层大前端）阶段 3 发布门禁验证脚本
 *
 * 校验项目：
 *   1. 离线单文件产物 dist/大同层/index.js 存在、非空、无 UTF-8 BOM、src/大同层 内无 index.html
 *   2. 外链分包产物 release/datongceng/fullscreen.mjs + chunks/*.mjs 全纯英文路径、无 BOM、无 localhost 硬编码
 *   3. 根目录 loader.js 存在、语法有效、含固定版本号、多 CDN 降级与 emergencyRestoreHost 兜底
 *   4. 零 Emoji 硬规：src/大同层/components/*.vue 模板层零 Emoji / 禁用装饰符号
 *   5. 边界护栏：src/大同层 不引用 Node 内置模块；临时对比文件 dist/preview-ab.html 已清理；src/前端悬浮球V1 无未提交修改
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const failures = [];
const warnings = [];

function check(cond, okMsg, failMsg) {
  if (cond) {
    console.log(`[PASS] ${okMsg}`);
  } else {
    console.error(`[FAIL] ${failMsg}`);
    failures.push(failMsg);
  }
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

// 1. 离线单文件产物与脚本目录规范
const offlineBundle = path.join(root, 'dist', '大同层', 'index.js');
const dtcSrcDir = path.join(root, 'src', '大同层');
check(
  !fs.existsSync(path.join(dtcSrcDir, 'index.html')),
  'src/大同层/ 未放置 index.html（符合脚本项目约定）',
  'src/大同层/ 存在 index.html，会破坏脚本项目构建模式',
);
check(
  fs.existsSync(offlineBundle) && fs.statSync(offlineBundle).size > 10000,
  `离线单文件产物存在：dist/大同层/index.js（${fs.existsSync(offlineBundle) ? formatKb(fs.statSync(offlineBundle).size) : '0'}）`,
  '缺少或异常的离线单文件产物 dist/大同层/index.js，请先运行 pnpm build',
);
if (fs.existsSync(offlineBundle)) {
  const content = fs.readFileSync(offlineBundle, 'utf-8');
  check(!content.includes('\uFEFF'), 'dist/大同层/index.js 无 UTF-8 BOM', 'dist/大同层/index.js 含 UTF-8 BOM');
  try {
    execFileSync(process.execPath, ['--check', offlineBundle], { stdio: 'pipe' });
    console.log('[PASS] dist/大同层/index.js Node 语法检查通过');
  } catch (err) {
    const msg = `dist/大同层/index.js 语法校验失败：${err.message}`;
    console.error(`[FAIL] ${msg}`);
    failures.push(msg);
  }
}

// 2. 外链分包产物（纯英文路径 + ESM chunk 分包）
const cdnDir = path.join(root, 'release', 'datongceng');
const cdnEntry = path.join(cdnDir, 'fullscreen.mjs');
const cdnChunksDir = path.join(cdnDir, 'chunks');
const cdnFiles = walkFiles(cdnDir);
const chunkFiles = walkFiles(cdnChunksDir).filter(f => f.endsWith('.mjs'));

check(
  fs.existsSync(cdnEntry) && fs.statSync(cdnEntry).size > 10000,
  `外链主入口存在：release/datongceng/fullscreen.mjs（${fs.existsSync(cdnEntry) ? formatKb(fs.statSync(cdnEntry).size) : '0'}）`,
  '缺少外链主入口 release/datongceng/fullscreen.mjs，请先运行 pnpm build',
);
check(
  chunkFiles.length >= 2,
  `外链按需分包生成 ${chunkFiles.length} 个异步 ESM chunk：${chunkFiles.map(f => `${path.basename(f)}(${formatKb(fs.statSync(f).size)})`).join(', ')}`,
  `外链按需分包数量不足（当前 ${chunkFiles.length} 个），请确认 defineAsyncComponent 与 webpack 分包配置`,
);

const nonAsciiPaths = cdnFiles
  .map(f => path.relative(root, f).replace(/\\/g, '/'))
  .filter(rel => !/^[\x20-\x7E]+$/.test(rel));
check(
  nonAsciiPaths.length === 0,
  `release/datongceng/ 下共 ${cdnFiles.length} 个文件，全部为纯英文 ASCII 路径`,
  `release/datongceng/ 存在非英文路径：${nonAsciiPaths.join(', ')}`,
);

let cdnHasBom = false;
let cdnHasLocalhost = false;
const cdnSyntaxFails = [];
for (const f of cdnFiles) {
  if (!/\.(m?js|css)$/.test(f)) continue;
  const txt = fs.readFileSync(f, 'utf-8');
  if (txt.includes('\uFEFF')) cdnHasBom = true;
  if (/localhost:5500|127\.0\.0\.1:5500/i.test(txt)) cdnHasLocalhost = true;
  if (/\.m?js$/.test(f)) {
    try {
      execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    } catch (err) {
      cdnSyntaxFails.push(`${path.basename(f)}: ${err.message}`);
    }
  }
}
check(!cdnHasBom, 'release/datongceng/ 全部产物无 UTF-8 BOM', 'release/datongceng/ 产物包含 UTF-8 BOM');
check(!cdnHasLocalhost, 'release/datongceng/ 无本地调试地址残留', 'release/datongceng/ 残留 localhost:5500 / 127.0.0.1:5500');
check(
  cdnSyntaxFails.length === 0,
  `release/datongceng/ 全部 ${cdnFiles.filter(f => /\.m?js$/.test(f)).length} 个 JS/MJS 产物 Node 语法检查通过`,
  `release/datongceng/ 存在语法错误：${cdnSyntaxFails.join('; ')}`,
);

// 3. 根目录 loader.js
const loaderFile = path.join(root, 'loader.js');
check(fs.existsSync(loaderFile), '根目录 loader.js 存在', '缺少根目录 loader.js');
if (fs.existsSync(loaderFile)) {
  const loaderSrc = fs.readFileSync(loaderFile, 'utf-8');
  check(
    /const\s+VERSION\s*=\s*['"]v\d+\.\d+\.\d+['"]/.test(loaderSrc),
    'loader.js 已锁定语义化发布版本号（VERSION）',
    'loader.js 未找到有效 VERSION = "vX.Y.Z" 锁版本配置',
  );
  check(
    loaderSrc.includes('testingcf.jsdelivr.net') && loaderSrc.includes('cdn.jsdelivr.net') && loaderSrc.includes('emergencyRestoreHost'),
    'loader.js 包含多 CDN 自动降级与原生界面紧急恢复兜底',
    'loader.js 缺少多 CDN 降级或 emergencyRestoreHost 兜底',
  );
  try {
    execFileSync(process.execPath, ['--check', loaderFile], { stdio: 'pipe' });
    console.log('[PASS] loader.js Node ESM 语法检查通过');
  } catch (err) {
    const msg = `loader.js 语法校验失败：${err.message}`;
    console.error(`[FAIL] ${msg}`);
    failures.push(msg);
  }
}

// 4. 零 Emoji 硬规检查（扫描 src/大同层/components/*.vue 模板段）
const compDir = path.join(dtcSrcDir, 'components');
const bannedSymbols = /[✦✧❖♡♥⚡♪\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const emojiHits = [];
for (const f of walkFiles(compDir).filter(x => x.endsWith('.vue'))) {
  const raw = fs.readFileSync(f, 'utf-8');
  const tplMatch = raw.match(/<template>([\s\S]*?)<\/template>/);
  const tpl = tplMatch ? tplMatch[1] : '';
  const hit = tpl.match(bannedSymbols);
  if (hit) emojiHits.push(`${path.basename(f)} -> "${hit[0]}"`);
}
check(
  emojiHits.length === 0,
  'src/大同层/components/*.vue 模板层 100% 零 Emoji / 零符号杂件',
  `发现违禁 Emoji/符号：${emojiHits.join('; ')}`,
);

// 5. 浏览器端安全边界 + 临时文件清理 + V1 保护
const nodeImportHits = [];
for (const f of walkFiles(dtcSrcDir).filter(x => /\.(ts|vue)$/.test(x))) {
  const txt = fs.readFileSync(f, 'utf-8');
  if (/from\s+['"](?:node:)?(?:fs|path|child_process|os|crypto)['"]/.test(txt)) {
    nodeImportHits.push(path.relative(root, f));
  }
}
check(
  nodeImportHits.length === 0,
  'src/大同层/ 无 Node.js 内置模块引用',
  `src/大同层/ 误引用 Node 内置模块：${nodeImportHits.join(', ')}`,
);

check(
  !fs.existsSync(path.join(root, 'dist', 'preview-ab.html')),
  '临时对比页 dist/preview-ab.html 已清理',
  '仍残留临时对比页 dist/preview-ab.html，请删除后再发布',
);

try {
  const v1Diff = execFileSync('git', ['diff', '--name-only', '--', 'src/前端悬浮球V1'], {
    cwd: root,
    encoding: 'utf-8',
  }).trim();
  check(
    v1Diff.length === 0,
    '受保护目录 src/前端悬浮球V1 零改动',
    `受保护目录 src/前端悬浮球V1 存在未授权改动：${v1Diff}`,
  );
} catch {
  warnings.push('无法执行 git diff 检查 src/前端悬浮球V1');
}

if (warnings.length) {
  for (const w of warnings) console.warn(`[WARN] ${w}`);
}

if (failures.length) {
  console.error(`\n[GATE FAILED] 共 ${failures.length} 项未通过。`);
  process.exit(1);
}

console.log('\n[GATE PASSED] 大同层阶段 3 双轨发布门禁全部通过。');

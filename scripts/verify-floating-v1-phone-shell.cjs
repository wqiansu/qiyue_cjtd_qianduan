const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const shell = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/lib/world/phone-shell.ts'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/modules/world/world-app.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/styles/01-legacy-base.css'), 'utf8');
const fab = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/Shell.vue'), 'utf8');

const checks = [
  ['phone shell exposes an explicit exit control', /data-phone-exit/.test(shell)],
  ['exit control has an accessible label', /aria-label="退出世界"/.test(shell)],
  ['exit handler is registered', /setPhoneExitHandler\(\(\) =>/.test(app)],
  ['exit click is excluded from drag start', /closest\('\[data-phone-exit\]'\)/.test(shell)],
  ['exit control is visibly styled', /\.th-phone-exit\s*\{/.test(css) && /z-index:12/.test(css)],
  ['floating ball has a normal click fallback', /@click\.stop="onBallClick"/.test(fab) && /function onBallClick\(\)/.test(fab)],
];
for (const [label, ok] of checks) {
  if (!ok) throw new Error(`FAIL ${label}`);
}
console.log(`phone shell exit contract: ok (${checks.length} checks)`);

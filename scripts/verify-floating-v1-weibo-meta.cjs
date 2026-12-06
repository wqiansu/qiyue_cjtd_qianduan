const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const v1 = path.join(root, 'src', '前端悬浮球V1');

// Verify all 5 retired orphan weibo/zui source files have been deleted from disk
const retiredFiles = [
  'modules/world/weibo.ts',
  'modules/world/zui.ts',
  'lib/world/weibo-store.ts',
  'lib/world/zui-store.ts',
  'lib/world/zui-prompts.ts',
];
for (const rel of retiredFiles) {
  assert.equal(fs.existsSync(path.join(v1, rel)), false, `retired orphan file must stay deleted: ${rel}`);
}

// Verify all 15 dead weibo.*/zui.* contracts and guidance entries have been removed
const contracts = fs.readFileSync(path.join(v1, 'lib/world/action-contracts.ts'), 'utf8');
assert.doesNotMatch(contracts, /['"](?:weibo|zui)\.[^'"]+['"]/, 'action-contracts.ts must not keep dead weibo/zui contracts');

const guidance = fs.readFileSync(path.join(v1, 'lib/world/action-prompt-guidance.ts'), 'utf8');
assert.doesNotMatch(guidance, /['"](?:weibo|zui)\.[^'"]+['"]/, 'action-prompt-guidance.ts must not keep dead weibo/zui guidance');

console.log('PASS retired weibo/zui cleanup: 5 orphan files and 15 dead contracts removed');

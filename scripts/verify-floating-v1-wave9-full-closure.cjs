const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const v1 = path.join(root, 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(v1, rel), 'utf8');

// 1. 5 orphan files & 15 dead weibo/zui contracts permanently gone
for (const rel of ['modules/world/weibo.ts', 'modules/world/zui.ts', 'lib/world/weibo-store.ts', 'lib/world/zui-store.ts', 'lib/world/zui-prompts.ts']) {
  assert.equal(fs.existsSync(path.join(v1, rel)), false, `orphan file must not exist: ${rel}`);
}
const contracts = read('lib/world/action-contracts.ts');
assert.doesNotMatch(contracts, /['"](?:weibo|zui)\.[^'"]+['"]/, 'dead weibo/zui contracts must stay removed');

// 2. Diary 4 prose actions + browser.page switched to plain-text prose
for (const id of ['diary.write', 'diary.ghost', 'diary.continue', 'diary.polish', 'browser.page']) {
  assert.match(contracts, new RegExp(`prose\\('${id.replace('.', '\\.')}'`), `${id} must use plain-text prose contract`);
}
assert.match(read('modules/world/diary.ts'), /function parsePlainDiaryOutput\(/, 'diary.ts must parse plain-text diary output');
assert.match(read('modules/world/browser.ts'), /function parsePlainBrowserPage\(/, 'browser.ts must parse plain-text browser page output');

// 3. All active apps unify primary backfeed button to 「带回主聊」 & zero legacy 「加注入」
for (const app of ['bili.ts', 'browser.ts', 'cal.ts', 'call.ts', 'diary.ts', 'evolution.ts', 'fanfan.ts', 'forum.ts', 'meituan.ts', 'red.ts', 'tangxin.ts', 'taobao.ts', 'theater.ts', 'wechat.ts', 'xmly.ts']) {
  const src = read(`modules/world/${app}`);
  const noComments = src.replace(/^\s*\/\/.*$/gm, '');
  assert.match(src, /带回主聊|backfeedToastText/, `${app} must use unified 带回主聊 backfeed`);
  assert.doesNotMatch(noComments, />[\s]*加注入|title="[^"]*加入注入暂存夹|thToast\('[^']*加入注入暂存夹|toast\('success',\s*'[^']*加入注入暂存夹/, `${app} must not keep legacy 加注入/加入注入暂存夹 UI strings`);
}

// 4. 5 narrative/form apps explicitly show global eco scope notice
for (const app of ['wechat.ts', 'theater.ts', 'evolution.ts', 'call.ts', 'wkb.ts']) {
  assert.match(read(`modules/world/${app}`), /renderEcoScopeNotice\(/, `${app} must render explicit eco scope notice`);
}

// 5. Main panel multi-bucket worldbook extraction merges into single request sharing <materials>
const aiSum = read('modules/ai-summarize.ts');
assert.match(aiSum, /function buildCombinedBucketsInput\(/, 'ai-summarize must build combined multi-bucket input');
assert.match(aiSum, /async function sendCombinedBuckets\(/, 'ai-summarize must execute single combined request for multi-bucket batches');

// 6. 3-layer settings convergence (Layer 1 settings-center <-> Layer 2 settings-app 'apps' <-> Layer 3 settings-scaffold jump bar)
assert.match(read('lib/settings-center.ts'), /'world-apps'/, 'Layer 1 settings-center must link directly to 15-app settings');
assert.match(read('modules/world/settings-app.ts'), /function appsPanel\(/, 'Layer 2 settings-app must expose 15-app overview panel');
assert.match(read('modules/world/settings-scaffold.ts'), /data-goto-unified-settings/, 'Layer 3 app settings scaffold must expose unified settings jump strip');

// 7. CSS slimming (0 @media max-width, !important well below 750)
const cssDir = path.join(v1, 'styles');
let totalImp = 0;
let totalMediaMaxW = 0;
for (const f of fs.readdirSync(cssDir).filter(x => x.endsWith('.css'))) {
  const txt = fs.readFileSync(path.join(cssDir, f), 'utf8');
  totalImp += (txt.match(/!important/g) || []).length;
  totalMediaMaxW += (txt.match(/@media[^{]*max-width/g) || []).length;
}
assert.equal(totalMediaMaxW, 0, 'all mobile @media max-width blocks must be removed');
assert.ok(totalImp <= 700, `CSS !important count should stay slim (<=700), got ${totalImp}`);

// 8. All 5 refactored giant files strictly under 2,000 lines
for (const rel of ['Shell.vue', 'modules/managed-modal.ts', 'modules/world/tangxin.ts', 'modules/world/evolution.ts', 'modules/world/wechat.ts']) {
  const count = read(rel).split('\n').length;
  assert.ok(count < 2000, `${rel} must remain modularized (<2000 lines), got ${count}`);
}

console.log('Wave 9 (Full audit closure: orphan/contract purge, plain-text diary/browser, unified backfeed, 5-app eco, single-call multi-bucket, 3-layer settings, CSS slim, 5 giant file splits) PASSED.');

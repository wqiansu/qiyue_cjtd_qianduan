'use strict';

// Offline wiring/lifecycle gate. It inspects maintained V1 sources only;
// it does not contact SillyTavern or an AI endpoint.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const WORLD = path.join(ROOT, 'src', '前端悬浮球V1', 'modules', 'world');
const read = file => fs.readFileSync(file, 'utf8');

const expectedApps = [
  'wechat', 'evolution', 'theater', 'forum', 'tangxin', 'call', 'bili',
  'red', 'cal', 'diary', 'browser', 'taobao', 'meituan', 'fanfan', 'xmly',
  'memory-center', 'wkb', 'settings-app',
];
const worldApp = read(path.join(WORLD, 'world-app.ts'));
for (const id of expectedApps) assert.match(worldApp, new RegExp(`import './${id}'`), `world desktop missing ${id}`);
assert.doesNotMatch(worldApp, /import '\.\/weibo'/, 'retired weibo must not be bundled in world-app.ts');
assert.doesNotMatch(worldApp, /import '\.\/zui'/, 'retired zui must not be bundled in world-app.ts');
assert.equal((worldApp.match(/import '\.\/[^']+'/g) || []).filter(x => !x.includes('world-app')).length >= expectedApps.length, true);
const desktopOpen = (worldApp.match(/data-world-open/g) || []).length;
assert.ok(desktopOpen >= 2, 'world desktop must render and handle app open controls');
assert.match(worldApp, /app\.open\(\)/);
assert.match(worldApp, /root\.addEventListener\('click'/);

const requiredGates = {
  fanfan: ['quest'],
  tangxin: ['recommend', 'host', 'order', 'link', 'luckyBag', 'hostProfile', 'settle'],
  theater: ['title', 'poster'],
  wechat: ['reply', 'proactive'],
};
for (const [app, features] of Object.entries(requiredGates)) {
  const source = read(path.join(WORLD, `${app}.ts`));
  for (const feature of features) {
    assert.match(source, new RegExp(`id: '${feature}'`), `${app} missing API feature ${feature}`);
    const gate = app === 'theater'
      ? `isFeatureOn\\(APP_ID, '${feature}'\\)`
      : `isFeatureOn\\('${app}', '${feature}'\\)`;
    assert.match(source, new RegExp(gate), `${app}.${feature} missing runtime gate`);
  }
}

const fanfan = read(path.join(WORLD, 'fanfan.ts'));
assert.match(fanfan, /data-fan-quest-find/);
assert.match(fanfan, /if \(!isFeatureOn\('fanfan', 'quest'\)\)/);

const theater = read(path.join(WORLD, 'theater.ts'));
assert.match(theater, /if \(isFeatureOn\(APP_ID, 'title'\)\)/);
assert.match(theater, /if \(!isFeatureOn\(APP_ID, 'poster'\)\)/);

const wechat = read(path.join(WORLD, 'wechat.ts'));
const groupCalls = [...wechat.matchAll(/groupReply\(\{([\s\S]*?)\}\);/g)].map(match => match[1]);
assert.ok(groupCalls.length >= 2, 'expected normal and proactive group reply paths');
for (const call of groupCalls) assert.match(call, /noMemory: getWxSettings\(\)\.memoryEnabled === false/);

for (const [app, settings] of [['fanfan', 'getFanSettings'], ['xmly', 'getXmSettings']]) {
  const source = read(path.join(WORLD, `${app}.ts`));
  assert.match(source, new RegExp(`wbGate: \\(\\) => ${settings}\\(\\)\\.syncEnabled === true && isFeatureOn\\('${app}', 'syncWb'\\)`));
}

const index = read(path.join(ROOT, 'src', '前端悬浮球V1', 'index.ts'));
assert.match(index, /reloadOnChatChange\(\)/);
assert.match(index, /app\?\.unmount\(\)/);
assert.match(index, /\$mount\?\.remove\(\)/);
assert.match(index, /styleHandle\?\.destroy\(\)/);
assert.match(index, /pagehide/);

const shell = read(path.join(ROOT, 'src', '前端悬浮球V1', 'Shell.vue'));
assert.match(shell, /onBallPointerDown/);
assert.match(shell, /onSnapResizeStart/);
assert.match(shell, /resetSnapSize/);
assert.match(shell, /pointerup|pointercancel/);

assert.match(worldApp, /openModal2\('世界'/);
assert.match(worldApp, /reset:\s*true/);
assert.match(worldApp, /setPhoneHomeHandler/);
assert.match(worldApp, /closeWorldApp/);

console.log(`PASS V1 wiring/lifecycle audit: ${expectedApps.length} apps, ${Object.values(requiredGates).flat().length} critical gates`);

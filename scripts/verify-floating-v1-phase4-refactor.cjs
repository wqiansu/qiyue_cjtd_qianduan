#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', '前端悬浮球V1');

function read(rel) {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

// 1. Categorized PC World Desktop & quick actions
const worldApp = read('modules/world/world-app.ts');
assert.match(worldApp, /DESK_GROUPS/, 'world-app.ts must define categorized DESK_GROUPS');
assert.match(worldApp, /私密通讯/, 'world-app.ts must include 私密通讯 section');
assert.match(worldApp, /公共舆论/, 'world-app.ts must include 公共舆论 section');
assert.match(worldApp, /影音直播/, 'world-app.ts must include 影音直播 section');
assert.match(worldApp, /生活与创作/, 'world-app.ts must include 生活与创作 section');
assert.match(worldApp, /data-world-open-tap/, 'world-app.ts desktop must provide direct Tap Console trigger');

// 2. Unified World Wallet wired into all 4 commerce/social stores
const walletStore = read('lib/world/wallet-store.ts');
assert.match(walletStore, /export function getWorldBalance/, 'wallet-store.ts must export getWorldBalance');
assert.match(walletStore, /export function adjustWorldBalance/, 'wallet-store.ts must export adjustWorldBalance');
assert.match(walletStore, /export function recordTangxinCoinExchange/, 'wallet-store.ts must export recordTangxinCoinExchange');

for (const rel of [
  'lib/world/meituan-store.ts',
  'lib/world/taobao-store.ts',
  'lib/world/wechat-store.ts',
]) {
  const code = read(rel);
  assert.match(code, /from '\.\/wallet-store'/, `${rel} must import unified wallet-store`);
}
const tangxinStore = read('lib/world/tangxin-store.ts');
assert.match(tangxinStore, /recordTangxinCoinExchange/, 'tangxin-store.ts must sync coin recharge with wallet-store');

// 3. Fanfan merged inline into Meituan and removed from standalone World Desktop registration
const fanfan = read('modules/world/fanfan.ts');
assert.match(fanfan, /export function mountFanfanInline/, 'fanfan.ts must export mountFanfanInline');
assert.doesNotMatch(fanfan, /registerWorldApp\s*\(/, 'fanfan.ts must not register as a standalone desktop app');

const meituan = read('modules/world/meituan.ts');
assert.match(meituan, /mountFanfanInline/, 'meituan.ts must mount Fanfan inline in Explore tab');
assert.match(meituan, /openMeituanExplore/, 'meituan.ts must expose openMeituanExplore');

// 4. Cross-app bridges: Tangxin->WeChat, Meituan->WeChat, Red->Taobao
const tangxin = read('modules/world/tangxin.ts');
assert.match(tangxin, /__th_world_wechat__\?\.pushExternalContact/, 'tangxin.ts must push accepted friends to WeChat');
assert.match(meituan, /__th_world_wechat__\?\.(?:pushContactMessage|pushExternalContact)/, 'meituan.ts feed-friend order must notify WeChat');
const red = read('modules/world/red.ts');
assert.match(red, /data-red-go-taobao/, 'red.ts goods card must link to Taobao');
assert.match(red, /openTaobaoSearch/, 'red.ts must invoke Taobao search bridge');
const taobao = read('modules/world/taobao.ts');
assert.match(taobao, /export function openTaobaoSearch/, 'taobao.ts must export openTaobaoSearch');

// 5. App slimming: Browser mock sub-app sites removed, Xmly live nav removed, eco sliders unified to 0-100
const browserStore = read('lib/world/browser-store.ts');
for (const dup of ['bbs.world', 'mall.world', 'video.world', 'map.world', 'music.world', 'silive.world']) {
  assert.ok(!browserStore.includes(`'${dup}'`), `browser-store.ts must not include duplicate mock site ${dup}`);
}
const xmly = read('modules/world/xmly.ts');
assert.doesNotMatch(xmly, /navBtn\('live'/, 'xmly.ts sidebar must not show duplicate voice-live tab');
assert.doesNotMatch(xmly, /data-xm-set-pushonlive/, 'xmly.ts must remove dead pushOnLive UI toggle');

for (const rel of ['modules/world/xmly.ts', 'modules/world/forum.ts', 'modules/world/cal.ts', 'modules/world/fanfan.ts']) {
  const code = read(rel);
  assert.doesNotMatch(code, /min="0"\s+max="5"/, `${rel} must unify eco slider range to 0-100 instead of 0-5`);
}

console.log('PASS phase4 refactor contracts (desktop groups, unified wallet, fanfan->meituan, cross-app bridges, slimming)');

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// 1. Unified wallet across all 5 spending/earning apps + desktop drawer
const walletStore = read('src/前端悬浮球V1/lib/world/wallet-store.ts');
assert.match(walletStore, /'red'/, 'wallet-store must support red source');
assert.match(walletStore, /export function withdrawTangxinCoinsToCash/, 'wallet-store must export Tangxin coin withdrawal');

const taobao = read('src/前端悬浮球V1/modules/world/taobao.ts');
assert.doesNotMatch(taobao, /store\.wallet\.balance/, 'taobao must read/write unified wallet, not legacy store.wallet.balance');

const meituanStore = read('src/前端悬浮球V1/lib/world/meituan-store.ts');
assert.match(meituanStore, /getWorldBalance/, 'meituan-store buyCoupon must check unified world wallet balance');

const wechat = read('src/前端悬浮球V1/modules/world/wechat.ts');
assert.match(wechat, /adjustWorldBalance/, 'wechat sendPay/claimPay must transact against unified world wallet');

const red = read('src/前端悬浮球V1/modules/world/red.ts');
assert.match(red, /adjustWorldBalance/, 'red genTouliu must deduct real cash from unified world wallet');

const tangxin = read('src/前端悬浮球V1/modules/world/tangxin.ts');
assert.match(tangxin, /data-my-withdraw/, 'tangxin must expose coin withdrawal to unified world wallet');
assert.match(tangxin, /withdrawTangxinCoinsToCash/, 'tangxin must call withdrawTangxinCoinsToCash');

const worldApp = read('src/前端悬浮球V1/modules/world/world-app.ts');
assert.match(worldApp, /data-world-open-wallet/, 'world desktop hero must render unified wallet chip');
assert.match(worldApp, /data-world-open-clock/, 'world desktop hero must render clickable clock calibration');
assert.match(worldApp, /readUnifiedWorldTime/, 'world desktop must read unified world clock');

// 2. Unified World Clock reader
const worldClock = read('src/前端悬浮球V1/lib/world/world-clock.ts');
assert.match(worldClock, /export function readUnifiedWorldTime/, 'world-clock must export readUnifiedWorldTime');
const phoneShell = read('src/前端悬浮球V1/lib/world/phone-shell.ts');
assert.match(phoneShell, /readUnifiedWorldTime/, 'phone-shell top status pill must use readUnifiedWorldTime');

// 3. Unified API pool, simplified Appearance, complete Prompt Pack + persona dirty guard
const worldApi = read('src/前端悬浮球V1/lib/world/world-api.ts');
assert.match(worldApi, /_th_api_active_v1/, 'world-api must sync active preset with main panel');
const apiSettings = read('src/前端悬浮球V1/modules/api-settings.ts');
assert.match(apiSettings, /_th_world_api_active_v1/, 'api-settings must sync active preset to world-api');
const settingsApp = read('src/前端悬浮球V1/modules/world/settings-app.ts');
assert.doesNotMatch(settingsApp, /完全独立/, 'settings-app must not claim API is completely independent');
assert.doesNotMatch(settingsApp, /data-api-import/, 'settings-app must remove redundant import-from-statusbar button');

const appearance = read('src/前端悬浮球V1/modules/appearance-settings.ts');
assert.match(appearance, /class="th-ap-adv"/, 'appearance-settings must fold advanced fine-tuning controls');
assert.match(appearance, /data-ap-ballskin/, 'appearance-settings must expose floating ball skin');

const promptSettings = read('src/前端悬浮球V1/modules/prompt-settings.ts');
assert.doesNotMatch(promptSettings, /getPersonaList|openPersonaEditor/, 'API persona must be removed from prompt-settings');
assert.match(promptSettings, /<optgroup label=/, 'prompt style selector must group styles with optgroup');

// 4. PC Tap Console single control + no silent worldbook deletion + bypassGate parity
const appSettings = read('src/前端悬浮球V1/modules/world/world-app-settings.ts');
assert.match(appSettings, /previewAppWorldbookSegments\(appId,\s*\{\s*bypassGate:\s*true\s*\}\)/, 'app settings WB preview must pass bypassGate: true');
assert.match(appSettings, /commitAppWorldbookSegments\(appId,\s*pending\.preview,\s*\{\s*bypassGate:\s*true\s*\}\)/, 'app settings WB commit must pass bypassGate: true');
assert.doesNotMatch(appSettings, /void removeWorldbookSegment\(/, 'unchecking or switching mode must not silently delete worldbook entries');

const injectTap = read('src/前端悬浮球V1/lib/world/inject-tap.ts');
assert.match(injectTap, /data-tap-envsave/, 'PC tap console must support per-segment envelope editing');
assert.match(injectTap, /data-tap-wbcfg-save/, 'PC tap console must support per-app worldbook write settings');

const shellVue = read('src/前端悬浮球V1/Shell.vue');
assert.match(shellVue, /data-tap-envsave/, 'Shell.vue must handle tap envelope save');
assert.match(shellVue, /data-tap-wbcfg-save/, 'Shell.vue must handle tap worldbook config save');

console.log('Wave 2 unified sources & tap console checks passed.');

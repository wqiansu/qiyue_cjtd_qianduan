'use strict';

// Wave 5.5 Closure Verification Gate:
// Covers every P0/P1 audit finding and missed-item closure across Wave 1-5.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'src', '前端悬浮球V1');
function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

// 1. P0-1: WeChat cross-app contact messaging bridge
const wechat = read('modules/world/wechat.ts');
assert.match(wechat, /export function pushContactMessage\(/, 'wechat must export pushContactMessage');
assert.match(wechat, /__th_world_wechat__\s*=\s*\{\s*openWechat,\s*pushExternalContact,\s*pushContactMessage\s*\}/, 'wechat must expose pushContactMessage on window bridge');
assert.doesNotMatch(wechat, /哪位角色发动态？（输入序号）/, 'wechat must remove leftover numbered prompt wording');

const taobao = read('modules/world/taobao.ts');
assert.match(taobao, /pushContactMessage\?\.\(\{/, 'taobao gift must call pushContactMessage with structured opts');
assert.doesNotMatch(taobao, /pushExternalContact\?\.\(giftContact\.id,/, 'taobao must not pass positional strings to pushExternalContact');
assert.doesNotMatch(taobao, /getTbSettings\(\)\.balance/, 'taobao clearAll must not read stale local balance');
assert.match(taobao, /title:\s*'单品立即购买'/, 'taobao buynow must support direct single-item checkout');
assert.match(taobao, /pitches:\s*\[/, 'taobao genLive must seed initial host pitch & danmu');

const meituan = read('modules/world/meituan.ts');
assert.match(meituan, /pushContactMessage\?\.\(\{/, 'meituan feed must call pushContactMessage');
assert.doesNotMatch(meituan, /firstMsg:/, 'meituan must not use nonexistent firstMsg key');

const fanfan = read('modules/world/fanfan.ts');
assert.match(fanfan, /pushContactMessage\?\.\(\{/, 'fanfan buddy invite must call pushContactMessage');
assert.doesNotMatch(fanfan, /firstMsg:/, 'fanfan must not use nonexistent firstMsg key');

// 2. P0-2: Calendar cross-app calPushEvent & valid CAL_MEMO_TYPES
assert.doesNotMatch(fanfan, /type:\s*'appointment'/, 'fanfan must not write invalid appointment cal type');
assert.match(fanfan, /calPushEvent\?\.\(\{[\s\S]*?type:\s*'tryst'/, 'fanfan must push tryst via calPushEvent');
assert.doesNotMatch(wechat, /type:\s*'appointment'/, 'wechat must not write invalid appointment cal type');
assert.match(wechat, /calPushEvent\(\{[\s\S]*?type:\s*'tryst'/, 'wechat must push tryst via calPushEvent');

const pulse = read('lib/world/world-pulse.ts');
assert.doesNotMatch(pulse, /type:\s*'todo'/, 'world-pulse must not write invalid todo cal type');

const evo = read('modules/world/evolution.ts');
assert.match(evo, /calPushEvent\(\{[\s\S]*?type:\s*'world'/, 'evolution must push world events to Calendar via calPushEvent');

// 3. P1-1: Retired apps hidden from Auto Trigger Overview & Inject Tap
const settingsApp = read('modules/world/settings-app.ts');
assert.match(settingsApp, /RETIRED_AUTO_APPS\s*=\s*new Set\(\['fanfan',\s*'weibo',\s*'zui',\s*'xmly'\]\)/, 'settings-app autoPanel must hide retired merged apps');

const injectTap = read('lib/world/inject-tap.ts');
assert.match(injectTap, /RETIRED_TAP_APPS\s*=\s*new Set\(\['weibo',\s*'zui'\]\)/, 'inject-tap must hide retired weibo/zui unless checked');
assert.match(injectTap, /MERGED_APP_LABELS/, 'inject-tap must label merged fanfan/xmly cleanly');

// 4. P1-2: wbGate consistency (default OFF -> === true)
assert.match(wechat, /wbGate:\s*\(\)\s*=>\s*getWxSettings\(\)\.syncEnabled === true/, 'wechat wbGate must default OFF via === true');

// 5. P1-3: Embedded Fanfan & Xmly share host eco sliders & support Enter key
assert.match(fanfan, /getMtSettings\(\)\.ecoErotic/, 'fanfan inline must read Meituan ecoErotic');
assert.match(fanfan, /addEventListener\('keydown'/, 'fanfan must support Enter keydown');
const xmly = read('modules/world/xmly.ts');
assert.match(xmly, /getTxSettings\(\)\.ecoErotic/, 'xmly embedded must read Tangxin ecoErotic');
assert.match(xmly, /hostEl\.addEventListener\('keydown'/, 'xmly embedded host must bind keydown for Enter search/comment');

// 6. Wave 4 & 5 closure items
const forum = read('modules/world/forum.ts');
assert.match(forum, /root\.addEventListener\('keydown'/, 'forum must support Enter keydown on reply & search');

const callMod = read('modules/world/call.ts');
assert.match(callMod, /data-cl-line-stash/, 'call must support stashing a single call line');
assert.match(callMod, /addToStash\('call'/, 'call line stash must call addToStash');

const theaterStore = read('lib/world/theater-store.ts');
assert.doesNotMatch(theaterStore, /\bactsPerRun\b|\binjectDefault\b/, 'theater-store must remove unused dead fields actsPerRun & injectDefault');

const cal = read('modules/world/cal.ts');
assert.match(cal, /const normCmp =/, 'cal saveMemoDraft must use key-order-independent comparison');

const diary = read('modules/world/diary.ts');
assert.doesNotMatch(diary, /function sidebarRailHtml\(/, 'diary must collapse cramped 4-column rail into spacious 3-column layout');

const red = read('modules/world/red.ts');
assert.match(red, /readUnifiedWorldTime\(\)\.location/, 'red nearbyPlace must fall back to unified world location');

console.log('PASS wave5.5 closure: all P0/P1 bridges, retired-app filters, shared eco, and Wave 4-5 gaps verified');

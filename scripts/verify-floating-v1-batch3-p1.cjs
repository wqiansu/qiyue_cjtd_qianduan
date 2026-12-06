'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const v1 = path.join(root, 'src', '前端悬浮球V1');

function read(rel) {
  return fs.readFileSync(path.join(v1, rel), 'utf8');
}

// 1. P1-12: 5 apps use getTavernFloorCount() instead of broken no-arg getChatMessages()
for (const app of ['meituan.ts', 'taobao.ts', 'browser.ts', 'diary.ts', 'cal.ts']) {
  const src = read(`modules/world/${app}`);
  assert.doesNotMatch(src, /getChatMessages\?\.\(\)/, `${app} must not call getChatMessages() with no args`);
  assert.match(src, /\bgetTavernFloorCount\(\)/, `${app} must use getTavernFloorCount()`);
}

// 2. P1-13 & P1-14: call.ts passes text (not message) to pushContactMessage & preserves incoming userText
const callSrc = read('modules/world/call.ts');
assert.doesNotMatch(callSrc, /pushContactMessage\?\.\(\{[^}]*\bmessage:/, 'call.ts must pass text, not message, to pushContactMessage');
assert.match(callSrc, /userText:\s*firstTurn\s*\?\s*\(userText \|\| '（我拨通了你的电话）'\)\s*:\s*userText/, 'call.ts must preserve incoming call userText');

// 3. P1-15: wechat.ts includes [data-wx-tocal] in isOp
const wxSrc = read('modules/world/wechat.ts');
assert.match(wxSrc, /isOp = !!t\.closest\([^\n]*\[data-wx-tocal\]/, 'wechat.ts isOp must include [data-wx-tocal]');

// 4. P1-16: bili.ts & red.ts check child buttons BEFORE parent card selectors
const biliSrc = read('modules/world/bili.ts');
const bUrge = biliSrc.indexOf("t.closest('[data-bili-urge]')");
const bFollow = biliSrc.indexOf("t.closest('[data-bili-follow]')");
const bUp = biliSrc.indexOf("t.closest('[data-bili-up]')");
const bOpen = biliSrc.indexOf("t.closest('[data-bili-open]')");
assert.ok(bUrge > 0 && bFollow > 0 && bUp > bFollow && bOpen > bUp, 'bili.ts click delegation must handle urge/follow -> up -> open');

const redSrc = read('modules/world/red.ts');
const rFollow = redSrc.indexOf("t.closest('[data-red-follow]')");
const rBlogger = redSrc.indexOf("t.closest('[data-red-blogger]')");
const rOpen = redSrc.indexOf("t.closest('[data-red-open]')");
assert.ok(rFollow > 0 && rBlogger > rFollow && rOpen > rBlogger, 'red.ts click delegation must handle follow -> blogger -> open');
assert.match(redSrc, /pairs\[idx\]\?\.rawComments/, 'red.ts genFeed must pair comments before filtering notes');

// 5. P1-17 & P1-18: xmly embedded shell classes + tangxin hostRef lookup
const xmlySrc = read('modules/world/xmly.ts');
assert.match(xmlySrc, /class="thw-app thw-xmly-app2 thw-xmly-embed/, 'xmlyEmbeddedHtml must include .thw-xmly-app2 and theme/detail classes');
const txSrc = read('modules/world/tangxin.ts');
assert.match(txSrc, /hostRef:\s*matched \? `contact:\$\{matched\.id\}` : undefined/, 'openTangxinForHost must link contact hostRef');

// 6. P1-20, P1-21, P1-22: wkb reroll library item, map minimap click & custom places back button, memory-center peBox
const wkbSrc = read('modules/world/wkb.ts');
assert.match(wkbSrc, /inCands[\s\S]*?:\s*\[cands\[0\],\s*\.\.\._candidates\]/, 'wkb.ts reroll on library product must prepend candidate instead of dropping it');
const mapSrc = read('modules/world/map-modal.ts');
assert.match(mapSrc, /closest\?\.\('\.mk-mini'\)/, 'map-modal.ts must handle minimap click-to-pan');
assert.match(mapSrc, /data-cp-back/, 'map-modal.ts custom places panel must provide a back-to-map button');
const memSrc = read('modules/world/memory-center.ts');
assert.match(memSrc, /confirmPromptDraftDiscard\(peBox,\s*pid/, 'memory-center.ts prompt reset must check peBox, not rootEl()');

// 7. P1-23 ~ P1-28 & P1-30: managed-modal revive, ai-refine order, appearance state & __doc, variable-review, api-settings, browser/diary, npc avatar rename
const mmSrc = read('modules/managed-modal.ts');
assert.match(mmSrc, /revive:\s*mountEditModal/, 'openManagedEditModal revive must re-mount edit modal HTML');
const refineSrc = read('modules/ai-refine.ts');
const closeIdx = refineSrc.indexOf('closeModal2();', refineSrc.indexOf('#th-refine-fill'));
const applyIdx = refineSrc.indexOf('opts?.onApplyDraft?.(val);', refineSrc.indexOf('#th-refine-fill'));
assert.ok(closeIdx > 0 && applyIdx > closeIdx, 'ai-refine fill must closeModal2() before onApplyDraft');

const apSrc = read('modules/appearance-settings.ts');
assert.match(apSrc, /let _apState:/, 'appearance-settings must use mutable _apState instead of stale first-open closure');
assert.doesNotMatch(apSrc, /document\.querySelector\('\.th-phone'\)/, 'appearance-settings must query __doc for .th-phone');

const vrSrc = read('lib/variable-review.ts');
assert.match(vrSrc, /snapshotQueue\.push\(\{[\s\S]*?snapshotQueue\.slice\(-SNAPSHOT_MAX\)/, 'restoreSnapshot must push safety backup to tail');
assert.doesNotMatch(vrSrc, /_get\(newObj,\s*k\)/, 'variable-review walk must not use lodash _.get on raw keys with dots');

const apiSrc = read('modules/api-settings.ts');
assert.match(apiSrc, /const targetName = st\.aiPresetName \|\| st\.active/, 'api-settings env-test must ping aiPresetName/active');

const sbSrc = read('status-bar-init.ts');
assert.match(sbSrc, /const oldNpcKey = 'npc:' \+ oldName;/, 'NPC rename must migrate npc: prefixed avatar key');
assert.match(sbSrc, /portalImageOverlayToBody\(\)/, 'status-bar-init must portal .th-image-overlay to body');

const brwSrc = read('modules/world/browser.ts');
assert.match(brwSrc, /promptId:\s*'browser\.feed'/, 'browser refreshFeed must pass promptId: browser.feed');
assert.match(brwSrc, /ENTITY_LABEL\[e\.type\] \|\|/, 'browser entityInspector must guard unknown e.type');

const diarySrc = read('modules/world/diary.ts');
assert.match(diarySrc, /moodOf\(e\.mood\)\?\.emoji/, 'diary itemRow must guard unknown mood');

// 8. P1-29: Security XSS & safeCssUrl
assert.match(redSrc, /\$\{esc\(c\.name\)\}/, 'red.ts must escape custom category names');
assert.match(biliSrc, /\$\{esc\(p\.name\)\}/, 'bili.ts must escape custom partition names');
for (const file of ['modules/world/red.ts', 'modules/world/bili.ts', 'modules/world/taobao.ts', 'modules/world/settings-app.ts']) {
  assert.doesNotMatch(read(file), /background-image:url\('\$\{escAttr\(/, `${file} must use safeCssUrl instead of escAttr in CSS url()`);
}

// 9. P1-31 ~ P1-33: CSS fixes
const css01 = read('styles/01-legacy-base.css');
assert.doesNotMatch(css01, /z-index:\s*2147483600/, '.th-ai-entry-preview must not use z-index 2147483600');
assert.match(css01, /\.th-tap-modal :where\(input\[type="text"/, '01-legacy-base.css must guard .th-tap-modal inputs against dark host');
assert.match(css01, /\.th-dlg-overlay :where\(input\[type="text"/, '01-legacy-base.css must guard .th-dlg-overlay inputs against dark host');

const css06 = read('styles/06-world-apps-and-settings.css');
assert.doesNotMatch(css06, /var\(--a(?:-(?:soft|ink|line))?\)/, '06-world-apps-and-settings.css must not reference undefined --a* CSS vars');
assert.match(css06, /\.thw-evo-hub \.thw-btn\.thw-evo-hub-socialbtn/, 'socialbtn specificity must beat .thw-evo-hub .thw-btn');

const css07 = read('styles/07-appearance-bindings.css');
assert.match(css07, /\.thw-btn-primary:not\(\.thw-evo-hub-pulsebtn\)/, 'Layer 7 must exempt .thw-evo-hub-pulsebtn from pink !important override');

console.log('PASS batch3-p1: 5-app auto-triggers + bridges/clicks + map/wkb/browser/diary + modals/review/api + XSS/safeCssUrl + 4 CSS P1s');

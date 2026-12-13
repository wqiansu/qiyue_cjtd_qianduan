'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../src/前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// 1. Shell.vue must not reference removed tapPinned/tapCloseTimer and must not force !important width over zoom
const shell = read('Shell.vue');
assert.doesNotMatch(shell, /\btapPinned\b|\btapCloseTimer\b/, 'Shell.vue must not reference removed tapPinned/tapCloseTimer');
assert.doesNotMatch(shell, /\.th-fab-panel-body\s+:deep\(\.th-status-wrapper\)\s*\{[^}]*width:\s*100%\s*!important/, 'Shell.vue must not override appearance zoom width compensation');

// 2. PW Round embedded font must be first in FONT_DISPLAY.round
const appearance = read('modules/appearance-settings.ts');
assert.match(appearance, /round:\s*'"PW Round",\s*"ChillRoundF"/, 'FONT_DISPLAY.round must include embedded "PW Round" font');

// 3. Appearance CSS selector must target .th-phone-screen/.th-phone-frame directly (not inverted under .thw-app)
const apCss = read('styles/07-appearance-bindings.css');
assert.doesNotMatch(apCss, /\.thw-app\s+\.th-phone-screen/, 'appearance CSS must not invert .thw-app > .th-phone-screen selector');
assert.match(apCss, /\.th-phone-screen,\s*\r?\n\.th-phone-frame\s*\{/, 'appearance CSS must style .th-phone-screen/.th-phone-frame');

// 3b. Phase 2 CSS 7-layer stack & single-source :root --pw-* token scope (no descendant shadowing)
const tokensCss = read('styles/02-tokens.css');
assert.match(tokensCss, /^:root\s*\{/m, 'tokens CSS must declare default --pw-* tokens on :root');
assert.doesNotMatch(tokensCss, /:where\(:root,[^)]*\.th-modal[^)]*\)\s*\{\s*--pw-/, 'tokens CSS must not shadow :root --pw-* tokens on descendant roots');
assert.match(tokensCss, /--pw-font-display:\s*"PW Round"/, 'tokens CSS must default display font to "PW Round"');
assert.equal(fs.existsSync(path.join(root, 'status-bar.css')), false, 'legacy fragmented status-bar.css should be consolidated into styles/');

// 4. Full pack export must export V2 prompt composer keys (not legacy V1)
const initMgr = read('modules/init-manager.ts');
assert.match(initMgr, /_th_prompt_composer_v2_summary/, 'init-manager full pack must export v2 summary composer');
assert.match(initMgr, /_th_prompt_composer_v2_world/, 'init-manager full pack must export v2 world composer');
assert.match(initMgr, /_th_prompt_composer_v2_shared/, 'init-manager full pack must export v2 shared composer');
assert.doesNotMatch(initMgr, /_th_prompt_composer_v1_/, 'init-manager full pack must not export obsolete v1 composer keys');

// 5. World pulse auto trigger must respect global autoStop via shouldAutoTrigger
const pulse = read('lib/world/world-pulse.ts');
assert.match(pulse, /if\s*\(!shouldAutoTrigger\('world-pulse'\)\)\s*return\s+false/, 'maybeAutoPulse must respect global emergency stop');

// 6. World clock day input max must be 31 (real Gregorian calendar)
const setApp = read('modules/world/settings-app.ts');
assert.match(setApp, /max="31"[^>]*thw-set-clk-d/, 'world clock day max must be 31');
assert.doesNotMatch(setApp, /resource-package-ui/, 'unused desktop resource package must be removed from settings-app');

// 7. Managed tags must preserve multi-tags instead of overwriting
const managedStore = read('lib/managed-store.ts');
assert.doesNotMatch(managedStore, /items\[itemName\]\.tags\s*=\s*tagName\s*\?\s*\[tagName\]\s*:\s*\[\]/, 'addItemTag must append rather than overwrite existing tags');

// 8. Unused resource-package files must be absent
assert.equal(fs.existsSync(path.join(root, 'lib/world/resource-package.ts')), false, 'resource-package.ts should be removed');
assert.equal(fs.existsSync(path.join(root, 'modules/world/resource-package-ui.ts')), false, 'resource-package-ui.ts should be removed');

console.log('phase1 baseline: font, shell, appearance CSS, V2 pack keys, pulse autoStop, clock max, multi-tag & cleanup passed');

#!/usr/bin/env node
'use strict';

// Wave 6 closure gate: verifies all previously half-done / deferred refactor items are truly completed:
// 1. Retired weibo/zui completely detached from bundle (world-app, world-pulse, settings-app) + forum compat bridge
// 2. Dead .thw-zui-* CSS rules stripped while shared .thw-wb-sheet*/form* primitives remain intact
// 3. world-genres merged into world-pack single source of truth (no duplicate genre dropdown in evolution)
// 4. Main panel topbar collapsed into unified .th-btn-assets + Appearance center unifies tablet theme & wallpaper
// 5. wkb, call, tangxin, wechat all unified onto settings-scaffold (scaffoldViewHtml + scaffoldHandleNav)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(SRC, rel), 'utf8');

// 1. Retired weibo/zui unbundled + forum compat bridge
const worldApp = read('modules/world/world-app.ts');
const worldPulse = read('lib/world/world-pulse.ts');
const settingsApp = read('modules/world/settings-app.ts');
const forum = read('modules/world/forum.ts');
assert.doesNotMatch(worldApp, /import '\.\/(?:weibo|zui)'/, 'world-app.ts must not import retired weibo/zui');
assert.doesNotMatch(worldPulse, /weibo-store/, 'world-pulse.ts must not import retired weibo-store');
assert.doesNotMatch(settingsApp, /weibo-store|zui-store/, 'settings-app.ts must not import retired weibo/zui stores');
assert.match(forum, /__th_world_weibo__\s*=/, 'forum.ts must provide backward-compatible __th_world_weibo__ bridge');

// 2. Dead CSS cleaned, active shared primitives preserved
const stripCssComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css01 = stripCssComments(read('styles/01-legacy-base.css'));
const css06 = stripCssComments(read('styles/06-world-apps-and-settings.css'));
assert.doesNotMatch(css01, /\.thw-zui-/, '01-legacy-base.css must remove dead .thw-zui-* rules');
assert.doesNotMatch(css06, /\.thw-zui-/, '06-world-apps-and-settings.css must remove dead .thw-zui-* rules');
assert.match(css01, /\.thw-wb-sheet/, '01-legacy-base.css must preserve shared .thw-wb-sheet primitives');

// 3. world-genres merged into world-pack single source of truth
const worldPack = read('lib/world/world-pack.ts');
const evo = read('modules/world/evolution.ts');
assert.match(worldPack, /export function getActiveGenreKey/, 'world-pack.ts must export getActiveGenreKey');
assert.match(worldPack, /export function setActiveGenreKey/, 'world-pack.ts must export setActiveGenreKey');
assert.match(worldPack, /export function buildUnifiedGenreBlock/, 'world-pack.ts must export buildUnifiedGenreBlock');
assert.match(settingsApp, /thw-set-wgenre-sel/, 'settings-app.ts must host unified 13-genre selector under WorldPack');
assert.doesNotMatch(evo, /class="th-evo-field th-evo-s-genre"/, 'evolution.ts must remove duplicate genre dropdown');
assert.match(evo, /buildUnifiedGenreBlock/, 'evolution.ts must consume buildUnifiedGenreBlock from world-pack');

// 4. Main panel topbar slimmed & global appearance unified
const statusHtml = read('status-bar.html');
const statusInit = read('status-bar-init.ts');
const appearance = read('modules/appearance-settings.ts');
assert.match(statusHtml, /th-btn-assets/, 'status-bar.html must consolidate asset library into .th-btn-assets');
assert.doesNotMatch(statusHtml, /th-btn-events|th-btn-dlcs|th-btn-stash/, 'status-bar.html must remove redundant separate event/dlc/stash topbar icons');
assert.match(statusInit, /qs\('\.th-btn-assets'\)/, 'status-bar-init.ts must bind .th-btn-assets');
assert.match(appearance, /data-ap-wtheme/, 'appearance-settings.ts must unify world tablet atmosphere themes');
assert.match(appearance, /data-ap-wall-save/, 'appearance-settings.ts must unify custom world desktop wallpaper');

// 5. All 4 remaining apps unified onto settings-scaffold
for (const app of ['wkb.ts', 'call.ts', 'tangxin.ts', 'wechat.ts']) {
  const txt = read('modules/world/' + app);
  assert.match(txt, /scaffoldViewHtml\(/, `${app} must use scaffoldViewHtml`);
  assert.match(txt, /scaffoldHandleNav\(/, `${app} must use scaffoldHandleNav`);
}

console.log('Wave 6 closure gate passed: all 5 deferred/half-done refactor promises verified.');

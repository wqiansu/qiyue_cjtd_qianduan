'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// 1. Mutually exclusive auto-advance master switch (pulse vs granular)
const pulse = read('src/前端悬浮球V1/lib/world/world-pulse.ts');
assert.match(pulse, /bgAutoMode:\s*'pulse'\s*\|\s*'granular'/, 'WorldPulseConfig must declare bgAutoMode');
assert.match(pulse, /getSubscriptions/, 'runWorldPulse must respect enabled subscription actors');
assert.match(pulse, /getSharedGlobalWbKeys/, 'world-pulse must read shared global WB anchors');
assert.match(pulse, /th-world-pulse-committed/, 'runWorldPulse must notify listeners to refresh injections');

const worldApp = read('src/前端悬浮球V1/modules/world/world-app.ts');
assert.match(worldApp, /if\s*\(bgMode\s*===\s*'pulse'\)/, 'runBackgroundTick must enforce mutual exclusion via bgAutoMode');

const settingsApp = read('src/前端悬浮球V1/modules/world/settings-app.ts');
assert.match(settingsApp, /data-bg-automode="pulse"/, 'autoPanel must render pulse mode switch');
assert.match(settingsApp, /data-bg-automode="granular"/, 'autoPanel must render granular mode switch');

// 2. Simulation hub deduplication: shared anchors, manual add & snapshot rollback in WorldState, accurate genre copy
const wsStore = read('src/前端悬浮球V1/lib/world/world-state-store.ts');
assert.match(wsStore, /export function getSharedGlobalWbKeys/, 'world-state-store must export getSharedGlobalWbKeys');
assert.match(wsStore, /!b\.palaceEntities\.length && b\.palaces\.length/, 'world-state-store must migrate legacy palaces to palaceEntities');

const wsUi = read('src/前端悬浮球V1/modules/world/world-state-ui.ts');
assert.match(wsUi, /data-ws-manual-add/, 'world-state-ui must provide manual entry creation');
assert.match(wsUi, /data-ws-snapshots/, 'world-state-ui must provide snapshot rollback');
assert.match(wsUi, /th-world-pulse-committed/, 'world-state-ui must refresh injection after world pulse commit');

const evo = read('src/前端悬浮球V1/modules/world/evolution.ts');
assert.doesNotMatch(evo, /切题材会整体更换世界态维度的命名/, 'evolution.ts must fix misleading genre copy');

// 3. Memory Center full-text search, source app filter, and independent scene editing/compression
const memCenter = read('src/前端悬浮球V1/modules/world/memory-center.ts');
assert.match(memCenter, /thw-mem-appfilter/, 'memory-center must provide source app filter');
assert.match(memCenter, /poolMatchesQuery/, 'memory-center must support full-text keyword search');
assert.match(memCenter, /data-sess-edit/, 'memory-center must allow editing independent scene memory items');
assert.match(memCenter, /data-sess-nowsum/, 'memory-center must allow manual summarization on independent scenes');

// Dead appMemPanelHtml removed from 6 non-memory apps
for (const app of ['meituan', 'taobao', 'browser', 'theater', 'cal', 'diary']) {
  const src = read(`src/前端悬浮球V1/modules/world/${app}.ts`);
  assert.doesNotMatch(src, /appMemPanelHtml\(/, `${app}.ts must not render dead appMemPanelHtml`);
}

// 4. Atlas <-> Place Evolution bridge & non-frost_moon custom places
const placesUi = read('src/前端悬浮球V1/modules/world/places-ui.ts');
assert.match(placesUi, /export async function runSinglePlaceAdvance/, 'places-ui must export runSinglePlaceAdvance');

const mapStore = read('src/前端悬浮球V1/lib/world/map-store.ts');
assert.match(mapStore, /export function getCustomMapPlaces/, 'map-store must export custom map places CRUD');

const mapModal = read('src/前端悬浮球V1/modules/world/map-modal.ts') + '\n' + read('src/前端悬浮球V1/modules/world/map-modal-svg.ts');
assert.match(mapModal, /data-l3-place-evo/, 'map-modal L3 card must embed live off-screen place evolution');
assert.match(mapModal, /data-l3-place-run/, 'map-modal L3 card must allow triggering single place evolution');
assert.match(mapModal, /data-l3-place-track/, 'map-modal L3 card must allow enrolling place into place evolution');
assert.match(mapModal, /data-thm-act="custom-places"/, 'map-modal must expose custom places / non-frost_moon panel');

console.log('Wave 3 simulation hub, memory center & atlas bridge checks passed.');

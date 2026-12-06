'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const base = path.resolve(__dirname, '../src/前端悬浮球V1/lib/world');
function load(name, dependencies, globals = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(base, name), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, console: { error() {} }, ...globals,
    require: id => { assert(id in dependencies, `unexpected dependency ${id}`); return dependencies[id]; },
  }, { filename: name });
  return exports;
}

const values = new Map();
let rejectedKey = '', attempts = 0;
const storage = {
  getItem: key => values.get(key) ?? null,
  setItem(key, raw) { attempts++; if (key === rejectedKey && raw !== values.get(key)) throw Error('quota'); values.set(key, raw); },
  removeItem: key => values.delete(key),
  get length() { return values.size; }, key: index => [...values.keys()][index] ?? null,
};
const store = load('world-store.ts', {
  './ui-kit': { thToast() {} }, '../runtime-scope': { worldRuntime: {} }, '../tavern-api': { getTavernChatId: () => 'chat' },
}, { localStorage: storage });
const places = load('place-store.ts', { './world-store': store });
const world = load('world-state-store.ts', { './world-store': store });
const evolution = load('evolution-store.ts', { './world-store': store }, { window: {} });
const clock = load('world-clock.ts', { './world-store': store }, { window: {} });
const placesKey = store.WORLD_LS_KEYS.places, worldKey = store.WORLD_LS_KEYS.wstate;

storage.setItem(placesKey, JSON.stringify({ places: [{ name: '保留地点', busy: '日常', mood: '安静' }], round: 1, migrated: true, updatedAt: 1 }));
assert.equal(places.getPlaces().length, 1);
const previousPlaces = storage.getItem(placesKey);
rejectedKey = placesKey;
places.resetPlaces();
assert(store.hasPendingWorldWrite(placesKey), 'failed reset retains its pending-write audit');
const writesAfterFailure = attempts;
assert.equal(places.getPlaces().length, 0, 'pending draft remains observable while unsaved');
assert.equal(places.getPlaces().length, 0);
assert.equal(attempts, writesAfterFailure, 'reading an unsaved place draft must not silently retry writes');
assert(store.restoreWorldRaw(placesKey, previousPlaces));
assert.equal(store.hasPendingWorldWrite(placesKey), false);
assert.equal(places.getPlaces()[0].name, '保留地点', 'rollback to identical raw must invalidate the uncommitted place cache');
rejectedKey = '';
places.resetPlaces();
assert.equal(places.getPlaces().length, 0, 'successful reset remains empty');
assert.equal(JSON.parse(storage.getItem(placesKey)).places.length, 0);
assert(store.restoreWorldRaw(placesKey, previousPlaces));
assert.equal(places.getPlaces().length, 1, 'restoring a previous saved revision refreshes the consumer');

storage.setItem(worldKey, JSON.stringify({ digest: '保留世界状态' }));
assert.equal(world.getWorldState().digest, '保留世界状态');
const previousWorld = storage.getItem(worldKey);
rejectedKey = worldKey;
assert.equal(world.resetWorldState(), false);
assert(store.hasPendingWorldWrite(worldKey));
assert.equal(world.getWorldState().digest, '', 'failed world reset stays an audited unsaved draft');
assert(store.restoreWorldRaw(worldKey, previousWorld));
assert.equal(world.getWorldState().digest, '保留世界状态', 'rollback must not retain an empty world cache paired with old raw');
const next = { ...world.getWorldState(), digest: '未保存的更改' };
assert.equal(world.saveWorldState(next), false);
assert.equal(world.getWorldState().digest, '未保存的更改');
assert(store.hasPendingWorldWrite(worldKey));
assert(store.restoreWorldRaw(worldKey, previousWorld));
assert.equal(world.getWorldState().digest, '保留世界状态', 'failed ordinary save must recover as well as reset');
rejectedKey = '';
assert.equal(world.saveWorldState({ ...world.getWorldState(), digest: '已保存状态' }), true);
assert.equal(world.getWorldState().digest, JSON.parse(storage.getItem(worldKey)).digest);
assert.equal(store.hasPendingWorldWrite(worldKey), false);

const evoKey = '_th_world_evo_config_v1';
storage.setItem(evoKey, JSON.stringify({ toneKey: 'youth', autoInterval: 3 }));
assert.equal(evolution.getEvoConfig().autoInterval, 3);
const previousEvo = storage.getItem(evoKey);
rejectedKey = evoKey;
assert.equal(evolution.saveEvoConfig({ autoInterval: 9 }).autoInterval, 9, 'failed evolution config save keeps the draft visible');
assert(store.hasPendingWorldWrite(evoKey));
assert(store.restoreWorldRaw(evoKey, previousEvo));
assert.equal(evolution.getEvoConfig().autoInterval, 3, 'evolution config rollback must invalidate the failed draft cache');

const clockKey = '_th_world_clock_v1';
storage.setItem(clockKey, JSON.stringify({ era: '景元', year: 3, month: 4, day: 8, hour: 8, minute: 0 }));
assert.equal(clock.getWorldClock().year, 3);
const previousClock = storage.getItem(clockKey);
rejectedKey = clockKey;
assert.equal(clock.setWorldClock({ year: 8 }).year, 8, 'failed clock save keeps the draft visible');
assert(store.hasPendingWorldWrite(clockKey));
assert(store.restoreWorldRaw(clockKey, previousClock));
assert.equal(clock.getWorldClock().year, 3, 'clock rollback must invalidate the failed draft cache');

const worldConfigKey = '_th_world_wstate_config_v1';
storage.setItem(worldConfigKey, JSON.stringify({ readFloors: 4, autoInterval: 2 }));
assert.equal(world.getWStateConfig().autoInterval, 2);
const previousWorldConfig = storage.getItem(worldConfigKey);
rejectedKey = worldConfigKey;
assert.equal(world.saveWStateConfig({ autoInterval: 7 }).autoInterval, 7, 'failed world config save keeps the draft visible');
assert(store.hasPendingWorldWrite(worldConfigKey));
assert(store.restoreWorldRaw(worldConfigKey, previousWorldConfig));
assert.equal(world.getWStateConfig().autoInterval, 2, 'world config rollback must invalidate the failed draft cache');
rejectedKey = '';
console.log('PASS evolution storage recovery: failed save/reset audits, no read retry, same-raw rollback, successful save and consumer reread');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const v1 = path.join(root, 'src', '前端悬浮球V1');

function read(rel) {
  return fs.readFileSync(path.join(v1, rel), 'utf8');
}

// 1. P0-1: settings-app.ts wipeAppData / import-rollback must use readWorldRaw (never bare localStorage on logical keys)
const settingsApp = read('modules/world/settings-app.ts');
const wipeStart = settingsApp.indexOf('function wipeAppData(');
const wipeEnd = settingsApp.indexOf('// ==================== 入口', wipeStart);
assert.ok(wipeStart > 0 && wipeEnd > wipeStart, 'wipeAppData section missing');
const wipeBody = settingsApp.slice(wipeStart, wipeEnd);
assert.doesNotMatch(wipeBody, /\blocalStorage\.getItem\(/, 'wipeAppData must not use bare localStorage.getItem');
assert.match(wipeBody, /\breadWorldRaw\(key\)/, 'wipeAppData must snapshot and re-read via readWorldRaw(key)');

const valStart = settingsApp.indexOf('function validateWorldImportValue(');
const valEnd = settingsApp.indexOf('function prepareWorldImport(', valStart);
const valBody = settingsApp.slice(valStart, valEnd);
assert.match(valBody, /_th_world_slot::/, 'validateWorldImportValue must strip chat-slot prefix before validating');

const prepStart = settingsApp.indexOf('function prepareWorldImport(');
const prepEnd = settingsApp.indexOf('function importWorldData(', prepStart);
const prepBody = settingsApp.slice(prepStart, prepEnd);
assert.match(prepBody, /\breadImportTargetRaw\(/, 'prepareWorldImport/commitWorldImport must use readImportTargetRaw');

// 2. P0-1b: cloud-sync.ts restoreWorldFromChatCloud rollback must use readWorldRaw
const cloudSync = read('lib/world/cloud-sync.ts');
const restoreStart = cloudSync.indexOf('export function restoreWorldFromChatCloud(');
const restoreEnd = cloudSync.indexOf('let _autoSyncTimer', restoreStart);
const restoreBody = cloudSync.slice(restoreStart, restoreEnd);
assert.doesNotMatch(restoreBody, /\blocalStorage\.getItem\(/, 'restoreWorldFromChatCloud must not snapshot with bare localStorage.getItem');
assert.match(restoreBody, /\breadWorldRaw\(k\)/, 'restoreWorldFromChatCloud must snapshot with readWorldRaw(k)');

// 3. P0-1c: world-store.ts GLOBAL_PREF_KEYS and chat-slot export
const worldStore = read('lib/world/world-store.ts');
for (const key of ['_th_world_promptwb_v1', '_th_world_promptflags_v1', '_th_world_qualitycustom_v1', '_th_world_evo_config_v1']) {
  assert.ok(worldStore.includes(`'${key}'`), `world-store.ts GLOBAL_PREF_KEYS missing ${key}`);
}
const exportFnStart = worldStore.indexOf('export function getWorldStorageKeys(');
const exportFnEnd = worldStore.indexOf('// 调试挂载', exportFnStart);
const exportFnBody = worldStore.slice(exportFnStart, exportFnEnd);
assert.match(exportFnBody, /CHAT_SLOT_PREFIX/, 'getWorldStorageKeys must include chat-slot keys');

// 4. P0-2: meituan.ts isolates embedded #th-fan-root click/change/input bubbling
const meituan = read('modules/world/meituan.ts');
const fanGuardCount = (meituan.match(/closest\(['"]#th-fan-root['"]\)/g) || []).length;
assert.ok(fanGuardCount >= 3, `meituan.ts must guard click/change/input against #th-fan-root bubbling (found ${fanGuardCount})`);

// 5. P0-3: Shell.vue onSnapBagJump must use panelOpen.value, hostWindow.document, and .th-mini-bag / .th-mini-skill
const shellVue = read('Shell.vue');
const jumpStart = shellVue.indexOf('function onSnapBagJump(');
const jumpEnd = shellVue.indexOf('function onSnapClothEnter(', jumpStart);
assert.ok(jumpStart > 0 && jumpEnd > jumpStart, 'onSnapBagJump missing');
const jumpBody = shellVue.slice(jumpStart, jumpEnd);
assert.doesNotMatch(jumpBody, /\bopen\.value\b/, 'Shell.vue onSnapBagJump must not reference window.open.value');
assert.doesNotMatch(jumpBody, /\bhostDoc\b/, 'Shell.vue onSnapBagJump must not reference undeclared hostDoc');
assert.match(jumpBody, /\bpanelOpen\.value\b/, 'Shell.vue onSnapBagJump must use panelOpen.value');
assert.match(jumpBody, /hostWindow\.document/, 'Shell.vue onSnapBagJump must use hostWindow.document');
assert.match(jumpBody, /\.th-mini-btn\.th-mini-bag/, 'Shell.vue onSnapBagJump must match .th-mini-btn.th-mini-bag');
assert.match(jumpBody, /\.th-mini-btn\.th-mini-skill/, 'Shell.vue onSnapBagJump must match .th-mini-btn.th-mini-skill');

// 6. P0-4: managed-store.ts saveLinksGraph reconciles from persisted before saving
const managedStore = read('lib/managed-store.ts');
const saveLinksStart = managedStore.indexOf('export function saveLinksGraph(');
const saveLinksEnd = managedStore.indexOf('export function mergeLinksGraphIntoLocal(', saveLinksStart);
const saveLinksBody = managedStore.slice(saveLinksStart, saveLinksEnd);
for (const kind of ['location', 'event', 'dlc']) {
  assert.ok(saveLinksBody.includes(`reconcileFromPersisted('${kind}')`), `saveLinksGraph must reconcile ${kind} before saving`);
}

// 7. P0-5: release gate spawns pnpm safely on Windows and runs production-build BEFORE cdn check
const gate = fs.readFileSync(path.join(root, 'scripts', 'verify-floating-v1-release-gate.cjs'), 'utf8');
assert.match(gate, /shell:\s*process\.platform\s*===\s*'win32'/, 'release gate must enable shell on Windows for pnpm.cmd');
const buildIdx = gate.indexOf("run('production-build'");
const cdnIdx = gate.indexOf("run('cdn'");
assert.ok(buildIdx > 0 && cdnIdx > buildIdx, 'release gate must run production-build before cdn check');

console.log('PASS batch1-p0: wipeAppData/cloud-sync/world-store + meituan/fanfan isolation + Shell.vue jump + saveLinksGraph + release-gate');

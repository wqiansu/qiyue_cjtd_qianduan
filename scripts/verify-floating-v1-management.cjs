'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../src/前端悬浮球V1');
function compile(source) { return ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText; }
function functions(file, names) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  return tree.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text)).map(node => node.getText(tree)).join('\n');
}
function context(source, globals) { vm.createContext(globals); vm.runInContext(compile(source), globals); return globals; }
function moduleAt(file, globals, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(compile(fs.readFileSync(path.join(root, file), 'utf8')), { module, exports: module.exports, ...globals, require: id => dependencies[id] || (() => { throw Error(id); })() });
  return module.exports;
}
async function main() {
  const values = new Map();
  let rejectedKey = '';
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) { if (key === rejectedKey && value !== values.get(key)) throw Error('quota'); values.set(key, value); },
    removeItem: key => values.delete(key),
    get length() { return values.size; }, key: i => [...values.keys()][i] ?? null,
  };
  let activeChatId = 'chat';
  const store = moduleAt('lib/world/world-store.ts', { localStorage: storage, console: { error() {} } }, {
    './ui-kit': { thToast() {} }, '../runtime-scope': { worldRuntime: {} }, '../tavern-api': { getTavernChatId: () => activeChatId },
  });
  const diary = moduleAt('lib/world/diary-store.ts', {}, { './world-store': store });
  const cal = moduleAt('lib/world/cal-store.ts', {}, { './world-store': store, './festival-table': { FESTIVALS: [] } });
  const clearers = Object.fromEntries(['clearAllChats', 'clearAllMoments', 'clearWeibo', 'clearForum', 'clearZui', 'clearCall', 'clearTangxin', 'clearBili', 'clearXmly', 'clearRed', 'clearTaobao', 'clearMeituan', 'clearFanfan', 'clearBrowser', 'clearProducts', 'clearCandidates', 'clearAllEvolution', 'resetWorldState', 'resetPlaces'].map(name => [name, () => {}]));
  const settings = context(functions('modules/world/settings-app.ts', ['readImportTargetRaw', 'validateWorldImportValue', 'prepareWorldImport', 'commitWorldImport', 'wipeAppData']), {
    localStorage: storage, readWorldRaw: store.readWorldRaw, restoreWorldRaw: store.restoreWorldRaw, hasPendingWorldWrite: store.hasPendingWorldWrite,
    ...clearers, clearDiary: diary.clearAll, clearCal: cal.clearAll,
    APP_DATA_KEYS: [{ id: 'diary', name: '日记', keys: [store.WORLD_LS_KEYS.diary] }, { id: 'cal', name: '日历', keys: [store.WORLD_LS_KEYS.cal] }], render() {},
  });
  const diaryKey = store.WORLD_LS_KEYS.diary, calKey = store.WORLD_LS_KEYS.cal;
  const originalDiary = JSON.stringify({ entries: [{ id: 'old', title: 'keep', body: 'body', author: '我', tags: [], ts: 1 }], settings: { wordTarget: 777 } });
  const originalCal = JSON.stringify({ memos: [{ id: 'date', title: 'event', dateKey: '2026-10-20' }], settings: { weekStart: 1 } });
  storage.setItem(diaryKey, originalDiary); storage.setItem(calKey, originalCal);
  let result = settings.wipeAppData(['diary', 'cal']);
  assert.equal(result.cleared, 2);
  assert.equal(diary.getEntries().length, 0); assert.equal(diary.getDiarySettings().wordTarget, 777);
  assert.equal(cal.getMemos().length, 0); assert.equal(cal.getCalSettings().weekStart, 1);
  store.restoreWorldRaw(diaryKey, originalDiary); rejectedKey = diaryKey;
  result = settings.wipeAppData(['diary']);
  assert.equal(result.cleared, 0); assert.equal(result.failed, 1);
  assert.equal(storage.getItem(diaryKey), originalDiary); assert.equal(store.hasPendingWorldWrite(diaryKey), false);
  assert.equal(diary.getEntries().length, 1, 'failure restores the original consumer view as well as raw storage');
  rejectedKey = '';
  const beforeImport = JSON.stringify([...values]);
  for (const bad of [
    { [calKey]: originalCal, [diaryKey]: JSON.stringify({ entries: [{ id: 'bad', tags: null }] }) },
    { [diaryKey]: JSON.stringify({ entries: ['not a record'] }) },
    { [diaryKey]: JSON.stringify({ entries: [{ id: 'missing tags', title: 'title', body: 'body', author: 'author' }] }) },
    { [diaryKey]: '{broken' }, { [diaryKey]: { entries: [] } }, { unrelated: '{}' },
  ]) assert.throws(() => settings.prepareWorldImport(bad));
  assert.equal(JSON.stringify([...values]), beforeImport, 'one invalid candidate prevents all writes');
  const legacyWeibo = JSON.stringify({ posts: [{ id: 'photo', imgList: [{ desc: '街景', tags: 'city, daylight' }] }], hots: [] });
  assert.doesNotThrow(() => settings.prepareWorldImport({ _th_world_weibo_v1: legacyWeibo }), 'existing image tags remain text, not string lists');
  for (const value of [12, false, null, 'legacy value', { tags: 'extension text', worldbookEntryKeys: 'extension field' }]) {
    assert.doesNotThrow(() => settings.prepareWorldImport({ _th_world_legacy_extension_v0: JSON.stringify(value) }), 'unknown legacy JSON values stay unchanged');
  }
  const nextDiary = JSON.stringify({ entries: [], settings: { wordTarget: 900 } });
  const nextCal = JSON.stringify({ memos: [], settings: { weekStart: 0 } });
  let items = settings.prepareWorldImport({ [calKey]: nextCal, [diaryKey]: nextDiary });
  const previousCal = storage.getItem(calKey);
  rejectedKey = diaryKey;
  result = settings.commitWorldImport(items);
  assert.equal(result.ok, false); assert.equal(result.count, 0);
  assert.equal(storage.getItem(calKey), previousCal, 'earlier successful writes roll back when a later key fails');
  assert.equal(storage.getItem(diaryKey), originalDiary);
  rejectedKey = '';
  items = settings.prepareWorldImport({ [diaryKey]: nextDiary });
  storage.setItem(diaryKey, JSON.stringify({ entries: [], settings: { wordTarget: 1234 } }));
  assert.equal(settings.commitWorldImport(items).ok, false, 'changed target cannot be overwritten after confirmation wait');
  assert.equal(diary.getDiarySettings().wordTarget, 1234);
  items = settings.prepareWorldImport({ [diaryKey]: nextDiary });
  assert.equal(settings.commitWorldImport(items).ok, true);
  assert.equal(diary.getDiarySettings().wordTarget, 900);

  // P0-1 regression: wiping diary in chat-2 must clear chat-2 without copying chat-1's entries into chat-2
  store.restoreWorldRaw(diaryKey, originalDiary);
  activeChatId = 'chat-second-card';
  const chat2Diary = JSON.stringify({ entries: [{ id: 'c2', title: 'chat2', body: 'body2', author: '我', tags: [], ts: 2 }], settings: { wordTarget: 555 } });
  store.restoreWorldRaw(diaryKey, chat2Diary);
  assert.equal(diary.getEntries().length, 1);
  assert.equal(diary.getEntries()[0].id, 'c2');
  result = settings.wipeAppData(['diary']);
  assert.equal(result.cleared, 1);
  assert.equal(diary.getEntries().length, 0, 'chat-2 wipe must actually clear chat-2 and never copy chat-1');
  assert.equal(diary.getDiarySettings().wordTarget, 555, 'chat-2 wipe preserves chat-2 settings, not chat-1');
  activeChatId = 'chat';
  assert.equal(diary.getEntries().length, 1, 'chat-1 data must remain untouched');
  store.restoreWorldRaw(diaryKey, nextDiary);

  const events = [], timers = [], notices = []; let downloaded;
  const doc = { body: { appendChild() { events.push('append'); } }, createElement: () => ({ click() { events.push('click'); }, remove() { events.push('remove'); } }) };
  const exporting = context(functions('modules/world/settings-app.ts', ['collectWorldKeys', 'exportWorldData']), {
    localStorage: storage, Blob, URL: { createObjectURL(blob) { downloaded = blob; return 'blob:test'; }, revokeObjectURL() { events.push('revoke'); } },
    rootEl: () => ({ ownerDocument: doc }), document: {}, setTimeout: (fn, delay) => timers.push({ fn, delay }), thToast: (...args) => notices.push(args),
  });
  exporting.exportWorldData();
  assert.deepEqual(events, ['append', 'click', 'remove']); assert.ok(timers[0].delay >= 1000);
  assert.equal(JSON.parse(await downloaded.text()).data[diaryKey], nextDiary);
  timers[0].fn(); assert.equal(events.at(-1), 'revoke');
  exporting.localStorage = { get length() { throw Error('disabled'); } }; downloaded = null;
  exporting.exportWorldData(); assert.equal(downloaded, null); assert.equal(notices.at(-1)[1], 'error');

  for (const [file, id, selector] of [['cal.ts', 'cal.schedule', '[data-cal-prompt-save]'], ['diary.ts', 'diary.ghost', '[data-diary-prompt-save]']]) {
    const saved = []; let text = '   ';
    const ui = context(functions('modules/world/' + file, ['onSheetClick']), {
      _promptEditId: id, _sheet: null, rootEl: () => ({ querySelector: () => ({ value: text }) }), bindAiPromptEditor: () => false,
      setPromptOverride: (id, text) => saved.push({ id, text }), render() {}, thToast() {},
    });
    const target = { classList: { contains: () => false }, closest: s => s === selector ? { getAttribute: () => id } : null };
    assert.equal(ui.onSheetClick(target, {}), true); assert.equal(saved.length, 0); assert.equal(ui._promptEditId, id);
    text = 'valid custom prompt'; ui.onSheetClick(target, {}); assert.equal(saved[0].text, text); assert.equal(ui._promptEditId, null);
  }
  const handlers = {}; let approve = false;
  const draftRoot = { isConnected: true, addEventListener: (name, fn) => { handlers[name] = fn; }, querySelector: selector => selector === '.thw-diary-ed-body' ? { value: 'UNSAVED BODY' } : null };
  const editing = context(functions('modules/world/diary.ts', ['bindRoot', 'snapshotEditDraft', 'leaveEdit', 'openEntry', 'openEdit', 'editView']), {
    rootEl: () => draftRoot, _center: { name: 'edit', id: 'old' }, _sheet: null, _promptEditId: null, _showSettings: false, _editDraft: null, _editMood: '', _editLocked: false,
    getEntry: () => ({ body: 'ORIGINAL BODY', tags: [] }), DIARY_MOODS: [], esc: String, escAttr: String, iconHtml: () => '', render() {}, thConfirm: async () => approve,
  });
  editing.bindRoot();
  function click(selector) { handlers.click({ target: { closest: s => s === selector ? {} : null } }); }
  click('[data-diary-settings]'); click('[data-diary-set-close]');
  assert.ok(editing.editView('old').includes('UNSAVED BODY'), 'settings roundtrip retains unsaved content');
  editing.openEntry('other'); await Promise.resolve(); assert.equal(editing._center.name, 'edit', 'cancel leaves the draft in place');
  approve = true; editing.openEntry('other'); await Promise.resolve(); assert.equal(editing._center.name, 'read', 'confirmed navigation may discard');
  editing._center = { name: 'edit' }; approve = false;
  click('[data-diary-cancel]'); await Promise.resolve();
  assert.equal(editing._center.name, 'edit', 'cancelled return protects a new unsaved diary too');
  approve = true; click('[data-diary-cancel]'); await Promise.resolve();
  assert.equal(editing._center.name, 'empty', 'confirmed return discards the new draft');
  console.log('PASS management: wipe settings preservation/failure rollback, import preflight/atomic recovery/conflict, export failure/download, custom prompts and diary drafts');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

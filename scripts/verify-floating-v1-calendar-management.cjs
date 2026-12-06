'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const base = path.resolve(__dirname, '../src/前端悬浮球V1');
let persisted = { memos: [] }, pending = null, failSave = false, chatId = 'calendar-chat', writes = 0;
const clone = value => JSON.parse(JSON.stringify(value));
const storage = {
  WORLD_LS_KEYS: { cal: 'calendar' },
  readWorldJson: (_key, fallback) => clone(pending || persisted || fallback),
  writeWorldJson: (_key, value) => { writes++; if (failSave) { pending = clone(value); return false; } persisted = clone(value); pending = null; return true; },
};
const storeModule = { exports: {} };
const storeCode = ts.transpileModule(fs.readFileSync(path.join(base, 'lib/world/cal-store.ts'), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
vm.runInNewContext(`(function(exports, require, module){${storeCode}\n})`, { console, window: {} })(storeModule.exports, name => {
  if (name === './world-store') return storage;
  if (name === './festival-table') return { FESTIVALS: [] };
  throw new Error(`Unexpected dependency: ${name}`);
}, storeModule);
const store = storeModule.exports;

const source = fs.readFileSync(path.join(base, 'modules/world/cal.ts'), 'utf8');
const tree = ts.createSourceFile('cal.ts', source, ts.ScriptTarget.Latest, true);
const selected = ['pad2', 'validMemoDate', 'nextMemoDate', 'openSheet', 'closeSheet', 'openMemoEditor', 'saveMemoDraft', 'addInnerHtml', 'memoRow'];
const functions = tree.statements.filter(node => ts.isFunctionDeclaration(node) && selected.includes(node.name?.text)).map(node => node.getText(tree));
assert.equal(functions.length, selected.length);
assert.match(source, /data-cal-edit=/);
assert.match(source, /data-cal-copy=/);
const fields = new Map();
const notices = [];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const context = vm.createContext({
  ...store, WORLD_LS_KEYS: storage.WORLD_LS_KEYS,
  readWorldRaw: () => JSON.stringify(persisted), getTavernChatId: () => chatId,
  rootEl: () => ({ querySelector: selector => ({ value: fields.get(selector) || '' }) }),
  render() {}, thToast: (...args) => notices.push(args), esc, escAttr: esc, iconHtml: () => '',
});
const code = ts.transpileModule(`let _sheet = null, _selDate = '2026-10-20', _year = 2026, _month = 10;\n${functions.join('\n')}\nglobalThis.api={ openSheet,closeSheet,openMemoEditor,saveMemoDraft,addInnerHtml,memoRow,validMemoDate,nextMemoDate,sheet:()=>_sheet };`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;
vm.runInContext(code, context);
const api = context.api;
function fill(memo, patch = {}) {
  const data = { date: memo.dateKey, time: memo.time || '', type: memo.type, title: memo.title, note: memo.note || '', ...patch };
  for (const [key, value] of Object.entries(data)) fields.set('.thw-cal-add-' + key, value);
}
function snapshot() { return JSON.stringify(persisted); }

const original = store.addMemo({ dateKey: '2026-10-20', time: '09:00', title: '原日程', type: 'work', note: '原备注' });
store.updateMemo(original.id, { source: 'external', sourceApp: 'red', sourceLabel: '小红书商单', done: true, createdAt: 123 });
const before = store.getMemos()[0];
api.openMemoEditor(original.id, 'edit');
assert.ok(api.addInnerHtml().includes('value="原日程"'));
assert.ok(api.memoRow(before).includes('data-cal-copy='));
const cancelled = snapshot(), beforeWrites = writes;
api.closeSheet();
assert.equal(snapshot(), cancelled);
assert.equal(writes, beforeWrites, 'cancel never writes');

api.openMemoEditor(original.id, 'edit');
fill(before, { title: '改后的日程', date: '2026-10-21', note: '' });
api.saveMemoDraft();
const edited = store.getMemos().find(memo => memo.id === original.id);
for (const key of ['id', 'source', 'sourceApp', 'sourceLabel', 'done', 'createdAt']) assert.equal(edited[key], before[key], `edit preserves ${key}`);
assert.equal(edited.title, '改后的日程');
assert.equal(edited.dateKey, '2026-10-21');
assert.equal(edited.note, undefined);
assert.equal(api.sheet(), null);

api.openMemoEditor(original.id, 'copy');
assert.ok(api.addInnerHtml().includes('value="2026-10-22"'));
fill(edited, { date: '2026-10-22' });
api.saveMemoDraft();
assert.equal(store.getMemos().length, 2);
const copied = store.getMemos().find(memo => memo.id !== original.id);
assert.equal(copied.source, 'manual');
assert.equal(copied.done, false);
assert.equal(copied.sourceApp, undefined);
assert.notEqual(copied.id, edited.id);
assert.equal(store.getMemos().find(memo => memo.id === original.id).dateKey, '2026-10-21');

api.openMemoEditor(original.id, 'copy');
fill(edited, { date: '2026-10-22' });
api.saveMemoDraft();
assert.equal(store.getMemos().length, 2, 'exact copy is not duplicated');
assert.ok(api.sheet());
fill(edited, { date: edited.dateKey });
api.saveMemoDraft();
assert.equal(store.getMemos().length, 2, 'copy requires another date');

assert.equal(api.validMemoDate('2026-02-30'), false);
assert.equal(api.validMemoDate('2024-02-29'), true);
assert.equal(api.nextMemoDate('2024-02-29'), '2024-03-01');
assert.equal(api.nextMemoDate('2026-12-31'), '2027-01-01');
const invalidSnapshot = snapshot();
fill(edited, { date: '2026-02-30' }); api.saveMemoDraft();
fill(edited, { date: '2026-10-24', time: '25:99' }); api.saveMemoDraft();
assert.equal(snapshot(), invalidSnapshot);

api.openMemoEditor(original.id, 'edit');
store.updateMemo(original.id, { title: '外部修改' });
fill(edited, { title: '过期草稿' }); api.saveMemoDraft();
assert.equal(store.getMemos().find(memo => memo.id === original.id).title, '外部修改');
api.openMemoEditor(copied.id, 'edit');
store.deleteMemo(copied.id);
fill(copied, { title: '被删日程' }); api.saveMemoDraft();
assert.equal(store.getMemos().some(memo => memo.id === copied.id), false);

api.openSheet({ kind: 'add' });
fill(edited, { title: '跨聊草稿', date: '2026-10-25' });
const beforeChat = snapshot(); chatId = 'another-chat'; api.saveMemoDraft();
assert.equal(snapshot(), beforeChat);
chatId = 'calendar-chat';
api.openSheet({ kind: 'add' });
fill(edited, { title: '存储失败可重试', date: '2026-10-25' });
failSave = true;
api.saveMemoDraft();
assert.equal(snapshot(), beforeChat, 'failed write is not called saved');
const pendingId = api.sheet().memoId;
assert.ok(pendingId);
assert.equal(store.getMemos().filter(memo => memo.title === '存储失败可重试').length, 1);
failSave = false;
api.saveMemoDraft();
assert.equal(api.sheet(), null);
assert.equal(store.getMemos().filter(memo => memo.title === '存储失败可重试').length, 1);
assert.equal(store.getMemos().find(memo => memo.title === '存储失败可重试').id, pendingId, 'retry uses same pending record');
assert.ok(notices.some(([message]) => message.includes('未确认保存')));
console.log('PASS calendar management: edit preservation, independent copy, cancel, duplicate/date validation, conflict/chat guard, durable readback and failed-save retry');

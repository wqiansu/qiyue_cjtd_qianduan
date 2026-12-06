'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/前端悬浮球V1/modules/world/world-app-settings.ts');
const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
const names = ['injectionPreviewSourceHash', 'showWorldbookPreview', 'refreshInjectEntries', 'pendingRequestHtml', 'refreshPendingRequest', 'bindInjectPlanPanel'];
const functions = names.map(name => {
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert(declaration, `missing maintained function ${name}`);
  return declaration.getText(source).replace(/^export /, '');
}).join('\n');
const escape = value => String(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const box = () => ({ hidden: true, textContent: '', innerHTML: '', isConnected: true, children: [],
  replaceChildren() { this.innerHTML = ''; this.textContent = ''; this.children = []; },
  appendChild(child) { this.children.push(child); },
  ownerDocument: { createElement() { return { setAttribute() {} }; } },
});
const previewBox = box();
const entriesBox = box();
const requestBox = box();
const panel = { isConnected: true, getAttribute: name => name === 'data-inj-chat' ? 'chat-a' : 'theater',
  querySelector: selector => selector === '[data-inj-wb-preview]' ? previewBox : selector === '[data-inj-entries-box]' ? entriesBox : selector === '[data-inj-request-state]' ? requestBox : null };
let chat = 'chat-a';
let material = [{ content: 'draft' }];
let writes = 0;
let hostEntries = [{ memKey: 'a', name: 'Readable', memType: 'reference', chars: 5 }];
let pendingCommit;
const frozen = { chatId: 'chat-a', book: 'test-book', batch: { appId: 'theater' }, segments: [], entries: [
  { memKey: 'a', before: { content: 'old' }, after: { content: '<img onerror=alert(1)>', name: 'draft' } },
] };
const messages = [];
const context = {
  console, _worldbookPreviews: new WeakMap(), _worldbookPending: new WeakSet(),
  getTavernChatId: () => chat,
  getAppWbConfig: () => ({ mode: 'worldbook', strategy: 'selective', positionType: 'before_character_definition', depth: 4, order: 200, scanDepth: 2 }),
  previewInjection: () => ({ worldbookList: material }),
  contentHash: value => value,
  previewAppWorldbookSegments: async () => frozen,
  commitAppWorldbookSegments: () => { writes++; return new Promise(resolve => { pendingCommit = resolve; }); },
  undoLastAppWorldbookBatch: async () => { hostEntries = []; return true; },
  listSyncEntries: async () => hostEntries,
  esc: escape, escAttr: escape, iconHtml: () => '', toast: (...args) => messages.push(args),
};
vm.createContext(context);
vm.runInContext(ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
function click(selector) {
  const button = { disabled: false };
  const target = { closest: query => query === '[data-inj-app]' ? panel : query === selector ? button : null };
  assert.equal(context.bindInjectPlanPanel({ target }), true);
  return button;
}
const settle = () => new Promise(resolve => setImmediate(resolve));

(async () => {
  let resolvePreview;
  context.previewAppWorldbookSegments = () => new Promise(resolve => { resolvePreview = resolve; });
  const readingChangedSource = context.showWorldbookPreview(panel, 'theater');
  material = [{ content: 'changed while host read was pending' }];
  resolvePreview(frozen);
  await readingChangedSource;
  assert.equal(context._worldbookPreviews.has(panel), false, 'slow host read cannot pair old preview with a new source hash');
  assert(previewBox.textContent.includes('旧预览已丢弃'));
  assert(previewBox.children.some(child => child.textContent === '重新预览并重试'), 'changed source must offer a new preview');
  assert.equal(writes, 0, 'discarding a changed-source preview must never write');

  const readingChangedChat = context.showWorldbookPreview(panel, 'theater');
  chat = 'other-chat';
  resolvePreview(frozen);
  await readingChangedChat;
  assert.equal(context._worldbookPreviews.has(panel), false, 'chat switch during read must discard preview');
  assert(previewBox.textContent.includes('聊天已改变'));
  chat = 'chat-a';
  context.previewAppWorldbookSegments = async () => frozen;
  await context.showWorldbookPreview(panel, 'theater');
  assert.equal(writes, 0, 'preview must never commit');
  assert(previewBox.innerHTML.includes('test-book'));
  assert(previewBox.innerHTML.includes('old'));
  assert(!previewBox.innerHTML.includes('<img'), 'preview must keep generated HTML inert');
  click('[data-inj-wb-cancel]');
  assert.equal(context._worldbookPreviews.has(panel), false);
  assert.equal(writes, 0, 'cancel must never commit');

  await context.showWorldbookPreview(panel, 'theater');
  material = [{ content: 'edited after preview' }];
  click('[data-inj-wb-confirm]');
  assert.equal(writes, 0, 'material revision changes require another preview');
  await settle();
  chat = 'other-chat';
  click('[data-inj-wb-confirm]');
  assert.equal(writes, 0, 'chat switch must refuse commit');
  chat = 'chat-a';

  await context.showWorldbookPreview(panel, 'theater');
  entriesBox.hidden = false;
  const confirm = click('[data-inj-wb-confirm]');
  click('[data-inj-wb-confirm]');
  assert.equal(writes, 1, 'duplicate confirmation must submit once');
  assert.equal(confirm.disabled, true);
  pendingCommit({ ok: true, confirmedCount: 1, failures: [], status: 'applied' });
  await settle();
  assert.equal(confirm.disabled, false);
  assert(entriesBox.innerHTML.includes('Readable'), 'commit must reread the visible management list');
  click('[data-inj-wb-undo]');
  await settle();
  assert(!entriesBox.innerHTML.includes('Readable'), 'undo must refresh the host list rather than retain stale entries');

  await context.showWorldbookPreview(panel, 'theater');
  click('[data-inj-wb-confirm]');
  pendingCommit({ ok: false, confirmedCount: 0, failures: [{ message: 'readback failed' }], status: 'failed' });
  await settle();
  assert(previewBox.textContent.includes('readback failed'));
  assert(previewBox.children.some(child => child.textContent === '重新预览并重试'));
  assert(messages.some(([type, message]) => type === 'error' && message.includes('未全部完成')));

  // Use the maintained handler and real draft adapter: adapter-only repeated
  // batch tests cannot catch a UI that creates a fresh batch on every click.
  const batchExports = {};
  const batchFile = path.resolve(__dirname, '../src/前端悬浮球V1/lib/world/inject-batch.ts');
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(batchFile, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: batchExports });
  const attrs = new Map();
  const textarea = { value: 'existing player draft', focus() {}, dispatchEvent() {},
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, value), removeAttribute: key => attrs.delete(key) };
  const inputExports = {};
  const inputFile = path.resolve(__dirname, '../src/前端悬浮球V1/lib/world/input-draft-inject.ts');
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(inputFile, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: inputExports, Event: class {}, require: id => id.includes('tavern-api')
    ? { getRoot: () => ({ document: { querySelector: () => textarea } }), getTavernChatId: () => chat }
    : batchExports });
  Object.assign(context, {
    _draftReceipts: new Map(), _tailReceipts: new Map(),
    persistInjectionReceipts() {}, injectPlanPanelHtml: () => 'panel',
    hasActiveFloorSeg: () => true,
    previewInjection: () => ({ floorText: 'selected result', worldbookList: material }),
    createInjectBatch: batchExports.createInjectBatch,
    contentHash: batchExports.contentHash,
    appendToInputDraft: inputExports.appendToInputDraft,
    undoInputDraft: inputExports.undoInputDraft,
  });
  click('[data-inj-flush]');
  const firstDraft = textarea.value;
  const firstReceipt = context._draftReceipts.get('theater');
  click('[data-inj-flush]');
  assert.equal(textarea.value, firstDraft, 'repeated UI append must not duplicate unchanged material');
  assert.equal(context._draftReceipts.get('theater').before, 'existing player draft',
    'duplicate UI append must preserve the original undo snapshot');
  assert.equal(context._draftReceipts.get('theater').batchId, firstReceipt.batchId);
  click('[data-inj-draft-undo]');
  assert.equal(textarea.value, 'existing player draft', 'undo after repeated UI click must remove the original append');

  let tailBody = 'original assistant body';
  let tailWrites = 0;
  Object.assign(context, {
    previousTailBody: () => 'selected tail result',
    readLatestAssistantMessage: () => ({ messageId: 4, role: 'assistant', chatId: chat, message: tailBody }),
    effectiveSegments: () => [{ id: 'scene', name: '场景', kind: 'direction' }],
    getSegSel: () => ({ on: true, mode: 'previous-message-tail' }),
    getInjectPlan: () => ({ appName: '小剧场' }), thConfirm: async () => true,
    appendToPreviousMessageTail: async args => {
      tailWrites++;
      tailBody += '\n' + args.body;
      return { ok: true, code: 'applied', batchId: args.batchId, messageId: 4, afterHash: batchExports.contentHash(tailBody) };
    },
  });
  function tailClick() {
    const button = { getAttribute: key => ({ 'data-inj-tail-message-id': '4', 'data-inj-tail-role': 'assistant',
      'data-inj-tail-hash': batchExports.contentHash(tailBody), 'data-inj-tail-chat': chat })[key] };
    const target = { closest: query => query === '[data-inj-app]' ? panel : query === '[data-inj-tail]' ? button : null };
    context.bindInjectPlanPanel({ target });
  }
  tailClick();
  await settle();
  tailClick();
  await settle();
  assert.equal(tailWrites, 1, 'repeated tail UI append on the same target revision must submit once');
  tailBody += '\nnew user edit';
  tailClick();
  await settle();
  assert.equal(tailWrites, 2, 'a changed target permits a fresh explicit confirmation');

  let queued = null;
  let queueCancels = 0;
  Object.assign(context, {
    getPendingSysInject: (_app, expectedChat) => expectedChat === chat ? queued : null,
    hasActiveRequestSeg: () => true,
    flushRequestInjection: () => {
      queued = { batchId: 'queued-first', chatId: chat, body: '<img onerror=alert(1)>\n' + '完整正文'.repeat(500) };
      return queued.body.length;
    },
    cancelPendingSysInject: args => {
      if (args.expectedChatId !== chat) return { ok: false, code: 'chat-changed' };
      if (args.batchId !== queued?.batchId) return { ok: false, code: 'batch-changed' };
      queueCancels++;
      queued = null;
      return { ok: true, code: 'cancelled' };
    },
  });
  click('[data-inj-request]');
  assert(requestBox.innerHTML.includes(escape('完整正文'.repeat(500))), 'queued preview must contain the full text');
  assert(!requestBox.innerHTML.includes('<img'), 'queued preview keeps source markup inert');
  assert(requestBox.innerHTML.includes('本 app') && requestBox.innerHTML.includes('已经发送'), 'request scope and cancellation limits must be clear');
  function cancelQueued(batchId) {
    const button = { getAttribute: key => key === 'data-inj-request-batch' ? batchId : chat };
    const target = { closest: query => query === '[data-inj-app]' ? panel : query === '[data-inj-request-cancel]' ? button : null };
    context.bindInjectPlanPanel({ target });
  }
  queued = { ...queued, batchId: 'queued-newer' };
  cancelQueued('queued-first');
  assert.equal(queueCancels, 0, 'stale cancel button must not cancel replacement queue');
  assert(requestBox.innerHTML.includes('queued-newer'), 'stale cancel refreshes displayed batch');
  cancelQueued('queued-newer');
  assert.equal(queueCancels, 1);
  assert(requestBox.innerHTML.includes('当前没有待用参考'), 'successful cancel must immediately clear UI state');
  console.log('PASS maintained worldbook UI preview/confirm/cancel/identity/duplicate/readback/undo/failure flows');
})().catch(error => { console.error(error); process.exitCode = 1; });

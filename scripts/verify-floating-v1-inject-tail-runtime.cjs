process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: 'commonjs', moduleResolution: 'node' });
require('ts-node/register/transpile-only');

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const tailSource = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../src/前端悬浮球V1/lib/world/tail-display.ts'), 'utf8');
assert(tailSource.includes('safeBodyHtml') && tailSource.includes('textContent'), 'tail display must reduce body to text before rendering');
assert(tailSource.includes('characterData: true'), 'tail display must observe host text edits');
assert(tailSource.includes('failureCard') && tailSource.includes('元数据损坏'), 'tail display must expose a safe failure card for corrupt metadata');
assert(tailSource.includes('缺失、伪造、嵌套或交叉') && tailSource.includes('正文为空'), 'tail display must fail closed on malformed controls and empty batches');
assert(tailSource.includes('th-tail-app-weibo') || tailSource.includes('TAIL_APP_CLASSES'), 'tail display must keep app-specific theme registration');
assert(tailSource.includes('TAIL_STATUSES') && tailSource.includes('状态值无效'), 'tail metadata must use an explicit status allowlist');
assert(tailSource.includes('appId 格式无效') && tailSource.includes('元数据标记重复'), 'tail metadata must reject unsafe ids and duplicate envelopes');
assert(tailSource.includes('孤立') || tailSource.includes('closing') || tailSource.includes('th-world-inject-meta:'), 'tail display must account for orphaned markers');
assert(tailSource.includes('const target = doc.documentElement') && tailSource.includes('if (!disposed) run()'), 'tail observer must survive chat replacement and suppress scans after cleanup');
assert(tailSource.includes('th-tail-inject-id'), 'rendered card must visibly expose its batch id');

const batch = require('../src/前端悬浮球V1/lib/world/inject-batch.ts');
const id = 'fixture-batch';
const marked = batch.buildMarkedTail('资料正文', id);
assert(batch.hasInjectMarker(marked, id), 'marker must be detectable');
const removed = batch.removeMarkedTail(`原文 ${marked}`, id);
assert(removed && !removed.includes(id) && removed.includes('原文'), 'undo marker must remove only the batch block');
const markedWithMeta = batch.buildMarkedTail('带来源资料', 'meta-batch', {
  appId: 'theater', appName: '小剧场', title: '来源测试', kind: 'fact', createdAt: 1700000000000, status: 'applied',
});
assert(markedWithMeta.includes('<world_extra ') && markedWithMeta.includes('app="小剧场"') && !markedWithMeta.includes('%E5%B0%8F'), 'XML wrapper must stay clean without URL-encoded noise');
const removedWithMeta = batch.removeMarkedTail(`原文 ${markedWithMeta}`, 'meta-batch');
assert(removedWithMeta === '原文 ', 'undo must accept and remove its own XML wrapper');
const editedWithMeta = batch.replaceMarkedTail(`原文 ${markedWithMeta}`, 'meta-batch', '已编辑的新正文');
assert(editedWithMeta && editedWithMeta.includes('已编辑的新正文') && editedWithMeta.includes('app="小剧场"'), 'replaceMarkedTail must edit body in place while preserving attributes');
assert(batch.removeMarkedTail('原文 [[th-world-inject:meta-batch]]\n[[th-world-inject-meta:bad%|x|y|z|1|applied]]\n内容\n[[/th-world-inject:meta-batch]]', 'meta-batch') === null, 'malformed legacy owned metadata must fail closed');
assert(batch.containsInjectControlMarker('伪造 </world_extra>'), 'body-supplied XML close markers must be detected');
assert(batch.containsInjectControlMarker('伪造 [[/th-world-inject:fixture-batch]]'), 'body-supplied legacy reserved markers must be detected');
let forgedBuilderRejected = false;
try { batch.buildMarkedTail('伪造 </world_extra>', 'outer-batch'); } catch (error) { forgedBuilderRejected = /保留的注入标签/.test(String(error)); }
assert(forgedBuilderRejected, 'body-supplied close markers must not truncate the managed batch');

global.window = {};
window.parent = window;
let messages = [];
let currentChat = 'chat-a';
let writes = 0;
let readCalls = [];
const assistant = (message_id, message = '原文', extra = {}) => ({ message_id, role: 'assistant', message, is_hidden: false, ...extra });
function reset(items = [assistant(3)]) {
  messages = items.map(item => ({ ...item }));
  currentChat = 'chat-a';
  writes = 0;
  readCalls = [];
  window.getChatMessages = (range, options = {}) => {
    readCalls.push({ range, options });
    let selected = typeof range === 'number' ? messages.filter(item => item.message_id === range) : messages;
    if (options.role && options.role !== 'all') selected = selected.filter(item => item.role === options.role);
    if (options.hide_state === 'unhidden') selected = selected.filter(item => !item.is_hidden);
    return selected.map(item => ({ ...item }));
  };
  window.setChatMessages = async (items, options) => {
    assert(options.refresh === 'affected', 'tail must refresh only the affected floor');
    writes++;
    for (const item of items) {
      const target = messages.find(message => message.message_id === item.message_id);
      if (target) Object.assign(target, item);
    }
  };
}
window.SillyTavern = { getCurrentChatId: () => currentChat };
reset();

(async () => {
  const tail = require('../src/前端悬浮球V1/lib/world/message-tail-inject.ts');
  reset([assistant(0, '开场'), { message_id: 1, role: 'user', message: '玩家输入' }, assistant(2, '最新正文')]);
  let selected = tail.readLatestAssistantMessage();
  assert(selected.messageId === 2 && selected.message === '最新正文', 'last assistant floor must be selected rather than the second-to-last user turn');
  assert(readCalls[0].range === '0-{{lastMessageId}}' && readCalls[0].options.include_swipes === false, 'reader must use the declared full-range selected-swipe API');
  assert(tail.readPreviousMessage().messageId === 2, 'legacy exported reader name must use the corrected policy');

  const withWhitespace = '原文结尾空白  \n\n';
  reset([assistant(2, withWhitespace)]);
  const whitespaceApply = await tail.appendToPreviousMessageTail({ body: '资料', batchId: 'whitespace', expectedChatId: 'chat-a' });
  assert(whitespaceApply.ok && messages[0].message.startsWith(withWhitespace), 'append must preserve original trailing whitespace');
  const whitespaceUndo = await tail.undoPreviousMessageTail({ batchId: 'whitespace', messageId: 2, afterHash: whitespaceApply.afterHash, expectedChatId: 'chat-a' });
  assert(whitespaceUndo.ok && messages[0].message === withWhitespace, 'undo must restore the exact original body including trailing whitespace');

  reset([assistant(1), { message_id: 2, role: 'user', message: '尚未回复' }, { message_id: 3, role: 'system', message: '备注' }]);
  assert(tail.readLatestAssistantMessage().messageId === 1, 'trailing user and system floors must not become the write target');
  reset([assistant(0), assistant(1, '隐藏内容', { is_hidden: true }), assistant(2, '   ')]);
  assert(tail.readLatestAssistantMessage().messageId === 0, 'hidden and empty assistant floors must be skipped');

  for (const items of [[], [{ message_id: 0, role: 'user', message: '只有用户' }], [{ message_id: 0, role: 'system', message: '只有系统' }], [assistant(0, '隐藏', { is_hidden: true })]]) {
    reset(items);
    const unavailable = await tail.appendToPreviousMessageTail({ body: '资料', expectedChatId: 'chat-a' });
    assert(!unavailable.ok && unavailable.code === 'no-previous-message' && writes === 0, 'no visible assistant body must fail without writing');
  }

  reset();
  const applied = await tail.appendToPreviousMessageTail({ body: '资料正文', batchId: id, expectedChatId: 'chat-a' });
  assert(applied.ok && messages[0].message.includes('资料正文'), 'adapter must persist the append');
  assert(applied.readback?.ok && applied.readback.source === 'getChatMessages', 'append must include host readback receipt');
  assert(applied.readback.role === 'assistant', 'host receipt must also confirm the target role');
  assert(applied.receipt?.status === 'applied' && applied.receipt.batchId === id, 'append must include explicit receipt');
  const forged = await tail.appendToPreviousMessageTail({ body: '资料 [[/th-world-inject:forged]]', batchId: 'forged-body', expectedChatId: 'chat-a' });
  assert(!forged.ok && forged.code === 'invalid-marker-content' && writes === 1, 'reserved marker text must be rejected before any host write');
  const duplicate = await tail.appendToPreviousMessageTail({ body: '资料正文', batchId: id, expectedChatId: 'chat-a' });
  assert(duplicate.ok && duplicate.code === 'duplicate' && writes === 1, 'same batch must be idempotent without a second host write');
  const undone = await tail.undoPreviousMessageTail({ batchId: id, messageId: 3, afterHash: applied.afterHash, expectedChatId: 'chat-a' });
  assert(undone.ok && messages[0].message === '原文', 'adapter must undo an untouched append');
  assert(undone.readback?.ok && undone.readback.phase === 'undo', 'undo must include host readback receipt');
  assert(undone.receipt?.status === 'undone', 'undo must include explicit receipt');

  const appliedAgain = await tail.appendToPreviousMessageTail({ body: '删除前正文', batchId: 'delete-fixture', expectedChatId: 'chat-a' });
  assert(appliedAgain.ok && appliedAgain.messageId === 3, 'second append for deletion fixture');
  messages = [];
  const deletedUndo = await tail.undoPreviousMessageTail({ batchId: 'delete-fixture', messageId: 3, afterHash: appliedAgain.afterHash, expectedChatId: 'chat-a' });
  assert(!deletedUndo.ok && deletedUndo.code === 'target-deleted' && deletedUndo.readback?.present === false, 'deleted target must fail closed with readback receipt');

  reset([assistant(3, '外部修改后的正文')]);
  const conflict = await tail.undoPreviousMessageTail({ batchId: 'delete-fixture', messageId: 3, afterHash: appliedAgain.afterHash, expectedChatId: 'chat-a' });
  assert(!conflict.ok && conflict.code === 'undo-conflict', 'external edit must block undo before write');

  assert(writes === 0, 'conflicting undo must leave host content untouched');

  for (const role of ['user', 'system']) {
    reset([{ message_id: 3, role, message: '原文' }]);
    const wrongRole = await tail.appendToPreviousMessageTail({ body: '不可写', expectedMessageId: 3, expectedRole: 'assistant', expectedBeforeHash: batch.contentHash('原文'), expectedChatId: 'chat-a' });
    assert(!wrongRole.ok && wrongRole.code === 'invalid-role' && writes === 0, 'explicit target must never write a user or system floor');
    const wrongUndo = await tail.undoPreviousMessageTail({ batchId: id, messageId: 3, afterHash: batch.contentHash('原文'), expectedChatId: 'chat-a' });
    assert(!wrongUndo.ok && wrongUndo.code === 'invalid-role' && writes === 0, 'undo must also verify the assistant role');
  }
  reset([assistant(3, '隐藏', { is_hidden: true })]);
  const hiddenTarget = await tail.appendToPreviousMessageTail({ body: '不可写', expectedMessageId: 3, expectedChatId: 'chat-a' });
  assert(!hiddenTarget.ok && hiddenTarget.code === 'target-hidden' && writes === 0, 'explicit hidden target must fail closed');

  reset();
  const edited = await tail.appendToPreviousMessageTail({ body: '不可写', expectedMessageId: 3, expectedBeforeHash: 'stale-hash', expectedChatId: 'chat-a' });
  assert(!edited.ok && edited.code === 'message-changed' && writes === 0, 'stale preview hash must prevent write');
  const absent = await tail.appendToPreviousMessageTail({ body: '不可写', expectedMessageId: 8, expectedChatId: 'chat-a' });
  assert(!absent.ok && absent.code === 'target-deleted' && writes === 0, 'deleted frozen target must not silently fall back to a different floor');
  reset([assistant(3), assistant(4, '较新正文')]);
  const explicit = await tail.appendToPreviousMessageTail({ body: '明确选定', expectedMessageId: 3, expectedRole: 'assistant', expectedBeforeHash: batch.contentHash('原文'), expectedChatId: 'chat-a' });
  assert(explicit.ok && explicit.messageId === 3 && messages[1].message === '较新正文', 'explicit validated assistant target must remain supported');

  reset();
  const originalRead = window.getChatMessages;
  let exactReads = 0;
  window.getChatMessages = (range, options) => {
    if (range === 3 && ++exactReads === 2) messages[0].role = 'user';
    return originalRead(range, options);
  };
  const changedDuringConfirm = await tail.appendToPreviousMessageTail({ body: '不可写', expectedMessageId: 3, expectedRole: 'assistant', expectedBeforeHash: batch.contentHash('原文'), expectedChatId: 'chat-a' });
  assert(!changedDuringConfirm.ok && changedDuringConfirm.code === 'invalid-role' && writes === 0, 'immediate pre-write re-read must catch a changed role');

  reset();
  window.setChatMessages = async () => { writes++; };
  const notPersisted = await tail.appendToPreviousMessageTail({ body: '宿主未保存', expectedChatId: 'chat-a' });
  assert(!notPersisted.ok && notPersisted.code === 'readback-mismatch' && notPersisted.readback?.ok === false, 'resolved write promise without persistence must not be accepted');

  reset();
  currentChat = 'chat-b';
  const switched = await tail.appendToPreviousMessageTail({ body: '不应写入新聊天', batchId: 'switch-fixture', expectedChatId: 'chat-a' });
  assert(!switched.ok && switched.code === 'chat-changed' && writes === 0, 'chat switch must block append');
  currentChat = '';
  const noChat = await tail.appendToPreviousMessageTail({ body: '不可写' });
  assert(!noChat.ok && noChat.code === 'chat-unavailable' && writes === 0, 'unknown current chat must not receive a write');
  console.log('PASS V1 history-tail adapter runtime fixture');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

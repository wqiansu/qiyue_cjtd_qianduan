process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: 'commonjs', moduleResolution: 'node' });
require('ts-node/register/transpile-only');

const assert = (value, message) => { if (!value) throw new Error(message); };

async function main() {
  const batch = require('../src/前端悬浮球V1/lib/world/inject-batch.ts');
  const draft = require('../src/前端悬浮球V1/lib/world/input-draft-inject.ts');

  const textarea = { value: '玩家原始草稿', dispatchEvent() {}, focus() {} };
  let chatId = 'simulation-chat';
  let message = { message_id: 8, role: 'assistant', name: '角色', message: '上一层正文' };
  const worldbook = [];

  global.window = { parent: null, SillyTavern: { getCurrentChatId: () => chatId } };
  window.parent = window;
  global.document = { querySelector: selector => selector.includes('send_textarea') ? textarea : null };
  window.getChatMessages = range => range === '0-{{lastMessageId}}' || range === 8 ? [{ ...message }] : [];
  window.setChatMessages = async items => { message = { ...message, ...items[0] }; };
  window.getCharWorldbookNames = () => ({ primary: 'simulation-book', additional: [] });
  window.getWorldbook = async () => worldbook.map(x => ({ ...x }));
  window.updateWorldbookWith = async (_book, updater) => {
    const next = await updater(worldbook.map(x => ({ ...x })));
    worldbook.splice(0, worldbook.length, ...next.map(x => ({ ...x })));
    return worldbook;
  };
  window.deleteWorldbookEntries = async (_book, predicate) => {
    for (let i = worldbook.length - 1; i >= 0; i--) if (predicate(worldbook[i])) worldbook.splice(i, 1);
  };

  const draftBatch = batch.createInjectBatch({
    appId: 'simulation', target: 'chat-draft', chatId,
    segments: [{ segmentId: 'draft', title: '模拟草稿', kind: 'fact', body: '草稿资料', contentHash: batch.contentHash('草稿资料') }],
  });
  const draftApplied = draft.appendToInputDraft({ body: '草稿资料', batchId: draftBatch.batchId, expectedChatId: chatId });
  assert(draftApplied.ok && textarea.value.includes('草稿资料'), 'chat draft append');
  const draftDuplicate = draft.appendToInputDraft({ body: '草稿资料', batchId: draftBatch.batchId, expectedChatId: chatId });
  assert(draftDuplicate.ok && draftDuplicate.code === 'duplicate', 'same chat draft batch must be idempotent');
  const draftUndo = draft.undoInputDraft({ batchId: draftBatch.batchId, before: draftApplied.before, afterHash: draftApplied.afterHash, expectedChatId: chatId });
  assert(draftUndo.ok && textarea.value === '玩家原始草稿', 'chat draft undo');

  const tail = require('../src/前端悬浮球V1/lib/world/message-tail-inject.ts');
  const tailApplied = await tail.appendToPreviousMessageTail({ body: '历史资料', batchId: 'simulation-tail', expectedChatId: chatId });
  assert(tailApplied.ok && message.message.includes('历史资料'), 'history tail append');
  assert(tailApplied.readback?.ok && tailApplied.receipt?.status === 'applied', 'history tail host readback receipt');
  const tailUndo = await tail.undoPreviousMessageTail({ batchId: 'simulation-tail', messageId: 8, afterHash: tailApplied.afterHash, expectedChatId: chatId });
  assert(tailUndo.ok && message.message === '上一层正文', 'history tail undo');
  assert(tailUndo.readback?.ok && tailUndo.receipt?.status === 'undone', 'history tail undo readback receipt');

  const deletedTail = await tail.appendToPreviousMessageTail({ body: '删除目标', batchId: 'simulation-delete', expectedChatId: chatId });
  assert(deletedTail.ok, 'history tail deletion fixture append');
  window.getChatMessages = () => [];
  const deletedUndo = await tail.undoPreviousMessageTail({ batchId: 'simulation-delete', messageId: 8, afterHash: deletedTail.afterHash, expectedChatId: chatId });
  assert(!deletedUndo.ok && deletedUndo.code === 'target-deleted', 'history tail deletion guard');
  message = { message_id: 8, role: 'assistant', name: '角色', message: '上一层正文' };
  window.getChatMessages = range => range === '0-{{lastMessageId}}' || range === 8 ? [{ ...message }] : [];

  const wb = require('../src/前端悬浮球V1/lib/world/wb-sync.ts');
  const wbBatch = batch.createInjectBatch({
    appId: 'simulation', target: 'worldbook', chatId,
    segments: [{ segmentId: 'wb', title: '模拟世界书', kind: 'fact', body: '世界书资料', contentHash: batch.contentHash('世界书资料') }],
  });
  const wbApplied = await wb.syncWorldbookBatch({ batch: wbBatch, segments: [{ segmentId: 'wb', appId: 'simulation', appName: '模拟', memType: '事实', memKey: 'simulation:wb', title: '模拟', content: '世界书资料' }] });
  assert(wbApplied.status === 'applied' && worldbook.length === 1, 'worldbook batch apply');
  const wbUndo = await wb.undoWorldbookBatch(wbApplied.batch);
  assert(wbUndo.ok && worldbook.length === 0, 'worldbook batch undo');

  chatId = 'other-chat';
  const stale = draft.appendToInputDraft({ body: '不应写入旧聊天', batchId: 'stale', expectedChatId: 'simulation-chat' });
  assert(!stale.ok && stale.code === 'chat-changed', 'chat switch guard');
  console.log('PASS V1 end-to-end injection simulation: draft, history tail, worldbook batch, undo, chat switch guard');
}

main().catch(error => { console.error(error); process.exitCode = 1; });

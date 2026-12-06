import { getRoot, getTavernChatId } from '../tavern-api';
import { contentHash, nextInjectBatchId } from './inject-batch';

// The input-draft adapter is also part of the live-watch acceptance surface.

export type InputDraftResultCode =
  | 'applied'
  | 'duplicate'
  | 'empty-body'
  | 'input-unavailable'
  | 'chat-unavailable'
  | 'chat-changed'
  | 'input-changed'
  | 'undo-conflict'
  | 'write-failed';
export type InputDraftResult = {
  ok: boolean;
  code: InputDraftResultCode;
  batchId: string;
  beforeHash?: string;
  afterHash?: string;
  before?: string;
  after?: string;
  chatId?: string;
  message?: string;
};

function currentChatId(): string {
  return getTavernChatId();
}

function inputBox(): HTMLTextAreaElement | null {
  try {
    const doc = (getRoot() as any)?.document || document;
    return (doc.querySelector('#send_textarea') ||
      doc.querySelector('textarea#send_textarea')) as HTMLTextAreaElement | null;
  } catch {
    return null;
  }
}

function fail(code: InputDraftResultCode, batchId: string, message: string): InputDraftResult {
  return { ok: false, code, batchId, message };
}

// 批次凭据放在 textarea 的 data 属性，不污染最终发给模型的用户文本。
const INPUT_BATCH_ATTR = 'data-th-world-batches';
const inputBatchMemory = new WeakMap<HTMLTextAreaElement, Record<string, string>>();
function readInputBatches(ta: HTMLTextAreaElement): Record<string, string> {
  try {
    const raw = typeof ta.getAttribute === 'function' ? ta.getAttribute(INPUT_BATCH_ATTR) : null;
    const parsed = raw ? JSON.parse(raw) : inputBatchMemory.get(ta) || {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
function writeInputBatches(ta: HTMLTextAreaElement, batches: Record<string, string>): void {
  inputBatchMemory.set(ta, { ...batches });
  if (typeof ta.setAttribute !== 'function') return;
  if (Object.keys(batches).length) ta.setAttribute(INPUT_BATCH_ATTR, JSON.stringify(batches));
  else ta.removeAttribute(INPUT_BATCH_ATTR);
}

export function appendToInputDraft(args: {
  body: string;
  batchId?: string;
  expectedChatId?: string;
  expectedBeforeHash?: string;
}): InputDraftResult {
  const batchId = args.batchId || nextInjectBatchId('draft');
  const body = args.body.trim();
  if (!body) return fail('empty-body', batchId, '注入内容为空');
  const chatId = currentChatId();
  if (args.expectedChatId && !chatId) return fail('chat-unavailable', batchId, '无法确认当前聊天，未写入草稿');
  if (args.expectedChatId && chatId && args.expectedChatId !== chatId)
    return fail('chat-changed', batchId, '聊天已切换');
  const ta = inputBox();
  if (!ta) return fail('input-unavailable', batchId, '没有找到酒馆输入框');
  const before = ta.value || '';
  const beforeHash = contentHash(before);
  if (args.expectedBeforeHash && args.expectedBeforeHash !== beforeHash)
    return fail('input-changed', batchId, '输入框内容已被修改');
  const batches = readInputBatches(ta);
  if (batches[batchId] === beforeHash)
    return { ok: true, code: 'duplicate', batchId, beforeHash, afterHash: beforeHash, before, after: before, chatId };
  delete batches[batchId];
  const after = before.replace(/\s+$/, '') ? `${before.replace(/\s+$/, '')}\n\n${body}` : body;
  if (after === before)
    return { ok: true, code: 'duplicate', batchId, beforeHash, afterHash: beforeHash, before, after: before, chatId };
  try {
    ta.value = after;
    batches[batchId] = contentHash(after);
    writeInputBatches(ta, batches);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    try {
      ta.focus();
    } catch {
      /* focus is best effort */
    }
    return { ok: true, code: 'applied', batchId, beforeHash, afterHash: contentHash(after), before, after, chatId };
  } catch (error) {
    return fail('write-failed', batchId, error instanceof Error ? error.message : '写入输入框失败');
  }
}

export function undoInputDraft(args: {
  batchId: string;
  afterHash: string;
  before: string;
  expectedChatId?: string;
}): InputDraftResult {
  const chatId = currentChatId();
  if (args.expectedChatId && !chatId) return fail('chat-unavailable', args.batchId, '无法确认当前聊天，未撤销草稿');
  if (args.expectedChatId && chatId && args.expectedChatId !== chatId)
    return fail('chat-changed', args.batchId, '聊天已切换');
  const ta = inputBox();
  if (!ta) return fail('input-unavailable', args.batchId, '没有找到酒馆输入框');
  const current = ta.value || '';
  if (contentHash(current) !== args.afterHash) return fail('undo-conflict', args.batchId, '输入框已被编辑，未撤销');
  try {
    ta.value = args.before;
    const batches = readInputBatches(ta);
    delete batches[args.batchId];
    writeInputBatches(ta, batches);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return {
      ok: true,
      code: 'applied',
      batchId: args.batchId,
      beforeHash: args.afterHash,
      afterHash: contentHash(args.before),
      before: current,
      after: args.before,
      chatId,
    };
  } catch (error) {
    return fail('write-failed', args.batchId, error instanceof Error ? error.message : '撤销输入框追加失败');
  }
}

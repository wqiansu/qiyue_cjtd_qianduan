import { getRoot, getTavernChatId } from '../tavern-api';
import {
  buildMarkedTail,
  contentHash,
  hasInjectMarker,
  parseMarkedExtras,
  removeMarkedTail,
  replaceMarkedTail,
  containsInjectControlMarker,
  type InjectBatch,
  nextInjectBatchId,
} from './inject-batch';

export type PreviousMessage = {
  messageId: number;
  role: 'system' | 'assistant' | 'user' | string;
  message: string;
  name?: string;
  chatId?: string;
  isHidden?: boolean;
};

export type MessageTailResultCode =
  | 'applied'
  | 'duplicate'
  | 'no-previous-message'
  | 'empty-body'
  | 'invalid-marker-content'
  | 'api-unavailable'
  | 'chat-unavailable'
  | 'chat-changed'
  | 'message-changed'
  | 'invalid-role'
  | 'target-hidden'
  | 'write-failed'
  | 'readback-unavailable'
  | 'readback-mismatch'
  | 'target-deleted'
  | 'undo-conflict'
  | 'marker-missing';

export type MessageTailReadbackReceipt = {
  phase: 'apply' | 'undo';
  source: 'getChatMessages' | 'unavailable';
  ok: boolean;
  chatId?: string;
  messageId: number;
  expectedHash: string;
  actualHash?: string;
  role?: string;
  present: boolean;
  observedAt: number;
  reason?: string;
};

export type MessageTailReceipt = {
  operation: 'append' | 'undo';
  status: 'applied' | 'duplicate' | 'undone' | 'failed';
  batchId: string;
  chatId?: string;
  messageId?: number;
  beforeHash?: string;
  afterHash?: string;
  readback?: MessageTailReadbackReceipt;
  observedAt: number;
};

export type MessageTailApplyResult = {
  ok: boolean;
  code: MessageTailResultCode;
  batchId: string;
  messageId?: number;
  beforeHash?: string;
  afterHash?: string;
  before?: string;
  after?: string;
  message?: string;
  readback?: MessageTailReadbackReceipt;
  receipt?: MessageTailReceipt;
};

export type MessageTailUndoResult = MessageTailApplyResult;

function api<T = any>(name: string): T | null {
  try {
    const root = getRoot() as any;
    if (typeof root?.[name] === 'function') return root[name] as T;
    if (typeof root?.TavernHelper?.[name] === 'function') return root.TavernHelper[name] as T;
    if (typeof window !== 'undefined') {
      const w = window as any;
      if (typeof w[name] === 'function') return w[name] as T;
      if (typeof w.TavernHelper?.[name] === 'function') return w.TavernHelper[name] as T;
    }
  } catch (e) {
    void e;
  }
  return null;
}

function currentChatId(): string {
  return getTavernChatId();
}

function messageText(message: any): string {
  return typeof message?.message === 'string' ? message.message : '';
}

/** Uses the selected swipe of the newest visible assistant body, never a user turn. */
export function readLatestAssistantMessage(): PreviousMessage | null {
  const get = api<typeof getChatMessages>('getChatMessages');
  if (!get) return null;
  try {
    const result = get('0-{{lastMessageId}}', { role: 'assistant', hide_state: 'unhidden', include_swipes: false });
    const item = [...result].reverse().find(item =>
      item.role === 'assistant' && !item.is_hidden && Number.isInteger(item.message_id) &&
      item.message_id >= 0 && messageText(item).trim(),
    );
    if (!item) return null;
    return {
      messageId: item.message_id,
      role: String(item.role || ''),
      message: messageText(item),
      name: typeof item.name === 'string' ? item.name : undefined,
      chatId: currentChatId() || undefined,
      isHidden: item.is_hidden,
    };
  } catch (e) {
    void e;
    return null;
  }
}

// Preserve the public adapter name used by existing integrations.
export const readPreviousMessage = readLatestAssistantMessage;

function readMessageById(messageId: number): PreviousMessage | null {
  return readMessageByIdChecked(messageId).target;
}

function readMessageByIdChecked(messageId: number): { target: PreviousMessage | null; available: boolean } {
  const get = api<typeof getChatMessages>('getChatMessages');
  if (!get) return { target: null, available: false };
  if (!Number.isInteger(messageId) || messageId < 0) return { target: null, available: true };
  try {
    const result = get(messageId, { include_swipes: false });
    const item = Array.isArray(result) ? result.find(x => Number(x?.message_id) === messageId) || result[0] : null;
    if (!item || Number(item.message_id) !== messageId) return { target: null, available: true };
    return {
      available: true,
      target: {
        messageId,
        role: String(item.role || ''),
        message: messageText(item),
        name: typeof item.name === 'string' ? item.name : undefined,
        chatId: currentChatId() || undefined,
        isHidden: item.is_hidden,
      },
    };
  } catch (e) {
    void e;
    return { target: null, available: false };
  }
}

function writeMessage(messageId: number, message: string): Promise<void> | null {
  const set =
    api<
      (
        items: Array<{ message_id: number; message: string }>,
        options?: { refresh?: 'none' | 'affected' | 'all' },
      ) => Promise<void>
    >('setChatMessages');
  if (!set) return null;
  try {
    return Promise.resolve(set([{ message_id: messageId, message }], { refresh: 'affected' }));
  } catch (e) {
    return Promise.reject(e);
  }
}

function failure(code: MessageTailResultCode, batchId: string, message?: string): MessageTailApplyResult {
  return { ok: false, code, batchId, message };
}

function makeReceipt(args: Omit<MessageTailReceipt, 'observedAt'>): MessageTailReceipt {
  return { ...args, observedAt: Date.now() };
}

/**
 * A successful setChatMessages promise only proves the adapter resolved. The
 * host is the source of truth, so every write is immediately read back by
 * message id and verified against the expected content hash.
 */
function readbackMessage(
  messageId: number,
  expectedHash: string,
  phase: 'apply' | 'undo',
  expectedChatId?: string,
): { readback: MessageTailReadbackReceipt; code?: MessageTailResultCode; message?: string; target?: PreviousMessage } {
  const observedAt = Date.now();
  const chatId = currentChatId() || undefined;
  if (expectedChatId && !chatId) {
    return {
      readback: {
        phase, source: 'unavailable', ok: false, chatId, messageId, expectedHash,
        present: false, observedAt, reason: '无法确认当前聊天',
      },
      code: 'chat-unavailable',
      message: '无法确认当前聊天，未确认历史正文写回',
    };
  }
  if (expectedChatId && chatId && expectedChatId !== chatId) {
    return {
      readback: {
        phase, source: 'getChatMessages', ok: false, chatId, messageId, expectedHash,
        present: false, observedAt, reason: '聊天已切换',
      },
      code: 'chat-changed',
      message: '聊天已切换，未确认历史正文写回',
    };
  }
  const checkedTarget = readMessageByIdChecked(messageId);
  if (!checkedTarget.available) {
    return {
      readback: {
        phase, source: 'unavailable', ok: false, chatId, messageId, expectedHash,
        present: false, observedAt, reason: '宿主消息回读 API 不可用',
      },
      code: 'readback-unavailable',
      message: '宿主消息回读 API 不可用，未确认历史正文写回',
    };
  }
  const target = checkedTarget.target;
  if (!target) {
    return {
      readback: {
        phase, source: 'getChatMessages', ok: false, chatId, messageId, expectedHash,
        present: false, observedAt, reason: '目标楼层不存在',
      },
      code: 'target-deleted',
      message: '目标聊天记录已删除，未确认历史正文写回',
    };
  }
  const actualHash = contentHash(target.message);
  const validRole = target.role === 'assistant';
  const ok = actualHash === expectedHash && validRole && !target.isHidden;
  return {
    target,
    readback: {
      phase, source: 'getChatMessages', ok, chatId, messageId, expectedHash,
      actualHash, role: target.role, present: true, observedAt,
      reason: ok ? undefined : !validRole ? '目标已不是 AI 正文' : target.isHidden ? '目标楼层已隐藏' : '宿主回读正文与预期不一致',
    },
    ...(ok ? {} : {
      code: !validRole ? 'invalid-role' as const : target.isHidden ? 'target-hidden' as const : 'readback-mismatch' as const,
      message: !validRole ? '目标已不是 AI 正文，未确认写回' : target.isHidden ? '目标楼层已隐藏，未确认写回' : '宿主回读正文与预期不一致，未确认历史正文写回',
    }),
  };
}

/**
 * Append one marked block to the selected assistant body. The message is re-read
 * immediately before writing so a concurrent edit becomes a visible conflict.
 */
export async function appendToPreviousMessageTail(args: {
  body: string;
  batchId?: string;
  appId?: string;
  appName?: string;
  title?: string;
  kind?: string;
  createdAt?: number;
  expectedChatId?: string;
  expectedMessageId?: number;
  expectedRole?: string;
  expectedBeforeHash?: string;
}): Promise<MessageTailApplyResult> {
  const batchId = args.batchId || nextInjectBatchId('tail');
  const body = args.body.trim();
  if (!body) return failure('empty-body', batchId, '注入内容为空');
  if (containsInjectControlMarker(body)) return failure('invalid-marker-content', batchId, '正文包含保留的注入标签，已阻止写入');
  const expectedChat = args.expectedChatId;
  const actualChat = currentChatId();
  if (!actualChat) return failure('chat-unavailable', batchId, '无法确认当前聊天，未写回历史正文');
  if (expectedChat && !actualChat) return failure('chat-unavailable', batchId, '无法确认当前聊天，未写回历史正文');
  if (expectedChat && actualChat && expectedChat !== actualChat) return failure('chat-changed', batchId, '聊天已切换');
  if (!api('getChatMessages') || !api('setChatMessages'))
    return failure('api-unavailable', batchId, '聊天消息 API 不可用');
  const target = args.expectedMessageId !== undefined ? readMessageById(args.expectedMessageId) : readLatestAssistantMessage();
  if (!target) return failure(args.expectedMessageId !== undefined ? 'target-deleted' : 'no-previous-message', batchId, '没有可写入的 AI 正文');
  if (target.role !== 'assistant' || (args.expectedRole !== undefined && args.expectedRole !== target.role))
    return failure('invalid-role', batchId, '只能追加到 AI 正文，目标角色已变化');
  if (target.isHidden) return failure('target-hidden', batchId, '目标楼层已隐藏，未写入');
  if (!target.message.trim()) return failure('empty-body', batchId, '目标 AI 正文为空，未写入');
  if (args.expectedMessageId !== undefined && target.messageId !== args.expectedMessageId)
    return failure('message-changed', batchId, '目标楼层已变化');
  const before = target.message;
  const beforeHash = contentHash(before);
  if (args.expectedBeforeHash && args.expectedBeforeHash !== beforeHash)
    return failure('message-changed', batchId, '目标正文已被修改');
  if (hasInjectMarker(before, batchId))
    {
      const checked = readbackMessage(target.messageId, beforeHash, 'apply', expectedChat || actualChat || undefined);
      if (!checked.readback.ok) return { ...failure(checked.code || 'readback-mismatch', batchId, checked.message), messageId: target.messageId, beforeHash, afterHash: beforeHash, before, after: before, readback: checked.readback, receipt: makeReceipt({ operation: 'append', status: 'failed', batchId, chatId: checked.readback.chatId, messageId: target.messageId, beforeHash, afterHash: beforeHash, readback: checked.readback }) };
      return {
        ok: true,
        code: 'duplicate',
        batchId,
        messageId: target.messageId,
        beforeHash,
        afterHash: beforeHash,
        before,
        after: before,
        readback: checked.readback,
        receipt: makeReceipt({ operation: 'append', status: 'duplicate', batchId, chatId: checked.readback.chatId, messageId: target.messageId, beforeHash, afterHash: beforeHash, readback: checked.readback }),
      };
    }
  const marked = buildMarkedTail(body, batchId, {
    appId: args.appId,
    appName: args.appName,
    title: args.title,
    kind: args.kind,
    createdAt: args.createdAt,
    status: 'applied',
  });
  const after = `${before}\n\n${marked}`;
  const afterHash = contentHash(after);
  try {
    const frozen = readbackMessage(target.messageId, beforeHash, 'apply', expectedChat || actualChat);
    if (!frozen.readback.ok) return failure(frozen.code || 'message-changed', batchId, frozen.message);
    await writeMessage(target.messageId, after);
    const checked = readbackMessage(target.messageId, afterHash, 'apply', expectedChat || actualChat || undefined);
    if (!checked.readback.ok) return { ...failure(checked.code || 'readback-mismatch', batchId, checked.message), messageId: target.messageId, beforeHash, afterHash, before, after, readback: checked.readback, receipt: makeReceipt({ operation: 'append', status: 'failed', batchId, chatId: checked.readback.chatId, messageId: target.messageId, beforeHash, afterHash, readback: checked.readback }) };
    return { ok: true, code: 'applied', batchId, messageId: target.messageId, beforeHash, afterHash, before, after, readback: checked.readback, receipt: makeReceipt({ operation: 'append', status: 'applied', batchId, chatId: checked.readback.chatId, messageId: target.messageId, beforeHash, afterHash, readback: checked.readback }) };
  } catch (e) {
    return failure('write-failed', batchId, e instanceof Error ? e.message : '写回聊天记录失败');
  }
}

/** Undo is optimistic: it refuses to overwrite any edits made after apply. */
export async function undoPreviousMessageTail(args: {
  batchId: string;
  messageId: number;
  afterHash: string;
  expectedChatId?: string;
}): Promise<MessageTailUndoResult> {
  const batchId = args.batchId;
  const actualChat = currentChatId();
  if (!actualChat) return failure('chat-unavailable', batchId, '无法确认当前聊天，未撤销历史正文');
  if (args.expectedChatId && !actualChat)
    return failure('chat-unavailable', batchId, '无法确认当前聊天，未撤销历史正文');
  if (args.expectedChatId && actualChat && args.expectedChatId !== actualChat)
    return failure('chat-changed', batchId, '聊天已切换');
  if (!api('getChatMessages') || !api('setChatMessages'))
    return failure('api-unavailable', batchId, '聊天消息 API 不可用');
  const target = readMessageById(args.messageId);
  if (!target) {
    const checked = readbackMessage(args.messageId, args.afterHash, 'undo', args.expectedChatId || actualChat || undefined);
    return {
      ...failure(checked.code || 'target-deleted', batchId, checked.message || '目标聊天记录不存在'),
      messageId: args.messageId,
      beforeHash: args.afterHash,
      readback: checked.readback,
      receipt: makeReceipt({
        operation: 'undo', status: 'failed', batchId, chatId: checked.readback.chatId,
        messageId: args.messageId, beforeHash: args.afterHash, readback: checked.readback,
      }),
    };
  }
  if (target.role !== 'assistant') return failure('invalid-role', batchId, '目标已不是 AI 正文，未撤销');
  if (target.isHidden) return failure('target-hidden', batchId, '目标楼层已隐藏，未撤销');
  const before = target.message;
  if (contentHash(before) !== args.afterHash) return failure('undo-conflict', batchId, '目标正文已被修改，未撤销');
  const after = removeMarkedTail(before, batchId);
  if (after === null) return failure('marker-missing', batchId, '找不到本批次的注入标记');
  const afterHash = contentHash(after);
  try {
    const frozen = readbackMessage(target.messageId, args.afterHash, 'undo', args.expectedChatId || actualChat);
    if (!frozen.readback.ok) return failure(frozen.code || 'undo-conflict', batchId, frozen.message);
    await writeMessage(target.messageId, after);
    const checked = readbackMessage(target.messageId, afterHash, 'undo', args.expectedChatId || actualChat || undefined);
    if (!checked.readback.ok) return { ...failure(checked.code || 'readback-mismatch', batchId, checked.message), messageId: target.messageId, beforeHash: args.afterHash, afterHash, before, after, readback: checked.readback, receipt: makeReceipt({ operation: 'undo', status: 'failed', batchId, chatId: checked.readback.chatId, messageId: target.messageId, beforeHash: args.afterHash, afterHash, readback: checked.readback }) };
    return {
      ok: true,
      code: 'applied',
      batchId,
      messageId: target.messageId,
      beforeHash: args.afterHash,
      afterHash,
      before,
      after,
      readback: checked.readback,
      receipt: makeReceipt({ operation: 'undo', status: 'undone', batchId, chatId: checked.readback.chatId, messageId: target.messageId, beforeHash: args.afterHash, afterHash, readback: checked.readback }),
    };
  } catch (e) {
    return failure('write-failed', batchId, e instanceof Error ? e.message : '撤销聊天记录写回失败');
  }
}

export function applyTailResultToBatch(batch: InjectBatch, result: MessageTailApplyResult): InjectBatch {
  return {
    ...batch,
    status: result.ok ? 'applied' : 'failed',
    messageId: result.messageId,
    messageBeforeHash: result.beforeHash,
    messageAfterHash: result.afterHash,
    failures: result.ok
      ? batch.failures
      : [...(batch.failures || []), { code: result.code, message: result.message || result.code }],
  };
}

export type AssistantFloorSummary = {
  messageId: number;
  role: string;
  name: string;
  snippet: string;
  extraCount: number;
  chatId: string;
  hash: string;
};

/** List recent visible assistant floors (newest first) so the user can pick any floor to embed into. */
export function listAssistantMessages(limit = 40): AssistantFloorSummary[] {
  const get = api<typeof getChatMessages>('getChatMessages');
  if (!get) return [];
  try {
    const chatId = currentChatId() || '';
    const result = get('0-{{lastMessageId}}', { role: 'assistant', hide_state: 'unhidden', include_swipes: false });
    if (!Array.isArray(result)) return [];
    const items: AssistantFloorSummary[] = [];
    for (let i = result.length - 1; i >= 0 && items.length < limit; i--) {
      const item = result[i];
      if (!item || item.role !== 'assistant' || item.is_hidden || !Number.isInteger(item.message_id) || item.message_id < 0) continue;
      const raw = messageText(item);
      if (!raw.trim()) continue;
      const extras = parseMarkedExtras(raw);
      const plain = raw
        .replace(/<world_extra\b[^>]*>[\s\S]*?<\/world_extra>/gi, '')
        .replace(/\[\[th-world-inject:[\w-]+\]\][\s\S]*?\[\[\/th-world-inject:[\w-]+\]\]/g, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      items.push({
        messageId: item.message_id,
        role: String(item.role || 'assistant'),
        name: String(item.name || 'AI'),
        snippet: plain.slice(0, 44) || '（无正文摘要）',
        extraCount: extras.length,
        chatId,
        hash: contentHash(raw),
      });
    }
    return items;
  } catch (e) {
    void e;
    return [];
  }
}

export type ChatEmbeddedExtra = {
  messageId: number;
  chatId: string;
  batchId: string;
  appId: string;
  appName: string;
  title: string;
  kind: string;
  body: string;
  chars: number;
  messageHash: string;
  format: 'xml' | 'legacy';
};

/** Scan current chat visible assistant messages and list all embedded <world_extra> blocks (newest floor first). */
export function listChatEmbeddedExtras(): ChatEmbeddedExtra[] {
  const get = api<typeof getChatMessages>('getChatMessages');
  if (!get) return [];
  try {
    const chatId = currentChatId() || '';
    const result = get('0-{{lastMessageId}}', { role: 'assistant', hide_state: 'unhidden', include_swipes: false });
    if (!Array.isArray(result)) return [];
    const out: ChatEmbeddedExtra[] = [];
    for (let i = result.length - 1; i >= 0; i--) {
      const item = result[i];
      if (!item || item.role !== 'assistant' || item.is_hidden || !Number.isInteger(item.message_id)) continue;
      const raw = messageText(item);
      const blocks = parseMarkedExtras(raw);
      if (!blocks.length) continue;
      const hash = contentHash(raw);
      for (let j = blocks.length - 1; j >= 0; j--) {
        const b = blocks[j];
        out.push({
          messageId: item.message_id,
          chatId,
          batchId: b.id,
          appId: b.appId || '',
          appName: b.appName || '注入台',
          title: b.title || '嵌入资料',
          kind: b.kind || 'fact',
          body: b.body,
          chars: b.body.length,
          messageHash: hash,
          format: b.format,
        });
      }
    }
    return out;
  } catch (e) {
    void e;
    return [];
  }
}

/** Edit an existing <world_extra> block on a specific floor in-place with optimistic concurrency & readback. */
export async function editMessageTailExtra(args: {
  messageId: number;
  batchId: string;
  nextBody: string;
  nextTitle?: string;
  expectedChatId?: string;
  expectedBeforeHash?: string;
}): Promise<MessageTailApplyResult> {
  const { batchId, messageId } = args;
  const trimmed = String(args.nextBody || '').trim();
  if (!trimmed) return failure('empty-body', batchId, '内容不能为空');
  if (containsInjectControlMarker(trimmed)) return failure('invalid-marker-content', batchId, '正文包含保留标签，已阻止保存');
  const actualChat = currentChatId();
  if (!actualChat) return failure('chat-unavailable', batchId, '无法确认当前聊天');
  if (args.expectedChatId && args.expectedChatId !== actualChat) return failure('chat-changed', batchId, '聊天已切换');
  if (!api('getChatMessages') || !api('setChatMessages')) return failure('api-unavailable', batchId, '聊天消息 API 不可用');
  const target = readMessageById(messageId);
  if (!target) return failure('target-deleted', batchId, '目标楼层不存在');
  if (target.role !== 'assistant') return failure('invalid-role', batchId, '目标楼层不是 AI 正文');
  if (target.isHidden) return failure('target-hidden', batchId, '目标楼层已隐藏');
  const before = target.message;
  const beforeHash = contentHash(before);
  if (args.expectedBeforeHash && args.expectedBeforeHash !== beforeHash) return failure('message-changed', batchId, '该楼层内容已被修改，请刷新后重试');
  const after = replaceMarkedTail(before, batchId, trimmed, args.nextTitle ? { title: args.nextTitle } : undefined);
  if (after === null) return failure('marker-missing', batchId, '找不到可安全编辑的嵌入标签');
  const afterHash = contentHash(after);
  try {
    await writeMessage(messageId, after);
    const checked = readbackMessage(messageId, afterHash, 'apply', actualChat);
    if (!checked.readback.ok) return failure(checked.code || 'readback-mismatch', batchId, checked.message);
    return { ok: true, code: 'applied', batchId, messageId, beforeHash, afterHash, before, after, readback: checked.readback };
  } catch (e) {
    return failure('write-failed', batchId, e instanceof Error ? e.message : '保存失败');
  }
}

/** Remove an embedded <world_extra> (or legacy block) from a specific floor safely. */
export async function removeMessageTailExtra(args: {
  messageId: number;
  batchId: string;
  expectedChatId?: string;
}): Promise<MessageTailUndoResult> {
  const target = readMessageById(args.messageId);
  if (!target) return failure('target-deleted', args.batchId, '目标楼层不存在');
  return undoPreviousMessageTail({
    batchId: args.batchId,
    messageId: args.messageId,
    afterHash: contentHash(target.message),
    expectedChatId: args.expectedChatId,
  });
}

/** Smoothly scroll the host SillyTavern chat viewport to a specific message floor. */
export function scrollToChatFloor(messageId: number): boolean {
  try {
    const doc = (getRoot() as any)?.document || document;
    const el = doc.querySelector(`.mes[mesid="${messageId}"]`) as HTMLElement | null;
    if (!el) return false;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return true;
  } catch {
    return false;
  }
}

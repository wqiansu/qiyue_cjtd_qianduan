/**
 * 注入台 V2 数据与生命周期引擎
 *
 * 核心设计：
 *   1. 将底层技术通道收敛为玩家直觉的「三轨生命周期」：
 *      - 仅本轮生效（One-shot）：实时挂载到酒馆 injectPrompts，仅在真实 MESSAGE_RECEIVED 落库后自动卸载；
 *        生成失败或手动点停止时保留在轨道内，绝不静默蒸发（护栏 G11）。
 *      - 持续生效（Pinned）：100% 复用既有 inject-plan 持久化挂载（护栏 G10），零数据丢失。
 *      - 永久归档（Archive）：显式写入角色世界书或嵌入指定 AI 楼层，带实时预览与一键撤销。
 *   2. 统一计算「下一轮最终投喂总览」与估算 Token 预算，彻底告别黑箱。
 */

import {
  getRoot,
  getTavernChatId,
  listInjectPlans,
  effectiveSegments,
  buildSingleSegmentPayload,
  listPersistMounts,
  upsertPersistMount,
  updatePersistMount,
  removePersistMount,
  rehydratePersistMounts,
  syncAppWorldbookSegments,
  undoLastAppWorldbookBatch,
  recordFloorEmbed,
  removeFloorLedger,
  injectWorldPersistent,
  uninjectWorld,
  getPersistentInjectSnapshot,
  appendToInputDraft,
  undoInputDraft,
  listAssistantMessages,
  listChatEmbeddedExtras,
  appendToPreviousMessageTail,
  editMessageTailExtra,
  removeMessageTailExtra,
  scrollToChatFloor,
  listSyncEntries,
  setSyncEntryEnabled,
  deleteSyncEntry,
  getSyncEntryContent,
  updateSyncEntryContent,
  createInjectBatch,
  contentHash,
  type PersistMount,
  type PersistRole,
  type SegmentKind,
  type AssistantFloorSummary,
  type ChatEmbeddedExtra,
  type WbSyncEntryLite,
} from './v1-bridge';

// ==================== 类型定义 ====================

export type OneShotItem = {
  id: string;
  chatId: string;
  title: string;
  sourceName: string;
  body: string;
  depth: number;
  role: PersistRole;
  shouldScan: boolean;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
};

export type PoolSegmentView = {
  appId: string;
  appName: string;
  segId: string;
  name: string;
  desc: string;
  kind: SegmentKind;
  body: string;
  chars: number;
  hasContent: boolean;
};

export type PoolAppGroup = {
  appId: string;
  appName: string;
  filledCount: number;
  totalCount: number;
  totalChars: number;
  segments: PoolSegmentView[];
};

export type DirectorPreset = {
  id: string;
  title: string;
  tag: string;
  depth: number;
  role: PersistRole;
  body: string;
};

export type FinalPromptItem = {
  id: string;
  track: 'oneshot' | 'persist' | 'system';
  trackLabel: string;
  title: string;
  sourceName: string;
  depth: number;
  role: string;
  chars: number;
  tokens: number;
  body: string;
};

export type InjectV2Snapshot = {
  chatId: string;
  oneshots: OneShotItem[];
  persists: PersistMount[];
  systemMounts: Array<{
    id: string;
    title: string;
    source: string;
    depth: number;
    role: string;
    chars: number;
    content: string;
  }>;
  filledApps: PoolAppGroup[];
  emptyApps: PoolAppGroup[];
  floors: AssistantFloorSummary[];
  embeddedExtras: ChatEmbeddedExtra[];
  finalStack: FinalPromptItem[];
  totalActiveChars: number;
  totalActiveTokens: number;
  activeOneShotCount: number;
  activePersistCount: number;
  activeSystemCount: number;
};

export type ActionNotice = {
  ok: boolean;
  msg: string;
  undo?: () => Promise<void> | void;
};

// ==================== 常用导演指令模板 ====================

export const DIRECTOR_PRESETS: readonly DirectorPreset[] = [
  {
    id: 'scene-pace',
    title: '放慢节奏·细腻描写',
    tag: '文风',
    depth: 1,
    role: 'system',
    body: '【导演提示】本轮放慢叙事节奏，重点刻画在场人物的细微神态、声线与环境光影，不要急于推进到下一个场景。',
  },
  {
    id: 'npc-initiative',
    title: '在场角色主动搭话',
    tag: '互动',
    depth: 1,
    role: 'system',
    body: '【导演提示】本轮由在场最具动机的角色主动开启话题或做出一个自然的小动作，把互动选择权留给主角。',
  },
  {
    id: 'scene-shift',
    title: '自然转场提示',
    tag: '剧情',
    depth: 1,
    role: 'system',
    body: '【导演提示】承接当前对话自然收束，并顺理成章引出前往下一地点的契机，交代时间与天气的细微流转。',
  },
  {
    id: 'emotion-focus',
    title: '深化情感与潜台词',
    tag: '关系',
    depth: 1,
    role: 'system',
    body: '【导演提示】本轮突出人物言辞背后的潜台词与克制情绪，保持角色一贯口吻，避免直白说教或 OOC。',
  },
  {
    id: 'hook-event',
    title: '埋入轻量日常突发事件',
    tag: '事件',
    depth: 1,
    role: 'system',
    body: '【导演提示】在当前场景中自然穿插一件贴合此地风物的轻量意外或旁人插曲，作为可供主角选择介入的钩子。',
  },
];

// ==================== 存储与工具 ====================

const ONESHOT_LS_KEY = 'dtc_inject_oneshot_v2';
const ONESHOT_PROMPT_PREFIX = 'dtc_os_';

function hostStorage(): Storage | null {
  try {
    return (getRoot() as any)?.localStorage || window.localStorage || null;
  } catch {
    return null;
  }
}

function activeChatKey(): string {
  return getTavernChatId() || '__default__';
}

export function estimateTokens(text: string): number {
  const s = (text || '').trim();
  if (!s) return 0;
  let cjk = 0;
  let ascii = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x2e80) cjk++;
    else ascii++;
  }
  return Math.max(1, Math.ceil(cjk * 1.15 + ascii / 3.8));
}

function readAllOneShots(): OneShotItem[] {
  try {
    const raw = hostStorage()?.getItem(ONESHOT_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(x => x && typeof x.id === 'string') : [];
  } catch {
    return [];
  }
}

function writeAllOneShots(list: OneShotItem[]): void {
  try {
    hostStorage()?.setItem(ONESHOT_LS_KEY, JSON.stringify(list.slice(0, 80)));
  } catch {
    /* quota best effort */
  }
}

function promptIdForOneShot(id: string): string {
  return `${ONESHOT_PROMPT_PREFIX}${id}`;
}

function syncOneShotToHost(item: OneShotItem): boolean {
  const pid = promptIdForOneShot(item.id);
  if (!item.enabled || !item.body.trim()) {
    uninjectWorld(pid);
    return false;
  }
  return injectWorldPersistent(pid, item.body, {
    depth: item.depth,
    role: item.role,
    should_scan: item.shouldScan,
    title: `[仅本轮] ${item.title}`,
    source: 'dtc-oneshot',
  });
}

// ==================== 变更通知总线 + MESSAGE_RECEIVED 自动卸载 ====================

type ChangeListener = () => void;
const _listeners = new Set<ChangeListener>();
let _lifecycleDisposers: Array<() => void> = [];
let _lifecycleInstalled = false;

function notify(): void {
  for (const fn of Array.from(_listeners)) {
    try {
      fn();
    } catch {
      /* ignore listener errors */
    }
  }
}

export function subscribeInjectV2(fn: ChangeListener): () => void {
  _listeners.add(fn);
  return () => {
    _listeners.delete(fn);
  };
}

/** 重新同步当前聊天的所有启用项（切聊天或重载时调用）。 */
export function rehydrateInjectV2(): void {
  try {
    rehydratePersistMounts();
  } catch {
    /* ignore */
  }
  const cid = activeChatKey();
  const all = readAllOneShots();
  for (const item of all) {
    if (item.chatId === cid && item.enabled && item.body.trim()) {
      syncOneShotToHost(item);
    } else {
      uninjectWorld(promptIdForOneShot(item.id));
    }
  }
  notify();
}

/** 真实收到 AI 回复后，自动卸掉本聊天的所有「仅本轮生效」条目（护栏 G11）。 */
function consumeActiveOneShotsForCurrentChat(): number {
  const cid = activeChatKey();
  const all = readAllOneShots();
  const consumedIds: string[] = [];
  const next = all.filter(item => {
    if (item.chatId === cid && item.enabled) {
      consumedIds.push(item.id);
      return false;
    }
    return true;
  });
  if (!consumedIds.length) return 0;
  for (const id of consumedIds) uninjectWorld(promptIdForOneShot(id));
  writeAllOneShots(next);
  notify();
  return consumedIds.length;
}

export function installInjectV2Lifecycle(): () => void {
  if (_lifecycleInstalled) return () => disposeInjectV2Lifecycle();
  _lifecycleInstalled = true;
  rehydrateInjectV2();

  const root = getRoot() as any;
  const onFn = (window as any).eventOn || root?.eventOn;
  const offFn =
    (window as any).eventRemoveListener ||
    root?.eventRemoveListener ||
    (window as any).eventOff ||
    root?.eventOff;
  const ev = (window as any).tavern_events || root?.tavern_events || {};

  const bind = (eventName: string | undefined, handler: (...args: any[]) => void) => {
    if (!eventName || typeof onFn !== 'function') return;
    try {
      const sub = onFn(eventName, handler);
      _lifecycleDisposers.push(() => {
        try {
          if (sub && typeof sub.stop === 'function') sub.stop();
          else if (typeof offFn === 'function') offFn(eventName, handler);
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore */
    }
  };

  // 仅在真实收到 AI 回复时自动消费本轮一次性注入；生成报错/手动停止时不删，方便一键重试
  bind(ev.MESSAGE_RECEIVED || 'message_received', () => {
    const n = consumeActiveOneShotsForCurrentChat();
    if (n > 0) {
      console.info(`[大同层·注入台V2] 本轮回复已落库，自动卸载 ${n} 条「仅本轮生效」注入`);
    }
  });
  bind(ev.CHAT_CHANGED || 'chat_id_changed', () => {
    rehydrateInjectV2();
  });

  return () => disposeInjectV2Lifecycle();
}

export function disposeInjectV2Lifecycle(): void {
  for (const off of _lifecycleDisposers) {
    try {
      off();
    } catch {
      /* ignore */
    }
  }
  _lifecycleDisposers = [];
  _lifecycleInstalled = false;
  // 卸载本脚本前清理所有 dtc_os_* 宿主挂载，避免重复加载残留
  for (const item of readAllOneShots()) {
    uninjectWorld(promptIdForOneShot(item.id));
  }
}

// ==================== One-shot 增删改 ====================

export function listOneShots(chatId?: string): OneShotItem[] {
  const cid = chatId || activeChatKey();
  return readAllOneShots()
    .filter(x => x.chatId === cid)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function addOneShot(args: {
  title: string;
  body: string;
  sourceName?: string;
  depth?: number;
  role?: PersistRole;
  shouldScan?: boolean;
}): ActionNotice {
  const body = (args.body || '').trim();
  if (!body) return { ok: false, msg: '注入正文为空，未加入「仅本轮生效」' };
  const cid = activeChatKey();
  const now = Date.now();
  const item: OneShotItem = {
    id: `os_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    chatId: cid,
    title: (args.title || '本轮指令').trim(),
    sourceName: (args.sourceName || '手写').trim(),
    body,
    depth: args.depth != null && Number.isFinite(args.depth) ? Math.max(0, Math.floor(args.depth)) : 1,
    role: args.role || 'system',
    shouldScan: !!args.shouldScan,
    enabled: true,
    createdAt: now,
    updatedAt: now,
  };
  const all = readAllOneShots();
  all.unshift(item);
  writeAllOneShots(all);
  syncOneShotToHost(item);
  notify();
  return {
    ok: true,
    msg: `已加入「仅本轮生效」：${item.title}（D${item.depth}，收到回复后自动卸载）`,
    undo: () => {
      removeOneShot(item.id);
    },
  };
}

export function updateOneShot(
  id: string,
  patch: Partial<Pick<OneShotItem, 'title' | 'body' | 'depth' | 'role' | 'shouldScan' | 'enabled'>>,
): boolean {
  const cid = activeChatKey();
  const all = readAllOneShots();
  const idx = all.findIndex(x => x.id === id && x.chatId === cid);
  if (idx < 0) return false;
  const cur = all[idx];
  const next: OneShotItem = {
    ...cur,
    title: patch.title != null ? patch.title.trim() || cur.title : cur.title,
    body: patch.body != null ? patch.body.trim() : cur.body,
    depth: patch.depth != null && Number.isFinite(patch.depth) ? Math.max(0, Math.floor(patch.depth)) : cur.depth,
    role: patch.role || cur.role,
    shouldScan: patch.shouldScan != null ? !!patch.shouldScan : cur.shouldScan,
    enabled: patch.enabled != null ? !!patch.enabled : cur.enabled,
    updatedAt: Date.now(),
  };
  all[idx] = next;
  writeAllOneShots(all);
  syncOneShotToHost(next);
  notify();
  return true;
}

export function removeOneShot(id: string): boolean {
  const cid = activeChatKey();
  const all = readAllOneShots();
  const next = all.filter(x => !(x.id === id && x.chatId === cid));
  uninjectWorld(promptIdForOneShot(id));
  if (next.length !== all.length) {
    writeAllOneShots(next);
    notify();
    return true;
  }
  return false;
}

/** 一键将「仅本轮生效」转正为「持续生效」。 */
export function promoteOneShotToPersist(id: string): ActionNotice {
  const item = listOneShots().find(x => x.id === id);
  if (!item) return { ok: false, msg: '未找到该本轮条目' };
  const res = upsertPersistMount({
    title: item.title,
    source: 'dtc-promoted',
    sourceName: item.sourceName,
    kind: 'direction',
    body: item.body,
    depth: item.depth,
    role: item.role,
    shouldScan: item.shouldScan,
    enabled: item.enabled,
  });
  if (!res.ok) return { ok: false, msg: '转入持续生效失败' };
  removeOneShot(id);
  notify();
  return { ok: true, msg: `已将「${item.title}」转为持续生效（D${res.mount.depth}）` };
}

/** 一键将「持续生效」降级为「仅本轮生效」。 */
export function demotePersistToOneShot(id: string): ActionNotice {
  const m = listPersistMounts().find(x => x.id === id);
  if (!m) return { ok: false, msg: '未找到该持续挂载条目' };
  const addRes = addOneShot({
    title: m.title,
    body: m.body,
    sourceName: m.sourceName,
    depth: m.depth,
    role: m.role,
    shouldScan: m.shouldScan,
  });
  if (!addRes.ok) return addRes;
  removePersistMount(id);
  notify();
  return { ok: true, msg: `已将「${m.title}」转为仅本轮生效` };
}

// ==================== 持续生效（直接复用 V1 inject-plan） ====================

export function addPersistItem(args: {
  title: string;
  body: string;
  source?: string;
  sourceName?: string;
  kind?: SegmentKind;
  depth?: number;
  role?: PersistRole;
  shouldScan?: boolean;
}): ActionNotice {
  const body = (args.body || '').trim();
  if (!body) return { ok: false, msg: '注入正文为空，未加入持续生效' };
  const res = upsertPersistMount({
    title: (args.title || '常驻注入').trim(),
    source: args.source || 'custom',
    sourceName: args.sourceName || '手写',
    kind: args.kind || 'state',
    body,
    depth: args.depth ?? 1,
    role: args.role || 'system',
    shouldScan: !!args.shouldScan,
    enabled: true,
  });
  notify();
  return {
    ok: res.ok,
    msg: res.ok ? `已加入「持续生效」：${res.mount.title}（D${res.mount.depth}）` : '加入持续生效失败',
    undo: () => {
      removePersistMount(res.mount.id);
      notify();
    },
  };
}

export function patchPersistItem(
  id: string,
  patch: Partial<Pick<PersistMount, 'title' | 'body' | 'depth' | 'role' | 'shouldScan' | 'enabled' | 'kind'>>,
): boolean {
  const res = updatePersistMount(id, patch);
  notify();
  return res.ok;
}

export function deletePersistItem(id: string): boolean {
  const ok = removePersistMount(id);
  notify();
  return ok;
}

export function removeSystemMount(id: string): boolean {
  const ok = uninjectWorld(id);
  notify();
  return ok;
}

// ==================== 辅助动作：写入输入框 / 嵌入楼层 / 写入世界书 ====================

export function sendToInputDraft(title: string, body: string): ActionNotice {
  const text = (body || '').trim();
  if (!text) return { ok: false, msg: '内容为空，未写入输入框' };
  const expectedChatId = getTavernChatId();
  const res = appendToInputDraft({ body: text, expectedChatId });
  if (!res.ok) return { ok: false, msg: res.message || '写入输入框失败' };
  return {
    ok: true,
    msg: `已将「${title}」追加到酒馆输入框草稿`,
    undo: () => {
      undoInputDraft({
        batchId: res.batchId,
        before: res.before || '',
        afterHash: res.afterHash || '',
        expectedChatId: res.chatId,
      });
    },
  };
}

export async function archiveToFloor(args: {
  title: string;
  body: string;
  sourceName?: string;
  targetFloorId?: number | null;
}): Promise<ActionNotice> {
  const text = (args.body || '').trim();
  if (!text) return { ok: false, msg: '内容为空，无法嵌入楼层' };
  const chatId = getTavernChatId();
  const batch = createInjectBatch({
    appId: 'dtc-archive',
    target: 'previous-message-tail',
    chatId,
    segments: [
      {
        segmentId: 'archive',
        title: args.title || '归档摘录',
        kind: 'fact',
        body: text,
        contentHash: contentHash(text),
      },
    ],
  });
  const res = await appendToPreviousMessageTail({
    body: text,
    batchId: batch.batchId,
    appId: 'dtc-archive',
    appName: args.sourceName || '注入台V2',
    title: args.title || '归档摘录',
    kind: 'fact',
    expectedChatId: chatId,
    expectedMessageId: args.targetFloorId ?? undefined,
  });
  if (!res.ok) return { ok: false, msg: res.message || '嵌入楼层失败' };
  if (res.messageId != null) {
    recordFloorEmbed({
      batchId: res.batchId,
      chatId: chatId || activeChatKey(),
      messageId: res.messageId,
      appId: 'dtc-archive',
      appName: args.sourceName || '注入台V2',
      title: args.title || '归档摘录',
      kind: 'fact',
      chars: text.length,
      createdAt: Date.now(),
    });
  }
  notify();
  return {
    ok: true,
    msg: `已嵌入 #${res.messageId ?? '?'} 楼（${text.length} 字）`,
    undo: async () => {
      if (res.messageId == null) return;
      await removeMessageTailExtra({ messageId: res.messageId, batchId: res.batchId, expectedChatId: chatId });
      removeFloorLedger(res.batchId);
      notify();
    },
  };
}

export async function archiveAppToWorldbook(appId: string, appName: string): Promise<ActionNotice> {
  try {
    const count = await syncAppWorldbookSegments(appId, { bypassGate: true });
    notify();
    if (!count) return { ok: false, msg: `「${appName}」当前没有可写入世界书的片段` };
    return {
      ok: true,
      msg: `已将「${appName}」共 ${count} 个片段写入角色世界书`,
      undo: async () => {
        await undoLastAppWorldbookBatch(appId);
        notify();
      },
    };
  } catch (e: any) {
    return { ok: false, msg: `写入世界书出错：${e?.message || e}` };
  }
}

export async function updateFloorExtra(messageId: number, batchId: string, nextBody: string): Promise<ActionNotice> {
  const res = await editMessageTailExtra({ messageId, batchId, nextBody, expectedChatId: getTavernChatId() });
  notify();
  return { ok: res.ok, msg: res.ok ? `已更新 #${messageId} 楼归档内容` : res.message || '更新失败' };
}

export async function deleteFloorExtra(messageId: number, batchId: string): Promise<ActionNotice> {
  const res = await removeMessageTailExtra({ messageId, batchId, expectedChatId: getTavernChatId() });
  if (res.ok) removeFloorLedger(batchId);
  notify();
  return { ok: res.ok, msg: res.ok ? `已撤回 #${messageId} 楼归档` : res.message || '撤回失败' };
}

export function locateFloor(messageId: number): boolean {
  return scrollToChatFloor(messageId);
}

export async function loadSyncedWbEntries(): Promise<WbSyncEntryLite[]> {
  try {
    return await listSyncEntries();
  } catch {
    return [];
  }
}

export async function toggleSyncedWbEntry(memKey: string, enabled: boolean): Promise<boolean> {
  const ok = await setSyncEntryEnabled(memKey, enabled);
  notify();
  return ok;
}

export async function removeSyncedWbEntry(memKey: string): Promise<boolean> {
  const ok = await deleteSyncEntry(memKey);
  notify();
  return ok;
}

export async function readSyncedWbEntry(memKey: string): Promise<string> {
  return (await getSyncEntryContent(memKey)) || '';
}

export async function saveSyncedWbEntry(memKey: string, content: string): Promise<boolean> {
  const ok = await updateSyncEntryContent(memKey, content);
  notify();
  return ok;
}

// ==================== 聚合只读快照 ====================

export function collectInjectV2Snapshot(): InjectV2Snapshot {
  const chatId = activeChatKey();
  const oneshots = listOneShots(chatId);
  const persists = listPersistMounts(chatId);
  const persistIds = new Set(persists.map(m => m.id));
  const oneshotPids = new Set(oneshots.map(x => promptIdForOneShot(x.id)));

  const systemMounts = getPersistentInjectSnapshot()
    .filter(r => !persistIds.has(r.id) && !oneshotPids.has(r.id) && (!r.chatId || r.chatId === chatId))
    .map(r => ({
      id: r.id,
      title: r.title || r.id,
      source: r.source || '系统',
      depth: r.depth ?? 1,
      role: r.role || 'system',
      chars: r.chars || (r.content || '').length,
      content: r.content || '',
    }));

  // 左栏素材池：按是否有实际内容自动拆分「非空 App」和「空 App」
  const filledApps: PoolAppGroup[] = [];
  const emptyApps: PoolAppGroup[] = [];
  for (const plan of listInjectPlans()) {
    const segs = effectiveSegments(plan.appId);
    const views: PoolSegmentView[] = [];
    let filledCount = 0;
    let totalChars = 0;
    for (const seg of segs) {
      let body = '';
      try {
        const built = buildSingleSegmentPayload(plan.appId, seg.id);
        body = (built?.wrapped || built?.draft || '').trim();
      } catch {
        body = '';
      }
      const chars = body.length;
      const hasContent = chars > 0;
      if (hasContent) {
        filledCount++;
        totalChars += chars;
      }
      views.push({
        appId: plan.appId,
        appName: plan.appName,
        segId: seg.id,
        name: seg.name,
        desc: seg.desc || '',
        kind: seg.kind,
        body,
        chars,
        hasContent,
      });
    }
    views.sort((a, b) => Number(b.hasContent) - Number(a.hasContent) || b.chars - a.chars);
    const group: PoolAppGroup = {
      appId: plan.appId,
      appName: plan.appName,
      filledCount,
      totalCount: views.length,
      totalChars,
      segments: views,
    };
    if (filledCount > 0) filledApps.push(group);
    else emptyApps.push(group);
  }
  filledApps.sort((a, b) => b.totalChars - a.totalChars);

  const floors = (() => {
    try {
      return listAssistantMessages(24);
    } catch {
      return [];
    }
  })();
  const embeddedExtras = (() => {
    try {
      return listChatEmbeddedExtras();
    } catch {
      return [];
    }
  })();

  // 下一轮真实生效总览（按注入深度 D0→D8 排序）
  const finalStack: FinalPromptItem[] = [];
  for (const o of oneshots) {
    if (!o.enabled || !o.body.trim()) continue;
    finalStack.push({
      id: o.id,
      track: 'oneshot',
      trackLabel: '仅本轮',
      title: o.title,
      sourceName: o.sourceName,
      depth: o.depth,
      role: o.role,
      chars: o.body.length,
      tokens: estimateTokens(o.body),
      body: o.body,
    });
  }
  for (const p of persists) {
    if (!p.enabled || !p.body.trim()) continue;
    finalStack.push({
      id: p.id,
      track: 'persist',
      trackLabel: '持续',
      title: p.title,
      sourceName: p.sourceName,
      depth: p.depth,
      role: p.role,
      chars: p.body.length,
      tokens: estimateTokens(p.body),
      body: p.body,
    });
  }
  for (const s of systemMounts) {
    if (!s.content.trim()) continue;
    finalStack.push({
      id: s.id,
      track: 'system',
      trackLabel: '自动挂载',
      title: s.title,
      sourceName: s.source,
      depth: s.depth,
      role: s.role,
      chars: s.chars,
      tokens: estimateTokens(s.content),
      body: s.content,
    });
  }
  finalStack.sort((a, b) => a.depth - b.depth || a.track.localeCompare(b.track));

  const totalActiveChars = finalStack.reduce((sum, x) => sum + x.chars, 0);
  const totalActiveTokens = finalStack.reduce((sum, x) => sum + x.tokens, 0);

  return {
    chatId,
    oneshots,
    persists,
    systemMounts,
    filledApps,
    emptyApps,
    floors,
    embeddedExtras,
    finalStack,
    totalActiveChars,
    totalActiveTokens,
    activeOneShotCount: oneshots.filter(x => x.enabled && x.body.trim()).length,
    activePersistCount: persists.filter(x => x.enabled && x.body.trim()).length,
    activeSystemCount: systemMounts.length,
  };
}

/**
 * 注入台（PC 主控工作台）
 *
 * 定位：与前端主 Modal（粉白瓷白风格）统一的 PC 注入驾驶舱。
 * 核心双通道 + 辅助双通道：
 *   1. 主聊·持续（persist，默认）：原生 injectPrompts 持久挂载，不改历史，随时在「持续生效」编辑/调深度/暂停/删除。
 *   2. 嵌入正文楼层（previous-message-tail）：以干净 <world_extra> 标签嵌入指定 AI 楼层，记录楼层号，随时定位/编辑/撤回。
 *   3. 写入世界书（worldbook）：持久化到角色卡主世界书（手动写入不受自动同步开关阻拦），支持撤销与条目管理。
 *   4. 写入输入框（floor）：极简草稿写入宿主输入框，便于手改后随本轮发出。
 */

import { esc, escAttr } from '../dom-utils';
import {
  listInjectPlans,
  effectiveSegments,
  getSegSel,
  setSegSel,
  previewInjection,
  buildSingleSegmentPayload,
  getSegScopeItems,
  getSegScopeLabel,
  getSegScopeSel,
  setSegScopeSel,
  removeStashItem,
  addCustomSeg,
  removeCustomSeg,
  syncAppWorldbookSegments,
  undoLastAppWorldbookBatch,
  listPersistMounts,
  upsertPersistMount,
  updatePersistMount,
  removePersistMount,
  getPersistDefaults,
  setPersistDefaults,
  recordFloorEmbed,
  removeFloorLedger,
  getEnvelopeTemplateId,
  type InjectMode,
  type SegmentKind,
  type PersistMount,
  type PersistRole,
} from './inject-plan';
import { getPromptTemplate, getPromptText, setPromptOverride, resetPrompt, isPromptOverridden } from './world-prompts';
import { appendToInputDraft, undoInputDraft } from './input-draft-inject';
import {
  readLatestAssistantMessage,
  listAssistantMessages,
  listChatEmbeddedExtras,
  appendToPreviousMessageTail,
  undoPreviousMessageTail,
  editMessageTailExtra,
  removeMessageTailExtra,
  scrollToChatFloor,
  type AssistantFloorSummary,
  type ChatEmbeddedExtra,
} from './message-tail-inject';
import { createInjectBatch, contentHash } from './inject-batch';
import { getPersistentInjectSnapshot, uninjectWorld } from './ai-chat';
import {
  listSyncEntries, setSyncEntryEnabled, deleteSyncEntry, getSyncEntryContent, updateSyncEntryContent,
  getAppWbConfig, setAppWbConfig, resetAppWbConfig,
  type WbSyncEntryLite,
} from './wb-sync';
import { getWorldApps } from './world-store';
import { getTavernChatId } from '../tavern-api';
import { BACKFEED_OPTIONS, getBackfeedMode } from './backfeed-kit';

export type { InjectMode, SegmentKind, PersistMount, PersistRole } from './inject-plan';
export type { AssistantFloorSummary, ChatEmbeddedExtra } from './message-tail-inject';
export type { WbSyncEntryLite } from './wb-sync';

// ==================== 类型 ====================

export type TapTab = 'stage' | 'persist' | 'archive';
export type TapChannel = 'persist' | 'previous-message-tail' | 'worldbook' | 'floor';

export type TapSeg = {
  appId: string;
  appName: string;
  segId: string;
  name: string;
  desc: string;
  kind: SegmentKind;
  on: boolean;
  mode: TapChannel;
  chars: number;
  rawChars: number;
  hasScope: boolean;
  scopeLabel?: string;
  scopeItems?: { id: string; label: string; hint?: string; checked: boolean }[];
  scopeCount?: [number, number];
  preview: string;
  previewCut: boolean;
};

export type TapApp = {
  appId: string;
  appName: string;
  accent: string;
  chars: number;
  rawChars: number;
  on: number;
  total: number;
};

export type TapSysMount = {
  id: string;
  title: string;
  source: string;
  depth: number;
  role: string;
  chars: number;
  content: string;
};

export type TapSummary = {
  segs: TapSeg[];
  apps: TapApp[];
  byMode: Record<'persist' | 'previous-message-tail' | 'worldbook' | 'floor', { segs: number; chars: number }>;
  totalChars: number;
  totalSegs: number;
  activeApps: number;
  persistMounts: PersistMount[];
  activePersistCount: number;
  sysMounts: TapSysMount[];
  floors: AssistantFloorSummary[];
  embeddedExtras: ChatEmbeddedExtra[];
  persistDefaults: { depth: number; role: PersistRole; shouldScan: boolean };
};

export type TapReceipt = {
  kind: 'persist' | 'tail' | 'worldbook' | 'floor';
  batchId: string;
  chars: number;
  label: string;
  mountId?: string;
  appIds?: string[];
  messageId?: number;
  afterHash?: string;
  before?: string;
  chatId?: string;
  at: number;
};

export type TapUi = {
  tab: TapTab;
  mode: 'persist' | 'previous-message-tail' | 'worldbook' | 'floor' | null;
  appId: string | null;
  popFor: string | null;
  q: string;
  openSeg: string | null;
  pv: boolean;
  showBlank: boolean;
  targetFloorId: number | null;
  editingMountId: string | null;
  openSysMountId: string | null;
  editingExtraKey: string | null; // `${messageId}|${batchId}`
  newPersistOpen: boolean;
  newCustomOpen: boolean;
  wbEntries: WbSyncEntryLite[] | null;
  wbLoading: boolean;
  wbCfgAppId?: string | null;
  receipt: TapReceipt | null;
};

export type TapActionResult = { ok: boolean; msg: string; chars?: number };

// ==================== 常量 ====================

export const TAP_MODE_ORDER: ('persist' | 'previous-message-tail' | 'worldbook' | 'floor')[] = [
  'persist',
  'previous-message-tail',
  'worldbook',
  'floor',
];

export const TAP_MODE_LABEL: Record<
  'persist' | 'previous-message-tail' | 'worldbook' | 'floor',
  { short: string; long: string; tag: string; hint: string }
> = {
  persist: {
    short: '主聊·持续',
    long: '持续挂载到酒馆主聊',
    tag: '持续',
    hint: '不改历史正文，每轮生效，随时可编辑或删除',
  },
  'previous-message-tail': {
    short: '嵌入楼层',
    long: '嵌入指定 AI 正文楼层',
    tag: '楼层',
    hint: '以干净 <world_extra> 标签按楼层永久留档',
  },
  worldbook: {
    short: '写入世界书',
    long: '写入角色卡主世界书',
    tag: '世界书',
    hint: '写入角色卡主世界书，跨轮持久有效',
  },
  floor: {
    short: '写入输入框',
    long: '写入聊天输入框草稿',
    tag: '输入框',
    hint: '极简草稿格式，便于手改后随本轮发送',
  },
};

const KIND_TAG: Record<SegmentKind, string> = { fact: '事实', state: '现状', direction: '导演' };
const DEPTH_CHOICES = [0, 1, 2, 4];
const PREVIEW_LIMIT = 1600;
const CHARS_WARN = 6000;

function normMode(m: InjectMode): 'persist' | 'previous-message-tail' | 'worldbook' | 'floor' {
  if (m === 'previous-message-tail' || m === 'worldbook' || m === 'floor') return m;
  return 'persist';
}

// ==================== 汇总（纯读） ====================

export function buildTapSummary(): TapSummary {
  const plans = listInjectPlans();
  const accentById = new Map<string, string>();
  try {
    for (const app of getWorldApps()) accentById.set(app.id, app.accent || '');
  } catch (e) {
    void e;
  }

  const segs: TapSeg[] = [];
  const appMap = new Map<string, TapApp>();
  const byMode: TapSummary['byMode'] = {
    persist: { segs: 0, chars: 0 },
    'previous-message-tail': { segs: 0, chars: 0 },
    worldbook: { segs: 0, chars: 0 },
    floor: { segs: 0, chars: 0 },
  };

  const RETIRED_TAP_APPS = new Set(['weibo', 'zui']);
  const MERGED_APP_LABELS: Record<string, string> = { fanfan: '美团·探店', xmly: '糖心·听书' };

  for (const plan of plans) {
    const list = effectiveSegments(plan.appId);
    if (!list.length) continue;
    // 已退役且并入世界论坛的旧应用：若无已勾选片段，则不再在注入台占位干扰
    if (RETIRED_TAP_APPS.has(plan.appId) && !list.some(s => getSegSel(plan.appId, s.id).on)) continue;

    const app: TapApp = appMap.get(plan.appId) || {
      appId: plan.appId,
      appName: MERGED_APP_LABELS[plan.appId] || plan.appName,
      accent: accentById.get(plan.appId) || '',
      chars: 0,
      rawChars: 0,
      on: 0,
      total: 0,
    };

    for (const seg of list) {
      const sel = getSegSel(plan.appId, seg.id);
      const mode = normMode(sel.mode);
      const payload = buildSingleSegmentPayload(plan.appId, seg.id);
      const rawChars = payload ? payload.rawChars : 0;
      const effectiveText = payload ? (mode === 'floor' ? payload.draft : payload.wrapped) : '';
      const chars = effectiveText.length;
      const cut = effectiveText.length > PREVIEW_LIMIT;

      let scopeItems: TapSeg['scopeItems'];
      let scopeCount: [number, number] | undefined;
      if (seg.scope) {
        try {
          const items = getSegScopeItems(plan.appId, seg.id) || [];
          const picked = getSegScopeSel(plan.appId, seg.id);
          const allOn = picked == null;
          scopeItems = items.map(it => ({
            id: it.id,
            label: it.label,
            hint: it.hint,
            checked: allOn || picked.includes(it.id),
          }));
          scopeCount = [allOn ? items.length : picked.length, items.length];
        } catch (e) {
          void e;
        }
      }

      segs.push({
        appId: plan.appId,
        appName: plan.appName,
        segId: seg.id,
        name: seg.name,
        desc: seg.desc || '',
        kind: seg.kind,
        on: sel.on,
        mode,
        chars,
        rawChars,
        hasScope: !!seg.scope,
        scopeLabel: seg.scope ? getSegScopeLabel(plan.appId, seg.id) : undefined,
        scopeItems,
        scopeCount,
        preview: cut ? effectiveText.slice(0, PREVIEW_LIMIT) : effectiveText,
        previewCut: cut,
      });

      app.total += 1;
      app.rawChars += rawChars;
      if (sel.on && chars > 0) {
        app.on += 1;
        app.chars += chars;
        byMode[mode].segs += 1;
        byMode[mode].chars += chars;
      }
    }
    appMap.set(plan.appId, app);
  }

  const persistMounts = listPersistMounts();
  const ownedIds = new Set(persistMounts.map(m => m.id));
  const curChat = getTavernChatId() || '';
  const sysMounts: TapSysMount[] = [];
  try {
    for (const rec of getPersistentInjectSnapshot()) {
      if (ownedIds.has(rec.id)) continue;
      if (curChat && rec.chatId && rec.chatId !== 'unknown-chat' && rec.chatId !== curChat) continue;
      sysMounts.push({
        id: rec.id,
        title: rec.title || rec.id,
        source: rec.source || '系统',
        depth: rec.depth ?? 1,
        role: rec.role || 'system',
        chars: rec.chars || 0,
        content: rec.content || '',
      });
    }
  } catch (e) {
    void e;
  }

  const apps = [...appMap.values()].filter(a => a.total > 0);
  const totalChars = apps.reduce((n, a) => n + a.chars, 0);
  const totalSegs = apps.reduce((n, a) => n + a.on, 0);
  const activePersistCount = persistMounts.filter(m => m.enabled).length + sysMounts.length;

  return {
    segs,
    apps,
    byMode,
    totalChars,
    totalSegs,
    activeApps: apps.filter(a => a.rawChars > 0).length,
    persistMounts,
    activePersistCount,
    sysMounts,
    floors: listAssistantMessages(40),
    embeddedExtras: listChatEmbeddedExtras(),
    persistDefaults: getPersistDefaults(),
  };
}

// ==================== 回执与执行动作 ====================

const _receipts: TapReceipt[] = [];
function pushReceipt(r: TapReceipt): void {
  _receipts.unshift(r);
  if (_receipts.length > 8) _receipts.length = 8;
}
export function lastReceipt(): TapReceipt | null {
  return _receipts[0] || null;
}

/** 1. 挂载所有勾选的「主聊·持续」片段（按单批整合并持久化，后续可随时在持续生效页编辑/调深度/删除） */
export function tapMountPersist(summary: TapSummary): TapActionResult {
  const picked = summary.segs.filter(s => s.on && s.mode === 'persist' && s.chars > 0);
  if (!picked.length) return { ok: false, msg: '没有勾选「主聊·持续」的片段' };
  const pv = previewInjection(undefined, { bypassWbGate: true });
  const body = (pv.persistText || '').trim();
  if (!body) return { ok: false, msg: '「主聊·持续」组装内容为空' };
  const uniqueApps = [...new Set(picked.map(s => s.appName))];
  const title =
    picked.length === 1
      ? `${picked[0].appName} · ${picked[0].name}`
      : `${uniqueApps.slice(0, 2).join(' / ')}${uniqueApps.length > 2 ? ' 等' : ''} · ${picked.length} 项`;
  const kind: SegmentKind = picked.every(s => s.kind === picked[0].kind) ? picked[0].kind : 'fact';
  const defs = getPersistDefaults();
  const res = upsertPersistMount({
    title,
    source: uniqueApps.length === 1 ? picked[0].appId : 'tap',
    sourceName: uniqueApps.length === 1 ? uniqueApps[0] : '注入台',
    kind,
    body,
    depth: defs.depth,
    role: defs.role,
    shouldScan: defs.shouldScan,
    enabled: true,
  });
  pushReceipt({
    kind: 'persist',
    batchId: res.mount.id,
    mountId: res.mount.id,
    chars: body.length,
    label: `已挂载「${title}」到主聊·持续（D${res.mount.depth}）`,
    at: Date.now(),
  });
  return {
    ok: true,
    msg: res.hostInjected
      ? `已持续挂载 ${body.length} 字到主聊（D${res.mount.depth} · ${res.mount.role}）`
      : `已保存持续挂载条目（当前环境无原生 injectPrompts 接口，切回酒馆后自动生效）`,
    chars: body.length,
  };
}

/** 单片段快捷挂载到「主聊·持续」 */
export function tapQuickMountSingle(appId: string, segId: string): TapActionResult {
  const payload = buildSingleSegmentPayload(appId, segId);
  if (!payload) return { ok: false, msg: '该片段当前无内容' };
  const defs = getPersistDefaults();
  const title = `${payload.appName} · ${payload.seg.name}`;
  const res = upsertPersistMount({
    title,
    source: appId,
    sourceName: payload.appName,
    kind: payload.seg.kind,
    body: payload.wrapped,
    depth: defs.depth,
    role: defs.role,
    shouldScan: defs.shouldScan,
    enabled: true,
  });
  pushReceipt({
    kind: 'persist',
    batchId: res.mount.id,
    mountId: res.mount.id,
    chars: payload.wrapped.length,
    label: `已挂载「${title}」到主聊·持续（D${res.mount.depth}）`,
    at: Date.now(),
  });
  return { ok: true, msg: `已挂载「${title}」到主聊·持续（D${res.mount.depth}）`, chars: payload.wrapped.length };
}

/** 2. 嵌入指定 AI 楼层（默认最新 AI 楼层，也可指定任意历史 AI 楼层；干净 <world_extra> 标签） */
export async function tapEmbedToFloor(summary: TapSummary, targetFloorId?: number | null): Promise<TapActionResult> {
  const picked = summary.segs.filter(s => s.on && s.mode === 'previous-message-tail' && s.chars > 0);
  if (!picked.length) return { ok: false, msg: '没有勾选「嵌入楼层」的片段' };
  const pv = previewInjection(undefined, { bypassWbGate: true });
  const body = (pv.tailText || '').trim();
  if (!body) return { ok: false, msg: '「嵌入楼层」组装内容为空' };
  const target =
    targetFloorId != null
      ? summary.floors.find(f => f.messageId === targetFloorId) || null
      : summary.floors[0] || null;
  if (targetFloorId != null && !target) {
    return { ok: false, msg: `指定楼层（第 ${targetFloorId} 楼）已不存在或已变动，请刷新后重选目标楼层` };
  }
  const fallback = target ? null : readLatestAssistantMessage();
  const msgId = target ? target.messageId : fallback?.messageId;
  const role = target ? target.role : fallback?.role || 'assistant';
  const chatId = target ? target.chatId : fallback?.chatId || getTavernChatId() || '';
  const beforeHash = target ? target.hash : fallback ? contentHash(fallback.message) : '';
  if (msgId == null) return { ok: false, msg: '当前没有可嵌入的 AI 正文楼层' };

  const uniqueApps = [...new Set(picked.map(s => s.appName))];
  const appId = uniqueApps.length === 1 ? picked[0].appId : 'tap';
  const appName = uniqueApps.length === 1 ? uniqueApps[0] : '注入台';
  const title =
    picked.length === 1 ? picked[0].name : `${picked.map(s => s.name).slice(0, 2).join(' / ')}${picked.length > 2 ? ` 等${picked.length}项` : ''}`;
  const kind = picked.every(s => s.appId === 'theater')
    ? 'non_canon'
    : picked.every(s => s.kind === picked[0].kind)
      ? picked[0].kind
      : 'fact';

  const batch = createInjectBatch({
    appId,
    target: 'previous-message-tail',
    chatId: chatId || undefined,
    segments: [{ segmentId: `${appId}:floor-embed`, title, kind, body, contentHash: contentHash(body) }],
  });

  const result = await appendToPreviousMessageTail({
    body,
    batchId: batch.batchId,
    appId,
    appName,
    title,
    kind,
    createdAt: batch.createdAt,
    expectedChatId: chatId || undefined,
    expectedMessageId: msgId,
    expectedRole: role,
    expectedBeforeHash: beforeHash || undefined,
  });

  if (result.ok && result.afterHash) {
    const finalFloor = result.messageId ?? msgId;
    recordFloorEmbed({
      batchId: result.batchId || batch.batchId,
      chatId: chatId || '__default__',
      messageId: finalFloor,
      appId,
      appName,
      title,
      kind,
      chars: body.length,
      createdAt: Date.now(),
    });
    pushReceipt({
      kind: 'tail',
      batchId: result.batchId || batch.batchId,
      chars: body.length,
      label: `已嵌入第 ${finalFloor} 楼 · ${title}（${body.length} 字）`,
      messageId: finalFloor,
      afterHash: result.afterHash,
      chatId,
      at: Date.now(),
    });
    return { ok: true, msg: `已将 ${body.length} 字嵌入第 ${finalFloor} 楼`, chars: body.length };
  }
  const map: Record<string, string> = {
    'message-changed': '目标楼层正文已变化，请刷新后再嵌入',
    'no-previous-message': '当前没有可嵌入的 AI 正文楼层',
    'chat-changed': '聊天已切换，请重开注入台',
    'target-hidden': '目标楼层已隐藏，无法嵌入',
    'write-failed': '写入失败，楼层正文未改变',
    'readback-mismatch': '写入后校验不一致，楼层正文未改变',
  };
  return { ok: false, msg: map[result.code] || result.message || '嵌入楼层失败' };
}

/** 单片段快捷嵌入指定楼层 */
export async function tapQuickEmbedSingle(
  appId: string,
  segId: string,
  summary: TapSummary,
  targetFloorId?: number | null,
): Promise<TapActionResult> {
  const payload = buildSingleSegmentPayload(appId, segId);
  if (!payload) return { ok: false, msg: '该片段当前无内容' };
  const target =
    targetFloorId != null
      ? summary.floors.find(f => f.messageId === targetFloorId) || null
      : summary.floors[0] || null;
  if (targetFloorId != null && !target) {
    return { ok: false, msg: `指定楼层（第 ${targetFloorId} 楼）已不存在或已变动，请刷新后重选目标楼层` };
  }
  const fallback = target ? null : readLatestAssistantMessage();
  const msgId = target ? target.messageId : fallback?.messageId;
  const role = target ? target.role : fallback?.role || 'assistant';
  const chatId = target ? target.chatId : fallback?.chatId || getTavernChatId() || '';
  const beforeHash = target ? target.hash : fallback ? contentHash(fallback.message) : '';
  if (msgId == null) return { ok: false, msg: '当前没有可嵌入的 AI 正文楼层' };

  const kind = appId === 'theater' ? 'non_canon' : payload.seg.kind;
  const batch = createInjectBatch({
    appId,
    target: 'previous-message-tail',
    chatId: chatId || undefined,
    segments: [
      { segmentId: `${appId}:${segId}`, title: payload.seg.name, kind, body: payload.wrapped, contentHash: contentHash(payload.wrapped) },
    ],
  });
  const result = await appendToPreviousMessageTail({
    body: payload.wrapped,
    batchId: batch.batchId,
    appId,
    appName: payload.appName,
    title: payload.seg.name,
    kind,
    createdAt: batch.createdAt,
    expectedChatId: chatId || undefined,
    expectedMessageId: msgId,
    expectedRole: role,
    expectedBeforeHash: beforeHash || undefined,
  });
  if (result.ok && result.afterHash) {
    const finalFloor = result.messageId ?? msgId;
    recordFloorEmbed({
      batchId: result.batchId || batch.batchId,
      chatId: chatId || '__default__',
      messageId: finalFloor,
      appId,
      appName: payload.appName,
      title: payload.seg.name,
      kind,
      chars: payload.wrapped.length,
      createdAt: Date.now(),
    });
    pushReceipt({
      kind: 'tail',
      batchId: result.batchId || batch.batchId,
      chars: payload.wrapped.length,
      label: `已嵌入第 ${finalFloor} 楼 · ${payload.appName}·${payload.seg.name}`,
      messageId: finalFloor,
      afterHash: result.afterHash,
      chatId,
      at: Date.now(),
    });
    return { ok: true, msg: `已将「${payload.seg.name}」嵌入第 ${finalFloor} 楼`, chars: payload.wrapped.length };
  }
  return { ok: false, msg: result.message || '嵌入失败' };
}

/** 3. 写入世界书（手动显式写入，绕过后台自动同步开关，附带撤销回执） */
export async function tapSyncWorldbook(summary: TapSummary): Promise<TapActionResult> {
  const appIds = [
    ...new Set(summary.segs.filter(s => s.on && s.mode === 'worldbook' && s.chars > 0).map(s => s.appId)),
  ];
  if (!appIds.length) return { ok: false, msg: '没有勾选「写入世界书」的片段' };
  let total = 0;
  let failed = 0;
  const succeededApps: string[] = [];
  for (const appId of appIds) {
    try {
      const n = await syncAppWorldbookSegments(appId, { bypassGate: true });
      if (n > 0) {
        total += n;
        succeededApps.push(appId);
      }
    } catch (e) {
      void e;
      failed += 1;
    }
  }
  if (!total) return { ok: false, msg: failed ? '写入世界书失败，请检查角色卡是否绑定世界书' : '没有可写入的世界书片段' };
  pushReceipt({
    kind: 'worldbook',
    batchId: `wb-${Date.now().toString(36)}`,
    appIds: succeededApps,
    chars: total,
    label: `已写入 ${total} 段到角色卡主世界书`,
    at: Date.now(),
  });
  return {
    ok: true,
    msg: failed ? `已写入 ${total} 段（${failed} 个应用失败）` : `已写入 ${total} 段到角色卡世界书`,
    chars: total,
  };
}

/** 4. 写入输入框（极简草稿格式，附带撤销回执） */
export function tapWriteFloor(): TapActionResult {
  const pv = previewInjection(undefined, { bypassWbGate: true });
  const body = (pv.floorText || '').trim();
  if (!body) return { ok: false, msg: '没有勾选「写入输入框」的片段' };
  const chatId = getTavernChatId() || '';
  const batch = createInjectBatch({
    appId: 'tap',
    target: 'chat-draft',
    chatId: chatId || undefined,
    segments: [{ segmentId: 'tap:chat-draft', title: '注入台草稿', kind: 'fact', body, contentHash: contentHash(body) }],
  });
  const result = appendToInputDraft({
    body,
    batchId: batch.batchId,
    expectedChatId: chatId || undefined,
  });
  if (result.ok && result.code !== 'duplicate') {
    pushReceipt({
      kind: 'floor',
      batchId: result.batchId,
      chars: body.length,
      label: `已写入 ${body.length} 字到聊天输入框`,
      afterHash: result.afterHash,
      before: result.before,
      chatId: result.chatId,
      at: Date.now(),
    });
    return { ok: true, msg: `已写入 ${body.length} 字到输入框`, chars: body.length };
  }
  if (result.code === 'duplicate') return { ok: true, msg: '这批内容已在输入框中' };
  return { ok: false, msg: result.message || '未找到酒馆聊天输入框' };
}

/** 统一撤销最近一次操作（支持全部 4 个通道） */
export async function tapUndo(receipt: TapReceipt): Promise<TapActionResult> {
  if (receipt.kind === 'persist' && receipt.mountId) {
    const ok = removePersistMount(receipt.mountId);
    if (ok) removeReceipt(receipt.batchId);
    return { ok, msg: ok ? '已卸载该条持续注入' : '该条持续注入已被移除' };
  }
  if (receipt.kind === 'tail') {
    const result = await undoPreviousMessageTail({
      batchId: receipt.batchId,
      messageId: receipt.messageId || 0,
      afterHash: receipt.afterHash || '',
      expectedChatId: receipt.chatId,
    });
    if (result.ok) {
      removeFloorLedger(receipt.batchId, receipt.chatId);
      removeReceipt(receipt.batchId);
      return { ok: true, msg: `已撤回第 ${receipt.messageId} 楼的嵌入内容` };
    }
    return { ok: false, msg: result.message || '撤回失败：该楼层可能已被外部修改' };
  }
  if (receipt.kind === 'worldbook' && receipt.appIds?.length) {
    let okCount = 0;
    for (const aid of receipt.appIds) {
      if (await undoLastAppWorldbookBatch(aid)) okCount++;
    }
    if (okCount) removeReceipt(receipt.batchId);
    return {
      ok: okCount > 0,
      msg: okCount ? `已撤销 ${okCount} 个应用的世界书写入` : '撤销失败：条目可能已被外部编辑',
    };
  }
  const result = undoInputDraft({
    batchId: receipt.batchId,
    afterHash: receipt.afterHash || '',
    before: receipt.before || '',
    expectedChatId: receipt.chatId,
  });
  if (result.ok) {
    removeReceipt(receipt.batchId);
    return { ok: true, msg: '已撤销输入框追加' };
  }
  return { ok: false, msg: result.message || '撤销失败' };
}

function removeReceipt(batchId: string): void {
  const i = _receipts.findIndex(r => r.batchId === batchId);
  if (i >= 0) _receipts.splice(i, 1);
}

// ==================== 便捷交互操作 ====================

export function tapToggle(appId: string, segId: string): boolean {
  const cur = getSegSel(appId, segId);
  setSegSel(appId, segId, { on: !cur.on });
  return true;
}

export function tapSetMode(
  appId: string,
  segId: string,
  mode: 'persist' | 'previous-message-tail' | 'worldbook' | 'floor',
): boolean {
  setSegSel(appId, segId, { mode });
  return true;
}

export function tapSetAppAll(summary: TapSummary, appId: string, on: boolean): boolean {
  for (const seg of summary.segs.filter(s => s.appId === appId)) {
    if (on && seg.chars === 0) continue;
    setSegSel(appId, seg.segId, { on });
  }
  return true;
}

export function tapSetAppModeAll(
  summary: TapSummary,
  appId: string,
  mode: 'persist' | 'previous-message-tail' | 'worldbook' | 'floor',
): boolean {
  for (const seg of summary.segs.filter(s => s.appId === appId)) {
    setSegSel(appId, seg.segId, { mode });
  }
  return true;
}

export function tapCloseAll(summary: TapSummary): boolean {
  for (const seg of summary.segs) {
    if (seg.on) setSegSel(seg.appId, seg.segId, { on: false });
  }
  return true;
}

export function tapToggleScopeItem(appId: string, segId: string, itemId: string): boolean {
  const items = getSegScopeItems(appId, segId) || [];
  const allIds = items.map(x => x.id);
  const cur = getSegScopeSel(appId, segId);
  const set = new Set(cur == null ? allIds : cur);
  if (set.has(itemId)) set.delete(itemId);
  else set.add(itemId);
  setSegScopeSel(appId, segId, set.size === allIds.length ? undefined : [...set]);
  return true;
}

export function tapToggleScopeAll(appId: string, segId: string, selectAll: boolean): boolean {
  setSegScopeSel(appId, segId, selectAll ? undefined : []);
  return true;
}

export function tapDeleteStashItem(appId: string, itemId: string): boolean {
  removeStashItem(appId, itemId);
  return true;
}

export function tapDeleteCustomSeg(appId: string, segId: string): boolean {
  const rawId = segId.startsWith('__custom__:') ? segId.slice('__custom__:'.length) : segId;
  if (!rawId) return false;
  removeCustomSeg(appId, rawId);
  return true;
}

export function tapCreateQuickPersist(args: {
  title: string;
  body: string;
  depth: number;
  role: PersistRole;
  shouldScan: boolean;
  kind?: SegmentKind;
}): TapActionResult {
  const body = (args.body || '').trim();
  if (!body) return { ok: false, msg: '请输入要持续注入的内容' };
  const title = (args.title || '').trim() || '自定义常驻注入';
  const res = upsertPersistMount({
    title,
    source: 'custom',
    sourceName: '手写',
    kind: args.kind || 'state',
    body,
    depth: args.depth,
    role: args.role,
    shouldScan: args.shouldScan,
    enabled: true,
  });
  pushReceipt({
    kind: 'persist',
    batchId: res.mount.id,
    mountId: res.mount.id,
    chars: body.length,
    label: `已新建并挂载「${title}」（D${res.mount.depth}）`,
    at: Date.now(),
  });
  return { ok: true, msg: `已挂载「${title}」到主聊·持续`, chars: body.length };
}

export function tapCreateCustomSegment(appId: string, name: string, body: string, kind: SegmentKind): TapActionResult {
  const text = (body || '').trim();
  if (!text) return { ok: false, msg: '请输入片段正文' };
  const id = addCustomSeg(appId, name || '自定义片段', text, kind);
  setSegSel(appId, '__custom__:' + id, { on: true, mode: 'persist' });
  return { ok: true, msg: `已添加到「${name || '自定义片段'}」并自动勾选` };
}

export {
  updatePersistMount,
  removePersistMount,
  setPersistDefaults,
  uninjectWorld,
  editMessageTailExtra,
  removeMessageTailExtra,
  scrollToChatFloor,
  listSyncEntries,
  setSyncEntryEnabled,
  deleteSyncEntry,
  getSyncEntryContent,
  updateSyncEntryContent,
  removeFloorLedger,
  setPromptOverride,
  resetPrompt,
  setAppWbConfig,
  resetAppWbConfig,
};

// ==================== SVG 图标（克制细线，对齐主 Modal） ====================

const ICO = {
  bolt: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v5h-5"/></svg>',
  chev: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
  copy: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
};

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}
function num(n: number): string {
  return n >= 10000 ? `${(n / 1000).toFixed(1)}k` : fmt(n);
}
function initial(name: string): string {
  const s = (name || '').trim();
  if (!s) return '·';
  return /[a-zA-Z]/.test(s[0]) ? s[0].toUpperCase() : s[0];
}
function matchApps(summary: TapSummary, q: string): TapApp[] {
  const k = q.trim().toLowerCase();
  if (!k) return summary.apps;
  return summary.apps.filter(a => a.appName.toLowerCase().includes(k) || a.appId.toLowerCase().includes(k));
}

export function resolveActiveApp(summary: TapSummary, ui: TapUi): string | null {
  if (ui.appId && summary.apps.some(a => a.appId === ui.appId)) return ui.appId;
  const feeding = summary.apps.filter(a => a.chars > 0).sort((a, b) => b.chars - a.chars);
  if (feeding.length) return feeding[0].appId;
  const filled = summary.apps.filter(a => a.rawChars > 0).sort((a, b) => b.rawChars - a.rawChars);
  if (filled.length) return filled[0].appId;
  const richest = [...summary.apps].sort((a, b) => b.total - a.total || a.appName.localeCompare(b.appName));
  return richest[0]?.appId || null;
}

// ==================== 渲染：顶栏（主 Modal 瓷白风格） ====================

function headerHtml(summary: TapSummary, ui: TapUi): string {
  const tabs: { id: TapTab; label: string; badge: number }[] = [
    { id: 'stage', label: '装填台', badge: summary.totalSegs },
    { id: 'persist', label: '持续生效', badge: summary.activePersistCount },
    { id: 'archive', label: '楼层与世界书', badge: summary.embeddedExtras.length },
  ];
  return `<div class="th-tap-header">
    <div class="th-tap-brand">
      <span class="th-tap-badge-ico">${ICO.bolt}</span>
      <span class="th-tap-title">注入台</span>
    </div>
    <nav class="th-tap-tabs" role="tablist">
      ${tabs
        .map(
          t => `<button class="th-tap-tab${ui.tab === t.id ? ' on' : ''}" data-tap-tab="${t.id}" type="button" role="tab" aria-selected="${ui.tab === t.id}">
        <span>${t.label}</span>
        ${t.badge > 0 ? `<em class="tb">${t.badge}</em>` : ''}
      </button>`,
        )
        .join('')}
    </nav>
    <div class="th-tap-hright">
      <label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--pw-ink-2,#6b5260)" title="决定各应用点击「加入注入 / 带回主聊」时的默认动作">
        <span>带回默认</span>
        <select data-tap-quickmode style="font-size:11.5px;padding:2px 6px;border-radius:8px;border:1px solid var(--pw-bd,#ebd9e2);background:#fff;color:var(--pw-ink,#3a2330)">
          ${BACKFEED_OPTIONS.map(o => `<option value="${o.value}" ${getBackfeedMode() === o.value ? 'selected' : ''}>${o.short}</option>`).join('')}
        </select>
      </label>
      <span class="th-tap-stat">已选 <b>${summary.totalSegs}</b> · ${num(summary.totalChars)} 字</span>
      <button class="th-tap-hbtn" data-tap-refresh type="button" title="刷新状态与字数">${ICO.refresh}</button>
      <button class="th-tap-hbtn close" data-tap-close type="button" title="关闭（Esc）">${ICO.close}</button>
    </div>
  </div>`;
}

// ==================== 渲染：Tab 1 装填台 ====================

function modeStripHtml(summary: TapSummary, ui: TapUi): string {
  const maxChars = Math.max(1, ...TAP_MODE_ORDER.map(m => summary.byMode[m].chars));
  return `<div class="th-tap-modes">
    ${TAP_MODE_ORDER.map(m => {
      const d = summary.byMode[m];
      const active = ui.mode === m;
      const w = d.chars ? Math.max(8, Math.round((d.chars / maxChars) * 100)) : 0;
      return `<button class="th-tap-mcard${active ? ' on' : ''}${d.segs ? '' : ' zero'}" data-tap-mode="${m}" type="button" title="${escAttr(TAP_MODE_LABEL[m].hint)}">
        <div class="mc-top">
          <span class="mc-n">${TAP_MODE_LABEL[m].short}</span>
          ${m === 'persist' ? '<span class="mc-def">默认</span>' : ''}
        </div>
        <div class="mc-v">${d.segs ? `${d.segs} 项 · ${num(d.chars)} 字` : '未选用'}</div>
        <div class="mc-bar"><i style="width:${w}%"></i></div>
      </button>`;
    }).join('')}
  </div>`;
}

function railHtml(summary: TapSummary, activeApp: string | null, ui: TapUi): string {
  const all = matchApps(summary, ui.q);
  const sel = all.filter(a => a.on > 0).sort((a, b) => b.chars - a.chars);
  const feed = all.filter(a => a.on === 0 && a.rawChars > 0).sort((a, b) => b.rawChars - a.rawChars);
  const blank = all.filter(a => a.rawChars === 0).sort((a, b) => a.appName.localeCompare(b.appName));
  const active = activeApp && all.some(a => a.appId === activeApp) ? activeApp : null;

  const row = (a: TapApp) => {
    const tail =
      a.on > 0
        ? `<span class="bd">${a.on}</span>`
        : a.rawChars > 0
          ? `<span class="ct">${num(a.rawChars)}</span>`
          : '';
    return `<button class="th-tap-app${a.appId === active ? ' on' : ''}" data-tap-app="${escAttr(a.appId)}" type="button">
      <span class="ini">${esc(initial(a.appName))}</span>
      <span class="nm">${esc(a.appName)}</span>
      ${tail}
    </button>`;
  };
  const sec = (label: string, list: TapApp[]) =>
    list.length
      ? `<div class="th-tap-sec"><span>${esc(label)}</span><em>${list.length}</em></div>${list.map(row).join('')}`
      : '';
  const blankOpen = ui.showBlank || !!ui.q.trim();
  const blankHtml = blank.length
    ? blankOpen
      ? `<button class="th-tap-blank open" data-tap-blank type="button"><span>暂无内容</span><em>${blank.length}</em><u>收起</u></button>${blank.map(row).join('')}`
      : `<button class="th-tap-blank" data-tap-blank type="button"><span>暂无内容</span><em>${blank.length}</em><u>展开</u></button>`
    : '';
  const listHtml =
    all.length === 0
      ? `<div class="th-tap-empty-sm">没有匹配「${esc(ui.q.trim())}」的应用</div>`
      : sec('已勾选', sel) + sec('有内容', feed) + blankHtml;

  return `<aside class="th-tap-railwrap">
    <div class="th-tap-search">
      <span class="ic">${ICO.search}</span>
      <input class="th-tap-input" type="text" value="${escAttr(ui.q)}" placeholder="筛选应用…" spellcheck="false" autocomplete="off" aria-label="筛选应用" />
      ${ui.q ? `<button class="clr" data-tap-clearsearch type="button" title="清空">${ICO.close}</button>` : ''}
    </div>
    <div class="th-tap-rail">${listHtml}</div>
    <div class="th-tap-railfoot">
      <button class="th-tap-addbtn" data-tap-newcustom-toggle type="button">${ICO.plus} 手写自定义片段</button>
    </div>
  </aside>`;
}

function segDetailHtml(t: TapSeg, key: string): string {
  let scopeHtml = '';
  if (t.hasScope && t.scopeItems) {
    const isStash = t.segId === '__stash__';
    const allChecked = t.scopeItems.length > 0 && t.scopeItems.every(x => x.checked);
    scopeHtml = `<div class="td-scope">
      <div class="td-sh">
        <span>${esc(t.scopeLabel || '选择条目')}</span>
        <span class="sp"></span>
        <button class="td-sall" data-tap-scopeall="${escAttr(key)}" data-val="${allChecked ? '0' : '1'}" type="button">${allChecked ? '取消全选' : '全选'}</button>
      </div>
      ${
        t.scopeItems.length
          ? `<div class="td-sgrid">${t.scopeItems
              .map(
                it => `<div class="td-sitem${it.checked ? ' on' : ''}">
              <button class="td-sbtn" data-tap-scopeitem="${escAttr(key)}" data-item="${escAttr(it.id)}" type="button" title="${escAttr(it.hint || it.label)}">
                <i class="sck"></i><span class="sl">${esc(it.label)}</span>
              </button>
              ${isStash ? `<button class="td-sdel" data-tap-stashdel="${escAttr(t.appId)}|${escAttr(it.id)}" type="button" title="从暂存夹删除">${ICO.trash}</button>` : ''}
            </div>`,
              )
              .join('')}</div>`
          : '<div class="td-snil">当前暂无可选条目</div>'
      }
    </div>`;
  }
  const pv = t.preview.trim();
  const envId = getEnvelopeTemplateId(t.appId, t.segId);
  const envTpl = getPromptTemplate(envId);
  const envHtml = envTpl
    ? `<details class="td-env" data-tap-envbox="${escAttr(envId)}" style="margin-top:8px;border:1px solid var(--bd,#f0e3ec);border-radius:10px;padding:8px 10px;background:rgba(255,255,255,.72)">
        <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--tx2,#555)">高级：编辑此片段注入封套${isPromptOverridden(envId) ? ' <em>（已自定义）</em>' : ''}</summary>
        <div style="font-size:11px;color:var(--tx3,#888);margin:6px 0">封套模板决定该片段向主聊 AI 解释的方式。可用占位符：${(envTpl.vars || []).map(v => `<code>{{${esc(v.key)}}}</code>`).join(' ')}</div>
        <textarea class="if-ta" data-tap-envtext rows="5">${esc(getPromptText(envId))}</textarea>
        <div class="if-acts" style="margin-top:6px">
          <button class="th-tap-btn ghost sm" data-tap-envreset="${escAttr(envId)}" type="button">恢复默认</button>
          <span class="sp"></span>
          <button class="th-tap-btn primary sm" data-tap-envsave="${escAttr(envId)}" type="button">保存封套</button>
        </div>
      </details>`
    : '';
  return `<div class="th-tap-detail">
    ${scopeHtml}
    <div class="td-ph">
      <span>实际注入文本（${fmt(t.chars)} 字）${t.previewCut ? ' · 预览截断至前 1600 字' : ''}</span>
    </div>
    <pre class="td-pre">${pv ? esc(pv) : '（当前无内容）'}</pre>
    <div class="td-bar">
      <div class="td-modes">
        ${TAP_MODE_ORDER.map(
          m => `<button class="td-m${t.mode === m ? ' on' : ''}" data-tap-setmode="${escAttr(key)}" data-mode="${m}" type="button">${TAP_MODE_LABEL[m].short}</button>`,
        ).join('')}
      </div>
      <div class="td-quick">
        <button class="td-q" data-tap-quickpersist="${escAttr(key)}" type="button"${t.chars === 0 ? ' disabled' : ''}>直接持续挂载</button>
        <button class="td-q" data-tap-quickembed="${escAttr(key)}" type="button"${t.chars === 0 ? ' disabled' : ''}>直接嵌入楼层</button>
      </div>
    </div>
    ${envHtml}
  </div>`;
}

function stageListHtml(summary: TapSummary, activeApp: string | null, ui: TapUi): string {
  const activeMeta = summary.apps.find(a => a.appId === activeApp) || null;
  if (!activeMeta) return '<div class="th-tap-list"><div class="th-tap-empty">尚未注册任何可注入应用。</div></div>';

  const allSegs = summary.segs.filter(s => s.appId === activeMeta.appId);
  let rows = allSegs;
  if (ui.mode) rows = rows.filter(s => s.mode === ui.mode);
  rows = rows.slice().sort((a, b) => (a.on === b.on ? (b.chars > 0 ? 1 : 0) - (a.chars > 0 ? 1 : 0) : a.on ? -1 : 1));

  const onCount = allSegs.filter(s => s.on && s.chars > 0).length;
  const usable = allSegs.filter(s => s.chars > 0).length;
  const allOn = onCount === usable && usable > 0;

  const customForm = ui.newCustomOpen
    ? `<div class="th-tap-inlineform" data-tap-customform>
        <div class="if-head"><span>新建自定义片段（归属「${esc(activeMeta.appName)}」）</span><button class="if-x" data-tap-newcustom-toggle type="button">${ICO.close}</button></div>
        <div class="if-row">
          <input class="if-in" data-tap-cf-name type="text" placeholder="片段名称（如：临时补充设定）" />
          <select class="if-sel" data-tap-cf-kind>
            <option value="state">现状</option>
            <option value="fact">事实</option>
            <option value="direction">导演</option>
          </select>
        </div>
        <textarea class="if-ta" data-tap-cf-body rows="3" placeholder="输入希望注入的内容…"></textarea>
        <div class="if-acts">
          <button class="th-tap-btn primary sm" data-tap-cf-save="${escAttr(activeMeta.appId)}" type="button">添加并勾选</button>
        </div>
      </div>`
    : '';

  const groupHead = `<div class="th-tap-grp">
    <div class="grp-l">
      <span class="nm">${esc(activeMeta.appName)}</span>
      <span class="ct">${onCount}/${usable} 已选</span>
    </div>
    <div class="grp-r">
      <span class="batch-lab">本组全切：</span>
      ${TAP_MODE_ORDER.map(
        m => `<button class="batch-m" data-tap-appmode="${escAttr(activeMeta.appId)}" data-mode="${m}" type="button" title="将本应用所有片段切换为「${TAP_MODE_LABEL[m].short}」">${TAP_MODE_LABEL[m].tag}</button>`,
      ).join('')}
      <button class="grp-all" data-tap-all="${escAttr(activeMeta.appId)}" data-next="${allOn ? '0' : '1'}" type="button"${usable === 0 ? ' disabled' : ''}>${allOn ? '全关' : '全开'}</button>
    </div>
  </div>`;

  const rowHtml = (t: TapSeg, idx: number, total: number) => {
    const key = `${t.appId}|${t.segId}`;
    const open = ui.openSeg === key;
    const up = total > 0 && idx >= Math.max(2, total - 2) ? ' up' : '';
    const pop =
      ui.popFor === key
        ? `<div class="th-tap-modepop${up}" data-pop="${escAttr(key)}">
            ${TAP_MODE_ORDER.map(
              m => `<button class="mi${t.mode === m ? ' on' : ''}" data-tap-setmode="${escAttr(key)}" data-mode="${m}" type="button">
                <span class="lab">${TAP_MODE_LABEL[m].short}</span>
                <span class="hint">${TAP_MODE_LABEL[m].hint}</span>
              </button>`,
            ).join('')}
          </div>`
        : '';
    const scopeTag = t.scopeCount ? `<span class="sc" title="展开可调整范围">${t.scopeCount[0]}/${t.scopeCount[1]}</span>` : '';
    return `<div class="th-tap-row${t.on ? ' on' : ''}${t.chars === 0 ? ' empty' : ''}${open ? ' exp' : ''}">
      <div class="ln" data-tap-expand="${escAttr(key)}">
        <button class="ck${t.on ? ' on' : ''}" data-tap-toggle="${escAttr(key)}" type="button" role="checkbox" aria-checked="${t.on}" aria-label="${escAttr(t.name)}"></button>
        <span class="nm" title="${escAttr(t.desc || t.name)}">${esc(t.name)}</span>
        <span class="ktag k-${t.kind}">${KIND_TAG[t.kind]}</span>
        ${scopeTag}
        <span class="sp"></span>
        <button class="mchip m-${t.mode}" data-tap-modebtn="${escAttr(key)}" type="button" title="点击切换注入通道">${TAP_MODE_LABEL[t.mode].short}</button>
        <span class="ch">${t.chars > 0 ? `${fmt(t.chars)} 字` : '无内容'}</span>
        ${t.segId.startsWith('__custom__:') ? `<button class="td-sdel" data-tap-customdel="${escAttr(key)}" type="button" title="删除自定义片段">${ICO.trash}</button>` : ''}
        <span class="cv">${ICO.chev}</span>
        ${pop}
      </div>
      ${open ? segDetailHtml(t, key) : ''}
    </div>`;
  };

  return `<div class="th-tap-list">
    ${groupHead}
    ${customForm}
    ${
      rows.length
        ? rows.map((r, i) => rowHtml(r, i, rows.length)).join('')
        : `<div class="th-tap-empty">${ui.mode ? `该应用下没有分配到「${TAP_MODE_LABEL[ui.mode].short}」的片段。` : '该应用暂无可注入片段。'}</div>`
    }
  </div>`;
}

function stageFooterHtml(summary: TapSummary, ui: TapUi): string {
  const rec = ui.receipt;
  const doneRow = rec
    ? `<div class="th-tap-done">
        <span class="dot"></span>
        <span class="tx">${esc(rec.label)}</span>
        <span class="sp"></span>
        <button class="undo" data-tap-undo type="button">撤销</button>
      </div>`
    : '';

  const pChars = summary.byMode.persist.chars;
  const tChars = summary.byMode['previous-message-tail'].chars;
  const wChars = summary.byMode.worldbook.chars;
  const fChars = summary.byMode.floor.chars;
  const defs = summary.persistDefaults;

  // 上下文目标微调条：按当前勾选的通道精准呈现
  const ctxParts: string[] = [];
  if (pChars > 0 || ui.mode === 'persist') {
    ctxParts.push(`<div class="cf-group">
      <span class="cf-lab">持续注入位置</span>
      <div class="cf-pills">
        ${DEPTH_CHOICES.map(d => `<button class="cf-p${defs.depth === d ? ' on' : ''}" data-tap-defdepth="${d}" type="button">D${d}</button>`).join('')}
      </div>
      <div class="cf-pills">
        <button class="cf-p${defs.role === 'system' ? ' on' : ''}" data-tap-defrole="system" type="button">system</button>
        <button class="cf-p${defs.role === 'user' ? ' on' : ''}" data-tap-defrole="user" type="button">user</button>
      </div>
      <button class="cf-p${defs.shouldScan ? ' on' : ''}" data-tap-defscan type="button" title="是否允许该注入文本触发世界书绿灯">扫绿灯:${defs.shouldScan ? '开' : '关'}</button>
    </div>`);
  }
  if (tChars > 0 || ui.mode === 'previous-message-tail') {
    const selectedFloor =
      ui.targetFloorId != null && summary.floors.some(f => f.messageId === ui.targetFloorId)
        ? ui.targetFloorId
        : (summary.floors[0]?.messageId ?? null);
    const floorOpts = summary.floors.length
      ? summary.floors
          .map(
            f =>
              `<option value="${f.messageId}"${f.messageId === selectedFloor ? ' selected' : ''}>第 ${f.messageId} 楼 · ${esc(f.name)}：${esc(f.snippet)}${f.extraCount ? ` [已嵌${f.extraCount}]` : ''}</option>`,
          )
          .join('')
      : '<option value="">暂无可嵌入的 AI 楼层</option>';
    ctxParts.push(`<div class="cf-group cf-floor">
      <span class="cf-lab">嵌入目标楼层</span>
      <select class="cf-select" data-tap-targetfloor${summary.floors.length ? '' : ' disabled'}>${floorOpts}</select>
    </div>`);
  }

  const warn = pChars > CHARS_WARN || tChars > CHARS_WARN || wChars > CHARS_WARN || fChars > CHARS_WARN;

  type ActBtn = { act: string; label: string; primary?: boolean; off?: boolean };
  const acts: ActBtn[] = [];
  if (pChars > 0) acts.push({ act: 'persist', label: `挂载主聊·持续 (${num(pChars)})` });
  if (tChars > 0) {
    const fl =
      ui.targetFloorId != null && summary.floors.some(f => f.messageId === ui.targetFloorId)
        ? ui.targetFloorId
        : summary.floors[0]?.messageId;
    acts.push({
      act: 'tail',
      label: fl != null ? `嵌入第 ${fl} 楼 (${num(tChars)})` : '无可用 AI 楼层',
      off: fl == null,
    });
  }
  if (wChars > 0) acts.push({ act: 'worldbook', label: `写入世界书 (${num(wChars)})` });
  if (fChars > 0) acts.push({ act: 'floor', label: `写入输入框 (${num(fChars)})` });
  if (!acts.length) acts.push({ act: 'persist', label: '请先勾选要注入的片段', off: true });
  const firstEnabled = acts.find(a => !a.off) || acts[0];
  firstEnabled.primary = true;

  return `<footer class="th-tap-foot">
    ${doneRow}
    ${ctxParts.length ? `<div class="th-tap-ctxbar${warn ? ' warn' : ''}">${ctxParts.join('')}${warn ? '<span class="cf-warn">单次注入超过 6,000 字，注意上下文预算</span>' : ''}</div>` : ''}
    <div class="th-tap-acts">
      <button class="th-tap-btn ghost" data-tap-pvopen type="button"${summary.totalSegs === 0 ? ' disabled' : ''}>${ICO.eye} 完整预览</button>
      <button class="th-tap-btn ghost" data-tap-closeall type="button"${summary.totalSegs === 0 ? ' disabled' : ''}>清空勾选</button>
      <span class="sp"></span>
      ${acts
        .map(
          b =>
            `<button class="th-tap-btn${b.primary ? ' primary' : ''}" data-tap-act="${b.act}" type="button"${b.off ? ' disabled' : ''}>${esc(b.label)}</button>`,
        )
        .join('')}
    </div>
  </footer>`;
}

// ==================== 渲染：Tab 2 持续生效（主聊·持续管理） ====================

function persistTabHtml(summary: TapSummary, ui: TapUi): string {
  const defs = summary.persistDefaults;
  const newForm = ui.newPersistOpen
    ? `<div class="th-tap-card form-card" data-tap-npform>
        <div class="pc-top">
          <span class="pc-ttl">新建持续注入（每轮发给主聊 AI）</span>
          <button class="th-tap-iconbtn" data-tap-newpersist-toggle type="button">${ICO.close}</button>
        </div>
        <div class="if-row">
          <input class="if-in" data-tap-np-title type="text" placeholder="标题（如：今晚的约定 / 临时人物心情）" />
          <select class="if-sel" data-tap-np-depth>
            ${DEPTH_CHOICES.map(d => `<option value="${d}"${d === defs.depth ? ' selected' : ''}>深度 D${d}</option>`).join('')}
          </select>
          <select class="if-sel" data-tap-np-role>
            <option value="system"${defs.role === 'system' ? ' selected' : ''}>system</option>
            <option value="user"${defs.role === 'user' ? ' selected' : ''}>user</option>
          </select>
        </div>
        <textarea class="if-ta" data-tap-np-body rows="5" placeholder="直接输入要持续生效的事实、状态或指令正文…"></textarea>
        <div class="if-acts">
          <label class="if-chk"><input type="checkbox" data-tap-np-scan${defs.shouldScan ? ' checked' : ''} /> 参与世界书绿灯扫描</label>
          <span class="sp"></span>
          <button class="th-tap-btn ghost sm" data-tap-newpersist-toggle type="button">取消</button>
          <button class="th-tap-btn primary sm" data-tap-np-save type="button">保存并挂载</button>
        </div>
      </div>`
    : '';

  const mountCards = summary.persistMounts.length
    ? summary.persistMounts
        .map(m => {
          const editing = ui.editingMountId === m.id;
          return `<div class="th-tap-card${m.enabled ? '' : ' paused'}" data-mount-id="${escAttr(m.id)}">
            <div class="pc-top">
              <button class="th-tap-sw${m.enabled ? ' on' : ''}" data-tap-mtoggle="${escAttr(m.id)}" type="button" role="switch" aria-checked="${m.enabled}" title="${m.enabled ? '暂停注入' : '恢复注入'}"><i></i></button>
              <span class="pc-ttl">${esc(m.title)}</span>
              <span class="pc-src">${esc(m.sourceName)}</span>
              <span class="pc-st ${m.enabled ? 'live' : 'off'}">${m.enabled ? '生效中' : '已暂停'}</span>
              <span class="sp"></span>
              <span class="pc-ch">${fmt(m.body.length)} 字</span>
              <button class="th-tap-mini" data-tap-medit="${escAttr(m.id)}" type="button">${ICO.edit} ${editing ? '收起' : '编辑'}</button>
              <button class="th-tap-mini danger" data-tap-mdel="${escAttr(m.id)}" type="button">${ICO.trash} 删除</button>
            </div>
            <div class="pc-ctrl">
              <span class="cl">深度</span>
              <div class="cf-pills">
                ${DEPTH_CHOICES.map(d => `<button class="cf-p${m.depth === d ? ' on' : ''}" data-tap-mdepth="${escAttr(m.id)}" data-val="${d}" type="button">D${d}</button>`).join('')}
              </div>
              <span class="cl">角色</span>
              <div class="cf-pills">
                <button class="cf-p${m.role === 'system' ? ' on' : ''}" data-tap-mrole="${escAttr(m.id)}" data-val="system" type="button">system</button>
                <button class="cf-p${m.role === 'user' ? ' on' : ''}" data-tap-mrole="${escAttr(m.id)}" data-val="user" type="button">user</button>
              </div>
              <button class="cf-p${m.shouldScan ? ' on' : ''}" data-tap-mscan="${escAttr(m.id)}" type="button">扫绿灯:${m.shouldScan ? '开' : '关'}</button>
            </div>
            ${
              editing
                ? `<div class="pc-edit">
                    <input class="if-in" data-tap-me-title value="${escAttr(m.title)}" placeholder="标题" />
                    <textarea class="if-ta" data-tap-me-body rows="7">${esc(m.body)}</textarea>
                    <div class="if-acts">
                      <span class="pc-hint">保存后立即热更新到主聊，下一轮即按新内容生效</span>
                      <span class="sp"></span>
                      <button class="th-tap-btn ghost sm" data-tap-medit="${escAttr(m.id)}" type="button">取消</button>
                      <button class="th-tap-btn primary sm" data-tap-msave="${escAttr(m.id)}" type="button">保存更新</button>
                    </div>
                  </div>`
                : `<pre class="pc-pv">${esc(m.body.slice(0, 420))}${m.body.length > 420 ? '\n…（点「编辑」查看与修改全文）' : ''}</pre>`
            }
          </div>`;
        })
        .join('')
    : '<div class="th-tap-empty">当前聊天还没有通过注入台挂载的持续注入。去「装填台」勾选片段后点挂载，或点右上角直接新建。</div>';

  const sysSection = summary.sysMounts.length
    ? `<div class="th-tap-subsec">
        <div class="ss-head"><span>后台自动挂载（世界演化 / 世界态等）</span><em>${summary.sysMounts.length} 项</em></div>
        ${summary.sysMounts
          .map(s => {
            const open = ui.openSysMountId === s.id;
            return `<div class="th-tap-card sys-card">
              <div class="pc-top">
                <span class="pc-st live">自动</span>
                <span class="pc-ttl">${esc(s.title)}</span>
                <span class="pc-src">D${s.depth} · ${esc(s.role)}</span>
                <span class="sp"></span>
                <span class="pc-ch">${fmt(s.chars)} 字</span>
                <button class="th-tap-mini" data-tap-sysopen="${escAttr(s.id)}" type="button">${open ? '收起' : '查看'}</button>
                <button class="th-tap-mini danger" data-tap-sysdel="${escAttr(s.id)}" type="button">卸载</button>
              </div>
              ${open ? `<pre class="pc-pv full">${esc(s.content || '（无正文快照）')}</pre>` : ''}
            </div>`;
          })
          .join('')}
      </div>`
    : '';

  return `<div class="th-tap-scrollview">
    <div class="th-tap-viewbar">
      <div class="vb-info">每轮发给主聊 AI 时自动生效，不改动聊天历史；随时可编辑正文、调深度、暂停或删除。</div>
      <button class="th-tap-btn primary sm" data-tap-newpersist-toggle type="button">${ICO.plus} 新建持续注入</button>
    </div>
    ${newForm}
    <div class="th-tap-cardlist">${mountCards}</div>
    ${sysSection}
  </div>`;
}

// ==================== 渲染：Tab 3 楼层与世界书 ====================

function archiveTabHtml(summary: TapSummary, ui: TapUi): string {
  const extras = summary.embeddedExtras;
  const floorCards = extras.length
    ? extras
        .map(ex => {
          const eKey = `${ex.messageId}|${ex.batchId}`;
          const editing = ui.editingExtraKey === eKey;
          return `<div class="th-tap-card" data-extra-key="${escAttr(eKey)}">
            <div class="pc-top">
              <span class="fl-badge">第 ${ex.messageId} 楼</span>
              <span class="pc-src">${esc(ex.appName)}</span>
              <span class="pc-ttl">${esc(ex.title)}</span>
              <span class="ktag k-${escAttr(ex.kind)}">${esc(ex.kind === 'non_canon' ? '番外' : KIND_TAG[ex.kind as SegmentKind] || '资料')}</span>
              <span class="sp"></span>
              <span class="pc-ch">${fmt(ex.chars)} 字</span>
              <button class="th-tap-mini" data-tap-fljump="${ex.messageId}" type="button" title="滚动定位到该楼层">${ICO.pin} 定位</button>
              ${ex.format === 'xml' ? `<button class="th-tap-mini" data-tap-fledit="${escAttr(eKey)}" type="button">${ICO.edit} ${editing ? '收起' : '编辑'}</button>` : ''}
              <button class="th-tap-mini danger" data-tap-fldel="${escAttr(eKey)}" type="button">${ICO.trash} 撤回</button>
            </div>
            ${
              editing
                ? `<div class="pc-edit">
                    <textarea class="if-ta" data-tap-fle-body rows="7">${esc(ex.body)}</textarea>
                    <div class="if-acts">
                      <span class="pc-hint">直接更新第 ${ex.messageId} 楼内的 &lt;world_extra&gt; 正文，不动楼层其余剧情</span>
                      <span class="sp"></span>
                      <button class="th-tap-btn ghost sm" data-tap-fledit="${escAttr(eKey)}" type="button">取消</button>
                      <button class="th-tap-btn primary sm" data-tap-flsave="${escAttr(eKey)}" data-hash="${escAttr(ex.messageHash)}" type="button">写回第 ${ex.messageId} 楼</button>
                    </div>
                  </div>`
                : `<pre class="pc-pv">${esc(ex.body.slice(0, 360))}${ex.body.length > 360 ? '\n…' : ''}</pre>`
            }
          </div>`;
        })
        .join('')
    : '<div class="th-tap-empty">当前聊天还没有嵌入任何楼层的内容。在「装填台」将喜欢的片段设为「嵌入楼层」并选择目标楼层即可。</div>';

  let wbBody: string;
  if (ui.wbLoading) {
    wbBody = '<div class="th-tap-empty">正在读取角色卡主世界书条目…</div>';
  } else if (!ui.wbEntries || !ui.wbEntries.length) {
    wbBody = '<div class="th-tap-empty">角色卡主世界书中尚无由世界套件写入的条目。</div>';
  } else {
    wbBody = `<div class="th-tap-wblist">${ui.wbEntries
      .map(
        en => `<div class="th-tap-wbrow${en.enabled ? '' : ' off'}">
          <button class="th-tap-sw sm${en.enabled ? ' on' : ''}" data-tap-wbtoggle="${escAttr(en.memKey)}" data-val="${en.enabled ? '0' : '1'}" type="button" role="switch" aria-checked="${en.enabled}"><i></i></button>
          <span class="wnm" title="${escAttr(en.name)}">${esc(en.name)}</span>
          <span class="wmeta">${esc(en.memType)} · ${fmt(en.chars)} 字</span>
          <button class="th-tap-mini" data-tap-wbedit="${escAttr(en.memKey)}" data-name="${escAttr(en.name)}" type="button">${ICO.edit} 编辑</button>
          <button class="th-tap-mini danger" data-tap-wbdel="${escAttr(en.memKey)}" type="button">${ICO.trash}</button>
        </div>`,
      )
      .join('')}</div>`;
  }

  const wbCfgApp = (ui.wbCfgAppId && summary.apps.some(a => a.appId === ui.wbCfgAppId))
    ? ui.wbCfgAppId
    : (ui.appId && summary.apps.some(a => a.appId === ui.appId) ? ui.appId : (summary.apps[0]?.appId || ''));
  const wbCfg = wbCfgApp ? getAppWbConfig(wbCfgApp) : null;
  const wbCfgHtml = wbCfgApp && wbCfg
    ? `<details class="td-wbcfg" data-tap-wbcfgbox="${escAttr(wbCfgApp)}" style="margin-top:10px;border:1px solid var(--bd,#f0e3ec);border-radius:12px;padding:10px 12px;background:rgba(255,255,255,.72)">
        <summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--tx2,#555)">高级：应用世界书写入参数（蓝绿灯 / 插入位置 / 深度）</summary>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:10px;font-size:12px">
          <label style="display:grid;gap:4px"><span>目标应用</span>
            <select class="if-sel" data-tap-wbcfg-app>
              ${summary.apps.map(a => `<option value="${escAttr(a.appId)}"${a.appId === wbCfgApp ? ' selected' : ''}>${esc(a.appName)}</option>`).join('')}
            </select>
          </label>
          <label style="display:grid;gap:4px"><span>激活策略</span>
            <select class="if-sel" data-tap-wbcfg-strat>
              <option value="constant"${wbCfg.strategy === 'constant' ? ' selected' : ''}>蓝灯·常驻</option>
              <option value="selective"${wbCfg.strategy === 'selective' ? ' selected' : ''}>绿灯·关键字</option>
            </select>
          </label>
          <label style="display:grid;gap:4px"><span>插入位置</span>
            <select class="if-sel" data-tap-wbcfg-pos>
              <option value="before_character_definition"${wbCfg.positionType === 'before_character_definition' ? ' selected' : ''}>角色定义之前</option>
              <option value="after_character_definition"${wbCfg.positionType === 'after_character_definition' ? ' selected' : ''}>角色定义之后</option>
              <option value="before_author_note"${wbCfg.positionType === 'before_author_note' ? ' selected' : ''}>作者注释之前</option>
              <option value="after_author_note"${wbCfg.positionType === 'after_author_note' ? ' selected' : ''}>作者注释之后</option>
              <option value="at_depth"${wbCfg.positionType === 'at_depth' ? ' selected' : ''}>按深度插入</option>
            </select>
          </label>
          <label style="display:grid;gap:4px"><span>深度 / 顺序</span>
            <div style="display:flex;gap:6px">
              <input type="number" min="0" class="if-in" data-tap-wbcfg-depth value="${wbCfg.depth}" style="width:68px" title="深度">
              <input type="number" min="0" class="if-in" data-tap-wbcfg-order value="${wbCfg.order}" style="width:68px" title="顺序">
            </div>
          </label>
        </div>
        <div class="if-acts" style="margin-top:8px">
          <button class="th-tap-btn ghost sm" data-tap-wbcfg-reset="${escAttr(wbCfgApp)}" type="button">恢复默认</button>
          <span class="sp"></span>
          <button class="th-tap-btn primary sm" data-tap-wbcfg-save="${escAttr(wbCfgApp)}" type="button">保存参数</button>
        </div>
      </details>`
    : '';

  return `<div class="th-tap-scrollview">
    <div class="th-tap-subsec">
      <div class="ss-head">
        <span>已嵌入聊天楼层（&lt;world_extra&gt; 留档）</span>
        <em>${extras.length} 条</em>
        <span class="sp"></span>
        <button class="th-tap-mini" data-tap-refresh type="button">${ICO.refresh} 重新扫描</button>
      </div>
      <div class="th-tap-cardlist">${floorCards}</div>
    </div>
    <div class="th-tap-subsec">
      <div class="ss-head">
        <span>已写入角色卡主世界书</span>
        <em>${ui.wbEntries ? `${ui.wbEntries.length} 条` : '—'}</em>
        <span class="sp"></span>
        <button class="th-tap-mini" data-tap-wbrefresh type="button">${ICO.refresh} 刷新世界书</button>
      </div>
      ${wbBody}
      ${wbCfgHtml}
    </div>
  </div>`;
}

// ==================== 渲染：完整融合预览覆盖层 ====================

function pvHtml(): string {
  const pv = previewInjection(undefined, { bypassWbGate: true });
  const wbFull = pv.worldbookList
    .map(w => `<!-- ${w.appName} · ${w.segName} -->\n${w.content}`)
    .join('\n\n');
  const blocks: { id: string; label: string; text: string }[] = [
    { id: 'persist', label: '主聊·持续（发给主聊 AI 的完整文本）', text: pv.persistText.trim() },
    { id: 'tail', label: '嵌入楼层（<world_extra> 内完整文本）', text: pv.tailText.trim() },
    { id: 'wb', label: '写入世界书（含独立语义容器）', text: wbFull.trim() },
    { id: 'floor', label: '写入输入框（极简草稿）', text: pv.floorText.trim() },
  ].filter(b => b.text);

  const totalChars = blocks.reduce((n, b) => n + b.text.length, 0);
  const estTokens = Math.round(totalChars / 1.8);

  return `<div class="th-tap-pv">
    <div class="pv-head">
      <button class="th-tap-hbtn" data-tap-pvclose type="button" title="返回">${ICO.back}</button>
      <span class="pv-title">完整融合预览（所见即所注）</span>
      <span class="sp"></span>
      <span class="th-tap-stat">合计 ${fmt(totalChars)} 字 · 约 ${fmt(estTokens)} tokens</span>
    </div>
    <div class="pv-body">
      ${
        blocks.length
          ? blocks
              .map(
                b => `<div class="pv-sec">
              <div class="pv-sh">
                <span>${esc(b.label)}</span>
                <span class="pc">${fmt(b.text.length)} 字</span>
                <span class="sp"></span>
                <button class="th-tap-mini" data-tap-copy="${b.id}" type="button">${ICO.copy} 复制</button>
              </div>
              <pre class="pv-pre" data-pv-src="${b.id}">${esc(b.text)}</pre>
            </div>`,
              )
              .join('')
          : '<div class="th-tap-empty">当前没有勾选任何片段。</div>'
      }
    </div>
    <div class="pv-foot">
      <button class="th-tap-btn primary" data-tap-pvclose type="button">返回注入台</button>
    </div>
  </div>`;
}

// ==================== 总入口 ====================

export function tapPanelHtml(summary: TapSummary, ui: TapUi): string {
  let content: string;
  if (ui.tab === 'stage') {
    let activeApp = resolveActiveApp(summary, ui);
    const matched = matchApps(summary, ui.q);
    if (ui.q.trim() && activeApp && !matched.some(a => a.appId === activeApp)) {
      activeApp = matched[0]?.appId || activeApp;
    }
    content = `${modeStripHtml(summary, ui)}
      <div class="th-tap-body">
        ${railHtml(summary, activeApp, ui)}
        ${stageListHtml(summary, activeApp, ui)}
      </div>
      ${stageFooterHtml(summary, ui)}`;
  } else if (ui.tab === 'persist') {
    content = persistTabHtml(summary, ui);
  } else {
    content = archiveTabHtml(summary, ui);
  }

  return `${headerHtml(summary, ui)}
    <div class="th-tap-main">${content}</div>
    ${ui.pv ? pvHtml() : ''}`;
}

// 调试挂载
try {
  (window as any).__thTap = {
    summary: buildTapSummary,
    lastReceipt,
  };
} catch (e) {
  void e;
}

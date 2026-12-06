import { getRoot, getTavernChatId, safeGetCharWorldbookNames } from '../tavern-api';
import { clearEntryCache } from './worldbook';
import { WORLD_LS_KEYS, readWorldJson, writeWorldJson } from './world-store';
import { injectWorldOnce } from './ai-chat';
import {
  applyWorldbookManifestToBatch,
  contentHash,
  createInjectBatch,
  type InjectBatch,
  type InjectBatchFailure,
  type InjectBatchWorldbookManifest,
} from './inject-batch';

function getFn<T = any>(name: string): T | null {
  try {
    const w = window as any;
    if (typeof w[name] === 'function') return w[name] as T;
    const r = getRoot() as any;
    if (r && typeof r[name] === 'function') return r[name] as T;
  } catch (e) { void e; }
  return null;
}

// ==================== 配置模型 ====================
export type WbInjectMode = 'worldbook' | 'inject' | 'both' | 'off';
export type WbPositionType =
  | 'before_character_definition'
  | 'after_character_definition'
  | 'before_author_note'
  | 'after_author_note'
  | 'at_depth';
export type WbStrategyType = 'constant' | 'selective';

export type AppWbConfig = {
  mode: WbInjectMode;            // 默认 worldbook
  strategy: WbStrategyType;      // 蓝灯 constant / 绿灯 selective，默认 constant
  positionType: WbPositionType;  // 默认 before_character_definition
  depth: number;                 // at_depth 时有效，默认 4
  order: number;                 // 插入顺序，默认 100
  scanDepth: number;             // 绿灯扫描楼层数，默认 2（0=跟随全局）
};

// 默认「蓝灯·常驻 + 角色定义之后 + 顺序200」：显式写入世界书的片段确保稳定被主聊读到，且不抢占角色定义前置缓存。
export const DEFAULT_APP_WB_CONFIG: AppWbConfig = {
  mode: 'worldbook',
  strategy: 'constant',
  positionType: 'after_character_definition',
  depth: 2,
  order: 200,
  scanDepth: 2,
};

const LS_KEY = WORLD_LS_KEYS.wbsync;
type ConfigMap = Record<string, Partial<AppWbConfig>>;

function readCfgMap(): ConfigMap { return readWorldJson<ConfigMap>(LS_KEY, {}); }
function writeCfgMap(m: ConfigMap): void { writeWorldJson(LS_KEY, m); }

export function getAppWbConfig(appId: string): AppWbConfig {
  const raw = readCfgMap()[appId] || {};
  return { ...DEFAULT_APP_WB_CONFIG, ...raw };
}
export function setAppWbConfig(appId: string, patch: Partial<AppWbConfig>): AppWbConfig {
  const m = readCfgMap();
  m[appId] = { ...(m[appId] || {}), ...patch };
  writeCfgMap(m);
  return getAppWbConfig(appId);
}
export function resetAppWbConfig(appId: string): void {
  const m = readCfgMap(); delete m[appId]; writeCfgMap(m);
}

// ==================== 目标世界书解析 ====================
// 取角色卡 primary 世界书；无则新建 `<角色名>-世界套件记忆` 并绑为 primary。失败返回 null（降级）。
export async function resolvePrimaryWorldbook(create = true, chatId?: string): Promise<string | null> {
  if (chatId) assertBatchChat(chatId);
  let cw: { primary: string | null; additional: string[] } | null = null;
  try { cw = safeGetCharWorldbookNames('current'); } catch (e) { void e; }
  if (cw?.primary) return cw.primary;
  if (!create) return null;
  // 新建并绑定为 primary
  const createBook = getFn<(n: string, wb?: any[]) => Promise<boolean>>('createWorldbook');
  const rebind = getFn<(c: 'current', wb: { primary: string | null; additional: string[] }) => Promise<void>>('rebindCharWorldbooks');
  if (!createBook || !rebind) return cw?.primary || null;
  let charName = 'character';
  try {
    const getChar = getFn<(name?: 'current') => any>('getCharData');
    const getCur = getFn<() => any>('getCurrentCharacter');
    const c = getChar ? getChar('current') : getCur?.();
    const resolvedName = c?.name || c?.data?.name;
    if (resolvedName) charName = String(resolvedName).trim() || 'character';
  } catch (e) { void e; }
  const bookName = `${charName}-世界套件记忆`;
  try {
    const created = await createBook(bookName);
    if (created === false) {
      const names = getFn<() => string[]>('getWorldbookNames')?.();
      if (Array.isArray(names) && !names.includes(bookName)) return cw?.primary || null;
    }
    if (chatId) assertBatchChat(chatId);
    await rebind('current', { primary: bookName, additional: cw?.additional || [] });
    if (chatId) assertBatchChat(chatId);
    return bookName;
  } catch (e) { void e; return cw?.primary || null; }
}

// ==================== 条目读写 ====================
const ENTRY_PREFIX = '世界';
function entryName(appName: string, memType: string, title: string): string {
  const t = title ? ` ${title}` : '';
  return `[${ENTRY_PREFIX}·${appName}·${memType}]${t}`;
}

export type WorldbookBatchSegment = {
  segmentId?: string;
  appId: string;
  appName: string;
  memType: string;
  memKey: string;
  title: string;
  content: string;
};

export type WorldbookBatchResult = {
  ok: boolean;
  status: 'applied' | 'partial' | 'failed';
  book: string | null;
  manifest: InjectBatchWorldbookManifest[];
  failures: InjectBatchFailure[];
  /** Host read-back receipt. A resolved updater is not persistence evidence. */
  readback?: WorldbookReadbackReceipt;
  batch?: InjectBatch;
  confirmedCount: number;
};

export type WorldbookBatchPreview = {
  chatId: string;
  book: string | null;
  segments: WorldbookBatchSegment[];
  batch: InjectBatch;
  entries: Array<{ memKey: string; beforeHash: string | null; before: Record<string, any> | null; after: Record<string, any> }>;
};

function assertBatchChat(chatId: string | undefined): void {
  const current = getTavernChatId();
  if (!chatId || !current || current !== chatId) throw new Error('聊天已切换或身份不可读，请重新预览世界书写入');
}

/** Freeze the target and owned entry versions without writing or creating a book. */
export async function previewWorldbookBatch(args: {
  segments: WorldbookBatchSegment[];
  batch?: InjectBatch;
}): Promise<WorldbookBatchPreview> {
  const chatId = args.batch ? args.batch.chatId : getTavernChatId();
  assertBatchChat(chatId);
  const book = await resolvePrimaryWorldbook(false);
  assertBatchChat(chatId);
  const getWb = getFn<(b: string) => Promise<any[]>>('getWorldbook');
  if (book && !getWb) throw new Error('世界书读取 API 不可用');
  const current = book ? await getWb!(book) : [];
  assertBatchChat(chatId);
  const segments = cloneJson(args.segments || []);
  const batch = args.batch ? cloneJson(args.batch) : createInjectBatch({
    appId: segments[0]?.appId || 'world', target: 'worldbook', chatId,
    segments: segments.map(segment => ({ segmentId: segment.segmentId || segment.memKey, title: segment.title, kind: 'fact', body: segment.content, contentHash: contentHash(segment.content || '') })),
  });
  return {
    chatId: chatId!, book, segments, batch,
    entries: segments.filter(segment => segment?.memKey && segment?.appId && String(segment.content || '').trim()).map(segment => {
      const before = current.find(entry => entry?.extra?.thWorldSync?.key === segment.memKey);
      const patch = buildEntryPatch({ ...segment, content: String(segment.content).trim() }, getAppWbConfig(segment.appId));
      return { memKey: segment.memKey, beforeHash: before ? worldbookEntryHash(before) : null, before: before ? cloneJson(before) : null, after: patch };
    }),
  };
}

export type WorldbookBatchUndoResult = {
  ok: boolean;
  status: 'undone' | 'partial' | 'failed';
  manifest: InjectBatchWorldbookManifest[];
  failures: InjectBatchFailure[];
  readback?: WorldbookReadbackReceipt;
  remainingManifest?: InjectBatchWorldbookManifest[];
};

export type WorldbookReadbackItem = {
  memKey: string;
  expected: 'present' | 'absent';
  found: boolean;
  hash?: string;
  expectedHash?: string;
};

export type WorldbookReadbackReceipt = {
  book: string;
  ok: boolean;
  source: 'getWorldbook' | 'unavailable' | 'error';
  items: WorldbookReadbackItem[];
  error?: string;
};

function cloneJson<T>(value: T): T {
  try { return JSON.parse(JSON.stringify(value)) as T; } catch (e) { void e; return value; }
}

function worldbookEntryHash(entry: any): string {
  // 只比较套件拥有的字段，排除宿主补充的 uid、顺序和瞬态字段；递归排序
  // 也避免宿主规范化键顺序后把成功写入误判为冲突。
  const owned = {
    name: entry?.name ?? '', enabled: entry?.enabled !== false, content: entry?.content ?? '',
    strategy: entry?.strategy ?? null, position: entry?.position ?? null,
    recursion: entry?.recursion ?? null, thWorldSync: entry?.extra?.thWorldSync ?? null,
  };
  const stable = (value: any): any => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') return Object.keys(value).sort().reduce((o, k) => { o[k] = stable(value[k]); return o; }, {} as Record<string, any>);
    return value;
  };
  try { return contentHash(JSON.stringify(stable(owned))); } catch (e) { void e; return contentHash(String(entry?.content || '')); }
}

function unmanagedWorldbookEntryHash(entry: Record<string, any>): string {
  const other: Record<string, any> = { ...entry, extra: { ...entry.extra } };
  for (const key of ['name', 'enabled', 'content', 'strategy', 'position', 'recursion']) delete other[key];
  delete other.extra.thWorldSync;
  if (!Object.keys(other.extra).length) delete other.extra;
  const stable = (value: any): any => Array.isArray(value) ? value.map(stable)
    : value && typeof value === 'object'
      ? Object.keys(value).sort().reduce((result, key) => { result[key] = stable(value[key]); return result; }, {} as Record<string, any>)
      : value;
  return contentHash(JSON.stringify(stable(other)));
}

/**
 * Read the host worldbook after a mutation. `updateWorldbookWith` may resolve
 * before the host renderer/persistence layer has committed, so its return
 * value is not sufficient evidence of a durable write.
 */
async function readbackWorldbook(
  book: string,
  expectations: Array<{ memKey: string; expected: 'present' | 'absent'; expectedHash?: string }>,
  expectedChatId?: string,
): Promise<WorldbookReadbackReceipt> {
  const getWb = getFn<(b: string) => Promise<any[]>>('getWorldbook');
  if (!getWb) return { book, ok: false, source: 'unavailable', items: expectations.map(item => ({ ...item, found: false })) };
  try {
    const entries = await getWb(book) || [];
    if (expectedChatId) assertBatchChat(expectedChatId);
    const items = expectations.map(item => {
      const hit = entries.find(entry => entry?.extra?.thWorldSync?.key === item.memKey);
      const found = !!hit;
      const hash = hit ? worldbookEntryHash(hit) : undefined;
      const ok = item.expected === 'present' ? found && (!item.expectedHash || hash === item.expectedHash) : !found;
      return { memKey: item.memKey, expected: item.expected, found, hash, expectedHash: item.expectedHash, _ok: ok };
    });
    return {
      book,
      ok: items.every(item => item._ok),
      source: 'getWorldbook',
      items: items.map(({ _ok, ...item }) => item),
    };
  } catch (e) {
    return { book, ok: false, source: 'error', items: expectations.map(item => ({ ...item, found: false })), error: e instanceof Error ? e.message : String(e) };
  }
}

function buildEntryPatch(args: WorldbookBatchSegment, cfg: AppWbConfig): Record<string, any> {
  const position: any = cfg.positionType === 'at_depth'
    ? { type: 'at_depth', role: 'system', depth: cfg.depth, order: cfg.order }
    : { type: cfg.positionType, order: cfg.order };
  const strategy: any = {
    type: cfg.strategy,
    keys: cfg.strategy === 'selective' ? buildKeys(args.title, args.appName, args.content) : [],
    keys_secondary: { logic: 'and_any', keys: [] },
    scan_depth: cfg.scanDepth > 0 ? cfg.scanDepth : 'same_as_global',
  };
  return {
    name: entryName(args.appName, args.memType, args.title), enabled: true, content: args.content,
    strategy, position,
    recursion: { prevent_incoming: true, prevent_outgoing: true, delay_until: null },
    extra: { thWorldSync: { appId: args.appId, memType: args.memType, key: args.memKey } },
  };
}

function patchEquivalent(entry: any, patch: Record<string, any>): boolean {
  // The host normalizes property order and adds defaults. Compare our fields
  // structurally so a genuine no-op does not replace the previous undo receipt.
  return ownedFieldsEqual(entry, patch);
}

function ownedFieldsEqual(current: any, patch: any): boolean {
  if (Array.isArray(patch)) return Array.isArray(current) && current.length === patch.length
    && patch.every((value, index) => ownedFieldsEqual(current[index], value));
  if (patch && typeof patch === 'object') return !!current && typeof current === 'object'
    && Object.keys(patch).every(key => ownedFieldsEqual(current[key], patch[key]));
  return current === patch;
}

function mergeOwnedFields(current: any, patch: any): any {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return cloneJson(patch);
  const merged = { ...current };
  for (const key of Object.keys(patch)) merged[key] = mergeOwnedFields(current?.[key], patch[key]);
  return merged;
}

// 把一段 APP 记忆写入/更新到主世界书的一个条目（按 extra 标记 key 去重，存在则更新内容）。
// memKey：同一条记忆的稳定标识（如 `wechat:chat:<chatId>`），用于 upsert。返回是否成功。
export async function syncToWorldbook(args: {
  appId: string; appName: string; memType: string; memKey: string;
  title: string; content: string;
}): Promise<boolean> {
  return (await syncWorldbookBatch({ segments: [args] })).ok;
}

/**
 * Apply several generated segments in one worldbook update. Each segment gets
 * a manifest record, so callers can show partial failures and later undo only
 * entries that still match the content written by this batch.
 */
export async function syncWorldbookBatch(args: {
  segments: WorldbookBatchSegment[];
  batch?: InjectBatch;
  createBook?: boolean;
  preview?: WorldbookBatchPreview;
}): Promise<WorldbookBatchResult> {
  let preview: WorldbookBatchPreview;
  try {
    preview = args.preview ? cloneJson(args.preview) : await previewWorldbookBatch(args);
    assertBatchChat(preview.chatId);
    const currentBook = await resolvePrimaryWorldbook(false);
    assertBatchChat(preview.chatId);
    if (currentBook !== preview.book) throw new Error('主世界书已改变，请重新预览');
  } catch (error) {
    const failure = { code: 'preview-conflict', message: error instanceof Error ? error.message : '世界书预览已失效' };
    return { ok: false, status: 'failed', book: null, manifest: [], failures: [failure], batch: args.batch ? { ...args.batch, status: 'failed', failures: [failure] } : undefined, confirmedCount: 0 };
  }
  const batch = preview.batch;
  const input = preview.segments;
  const manifest: InjectBatchWorldbookManifest[] = [];
  const failures: InjectBatchFailure[] = [];
  const valid: WorldbookBatchSegment[] = [];
  for (const segment of input) {
    if (!segment?.memKey || !segment?.appId || !String(segment.content || '').trim()) {
      const failure = { segmentId: segment?.segmentId, code: 'invalid-segment', message: '世界书片段缺少稳定键或正文' };
      failures.push(failure);
      manifest.push({ segmentId: segment?.segmentId, memKey: String(segment?.memKey || ''), book: '', action: 'failed', failureCode: failure.code, failureMessage: failure.message });
      continue;
    }
    valid.push({ ...segment, content: String(segment.content).trim() });
  }
  if (!valid.length) {
    const failedBatch = applyWorldbookManifestToBatch(batch, manifest, failures);
    return { ok: false, status: 'failed', book: null, manifest, failures, batch: failedBatch, confirmedCount: 0 };
  }
  let book: string | null = null;
  try { book = await resolvePrimaryWorldbook(args.createBook !== false, preview.chatId); } catch (e) { void e; }
  if (!book) {
    for (const segment of valid) {
      const failure = { segmentId: segment.segmentId, code: 'worldbook-unavailable', message: '没有可用的主世界书' };
      failures.push(failure);
      manifest.push({ segmentId: segment.segmentId, memKey: segment.memKey, book: '', action: 'failed', failureCode: failure.code, failureMessage: failure.message });
    }
    const failedBatch = applyWorldbookManifestToBatch(batch, manifest, failures);
    return { ok: false, status: 'failed', book: null, manifest, failures, batch: failedBatch, confirmedCount: 0 };
  }
  const update = getFn<(b: string, updater: (wb: any[]) => any[], o?: any) => Promise<any[]>>('updateWorldbookWith');
  if (!update) {
    for (const segment of valid) {
      const failure = { segmentId: segment.segmentId, code: 'worldbook-api-unavailable', message: '世界书更新 API 不可用' };
      failures.push(failure);
      manifest.push({ segmentId: segment.segmentId, memKey: segment.memKey, book, action: 'failed', failureCode: failure.code, failureMessage: failure.message });
    }
    const failedBatch = applyWorldbookManifestToBatch(batch, manifest, failures);
    return { ok: false, status: 'failed', book, manifest, failures, batch: failedBatch, confirmedCount: 0 };
  }

  const drafts: InjectBatchWorldbookManifest[] = [];
  let updaterFailures: InjectBatchFailure[] = [];
  let readback: WorldbookReadbackReceipt | undefined;
  try {
    assertBatchChat(preview.chatId);
    const resulting = await update(book, (wb: any[]) => {
      assertBatchChat(preview.chatId);
      drafts.length = 0;
      updaterFailures = [];
      const next = [...(wb || [])];
      for (const segment of valid) {
        const frozen = preview.entries.find(item => item.memKey === segment.memKey);
        const idx = next.findIndex(entry => entry?.extra?.thWorldSync?.key === segment.memKey);
        if (!frozen || (idx < 0 ? null : worldbookEntryHash(next[idx])) !== frozen.beforeHash) {
          const failure = { segmentId: segment.segmentId, code: 'write-conflict', message: `条目已改变，请重新预览：${segment.memKey}` };
          updaterFailures.push(failure);
          drafts.push({ segmentId: segment.segmentId, memKey: segment.memKey, book, action: 'failed', failureCode: failure.code, failureMessage: failure.message });
          continue;
        }
        const patch = cloneJson(frozen.after);
        if (idx < 0) {
          const created = { ...patch };
          next.push(created);
          drafts.push({ segmentId: segment.segmentId, memKey: segment.memKey, book, action: 'created', afterHash: worldbookEntryHash(created), after: cloneJson(created) });
          continue;
        }
        const previous = next[idx];
        if (patchEquivalent(previous, patch)) {
          drafts.push({ segmentId: segment.segmentId, memKey: segment.memKey, book, uid: Number(previous?.uid), action: 'unchanged', beforeHash: worldbookEntryHash(previous), afterHash: worldbookEntryHash(previous), before: cloneJson(previous), after: cloneJson(previous) });
          continue;
        }
        const merged = mergeOwnedFields(previous, patch);
        next[idx] = merged;
        drafts.push({ segmentId: segment.segmentId, memKey: segment.memKey, book, uid: Number(previous?.uid), action: 'updated', beforeHash: worldbookEntryHash(previous), afterHash: worldbookEntryHash(merged), before: cloneJson(previous), after: cloneJson(merged) });
      }
      return next;
    }, { render: 'debounced' });
    failures.push(...updaterFailures);
    const finalEntries = Array.isArray(resulting) ? resulting : [];
    // updateWorldbookWith may complete default fields (including uid) after the
    // updater runs; refresh each manifest from the returned worldbook when available.
    for (const item of drafts.filter(item => item.action !== 'failed')) {
      const hit = finalEntries.find(entry => entry?.extra?.thWorldSync?.key === item.memKey);
      if (hit) { item.uid = Number(hit.uid); item.after = cloneJson(hit); item.afterHash = worldbookEntryHash(hit); }
    }
    manifest.push(...drafts);
    assertBatchChat(preview.chatId);
    readback = await readbackWorldbook(book, drafts.filter(item => item.action !== 'failed').map(item => ({ memKey: item.memKey, expected: 'present', expectedHash: item.afterHash })), preview.chatId);
    assertBatchChat(preview.chatId);
    if (!readback.ok) {
      for (const item of drafts.filter(item => item.action !== 'failed')) {
        const actual = readback.items.find(read => read.memKey === item.memKey);
        if (!actual || !actual.found || (item.afterHash && actual.hash !== item.afterHash)) {
          failures.push({ segmentId: item.segmentId, code: 'readback-mismatch', message: `宿主回读未确认世界书条目：${item.memKey}` });
          item.failureCode = 'readback-mismatch';
          item.failureMessage = `宿主回读未确认世界书条目：${item.memKey}`;
        }
      }
    }
    clearEntryCache();
  } catch (e) {
    const reason = e instanceof Error ? e.message : '世界书批次写入失败';
    for (const item of drafts) {
      item.failureCode = 'write-unconfirmed';
      item.failureMessage = reason;
    }
    for (const segment of valid) {
      const failure = { segmentId: segment.segmentId, code: 'write-failed', message: reason };
      failures.push(failure);
      if (!manifest.some(item => item.memKey === segment.memKey)) manifest.push(drafts.find(item => item.memKey === segment.memKey) || { segmentId: segment.segmentId, memKey: segment.memKey, book, action: 'failed', failureCode: failure.code, failureMessage: failure.message });
    }
  }
  const confirmedCount = manifest.filter(item => item.action !== 'failed' && !item.failureCode).length;
  const status: WorldbookBatchResult['status'] = confirmedCount === 0 ? 'failed' : failures.length ? 'partial' : 'applied';
  const nextBatch = { ...applyWorldbookManifestToBatch(batch, manifest, failures), status,
    worldbookKeys: [...new Set(manifest.filter(item => item.action !== 'failed' && !item.failureCode).map(item => item.memKey))] };
  return { ok: status === 'applied', status, book, manifest, failures, readback, batch: nextBatch, confirmedCount };
}

/**
 * Undo only this batch's worldbook changes. An entry is removed/restored only
 * when its current content hash still equals the batch's after hash; external
 * edits are reported as conflicts and left untouched.
 */
export async function undoWorldbookBatch(args: InjectBatch | InjectBatchWorldbookManifest[]): Promise<WorldbookBatchUndoResult> {
  const source = Array.isArray(args) ? args : (args.worldbookManifest || []);
  const manifest = source.filter(item => item.action === 'created' || item.action === 'updated');
  const failures: InjectBatchFailure[] = [];
  const chatId = Array.isArray(args) ? undefined : args.chatId;
  try { assertBatchChat(chatId); } catch (error) {
    return { ok: false, status: 'failed', manifest: source, failures: [{ code: 'chat-conflict', message: error instanceof Error ? error.message : '聊天身份已失效' }] };
  }
  let confirmed = 0;
  const undone = new Set<InjectBatchWorldbookManifest>();
  const readbacks: WorldbookReadbackReceipt[] = [];
  const books = [...new Set(manifest.map(item => item.book).filter(Boolean))];
  const update = getFn<(b: string, updater: (wb: any[]) => any[], o?: any) => Promise<any[]>>('updateWorldbookWith');
  if (!update || !books.length) {
    if (!books.length && source.some(item => item.action === 'failed')) failures.push({ code: 'no-manifest', message: '没有可撤销的世界书批次' });
    if (!update && books.length) failures.push({ code: 'worldbook-api-unavailable', message: '世界书更新 API 不可用' });
    return { ok: false, status: 'failed', manifest: source, failures };
  }
  for (const book of books) {
    const entries = manifest.filter(item => item.book === book);
    let expectations: Array<{ memKey: string; expected: 'present' | 'absent'; expectedHash?: string; segmentId?: string }> = [];
    let localFailures: InjectBatchFailure[] = [];
    try {
      assertBatchChat(chatId);
      await update(book, (wb: any[]) => {
        assertBatchChat(chatId);
        expectations = [];
        localFailures = [];
        let next = [...(wb || [])];
        for (const item of entries) {
          const idx = next.findIndex(entry => entry?.extra?.thWorldSync?.key === item.memKey);
          if (idx < 0) { localFailures.push({ segmentId: item.segmentId, code: 'entry-missing', message: `找不到世界书条目：${item.memKey}` }); continue; }
          const current = next[idx];
          const currentHash = worldbookEntryHash(current);
          if (!item.afterHash || currentHash !== item.afterHash) {
            localFailures.push({ segmentId: item.segmentId, code: 'undo-conflict', message: `条目已被修改，未撤销：${item.memKey}` });
            continue;
          }
          if (item.action === 'created') {
            // Removing the whole entry would also erase unrelated fields that
            // another extension attached after creation. Leave it for review.
            if (!item.after || unmanagedWorldbookEntryHash(current) !== unmanagedWorldbookEntryHash(item.after)) {
              localFailures.push({ segmentId: item.segmentId, code: 'undo-conflict', message: `条目含新增宿主或扩展资料，未删除：${item.memKey}` });
              continue;
            }
            next = next.filter((_, i) => i !== idx);
            expectations.push({ memKey: item.memKey, expected: 'absent', segmentId: item.segmentId });
          }
          else if (item.before) {
            // The conflict hash covers only our fields. Keep fields added by
            // the host or another extension since this batch was applied.
            const restored = { ...current };
            for (const key of ['name', 'enabled', 'content', 'strategy', 'position', 'recursion']) {
              if (Object.prototype.hasOwnProperty.call(item.before, key)) restored[key] = cloneJson(item.before[key]);
              else delete restored[key];
            }
            restored.extra = { ...current.extra };
            if (Object.prototype.hasOwnProperty.call(item.before.extra || {}, 'thWorldSync'))
              restored.extra.thWorldSync = cloneJson(item.before.extra!.thWorldSync);
            else delete restored.extra.thWorldSync;
            next[idx] = restored;
            expectations.push({ memKey: item.memKey, expected: 'present', expectedHash: worldbookEntryHash(restored), segmentId: item.segmentId });
          }
          else { localFailures.push({ segmentId: item.segmentId, code: 'missing-before-snapshot', message: `缺少更新前快照：${item.memKey}` }); continue; }
        }
        return next;
      }, { render: 'debounced' });
      failures.push(...localFailures);
      assertBatchChat(chatId);
      const readback = await readbackWorldbook(book, expectations, chatId);
      assertBatchChat(chatId);
      readbacks.push(readback);
      const confirmedItems = expectations.filter(item => {
        const actual = readback.items.find(read => read.memKey === item.memKey);
        return readback.source === 'getWorldbook' && !!actual && (item.expected === 'absent'
          ? !actual.found : actual.found && (!item.expectedHash || actual.hash === item.expectedHash));
      });
      confirmed += confirmedItems.length;
      for (const item of entries) if (confirmedItems.some(read => read.memKey === item.memKey)) undone.add(item);
      if (!readback.ok) {
        for (const item of expectations) {
          const actual = readback.items.find(read => read.memKey === item.memKey);
          const mismatch = readback.source !== 'getWorldbook' || !actual || (item.expected === 'absent'
            ? !!actual.found
            : !actual.found || !!(item.expectedHash && actual.hash !== item.expectedHash));
          if (mismatch) {
            failures.push({ segmentId: item.segmentId, code: 'undo-readback-mismatch', message: `撤销后宿主回读不一致：${item.memKey}` });
          }
        }
      }
      clearEntryCache();
    } catch (e) {
      failures.push({ code: 'undo-write-failed', message: e instanceof Error ? e.message : `世界书撤销失败：${book}` });
    }
  }
  const status: 'undone' | 'partial' | 'failed' = confirmed > 0 && failures.length === 0 ? 'undone' : confirmed > 0 ? 'partial' : 'failed';
  return { ok: status === 'undone', status, manifest: source, remainingManifest: source.filter(item => !undone.has(item)), failures, readback: readbacks.length === 1 ? readbacks[0] : readbacks.length ? {
    book: readbacks.map(item => item.book).join(','),
    ok: readbacks.every(item => item.ok),
    source: readbacks.every(item => item.source === 'getWorldbook') ? 'getWorldbook' : readbacks.some(item => item.source === 'error') ? 'error' : 'unavailable',
    items: readbacks.flatMap(item => item.items),
  } : undefined };
}

// Naming aliases keep the adapter discoverable for callers that describe the
// operation as apply/undo rather than sync, without introducing another path.
export const applyWorldbookBatch = syncWorldbookBatch;
export const undoWorldbookManifest = undoWorldbookBatch;

// 绿灯关键字：优先从正文与标题中抽取真实实体词（引号/书名号/方括号/属性名），再补标题词，避免只依赖 UI 名称无法触发。
function buildKeys(title: string, appName: string, content = ''): string[] {
  const stop = new Set(['资料', '背景事实', '当前现状', '创作参考', '注入资料', '注入暂存夹', '自定义片段', '未命名', '条数']);
  const set = new Set<string>();
  const add = (raw: string) => {
    const s = String(raw || '').trim();
    if (s.length >= 2 && s.length <= 16 && !stop.has(s) && !/^\d+$/.test(s)) set.add(s);
  };
  const body = String(content || '').slice(0, 1800);
  for (const m of body.matchAll(/[「《【]([^」》】\n]{2,14})[」》】]/g)) add(m[1]);
  for (const m of body.matchAll(/\b(?:topic|source|target)="([^"\n]{2,14})"/gi)) add(m[1]);
  (title || '').split(/[\s·、，,/|]+/).forEach(add);
  if (appName && set.size < 4) add(appName);
  return [...set].slice(0, 16);
}

// 统一入口：按 APP 的 mode 决定写世界书 / inject 正文 / 两者 / 关闭。
// injectId/injectContent 用于「inject 正文楼层」那一路（保留旧机制作为可选项）。
export async function runMemorySync(args: {
  appId: string; appName: string; memType: string; memKey: string;
  title: string; content: string;
  injectId?: string; injectContent?: string;
}): Promise<void> {
  const chatId = getTavernChatId();
  if (!chatId) return;
  const mode = getAppWbConfig(args.appId).mode;
  if (mode === 'off') return;
  if (mode === 'worldbook' || mode === 'both') {
    try { await syncToWorldbook(args); } catch (e) { void e; }
  }
  if (mode === 'inject' || mode === 'both') {
    if (getTavernChatId() !== chatId) return;
    const id = args.injectId || `th_world_${args.appId}_${args.memKey}`;
    const body = args.injectContent || args.content;
    try { injectWorldOnce(id, body); } catch (e) { void e; }
  }
}

// ==================== 管理界面用：列举/删除我们写入的同步条目 ====================
export type WbSyncEntryLite = { book: string; uid: number; name: string; appId: string; memType: string; memKey: string; enabled: boolean; chars: number };

export async function listSyncEntries(appId?: string, expectedChatId?: string): Promise<WbSyncEntryLite[]> {
  const chatId = expectedChatId || getTavernChatId();
  if (!chatId) return [];
  try { assertBatchChat(chatId); } catch { return []; }
  const book = await resolvePrimaryWorldbook(false, chatId);
  if (!book) return [];
  const getWb = getFn<(b: string) => Promise<any[]>>('getWorldbook');
  if (!getWb) return [];
  let entries: any[];
  try {
    entries = await getWb(book) || [];
    assertBatchChat(chatId);
  } catch (e) { void e; return []; }
  const out: WbSyncEntryLite[] = [];
  for (const e of entries) {
    const ws = e?.extra?.thWorldSync;
    if (!ws) continue;
    if (appId && ws.appId !== appId) continue;
    out.push({
      book, uid: Number(e?.uid ?? -1), name: String(e?.name ?? ''),
      appId: String(ws.appId || ''), memType: String(ws.memType || ''), memKey: String(ws.key || ''),
      enabled: e?.enabled !== false, chars: String(e?.content || '').length,
    });
  }
  return out;
}

export async function deleteSyncEntry(memKey: string, expectedChatId?: string): Promise<boolean> {
  const chatId = expectedChatId || getTavernChatId();
  if (!chatId) return false;
  try { assertBatchChat(chatId); } catch { return false; }
  const book = await resolvePrimaryWorldbook(false, chatId);
  if (!book) return false;
  const del = getFn<(b: string, pred: (e: any) => boolean, o?: any) => Promise<any>>('deleteWorldbookEntries');
  if (!del) return false;
  try {
    assertBatchChat(chatId);
    await del(book, (e: any) => e?.extra?.thWorldSync?.key === memKey, { render: 'debounced' });
    assertBatchChat(chatId);
    const readback = await readbackWorldbook(book, [{ memKey, expected: 'absent' }], chatId);
    if (!readback.ok) return false;
    clearEntryCache();
    return true;
  }
  catch (e) { void e; return false; }
}

export async function setSyncEntryEnabled(memKey: string, enabled: boolean, expectedChatId?: string): Promise<boolean> {
  const chatId = expectedChatId || getTavernChatId();
  if (!chatId) return false;
  try { assertBatchChat(chatId); } catch { return false; }
  const book = await resolvePrimaryWorldbook(false, chatId);
  if (!book) return false;
  const update = getFn<(b: string, updater: (wb: any[]) => any[], o?: any) => Promise<any[]>>('updateWorldbookWith');
  if (!update) return false;
  try {
    assertBatchChat(chatId);
    await update(book, (wb: any[]) => {
      const idx = wb.findIndex(e => e?.extra?.thWorldSync?.key === memKey);
      if (idx >= 0) wb[idx] = { ...wb[idx], enabled };
      return wb;
    }, { render: 'debounced' });
    assertBatchChat(chatId);
    const readback = await readbackSyncEntry(book, memKey, entry => (entry?.enabled !== false) === enabled, chatId);
    if (!readback) return false;
    clearEntryCache();
    return true;
  } catch (e) { void e; return false; }
}

// 读取某条已写入条目的正文内容（供「管理已写入条目」就地编辑）。找不到返回 null。
export async function getSyncEntryContent(memKey: string, expectedChatId?: string): Promise<string | null> {
  const chatId = expectedChatId || getTavernChatId();
  if (!chatId) return null;
  try { assertBatchChat(chatId); } catch { return null; }
  const book = await resolvePrimaryWorldbook(false, chatId);
  if (!book) return null;
  const getWb = getFn<(b: string) => Promise<any[]>>('getWorldbook');
  if (!getWb) return null;
  try {
    const entries = await getWb(book) || [];
    assertBatchChat(chatId);
    const hit = entries.find(e => e?.extra?.thWorldSync?.key === memKey);
    return hit ? String(hit.content || '') : null;
  } catch (e) { void e; return null; }
}

// 更新某条已写入条目的正文内容（玩家在「管理已写入条目」里手改后保存）。
export async function updateSyncEntryContent(memKey: string, content: string, expectedChatId?: string): Promise<boolean> {
  const chatId = expectedChatId || getTavernChatId();
  if (!chatId) return false;
  try { assertBatchChat(chatId); } catch { return false; }
  const book = await resolvePrimaryWorldbook(false, chatId);
  if (!book) return false;
  const update = getFn<(b: string, updater: (wb: any[]) => any[], o?: any) => Promise<any[]>>('updateWorldbookWith');
  if (!update) return false;
  try {
    assertBatchChat(chatId);
    await update(book, (wb: any[]) => {
      const idx = wb.findIndex(e => e?.extra?.thWorldSync?.key === memKey);
      if (idx >= 0) wb[idx] = { ...wb[idx], content };
      return wb;
    }, { render: 'debounced' });
    assertBatchChat(chatId);
    const readback = await readbackSyncEntry(book, memKey, entry => String(entry?.content || '') === content, chatId);
    if (!readback) return false;
    clearEntryCache();
    return true;
  } catch (e) { void e; return false; }
}

async function readbackSyncEntry(book: string, memKey: string, predicate: (entry: any) => boolean, expectedChatId?: string): Promise<boolean> {
  const getWb = getFn<(b: string) => Promise<any[]>>('getWorldbook');
  if (!getWb) return false;
  try {
    const entries = await getWb(book) || [];
    if (expectedChatId) assertBatchChat(expectedChatId);
    const hit = entries.find(entry => entry?.extra?.thWorldSync?.key === memKey);
    return !!hit && predicate(hit);
  } catch (e) { void e; return false; }
}

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_wbsync__ = {
    getAppWbConfig, setAppWbConfig, resolvePrimaryWorldbook, syncToWorldbook,
    syncWorldbookBatch, applyWorldbookBatch, undoWorldbookBatch, undoWorldbookManifest,
    runMemorySync, listSyncEntries,
    deleteSyncEntry,
  };
} catch (e) { void e; }

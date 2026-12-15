// 变量变化审核 + 快照系统（数据层）
// 不依赖 status-bar-init.ts 内部函数，通过 configureReview() 注入依赖
// ================================================================
// 关键设计：
// - 事后回滚：审核拒绝/修改 → Mvu.replaceMvuData 显式写回
// - 防递归：replaceMvuData 会再次触发 VARIABLE_UPDATE_ENDED 引起无限循环
//   → 用 withReviewGuard(fn) 包裹写回逻辑，flag=true 时宿主 handler 早返回
// - 依赖注入：Mvu API + currentMessageId 通过 configureReview() 注入
//   （不直接 import Mvu，避免与 status-bar-init.ts 内部循环依赖）

import { set as _set, unset as _unset, isEqual as _isEqual } from 'lodash';

export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'edited';

export interface ReviewItem {
  id: string;
  path: string;
  pathSegs?: string[];
  oldValue: any;
  newValue: any;
  diff: any;
  timestamp: number;
  messageId: number;
  status: ReviewStatus;
  editedValue?: any;
}

export interface SnapshotItem {
  id: string;
  stat_data: any;
  messageId: number;
  timestamp: number;
}

// ============ 内部状态 ============
let reviewQueue: ReviewItem[] = [];
let snapshotQueue: SnapshotItem[] = [];
const listeners: Set<() => void> = new Set();

let __reviewWriteGuard = false;
// 审核基线（深拷贝快照，外部禁止 mutate）。
// 用途：collectStatDataChange() 拿它当 oldData；poll/event handler 拿它做 isEqual 短路防重复。
let __reviewBaseline: Record<string, any> | null = null;

// 唯一版本，key 不带 _v2 后缀。
// 旧 localStorage 中的 _v2 数据用户清空即可（首次构建时如果有，重置为初始空队列，
// 数据量 <100 条审核 + 10 快照，可接受丢失）。
const LS_REVIEW_KEY = '_th_review_queue';
const LS_SNAPSHOT_KEY = '_th_snapshot';
const REVIEW_QUEUE_MAX = 100;
const REVIEW_PERSIST_MAX = 50;
const SNAPSHOT_MAX = 10;

// ============ 依赖注入 ============
let getMvu: () => any = () => null;
let getCurrentMessageId: () => number = () => -1;
let getChatId: () => string = () => '';
let readStatDataHook: (() => Record<string, any> | null) | null = null;
let writeStatDataHook: ((nextStatData: Record<string, any>) => Promise<boolean> | boolean) | null = null;
let onWriteback: () => void = () => {};

function hashChatSlot(chatId: string): string {
  let h = 2166136261;
  for (let i = 0; i < chatId.length; i++) {
    h ^= chatId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'c' + (h >>> 0).toString(36);
}

function scopedReviewKey(base: string): string {
  let cid = '';
  try { cid = String(getChatId?.() || '').trim(); } catch { cid = ''; }
  if (!cid) {
    try {
      const g = (typeof window !== 'undefined' ? window : globalThis) as any;
      for (const r of [g, g?.parent, g?.top].filter(Boolean)) {
        const id = r?.SillyTavern?.getCurrentChatId?.();
        if (typeof id === 'string' && id.trim()) { cid = id.trim(); break; }
      }
    } catch { /* ignore */ }
  }
  return cid ? `${base}::${hashChatSlot(cid)}` : base;
}

export function configureReview(opts: {
  getMvu: () => any;
  getCurrentMessageId: () => number;
  getChatId?: () => string;
  readStatData?: () => Record<string, any> | null;
  writeStatData?: (nextStatData: Record<string, any>) => Promise<boolean> | boolean;
  onWriteback?: () => void;
}): void {
  getMvu = opts.getMvu;
  getCurrentMessageId = opts.getCurrentMessageId;
  if (opts.getChatId) getChatId = opts.getChatId;
  readStatDataHook = opts.readStatData || null;
  writeStatDataHook = opts.writeStatData || null;
  if (opts.onWriteback) onWriteback = opts.onWriteback;
  loadFromStorage();
}

// ============ 持久化（按聊天 ID 隔离，防跨聊污染队列与快照） ============
function loadFromStorage(): void {
  reviewQueue = [];
  snapshotQueue = [];
  try {
    const r = localStorage.getItem(scopedReviewKey(LS_REVIEW_KEY));
    if (r) reviewQueue = JSON.parse(r);
    if (!Array.isArray(reviewQueue)) reviewQueue = [];
  } catch (e) { void e; reviewQueue = []; }
  try {
    const s = localStorage.getItem(scopedReviewKey(LS_SNAPSHOT_KEY));
    if (s) snapshotQueue = JSON.parse(s);
    if (!Array.isArray(snapshotQueue)) snapshotQueue = [];
  } catch (e) { void e; snapshotQueue = []; }
}

function saveReviewToStorage(): void {
  try {
    const persisted = reviewQueue.slice(-REVIEW_PERSIST_MAX);
    localStorage.setItem(scopedReviewKey(LS_REVIEW_KEY), JSON.stringify(persisted));
  } catch (e) { void e; }
}

function saveSnapshotToStorage(): void {
  try {
    localStorage.setItem(scopedReviewKey(LS_SNAPSHOT_KEY), JSON.stringify(snapshotQueue));
  } catch (e) { void e; }
}

// ============ 监听器订阅 ============
export function subscribeReview(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function notify(): void {
  // 必须先拷贝快照再遍历：若监听器内部取消并重新订阅，直接 Set.forEach 会把新回调继续纳入本轮迭代导致同步死循环卡死页面
  for (const fn of Array.from(listeners)) {
    try { fn(); } catch (e) { void e; }
  }
}

// ============ 防递归 ============
export function withReviewGuard<T>(fn: () => T | Promise<T>): T | Promise<T> {
  if (__reviewWriteGuard) {
    return fn();
  }
  __reviewWriteGuard = true;
  try {
    const result = fn();
    if (result && typeof (result as any).then === 'function') {
      return (result as Promise<T>).finally(() => { __reviewWriteGuard = false; });
    }
    __reviewWriteGuard = false;
    return result;
  } catch (e) {
    __reviewWriteGuard = false;
    throw e;
  }
}

export function isReviewWriting(): boolean {
  return __reviewWriteGuard;
}

// ============ 审核基线（深拷贝快照） ============
// 写入基线：用于下次 diff 的 oldData，以及防 poll/event 重复采集。
// 必须是深拷贝快照：本地编辑会原地 mutate currentData，引用基线会被污染。
export function setReviewBaseline(data: Record<string, any> | null | undefined): void {
  if (data == null) { __reviewBaseline = null; return; }
  try { __reviewBaseline = JSON.parse(JSON.stringify(data)); }
  catch (e) { void e; try { __reviewBaseline = _.cloneDeep(data); } catch (e2) { void e2; __reviewBaseline = data as any; } }
}

export function getReviewBaseline(): Record<string, any> | null {
  return __reviewBaseline;
}

if (typeof window !== 'undefined') {
  (window as any).__isReviewWriting = () => __reviewWriteGuard;
}

// ============ 队列操作 ============
export function addReviewItems(items: ReviewItem[]): void {
  if (!items.length) return;
  reviewQueue.push(...items);
  if (reviewQueue.length > REVIEW_QUEUE_MAX) {
    reviewQueue = reviewQueue.slice(-REVIEW_QUEUE_MAX);
  }
  saveReviewToStorage();
  notify();
}

export function removeItemFromQueue(id: string): void {
  const before = reviewQueue.length;
  reviewQueue = reviewQueue.filter(i => i.id !== id);
  if (reviewQueue.length !== before) {
    saveReviewToStorage();
    notify();
  }
}

export function getReviewQueue(): ReviewItem[] {
  return reviewQueue.slice();
}

export function getPendingItems(): ReviewItem[] {
  return reviewQueue.filter(i => i.status === 'pending');
}

export function getPendingCount(): number {
  return getPendingItems().length;
}

// ============ 批量操作 ============
export function approveAllPending(beforeMessageId?: number): void {
  const pending = getPendingItems().filter(i => beforeMessageId == null || (typeof i.messageId === 'number' && i.messageId < beforeMessageId));
  if (!pending.length) return;
  const ids = new Set(pending.map(i => i.id));
  pending.forEach(i => { i.status = 'approved'; });
  reviewQueue = reviewQueue.filter(i => !ids.has(i.id));
  saveReviewToStorage();
  notify();
}

// 驳回新增叶子后向上修剪空的子对象（如 NPC.角色.当前状态.某状态={}），但不删除顶层/固定集合容器
const PROTECTED_CONTAINERS = new Set(['主角', 'NPC', '世界', '当前状态', '物品', '技能', '衣物', '属性', '关系']);
function unsetAndPrune(statData: Record<string, any>, target: string | string[]): void {
  _unset(statData, target);
  if (!Array.isArray(target) || target.length < 2) return;
  for (let len = target.length - 1; len >= 2; len--) {
    const parentSegs = target.slice(0, len);
    const parentKey = parentSegs[parentSegs.length - 1];
    if (PROTECTED_CONTAINERS.has(parentKey)) break;
    let cur: any = statData;
    for (const seg of parentSegs) {
      if (!cur || typeof cur !== 'object') { cur = null; break; }
      cur = cur[seg];
    }
    if (cur && typeof cur === 'object' && !Array.isArray(cur) && Object.keys(cur).length === 0) {
      _unset(statData, parentSegs);
    } else {
      break;
    }
  }
}

async function mutateStatData(mutator: (statData: Record<string, any>) => void): Promise<boolean> {
  const mvu = getMvu();
  const msgId = getCurrentMessageId();
  const chatBefore = getChatId();
  if (readStatDataHook && writeStatDataHook) {
    try {
      const cur = readStatDataHook();
      if (cur && typeof cur === 'object') {
        const next = JSON.parse(JSON.stringify(cur));
        mutator(next);
        if (getChatId() !== chatBefore) return false;
        const ok = await writeStatDataHook(next);
        if (ok !== false) {
          setReviewBaseline(next);
          onWriteback();
          return true;
        }
      }
    } catch (e) {
      console.warn('[review] scoped stat_data writeback failed', e);
    }
  }
  if (!mvu?.getMvuData || !mvu?.replaceMvuData || msgId < 0) return false;
  try {
    if (getChatId() !== chatBefore) return false;
    const currentData = mvu.getMvuData({ type: 'message', message_id: msgId });
    if (!currentData || typeof currentData !== 'object') return false;
    if (!currentData.stat_data || typeof currentData.stat_data !== 'object') currentData.stat_data = {};
    mutator(currentData.stat_data);
    await mvu.replaceMvuData(currentData, { type: 'message', message_id: msgId });
    setReviewBaseline(currentData.stat_data);
    onWriteback();
    return true;
  } catch (e) {
    console.warn('[review] MVU writeback failed', e);
    return false;
  }
}

export async function rejectAllPending(): Promise<void> {
  const pending = getPendingItems();
  if (!pending.length) return;
  const ids = new Set(pending.map(i => i.id));
  const ok = await withReviewGuard(() => mutateStatData((statData) => {
    [...pending].reverse().forEach(i => {
      const target = i.pathSegs?.length ? i.pathSegs : i.path;
      if (i.oldValue === undefined) unsetAndPrune(statData, target);
      else _set(statData, target, i.oldValue);
    });
  }));
  if (!ok) {
    try { (window as any).toastr?.error?.('变量写回失败，已保留待审核项（请检查当前聊天变量作用域）'); } catch { /* ignore */ }
    return;
  }
  pending.forEach(i => { i.status = 'rejected'; });
  reviewQueue = reviewQueue.filter(i => !ids.has(i.id));
  saveReviewToStorage();
  notify();
}

// ============ 单条操作 ============
export async function applyReviewItem(
  id: string,
  action: 'approve' | 'reject' | 'edit',
  editedValue?: any
): Promise<void> {
  const item = reviewQueue.find(i => i.id === id);
  if (!item) return;
  if (action === 'approve') {
    item.status = 'approved';
    removeItemFromQueue(id);
    return;
  }
  const ok = await withReviewGuard(() => mutateStatData((statData) => {
    const newValue = action === 'reject' ? item.oldValue : editedValue;
    const target = item.pathSegs?.length ? item.pathSegs : item.path;
    if (action === 'reject' && newValue === undefined) unsetAndPrune(statData, target);
    else _set(statData, target, newValue);
  }));
  if (!ok) {
    try { (window as any).toastr?.error?.('变量写回失败，未变更当前条目'); } catch { /* ignore */ }
    return;
  }
  item.status = action === 'reject' ? 'rejected' : 'edited';
  if (action === 'edit') item.editedValue = editedValue;
  removeItemFromQueue(id);
}

// ============ 快照 ============
export function addSnapshot(statData: any, messageId: number, timestamp: number): void {
  const snapshot: SnapshotItem = {
    id: `s_${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
    stat_data: JSON.parse(JSON.stringify(statData)),
    messageId,
    timestamp,
  };
  snapshotQueue.push(snapshot);
  if (snapshotQueue.length > SNAPSHOT_MAX) {
    snapshotQueue = snapshotQueue.slice(-SNAPSHOT_MAX);
  }
  saveSnapshotToStorage();
  notify();
}

export function getSnapshots(): SnapshotItem[] {
  return snapshotQueue.slice();
}

export function deleteSnapshot(id: string): void {
  const before = snapshotQueue.length;
  snapshotQueue = snapshotQueue.filter(s => s.id !== id);
  if (snapshotQueue.length !== before) {
    saveSnapshotToStorage();
    notify();
  }
}

export async function restoreSnapshot(id: string): Promise<void> {
  const snap = snapshotQueue.find(s => s.id === id);
  if (!snap) return;
  const msgId = getCurrentMessageId();
  const ok = await withReviewGuard(async () => {
    // 覆盖前自动保留一份当前状态保护快照，防止误操作回滚丢失最新数据（与 addSnapshot 同序：最新在队尾）
    let curStat: any = null;
    try { curStat = readStatDataHook ? readStatDataHook() : getMvu()?.getMvuData?.({ type: 'message', message_id: msgId })?.stat_data; } catch { curStat = null; }
    if (curStat && typeof curStat === 'object') {
      snapshotQueue.push({
        id: 'snap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        messageId: msgId,
        timestamp: Date.now(),
        stat_data: JSON.parse(JSON.stringify(curStat)),
      });
      if (snapshotQueue.length > SNAPSHOT_MAX) snapshotQueue = snapshotQueue.slice(-SNAPSHOT_MAX);
      saveSnapshotToStorage();
    }
    const targetData = JSON.parse(JSON.stringify(snap.stat_data));
    return mutateStatData((statData) => {
      for (const k of Object.keys(statData)) delete statData[k];
      Object.assign(statData, targetData);
    });
  });
  if (!ok) {
    try { (window as any).toastr?.error?.('快照恢复失败，未能写回当前聊天变量'); } catch { /* ignore */ }
  }
  notify();
}

// ============ 清空 ============
export function clearAll(): void {
  reviewQueue = [];
  snapshotQueue = [];
  saveReviewToStorage();
  saveSnapshotToStorage();
  notify();
}

// ============ 工具：diff statData ============
export function diffStatData(newData: any, oldData: any, messageId: number): ReviewItem[] {
  const items: ReviewItem[] = [];
  const timestamp = Date.now();
  walk(newData, oldData, [], items, timestamp, messageId);
  return items;
}

// ============ 统一审核变更采集 ============
// 用 setReviewBaseline() 写入的深拷贝快照作 oldData，与 newData 比对后入队。
// 然后视情况追加异步快照，最后把基线同步到 newData —— 后续 poll/event
// 因为基线已等于 newData 会自动 isEqual 短路，不再重复生成条目。
//
// 调用方：
//   - 本地编辑保存（applyEdit / commitAdd / 丢弃物品 / 在场切换）后，
//     在 saveData(currentData) 之后立刻调用一次。
//   - poll tick / event handler（保留为兜底）直接调用同一 helper，
//     不会因为基线已同步而重复。
//
// opts.snapshot: 是否异步追加快照（默认 true 与既有行为一致；批量编辑可传 false 抑制刷屏）。
// opts.label:    调试用来源标签（不影响逻辑，可选）。
export interface CollectOptions {
  snapshot?: boolean;
  label?: string;
}
export function collectStatDataChange(newData: any, opts: CollectOptions = {}): number {
  const oldData = __reviewBaseline;
  if (newData == null) { setReviewBaseline(null); return 0; }
  const snapshot = opts.snapshot !== false;
  const label = opts.label;
  let msgId = -1;
  try { msgId = getCurrentMessageId(); } catch (e) { void e; }
  let count = 0;
  try {
    if (oldData && !_isEqual(newData, oldData)) {
      const items = diffStatData(newData, oldData, msgId);
      if (items.length) {
        addReviewItems(items);
        count = items.length;
        if (label) { try { console.debug('[review] collect', label, items.length, 'items'); } catch (e) { void e; } }
      }
    }
  } catch (e) { void e; }
  if (snapshot && count > 0) {
    try {
      const snapMsgId = msgId;
      const snapChatId = getChatId();
      const frozen = JSON.parse(JSON.stringify(newData));
      setTimeout(() => {
        try {
          if (getChatId() !== snapChatId) return;
          addSnapshot(frozen, snapMsgId, Date.now());
        } catch (e) { void e; }
      }, 0);
    } catch (e) { void e; }
  }
  setReviewBaseline(newData);
  return count;
}

// 铁律：只记录「叶子」变更，绝不把整个对象/数组容器当成一条变更。
//   变量为 {A:A1, B:B1}，A1→A2 时应只出 `A: A1→A2` 一条，
//   不能冒出 `{A:A1,B:B1}→{A:A2,B:B1}` 这条整体结构 diff。
//   注意：不能要求「两侧都是 plain object」才下钻——一侧因表示差异（如 MVU 元组
//   [值,描述] 数组 vs 本地 plain 值、类型突变）不被识别为 plain object 时会把整块容器落一条。
//   故：只要有一侧是「容器」(对象或数组) 就按键/索引继续下钻，仅当两侧都是基元时才落一条叶子变更。
function isContainer(v: any): boolean {
  return v !== null && typeof v === 'object' && !(v instanceof Date);
}
function walk(newObj: any, oldObj: any, segs: string[], out: ReviewItem[], ts: number, msgId: number): void {
  if (_isEqual(newObj, oldObj)) return;
  const newIsC = isContainer(newObj);
  const oldIsC = isContainer(oldObj);
  // 任一侧是容器 → 合并两侧的键/索引逐个下钻（缺失侧取 undefined），永不整块记录。
  if (newIsC || oldIsC) {
    const keys = new Set<string>([
      ...(newIsC ? Object.keys(newObj) : []),
      ...(oldIsC ? Object.keys(oldObj) : []),
    ]);
    // 空容器（如 {} / []）无键可下钻：视作无意义变更，跳过（不落整块 diff）。
    keys.forEach(k => {
      const nv = newIsC && Object.prototype.hasOwnProperty.call(newObj, k) ? newObj[k] : undefined;
      const ov = oldIsC && Object.prototype.hasOwnProperty.call(oldObj, k) ? oldObj[k] : undefined;
      walk(nv, ov, [...segs, k], out, ts, msgId);
    });
    return;
  }
  // 两侧都是基元 → 记录叶子变更（同时保存 pathSegs 数组，防止键名含 "." / "[" 回滚写错路径）。
  const id = `r_${ts}_${Math.random().toString(36).slice(2, 10)}`;
  const diff = (typeof newObj === 'number' && typeof oldObj === 'number') ? newObj - oldObj : undefined;
  out.push({
    id,
    path: segs.join('.'),
    pathSegs: segs.slice(),
    oldValue: oldObj,
    newValue: newObj,
    diff,
    timestamp: ts,
    messageId: msgId,
    status: 'pending',
  });
}

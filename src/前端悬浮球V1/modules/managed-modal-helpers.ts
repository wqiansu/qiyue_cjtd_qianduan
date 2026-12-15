// managed-modal-helpers.ts — 从 managed-modal.ts 拆出的世界书识别、排序、折叠与双向关联纯辅助模块
import { qsa } from '../lib/dom-utils';
import { type ManagedKind, MANAGED_CFG, LINKS_KIND_FIELDS } from '../lib/config';
import {
  type ManagedItemV2,
  type ManagedEntryState,
  type InspectorEntry,
  managedEntryStates,
  getManagedItems,
  addManagedItem,
  loadTags,
  loadBucketCollapsed,
  saveBucketCollapsed,
} from '../lib/managed-store';
import {
  safeGetCharWorldbookNames,
  safeGetWorldbook,
  safeUpdateWorldbookWith,
  getTavernChatId,
} from '../lib/tavern-api';
import { appendToInputDraft } from '../lib/world/input-draft-inject';
import {
  getCurrentlyCollapsed,
} from '../lib/status-bar-bridge';

// ==================== 工具 ====================
export function getCharWorldbookList(): string[] {
  const books=safeGetCharWorldbookNames('current');
  return [books.primary,...books.additional].filter((name): name is string=>!!name);
}

export function parseManagedEntryName(entryName:string): {kind:ManagedKind|null; name:string} {
  for(const kind of Object.keys(MANAGED_CFG) as ManagedKind[]){
    const cfg=MANAGED_CFG[kind];
    if(cfg.bindsWorldbook && cfg.prefix && entryName.startsWith(cfg.prefix)) return {kind,name:entryName.slice(cfg.prefix.length).trim()};
  }
  return {kind:null,name:entryName};
}

export function strategyLabel(type:string): string {
  if(type==='constant') return '蓝灯';
  if(type==='selective') return '绿灯';
  if(type==='vectorized') return '向量';
  return type||'未知';
}
export function positionLabel(type:string): string {
  const map:Record<string,string>={
    before_character_definition:'角色定义前', after_character_definition:'角色定义后',
    before_example_messages:'示例消息前', after_example_messages:'示例消息后',
    before_author_note:'作者注释前', after_author_note:'作者注释后',
    at_depth:'指定深度', outlet:'出口',
  };
  return map[type]||type||'未知';
}
export function keysToText(keys:any[]): string { return (keys||[]).map(k=>String(k)).join('\n'); }
export function textToKeys(text:string): string[] { return text.split(/\r?\n|,/).map(s=>s.trim()).filter(Boolean); }
export function nullableNumberFromInput(value:string): number|null { const t=value.trim(); if(!t) return null; const n=Number(t); return isNaN(n)?null:n; }
export function numberFromInput(value:string, fallback:number): number { const n=Number(value); return isNaN(n)?fallback:n; }
export function boolFromSelect(value:string): boolean { return value==='true'; }

// ==================== 识别器 / 刷新 / 开关世界书条目 ====================
export async function loadInspectorEntries(): Promise<InspectorEntry[]> {
  const books=getCharWorldbookList();
  const result:InspectorEntry[]=[];
  for(const book of books){
    const entries=await safeGetWorldbook(book);
    for(const entry of entries){
      const managed=parseManagedEntryName(entry.name);
      result.push({worldbookName:book,entry,managedKind:managed.kind,managedName:managed.name});
    }
  }
  return result;
}

export async function updateInspectorEntry(worldbookName:string, uid:number, updater:(entry:WorldbookEntry)=>WorldbookEntry) {
  await safeUpdateWorldbookWith(worldbookName, entries=>entries.map(entry=>entry.uid===uid?updater(entry):entry), {render:'debounced'});
}

function inspectorSortRank(entry:WorldbookEntry): number {
  if(!entry.enabled) return 2;
  return entry.strategy?.type==='selective'?1:0;
}
export function sortInspectorEntries(entries:InspectorEntry[]): InspectorEntry[] {
  return [...entries].sort((a,b)=>{
    const ra=inspectorSortRank(a.entry);
    const rb=inspectorSortRank(b.entry);
    if(ra!==rb) return ra-rb;
    const oa=a.entry.position?.order??0;
    const ob=b.entry.position?.order??0;
    if(oa!==ob) return ob-oa;
    return b.entry.name.localeCompare(a.entry.name,'zh-Hans-CN');
  });
}

export async function refreshManagedStatesAfterWorldbookEdit() {
  await safeRefreshManagedEntryStates('location');
  await safeRefreshManagedEntryStates('event');
  await safeRefreshManagedEntryStates('dlc');
}

async function refreshManagedEntryStates(kind:ManagedKind): Promise<Record<string,ManagedEntryState>> {
  const cfg=MANAGED_CFG[kind];
  const names=Object.keys(getManagedItems(kind));
  const states: Record<string,ManagedEntryState> = {};
  for(const name of names) states[name]={bound:false,enabled:false,count:0,enabledCount:0,worldbookNames:[]};
  const books=getCharWorldbookList();
  for(const book of books){
    const entries=await safeGetWorldbook(book);
    for(const entry of entries){
      if(!entry.name.startsWith(cfg.prefix)) continue;
      const itemName=entry.name.slice(cfg.prefix.length).trim();
      if(!(itemName in states)) continue;
      const state=states[itemName];
      state.bound=true;
      state.count++;
      if(entry.enabled){ state.enabled=true; state.enabledCount++; }
      if(!state.worldbookNames.includes(book)) state.worldbookNames.push(book);
    }
  }
  managedEntryStates[kind]=states;
  return states;
}

export async function safeRefreshManagedEntryStates(kind:ManagedKind) {
  try {
    await refreshManagedEntryStates(kind);
  } catch(e) {
    managedEntryStates[kind]={};
    console.warn(`[此间天地] ${MANAGED_CFG[kind].label}世界书绑定状态刷新失败`,e);
    toastr?.warning?.(`${MANAGED_CFG[kind].label}绑定状态刷新失败，请确认当前角色卡已绑定世界书`);
  }
}

export async function toggleManagedWorldbookEntry(kind:ManagedKind, name:string, desc:string): Promise<boolean|null> {
  const cfg=MANAGED_CFG[kind];
  const targetName=cfg.prefix+name;
  const books=getCharWorldbookList();
  if(!books.length){ toastr?.warning?.('当前角色卡没有绑定世界书'); return null; }
  const currentState=managedEntryStates[kind][name];
  const nextEnabled=!currentState?.enabled;
  let touched=0;
  for(const book of books){
    await safeUpdateWorldbookWith(book, entries=>entries.map(entry=>{
      const matched=entry.name.startsWith(cfg.prefix)&&entry.name.slice(cfg.prefix.length).trim()===name;
      if(!matched) return entry;
      touched++;
      return {...entry, enabled:nextEnabled};
    }), {render:'debounced'});
  }
  if(!touched){
    toastr?.warning?.(`未找到世界书条目：${targetName}`);
    await safeRefreshManagedEntryStates(kind);
    return null;
  }
  await safeRefreshManagedEntryStates(kind);
  toastr?.success?.(`${nextEnabled?'已开启':'已关闭'}${cfg.label}：${name}`);
  if(nextEnabled){
    const text=kind==='location'
      ? `<前往${name}，该地点简介：${desc}>`
      : kind==='dlc'
        ? `<已开启DLC：${name}，${desc}>`
        : `<已开启事件：${name}，${desc}>`;
    const res = appendToInputDraft({ body: text, expectedChatId: getTavernChatId() });
    if (!res.ok) toastr?.warning?.(res.message || '写入输入框失败');
  }
  return nextEnabled;
}

// 批量用：把条目开关设为确定值（非翻转），不注入输入框。
export async function setManagedWorldbookEntryEnabled(kind:ManagedKind, name:string, enabled:boolean): Promise<boolean|null> {
  const cfg=MANAGED_CFG[kind];
  const books=getCharWorldbookList();
  if(!books.length){ toastr?.warning?.('当前角色卡没有绑定世界书'); return null; }
  let touched=0;
  for(const book of books){
    await safeUpdateWorldbookWith(book, entries=>entries.map(entry=>{
      const matched=entry.name.startsWith(cfg.prefix)&&entry.name.slice(cfg.prefix.length).trim()===name;
      if(!matched) return entry;
      touched++;
      return entry.enabled===enabled ? entry : {...entry, enabled};
    }), {render:'debounced'});
  }
  if(!touched){
    toastr?.warning?.(`未找到世界书条目：${cfg.prefix}${name}`);
    await safeRefreshManagedEntryStates(kind);
    return null;
  }
  await safeRefreshManagedEntryStates(kind);
  return enabled;
}

export async function disableAllManagedWorldbookEntries(kind:ManagedKind): Promise<number|null> {
  const cfg=MANAGED_CFG[kind];
  const books=getCharWorldbookList();
  if(!books.length){ toastr?.warning?.('当前角色卡没有绑定世界书'); return null; }
  let touched=0;
  let changed=0;
  try {
    for(const book of books){
      await safeUpdateWorldbookWith(book, entries=>entries.map(entry=>{
        if(!entry.name.startsWith(cfg.prefix)) return entry;
        touched++;
        if(entry.enabled) changed++;
        return {...entry, enabled:false};
      }), {render:'debounced'});
    }
    await safeRefreshManagedEntryStates(kind);
    if(!touched){ toastr?.info?.(`没有找到${cfg.label}世界书条目`); return 0; }
    if(!changed){ toastr?.info?.(`所有${cfg.label}条目已经处于关闭状态`); return 0; }
    toastr?.success?.(`已关闭 ${changed} 个${cfg.label}世界书条目`);
    return changed;
  } catch(e) {
    console.warn(`[此间天地] 批量关闭${cfg.label}世界书条目失败`,e);
    toastr?.error?.(`批量关闭${cfg.label}失败`);
    return null;
  }
}

// ==================== 排序 + 最近 ====================
const SORT_PREFS_KEY = '_th_managed_sort_prefs_v1';
export type SortMode = 'az' | 'za' | 'recent' | 'tag';
const currentSortMode: Record<ManagedKind, SortMode> = {} as any;
// mgSearchTimer kept local in managed-modal.ts

export function loadSortMode(kind: ManagedKind): SortMode {
  if (currentSortMode[kind]) return currentSortMode[kind];
  try {
    const raw = localStorage.getItem(SORT_PREFS_KEY);
    if (raw) {
      const all = JSON.parse(raw) as Record<ManagedKind, SortMode>;
      currentSortMode[kind] = all[kind] || 'az';
    }
  } catch { /* ignore */ }
  return currentSortMode[kind] || 'az';
}
export function saveSortMode(kind: ManagedKind, mode: SortMode) {
  currentSortMode[kind] = mode;
  try {
    const raw = localStorage.getItem(SORT_PREFS_KEY);
    const all: Record<ManagedKind, SortMode> = raw ? JSON.parse(raw) : {} as any;
    all[kind] = mode;
    localStorage.setItem(SORT_PREFS_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}
function sortBucketEntries(kind: ManagedKind, entries: [string, ManagedItemV2][]): [string, ManagedItemV2][] {
  const mode = loadSortMode(kind);
  // 收藏优先（桶内置顶）
  const fav = entries.filter(([, i]) => i.favorite);
  const nonFav = entries.filter(([, i]) => !i.favorite);
  // 组内排序：有 order 的按 order，无 order 的按 mode
  const sortFn = (a: [string, ManagedItemV2], b: [string, ManagedItemV2]): number => {
    const aHasOrder = a[1].order != null;
    const bHasOrder = b[1].order != null;
    if (aHasOrder && bHasOrder) return (a[1].order || 0) - (b[1].order || 0);
    if (aHasOrder) return -1; // 有 order 的排前面
    if (bHasOrder) return 1;
    // 无 order，按 mode
    if (mode === 'az') return a[0].localeCompare(b[0], 'zh');
    if (mode === 'za') return b[0].localeCompare(a[0], 'zh');
    if (mode === 'recent') return (b[1].lastEdited || 0) - (a[1].lastEdited || 0);
    return a[0].localeCompare(b[0], 'zh'); // 'tag' 模式按名字兜底
  };
  return [...fav.sort(sortFn), ...nonFav.sort(sortFn)];
}

// ==================== 桶折叠/展开辅助函数 ====================
export function bindCollapseToggleEvents(kind: ManagedKind, _idPrefix: string) {
  qsa('[data-collapse-toggle]').forEach(header => {
    header.addEventListener('click', () => {
      const tagName = header.getAttribute('data-collapse-toggle') || '';
      const isCollapsed = !getCurrentlyCollapsed()[tagName];
      // 更新本地状态
      getCurrentlyCollapsed()[tagName] = isCollapsed;
      // 持久化到 localStorage
      const collapsed = loadBucketCollapsed();
      if (!collapsed[kind]) collapsed[kind] = {};
      if (isCollapsed) collapsed[kind][tagName] = true;
      else delete collapsed[kind][tagName];
      saveBucketCollapsed(collapsed);
      // 更新视觉状态
      updateBucketVisual(tagName);
    });
  });
}

export function setAllBucketsCollapsed(kind: ManagedKind, value: boolean) {
  const allTags = loadTags();
  const kindTags = allTags[kind] || {};
  const collapsed = loadBucketCollapsed();
  if (!collapsed[kind]) collapsed[kind] = {};

  for (const tagName of Object.keys(kindTags)) {
    if (value) collapsed[kind][tagName] = true;
    else delete collapsed[kind][tagName];
    getCurrentlyCollapsed()[tagName] = value;
  }
  // 未分类桶
  if (value) collapsed[kind][''] = true;
  else delete collapsed[kind][''];
  getCurrentlyCollapsed()[''] = value;

  saveBucketCollapsed(collapsed);
}

function updateBucketVisual(tagName: string) {
  let group: HTMLElement | null = null;
  for (const el of Array.from(qsa<HTMLElement>('[data-bucket-tag]'))) {
    if (el.getAttribute('data-bucket-tag') === tagName) { group = el; break; }
  }
  if (!group) return;
  const header = group.querySelector('.th-tag-group-header') as HTMLElement | null;
  const isCollapsed = !!getCurrentlyCollapsed()[tagName];
  if (header) header.dataset.collapsed = String(isCollapsed);
}

export function updateAllBucketVisuals() {
  for (const tagName of Object.keys(getCurrentlyCollapsed())) {
    updateBucketVisual(tagName);
  }
}

// 从 desc（可能是 JSON 结构化字符串）中提取显示用文本
export function getDisplayDesc(desc: string): string {
  try {
    const parsed = JSON.parse(desc);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed['简介'] || parsed['效果'] || parsed['外观详情'] || desc;
    }
  } catch { /* not JSON */ }
  return desc;
}


// ==================== 双向关联同步 helper ====================
// kind = 当前正在编辑的卡片 kind；name = 该卡片名；newLinks = 编辑后选中的关联；oldLinks = 编辑前旧关联。
// - 新增关联：给目标卡片补反向（A→B 新增则 B→A 补）
// - 移除关联：给目标卡片移除反向
// - 保留关联：补全历史单向缺失（A→B 在但 B→A 缺则补写）
export function syncBidirLink(kind: ManagedKind, name: string, newLinks: { locations?: string[]; events?: string[]; dlcs?: string[] }, oldLinks?: { locations?: string[]; events?: string[]; dlcs?: string[] }): void {
  const selfField = LINKS_KIND_FIELDS[kind as 'location' | 'event' | 'dlc']; // location→locations, event→events, dlc→dlcs
  const old = oldLinks || {};
  for (const field of ['locations', 'events', 'dlcs'] as const) {
    const targetKind = field === 'locations' ? 'location' : field === 'events' ? 'event' : 'dlc';
    const oldArr = old[field] || [];
    const newArr = newLinks[field] || [];
    // 处理新增的关联
    for (const targetName of newArr) {
      if (!oldArr.includes(targetName)) {
        const targetItems = getManagedItems(targetKind);
        if (targetItems[targetName]) {
          const targetLinks = targetItems[targetName].links || {};
          const targetFieldArr = targetLinks[selfField] || [];
          if (!targetFieldArr.includes(name)) {
            targetFieldArr.push(name);
            addManagedItem(targetKind, targetName, { ...targetItems[targetName], links: { ...targetLinks, [selfField]: targetFieldArr } });
          }
        }
      }
    }
    // 处理移除 / 保留的关联
    for (const targetName of oldArr) {
      if (!newArr.includes(targetName)) {
        // 移除关联：给目标移除反向
        const targetItems = getManagedItems(targetKind);
        if (targetItems[targetName]) {
          const targetLinks = targetItems[targetName].links || {};
          const targetFieldArr = targetLinks[selfField] || [];
          const idx = targetFieldArr.indexOf(name);
          if (idx >= 0) {
            targetFieldArr.splice(idx, 1);
            addManagedItem(targetKind, targetName, { ...targetItems[targetName], links: { ...targetLinks, [selfField]: targetFieldArr } });
          }
        }
      } else {
        // 保留的关联：补全反向（修复历史单向数据 —— A→B 存在但 B→A 缺失时补写）
        const targetItems = getManagedItems(targetKind);
        if (targetItems[targetName]) {
          const targetLinks = targetItems[targetName].links || {};
          const targetFieldArr = targetLinks[selfField] || [];
          if (!targetFieldArr.includes(name)) {
            targetFieldArr.push(name);
            addManagedItem(targetKind, targetName, { ...targetItems[targetName], links: { ...targetLinks, [selfField]: targetFieldArr } });
          }
        }
      }
    }
  }
}

export { inspectorSortRank, sortBucketEntries, updateBucketVisual };

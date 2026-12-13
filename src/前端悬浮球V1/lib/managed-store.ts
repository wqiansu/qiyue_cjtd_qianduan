// managed / tag / stash-kind 数据层 + 类型。
// 可变全局引用安全：managedEntryStates / currentManagedItems 是“对象引用型”可变全局，
// 全文只做属性读写，从未整体重新赋值。禁止消费者整体赋值（= {...}），那会断开引用。
import { type ManagedKind, MANAGED_CFG, LINKS_KIND_FIELDS, LINKS_GRAPH_FORMAT } from './config';

export type ManagedItemV2 = { desc: string; tags: string[]; order?: number; inject?: string; favorite?: boolean; lastEdited?: number; locked?: boolean; links?: { locations?: string[]; events?: string[]; dlcs?: string[] } };
export type ManagedEntryState = { bound: boolean; enabled: boolean; count: number; enabledCount: number; worldbookNames: string[] };
export type InspectorEntry = { worldbookName:string; entry:WorldbookEntry; managedKind:ManagedKind|null; managedName:string };

export const managedEntryStates: Record<ManagedKind,Record<string,ManagedEntryState>> = { location:{}, event:{}, dlc:{}, 'stash-item':{}, 'stash-skill':{}, 'stash-status':{}, 'stash-clothing':{}, 'stash-uncategorized':{} };
export const currentManagedItems: Record<ManagedKind,Record<string,ManagedItemV2>> = { location:{}, event:{}, dlc:{}, 'stash-item':{}, 'stash-skill':{}, 'stash-status':{}, 'stash-clothing':{}, 'stash-uncategorized':{} };

// ManagedItemV2 迁移工具：旧 string 格式 → v2 对象格式
export function migrateManagedItem(v: string | ManagedItemV2): ManagedItemV2 {
  if (typeof v === 'string') return { desc: v, tags: [], inject: undefined, favorite: false, lastEdited: 0 };
  return { desc: v.desc, tags: v.tags ?? [], order: v.order, inject: v.inject, favorite: !!v.favorite, lastEdited: v.lastEdited ?? 0, locked: !!v.locked, links: v.links };
}

const _managedRawCache = new Map<string, { raw: string; parsed: Record<string, ManagedItemV2> }>();
function cloneManagedMap(src: Record<string, ManagedItemV2>): Record<string, ManagedItemV2> {
  const out: Record<string, ManagedItemV2> = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = { ...v, tags: v.tags ? [...v.tags] : [], links: v.links ? {
      ...(v.links.locations ? { locations: [...v.links.locations] } : {}),
      ...(v.links.events ? { events: [...v.links.events] } : {}),
      ...(v.links.dlcs ? { dlcs: [...v.links.dlcs] } : {}),
    } : undefined };
  }
  return out;
}

export function loadManagedItems(key:string): Record<string,ManagedItemV2> {
  const result: Record<string,ManagedItemV2> = {};
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const cached = _managedRawCache.get(key);
      if (cached && cached.raw === raw) return cloneManagedMap(cached.parsed);
      const overrides = JSON.parse(raw) as Record<string,any>;
      if (overrides.added && typeof overrides.added === 'object') {
        // 惰性迁移：旧 string 格式 → v2 对象格式
        for (const [name, v] of Object.entries(overrides.added)) {
          result[name] = migrateManagedItem(v as string | ManagedItemV2);
        }
      }
      _managedRawCache.set(key, { raw, parsed: cloneManagedMap(result) });
    } else {
      _managedRawCache.delete(key);
    }
  } catch(e) { void e; }
  return result;
}
export function saveManagedOverrides(kind:ManagedKind) {
  const current = currentManagedItems[kind];
  const storageKey = kind.startsWith('stash-custom-') ? getStashKindStorageKey(kind.replace('stash-custom-', '')) : MANAGED_CFG[kind].storageKey;
  try {
    const raw = JSON.stringify({ added: current, deleted: [] });
    localStorage.setItem(storageKey, raw);
    _managedRawCache.set(storageKey, { raw, parsed: cloneManagedMap(current || {}) });
  } catch(e) { void e; }
}
export function getManagedItems(kind:ManagedKind): Record<string,ManagedItemV2> {
  const storageKey = kind.startsWith('stash-custom-') ? getStashKindStorageKey(kind.replace('stash-custom-', '')) : MANAGED_CFG[kind].storageKey;
  return loadManagedItems(storageKey);
}
export function ensureManagedKindInitialized(kind: ManagedKind) {
  if (!currentManagedItems[kind]) {
    currentManagedItems[kind] = {};
  }
}
export function setCurrentManagedItems(kind:ManagedKind, items:Record<string,ManagedItemV2>) {
  ensureManagedKindInitialized(kind);
  currentManagedItems[kind] = items;
}
export function resetManagedMemoryCache(kind?: ManagedKind) {
  if (kind) {
    currentManagedItems[kind] = {};
    const storageKey = kind.startsWith('stash-custom-') ? getStashKindStorageKey(kind.replace('stash-custom-', '')) : MANAGED_CFG[kind]?.storageKey;
    if (storageKey) _managedRawCache.delete(storageKey);
    return;
  }
  _managedRawCache.clear();
  for (const k of Object.keys(currentManagedItems) as ManagedKind[]) {
    currentManagedItems[k] = {};
  }
}
// 防数据丢失（关联双向同步等跨 kind 写入场景）：saveManagedOverrides 会把整份
// currentManagedItems[kind] 落盘覆盖 localStorage。若该 kind 的内存集从未被加载
// （例如只打开了 location 编辑 modal，却因双向关联去写 event），currentManagedItems
// ['event'] 还停留在初始 {}，单条写入后整库被残缺内存覆盖 → 其余卡片全被删。
// 这里在改单条前，先用持久化全集兜底，确保落盘的是「全集 + 本次改动」而非残缺内存。
function reconcileFromPersisted(kind:ManagedKind) {
  ensureManagedKindInitialized(kind);
  const persisted = getManagedItems(kind);
  currentManagedItems[kind] = { ...persisted, ...currentManagedItems[kind] };
}
export function addManagedItem(kind:ManagedKind, name:string, item:ManagedItemV2|string) {
  reconcileFromPersisted(kind);
  const migrated = migrateManagedItem(item);
  migrated.lastEdited = Date.now();
  currentManagedItems[kind][name] = migrated;
  saveManagedOverrides(kind);
}
export function addManagedItemsBulk(kind:ManagedKind, entries: Array<{ name: string; item: ManagedItemV2 | string }>) {
  if (!entries.length) return;
  reconcileFromPersisted(kind);
  const now = Date.now();
  for (const { name, item } of entries) {
    if (!name) continue;
    const migrated = migrateManagedItem(item);
    migrated.lastEdited = now;
    currentManagedItems[kind][name] = migrated;
  }
  saveManagedOverrides(kind);
}
export function deleteManagedItem(kind:ManagedKind, name:string) {
  reconcileFromPersisted(kind);
  delete currentManagedItems[kind][name];
  saveManagedOverrides(kind);
}
export function toggleFavorite(kind:ManagedKind, name:string): boolean {
  ensureManagedKindInitialized(kind);
  const items = getManagedItems(kind);
  const item = items[name];
  if (!item) return false;
  item.favorite = !item.favorite;
  item.lastEdited = Date.now();
  setCurrentManagedItems(kind, items);
  saveManagedOverrides(kind);
  return !!item.favorite;
}
// 锁定保护：切换卡片锁定态（锁定卡片 AI 注入时跳过，状态栏显🔒）
export function toggleLock(kind:ManagedKind, name:string): boolean {
  ensureManagedKindInitialized(kind);
  const items = getManagedItems(kind);
  const item = items[name];
  if (!item) return false;
  item.locked = !item.locked;
  item.lastEdited = Date.now();
  setCurrentManagedItems(kind, items);
  saveManagedOverrides(kind);
  return !!item.locked;
}
export function copyManagedItem(kind:ManagedKind, name:string): string|null {
  ensureManagedKindInitialized(kind);
  // 复制入口可能早于该 kind 的内存预热；以内存为主、持久化为兜底，避免已保存卡片被误判为不存在。
  const persisted = getManagedItems(kind);
  const items = currentManagedItems[kind];
  const src = items[name] ?? persisted[name];
  if (!src) return null;
  let newName = name + ' (副本)';
  let i = 1;
  const occupied = { ...persisted, ...items };
  while (occupied[newName]) {
    newName = name + ` (副本${++i})`;
  }
  // 深拷贝 tags 并清空关联（避免共享数组引用或造成单向悬空关联）
  addManagedItem(kind, newName, {
    ...src,
    tags: Array.isArray(src.tags) ? [...src.tags] : [],
    links: undefined,
    favorite: false,
    lastEdited: Date.now(),
  });
  return newName;
}
export function getCurrentManagedItems(kind:ManagedKind): Record<string,ManagedItemV2> {
  ensureManagedKindInitialized(kind);
  return currentManagedItems[kind];
}

// ==================== 储藏间自定义 kind 字典 ====================
export const STASH_KINDS_STORAGE_KEY = '_th_stash_kinds_v1';
export type StashKindMeta = { icon: string; label: string; order?: number };

export function loadStashKinds(): Record<string, StashKindMeta> {
  try {
    const raw = localStorage.getItem(STASH_KINDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, StashKindMeta>;
    }
  } catch(e) { void e; }
  return {};
}
export function saveStashKinds(kinds: Record<string, StashKindMeta>) {
  try { localStorage.setItem(STASH_KINDS_STORAGE_KEY, JSON.stringify(kinds)); } catch(e) { void e; }
}
export function addStashKind(kindName: string, meta: StashKindMeta) {
  const kinds = loadStashKinds();
  kinds[kindName] = meta;
  saveStashKinds(kinds);
  const kindKey = `stash-custom-${kindName}` as ManagedKind;
  if (!currentManagedItems[kindKey]) {
    currentManagedItems[kindKey] = {};
  }
}
export function deleteStashKind(kindName: string): number {
  const oldKind = `stash-custom-${kindName}` as ManagedKind;
  // 删除自定义类别时不丢数据——把卡片和标签定义迁移到固定 kind 'stash-uncategorized'
  ensureManagedKindInitialized('stash-uncategorized');
  setCurrentManagedItems('stash-uncategorized', getManagedItems('stash-uncategorized'));
  const oldItems = getManagedItems(oldKind);
  const movedEntries: { name: string; item: ManagedItemV2 }[] = [];
  const taken = new Set(Object.keys(currentManagedItems['stash-uncategorized']));
  for (const [name, item] of Object.entries(oldItems)) {
    let nm = name;
    let i = 0;
    while (taken.has(nm)) { i++; nm = `${name} (${i})`; }
    taken.add(nm);
    movedEntries.push({
      name: nm,
      item: {
        desc: item.desc,
        tags: Array.isArray(item.tags) ? [...item.tags] : [],
        inject: item.inject,
        favorite: item.favorite,
        locked: item.locked,
        order: item.order,
        links: item.links ? JSON.parse(JSON.stringify(item.links)) : undefined,
      },
    });
  }
  const moved = movedEntries.length;
  if (moved) addManagedItemsBulk('stash-uncategorized', movedEntries);
  // 标签定义迁移到未分类的标签命名空间（已存在则保留原定义）
  const tags = loadTags();
  const oldKindTags = tags[oldKind];
  if (oldKindTags && Object.keys(oldKindTags).length) {
    if (!tags['stash-uncategorized']) tags['stash-uncategorized'] = {};
    for (const [tagName, tag] of Object.entries(oldKindTags)) {
      if (!tags['stash-uncategorized'][tagName]) tags['stash-uncategorized'][tagName] = tag;
    }
  }
  // 删除类别定义
  const kinds = loadStashKinds();
  delete kinds[kindName];
  saveStashKinds(kinds);
  const storageKey = getStashKindStorageKey(kindName);
  try { localStorage.removeItem(storageKey); } catch(e) { void e; }
  delete currentManagedItems[oldKind];
  if (tags[oldKind]) delete tags[oldKind];
  saveTags(tags);
  return moved;
}
export function getStashKindStorageKey(kindName: string): string {
  return `_th_stash_custom_${kindName}_v1`;
}

// ==================== 标签字典 CRUD ====================
export const TAGS_STORAGE_KEY = '_th_tags_v1';
export const GROUP_COLLAPSED_STORAGE_KEY = '_th_group_collapsed_v1';

export type Tag = { color: string; desc: string; defaultInject?: string };
export type TagsByKind = Record<ManagedKind, Record<string, Tag>>;
export type CollapsedByKind = Record<ManagedKind, Record<string, true>>;

export function loadTags(): TagsByKind {
  try {
    const raw = localStorage.getItem(TAGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as TagsByKind;
    }
  } catch(e) { void e; }
  return { location: {}, event: {}, dlc: {}, 'stash-item': {}, 'stash-skill': {}, 'stash-status': {}, 'stash-clothing': {}, 'stash-uncategorized': {} };
}
export function saveTags(tags: TagsByKind) {
  try { localStorage.setItem(TAGS_STORAGE_KEY, JSON.stringify(tags)); } catch(e) { void e; }
}
export function addTag(kind: ManagedKind, tagName: string, tag: Tag) {
  const tags = loadTags();
  if (!tags[kind]) tags[kind] = {};
  tags[kind][tagName] = tag;
  saveTags(tags);
}
export function deleteTag(kind: ManagedKind, tagName: string) {
  const tags = loadTags();
  if (tags[kind]) delete tags[kind][tagName];
  saveTags(tags);
}

// ==================== 物品打标（多标签兼容）====================
export function addItemTag(kind: ManagedKind, itemName: string, tagName: string) {
  const items = getManagedItems(kind);
  if (items[itemName] && tagName) {
    const cur = Array.isArray(items[itemName].tags) ? items[itemName].tags : [];
    if (!cur.includes(tagName)) items[itemName].tags = [...cur, tagName];
    // 如果标签有默认注入模板，且卡片没有自定义 inject，应用默认模板
    const allTags = loadTags();
    const tag = allTags[kind]?.[tagName];
    if (tag?.defaultInject && !items[itemName].inject) {
      items[itemName].inject = tag.defaultInject;
    }
    setCurrentManagedItems(kind, items);
    saveManagedOverrides(kind);
  }
}
export function removeItemTag(kind: ManagedKind, itemName: string, tagName: string) {
  const items = getManagedItems(kind);
  if (items[itemName] && items[itemName].tags) {
    items[itemName].tags = items[itemName].tags.filter(t => t !== tagName);
    setCurrentManagedItems(kind, items);
    saveManagedOverrides(kind);
  }
}

// ==================== 桶折叠状态 ====================
export function loadBucketCollapsed(): CollapsedByKind {
  try {
    const raw = localStorage.getItem(GROUP_COLLAPSED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as CollapsedByKind;
    }
  } catch(e) { void e; }
  return { location: {}, event: {}, dlc: {}, 'stash-item': {}, 'stash-skill': {}, 'stash-status': {}, 'stash-clothing': {}, 'stash-uncategorized': {} };
}
export function saveBucketCollapsed(collapsed: CollapsedByKind) {
  try { localStorage.setItem(GROUP_COLLAPSED_STORAGE_KEY, JSON.stringify(collapsed)); } catch(e) { void e; }
}

// ==================== 关联图 CRUD（location/event/dlc 三类 links 投影，纯数据层）====================
// 关联图是 managed items 的 links 投影，无独立 localStorage 存储（落盘走各类 saveManagedOverrides）。
// 三类 bindsWorldbook 卡片参与；储藏间 bindsWorldbook:false 不参与。

// 关联图节点：每张卡片的 links（与 ManagedItemV2.links 同形）
export type LinksNode = { locations?: string[]; events?: string[]; dlcs?: string[] };
// 关联图：三类 → {卡片名 → links}
export type LinksGraph = {
  format?: string;
  links: Record<'location' | 'event' | 'dlc', Record<string, LinksNode>>;
};

export function loadLinksGraph(): LinksGraph {
  const links: LinksGraph['links'] = { location: {}, event: {}, dlc: {} };
  for (const kind of ['location', 'event', 'dlc'] as const) {
    const items = getManagedItems(kind);
    for (const [name, item] of Object.entries(items)) {
      const l = item.links;
      if (!l) continue;
      const node: LinksNode = {};
      if (l.locations && l.locations.length) node.locations = [...l.locations];
      if (l.events && l.events.length) node.events = [...l.events];
      if (l.dlcs && l.dlcs.length) node.dlcs = [...l.dlcs];
      if (node.locations || node.events || node.dlcs) links[kind][name] = node;
    }
  }
  return { format: LINKS_GRAPH_FORMAT, links };
}

export function saveLinksGraph(): void {
  reconcileFromPersisted('location');
  reconcileFromPersisted('event');
  reconcileFromPersisted('dlc');
  saveManagedOverrides('location');
  saveManagedOverrides('event');
  saveManagedOverrides('dlc');
}

// 增量合并关联图到本地：图中每条 A.links.X=[B,...]，本地 A 缺失则补 + 自动补反向关联。
// 本地已有该关联则跳过（尊重玩家改动）。孤儿（图引用但本地无的卡片名）收集返回，不在此处理。
// 反向关联补全直接写 localStorage（addManagedItem），不经 syncBidirLink（managed-store 不依赖 managed-modal）。
export function mergeLinksGraphIntoLocal(graph: LinksGraph): { added: number; skipped: number; orphans: { kind: 'location' | 'event' | 'dlc'; field: 'locations' | 'events' | 'dlcs'; name: string; refs: string[] }[] } {
  let added = 0, skipped = 0;
  const orphans: { kind: 'location' | 'event' | 'dlc'; field: 'locations' | 'events' | 'dlcs'; name: string; refs: string[] }[] = [];
  const linkKinds = ['location', 'event', 'dlc'] as const;
  const graphLinks = (graph && graph.links) || { location: {}, event: {}, dlc: {} };
  const byKind: Record<'location' | 'event' | 'dlc', Record<string, ManagedItemV2>> = {
    location: getManagedItems('location'),
    event: getManagedItems('event'),
    dlc: getManagedItems('dlc'),
  };
  const dirty = new Set<'location' | 'event' | 'dlc'>();
  const now = Date.now();

  for (const kind of linkKinds) {
    const selfField = LINKS_KIND_FIELDS[kind];
    const items = byKind[kind];
    const nodes = graphLinks[kind] || {};
    for (const [name, node] of Object.entries(nodes)) {
      if (!items[name]) {
        // 源节点本身在本地缺失：必须把缺失源节点自身（而非其目标列表）记入 selfField，避免建出跨类型错误占位卡
        orphans.push({ kind, field: selfField, name, refs: [name] });
        continue;
      }
      for (const field of ['locations', 'events', 'dlcs'] as const) {
        const targetKind = field === 'locations' ? 'location' : field === 'events' ? 'event' : 'dlc';
        const targetItems = byKind[targetKind];
        const arr = node[field] || [];
        for (const targetName of arr) {
          if (!targetName) continue;
          if (!targetItems[targetName]) {
            orphans.push({ kind, field, name, refs: [targetName] });
            continue;
          }
          const curItem = items[name];
          const curLinks = curItem.links || (curItem.links = {});
          const curArr = curLinks[field] || (curLinks[field] = []);
          if (curArr.includes(targetName)) { skipped++; continue; }
          curArr.push(targetName);
          curItem.lastEdited = now;
          dirty.add(kind);
          added++;
          const tgtItem = targetItems[targetName];
          if (tgtItem) {
            const tgtLinks = tgtItem.links || (tgtItem.links = {});
            const tgtArr = tgtLinks[selfField] || (tgtLinks[selfField] = []);
            if (!tgtArr.includes(name)) {
              tgtArr.push(name);
              tgtItem.lastEdited = now;
              dirty.add(targetKind);
            }
          }
        }
      }
    }
  }
  if (dirty.size > 0) {
    for (const k of dirty) {
      setCurrentManagedItems(k, byKind[k]);
      saveManagedOverrides(k);
    }
    saveLinksGraph();
  }
  return { added, skipped, orphans };
}

// ==================== 统一 kind 配置获取（含自定义 kind 兜底）====================
export function getStashKindCfg(kind: ManagedKind): { icon: string; label: string; storageName: string; storageKey: string; defaultInject: string; prefix: string; bindsWorldbook: boolean } {
  if (kind.startsWith('stash-custom-')) {
    const customName = kind.replace('stash-custom-', '');
    const customKinds = loadStashKinds();
    const meta = customKinds[customName];
    const label = meta?.label || customName;
    return { icon: meta?.icon || 'fa-solid fa-box', label, storageName: `储藏间·${label}`, storageKey: getStashKindStorageKey(customName), defaultInject: `<使用${label}：{{name}}，{{desc}}>`, prefix: '', bindsWorldbook: false };
  }
  const cfg = MANAGED_CFG[kind];
  return { icon: cfg.icon, label: cfg.label, storageName: cfg.storageName, storageKey: cfg.storageKey, defaultInject: cfg.defaultInject, prefix: cfg.prefix, bindsWorldbook: cfg.bindsWorldbook };
}

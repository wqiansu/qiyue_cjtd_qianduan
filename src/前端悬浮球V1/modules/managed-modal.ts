// location/event/dlc 共用 managed modal 总览 + 编辑 + 关联。
//
// 可变全局归属：
// - 本模块私有：currentSortMode / SORT_PREFS_KEY / 类型 SortMode / SearchMode。
// - 主文件跨模块共享（whole-reassigned）：currentFilterTag（getCurrentFilterTag/setCurrentFilterTag）、
//   currentlyCollapsed（getCurrentlyCollapsed/setCurrentlyCollapsed）——本模块经 getter 读、setter 写，防引用断开。
// - 主文件对象引用型（仅属性读写）：showRecentOnly / showFavOnly / batchMode / batchSelection ——直接 import 同一引用。
//
// 循环依赖：本模块从 '../status-bar-init' import 主文件私有函数（tavernMacro/bindManagedCardEvents 等，
// 函数体内延迟调用，ESM live binding 安全）。
// ================================================================
import { qs, qsa, esc, escAttr, safeImgUrl, __doc, closestWithin, enteredWithin, leftWithin } from '../lib/dom-utils';
import { type ManagedKind, MANAGED_CFG } from '../lib/config';
// 地点/事件 hover 已抽至 ./hover-tip
import { registerManagedModalBridge } from '../lib/managed-modal-bridge';
import { showLocHover, hideLocHover } from './hover-tip';
import { thConfirm, thPrompt, thChoose } from '../lib/world/ui-kit';
import {
  type ManagedItemV2,
  type Tag,
  managedEntryStates,
  getManagedItems,
  setCurrentManagedItems,
  getCurrentManagedItems,
  addManagedItem,
  deleteManagedItem,
  toggleFavorite,
  toggleLock,
  copyManagedItem,
  loadTags,
  loadBucketCollapsed,
  getStashKindCfg,
} from '../lib/managed-store';
import {
  safeGetWorldbook,
  getTavernChatId,
} from '../lib/tavern-api';
import { appendToInputDraft } from '../lib/world/input-draft-inject';
// 循环依赖（ESM live binding + 函数体内延迟调用）：
// 本模块从主文件 import 私有函数；主文件从本模块 import 入口函数；stash-modal/tag-manager/stash-io 双向互 import。
import {
  type AddKind,
  openModal,
  openModal2,
  closeModal2,
  getNPCs,
  getUserKey,
  commitAdd,
  getDefaultEntry,
  getCurrentStatusData,
  getAvatarImages,
  getCurrentFilterTag,
  setCurrentFilterTag,
  getCurrentlyCollapsed,
  setCurrentlyCollapsed,
  showRecentOnly,
  showFavOnly,
} from '../lib/status-bar-bridge';
import { openStashModal, getStatusStashAllTab, STASH_FIXED_KINDS } from './stash-modal';
import { openRefineModal } from './ai-refine';
import { openExportToWorldbookModal } from './card-export';
import { openTagManagerModal, renderTagFilterBar } from './tag-manager';
import {
  downloadText,
  serializeManagedItems,
  parseManagedImport,
  reportImportResult,
} from './stash-io';
import { autoSeedInitialWorldbookData } from './init-manager';

import {
  getCharWorldbookList,
  parseManagedEntryName,
  strategyLabel,
  positionLabel,
  keysToText,
  textToKeys,
  nullableNumberFromInput,
  numberFromInput,
  boolFromSelect,
  loadInspectorEntries,
  updateInspectorEntry,
  sortInspectorEntries,
  refreshManagedStatesAfterWorldbookEdit,
  safeRefreshManagedEntryStates,
  toggleManagedWorldbookEntry,
  setManagedWorldbookEntryEnabled,
  disableAllManagedWorldbookEntries,
  type SortMode,
  loadSortMode,
  saveSortMode,
  sortBucketEntries,
  bindCollapseToggleEvents,
  setAllBucketsCollapsed,
  updateAllBucketVisuals,
  getDisplayDesc,
  syncBidirLink,
} from './managed-modal-helpers';

export {
  getCharWorldbookList,
  parseManagedEntryName,
  strategyLabel,
  positionLabel,
  keysToText,
  textToKeys,
  nullableNumberFromInput,
  numberFromInput,
  boolFromSelect,
  loadInspectorEntries,
  updateInspectorEntry,
  sortInspectorEntries,
  refreshManagedStatesAfterWorldbookEdit,
  safeRefreshManagedEntryStates,
  toggleManagedWorldbookEntry,
  setManagedWorldbookEntryEnabled,
  disableAllManagedWorldbookEntries,
  type SortMode,
  loadSortMode,
  saveSortMode,
  bindCollapseToggleEvents,
  setAllBucketsCollapsed,
  updateAllBucketVisuals,
  getDisplayDesc,
  syncBidirLink,
};
// ==================== 渲染常量 ====================
const RECENT_LIMIT = 10;            // "最近"模式平铺条目数
let mgSearchTimer: ReturnType<typeof setTimeout> | null = null;
const TOKENS_PER_ENABLED = 50;      // 已开启条目 token 预估系数
const SCAN_CONTENT_PREVIEW = 100;   // 扫描未绑定条目内容预览长度
function renderManagedCards(kind:ManagedKind, entries: [string, ManagedItemV2][], kindTags: Record<string, Tag>): string {
  // 自定义 stash kind 不在 MANAGED_CFG 里，统一用 getStashKindCfg（返回完整字段）。
  const cfg = getStashKindCfg(kind);
  const isStash = kind.startsWith('stash-');

  return entries.map(([name, item])=>{
    const desc = item.desc;
    const fullDisplayDesc = isStash ? getDisplayDesc(desc) : desc;
    const hasCustomInject = !!item.inject;
    const state=managedEntryStates[kind]?.[name];
    const bound=!!state?.bound;
    const enabled=!!state?.enabled;
    const isFav = !!item.favorite;

    let bindCls = 'unbound';
    if (enabled) bindCls = 'bound enabled';
    else if (bound) bindCls = 'bound partial';

    const favClass = isFav ? ' favorite' : '';
    const cls=`th-location-card th-managed-card ${kind==='event'?'th-event-card':''} ${bindCls}${favClass}`;
    const title=isStash?fullDisplayDesc:(bound?`已绑定 ${state.count} 个条目，已开启 ${state.enabledCount} 个`:`未找到世界书条目：${cfg.prefix}${name}`);

    // 标签色点
    const tagDots = (item.tags || []).filter(t => kindTags[t]).map(tagName => {
      const color = kindTags[tagName].color;
      return `<span class="th-card-tag-dot" data-jump-tag="${escAttr(tagName)}" style="background:var(--${color || 'tx3'})" title="${escAttr(tagName)}"></span>`;
    }).join('');

    // hover 工具栏按钮
    let actionsHtml = '';
    if (!isStash) {
      actionsHtml += `<button class="th-card-act" data-card-act="toggle" title="${enabled?'关闭':'开启'}对应世界书条目"><i class="fa-solid ${enabled?'fa-toggle-on':'fa-toggle-off'}"></i></button>`;
      actionsHtml += `<button class="th-card-act" data-card-act="links" title="查看/开关关联卡片"><i class="fa-solid fa-link"></i></button>`;
    } else if (STASH_FIXED_KINDS.includes(kind)) {
      actionsHtml += `<button class="th-card-act" data-card-act="dispatch" title="快捷配发给主角或 NPC"><i class="fa-solid fa-share"></i></button>`;
    }
    actionsHtml += `<button class="th-card-act" data-card-act="edit" title="编辑"><i class="fa-solid fa-pen"></i></button>`;
    actionsHtml += `<button class="th-card-act th-card-act-fav" data-card-act="fav" title="${isFav?'取消收藏':'收藏'}"><i class="fa-solid ${isFav?'fa-star':'fa-star-half-stroke'}"></i></button>`;
    actionsHtml += `<button class="th-card-act" data-card-act="copy" title="复制"><i class="fa-solid fa-copy"></i></button>`;
    actionsHtml += `<button class="th-card-act th-card-act-danger" data-card-act="del" title="删除${escAttr(cfg.label)}"><i class="fa-solid fa-xmark"></i></button>`;

    /* §11.8 三态:unbound 不挂光片,所以不建元素 */
    const bmSt = enabled ? 'on' : bound ? 'part' : '';
    const bookmark = (isStash || !bmSt) ? '' : `<span class="th-bm" data-st="${bmSt}" aria-hidden="true"></span>`;
    const titleDots = `${bookmark}${tagDots?`<span class="th-managed-card-tags">${tagDots}</span>`:''}`;
    return `<div class="${cls}" data-managed-kind="${kind}" data-managed-name="${escAttr(name)}" data-managed-desc="${escAttr(desc)}" title="${escAttr(title)}">
      <div class="th-managed-card-main" style="flex:1;min-width:0">
        <div class="th-managed-card-title" style="font-weight:700;font-size:14px;line-height:1.3">
          <span class="th-managed-card-name">${esc(name)}</span>
          ${hasCustomInject ? ' <i class="fa-solid fa-pen-fancy th-inject-badge" title="已自定义注入模板" style="font-size:10px;color:var(--mint);margin-left:4px"></i>' : ''}
          ${isFav ? ' <i class="fa-solid fa-star th-fav-star" style="font-size:10px;color:var(--gold);margin-left:4px"></i>' : ''}
          ${item.locked ? ' <i class="fa-solid fa-lock th-lock-badge" title="已锁定：AI 注入会跳过此卡片" style="font-size:10px;color:var(--gold);margin-left:4px"></i>' : ''}
          ${titleDots ? `<span class="th-card-title-dots">${titleDots}</span>` : ''}
        </div>
        <div class="th-managed-card-preview" style="margin-top:2px">${esc(fullDisplayDesc)}</div>
      </div>
      <div class="th-card-actions">${actionsHtml}</div>
    </div>`;
  }).join('');
}


// ==================== 按桶分组渲染卡片 ====================
export function renderManagedBuckets(kind: ManagedKind, _idPrefix: string, query: string = ''): string {
  const allTags = loadTags();
  const kindTags = allTags[kind] || {};
  const items = getCurrentManagedItems(kind);
  const entries = Object.entries(items);

  // 最近10张模式：跨桶平铺显示最近编辑的10张（先过滤再按时间取前10）
  if (showRecentOnly[kind]) {
    const parsedRecent = parseSearchQuery(query);
    const pool = parsedRecent.term ? entries.filter(([name, item]) => entryMatchesSearch(name, item, parsedRecent)) : entries;
    const recent = pool
      .sort((a, b) => (b[1].lastEdited || 0) - (a[1].lastEdited || 0))
      .slice(0, RECENT_LIMIT);
    if (!recent.length && parsedRecent.term) {
      return `<div class="th-empty" style="padding:40px 20px;text-align:center"><i class="fa-solid fa-inbox" style="font-size:24px;color:var(--tx3);display:block;margin-bottom:12px"></i><br>翻遍手账也没找到「${esc(parsedRecent.term)}」呢</div>`;
    }
    return renderManagedCards(kind, recent, kindTags);
  }

  // 只看收藏模式过滤
  const filteredEntries = showFavOnly[kind] ? entries.filter(([_, item]) => item.favorite) : entries;

  // 按标签分组（搜索过滤应用在最终渲染前，先按原始数据分组）
  const buckets: Record<string, [string, ManagedItemV2][]> = {};
  // 标签桶（按 order 排序，无 order 按字母）
  for (const tagName of Object.keys(kindTags)) {
    buckets[tagName] = [];
  }
  buckets[''] = []; // 未分类桶

  // 分配 item 到桶
  const parsed = parseSearchQuery(query);
  for (const [name, item] of filteredEntries) {
    // 检查搜索过滤（支持 tag:/desc: 语法）
    if (!entryMatchesSearch(name, item, parsed)) continue;

    if (!item.tags || item.tags.length === 0) {
      buckets[''].push([name, item]);
    } else {
      let placed = false;
      for (const tagName of item.tags) {
        if (buckets[tagName]) { // 仅分配到存在的标签桶
          buckets[tagName].push([name, item]);
          placed = true;
        }
      }
      // 卡片带的标签全部「未建立」时，会落入无桶 → 计数有、却不显示。兜底归入未分类桶，保证可见。
      if (!placed) buckets[''].push([name, item]);
    }
  }

  // 决定显示哪些桶
  let bucketNamesToRender: string[];
  if (getCurrentFilterTag() === null) {
    // 显示全部桶（非空）
    bucketNamesToRender = Object.keys(kindTags).concat(['']).filter(tagName => buckets[tagName]?.length > 0);
  } else {
    // 只显示筛选的桶
    bucketNamesToRender = [getCurrentFilterTag() as string];
  }

  // 渲染桶
  let h = '';
  for (const bucketTag of bucketNamesToRender) {
    const bucketItems = buckets[bucketTag];
    if (!bucketItems || bucketItems.length === 0) continue;

    const isCollapsed = !!getCurrentlyCollapsed()[bucketTag];
    const tag = kindTags[bucketTag];
    const bucketName = bucketTag === '' ? '未分类' : bucketTag;
    const bucketColor = bucketTag === '' ? 'var(--tx3)' : `var(--${tag?.color || 'tx3'})`;

    h += `<div class="th-tag-group" data-bucket-tag="${escAttr(bucketTag)}">
      <div class="th-tag-group-header" data-collapse-toggle="${escAttr(bucketTag)}" data-collapsed="${isCollapsed}">
        <span class="th-tag-color-swatch th-tag-group-color" style="background:${bucketColor}"></span>
        <span class="th-tag-group-name">${esc(bucketName)}</span>
        <span class="th-tag-group-count">(${bucketItems.length})</span>
        <i class="fa-solid fa-chevron-down th-tag-group-caret"></i>
      </div>
      <div class="th-tag-group-content">`;
    // 桶内卡片（收藏置顶 + 排序）
    h += renderManagedCards(kind, sortBucketEntries(kind, bucketItems), kindTags);
    h += `</div></div>`;
  }

  // 空结果
  if (!h) {
    const total = entries.length;
    const cfg = getStashKindCfg(kind);
    if (total === 0) {
      h = `<div class="th-empty th-empty-guide" style="padding:40px 20px;text-align:center"><i class="fa-solid fa-folder-open" style="font-size:32px;color:var(--tx3);display:block;margin-bottom:12px"></i><br>这里还空空的，还没有${esc(cfg.label)}呢<br><span class="th-empty-hint" style="font-size:13px;color:var(--tx3);font-style:normal">点下方 <i class="fa-solid fa-plus" style="font-size:11px;color:var(--pink)"></i> 新建，或右上角 <i class="fa-solid fa-upload" style="font-size:11px;color:var(--pink)"></i> 导入预设</span></div>`;
    } else {
      h = `<div class="th-empty" style="padding:40px 20px;text-align:center"><i class="fa-solid fa-inbox" style="font-size:24px;color:var(--tx3);display:block;margin-bottom:12px"></i><br>翻遍手账也没找到「${esc(parsed.term)}」呢${getCurrentFilterTag()?`（标签：${esc(getCurrentFilterTag())}）`:''}</div>`;
    }
  }

  return h;
}

export function rerenderManagedGrid(kind:ManagedKind, idPrefix:string, query='') {
  const grid=qs(`#${idPrefix}-grid`);
  if(grid) grid.innerHTML=renderManagedBuckets(kind,idPrefix,query);
  bindManagedCardEvents(kind,idPrefix);
  bindCollapseToggleEvents(kind,idPrefix); // 重新绑定折叠事件
}

export function idPrefixForKind(kind: ManagedKind): string {
  if (kind.startsWith('stash-')) return 'th-stash';
  if (kind === 'location') return 'th-loc';
  if (kind === 'event') return 'th-event';
  return 'th-dlc';
}

// ==================== 搜索增强 ====================
type SearchMode = 'all' | 'tag' | 'desc';
function parseSearchQuery(raw: string): { mode: SearchMode; term: string } {
  const r = raw.trim().toLowerCase();
  if (r.startsWith('tag:')) return { mode: 'tag', term: r.slice(4).trim() };
  if (r.startsWith('desc:')) return { mode: 'desc', term: r.slice(5).trim() };
  return { mode: 'all', term: r };
}
// 搜索匹配统一谓词（最近模式与桶模式共用，避免最近模式下搜索失效）
function entryMatchesSearch(name: string, item: ManagedItemV2, parsed: { mode: SearchMode; term: string }): boolean {
  if (!parsed.term) return true;
  const nameHit = name.toLowerCase().includes(parsed.term);
  const descHit = getDisplayDesc(item.desc).toLowerCase().includes(parsed.term);
  const tagHit = (item.tags || []).some(t => t.toLowerCase().includes(parsed.term));
  if (parsed.mode === 'tag') return tagHit;
  if (parsed.mode === 'desc') return descHit;
  return nameHit || descHit || tagHit;
}

// ================================================================
// 总览 modal + bind + 编辑 + 关联 + 配发
// currentFilterTag/currentlyCollapsed/currentData/avatarImages 经 getter/setter（whole-reassigned）。
// ================================================================

// ==================== 统一世界资产库顶栏（地点 / 事件 / DLC / 储藏间一键切换）====================
export function renderAssetHubTabs(active: 'location' | 'event' | 'dlc' | 'stash'): string {
  const tabs: { id: 'location' | 'event' | 'dlc' | 'stash'; label: string; icon: string }[] = [
    { id: 'location', label: '地点', icon: 'fa-solid fa-compass' },
    { id: 'event',    label: '事件', icon: 'fa-solid fa-flag' },
    { id: 'dlc',      label: 'DLC',  icon: 'fa-solid fa-folder-plus' },
    { id: 'stash',    label: '储藏间', icon: 'fa-solid fa-treasure-chest' },
  ];
  return `<div class="th-asset-hub-bar" role="tablist" aria-label="世界资产库切换">
    <div class="th-asset-hub-tabs">${tabs.map(t =>
      `<button class="th-asset-hub-tab${active === t.id ? ' active' : ''}" type="button" role="tab" aria-selected="${active === t.id ? 'true' : 'false'}" data-asset-tab="${t.id}"><i class="${t.icon}"></i> ${t.label}</button>`
    ).join('')}</div>
    <div class="th-asset-hub-tools">
      <button class="th-asset-hub-tool" type="button" data-asset-jump="map" title="打开云海舆图"><i class="fa-solid fa-map"></i> 云海舆图</button>
      <button class="th-asset-hub-tool" type="button" data-asset-jump="extract" title="从世界书批量抽取卡片"><i class="fa-solid fa-wand-magic-sparkles"></i> 世界书抽取</button>
    </div>
  </div>`;
}

export function bindAssetHubTabs(active: 'location' | 'event' | 'dlc' | 'stash'): void {
  qsa<HTMLButtonElement>('.th-asset-hub-tab[data-asset-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-asset-tab');
      if (!target || target === active) return;
      if (target === 'location') openLocationsModal();
      else if (target === 'event') openEventsModal();
      else if (target === 'dlc') openDlcsModal();
      else if (target === 'stash') openStashModal();
    });
  });
  qsa<HTMLButtonElement>('.th-asset-hub-tool[data-asset-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-asset-jump');
      if (target === 'map') {
        try { (qs<HTMLButtonElement>('.th-btn-locations'))?.click(); } catch (e) { void e; }
      } else if (target === 'extract') {
        try { (qs<HTMLButtonElement>('.th-btn-ai-summarize'))?.click(); } catch (e) { void e; }
      }
    });
  });
}

let _managedModalSeq = 0;
async function openManagedModal(kind:ManagedKind, filterTag:string|null=null) {
  const seq = ++_managedModalSeq;
  const cfg=MANAGED_CFG[kind];
  await autoSeedInitialWorldbookData();
  if (seq !== _managedModalSeq) return;
  setCurrentManagedItems(kind,getManagedItems(kind));
  await safeRefreshManagedEntryStates(kind);
  if (seq !== _managedModalSeq) return;
  setCurrentFilterTag(filterTag); // 设置当前筛选标签
  setCurrentlyCollapsed(loadBucketCollapsed()[kind] || {}); // 加载桶折叠状态

  const idPrefix=kind==='location'?'th-loc':kind==='event'?'th-event':'th-dlc';
  const hubKey = (kind === 'location' || kind === 'event' || kind === 'dlc') ? kind : 'location';
  let h = renderAssetHubTabs(hubKey);
  h += `<input type="file" id="${idPrefix}-import-file" accept=".json,.txt" style="display:none">`;
  h += `<div class="th-mgsearch"><span class="th-mgsearch-ico" aria-hidden="true"><i class="fa-solid fa-magnifying-glass"></i></span><input class="th-location-search" type="search" id="${idPrefix}-search" placeholder="搜索${cfg.label}..."></div>`;

  // 标签筛选栏
  h += renderTagFilterBar(kind, idPrefix);

  // 按桶渲染
  h += `<div class="th-managed-grid" id="${idPrefix}-grid" data-kind="${kind}">`;
  h += renderManagedBuckets(kind, idPrefix);
  h += `</div>`;
  h += `<button class="th-location-add-btn" id="${idPrefix}-add-btn"><i class="fa-solid fa-plus"></i> 新建${cfg.label}</button>`;
  h += `<div class="th-location-add-form" id="${idPrefix}-add-form">
    <input class="th-edit-input" id="${idPrefix}-new-name" placeholder="${cfg.label}名称" maxlength="50">
    <textarea class="th-edit-textarea" id="${idPrefix}-new-desc" placeholder="${cfg.label}简介" rows="3"></textarea>
    <div class="th-loc-form-btns">
      <button class="th-loc-form-btn th-loc-form-btn-save" id="${idPrefix}-save-btn"><i class="fa-solid fa-check"></i> 保存</button>
      <button class="th-loc-form-btn th-loc-form-btn-cancel" id="${idPrefix}-cancel-btn"><i class="fa-solid fa-xmark"></i> 取消</button>
    </div>
  </div>`;

  const totalCount = Object.keys(getCurrentManagedItems(kind)).length;
  const titleIcon=kind==='location'?'fa-solid fa-compass':kind==='event'?'fa-solid fa-flag':'fa-solid fa-folder-plus';
  openModal(`<i class="${titleIcon}"></i> ${cfg.storageName} (${totalCount}) <span class="th-modal-title-actions"><button class="th-title-io-btn" id="${idPrefix}-tags-btn" title="标签管理"><i class="fa-solid fa-tags"></i></button><button class="th-title-io-btn" id="${idPrefix}-refresh-btn" title="刷新绑定状态"><i class="fa-solid fa-rotate"></i></button><button class="th-title-io-btn th-title-danger-btn" id="${idPrefix}-disable-all-btn" title="关闭全部${cfg.label}世界书条目"><i class="fa-solid fa-power-off"></i></button><button class="th-title-io-btn" id="${idPrefix}-scan-btn" title="扫描未绑定世界书条目"><i class="fa-solid fa-magnifying-glass"></i></button><button class="th-title-io-btn" id="${idPrefix}-export-btn" title="导出"><i class="fa-solid fa-download"></i></button><button class="th-title-io-btn" id="${idPrefix}-import-btn" title="导入"><i class="fa-solid fa-upload"></i></button></span>`, h);

  setTimeout(() => { if (seq !== _managedModalSeq) return; bindAssetHubTabs(hubKey); bindManagedModalEvents(kind,idPrefix); }, 100);
}

export function openLocationsModal() { void openManagedModal('location'); }
export function openEventsModal() { void openManagedModal('event'); }
export function openDlcsModal() { void openManagedModal('dlc'); }

// 扫描未绑定世界书条目模态框
async function openScanUnboundWorldbookEntriesModal(kind: ManagedKind) {
  const cfg = MANAGED_CFG[kind];
  const currentItems = getManagedItems(kind);
  const currentNames = new Set(Object.keys(currentItems));

  // 扫描所有世界书，找未绑定的条目
  interface UnboundEntry {
    name: string;
    content: string;
    worldbook: string;
  }
  const unbound: UnboundEntry[] = [];

  const seenUnbound = new Set<string>();
  try {
    const books = getCharWorldbookList();
    for (const book of books) {
      const entries = await safeGetWorldbook(book);
      for (const entry of entries) {
        if (!entry.name.startsWith(cfg.prefix)) continue;
        const itemName = entry.name.slice(cfg.prefix.length).trim();
        if (!itemName) continue;
        if (!currentNames.has(itemName) && !seenUnbound.has(itemName)) {
          seenUnbound.add(itemName);
          unbound.push({ name: itemName, content: entry.content, worldbook: book });
        }
      }
    }
  } catch (e) {
    console.warn('[此间天地] 扫描未绑定条目失败', e);
    toastr?.error?.('扫描失败');
    return;
  }

  // 扫描模态框 html
  let h: string;
  if (!unbound.length) {
    h = `<div class="th-empty" style="padding:40px 20px;"><i class="fa-solid fa-check-circle" style="color:var(--mint);font-size:48px;margin-bottom:16px;"></i><br>未发现未绑定的${cfg.label}世界书条目<br><span style="font-size:13px;color:var(--tx2);margin-top:8px;display:block;">所有已识别条目均已绑定至此面板</span></div>`;
  } else {
    h = `<div style="margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;">
      <span style="font-size:13px;font-weight:800;color:var(--tx2);">发现 ${unbound.length} 个未绑定条目</span>
      <label style="font-size:12px;color:var(--tx3);cursor:pointer;display:flex;align-items:center;gap:4px;">
        <input type="checkbox" id="th-scan-select-all" checked> 全选
      </label>
    </div>
    <div style="max-height:380px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">`;
    for (let i = 0; i < unbound.length; i++) {
      const entry = unbound[i];
      h += `<div class="th-wb-row" style="align-items:flex-start;">
        <div style="display:flex;align-items:flex-start;gap:10px;flex:1;min-width:0;">
          <input type="checkbox" class="th-scan-item-check" data-index="${i}" checked style="margin-top:4px;accent-color:var(--pink);">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:900;color:var(--tx);font-size:14px;">${esc(entry.name)}</div>
            <div style="font-size:12px;color:var(--tx3);margin-top:2px;line-height:1.5;word-break:break-word;">${esc(Array.from(entry.content).slice(0, SCAN_CONTENT_PREVIEW).join(''))}${entry.content.length > SCAN_CONTENT_PREVIEW ? '...' : ''}</div>
            <div style="font-size:11px;color:var(--lav);margin-top:3px;"><i class="fa-solid fa-book"></i> ${esc(entry.worldbook)}</div>
          </div>
        </div>
      </div>`;
    }
    h += `</div>`;
  }

  const titleIcon = kind === 'location' ? 'fa-solid fa-compass' : kind === 'event' ? 'fa-solid fa-flag' : 'fa-solid fa-folder-plus';
  openModal2(`<i class="${titleIcon}"></i> 扫描未绑定${cfg.label}`, h);

  if (!unbound.length) return;

  // 绑定事件
  setTimeout(() => {
    // 全选/反选
    const selectAllCheckbox = qs<HTMLInputElement>('#th-scan-select-all');
    const checkboxes = qsa<HTMLInputElement>('.th-scan-item-check');
    selectAllCheckbox?.addEventListener('change', () => {
      checkboxes.forEach(cb => { cb.checked = selectAllCheckbox.checked; });
    });

    // 单个点击时更新全选状态
    checkboxes.forEach(cb => {
      cb.addEventListener('change', () => {
        const allChecked = Array.from(checkboxes).every(c => c.checked);
        if (selectAllCheckbox) selectAllCheckbox.checked = allChecked;
      });
    });

    // 一键添加按钮
    const addBtn = document.createElement('button');
    addBtn.className = 'th-loc-form-btn th-loc-form-btn-save';
    addBtn.style.cssText = 'width:100%;margin-top:12px;';
    addBtn.innerHTML = '<i class="fa-solid fa-plus"></i> 一键添加选中条目';
    addBtn.addEventListener('click', () => {
      const selected = Array.from(checkboxes).filter(cb => cb.checked).map(cb => unbound[parseInt(cb.getAttribute('data-index') || '0')]);
      if (!selected.length) { toastr?.warning?.('请至少选择一个条目'); return; }

      setCurrentManagedItems(kind, getManagedItems(kind));
      let added = 0;
      for (const entry of selected) {
        if (!currentNames.has(entry.name)) {
          // 扫描添加时只绑定名称，简介留空（不自动填入世界书内容）
          // 用户后续可手动编辑补充
          addManagedItem(kind, entry.name, '');
          currentNames.add(entry.name);
          added++;
        }
      }
      toastr?.success?.(`已添加 ${added} 个${cfg.label}`);
      closeModal2();
      void openManagedModal(kind);
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'th-loc-form-btn th-loc-form-btn-cancel';
    cancelBtn.style.cssText = 'width:100%;margin-top:8px;';
    cancelBtn.innerHTML = '<i class="fa-solid fa-xmark"></i> 取消';
    cancelBtn.addEventListener('click', closeModal2);

    const body = qs('.th-modal-body-2');
    if (body) {
      body.appendChild(addBtn);
      body.appendChild(cancelBtn);
    }
  }, 60);
}


// ==================== 储藏间主 Modal 已抽至 modules/stash-modal.ts ====================
// 储藏间导入导出/初始数据/运行时导入已抽至 ./modules/stash-io.ts

function bindManagedModalEvents(kind:ManagedKind, idPrefix:string) {
  try {
  const cfg=MANAGED_CFG[kind];
  // 标签管理按钮
  qs(`#${idPrefix}-tags-btn`)?.addEventListener('click', () => {
    openTagManagerModal(kind, idPrefix);
  });
  qs(`#${idPrefix}-refresh-btn`)?.addEventListener('click',async()=>{
    await safeRefreshManagedEntryStates(kind);
    rerenderManagedGrid(kind,idPrefix);
    toastr?.success?.(`${cfg.label}绑定状态已刷新`);
  });
  qs(`#${idPrefix}-disable-all-btn`)?.addEventListener('click',async()=>{
    if(!await thConfirm({title:`关闭全部${cfg.label}绑定`,message:`确定要关闭所有已绑定的${cfg.label}世界书条目吗？`,confirmText:'全部关闭',danger:true})) return;
    const result=await disableAllManagedWorldbookEntries(kind);
    if(result!==null) rerenderManagedGrid(kind,idPrefix,(qs<HTMLInputElement>(`#${idPrefix}-search`)?.value||'').trim().toLowerCase());
  });
  // 扫描未绑定世界书条目按钮
  qs(`#${idPrefix}-scan-btn`)?.addEventListener('click',async()=>{
    openScanUnboundWorldbookEntriesModal(kind);
  });
  qs(`#${idPrefix}-export-btn`)?.addEventListener('click', () => {
    const items=getManagedItems(kind);
    if (!Object.keys(items).length) { toastr?.warning?.(`${cfg.label}数据为空`); return; }
    downloadText(cfg.storageName + '_' + new Date().toISOString().slice(0, 10) + '.json', serializeManagedItems(items));
    toastr?.success?.(`已导出 ${Object.keys(items).length} 个${cfg.label}`);
  });
  qs(`#${idPrefix}-import-btn`)?.addEventListener('click', () => {
    const fi=qs<HTMLInputElement>(`#${idPrefix}-import-file`);
    if(fi) fi.click();
  });
  qs(`#${idPrefix}-import-file`)?.addEventListener('change', function(this:HTMLInputElement){
    if(!this.files||!this.files.length) return;
    const reader=new FileReader();
    reader.onload=async()=>{
      const text=reader.result as string;
      const allTags = loadTags();
      const kindTagsByKind: Record<string, Record<string, Tag>> = {};
      kindTagsByKind[kind] = allTags[kind] || {};
      kindTagsByKind['__default__'] = allTags[kind] || {};
      const parsed = parseManagedImport(text, kindTagsByKind, kind);
      setCurrentManagedItems(kind, getManagedItems(kind));
      let imported = 0;
      let failed = 0;
      let skippedOverwrite = 0;
      const candidates = parsed.byKind['__default__']?.length ? parsed.byKind['__default__'] : (parsed.byKind[kind] || []);
      // 同名卡片用一次确认统一处理（确定=全部覆盖，取消=全部跳过），避免逐条弹窗
      const existingCount = candidates.filter(c => getManagedItems(kind)[c.name]).length;
      let overwrite = false;
      if (existingCount > 0) {
        /* 两个按钮都是"继续导入",只差覆盖与否 ⇒ 文案写在按钮上,不靠 message 里的换行说明
           (th-dlg-body 不解析 \n,原生 confirm 那套换行提示在这儿会挤成一行)。 */
        overwrite = await thConfirm({
          title:'同名条目怎么处理',
          message:`检测到 ${existingCount} 条同名${cfg.label}已存在。`,
          confirmText:'全部覆盖', cancelText:'全部跳过',
        });
      }
      for (const { name, item } of candidates) {
        try {
          const existing = getManagedItems(kind);
          if (existing[name] && !overwrite) { skippedOverwrite++; continue; }
          addManagedItem(kind, name, item); imported++;
        } catch { failed++; }
      }
      reportImportResult(imported, failed, cfg.label, parsed.warnTags, skippedOverwrite);
      void openManagedModal(kind);
    };
    reader.readAsText(this.files[0],'utf-8');
    this.value='';
  });
  // 搜索框
  const searchInput = qs<HTMLInputElement>(`#${idPrefix}-search`);
  if (searchInput) {
    searchInput.addEventListener('input', function(this: HTMLInputElement) {
      const q = this.value.trim().toLowerCase();
      if (mgSearchTimer) clearTimeout(mgSearchTimer);
      mgSearchTimer = setTimeout(() => rerenderManagedGrid(kind, idPrefix, q), 220);
    });
  }

  // ==================== 标签筛选栏事件绑定 ====================
  // 最近10张按钮
  qs('[data-recent-toggle]')?.addEventListener('click', function(this: HTMLElement) {
    showRecentOnly[kind] = !showRecentOnly[kind];
    if (showRecentOnly[kind]) {
      setCurrentFilterTag(null); // 最近模式下重置筛选
      showFavOnly[kind] = false;
      qsa('.th-tag-filter-btn[data-filter-tag]').forEach(b => b.classList.remove('active'));
      qs('[data-fav-toggle]')?.classList.remove('active');
    }
    this.classList.toggle('active', showRecentOnly[kind]);
    const grid = qs(`#${idPrefix}-grid`);
    if (grid) grid.innerHTML = renderManagedBuckets(kind, idPrefix, (qs<HTMLInputElement>(`#${idPrefix}-search`)?.value || '').trim().toLowerCase());
    bindManagedCardEvents(kind, idPrefix);
    bindCollapseToggleEvents(kind, idPrefix); // 最近模式下无桶头为 no-op;保持与筛选/重绘路径对称
  });

  // 只看收藏按钮
  qs('[data-fav-toggle]')?.addEventListener('click', function(this: HTMLElement) {
    showFavOnly[kind] = !showFavOnly[kind];
    if (showFavOnly[kind]) {
      setCurrentFilterTag(null); // 收藏模式下重置筛选
      showRecentOnly[kind] = false;
      qsa('.th-tag-filter-btn[data-filter-tag]').forEach(b => b.classList.remove('active'));
      qs('[data-recent-toggle]')?.classList.remove('active');
    }
    this.classList.toggle('active', showFavOnly[kind]);
    const grid = qs(`#${idPrefix}-grid`);
    if (grid) grid.innerHTML = renderManagedBuckets(kind, idPrefix, (qs<HTMLInputElement>(`#${idPrefix}-search`)?.value || '').trim().toLowerCase());
    bindManagedCardEvents(kind, idPrefix);
    bindCollapseToggleEvents(kind, idPrefix); // 收藏模式仍渲染桶分组,补绑折叠事件否则折叠按钮失灵
  });

  // 标签筛选按钮
  qsa('.th-tag-filter-btn[data-filter-tag]').forEach(btn => {
    btn.addEventListener('click', () => {
      showRecentOnly[kind] = false; // 切到筛选时退出最近模式
      showFavOnly[kind] = false;
      qs('[data-recent-toggle]')?.classList.remove('active');
      qs('[data-fav-toggle]')?.classList.remove('active');
      const filterTag = btn.getAttribute('data-filter-tag') || '__all__';
      if (filterTag === '__all__') setCurrentFilterTag(null);
      else if (filterTag === '__none__') setCurrentFilterTag('');
      else setCurrentFilterTag(filterTag);
      // 更新 active 状态
      qsa('.th-tag-filter-btn[data-filter-tag]').forEach(b => b.classList.toggle('active', b === btn));
      // 重新渲染桶
      const grid = qs(`#${idPrefix}-grid`);
      if (grid) grid.innerHTML = renderManagedBuckets(kind, idPrefix, (qs<HTMLInputElement>(`#${idPrefix}-search`)?.value || '').trim().toLowerCase());
      bindManagedCardEvents(kind, idPrefix); // 重新绑定卡片事件
      // 绑定折叠事件（因为 DOM 重绘了）
      bindCollapseToggleEvents(kind, idPrefix);
    });
  });

  // 排序下拉
  qs<HTMLSelectElement>(`#${idPrefix}-sort`)?.addEventListener('change', function(this: HTMLSelectElement) {
    saveSortMode(kind, this.value as SortMode);
    rerenderManagedGrid(kind, idPrefix, (qs<HTMLInputElement>(`#${idPrefix}-search`)?.value || '').trim().toLowerCase());
  });

  // 全部折叠按钮
  qs(`#${idPrefix}-collapse-all`)?.addEventListener('click', () => {
    setAllBucketsCollapsed(kind, true);
    updateAllBucketVisuals();
  });

  // 全部展开按钮
  qs(`#${idPrefix}-expand-all`)?.addEventListener('click', () => {
    setAllBucketsCollapsed(kind, false);
    updateAllBucketVisuals();
  });

  // 绑定折叠/展开 toggle 事件
  bindCollapseToggleEvents(kind, idPrefix);

  bindManagedCardEvents(kind,idPrefix);

  qs(`#${idPrefix}-add-btn`)?.addEventListener('click', () => {
    const form = qs(`#${idPrefix}-add-form`); if (form) form.style.display = 'block';
    const btn = qs(`#${idPrefix}-add-btn`); if (btn) btn.style.display = 'none';
  });
  qs(`#${idPrefix}-cancel-btn`)?.addEventListener('click', () => {
    const form = qs(`#${idPrefix}-add-form`); if (form) form.style.display = 'none';
    const btn = qs(`#${idPrefix}-add-btn`); if (btn) btn.style.display = '';
    const nameInput = qs<HTMLInputElement>(`#${idPrefix}-new-name`); if (nameInput) nameInput.value = '';
    const descTextarea = qs<HTMLTextAreaElement>(`#${idPrefix}-new-desc`); if (descTextarea) descTextarea.value = '';
  });
  qs(`#${idPrefix}-save-btn`)?.addEventListener('click', async () => {
    const nameInput = qs<HTMLInputElement>(`#${idPrefix}-new-name`);
    const descTextarea = qs<HTMLTextAreaElement>(`#${idPrefix}-new-desc`);
    const name = (nameInput?.value || '').trim();
    const desc = (descTextarea?.value || '').trim();
    if (!name) { toastr?.warning?.(`请输入${cfg.label}名称`); return; }
    if (!desc) { toastr?.warning?.(`请输入${cfg.label}简介`); return; }
    const existing = getManagedItems(kind);
    if (Object.prototype.hasOwnProperty.call(existing, name)) {
      if (!await thConfirm({ title: '覆盖同名卡片', message: `${cfg.label}「${name}」已存在，确定要用新内容覆盖它吗？`, confirmText: '覆盖', danger: true })) return;
    }
    setCurrentManagedItems(kind,getManagedItems(kind));
    addManagedItem(kind, name, desc);
    void openManagedModal(kind);
  });
  } catch(e) { console.error('[bindManagedModalEvents] error:', e); }
}

async function openLinksPanel(kind: ManagedKind, name: string, replace = false) {
  const items = getCurrentManagedItems(kind);
  const item = items[name];
  if (!item) return;
  const links = item.links || { locations: [], events: [], dlcs: [] };
  const refreshKinds: ManagedKind[] = [];
  if ((links.locations || []).length) refreshKinds.push('location');
  if ((links.events || []).length) refreshKinds.push('event');
  if ((links.dlcs || []).length) refreshKinds.push('dlc');
  await Promise.all(refreshKinds.map(k => safeRefreshManagedEntryStates(k)));

  // 统计已开启数量和 token 估算
  let totalLinked = 0;
  let totalEnabled = 0;
  const allLinked: { kind: ManagedKind; name: string; desc: string; enabled: boolean }[] = [];

  for (const locName of links.locations || []) {
    const locItem = getManagedItems('location')[locName];
    if (locItem) {
      const state = managedEntryStates['location']?.[locName];
      allLinked.push({ kind: 'location', name: locName, desc: locItem.desc, enabled: !!state?.enabled });
      totalLinked++;
      if (state?.enabled) totalEnabled++;
    }
  }
  for (const evtName of links.events || []) {
    const evtItem = getManagedItems('event')[evtName];
    if (evtItem) {
      const state = managedEntryStates['event']?.[evtName];
      allLinked.push({ kind: 'event', name: evtName, desc: evtItem.desc, enabled: !!state?.enabled });
      totalLinked++;
      if (state?.enabled) totalEnabled++;
    }
  }
  for (const dlcName of links.dlcs || []) {
    const dlcItem = getManagedItems('dlc')[dlcName];
    if (dlcItem) {
      const state = managedEntryStates['dlc']?.[dlcName];
      allLinked.push({ kind: 'dlc', name: dlcName, desc: dlcItem.desc, enabled: !!state?.enabled });
      totalLinked++;
      if (state?.enabled) totalEnabled++;
    }
  }

  const estimatedTokens = totalEnabled * TOKENS_PER_ENABLED;

  let h = `<div class="th-links-panel">
    <div class="th-links-tip">已关联 ${totalLinked} 张，已开启 ${totalEnabled} 张，预估 token ${estimatedTokens}</div>`;

  // 按 kind 分组显示（可折叠）
  const KIND_LABELS: Record<string, string> = { location: '📍 关联地点', event: '📅 关联事件', dlc: '📦 关联 DLC' };
  for (const targetKind of ['location', 'event', 'dlc'] as const) {
    const kindItems = allLinked.filter(l => l.kind === targetKind);
    if (kindItems.length === 0) continue;
    h += `<div class="th-links-group">
      <div class="th-links-group-title" data-collapse-group="${targetKind}" style="cursor:pointer;user-select:none;display:flex;align-items:center;gap:8px;">
        <i class="fa-solid fa-chevron-down th-collapse-icon" style="transition:transform 0.2s;"></i>
        ${KIND_LABELS[targetKind]}
        <span class="th-links-group-count">${kindItems.length} 张</span>
      </div>
      <div class="th-links-group-content" data-collapse-content="${targetKind}">`;
    for (const linked of kindItems) {
      const shortDesc = linked.desc.length > 30 ? linked.desc.slice(0, 30) + '…' : linked.desc;
      h += `<div class="th-links-row" data-linked-kind="${linked.kind}" data-linked-name="${escAttr(linked.name)}">
        <button class="th-links-toggle ${linked.enabled ? 'is-on' : ''}" data-toggle-link-kind="${linked.kind}" data-toggle-link-name="${escAttr(linked.name)}" title="${linked.enabled ? '点击关闭' : '点击开启'}"></button>
        <span class="th-links-name">${esc(linked.name)}</span>
        <span class="th-links-desc">${esc(shortDesc)}</span>
      </div>`;
    }
    h += `</div></div>`;
  }

  if (totalLinked === 0) {
    h += `<div class="th-links-empty">暂无关联卡片，点击编辑按钮添加关联</div>`;
  }
  h += `</div>`;

  openModal2(`<i class="fa-solid fa-link"></i> 关联管理 · ${esc(name)}`, h, { replace });

  // 绑定开关事件和折叠事件
  setTimeout(() => {
    qsa('[data-toggle-link-kind]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const linkKind = btn.getAttribute('data-toggle-link-kind') as ManagedKind;
        const linkName = btn.getAttribute('data-toggle-link-name') || '';
        const linkItem = getManagedItems(linkKind)[linkName];
        if (linkItem) {
          await toggleManagedWorldbookEntry(linkKind, linkName, linkItem.desc);
          void openLinksPanel(kind, name, true); // 原地刷新面板，不叠 Modal 2 栈
        }
      });
    });

    // 绑定折叠事件
    qsa('[data-collapse-group]').forEach(title => {
      title.addEventListener('click', () => {
        const kind = title.getAttribute('data-collapse-group');
        const content = qs(`[data-collapse-content="${kind}"]`);
        const icon = title.querySelector('.th-collapse-icon');
        if (content && icon) {
          const isCollapsed = (content as HTMLElement).style.display === 'none';
          (content as HTMLElement).style.display = isCollapsed ? 'block' : 'none';
          (icon as HTMLElement).style.transform = isCollapsed ? 'rotate(0deg)' : 'rotate(-90deg)';
        }
      });
    });
  }, 60);
}

export function bindManagedCardEvents(kind:ManagedKind, idPrefix:string) {
  const cfg = getStashKindCfg(kind);
  const grid=qs<HTMLElement>(`#${idPrefix}-grid`);
  if(!grid||grid.dataset.managedEventsBound==='true') return;
  grid.dataset.managedEventsBound='true';
  grid.addEventListener('click',async(e:Event)=>{
    // 标签色点：跳转到该标签筛选（在储藏间「全部」页点击时切到该卡所属子类别并带标签筛选，避免刷坏「全部」页）
    const dot=closestWithin<HTMLElement>(grid,e.target,'.th-card-tag-dot');
    if(dot){
      e.stopPropagation();
      const tagName=dot.getAttribute('data-jump-tag')||'';
      if(tagName){
        const cardEl = dot.closest('.th-managed-card') as HTMLElement | null;
        const cardKind = (cardEl?.getAttribute('data-managed-kind') || kind) as ManagedKind;
        if (grid.getAttribute('data-kind') === 'all') {
          openStashModal(cardKind, tagName);
          return;
        }
        setCurrentFilterTag(tagName);
        // 同步筛选栏 active 态
        qsa('.th-tag-filter-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.filterTag === tagName || b.dataset.filterTag === '__all__' && getCurrentFilterTag() === null);
        });
        rerenderManagedGrid(cardKind,idPrefix,(qs<HTMLInputElement>(`#${idPrefix}-search`)?.value||'').trim().toLowerCase());
      }
      return;
    }
    // 新 hover 工具栏按钮（th-card-act）
    const act=closestWithin<HTMLElement>(grid,e.target,'.th-card-act');
    if(act){
      e.stopPropagation();
      const card=act.closest('.th-managed-card') as HTMLElement|null;
      const name=card?.getAttribute('data-managed-name')||'';
      const desc=card?.getAttribute('data-managed-desc')||'';
      const cardKind=(card?.getAttribute('data-managed-kind')||kind) as ManagedKind;
      const cardCfg=getStashKindCfg(cardKind)||cfg;
      const actType=act.getAttribute('data-card-act');
      if(!name) return;
      switch(actType){
        case 'toggle':{
          const result=await toggleManagedWorldbookEntry(cardKind,name,desc);
          if(result!==null) rerenderManagedGrid(cardKind,idPrefixForKind(cardKind),(qs<HTMLInputElement>(`#${idPrefixForKind(cardKind)}-search`)?.value||'').trim().toLowerCase());
          break;
        }
        case 'links':
          void openLinksPanel(cardKind, name);
          break;
        case 'dispatch':{
          const cd = getCurrentStatusData();
          if (!cd) { toastr?.warning?.('当前没有角色数据，无法配发'); break; }
          const itemObj = getManagedItems(cardKind)[name];
          const itemInject = itemObj?.inject || '';
          const target = await thChoose({
            title: `快捷配发 · ${name}`,
            message: '选择要配发给谁：',
            options: [
              { value: 'user', label: '配发给主角', desc: '直接加入主角背包/技能/状态/穿着', primary: true },
              { value: 'npc', label: '配发给指定 NPC', desc: '从在场/名册 NPC 中挑选接收对象' },
            ],
          });
          if (target === 'user') {
            const userKey = getUserKey(cd);
            const basePath = dispatchBasePath(cardKind, userKey);
            if (basePath) {
              const payload = buildDispatchPayload(cardKind, desc, itemInject);
              commitAdd(basePath, name, payload, { onDuplicate: cardKind === 'stash-item' ? 'stack-qty' : 'overwrite' });
            }
          } else if (target === 'npc') {
            openAddToNpcPopover(cardKind, name, desc, itemInject, false);
          }
          break;
        }
        case 'edit':
          void openManagedEditModal(cardKind, name);
          break;
        case 'fav':
          toggleFavorite(cardKind, name);
          if (cardKind.startsWith('stash-') && getStatusStashAllTab()) openStashModal('all');
          else rerenderManagedGrid(cardKind,idPrefixForKind(cardKind),(qs<HTMLInputElement>(`#${idPrefixForKind(cardKind)}-search`)?.value||'').trim().toLowerCase());
          break;
        case 'copy':{
          const newName=copyManagedItem(cardKind, name);
          if(newName){
            toastr?.success?.(`已复制为「${newName}」`);
            if (cardKind.startsWith('stash-') && getStatusStashAllTab()) openStashModal('all');
            else rerenderManagedGrid(cardKind,idPrefixForKind(cardKind),(qs<HTMLInputElement>(`#${idPrefixForKind(cardKind)}-search`)?.value||'').trim().toLowerCase());
          }
          break;
        }
        case 'del':
          if(await thConfirm({title:`删除${cardCfg.label}`,message:`确定要删除${cardCfg.label}「${name}」吗？`,confirmText:'删除',danger:true})){
            setCurrentManagedItems(cardKind,getManagedItems(cardKind));
            deleteManagedItem(cardKind,name);
            // 删除后留在当前 tab：在"全部"tab 则刷新"全部"，否则留在该 kind（不跳回"全部"）
            if(cardKind.startsWith('stash-')) openStashModal(getStatusStashAllTab() ? 'all' : cardKind);
            else void openManagedModal(cardKind);
          }
          break;
      }
      return;
    }
    // 兼容旧结构：.th-managed-state 按钮
    const toggle=closestWithin<HTMLElement>(grid,e.target,'.th-managed-state');
    if(toggle){
      e.stopPropagation();
      const name=toggle.getAttribute('data-managed-toggle')||'';
      const card=toggle.closest('.th-managed-card') as HTMLElement|null;
      const desc=card?.getAttribute('data-managed-desc')||'';
      if(name){
        const result=await toggleManagedWorldbookEntry(kind,name,desc);
        if(result!==null) rerenderManagedGrid(kind,idPrefix,(qs<HTMLInputElement>(`#${idPrefix}-search`)?.value||'').trim().toLowerCase());
      }
      return;
    }
    // 兼容旧结构：.th-loc-delete 按钮
    const del=closestWithin<HTMLElement>(grid,e.target,'.th-loc-delete');
    if(del){
      e.stopPropagation();
      const name=del.getAttribute('data-managed-del')||'';
      const card=del.closest('.th-managed-card') as HTMLElement|null;
      const cardKind=(card?.getAttribute('data-managed-kind')||kind) as ManagedKind;
      const cardCfg=getStashKindCfg(cardKind)||cfg;
      if(name&&await thConfirm({title:`删除${cardCfg.label}`,message:`确定要删除${cardCfg.label}「${name}」吗？`,confirmText:'删除',danger:true})){
        setCurrentManagedItems(cardKind,getManagedItems(cardKind));
        deleteManagedItem(cardKind,name);
        if(cardKind.startsWith('stash-')) openStashModal(getStatusStashAllTab() ? 'all' : cardKind);
        else void openManagedModal(cardKind);
      }
      return;
    }
    // 点卡片空白处 → 编辑
    const card=closestWithin<HTMLElement>(grid,e.target,'.th-managed-card');
    if(!card) return;
    const name=card.getAttribute('data-managed-name')||'';
    if(!name) return;
    // 从卡片 data 属性读 kind（支持"全部"tab 混合 kind）
    const cardKind=(card.getAttribute('data-managed-kind')||kind) as ManagedKind;
    void openManagedEditModal(cardKind, name);
  });
  grid.addEventListener('mouseover',(e:MouseEvent)=>{
    const card=enteredWithin<HTMLElement>(grid,e,'.th-managed-card');
    if(!card) return;
    const cardKind=(card.getAttribute('data-managed-kind')||kind) as ManagedKind;
    showLocHover(card,card.getAttribute('data-managed-name')||'',card.getAttribute('data-managed-desc')||'',cardKind);
  });
  grid.addEventListener('mouseout',(e:MouseEvent)=>{
    if(leftWithin(grid,e,'.th-managed-card')) hideLocHover();
  });
}
// ================================================================
//  Managed Item 编辑 Modal
// ================================================================
// 辅助函数：获取世界书条目详情 HTML
async function renderWorldbookEntryDetails(kind: ManagedKind, name: string): Promise<string> {
  const cfg = getStashKindCfg(kind);
  let detailsHtml = '';

  try {
    const books = getCharWorldbookList();
    for (const book of books) {
      const entries = await safeGetWorldbook(book);
      const matchingEntries = entries.filter(e => e.name.startsWith(cfg.prefix) && e.name.slice(cfg.prefix.length).trim() === name);
      for (const entry of matchingEntries) {
        const strategyType = entry.strategy?.type || 'constant';
        const isEnabled = entry.enabled;
        const insertionType = entry.position?.type || 'after_character_definition';
        const insertionDepth = entry.position?.depth ?? 4;

        const strategyLabel = strategyType === 'constant' ? '常量（蓝灯）' : strategyType === 'vectorized' ? '向量（紫灯）' : '关键词（绿灯）';
        const strategyColor = strategyType === 'constant' ? 'var(--sky)' : strategyType === 'vectorized' ? 'var(--lav)' : 'var(--mint)';
        const insertionLabel = positionLabel(insertionType);

        detailsHtml += `
          <div class="th-bound-entry-card" style="margin-top:8px;padding:10px 12px;background:var(--bg3);border-radius:8px;border:1px solid var(--dv2)">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
              <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${isEnabled ? strategyColor : 'var(--tx3)'}"></span>
              <span style="font-weight:600;color:var(--tx)">${esc(entry.name)}</span>
              <span style="font-size:11px;color:var(--lav);margin-left:auto"><i class="fa-solid fa-book"></i> ${esc(book)}</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;font-size:12px">
              <div style="color:var(--tx2)"><i class="fa-solid fa-lightbulb" style="color:${strategyColor};width:14px"></i> ${strategyLabel}</div>
              <div style="color:var(--tx2)"><i class="fa-solid fa-location-crosshairs" style="color:var(--lav);width:14px"></i> ${insertionLabel}</div>
              <div style="color:var(--tx2)"><i class="fa-solid fa-layer-group" style="color:var(--pink);width:14px"></i> 深度: ${insertionDepth}</div>
              <div style="color:var(--tx2)"><i class="fa-solid fa-power-off" style="color:${isEnabled ? 'var(--mint)' : 'var(--tx3)'};width:14px"></i> ${isEnabled ? '已开启' : '已关闭'}</div>
            </div>
          </div>
        `;
      }
    }
  } catch (e) {
    console.warn('[此间天地] 加载世界书条目详情失败', e);
  }

  return detailsHtml;
}

// 主 modal 状态快照（编辑返回时恢复）
let mainModalSnapshot: { scrollTop: number; filterTag: string | null; searchTerm: string; kind: ManagedKind; showRecent: boolean; showFav: boolean; sortMode: string } | null = null;
function restoreMainModalState() {
  if (!mainModalSnapshot) return;
  const { scrollTop, filterTag, searchTerm, kind, showRecent, showFav, sortMode } = mainModalSnapshot;
  const idPrefix = idPrefixForKind(kind);
  // 若当前处于储藏间「全部」视图，走 openStashModal('all') 重绘，绝不用单类桶刷掉「全部」平铺视图
  if (kind.startsWith('stash-') && getStatusStashAllTab()) {
    openStashModal('all');
    if (searchTerm) {
      const searchInput = qs<HTMLInputElement>(`#${idPrefix}-search`);
      if (searchInput) { searchInput.value = searchTerm; searchInput.dispatchEvent(new Event('input')); }
    }
    const modalBody = qs('.th-modal-body');
    if (modalBody) setTimeout(() => { modalBody.scrollTop = scrollTop; }, 50);
    mainModalSnapshot = null;
    return;
  }
  // 恢复筛选和排序
  setCurrentFilterTag(filterTag);
  showRecentOnly[kind] = showRecent;
  showFavOnly[kind] = showFav;
  saveSortMode(kind, sortMode as SortMode);
  // 恢复搜索框
  const searchInput = qs<HTMLInputElement>(`#${idPrefix}-search`);
  if (searchInput) searchInput.value = searchTerm;
  // 重绘
  const grid = qs(`#${idPrefix}-grid`);
  if (grid) grid.innerHTML = renderManagedBuckets(kind, idPrefix, searchTerm.trim().toLowerCase());
  bindManagedCardEvents(kind, idPrefix);
  bindCollapseToggleEvents(kind, idPrefix);
  // 更新按钮状态
  qsa('.th-tag-filter-btn[data-filter-tag]').forEach(b => {
    const ft = b.getAttribute('data-filter-tag') || '';
    if (ft === '__all__') b.classList.toggle('active', getCurrentFilterTag() === null);
    else if (ft === '__none__') b.classList.toggle('active', getCurrentFilterTag() === '');
    else b.classList.toggle('active', getCurrentFilterTag() === ft);
  });
  qs('[data-recent-toggle]')?.classList.toggle('active', showRecent);
  qs('[data-fav-toggle]')?.classList.toggle('active', showFav);
  // 恢复滚动
  requestAnimationFrame(() => {
    const bodyEl = qs<HTMLElement>('.th-modal-body');
    if (bodyEl) bodyEl.scrollTop = scrollTop;
  });
  mainModalSnapshot = null;
}

// ==================== 储藏间配发辅助 ====================
// kind → 配发变量字段名。仅 4 个固定 stash kind 有对应字段；其余返回 null（调用方 return/continue）。
function dispatchFieldFor(kind: ManagedKind): string | null {
  switch (kind) {
    case 'stash-item': return '拥有物品';
    case 'stash-skill': return '拥有技能';
    case 'stash-status': return '状态';
    case 'stash-clothing': return '当前穿着衣物';
    default: return null;
  }
}
// ownerPrefix = userKey 或 `NPC.${npcName}`；返回 `${ownerPrefix}.${field}`，无对应字段时 null。
function dispatchBasePath(kind: ManagedKind, ownerPrefix: string): string | null {
  const field = dispatchFieldFor(kind);
  return field ? `${ownerPrefix}.${field}` : null;
}
// 解析结构化 payload（新格式 desc 是 JSON）；解析失败则按旧格式纯文本兜底重建。inject 为空时用默认模板。
function buildDispatchPayload(kind: ManagedKind, desc: string, _inject?: string): Record<string, any> {
  let payload: Record<string, any> | null = null;
  try {
    const parsed = JSON.parse(desc);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) payload = { ...parsed };
  } catch { /* 旧格式 desc 是纯文本，下面兜底 */ }
  if (!payload) {
    const addKind: AddKind = kind === 'stash-item' ? 'item' : kind === 'stash-skill' ? 'skill' : kind === 'stash-status' ? 'status' : 'clothing';
    payload = { ...getDefaultEntry(addKind) };
    if (addKind === 'item' || addKind === 'skill') payload['简介'] = desc;
    else if (addKind === 'status') payload['效果'] = desc;
    else if (addKind === 'clothing') payload['外观详情'] = desc;
  }
  // 严禁把未在 V2 MVU schema 定义的 inject 模板写入 stat_data
  delete payload['inject'];
  return payload;
}

async function openManagedEditModal(kind: ManagedKind, name: string) {
  const isStash = kind.startsWith('stash-');
  const cfg = isStash ? getStashKindCfg(kind) : MANAGED_CFG[kind];
  // 对于 stash kind，确保 currentManagedItems 已加载（从"全部"tab点击时可能没预加载）
  if (isStash && Object.keys(getCurrentManagedItems(kind)).length === 0) {
    setCurrentManagedItems(kind, getManagedItems(kind));
  }
  const items = getCurrentManagedItems(kind);
  const item = items[name];
  if (!item) return;

  // 保存主 modal 状态快照（返回时恢复）
  const idPrefix = idPrefixForKind(kind);
  const modalBody = qs<HTMLElement>('.th-modal-body');
  mainModalSnapshot = {
    scrollTop: modalBody?.scrollTop || 0,
    filterTag: getCurrentFilterTag(),
    searchTerm: (qs<HTMLInputElement>(`#${idPrefix}-search`)?.value || ''),
    kind,
    showRecent: !!showRecentOnly[kind],
    showFav: !!showFavOnly[kind],
    sortMode: loadSortMode(kind),
  };

  const currentInject = item.inject || '';
  const defaultInject = cfg.defaultInject;
  const isFixedStash = STASH_FIXED_KINDS.includes(kind);

  // 预加载世界书绑定条目详情
  let boundEntriesHtml = '';
  if (cfg.bindsWorldbook) {
    boundEntriesHtml = await renderWorldbookEntryDetails(kind, name);
  }

  // 储藏间 4 固定类：将 JSON 字符串解析为结构化表单字段（隐藏同步到 data-edit-field="desc"，彻底告别裸改 JSON）
  let structuredStashObj: Record<string, any> | null = null;
  let structuredStashHtml = '';
  if (isFixedStash) {
    try {
      const parsed = JSON.parse(item.desc || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) structuredStashObj = parsed;
    } catch { /* 非 JSON 旧数据保持普通文本框 */ }
  }
  if (structuredStashObj) {
    const fieldOrder: Record<string, string[]> = {
      'stash-item': ['数量', '简介', '效果', '评价'],
      'stash-skill': ['等级', '简介', '效果', '评价'],
      'stash-status': ['效果', '来源', '持续时间'],
      'stash-clothing': ['穿着部位', '穿着情况', '破损状态', '外观详情', '衣物状态', '评价'],
    };
    const longSet = new Set(['简介', '效果', '评价', '外观详情', '衣物状态']);
    const enumMap: Record<string, string[]> = {
      '穿着情况': ['穿着', '脱下'],
      '破损状态': ['完好无缺', '轻微破损', '中度破损', '严重破坏'],
    };
    const keys = Array.from(new Set([...(fieldOrder[kind] || []), ...Object.keys(structuredStashObj)]));
    structuredStashHtml = `<div class="th-stash-struct-fields" style="display:grid;gap:8px">` + keys.map(fk => {
      const v = structuredStashObj![fk] ?? '';
      const isNum = (kind === 'stash-item' && fk === '数量') || (kind === 'stash-skill' && fk === '等级');
      let ctrl: string;
      if (enumMap[fk]) {
        ctrl = `<select class="th-edit-select th-stash-sf" data-stash-sf="${escAttr(fk)}">${enumMap[fk].map(o => `<option value="${escAttr(o)}"${String(v) === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
      } else if (longSet.has(fk)) {
        ctrl = `<textarea class="th-edit-textarea th-stash-sf" data-stash-sf="${escAttr(fk)}" rows="2">${esc(String(v))}</textarea>`;
      } else {
        ctrl = `<input class="th-edit-input th-stash-sf" data-stash-sf="${escAttr(fk)}" type="${isNum ? 'number' : 'text'}" value="${escAttr(String(v))}">`;
      }
      return `<div><div class="th-modal-label" style="font-size:11.5px;margin-bottom:3px">${esc(fk)}</div>${ctrl}</div>`;
    }).join('') + `</div>`;
  }

  const h = `
    <div class="th-managed-edit-modal" data-kind="${kind}" data-name="${escAttr(name)}">
      <div class="th-modal-section">
        <div class="th-modal-label">名称</div>
        <input class="th-edit-input" data-edit-field="name" value="${escAttr(name)}">
      </div>
      <div class="th-modal-section">
        <div class="th-modal-label">${structuredStashHtml ? '结构化属性' : '简介'} <button class="th-btn-sm th-btn-edit-ai-rewrite" type="button" title="用 AI 润色或重新生成简介" style="margin-left:8px;padding:1px 8px;font-size:11px"><i class="fa-solid fa-wand-magic-sparkles"></i> AI 润色改写</button></div>
        ${structuredStashHtml}
        <textarea class="th-edit-textarea" data-edit-field="desc" rows="3"${structuredStashHtml ? ' style="display:none"' : ''}>${esc(item.desc)}</textarea>
      </div>
      <div class="th-modal-section">
        <div class="th-modal-label">标签</div>
        <div class="th-links-edit-chips" style="max-height:120px;overflow-y:auto">
          ${(() => {
            const allTags = loadTags();
            const kindTags = allTags[kind] || {};
            const tagNames = Object.keys(kindTags);
            if (tagNames.length === 0) return '<span style="font-size:12px;color:var(--tx3)">暂无标签，请先在标签管理中创建</span>';
            return tagNames.map(tagName => {
              const tag = kindTags[tagName];
              const isChecked = item.tags && item.tags.includes(tagName);
              return `<label class="th-links-edit-chip">
                <input type="checkbox" data-edit-tag="${escAttr(tagName)}" ${isChecked ? 'checked' : ''}>
                <span class="th-tag-color-swatch" style="background:var(--${tag.color});width:12px;height:12px;flex-shrink:0"></span>
                ${esc(tagName)}
              </label>`;
            }).join('');
          })()}
        </div>
      </div>
      <div class="th-modal-section">
        <div class="th-modal-label th-modal-label-with-btn">
          注入模板
          <button class="th-btn-sm th-inject-default-btn" type="button">
            <i class="fa-solid fa-clipboard"></i> 插入默认模板
          </button>
        </div>
        <textarea class="th-edit-textarea" data-edit-field="inject" rows="3" placeholder="${escAttr(defaultInject)}">${esc(currentInject)}</textarea>
        <div class="th-inject-tokens">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <span style="font-weight:600;font-size:12px;color:var(--tx2)">可用 token</span>
            <div style="display:flex;gap:4px">
              <button class="th-btn-xs th-token-import" type="button" title="导入token"><i class="fa-solid fa-upload"></i></button>
              <button class="th-btn-xs th-token-export" type="button" title="导出token"><i class="fa-solid fa-download"></i></button>
              <button class="th-btn-xs th-token-add" type="button" title="新建token"><i class="fa-solid fa-plus"></i></button>
            </div>
          </div>
          <div class="th-token-list" id="th-token-list">
            <!-- token 列表由 JS 动态渲染 -->
          </div>
        </div>
      </div>
      ${cfg.bindsWorldbook ? `
      <div class="th-links-edit-section">
        <div class="th-modal-label">关联卡片</div>
        <div class="th-links-edit-grid">
          <div class="th-links-edit-group">
            <div class="th-links-edit-group-title" data-link-group="location">
              <i class="fa-solid fa-chevron-down th-links-collapse-icon"></i>
              📍 关联地点
            </div>
            <div class="th-links-edit-chips" data-link-chips="location">
              ${Object.keys(getManagedItems('location')).map(locName => `
                <label class="th-links-edit-chip">
                  <input type="checkbox" data-link-kind="location" data-link-name="${escAttr(locName)}" ${(item.links?.locations || []).includes(locName) ? 'checked' : ''} ${locName === name && kind === 'location' ? 'disabled' : ''}>
                  ${esc(locName)}
                </label>
              `).join('') || '<span style="font-size:12px;color:var(--tx3)">暂无地点</span>'}
            </div>
          </div>
          <div class="th-links-edit-group">
            <div class="th-links-edit-group-title" data-link-group="event">
              <i class="fa-solid fa-chevron-down th-links-collapse-icon"></i>
              📅 关联事件
            </div>
            <div class="th-links-edit-chips" data-link-chips="event">
              ${Object.keys(getManagedItems('event')).map(evtName => `
                <label class="th-links-edit-chip">
                  <input type="checkbox" data-link-kind="event" data-link-name="${escAttr(evtName)}" ${(item.links?.events || []).includes(evtName) ? 'checked' : ''} ${evtName === name && kind === 'event' ? 'disabled' : ''}>
                  ${esc(evtName)}
                </label>
              `).join('') || '<span style="font-size:12px;color:var(--tx3)">暂无事件</span>'}
            </div>
          </div>
          <div class="th-links-edit-group">
            <div class="th-links-edit-group-title" data-link-group="dlc">
              <i class="fa-solid fa-chevron-down th-links-collapse-icon"></i>
              📦 关联 DLC
            </div>
            <div class="th-links-edit-chips" data-link-chips="dlc">
              ${Object.keys(getManagedItems('dlc')).map(dlcName => `
                <label class="th-links-edit-chip">
                  <input type="checkbox" data-link-kind="dlc" data-link-name="${escAttr(dlcName)}" ${(item.links?.dlcs || []).includes(dlcName) ? 'checked' : ''} ${dlcName === name && kind === 'dlc' ? 'disabled' : ''}>
                  ${esc(dlcName)}
                </label>
              `).join('') || '<span style="font-size:12px;color:var(--tx3)">暂无 DLC</span>'}
            </div>
          </div>
        </div>
      </div>
      ` : ''}
      <div class="th-modal-section th-managed-state-section" style="${cfg.bindsWorldbook ? '' : 'display:none'}">
        <div class="th-modal-label">世界书绑定</div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <span style="font-size:13px">绑定状态：<span class="th-managed-state-text" style="color:${managedEntryStates[kind]?.[name]?.bound ? 'var(--mint)' : 'var(--tx3)'}">${managedEntryStates[kind]?.[name]?.bound ? '已绑定' : '未绑定'}</span></span>
          <span style="font-size:13px">启用状态：<span class="th-managed-state-text th-managed-enabled-text" style="color:${managedEntryStates[kind]?.[name]?.enabled ? 'var(--mint)' : 'var(--tx3)'}">${managedEntryStates[kind]?.[name]?.enabled ? '已开启' : '未开启'}</span></span>
        </div>
        ${managedEntryStates[kind]?.[name]?.worldbookNames?.length ? `<div style="font-size:12px;color:var(--tx2);margin-bottom:8px"><i class="fa-solid fa-book" style="color:var(--lav)"></i> 世界书：${esc(managedEntryStates[kind][name].worldbookNames.join(', '))}</div>` : ''}
        ${boundEntriesHtml || '<div style="font-size:12px;color:var(--tx2);padding:8px 12px;background:var(--bg3);border-radius:6px">未找到绑定的世界书条目</div>'}
        <div style="display:flex;align-items:center;gap:8px;margin-top:12px">
          <button class="th-btn-sm th-btn-toggle-state" type="button">
            <i class="fa-solid fa-power-off"></i> ${managedEntryStates[kind]?.[name]?.enabled ? '关闭' : '开启'}
          </button>
        </div>
        <div class="th-worldbook-hint" style="margin-top:12px;font-size:12px;color:var(--tx2);background:var(--bg3);padding:10px 14px;border-radius:8px;border-left:3px solid var(--lav)">
          <div style="font-weight:600;color:var(--lav);margin-bottom:4px"><i class="fa-solid fa-info-circle"></i> 世界书条目格式说明</div>
          <div>• 条目名称格式：<code style="background:var(--bg2);padding:2px 6px;border-radius:4px;color:var(--tx)">[${esc(cfg.label)}]${esc(name)}</code></div>
          <div>• 例如：<code style="background:var(--bg2);padding:2px 6px;border-radius:4px;color:var(--tx)">[地点]森林入口</code>、<code style="background:var(--bg2);padding:2px 6px;border-radius:4px;color:var(--tx)">[事件]月圆之夜</code></div>
          <div>• 绑定成功后可通过"开启/关闭"按钮控制该世界书条目是否生效</div>
        </div>
      </div>
      ${isStash && isFixedStash ? `
      <div class="th-modal-section th-stash-dispatch-section">
        <div class="th-modal-label">配发</div>
        <div class="th-stash-dispatch-btns">
          <button class="th-btn-sm th-btn-add-to-user" type="button"><i class="fa-solid fa-user"></i> 添加给 user</button>
          <button class="th-btn-sm th-btn-add-to-npc" type="button"><i class="fa-solid fa-users"></i> 添加给 NPC...</button>
        </div>
      </div>
      ` : ''}
      <div class="th-edit-actions">
        <button class="th-btn-sm th-btn-edit-save" type="button"><i class="fa-solid fa-floppy-disk"></i> 保存</button>
        <button class="th-btn-sm th-btn-edit-send" type="button"><i class="fa-solid fa-paper-plane"></i> 发送</button>
        <button class="th-btn-sm th-btn-edit-export-wb" type="button" title="把此卡片导出为世界书条目"><i class="fa-solid fa-file-export"></i> 导出条目</button>
        <button class="th-btn-sm th-btn-edit-lock" type="button" title="锁定后 AI 注入会跳过此卡片，防止被覆盖"><i class="fa-solid fa-${item.locked ? 'lock' : 'lock-open'}"></i> ${item.locked ? '已锁定' : '锁定'}</button>
        <button class="th-btn-sm th-btn-edit-cancel" type="button" style="margin-left:auto"><i class="fa-solid fa-xmark"></i> 取消</button>
      </div>
    </div>
  `;

  let editDraft: { name: string; desc: string; inject: string; tags: string[]; links?: { locations: string[]; events: string[]; dlcs: string[] } } | null = null;
  const readCustomTokens = (): string[] => {
    try {
      const parsed = JSON.parse(localStorage.getItem('_th_custom_tokens') || '[]');
      return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
    } catch { return []; }
  };

  function bindEditModalEvents() {
    const modal = qs('.th-managed-edit-modal');
    if (!modal) { console.warn('[openManagedEditModal] .th-managed-edit-modal not found'); return; }

    const hydrateStructuredFieldsFromDesc = (rawJson: string) => {
      if (!structuredStashObj) return;
      try {
        const parsed = JSON.parse(rawJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.assign(structuredStashObj, parsed);
          qsa<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('.th-stash-sf').forEach(el => {
            const fk = el.getAttribute('data-stash-sf') || '';
            if (!fk || !(fk in parsed)) return;
            el.value = parsed[fk] == null ? '' : String(parsed[fk]);
          });
        }
      } catch { /* 非 JSON 时保留文本域原文 */ }
    };

    // 若从子弹窗（如 AI 重写）revive 返回，回填暂存草稿
    if (editDraft) {
      const nEl = qs<HTMLInputElement>('input[data-edit-field="name"]');
      const dEl = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
      const iEl = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');
      if (nEl) nEl.value = editDraft.name;
      if (dEl) dEl.value = editDraft.desc;
      hydrateStructuredFieldsFromDesc(editDraft.desc);
      if (iEl) iEl.value = editDraft.inject;
      qsa<HTMLInputElement>('input[data-edit-tag]').forEach(cb => {
        cb.checked = editDraft!.tags.includes(cb.getAttribute('data-edit-tag') || '');
      });
      if (editDraft.links) {
        const lk = editDraft.links;
        qsa<HTMLInputElement>('input[data-link-kind="location"]').forEach(cb => { cb.checked = lk.locations.includes(cb.getAttribute('data-link-name') || ''); });
        qsa<HTMLInputElement>('input[data-link-kind="event"]').forEach(cb => { cb.checked = lk.events.includes(cb.getAttribute('data-link-name') || ''); });
        qsa<HTMLInputElement>('input[data-link-kind="dlc"]').forEach(cb => { cb.checked = lk.dlcs.includes(cb.getAttribute('data-link-name') || ''); });
      }
      editDraft = null;
    }

    // 关联分组折叠功能（默认折叠由 CSS 负责：.th-links-edit-chips 默认 display:none，
    // .th-links-collapse-icon 默认 rotate(-90deg)。这里只处理点击展开/收起，不再用 JS
    // 延迟隐藏，避免打开 modal 时先闪一下全部内容再折叠。）
    qsa('.th-links-edit-group-title').forEach(titleEl => {
      titleEl.addEventListener('click', () => {
        const group = titleEl.getAttribute('data-link-group');
        const chipsEl = qs(`[data-link-chips="${group}"]`);
        const iconEl = titleEl.querySelector('.th-links-collapse-icon');
        if (chipsEl && iconEl) {
          const isCollapsed = (chipsEl as HTMLElement).style.display === 'none' || !(chipsEl as HTMLElement).style.display;
          (chipsEl as HTMLElement).style.display = isCollapsed ? 'flex' : 'none';
          (iconEl as HTMLElement).style.transform = isCollapsed ? 'rotate(0deg)' : 'rotate(-90deg)';
        }
      });
    });

    // 渲染 token 列表（内置 + 自定义）
    function renderTokenList() {
      const tokenListEl = qs('#th-token-list');
      if (!tokenListEl) return;
      const builtInTokens = ['{{name}}', '{{desc}}', '{{user}}', '{{char}}'];
      const customTokens = readCustomTokens();
      const allTokens = [...builtInTokens, ...customTokens];
      tokenListEl.innerHTML = allTokens.map(token => {
        const isBuiltIn = builtInTokens.includes(token);
        const deleteBtn = isBuiltIn ? '' : `<i class="fa-solid fa-times th-token-delete" title="删除token" style="font-size:9px;cursor:pointer;opacity:0.7;margin-left:2px"></i>`;
        return `<span class="th-token" data-token="${escAttr(token)}" title="${isBuiltIn ? '点击插入' : '点击插入，双击编辑'}">${esc(token)}${deleteBtn}</span>`;
      }).join('');

      // 重新绑定所有 token 事件
      bindTokenEvents();
    }

    // 绑定 token 相关事件
    function bindTokenEvents() {
      // Token 点击插入
      qsa('.th-token').forEach(tokenEl => {
        tokenEl.addEventListener('click', (e) => {
          // 如果点击的是删除按钮，不插入
          if ((e.target as HTMLElement).closest('.th-token-delete')) return;
          const tokenText = tokenEl.getAttribute('data-token') || '';
          const injectTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');
          if (injectTextarea && tokenText) {
            const start = injectTextarea.selectionStart;
            const end = injectTextarea.selectionEnd;
            const text = injectTextarea.value;
            injectTextarea.value = text.substring(0, start) + tokenText + text.substring(end);
            injectTextarea.focus();
            injectTextarea.selectionStart = injectTextarea.selectionEnd = start + tokenText.length;
          }
        });
      });

      // 删除自定义 token
      qsa('.th-token-delete').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const tokenEl = (btn as HTMLElement).closest('.th-token') as HTMLElement | null;
          if (!tokenEl) return;
          const tokenText = tokenEl.getAttribute('data-token') || '';
          if (await thConfirm({ title: '删除 token', message: `要把自定义 token「${tokenText}」这一页轻轻撕掉吗？`, confirmText: '删除', danger: true })) {
            const customTokens = readCustomTokens();
            const filtered = customTokens.filter((t: string) => t !== tokenText);
            localStorage.setItem('_th_custom_tokens', JSON.stringify(filtered));
            toastr?.success?.(`已删除 token：${tokenText}`);
            renderTokenList();
          }
        });
      });

      // 编辑 token（双击编辑）
      qsa('.th-token').forEach(tokenEl => {
        tokenEl.addEventListener('dblclick', async () => {
          const oldToken = tokenEl.getAttribute('data-token') || '';
          if (['{{name}}', '{{desc}}', '{{user}}', '{{char}}'].includes(oldToken)) {
            toastr?.warning?.('内置 token 不可编辑');
            return;
          }
          const newToken = await thPrompt({ title: '编辑 token', value: oldToken, placeholder: '{{变量名}}' });
          if (newToken && newToken.trim() && newToken.trim() !== oldToken) {
            const trimmed = newToken.trim();
            if (!trimmed.startsWith('{{') || !trimmed.endsWith('}}')) {
              toastr?.warning?.('token 格式必须为 {{变量名}}');
              return;
            }
            const customTokens = readCustomTokens();
            const idx = customTokens.indexOf(oldToken);
            if (idx >= 0) {
              customTokens[idx] = trimmed;
              localStorage.setItem('_th_custom_tokens', JSON.stringify(customTokens));
              toastr?.success?.(`已更新 token：${trimmed}`);
              renderTokenList();
            }
          }
        });
      });
    }

    // 初始渲染 token 列表
    renderTokenList();

    // 新建自定义 token 按钮
    qs('.th-token-add')?.addEventListener('click', async () => {
      const tokenName = await thPrompt({ title: '新建自定义 token', message: '格式必须为 {{变量名}}', value: '{{newVar}}' });
      if (tokenName && tokenName.trim()) {
        const trimmed = tokenName.trim();
        if (!trimmed.startsWith('{{') || !trimmed.endsWith('}}')) {
          toastr?.warning?.('token 格式必须为 {{变量名}}');
          return;
        }
        // 保存到 localStorage
        const customTokens = readCustomTokens();
        if (!customTokens.includes(trimmed)) {
          customTokens.push(trimmed);
          localStorage.setItem('_th_custom_tokens', JSON.stringify(customTokens));
          toastr?.success?.(`已添加自定义 token：${trimmed}`);
          renderTokenList();
        } else {
          toastr?.warning?.('该 token 已存在');
        }
      }
    });

    // 导出 token
    qs('.th-token-export')?.addEventListener('click', () => {
      const customTokens = readCustomTokens();
      const allTokens = ['{{name}}', '{{desc}}', '{{user}}', '{{char}}', ...customTokens];
      const blob = new Blob([allTokens.join('\n')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = __doc.createElement('a');
      a.href = url;
      a.download = 'tokens_' + new Date().toISOString().slice(0, 10) + '.txt';
      __doc.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }, 1500);
      toastr?.success?.(`已导出 ${allTokens.length} 个 token`);
    });

    // 导入 token
    qs('.th-token-import')?.addEventListener('click', () => {
      const input = __doc.createElement('input');
      input.type = 'file';
      input.accept = '.txt';
      input.onchange = (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const text = ev.target?.result as string;
          const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && l.startsWith('{{') && l.endsWith('}}'));
          if (lines.length === 0) {
            toastr?.warning?.('未找到有效的 token 格式');
            return;
          }
          const customTokens = readCustomTokens();
          let added = 0;
          for (const t of lines) {
            if (!customTokens.includes(t) && !['{{name}}', '{{desc}}', '{{user}}', '{{char}}'].includes(t)) {
              customTokens.push(t);
              added++;
            }
          }
          localStorage.setItem('_th_custom_tokens', JSON.stringify(customTokens));
          toastr?.success?.(`成功导入 ${added} 个新 token`);
          renderTokenList();
        };
        reader.readAsText(file, 'utf-8');
      };
      input.click();
    });

    // 插入默认模板按钮
    qs('.th-inject-default-btn')?.addEventListener('click', () => {
      const injectTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');
      if (injectTextarea) {
        injectTextarea.value = defaultInject;
        injectTextarea.focus();
      }
    });

    // 取消按钮
    qs('.th-btn-edit-cancel')?.addEventListener('click', () => {
      closeModal2();
      restoreMainModalState();
    });

    // 锁定/解锁开关（锁定后 AI 注入跳过此卡片；同步更新闭包 item.locked 防止保存时被旧值覆盖）
    qs('.th-btn-edit-lock')?.addEventListener('click', function (this: HTMLElement) {
      const locked = toggleLock(kind, name);
      item.locked = locked;
      const icon = this.querySelector('i');
      if (icon) icon.className = `fa-solid fa-${locked ? 'lock' : 'lock-open'}`;
      this.innerHTML = `<i class="fa-solid fa-${locked ? 'lock' : 'lock-open'}"></i> ${locked ? '已锁定' : '锁定'}`;
      toastr?.info?.(locked ? '已锁定，AI 注入将跳过此卡片' : '已解锁');
    });
    // 导出为世界书条目
    qs('.th-btn-edit-export-wb')?.addEventListener('click', () => {
      openExportToWorldbookModal(kind, [name]);
    });

    // 收集关联选择
    function collectLinksSelection(): { locations: string[]; events: string[]; dlcs: string[] } {
      const locChecks = qsa<HTMLInputElement>('input[data-link-kind="location"]:checked');
      const evtChecks = qsa<HTMLInputElement>('input[data-link-kind="event"]:checked');
      const dlcChecks = qsa<HTMLInputElement>('input[data-link-kind="dlc"]:checked');
      return {
        locations: Array.from(locChecks).map(c => c.getAttribute('data-link-name') || '').filter(Boolean),
        events: Array.from(evtChecks).map(c => c.getAttribute('data-link-name') || '').filter(Boolean),
        dlcs: Array.from(dlcChecks).map(c => c.getAttribute('data-link-name') || '').filter(Boolean),
      };
    }

    // 双向同步关联：A 添加关联到 B → B 也自动添加对 A 的关联；A 取消关联 → B 也取消对 A 的关联
    // 薄包装模块级 syncBidirLink helper；改名时先解旧名关联、再建新名关联
    function syncBidirectionalLinks(targetName: string, newLinks: { locations: string[]; events: string[]; dlcs: string[] }) {
      const oldLinks = item.links || { locations: [], events: [], dlcs: [] };
      if (targetName !== name) {
        syncBidirLink(kind, name, { locations: [], events: [], dlcs: [] }, oldLinks);
        syncBidirLink(kind, targetName, newLinks, { locations: [], events: [], dlcs: [] });
      } else {
        syncBidirLink(kind, name, newLinks, oldLinks);
      }
    }

    // AI 润色改写（合并原「AI 润色」与「AI 重写」）：支持填入编辑框或直接保存卡片。
    qs('.th-btn-edit-ai-rewrite')?.addEventListener('click', () => {
      const nameInput = qs<HTMLInputElement>('input[data-edit-field="name"]');
      const descTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
      const injectTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');
      const curDesc = descTextarea?.value || '';
      editDraft = {
        name: nameInput?.value ?? name,
        desc: curDesc,
        inject: injectTextarea?.value ?? currentInject,
        tags: Array.from(qsa<HTMLInputElement>('input[data-edit-tag]:checked')).map(c => c.getAttribute('data-edit-tag') || '').filter(Boolean),
        links: cfg.bindsWorldbook ? collectLinksSelection() : undefined,
      };
      openRefineModal(kind, name, {
        curDesc,
        onApplyDraft: (text) => {
          if (editDraft) editDraft.desc = text;
          const ta = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
          if (ta) { ta.value = text; ta.dispatchEvent(new Event('input')); }
          hydrateStructuredFieldsFromDesc(text);
        },
        onSaved: () => { restoreMainModalState(); },
      });
    });

    // 储藏间结构化表单 → 实时回写隐藏的 desc JSON 文本框
    if (structuredStashObj) {
      const syncStructuredDesc = () => {
        const nextObj: Record<string, any> = { ...structuredStashObj };
        qsa<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('.th-stash-sf').forEach(el => {
          const fk = el.getAttribute('data-stash-sf') || '';
          if (!fk) return;
          if ((kind === 'stash-item' && fk === '数量') || (kind === 'stash-skill' && fk === '等级')) {
            const n = Number(el.value);
            nextObj[fk] = Number.isFinite(n) ? n : 1;
          } else {
            nextObj[fk] = el.value;
          }
        });
        const descTa = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
        if (descTa) descTa.value = JSON.stringify(nextObj);
      };
      qsa('.th-stash-sf').forEach(el => {
        el.addEventListener('input', syncStructuredDesc);
        el.addEventListener('change', syncStructuredDesc);
      });
    }

    // 保存按钮
    qs('.th-btn-edit-save')?.addEventListener('click', async () => {
      const nameInput = qs<HTMLInputElement>('input[data-edit-field="name"]');
      const descTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
      const injectTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');

      const newName = nameInput?.value?.trim() || '';
      const newDesc = descTextarea?.value?.trim() || '';
      const newInject = injectTextarea?.value?.trim() || '';
      const newLinks = cfg.bindsWorldbook ? collectLinksSelection() : undefined;
      // 收集标签复选框
      const tagChecks = qsa<HTMLInputElement>('input[data-edit-tag]:checked');
      const newTags = Array.from(tagChecks).map(c => c.getAttribute('data-edit-tag') || '').filter(Boolean);

      if (!newName) { toastr?.warning?.('请输入名称'); return; }
      if (!newDesc) { toastr?.warning?.('请输入简介'); return; }
      if (newName !== name && items[newName]) { toastr?.warning?.('已存在同名条目'); return; }

      // 双向同步关联（必须在重名校验之后，并正确处理改名）
      if (cfg.bindsWorldbook && newLinks) {
        syncBidirectionalLinks(newName, newLinks);
      }

      // 改名处理
      if (newName !== name) {
        deleteManagedItem(kind, name);
        addManagedItem(kind, newName, { ...item, desc: newDesc, tags: newTags, inject: newInject || undefined, links: newLinks });
      } else {
        addManagedItem(kind, name, { ...item, desc: newDesc, tags: newTags, inject: newInject || undefined, links: newLinks });
      }

      closeModal2();
      // 刷新主 modal + 恢复状态
      setCurrentManagedItems(kind, getManagedItems(kind));
      if (cfg.bindsWorldbook) await safeRefreshManagedEntryStates(kind);
      if (kind.startsWith('stash-')) openStashModal(getStatusStashAllTab() ? 'all' : kind);
      else restoreMainModalState();
    });

    // 发送按钮
    qs('.th-btn-edit-send')?.addEventListener('click', async () => {
      const nameInput = qs<HTMLInputElement>('input[data-edit-field="name"]');
      const descTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
      const injectTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');

      const newName = nameInput?.value?.trim() || '';
      const newDesc = descTextarea?.value?.trim() || '';
      const newInject = injectTextarea?.value?.trim() || '';
      const newLinks = cfg.bindsWorldbook ? collectLinksSelection() : undefined;
      // 收集标签复选框
      const tagChecks = qsa<HTMLInputElement>('input[data-edit-tag]:checked');
      const newTags = Array.from(tagChecks).map(c => c.getAttribute('data-edit-tag') || '').filter(Boolean);

      if (!newName) { toastr?.warning?.('请输入名称'); return; }
      if (!newDesc) { toastr?.warning?.('请输入简介'); return; }
      if (newName !== name && items[newName]) { toastr?.warning?.('已存在同名条目'); return; }

      // 双向同步关联（必须在重名校验之后，并正确处理改名）
      if (cfg.bindsWorldbook && newLinks) {
        syncBidirectionalLinks(newName, newLinks);
      }

      // 先持久化当前值（防止下次打开还要改）
      if (newName !== name) {
        deleteManagedItem(kind, name);
        addManagedItem(kind, newName, { ...item, desc: newDesc, tags: newTags, inject: newInject || undefined, links: newLinks });
      } else {
        addManagedItem(kind, name, { ...item, desc: newDesc, tags: newTags, inject: newInject || undefined, links: newLinks });
      }

      // 计算最终文本（储藏间 JSON 转为可读文本，避免把原始 JSON 注入聊天框）
      const injectTemplate = newInject || defaultInject;
      const readableDesc = kind.startsWith('stash-') ? getDisplayDesc(newDesc) : newDesc;
      const finalText = injectTemplate.replaceAll('{{name}}', newName).replaceAll('{{desc}}', readableDesc);

      const res = appendToInputDraft({ body: finalText, expectedChatId: getTavernChatId() });
      if (!res.ok) toastr?.warning?.(res.message || '写入输入框失败');

      closeModal2();
      // 刷新主 modal + 恢复状态
      setCurrentManagedItems(kind, getManagedItems(kind));
      if (cfg.bindsWorldbook) await safeRefreshManagedEntryStates(kind);
      if (kind.startsWith('stash-')) openStashModal(getStatusStashAllTab() ? 'all' : kind);
      else restoreMainModalState();
    });

    // 世界书状态切换按钮
    qs('.th-btn-toggle-state')?.addEventListener('click', async () => {
      const descTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
      const currentDesc = descTextarea?.value?.trim() || item.desc;
      const result = await toggleManagedWorldbookEntry(kind, name, currentDesc);
      if (result !== null) {
        const stateText = qs('.th-managed-enabled-text');
        const btn = qs('.th-btn-toggle-state');
        if (stateText && btn) {
          const enabled = result;
          stateText.textContent = enabled ? '已开启' : '未开启';
          (stateText as HTMLElement).style.color = enabled ? 'var(--mint)' : 'var(--tx3)';
          btn.innerHTML = `<i class="fa-solid fa-power-off"></i> ${enabled ? '关闭' : '开启'}`;
        }
      }
    });

    // 储藏间：添加给 user 按钮
    qs('.th-btn-add-to-user')?.addEventListener('click', () => {
      const nameInput = qs<HTMLInputElement>('input[data-edit-field="name"]');
      const descTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
      const injectTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');
      const currentName = nameInput?.value?.trim() || name;
      const currentDesc = descTextarea?.value?.trim() || item.desc;
      const currentInject = injectTextarea?.value?.trim() || '';

      const cd = getCurrentStatusData();
      if (!cd) return;
      const userKey = getUserKey(cd);
      const basePath = dispatchBasePath(kind, userKey);
      if (!basePath) return;

      const payload = buildDispatchPayload(kind, currentDesc, currentInject);

      if (commitAdd(basePath, currentName, payload, { onDuplicate: kind === 'stash-item' ? 'stack-qty' : 'overwrite' })) {
        closeModal2();
      }
    });

    // 储藏间：添加给 NPC 按钮
    qs('.th-btn-add-to-npc')?.addEventListener('click', () => {
      const nameInput = qs<HTMLInputElement>('input[data-edit-field="name"]');
      const descTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="desc"]');
      const injectTextarea = qs<HTMLTextAreaElement>('textarea[data-edit-field="inject"]');
      const currentName = nameInput?.value?.trim() || name;
      const currentDesc = descTextarea?.value?.trim() || item.desc;
      const currentInject = injectTextarea?.value?.trim() || '';

      openAddToNpcPopover(kind, currentName, currentDesc, currentInject, true);
    });
  }

  const mountEditModal = () => {
    openModal2(`<i class="${cfg.icon}"></i> 编辑 · ${esc(name)}`, h, { revive: mountEditModal });
    bindEditModalEvents();
  };
  mountEditModal();
}

// NPC 选择 popover
function openAddToNpcPopover(kind: ManagedKind, itemName: string, itemDesc: string, itemInject: string, closeParent = true) {
  // 用 getNPCs(getCurrentStatusData()) 获取 NPC 列表
  const cd = getCurrentStatusData();
  if (!cd) { toastr?.warning?.('当前没有数据'); return; }
  const allNpcs = getNPCs(cd);

  // 只显示所有 NPC（不筛选在场，因为用户可能想给不在场 NPC 也配发）
  if (allNpcs.length === 0) {
    toastr?.warning?.('当前没有 NPC');
    return;
  }

  // 构建 NPC 列表
  let listHtml = '<div class="th-add-to-npc-list">';
  for (const npc of allNpcs) {
    const avatarUrl = safeImgUrl(getAvatarImages()['npc:' + npc.name] || '');
    const avatarHtml = avatarUrl ? `<img src="${escAttr(avatarUrl)}" class="th-npc-avatar-mini" alt="">` : '<i class="fa-solid fa-user" style="font-size:20px;color:var(--lav)"></i>';
    const present = npc.info['是否在场'] === true;
    listHtml += `<button class="th-add-to-npc-item" data-npc-name="${escAttr(npc.name)}">
      ${avatarHtml}
      <span style="color:var(--tx);font-weight:600">${esc(npc.name)}</span>
      <span style="font-size:10px;color:${present ? 'var(--mint)' : 'var(--tx2)'}">${present ? '在场' : '离场'}</span>
    </button>`;
  }
  listHtml += '</div>';

  openModal2(`<i class="fa-solid fa-users"></i> 选择 NPC · ${esc(itemName)}`, listHtml);

  setTimeout(() => {
    qsa('.th-add-to-npc-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const npcName = btn.getAttribute('data-npc-name') || '';

        const basePath = dispatchBasePath(kind, `NPC.${npcName}`);
        if (!basePath) return;
        const payload = buildDispatchPayload(kind, itemDesc, itemInject);

        if (commitAdd(basePath, itemName, payload, { onDuplicate: kind === 'stash-item' ? 'stack-qty' : 'overwrite' })) {
          closeModal2();
          if (closeParent) closeModal2(); // 仅当从编辑弹窗打开时顺带关闭父编辑 modal
          toastr?.success?.(`已添加给 ${npcName}：${itemName}`);
        }
      });
    });
  }, 100);
}

// 按标签批量配发 modal
export function openDispatchByTagModal(kind: ManagedKind, idPrefix: string) {
  const allTags = loadTags();
  const kindTags = allTags[kind] || {};
  const tagNames = Object.keys(kindTags);
  const items = getManagedItems(kind);

  if (tagNames.length === 0) {
    toastr?.warning?.('暂无标签，请先创建标签');
    return;
  }

  let h = `<div class="th-batch-tag-modal" style="padding:10px">
    <div style="margin-bottom:12px;font-weight:600">第一步：选择标签（该标签下的所有物品将被批量配发）</div>
    <div class="th-batch-tag-list" style="max-height:200px;overflow-y:auto;display:grid;gap:8px;margin-bottom:16px">`;
  for (const tagName of tagNames) {
    const tag = kindTags[tagName];
    const taggedItems = Object.entries(items).filter(([_, item]) => item.tags && item.tags.includes(tagName));
    h += `<label style="display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--bg3);border-radius:8px;cursor:pointer">
      <input type="radio" name="dispatch-tag" value="${escAttr(tagName)}">
      <span class="th-tag-color-swatch" style="background:var(--${tag.color || 'tx3'})"></span>
      <span>${esc(tagName)}</span>
      <span style="color:var(--tx3);margin-left:auto">${taggedItems.length} 张卡片</span>
    </label>`;
  }
  h += `</div>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button class="th-btn" id="th-dispatch-tag-cancel">取消</button>
      <button class="th-btn th-btn-primary" id="th-dispatch-tag-next">下一步</button>
    </div>
  </div>`;

  openModal2('按标签配发：选择标签', h);

  setTimeout(() => {
    qs('#th-dispatch-tag-cancel')?.addEventListener('click', () => closeModal2());
    qs('#th-dispatch-tag-next')?.addEventListener('click', () => {
      const selectedRadio = qs<HTMLInputElement>('input[name="dispatch-tag"]:checked');
      const tagName = selectedRadio?.value || '';
      if (!tagName) { toastr?.warning?.('请选择一个标签'); return; }

      // 第二步：选择配发目标（主角 + NPC）
      const cd = getCurrentStatusData();
      if (!cd) { toastr?.warning?.('当前没有角色数据'); return; }
      const allNpcs = getNPCs(cd);

      let targetsHtml = `<div class="th-batch-tag-modal" style="padding:10px">
        <div style="margin-bottom:12px;font-weight:600">第二步：选择配发目标</div>
        <div class="th-batch-tag-list" style="max-height:300px;overflow-y:auto;display:grid;gap:8px;margin-bottom:16px">
          <label style="display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--bg3);border-radius:8px;cursor:pointer">
            <input type="checkbox" data-dispatch-target="user">
            <i class="fa-solid fa-user" style="color:var(--pink);font-size:20px;width:24px;height:24px;display:flex;align-items:center;justify-content:center"></i>
            <span>主角</span>
          </label>`;
      for (const npc of allNpcs) {
        const present = npc.info['是否在场'] === true;
        targetsHtml += `<label style="display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--bg3);border-radius:8px;cursor:pointer">
          <input type="checkbox" data-dispatch-target="npc:${escAttr(npc.name)}">
          <i class="fa-solid fa-user" style="color:var(--lav);font-size:20px;width:24px;height:24px;display:flex;align-items:center;justify-content:center"></i>
          <span>${esc(npc.name)}</span>
          <span style="font-size:10px;color:${present ? 'var(--mint)' : 'var(--tx2)'}">${present ? '在场' : '离场'}</span>
        </label>`;
      }
      targetsHtml += `</div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button class="th-btn" id="th-dispatch-target-back">返回</button>
          <button class="th-btn th-btn-primary" id="th-dispatch-target-confirm">确认配发</button>
        </div>
      </div>`;

      openModal2('按标签配发：选择目标', targetsHtml, { replace: true });

      setTimeout(() => {
        qs('#th-dispatch-target-back')?.addEventListener('click', () => openDispatchByTagModal(kind, idPrefix));
        qs('#th-dispatch-target-confirm')?.addEventListener('click', () => {
          const targets: ('user' | string)[] = [];
          qsa<HTMLInputElement>('input[data-dispatch-target]:checked').forEach(cb => {
            const target = cb.getAttribute('data-dispatch-target') || '';
            if (target) targets.push(target);
          });
          if (targets.length === 0) { toastr?.warning?.('请至少选择一个目标'); return; }

          // 获取标签下的所有物品
          const taggedItems = Object.entries(items).filter(([_, item]) => item.tags && item.tags.includes(tagName));
          if (taggedItems.length === 0) { toastr?.warning?.('该标签下没有卡片'); return; }

          const cfg = getStashKindCfg(kind);
          const cd2 = getCurrentStatusData();
          if (!cd2) { toastr?.warning?.('当前没有角色数据'); return; }
          const userKey = getUserKey(cd2);

          let successCount = 0;
          let totalCount = 0;

          for (const [itemName, item] of taggedItems) {
            for (const target of targets) {
              let ownerPrefix = '';
              if (target === 'user') ownerPrefix = userKey;
              else if (target.startsWith('npc:')) ownerPrefix = `NPC.${target.replace('npc:', '')}`;
              const basePath = ownerPrefix ? dispatchBasePath(kind, ownerPrefix) : null;
              if (!basePath) continue;

              const payload = buildDispatchPayload(kind, item.desc, item.inject || '');

              if (commitAdd(basePath, itemName, payload, { onDuplicate: kind === 'stash-item' ? 'stack-qty' : 'overwrite' })) {
                successCount++;
              }
              totalCount++;
            }
          }

          closeModal2();
          toastr?.success?.(`已配发 ${successCount}/${totalCount} 个${cfg.label}`);
        });
      }, 60);
    });
  }, 60);
}

registerManagedModalBridge({
  rerenderManagedGrid,
  openLocationsModal,
  openEventsModal,
  openDlcsModal,
  renderAssetHubTabs,
  bindAssetHubTabs,
  renderManagedBuckets,
  bindManagedCardEvents,
  openDispatchByTagModal,
});

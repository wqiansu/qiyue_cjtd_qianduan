import { installFaStrip, restoreFaStrip, loadPersistedNpcFilter, savePersistedNpcFilter, loadPersistedRosterMode, savePersistedRosterMode, loadPersistedNpcSearch, savePersistedNpcSearch, countUpNumericValues, migrateBidirectionalLinks, tavernMacro, getUK, getUser, setUser, getNPCs, getNPCInfo, sortNPCs, resolvePathSegments } from './status-bar-helpers';
export { tavernMacro, getUser, setUser, getNPCs, getNPCInfo };
import { registerStatusBarBridge, showRecentOnly, showFavOnly, type AddKind, type CenterNavItem, type CenterNavGroup, type CenterNav } from './lib/status-bar-bridge';
import { disposeAiChatBridge } from './lib/world/ai-chat';
export { showRecentOnly, showFavOnly, type AddKind, type CenterNavItem, type CenterNavGroup, type CenterNav };
import { emptySnapshot, buildFullWorldSnapshot, snapExtraAttrColor, type SnapStatus, type SnapClothing, type SnapAttr, type SnapMetric, type SnapCount, type SnapActor, type WorldSnapshot } from './status-bar-snapshot';
export { snapExtraAttrColor, type SnapStatus, type SnapClothing, type SnapAttr, type SnapMetric, type SnapCount, type SnapActor, type WorldSnapshot };
import { bindReviewDrawer } from './status-bar-review-ui';
import { syncCalendarWorldbookForDate, resetCalendarSyncCache } from './lib/world/calendar-wb-sync';
import { syncLocationWorldbookForPlace, resetLocationSyncSession } from './lib/world/location-wb-sync';
import { openCalendarSyncModal } from './modules/calendar-sync-modal';
import { initLocalGallery, getLocalPrimaryAvatarUrl, getLocalGalleryCount, resolveLocalFullImageUrl } from './lib/local-gallery';
import { openLocalGalleryModal } from './modules/local-gallery-modal';
import { openWbTriggerConsole } from './modules/wb-trigger-console';
import { openReviewCenterModal, disposeReviewCenter } from './modules/review-center-modal';
import { initModalResizeControls, applyZoomToModals, resetModalGeometry, disposeModalResize } from './lib/modal-resize';
// 状态栏 DOM 由外壳 Shell.vue 挂载到酒馆主页面 body 上，
// 因此本模块所有 DOM 查询、事件注册都必须作用于 parent.document。
// ================================================================
import {
  getRoot,
  getMvu,
  safeGetVariables,
  safeUpdateVariablesWith,
  hasVariableApi,
  waitUntil,
} from './lib/tavern-api';
import {
  __doc,
  __body,
  __win,
  getAbortController,
  resetAbortController,
  __sigOpt,
  __sigOptCapture,
  _wrapperId,
  gw,
  qs,
  qs2,
  qsa,
  portalModal1ToBody,
  removePortaledModal1,
  portalModal2ToBody,
  removePortaledModal2,
  portalImageOverlayToBody,
  removePortaledImageOverlay,
  setH,
  setT,
  clamp,
  esc,
  escAttr,
  editableInput,
  editableTextarea,
  enteredWithin,
  leftWithin,
} from './lib/dom-utils';
import {
  ATTR_MAX,
  AVATAR_COLORS,
} from './lib/config';
import { applyPhoneDrag, stopPhoneClock, stopPhoneDrag } from './lib/world/phone-shell';
import { initUiKit, disposeUiKit, thConfirm } from './lib/world/ui-kit';
import { worldRuntime } from './lib/runtime-scope';
import {
  openUserBag,
  openNPCBag,
  openUserSkill,
  openNPCSkill,
} from './modules/item-skill-grid';
import { openWorldbookInspectorModal } from './modules/wb-inspector';
import {
  openLocationsModal,
  openEventsModal,
} from './modules/managed-modal';
import {
  bindNPCGridEvents,
  buildNPCCard,
  buildRosterRow,
  openNPCDetail,
  bindClothingFoldDown,
  buildAttrBarHtml,
  openAttrModal,
  openGalleryModal,
} from './modules/npc-detail';
// 悬停浮窗系统 + metric wheel + 状态/衣物详情弹窗 + 地点/事件 hover 已抽至 ./modules/hover-tip
import {
  showHoverTip,
  hideHoverTip,
  hideHoverTipNow,
  showItemsHoverTip,
  showSkillsHoverTip,
  openStatusDetail,
  openClothingDetailModal,
  destroyHoverTips,
  hideMetricWheel,
} from './modules/hover-tip';
// 外观设置面板(8 项自定义 + data 属性重绑 + 持久化)
import { initAppearance, openAppearanceSettings, disposeAppearance } from './modules/appearance-settings';
// API 设置面板(配置 + 测试连接 + 预设管理,预留地基)
import { openApiSettings } from './modules/api-settings';
// 世界书关联模板数据层（不挂 UI 入口，仅 import 触发 window.__th_links__ 调试挂载；面板另接入）
import './modules/links-init';
// 初始化管理面板（内容看板 + 格式校验 +健康自检 +备份恢复/恢复出厂 + 关联读写入口收拢）
import { openInitManager, autoSeedInitialWorldbookData } from './modules/init-manager';
import { openAiSummarize } from './modules/ai-summarize';
import { openPromptSettings } from './modules/prompt-settings';
import { openActivationMonitor, startActivationMonitor, stopActivationMonitor } from './modules/activation-monitor';
// 世界套件：「世界」按钮 → 桌面壳。各 APP 模块通过副作用 import 自注册到 world-store 注册表。
import { openWorldApp, disposeWorldAppBridge } from './modules/world/world-app';
import { openWorldMapModal, destroyMap } from './modules/world/map-modal';
import { bindNsfwToggleControl } from './modules/nsfw-toggle';
// init-visual-editor 由 init-manager 看「可视化」按钮 onClick 调 openVisualEditor（静态 import，无需在此副作用挂载）
// 变量变化审核 + 快照系统（数据层 lib + 防递归 guard）
import {
  configureReview,
  isReviewWriting,
  approveAllPending,
  clearAll as clearReviewAll,
  // 统一审核变更采集 helper + 共享基线
  setReviewBaseline,
  getReviewBaseline,
  collectStatDataChange,
} from './lib/variable-review';
let __reviewPanelUnsub: (() => void) | null = null;
// ================================================================
//  状态
// ================================================================
let currentData: Record<string,any>|null = null;
let avatarColorMap: Record<string,string> = {};
let avatarImages: Record<string,string> = {};
let avatarVersion = 0;
let uploadingTarget = '';
let isEditMode = false;
let npcFilter: 'all'|'present'|'absent' = 'all'; // NPC在场筛选
let npcSearchText: string = ''; // NPC 搜索（姓名 + 身份），实时过滤
// 名册（离场）显示模式：'row' 极简一行 / 'card' 与在场相同的完整立绘卡
let rosterMode: 'row'|'card' = 'row';

export function getCurrentStatusData(): Record<string,any>|null { return currentData; }
// 角色立绘默认头像：33 名 NPC → GitHub 直链（public 仓库 iframe 匿名可加载）。
// 原图 png 走 LFS media 直链（raw 返回指针文本）；inline 走 512px jpg 缩略图（非 LFS，优先走 testingcf.jsdelivr.net 国内秒开；原图 11-13MB，hover 瞬时窗口载不动）。
// 中文目录/文件名已 percent 编码；仅 getter 兜底，不写入持久化变量（防 stat_data 膨胀、LFS 失效后卡死自定义头像）。
const ROLE_AVATAR_BASE = 'https://media.githubusercontent.com/media/wqiansu/qiyue_cjtd_qianduan/main/src/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/%E8%A7%92%E8%89%B2%E5%9B%BE/';
const ROLE_AVATAR_THUMB_BASE = 'https://testingcf.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@main/src/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/%E8%A7%92%E8%89%B2%E5%9B%BE%E7%BC%A9%E7%95%A5/';
const ROLE_AVATAR_THUMB_LEGACY_BASE = 'https://raw.githubusercontent.com/wqiansu/qiyue_cjtd_qianduan/main/src/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/%E8%A7%92%E8%89%B2%E5%9B%BE%E7%BC%A9%E7%95%A5/';
const ROLE_AVATAR_NAMES = ['伊蕾娜','叶惊霜','唐紫苏','婉音','师瑄瑄','幻琉璃','幽兰','明月歌','星露','晏舒秋','曹艾青','月曦','柳书意','梦清月','沐清雨','泠幽','清惜','玉含霜','白舞','秦筝','竹清清','红雨叶','绯樱','羽柔子','苏墨墨','虞初见','醉扶摇','钟瑾','陆雪琪','雪千璃','顾漫漫','顾雪酥','颜雪薇'];
function roleAvatarThumbUrl(name: string): string { return ROLE_AVATAR_THUMB_BASE + encodeURIComponent(name) + '.jpg'; }
export function getAvatarImages(): Record<string,string> {
  const out: Record<string,string> = { ...avatarImages };
  if (!out['user']) { const lu = getLocalPrimaryAvatarUrl('user'); if (lu) out['user'] = lu; }
  const extraNames = currentData?.['NPC'] && typeof currentData['NPC'] === 'object' ? Object.keys(currentData['NPC']) : [];
  for (const n of new Set([...ROLE_AVATAR_NAMES, ...extraNames])) {
    if (!n || n.startsWith('$') || n.startsWith('_')) continue;
    const k = 'npc:' + n;
    if (!out[k]) {
      const localUrl = getLocalPrimaryAvatarUrl(k);
      if (localUrl) out[k] = localUrl;
      else if (ROLE_AVATAR_NAMES.includes(n)) out[k] = roleAvatarThumbUrl(n);
    }
  }
  return out;
}
// 点开看大图：默认头像缩略图 URL → 原图 URL（自定义上传 data URL 原样返回；原图失败时在 showImage 回退缩略图）。
export function getAvatarFullUrl(u: string): string {
  if (!u) return '';
  if (u.startsWith(ROLE_AVATAR_THUMB_BASE)) return u.replace(ROLE_AVATAR_THUMB_BASE, ROLE_AVATAR_BASE).replace(/\.jpg$/, '.png');
  if (u.startsWith(ROLE_AVATAR_THUMB_LEGACY_BASE)) return u.replace(ROLE_AVATAR_THUMB_LEGACY_BASE, ROLE_AVATAR_BASE).replace(/\.jpg$/, '.png');
  return u;
}
export function getStatusEditMode(): boolean { return isEditMode; }
// uploadingTarget 模块只写（NPC 头像点击上传），走 setter 防止 import 侧赋值断开引用
export function setUploadingTarget(t:string): void { uploadingTarget = t; (window as any).__galleryTarget__ = ''; }

// NPC 筛选持久化到 parent localStorage（跨聊天/角色卡保留）
function applyPresenceBtn() {
  const btn = qs('.th-btn-presence-switcher');
  if (!btn) return;
  const active = (npcFilter === 'present' || npcFilter === 'absent');
  btn.classList.toggle('active', active);
  btn.textContent = (npcFilter === 'absent') ? '离场' : '在场';
}

// 同步名册显示模式按钮（文案 = 当前模式，active 态标"卡片"这个非默认值）
function applyRosterModeBtn() {
  const btn = qs('.th-btn-roster-mode');
  if (!btn) return;
  btn.textContent = rosterMode === 'card' ? '卡片' : '极简';
  btn.classList.toggle('active', rosterMode === 'card');
}

export function attrPct(v:number) { return clamp(Math.round(v*100/ATTR_MAX),0,100); }

const activeMessageOption: VariableOption = {type:'message', message_id:'latest'};

function readVariables(option: VariableOption): Record<string,any> {
  try { return safeGetVariables(option); }
  catch(e){ void e; }
  try {
    const mvu = getMvu();
    if(mvu?.getMvuData) return mvu.getMvuData(option);
  } catch(e){ void e; }
  throw new Error('No variable reader is available');
}

let _statDataScope: 'message' | 'chat' = 'message';
function readData(): Record<string,any>|null {
  try {
    const s=_.get(readVariables(activeMessageOption),'stat_data');
    if(s&&typeof s==='object'&&!Array.isArray(s)) { _statDataScope = 'message'; return s; }
  } catch(e){ void e; }
  // 兜底：部分角色卡把 stat_data 存在「聊天」作用域而非楼层。楼层读不到时回退到 chat。
  try {
    const s=_.get(readVariables({type:'chat'}),'stat_data');
    if(s&&typeof s==='object'&&!Array.isArray(s)) { _statDataScope = 'chat'; return s; }
  } catch(e){ void e; }
  return currentData;
}
export function saveData(d:Record<string,any>): boolean {
  const option: VariableOption = _statDataScope === 'chat' ? { type: 'chat' } : activeMessageOption;
  try {
    safeUpdateVariablesWith(v=>{_.set(v,'stat_data',d);return v;},option);
    return true;
  } catch(e){ console.warn('[此间天地] safeUpdateVariablesWith failed:', e); }
  try {
    const mvu = getMvu();
    if(mvu?.getMvuData&&mvu?.replaceMvuData){
      const data=mvu.getMvuData(option);
      _.set(data,'stat_data',d);
      void mvu.replaceMvuData(data,option);
      return true;
    }
  } catch(e){ console.warn('[此间天地] replaceMvuData failed:', e); }
  toastr?.error?.('变量写入失败：未检测到可用的酒馆变量接口，修改尚未保存');
  return false;
}
function syncWorldbooksForMvuTransition(data:Record<string,any>|null) {
  if (!data || typeof data !== 'object') return;
  const w = getWorld(data);
  if (w['日期']) void syncCalendarWorldbookForDate(String(w['日期']));
  if (w['当前所处区域名称'] || w['具体位置']) void syncLocationWorldbookForPlace(String(w['当前所处区域名称'] || ''), String(w['具体位置'] || ''));
}
function refresetH() { currentData=readData(); if(currentData) { syncReviewBaseline(currentData); render(currentData); } else { render({}); } }
// 手动刷新：用户点 th-btn-refresh 触发。
// 比 refresetH 多走一次 collectStatDataChange：若基线落后（如外部变量管理器改了数据），
// 这里补一次审核采集并同步基线；基线已同步时 isEqual 短路，无副作用。
function manualRefresh() {
  const data = (() => { try { return readData(); } catch(e) { void e; return null; } })();
  if (!data) { refresetH(); return; }
  try { collectStatDataChange(data, { snapshot: false, label: 'manualRefresh' }); } catch(e) { void e; }
  refresetH();
}
// 内部状态已被本地修改（保存链路、按钮触发、筛选切换等），直接用 currentData 重新渲染。
// 显式清掉 _renderCache 强制全量重绘，避免在保存链路中再做稳定的 JSON.stringify 比较。
export function renderCurrent() { if(currentData) { clearRenderCache(); render(currentData); } }
function renderNpcView() {
  if (!currentData) return;
  _renderCache.npc = '';
  render(currentData);
}
// 使用短延迟合并连续变量更新。MVU 可能在一次输出后连续触发多次事件，rAF 级别重绘仍会造成卡顿。
let _renderScheduled = false;
let _renderTimer: ReturnType<typeof setTimeout> | null = null;
let _npcSearchTimer: number | null = null;
function scheduleRender() {
  if(_renderScheduled) return;
  _renderScheduled = true;
  _renderTimer = setTimeout(()=>{
    _renderTimer = null;
    _renderScheduled = false;
    refresetH();
  },120);
}

const _renderCache = { world: '', user: '', npc: '' };
function clearRenderCache() {
  _renderCache.world = '';
  _renderCache.user = '';
  _renderCache.npc = '';
}
function stableRenderKey(value:any): string {
  try { return JSON.stringify(value); }
  catch(e) { void e; return String(Date.now()); }
}

const IMG_KEY='_th_avatar_images';
const GALLERY_KEY='_th_npc_gallery';
function saveImages() { try { avatarVersion++; clearRenderCache(); safeUpdateVariablesWith(v=>{_.set(v,IMG_KEY,avatarImages); return v;},{type:'chat'}); } catch(e){ void e; } }
// 画廊存储
let galleryImages: Record<string,string[]> = {};
function saveGallery() { try { safeUpdateVariablesWith(v=>{_.set(v,GALLERY_KEY,galleryImages); return v;},{type:'chat'}); } catch(e){ void e; } }
export function getNPCGallery(npcName:string): string[] { return galleryImages[npcName]||[]; }
function addNPCGalleryImage(npcName:string, dataUrl:string) { if(!galleryImages[npcName]) galleryImages[npcName]=[]; galleryImages[npcName].push(dataUrl); saveGallery(); }
export function deleteNPCGalleryImage(npcName:string, idx:number) { if(!galleryImages[npcName]) return; galleryImages[npcName].splice(idx,1); saveGallery(); }

export function toggleNpcPresence(npcName:string) {
  if(!currentData) return;
  const npcs=_.get(currentData,'NPC',{})||{};
  const npc=npcs[npcName];
  if(!npc) return;
  const raw=_.get(npc,'是否在场',false);
  const next = Array.isArray(raw) ? [!Boolean(raw[0]), ...raw.slice(1)] : !Boolean(raw);
  _.set(npc,'是否在场',next);
  _.set(currentData,'NPC',npcs);
  saveData(currentData);
  try { collectStatDataChange(currentData, { snapshot: true, label: 'toggleNpcPresence' }); } catch(e) { void e; }
  renderCurrent();
}

// 衣物「穿着情况/破损状态」循环切换（镜像 toggleNpcPresence）。
// ownerPath = 主角 userKey 或 `NPC.{npcName}`；读当前值 → 切到 enum 下一个 → _.set 回当前穿着衣物.{name}.{field} → saveData → collectStatDataChange → renderCurrent。
const CLOTHING_WEAR_ORDER: readonly string[] = ['穿着', '脱下'];
const CLOTHING_DMG_ORDER: readonly string[] = ['完好无缺', '轻微破损', '中度破损', '严重破坏'];
export function toggleClothingField(ownerPath:string, clothingName:string, field:'穿着情况'|'破损状态', opts?:{skipRender?:boolean}) {
  if(!currentData || !ownerPath || !clothingName) return;
  const ownerSegs = ownerPath.startsWith('NPC.') ? ['NPC', ownerPath.slice(4)] : [ownerPath];
  const mapSegs = [...ownerSegs, '当前穿着衣物'];
  const clothingMap = _.get(currentData, mapSegs, {}) || {};
  const c = clothingMap[clothingName];
  if(!c) return;
  const order = field === '穿着情况' ? CLOTHING_WEAR_ORDER : CLOTHING_DMG_ORDER;
  const current = _.get(c, [field], order[0]);
  let idx = order.indexOf(current);
  if(idx < 0) idx = -1;
  const next = order[(idx + 1) % order.length];
  _.set(c, [field], next);
  clothingMap[clothingName] = c;
  _.set(currentData, mapSegs, clothingMap);
  saveData(currentData);
  try { collectStatDataChange(currentData, { snapshot: true, label: 'toggleClothingField' }); } catch(e) { void e; }
  // 浮窗/modal 内切换传 skipRender，由调用方就地刷新该处 UI，
  // 避免 renderCurrent 重绘整个状态栏导致 hover 浮窗锚点被移除而闪退。
  if(!opts?.skipRender) renderCurrent();
}
function getWorld(d:Record<string,any>) { return _.get(d,'世界信息',{})||{}; }
export function getUN(d:Record<string,any>) { return getUK(d)||'主角'; }
/** 返回玩家数据的实际 key（用于编辑路径构造） */
export function getUserKey(d:Record<string,any>): string { return getUK(d)||tavernMacro('user'); }

export function getWorldSnapshot(): WorldSnapshot {
  let data: Record<string, any> | null;
  try { data = readData(); } catch (e) { void e; data = null; }
  if (!data) return emptySnapshot();
  return buildFullWorldSnapshot({
    data,
    imgs: getAvatarImages(),
    user: getUser(data) || {},
    uname: getUN(data),
    npcs: sortNPCs(getNPCs(data)),
    getAvatarColor,
    getNPCGallery: (name: string) => {
      const manual = getNPCGallery(name);
      const localCnt = getLocalGalleryCount(name === 'user' ? 'user' : 'npc:' + name);
      return localCnt > 0 ? [...manual, ...new Array(localCnt).fill('')] : manual;
    },
  });
}
export function openMapFromQuickDock(): void { try { openWorldMapModal('roster'); } catch (e) { void e; } }
export function openWbConsoleFromQuickDock(): void { try { void openWbTriggerConsole(); } catch (e) { void e; } }
export function openLocalGalleryFromQuickDock(): void { try { openLocalGalleryModal(); } catch (e) { void e; } }
export function openReviewFromQuickDock(): void { try { openReviewCenterModal(); } catch (e) { void e; } }
export function openUserBagFromSnapshot(kind: 'item' | 'skill'): void { try { const d = readData() || currentData; if (!d) return; if (kind === 'item') openUserBag(d); else openUserSkill(d); } catch (e) { void e; } }
// 从速览卡点角色名 → 打开该 NPC 详情（复用状态栏现成弹窗）。
export function openNpcFromSnapshot(name: string): void {
  try { openNPCDetail(name); } catch (e) { void e; }
}
export function openGalleryFromSnapshot(name: string): void {
  try { if (name === 'user') openLocalGalleryModal(); else openGalleryModal(name); } catch (e) { void e; }
}
// 速览卡主角「背包 / 技能」悬停明细：复用状态栏 renderMiniActions 的同两个浮窗，现读变量不进快照。
export function snapUserBagHover(anchor: HTMLElement, kind: 'item' | 'skill'): void {
  try {
    const data = readData(); if (!data) return;
    const u = getUser(data) || {};
    if (kind === 'item') showItemsHoverTip(anchor, _.get(u, '拥有物品', {}) || {}, '背包');
    else showSkillsHoverTip(anchor, _.get(u, '拥有技能', {}) || {}, '技能');
  } catch (e) { void e; }
}
export function snapHoverTipHide(): void { try { hideHoverTip(); } catch (e) { void e; } }
// 速览卡衣物卡片悬停明细：复用状态栏 showHoverTip('clothing') 那一份浮窗。
// 外观详情/衣物状态/评价 是长文，不进快照——悬停时按 owner 现读 stat_data（npcName 空串=主角）。
export function snapClothingHover(anchor: HTMLElement, npcName: string, clothingName: string): void {
  try {
    const data = readData(); if (!data || !clothingName) return;
    const info = npcName ? getNPCInfo(data, npcName) : getUser(data);
    const c = _.get(info || {}, ['当前穿着衣物', clothingName], null) as Record<string, any> | null;
    if (!c) return;
    showHoverTip(anchor, 'clothing', {
      name: clothingName,
      part: String(c['穿着部位'] || ''),
      state: String(c['衣物状态'] || ''),
      detail: String(c['外观详情'] || ''),
      wear: String(c['穿着情况'] || '穿着'),
      dmg: String(c['破损状态'] || '完好无缺'),
      eval: String(c['评价'] || ''),
    });
  } catch (e) { void e; }
}
// 速览卡点立绘 → 复用现成大图查看器（不再跳详情，详情走旁边的按钮）。
export function snapViewImage(url: string): void { if (url) { try { showImage(getAvatarFullUrl(url)); } catch (e) { void e; } } }

// ================================================================
//  渲染总入口
// ================================================================
function render(data: Record<string,any>) {
  // 一次性取出三个顶层子结构，避免 stableRenderKey / 子渲染函数重复调用 getWorld / getUser
  const world = getWorld(data);
  const user = getUser(data);
  const uname = getUN(data);

  let dirty = false;
  const worldKey = stableRenderKey({ data:world, edit:isEditMode });
  if(worldKey!==_renderCache.world){ _renderCache.world=worldKey; renderWorldInfo(data); dirty = true; }

  const userKey = stableRenderKey({ data:user, uname, area:world['当前所处区域名称'], edit:isEditMode, avatarVersion });
  if(userKey!==_renderCache.user){ _renderCache.user=userKey; renderUserPanel(data); dirty = true; }

  const npcKey = stableRenderKey({ data:_.get(data,'NPC',{}), filter:npcFilter, search:npcSearchText, avatarVersion });
  if(npcKey!==_renderCache.npc){ _renderCache.npc=npcKey; renderNPCGrid(data); dirty = true; }

  if (dirty) {
    countUpNumericValues();
    try { window.dispatchEvent(new CustomEvent('th-snapshot-dirty')); } catch (e) { void e; }
  }
}

// 找所有数值类数字元素（.th-attr-val / .th-npc-metric-val），gsap 从 0 滚到目标值
function renderWorldInfo(data:Record<string,any>) {
  const w=getWorld(data);
  const date=esc(w['日期']||''); const time=esc(w['时间']||''); const weather=esc(w['天气']||'');
  let timeIcon='fa-solid fa-clock';
  const hour=parseInt(time.split(':')[0]);
  if(!isNaN(hour)){
    if(hour>=6&&hour<8) timeIcon='fa-solid fa-cloud-sun';
    else if(hour>=8&&hour<18) timeIcon='fa-solid fa-sun';
    else if(hour>=18&&hour<20) timeIcon='fa-solid fa-cloud-moon';
    else timeIcon='fa-solid fa-moon';
  }
  // 仅更新日期/时间/天气，不覆盖NPC筛选按钮（date/time/weather 已在上面 esc 过，避免二次转义）
  setH('.th-world-date', `<i class="fa-solid fa-calendar-days"></i> ${isEditMode?editableInput(w['日期']||'','世界信息.日期'):date}`);
  setH('.th-world-time', `<i class="${timeIcon}"></i> ${isEditMode?editableInput(w['时间']||'','世界信息.时间'):time}`);
  setH('.th-world-weather', `<i class="fa-solid fa-cloud-sun"></i> ${isEditMode?editableInput(w['天气']||'','世界信息.天气'):weather}`);
}

// ================================================================
//  User 面板
// ================================================================
function renderUserPanel(data:Record<string,any>) {
  const u=getUser(data); if(!u) return;
  const ukey=getUserKey(data);
  const world=getWorld(data);
  const locHtml = isEditMode
    ? `${esc(world['当前所处区域名称']||'未知区域')} · ${editableInput(u['位置']||'未知地点',`${ukey}.位置`)}`
    : `${esc(world['当前所处区域名称']||'未知区域')} · ${esc(u['位置']||'未知地点')}`;
  setH('.th-user-hero-info .th-location-text', `<i class="fa-solid fa-map-pin"></i> ${locHtml}`);
  setH('.th-money-text', isEditMode ? editableInput(`${_.get(u,'货币.金钱',0)}`,`${ukey}.货币.金钱`,'number') : esc(`${_.get(u,'货币.金钱',0)}`));
  // 迷你背包+技能按钮替换好感总览
  renderMiniActions(u);
  renderUserAvatar();
  renderUserPB(u, ukey);
  renderStatusBlocks(u, ukey);
  renderClothingBlocks(u, ukey);
}

function renderUserAvatar() {
  const img=qs<HTMLImageElement>('.th-user-hero .th-avatar-img');
  const ph=qs<HTMLElement>('.th-user-hero .th-avatar-placeholder');
  const btn=qs<HTMLElement>('.th-avatar-btns');
  const url=avatarImages['user']||'';
  if(img&&url){ img.onerror=()=>{ img.onerror=null; img.style.display='none'; if(ph)ph.style.display=''; }; img.setAttribute('src',url); img.style.display='block'; if(ph)ph.style.display='none'; if(btn)btn.style.display='flex'; }
  else { if(ph)ph.style.display=''; if(img){img.style.display='none';img.removeAttribute('src');} if(btn)btn.style.display='none'; }
}

// ================================================================
//  迷你背包+技能按钮（替换好感总览）
// ================================================================
function renderMiniActions(user:Record<string,any>) {
  const el=qs('.th-mini-actions'); if(!el) return;
  const items=_.get(user,'拥有物品',{})||{};
  const skills=_.get(user,'拥有技能',{})||{};
  const iCount=Object.keys(items).length;
  const sCount=Object.keys(skills).length;
  el.innerHTML=`
    <button class="th-mini-btn th-mini-bag"><i class="fa-solid fa-box-open"></i> 背包 <span class="th-mini-count">${iCount}</span></button>
    <button class="th-mini-btn th-mini-skill"><i class="fa-solid fa-scroll"></i> 技能 <span class="th-mini-count">${sCount}</span></button>
  `;
  qs('.th-mini-bag')?.addEventListener('click',(e:Event)=>{ e.stopPropagation(); if(currentData) openUserBag(currentData); });
  qs('.th-mini-skill')?.addEventListener('click',(e:Event)=>{ e.stopPropagation(); if(currentData) openUserSkill(currentData); });
  // 悬停显示全部物品/技能详情（与NPC一致）
  qs('.th-mini-bag')?.addEventListener('mouseenter',(e:Event)=>{
    showItemsHoverTip((e.target as HTMLElement).closest('.th-mini-bag') as HTMLElement, items, '背包');
  });
  qs('.th-mini-bag')?.addEventListener('mouseleave',()=>{ hideHoverTip(); });
  qs('.th-mini-skill')?.addEventListener('mouseenter',(e:Event)=>{
    showSkillsHoverTip((e.target as HTMLElement).closest('.th-mini-skill') as HTMLElement, skills, '技能');
  });
  qs('.th-mini-skill')?.addEventListener('mouseleave',()=>{ hideHoverTip(); });
}

// ================================================================
//  User 姿态+身体 hover显示+click弹详情
// ================================================================
function renderUserPB(user:Record<string,any>, ukey:string) {
  const posture=user['姿态动作']||'暂无动作';
  const bodyState=user['身体状态']||'暂无描述';
  // 给按钮绑上 data 属性供 hover/click 使用
  const pb=qs('.th-pb-posture'); if(pb) { pb.setAttribute('data-pb-text',String(posture)); pb.setAttribute('data-pb-path',`${ukey}.姿态动作`); }
  const bb=qs('.th-pb-body'); if(bb) { bb.setAttribute('data-pb-text',String(bodyState)); bb.setAttribute('data-pb-path',`${ukey}.身体状态`); }
}

// ================================================================
//  状态方块（hover浮窗 + click弹详情）
// ================================================================
function renderStatusBlocks(user:Record<string,any>, ukey:string) {
  const c=qs('.th-status-blocks'); if(!c) return;
  const st=_.get(user,'状态',{})||{}; const entries=Object.entries(st);
  // 计数选专属类：面板里现在有 4 个 .th-section-count（状态/穿着/在场/名册），qs 取首个会串
  setT('.th-status-count',entries.length?`${entries.length}`:'');
  const addBlock=`<span class="th-block th-block-add" data-add-trigger="status" data-add-base="${escAttr(ukey)}.状态" data-add-owner="${escAttr(getUN(currentData||{}))}"><i class="fa-solid fa-plus"></i> 新增状态</span>`;
  c.innerHTML=(entries.length?entries.map(([n,info]:[string,any])=>{
    const eff=info?.['效果']||''; const src=info?.['来源']||''; const dur=info?.['持续时间']||'';
    const dotCls=getDotCls(eff);
    return `<span class="th-block th-block-status" data-btype="status" data-bname="${escAttr(n)}" data-beffect="${escAttr(eff)}" data-bsource="${escAttr(src)}" data-bduration="${escAttr(dur)}" data-bpath="${escAttr(ukey)}.状态.${escAttr(n)}"><span class="th-tag-dot ${dotCls}"></span> ${esc(n)}</span>`;
  }).join(''):'<span class="th-empty" style="padding:8px 0">暂无状态</span>')+addBlock;
  bindBlockHoverAndClick(c, 'status');
}
export function bindBlockHoverAndClick(container:HTMLElement, type:string) {
  if (container.dataset.blockEventsBound === 'true') return;
  container.dataset.blockEventsBound = 'true';
  const sel = type==='status' ? '.th-block-status' : '.th-block-clothing';

  // 使用 mouseover/mouseout 委托，避免在方块内部子元素间移动时误触发 mouseleave 导致浮窗闪关
  container.addEventListener('mouseover', (e:MouseEvent) => {
    const el = enteredWithin<HTMLElement>(container,e,sel);
    if (!el) return;
    if(type==='status'){
      showHoverTip(el,'status',{
        name:el.getAttribute('data-bname')||'',
        effect:el.getAttribute('data-beffect')||'',
        source:el.getAttribute('data-bsource')||'',
        duration:el.getAttribute('data-bduration')||'',
      });
    } else {
      showHoverTip(el,'clothing',{
        name:el.getAttribute('data-bname')||'',
        part:el.getAttribute('data-bpart')||'',
        state:el.getAttribute('data-bstate')||'',
        detail:el.getAttribute('data-bdetail')||'',
        wear:el.getAttribute('data-bwear')||'穿着',
        dmg:el.getAttribute('data-bdmg')||'完好无缺',
        eval:el.getAttribute('data-beval')||'',
      });
    }
  });

  container.addEventListener('mouseout', (e:MouseEvent) => {
    if (leftWithin(container,e,sel)) hideHoverTip();
  });

  container.addEventListener('click', (e:Event) => {
    const el = (e.target as HTMLElement).closest(sel) as HTMLElement;
    if (!el || !container.contains(el)) return;
    e.stopPropagation();
    // 衣物 chip 切换按钮点击 — 拦截，不走详情弹窗（data 属性委托）
    if(type==='clothing'){
      const chip=(e.target as HTMLElement).closest('[data-clothing-toggle]') as HTMLElement|null;
      if(chip){
        e.stopPropagation();
        const fld=chip.getAttribute('data-clothing-toggle') as '穿着情况'|'破损状态';
        const owner=chip.getAttribute('data-clothing-owner')||'';
        const cname=chip.getAttribute('data-clothing-name')||'';
        toggleClothingField(owner,cname,fld);
        return;
      }
    }
    const path=el.getAttribute('data-bpath')||'';
    if(type==='status'){
      const n=el.getAttribute('data-bname')||'';
      const eff=el.getAttribute('data-beffect')||'';
      const src=el.getAttribute('data-bsource')||'';
      const dur=el.getAttribute('data-bduration')||'';
      openStatusDetail(n,eff,src,dur,path);
    } else {
      const n=el.getAttribute('data-bname')||'';
      const part=el.getAttribute('data-bpart')||'';
      const state=el.getAttribute('data-bstate')||'';
      const detail=el.getAttribute('data-bdetail')||'';
      const wear=el.getAttribute('data-bwear')||'穿着';
      const dmg=el.getAttribute('data-bdmg')||'完好无缺';
      const evalTxt=el.getAttribute('data-beval')||'';
      openClothingDetailModal(n,part,state,detail,path,wear,dmg,evalTxt);
    }
  });
}

// ================================================================
//  穿着方块（hover浮窗 + click弹详情）
// ================================================================
function renderClothingBlocks(user:Record<string,any>, ukey:string) {
  const c=qs('.th-clothing-blocks'); if(!c) return;
  const cl=_.get(user,'当前穿着衣物',{})||{}; const entries=Object.entries(cl);
  setT('.th-cloth-count',entries.length?`${entries.length}`:'');
  const addBlock=`<span class="th-block th-block-add" data-add-trigger="clothing" data-add-base="${escAttr(ukey)}.当前穿着衣物" data-add-owner="${escAttr(getUN(currentData||{}))}"><i class="fa-solid fa-plus"></i> 新增衣物</span>`;
  c.innerHTML=(entries.length?entries.map(([n,info]:[string,any])=>{
    const part=info?.['穿着部位']||''; const state=info?.['衣物状态']||'';
    const detail=info?.['外观详情']||'';
    const wear=info?.['穿着情况']||'穿着';
    const dmg=info?.['破损状态']||'完好无缺';
    const evalTxt=info?.['评价']||'';
    const dotCls=getDotCls(state);
    const offCls = wear==='脱下' ? ' is-off' : '';
    const dmgIdx = Math.max(0, CLOTHING_DMG_ORDER.indexOf(dmg)); // 0..3
    // 两行布局——第一行 图标+名称+部位，第二行 穿着/破损 chip+状态点（紧凑不撑开）
    const wearChip=`<span class="th-clothing-chip th-clothing-chip-wear${wear==='脱下'?' is-off':''}" data-clothing-toggle="穿着情况" data-clothing-owner="${escAttr(ukey)}" data-clothing-name="${escAttr(n)}" title="点击切换穿着情况">${esc(wear)}</span>`;
    const dmgChip=`<span class="th-clothing-chip th-clothing-chip-dmg dmg-${dmgIdx}" data-clothing-toggle="破损状态" data-clothing-owner="${escAttr(ukey)}" data-clothing-name="${escAttr(n)}" title="点击切换破损状态">${esc(dmg)}</span>`;
    const head=`<span class="th-clothing-block-head"><i class="fa-solid fa-vest"></i><span class="th-clothing-block-name">${esc(n)}</span>${part?`<span class="th-clothing-block-part">${esc(part)}</span>`:''}</span>`;
    const foot=`<span class="th-clothing-block-foot">${wearChip}${dmgChip}<span class="th-tag-dot ${dotCls}"></span></span>`;
    return `<span class="th-block th-block-clothing${offCls}" data-btype="clothing" data-bname="${escAttr(n)}" data-bpart="${escAttr(part)}" data-bstate="${escAttr(state)}" data-bdetail="${escAttr(detail)}" data-bwear="${escAttr(wear)}" data-bdmg="${escAttr(dmg)}" data-beval="${escAttr(evalTxt)}" data-bpath="${escAttr(ukey)}.当前穿着衣物.${escAttr(n)}">${head}${foot}</span>`;
  }).join(''):'<span class="th-empty" style="padding:8px 0">暂无穿着</span>')+addBlock;
  bindBlockHoverAndClick(c, 'clothing');
}

// ================================================================
//  NPC 卡片
// ================================================================
// 舞台（在场，大立绘卡）+ 名册（离场，紧凑一行）分层渲染。
// 顶栏 npcFilter/搜索仍是唯一过滤源：present/absent 只是隐掉对应分区，不改数据流。
function renderNPCGrid(data:Record<string,any>) {
  const c=qs('.th-npc-grid'); if(!c) return;
  const roster=qs('.th-roster-list');
  const stageSec=qs<HTMLElement>('.th-stage-sec');
  const rosterSec=qs<HTMLElement>('.th-roster-sec');
  const allNpcs=getNPCs(data);
  // 搜索（姓名 + 身份），大小写不敏感
  const q=npcSearchText.trim().toLowerCase();
  let npcs=allNpcs;
  if(q){
    npcs=npcs.filter(n=>{
      const name=(n.name||'').toLowerCase();
      const identity=String(n.info['身份']||'').toLowerCase();
      return name.includes(q) || identity.includes(q);
    });
  }
  const present=sortNPCs(npcs.filter(n=>n.info['是否在场']===true));
  const absent=sortNPCs(npcs.filter(n=>n.info['是否在场']!==true));
  // 顶栏在场/离场过滤 → 只显对应分区
  const showStage=npcFilter!=='absent';
  const showRoster=npcFilter!=='present';
  if(stageSec) stageSec.style.display=showStage?'':'none';
  if(rosterSec) rosterSec.style.display=showRoster?'':'none';
  setT('.th-stage-count',present.length?`${present.length}`:'');
  setT('.th-roster-count',absent.length?`${absent.length}`:'');

  const total=(showStage?present.length:0)+(showRoster?absent.length:0);
  if(!total){
    // 区分"无数据" vs "无匹配"两种空状态
    const hasFilter=npcFilter!=='all' || !!q;
    if(stageSec) stageSec.style.display='';
    if(rosterSec) rosterSec.style.display='none';
    c.innerHTML=hasFilter
      ?'<div class="th-npc-no-match"><i class="fa-solid fa-magnifying-glass"></i> 无匹配的 NPC</div>'
      :'<span class="th-empty">暂无 NPC</span>';
    if(roster) roster.innerHTML='';
    return;
  }
  c.innerHTML=present.length
    ?present.map((npc,idx)=>buildNPCCard(npc,idx)).join('')
    :'<div class="th-npc-no-match"><i class="fa-solid fa-masks-theater"></i> 当前无人在场</div>';
  if(roster){
    // 名册两种渲染：'row' 极简一行 / 'card' 与在场完全相同的立绘大卡（复用 buildNPCCard，
    // 卡内 presence 徽章会自己显示"离场"）。卡片态给容器加 .is-card 走网格布局。
    const asCard=rosterMode==='card';
    roster.classList.toggle('is-card',asCard);
    roster.innerHTML=absent.length
      ?absent.map((npc,idx)=>asCard?buildNPCCard(npc,idx):buildRosterRow(npc,idx)).join('')
      :'<div class="th-roster-empty">全员在场 ~</div>';
    // 卡片态跟随顶栏列数切换（列数写在 .th-npc-grid 的 inline style 上，这里同步一份）
    if(asCard){
      const cols=qs('.th-btn-cols-switcher')?.getAttribute('data-cols')||'2';
      roster.style.gridTemplateColumns=`repeat(${cols}, 1fr)`;
    } else {
      roster.style.gridTemplateColumns='';
    }
    bindNPCGridEvents(roster);
  }
  bindNPCGridEvents(c);
}

export function getCurrentFilterTag(): string | null { return currentFilterTag; }
export function setCurrentFilterTag(v: string | null): void { currentFilterTag = v; }

// ==================== 标签筛选与桶分组 ====================
let currentFilterTag: string | null = null; // null = 显示全部，'' = 未分类，'tagName' = 指定标签
let currentlyCollapsed: Record<string, boolean> = {}; // 缓存当前展开/折叠状态，减少 localStorage 读写
export function setCurrentlyCollapsed(v: Record<string, boolean>): void { currentlyCollapsed = v; }
export function getCurrentlyCollapsed(): Record<string, boolean> { return currentlyCollapsed; }

// ==================== 排序 + 最近 ====================
// showRecentOnly / showFavOnly 已迁至 lib/status-bar-bridge.ts 并在此透传导出

// 衣物列表弹窗
export function openClothingListModal(npcName:string, clothing:Record<string,any>) {
  const entries=Object.entries(clothing);
  if(!entries.length){ openModal(esc(npcName)+' · 衣物','<div class="th-empty"><i class="fa-solid fa-vest"></i> 暂无穿着</div>'); return; }
  const ownerPath=`NPC.${npcName}`;
  // 每件衣物独立 .th-fold-item（trigger + 紧邻 .th-fold-detail 兄弟），
  // 与 npc-detail 衣物方块结构一致，满足 bindClothingFoldDown「nextElementSibling 须为 .th-fold-detail」。
  // 含穿着情况/破损状态 chip（点击切换）+ 两行布局 + 评价。
  let h='<div class="th-fold-list">';
  for(const[cn,ci] of entries){
    const c=ci as any;
    const state=c?.['衣物状态']||'';
    const wear=c?.['穿着情况']||'穿着';
    const dmg=c?.['破损状态']||'完好无缺';
    const evalTxt=c?.['评价']||'';
    const dot=getDotCls(state);
    const offCls = wear==='脱下' ? ' is-off' : '';
    const dmgIdx = Math.max(0, CLOTHING_DMG_ORDER.indexOf(dmg));
    const wearChip=`<span class="th-clothing-chip th-clothing-chip-wear${wear==='脱下'?' is-off':''}" data-clothing-toggle="穿着情况" data-clothing-owner="${escAttr(ownerPath)}" data-clothing-name="${escAttr(cn)}" title="点击切换穿着情况">${esc(wear)}</span>`;
    const dmgChip=`<span class="th-clothing-chip th-clothing-chip-dmg dmg-${dmgIdx}" data-clothing-toggle="破损状态" data-clothing-owner="${escAttr(ownerPath)}" data-clothing-name="${escAttr(cn)}" title="点击切换破损状态">${esc(dmg)}</span>`;
    const head=`<span class="th-clothing-block-head"><i class="fa-solid fa-vest"></i><span class="th-clothing-block-name">${esc(cn)}</span>${c?.['穿着部位']?`<span class="th-clothing-block-part">${esc(c?.['穿着部位'])}</span>`:''}</span>`;
    const foot=`<span class="th-clothing-block-foot">${wearChip}${dmgChip}<span class="th-tag-dot ${dot}"></span><span class="th-fold-arrow" style="margin-left:auto;font-size:10px"><i class="fa-solid fa-chevron-down"></i></span></span>`;
    h+=`<div class="th-fold-item">`;
    h+=`<span class="th-block th-block-clothing th-fold-trigger${offCls}" data-btype="clothing" data-bname="${escAttr(cn)}" data-bpart="${escAttr(c?.['穿着部位']||'')}" data-bstate="${escAttr(state)}" data-bdetail="${escAttr(c?.['外观详情']||'')}" data-bwear="${escAttr(wear)}" data-bdmg="${escAttr(dmg)}" data-beval="${escAttr(evalTxt)}" data-bpath="${escAttr(ownerPath)}.当前穿着衣物.${escAttr(cn)}">${head}${foot}</span>`;
    h+=`<div class="th-fold-detail" style="display:none"></div>`;
    h+=`</div>`;
  }
  h+=`</div>`;
  openModal(`<i class="fa-solid fa-vest"></i> `+esc(npcName)+' · 当前穿着',h);
  setTimeout(()=>{
    bindClothingFoldDown(npcName);
  },40);
}

// ================================================================
//  弹窗系统 — 二级弹窗支持堆叠
// ================================================================
function syncModalOpenClass(){
  const o1=qs('.th-modal-overlay'), o2=qs2('.th-modal-overlay-2');
  const m1Open = Boolean(o1 && o1.style.display==='flex'), m2Open = Boolean(o2 && o2.style.display==='flex');
  try{ __body.classList.toggle('th-modal-open', m1Open || m2Open); __body.classList.toggle('th-modal2-open', m2Open); }catch(e){ void e; }
}
export function openModal(t:string,b:string){
  hideHoverTipNow(); hideMetricWheel();
  const o=qs('.th-modal-overlay');
  if(o){
    o.style.display='flex';
    const tl=o.querySelector<HTMLElement>('.th-modal-title'); if(tl) tl.innerHTML=t;
    const bd=o.querySelector<HTMLElement>('.th-modal-body'); if(bd) bd.innerHTML=b;
    const m1=o.querySelector<HTMLElement>('.th-modal');
    if(m1){ m1.setAttribute('role','dialog'); m1.setAttribute('aria-modal','true'); m1.setAttribute('aria-label', tl?.textContent || '详情'); }
  } else {
    setH('.th-modal-title',t); setH('.th-modal-body',b);
  }
  syncModalOpenClass();
  applyZoomToModals();
}
export function closeModal(){ const o=qs('.th-modal-overlay'); if(o){ o.style.display='none'; const bd=o.querySelector<HTMLElement>('.th-modal-body'); if(bd) bd.innerHTML=''; resetModalGeometry(o.querySelector<HTMLElement>('.th-modal')); } syncModalOpenClass(); }

// 二级弹窗堆栈：解决嵌套 modal 关闭后父级丢失。
// 项目事件绑在 modal body 子元素上（非容器委托），innerHTML 快照恢复会丢事件；
// 故采用 revive 回调：每个面板打开时登记自己的重渲染函数，closeModal2 弹栈时调父级 revive() 原地重渲染+重绑。
// - revive：本面板的重渲染函数（供子级关闭后恢复本面板用）。
// - replace：瞬态 modal（进度/预览/注入）不入栈，覆盖当前；X 关=中止（同旧行为）。
// - reset：显式回到基线面板时清栈（如「返回」主面板）。
type ModalFocus = { node: HTMLElement; id: string; data: Array<[string, string]> } | null;
type Modal2StackEntry = { revive?: () => void; opener: ModalFocus; returnFocus: ModalFocus };
let _modal2Stack: Modal2StackEntry[] = [];
let _modal2CurrentRevive: (() => void) | undefined;
let _modal2Restoring = false;
let _modal2Opener: ModalFocus = null;
let _modal2FocusRevision = 0;
let _modal2FocusCleanup: (() => void) | null = null;
const MODAL_FOCUSABLE = 'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
function captureModalFocus(): ModalFocus {
  const node = __doc.activeElement as HTMLElement | null;
  return node && node !== __doc.body && typeof node.focus === 'function'
    ? { node, id: node.id, data: Array.from(node.attributes).filter(a => a.name.startsWith('data-')).map(a => [a.name, a.value]) } : null;
}
function focusModal2(target?: ModalFocus): void {
  const revision = ++_modal2FocusRevision;
  __win.requestAnimationFrame(() => {
    if (revision !== _modal2FocusRevision || __doc.querySelector('.th-dlg-overlay:not([aria-hidden="true"])')) return;
    const modal = _modal2OverlayVisible() ? qs2<HTMLElement>('.th-modal-2') : null;
    let node = target?.node.isConnected ? target.node : null;
    if (!node && target && modal) {
      node = Array.from(modal.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE)).find(el =>
        target.id ? el.id === target.id : target.data.length > 0 && target.data.every(([key, value]) => el.getAttribute(key) === value)) || null;
    }
    node ||= modal?.querySelector<HTMLElement>('[autofocus],input:not([disabled]),textarea:not([disabled]),select:not([disabled])')
      || modal?.querySelector<HTMLElement>(MODAL_FOCUSABLE) || modal || gw();
    if (node) { if (!node.hasAttribute('tabindex') && !node.matches(MODAL_FOCUSABLE)) node.tabIndex = -1; node.focus({ preventScroll: true }); }
  });
}
function watchModal2Focus(): void {
  _modal2FocusCleanup?.();
  const modal = qs2<HTMLElement>('.th-modal-2');
  const body = qs2<HTMLElement>('.th-modal-body-2');
  if (!modal || !body) return;
  let previous: ModalFocus = null;
  const remember = () => { previous = captureModalFocus(); };
  modal.addEventListener('focusin', remember);
  const observer = new MutationObserver(() => {
    const active = __doc.activeElement;
    if (!_modal2OverlayVisible() || __doc.querySelector('.th-dlg-overlay:not([aria-hidden="true"])')) return;
    if (active && active !== __doc.body && active !== modal && active.isConnected) return;
    focusModal2(previous);
  });
  observer.observe(body, { childList: true, subtree: true });
  _modal2FocusCleanup = () => {
    observer.disconnect();
    modal.removeEventListener('focusin', remember);
    _modal2FocusCleanup = null;
  };
}
function _modal2OverlayVisible(): boolean {
  const o = qs2('.th-modal-overlay-2'); return !!o && o.style.display !== 'none';
}
/** 设置中心（左分区导航 + 右内容）的分区项，类型定义见 lib/status-bar-bridge.ts。 */

/** 外壳里三段式（nav / body / foot）只有设置中心用，其余弹窗走默认单列。 */
function syncCenterShell(modal2:HTMLElement|null, nav?:CenterNav){
  if(!modal2) return;
  modal2.classList.toggle('th-center', !!nav);
  const navEl=qs2<HTMLElement>('.th-center-nav');
  const hintEl=qs2<HTMLElement>('.th-center-hint');
  const footEl=qs2<HTMLElement>('.th-center-foot');
  if(!nav){ if(navEl) navEl.innerHTML=''; if(footEl) footEl.style.display='none'; return; }
  if(footEl) footEl.style.display='';
  if(hintEl) hintEl.textContent=nav.hint||'';
  // 页脚「完成」：设置中心各页都是即时生效/页内自带保存，这里只负责关门。
  const doneBtn=qs2<HTMLElement>('.th-center-done');
  if(doneBtn) doneBtn.onclick=()=>{ closeModal2(); };
  if(navEl){
    navEl.innerHTML = nav.groups.map(g=>{
      const btns = g.ids.map(id=>{
        const it=nav.items[id]; if(!it) return '';
        const on = id===nav.key ? ' on' : '';
        const aria = id===nav.key ? ' aria-current="true"' : '';
        const badge = it.badge!==undefined && it.badge!=='' && it.badge!==0
          ? `<span class="th-center-nav-badge">${it.badge}</span>` : '';
        return `<button class="th-center-nav-item${on}" type="button" data-center-go="${id}"${aria}>`
          + `<i class="${it.icon}"></i><span>${it.label}</span>${badge}</button>`;
      }).join('');
      return `<div class="th-center-nav-g">${g.t}</div>${btns}`;
    }).join('');
    navEl.onclick=(e:MouseEvent)=>{
      const el=(e.target as HTMLElement).closest('[data-center-go]') as HTMLElement|null;
      const id=el?.getAttribute('data-center-go');
      if(id && id!==nav.key) nav.onGo(id);
    };
  }
}

export function openModal2(t:string,b:string,opts?:{maxWidth?:string;revive?:()=>void;replace?:boolean;reset?:boolean;phone?:boolean;nav?:CenterNav}){
  stopPhoneDrag();
  hideHoverTipNow();
  const overlay=qs2('.th-modal-overlay-2'); if(!overlay) return;
  if (!_modal2Restoring && !opts?.replace) {
    worldRuntime.openModal('secondary');
  }
  if (_modal2Restoring) {
    // revive 恢复路径：原地替换当前层，不动栈（保留祖父级）。
  } else if (opts?.reset) {
    _modal2Stack = [];
    if (!_modal2OverlayVisible()) _modal2Opener = captureModalFocus();
  } else if (opts?.replace) {
    // 瞬态 modal：覆盖当前，不入栈。
  } else if (_modal2OverlayVisible()) {
    _modal2Stack.push({ revive: _modal2CurrentRevive, opener: _modal2Opener, returnFocus: captureModalFocus() });
  } else {
    _modal2Stack = []; // 从隐藏态打开 = 新基线
    _modal2Opener = captureModalFocus();
  }
  const titleEl=qs2('.th-modal-title-2'); if(titleEl) titleEl.innerHTML=t;
  const bodyEl=qs2('.th-modal-body-2'); if(bodyEl) bodyEl.innerHTML=b;
  // maxWidth：覆盖 .th-modal-2 默认 max-width:min(920px,96vw)。不传时置空，避免上一次弹窗的宽度泄漏到下一个。
  const modal2=qs2<HTMLElement>('.th-modal-2');
  if (modal2 && !opts?.replace && !_modal2Restoring) resetModalGeometry(modal2);
  syncCenterShell(modal2, opts?.nav);
  if(modal2) modal2.style.maxWidth = opts?.nav ? '' : (opts?.maxWidth||'');
  if(modal2) { modal2.setAttribute('role', 'dialog'); modal2.setAttribute('aria-modal', 'true'); modal2.setAttribute('aria-label', titleEl?.textContent || '详情'); modal2.tabIndex = -1; }
  // phone：真·独立小手机模式 —— 给 modal 容器加 th-phone-host，CSS 把粉框透明化、只露中央一台手机。
  // 每次 open 都按 opts 显式同步（含 revive 恢复链），并清掉可能残留的 th-map-host（否则地图的 overflow:hidden !important 会裁剪后续世界机身/普通弹窗）。
  const overlay2El=qs2<HTMLElement>('.th-modal-overlay-2');
  if(modal2) {
    modal2.classList.remove('th-map-host');
    modal2.classList.toggle('th-phone-host', !!opts?.phone);
  }
  if(overlay2El) {
    overlay2El.classList.toggle('th-phone-overlay', !!opts?.phone);
    // 背景遮罩按外壳主题着色（配合 .th-phone 的 th-wtheme-* 一起换肤）
    if(opts?.phone){
      let th='candy';
      try{ th=(window as any).__th_world_store__?.getWorldConfig?.().theme||'candy'; }catch(e){ void e; }
      overlay2El.setAttribute('data-wtheme', th);
    } else overlay2El.removeAttribute('data-wtheme');
  }
  overlay.style.display='flex';
  syncModalOpenClass();
  applyZoomToModals();
  // 世界外壳可拖动：每次 phone 模式重渲染后重挂拖拽 + 复用持久偏移（切 app 不跳位）。
  if(opts?.phone){ try{ applyPhoneDrag(); }catch(e){ void e; } }
  // 世界(phone)打开时：中和主面板的绘制/拦截，避免面板玻璃从透明遮罩后透出（「动态玻璃」）、
  // 也让点机身以外空白能穿透到背后聊天。普通二级弹窗(非 phone)有自带暗色遮罩，无需中和。
  try { __body.classList.toggle('th-world-active', !!opts?.phone); } catch(e){ void e; }
  _modal2CurrentRevive = opts?.revive;
  watchModal2Focus();
  if (!_modal2Restoring) focusModal2();
}
export function closeModal2(){
  _modal2FocusCleanup?.();
  stopPhoneDrag();
  worldRuntime.closeModal();
  const overlay=qs2('.th-modal-overlay-2');
  if (_modal2Stack.length) {
    const top = _modal2Stack.pop()!;
    _modal2Opener = top.opener;
    if (top.revive) {
      // 原地恢复父级：置 restoring 标志，让 revive 里的 openModal2 只替换当前层不 push/不清栈。
      _modal2Restoring = true;
      _modal2CurrentRevive = undefined;
      try { top.revive(); }
      finally { _modal2Restoring = false; }
      focusModal2(top.returnFocus);
      return;
    }
    _modal2Stack = [];
  }
  if(overlay) { overlay.style.display='none'; overlay.classList.remove('th-phone-overlay'); }
  syncModalOpenClass();
  const titleEl=qs2('.th-modal-title-2'); if(titleEl) titleEl.innerHTML='';
  const bodyEl=qs2('.th-modal-body-2'); if(bodyEl) bodyEl.innerHTML='';
  const modal2=qs2<HTMLElement>('.th-modal-2'); if(modal2) { resetModalGeometry(modal2); modal2.style.maxWidth=''; modal2.removeAttribute('data-wtheme'); modal2.classList.remove('th-phone-host', 'th-center', 'th-map-host'); }
  try { __body.classList.remove('th-world-active'); } catch(e){ void e; }
  _modal2CurrentRevive = undefined;
  focusModal2(_modal2Opener);
  _modal2Opener = null;
}
// 清空整个堆栈并隐藏（显式「返回基线」用，配合后续 openModal2 重开）。
export function closeAllModal2(){
  _modal2FocusCleanup?.();
  stopPhoneDrag();
  worldRuntime.closeModal();
  const overlay=qs2('.th-modal-overlay-2'); if(overlay) { overlay.style.display='none'; overlay.classList.remove('th-phone-overlay'); }
  syncModalOpenClass();
  const titleEl=qs2('.th-modal-title-2'); if(titleEl) titleEl.innerHTML='';
  const bodyEl=qs2('.th-modal-body-2'); if(bodyEl) bodyEl.innerHTML='';
  const modal2=qs2<HTMLElement>('.th-modal-2'); if(modal2) { resetModalGeometry(modal2); modal2.style.maxWidth=''; modal2.removeAttribute('data-wtheme'); modal2.classList.remove('th-phone-host', 'th-center', 'th-map-host'); }
  try { __body.classList.remove('th-world-active'); } catch(e){ void e; }
  _modal2Stack = [];
  _modal2CurrentRevive = undefined;
  focusModal2(_modal2Opener);
  _modal2Opener = null;
}

// ================================================================
//  编辑模式 — 全面覆盖
// ================================================================
function toggleEditMode() {
  const w=gw(); if(!w) return;
  isEditMode=!isEditMode;
  if(isEditMode){
    w.classList.add('edit-mode');
  } else {
    w.classList.remove('edit-mode');
  }
  // 完全重新渲染以应用编辑模式
  clearRenderCache();
  renderCurrent();
  const btn=qs<HTMLButtonElement>('.th-btn-edit');
  if(btn) btn.classList.toggle('active',isEditMode);
  const banner=qs<HTMLElement>('.th-edit-mode-banner');
  if(banner) banner.style.display=isEditMode?'flex':'none';
}

// 全局编辑输入处理（在 setupStatusBar 的 resetAbortController 之后注册，防止热重载泄漏）
function bindGlobalEditDelegation() {
  __doc.addEventListener('change',(e:Event)=>{
    if(!isEditMode||!currentData) return;
    const target=e.target as HTMLElement;
    if(!target.classList.contains('th-edit-input')&&!target.classList.contains('th-edit-textarea')) return;
    const path=target.getAttribute('data-edit-path')||'';
    const val=(target as HTMLInputElement).value;
    applyEdit(path,val);
  }, __sigOpt());

  __doc.addEventListener('click',(e:Event)=>{
    const target=e.target as HTMLElement;
    const trigger=target.closest('[data-add-trigger]') as HTMLElement|null;
    const inOwned=!!trigger && (!!gw()?.contains(trigger) || !!qs('.th-modal-overlay')?.contains(trigger) || !!qs2('.th-modal-overlay-2')?.contains(trigger));
    if(!trigger||!inOwned) return;
    e.stopPropagation();
    const kind=trigger.getAttribute('data-add-trigger') as AddKind;
    const basePath=trigger.getAttribute('data-add-base')||'';
    const owner=trigger.getAttribute('data-add-owner')||'';
    if(!currentData||!basePath||!isAddKind(kind)) return;
    let afterCommit=()=>{ renderCurrent(); };
    if(kind==='item'){
      const isUser=!basePath.startsWith('NPC.');
      afterCommit=()=>{ if(!currentData) return; if(isUser) openUserBag(currentData); else openNPCBag(owner); };
    } else if(kind==='skill'){
      const isUser=!basePath.startsWith('NPC.');
      afterCommit=()=>{ if(!currentData) return; if(isUser) openUserSkill(currentData); else openNPCSkill(owner); };
    } else if(basePath.startsWith('NPC.')){
      afterCommit=()=>{ if(currentData) openNPCDetail(owner); };
    }
    openAddDialog(kind,basePath,owner||'添加',afterCommit);
  }, __sigOpt());

  // 对于 contenteditable span
  __doc.addEventListener('blur',(e:Event)=>{
    if(!isEditMode||!currentData) return;
    const target=e.target as HTMLElement;
    if(!target.classList.contains('th-editable')||!target.getAttribute('contenteditable')) return;
    const path=target.getAttribute('data-edit-path')||'';
    const val=target.textContent||'';
    applyEdit(path,val);
  }, __sigOptCapture());
}

function applyEdit(path:string,val:string) {
  if(!currentData||!path) return;
  try {
    const resolvedSegs = resolvePathSegments(path, currentData);
    if (!resolvedSegs.length) return;
    const resolvedPath = resolvedSegs.join('.');
    // 拦截 *.名称 编辑：原子重命名父对象键而非在对象内写脏多余的 .名称 子字段
    if(resolvedPath.endsWith('.名称') && resolvedSegs.length >= 3){
      const targetSegs = resolvedSegs.slice(0, -1);
      const containerSegs = targetSegs.slice(0, -1);
      const oldName = targetSegs[targetSegs.length - 1];
      const newName = val.trim();
      if(!newName){ toastr?.warning?.('名称不能为空'); setTimeout(()=>{ renderCurrent(); },50); return; }
      if(containerSegs.length > 0){
        if(newName === oldName) return;
        const container = _.get(currentData, containerSegs);
        if(container && typeof container === 'object' && !Array.isArray(container) && Object.prototype.hasOwnProperty.call(container, oldName)){
          if(Object.prototype.hasOwnProperty.call(container, newName)){
            toastr?.warning?.(`已存在名为「${newName}」的条目`);
            setTimeout(()=>{ renderCurrent(); },50);
            return;
          }
          // 保持原有键顺序重建父容器
          const nextObj: Record<string, any> = {};
          for(const [k, v] of Object.entries(container)){
            nextObj[k === oldName ? newName : k] = v;
          }
          _.set(currentData, containerSegs, nextObj);
          // 若重命名的是 NPC，同步迁移头像与画廊映射（NPC 头像键为 'npc:' + name，同时兼容旧裸键）
          if(containerSegs.length === 1 && containerSegs[0] === 'NPC'){
            let avatarMoved = false;
            const oldNpcKey = 'npc:' + oldName;
            const newNpcKey = 'npc:' + newName;
            if(avatarImages[oldNpcKey] && !avatarImages[newNpcKey]){ avatarImages[newNpcKey] = avatarImages[oldNpcKey]; delete avatarImages[oldNpcKey]; avatarMoved = true; }
            if(avatarImages[oldName] && !avatarImages[newName]){ avatarImages[newName] = avatarImages[oldName]; delete avatarImages[oldName]; avatarMoved = true; }
            if(avatarMoved) saveImages();
            if(galleryImages[oldName] && !galleryImages[newName]){ galleryImages[newName] = galleryImages[oldName]; delete galleryImages[oldName]; saveGallery(); }
          }
          saveData(currentData);
          try { collectStatDataChange(currentData, { snapshot: true, label: 'renameEntry' }); } catch(e) { void e; }
          toastr?.success?.(`已重命名为「${newName}」`);
          setTimeout(()=>{ renderCurrent(); },50);
          return;
        }
      }
    }
    // 严格遵守原字段类型：原值为 string 时保留 string（不违反 V2 Zod z.string()）；原值为 number 且清空时归 0
    let parsedVal:any=val;
    const prevVal = _.get(currentData, resolvedSegs);
    const trimmed = val.trim();
    const num = Number(trimmed);
    const isLeadingZeroCode = /^0\d+$/.test(trimmed);
    if (typeof prevVal === 'number') {
      parsedVal = trimmed === '' ? 0 : (Number.isFinite(num) ? num : prevVal);
    } else if (typeof prevVal !== 'string' && trimmed !== '' && Number.isFinite(num) && !isLeadingZeroCode) {
      parsedVal = num;
    }
    _.set(currentData, resolvedSegs, parsedVal);
    saveData(currentData);
    __lastStatHash = _statDataHash(currentData);
    try { collectStatDataChange(currentData, { snapshot: true, label: 'applyEdit' }); } catch(e) { void e; }
    // 延迟重新渲染（避免在 change 事件处理过程中刷新 DOM）
    setTimeout(()=>{ renderCurrent(); },50);
  } catch(e) {
    console.warn('[此间天地] applyEdit failed:',path,val,e);
  }
}

export async function deleteStatEntry(editPath: string, displayName: string, kindLabel: string): Promise<boolean> {
  if(!currentData || !editPath) return false;
  if(!await thConfirm({ title: `删除${kindLabel}`, message: `确定删除「${displayName}」？此操作会写回当前楼层变量。`, confirmText: '删除', danger: true })) return false;
  const segs = resolvePathSegments(editPath, currentData);
  if(segs.length < 2) return false;
  const containerSegs = segs.slice(0, -1);
  const keyName = segs[segs.length - 1];
  const container = _.get(currentData, containerSegs);
  if(!container || typeof container !== 'object' || Array.isArray(container)) return false;
  delete container[keyName];
  _.set(currentData, containerSegs, container);
  saveData(currentData);
  try { collectStatDataChange(currentData, { snapshot: true, label: `delete:${kindLabel}` }); } catch(e) { void e; }
  renderCurrent();
  toastr?.success?.(`已删除${kindLabel}「${displayName}」`);
  return true;
}

function isAddKind(v:any): v is AddKind { return v==='item'||v==='skill'||v==='status'||v==='clothing'; }
export function getDefaultEntry(kind:AddKind): Record<string,any> {
  switch(kind){
    case 'item': return {数量:1,简介:'',效果:'',评价:''};
    case 'skill': return {等级:1,简介:'',效果:'',评价:''};
    case 'status': return {效果:'',来源:'',持续时间:''};
    case 'clothing': return {穿着部位:'',穿着情况:'穿着',破损状态:'完好无缺',衣物状态:'',外观详情:'',评价:''};
  }
}
function isNameTaken(basePath:string,name:string): boolean {
  const segs = resolvePathSegments(basePath, currentData);
  const map=_.get(currentData||{}, segs, {})||{};
  return Object.prototype.hasOwnProperty.call(map,name);
}
export function commitAdd(basePath:string,name:string,payload:Record<string,any>, opts?:{onDuplicate?:'reject'|'overwrite'|'stack-qty'}): boolean {
  if(!currentData) return false;
  const trimmed=name.trim();
  if(!trimmed){ toastr?.warning?.('名称不能为空'); return false; }
  const onDuplicate = opts?.onDuplicate || 'reject';
  const taken = isNameTaken(basePath,trimmed);
  if(onDuplicate === 'reject' && taken){ toastr?.warning?.('已存在同名条目'); return false; }
  try {
    const segs = resolvePathSegments(basePath, currentData);
    const map={...(_.get(currentData, segs, {})||{})};
    // stash-item 重复添加：数量叠加（existing + new），其余字段以新 payload 刷新。仅 stash-item 使用 stack-qty。
    let finalPayload: Record<string, any> = payload;
    let stackQty: number | null = null;
    if(onDuplicate === 'stack-qty' && taken){
      const existing = map[trimmed] || {};
      const eq = Number(existing?.['数量']);
      const nq = Number(payload['数量']);
      // 缺省数量按 1 计（一件物品默认数量为 1）。
      stackQty = (isNaN(eq) ? 1 : eq) + (isNaN(nq) ? 1 : nq);
      finalPayload = { ...existing, ...payload, 数量: stackQty };
    }
    map[trimmed]=finalPayload;
    _.set(currentData, segs, map);
    saveData(currentData);
    // 本地编辑统一采集审核变更
    try { collectStatDataChange(currentData, { snapshot: true, label: 'commitAdd' }); } catch(e) { void e; }
    setTimeout(()=>{ renderCurrent(); },50);
    if(stackQty !== null) toastr?.success?.(`已叠加：${trimmed}（数量 ${stackQty}）`);
    else if(onDuplicate === 'overwrite' && taken) toastr?.success?.(`已覆盖：${trimmed}`);
    else toastr?.success?.(`已添加：${trimmed}`);
    return true;
  } catch(e) {
    console.warn('[此间天地] commitAdd failed:',basePath,name,e);
    toastr?.error?.('添加失败');
    return false;
  }
}
function openAddDialog(kind:AddKind,basePath:string,ownerLabel:string,afterCommit:()=>void) {
  const titleMap:Record<AddKind,string>={item:'物品',skill:'技能',status:'状态',clothing:'衣物'};
  const fieldOrder:Record<AddKind,string[]>={
    item:['名称','数量','简介','效果','评价'],
    skill:['名称','等级','简介','效果','评价'],
    status:['名称','效果','来源','持续时间'],
    clothing:['名称','穿着部位','穿着情况','破损状态','衣物状态','外观详情','评价'],
  };
  const longFields=new Set(['简介','效果','评价','外观详情']);
  const defaults=getDefaultEntry(kind);
  let h=`<div class="th-add-form" data-add-kind="${kind}" data-add-base="${escAttr(basePath)}">`;
  for(const f of fieldOrder[kind]){
    const value=f==='名称'?'':(defaults[f]??'');
    const isNum=(kind==='item'&&f==='数量')||(kind==='skill'&&f==='等级');
    h+=`<div class="th-modal-section"><div class="th-modal-label">${esc(f)}</div>`;
    if(longFields.has(f)) h+=`<textarea class="th-add-field th-edit-textarea" data-add-field="${escAttr(f)}" rows="3">${esc(value)}</textarea>`;
    else h+=`<input class="th-add-field th-edit-input" data-add-field="${escAttr(f)}" type="${isNum?'number':'text'}" value="${escAttr(value)}">`;
    h+=`</div>`;
  }
  h+=`<div class="th-item-actions"><button class="th-btn-sm th-btn-add-confirm"><i class="fa-solid fa-check"></i> 添加</button><button class="th-btn-sm th-btn-add-cancel" style="background:var(--bg3);color:var(--tx2);border:1px solid var(--dv);margin-left:auto"><i class="fa-solid fa-xmark"></i> 取消</button></div></div>`;
  const title=`<i class="fa-solid fa-plus"></i> 新增${titleMap[kind]} · ${esc(ownerLabel)}`;
  const overlay=qs('.th-modal-overlay') as HTMLElement|null;
  const useModal2=!!overlay&&getComputedStyle(overlay).display!=='none';
  if(useModal2) openModal2(title,h); else openModal(title,h);
  setTimeout(()=>{
    const root=qs(useModal2?'.th-modal-body-2':'.th-modal-body'); if(!root) return;
    const getVal=(f:string)=>((root.querySelector(`[data-add-field="${f}"]`) as HTMLInputElement|HTMLTextAreaElement|null)?.value||'');
    root.querySelector('.th-btn-add-confirm')?.addEventListener('click',()=>{
      const payload:Record<string,any>={...getDefaultEntry(kind)};
      for(const f of fieldOrder[kind]){
        if(f==='名称') continue;
        const raw=getVal(f);
        if((kind==='item'&&f==='数量')||(kind==='skill'&&f==='等级')){
          const n=Number(raw); payload[f]=isNaN(n)?payload[f]:n;
        } else payload[f]=raw;
      }
      if(commitAdd(basePath,getVal('名称'),payload)){
        const hadParentRevive = useModal2 && _modal2Stack.length > 0 && Boolean(_modal2Stack[_modal2Stack.length - 1]?.revive);
        if(useModal2) closeModal2(); else closeModal();
        if(!hadParentRevive) setTimeout(()=>{ try{ afterCommit(); }catch(e){ console.warn('[此间天地] add afterCommit failed',e); } },60);
      }
    });
    root.querySelector('.th-btn-add-cancel')?.addEventListener('click',()=>{ if(useModal2) closeModal2(); else closeModal(); });
    (root.querySelector('[data-add-field="名称"]') as HTMLInputElement|null)?.focus();
  },40);
}

// ================================================================
//  折叠/展开
// ================================================================
function toggleCollapse() {
  const w=gw(); if(!w) return;
  const folded=w.classList.toggle('collapsed');
  // 折叠后 topbar 高度变化，通知审核面板重算顶部偏移
  try { window.dispatchEvent(new CustomEvent('th:topbar-resize')); } catch(e) { void e; }
  // 外壳同步：正文收起后窗口高度也要跟着缩到只剩顶栏，否则留一大块空粉框
  try { window.dispatchEvent(new CustomEvent('th:panel-fold',{detail:{folded}})); } catch(e) { void e; }
}

// 把 topbar 底沿高度（含 margin-bottom）写到 wrapper CSS 变量，
// 审核抽屉的 top 用此变量，保证从 topbar 下方滑出、不被 topbar 盖住。
function syncTopbarBottom(): void {
  try {
    const w = gw(); if (!w) return;
    const topbar = w.querySelector('.th-topbar') as HTMLElement | null;
    if (!topbar) return;
    const rect = topbar.getBoundingClientRect();
    const wrapperRect = w.getBoundingClientRect();
    const bottom = rect.bottom - wrapperRect.top;
    w.style.setProperty('--th-topbar-bottom', `${Math.round(bottom)}px`);
  } catch(e) { void e; }
}

// ================================================================
//  工具
// ================================================================
// HTML 转义（ESC_MAP/esc/escAttr）已抽至 ./lib/dom-utils.ts
export function getAvatarColor(name:string,idx:number):string { if(!avatarColorMap[name]) avatarColorMap[name]=AVATAR_COLORS[idx%AVATAR_COLORS.length]; return avatarColorMap[name]; }
export function deleteAvatar(t:string){ delete avatarImages[t]; saveImages(); if(t==='user')renderUserAvatar(); else if(currentData)renderNPCGrid(currentData); }
let _lightboxBlobUrl = '';
let _lightboxSeq = 0;
function revokeLightboxBlob() {
  if (_lightboxBlobUrl) {
    try { URL.revokeObjectURL(_lightboxBlobUrl); } catch { /* ignore */ }
    _lightboxBlobUrl = '';
  }
}
export function showImage(rawUrl:string){
  const o=qs('.th-image-overlay'), i=qs<HTMLImageElement>('.th-image-full');
  if(!o||!i) return;
  const seq = ++_lightboxSeq;
  const showUrl = (u: string) => {
    const isBlob = typeof u === 'string' && u.startsWith('blob:');
    if (seq !== _lightboxSeq) { if (isBlob && u !== _lightboxBlobUrl) { try { URL.revokeObjectURL(u); } catch {} } return; }
    if (_lightboxBlobUrl && _lightboxBlobUrl !== u) revokeLightboxBlob();
    if (isBlob) _lightboxBlobUrl = u;
    i.onerror = u && u.startsWith(ROLE_AVATAR_BASE) ? () => { i.onerror = null; i.setAttribute('src', u.replace(ROLE_AVATAR_BASE, ROLE_AVATAR_THUMB_BASE).replace(/\.png$/, '.jpg')); } : null;
    i.setAttribute('src', u);
    o.style.display='flex';
  };
  void resolveLocalFullImageUrl(rawUrl).then(full => showUrl(full || rawUrl)).catch(() => showUrl(rawUrl));
}
function hideImage(){ _lightboxSeq++; const o=qs('.th-image-overlay'); if(o)o.style.display='none'; revokeLightboxBlob(); }
export function getDotCls(effectOrState:string):string{
  const s=(effectOrState||'').toLowerCase();
  if(s.includes('debuff')||s.includes('负面')||s.includes('破损')||s.includes('撕裂')) return 'bad';
  if(s.includes('buff')||s.includes('增益')) return 'good';
  if(s.includes('湿')||s.includes('脏')||s.includes('乱')) return 'warn';
  return 'neutral';
}

// ================================================================
//  事件绑定
// ================================================================
function bindEvents() {
  qs('.th-btn-refresh')?.addEventListener('click',()=>{manualRefresh();});
  // 地点总览 → 多层交互地图（D7：地图顶栏「列表视图」切回 openLocationsModal，功能一条不少）
  qs('.th-btn-locations')?.addEventListener('click',()=>{
    try { openWorldMapModal(); }
    catch(e){ console.error('[此间天地] openWorldMapModal error:',e); openLocationsModal(); }
  });
  qs('.th-btn-assets')?.addEventListener('click',()=>{openEventsModal();});
  qs('.th-btn-worldbook')?.addEventListener('click',()=>{void openWorldbookInspectorModal();});
  // 顶栏「世界」按钮（审核↔菜单之间）→ 平板桌面壳
  qs('.th-btn-world')?.addEventListener('click',()=>{ try { openWorldApp(); } catch(e){ console.error('[此间天地] openWorldApp error:',e); toastr?.error?.('世界打开失败'); } });
  // 顶栏「注入台」按钮 → 直开 PC 注入台（与球下第二颗卫星共享同一宿主）
  qs('.th-btn-tap')?.addEventListener('click',()=>{ try { (window as any).__th_open_tap__?.(); } catch(e){ console.error('[此间天地] openTap error:',e); } });
  // 移除「世界」按钮聚合红点——所有 app 在 AI 生成时玩家正开着对应界面，未读产生即被清零，
  //   红点从不出现、聚合无意义；桥函数留一个空壳给旧调用方（各 app 调 refreshWorldUnread 时不报错）。
  try { (window as any).__th_world_syncdot__ = () => { /* no-op：聚合红点已移除 */ }; } catch (e) { void e; }
  // 右侧菜单按钮 — 点击展开/收起 popover;点外部或选中项后收起
  const menuBtn=qs('.th-btn-menu');
  const menuPopover=qs('.th-menu-popover');
  if(menuBtn && menuPopover){
    menuBtn.addEventListener('click',(e:MouseEvent)=>{
      e.stopPropagation();
      const open=menuPopover.style.display==='block';
      if (!open) {
        qs('.th-review-panel')?.classList.remove('shown', 'open');
        qs('.th-btn-review')?.classList.remove('active');
      }
      menuPopover.style.display=open?'none':'block';
      menuBtn.classList.toggle('active',!open);
    });
    // 点菜单项后收起（编辑/刷新/世界书）
    menuPopover.querySelectorAll('.th-menu-item').forEach(it=>it.addEventListener('click',()=>{
      if((it as HTMLButtonElement).disabled) return;
      menuPopover.style.display='none';
      menuBtn.classList.remove('active');
    }));
    // 点外部收起
    __doc.addEventListener('click',(e:MouseEvent)=>{
      if(menuPopover.style.display!=='block') return;
      const t=e.target as HTMLElement;
      if(!menuPopover.contains(t) && t!==menuBtn) {
        menuPopover.style.display='none';
        menuBtn.classList.remove('active');
      }
    }, __sigOpt());
  }
  // 外观设置 + API 设置（移除 disabled 占位并启用）
  qs('.th-btn-appearance')?.removeAttribute('disabled');
  qs('.th-btn-api-settings')?.removeAttribute('disabled');
  qs('.th-btn-appearance')?.addEventListener('click',()=>{ try { openAppearanceSettings(); } catch(e){ console.error('[此间天地] openAppearanceSettings error:',e); toastr?.error?.('外观设置打开失败'); } });
  qs('.th-btn-api-settings')?.addEventListener('click',()=>{ try { openApiSettings(); } catch(e){ console.error('[此间天地] openApiSettings error:',e); toastr?.error?.('API 设置打开失败'); } });
  qs('.th-btn-init-manager')?.removeAttribute('disabled');
  qs('.th-btn-init-manager')?.addEventListener('click',()=>{ try { void openInitManager(); } catch(e){ console.error('[此间天地] openInitManager error:',e); toastr?.error?.('初始化管理打开失败'); } });
  // AI 总结注入
  qs('.th-btn-ai-summarize')?.removeAttribute('disabled');
  qs('.th-btn-ai-summarize')?.addEventListener('click',()=>{ try { openAiSummarize(); } catch(e){ console.error('[此间天地] openAiSummarize error:',e); toastr?.error?.('AI 总结注入打开失败'); } });
  qs('.th-btn-prompt-settings')?.removeAttribute('disabled');
  qs('.th-btn-prompt-settings')?.addEventListener('click',()=>{ try { openPromptSettings(); } catch(e){ console.error('[此间天地] openPromptSettings error:',e); toastr?.error?.('提示词编辑打开失败'); } });
  // 激活监控 & 历法节日自动调度
  qs('.th-btn-activation-monitor')?.removeAttribute('disabled');
  qs('.th-btn-activation-monitor')?.addEventListener('click',()=>{ try { openActivationMonitor(); } catch(e){ console.error('[此间天地] openActivationMonitor error:',e); toastr?.error?.('激活监控打开失败'); } });
  qs('.th-btn-calendar-sync')?.addEventListener('click',()=>{ try { void openCalendarSyncModal(); } catch(e){ console.error('[此间天地] openCalendarSyncModal error:',e); toastr?.error?.('历法调度面板打开失败'); } });
  qs('.th-btn-wb-console')?.addEventListener('click',()=>{ try { void openWbTriggerConsole(); } catch(e){ console.error('[此间天地] openWbTriggerConsole error:',e); toastr?.error?.('世界书控制台打开失败'); } });
  qs('.th-btn-local-gallery')?.addEventListener('click',()=>{ try { openLocalGalleryModal(); } catch(e){ console.error('[此间天地] openLocalGalleryModal error:',e); toastr?.error?.('本地图库打开失败'); } });
  qs('.th-world-pill-date')?.addEventListener('click',(e:MouseEvent)=>{ if(isEditMode) return; e.stopPropagation(); try { void openCalendarSyncModal(); } catch(err){ console.error('[此间天地] openCalendarSyncModal error:',err); } });
  // NPC在场筛选按钮（含持久化）
  qsa('.th-npc-filter-btn[data-filter]').forEach(btn=>btn.addEventListener('click',function(this:HTMLElement){
    const f=this.getAttribute('data-filter') as 'all'|'present'|'absent';
    if(!f) return;
    npcFilter=f;
    savePersistedNpcFilter(f);
    qsa('.th-npc-filter-btn[data-filter]').forEach(b=>b.classList.remove('active'));
    this.classList.add('active');
    applyPresenceBtn();
    renderNpcView();
  }));
  // NPC 网格列数手动切换（1/2/3），点击循环 + localStorage 持久化
  (function bindColsSwitcher() {
    const COLS_KEY = '_th_npc_cols_v2';
    let cols = 2;
    try { cols = parseInt(localStorage.getItem(COLS_KEY) || '2', 10); } catch (e) { void e; }
    if (![1, 2, 3].includes(cols)) cols = 2;
    function apply() {
      const grid = qs('.th-npc-grid');
      if (grid) grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      const btn = qs('.th-btn-cols-switcher');
      if (btn) { btn.textContent = String(cols); btn.setAttribute('data-cols', String(cols)); }
      // 名册卡片态也是网格 → 跟着一起切列数（极简行态不受影响，inline 已清空）
      const roster = qs<HTMLElement>('.th-roster-list');
      if (roster && roster.classList.contains('is-card')) {
        roster.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      }
    }
    apply();
    const btn = qs('.th-btn-cols-switcher');
    btn?.addEventListener('click', () => {
      cols = cols >= 3 ? 1 : cols + 1;
      try { localStorage.setItem(COLS_KEY, String(cols)); } catch (e) { void e; }
      apply();
    });
  })();
  // 名册（离场）分区折叠 —— 只切 class，不动数据，localStorage 记住状态
  (function bindRosterFold() {
    const FOLD_KEY = '_th_roster_folded_v2';
    const sec = qs<HTMLElement>('.th-roster-sec');
    if (!sec) return;
    try { if (localStorage.getItem(FOLD_KEY) === '1') sec.classList.add('is-folded'); } catch (e) { void e; }
    qs('.th-roster-toggle')?.addEventListener('click', (e: Event) => {
      // 模式切换按钮长在 header 里，点它不该顺手把整个分区折起来
      if ((e.target as HTMLElement)?.closest('.th-btn-roster-mode')) return;
      const folded = sec.classList.toggle('is-folded');
      try { localStorage.setItem(FOLD_KEY, folded ? '1' : '0'); } catch (e) { void e; }
    });
  })();
  // 名册显示模式切换：极简一行 ↔ 与在场相同的完整卡片（离场角色也能看全卡）
  (function bindRosterMode() {
    rosterMode = loadPersistedRosterMode();
    applyRosterModeBtn();
    qs('.th-btn-roster-mode')?.addEventListener('click', (e: Event) => {
      e.stopPropagation();
      rosterMode = rosterMode === 'card' ? 'row' : 'card';
      savePersistedRosterMode(rosterMode);
      applyRosterModeBtn();
      // 名册折叠时切模式看不到效果 → 顺手展开
      const sec = qs<HTMLElement>('.th-roster-sec');
      if (sec?.classList.contains('is-folded')) {
        sec.classList.remove('is-folded');
        try { localStorage.setItem('_th_roster_folded_v2', '0'); } catch (e) { void e; }
      }
      renderNpcView();
    });
  })();
  // 在场/离场切换（合并"在场"+"不在场"两个按钮为一个，点击循环 present↔absent）
  // 不影响 npcFilter='all' 状态——点"全部"按钮正常切回全显示
  // applyPresenceBtn() 定义在模块顶层，启动时 init 也能同步
  applyPresenceBtn();
  const presenceBtn = qs('.th-btn-presence-switcher');
  presenceBtn?.addEventListener('click', () => {
    // 'all' → 'present'；'present' → 'absent'；'absent' → 'present'
    npcFilter = (npcFilter === 'present') ? 'absent' : 'present';
    savePersistedNpcFilter(npcFilter);
    applyPresenceBtn();
    // 同步 .th-npc-filter-btn（含"全部"）的 active 状态
    qsa('.th-npc-filter-btn[data-filter]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-filter') === npcFilter);
    });
    renderNpcView();
  });
  // NPC 搜索（姓名 + 身份）—— 实时过滤 + 防抖 150ms + 持久化
  (function bindNpcSearch() {
    const input = qs<HTMLInputElement>('.th-npc-search');
    const clearBtn = qs<HTMLButtonElement>('.th-npc-search-clear');
    if (!input) return;
    // 启动时从 localStorage 恢复（如果 init 还没设值就设上；init 已设就以 init 为准）
    if (!npcSearchText) npcSearchText = loadPersistedNpcSearch();
    input.value = npcSearchText;
    function applyClearVisible() {
      if (!clearBtn) return;
      clearBtn.style.display = input && input.value ? 'flex' : 'none';
    }
    applyClearVisible();
    input.addEventListener('input', () => {
      applyClearVisible();
      if (_npcSearchTimer !== null) window.clearTimeout(_npcSearchTimer);
      _npcSearchTimer = window.setTimeout(() => {
        _npcSearchTimer = null;
        npcSearchText = input.value;
        savePersistedNpcSearch(npcSearchText);
        renderNpcView();
      }, 150);
    });
    // Esc 清空
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && input.value) {
        e.preventDefault();
        input.value = '';
        npcSearchText = '';
        savePersistedNpcSearch('');
        applyClearVisible();
        renderNpcView();
      }
    });
    // × 按钮清空
    clearBtn?.addEventListener('click', () => {
      input.value = '';
      npcSearchText = '';
      savePersistedNpcSearch('');
      applyClearVisible();
      renderNpcView();
      input.focus();
    });
  })();
  // NPC 卡片 3D tilt —— 鼠标位置驱动 rotateX/Y ±6°，mouseleave 平滑复位
  // 不动 .th-fab-panel（硬约束：transform 都在 .th-npc-card 自身），perspective 内联到 transform
  (function bindNPCCardTilt() {
    const grid = qs('.th-npc-grid');
    if (!grid) return;
    // v2：卡片从 ~120px 变成 ~640px 高，同样角度的位移被高度放大数倍 →
    // 角度 6°→2°、透视 800→1600（越大越平），位移收到肉眼可辨但不晃的程度
    const TILT_MAX = 2;            // ±2°
    const PERSPECTIVE = 1600;      // 透视 1600px
    // 与 CSS :hover 的 transform 保持一致（v2 块里同步收成 -2px / 1.004）
    const HOVER_TRANSFORM = 'translateY(-2px) scale(1.004)';
    const pending = new WeakMap<HTMLElement, number>();
    function applyTilt(card: HTMLElement, e: MouseEvent) {
      const r = card.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const dx = (e.clientX - r.left - r.width / 2) / (r.width / 2);   // -1 ~ 1
      const dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      card.style.transform =
        `perspective(${PERSPECTIVE}px) ${HOVER_TRANSFORM}` +
        ` rotateX(${-dy * TILT_MAX}deg) rotateY(${dx * TILT_MAX}deg)`;
    }
    grid.addEventListener('mousemove', (e: MouseEvent) => {
      const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('.th-npc-card');
      if (!card) return;
      if (pending.has(card)) return; // rAF 节流：每张卡每帧最多 1 次
      const ev = e; const c = card;
      const id = requestAnimationFrame(() => {
        pending.delete(c);
        applyTilt(c, ev);
      });
      pending.set(card, id);
    });
    grid.addEventListener('mouseout', (e: MouseEvent) => {
      const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('.th-npc-card');
      if (!card) return;
      // 鼠标移到卡内子元素不算离开
      const related = e.relatedTarget as Node | null;
      if (related && card.contains(related)) return;
      const id = pending.get(card);
      if (id !== undefined) { cancelAnimationFrame(id); pending.delete(card); }
      card.style.transform = ''; // 清 inline style，让 CSS :hover transform 接管
    });
  })();
  qs('.th-btn-edit')?.addEventListener('click',()=>{toggleEditMode();});
  qs('.th-btn-exit-edit')?.addEventListener('click',()=>{if(isEditMode) toggleEditMode();});
  bindReviewDrawer({ syncTopbarBottom, sigOpt: __sigOpt, clearReviewUnsub: () => { __reviewPanelUnsub?.(); __reviewPanelUnsub = null; }, setReviewUnsub: (fn) => { __reviewPanelUnsub = fn; }, getCurrentStatusData, getUserKey, refresetH });
  // 标题区两枚皇冠分工（外框窄条删除后，三件事全在顶栏上）：
  //   左皇冠 = 全屏/还原（Shell.vue 绑，本文件不管）
  //   右皇冠 = 折叠正文只留顶栏（原来标题自己的功能，让位给"收起为球"后搬到这里）
  //   标题文字 = 收起为悬浮球（Shell.vue 绑）
  qs('.th-title-crown-r')?.addEventListener('click',(e:Event)=>{ e.stopPropagation(); toggleCollapse(); });

  // 头像
  qs('.th-avatar-upload')?.addEventListener('click',()=>{const u=avatarImages['user']||'';if(u)showImage(u);else{(window as any).__galleryTarget__='';uploadingTarget='user';qs<HTMLInputElement>('.th-avatar-file-input')?.click();}});
  qs('.th-avatar-btn-upload')?.addEventListener('click',(e:Event)=>{e.stopPropagation();(window as any).__galleryTarget__='';uploadingTarget='user';qs<HTMLInputElement>('.th-avatar-file-input')?.click();});
  qs('.th-avatar-btn-delete')?.addEventListener('click',(e:Event)=>{e.stopPropagation();deleteAvatar('user');});
  qs('.th-avatar-btn-gallery')?.addEventListener('click',(e:Event)=>{e.stopPropagation();openGalleryModal('user',getUN(currentData||{}));});

  // 文件上传（支持头像和画廊）
  const fi=qs<HTMLInputElement>('.th-avatar-file-input');
  if(fi) fi.addEventListener('change',function(this:HTMLInputElement){
    if(!this.files||!this.files.length) return;
    const files=Array.from(this.files);
    const total=files.length;
    const galleryTarget=(window as any).__galleryTarget__||'';
    if(galleryTarget){
      // 画廊多图上传：先快照 files 数组，避免下方 this.value='' 清空 this.files 导致 loaded===0 永不刷新
      let loaded=0;
      const finishOne=()=>{
        loaded++;
        if(loaded===total){
          const gd=(window as any).__galleryDisplay__||'';
          (window as any).__galleryTarget__='';
          (window as any).__galleryDisplay__='';
          closeModal2();
          openGalleryModal(galleryTarget,gd||undefined);
        }
      };
      files.forEach(file=>{
        const r=new FileReader();
        r.onload=()=>{ addNPCGalleryImage(galleryTarget,r.result as string); finishOne(); };
        r.onerror=()=>{ finishOne(); };
        r.readAsDataURL(file);
      });
    } else {
      const tgt=(window as any).__uploadTarget__||uploadingTarget||'user';
      const r=new FileReader();
      r.onload=()=>{ avatarImages[tgt]=r.result as string; saveImages(); if(tgt==='user')renderUserAvatar(); else if(currentData)renderNPCGrid(currentData); (window as any).__uploadTarget__=''; };
      r.readAsDataURL(files[0]);
    }
    this.value='';
  });

  // 属性按钮 click + hover
  qs('.th-btn-attr-modal')?.addEventListener('click',()=>{if(!currentData)return;const u=getUser(currentData);const ukey=getUserKey(currentData);openAttrModal(getUN(currentData),_.get(u,'属性',{})||{},ukey+'.属性');});
  qs('.th-btn-attr-modal')?.addEventListener('mouseenter',function(this:HTMLElement){
    if(!currentData) return;
    const u=getUser(currentData); const attrs=_.get(u,'属性',{})||{};
    const html=buildAttrBarHtml(attrs);
    showHoverTip(this,'attr',{name:getUN(currentData),html:html});
  });
  qs('.th-btn-attr-modal')?.addEventListener('mouseleave',()=>{hideHoverTip();});

  // 姿态/身体 hover 显示信息 + click 弹详情编辑弹窗
  qs('.th-pb-posture')?.addEventListener('mouseenter',function(this:HTMLElement){
    const text=this.getAttribute('data-pb-text')||'';
    showHoverTip(this,'pb',{icon:'fa-solid fa-child-reaching',label:'姿态动作',content:text});
  });
  qs('.th-pb-posture')?.addEventListener('mouseleave',()=>{hideHoverTip();});
  qs('.th-pb-posture')?.addEventListener('click',function(this:HTMLElement){
    const text=this.getAttribute('data-pb-text')||'';
    const path=this.getAttribute('data-pb-path')||'';
    const h=isEditMode?editableTextarea(text,path):`<div class="th-modal-text">${esc(text)}</div>`;
    openModal('<i class="fa-solid fa-child-reaching"></i> 姿态动作',h);
  });

  qs('.th-pb-body')?.addEventListener('mouseenter',function(this:HTMLElement){
    const text=this.getAttribute('data-pb-text')||'';
    showHoverTip(this,'pb',{icon:'fa-solid fa-hand-holding-heart',label:'身体状态',content:text});
  });
  qs('.th-pb-body')?.addEventListener('mouseleave',()=>{hideHoverTip();});
  qs('.th-pb-body')?.addEventListener('click',function(this:HTMLElement){
    const text=this.getAttribute('data-pb-text')||'';
    const path=this.getAttribute('data-pb-path')||'';
    const h=isEditMode?editableTextarea(text,path):`<div class="th-modal-text">${esc(text)}</div>`;
    openModal('<i class="fa-solid fa-hand-holding-heart"></i> 身体状态',h);
  });

  const _ov1CloseHost=qs('.th-modal-overlay');
  (_ov1CloseHost?.querySelector('.th-modal-close')||qs('.th-modal-close'))?.addEventListener('click',closeModal);
  qs2('.th-modal-close-2')?.addEventListener('click',closeModal2);
  let _ov2DownOnSelf = false;
  const _ov2El = qs2('.th-modal-overlay-2');
  _ov2El?.addEventListener('pointerdown', (e: Event) => { _ov2DownOnSelf = e.target === _ov2El; });
  _ov2El?.addEventListener('click',function(this:HTMLElement,e:Event){
    const hitSelf = _ov2DownOnSelf && e.target===this;
    _ov2DownOnSelf = false;
    if(hitSelf && !this.classList.contains('th-phone-overlay')) closeModal2();
  });
  let _ov1DownOnSelf = false;
  _ov1CloseHost?.addEventListener('pointerdown', (e: Event) => { _ov1DownOnSelf = e.target === _ov1CloseHost; });
  _ov1CloseHost?.addEventListener('click',function(this:HTMLElement,e:Event){
    const hitSelf = _ov1DownOnSelf && e.target===this;
    _ov1DownOnSelf = false;
    if(!hitSelf) return;
    const detailEl=qs('#th-grid-detail');
    if(detailEl&&detailEl.style.display!=='none'){
      detailEl.style.display='none'; detailEl.innerHTML='';
      const gridEl=detailEl.previousElementSibling as HTMLElement;
      if(gridEl) gridEl.style.display='';
      return;
    }
    const openFolds=Array.from(this.querySelectorAll<HTMLElement>('.th-fold-detail')).filter(d=>d.style.display!=='none');
    if(openFolds.length){
      openFolds.forEach(d=>{ d.style.display='none'; d.innerHTML=''; const arrow=(d.previousElementSibling as HTMLElement|null)?.querySelector('.th-fold-arrow'); if(arrow) arrow.innerHTML='<i class="fa-solid fa-chevron-down"></i>'; });
      return;
    }
    closeModal();
  });
  (_ov1CloseHost?.querySelector('.th-modal-body')||qs('.th-modal-body'))?.addEventListener('click',function(this:HTMLElement,e:Event){
    const target=e.target as HTMLElement;
    if(target.closest('button')||target.closest('input')||target.closest('textarea')||target.closest('.th-block')||target.closest('.th-fold-trigger')||target.closest('.th-fold-detail')||target.closest('#th-grid-detail')) return;
    const detailEl=qs('#th-grid-detail');
    if(detailEl&&detailEl.style.display!=='none'){
      detailEl.style.display='none'; detailEl.innerHTML='';
      const gridEl=detailEl.previousElementSibling as HTMLElement;
      if(gridEl) gridEl.style.display='';
    }
  });
  qs('.th-image-overlay')?.addEventListener('click',hideImage);
  qs('.th-image-close')?.addEventListener('click',(e:Event)=>{e.stopPropagation();hideImage();});
  __doc.addEventListener('keydown',(e:KeyboardEvent)=>{
    if (e.defaultPrevented || __doc.querySelector('.th-tap-overlay') || __doc.querySelector('.th-dlg-overlay:not([aria-hidden="true"]), .th-review-edit-modal, .popup:not([hidden]), #dialogue_popup:not([style*="display: none"])')) return;
    const img = qs<HTMLElement>('.th-image-overlay');
    if (e.key === 'Escape' && img && img.style.display !== 'none') {
      e.preventDefault(); e.stopPropagation(); hideImage(); return;
    }
    if (_modal2OverlayVisible()) {
      const ov2 = qs2<HTMLElement>('.th-modal-overlay-2');
      const modal = qs2<HTMLElement>('.th-modal-2');
      const isPhone = !!ov2?.classList.contains('th-phone-overlay');
      if (isPhone && modal && __doc.activeElement && __doc.activeElement !== __doc.body && !modal.contains(__doc.activeElement)) return;
      if (e.key === 'Escape') {
        const subClose = qs2<HTMLElement>('[data-thm-set]:not([hidden]) [data-cfg-act="close"], [data-thm-books]:not([hidden]) [data-bk="close"], [data-thm-l3].show [data-l3-act="close"], .th-ws-sheet-mask, .thw-wb-sheet-mask, .thw-mt-sheet-mask');
        const qsPop = qs2<HTMLElement>('[data-phone-qs-pop]:not([hidden])');
        e.preventDefault(); e.stopPropagation();
        if (qsPop) { qsPop.hidden = true; return; }
        if (subClose) { subClose.click(); return; }
        closeModal2();
        return;
      }
      if (e.key === 'Tab' && !isPhone) {
        const items = Array.from(modal?.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE) || []).filter(el => el.getClientRects().length && !el.closest('[hidden],[inert]'));
        const active = __doc.activeElement;
        if (!items.length) { e.preventDefault(); modal?.focus(); }
        else if (e.shiftKey && (active === items[0] || !modal?.contains(active))) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && (active === items[items.length - 1] || !modal?.contains(active))) { e.preventDefault(); items[0].focus(); }
      }
      return;
    }
    if (e.key === 'Escape') {
      const m1 = qs<HTMLElement>('.th-modal-overlay');
      if (m1 && m1.style.display !== 'none') { e.preventDefault(); e.stopPropagation(); closeModal(); return; }
      const pop = qs<HTMLElement>('.th-menu-popover.open');
      if (pop) { e.preventDefault(); e.stopPropagation(); pop.classList.remove('open'); }
    }
  }, __sigOptCapture());

  // 全局点击关闭浮动元素
  __doc.addEventListener('click',(e:Event)=>{
    const tip=__doc.querySelector<HTMLElement>('.th-hover-tip'); if(!tip||tip.style.display==='none') return;
    if(!(e.target as HTMLElement).closest('.th-block') && !(e.target as HTMLElement).closest('.th-hover-tip')){
      tip.style.display='none';
    }
  }, __sigOpt());
}

// ================================================================
//  初始化（脚本版本：由外壳 Shell.vue 在 onMounted 时调用 setupStatusBar）
// ================================================================
// 一次性迁移：补全历史单向关联数据（A→B 存在但 B→A 缺失）。flag 防重复。
// 在 setupStatusBar 启动时调用一次。
let __mvuOff: { destroy?: () => void } | null = null;
let __lastMessageId: number | null = null;
let __lastStatHash: string | null = null;

export function _statDataHash(data: any): string {
  try { return JSON.stringify(data); } catch(e) { void e; return ''; }
}

// 写入基线：薄包装，委托给数据层 setReviewBaseline（深拷贝快照），
// 同时刷新本地 __lastStatHash 供 poll/event 变化检测短路用。
function syncReviewBaseline(data: Record<string, any> | null | undefined): void {
  setReviewBaseline(data);
  if (data != null) __lastStatHash = _statDataHash(data);
  else __lastStatHash = null;
}

// 轮询策略：「初始化高频 + 稳定期低频兜底」。
// 设计：
//   - 初始化阶段（stat_data 尚未读到）每 INIT_POLL_MS 轮询一次，直到拿到数据或 INIT_POLL_TIMEOUT 超时。
//   - 拿到数据后切到低频兜底 LOW_POLL_MS；基线已同步时 collectStatDataChange 会 isEqual 短路，
//     所以低频 poll 在「无外部变化」时基本是 1 次 readData + 1 次 scheduleRender，性能可接受。
//   - event（VARIABLE_UPDATE_ENDED）+ 本地编辑统一采集仍是主路径。
//   - 手动刷新按钮（th-btn-refresh）走 manualRefresh() → readData + collectStatDataChange。
const INIT_POLL_MS = 500;
const INIT_POLL_TIMEOUT_MS = 15000;
const LOW_POLL_MS = 10000; // 10s 兜底

let __lowPollTimer: number | null = null;
let __initPollTimer: number | null = null;
let __initPollStartedAt: number = 0;
let __initPollDone = false;

function startPersistentPoll(): void {
  if (__lowPollTimer !== null || __initPollTimer !== null) return;

  const tick = (label: string) => {
    try {
      if (isReviewWriting()) {
        const guardedData = readData();
        if (guardedData) syncReviewBaseline(guardedData);
        scheduleRender();
        return;
      }
      const data = readData();
      if (!data) return;
      // 楼层号变化 → 新聊天/新楼层 → 清队列 + 自动同意 pending
      const h = _statDataHash(data);
      if (!h) return;
      let curMsgId: number = -1;
      try { curMsgId = getLastMessageId(); } catch(e) { void e; }
      let shouldRender = false;
      if (__lastMessageId !== null && curMsgId !== __lastMessageId) {
        // 新楼层到达：仅自动放行早于当前楼层的 pending 审核项，避免误清空本楼层刚到达的待审项
        try { approveAllPending(curMsgId >= 0 ? curMsgId : undefined); } catch(e) { void e; }
        shouldRender = true;
      }
      __lastMessageId = curMsgId;
      // hash 变化或基线尚未建立 → 统一采集；基线已同步时 isEqual 短路。
      if (h !== __lastStatHash || !getReviewBaseline()) {
        try { collectStatDataChange(data, { snapshot: true, label }); } catch(e) { void e; }
        syncWorldbooksForMvuTransition(data);
        shouldRender = true;
      }
      if (shouldRender) scheduleRender();
    } catch(e) { void e; }
  };

  const lowTick = () => { if (!__doc.hidden) tick('poll:low'); };
  if (currentData && getReviewBaseline()) {
    __initPollDone = true;
    __lowPollTimer = window.setInterval(lowTick, LOW_POLL_MS);
    return;
  }
  tick('poll:init');
  __initPollStartedAt = Date.now();
  __initPollDone = false;
  const initStep = () => {
    if (__initPollDone) return;
    tick('poll:init');
    const elapsed = Date.now() - __initPollStartedAt;
    if ((currentData && getReviewBaseline()) || elapsed >= INIT_POLL_TIMEOUT_MS) {
      __initPollDone = true;
      if (__initPollTimer !== null) { window.clearInterval(__initPollTimer); __initPollTimer = null; }
      __lowPollTimer = window.setInterval(lowTick, LOW_POLL_MS);
    }
  };
  __initPollTimer = window.setInterval(initStep, INIT_POLL_MS);
}

/**
 * 由外壳调用，在 wrapper DOM 已挂到酒馆主页面 body 后初始化状态栏行为。
 * 返回 destroy 用于卸载脚本时清理全局监听 / 定时器 / 额外创建的 DOM。
 */
export async function setupStatusBar(signal?: AbortSignal): Promise<{ destroy: () => void }> {
  const cancelled = { destroy: () => {} };
  if (signal?.aborted) return cancelled;
  try {
    if (!hasVariableApi()) await waitUntil(() => !!signal?.aborted || hasVariableApi(), 150, 15000);
    if (signal?.aborted) return cancelled;
  } catch (e) {
    if (signal?.aborted) return cancelled;
    throw e;
  }
  // 重置 AbortController（多次挂载需要新的 controller），随后安装图标替换并挂全局委托监听
  resetAbortController();
  resetCalendarSyncCache();
  resetLocationSyncSession();
  installFaStrip();
  bindGlobalEditDelegation();

  // 一次性迁移：补全历史单向关联数据（flag 防重复）
  migrateBidirectionalLinks();

  // 开机即挂世界书激活监听（面板未开也持续记录最近若干轮激活）
  try { startActivationMonitor(); } catch (e) { void e; }

  // 暴露给 NPC 详情弹窗内联 onclick 调用
  const w_any = window as any;
  const p_any = (() => { try { return window.parent as any; } catch(e){ void e; return null; } })();
  w_any.__uploadTarget__ = '';
  if (p_any && p_any !== w_any) {
    try {
      p_any.__uploadTarget__ = '';
      p_any.__galleryTarget__ = '';
    } catch(e){ void e; }
  }

  let __nsfwOff: (() => void) | null = null;
  const teardown = () => {
    try { disposeUiKit(); } catch(e){ void e; }
    _modal2FocusRevision += 1;
    _modal2FocusCleanup?.();
    _modal2Stack = []; _modal2Opener = null; _modal2CurrentRevive = undefined;
    try { getAbortController().abort(); } catch(e){ void e; }
    if (__lowPollTimer !== null) { try { window.clearInterval(__lowPollTimer); } catch(e){ void e; } __lowPollTimer = null; }
    if (__initPollTimer !== null) { try { window.clearInterval(__initPollTimer); } catch(e){ void e; } __initPollTimer = null; }
    if (_renderTimer !== null) { try { clearTimeout(_renderTimer); } catch(e){ void e; } _renderTimer = null; _renderScheduled = false; }
    if (_npcSearchTimer !== null) { try { window.clearTimeout(_npcSearchTimer); } catch(e){ void e; } _npcSearchTimer = null; }
    try { __nsfwOff?.(); } catch(e){ void e; }
    __nsfwOff = null;
    try { destroyMap(); } catch(e){ void e; }
    try { __mvuOff?.destroy?.(); } catch(e){ void e; }
    __mvuOff = null;
    try { __reviewPanelUnsub?.(); } catch(e){ void e; }
    __reviewPanelUnsub = null;
    try { __doc.querySelector('.th-review-edit-modal')?.remove(); } catch(e){ void e; }
    try { destroyHoverTips(); } catch(e){ void e; }
    try { removePortaledModal1(); removePortaledModal2(); removePortaledImageOverlay(); } catch(e){ void e; }
    try { stopActivationMonitor(); } catch(e){ void e; }
    try { stopPhoneClock(); } catch(e){ void e; }
    try { stopPhoneDrag(); } catch(e){ void e; }
    try { delete (getRoot() as any).__thStatusBarData; } catch(e){ void e; }
    try { disposeWorldAppBridge(); } catch(e){ void e; }
    try { disposeAiChatBridge(); } catch(e){ void e; }
    try {
      const pw = (() => { try { return window.parent as any; } catch(e){ void e; return null; } })();
      for (const w of [window as any, pw]) {
        if (!w) continue;
        try { delete w.__deleteAvatar__; delete w.__uploadTarget__; delete w.__galleryTarget__; delete w.__galleryDisplay__; } catch(e){ void e; }
      }
    } catch(e){ void e; }
    try { disposeReviewCenter(); disposeModalResize(); disposeAppearance(); revokeLightboxBlob(); } catch(e){ void e; }
    try { __body.classList.remove('th-world-active', 'th-modal-open', 'th-modal2-open', 'th-dragging-active'); } catch(e){ void e; }
    try { restoreFaStrip(); } catch(e){ void e; }
  };

  try {
    // 正则替换环境不一定有 MVU iframe 对象；主数据读取优先依赖酒馆助手变量 API。
    if (!(window as any).Mvu) {
      try { (window as any).Mvu = getRoot().Mvu; } catch(e) { void e; }
    }
    // 单次读取 {type:'chat'} 变量，同时取回头像与画廊数据
    const chatVars = (() => { try { return safeGetVariables({type:'chat'}); } catch(e){ return {} as Record<string,any>; } })();
    const im = _.get(chatVars, IMG_KEY, {});
    avatarImages = im && typeof im === 'object' ? im : {};
    const g = _.get(chatVars, GALLERY_KEY, {});
    galleryImages = g && typeof g === 'object' ? g : {};
    avatarVersion++;
    avatarColorMap = {};
    const w=gw(); if(!w) throw new Error('[前端悬浮球V1] th-status-wrapper 未在主页面找到');
    w.setAttribute('data-th-id',_wrapperId);
    initUiKit();
    // 世界壳/二级弹窗脱离主面板容器：把 .th-modal-overlay-2 从 wrapper 移到父页 body，
    // 使其 position:fixed 相对视口、不被主面板的 containing block(玻璃/transform)/stacking-context 囚住裁剪。
    // 必须在 bindEvents() 之前，让关闭钮/点空白/Esc 监听绑到已 portal 的节点。
    try { portalModal1ToBody(); portalModal2ToBody(); portalImageOverlayToBody(); } catch(e){ void e; }
    // 前端悬浮球V1：读取上次保存的 NPC 筛选并应用到按钮的 active 状态
    npcFilter = loadPersistedNpcFilter();
    // 读取上次保存的 NPC 搜索文本（在 refresetH 之前，让首次 render 用正确 searchText）
    npcSearchText = loadPersistedNpcSearch();
    // 名册显示模式同样要在首次 render 前就位，否则第一帧总是极简行再被 bindEvents 改
    rosterMode = loadPersistedRosterMode();
    try {
      qsa('.th-npc-filter-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-filter') === npcFilter);
      });
    } catch(e){ void e; }
    // 同步合并后的在场/离场按钮 textContent + active
    try { applyPresenceBtn(); } catch(e){ void e; }
    // 不操作 iframe.frameElement 的 overflow——外壳 Shell.vue 直接挂在 body 上。
    // 启动时应用上次保存的外观设置(给 wrapper 加 data-* + 变量,在 render 前生效)
    try { initAppearance(); } catch(e){ console.warn('[此间天地] 外观设置应用失败',e); }
    refresetH(); bindEvents();
    void autoSeedInitialWorldbookData();
    // 注入审核系统依赖（getMvu + getCurrentMessageId + onWriteback 触发 scheduleRender）
    try {
      configureReview({
        getMvu,
        getCurrentMessageId: () => { try { return getLastMessageId(); } catch (e) { void e; return -1; } },
        getChatId: () => { try { return String(getRoot()?.SillyTavern?.getCurrentChatId?.() || ''); } catch { return ''; } },
        readStatData: () => readData(),
        writeStatData: (next) => { currentData = next; return saveData(next); },
        onWriteback: () => { scheduleRender(); },
      });
    } catch(e) { void e; }
    // 兜底轮询 + Mvu 事件监听
    startPersistentPoll();
    try{
      const localEventOn = (window as any).eventOn || getRoot().eventOn;
      const localEventOff = (window as any).eventRemoveListener || getRoot().eventRemoveListener
        || (window as any).eventOff || getRoot().eventOff;
      const mvu = getMvu();
      if(typeof localEventOn==='function'&&mvu?.events?.VARIABLE_UPDATE_ENDED){
        const handler = (newVars: any, _oldVars: any) => {
          if (isReviewWriting()) { scheduleRender(); return; }
          try {
            const newData = _.get(newVars, 'stat_data', {});
            if (newData && typeof newData === 'object') {
              collectStatDataChange(newData, { snapshot: true, label: 'event' });
              syncWorldbooksForMvuTransition(newData);
            }
          } catch(e) { void e; }
          scheduleRender();
        };
        const sub = localEventOn(mvu.events.VARIABLE_UPDATE_ENDED, handler);
        __mvuOff = { destroy: () => {
          try {
            if (sub && typeof sub.stop === 'function') sub.stop();
            else if (typeof localEventOff === 'function') localEventOff(mvu.events.VARIABLE_UPDATE_ENDED, handler);
          } catch(e){ void e; }
        }};
      }
      if (typeof localEventOn === 'function' && mvu?.events?.VARIABLE_INITIALIZED) {
        const initHandler = () => { try { clearReviewAll(); } catch(e) { void e; } };
        const subInit = localEventOn(mvu.events.VARIABLE_INITIALIZED, initHandler);
        const prevDestroy = __mvuOff?.destroy;
        __mvuOff = { destroy: () => {
          try { if (subInit && typeof subInit.stop === 'function') subInit.stop(); else if (typeof localEventOff === 'function') localEventOff(mvu.events.VARIABLE_INITIALIZED, initHandler); } catch(e){ void e; }
          try { prevDestroy?.(); } catch(e) { void e; }
        }};
      }
      if (typeof localEventOn === 'function') {
        const newMsgHandler = () => {
          try {
            const curId = (() => { try { return getLastMessageId(); } catch { return -1; } })();
            approveAllPending(curId >= 0 ? curId : undefined);
          } catch(e) { void e; }
        };
        const messageReceived = (window as any).tavern_events?.MESSAGE_RECEIVED || (getRoot() as any)?.tavern_events?.MESSAGE_RECEIVED || 'message_received';
        let subMsg: any = null;
        try { subMsg = localEventOn(messageReceived, newMsgHandler); } catch(e) { void e; }
        const prevDestroy = __mvuOff?.destroy;
        __mvuOff = { destroy: () => {
          try { if (subMsg && typeof subMsg.stop === 'function') subMsg.stop(); else if (typeof localEventOff === 'function') localEventOff(messageReceived, newMsgHandler); } catch(e){ void e; }
          try { prevDestroy?.(); } catch(e) { void e; }
        }};
      }
    }catch(e){ void e; }
  } catch(e) { teardown(); throw e; }

  try { __nsfwOff = bindNsfwToggleControl(); } catch(e) { void e; }
  try { initModalResizeControls(); } catch(e) { void e; }
  // 异步初始化本地角色图库（零卡顿 WebP 缩略图队列），缩略图就绪时自动防抖重绘
  const onLocalGalleryUpd = () => { avatarVersion++; clearRenderCache(); scheduleRender(); };
  window.addEventListener('th-local-gallery-updated', onLocalGalleryUpd, __sigOpt());
  void initLocalGallery(currentData?.['NPC'] ? Object.keys(currentData['NPC']) : []);

  // 把数据/函数暴露到 parent window，让 Shell.vue 能访问
  getRoot().__thStatusBarData = {
    getCurrentData: () => currentData,
    getAvatarImages,
    showItemsHoverTip,
    showSkillsHoverTip,
    showHoverTip,
    hideHoverTip,
    openUserBag,
    openUserSkill,
    openAttrModal,
    openModal,
    getUser,
    getUserKey,
    getUN,
    buildAttrBarHtml,
    isEditMode: () => isEditMode,
    editableTextarea,
    esc,
    bindBlockHoverAndClick
  };

  return { destroy: teardown };
}

registerStatusBarBridge({
  openModal, closeModal, openModal2, closeModal2, closeAllModal2, showImage,
  getCurrentStatusData, getUserKey, getUN, saveData, renderCurrent, getStatusEditMode,
  toggleStatusEditMode: () => { toggleEditMode(); return isEditMode; },
  deleteStatEntry, commitAdd, toggleClothingField, getDefaultEntry,
  getAvatarImages, getAvatarFullUrl, getAvatarColor, deleteAvatar, setUploadingTarget,
  getNPCGallery, deleteNPCGalleryImage, toggleNpcPresence, getDotCls, attrPct,
  openClothingListModal, bindBlockHoverAndClick,
  getCurrentFilterTag, setCurrentFilterTag, getCurrentlyCollapsed, setCurrentlyCollapsed,
});

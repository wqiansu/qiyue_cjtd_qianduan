/**
 * 大同层独立「世界平板（20 应用）」按需启动宿主
 *
 * 仅承载 20 应用世界平板（微信 / 世界演化 / 论坛 / 糖心 / 通话 / 小红书 / B站 / 日历 / 日记 / 浏览器 / 淘宝 / 美团 / 小剧场 / 记忆中心 / 工作台 / 世界设置），
 * 全部工坊与系统面板已由大同层原生 Vue 3 组件完全独立重做，不再挂载旧版 V1 一级弹窗。
 * 严格遵守 G9：.th-modal-overlay-2 与 .th-phone-host 零 transform / filter / backdrop-filter。
 */

import cssTokens from '../../前端悬浮球V1/styles/02-tokens.css?raw';
import cssBase from '../../前端悬浮球V1/styles/01-legacy-base.css?raw';
import cssAtlas from '../../前端悬浮球V1/styles/05-atlas.css?raw';
import cssWorldApps from '../../前端悬浮球V1/styles/06-world-apps-and-settings.css?raw';
import cssAppearance from '../../前端悬浮球V1/styles/07-appearance-bindings.css?raw';
import cssSakura from '../../前端悬浮球V1/styles/08-sakura-tablet-evolution.css?raw';
import cssUnifiedTablet from '../styles/dtc-world-tablet-theme.css?raw';

import { __body, __doc, _wrapperId, qs2 } from '../../前端悬浮球V1/lib/dom-utils';
import { registerStatusBarBridge, type AddKind, type OpenModal2Opts } from '../../前端悬浮球V1/lib/status-bar-bridge';
import { initUiKit, disposeUiKit } from '../../前端悬浮球V1/lib/world/ui-kit';
import { applyPhoneDrag, stopPhoneDrag } from '../../前端悬浮球V1/lib/world/phone-shell';
import { worldRuntime } from '../../前端悬浮球V1/lib/runtime-scope';
import { openWorldApp, disposeWorldAppBridge } from '../../前端悬浮球V1/modules/world/world-app';
import { getRoot } from '../../前端悬浮球V1/lib/tavern-api';
import { getLocalPrimaryAvatarUrl } from '../../前端悬浮球V1/lib/local-gallery';
import {
  addActorEntryLive,
  deleteActorEntryLive,
  getDefaultEditableEntry,
  readCustomAvatarMap,
  readRawStatData,
  resolveStatUserKey,
  saveCustomAvatarLive,
  saveRawStatData,
  toggleClothingFieldLive,
  toggleNpcPresenceLive,
} from './mvu-editor';

const ROLE_AVATAR_THUMB_BASE =
  'https://testingcf.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@main/src/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/%E8%A7%92%E8%89%B2%E5%9B%BE%E7%BC%A9%E7%95%A5/';
const ROLE_AVATAR_BASE =
  'https://media.githubusercontent.com/media/wqiansu/qiyue_cjtd_qianduan/main/src/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/%E8%A7%92%E8%89%B2%E5%9B%BE/';
const ROLE_AVATAR_NAMES = new Set([
  '伊蕾娜', '叶惊霜', '唐紫苏', '婉音', '师瑄瑄', '幻琉璃', '幽兰', '明月歌', '星露', '晏舒秋',
  '曹艾青', '月曦', '柳书意', '梦清月', '沐清雨', '泠幽', '清惜', '玉含霜', '白舞', '秦筝',
  '竹清清', '红雨叶', '绯樱', '羽柔子', '苏墨墨', '虞初见', '醉扶摇', '钟瑾', '陆雪琪', '雪千璃',
  '顾漫漫', '顾雪酥', '颜雪薇',
]);
const AVATAR_PALETTE = ['#e57a95', '#b992f2', '#8ebce2', '#6fd8b4', '#f0b872', '#d6a882'];

let bootstrapped = false;
let injectedStyleEl: HTMLStyleElement | null = null;
let unifiedSkinStyleEl: HTMLStyleElement | null = null;
let overlay2El: HTMLDivElement | null = null;
let imgOverlayEl: HTMLDivElement | null = null;
let keydownCleanup: (() => void) | null = null;
let refreshCallback: (() => void) | null = null;

type Modal2Frame = { revive?: () => void };
let modal2Stack: Modal2Frame[] = [];
let modal2CurrentRevive: (() => void) | undefined;
let modal2Restoring = false;

function readAvatarImages(): Record<string, string> {
  const out: Record<string, string> = { ...readCustomAvatarMap() };
  if (!out['user']) {
    const lu = getLocalPrimaryAvatarUrl('user');
    if (lu) out['user'] = lu;
  }
  const stat = readRawStatData();
  const npcNames = stat?.['NPC'] && typeof stat['NPC'] === 'object' ? Object.keys(stat['NPC']) : [];
  for (const n of new Set([...Array.from(ROLE_AVATAR_NAMES), ...npcNames])) {
    if (!n || n.startsWith('$') || n.startsWith('_')) continue;
    const key = 'npc:' + n;
    if (!out[key]) {
      const local = getLocalPrimaryAvatarUrl(key);
      if (local) out[key] = local;
      else if (ROLE_AVATAR_NAMES.has(n)) out[key] = ROLE_AVATAR_THUMB_BASE + encodeURIComponent(n) + '.jpg';
    }
  }
  return out;
}

function resolveFullUrl(u: string): string {
  if (!u) return '';
  if (u.startsWith(ROLE_AVATAR_THUMB_BASE)) {
    return u.replace(ROLE_AVATAR_THUMB_BASE, ROLE_AVATAR_BASE).replace(/\.jpg$/, '.png');
  }
  return u;
}

function isLegacyMounted(): boolean {
  return !!__doc.querySelector('.th-status-wrapper');
}

function ensureUnifiedTabletSkin(): void {
  if (unifiedSkinStyleEl?.isConnected) return;
  const style = __doc.createElement('style');
  style.setAttribute('data-dtc-world-tablet-skin', '1');
  style.textContent = cssUnifiedTablet.split(String.fromCharCode(0xfeff)).join('');
  __doc.head.appendChild(style);
  unifiedSkinStyleEl = style;
}

function ensureStylesInjected(): void {
  if (!injectedStyleEl?.isConnected && !isLegacyMounted()) {
    const style = __doc.createElement('style');
    style.setAttribute('data-dtc-world-tablet-css', '1');
    const clean = (s: string) => s.split(String.fromCharCode(0xfeff)).join('');
    style.textContent = [
      clean(cssTokens),
      clean(cssBase),
      clean(cssAtlas),
      clean(cssWorldApps),
      clean(cssAppearance),
      clean(cssSakura),
      `
.th-modal-overlay-2[data-dtc-standalone-world="1"] {
  position: fixed;
  inset: 0;
  z-index: 100300;
  display: none;
  align-items: center;
  justify-content: center;
  transform: none;
  filter: none;
}
.th-image-overlay[data-dtc-standalone-world="1"] {
  position: fixed;
  inset: 0;
  z-index: 100420;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(8, 6, 14, 0.86);
  cursor: zoom-out;
}
.th-image-overlay[data-dtc-standalone-world="1"] img {
  max-width: 92vw;
  max-height: 90vh;
  border-radius: 12px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
}
`,
    ].join('\n');
    __doc.head.appendChild(style);
    injectedStyleEl = style;
  }
  ensureUnifiedTabletSkin();
}

function ensureTabletHostDom(): void {
  if (!overlay2El?.isConnected) {
    const existing = __doc.querySelector<HTMLDivElement>('.th-modal-overlay-2[data-th-portal="1"]');
    if (existing) {
      overlay2El = existing;
    } else {
      const ov = __doc.createElement('div');
      ov.className = 'th-modal-overlay-2';
      ov.setAttribute('data-th-portal', '1');
      ov.setAttribute('data-th-owner', _wrapperId);
      ov.setAttribute('data-dtc-standalone-world', '1');
      ov.style.display = 'none';
      ov.innerHTML =
        '<div class="th-modal th-modal-2" role="dialog" aria-modal="true" tabindex="-1">' +
        '<div class="th-modal-header">' +
        '<div class="th-modal-title-2"></div>' +
        '<button type="button" class="th-modal-close-2" aria-label="关闭">&times;</button>' +
        '</div>' +
        '<div class="th-modal-body-2"></div>' +
        '</div>';
      ov.addEventListener('click', e => {
        const target = e.target as HTMLElement | null;
        if (target === ov && !ov.classList.contains('th-phone-overlay')) closeModal2Standalone();
        else if (target?.closest('.th-modal-close-2')) closeModal2Standalone();
      });
      __body.appendChild(ov);
      overlay2El = ov;
    }
  }

  if (!imgOverlayEl?.isConnected) {
    const existingImg = __doc.querySelector<HTMLDivElement>('.th-image-overlay[data-th-portal="1"]');
    if (existingImg) {
      imgOverlayEl = existingImg;
    } else {
      const imgOv = __doc.createElement('div');
      imgOv.className = 'th-image-overlay';
      imgOv.setAttribute('data-th-portal', '1');
      imgOv.setAttribute('data-th-owner', _wrapperId);
      imgOv.setAttribute('data-dtc-standalone-world', '1');
      imgOv.style.display = 'none';
      imgOv.innerHTML = '<img class="th-image-full" alt="" />';
      imgOv.addEventListener('click', () => {
        imgOv.style.display = 'none';
      });
      __body.appendChild(imgOv);
      imgOverlayEl = imgOv;
    }
  }

  if (!keydownCleanup) {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (imgOverlayEl && imgOverlayEl.style.display !== 'none') {
        imgOverlayEl.style.display = 'none';
        e.stopPropagation();
        return;
      }
      if (overlay2El && overlay2El.style.display !== 'none') {
        closeModal2Standalone();
        e.stopPropagation();
      }
    };
    __doc.addEventListener('keydown', onKey, true);
    keydownCleanup = () => __doc.removeEventListener('keydown', onKey, true);
  }
}

function openModal2Standalone(t: string, b: string, opts?: OpenModal2Opts): void {
  ensureTabletHostDom();
  stopPhoneDrag();
  const overlay = qs2<HTMLElement>('.th-modal-overlay-2') || overlay2El;
  if (!overlay) return;
  const visible = overlay.style.display !== 'none' && overlay.style.display !== '';

  if (!modal2Restoring && !opts?.replace) worldRuntime.openModal('secondary');
  if (modal2Restoring) {
    // revive path
  } else if (opts?.reset) {
    modal2Stack = [];
  } else if (opts?.replace) {
    // transient replace
  } else if (visible) {
    modal2Stack.push({ revive: modal2CurrentRevive });
  } else {
    modal2Stack = [];
  }

  const titleEl = overlay.querySelector<HTMLElement>('.th-modal-title-2');
  const bodyEl = overlay.querySelector<HTMLElement>('.th-modal-body-2');
  const modal2 = overlay.querySelector<HTMLElement>('.th-modal-2');
  if (titleEl) titleEl.innerHTML = t;
  if (bodyEl) bodyEl.innerHTML = b;
  if (modal2) {
    modal2.style.maxWidth = opts?.maxWidth || '';
    modal2.classList.remove('th-map-host');
    modal2.classList.toggle('th-phone-host', !!opts?.phone);
  }
  overlay.classList.toggle('th-phone-overlay', !!opts?.phone);
  overlay.style.display = 'flex';
  if (opts?.phone) {
    try {
      applyPhoneDrag();
    } catch {
      /* ignore */
    }
  }
  modal2CurrentRevive = opts?.revive;
}

function closeModal2Standalone(): void {
  stopPhoneDrag();
  worldRuntime.closeModal();
  const overlay = qs2<HTMLElement>('.th-modal-overlay-2') || overlay2El;
  if (modal2Stack.length) {
    const top = modal2Stack.pop()!;
    if (top.revive) {
      modal2Restoring = true;
      modal2CurrentRevive = undefined;
      try {
        top.revive();
      } finally {
        modal2Restoring = false;
      }
      return;
    }
    modal2Stack = [];
  }
  if (overlay) {
    overlay.style.display = 'none';
    overlay.classList.remove('th-phone-overlay');
    const titleEl = overlay.querySelector<HTMLElement>('.th-modal-title-2');
    const bodyEl = overlay.querySelector<HTMLElement>('.th-modal-body-2');
    const modal2 = overlay.querySelector<HTMLElement>('.th-modal-2');
    if (titleEl) titleEl.innerHTML = '';
    if (bodyEl) bodyEl.innerHTML = '';
    if (modal2) {
      modal2.style.maxWidth = '';
      modal2.classList.remove('th-phone-host', 'th-center', 'th-map-host');
    }
  }
  modal2CurrentRevive = undefined;
}

function closeAllModal2Standalone(): void {
  modal2Stack = [];
  closeModal2Standalone();
}

function showImageStandalone(u: string): void {
  ensureTabletHostDom();
  if (!imgOverlayEl || !u) return;
  const img = imgOverlayEl.querySelector<HTMLImageElement>('img');
  if (img) {
    const full = resolveFullUrl(u);
    img.onerror = () => {
      if (img.src !== u) img.src = u;
    };
    img.src = full || u;
  }
  imgOverlayEl.style.display = 'flex';
}

function installBridge(): void {
  if (isLegacyMounted()) return;
  const root = getRoot() as any;
  registerStatusBarBridge({
    openModal: (t, b) => openModal2Standalone(t, b),
    closeModal: closeModal2Standalone,
    openModal2: openModal2Standalone,
    closeModal2: closeModal2Standalone,
    closeAllModal2: closeAllModal2Standalone,
    showImage: showImageStandalone,
    getCurrentStatusData: readRawStatData,
    getUserKey: resolveStatUserKey,
    getUN: resolveStatUserKey,
    saveData: d => {
      const ok = saveRawStatData(d, 'world-tablet');
      if (ok) refreshCallback?.();
      return ok;
    },
    renderCurrent: () => refreshCallback?.(),
    getStatusEditMode: () => false,
    toggleStatusEditMode: () => false,
    deleteStatEntry: async (editPath, displayName) => {
      const parts = editPath.split('.');
      const kindMap: Record<string, AddKind> = { 状态: 'status', 当前穿着衣物: 'clothing', 拥有物品: 'item', 拥有技能: 'skill' };
      const idx = parts.findIndex(p => p in kindMap);
      if (idx < 0) return false;
      const isNpc = parts[0] === 'NPC';
      const ok = deleteActorEntryLive(isNpc ? parts[1] : parts[0], !isNpc, kindMap[parts[idx]], displayName || parts[parts.length - 1]);
      if (ok) refreshCallback?.();
      return ok;
    },
    commitAdd: (basePath, name, payload) => {
      const parts = basePath.split('.');
      const kindMap: Record<string, AddKind> = { 状态: 'status', 当前穿着衣物: 'clothing', 拥有物品: 'item', 拥有技能: 'skill' };
      const sec = parts[parts.length - 1];
      if (!(sec in kindMap)) return false;
      const isNpc = parts[0] === 'NPC';
      const ok = addActorEntryLive(isNpc ? parts[1] : parts[0], !isNpc, kindMap[sec], name, payload);
      if (ok) refreshCallback?.();
      return ok;
    },
    toggleClothingField: (ownerPath, clothingName, field) => {
      const isNpc = ownerPath.startsWith('NPC.');
      if (toggleClothingFieldLive(isNpc ? ownerPath.slice(4) : ownerPath, !isNpc, clothingName, field)) refreshCallback?.();
    },
    getDefaultEntry: getDefaultEditableEntry,
    getAvatarImages: readAvatarImages,
    getAvatarFullUrl: resolveFullUrl,
    getAvatarColor: (_name, idx) => AVATAR_PALETTE[Math.abs(idx) % AVATAR_PALETTE.length],
    deleteAvatar: t => {
      if (saveCustomAvatarLive(t, '')) refreshCallback?.();
    },
    setUploadingTarget: () => {},
    getNPCGallery: () => [],
    deleteNPCGalleryImage: () => {},
    toggleNpcPresence: npcName => {
      if (toggleNpcPresenceLive(npcName)) refreshCallback?.();
    },
    getDotCls: () => 'th-dot-neutral',
    attrPct: v => Math.max(0, Math.min(100, Math.round(Number(v) || 0))),
    openClothingListModal: () => {},
    bindBlockHoverAndClick: () => {},
    getCurrentFilterTag: () => null,
    setCurrentFilterTag: () => {},
    getCurrentlyCollapsed: () => ({}),
    setCurrentlyCollapsed: () => {},
  });

  if (root && !root.__thStatusBarData) {
    root.__thStatusBarData = {
      getCurrentData: readRawStatData,
      getUser: (d: Record<string, any>) => d?.[resolveStatUserKey(d)] || {},
      getUN: resolveStatUserKey,
      getAvatarImages: readAvatarImages,
    };
  }
}

export function openStandaloneWorldTablet(onRefresh?: () => void): void {
  if (onRefresh) refreshCallback = onRefresh;
  ensureUnifiedTabletSkin();
  const root = getRoot() as any;
  if (isLegacyMounted() && typeof root?.__th_world_app__?.openWorldApp === 'function') {
    root.__th_world_app__.openWorldApp();
    return;
  }
  if (!bootstrapped) {
    ensureStylesInjected();
    ensureTabletHostDom();
    installBridge();
    try {
      initUiKit();
    } catch {
      /* ignore */
    }
    bootstrapped = true;
  }
  openWorldApp();
}

export function disposeStandaloneWorldTablet(): void {
  if (!bootstrapped) return;
  bootstrapped = false;
  try {
    closeAllModal2Standalone();
    disposeWorldAppBridge();
    disposeUiKit();
    worldRuntime.dispose();
  } catch {
    /* ignore */
  }
  keydownCleanup?.();
  keydownCleanup = null;
  if (overlay2El?.getAttribute('data-dtc-standalone-world') === '1') overlay2El.remove();
  if (imgOverlayEl?.getAttribute('data-dtc-standalone-world') === '1') imgOverlayEl.remove();
  injectedStyleEl?.remove();
  unifiedSkinStyleEl?.remove();
  overlay2El = null;
  imgOverlayEl = null;
  injectedStyleEl = null;
  unifiedSkinStyleEl = null;
}

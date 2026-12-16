/**
 * 大同层独立 V1 全套件按需启动宿主（世界平板 20 应用 + 世界资产库 + 储物间 + AI 剧情总结 + 激活监控 + 初始化体检 + 副 API / 提示词中心）
 *
 * 仅在用户点击对应高阶模块时通过动态 import(/* webpackChunkName: "world-tablet-engine" *\/) 懒加载：
 * - 首屏包体积零增长；
 * - 即使旧版「前端悬浮球V1」完全关闭，也能 100% 独立拉起 V1 全部核心扩展套件；
 * - 同时提供 modal1 (.th-modal-overlay) 与 modal2 (.th-modal-overlay-2) 双层宿主 + 8 方向自由拖拽缩放；
 * - 严格遵守 G9 约束：承载世界平板的 .th-modal-overlay-2 不施加任何 transform / filter / backdrop-filter。
 */

import cssTokens from '../../前端悬浮球V1/styles/02-tokens.css?raw';
import cssBase from '../../前端悬浮球V1/styles/01-legacy-base.css?raw';
import cssShell from '../../前端悬浮球V1/styles/04-panels-and-shell.css?raw';
import cssAtlas from '../../前端悬浮球V1/styles/05-atlas.css?raw';
import cssWorldApps from '../../前端悬浮球V1/styles/06-world-apps-and-settings.css?raw';
import cssAppearance from '../../前端悬浮球V1/styles/07-appearance-bindings.css?raw';
import cssSakura from '../../前端悬浮球V1/styles/08-sakura-tablet-evolution.css?raw';
import cssUnifiedSuite from '../styles/dtc-v1-suite-theme.css?raw';
import cssUnifiedTablet from '../styles/dtc-world-tablet-theme.css?raw';

import {
  __body,
  __doc,
  _wrapperId,
  qs,
  qs2,
} from '../../前端悬浮球V1/lib/dom-utils';
import {
  registerStatusBarBridge,
  type AddKind,
  type CenterNav,
  type OpenModal2Opts,
} from '../../前端悬浮球V1/lib/status-bar-bridge';
import { initUiKit, disposeUiKit } from '../../前端悬浮球V1/lib/world/ui-kit';
import { applyPhoneDrag, stopPhoneDrag } from '../../前端悬浮球V1/lib/world/phone-shell';
import { initModalResizeControls, resetModalGeometry, disposeModalResize } from '../../前端悬浮球V1/lib/modal-resize';
import { worldRuntime } from '../../前端悬浮球V1/lib/runtime-scope';
import { openWorldApp, disposeWorldAppBridge } from '../../前端悬浮球V1/modules/world/world-app';
import { openLocationsModal, openEventsModal, openDlcsModal } from '../../前端悬浮球V1/modules/managed-modal';
import { openStashModal } from '../../前端悬浮球V1/modules/stash-modal';
import { openAiSummarize } from '../../前端悬浮球V1/modules/ai-summarize';
import { openActivationMonitor, startActivationMonitor, stopActivationMonitor } from '../../前端悬浮球V1/modules/activation-monitor';
import { openInitManager } from '../../前端悬浮球V1/modules/init-manager';
import { openApiSettings } from '../../前端悬浮球V1/modules/api-settings';
import { openPromptSettings } from '../../前端悬浮球V1/modules/prompt-settings';
import { openWorldbookInspectorModal } from '../../前端悬浮球V1/modules/wb-inspector';
import '../../前端悬浮球V1/modules/links-init';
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

export type StandaloneV1SuiteModule =
  | 'world'
  | 'locations'
  | 'events'
  | 'dlcs'
  | 'stash'
  | 'summarize'
  | 'activation'
  | 'init'
  | 'api'
  | 'prompts'
  | 'wb-inspector';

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
const AVATAR_PALETTE = ['#ef6a80', '#a874f0', '#5a9ef0', '#3fae86', '#e08a3c', '#d95384'];

let bootstrapped = false;
let injectedStyleEl: HTMLStyleElement | null = null;
let unifiedSkinStyleEl: HTMLStyleElement | null = null;
let overlay1El: HTMLDivElement | null = null;
let overlay2El: HTMLDivElement | null = null;
let imgOverlayEl: HTMLDivElement | null = null;
let keydownCleanup: (() => void) | null = null;
let refreshCallback: (() => void) | null = null;
let currentFilterTag: string | null = null;
let currentlyCollapsed: Record<string, boolean> = {};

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

function isV1AlreadyMounted(): boolean {
  return !!__doc.querySelector('.th-status-wrapper');
}

function ensureUnifiedSkinInjected(): void {
  if (unifiedSkinStyleEl?.isConnected) return;
  const style = __doc.createElement('style');
  style.setAttribute('data-dtc-v1-unified-skin', '1');
  const clean = (s: string) => s.split(String.fromCharCode(0xfeff)).join('');
  style.textContent = [clean(cssUnifiedSuite), clean(cssUnifiedTablet)].join('\n');
  __doc.head.appendChild(style);
  unifiedSkinStyleEl = style;
}

function ensureStylesInjected(): void {
  if (!injectedStyleEl?.isConnected && !isV1AlreadyMounted()) {
    const style = __doc.createElement('style');
    style.setAttribute('data-dtc-world-tablet-css', '1');
    const clean = (s: string) => s.split(String.fromCharCode(0xfeff)).join('');
    style.textContent = [
      clean(cssTokens),
      clean(cssBase),
      clean(cssShell),
      clean(cssAtlas),
      clean(cssWorldApps),
      clean(cssAppearance),
      clean(cssSakura),
      `
.th-modal-overlay[data-dtc-standalone-world="1"] {
  position: fixed;
  inset: 0;
  z-index: 100200;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(12, 8, 20, 0.56);
}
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
  // 无论旧 V1 是否处于开启状态，始终将大同层统一视觉皮肤追加到 <head> 末尾以覆盖默认粉白皮肤
  ensureUnifiedSkinInjected();
}

function ensureModalHostDom(): void {
  // 1. 一级弹窗宿主 (.th-modal-overlay)
  if (!overlay1El?.isConnected) {
    const existing1 = __doc.querySelector<HTMLDivElement>('.th-modal-overlay[data-th-portal="1"]');
    if (existing1) {
      overlay1El = existing1;
    } else {
      const ov1 = __doc.createElement('div');
      ov1.className = 'th-modal-overlay';
      ov1.setAttribute('data-th-portal', '1');
      ov1.setAttribute('data-th-owner', _wrapperId);
      ov1.setAttribute('data-dtc-standalone-world', '1');
      ov1.style.display = 'none';
      ov1.innerHTML =
        '<div class="th-modal" role="dialog" aria-modal="true" tabindex="-1">' +
        '<div class="th-modal-header">' +
        '<div class="th-modal-title"></div>' +
        '<button type="button" class="th-modal-close" aria-label="关闭">&times;</button>' +
        '</div>' +
        '<div class="th-modal-body"></div>' +
        '</div>';
      ov1.addEventListener('click', e => {
        const target = e.target as HTMLElement | null;
        if (target === ov1 || target?.closest('.th-modal-close')) {
          closeModal1Standalone();
        }
      });
      __body.appendChild(ov1);
      overlay1El = ov1;
    }
  }

  // 2. 二级弹窗与世界平板宿主 (.th-modal-overlay-2)
  if (!overlay2El?.isConnected) {
    const existing2 = __doc.querySelector<HTMLDivElement>('.th-modal-overlay-2[data-th-portal="1"]');
    if (existing2) {
      overlay2El = existing2;
    } else {
      const ov2 = __doc.createElement('div');
      ov2.className = 'th-modal-overlay-2';
      ov2.setAttribute('data-th-portal', '1');
      ov2.setAttribute('data-th-owner', _wrapperId);
      ov2.setAttribute('data-dtc-standalone-world', '1');
      ov2.style.display = 'none';
      ov2.innerHTML =
        '<div class="th-modal th-modal-2" role="dialog" aria-modal="true" tabindex="-1">' +
        '<div class="th-modal-header">' +
        '<div class="th-modal-title-2"></div>' +
        '<button type="button" class="th-modal-close-2" aria-label="关闭">&times;</button>' +
        '</div>' +
        '<div class="th-modal-body-2"></div>' +
        '</div>';
      ov2.addEventListener('click', e => {
        const target = e.target as HTMLElement | null;
        if (target === ov2 && !ov2.classList.contains('th-phone-overlay')) {
          closeModal2Standalone();
        } else if (target?.closest('.th-modal-close-2')) {
          closeModal2Standalone();
        }
      });
      __body.appendChild(ov2);
      overlay2El = ov2;
    }
  }

  // 3. 图片灯箱宿主 (.th-image-overlay)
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
        return;
      }
      if (overlay1El && overlay1El.style.display !== 'none') {
        closeModal1Standalone();
        e.stopPropagation();
      }
    };
    __doc.addEventListener('keydown', onKey, true);
    keydownCleanup = () => __doc.removeEventListener('keydown', onKey, true);
  }
}

function openModal1Standalone(t: string, b: string): void {
  ensureModalHostDom();
  const overlay = qs<HTMLElement>('.th-modal-overlay') || overlay1El;
  if (!overlay) return;
  const titleEl = overlay.querySelector<HTMLElement>('.th-modal-title');
  const bodyEl = overlay.querySelector<HTMLElement>('.th-modal-body');
  const modal1 = overlay.querySelector<HTMLElement>('.th-modal');
  if (titleEl) titleEl.innerHTML = t;
  if (bodyEl) bodyEl.innerHTML = b;
  if (modal1) resetModalGeometry(modal1);
  overlay.style.display = 'flex';
}

function closeModal1Standalone(): void {
  const overlay = qs<HTMLElement>('.th-modal-overlay') || overlay1El;
  if (!overlay) return;
  overlay.style.display = 'none';
  const titleEl = overlay.querySelector<HTMLElement>('.th-modal-title');
  const bodyEl = overlay.querySelector<HTMLElement>('.th-modal-body');
  const modal1 = overlay.querySelector<HTMLElement>('.th-modal');
  if (titleEl) titleEl.innerHTML = '';
  if (bodyEl) bodyEl.innerHTML = '';
  if (modal1) resetModalGeometry(modal1);
}

function syncCenterShell(modal2: HTMLElement | null, nav?: CenterNav): void {
  if (!modal2) return;
  let navEl = modal2.querySelector<HTMLElement>('.th-center-nav');
  if (!nav) {
    modal2.classList.remove('th-center');
    navEl?.remove();
    return;
  }
  modal2.classList.add('th-center');
  if (!navEl) {
    navEl = __doc.createElement('div');
    navEl.className = 'th-center-nav';
    const bodyEl = modal2.querySelector('.th-modal-body-2');
    if (bodyEl) modal2.insertBefore(navEl, bodyEl);
    else modal2.appendChild(navEl);
  }
  navEl.innerHTML = nav.groups
    .map(g => {
      const itemsHtml = g.ids
        .map(id => {
          const it = nav.items[id];
          if (!it) return '';
          const active = id === nav.key ? ' active' : '';
          const badge = it.badge !== undefined && it.badge !== '' ? `<span class="th-cn-badge">${it.badge}</span>` : '';
          return `<button type="button" class="th-cn-item${active}" data-center-go="${id}">${it.icon || ''}<span>${it.label}</span>${badge}</button>`;
        })
        .join('');
      return `<div class="th-cn-group"><div class="th-cn-gt">${g.t}</div>${itemsHtml}</div>`;
    })
    .join('');
  navEl.onclick = e => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-center-go]');
    const id = el?.getAttribute('data-center-go');
    if (id && id !== nav.key) nav.onGo(id);
  };
}

function openModal2Standalone(t: string, b: string, opts?: OpenModal2Opts): void {
  ensureModalHostDom();
  stopPhoneDrag();
  const overlay = qs2<HTMLElement>('.th-modal-overlay-2') || overlay2El;
  if (!overlay) return;
  const visible = overlay.style.display !== 'none' && overlay.style.display !== '';

  if (!modal2Restoring && !opts?.replace) {
    worldRuntime.openModal('secondary');
  }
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
  if (modal2 && !opts?.replace && !modal2Restoring) resetModalGeometry(modal2);
  syncCenterShell(modal2, opts?.nav);
  if (modal2) {
    modal2.style.maxWidth = opts?.nav ? '' : opts?.maxWidth || '';
    modal2.classList.remove('th-map-host');
    modal2.classList.toggle('th-phone-host', !!opts?.phone);
  }
  overlay.classList.toggle('th-phone-overlay', !!opts?.phone);
  if (opts?.phone) {
    let th = 'candy';
    try {
      th = (window as any).__th_world_store__?.getWorldConfig?.().theme || 'candy';
    } catch {
      /* ignore */
    }
    overlay.setAttribute('data-wtheme', th);
  } else {
    overlay.removeAttribute('data-wtheme');
  }
  overlay.style.display = 'flex';
  if (opts?.phone) {
    try {
      applyPhoneDrag();
    } catch {
      /* ignore */
    }
  }
  try {
    __body.classList.toggle('th-world-active', !!opts?.phone);
  } catch {
    /* ignore */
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
      resetModalGeometry(modal2);
      modal2.style.maxWidth = '';
      modal2.removeAttribute('data-wtheme');
      modal2.classList.remove('th-phone-host', 'th-center', 'th-map-host');
    }
  }
  try {
    __body.classList.remove('th-world-active');
  } catch {
    /* ignore */
  }
  modal2CurrentRevive = undefined;
}

function closeAllModal2Standalone(): void {
  modal2Stack = [];
  closeModal2Standalone();
}

function showImageStandalone(u: string): void {
  ensureModalHostDom();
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

function parseOwnerPath(ownerPath: string): { name: string; isUser: boolean } {
  if (ownerPath.startsWith('NPC.')) return { name: ownerPath.slice(4), isUser: false };
  return { name: ownerPath, isUser: true };
}

function installStandaloneBridge(): void {
  if (isV1AlreadyMounted()) return;
  const root = getRoot() as any;

  registerStatusBarBridge({
    openModal: openModal1Standalone,
    closeModal: closeModal1Standalone,
    openModal2: openModal2Standalone,
    closeModal2: closeModal2Standalone,
    closeAllModal2: closeAllModal2Standalone,
    showImage: showImageStandalone,
    getCurrentStatusData: readRawStatData,
    getUserKey: resolveStatUserKey,
    getUN: resolveStatUserKey,
    saveData: d => {
      const ok = saveRawStatData(d, 'v1-suite');
      if (ok) refreshCallback?.();
      return ok;
    },
    renderCurrent: () => refreshCallback?.(),
    getStatusEditMode: () => false,
    toggleStatusEditMode: () => false,
    deleteStatEntry: async (editPath: string, displayName: string) => {
      const parts = editPath.split('.');
      const kindMap: Record<string, AddKind> = {
        状态: 'status',
        当前穿着衣物: 'clothing',
        拥有物品: 'item',
        拥有技能: 'skill',
      };
      const secIdx = parts.findIndex(p => p in kindMap);
      if (secIdx < 0) return false;
      const isNpc = parts[0] === 'NPC';
      const actorName = isNpc ? parts[1] : parts[0];
      const ok = deleteActorEntryLive(actorName, !isNpc, kindMap[parts[secIdx]], displayName || parts[parts.length - 1]);
      if (ok) refreshCallback?.();
      return ok;
    },
    commitAdd: (basePath: string, name: string, payload: Record<string, any>) => {
      const parts = basePath.split('.');
      const kindMap: Record<string, AddKind> = {
        状态: 'status',
        当前穿着衣物: 'clothing',
        拥有物品: 'item',
        拥有技能: 'skill',
      };
      const sec = parts[parts.length - 1];
      if (!(sec in kindMap)) return false;
      const isNpc = parts[0] === 'NPC';
      const actorName = isNpc ? parts[1] : parts[0];
      const ok = addActorEntryLive(actorName, !isNpc, kindMap[sec], name, payload);
      if (ok) refreshCallback?.();
      return ok;
    },
    toggleClothingField: (ownerPath: string, clothingName: string, field: '穿着情况' | '破损状态') => {
      const { name, isUser } = parseOwnerPath(ownerPath);
      if (toggleClothingFieldLive(name, isUser, clothingName, field)) refreshCallback?.();
    },
    getDefaultEntry: (kind: AddKind) => getDefaultEditableEntry(kind),
    getAvatarImages: readAvatarImages,
    getAvatarFullUrl: resolveFullUrl,
    getAvatarColor: (_name, idx) => AVATAR_PALETTE[Math.abs(idx) % AVATAR_PALETTE.length],
    deleteAvatar: (t: string) => {
      if (saveCustomAvatarLive(t, '')) refreshCallback?.();
    },
    setUploadingTarget: () => {},
    getNPCGallery: () => [],
    deleteNPCGalleryImage: () => {},
    toggleNpcPresence: (npcName: string) => {
      if (toggleNpcPresenceLive(npcName)) refreshCallback?.();
    },
    getDotCls: () => 'th-dot-neutral',
    attrPct: v => Math.max(0, Math.min(100, Math.round(Number(v) || 0))),
    openClothingListModal: () => {},
    bindBlockHoverAndClick: () => {},
    getCurrentFilterTag: () => currentFilterTag,
    setCurrentFilterTag: v => {
      currentFilterTag = v;
    },
    getCurrentlyCollapsed: () => currentlyCollapsed,
    setCurrentlyCollapsed: v => {
      currentlyCollapsed = v || {};
    },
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

function ensureBootstrapped(onRefresh?: () => void): void {
  if (onRefresh) refreshCallback = onRefresh;
  if (bootstrapped) return;
  ensureStylesInjected();
  ensureModalHostDom();
  installStandaloneBridge();
  try {
    initUiKit();
  } catch {
    /* ignore */
  }
  try {
    initModalResizeControls();
  } catch {
    /* ignore */
  }
  try {
    startActivationMonitor();
  } catch {
    /* ignore */
  }
  bootstrapped = true;
}

export function openStandaloneWorldTablet(onRefresh?: () => void): void {
  ensureUnifiedSkinInjected();
  const root = getRoot() as any;
  if (isV1AlreadyMounted() && typeof root?.__th_world_app__?.openWorldApp === 'function') {
    root.__th_world_app__.openWorldApp();
    return;
  }
  ensureBootstrapped(onRefresh);
  openWorldApp();
}

export function openStandaloneV1Module(mod: StandaloneV1SuiteModule, onRefresh?: () => void): void {
  if (mod === 'world') {
    openStandaloneWorldTablet(onRefresh);
    return;
  }
  ensureBootstrapped(onRefresh);
  switch (mod) {
    case 'locations':
      openLocationsModal();
      break;
    case 'events':
      openEventsModal();
      break;
    case 'dlcs':
      openDlcsModal();
      break;
    case 'stash':
      void openStashModal();
      break;
    case 'summarize':
      openAiSummarize();
      break;
    case 'activation':
      openActivationMonitor();
      break;
    case 'init':
      void openInitManager();
      break;
    case 'api':
      openApiSettings();
      break;
    case 'prompts':
      openPromptSettings();
      break;
    case 'wb-inspector':
      void openWorldbookInspectorModal();
      break;
  }
}

export function disposeStandaloneWorldTablet(): void {
  if (!bootstrapped) return;
  bootstrapped = false;
  try {
    closeAllModal2Standalone();
    closeModal1Standalone();
  } catch {
    /* ignore */
  }
  try {
    stopActivationMonitor();
  } catch {
    /* ignore */
  }
  try {
    disposeModalResize();
  } catch {
    /* ignore */
  }
  try {
    disposeWorldAppBridge();
  } catch {
    /* ignore */
  }
  try {
    disposeUiKit();
  } catch {
    /* ignore */
  }
  try {
    worldRuntime.dispose();
  } catch {
    /* ignore */
  }
  keydownCleanup?.();
  keydownCleanup = null;
  if (overlay1El?.getAttribute('data-dtc-standalone-world') === '1') overlay1El.remove();
  if (overlay2El?.getAttribute('data-dtc-standalone-world') === '1') overlay2El.remove();
  if (imgOverlayEl?.getAttribute('data-dtc-standalone-world') === '1') imgOverlayEl.remove();
  injectedStyleEl?.remove();
  unifiedSkinStyleEl?.remove();
  overlay1El = null;
  overlay2El = null;
  imgOverlayEl = null;
  injectedStyleEl = null;
  unifiedSkinStyleEl = null;
}

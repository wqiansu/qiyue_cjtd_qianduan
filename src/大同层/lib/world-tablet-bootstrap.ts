/**
 * 大同层独立「世界平板（20 应用）」按需启动宿主
 *
 * 仅在用户点击「世界」时通过动态 import(/* webpackChunkName: "world-tablet-engine" *\/) 懒加载：
 * - 首屏包体积零增长；
 * - 即使旧版「前端悬浮球V1」完全关闭，也能 100% 独立拉起完整 20 应用世界平板与后台推演能力；
 * - 严格遵守 G9 约束：承载 .th-modal-overlay-2 的宿主层不施加任何 transform / filter / backdrop-filter。
 */

import cssTokens from '../../前端悬浮球V1/styles/02-tokens.css?raw';
import cssBase from '../../前端悬浮球V1/styles/01-legacy-base.css?raw';
import cssShell from '../../前端悬浮球V1/styles/04-panels-and-shell.css?raw';
import cssAtlas from '../../前端悬浮球V1/styles/05-atlas.css?raw';
import cssWorldApps from '../../前端悬浮球V1/styles/06-world-apps-and-settings.css?raw';
import cssAppearance from '../../前端悬浮球V1/styles/07-appearance-bindings.css?raw';
import cssSakura from '../../前端悬浮球V1/styles/08-sakura-tablet-evolution.css?raw';

import {
  __body,
  __doc,
  _wrapperId,
  qs2,
} from '../../前端悬浮球V1/lib/dom-utils';
import {
  registerStatusBarBridge,
  type CenterNav,
  type OpenModal2Opts,
} from '../../前端悬浮球V1/lib/status-bar-bridge';
import { initUiKit, disposeUiKit } from '../../前端悬浮球V1/lib/world/ui-kit';
import { applyPhoneDrag, stopPhoneDrag } from '../../前端悬浮球V1/lib/world/phone-shell';
import { worldRuntime } from '../../前端悬浮球V1/lib/runtime-scope';
import { openWorldApp, disposeWorldAppBridge } from '../../前端悬浮球V1/modules/world/world-app';
import { getMvu, getRoot, safeGetVariables, safeUpdateVariablesWith } from '../../前端悬浮球V1/lib/tavern-api';
import { getLocalPrimaryAvatarUrl } from '../../前端悬浮球V1/lib/local-gallery';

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
let overlay2El: HTMLDivElement | null = null;
let imgOverlayEl: HTMLDivElement | null = null;
let keydownCleanup: (() => void) | null = null;
let refreshCallback: (() => void) | null = null;
let statDataScope: 'message' | 'chat' = 'message';

type Modal2Frame = { revive?: () => void };
let modal2Stack: Modal2Frame[] = [];
let modal2CurrentRevive: (() => void) | undefined;
let modal2Restoring = false;

function readStatData(): Record<string, any> | null {
  try {
    const vars = safeGetVariables({ type: 'message', message_id: 'latest' });
    const s = (vars as any)?.stat_data;
    if (s && typeof s === 'object' && !Array.isArray(s)) {
      statDataScope = 'message';
      return s;
    }
  } catch {
    /* ignore */
  }
  try {
    const vars = safeGetVariables({ type: 'chat' });
    const s = (vars as any)?.stat_data;
    if (s && typeof s === 'object' && !Array.isArray(s)) {
      statDataScope = 'chat';
      return s;
    }
  } catch {
    /* ignore */
  }
  try {
    const mvu = getMvu();
    const s = mvu?.getMvuData?.({ type: 'message', message_id: 'latest' })?.stat_data;
    if (s && typeof s === 'object') return s;
  } catch {
    /* ignore */
  }
  return null;
}

function writeStatData(nextData: Record<string, any>): boolean {
  const option: VariableOption = statDataScope === 'chat' ? { type: 'chat' } : { type: 'message', message_id: 'latest' };
  try {
    safeUpdateVariablesWith(v => {
      (v as any).stat_data = nextData;
      return v;
    }, option);
    refreshCallback?.();
    return true;
  } catch {
    /* fallback to mvu */
  }
  try {
    const mvu = getMvu();
    if (mvu?.getMvuData && mvu?.replaceMvuData) {
      const cur = mvu.getMvuData(option);
      cur.stat_data = nextData;
      void mvu.replaceMvuData(cur, option);
      refreshCallback?.();
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function resolveUserKey(d: Record<string, any>): string {
  const reserved = new Set(['世界信息', 'NPC', '地点总览', '事件簿', '任务', '剧情', '$meta']);
  for (const [k, v] of Object.entries(d || {})) {
    if (k.startsWith('$') || k.startsWith('_') || reserved.has(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) return k;
  }
  return '主角';
}

function readAvatarImages(): Record<string, string> {
  const out: Record<string, string> = {};
  const lu = getLocalPrimaryAvatarUrl('user');
  if (lu) out['user'] = lu;
  const stat = readStatData();
  const npcNames = stat?.['NPC'] && typeof stat['NPC'] === 'object' ? Object.keys(stat['NPC']) : [];
  for (const n of new Set([...Array.from(ROLE_AVATAR_NAMES), ...npcNames])) {
    if (!n || n.startsWith('$') || n.startsWith('_')) continue;
    const key = 'npc:' + n;
    const local = getLocalPrimaryAvatarUrl(key);
    if (local) out[key] = local;
    else if (ROLE_AVATAR_NAMES.has(n)) out[key] = ROLE_AVATAR_THUMB_BASE + encodeURIComponent(n) + '.jpg';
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

function ensureStylesInjected(): void {
  if (injectedStyleEl?.isConnected || isV1AlreadyMounted()) return;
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

function ensureModalHostDom(): void {
  if (overlay2El?.isConnected) return;
  const existing = __doc.querySelector<HTMLDivElement>('.th-modal-overlay-2[data-th-portal="1"]');
  if (existing) {
    overlay2El = existing;
    return;
  }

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
    if (target === ov && !ov.classList.contains('th-phone-overlay')) {
      closeModal2Standalone();
    } else if (target?.closest('.th-modal-close-2')) {
      closeModal2Standalone();
    }
  });
  __body.appendChild(ov);
  overlay2El = ov;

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

function installStandaloneBridge(): void {
  if (isV1AlreadyMounted()) return;
  const root = getRoot() as any;

  registerStatusBarBridge({
    openModal: (t, b) => openModal2Standalone(t, b),
    closeModal: () => closeModal2Standalone(),
    openModal2: openModal2Standalone,
    closeModal2: closeModal2Standalone,
    closeAllModal2: closeAllModal2Standalone,
    showImage: showImageStandalone,
    getCurrentStatusData: readStatData,
    getUserKey: resolveUserKey,
    getUN: resolveUserKey,
    saveData: writeStatData,
    renderCurrent: () => refreshCallback?.(),
    getStatusEditMode: () => false,
    toggleStatusEditMode: () => false,
    deleteStatEntry: async () => false,
    commitAdd: () => false,
    toggleClothingField: () => {},
    getDefaultEntry: () => ({}),
    getAvatarImages: readAvatarImages,
    getAvatarFullUrl: resolveFullUrl,
    getAvatarColor: (_name, idx) => AVATAR_PALETTE[Math.abs(idx) % AVATAR_PALETTE.length],
    deleteAvatar: () => {},
    setUploadingTarget: () => {},
    getNPCGallery: () => [],
    deleteNPCGalleryImage: () => {},
    toggleNpcPresence: () => {},
    getDotCls: () => 'th-dot-neutral',
    attrPct: v => Math.max(0, Math.min(100, Math.round((Number(v) || 0)))),
    openClothingListModal: () => {},
    bindBlockHoverAndClick: () => {},
    getCurrentFilterTag: () => null,
    setCurrentFilterTag: () => {},
    getCurrentlyCollapsed: () => ({}),
    setCurrentlyCollapsed: () => {},
  });

  if (root && !root.__thStatusBarData) {
    root.__thStatusBarData = {
      getCurrentData: readStatData,
      getUser: (d: Record<string, any>) => d?.[resolveUserKey(d)] || {},
      getUN: resolveUserKey,
      getAvatarImages: readAvatarImages,
    };
  }
}

export function openStandaloneWorldTablet(onRefresh?: () => void): void {
  if (onRefresh) refreshCallback = onRefresh;
  const root = getRoot() as any;
  if (isV1AlreadyMounted() && typeof root?.__th_world_app__?.openWorldApp === 'function') {
    root.__th_world_app__.openWorldApp();
    return;
  }
  if (!bootstrapped) {
    ensureStylesInjected();
    ensureModalHostDom();
    installStandaloneBridge();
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
  if (overlay2El?.getAttribute('data-dtc-standalone-world') === '1') {
    overlay2El.remove();
  }
  if (imgOverlayEl?.getAttribute('data-dtc-standalone-world') === '1') {
    imgOverlayEl.remove();
  }
  injectedStyleEl?.remove();
  overlay2El = null;
  imgOverlayEl = null;
  injectedStyleEl = null;
}

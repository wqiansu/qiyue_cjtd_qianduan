/**
 * 大同层宿主页壳控制器（伪 0 层视口编排）
 *
 * 职责：
 *   1. 管理三种视图态：'native'（酒馆原生）、'cover'（爱心情书封面）、'theater'（左画右书全屏剧场）。
 *   2. cover 态：给 #chat 与 #form_sheld（回退 #send_form）挂专用属性与 inert，仅视觉隐藏，绝不删节点、绝不写 is_hidden。
 *   3. theater 态：精装接管原生 #sheld / #chat 为中栏 700px 轻卡片剧场，保留原生输入框与楼层内嵌 iframe（如 Aqua 抉择）。
 *   4. 测量 #top-settings-holder 高度并监听酒馆原生 .drawer-content.openDrawer，确保顶栏设置抽屉永远不被压住。
 *   5. 任何卸载或异常都无条件恢复宿主原貌，绝不困住玩家。
 */

import { getRoot } from './v1-bridge';

export type ShellMode = 'native' | 'cover' | 'theater';
export type ThemePref = 'auto' | 'light' | 'dark';
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

const LS_AUTO_ENTER = 'dtc_auto_enter_theater_v1';
const LS_THEME_PREF = 'dtc_theme_pref_v2';
const LS_PURE_READING = 'dtc_pure_reading_v1';

export type HostShellController = {
  parentWin: Window;
  parentDoc: Document;
  applyMode: (mode: ShellMode) => void;
  setShowStTopbar: (on: boolean) => void;
  setPureReading: (on: boolean) => void;
  getPureReading: () => boolean;
  setThemePref: (pref: ThemePref, timeOfDay?: TimeOfDay) => void;
  setTimeOfDay: (time: TimeOfDay) => void;
  getAutoEnter: () => boolean;
  setAutoEnter: (v: boolean) => void;
  getThemePref: () => ThemePref;
  scrollChatToTop: () => void;
  scrollChatToBottom: () => void;
  dispose: () => void;
};

function resolveHostWindow(): Window {
  try {
    return window.parent && window.parent !== window && window.parent.document ? window.parent : window;
  } catch {
    return window;
  }
}

function findInputShell(doc: Document): HTMLElement | null {
  const ta = doc.querySelector<HTMLElement>('#send_textarea');
  if (ta) {
    const formSheld = ta.closest<HTMLElement>('#form_sheld');
    if (formSheld) return formSheld;
    const sendForm = ta.closest<HTMLElement>('#send_form');
    if (sendForm) return sendForm;
  }
  return doc.getElementById('form_sheld') || doc.getElementById('send_form');
}

function setElementInert(el: HTMLElement | null, inert: boolean): void {
  if (!el) return;
  try {
    if (inert) {
      el.setAttribute('data-dtc-hidden', '1');
      el.setAttribute('inert', '');
      (el as any).inert = true;
    } else {
      el.removeAttribute('data-dtc-hidden');
      el.removeAttribute('inert');
      (el as any).inert = false;
    }
  } catch {
    /* ignore */
  }
}

export function inferTimeOfDay(rawTime: string): TimeOfDay {
  const s = (rawTime || '').trim();
  if (!s) return 'day';
  if (/凌晨|深夜|子时|丑时|寅时|午夜|半夜|夜晚|入夜|晚上|夜/.test(s)) return 'night';
  if (/黄昏|傍晚|日落|夕阳|薄暮|酉时|戌时/.test(s)) return 'dusk';
  if (/清晨|黎明|拂晓|早晨|早上|卯时|辰时|朝/.test(s)) return 'dawn';
  const m = s.match(/(\d{1,2})\s*[:：点时]/);
  if (m) {
    const h = Number(m[1]);
    if (h >= 21 || h < 5) return 'night';
    if (h >= 5 && h < 8) return 'dawn';
    if (h >= 17 && h < 21) return 'dusk';
  }
  return 'day';
}

export function createHostShell(): HostShellController {
  const parentWin = resolveHostWindow();
  const parentDoc = parentWin.document;
  const html = parentDoc.documentElement;

  let currentMode: ShellMode = 'native';
  let showStTopbar = false;
  let pureReading = readPureReading();
  let currentTime: TimeOfDay = 'day';
  let themePref: ThemePref = readThemePref();

  let topObserver: ResizeObserver | null = null;
  let drawerMutation: MutationObserver | null = null;
  let resizeHandler: (() => void) | null = null;

  function storage(): Storage | null {
    try {
      return (getRoot() as any)?.localStorage || parentWin.localStorage || window.localStorage || null;
    } catch {
      return null;
    }
  }

  function readThemePref(): ThemePref {
    try {
      const v = storage()?.getItem(LS_THEME_PREF);
      if (v === 'light' || v === 'dark' || v === 'auto') return v;
    } catch {
      /* ignore */
    }
    return 'dark';
  }

  function readPureReading(): boolean {
    try {
      return storage()?.getItem(LS_PURE_READING) === '1';
    } catch {
      return false;
    }
  }

  function syncTopHeight(): void {
    const topBar = parentDoc.getElementById('top-settings-holder');
    const visible = currentMode === 'native' || showStTopbar;
    const h = visible ? Math.max(0, Math.round(topBar?.getBoundingClientRect().height || 40)) : 0;
    html.style.setProperty('--dtc-st-top', `${h}px`);
  }

  function syncDrawerOpenState(): void {
    const open = !!parentDoc.querySelector('#top-settings-holder .drawer-content.openDrawer');
    html.classList.toggle('dtc-st-drawer-open', open);
    if (open && currentMode === 'theater' && !showStTopbar) {
      html.classList.add('dtc-show-st-topbar');
    }
  }

  function syncDarkAttr(): void {
    const useDark =
      themePref === 'dark' ||
      (themePref === 'auto' && currentTime === 'night');
    if (useDark) html.setAttribute('data-dtc-dark', '1');
    else html.removeAttribute('data-dtc-dark');
  }

  function syncLayoutVars(): void {
    const vw = parentWin.innerWidth || 1280;
    const narrow = vw < 960;
    const collapseLeft = currentMode !== 'theater' || narrow || pureReading;
    const leftW = collapseLeft ? 0 : Math.min(404, Math.max(336, Math.round(vw * 0.32)));
    const rightW = currentMode !== 'theater' ? 0 : narrow ? 48 : 64;
    html.style.setProperty('--dtc-left-w', `${leftW}px`);
    html.style.setProperty('--dtc-right-w', `${rightW}px`);
    html.classList.toggle('dtc-narrow', narrow);
    html.classList.toggle('dtc-pure-reading', currentMode === 'theater' && pureReading);
    syncTopHeight();
  }

  function startObservers(): void {
    if (!topObserver && typeof (parentWin as any).ResizeObserver === 'function') {
      const RO = (parentWin as any).ResizeObserver as typeof ResizeObserver;
      topObserver = new RO(() => syncTopHeight());
      const topBar = parentDoc.getElementById('top-settings-holder');
      if (topBar) topObserver.observe(topBar);
    }
    if (!drawerMutation && typeof (parentWin as any).MutationObserver === 'function') {
      const MO = (parentWin as any).MutationObserver as typeof MutationObserver;
      drawerMutation = new MO(() => syncDrawerOpenState());
      const topBar = parentDoc.getElementById('top-settings-holder');
      if (topBar) {
        drawerMutation.observe(topBar, { attributes: true, subtree: true, attributeFilter: ['class', 'style'] });
      }
    }
    if (!resizeHandler) {
      resizeHandler = () => syncLayoutVars();
      parentWin.addEventListener('resize', resizeHandler);
    }
  }

  function applyMode(mode: ShellMode): void {
    currentMode = mode;
    const chat = parentDoc.getElementById('chat');
    const inputShell = findInputShell(parentDoc);

    if (mode === 'cover') {
      html.classList.remove('dtc-theater-on', 'dtc-show-st-topbar');
      html.setAttribute('data-dtc-cover', '1');
      setElementInert(chat, true);
      setElementInert(inputShell, true);
    } else if (mode === 'theater') {
      html.removeAttribute('data-dtc-cover');
      setElementInert(chat, false);
      setElementInert(inputShell, false);
      html.classList.add('dtc-theater-on');
      html.classList.toggle('dtc-show-st-topbar', showStTopbar);
      startObservers();
    } else {
      html.removeAttribute('data-dtc-cover');
      html.classList.remove('dtc-theater-on', 'dtc-show-st-topbar', 'dtc-st-drawer-open', 'dtc-narrow');
      setElementInert(chat, false);
      setElementInert(inputShell, false);
    }
    syncDrawerOpenState();
    syncDarkAttr();
    syncLayoutVars();
  }

  function setShowStTopbar(on: boolean): void {
    showStTopbar = !!on;
    html.classList.toggle('dtc-show-st-topbar', currentMode === 'theater' && showStTopbar);
    syncTopHeight();
  }

  function setPureReading(on: boolean): void {
    pureReading = !!on;
    try {
      storage()?.setItem(LS_PURE_READING, pureReading ? '1' : '0');
    } catch {
      /* ignore */
    }
    syncLayoutVars();
  }

  function scrollChatToTop(): void {
    const chat = parentDoc.getElementById('chat');
    if (chat) chat.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function scrollChatToBottom(): void {
    const chat = parentDoc.getElementById('chat');
    if (chat) chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' });
  }

  function setThemePref(pref: ThemePref, timeOfDay?: TimeOfDay): void {
    themePref = pref;
    if (timeOfDay) currentTime = timeOfDay;
    try {
      storage()?.setItem(LS_THEME_PREF, pref);
    } catch {
      /* ignore */
    }
    syncDarkAttr();
  }

  function setTimeOfDay(time: TimeOfDay): void {
    currentTime = time;
    html.setAttribute('data-dtc-time', time);
    syncDarkAttr();
  }

  function getAutoEnter(): boolean {
    try {
      return storage()?.getItem(LS_AUTO_ENTER) === '1';
    } catch {
      return false;
    }
  }

  function setAutoEnter(v: boolean): void {
    try {
      storage()?.setItem(LS_AUTO_ENTER, v ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  function dispose(): void {
    applyMode('native');
    try {
      topObserver?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      drawerMutation?.disconnect();
    } catch {
      /* ignore */
    }
    if (resizeHandler) {
      try {
        parentWin.removeEventListener('resize', resizeHandler);
      } catch {
        /* ignore */
      }
      resizeHandler = null;
    }
    topObserver = null;
    drawerMutation = null;
    html.removeAttribute('data-dtc-dark');
    html.removeAttribute('data-dtc-time');
    html.style.removeProperty('--dtc-st-top');
    html.style.removeProperty('--dtc-left-w');
    html.style.removeProperty('--dtc-right-w');
  }

  startObservers();
  html.setAttribute('data-dtc-time', currentTime);
  syncDarkAttr();
  syncLayoutVars();

  return {
    parentWin,
    parentDoc,
    applyMode,
    setShowStTopbar,
    setPureReading,
    getPureReading: () => pureReading,
    setThemePref,
    setTimeOfDay,
    getAutoEnter,
    setAutoEnter,
    getThemePref: () => themePref,
    scrollChatToTop,
    scrollChatToBottom,
    dispose,
  };
}

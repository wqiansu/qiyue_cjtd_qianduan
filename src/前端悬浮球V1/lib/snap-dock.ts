// ============================================================================
// snap-dock.ts — 世界速览卡多位置停靠管理器（hover / qr / message）
//
// 职责：
//   1. 支持在酒馆主页面（window.parent.document）间无缝切换速览卡宿主位置：
//      - 'hover'  ：默认悬浮球悬停弹出（不向聊天楼层/QR 栏注入任何宿主节点）；
//      - 'qr'     ：在 #qr--bar（无 QR 栏时在 #send_form 顶部兜底锚条）放一枚
//                   「世界速览」胶囊按钮，点击在输入框上方弹出速览卡；
//      - 'message'：通过 MutationObserver 跟踪 #chat > .mes 最后一条有效楼层，
//                   将速览卡宿主挂在 .mes_block 底部流式固定显示（不改消息原文）。
//   2. 当目标宿主暂不可用（如 0 楼空聊天 / 无输入框）时，自动报告有效模式为 'hover'
//      由悬浮球悬停代班，绝不丢入口；宿主出现后自动无缝迁入。
//   3. 卸载/切换模式时彻底断开 MutationObserver、移除所有宿主 DOM 与事件监听。
// ============================================================================
import type { SnapDockMode } from './world/world-store';

export const SNAP_DOCK_MODES: readonly SnapDockMode[] = ['hover', 'qr', 'message'];

export const SNAP_DOCK_INFO: Record<SnapDockMode, { label: string; short: string; desc: string; toast: string }> = {
  hover: {
    label: '悬浮球 Hover',
    short: '悬浮球',
    desc: '鼠标悬停在悬浮球上弹出，支持四角缩放与钉住',
    toast: '世界速览卡已切回「悬浮球 Hover」显示',
  },
  qr: {
    label: 'QR 栏',
    short: 'QR 栏',
    desc: '在输入框上方 QR 栏放一枚入口按钮，点击弹出速览卡',
    toast: '世界速览卡入口已放入输入框上方 QR 栏',
  },
  message: {
    label: '正文最后一楼',
    short: '最后一楼',
    desc: '固定嵌入最后一条消息底部，默认展开并记住展开/收起状态',
    toast: '世界速览卡已固定显示在正文最后一层楼底部',
  },
};

export function normalizeSnapDock(raw: unknown): SnapDockMode {
  return raw === 'qr' || raw === 'message' || raw === 'hover' ? raw : 'hover';
}

export function nextSnapDockMode(cur: SnapDockMode): SnapDockMode {
  const idx = SNAP_DOCK_MODES.indexOf(cur);
  return SNAP_DOCK_MODES[(idx + 1) % SNAP_DOCK_MODES.length];
}

export type SnapDockState = {
  requested: SnapDockMode;
  effective: SnapDockMode;
  inlineHost: HTMLElement | null;
  quickDockHost: HTMLElement | null;
  qrPopHost: HTMLElement | null;
  qrAnchorBottom: number;
};

export type SnapDockController = {
  setMode: (mode: SnapDockMode) => void;
  setQrOpenState: (open: boolean) => void;
  updateQrSummary: (presentCount: number, timeText?: string) => void;
  measureQrAnchorBottom: () => number;
  refreshMount: () => void;
  getState: () => SnapDockState;
  dispose: () => void;
};

const QR_FALLBACK_ID = 'th-snap-qr-fallback';
const QR_BTN_ID = 'th-snap-qr-btn';
const INLINE_HOST_ATTR = 'data-th-snap-inline-host';
const QUICK_DOCK_HOST_ATTR = 'data-th-quick-dock-host';
const QR_POP_HOST_ATTR = 'data-th-snap-qr-pop-host';

function createSparkSvg(doc: Document): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = doc.createElementNS(ns, 'path');
  p.setAttribute('d', 'M12 3l2.2 6.2L20.5 11l-6.3 1.8L12 19l-2.2-6.2L3.5 11l6.3-1.8L12 3z');
  svg.appendChild(p);
  return svg;
}

export function createSnapDockController(
  hostWindow: Window,
  opts: {
    onStateChange: (state: SnapDockState) => void;
    onQrToggle: () => void;
    enableQuickDock?: boolean;
  },
): SnapDockController {
  const doc = hostWindow.document;
  const HostMutationObserver = (hostWindow as unknown as { MutationObserver?: typeof MutationObserver }).MutationObserver
    || (typeof MutationObserver === 'function' ? MutationObserver : null);
  let disposed = false;
  let requested: SnapDockMode = 'hover';
  let qrAnchorBottom = 78;
  const quickDockEnabled = !!opts.enableQuickDock;

  // —— Inline（最后一楼）宿主 & 尾部快捷图标栏宿主 ——
  let inlineHost: HTMLElement | null = null;
  let quickDockHost: HTMLElement | null = null;
  let chatObserver: MutationObserver | null = null;
  let observedChat: Element | null = null;
  let inlineRaf = 0;

  // —— QR 栏按钮与弹窗宿主 ——
  let qrBtn: HTMLButtonElement | null = null;
  let qrBadgeEl: HTMLSpanElement | null = null;
  let qrPopHost: HTMLElement | null = null;
  let qrObserver: MutationObserver | null = null;
  let observedForm: Element | null | undefined = undefined;
  let qrRaf = 0;

  // —— 监听酒馆消息与生成事件以兜底楼层变动，并避免在 AI 流式吐字期间反复搬运速览卡 ——
  const eventOffs: (() => void)[] = [];
  let isGenerating = false;
  try {
    const winAny = window as any;
    const hostAny = hostWindow as any;
    const evOn = typeof winAny.eventOn === 'function'
      ? winAny.eventOn
      : (typeof hostAny.eventOn === 'function' ? hostAny.eventOn : null);
    const te = winAny.tavern_events || hostAny.tavern_events || {};
    const watchEvents = Array.from(new Set([
      te.MESSAGE_RECEIVED || 'message_received',
      te.MESSAGE_SENT || 'message_sent',
      te.MESSAGE_DELETED || 'message_deleted',
      te.MESSAGE_SWIPED || 'message_swiped',
      te.MESSAGE_UPDATED || 'message_updated',
      te.MESSAGE_EDITED || 'message_edited',
      te.CHARACTER_MESSAGE_RENDERED || 'character_message_rendered',
      te.USER_MESSAGE_RENDERED || 'user_message_rendered',
      te.MORE_MESSAGES_LOADED || 'more_messages_loaded',
      te.CHAT_CHANGED || 'chat_id_changed',
    ]));
    const bindEv = (name: string, fn: (...args: any[]) => void) => {
      if (!evOn || !name) return;
      const handle = evOn(name, fn);
      if (typeof handle === 'function') eventOffs.push(handle);
      else if (handle && typeof handle.stop === 'function') eventOffs.push(() => handle.stop());
    };
    if (evOn) {
      const onChatEvt = () => {
        if (disposed) return;
        if (requested === 'message' || quickDockEnabled) scheduleInline();
        if (requested === 'qr') scheduleQr();
      };
      for (const name of watchEvents) bindEv(name, onChatEvt);
      bindEv(te.GENERATION_STARTED || 'generation_started', () => { isGenerating = true; });
      const onGenDone = () => {
        isGenerating = false;
        if (disposed) return;
        if (requested === 'message' || quickDockEnabled) scheduleInline();
      };
      bindEv(te.GENERATION_ENDED || 'generation_ended', onGenDone);
      bindEv(te.GENERATION_STOPPED || 'generation_stopped', onGenDone);
    }
  } catch { /* ignore */ }

  function computeEffective(): SnapDockMode {
    if (requested === 'message' && inlineHost && inlineHost.isConnected) return 'message';
    if (requested === 'qr' && qrBtn && qrBtn.isConnected) return 'qr';
    return 'hover';
  }

  function snapshotState(): SnapDockState {
    const effective = computeEffective();
    return {
      requested,
      effective,
      inlineHost: effective === 'message' ? inlineHost : null,
      quickDockHost: quickDockEnabled && quickDockHost && quickDockHost.isConnected ? quickDockHost : null,
      qrPopHost: effective === 'qr' ? qrPopHost : null,
      qrAnchorBottom,
    };
  }

  let lastSig = '';
  function emitState(force = false) {
    if (disposed) return;
    const st = snapshotState();
    const sig = `${st.requested}|${st.effective}|${st.inlineHost ? 1 : 0}|${st.quickDockHost ? 1 : 0}|${st.qrPopHost ? 1 : 0}|${st.qrAnchorBottom}`;
    if (!force && sig === lastSig) return;
    lastSig = sig;
    opts.onStateChange(st);
  }

  // ==================== Message（最后一楼固定显示 & 快捷图标栏） ====================
  function ensureInlineHost(): HTMLElement {
    if (!inlineHost) {
      // 清理热重载可能残留的旧宿主
      doc.querySelectorAll(`[${INLINE_HOST_ATTR}]`).forEach(el => el.remove());
      inlineHost = doc.createElement('div');
      inlineHost.className = 'th-snap-inline-host';
      inlineHost.setAttribute(INLINE_HOST_ATTR, '1');
      inlineHost.setAttribute('data-swipe-ignore', 'true');
    }
    return inlineHost;
  }

  function ensureQuickDockHost(): HTMLElement {
    if (!quickDockHost) {
      doc.querySelectorAll(`[${QUICK_DOCK_HOST_ATTR}]`).forEach(el => el.remove());
      quickDockHost = doc.createElement('div');
      quickDockHost.className = 'th-inline-quick-dock-host';
      quickDockHost.setAttribute(QUICK_DOCK_HOST_ATTR, '1');
      quickDockHost.setAttribute('data-swipe-ignore', 'true');
    }
    return quickDockHost;
  }

  function isVisibleEl(el: Element | null): el is HTMLElement {
    if (!el) return false;
    const h = el as HTMLElement;
    if (h.hidden) return false;
    if (h.style?.display === 'none' || h.style?.visibility === 'hidden') return false;
    try {
      if (typeof hostWindow.getComputedStyle === 'function') {
        const cs = hostWindow.getComputedStyle(h);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
        if (typeof h.getBoundingClientRect === 'function') {
          const rect = h.getBoundingClientRect();
          if (rect.width <= 0 && rect.height <= 0) return false;
        }
      }
    } catch { /* ignore */ }
    return true;
  }

  function findLastMessageBlock(): HTMLElement | null {
    const chat = doc.getElementById('chat');
    if (!chat) return null;
    const messages = chat.querySelectorAll(':scope > .mes');
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const mes = messages[i] as HTMLElement;
      if (mes.style?.display === 'none' || mes.hidden) continue;
      if (typeof mes.getAttribute === 'function' && mes.getAttribute('is_system') === 'true') continue;
      if (typeof hostWindow.getComputedStyle === 'function') {
        try {
          if (hostWindow.getComputedStyle(mes)?.display === 'none') continue;
        } catch { /* ignore */ }
      }
      const block = mes.querySelector('.mes_block') as HTMLElement | null;
      if (block) return block;
    }
    return null;
  }

  function mountInline() {
    if (disposed) return;
    const needInline = requested === 'message';
    if (!needInline && !quickDockEnabled) return;
    const qHost = quickDockEnabled ? ensureQuickDockHost() : null;
    const host = needInline ? ensureInlineHost() : null;
    const chat = doc.getElementById('chat');
    if (chat && observedChat !== chat) {
      chatObserver?.disconnect();
      chatObserver?.observe(chat, { childList: true });
      observedChat = chat;
    } else if (!chat && observedChat !== doc.body) {
      chatObserver?.disconnect();
      if (doc.body) {
        chatObserver?.observe(doc.body, { childList: true, subtree: true });
        observedChat = doc.body;
      }
    }
    const target = findLastMessageBlock();
    if (isGenerating && target && ((qHost && qHost.isConnected && qHost.parentElement !== target) || (host && host.isConnected && host.parentElement !== target))) {
      // 流式生成中暂缓将速览卡搬进正在逐字刷新的新楼层，等 GENERATION_ENDED 后一次性挂载，消除流式抖动
      return;
    }
    if (target) {
      if (qHost && host) {
        // 快捷图标栏固定在世界速览上方：先放 qHost，紧接放 host
        if (qHost.parentElement !== target || host.parentElement !== target || qHost.nextElementSibling !== host || target.lastElementChild !== host) {
          target.append(qHost, host);
        }
      } else if (qHost) {
        if (qHost.parentElement !== target || target.lastElementChild !== qHost) {
          target.append(qHost);
        }
      } else if (host) {
        if (host.parentElement !== target || target.lastElementChild !== host) {
          target.append(host);
        }
      }
    } else {
      if (qHost && qHost.isConnected) qHost.remove();
      if (host && host.isConnected) host.remove();
    }
    if (!needInline && inlineHost && inlineHost.isConnected) {
      inlineHost.remove();
    }
    emitState();
  }

  function scheduleInline() {
    if (disposed || (requested !== 'message' && !quickDockEnabled) || inlineRaf) return;
    inlineRaf = hostWindow.requestAnimationFrame(() => {
      inlineRaf = 0;
      mountInline();
    });
  }

  function startInline() {
    if (requested === 'message') ensureInlineHost();
    if (quickDockEnabled) ensureQuickDockHost();
    if (!chatObserver && HostMutationObserver) {
      chatObserver = new HostMutationObserver(scheduleInline);
    }
    mountInline();
  }

  function stopInline() {
    if (!quickDockEnabled) {
      if (inlineRaf) {
        hostWindow.cancelAnimationFrame(inlineRaf);
        inlineRaf = 0;
      }
      chatObserver?.disconnect();
      observedChat = null;
    }
    if (inlineHost && inlineHost.isConnected) inlineHost.remove();
  }

  // ==================== QR 栏停靠 ====================
  function ensureQrElements() {
    if (!qrBtn) {
      const stale = doc.getElementById(QR_BTN_ID);
      if (stale) stale.remove();
      const btn = doc.createElement('button');
      btn.id = QR_BTN_ID;
      btn.type = 'button';
      btn.className = 'th-snap-qr-btn menu_button interactable';
      btn.setAttribute('data-swipe-ignore', 'true');
      btn.title = '世界速览卡 · 点击展开 / 收起';
      btn.appendChild(createSparkSvg(doc));
      const label = doc.createElement('span');
      label.className = 'th-snap-qr-label';
      label.textContent = '世界速览';
      btn.appendChild(label);
      const badge = doc.createElement('span');
      badge.className = 'th-snap-qr-badge';
      badge.hidden = true;
      btn.appendChild(badge);
      btn.addEventListener('click', (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        qrAnchorBottom = measureQrAnchorBottom();
        opts.onQrToggle();
      });
      qrBtn = btn;
      qrBadgeEl = badge;
    }
    if (!qrPopHost) {
      doc.querySelectorAll(`[${QR_POP_HOST_ATTR}]`).forEach(el => el.remove());
      const host = doc.createElement('div');
      host.className = 'th-snap-qr-pop-host';
      host.setAttribute(QR_POP_HOST_ATTR, '1');
      host.setAttribute('data-swipe-ignore', 'true');
      doc.body.appendChild(host);
      qrPopHost = host;
    } else if (!qrPopHost.isConnected && doc.body) {
      doc.body.appendChild(qrPopHost);
    }
  }

  function ensureQrFallbackBar(form: HTMLElement): HTMLElement {
    let bar = doc.getElementById(QR_FALLBACK_ID);
    if (!bar) {
      bar = doc.createElement('div');
      bar.id = QR_FALLBACK_ID;
      bar.className = 'th-snap-qr-fallback';
      bar.setAttribute('data-swipe-ignore', 'true');
    }
    if (bar.parentElement !== form) form.prepend(bar);
    return bar;
  }

  function removeQrFallbackBar() {
    const bar = doc.getElementById(QR_FALLBACK_ID);
    if (bar) bar.remove();
  }

  function measureQrAnchorBottom(): number {
    try {
      const vh = hostWindow.visualViewport?.height || hostWindow.innerHeight || 800;
      const anchor = (qrBtn && qrBtn.isConnected ? qrBtn : null)
        || doc.getElementById('qr--bar')
        || doc.getElementById('send_form');
      if (anchor) {
        const rect = anchor.getBoundingClientRect();
        if (rect.height > 0 && rect.top > 0) {
          const fromBottom = Math.round(vh - rect.top + 10);
          return Math.max(56, Math.min(vh - 140, fromBottom));
        }
      }
    } catch { /* ignore */ }
    return 78;
  }

  function mountQr() {
    if (disposed || requested !== 'qr') return;
    ensureQrElements();
    const form = doc.getElementById('send_form');
    const desiredObserveRoot = form || doc.body;
    if (observedForm !== desiredObserveRoot) {
      qrObserver?.disconnect();
      if (doc.body) {
        qrObserver?.observe(doc.body, form
          ? { attributes: true, attributeFilter: ['class'] }
          : { childList: true, attributes: true, attributeFilter: ['class'] });
      }
      if (form) {
        qrObserver?.observe(form, { childList: true });
        const qrBar = doc.getElementById('qr--bar');
        if (qrBar) qrObserver?.observe(qrBar, { childList: true });
      }
      observedForm = desiredObserveRoot;
    }
    const bar = doc.getElementById('qr--bar');
    const barVisible = isVisibleEl(bar);
    const useAssistant = barVisible && !!doc.body?.classList.contains('qra-enabled');
    let container: Element | null = null;
    if (barVisible && bar) {
      const sub = useAssistant ? bar : bar.querySelector(':scope > .qr--buttons');
      container = (sub && isVisibleEl(sub)) ? sub : bar;
    }
    if (container) {
      removeQrFallbackBar();
    } else if (form && isVisibleEl(form)) {
      container = ensureQrFallbackBar(form);
    } else {
      removeQrFallbackBar();
    }
    if (container && qrBtn) {
      if (qrBtn.parentElement !== container) {
        container.prepend(qrBtn);
      }
    } else if (qrBtn && qrBtn.isConnected) {
      qrBtn.remove();
    }
    qrAnchorBottom = measureQrAnchorBottom();
    emitState();
  }

  function scheduleQr(records?: MutationRecord[]) {
    if (disposed || requested !== 'qr' || qrRaf) return;
    if (records && records.length && qrBtn) {
      const allSelf = records.every(r => {
        const t = r?.target;
        return t === qrBtn || t === qrBadgeEl || (typeof (t as Node)?.nodeType === 'number' && qrBtn!.contains(t as Node));
      });
      if (allSelf) return;
    }
    qrRaf = hostWindow.requestAnimationFrame(() => {
      qrRaf = 0;
      mountQr();
    });
  }

  function startQr() {
    ensureQrElements();
    if (!qrObserver && HostMutationObserver) {
      qrObserver = new HostMutationObserver(scheduleQr);
    }
    mountQr();
  }

  function stopQr() {
    if (qrRaf) {
      hostWindow.cancelAnimationFrame(qrRaf);
      qrRaf = 0;
    }
    qrObserver?.disconnect();
    observedForm = undefined;
    if (qrBtn && qrBtn.isConnected) qrBtn.remove();
    removeQrFallbackBar();
    if (qrPopHost && qrPopHost.isConnected) qrPopHost.remove();
    qrPopHost = null;
  }

  function setMode(mode: SnapDockMode) {
    if (disposed) return;
    const next = normalizeSnapDock(mode);
    requested = next;
    if (next === 'message') {
      stopQr();
      startInline();
    } else if (next === 'qr') {
      stopInline();
      if (quickDockEnabled) startInline();
      startQr();
    } else {
      stopInline();
      if (quickDockEnabled) startInline();
      stopQr();
    }
    emitState(true);
  }

  function setQrOpenState(open: boolean) {
    if (qrBtn) {
      qrBtn.classList.toggle('is-open', open);
      qrBtn.setAttribute('aria-expanded', String(open));
    }
    if (open && requested === 'qr') {
      qrAnchorBottom = measureQrAnchorBottom();
      emitState();
    }
  }

  function updateQrSummary(presentCount: number, timeText?: string) {
    if (!qrBtn || !qrBadgeEl) return;
    const parts: string[] = [];
    if (presentCount > 0) parts.push(`${presentCount}人在场`);
    if (timeText) parts.push(timeText);
    const nextBadge = parts.length ? (presentCount > 0 ? `${presentCount}人` : timeText || '') : '';
    const nextHidden = !parts.length;
    const nextTitle = parts.length
      ? `世界速览卡（${parts.join(' · ')}）· 点击展开 / 收起`
      : '世界速览卡 · 点击展开 / 收起';
    if (qrBadgeEl.textContent !== nextBadge) qrBadgeEl.textContent = nextBadge;
    if (qrBadgeEl.hidden !== nextHidden) qrBadgeEl.hidden = nextHidden;
    if (qrBtn.title !== nextTitle) qrBtn.title = nextTitle;
  }

  function refreshMount() {
    if (disposed) return;
    if (requested === 'message' || quickDockEnabled) mountInline();
    if (requested === 'qr') mountQr();
    else if (!quickDockEnabled && requested !== 'message') emitState();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (inlineRaf) { hostWindow.cancelAnimationFrame(inlineRaf); inlineRaf = 0; }
    chatObserver?.disconnect();
    observedChat = null;
    stopInline();
    stopQr();
    if (inlineHost) { inlineHost.remove(); inlineHost = null; }
    if (quickDockHost) { quickDockHost.remove(); quickDockHost = null; }
    if (qrBtn) { qrBtn.remove(); qrBtn = null; }
    qrBadgeEl = null;
    for (const off of eventOffs) {
      try { off(); } catch { /* ignore */ }
    }
    eventOffs.length = 0;
  }

  return {
    setMode,
    setQrOpenState,
    updateQrSummary,
    measureQrAnchorBottom,
    refreshMount,
    getState: snapshotState,
    dispose,
  };
}

import { recordStaleDiagnostic } from '../runtime-scope';

type AnchorSnapshot = {
  top: number;
  height: number;
  client: number;
  nearBottom: boolean;
  recordId: string;
  recordAttribute: string;
  recordOffset: number;
  hasStableRecord: boolean;
};

const DIAGNOSTIC_APP_ID = 'world-scroll';
const scrollStates = new Map<string, AnchorSnapshot>();
const RECORD_ATTRIBUTES = [
  'data-record-id', 'data-item-id', 'data-key', 'data-wx-open', 'data-evo-open', 'data-thr-open',
  'data-frm-post', 'data-wb-inspect', 'data-my-room', 'data-cl-rec', 'data-cl-pick', 'data-bili-open',
  'data-tb-product', 'data-tb-cartrow', 'data-red-open', 'data-mt-shop', 'data-mt-order', 'data-cal-day',
  'data-fan-shop', 'data-fan-note', 'data-diary-open', 'data-brw-open', 'data-xm-album', 'data-xm-play',
  'data-zui-post', 'data-mem-open', 'data-wkb-cand', 'data-ct-edit', 'id',
];
const RECORD_SELECTOR = RECORD_ATTRIBUTES.map(attribute => `[${attribute}]`).join(',');

const SKIP_SCROLL_TAGS = new Set(['SPAN', 'I', 'B', 'EM', 'STRONG', 'SMALL', 'IMG', 'SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'G', 'DEFS', 'BR', 'HR', 'A', 'CODE', 'LABEL', 'INPUT', 'BUTTON', 'OPTION', 'STYLE', 'SCRIPT']);

const SCROLL_CANDIDATE_SELECTOR = '[data-scroll-anchor],div,section,main,nav,aside,ul,ol,article,textarea,pre';
const SKIP_MUTATION_SEL = '.thw-xmly-player,[data-phone-clock],.th-toast-host';

function isScrollable(el: HTMLElement): boolean {
  if (el.dataset.scrollAnchor || el.matches('[data-scroll-anchor]')) return true;
  if (SKIP_SCROLL_TAGS.has(el.tagName)) return false;
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  try {
    const view = el.ownerDocument.defaultView || window;
    const style = view.getComputedStyle(el);
    return /(auto|scroll|overlay)/.test(`${style.overflowY} ${style.overflow}`);
  } catch { return false; }
}

function keyOf(el: HTMLElement): string {
  const explicit = el.dataset.scrollAnchor || el.id;
  if (explicit) return explicit;
  const cls = [...el.classList].filter(Boolean).slice(0, 3).join('.');
  const parent = el.parentElement;
  const siblings = parent ? Array.from(parent.children).filter(node => node.nodeType === 1 && (node as HTMLElement).className === el.className) : [];
  const index = Math.max(0, siblings.indexOf(el));
  const parentKey = parent ? [...parent.classList].filter(Boolean).slice(0, 2).join('.') : 'root';
  return `class:${parentKey}/${cls || el.tagName.toLowerCase()}/${index}`;
}

function recordIdentity(node: HTMLElement): { attribute: string; id: string } | null {
  for (const attribute of RECORD_ATTRIBUTES) {
    const id = node.getAttribute(attribute);
    if (id) return { attribute, id };
  }
  return null;
}

function capture(el: HTMLElement): AnchorSnapshot {
  const bounds = el.getBoundingClientRect();
  const nodes = Array.from(el.querySelectorAll<HTMLElement>(RECORD_SELECTOR));
  const primary: Array<{ node: HTMLElement; identity: { attribute: string; id: string } }> = [];
  const fallback: Array<{ node: HTMLElement; identity: { attribute: string; id: string } }> = [];
  for (const node of nodes) {
    const identity = recordIdentity(node);
    if (!identity) continue;
    if (identity.attribute === 'id') fallback.push({ node, identity });
    else primary.push({ node, identity });
  }
  let chosen: { node: HTMLElement; identity: { attribute: string; id: string }; top: number } | null = null;
  for (const list of [primary, fallback]) {
    for (const entry of list) {
      const rect = entry.node.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom) {
        chosen = { ...entry, top: rect.top };
        break;
      }
    }
    if (chosen) break;
  }
  const identity = chosen?.identity ?? null;
  const offset = chosen ? chosen.top - bounds.top : 0;
  const nearBottom = el.scrollHeight - (el.scrollTop + el.clientHeight) <= 24;
  return {
    top: el.scrollTop,
    height: el.scrollHeight,
    client: el.clientHeight,
    nearBottom,
    recordId: identity?.id || '',
    recordAttribute: identity?.attribute || '',
    recordOffset: offset,
    hasStableRecord: !!identity,
  };
}

function computeRestoredTop(el: HTMLElement, previous: AnchorSnapshot): number {
  if (previous.nearBottom) {
    return Math.max(0, el.scrollHeight - el.clientHeight);
  }
  if (previous.recordId) {
    const node = Array.from(el.querySelectorAll<HTMLElement>(RECORD_SELECTOR))
      .find(candidate => candidate.getAttribute(previous.recordAttribute) === previous.recordId);
    if (node) {
      const offset = node.getBoundingClientRect().top - el.getBoundingClientRect().top;
      return Math.max(0, el.scrollTop + offset - previous.recordOffset);
    }
  }
  const maxBefore = Math.max(1, previous.height - previous.client);
  const ratio = Math.max(0, Math.min(1, previous.top / maxBefore));
  const maxNow = Math.max(0, el.scrollHeight - el.clientHeight);
  if (!previous.hasStableRecord) {
    recordStaleDiagnostic({
      requestId: `scroll-${keyOf(el)}`,
      appId: DIAGNOSTIC_APP_ID,
      status: 'stale',
      reason: 'relative-scroll-fallback',
    });
  }
  return Math.round(maxNow * ratio);
}

export function restore(el: HTMLElement, previous: AnchorSnapshot): void {
  if (!previous) return;
  el.scrollTop = computeRestoredTop(el, previous);
}

function scan(root: ParentNode): void {
  const rootEl = (root as HTMLElement | null);
  if (!rootEl || rootEl.nodeType !== 1) return;
  const explicit = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-scroll-anchor]'));
  const candidates = explicit.length
    ? explicit
    : Array.from(rootEl.querySelectorAll<HTMLElement>(SCROLL_CANDIDATE_SELECTOR)).filter(isScrollable);
  const nodes = isScrollable(rootEl) ? [rootEl, ...candidates] : candidates;
  // 严格读写分离：先批量计算待恢复的 scrollTop（纯读），再统一写回，避免交错回流（Layout Thrashing）
  const writes: Array<{ el: HTMLElement; nextTop: number }> = [];
  const keyed: Array<{ el: HTMLElement; key: string }> = [];
  for (const el of nodes) {
    const key = keyOf(el);
    keyed.push({ el, key });
    const previous = scrollStates.get(key);
    if (previous) writes.push({ el, nextTop: computeRestoredTop(el, previous) });
  }
  for (const w of writes) w.el.scrollTop = w.nextTop;
  for (const item of keyed) scrollStates.set(item.key, capture(item.el));
}

export type ScrollAnchorBinding = { stop: () => void; snapshot: () => Record<string, AnchorSnapshot> };

export function bindScrollAnchors(root: HTMLElement): ScrollAnchorBinding {
  scrollStates.clear();
  scan(root);
  const view = root.ownerDocument.defaultView || window;
  let pendingRaf: number | null = null;
  let scrollRaf: number | null = null;
  const dirtyScrollTargets = new Set<HTMLElement>();
  let stopped = false;
  const scheduleScan = () => {
    if (stopped || pendingRaf !== null) return;
    pendingRaf = view.requestAnimationFrame(() => {
      pendingRaf = null;
      if (!stopped && root.isConnected) scan(root);
    });
  };
  const flushScrollCapture = () => {
    scrollRaf = null;
    if (stopped || !dirtyScrollTargets.size) return;
    const list = Array.from(dirtyScrollTargets);
    dirtyScrollTargets.clear();
    for (const target of list) {
      if (target.isConnected && isScrollable(target)) {
        scrollStates.set(keyOf(target), capture(target));
      }
    }
  };
  const onScroll = (event: Event) => {
    const target = event.target as HTMLElement | null;
    if (!target || target.nodeType !== 1 || SKIP_SCROLL_TAGS.has(target.tagName)) return;
    dirtyScrollTargets.add(target);
    if (scrollRaf === null) {
      scrollRaf = view.requestAnimationFrame(flushScrollCapture);
    }
  };
  root.addEventListener('scroll', onScroll, true);
  const observer = new MutationObserver((records) => {
    if (records.length && records.every(r => {
      const el = r.target.nodeType === 1 ? (r.target as HTMLElement) : r.target.parentElement;
      return !!el?.closest?.(SKIP_MUTATION_SEL);
    })) return;
    scheduleScan();
  });
  observer.observe(root, { childList: true, subtree: true });
  return {
    stop: () => {
      stopped = true;
      if (pendingRaf !== null) {
        try { view.cancelAnimationFrame(pendingRaf); } catch { /* ignore */ }
        pendingRaf = null;
      }
      if (scrollRaf !== null) {
        try { view.cancelAnimationFrame(scrollRaf); } catch { /* ignore */ }
        scrollRaf = null;
      }
      dirtyScrollTargets.clear();
      observer.disconnect();
      root.removeEventListener('scroll', onScroll, true);
      scrollStates.clear();
    },
    snapshot: () => Object.fromEntries([...scrollStates.entries()].map(([key, value]) => [key, { ...value }])),
  };
}


// ============================================================================
// ui-kit.ts — 悬浮球内置 UI 组件库
//
// 目标：用 parent.document 中按 wrapper 归属管理的玻璃拟态组件
// 替换外部 toastr / window.confirm / window.prompt / window.alert。
//   · thToast(msg, type?)            队列化通知，自动消失 + 退场动画
//   · thConfirm({...}): Promise<bool> 玻璃确认框（两等分按钮，危险态红）
//   · thPrompt({...}): Promise<string|null>  内嵌输入弹窗（input/textarea）
//   · thAlert({...}): Promise<void>   单按钮提示
//
// 设计：组件 portal 到宿主 body 以避开层叠限制，卸载时只清理当前 wrapper 的组件
// 与输入框白底兜底；XSS 一律 esc()；Promise 化可 await；ESC/背景点击取消。
// 视觉 token 与动画在 status-bar.css 的「ui-kit」段定义。
// ============================================================================
import { __doc, __body, _wrapperId, gw, esc } from '../dom-utils';

let _disposed = false;
let _uiEpoch = 0;
const _uiTimers = new Set<ReturnType<typeof setTimeout>>();
const _uiFrames = new Set<number>();
const _dialogDisposers = new Map<HTMLElement, () => void>();

function uiTimeout(callback: () => void, delay: number): void {
  if (_disposed) return;
  const epoch = _uiEpoch;
  const id = setTimeout(() => {
    _uiTimers.delete(id);
    if (!_disposed && epoch === _uiEpoch) callback();
  }, delay);
  _uiTimers.add(id);
}

function uiWin(): typeof globalThis {
  return (__doc.defaultView || (typeof window !== 'undefined' ? window : globalThis)) as typeof globalThis;
}

function uiFrame(callback: () => void): void {
  if (_disposed) return;
  const epoch = _uiEpoch;
  const w = uiWin();
  const id = w.requestAnimationFrame(() => {
    _uiFrames.delete(id);
    if (!_disposed && epoch === _uiEpoch) callback();
  });
  _uiFrames.add(id);
}

/** Own only this wrapper's portals; pending decisions always cancel on unload. */
export function disposeUiKit(): void {
  _disposed = true;
  _uiEpoch++;
  const w = uiWin();
  for (const id of _uiTimers) clearTimeout(id);
  for (const id of _uiFrames) { try { w.cancelAnimationFrame(id); } catch { /* ignore */ } }
  _uiTimers.clear();
  _uiFrames.clear();
  _toastQueue.length = 0;
  _toastShowing = 0;
  for (const dispose of [..._dialogDisposers.values()]) dispose();
  _dialogDisposers.clear();
  _dialogs.length = 0;
  __body.querySelectorAll<HTMLElement>('.th-toast-host[data-th-portal="1"], .th-dlg-overlay[data-th-portal="1"]').forEach(el => {
    if (el.getAttribute('data-th-owner') === _wrapperId) el.remove();
  });
  _toastHost = null;
}

export function initUiKit(): void {
  disposeUiKit();
  _disposed = false;
  // A single V1 wrapper can safely retire old, unowned V1 portals from the
  // pre-ownership implementation. Never infer ownership when instances coexist.
  const wrappers = __doc.querySelectorAll<HTMLElement>('.th-status-wrapper');
  if (wrappers.length !== 1 || wrappers[0].getAttribute('data-th-id') !== _wrapperId) return;
  __body.querySelectorAll<HTMLElement>('.th-toast-host[data-th-portal="1"], .th-dlg-overlay[data-th-portal="1"]').forEach(el => {
    if (el.hasAttribute('data-th-owner')) return;
    const resolve = (el as any).__resolve;
    if (typeof resolve === 'function') resolve((el as any).__cancelValue);
    el.remove();
  });
}

export type ToastType = 'info' | 'success' | 'warn' | 'error';

const TOAST_ICON: Record<ToastType, string> = {
  info: 'M12 16v-4M12 8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  success: 'M20 6 9 17l-5-5',
  warn: 'M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z',
  error: 'M18 6 6 18M6 6l12 12',
};

function svgIcon(path: string): string {
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

// ---- Toast 队列 ----------------------------------------------------------
type ToastJob = { msg: string; type: ToastType };
let _toastHost: HTMLElement | null = null;
const _toastQueue: ToastJob[] = [];
let _toastShowing = 0;
const TOAST_MAX = 3; // 同时最多 3 条

function ensureToastHost(): HTMLElement | null {
  if (_disposed || !gw()) return null;
  if (_toastHost?.isConnected) return _toastHost;
  // 挂到 body(而非 wrapper):wrapper 有 position:relative;z-index:0 会建立层叠上下文,
  // 世界 overlay portal 到 body(z 100300) 后会盖住 wrapper 内的一切(无论子 z 多高);
  // 且世界打开时 body.th-world-active .th-fab-panel{pointer-events:none} 会波及 wrapper 内弹窗。
  // 直接挂 body 根级 → toast z 110200 / dialog z 110100 真正压过世界,且不被 pointer-events 拦。
  const host = __body.querySelector<HTMLElement>(`.th-toast-host[data-th-owner="${_wrapperId}"]`);
  if (host) { _toastHost = host; return host; }
  const el = __doc.createElement('div');
  el.className = 'th-toast-host';
  el.setAttribute('data-th-portal', '1');
  el.setAttribute('data-th-owner', _wrapperId);
  __body.appendChild(el);
  _toastHost = el;
  return el;
}

function pumpToast(): void {
  if (_disposed) return;
  if (_toastShowing >= TOAST_MAX) return;
  const job = _toastQueue.shift();
  if (!job) return;
  const host = ensureToastHost();
  if (!host) return;
  _toastShowing++;
  const el = __doc.createElement('div');
  el.className = `th-toast th-toast-${job.type}`;
  el.innerHTML = `<span class="th-toast-ico">${svgIcon(TOAST_ICON[job.type])}</span><span class="th-toast-msg">${esc(job.msg)}</span>`;
  host.appendChild(el);
  // 入场
  uiFrame(() => { if (el.isConnected) el.classList.add('th-toast-in'); });
  let dismissed = false;
  const dismiss = () => {
    if (dismissed || _disposed) return;
    dismissed = true;
    if (!el.isConnected) {
      _toastShowing = Math.max(0, _toastShowing - 1);
      pumpToast();
      return;
    }
    el.classList.add('th-toast-out');
    uiTimeout(() => {
      el.remove();
      _toastShowing = Math.max(0, _toastShowing - 1);
      pumpToast();
    }, 320);
  };
  el.addEventListener('click', dismiss);
  uiTimeout(dismiss, job.type === 'error' ? 5200 : 3600);
  // 还有余位则继续放下一条
  if (_toastShowing < TOAST_MAX) pumpToast();
}

/** 队列化玻璃通知。替换 toastr.*。 */
export function thToast(msg: string, type: ToastType = 'info'): void {
  if (!msg || _disposed) return;
  // 同源合并：队列里已有完全相同的就不重复堆
  if (_toastQueue.some(j => j.msg === msg && j.type === type)) return;
  _toastQueue.push({ msg, type });
  pumpToast();
}

// ---- Dialog（confirm / prompt / alert 共用底座）---------------------------
type DialogResolve = (v: any) => void;
const DIALOG_FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const _dialogs: HTMLElement[] = [];

function focusDialog(overlay: HTMLElement): void {
  if (_dialogs[_dialogs.length - 1] !== overlay || !overlay.isConnected) return;
  const target = overlay.querySelector<HTMLElement>('.th-dlg-input, .th-dlg-btn, .th-dlg-choice, [autofocus]')
    || overlay.querySelector<HTMLElement>(DIALOG_FOCUSABLE);
  target?.focus({ preventScroll: true });
}

function buildDialog(innerHtml: string, onMount: (overlay: HTMLElement, close: DialogResolve) => void, unavailable: () => void): void {
  if (_disposed || !gw()) { unavailable(); return; }
  const overlay = __doc.createElement('div');
  overlay.className = 'th-dlg-overlay';
  overlay.setAttribute('data-th-portal', '1');
  overlay.setAttribute('data-th-owner', _wrapperId);
  overlay.innerHTML = `<div class="th-dlg" role="dialog" aria-modal="true">${innerHtml}</div>`;
  // 挂 body(见 ensureToastHost 同理):逃出 wrapper 层叠上下文 + pointer-events 陷阱,
  // 使世界内(portal 到 body)弹出的确认框真正压在世界之上且可点。
  __body.appendChild(overlay);
  const dlg = overlay.querySelector<HTMLElement>('.th-dlg')!;
  uiFrame(() => { if (overlay.isConnected) overlay.classList.add('th-dlg-show'); });
  // `__doc` is the host document while this module may run in an iframe realm;
  // avoid cross-realm `instanceof HTMLElement` and retain any focusable opener.
  const active = __doc.activeElement as HTMLElement | null;
  const opener = active && active !== __doc.body && typeof active.focus === 'function' ? active : null;
  _dialogs.push(overlay);
  let settled = false;
  const restoreFocus = () => {
    const index = _dialogs.indexOf(overlay);
    if (index >= 0) _dialogs.splice(index, 1);
    const parent = _dialogs[_dialogs.length - 1];
    if (parent) { focusDialog(parent); return; }
    const fallback = opener && opener.isConnected ? opener : __doc.querySelector<HTMLElement>('.th-modal-2') || __doc.body;
    const isNativeFocusable = !!fallback && typeof fallback.matches === 'function' && fallback.matches('button, a[href], input, select, textarea, [tabindex]');
    if (fallback && !isNativeFocusable && !fallback.hasAttribute?.('tabindex')) fallback.setAttribute?.('tabindex', '-1');
    try { fallback?.focus?.({ preventScroll: true }); } catch (e) { void e; }
  };
  const onDocKeydown = (event: Event) => {
    if (_dialogs[_dialogs.length - 1] !== overlay) return;
    const e = event as KeyboardEvent;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cancel(); }
  };
  __doc.addEventListener?.('keydown', onDocKeydown, true);
  const close = (v: any, resolve: DialogResolve) => {
    if (settled) return;
    settled = true;
    __doc.removeEventListener?.('keydown', onDocKeydown, true);
    _dialogDisposers.delete(overlay);
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.pointerEvents = 'none';
    overlay.inert = true;
    overlay.classList.remove('th-dlg-show');
    overlay.classList.add('th-dlg-hide');
    restoreFocus();
    uiTimeout(() => { overlay.remove(); }, 240);
    resolve(v);
  };
  const cancel = () => {
    const value = Object.prototype.hasOwnProperty.call(overlay, '__cancelValue')
      ? (overlay as any).__cancelValue : null;
    close(value, (overlay as any).__resolve);
  };
  overlay.addEventListener('keydown', (event: Event) => {
    if (_dialogs[_dialogs.length - 1] !== overlay) return;
    const e = event as KeyboardEvent;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cancel(); return; }
    if (e.key !== 'Tab') return;
    const items = Array.from(overlay.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE)).filter(el => el.offsetParent !== null);
    e.stopPropagation();
    if (!items.length) { e.preventDefault(); dlg.tabIndex = -1; dlg.focus(); return; }
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (__doc.activeElement === first || !overlay.contains(__doc.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (__doc.activeElement === last || !overlay.contains(__doc.activeElement))) { e.preventDefault(); first.focus(); }
  });
  overlay.addEventListener('click', event => {
    if (_dialogs[_dialogs.length - 1] === overlay && event.target === overlay) cancel();
  });
  // onMount 负责绑按钮 + 决定 resolve 值；这里把 close 透传
  onMount(overlay, (v) => close(v, (overlay as any).__resolve));
  _dialogDisposers.set(overlay, () => {
    if (settled) return;
    settled = true;
    __doc.removeEventListener?.('keydown', onDocKeydown, true);
    overlay.remove();
    (overlay as any).__resolve((overlay as any).__cancelValue);
  });
  uiFrame(() => focusDialog(overlay));
  void dlg;
}

export type ConfirmOpts = {
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
};

/** 玻璃确认框。替换 window.confirm。 */
export function thConfirm(opts: ConfirmOpts = {}): Promise<boolean> {
  const { title = '确认', message = '', confirmText = '确定', cancelText = '取消', danger = false } = opts;
  return new Promise<boolean>(resolve => {
    const html =
      `<div class="th-dlg-head">${esc(title)}</div>` +
      (message ? `<div class="th-dlg-body">${esc(message)}</div>` : '') +
      `<div class="th-dlg-acts th-dlg-acts-2">` +
        `<button class="th-dlg-btn th-dlg-cancel" type="button">${esc(cancelText)}</button>` +
        `<button class="th-dlg-btn th-dlg-ok${danger ? ' th-dlg-danger' : ''}" type="button">${esc(confirmText)}</button>` +
      `</div>`;
    buildDialog(html, (overlay, close) => {
      (overlay as any).__resolve = resolve;
      (overlay as any).__cancelValue = false;
      overlay.querySelector('.th-dlg-ok')!.addEventListener('click', () => close(true));
      overlay.querySelector('.th-dlg-cancel')!.addEventListener('click', () => close(false));
    }, () => resolve(false));
  });
}

export type PromptOpts = {
  title?: string;
  message?: string;
  placeholder?: string;
  value?: string;
  confirmText?: string;
  cancelText?: string;
  multiline?: boolean;
  rows?: number;   // 多行时文本域行数（默认 4；编辑长文如世界书条目可调大）
};

/** 内嵌输入弹窗。替换 window.prompt。resolve(null) 表示取消。 */
export function thPrompt(opts: PromptOpts = {}): Promise<string | null> {
  const { title = '请输入', message = '', placeholder = '', value = '', confirmText = '确定', cancelText = '取消', multiline = false, rows } = opts;
  return new Promise<string | null>(resolve => {
    const field = multiline
      ? `<textarea class="th-dlg-input th-dlg-textarea" rows="${Math.max(2, rows || 4)}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
      : `<input class="th-dlg-input" type="text" placeholder="${esc(placeholder)}" value="${esc(value)}">`;
    const html =
      `<div class="th-dlg-head">${esc(title)}</div>` +
      (message ? `<div class="th-dlg-body">${esc(message)}</div>` : '') +
      `<div class="th-dlg-field">${field}</div>` +
      `<div class="th-dlg-acts th-dlg-acts-2">` +
        `<button class="th-dlg-btn th-dlg-cancel" type="button">${esc(cancelText)}</button>` +
        `<button class="th-dlg-btn th-dlg-ok" type="button">${esc(confirmText)}</button>` +
      `</div>`;
    buildDialog(html, (overlay, close) => {
      (overlay as any).__resolve = resolve;
      (overlay as any).__cancelValue = null;
      const input = overlay.querySelector<HTMLInputElement | HTMLTextAreaElement>('.th-dlg-input')!;
      uiTimeout(() => { if (_dialogs[_dialogs.length - 1] === overlay && overlay.isConnected) { input.focus(); input.select?.(); } }, 60);
      const submit = () => close(input.value);
      overlay.querySelector('.th-dlg-ok')!.addEventListener('click', submit);
      overlay.querySelector('.th-dlg-cancel')!.addEventListener('click', () => close(null));
      if (!multiline) {
        input.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); submit(); } });
      }
    }, () => resolve(null));
  });
}

/** 单按钮提示。替换 window.alert。 */
export function thAlert(opts: { title?: string; message?: string; okText?: string } = {}): Promise<void> {
  const { title = '提示', message = '', okText = '知道了' } = opts;
  return new Promise<void>(resolve => {
    const html =
      `<div class="th-dlg-head">${esc(title)}</div>` +
      (message ? `<div class="th-dlg-body">${esc(message)}</div>` : '') +
      `<div class="th-dlg-acts"><button class="th-dlg-btn th-dlg-ok" type="button">${esc(okText)}</button></div>`;
    buildDialog(html, (overlay, close) => {
      (overlay as any).__resolve = resolve;
      (overlay as any).__cancelValue = undefined;
      overlay.querySelector('.th-dlg-ok')!.addEventListener('click', () => close(undefined));
    }, () => resolve());
  });
}

// ---- 多选项弹窗（如：增量刷新 / 覆盖刷新 / 取消）-----------------------------
export type ChooseOption = { value: string; label: string; desc?: string; primary?: boolean; danger?: boolean };
export type ChooseOpts = { title?: string; message?: string; options: ChooseOption[]; cancelText?: string };
/** 玻璃多选项弹窗。点选项→resolve(value)，背景/ESC/取消→resolve(null)。 */
export function thChoose(opts: ChooseOpts): Promise<string | null> {
  const { title = '请选择', message = '', options, cancelText = '取消' } = opts;
  return new Promise<string | null>(resolve => {
    const btns = options.map((o, i) =>
      `<button class="th-dlg-choice${o.primary ? ' th-dlg-choice-primary' : ''}${o.danger ? ' th-dlg-choice-danger' : ''}" data-choice="${i}" type="button">` +
        `<span class="th-dlg-choice-label">${esc(o.label)}</span>` +
        (o.desc ? `<span class="th-dlg-choice-desc">${esc(o.desc)}</span>` : '') +
      `</button>`).join('');
    const html =
      `<div class="th-dlg-head">${esc(title)}</div>` +
      (message ? `<div class="th-dlg-body">${esc(message)}</div>` : '') +
      `<div class="th-dlg-choices">${btns}</div>` +
      `<div class="th-dlg-acts"><button class="th-dlg-btn th-dlg-cancel" type="button">${esc(cancelText)}</button></div>`;
    buildDialog(html, (overlay, close) => {
      (overlay as any).__resolve = resolve;
      (overlay as any).__cancelValue = null;
      overlay.querySelectorAll('.th-dlg-choice').forEach(b => b.addEventListener('click', () => {
        const idx = Number((b as HTMLElement).getAttribute('data-choice'));
        close(options[idx]?.value ?? null);
      }));
      overlay.querySelector('.th-dlg-cancel')!.addEventListener('click', () => close(null));
    }, () => resolve(null));
  });
}

// ---- 单页右侧滑出抽屉表单（替换多轮连环 thPrompt，告别弹窗套娃）-----------------
export type FormSheetField = {
  key: string;
  label: string;
  value?: string;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
};
export type FormSheetOpts = {
  title: string;
  subtitle?: string;
  fields: FormSheetField[];
  confirmText?: string;
  cancelText?: string;
};
/** 粉白玫瑰瓷单页抽屉表单。保存→resolve(Record<key, value>)，取消/ESC/遮罩→resolve(null)。 */
export function thFormSheet(opts: FormSheetOpts): Promise<Record<string, string> | null> {
  const { title, subtitle = '', fields, confirmText = '保存修改', cancelText = '取消' } = opts;
  return new Promise<Record<string, string> | null>(resolve => {
    const body = fields.map((f, idx) => {
      const val = f.value ?? '';
      const ctrl = f.multiline
        ? `<textarea class="th-dlg-input th-dlg-textarea th-sheet-in" data-sf-key="${esc(f.key)}" rows="${Math.max(3, f.rows || 4)}" placeholder="${esc(f.placeholder || '')}">${esc(val)}</textarea>`
        : `<input class="th-dlg-input th-sheet-in" data-sf-key="${esc(f.key)}" type="text" placeholder="${esc(f.placeholder || '')}" value="${esc(val)}"${idx === 0 ? ' autofocus' : ''}>`;
      return `<label class="th-sheet-field"><span class="th-sheet-label">${esc(f.label)}</span>${ctrl}</label>`;
    }).join('');
    const html =
      `<div class="th-sheet-head">` +
        `<div class="th-sheet-head-t"><strong>${esc(title)}</strong>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</div>` +
        `<button class="th-sheet-x th-dlg-cancel" type="button" aria-label="关闭">✕</button>` +
      `</div>` +
      `<div class="th-sheet-body">${body}</div>` +
      `<div class="th-sheet-foot th-dlg-acts th-dlg-acts-2">` +
        `<button class="th-dlg-btn th-dlg-cancel" type="button">${esc(cancelText)}</button>` +
        `<button class="th-dlg-btn th-dlg-ok" type="button">${esc(confirmText)}</button>` +
      `</div>`;
    buildDialog(html, (overlay, close) => {
      overlay.classList.add('th-sheet-overlay');
      overlay.querySelector('.th-dlg')?.classList.add('th-sheet-panel');
      (overlay as any).__resolve = resolve;
      (overlay as any).__cancelValue = null;
      const submit = () => {
        const out: Record<string, string> = {};
        overlay.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.th-sheet-in').forEach(inp => {
          const k = inp.getAttribute('data-sf-key');
          if (k) out[k] = inp.value;
        });
        close(out);
      };
      overlay.querySelector('.th-dlg-ok')!.addEventListener('click', submit);
      overlay.querySelectorAll('.th-dlg-cancel').forEach(btn => btn.addEventListener('click', () => close(null)));
      const firstInput = overlay.querySelector<HTMLInputElement | HTMLTextAreaElement>('.th-sheet-in');
      if (firstInput) {
        uiTimeout(() => { if (_dialogs[_dialogs.length - 1] === overlay && overlay.isConnected) firstInput.focus(); }, 60);
      }
      overlay.addEventListener('keydown', e => {
        const ke = e as KeyboardEvent;
        if ((ke.ctrlKey || ke.metaKey) && ke.key === 'Enter') { ke.preventDefault(); submit(); }
      });
    }, () => resolve(null));
  });
}

// ---- 绘本明信片排版封面（6 组冷调粉白/雾蓝/暖杏/青瓷纸面，零黑零紫，替代生硬无图占位） ----
export type EditorialCoverOpts = {
  title: string;
  desc?: string;
  stamp?: string;
  sub?: string;
  seed?: string;
  compact?: boolean;
};
function hashTone(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 6;
}
export function editorialCoverHtml(opts: EditorialCoverOpts): string {
  const tone = hashTone(opts.seed || opts.title || 'cover') + 1;
  const quoteSrc = (opts.desc || opts.title || '此间掠影').trim();
  const quote = quoteSrc.length > 34 ? quoteSrc.slice(0, 33) + '…' : quoteSrc;
  const stamp = (opts.stamp || '掠影').trim().slice(0, 8);
  const wmSource = (opts.stamp || opts.title || '记').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
  const watermark = wmSource ? wmSource.slice(0, 1) : '记';
  return `<div class="thw-ed-cover thw-ed-c${tone}${opts.compact ? ' is-compact' : ''}" data-mark="${esc(watermark)}">` +
    `<span class="thw-ed-stamp">${esc(stamp)}</span>` +
    `<span class="thw-ed-quote">${esc(quote)}</span>` +
    (opts.sub ? `<span class="thw-ed-sub">${esc(opts.sub)}</span>` : '') +
  `</div>`;
}

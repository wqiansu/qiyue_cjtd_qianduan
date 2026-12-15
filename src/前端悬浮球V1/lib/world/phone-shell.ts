// 世界套件 · 共享外壳（横版平板 / 电脑屏）
// 目标：点开「世界」后，桌面与每个 APP 都渲染在一台居中悬浮的横版平板里——
//   薄边框机身 + 顶部实时状态栏(墙上时钟 HH:MM + 信号格 + wifi + 电池) + 宽屏壁纸 + 居中内容列(stage) + 底部 Home 条。
//   各 APP 的布局直接放进中央 stage 内容列(显著加宽)，两侧留白展示壁纸渐变，无需逐 APP 返工。
// 用法：openModal2(title, phoneShellHtml({ rid, appClass }), { maxWidth, phone:true, revive });
//   - rid：内容列(stage)容器 id（各 APP 自己的 RID），APP 在此 id 下渲染/委托事件。
//   - appClass：附加在 .th-phone 上的 APP 主题类（如 'th-wx'），驱动各 APP 的 CSS 变量。
// 配套 startPhoneClock()/stopPhoneClock() 在开/关时起停墙上时钟。
import { esc, escAttr, qs2, qsa, safeCssUrl } from '../dom-utils';
import { iconHtml } from '../icons';
import { getWorldConfig } from './world-store';
import { readUnifiedWorldTime } from './world-clock';
import { IMAGE_MIME_ALLOWLIST, validateImageFile, validateImageDataUrl } from './data-safety';
import { bindScrollAnchors, type ScrollAnchorBinding } from './scroll-anchor';

/** PC 宽屏标准平板宽度（桌面与全部宽屏应用统一使用，避免切 App 时机身跳宽） */
export const WORLD_MODAL_WIDE = 'min(1120px,96vw)';
/** PC 紧凑工具窗宽度（通话、精简弹窗等） */
export const WORLD_MODAL_COMPACT = 'min(920px,94vw)';

let _capsuleBusyLabel: string | null = null;
export function setWorldCapsuleBusy(label: string | null): void {
  _capsuleBusyLabel = label ? String(label).trim() : null;
  try {
    const summary = _capsuleBusyLabel || readShellWorldSummary();
    qsa<HTMLElement>('[data-phone-capsule]').forEach(el => {
      el.classList.toggle('is-busy', !!_capsuleBusyLabel);
      const txt = el.querySelector<HTMLElement>('[data-phone-capsule-txt]');
      if (txt) txt.textContent = summary;
    });
  } catch { /* ignore */ }
}

function readShellWorldSummary(): string {
  try {
    const info = readUnifiedWorldTime();
    const parts = [info.date, info.time, info.location, info.weather].filter(Boolean);
    if (parts.length) return parts.join(' · ');
  } catch { /* ignore */ }
  return '此间天地 · 点击打开云海舆图';
}

export interface PhoneShellOpts {
  rid: string;            // 内容列(stage)容器 id
  appClass?: string;      // 附加在机身上的 APP 主题类
  noScreenScroll?: boolean; // 内容列是否不自管滚动（默认 stage flex 列，由内层滚）
}

// 当前墙上时间 HH:MM（状态栏时钟，跟现实时间走，纯装饰沉浸用）
function wallClock(): string {
  try {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch (e) { void e; return '12:00'; }
}

export interface PhoneQuickAppItem {
  id: string;
  name: string;
  icon: string;
  accent?: string;
  unread?: number;
  active?: boolean;
}

// 顶部互动状态栏（左：时钟 + 返回桌面 + 应用速切；中：非阻塞此间灵动胶囊；右：舆图 / 信号电池）。
function statusBarHtml(isDesktop: boolean): string {
  const summary = _capsuleBusyLabel || readShellWorldSummary();
  return `<div class="th-phone-statusbar th-phone-sb-v2">
    <span class="th-phone-sb-left">
      <span class="th-phone-sb-time" data-phone-clock>${wallClock()}</span>
      ${isDesktop ? '' : `<button class="th-phone-sb-pill th-phone-sb-back" data-phone-home type="button" title="返回世界桌面">‹ 桌面</button>
      <button class="th-phone-sb-pill th-phone-sb-qs" data-phone-qs type="button" title="快速切换其他世界应用" aria-expanded="false">切换 App ▾</button>`}
    </span>
    <button class="th-phone-capsule${_capsuleBusyLabel ? ' is-busy' : ''}" data-phone-capsule type="button" title="点击打开云海舆图">
      <span class="th-phone-capsule-dot" aria-hidden="true"></span>
      <span class="th-phone-capsule-txt" data-phone-capsule-txt>${esc(summary)}</span>
    </button>
    <span class="th-phone-sb-right">
      <button class="th-phone-sb-pill" data-phone-map type="button" title="打开云海舆图">舆图</button>
      <span class="th-phone-signal" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <span class="th-phone-wifi" aria-hidden="true"></span>
      <span class="th-phone-battery" aria-hidden="true"><span class="th-phone-battery-lv"></span></span>
    </span>
  </div>`;
}

// 完整机身 HTML。屏幕内容容器 #rid（stage 内容列）由各 APP 在其后 render()。
export function phoneShellHtml(opts: PhoneShellOpts): string {
  const cfg = getWorldConfig();
  const rawTheme = String(cfg.theme || 'candy').replace(/[^a-z0-9_-]/gi, '') || 'candy';
  const customWall = cfg.customWallpaper || '';
  const safeWall = /^(?:https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(customWall) ? safeCssUrl(customWall) : '';
  const isDesktop = opts.appClass === 'th-world-host';
  const cls = ['th-phone', 'th-phone-pad', `th-wtheme-${rawTheme}`, safeWall ? 'has-custom-wall' : '', opts.appClass || ''].filter(Boolean).join(' ');
  const wallStyle = safeWall ? ` style="--th-custom-wall:url('${escAttr(safeWall)}')"` : '';
  return `<div class="${cls}"${wallStyle}>
    <div class="th-phone-frame">
      ${statusBarHtml(isDesktop)}
      ${isDesktop ? '' : '<div class="th-phone-qs-pop" data-phone-qs-pop hidden></div>'}
      <div class="th-phone-screen">
        <div id="${opts.rid}" class="th-phone-stage"></div>
      </div>
      <button class="th-phone-exit" data-phone-exit type="button" title="退出世界" aria-label="退出世界">
        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
      </button>
      <button class="th-phone-home" data-phone-home type="button" title="返回桌面" aria-label="返回桌面"></button>
    </div>
  </div>`;
}

// Home 条「返回桌面」：各 app 共用底部 Home 条与顶栏「‹ 桌面」，点它回到世界桌面。
// world-app 在模块加载时注册，phone-shell 不反向依赖 world-app。
let _onHome: (() => void) | null = null;
export function setPhoneHomeHandler(fn: (() => void) | null): void { _onHome = fn; }
let _onExit: (() => void) | null = null;
export function setPhoneExitHandler(fn: (() => void) | null): void { _onExit = fn; }
let _onMap: (() => void) | null = null;
export function setPhoneMapHandler(fn: (() => void) | null): void { _onMap = fn; }
let _quickAppsProvider: (() => PhoneQuickAppItem[]) | null = null;
export function setPhoneQuickAppsProvider(fn: (() => PhoneQuickAppItem[]) | null): void { _quickAppsProvider = fn; }
let _onQuickOpen: ((id: string) => void) | null = null;
export function setPhoneQuickOpenHandler(fn: ((id: string) => void) | null): void { _onQuickOpen = fn; }

function renderQuickSwitcherHtml(): string {
  const items = (() => {
    try { return _quickAppsProvider ? _quickAppsProvider() : []; } catch { return []; }
  })();
  const tiles = items.map(it => {
    const u = it.unread && it.unread > 0 ? `<span class="th-pqs-badge">${it.unread > 99 ? '99+' : it.unread}</span>` : '';
    return `<button class="th-pqs-item${it.active ? ' is-active' : ''}" data-phone-qs-open="${escAttr(it.id)}" type="button" title="${escAttr(it.name)}">
      <span class="th-pqs-ico" style="${it.accent ? `background:${escAttr(it.accent)}` : ''}">${iconHtml(it.icon)}${u}</span>
      <span class="th-pqs-name">${esc(it.name)}</span>
    </button>`;
  }).join('');
  return `<div class="th-pqs-head">
    <span class="th-pqs-title">快捷切换应用</span>
    <button class="th-pqs-home" data-phone-home type="button">返回桌面</button>
  </div>
  <div class="th-pqs-grid">${tiles || '<span class="th-pqs-empty">暂无可切换应用</span>'}</div>`;
}

// ===== 世界外壳可拖动（把居中悬浮的平板拖到视口任意位置）=====
// 偏移是模块级、跨 app 重渲染持久（切 app 不跳位）；世界完全关闭时 resetPhoneDrag() 回居中。
let _phoneDX = 0, _phoneDY = 0;
let _dragCleanup: (() => void) | null = null;
let _dragRaf = 0;
let _scrollBinding: ScrollAnchorBinding | null = null;
let _phoneResizeCleanup: (() => void) | null = null;

function clampPhoneToViewport(host: Window, phone: HTMLElement, frame: HTMLElement): void {
  const viewport = host.visualViewport;
  const vw = viewport?.width || host.innerWidth || 1280;
  const vh = viewport?.height || host.innerHeight || 720;
  const fw = frame.offsetWidth || 900, fh = frame.offsetHeight || 640;
  const marginX = Math.max(120, fw / 2), marginY = Math.max(80, fh / 2);
  _phoneDX = Math.max(-(vw / 2 + fw / 2 - marginX), Math.min(vw / 2 + fw / 2 - marginX, _phoneDX));
  _phoneDY = Math.max(-(vh / 2 + fh / 2 - marginY), Math.min(vh / 2 + fh / 2 - marginY, _phoneDY));
  phone.style.transform = `translate(${_phoneDX}px,${_phoneDY}px)`;
}

export function stopPhoneDrag(): void {
  _dragCleanup?.();
  _dragCleanup = null;
  if (_dragRaf) {
    try { (window.parent || window).cancelAnimationFrame(_dragRaf); } catch (e) { void e; }
    _dragRaf = 0;
  }
  try { ((window.parent || window).document.body).classList.remove('th-dragging-active'); } catch { /* ignore */ }
}
export function resetPhoneDrag(): void {
  stopPhoneDrag();
  _phoneResizeCleanup?.();
  _phoneResizeCleanup = null;
  _scrollBinding?.stop();
  _scrollBinding = null;
  _phoneDX = 0; _phoneDY = 0;
}
// 拖拽手柄 = 机身边框/状态栏条/Home 条（.th-phone-frame 上、屏幕 .th-phone-screen 以外的区域），
// app 内容点击/滚动与右上角关闭钮不触发拖动。每次 openModal2(phone) 重渲染后调用一次即可。
export function applyPhoneDrag(): void {
  stopPhoneDrag();
  const phone = qs2<HTMLElement>('.th-phone');
  const frame = qs2<HTMLElement>('.th-phone-frame');
  if (!phone || !frame) return;
  phone.style.transform = `translate(${_phoneDX}px,${_phoneDY}px)`;
  if (frame.dataset.thDragBound === '1') {
    if (!_scrollBinding) {
      try { _scrollBinding = bindScrollAnchors(phone); } catch (e) { void e; }
    }
    return;
  }
  _scrollBinding?.stop();
  _scrollBinding = null;
  frame.dataset.thDragBound = '1';
  const host: Window = (() => { try { return window.parent || window; } catch (e) { void e; return window; } })();
  clampPhoneToViewport(host, phone, frame);
  _phoneResizeCleanup?.();
  const onViewportResize = () => {
    if (!phone.isConnected || !frame.isConnected) {
      _phoneResizeCleanup?.();
      _phoneResizeCleanup = null;
      return;
    }
    clampPhoneToViewport(host, phone, frame);
  };
  host.addEventListener('resize', onViewportResize);
  try { host.visualViewport?.addEventListener('resize', onViewportResize); } catch { /* ignore */ }
  _phoneResizeCleanup = () => {
    host.removeEventListener('resize', onViewportResize);
    try { host.visualViewport?.removeEventListener('resize', onViewportResize); } catch { /* ignore */ }
  };
  // The app modules rebuild their stage with innerHTML. Observe the common phone
  // root so all twenty apps retain the nearest record or relative position.
  try { _scrollBinding = bindScrollAnchors(phone); } catch (e) { void e; }
  // Home 条「返回桌面」与顶栏「切换 App」速切浮层：委托到 frame（不进入拖拽）。
  const closeQuickPop = () => {
    const pop = frame.querySelector<HTMLElement>('[data-phone-qs-pop]');
    const btn = frame.querySelector<HTMLElement>('[data-phone-qs]');
    if (pop) pop.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  };
  frame.addEventListener('click', (e: Event) => {
    const t = e.target as HTMLElement;
    const qsBtn = t.closest('[data-phone-qs]') as HTMLElement | null;
    if (qsBtn) {
      e.preventDefault();
      e.stopPropagation();
      const pop = frame.querySelector<HTMLElement>('[data-phone-qs-pop]');
      if (!pop) return;
      const willOpen = pop.hidden;
      if (willOpen) {
        pop.innerHTML = renderQuickSwitcherHtml();
        pop.hidden = false;
        qsBtn.setAttribute('aria-expanded', 'true');
      } else {
        closeQuickPop();
      }
      return;
    }
    const qsOpen = t.closest('[data-phone-qs-open]') as HTMLElement | null;
    if (qsOpen) {
      e.preventDefault();
      e.stopPropagation();
      const id = qsOpen.getAttribute('data-phone-qs-open') || '';
      closeQuickPop();
      if (id && _onQuickOpen) { try { _onQuickOpen(id); } catch (err) { void err; } }
      return;
    }
    if (!t.closest('[data-phone-qs-pop]')) {
      closeQuickPop();
    }
    if (t.closest('[data-phone-exit]')) {
      e.preventDefault();
      e.stopPropagation();
      if (_onExit) { try { _onExit(); } catch (err) { void err; } }
      return;
    }
    if (t.closest('[data-phone-home]')) {
      e.preventDefault();
      e.stopPropagation();
      if (_onHome) { try { _onHome(); } catch (err) { void err; } }
      return;
    }
    if (t.closest('[data-phone-map]') || t.closest('[data-phone-capsule]')) {
      e.preventDefault();
      e.stopPropagation();
      if (_onMap) { try { _onMap(); } catch (err) { void err; } }
      return;
    }
  });
  let activePointerId: number | null = null;
  frame.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return;
    const t = e.target as HTMLElement;
    if (t.closest('.th-phone-screen') || t.closest('.th-modal-close-2') || t.closest('[data-phone-home]') || t.closest('[data-phone-exit]') || t.closest('[data-phone-map]') || t.closest('[data-phone-capsule]') || t.closest('[data-phone-qs]') || t.closest('[data-phone-qs-pop]')) return;
    e.preventDefault();
    stopPhoneDrag();
    activePointerId = e.pointerId;
    const sx = e.clientX, sy = e.clientY, bx = _phoneDX, by = _phoneDY;
    frame.style.cursor = 'grabbing';
    try { host.document.body.classList.add('th-dragging-active'); } catch { /* ignore */ }
    let lastX = e.clientX, lastY = e.clientY;
    const apply = () => {
      _dragRaf = 0;
      if (!phone.isConnected) { stopPhoneDrag(); return; }
      _phoneDX = bx + (lastX - sx);
      _phoneDY = by + (lastY - sy);
      clampPhoneToViewport(host, phone, frame);
    };
    const mv = (ev: PointerEvent) => {
      if (activePointerId !== ev.pointerId) return;
      lastX = ev.clientX; lastY = ev.clientY;
      if (!_dragRaf) {
        try { _dragRaf = (host.requestAnimationFrame(apply) as unknown) as number; }
        catch (err) { void err; apply(); }
      }
    };
    const up = (event?: Event) => {
      const pointerId = event && 'pointerId' in event ? Number((event as PointerEvent).pointerId) : null;
      if (pointerId !== null && activePointerId !== pointerId) return;
      activePointerId = null;
      // Clear the owner before flushing so a detached phone cannot recurse through
      // stopPhoneDrag() while the final frame is applied.
      if (_dragCleanup === up) _dragCleanup = null;
      if (_dragRaf) {
        try { host.cancelAnimationFrame(_dragRaf); } catch (er) { void er; }
        _dragRaf = 0;
        if (phone.isConnected) apply();
      }
      host.removeEventListener('pointermove', mv);
      host.removeEventListener('pointerup', up);
      host.removeEventListener('pointercancel', up);
      host.removeEventListener('blur', up);
      try { if (e.pointerId !== undefined) frame.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      try { host.document.body.classList.remove('th-dragging-active'); } catch { /* ignore */ }
      try { frame.style.cursor = ''; } catch (er) { void er; }
    };
    _dragCleanup = up;
    host.addEventListener('pointermove', mv);
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    host.addEventListener('blur', up);
    try { frame.setPointerCapture?.(e.pointerId); } catch (err) { void err; }
  });
}

// ===== 墙上时钟定时器：开手机时 start、关手机时 stop（跨 APP 共用单例）=====
let _clockTimer: number | null = null;
function tickClock(): void {
  try {
    const label = wallClock();
    qsa<HTMLElement>('[data-phone-clock]').forEach(el => { el.textContent = label; });
  } catch (e) { void e; }
}
export function startPhoneClock(): void {
  tickClock();
  if (_clockTimer != null) return;
  try {
    _clockTimer = (setInterval(tickClock, 30000) as unknown) as number;
  } catch (e) { void e; }
}
export function stopPhoneClock(): void {
  if (_clockTimer != null) {
    try { clearInterval(_clockTimer as unknown as number); } catch (e) { void e; }
    _clockTimer = null;
  }
}

// ===== 统一图片上传（与状态栏头像/画廊同链路：点击→弹文件框→选图→FileReader 转 dataURL）=====
// 世界套件各 APP（微信头像/图片/表情包、微博头像/背景/配图）共用。返回 dataURL；取消或失败返回 null。
// 在 parent.document 上临时建 <input type=file>（iframe 的 file input 在部分宿主下点不开），用完即弃。
function getDocW(): Document {
  try { return (window.parent || window).document; } catch (e) { void e; return document; }
}
export function pickImageFile(opts?: { maxBytes?: number }): Promise<string | null> {
  const maxBytes = opts?.maxBytes ?? 5 * 1024 * 1024; // 建议 5MB；超限只警告并允许继续保存
  return new Promise(resolve => {
    let settled = false;
    let hostWin: Window = window;
    let inputEl: HTMLInputElement | null = null;
    let onFocus: (() => void) | null = null;
    const cleanup = () => {
      if (onFocus) { try { hostWin.removeEventListener('focus', onFocus); } catch (e) { void e; } onFocus = null; }
      if (inputEl) { try { inputEl.remove(); } catch (e) { void e; } inputEl = null; }
    };
    const done = (v: string | null) => {
      if (!settled) { settled = true; cleanup(); resolve(v); }
    };
    try {
      const doc = getDocW();
      hostWin = doc.defaultView || window;
      const input = doc.createElement('input');
      inputEl = input;
      input.type = 'file';
      input.accept = IMAGE_MIME_ALLOWLIST.join(',');
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.addEventListener('change', () => {
        const f = input.files && input.files[0];
        if (!f) { done(null); return; }
        const check = validateImageFile(f, maxBytes);
        if (!check.accepted) {
          try { (window as any).toastr?.error?.(check.message || '图片格式不受支持'); } catch (e) { void e; }
          done(null); return;
        }
        if (check.warning) {
          try { (window as any).toastr?.warning?.(check.message || '图片较大，仍将继续保存'); } catch (e) { void e; }
        }
        const r = new FileReader();
        r.onload = () => {
          const value = typeof r.result === 'string' ? r.result : '';
          done(value && validateImageDataUrl(value) ? value : null);
        };
        r.onerror = () => done(null);
        r.readAsDataURL(f);
      }, { once: true });
      input.addEventListener('cancel', () => done(null), { once: true });
      // 取消文件框时 change 不触发——在父窗口 hostWin 上用 focus 兜底，宽限后若未选则视为取消。
      onFocus = () => {
        hostWin.setTimeout(() => { if (!settled && (!input.files || !input.files.length)) done(null); }, 400);
        if (onFocus) { try { hostWin.removeEventListener('focus', onFocus); } catch (e) { void e; } onFocus = null; }
      };
      hostWin.addEventListener('focus', onFocus);
      doc.body.appendChild(input);
      input.click();
    } catch (e) { void e; done(null); }
  });
}


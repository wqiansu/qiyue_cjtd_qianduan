// ============================================================================
// modal-resize.ts — 一级 / 二级弹窗统一 8 方向自由拖拽缩放、标题栏拖动、视口重夹取与最大化/复位
// ============================================================================
import { __body, __doc, __sigOpt, __win, clamp, qs, qs2 } from './dom-utils';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
const ALL_DIRS: readonly ResizeDir[] = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];

const MIN_W = 360;
const MIN_H = 240;

let _activeDragCleanup: (() => void) | null = null;
let _viewportBound = false;

function getViewportSize(): { vw: number; vh: number } {
  const vv = __win.visualViewport;
  return {
    vw: Math.round(vv?.width || __win.innerWidth || 1280),
    vh: Math.round(vv?.height || __win.innerHeight || 800),
  };
}

export function resetModalGeometry(modal: HTMLElement | null): void {
  if (!modal) return;
  modal.classList.remove('th-modal-max', 'th-modal-custom-pos', 'th-modal-resizing');
  modal.style.position = '';
  modal.style.left = '';
  modal.style.top = '';
  modal.style.margin = '';
  modal.style.width = '';
  modal.style.height = '';
  modal.style.maxHeight = '';
  if (modal.dataset.thPrevMaxW !== undefined) {
    modal.style.maxWidth = modal.dataset.thPrevMaxW;
    delete modal.dataset.thPrevMaxW;
  }
  const maxBtn = modal.querySelector<HTMLElement>('.th-modal-max-btn');
  if (maxBtn) {
    maxBtn.classList.remove('active');
    maxBtn.setAttribute('aria-pressed', 'false');
  }
}

export function clampModalToViewport(modal: HTMLElement | null): void {
  if (!modal || modal.classList.contains('th-phone-host')) return;
  if (!modal.classList.contains('th-modal-custom-pos')) return;
  const { vw, vh } = getViewportSize();
  const minW = Math.min(MIN_W, Math.max(240, vw - 16));
  const minH = Math.min(MIN_H, Math.max(180, vh - 16));
  const maxW = Math.max(minW, vw - 16);
  const maxH = Math.max(minH, vh - 16);
  const rect = modal.getBoundingClientRect();
  const curW = parseFloat(modal.style.width) || rect.width || minW;
  const curH = parseFloat(modal.style.height) || rect.height || minH;
  const width = clamp(Math.round(curW), minW, maxW);
  const height = clamp(Math.round(curH), minH, maxH);
  const curL = parseFloat(modal.style.left);
  const curT = parseFloat(modal.style.top);
  const left = clamp(Math.round(Number.isFinite(curL) ? curL : rect.left), 8, Math.max(8, vw - width - 8));
  const top = clamp(Math.round(Number.isFinite(curT) ? curT : rect.top), 8, Math.max(8, vh - height - 8));
  modal.style.left = `${left}px`;
  modal.style.top = `${top}px`;
  modal.style.width = `${width}px`;
  modal.style.maxWidth = `${width}px`;
  modal.style.height = `${height}px`;
  modal.style.maxHeight = `${height}px`;
}

function pinToFixedBox(modal: HTMLElement): { left: number; top: number; width: number; height: number } {
  const rect = modal.getBoundingClientRect();
  if (!modal.classList.contains('th-modal-custom-pos')) {
    if (modal.style.maxWidth && modal.dataset.thPrevMaxW === undefined) {
      modal.dataset.thPrevMaxW = modal.style.maxWidth;
    }
    modal.classList.add('th-modal-custom-pos');
    modal.style.position = 'fixed';
    modal.style.margin = '0';
    modal.style.left = `${Math.round(rect.left)}px`;
    modal.style.top = `${Math.round(rect.top)}px`;
    modal.style.width = `${Math.round(rect.width)}px`;
    modal.style.maxWidth = `${Math.round(rect.width)}px`;
    modal.style.height = `${Math.round(rect.height)}px`;
    modal.style.maxHeight = `${Math.round(rect.height)}px`;
  }
  return {
    left: parseFloat(modal.style.left) || rect.left,
    top: parseFloat(modal.style.top) || rect.top,
    width: parseFloat(modal.style.width) || rect.width,
    height: parseFloat(modal.style.height) || rect.height,
  };
}

export function applyZoomToModals(): void {
  const modals = [
    qs<HTMLElement>('.th-modal-overlay .th-modal'),
    qs2<HTMLElement>('.th-modal-2'),
  ];
  for (const modal of modals) {
    if (!modal) continue;
    if (modal.classList.contains('th-phone-host')) {
      resetModalGeometry(modal);
      continue;
    }
    if (modal.classList.contains('th-modal-max')) {
      if (modal.style.maxWidth && modal.style.maxWidth !== '96vw' && modal.dataset.thPrevMaxW === undefined) {
        modal.dataset.thPrevMaxW = modal.style.maxWidth;
      }
      modal.style.maxWidth = '96vw';
      modal.style.maxHeight = '94dvh';
    } else if (modal.classList.contains('th-modal-custom-pos') && modal.style.width) {
      clampModalToViewport(modal);
    }
  }
}

export function disposeModalResize(): void {
  _activeDragCleanup?.();
  _activeDragCleanup = null;
  try { __body.classList.remove('th-dragging-active'); } catch { /* ignore */ }
}

function ensureViewportReclamp(): void {
  if (_viewportBound) return;
  _viewportBound = true;
  const onViewportChange = () => {
    clampModalToViewport(qs<HTMLElement>('.th-modal-overlay .th-modal'));
    clampModalToViewport(qs2<HTMLElement>('.th-modal-2'));
  };
  const sig = __sigOpt();
  __win.addEventListener('resize', onViewportChange, sig);
  try { __win.visualViewport?.addEventListener('resize', onViewportChange, sig); } catch { /* ignore */ }
}

function enhanceOneModal(modal: HTMLElement | null, closeBtnSel: string): void {
  if (!modal || modal.dataset.thResizeBound === '1') return;
  modal.dataset.thResizeBound = '1';

  const header = modal.querySelector<HTMLElement>('.th-modal-header');
  const closeBtn = modal.querySelector<HTMLElement>(closeBtnSel);
  if (header && !header.querySelector('.th-modal-win-ctrls')) {
    const grp = __doc.createElement('div');
    grp.className = 'th-modal-win-ctrls';
    grp.innerHTML =
      '<button type="button" class="th-modal-win-btn th-modal-reset-btn" aria-label="恢复默认窗口尺寸" title="恢复默认窗口尺寸">↺</button>' +
      '<button type="button" class="th-modal-win-btn th-modal-max-btn" aria-label="最大化或还原窗口" aria-pressed="false" title="最大化 / 还原窗口">⛶</button>';

    if (closeBtn && closeBtn.parentElement === header) {
      header.insertBefore(grp, closeBtn);
    } else {
      header.appendChild(grp);
    }

    grp.querySelector('.th-modal-reset-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      resetModalGeometry(modal);
    });

    grp.querySelector('.th-modal-max-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      if (modal.classList.contains('th-phone-host')) return;
      const isMax = modal.classList.contains('th-modal-max');
      if (isMax) {
        resetModalGeometry(modal);
      } else {
        resetModalGeometry(modal);
        modal.classList.add('th-modal-max');
        const btn = grp.querySelector<HTMLElement>('.th-modal-max-btn');
        if (btn) {
          btn.classList.add('active');
          btn.setAttribute('aria-pressed', 'true');
        }
        applyZoomToModals();
      }
    });

    // 标题栏空白处拖拽移动窗口（支持 Pointer Capture、blur 释放与 iframe 指针屏蔽）
    header.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0 || modal.classList.contains('th-phone-host') || modal.classList.contains('th-modal-max')) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest('button, input, select, textarea, a, .th-modal-win-ctrls')) return;
      ev.preventDefault();
      _activeDragCleanup?.();
      const pointerId = ev.pointerId;
      try { header.setPointerCapture(pointerId); } catch { /* ignore */ }
      const box = pinToFixedBox(modal);
      const startX = ev.clientX;
      const startY = ev.clientY;
      modal.classList.add('th-modal-resizing');
      try { __body.classList.add('th-dragging-active'); } catch { /* ignore */ }

      const onMove = (m: PointerEvent) => {
        if (m.pointerId !== pointerId) return;
        const { vw, vh } = getViewportSize();
        const left = clamp(Math.round(box.left + (m.clientX - startX)), 8 - box.width + 80, vw - 80);
        const top = clamp(Math.round(box.top + (m.clientY - startY)), 8, Math.max(8, vh - 48));
        modal.style.left = `${left}px`;
        modal.style.top = `${top}px`;
      };
      const finish = (e?: Event) => {
        if (e && 'pointerId' in e && (e as PointerEvent).pointerId !== pointerId) return;
        cleanup();
      };
      const cleanup = () => {
        modal.classList.remove('th-modal-resizing');
        try { __body.classList.remove('th-dragging-active'); } catch { /* ignore */ }
        try { header.releasePointerCapture(pointerId); } catch { /* ignore */ }
        __win.removeEventListener('pointermove', onMove);
        __win.removeEventListener('pointerup', finish);
        __win.removeEventListener('pointercancel', finish);
        __win.removeEventListener('blur', cleanup);
        header.removeEventListener('lostpointercapture', cleanup);
        if (_activeDragCleanup === cleanup) _activeDragCleanup = null;
      };
      _activeDragCleanup = cleanup;
      const sig = __sigOpt();
      __win.addEventListener('pointermove', onMove, sig);
      __win.addEventListener('pointerup', finish, sig);
      __win.addEventListener('pointercancel', finish, sig);
      __win.addEventListener('blur', cleanup, sig);
      header.addEventListener('lostpointercapture', cleanup, sig);
    });
  }

  // 8 方向边缘 + 四角自由拖拽缩放手柄（双击任一手柄复位默认大小）
  for (const dir of ALL_DIRS) {
    if (modal.querySelector(`.th-modal-rz.${dir}`)) continue;
    const handle = __doc.createElement('span');
    handle.className = `th-modal-rz ${dir}`;
    handle.setAttribute('aria-hidden', 'true');
    handle.title = '拖动缩放弹窗大小（双击复原）';
    modal.appendChild(handle);

    handle.addEventListener('dblclick', e => {
      e.stopPropagation();
      resetModalGeometry(modal);
    });

    handle.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0 || modal.classList.contains('th-phone-host')) return;
      ev.preventDefault();
      ev.stopPropagation();
      _activeDragCleanup?.();
      if (modal.classList.contains('th-modal-max')) {
        modal.classList.remove('th-modal-max');
        const maxBtn = modal.querySelector<HTMLElement>('.th-modal-max-btn');
        if (maxBtn) {
          maxBtn.classList.remove('active');
          maxBtn.setAttribute('aria-pressed', 'false');
        }
      }
      const pointerId = ev.pointerId;
      try { handle.setPointerCapture(pointerId); } catch { /* ignore */ }
      const box = pinToFixedBox(modal);
      const startX = ev.clientX;
      const startY = ev.clientY;
      const hasE = dir.includes('e');
      const hasW = dir.includes('w');
      const hasS = dir.includes('s');
      const hasN = dir.includes('n');
      modal.classList.add('th-modal-resizing');
      try { __body.classList.add('th-dragging-active'); } catch { /* ignore */ }

      const onMove = (m: PointerEvent) => {
        if (m.pointerId !== pointerId) return;
        const { vw, vh } = getViewportSize();
        const minW = Math.min(MIN_W, Math.max(240, vw - 16));
        const minH = Math.min(MIN_H, Math.max(180, vh - 16));
        const dx = m.clientX - startX;
        const dy = m.clientY - startY;

        let left = box.left;
        let top = box.top;
        let width = box.width;
        let height = box.height;

        if (hasE) {
          width = clamp(Math.round(box.width + dx), minW, Math.max(minW, vw - left - 8));
        } else if (hasW) {
          const right = box.left + box.width;
          const nextW = clamp(Math.round(box.width - dx), minW, Math.max(minW, right - 8));
          left = right - nextW;
          width = nextW;
        }

        if (hasS) {
          height = clamp(Math.round(box.height + dy), minH, Math.max(minH, vh - top - 8));
        } else if (hasN) {
          const bottom = box.top + box.height;
          const nextH = clamp(Math.round(box.height - dy), minH, Math.max(minH, bottom - 8));
          top = bottom - nextH;
          height = nextH;
        }

        modal.style.left = `${Math.round(left)}px`;
        modal.style.top = `${Math.round(top)}px`;
        modal.style.width = `${width}px`;
        modal.style.maxWidth = `${width}px`;
        modal.style.height = `${height}px`;
        modal.style.maxHeight = `${height}px`;
      };

      const finish = (e?: Event) => {
        if (e && 'pointerId' in e && (e as PointerEvent).pointerId !== pointerId) return;
        cleanup();
      };
      const cleanup = () => {
        modal.classList.remove('th-modal-resizing');
        try { __body.classList.remove('th-dragging-active'); } catch { /* ignore */ }
        try { handle.releasePointerCapture(pointerId); } catch { /* ignore */ }
        __win.removeEventListener('pointermove', onMove);
        __win.removeEventListener('pointerup', finish);
        __win.removeEventListener('pointercancel', finish);
        __win.removeEventListener('blur', cleanup);
        handle.removeEventListener('lostpointercapture', cleanup);
        if (_activeDragCleanup === cleanup) _activeDragCleanup = null;
      };
      _activeDragCleanup = cleanup;
      const sig = __sigOpt();
      __win.addEventListener('pointermove', onMove, sig);
      __win.addEventListener('pointerup', finish, sig);
      __win.addEventListener('pointercancel', finish, sig);
      __win.addEventListener('blur', cleanup, sig);
      handle.addEventListener('lostpointercapture', cleanup, sig);
    });
  }
}

export function initModalResizeControls(): void {
  ensureViewportReclamp();
  enhanceOneModal(qs<HTMLElement>('.th-modal-overlay .th-modal'), '.th-modal-close');
  enhanceOneModal(qs2<HTMLElement>('.th-modal-2'), '.th-modal-close-2');
  applyZoomToModals();
}

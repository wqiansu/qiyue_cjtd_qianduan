// ============================================================================
// modal-resize.ts — 一级 / 二级弹窗统一放大缩小（缩放比例 + 全屏最大化 + 右下角拖拽改尺寸）
// ============================================================================
import { __doc, __win, clamp, qs, qs2 } from './dom-utils';

const LS_MODAL_ZOOM = '_th_modal_zoom_v1';
const MIN_ZOOM = 75;
const MAX_ZOOM = 135;
const ZOOM_STEP = 10;

let _zoomPct = 100;

function loadZoomPct(): number {
  try {
    const n = Number(localStorage.getItem(LS_MODAL_ZOOM));
    if (Number.isFinite(n) && n >= MIN_ZOOM && n <= MAX_ZOOM) return Math.round(n);
  } catch { /* ignore */ }
  return 100;
}

function saveZoomPct(pct: number): void {
  _zoomPct = clamp(Math.round(pct), MIN_ZOOM, MAX_ZOOM);
  try { localStorage.setItem(LS_MODAL_ZOOM, String(_zoomPct)); } catch { /* ignore */ }
  applyZoomToModals();
}

export function applyZoomToModals(): void {
  const factor = _zoomPct === 100 ? '' : String(_zoomPct / 100);
  const targets: Array<{ modal: HTMLElement | null; body: HTMLElement | null }> = [
    { modal: qs<HTMLElement>('.th-modal-overlay .th-modal'), body: qs<HTMLElement>('.th-modal-overlay .th-modal-body') },
    { modal: qs2<HTMLElement>('.th-modal-2'), body: qs2<HTMLElement>('.th-modal-body-2') },
  ];
  for (const { modal, body } of targets) {
    if (!modal || !body) continue;
    const skip = modal.classList.contains('th-phone-host');
    (body.style as any).zoom = skip ? '' : factor;
    if (modal.classList.contains('th-modal-max') && !skip) {
      if (modal.style.maxWidth && modal.style.maxWidth !== '96vw') modal.dataset.thPrevMaxW = modal.style.maxWidth;
      modal.style.maxWidth = '96vw';
    }
    const lbl = modal.querySelector<HTMLElement>('.th-modal-zoom-val');
    if (lbl) lbl.textContent = `${_zoomPct}%`;
  }
}

function enhanceOneModal(modal: HTMLElement | null, closeBtnSel: string): void {
  if (!modal || modal.dataset.thResizeBound === '1') return;
  modal.dataset.thResizeBound = '1';

  const header = modal.querySelector<HTMLElement>('.th-modal-header');
  const closeBtn = modal.querySelector<HTMLElement>(closeBtnSel);

  if (header && closeBtn && !header.querySelector('.th-modal-win-ctrls')) {
    const ctrls = __doc.createElement('div');
    ctrls.className = 'th-modal-win-ctrls';
    ctrls.innerHTML =
      '<button type="button" class="th-modal-win-btn th-modal-zoom-out" title="缩小弹窗内容">−</button>'
      + `<button type="button" class="th-modal-win-btn th-modal-zoom-val" title="点击复位 100% 与默认大小">${_zoomPct}%</button>`
      + '<button type="button" class="th-modal-win-btn th-modal-zoom-in" title="放大弹窗内容">+</button>'
      + '<button type="button" class="th-modal-win-btn th-modal-max-btn" title="最大化 / 还原弹窗">⛶</button>';
    header.insertBefore(ctrls, closeBtn);

    ctrls.querySelector('.th-modal-zoom-out')?.addEventListener('click', e => {
      e.stopPropagation();
      saveZoomPct(_zoomPct - ZOOM_STEP);
    });
    ctrls.querySelector('.th-modal-zoom-in')?.addEventListener('click', e => {
      e.stopPropagation();
      saveZoomPct(_zoomPct + ZOOM_STEP);
    });
    ctrls.querySelector('.th-modal-zoom-val')?.addEventListener('click', e => {
      e.stopPropagation();
      saveZoomPct(100);
      modal.classList.remove('th-modal-max');
      modal.style.width = '';
      modal.style.height = '';
      modal.style.maxHeight = '';
      if (modal.dataset.thPrevMaxW !== undefined) {
        modal.style.maxWidth = modal.dataset.thPrevMaxW;
        delete modal.dataset.thPrevMaxW;
      }
      ctrls.querySelector<HTMLElement>('.th-modal-max-btn')?.classList.remove('active');
    });
    ctrls.querySelector('.th-modal-max-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      const on = modal.classList.toggle('th-modal-max');
      if (on) {
        if (modal.style.maxWidth && modal.style.maxWidth !== '96vw') modal.dataset.thPrevMaxW = modal.style.maxWidth;
        modal.style.width = '';
        modal.style.height = '';
        modal.style.maxWidth = '96vw';
        modal.style.maxHeight = '94vh';
      } else {
        modal.style.width = '';
        modal.style.height = '';
        modal.style.maxHeight = '';
        modal.style.maxWidth = modal.dataset.thPrevMaxW || '';
        delete modal.dataset.thPrevMaxW;
      }
      const btn = ctrls.querySelector<HTMLElement>('.th-modal-max-btn');
      if (btn) btn.classList.toggle('active', on);
    });
  }

  // 右下角自由拖拽调整宽高（双击复位）
  if (!modal.querySelector('.th-modal-rz-se')) {
    const handle = __doc.createElement('span');
    handle.className = 'th-modal-rz-se';
    handle.title = '拖动调整弹窗大小（双击复原）';
    modal.appendChild(handle);

    handle.addEventListener('dblclick', e => {
      e.stopPropagation();
      modal.classList.remove('th-modal-max');
      modal.style.width = '';
      modal.style.height = '';
      modal.style.maxWidth = '';
    });

    handle.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0 || modal.classList.contains('th-phone-host')) return;
      ev.preventDefault();
      ev.stopPropagation();
      modal.classList.remove('th-modal-max');
      const rect = modal.getBoundingClientRect();
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startW = rect.width;
      const startH = rect.height;
      modal.classList.add('th-modal-resizing');

      const onMove = (m: PointerEvent) => {
        const vw = __win.innerWidth || 1280;
        const vh = __win.innerHeight || 800;
        // 居中弹窗双边对称变化，乘 2 让手柄紧跟鼠标
        const nextW = clamp(Math.round(startW + (m.clientX - startX) * 2), 380, Math.max(420, vw - 24));
        const nextH = clamp(Math.round(startH + (m.clientY - startY) * 2), 260, Math.max(300, vh - 24));
        modal.style.width = `${nextW}px`;
        modal.style.maxWidth = `${nextW}px`;
        modal.style.height = `${nextH}px`;
        modal.style.maxHeight = `${nextH}px`;
      };
      const onUp = () => {
        modal.classList.remove('th-modal-resizing');
        __win.removeEventListener('pointermove', onMove);
        __win.removeEventListener('pointerup', onUp);
        __win.removeEventListener('pointercancel', onUp);
      };
      __win.addEventListener('pointermove', onMove);
      __win.addEventListener('pointerup', onUp);
      __win.addEventListener('pointercancel', onUp);
    });
  }
}

export function initModalResizeControls(): void {
  _zoomPct = loadZoomPct();
  enhanceOneModal(qs<HTMLElement>('.th-modal-overlay .th-modal'), '.th-modal-close');
  enhanceOneModal(qs2<HTMLElement>('.th-modal-2'), '.th-modal-close-2');
  applyZoomToModals();
}

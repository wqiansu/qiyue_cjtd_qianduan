// ============================================================================
// modal-resize.ts — 一级 / 二级弹窗统一 8 方向自由拖拽缩放、标题栏拖动与最大化/复位
// ============================================================================
import { __doc, __win, clamp, qs, qs2 } from './dom-utils';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
const ALL_DIRS: readonly ResizeDir[] = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];

const MIN_W = 360;
const MIN_H = 240;

function resetModalGeometry(modal: HTMLElement): void {
  modal.classList.remove('th-modal-max', 'th-modal-custom-pos');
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
  modal.querySelector<HTMLElement>('.th-modal-max-btn')?.classList.remove('active');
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
  // 兼容旧导出签名：打开新弹窗时同步最大化状态并确保窗口不越界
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
      modal.style.maxHeight = '94vh';
    } else if (modal.classList.contains('th-modal-custom-pos') && modal.style.width) {
      modal.style.maxWidth = modal.style.width;
    }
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
      '<button type="button" class="th-modal-win-btn th-modal-reset-btn" title="恢复默认大小与居中位置">↺</button>'
      + '<button type="button" class="th-modal-win-btn th-modal-max-btn" title="最大化 / 还原弹窗">⛶</button>';
    header.insertBefore(ctrls, closeBtn);

    ctrls.querySelector('.th-modal-reset-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      resetModalGeometry(modal);
    });

    ctrls.querySelector('.th-modal-max-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      const on = modal.classList.toggle('th-modal-max');
      if (on) {
        if (modal.style.maxWidth && modal.style.maxWidth !== '96vw' && modal.dataset.thPrevMaxW === undefined) {
          modal.dataset.thPrevMaxW = modal.style.maxWidth;
        }
        modal.classList.remove('th-modal-custom-pos');
        modal.style.position = '';
        modal.style.left = '';
        modal.style.top = '';
        modal.style.margin = '';
        modal.style.width = '96vw';
        modal.style.maxWidth = '96vw';
        modal.style.height = '94vh';
        modal.style.maxHeight = '94vh';
      } else {
        resetModalGeometry(modal);
      }
      ctrls.querySelector<HTMLElement>('.th-modal-max-btn')?.classList.toggle('active', on);
    });

    // 标题栏自由拖动移动弹窗位置（避开按钮区）
    header.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0 || modal.classList.contains('th-phone-host') || modal.classList.contains('th-modal-max')) return;
      const t = ev.target as HTMLElement | null;
      if (t?.closest('button, input, select, a, .th-modal-win-ctrls')) return;
      ev.preventDefault();
      const box = pinToFixedBox(modal);
      const startX = ev.clientX;
      const startY = ev.clientY;
      modal.classList.add('th-modal-resizing');

      const onMove = (m: PointerEvent) => {
        const vw = __win.innerWidth || 1280;
        const vh = __win.innerHeight || 800;
        const left = clamp(Math.round(box.left + (m.clientX - startX)), 8 - Math.round(box.width * 0.5), vw - 80);
        const top = clamp(Math.round(box.top + (m.clientY - startY)), 8, vh - 48);
        modal.style.left = `${left}px`;
        modal.style.top = `${top}px`;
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

  // 8 方向边缘 + 四角自由拖拽缩放手柄（双击任一手柄复位默认大小）
  for (const dir of ALL_DIRS) {
    if (modal.querySelector(`.th-modal-rz.${dir}`)) continue;
    const handle = __doc.createElement('span');
    handle.className = `th-modal-rz ${dir}`;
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
      if (modal.classList.contains('th-modal-max')) {
        modal.classList.remove('th-modal-max');
        modal.querySelector<HTMLElement>('.th-modal-max-btn')?.classList.remove('active');
      }
      const box = pinToFixedBox(modal);
      const startX = ev.clientX;
      const startY = ev.clientY;
      const hasE = dir.includes('e');
      const hasW = dir.includes('w');
      const hasS = dir.includes('s');
      const hasN = dir.includes('n');
      modal.classList.add('th-modal-resizing');

      const onMove = (m: PointerEvent) => {
        const vw = __win.innerWidth || 1280;
        const vh = __win.innerHeight || 800;
        const dx = m.clientX - startX;
        const dy = m.clientY - startY;

        let left = box.left;
        let top = box.top;
        let width = box.width;
        let height = box.height;

        if (hasE) {
          width = clamp(Math.round(box.width + dx), MIN_W, Math.max(MIN_W, vw - left - 8));
        } else if (hasW) {
          const right = box.left + box.width;
          const nextW = clamp(Math.round(box.width - dx), MIN_W, Math.max(MIN_W, right - 8));
          left = right - nextW;
          width = nextW;
        }

        if (hasS) {
          height = clamp(Math.round(box.height + dy), MIN_H, Math.max(MIN_H, vh - top - 8));
        } else if (hasN) {
          const bottom = box.top + box.height;
          const nextH = clamp(Math.round(box.height - dy), MIN_H, Math.max(MIN_H, bottom - 8));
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
  enhanceOneModal(qs<HTMLElement>('.th-modal-overlay .th-modal'), '.th-modal-close');
  enhanceOneModal(qs2<HTMLElement>('.th-modal-2'), '.th-modal-close-2');
  applyZoomToModals();
}

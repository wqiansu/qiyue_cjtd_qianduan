/**
 * 大同层 · 通用模态框自由拖拽移动 + 四角/四边缩放 + 最大化复位 Composable
 */

import { computed, onBeforeUnmount, ref, type CSSProperties, type Ref } from 'vue';

export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

function getHostWindow(): Window {
  try {
    return window.parent && window.parent !== window ? window.parent : window;
  } catch {
    return window;
  }
}

export function useModalWindow(dialogRef: Ref<HTMLElement | null>, opts?: { minW?: number; minH?: number }) {
  const minW = opts?.minW ?? 420;
  const minH = opts?.minH ?? 320;
  const hostWin = getHostWindow();

  const customRect = ref<{ left: number; top: number; width: number; height: number } | null>(null);
  const maximized = ref(false);
  let activeCleanup: (() => void) | null = null;

  const dialogStyle = computed<CSSProperties>(() => {
    if (maximized.value) {
      return {
        position: 'fixed',
        left: '16px',
        top: '16px',
        width: 'calc(100vw - 32px)',
        height: 'calc(100dvh - 32px)',
        maxWidth: 'none',
        maxHeight: 'none',
        margin: '0',
      };
    }
    if (!customRect.value) return {};
    return {
      position: 'fixed',
      left: `${customRect.value.left}px`,
      top: `${customRect.value.top}px`,
      width: `${customRect.value.width}px`,
      height: `${customRect.value.height}px`,
      maxWidth: 'none',
      maxHeight: 'none',
      margin: '0',
    };
  });

  function stopInteraction() {
    activeCleanup?.();
    activeCleanup = null;
  }

  function snapshotRect() {
    const el = dialogRef.value;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      left: Math.round(r.left),
      top: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
  }

  function startDrag(e: PointerEvent) {
    if (e.button !== 0 || maximized.value) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a, label')) return;
    const start = snapshotRect();
    if (!start) return;
    e.preventDefault();
    stopInteraction();

    const sx = e.clientX;
    const sy = e.clientY;
    const onMove = (ev: PointerEvent) => {
      const vw = hostWin.innerWidth || 1280;
      const vh = hostWin.innerHeight || 800;
      const left = Math.max(8, Math.min(vw - start.width - 8, start.left + (ev.clientX - sx)));
      const top = Math.max(8, Math.min(vh - 54, start.top + (ev.clientY - sy)));
      customRect.value = { left: Math.round(left), top: Math.round(top), width: start.width, height: start.height };
    };
    const onUp = () => stopInteraction();

    hostWin.addEventListener('pointermove', onMove);
    hostWin.addEventListener('pointerup', onUp);
    hostWin.addEventListener('pointercancel', onUp);
    activeCleanup = () => {
      hostWin.removeEventListener('pointermove', onMove);
      hostWin.removeEventListener('pointerup', onUp);
      hostWin.removeEventListener('pointercancel', onUp);
    };
  }

  function startResize(edge: ResizeEdge, e: PointerEvent) {
    if (e.button !== 0) return;
    maximized.value = false;
    const start = snapshotRect();
    if (!start) return;
    e.preventDefault();
    e.stopPropagation();
    stopInteraction();

    const sx = e.clientX;
    const sy = e.clientY;
    const onMove = (ev: PointerEvent) => {
      const vw = hostWin.innerWidth || 1280;
      const vh = hostWin.innerHeight || 800;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;

      let { left, top, width, height } = start;
      if (edge.includes('e')) width = Math.max(minW, Math.min(vw - left - 8, start.width + dx));
      if (edge.includes('s')) height = Math.max(minH, Math.min(vh - top - 8, start.height + dy));
      if (edge.includes('w')) {
        const maxLeft = start.left + start.width - minW;
        left = Math.max(8, Math.min(maxLeft, start.left + dx));
        width = start.width + (start.left - left);
      }
      if (edge.includes('n')) {
        const maxTop = start.top + start.height - minH;
        top = Math.max(8, Math.min(maxTop, start.top + dy));
        height = start.height + (start.top - top);
      }
      customRect.value = {
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
      };
    };
    const onUp = () => stopInteraction();

    hostWin.addEventListener('pointermove', onMove);
    hostWin.addEventListener('pointerup', onUp);
    hostWin.addEventListener('pointercancel', onUp);
    activeCleanup = () => {
      hostWin.removeEventListener('pointermove', onMove);
      hostWin.removeEventListener('pointerup', onUp);
      hostWin.removeEventListener('pointercancel', onUp);
    };
  }

  function toggleMaximize() {
    maximized.value = !maximized.value;
  }

  function resetGeometry() {
    maximized.value = false;
    customRect.value = null;
  }

  onBeforeUnmount(() => stopInteraction());

  return {
    dialogStyle,
    maximized,
    startDrag,
    startResize,
    toggleMaximize,
    resetGeometry,
  };
}

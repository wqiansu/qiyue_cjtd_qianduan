/**
 * 单行横向词组带：让鼠标也能横滚。
 *
 * 粉白版把各 app 里「分区 / 分类」那一排排胶囊从多行 wrap 压成一行横滑
 * （5 行标签能吃掉 100px 垂直空间，正文全被挤到下面）。但桌面鼠标没有横向
 * 滚轮，`overflow-x:auto` 对鼠标用户等于死路：
 *   · 滚轮只给 deltaY，浏览器不会替横向容器转成横滚；
 *   · 胶囊多是 <button>，按住拖动既不选中也不滚。
 * 这里在 document 上挂一层委托（app 的 innerHTML 反复重建也不会掉），补上
 * 滚轮转横滚 + 按住拖拽，并在拖完之后吞掉随之而来的那次 click，
 * 否则一拖就误选了分类、把内容重渲染掉。
 *
 * 与 map-modal.ts 里的 bindBands 是同一条思路：那边绑在常驻的 L3 抽屉上，
 * 这边绑在 document 上（世界 app 每个都是独立重建的 DOM）。
 */

/** 认领的容器：统一钩子 + 各 app 的分区条类名。 */
const SEL = '[data-hscroll],.thw-bili-parts,.thw-red-cats,.thw-xmly-catstrip,.thw-zui-catstrip,.thw-fan-catstrip,.thw-tb-cats';

/** 拖动多少像素才算「拖」而不是「点」。 */
const DRAG_MIN = 4;

export function installHScroll(doc: Document): () => void {
  if (!doc || (doc as any).__thHScrollReady) return () => {};
  (doc as any).__thHScrollReady = 1;
  const view = doc.defaultView || window;

  let drag: { el: HTMLElement; pointerId: number; x: number; left: number; moved: number } | null = null;
  let swallowUntil = 0;

  const pick = (t: EventTarget | null): HTMLElement | null => {
    const el = (t as HTMLElement | null)?.closest?.(SEL) as HTMLElement | null;
    if (!el) return null;
    /* 只有真的溢出才接管；没溢出时滚轮照常滚外层，别把页面锁死 */
    return el.scrollWidth - el.clientWidth > 1 ? el : null;
  };

  const onWheel = (e: Event) => {
    const el = pick(e.target);
    if (!el) return;
    const wheel = e as WheelEvent;
    const max = el.scrollWidth - el.clientWidth;
    /* 触控板双指横滑给的是 deltaX，优先用它；否则拿竖向滚轮顶 */
    const d = Math.abs(wheel.deltaX) > Math.abs(wheel.deltaY) ? wheel.deltaX : wheel.deltaY;
    /* 已经到两头还想往外滚 ⇒ 交还给外层 */
    if ((el.scrollLeft <= 0 && d < 0) || (el.scrollLeft >= max - 1 && d > 0)) return;
    wheel.preventDefault();
    el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + d));
  };

  const bindDragListeners = (active: boolean) => {
    const method = active ? 'addEventListener' : 'removeEventListener';
    doc[method]('pointermove', onPointerMove, true);
    doc[method]('pointerup', end, true);
    doc[method]('pointercancel', end, true);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const el = pick(e.target);
    if (!el) return;
    drag = { el, pointerId: e.pointerId, x: e.clientX, left: el.scrollLeft, moved: 0 };
    bindDragListeners(true);
  };

  const onPointerMove: EventListener = (ev: Event) => {
    const e = ev as PointerEvent;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > drag.moved) drag.moved = Math.abs(dx);
    if (drag.moved < DRAG_MIN) return;
    if (!drag.el.hasPointerCapture?.(e.pointerId)) {
      try { drag.el.setPointerCapture(e.pointerId); } catch { /* 退回普通事件流 */ }
    }
    drag.el.classList.add('is-drag');
    drag.el.scrollLeft = drag.left - dx;
    e.preventDefault();
  };

  const end = (e?: Event) => {
    if (!drag) return;
    const pid = e && 'pointerId' in e ? (e as PointerEvent).pointerId : null;
    if (pid !== null && pid !== drag.pointerId) return;
    const d = drag;
    drag = null;
    bindDragListeners(false);
    d.el.classList.remove('is-drag');
    if (d.moved >= DRAG_MIN) swallowUntil = performance.now() + 300;
  };

  /* 拖过就不是点击：在捕获阶段吃掉紧接着的那一次 click */
  const onClick = (e: Event) => {
    if (performance.now() >= swallowUntil) return;
    swallowUntil = 0;
    e.stopPropagation();
    e.preventDefault();
  };

  // 只在插件自身容器上挂 { passive: false } 的 wheel 监听，避免阻塞宿主 SillyTavern 主聊天滚动合成线程
  const boundHosts = new Set<EventTarget>();
  const attachHosts = () => {
    const wheelHosts = Array.from(doc.querySelectorAll<HTMLElement>('.th-fab-panel,.th-modal-overlay,.th-modal-overlay-2'));
    for (const h of wheelHosts) {
      if (boundHosts.has(h)) continue;
      boundHosts.add(h);
      h.addEventListener('wheel', onWheel, { passive: false });
    }
  };
  attachHosts();
  (doc as any).__thHScrollAttach = attachHosts;
  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('click', onClick, true);
  view.addEventListener('blur', end);

  return () => {
    end();
    for (const h of boundHosts) h.removeEventListener('wheel', onWheel);
    boundHosts.clear();
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('click', onClick, true);
    view.removeEventListener('blur', end);
    delete (doc as any).__thHScrollAttach;
    delete (doc as any).__thHScrollReady;
  };
}

/** 在异步挂载 .th-modal-overlay / .th-modal-overlay-2 后补绑滚轮横滑宿主（幂等 O(1)） */
export function attachHScrollHosts(doc?: Document | null): void {
  try { (doc as any)?.__thHScrollAttach?.(); } catch { /* ignore */ }
}

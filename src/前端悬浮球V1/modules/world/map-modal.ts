// 多层交互地图:DOM/SVG 节点层 + 相机 + 当前位置。样式在 status-bar.css。
import { esc, qs, qs2, __doc, __win } from '../../lib/dom-utils';
import { openModal2, closeModal2, closeAllModal2, getUserKey, saveData, renderCurrent } from '../../lib/status-bar-bridge';
import {
  openLocationsModal, parseManagedEntryName, safeRefreshManagedEntryStates,
  disableAllManagedWorldbookEntries, loadInspectorEntries,
  updateInspectorEntry, refreshManagedStatesAfterWorldbookEdit,
} from '../managed-modal';
import { getManagedItems } from '../../lib/managed-store';
import { thToast, thConfirm, thPrompt, thChoose } from '../../lib/world/ui-kit';
import { dayPhaseOf, getWorldClock, seasonOf, type DayPhase } from '../../lib/world/world-clock';
import { festivalsOn } from '../../lib/world/festival-table';
import {
  WORLD_W, WORLD_H, allRegionGeo, regionGeo,
  mapNodes, mapEdges, nodeById, type MapNode,
} from '../../lib/world/map-geo';
import { matchSeed } from '../../lib/world/map-seed';
import { getMapLayout, saveCam, setPlacePos, clearPlacePos, getMapCfg, setMapCfg, setMapArt, clearMapArt, clearMapLog, artOf, logVisit, getMapLog, getCustomMapPlaces, addCustomMapPlace, removeCustomMapPlace, type MapCfg } from '../../lib/world/map-store';
import { getPlaces, addPlace } from '../../lib/world/place-store';
import { runSinglePlaceAdvance } from './places-ui';
import { getActiveWorldPack } from '../../lib/world/world-pack';
import { fpsSample, degradeVerdict, MAX_TIER, STALL_DT } from '../../lib/world/map-degrade';
import { tryGenImage } from '../../lib/world/media';
import { renderMapSettingsHtml, renderMapBooksHtml, type MapLocEntry } from './map-books-settings-ui';

/* 13.4 文案唯一改口。⚠ 必须声明在所有消费点之前:`var` 提升只给名字不给值。
   表是可信源不是待办单 —— 未接的槽留着,别删。 */
import {
  COPY, ALT_CN, ALT_ORDER, ALT_RBC, PHASES, winNow, paintColor, type MapRT,
  mkIcon, mapShellHtml, buildClouds, renderSea, renderGrid, renderDecor,
  renderIsles, renderMini, syncMini, renderCart, renderPaths,
  wbReal, wbInfoOf, wbSwitchHtml, applyBookmarkStates, renderNodes, vw, vh_,
} from './map-modal-svg';

let RT: MapRT | null = null;
let flyNode: string | null = null;

function showFly(rt: MapRT, p: MapNode): void {
  flyNode = p.id;
  placeFly(rt);
}
function hideFly(rt: MapRT): void {
  flyNode = null;
  rt.root.querySelector<HTMLElement>('[data-thm-fly="1"]')?.classList.remove('show');
}
/* world·cam → view 屏幕坐标;卡挂 view 层,文字不随相机缩放。 */
function placeFly(rt: MapRT): void {
  if (!flyNode) return;
  const p = nodeById(flyNode);
  const fly = rt.root.querySelector<HTMLElement>('[data-thm-fly="1"]');
  if (!p || !fly) return;
  fly.innerHTML =
    `<span class="mk-fly-name">${esc(p.short)}</span>` +
    `<span class="mk-fly-env">${esc(p.env)}</span>`;
  fly.style.left = `${(p.x * rt.cam.s + rt.cam.x).toFixed(1)}px`;
  fly.style.top = `${(p.y * rt.cam.s + rt.cam.y).toFixed(1)}px`;
  fly.classList.add('show');
}
/* 9.3 把一枚呼吸件对齐到全局 4s 绝对时钟。
⚠ CSS 动画的起点是**元素创建时刻**,而节点按 MVU 增量重建 ⇒ 不锁相则各自带一个随机相位。
     负 delay 把动画倒推到已跑过 `(now + phase·周期)` 的位置,谁在什么时候建都落同一条钟上。 */
const BREATH_MS = 4000;
function phaseLock(el: HTMLElement, phase: number): void {
  el.style.animationDelay = `${-((performance.now() + phase * BREATH_MS) % BREATH_MS)}ms`;
}
/* `.thm-cradle` 与 `.thm-sheen i` 建在静态模板里,只在挂载时锁一次。 */
function lockStaticBreath(rt: MapRT): void {
  const cr = rt.root.querySelector<HTMLElement>('.thm-cradle');
  if (cr) phaseLock(cr, 0.15);
  const sh = rt.root.querySelector<HTMLElement>('.thm-sheen i');
  if (sh) phaseLock(sh, 0.50);
  const cl = rt.root.querySelector<HTMLElement>('[data-thm-clouds="1"]');
  if (cl) phaseLock(cl, 0);
}
function decorateCurrent(rt: MapRT): void {
  for (const id of Object.keys(rt.nodeEls)) {
    const el = rt.nodeEls[id];
    el.classList.toggle('cur', id === rt.cur);
    el.querySelectorAll('.thm-beam,.thm-halo,.thm-mote,.mk-vine').forEach(n => n.remove());
    if (id !== rt.cur) continue;
    const beam = __doc.createElement('div'); beam.className = 'thm-beam';
    phaseLock(beam, 0.30); el.appendChild(beam);
    const h1 = __doc.createElement('div'); h1.className = 'thm-halo'; el.appendChild(h1);
    const h2 = __doc.createElement('div'); h2.className = 'thm-halo d2'; el.appendChild(h2);
    for (let i = 0; i < 4; i++) {
      const m = __doc.createElement('div'); m.className = 'thm-mote';
      m.style.setProperty('--dx', `${(i % 2 ? 1 : -1) * (5 + i * 3)}px`);
      m.style.animationDelay = `${i}s`;
      el.appendChild(m);
    }
    /* 12.2 花柱 = 光柱**缠**花藤,摆位是螺旋:x 走正弦、y 匀速升。
       ⚠ 相位取整圈 + 半步 —— 一圈半正好采到 0/±90°/180°/270°,x 退化成"柱边一排花"。
       ⚠ 深度感给字号不给 scale:scale 已被呼吸 keyframe 占用。 */
    const VN = 6, VR = 13, VH = 96;
    for (let v = 0; v < VN; v++) {
      const t = ((v + 0.5) / VN) * Math.PI * 2;
      const depth = Math.cos(t);
      const fl = __doc.createElement('div'); fl.className = 'mk-vine';
      fl.style.setProperty('--vx', `${(Math.sin(t) * VR).toFixed(1)}px`);
      fl.style.setProperty('--vy', `${-(10 + (v / (VN - 1)) * VH).toFixed(1)}px`);
      fl.style.fontSize = `${(6 + (depth + 1) * 1.6).toFixed(1)}px`;
      fl.style.setProperty('--vo', (0.55 + (depth + 1) * 0.2).toFixed(2));
      phaseLock(fl, 0.30 + (v / VN) * 0.5);   // 基相 .30 上再错半圈
      el.appendChild(fl);
    }
  }
  syncHere(rt);
}
/* 「你在这里」胶囊(9-B)。匹配不到 ⇒ 显示原文 + 不点亮任何节点 + 不报错。 */
function syncHere(rt: MapRT): void {
  const txt = rt.root.querySelector<HTMLElement>('[data-thm-here-txt="1"]');
  const mark = rt.root.querySelector<HTMLElement>('[data-thm-here-mark="1"]');
  const rgEl = rt.root.querySelector<HTMLElement>('[data-thm-here-rg="1"]');
  const p = nodeById(rt.cur);
  if (!p) {
    if (txt) txt.textContent = rt.rawLoc || '';
    if (mark) mark.textContent = COPY.noMatch;
    if (rgEl) rgEl.textContent = '';
    return;
  }
  if (txt) txt.textContent = p.short;
  if (mark) mark.textContent = COPY.here;
  if (rgEl) rgEl.textContent = `${regionGeo(p.rg)?.name || ''} · ${ALT_CN[p.alt] || p.alt}`;
}

/* ===================== 9.9 相机 ===================== */
const MIN_S = 0.18, MAX_S = 2.6, ZSTEP = 1.25, MARGIN = 260;
const DRAG_MIN = 4;          // 超过它才算拖拽(而不是点击):同时是要指针捕获的门限
const DBL_WAIT = 200;        // 单击开卡前等第二击的窗口。取 200:低于常见双击间隔,高于误触
/* 8.13 聚合阈值。⚠ 它必须低于**最小视口**的真实 fit,因为 fitScale 的下限钉在 AGG_AT+0.02:
   取大了那个下限会顶过真实 fit,进图直接溢出视口。节点 bbox 2896×1504 + pad 108
   ⇒ 900×520 视口的真实 fit 0.289,所以这个数不许超过 0.27。 */
const AGG_AT = 0.26;
const LBL_DENSITY = 0.6, PAR = 0.55;
const CAP = 190;              // 9.10 视差软饱和上限

function camBounds(rt: MapRT) {
  return {
    minX: vw(rt) - (WORLD_W + MARGIN) * rt.cam.s, maxX: MARGIN * rt.cam.s,
    minY: vh_(rt) - (WORLD_H + MARGIN) * rt.cam.s, maxY: MARGIN * rt.cam.s,
  };
}
function clampCam(rt: MapRT, soft?: boolean): void {
  if (soft) return;   // 橡皮筋:soft 时允许越界,由主循环慢慢拉回
  const b = camBounds(rt);
  rt.cam.x = Math.min(b.maxX, Math.max(b.minX, rt.cam.x));
  rt.cam.y = Math.min(b.maxY, Math.max(b.minY, rt.cam.y));
}
function overflow(rt: MapRT): { x: number; y: number } {
  const b = camBounds(rt);
  return {
    x: rt.cam.x > b.maxX ? rt.cam.x - b.maxX : (rt.cam.x < b.minX ? rt.cam.x - b.minX : 0),
    y: rt.cam.y > b.maxY ? rt.cam.y - b.maxY : (rt.cam.y < b.minY ? rt.cam.y - b.minY : 0),
  };
}
function applyCam(rt: MapRT): void {
  rt.world.style.transform =
    `translate3d(${rt.cam.x.toFixed(2)}px,${rt.cam.y.toFixed(2)}px,0) scale(${rt.cam.s.toFixed(4)})`;
  // 仅当缩放系数实际变化时才更新 --thm-inv 与缩放角标，避免纯平移触发全树 202 节点样式重算
  const sRounded = +rt.cam.s.toFixed(4);
  if (rt.lastInvS !== sRounded) {
    rt.lastInvS = sRounded;
    try { rt.root.style.setProperty('--thm-inv', (1 / rt.cam.s).toFixed(4)); } catch (e) { void e; }
    const lv = (rt.zlvEl && rt.zlvEl.isConnected) ? rt.zlvEl : (rt.zlvEl = rt.root.querySelector<HTMLElement>('[data-thm-zlv="1"]'));
    if (lv) lv.textContent = rt.cam.s.toFixed(2);
  }
  syncMini(rt);
  applyClouds(rt);
  if (flyNode) placeFly(rt);
  refreshLOD(rt);
}
/* 三层云各自的 transform 只有这一个写入方(9.10),**纯相机视差,只在相机变时调**。
   呼吸的 y 归容器上那条 CSS 动画 —— 同一属性两个写入方,后写的会静默顶掉前一个。
   ⚠ 越界用软饱和 tanh 不用硬 clamp:硬 clamp 一饱和各层撞同一上限,层间速度差消失、纵深没了。 */
function soft(v: number): number { return CAP * Math.tanh(v / CAP); }
function applyClouds(rt: MapRT): void {
  /* 节能档两层云已隐藏、剩余一层静止；拖动时不再写三份 transform。 */
  if (rt.tier >= 1) return;
  const k = PAR;
  const set = (n: number, fx: number, fy: number) => {
    const el = rt.cloudEls[n - 1];
    if (el) {
      el.style.transform =
        `translate3d(${soft(rt.cam.x * fx * k).toFixed(1)}px,${soft(rt.cam.y * fy * k).toFixed(1)}px,0)`;
    }
  };
  set(1, 0.16, 0.10); set(2, 0.09, 0.06); set(3, 0.04, 0.03);
}
function zoomAt(rt: MapRT, px: number, py: number, mul: number): void {
  const ns = Math.min(MAX_S, Math.max(MIN_S, rt.cam.s * mul));
  if (ns === rt.cam.s) return;
  // 保持鼠标下的世界点不动(9.9 锚鼠标)
  const wx = (px - rt.cam.x) / rt.cam.s, wy = (py - rt.cam.y) / rt.cam.s;
  rt.cam.s = ns; rt.cam.x = px - wx * ns; rt.cam.y = py - wy * ns;
  clampCam(rt); applyCam(rt);
}
function animCam(rt: MapRT, tx: number, ty: number, ts: number, ms: number): void {
  const t0 = winNow();
  const x0 = rt.cam.x, y0 = rt.cam.y, s0 = rt.cam.s;
  if (rt.camAnim) __win.cancelAnimationFrame(rt.camAnim);
  const step = (now: number) => {
    const k = Math.max(0, Math.min(1, (now - t0) / ms));
    const e = 1 - Math.pow(1 - k, 3);
    rt.cam.x = x0 + (tx - x0) * e; rt.cam.y = y0 + (ty - y0) * e; rt.cam.s = s0 + (ts - s0) * e;
    applyCam(rt);
    if (k < 1) rt.camAnim = __win.requestAnimationFrame(step); else rt.camAnim = 0;
  };
  rt.camAnim = __win.requestAnimationFrame(step);
}
function centerOn(rt: MapRT, wx: number, wy: number, s: number, ms: number): void {
  const ts = Math.min(MAX_S, Math.max(MIN_S, s));
  animCam(rt, vw(rt) / 2 - wx * ts, vh_(rt) / 2 - wy * ts, ts, ms);
}
function focusRegion(rt: MapRT, k: string): void {
  const r = regionGeo(k); if (!r) return;
  centerOn(rt, r.cx, r.cy, 1.15, 520);
}
function focusCur(rt: MapRT): void {
  const p = nodeById(rt.cur); if (!p) return;
  centerOn(rt, p.x, p.y, Math.max(rt.cam.s, 1.1), 520);
}
function bbox(): { x0: number; x1: number; y0: number; y1: number; cx: number; cy: number } {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of mapNodes()) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
function fitScale(rt: MapRT): number {
  /* pad 已按设计稿（w3-map.png）放大到 152：108 时 bbox 只留 108 世界单位边距，
     进图后最外一圈地名标签压在窗口底边上（「云阶天梯」被切一半），也看不到大陆外缘。
     设计稿是"整块大陆 + 四周云海"都在框内，所以边距取到 152。 */
  const b = bbox(), pad = 152;
  const s = Math.min(vw(rt) / (b.x1 - b.x0 + pad * 2), vh_(rt) / (b.y1 - b.y0 + pad * 2));
  // 下限必须 ≥ AGG_AT:否则一进图就掉进聚合带,看到的是几颗球不是地图
  return Math.max(AGG_AT + 0.02, Math.min(1.05, s));
}
// 9.9 Home 归位:与入场终态同一口算法,两处不许各算一遍
function goHome(rt: MapRT): void {
  const b = bbox(), ts = fitScale(rt);
  animCam(rt, vw(rt) / 2 - b.cx * ts, vh_(rt) / 2 - b.cy * ts, ts, 480);
}

/* ===================== 8.13 星团聚合 + 8.5 标签抢位 ===================== */
function lblScale(rt: MapRT): number {
  return Math.min(1.55, Math.max(0.86, 1 / Math.max(0.35, rt.cam.s)));
}
function refreshLOD(rt: MapRT, force?: boolean): void {
  // 平移不改变谁挡谁(碰撞在世界坐标里算),只有缩放变了才值得重算这趟 O(n²)
  if (!force && Math.abs(rt.cam.s - rt.lodAt) < 0.004) return;
  rt.lodAt = rt.cam.s;
  rt.nodes.style.setProperty('--lblk', lblScale(rt).toFixed(3));
  rt.nodes.dataset.z = rt.cam.s < 0.48 ? 'far' : rt.cam.s < 0.85 ? 'mid' : rt.cam.s >= 1.35 ? 'close' : 'near';
  const agg = rt.cam.s < AGG_AT;
  const all = mapNodes();
  /* ⚠ 泛区不许聚合:它的点撒满整张图,聚成一颗球会压在枢纽头上,
     且"这么多地点都在这一处"是假信息。泛区只留 hub/main 当地标。 */
  for (const r of allRegionGeo()) {
    const k = r.id;
    const members = all.filter(p => p.rg === k);
    const should = agg && k !== 'my' && members.length >= 4;
    let ce = rt.clusterEls[k];
    if (should && !ce) {
      ce = __doc.createElement('div');
      ce.className = 'mk-cluster';
      ce.style.setProperty('--rg', paintColor(k));
      ce.style.left = `${r.cx}px`; ce.style.top = `${r.cy}px`;
      ce.innerHTML = `<div class="thm-cluster-bub">${members.length}</div>` +
        `<div class="thm-cluster-cap">${esc(r.name)}</div>`;
      ce.dataset.thmCluster = k;
      rt.world.appendChild(ce);
      rt.clusterEls[k] = ce;
    } else if (!should && ce) { ce.remove(); delete rt.clusterEls[k]; }
    for (const p of members) {
      const el = rt.nodeEls[p.id]; if (!el) continue;
      const hide = should || (agg && k === 'my' && p.tier === 'sub' && p.id !== rt.cur);
      el.style.visibility = hide ? 'hidden' : '';
      el.style.pointerEvents = hide ? 'none' : '';
    }
  }
  syncPlates(rt);   // 要等 clusterEls 更新完再同步名牌(聚合了就收起)
  // 粗筛只在缩得很远时砍级别;正常缩放交给下面的真碰撞,免得白空着地方还藏字
  const showSub = rt.cam.s >= 0.92 - LBL_DENSITY * 0.5;
  const showMain = rt.cam.s >= 0.70 - LBL_DENSITY * 0.5;
  const cp = nodeById(rt.cur) || all[0];
  const rank: Record<string, number> = { hub: 1, main: 2, sub: 3 };
  const cands = all.filter(p => {
    if (rt.clusterEls[p.rg]) return false;
    if (rt.nodeEls[p.id] && rt.nodeEls[p.id].style.visibility === 'hidden') return false;
    return p.id === rt.cur || p.tier === 'hub' || (p.tier === 'main' && showMain) || (p.tier === 'sub' && showSub);
  }).sort((a, b) => {
    if (a.id === rt.cur) return -1;
    if (b.id === rt.cur) return 1;
    const d = rank[a.tier] - rank[b.tier]; if (d) return d;
    const da = (a.x - cp.x) ** 2 + (a.y - cp.y) ** 2;
    const db = (b.x - cp.x) ** 2 + (b.y - cp.y) ** 2;
    return da - db;
  });
  const kk = lblScale(rt), gap = 3 / Math.max(0.35, rt.cam.s);
  const keep: Record<string, 1> = {};
  const placed = plateBoxes(rt);   // 岛名牌先占位:地名是导航锚,不能被地点标签压掉
  for (const p of cands) {
    const m = rt.lblBox[p.id];
    if (!m) { keep[p.id] = 1; continue; }
    // 反缩放后的实际占位:宽高 ×kk,顶边不动(transform-origin: top center)
    const w = m.w * kk, h = m.h * kk;
    const x0 = p.x - w / 2 - gap, x1 = x0 + w + gap * 2;
    const y0 = p.y + m.top - gap, y1 = y0 + h + gap * 2;
    let hit = false;
    for (const q of placed) if (x0 < q.x1 && q.x0 < x1 && y0 < q.y1 && q.y0 < y1) { hit = true; break; }
    if (hit) continue;
    placed.push({ x0, x1, y0, y1 }); keep[p.id] = 1;
  }
  for (const p of all) {
    const el = rt.nodeEls[p.id]; if (!el) continue;
    el.classList.toggle('lbl-hide', !keep[p.id]);
  }
}
/* 岛名牌:反缩放(绕自己的锚点缩)+ 给标签排版当占位盒 */
function syncPlates(rt: MapRT): void {
  const kk = lblScale(rt);
  for (const k of Object.keys(rt.plateAt)) {
    const g = rt.gIsles.querySelector<SVGGElement>(`.mk-rgname-g[data-rg="${k}"]`);
    if (!g) continue;
    const a = rt.plateAt[k];
    g.setAttribute('transform', `translate(${a.cx},${a.cy}) scale(${kk.toFixed(3)}) translate(${-a.cx},${-a.cy})`);
    g.style.display = rt.clusterEls[k] ? 'none' : '';   // 聚合档星团自己写着区名,名牌收起
  }
}
function plateBoxes(rt: MapRT): { x0: number; x1: number; y0: number; y1: number }[] {
  const out: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const kk = lblScale(rt);
  for (const k of Object.keys(rt.plateAt)) {
    if (rt.clusterEls[k]) continue;
    const a = rt.plateAt[k], w = (a.w * kk) / 2 + 6, h = 15 * kk + 4;
    out.push({ x0: a.cx - w, x1: a.cx + w, y0: a.cy - h, y1: a.cy + h });
  }
  return out;
}
/* 标签自然尺寸(CSS px,与缩放无关):只量一次。
   反缩放让标签在屏上恒 ~11.5px,碰撞盒要一起算。 */
function measureLabels(rt: MapRT): void {
  const prev = rt.nodes.style.getPropertyValue('--lblk');
  rt.nodes.style.setProperty('--lblk', '1');            // 量的时候先取消反缩放
  const s = rt.cam.s || 1;
  for (const p of mapNodes()) {
    const el = rt.nodeEls[p.id]; if (!el) continue;
    const lb = el.querySelector<HTMLElement>('.mk-label'); if (!lb) continue;
    const a = el.getBoundingClientRect(), b = lb.getBoundingClientRect();
    if (!b.width) continue;
    rt.lblBox[p.id] = {
      w: b.width / s, h: b.height / s,
      top: (b.top - (a.top + a.height / 2)) / s,        // 顶边相对节点中心(未缩放)
    };
  }
  rt.nodes.style.setProperty('--lblk', prev || '1');
}

/* ===================== 7.6② 左侧竖切面丝带 + 图例 ===================== */
/* 段高按该层地点数占比分,**禁写死**;数量为 0 的层仍留最小段,免得图例与丝带对不上。 */
function paintRibbon(rt: MapRT): void {
  const box = rt.root.querySelector<HTMLElement>('[data-thm-ribbon="1"]');
  if (!box) return;
  const cnt: Record<string, number> = {};
  let tot = 0;
  for (const p of mapNodes()) { cnt[p.alt] = (cnt[p.alt] || 0) + 1; tot++; }
  box.innerHTML = '<div class="rbt">层</div>';
  for (const a of ALT_ORDER) {
    const n = cnt[a] || 0;
    const b = __doc.createElement('div');
    b.className = 'mk-rbb'; b.dataset.alt = a;
    b.style.setProperty('--rbc', ALT_RBC[a]);
    b.style.flexBasis = `${((100 * n) / (tot || 1)).toFixed(2)}%`;   // 按百分比分,容器高度变了不用改
    b.title = `${ALT_CN[a]} · ${n} 处(点击只看这一层)`;
    b.setAttribute('role', 'button');
    b.tabIndex = 0;
    b.innerHTML = `<span class="rbl">${esc(ALT_CN[a])}</span><span class="rbn">${n}</span>`;
    box.appendChild(b);
  }
}
/* 三档筛选态机:hover 预览 → 点击锁定 → 再点同带解锁。
   ⚠ 节点带着入场 stagger 的 inline transition-delay,切带前必须显式归零,否则每次切带先卡一下。 */
function setAltFocus(rt: MapRT, a: string, preview?: boolean): void {
  for (const id of Object.keys(rt.nodeEls)) rt.nodeEls[id].style.transitionDelay = '0s';
  if (a) rt.nodes.dataset.altFocus = a; else delete rt.nodes.dataset.altFocus;
  if (preview) return;
  const box = rt.root.querySelector<HTMLElement>('[data-thm-ribbon="1"]');
  box?.querySelectorAll<HTMLElement>('.mk-rbb').forEach(e => {
    e.classList.toggle('on', e.dataset.alt === rt.altFocus);
  });
}

function setTier(rt: MapRT, t: number): void {
  rt.tier = t;
  /* 新版粉白舆图的 shell 就是 .mk-wrap(root)。类与属性都落在 root，
     不再只依赖旧版 .thm-shell 的样式钩子；属性同时供真实酒馆探针核验。 */
  rt.root.classList.toggle('thm-tier1', t >= 1);
  rt.root.dataset.thmTier = String(t);
  if (rt.shell !== rt.root) rt.shell.classList.toggle('thm-tier1', t >= 1);
  if (t < 1) applyClouds(rt);
}
/* 10 三个氛围/画质开关的统一落地:intro auto 时交给 8.12 自动降级。 */
function applyPerfTier(rt: MapRT): void {
  /* reduceMotion 优先于手动高画质:系统级可及性约束。 */
  if (rt.reduceMotion) { rt.lockTier = true; setTier(rt, MAX_TIER); return; }
  /* 存储里可能是字符串旧值(JSON.parse),统一 Number() 归一。 */
  const n = Number(getMapCfg().perfTier);
  if (Number.isNaN(n)) {
    /* 从手动节能切回自动时应先恢复高画质，再让真实帧率决定是否降级；
       旧实现只解锁、不清 tier，界面会永久停在节能，看起来像档位又失效。 */
    const wasLocked = rt.lockTier;
    rt.lockTier = false;
    if (wasLocked) {
      setTier(rt, 0);
      rt.fpsHist = []; rt.lowStreak = 0; rt.slowRun = 0;
      rt.lastDegrade = winNow();
    }
    return;
  }
  /* 中/低(0/1)同落满档,高(2)归 0。 */
  rt.lockTier = true; setTier(rt, n >= 2 ? 0 : MAX_TIER);
}
function applyVisualCfg(rt: MapRT): void {
  rt.shell.setAttribute('data-breath', getMapCfg().breath ? '1' : '0');
  applyPerfTier(rt);
  applyPhase(rt);
  refreshAtmosphere(rt);
  rt.lastRaw = dayPhaseOf(getWorldClock().hour);
}

/* ===================== 主循环 ===================== */
function ensureLoop(rt: MapRT): void {
  if (rt.rafId || RT !== rt) return;
  rt.lastT = winNow();
  rt.rafId = __win.requestAnimationFrame(t => loop(rt, t));
}

function loop(rt: MapRT, now: number): void {
  if (RT !== rt) { rt.rafId = 0; return; }
  rt.rafId = 0;
  const dt = now - rt.lastT;
  rt.lastT = now;
  const fps = 1000 / Math.max(1, dt);
  rt.frames++;
  const sm = fpsSample(
    { hist: rt.fpsHist, streak: rt.lowStreak, frames: rt.frames, slowRun: rt.slowRun }, dt, fps);
  rt.fpsHist = sm.hist; rt.lowStreak = sm.streak; rt.slowRun = sm.slowRun;
  // 惯性
  let moving = !!rt.drag;
  if (!rt.drag && (Math.abs(rt.vel.x) > 0.05 || Math.abs(rt.vel.y) > 0.05)) {
    rt.cam.x += rt.vel.x; rt.cam.y += rt.vel.y;
    rt.vel.x *= 0.92; rt.vel.y *= 0.92;
    clampCam(rt, true); applyCam(rt);
    moving = true;
  } else if (!rt.drag) {
    rt.vel.x = 0; rt.vel.y = 0;
  }
  // 橡皮筋回弹
  if (!rt.drag) {
    const o = overflow(rt);
    if (Math.abs(o.x) > 0.4 || Math.abs(o.y) > 0.4) {
      rt.cam.x -= o.x * 0.16; rt.cam.y -= o.y * 0.16;
      applyCam(rt);
      moving = true;
    }
  }
  const vd = degradeVerdict({
    hist: rt.fpsHist, streak: rt.lowStreak, frames: rt.frames,
    tier: rt.tier, locked: rt.lockTier, lastAt: rt.lastDegrade,
  }, now);
  rt.lowStreak = vd.streak;
  if (vd.act) { setTier(rt, rt.tier + 1); rt.lastDegrade = now; }
  if (vd.full) rt.fpsHist = [];   // 窗口离散,判完即清
  /* 读数走独立 EMA,判定窗每满窗清空,借它显示会闪空白。
     ⚠ 门限取 STALL_DT 不取 LONG_DT:后者会把真卡的每一帧挡掉,读数冻在开局那帧。 */
  if (dt <= STALL_DT) rt.fpsShow = rt.fpsShow ? rt.fpsShow + (fps - rt.fpsShow) * 0.08 : fps;
  /* FPS 只是仪表，不值得每帧查 DOM/解析 HTML。缓存节点、每 250ms 最多刷一次；
     判定仍逐帧进行，不会因此推迟自动降级。 */
  if (rt.fpsShow && (!rt.perfTxt || now - rt.perfAt >= 250)) {
    rt.perfAt = now;
    const txt = `fps <b>${rt.fpsShow.toFixed(0)}</b>  档 <b>${rt.tier}</b>${rt.lockTier ? ' 锁' : ''}`;
    if (txt !== rt.perfTxt) {
      rt.perfTxt = txt;
      if (rt.perfEl) {
        rt.perfEl.innerHTML = txt;
        rt.perfEl.classList.toggle('warn', rt.tier > 0);
      }
    }
  }
  // 仅在拖拽/惯性滑动/橡皮筋回弹期间继续排帧，静止时自动停帧省电
  if (moving) rt.rafId = __win.requestAnimationFrame(t => loop(rt, t));
}

/* ===================== 4.4 时相 ===================== */
/* ⚠ 各量全落 .thm-shell,不落 document.body:纸底与字色写 body 会重染整个状态栏 */
function applyPhase(rt: MapRT): DayPhase {
  /* 时辰皮肤关 = 定格白昼,不做夜间转色。 */
  const ph = getMapCfg().phaseSkin ? dayPhaseOf(getWorldClock().hour) : 'day';
  const q = PHASES[ph];
  const ss = rt.shell.style;
  ss.setProperty('--thm-sky-1', q.a);
  ss.setProperty('--thm-sky-2', q.b);
  ss.setProperty('--thm-sun', q.sun);
  ss.setProperty('--thm-cloud-rim', q.rim);
  ss.setProperty('--thm-glow-lv', q.glow);
  ss.setProperty('--thm-wick-lv', q.wick);
  rt.shell.classList.toggle('night', ph === 'night');
  /* 夜态同时落成属性：新舆图（.th-map-stage[data-night]）走属性选择器，
     旧 .thm-* 走 .night 类 —— 两条线并存，谁也不影响谁。 */
  const stageEl = rt.root.closest('.th-map-stage') as HTMLElement | null;
  if (stageEl) { if (ph === 'night') stageEl.setAttribute('data-night', '1'); else stageEl.removeAttribute('data-night'); }
  /* 深夜的字色:token 已声明在 .thm-shell 上,覆盖它只影响地图子树。
     ⚠ 不许给 .thm-dot 逐节点写行内 box-shadow:行内优先级最高,会顶掉跟灯芯量联动的那两层发光。 */
  ss.setProperty('--thw-text', ph === 'night' ? '#f2ecf8' : '#1b1620');
  return ph;
}

/* ===================== 12.5 氛围 ===================== */
/* 季节 → 伪天气雨雪薄纱。只有两档 CSS,秋(晴)留空。 */
const SEASON_WX: Record<string, string> = { 春: 'rain', 夏: 'rain', 秋: '', 冬: 'snow' };
/* 节庆类别 → 张灯辖区。一条类别串可命中多区;有节必挂 hub(万花广场)兜底。 */
const FEST_RG: Array<[RegExp, string[]]> = [
  [/院/, ['xj', 'ns']],
  [/宫/, ['hub']],
  [/中/, ['yy', 'hub']],
  [/西/, ['hub', 'yy']],
  [/物/, ['my']],
];
/* 键=两开关+月日,变了才重算 ⇒ 常态轮询零开销。 */
let atmoKey = '';
function refreshAtmosphere(rt: MapRT): void {
  const clk = getWorldClock(), cfg = getMapCfg();
  const key = `${cfg.weather}-${clk.month}-${cfg.festival}-${clk.day}`;
  if (key === atmoKey) return;
  atmoKey = key;
  /* 关开关即清 dataset,否则伪天气定格不褪。 */
  rt.shell.dataset.weather = cfg.weather ? (SEASON_WX[seasonOf(clk.month)] || '') : '';
  const want = cfg.festival ? festivalRegions(clk.month, clk.day) : null;
  for (const id of Object.keys(rt.nodeEls)) {
    const p = nodeById(id), pin = rt.nodeEls[id].querySelector<HTMLElement>('.mk-pin, .thm-pin');
    if (!p || !pin) continue;
    const old = pin.querySelector('.thm-fest');
    if (want?.has(p.rg)) {
      if (!old) { const f = __doc.createElement('span'); f.className = 'thm-fest'; pin.appendChild(f); }
    } else if (old) old.remove();
  }
}
function festivalRegions(mo: number, da: number): Set<string> {
  const out = new Set<string>(['hub']);
  for (const f of festivalsOn(mo, da))
    for (const [re, rgs] of FEST_RG) if (re.test(f.category)) rgs.forEach(r => out.add(r));
  return out;
}

/* ===================== 9-B MVU 当前位置 ===================== */
/* 轮询是主力、事件是加速:Mvu 事件跨不了 iframe(precedent: status-bar-init 双通道)。 */
function readMvuLoc(): string {
  try {
    const d = (__win as unknown as { __thStatusBarData?: { getCurrentData?: () => unknown } })
      .__thStatusBarData?.getCurrentData?.() as Record<string, unknown> | undefined;
    const w = d?.['世界信息'] as Record<string, unknown> | undefined;
    const v = w?.['具体位置'];
    // MVU 叶子可能是 [值, 说明] 形态,取首项
    const s = Array.isArray(v) ? v[0] : v;
    return typeof s === 'string' ? s.trim() : '';
  } catch { return ''; }
}
/* 12-20 定向更新:比签名,未变则跳过 —— 轮询不许踩掉相机位/缩放档/筛选态。 */
function syncCurrentFromMvu(rt: MapRT): void {
  /* 时辰皮肤实时跟相:只在相位翻转时写一次。 */
  const ph = dayPhaseOf(getWorldClock().hour);
  if (ph !== rt.lastRaw) { rt.lastRaw = ph; applyPhase(rt); }
  const loc = readMvuLoc();
  if (!loc || loc === rt.rawLoc) return;
  rt.rawLoc = loc;
  const seed = matchSeed(loc);
  /* ⚠ 存 wb 不存 full:节点 id 是种子表的 `w`(3.1 那个全局唯一的字段),
     而 rt.cur 的每一个消费点都拿它当 id 用。存 full 会全线对不上、静默不点亮。
     发给模型的文本另取 node.full(8.5)。 */
  const next = seed ? seed.wb : '';
  if (next === rt.cur) { syncHere(rt); return; }
  rt.cur = next;          // 匹配不到 ⇒ '' ⇒ decorateCurrent 不点亮任何节点、胶囊显示原文
  decorateCurrent(rt);
  refreshLOD(rt, true);
}

/* ===================== 编辑模式(拖拽微调) ===================== */
function startNodeDrag(rt: MapRT, e: PointerEvent, el: HTMLElement): void {
  const id = el.dataset.id || '';
  if (!id) return;
  rt.nodeDrag = { id, el };
  try { rt.view.setPointerCapture(e.pointerId); } catch { /* 捕获失败退回普通事件流 */ }
}
function moveNodeDrag(rt: MapRT, e: PointerEvent): void {
  if (!rt.nodeDrag) return;
  const r = rt.view.getBoundingClientRect();
  const wx = (e.clientX - r.left - rt.cam.x) / rt.cam.s;
  const wy = (e.clientY - r.top - rt.cam.y) / rt.cam.s;
  const p = nodeById(rt.nodeDrag.id);
  if (!p) return;
  p.x = Math.round(wx); p.y = Math.round(wy);
  rt.nodeDrag.el.style.left = `${p.x}px`;
  rt.nodeDrag.el.style.top = `${p.y}px`;
}
function endNodeDrag(rt: MapRT): void {
  if (!rt.nodeDrag) return;
  const p = nodeById(rt.nodeDrag.id);
  if (p) setPlacePos(p.full, p.x, p.y);
  rt.nodeDrag = null;
  refreshLOD(rt, true);
}

/* ===================== L3 地点卡(11.9 / 计划 9-D) ===================== */
/* 十一类主要功能 → 动词,一类对一个,查表不猜关键词(计划 9-D)。
   funcs 的形状是「类名 + 末尾一条自由描述」⇒ 认不出的静默跳过,不报错也不漏发别的。 */
const FN_VERB: Record<string, string[]> = {
  汤泉净体: ['沐浴'], 宴饮甜点: ['用膳'], 闲谈八卦: ['交谈'], 采买交易: ['交易', '委托'],
  妆造试衣: ['试穿'], 演艺展台: ['演出'], 竞技游戏: ['挑战'], 修行课业: ['修炼'],
  疗养憩眠: ['休息'], 观景游历: ['闲逛'], 亲密独处: ['亲近'],
};
const VERB_ALL = ['观察', '使用', '记录', '闲逛', '休息', '独处'];
/** 对象是人不是设施 ⇒ 在场条上没人就不许亮,否则造出对空气说话的句子。 */
const VERB_NEEDS_CAST = new Set(['交谈', '亲近']);
const POWER = ['轻', '常', '大胆'];
const POWER_ADV = ['稍稍', '', '尽兴地'];
/* 玩家行动指令壳(世界书先例格式):注入一律包这层壳,模型当作行动指令驱动而非文本 */
const CMD_OPEN = '[玩家行动指令：';
const CMD_CLOSE = ']';

function verbsOf(p: MapNode): string[] {
  const out = [...VERB_ALL];
  for (const f of p.funcs) for (const v of FN_VERB[f] || []) if (!out.includes(v)) out.push(v);
  return out;
}
/** 造句:动词 × 对象 × 力度 → 一句话。对象是人时宾语换「对」。 */
function sentenceOf(p: MapNode, verb: string, obj: string, power: number): string {
  if (!verb) return '';
  const adv = POWER_ADV[power] || '';
  let s: string;
  if (!obj) s = `在${p.full}${adv}${verb}`;
  else {
    const isThing = p.facil.includes(obj) || (p.sn || []).includes(obj) || p.un === obj;
    s = isThing ? `在${p.full}的${obj}${adv}${verb}` : `在${p.full}对${obj}${adv}${verb}`;
  }
  return `${CMD_OPEN}${s}${CMD_CLOSE}`;
}
/* 在场角色:数据桥 NPC.*.是否在场(与 MVU 当前位置同一份 stat_data)。 */
function presentCast(): string[] {
  try {
    const d = (__win as unknown as { __thStatusBarData?: { getCurrentData?: () => unknown } })
      .__thStatusBarData?.getCurrentData?.() as Record<string, unknown> | undefined;
    const npc = d?.['NPC'] as Record<string, { 是否在场?: unknown }> | undefined;
    if (!npc) return [];
    return Object.keys(npc).filter(k => npc[k]?.['是否在场'] === true);
  } catch { return []; }
}
/* 路网邻点(8.7 那套 EDGES),卡片里可直接跳到邻座。 */
function adjacentOf(p: MapNode): MapNode[] {
  const out: MapNode[] = [];
  for (const e of mapEdges()) {
    const o = e.a === p.id ? nodeById(e.b) : e.b === p.id ? nodeById(e.a) : undefined;
    if (o) out.push(o);
  }
  return out;
}
/* 最近去过地点:注入过句子的才记数(日志是唯一数据,9-E)。 */
function recentPlaces(n: number): MapNode[] {
  return Object.entries(getMapLog())
    .filter(([, e]) => e.lastAt > 0)
    .sort((a, b) => b[1].lastAt - a[1].lastAt)
    .slice(0, n)
    .map(([full]) => mapNodes().find(x => x.full === full))
    .filter((x): x is MapNode => !!x);
}
/* 写酒馆输入框尾部。⚠ 宿主 textarea 在**父文档**,不在本 iframe;
   写完必须派 input 事件,否则酒馆不同步内部状态与自适应高度。 */
function toInputBox(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  try {
    const doc = (__win.parent?.document || __doc) as Document;
    const ta = doc.querySelector('#send_textarea') as HTMLTextAreaElement | null;
    if (!ta) return false;
    const cur = (ta.value || '').replace(/\s+$/, '');
    ta.value = cur ? `${cur}\n\n${t}` : t;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    try { ta.focus(); } catch { /* 聚焦失败不影响已写入的文本 */ }
    return true;
  } catch { return false; }
}

/* 13.3 瞌睡小猫。耳朵并进同一条 body 轮廓,不另画两枚三角(26px 高下会读成飘在头边的两块)。 */
function thmCat(): string {
  return `<svg class="thm-cat" viewBox="0 0 34 26" aria-hidden="true">
    <path class="body" d="M7 21c-2 0-3-1.4-3-3.4 0-3 2.2-5.4 5.2-5.8l-.8-3.4 3 2.2c1-.5 2.2-.8 3.4-.8s2.4.3 3.4.8l3-2.2-.8 3.4c3 .4 5.2 2.8 5.2 5.8 0 2-1 3.4-3 3.4z"/>
    <path class="line" d="M12 17.2c.6.5 1.4.5 2 0M18 17.2c.6.5 1.4.5 2 0"/>
    <text class="z z1" x="25" y="11">z</text><text class="z z2" x="27" y="8">z</text><text class="z z3" x="29" y="5">z</text>
  </svg>`;
}

/* 在场角色条:有人渲染头像钉,没人回落瞌睡猫。`data-cast` 可作动词对象。 */
function castHtml(cast: string[]): string {
  if (!cast.length) return `<span class="thm-castnone">${thmCat()}${esc(COPY.alone)}</span>`;
  return cast.map(n =>
    `<button class="thm-cast" data-cast="${esc(n)}" type="button" title="${esc(n)}">
      <span class="thm-av" style="background:var(--rg,#ff92b0)">${esc(n.slice(0, 1))}</span>
      <span class="thm-castname">${esc(n)}</span>
    </button>`).join('');
}
/* 卡片内快移条:路网邻点 + 最近去过(日志),点了直接换卡,不用退回地图。 */
function navHtml(p: MapNode): string {
  const chip = (id: string, short: string, kind: string) =>
    `<button class="thm-navchip" data-nav="${kind}" data-id="${esc(id)}" type="button">${esc(short)}</button>`;
  const adj = adjacentOf(p);
  const recent = recentPlaces(5).filter(r => r.id !== p.id);
  if (!adj.length && !recent.length) return '';
  return `<div class="thm-navrow">
    ${adj.length ? `<span class="thm-nav-lbl">附近</span>${adj.map(a => chip(a.id, a.short, 'adj')).join('')}` : ''}
    ${recent.length ? `<span class="thm-nav-lbl">最近去过</span>${recent.map(r => chip(r.id, r.short, 'recent')).join('')}` : ''}
  </div>`;
}

function cardHtml(p: MapNode, cast: string[]): string {
  const ph = dayPhaseOf(getWorldClock().hour);
  const art = artOf(p.full);
  const rg = regionGeo(p.rg)?.name || '';
  const seals = p.rules.map((r, i) =>
    `<button class="thm-seal" data-l3-seal="${i}" type="button" aria-expanded="false">${esc(r)}</button>`).join('');
  /* 「用」带 = 固定设施 + 「看」组(主要景观)+ 独有物,三带都走同一个 data-l3-obj 契约:
     点谁都能当动词宾语。景观(.thm-look)故意不画成按钮样,免得玩家点出「使用池心白汽柱」。
     独有物(.thm-hot-only)是该地唯一物件,玫瑰金那枚压不带。 */
  const hots = p.facil.map(f =>
    `<button class="thm-hot" data-l3-obj="${esc(f)}" type="button"><i></i>${esc(f)}</button>`).join('');
  /* 「看」组(主要景观)单独成行排在前 9 枚(独有物+设施)之下,免得和可用的一股脑挤在同一行。 */
  const looksArr = (p.sn || []).map(s =>
    `<button class="thm-look" data-l3-obj="${esc(s)}" type="button">${esc(s)}</button>`);
  const looks = looksArr.length ? `<span class="thm-looks">${looksArr.join('')}</span>` : '';
  const un = p.un ? `<button class="thm-hot thm-hot-only" data-l3-obj="${esc(p.un)}" type="button"><i></i>${esc(p.un)}</button>` : '';
  const kw = p.short || p.full;
  const placeEvo = getPlaces().find(x => x.name === p.full || x.name === p.short || x.name === p.id);
  const placeEvoHtml = placeEvo
    ? `<div class="thm-l3-placeevo" data-l3-place-evo="1" style="margin:6px 14px 0;padding:8px 10px;border-radius:10px;background:rgba(255,244,248,.92);border:1px solid rgba(239,106,128,.22);font-size:12px;display:grid;gap:4px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <b style="color:#b8435b"><i class="fa-solid fa-satellite-dish"></i> 此刻镜头外动静</b>
          <button class="thm-btn" data-l3-place-run="${esc(placeEvo.name)}" type="button" style="font-size:11px;padding:2px 8px">单推此处近况</button>
        </div>
        <div>${esc(placeEvo.busy || '（尚无最新动静，点右上按钮推演）')}</div>
        ${(placeEvo.who || placeEvo.mood || placeEvo.traces) ? `<div style="font-size:11px;opacity:.78">${[placeEvo.who ? `出没：${placeEvo.who}` : '', placeEvo.mood ? `氛围：${placeEvo.mood}` : '', placeEvo.traces ? `留痕：${placeEvo.traces}` : ''].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
      </div>`
    : `<div class="thm-l3-placeevo" data-l3-place-evo="1" style="margin:6px 14px 0;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.78);border:1px dashed rgba(239,106,128,.26);font-size:11.5px;display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span style="opacity:.78"><i class="fa-solid fa-location-dot"></i> 此地尚未纳入后台「地点演化」追踪</span>
        <button class="thm-btn" data-l3-place-track="1" type="button" style="font-size:11px;padding:2px 8px">加入地点演化</button>
      </div>`;
  return `<div class="thm-l3-card" data-l3-card="1" style="--rg:${paintColor(p.rg)}">
  <div class="thm-l3-art">${art ? `<img src="${esc(art)}" alt="">` : ''}</div>
  ${art ? '' : `<div class="thm-l3-artnote">${esc(COPY.noArt)}</div>`}
  <div class="thm-l3-head">
    <h3>${esc(p.full)}${p.aka ? `<span class="path"> 「${esc(p.aka)}」</span>` : ''}</h3>
    <span class="path">${esc(rg)} · ${esc(ALT_CN[p.alt] || p.alt)} · ${esc(PHASES[ph].n)}</span>
    <div class="thm-seals">${seals}</div>
    <div class="thm-spacer"></div>
    ${wbSwitchHtml(p)}
    <button class="thm-btn" data-l3-act="close" aria-label="关闭">✕</button>
  </div>
  <div class="thm-ruletext" data-l3-ruletext="1"></div>
  ${placeEvoHtml}
  <div class="thm-stage">
    ${art ? '' : `<div class="thm-l3-kw">${esc(kw)}</div>`}
    <div class="thm-band">${un}${hots}${looks}</div>
    <div class="thm-castrow">${castHtml(cast)}</div>
  </div>
  ${navHtml(p)}
  <div class="thm-rail">
    <div class="thm-verbs" data-l3-verbs="1"></div>
  </div>
  <div class="thm-l3-foot">
    <div class="thm-l3-talk">
      <div class="thm-l3-scene" data-l3-scene="1" role="button" tabindex="0" title="点一下跳过"></div>
      <div class="thm-l3-skip">点一下跳过</div>
      <div class="thm-prevwrap">
        <span class="thm-prev-hint" data-l3-prev-reset="1" role="button" tabindex="0" title="点此重新拼接">将注入的玩家指令 · 可直接改</span>
        <div class="thm-prev" data-l3-prev="1" contenteditable="true" role="textbox" aria-label="将注入的玩家指令" spellcheck="false"></div>
      </div>
    </div>
    <div class="thm-l3-side">
      <div class="thm-int" data-l3-int="1">${POWER.map((t, i) =>
    `<button data-l3-pw="${i}" type="button"${i === 1 ? ' class="on"' : ''}>${t}</button>`).join('')}</div>
      <button class="thm-primary" data-l3-act="go" type="button">前往此地</button>
      <button class="thm-star" data-l3-act="send" type="button">注入输入框</button>
    </div>
  </div>
  <div class="thm-flash" data-l3-flash="1"></div>
</div>`;
}

function cardQ<T extends Element>(rt: MapRT, sel: string): T | null {
  return rt.l3.querySelector<T>(sel);
}
/** 重画动词带 + 预览条。选中态与「没人时不许亮」都在这儿一处判。 */
function syncCard(rt: MapRT): void {
  const c = rt.card;
  const p = c ? nodeById(c.id) : null;
  if (!c || !p) return;
  const box = cardQ<HTMLElement>(rt, '[data-l3-verbs="1"]');
  if (box) {
    box.innerHTML = verbsOf(p).map(v => {
      /* 对人的动词:在场没人则画 .off(仍可点,点了提示要先有人)。 */
      const dead = VERB_NEEDS_CAST.has(v) && c.cast.length === 0;
      const on = c.verb === v;
      const cls = `thm-verb${on ? ' on' : ''}${dead ? ' off' : ''}`;
      return `<button class="${cls}" data-l3-verb="${esc(v)}" type="button">${esc(v)}</button>`;
    }).join('');
  }
  for (const el of rt.l3.querySelectorAll<HTMLElement>('[data-l3-obj]')) {
    el.classList.toggle('on', el.dataset.l3Obj === c.obj);
  }
  for (const el of rt.l3.querySelectorAll<HTMLElement>('[data-cast]')) {
    el.classList.toggle('on', el.dataset.cast === c.obj);
  }
  for (const el of rt.l3.querySelectorAll<HTMLElement>('[data-l3-pw]')) {
    el.classList.toggle('on', Number(el.dataset.l3Pw) === c.power);
  }
  const prev = cardQ<HTMLElement>(rt, '[data-l3-prev="1"]');
  /* ⚠ 只在组件态才覆写预览条:玩家一落字即自定义锁定(custom),之后再点动词/
     对象/力度都不碰他的手写,得点「✎ 已手写」回组件态才重拼。否则改字必丢。 */
  if (prev && !c.custom) prev.textContent = sentenceOf(p, c.verb, c.obj, c.power);
  const hint = cardQ<HTMLElement>(rt, '[data-l3-prev-reset="1"]');
  if (hint) {
    hint.textContent = c.custom ? '✎ 可改 · 点此重拼' : '将注入的玩家指令 · 可直接改';
    hint.classList.toggle('warn', !!c.custom);
  }
  if (prev) prev.classList.toggle('custom', !!c.custom);
}
function flashCard(rt: MapRT, msg: string): void {
  const el = cardQ<HTMLElement>(rt, '[data-l3-flash="1"]');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  rt.timers.push(__win.setTimeout(() => el.classList.remove('show'), 2600));
}
/* 打字机。只动 textContent 不动布局(容器已按两行占住 min-height)。
   ⚠ 进度按**墙钟**算,不按 tick 数累加:定时器一旦被宿主节流(隐藏页/后台标签),
     按 tick 累加会把整段拖长数倍,按墙钟算则只是变粗,总时长不变。 */
const TYPE_CPS = 48;
function typeScene(rt: MapRT, text: string): void {
  const el = cardQ<HTMLElement>(rt, '[data-l3-scene="1"]');
  if (!el) return;
  if (rt.card) { __win.clearInterval(rt.card.typer); rt.card.typer = 0; }
  el.textContent = '';
  el.classList.add('typing');
  const t0 = winNow();
  const id = __win.setInterval(() => {
    if (!rt.card || RT !== rt) { __win.clearInterval(id); return; }
    const n = Math.floor((winNow() - t0) / 1000 * TYPE_CPS);
    el.textContent = text.slice(0, n);
    if (n >= text.length) { __win.clearInterval(id); rt.card.typer = 0; el.classList.remove('typing'); }
  }, 42);
  if (rt.card) rt.card.typer = id;
}
function skipType(rt: MapRT, text: string): void {
  const el = cardQ<HTMLElement>(rt, '[data-l3-scene="1"]');
  if (!rt.card?.typer || !el) return;
  __win.clearInterval(rt.card.typer); rt.card.typer = 0;
  el.textContent = text; el.classList.remove('typing');
}

/* 场景文本。优先读种子表「时段景象」四相原文(p.sc,晨昼昏夜与 PHASES 同序);
   缺字段的地点(如云顶仙居)落回 env 前缀兜底。 */
const PHASE_ORDER: Record<DayPhase, 0 | 1 | 2 | 3> = { dawn: 0, day: 1, dusk: 2, night: 3 };
function sceneText(p: MapNode): string {
  const ph = dayPhaseOf(getWorldClock().hour);
  const raw = p.sc?.[PHASE_ORDER[ph]]?.trim();
  return raw ? raw : `${PHASES[ph].n}。${p.env}`;
}
function openPlaceCard(rt: MapRT, p: MapNode): void {
  // 仅当点击的是主角当前所在地点时展示 MVU 在场角色，避免远方地点错显随行同伴
  const cast = rt.cur && p.id === rt.cur ? presentCast() : [];
  rt.card = { id: p.id, verb: '', obj: '', power: 1, typer: 0, cast, custom: false };
  rt.l3.innerHTML = cardHtml(p, cast);
  /* 先 offsetWidth 逼出 style resolve 再加类:地图跑在常 0 尺寸的 iframe,
     rAF 被暂停时挂 rAF 的写法会让卡停在 opacity:0(同 seatCamera 那条)。 */
  void rt.l3.offsetWidth;
  rt.l3.classList.add('show');
  syncCard(rt);
  typeScene(rt, sceneText(p));
  cardQ<HTMLElement>(rt, '[data-l3-act="close"]')?.focus();
}
function closePlaceCard(rt: MapRT): void {
  if (!rt.card) return;
  if (rt.card.typer) __win.clearInterval(rt.card.typer);
  rt.card = null;
  rt.l3.classList.remove('show');
  rt.l3.innerHTML = '';
  try { rt.shell.focus(); } catch { /* 焦点回不去不影响关闭 */ }
}
/** 卡内的单行横向词组带（设施/景观、附近地点）。
 *
 * 这些带子原来是 `flex-wrap:wrap` 铺开，光胶囊就吃掉 6 行、正文被挤成两行，
 * 所以粉白版压成 `overflow-x:auto` 的单行。但桌面鼠标没有横向滚轮：
 *   · 滚轮只有 deltaY，浏览器不会替 `overflow-x` 容器转成横滚；
 *   · 胶囊是按钮，按住拖动既不选中也不滚，等于这条路走不通。
 * 这里补三件事：滚轮纵向→横向、按住拖拽、拖完吞掉随之而来的那次 click
 * （否则一拖就误选了胶囊、把卡重渲染掉）。
 * 只在真的溢出时才接管，没溢出时滚轮照常滚外层页面。 */
function bindBands(rt: MapRT): void {
  const SEL = '.thm-band, .thm-navrow';
  const sig = { signal: rt.ac.signal };
  const overflowX = (el: HTMLElement) => el.scrollWidth - el.clientWidth;
  let drag: { el: HTMLElement; x: number; left: number; moved: number } | null = null;
  let swallowUntil = 0;

  rt.l3.addEventListener('wheel', e => {
    const el = (e.target as HTMLElement).closest?.(SEL) as HTMLElement | null;
    if (!el) return;
    const max = overflowX(el);
    if (max <= 1) return;
    /* 横向滚轮优先（触控板双指横滑），否则拿竖向滚轮顶 */
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    /* 已经到底还想往外滚，就交还给外层 —— 别把整页/卡的滚动锁死 */
    if ((el.scrollLeft <= 0 && d < 0) || (el.scrollLeft >= max - 1 && d > 0)) return;
    e.preventDefault();
    el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + d));
  }, { passive: false, signal: rt.ac.signal });

  rt.l3.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const el = (e.target as HTMLElement).closest?.(SEL) as HTMLElement | null;
    if (!el || overflowX(el) <= 1) return;
    drag = { el, x: e.clientX, left: el.scrollLeft, moved: 0 };
  }, sig);

  rt.l3.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > drag.moved) drag.moved = Math.abs(dx);
    if (drag.moved < 4) return;      // 4px 以内仍算点击，不抢
    if (!drag.el.hasPointerCapture?.(e.pointerId)) {
      try { drag.el.setPointerCapture(e.pointerId); } catch { /* 退回普通事件流 */ }
    }
    drag.el.classList.add('is-drag');
    drag.el.scrollLeft = drag.left - dx;
    e.preventDefault();
  }, sig);

  const endDrag = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.el.classList.remove('is-drag');
    if (d.el.hasPointerCapture?.(1)) { /* capture 由浏览器在 pointerup 自动释放 */ }
    /* 拖过就不是点击：留 300ms 窗口把紧随其后的 click 吃掉 */
    if (d.moved >= 4) swallowUntil = performance.now() + 300;
  };
  rt.l3.addEventListener('pointerup', endDrag, sig);
  rt.l3.addEventListener('pointercancel', endDrag, sig);
  rt.l3.addEventListener('click', e => {
    if (performance.now() >= swallowUntil) return;
    swallowUntil = 0;
    e.stopPropagation();
    e.preventDefault();
  }, { capture: true, signal: rt.ac.signal });
}

/** 卡内一处委托。返回 true = 已消费,别让外层再当地图操作处理。 */
function onCardClick(rt: MapRT, t: HTMLElement): boolean {
  const c = rt.card;
  const p = c ? nodeById(c.id) : null;
  if (!c || !p) return false;
  if (t.closest('[data-l3-act="close"]')) { closePlaceCard(rt); return true; }
  if (t.closest('[data-l3-place-track="1"]')) {
    addPlace(p.full, p.wb || undefined);
    thToast(`已将「${p.full}」加入后台地点演化`, 'success');
    openPlaceCard(rt, p);
    return true;
  }
  const runEvoBtn = t.closest<HTMLElement>('[data-l3-place-run]');
  if (runEvoBtn) {
    const pname = runEvoBtn.dataset.l3PlaceRun || p.full;
    runEvoBtn.setAttribute('disabled', 'disabled');
    runEvoBtn.textContent = '推演中…';
    void runSinglePlaceAdvance(pname).finally(() => {
      if (RT === rt && rt.card?.id === p.id) openPlaceCard(rt, p);
    });
    return true;
  }
  if (t.closest('[data-l3-wb="1"]')) { void toggleCardWb(rt, p); return true; }
  if (t.closest('[data-l3-prev-reset="1"]')) {
    if (c.custom) { c.custom = false; syncCard(rt); }
    return true;
  }
  const seal = t.closest<HTMLElement>('[data-l3-seal]');
  if (seal) {
    const i = Number(seal.dataset.l3Seal);
    const box = cardQ<HTMLElement>(rt, '[data-l3-ruletext="1"]');
    const open = seal.classList.contains('open');
    for (const s of rt.l3.querySelectorAll<HTMLElement>('[data-l3-seal]')) {
      s.classList.remove('open'); s.setAttribute('aria-expanded', 'false');
    }
    if (box) {
      if (open) box.classList.remove('show');
      else {
        box.textContent = p.rules[i] || '';
        box.classList.add('show');
        seal.classList.add('open'); seal.setAttribute('aria-expanded', 'true');
      }
    }
    return true;
  }
  const cst = t.closest<HTMLElement>('[data-cast]');
  if (cst) {
    const n = cst.dataset.cast || '';
    c.obj = c.obj === n ? '' : n;
    if (!c.verb) c.verb = '交谈';
    syncCard(rt); return true;
  }
  const obj = t.closest<HTMLElement>('[data-l3-obj]');
  if (obj) {
    const v = obj.dataset.l3Obj || '';
    c.obj = c.obj === v ? '' : v;
    if (!c.verb) c.verb = obj.classList.contains('thm-look') ? '观察' : '使用';
    syncCard(rt); return true;
  }
  const vb = t.closest<HTMLElement>('[data-l3-verb]');
  if (vb) {
    const v = vb.dataset.l3Verb || '';
    if (VERB_NEEDS_CAST.has(v)) {
      if (!c.cast.length) { flashCard(rt, `${COPY.alone}——「${v}」得先有人在场`); return true; }
      if (!c.cast.includes(c.obj)) { flashCard(rt, `「${v}」对谁——先点一位在场的人`); return true; }
    }
    c.verb = c.verb === v ? '' : v;
    syncCard(rt); return true;
  }
  const pw = t.closest<HTMLElement>('[data-l3-pw]');
  if (pw) { c.power = Number(pw.dataset.l3Pw) as 0 | 1 | 2; syncCard(rt); return true; }
  const nav = t.closest<HTMLElement>('[data-nav]');
  if (nav) {
    const np = nodeById(nav.dataset.id || '');
    if (np && np.id !== rt.card?.id) openPlaceCard(rt, np);
    return true;
  }
  if (t.closest('[data-l3-scene="1"]')) { skipType(rt, sceneText(p)); return true; }
  if (t.closest('[data-l3-act="send"]')) {
    const txt = cardQ<HTMLElement>(rt, '[data-l3-prev="1"]')?.textContent || '';
    if (!txt.trim()) { flashCard(rt, '先挑一个动词'); return true; }
    if (toInputBox(txt)) { logVisit(p.full, txt.trim()); thToast('已写进输入框', 'success'); closePlaceCard(rt); }
    else thToast('没找到酒馆输入框', 'warn');
    return true;
  }
  if (t.closest('[data-l3-act="go"]')) { void goPlace(rt, p); return true; }
  return !!t.closest('[data-l3-card="1"]');   // 卡面空白处吃掉点击,不穿透到地图
}

/** 只换卡头那一枚开关,不走 syncCard —— 动词带与预览条的选中态不该被世界书操作重置。 */
function syncWbSwitch(rt: MapRT, p: MapNode): void {
  const old = cardQ<HTMLElement>(rt, '[data-l3-wb="1"]');
  if (!old) return;
  const html = wbSwitchHtml(p);
  if (!html) { old.remove(); return; }
  old.outerHTML = html;
}
/* ⚠ 方向必须由**真实世界书**定,不能用注册表算 `!enabled`:种子表里有、注册表没登记的
   地点会被算成"当前未开"⇒ 已经开着的从卡上永远关不掉。同名多份一起翻。 */
async function toggleCardWb(rt: MapRT, p: MapNode): Promise<void> {
  const info = wbInfoOf(p);
  if (!info) { flashCard(rt, '此地没有对应的世界书条目'); return; }
  let rows: LocEntry[];
  try { rows = (await scanLocEntries()).filter(r => r.name === info.name); }
  catch (e) { void e; flashCard(rt, '读不到世界书,确认角色卡已绑定'); return; }
  if (RT !== rt) return;
  if (!rows.length) { syncWbSwitch(rt, p); flashCard(rt, `未找到世界书条目:${info.name}`); return; }
  const next = !rows.some(r => r.enabled);
  try {
    for (const r of rows) await updateInspectorEntry(r.book, r.uid, en => ({ ...en, enabled: next }));
  } catch (e) { void e; flashCard(rt, '写入世界书失败'); return; }
  await refreshManagedStatesAfterWorldbookEdit();
  await scanLocEntries();       // 刷缓存,开关与光片都读它
  if (RT !== rt) return;
  syncWbSwitch(rt, p);
  applyBookmarkStates(rt);
  flashCard(rt, next ? `已开启世界书:${info.name}` : `已关闭世界书:${info.name}`);
  if (!rt.books.hidden) void refreshBooks(rt);
}

/* ⚠ MVU 叶子可能是 `[值, 说明]` 形态(readMvuLoc 就按这个读)⇒ 写回必须保住原形状,
   直接赋字符串会把说明那一项抹掉。 */
function setLeaf(host: Record<string, unknown>, key: string, val: string): void {
  const cur = host[key];
  if (Array.isArray(cur)) { (cur as unknown[])[0] = val; return; }
  host[key] = val;
}
async function goPlace(rt: MapRT, p: MapNode): Promise<void> {
  const c = rt.card;
  if (!c) return;
  const cfg = getMapCfg();
  /* 前往细分:移动(改 MVU 位置/刷地图) × 下发「前往指令」两正交效应,玩家三选一。
     confirmGo 关 = 默认两者兼顾,不弹。 */
  let mode = 'both';
  if (cfg.confirmGo) {
    const m = await thChoose({
      title: '前往 ' + (p.short || p.full),
      options: [
        { value: 'move', label: '只修改变量', desc: '角色移动,不向模型下发指令', primary: true },
        { value: 'both', label: '两者兼顾', desc: '移动 + 生成「前往」指令' },
        { value: 'cmd', label: '只注入指令', desc: '生成「前往」指令,位置不变' },
      ],
    });
    if (!m) return;
    mode = m;
  }
  const move = mode !== 'cmd';
  const cmd = mode !== 'move';
  if (move) {
    const rg = regionGeo(p.rg)?.name || '';
    try {
      const d = (__win as unknown as { __thStatusBarData?: { getCurrentData?: () => unknown } })
        .__thStatusBarData?.getCurrentData?.() as Record<string, unknown> | undefined;
      if (d) {
        const w = d['世界信息'] as Record<string, unknown> | undefined;
        if (w) { if (rg) setLeaf(w, '当前所处区域名称', rg); setLeaf(w, '具体位置', p.full); }
        const uk = getUserKey(d as Record<string, any>);
        const u = d[uk] as Record<string, unknown> | undefined;
        if (u) setLeaf(u, '位置', p.full);
        saveData(d as Record<string, any>);
        try { renderCurrent(); } catch { /* ignore */ }
      }
    } catch (e) { void e; thToast('位置没写进变量,只记了日志', 'warn'); }
    logVisit(p.full);
    rt.rawLoc = p.full; rt.cur = p.id;
    decorateCurrent(rt); syncHere(rt); refreshLOD(rt, true);
    centerOn(rt, p.x, p.y, rt.cam.s, 420);
  }
  if (cmd) {
    /* 不下发自动注入:把「前往指令」填进预览条,玩家确认/改后再点注入。
       ⚠ custom 锁住,否则再点动词会把这份待确认指令冲掉。 */
    c.custom = true;
    const prev = cardQ<HTMLElement>(rt, '[data-l3-prev="1"]');
    if (prev) prev.textContent = `${CMD_OPEN}前往${p.full}${CMD_CLOSE}`;
    syncCard(rt);   // custom 态同步 hint/边框,不覆写预览条
    cardQ<HTMLElement>(rt, '[data-l3-act="send"]')?.focus();
  } else {
    closePlaceCard(rt);
  }
  thToast(cmd && !move ? `已生成「前往${p.full}」指令,待注入` : COPY.goOk, 'success');
}

/* ===================== 事件绑定 ===================== */
/* 12-1 禁 inline onclick:一律 data 属性 + iframe 内 addEventListener 委托。
   全部监听吃同一个 AbortController,destroyMap 一次 abort 收干净(12-16)。 */
function bindEvents(rt: MapRT): void {
  const sig = { signal: rt.ac.signal };
  rt.view.addEventListener('wheel', e => {
    /* 抽屉/地点卡自己的滚轮用于滚动正文，不能顺手缩放背后的地图。 */
    if ((e.target as HTMLElement).closest?.('.mk-drawer,.mk-l3')) return;
    e.preventDefault();
    const r = rt.view.getBoundingClientRect();
    zoomAt(rt, e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? ZSTEP : 1 / ZSTEP);
  }, { passive: false, signal: rt.ac.signal });

  rt.view.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    /* 缩放/归位/小地图/抽屉等控件不是拖图起点。旧流程会先进入 drag，
       手点稍有位移就 setPointerCapture，随后 click 被改写到 view，按钮静默失效。 */
    if (target.closest?.('button,input,select,textarea,a,[data-thm-act],.mk-mini,.mk-drawer,.mk-l3')) return;
    const node = target.closest?.('.mk-node') as HTMLElement | null;
    if (node && rt.view.classList.contains('edit')) { startNodeDrag(rt, e, node); return; }
    rt.drag = { px: e.clientX, py: e.clientY, t: performance.now(), moved: 0 };
    rt.moved = 0;                        // 位移量的寿命是一次手势,不许跨手势留到下一发 click
    rt.vel.x = rt.vel.y = 0;
    rt.view.classList.add('dragging');
    ensureLoop(rt);
  }, sig);
  rt.view.addEventListener('pointermove', e => {
    if (rt.nodeDrag) { moveNodeDrag(rt, e); return; }
    if (!rt.drag) return;
    const dx = e.clientX - rt.drag.px, dy = e.clientY - rt.drag.py;
    rt.drag.px = e.clientX; rt.drag.py = e.clientY;
    rt.drag.moved += Math.abs(dx) + Math.abs(dy);
    /* 指针捕获必须**等真拖起来**才要,不能在 pointerdown 就要:
       捕获会把随后的 click 目标改写成捕获元素本身 ⇒ view 内一切按钮
       (缩放条 / 归位 / 编辑条 / 丝带)的 [data-thm-act] 委托全部失配,静默失效。
       DRAG_MIN 之后才捕获:纯点击一路不捕获,拖拽照旧拿得到越界后的 move。 */
    if (rt.drag.moved > DRAG_MIN && !rt.dragCap) {
      rt.dragCap = true;
      try { rt.view.setPointerCapture(e.pointerId); } catch { /* 捕获失败退回普通事件流 */ }
    }
    const now = performance.now(), dt = Math.max(1, now - rt.drag.t);
    rt.drag.t = now;
    const o = overflow(rt);
    rt.cam.x += dx * (o.x ? 0.34 : 1);   // 越界时位移打三折 = 橡皮筋阻尼
    rt.cam.y += dy * (o.y ? 0.34 : 1);
    rt.vel.x = (dx / dt) * 16; rt.vel.y = (dy / dt) * 16;
    clampCam(rt, true);
    if (!rt.panRaf) {
      rt.panRaf = __win.requestAnimationFrame(() => {
        rt.panRaf = 0;
        if (RT === rt) applyCam(rt);
      });
    }
  }, sig);
  const endDrag = (e?: PointerEvent) => {
    if (rt.nodeDrag) { endNodeDrag(rt); return; }
    if (!rt.drag) return;
    const moved = rt.drag.moved;
    rt.drag = null;
    rt.view.classList.remove('dragging');
    if (e && rt.dragCap) { try { rt.view.releasePointerCapture(e.pointerId); } catch { /* 已释放 */ } }
    rt.dragCap = false;
    rt.moved = moved;                    // 紧随其后那一发 click 靠它判是拖是点
    if (moved <= DRAG_MIN) { rt.vel.x = rt.vel.y = 0; }
    else { ensureLoop(rt); }
    saveCam(rt.cam.x, rt.cam.y, rt.cam.s);   // 12-20 相机位跨刷新保留
  };
  rt.view.addEventListener('pointerup', endDrag, sig);
  rt.view.addEventListener('pointercancel', endDrag, sig);

  // 双击节点 = 居中 + 轻推近(9.9)
  rt.view.addEventListener('dblclick', e => {
    const node = (e.target as HTMLElement).closest?.('.mk-node') as HTMLElement | null;
    if (!node) return;
    /* 第二击到了 ⇒ 撤掉单击排的开卡,双击只居中。两者共用同一个目标,
       不撤就会既居中又开卡,而开的那张还盖住刚居中的画面。 */
    if (rt.cardWait) { __win.clearTimeout(rt.cardWait); rt.cardWait = 0; }
    const p = nodeById(node.dataset.id || '');
    if (p) centerOn(rt, p.x, p.y, Math.min(MAX_S, rt.cam.s * 1.5), 420);
  }, sig);

  // 预览条落字 → 自定义锁定。contenteditable 键入冒泡 input;程序 textContent 覆写不冒泡,不会误锁
  rt.root.addEventListener('input', e => {
    if (!rt.card || rt.card.custom) return;
    if (!(e.target as HTMLElement).closest?.('[data-l3-prev="1"]')) return;
    rt.card.custom = true;
    syncCard(rt);
  }, sig);

  // 顶栏 / 缩放条 / 编辑条:一处委托,按 data-thm-act 分派
  rt.root.addEventListener('click', e => {
    /* 抽屉开着、点的是抽屉外 → 先关抽屉,不落到地图操作。 */
    /* 点抽屉外先收抽屉；但这一击若落在顶栏按钮上，收完还要放行去执行那个动作 ——
       否则「开着设置再点已开书」会被吞掉，看起来像按钮坏了。 */
    const topAct = (e.target as HTMLElement).closest?.('[data-thm-act]');
    const dd = rt.setDrawer;
    if (!dd.hidden && !dd.contains(e.target as Node)) { closeSettings(rt); if (!topAct) return; }
    if (!rt.books.hidden && !rt.books.contains(e.target as Node)) { closeBooks(rt); if (!topAct) return; }
    /* 卡内点击最先判:卡是 root 的后代,事件会冒到这儿,不先吃掉就会被
       下面几条当成地图操作(如卡面落在某个 cluster 上就跳去聚焦那个辖区)。 */
    if (rt.card && onCardClick(rt, e.target as HTMLElement)) return;
    if ((e.target as HTMLElement).closest?.('[data-tag-clear]')) {
      rt.tagFilter = '';
      applyFilter(rt);
      refreshTagPop(rt);
      return;
    }
    const chip = (e.target as HTMLElement).closest?.('.thm-tagchip') as HTMLElement | null;
    if (chip && !chip.classList.contains('empty')) { pickTag(rt, chip.dataset.tagVal || ''); return; }
    /* 弹窗自身吃掉剩余点击（标题、页脚），别让它穿透到地图上去 */
    if (!rt.tagpop.hidden && rt.tagpop.contains(e.target as Node)) return;
    const t = (e.target as HTMLElement).closest?.('[data-thm-act]') as HTMLElement | null;
    if (t) { void onAct(rt, t.dataset.thmAct || ''); return; }
    const node = (e.target as HTMLElement).closest?.('.mk-node') as HTMLElement | null;
    if (node && !rt.view.classList.contains('edit')) {
      /* 拖完浏览器会补一发 click,落点还在节点上 ⇒ 一拖就开卡。按位移量挡掉。 */
      if (rt.moved > DRAG_MIN) { rt.moved = 0; return; }
      const p = nodeById(node.dataset.id || '');
      /* 单击开卡与双击居中抢同一个目标:先等 DBL_WAIT,没等到第二击才开。
         直接开的话第一击就把卡铺上来,第二击落在卡上,dblclick 永远凑不齐。 */
      if (p) {
        if (rt.cardWait) __win.clearTimeout(rt.cardWait);
        rt.cardWait = __win.setTimeout(() => { rt.cardWait = 0; if (RT === rt) openPlaceCard(rt, p); }, DBL_WAIT);
      }
      return;
    }
    const cl = (e.target as HTMLElement).closest?.('[data-thm-cluster]') as HTMLElement | null;
    if (cl) { focusRegion(rt, cl.dataset.thmCluster || ''); return; }
    // 小舆图点按移动视野：把点击落在 SVG 内的归一化坐标映射到世界坐标并平滑居中
    const mini = (e.target as HTMLElement).closest?.('.mk-mini') as HTMLElement | null;
    if (mini) {
      const svgEl = (mini.querySelector('[data-mk-mini-svg="1"]') as HTMLElement | null) || mini;
      const r = svgEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const rx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        const ry = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
        centerOn(rt, rx * WORLD_W, ry * WORLD_H, rt.cam.s, 260);
      }
      return;
    }
    const here = (e.target as HTMLElement).closest?.('[data-thm-here="1"]');
    if (here) focusCur(rt);
  }, sig);
  rt.root.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const here = (e.target as HTMLElement).closest?.('[data-thm-here="1"]');
    if (here) { e.preventDefault(); focusCur(rt); return; }
    const rb = (e.target as HTMLElement).closest?.('.mk-rbb') as HTMLElement | null;
    if (rb) { e.preventDefault(); toggleAlt(rt, rb.dataset.alt || ''); }
  }, sig);

  /* 设置抽屉:容器级委托,内层 innerHTML 每次重渲染,监听只绑一次。 */
  bindSettings(rt);
  bindBooks(rt);

  /* 顶栏搜索(9 G 36):回车飞到首个命中的节点,清掉标签/高度过滤让他们现行。 */
  rt.root.querySelector<HTMLInputElement>('[data-thm-search="1"]')?.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const v = (e.target as HTMLInputElement).value.trim();
    if (!v) return;
    const p = matchNode(v);
    if (!p) { thToast(COPY.noResult, 'warn'); return; }
    if (rt.tagFilter) { rt.tagFilter = ''; applyFilter(rt); }
    const act = rt.altFocus; if (act) setAltFocus(rt, '', false);
    flashNode(rt, p.id);
    centerOn(rt, p.x, p.y, Math.max(rt.cam.s, 1.25), 520);
    refreshTagPop(rt);
  }, sig);

  /* 标签下拉按视野外的点关闭(9 G 36)。 */
  rt.root.addEventListener('click', e => {
    if (rt.tagpop.hidden) return;
    if (rt.tagpop.contains(e.target as Node) || (e.target as HTMLElement).closest?.('[data-thm-act="tags"]')) return;
    rt.tagpop.hidden = true;
    syncTopState(rt);
  }, sig);

  // 丝带三档态机
  const ribbon = rt.root.querySelector<HTMLElement>('[data-thm-ribbon="1"]');
  if (ribbon) {
    ribbon.addEventListener('mouseover', e => {
      const b = (e.target as HTMLElement).closest?.('.mk-rbb') as HTMLElement | null;
      if (b) setAltFocus(rt, b.dataset.alt || '', true);
    }, sig);
    ribbon.addEventListener('mouseleave', () => setAltFocus(rt, rt.altFocus, true), sig);
    ribbon.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest?.('.mk-rbb') as HTMLElement | null;
      if (b) toggleAlt(rt, b.dataset.alt || '');
    }, sig);
  }

  /* hover 飞出卡:按住/拖拽时不出卡。 */
  rt.nodes.addEventListener('mouseover', e => {
    if (rt.drag || rt.nodeDrag || rt.view.classList.contains('dragging')) return;
    const node = (e.target as HTMLElement).closest?.('.mk-node') as HTMLElement | null;
    if (!node) { hideFly(rt); return; }
    const p = nodeById(node.dataset.id || '');
    if (!p) { hideFly(rt); return; }
    showFly(rt, p);
  }, sig);
  rt.nodes.addEventListener('mouseout', e => {
    const node = (e.target as HTMLElement).closest?.('.mk-node') as HTMLElement | null;
    if (node) hideFly(rt);
  }, sig);

  /* 键盘(PC 专属,9.9)。⚠ 绑在 shell 上不绑 window:地图是 modal 里的一块,
     绑 window 会在地图关掉后仍然吃掉宿主页的方向键。 */
  rt.shell.setAttribute('tabindex', '-1');
  rt.shell.addEventListener('keydown', e => {
    /* 抽屉开着时只接 Esc,方向键不推相机。 */
    if (!rt.setDrawer.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSettings(rt); }
      return;
    }
    if (!rt.books.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeBooks(rt); }
      return;
    }
    /* 卡开着时先接 Esc 并 stopPropagation:宿主 modal 的 Esc 监听在更外层,
       不截住就会连地图那层 modal 一起关掉。方向键同样不许漏下去推相机。 */
    if (rt.card) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePlaceCard(rt); }
      return;
    }
    const step = 90;
    if (e.key === 'ArrowLeft') { rt.cam.x += step; clampCam(rt); applyCam(rt); }
    else if (e.key === 'ArrowRight') { rt.cam.x -= step; clampCam(rt); applyCam(rt); }
    else if (e.key === 'ArrowUp') { rt.cam.y += step; clampCam(rt); applyCam(rt); }
    else if (e.key === 'ArrowDown') { rt.cam.y -= step; clampCam(rt); applyCam(rt); }
    else if (e.key === '+' || e.key === '=') zoomAt(rt, vw(rt) / 2, vh_(rt) / 2, ZSTEP);
    else if (e.key === '-' || e.key === '_') zoomAt(rt, vw(rt) / 2, vh_(rt) / 2, 1 / ZSTEP);
    else if (e.key === 'Home') { e.preventDefault(); goHome(rt); }
    else return;
    e.preventDefault();
  }, sig);

  /* 12-21 prefers-reduced-motion 直接落最低档并锁档,不另写一套关动画的规则。 */
  const rm = __win.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (rm) {
    rt.reduceMotion = !!rm.matches;
    if (rt.reduceMotion) applyPerfTier(rt);
    rm.addEventListener?.('change', ev => {
      rt.reduceMotion = !!ev.matches;
      applyPerfTier(rt);
    }, sig);
  }

  /* 用 ResizeObserver 而不是 window.resize:modal 宽度会因内容变化改,而视口没动。
     回调里连同尺寸缓存一起刷。 */
  if (typeof ResizeObserver !== 'undefined') {
    rt.ro = new ResizeObserver(() => {
      rt.vwNow = rt.view.clientWidth; rt.vhNow = rt.view.clientHeight;
      clampCam(rt); applyCam(rt);
    });
    rt.ro.observe(rt.view);
  } else {
    __win.addEventListener('resize', () => {
      rt.vwNow = rt.view.clientWidth; rt.vhNow = rt.view.clientHeight;
      clampCam(rt); applyCam(rt);
    }, sig);
  }
}
function toggleAlt(rt: MapRT, a: string): void {
  rt.altFocus = rt.altFocus === a ? '' : a;   // 再点同一带 = 解锁
  setAltFocus(rt, rt.altFocus);
}
function openCustomPlacesPanel(rt: MapRT, isRefresh = false): void {
  const pack = getActiveWorldPack();
  const isFrostMoon = pack.id === 'frost_moon';
  const managedLocs = Object.keys(getManagedItems('location') || {});
  const trackedPlaces = getPlaces();
  const trackedByName = new Map(trackedPlaces.map(p => [p.name, p]));
  const customList = getCustomMapPlaces();
  const allNames = new Set<string>([...customList.map(c => c.name), ...trackedPlaces.map(p => p.name), ...managedLocs]);
  const rows = [...allNames].map(name => {
    const custom = customList.find(c => c.name === name);
    const evo = trackedByName.get(name);
    return `<div style="display:grid;gap:6px;padding:10px 12px;border-radius:12px;border:1px solid #f0dfe8;background:#fff">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div><b>${esc(name)}</b>${custom?.region ? ` <span style="font-size:11px;opacity:.7">· ${esc(custom.region)}</span>` : ''}${evo ? ` <span style="font-size:11px;color:#b8435b;background:#fff0f4;padding:1px 6px;border-radius:999px">演化追踪中</span>` : ''}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${evo
            ? `<button class="th-btn th-btn-mini" data-cp-run="${esc(name)}" type="button">单推近况</button>`
            : `<button class="th-btn th-btn-mini" data-cp-track="${esc(name)}" type="button">加入演化</button>`}
          ${custom ? `<button class="th-btn th-btn-mini" data-cp-del="${esc(custom.id)}" type="button" style="color:#c93d5a">删除</button>` : ''}
        </div>
      </div>
      ${custom?.desc ? `<div style="font-size:12px;opacity:.82">${esc(custom.desc)}</div>` : ''}
      ${evo?.busy ? `<div style="font-size:12px;color:#8a4054;background:#fff7fa;padding:6px 8px;border-radius:8px"><b>镜头外动静：</b>${esc(evo.busy)}${evo.mood ? ` · 氛围：${esc(evo.mood)}` : ''}</div>` : ''}
    </div>`;
  }).join('');
  const html = `<div data-cp-root style="padding:16px;display:grid;gap:12px;max-height:74vh;overflow:auto">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <div>
        <div style="font-size:14px;font-weight:700">当前世界观：${esc(pack.name)}</div>
        <div style="font-size:12px;opacity:.76">${isFrostMoon ? '霜月仙宫模式已自带 202+ 画卷节点；此处可补充你的自定义地点或集中查看地点演化动静。' : '非霜月世界观下，系统自动聚合已绑定的地点资产与自定义节点，可直接纳入「地点演化」并追踪镜头外近况。'}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="th-btn th-btn-mini" data-cp-back type="button">← 返回地图</button>
        <button class="th-btn th-btn-mini th-btn-primary" data-cp-add type="button">＋ 新建自定义地点</button>
      </div>
    </div>
    <div style="display:grid;gap:8px">${rows || '<div style="text-align:center;padding:24px;opacity:.65;font-size:13px">暂无自定义或世界书地点，点击右上角「新建自定义地点」添加。</div>'}</div>
  </div>`;
  openModal2('世界地点与自定义节点', html, { maxWidth: 'min(760px,94vw)', replace: isRefresh });
  setTimeout(() => {
    const box = qs2<HTMLElement>('[data-cp-root]');
    if (!box) return;
    box.addEventListener('click', ev => {
      const el = ev.target as HTMLElement;
      if (el.closest('[data-cp-back]')) { closeModal2(); return; }
      if (el.closest('[data-cp-add]')) {
        void (async () => {
          const name = (await thPrompt({ title: '新建自定义地点', placeholder: '如：阿克塞尔冒险者公会 / 城南旧书店' }) || '').trim();
          if (!name) return;
          const region = (await thPrompt({ title: '所属区域（可选）', placeholder: '如：新手城镇 / 港区' }) || '').trim();
          const desc = (await thPrompt({ title: '地点简述（可选）', placeholder: '一句话描绘氛围与标志物' }) || '').trim();
          addCustomMapPlace(name, { region, desc });
          addPlace(name);
          thToast(`已添加「${name}」并加入地点演化`, 'success');
          openCustomPlacesPanel(rt, true);
        })();
        return;
      }
      const delBtn = el.closest<HTMLElement>('[data-cp-del]');
      if (delBtn) {
        const id = delBtn.dataset.cpDel || '';
        if (id) { removeCustomMapPlace(id); thToast('已删除自定义地点', 'success'); openCustomPlacesPanel(rt, true); }
        return;
      }
      const trkBtn = el.closest<HTMLElement>('[data-cp-track]');
      if (trkBtn) {
        const nm = trkBtn.dataset.cpTrack || '';
        if (nm) { addPlace(nm); thToast(`已将「${nm}」加入地点演化`, 'success'); openCustomPlacesPanel(rt, true); }
        return;
      }
      const runBtn = el.closest<HTMLElement>('[data-cp-run]');
      if (runBtn) {
        const nm = runBtn.dataset.cpRun || '';
        if (nm) {
          runBtn.setAttribute('disabled', 'disabled');
          runBtn.textContent = '推演中…';
          void runSinglePlaceAdvance(nm).finally(() => openCustomPlacesPanel(rt, true));
        }
      }
    });
  }, 40);
}

async function onAct(rt: MapRT, act: string): Promise<void> {
  if (act === 'custom-places') { openCustomPlacesPanel(rt); return; }
  if (act === 'zin') { zoomAt(rt, vw(rt) / 2, vh_(rt) / 2, ZSTEP); return; }
  if (act === 'zout') { zoomAt(rt, vw(rt) / 2, vh_(rt) / 2, 1 / ZSTEP); return; }
  if (act === 'home') { goHome(rt); return; }
  if (act === 'back') { closeAllModal2(); return; }
  if (act === 'list') {
    /* 列表视图 = 现有 modal 原样。⚠ 它走**一级** modal 而地图在二级 ——
       不先退二级,列表会开在地图那层遮罩底下(看着像"渲染在地图下方")。
       退二级会连带触发 destroyMap:观察器盯的就是壳被摘走或被藏。 */
    closeAllModal2();
    openLocationsModal();
    return;
  }
  if (act === 'settings') { toggleSettings(rt); return; }
  if (act === 'books') { toggleBooks(rt); return; }
  if (act === 'tags') { toggleTagPop(rt); return; }
  if (act === 'edit') { closeSettings(rt); rt.view.classList.add('edit'); return; }
  if (act === 'eddone') { rt.view.classList.remove('edit'); return; }
  if (act === 'edreset') {
    const { thConfirm } = await import('../../lib/world/ui-kit');
    const ok = await thConfirm({ title: '重置坐标', message: '把所有地点的位置放回种子表?拖过的微调会丢。' });
    if (!ok) return;
    clearPlacePos();
    thToast('坐标已回到种子', 'success');
    remount();
  }
}

/* ===================== 9 G 36 顶栏搜索 + 标签筛选 ===================== */
function matchNode(q: string): MapNode | undefined {
  const s = q.toLowerCase();
  for (const p of mapNodes()) {
    if (p.short.toLowerCase().includes(s) || p.full.toLowerCase().includes(s) ||
        (p.aka && p.aka.toLowerCase().includes(s)) || p.wb.toLowerCase().includes(s)) return p;
  }
  return undefined;
}
function flashNode(rt: MapRT, id: string): void {
  for (const k of Object.keys(rt.nodeEls)) rt.nodeEls[k].classList.remove('flash');
  const el = rt.nodeEls[id]; if (!el) return;
  el.classList.add('flash');
  __win.clearTimeout(rt.flashT);
  rt.flashT = __win.setTimeout(() => { if (RT === rt) el.classList.remove('flash'); }, 900);
}
/* 全部地点标签的并集,只读 item.tags —— 标签字典 location 桶是空的。 */
function allTags(): string[] {
  const items = getManagedItems('location');
  const seen: string[] = [];
  for (const k of Object.keys(items)) for (const t of items[k].tags || []) if (!seen.includes(t)) seen.push(t);
  return seen;
}
/* 顶栏按钮的开启态：开关在哪儿必须一眼看见，否则抽屉像「自己冒出来的」 */
function syncTopState(rt: MapRT): void {
  const set = (act: string, on: boolean) => {
    rt.root.querySelector(`[data-thm-act="${act}"]`)?.classList.toggle('on', on);
  };
  set('tags', !rt.tagpop.hidden);
  set('settings', !rt.setDrawer.hidden);
  set('books', !rt.books.hidden);
}
function toggleTagPop(rt: MapRT): void {
  if (!rt.tagpop.hidden) { rt.tagpop.hidden = true; syncTopState(rt); return; }
  refreshTagPop(rt);
  rt.tagpop.hidden = false;
  syncTopState(rt);
}
function refreshTagPop(rt: MapRT): void {
  const tags = allTags();
  const clear = rt.tagFilter
    ? `<button class="mk-tagpop-clear" data-tag-clear="1" type="button">清除</button>`
    : '';
  const chips = tags.map(t =>
    `<button class="thm-tagchip${rt.tagFilter === t ? ' on' : ''}" data-tag-val="${esc(t)}" type="button">${esc(t)}</button>`).join('');
  rt.tagpop.innerHTML = `<div class="mk-tagpop-hd">按标签筛选${clear}</div>
    <div class="mk-tagpop-bd">${tags.length ? chips : '<span class="thm-tagchip empty">还没有给地点打过标签</span>'}</div>
    <div class="mk-tagpop-ft">点一枚标签，不属于它的地点会淡下去；再点一次取消。</div>`;
}
function pickTag(rt: MapRT, tag: string): void {
  rt.tagFilter = rt.tagFilter === tag ? '' : tag;
  applyFilter(rt);
  rt.tagpop.hidden = true;
}
/* 压暗不带该标签的节点。只用 class 改 opacity,节点仍可点(dim 不改只读)。 */
function applyFilter(rt: MapRT): void {
  const tf = rt.tagFilter;
  // 按节点取一次会把 localStorage 读 + v2 迁移映射跑 ~202 遍
  const items = tf ? getManagedItems('location') : null;
  for (const id of Object.keys(rt.nodeEls)) {
    const p = nodeById(id);
    let on = true;
    if (tf && p) {
      const { kind, name } = parseManagedEntryName(p.wb);
      const tags = kind === 'location' && name ? (items![name]?.tags || []) : [];
      on = tags.includes(tf);
    }
    rt.nodeEls[id].classList.toggle('dim', !on);
  }
}

/* ===================== 设置抽屉 ===================== */
function toggleSettings(rt: MapRT): void {
  if (rt.setDrawer.hidden) {
    closeBooks(rt);
    if (!rt.tagpop.hidden) { rt.tagpop.hidden = true; }
    /* 抽屉和地点卡占的是同一块右侧竖向空间（卡 412 / 抽屉 335），
       叠在一起时卡会从抽屉左边露出半截，看着像排版坏了。开抽屉先收卡。 */
    closePlaceCard(rt);
    renderSettingsInto(rt);
    rt.setDrawer.hidden = false;
  } else closeSettings(rt);
  syncTopState(rt);
}
function closeSettings(rt: MapRT): void { rt.setDrawer.hidden = true; syncTopState(rt); }
function renderSettingsInto(rt: MapRT): void { rt.setDrawer.innerHTML = renderSettings(); }

function renderSettings(): string {
  return renderMapSettingsHtml(mapNodes());
}

/* ===================== 已开世界书总览 ===================== */
/* 只列**已开**的条目:未开的不显示(要开新的走地点卡上的开关)。
   ⚠ 列表扫真实世界书而不读 managedEntryStates —— 注册表只装 localStorage 登记过的地点,
     真实开着但未登记的条目不能从总览里漏掉。 */
type LocEntry = MapLocEntry;
async function scanLocEntries(): Promise<LocEntry[]> {
  const all = await loadInspectorEntries();
  const rows = all
    .filter(e => e.managedKind === 'location' && e.managedName)
    .map(e => ({ book: e.worldbookName, uid: e.entry.uid, name: e.managedName, enabled: !!e.entry.enabled }));
  /* 扫到的真实态回填缓存:注册表(localStorage)没登记的地点靠它才能显示对
     并被关掉。整表重建,陈旧名字要落回注册表判定。 */
  for (const k of Object.keys(wbReal)) delete wbReal[k];
  for (const r of rows) {
    const c = wbReal[r.name] || (wbReal[r.name] = { on: false, count: 0 });
    c.count++;
    if (r.enabled) c.on = true;
  }
  return rows;
}
async function scanOpenBooks(): Promise<LocEntry[]> {
  return (await scanLocEntries())
    .filter(e => e.enabled)
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
}
/** 条目名(去前缀)→ 节点。节点 id 是**带前缀**的原条目名,不能直接拿 managedName 查。 */
function nodeByManagedName(): Record<string, MapNode> {
  const m: Record<string, MapNode> = {};
  for (const p of mapNodes()) {
    const { kind, name } = parseManagedEntryName(p.wb);
    if (kind === 'location' && name) m[name] = p;
  }
  return m;
}
function booksHtml(rows: LocEntry[]): string {
  return renderMapBooksHtml(rows, nodeByManagedName(), mkIcon('search'));
}
function closeBooks(rt: MapRT): void { rt.books.hidden = true; syncTopState(rt); }
function toggleBooks(rt: MapRT): void {
  if (!rt.books.hidden) { closeBooks(rt); return; }
  closeSettings(rt);
  closePlaceCard(rt);
  rt.books.innerHTML = `<div class="thm-set-head"><b>已开世界书</b></div>
    <div class="thm-set-body"><div class="thm-books-empty">正在扫描世界书…</div></div>`;
  rt.books.hidden = false;
  syncTopState(rt);
  void refreshBooks(rt);
}
async function refreshBooks(rt: MapRT): Promise<void> {
  let rows: LocEntry[];
  try { rows = await scanOpenBooks(); }
  catch (e) {
    void e;
    if (RT === rt) rt.books.innerHTML = `<div class="thm-set-head"><b>已开世界书</b>
      <span class="thm-books-headbtns"><button class="thm-set-btn" data-bk="close">✕</button></span></div>
      <div class="thm-set-body"><div class="thm-books-empty">读不到世界书,确认角色卡已绑定。</div></div>`;
    return;
  }
  if (RT !== rt || rt.books.hidden) return;
  rt.books.innerHTML = booksHtml(rows);
}
/* 容器级委托:内层 innerHTML 每次重渲染,监听只绑一次。 */
function bindBooks(rt: MapRT): void {
  /* 搜索：只改 hidden，不重排 DOM —— 202 行每次重建会闪烁 */
  rt.books.addEventListener('input', e => {
    const inp = (e.target as HTMLElement).closest?.('[data-bk-q]') as HTMLInputElement | null;
    if (!inp) return;
    const q = inp.value.trim().toLowerCase();
    let shown = 0;
    for (const row of rt.books.querySelectorAll<HTMLElement>('.thm-books-row')) {
      const hit = !q || (row.dataset.bkName || '').toLowerCase().includes(q);
      row.hidden = !hit;
      if (hit) shown++;
    }
    const empty = rt.books.querySelector<HTMLElement>('.thm-books-empty');
    if (empty) empty.hidden = shown > 0;
  }, { signal: rt.ac.signal });

  rt.books.addEventListener('click', e => {
    const btn = (e.target as HTMLElement).closest?.('[data-bk]') as HTMLElement | null;
    if (!btn) return;
    const act = btn.dataset.bk || '';
    if (act === 'close') { closeBooks(rt); return; }
    const row = btn.closest<HTMLElement>('.thm-books-row');
    if (act === 'fly' && row) {
      const p = nodeByManagedName()[row.dataset.bkName || ''];
      if (!p) { thToast('这条世界书在地图上没有对应地点', 'warn'); return; }
      closeBooks(rt);
      flashNode(rt, p.id);
      centerOn(rt, p.x, p.y, Math.max(rt.cam.s, 1.25), 520);
      return;
    }
    if (act === 'off' && row) {
      const book = row.dataset.bkBook || '';
      const uid = Number(row.dataset.bkUid);
      const name = row.dataset.bkName || '';
      /* 直接按 uid 落 enabled:false,不走 toggle —— toggle 读注册表算下一态,
         注册表漏登记这条时会把它反手开开。 */
      void (async () => {
        try { await updateInspectorEntry(book, uid, en => ({ ...en, enabled: false })); }
        catch (err) { void err; thToast('关闭失败', 'warn'); return; }
        await refreshManagedStatesAfterWorldbookEdit();
        await scanLocEntries();   // 先刷 wbReal:下面重画开关读的是它
        if (RT !== rt) return;
        thToast(`已关闭世界书:${name}`, 'success');
        applyBookmarkStates(rt);
        const cur = rt.card ? nodeById(rt.card.id) : null;
        if (cur) syncWbSwitch(rt, cur);
        void refreshBooks(rt);
      })();
      return;
    }
    if (act === 'offall') {
      void (async () => {
        const ok = await thConfirm({ title: '全部关闭', message: '关闭所有地点世界书条目?' });
        if (!ok || RT !== rt) return;
        await disableAllManagedWorldbookEntries('location');
        await scanLocEntries();   // 同上:先刷 wbReal 再重画
        if (RT !== rt) return;
        applyBookmarkStates(rt);
        const cur = rt.card ? nodeById(rt.card.id) : null;
        if (cur) syncWbSwitch(rt, cur);
        void refreshBooks(rt);
      })();
    }
  }, { signal: rt.ac.signal });
}

/* 抽屉内点按/变更统一委托:监听绑在容器上,innerHTML 每次重渲染也不丢。 */
function bindSettings(rt: MapRT): void {
  rt.setDrawer.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const artBtn = t.closest?.('[data-art]') as HTMLElement | null;
    if (artBtn) {
      const key = artBtn.parentElement?.dataset.artKey || '';
      if (!key) return;
      const act = artBtn.dataset.art || '';
      if (act === 'url') void (async () => {
        const url = await thPrompt({ title: '贴立绘 URL', value: artOf(key) || '' });
        if (url != null) { const v = url.trim(); if (v) setMapArt(key, v); }
        renderSettingsInto(rt);
      })();
      else if (act === 'gen') void (async () => {
        const seed = mapNodes().find(x => x.full === key);
        const prompt = seed ? `${seed.short}，${seed.env}` : key;
        thToast('生成中…', 'info');
        const r = await tryGenImage(prompt);
        if (r?.url) { setMapArt(key, r.url); thToast('已生成立绘', 'success'); }
        else thToast('没能生成(未配置或后端未就绪)', 'warn');
        renderSettingsInto(rt);
      })();
      else if (act === 'del') void (async () => {
        if (await thConfirm({ title: '清空立绘', message: `清空「${key}」的立绘?`, confirmText: '清空', danger: true })) setMapArt(key, '');
        renderSettingsInto(rt);
      })();
      return;
    }
    const actEl = t.closest?.('[data-cfg-act]') as HTMLElement | null;
    if (actEl) {
      switch (actEl.dataset.cfgAct) {
        case 'close': closeSettings(rt); break;
        case 'edit': closeSettings(rt); rt.view.classList.add('edit'); break;
        case 'reset': void (async () => {
          if (await thConfirm({ title: '重置坐标', message: '把所有地点的位置放回种子表?拖过的微调会丢。' })) {
            clearPlacePos(); thToast('坐标已回到种子', 'success'); closeSettings(rt); remount();
          }
        })(); break;
        case 'wipe-layout': void (async () => {
          if (await thConfirm({ title: '清空布局', message: '清空所有地点的拖拽坐标?', confirmText: '清空', danger: true })) {
            clearPlacePos(); thToast('布局(坐标)已清空', 'success'); closeSettings(rt); remount();
          }
        })(); break;
        case 'wipe-log': void (async () => {
          if (await thConfirm({ title: '清空日志', message: '清空全部地点日志?', confirmText: '清空', danger: true })) {
            clearMapLog(); thToast('日志已清空', 'success');
          }
        })(); break;
        case 'wipe-art': void (async () => {
          if (await thConfirm({ title: '清空立绘', message: '清空全部地点立绘?', confirmText: '清空', danger: true })) {
            clearMapArt(); renderSettingsInto(rt); thToast('立绘已清空', 'success');
          }
        })(); break;
      }
      return;
    }
  }, { signal: rt.ac.signal });
  rt.setDrawer.addEventListener('change', e => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    const k = el.dataset.cfg;
    if (!k) return;
    const patch: Partial<MapCfg> = {};
    /* 模块跑 iframe、面板 DOM 落父页:instanceof 跨 window 恒 false,用 tagName 判型。 */
    if (el.tagName === 'SELECT') {
      const v = el.value;
      (patch as any)[k] = v === 'auto' ? 'auto' : Number(v);   // 存数字,避免与画质档比较反复踩串/数
    }
    else (patch as any)[k] = (el as HTMLInputElement).checked;
    setMapCfg(patch);
    if (k === 'perfTier' || k === 'phaseSkin' || k === 'breath' || k === 'weather' || k === 'festival') applyVisualCfg(rt);
  }, { signal: rt.ac.signal });
}

/* ===================== 取景 ===================== */
/* 开图直接落座,不演入场。有存档用存档(12-20 跨刷新保留),
   没有就按包围盒取景 —— 与 Home 归位同一口算法,两处不许各算一遍。 */
function seatCamera(rt: MapRT, cam?: { x: number; y: number; s: number }): void {
  if (cam && typeof cam.s === 'number') {
    rt.cam.x = cam.x; rt.cam.y = cam.y; rt.cam.s = cam.s;
  } else {
    const b = bbox(), ts = fitScale(rt);
    rt.cam.s = ts;
    rt.cam.x = vw(rt) / 2 - b.cx * ts;
    rt.cam.y = vh_(rt) / 2 - b.cy * ts;
  }
  clampCam(rt); applyCam(rt);
  /* ⚠ `.ready` 是节点可见性总闸,**不许挂 rAF**:地图跑在常 0 尺寸/隐藏的 iframe,
     rAF 被暂停 ⇒ 节点全停在 opacity:0,开图只剩天幕和云。
     先 offsetWidth 逼出 style resolve 给过渡一个起点,再**同步**加类。 */
  void rt.shell.offsetWidth;
  rt.shell.classList.add('ready');
}

/* ===================== 单一拆卸口 + 幂等挂载 ===================== */
/* 本项目 modal 是"关了不卸",反复开关会泄漏 —— rAF / 监听 / RO / 轮询 / 定时器
   全部收在这一个函数里。 */
export function destroyMap(): void {
  const rt = RT;
  if (!rt) return;
  RT = null;
  if (rt.rafId) __win.cancelAnimationFrame(rt.rafId);
  if (rt.panRaf) __win.cancelAnimationFrame(rt.panRaf);
  if (rt.camAnim) __win.cancelAnimationFrame(rt.camAnim);
  if (rt.pollId) __win.clearInterval(rt.pollId);
  if (rt.cardWait) __win.clearTimeout(rt.cardWait);
  if (rt.card?.typer) __win.clearInterval(rt.card.typer);   // 打字机是 setInterval,不在 timers 里
  if (rt.flashT) __win.clearTimeout(rt.flashT);
  for (const t of rt.timers) __win.clearTimeout(t);
  rt.ro?.disconnect(); rt.mo?.disconnect(); rt.ac.abort();
  if (rt.onVarStop) { try { rt.onVarStop(); } catch { /* ignore */ } rt.onVarStop = null; }
  else if (rt.onVarUpdate) {
    const evName = (window as any).Mvu?.events?.VARIABLE_UPDATE_ENDED || 'mag_variable_update_ended';
    try { ((window as any).eventRemoveListener || (__win as any).eventRemoveListener)?.(evName, rt.onVarUpdate); } catch { /* ignore */ }
  }
  try { rt.root.closest('.th-modal-2')?.classList.remove('th-map-host'); } catch { /* ignore */ }
  flyNode = null;
  rt.root.remove();
}
/* 幂等挂载:已有实例 —— 宿主同一份 DOM 还在就复用,否则先 destroy 再建。 */
function mountMap(host: HTMLElement): MapRT {
  if (RT && host.contains(RT.root)) return RT;
  destroyMap();
  flyNode = null;
  atmoKey = '';
  host.innerHTML = mapShellHtml();
  const root = host.querySelector<HTMLElement>('[data-thm-root="1"]');
  if (!root) throw new Error('[地图] 外壳挂载失败');
  const q = <T extends Element>(s: string): T => {
    const el = root.querySelector<T>(s);
    if (!el) throw new Error(`[地图] 缺少 ${s}`);
    return el;
  };
  const layout = getMapLayout();
  const rt: MapRT = {
    root,
    shell: root,
    view: q<HTMLElement>('[data-thm-view="1"]'),
    world: q<HTMLElement>('[data-thm-world="1"]'),
    nodes: q<HTMLElement>('[data-thm-nodes="1"]'),
    gIsles: q<SVGElement>('[data-thm-isles="1"]'),
    gPaths: q<SVGElement>('[data-thm-paths="1"]'),
    cam: { x: 0, y: 0, s: 1 },
    vel: { x: 0, y: 0 },
    nodeEls: {}, cloudEls: [], clusterEls: {}, plateAt: {}, lblBox: {}, guideOf: {},
    cur: '', rawLoc: '', altFocus: '', tagFilter: '', flashT: 0,
    tier: 0, lockTier: false,
    fpsHist: [], lowStreak: 0, frames: 0, lastDegrade: 0, fpsShow: 0,
    slowRun: 0, perfTxt: '', perfAt: 0, perfEl: q<HTMLElement>('[data-thm-perf="1"]'),
    lastT: winNow(), lodAt: -1, reduceMotion: false, lastRaw: 'day',
    rafId: 0, pollId: 0, drag: null, dragCap: false, nodeDrag: null, camAnim: 0,
    ac: new AbortController(), ro: null, mo: null, timers: [], onVarUpdate: null,
    vwNow: 0, vhNow: 0,
    l3: q<HTMLElement>('[data-thm-l3="1"]'),
    setDrawer: q<HTMLElement>('[data-thm-set="1"]'),
    books: q<HTMLElement>('[data-thm-books="1"]'),
    tagpop: q<HTMLElement>('[data-thm-tagpop="1"]'),
    card: null, cardWait: 0, moved: 0,
  };
  RT = rt;
  rt.vwNow = rt.view.clientWidth; rt.vhNow = rt.view.clientHeight;
  /* 关闭有三条路(X / 点遮罩 / Esc)且都只是 display:none + 清 body,谁也不会通知我们;
     openModal2 换面板同样是直接换 innerHTML。所以盯"根被摘出文档"这一个共同结果。
     ⚠ 必须比 RT === rt:子弹窗关闭走 revive 会重建一个新实例,陈旧观察器不许拆掉新的那个。 */
  if (typeof MutationObserver !== 'undefined') {
    rt.mo = new MutationObserver(() => {
      if (RT !== rt) return;
      /* 两种"已经不在场"都要拆:根被摘走(清 body / 换面板),或壳只是被藏起来
         (closeAllModal2 只 display:none 不清 body)。rAF 是 per-document 的,
         藏起来照跑 ⇒ 只判 isConnected 会漏掉后者。 */
      const ovEl = rt.root.closest('.th-modal-overlay-2') as HTMLElement | null;
      if (!rt.root.isConnected || (ovEl && ovEl.style.display === 'none')) destroyMap();
    });
    rt.mo.observe(host, { childList: true });
    const ov = host.closest('.th-modal-overlay-2');
    if (ov) rt.mo.observe(ov, { attributes: true, attributeFilter: ['style'] });
  }
  /* 当前位置:先读 MVU,匹配不上就落到枢纽心(万花广场)当取景锚,胶囊仍显示原文。 */
  rt.rawLoc = readMvuLoc();
  const seed = rt.rawLoc ? matchSeed(rt.rawLoc) : undefined;
  rt.cur = seed ? seed.wb : '';    // 同上:节点 id 是 `w`
  buildClouds(rt); lockStaticBreath(rt);
  renderSea(rt); renderGrid(rt); renderIsles(rt); renderDecor(rt); renderPaths(rt); renderNodes(rt);
  decorateCurrent(rt); paintRibbon(rt); renderMini(rt); renderCart(rt);
  /* 载入层只是「铺开版图」那半秒的过渡：渲染是同步的，给一帧展示机会就撤。
     ⚠ 用 hidden 而不是 remove —— 重挂载时要能再用；也不许依赖任何异步，
     否则一旦后面某步抛错，这层白纱会永久盖住整张图。 */
  const loadEl = rt.root.querySelector<HTMLElement>('[data-mk-load="1"]');
  if (loadEl) {
    rt.timers.push(__win.setTimeout(() => {
      loadEl.style.opacity = '0';
      rt.timers.push(__win.setTimeout(() => { loadEl.hidden = true; }, 420));
    }, 180));
  }
  bindEvents(rt);
  bindBands(rt);
  applyVisualCfg(rt);   // 10 画质/呼吸/时辰皮肤;reduceMotion 已在 bindEvents 里读好
  /* 书签绑定态靠世界书异步扫描好,先按回落画、扫完就地更新(9 G 35)。 */
  void safeRefreshManagedEntryStates('location').then(() => { if (RT === rt) applyBookmarkStates(rt); });
  measureLabels(rt);
  refreshLOD(rt, true);
  seatCamera(rt, layout.cam);
  /* 字体是本地字体,加载完宽度会变 ⇒ 重量一次再重排标签 */
  if (__doc.fonts?.ready) {
    void __doc.fonts.ready.then(() => {
      if (RT !== rt) return;                 // 已被 destroy,别对着卸掉的 DOM 排版
      measureLabels(rt); refreshLOD(rt, true);
    });
  }
  rt.setDrawer.addEventListener('error', ev => { const img = ev.target as HTMLElement | null; if (img?.matches?.('img[data-thm-thumb="1"]')) img.className = 'thm-set-thumb thm-set-none'; }, { capture: true, signal: rt.ac.signal });
  /* 9-B 双通道:轮询主力 + MVU 变量更新事件加速 */
  rt.pollId = __win.setInterval(() => syncCurrentFromMvu(rt), 1500);
  rt.onVarUpdate = () => { if (RT === rt) syncCurrentFromMvu(rt); };
  try {
    const evName = (window as any).Mvu?.events?.VARIABLE_UPDATE_ENDED || 'mag_variable_update_ended';
    const evOn = (window as any).eventOn || (__win as any).eventOn;
    const ret = typeof evOn === 'function' ? evOn(evName, rt.onVarUpdate) : null;
    if (ret && typeof ret.stop === 'function') rt.onVarStop = () => ret.stop?.();
  } catch { rt.onVarUpdate = null; }
  ensureLoop(rt);
  return rt;
}

/* ===================== 入口 ===================== */
/* 顶栏「地点总览」的新落点。原 openLocationsModal 保留作列表视图与兜底。 */
export function openWorldMapModal(): void {
  openModal2('☁ 云海之上 · 地图', '<div class="th-map-stage" data-thm-host="1"></div>', {
    maxWidth: 'min(1420px,96vw)',
    revive: () => openWorldMapModal(),
  });
  const modal2 = qs2<HTMLElement>('.th-modal-2');
  modal2?.classList.add('th-map-host');
  const host = qs2<HTMLElement>('[data-thm-host="1"]') || qs<HTMLElement>('[data-thm-host="1"]');
  if (!host) { thToast('地图打开失败', 'error'); return; }
  try {
    mountMap(host);
  } catch (e) {
    console.error('[此间天地] mountMap error:', e);
    destroyMap();
    thToast('地图打开失败,已退回列表视图', 'error');
    openLocationsModal();
  }
}
/* 编辑模式重置坐标后原地重建:坐标改了,细胞/路网/标签全要重算。 */
function remount(): void {
  const host = RT?.root.parentElement;
  if (!host) return;
  destroyMap();
  try { mountMap(host); } catch (e) { console.error('[此间天地] remount error:', e); }
}

// map-modal-svg.ts — 交互地图常量、外壳模板与 SVG 图层渲染器
import { esc, __doc, __win } from '../../lib/dom-utils';
import { managedEntryStates } from '../../lib/managed-store';
import { type DayPhase } from '../../lib/world/world-clock';
import {
  WORLD_W, WORLD_H, CELL_SYS, allRegionGeo, regionGeo, shrinkRing, terraOutline,
  mapNodes, mapEdges, nodeById, type MapNode, type Pt,
} from '../../lib/world/map-geo';
import { type MapAlt } from '../../lib/world/map-seed';
import { parseManagedEntryName } from '../managed-modal';
import { getMapLayout } from '../../lib/world/map-store';

export function vw(rt: MapRT): number { return rt.vwNow || rt.view.clientWidth; }
export function vh_(rt: MapRT): number { return rt.vhNow || rt.view.clientHeight; }
export const COPY = {
  here: '❀ 你在此处 ❀',
  noArt: '画卷尚未上色…',
  loading: '搅匀甜蜜中…',
  noResult: '地图上还没找到这个地方呢',
  goOk: '启程啦,风会带你过去',
  noMatch: '这里还没有名字,先记下啦',
  emptyLog: '还没留下足迹呢',
  genFail: '这一帧没画好,稍后再试',
  wipeAsk: '要把这一页轻轻撕掉吗?',
  settings: '把地图调成喜欢的样子',
  alone: '这儿只有你一个人呢',
};

export const ALT_CN: Record<string, string> = {
  ground: '常规层', float: '悬浮层', high: '极高空', under: '地下·下层', edge: '边缘·异空间',
};
export const MATS: Record<string, string> = {
  high: 'thin', float: 'glass', ground: 'jade', under: 'frost', edge: 'shard',
};
/* 7.6② 剖面序:自上而下 = 真实高度序,不是数量序 */
export const ALT_ORDER: MapAlt[] = ['high', 'float', 'ground', 'under', 'edge'];
export const ALT_RBC: Record<string, string> = {
  high: '#9fc6ee', float: '#c9d4ea', ground: '#8fc9ac', under: '#9aa6e6', edge: '#b084e8',
};
/* 4.2 奶粉系施工色 —— 覆盖种子表原色(那几个偏荧光) */
export const RG_PAINT: Record<string, string> = {
  hub: '#ff92b0', zx: '#ffc0d8', tf: '#aecdf2', yy: '#ffd694', fx: '#b8ead9',
  zh: '#d3b8f5', ns: '#c2dbf5', xj: '#ffdf9e', my: '#dde3ee',
};
/* 7.1④ 细胞明度按该区主高度层微调 */
export const ALT_FILL: Record<string, string> = {
  high: 'color-mix(in srgb,#fffdfd 88%,#eaf2ff)',
  float: 'url(#thmIsleFill)',
  ground: 'url(#thmIsleFill)',
  under: 'color-mix(in srgb,#f7ecec 88%,#e4d8e6)',
  edge: 'color-mix(in srgb,#f7eff8 90%,#e6dcf0)',
};

/* 4.4 时相,由 world-clock.dayPhaseOf 驱动 */
type PhaseDef = { n: string; a: string; b: string; sun: string; glow: string; wick: string; rim: string };
export const PHASES: Record<DayPhase, PhaseDef> = {
  dawn: { n: '清晨', a: '#cfe0fb', b: '#ffe4d6', sun: 'rgba(255,206,168,.60)', glow: '0.90', wick: '0.70', rim: '#ffd9b0' },
  day: { n: '白昼', a: '#cfe4fd', b: '#ffeef4', sun: 'rgba(255,214,170,.55)', glow: '1.00', wick: '0.55', rim: '#ffe9c9' },
  dusk: { n: '黄昏', a: '#d9c4f0', b: '#ffc9b8', sun: 'rgba(255,168,120,.62)', glow: '0.82', wick: '0.85', rim: '#ffbe92' },
  night: { n: '深夜', a: '#2e2a4a', b: '#4a3d63', sun: 'rgba(150,150,240,.34)', glow: '0.52', wick: '1.00', rim: '#8f86c9' },
};

export const SVG_NS = 'http://www.w3.org/2000/svg';
/* rAF 回调由父页 __win.requestAnimationFrame 调度，其 timestamp 走父页时钟；
   跨 iframe 时父页与脚本 iframe 的 performance.timeOrigin 不同，必须统一读父页时钟。 */
export function winNow(): number { return __win.performance?.now?.() ?? performance.now(); }
export function paintColor(id: string): string { return RG_PAINT[id] || regionGeo(id)?.color || '#ff92b0'; }
export function inkColor(id: string): string { return `color-mix(in srgb,${paintColor(id)} 46%,#4a3026)`; }
export function mk(tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = __doc.createElementNS(SVG_NS, tag);
  for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k]));
  return e;
}

/* ⚠ 全部运行时状态收在这一个对象里 —— destroyMap 靠它一处清干净(12-16)。 */
export type MapRT = {
  root: HTMLElement;
  shell: HTMLElement; view: HTMLElement; world: HTMLElement; nodes: HTMLElement;
  gIsles: SVGElement; gPaths: SVGElement;
  cam: { x: number; y: number; s: number };
  vel: { x: number; y: number };
  nodeEls: Record<string, HTMLElement>;
  /** 三层云,按 c1→c3 存。相机视差要喂,不许在回调里 querySelector。 */
  cloudEls: HTMLElement[];
  clusterEls: Record<string, HTMLElement>;
  plateAt: Record<string, { cx: number; cy: number; w: number }>;
  lblBox: Record<string, { w: number; h: number; top: number }>;
  guideOf: Record<string, SVGElement[]>;
  cur: string;
  /** MVU 写的自由文本匹配不上种子表时的原文(9-B:胶囊显示它、不点亮节点)。 */
  rawLoc: string;
  altFocus: string;
  /** 标签筛选(9 G 36):激活的标签名,'' = 不过滤。和 altFocus 并存、各自压暗,不互斥。 */
  tagFilter: string;
  /** 搜索命中的闪环定时器(flashNode 要撤前一发)。 */
  flashT: number;
  tier: number; lockTier: boolean;
  fpsHist: number[]; lowStreak: number; frames: number; lastDegrade: number; fpsShow: number;
  slowRun: number; perfTxt: string; perfAt: number; perfEl: HTMLElement | null;
  lastT: number; lodAt: number;
  reduceMotion: boolean; lastRaw: DayPhase;
  rafId: number; pollId: number;
  drag: { px: number; py: number; t: number; moved: number } | null;
  /** 已对本次拖拽要过指针捕获(见 pointermove 里那条:捕获会改写 click 目标)。 */
  dragCap: boolean;
  nodeDrag: { id: string; el: HTMLElement } | null;
  camAnim: number;
  ac: AbortController;
  ro: ResizeObserver | null;
  /** view 尺寸缓存:每帧读 clientWidth 会强制 reflow,只在 resize 时刷新。 */
  vwNow: number;
  vhNow: number;
  mo: MutationObserver | null;
  timers: number[];
  onVarUpdate: (() => void) | null;
  onVarStop?: (() => void) | null;
  vpEl?: SVGRectElement | null;
  zlvEl?: HTMLElement | null;
  lastInvS?: number;
  panRaf?: number;
  l3: HTMLElement;
  /** 设置抽屉容器。 */
  setDrawer: HTMLElement;
  /** 已开世界书总览抽屉。与设置抽屉同一落点,互斥开。 */
  books: HTMLElement;
  /** 标签筛选下拉。topbar 内 #... 挂着,动态 innerHTML。 */
  tagpop: HTMLElement;
  /** 开着的地点卡状态。null = 卡关着。cast = 开卡那一刻的在场角色(数据桥 NPC.*.是否在场)。 */
  card: { id: string; verb: string; obj: string; power: 0 | 1 | 2; typer: number; cast: string[]; custom: boolean } | null;
  /** 等着看会不会来第二击的开卡定时器(见 DBL_WAIT)。 */
  cardWait: number;
  /** 上一次拖拽的位移量。拖完浏览器会补一发 click,靠它把那一发挡掉。 */
  moved: number;
  /** 名册默认模式标志与同步钩子（为 true 时跳过 SVG/相机/rAF 操作）。 */
  isRoster?: boolean;
  onRosterSync?: () => void;
};

/* ===================== HTML 骨架 =====================
   基准：设计升级/顶栏弹窗-粉白.html 的舆图视图（.mk-* 一整套）。
   类名前缀 mk- 是**独立命名空间**：status-bar.css 里上百条 .thm-* 规则一条都不再命中，
   于是这一层不用 !important 也能赢 —— 这是移植而不是打补丁的关键。
   data-thm-* 钩子全部保留（JS 侧靠它定位），视觉全部由 status-bar-粉白-atlas.css 接管。 */
export const MK_ICON: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/>',
  tags: '<path d="M3 11V4a1 1 0 0 1 1-1h7l9 9-8 8-9-9z"/><circle cx="7.5" cy="7.5" r="1.4"/>',
  book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
  drag: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  bars: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  map: '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>',
};
export function mkIcon(name: string, box = 24): string {
  return `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="1.9"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MK_ICON[name] || ''}</svg>`;
}
export function mapShellHtml(): string {
  return `<div class="mk-wrap" data-thm-root="1" data-mk-wrap="1">
  <div class="mk-top">
    <div class="mk-here" data-thm-here="1" title="回到此刻所在" role="button" tabindex="0">
      <span class="dot"></span>
      <span class="mk-here-t">
        <span class="mark" data-thm-here-mark="1">${esc(COPY.here)}</span>
        <span class="nm" data-thm-here-txt="1"></span>
      </span>
      <span class="rg" data-thm-here-rg="1"></span>
    </div>
    <label class="mk-find" title="搜地点 / 别名 / 一句话，回车飞过去">
      ${mkIcon('search')}
      <input data-thm-search="1" placeholder="搜地点 / 别名 / 一句话…" autocomplete="off">
      <kbd>↵</kbd>
    </label>
    <div class="mk-tagwrap">
      <button class="mk-btn" data-thm-act="tags" title="按标签筛选" aria-haspopup="true">
        ${mkIcon('tags')}标签
      </button>
      <div class="mk-tagpop" data-thm-tagpop="1" hidden></div>
    </div>
    <div class="mk-spacer"></div>
    <div class="mk-perf" data-thm-perf="1" hidden>fps <b>--</b> 档 <b>0</b></div>
    <button class="mk-btn" data-thm-act="custom-places" title="按当前世界观包查看或增删自定义地点与演化近况">${mkIcon('plus')}自定义地点</button>
    <button class="mk-btn" data-thm-act="books" title="已开世界书总览">${mkIcon('book')}已开书</button>
    <button class="mk-btn" data-thm-act="edit" title="拖动节点改坐标">${mkIcon('drag')}摆位</button>
    <button class="mk-btn" data-thm-act="settings" title="地图设置">${mkIcon('sliders')}设置</button>
    <button class="mk-btn" data-thm-act="list" title="切回名册">${mkIcon('bars')}名册</button>
    <button class="mk-btn mk-btn-backworld" data-thm-act="back" title="关闭舆图返回">‹ 返回</button>
  </div>

  <div class="mk-stage" data-thm-view="1" data-mk-stage="1">
    <div class="mk-sky" aria-hidden="true"><span class="mk-sun"></span><span class="mk-veil"></span></div>
    <div class="mk-cloud c3" data-thm-clouds="1"><div data-thm-cloud="3"></div></div>
    <div class="mk-cloud c2"><div data-thm-cloud="2"></div></div>
    <div class="mk-cloud c1"><div data-thm-cloud="1"></div></div>

    <div class="mk-world" data-thm-world="1">
      <svg class="mk-svg" width="${WORLD_W}" height="${WORLD_H}" viewBox="0 0 ${WORLD_W} ${WORLD_H}" aria-hidden="true">
        <defs>
          <linearGradient id="mkLandFill" x1="0" y1="0" x2=".2" y2="1">
            <stop offset="0" stop-color="#ffffff"/>
            <stop offset=".32" stop-color="#fffbfe"/>
            <stop offset=".68" stop-color="#fff1f8"/>
            <stop offset="1" stop-color="#ffeaf4"/>
          </linearGradient>
          <radialGradient id="mkTerraShade" cx=".42" cy=".34" r=".78">
            <stop offset="0" stop-color="#fff" stop-opacity="0"/>
            <stop offset=".72" stop-color="#f6b6d0" stop-opacity=".08"/>
            <stop offset="1" stop-color="#f0a4c4" stop-opacity=".2"/>
          </radialGradient>
          <filter id="mkAO" x="-15%" y="-18%" width="130%" height="150%">
            <feDropShadow dx="0" dy="15" stdDeviation="14" flood-color="#c76a94" flood-opacity=".12"/>
          </filter>
          <filter id="mkCloudBlur" x="-40%" y="-60%" width="180%" height="220%">
            <feGaussianBlur stdDeviation="17"/>
          </filter>
        </defs>
        <g data-mk-sea="1"></g>
        <g data-mk-grid="1"></g>
        <g data-thm-isles="1"></g>
        <g data-thm-paths="1"></g>
        <g data-mk-decor="1"></g>
      </svg>
      <div class="mk-nodes" data-thm-nodes="1" data-z="near"></div>
    </div>

    <div class="mk-frame" aria-hidden="true"></div>

    <!-- 图题：仿古地图的 cartouche -->
    <div class="mk-cart" aria-hidden="true">
      <div class="mk-cart-t">此间舆图</div>
      <div class="mk-cart-s">THE ATLAS OF HERE</div>
      <div class="mk-cart-st" data-mk-cart-st="1"></div>
      <span class="mk-sealstamp" aria-hidden="true">舆</span>
    </div>

    <div class="mk-ribbon" data-thm-ribbon="1"></div>
    <div class="mk-fly" data-thm-fly="1" aria-hidden="true"></div>

    <!-- 左下：罗盘 + 比例尺 -->
    <div class="mk-compass" aria-hidden="true">
      <svg viewBox="0 0 68 68">
        <circle class="cc-plate" cx="34" cy="34" r="30"/>
        <circle class="cc-ring" cx="34" cy="34" r="25"/>
        <g class="cc-star">
          <path d="M34 8 L37.4 30.6 L34 34 L30.6 30.6 Z"/>
          <path d="M34 60 L30.6 37.4 L34 34 L37.4 37.4 Z" class="dim"/>
          <path d="M8 34 L30.6 30.6 L34 34 L30.6 37.4 Z" class="dim"/>
          <path d="M60 34 L37.4 37.4 L34 34 L37.4 30.6 Z" class="dim"/>
          <path d="M15.6 15.6 L31.4 31.4 L34 34 L30 32.6 Z" class="mini"/>
          <path d="M52.4 52.4 L36.6 36.6 L34 34 L38 35.4 Z" class="mini"/>
          <path d="M52.4 15.6 L36.6 31.4 L34 34 L38 32.6 Z" class="mini"/>
          <path d="M15.6 52.4 L31.4 36.6 L34 34 L30 35.4 Z" class="mini"/>
        </g>
        <circle class="cc-hub" cx="34" cy="34" r="2.4"/>
        <text class="cc-n" x="34" y="6.4">北</text>
      </svg>
    </div>
    <div class="mk-scale" aria-hidden="true">
      <span class="l">0</span><i><b></b></i><span class="r">一里</span>
    </div>

    <!-- 右下：小舆图（点一下把视野挪过去） -->
    <div class="mk-mini" data-mk-mini="1" title="小舆图 · 点按移动视野">
      <div class="mk-mini-hd"><span>全 览</span><em>点按移动视野</em></div>
      <div class="mk-mini-bd">
        <svg viewBox="0 0 ${WORLD_W} ${WORLD_H}" preserveAspectRatio="xMidYMid meet" data-mk-mini-svg="1"></svg>
      </div>
    </div>

    <div class="mk-zoom">
      <button data-thm-act="zout" title="缩小（滚轮）" aria-label="缩小">−</button>
      <div class="lv" data-thm-zlv="1">1.00</div>
      <button data-thm-act="zin" title="放大（滚轮）" aria-label="放大">+</button>
      <span class="mk-zsep"></span>
      <button data-thm-act="home" class="mk-zfit" title="归位（Home）" aria-label="归位">${mkIcon('target')}</button>
    </div>

    <div class="mk-editbar">
      <span class="mk-eb-t">${mkIcon('drag')}摆位模式 · 拖动节点改坐标</span>
      <button class="mk-btn" data-thm-act="edreset">重置回种子</button>
      <button class="mk-btn on" data-thm-act="eddone">完成</button>
    </div>

    <div class="mk-load" data-mk-load="1"><span class="mk-load-in">正在铺开版图…</span></div>
  </div>

  <aside class="mk-l3" data-thm-l3="1" role="dialog" aria-modal="true" aria-label="地点内部"></aside>
  <aside class="mk-drawer" data-thm-set="1" role="dialog" aria-modal="true" aria-label="地图设置" hidden></aside>
  <aside class="mk-drawer" data-thm-books="1" role="dialog" aria-modal="true" aria-label="已开世界书总览" hidden></aside>
</div>`;
}
/* ===================== 云与云托 ===================== */
function cloudBg(op: number, h: number, seed: number): string {
  let s = '';
  for (let i = 0; i < 7; i++) {
    const x = 60 + i * 190 + ((seed * 37) % 90);
    const y = h * 0.5 + Math.sin(i + seed) * h * 0.22;
    const rx = 120 + (i % 3) * 46, ry = 26 + (i % 2) * 12;
    s += `<ellipse cx='${x}' cy='${y.toFixed(0)}' rx='${rx}' ry='${ry}' fill='white' opacity='${op}'/>`;
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='1400' height='${h}'>` +
    `<filter id='b'><feGaussianBlur stdDeviation='18'/></filter><g filter='url(#b)'>${s}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
export function buildClouds(rt: MapRT): void {
  const spec: [number, number, number][] = [[0.95, 300, 1], [0.7, 260, 2], [0.5, 220, 3]];
  rt.cloudEls = [];
  spec.forEach(([op, h, n]) => {
    const el = rt.root.querySelector<HTMLElement>(`[data-thm-cloud="${n}"]`);
    if (!el) return;
    el.style.backgroundImage = cloudBg(op, h, n);
    rt.cloudEls[n - 1] = el;
  });
}
export function buildCradle(rt: MapRT): void {
  const host = rt.root.querySelector<HTMLElement>('[data-thm-cradle="1"]');
  if (!host) return;
  // [left%, top%, w%, h%, 色偏] —— 云絮无硬边,靠 blur + 半透明叠
  const blobs: number[][] = [
    [6, 26, 26, 34, 0], [24, 34, 30, 40, 1], [44, 22, 34, 46, 0], [64, 32, 28, 38, 1], [82, 26, 24, 34, 0],
  ];
  for (const b of blobs) {
    const s = __doc.createElement('span');
    s.style.left = `${b[0]}%`; s.style.top = `${b[1]}%`;
    s.style.width = `${b[2]}%`; s.style.height = `${b[3]}%`;
    s.style.setProperty('--crf', b[4] ? 'rgba(255,244,248,.95)' : 'rgba(255,255,255,.95)');
    host.appendChild(s);
  }
}
/* ===================== 7.0 舆图笔法：色混算 + 排线 =====================
   基准：设计升级/顶栏弹窗-粉白.html 的 renderSea / renderIsles。
   这一层的原则是「陆地只有墨，颜色留给点位」：九块版图同一支笔，
   深浅只跟形状走，不跟色相走 —— 一旦按辖区上色，全图立刻变成拼布。 */
function mixHex(a: string, b: string, t: number): string {
  const h = (x: string) => {
    const s = String(x).replace('#', '');
    const n = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
  };
  const p = h(a), q = h(b);
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function rndOf(seed: number): () => number {
  let v = seed >>> 0;
  return () => { v = (v * 1664525 + 1013904223) >>> 0; return v / 4294967296; };
}
/* 海岸排线：沿轮廓向外挑的短线（长短交错），舆图里表示「岸」的经典笔法 */
function coastHatch(): string {
  const R = rndOf(9087), pts = terraOutline(150);
  let d = '';
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    const nx = (x - WORLD_W / 2) / (WORLD_W * 0.44), ny = (y - WORLD_H / 2) / (WORLD_H * 0.42);
    const L = Math.hypot(nx, ny) || 1, ux = nx / L, uy = ny / L;
    const gap = 8 + R() * 7, len = (i % 3 === 0 ? 26 : 15) + R() * 10;
    d += `M${(x + ux * gap).toFixed(0)} ${(y + uy * gap).toFixed(0)}l${(ux * len).toFixed(1)} ${(uy * len).toFixed(1)}`;
  }
  return d;
}

/* ===================== 7.1 海 =====================
   浅水不是色阶，是「洇」出来的：二十六层同色极低透明由岸向外摊薄。
   八道等距色带画在大图上一眼就是等高线 —— 硬边、跳步、假。 */
export function renderSea(rt: MapRT): void {
  const gSea = rt.root.querySelector<SVGGElement>('[data-mk-sea="1"]');
  if (!gSea) return;
  const sm = CELL_SYS.smoothPath;
  let h = '';
  const SH_N = 24, base = terraOutline(176);
  for (let i = 0; i < SH_N; i++) {
    const f = 1.002 + (i / (SH_N - 1)) * 0.46;
    const ring: Pt[] = base.map(p => [WORLD_W / 2 + (p[0] - WORLD_W / 2) * f, WORLD_H / 2 + (p[1] - WORLD_H / 2) * f]);
    h += `<path d="${sm(ring)}" fill="#ffffff" opacity=".028"/>`;
  }
  /* 等深线：三道，第三道虚线 —— 浅海与深海之间那道「刻痕」 */
  const deeps: Array<[number, number, string]> = [[1.022, .26, ''], [1.078, .18, 'stroke-dasharray:20 24'], [1.148, .10, 'stroke-dasharray:8 30']];
  for (const a of deeps) {
    const ring: Pt[] = terraOutline(190).map(p => [WORLD_W / 2 + (p[0] - WORLD_W / 2) * a[0], WORLD_H / 2 + (p[1] - WORLD_H / 2) * a[0]]);
    h += `<path class="mk-deep" d="${sm(ring)}" style="opacity:${a[1]}${a[2] ? ';' + a[2] : ''}"/>`;
  }
  /* 洋名：位置先按画面比例取，落进陆地就往外挪，挪不出就放弃（不硬贴） */
  const cells = CELL_SYS.cells;
  const inLand = (x: number, y: number) => Object.keys(cells).some(k => CELL_SYS.ptInRing(x, y, cells[k].ring));
  for (const s of [['北 洋', .5, .052], ['东 海', .925, .335], ['西 海', .072, .35], ['南 洋', .5, .95]] as Array<[string, number, number]>) {
    let x = WORLD_W * s[1], y = WORLD_H * s[2], guard = 0;
    while (inLand(x, y) && guard++ < 26) {
      x += (x - WORLD_W / 2) * .08; y += (y - WORLD_H / 2) * .08;
      if (x < 90 || x > WORLD_W - 90 || y < 60 || y > WORLD_H - 60) break;
    }
    if (inLand(x, y)) continue;
    h += `<text class="mk-seaname" x="${x.toFixed(0)}" y="${y.toFixed(0)}">${s[0]}</text>`;
  }
  gSea.innerHTML = h;
}
/* 经纬网：舆图的骨架，淡到只是「纸的纹理」 */
export function renderGrid(rt: MapRT): void {
  const g = rt.root.querySelector<SVGGElement>('[data-mk-grid="1"]');
  if (!g) return;
  let h = '';
  for (let x = 0; x <= WORLD_W; x += 300) h += `<line x1="${x}" y1="0" x2="${x}" y2="${WORLD_H}"${x % 900 ? '' : ' class="major"'}/>`;
  for (let y = 0; y <= WORLD_H; y += 300) h += `<line x1="0" y1="${y}" x2="${WORLD_W}" y2="${y}"${y % 900 ? '' : ' class="major"'}/>`;
  g.innerHTML = h;
}
/* 沿岸云海：岛浮在云上 —— 这张图唯一需要的「气氛」。
   它把海岸那道过于光滑的曲线揉开，也让四周空旷的海面有了层次。 */
export function renderDecor(rt: MapRT): void {
  const g = rt.root.querySelector<SVGGElement>('[data-mk-decor="1"]');
  if (!g) return;
  const R = rndOf(7781), pts = terraOutline(132), n = pts.length;
  let h = '<g class="mk-cloudring" filter="url(#mkCloudBlur)">';
  for (let i = 0; i < n; i += 3) {
    const p = pts[i], q = pts[(i + 2) % n];
    const ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const off = 18 + R() * 62;
    const cx = p[0] + Math.cos(ang + Math.PI / 2) * off, cy = p[1] + Math.sin(ang + Math.PI / 2) * off;
    h += `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${(110 + R() * 95).toFixed(0)}" ry="${(34 + R() * 30).toFixed(0)}"`
      + ` transform="rotate(${(ang * 180 / Math.PI).toFixed(0)} ${cx.toFixed(0)} ${cy.toFixed(0)})"`
      + ` opacity="${(.28 + R() * .26).toFixed(2)}"/>`;
  }
  g.innerHTML = h + '</g>';
}

/* ===================== 7.2 版图细胞 + 7.3 海岸线 ===================== */
/* 河：从区心向最近岸线走，正弦摆动；只一条，细墨一线。
   它是「这里有人烟」的唯一暗示 —— 不画山、不画船，凭空造的地形只会被读成污渍。 */
function riverOf(k: string): string {
  const c = CELL_SYS.cells[k];
  if (!c || !c.coastal) return '';
  const ring = c.ring, R = rndOf(k.length * 7717 + k.charCodeAt(0) * 31);
  let end: Pt | null = null, bd = Infinity;
  for (let i = 0; i < ring.length; i++) {
    if (!c.coastal[i]) continue;
    const d = (ring[i][0] - c.ctr.x) ** 2 + (ring[i][1] - c.ctr.y) ** 2;
    if (d < bd) { bd = d; end = ring[i]; }
  }
  if (!end) return '';
  const endPt = end;
  const sx = c.ctr.x + (R() - .5) * 220, sy = c.ctr.y + (R() - .5) * 160;
  const n = 28, amp = 34 + R() * 24, ph = R() * 6, pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, bx = sx + (endPt[0] - sx) * t, by = sy + (endPt[1] - sy) * t;
    const dx = endPt[0] - sx, dy = endPt[1] - sy, L = Math.hypot(dx, dy) || 1;
    const off = Math.sin(t * Math.PI * 2.1 + ph) * amp * (1 - t * .5);
    let x = bx - dy / L * off, y = by + dx / L * off;
    if (!CELL_SYS.ptInRing(x, y, ring)) { x = bx; y = by; }
    pts.push([x, y]);
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1];
    d += `Q${((p1[0] + p2[0]) / 2).toFixed(1)} ${((p1[1] + p2[1]) / 2).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `<path class="mk-river" d="${d}"/>`;
}
export function renderIsles(rt: MapRT): void {
  const cells = CELL_SYS.cells;
  const sm = CELL_SYS.smoothPath;
  /* 次序按面积从大到小：枢纽的环含飞地那块，必须先画、飞地后画盖上去。 */
  const keys = Object.keys(cells).sort((a, b) => cells[b].area - cells[a].area);
  let defs = '', h = '', names = '';
  const terraD = keys.map(k => cells[k].d).join('');
  h += `<path class="mk-terra-ao" d="${terraD}" fill-rule="evenodd" filter="url(#mkAO)"/>`;
  h += `<path class="mk-terra" d="${terraD}" fill-rule="evenodd" fill="url(#mkLandFill)"/>`;
  /* 每区只留一层「水洗」：中心几乎无色，贴到区界才略微洇深。 */
  for (const k of keys) {
    const c = cells[k], col = paintColor(k);
    const bb = ringBox(c.ring);
    const R = Math.max(bb.w, bb.h) * .72;
    defs += `<radialGradient id="mkw-${k}" gradientUnits="userSpaceOnUse" cx="${c.ctr.x.toFixed(0)}" cy="${c.ctr.y.toFixed(0)}" r="${R.toFixed(0)}">`
      + `<stop offset="0" stop-color="#ff9dbe" stop-opacity="0"/>`
      + `<stop offset=".62" stop-color="#ff9dbe" stop-opacity=".024"/>`
      + `<stop offset=".88" stop-color="#ff9dbe" stop-opacity=".056"/>`
      + `<stop offset="1" stop-color="#ff9dbe" stop-opacity=".10"/></radialGradient>`;
    h += `<g class="mk-cellg" data-rg="${k}">`
      + `<path class="mk-cellbase" d="${c.d}" fill="${mixHex(col, '#fffafd', .56)}"/>`
      + `<path class="mk-cell" d="${c.d}" fill="url(#mkw-${k})"/>`
      + `<path class="mk-inner" d="${sm(shrinkRing(c.ring, .74, c.ctr))}" style="stroke:${mixHex(col, '#ff9dbe', .46)}"/>`
      + riverOf(k)
      + `</g>`;
  }
  h += `<clipPath id="mkLandClip"><path d="${terraD}" fill-rule="evenodd"/></clipPath>`;
  h += `<path class="mk-terra-shade" d="${terraD}" fill-rule="evenodd" fill="url(#mkTerraShade)"/>`;
  /* 岸内压边：沿海岸向里洇一圈暖影，地才有厚度，不像一张剪下来的纸。
     ⚠ 不再在大画布(3600×1950)内叠 feTurbulence mkGrain：700 万像素噪点滤镜会让缩放/拖动掉到十几帧，
       纸纹统一由视口级 .mk-stage::after 提供，观感一致且开销降两个数量级。 */
  h += `<g clip-path="url(#mkLandClip)"><path class="mk-coast-inner" d="${sm(terraOutline(150))}"/></g>`;
  /* 区界：一道纸色留白 + 一道玫瑰墨虚线，交界处不花 */
  for (const k of keys) h += `<path class="mk-brd-gap" d="${cells[k].dInland}"/>`;
  for (const k of keys) h += `<path class="mk-brd" d="${cells[k].dInset}" stroke="${mixHex(paintColor(k), '#ff6fa4', .58)}"/>`;
  /* 海岸：白沙衬底 + 玫瑰墨岸线 + 外侧浅排线 */
  const od = sm(terraOutline(140));
  h += `<path class="mk-beach" d="${od}"/><path class="mk-shore" d="${od}"/><path class="mk-coast-hatch" d="${coastHatch()}"/>`;
  rt.gIsles.innerHTML = `<defs>${defs}</defs>` + h;

  /* 区名：排字，不挂牌。字号随缩放略收，别在放大时糊满屏。 */
  rt.plateAt = {};
  for (const k of keys) {
    const c = cells[k], r = regionGeo(k);
    if (!r) continue;
    let down = 0;
    for (const p of c.ring) if (p[1] > c.ctr.y) down = Math.max(down, p[1] - c.ctr.y);
    const fs = 19, tr = .42, w = [...r.name].length * fs * (1 + tr), ly = c.ctr.y + down * .58;
    names += `<g class="mk-rgname-g" data-rg="${esc(k)}">`
      + `<path class="mk-rgrule" d="M${(c.ctr.x - w / 2).toFixed(0)} ${(ly - fs * .92).toFixed(0)}H${(c.ctr.x + w / 2).toFixed(0)}"/>`
      + `<text class="mk-rgname" x="${(c.ctr.x + tr * fs / 2).toFixed(0)}" y="${ly.toFixed(0)}" style="fill:${mixHex(paintColor(k), '#dd5f92', .74)}">${esc(r.name)}</text>`
      + `<path class="mk-rgrule" d="M${(c.ctr.x - w / 2).toFixed(0)} ${(ly + fs * .92).toFixed(0)}H${(c.ctr.x + w / 2).toFixed(0)}"/>`
      + `</g>`;
    rt.plateAt[k] = { cx: c.ctr.x, cy: ly, w: w + 12 };
  }
  /* 区名单独成组：syncPlates 要用 transform 缩放它，混在版图里会被整层重排带走 */
  rt.gIsles.insertAdjacentHTML('beforeend', `<g data-mk-rgnames="1">${names}</g>`);
}
/* ===================== 7.4 小舆图 / 图题 =====================
   小舆图不是装饰：整张图缩到底之后，人需要知道「我现在看的这一块在整幅的哪里」。
   它只画两件事 —— 版图轮廓与视口框，多一笔都是噪音。 */
export function renderMini(rt: MapRT): void {
  const svg = rt.root.querySelector<SVGSVGElement>('[data-mk-mini-svg="1"]');
  if (!svg) return;
  const cells = CELL_SYS.cells;
  const keys = Object.keys(cells).sort((a, b) => cells[b].area - cells[a].area);
  let tint = '', brd = '';
  for (const k of keys) {
    tint += `<path d="${cells[k].d}" fill="${paintColor(k)}" opacity=".26"/>`;
    brd += `<path d="${cells[k].dInland}"/>`;
  }
  const cur = nodeById(rt.cur);
  svg.innerHTML =
    `<rect class="mm-sea" x="0" y="0" width="${WORLD_W}" height="${WORLD_H}"/>`
    + `<g class="mm-tint">${tint}</g>`
    + `<path class="mm-land-ln" d="${cells[keys[0]] ? keys.map(k => cells[k].d).join('') : ''}" fill-rule="evenodd"/>`
    + `<g class="mm-brd">${brd}</g>`
    + (cur ? `<circle class="mm-cur" cx="${cur.x}" cy="${cur.y}" r="46"/>` : '')
    + `<rect class="mm-vp" data-mk-vp="1" x="0" y="0" width="${WORLD_W}" height="${WORLD_H}"/>`;
  syncMini(rt);
}
/* 视口框：相机变一次跟一次。⚠ 只改 rect 的属性，不重建 DOM —— 每次重建会在拖拽时抖。 */
export function syncMini(rt: MapRT): void {
  const vp = (rt.vpEl && rt.vpEl.isConnected) ? rt.vpEl : (rt.vpEl = rt.root.querySelector<SVGRectElement>('[data-mk-vp="1"]'));
  if (!vp) return;
  const s = rt.cam.s || 1;
  const w = vw(rt) / s, h = vh_(rt) / s;
  vp.setAttribute('x', (-rt.cam.x / s).toFixed(1));
  vp.setAttribute('y', (-rt.cam.y / s).toFixed(1));
  vp.setAttribute('width', w.toFixed(1));
  vp.setAttribute('height', h.toFixed(1));
}
export function syncMiniCurrent(rt: MapRT): void {
  const miniSvg = rt.root.querySelector<SVGSVGElement>('[data-mk-mini-svg="1"]');
  if (!miniSvg) return;
  const curNode = nodeById(rt.cur);
  let dot = miniSvg.querySelector<SVGCircleElement>('.mm-cur');
  if (curNode) {
    if (!dot) {
      dot = __doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('class', 'mm-cur');
      dot.setAttribute('r', '46');
      const vp = miniSvg.querySelector('[data-mk-vp="1"]');
      if (vp) miniSvg.insertBefore(dot, vp);
      else miniSvg.appendChild(dot);
    }
    dot.setAttribute('cx', String(curNode.x));
    dot.setAttribute('cy', String(curNode.y));
  } else if (dot) {
    dot.remove();
  }
}
/* 图题那行小字：地点数 / 辖区数 / 层位数 —— 全部数出来，不许写死 */
export function renderCart(rt: MapRT): void {
  const box = rt.root.querySelector<HTMLElement>('[data-mk-cart-st="1"]');
  if (!box) return;
  const all = mapNodes();
  const rgs = new Set(all.map(p => p.rg));
  const alts = new Set(all.filter(p => p.alt).map(p => p.alt));
  box.innerHTML =
    `<b>${all.length}</b>处地点<i></i><b>${rgs.size}</b>方辖区<i></i><b>${alts.size}</b>重层位`;
}

/* 环的包围盒（区名排版与水洗半径都要用） */
function ringBox(ring: Pt[]): { x0: number; x1: number; y0: number; y1: number; w: number; h: number } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of ring) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}
/* ===================== 7.5 路网 ===================== */
export function renderPaths(rt: MapRT): void {
  const K1 = 0.18, K2 = 0.26;
  const CXW = WORLD_W / 2, CYW = WORLD_H / 2, IYF = 0.64;
  const drawn: Pt[][] = [];
  /* 弧度统一朝云海侧(外侧)鼓:中垂线两侧取离版图中心更远的那个控制点。 */
  function ctrl(a: MapNode, b: MapNode, kk: number): { x: number; y: number } {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const off = len * kk;
    const c1 = { x: mx - (dy / len) * off, y: my + (dx / len) * off };
    const c2 = { x: mx + (dy / len) * off, y: my - (dx / len) * off };
    const d1 = Math.hypot(c1.x - CXW, (c1.y - CYW) / IYF);
    const d2 = Math.hypot(c2.x - CXW, (c2.y - CYW) / IYF);
    return d1 >= d2 ? c1 : c2;
  }
  function sampleQ(a: MapNode, q: { x: number; y: number }, b: MapNode, n: number): Pt[] {
    const out: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      out.push([u * u * a.x + 2 * u * t * q.x + t * t * b.x, u * u * a.y + 2 * u * t * q.y + t * t * b.y]);
    }
    return out;
  }
  function segX(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
    const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
    if (Math.abs(d) < 1e-9) return false;
    const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
    const s = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
    // 端点邻域不算交叉:共享节点的边天然在端点相接
    return t > 0.04 && t < 0.96 && s > 0.04 && s < 0.96;
  }
  function crosses(poly: Pt[]): boolean {
    for (const q of drawn) {
      for (let m = 0; m < poly.length - 1; m++) {
        for (let n = 0; n < q.length - 1; n++) if (segX(poly[m], poly[m + 1], q[n], q[n + 1])) return true;
      }
    }
    return false;
  }
  mapEdges().forEach(e => {
    const a = nodeById(e.a), b = nodeById(e.b);
    if (!a || !b) return;
    if (a.rg === b.rg) {
      // 区内只画极淡引路线,不参与交叉检测:淡到 .15 的素线彼此叠一下读不出来
      const qi = ctrl(a, b, K1);
      const di = `M${a.x},${a.y}Q${qi.x.toFixed(1)},${qi.y.toFixed(1)} ${b.x},${b.y}`;
      const gi = mk('path', { class: 'mk-guide', d: di }) as SVGPathElement;
      gi.style.setProperty('--rg', paintColor(a.rg));
      rt.gPaths.appendChild(gi);
      (rt.guideOf[a.id] = rt.guideOf[a.id] || []).push(gi);
      (rt.guideOf[b.id] = rt.guideOf[b.id] || []).push(gi);
      return;
    }
    /* 采样密度 40:折线近似太粗会漏掉两条弧"擦着过"的相交。改小这个数会漏检。 */
    const SEG = 40;
    let q = ctrl(a, b, K1), poly = sampleQ(a, q, b, SEG), bumped = false;
    if (crosses(poly)) { q = ctrl(a, b, K2); poly = sampleQ(a, q, b, SEG); bumped = crosses(poly); }
    drawn.push(poly);
    const d = `M${a.x},${a.y}Q${q.x.toFixed(1)},${q.y.toFixed(1)} ${b.x},${b.y}`;
    const g = mk('g', {}) as SVGGElement;
    g.style.setProperty('--rg', paintColor(a.rg));
    g.appendChild(mk('path', { class: 'mk-path mk-path-t', d }));
    g.appendChild(mk('path', { class: 'mk-path-ink mk-path-ink-t', d }));
    if (bumped) rt.gPaths.insertBefore(g, rt.gPaths.firstChild); else rt.gPaths.appendChild(g);
  });
}

/* 辖区顶饰:轮廓线稿 × 层位基线气质,一枚内联 SVG。
   ⚠ 玫瑰金 currentColor + fill:none —— 辖区色只许待在灯芯里(4.1 面积律)。 */
const CROWN_P: Record<string, string> = {
  hub: '<circle cx="12" cy="11" r="5"/><circle cx="12" cy="11" r="1.1" fill="currentColor" stroke="none"/>',
  zx: '<path d="M12 4c1.6 2.3 3.1 3.3 3.1 5.6a3.1 3.1 0 1 1 -6.2 0C8.9 7.3 10.4 6.3 12 4z"/>',
  tf: '<path d="M12 12L9.6 6.4M12 12l-4.8 1.4M12 12l6 2.6M12 12l-1.2-5.6"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
  yy: '<path d="M15.5 5.5a8 8 0 1 0 0 13"/><path d="M12.5 9.5a4.8 4.8 0 0 0 0 9"/>',
  fx: '<path d="M12 4v9M9.8 6.7l4.4 3.6M14.2 6.7l-4.4 3.6"/>',
  zh: '<path d="M5 19c.6-5.5 4.5-10.2 14-12.4"/><path d="M9 16.4c2.6-3.6 5.6-6.2 9-7.8"/>',
  ns: '<path d="M12 4l7 7-7 7-7-7z"/><path d="M6.5 11h11"/>',
  xj: '<path d="M12 4.5l2 4.2 4.6.6-3.3 3.2.8 4.5-4.1-2.2-4.1 2.2.8-4.5-3.3-3.2 4.6-.6z"/>',
  my: '<path d="M12 4l1.5 6 6 2-6 2-1.5 6-1.5-6-6-2 6-2z"/>',
};
/* 五种层位的基线/拱线/位移。w = SVG 线宽(SVG 即节点主体)。 */
const CROWN_ALT: Record<string, { base: string; dy: number; w: number; dash?: string }> = {
  high: { base: '', dy: -2, w: 1.1 },
  float: { base: '<path d="M6.5 20.5h3M14.5 20.5h3" opacity=".75"/>', dy: -0.5, w: 1.3 },
  ground: { base: '<path d="M6 20.5h12" opacity=".9"/>', dy: 0, w: 1.6 },
  under: { base: '<path d="M6.5 6q5.5-4.5 11 0" opacity=".8"/><path d="M6.5 20.5h11" opacity=".8"/>', dy: 1.5, w: 1.6 },
  edge: { base: '', dy: 0, w: 1.4, dash: '3 2.5' },
};
function crownSvg(rg: string, alt: string): string {
  const a = CROWN_ALT[alt] || CROWN_ALT.ground;
  const p = CROWN_P[rg] || '';
  const dash = a.dash ? ` stroke-dasharray="${a.dash}"` : '';
  const g = a.dy ? `<g transform="translate(0 ${a.dy})">${p}</g>` : p;
  return `<svg class="mk-crown-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="${a.w}" stroke-linecap="round" stroke-linejoin="round"${dash} aria-hidden="true">${g}${a.base}</svg>`;
}

/* ===================== 11.1 节点 + 11.2 书签光片 ===================== */
/* 11.2 书签三态唯一判定口,接真实世界书绑定态(managedEntryStates.location)。
   ⚠ 刷新只会在 mountMap 里发起一次,首帧必是「未刷新」⇒ loc 空桶时回落老判法,
     否则开局那一下所有光片会全灭一帧。非【地点】条目(home)同走回落。 */
function bmState(p: MapNode): 'on' | 'part' | 'off' {
  const loc = managedEntryStates.location;
  if (!loc || !Object.keys(loc).length) return p.wb ? 'on' : 'off';
  const { kind, name } = parseManagedEntryName(p.wb);
  if (kind !== 'location' || !name) return p.wb ? 'on' : 'off';
  /* 真实态优先:注册表没登记的地点在这儿会判成 off,而卡上开关已按真实态显示"已开",
     两个指示物就会互相打脸。 */
  const real = wbReal[name];
  if (real) return real.on ? 'on' : 'part';
  const s = loc[name];
  if (!s) return 'off';
  return s.enabled ? 'on' : s.bound ? 'part' : 'off';
}
/* 地点卡上的世界书开关要的三样:条目名、开关态、命中份数。
   ⚠ 注册表(managedEntryStates)只装 localStorage 登记过的地点 ⇒ 查不到时给 unknown 而非
     "没有绑定":真实存在但未登记的条目照样能开,判死会让开关白白禁掉。 */
export const wbReal: Record<string, { on: boolean; count: number }> = {};
export function wbInfoOf(p: MapNode): { name: string; state: 'on' | 'off' | 'unknown'; count: number } | null {
  const { kind, name } = parseManagedEntryName(p.wb);
  if (kind !== 'location' || !name) return null;
  const real = wbReal[name];
  if (real) return { name, state: real.on ? 'on' : 'off', count: real.count };
  const s = managedEntryStates.location?.[name];
  if (!s) return { name, state: 'unknown', count: 0 };
  return { name, state: s.enabled ? 'on' : 'off', count: s.count };
}
export function wbSwitchHtml(p: MapNode): string {
  const info = wbInfoOf(p);
  if (!info) return '';
  const label = info.state === 'on' ? '世界书已开' : info.state === 'off' ? '世界书未开' : '世界书';
  const cnt = info.count > 1 ? `<b>${info.count}</b>` : '';
  return `<button class="thm-wbsw" data-l3-wb="1" data-st="${info.state}" type="button"
    aria-pressed="${info.state === 'on'}" title="${esc(info.name)} · 点击开关该地点世界书条目">
    <i class="fa-solid fa-book-open"></i><span>${label}</span>${cnt}</button>`;
}
/* 世界书刷新是异步的,扫完就地改光片三态,不重排整图(12-16)。 */
export function applyBookmarkStates(rt: MapRT): void {
  if (rt.isRoster) { rt.onRosterSync?.(); return; }
  for (const p of mapNodes()) {
    const el = rt.nodeEls[p.id]; if (!el) continue;
    const st = bmState(p);
    const pin = el.querySelector('.mk-disc, .thm-pin');
    const old = el.querySelector<HTMLElement>('.mk-bm, .thm-bm');
    if (st === 'off') { old?.remove(); continue; }
    if (old) { old.dataset.st = st; continue; }
    const bm = __doc.createElement('span');
    bm.className = 'mk-bm'; bm.dataset.st = st;
    pin?.appendChild(bm);
  }
}
export function renderNodes(rt: MapRT): void {
  const order = allRegionGeo().map(r => r.id);
  const layout = getMapLayout();
  for (const p of mapNodes()) {
    /* 玩家拖过的坐标覆盖种子:落回 MapNode 上,摆位以后一切消费都按它。
       ⚠ 没覆盖时必须显式写回 sx/sy,不能"保持原样":x/y 是上一次渲染留下的可变量,
         「重置坐标」清掉存储后若不写回,节点会停在拖走的位置上还报成功。 */
    const ov = layout.pos?.[p.full];
    const has = !!ov && typeof ov.x === 'number' && typeof ov.y === 'number';
    p.x = has ? (ov as { x: number }).x : p.sx;
    p.y = has ? (ov as { y: number }).y : p.sy;
    const el = __doc.createElement('div');
    el.className = 'mk-node';
    el.dataset.id = p.id; el.dataset.tier = p.tier; el.dataset.rg = p.rg;
    el.dataset.alt = p.alt;                      // 丝带筛选按这个选,别去读 pin 的 data-mat
    el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
    el.style.setProperty('--rg', paintColor(p.rg));
    el.style.transitionDelay = `${order.indexOf(p.rg) * 40 + 120}ms`;
    const pin = __doc.createElement('div');
    pin.className = 'mk-pin'; pin.dataset.mat = MATS[p.alt] || 'glass';
    /* 灯台 = 圆饼(.mk-disc) + 辖区顶饰(.mk-glyph)。
       顶饰是 SVG 线稿，尺寸/描边全交给 CSS：档位只改圆饼直径，不改图标画法。 */
    const disc = __doc.createElement('span');
    disc.className = 'mk-disc';
    const gl = __doc.createElement('span');
    gl.className = 'mk-glyph';
    gl.innerHTML = crownSvg(p.rg, p.alt);
    disc.appendChild(gl);
    const st = bmState(p);
    if (st !== 'off') {
      const bm = __doc.createElement('span');
      bm.className = 'mk-bm'; bm.dataset.st = st;
      disc.appendChild(bm);
    }
    pin.appendChild(disc);
    el.appendChild(pin);
    const lb = __doc.createElement('div');
    lb.className = 'mk-label';
    // 只写短名:高度层由 pin 材质 + 图例表达,写进标签会让每条宽出四成、挤掉别人
    lb.textContent = p.short;
    el.appendChild(lb);
    rt.nodes.appendChild(el);
    rt.nodeEls[p.id] = el;
  }
}

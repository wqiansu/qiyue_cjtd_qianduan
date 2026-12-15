// map-roster.ts — 默认「地点名册」视图：严格按云海舆图 9 大辖区 + 5 档高度层分类，
// 零 SVG/Voronoi/rAF 开销秒开；复用 L3 地点交互卡、已开书/设置抽屉、自定义地点，并提供一键切回「云海舆图（备用）」。
import { esc, escAttr, __doc, __win } from '../../lib/dom-utils';
import { getManagedItems } from '../../lib/managed-store';
import { parseManagedEntryName } from '../managed-modal';
import {
  allRegionGeo, regionGeo, mapNodes, nodeById,
  type MapNode, type MapRegionGeo,
} from '../../lib/world/map-geo';
import { matchSeed } from '../../lib/world/map-seed';
import { getPlaces } from '../../lib/world/place-store';
import { thToast } from '../../lib/world/ui-kit';
import {
  COPY, ALT_CN, ALT_ORDER, paintColor, mkIcon, wbInfoOf,
  type MapRT,
} from './map-modal-svg';

export type MapRosterHostCallbacks = {
  readMvuLoc: () => string;
  openPlaceCard: (rt: MapRT, p: MapNode) => void;
  closePlaceCard: (rt: MapRT) => void;
  onCardClick: (rt: MapRT, t: HTMLElement) => boolean;
  syncCard: (rt: MapRT) => void;
  bindBands: (rt: MapRT) => void;
  bindSettings: (rt: MapRT) => void;
  bindBooks: (rt: MapRT) => void;
  toggleSettings: (rt: MapRT) => void;
  closeSettings: (rt: MapRT) => void;
  toggleBooks: (rt: MapRT) => void;
  closeBooks: (rt: MapRT) => void;
  openCustomPlacesPanel: (rt: MapRT) => void;
  openAtlasView: () => void;
  openAssetLocations: () => void;
  closeAll: () => void;
  quickGoPlace: (rt: MapRT, p: MapNode) => Promise<void>;
  quickToggleWb: (rt: MapRT, p: MapNode) => Promise<void>;
  syncCurrentFromMvu: (rt: MapRT) => void;
  refreshWbStates: (rt: MapRT) => Promise<void>;
  destroyMap: () => void;
  isActiveRT: (rt: MapRT) => boolean;
};

type RosterState = {
  region: string; // 'all' | MapRegionId
  alt: string;    // '' | MapAlt
  query: string;
  tag: string;
  onlyOpenWb: boolean;
  collapsed: Set<string>;
};

const TIER_RANK: Record<string, number> = { hub: 0, main: 1, sub: 2 };
const TIER_LABEL: Record<string, string> = { hub: '枢纽', main: '主场', sub: '' };

function rosterShellHtml(): string {
  return `<div class="mk-wrap mkr-wrap" data-thm-root="1" data-mk-wrap="1" data-mk-roster="1">
  <div class="mk-top mkr-top">
    <div class="mk-here" data-thm-here="1" title="查看此刻所在地点详情" role="button" tabindex="0">
      <span class="dot"></span>
      <span class="mk-here-t">
        <span class="mark" data-thm-here-mark="1">${esc(COPY.here)}</span>
        <span class="nm" data-thm-here-txt="1"></span>
      </span>
      <span class="rg" data-thm-here-rg="1"></span>
    </div>
    <label class="mk-find mkr-find" title="实时搜索地点名、别名、环境、设施或世界书条目；回车直开首项">
      ${mkIcon('search')}
      <input data-mkr-search="1" placeholder="搜地点 / 别名 / 设施 / 功能…" autocomplete="off">
      <button class="mkr-find-clear" data-mkr-clear-q="1" type="button" title="清空搜索" hidden>${mkIcon('x')}</button>
    </label>
    <div class="mk-spacer"></div>
    <button class="mk-btn" data-mkr-act="custom-places" title="查看或增删自定义地点与演化近况">${mkIcon('plus')}自定义地点</button>
    <button class="mk-btn" data-thm-act="books" title="已开世界书总览">${mkIcon('book')}已开书</button>
    <button class="mk-btn" data-thm-act="settings" title="地点与地图设置">${mkIcon('sliders')}设置</button>
    <button class="mk-btn" data-mkr-act="assets" title="进入世界资产库（导入/导出/标签管理）">${mkIcon('tags')}资产库</button>
    <button class="mk-btn mkr-btn-atlas" data-mkr-act="atlas" title="切换至云海交互舆图（备用）">${mkIcon('map')}切换舆图</button>
    <button class="mk-btn mk-btn-backworld" data-mkr-act="back" title="关闭名册返回">‹ 返回</button>
  </div>

  <div class="mkr-body">
    <aside class="mkr-nav" data-mkr-nav="1" aria-label="按舆图辖区分类"></aside>
    <section class="mkr-main">
      <div class="mkr-head" data-mkr-head="1"></div>
      <div class="mkr-filters" data-mkr-filters="1"></div>
      <div class="mkr-list" data-mkr-list="1"></div>
    </section>
    <div class="mk-drawer" data-thm-set="1" hidden></div>
    <div class="mk-drawer" data-thm-books="1" hidden></div>
    <div class="mk-l3" data-thm-l3="1"></div>
  </div>
</div>`;
}

function nodeTagsMap(): Map<string, string[]> {
  const items = getManagedItems('location');
  const out = new Map<string, string[]>();
  for (const [name, item] of Object.entries(items)) {
    if (item?.tags?.length) out.set(name, item.tags);
  }
  return out;
}

function allLocationTags(tagMap: Map<string, string[]>): string[] {
  const seen = new Set<string>();
  for (const arr of tagMap.values()) for (const t of arr) seen.add(t);
  return Array.from(seen).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}

function tagsOfNode(p: MapNode, tagMap: Map<string, string[]>): string[] {
  const { kind, name } = parseManagedEntryName(p.wb);
  return kind === 'location' && name ? (tagMap.get(name) || []) : [];
}

function matchRosterQuery(p: MapNode, q: string): boolean {
  if (!q) return true;
  const hay = [
    p.full, p.short, p.aka, p.env, p.wb,
    ...(p.facil || []), ...(p.funcs || []), ...(p.sn || []), p.un || '',
  ].join('\n').toLowerCase();
  return hay.includes(q);
}

function sortRosterNodes(list: MapNode[], curId: string): MapNode[] {
  return [...list].sort((a, b) => {
    const ca = a.id === curId ? 0 : 1;
    const cb = b.id === curId ? 0 : 1;
    if (ca !== cb) return ca - cb;
    const ta = TIER_RANK[a.tier] ?? 2;
    const tb = TIER_RANK[b.tier] ?? 2;
    if (ta !== tb) return ta - tb;
    return a.full.localeCompare(b.full, 'zh-Hans-CN');
  });
}

function cardItemHtml(p: MapNode, curId: string, trackedSet: Set<string>, rgName: string): string {
  const isCur = p.id === curId;
  const wb = wbInfoOf(p);
  const tierTxt = TIER_LABEL[p.tier] || '';
  const chips = [...(p.facil || []).slice(0, 2), ...(p.funcs || []).slice(0, 1)].slice(0, 3);
  const evoBadge = trackedSet.has(p.full) || trackedSet.has(p.short) || trackedSet.has(p.id)
    ? '<span class="mkr-pill mkr-pill-evo" title="已纳入地点演化追踪">演化</span>' : '';
  const wbOn = wb?.state === 'on';
  const wbBtn = wb
    ? `<button class="mkr-act-wb${wbOn ? ' on' : ''}" data-mkr-wb="${escAttr(p.id)}" type="button" title="${wbOn ? '已开启世界书条目，点击关闭' : '未开启世界书条目，点击开启'}"><span class="mkr-wb-dot"></span>${wbOn ? '已开' : '未开'}</button>`
    : '';
  return `<article class="mkr-card${isCur ? ' is-cur' : ''}" data-mkr-card="${escAttr(p.id)}" style="--rg:${paintColor(p.rg)}" tabindex="0" role="button">
    <div class="mkr-card-top">
      <div class="mkr-card-title">
        <span class="mkr-card-name">${esc(p.full)}</span>
        ${p.aka ? `<span class="mkr-card-aka">「${esc(p.aka)}」</span>` : ''}
      </div>
      <div class="mkr-card-badges">
        ${isCur ? '<span class="mkr-pill mkr-pill-cur">在此</span>' : ''}
        ${tierTxt ? `<span class="mkr-pill mkr-pill-tier">${esc(tierTxt)}</span>` : ''}
        ${evoBadge}
        <span class="mkr-pill mkr-pill-alt">${esc(ALT_CN[p.alt] || p.alt)}</span>
      </div>
    </div>
    <p class="mkr-card-env">${esc(p.env || `${rgName} · ${p.full}`)}</p>
    <div class="mkr-card-foot">
      <div class="mkr-chips">${chips.map(c => `<span class="mkr-chip">${esc(c)}</span>`).join('')}</div>
      <div class="mkr-card-acts">
        ${wbBtn}
        <button class="mkr-act-go" data-mkr-go="${escAttr(p.id)}" type="button" title="前往此处或生成前往指令">前往</button>
      </div>
    </div>
  </article>`;
}

export function mountMapRoster(host: HTMLElement, cb: MapRosterHostCallbacks): MapRT {
  host.innerHTML = rosterShellHtml();
  const root = host.querySelector<HTMLElement>('[data-thm-root="1"]');
  if (!root) throw new Error('[地点名册] 外壳挂载失败');
  const q = <T extends Element>(s: string): T => {
    const el = root.querySelector<T>(s);
    if (!el) throw new Error(`[地点名册] 缺少 ${s}`);
    return el;
  };
  // 占位的轻量不可见容器，确保复用 MapRT 类型与 L3/抽屉逻辑时不访问 null
  const dummyEl = __doc.createElement('div');
  const dummySvg = __doc.createElementNS('http://www.w3.org/2000/svg', 'g');

  const rt: MapRT = {
    root,
    shell: root,
    view: dummyEl,
    world: dummyEl,
    nodes: dummyEl,
    gIsles: dummySvg,
    gPaths: dummySvg,
    cam: { x: 0, y: 0, s: 1 },
    vel: { x: 0, y: 0 },
    nodeEls: {}, cloudEls: [], clusterEls: {}, plateAt: {}, lblBox: {}, guideOf: {},
    cur: '', rawLoc: '', altFocus: '', tagFilter: '', flashT: 0,
    tier: 0, lockTier: true,
    fpsHist: [], lowStreak: 0, frames: 0, lastDegrade: 0, fpsShow: 0,
    slowRun: 0, perfTxt: '', perfAt: 0, perfEl: null,
    lastT: 0, lodAt: 0, reduceMotion: false, lastRaw: 'day',
    rafId: 0, pollId: 0, drag: null, dragCap: false, nodeDrag: null, camAnim: 0,
    ac: new AbortController(), ro: null, mo: null, timers: [], onVarUpdate: null,
    vwNow: 0, vhNow: 0,
    l3: q<HTMLElement>('[data-thm-l3="1"]'),
    setDrawer: q<HTMLElement>('[data-thm-set="1"]'),
    books: q<HTMLElement>('[data-thm-books="1"]'),
    tagpop: dummyEl,
    card: null, cardWait: 0, moved: 0,
    isRoster: true,
  };

  const navEl = q<HTMLElement>('[data-mkr-nav="1"]');
  const headEl = q<HTMLElement>('[data-mkr-head="1"]');
  const filtersEl = q<HTMLElement>('[data-mkr-filters="1"]');
  const listEl = q<HTMLElement>('[data-mkr-list="1"]');
  const searchInp = q<HTMLInputElement>('[data-mkr-search="1"]');
  const clearQBtn = q<HTMLButtonElement>('[data-mkr-clear-q="1"]');

  const state: RosterState = {
    region: 'all',
    alt: '',
    query: '',
    tag: '',
    onlyOpenWb: false,
    collapsed: new Set<string>(),
  };

  const regions: MapRegionGeo[] = allRegionGeo();
  const regionMap = new Map<string, MapRegionGeo>(regions.map(r => [r.id, r]));

  const syncHereCapsule = () => {
    const txt = root.querySelector<HTMLElement>('[data-thm-here-txt="1"]');
    const mark = root.querySelector<HTMLElement>('[data-thm-here-mark="1"]');
    const rgEl = root.querySelector<HTMLElement>('[data-thm-here-rg="1"]');
    const p = nodeById(rt.cur);
    if (!p) {
      if (txt) txt.textContent = rt.rawLoc || '未定位';
      if (mark) mark.textContent = COPY.noMatch;
      if (rgEl) rgEl.textContent = '';
      return;
    }
    if (txt) txt.textContent = p.short;
    if (mark) mark.textContent = COPY.here;
    if (rgEl) rgEl.textContent = `${regionGeo(p.rg)?.name || ''} · ${ALT_CN[p.alt] || p.alt}`;
  };

  let lastFiltered: MapNode[] = [];

  const renderRoster = () => {
    const prevListTop = listEl.scrollTop;
    const prevNavLeft = navEl.scrollLeft;
    syncHereCapsule();
    const allNodes = mapNodes();
    const tagMap = nodeTagsMap();
    const qLower = state.query.trim().toLowerCase();
    const curNode = nodeById(rt.cur);
    const curRg = curNode?.rg || '';
    const trackedSet = new Set(getPlaces().map(x => x.name));

    // 先算全局条件（不含 region/alt）用于统计左侧各辖区数量
    const baseNodes = allNodes.filter(p => {
      if (!matchRosterQuery(p, qLower)) return false;
      if (state.tag && !tagsOfNode(p, tagMap).includes(state.tag)) return false;
      if (state.onlyOpenWb && wbInfoOf(p)?.state !== 'on') return false;
      return true;
    });

    const countByRegion = new Map<string, number>();
    for (const p of baseNodes) countByRegion.set(p.rg, (countByRegion.get(p.rg) || 0) + 1);

    // 1. 左侧 9 大舆图辖区导航
    const navItems = [
      `<button class="mkr-nav-item${state.region === 'all' ? ' active' : ''}" data-mkr-rg="all" type="button">
        <span class="mkr-nav-dot mkr-nav-dot-all"></span>
        <span class="mkr-nav-name">全部辖区</span>
        <span class="mkr-nav-cnt">${baseNodes.length}</span>
      </button>`,
      ...regions.map(r => {
        const cnt = countByRegion.get(r.id) || 0;
        const isHereRg = curRg === r.id;
        return `<button class="mkr-nav-item${state.region === r.id ? ' active' : ''}${cnt === 0 ? ' is-zero' : ''}" data-mkr-rg="${escAttr(r.id)}" type="button">
          <span class="mkr-nav-dot" style="background:${paintColor(r.id)}"></span>
          <span class="mkr-nav-name">${esc(r.name)}${isHereRg ? '<em class="mkr-nav-here">在此</em>' : ''}</span>
          <span class="mkr-nav-cnt">${cnt}</span>
        </button>`;
      }),
    ];
    navEl.innerHTML = `<div class="mkr-nav-hd">舆图辖区分类</div><div class="mkr-nav-list">${navItems.join('')}</div>`;

    // 2. 当前辖区子集（用于统计高度层）
    const inRegion = state.region === 'all' ? baseNodes : baseNodes.filter(p => p.rg === state.region);
    const countByAlt = new Map<string, number>();
    for (const p of inRegion) countByAlt.set(p.alt, (countByAlt.get(p.alt) || 0) + 1);

    const filtered = state.alt ? inRegion.filter(p => p.alt === state.alt) : inRegion;
    lastFiltered = sortRosterNodes(filtered, rt.cur);

    // 3. 右侧区头
    const activeRg = state.region === 'all' ? null : regionMap.get(state.region);
    const allOpenCollapsed = state.region === 'all' && regions.every(r => state.collapsed.has(r.id));
    headEl.innerHTML = activeRg
      ? `<div class="mkr-head-main">
          <span class="mkr-head-dot" style="background:${paintColor(activeRg.id)}"></span>
          <h3>${esc(activeRg.name)}</h3>
          <span class="mkr-head-cnt">${lastFiltered.length} 处地点</span>
        </div>
        <p class="mkr-head-desc">${esc(activeRg.desc)}</p>`
      : `<div class="mkr-head-main">
          <span class="mkr-head-dot mkr-nav-dot-all"></span>
          <h3>全部辖区名册</h3>
          <span class="mkr-head-cnt">${lastFiltered.length} / ${allNodes.length} 处地点</span>
          <button class="mkr-head-toggle" data-mkr-fold-all="${allOpenCollapsed ? 'expand' : 'collapse'}" type="button">${allOpenCollapsed ? '全部展开' : '全部收起'}</button>
        </div>
        <p class="mkr-head-desc">按云海舆图 9 大辖区分组排列，点击任意地点展开完整交互卡（前往 / 拼指令 / 开关世界书 / 地点演化）。</p>`;

    // 4. 高度层 + 已开书 + 标签筛选条
    const altBtns = [
      `<button class="mkr-fchip${!state.alt ? ' on' : ''}" data-mkr-alt="" type="button">全部层级 <em>${inRegion.length}</em></button>`,
      ...ALT_ORDER.map(a => {
        const c = countByAlt.get(a) || 0;
        if (c === 0 && state.alt !== a) return '';
        return `<button class="mkr-fchip${state.alt === a ? ' on' : ''}" data-mkr-alt="${a}" type="button">${esc(ALT_CN[a] || a)} <em>${c}</em></button>`;
      }),
    ].filter(Boolean).join('');

    const tags = allLocationTags(tagMap);
    const tagSel = tags.length
      ? `<select class="mkr-tag-sel" data-mkr-tag="1" aria-label="按标签筛选">
          <option value="">全部标签</option>
          ${tags.map(t => `<option value="${escAttr(t)}"${state.tag === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}
        </select>`
      : '';

    filtersEl.innerHTML = `<div class="mkr-alt-pills">${altBtns}</div>
      <div class="mkr-filter-right">
        <button class="mkr-fchip mkr-fchip-wb${state.onlyOpenWb ? ' on' : ''}" data-mkr-onlywb="1" type="button">仅看已开书</button>
        ${tagSel}
      </div>`;

    // 5. 地点卡片列表
    if (!lastFiltered.length) {
      listEl.innerHTML = `<div class="mkr-empty">当前筛选条件下没有匹配地点。${(qLower || state.alt || state.tag || state.onlyOpenWb) ? '<button class="mkr-empty-reset" data-mkr-reset-filter="1" type="button">清空筛选</button>' : ''}</div>`;
      return;
    }

    if (state.region !== 'all') {
      const rgName = activeRg?.name || '';
      listEl.innerHTML = `<div class="mkr-grid">${lastFiltered.map(p => cardItemHtml(p, rt.cur, trackedSet, rgName)).join('')}</div>`;
      return;
    }

    // 全部辖区：按舆图 9 大辖区分组展示
    const byRg = new Map<string, MapNode[]>();
    for (const p of lastFiltered) {
      const arr = byRg.get(p.rg);
      if (arr) arr.push(p);
      else byRg.set(p.rg, [p]);
    }
    const groupsHtml = regions.map(r => {
      const items = byRg.get(r.id);
      if (!items || !items.length) return '';
      const folded = !qLower && state.collapsed.has(r.id);
      const sorted = sortRosterNodes(items, rt.cur);
      return `<div class="mkr-group${folded ? ' is-folded' : ''}" data-mkr-group="${escAttr(r.id)}">
        <button class="mkr-group-hd" data-mkr-group-toggle="${escAttr(r.id)}" type="button" style="--rg:${paintColor(r.id)}">
          <span class="mkr-group-bar"></span>
          <span class="mkr-group-name">${esc(r.name)}</span>
          <span class="mkr-group-cnt">${sorted.length}</span>
          <span class="mkr-group-desc">${esc(r.desc)}</span>
          <span class="mkr-group-caret" aria-hidden="true">${folded ? '▸' : '▾'}</span>
        </button>
        ${folded ? '' : `<div class="mkr-grid">${sorted.map(p => cardItemHtml(p, rt.cur, trackedSet, r.name)).join('')}</div>`}
      </div>`;
    }).filter(Boolean).join('');
    listEl.innerHTML = groupsHtml;
    if (prevListTop > 0) listEl.scrollTop = prevListTop;
    if (prevNavLeft > 0) navEl.scrollLeft = prevNavLeft;
  };

  rt.onRosterSync = () => {
    if (cb.isActiveRT(rt)) renderRoster();
  };

  // 初始化当前位置与监听
  rt.rawLoc = cb.readMvuLoc();
  const seed = rt.rawLoc ? matchSeed(rt.rawLoc) : undefined;
  rt.cur = seed ? seed.wb : '';

  const sig = { signal: rt.ac.signal };
  cb.bindBands(rt);
  cb.bindSettings(rt);
  cb.bindBooks(rt);

  // 搜索框输入与回车（防抖 + 支持中文 IME 拼音输入）
  let searchTimer: number | null = null;
  let searchComposing = false;
  searchInp.addEventListener('compositionstart', () => { searchComposing = true; }, sig);
  searchInp.addEventListener('compositionend', () => {
    searchComposing = false;
    state.query = searchInp.value;
    clearQBtn.hidden = !state.query;
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(renderRoster, 100);
  }, sig);
  searchInp.addEventListener('input', e => {
    state.query = searchInp.value;
    clearQBtn.hidden = !state.query;
    if (searchComposing || (e as InputEvent).isComposing) return;
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(renderRoster, 140);
  }, sig);
  searchInp.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (!lastFiltered.length) { thToast(COPY.noResult, 'warn'); return; }
    e.preventDefault();
    cb.openPlaceCard(rt, lastFiltered[0]);
  }, sig);

  // 预览条手写锁定（与舆图 L3 保持完全一致）
  root.addEventListener('input', e => {
    if (!rt.card || rt.card.custom) return;
    if (!(e.target as HTMLElement).closest?.('[data-l3-prev="1"]')) return;
    rt.card.custom = true;
    cb.syncCard(rt);
  }, sig);

  // 标签下拉筛选
  filtersEl.addEventListener('change', e => {
    const sel = (e.target as HTMLElement).closest?.<HTMLSelectElement>('[data-mkr-tag="1"]');
    if (!sel) return;
    state.tag = sel.value;
    renderRoster();
  }, sig);

  // 统一点击委托
  root.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const topAct = t.closest?.('[data-thm-act],[data-mkr-act]');
    if (!rt.setDrawer.hidden && !rt.setDrawer.contains(t)) { cb.closeSettings(rt); if (!topAct) return; }
    if (!rt.books.hidden && !rt.books.contains(t)) { cb.closeBooks(rt); if (!topAct) return; }
    if (rt.card && cb.onCardClick(rt, t)) return;

    if (t.closest?.('[data-mkr-clear-q="1"]')) {
      state.query = '';
      searchInp.value = '';
      clearQBtn.hidden = true;
      renderRoster();
      searchInp.focus();
      return;
    }
    const thmAct = t.closest<HTMLElement>('[data-thm-act]');
    if (thmAct) {
      const act = thmAct.dataset.thmAct || '';
      if (act === 'books') cb.toggleBooks(rt);
      else if (act === 'settings') cb.toggleSettings(rt);
      return;
    }
    const mkrAct = t.closest<HTMLElement>('[data-mkr-act]');
    if (mkrAct) {
      const act = mkrAct.dataset.mkrAct || '';
      if (act === 'atlas') cb.openAtlasView();
      else if (act === 'custom-places') cb.openCustomPlacesPanel(rt);
      else if (act === 'assets') cb.openAssetLocations();
      else if (act === 'back') cb.closeAll();
      return;
    }
    if (t.closest?.('[data-thm-here="1"]')) {
      const curP = nodeById(rt.cur);
      if (curP) cb.openPlaceCard(rt, curP);
      else thToast(COPY.noMatch, 'info');
      return;
    }
    const navBtn = t.closest<HTMLElement>('[data-mkr-rg]');
    if (navBtn) {
      state.region = navBtn.dataset.mkrRg || 'all';
      state.alt = '';
      renderRoster();
      listEl.scrollTop = 0;
      return;
    }
    const altBtn = t.closest<HTMLElement>('[data-mkr-alt]');
    if (altBtn) {
      state.alt = altBtn.dataset.mkrAlt || '';
      renderRoster();
      return;
    }
    if (t.closest?.('[data-mkr-onlywb="1"]')) {
      state.onlyOpenWb = !state.onlyOpenWb;
      renderRoster();
      return;
    }
    const foldAll = t.closest<HTMLElement>('[data-mkr-fold-all]');
    if (foldAll) {
      if (foldAll.dataset.mkrFoldAll === 'collapse') regions.forEach(r => state.collapsed.add(r.id));
      else state.collapsed.clear();
      renderRoster();
      return;
    }
    if (t.closest?.('[data-mkr-reset-filter="1"]')) {
      state.query = ''; state.alt = ''; state.tag = ''; state.onlyOpenWb = false;
      searchInp.value = ''; clearQBtn.hidden = true;
      renderRoster();
      return;
    }
    const grpBtn = t.closest<HTMLElement>('[data-mkr-group-toggle]');
    if (grpBtn) {
      const rgId = grpBtn.dataset.mkrGroupToggle || '';
      if (state.collapsed.has(rgId)) state.collapsed.delete(rgId);
      else state.collapsed.add(rgId);
      renderRoster();
      return;
    }
    const wbBtn = t.closest<HTMLElement>('[data-mkr-wb]');
    if (wbBtn) {
      const p = nodeById(wbBtn.dataset.mkrWb || '');
      if (p) void cb.quickToggleWb(rt, p);
      return;
    }
    const goBtn = t.closest<HTMLElement>('[data-mkr-go]');
    if (goBtn) {
      const p = nodeById(goBtn.dataset.mkrGo || '');
      if (p) void cb.quickGoPlace(rt, p);
      return;
    }
    const cardEl = t.closest<HTMLElement>('[data-mkr-card]');
    if (cardEl) {
      const p = nodeById(cardEl.dataset.mkrCard || '');
      if (p) cb.openPlaceCard(rt, p);
    }
  }, sig);

  // 键盘支持：卡片 Enter 打开、Esc 优先关抽屉/L3 卡
  root.setAttribute('tabindex', '-1');
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!rt.setDrawer.hidden) { e.preventDefault(); e.stopPropagation(); cb.closeSettings(rt); return; }
      if (!rt.books.hidden) { e.preventDefault(); e.stopPropagation(); cb.closeBooks(rt); return; }
      if (rt.card) { e.preventDefault(); e.stopPropagation(); cb.closePlaceCard(rt); return; }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const t = e.target as HTMLElement;
      if (t.closest?.('[data-thm-here="1"]')) {
        e.preventDefault();
        const curP = nodeById(rt.cur);
        if (curP) cb.openPlaceCard(rt, curP);
        return;
      }
      if (t.matches?.('[data-mkr-card]')) {
        e.preventDefault();
        const p = nodeById(t.dataset.mkrCard || '');
        if (p) cb.openPlaceCard(rt, p);
      }
    }
  }, sig);

  // 宿主关闭/隐藏自动清理
  if (typeof MutationObserver !== 'undefined') {
    rt.mo = new MutationObserver(() => {
      if (!cb.isActiveRT(rt)) return;
      const ovEl = rt.root.closest('.th-modal-overlay-2') as HTMLElement | null;
      if (!rt.root.isConnected || (ovEl && ovEl.style.display === 'none')) cb.destroyMap();
    });
    rt.mo.observe(host, { childList: true });
    const ov = host.closest('.th-modal-overlay-2');
    if (ov) rt.mo.observe(ov, { attributes: true, attributeFilter: ['style'] });
  }

  // MVU 实时位置同步
  rt.pollId = __win.setInterval(() => cb.syncCurrentFromMvu(rt), 1500);
  rt.onVarUpdate = () => { if (cb.isActiveRT(rt)) cb.syncCurrentFromMvu(rt); };
  try {
    const evName = (window as any).Mvu?.events?.VARIABLE_UPDATE_ENDED || 'mag_variable_update_ended';
    const evOn = (window as any).eventOn || (__win as any).eventOn;
    const ret = typeof evOn === 'function' ? evOn(evName, rt.onVarUpdate) : null;
    if (ret && typeof ret.stop === 'function') rt.onVarStop = () => ret.stop?.();
  } catch { rt.onVarUpdate = null; }

  renderRoster();
  void cb.refreshWbStates(rt);
  return rt;
}

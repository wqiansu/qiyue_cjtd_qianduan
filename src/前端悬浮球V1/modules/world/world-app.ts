// 读全局接口 window 优先 → getRoot() 兜底（跨窗口陷阱）。
import { esc, qs } from '../../lib/dom-utils';
import { openModal2, closeModal2 } from '../../lib/status-bar-bridge';
import { getRoot, getTavernChatId } from '../../lib/tavern-api';
import { iconHtml } from '../../lib/icons';
import { phoneShellHtml, startPhoneClock, stopPhoneClock, resetPhoneDrag, setPhoneHomeHandler, setPhoneExitHandler, setPhoneMapHandler, setPhoneQuickAppsProvider, setPhoneQuickOpenHandler, setWorldCapsuleBusy } from '../../lib/world/phone-shell';
import { openWorldMapModal } from './map-modal';
import { renderDesktopLeftColumn, renderDesktopDock } from './desktop-widgets';
import {
  getWorldApps,
  setWorldAppOpenHandler,
} from '../../lib/world/world-store';
import './settings-app';   // 副作用导入：触发 settings-app 自注册桌面「设置」app
import '../../lib/world/world-live-bridge'; // 副作用导入：挂载 __th_world_live__ 全生态活态摘要桥
import { startInjectionBus } from '../../lib/world/inject-plan';
// APP 自注册：import 即触发各 APP 模块底部的 registerWorldApp（桌面壳只读注册表，不直接调用）。
import './wechat';
import './evolution';
import './theater';
import './forum';
import './tangxin';
import './call';
import './bili';
import './red';
import './cal';
import './diary';
import './browser';
import './taobao';
import './meituan';
import './fanfan';
import './xmly';
import './memory-center';
import './wkb';
// eslint-disable-next-line import-x/no-duplicates -- keep side-effect import order/wiring check
import { maybeAutoEvolve } from './evolution';
import { maybeAutoWorldAdvance } from './world-state-ui';
import { getTavernFloorCount } from '../../lib/world/ai-chat';
import { maybeAutoPulse, getPulseConfig } from '../../lib/world/world-pulse';
import { worldRuntime } from '../../lib/runtime-scope';
import { thToast } from '../../lib/world/ui-kit';
import { readUnifiedWorldTime } from '../../lib/world/world-clock';
import { renderWorldWalletView, renderWorldClockView } from './world-wallet-clock-ui';
import { ensureCijianV2Defaults } from '../../lib/world/cijian-v2-seed';

setWorldAppOpenHandler(id => {
  worldRuntime.openApp(id, getTavernChatId() || 'unknown-chat');
});

const WORLD_MODAL_MAXW = 'min(1120px,96vw)';
const WORLD_RID = 'th-world-screen';
let worldViewInstance = 0;
let worldRequestEpoch = 0;
export function nextWorldViewInstance(): string { return `world-view-${++worldViewInstance}`; }
export function beginWorldRequest(): number { return ++worldRequestEpoch; }
export function getWorldRequestEpoch(): number { return worldRequestEpoch; }
export function disposeWorldRuntime(): void {
  worldRuntime.closeWorld();
  worldRequestEpoch++;
}

try { worldRuntime.host.listen(window, 'pagehide', () => worldRuntime.dispose()); } catch (e) { void e; }

// 模块加载即挂注入总线（生成前装配楼层注入），不依赖打开桌面，保证任意 app 注入都生效。
try { startInjectionBus(); } catch (e) { void e; }

// ==================== 真·后台自动推进 ====================
// 模块加载即监听酒馆「正文生成结束」事件，节流后在后台推进（够格的订阅组/世界背景线/世界态）。
// 铁律：① 只在 GENERATION_ENDED 之后触发（此刻生成锁已释放，不撞正文生成）；② 全局节流闸 _bgBusy
//   + 两次触发最小间隔，避免连撞；③ 演化与世界态串行（先演化、再世界态），各自内部已有「一次只推一个」的智能节拍；
//   ④ 任何异常静默吞掉，绝不影响正文。降级：无 eventOn 接口时不挂（仍保留开 app 补算的老路径）。
let _bgAutoBound = false;
let _bgBusy = false;
let _bgLastRun = 0;
let _bgLastChatId = '';
let _bgLastFloor = 0;
function bgFloorCount(): number {
  try { return Math.max(0, getTavernFloorCount()); } catch (e) { void e; return 0; }
}
function startBackgroundAutoAdvance(): void {
  if (_bgAutoBound) return;
  try {
    const w = window as any;
    const evOn = (typeof w.eventOn === 'function' ? w.eventOn : null) || ((getRoot() as any)?.eventOn);
    const events = w.tavern_events || (getRoot() as any)?.tavern_events || null;
    if (typeof evOn !== 'function') return; // 环境不支持则降级（保留开 app 补算）
    const evtName = events?.GENERATION_ENDED || 'generation_ended';
    const off = evOn(evtName, () => {
      // 生成刚结束，延后一拍再跑（让酒馆把新楼落库、释放锁）。
      worldRuntime.host.timeout(() => { void runBackgroundTick(); }, 1800);
    });
    worldRuntime.host.external(off);
    _bgAutoBound = true;
  } catch (e) { void e; }
}
async function runBackgroundTick(): Promise<void> {
  if (_bgBusy) return;
  const statusData = (() => { try { return (getRoot() as any)?.__thStatusBarData?.getCurrentData?.(); } catch { return null; } })();
  if (!statusData || typeof statusData !== 'object' || !Object.keys(statusData).length) return;
  const now = Date.now();
  if (now - _bgLastRun < 8000) return; // 最小间隔 8s，防连触
  // 防 Swipe 同楼重复触发门控：同一聊天若楼层总数未增长（如反复重生成/翻页当前楼），绝不重复烧后台额度
  const curChat = getTavernChatId() || '';
  const curFloor = bgFloorCount();
  if (curChat !== _bgLastChatId) { _bgLastChatId = curChat; _bgLastFloor = 0; }
  if (curFloor > 0 && curFloor <= _bgLastFloor) return;
  _bgBusy = true;
  setWorldCapsuleBusy('后台世界推演中…');
  try {
    let didWork = false;
    const bgMode = getPulseConfig().bgAutoMode || 'pulse';
    if (bgMode === 'pulse') {
      // 省额度聚合模式（默认）：仅走跨应用统一脉搏，不与订阅组/世界态叠加烧 API。
      try { didWork = (await maybeAutoPulse(curFloor)) || didWork; } catch (e) { void e; }
    } else {
      // 精细分模块模式：先演化（订阅组/世界背景线），再世界态，不叠加统一脉搏。
      try { didWork = (await maybeAutoEvolve()) || didWork; } catch (e) { void e; }
      try { didWork = (await maybeAutoWorldAdvance(bgFloorCount)) || didWork; } catch (e) { void e; }
    }
    // 只有确实完成了至少一条后台链路才消耗节拍；失败允许后续事件重试。
    if (didWork) { _bgLastRun = Date.now(); _bgLastFloor = curFloor; }
  } finally { _bgBusy = false; setWorldCapsuleBusy(null); }
}
try { startBackgroundAutoAdvance(); } catch (e) { void e; }

// issue 2：各 app 底部 Home 条与顶栏「‹ 桌面」→ 回世界桌面（不关整个世界，可连续切 app）。
// 走 openModal2 的 reset(清栈) + revive(showDesktop)，与顶栏进桌面同一路径。
try { setPhoneHomeHandler(() => { try { showDesktop(); } catch (e) { void e; } }); } catch (e) { void e; }
try { setPhoneExitHandler(() => { try { closeWorldApp(); } catch (e) { void e; } }); } catch (e) { void e; }
try { setPhoneMapHandler(() => { try { openWorldMapModal(); } catch (e) { void e; } }); } catch (e) { void e; }
try {
  const HIDDEN_QUICK = new Set(['fanfan', 'xmly']);
  setPhoneQuickAppsProvider(() => {
    const activeId = worldRuntime.captureView()?.appId || '';
    return getWorldApps()
      .filter(a => !HIDDEN_QUICK.has(a.id))
      .map(a => {
        let unread: number;
        try { unread = a.unread ? (a.unread() || 0) : 0; } catch { unread = 0; }
        return { id: a.id, name: a.name, icon: a.icon, accent: a.accent, unread, active: activeId === a.id };
      });
  });
  setPhoneQuickOpenHandler(id => {
    const app = getWorldApps().find(a => a.id === id);
    if (app) { try { app.open(); } catch (err) { console.error('[world-app] quick open', id, err); thToast('打开失败', 'error'); } }
  });
} catch (e) { void e; }

// 统一世界时钟数据源：优先与酒馆 MVU「世界信息」对齐，缺省回退至结构化世界时钟。
function getWorldInfo(): { date: string; time: string; phaseLabel: string; weather: string; location: string } {
  const u = readUnifiedWorldTime();
  return {
    date: u.date,
    time: u.time,
    phaseLabel: u.phaseLabel,
    weather: u.weather,
    location: u.location,
  };
}

// PLACEHOLDER_RENDER

// ==================== 桌面视图 ====================
// 樱瓷平板活态桌面：左活态世界小组件（时空晴雨 + 钱包/舆图 + 0-Token 世界脉搏/暗账倒计时/未读）
// + 右侧 3 组糖釉 Bento 应用宫格（右下留白呼吸感让素晴插画自然呈现）+ 底部轻悬浮毛玻璃 Dock。
function renderDesktopHtml(): string {
  const info = getWorldInfo();
  // 饭饭已真融合进美团「探店点评」，微博与最右精华已融入「世界论坛」，喜马拉雅已并入糖心「听书·哄睡」；桌面收敛为 15 个零重叠核心应用。
  // 饭饭已原生内嵌于美团「探店点评」，喜马拉雅已原生内嵌于糖心「听书·哄睡」
  const HIDDEN_DESKTOP_APPS = new Set(['fanfan', 'xmly']);
  const apps = getWorldApps().filter(a => !HIDDEN_DESKTOP_APPS.has(a.id));

  // 语义分组定义（保持 5 组 15 应用契约），展示层合并为 3 张糖釉 Bento 卡片（4 + 4 / 7）
  const DESK_GROUPS: { id: string; title: string; ids: string[]; bento: 'core' | 'social' | 'life' }[] = [
    { id: 'core',   title: '核心仿真', ids: ['evolution', 'memory'], bento: 'core' },
    { id: 'comm',   title: '私密通讯', ids: ['wechat', 'call'], bento: 'core' },
    { id: 'social', title: '公共舆论', ids: ['forum', 'red', 'bili'], bento: 'social' },
    { id: 'media',  title: '影音直播', ids: ['tangxin'], bento: 'social' },
    { id: 'life',   title: '生活与创作', ids: ['meituan', 'taobao', 'browser', 'theater', 'cal', 'diary', 'wkb'], bento: 'life' },
  ];
  const BENTO_CARDS: { id: 'core' | 'social' | 'life'; title: string; subtitle: string }[] = [
    { id: 'core',   title: '核心仿真 · 私密通讯', subtitle: '世界演化 / 记忆 / 微信 / 通话' },
    { id: 'social', title: '公共舆论 · 影音直播', subtitle: '论坛 / 小红书 / B站 / 糖心' },
    { id: 'life',   title: '生活与创作 · 平行视界', subtitle: '美团 / 淘宝 / 浏览器 / 小剧场 / 日历 / 日记 / 世界书' },
  ];
  const byId = new Map(apps.map(a => [a.id, a]));
  const placed = new Set<string>(['settings']);
  const renderIcon = (a: (typeof apps)[number]) => {
    let u: number;
    try { u = a.unread ? (a.unread() || 0) : 0; } catch { u = 0; }
    const badge = u > 0 ? `<span class="th-world-app-unread" aria-label="${u}条未读">${u > 99 ? '99+' : u}</span>` : '';
    return `<button class="th-world-app-icon" data-world-open="${esc(a.id)}" type="button" title="${esc(a.name)}">
      <span class="th-world-app-badge" style="${a.accent ? `background:${esc(a.accent)}` : ''}">${iconHtml(a.icon)}${badge}</span>
      <span class="th-world-app-name">${esc(a.name)}</span>
    </button>`;
  };
  const groupCards = BENTO_CARDS.map(card => {
    const ids = DESK_GROUPS.filter(g => g.bento === card.id).flatMap(g => g.ids);
    const list = ids.map(id => byId.get(id)).filter((a): a is NonNullable<typeof a> => !!a);
    list.forEach(a => placed.add(a.id));
    if (!list.length) return '';
    return `<section class="th-world-group th-world-group-${card.id}">
      <div class="th-world-group-head">
        <span>${esc(card.title)}</span>
        <span class="th-world-group-cnt">${list.length}</span>
      </div>
      <div class="th-world-group-grid">${list.map(renderIcon).join('')}</div>
    </section>`;
  }).filter(Boolean);
  const extras = apps.filter(a => !placed.has(a.id));
  if (extras.length) {
    groupCards.push(`<section class="th-world-group"><div class="th-world-group-head"><span>更多应用</span><span class="th-world-group-cnt">${extras.length}</span></div><div class="th-world-group-grid">${extras.map(renderIcon).join('')}</div></section>`);
  }

  const leftCol = renderDesktopLeftColumn(info, apps);
  const grid = groupCards.length
    ? `<div class="th-wd-apps-col"><div class="th-world-sections">${groupCards.join('')}</div></div>`
    : `<div class="th-world-empty">
        <i class="fa-solid fa-mobile-screen"></i>
        <div>暂无可用 APP</div>
        <div class="th-world-empty-sub">敬请期待更多 APP</div>
      </div>`;
  const dock = renderDesktopDock(apps);
  return `<div class="th-world-desktop th-wd-v3" data-world-root>
    <div class="th-wd-stage">
      ${leftCol}
      ${grid}
    </div>
    ${dock}
  </div>`;
}

function showDesktop(): void {
  const chatId = getTavernChatId() || 'unknown-chat';
  worldRuntime.openApp('desktop', chatId);
  openModal2('世界', phoneShellHtml({ rid: WORLD_RID, appClass: 'th-world-host' }), {
    maxWidth: WORLD_MODAL_MAXW,
    reset: true,        // 桌面是基线视图，清栈
    revive: showDesktop,
    phone: true,
  });
  startPhoneClock();
  const screen = qs('#' + WORLD_RID);
  if (screen) screen.innerHTML = renderDesktopHtml();
  bindDesktopEvents();
}

function showWorldWalletView(): void {
  const screen = qs('#' + WORLD_RID);
  if (screen) renderWorldWalletView(screen, showDesktop);
}

function showWorldClockView(): void {
  const screen = qs('#' + WORLD_RID);
  if (screen) renderWorldClockView(screen, showDesktop);
}

function bindDesktopEvents(): void {
  const root = qs('[data-world-root]');
  if (!root) return;
  root.addEventListener('click', (e: Event) => {
    const openBtn = (e.target as HTMLElement).closest('[data-world-open]') as HTMLElement | null;
    if (openBtn) {
      const id = openBtn.getAttribute('data-world-open') || '';
      const apps = getWorldApps();
      const app = apps.find(a => a.id === id);
      if (app) { try { app.open(); } catch (err) { console.error('[world-app] open', id, err); thToast('打开失败', 'error'); } }
      return;
    }
    if ((e.target as HTMLElement).closest('[data-world-open-wallet]')) { showWorldWalletView(); return; }
    if ((e.target as HTMLElement).closest('[data-world-open-clock]')) { showWorldClockView(); return; }
    if ((e.target as HTMLElement).closest('[data-world-open-map]')) {
      try { openWorldMapModal(); } catch (err) { console.error('[world-app] open map', err); thToast('舆图打开失败', 'error'); }
      return;
    }
    if ((e.target as HTMLElement).closest('[data-world-open-tap]')) {
      try { (window as any).__th_open_tap__?.(); } catch (err) { console.error('[world-app] open tap', err); }
      return;
    }
  });
}

// PLACEHOLDER_SETTINGS


// ==================== 公开入口 ====================
export function openWorldApp(): void {
  worldRuntime.mountWorld();
  try { ensureCijianV2Defaults(); } catch (e) { void e; }
  startBackgroundAutoAdvance();
  startInjectionBus();   // 确保注入总线已挂载（生成前装配楼层注入）
  showDesktop();
}
// 关闭整个世界 modal（供 APP 内「退出」用）
export function closeWorldApp(): void {
  stopPhoneClock();
  resetPhoneDrag();   // 世界完全关闭 → 拖拽偏移归零，下次全新打开回居中
  closeModal2();
  worldRuntime.closeWorld();
  worldRequestEpoch++;
}

// 各 app 未读聚合（供顶栏「世界」按钮红点用）。任一 app 抛错按 0 计。
export function getWorldUnreadTotal(): number {
  let n = 0;
  for (const a of getWorldApps()) { try { n += a.unread ? (a.unread() || 0) : 0; } catch (e) { void e; } }
  return n;
}

export function refreshWorldUnread(): void { /* no-op：兼容仍在调用的 refreshWorldUnread */ }

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_app__ = { openWorldApp, closeWorldApp, getWorldUnreadTotal, refreshWorldUnread };
} catch (e) { void e; }

// 桥持有本模块闭包，拆卸时必须撤，否则宿主页留住整个 iframe 模块图
export function disposeWorldAppBridge(): void {
  disposeWorldRuntime();
  try {
    const w = (typeof window !== 'undefined' ? window : globalThis) as any;
    delete w.__th_world_app__;
  } catch (e) { void e; }
}

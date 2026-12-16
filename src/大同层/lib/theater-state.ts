/**
 * 大同层实时剧场状态桥
 *
 * 读取 MVU 实时快照、本地图库权限状态、最新发言活跃角色（自动焦点切人）、
 * 待审变量数量、区域自动切换提醒与 NSFW 状态；并提供零拷贝触发既有 V1 面板的能力。
 */

import {
  buildFullWorldSnapshot,
  collectStatDataChange,
  configureReview,
  dismissRegionSwitchNotice,
  emptySnapshot,
  getActiveRegionSwitchNotice,
  getLocalGalleryState,
  getLocalPrimaryAvatarUrl,
  getMvu,
  getPendingCount,
  getRoot,
  getTavernChatId,
  initLocalGallery,
  inspectNsfwStatus,
  regrantPickedDirectoryPermission,
  resolveLocalFullImageUrl,
  safeGetVariables,
  safeUpdateVariablesWith,
  subscribeReview,
  syncCalendarWorldbookForDate,
  syncLocationWorldbookForPlace,
  toggleNsfwMode,
  undoLastRegionAutoSwitch,
  type LocalGalleryState,
  type NsfwStatusSnapshot,
  type RegionAutoSwitchNotice,
  type SnapActor,
  type WorldSnapshot,
} from './v1-bridge';

const ROLE_AVATAR_THUMB_BASE =
  'https://testingcf.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@main/src/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/%E8%A7%92%E8%89%B2%E5%9B%BE%E7%BC%A9%E7%95%A5/';
const ROLE_AVATAR_BASE =
  'https://testingcf.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@main/src/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/%E8%A7%92%E8%89%B2%E5%9B%BE/';
const ROLE_AVATAR_NAMES = new Set([
  '伊蕾娜', '叶惊霜', '唐紫苏', '婉音', '师瑄瑄', '幻琉璃', '幽兰', '明月歌', '星露', '晏舒秋',
  '曹艾青', '月曦', '柳书意', '梦清月', '沐清雨', '泠幽', '清惜', '玉含霜', '白舞', '秦筝',
  '竹清清', '红雨叶', '绯樱', '羽柔子', '苏墨墨', '虞初见', '醉扶摇', '钟瑾', '陆雪琪', '雪千璃',
  '顾漫漫', '顾雪酥', '颜雪薇',
]);
const AVATAR_PALETTE = ['#ef6a80', '#a874f0', '#5a9ef0', '#3fae86', '#e08a3c', '#d95384'];

import { pushDtcNotice } from './notice-bus';
import { readCustomAvatarMap } from './mvu-editor';

export type V1PanelAction =
  | 'main'
  | 'world'
  | 'map'
  | 'wb'
  | 'review'
  | 'gallery'
  | 'appearance'
  | 'calendar'
  | 'assets'
  | 'events'
  | 'dlcs'
  | 'stash'
  | 'summarize'
  | 'activation'
  | 'init'
  | 'api'
  | 'prompts'
  | 'wb-inspector';

export function worldField(snapshot: WorldSnapshot, label: string): string {
  return snapshot.world.find(w => w.label === label)?.value || '';
}

export function actorKey(name: string, isUser: boolean): string {
  return isUser ? '__user__' : `npc:${name}`;
}

export function listAllActors(snapshot: WorldSnapshot): Array<{ key: string; isUser: boolean; actor: SnapActor }> {
  return [
    { key: '__user__', isUser: true, actor: snapshot.user },
    ...snapshot.present.map(a => ({ key: actorKey(a.name, false), isUser: false, actor: a })),
    ...snapshot.absent.map(a => ({ key: actorKey(a.name, false), isUser: false, actor: a })),
  ];
}

function readLatestStatData(): Record<string, any> | null {
  try {
    const root = getRoot() as any;
    const bridgeData = root?.__thStatusBarData?.getCurrentData?.();
    if (bridgeData && typeof bridgeData === 'object') return bridgeData;
  } catch {
    /* ignore */
  }
  try {
    const vars = safeGetVariables({ type: 'message', message_id: 'latest' });
    const s = (vars as any)?.stat_data;
    if (s && typeof s === 'object' && !Array.isArray(s)) return s;
  } catch {
    /* ignore */
  }
  try {
    const vars = safeGetVariables({ type: 'chat' });
    const s = (vars as any)?.stat_data;
    if (s && typeof s === 'object' && !Array.isArray(s)) return s;
  } catch {
    /* ignore */
  }
  try {
    const mvu = getMvu();
    const s = mvu?.getMvuData?.({ type: 'message', message_id: 'latest' })?.stat_data;
    if (s && typeof s === 'object') return s;
  } catch {
    /* ignore */
  }
  return null;
}

function resolveUserEntry(stat: Record<string, any>): { uname: string; user: Record<string, any> } {
  try {
    const root = getRoot() as any;
    const bridge = root?.__thStatusBarData;
    if (bridge?.getUser && bridge?.getUN) {
      return { uname: String(bridge.getUN(stat) || '主角'), user: bridge.getUser(stat) || {} };
    }
  } catch {
    /* ignore */
  }
  const reserved = new Set(['世界信息', 'NPC', '地点总览', '事件簿', '任务', '剧情', '$meta']);
  for (const [k, v] of Object.entries(stat)) {
    if (k.startsWith('$') || k.startsWith('_') || reserved.has(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return { uname: k, user: v as Record<string, any> };
    }
  }
  return { uname: '主角', user: {} };
}

function readAvatarMap(statData: Record<string, any> | null): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const root = getRoot() as any;
    const bridgeAvs = root?.__thStatusBarData?.getAvatarImages?.();
    if (bridgeAvs && typeof bridgeAvs === 'object') Object.assign(out, bridgeAvs);
  } catch {
    /* ignore */
  }
  // 聊天级自定义上传头像（_th_avatar_images，与 V1 互通，优先覆盖默认图）
  Object.assign(out, readCustomAvatarMap());
  if (!out['user']) {
    const lu = getLocalPrimaryAvatarUrl('user');
    if (lu) out['user'] = lu;
  }
  const npcObj = statData?.['NPC'];
  const names = npcObj && typeof npcObj === 'object' ? Object.keys(npcObj) : [];
  for (const n of names) {
    if (!n || n.startsWith('$') || n.startsWith('_')) continue;
    const k = 'npc:' + n;
    if (!out[k]) {
      const lu = getLocalPrimaryAvatarUrl(k);
      if (lu) out[k] = lu;
      else if (ROLE_AVATAR_NAMES.has(n)) out[k] = ROLE_AVATAR_THUMB_BASE + encodeURIComponent(n) + '.jpg';
    }
  }
  return out;
}

export function resolveFullPortraitUrl(thumbUrl: string): Promise<string> {
  if (!thumbUrl) return Promise.resolve('');
  if (thumbUrl.startsWith(ROLE_AVATAR_THUMB_BASE)) {
    return Promise.resolve(thumbUrl.replace(ROLE_AVATAR_THUMB_BASE, ROLE_AVATAR_BASE).replace(/\.jpg$/, '.png'));
  }
  return resolveLocalFullImageUrl(thumbUrl).then(full => full || thumbUrl).catch(() => thumbUrl);
}

/** 读取最新一条 AI 楼层文本，识别当前最活跃在场角色（用于左栏立绘自动聚焦）。 */
function detectActiveActorKey(snapshot: WorldSnapshot): string {
  const present = snapshot.present;
  if (!present.length) return '__user__';
  try {
    const root = getRoot() as any;
    const getMsgs = (window as any).getChatMessages || root?.getChatMessages || root?.TavernHelper?.getChatMessages;
    if (typeof getMsgs === 'function') {
      const list = getMsgs(-1, { role: 'assistant', hide_state: 'unhidden', include_swipes: false });
      const latest = Array.isArray(list) && list.length ? String(list[list.length - 1]?.message || '') : '';
      if (latest) {
        let bestKey = '';
        let bestScore = 0;
        for (const npc of present) {
          const name = npc.name.trim();
          if (!name) continue;
          const matches = latest.split(name).length - 1;
          const lastIdx = latest.lastIndexOf(name);
          const score = matches * 1000 + (lastIdx >= 0 ? Math.round((lastIdx / Math.max(1, latest.length)) * 400) : 0);
          if (matches > 0 && score > bestScore) {
            bestScore = score;
            bestKey = actorKey(name, false);
          }
        }
        if (bestKey) return bestKey;
      }
    }
  } catch {
    /* ignore */
  }
  return actorKey(present[0].name, false);
}

export function readTheaterSnapshot(): {
  snapshot: WorldSnapshot;
  autoFocusActorKey: string;
  localGallery: LocalGalleryState;
} {
  const stat = readLatestStatData();
  if (!stat) {
    const empty = emptySnapshot();
    return { snapshot: empty, autoFocusActorKey: '__user__', localGallery: getLocalGalleryState() };
  }
  const imgs = readAvatarMap(stat);
  const { uname, user } = resolveUserEntry(stat);
  const npcObj = stat['NPC'] && typeof stat['NPC'] === 'object' ? stat['NPC'] : {};
  const npcs = Object.entries(npcObj)
    .filter(([k, v]) => !k.startsWith('$') && !k.startsWith('_') && v && typeof v === 'object')
    .map(([name, info]) => ({ name, info: info as Record<string, any> }));

  const snapshot = buildFullWorldSnapshot({
    data: stat,
    imgs,
    user,
    uname,
    npcs,
    getAvatarColor: (_name, idx) => AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
    getNPCGallery: () => [],
  });
  return {
    snapshot,
    autoFocusActorKey: detectActiveActorKey(snapshot),
    localGallery: getLocalGalleryState(),
  };
}

export async function refreshNsfwState(): Promise<NsfwStatusSnapshot | null> {
  try {
    return await inspectNsfwStatus();
  } catch {
    return null;
  }
}

export async function toggleNsfwQuick(): Promise<NsfwStatusSnapshot | null> {
  try {
    return await toggleNsfwMode();
  } catch {
    return null;
  }
}

export async function regrantLocalPortraitPermission(snapshot: WorldSnapshot): Promise<boolean> {
  const names = [...snapshot.present, ...snapshot.absent].map(n => n.name).filter(Boolean);
  return regrantPickedDirectoryPermission(names);
}

export function getReviewPendingCount(): number {
  try {
    return getPendingCount();
  } catch {
    return 0;
  }
}

export function getRegionNotice(): RegionAutoSwitchNotice | null {
  try {
    return getActiveRegionSwitchNotice();
  } catch {
    return null;
  }
}

export async function undoRegionNotice(): Promise<boolean> {
  return undoLastRegionAutoSwitch();
}

export function dismissRegionNotice(): void {
  dismissRegionSwitchNotice();
}

function isLegacyV1Active(): boolean {
  try {
    const root = getRoot() as any;
    const doc: Document = root?.document || document;
    return !!doc.querySelector('.th-status-wrapper');
  } catch {
    return false;
  }
}

function writeLatestStatData(nextStatData: Record<string, any>): boolean {
  try {
    safeUpdateVariablesWith(
      v => {
        (v as any).stat_data = nextStatData;
        return v;
      },
      { type: 'message', message_id: 'latest' },
    );
    return true;
  } catch {
    /* fallback to MVU */
  }
  try {
    const mvu = getMvu();
    if (mvu?.getMvuData && mvu?.replaceMvuData) {
      const option = { type: 'message' as const, message_id: 'latest' as const };
      const cur = mvu.getMvuData(option);
      cur.stat_data = nextStatData;
      void mvu.replaceMvuData(cur, option);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

let standaloneEnginesReady = false;
let lastSyncedDate = '';
let lastSyncedPlaceKey = '';
let worldTabletDisposer: (() => void) | null = null;

/** 独立模式引擎初始化：即便旧版悬浮球 V1 已关闭，也由大同层自主驱动变量审核采集、本地图库与世界书时空联动。 */
export function initStandaloneEngines(snapshot: WorldSnapshot, onWriteback: () => void): void {
  if (standaloneEnginesReady) return;
  standaloneEnginesReady = true;

  const npcNames = [...snapshot.present, ...snapshot.absent].map(a => a.name).filter(Boolean);
  if (!isLegacyV1Active()) {
    try {
      configureReview({
        getMvu,
        getCurrentMessageId: () => {
          try {
            const root = getRoot() as any;
            const fn = (window as any).getLastMessageId || root?.getLastMessageId || root?.TavernHelper?.getLastMessageId;
            return typeof fn === 'function' ? Number(fn()) : -1;
          } catch {
            return -1;
          }
        },
        getChatId: getTavernChatId,
        readStatData: readLatestStatData,
        writeStatData: writeLatestStatData,
        onWriteback,
      });
    } catch {
      /* ignore */
    }
    try {
      void initLocalGallery(npcNames);
    } catch {
      /* ignore */
    }
  }
}

/** MVU 刷新时，在独立模式下同步采集变量变化、按日期开关节日、按地点同步区域世界书。 */
export function syncStandaloneEnginesOnUpdate(snapshot: WorldSnapshot): void {
  if (isLegacyV1Active()) return;
  try {
    const latest = readLatestStatData();
    if (latest) {
      collectStatDataChange(latest, { snapshot: true, label: 'dtc-update' });
    }
  } catch {
    /* ignore */
  }
  const dateStr = worldField(snapshot, '日期');
  if (dateStr && dateStr !== lastSyncedDate) {
    lastSyncedDate = dateStr;
    try {
      void syncCalendarWorldbookForDate(dateStr);
    } catch {
      /* ignore */
    }
  }
  const region = worldField(snapshot, '当前所处区域名称') || worldField(snapshot, '区域');
  const place = worldField(snapshot, '具体位置') || worldField(snapshot, '地点');
  const placeKey = `${region}|${place}`;
  if ((region || place) && placeKey !== lastSyncedPlaceKey) {
    lastSyncedPlaceKey = placeKey;
    try {
      void syncLocationWorldbookForPlace(region, place);
    } catch {
      /* ignore */
    }
  }
}

/** 按需懒加载并拉起 V1 全功能套件（世界平板 / 资产库 / 储物间 / AI 总结 / 激活监控 / 初始化 / 副 API / 提示词中心）。 */
export async function openV1SuiteModule(
  mod: import('./world-tablet-bootstrap').StandaloneV1SuiteModule,
  onRefresh?: () => void,
): Promise<void> {
  const labels: Record<string, string> = {
    world: '此间世界平板（20 应用）',
    locations: '世界资产库 · 地点管理',
    events: '世界资产库 · 事件簿管理',
    dlcs: '世界资产库 · DLC 扩展管理',
    stash: '跨存档储物间',
    summarize: 'AI 剧情总结中心',
    activation: '世界书实时激活监控',
    init: '初始化体检与可视化编辑',
    api: '独立副 API 设置',
    prompts: '提示词模板中心',
    'wb-inspector': '世界书深度检视器',
  };
  try {
    pushDtcNotice({ kind: 'info', message: `正在打开：${labels[mod] || mod}…` });
    const modPkg = await import(/* webpackChunkName: "world-tablet-engine" */ './world-tablet-bootstrap');
    worldTabletDisposer = modPkg.disposeStandaloneWorldTablet;
    modPkg.openStandaloneV1Module(mod, onRefresh);
  } catch (err) {
    console.error('[大同层] 独立套件模块启动失败：', mod, err);
    pushDtcNotice({ kind: 'warn', message: `模块加载失败：${err instanceof Error ? err.message : String(err)}` });
  }
}

/** 按需懒加载并拉起 20 应用「世界平板」（旧版 V1 开启时直接复用，关闭时 100% 独立拉起）。 */
export async function openWorldTabletStandalone(onRefresh?: () => void): Promise<void> {
  const root = getRoot() as any;
  if (isLegacyV1Active() && typeof root?.__th_world_app__?.openWorldApp === 'function') {
    root.__th_world_app__.openWorldApp();
    return;
  }
  await openV1SuiteModule('world', onRefresh);
}

export function disposeStandaloneWorldTabletIfLoaded(): void {
  try {
    worldTabletDisposer?.();
  } catch {
    /* ignore */
  }
  worldTabletDisposer = null;
  standaloneEnginesReady = false;
  lastSyncedDate = '';
  lastSyncedPlaceKey = '';
}

/** 兜底触发既有 V1 面板（所有核心面板均已由大同层原生独立接管，此处仅保留向下兼容钩子）。 */
export function triggerV1Panel(action: V1PanelAction): boolean {
  const root = getRoot() as any;
  const doc: Document = root?.document || document;

  if (action === 'world') {
    void openWorldTabletStandalone();
    return true;
  }

  const selectorMap: Partial<Record<V1PanelAction, string[]>> = {
    main: ['.th-iqd-btn.th-iqd-primary', '.th-fab-ball'],
    world: ['.th-btn-world', '.th-iqd-btn[title*="世界"]'],
    map: ['.th-btn-locations', '.th-iqd-btn[title*="地图"]'],
    wb: ['.th-btn-wb-console', '.th-iqd-btn[title*="世界书"]'],
    review: ['.th-btn-review', '.th-iqd-btn[title*="审核"]'],
    gallery: ['.th-btn-local-gallery', '.th-iqd-btn[title*="图库"]'],
    appearance: ['.th-btn-appearance'],
    calendar: ['.th-btn-calendar-sync'],
    assets: ['.th-btn-assets'],
  };

  for (const sel of selectorMap[action] || []) {
    const el = doc.querySelector<HTMLElement>(sel);
    if (el) {
      el.click();
      return true;
    }
  }
  return false;
}

/** 订阅聊天、MVU、审核与图库刷新事件（自动携带 chatId 防串台）。 */
export function subscribeTheaterUpdates(onUpdate: () => void): () => void {
  const disposers: Array<() => void> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastChat = getTavernChatId();

  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      lastChat = getTavernChatId();
      onUpdate();
    }, 90);
  };

  try {
    disposers.push(subscribeReview(trigger));
  } catch {
    /* ignore */
  }

  const root = getRoot() as any;
  const onFn = (window as any).eventOn || root?.eventOn;
  const offFn =
    (window as any).eventRemoveListener ||
    root?.eventRemoveListener ||
    (window as any).eventOff ||
    root?.eventOff;
  const ev = (window as any).tavern_events || root?.tavern_events || {};
  const mvu = getMvu();

  const bind = (name: string | undefined) => {
    if (!name || typeof onFn !== 'function') return;
    try {
      const sub = onFn(name, trigger);
      disposers.push(() => {
        try {
          if (sub && typeof sub.stop === 'function') sub.stop();
          else if (typeof offFn === 'function') offFn(name, trigger);
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore */
    }
  };

  bind(ev.MESSAGE_RECEIVED || 'message_received');
  bind(ev.MESSAGE_UPDATED || 'message_updated');
  bind(ev.MESSAGE_SWIPED || 'message_swiped');
  bind(ev.MESSAGE_EDITED || 'message_edited');
  bind(ev.MESSAGE_DELETED || 'message_deleted');
  bind(ev.CHAT_CHANGED || 'chat_id_changed');
  bind(mvu?.events?.VARIABLE_UPDATE_ENDED);

  const onGalleryUpd = () => trigger();
  window.addEventListener('th-local-gallery-updated', onGalleryUpd);
  root?.addEventListener?.('th-local-gallery-updated', onGalleryUpd);
  disposers.push(() => {
    window.removeEventListener('th-local-gallery-updated', onGalleryUpd);
    try {
      root?.removeEventListener?.('th-local-gallery-updated', onGalleryUpd);
    } catch {
      /* ignore */
    }
  });

  const poll = setInterval(() => {
    const cur = getTavernChatId();
    if (cur !== lastChat) {
      lastChat = cur;
      trigger();
    }
  }, 3000);
  disposers.push(() => clearInterval(poll));

  return () => {
    if (timer) clearTimeout(timer);
    for (const off of disposers) {
      try {
        off();
      } catch {
        /* ignore */
      }
    }
  };
}

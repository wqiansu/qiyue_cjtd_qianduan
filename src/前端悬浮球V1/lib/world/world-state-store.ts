import { readWorldJson, readWorldRaw, writeWorldJson, hasPendingWorldWrite, WORLD_LS_KEYS, readChatFloorMark, writeChatFloorMark } from './world-store';

// ---- 枚举（兼容轻松日常、正剧博弈与危机暗涌）----
export const THREAD_STAGES = ['苗头', '发酵', '僵持', '高潮', '收尾'] as const;
export type ThreadStage = (typeof THREAD_STAGES)[number];

export const PALACES = ['谪仙宫', '听风宫', '邀月宫', '飞雪宫', '葬花宫', '凝霜宫'] as const;
export type PalaceName = string;

export const RIVALRY_STAGES = ['暗自较劲', '明面过招', '僵持博弈', '结盟瓜分', '暂告段落', '决裂'] as const;
export type RivalryStage = (typeof RIVALRY_STAGES)[number];

export const VIBE_MOODS = ['热闹', '慵懒', '甜腻', '鸡飞狗跳', '备战中', '微醺', '紧绷', '暗涌', '萧索', '肃杀'] as const;
export type VibeMood = (typeof VIBE_MOODS)[number];

export const BUZZ_KINDS = ['官宣', '小道消息', '匿名爆料', '吃瓜围观'] as const;
export type BuzzKind = (typeof BUZZ_KINDS)[number];

export type WorldVisibility = 'hidden' | 'trace' | 'known' | 'direct';

// ---- 各实体 ----
export type WThread = {        // 后台线索
  name: string;
  stage: ThreadStage;
  heat: 1 | 2 | 3;
  desc: string;
  stall?: boolean;
  stallReason?: string;
  agency?: 'player' | 'world';
  visibility?: WorldVisibility;
  publicTrace?: string;
};
export type WPalace = {        // 主要势力/机构动态
  name: PalaceName;
  busy: string;
  mood: string;
  toward: string;
};
export type WBuzz = {          // 坊间传闻/八卦（支持真相与流言失真分离）
  topic: string;
  kind: BuzzKind;
  spread: 1 | 2 | 3 | 4;      // 1=小圈子 2=局部 3=半域 4=全域
  content: string;
  source: string;
  truth?: string;             // 实际发生的事（内部参考，未揭晓前不外传）
  told?: string;              // 坊间流传的说法
  drift?: string;             // 传偏了什么（夸张/误解/嫁祸）
  quiet?: number;
};
export type WCharm = {         // 万花镜人气
  beauty: string;             // 形体之美评价（五档：路人/小有名气/受瞩目/人气担当/顶流仙子）
  soul: string;               // 心灵之美评价
  rank: string;               // 当前打榜位次描述（如"本周榜 Top3""新晋黑马"）
  topic: string;              // 话题度（最近因什么上热搜）
  lastChange: string;         // 本轮变化简述
};
export type WSignal = { summary: string; scope: string };
export type WVibe = {          // 仙宫今日氛围
  mood: VibeMood;
  signals: WSignal[];         // 小事信号（外卖爆单/快递阵法堵了/新番更新/某宫在赶工）
};
export type WRivalry = {       // 争宠修罗场（绝不真敌对）
  who: string;                // 谁和谁（如"清惜 × 陆雪琪"）
  over: string;               // 在争 {{user}} 的什么份额（早餐投喂权/同桌位/周末约会…）
  stage: RivalryStage;
  desc: string;
};
export type WSeason = {        // 当季大事件（节庆/赛事/大典/危机窗口）
  name: string;
  scope: string;
  status: '筹备中' | '进行中' | '已落幕';
  desc: string;
  visibility?: WorldVisibility;
  publicTrace?: string;
};
export type WSecret = {        // 私房悄悄话（保留"无目击→不外传"机制）
  what: string;               // 悄悄发生的事（独处/私密互动/还没被发现的黑历史）
  witnesses: string;          // "无" / "仅XX"
  exposure: number;           // 0-100 被发现风险
};
export type WPlace = {         // 地点动态（绑定地点世界书条目后推演其日常）
  name: string;               // 地点名（对应世界书地点条目名）
  busy: string;               // 这地方最近在发生什么/谁常来
  mood: string;               // 此处的氛围
  wbKey?: string;             // 绑定的世界书条目 key（book::entry），推演时注入该地点设定
};

// ---- 人气榜单 / 企划 / 社团 / 时令 等维度 ----
export type RankTrend = '↑' | '↓' | '→' | 'NEW';
export type WRankEntry = {     // 万花镜人气榜单条目
  name: string;               // 上榜者（仙主/弟子名，取自花名册）
  rank: number;               // 名次（1=No.1）
  trend: RankTrend;           // 较上轮涨跌
  reason: string;             // 因何在此位（近期作品/综艺/热搜/黑料）
};
export type WRanking = {       // 本周万花镜打榜快照
  title: string;              // 榜单名（如「本周万花镜周榜」「总选举中期速报」）
  entries: WRankEntry[];      // 前若干名
  note: string;               // 打榜大环境一句话（拉票白热化/黑马杀出/官方限流…）
};
export type WVariety = {       // 企划 / 公共活动 / 赛事 / 节目动态
  name: string;
  kind: string;               // 自由短标签：综艺/打歌/赛事/拍卖会/讨伐企划/展演/直播…
  stage: string;              // 筹备中/进行中/高潮期/待播/播出中/已落幕/已收官…
  hook: string;
  host: string;
};
export type WClub = {          // 星见丘学园社团动态（电竞社/天文社/调酒社/躺平部/放送部…）
  name: string;               // 社团名
  lead: string;               // 社长/负责人（取自设定）
  doing: string;              // 最近在忙的活动/闹剧/招新
  mood: string;               // 社团此刻的气氛
};
export type WCalendar = {      // 时令节气（学期制 + 日式节日历，与 season 呼应、可喂日历 app）
  season: string;             // 当前季节/学期阶段（樱花季/初夏/期中周/暑假/文化祭季…）
  festival: string;           // 临近或进行中的节日/校园大事（夏日祭/学园祭/圣诞/情人节/修学旅行…）
  daysToNext: string;         // 距下一个大事的体感（如「文化祭还有约两周」，非精确日期）
  ambiance: string;           // 物候与街景氛围（樱花坡/蝉鸣/初雪/暖炉…绑定海边小镇景观）
};

// 氛围 3 维：每维 AI 现生成三个氛围词 + 一句具体描述（不从固定词库选）。normalize 兼容旧单值。
export type WAmbienceDim = { words: string[]; line: string };
export type WAmbience3 = {
  palace: WAmbienceDim;   // 仙宫内氛围
  academy: WAmbienceDim;  // 星见丘学院氛围
  public: WAmbienceDim;   // 对外舆论氛围
};
// 身份双轨：同一角色的「学院身份 + 宫殿归属」双标签（如 清惜=文艺委员+谪仙宫）。
export type WIdentity = { name: string; academy: string; palace: string };
// 六大宫殿实体（左栏·固定6）：职能 + 近况 + 氛围
export type WPalaceEntity = { name: PalaceName; duty: string; recent: string; mood: string; wbKey?: string };
// 突发事件（AI 加权·去骰子·带冷却）：从现有维度长出的应景突发
export type WIncident = { text: string; from: string; cooldown: number }; // cooldown=剩余冷却轮数

export type WorldState = {
  round: number;
  digest: string;             // 本轮后台叙事（150-200字，不提 {{user}}）
  threads: WThread[];
  palaces: WPalace[];
  buzz: WBuzz[];
  charm: WCharm;
  vibe: WVibe;
  rivalries: WRivalry[];
  season: WSeason[];
  secrets: WSecret[];
  places: WPlace[];
  ranking: WRanking | null;   // 万花镜打榜快照（主榜）
  variety: WVariety[];        // 偶像企划/综艺
  clubs: WClub[];             // 学园社团动态
  calendar: WCalendar | null; // 时令节气
  // 以下维度全部可选·向后兼容
  ambience3?: WAmbience3 | null;      // 氛围 3 维（仙宫内/学院/对外）
  subRankings?: WRanking[];           // 万花镜多子榜（10 子榜，每榜 entries）
  identities?: WIdentity[];           // 身份双轨花名册
  palaceEntities: WPalaceEntity[];    // 六大宫殿实体（左栏·固定6）
  incidents?: WIncident[];            // 突发事件
  lastResult: any;
  updatedAt: number;
};

// 各维度条数上限（控 token）
const CAP = { threads: 12, palaces: 6, buzz: 12, signals: 6, rivalries: 8, season: 4, secrets: 10, places: 16, rankEntries: 10, variety: 6, clubs: 8, subRankings: 10, identities: 40, palaceEntities: 6, incidents: 6 };
// 万花镜 10 子榜标准分类（前5常显，后5可切）
export const MIRROR_SUBRANK_TITLES = ['形体之美', '心灵之美', '人气总选举', '本周打歌', '综艺话题', 'CP人气', '小卡销量', '学园人气', '黑红塌房', '新秀黑马'];

export const DEFAULT_CHARM: WCharm = { beauty: '小有名气', soul: '小有名气', rank: '榜单中游', topic: '暂无热搜', lastChange: '无变化' };
export const DEFAULT_VIBE: WVibe = { mood: '热闹', signals: [] };

function blank(): WorldState {
  return { round: 0, digest: '', threads: [], palaces: [], buzz: [], charm: { ...DEFAULT_CHARM }, vibe: { ...DEFAULT_VIBE }, rivalries: [], season: [], secrets: [], places: [], ranking: null, variety: [], clubs: [], calendar: null, ambience3: null, subRankings: [], identities: [], palaceEntities: [], incidents: [], lastResult: null, updatedAt: 0 };
}

// ---- 配置 ----
export type WStateConfig = {
  aiPresetName: string;
  readFloors: number;       // 推演读取正文楼层
  injectOn: boolean;        // 是否把世界态注入正文
  tonePrompt: string;       // 语气/笔调预设
  globalWbKeys: string[];   // 绑定世界书条目（世界观锚点）
  autoInterval: number;     // 每 N 楼自动推演（0=关）
  lastFloor: number;
  hiddenDims?: string[];    // 隐藏的维度 id（仪表盘不显示、也不注入），如 ['clubs','buzz']
  spoilerFree?: boolean;    // 默认 true：防剧透模式（隐藏 hidden 暗线与黑箱，顶栏可一键切上帝视角）
};
export const DEFAULT_WSTATE_CONFIG: WStateConfig = { aiPresetName: '', readFloors: 4, injectOn: false, tonePrompt: '', globalWbKeys: [], autoInterval: 0, lastFloor: 0, hiddenDims: [], spoilerFree: true };
const WCFG_KEY = '_th_world_wstate_config_v1';
let _wcfg: WStateConfig | null = null;
let _wcfgRaw: string | null | undefined = null;
export function getWStateConfig(): WStateConfig {
  const raw = readWorldRaw(WCFG_KEY);
  let base: WStateConfig;
  if (raw === undefined && _wcfg) base = _wcfg;
  else if (_wcfg && !hasPendingWorldWrite(WCFG_KEY) && raw === _wcfgRaw) base = _wcfg;
  else {
    _wcfgRaw = raw;
    const parsed = readWorldJson<Partial<WStateConfig>>(WCFG_KEY, {});
    _wcfg = { ...DEFAULT_WSTATE_CONFIG, ...(parsed || {}) };
    if (!Array.isArray(_wcfg.globalWbKeys)) _wcfg.globalWbKeys = [];
    if (!Array.isArray(_wcfg.hiddenDims)) _wcfg.hiddenDims = [];
    base = _wcfg;
  }
  const floor = typeof readChatFloorMark === 'function' ? readChatFloorMark('wstate', base.lastFloor || 0) : (base.lastFloor || 0);
  return { ...base, lastFloor: floor };
}
export function saveWStateConfig(patch: Partial<WStateConfig>): WStateConfig {
  const next = { ...getWStateConfig(), ...patch };
  if ('lastFloor' in patch && typeof writeChatFloorMark === 'function') writeChatFloorMark('wstate', next.lastFloor || 0);
  _wcfg = next;
  _wcfgRaw = writeWorldJson(WCFG_KEY, next) ? readWorldRaw(WCFG_KEY) : undefined;
  return next;
}

/** 唯一共享全局世界书锚点真源：合并世界态 globalWbKeys 与旧演化 globalWbRefs，供演化/世界态/地点/脉搏共同读取 */
export function getSharedGlobalWbKeys(): string[] {
  const keys = new Set<string>(getWStateConfig().globalWbKeys || []);
  try {
    const evoCfg = readWorldJson<{ globalWbRefs?: { book?: string; name?: string }[] }>('_th_world_evo_config_v1', {});
    for (const r of evoCfg?.globalWbRefs || []) {
      if (r?.book && r?.name) keys.add(`${r.book}\u241f${r.name}`);
    }
  } catch { /* ignore */ }
  return [...keys];
}

// PLACEHOLDER_STATE_IO
// ---- 状态读写 + 规范化 ----
function clampEnum<T>(v: any, allowed: readonly T[], def: T): T {
  return (allowed as readonly any[]).includes(v) ? v : def;
}
function normVisibility(v: unknown): WorldVisibility | undefined {
  return (['hidden', 'trace', 'known', 'direct'].includes(String(v || '')) ? String(v) : undefined) as WorldVisibility | undefined;
}
function normThreadStage(v: unknown): ThreadStage {
  const s = String(v || '').trim();
  if (s === '圆满收尾' || s === '已落幕' || s === '落幕' || s === '完结') return '收尾';
  if (s === '受阻' || s === '胶着') return '僵持';
  return clampEnum(s, THREAD_STAGES, '苗头');
}
function normRivalryStage(v: unknown): RivalryStage {
  const s = String(v || '').trim();
  if (s === '一笑泯恩仇' || s === '休战') return '暂告段落';
  return clampEnum(s, RIVALRY_STAGES, '暗自较劲');
}
function normalize(s: any): WorldState {
  const b = blank();
  if (!s || typeof s !== 'object') return b;
  b.round = typeof s.round === 'number' ? s.round : 0;
  b.digest = typeof s.digest === 'string' ? s.digest : '';
  b.threads = (Array.isArray(s.threads) ? s.threads : []).slice(0, CAP.threads).map((t: any) => ({
    name: String(t?.name || ''), stage: normThreadStage(t?.stage),
    heat: clampEnum(t?.heat, [1, 2, 3] as const, 1), desc: String(t?.desc || ''), stall: !!t?.stall,
    stallReason: t?.stallReason ? String(t.stallReason).trim() : undefined,
    agency: t?.agency === 'player' || t?.agency === 'world' ? t.agency : undefined,
    visibility: normVisibility(t?.visibility),
    publicTrace: t?.publicTrace ? String(t.publicTrace).trim() : undefined,
  })).filter((t: WThread) => t.name);
  b.palaces = (Array.isArray(s.palaces) ? s.palaces : []).slice(0, CAP.palaces).map((p: any) => ({
    name: String(p?.name || '').trim(), busy: String(p?.busy || ''), mood: String(p?.mood || ''), toward: String(p?.toward || ''),
  })).filter((p: WPalace) => p.name);
  b.buzz = (Array.isArray(s.buzz) ? s.buzz : []).slice(0, CAP.buzz).map((w: any) => ({
    topic: String(w?.topic || ''), kind: clampEnum(w?.kind, BUZZ_KINDS, '小道消息'),
    spread: clampEnum(w?.spread, [1, 2, 3, 4] as const, 1),
    content: String(w?.content || w?.told || ''),
    source: String(w?.source || ''),
    truth: w?.truth ? String(w.truth).trim() : undefined,
    told: w?.told ? String(w.told).trim() : undefined,
    drift: w?.drift ? String(w.drift).trim() : undefined,
    quiet: typeof w?.quiet === 'number' ? w.quiet : 0,
  })).filter((w: WBuzz) => w.topic);
  const c = s.charm || {};
  b.charm = { beauty: String(c.beauty || DEFAULT_CHARM.beauty), soul: String(c.soul || DEFAULT_CHARM.soul), rank: String(c.rank || DEFAULT_CHARM.rank), topic: String(c.topic || DEFAULT_CHARM.topic), lastChange: String(c.lastChange || '无变化') };
  const v = s.vibe || {};
  b.vibe = { mood: clampEnum(v.mood, VIBE_MOODS, '热闹'), signals: (Array.isArray(v.signals) ? v.signals : []).slice(0, CAP.signals).map((x: any) => ({ summary: String(x?.summary || ''), scope: String(x?.scope || '') })).filter((x: WSignal) => x.summary) };
  b.rivalries = (Array.isArray(s.rivalries) ? s.rivalries : []).slice(0, CAP.rivalries).map((r: any) => ({
    who: String(r?.who || ''), over: String(r?.over || ''), stage: normRivalryStage(r?.stage), desc: String(r?.desc || ''),
  })).filter((r: WRivalry) => r.who);
  b.season = (Array.isArray(s.season) ? s.season : []).slice(0, CAP.season).map((x: any) => ({
    name: String(x?.name || ''), scope: String(x?.scope || '全局'), status: clampEnum(x?.status, ['筹备中', '进行中', '已落幕'] as const, '进行中'), desc: String(x?.desc || ''),
    visibility: normVisibility(x?.visibility),
    publicTrace: x?.publicTrace ? String(x.publicTrace).trim() : undefined,
  })).filter((x: WSeason) => x.name);
  b.secrets = (Array.isArray(s.secrets) ? s.secrets : []).slice(0, CAP.secrets).map((x: any) => ({
    what: String(x?.what || ''), witnesses: String(x?.witnesses || '无'), exposure: Math.max(0, Math.min(100, Number(x?.exposure) || 0)),
  })).filter((x: WSecret) => x.what);
  b.places = (Array.isArray(s.places) ? s.places : []).slice(0, CAP.places).map((x: any) => ({
    name: String(x?.name || ''), busy: String(x?.busy || ''), mood: String(x?.mood || ''), wbKey: x?.wbKey ? String(x.wbKey) : undefined,
  })).filter((x: WPlace) => x.name);
  if (s.ranking && typeof s.ranking === 'object') {
    const entries = (Array.isArray(s.ranking.entries) ? s.ranking.entries : []).slice(0, CAP.rankEntries).map((e: any, i: number) => ({
      name: String(e?.name || ''), rank: Number(e?.rank) > 0 ? Math.floor(Number(e.rank)) : i + 1,
      trend: clampEnum(e?.trend, ['↑', '↓', '→', 'NEW'] as const, '→'), reason: String(e?.reason || ''),
    })).filter((e: WRankEntry) => e.name).sort((a: WRankEntry, b2: WRankEntry) => a.rank - b2.rank);
    b.ranking = entries.length ? { title: String(s.ranking.title || '本周人气榜'), entries, note: String(s.ranking.note || '') } : null;
  } else b.ranking = null;
  b.variety = (Array.isArray(s.variety) ? s.variety : []).slice(0, CAP.variety).map((x: any) => ({
    name: String(x?.name || ''),
    kind: String(x?.kind || '企划').trim() || '企划',
    stage: String(x?.stage || '进行中').trim() || '进行中',
    hook: String(x?.hook || ''), host: String(x?.host || ''),
  })).filter((x: WVariety) => x.name);
  b.clubs = (Array.isArray(s.clubs) ? s.clubs : []).slice(0, CAP.clubs).map((x: any) => ({
    name: String(x?.name || ''), lead: String(x?.lead || ''), doing: String(x?.doing || ''), mood: String(x?.mood || ''),
  })).filter((x: WClub) => x.name);
  if (s.calendar && typeof s.calendar === 'object' && (s.calendar.season || s.calendar.festival)) {
    b.calendar = { season: String(s.calendar.season || ''), festival: String(s.calendar.festival || ''), daysToNext: String(s.calendar.daysToNext || ''), ambiance: String(s.calendar.ambiance || '') };
  } else b.calendar = null;
  const dim = (d2: any): WAmbienceDim => {
    // 兼容旧 {word,line}（单词）→ words[]；新 {words:[],line}
    let words: string[] = [];
    if (Array.isArray(d2?.words)) words = d2.words.map((x: any) => String(x || '')).filter(Boolean);
    else if (d2?.word) words = String(d2.word).split(/[、,，\s]+/).filter(Boolean);
    return { words: words.slice(0, 3), line: String(d2?.line || '') };
  };
  if (s.ambience3 && typeof s.ambience3 === 'object') {
    const a = s.ambience3;
    b.ambience3 = { palace: dim(a.palace), academy: dim(a.academy), public: dim(a.public) };
  } else b.ambience3 = null;
  b.subRankings = (Array.isArray(s.subRankings) ? s.subRankings : []).slice(0, CAP.subRankings).map((rk: any) => {
    const entries = (Array.isArray(rk?.entries) ? rk.entries : []).slice(0, CAP.rankEntries).map((e: any, i: number) => ({
      name: String(e?.name || ''), rank: Number(e?.rank) > 0 ? Math.floor(Number(e.rank)) : i + 1,
      trend: clampEnum(e?.trend, ['↑', '↓', '→', 'NEW'] as const, '→'), reason: String(e?.reason || ''),
    })).filter((e: WRankEntry) => e.name).sort((a: WRankEntry, b2: WRankEntry) => a.rank - b2.rank);
    return { title: String(rk?.title || ''), entries, note: String(rk?.note || '') };
  }).filter((rk: WRanking) => rk.title && rk.entries.length);
  b.identities = (Array.isArray(s.identities) ? s.identities : []).slice(0, CAP.identities).map((x: any) => ({
    name: String(x?.name || ''), academy: String(x?.academy || ''), palace: String(x?.palace || ''),
  })).filter((x: WIdentity) => x.name);
  b.palaceEntities = (Array.isArray(s.palaceEntities) ? s.palaceEntities : []).slice(0, CAP.palaceEntities).map((x: any) => ({
    name: String(x?.name || '').trim(), duty: String(x?.duty || ''), recent: String(x?.recent || ''), mood: String(x?.mood || ''), wbKey: x?.wbKey ? String(x.wbKey) : undefined,
  })).filter((x: WPalaceEntity) => x.name);
  if (!b.palaceEntities.length && b.palaces.length) {
    b.palaceEntities = b.palaces.slice(0, CAP.palaceEntities).map(p => ({
      name: p.name, duty: p.toward || '', recent: p.busy || '', mood: p.mood || '',
    }));
  }
  b.incidents = (Array.isArray(s.incidents) ? s.incidents : []).slice(0, CAP.incidents).map((x: any) => ({
    text: String(x?.text || ''), from: String(x?.from || ''), cooldown: Math.max(0, Number(x?.cooldown) || 0),
  })).filter((x: WIncident) => x.text);
  b.lastResult = s.lastResult ?? null;
  b.updatedAt = typeof s.updatedAt === 'number' ? s.updatedAt : 0;
  return b;
}

let _wsCache: WorldState | null = null;
let _wsRaw: string | null | undefined = null;
export function getWorldState(): WorldState {
  const raw = readWorldRaw(WORLD_LS_KEYS.wstate);
  if (raw === undefined && _wsCache) return _wsCache;
  const pending = hasPendingWorldWrite(WORLD_LS_KEYS.wstate);
  if (_wsCache && !pending && raw === _wsRaw) return _wsCache;
  _wsRaw = pending ? undefined : raw;
  _wsCache = normalize(readWorldJson<any>(WORLD_LS_KEYS.wstate, null));
  return _wsCache;
}
export function saveWorldState(s: WorldState): boolean {
  s.updatedAt = Date.now();
  const n = normalize(s);
  const saved = writeWorldJson(WORLD_LS_KEYS.wstate, n);
  _wsCache = n;
  _wsRaw = saved ? readWorldRaw(WORLD_LS_KEYS.wstate) : undefined;
  return saved;
}
export function resetWorldState(): boolean {
  const b = blank();
  const saved = writeWorldJson(WORLD_LS_KEYS.wstate, b);
  _wsCache = b;
  _wsRaw = saved ? readWorldRaw(WORLD_LS_KEYS.wstate) : undefined;
  return saved;
}
export function hasWorldState(): boolean {
  const s = getWorldState();
  return !!(s.digest || s.threads.length || s.palaces.length || s.buzz.length || s.rivalries.length || s.season.length || s.places.length || s.ranking || s.variety.length || s.clubs.length || s.calendar);
}

// 一键铺入势力/宫殿骨架（默认兼容旧六宫，可传入当前世界观包的势力名列表）
export function seedPalaceEntities(names: readonly string[] = PALACES): void {
  const s = getWorldState(); s.palaceEntities ||= [];
  for (const raw of names) {
    const name = String(raw || '').trim();
    if (name && !s.palaceEntities.find(p => p.name === name)) s.palaceEntities.push({ name, duty: '', recent: '', mood: '' });
  }
  saveWorldState(s);
}

// ---- 合并 LLM 推演结果（同名/同主题覆盖更新，其余新增；自然消散八卦）----
function upsertBy<T>(list: T[], incoming: T[], keyOf: (x: T) => string, cap: number): T[] {
  const map = new Map<string, T>();
  for (const x of list) map.set(keyOf(x), x);
  for (const x of incoming) { const k = keyOf(x); if (k) map.set(k, { ...(map.get(k) || {} as T), ...x }); }
  return Array.from(map.values()).slice(-cap);
}

/** 把一轮 LLM 推演（已 parse 的对象，字段可缺）合并进当前世界态，返回新状态。 */
export function mergeWorldUpdate(prev: WorldState, update: any): WorldState {
  const cur = normalize(prev);
  if (!update || typeof update !== 'object') return cur;
  const u = normalize({ ...update, round: cur.round, charm: update.charm, vibe: update.vibe, lastResult: null });

  if (Array.isArray(update.threads)) cur.threads = upsertBy(cur.threads, u.threads, t => t.name, CAP.threads);
  if (Array.isArray(update.palaces)) {
    cur.palaces = upsertBy(cur.palaces, u.palaces, p => p.name, CAP.palaces);
    // 单真源同步：若本轮只返回旧字段 palaces 而未传 palaceEntities，自动同步进仪表盘消费的 palaceEntities（保留既有 duty/wbKey）
    if (!Array.isArray(update.palaceEntities) && u.palaces.length) {
      const mapped = u.palaces.map(p => {
        const prevP = (cur.palaceEntities || []).find(x => x.name === p.name);
        return {
          name: p.name,
          duty: prevP?.duty || p.toward || '',
          recent: p.busy || prevP?.recent || '',
          mood: p.mood || prevP?.mood || '',
          wbKey: prevP?.wbKey,
        };
      });
      cur.palaceEntities = upsertBy(cur.palaceEntities || [], mapped, p => p.name, CAP.palaceEntities);
    }
  }
  if (Array.isArray(update.season)) cur.season = upsertBy(cur.season, u.season, x => x.name, CAP.season);
  if (Array.isArray(update.rivalries)) cur.rivalries = upsertBy(cur.rivalries, u.rivalries, r => r.who, CAP.rivalries);

  // buzz：同 topic 覆盖并重置 quiet；未更新的 quiet+1，连续 3 轮没动静则消散
  if (Array.isArray(update.buzz)) {
    const incomingTopics = new Set(u.buzz.map(w => w.topic));
    cur.buzz = cur.buzz.map(w => incomingTopics.has(w.topic) ? w : { ...w, quiet: (w.quiet || 0) + 1 })
      .filter(w => (w.quiet || 0) < 3);
    cur.buzz = upsertBy(cur.buzz, u.buzz.map(w => ({ ...w, quiet: 0 })), w => w.topic, CAP.buzz);
  }
  // secrets：整体替换（私密黑箱由 LLM 当轮重算），保留上限
  if (Array.isArray(update.secrets)) cur.secrets = u.secrets.slice(-CAP.secrets);
  // places：同名覆盖更新（保留已绑定的 wbKey 不被清空）
  if (Array.isArray(update.places)) {
    const merged = upsertBy(cur.places, u.places, p => p.name, CAP.places);
    cur.places = merged.map(p => {
      if (p.wbKey) return p;
      const prevP = cur.places.find(x => x.name === p.name);
      return prevP?.wbKey ? { ...p, wbKey: prevP.wbKey } : p;
    });
  }

  if (update.charm && typeof update.charm === 'object') cur.charm = u.charm;
  if (update.vibe && typeof update.vibe === 'object') cur.vibe = u.vibe;
  if (typeof update.digest === 'string' && update.digest.trim()) cur.digest = update.digest.trim();

  // ranking/calendar 整体替换（当轮快照）；variety/clubs 同名覆盖更新
  if (update.ranking && typeof update.ranking === 'object') cur.ranking = u.ranking;
  if (update.calendar && typeof update.calendar === 'object') cur.calendar = u.calendar;
  if (Array.isArray(update.variety)) cur.variety = upsertBy(cur.variety, u.variety, x => x.name, CAP.variety);
  if (Array.isArray(update.clubs)) cur.clubs = upsertBy(cur.clubs, u.clubs, x => x.name, CAP.clubs);

  // ambience3 整体替换（当轮快照）；subRankings 按 title 覆盖；identities 按 name 覆盖；
  //   palaceEntities 同名覆盖并保留已绑 wbKey；incidents 整体替换（当轮蹦出的突发）。
  if (update.ambience3 && typeof update.ambience3 === 'object') cur.ambience3 = u.ambience3;
  if (Array.isArray(update.subRankings)) cur.subRankings = upsertBy(cur.subRankings || [], u.subRankings || [], x => x.title, CAP.subRankings);
  if (Array.isArray(update.identities)) cur.identities = upsertBy(cur.identities || [], u.identities || [], x => x.name, CAP.identities);
  if (Array.isArray(update.palaceEntities)) {
    const merged = upsertBy(cur.palaceEntities || [], u.palaceEntities || [], p => p.name, CAP.palaceEntities);
    cur.palaceEntities = merged.map(p => {
      if (p.wbKey) return p;
      const prevP = (cur.palaceEntities || []).find(x => x.name === p.name);
      return prevP?.wbKey ? { ...p, wbKey: prevP.wbKey } : p;
    });
  }
  if (Array.isArray(update.incidents)) cur.incidents = (u.incidents || []).slice(-CAP.incidents);

  cur.lastResult = update;
  return cur;
}

// 世界态维度条目「可编辑/删除」——按维度名+索引直接改数组。
// 供仪表盘每张卡的 ✎/🗑 小按钮调用。维度名对齐 WorldState 的数组字段。
export type WsArrayField = 'threads' | 'palaces' | 'buzz' | 'rivalries' | 'season' | 'secrets' | 'variety' | 'clubs' | 'incidents' | 'identities' | 'palaceEntities' | 'subRankings';

function wsArr(s: WorldState, field: WsArrayField): any[] {
  const v = (s as any)[field];
  if (!Array.isArray(v)) { (s as any)[field] = []; }
  return (s as any)[field];
}

/** 删除某维度里第 index 条。 */
export function deleteWsItem(field: WsArrayField, index: number): void {
  const s = getWorldState();
  const arr = wsArr(s, field);
  if (index >= 0 && index < arr.length) { arr.splice(index, 1); saveWorldState(s); }
}
/** 编辑某维度第 index 条的若干字段（浅合并）。 */
export function editWsItem(field: WsArrayField, index: number, patch: Record<string, any>): void {
  const s = getWorldState();
  const arr = wsArr(s, field);
  if (index >= 0 && index < arr.length) { arr[index] = { ...arr[index], ...patch }; saveWorldState(s); }
}
/** 编辑万花镜子榜第 rankIdx 榜、第 entryIdx 条的字段。 */
export function editSubRankEntry(rankIdx: number, entryIdx: number, patch: Record<string, any>): void {
  const s = getWorldState();
  const rk = (s.subRankings || [])[rankIdx];
  if (rk && rk.entries[entryIdx]) { rk.entries[entryIdx] = { ...rk.entries[entryIdx], ...patch }; saveWorldState(s); }
}
/** 删除万花镜子榜第 rankIdx 榜、第 entryIdx 条。 */
export function deleteSubRankEntry(rankIdx: number, entryIdx: number): void {
  const s = getWorldState();
  const rk = (s.subRankings || [])[rankIdx];
  if (rk && rk.entries[entryIdx]) { rk.entries.splice(entryIdx, 1); if (!rk.entries.length) (s.subRankings || []).splice(rankIdx, 1); saveWorldState(s); }
}
/** 删除整个万花镜子榜。 */
export function deleteSubRank(rankIdx: number): void {
  const s = getWorldState();
  if (s.subRankings && s.subRankings[rankIdx]) { s.subRankings.splice(rankIdx, 1); saveWorldState(s); }
}
/** 编辑声望某轴 / 氛围某维 / digest 等单值字段。 */
export function editWsScalar(patch: Partial<WorldState>): void {
  const s = getWorldState();
  Object.assign(s, patch);
  saveWorldState(s);
}

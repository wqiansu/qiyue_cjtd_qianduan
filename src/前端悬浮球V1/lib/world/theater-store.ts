import { WORLD_LS_KEYS, readWorldJson, writeWorldJson, readChatFloorMark, writeChatFloorMark } from './world-store';
import type { PlayType, TheaterCarrier, LengthTier } from './theater-presets';

// 段落类型：v2 主用「正文 / 玩家 / 分支 / 精排」，同时完整兼容旧存档「旁白 / 台词 / 舞台提示 / 弹幕 / NG / 彩蛋」只读显示
export type ActKind = '正文' | '玩家' | '精排' | '分支' | '旁白' | '台词' | '舞台提示' | '弹幕' | 'NG' | '彩蛋';
export type Act = {
  id: string;
  kind: ActKind;
  speaker?: string;
  text: string;
  branchOptions?: string[];
  chosen?: number;
  ts: number;
};

export type ActorSource = 'contact' | 'npc' | 'world' | 'main' | 'custom' | 'user';
export type PlayActor = {
  source: ActorSource;
  ref: string;
  name: string;
  persona?: string;
  role?: string;            // AU 临时身份（如「旧书店老板 / 夜间守塔人」）
};

export type PlayMode = 'director' | 'immersive';
export type ExtendMode = 'none' | 'context' | 'from' | 'branch' | 'after';

export type Play = {
  id: string;
  title: string;
  tagline?: string;
  presetKey?: string;
  type: PlayType;
  carrier?: TheaterCarrier;
  lengthTier?: LengthTier;
  includeUser?: boolean;
  promptText?: string;      // 本次实际使用的完整灵感命题（阅读页可折叠回看）
  runningSummary?: string;  // 长番外独立滚动前情提要（严禁污染主共享记忆池）
  prevSummary?: string;     // 同设定续篇承接的前篇摘要（独立字段，绝不被覆盖）
  polishedHtml?: string;    // 可选「一键精装排版」产物（空则走纯净前端排版）
  fateRoll?: { roll: number; label: string; hint: string };
  toneKey: string;
  riot: number;
  r18: boolean;
  actors: PlayActor[];
  acts: Act[];
  mode: PlayMode;
  useFloors: boolean;
  floorCount: number;
  extendMode: ExtendMode;
  posterDesc?: string;
  castNote?: string;
  rating?: number;
  review?: string;
  highlights?: string[];
  seriesId?: string;
  episode?: number;
  favorite?: boolean;
  pinned?: boolean;
  injectOn?: boolean;
  createdAt: number;
  updatedAt: number;
};

// 本地自建灵感卡（纯本地，不做外部文件导入器）
export type CustomTheaterCard = {
  id: string;
  name: string;
  tagline: string;
  promptText: string;
  carrier: TheaterCarrier;
  toneKey: string;
  tags: string[];
  createdAt: number;
};

export type TheaterConfig = {
  defaultTone: string;
  defaultRiot: number;
  defaultCarrier?: TheaterCarrier;
  defaultLength?: LengthTier;
  r18On: boolean;
  defaultMode: PlayMode;
  readFloors: number;
  aiPresetName?: string;
  styleId?: string;
  personaId?: string;
  tonePrompt?: string;
  worldbookEntryKeys?: string[];
  autoInterval?: number;
  lastFloor?: number;
};

const CFG_DEFAULT: TheaterConfig = {
  defaultTone: 'sweet',
  defaultRiot: 50,
  defaultCarrier: 'prose',
  defaultLength: 'medium',
  r18On: false,
  defaultMode: 'immersive',
  readFloors: 6,
  aiPresetName: '',
  styleId: 'default',
  personaId: '',
  tonePrompt: '',
  worldbookEntryKeys: [],
  autoInterval: 0,
  lastFloor: 0,
};

const CFG_KEY = '_th_world_theater_cfg_v1';
const CUSTOM_CARDS_KEY = '_th_world_theater_custom_v1';
export const THEATER_DRAFT_CAP = 20;

export function getTheaterConfig(): TheaterConfig {
  const merged = { ...CFG_DEFAULT, ...readWorldJson<Partial<TheaterConfig>>(CFG_KEY, {}) };
  merged.lastFloor = readChatFloorMark('theater', merged.lastFloor || 0);
  return merged;
}
export function saveTheaterConfig(patch: Partial<TheaterConfig>): TheaterConfig {
  const next = { ...getTheaterConfig(), ...patch };
  if ('lastFloor' in patch) writeChatFloorMark('theater', next.lastFloor || 0);
  const { lastFloor: _lf, ...globalPart } = next;
  writeWorldJson(CFG_KEY, globalPart);
  return next;
}

function rid(p: string): string {
  return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// ==================== 读取 + 兼容迁移 ====================
function migrate(raw: any): Play {
  if (raw && Array.isArray(raw.acts) && typeof raw.riot === 'number') {
    const p = raw as Play;
    if (!p.carrier) p.carrier = 'prose';
    if (!p.lengthTier) p.lengthTier = 'medium';
    if (p.includeUser === undefined) p.includeUser = true;
    return p;
  }
  const t = Date.now();
  const refs = Array.isArray(raw?.refs) ? raw.refs : [];
  const actors: PlayActor[] = refs.filter((r: any) => r?.kind === 'char').map((r: any) => ({
    source: (String(r.key || '').split(':')[0] as ActorSource) || 'custom',
    ref: String(r.key || r.name || ''),
    name: String(r.name || ''),
    persona: r.setting || '',
  }));
  const placeNote = refs.filter((r: any) => r?.kind === 'place').map((r: any) => r.name).join('、');
  const acts: Act[] = Array.isArray(raw?.scenes)
    ? raw.scenes.map((s: any) => ({ id: s.id || rid('act'), kind: '正文' as ActKind, text: String(s.text || ''), ts: s.ts || t }))
    : [];
  return {
    id: raw?.id || rid('play'),
    title: raw?.title || '未命名番外',
    tagline: '',
    presetKey: '',
    type: 'sidestory',
    carrier: 'prose',
    lengthTier: 'medium',
    includeUser: true,
    toneKey: 'sweet',
    riot: 50,
    r18: false,
    actors,
    acts,
    mode: 'immersive',
    useFloors: raw?.useFloors !== false,
    floorCount: raw?.floorCount || 6,
    extendMode: 'none',
    castNote: placeNote ? `场景：${placeNote}` : '',
    createdAt: raw?.createdAt || t,
    updatedAt: raw?.updatedAt || t,
  };
}

export function getPlays(): Play[] {
  const list = readWorldJson<any[]>(WORLD_LS_KEYS.theater, []);
  if (!Array.isArray(list)) return [];
  const migrated = list.map(migrate);
  return migrated.sort((a, b) => ((b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)) || (b.updatedAt - a.updatedAt));
}

function savePlays(list: Play[]): void {
  // 草稿箱上限保护：收藏/置顶永久保留，未收藏的随手切片超过 THEATER_DRAFT_CAP 按最旧自动淘汰
  const kept = list.filter(p => p.favorite || p.pinned);
  const drafts = list
    .filter(p => !p.favorite && !p.pinned)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, THEATER_DRAFT_CAP);
  writeWorldJson(WORLD_LS_KEYS.theater, [...kept, ...drafts]);
}

export function getPlay(id: string): Play | undefined {
  return getPlays().find(p => p.id === id);
}

export function createPlay(p: Partial<Play> & { title: string }): Play {
  const t = Date.now();
  const cfg = getTheaterConfig();
  const play: Play = {
    id: p.id || rid('play'),
    title: p.title,
    tagline: p.tagline || '',
    presetKey: p.presetKey || '',
    type: p.type || 'sidestory',
    carrier: p.carrier || cfg.defaultCarrier || 'prose',
    lengthTier: p.lengthTier || cfg.defaultLength || 'medium',
    includeUser: p.includeUser !== false,
    promptText: p.promptText || '',
    runningSummary: p.runningSummary || '',
    prevSummary: p.prevSummary || '',
    polishedHtml: p.polishedHtml || '',
    fateRoll: p.fateRoll,
    toneKey: p.toneKey || cfg.defaultTone,
    riot: p.riot ?? cfg.defaultRiot,
    r18: p.r18 ?? false,
    actors: p.actors || [],
    acts: p.acts || [],
    mode: p.mode || cfg.defaultMode,
    useFloors: p.useFloors ?? (!!p.extendMode && p.extendMode !== 'none'),
    floorCount: p.floorCount ?? cfg.readFloors,
    extendMode: p.extendMode || 'none',
    posterDesc: p.posterDesc || '',
    castNote: p.castNote || '',
    seriesId: p.seriesId,
    episode: p.episode,
    favorite: p.favorite,
    pinned: p.pinned,
    injectOn: p.injectOn ?? false,
    createdAt: t,
    updatedAt: t,
  };
  const list = getPlays();
  list.unshift(play);
  savePlays(list);
  return play;
}

export function updatePlay(id: string, patch: Partial<Omit<Play, 'id' | 'createdAt'>>): Play | undefined {
  const list = getPlays();
  const i = list.findIndex(p => p.id === id);
  if (i < 0) return undefined;
  list[i] = { ...list[i], ...patch, updatedAt: Date.now() };
  savePlays(list);
  return list[i];
}

export function deletePlay(id: string): void {
  savePlays(getPlays().filter(p => p.id !== id));
}

export function clearDraftPlays(): number {
  const all = getPlays();
  const kept = all.filter(p => p.favorite || p.pinned);
  const removed = all.length - kept.length;
  savePlays(kept);
  return removed;
}

// ==================== 段落操作 ====================
export function addAct(playId: string, act: Omit<Act, 'id' | 'ts'> & { id?: string; ts?: number }): Act | undefined {
  const list = getPlays();
  const i = list.findIndex(p => p.id === playId);
  if (i < 0) return undefined;
  const a: Act = {
    id: act.id || rid('act'),
    kind: act.kind,
    speaker: act.speaker,
    text: act.text,
    branchOptions: act.branchOptions,
    chosen: act.chosen,
    ts: act.ts || Date.now(),
  };
  list[i].acts.push(a);
  list[i].polishedHtml = ''; // 追加新段后自动作废旧精排缓存
  list[i].updatedAt = Date.now();
  savePlays(list);
  return a;
}

export function addActs(playId: string, acts: Array<Omit<Act, 'id' | 'ts'>>): void {
  const list = getPlays();
  const i = list.findIndex(p => p.id === playId);
  if (i < 0) return;
  const t = Date.now();
  for (const a of acts) list[i].acts.push({ id: rid('act'), ts: t, ...a } as Act);
  list[i].polishedHtml = '';
  list[i].updatedAt = t;
  savePlays(list);
}

export function updateAct(playId: string, actId: string, patch: Partial<Act>): void {
  const list = getPlays();
  const i = list.findIndex(p => p.id === playId);
  if (i < 0) return;
  const j = list[i].acts.findIndex(a => a.id === actId);
  if (j < 0) return;
  list[i].acts[j] = { ...list[i].acts[j], ...patch };
  list[i].polishedHtml = '';
  list[i].updatedAt = Date.now();
  savePlays(list);
}

export function deleteAct(playId: string, actId: string): void {
  const list = getPlays();
  const i = list.findIndex(p => p.id === playId);
  if (i < 0) return;
  list[i].acts = list[i].acts.filter(a => a.id !== actId);
  list[i].polishedHtml = '';
  list[i].updatedAt = Date.now();
  savePlays(list);
}

export function truncateAfter(playId: string, actId: string): void {
  const list = getPlays();
  const i = list.findIndex(p => p.id === playId);
  if (i < 0) return;
  const j = list[i].acts.findIndex(a => a.id === actId);
  if (j < 0) return;
  list[i].acts = list[i].acts.slice(0, j + 1);
  list[i].polishedHtml = '';
  list[i].updatedAt = Date.now();
  savePlays(list);
}

// ==================== 本地「我的自建灵感卡」 ====================
export function getCustomCards(): CustomTheaterCard[] {
  const list = readWorldJson<CustomTheaterCard[]>(CUSTOM_CARDS_KEY, []);
  return Array.isArray(list) ? list.filter(x => x && x.id && x.name && x.promptText) : [];
}

export function saveCustomCard(input: Omit<CustomTheaterCard, 'id' | 'createdAt'> & { id?: string }): CustomTheaterCard {
  const list = getCustomCards();
  const now = Date.now();
  const card: CustomTheaterCard = {
    id: input.id || rid('card'),
    name: String(input.name || '自定义灵感').trim().slice(0, 32),
    tagline: String(input.tagline || '').trim().slice(0, 80),
    promptText: String(input.promptText || '').trim(),
    carrier: input.carrier || 'prose',
    toneKey: input.toneKey || 'sweet',
    tags: (input.tags || []).map(x => String(x).trim()).filter(Boolean).slice(0, 6),
    createdAt: now,
  };
  const idx = list.findIndex(x => x.id === card.id);
  if (idx >= 0) list[idx] = card;
  else list.unshift(card);
  writeWorldJson(CUSTOM_CARDS_KEY, list.slice(0, 80));
  return card;
}

export function deleteCustomCard(id: string): void {
  writeWorldJson(CUSTOM_CARDS_KEY, getCustomCards().filter(x => x.id !== id));
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_theater_store__ = {
    getPlays, getPlay, createPlay, updatePlay, deletePlay, clearDraftPlays,
    addAct, addActs, updateAct, deleteAct, truncateAfter,
    getTheaterConfig, saveTheaterConfig,
    getCustomCards, saveCustomCard, deleteCustomCard,
  };
} catch (e) { void e; }

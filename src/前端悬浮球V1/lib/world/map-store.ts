// ============================================================================
// map-store.ts — 地图的四份本地存储。
// 四个 key 都以 _th_map_ 开头，登记进 config.INIT_LS_KEYS.mapKeys 才会进整包导出。
// ============================================================================
import { thToast } from './ui-kit';

export const MAP_LS_KEYS = {
  /* v2:v1 是旧世界单位(2400×1300),改尺寸后坐标会落错位。 */
  layout: '_th_map_layout_v2',
  log: '_th_map_log_v1',
  art: '_th_map_art_v1',
  cfg: '_th_map_cfg_v1',
  customNodes: '_th_map_custom_nodes_v1',
} as const;

export function currentMapChatSlot(): string {
  try {
    const g = (typeof window !== 'undefined' ? window : globalThis) as any;
    const roots = [g, g?.parent, g?.top].filter(Boolean);
    let cid = '';
    for (const r of roots) {
      const id = r?.SillyTavern?.getCurrentChatId?.();
      if (typeof id === 'string' && id.trim()) { cid = id.trim(); break; }
    }
    if (!cid) return '';
    let h = 2166136261;
    for (let i = 0; i < cid.length; i++) {
      h ^= cid.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  } catch {
    return '';
  }
}
function scopedMapKey(baseKey: string): string {
  const slot = currentMapChatSlot();
  return slot ? `${baseKey}::${slot}` : baseKey;
}
function readRawSafe(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function readScopedRaw(baseKey: string): { key: string; raw: string | null } {
  const sk = scopedMapKey(baseKey);
  const raw = readRawSafe(sk);
  if (raw !== null || sk === baseKey) return { key: sk, raw };
  return { key: sk, raw: null };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch (e) { void e; return fallback; }
}
const _writeFailures = new Set<string>();
function writeJson(key: string, value: unknown): boolean {
  try {
    const raw = JSON.stringify(value);
    if (raw === undefined) throw new TypeError('JSON.stringify returned undefined');
    localStorage.setItem(key, raw);
    _writeFailures.delete(key);
    return true;
  } catch (e) {
    console.error('[前端悬浮球V1] 地图数据保存失败：', e);
    if (!_writeFailures.has(key)) {
      _writeFailures.add(key);
      thToast('地图修改暂未保存到浏览器存储，当前页面内仍保留；请稍后重试。', 'error');
    }
    return false;
  }
}

// ---------------------------------------------------------------- layout
/** 玩家拖拽后的坐标覆盖。键是地点全名，缺键就用种子推导值。 */
export type MapLayout = {
  pos: Record<string, { x: number; y: number }>;
  cam?: { x: number; y: number; s: number };
  updatedAt: number;
};

let _layout: MapLayout | null = null;
let _layoutRaw: string | null | undefined = undefined;

function normLayout(s: any): MapLayout {
  const out: MapLayout = { pos: {}, updatedAt: 0 };
  if (!s || typeof s !== 'object') return out;
  const p = s.pos;
  if (p && typeof p === 'object') {
    for (const k of Object.keys(p)) {
      const v = p[k];
      if (v && typeof v.x === 'number' && Number.isFinite(v.x) && typeof v.y === 'number' && Number.isFinite(v.y)) {
        out.pos[k] = { x: v.x, y: v.y };
      }
    }
  }
  const c = s.cam;
  if (c && typeof c.x === 'number' && Number.isFinite(c.x) && typeof c.y === 'number' && Number.isFinite(c.y) && typeof c.s === 'number' && Number.isFinite(c.s) && c.s > 0) {
    out.cam = { x: c.x, y: c.y, s: c.s };
  }
  out.updatedAt = typeof s.updatedAt === 'number' && Number.isFinite(s.updatedAt) ? s.updatedAt : 0;
  return out;
}

export function getMapLayout(): MapLayout {
  const raw = readRawSafe(MAP_LS_KEYS.layout);
  if (!_layout || raw !== _layoutRaw) {
    _layoutRaw = raw;
    _layout = normLayout(readJson<any>(MAP_LS_KEYS.layout, null));
  }
  return _layout;
}
export function saveMapLayout(s: MapLayout): void {
  s.updatedAt = Date.now();
  _layout = normLayout(s);
  writeJson(MAP_LS_KEYS.layout, _layout);
  _layoutRaw = readRawSafe(MAP_LS_KEYS.layout);
}
/** 拖拽落点。full = 地点全名。 */
export function setPlacePos(full: string, x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const s = getMapLayout();
  s.pos[full] = { x: Math.round(x), y: Math.round(y) };
  saveMapLayout(s);
}
export function clearPlacePos(full?: string): void {
  const s = getMapLayout();
  if (full) delete s.pos[full]; else s.pos = {};
  saveMapLayout(s);
}
export function saveCam(x: number, y: number, s: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(s) || s <= 0) return;
  const st = getMapLayout();
  st.cam = { x: Math.round(x), y: Math.round(y), s: +s.toFixed(4) };
  saveMapLayout(st);
}

// ------------------------------------------------------------------- log
/** 地点日志。徽章由它投影出来，不另存徽章。 */
export type MapLogEntry = { visits: number; lastAt: number; events: string[] };
export type MapLog = Record<string, MapLogEntry>;

const CAP_EVENTS = 20;
let _log: MapLog | null = null;
let _logKey = '';
let _logRaw: string | null | undefined = undefined;

export function getMapLog(): MapLog {
  const { key, raw } = readScopedRaw(MAP_LS_KEYS.log);
  if (!_log || key !== _logKey || raw !== _logRaw) {
    _logKey = key;
    _logRaw = raw;
    const parsed = raw != null ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : null;
    const out: MapLog = {};
    if (parsed && typeof parsed === 'object') {
      for (const k of Object.keys(parsed)) {
        const v = parsed[k];
        if (!v || typeof v !== 'object') continue;
        out[k] = {
          visits: typeof v.visits === 'number' && Number.isFinite(v.visits) ? v.visits : 0,
          lastAt: typeof v.lastAt === 'number' && Number.isFinite(v.lastAt) ? v.lastAt : 0,
          events: Array.isArray(v.events) ? v.events.map(String).slice(-CAP_EVENTS) : [],
        };
      }
    }
    _log = out;
  }
  return _log;
}
export function saveMapLog(s: MapLog): void {
  const key = scopedMapKey(MAP_LS_KEYS.log);
  _log = s;
  _logKey = key;
  writeJson(key, s);
  _logRaw = readRawSafe(key);
}
export function logVisit(full: string, event?: string): void {
  const s = getMapLog();
  const e = s[full] || (s[full] = { visits: 0, lastAt: 0, events: [] });
  e.visits++; e.lastAt = Date.now();
  if (event) e.events = [...e.events, event].slice(-CAP_EVENTS);
  saveMapLog(s);
}
export function logOf(full: string): MapLogEntry | undefined { return getMapLog()[full]; }

// ------------------------------------------------------------------- art
export type MapArt = Record<string, string>;
let _art: MapArt | null = null;
let _artRaw: string | null | undefined = undefined;

export function getMapArt(): MapArt {
  const raw = readRawSafe(MAP_LS_KEYS.art);
  if (!_art || raw !== _artRaw) {
    _artRaw = raw;
    const parsed = readJson<any>(MAP_LS_KEYS.art, null);
    const out: MapArt = {};
    if (parsed && typeof parsed === 'object') for (const k of Object.keys(parsed)) if (parsed[k]) out[k] = String(parsed[k]);
    _art = out;
  }
  return _art;
}
export function setMapArt(full: string, url: string): void {
  const s = getMapArt();
  if (url) s[full] = url; else delete s[full];
  _art = s; writeJson(MAP_LS_KEYS.art, s);
  _artRaw = readRawSafe(MAP_LS_KEYS.art);
}
export function artOf(full: string): string { return getMapArt()[full] || ''; }
export function clearMapArt(): void { _art = {}; writeJson(MAP_LS_KEYS.art, {}); _artRaw = readRawSafe(MAP_LS_KEYS.art); }
export function clearMapLog(): void {
  const key = scopedMapKey(MAP_LS_KEYS.log);
  _log = {}; _logKey = key; writeJson(key, {}); _logRaw = readRawSafe(key);
}

// ------------------------------------------------------------------- custom places (non-frost_moon WorldPack & custom pins)
export type CustomMapPlace = {
  id: string;
  name: string;
  region?: string;
  desc?: string;
  wbKey?: string;
  createdAt: number;
};
export function getCustomMapPlaces(): CustomMapPlace[] {
  const key = scopedMapKey(MAP_LS_KEYS.customNodes);
  const arr = readJson<unknown>(key, []);
  if (!Array.isArray(arr)) return [];
  return arr.filter((x): x is CustomMapPlace => !!x && typeof x === 'object' && typeof (x as any).name === 'string' && !!(x as any).name.trim());
}
export function addCustomMapPlace(name: string, opts?: { region?: string; desc?: string; wbKey?: string }): CustomMapPlace {
  const list = getCustomMapPlaces();
  const clean = name.trim();
  const hit = list.find(x => x.name === clean);
  if (hit) return hit;
  const item: CustomMapPlace = {
    id: `cplace_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    region: opts?.region?.trim() || undefined,
    desc: opts?.desc?.trim() || undefined,
    wbKey: opts?.wbKey?.trim() || undefined,
    createdAt: Date.now(),
  };
  list.push(item);
  writeJson(scopedMapKey(MAP_LS_KEYS.customNodes), list);
  return item;
}
export function removeCustomMapPlace(idOrName: string): void {
  const list = getCustomMapPlaces().filter(x => x.id !== idOrName && x.name !== idOrName);
  writeJson(scopedMapKey(MAP_LS_KEYS.customNodes), list);
}

// ------------------------------------------------------------------- cfg
export type MapCfg = {
  perfTier: 0 | 1 | 2 | 'auto';
  showLabels: boolean;
  breath: boolean;
  weather: boolean;
  confirmGo: boolean;
  /** 时辰皮肤。 */
  phaseSkin: boolean;
  /** 节庆挂彩。 */
  festival: boolean;
};

const CFG_DEFAULT: MapCfg = {
  perfTier: 'auto', showLabels: true,
  breath: true, weather: true, confirmGo: true,
  phaseSkin: true, festival: true,
};

let _cfg: MapCfg | null = null;
let _cfgRaw: string | null | undefined = undefined;

export function getMapCfg(): MapCfg {
  const raw = readRawSafe(MAP_LS_KEYS.cfg);
  if (!_cfg || raw !== _cfgRaw) {
    _cfgRaw = raw;
    const parsed = readJson<Partial<MapCfg>>(MAP_LS_KEYS.cfg, {});
    _cfg = { ...CFG_DEFAULT, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  }
  return _cfg;
}
export function setMapCfg(patch: Partial<MapCfg>): MapCfg {
  const next = { ...getMapCfg(), ...patch };
  _cfg = next; writeJson(MAP_LS_KEYS.cfg, next);
  _cfgRaw = readRawSafe(MAP_LS_KEYS.cfg);
  return next;
}

/** 测试与「重置」入口用：清掉本模块的所有缓存，下次读盘。 */
export function resetMapStoreCache(): void {
  _layout = null; _layoutRaw = undefined;
  _log = null; _logKey = ''; _logRaw = undefined;
  _art = null; _artRaw = undefined;
  _cfg = null; _cfgRaw = undefined;
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_map_store__ = {
    getMapLayout, setPlacePos, clearPlacePos, saveCam,
    getMapLog, logVisit, getMapArt, setMapArt, clearMapArt, clearMapLog,
    getMapCfg, setMapCfg,
  };
} catch (e) { void e; }

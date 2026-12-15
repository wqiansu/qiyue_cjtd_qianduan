// ============================================================================
// location-wb-sync.ts — 地点跨大区自动切换（默认切换 + 快捷栏提醒，点击「不切换」即原样恢复）
//
// 原则：
//   1. 严格仅操作当前角色卡主世界书（getCharWorldbookNames('current').primary），
//      且仅作用于 `[地点]*` 条目；非此间天地卡（无 `[地点]` 条目）静默跳过零写入；
//   2. 监听 MVU `世界信息.当前所处区域名称` 与 `具体位置`，映射到云海舆图 9 大辖区；
//   3. 当检测到跨大区移动时：
//      - 先完整快照当前全部 `[地点]` 条目的启用态（供点击「不切换」无损撤回）；
//      - 默认自动启用新大区的 `[地点]` 绿灯、关闭其余 8 大区的 `[地点]`；
//      - 派发 `th-region-auto-switch` 事件在正文最后一楼快捷栏轻提示，玩家点击「不切换」才回滚；
//   4. 同大区停留期间绝不重复覆盖玩家的手动微调。
// ============================================================================
import { safeGetCharWorldbookNames, safeGetWorldbook, safeUpdateWorldbookWith, getTavernChatId } from '../tavern-api';
import { clearEntryCache } from './worldbook';
import { allRegionGeo, mapNodes } from './map-geo';

const LS_LOC_SYNC_CFG = '_th_loc_wb_sync_v1';

export interface LocationWbSyncConfig {
  enabled: boolean; // 默认 true：跨大区自动切换地点绿灯，并在快捷栏提示可一键「不切换」
}

export interface RegionAutoSwitchNotice {
  book: string;
  regionId: string;
  regionName: string;
  prevRegionName: string;
  enabledCount: number;
  changedCount: number;
  at: number;
}

export function getLocationWbSyncConfig(): LocationWbSyncConfig {
  try {
    const raw = localStorage.getItem(LS_LOC_SYNC_CFG);
    if (!raw) return { enabled: true };
    const p = JSON.parse(raw);
    return { enabled: p?.enabled !== false };
  } catch {
    return { enabled: true };
  }
}

export function saveLocationWbSyncConfig(patch: Partial<LocationWbSyncConfig>): LocationWbSyncConfig {
  const next: LocationWbSyncConfig = { enabled: patch.enabled !== false };
  try { localStorage.setItem(LS_LOC_SYNC_CFG, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

function getStrictPrimaryWorldbook(): string {
  try {
    const cw = safeGetCharWorldbookNames('current');
    if (cw?.primary && String(cw.primary).trim()) return String(cw.primary).trim();
  } catch { /* ignore */ }
  return '';
}

function resolveRegionForLocation(regionRaw: string, placeRaw: string): { id: string; name: string } | null {
  const regions = allRegionGeo();
  const rText = String(regionRaw || '').trim();
  const pText = String(placeRaw || '').trim();

  if (pText) {
    try {
      const nodes = mapNodes();
      const exactNode = nodes.find(n =>
        n.full === pText || n.short === pText || (n.wb && n.wb.replace(/^\[地点\]\d*/, '') === pText),
      ) || nodes.find(n =>
        (n.full && (pText.includes(n.full) || n.full.includes(pText)))
        || (n.short && pText.includes(n.short)),
      );
      if (exactNode) {
        const rg = regions.find(r => r.id === exactNode.rg);
        if (rg) return { id: rg.id, name: rg.name };
      }
    } catch { /* ignore */ }
  }

  if (rText) {
    const hit = regions.find(r => rText === r.name || rText.includes(r.name) || r.name.includes(rText));
    if (hit) return { id: hit.id, name: hit.name };
  }

  return null;
}

function buildPlaceRegionMap(): Map<string, string> {
  const m = new Map<string, string>();
  try {
    for (const n of mapNodes()) {
      if (n.wb) m.set(n.wb, n.rg);
    }
  } catch { /* ignore */ }
  return m;
}

let _lastChatKey = '';
let _lastRegionId = '';
let _lastRegionName = '';
let _activeNotice: RegionAutoSwitchNotice | null = null;
let _undoSnapshot: { chatId: string; book: string; prevStates: Map<string, boolean> } | null = null;
let _inflight: Promise<void> | null = null;

function emitNoticeChanged(): void {
  try { window.dispatchEvent(new CustomEvent('th-region-auto-switch')); } catch { /* ignore */ }
}

export function getActiveRegionSwitchNotice(): RegionAutoSwitchNotice | null {
  return _activeNotice ? { ..._activeNotice } : null;
}

export function dismissRegionSwitchNotice(): void {
  _activeNotice = null;
  emitNoticeChanged();
}

export function resetLocationSyncSession(): void {
  _lastChatKey = '';
  _lastRegionId = '';
  _lastRegionName = '';
  _activeNotice = null;
  _undoSnapshot = null;
  emitNoticeChanged();
}

/** 玩家点击「不切换」：无损恢复跨区自动切换前的全部 `[地点]` 启用状态 */
export async function undoLastRegionAutoSwitch(): Promise<boolean> {
  const snap = _undoSnapshot;
  _activeNotice = null;
  _undoSnapshot = null;
  emitNoticeChanged();
  if (!snap || !snap.book || !snap.prevStates.size) return false;
  if (getStrictPrimaryWorldbook() !== snap.book || (snap.chatId && getTavernChatId() !== snap.chatId)) {
    return false;
  }
  try {
    await safeUpdateWorldbookWith(snap.book, wb =>
      wb.map(e => {
        const nm = String(e?.name || '');
        if (!snap.prevStates.has(nm)) return e;
        const prev = snap.prevStates.get(nm)!;
        return Boolean(e.enabled) === prev ? e : { ...e, enabled: prev };
      }),
    );
    try { clearEntryCache(); } catch { /* ignore */ }
    try { window.dispatchEvent(new CustomEvent('th-wb-console-changed')); } catch { /* ignore */ }
    return true;
  } catch (e) {
    console.warn('[此间天地] undoLastRegionAutoSwitch failed:', e);
    return false;
  }
}

/** 在 MVU 位置变化后调用：若跨入新大区则默认自动切换本区地点绿灯并弹出可撤回提醒 */
export async function syncLocationWorldbookForPlace(regionRaw: string, placeRaw: string): Promise<void> {
  const cfg = getLocationWbSyncConfig();
  if (!cfg.enabled) return;

  const resolved = resolveRegionForLocation(regionRaw, placeRaw);
  if (!resolved) return;

  const rawChatId = getTavernChatId();
  const chatKey = rawChatId || 'default';
  if (chatKey !== _lastChatKey) {
    _lastChatKey = chatKey;
    _lastRegionId = '';
    _lastRegionName = '';
  }

  if (resolved.id === _lastRegionId) return;

  const book = getStrictPrimaryWorldbook();
  if (!book) return;

  if (_inflight) return _inflight;

  const prevRegionName = _lastRegionName;
  const isInitialAttach = !_lastRegionId;

  const run = (async () => {
    try {
      const entries = await safeGetWorldbook(book);
      if (getTavernChatId() !== rawChatId || getStrictPrimaryWorldbook() !== book) return;
      if (!Array.isArray(entries) || !entries.length) return;
      const locEntries = entries.filter(e => String(e?.name || '').startsWith('[地点]'));
      if (!locEntries.length) return;

      const currentlyEnabledCount = locEntries.filter(e => e.enabled).length;
      if (isInitialAttach && currentlyEnabledCount <= 60) {
        _lastRegionId = resolved.id;
        _lastRegionName = resolved.name;
        return;
      }

      const placeRgMap = buildPlaceRegionMap();
      const prevStates = new Map<string, boolean>();
      let enabledCount = 0;
      let changedCount = 0;

      for (const e of locEntries) {
        const nm = String(e.name || '');
        const wasOn = Boolean(e.enabled);
        prevStates.set(nm, wasOn);
        const wantOn = placeRgMap.get(nm) === resolved.id;
        if (wantOn) enabledCount++;
        if (wasOn !== wantOn) changedCount++;
      }

      if (getTavernChatId() !== rawChatId || getStrictPrimaryWorldbook() !== book) return;
      _lastRegionId = resolved.id;
      _lastRegionName = resolved.name;

      if (changedCount === 0) return;

      await safeUpdateWorldbookWith(book, wb =>
        wb.map(e => {
          const nm = String(e?.name || '');
          if (!nm.startsWith('[地点]')) return e;
          const wantOn = placeRgMap.get(nm) === resolved.id;
          return Boolean(e.enabled) === wantOn ? e : { ...e, enabled: wantOn };
        }),
      );
      try { clearEntryCache(); } catch { /* ignore */ }
      try { window.dispatchEvent(new CustomEvent('th-wb-console-changed')); } catch { /* ignore */ }

      _undoSnapshot = { chatId: rawChatId, book, prevStates };
      _activeNotice = {
        book,
        regionId: resolved.id,
        regionName: resolved.name,
        prevRegionName,
        enabledCount,
        changedCount,
        at: Date.now(),
      };
      emitNoticeChanged();
    } catch (e) {
      console.warn('[此间天地] syncLocationWorldbookForPlace error:', e);
    }
  })();

  _inflight = run;
  try {
    await run;
  } finally {
    if (_inflight === run) _inflight = null;
  }
}

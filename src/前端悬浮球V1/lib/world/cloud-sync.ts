// ============================================================================
// cloud-sync.ts — 世界套件跨设备持久化（酒馆聊天变量可选存档）
// 将 localStorage 中的世界套件数据安全打包到当前酒馆聊天变量 `_th_world_cloud_v1`
// （严格仅使用 type:'chat' 聊天变量，绝不触碰楼层 MVU stat_data，且自动排除 API Key 与超大图片）。
// ============================================================================
import { hasVariableApi, getTavernChatId, readChatVariableSlot, writeChatVariableSlot } from '../tavern-api';
import { readWorldRaw, readWorldJson, writeWorldJson, restoreWorldRaw, onWorldStorageWrite, getActiveChatSlotId } from './world-store';
import { MAP_LS_KEYS, currentMapChatSlot } from './map-store';

export const CLOUD_SLOT_KEY = '_th_world_cloud_v1';
const LS_CLOUD_PREFS = '_th_world_cloud_prefs_v1';
const MAX_KEY_CHARS = 220_000;   // 单键超过 ~220KB（通常是大图 base64）自动跳过，避免聊天文件膨胀
const MAX_TOTAL_CHARS = 1_500_000;

const EXCLUDED_KEYS = new Set([
  '_th_world_api_v1',
  '_th_world_api_active_v1',
  '_th_api_presets_v1',
  '_th_world_injectpersist_v1',
  '_th_world_injectledger_v1',
  '_th_world_evolution_snapshots_v1',
  '_th_world_evolution_staged_v1',
  '_th_world_evolution_locks_v1',
  '_th_world_evo_snapshots_v1',
  '_th_world_evo_staged_v1',
  '_th_world_evo_locks_v1',
  LS_CLOUD_PREFS,
]);

export type CloudArchivePayload = {
  version: 1;
  savedAt: number;
  chatId: string;
  keyCount: number;
  skippedOversize: string[];
  data: Record<string, string>;
};

export type CloudSyncPrefs = {
  autoSync: boolean;
  lastSavedAt?: number;
};

export function getCloudSyncPrefs(): CloudSyncPrefs {
  const raw = readWorldJson<Partial<CloudSyncPrefs> | null>(LS_CLOUD_PREFS, null);
  return {
    autoSync: !!raw?.autoSync,
    lastSavedAt: typeof raw?.lastSavedAt === 'number' ? raw.lastSavedAt : undefined,
  };
}

export function setCloudSyncPrefs(patch: Partial<CloudSyncPrefs>): CloudSyncPrefs {
  const next = { ...getCloudSyncPrefs(), ...patch };
  writeWorldJson(LS_CLOUD_PREFS, next);
  return next;
}

const SLOTTED_MAP_BASES: readonly string[] = [MAP_LS_KEYS.log, MAP_LS_KEYS.customNodes];

function isForeignMapSlotKey(rawKey: string, mapSlot: string): boolean {
  for (const base of SLOTTED_MAP_BASES) {
    if (rawKey.startsWith(`${base}::`)) {
      return !mapSlot || rawKey !== `${base}::${mapSlot}`;
    }
  }
  return false;
}

function normalizeMapLogicalKey(rawKey: string, mapSlot: string): string {
  for (const base of SLOTTED_MAP_BASES) {
    if (mapSlot && rawKey === `${base}::${mapSlot}`) return base;
  }
  return rawKey;
}

function resolveMapPhysicalKey(logicalKey: string, mapSlot: string): string {
  if (mapSlot && SLOTTED_MAP_BASES.includes(logicalKey)) return `${logicalKey}::${mapSlot}`;
  return logicalKey;
}

function isSyncableKey(key: string): boolean {
  if (EXCLUDED_KEYS.has(key) || key === '_th_world_legacy_owner_v1') return false;
  if (key.startsWith('_th_world_slot::')) return false;
  return key.startsWith('_th_world_') || key.startsWith('_th_map_') || key.startsWith('_th_prompt_composer_v2_') || key === '_th_nsfw_toggle_scope_v1';
}

export function inspectChatCloudArchive(): {
  available: boolean;
  exists: boolean;
  savedAt: number;
  keyCount: number;
  bytes: number;
  chatId: string;
  skippedCount: number;
} {
  const available = hasVariableApi();
  const chatId = getTavernChatId() || '';
  if (!available) return { available: false, exists: false, savedAt: 0, keyCount: 0, bytes: 0, chatId, skippedCount: 0 };
  const raw = readChatVariableSlot<Partial<CloudArchivePayload>>(CLOUD_SLOT_KEY);
  if (!raw || typeof raw !== 'object' || !raw.data || typeof raw.data !== 'object') {
    return { available: true, exists: false, savedAt: 0, keyCount: 0, bytes: 0, chatId, skippedCount: 0 };
  }
  const bytes = JSON.stringify(raw).length;
  return {
    available: true,
    exists: true,
    savedAt: Number(raw.savedAt) || 0,
    keyCount: Object.keys(raw.data).length,
    bytes,
    chatId: String(raw.chatId || chatId),
    skippedCount: Array.isArray(raw.skippedOversize) ? raw.skippedOversize.length : 0,
  };
}

export function saveWorldToChatCloud(expectedChatId?: string): { ok: boolean; keyCount: number; bytes: number; skippedOversize: string[]; message: string } {
  if (!hasVariableApi()) {
    return { ok: false, keyCount: 0, bytes: 0, skippedOversize: [], message: '当前环境不支持酒馆聊天变量接口' };
  }
  const currentChatId = getTavernChatId() || '';
  if (!currentChatId) {
    return { ok: false, keyCount: 0, bytes: 0, skippedOversize: [], message: '当前未检测到有效聊天 ID，已跳过云存档写入' };
  }
  if (expectedChatId && expectedChatId !== currentChatId) {
    return { ok: false, keyCount: 0, bytes: 0, skippedOversize: [], message: '聊天已切换，已取消旧聊天的云存档写入' };
  }
  const data: Record<string, string> = {};
  const skippedOversize: string[] = [];
  let totalChars = 0;

  const logicalKeys = new Set<string>();
  const activeSlot = getActiveChatSlotId();
  const mapSlot = currentMapChatSlot();
  const slotPrefix = activeSlot ? `_th_world_slot::${activeSlot}::` : '';
  for (let i = 0; i < localStorage.length; i++) {
    const rawKey = localStorage.key(i);
    if (!rawKey) continue;
    if (slotPrefix && rawKey.startsWith(slotPrefix)) {
      const logical = rawKey.slice(slotPrefix.length);
      if (isSyncableKey(logical)) logicalKeys.add(logical);
    } else if (isForeignMapSlotKey(rawKey, mapSlot)) {
      continue; // 严禁把其它聊天的分槽地图日志/自建节点打包进当前聊天云存档
    } else if (isSyncableKey(rawKey)) {
      logicalKeys.add(normalizeMapLogicalKey(rawKey, mapSlot));
    }
  }

  for (const k of logicalKeys) {
    let v: string | null | undefined;
    if (k.startsWith('_th_world_')) {
      v = readWorldRaw(k);
    } else if (SLOTTED_MAP_BASES.includes(k)) {
      const phys = resolveMapPhysicalKey(k, mapSlot);
      v = localStorage.getItem(phys) ?? localStorage.getItem(k);
    } else {
      v = localStorage.getItem(k);
    }
    if (v == null) continue;
    if (v.length > MAX_KEY_CHARS) {
      skippedOversize.push(k);
      continue;
    }
    if (totalChars + v.length > MAX_TOTAL_CHARS) {
      skippedOversize.push(k);
      continue;
    }
    data[k] = v;
    totalChars += v.length;
  }

  const keys = Object.keys(data);
  if (!keys.length) {
    return { ok: false, keyCount: 0, bytes: 0, skippedOversize, message: '本地暂无可同步的世界套件数据' };
  }
  const payload: CloudArchivePayload = {
    version: 1,
    savedAt: Date.now(),
    chatId: currentChatId,
    keyCount: keys.length,
    skippedOversize,
    data,
  };
  const ok = writeChatVariableSlot(CLOUD_SLOT_KEY, payload);
  if (!ok) {
    return { ok: false, keyCount: 0, bytes: 0, skippedOversize, message: '写入酒馆聊天变量失败' };
  }
  setCloudSyncPrefs({ lastSavedAt: payload.savedAt });
  const bytes = JSON.stringify(payload).length;
  const skipHint = skippedOversize.length ? `（已自动跳过 ${skippedOversize.length} 项超大图片键）` : '';
  return {
    ok: true,
    keyCount: keys.length,
    bytes,
    skippedOversize,
    message: `已保存 ${keys.length} 项数据到当前聊天存档（${(bytes / 1024).toFixed(1)} KB，不含 API Key）${skipHint}`,
  };
}

export function restoreWorldFromChatCloud(): { ok: boolean; count: number; message: string } {
  if (!hasVariableApi()) {
    return { ok: false, count: 0, message: '当前环境不支持酒馆聊天变量接口' };
  }
  const raw = readChatVariableSlot<Partial<CloudArchivePayload>>(CLOUD_SLOT_KEY);
  if (!raw || typeof raw !== 'object' || !raw.data || typeof raw.data !== 'object') {
    return { ok: false, count: 0, message: '当前聊天还没有云端世界存档' };
  }
  const mapSlot = currentMapChatSlot();
  // 过滤掉老存档里可能误带进来的他聊 _th_map_*::<otherSlot>，并把逻辑地图键映射回当前聊天的分槽物理键
  const entries = Object.entries(raw.data)
    .filter(([k, v]) => isSyncableKey(k) && typeof v === 'string' && !isForeignMapSlotKey(k, mapSlot))
    .map(([k, v]) => [resolveMapPhysicalKey(normalizeMapLogicalKey(k, mapSlot), mapSlot), v] as [string, string]);
  if (!entries.length) {
    return { ok: false, count: 0, message: '存档中没有可恢复的有效数据项' };
  }
  const snapshots: [string, string | null][] = [];
  try {
    for (const [k, v] of entries) {
      const prev = readWorldRaw(k);
      if (prev === undefined) throw new Error(`${k} 当前存储不可读`);
      snapshots.push([k, prev]);
      if (!restoreWorldRaw(k, v)) throw new Error(`${k} 写入失败`);
    }
    return { ok: true, count: entries.length, message: `已从当前聊天存档恢复 ${entries.length} 项世界数据，刷新应用后生效` };
  } catch (err) {
    for (const [k, prev] of snapshots.reverse()) {
      try { restoreWorldRaw(k, prev); } catch { /* ignore */ }
    }
    return { ok: false, count: 0, message: `恢复失败（已自动回滚）：${err instanceof Error ? err.message : String(err)}` };
  }
}

let _autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let _autoSyncChatId = '';
export function cancelAutoCloudSync(): void {
  if (_autoSyncTimer) {
    clearTimeout(_autoSyncTimer);
    _autoSyncTimer = null;
  }
  _autoSyncChatId = '';
}
export function scheduleAutoCloudSync(): void {
  if (!getCloudSyncPrefs().autoSync || !hasVariableApi()) return;
  const chatId = getTavernChatId() || '';
  if (!chatId) return;
  if (_autoSyncTimer) clearTimeout(_autoSyncTimer);
  _autoSyncChatId = chatId;
  _autoSyncTimer = setTimeout(() => {
    const targetChat = _autoSyncChatId;
    _autoSyncTimer = null;
    _autoSyncChatId = '';
    if (!targetChat || (getTavernChatId() || '') !== targetChat) return;
    try { saveWorldToChatCloud(targetChat); } catch { /* ignore */ }
  }, 8000);
}
try {
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', cancelAutoCloudSync);
  }
} catch { /* ignore */ }

// 监听任意世界数据落盘：若玩家启用了自动聊天存档，节流同步到当前酒馆聊天变量
onWorldStorageWrite((key) => {
  if (key === LS_CLOUD_PREFS || EXCLUDED_KEYS.has(key)) return;
  scheduleAutoCloudSync();
});

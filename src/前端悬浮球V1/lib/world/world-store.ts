import { thToast } from './ui-kit';
import { worldRuntime } from '../runtime-scope';
import { getTavernChatId } from '../tavern-api';

export function syncWorldAppView(appId: string, view: unknown): void {
  worldRuntime.syncView(appId, getTavernChatId() || 'unknown-chat', JSON.stringify(view));
}

// ==================== localStorage key 登记（全部 _th_world_*）====================
export const WORLD_LS_KEYS = {
  config: '_th_world_config_v1',          // 套件全局配置（本文件）
  wallet: '_th_world_wallet_v1',          // 统一世界总钱包与跨 App 账单流水（wallet-store.ts）
  contacts: '_th_world_contacts_v1',      // 联系人中心（contacts.ts）
  mofang: '_th_world_mofang_v1',          // 旧版数据，仅为存档导出兼容保留
  wechat: '_th_world_wechat_v1',          // 微信
  evolution: '_th_world_evolution_v1',    // 世界演化
  theater: '_th_world_theater_v1',        // 小剧场
  forum: '_th_world_forum_v1',            // 世界论坛
  weibo: '_th_world_weibo_v1',            // 微博
  tangxin: '_th_world_tangxin_v1',              // 蜜语
  call: '_th_world_call_v1',              // 通话
  bili: '_th_world_bili_v1',              // B站
  red: '_th_world_red_v1',                // 小红书
  cal: '_th_world_cal_v1',                // 日历
  diary: '_th_world_diary_v1',            // 日记
  browser: '_th_world_browser_v1',        // 浏览器
  taobao: '_th_world_taobao_v1',           // 淘宝
  meituan: '_th_world_meituan_v1',         // 美团
  fanfan: '_th_world_fanfan_v1',           // 饭饭·探店点评
  xmly: '_th_world_xmly_v1',               // 喜马拉雅·听书电台
  zui: '_th_world_zui_v1',                  // 最右·抽象UGC搞笑社区
  wkb: '_th_world_wkb_v1',                   // 工作台·通用AI造物机（模板/产物/设置，纯本地）
  places: '_th_world_places_v1',            // 地点簿（place-store.ts），导出/重置需纳入
  prompts: '_th_world_prompts_v1',        // 各 APP 提示词模板覆盖（world-prompts.ts）
  theaterCfg: '_th_world_theater_cfg_v1', // 小剧场独立配置（theater-store.ts）
  wstate: '_th_world_wstate_v1',          // 结构化世界态（演化双模式，world-state-store.ts）
  wstateCfg: '_th_world_wstate_config_v1', // 世界态独立配置（world-state-store.ts）
  wbsync: '_th_world_wbsync_v1',          // 各 APP 世界书注入配置（wb-sync.ts）
  apiplan: '_th_world_apiplan_v1',        // 各 APP API 利用配置（api-plan.ts）
  api: '_th_world_api_v1',                // 套件独立 API 预设列表（world-api.ts）
  apiActive: '_th_world_api_active_v1',   // 套件活动 API 预设名
  readcfg: '_th_world_read_v1',           // 套件读取管理（全局默认+每app覆盖，read-config.ts）
  injectsel: '_th_world_injectsel_v1',    // 各 app 注入片段选择/方式（inject-plan.ts）
  injectstash: '_th_world_injectstash_v1', // 各 app 注入暂存夹（界面「加入注入」汇总，inject-plan.ts）
  injectcustom: '_th_world_injectcustom_v1', // 各 app 自定义自由注入片段（玩家手写，inject-plan.ts）
  injectpersist: '_th_world_injectpersist_v1', // 主聊·持续挂载项（按 chatId 隔离，inject-plan.ts）
  injectledger: '_th_world_injectledger_v1', // 楼层嵌入账本（记录在哪一层插入了什么，inject-plan.ts）
  memAppCfg: '_th_world_memappcfg_v1',     // 各 app 记忆总结画像玩家覆盖（memory.ts）
  catwb: '_th_world_catwb_v1',             // 各 app 分类提示词绑定的世界书条目
  // 记忆中心（memory.ts）：会话索引 + 每会话一个记忆 blob（四层）。
  memIndex: '_th_world_mem_index_v1',     // 会话索引（枚举/分组用）
  memPrefix: '_th_world_mem_',            // 每会话记忆 blob：_th_world_mem_<sessionId>（前缀也覆盖 memIndex 本身）
  // 角色记忆池（memory.ts）：按 contactId 的跨 app 共享记忆体 + 池索引。
  poolIndex: '_th_world_pool_index_v1',   // 角色池索引（枚举/分组用）
  poolPrefix: '_th_world_pool_',          // 每角色池 blob：_th_world_pool_<contactId>（前缀也覆盖 poolIndex）
  evoSnapshots: '_th_world_evolution_snapshots_v1', // 世界演化快照（evolution-snapshot.ts）
  evoStaged: '_th_world_evolution_staged_v1',       // 世界演化暂存候选
  evoLocks: '_th_world_evolution_locks_v1',         // 世界演化角色锁
  ledger: '_th_world_ledger_v1',                    // 时间暗账与风物冷知识（world-ledger-store.ts）
} as const;

// ==================== 套件全局配置 ====================
export type ComfyUiConfig = {
  enabled: boolean;        // 是否启用文生图（默认关，降级占位）
  url: string;             // comfyui 地址，默认 http://127.0.0.1:8188
  workflowJson: string;    // 工作流模板（JSON 文本，占位符 {{prompt}}），空则不出图
};
// 固定三层压缩（近期→中期→远期）。触发主尺为「累积字数」，条数作保底副尺（先到为准），
//   因不同 app 单条信息量差异极大（微信一句 vs 糖心一大段）。
export type MemoryConfig = {
  // —— 小结触发（原始 raw → 近期）：字数为主尺 + 条数保底，先到为准 ——
  charThreshold: number;   // 累积字数触发一次小结（新主尺，各 app 按体量定制，默认 5000）
  shortThreshold: number;  // 条数保底副尺：攒够 N 条也触发（默认 30；仍兼容旧字段名）
  // —— 逐层归纳阈值 ——
  midThreshold: number;    // 近期→中期：每 N 条近期归纳为一条中期（默认 5，兼容旧 longThreshold）
  farThreshold: number;    // 中期→远期：每 N 条中期并入远期主线（默认 4）
  longThreshold: number;   // 【兼容保留】旧「短期→长期」阈值；迁移后等同 midThreshold，勿再直接用
  // —— 注入携带 ——
  recentRawCount: number;  // 注入时附带的「最近原始对话」条数（默认 6）
  recentShortCount: number;// 【兼容保留】三层全带后仅作软上限参考（默认 3）
  // —— 三层压缩产物字数上限（写进三条压缩提示词，玩家可改）——
  recentCap: number;       // 近期小结 ≤ 字数（默认 400，细节丰富）
  midCap: number;          // 中期归纳 ≤ 字数（默认 600，脉络）
  farCap: number;          // 远期主线 ≤ 字数（默认 1000，只留经久事实与走向）
};
// 全局图片描述字数范围（玩家自定义 sceneDesc/coverDesc 等图片中文描述的篇幅）。
export type ImageDescConfig = {
  minWords: number;        // 图片描述下限字数（默认 20）
  maxWords: number;        // 图片描述上限字数（默认 60）
};
// 全局互动用户性别设置（同步到全部 app 的人物/路人生成）。本卡世界观默认全女性（百合GL），但玩家可全局覆盖。
export type GenderMode = 'allFemale' | 'allMale' | 'ratio' | 'custom';
export type GenderConfig = {
  mode: GenderMode;        // 全女 / 全男 / 男女比例 / 自定义
  malePercent: number;     // mode='ratio' 时男性占比 0-100（女性=100-该值）
  customText: string;      // mode='custom' 时玩家自定义的性别生态描述（直接进提示词）
};
export type SnapDockMode = 'hover' | 'qr' | 'message';
export type WorldConfig = {
  comfyui: ComfyUiConfig;
  memory: MemoryConfig;
  imageDesc: ImageDescConfig;
  gender: GenderConfig;
  theme: string;           // 外壳主题（平板机身 + 背景 + 桌面壁纸），默认 'candy'
  customWallpaper: string; // 可选：自定义桌面壁纸（URL 或压缩 data:image/*），空=默认壁纸
  ballSkin: string;        // 桌面悬浮球皮肤（crystal/ink/glass），默认 'crystal'
  fabBallVisible: boolean; // 是否显示桌面悬浮球（默认 false=隐藏，统一走正文最后一楼快捷栏）
  snapDock: SnapDockMode;  // 世界速览卡显示位置（hover=悬浮球悬停 / qr=QR栏 / message=正文最后一楼）
  snapInlineOpen: boolean; // 正文最后一楼固定显示时的展开/收起记忆（默认 true=展开）
  autoStop: boolean;       // 全局急停：为 true 时所有 app 的「每 N 楼自动…」一律不触发（总闸）
  worldLiveContextOn?: boolean; // 全生态活态摘要桥：默认开启，让全部世界应用零额外费用自然感知世界演化
};

export const DEFAULT_WORLD_CONFIG: WorldConfig = {
  comfyui: { enabled: false, url: 'http://127.0.0.1:8188', workflowJson: '' },
  memory: {
    charThreshold: 5000, shortThreshold: 30,
    midThreshold: 5, farThreshold: 4, longThreshold: 5,
    recentRawCount: 6, recentShortCount: 3,
    recentCap: 400, midCap: 600, farCap: 1000,
  },
  imageDesc: { minWords: 20, maxWords: 60 },
  gender: { mode: 'allFemale', malePercent: 50, customText: '' },
  theme: 'candy',
  customWallpaper: '',
  ballSkin: 'crystal',
  fabBallVisible: false,
  snapDock: 'message',
  snapInlineOpen: true,
  autoStop: false,
  worldLiveContextOn: true,
};

// ==================== 通用 JSON 读写（_th_world_* · 偏好全局共享 / 剧情存档按聊天 ID 隔离）====================
// 按原始字符串 memo：同物理 key 未变则复用已 parse 对象，跨窗口天然正确（父窗口改 raw 即失效）。
// 不变式：调用方「改了就写」——读出的对象是共享引用，改了不写会污染后续读。
const CHAT_SLOT_PREFIX = '_th_world_slot::';
const LEGACY_OWNER_KEY = '_th_world_legacy_owner_v1';

// 全局偏好类键（跨角色卡共享：API、主题、提示词、生态、云同步配置等）
const GLOBAL_PREF_KEYS = new Set<string>([
  WORLD_LS_KEYS.config,
  WORLD_LS_KEYS.prompts,
  WORLD_LS_KEYS.theaterCfg,
  WORLD_LS_KEYS.wstateCfg,
  WORLD_LS_KEYS.wbsync,
  WORLD_LS_KEYS.apiplan,
  WORLD_LS_KEYS.api,
  WORLD_LS_KEYS.apiActive,
  WORLD_LS_KEYS.readcfg,
  WORLD_LS_KEYS.memAppCfg,
  WORLD_LS_KEYS.catwb,
  WORLD_LS_KEYS.injectpersist, // 内部已按 chatId 隔离
  WORLD_LS_KEYS.injectledger,  // 内部已按 chatId 隔离
  WORLD_LS_KEYS.evoSnapshots,  // 演化快照事务器按物理键直接校验
  WORLD_LS_KEYS.evoStaged,
  WORLD_LS_KEYS.evoLocks,
  '_th_world_api_tiers_v1',
  '_th_world_pack_v1',
  '_th_world_eco_v1',
  '_th_world_backfeed_pref_v1',
  '_th_world_cloud_prefs_v1',
  '_th_world_pulse_cfg_v1',
  '_th_world_auto_v1',
  '_th_world_wallet_sync_v1',
  '_th_world_clock_sync_v1',
  '_th_world_promptwb_v1',
  '_th_world_promptflags_v1',
  '_th_world_qualitycustom_v1',
  '_th_world_evo_config_v1',
  LEGACY_OWNER_KEY,
]);

export function isChatScopedWorldKey(key: string): boolean {
  if (!key || !key.startsWith('_th_world_')) return false;
  if (key.startsWith(CHAT_SLOT_PREFIX)) return false;
  return !GLOBAL_PREF_KEYS.has(key);
}

function hashChatSlot(chatId: string): string {
  let h = 2166136261;
  for (let i = 0; i < chatId.length; i++) {
    h ^= chatId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 's' + (h >>> 0).toString(36);
}

export function getActiveChatSlotId(): string {
  try {
    const cid = String(getTavernChatId() || '').trim();
    return cid ? hashChatSlot(cid) : '';
  } catch {
    return '';
  }
}

function resolvePhysicalKey(key: string, forWrite = false): string {
  if (!isChatScopedWorldKey(key)) return key;
  const slot = getActiveChatSlotId();
  if (!slot) return key;
  try {
    let owner = localStorage.getItem(LEGACY_OWNER_KEY);
    if (!owner) {
      // 首个聊天认领原有平铺键（零迁移成本、完全向后兼容既有存档）；切到任意其他角色卡/聊天即自动分配独立隔离槽
      try { localStorage.setItem(LEGACY_OWNER_KEY, slot); } catch { /* ignore */ }
      owner = slot;
    }
    if (owner === slot) return key;
  } catch {
    return key;
  }
  void forWrite;
  return `${CHAT_SLOT_PREFIX}${slot}::${key}`;
}

const _rwJsonMemo = new Map<string, { raw: string; val: unknown }>();
const _rwPending = new Map<string, { raw: string; baseRaw: string | null; conflictRaw?: string | null; val: unknown }>();
const _rwWriteFailures = new Set<string>();
export function getWorldStorageLedger(): { key: string; scope: string; pending: boolean; conflict: boolean; readable: boolean }[] {
  const keys = new Set<string>(Object.values(WORLD_LS_KEYS).filter(key => !key.endsWith('_')));
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('_th_world_') && !key.startsWith(CHAT_SLOT_PREFIX) && key !== LEGACY_OWNER_KEY) keys.add(key);
    }
  } catch { /* unreadable keys remain visible */ }
  const activeSlot = getActiveChatSlotId();
  return [...keys].sort().map(key => {
    const pkey = resolvePhysicalKey(key);
    const raw = readWorldRaw(key), draft = _rwPending.get(pkey) || _rwPending.get(key);
    const scope = activeSlot && isChatScopedWorldKey(key) ? '当前聊天独立存档槽（防切卡串档）' : '当前浏览器源 · 跨聊天共享';
    return { key, scope, pending: !!draft, conflict: !!draft && raw !== undefined && raw !== draft.baseRaw && raw !== draft.raw, readable: raw !== undefined };
  });
}
export function resolveWorldWrite(key: string, choice: 'reload' | 'overwrite' | 'retry'): boolean {
  const pkey = resolvePhysicalKey(key);
  const pending = _rwPending.get(pkey) || _rwPending.get(key);
  if (!pending) return true;
  const raw = readWorldRaw(key);
  if (raw === undefined) return false;
  if (choice === 'reload') return restoreWorldRaw(key, raw);
  if (choice === 'retry' && raw !== pending.baseRaw && raw !== pending.raw) return false;
  _rwPending.delete(pkey);
  _rwPending.delete(key);
  _rwJsonMemo.delete(pkey);
  _rwJsonMemo.delete(key);
  return writeWorldJson(key, pending.val);
}
function readPhysicalRaw(pkey: string): string | null | undefined {
  try { return localStorage.getItem(pkey); } catch (e) { void e; return undefined; }
}
export function readWorldRaw(key: string): string | null | undefined {
  return readPhysicalRaw(resolvePhysicalKey(key));
}
export function hasPendingWorldWrite(key: string): boolean {
  const pkey = resolvePhysicalKey(key);
  return _rwPending.has(pkey) || _rwPending.has(key);
}
export function restoreWorldRaw(key: string, raw: string | null): boolean {
  const pkey = typeof resolvePhysicalKey === 'function' ? resolvePhysicalKey(key, true) : key;
  try {
    if (localStorage.getItem(pkey) !== raw) {
      if (raw === null) localStorage.removeItem(pkey); else localStorage.setItem(pkey, raw);
    }
    if (localStorage.getItem(pkey) !== raw) return false;
    _rwPending.delete(pkey);
    _rwPending.delete(key);
    _rwJsonMemo.delete(pkey);
    _rwJsonMemo.delete(key);
    _rwWriteFailures.delete(pkey);
    _rwWriteFailures.delete(key);
    if (key === WORLD_LS_KEYS.config) { _configCache = null; _configRaw = undefined; }
    return true;
  } catch { return false; }
}
export function readWorldJson<T>(key: string, fallback: T): T {
  const pkey = resolvePhysicalKey(key);
  try {
    const raw = readPhysicalRaw(pkey);
    if (raw === undefined) return (_rwPending.get(pkey)?.val as T | undefined) ?? (_rwJsonMemo.get(pkey)?.val as T | undefined) ?? fallback;
    const pending = _rwPending.get(pkey);
    if (pending && pending.raw === raw) {
      _rwPending.delete(pkey);
      _rwWriteFailures.delete(pkey);
    } else if (pending) {
      // 本页未保存修改继续优先；若其他窗口另有写入则显式告警。
      if (pending.baseRaw !== raw && pending.conflictRaw !== raw) {
        pending.conflictRaw = raw;
        thToast('其他页面也修改了这份资料；草稿已保留，请到设置的数据管理选择重读或明确覆盖。', 'warn');
      }
      return pending.val as T;
    }
    if (raw == null) return fallback;
    const hit = _rwJsonMemo.get(pkey);
    if (hit && hit.raw === raw) return hit.val as T;
    const parsed = JSON.parse(raw);
    const val = (parsed ?? fallback) as T;
    _rwJsonMemo.set(pkey, { raw, val });
    return val;
  } catch (e) { void e; return (_rwPending.get(pkey)?.val as T | undefined) ?? fallback; }
}
const _writeListeners = new Set<(key: string) => void>();
export function onWorldStorageWrite(cb: (key: string) => void): () => void {
  _writeListeners.add(cb);
  return () => { _writeListeners.delete(cb); };
}

export function writeWorldJson(key: string, value: unknown): boolean {
  const pkey = resolvePhysicalKey(key, true);
  let raw: string | undefined;
  const previousPending = _rwPending.get(pkey);
  const baseRaw = previousPending
    ? previousPending.baseRaw
    : (_rwJsonMemo.get(pkey)?.raw ?? readPhysicalRaw(pkey) ?? null);
  try {
    raw = JSON.stringify(value);
    if (raw === undefined) throw new TypeError('JSON.stringify returned undefined');
  } catch (e) {
    console.error('[前端悬浮球V1] 世界数据序列化失败：', e);
    _rwPending.set(pkey, { raw: '', baseRaw, val: value });
    if (!_rwWriteFailures.has(pkey)) { _rwWriteFailures.add(pkey); thToast('本次修改未保存到浏览器存储，当前页面内仍保留；请稍后重试。', 'error'); }
    return false;
  }
  try {
    localStorage.setItem(pkey, raw);
    if (localStorage.getItem(pkey) !== raw) throw new Error('存储回读不一致');
    _rwPending.delete(pkey);
    _rwWriteFailures.delete(pkey);
    _rwJsonMemo.set(pkey, { raw, val: value });
    _writeListeners.forEach(cb => { try { cb(key); } catch (e) { void e; } });
    return true;
  } catch (e) {
    console.error('[前端悬浮球V1] 世界数据保存失败：', e);
    _rwPending.set(pkey, { raw, baseRaw, val: value });
    _rwJsonMemo.delete(pkey);
    if (!_rwWriteFailures.has(pkey)) { _rwWriteFailures.add(pkey); thToast('本次修改未保存到浏览器存储，当前页面内仍保留；请稍后重试。', 'error'); }
    return false;
  }
}

// ==================== 套件配置读写 ====================
let _configCache: WorldConfig | null = null;
let _configRaw: string | null | undefined = null;
export function getWorldConfig(): WorldConfig {
  const raw = readWorldRaw(WORLD_LS_KEYS.config);
  const pending = hasPendingWorldWrite(WORLD_LS_KEYS.config);
  if (raw === undefined && _configCache) return _configCache;
  if (_configCache && !pending && raw === _configRaw) return _configCache;
  const parsed = readWorldJson<Partial<WorldConfig>>(WORLD_LS_KEYS.config, {});
  _configRaw = pending ? undefined : raw;
  // 与默认值深合并，缺字段用默认补齐（向后兼容新增字段）
  _configCache = {
    comfyui: { ...DEFAULT_WORLD_CONFIG.comfyui, ...(parsed.comfyui || {}) },
    memory: { ...DEFAULT_WORLD_CONFIG.memory, ...(parsed.memory || {}) },
    imageDesc: { ...DEFAULT_WORLD_CONFIG.imageDesc, ...(parsed.imageDesc || {}) },
    gender: { ...DEFAULT_WORLD_CONFIG.gender, ...(parsed.gender || {}) },
    theme: (() => {
      const t = parsed.theme || DEFAULT_WORLD_CONFIG.theme;
      if (t === 'ink' || t === 'aurora') return 'candy';
      if (t === 'sakura') return 'lavender';
      return t;
    })(),
    customWallpaper: typeof parsed.customWallpaper === 'string' ? parsed.customWallpaper.trim() : '',
    ballSkin: parsed.ballSkin || DEFAULT_WORLD_CONFIG.ballSkin,
    fabBallVisible: typeof parsed.fabBallVisible === 'boolean' ? parsed.fabBallVisible : DEFAULT_WORLD_CONFIG.fabBallVisible,
    snapDock: parsed.snapDock === 'qr' || parsed.snapDock === 'message' || parsed.snapDock === 'hover' ? parsed.snapDock : DEFAULT_WORLD_CONFIG.snapDock,
    snapInlineOpen: typeof parsed.snapInlineOpen === 'boolean' ? parsed.snapInlineOpen : DEFAULT_WORLD_CONFIG.snapInlineOpen,
    autoStop: parsed.autoStop ?? DEFAULT_WORLD_CONFIG.autoStop,
    worldLiveContextOn: parsed.worldLiveContextOn ?? DEFAULT_WORLD_CONFIG.worldLiveContextOn,
  };
  return _configCache;
}
export function saveWorldConfig(patch: Partial<WorldConfig>): WorldConfig {
  const cur = getWorldConfig();
  const next: WorldConfig = {
    comfyui: { ...cur.comfyui, ...(patch.comfyui || {}) },
    memory: { ...cur.memory, ...(patch.memory || {}) },
    imageDesc: { ...cur.imageDesc, ...(patch.imageDesc || {}) },
    gender: { ...cur.gender, ...(patch.gender || {}) },
    theme: patch.theme ?? cur.theme,
    customWallpaper: patch.customWallpaper !== undefined ? String(patch.customWallpaper || '').trim() : cur.customWallpaper,
    ballSkin: patch.ballSkin ?? cur.ballSkin,
    fabBallVisible: typeof patch.fabBallVisible === 'boolean' ? patch.fabBallVisible : cur.fabBallVisible,
    snapDock: patch.snapDock === 'qr' || patch.snapDock === 'message' || patch.snapDock === 'hover' ? patch.snapDock : cur.snapDock,
    snapInlineOpen: typeof patch.snapInlineOpen === 'boolean' ? patch.snapInlineOpen : cur.snapInlineOpen,
    autoStop: patch.autoStop ?? cur.autoStop,
    worldLiveContextOn: patch.worldLiveContextOn ?? cur.worldLiveContextOn,
  };
  _configCache = next;
  if (writeWorldJson(WORLD_LS_KEYS.config, next)) _configRaw = readWorldRaw(WORLD_LS_KEYS.config);
  return next;
}

// ==================== APP 注册表（自注册，桌面壳只读）====================
export type WorldAppDef = {
  id: string;              // 唯一 id，如 'wechat'
  name: string;            // 桌面显示名
  icon: string;            // fa 类名（经 stripFa → lucide）
  accent?: string;         // 图标底色（CSS 颜色/渐变），默认糖果粉
  order?: number;          // 桌面排序（小在前），默认 100
  open: () => void;        // 进入 APP 视图（桌面用 replace 切换，不堆叠 modal）
  unread?: () => number;   // 可选：返回该 app 的未读数（桌面图标红点 + 状态栏聚合用）；0/缺省=无红点
  wbKeys?: () => string[]; // 可选，返回本 app 当前绑定的世界书条目 key 列表；提供后 chatGenerate 会集中注入
};
const _appRegistry = new Map<string, WorldAppDef>();
let _onAppOpen: (id: string) => void = () => undefined;
export function setWorldAppOpenHandler(handler: (id: string) => void): void { _onAppOpen = handler; }
// 绑定世界书取值器待转交缓冲——若 registerWorldApp 早于 ai-chat 的 window 桥挂载，先缓冲，稍后 flush。
const _pendingWbKeyGetters: { id: string; getter: () => string[] }[] = [];
function flushWbKeyGetters(): void {
  try {
    const bridge = (window as any).__th_world_ai_chat__;
    if (!bridge?.registerAppWbKeys) return;
    while (_pendingWbKeyGetters.length) { const g = _pendingWbKeyGetters.shift()!; try { bridge.registerAppWbKeys(g.id, g.getter); } catch (e) { void e; } }
  } catch (e) { void e; }
}
export function registerWorldApp(def: WorldAppDef): void {
  _appRegistry.set(def.id, { ...def, open: () => {
    _onAppOpen(def.id);
    def.open();
  } });
  // 把本 app 的「绑定世界书条目取值器」转交给 ai-chat 的集中注入登记（window 桥，避免与 ai-chat 循环 import）。
  if (def.wbKeys) {
    _pendingWbKeyGetters.push({ id: def.id, getter: def.wbKeys });
    flushWbKeyGetters();
    // 桥尚未挂载则下一 tick 再试（ai-chat 模块 eval 完就会有）。
    if (_pendingWbKeyGetters.length) { try { setTimeout(flushWbKeyGetters, 0); } catch (e) { void e; } }
  }
}
export function getWorldApps(): WorldAppDef[] {
  return [..._appRegistry.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}
export function getWorldApp(id: string): WorldAppDef | undefined {
  return _appRegistry.get(id);
}

const FLOOR_MARKS_KEY = '_th_world_floor_marks_v1';

/** 读取当前聊天隔离的自动触发楼层水位（首次/首聊平滑回退 legacyFallback，非首聊独立从 0 起步） */
export function readChatFloorMark(name: string, legacyFallback = 0): number {
  const m = readWorldJson<Record<string, number>>(FLOOR_MARKS_KEY, {});
  if (typeof m[name] === 'number' && Number.isFinite(m[name])) return m[name];
  return resolvePhysicalKey(FLOOR_MARKS_KEY) === FLOOR_MARKS_KEY ? (Number(legacyFallback) || 0) : 0;
}

/** 写入当前聊天隔离的自动触发楼层水位 */
export function writeChatFloorMark(name: string, floor: number): void {
  const m = readWorldJson<Record<string, number>>(FLOOR_MARKS_KEY, {});
  m[name] = Math.max(0, Math.floor(Number(floor) || 0));
  writeWorldJson(FLOOR_MARKS_KEY, m);
}

/** 计算距上次自动触发经过的楼层差（若发生删楼/回退导致 curFloor < lastFloor，按 curFloor 恢复节拍） */
export function floorDeltaSince(curFloor: number, lastFloor: number): number {
  if (!Number.isFinite(curFloor) || curFloor <= 0) return 0;
  const last = Number.isFinite(lastFloor) && lastFloor > 0 ? lastFloor : 0;
  return curFloor < last ? curFloor : (curFloor - last);
}

// ==================== 整包导出 key 汇总 ====================
// 返回所有应纳入整包导出的 _th_world_* key（固定 key + 按前缀扫描出的记忆/分槽/地图键）。
export function getWorldStorageKeys(): string[] {
  const keys: string[] = [WORLD_LS_KEYS.config, WORLD_LS_KEYS.wallet, WORLD_LS_KEYS.contacts, WORLD_LS_KEYS.wechat, WORLD_LS_KEYS.evolution, WORLD_LS_KEYS.evoSnapshots, WORLD_LS_KEYS.evoStaged, WORLD_LS_KEYS.evoLocks, WORLD_LS_KEYS.ledger, WORLD_LS_KEYS.theater, WORLD_LS_KEYS.theaterCfg, WORLD_LS_KEYS.forum, WORLD_LS_KEYS.weibo, WORLD_LS_KEYS.tangxin, WORLD_LS_KEYS.mofang, WORLD_LS_KEYS.call, WORLD_LS_KEYS.bili, WORLD_LS_KEYS.red, WORLD_LS_KEYS.cal, WORLD_LS_KEYS.diary, WORLD_LS_KEYS.browser, WORLD_LS_KEYS.taobao, WORLD_LS_KEYS.meituan, WORLD_LS_KEYS.fanfan, WORLD_LS_KEYS.xmly, WORLD_LS_KEYS.zui, WORLD_LS_KEYS.places, WORLD_LS_KEYS.prompts, WORLD_LS_KEYS.wstate, WORLD_LS_KEYS.wstateCfg, WORLD_LS_KEYS.wbsync, WORLD_LS_KEYS.apiplan, WORLD_LS_KEYS.api, WORLD_LS_KEYS.apiActive, WORLD_LS_KEYS.readcfg, WORLD_LS_KEYS.injectsel, WORLD_LS_KEYS.injectstash, WORLD_LS_KEYS.injectcustom, WORLD_LS_KEYS.injectpersist, WORLD_LS_KEYS.injectledger, WORLD_LS_KEYS.memAppCfg, WORLD_LS_KEYS.catwb, WORLD_LS_KEYS.wkb, '_th_world_promptwb_v1', '_th_world_promptflags_v1', '_th_world_qualitycustom_v1', '_th_world_writer_persona_v1', '_th_world_evo_config_v1', '_th_world_clock_v1', '_th_world_pack_v1', '_th_world_pulse_cfg_v1', '_th_world_pulse_reports_v1', '_th_world_theater_custom_v1', FLOOR_MARKS_KEY, '_th_world_api_tiers_v1', '_th_world_mem_provenance_v1', '_th_map_custom_nodes_v1', '_th_world_cijian_v2_seed_v1', '_th_world_backfeed_pref_v1', '_th_world_cloud_prefs_v1', '_th_world_auto_v1', '_th_world_eco_v1', '_th_nsfw_toggle_scope_v1'];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      // 记忆中心：会话索引 + 每会话 blob 都以 memPrefix 开头，一并纳入
      if (k.startsWith(WORLD_LS_KEYS.memPrefix)) keys.push(k);
      // 角色记忆池：池索引 + 每角色池 blob 都以 poolPrefix 开头，一并纳入
      else if (k.startsWith(WORLD_LS_KEYS.poolPrefix)) keys.push(k);
      // 非首聊分槽数据（含分槽记忆/角色池/各应用存档）与分槽地图日志/自建节点一并纳入整包导出
      else if (k.startsWith(CHAT_SLOT_PREFIX) || k.startsWith('_th_map_log_v1::') || k.startsWith('_th_map_custom_nodes_v1::')) keys.push(k);
    }
  } catch (e) { void e; }
  return keys;
}

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_store__ = { getWorldConfig, saveWorldConfig, getWorldApps, getWorldStorageKeys, WORLD_LS_KEYS };
} catch (e) { void e; }

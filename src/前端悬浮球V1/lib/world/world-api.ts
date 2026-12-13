import { readWorldJson, writeWorldJson } from './world-store';
import { getRoot } from '../tavern-api';

export type SamplingVal = 'same_as_preset' | 'unset' | number;
export type WireSchemaMode = 'auto' | 'strict' | 'off';
export type ReasoningEffortVal = '' | 'low' | 'medium' | 'high';
export type WorldApiPreset = {
  name: string;
  source: string;          // API 源，默认 openai
  apiurl: string;
  key: string;
  model: string;
  temperature: SamplingVal;
  max_tokens: SamplingVal;
  top_p: SamplingVal;
  frequency_penalty: SamplingVal;
  presence_penalty: SamplingVal;
  top_k: SamplingVal;
  proxy_preset?: string;
  wire_schema_mode?: WireSchemaMode;
  reasoning_effort?: ReasoningEffortVal;
  thinking_budget?: 'unset' | number;
  timeout_sec?: number;
  custom_include_body?: string;
};

const LS_PRESETS = '_th_world_api_v1';
const LS_ACTIVE = '_th_world_api_active_v1';
const LS_TIERS = '_th_world_api_tiers_v1';

export type WorldApiTiers = {
  /** 核心演绎（演化 / 世界态 / 日记 / 小剧场 / 微信通话 / 世界脉搏） */
  core: string;
  /** 轻快社区（微博 / 小红书 / 论坛 / B站 / 最右 / 浏览器 / 全网联动等） */
  fast: string;
  /** 提取压缩（记忆小结 / 摘要 / 共识提取） */
  extract: string;
};
export const DEFAULT_WORLD_API_TIERS: WorldApiTiers = { core: '', fast: '', extract: '' };

export function getWorldApiTiers(): WorldApiTiers {
  const raw = readWorldJson<Partial<WorldApiTiers>>(LS_TIERS, {});
  return {
    core: typeof raw?.core === 'string' ? raw.core.trim() : '',
    fast: typeof raw?.fast === 'string' ? raw.fast.trim() : '',
    extract: typeof raw?.extract === 'string' ? raw.extract.trim() : '',
  };
}
export function saveWorldApiTiers(patch: Partial<WorldApiTiers>): WorldApiTiers {
  const next = { ...getWorldApiTiers(), ...patch };
  writeWorldJson(LS_TIERS, next);
  return next;
}
export function resolveTierPresetName(actionId?: string): string {
  if (!actionId) return '';
  const tiers = getWorldApiTiers();
  if (!tiers.core && !tiers.fast && !tiers.extract) return '';
  const id = actionId.trim().toLowerCase();
  if (
    id === 'internal.memory.summary' ||
    id === 'diary.digest' ||
    id === 'browser.summary' ||
    id === 'forum.consensus' ||
    id === 'wechat.loadcontacts' ||
    id === 'wechat.walleteval' ||
    id === 'cal.festival'
  ) {
    return tiers.extract || '';
  }
  const app = id.split('.')[0];
  if (['evolution', 'wstate', 'wplace', 'diary', 'theater', 'wechat', 'call', 'world'].includes(app)) {
    return tiers.core || '';
  }
  return tiers.fast || '';
}

export const DEFAULT_WORLD_API_PRESET: WorldApiPreset = {
  name: '默认', source: 'openai', apiurl: '', key: '', model: '',
  temperature: 'same_as_preset', max_tokens: 'same_as_preset', top_p: 'same_as_preset',
  frequency_penalty: 'same_as_preset', presence_penalty: 'same_as_preset', top_k: 'same_as_preset',
};

// ==================== 持久化 ====================
export function getWorldApiPresets(): WorldApiPreset[] {
  const arr = readWorldJson<WorldApiPreset[]>(LS_PRESETS, []);
  if (!Array.isArray(arr) || !arr.length) return [{ ...DEFAULT_WORLD_API_PRESET }];
  return arr;
}
let _syncingApiPool = false;
function mirrorWorldPresetsToMain(list: WorldApiPreset[]): void {
  if (_syncingApiPool) return;
  _syncingApiPool = true;
  try {
    const raw = localStorage.getItem('_th_api_presets_v1');
    const existing: any[] = raw ? JSON.parse(raw) : [];
    const byName = new Map<string, any>();
    if (Array.isArray(existing)) for (const p of existing) if (p?.name) byName.set(p.name, p);
    const worldNames = new Set(list.map(p => p.name));
    const mainOnly = Array.isArray(existing) ? existing.filter(p => p?.name && !worldNames.has(p.name)) : [];
    const merged = [
      ...list.map(p => {
        const prev = byName.get(p.name);
        return {
          ...p,
          should_stream: typeof prev?.should_stream === 'boolean' ? prev.should_stream : false,
        };
      }),
      ...mainOnly,
    ];
    localStorage.setItem('_th_api_presets_v1', JSON.stringify(merged));
  } catch { /* ignore */ } finally { _syncingApiPool = false; }
}

export function saveWorldApiPresets(arr: WorldApiPreset[]): void {
  const next = arr.length ? arr : [{ ...DEFAULT_WORLD_API_PRESET }];
  writeWorldJson(LS_PRESETS, next);
  mirrorWorldPresetsToMain(next);
}
export function getActiveWorldApiName(): string {
  const raw = readWorldJson<string>(LS_ACTIVE, '');
  const list = getWorldApiPresets();
  if (raw && list.some(p => p.name === raw)) return raw;
  try {
    const mainActive = localStorage.getItem('_th_api_active_v1') || '';
    if (mainActive && list.some(p => p.name === mainActive)) return mainActive;
  } catch { /* ignore */ }
  return list[0]?.name || '默认';
}
export function setActiveWorldApiName(name: string): void {
  writeWorldJson(LS_ACTIVE, name);
  if (_syncingApiPool) return;
  _syncingApiPool = true;
  try {
    localStorage.setItem('_th_api_active_v1', name);
  } catch { /* ignore */ } finally { _syncingApiPool = false; }
}
export function getActiveWorldApiPreset(): WorldApiPreset | null {
  const list = getWorldApiPresets();
  return list.find(p => p.name === getActiveWorldApiName()) || list[0] || null;
}
export function getWorldApiPreset(name: string): WorldApiPreset | null {
  return getWorldApiPresets().find(p => p.name === name) || null;
}
// 套件预设名列表（供各 app 的 API 下拉用，取代旧的状态栏 getApiPresetNames）
export function getWorldApiPresetNames(): string[] {
  return getWorldApiPresets().map(p => p.name);
}

// 增/删/重命名/更新单条（UI 用）。返回最新列表。
export function upsertWorldApiPreset(p: WorldApiPreset, originalName?: string): WorldApiPreset[] {
  const wasActive = Boolean(originalName && originalName !== p.name && getActiveWorldApiName() === originalName);
  const list = getWorldApiPresets();
  const key = originalName || p.name;
  const i = list.findIndex(x => x.name === key);
  if (i >= 0) list[i] = p; else list.push(p);
  saveWorldApiPresets(list);
  if (wasActive) setActiveWorldApiName(p.name);
  return list;
}
export function deleteWorldApiPreset(name: string): WorldApiPreset[] {
  const wasActive = getActiveWorldApiName() === name;
  let list = getWorldApiPresets().filter(p => p.name !== name);
  if (!list.length) list = [{ ...DEFAULT_WORLD_API_PRESET }];
  saveWorldApiPresets(list);
  if (wasActive) setActiveWorldApiName(list[0].name);
  return list;
}
export function addWorldApiPreset(name: string): WorldApiPreset[] {
  const list = getWorldApiPresets();
  let n = name.trim() || '新预设';
  let i = 1; const base = n;
  while (list.some(p => p.name === n)) { n = `${base}${i++}`; }
  list.push({ ...DEFAULT_WORLD_API_PRESET, name: n });
  saveWorldApiPresets(list);
  return list;
}

// ==================== 是否已配置（UI 据此提示）====================
export function isWorldApiConfigured(): boolean {
  const p = getActiveWorldApiPreset();
  return !!(p && p.apiurl && p.apiurl.trim());
}

// ==================== 从状态栏导入（便捷复制，非联动）====================
export function listStatusBarApiPresets(): { name: string }[] {
  try {
    const raw = localStorage.getItem('_th_api_presets_v1');
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map((x: any) => ({ name: String(x?.name ?? '').trim() })).filter(x => x.name);
  } catch (e) { void e; return []; }
}
// 导入全部状态栏预设（同名跳过/覆盖由 overwrite 决定）。返回导入条数。
export function importFromStatusBar(overwrite = false): number {
  let src: any[];
  try {
    const raw = localStorage.getItem('_th_api_presets_v1');
    src = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(src)) src = [];
  } catch (e) { void e; return 0; }
  if (!src.length) return 0;
  const list = getWorldApiPresets();
  // 若当前只有一个空默认，导入时清掉它
  const onlyEmptyDefault = list.length === 1 && !list[0].apiurl && list[0].name === '默认';
  const base = onlyEmptyDefault ? [] : list;
  let n = 0;
  for (const s of src) {
    const p: WorldApiPreset = {
      name: String(s?.name ?? '').trim() || '导入预设',
      source: s?.source || 'openai', apiurl: s?.apiurl || '', key: s?.key || '', model: s?.model || '',
      temperature: s?.temperature ?? 'same_as_preset', max_tokens: s?.max_tokens ?? 'same_as_preset',
      top_p: s?.top_p ?? 'same_as_preset', frequency_penalty: s?.frequency_penalty ?? 'same_as_preset',
      presence_penalty: s?.presence_penalty ?? 'same_as_preset', top_k: s?.top_k ?? 'same_as_preset',
    };
    const i = base.findIndex(x => x.name === p.name);
    if (i >= 0) { if (overwrite) { base[i] = p; n++; } }
    else { base.push(p); n++; }
  }
  saveWorldApiPresets(base);
  if (!getActiveWorldApiPreset()?.apiurl && base[0]) setActiveWorldApiName(base[0].name);
  return n;
}

// ==================== generate 配置组装（供 ai-chat 调用）====================
export type WorldCustomApi = {
  source?: string; apiurl?: string; key?: string; model?: string;
  temperature?: SamplingVal; max_tokens?: SamplingVal; top_p?: SamplingVal;
  frequency_penalty?: SamplingVal; presence_penalty?: SamplingVal; top_k?: SamplingVal;
  proxy_preset?: string;
  wire_schema_mode?: WireSchemaMode;
  reasoning_effort?: ReasoningEffortVal;
  thinking_budget?: 'unset' | number;
  timeout_sec?: number;
  custom_include_body?: string | Record<string, unknown>;
};
export type WorldGenConfig = {
  custom_api?: WorldCustomApi;
  usedPresetName?: string;
  configured: boolean;
  wireSchemaMode?: WireSchemaMode;
  timeoutSec?: number;
};

// 只读套件 store；优先级：显式 preset > 动作三档路由 > 活动预设。
export function resolveWorldApiConfig(aiPresetNameOverride?: string, actionId?: string): WorldGenConfig {
  const tierName = !aiPresetNameOverride ? resolveTierPresetName(actionId) : '';
  const pickedName = aiPresetNameOverride || tierName;
  const p = (pickedName ? getWorldApiPreset(pickedName) : null) || getActiveWorldApiPreset();
  if (!p || !p.apiurl || !p.apiurl.trim()) return { configured: false };
  const c: WorldCustomApi = { source: p.source, apiurl: p.apiurl, model: p.model };
  if (p.key) c.key = p.key;
  c.temperature = p.temperature; c.max_tokens = p.max_tokens; c.top_p = p.top_p;
  c.frequency_penalty = p.frequency_penalty; c.presence_penalty = p.presence_penalty; c.top_k = p.top_k;
  if (p.proxy_preset) c.proxy_preset = p.proxy_preset;
  if (p.reasoning_effort) c.reasoning_effort = p.reasoning_effort;
  if (typeof p.thinking_budget === 'number') c.thinking_budget = p.thinking_budget;
  if (p.custom_include_body) c.custom_include_body = p.custom_include_body;
  return {
    custom_api: c,
    usedPresetName: p.name,
    configured: true,
    wireSchemaMode: p.wire_schema_mode || 'auto',
    timeoutSec: typeof p.timeout_sec === 'number' && p.timeout_sec >= 15 ? p.timeout_sec : undefined,
  };
}

// ==================== 模型列表拉取 / 连接测试 ====================
function getFn<T = any>(name: string): T | null {
  try {
    const w = window as any;
    if (typeof w[name] === 'function') return w[name] as T;
    const r = getRoot() as any;
    if (r && typeof r[name] === 'function') return r[name] as T;
  } catch (e) { void e; }
  return null;
}
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}超时（>${Math.round(ms / 1000)}s）`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => { if (timer) clearTimeout(timer); });
}
export async function fetchWorldApiModels(preset: WorldApiPreset): Promise<string[]> {
  const fn = getFn<(cfg: { apiurl: string; key?: string }) => Promise<string[]>>('getModelList');
  if (!fn || !preset.apiurl) return [];
  try { return (await withTimeout(fn({ apiurl: preset.apiurl, key: preset.key || undefined }), 20_000, '拉取模型列表')) || []; }
  catch (e) { void e; return []; }
}
// 连接测试：用指定预设发一句 ping。成功返回回复文本，失败 throw。
export async function testWorldApi(preset: WorldApiPreset): Promise<string> {
  const gen = getFn<(cfg: any) => Promise<unknown>>('generateRaw');
  if (!gen) throw new Error('当前环境无 generateRaw 接口');
  if (!preset.apiurl) throw new Error('请先填写 Base URL');
  const c: WorldCustomApi = { source: preset.source, apiurl: preset.apiurl, model: preset.model };
  if (preset.key) c.key = preset.key;
  if (preset.proxy_preset) c.proxy_preset = preset.proxy_preset;
  if (preset.custom_include_body) c.custom_include_body = preset.custom_include_body;
  const ret = await withTimeout(
    gen({ ordered_prompts: [{ role: 'user', content: 'ping' }], should_silence: true, custom_api: c }),
    30_000,
    '连接测试',
  );
  const rawText = typeof ret === 'string' ? ret : JSON.stringify(ret);
  const cleaned = rawText
    .replace(/<!--\s*<(?:think|thinking|thought|reasoning|think_nya|scratchpad)\b[^>]*>[\s\S]*?<\/(?:think|thinking|thought|reasoning|think_nya|scratchpad)>\s*-->/gi, '')
    .replace(/<(?:think|thinking|thought|reasoning|think_nya|scratchpad)\b[^>]*>[\s\S]*?<\/(?:think|thinking|thought|reasoning|think_nya|scratchpad)>/gi, '')
    .replace(/^[\s\S]*?<\/(?:think|thinking|thought|reasoning|think_nya|scratchpad)>(?:\s*-->)?/i, '')
    .replace(/(?:<!--\s*)?<(?:think|thinking|thought|reasoning|think_nya|scratchpad)\b[^>]*>[\s\S]*/i, '')
    .trim();
  return cleaned || '模型响应正常（ping 成功）';
}

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_api__ = { getWorldApiPresets, getActiveWorldApiPreset, resolveWorldApiConfig, isWorldApiConfigured, importFromStatusBar };
} catch (e) { void e; }

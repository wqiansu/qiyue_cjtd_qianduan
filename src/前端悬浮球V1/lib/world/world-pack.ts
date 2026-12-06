// ============================================================================
// world-pack.ts — 通用世界观配置包（WorldPackPreset）
//
// 目的：解除套件对「霜月仙宫 / 全女百合 / 现代仙侠校园」的硬编码锁死。
// 内置三套开箱即用预设：
//   1. universal_fantasy — 通用奇幻 / 轻小说（默认，兼容《素晴》、异世界冒险、西幻、日轻）
//   2. modern_urban      — 现代都市 / 校园日常
//   3. frost_moon        — 霜月仙宫（保留原版六宫 / 万花镜 / 星见丘学园完整风味）
// 同时支持用户自定义世界观包与 JSON 导入导出，数据存于 _th_world_pack_v1。
// ============================================================================
import { readWorldJson, writeWorldJson } from './world-store';
import { WORLD_GENRES, getWorldGenre, buildGenreBlock, type WorldGenre } from './world-genres';

export { WORLD_GENRES, getWorldGenre, type WorldGenre };

export type WorldToneMode = 'in_world' | 'modern_netizen' | 'mixed';

export type WorldPackPreset = {
  id: string;
  name: string;
  desc: string;
  builtin?: boolean;
  /** 绑定的默认世界线题材换装 key（对应 WORLD_GENRES），统一由世界观包作为单一真源 */
  genreKey?: string;
  /** 默认叙事基调（注入世界态/演化/社区作为默认 {{tone}}） */
  defaultTone: string;
  /** 社区语言风格：in_world=完全使用世界观本土口吻；modern_netizen=现代网感；mixed=贴合设定自然融合 */
  toneMode: WorldToneMode;
  /** 默认世界称谓（例如「阿克塞尔」「这座城市」「霜月仙宫」），为空则由绑定设定决定 */
  worldLabel: string;
  /** 势力/阵营大区标题（例如「主要势力与公会」「各方机构」「六大宫殿」） */
  factionTitle: string;
  /** 默认势力骨架（仅在用户点「铺入势力骨架」时使用；留空则全靠绑定设定生成） */
  defaultFactions: string[];
  /** 榜单大区标题（例如「声望与悬赏榜」「热榜风向」「万花镜打榜」） */
  rankingTitle: string;
  /** 默认子榜分类建议（世界态榜单推演参考） */
  defaultSubRankings: string[];
  /** 组织/社团大区标题（例如「小队与结社」「社团与圈子」「学园社团」） */
  clubTitle: string;
  /** 三维氛围维度标签 [内圈, 日常圈, 公众舆论] */
  ambienceLabels: [string, string, string];
  /** 推荐默认性别模式提示（不强覆盖用户已设定的全局性别） */
  suggestedGender: 'mixed' | 'allFemale' | 'allMale';
};

export const BUILTIN_WORLD_PACKS: readonly WorldPackPreset[] = [
  {
    id: 'universal_fantasy',
    name: '通用奇幻 / 轻小说',
    desc: '世界观中立：适配《素晴》等异世界冒险、奇幻城镇、轻小说日常与各类自定义角色卡，完全服从绑定设定。',
    builtin: true,
    genreKey: 'auto',
    defaultTone: '以已提供的背景设定和角色卡基调为准：轻松有趣与认真推进并存，人物各有缺点与算盘，事件有因果与生活烟火气，不强加设定外基调。',
    toneMode: 'in_world',
    worldLabel: '当前世界',
    factionTitle: '各方势力与机构',
    defaultFactions: [],
    rankingTitle: '声望与焦点榜',
    defaultSubRankings: ['综合声望', '近期热点', '悬赏与委托', '坊间人气', '新秀黑马'],
    clubTitle: '小队与结社',
    ambienceLabels: ['核心据点', '城镇日常', '坊间舆论'],
    suggestedGender: 'mixed',
  },
  {
    id: 'modern_urban',
    name: '现代都市 / 校园日常',
    desc: '适配现代都市、校园恋爱、职场日常、演艺圈与互联网社区题材。',
    builtin: true,
    genreKey: 'modern',
    defaultTone: '贴近现代都市与校园生活质感：自然克制、有生活细节与网感，喜剧与情感按剧情自然起伏，不强行夸张。',
    toneMode: 'modern_netizen',
    worldLabel: '这座城市',
    factionTitle: '主要圈层与机构',
    defaultFactions: [],
    rankingTitle: '热门风云榜',
    defaultSubRankings: ['本周热议', '校园人气', '话题作品', '美食口碑', '新晋黑马'],
    clubTitle: '社团与圈子',
    ambienceLabels: ['身边圈子', '校园/职场', '全网舆论'],
    suggestedGender: 'mixed',
  },
  {
    id: 'frost_moon',
    name: '霜月仙宫（此间天地V2 默认）',
    desc: '原版「此间天地」完整风味：现代仙侠 × 高维仙宫 × 星见丘学园 × 六大宫殿 × 万花镜打榜，明亮甜蜜喜剧。',
    builtin: true,
    genreKey: 'xianxia_campus',
    defaultTone: '明亮轻松、甜蜜搞笑的日常喜剧基调：现代仙侠×星见丘学园，修仙降维服务于生活便利、浪漫与笑点，没有致郁或不可挽回的沉重后果。',
    toneMode: 'mixed',
    worldLabel: '霜月仙宫',
    factionTitle: '六大宫殿',
    defaultFactions: ['谪仙宫', '听风宫', '邀月宫', '飞雪宫', '葬花宫', '凝霜宫'],
    rankingTitle: '万花镜打榜',
    defaultSubRankings: ['形体之美', '心灵之美', '人气总选举', '本周打歌', '综艺话题', 'CP人气', '小卡销量', '学园人气', '黑红塌房', '新秀黑马'],
    clubTitle: '学园社团',
    ambienceLabels: ['仙宫内', '星见丘学院', '对外舆论'],
    suggestedGender: 'allFemale',
  },
];

type WorldPackStore = {
  activeId: string;
  customPacks: WorldPackPreset[];
  /** 用户在统一世界观配置中手动选择的题材换装覆盖（为空则跟随当前世界观包默认 genreKey） */
  genreOverride?: string;
};

const LS_WORLD_PACK = '_th_world_pack_v1';

function readPackStore(): WorldPackStore {
  const raw = readWorldJson<Partial<WorldPackStore>>(LS_WORLD_PACK, {});
  const customPacks = Array.isArray(raw?.customPacks)
    ? raw.customPacks.filter((p): p is WorldPackPreset => !!p && typeof p === 'object' && !!p.id && !!p.name)
    : [];
  const activeId = typeof raw?.activeId === 'string' && raw.activeId.trim() ? raw.activeId.trim() : 'frost_moon';
  const genreOverride = typeof raw?.genreOverride === 'string' && raw.genreOverride.trim() ? raw.genreOverride.trim() : undefined;
  return { activeId, customPacks, genreOverride };
}

function savePackStore(store: WorldPackStore): void {
  writeWorldJson(LS_WORLD_PACK, store);
}

export function listWorldPacks(): WorldPackPreset[] {
  const store = readPackStore();
  return [...BUILTIN_WORLD_PACKS.map(p => ({ ...p })), ...store.customPacks.map(p => ({ ...p, builtin: false }))];
}

export function getActiveWorldPackId(): string {
  const store = readPackStore();
  const all = listWorldPacks();
  return all.some(p => p.id === store.activeId) ? store.activeId : 'frost_moon';
}

export function getActiveWorldPack(): WorldPackPreset {
  const id = getActiveWorldPackId();
  return listWorldPacks().find(p => p.id === id) || BUILTIN_WORLD_PACKS.find(p => p.id === 'frost_moon') || BUILTIN_WORLD_PACKS[0];
}

export function setActiveWorldPack(id: string): WorldPackPreset {
  const store = readPackStore();
  const all = listWorldPacks();
  const target = all.find(p => p.id === id) || BUILTIN_WORLD_PACKS[0];
  savePackStore({ ...store, activeId: target.id, genreOverride: undefined });
  return target;
}

/** 统一题材换装真源：优先读世界观包存储的 genreOverride → 当前包默认 genreKey → 兜底旧存档 legacyKey → 'auto' */
export function getActiveGenreKey(legacyEvoGenreKey?: string): string {
  const store = readPackStore();
  if (store.genreOverride && WORLD_GENRES.some(g => g.key === store.genreOverride)) return store.genreOverride;
  const pack = getActiveWorldPack();
  if (pack.genreKey && WORLD_GENRES.some(g => g.key === pack.genreKey)) {
    if (pack.genreKey !== 'auto') return pack.genreKey;
    if (legacyEvoGenreKey && legacyEvoGenreKey !== 'auto' && WORLD_GENRES.some(g => g.key === legacyEvoGenreKey)) {
      return legacyEvoGenreKey;
    }
    return 'auto';
  }
  return legacyEvoGenreKey && WORLD_GENRES.some(g => g.key === legacyEvoGenreKey) ? legacyEvoGenreKey : 'auto';
}

export function setActiveGenreKey(key: string): WorldGenre {
  const g = getWorldGenre(key);
  const store = readPackStore();
  savePackStore({ ...store, genreOverride: g.key });
  return g;
}

export function buildUnifiedGenreBlock(legacyEvoGenreKey?: string): string {
  return buildGenreBlock(getActiveGenreKey(legacyEvoGenreKey));
}

export function upsertCustomWorldPack(pack: Partial<WorldPackPreset> & { name: string }): WorldPackPreset {
  const store = readPackStore();
  const base = BUILTIN_WORLD_PACKS[0];
  const id = (pack.id || `custom_${Date.now().toString(36)}`).trim();
  const normalized: WorldPackPreset = {
    id,
    name: pack.name.trim() || '自定义世界观',
    desc: String(pack.desc || '').trim(),
    builtin: false,
    defaultTone: String(pack.defaultTone || base.defaultTone).trim(),
    toneMode: pack.toneMode === 'modern_netizen' || pack.toneMode === 'mixed' ? pack.toneMode : 'in_world',
    worldLabel: String(pack.worldLabel || '当前世界').trim(),
    factionTitle: String(pack.factionTitle || '各方势力').trim(),
    defaultFactions: Array.isArray(pack.defaultFactions) ? pack.defaultFactions.map(x => String(x || '').trim()).filter(Boolean) : [],
    rankingTitle: String(pack.rankingTitle || '焦点榜').trim(),
    defaultSubRankings: Array.isArray(pack.defaultSubRankings) ? pack.defaultSubRankings.map(x => String(x || '').trim()).filter(Boolean) : base.defaultSubRankings.slice(),
    clubTitle: String(pack.clubTitle || '社团与组织').trim(),
    ambienceLabels: Array.isArray(pack.ambienceLabels) && pack.ambienceLabels.length === 3
      ? [String(pack.ambienceLabels[0] || '内圈'), String(pack.ambienceLabels[1] || '日常圈'), String(pack.ambienceLabels[2] || '公众舆论')]
      : ['内圈', '日常圈', '公众舆论'],
    suggestedGender: pack.suggestedGender === 'allFemale' || pack.suggestedGender === 'allMale' ? pack.suggestedGender : 'mixed',
  };
  const next = store.customPacks.filter(p => p.id !== id);
  next.push(normalized);
  savePackStore({ ...store, customPacks: next });
  return normalized;
}

export function deleteCustomWorldPack(id: string): void {
  const store = readPackStore();
  const next = store.customPacks.filter(p => p.id !== id);
  const activeId = store.activeId === id ? 'universal_fantasy' : store.activeId;
  savePackStore({ activeId, customPacks: next });
}

export function exportWorldPackJson(id?: string): string {
  const pack = id ? listWorldPacks().find(p => p.id === id) || getActiveWorldPack() : getActiveWorldPack();
  return JSON.stringify({ ...pack, builtin: undefined }, null, 2);
}

export function importWorldPackJson(raw: string): WorldPackPreset {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !parsed.name) throw new Error('世界观配置包缺少 name 字段');
  const id = typeof parsed.id === 'string' && !BUILTIN_WORLD_PACKS.some(b => b.id === parsed.id)
    ? parsed.id
    : `custom_${Date.now().toString(36)}`;
  return upsertCustomWorldPack({ ...parsed, id });
}

export function buildWorldPackToneDirective(): string {
  const pack = getActiveWorldPack();
  const toneLine = pack.toneMode === 'in_world'
    ? '【次元壁·原住民原生口吻】所有路人、媒体、评论、店员与社区生态完全处于当前故事世界观内，使用本土生活语汇与认知，严禁出戏写成现代网民刷手机或塞入无关现代网络黑话。'
    : pack.toneMode === 'modern_netizen'
      ? '【次元壁·现代都市口吻】使用自然真实的现代都市与社交平台生活语感，贴合真实说话习惯，避免陈旧过时网络梗。'
      : '【次元壁·自然融合】将当前世界观设定与自然鲜活的现代交流语感融合，专有名词与阵营称谓严格服从已提供的背景设定。';
  return `【世界观基调·${pack.name}】${pack.defaultTone}\n${toneLine}`;
}

export function getActiveFactions(): string[] {
  return getActiveWorldPack().defaultFactions.slice();
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as Record<string, unknown>;
  w.__th_world_pack__ = {
    BUILTIN_WORLD_PACKS,
    listWorldPacks,
    getActiveWorldPack,
    getActiveWorldPackId,
    setActiveWorldPack,
    upsertCustomWorldPack,
    deleteCustomWorldPack,
    exportWorldPackJson,
    importWorldPackJson,
    buildWorldPackToneDirective,
    getActiveFactions,
  };
} catch {
  // Non-browser environment
}

/**
 * 大同层 · 角色全变量可视化转译与分组引擎（纯只读展示层，不含任何 RP 文本注入或草稿写入）
 *
 * 职责：
 *   1. 将五维情绪与十维+特有属性转译为罗马阶位、评语与宝石色阶；
 *   2. 复用 V1 `body-parts.ts` 将穿着衣物归入「头面/颈胸/腰腹/私处/腿足/手臂/其他」部位组与装备槽；
 *   3. 拆分物品/技能的 简介 / 效果 / 第四面墙评价 / 其余字段，确保全量变量零遗漏展示。
 */

import {
  parsePart,
  partGroup,
  type PartGroup,
  type SnapClothing,
  type SnapItem,
  type SnapSkill,
} from './v1-bridge';

// ==================== 1. 星象与属性阶位 ====================

export type AxisStageInfo = {
  tier: 1 | 2 | 3 | 4 | 5;
  roman: 'Ⅰ' | 'Ⅱ' | 'Ⅲ' | 'Ⅳ' | 'Ⅴ';
  title: string;
  flavor: string;
};

const NPC_METRIC_STAGES: Record<string, Array<{ title: string; flavor: string }>> = {
  心动: [
    { title: '初见微澜', flavor: '心弦尚未轻拨，仍保持着恰到好处的礼貌距离。' },
    { title: '暗生好感', flavor: '目光会不自觉多停半拍，语气里已渗出不易察觉的柔和。' },
    { title: '心湖涟漪', flavor: '情绪很容易被只言片语牵动，嘴硬心软的瞬间渐多。' },
    { title: '情意难掩', flavor: '连呼吸与小动作都在悄然靠近，早已把对方放在心尖。' },
    { title: '满心倾慕', flavor: '整颗心都系于此处，只需一个眼神便能掀起滔天悸动。' },
  ],
  情欲: [
    { title: '清心如水', flavor: '理智稳占上风，念头尚停留在日常言笑之间。' },
    { title: '暗香浮动', flavor: '偶有片刻走神，对气息与体温开始变得格外敏锐。' },
    { title: '春潮微涌', flavor: '呼吸渐染暖意，指尖与目光在克制与试探间反复拉扯。' },
    { title: '炽意难平', flavor: '克制的堤坝摇摇欲坠，每一寸靠近都在点燃积压渴望。' },
    { title: '沉沦难抑', flavor: '理智近乎融化，满心满眼都是彻底交融的渴求。' },
  ],
  兴奋: [
    { title: '波澜不惊', flavor: '神态从容安定，心跳维持在平缓均匀的节拍。' },
    { title: '微起兴致', flavor: '眼底掠过一丝亮色，对眼下的展开生出明显好奇。' },
    { title: '心跳加速', flavor: '脉搏明显轻快起来，细微的刺激便能让神情生动几分。' },
    { title: '难掩雀跃', flavor: '情绪高涨而滚烫，呼吸略促，整个人都处于紧绷亢奋中。' },
    { title: '炽烈沸腾', flavor: '感官与情绪全数拉满，连指尖都在微微发颤。' },
  ],
  敏感: [
    { title: '从容自持', flavor: '对外界触碰反应淡然，防御线条仍旧整齐完好。' },
    { title: '微觉异样', flavor: '耳廓与颈侧已悄悄戒备，轻声细语便会引起细小停顿。' },
    { title: '肌肤生敏', flavor: '呼吸与触感被悄然放大，稍稍贴近便会不自觉轻颤。' },
    { title: '一触即酥', flavor: '防线几近虚设，哪怕只是目光流连也能激起阵阵酥麻。' },
    { title: '风过生颤', flavor: '全身感官澄澈如绷紧琴弦，任何轻触都会引爆涟漪。' },
  ],
  羞耻: [
    { title: '落落大方', flavor: '神色坦然自若，完全没有被窘迫牵绊半分。' },
    { title: '微染薄红', flavor: '颊边泛起浅浅桃色，眼神偶尔轻轻避开直视。' },
    { title: '羞赧难言', flavor: '耳尖烧红、话音微颤，想装作镇定却早已露出马脚。' },
    { title: '绯红失守', flavor: '连锁骨都漫开羞急红晕，恨不得立刻找块布把脸藏起来。' },
    { title: '无地自容', flavor: '羞耻心彻底满溢，理智与强撑的体面双双溃不成军。' },
  ],
};

const ATTR_STAGES: Array<{ title: string; flavor: string }> = [
  { title: '初窥门径', flavor: '初具雏形，尚在日常历练与细细打磨之中。' },
  { title: '渐入佳境', flavor: '已能从容应对寻常场面，举手投足初显章法。' },
  { title: '颇有造诣', flavor: '在同辈之中已然出类拔萃，关键时刻足以独当一面。' },
  { title: '出神入化', flavor: '炉火纯青的深厚火候，寻常人难以望其项背。' },
  { title: '登峰造极', flavor: '近乎化境的绝佳底蕴，一举一动皆具压倒性气场。' },
];

const ROMANS: Record<1 | 2 | 3 | 4 | 5, 'Ⅰ' | 'Ⅱ' | 'Ⅲ' | 'Ⅳ' | 'Ⅴ'> = {
  1: 'Ⅰ',
  2: 'Ⅱ',
  3: 'Ⅲ',
  4: 'Ⅳ',
  5: 'Ⅴ',
};

export function evaluateAxisStage(label: string, pct: number, mode: 'metric' | 'attr'): AxisStageInfo {
  const tier = (pct >= 80 ? 5 : pct >= 60 ? 4 : pct >= 40 ? 3 : pct >= 20 ? 2 : 1) as 1 | 2 | 3 | 4 | 5;
  const roman = ROMANS[tier];
  if (mode === 'attr') {
    const meta = ATTR_STAGES[tier - 1];
    return { tier, roman, title: meta.title, flavor: meta.flavor };
  }
  const key = label.replace('值', '').trim();
  const table = NPC_METRIC_STAGES[key];
  const meta = table ? table[tier - 1] : ATTR_STAGES[tier - 1];
  return { tier, roman, title: meta.title, flavor: meta.flavor };
}

// ==================== 2. 宝石色阶映射 ====================

export type GemMeta = { grad: string; text: string; glyph: string };

export const METRIC_GEM_MAP: Record<string, GemMeta> = {
  heart:  { grad: 'linear-gradient(90deg, #e26486, #ff9ab6)', text: '#c23f66', glyph: '♥' },
  lust:   { grad: 'linear-gradient(90deg, #b83b64, #e86f92)', text: '#a02b52', glyph: '✦' },
  excite: { grad: 'linear-gradient(90deg, #d08c46, #f2c07a)', text: '#a86924', glyph: '⚡' },
  sense:  { grad: 'linear-gradient(90deg, #8b68cc, #c3a4f5)', text: '#6e4ca8', glyph: '❖' },
  shame:  { grad: 'linear-gradient(90deg, #dc6878, #f8a4b0)', text: '#b94456', glyph: '❀' },
};

const ATTR_GEM_MAP: Record<string, string> = {
  实力: 'linear-gradient(90deg, #d86578, #f39eab)',
  魅力: 'linear-gradient(90deg, #e56d9c, #ffaad0)',
  智慧: 'linear-gradient(90deg, #688fd8, #9ec4f8)',
  专注: 'linear-gradient(90deg, #8e6fd4, #bfa7f5)',
  学识: 'linear-gradient(90deg, #52a2b8, #8ed3e6)',
  交流: 'linear-gradient(90deg, #df8868, #f8b79d)',
  文艺: 'linear-gradient(90deg, #b86fb8, #e3a7e3)',
  经营: 'linear-gradient(90deg, #cf9844, #efd08c)',
  手工: 'linear-gradient(90deg, #56a88c, #92d8bf)',
  家务: 'linear-gradient(90deg, #6ca872, #a6dba9)',
};

export function attrGemGrad(name: string): string {
  return ATTR_GEM_MAP[name] || 'linear-gradient(90deg, #c8879a, #e8b59a)';
}

// ==================== 3. 纸娃娃衣饰装备槽与部位组 ====================

export type GarmentSlotKind = 'head' | 'top' | 'bottom' | 'inner' | 'socks' | 'acc';

export type ClassifiedGarment = {
  item: SnapClothing;
  group: PartGroup;
  layer: string;
  slotKind: GarmentSlotKind;
  slotLabel: string;
  shortName: string;
  tone: 'ok' | 'lav' | 'warn' | 'bad' | 'off';
  shortBadge: string;
  extraStateNote: string;
};

export function classifyGarment(c: SnapClothing): ClassifiedGarment {
  const parsed = parsePart(c.part);
  const group = partGroup(parsed);
  const partAndName = `${c.part} ${c.name}`;
  let slotKind: GarmentSlotKind = 'acc';
  let slotLabel = c.part || '佩饰';

  if (/头|发|簪|冠|帽|耳|发带|发饰|发夹|花钗/.test(partAndName)) {
    slotKind = 'head';
    slotLabel = c.part || '发饰';
  } else if (/内衣|抹胸|文胸|胸罩|肚兜|内裤|胖次|底裤|贴身|亵衣|小衣|裹胸|比基尼|睡裙|私处|胸部/.test(partAndName)) {
    slotKind = 'inner';
    slotLabel = c.part || '贴身';
  } else if (/袜|丝袜|鞋|履|靴|拖|脚|踝|高跟|凉鞋|腿/.test(partAndName)) {
    slotKind = 'socks';
    slotLabel = c.part || '袜履';
  } else if (/裙|裤|下装|下身|百褶|短裙|长裙|马面/.test(partAndName)) {
    slotKind = 'bottom';
    slotLabel = c.part || '下装';
  } else if (/上衣|外套|外衫|衬衣|衬衫|连衣裙|长袍|旗袍|礼服|校服|制服|道袍|仙裙|衣裙|斗篷|披肩|大衣|毛衣|开衫|T恤|上身|全身/.test(partAndName)) {
    slotKind = 'top';
    slotLabel = c.part || '外衫';
  } else {
    slotKind = 'acc';
    slotLabel = c.part || '饰品';
  }

  let tone: ClassifiedGarment['tone'] = 'ok';
  if (c.wear === '脱下') tone = 'off';
  else if (/严重|撕裂|碎/.test(c.dmg)) tone = 'bad';
  else if (/中度|轻微|破|裂|扯/.test(c.dmg)) tone = 'warn';
  else if (/湿|脏|乱|透|皱|滑|松/.test(c.state)) tone = 'lav';

  let shortBadge = '完好';
  if (c.wear === '脱下') shortBadge = '已脱下';
  else if (c.dmg && c.dmg !== '完好无缺') shortBadge = c.dmg.slice(0, 6);
  else if (tone === 'lav') shortBadge = '微乱';

  const noteParts: string[] = [];
  if (c.dmg && c.dmg !== '完好无缺' && c.dmg.length > 6) noteParts.push(c.dmg);
  if (c.state && c.state.trim()) noteParts.push(c.state.trim());

  return {
    item: c,
    group,
    layer: parsed.layer,
    slotKind,
    slotLabel: slotLabel.slice(0, 6),
    shortName: c.name.length > 9 ? `${c.name.slice(0, 8)}…` : c.name,
    tone,
    shortBadge,
    extraStateNote: noteParts.join(' · '),
  };
}

// ==================== 4. RPG 行囊物品与技能纹章 + 完整字段拆解 ====================

export type ItemEmblemKind = 'food' | 'potion' | 'device' | 'scroll' | 'jewelry' | 'gift' | 'artifact';

export function classifyItemEmblem(it: SnapItem): ItemEmblemKind {
  const s = `${it.name} ${it.desc} ${it.effect}`;
  if (/糖|果|茶|酒|点心|糕|奶|咖啡|食|饮|餐/.test(s)) return 'food';
  if (/药|丹|露|液|香|膏|水|剂/.test(s)) return 'potion';
  if (/终端|手机|相机|玉简|镜|仪|表|铃|灯|伞|扇/.test(s)) return 'device';
  if (/书|册|卷|信|函|笺|图|笔记|手册|契|券|卡|证/.test(s)) return 'scroll';
  if (/戒|链|坠|钗|镯|玉|珠|石|晶|花/.test(s)) return 'jewelry';
  if (/礼|盒|袋|包|偶|玩偶|挂件|手帕/.test(s)) return 'gift';
  return 'artifact';
}

export type SkillEmblemKind = 'sword' | 'music' | 'charm' | 'mind' | 'craft' | 'spark';

export function classifySkillEmblem(sk: SnapSkill): SkillEmblemKind {
  const s = `${sk.name} ${sk.desc} ${sk.effect}`;
  if (/剑|武|攻|战|体|御|法|诀|术|雷|火|冰/.test(s)) return 'sword';
  if (/琴|音|歌|舞|诗|画|艺|演|茶|花/.test(s)) return 'music';
  if (/魅|情|撩|语|言|说|谈|交|笑|仪|抱|柔/.test(s)) return 'charm';
  if (/心|神|魂|识|智|算|察|读|隐|遁/.test(s)) return 'mind';
  if (/烹|厨|缝|织|炼|造|修|医|药|家/.test(s)) return 'craft';
  return 'spark';
}

/** 从 status-bar-snapshot 拼接的 extra 中拆分「评价」与其余扩展字段，确保简介/效果/评价零丢失 */
export function splitCommentFromExtra(extra: string): { comment: string; rest: string } {
  const raw = (extra || '').trim();
  if (!raw) return { comment: '', rest: '' };
  const parts = raw.split(/\s*·\s*/).filter(Boolean);
  const comments: string[] = [];
  const rest: string[] = [];
  for (const p of parts) {
    const m = p.match(/^(?:评价|备注)\s*[：:]\s*(.+)$/);
    if (m) comments.push(m[1].trim());
    else rest.push(p);
  }
  return { comment: comments.join(' '), rest: rest.join(' · ') };
}

export type VaultCategoryMeta = { label: string; tone: 'gold' | 'rose' | 'amethyst' | 'mint' | 'sky' };

export function itemCategoryMeta(kind: ItemEmblemKind): VaultCategoryMeta {
  switch (kind) {
    case 'food': return { label: '珍馐佳酿', tone: 'gold' };
    case 'potion': return { label: '灵药秘剂', tone: 'mint' };
    case 'device': return { label: '奇巧器物', tone: 'sky' };
    case 'scroll': return { label: '书卷契笺', tone: 'gold' };
    case 'jewelry': return { label: '珠翠饰物', tone: 'rose' };
    case 'gift': return { label: '心意礼匣', tone: 'rose' };
    default: return { label: '秘藏奇珍', tone: 'amethyst' };
  }
}

export function skillCategoryMeta(kind: SkillEmblemKind): VaultCategoryMeta {
  switch (kind) {
    case 'sword': return { label: '武道法诀', tone: 'rose' };
    case 'music': return { label: '雅艺风华', tone: 'amethyst' };
    case 'charm': return { label: '魅韵仪态', tone: 'rose' };
    case 'mind': return { label: '心神秘术', tone: 'sky' };
    case 'craft': return { label: '巧工造艺', tone: 'mint' };
    default: return { label: '固有技艺', tone: 'gold' };
  }
}

export function parseSkillLevelPips(level: string | number | undefined): number {
  const raw = String(level ?? '').trim();
  if (!raw) return 2;
  const num = Number.parseInt(raw.replace(/[^\d]/g, ''), 10);
  if (!Number.isNaN(num) && num > 0) {
    if (num >= 10) return 5;
    if (num >= 7) return 4;
    if (num >= 4) return 3;
    if (num >= 2) return 2;
    return 1;
  }
  if (/宗师|圆满|化境|神|绝|极|S/i.test(raw)) return 5;
  if (/大师|精通|高|大成|A/i.test(raw)) return 4;
  if (/熟练|中|小成|B/i.test(raw)) return 3;
  if (/入门|初|C/i.test(raw)) return 2;
  return 2;
}

// ==================== 5. 身份封号 / 心绪晶石 / Galgame 逐句心声 ====================

export type ParsedIdentity = {
  primary: string;
  extras: string[];
  all: string[];
};

export function parseIdentityTitles(raw: string): ParsedIdentity {
  const all = (raw || '')
    .split(/[、/·|，,]+/)
    .map(s => s.trim())
    .filter(Boolean);
  if (!all.length) return { primary: '', extras: [], all: [] };
  return { primary: all[0], extras: all.slice(1), all };
}

export type MoodCrystalTone = 'rose' | 'gold' | 'amethyst' | 'crimson';

export type MoodCrystal = {
  full: string;
  core: string;
  tone: MoodCrystalTone;
};

/** 将长句心情提炼为 2~4 字晶石词核，保留完整原文供点击展开 */
export function parseMoodCrystals(tags: readonly string[]): MoodCrystal[] {
  return tags
    .map(t => t.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map(full => {
      let core = full;
      const deIdx = full.lastIndexOf('的');
      if (deIdx >= 0 && full.length - deIdx - 1 >= 2 && full.length - deIdx - 1 <= 5) {
        core = full.slice(deIdx + 1).trim();
      } else if (full.length > 5) {
        core = full.slice(-4).trim();
      }
      if (core.length > 4) core = core.slice(0, 4);

      let tone: MoodCrystalTone = 'rose';
      if (/欲|热|燥|渴|痴|酥|醉|迷|缠/.test(full)) tone = 'crimson';
      else if (/欢|喜|甜|笑|打气|乖|暖|期待|雀跃|得意|安心|舒/.test(full)) tone = 'gold';
      else if (/冷|忧|委屈|醋|妒|怨|烦|闷|警|戒|傲|疑|沉/.test(full)) tone = 'amethyst';
      else tone = 'rose';

      return { full, core, tone };
    });
}

/** 将长段内心想法按中文句读拆成适合 Galgame 逐句演出的轻盈短幕 */
export function splitHeartbeatBeats(text: string): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  const rawSegs = clean
    .split(/(?<=[。！？!?…]+)\s*/)
    .map(s => s.trim())
    .filter(Boolean);
  if (rawSegs.length <= 1) return [clean];

  const merged: string[] = [];
  for (const seg of rawSegs) {
    if (merged.length > 0 && (merged[merged.length - 1].length < 18 || seg.length < 14)) {
      merged[merged.length - 1] += seg;
    } else {
      merged.push(seg);
    }
  }
  return merged;
}

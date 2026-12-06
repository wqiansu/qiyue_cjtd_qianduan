// 小剧场 · 灵感库接口、基调透镜、阅读载体、篇幅档位与可覆盖提示词片段注册
import { registerPromptTemplate, getPromptText, isPromptBlockEnabled } from './world-prompts';
import {
  THEATER_PRESETS,
  type PlayType,
  type TheaterCarrier,
  type CastStrategy,
  type PlayPreset,
} from './theater-presets-data';

export { THEATER_PRESETS, type PlayType, type TheaterCarrier, type CastStrategy, type PlayPreset };

export type ToneLens = {
  key: string;
  name: string;
  icon: string;
  inject: string;
};

export const THEATER_TONES: ToneLens[] = [
  { key: 'sweet',    name: '甜蜜心动', icon: 'fa-heart',              inject: '整体氛围甜润自然，多写具体的心动小动作、温柔偏爱与藏不住的目光停留，甜而不腻。' },
  { key: 'comedy',   name: '轻快喜剧', icon: 'fa-face-grin-wide',     inject: '节奏明快幽默，多写角色嘴硬拆台、阴差阳错与反差感，好笑但不降智、不 OOC。' },
  { key: 'cozy',     name: '治愈日常', icon: 'fa-mug-hot',            inject: '松弛慢节奏，聚焦人间烟火、呼吸感、温度与安静陪伴，读完让人觉得安心舒服。' },
  { key: 'drama',    name: '拉扯张力', icon: 'fa-bolt',               inject: '情绪张力拉满，聚焦误会试探、吃醋修罗场与情绪暗涌，冲突真实有层次而不狗血。' },
  { key: 'dream',    name: '奇幻脑洞', icon: 'fa-wand-magic-sparkles',inject: '富有想象力与诗意，把奇特规则或超现实意象写得顺理成章、画面清透迷人。' },
  { key: 'flirty',   name: '暧昧撩人', icon: 'fa-fire',               inject: '步步试探、欲说还休，重点刻画呼吸距离、眼神停顿与克制松动前的拉扯张力。' },
  { key: 'angst',    name: '微虐留白', icon: 'fa-cloud-moon',         inject: '克制酸涩、余韵悠长，用细节和沉默传递深情与遗憾，痛感与美感并存而不滥情。' },
  { key: 'thriller', name: '克制悬疑', icon: 'fa-eye',                inject: '层层铺垫诡谲异常与线索细节，在步步逼近的不安里凸显彼此信任与并肩破局。' },
  { key: 'hot',      name: '热血并肩', icon: 'fa-shield-halved',      inject: '干脆利落、意志昂扬，写出危境下背靠背的绝对信任与携手破局的畅快感。' },
  { key: 'ancient',  name: '古韵雅致', icon: 'fa-feather-pointed',    inject: '遣词典雅清润，带几分诗词风骨与留白意境，兼顾人物活气而不堆砌生僻词。' },
  { key: 'cyber',    name: '赛博霓虹', icon: 'fa-satellite-dish',     inject: '冷色调雨夜霓虹与机械秩序交织，在钢铁都市里守住克制而滚烫的人性温度。' },
];

export const CARRIER_META: Record<TheaterCarrier, { label: string; icon: string; desc: string; prompt: string }> = {
  prose: {
    label: '沉浸长文',
    icon: 'fa-book-open',
    desc: '流畅连贯的小说/番外段落，重氛围、心理与自然对白',
    prompt: '采用自然流畅的中文小说叙事段落（可自然穿插对白与心理潜台词），严禁拆成“旁白：/台词：”舞台剧台本格式；可用 `***` 作场景分隔。',
  },
  diary: {
    label: '日记书信',
    icon: 'fa-feather-pointed',
    desc: '第一人称日记/交换手账/书信，支持 ~~划掉潜意识~~ 与 PS: 反转',
    prompt: '以第一人称日记或书信体呈现（带日期/天气抬头，分 3~5 则短篇）；善用 `~~划掉的真实潜意识~~` 与文末 `PS:` / `PPS:` 展现嘴硬与暗流，严禁上帝视角。',
  },
  forum: {
    label: '论坛超话',
    icon: 'fa-comments',
    desc: '模拟超话/匿名论坛/评论区生态，楼层吐槽与吃瓜反转',
    prompt: '以真实社区论坛/超话/评论区格式呈现（含主贴标题、楼主正文与带编号/马甲昵称的楼层回复）；网感自然、有观点碰撞与歪楼玩梗，严禁“666/学到了”类水评。',
  },
  groupchat: {
    label: '群聊切片',
    icon: 'fa-comment-dots',
    desc: '平行宇宙群聊或熟人群内实时接梗、刷屏与互怼',
    prompt: '以清晰易读的群聊记录格式呈现（标明群名、发言人昵称、消息内容与极少量的【系统提示：xxx 撤回了一条消息】），节奏短促鲜活、句句贴人设。',
  },
  archive: {
    label: '档案问卷',
    icon: 'fa-file-lines',
    desc: '检讨报告、调查问卷、备忘录、语音留言或账单档案体',
    prompt: '以结构清晰的分节档案/调查问卷/备忘录/语音转写体呈现（含编号、时间戳、条目与括号内的现场备注），善用反差感与 `~~删改痕迹~~`。',
  },
  reading: {
    label: '同人阅读体',
    icon: 'fa-scroll',
    desc: '角色围观自身或平行宇宙切片，逐段穿插真实反应',
    prompt: '采用阅读体格式：用 `>` 引用框呈现被观测到的片段原文，随后紧接登场角色们看到该段后的神态、争辩、社死或心动反应，交替推进 2~3 轮。',
  },
};

export type LengthTier = 'short' | 'medium' | 'long';
export const LENGTH_TIERS: Record<LengthTier, { label: string; wordsHint: string; guide: string }> = {
  short:  { label: '轻切片 (~600字)',  wordsHint: '500~800字',   guide: '篇幅约 500~800 字，短小精悍、聚焦一个高光瞬间与情绪落点。' },
  medium: { label: '标准番外 (~1500字)', wordsHint: '1200~1800字', guide: '篇幅约 1200~1800 字，起承转合饱满，细节、对白与情绪递进充分展开。' },
  long:   { label: '深度长篇 (~3000字+)', wordsHint: '2500~3800字', guide: '篇幅约 2500~3800 字，精雕环境感官、心理潜台词与多轮互动拉扯，读感如完整短篇小说。' },
};

export function rollFateDice(): { roll: number; label: string; hint: string } {
  const roll = Math.floor(Math.random() * 100) + 1;
  if (roll <= 35) return { roll, label: '顺风顺水', hint: '命运骰子偏向顺遂温柔：气氛自然升温，小误会迅速化作偏爱与默契。' };
  if (roll <= 75) return { roll, label: '趣味波折', hint: '命运骰子抛出一个小波折：中途冒出意料之外的小插曲、小尴尬或临场考验，需随机应变。' };
  return { roll, label: '惊喜反转', hint: '命运骰子触发高光反转：局面在出人意料的细节处发生精彩反转，揭开隐藏心意或神展开。' };
}

export const TYPE_CRAFT_GUIDE: Record<PlayType, string> = {
  mechanism: '【脑洞机制写法】先通过一个具体微小的日常瞬间自然发现异常机制（不要一上来用说明书口吻直接宣告），再层层递进写双方试探边界、克制掩饰到彻底露馅的感官细节与心理反差。',
  au:        '【平行 AU 写法】严格锁死原角色性格内核与说话习惯，将身份、衣着、环境道具自然转译到平行世界观；从具体职业动作或偶遇细节切入，严禁贴脸谱标签或念背景说明书。',
  ifline:    '【IF 岔路写法】牢牢锚定“如果当初不同”的对照感，写出关键瞬间停顿、情绪反转与人物下意识反应，让熟悉该角色的读者一眼感受到宿命般的拉扯与弥补感。',
  media:     '【趣味载体写法】严格遵守对应媒介格式（楼层编号、真实网感马甲、群聊短促接梗、档案编号与时间戳或引用框）；同一事件须有不同立场碰撞与歪楼吐槽，严禁“666/学到了/太强了”水评；私密手记与草稿善用 `~~被划掉的真实潜意识~~` 与 `PS:` 暗流。',
  daily:     '【日常切片写法】放慢镜头写足温度、气味、声响与微动作节奏，把偏爱藏在顺手递水、偏斜的伞、多买的一份点心里，严禁空洞的幸福宣言与流水账总结。',
  tension:   '【情感拉扯写法】重点刻画克制与失守之间的临界感——语气停顿、指节收紧、欲言又止与试探性的靠近；冲突须源于性格与在意，严禁强行降智误会。',
  literary:  '【文艺双视角写法】采用第三人称双视角自然交替，注重光影、季节物候与器物意象，克制留白、重潜台词与余韵，允许角色按自身人设自然收束而不强行说破。',
  intimate:  '【深夜张力写法】聚焦呼吸距离、体温、声线变化与情绪层层升温，把克制松动、试探确认与双向守护写足；严禁美化伤害或强迫，尺度严格服从当前总闸。',
  sidestory: '【平行番外写法】直入具体情境，用动作、物件与贴合人设的对白立住画面，结尾留出自然互动钩子。',
};

export function buildPresetPromptBlueprint(p: PlayPreset): string {
  const craft = TYPE_CRAFT_GUIDE[p.type] || TYPE_CRAFT_GUIDE.sidestory;
  return `${p.promptExtra}\n${craft}`;
}

export function getTheaterPreset(key: string): PlayPreset | undefined {
  return THEATER_PRESETS.find(p => p.key === key);
}

export function getTheaterTone(key: string): ToneLens {
  return THEATER_TONES.find(t => t.key === key) || THEATER_TONES[0];
}

export function theaterPresetGroups(): { group: string; presets: PlayPreset[] }[] {
  const map = new Map<string, PlayPreset[]>();
  for (const p of THEATER_PRESETS) {
    const arr = map.get(p.group) || [];
    arr.push(p);
    map.set(p.group, arr);
  }
  return Array.from(map.entries()).map(([group, presets]) => ({ group, presets }));
}

export function searchTheaterPresets(opts: { query?: string; group?: string; allowR18?: boolean }): PlayPreset[] {
  const q = String(opts.query || '').trim().toLowerCase();
  return THEATER_PRESETS.filter(p => {
    if (!opts.allowR18 && p.r18) return false;
    if (opts.group && opts.group !== 'all' && p.group !== opts.group) return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q)
      || p.tagline.toLowerCase().includes(q)
      || p.promptExtra.toLowerCase().includes(q)
      || p.tags.some(t => t.toLowerCase().includes(q));
  });
}

export function pickRandomPreset(excludeKey = '', allowR18 = false): PlayPreset {
  const pool = THEATER_PRESETS.filter(p => (allowR18 || !p.r18) && p.key !== excludeKey);
  const src = pool.length ? pool : THEATER_PRESETS;
  return src[Math.floor(Math.random() * src.length)];
}

// ==================== 片段注册（基调透镜可覆盖）====================
let _fragmentsRegistered = false;
function registerTheaterFragments(): void {
  if (_fragmentsRegistered) return;
  _fragmentsRegistered = true;
  for (const t of THEATER_TONES) {
    registerPromptTemplate({
      id: `theater.frag.tone.${t.key}`,
      appId: 'theater',
      appName: '小剧场',
      name: `基调 · ${t.name}`,
      desc: `选择「${t.name}」基调透镜时注入的氛围与笔调规则。`,
      vars: [],
      default: t.inject,
    });
  }
}
registerTheaterFragments();

export function getToneInject(toneKey: string): string {
  const id = `theater.frag.tone.${toneKey}`;
  if (!isPromptBlockEnabled(id)) return '';
  return getPromptText(id) || getTheaterTone(toneKey).inject;
}

export function getPresetRule(presetKey: string): string {
  const p = getTheaterPreset(presetKey);
  return p ? p.promptExtra : '';
}

export function theaterFragmentIds(): { tones: string[]; presets: string[] } {
  return {
    tones: THEATER_TONES.map(t => `theater.frag.tone.${t.key}`),
    presets: [],
  };
}

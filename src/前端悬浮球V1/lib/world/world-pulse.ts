// ============================================================================
// world-pulse.ts — 跨应用统一脉搏引擎（world.pulse + social.pulse）
//
// 核心价值：把原本分散在 5-10 个独立模块里的零碎调用，聚合为两枚高利用率按钮：
//   1. world.pulse  — 1 次 API 原子推进「世界态 + 订阅角色线 + 地点近况 + 微信涟漪」
//                     （复用 evolution-snapshot.ts 原子回滚，并推进世界钟）
//   2. social.pulse — 1 次 API 同步刷新用户勾选的社区与生活应用（世界论坛/微信/日记/日历）
//
// 触发策略（用户锁定）：
//   · 默认 triggerMode = 'manual'（仅用户手动一键触发，绝不暗中偷跑 API）
//   · 可在设置中切为 'auto_floor'，跟随主剧情每 N 楼自动后台跑 1 次。
// ============================================================================
import { WORLD_LS_KEYS, readWorldJson, writeWorldJson, readChatFloorMark, writeChatFloorMark, floorDeltaSince } from './world-store';
import { chatGenerate, readTavernFloors, getTavernFloorCount, parseLooseJson } from './ai-chat';
import { QUALITY_EVOLUTION, QUALITY_PROSE } from './prompt-kit';
import { registerPromptTemplate, getPromptText, fillTemplate } from './world-prompts';
import { getActiveWorldPack, buildWorldPackToneDirective } from './world-pack';
import { getWorldState, saveWorldState, mergeWorldUpdate, getWStateConfig, getSharedGlobalWbKeys } from './world-state-store';
import { getActors, getSubscriptions, addEntry as addEvoEntry, addChronicle, mergeActorGoals, mergeActorRelations, mergeActorGrowth } from './evolution-store';
import { ensureSession, appendTurn } from './memory';
import { getPlaces, mergePlacesUpdate } from './place-store';
import { captureEvolutionBase, stageEvolutionCandidate, commitStagedEvolution, readStagedEvolution, clearStagedEvolution, evolutionChatId } from './evolution-snapshot';
import { advanceClock, formatWorldClock, getWorldClock } from './world-clock';
import { getContacts } from './contacts';
import { getBoards, getForumSettings, createBoard as createForumBoard, createPost as createForumPost, addReply as addForumReply, setHotList as setForumHotList } from './forum-store';
import { buildEcoDirective } from './eco-kit';
import { listChats, createChat, appendMessage, incChatUnread, addMoment as addWechatMoment, addMomentComment as addWechatMomentComment } from './wechat-store';
import { addEntry as addDiaryEntry, DIARY_MOODS } from './diary-store';
import { addMemo as addCalMemo, getCalSettings } from './cal-store';
import { addNotes as addRedNotes } from './red-store';
import { addVideos as addBiliVideos } from './bili-store';
import { buildLedgerPromptBlock, applyLedgerDelta, addDashedLore } from './world-ledger-store';
import { buildInjectFromKeys } from './worldbook';
import { shouldAutoTrigger } from './auto-registry';
import { thToast } from './ui-kit';

// ---- 确定性三层变化罗盘（宏观气候 / 阶段推力 / 细节征兆，打破模式坍缩且不含任何元术语）----
const PULSE_CLIMATES = [
  '秩序松动期：各方手头都有未收尾的事务，容易因排期、人手或资源撞车。',
  '市井喧腾期：集市、活动或流言升温，公开场合的信息流动明显加快。',
  '暗流蓄势期：明面看似风平浪静，但几处旧账、悬念或私下试探悄悄往前拱了一步。',
  '资源吃紧期：某种常用物资、名额或时间窗口变紧，迫使各方重新权衡取舍。',
  '旧事回潮期：一桩先前搁置或半途而废的旧账重新冒头，牵动原有关系。',
  '日常微澜期：没有惊天动地的大事，但一连串阴差阳错的小插曲改变了今日气氛。',
  '节令换挡期：天气、时令或周期性考核/结算临近，各方都在赶最后一道坎。',
  '口碑分化期：同一件事在官方说法与坊间议论间裂出温差，观望与站队增多。',
] as const;

const PULSE_TWISTS = [
  '某项原以为稳妥的安排突然冒出小岔子，需要临时补救、延期或换人顶上。',
  '一则只传对了一半的风声在局部圈子扩散，引发当事方误判、尴尬或提前戒备。',
  '两名原本各忙各的角色或小团体因同一件物件、场地或名额意外撞面。',
  '某方在推进目标时遇到现实阻力（人手、经费、规矩或天气），不得不暂缓或变通。',
  '一次看似寻常的顺手帮忙或退让，意外撬动了原本僵持的小局面。',
  '原本暗中进行的筹备漏出一丝边角异动，被外人当作别的由头猜来猜去。',
  '两方在利益切分上没谈拢，表面维持礼数，私下各自留了一手。',
] as const;

const PULSE_OMENS = [
  '一处常去场所的营业时间、布告栏或常客构成出现细微反常。',
  '某位平时少露面的中层人物或跑腿伙计频繁出入同一片街区。',
  '一件不起眼的旧物、账单、药味或修补痕迹留在半公开角落。',
  '两三个不同圈子的路人恰巧都在议论同一项涨价、缺货或延期通知。',
  '一场突如其来的天气变化或交通耽搁，把几波人的行程错开了半拍。',
  '原本热闹的一桩旧话题热度迅速消退，大家的注意力被更贴身的小事拐走。',
] as const;

function buildPulseEcoDirective(): string {
  try {
    const fs = getForumSettings();
    const cs = getCalSettings();
    return buildEcoDirective([
      {
        label: '色情度', value: fs.ecoErotic ?? 25, fallback: 25,
        levels: ['严格保持纯洁清水，不出现色情露骨描写', '偶有轻度暧昧调侃，整体克制', '适度保留暧昧氛围与俏皮擦边，不喧宾夺主', '明显提升暧昧尺度与直白挑逗表达', '放开露骨成人向张力与社区尺度'],
      },
      {
        label: '肉欲度', value: fs.ecoCarnal ?? 25, fallback: 25,
        levels: ['保持素雅日常，不强调身体诱惑', '偶有穿搭与仪态描摹，点到即止', '适度展现身段气质与亲近拉扯', '突出身体曲线、气息与撩拨互动', '高强度聚焦感官与肉体张力'],
      },
      {
        label: '日常度', value: cs.ecoDaily ?? 50, fallback: 50,
        levels: ['聚焦事件冲突与大新闻，压缩琐碎日常', '偏重主线近况与话题，少量穿插生活细节', '事件波澜与烟火日常均衡交织', '以日常起居、八卦闲聊与生活烟火为主', '全力铺陈松弛治愈的日常烟火与市井琐事'],
      },
    ]);
  } catch { return ''; }
}

const CUE_POOLS = {
  steady: [
    '平稳生活流：以日常起居、市井琐事、季节物候与正常排期推进为主，允许部分线索保持 stall=true 风平浪静。',
    '平稳生活流：某处熟客往来、例行账目或教学/事务照常运转，只在细微处露出一丝人情冷暖。',
    '平稳生活流：没有突发大波澜，几方人手各自处理手头未完的小事，节奏舒缓自然。',
  ],
  warm: [
    '暖调契机：一次顺手相助、旧友偶遇、意外收到的好消息或节令筹备，悄悄改善了局部气氛。',
    '暖调契机：原本僵持的小误会或资源紧缺出现温和转机，各方多了几分松弛与默契。',
    '暖调契机：一桩有趣的小活动、新开铺面或意外收获，成了大家茶余饭后的轻松谈资。',
  ],
  tense: [
    '暗流张力：一则只传对一半的风声在局部发酵，或两方因排期/名额产生克制的试探与摩擦。',
    '暗流张力：一桩搁置的旧账重新冒头，明面维持礼数，私下各自留了一手。',
    '暗流张力：某种常用物资、时间窗口或人手突然吃紧，迫使相关方临时调整计划。',
  ],
} as const;

function pickWorldPulseSeed(packId: string, round: number, weights?: { steady?: number; warm?: number; tense?: number }): string {
  const str = `${packId}:${round}`;
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const wSteady = Math.max(0, Number(weights?.steady ?? 55));
  const wWarm = Math.max(0, Number(weights?.warm ?? 25));
  const wTense = Math.max(0, Number(weights?.tense ?? 20));
  const total = wSteady + wWarm + wTense || 100;
  const roll = (Math.abs(h >>> 3) % 1000) / 1000 * total;
  const bucket: keyof typeof CUE_POOLS = roll < wSteady ? 'steady' : roll < wSteady + wWarm ? 'warm' : 'tense';
  const cueLine = CUE_POOLS[bucket][Math.abs(h >>> 9) % CUE_POOLS[bucket].length];
  const c = PULSE_CLIMATES[Math.abs(h) % PULSE_CLIMATES.length];
  const t = PULSE_TWISTS[Math.abs(h >>> 7) % PULSE_TWISTS.length];
  const o = PULSE_OMENS[Math.abs(h >>> 14) % PULSE_OMENS.length];
  return `情绪配比抽签：${cueLine}\n宏观气候：${c}\n阶段推力：${t}\n细节征兆：${o}`;
}

/** 产后代码级硬审计：防终态线复燃、防换名膨胀、强制容量守恒 */
function auditWorldPulseOutput(prevState: ReturnType<typeof getWorldState>, incomingWs: any): any {
  if (!incomingWs || typeof incomingWs !== 'object') return incomingWs;
  const out = { ...incomingWs };
  if (Array.isArray(out.threads)) {
    const endedNames = new Set((prevState.threads || []).filter(t => t.stage === '收尾').map(t => t.name));
    const seen = new Set<string>();
    const cleaned = out.threads.filter((t: any) => {
      const name = String(t?.name || '').trim();
      if (!name || seen.has(name)) return false;
      seen.add(name);
      // 终态已收尾旧线禁止被 AI 无故复燃回苗头/发酵
      if (endedNames.has(name) && (t.stage === '苗头' || t.stage === '发酵')) return false;
      return true;
    });
    // 容量守恒：优先淘汰已收尾项，保留最多 12 条
    const active = cleaned.filter((t: any) => t.stage !== '收尾');
    const ended = cleaned.filter((t: any) => t.stage === '收尾');
    out.threads = [...active, ...ended].slice(0, 12);
  }
  return out;
}

function spanLabelFromMinutes(mins: number): string {
  if (mins <= 90) return '约一两小时';
  if (mins <= 240) return '约小半天';
  if (mins <= 480) return '约半天';
  if (mins <= 1440) return '约一天';
  return `约 ${Math.round(mins / 1440)} 天`;
}

// ---- 注册可编辑模板（世界脉搏 + 社区脉搏）----
registerPromptTemplate({
  id: 'world.pulse',
  appId: 'world',
  appName: '世界脉搏',
  name: '统一世界脉搏推演',
  desc: '一次原子推进世界态、订阅角色后台线、地点近况与公开微信涟漪。',
  vars: [
    { key: 'worldLabel', desc: '当前世界称谓' },
    { key: 'clock', desc: '当前世界时钟' },
    { key: 'span', desc: '本轮时间跨度' },
    { key: 'tone', desc: '本轮叙事基调' },
    { key: 'seed', desc: '本轮三层变化罗盘' },
    { key: 'state', desc: '当前世界态摘要 JSON' },
    { key: 'ledger', desc: '时间暗账（系统精确计日）' },
    { key: 'actors', desc: '待推进订阅角色清单' },
    { key: 'places', desc: '待更新地点清单' },
    { key: 'floors', desc: '最近剧情参考' },
  ],
  default:
    '为「{{worldLabel}}」协同推演主角镜头之外的 4 个后台维度，彼此因果咬合，直接输出纯 JSON 对象：\n' +
    '1. worldState：只输出有实质变化的维度，含 digest、threads（每条可标 agency:"world"|"player" 与 stall:true+stallReason 作为合法停滞出口；容量守恒，若新增线索须优先收束/淡出已终结旧线，勿换名重复已有线索）、palaceEntities（{name,duty,recent,mood}）、buzz、vibe、calendar、season、rivalries、clubs、variety、ranking、ambience3、incidents、secrets 等。digest 写 120~190 字群像速写，严禁出现主角名字。\n' +
    '2. actors：照抄原名为待推进订阅角色推演 {{span}} 里的独立生活，含 summary、mood、1~3 条含全名的 events、goals、relations、growth、自然撞面的 collided 与可外传的 rumor，纯私密不进 rumor。\n' +
    '3. places：照抄原名更新此刻现场光景，含具体动作画面 busy、不含正文在场主角的 who、光线声响气味与人流 mood，以及可察觉物理遗留痕迹 traces。\n' +
    '4. ripples：仅当确有公开风声或具体由头时给 0~2 条微信短消息 {speaker, message}，带离线忙碌痕迹与分寸，绝不泄私密，无由头给空数组。\n' +
    '5. ledgerUpdates（可选）：仅对状态有实际变化的时间暗账输出增量数组 [{title, kind:"condition"|"promise"|"cycle", statusText, action:"update"|"resolve", actors, dueDays}]，无变化给空数组；严格尊重 [用户锁定·勿改]。\n' +
    '6. lore（可选）：0~1 条不冲突的世界风物冷知识 {category, title, text}，丰满街巷俗语/旧物/规矩肌理。\n\n' +
    '推演纪律：\n' +
    '- 去中心化与禁超距感应：主动机须在不知晓主角未公开行动的前提下成立，严禁莫名心悸、感应波动或突然想起主角，抽掉主角相关句子后各线仍须自洽。\n' +
    '- 摄像头与渐进：写可见可闻言行与可验证结果，单轮只小步推进，允许 stall=true 风平浪静，严禁为制造戏剧性硬编冲突或灾难；势力结盟或决裂须经中间步骤。\n' +
    '- 信息分层与传闻流变：隐秘推进标 visibility="hidden" 绝不公开，外溢表象标 trace 并填 publicTrace；buzz 传闻按消退、扩散、趋近真相或加深偏差演进，填 truth 与 drift 体现口耳走样；事象用具体可检索专名。\n' +
    '- 将变化罗盘自然化入现场，绝不照抄原句。\n\n' +
    '世界时钟：{{clock}}，跨度：{{span}}\n基调：{{tone}}\n变化罗盘：\n{{seed}}\n\n当前世界态：\n{{state}}\n\n时间暗账（天数已由系统精确算好）：\n{{ledger}}\n\n待推进订阅角色：\n{{actors}}\n\n待更新地点：\n{{places}}\n\n最近剧情参考：\n{{floors}}',
});

registerPromptTemplate({
  id: 'social.pulse',
  appId: 'social',
  appName: '社区脉搏',
  name: '跨平台社区联动刷新',
  desc: '一次同步刷新已勾选的社区与生活应用。',
  vars: [
    { key: 'worldLabel', desc: '当前世界称谓' },
    { key: 'specs', desc: '已启用平台的字段要求' },
    { key: 'tone', desc: '本轮基调与次元壁口径' },
    { key: 'digest', desc: '世界后台近况' },
    { key: 'cast', desc: '具名角色池' },
    { key: 'floors', desc: '最近剧情参考' },
  ],
  default:
    '为「{{worldLabel}}」同步生成下列已启用社区与生活平台的联动内容，只输出已列顶层键，直接返回纯 JSON 对象：\n' +
    '{{specs}}\n\n' +
    '社区规则：\n' +
    '1. 去中心化噪音配额：公域平台约八成是普通居民的日常生活、行业琐事、物价吐槽、流行风尚与公共闲聊，至多两成间接呼应近期公开事件；主角不无故登榜，严禁把主线剧情直译成报道。\n' +
    '2. 观点碰撞与水平分层：同一话题须同时出现支持、质疑、调侃、抬杠与歪楼；混搭老手行话简评、中坚长篇分析偶被打脸与新手直白提问，篇幅长短错落。\n' +
    '3. 禁水评与模板名：拉黑「楼上说得对」「学到了」「顶一个」「666」「太强了」及作文式收尾；路人昵称暗示职业脾气，严禁路人甲或用户123。\n' +
    '4. 信息隔离与私密质感：公域只讨论公开事实或走样传闻，对仅有端倪的异常只允许猜测绝不点破内情；私人日记写白天不肯明说的真心话，删改痕迹整篇不超过 3 处。\n' +
    '5. 口吻与载体严格服从下方基调与次元壁设定。\n\n' +
    '基调与口吻：{{tone}}\n世界后台近况：{{digest}}\n具名角色池：\n{{cast}}\n\n最近剧情参考：\n{{floors}}',
});

export type PulseSocialAppId = 'forum' | 'wechat' | 'diary' | 'cal';
export type PulseExtendedSocialAppId = PulseSocialAppId | 'red' | 'bili';

export type WorldPulseConfig = {
  /** 后台自动推进互斥总闸：'pulse'=省额度聚合模式（默认，仅跑脉搏）；'granular'=精细分模块模式（仅跑订阅组+世界态） */
  bgAutoMode: 'pulse' | 'granular';
  /** 'manual' = 默认仅手动一键触发；'auto_floor' = 跟随主剧情每 N 楼自动后台跑 1 次 */
  triggerMode: 'manual' | 'auto_floor';
  /** auto_floor 模式下的间隔楼层数 */
  intervalFloors: number;
  /** 后台自动运行模式：world = 仅世界脉搏；social = 仅社区脉搏；both = 交替各跑 1 次 */
  autoTarget: 'world' | 'social' | 'both';
  /** social.pulse 要同步更新哪些应用 */
  enabledSocialApps: PulseExtendedSocialAppId[];
  /** 读取最近正文楼层数 */
  readFloors: number;
  /** 本地加权 Cue 情绪抽签配比（平稳生活流 / 暖调契机 / 暗流张力，默认 55/25/20） */
  cueWeights?: { steady: number; warm: number; tense: number };
  /** 覆盖 API 预设名（空=沿用套件活动预设） */
  aiPresetName: string;
  lastWorldFloor: number;
  lastSocialFloor: number;
  lastRunAt: number;
};

const LS_PULSE_CFG = '_th_world_pulse_cfg_v1';

export const DEFAULT_PULSE_CONFIG: WorldPulseConfig = {
  bgAutoMode: 'pulse',
  triggerMode: 'manual',
  intervalFloors: 5,
  autoTarget: 'world',
  enabledSocialApps: ['forum', 'wechat', 'diary'],
  readFloors: 4,
  aiPresetName: '',
  lastWorldFloor: 0,
  lastSocialFloor: 0,
  lastRunAt: 0,
};

export function getPulseConfig(): WorldPulseConfig {
  const raw = readWorldJson<Partial<WorldPulseConfig>>(LS_PULSE_CFG, {});
  const merged: WorldPulseConfig = { ...DEFAULT_PULSE_CONFIG, ...(raw || {}) };
  if (merged.bgAutoMode !== 'granular') merged.bgAutoMode = 'pulse';
  if (merged.triggerMode !== 'auto_floor') merged.triggerMode = 'manual';
  if (!Number.isFinite(merged.intervalFloors) || merged.intervalFloors < 1) merged.intervalFloors = 5;
  if (!Array.isArray(merged.enabledSocialApps) || !merged.enabledSocialApps.length) {
    merged.enabledSocialApps = DEFAULT_PULSE_CONFIG.enabledSocialApps.slice();
  } else {
    const valid = new Set<PulseExtendedSocialAppId>(['forum', 'wechat', 'red', 'bili', 'diary', 'cal']);
    const cleaned = merged.enabledSocialApps.filter(id => valid.has(id));
    merged.enabledSocialApps = cleaned.length ? cleaned : DEFAULT_PULSE_CONFIG.enabledSocialApps.slice();
  }
  merged.lastWorldFloor = readChatFloorMark('pulse.world', merged.lastWorldFloor || 0);
  merged.lastSocialFloor = readChatFloorMark('pulse.social', merged.lastSocialFloor || 0);
  return merged;
}

export function savePulseConfig(patch: Partial<WorldPulseConfig>): WorldPulseConfig {
  const prev = getPulseConfig();
  const next = { ...prev, ...patch };
  if ('lastWorldFloor' in patch) writeChatFloorMark('pulse.world', next.lastWorldFloor || 0);
  if ('lastSocialFloor' in patch) writeChatFloorMark('pulse.social', next.lastSocialFloor || 0);
  const { lastWorldFloor: _lw, lastSocialFloor: _ls, ...globalPart } = next;
  writeWorldJson(LS_PULSE_CFG, globalPart);
  return next;
}

let _pulseBusy = false;
export function isPulseBusy(): boolean {
  return _pulseBusy;
}

export type PulseRunReport = {
  id: string;
  kind: 'world' | 'social';
  at: number;
  elapsedMs: number;
  ok: boolean;
  summaryLine: string;
  clockAfter?: string;
  worldDigest?: string;
  actorUpdates?: Array<{ name: string; mood?: string; summary: string; rumor?: string; eventsCount: number }>;
  placeUpdates?: Array<{ name: string; busy?: string; mood?: string; traces?: string }>;
  socialItems?: Array<{ app: string; title: string; preview: string }>;
  error?: string;
};

const LS_PULSE_REPORTS = '_th_world_pulse_reports_v1';
function savePulseReport(rep: PulseRunReport): void {
  const prev = getPulseReports();
  const next = [rep, ...prev].slice(0, 8);
  writeWorldJson(LS_PULSE_REPORTS, next);
}
export function getPulseReports(): PulseRunReport[] {
  const arr = readWorldJson<PulseRunReport[]>(LS_PULSE_REPORTS, []);
  return Array.isArray(arr) ? arr : [];
}
export function getLastPulseReport(): PulseRunReport | null {
  return getPulseReports()[0] || null;
}
export function clearPulseReports(): void {
  writeWorldJson(LS_PULSE_REPORTS, []);
}

function normDiaryMood(v: unknown): string | undefined {
  const s = String(v || '').trim();
  if (!s) return undefined;
  return DIARY_MOODS.find(m => m.id === s || m.label === s || s.includes(m.label))?.id;
}

function todayDateKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function ensureSingleWxChat(contactId: string, name: string) {
  const hit = listChats().find(c => c.kind === 'single' && c.contactIds.includes(contactId));
  return hit || createChat({ kind: 'single', name, contactIds: [contactId] });
}

/**
 * 1 次 API 原子推进：世界态 + 订阅角色后台线 + 地点近况 + 公开微信涟漪。
 */
export async function runWorldPulse(opts?: { silent?: boolean }): Promise<boolean> {
  if (_pulseBusy) {
    if (!opts?.silent) thToast('世界脉搏正在运行，请稍候', 'warn');
    return false;
  }
  _pulseBusy = true;
  const _t0 = Date.now();
  try {
    const cfg = getPulseConfig();
    const wsCfg = getWStateConfig();
    const pack = getActiveWorldPack();
    const state = getWorldState();
    const allChars = getActors().filter(a => a.source !== 'world');
    const worldLines = getActors().filter(a => a.source === 'world').slice(0, 2);
    const subActorIds = new Set<string>();
    try {
      for (const sub of getSubscriptions()) {
        if (sub.enabled && Array.isArray(sub.actorIds)) sub.actorIds.forEach(id => subActorIds.add(id));
      }
    } catch { /* ignore */ }
    const subscribed = allChars.filter(a => subActorIds.has(a.id));
    const prioritized = subscribed.length ? subscribed : allChars.filter(a => a.pinned || a.injectEnabled);
    const actors = [...(prioritized.length ? prioritized : allChars).slice(0, 4), ...worldLines];
    const places = getPlaces().slice(0, 6);
    const wbKeys = getSharedGlobalWbKeys();
    const wbText = wbKeys.length ? await buildInjectFromKeys(wbKeys) : '';
    const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';
    const clock = getWorldClock();
    const advanceMins = Math.max(30, Number(clock.perRoundMinutes) || 360);
    const spanLabel = spanLabelFromMinutes(advanceMins);
    const clockText = (() => { try { return formatWorldClock(clock); } catch { return ''; } })();

    const actorLines = actors.length
      ? actors.map(a => {
          const last = a.timeline.at(-1)?.summary || '暂无既往记录';
          const openGoals = (a.goals || []).filter(g => !g.resolved).slice(0, 2).map(g => g.text).join('；');
          return `- ${a.name}（${a.persona ? a.persona.slice(0, 60) : '按设定'}）｜近况：${last.slice(0, 80)}${openGoals ? `｜惦记：${openGoals}` : ''}`;
        }).join('\n')
      : '（暂无订阅角色线，actors 可留空）';
    const placeLines = places.length
      ? places.map(p => `- ${p.name}（近况：${p.busy || '平常'}，出没：${p.who || '按设定'}，氛围：${p.mood || '平和'}${p.traces ? `，上次留痕：${p.traces}` : ''}）`).join('\n')
      : '（暂无已建地点，places 可留空）';
    const compactState = JSON.stringify({
      round: state.round,
      digest: state.digest,
      threads: state.threads.slice(0, 6),
      palaceEntities: (state.palaceEntities || []).slice(0, 8),
      palaces: state.palaces.slice(0, 6),
      buzz: state.buzz.slice(0, 5).map(({ quiet, ...w }) => { void quiet; return w; }),
      vibe: state.vibe,
      ambience3: state.ambience3,
      calendar: state.calendar,
      season: state.season.slice(0, 3),
      rivalries: state.rivalries.slice(0, 4),
      clubs: state.clubs.slice(0, 4),
      variety: state.variety.slice(0, 3),
      ranking: state.ranking ? { title: state.ranking.title, note: state.ranking.note, top: state.ranking.entries.slice(0, 5) } : null,
      incidents: (state.incidents || []).slice(0, 3),
      secrets: state.secrets.slice(0, 4),
    });

    const prevStaged = readStagedEvolution();
    if (prevStaged && prevStaged.status !== 'committed') {
      if (prevStaged.status === 'conflict' || prevStaged.status === 'failed') {
        clearStagedEvolution();
      } else {
        if (!opts?.silent) thToast('存在未处理的待定快照，已跳过本次世界脉搏', 'warn');
        return false;
      }
    }
    const base = captureEvolutionBase(
      [
        WORLD_LS_KEYS.wstate,
        WORLD_LS_KEYS.evolution,
        WORLD_LS_KEYS.places,
        WORLD_LS_KEYS.ledger,
        '_th_world_clock_v1',
        WORLD_LS_KEYS.memIndex,
        '_th_world_mem_provenance_v1',
        ...actors.map(a => WORLD_LS_KEYS.memPrefix + 'evo_' + a.id),
      ],
      actors.map(a => a.id),
    );
    if (!base) {
      if (!opts?.silent) thToast('演化对象已锁定或存在未处理的待定快照，已跳过本次世界脉搏', 'warn');
      return false;
    }

    const tone = wsCfg.tonePrompt?.trim() || buildWorldPackToneDirective();
    const seed = pickWorldPulseSeed(pack.id, state.round, cfg.cueWeights);
    const ledgerBlock = buildLedgerPromptBlock();
    const activeThreadNames = (state.threads || []).filter(t => t.stage !== '收尾').map(t => t.name).filter(Boolean);
    const dedupGuard = activeThreadNames.length
      ? `\n\n【活跃线索去重清单（严禁换名重复起线；新增新线须同轮收束/淡出已终结旧线）】${activeThreadNames.join('、')}`
      : '';
    const rawTpl = getPromptText('world.pulse');
    const tpl = fillTemplate(rawTpl, {
      worldLabel: pack.worldLabel,
      clock: clockText || '按正文对齐',
      span: spanLabel,
      tone,
      seed,
      state: compactState,
      ledger: ledgerBlock,
      actors: actorLines,
      places: placeLines,
      floors: floors || '（无）',
    });
    const ledgerFallback = !rawTpl.includes('{{ledger}}') && ledgerBlock
      ? `\n\n时间暗账（天数已由系统精确算好）：\n${ledgerBlock}`
      : '';
    const ecoBlock = buildPulseEcoDirective();
    const system = (wbText ? `【绑定设定（唯一事实来源）】\n${wbText}\n\n` : '') + tpl + ledgerFallback + dedupGuard + (ecoBlock ? `\n\n${ecoBlock}` : '');

    const raw = await chatGenerate({
      system,
      user: `请为「${pack.worldLabel}」执行一轮统一世界脉搏推演（跨度：${spanLabel}），只输出 JSON。`,
      aiPresetName: cfg.aiPresetName || wsCfg.aiPresetName || undefined,
      shouldStream: false,
      qualityBlocks: QUALITY_EVOLUTION,
      promptId: 'world.pulse',
      actionId: 'world.pulse',
      appId: 'world',
    });
    const parsed = parseLooseJson(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('世界脉搏返回结果无效');

    const applyUpdates = (data: any) => {
      if (data.worldState && typeof data.worldState === 'object') {
        const auditedWs = auditWorldPulseOutput(getWorldState(), data.worldState);
        const nextWs = mergeWorldUpdate(getWorldState(), auditedWs);
        nextWs.round = (getWorldState().round || 0) + 1;
        saveWorldState(nextWs);
        const gist = auditedWs.digest || auditedWs.incidents?.[0]?.text || '';
        if (gist) addChronicle({ text: String(gist).slice(0, 120), actorName: `${pack.worldLabel}后台` });
      }
      if (Array.isArray(data.actors) && actors.length) {
        const byName = new Map(actors.map(a => [a.name, a]));
        for (const item of data.actors) {
          const a = byName.get(String(item?.name || '').trim());
          if (!a || !item?.summary) continue;
          const collided = Array.isArray(item.collided) ? item.collided.map((x: any) => String(x).trim()).filter(Boolean) : undefined;
          const goals = Array.isArray(item.goals)
            ? item.goals.map((g: any) => ({
                text: String(g?.text || '').trim(),
                stage: Number.isFinite(Number(g?.stage)) ? Number(g.stage) : undefined,
                status: g?.status ? String(g.status).trim() : undefined,
                secret: !!g?.secret,
                resolved: !!g?.resolved,
              })).filter((g: any) => g.text)
            : [];
          const relations = Array.isArray(item.relations)
            ? item.relations.map((r: any) => ({ to: String(r?.to || '').trim(), tie: String(r?.tie || '').trim() })).filter((r: any) => r.to && r.tie)
            : [];
          const growth = Array.isArray(item.growth)
            ? item.growth.map((g: any) => ({ kind: g?.kind ? String(g.kind).trim() : undefined, text: String(g?.text || '').trim(), worldTime: clockText || undefined })).filter((g: any) => g.text)
            : [];
          const summaryText = String(item.summary).trim();
          const eventsList = Array.isArray(item.events) ? item.events.map((x: any) => String(x).trim()).filter(Boolean) : [];
          addEvoEntry(a.id, {
            span: spanLabel,
            worldTime: clockText || undefined,
            summary: summaryText,
            events: eventsList,
            mood: item.mood ? String(item.mood).trim() : undefined,
            rumor: item.rumor ? String(item.rumor).trim() : undefined,
            goalsTouched: goals.length ? goals.map((g: any) => g.text).slice(0, 4) : undefined,
            collided: collided?.length ? collided : undefined,
          });
          if (goals.length && a.source !== 'world') mergeActorGoals(a.id, goals);
          if (relations.length) mergeActorRelations(a.id, relations);
          if (growth.length && a.source !== 'world') mergeActorGrowth(a.id, growth);
          // 同步写入独立演化记忆会话，彻底消除「世界脉搏」与「单推/联推」之间的失忆断链
          try {
            const sid = 'evo_' + a.id;
            ensureSession({ id: sid, appId: 'evolution', appName: '世界演化', title: a.name });
            appendTurn(sid, 'user', `世界脉搏推演（${spanLabel}）`);
            appendTurn(sid, 'assistant', summaryText + (eventsList.length ? '\n关键事件：' + eventsList.join('；') : ''));
          } catch { /* ignore */ }
        }
      }
      if (Array.isArray(data.places) && data.places.length) {
        mergePlacesUpdate(
          data.places
            .filter((p: any) => p && p.name && p.busy)
            .map((p: any) => ({
              name: String(p.name),
              busy: String(p.busy),
              who: p.who ? String(p.who) : undefined,
              mood: p.mood ? String(p.mood) : undefined,
              traces: p.traces !== undefined ? String(p.traces) : undefined,
            })),
        );
      }
      if (Array.isArray(data.ledgerUpdates) && data.ledgerUpdates.length) {
        const normalizedLedger = data.ledgerUpdates.map((item: any) => (
          item && typeof item === 'object' && !item.action && item.op ? { ...item, action: item.op } : item
        ));
        try { applyLedgerDelta(normalizedLedger); } catch { /* ignore */ }
      }
      const loreCandidate = (data.lore && typeof data.lore === 'object' && data.lore.title && data.lore.text)
        ? data.lore
        : (Array.isArray(data.dashedLore) ? data.dashedLore.find((x: any) => x && x.title && x.text) : null);
      if (loreCandidate) {
        try { addDashedLore({ category: loreCandidate.category || loreCandidate.tag, title: loreCandidate.title, text: loreCandidate.text }); } catch { /* ignore */ }
      }
      try { if (getWorldClock().autoAdvance) advanceClock(advanceMins); } catch { /* ignore */ }
    };

    const staged = stageEvolutionCandidate(base, parsed);
    if (!staged) throw new Error('世界脉搏候选无法暂存，已中止写入');
    const status = commitStagedEvolution(staged, applyUpdates);
    if (status !== 'committed') {
      if (status === 'conflict' || status === 'failed') clearStagedEvolution();
      throw new Error(`世界脉搏事务提交未完成（${status}）`);
    }

    // 微信涟漪写入（非关键事务，单条容错）
    let rippleCount = 0;
    const rippleItems: Array<{ app: string; title: string; preview: string }> = [];
    if (Array.isArray(parsed.ripples)) {
      const contacts = getContacts().filter(c => !c.isUser);
      for (const r of parsed.ripples.slice(0, 2)) {
        const sp = String(r?.speaker || '').trim();
        const msg = String(r?.message || '').trim();
        if (!sp || !msg) continue;
        const c = contacts.find(x => x.name === sp);
        if (!c) continue;
        const chat = ensureSingleWxChat(c.id, c.name);
        appendMessage(chat.id, { senderId: c.id, kind: 'text', content: msg });
        incChatUnread(chat.id, 1);
        rippleCount++;
        rippleItems.push({ app: '微信涟漪', title: sp, preview: msg.slice(0, 120) });
      }
    }

    const clockAfter = (() => { try { return formatWorldClock(getWorldClock()); } catch { return clockText; } })();
    const actorUpdates = Array.isArray(parsed.actors)
      ? parsed.actors
          .filter((item: any) => item && item.name && item.summary)
          .map((item: any) => ({
            name: String(item.name).trim(),
            mood: item.mood ? String(item.mood).trim() : undefined,
            summary: String(item.summary).trim(),
            rumor: item.rumor ? String(item.rumor).trim() : undefined,
            eventsCount: Array.isArray(item.events) ? item.events.length : 0,
          }))
      : [];
    const placeUpdates = Array.isArray(parsed.places)
      ? parsed.places
          .filter((p: any) => p && p.name && p.busy)
          .map((p: any) => ({
            name: String(p.name).trim(),
            busy: String(p.busy).trim(),
            mood: p.mood ? String(p.mood).trim() : undefined,
            traces: p.traces ? String(p.traces).trim() : undefined,
          }))
      : [];
    const parts = [
      parsed.worldState ? '世界态' : '',
      actorUpdates.length ? `${actorUpdates.length}条角色线` : '',
      placeUpdates.length ? `${placeUpdates.length}处地点` : '',
      rippleCount ? `${rippleCount}条微信涟漪` : '',
    ].filter(Boolean);
    savePulseReport({
      id: `wp-${Date.now().toString(36)}`,
      kind: 'world',
      at: Date.now(),
      elapsedMs: Date.now() - _t0,
      ok: true,
      summaryLine: parts.join(' + ') || '已完成推进',
      clockAfter,
      worldDigest: parsed.worldState?.digest ? String(parsed.worldState.digest).trim() : undefined,
      actorUpdates,
      placeUpdates,
      socialItems: rippleItems,
    });
    savePulseConfig({ lastWorldFloor: getTavernFloorCount(), lastRunAt: Date.now() });
    try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('th-world-pulse-committed')); } catch { /* ignore */ }
    if (!opts?.silent) {
      thToast(`世界脉搏已同步：${parts.join(' + ') || '已完成'}（已在世界演化展示明细）`, 'success');
    }
    return true;
  } catch (err) {
    console.error('[world-pulse] runWorldPulse failed', err);
    const errMsg = err instanceof Error ? err.message : String(err);
    savePulseReport({
      id: `wp-err-${Date.now().toString(36)}`,
      kind: 'world',
      at: Date.now(),
      elapsedMs: Date.now() - _t0,
      ok: false,
      summaryLine: '世界脉搏失败',
      error: errMsg,
    });
    if (!opts?.silent) thToast('世界脉搏失败：' + errMsg, 'error');
    return false;
  } finally {
    _pulseBusy = false;
  }
}

/**
 * 1 次 API 跨应用社区联动刷新（微博 / 论坛 / 微信 / 日记 / 日历按用户勾选同步产出）。
 */
export async function runSocialPulse(opts?: { silent?: boolean; apps?: PulseExtendedSocialAppId[] }): Promise<boolean> {
  if (_pulseBusy) {
    if (!opts?.silent) thToast('社区脉搏正在运行，请稍候', 'warn');
    return false;
  }
  _pulseBusy = true;
  const _t0 = Date.now();
  try {
    const startChatId = evolutionChatId();
    const cfg = getPulseConfig();
    const enabled = (opts?.apps && opts.apps.length ? opts.apps : cfg.enabledSocialApps).slice();
    if (!enabled.length) {
      if (!opts?.silent) thToast('请先在设置里勾选至少一个要联动的社区应用', 'warn');
      return false;
    }
    const pack = getActiveWorldPack();
    const wsCfg = getWStateConfig();
    const state = getWorldState();
    const contacts = getContacts().filter(c => !c.isUser).slice(0, 12);
    const boards = getBoards().filter(b => (b.type || 'forum') === 'forum').slice(0, 5);
    const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';
    const wbKeys = getSharedGlobalWbKeys();
    const wbText = wbKeys.length ? await buildInjectFromKeys(wbKeys) : '';

    const castText = contacts.length
      ? contacts.map(c => `- ${c.name}${c.relationship ? `（${c.relationship}）` : ''}${c.persona ? `：${c.persona.slice(0, 50)}` : ''}`).join('\n')
      : '（无具名联系人，可合理虚构路人或按设定起名）';
    const boardText = boards.length ? boards.map(b => b.name).join('、') : '综合讨论';

    const appSpecs: string[] = [];
    if (enabled.includes('forum')) {
      appSpecs.push(`· forum：{posts:[1-2条新帖，含 boardName(从「${boardText}」选)/title/author/content/replies:[2-3条楼层回帖]], hot:[3条全网热搜 {keyword,tag,desc}]}`);
    }
    if (enabled.includes('wechat')) {
      appSpecs.push('· wechat：{messages:[0-1条具名联系人主动私聊 {speaker,text}], moments:[1条朋友圈 {speaker,text,comments:[1-2条熟人评论]}]}');
    }
    if (enabled.includes('red')) {
      appSpecs.push('· red：[1-2条小红书图文笔记 {author, title, body(80-160字生活种草/吃瓜/日常口吻), category, topics:[1-3个], coverDesc(25-45字画面中文描述)}]');
    }
    if (enabled.includes('bili')) {
      appSpecs.push('· bili：[1-2条B站视频 {up, title, partition, duration(如"06:42"), desc, coverDesc(25-45字封面描述), danmus:[2-3条简短弹幕]}]');
    }
    if (enabled.includes('diary')) {
      appSpecs.push('· diary：{author(选一位具名角色), title, body(200-350字第一人称私密手记), mood, summary(一句话要点), tags:[1-3个]}');
    }
    if (enabled.includes('cal')) {
      appSpecs.push(`· cal：[1-2条近期日程/待办 {dateKey(默认${todayDateKey()}), time, title, note}]`);
    }

    // 丰富全网联动输入：整合大势 + 公开线索 + 坊间传闻 + 最新离场角色动态 + 地点近况（严格过滤 hidden）
    const richDigestParts: string[] = [];
    if (state.digest) richDigestParts.push(`大势：${state.digest}`);
    const pubThreads = (state.threads || []).filter(t => !t.stall && t.visibility !== 'hidden' && (t.visibility !== 'trace' || !!t.publicTrace)).slice(0, 2);
    if (pubThreads.length) {
      richDigestParts.push('公开线索：' + pubThreads.map(t => `「${t.name}」${t.visibility === 'trace' ? t.publicTrace : t.desc}`).join('；'));
    }
    const pubBuzz = (state.buzz || []).filter(b => b.spread >= 2 && b.content).slice(0, 2);
    if (pubBuzz.length) richDigestParts.push('传闻：' + pubBuzz.map(b => b.content).join('；'));
    const recentActors = getActors().filter(a => a.source !== 'world' && a.timeline.length > 0)
      .map(a => ({ name: a.name, rumor: String(a.timeline[a.timeline.length - 1]?.rumor || '').trim() }))
      .filter(a => a.rumor)
      .slice(0, 3)
      .map(a => `${a.name}：${a.rumor.slice(0, 60)}`);
    if (recentActors.length) richDigestParts.push('近期人物风声：' + recentActors.join('；'));
    const recentPlaces = getPlaces().filter(p => p.busy).slice(0, 2).map(p => `${p.name}（${p.busy.slice(0, 45)}）`);
    if (recentPlaces.length) richDigestParts.push('地点动静：' + recentPlaces.join('；'));
    const richDigest = richDigestParts.join('\n') || '（按近期公开动态发挥）';

    const tone = wsCfg.tonePrompt?.trim() || buildWorldPackToneDirective();
    const tpl = fillTemplate(getPromptText('social.pulse'), {
      worldLabel: pack.worldLabel,
      specs: appSpecs.join('\n'),
      tone,
      digest: richDigest,
      cast: castText,
      floors: floors || '（无）',
    });
    const ecoBlock = buildPulseEcoDirective();
    const system = (wbText ? `【绑定设定】\n${wbText}\n\n` : '') + tpl + (ecoBlock ? `\n\n${ecoBlock}` : '');

    const raw = await chatGenerate({
      system,
      user: `请一次性同步生成已勾选平台（${enabled.join('/')}）的联动动态，只输出 JSON。`,
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: false,
      qualityBlocks: enabled.includes('diary') ? QUALITY_PROSE : QUALITY_EVOLUTION,
      promptId: 'social.pulse',
      actionId: 'social.pulse',
      appId: 'social',
    });
    if (evolutionChatId() !== startChatId) {
      return false;
    }
    const obj = parseLooseJson(raw);
    if (!obj || typeof obj !== 'object') throw new Error('社区脉搏返回结果无效');

    const summaryParts: string[] = [];
    const socialItems: Array<{ app: string; title: string; preview: string }> = [];

    if (enabled.includes('forum') && obj.forum && typeof obj.forum === 'object') {
      if (Array.isArray(obj.forum.hot) && obj.forum.hot.length) {
        const hotItems = obj.forum.hot
          .filter((h: any) => h?.keyword)
          .slice(0, 6)
          .map((h: any, i: number) => ({
            rank: i + 1,
            keyword: String(h.keyword).trim(),
            tag: h.tag ? String(h.tag).trim() : undefined,
            desc: h.desc ? String(h.desc).trim() : undefined,
          }));
        if (hotItems.length) {
          setForumHotList(hotItems);
          socialItems.push({ app: '论坛热搜', title: `更新 ${hotItems.length} 条热搜`, preview: hotItems.map((h: any) => `#${h.keyword}#`).join(' · ') });
        }
      }
      if (Array.isArray(obj.forum.posts) && obj.forum.posts.length) {
        if (!boards.length) {
          const fallbackName = String(obj.forum.posts[0]?.boardName || '').trim() || '综合讨论';
          boards.push(createForumBoard({ name: fallbackName, desc: '全网联动自动创建的综合板块' }));
        }
        let fPosts = 0;
        for (const fp of obj.forum.posts.slice(0, 3)) {
          const title = String(fp?.title || '').trim();
          const content = String(fp?.content || '').trim();
          if (!title || !content) continue;
          const targetBoard = boards.find(b => b.name === String(fp?.boardName || '').trim()) || boards[0];
          const author = String(fp?.author || '匿名').trim();
          const post = createForumPost({
            boardId: targetBoard.id, title, content,
            author, isAi: true,
          });
          if (Array.isArray(fp?.replies)) {
            for (const rp of fp.replies.slice(0, 4)) {
              const rc = String(rp?.content || '').trim();
              if (rc) addForumReply(post.id, { author: String(rp?.author || '路人').trim(), content: rc, replyTo: rp?.replyTo ? String(rp.replyTo) : undefined, isAi: true });
            }
          }
          socialItems.push({ app: `论坛·${targetBoard.name}`, title, preview: `${author}：${content.slice(0, 90)}` });
          fPosts++;
        }
        if (fPosts) summaryParts.push(`论坛${fPosts}帖`);
      }
    }

    if (enabled.includes('wechat') && obj.wechat && typeof obj.wechat === 'object') {
      let wxN = 0;
      if (Array.isArray(obj.wechat.messages)) {
        for (const m of obj.wechat.messages.slice(0, 2)) {
          const sp = String(m?.speaker || '').trim();
          const txt = String(m?.text || '').trim();
          const c = contacts.find(x => x.name === sp);
          if (c && txt) {
            const ch = ensureSingleWxChat(c.id, c.name);
            appendMessage(ch.id, { senderId: c.id, kind: 'text', content: txt });
            incChatUnread(ch.id, 1);
            socialItems.push({ app: '微信私聊', title: sp, preview: txt.slice(0, 90) });
            wxN++;
          }
        }
      }
      if (Array.isArray(obj.wechat.moments)) {
        for (const mo of obj.wechat.moments.slice(0, 2)) {
          const sp = String(mo?.speaker || '').trim();
          const txt = String(mo?.text || '').trim();
          if (!sp || !txt) continue;
          const c = contacts.find(x => x.name === sp);
          const created = addWechatMoment({ authorId: c ? c.id : sp, text: txt });
          if (Array.isArray(mo?.comments)) {
            for (const cm of mo.comments.slice(0, 3)) {
              const ct = String(cm?.text || '').trim();
              const cmSp = String(cm?.speaker || '好友').trim();
              const cmC = contacts.find(x => x.name === cmSp);
              if (ct) addWechatMomentComment(created.id, cmC ? cmC.id : cmSp, ct);
            }
          }
          socialItems.push({ app: '朋友圈', title: sp, preview: txt.slice(0, 90) });
          wxN++;
        }
      }
      if (wxN) summaryParts.push(`微信${wxN}条`);
    }

    if (enabled.includes('red') && Array.isArray(obj.red) && obj.red.length) {
      const notes = obj.red
        .filter((x: any) => x && (x.title || x.body || x.content))
        .slice(0, 3)
        .map((x: any) => ({
          author: String(x.author || '路人笔记').trim(),
          title: String(x.title || '今日随拍').trim(),
          body: String(x.body || x.content || '').trim(),
          category: String(x.category || x.tag || '日常').trim(),
          topics: Array.isArray(x.topics) ? x.topics.map((t: any) => String(t).replace(/^#/, '').trim()).filter(Boolean) : [],
          coverDesc: x.coverDesc ? String(x.coverDesc).trim() : undefined,
          imgCount: 1,
        }));
      if (notes.length) {
        addRedNotes(notes, 'recommend');
        for (const n of notes) socialItems.push({ app: '小红书', title: `${n.author} · ${n.title}`, preview: n.body.slice(0, 90) });
        summaryParts.push(`小红书${notes.length}篇`);
      }
    }

    if (enabled.includes('bili') && Array.isArray(obj.bili) && obj.bili.length) {
      const vids = obj.bili
        .filter((x: any) => x && x.title)
        .slice(0, 3)
        .map((x: any) => {
          const rawDanmus = Array.isArray(x.danmus) ? x.danmus : (Array.isArray(x.danmaku) ? x.danmaku : []);
          return {
            up: String(x.up || '路人UP').trim(),
            title: String(x.title).trim(),
            partition: String(x.partition || x.zone || '生活').trim(),
            duration: String(x.duration || '05:20').trim(),
            views: `${(Math.random() * 8 + 0.4).toFixed(1)}万`,
            desc: x.desc ? String(x.desc).trim() : '',
            coverDesc: x.coverDesc ? String(x.coverDesc).trim() : undefined,
            danmus: rawDanmus
              .map((d: any, idx: number) => ({ id: `dm_${Date.now().toString(36)}_${idx}`, text: String(d || '').trim() })).filter((d: any) => d.text),
            comments: [],
          };
        });
      if (vids.length) {
        addBiliVideos(vids);
        for (const v of vids) socialItems.push({ app: 'B站', title: `${v.up} · ${v.title}`, preview: (v.desc || v.coverDesc || v.partition).slice(0, 90) });
        summaryParts.push(`B站${vids.length}条`);
      }
    }

    if (enabled.includes('diary') && obj.diary && typeof obj.diary === 'object') {
      const body = String(obj.diary.body || '').trim();
      const author = String(obj.diary.author || '').trim();
      if (body && author) {
        const dTitle = String(obj.diary.title || '无题').trim();
        addDiaryEntry({
          title: dTitle,
          body,
          author,
          pov: 'char',
          dateLabel: todayDateKey(),
          mood: normDiaryMood(obj.diary.mood),
          summary: obj.diary.summary ? String(obj.diary.summary).trim() : undefined,
          tags: Array.isArray(obj.diary.tags) ? obj.diary.tags.map((t: any) => String(t).replace(/^#/, '')) : [],
        });
        socialItems.push({ app: '日记', title: `${author} · ${dTitle}`, preview: (obj.diary.summary ? String(obj.diary.summary) : body).slice(0, 90) });
        summaryParts.push(`${author}日记1篇`);
      }
    }

    if (enabled.includes('cal') && Array.isArray(obj.cal)) {
      let cN = 0;
      for (const item of obj.cal.slice(0, 2)) {
        const title = String(item?.title || '').trim();
        if (!title) continue;
        addCalMemo({
          dateKey: /^\d{4}-\d{2}-\d{2}$/.test(String(item?.dateKey || '')) ? String(item.dateKey) : todayDateKey(),
          time: item?.time ? String(item.time).trim() : undefined,
          title,
          type: 'daily',
          note: item?.note ? String(item.note).trim() : undefined,
          source: 'ai',
        });
        socialItems.push({ app: '日历', title, preview: [item?.dateKey, item?.time, item?.note].filter(Boolean).join(' · ').slice(0, 90) });
        cN++;
      }
      if (cN) summaryParts.push(`日程${cN}条`);
    }

    savePulseReport({
      id: `sp-${Date.now().toString(36)}`,
      kind: 'social',
      at: Date.now(),
      elapsedMs: Date.now() - _t0,
      ok: summaryParts.length > 0,
      summaryLine: summaryParts.join(' · ') || '未产出新动态',
      socialItems,
    });
    savePulseConfig({ lastSocialFloor: getTavernFloorCount(), lastRunAt: Date.now() });
    if (!opts?.silent) {
      thToast(summaryParts.length ? `全网联动已同步：${summaryParts.join(' · ')}（已在世界演化展示明细）` : '全网联动已完成', 'success');
    }
    return summaryParts.length > 0;
  } catch (err) {
    console.error('[world-pulse] runSocialPulse failed', err);
    const errMsg = err instanceof Error ? err.message : String(err);
    savePulseReport({
      id: `sp-err-${Date.now().toString(36)}`,
      kind: 'social',
      at: Date.now(),
      elapsedMs: Date.now() - _t0,
      ok: false,
      summaryLine: '全网联动失败',
      error: errMsg,
    });
    if (!opts?.silent) thToast('社区联动失败：' + errMsg, 'error');
    return false;
  } finally {
    _pulseBusy = false;
  }
}

/**
 * 供 world-app.ts 的 GENERATION_ENDED 后台节拍调用：
 * - triggerMode === 'manual'（默认）时直接返回 false，绝不自动消耗 API。
 * - triggerMode === 'auto_floor' 时按 intervalFloors 节拍自动跑 1 次。
 */
export async function maybeAutoPulse(curFloor: number): Promise<boolean> {
  if (!shouldAutoTrigger('world-pulse')) return false;
  const cfg = getPulseConfig();
  if (cfg.triggerMode !== 'auto_floor') return false;
  if (_pulseBusy || !Number.isFinite(curFloor) || curFloor <= 0) return false;
  const interval = Math.max(1, cfg.intervalFloors || 5);
  if (cfg.autoTarget === 'world' || cfg.autoTarget === 'both') {
    if (floorDeltaSince(curFloor, cfg.lastWorldFloor || 0) >= interval) {
      return await runWorldPulse({ silent: true });
    }
  }
  if (cfg.autoTarget === 'social' || cfg.autoTarget === 'both') {
    if (floorDeltaSince(curFloor, cfg.lastSocialFloor || 0) >= interval) {
      return await runSocialPulse({ silent: true });
    }
  }
  return false;
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as Record<string, unknown>;
  w.__th_world_pulse__ = { getPulseConfig, savePulseConfig, runWorldPulse, runSocialPulse, maybeAutoPulse, isPulseBusy, getLastPulseReport, getPulseReports, clearPulseReports };
} catch {
  // Non-browser environment
}

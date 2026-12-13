// ============================================================================
// world-state-prompts.ts — 结构化「世界态」提示词
// 世界观、势力、榜单与基调全部跟随当前世界观包（WorldPack）与绑定世界书条目。
// ============================================================================
import { registerPromptTemplate } from './world-prompts';

const APP = { appId: 'wstate', appName: '世界态' };

// ---- 应用边界（系统预设，最前置）----
registerPromptTemplate({
  id: 'wstate.jailbreak',
  ...APP,
  name: '应用边界（前置规则）',
  desc: '作用于世界态全部推演；守住后台去中心化、信息分层、因果与增量纪律。',
  vars: [],
  default: '后台世界态推演规则：\n'
    + '- 世界不围着主角转，主角未公开行为不作为后台动因；无人目击的私事只留 secrets，绝不自动泄入公开维度。\n'
    + '- 人物、势力、城镇、社团与活动严格取自绑定资料与既有状态，不杜撰硬设定；未落地的提案、试探与等待回应保持未完成态。\n'
    + '- 基调与用语服从当前世界观包与基调段，允许推进、僵持、受阻或代价；仅输出本次指定的纯 JSON 对象，无解释、无 Markdown 围栏。',
});

// ---- ② 世界态推演（主提示词）----
const ADVANCE_DEFAULT =
  '根据绑定设定、当前世界态与最近剧情，把主角镜头之外的后台世界向前推进一小步，只输出本轮有实质变化的维度，直接返回纯 JSON 对象。\n\n' +
  '去中心化纪律：\n' +
  '- 绝不把正文当前同框的主角 {{user}} 或同行角色拉进后台，digest 禁止出现主角名字；正文只用于对齐时节、时段与流速，禁止复述。\n' +
  '- 抽掉与主角相关的句子后，各方势力与线索动因仍须成立；严禁「感应到异常气息」「莫名起疑」类超距感应。\n\n' +
  '推演法则：\n' +
  '1. 具体事象专名：人名、势力、组织与地名取自绑定设定与既有状态；新线索与大事件起短而具体的事象专名，如「南港封航令」「旧账核查案」，禁用「大变革期」「新阶段」。\n' +
  '2. 信息分层与黑箱：threads 与 season 标 visibility 为 hidden、trace、known 或 direct；hidden 绝不进公开舆论或摘要，trace 必填 publicTrace 写旁观者可见异常。无人目击的私密事只进 secrets，exposure 仅在出现目击或物理痕迹时上升，达 70 以上才可能以走样爆料渗入 buzz。\n' +
  '3. 传闻四向流变：buzz 传闻与客观事件分离，填坊间说法 content 并补充实际事实 truth 与失真点 drift；已有传闻每次择一向消退、扩散、趋近真相或加深偏差演进，严禁为主角无人目击的私事编传闻。\n' +
  '4. 关系重量与因果权重：势力结盟或决裂须经暗自较劲、明面过招、僵持博弈等中间阶段，不无故跳级；每次只推进一小步，允许受阻 stall 为 true、妥协或付出代价；弱方撼动强方须借助弱点、外力或舆论经济等非直接手段。\n' +
  '5. 榜单可见性闸门：ranking、subRankings 与 charm 的名次或口碑变动必须给出具体公开因果，无公开依据保持不动，禁止多人共用「人气高涨」「表现稳定」。\n' +
  '6. 民生与时态：自然带入物价、供需、天气与烟火气，写可观察行动不写全知读心，商议筹备试探绝不提前写成已签约或已落败。\n\n';

const ADVANCE_FIELDS =
  '字段结构，无变化维度省略：\n' +
  '- threads：[{name, stage, heat, desc, stall?, visibility?, publicTrace?}]，stage 取 苗头、发酵、僵持、高潮、收尾，heat 取 1~3。\n' +
  '- palaces：[{name, busy, mood, toward}]，只输出有动静的势力原名。\n' +
  '- palaceEntities：[{name, duty, recent, mood}]。\n' +
  '- buzz：[{topic, kind, spread, content, source, truth?, told?, drift?}]，kind 取 官宣、小道消息、匿名爆料、吃瓜围观，spread 取 1~4。\n' +
  '- ranking：{title, entries:[{name, rank, trend, reason}], note}，trend 取 ↑、↓、→、NEW。\n' +
  '- subRankings：[{title, entries:[{name,rank,trend,reason}], note}]。\n' +
  '- variety：[{name, kind, stage, hook, host}]。\n' +
  '- clubs：[{name, lead, doing, mood}]。\n' +
  '- calendar：{season, festival, daysToNext, ambiance}。\n' +
  '- charm：{beauty, soul, rank, topic, lastChange}。\n' +
  '- vibe：{mood, signals:[{summary, scope}]}，mood 取 热闹、慵懒、甜腻、鸡飞狗跳、备战中、微醺、紧绷、暗涌、萧索、肃杀。\n' +
  '- rivalries：[{who, over, stage, desc}]，stage 取 暗自较劲、明面过招、僵持博弈、结盟瓜分、暂告段落、决裂。\n' +
  '- season：[{name, scope, status, desc, visibility?, publicTrace?}]，status 取 筹备中、进行中、已落幕。\n' +
  '- secrets：[{what, witnesses, exposure}]。\n' +
  '- ambience3：{palace:{words,line}, academy:{words,line}, public:{words,line}}，每维 words 给 3 词。\n' +
  '- identities：[{name, academy, palace}]。\n' +
  '- incidents：[{text, from}]。\n' +
  '- digest：150~200 字群像小结，禁提主角 {{user}}。\n\n' +
  '结构示意：\n' +
  '{"threads":[{"name":"春季悬赏潮","stage":"发酵","heat":2,"visibility":"known","desc":"城郊迁徙季临近，公会大厅贴满加急委托，几个小队正为装备修补排队"}],"palaces":[{"name":"冒险者公会","busy":"核对春季悬赏赏金与新人登记","mood":"忙得脚不沾地","toward":"盼着靠谱小队早点来接单"}],"buzz":[{"topic":"酒馆新菜单","kind":"小道消息","spread":2,"content":"听说老板娘弄到一批罕见鲜货，今晚只供熟客","truth":"只是城南商队多带了两筐冬藏海鱼","drift":"口耳相传变成了神秘稀有食材","source":"常客闲聊→公会大厅"}],"vibe":{"mood":"热闹","signals":[{"summary":"城门外商队扎堆入城，旅馆几乎满房","scope":"全城"}]},"digest":"城里这几天因春季悬赏忙成一团：公会前台从早排到晚，铁匠铺叮当声没停过，酒馆新菜的风声刚传开就被常客订走一半，街巷里满是筹备远行的烟火气。"}';

registerPromptTemplate({
  id: 'wstate.advance',
  ...APP,
  name: '世界态推演',
  desc: '推动后台世界日常向前一小步的主提示词。',
  vars: [
    { key: 'state', desc: '当前世界态 JSON' },
    { key: 'dialogue', desc: '最近剧情正文' },
    { key: 'tone', desc: '语气笔调预设' },
  ],
  default:
    ADVANCE_DEFAULT +
    ADVANCE_FIELDS +
    '\n\n当前世界态：\n{{state}}\n\n最近剧情：\n{{dialogue}}\n\n本轮基调：{{tone}}',
});

// ---- ③ 状态注入正文 ----
registerPromptTemplate({
  id: 'wstate.inject',
  ...APP,
  name: '注入正文（氛围背景）',
  desc: '把当前世界态翻译成一段后台氛围背景。',
  vars: [{ key: 'summary', desc: '世界态摘要' }],
  default:
    '世界后台此刻动态：\n{{summary}}\n' +
    '仅供把握主角视线之外的世界氛围与边角风声，可自然渗进路人闲谈、告示或远处动静，不必生硬复述，不要凭空把无关后台角色拉到主角面前。',
});

// ---- ④ 建立开局世界态 ----
const SEED_DEFAULT =
  '依据绑定设定与最近剧情，建立一份各条线已处于半途的初始世界态快照，直接返回纯 JSON 对象。\n\n' +
  '铺齐核心维度：4~6 条分布于不同阶段且含 visibility 的 threads、取自设定的 palaces 与 palaceEntities、3~5 条含不同传播范围与 truth/drift 的 buzz、含 4~8 名的主榜 ranking、2~4 个子榜 subRankings、三维 ambience3、2~4 个 clubs、calendar、1~2 个 season、vibe 与不提主角 {{user}} 的 160~220 字 digest；variety、rivalries、secrets、identities、charm 按世界观契合度填写，不输出 places 字段。\n' +
  '严格复用绑定设定的势力、角色、地名与术语，线索彼此勾连，不把正文在场主角写入后台。\n\n';
registerPromptTemplate({
  id: 'wstate.seed',
  ...APP,
  name: '建立开局世界态',
  desc: '据当前设定与剧情一键铺出初始世界态快照。',
  vars: [
    { key: 'dialogue', desc: '最近剧情正文' },
    { key: 'tone', desc: '语气笔调预设' },
  ],
  default:
    SEED_DEFAULT +
    ADVANCE_FIELDS +
    '\n\n最近剧情：\n{{dialogue}}\n\n本轮基调：{{tone}}',
});

// ---- ⑤ 势力统一演化 ----
registerPromptTemplate({
  id: 'wstate.advance.palaces',
  ...APP,
  name: '势力统一演化',
  desc: '只推进主要势力与机构维度组。',
  vars: [
    { key: 'state', desc: '当前势力 JSON' },
    { key: 'dialogue', desc: '最近剧情' },
    { key: 'tone', desc: '基调' },
  ],
  default:
    '本轮只推进主要势力与机构的最新动态，其余维度不动，直接返回纯 JSON 对象。\n' +
    '不把正文在场主角搬进势力动态，正文仅用于对齐时节与流速；保留设定真名，只输出确有动静的势力，各势力写出不同事件、摩擦与句式，杜绝雷同汇报腔。\n' +
    '基调：{{tone}}\n' +
    '字段：{"palaces":[{"name":"","busy":"","mood":"","toward":""}],"palaceEntities":[{"name":"","duty":"","recent":"","mood":""}]}\n' +
    '当前势力：\n{{state}}\n\n最近剧情：\n{{dialogue}}',
});
// ---- ⑥ 榜单统一演化 ----
registerPromptTemplate({
  id: 'wstate.advance.mirror',
  ...APP,
  name: '榜单统一演化',
  desc: '只推进主榜与子榜维度组。',
  vars: [
    { key: 'state', desc: '当前榜单 JSON' },
    { key: 'dialogue', desc: '最近剧情' },
    { key: 'tone', desc: '基调' },
  ],
  default:
    '本轮只刷新主榜、子榜与公开口碑动态，其余维度不动，直接返回纯 JSON 对象。\n' +
    '榜名与参榜者严格取自当前状态与绑定设定，名次变动必须有具体公开事件、作品、委托或热议因果，无公开依据保持不动；每条 reason 具体且互不雷同，禁止多人共用「人气高涨」「表现稳定」。\n' +
    '基调：{{tone}}\n' +
    '字段：{"ranking":{"title":"","note":"","entries":[{"name":"","rank":1,"trend":"↑","reason":""}]},"subRankings":[{"title":"","note":"","entries":[]}],"charm":{"beauty":"","soul":"","rank":"","topic":"","lastChange":""}}\n' +
    '当前榜单：\n{{state}}\n\n最近剧情：\n{{dialogue}}',
});

// 把世界态拼成注入摘要（供 wstate.inject 的 {{summary}} 用；调用方再套模板）。
export function buildWorldStateSummary(s: {
  digest?: string;
  threads?: { name: string; stage: string; heat: number; desc: string }[];
  palaces?: { name: string; busy: string; mood?: string; toward?: string }[];
  palaceEntities?: { name: string; duty?: string; recent?: string; mood?: string }[];
  buzz?: { topic: string; kind: string; spread: number; content: string }[];
  rivalries?: { who: string; over: string; stage: string }[];
  season?: { name: string; status: string }[];
  vibe?: { mood: string; signals?: { summary: string }[] };
  charm?: { rank: string; topic: string };
  places?: { name: string; busy: string }[];
  ranking?: {
    title: string;
    entries: { name: string; rank: number; trend: string; reason: string }[];
    note: string;
  } | null;
  variety?: { name: string; kind: string; stage: string; hook: string; host: string }[];
  clubs?: { name: string; lead: string; doing: string; mood: string }[];
  calendar?: { season: string; festival: string; daysToNext: string; ambiance: string } | null;
  ambience3?: {
    palace: { words: string[]; line: string };
    academy: { words: string[]; line: string };
    public: { words: string[]; line: string };
  } | null;
  incidents?: { text: string }[];
}, hiddenDims?: string[]): string {
  const hidden = new Set(hiddenDims || []);
  const HIDDEN_ALIASES: Record<string, string[]> = {
    thread: ['thread', 'threads'],
    ambience: ['ambience', 'amb'],
    mirror: ['mirror', 'ranking'],
    club: ['club', 'clubs'],
    rivalry: ['rivalry', 'riv'],
  };
  const on = (dim: string) => !(HIDDEN_ALIASES[dim] || [dim]).some(k => hidden.has(k));
  const lines: string[] = [];
  if (on('season') && s.calendar && (s.calendar.season || s.calendar.festival)) {
    lines.push(
      `· 时令：${[s.calendar.season, s.calendar.festival].filter(Boolean).join('·')}${s.calendar.daysToNext ? `（${s.calendar.daysToNext}）` : ''}${s.calendar.ambiance ? `；${s.calendar.ambiance}` : ''}`,
    );
  }
  if (on('ambience') && s.ambience3) {
    const a = s.ambience3;
    const bits = [a.palace, a.academy, a.public]
      .filter(d => d && ((d.words && d.words.length) || d.line))
      .map(d => `${(d.words || []).join('·')}${d.line ? '（' + d.line + '）' : ''}`);
    if (bits.length) lines.push(`· 氛围：${bits.join('｜')}`);
  }
  if (on('ambience') && s.vibe?.mood)
    lines.push(`· 今日氛围：${s.vibe.mood}${(s.vibe.signals || []).map(x => '；' + x.summary).join('')}`);
  if (on('season')) {
    const seasonOn = (s.season || []).filter(x => x.status !== '已落幕' && (x as any).visibility !== 'hidden');
    if (seasonOn.length) {
      lines.push(`· 当季大事：${seasonOn.map(x => {
        const vis = (x as any).visibility;
        const trace = (x as any).publicTrace;
        return vis === 'trace' && trace ? `${x.name}（风声：${trace}）` : `${x.name}(${x.status})`;
      }).join('、')}`);
    }
  }
  // 后台线索：跳过 hidden 及无公开端倪的 trace；trace 仅展示 publicTrace；高热度优先，最多 4 条
  if (on('thread')) {
    const th = (s.threads || [])
      .filter(t => !(t as any).stall && (t as any).visibility !== 'hidden' && ((t as any).visibility !== 'trace' || !!(t as any).publicTrace))
      .sort((a, b) => b.heat - a.heat)
      .slice(0, 4);
    th.forEach(t => {
      const vis = (t as any).visibility;
      const trace = (t as any).publicTrace;
      const body = vis === 'trace' ? `外溢端倪：${trace}` : t.desc;
      lines.push(`· 进行中：「${t.name}」(${t.stage}) ${body}`);
    });
  }
  // 势力近况（单真源优先 palaceEntities，缺省回退 palaces），最多 5 条
  if (on('palaces')) {
    const facs = (s.palaceEntities && s.palaceEntities.length)
      ? s.palaceEntities.filter(p => p.recent || p.mood).slice(0, 5).map(p => `${p.name}：${[p.recent, p.mood].filter(Boolean).join('（')}${p.recent && p.mood ? '）' : ''}`)
      : (s.palaces || []).filter(p => p.busy || p.mood).slice(0, 5).map(p => `${p.name}：${[p.busy, p.mood].filter(Boolean).join('·')}`);
    if (facs.length) lines.push(`· 势力近况：${facs.join('；')}`);
  }
  // 综艺/企划：进行中的优先，最多 2 条
  if (on('variety')) {
    (s.variety || [])
      .filter(v => v.stage !== '已收官')
      .slice(0, 2)
      .forEach(v => lines.push(`· 企划[${v.kind}·${v.stage}]：《${v.name}》${v.hook ? '——' + v.hook : ''}`));
  }
  // 万花镜榜：前 3 名
  if (on('mirror') && s.ranking && s.ranking.entries?.length) {
    const top = s.ranking.entries
      .slice(0, 3)
      .map(e => `${e.rank}.${e.name}${e.trend && e.trend !== '→' ? e.trend : ''}`)
      .join('　');
    lines.push(
      `· 榜单${s.ranking.title ? '·' + s.ranking.title : ''}：${top}${s.ranking.note ? `（${s.ranking.note}）` : ''}`,
    );
  }
  // 社团：有动静的，最多 3 条
  if (on('club')) {
    (s.clubs || [])
      .filter(c => c.doing)
      .slice(0, 3)
      .forEach(c => lines.push(`· 社团[${c.name}]：${c.doing}`));
  }
  // 八卦：只注入传开的（spread>=2），最多 3 条
  if (on('buzz')) {
    (s.buzz || [])
      .filter(w => w.spread >= 2)
      .slice(0, 3)
      .forEach(w =>
        lines.push(`· 八卦[${w.kind}·传到${['', '小圈子', '局部', '半域', '全域'][w.spread] || ''}]：${w.content}`),
      );
  }
  if (on('rivalry')) {
    (s.rivalries || []).slice(0, 3).forEach(r => lines.push(`· 修罗场：${r.who} 正为「${r.over}」${r.stage}`));
  }
  (s.places || [])
    .filter(p => p.busy)
    .slice(0, 4)
    .forEach(p => lines.push(`· 地点[${p.name}]：${p.busy}`));
  if (on('incident')) (s.incidents || []).slice(0, 2).forEach(x => lines.push(`· 突发：${x.text}`));
  if (on('mirror') && s.charm?.topic && s.charm.topic !== '暂无热搜') lines.push(`· 人气：${s.charm.rank}，${s.charm.topic}`);
  if (s.digest) lines.push(`· 后台小结：${s.digest}`);
  return lines.join('\n') || '（今日风平浪静，没什么大动静）';
}

export type WorldPreset = {
  key: string;
  name: string;
  dimension: string;
  group: string;
  wbBind: string[];   // 要自动绑定的世界书条目名（按名匹配，可多个）
  backdrop: string;
  prompt: string;
};

function worldPromptOf(focus: string): string {
  return '你是霜月仙宫的后台编年史作者，负责推演在主角镜头之外，这个世界在「{{dimension}}」这一面上发生的新进展。\n'
    + '【基调】明亮轻松、甜蜜搞笑的日常喜剧，修仙降维服务于生活便利、浪漫与笑点，冲突以喜剧收束。\n'
    + '【设定来源】世界观、人物、地点与职能全部以【绑定设定】和【既有演化记忆】为准，不杜撰设定外硬设定；设定为空时按下方定调展开。\n'
    + '{{backdropBlock}}'
    + '【聚焦】' + focus + '\n'
    + '【时间】跨度约 {{span}}；此刻为「{{worldTime}}」，事件密度与跨度相称。\n'
    + '【要求】\n'
    + '· 写群体与局面层面的动态（谁在忙什么、什么风声在传、什么活动在筹备或受阻），点到具体人物/地点作切口，复用设定专名并承接既往演化记忆。\n'
    + '· 信息边界：未公开的私事不自动扩散；若事件仅留端倪，填 visibility="trace" 与 publicTrace。\n'
    + '· 100~180 字第三人称编年体，有具体画面与生活气，拒绝「一切照旧」式空话，为后续留出自然钩子。\n'
    + '{{directionBlock}}'
    + '【输出 JSON】直接输出 JSON 对象：{"summary":"这段时间的整体变化","mood":"当前整体风向","events":["具体动态1","具体动态2"],"worldEvents":[{"name":"公共事件名","phase":"筹备/进行中/僵持/落幕","desc":"进展","visibility":"known","publicTrace":""}],"rumor":"可外传的一句风声，无则留空"}。events 给 2~5 条，worldEvents 无则 []。';
}
function worldPromptGeneric(focus: string): string {
  return '推演主角镜头之外，世界按自身因果与惯性在「{{dimension}}」维度上于 {{span}} 内发生的变化，此刻为「{{worldTime}}」。\n'
    + '基调、人物、地点、势力与规则全部以绑定设定、既往记忆与当前世界观为准，不杜撰冲突设定。\n'
    + '{{backdropBlock}}'
    + '聚焦维度：' + focus + '\n'
    + '推演纪律：\n'
    + '- 去中心化：不拿主角未公开的行为当各方动机，抽掉与主角相关的句子后局面仍须自洽。\n'
    + '- 因果权重与阻力：尊重力量、资源与组织度差距，推进允许受阻、僵持、妥协、误判或付出代价，势力结盟或反目须经中间步骤，拒绝一切照旧或机械圆满。\n'
    + '- 事象专名与信息分层：worldEvents.name 用具体可检索的事象专名，如「南港封航令」「旧矿争权案」，禁用「大变革期」「过渡阶段」；visibility 取 hidden、trace、known、direct，trace 必填 publicTrace 写外人可见表象；rumor 写坊间流传的片面或走样风声。\n'
    + '- 第三人称凝练编年体 110~200 字，点名具体势力、人物与地点，承接既往记录。\n'
    + '{{directionBlock}}'
    + '直接输出纯 JSON，events 给 2~5 条，worldEvents 无则空数组：{"summary":"整体变化","mood":"整体风向","events":["具体动态"],"worldEvents":[{"name":"事象专名","phase":"筹备|进行中|僵持|落幕","desc":"客观进展","visibility":"hidden|trace|known|direct","publicTrace":""}],"rumor":"可外传风声或空串"}';
}

const GENERIC_GROUP = '通用世界背景线';
const GENERIC_PRESETS: WorldPreset[] = [
  { key: 'gen.politics', group: GENERIC_GROUP, name: '天下大势 · 时政格局', dimension: '世界·时政格局', wbBind: [],
    backdrop: '关注上层权力与大局走向，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦上层权力与时政脉动：当权者与实权派的政令、赋税征调、人事任免与幕后阻力；盟约磋商、外交试探、冷淡与摩擦的阶段推进；上层风向经由告示、物价、巡防或调动渗入基层民生。') },
  { key: 'gen.faction', group: GENERIC_GROUP, name: '江湖风云 · 势力动向', dimension: '势力·江湖动向', wbBind: [],
    backdrop: '关注门派、帮会与组织间的暗流角力，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦各方势力在幕后的运转：地盘、矿脉、航道、名额与人才的暗中争夺；联姻、贸易协定、停战谈判或拆台的中间阶段推进；势力内部派系倾轧、元老与少壮派分歧，以及正在蓄力的导火索。') },
  { key: 'gen.economy', group: GENERIC_GROUP, name: '市井烟火 · 经济民生', dimension: '社会·经济民生', wbBind: [],
    backdrop: '关注市井百姓生计、物价与日常风气，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦市井生计与宏观物价：粮食、矿材、能源与紧俏货因天时、税负、囤积或断供引起的涨落；新开营生、歇业老字号、雇工价码与集市人气；普通人茶余饭后的怨气、走样传闻与节令烟火。') },
  { key: 'gen.war', group: GENERIC_GROUP, name: '烽火前线 · 战局推移', dimension: '冲突·战局推移', wbBind: [],
    backdrop: '关注战争冲突前线与后方，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦战局与武装冲突推移：前线攻守、侦察摩擦、拉锯消耗与指挥层分歧，严守兵力与实力对比；后方粮草军械补给、伤兵流民安置与征召压力；停战试探、战时黑市、前线流言与逼近的后勤拐点。') },
  { key: 'gen.house', group: GENERIC_GROUP, name: '门第豪族 · 内宅风云', dimension: '家族·内宅风云', wbBind: [],
    backdrop: '关注世家大宅内部人事与暗涌，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦世家豪门内部秩序与暗流：掌权者与继承人的资源分配、账目核查、联姻议亲与族产归属；主家、旁支、幕僚与管事间的试探、人情债与体面维系；宴席祭祀贺礼背后发酵的偏心与未挑破旧怨。') },
  { key: 'gen.academy', group: GENERIC_GROUP, name: '学府庠序 · 校园日常', dimension: '学园·校园日常', wbBind: [],
    backdrop: '关注学院学堂或门派授业日常，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦学府与宗门授业生态：课业、实训、考核排位与奖学金或资源名额的明暗竞争；社团招新、经费审批、风纪巡查与大活动筹备岔子；师生口碑、同窗小团体摩擦、校园怪谈与私下八卦。') },
  { key: 'gen.legend', group: GENERIC_GROUP, name: '奇闻异录 · 传说流布', dimension: '秘境·奇闻传说', wbBind: [],
    backdrop: '关注坊间奇闻、秘境与异象，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦世界暗面的异象与传闻流变：秘境、古迹、禁地或异常地带的细微异动与外溢表象，优先用 trace 与 publicTrace 留钩子而不掀底牌；流言在酒馆黑市学者圈里的添油加醋与辟谣；探险者与投机客的试探和折损。') },
  { key: 'gen.culture', group: GENERIC_GROUP, name: '风尚艺文 · 潮流更替', dimension: '文化·风尚潮流', wbBind: [],
    backdrop: '关注文艺、时尚与流行风潮更替，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦文化、舆论与风尚潮起潮落：新戏曲、话本、乐作或作品掀起的追捧与骂战，名家与新秀口碑更迭；城中时兴装束、器物、用语与雅集风气；演出、论战或盛会牵动的赞助、消费与公众情绪。') },
  { key: 'gen.trade', group: GENERIC_GROUP, name: '商路行会 · 货殖往来', dimension: '经济·商路行会', wbBind: [],
    backdrop: '关注商会行会与商路货殖往来，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦商路、行会与资本流转：主干航道与驿路因天气、关卡、劫掠或禁运引起的通阻，大宗货物到港与缺货；行会规矩调整、商会合纵连横、信贷收放与价格战；大宗违约或滞销对工坊、镖局与掌柜的波及。') },
  { key: 'gen.frontier', group: GENERIC_GROUP, name: '边陲异域 · 他乡风物', dimension: '地理·边陲异域', wbBind: [],
    backdrop: '关注边陲与异域风物动静，具体设定以绑定设定为准。',
    prompt: worldPromptGeneric('聚焦边陲、外邦与异域纵深动静：异域族群与边地城镇的节令习俗、互市贸易与文化摩擦；远方商旅、信使或流亡者带来的滞后且半真半假消息；边防巡逻、走私暗线与异乡人在夹缝中的生计处境。') },
];
export const WORLD_PRESETS: WorldPreset[] = [
  ...GENERIC_PRESETS,
  {
    key: 'sxtd.cosmos', group: '霜月仙宫·经典预设', name: '天地灵网 · 社会风向', dimension: '世界·社会风向',
    wbBind: ['世界观', '叙事指南'],
    backdrop: '【极简定调】现代都市 × 全民娱乐 × 高维秘境；修仙娱乐化、降维用于生活与喜剧；具体设定以绑定设定为准。',
    prompt: worldPromptOf(
      '聚焦「天地灵网」这张大网上的社会脉动：灵网热搜与流量风向、虚拟主播/选秀/电竞圈的此消彼长、灵石与人民币的物价与消费潮流、'
      + '都市烟火气里的新店新梗、修真界与世俗界的舆论互动。一切超凡都落地为现代日常的便利、娱乐与八卦。'),
  },
  {
    key: 'sxtd.sect', group: '霜月仙宫·经典预设', name: '霜月仙宗 · 宗门动向', dimension: '宗门·六宫运作',
    wbBind: ['霜月仙宗设定', '叙事指南'],
    backdrop: '【极简定调】全女性百合仙宫，修仙娱乐化偶像化，对外是「月宫仙子」、对内是开放热烈的女儿国；六大宫殿与万花镜打榜的具体设定以绑定设定为准。',
    prompt: worldPromptOf(
      '聚焦霜月仙宫这台精密机器在幕后的运作：各宫殿的项目进度与摩擦（演艺企划、公关舆情、后勤供应、丹药研发、风纪巡查、教务学术——具体以绑定设定为准）、'
      + '万花镜打榜排位的浮动与总选举/对抗赛的暗流、对外偶像运营的新动作与粉丝经济、宫内日常的玩闹风气与八卦论坛热点。'
      + '落点是宗门层面的「局势与风向」，而非某位仙主的私密细节。'),
  },
  {
    key: 'sxtd.academy', group: '霜月仙宫·经典预设', name: '星见丘学园 · 校园日常', dimension: '学园·校园风云',
    wbBind: ['星见丘学院设定', '叙事指南'],
    backdrop: '【极简定调】把修仙大能降维成普通高中生的现代校园；JK 校服、社团、学园祭等具体设定以绑定设定为准。',
    prompt: worldPromptOf(
      '聚焦星见丘学园的校园风云：课堂与社团的日常事件、学生会与风纪委的动作、临近校园活动（学园祭/体育祭/修学旅行）的筹备与传闻、'
      + '班级里小团体与暗涌、师生间的青春校园桥段（具体人物/社团/班级以绑定设定为准）。氛围是轻松校园轻喜剧，落点是「校园层面」的动态。'),
  },
];

export function getWorldPreset(key: string): WorldPreset | undefined {
  return WORLD_PRESETS.find(p => p.key === key);
}

export function buildActorBuiltinPrompt(name: string): string {
  const n = name || '这个角色';
  return `推演主角镜头之外「${n}」在 {{span}} 内独立经历的真实生活，此刻为「{{worldTime}}」。\n`
    + `${n} 的性格、底线、身份、世界观与基调全部以绑定设定、角色设定与既往记忆为准，不杜撰硬设定，事件密度与跨度相称。\n`
    + '{{backdropBlock}}'
    + `推演纪律：\n`
    + `- 动机独立：把 ${n} 当成先是他自己、其次才与主角有关系的活人；主动机须在不知晓主角未公开行动的前提下成立，严禁「莫名心悸」「感应波动」「突然想起主角」等超距感应。\n`
    + '- 摄像头与防误读：写看得见的动作、物件、对话残响与可验证结果，少做全知心理断言；同一事件只小步偏移，容易读歪的举动可附「外显行为 = 真实动机 ｜ 非误读项」。\n'
    + '- 时态与阻力：未敲定的约定与试探保持未完成态；盘算推进允许受阻、改道或付出代价，拒绝平静度过一天或反复喝茶散步。\n'
    + '- 第三人称白描 90~190 字，涉及人物全名指认。\n'
    + '{{directionBlock}}'
    + '直接输出纯 JSON，events 给 1~4 条，其余无则空数组：{"summary":"经过","mood":"心境","events":["关键事件"],"goals":[{"text":"惦记的事","stage":1,"status":"active|blocked|pivoted|done|dropped","secret":false}],"rumor":"可外传风声或空串","relations":[{"to":"他人全名","tie":"关系变化"}],"growth":[{"kind":"skill|realm|knot|past|bond|cost","text":"长期变化"}]}';
}

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_evo_presets__ = { WORLD_PRESETS, getWorldPreset, buildActorBuiltinPrompt };
} catch (e) { void e; }



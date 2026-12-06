// evolution-prompts.ts — 世界演化提示词模板注册与基调指令模块
import { registerPromptTemplate, getPromptText } from '../../lib/world/world-prompts';
import { EVO_TONES, getEvoTone } from '../../lib/world/evolution-store';

export function registerEvolutionPrompts(): void {
// ==================== 提示词模板注册（单人/联合/世界背景/回归/消息）====================
registerPromptTemplate({
  id: 'evolution.jailbreak', appId: 'evolution', appName: '世界演化', name: '应用边界（前置规则）',
  desc: '作用于世界演化全部推演；守住去中心化、摄像头与防误读判据、因果权重、时态与可见性隔离。',
  vars: [],
  default: '世界后台演化规则：\n'
    + '1. 去中心化与禁超距感应：后台角色与势力的主动机必须在完全不知晓主角未公开行动的前提下成立，严禁「察觉异常波动」「莫名心悸」「心血来潮」「不知为何想起主角」等超距感应；只有主角公开做过且能指明目击者、物证或传闻渠道的事才允许引发外界反应。\n'
    + '2. 摄像头与防误读：写架起摄像机能拍到听到的动作、物件与对话残响，不将「彻底死心」「黑化」「崩溃」等武断内心断言当既成事实；同一事件只引发小步偏移，不单轮写崩人设。\n'
    + '3. 因果权重与时态守卫：遵循绑定资料与既有记忆，不杜撰硬设定，尊重力量与资源差距；弱方撼动强方须借助设定内弱点、代价、外力或舆论经济等非直接手段；提议、试探、筹备与等待回应保持未完成态。\n'
    + '4. 信息隔离与交付：无人目击的私事绝不自动扩散为公开传闻；基调服从当前世界观包与基调段，拒绝汇报腔，按各模板要求直接输出纯文本或纯 JSON，无解释、无代码围栏。',
});
registerPromptTemplate({
  id: 'evolution.advance', appId: 'evolution', appName: '世界演化', name: '单人推演',
  desc: '主角不在场时单个角色独自经历的后台推演。',
  vars: [
    { key: 'name', desc: '角色昵称' },
    { key: 'span', desc: '时间跨度' },
    { key: 'worldTime', desc: '当前世界时间锚点' },
    { key: 'direction', desc: '玩家给的方向提示' },
  ],
  default: '推演主角镜头之外「{{name}}」在 {{span}} 内独自经历的真实生活，此刻时间为「{{worldTime}}」。\n\n'
    + '唯一主体是「{{name}}」，其他人物仅作配角；性格、底线、口癖与世界事实以绑定设定、角色设定与既往记忆为准，不搬走正与主角同框的人，事件密度与时间跨度相称。\n'
    + '{{backdropBlock}}'
    + '动机独立：本轮主动机在完全不知晓主角且未察觉任何异常的前提下必须成立，优先围绕本职事务、生计、人情往来、旧账、身体状况、爱好或个人盘算展开。\n'
    + '记录标准：优先写可见可闻的动作、物件与对话残响；events 与 growth 只记录数轮后仍有价值的实质变化；若外显举动容易被误读，在 mood 或 summary 末尾用「外显行为 = 真实动机 ｜ 非误读项」点明。\n'
    + '推进允许受阻、妥协、误判或付出代价，绝不反复喝茶散步发呆。goals 支持非线性演进，stage 取 0起念、1张罗中、2临门一脚、3已办成、4余韵，status 取 active、blocked、pivoted、done、dropped；无人目击的私事标 secret 为 true 且不进 rumor。\n'
    + '第三人称白描 100~200 字，涉及人物一律全名指认。\n'
    + '{{directionBlock}}'
    + '直接输出纯 JSON，events 给 1~4 条，其余无则空数组：\n'
    + '{"summary":"100~200字经过","mood":"此刻心境","events":["含全名的具体事件"],"goals":[{"text":"惦记的事","stage":0,"status":"active|blocked|pivoted|done|dropped","secret":false}],"rumor":"可外传风声或空串","relations":[{"to":"他人全名","tie":"关系细微变化"}],"growth":[{"kind":"skill|realm|knot|past|bond|cost","text":"长期影响变化"}]}',
});
registerPromptTemplate({
  id: 'evolution.coadvance', appId: 'evolution', appName: '世界演化', name: '联合推演（拼推·多人）',
  desc: '一次为多个对象在同一时段各自推演经历并按因果自然交织。',
  vars: [
    { key: 'roster', desc: '参与推演的角色清单' },
    { key: 'names', desc: '参与角色的名字列表' },
    { key: 'span', desc: '时间跨度' },
    { key: 'worldTime', desc: '当前世界时间锚点' },
    { key: 'direction', desc: '总体方向提示' },
  ],
  default: '主角不在场，为下列角色在同一 {{span}} 内各自推演独立生活，此刻时间为「{{worldTime}}」：\n{{roster}}\n\n'
    + '名单里每位角色都是独立主体，actors 须覆盖 {{names}} 中每个人且每人仅出现一次，严禁串戏或新增名单外主角。\n'
    + '群像交集纪律：两人之间若发生交集，抽掉所有与主角相关的句子后该交集仍须因公务、采买、旧账、资源撞车、情报互换或人情托付而成立；同一场交集在双方条目里分别从本人视角呈现不对称信息差，并在 collided 填对方全名；无理由撞面者各自推进，不强行凑堆。\n'
    + '每人 90~170 字第三人称白描，各人处境、情绪与节奏错开，允许受阻、僵持与代价，涉及人物全名指认。\n'
    + '{{directionBlock}}'
    + '直接输出纯 JSON，events 各 1~4 条，无则空数组：\n'
    + '{"actors":[{"name":"名单原名","summary":"90~170字经过","mood":"此刻心境","events":["含全名事件"],"goals":[{"text":"惦记的事","stage":0,"status":"active|blocked|pivoted|done|dropped","secret":false}],"collided":["撞面角色全名"],"rumor":"可外传风声或空串","relations":[{"to":"对象全名","tie":"关系变化"}],"growth":[{"kind":"skill|realm|knot|past|bond|cost","text":"长期变化"}]}]}',
});
registerPromptTemplate({
  id: 'evolution.world', appId: 'evolution', appName: '世界演化', name: '世界背景推演',
  desc: '推演世界在指定维度上的群体动态、因果权重与事件阶段推进。',
  vars: [
    { key: 'dimension', desc: '关注的世界维度' },
    { key: 'span', desc: '时间跨度' },
    { key: 'worldTime', desc: '当前世界时间锚点' },
    { key: 'direction', desc: '方向提示' },
    { key: 'backdrop', desc: '世界观背景设定' },
  ],
  default: '推演主角镜头之外，世界按自身利益与惯性在「{{dimension}}」维度上于 {{span}} 内发生的变化，此刻时间为「{{worldTime}}」。\n\n'
    + '世界观、势力、人物与地名以绑定设定与既往记忆为准，不搬走正文在场主角，不以主角未公开行为作局势动因。\n'
    + '{{backdropBlock}}'
    + '聚焦该维度的势力博弈、资源流向、制度摩擦或市井生计，用具体人名、机构与地名落点，严禁「一切照旧」式空话；尊重力量与资源对比，势力结盟或反目须经中间试探与摩擦阶段。\n'
    + 'worldEvents.name 使用简短具体的事象专名，如「南港封航令」「北坡粮价风潮」，禁用「大变革纪」「过渡阶段」式泛称；按对外可见度标 visibility 为 hidden、trace、known 或 direct，trace 必填 publicTrace 写外人可见异常表象；rumor 写有合理源头的坊间片面或走样风声。\n'
    + '第三人称凝练编年体 120~210 字，有具象画面与烟火气。\n'
    + '{{directionBlock}}'
    + '直接输出纯 JSON，events 给 2~5 条：\n'
    + '{"summary":"120~210字变化","mood":"整体风向","events":["具体动态"],"worldEvents":[{"name":"事象专名","phase":"筹备|进行中|僵持|落幕","desc":"客观进展","visibility":"hidden|trace|known|direct","publicTrace":""}],"rumor":"坊间风声或空串"}',
});
registerPromptTemplate({
  id: 'evolution.return', appId: 'evolution', appName: '世界演化', name: '回归简报',
  desc: '主角久离归来时，将后台累积演化凝练成沉稳回归旁白。',
  vars: [
    { key: 'digestRoster', desc: '各对象近期演化摘要清单' },
    { key: 'span', desc: '玩家离开时长描述' },
  ],
  default: '主角离开约 {{span}} 后重返场上，将下列后台积累的动态凝练为 160~280 字第三人称克制白描回归旁白。\n\n'
    + '素材：\n{{digestRoster}}\n\n'
    + '合并分散的同源事件，舍弃无后续影响的琐碎日常，点明已落地的变化、推进到关口的悬念与街面气氛偏移。公开事件直陈可见变化；仅留端倪的暗流只写归途耳闻目睹的反常细节而不点破内情；无人知晓的私事绝不写成全城皆知。\n'
    + '忠于既有事实与世界观基调，人物用全名，不新增未发生剧情，不替主角做反应，严禁「而这一切才刚刚开始」类套话收尾。直接输出纯文本，无标题、无解释、无 JSON。',
});
registerPromptTemplate({
  id: 'evolution.message', appId: 'evolution', appName: '世界演化', name: '演化主动消息',
  desc: '将角色后台演化转成主动发来的微信开场消息。',
  vars: [
    { key: 'name', desc: '角色名' },
    { key: 'persona', desc: '角色设定' },
    { key: 'summary', desc: '刚经历的演化摘要' },
  ],
  default: '你是「{{name}}」。{{persona}}\n'
    + '刚刚在主角不在场时你经历了：{{summary}}\n'
    + '以此为具体由头在微信上主动找「我」搭话：分享刚撞见的事、顺嘴问一句、吐槽手头麻烦或借余温敲一下「我」。\n'
    + '用你自己的口癖、语速与分寸说 1~3 句短口语，自然带出刚忙完或正忙的痕迹，按关系深浅保留克制或嘴硬，不摊牌未打算挑明的私密盘算。直接输出纯文本，无旁白、无括号心理、无引号、无 JSON。',
});
registerPromptTemplate({
  id: 'evolution.ripple', appId: 'evolution', appName: '世界演化', name: '涟漪私聊闯入',
  desc: '可闯入级别演化发生时角色顺手发来的微信短消息。',
  vars: [
    { key: 'name', desc: '角色名' },
    { key: 'persona', desc: '角色设定' },
    { key: 'summary', desc: '刚经历的演化摘要' },
  ],
  default: '你是「{{name}}」。{{persona}}\n'
    + '刚刚在主角不在场时你经历了：{{summary}}\n'
    + '这件事让你此刻有足够动因顺手给「我」发条微信：急事知会、忍不住吐槽、撞见相关公开风声或调整约定。\n'
    + '直接输出 1~2 句即兴自然口语，贴合你此刻处境与口癖，不泄露不该说出口的私密盘算，不替「我」接话。无旁白、无括号心理、无引号、无 JSON。',
});

// 基调透镜小片段登记（每个基调的定调指令可玩家编辑，override 优先）。

}

export const EVO_TONE_FRAG_PREFIX = 'evolution.frag.tone.';
for (const t of EVO_TONES) {
  registerPromptTemplate({
    id: EVO_TONE_FRAG_PREFIX + t.key, appId: 'evolution', appName: '世界演化',
    name: `基调透镜 · ${t.emoji}${t.name}`,
    desc: `选此基调透镜时，罩住所有推演的定调指令。改设定请改绑定世界书，这里只写基调风味。`,
    vars: [], default: t.directive,
  });
}
export function evoToneDirective(key?: string): string {
  const t = getEvoTone(key);
  const ov = getPromptText(EVO_TONE_FRAG_PREFIX + t.key);
  return (ov && ov.trim()) ? ov : t.directive;
}
export function evoFragmentToneIds(): string[] { return EVO_TONES.map(t => EVO_TONE_FRAG_PREFIX + t.key); }


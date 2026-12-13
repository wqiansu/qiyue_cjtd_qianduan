// 世界套件 · 世界论坛（forum）
// 安全：绝不操作真实酒馆环境（只读诊断）。
import { esc, escAttr, qs } from '../../lib/dom-utils';
import { getRoot } from '../../lib/tavern-api';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getContacts } from '../../lib/world/contacts';
import { thToast, thConfirm, thPrompt, thFormSheet } from '../../lib/world/ui-kit';
import { adjustWorldBalance } from '../../lib/world/wallet-store';
import { FORUM_PRESETS, getForumPreset } from '../../lib/world/forum-presets';
import { getActiveWorldPack } from '../../lib/world/world-pack';
import { chatGenerate, readTavernFloors, parseLooseJson, getTavernFloorCount } from '../../lib/world/ai-chat';
import {
  registerPromptTemplate, getPromptText, isPromptOverridden, listPromptTemplates, buildCatWbContext,
} from '../../lib/world/world-prompts';
import { registerApiPlan, planCount, isFeatureOn } from '../../lib/world/api-plan';
import { runMemorySync } from '../../lib/world/wb-sync';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  appMemPanelHtml, bindAppMemPanel,
  promptEditPanelHtml, bindPromptPanelClick, bindPromptWbHost,
} from './world-app-settings';
import { scaffoldViewHtml, scaffoldHandleNav, normalizeScaffoldCats, type ScaffoldCatDef } from './settings-scaffold';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable, buildInjectFromKeys } from '../../lib/world/worldbook';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { buildEcoDirective, normEco, ecoValueText, ECO_SCALE_HINT } from '../../lib/world/eco-kit';
import { openSessionMemory } from './memory-center';
import {
  getBoards, getBoard, createBoard, updateBoard, deleteBoard,
  getPosts, getPost, createPost, updatePost, deletePost, togglePostLike, votePoll,
  addSerialChapter, urgeSerial, toggleSerialComplete,
  getEssencePosts, getTrackingGossip, advanceGossip, toggleGossipTracking, clearBoardAiPosts,
  addReply, deleteReply, toggleReplyLike, toggleReplyReported,
  toggleReplyGod, startReplyBattle, voteReplyBattle, getHotList, setHotList, pushHotItem,
  getMemes, addMeme, deleteMeme,
  getForumSettings, updateForumSettings, clearAll,
  GOSSIP_STAGES, type GossipStage, type ForumPost, type PostType, type ReplyStance,
} from '../../lib/world/forum-store';

const FRM_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-frm-app-root';
let _busy = false;

// 主题皮肤 + 字体（贴合仙宫色板）——默认仙宫粉黛
const FORUM_THEMES = [
  { key: 'fairy', name: '仙宫粉黛' },
  { key: 'moon', name: '月夜深蓝' },
  { key: 'sakura', name: '樱见春日' },
  { key: 'gold', name: '谪仙暗金' },
  { key: 'mint', name: '灵泉薄荷' },
  { key: 'paper', name: '古卷羊皮' },
];
const FORUM_FONTS = [
  { key: 'system', name: '系统默认' },
  { key: 'song', name: '宋体（古韵）' },
  { key: 'kai', name: '楷体（手书）' },
  { key: 'round', name: '圆体（可爱）' },
];

// 帖子类型元数据
const POST_TYPES: { key: PostType; label: string; icon: string; hint: string }[] = [
  { key: 'normal', label: '普通帖', icon: 'fa-comment', hint: '日常讨论/吐槽/安利' },
  { key: 'vote', label: '投票帖', icon: 'fa-square-poll-vertical', hint: '发起站队投票，网友边盖楼边投' },
  { key: 'bounty', label: '悬赏求助', icon: 'fa-hand-holding-dollar', hint: '悬赏征集情报/答案，有闭环' },
  { key: 'serial', label: '连载楼主', icon: 'fa-book', hint: '楼主持续更新，网友催更追更' },
  { key: 'expose', label: '爆料瓜', icon: 'fa-fire-flame-curved', hint: '有生命周期：爆料→发酵→高潮→反转→定论' },
  { key: 'chain', label: '段子接龙', icon: 'fa-link', hint: '一楼起头、楼下神评接龙造梗（原最右玩法融入）' },
];

// 立场标签（对线/盖楼可视化）
const STANCE_META: Record<string, { label: string; cls: string }> = {
  support: { label: '挺', cls: 'sup' }, oppose: { label: '杠', cls: 'opp' },
  tease: { label: '玩梗', cls: 'tease' }, info: { label: '爆料', cls: 'info' }, neutral: { label: '路过', cls: 'neu' },
};
// __FRM_PROMPTS__
// ==================== 提示词模板注册 ====================
// 论坛公域生态规则（仅置入 forum.jailbreak）
const FRM_RULE = '论坛公域生态规则：\n'
  + '1. 去中心化：整版约八成是普通居民的日常琐事、行业吐槽、物价八卦与公共议题，至多两成间接呼应近期公开事件；严禁复述主线剧情，主角不无故成为全版焦点。\n'
  + '2. 观点碰撞：同一帖的回帖必须出现立场冲突，支持、反对、质疑、调侃、抬杠、歪楼与看热闹混搭，严禁一边倒附和。\n'
  + '3. 发言分层：老手言简意赅带行话，中坚长篇分析偶被打脸，新手直白提问或抓错重点。\n'
  + '4. 禁水评与收尾腔：严禁「楼上说得对」「学到了」「顶一个」「+1」「附议」「666」「太强了」等空洞附和，严禁「总之」「综上所述」「大家怎么看」式收尾。\n'
  + '5. 昵称拟真：同批昵称不重复，按当前世界观混搭不同职业与性情，严禁「用户1」「路人甲」「玩家A」等模板名。\n'
  + '6. 独立与错落：严禁复制改写已有帖子，同批切入点、句式与篇幅拉开差异，一句暴言与几行剖析自然混排。\n'
  + '7. 认知隔离与次元壁：语感严格跟随当前世界观包；发言者只掌握公域可见或走样流传的消息，未证实线索只能当猜测说，绝不泄露主角私域。';

registerPromptTemplate({
  id: 'forum.jailbreak', appId: 'forum', appName: '世界论坛', name: '应用边界（前置规则）',
  desc: '作用于论坛全部生成；统一声明公域生态七律、信息隔离与输出责任。',
  vars: [],
  default: FRM_RULE + '\n\n具体势力、组织、人物与地名以绑定设定为准；基调与对线烈度跟随当前生态设置。直接输出各模板要求的纯 JSON 或纯文本，无解释、无 Markdown 围栏。',
});
// __FRM_PROMPTS_CORE__
registerPromptTemplate({
  id: 'forum.post', appId: 'forum', appName: '世界论坛', name: '角色/马甲发帖',
  desc: '以某角色或匿名马甲身份发主题帖。',
  vars: [
    { key: 'author', desc: '发帖昵称' },
    { key: 'persona', desc: '发帖者设定' },
    { key: 'board', desc: '所在板块' },
    { key: 'boardRule', desc: '板块专属补充规则' },
    { key: 'typeRule', desc: '帖子类型专属要求' },
    { key: 'ecoBlock', desc: '生态浓度调校' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'topic', desc: '发帖方向' },
  ],
  default: '你是「{{author}}」，在「{{board}}」板块发一个新主题帖。\n\n'
    + '身份设定：\n{{persona}}\n\n此刻的世界：\n{{worldBlock}}\n\n发帖方向：{{topic}}\n\n'
    + '板块要求：{{boardRule}}\n\n帖子类型：{{typeRule}}\n\n{{ecoBlock}}\n\n'
    + '身份、处境与利害决定「{{author}}」此刻为何发帖、抛出哪件事、刻意隐瞒哪半句。内容落到具体地名、价格、规矩、目击细节或亲历尴尬，给楼下留下追问、抬杠或补充的抓手。标题抓眼，正文 2~5 句，就地落尾。\n'
    + '直接输出纯 JSON：{"title":"标题","content":"正文","poll":["选项A","选项B"],"bounty":"悬赏内容"}，poll 仅投票帖输出，bounty 仅悬赏帖输出。',
});
// 一键铺帖/刷新
registerPromptTemplate({
  id: 'forum.populate', appId: 'forum', appName: '世界论坛', name: '一键铺帖（刷新版面）',
  desc: '一次生成一整版风格各异的主题帖。',
  vars: [
    { key: 'board', desc: '所在板块' },
    { key: 'boardRule', desc: '板块专属补充规则' },
    { key: 'cast', desc: '可点名的具名角色' },
    { key: 'ecoBlock', desc: '生态浓度调校' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'count', desc: '本轮铺几帖' },
  ],
  default: '为「{{board}}」板块生成 {{count}} 个自发涌现的新主题帖。\n\n'
    + '此刻的世界：\n{{worldBlock}}\n\n可露面熟人：\n{{cast}}\n\n'
    + '板块要求：{{boardRule}}\n\n{{ecoBlock}}\n\n'
    + '这 {{count}} 帖须来自不同阶层与心态：抱怨物价、行业踩雷、求助避坑、匿名八卦、晒收获、半懂不懂求科普、对线挂人等切口错开，约八成与主角无关。熟人出现用本名并贴合设定，其余用暗示身份的多样马甲。\n'
    + '类型以 normal 为主，夹杂 1~2 个 vote 并给 2~4 个真有分歧的 poll 选项，偶尔出现 bounty 或 expose。likes 在几十到几千之间拉开梯度，hot 仅少数为 true，essence 极少数为 true。\n'
    + '直接输出纯 JSON 数组：[{"author":"昵称","anon":true,"title":"标题","content":"正文","type":"normal|vote|bounty|expose","likes":120,"hot":false,"essence":false,"poll":["选项A","选项B"],"bounty":"悬赏内容"}]',
});
registerPromptTemplate({
  id: 'forum.replies', appId: 'forum', appName: '世界论坛', name: '楼中楼盖楼/对线',
  desc: '针对主题帖生成一批不同立场的回帖与楼中楼。',
  vars: [
    { key: 'post', desc: '主题帖' },
    { key: 'board', desc: '所在板块' },
    { key: 'boardRule', desc: '板块专属补充规则' },
    { key: 'cast', desc: '可点名的具名角色' },
    { key: 'ecoBlock', desc: '生态浓度调校' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'count', desc: '本轮生成几条回帖' },
  ],
  default: '为「{{board}}」板块的下列帖子生成 {{count}} 条立场与风格各异的回帖。\n\n'
    + '原帖：\n{{post}}\n\n此刻的世界：\n{{worldBlock}}\n\n可露面熟人：\n{{cast}}\n\n'
    + '板块要求：{{boardRule}}\n\n{{ecoBlock}}\n\n'
    + '每条必须咬住原帖具体细节：老手行话点破、中坚长分析并留漏洞给楼下反驳、新手误读发问、知情者补小料、阴阳玩梗与歪楼看热闹混搭。至少安排几条用 replyTo 直接反驳或接梗前层，形成楼中楼来回。\n'
    + '篇幅在半句暴言到三句拆解间错落，stance 在 support、oppose、tease、info、neutral 中混杂分布。\n'
    + '直接输出纯 JSON 数组：[{"author":"昵称","content":"内容","replyTo":"","stance":"support|oppose|tease|info|neutral"}]，共 {{count}} 条。',
});
// __FRM_PROMPTS_SPECIAL__
registerPromptTemplate({
  id: 'forum.match', appId: 'forum', appName: '世界论坛', name: '赛事战报',
  desc: '生成竞技、选拔或打榜战报帖。',
  vars: [
    { key: 'board', desc: '所在板块' }, { key: 'boardRule', desc: '板块专属规则' },
    { key: 'ecoBlock', desc: '生态浓度调校' }, { key: 'worldBlock', desc: '世界信息' }, { key: 'topic', desc: '方向' },
  ],
  default: '为赛事板块「{{board}}」撰写一篇全新战报帖。\n\n此刻的世界：\n{{worldBlock}}\n\n方向：{{topic}}\n\n板块要求：{{boardRule}}\n\n{{ecoBlock}}\n\n'
    + '写清对阵双方、决定走向的关键转折节点、具体招式或失误、赛果及对后续排位与口碑的冲击。点出争议判罚、热门翻车、黑马崛起或赔率倒挂，给看台各派留下撕扯靶点；复用绑定设定专名，不写死未结束赛事的终局。\n'
    + '直接输出纯 JSON：{"title":"战报标题","content":"正文","metadata":{"teamA":"参赛方A","teamB":"参赛方B","score":"比分或票数","winner":"胜者","round":"轮次","mvp":"本场MVP"}}',
});
registerPromptTemplate({
  id: 'forum.news', appId: 'forum', appName: '世界论坛', name: '报纸周刊',
  desc: '生成一期完整刊物，含头条与多栏目文章。',
  vars: [
    { key: 'board', desc: '所在板块' }, { key: 'boardRule', desc: '板块专属规则' },
    { key: 'ecoBlock', desc: '生态浓度调校' }, { key: 'worldBlock', desc: '世界信息' }, { key: 'topic', desc: '本期主题' },
  ],
  default: '为报纸周刊板块「{{board}}」编撰一期全新刊物。\n\n此刻的世界：\n{{worldBlock}}\n\n本期主题：{{topic}}\n\n板块要求：{{boardRule}}\n\n{{ecoBlock}}\n\n'
    + '刊物名、期号与栏目严格本土化，契合当前世界观。各栏目文风彻底错开：要闻克制实录，时评犀利带立场，市井八卦鲜活猎奇，商情落到具体物价涨跌，读者来信或争鸣栏呈现针锋相对的两种观点。\n'
    + '严格区分信源：既成公开事实可直陈，只见风声或痕迹的动向必须降格为坊间传闻或尚待证实，绝不泄露私域内幕；复用绑定设定专名。\n'
    + '直接输出纯 JSON：{"title":"本期主题","content":"编者按","metadata":{"issueNumber":"期号","articles":[{"title":"栏目标题","content":"正文","author":"作者","column":"栏目名"}]}}',
});
registerPromptTemplate({
  id: 'forum.rank', appId: 'forum', appName: '世界论坛', name: '榜单评分',
  desc: '生成带打分排名的民间榜单或避雷测评帖。',
  vars: [
    { key: 'board', desc: '所在板块' }, { key: 'boardRule', desc: '板块专属规则' },
    { key: 'ecoBlock', desc: '生态浓度调校' }, { key: 'worldBlock', desc: '世界信息' }, { key: 'topic', desc: '榜单主题' },
  ],
  default: '为榜单测评板块「{{board}}」写一份全新民间榜单或避雷测评帖。\n\n此刻的世界：\n{{worldBlock}}\n\n榜单主题：{{topic}}\n\n板块要求：{{boardRule}}\n\n{{ecoBlock}}\n\n'
    + '亮明评选口径与个人偏见，1~5 分必须拉开梯度，既有真夸也有狠踩避雷。每条点评落到具体体验、价位、工料、排队或暗坑细节，优先复用绑定设定专名。\n'
    + '直接输出纯 JSON：{"title":"榜单标题","content":"榜单缘起与总评","metadata":{"title":"榜单名","items":[{"name":"上榜对象","score":4,"note":"一句话点评"}]}}',
});
registerPromptTemplate({
  id: 'forum.qa', appId: 'forum', appName: '世界论坛', name: '问答知乎体',
  desc: '生成一个提问与多个不同立场的高赞回答。',
  vars: [
    { key: 'board', desc: '所在板块' }, { key: 'boardRule', desc: '板块专属规则' },
    { key: 'ecoBlock', desc: '生态浓度调校' }, { key: 'worldBlock', desc: '世界信息' }, { key: 'topic', desc: '提问主题' },
  ],
  default: '为问答板块「{{board}}」提出一个存在信息差或价值分歧的问题，并附 3~5 个风格迥异的高赞回答。\n\n此刻的世界：\n{{worldBlock}}\n\n提问主题：{{topic}}\n\n板块要求：{{boardRule}}\n\n{{ecoBlock}}\n\n'
    + '答主身份与视野错开：亲历者带细节复盘、从业老手拆利益链、反对派泼冷水、外加一句狠辣抖机灵；答主之间可暗中反驳拆台，不写成官宣百科，复用绑定设定专名。\n'
    + '直接输出纯 JSON：{"title":"问题标题","content":"问题补充说明","metadata":{"question":"问题","answers":[{"author":"答主","votes":128,"content":"回答正文"}]}}',
});
registerPromptTemplate({
  id: 'forum.echo', appId: 'forum', appName: '世界论坛', name: '演化→论坛民间回声',
  desc: '公开事件传开后，生成不同角度的民间热议帖。',
  vars: [
    { key: 'event', desc: '世界大事或演化事件' }, { key: 'board', desc: '所在板块' },
    { key: 'ecoBlock', desc: '生态浓度调校' }, { key: 'worldBlock', desc: '世界信息' }, { key: 'count', desc: '生成几帖' },
  ],
  default: '下列消息传开后，「{{board}}」板块冒出 {{count}} 个不同切入点的民间讨论帖。\n\n'
    + '传开的事情：\n{{event}}\n\n此刻的世界：\n{{worldBlock}}\n\n{{ecoBlock}}\n\n'
    + '网友只掌握边缘目击、零散风声与事后物价管制变化，必须呈现传闻失真：有人夸大离谱、有人抓错因果、有人趁机带节奏、有人贴出局部证据求证、有人只关心影响自己饭碗；严禁全知复述内幕，各帖角度互不重复。\n'
    + '直接输出纯 JSON 数组：[{"title":"标题","content":"正文","hot":false}]，共 {{count}} 条。',
});
registerPromptTemplate({
  id: 'forum.consensus', appId: 'forum', appName: '世界论坛', name: '民间共识→世界书',
  desc: '把一帖的民间舆论风向凝练成客观设定文本。',
  vars: [ { key: 'post', desc: '原帖与热门楼层' }, { key: 'worldBlock', desc: '世界信息' } ],
  default: '将下列论坛讨论沉淀出的民间主流看法、未解分歧与流传说法，凝练为 2~4 句客观史官式记录。\n\n帖子与热门楼层：\n{{post}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '使用完整实体名便于检索；明确区分公认态度与坊间争议，不把未证实猜测写成铁案，不写主角私域。直接输出这 2~4 句纯文本，无标题、无解释。',
});
registerPromptTemplate({
  id: 'forum.serial', appId: 'forum', appName: '世界论坛', name: '连载帖·更新一章',
  desc: '连载楼主承接前文与催更压力更新下一章。',
  vars: [
    { key: 'title', desc: '连载标题' }, { key: 'author', desc: '楼主昵称' },
    { key: 'board', desc: '所在板块' }, { key: 'prev', desc: '前文概要' },
    { key: 'nextIdx', desc: '本更章号' }, { key: 'urgeHint', desc: '催更压力' },
    { key: 'ecoBlock', desc: '生态浓度调校' }, { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '你是连载帖《{{title}}》的楼主「{{author}}」，正在「{{board}}」板块追更。\n\n'
    + '前文进展：\n{{prev}}\n\n{{urgeHint}}\n\n此刻的世界：\n{{worldBlock}}\n\n{{ecoBlock}}\n\n'
    + '请撰写第 {{nextIdx}} 更：自然承接前文并推进实质情节，200~480 字，结尾留出让人催更的新悬念或反转。\n'
    + '直接输出纯 JSON：{"chapterTitle":"本更小标题(可空)","content":"本更正文"}',
});
registerPromptTemplate({
  id: 'forum.hot', appId: 'forum', appName: '世界论坛', name: '全网实时热搜榜',
  desc: '生成当前世界正在热议的实时热搜词条（原微博热搜融入世界论坛）。',
  vars: [
    { key: 'cast', desc: '可点名的具名角色' }, { key: 'ecoBlock', desc: '生态浓度调校' },
    { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '生成当前世界公共舆论场上的 8 条「实时热搜词条」。\n\n此刻的世界：\n{{worldBlock}}\n\n可露面熟人：\n{{cast}}\n\n{{ecoBlock}}\n\n'
    + '热搜覆盖市井物价、行业风波、八卦爆料、赛事榜单与奇闻趣事，至少六成与主角无关；tag 可选「爆」「沸」「热」「新」「荐」或留空，heat 给拟真热度值（如 182万）。\n'
    + '直接输出纯 JSON 数组：[{"keyword":"热搜词条(12字内)","tag":"热","desc":"一句话导语","heat":"98万"}]',
});
// __FRM_FRAGMENTS__
// —— 小片段提示词（可编辑）：帖子类型规则 + 生态浓度包装语。
//    玩家可在 设置→功能提示词 里编辑绑定这些片段，改设置即改文字，不必动主提示词。
const FRM_TYPE_FRAG_PREFIX = 'forum.frag.type.';
const TYPE_FRAG_DEFAULTS: Record<PostType, string> = {
  normal: '这是一个普通讨论帖：日常吐槽/安利/求问/闲聊，轻松自然即可。',
  vote: '这是一个投票帖：正文抛出一个让人想站队的问题，并在 poll 字段给 2~4 个对立鲜明的选项。网友会边盖楼边投票、为自己那票拉人。',
  bounty: '这是一个悬赏求助帖：楼主悬赏征集某个情报/答案/线索，bounty 字段写清悬赏内容与酬劳。回帖里会有人认真提供线索、有人来骗赏、有人凑热闹。',
  serial: '这是一个连载帖：楼主以「连载/追更」的方式讲一个正在发生的事（第①更），埋钩子让人追更催更；正文结尾留个悬念。',
  expose: '这是一个爆料瓜帖（有生命周期）：楼主匿名爆一个还没实锤的猛料，语气「我有个朋友…」「不方便说是谁但是…」，信息半遮半掩，让人蹲后续、求锤、猜当事人。这是瓜的「爆料」阶段。',
  chain: '这是一个段子接龙帖：楼主抛出一句自带反转槽点或开放式填空的上半句，吸引楼下网友接梗、续写神评、整活接龙。',
};
const FRM_ECO_FRAG_ID = 'forum.frag.eco';
registerPromptTemplate({
  id: FRM_ECO_FRAG_ID, appId: 'forum', appName: '世界论坛', name: '生态浓度注入（小片段）',
  desc: '「生态浓度」设置会按当前档位拼成 {{lines}}（活跃/吃瓜/网暴阀/玩梗/色情/肉欲），作为每次生成的生态调校注入。改设置即改档位文字，这里可改外层包装语。',
  vars: [{ key: 'lines', desc: '按档位拼好的生态行' }],
  default: '【本论坛生态浓度】（按玩家设定调节，务必体现在生成里）\n{{lines}}',
});
for (const t of POST_TYPES) {
  registerPromptTemplate({
    id: FRM_TYPE_FRAG_PREFIX + t.key, appId: 'forum', appName: '世界论坛', name: `帖子类型·${t.label}（小片段）`,
    desc: `发「${t.label}」时附加的类型专属要求：${t.hint}`, vars: [], default: TYPE_FRAG_DEFAULTS[t.key],
  });
}
function typeRule(pt: PostType): string { return getPromptText(FRM_TYPE_FRAG_PREFIX + pt) || TYPE_FRAG_DEFAULTS[pt] || ''; }
function forumFragmentIds(): string[] {
  return [FRM_ECO_FRAG_ID, ...POST_TYPES.map(t => FRM_TYPE_FRAG_PREFIX + t.key)];
}

// 生态浓度 → 全站统一 0–100 五档执行要求
function ecoBlock(): string {
  const s = getForumSettings();
  const base = buildEcoDirective([
    {
      label: '论坛活跃度', value: s.ecoActivity ?? 55, fallback: 55,
      levels: [
        '冷清零星几帖，回复稀少',
        '正常有来有回，节奏平稳',
        '热闹多帖多楼，回复积极',
        '高频刷屏裂变，跟帖翻页迅速',
        '全站沸腾洗版，热帖井喷楼层暴涨',
      ],
    },
    {
      label: '吃瓜/八卦浓度', value: s.ecoGossip ?? 60, fallback: 60,
      levels: [
        '几乎不吃瓜，聚焦常规讨论',
        '偶有小道消息与轻度八卦',
        '瓜田频出，暧昧、争宠与爆料贴常见',
        '大瓜连环，反转爆料与扒皮深挖密集',
        '全员吃瓜沸反盈天，连环惊天大瓜占满版面',
      ],
    },
    {
      label: '对线/挂人烈度', value: s.ecoToxic ?? 25, fallback: 25,
      levels: [
        '纯良性玩闹，无恶意攻击',
        '偶尔抬杠吐槽与轻度嘴替',
        '对线反驳常见，立场交锋明显',
        '挂人、控评、带节奏与楼中楼互撕频出',
        '激烈对线修罗场，站队互喷、控评与反讽拉满',
      ],
    },
    {
      label: '玩梗/造梗浓度', value: s.ecoMeme ?? 55, fallback: 55,
      levels: [
        '正经发言为主，极少玩梗',
        '偶见熟梗与轻微调侃',
        '黑话与抽象话齐飞，玩梗自然密集',
        '梗密度极高，回帖普遍带黑话与复读接龙',
        '整楼都在造梗玩梗，抽象神评刷屏不断',
      ],
    },
    {
      label: '色情度', value: s.ecoErotic ?? 25, fallback: 25,
      levels: [
        '纯清水讨论，不出现擦边或露骨内容',
        '偶有含蓄擦边调侃',
        '擦边与成人向帖子常见',
        '露骨直白讨论活跃，尺度明显放开',
        '成人向露骨内容高频刷屏，尺度直白拉满',
      ],
    },
    {
      label: '肉欲度', value: s.ecoCarnal ?? 30, fallback: 30,
      levels: [
        '清淡克制，不着重描写身材诱惑',
        '略带媚态与轻度肉感调侃',
        '肉欲表现较浓，外貌体态与暧昧挑逗明显',
        '肉欲张力密集铺陈，身材媚态特写高频出现',
        '肉欲氛围极致浓烈，直白官能与诱惑细节拉满',
      ],
    },
  ]);
  const extras: string[] = [];
  if (s.antiSpoiler !== false) extras.push('- 防剧透：只反映已在正文公开发生的信息，不剧透未发生剧情。');
  if ((s.blockWords || []).length) extras.push('- 屏蔽词回避：禁止出现「' + (s.blockWords || []).join('、') + '」');
  const merged = extras.length ? base + '\n' + extras.join('\n') : base;
  return (getPromptText(FRM_ECO_FRAG_ID) || '【本论坛生态浓度】\n{{lines}}').replace(/\{\{lines\}\}/g, merged);
}
// __FRM_APIPLAN__
// API 利用配置
registerApiPlan({
  appId: 'forum', appName: '世界论坛',
  features: [
    { id: 'post', name: '发帖', desc: 'AI 以角色/马甲身份发主题帖（核心）', defaultOn: true, standalone: true },
    { id: 'populate', name: '一键铺帖/刷新', desc: '一次刷出一整版不同人不同类型的帖子（营造论坛生态）', defaultOn: true, standalone: true },
    { id: 'replies', name: '盖楼对线', desc: '针对帖子一次生成一批回帖（核心）', defaultOn: true, standalone: true },
    { id: 'echo', name: '演化回声', desc: '把世界大事变成一批民间热议帖', defaultOn: true, standalone: true },
    { id: 'consensus', name: '凝练民间共识', desc: '从帖子与回帖中整理当前可见的民间观点', defaultOn: true, standalone: true },
    { id: 'syncWb', name: '同步到世界书', desc: '把热帖/民间共识写进主世界书，正文可读', defaultOn: false, standalone: false },
  ],
  counts: [
    { key: 'postCount', name: '自动发帖数', desc: '自动触发时一次发几帖', def: 2, min: 1, max: 8 },
    { key: 'populateCount', name: '一键铺帖数', desc: '点「刷新版面」一次铺几帖', def: 6, min: 3, max: 20 },
    { key: 'replyCount', name: '盖楼回帖数', desc: '一次盖几层楼', def: 5, min: 2, max: 16 },
    { key: 'echoCount', name: '演化回声帖数', desc: '一件大事生成几个热议帖', def: 3, min: 1, max: 8 },
  ],
});

// 注入正文：把论坛内容片段化注入（默认全关，玩家在 设置→注入正文 里选去向）
registerInjectPlan({
  appId: 'forum', appName: '世界论坛',
  segments: [
    {
      id: 'hot', name: '论坛热帖', kind: 'fact',
      desc: '把当前论坛的热帖注入正文，作为民间舆论焦点的背景。',
      module: '热榜', what: '论坛置顶与热门讨论帖切片。',
      guide: '仅反映外界公开流传的讨论面，角色可被舆论牵动或谈及，不逐条复述。',
      build: () => {
        const posts = getPosts().filter(p => p.hot || p.pinned).slice(0, 8);
        const list = posts.length ? posts : getPosts().slice(0, 8);
        if (!list.length) return null;
        const body = list.map(p => `「${p.title}」 by ${p.anon ? '匿名' : p.author}（${p.replies.length}楼·${p.likes}赞）`).join('\n');
        return { body, meta: { 条数: String(list.length) } };
      },
    },
    {
      id: 'gossip', name: '正在追的瓜', kind: 'fact',
      desc: '把正在追踪的爆料瓜（及其当前阶段）注入正文，作为民间悬而未决的热点。',
      module: '追瓜', what: '论坛上正在发酵、尚未定论的爆料与传闻进展。',
      guide: '作为未证实的民间悬念话题被提及或议论，不得当成确凿事实。',
      build: () => {
        const gs = getTrackingGossip().slice(0, 6);
        if (!gs.length) return null;
        const body = gs.map(p => `「${p.title}」[${GOSSIP_STAGES.find(x => x.key === (p.gossip?.stage || 'seed'))?.label || '爆料'}阶段]`).join('\n');
        return { body, meta: { 条数: String(gs.length) } };
      },
    },
    {
      id: 'memes', name: '论坛黑话/流行梗', kind: 'fact',
      desc: '把论坛沉淀的黑话/流行梗注入正文，让剧情知道民间此刻在流行什么词。',
      module: '黑话百科', what: '论坛当前流行的黑话、热梗与释义。',
      guide: '常逛论坛的角色可在合适语境中自然带出，不生硬堆砌。',
      build: () => {
        const ms = getMemes().slice(0, 12);
        if (!ms.length) return null;
        const body = ms.map(m => `${m.word}${m.meaning ? '：' + m.meaning : ''}`).join('\n');
        return { body, meta: { 条数: String(ms.length) } };
      },
    },
  ],
});

function forumJailbreak(): string { return (getPromptText('forum.jailbreak') || '').trim(); }
function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }

// 世界信息块（时间/地点 + 可选正文参考）
function worldInfoBlock(): string {
  const st = getForumSettings();
  let s = '';
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const d = bridge?.getCurrentData?.();
    const w = (d && typeof d === 'object') ? (d['世界信息'] || {}) : {};
    const bits = [w?.['日期'] ? `日期：${w['日期']}` : '', w?.['时间'] ? `时间：${w['时间']}` : '', w?.['天气'] ? `天气：${w['天气']}` : ''].filter(Boolean);
    if (bits.length) s += bits.join('　') + '\n';
  } catch (e) { void e; }
  if (st.useFloors && st.floorCount > 0) {
    const floors = readTavernFloors(st.floorCount);
    if (floors.trim()) s += `【最近剧情参考】\n${floors}`;
  }
  return s.trim() || '（无特别的世界信息，按板块与设定自由发挥。）';
}
function boardRule(b?: { prompt?: string }): string {
  const p = (b?.prompt || '').trim();
  return (p || '（无板块专属规则，按板块名与简介合理发挥。）') + decentralizedNote();
}
async function boardRuleWithWb(b?: { name?: string; prompt?: string }): Promise<string> {
  const base = boardRule(b);
  const wb = b?.name ? await buildCatWbContext('forum', b.name).catch(() => '') : '';
  return wb ? `${base}\n\n【本板块绑定世界书设定】\n${wb}` : base;
}
// 板块类型中文短标签（列表/卡片展示用）
function boardTypeLabel(t?: string): string {
  return t === 'match' ? '赛事' : t === 'news' ? '周刊' : t === 'rank' ? '榜单' : t === 'qa' ? '问答' : '论坛';
}
async function worldbookAnchor(): Promise<string> {
  const s = getForumSettings();
  if (!s.worldbookEntryKeys.length) return '';   // 勾了条目就注入
  try {
    const text = await buildInjectFromKeys(s.worldbookEntryKeys);
    return text ? `【绑定设定（世界观与人物的唯一事实来源，务必遵守）】\n${text}\n\n` : '';
  } catch (e) { void e; return ''; }
}
function decentralizedNote(): string {
  return getForumSettings().decentralized
    ? '\n【去中心化】论坛大部分内容应与主角无关，反映这个世界的众人各自的日常；只有少数帖子可能间接提到主角。'
    : '';
}
function castBlock(): string {
  const cs = getContacts().filter(c => !c.isUser);
  if (!cs.length) return '（暂无具名熟人，全部用路人马甲。）';
  return cs.slice(0, 12).map(c => `● ${c.name}${c.persona ? `：${c.persona.slice(0, 60)}` : ''}`).join('\n');
}
// __FRM_STATE__
// ==================== 状态机 ====================
type NavName = 'boards' | 'essence' | 'gossip' | 'memes' | 'settings';
type ViewState =
  | { name: 'nav'; nav: NavName }
  | { name: 'board'; boardId: string }
  | { name: 'post'; postId: string };
type SheetKind = 'newBoard' | 'newPost' | 'reply';
let _view: ViewState = { name: 'nav', nav: 'boards' };
let _sheet: { kind: SheetKind; boardId?: string; postId?: string } | null = null;
let _setCat = 'context';        // 设置分类
let _promptEditId: string | null = null;
let _npType: PostType = 'normal';  // 发帖草稿类型
let _npAnon = false;               // 发帖草稿是否匿名
let _searchQ = '';                 // 全站关键词检索
let _topicFilter = '';             // 话题/热搜聚合筛选
let _memeFilter = '';              // 黑话百科联动筛选

function matchesPostFilter(p: ForumPost): boolean {
  const q = _searchQ.trim().toLowerCase();
  const tf = _topicFilter.trim().toLowerCase();
  const mf = _memeFilter.trim().toLowerCase();
  if (!q && !tf && !mf) return true;
  const hay = `${p.title}\n${p.content}\n${p.author}\n${p.topic || ''}\n${(p.replies || []).map(r => r.content).join('\n')}`.toLowerCase();
  if (q && !hay.includes(q)) return false;
  if (tf && !hay.includes(tf)) return false;
  if (mf && !hay.includes(mf)) return false;
  return true;
}
function filterBarHtml(): string {
  const chips: string[] = [];
  if (_topicFilter) chips.push(`<span class="thw-tag">#${esc(_topicFilter)}# <button class="thw-iconbtn" data-frm-filter-clear="topic" type="button" title="清除话题筛选">${iconHtml('fa-xmark')}</button></span>`);
  if (_memeFilter) chips.push(`<span class="thw-tag">梗·${esc(_memeFilter)} <button class="thw-iconbtn" data-frm-filter-clear="meme" type="button" title="清除黑话筛选">${iconHtml('fa-xmark')}</button></span>`);
  return `<div class="thw-frm-searchbar" style="display:flex;align-items:center;gap:8px;padding:8px 14px 4px;flex-wrap:wrap">
    <div style="display:flex;align-items:center;gap:6px;flex:1;min-width:180px;background:rgba(255,255,255,.72);border:1px solid var(--pw-border,#ead8e0);border-radius:10px;padding:4px 10px">
      <span style="opacity:.6">${iconHtml('fa-magnifying-glass')}</span>
      <input type="search" class="thw-frm-search" value="${escAttr(_searchQ)}" placeholder="搜索全站帖子、作者、话题或神评…" style="border:0;background:transparent;outline:none;width:100%;font-size:12.5px">
      ${_searchQ ? `<button class="thw-iconbtn" data-frm-filter-clear="q" type="button" title="清空搜索">${iconHtml('fa-xmark')}</button>` : ''}
    </div>
    ${chips.join('')}
  </div>`;
}

function timeLabel(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function avatarChip(name: string, anon = false): string {
  return `<span class="thw-frm-av${anon ? ' thw-frm-av-anon' : ''}">${anon ? iconHtml('fa-user-secret') : esc((name || '?').slice(0, 1))}</span>`;
}
// __FRM_VIEWS__
// ==================== 左栏：导航 + 板块轨 ====================
const NAV_ITEMS: { id: NavName; icon: string; label: string }[] = [
  { id: 'boards', icon: 'fa-comments', label: '全部板块' },
  { id: 'gossip', icon: 'fa-fire-flame-curved', label: '追瓜中' },
  { id: 'essence', icon: 'fa-award', label: '精华墙' },
  { id: 'memes', icon: 'fa-hashtag', label: '黑话百科' },
  { id: 'settings', icon: 'fa-gear', label: '论坛设置' },
];
function curNav(): NavName | '' {
  if (_view.name === 'nav') return _view.nav;
  return '';
}
function sidebarHtml(): string {
  const navs = NAV_ITEMS.map(n => {
    const on = curNav() === n.id;
    let badge = '';
    if (n.id === 'gossip') { const g = getTrackingGossip().length; if (g) badge = `<span class="thw-frm-nav-badge">${g}</span>`; }
    if (n.id === 'essence') { const e = getEssencePosts().length; if (e) badge = `<span class="thw-frm-nav-badge">${e}</span>`; }
    return `<button class="thw-frm-nav${on ? ' on' : ''}" data-frm-nav="${n.id}" type="button"><span class="thw-frm-nav-ico">${iconHtml(n.icon)}</span><span class="thw-frm-nav-lbl">${esc(n.label)}</span>${badge}</button>`;
  }).join('');
  // 板块快捷轨
  const boards = getBoards();
  const brail = boards.length
    ? boards.map(b => {
        const on = (_view.name === 'board' && _view.boardId === b.id) || (_view.name === 'post' && getPost(_view.postId)?.boardId === b.id);
        return `<button class="thw-frm-brail${on ? ' on' : ''}" data-frm-board="${esc(b.id)}" type="button" title="${escAttr(b.desc || b.name)}">
          <span class="thw-frm-brail-ico">${iconHtml(b.icon || 'fa-comments')}</span>
          <span class="thw-frm-brail-mid"><span class="thw-frm-brail-name">${esc(b.name)}</span><span class="thw-frm-brail-cnt">${getPosts(b.id).length} 帖</span></span>
        </button>`;
      }).join('')
    : `<div class="thw-frm-brail-empty">还没有板块，点下方「新板块」建一个。</div>`;
  return `<aside class="thw-sidebar thw-frm-side">
    <div class="thw-frm-side-brand">${iconHtml('fa-globe')} <b>世界论坛</b></div>
    <nav class="thw-frm-navs">${navs}</nav>
    <div class="thw-frm-side-sep">板块<button class="thw-frm-side-add" data-frm-new-board type="button" title="新建板块">${iconHtml('fa-plus')}</button></div>
    <div class="thw-frm-brails">${brail}</div>
  </aside>`;
}
// __FRM_VIEWS_CONTENT__
// ---- 中列：帖子行 ----
function postRowHtml(p: ForumPost): string {
  const b = getBoard(p.boardId);
  const typeMeta = POST_TYPES.find(t => t.key === (p.postType || 'normal'));
  const badges = [
    p.pinned ? `<span class="thw-frm-tagp pin">${iconHtml('fa-thumbtack')}顶</span>` : '',
    p.hot ? `<span class="thw-frm-tagp hot">${iconHtml('fa-fire')}热</span>` : '',
    p.essence ? `<span class="thw-frm-tagp ess">${iconHtml('fa-award')}精</span>` : '',
    p.locked ? `<span class="thw-frm-tagp lock">${iconHtml('fa-lock')}锁</span>` : '',
    (p.postType && p.postType !== 'normal' && typeMeta) ? `<span class="thw-frm-tagp typ">${iconHtml(typeMeta.icon)}${typeMeta.label}</span>` : '',
    (p.postType === 'expose' && p.gossip) ? `<span class="thw-frm-tagp gos">${iconHtml(GOSSIP_STAGES.find(g => g.key === p.gossip!.stage)?.icon || 'fa-seedling')}${GOSSIP_STAGES.find(g => g.key === p.gossip!.stage)?.label || '爆料'}</span>` : '',
  ].filter(Boolean).join('');
  const sel = _view.name === 'post' && _view.postId === p.id;
  const topicTag = p.topic ? `<span class="thw-frm-tagp typ">#${esc(p.topic)}#</span>` : '';
  const excerptRaw = (p.content || '').replace(/\s+/g, ' ').trim();
  const excerpt = excerptRaw.length > 96 ? excerptRaw.slice(0, 96) + '…' : excerptRaw;
  return `<button class="thw-frm-prow${sel ? ' on' : ''}" data-frm-post="${esc(p.id)}" type="button">
    <span class="thw-frm-prow-top">${badges}${topicTag}<span class="thw-frm-prow-title">${esc(p.title)}</span></span>
    ${excerpt ? `<span class="thw-frm-prow-excerpt">${esc(excerpt)}</span>` : ''}
    <span class="thw-frm-prow-foot">
      <span class="thw-frm-prow-sub">${avatarChip(p.author, p.anon)}${esc(p.anon ? p.author + '（匿名）' : p.author)}${b ? ` · <span class="thw-frm-prow-board">${esc(b.name)}</span>` : ''} · ${timeLabel(p.ts)}</span>
      <span class="thw-frm-prow-stats"><span>${iconHtml('fa-comment-dots')} ${p.replies.length}</span><span>${iconHtml('fa-thumbs-up')} ${p.likes}</span></span>
    </span>
  </button>`;
}
// ---- 中列：板块帖子流 ----
function boardFeedHtml(boardId: string): string {
  const b = getBoard(boardId);
  if (!b) return `<div class="thw-content"><div class="thw-topbar"><span class="thw-topbar-title">板块不存在</span></div></div>`;
  const posts = getPosts(boardId).filter(matchesPostFilter);
  const isSpecial = b.type === 'match' || b.type === 'news' || b.type === 'rank' || b.type === 'qa';
  const specMeta: Record<string, { icon: string; label: string }> = {
    match: { icon: 'fa-crown', label: '生成战报' }, news: { icon: 'fa-note-sticky', label: '出新一期' },
    rank: { icon: 'fa-ranking-star', label: '生成榜单' }, qa: { icon: 'fa-circle-question', label: '提个问题' },
  };
  const sm = specMeta[b.type || ''] || specMeta.match;
  const genBtn = isSpecial
    ? `<button class="thw-btn-primary thw-btn-mini" data-frm-special="${esc(b.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml(sm.icon)} ${sm.label}</button>`
    : `<button class="thw-btn thw-btn-mini" data-frm-refresh="${esc(b.id)}" type="button" ${_busy ? 'disabled' : ''} title="一口气刷出一整版新帖（增量）">${_busy ? iconHtml('fa-spinner') : iconHtml('fa-rotate')} 刷新</button>
       <button class="thw-btn thw-btn-mini" data-frm-refresh-ow="${esc(b.id)}" type="button" ${_busy ? 'disabled' : ''} title="清掉路人旧帖后重新铺版（保留你发的/加精/置顶/在追的瓜）">${iconHtml('fa-eraser')} 覆盖刷新</button>
       <button class="thw-btn-primary thw-btn-mini" data-frm-new-post="${esc(b.id)}" type="button">${iconHtml('fa-pen')} 发帖</button>`;
  const list = posts.length ? posts.map(postRowHtml).join('') : `<div class="thw-empty"><div class="thw-empty-t">${(_searchQ || _topicFilter || _memeFilter) ? '没有匹配的帖子' : '这个板块还没有帖子'}</div><div class="thw-empty-d">${(_searchQ || _topicFilter || _memeFilter) ? '换个关键词或清空上方筛选条件再看。' : '发一帖，或让某个角色/马甲来开个楼。'}</div></div>`;
  return `<div class="thw-content thw-frm-content">
    <div class="thw-topbar">
      <span class="thw-frm-topico">${iconHtml(b.icon || 'fa-comments')}</span>
      <span class="thw-topbar-title">${esc(b.name)}</span>
      ${b.moderator ? `<span class="thw-frm-mod">${iconHtml('fa-user-shield')} 吧主 ${esc(b.moderator)}</span>` : ''}
      <span class="thw-topbar-spacer"></span>
      <button class="thw-btn thw-btn-mini" data-frm-board-edit="${esc(b.id)}" type="button" title="板块设置/版规/吧主">${iconHtml('fa-sliders')}</button>
      ${genBtn}
    </div>
    ${b.desc ? `<div class="thw-frm-banner">${esc(b.desc)}${b.rules ? `<span class="thw-frm-banner-rule">${iconHtml('fa-scroll')} 版规：${esc(b.rules)}</span>` : ''}</div>` : ''}
    ${filterBarHtml()}
    <div class="thw-content-pad thw-frm-feed">${list}</div>
  </div>`;
}
// __FRM_VIEWS_NAV__
// ---- 中列：导航页 ----
function navContentHtml(nav: NavName): string {
  if (nav === 'settings') return settingsHtml();
  if (nav === 'boards') {
    const boards = getBoards();
    const cards = boards.length ? boards.map(b => `<button class="thw-frm-bcard" data-frm-board="${esc(b.id)}" type="button">
      <span class="thw-frm-bcard-ico">${iconHtml(b.icon || 'fa-comments')}</span>
      <span class="thw-frm-bcard-name">${esc(b.name)}</span>
      <span class="thw-frm-bcard-desc">${esc(b.desc || '')}</span>
      <span class="thw-frm-bcard-cnt">${getPosts(b.id).length} 帖 · ${boardTypeLabel(b.type)}</span>
      <span class="thw-frm-bcard-del" data-frm-board-del="${esc(b.id)}" title="删除板块">${iconHtml('fa-trash')}</span>
    </button>`).join('') : `<div class="thw-empty"><div class="thw-empty-t">还没有板块</div><div class="thw-empty-d">建一个板块（八卦茶话室/树洞匿名版/坊市拼单区…），让这个世界的人在里面发帖盖楼吃瓜。</div></div>`;
    /* 最近在聊：把各板块的帖并成一条跨板块时间线。
       原来「全部板块」页只有四张入口卡，一屏里三分之二是空白；
       补一条时间线页面才立得住，顺手给了「从全站任意帖直接进详情」的入口。 */
    const hasFilter = !!(_searchQ.trim() || _topicFilter.trim() || _memeFilter.trim());
    const recent = boards
      .flatMap(b => getPosts(b.id))
      .filter(matchesPostFilter)
      .sort((x, y) => (y.ts || 0) - (x.ts || 0))
      .slice(0, hasFilter ? 30 : 8);
    const recentHtml = recent.length
      ? `<div class="thw-frm-secthd">${iconHtml(hasFilter ? 'fa-magnifying-glass' : 'fa-clock')} ${hasFilter ? '全站匹配结果' : '最近在聊'}<span class="thw-frm-secthd-n">${recent.length}</span></div>
         <div class="thw-content-pad thw-frm-feed thw-frm-feed-recent">${recent.map(p => postRowHtml(p)).join('')}</div>`
      : (hasFilter ? `<div class="thw-empty"><div class="thw-empty-t">没有找到匹配帖子</div><div class="thw-empty-d">点击上方热搜词可直接开新话题帖，或清空筛选条件。</div></div>` : '');
    return `<div class="thw-content thw-frm-content">
      <div class="thw-topbar"><span class="thw-topbar-title">${iconHtml('fa-comments')} 全部板块</span><span class="thw-topbar-spacer"></span>
        <button class="thw-btn thw-btn-mini" data-frm-refresh-all type="button" ${_busy ? 'disabled' : ''} title="让 AI 给每个论坛板块都刷一批帖，一次把整个论坛的生态养起来">${_busy ? iconHtml('fa-spinner') : iconHtml('fa-rotate')} 养号刷全站</button>
        <button class="thw-btn-primary thw-btn-mini" data-frm-new-board type="button">${iconHtml('fa-plus')} 新板块</button></div>
      ${filterBarHtml()}
      ${hasFilter ? '' : `<div class="thw-content-pad"><div class="thw-frm-bgrid">${cards}</div></div>`}
      ${recentHtml}
    </div>`;
  }
  if (nav === 'gossip') {
    const gs = getTrackingGossip().filter(matchesPostFilter);
    const list = gs.length ? gs.map(postRowHtml).join('') : `<div class="thw-empty"><div class="thw-empty-t">还没有在追的瓜</div><div class="thw-empty-d">发「爆料瓜」帖或点帖子里的「追这个瓜」，它就会出现在这里，并显示发酵进度。</div></div>`;
    return `<div class="thw-content thw-frm-content"><div class="thw-topbar"><span class="thw-topbar-title">${iconHtml('fa-fire-flame-curved')} 追瓜中</span></div>
      ${filterBarHtml()}
      <div class="thw-content-pad thw-frm-feed">${list}</div></div>`;
  }
  if (nav === 'essence') {
    const es = getEssencePosts().filter(matchesPostFilter);
    const list = es.length ? es.map(postRowHtml).join('') : `<div class="thw-empty"><div class="thw-empty-t">精华墙还是空的</div><div class="thw-empty-d">在帖子详情点「加精」，好帖就会沉淀到这面墙上。</div></div>`;
    return `<div class="thw-content thw-frm-content"><div class="thw-topbar"><span class="thw-topbar-title">${iconHtml('fa-award')} 精华墙</span></div>
      ${filterBarHtml()}
      <div class="thw-content-pad thw-frm-feed">${list}</div></div>`;
  }
  if (nav === 'memes') {
    const ms = getMemes();
    const rows = ms.length ? ms.map(m => `<div class="thw-frm-meme"><button class="thw-frm-meme-w" data-frm-meme-filter="${escAttr(m.word)}" type="button" title="点击按此黑话筛选全站相关帖子" style="background:none;border:0;cursor:pointer;text-align:left;padding:0;font-weight:700;color:var(--pw-accent-strong,#b4426d)">#${esc(m.word)}</button><span class="thw-frm-meme-m">${esc(m.meaning || '（暂无释义）')}</span><span class="thw-frm-meme-h">${iconHtml('fa-fire')} ${m.heat}</span><button class="thw-iconbtn thw-frm-meme-del" data-frm-meme-del="${esc(m.id)}" title="删除">${iconHtml('fa-xmark')}</button></div>`).join('') : `<div class="thw-empty"><div class="thw-empty-t">还没有沉淀黑话</div><div class="thw-empty-d">盖楼时论坛会自动沉淀流行梗（可在设置里关），也能手动加一条。</div></div>`;
    return `<div class="thw-content thw-frm-content"><div class="thw-topbar"><span class="thw-topbar-title">${iconHtml('fa-hashtag')} 黑话/流行梗百科</span><span class="thw-topbar-spacer"></span><button class="thw-btn thw-btn-mini" data-frm-meme-add type="button">${iconHtml('fa-plus')} 手动加梗</button></div>
      <div class="thw-content-pad">${rows}</div></div>`;
  }
  return '';
}
// __FRM_VIEWS_POST__
// 板块类型专属 metadata（赛事记分牌 / 报纸栏目）
function metadataHtml(p: { metadata?: any }, type?: string): string {
  const m = p.metadata;
  if (!m || typeof m !== 'object') return '';
  if (type === 'match') {
    return `<div class="thw-frm-scoreboard">
      <div class="thw-frm-sb-teams"><span class="thw-frm-sb-team">${esc(m.teamA || '?')}</span><span class="thw-frm-sb-score">${esc(m.score || 'VS')}</span><span class="thw-frm-sb-team">${esc(m.teamB || '?')}</span></div>
      <div class="thw-frm-sb-meta">${m.round ? `<span>${iconHtml('fa-flag')} ${esc(m.round)}</span>` : ''}${m.winner ? `<span>${iconHtml('fa-crown')} 胜：${esc(m.winner)}</span>` : ''}${m.mvp ? `<span>${iconHtml('fa-star')} MVP：${esc(m.mvp)}</span>` : ''}</div>
    </div>`;
  }
  if (type === 'news' && Array.isArray(m.articles)) {
    const arts = m.articles.map((a: any) => `<div class="thw-frm-news-art"><div class="thw-frm-news-col">${esc(a.column || '栏目')}</div><div class="thw-frm-news-t">${esc(a.title || '')}</div><div class="thw-frm-news-c">${esc(a.content || '').replace(/\n/g, '<br>')}</div><div class="thw-frm-news-by">— ${esc(a.author || '本刊')}</div></div>`).join('');
    return `<div class="thw-frm-news">${m.issueNumber ? `<div class="thw-frm-news-issue">第 ${esc(m.issueNumber)} 期</div>` : ''}${arts}</div>`;
  }
  if (type === 'rank' && Array.isArray(m.items)) {
    const rows = m.items.slice(0, 20).map((it: any, i: number) => {
      const score = Number(it?.score);
      const stars = Number.isFinite(score) ? '★'.repeat(Math.max(0, Math.min(5, Math.round(score)))) + '☆'.repeat(5 - Math.max(0, Math.min(5, Math.round(score)))) : '';
      return `<div class="thw-frm-rank-row"><span class="thw-frm-rank-no">${i + 1}</span><span class="thw-frm-rank-name">${esc(it?.name || '?')}</span>${stars ? `<span class="thw-frm-rank-stars">${stars}</span>` : ''}${it?.note ? `<span class="thw-frm-rank-note">${esc(it.note)}</span>` : ''}</div>`;
    }).join('');
    return `<div class="thw-frm-rank">${m.title ? `<div class="thw-frm-rank-h">${iconHtml('fa-ranking-star')} ${esc(m.title)}</div>` : ''}${rows}</div>`;
  }
  if (type === 'qa') {
    const ans = Array.isArray(m.answers) ? m.answers : [];
    const answers = ans.slice(0, 8).map((a: any) => `<div class="thw-frm-qa-ans"><div class="thw-frm-qa-by">${esc(a?.author || '匿名答主')}${a?.votes ? ` · ${esc(a.votes)} 赞同` : ''}</div><div class="thw-frm-qa-c">${esc(a?.content || '').replace(/\n/g, '<br>')}</div></div>`).join('');
    return `<div class="thw-frm-qa">${m.question ? `<div class="thw-frm-qa-q">${iconHtml('fa-circle-question')} ${esc(m.question)}</div>` : ''}${answers}</div>`;
  }
  return '';
}
// 投票 / 悬赏 / 瓜生命周期块
function pollHtml(p: ForumPost): string {
  if (p.postType !== 'vote' || !p.poll) return '';
  const total = p.poll.options.reduce((n, o) => n + (o.votes || 0), 0) || 1;
  const opts = p.poll.options.map((o, i) => {
    const pct = Math.round((o.votes || 0) / total * 100);
    const voted = p.poll!.voted === i;
    return `<button class="thw-frm-poll-opt${voted ? ' voted' : ''}${typeof p.poll!.voted === 'number' ? ' done' : ''}" data-frm-vote="${esc(p.id)}" data-frm-vote-i="${i}" type="button" ${typeof p.poll!.voted === 'number' ? 'disabled' : ''}>
      <span class="thw-frm-poll-bar" style="width:${typeof p.poll!.voted === 'number' ? pct : 0}%"></span>
      <span class="thw-frm-poll-txt">${esc(o.text)}</span><span class="thw-frm-poll-pct">${typeof p.poll!.voted === 'number' ? pct + '%' : ''}</span>
    </button>`;
  }).join('');
  return `<div class="thw-frm-poll"><div class="thw-frm-poll-h">${iconHtml('fa-square-poll-vertical')} 投票 · ${total} 人参与</div>${opts}</div>`;
}
function bountyHtml(p: ForumPost): string {
  if (p.postType !== 'bounty' || !p.bounty) return '';
  return `<div class="thw-frm-bounty${p.bounty.solved ? ' solved' : ''}">
    <div class="thw-frm-bounty-h">${iconHtml('fa-hand-holding-dollar')} 悬赏：${esc(p.bounty.reward)}${p.bounty.solved ? ' <em>已结</em>' : ''}</div>
    ${p.bounty.answer ? `<div class="thw-frm-bounty-ans">${iconHtml('fa-circle-check')} 采纳答案：${esc(p.bounty.answer)}</div>` : `<button class="thw-btn thw-btn-mini" data-frm-bounty-solve="${esc(p.id)}" type="button">${iconHtml('fa-circle-check')} 采纳一个楼层为答案（结帖）</button>`}
  </div>`;
}
function serialHtml(p: ForumPost): string {
  if (p.postType !== 'serial') return '';
  const s = p.serial || { chapters: [], urge: 0 };
  // 第①章即楼主正文（op-body 已显示），这里列出第②章起的后续更新
  const later = s.chapters.filter(c => c.idx >= 2);
  const chapters = later.map(c => `<div class="thw-frm-serial-ch">
    <div class="thw-frm-serial-ch-h">${iconHtml('fa-bookmark')} 第 ${c.idx} 更${c.title ? ' · ' + esc(c.title) : ''} <span class="thw-frm-serial-ch-t">${timeLabel(c.ts)}</span></div>
    <div class="thw-frm-serial-ch-b">${esc(c.content).replace(/\n/g, '<br>')}</div>
  </div>`).join('');
  const total = s.chapters.length || 1;
  return `<div class="thw-frm-serial">
    <div class="thw-frm-serial-h">${iconHtml('fa-book')} 连载 · 共 ${total} 更${s.completed ? ' · <em>已完结</em>' : ''}${s.urge ? ` · 催更 ${s.urge}` : ''}</div>
    ${chapters}
    <div class="thw-frm-serial-ops">
      ${s.completed ? '' : `<button class="thw-btn thw-btn-mini thw-btn-primary" data-frm-serial-next="${esc(p.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-pen-nib')} 更新一章</button>`}
      <button class="thw-btn thw-btn-mini" data-frm-serial-urge="${esc(p.id)}" type="button">${iconHtml('fa-hand-point-up')} 催更</button>
      <button class="thw-btn thw-btn-mini" data-frm-serial-done="${esc(p.id)}" type="button">${iconHtml(s.completed ? 'fa-rotate-left' : 'fa-flag-checkered')} ${s.completed ? '恢复连载' : '标记完结'}</button>
    </div>
  </div>`;
}
function gossipBar(p: ForumPost): string {
  if (p.postType !== 'expose') return '';
  const cur = p.gossip?.stage || 'seed';
  const steps = GOSSIP_STAGES.map(g => `<button class="thw-frm-gstep${g.key === cur ? ' on' : ''}" data-frm-gossip="${esc(p.id)}" data-frm-gossip-s="${g.key}" type="button" title="推进到「${g.label}」阶段">${iconHtml(g.icon)}<span>${g.label}</span></button>`).join('<span class="thw-frm-gsep"></span>');
  return `<div class="thw-frm-gossip">
    <div class="thw-frm-gossip-h">${iconHtml('fa-fire-flame-curved')} 瓜的进程<button class="thw-btn thw-btn-mini${p.gossip?.tracking ? ' on' : ''}" data-frm-gossip-track="${esc(p.id)}" type="button">${p.gossip?.tracking ? '追踪中' : '追这个瓜'}</button></div>
    <div class="thw-frm-gsteps">${steps}</div>
  </div>`;
}
// __FRM_VIEWS_INSPECTOR__
// ---- 右栏：全网实时热搜榜（未点开帖子时显示，原微博热搜融入世界论坛） ----
function hotListInspectorHtml(): string {
  const hots = getHotList();
  const rows = hots.length
    ? hots.map((h, i) => {
        const rankTier = i === 0 ? 'r1' : i === 1 ? 'r2' : i === 2 ? 'r3' : 'rn';
        const tagBadge = h.tag ? `<span class="thw-frm-tagp hot">${esc(h.tag)}</span>` : '';
        return `<button class="thw-card thw-card-hover thw-frm-hotrow" data-frm-hot-go="${escAttr(h.keyword)}" type="button">
          <span class="thw-frm-hotrank is-${rankTier}">${h.rank || i + 1}</span>
          <span class="thw-frm-hotbody">
            <span class="thw-frm-hottitle"><span>#${esc(h.keyword)}#</span>${tagBadge}</span>
            ${h.desc ? `<span class="thw-frm-hotdesc">${esc(h.desc)}</span>` : ''}
          </span>
          ${h.heat ? `<span class="thw-frm-hotheat">${esc(h.heat)}</span>` : ''}
        </button>`;
      }).join('')
    : `<div class="thw-empty" style="padding:20px 10px"><div class="thw-empty-t">热搜榜待刷新</div><div class="thw-empty-d">点击右上角「刷热搜」，或执行社区脉搏 / 世界演化回声，全网热点将实时汇入此榜。</div></div>`;
  return `<div class="thw-inspector thw-frm-hotinsp" style="width:300px;min-width:260px;max-width:340px">
    <div class="thw-inspector-head">
      <span class="thw-inspector-title">${iconHtml('fa-fire')} 全网实时热搜</span>
      <span class="thw-topbar-spacer"></span>
      <button class="thw-btn thw-btn-mini" data-frm-hot-refresh type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-rotate')} 刷热搜</button>
    </div>
    <div class="thw-frm-detail-scroll" style="padding:10px 12px">
      <div class="thw-set-hint" style="margin-bottom:8px">点击任意热搜词可筛选相关帖子，若无现成讨论可一键开话题热帖。</div>
      ${rows}
    </div>
  </div>`;
}
// ---- 右栏：神评 Battle PK 卡片（原最右神评对战融入） ----
function battleHtml(p: ForumPost): string {
  if (!p.battle) return '';
  const ra = p.replies.find(r => r.id === p.battle!.aId);
  const rb = p.replies.find(r => r.id === p.battle!.bId);
  if (!ra || !rb) return '';
  const total = Math.max(1, (p.battle.aVotes || 0) + (p.battle.bVotes || 0));
  const pctA = Math.round((p.battle.aVotes || 0) / total * 100);
  const pctB = 100 - pctA;
  const voted = p.battle.voted;
  return `<div class="thw-card" style="margin-top:10px;padding:10px 12px;border:1px solid rgba(217,61,107,.28);background:rgba(255,244,248,.75)">
    <div style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;margin-bottom:8px;color:#b4426d">${iconHtml('fa-bolt')} 神评 Battle · ${total} 人站队</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <button class="thw-btn${voted === 'a' ? ' thw-btn-primary' : ''}" data-frm-battle-vote="a" type="button" ${voted ? 'disabled' : ''} style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:8px;text-align:left;height:auto">
        <span style="font-size:11.5px;font-weight:700">${esc(ra.author)} ${voted ? `(${pctA}%)` : ''}</span>
        <span style="font-size:12px;line-height:1.4;white-space:normal">${esc(ra.content.slice(0, 80))}${ra.content.length > 80 ? '…' : ''}</span>
      </button>
      <button class="thw-btn${voted === 'b' ? ' thw-btn-primary' : ''}" data-frm-battle-vote="b" type="button" ${voted ? 'disabled' : ''} style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:8px;text-align:left;height:auto">
        <span style="font-size:11.5px;font-weight:700">${esc(rb.author)} ${voted ? `(${pctB}%)` : ''}</span>
        <span style="font-size:12px;line-height:1.4;white-space:normal">${esc(rb.content.slice(0, 80))}${rb.content.length > 80 ? '…' : ''}</span>
      </button>
    </div>
  </div>`;
}
// ---- 右栏：帖子详情 + 楼层 ----
function floorHtml(r: import('../../lib/world/forum-store').ForumReply, no: number, post?: ForumPost): string {
  const st = r.stance ? STANCE_META[r.stance] : null;
  const canPickBounty = !!(post && post.postType === 'bounty' && post.bounty && !post.bounty.solved);
  return `<div class="thw-frm-floor${r.reported ? ' reported' : ''}${r.isMod ? ' mod' : ''}${r.god ? ' god' : ''}" data-frm-floor="${esc(r.id)}"${r.god ? ' style="border-color:rgba(217,119,6,.45);background:rgba(255,251,235,.72)"' : ''}>
    <div class="thw-frm-floor-head">
      ${avatarChip(r.author, r.anon)}
      <span class="thw-frm-floor-author">${esc(r.author)}${r.god ? ` <em class="thw-frm-modtag" style="background:#f59e0b;color:#fff">${iconHtml('fa-crown')} 神评</em>` : ''}${r.anon ? ' <em class="thw-frm-anon">匿</em>' : ''}${r.isMod ? ' <em class="thw-frm-modtag">吧主</em>' : ''}${r.replyTo ? ` <em class="thw-frm-replyto">${iconHtml('fa-reply')} ${esc(r.replyTo)}</em>` : ''}${!r.isAi ? ' <span class="thw-frm-me">我</span>' : ''}</span>
      ${st ? `<span class="thw-frm-stance s-${st.cls}">${esc(st.label)}</span>` : ''}
      <span class="thw-frm-floor-no">${no}楼</span>
      <span class="thw-frm-floor-time">${timeLabel(r.ts)}</span>
    </div>
    <div class="thw-frm-floor-body">${esc(r.content).replace(/\n/g, '<br>')}</div>
    <div class="thw-frm-floor-ops">
      <button class="thw-frm-floor-op${r.userLiked ? ' on' : ''}" data-frm-reply-like="${esc(r.id)}" type="button">${iconHtml('fa-thumbs-up')} ${r.likes || 0}</button>
      <button class="thw-frm-floor-op${r.god ? ' on' : ''}" data-frm-reply-god="${esc(r.id)}" type="button" title="${r.god ? '取消神评置顶' : '封为神评并置顶'}">${iconHtml('fa-crown')} ${r.god ? '已神评' : '神评'}</button>
      ${canPickBounty ? `<button class="thw-frm-floor-op" data-frm-bounty-pick="${esc(r.id)}" type="button" title="直接采纳本楼层为悬赏答案">${iconHtml('fa-circle-check')} 采纳</button>` : ''}
      <button class="thw-frm-floor-op" data-frm-reply-quote="${escAttr(r.author)}" type="button" title="引用盖楼">${iconHtml('fa-reply')} 引</button>
      <button class="thw-frm-floor-op" data-frm-reply-report="${esc(r.id)}" type="button" title="举报（挂人/网暴治理）">${iconHtml('fa-flag')}</button>
      <button class="thw-frm-floor-op" data-frm-reply-del="${esc(r.id)}" type="button">${iconHtml('fa-trash')}</button>
    </div>
  </div>`;
}
function postDetailHtml(postId: string): string {
  const p = getPost(postId);
  if (!p) return `<div class="thw-inspector thw-frm-detail"><div class="thw-inspector-empty">${iconHtml('fa-file-lines')}<div>帖子不存在</div></div></div>`;
  const b = getBoard(p.boardId);
  // 神评置顶，其余保持原始楼层号顺序
  const indexed = p.replies.map((r, i) => ({ r, no: i + 2 }));
  const sorted = [...indexed.filter(x => x.r.god), ...indexed.filter(x => !x.r.god)];
  const floors = sorted.length
    ? sorted.map(({ r, no }) => floorHtml(r, no, p)).join('')
    : `<div class="thw-empty-d" style="padding:12px">还没有人盖楼。让 AI 来盖，或自己回一句。</div>`;
  return `<div class="thw-inspector thw-frm-detail">
    <div class="thw-inspector-head">
      <span class="thw-inspector-title">${esc(b?.name || '帖子')}</span>
      <span class="thw-topbar-spacer"></span>
      <button class="thw-iconbtn${p.essence ? ' on' : ''}" data-frm-post-essence="${esc(p.id)}" type="button" title="${p.essence ? '取消精华' : '加精'}">${iconHtml('fa-award')}</button>
      <button class="thw-iconbtn${p.pinned ? ' on' : ''}" data-frm-post-pin="${esc(p.id)}" type="button" title="${p.pinned ? '取消置顶' : '吧主置顶'}">${iconHtml('fa-thumbtack')}</button>
      <button class="thw-iconbtn${p.locked ? ' on' : ''}" data-frm-post-lock="${esc(p.id)}" type="button" title="${p.locked ? '解锁' : '锁帖'}">${iconHtml('fa-lock')}</button>
      <button class="thw-iconbtn" data-frm-post-del="${esc(p.id)}" type="button" title="删除帖子">${iconHtml('fa-trash')}</button>
    </div>
    <div class="thw-frm-detail-scroll">
      <div class="thw-frm-op">
        <div class="thw-frm-op-title">${p.topic ? `<button class="thw-tag" data-frm-topic-filter="${escAttr(p.topic)}" type="button" style="margin-right:6px;cursor:pointer">#${esc(p.topic)}#</button>` : ''}${esc(p.title)}</div>
        <div class="thw-frm-op-meta">${avatarChip(p.author, p.anon)}<span class="thw-frm-op-author">${esc(p.author)}${p.anon ? '（匿名）' : ''}</span> · 楼主 · ${timeLabel(p.ts)}</div>
        ${metadataHtml(p, b?.type)}
        <div class="thw-frm-op-body">${esc(p.content).replace(/\n/g, '<br>')}</div>
        ${pollHtml(p)}${bountyHtml(p)}${serialHtml(p)}${gossipBar(p)}${battleHtml(p)}
        <div class="thw-frm-op-ops">
          <button class="thw-frm-op-btn${p.userLiked ? ' on' : ''}" data-frm-post-like="${esc(p.id)}" type="button">${iconHtml('fa-thumbs-up')} ${p.likes}</button>
          <button class="thw-frm-op-btn${p.hot ? ' on' : ''}" data-frm-post-hot="${esc(p.id)}" type="button">${iconHtml('fa-fire')} ${p.hot ? '热帖' : '设热'}</button>
          ${p.replies.length >= 2 ? `<button class="thw-frm-op-btn" data-frm-battle-start="${esc(p.id)}" type="button" title="挑两条高热楼层发起神评 Battle PK">${iconHtml('fa-bolt')} 神评PK</button>` : ''}
          ${p.postType === 'chain' && !p.locked ? `<button class="thw-frm-op-btn" data-frm-reply="${esc(p.id)}" type="button">${iconHtml('fa-link')} 接下一句</button>` : ''}
          <button class="thw-frm-op-btn" data-frm-post-inject="${esc(p.id)}" type="button" title="带回主聊">${iconHtml('fa-syringe')} 带回主聊</button>
          ${p.postType === 'expose' || p.hot ? `<button class="thw-frm-op-btn" data-frm-post-consensus="${esc(p.id)}" type="button" ${_busy ? 'disabled' : ''} title="把民间共识凝练写入世界书">${iconHtml('fa-book-medical')} 共识入书</button>` : ''}
        </div>
      </div>
      <div class="thw-frm-floors-h">${iconHtml('fa-comments')} 盖楼 ${p.replies.length}</div>
      <div class="thw-frm-floors">${floors}</div>
    </div>
    <div class="thw-frm-genbar">
      <button class="thw-btn thw-frm-ai" data-frm-ai-reply="${esc(p.id)}" type="button" ${_busy || p.locked ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') + ' 盖楼中…' : iconHtml('fa-comments') + ' AI 盖楼'}</button>
      <button class="thw-btn-primary" data-frm-reply="${esc(p.id)}" type="button" ${p.locked ? 'disabled' : ''}>${iconHtml('fa-pen')} 回帖</button>
    </div>
  </div>`;
}
// __FRM_VIEWS_SHEET__
// ---- 子表单（页内视图，占中列，带返回条，无浮层）----
function sheetViewHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet.kind === 'newBoard') {
    title = '新建板块';
    const presetChips = FORUM_PRESETS.map(p => `<button class="thw-frm-preset" data-frm-preset="${esc(p.key)}" type="button" title="${escAttr(p.desc)}">${iconHtml(p.icon)} ${esc(p.name)}<small>${esc(boardTypeLabel(p.type))}</small></button>`).join('');
    const typeOpts = [['forum', '普通论坛'], ['match', '赛事战报'], ['news', '报纸周刊'], ['rank', '榜单评分'], ['qa', '问答知乎体']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    inner = `<div class="thw-frm-form">
      <div class="thw-set-hint">从仙宫风味预设一键建板，或自定义。预设已配好类型与专属调性；具体设定由论坛绑定的世界书供给。</div>
      <div class="thw-frm-preset-grid">${presetChips}</div>
      <div class="thw-frm-form-glabel">${iconHtml('fa-pen')} 自定义</div>
      <label class="thw-field"><div class="thw-flabel">板块名称</div><input type="text" class="thw-input thw-frm-nb-name" placeholder="如：八卦茶话室"></label>
      <label class="thw-field"><div class="thw-flabel">板块类型</div><select class="thw-select thw-frm-nb-type">${typeOpts}</select></label>
      <label class="thw-field"><div class="thw-flabel">板块简介（可空）</div><input type="text" class="thw-input thw-frm-nb-desc" placeholder="这个板块聊些什么"></label>
      <label class="thw-field"><div class="thw-flabel">吧主昵称（可空）</div><input type="text" class="thw-input thw-frm-nb-mod" placeholder="谁管这个板块"></label>
      <label class="thw-field"><div class="thw-flabel">版规（可空）</div><input type="text" class="thw-input thw-frm-nb-rules" placeholder="本板块的规矩"></label>
      <label class="thw-field"><div class="thw-flabel">板块专属提示词（可空）</div><textarea class="thw-input thw-frm-nb-prompt" rows="3" placeholder="本板块的特殊调性/题材规则，会附加到发帖与盖楼提示词里。"></textarea></label>
      <div class="thw-frm-form-actions"><button class="thw-btn-primary" data-frm-nb-create type="button">${iconHtml('fa-check')} 创建</button></div>
    </div>`;
  } else if (_sheet.kind === 'newPost') {
    title = '发帖'; inner = newPostInnerHtml(_sheet.boardId || '');
  } else if (_sheet.kind === 'reply') {
    title = '回帖'; inner = replyInnerHtml(_sheet.postId || '');
  }
  return `<div class="thw-content thw-frm-content thw-frm-sheetview">
    <div class="thw-topbar"><button class="thw-iconbtn" data-frm-sheet-close type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-topbar-title">${esc(title)}</span></div>
    <div class="thw-content-pad thw-view-in">${inner}</div>
  </div>`;
}
function newPostInnerHtml(boardId: string): string {
  const b = getBoard(boardId);
  const contacts = getContacts().filter(c => !c.isUser);
  const authorOpts = ['<option value="">我（玩家）</option>']
    .concat(contacts.map(c => `<option value="contact:${esc(c.id)}">${esc(c.name)}（AI 代发）</option>`)).join('');
  const typeChips = POST_TYPES.map(t => `<button class="thw-frm-typechip${_npType === t.key ? ' on' : ''}" data-frm-np-type="${t.key}" type="button" title="${escAttr(t.hint)}">${iconHtml(t.icon)} ${esc(t.label)}</button>`).join('');
  return `<div class="thw-frm-form">
    <div class="thw-set-hint">在「${esc(b?.name || '板块')}」发帖。选「我」自己写；选某角色=AI 以其身份生成一帖。勾「匿名发帖」则不暴露身份。</div>
    <div class="thw-frm-form-glabel">帖子类型</div>
    <div class="thw-frm-typerow">${typeChips}</div>
    <label class="thw-field"><div class="thw-flabel">发帖身份</div><select class="thw-select thw-frm-np-author">${authorOpts}</select></label>
    <label class="thw-switchrow thw-frm-np-anonrow"><span class="thw-switchrow-main"><b>匿名发帖</b><small>以匿名身份出现，不暴露实名</small></span><span class="thw-switch"><input type="checkbox" class="thw-frm-np-anon" ${_npAnon ? 'checked' : ''}><span class="thw-switch-track"></span></span></label>
    <label class="thw-field thw-frm-np-manual"><div class="thw-flabel">标题</div><input type="text" class="thw-input thw-frm-np-title" placeholder="帖子标题"></label>
    <label class="thw-field thw-frm-np-manual"><div class="thw-flabel">正文</div><textarea class="thw-input thw-frm-np-content" rows="4" placeholder="说点什么…"></textarea></label>
    <label class="thw-field thw-frm-np-manual thw-frm-np-poll" style="display:none"><div class="thw-flabel">投票选项（每行一个，2~4 个）</div><textarea class="thw-input thw-frm-np-polls" rows="3" placeholder="选项A&#10;选项B"></textarea></label>
    <label class="thw-field thw-frm-np-manual thw-frm-np-bounty" style="display:none"><div class="thw-flabel">悬赏内容</div><input type="text" class="thw-input thw-frm-np-reward" placeholder="如：求这位仙子的下落，酬 100 灵石"></label>
    <label class="thw-field thw-frm-np-manual thw-frm-np-bounty" style="display:none"><div class="thw-flabel">悬赏赏金（¥，可选，从世界总钱包实扣）</div><input type="number" min="0" step="10" class="thw-input thw-frm-np-bounty-cash" placeholder="留空或 0 为非现金悬赏"></label>
    <label class="thw-field thw-frm-np-ai" style="display:none"><div class="thw-flabel">发帖方向（给 AI 的提示，可空）</div><textarea class="thw-input thw-frm-np-topic" rows="2" placeholder="如：吐槽最近坊市灵石涨价 / 爆一个某仙主的瓜…"></textarea></label>
    <div class="thw-frm-form-actions"><button class="thw-btn-primary" data-frm-np-submit="${esc(boardId)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-paper-plane')} 发布</button></div>
  </div>`;
}
function replyInnerHtml(postId: string): string {
  const quoteAuthor = _sheet && _sheet.kind === 'reply' ? (_sheet as { quoteAuthor?: string }).quoteAuthor : '';
  const quoteBar = quoteAuthor ? `<div class="thw-set-hint" style="margin-bottom:6px">回复 @${esc(quoteAuthor)}</div>` : '';
  return `<div class="thw-frm-form">
    ${quoteBar}
    <label class="thw-switchrow"><span class="thw-switchrow-main"><b>匿名回帖</b><small>以匿名身份出现，不暴露实名</small></span><span class="thw-switch"><input type="checkbox" class="thw-frm-rp-anon"><span class="thw-switch-track"></span></span></label>
    <label class="thw-field"><div class="thw-flabel">内容</div><textarea class="thw-input thw-frm-rp-content" rows="3" placeholder="回点什么…"></textarea></label>
    <div class="thw-frm-form-actions"><button class="thw-btn-primary" data-frm-rp-submit="${esc(postId)}" type="button">${iconHtml('fa-paper-plane')} 回帖</button></div>
  </div>`;
}
// __FRM_VIEWS_SETTINGS__
// ==================== 设置（左分类导航 + 右详情，局部刷新）====================
const SET_CATS: ScaffoldCatDef[] = [
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  'auto',
  'prompts',
  'api',
  'eco',
  { id: 'appear', canon: 'appearance', icon: 'fa-palette' },
  { id: 'data', canon: 'data' },
];
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
function sliderRow(label: string, hint: string, cls: string, val: number): string {
  const v = normEco(val);
  return `<div class="thw-field"><div class="thw-flabel">${label} <b class="thw-frm-slider-val">${ecoValueText(v)}</b></div>
    <input type="range" min="0" max="100" step="5" class="thw-frm-slider ${cls}" value="${v}">
    ${hint ? `<div class="thw-set-hint">${hint}</div>` : ''}</div>`;
}
function settingsHtml(): string {
  return scaffoldViewHtml({
    attrPrefix: 'frm', title: '论坛设置', titleIcon: 'fa-gear',
    cats: normalizeScaffoldCats(SET_CATS), active: _setCat,
    detailHtml: settingsDetailHtml(), rootClass: 'thw-frm-settings',
  });
}
function settingsDetailHtml(): string {
  const s = getForumSettings();
  if (_setCat === 'context') {
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">生成上下文</span></div>
      ${switchRow('参考最近正文', '发帖/盖楼时读取最近几楼正文，更贴合当前剧情', 'thw-frm-cfg-floors', s.useFloors)}
      <div class="thw-field"><div class="thw-flabel">读取楼层数</div><input type="number" min="0" max="30" class="thw-input thw-frm-cfg-floorcount" value="${s.floorCount}"></div>
      ${switchRow('去中心化模式', '大部分帖子与主角无关，反映各方居民各自的日常', 'thw-frm-cfg-dec', s.decentralized)}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（作为设定锚点）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（作为设定唯一事实来源），可跨多本书混选。改设定改世界书即可，不必动提示词。' : '当前环境无世界书接口。'}</div>
      <div class="thw-frm-set-wbpick" data-frm-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>
      <div class="thw-set-hint">论坛独立于正文之外，但你可以把喜欢的帖子/热榜/瓜/黑话自由注入到世界书或输入框，让论坛与正文联动。默认全关，按需勾选去向。</div>
      ${injectPlanPanelHtml('forum')}</div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么、各自批量额度，省 token。</div>${apiPlanPanelHtml('forum')}</div>`;
  }
  if (_setCat === 'eco') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">论坛生态浓度</span></div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对发帖、刷版、盖楼、吃瓜推进与演化回声全部实时生效。</div>
      ${sliderRow('论坛活跃度', '低=零星几帖 · 高=全站沸腾刷屏裂变', 'thw-frm-eco-activity', s.ecoActivity ?? 55)}
      ${sliderRow('吃瓜/八卦浓度', '低=几乎不吃瓜 · 高=连环大瓜占满版面', 'thw-frm-eco-gossip', s.ecoGossip ?? 60)}
      ${sliderRow('对线/挂人烈度', '低=良性玩闹 · 高=站队互撕挂人与控评拉满', 'thw-frm-eco-toxic', s.ecoToxic ?? 25)}
      ${sliderRow('玩梗/造梗浓度', '低=正经发言 · 高=黑话与神评接龙刷屏', 'thw-frm-eco-meme', s.ecoMeme ?? 55)}
      ${sliderRow('色情度', '低=纯清水讨论 · 高=成人向露骨内容高频刷屏', 'thw-frm-eco-erotic', s.ecoErotic ?? 25)}
      ${sliderRow('肉欲度', '低=清淡克制 · 高=身材媚态与诱惑张力拉满', 'thw-frm-eco-carnal', s.ecoCarnal ?? 30)}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">内容偏好</span></div>
      ${switchRow('防剧透', '只反映已在正文公开发生的信息', 'thw-frm-eco-spoiler', s.antiSpoiler !== false)}
      ${switchRow('自动沉淀黑话', '盖楼时自动把流行梗沉淀进黑话百科', 'thw-frm-cfg-automeme', s.autoMeme !== false)}
      <div class="thw-field"><div class="thw-flabel">屏蔽词（逗号分隔）</div><input type="text" class="thw-input thw-frm-eco-block" value="${escAttr((s.blockWords || []).join('，'))}" placeholder="不想看到的词"></div>
    </div>`;
  }
  if (_setCat === 'prompts') {
    const frags = new Set(forumFragmentIds());
    const tpls = listPromptTemplates('forum').filter(t => !frags.has(t.id));
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-frm-pl-row" data-frm-pl-edit="${esc(t.id)}" type="button">
      <span class="thw-frm-pl-mid"><span class="thw-frm-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-frm-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-frm-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    const fragRows = forumFragmentIds().map(id => { const t = listPromptTemplates('forum').find(x => x.id === id); if (!t) return ''; return `<button class="thw-card thw-card-hover thw-frm-pl-row" data-frm-pl-edit="${esc(id)}" type="button"><span class="thw-frm-pl-mid"><span class="thw-frm-pl-ttl">${esc(t.name)}${isPromptOverridden(id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-frm-pl-desc">${esc(t.desc || '')}</span></span><span class="thw-frm-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`; }).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项主提示词 · 破限已置顶，点开就地编辑。改提示词不必改世界书，提示词已通用化读绑定世界书。</div>${rows}</div>
      <details class="thw-frm-fragsec"><summary>${iconHtml('fa-puzzle-piece')} 小片段提示词（生态包装语 / 帖子类型规则，共 ${forumFragmentIds().length} 项）</summary>${fragRows}</details>`;
  }
  if (_setCat === 'auto') {
    const curFloor = getTavernFloorCount();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">楼层自动触发</span></div>
      <div class="thw-field"><div class="thw-flabel">每隔 N 楼自动发帖（0=关）</div><input type="number" min="0" max="200" class="thw-input thw-frm-cfg-auto" value="${s.autoInterval}"></div>
      <div class="thw-set-hint">正文每推进 N 楼，自动让某角色/马甲发一批新帖。当前正文约 ${curFloor} 层，上次记录 ${s.lastFloor} 层。</div>
    </div>`;
  }
  if (_setCat === 'appear') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">外观</span></div>
      <div class="thw-field"><div class="thw-flabel">主题皮肤</div><select class="thw-select thw-frm-cfg-theme">${FORUM_THEMES.map(t => `<option value="${t.key}" ${s.theme === t.key ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
      <div class="thw-field"><div class="thw-flabel">字体</div><select class="thw-select thw-frm-cfg-font">${FORUM_FONTS.map(f => `<option value="${f.key}" ${s.font === f.key ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></div>
    </div>`;
  }
  // data
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">记忆</span></div>
    <div class="thw-set-hint">论坛热帖/民间共识可同步进世界书；这里管理本 APP 的记忆沉淀。</div>
    ${appMemPanelHtml('forum')}
    <button class="thw-btn thw-btn-mini" data-frm-set-memory type="button">${iconHtml('fa-brain')} 打开论坛记忆中心</button></div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">数据管理</span></div>
    <button class="thw-btn thw-btn-danger thw-btn-mini" data-frm-clear type="button">${iconHtml('fa-trash')} 清空板块与帖子（保留设置/黑话）</button></div>`;
}
// 提示词编辑页（页内视图）
function promptEditViewHtml(id: string): string {
  return `<div class="thw-content thw-frm-content thw-frm-sheetview">
    <div class="thw-topbar"><button class="thw-iconbtn" data-frm-pl-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-topbar-title">编辑提示词</span></div>
    <div class="thw-content-pad thw-view-in">${promptEditPanelHtml('forum', id)}</div>
  </div>`;
}
// __FRM_RENDER__
// ==================== 渲染（三栏） ====================
function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('forum', { view: _view, sheet: _sheet });
  let content = '';
  let inspector = '';
  if (_promptEditId) {
    content = promptEditViewHtml(_promptEditId);
  } else if (_sheet) {
    content = sheetViewHtml();
  } else if (_view.name === 'nav') {
    content = navContentHtml(_view.nav);
    if (_view.nav !== 'settings') inspector = hotListInspectorHtml();
  } else if (_view.name === 'board') {
    content = boardFeedHtml(_view.boardId);
    inspector = hotListInspectorHtml();
  } else if (_view.name === 'post') {
    const p = getPost(_view.postId);
    content = p ? boardFeedHtml(p.boardId) : navContentHtml('boards');
    inspector = postDetailHtml(_view.postId);
  }
  const st = getForumSettings();
  const themeCls = `thw-frm-theme-${st.theme || 'fairy'} thw-frm-font-${st.font || 'system'}`;
  // 帖子详情打开时给根节点加标记，让详情列变主阅读区（更宽）、帖子流列收窄为副列。
  const detailCls = _view.name === 'post' ? ' thw-frm-hasdetail' : '';
  root.innerHTML = `<div class="thw-app thw-frm-app2 ${themeCls}${detailCls}">
    <div class="thw-body">${sidebarHtml()}${content}${inspector}</div>
  </div>`;
  // 绑定命令式子组件
  if (_promptEditId) {
    const scope = root.querySelector('.thw-frm-sheetview') as HTMLElement | null;
    if (scope) bindPromptWbHost(scope);
  }
  if (!_sheet && !_promptEditId && _view.name === 'nav' && _view.nav === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-frm-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getForumSettings().worldbookEntryKeys || [], (keys) => updateForumSettings({ worldbookEntryKeys: keys }));
  }
  // 帖子详情楼层滚到底（看最新盖的楼）
  if (_view.name === 'post') {
    const sc = root.querySelector('.thw-frm-detail-scroll') as HTMLElement | null;
    if (sc && _busy) sc.scrollTop = sc.scrollHeight;
  }
}
function goNav(nav: NavName): void { _view = { name: 'nav', nav }; _sheet = null; _promptEditId = null; if (nav === 'settings') _setCat = 'context'; render(); }
function goBoard(boardId: string): void { _view = { name: 'board', boardId }; _sheet = null; _promptEditId = null; render(); }
function goPost(postId: string): void { _view = { name: 'post', postId }; _sheet = null; _promptEditId = null; render(); }
function openSheet(kind: SheetKind, extra?: { boardId?: string; postId?: string }): void { _sheet = { kind, ...extra }; _promptEditId = null; render(); }
function closeSheet(): void { _sheet = null; render(); }
// __FRM_GEN__
// ==================== AI 生成 ====================
// 沉淀黑话：从盖楼文本里粗提取候选热词
function autoHarvestMemes(texts: string[]): void {
  if (!getForumSettings().autoMeme) return;
  const joined = texts.join(' ');
  const bracket = joined.match(/[「『]([^」』]{2,8})[」』]/g) || [];
  bracket.slice(0, 3).forEach(w => addMeme(w.replace(/[「『」』]/g, ''), '论坛盖楼里冒出来的说法'));
}
// 连载帖·更新一章：使用注册模板 forum.serial 承接前文与催更压力
async function aiSerialNext(postId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'post')) { toast('warning', '「发帖」生成已在 API 设置中关闭'); return; }
  const p = getPost(postId); if (!p || p.postType !== 'serial') return;
  const b = getBoard(p.boardId);
  const s = p.serial || { chapters: [], urge: 0 };
  const prevCh = s.chapters[s.chapters.length - 1];
  const nextIdx = s.chapters.length + 1;
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const system = anchor + getPromptText('forum.serial')
      .replace(/\{\{title\}\}/g, p.title)
      .replace(/\{\{author\}\}/g, p.anon ? '匿名马甲' : p.author)
      .replace(/\{\{board\}\}/g, b?.name || '世界论坛')
      .replace(/\{\{prev\}\}/g, `前 ${s.chapters.length} 更讲到：${(prevCh?.content || p.content).slice(0, 480)}`)
      .replace(/\{\{nextIdx\}\}/g, String(nextIdx))
      .replace(/\{\{urgeHint\}\}/g, s.urge > 0 ? `已有 ${s.urge} 条催更，读者期待推进与新钩子。` : '正常连载推进。')
      .replace(/\{\{ecoBlock\}\}/g, ecoBlock())
      .replace(/\{\{worldBlock\}\}/g, worldInfoBlock());
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: `更新第 ${nextIdx} 更。`, shouldStream: false, promptId: 'forum.serial', actionId: 'forum.continue' });
    const obj = parseLooseJson(out) || {};
    const content = (obj?.content || '').toString().trim();
    if (!content) { toast('error', '这一更没生成出来，再试一次'); return; }
    const idx = addSerialChapter(postId, { title: (obj?.chapterTitle || '').toString().trim() || undefined, content });
    toast('success', `已更新第 ${idx} 更`);
    render();
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiSerialNext failed', e); toast('error', '更新生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
// 全网实时热搜榜刷新（原微博热搜能力并入世界论坛）
async function aiHotList(): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'populate')) { toast('warning', '「一键铺帖/刷新」已在 API 设置中关闭'); return; }
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const system = anchor + getPromptText('forum.hot')
      .replace(/\{\{cast\}\}/g, castBlock())
      .replace(/\{\{ecoBlock\}\}/g, ecoBlock())
      .replace(/\{\{worldBlock\}\}/g, worldInfoBlock());
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: '请生成当前全网实时热搜榜。', shouldStream: false, promptId: 'forum.hot' });
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      setHotList(arr.slice(0, 10).map((h: any, i: number) => ({
        rank: i + 1,
        keyword: String(h?.keyword || '').trim().replace(/^#|#$/g, ''),
        tag: h?.tag ? String(h.tag).trim() : undefined,
        desc: h?.desc ? String(h.desc).trim() : undefined,
        heat: h?.heat ? String(h.heat).trim() : undefined,
      })));
      toast('success', `已刷新 ${Math.min(10, arr.length)} 条全网实时热搜`);
    } else {
      toast('warning', '未解析到热搜词条，请重试');
    }
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiHotList failed', e); toast('error', '热搜刷新失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
async function aiPost(boardId: string, authorRef: string, topic: string, postType: PostType, anon: boolean): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('forum', 'post')) { toast('warning', '「发帖」生成已在 API 设置中关闭'); return false; }
  const b = getBoard(boardId);
  if (!b) return false;
  const c = authorRef.startsWith('contact:') ? getContacts().find(x => 'contact:' + x.id === authorRef) : null;
  const authorName = c ? c.name : '匿名';
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const system = anchor + getPromptText('forum.post')
      .replace(/\{\{author\}\}/g, authorName)
      .replace('{{persona}}', c?.persona || '（匿名马甲，按板块氛围与话题合理发挥，不暴露真实身份。）')
      .replace('{{board}}', `${b.name}${b.desc ? '（' + b.desc + '）' : ''}`)
      .replace('{{boardRule}}', await boardRuleWithWb(b))
      .replace('{{typeRule}}', typeRule(postType))
      .replace('{{ecoBlock}}', ecoBlock())
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{topic}}', topic.trim() || '（自由发挥，发一个符合你身份与当下处境的帖子。）');
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: '请发这个帖子。', shouldStream: false, promptId: 'forum.post' });
    const obj = parseLooseJson(out) || {};
    const title = (obj?.title || '').toString().trim() || '（无标题）';
    const content = (obj?.content || '').toString().trim();
    // 结构化结果解析失败或缺少正文时必须失败隔离，不能把空帖子写入论坛并显示成功。
    if (!content) { toast('error', '帖子正文未生成，请重试'); return false; }
    const extra: Partial<ForumPost> = { postType, anon: anon || !c };
    if (postType === 'vote' && Array.isArray(obj?.poll)) extra.poll = { options: obj.poll.slice(0, 4).map((t: any) => ({ text: String(t), votes: 0 })) };
    if (postType === 'bounty') extra.bounty = { reward: String(obj?.bounty || topic || '悬赏征集情报') };
    if (postType === 'expose') extra.gossip = { stage: 'seed', tracking: true };
    // 连载帖：首楼正文即第①章，进 serial.chapters，供追更/催更闭环
    if (postType === 'serial') extra.serial = { chapters: [{ idx: 1, title: (obj?.chapterTitle || '第一章').toString().trim() || '第一章', content, ts: Date.now() }], urge: 0 };
    const post = createPost({ boardId, title, author: authorName, authorRef: c ? 'contact:' + c.id : undefined, content, isAi: true, ...extra });
    goPost(post.id);
    toast('success', '发帖成功');
    return true;
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return false; console.error('[forum] aiPost failed', e); toast('error', '发帖生成失败，请检查 API 设置'); return false;
  } finally { _busy = false; render(); }
}
async function aiSpecialPost(boardId: string, topic: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'post')) { toast('warning', '「发帖」生成已在 API 设置中关闭'); return; }
  const b = getBoard(boardId);
  if (!b) return;
  const promptMap: Record<string, { pid: string; user: string; author: string; okMsg: string }> = {
    news: { pid: 'forum.news', user: '请出这一期刊物。', author: '编辑部', okMsg: '新一期周刊已出炉' },
    match: { pid: 'forum.match', user: '请写这篇战报。', author: '赛事播报', okMsg: '新战报已生成' },
    rank: { pid: 'forum.rank', user: '请出这期榜单/测评。', author: '榜单小组', okMsg: '新榜单已生成' },
    qa: { pid: 'forum.qa', user: '请提出这个问题并附几个高赞回答。', author: '提问者', okMsg: '新问答已生成' },
  };
  const spec = promptMap[b.type || ''] || promptMap.match;
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const system = anchor + getPromptText(spec.pid)
      .replace('{{board}}', `${b.name}${b.desc ? '（' + b.desc + '）' : ''}`)
      .replace('{{boardRule}}', await boardRuleWithWb(b))
      .replace('{{ecoBlock}}', ecoBlock())
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{topic}}', topic.trim() || '（自由发挥）');
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: spec.user, shouldStream: false, promptId: spec.pid });
    const obj = parseLooseJson(out) || {};
    const title = (obj?.title || '').toString().trim() || b.name;
    const content = (obj?.content || '').toString().trim();
    // 特殊板块同样要求正文非空；避免模型 JSON 解析失败时落下一条“成功但空白”的帖子。
    if (!content) { toast('error', '帖子正文未生成，请重试'); return; }
    const post = createPost({ boardId, title, author: spec.author, content, isAi: true, metadata: obj?.metadata });
    goPost(post.id);
    toast('success', spec.okMsg);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiSpecialPost failed', e); toast('error', '生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
// 养号刷全站——1 次聚合 API 同时给多个论坛板块铺帖并附带初始楼层回帖，取代旧版逐板串行 N 次调用。
async function aiPopulateAll(): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'populate')) { toast('warning', '「一键铺帖/刷新」已在 API 设置中关闭'); return; }
  let boards = getBoards().filter(b => (b.type || 'forum') === 'forum').slice(0, 4);
  if (!boards.length) {
    const defPreset = FORUM_PRESETS.find(p => (p.type || 'forum') === 'forum') || FORUM_PRESETS[0];
    if (defPreset) {
      const seeded = createBoard({ name: defPreset.name, desc: defPreset.desc, icon: defPreset.icon, type: 'forum', prompt: defPreset.prompt });
      boards = [seeded];
      toast('info', `已自动创建默认板块「${seeded.name}」`);
    } else {
      toast('warning', '先建一个论坛型板块再养号');
      return;
    }
  }
  const ok = await thConfirm({ title: '养号刷全站（1 次聚合）', message: `将用 1 次 API 调用同时为 ${boards.length} 个论坛板块各刷 2-3 条新帖（并附少量初始热评），省额度且整站联动。确认继续？`, confirmText: '一键开刷' });
  if (!ok) return;
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const boardList = boards.map(b => `- ${b.name}${b.desc ? `（${b.desc}）` : ''}：${boardRule(b).slice(0, 120)}`).join('\n');
    const system = anchor
      + '请一次性为以下多个论坛板块各生成 2-3 个风格贴合该板块的新主题帖（每帖可附 1-2 条自然楼层 replies），以 data 字段返回 JSON：'
      + '{"boards":[{"boardName":"板块原名","posts":[{"title":"","author":"","content":"","type":"normal","likes":42,"hot":false,"replies":[{"author":"","content":""}]}]}]}。\n\n'
      + `【目标板块】\n${boardList}\n\n【具名角色池】\n${castBlock()}\n\n${ecoBlock()}\n\n${worldInfoBlock()}`;
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: '请一次性刷新这些论坛板块。', shouldStream: false, actionId: 'forum.batch', appId: 'forum' });
    const obj = parseLooseJson(out);
    const groups = Array.isArray(obj?.boards) ? obj.boards : [];
    let made = 0;
    const now = Date.now();
    for (const grp of groups) {
      const b = boards.find(x => x.name === String(grp?.boardName || '').trim()) || boards[0];
      const posts = Array.isArray(grp?.posts) ? grp.posts : [];
      posts.slice(0, 4).forEach((r: any, i: number) => {
        const title = String(r?.title || '').trim();
        const content = String(r?.content || '').trim();
        if (!title || !content) return;
        const created = createPost({
          boardId: b.id, title, content, author: String(r?.author || '路人').trim(),
          isAi: true, likes: Math.max(0, Number(r?.likes) || Math.floor(Math.random() * 180)),
          hot: !!r?.hot, essence: !!r?.essence, ts: now - i * 60000,
        });
        if (Array.isArray(r?.replies)) {
          r.replies.slice(0, 3).forEach((rp: any) => {
            const rc = String(rp?.content || '').trim();
            if (rc) addReply(created.id, { author: String(rp?.author || '吃瓜路人').trim(), content: rc, replyTo: rp?.replyTo ? String(rp.replyTo) : undefined, isAi: true });
          });
        }
        made++;
      });
    }
    goNav('boards');
    toast(made ? 'success' : 'warning', made ? `1 次调用已为全站刷出 ${made} 帖` : '未解析到有效新帖，请重试');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiPopulateAll failed', e); toast('error', '全站聚合刷新失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
// 一键铺帖/刷新版面——像刷新贴吧首页那样一次铺满一版帖（覆盖/增量），营造论坛生态。
async function aiPopulate(boardId: string, mode: 'incremental' | 'overwrite'): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'populate')) { toast('warning', '「一键铺帖/刷新」已在 API 设置中关闭'); return; }
  const b = getBoard(boardId);
  if (!b) return;
  const n = planCount('forum', 'populateCount');
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const existingTitles = getPosts(boardId).slice(0, 12).map(p => p.title).filter(Boolean);
    const dedupHint = existingTitles.length ? `\n\n【本版已有帖子标题（严禁重复或改写以下选题）】\n${existingTitles.map(t => `· ${t}`).join('\n')}` : '';
    const system = anchor + getPromptText('forum.populate')
      .replace('{{board}}', `${b.name}${b.desc ? '（' + b.desc + '）' : ''}`)
      .replace('{{boardRule}}', await boardRuleWithWb(b))
      .replace('{{cast}}', castBlock())
      .replace('{{ecoBlock}}', ecoBlock())
      .replace('{{worldBlock}}', worldInfoBlock() + dedupHint)
      .replace(/\{\{count\}\}/g, String(n));
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: '请刷新出一整版新帖。', shouldStream: false, promptId: 'forum.populate' });
    const arr = parseLooseJson(out);
    let made = 0;
    if (Array.isArray(arr)) {
      const candidates = arr.slice(0, n + 2);
      const hasUsable = candidates.some((r: any) => (r?.title || '').toString().trim() && (r?.content || '').toString().trim());
      if (mode === 'overwrite' && hasUsable) {
        const removed = clearBoardAiPosts(boardId);
        if (removed) toast('info', `已清掉 ${removed} 个路人旧帖，重新铺版`);
      }
      const now = Date.now();
      candidates.forEach((r: any, i: number) => {
        const title = (r?.title || '').toString().trim();
        const content = (r?.content || '').toString().trim();
        if (!title || !content) return;
        const type = (['normal', 'vote', 'bounty', 'expose', 'serial', 'chain'].includes(r?.type) ? r.type : 'normal') as PostType;
        const extra: Partial<ForumPost> = { postType: type, anon: !!r?.anon };
        if (type === 'vote' && Array.isArray(r?.poll)) extra.poll = { options: r.poll.slice(0, 4).map((t: any) => ({ text: String(t), votes: Math.floor(Math.random() * 40) })) };
        if (type === 'bounty') extra.bounty = { reward: String(r?.bounty || title) };
        if (type === 'expose') extra.gossip = { stage: 'seed' };
        if (type === 'serial') extra.serial = { chapters: [{ idx: 1, title: '第一章', content, ts: now - i * 60000 }], urge: 0 };
        const created = createPost({
          boardId, title, content, author: (r?.author || '路人').toString().trim(),
          isAi: true, likes: Math.max(0, Number(r?.likes) || Math.floor(Math.random() * 200)),
          hot: !!r?.hot, essence: !!r?.essence, ts: now - i * 60000, ...extra,
        });
        if (Array.isArray(r?.replies)) {
          r.replies.slice(0, 3).forEach((rp: any) => {
            const rc = String(rp?.content || '').trim();
            if (rc) addReply(created.id, { author: String(rp?.author || '路人').trim(), content: rc, replyTo: rp?.replyTo ? String(rp.replyTo) : undefined, isAi: true });
          });
        }
        made++;
      });
    }
    // 造梗沉淀顺手跑一遍标题
    autoHarvestMemes((Array.isArray(arr) ? arr : []).map((r: any) => String(r?.title || '')));
    toast('success', made ? `${mode === 'overwrite' ? '覆盖刷出' : '刷出'} ${made} 个帖子` : '没刷出帖子，换个板块或调高活跃度');
    goBoard(boardId);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiPopulate failed', e); toast('error', '刷新失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
async function aiReplies(postId: string, count = 0): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'replies')) { toast('warning', '「盖楼对线」生成已在 API 设置中关闭'); return; }
  const p = getPost(postId);
  if (!p) return;
  if (p.locked) { toast('warning', '该帖已被吧主锁帖'); return; }
  const b = getBoard(p.boardId);
  const n = count > 0 ? count : planCount('forum', 'replyCount');
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const existingReplies = (p.replies || []).slice(-12).map((r, idx) => `${idx + 2}楼 ${r.author}${r.replyTo ? ` 回复 ${r.replyTo}` : ''}：${r.content}`).join('\n');
    const gossipHint = p.gossip
      ? `\n【当前吃瓜阶段：${p.gossip.stage}（seed=起苗爆料 / ferment=发酵扩散 / peak=高潮对质 / twist=反转打脸 / settle=尘埃落定），请紧扣该阶段推进新楼层与新爆料】`
      : '';
    const postWithReplies = (existingReplies
      ? `${p.title}\n${p.content}\n\n【已有楼层（新楼请顺着接话、勿重复）】\n${existingReplies}`
      : `${p.title}\n${p.content}`) + gossipHint;
    const system = anchor + getPromptText('forum.replies')
      .replace('{{post}}', postWithReplies)
      .replace('{{board}}', `${b?.name || ''}${b?.desc ? '（' + b.desc + '）' : ''}`)
      .replace('{{boardRule}}', await boardRuleWithWb(b))
      .replace('{{cast}}', castBlock())
      .replace('{{ecoBlock}}', ecoBlock())
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace(/\{\{count\}\}/g, String(n));
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: '请盖楼。', shouldStream: false, promptId: 'forum.replies' });
    const arr = parseLooseJson(out);
    const harvested: string[] = [];
    if (Array.isArray(arr)) {
      arr.slice(0, n + 2).forEach((r: any) => {
        const author = (r?.author || '路人').toString().trim();
        const content = (r?.content || '').toString().trim();
        const replyTo = r?.replyTo ? String(r.replyTo).trim() : undefined;
        const stance = (['support', 'oppose', 'tease', 'info', 'neutral'].includes(r?.stance) ? r.stance : undefined) as ReplyStance | undefined;
        if (content) { addReply(postId, { author, content, replyTo, stance, isAi: true }); harvested.push(content); }
      });
    }
    autoHarvestMemes(harvested);
    if (isFeatureOn('forum', 'syncWb')) {
      const fresh = getPost(postId);
      if (fresh) {
        const top = fresh.replies.slice(0, 4).map(r => `${r.author}：${r.content}`).join('\n');
        void runMemorySync({
          appId: 'forum', appName: '世界论坛', memType: '论坛帖', memKey: 'forum:post:' + postId,
          title: fresh.title, content: `【世界论坛】「${fresh.title}」 by ${fresh.author}\n${fresh.content}${top ? '\n' + top : ''}`,
        });
      }
    }
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiReplies failed', e); toast('error', '盖楼生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
// 演化→论坛民间回声：把一段「世界大事」变成一批热议帖
async function aiEcho(boardId: string, event: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'echo')) { toast('warning', '「演化回声」已在 API 设置中关闭'); return; }
  const b = getBoard(boardId);
  if (!b || !event.trim()) return;
  const n = planCount('forum', 'echoCount');
  _busy = true; render();
  try {
    const anchor = await worldbookAnchor();
    const system = anchor + getPromptText('forum.echo')
      .replace('{{event}}', event.trim())
      .replace('{{board}}', `${b.name}${b.desc ? '（' + b.desc + '）' : ''}`)
      .replace('{{ecoBlock}}', ecoBlock())
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace(/\{\{count\}\}/g, String(n));
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: '请生成民间热议帖。', shouldStream: false, promptId: 'forum.echo' });
    const arr = parseLooseJson(out);
    let made = 0;
    const topicLabel = event.trim().slice(0, 18);
    if (Array.isArray(arr)) arr.slice(0, n + 1).forEach((r: any) => {
      const title = (r?.title || '').toString().trim();
      const content = (r?.content || '').toString().trim();
      if (title && content) { createPost({ boardId, title, author: '匿名', anon: true, content, topic: topicLabel, isAi: true, hot: !!r?.hot }); made++; }
    });
    if (made > 0) pushHotItem({ keyword: topicLabel, tag: '沸', desc: event.trim().slice(0, 48) });
    toast('success', made ? `民间炸出 ${made} 个热议帖并登上实时热搜` : '没炸出帖子，换个事件试试');
    goBoard(boardId);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiEcho failed', e); toast('error', '生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
async function aiConsensus(postId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('forum', 'consensus')) { toast('warning', '「凝练民间共识」已在 API 设置中关闭'); return; }
  const p = getPost(postId);
  if (!p) return;
  _busy = true; render();
  try {
    const top = p.replies.slice(0, 8).map(r => `${r.author}：${r.content}`).join('\n');
    const system = getPromptText('forum.consensus')
      .replace('{{post}}', `「${p.title}」 by ${p.author}\n${p.content}${top ? '\n【热门楼层】\n' + top : ''}`)
      .replace('{{worldBlock}}', worldInfoBlock());
    const out = await chatGenerate({ system, jailbreak: forumJailbreak(), user: '请凝练民间共识。', shouldStream: false, promptId: 'forum.consensus' });
    const text = (out || '').trim();
    if (text) {
      const syncOn = isFeatureOn('forum', 'syncWb');
      if (syncOn) await runMemorySync({ appId: 'forum', appName: '世界论坛', memType: '民间共识', memKey: 'forum:consensus:' + postId, title: `民间共识·${p.title}`, content: `【论坛民间共识】关于「${p.title}」：\n${text}` });
      addToStash('forum', `民间共识·${p.title}`, text);
      toast('success', syncOn ? `已凝练民间共识并${backfeedToastText()}，已按同步设置处理` : `已凝练民间共识并${backfeedToastText()}；世界书同步已关闭`);
    }
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[forum] aiConsensus failed', e); toast('error', '生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger('forum')) return;   // 全局急停
  const s = getForumSettings();
  if (!s.autoInterval || s.autoInterval <= 0) return;
  const cur = getTavernFloorCount();
  if (cur - s.lastFloor < s.autoInterval) return;
  const boards = getBoards().filter(b => (b.type || 'forum') === 'forum');
  const cs = getContacts().filter(c => !c.isUser);
  if (!boards.length || !cs.length) return;
  const times = Math.max(1, planCount('forum', 'postCount'));
  void (async () => {
    let completed = false;
    for (let k = 0; k < times; k++) {
      const bd = boards[Math.floor(Math.random() * boards.length)];
      const ca = cs[Math.floor(Math.random() * cs.length)];
      if (bd && ca) completed = (await aiPost(bd.id, 'contact:' + ca.id, '', 'normal', false)) || completed;
    }
    if (completed) updateForumSettings({ lastFloor: cur });
  })();
}
// __FRM_BIND__
function toast(kind: 'success' | 'error' | 'info' | 'warning', msg: string): void {
  thToast(msg, kind === 'warning' ? 'warn' : kind);
}
function confirmDel(msg: string): Promise<boolean> {
  return thConfirm({ title: '确认删除', message: msg, confirmText: '删除', danger: true });
}
// ==================== 事件委托 ====================
function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._frmBound) return;
  (root as any)._frmBound = true;
  root.addEventListener('click', (ev) => { void onClick(ev); });
  root.addEventListener('change', (ev) => { onChange(ev); });
  root.addEventListener('input', (ev) => { onInput(ev); });
  root.addEventListener('compositionend', (ev) => { onInput(ev); });
  root.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key !== 'Enter') return;
    const t = ev.target as HTMLElement;
    if (t.classList?.contains('thw-frm-rp-content') && !ev.shiftKey) {
      ev.preventDefault();
      (root.querySelector('[data-frm-rp-submit]') as HTMLElement | null)?.click();
    } else if (t.classList?.contains('thw-frm-search-in')) {
      ev.preventDefault();
      render();
    }
  });
}
async function onClick(ev: Event): Promise<void> {
  const t = ev.target as HTMLElement;
  if (!t) return;
  // 提示词编辑页
  if (_promptEditId) {
    if (t.closest('[data-frm-pl-back]')) { _promptEditId = null; render(); return; }
    const r = bindPromptPanelClick({ target: t } as unknown as Event);
    if (r) { if (r.action === 'back' || r.action === 'saved') { _promptEditId = null; render(); } else if (r.action === 'reset') render(); return; }
    return;
  }
  // 子表单页
  if (_sheet) { if (await onSheetClick(t)) return; }
  // 设置面板委托（注入/API/记忆）
  if (_view.name === 'nav' && _view.nav === 'settings') {
    if (scaffoldHandleNav(t, {
      attrPrefix: 'frm', root: rootEl(),
      getActive: () => _setCat, setActive: (id) => { _setCat = id; },
      renderDetail: () => settingsDetailHtml(),
      rebind: (detail) => { if (_setCat === 'context' && isWorldbookAvailable()) { const host = detail.querySelector('[data-frm-wbpick-host]') as HTMLElement | null; if (host) bindWbPicker(host, () => getForumSettings().worldbookEntryKeys || [], (keys) => updateForumSettings({ worldbookEntryKeys: keys })); } },
    })) return;
    const plEdit = t.closest('[data-frm-pl-edit]') as HTMLElement | null;
    if (plEdit) { _promptEditId = plEdit.getAttribute('data-frm-pl-edit') || ''; render(); return; }
    if (t.closest('[data-inj-app]') && bindInjectPlanPanel({ target: t } as unknown as Event)) return;
    if (t.closest('[data-apiplan-app]') && bindApiPlanPanel({ target: t } as unknown as Event)) return;
    if (t.closest('[data-amem-app]') && bindAppMemPanel({ target: t } as unknown as Event)) return;
    if (t.closest('[data-wbsync-app]') && bindWbSyncPanel({ target: t } as unknown as Event)) return;
    if (t.closest('[data-frm-set-memory]')) { try { openSessionMemory('forum'); } catch (e) { void e; } return; }
    if (t.closest('[data-frm-clear]')) { confirmDel('清空论坛全部板块与帖子？设置/黑话保留，不可恢复。').then(ok => { if (ok) { clearAll(); goNav('boards'); toast('success', '已清空'); } }); return; }
  }
  if (await onNavClick(t)) return;
  await onPostClick(t);
}
// __FRM_BIND2__
// 左栏导航 + 板块 + 导航页内的动作
async function onNavClick(t: HTMLElement): Promise<boolean> {
  const nav = t.closest('[data-frm-nav]') as HTMLElement | null;
  if (nav) { goNav((nav.getAttribute('data-frm-nav') || 'boards') as NavName); return true; }
  const board = t.closest('[data-frm-board]') as HTMLElement | null;
  if (board && !t.closest('[data-frm-board-del]')) { goBoard(board.getAttribute('data-frm-board') || ''); return true; }
  const boardDel = t.closest('[data-frm-board-del]') as HTMLElement | null;
  if (boardDel) {
    const id = boardDel.getAttribute('data-frm-board-del') || ''; const b = getBoard(id);
    if (b) confirmDel(`删除板块「${b.name}」及其下所有帖子？`).then(ok => { if (ok) { deleteBoard(id); goNav('boards'); } });
    return true;
  }
  if (t.closest('[data-frm-new-board]')) { openSheet('newBoard'); return true; }
  const newPost = t.closest('[data-frm-new-post]') as HTMLElement | null;
  if (newPost) { _npType = 'normal'; _npAnon = false; openSheet('newPost', { boardId: newPost.getAttribute('data-frm-new-post') || '' }); return true; }
  const special = t.closest('[data-frm-special]') as HTMLElement | null;
  if (special) { void aiSpecialPost(special.getAttribute('data-frm-special') || '', ''); return true; }
  // 刷新版面（增量/覆盖）+ 养号刷全站
  const refresh = t.closest('[data-frm-refresh]') as HTMLElement | null;
  if (refresh) { void aiPopulate(refresh.getAttribute('data-frm-refresh') || '', 'incremental'); return true; }
  const refreshOw = t.closest('[data-frm-refresh-ow]') as HTMLElement | null;
  if (refreshOw) { void aiPopulate(refreshOw.getAttribute('data-frm-refresh-ow') || '', 'overwrite'); return true; }
  if (t.closest('[data-frm-refresh-all]')) { void aiPopulateAll(); return true; }
  const bEdit = t.closest('[data-frm-board-edit]') as HTMLElement | null;
  if (bEdit) { await editBoard(bEdit.getAttribute('data-frm-board-edit') || ''); return true; }
  // 黑话百科 & 实时热搜 & 筛选条
  const clearF = t.closest('[data-frm-filter-clear]') as HTMLElement | null;
  if (clearF) {
    const kind = clearF.getAttribute('data-frm-filter-clear');
    if (kind === 'topic') _topicFilter = '';
    else if (kind === 'meme') _memeFilter = '';
    else if (kind === 'q') _searchQ = '';
    render(); return true;
  }
  const memeFilter = t.closest('[data-frm-meme-filter]') as HTMLElement | null;
  if (memeFilter) {
    _memeFilter = memeFilter.getAttribute('data-frm-meme-filter') || '';
    goNav('boards');
    return true;
  }
  const topicFilter = t.closest('[data-frm-topic-filter]') as HTMLElement | null;
  if (topicFilter) {
    _topicFilter = topicFilter.getAttribute('data-frm-topic-filter') || '';
    goNav('boards');
    return true;
  }
  if (t.closest('[data-frm-hot-refresh]')) { void aiHotList(); return true; }
  const hotGo = t.closest('[data-frm-hot-go]') as HTMLElement | null;
  if (hotGo) {
    const kw = (hotGo.getAttribute('data-frm-hot-go') || '').trim();
    if (!kw) return true;
    const hit = getPosts().filter(p => `${p.title}\n${p.content}\n${p.topic || ''}`.toLowerCase().includes(kw.toLowerCase()));
    if (hit.length) {
      _topicFilter = kw;
      goNav('boards');
    } else {
      const boards = getBoards().filter(b => (b.type || 'forum') === 'forum');
      if (boards.length && await thConfirm({ title: `话题 #${kw}#`, message: `目前站内还没有「#${kw}#」的帖子，是否让 AI 立刻围绕该热搜发起一轮热议帖？`, confirmText: '立刻开帖' })) {
        void aiEcho(boards[0].id, kw);
      } else {
        _topicFilter = kw;
        goNav('boards');
      }
    }
    return true;
  }
  const memeDel = t.closest('[data-frm-meme-del]') as HTMLElement | null;
  if (memeDel) { deleteMeme(memeDel.getAttribute('data-frm-meme-del') || ''); render(); return true; }
  if (t.closest('[data-frm-meme-add]')) {
    const w = await thPrompt({ title: '手动加梗', message: '输入热词/梗', value: '' }); if (w == null || !String(w).trim()) return true;
    const mean = await thPrompt({ title: '梗的含义', message: `「${String(w).trim()}」是什么意思/出处（可空）`, value: '' });
    addMeme(String(w).trim(), mean == null ? '' : String(mean)); render(); return true;
  }
  return false;
}
// 帖子详情内动作
async function onPostClick(t: HTMLElement): Promise<boolean> {
  const post = t.closest('[data-frm-post]') as HTMLElement | null;
  if (post && !t.closest('.thw-frm-prow-likes')) { goPost(post.getAttribute('data-frm-post') || ''); return true; }
  const aiReply = t.closest('[data-frm-ai-reply]') as HTMLElement | null;
  if (aiReply) { void aiReplies(aiReply.getAttribute('data-frm-ai-reply') || ''); return true; }
  const reply = t.closest('[data-frm-reply]') as HTMLElement | null;
  if (reply) { openSheet('reply', { postId: reply.getAttribute('data-frm-reply') || '' }); return true; }
  const postLike = t.closest('[data-frm-post-like]') as HTMLElement | null;
  if (postLike) { togglePostLike(postLike.getAttribute('data-frm-post-like') || ''); render(); return true; }
  const postHot = t.closest('[data-frm-post-hot]') as HTMLElement | null;
  if (postHot) { const id = postHot.getAttribute('data-frm-post-hot') || ''; const p = getPost(id); if (p) { updatePost(id, { hot: !p.hot }); render(); } return true; }
  const postEss = t.closest('[data-frm-post-essence]') as HTMLElement | null;
  if (postEss) { const id = postEss.getAttribute('data-frm-post-essence') || ''; const p = getPost(id); if (p) { updatePost(id, { essence: !p.essence }); toast('success', p.essence ? '已取消精华' : '已加精，进精华墙'); render(); } return true; }
  const postPin = t.closest('[data-frm-post-pin]') as HTMLElement | null;
  if (postPin) { const id = postPin.getAttribute('data-frm-post-pin') || ''; const p = getPost(id); if (p) { updatePost(id, { pinned: !p.pinned }); render(); } return true; }
  const postLock = t.closest('[data-frm-post-lock]') as HTMLElement | null;
  if (postLock) { const id = postLock.getAttribute('data-frm-post-lock') || ''; const p = getPost(id); if (p) { updatePost(id, { locked: !p.locked }); toast('info', p.locked ? '已解锁' : '已锁帖（不可再盖楼）'); render(); } return true; }
  const postInject = t.closest('[data-frm-post-inject]') as HTMLElement | null;
  if (postInject) {
    const p = getPost(postInject.getAttribute('data-frm-post-inject') || '');
    if (p) { const top = p.replies.slice(0, 4).map(r => `${r.author}：${r.content}`).join('\n'); addToStash('forum', `论坛·${p.title}`, `「${p.title}」 by ${p.anon ? '匿名' : p.author}\n${p.content}${top ? '\n热门楼层：\n' + top : ''}`); toast('success', backfeedToastText(p.title)); }
    return true;
  }
  const postCons = t.closest('[data-frm-post-consensus]') as HTMLElement | null;
  if (postCons) { void aiConsensus(postCons.getAttribute('data-frm-post-consensus') || ''); return true; }
  const postDel = t.closest('[data-frm-post-del]') as HTMLElement | null;
  if (postDel) { const id = postDel.getAttribute('data-frm-post-del') || ''; const p = getPost(id); if (p) confirmDel('删除这个帖子？').then(ok => { if (ok) { const bid = p.boardId; deletePost(id); goBoard(bid); } }); return true; }
  // 投票 / 悬赏 / 瓜
  const vote = t.closest('[data-frm-vote]') as HTMLElement | null;
  if (vote) { votePoll(vote.getAttribute('data-frm-vote') || '', Number(vote.getAttribute('data-frm-vote-i')) || 0); render(); return true; }
  const bountySolve = t.closest('[data-frm-bounty-solve]') as HTMLElement | null;
  if (bountySolve) { const id = bountySolve.getAttribute('data-frm-bounty-solve') || ''; const ans = await thPrompt({ title: '采纳答案', message: '把哪条线索/答案采纳为悬赏答案？（直接填内容）', value: '' }); if (ans != null && String(ans).trim()) { const p = getPost(id); if (p?.bounty) { updatePost(id, { userLiked: true, bounty: { ...p.bounty, solved: true, answer: String(ans).trim() } }); render(); } } return true; }
  const gAdv = t.closest('[data-frm-gossip]') as HTMLElement | null;
  if (gAdv) {
    const pidG = gAdv.getAttribute('data-frm-gossip') || '';
    const nextStage = (gAdv.getAttribute('data-frm-gossip-s') || 'seed') as GossipStage;
    advanceGossip(pidG, nextStage);
    render();
    if (!_busy && isFeatureOn('forum', 'replies')) void aiReplies(pidG, 4);
    return true;
  }
  const gTrack = t.closest('[data-frm-gossip-track]') as HTMLElement | null;
  if (gTrack) { toggleGossipTracking(gTrack.getAttribute('data-frm-gossip-track') || ''); render(); return true; }
  // 连载帖：更新一章 / 催更 / 完结
  const serialNext = t.closest('[data-frm-serial-next]') as HTMLElement | null;
  if (serialNext) { void aiSerialNext(serialNext.getAttribute('data-frm-serial-next') || ''); return true; }
  const serialUrge = t.closest('[data-frm-serial-urge]') as HTMLElement | null;
  if (serialUrge) { urgeSerial(serialUrge.getAttribute('data-frm-serial-urge') || ''); toast('info', '已催更，楼主看到会更有动力'); render(); return true; }
  const serialDone = t.closest('[data-frm-serial-done]') as HTMLElement | null;
  if (serialDone) { toggleSerialComplete(serialDone.getAttribute('data-frm-serial-done') || ''); render(); return true; }
  // 楼层操作
  if (_view.name !== 'post') return false;
  const pid = _view.postId;
  const battleStart = t.closest('[data-frm-battle-start]') as HTMLElement | null;
  if (battleStart) {
    const p = getPost(pid);
    if (p && p.replies.length >= 2) {
      const ranked = p.replies.slice().sort((a, b) => (b.likes || 0) - (a.likes || 0));
      startReplyBattle(pid, ranked[0].id, ranked[1].id);
      toast('success', '已开启神评 Battle PK，点击支持你看好的一方');
      render();
    }
    return true;
  }
  const battleVote = t.closest('[data-frm-battle-vote]') as HTMLElement | null;
  if (battleVote) {
    const side = battleVote.getAttribute('data-frm-battle-vote') === 'b' ? 'b' : 'a';
    if (voteReplyBattle(pid, side)) { toast('success', '已投票站队'); render(); }
    return true;
  }
  const rpLike = t.closest('[data-frm-reply-like]') as HTMLElement | null;
  if (rpLike) { toggleReplyLike(pid, rpLike.getAttribute('data-frm-reply-like') || ''); render(); return true; }
  const rpGod = t.closest('[data-frm-reply-god]') as HTMLElement | null;
  if (rpGod) {
    const on = toggleReplyGod(pid, rpGod.getAttribute('data-frm-reply-god') || '');
    toast('info', on ? '已封为神评并置顶显示' : '已取消神评置顶');
    render(); return true;
  }
  const bountyPick = t.closest('[data-frm-bounty-pick]') as HTMLElement | null;
  if (bountyPick) {
    const rid = bountyPick.getAttribute('data-frm-bounty-pick') || '';
    const p = getPost(pid);
    const r = p?.replies.find(x => x.id === rid);
    if (p?.bounty && r) {
      updatePost(pid, { userLiked: true, bounty: { ...p.bounty, solved: true, answer: `${r.author}：${r.content}` } });
      toast('success', '已一键采纳该楼层为悬赏答案并结帖');
      render();
    }
    return true;
  }
  const rpReport = t.closest('[data-frm-reply-report]') as HTMLElement | null;
  if (rpReport) { toggleReplyReported(pid, rpReport.getAttribute('data-frm-reply-report') || ''); toast('info', '已标记举报（吧主可删）'); render(); return true; }
  const rpQuote = t.closest('[data-frm-reply-quote]') as HTMLElement | null;
  if (rpQuote) { const replyTo = rpQuote.getAttribute('data-frm-reply-quote') || ''; openSheet('reply', { postId: pid, quoteAuthor: replyTo } as any); return true; }
  const rpDel = t.closest('[data-frm-reply-del]') as HTMLElement | null;
  if (rpDel) { const rid = rpDel.getAttribute('data-frm-reply-del') || ''; confirmDel('删除这条回帖？').then(ok => { if (ok) { deleteReply(pid, rid); render(); } }); return true; }
  return false;
}
async function editBoard(id: string): Promise<void> {
  const b = getBoard(id); if (!b) return;
  const res = await thFormSheet({
    title: `板块设置 · ${b.name}`,
    subtitle: '一次修改板块名称、呈现类型、简介、吧主与版规',
    fields: [
      { key: 'name', label: '板块名称', value: b.name || '', placeholder: '板块名称' },
      { key: 'type', label: '呈现类型（forum=普通 / match=赛事 / news=周刊 / rank=榜单 / qa=问答）', value: b.type || 'forum', placeholder: 'forum' },
      { key: 'desc', label: '板块简介', value: b.desc || '', placeholder: '这个板块聊些什么' },
      { key: 'moderator', label: '吧主昵称', value: b.moderator || '', placeholder: '可留空' },
      { key: 'rules', label: '版规', value: b.rules || '', placeholder: '可留空', multiline: true, rows: 3 },
    ],
    confirmText: '保存板块设置',
  });
  if (!res) return;
  const rawType = (res.type || '').trim();
  const nextType = (['forum', 'match', 'news', 'rank', 'qa'].includes(rawType) ? rawType : (b.type || 'forum')) as any;
  updateBoard(id, {
    name: (res.name || '').trim() || b.name,
    type: nextType,
    desc: (res.desc || '').trim(),
    moderator: (res.moderator || '').trim(),
    rules: (res.rules || '').trim(),
  });
  toast('success', '已更新板块'); render();
}
// __FRM_BIND3__
// 子表单点击（发帖/回帖/建板/预设）
async function onSheetClick(t: HTMLElement): Promise<boolean> {
  if (t.closest('[data-frm-sheet-close]')) { closeSheet(); return true; }
  if (!_sheet) return false;
  // 帖子类型切换（发帖草稿）
  const npType = t.closest('[data-frm-np-type]') as HTMLElement | null;
  if (npType) {
    _npType = (npType.getAttribute('data-frm-np-type') || 'normal') as PostType;
    const root = rootEl();
    const authorVal = qs<HTMLSelectElement>('.thw-frm-np-author')?.value || '';
    const isManual = !authorVal.startsWith('contact:');
    root?.querySelectorAll('[data-frm-np-type]').forEach(b => b.classList.toggle('on', b === npType));
    root?.querySelectorAll('.thw-frm-np-poll').forEach(el => { (el as HTMLElement).style.display = (isManual && _npType === 'vote') ? '' : 'none'; });
    root?.querySelectorAll('.thw-frm-np-bounty').forEach(el => { (el as HTMLElement).style.display = (isManual && _npType === 'bounty') ? '' : 'none'; });
    return true;
  }
  // 预设一键建板
  const presetBtn = t.closest('[data-frm-preset]') as HTMLElement | null;
  if (presetBtn) {
    const p = getForumPreset(presetBtn.getAttribute('data-frm-preset') || '');
    if (p) { const b = createBoard({ name: p.name, desc: p.desc, icon: p.icon, type: p.type, prompt: p.prompt }); goBoard(b.id); }
    return true;
  }
  if (_sheet.kind === 'newBoard' && t.closest('[data-frm-nb-create]')) {
    const name = (qs<HTMLInputElement>('.thw-frm-nb-name')?.value || '').trim(); if (!name) { toast('warning', '给板块起个名'); return true; }
    createBoard({
      name, desc: (qs<HTMLInputElement>('.thw-frm-nb-desc')?.value || '').trim(),
      prompt: (qs<HTMLTextAreaElement>('.thw-frm-nb-prompt')?.value || '').trim(),
      moderator: (qs<HTMLInputElement>('.thw-frm-nb-mod')?.value || '').trim(),
      rules: (qs<HTMLInputElement>('.thw-frm-nb-rules')?.value || '').trim(),
      type: (qs<HTMLSelectElement>('.thw-frm-nb-type')?.value || 'forum') as any,
    });
    goNav('boards'); return true;
  }
  const npSubmit = t.closest('[data-frm-np-submit]') as HTMLElement | null;
  if (npSubmit) {
    const boardId = npSubmit.getAttribute('data-frm-np-submit') || '';
    const authorVal = qs<HTMLSelectElement>('.thw-frm-np-author')?.value || '';
    const anon = !!qs<HTMLInputElement>('.thw-frm-np-anon')?.checked;
    if (authorVal.startsWith('contact:')) {
      const topic = qs<HTMLTextAreaElement>('.thw-frm-np-topic')?.value || '';
      closeSheet(); void aiPost(boardId, authorVal, topic, _npType, anon); return true;
    }
    // 玩家手动发（实名「我」或匿名）
    const title = (qs<HTMLInputElement>('.thw-frm-np-title')?.value || '').trim() || '（无标题）';
    const content = (qs<HTMLTextAreaElement>('.thw-frm-np-content')?.value || '').trim();
    if (!content) { toast('warning', '写点正文'); return true; }
    const author = anon ? '匿名' : '我';
    const extra: Partial<ForumPost> = { postType: _npType, anon };
    if (_npType === 'vote') { const opts = (qs<HTMLTextAreaElement>('.thw-frm-np-polls')?.value || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 4); if (opts.length >= 2) extra.poll = { options: opts.map(x => ({ text: x, votes: 0 })) }; }
    if (_npType === 'bounty') {
      const cashAmt = Math.max(0, Number(qs<HTMLInputElement>('.thw-frm-np-bounty-cash')?.value || 0) || 0);
      let rewardText = (qs<HTMLInputElement>('.thw-frm-np-reward')?.value || '').trim() || '悬赏征集情报';
      if (cashAmt > 0) {
        const pay = adjustWorldBalance(-cashAmt, { app: 'forum', label: `发布悬赏帖《${title.slice(0, 16)}》`, kind: 'spend' });
        if (!pay.ok) { toast('warning', pay.reason || '世界总钱包余额不足'); return true; }
        rewardText = `¥${cashAmt} · ${rewardText}`;
        toast('info', `已从世界总钱包预扣悬赏金 ¥${cashAmt}`);
      }
      extra.bounty = { reward: rewardText };
    }
    if (_npType === 'expose') extra.gossip = { stage: 'seed', tracking: true };
    if (_npType === 'serial') extra.serial = { chapters: [{ idx: 1, title: title || '第一章', content, ts: Date.now() }], completed: false, urge: 0 };
    const post = createPost({ boardId, title, author, content, ...extra });
    goPost(post.id); return true;
  }
  const rpSubmit = t.closest('[data-frm-rp-submit]') as HTMLElement | null;
  if (rpSubmit) {
    const postId = rpSubmit.getAttribute('data-frm-rp-submit') || '';
    const content = (qs<HTMLTextAreaElement>('.thw-frm-rp-content')?.value || '').trim();
    if (!content) { toast('warning', '写点内容'); return true; }
    const anon = !!qs<HTMLInputElement>('.thw-frm-rp-anon')?.checked;
    const replyTo = (_sheet as { quoteAuthor?: string }).quoteAuthor || undefined;
    addReply(postId, { author: anon ? '匿名' : '我', content, anon, replyTo });
    goPost(postId); return true;
  }
  return false;
}
// 即改即存
function onChange(ev: Event): void {
  const t = ev.target as HTMLElement; if (!t) return;
  if (_view.name === 'nav' && _view.nav === 'settings') {
    if (t.closest('[data-wbsync-app]') && bindWbSyncPanelChange(ev)) return;
    if (t.closest('[data-apiplan-app]') && bindApiPlanPanelChange(ev)) return;
    if (t.closest('[data-inj-app]') && bindInjectPlanPanelChange(ev)) return;
  }
  const cl = (c: string) => t.classList.contains(c);
  if (cl('thw-frm-cfg-floors')) { updateForumSettings({ useFloors: (t as HTMLInputElement).checked }); return; }
  if (cl('thw-frm-cfg-floorcount')) { updateForumSettings({ floorCount: Math.max(0, Math.min(30, Number((t as HTMLInputElement).value) || 6)) }); return; }
  if (cl('thw-frm-cfg-dec')) { updateForumSettings({ decentralized: (t as HTMLInputElement).checked }); return; }  if (cl('thw-frm-cfg-auto')) { updateForumSettings({ autoInterval: Math.max(0, Math.min(200, Number((t as HTMLInputElement).value) || 0)) }); return; }
  if (cl('thw-frm-cfg-automeme')) { updateForumSettings({ autoMeme: (t as HTMLInputElement).checked }); return; }
  if (cl('thw-frm-cfg-theme')) { updateForumSettings({ theme: (t as HTMLSelectElement).value }); render(); return; }
  if (cl('thw-frm-cfg-font')) { updateForumSettings({ font: (t as HTMLSelectElement).value }); render(); return; }
  if (cl('thw-frm-eco-spoiler')) { updateForumSettings({ antiSpoiler: (t as HTMLInputElement).checked }); return; }
  if (cl('thw-frm-eco-block')) { updateForumSettings({ blockWords: (t as HTMLInputElement).value.split(/[，,]/).map(s => s.trim()).filter(Boolean) }); return; }
  const ecoMap: Record<string, keyof import('../../lib/world/forum-store').ForumSettings> = {
    'thw-frm-eco-activity': 'ecoActivity', 'thw-frm-eco-gossip': 'ecoGossip', 'thw-frm-eco-toxic': 'ecoToxic',
    'thw-frm-eco-meme': 'ecoMeme', 'thw-frm-eco-erotic': 'ecoErotic', 'thw-frm-eco-carnal': 'ecoCarnal',
  };
  for (const cls in ecoMap) if (cl(cls)) { updateForumSettings({ [ecoMap[cls]]: normEco((t as HTMLInputElement).value, 0) } as any); return; }
  // 发帖身份切换：显示手动/AI 区
  if (cl('thw-frm-np-author')) {
    const isAi = (t as HTMLSelectElement).value.startsWith('contact:');
    const root = rootEl();
    root?.querySelectorAll('.thw-frm-np-manual').forEach(el => { (el as HTMLElement).style.display = isAi ? 'none' : ''; });
    root?.querySelectorAll('.thw-frm-np-ai').forEach(el => { (el as HTMLElement).style.display = isAi ? '' : 'none'; });
    // 手动时再按类型显示投票/悬赏
    if (!isAi) { root?.querySelectorAll('.thw-frm-np-poll').forEach(el => { (el as HTMLElement).style.display = _npType === 'vote' ? '' : 'none'; }); root?.querySelectorAll('.thw-frm-np-bounty').forEach(el => { (el as HTMLElement).style.display = _npType === 'bounty' ? '' : 'none'; }); }
    return;
  }
  if (cl('thw-frm-np-anon')) { _npAnon = (t as HTMLInputElement).checked; return; }
}
let _frmSearchTimer: ReturnType<typeof setTimeout> | null = null;
function onInput(ev: Event): void {
  const t = ev.target as HTMLElement; if (!t) return;
  if (t.classList.contains('thw-frm-search')) {
    if ((ev as InputEvent).isComposing) return;
    const inp = t as HTMLInputElement;
    const pos = inp.selectionStart ?? inp.value.length;
    _searchQ = inp.value;
    if (_frmSearchTimer) clearTimeout(_frmSearchTimer);
    _frmSearchTimer = setTimeout(() => {
      _frmSearchTimer = null;
      render();
      const nextInp = rootEl()?.querySelector<HTMLInputElement>('.thw-frm-search');
      if (nextInp) { nextInp.focus(); try { nextInp.setSelectionRange(pos, pos); } catch { /* ignore */ } }
    }, 150);
    return;
  }
  if (t.classList.contains('thw-frm-slider')) {
    const val = t.parentElement?.querySelector('.thw-frm-slider-val');
    if (val) val.textContent = ecoValueText(normEco((t as HTMLInputElement).value));
  }
}
// __FRM_ENTRY__
// ==================== 入口 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-globe')} 世界论坛`, phoneShellHtml({ rid: RID, appClass: 'th-frm' }), {
    maxWidth: FRM_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  maybeAutoTrigger();
}
export function openForum(): void {
  _view = { name: 'nav', nav: 'boards' }; _sheet = null; _promptEditId = null;
  openApp();
}
// 供世界演化静默涟漪调用：后台静默写入论坛回声，绝不切 App 劫持当前页面，且正确返回 Promise。
export async function forumSilentEcho(event: string): Promise<boolean> {
  let boards = getBoards().filter(b => (b.type || 'forum') === 'forum');
  if (!boards.length) {
    try {
      const pack = getActiveWorldPack();
      const created = createBoard({
        name: `${pack.worldLabel}广场`,
        desc: '民间议论、传闻吃瓜与生活百态综合区',
        type: 'forum',
      });
      boards = created ? [created] : getBoards().filter(b => (b.type || 'forum') === 'forum');
    } catch { /* ignore */ }
  }
  const board = boards[0];
  if (!board) return false;
  await aiEcho(board.id, event);
  return true;
}
// 供玩家手动点击「引到论坛」：打开论坛并生成民间回声
export function forumEchoEvent(event: string): void {
  const boards = getBoards().filter(b => (b.type || 'forum') === 'forum');
  const board = boards[0];
  if (!board) { thToast('先在论坛建一个板块，再从演化引流民间热议', 'warn'); return; }
  openApp();
  void aiEcho(board.id, event);
}
registerWorldApp({
  id: 'forum', name: '世界论坛', icon: 'fa-comments',
  accent: 'linear-gradient(135deg,#ec4899,#a855f7)', order: 40, open: openForum,
  wbKeys: () => { try { return getForumSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } },
});

// 自动触发登记
registerAutoAgent({
  id: 'forum', name: '世界论坛', icon: 'fa-comments', desc: '每 N 楼自动铺一批论坛帖',
  getInterval: () => { try { return getForumSettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { updateForumSettings({ autoInterval: n }); },
  getLastFloor: () => { try { return getForumSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => {
    const boards = getBoards().filter(b => (b.type || 'forum') === 'forum');
    const cs = getContacts().filter(c => !c.isUser);
    if (!boards.length || !cs.length) return;
    const times = Math.max(1, planCount('forum', 'postCount'));
    void (async () => {
      for (let k = 0; k < times; k++) {
        const bd = boards[Math.floor(Math.random() * boards.length)];
        const ca = cs[Math.floor(Math.random() * cs.length)];
        if (bd && ca) await aiPost(bd.id, 'contact:' + ca.id, '', 'normal', false);
      }
    })();
  },
});
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_forum__ = { openForum, forumEchoEvent, forumSilentEcho };
  // 历史兼容桥：演化涟漪走后台静默回声（绝不切 App 劫持当前界面，并正确返回 Promise）
  w.__th_world_weibo__ = {
    openWeibo: openForum,
    weiboEchoEvent: (event: string, opts?: { actor?: string }) =>
      forumSilentEcho(opts?.actor ? `【${opts.actor}】${event}` : event),
  };
} catch (e) { void e; }

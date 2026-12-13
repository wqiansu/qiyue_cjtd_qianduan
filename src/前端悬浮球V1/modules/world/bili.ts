// 世界套件 —— B站（视频）模块（bili.ts）
import { esc, escAttr, qs, safeCssUrl, safeImgUrl } from '../../lib/dom-utils';
import { getRoot } from '../../lib/tavern-api';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock, pickImageFile } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getContacts } from '../../lib/world/contacts';
import { chatGenerate, readTavernFloors, parseLooseJson, getTavernFloorCount, queueSysInject } from '../../lib/world/ai-chat';
import { thToast, thConfirm, thPrompt, thChoose, editorialCoverHtml } from '../../lib/world/ui-kit';
import { adjustWorldBalance } from '../../lib/world/wallet-store';
import { registerPromptTemplate, getPromptText, setPromptOverride, resetPrompt, listPromptTemplates, isPromptOverridden, buildCatWbContext } from '../../lib/world/world-prompts';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerApiPlan, planCount, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { buildEcoDirective, normEco, ecoValueText, ECO_SCALE_HINT } from '../../lib/world/eco-kit';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  promptWbBindHtml, bindPromptWbHost,
  aiPromptEditorHtml, aiPromptEditorHtmlEx, bindAiPromptEditor,
  confirmPromptDraftDiscard,
  catWbBindHtml, bindCatWbHost, appMemPanelHtml, bindAppMemPanel,
} from './world-app-settings';
import { scaffoldViewHtml, scaffoldHandleNav, normalizeScaffoldCats, type ScaffoldCatDef } from './settings-scaffold';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable, buildInjectFromKeys } from '../../lib/world/worldbook';
import { openSessionMemory } from './memory-center';
import { getBoards as getForumBoards, createPost as createForumPost } from '../../lib/world/forum-store';
import {
  getVideos, getVideo, getFavorites, getHistory, addVideos, deleteVideo,
  toggleFavorite, toggleLike, toggleCoin, tripleAction, markWatched, setDetail, clearAll, clearFeedVideos,
  getBiliSettings, updateBiliSettings,
  getUp, upsertUp, toggleFollowUp, getDynamicVideos, getVideosByUp, getFollowedUps,
  getRanking, addMyVideo, getMyVideos, addDanmu, addComment, appendComments,
  toggleCommentLike, deleteComment, claimDailyCoins, bumpMyFans,
  getProfile, updateProfile, BILI_PARTITIONS, type BiliVideo,
} from '../../lib/world/bili-store';

const BILI_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-bili-app-root';
let _busy = false;       // 任意 AI 生成中（禁用按钮用）
let _feedBusy = false;   // 仅「视频流刷新/衍生」中（首页骨架屏用，避免点详情时首页误显骨架=被当成自动刷新）

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }

// __BILI_PROMPTS__

// ==================== 破限 + 功能提示词 ====================
const BILI_RULE = '视频社区规则：\n'
  + '1. 去中心化：视频流约八成是普通创作者的科普、整活、日常、测评、剪辑与行业观察，至多两成间接呼应近期公开事件；严禁复述主线剧情。\n'
  + '2. 公私隔离：弹幕与评论只依据视频公开画面发言，绝不全知主角私域经历，也不倒改原视频内容。\n'
  + '3. 弹幕与评论分工：弹幕短促紧贴画面瞬间，反应有快慢落差与吐槽玩梗；评论区混搭课代表总结、硬核挑错、玩梗、催更与杠精抬杠，严禁一边倒捧场。\n'
  + '4. 禁水评与过时烂梗：严禁 awsl、一键三连走起、前方高能预警等陈旧套话与「学到了」「太强了」水评，严禁「总之」「大家怎么看」式收尾。\n'
  + '5. 差异化与次元壁：同批选题、UP 昵称与切入点拉开差距；语言风格严格跟随当前世界观包。';

registerPromptTemplate({
  id: 'bili.jailbreak', appId: 'bili', appName: 'B站', name: '应用边界（前置规则）',
  desc: '作用于视频社区全部生成；守住去中心化、弹幕评论分工、公私隔离与次元壁口径。',
  vars: [],
  default: BILI_RULE + '\n\n人物与世界设定以绑定资料为准，基调跟随生态设置。直接输出各模板要求的纯 JSON，无解释、无 Markdown 围栏。',
});

registerPromptTemplate({
  id: 'bili.feed', appId: 'bili', appName: 'B站', name: '生成视频流',
  desc: '刷新首页、分区或搜索结果的一批视频卡。',
  vars: [
    { key: 'cast', desc: '世界里可能当 UP 主的角色' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'query', desc: '本屏方向' },
    { key: 'partRule', desc: '分区铁律' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '本轮生成几个视频' },
  ],
  default: '生成 {{count}} 个不同账号发布的新鲜视频卡。\n\n此刻的世界：\n{{worldBlock}}\n\n可能出镜或投稿的人物：\n{{cast}}\n\n方向：{{query}}\n分区铁律：{{partRule}}\n\n生态浓度：\n{{eco}}\n\n'
    + '公众人物、达人与创作者优先当 UP 主，私人角色只可能被拍到或提及。选题覆盖科普拆解、整活鬼畜、日常实拍、切片搬运、深夜吐槽与测评盘点，贴合各自身份。\n'
    + '标题有真实视频站钩子与反差感，不写新闻公文腔；partition 严格使用分区铁律指定分区，duration 用 00:00 格式，views 带真实量级感。\n'
    + '每条必填英文画面标签 coverTag 与一句中文首帧画面描述 coverDesc，写清人物、动作、场景与氛围，贴合题材与生态尺度。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 个：[{"title":"标题","up":"UP主昵称","duration":"12:34","views":"12.3万","partition":"分区","coverTag":"","coverDesc":"中文封面画面描述"}]',
});

registerPromptTemplate({
  id: 'bili.detail', appId: 'bili', appName: 'B站', name: '视频详情+弹幕+评论',
  desc: '点开视频时一次性生成文字实况、弹幕与评论区。',
  vars: [
    { key: 'title', desc: '视频标题' },
    { key: 'up', desc: 'UP 主昵称' },
    { key: 'partition', desc: '分区' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'danmuCount', desc: '弹幕条数' },
    { key: 'commentCount', desc: '评论条数' },
  ],
  default: '生成视频《{{title}}》的观看实况、{{danmuCount}} 条弹幕与 {{commentCount}} 条评论。\n\nUP 主：{{up}}，分区：{{partition}}\n此刻的世界：\n{{worldBlock}}\n\n'
    + 'desc 用 2~5 段按时间线写清画面节点、UP 主具体操作或发言、翻车或高能转折，让读者能直接脑补成片，不写空洞内容梗概。\n'
    + 'danmus 紧贴成片具体画面瞬间，短促即时，含反应落差、抓细节吐槽、玩梗与零星质疑。comments 混搭课代表划重点、内行纠偏、玩梗、催更、挑刺抬杠与跑题，配合理点赞数；达 5 条以上时至少 1~2 条带 replyTo 形成楼中楼。\n'
    + '直接输出纯 JSON：{"desc":"视频文字实况","danmus":[{"text":"弹幕内容"}],"comments":[{"author":"昵称","content":"评论","likes":42,"replyTo":""}]}',
});

// 玩家投稿后，让弹幕/评论区围观「我」发的视频（贴合 UP 关系——三连/关注过则像老粉）。
registerPromptTemplate({
  id: 'bili.echo', appId: 'bili', appName: 'B站', name: '我的视频·弹幕评论回响',
  desc: '玩家投稿或评论后生成弹幕与评论区围观反应。',
  vars: [
    { key: 'title', desc: '视频标题' },
    { key: 'up', desc: 'UP 主昵称' },
    { key: 'mine', desc: '我刚发出的内容' },
    { key: 'relation', desc: '我与该 UP 的关系' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'danmuCount', desc: '弹幕条数' },
    { key: 'commentCount', desc: '评论条数' },
  ],
  default: '「我」在视频《{{title}}》下投稿或发了评论，生成 {{danmuCount}} 条弹幕与 {{commentCount}} 条评论区回响。\n\nUP 主：{{up}}，我与 UP 关系：{{relation}}\n我的内容：\n{{mine}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '若为已关注或三连老粉，部分观众带熟客自来水口吻，仍保留挑刺与杠精。danmus 短促有现场反应感，态度分散；comments 紧扣「我」的具体内容，混搭吹爆、理性拆解、抬杠、催更、阴阳与玩梗，至少 1 条带 replyTo。\n'
    + '直接输出纯 JSON：{"danmus":[{"text":"弹幕"}],"comments":[{"author":"昵称","content":"评论","likes":30,"replyTo":""}]}',
});

// 二创/鬼畜衍生链——某个火了的视频，衍生出切片/鬼畜/reaction/二创。
registerPromptTemplate({
  id: 'bili.derivative', appId: 'bili', appName: 'B站', name: '二创/鬼畜衍生',
  desc: '基于热门源视频生成鬼畜、切片、解说与同人二创视频卡。',
  vars: [
    { key: 'srcTitle', desc: '源视频标题' },
    { key: 'srcUp', desc: '源视频 UP 主' },
    { key: 'srcPartition', desc: '源视频分区' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'count', desc: '衍生几个' },
  ],
  default: '源视频《{{srcTitle}}》走红，生成 {{count}} 个不同二创作者的衍生视频卡。\n\n源 UP：{{srcUp}}，源分区：{{srcPartition}}\n此刻的世界：\n{{worldBlock}}\n\n'
    + '形态须分散：鬼畜调教、高能名场面切片、同行反应实录、阴阳锐评解说、手书动画、表情包合集或逐帧考据。每位换不同二创作者昵称，配拟真时长、播放量与对应分区，coverDesc 写清该二创借用了源视频哪个具体梗或定格画面。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 个：[{"title":"标题","up":"作者昵称","duration":"03:21","views":"8.4万","partition":"分区","coverTag":"","coverDesc":"中文封面画面描述"}]',
});

// 指定角色开号——让某个世界角色注册 B站账号并发首作。
registerPromptTemplate({
  id: 'bili.persona', appId: 'bili', appName: 'B站', name: '指定角色开号投稿',
  desc: '指定世界角色开通账号并发布首条视频投稿。',
  vars: [
    { key: 'name', desc: '角色昵称' },
    { key: 'persona', desc: '角色设定' },
    { key: 'topic', desc: '投稿方向' },
    { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '「{{name}}」开通了视频账号并发布首条投稿。\n\n人物设定：\n{{persona}}\n\n投稿方向：{{topic}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '题材与表现完全贴合其身份、技能与性格：专业教学、生活记录、整活、才艺展示或被迫营业。标题带真实视频站钩子，desc 用 1~3 段写出成片里的真实画面与说话方式，配齐 duration、views、partition、英文 coverTag 与一句中文封面描述 coverDesc。\n'
    + '直接输出纯 JSON：{"title":"标题","duration":"08:12","views":"2.1万","partition":"分区","desc":"视频文字实况","coverTag":"","coverDesc":"中文封面画面描述"}',
});

// 催更——「我」催某个 UP 更新，让 UP 本人下场回应 + 评论区一起催/玩梗。
registerPromptTemplate({
  id: 'bili.urge', appId: 'bili', appName: 'B站', name: '催更·UP 下场回应',
  desc: '催某个 UP 主更新，生成 UP 回应与网友催更评论。',
  vars: [
    { key: 'up', desc: '被催更的 UP 主昵称' },
    { key: 'persona', desc: 'UP 设定' },
    { key: 'lastVideo', desc: '最近一条视频' },
    { key: 'relation', desc: '我与该 UP 的关系' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'commentCount', desc: '催更评论条数' },
  ],
  default: '「我」催 UP 主「{{up}}」更新，生成 UP 本人回应与 {{commentCount}} 条网友催更评论。\n\n'
    + '被催 UP：{{up}}\n设定：\n{{persona}}\n\n最近视频：{{lastVideo}}\n我与 UP 关系：{{relation}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + 'upReply 写 1~3 句贴合性格的动态或置顶回复：哭穷卖惨、画饼跳票、甩锅设备进度、直接摆烂或反手阴阳，不写客服套话。comments 混搭催到红温、护主、嘲讽跳票惯犯与歪楼提问，至少 1 条带 replyTo。\n'
    + '直接输出纯 JSON：{"upReply":"UP回应","comments":[{"author":"昵称","content":"评论","likes":19,"replyTo":""}]}',
});

// API 利用配置（每个触发按钮一张卡）
registerApiPlan({
  appId: 'bili', appName: 'B站',
  features: [
    { id: 'feed', name: '视频流', desc: '一次刷出一批视频卡（核心）', defaultOn: true, standalone: true },
    { id: 'detail', name: '视频详情', desc: '点开时生成文字实况', defaultOn: true, standalone: true },
    { id: 'danmu', name: '弹幕', desc: '详情里一并生成飞过的弹幕', defaultOn: true, standalone: false },
    { id: 'comments', name: '评论区', desc: '详情里一并生成评论楼中楼', defaultOn: true, standalone: false },
    { id: 'echo', name: '内容回响', desc: '我投稿/评论后，让弹幕评论区接话围观', defaultOn: true, standalone: true },
    { id: 'derivative', name: '二创衍生', desc: '热门视频衍生鬼畜/切片/reaction', defaultOn: true, standalone: true },
    { id: 'persona', name: '角色开号', desc: '指定世界角色注册 B站发首作', defaultOn: true, standalone: true },
    { id: 'urge', name: '催更', desc: '催某 UP 更新，UP 下场回应+评论区起哄', defaultOn: true, standalone: true },
    { id: 'syncWb', name: '同步到世界书', desc: '把看过的视频写进角色卡主世界书，正文可读', defaultOn: false, standalone: false },
  ],
  counts: [
    { key: 'feedCount', name: '视频流数量', desc: '一次刷几个视频', def: 12, min: 4, max: 24 },
    { key: 'danmuCount', name: '弹幕数', desc: '详情生成几条弹幕', def: 14, min: 4, max: 40 },
    { key: 'commentCount', name: '评论数', desc: '详情生成几条评论', def: 8, min: 3, max: 24 },
    { key: 'echoCount', name: '回响弹幕数', desc: '我发声后生成几条弹幕', def: 8, min: 3, max: 24 },
    { key: 'derivativeCount', name: '衍生数量', desc: '一次衍生几个二创', def: 5, min: 2, max: 12 },
  ],
  triggers: [
    { btn: '刷新/分区/搜索（出一批视频）', icon: 'fa-rotate', feats: ['feed'], counts: ['feedCount'] },
    { btn: '点开视频（详情+弹幕+评论）', icon: 'fa-play', feats: ['detail', 'danmu', 'comments', 'syncWb'], counts: ['danmuCount', 'commentCount'] },
    { btn: '我投稿/评论后回响', icon: 'fa-comment-dots', feats: ['echo'], counts: ['echoCount', 'commentCount'] },
    { btn: '二创衍生', icon: 'fa-face-grin-wide', feats: ['derivative'], counts: ['derivativeCount'] },
    { btn: '指定角色开号', icon: 'fa-user-plus', feats: ['persona'] },
    { btn: '催更（UP 下场回应）', icon: 'fa-bullhorn', feats: ['urge'], counts: ['commentCount'] },
  ],
});

function biliJailbreak(): string { return (getPromptText('bili.jailbreak') || '').trim(); }

function formatBiliViews(value: string): string {
  const raw = String(value || '').trim();
  const packed = raw.match(/^(\d+(?:\.\d+)?\s*(?:万|w|亿)?)(?=_views?_)/i);
  return packed ? packed[1].trim() : raw;
}

// 注入片段：玩家可选把 B站内容注入正文/世界书（默认全关，封套包裹）。
registerInjectPlan({
  appId: 'bili', appName: 'B站',
  wbGate: () => getBiliSettings().syncEnabled === true,   // 世界书注入总闸（=设置里「启用同步」，默认关）
  segments: [
    {
      id: 'feed', name: '当前视频流', kind: 'fact',
      module: '首页推荐 / 视频瀑布流',
      what: '当前首页刷到的公开视频列表。',
      guide: '剧情触及时可自然提起其中视频或话题，不逐条复述。',
      desc: '把当前刷出来的一批视频（标题/UP主/分区）注入正文，让剧情知道你此刻在 B站刷到了什么。',
      build: () => {
        const vids = getVideos().slice(0, 10);
        if (!vids.length) return null;
        const body = vids.map(v => `《${v.title}》 by ${v.up}（${v.partition} · ${formatBiliViews(v.views)}播放）`).join('\n');
        return { body, meta: { 条数: String(vids.length) } };
      },
    },
    {
      id: 'dynamic', name: '关注UP动态', kind: 'fact',
      module: '动态 / 关注流',
      what: '已关注 UP 主近期发布的视频动态。',
      guide: '涉及关注圈近况时自然带出更新动态，不逐条罗列。',
      desc: '把已关注 UP 主的最新视频动态注入正文，作为你关注圈近况的背景。',
      build: () => {
        const vids = getDynamicVideos().slice(0, 8);
        if (!vids.length) return null;
        const body = vids.map(v => `@${v.up}：《${v.title}》（${v.partition}）`).join('\n');
        return { body, meta: { 条数: String(vids.length) } };
      },
    },
    {
      id: 'profile', name: '我的B站资料', kind: 'state',
      module: '我的空间 / 个人主页',
      what: '当前 B站账号资料、粉丝规模与投稿数据。',
      guide: '涉及网络身份、粉丝量级或 UP 主处境时与资料保持一致。',
      desc: '把「我」的 B站个人资料（昵称/等级/粉丝/签名）与投稿数注入正文，作为当前现状。',
      build: () => {
        const pf = getProfile();
        const mine = getMyVideos();
        const lines = [
          `昵称：${pf.nickname || '我'}（Lv.${pf.level}）`,
          `粉丝：${pf.fans} · 关注：${pf.following} · 投稿：${mine.length}`,
        ];
        if (pf.bio && pf.bio.trim()) lines.push(`签名：${pf.bio.trim()}`);
        if (mine.length) lines.push('我的投稿：' + mine.slice(0, 6).map(v => `《${v.title}》`).join('、'));
        return { body: lines.join('\n'), meta: { 账号: pf.nickname || '我' } };
      },
    },
    {
      id: 'covers', name: '视频封面描述', kind: 'fact',
      module: '视频瀑布流 / 封面画面',
      what: '近期 B站视频封面与首帧的画面描述。',
      guide: '提及对应视频时按画面描述还原视觉细节，不照搬原句。',
      desc: '把最近B站视频的中文封面画面描述注入正文。',
      build: () => {
        const vids = getVideos().filter(v => v.coverDesc && v.coverDesc.trim()).slice(0, 10);
        if (!vids.length) return null;
        const body = vids.map(v => `《${v.title}》：${(v.coverDesc || '').trim()}`).join('\n');
        return { body, meta: { 条数: String(vids.length) } };
      },
    },
    {
      id: 'follows', name: '我关注的UP主', kind: 'state',
      module: '我的空间 / 关注列表',
      what: '当前关注的 B站 UP 主名单与简介。',
      guide: '涉及观看口味或追更偏好时与名单一致。',
      desc: '把「我」关注的 UP 主名单（粉丝/简介）注入正文，作为我在 B站的关注圈现状。',
      scope: {
        label: '只注入这些 UP',
        list: () => getFollowedUps().slice(0, 20).map(u => ({ id: u.name, label: u.name })),
      },
      build: (scopeIds) => {
        let ups = getFollowedUps().slice(0, 20);
        if (Array.isArray(scopeIds)) ups = ups.filter(u => scopeIds.includes(u.name));
        ups = ups.slice(0, 12);
        if (!ups.length) return null;
        const body = ups.map(u => `· @${u.name}${u.fans ? `（${u.fans} 粉）` : ''}${u.bio ? `：${u.bio.trim().slice(0, 40)}` : ''}`).join('\n');
        return { body, meta: { 关注数: String(ups.length) } };
      },
    },
    {
      id: 'fav', name: '我的收藏清单', kind: 'state',
      module: '我的收藏',
      what: '已收藏的 B站视频清单。',
      guide: '涉及个人喜好或安利话题时与收藏倾向呼应。',
      desc: '把「我」收藏过的视频注入正文，反映我此刻的兴趣与追番收藏倾向。',
      scope: {
        label: '只注入这些收藏',
        list: () => getFavorites().slice(0, 20).map(v => ({ id: v.id, label: v.title })),
      },
      build: (scopeIds) => {
        let vids = getFavorites().slice(0, 20);
        if (Array.isArray(scopeIds)) vids = vids.filter(v => scopeIds.includes(v.id));
        vids = vids.slice(0, 10);
        if (!vids.length) return null;
        const body = vids.map(v => `· 《${v.title}》 by ${v.up}（${v.partition}）`).join('\n');
        return { body, meta: { 条数: String(vids.length) } };
      },
    },
    {
      id: 'history', name: '我的观看历史', kind: 'fact',
      module: '观看历史',
      what: '近期观看过的 B站视频记录。',
      guide: '仅作近期观看背景，相关场景下自然呼应即可。',
      desc: '把「我」最近看过的视频注入正文，作为我此刻在 B站刷过什么的背景。',
      build: () => {
        const vids = getHistory().slice(0, 10);
        if (!vids.length) return null;
        const body = vids.map(v => `· 《${v.title}》 by ${v.up}（${v.partition} · ${formatBiliViews(v.views)}播放）`).join('\n');
        return { body, meta: { 条数: String(vids.length) } };
      },
    },
  ],
});

// __BILI_HELPERS__

function worldInfoBlock(): string {
  const s = getBiliSettings();
  let block = '';
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const w = (data && typeof data === 'object') ? (data['世界信息'] || {}) : {};
    const parts = [w?.['日期'], w?.['时间'], w?.['天气']].filter(Boolean);
    if (parts.length) block += '【世界此刻】' + parts.join(' · ') + '\n';
  } catch (e) { void e; }
  if (s.useFloors) { const fl = readTavernFloors(s.floorCount); if (fl) block += '【最近剧情参考】\n' + fl; }
  return block.trim() || '（无明确世界信息，按通用现代网络环境合理发挥。）';
}
function castBlock(): string {
  const cs = getContacts().filter(c => !c.isUser);
  if (!cs.length) return '（暂无具名熟人，全部用路人 UP 主。）';
  return cs.slice(0, 12).map(c => `● ${c.name}${c.persona ? `：${c.persona.slice(0, 60)}` : ''}`).join('\n');
}
// 注入勾选的世界书条目（拼进下一次生成的 system，一次性）
async function maybeInjectWb(): Promise<void> {
  const s = getBiliSettings();
  if (!s.worldbookEntryKeys.length) return;   // 勾了条目就注入
  try { const text = await buildInjectFromKeys(s.worldbookEntryKeys); if (text) queueSysInject('bili', text); } catch (e) { void e; }
}
// 我与某 UP 的关系（用于回响里的「老粉」上下文）
function relationToUp(up: string): string {
  const mine = getVideosByUp(up).some(v => v.isMine);
  if (mine) return '这是我自己的账号';
  const u = getUp(up);
  const tripled = getVideosByUp(up).some(v => v.liked && v.coined && v.favorited);
  if (tripled) return '三连老粉（我给 TA 的视频一键三连过）';
  if (u?.followed) return '已关注（我关注了 TA）';
  return '陌生（我没关注过 TA）';
}
// 生态浓度 → 全站统一 0–100 五档执行要求
function ecoDirective(): string {
  const s = getBiliSettings();
  const base = buildEcoDirective([
    {
      label: '出片活跃度', value: s.ecoActivity, fallback: 50,
      levels: [
        '冷清，仅少量老 UP 零星更新，无热点扎堆',
        '正常偏稳，分区零散有人更新',
        '较活跃，新投稿增多、热点话题常见、各分区更新勤快',
        '相当活跃，热榜更替快、新号涌入、首页推荐密集刷新',
        '创作爆发，热门事件引发全民二创狂潮，首页全是高频新投稿',
      ],
    },
    {
      label: '弹幕密度', value: s.ecoDanmu, fallback: 50,
      levels: [
        '弹幕稀疏，全片仅零星飘过一两条',
        '弹幕正常，仅高能处出现短弹幕',
        '弹幕热闹，名场面打卡与空降党常见',
        '弹幕密集，高能处成片刷屏、关键帧字幕频繁',
        '弹幕爆棚，刷屏梗、空耳与护眼字幕铺满全屏',
      ],
    },
    {
      label: '对线/阴阳浓度', value: s.ecoSnark, fallback: 35,
      levels: [
        '评论区平和友善，以夸赞和真情实感为主',
        '偶有不同意见与轻微吐槽，不引战',
        '偶有争执，评论区出现反驳与轻度阴阳怪气',
        '对线偏多，楼中楼互撕、扣帽子与带节奏常见',
        '评论区火药味极重，激烈对线、引战、挂人与尖锐阴阳频出',
      ],
    },
    {
      label: '玩梗/整活浓度', value: s.ecoMeme, fallback: 50,
      levels: [
        '正经内容为主，几乎不玩梗',
        '玩梗适度，少量熟梗点缀',
        '整活偏多，二创梗与抽象玩梗互动常见',
        '整活明显，鬼畜空耳与脑洞改编频出',
        '整活拉满，全员抽象玩梗、鬼畜空耳刷屏不断',
      ],
    },
    {
      label: '色情度', value: s.ecoErotic ?? 25, fallback: 25,
      levels: [
        '纯正经内容，不出现成人或擦边导向',
        '正经为主，极少见轻微擦边',
        '正经与成人向并存，里区有稳定出片',
        '成人向分区活跃，首页明显混入里区推荐与露骨标题',
        '里区强势刷屏，封面、标题与弹幕直白露骨，尺度拉满',
      ],
    },
    {
      label: '肉欲度', value: s.ecoCarnal ?? 25, fallback: 25,
      levels: [
        '克制朴素，不刻意描写身材曲线或撩拨姿态',
        '偶有轻微肉感与氛围撩拨',
        '适度肉欲张力，出镜人物姿态与身材有明显撩拨感',
        '肉欲张力强烈，身材曲线、媚态与诱惑特写浓墨重彩',
        '肉欲氛围极致浓烈，大量贴身曲线、媚态挑逗与直白官能描写',
      ],
    },
    {
      label: '日常度', value: s.ecoDaily ?? 50, fallback: 50,
      levels: [
        '几乎无日常向，集中于高浓度强刺激内容',
        '强刺激为主，偶穿插少量日常',
        '日常向与强刺激内容均衡交替',
        '日常向占优，生活流 vlog、教程与碎碎念居多',
        '烟火气拉满，生活记录、美食教程与松弛日常占绝大多数',
      ],
    },
  ]);
  const block = s.blockWords && s.blockWords.length ? `\n- 屏蔽词回避：禁止出现「${s.blockWords.join('、')}」` : '';
  return base + block;
}
// 内置分区 + 玩家自定义分区合并（统一 {id,name,icon}）。
function allCats(): { id: string; name: string; icon: string }[] {
  return [...BILI_PARTITIONS, ...(getBiliSettings().customCats || [])];
}
// 分区铁律（分区刷新只出该分区；推荐则错开多分区）。返回 [给提示词的规则文字, 用于过滤/标注的分区名或'']。
// 追加该分区的玩家自定义引导提示词（catPrompts，按分区名索引），让"改设定不改主提示词"。
function partRuleFor(part: string): { rule: string; partName: string } {
  const def = allCats().find(p => p.id === part);
  if (!part || part === 'rec' || !def) {
    return { rule: '当前是「推荐」首页，分区要尽量错开（生活/游戏/知识/音乐/影视/鬼畜/美食/时尚/动画/科技…），让首页五花八门。', partName: '' };
  }
  const extra = (getBiliSettings().catPrompts || {})[def.name];
  const extraLine = extra && extra.trim() ? `\n· 本分区额外要求（玩家设定）：${extra.trim()}` : '';
  return { rule: `当前在「${def.name}」分区，这一屏的视频 **必须全部属于「${def.name}」分区**，partition 字段统一填「${def.name}」，不要混入别的分区。${extraLine}`, partName: def.name };
}

// ==================== 状态机（三栏 master-detail） ====================
type ViewState =
  | { name: 'feed'; part: string }          // 视频流（按分区/搜索）
  | { name: 'dynamic' }                      // 动态（关注流）
  | { name: 'fav' }                          // 我的收藏
  | { name: 'history' }                      // 观看历史
  | { name: 'me' }                           // 我的主页（投稿）
  | { name: 'video'; videoId: string }       // 播放页
  | { name: 'up'; up: string }               // UP 主主页
  | { name: 'settings' };
type InspectorState =
  | { kind: 'rank' }                         // 排行榜
  | { kind: 'related'; videoId: string }     // 相关推荐（播放页）
  | { kind: 'up'; up: string };              // UP 名片
type SheetState =
  | { kind: 'search' }
  | { kind: 'upload' }                       // 玩家投稿
  | { kind: 'persona' }                      // 指定角色开号
  | { kind: 'profileEdit' };

let _view: ViewState = { name: 'feed', part: 'rec' };
let _inspector: InspectorState = { kind: 'rank' };
let _sheet: SheetState | null = null;
let _setCat = 'context';
let _promptEditId: string | null = null;
let _searchQ = '';
// 自动触发：interval-toggle 回退（bili-store 无 autoEnabled）——记住上次非零间隔，开关切换时复用
let _lastAutoInterval = 20;
// 播放页弹幕飞过动画的喂帧节流（仅视觉）
const _liveDanmu: string[] = [];

function timeLabel(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}-${d.getDate()}`;
}

// __BILI_VIEWS__

// ---- 左侧导航栏（分区入口在中列顶部分段，导航放主功能） ----
function sidebarHtml(): string {
  const dynN = getDynamicVideos().length;
  const nav = (name: string, icon: string, label: string, on: boolean, badge = 0) =>
    `<button class="thw-nav${on ? ' thw-nav-on' : ''}" data-bili-go="${name}" type="button">
      <span class="thw-nav-ico">${iconHtml(icon)}</span><span class="thw-nav-lbl">${label}</span>
      ${badge > 0 ? `<span class="thw-nav-badge">${badge > 99 ? '99+' : badge}</span>` : ''}
    </button>`;
  return `<div class="thw-sidebar">
    <div class="thw-sidebar-brand">${iconHtml('fa-tv')} 哔哩</div>
    <nav class="thw-nav-list">
      ${nav('feed', 'fa-house', '首页', _view.name === 'feed')}
      ${nav('dynamic', 'fa-bolt', '动态', _view.name === 'dynamic', dynN)}
      ${nav('fav', 'fa-star', '收藏', _view.name === 'fav')}
      ${nav('history', 'fa-clock-rotate-left', '历史', _view.name === 'history')}
      ${nav('me', 'fa-user', '我的', _view.name === 'me' || _view.name === 'up')}
      ${nav('settings', 'fa-gear', '设置', _view.name === 'settings')}
    </nav>
    <button class="thw-btn-primary thw-fab" data-bili-upload type="button">${iconHtml('fa-upload')} 投稿</button>
  </div>`;
}

// ---- 视频卡（瀑布流） ----
function coverInner(v: BiliVideo): string {
  const safeCover = safeImgUrl(v.cover);
  const inner = safeCover
    ? `<img src="${escAttr(safeCover)}" alt="">`
    : `<span class="thw-bili-cover-ph thw-ed-host">${editorialCoverHtml({ title: v.title, desc: v.coverDesc || v.title, stamp: v.partition || '精选视频', sub: v.up ? `UP · ${v.up}` : undefined, seed: `${v.id}:${v.title}`, compact: true })}</span>`;
  const badges: string[] = [];
  if (v.isMine) badges.push(`<span class="thw-bili-cover-badge thw-bili-mine">我的</span>`);
  if (v.derivedFrom) badges.push(`<span class="thw-bili-cover-badge thw-bili-deriv">二创</span>`);
  return `${inner}${badges.length ? `<span class="thw-bili-cover-badges">${badges.join('')}</span>` : ''}<span class="thw-bili-dur">${esc(v.duration)}</span>`;
}
function videoCard(v: BiliVideo): string {
  return `<div class="thw-bili-card thw-card-hover thw-rise" data-bili-open="${escAttr(v.id)}">
    <div class="thw-bili-cover">${coverInner(v)}</div>
    <div class="thw-bili-cbody">
      <div class="thw-bili-ctitle">${esc(v.title)}</div>
      <div class="thw-bili-cmeta"><span class="thw-bili-up" data-bili-up="${escAttr(v.up)}">${iconHtml('fa-user')} ${esc(v.up)}</span></div>
      <div class="thw-bili-cmeta thw-bili-cstat">${iconHtml('fa-play')} ${esc(formatBiliViews(v.views))} · ${esc(v.partition)}${v.favorited ? ' · ' + iconHtml('fa-star') : ''}</div>
    </div>
    <button class="thw-iconbtn thw-iconbtn-danger thw-bili-cdel" data-bili-del="${escAttr(v.id)}" title="删除">${iconHtml('fa-trash')}</button>
  </div>`;
}
function feedSkeleton(n = 8): string {
  return `<div class="thw-bili-grid">${Array.from({ length: n }).map(() => `<div class="thw-bili-card"><div class="thw-skel" style="aspect-ratio:16/10;border-radius:12px"></div><div style="padding:9px 2px"><div class="thw-skel thw-skel-line" style="width:90%"></div><div class="thw-skel thw-skel-line" style="width:50%"></div></div></div>`).join('')}</div>`;
}
function emptyBlock(sub: string): string {
  return `<div class="thw-empty">${iconHtml('fa-clapperboard')}<div class="thw-empty-t">这里还是空的</div><div class="thw-empty-d">${esc(sub)}</div></div>`;
}

// ---- 中列：首页视频流（带分区分段） ----
function partsBar(active: string): string {
  return `<div class="thw-bili-parts">${allCats().map(p =>
    `<button class="thw-bili-part${active === p.id ? ' on' : ''}" data-bili-part="${escAttr(p.id)}" type="button">${iconHtml(p.icon)} ${esc(p.name)}</button>`).join('')}</div>`;
}
function feedHtml(part: string): string {
  let list = getVideos();
  const partDef = allCats().find(p => p.id === part);
  if (part !== 'rec' && partDef) list = list.filter(v => v.partition.includes(partDef.name) || v.partition === partDef.name);
  if (_searchQ) list = list.filter(v => v.title.includes(_searchQ) || v.up.includes(_searchQ) || v.partition.includes(_searchQ));
  const body = _feedBusy
    ? feedSkeleton()
    : (list.length
      ? `<div class="thw-bili-grid">${list.map(videoCard).join('')}</div>`
      : emptyBlock(_searchQ ? `没搜到「${_searchQ}」相关视频，换个词或点刷新让世界里的人上传。` : '点「刷新」让世界里的人上传一批视频。'));
  return `<div class="thw-content">
    <div class="thw-topbar">
      <div class="thw-bili-searchbox"><span class="thw-bili-searchico">${iconHtml('fa-magnifying-glass')}</span><input type="search" class="thw-input thw-bili-search-q" value="${escAttr(_searchQ)}" placeholder="搜视频 / UP主 / 分区…"></div>
      <span class="thw-topbar-spacer"></span>
      ${_searchQ ? `<button class="thw-btn thw-btn-mini" data-bili-search-clear type="button">${iconHtml('fa-xmark')} 清除</button>` : ''}
      <button class="thw-btn thw-btn-mini" data-bili-persona type="button" title="指定世界角色开通 B站账号投稿">${iconHtml('fa-user-plus')} 开号</button>
      <button class="thw-btn-primary thw-btn-mini" data-bili-refresh type="button" ${_busy ? 'disabled' : ''}>${_feedBusy ? iconHtml('fa-spinner') + ' 刷新中…' : iconHtml('fa-rotate') + (part === 'rec' ? ' 刷新' : ' 刷新本区')}</button>
    </div>
    ${partsBar(part)}
    <div class="thw-content-pad thw-bili-feed">${body}</div>
  </div>`;
}
function simpleListHtml(title: string, icon: string, list: BiliVideo[], emptySub: string, extraTop = ''): string {
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml(icon)} ${title}</span><span class="thw-topbar-spacer"></span>${extraTop}</div>
    <div class="thw-content-pad thw-bili-feed">${list.length ? `<div class="thw-bili-grid">${list.map(videoCard).join('')}</div>` : emptyBlock(emptySub)}</div>
  </div>`;
}
function dynamicHtml(): string {
  return simpleListHtml('关注动态', 'fa-bolt', getDynamicVideos(), '你还没关注 UP 主。点开视频里的 UP 名片关注，TA 的新视频会出现在这里。');
}
function favHtml(): string { return simpleListHtml('我的收藏', 'fa-star', getFavorites(), '在视频里点收藏，会出现在这里。'); }
function historyHtml(): string { return simpleListHtml('观看历史', 'fa-clock-rotate-left', getHistory(), '看过的视频会留在这里。'); }

// __BILI_VIEWS2__

// ---- 我的主页（个人资料 + 我关注的 UP + 我的投稿） ----
function meHtml(): string {
  const pf = getProfile();
  const mine = getMyVideos();
  const followed = getFollowedUps();
  const avUrl = safeCssUrl(pf.avatar);
  const av = avUrl
    ? `<span class="thw-bili-bigav" style="background-image:url('${avUrl}')"></span>`
    : `<span class="thw-bili-bigav thw-bili-bigav-txt">${esc((pf.nickname || '我').slice(0, 1))}</span>`;
  const bannerUrl = safeCssUrl(pf.banner);
  const banner = bannerUrl ? `background-image:url('${bannerUrl}')` : '';
  const followBlock = followed.length
    ? `<div class="thw-bili-folrow">${followed.map(u => `<div class="thw-bili-folcard" data-bili-up="${escAttr(u.name)}">
        <span class="thw-bili-folav">${safeImgUrl(u.avatar) ? `<img src="${escAttr(safeImgUrl(u.avatar))}" alt="">` : esc(u.name.slice(0, 1))}</span>
        <span class="thw-bili-folname">${esc(u.name)}</span>
        <span class="thw-bili-folfans">${esc(u.fans || '神秘')}</span>
        <button class="thw-bili-folunfol" data-bili-follow="${escAttr(u.name)}" type="button" title="取消关注">${iconHtml('fa-xmark')}</button>
      </div>`).join('')}</div>`
    : emptyBlock('你还没关注任何 UP。点开视频里的 UP 名片关注 TA。');
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-user')} 我的空间</span><span class="thw-topbar-spacer"></span>
      <button class="thw-btn thw-btn-mini" data-bili-persona type="button">${iconHtml('fa-user-plus')} 指定角色开号</button>
      <button class="thw-btn thw-btn-mini" data-bili-profile-edit type="button">${iconHtml('fa-pen')} 编辑资料</button>
      <button class="thw-btn-primary thw-btn-mini" data-bili-upload type="button">${iconHtml('fa-upload')} 投稿</button></div>
    <div class="thw-content-pad">
      <div class="thw-bili-space-head" style="${banner}">
        <div class="thw-bili-space-mask">
          ${av}
          <div class="thw-bili-space-info">
            <div class="thw-bili-space-name">${esc(pf.nickname || '我')} <span class="thw-tag">Lv.${pf.level}</span></div>
            <div class="thw-bili-space-bio">${esc(pf.bio || '这个人很神秘，什么都没写~')}</div>
            <div class="thw-bili-space-stat">${esc(pf.fans)} 粉丝 · ${followed.length} 关注 · ${mine.length} 投稿</div>
          </div>
        </div>
      </div>
      <div class="thw-sec-title" style="margin-top:6px">${iconHtml('fa-user-group')} 我关注的 UP ${followed.length}</div>
      ${followBlock}
      <div class="thw-sec-title" style="margin-top:6px">${iconHtml('fa-clapperboard')} 我的投稿 ${mine.length}</div>
      ${mine.length ? `<div class="thw-bili-grid">${mine.map(videoCard).join('')}</div>` : emptyBlock('点右上「投稿」发布你的第一个视频，世界会来围观。')}
    </div>
  </div>`;
}

// ---- UP 主主页 ----
function upHtml(name: string): string {
  const u = getUp(name);
  const vids = getVideosByUp(name);
  const followed = !!u?.followed;
  const avUrl = safeCssUrl(u?.avatar);
  const av = avUrl
    ? `<span class="thw-bili-bigav" style="background-image:url('${avUrl}')"></span>`
    : `<span class="thw-bili-bigav thw-bili-bigav-txt">${esc(name.slice(0, 1))}</span>`;
  return `<div class="thw-content">
    <div class="thw-topbar"><button class="thw-iconbtn" data-bili-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">UP 主页</span></div>
    <div class="thw-content-pad">
      <div class="thw-bili-space-head">
        <div class="thw-bili-space-mask">
          ${av}
          <div class="thw-bili-space-info">
            <div class="thw-bili-space-name">${esc(name)}${u?.identity ? ` <span class="thw-tag">${iconHtml('fa-id-badge')} 真实身份</span>` : ''}</div>
            ${u?.identity ? `<div class="thw-bili-space-identity">${iconHtml('fa-circle-info')} 这个号其实是：${esc(u.identity)}</div>` : ''}
            <div class="thw-bili-space-bio">${esc(u?.bio || '这个 UP 很神秘~')}</div>
            <div class="thw-bili-space-stat">${esc(u?.fans || '神秘')} 粉丝 · ${vids.length} 投稿</div>
          </div>
          <button class="thw-btn-primary${followed ? ' thw-bili-following' : ''}" data-bili-follow="${escAttr(name)}" type="button">${followed ? iconHtml('fa-check') + ' 已关注' : iconHtml('fa-user-plus') + ' 关注'}</button>
        </div>
      </div>
      <div class="thw-sec-title" style="margin-top:6px">${iconHtml('fa-clapperboard')} TA 的投稿 ${vids.length}</div>
      ${vids.length ? `<div class="thw-bili-grid">${vids.map(videoCard).join('')}</div>` : emptyBlock('TA 还没有公开的投稿。')}
    </div>
  </div>`;
}

// ---- 播放页（中列） ----
function videoHtml(id: string): string {
  const v = getVideo(id);
  if (!v) return `<div class="thw-content"><div class="thw-topbar"><button class="thw-iconbtn" data-bili-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">视频不存在</span></div></div>`;
  const danmuStrip = v.danmus.length
    ? `<div class="thw-bili-danmu-strip">${v.danmus.slice(-22).map((d, i) => `<span class="thw-bili-danmu" style="top:${(i % 9) * 11 + 4}%;animation-delay:${(i % 6) * 0.5}s">${esc(d.text)}</span>`).join('')}</div>`
    : '';
  const coverUrl = safeCssUrl(v.cover);
  const player = coverUrl
    ? `<div class="thw-bili-player" style="background-image:url('${coverUrl}')">${danmuStrip}<span class="thw-bili-player-play">${iconHtml('fa-play')}</span></div>`
    : `<div class="thw-bili-player">${danmuStrip}<span class="thw-bili-player-ph">${iconHtml('fa-play')}</span>${v.coverDesc ? `<span class="thw-bili-player-desc">${esc(v.coverDesc)}</span>` : ''}</div>`;
  const tripled = v.liked && v.coined && v.favorited;
  const ops = `<div class="thw-bili-ops">
    <button class="thw-bili-op${v.liked ? ' on' : ''}" data-bili-like="${escAttr(v.id)}" type="button">${iconHtml('fa-thumbs-up')}<span>${v.liked ? '已赞' : '点赞'}</span></button>
    <button class="thw-bili-op${v.coined ? ' on' : ''}" data-bili-coin="${escAttr(v.id)}" type="button">${iconHtml('fa-coins')}<span>${v.coined ? '已投' : '投币'}</span></button>
    <button class="thw-bili-op${v.favorited ? ' on' : ''}" data-bili-fav="${escAttr(v.id)}" type="button">${iconHtml('fa-star')}<span>${v.favorited ? '已藏' : '收藏'}</span></button>
    <button class="thw-bili-op thw-bili-op-triple${tripled ? ' on' : ''}" data-bili-triple="${escAttr(v.id)}" type="button">${iconHtml('fa-fire')}<span>一键三连</span></button>
    <button class="thw-bili-op" data-bili-charge="${escAttr(v.id)}" type="button">${iconHtml('fa-bolt')}<span>充电</span></button>
    <button class="thw-bili-op" data-bili-inject="${escAttr(v.id)}" type="button" title="带回主聊（遵循注入台默认去向）">${iconHtml('fa-syringe')}<span>带回主聊</span></button>
  </div>`;
  const comments = v.comments.length
    ? v.comments.map(c => `<div class="thw-bili-cmt${c.replyTo ? ' is-reply' : ''}">
        <span class="thw-bili-cmt-av">${esc((c.author || '?').slice(0, 1))}</span>
        <div class="thw-bili-cmt-body">
          <div class="thw-bili-cmt-name">${esc(c.author)}${c.replyTo ? ` <em>${iconHtml('fa-reply')} ${esc(c.replyTo)}</em>` : ''}</div>
          <div class="thw-bili-cmt-text">${esc(c.content)}</div>
          <div class="thw-bili-cmt-meta" style="display:flex;align-items:center;gap:10px">
            <button class="thw-iconbtn" data-bili-cmt-like="${escAttr(v.id)}|${escAttr(c.id)}" type="button" title="赞评论" style="font-size:11px;padding:1px 6px">${iconHtml('fa-thumbs-up')} ${c.likes}</button>
            <button class="thw-iconbtn" data-bili-cmt-reply="${escAttr(v.id)}|${escAttr(c.author)}" type="button" title="回复评论" style="font-size:11px;padding:1px 6px">${iconHtml('fa-reply')} 回复</button>
            <button class="thw-iconbtn" data-bili-cmt-del="${escAttr(v.id)}|${escAttr(c.id)}" type="button" title="删除评论" style="font-size:11px;padding:1px 6px">${iconHtml('fa-trash')}</button>
          </div>
        </div>
      </div>`).join('')
    : `<div class="thw-empty-d" style="padding:14px">还没有评论，下面点「生成」或自己发一条让评论区热闹起来。</div>`;
  const shareForumBtn = `<button class="thw-btn thw-btn-mini" data-bili-share-forum="${escAttr(v.id)}" type="button" title="一键转帖到世界论坛引发热议">${iconHtml('fa-share-nodes')} 转到论坛</button>`;
  const derivBtn = (getBiliSettings().derivativeOn && v.detailLoaded && !v.isMine)
    ? `<button class="thw-btn thw-btn-mini" data-bili-deriv="${escAttr(v.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-face-grin-wide')} 看二创/鬼畜</button>${shareForumBtn}` : shareForumBtn;
  return `<div class="thw-content thw-bili-vcontent">
    <div class="thw-topbar"><button class="thw-iconbtn" data-bili-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">正在观看</span></div>
    <div class="thw-content-pad thw-bili-vscroll">
      ${player}
      <div class="thw-bili-vtitle">${esc(v.title)}${v.derivedFrom ? ` <span class="thw-tag">二创·源自《${esc(v.derivedFrom)}》</span>` : ''}</div>
      <div class="thw-bili-vmeta">${iconHtml('fa-play')} ${esc(formatBiliViews(v.views))} · ${esc(v.duration)} · ${esc(v.partition)} · ${timeLabel(v.ts)}</div>
      <div class="thw-bili-upcard" data-bili-up="${escAttr(v.up)}">
        <span class="thw-bili-upcard-av">${esc(v.up.slice(0, 1))}</span>
        <div class="thw-bili-upcard-mid"><b>${esc(v.up)}</b><small>${esc(getUp(v.up)?.fans || '神秘')} 粉丝</small></div>
        <button class="thw-iconbtn" data-bili-urge="${escAttr(v.up)}" type="button" title="催更（让 UP 下场回应）" ${_busy ? 'disabled' : ''}>${iconHtml('fa-bullhorn')}</button>
        <button class="thw-btn thw-btn-mini${getUp(v.up)?.followed ? ' thw-bili-following' : ''}" data-bili-follow="${escAttr(v.up)}" type="button">${getUp(v.up)?.followed ? '已关注' : '+ 关注'}</button>
      </div>
      ${ops}
      ${v.desc
        ? `<div class="thw-bili-vdesc">${esc(v.desc).replace(/\n/g, '<br>')}</div>`
        : `<div class="thw-bili-vgen"><button class="thw-btn-primary" data-bili-gen="${escAttr(v.id)}" type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') + ' 生成中…' : iconHtml('fa-wand-magic-sparkles') + ' 生成视频内容+弹幕+评论'}</button></div>`}
      <div class="thw-bili-cmts">
        <div class="thw-bili-cmts-head">${iconHtml('fa-comment-dots')} 评论 ${v.comments.length}
          ${v.detailLoaded ? `<button class="thw-btn thw-btn-mini" data-bili-gen="${escAttr(v.id)}" type="button">${iconHtml('fa-rotate')} 重生成</button>` : ''}
          ${derivBtn}</div>
        ${comments}
      </div>
    </div>
    <div class="thw-bili-vbar">
      <input type="text" class="thw-input thw-bili-danmu-in" placeholder="发个弹幕飞过去…">
      <button class="thw-iconbtn" data-bili-send-danmu="${escAttr(v.id)}" title="发弹幕">${iconHtml('fa-paper-plane')}</button>
      <input type="text" class="thw-input thw-bili-cmt-in" placeholder="发条评论…">
      <button class="thw-btn-primary thw-btn-mini" data-bili-send-cmt="${escAttr(v.id)}" type="button">评论</button>
    </div>
  </div>`;
}

// __BILI_INSPECTOR__

function inspectorHtml(): string {
  if (_inspector.kind === 'up') {
    const name = _inspector.up;
    const u = getUp(name);
    const vids = getVideosByUp(name);
    return `<div class="thw-inspector">
      <div class="thw-inspector-head"><button class="thw-iconbtn" data-bili-insp-rank type="button" title="返回排行">${iconHtml('fa-arrow-left')}</button><span class="thw-inspector-title">${iconHtml('fa-user')} UP 名片</span></div>
      <div class="thw-bili-upmini">
        <span class="thw-bili-upmini-av">${esc(name.slice(0, 1))}</span>
        <div class="thw-bili-upmini-name">${esc(name)}</div>
        ${u?.identity ? `<div class="thw-bili-upmini-identity">${iconHtml('fa-id-badge')} ${esc(u.identity)}</div>` : ''}
        <div class="thw-bili-upmini-fans">${esc(u?.fans || '神秘')} 粉丝 · ${vids.length} 投稿</div>
        <div class="thw-bili-upmini-bio">${esc(u?.bio || '这个 UP 很神秘~')}</div>
        <button class="thw-btn-primary thw-btn-mini${u?.followed ? ' thw-bili-following' : ''}" data-bili-follow="${escAttr(name)}" type="button">${u?.followed ? '已关注' : '+ 关注'}</button>
        <button class="thw-btn thw-btn-mini" data-bili-urge="${escAttr(name)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-bullhorn')} 催更</button>
        <button class="thw-btn thw-btn-mini" data-bili-up="${escAttr(name)}" type="button">${iconHtml('fa-id-card')} 进 TA 的主页</button>
      </div>
      <div class="thw-inspector-title" style="font-size:12px;margin-top:6px">TA 的视频</div>
      ${vids.slice(0, 6).map(v => `<button class="thw-bili-rank-row" data-bili-open="${escAttr(v.id)}" type="button"><span class="thw-bili-rank-t">${esc(v.title)}</span><span class="thw-bili-rank-v">${iconHtml('fa-play')} ${esc(formatBiliViews(v.views))}</span></button>`).join('') || `<div class="thw-empty-d" style="padding:10px">暂无</div>`}
    </div>`;
  }
  if (_inspector.kind === 'related') {
    const v = getVideo(_inspector.videoId);
    let rel: BiliVideo[] = [];
    if (v) {
      rel = getVideos().filter(x => x.id !== v.id && (x.partition === v.partition || x.up === v.up || x.derivedFrom === v.title)).slice(0, 8);
      if (rel.length < 4) rel = rel.concat(getVideos().filter(x => x.id !== v.id && !rel.includes(x)).slice(0, 8 - rel.length));
    }
    return `<div class="thw-inspector">
      <div class="thw-inspector-head"><span class="thw-inspector-title">${iconHtml('fa-list')} 相关推荐</span>
        <button class="thw-iconbtn" data-bili-insp-rank type="button" title="排行榜">${iconHtml('fa-fire')}</button></div>
      ${rel.length ? rel.map(r => `<button class="thw-bili-rel" data-bili-open="${escAttr(r.id)}" type="button">
        <span class="thw-bili-rel-cover">${safeImgUrl(r.cover) ? `<img src="${escAttr(safeImgUrl(r.cover))}" alt="">` : iconHtml('fa-play')}<span class="thw-bili-rel-dur">${esc(r.duration)}</span></span>
        <span class="thw-bili-rel-mid"><span class="thw-bili-rel-t">${esc(r.title)}</span><span class="thw-bili-rel-up">${esc(r.up)} · ${esc(formatBiliViews(r.views))}</span></span>
      </button>`).join('') : `<div class="thw-inspector-empty">${iconHtml('fa-list')}<div>暂无相关视频</div></div>`}
    </div>`;
  }
  // 默认：排行榜（在分区 feed 里时只统计该分区＝分区排行榜；推荐/其他视图＝全站）
  const curPart = _view.name === 'feed' ? _view.part : 'rec';
  const rankPart = curPart !== 'rec' ? (allCats().find(c => c.id === curPart)?.name) : undefined;
  const rank = getRanking(12, rankPart);
  return `<div class="thw-inspector">
    <div class="thw-inspector-head"><span class="thw-inspector-title">${iconHtml('fa-fire')} ${rankPart ? esc(rankPart) + '分区榜' : '全站排行榜'}</span></div>
    ${rank.length ? rank.map((v, i) => `<button class="thw-bili-rank-row" data-bili-open="${escAttr(v.id)}" type="button">
      <span class="thw-bili-rank-no${i < 3 ? ' top' : ''}">${i + 1}</span>
      <span class="thw-bili-rank-t">${esc(v.title)}</span>
      <span class="thw-bili-rank-v">${iconHtml('fa-play')} ${esc(formatBiliViews(v.views))}</span>
    </button>`).join('') : `<div class="thw-inspector-empty">${iconHtml('fa-fire')}<div>还没有视频</div><div class="thw-empty-d">刷新首页让世界上传视频，排行榜会自动汇总。</div></div>`}
  </div>`;
}

// __BILI_SETTINGS__

// 统一设置骨架——声明段（内部 cat id 保留既有，排序/命名/图标由 scaffold 规范化）。
const SET_CATS: ScaffoldCatDef[] = [
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  'auto',
  { id: 'play', icon: 'fa-tv', label: '分区与播放' },
  'prompts',
  'api',
  'eco',
  { id: 'data', canon: 'data' },
];
function sliderRow(label: string, hint: string, cls: string, val: number): string {
  const v = normEco(val);
  return `<div class="thw-field"><div class="thw-flabel">${label} <span class="thw-bili-eco-val" data-eco-for="${cls}">${ecoValueText(v)}</span><small>${hint}</small></div>
    <input type="range" min="0" max="100" step="5" class="thw-range ${cls}" value="${v}"></div>`;
}
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
// 分类管理（内置+自定义统一编辑引导提示词；自定义可增删）。
function catManagerHtml(): string {
  const s = getBiliSettings();
  const cps = s.catPrompts || {};
  const builtinRows = BILI_PARTITIONS.filter(p => p.id !== 'rec').map(p => `
    <div class="thw-bili-catrow" data-catwrap="${escAttr(p.name)}">
      <div class="thw-bili-catname">${iconHtml(p.icon)} ${esc(p.name)}<span class="thw-tag">内置</span></div>
      <textarea class="thw-textarea th-bili-catprompt" data-cat-name="${escAttr(p.name)}" rows="2" placeholder="该分区刷新时的额外引导（留空=只按分区铁律）">${esc(cps[p.name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:bili:' + p.name, { name: `B站「${p.name}」分区引导`, desc: '刷新本分区视频时追加的额外引导提示词', vars: [] })}
      ${catWbBindHtml('bili', p.name)}
    </div>`).join('');
  const customRows = (s.customCats || []).map(c => `
    <div class="thw-bili-catrow" data-catwrap="${escAttr(c.name)}">
      <div class="thw-bili-catname">${iconHtml(c.icon || 'fa-hashtag')} ${esc(c.name)}<span class="thw-tag">自定义</span>
        <button class="thw-iconbtn thw-iconbtn-danger thw-bili-catdel" data-cat-del="${escAttr(c.id)}" type="button" title="删除分类">${iconHtml('fa-trash')}</button></div>
      <textarea class="thw-textarea th-bili-catprompt" data-cat-name="${escAttr(c.name)}" rows="2" placeholder="该分区刷新时的额外引导（如：只出修仙翻车向的整活视频）">${esc(cps[c.name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:bili:' + c.name, { name: `B站「${c.name}」分区引导`, desc: '刷新本分区视频时追加的额外引导提示词', vars: [] })}
      ${catWbBindHtml('bili', c.name)}
    </div>`).join('');
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-layer-group')} 分类管理 / 每分区提示词</span></div>
    <div class="thw-set-hint">给每个分区单独写「这个区刷新时要什么」，注入该分区的生成（推荐页不受影响）。自定义分类会出现在首页分区栏。改设定不改主提示词。</div>
    <div class="thw-bili-cataddrow">
      <input type="text" class="thw-input th-bili-catadd-name" placeholder="新分类名（如：修仙翻车）" maxlength="8">
      <button class="thw-btn-primary thw-btn-mini" data-bili-catadd type="button">${iconHtml('fa-plus')} 添加分类</button>
    </div>
    ${customRows}
    <div class="thw-set-hint" style="margin-top:10px">内置分区（也可写引导）：</div>
    ${builtinRows}
  </div>`;
}
function settingsHtml(): string {
  return scaffoldViewHtml({
    attrPrefix: 'bili', title: 'B站设置', titleIcon: 'fa-gear',
    cats: normalizeScaffoldCats(SET_CATS), active: _setCat,
    detailHtml: settingsDetailHtml(), rootClass: 'thw-bili-settings',
  });
}
function settingsDetailHtml(): string {
  const s = getBiliSettings();
  if (_setCat === 'context') {
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</span></div>
      ${switchRow('参考最近正文', '生成视频/弹幕时读取最近几楼酒馆正文，让内容贴合当前剧情', 'th-bili-cfg-floors', s.useFloors)}
      <div class="thw-field"><div class="thw-flabel">读取楼层数<small>参考最近几楼正文</small></div>
        <input type="number" min="0" max="30" class="thw-input th-bili-cfg-floorcount" value="${s.floorCount}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（条目 → B站）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（生成视频/弹幕/评论时作为上下文注入），可跨多本书混选；已选条目在上方桶外管理。' : '当前环境无世界书接口。'}</div>
      <div class="thw-bili-wbpick" data-bili-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>
      ${switchRow('启用同步', '总开关：关闭后任何「同步到世界书」都不会发生', 'th-bili-cfg-sync', s.syncEnabled)}
      ${injectPlanPanelHtml('bili')}
    </div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么、各自批量额度，省 token。</div>
      ${apiPlanPanelHtml('bili')}
    </div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('bili');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-bili-pl-row" data-bili-pl-edit="${escAttr(t.id)}" type="button">
      <span class="thw-bili-pl-mid"><span class="thw-bili-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-bili-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-bili-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项 · 破限词已置顶，点开就地编辑。改提示词不必改世界书，提示词已通用化读绑定世界书。</div>
      ${rows}</div>`;
  }
  if (_setCat === 'eco') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-fire')} B站生态浓度</span></div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对视频流、演播正文、弹幕、评论、催更与二创全部实时生效。</div>
      ${sliderRow('出片活跃度', '低=零星老UP更新 · 高=热门事件全民二创爆发', 'th-bili-eco-act', s.ecoActivity)}
      ${sliderRow('弹幕密度', '低=稀疏零星 · 高=高能刷屏护眼字幕满屏', 'th-bili-eco-danmu', s.ecoDanmu)}
      ${sliderRow('对线/阴阳浓度', '低=平和友善 · 高=激烈对线引战与阴阳频出', 'th-bili-eco-snark', s.ecoSnark)}
      ${sliderRow('玩梗/整活浓度', '低=正经内容 · 高=鬼畜空耳抽象玩梗拉满', 'th-bili-eco-meme', s.ecoMeme)}
      ${sliderRow('色情度', '低=纯正经分区 · 高=里区推荐与露骨内容刷屏', 'th-bili-eco-erotic', s.ecoErotic ?? 25)}
      ${sliderRow('肉欲度', '低=克制朴素 · 高=身材曲线与撩拨诱惑拉满', 'th-bili-eco-carnal', s.ecoCarnal ?? 25)}
      ${sliderRow('日常度', '低=强刺激主导 · 高=生活流vlog与松弛烟火气', 'th-bili-eco-daily', s.ecoDaily ?? 50)}
      <div class="thw-field"><div class="thw-flabel">屏蔽词<small>生成时回避这些词，逗号/空格分隔</small></div>
        <input type="text" class="thw-input th-bili-eco-block" value="${escAttr((s.blockWords || []).join(' '))}" placeholder="如：剧透 引战"></div>
    </div>`;
  }
  if (_setCat === 'play') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-tv')} 分区与播放</span></div>
      <div class="thw-field"><div class="thw-flabel">分区偏好<small>刷新时偏向某分区（留空=不限）</small></div>
        <input type="text" class="thw-input th-bili-cfg-partition" value="${escAttr(s.partitionPref)}" placeholder="如 游戏/知识/生活"></div>
      <div class="thw-field"><div class="thw-flabel">默认清晰度<small>仅作界面文字档</small></div>
        <input type="text" class="thw-input th-bili-cfg-quality" value="${escAttr(s.quality)}" placeholder="高清"></div>
      ${switchRow('详情带弹幕', '点开视频时一并生成飞过的弹幕', 'th-bili-cfg-danmu', s.danmuOn)}
      ${switchRow('二创/鬼畜衍生链', '热门视频可衍生鬼畜/切片/reaction 等二创视频', 'th-bili-cfg-deriv', s.derivativeOn)}
    </div>
    ${catManagerHtml()}`;
  }
  if (_setCat === 'auto') {
    const curFloor = getTavernFloorCount();
    const autoOn = s.autoInterval > 0;
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bolt')} 楼层自动触发</span></div>
      ${switchRow('启用自动触发', '正文每推进设定楼数，自动刷新', 'th-bili-cfg-auto-on', autoOn)}
      ${autoOn ? `<div class="thw-field"><div class="thw-flabel">每隔 N 楼（仅启用时生效）<small>正文每推进 N 楼自动刷一批新视频</small></div>
        <input type="number" min="1" max="200" class="thw-input th-bili-cfg-auto" value="${s.autoInterval}"></div>` : ''}
      <div class="thw-set-hint">楼层＝正文总消息数。当前约 ${curFloor} 层，上次记录 ${s.lastFloor} 层。</div>
      <button class="thw-btn thw-btn-mini" data-bili-sync-floor type="button">${iconHtml('fa-rotate')} 修正记录楼层为当前</button>
    </div>`;
  }
  // data: 记忆 + 同步 + 数据管理（合并）
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-brain')} 会话记忆</span></div>
      ${switchRow('启用会话记忆', '关闭后不读写 B站会话记忆（生成将不带历史摘要上下文）', 'th-bili-cfg-mem', s.memoryEnabled)}
      <button class="thw-btn" data-bili-set-memory type="button" ${s.memoryEnabled ? '' : 'disabled'}>${iconHtml('fa-brain')} 查看/编辑 B站会话记忆</button></div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 本 app 记忆总结设置</span></div>
      ${appMemPanelHtml('bili')}</div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-database')} 数据管理</span></div>
      <div class="thw-set-hint">清空会移除全部视频、收藏与历史，保留个人资料与设置偏好。</div>
      <button class="thw-btn thw-btn-danger" data-bili-clear type="button">${iconHtml('fa-trash')} 清空 B站数据</button>
    </div>`;
}

// __BILI_SHEETS__

function uploadInnerHtml(): string {
  const pf = getProfile();
  return `<div class="thw-wb-form">
    <div class="thw-set-hint">以「${esc(pf.nickname || '我')}」的身份投稿一个视频。发布后世界会来刷弹幕、发评论围观（可在 API 设置里关「内容回响」）。</div>
    <label class="thw-field"><div class="thw-flabel">标题</div><input type="text" class="thw-input th-bili-up-title" placeholder="给视频起个有钩子的标题…"></label>
    <div class="thw-wb-form-2">
      <label class="thw-field"><div class="thw-flabel">分区</div><input type="text" class="thw-input th-bili-up-part" placeholder="生活" value="生活"></label>
      <label class="thw-field"><div class="thw-flabel">时长</div><input type="text" class="thw-input th-bili-up-dur" placeholder="08:12" value="08:12"></label>
    </div>
    <label class="thw-field"><div class="thw-flabel">简介 / 视频内容</div><textarea class="thw-textarea th-bili-up-desc" rows="4" placeholder="这个视频里你拍了什么…"></textarea></label>
    <label class="thw-field"><div class="thw-flabel">封面（可空，图片 URL）</div>
      <div class="thw-bili-upload-row"><input type="text" class="thw-input th-bili-up-cover" placeholder="封面图 URL（留空用占位）"><button class="thw-btn thw-btn-mini" data-bili-pick-cover type="button">${iconHtml('fa-image')} 选图</button></div></label>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-bili-up-submit type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-upload')} 发布投稿</button></div>
  </div>`;
}
function personaInnerHtml(): string {
  const contacts = getContacts().filter(c => !c.isUser);
  const opts = contacts.length
    ? contacts.map(c => `<option value="${escAttr(c.id)}">${esc(c.name)}</option>`).join('')
    : '<option value="">（暂无具名角色）</option>';
  return `<div class="thw-wb-form">
    <div class="thw-set-hint">指定世界里的一个角色「开通 B站账号」并发首作。AI 会贴死 TA 的人设生成一条投稿。</div>
    <label class="thw-field"><div class="thw-flabel">选择角色</div><select class="thw-select th-bili-persona-id">${opts}</select></label>
    <label class="thw-field"><div class="thw-flabel">投稿方向（给 AI 的提示，可空）</div><textarea class="thw-textarea th-bili-persona-topic" rows="2" placeholder="如：教大家炼丹 / 整活鬼畜 / 深夜 emo vlog…"></textarea></label>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-bili-persona-submit type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-user-plus')} 让 TA 开号投稿</button></div>
  </div>`;
}
function profileEditInnerHtml(): string {
  const pf = getProfile();
  return `<div class="thw-wb-form">
    <label class="thw-field"><div class="thw-flabel">头像（URL，可空）</div>
      <div class="thw-bili-upload-row"><input type="text" class="thw-input th-bili-pe-avatar" value="${escAttr(pf.avatar || '')}" placeholder="头像 URL"><button class="thw-btn thw-btn-mini" data-bili-pick-avatar type="button">${iconHtml('fa-image')} 选图</button></div></label>
    <label class="thw-field"><div class="thw-flabel">主页背景（URL，可空）</div>
      <div class="thw-bili-upload-row"><input type="text" class="thw-input th-bili-pe-banner" value="${escAttr(pf.banner || '')}" placeholder="背景图 URL"><button class="thw-btn thw-btn-mini" data-bili-pick-banner type="button">${iconHtml('fa-image')} 选图</button></div></label>
    <label class="thw-field"><div class="thw-flabel">昵称</div><input type="text" class="thw-input th-bili-pe-name" value="${escAttr(pf.nickname || '')}" maxlength="20" placeholder="你的 B站昵称"></label>
    <label class="thw-field"><div class="thw-flabel">签名</div><textarea class="thw-textarea th-bili-pe-bio" rows="2" placeholder="一句话签名">${esc(pf.bio || '')}</textarea></label>
    <div class="thw-wb-form-2">
      <label class="thw-field"><div class="thw-flabel">等级 Lv.</div><input type="number" class="thw-input th-bili-pe-level" value="${pf.level}" min="1" max="6"></label>
      <label class="thw-field"><div class="thw-flabel">粉丝数</div><input type="text" class="thw-input th-bili-pe-fans" value="${escAttr(pf.fans)}" placeholder="如 1.2万"></label>
      <label class="thw-field"><div class="thw-flabel">关注数</div><input type="number" class="thw-input th-bili-pe-following" value="${pf.following}" min="0"></label>
    </div>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-bili-pe-save type="button">${iconHtml('fa-check')} 保存资料</button></div>
  </div>`;
}
function searchInnerHtml(): string {
  return `<div class="thw-wb-form">
    <label class="thw-field"><div class="thw-flabel">搜什么</div><input type="text" class="thw-input th-bili-search-modal" placeholder="如：猫 / 修仙翻车 / 深夜美食" value="${escAttr(_searchQ)}"></label>
    <div class="thw-set-hint">先在已有视频里过滤；点「搜索生成」让世界按搜索词新拍一批。</div>
    <div class="thw-wb-form-actions"><button class="thw-btn" data-bili-search-filter type="button">${iconHtml('fa-magnifying-glass')} 仅过滤现有</button><button class="thw-btn-primary" data-bili-search-go type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-wand-magic-sparkles')} 搜索生成</button></div>
  </div>`;
}
function sheetHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet.kind === 'search') { title = '搜索视频'; inner = searchInnerHtml(); }
  else if (_sheet.kind === 'upload') { title = '投稿'; inner = uploadInnerHtml(); }
  else if (_sheet.kind === 'persona') { title = '指定角色开号'; inner = personaInnerHtml(); }
  else if (_sheet.kind === 'profileEdit') { title = '编辑个人资料'; inner = profileEditInnerHtml(); }
  return `<div class="thw-wb-sheet-mask" data-bili-sheet-close>
    <div class="thw-card thw-wb-sheet" data-bili-sheet-body>
      <div class="thw-wb-sheet-head"><span>${title}</span><button class="thw-iconbtn" data-bili-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content">${inner}</div>
    </div>
  </div>`;
}
function promptSheetHtml(): string {
  if (!_promptEditId) return '';
  const tpl = listPromptTemplates('bili').find(t => t.id === _promptEditId);
  const varsHtml = (tpl?.vars || []).map(v => `<code>{{${esc(v.key)}}}</code> ${esc(v.desc)}`).join('　');
  return `<div class="thw-wb-sheet-mask" data-bili-prompt-close>
    <div class="thw-card thw-wb-sheet thw-wb-sheet-lg" data-bili-sheet-body>
      <div class="thw-wb-sheet-head"><span>${iconHtml('fa-feather')} ${esc(tpl?.name || '编辑提示词')}</span><button class="thw-iconbtn" data-bili-prompt-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content"><div class="thw-wb-form">
        <div class="thw-set-hint">${esc(tpl?.desc || '')}</div>
        ${varsHtml ? `<div class="thw-wb-prompt-vars">可用占位符：${varsHtml}</div>` : ''}
        <textarea class="thw-textarea th-bili-prompt-text" rows="12">${esc(getPromptText(_promptEditId))}</textarea>
        ${promptWbBindHtml(_promptEditId)}
        ${aiPromptEditorHtml(_promptEditId)}
        <div class="thw-wb-form-actions">
          <button class="thw-btn" data-bili-prompt-reset="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-rotate-left')} 恢复默认</button>
          <button class="thw-btn-primary" data-bili-prompt-save="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-check')} 保存</button>
        </div>
      </div></div>
    </div>
  </div>`;
}

// __BILI_RENDER__

function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('bili', { view: _view, sheet: _sheet?.kind });
  let content: string;
  if (_view.name === 'settings') content = settingsHtml();
  else if (_view.name === 'video') content = videoHtml(_view.videoId);
  else if (_view.name === 'up') content = upHtml(_view.up);
  else if (_view.name === 'me') content = meHtml();
  else if (_view.name === 'dynamic') content = dynamicHtml();
  else if (_view.name === 'fav') content = favHtml();
  else if (_view.name === 'history') content = historyHtml();
  else content = feedHtml(_view.part);
  // 设置页自带左右分栏，不显示右侧 inspector；其余主视图带 inspector。
  const showInspector = _view.name !== 'settings';
  root.innerHTML = `<div class="thw-app thw-bili-app2">
    <div class="thw-body">${sidebarHtml()}${content}${showInspector ? inspectorHtml() : ''}</div>
    ${sheetHtml()}${promptSheetHtml()}
  </div>`;
  // 世界书条目复选器（设置→上下文）渲染后绑定
  if (_view.name === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-bili-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getBiliSettings().worldbookEntryKeys || [], (keys) => updateBiliSettings({ worldbookEntryKeys: keys }));
  }
  // 分区管理里各分区绑世界书复选器
  if (_view.name === 'settings' && _setCat === 'play') {
    const scope = (root.querySelector('.thw-set2-detail') || root.querySelector('.thw-bili-set-detail')) as HTMLElement | null;
    if (scope) bindCatWbHost(scope);
  }
  // 提示词编辑浮层里的「绑定世界书条目」复选器渲染后绑定
  if (_promptEditId) {
    const sheet = root.querySelector('[data-bili-sheet-body]') as HTMLElement | null;
    if (sheet) bindPromptWbHost(sheet);
  }
}
function go(v: ViewState): void { _view = v; _sheet = null; render(); }
function openSheet(s: SheetState): void { _sheet = s; render(); }
function closeSheet(): void { _sheet = null; render(); }
function inspect(i: InspectorState): void { _inspector = i; render(); }

// ==================== AI 生成 ====================
async function genFeed(query = '', opts: { part?: string; mode?: 'incremental' | 'overwrite' } = {}): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('bili', 'feed')) { thToast('「视频流」生成已在 API 设置中关闭', 'warn'); return false; }
  const part = opts.part ?? (_view.name === 'feed' ? _view.part : 'rec');
  const { rule, partName } = partRuleFor(part);
  _busy = true; _feedBusy = true; render();
  try {
    const count = planCount('bili', 'feedCount');
    const s = getBiliSettings();
    // 该分区绑定的世界书条目（如设定指南）→ 拼进分区铁律一并喂给生成
    let catWb = '';
    if (partName) { try { catWb = await buildCatWbContext('bili', partName); } catch (e) { void e; } }
    const ruleFull = rule + (catWb ? `\n【「${partName}」绑定的设定来源（务必据此发挥）】\n${catWb}` : '');
    const dir = [
      query.trim() ? `玩家在搜索「${query.trim()}」，生成的视频要尽量贴合这个搜索词。` : (partName ? `玩家正在「${partName}」分区里刷新。` : '首页推荐，自由发挥、分区多样。'),
      s.partitionPref.trim() && !partName ? `玩家偏好「${s.partitionPref.trim()}」分区，可适当多给这类，但仍保留多样性。` : '',
    ].filter(Boolean).join(' ');
    const system = getPromptText('bili.feed')
      .replace('{{cast}}', castBlock())
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{query}}', dir)
      .replace('{{partRule}}', ruleFull)
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(count));
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: biliJailbreak(), user: '请生成视频列表。', shouldStream: false, promptId: 'bili.feed' });
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      const videos = arr.map((x: any) => ({
        title: String(x.title || '').trim(), up: String(x.up || '路人up').trim(),
        duration: String(x.duration || '00:00'), views: String(x.views || '0'),
        // 分区刷新时锁死分区名，防 AI 跑偏导致过滤后看不到
        partition: partName || String(x.partition || '综合'), coverTag: x.coverTag ? String(x.coverTag) : undefined,
        coverDesc: x.coverDesc ? String(x.coverDesc).trim() : undefined,
      }));
      // 先完成解析与映射，再覆盖本区路人视频；保留原有投稿/收藏/三连保护范围。
      if (opts.mode === 'overwrite') clearFeedVideos(query.trim() ? '' : (partName || undefined));
      const added = addVideos(videos);
      thToast(`${opts.mode === 'overwrite' ? '覆盖刷出' : '刷出'} ${added.length} 个视频`, 'success');
      return added.length > 0;
    }
    thToast('生成结果解析失败', 'error');
    return false;
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return false; console.error('[bili] genFeed', e); thToast('生成失败，请检查 API 设置', 'error'); return false; }
  finally { _busy = false; _feedBusy = false; render(); }
}

// 刷新入口：弹「增量 / 覆盖」选择，再按选择生成。
async function refreshFeed(query = ''): Promise<void> {
  if (_busy) return;
  const part = _view.name === 'feed' ? _view.part : 'rec';
  const { partName } = partRuleFor(part);
  const scopeLabel = query.trim() ? `搜索「${query.trim()}」` : (partName ? `「${partName}」分区` : '推荐首页');
  const mode = await thChoose({
    title: '刷新视频',
    message: `要怎么刷新${scopeLabel}？`,
    options: [
      { value: 'incremental', label: '增量刷新', desc: '保留现有视频，在前面追加一批新视频', primary: true },
      { value: 'overwrite', label: '覆盖刷新', desc: query.trim() ? '清掉路人视频后重出（保留我的投稿/收藏/三连过的）' : (partName ? `清掉「${partName}」分区的路人视频后重出（保留我的/收藏/三连过的）` : '清掉首页路人视频后重出（保留我的投稿/收藏/三连过的）') },
    ],
  });
  if (!mode) return;
  void genFeed(query, { part, mode: mode as 'incremental' | 'overwrite' });
}

async function genDetail(id: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('bili', 'detail')) { thToast('「视频详情」生成已在 API 设置中关闭', 'warn'); return; }
  const v = getVideo(id);
  if (!v) return;
  _busy = true; render();
  try {
    const danmuOn = getBiliSettings().danmuOn && isFeatureOn('bili', 'danmu');
    const dc = danmuOn ? planCount('bili', 'danmuCount') : 0;
    const cc = isFeatureOn('bili', 'comments') ? planCount('bili', 'commentCount') : 0;
    const system = getPromptText('bili.detail')
      .replace('{{title}}', v.title).replace('{{up}}', v.up).replace('{{partition}}', v.partition)
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{danmuCount}}', String(dc)).replace('{{commentCount}}', String(cc))
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: biliJailbreak(), user: '请生成视频内容。', shouldStream: false, promptId: 'bili.detail' });
    const obj = parseLooseJson(out);
    const desc = typeof obj?.desc === 'string' ? obj.desc.trim() : '';
    const danmus = Array.isArray(obj?.danmus) ? obj.danmus.map((d: any) => ({ id: '', text: String(d.text || d).trim() })).filter((d: any) => d.text) : [];
    const comments = Array.isArray(obj?.comments) ? obj.comments.map((c: any) => ({ id: '', author: String(c.author || '路人').trim(), content: String(c.content || '').trim(), likes: Number(c.likes) || 0, replyTo: c.replyTo ? String(c.replyTo) : undefined })).filter((c: any) => c.content) : [];
    if (!desc && !danmus.length && !comments.length) {
      throw new Error('B站详情返回为空：未得到简介、弹幕或评论');
    }
    setDetail(id, {
      // 结构化动作的 out 是规范化 data，不是可展示的自然语言；缺少 desc 时保持空，
      // 绝不能把整个 JSON 序列化结果写进视频简介。
      desc,
      danmus,
      comments,
    });
    if (getBiliSettings().syncEnabled && isFeatureOn('bili', 'syncWb')) {
      const fresh = getVideo(id);
      if (fresh) {
        void runMemorySync({
          appId: 'bili', appName: 'B站', memType: '视频', memKey: 'bili:video:' + id,
          title: fresh.title,
          content: `【B站视频】《${fresh.title}》 by ${fresh.up}（${fresh.partition}）\n${fresh.desc || ''}`,
        });
      }
    }
    thToast('已生成视频内容', 'success');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[bili] genDetail', e); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 内容回响：我投稿/评论后，让弹幕+评论区围观「我」的内容
async function genEcho(id: string, mine: string): Promise<void> {
  if (_busy || !isFeatureOn('bili', 'echo')) return;
  const v = getVideo(id);
  if (!v || !mine.trim()) return;
  _busy = true; render();
  try {
    const dc = planCount('bili', 'echoCount');
    const cc = planCount('bili', 'commentCount');
    const system = getPromptText('bili.echo')
      .replace('{{title}}', v.title).replace('{{up}}', v.up)
      .replace('{{mine}}', mine.trim())
      .replace('{{relation}}', relationToUp(v.up))
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{danmuCount}}', String(dc)).replace('{{commentCount}}', String(cc))
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: biliJailbreak(), user: '请生成对我内容的围观反应。', shouldStream: false, promptId: 'bili.echo' });
    const obj = parseLooseJson(out);
    let added = 0;
    if (Array.isArray(obj?.danmus)) for (const d of obj.danmus) { const t = String(d.text || d).trim(); if (t) { addDanmu(id, t); added++; } }
    if (Array.isArray(obj?.comments)) {
      const comments = obj.comments.map((c: any) => ({ author: String(c.author || '路人').trim(), content: String(c.content || '').trim(), likes: Number(c.likes) || 0, replyTo: c.replyTo ? String(c.replyTo) : undefined })).filter((c: any) => c.content);
      appendComments(id, comments);
      added += comments.length;
    }
    thToast(added ? `评论区新增 ${added} 条回应` : '本次没有生成可用回应', added ? 'success' : 'warn');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[bili] genEcho', e); thToast('生成围观回应失败', 'error'); }
  finally { _busy = false; render(); }
}

// 催更——对某 UP 催更，UP 本人下场回应 + 评论区一起催。
// 把 UP 回应与催更评论都落到该 UP 最近一条视频的评论区（带「UP主」标记），并跳过去看。
async function genUrge(up: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('bili', 'urge')) { thToast('「催更」已在 API 设置中关闭', 'warn'); return; }
  const upName = (up || '').trim();
  if (!upName) return;
  const vids = getVideosByUp(upName);
  const target = vids[0];
  if (!target) { thToast('这位 UP 还没有视频可催', 'warn'); return; }
  _busy = true; render();
  try {
    const cc = planCount('bili', 'commentCount');
    const u = getUp(upName);
    const persona = u?.identity ? `（真实身份：${u.identity}）${u.bio || ''}` : (u?.bio || '（这个 UP 的底细不明，按 TA 的视频风格合理发挥。）');
    const system = getPromptText('bili.urge')
      .replace(/\{\{up\}\}/g, upName)
      .replace('{{persona}}', persona)
      .replace('{{lastVideo}}', `《${target.title}》`)
      .replace('{{relation}}', relationToUp(upName))
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{commentCount}}', String(cc))
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: biliJailbreak(), user: '请生成催更回应。', shouldStream: false, promptId: 'bili.urge' });
    const obj = parseLooseJson(out);
    const newCmts: { author: string; content: string; likes?: number; replyTo?: string }[] = [];
    const reply = String(obj?.upReply || '').trim();
    if (reply) newCmts.push({ author: upName, content: '【UP主】' + reply, likes: Math.floor(Math.random() * 9000) + 999 });
    if (Array.isArray(obj?.comments)) for (const c of obj.comments) { const content = String(c?.content || '').trim(); if (content) newCmts.push({ author: String(c?.author || '路人').trim(), content, likes: Number(c?.likes) || 0, replyTo: c?.replyTo ? String(c.replyTo) : undefined }); }
    if (newCmts.length) {
      appendComments(target.id, newCmts);
      _view = { name: 'video', videoId: target.id };
      thToast(reply ? `${upName} 下场回应了！` : '催更评论来了', 'success');
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[bili] genUrge', e); thToast('催更失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 二创/鬼畜衍生
async function genDerivative(id: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('bili', 'derivative')) { thToast('「二创衍生」已在 API 设置中关闭', 'warn'); return; }
  const v = getVideo(id);
  if (!v) return;
  _busy = true; render();
  try {
    const count = planCount('bili', 'derivativeCount');
    const system = getPromptText('bili.derivative')
      .replace('{{srcTitle}}', v.title).replace('{{srcUp}}', v.up).replace('{{srcPartition}}', v.partition)
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace(/\{\{count\}\}/g, String(count))
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: biliJailbreak(), user: '请生成二创衍生视频。', shouldStream: false, promptId: 'bili.derivative' });
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      addVideos(arr.map((x: any) => ({
        title: String(x.title || '').trim(), up: String(x.up || '二创君').trim(),
        duration: String(x.duration || '00:00'), views: String(x.views || '0'),
        partition: String(x.partition || '鬼畜'), coverTag: x.coverTag ? String(x.coverTag) : undefined,
        coverDesc: x.coverDesc ? String(x.coverDesc).trim() : undefined,
        derivedFrom: v.title,
      })));
      thToast(`衍生出 ${arr.length} 个二创`, 'success');
      go({ name: 'feed', part: 'rec' });
    } else thToast('衍生结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[bili] genDerivative', e); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 指定角色开号投稿
async function genPersona(contactId: string, topic: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('bili', 'persona')) { thToast('「角色开号」已在 API 设置中关闭', 'warn'); return; }
  const c = getContacts().find(x => x.id === contactId);
  if (!c) { thToast('请选择一个角色', 'warn'); return; }
  _busy = true; render();
  try {
    const system = getPromptText('bili.persona')
      .replace(/\{\{name\}\}/g, c.name)
      .replace('{{persona}}', c.persona || '（无详细设定，按昵称合理发挥。）')
      .replace('{{topic}}', topic.trim() || '（自由发挥，发一条符合 TA 身份的视频。）')
      .replace('{{worldBlock}}', worldInfoBlock())
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: biliJailbreak(), user: '请生成这个角色的投稿。', shouldStream: false, promptId: 'bili.persona' });
    const obj = parseLooseJson(out);
    if (obj && obj.title) {
      const added = addVideos([{
        title: String(obj.title).trim(), up: c.name, upRef: 'contact:' + c.id,
        duration: String(obj.duration || '00:00'), views: String(obj.views || '0'),
        partition: String(obj.partition || '综合'), coverTag: obj.coverTag ? String(obj.coverTag) : undefined,
        coverDesc: obj.coverDesc ? String(obj.coverDesc).trim() : undefined,
        desc: obj.desc ? String(obj.desc).trim() : undefined,
      }]);
      // desc 已给则视作成片
      if (added[0] && obj.desc) setDetail(added[0].id, { desc: String(obj.desc).trim() });
      // 记录这个 UP 的真实身份（世界里的谁）+ 头像/简介，便于在主页辨认
      const identity = [c.name, c.gender, (c.persona || '').split(/[。\n]/)[0]].filter(Boolean).join(' · ').slice(0, 80);
      upsertUp(c.name, {
        ref: 'contact:' + c.id, identity,
        avatar: c.avatar || undefined,
        bio: (c.persona || '').slice(0, 60) || undefined,
      });
      thToast(`「${c.name}」开号并发布了视频`, 'success');
      go({ name: 'feed', part: 'rec' });
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[bili] genPersona', e); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// __BILI_EVENTS__

function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._biliBound) return;
  (root as any)._biliBound = true;

  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if ((_sheet || _promptEditId) && onSheetClick(t, ev)) return;

    // 设置内联面板：世界书同步 / API 利用
    if (t.closest('[data-wbsync-app]')) { if (bindWbSyncPanel(ev as Event)) return; }
    if (t.closest('[data-apiplan-app]')) { const reset = t.closest('[data-apiplan-reset]'); if (bindApiPlanPanel(ev as Event)) { if (reset) render(); return; } }
    if (t.closest('[data-inj-app]')) { if (bindInjectPlanPanel(ev as Event)) return; }
    if (t.closest('[data-amem-app]')) { if (bindAppMemPanel(ev as Event)) return; }

    // 分类提示词的 AI 重写（写回本分区 textarea 并落库）
    const catWrap = t.closest('[data-catwrap]') as HTMLElement | null;
    if (catWrap) {
      const ta = catWrap.querySelector('.th-bili-catprompt') as HTMLTextAreaElement | null;
      if (ta && bindAiPromptEditor(ev as Event, () => ta.value, (text) => { ta.value = text; const nm = ta.getAttribute('data-cat-name') || ''; if (nm) { const cps = { ...(getBiliSettings().catPrompts || {}) }; if (text.trim()) cps[nm] = text; else delete cps[nm]; updateBiliSettings({ catPrompts: cps }); } })) return;
    }

    // 左导航
    const goBtn = t.closest('[data-bili-go]') as HTMLElement | null;
    if (goBtn) {
      const n = goBtn.getAttribute('data-bili-go') || 'feed';
      if (n === 'feed') go({ name: 'feed', part: 'rec' });
      else go({ name: n } as ViewState);
      return;
    }
    if (t.closest('[data-bili-back]')) { go({ name: 'feed', part: (_view.name === 'feed' ? _view.part : 'rec') }); return; }
    // 设置分类（统一骨架导航）
    if (scaffoldHandleNav(t, {
      attrPrefix: 'bili', root: rootEl(),
      getActive: () => _setCat, setActive: (id) => { _setCat = id; },
      renderDetail: () => settingsDetailHtml(),
      rebind: (detail) => {
        if (_setCat === 'context' && isWorldbookAvailable()) {
          const host = detail.querySelector('[data-bili-wbpick-host]') as HTMLElement | null;
          if (host) bindWbPicker(host, () => getBiliSettings().worldbookEntryKeys || [], (keys) => updateBiliSettings({ worldbookEntryKeys: keys }));
        }
        if (_setCat === 'play') bindCatWbHost(detail);
      },
    })) return;
    // 分区切换
    const part = t.closest('[data-bili-part]') as HTMLElement | null;
    if (part) { go({ name: 'feed', part: part.getAttribute('data-bili-part') || 'rec' }); return; }

    // 顶栏动作
    if (t.closest('[data-bili-refresh]')) { void refreshFeed(_searchQ); return; }
    if (t.closest('[data-bili-search-clear]')) { _searchQ = ''; render(); return; }
    if (t.closest('[data-bili-upload]')) { openSheet({ kind: 'upload' }); return; }
    if (t.closest('[data-bili-persona]')) { openSheet({ kind: 'persona' }); return; }
    if (t.closest('[data-bili-profile-edit]')) { openSheet({ kind: 'profileEdit' }); return; }

    // 图片选择（投稿封面 / 资料头像背景）
    const pick = t.closest('[data-bili-pick-cover],[data-bili-pick-avatar],[data-bili-pick-banner]') as HTMLElement | null;
    if (pick) {
      const cls = pick.matches('[data-bili-pick-cover]') ? 'th-bili-up-cover' : pick.matches('[data-bili-pick-avatar]') ? 'th-bili-pe-avatar' : 'th-bili-pe-banner';
      void (async () => { const url = await pickImageFile(); if (url) { const inp = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null; if (inp) inp.value = url; thToast('图片已选好，记得保存', 'success'); } })();
      return;
    }

    // 删除视频
    const del = t.closest('[data-bili-del]') as HTMLElement | null;
    if (del) {
      ev.stopPropagation();
      const id = del.getAttribute('data-bili-del') || '';
      void thConfirm({ title: '删除视频', message: '删除这个视频？', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteVideo(id); render(); } });
      return;
    }
    // 子按钮优先于父卡片：催更 / 关注 / 取关 → UP 名片/主页 → 打开视频
    const urge = t.closest('[data-bili-urge]') as HTMLElement | null;
    if (urge) { ev.stopPropagation(); void genUrge(urge.getAttribute('data-bili-urge') || ''); return; }
    const follow = t.closest('[data-bili-follow]') as HTMLElement | null;
    if (follow) {
      ev.stopPropagation();
      const name = follow.getAttribute('data-bili-follow') || '';
      const now = toggleFollowUp(name);
      thToast(now ? `已关注 @${name}` : `已取关 @${name}`, 'success');
      render();
      return;
    }
    // UP 名片/主页（在打开视频前拦截，防止被视频卡片吞掉）
    const up = t.closest('[data-bili-up]') as HTMLElement | null;
    if (up) {
      ev.stopPropagation();
      const name = up.getAttribute('data-bili-up') || '';
      // 「我关注的 UP」卡片 / 带 thw-btn 的「进主页」按钮 → 进 UP 视图；其余进 inspector 名片
      if (up.classList.contains('thw-bili-folcard') || up.classList.contains('thw-btn') || up.classList.contains('thw-btn-mini')) go({ name: 'up', up: name });
      else inspect({ kind: 'up', up: name });
      return;
    }
    // 打开视频（不再点开即自动烧 API，由玩家主动点击「生成视频内容+弹幕+评论」）
    const open = t.closest('[data-bili-open]') as HTMLElement | null;
    if (open) {
      const id = open.getAttribute('data-bili-open') || '';
      markWatched(id);
      _inspector = { kind: 'related', videoId: id };
      go({ name: 'video', videoId: id });
      return;
    }
    // 三连/赞/币/藏
    const like = t.closest('[data-bili-like]') as HTMLElement | null;
    if (like) { toggleLike(like.getAttribute('data-bili-like') || ''); render(); return; }
    const coin = t.closest('[data-bili-coin]') as HTMLElement | null;
    if (coin) {
      const r = toggleCoin(coin.getAttribute('data-bili-coin') || '');
      if (!r.ok) thToast('硬币余额不足（每日登录 B 站可领 2 枚硬币）', 'warn');
      else thToast(r.coined ? `投币成功（剩余 ${r.coins} 币）` : `已收回硬币（剩余 ${r.coins} 币）`, 'info');
      render(); return;
    }
    const fav = t.closest('[data-bili-fav]') as HTMLElement | null;
    if (fav) { toggleFavorite(fav.getAttribute('data-bili-fav') || ''); render(); return; }
    const triple = t.closest('[data-bili-triple]') as HTMLElement | null;
    if (triple) {
      const r = tripleAction(triple.getAttribute('data-bili-triple') || '');
      bumpMyFans(3);
      thToast(`一键三连！UP 主感谢你（剩余 ${r.coins} 币）`, 'success');
      render(); return;
    }
    const charge = t.closest('[data-bili-charge]') as HTMLElement | null;
    if (charge) {
      const v = getVideo(charge.getAttribute('data-bili-charge') || '');
      if (!v) return;
      void thChoose({
        title: `给 UP 主「${v.up}」充电`,
        message: '从世界总钱包扣除电池费支持创作者：',
        options: [
          { value: '5', label: '⚡ ¥5 · 50 电池（小小心意）' },
          { value: '20', label: '⚡ ¥20 · 200 电池（强力催更）', primary: true },
          { value: '50', label: '⚡ ¥50 · 500 电池（头号金主）' },
        ],
      }).then(raw => {
        const amt = Number(raw);
        if (!amt) return;
        const pay = adjustWorldBalance(-amt, { app: 'bili', label: `给 ${v.up} 充电《${v.title.slice(0, 16)}》`, kind: 'spend' });
        if (!pay.ok) { thToast(pay.reason || '世界总钱包余额不足', 'warn'); return; }
        bumpMyFans(Math.max(2, Math.round(amt / 5)));
        thToast(`已为 ${v.up} 充电 ¥${amt}（余额 ¥${pay.balance.toFixed(2)}）`, 'success');
        render();
      });
      return;
    }
    // 分享到世界论坛
    const shareForum = t.closest('[data-bili-share-forum]') as HTMLElement | null;
    if (shareForum) {
      const v = getVideo(shareForum.getAttribute('data-bili-share-forum') || '');
      const boards = getForumBoards().filter(b => (b.type || 'forum') === 'forum');
      if (!v) return;
      if (!boards.length) { thToast('世界论坛尚未创建板块，请先去论坛建板', 'warn'); return; }
      const p = createForumPost({
        boardId: boards[0].id,
        title: `【B站搬运】${v.title}`,
        author: getProfile().nickname || '我',
        content: `刚在 B 站刷到 UP 主「${v.up}」的视频《${v.title}》（${v.partition} · ${formatBiliViews(v.views)}播）：\n${v.desc || '太绝了，大家都来看看！'}`,
        topic: v.partition,
      });
      thToast(`已转帖到世界论坛「${boards[0].name}」（${p.title}）`, 'success');
      return;
    }
    // 评论赞/回/删
    const cmtLike = t.closest('[data-bili-cmt-like]') as HTMLElement | null;
    if (cmtLike) { const [vid, cid] = (cmtLike.getAttribute('data-bili-cmt-like') || '').split('|'); if (vid && cid) { toggleCommentLike(vid, cid); render(); } return; }
    const cmtReply = t.closest('[data-bili-cmt-reply]') as HTMLElement | null;
    if (cmtReply) {
      const [vid, author] = (cmtReply.getAttribute('data-bili-cmt-reply') || '').split('|');
      if (vid) {
        void thPrompt({ title: `回复 @${author || '网友'}`, placeholder: '输入回复内容…' }).then(txt => {
          if (txt && txt.trim()) { addComment(vid, { author: getProfile().nickname || '我', content: txt.trim(), replyTo: author }); render(); void genEcho(vid, `回复@${author}：${txt.trim()}`); }
        });
      }
      return;
    }
    const cmtDel = t.closest('[data-bili-cmt-del]') as HTMLElement | null;
    if (cmtDel) { const [vid, cid] = (cmtDel.getAttribute('data-bili-cmt-del') || '').split('|'); if (vid && cid) { deleteComment(vid, cid); render(); } return; }
    // 把这个视频加入注入暂存夹（去 设置→注入正文 里选去向写入/同步）
    const inject = t.closest('[data-bili-inject]') as HTMLElement | null;
    if (inject) {
      const v = getVideo(inject.getAttribute('data-bili-inject') || '');
      if (v) {
        const top = (v.comments || []).slice(0, 3).map(c => `${c.author}：${c.content}`).join('\n');
        addToStash('bili', `B站·${v.title}`, `UP：${v.up}\n${v.title}\n${v.desc || ''}${top ? '\n热评：\n' + top : ''}`);
        thToast(backfeedToastText(v.title), 'success');
      }
      return;
    }
    // 生成详情 / 二创
    const gen = t.closest('[data-bili-gen]') as HTMLElement | null;
    if (gen) { void genDetail(gen.getAttribute('data-bili-gen') || ''); return; }
    const deriv = t.closest('[data-bili-deriv]') as HTMLElement | null;
    if (deriv) { void genDerivative(deriv.getAttribute('data-bili-deriv') || ''); return; }

    // 发弹幕 / 发评论
    const sendDanmu = t.closest('[data-bili-send-danmu]') as HTMLElement | null;
    if (sendDanmu) {
      const id = sendDanmu.getAttribute('data-bili-send-danmu') || '';
      const inp = rootEl()?.querySelector('.thw-bili-danmu-in') as HTMLInputElement | null;
      const txt = (inp?.value || '').trim();
      if (!txt) return;
      addDanmu(id, txt);
      if (inp) inp.value = '';
      render();
      void genEcho(id, '（弹幕）' + txt);
      return;
    }
    const sendCmt = t.closest('[data-bili-send-cmt]') as HTMLElement | null;
    if (sendCmt) {
      const id = sendCmt.getAttribute('data-bili-send-cmt') || '';
      const inp = rootEl()?.querySelector('.thw-bili-cmt-in') as HTMLInputElement | null;
      const txt = (inp?.value || '').trim();
      if (!txt) return;
      addComment(id, { author: getProfile().nickname || '我', content: txt });
      if (inp) inp.value = '';
      render();
      void genEcho(id, txt);
      return;
    }

    // inspector 切换
    if (t.closest('[data-bili-insp-rank]')) { inspect({ kind: 'rank' }); return; }

    // 提示词条目 → 编辑浮层
    const plEdit = t.closest('[data-bili-pl-edit]') as HTMLElement | null;
    if (plEdit) { _promptEditId = plEdit.getAttribute('data-bili-pl-edit') || ''; render(); return; }

    // 记忆 / 同步楼层 / 清空
    if (t.closest('[data-bili-set-memory]')) {
      if (!getBiliSettings().memoryEnabled) { thToast('会话记忆已在设置中关闭', 'warn'); return; }
      try { openSessionMemory('bili'); } catch (e) { void e; } return;
    }
    if (t.closest('[data-bili-sync-floor]')) {
      const cur = getTavernFloorCount();
      updateBiliSettings({ lastFloor: cur }); render(); thToast(`已把记录楼层修正为 ${cur}`, 'success'); return;
    }
    if (t.closest('[data-bili-clear]')) {
      void thConfirm({ title: '清空 B站数据', message: '删除全部视频、收藏与历史？保留资料与设置。不可恢复。', danger: true, confirmText: '清空' }).then(ok => {
        if (ok) { clearAll(); go({ name: 'feed', part: 'rec' }); thToast('已清空', 'success'); }
      });
      return;
    }
    // 添加自定义分类
    if (t.closest('[data-bili-catadd]')) {
      const inp = rootEl()?.querySelector('.th-bili-catadd-name') as HTMLInputElement | null;
      const name = (inp?.value || '').trim();
      if (!name) { thToast('先填分类名', 'warn'); return; }
      const cur = getBiliSettings().customCats || [];
      if ([...BILI_PARTITIONS, ...cur].some(c => c.name === name)) { thToast('已有同名分类', 'warn'); return; }
      const id = 'cc_' + Date.now().toString(36);
      // 新分类自带一条 B站味的默认导演笔记，玩家只需绑定世界书即可用（仍可在下方改写）。
      const cps = { ...(getBiliSettings().catPrompts || {}) };
      if (!cps[name]) {
        cps[name] = `本屏只出「${name}」分区的视频：紧扣这个分区名所代表的题材调性来安排投稿，UP 主、标题、封面、播放量量级都要像这个分区真实会火的内容。`
          + `若该分区下方绑定了设定资料（设定指南/题材资料），务必据此发挥，让"${name}"分区的内容贴死世界设定；改设定即改这个分区的产出，不必动主提示词。`;
      }
      updateBiliSettings({ customCats: [...cur, { id, name, icon: 'fa-hashtag' }], catPrompts: cps });
      render(); thToast(`已添加分类「${name}」`, 'success'); return;
    }
    const catDel = t.closest('[data-bili-catdel], [data-cat-del]') as HTMLElement | null;
    if (catDel) {
      const id = catDel.getAttribute('data-cat-del') || '';
      const cur = getBiliSettings().customCats || [];
      const gone = cur.find(c => c.id === id);
      updateBiliSettings({ customCats: cur.filter(c => c.id !== id) });
      // 同时清掉该分类残留的引导提示词
      if (gone) { const cps = { ...(getBiliSettings().catPrompts || {}) }; delete cps[gone.name]; updateBiliSettings({ catPrompts: cps }); }
      render(); thToast('已删除分类', 'success'); return;
    }
  });

  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    const ke = ev as KeyboardEvent;
    if (ke.key !== 'Enter') return;
    if (t && t.classList.contains('thw-bili-search-q')) {
      _searchQ = (t as HTMLInputElement).value.trim(); render();
    } else if (t && t.classList.contains('thw-bili-danmu-in')) {
      ke.preventDefault();
      rootEl()?.querySelector<HTMLElement>('[data-bili-send-danmu]')?.click();
    } else if (t && t.classList.contains('thw-bili-cmt-in')) {
      ke.preventDefault();
      rootEl()?.querySelector<HTMLElement>('[data-bili-send-cmt]')?.click();
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (t.closest('[data-wbsync-app]')) { bindWbSyncPanelChange(ev as Event); }
    if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev as Event); }
    if (t.closest('[data-inj-app]')) { bindInjectPlanPanelChange(ev as Event); }
    if (t.closest('[data-amem-app]')) { bindAppMemPanel(ev as Event); }
    if (t.classList.contains('th-bili-cfg-floors')) { updateBiliSettings({ useFloors: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('th-bili-cfg-floorcount')) { updateBiliSettings({ floorCount: Math.max(0, Math.min(30, Number((t as HTMLInputElement).value) || 6)) }); return; }    if (t.classList.contains('th-bili-cfg-auto-on')) {
      const on = (t as HTMLInputElement).checked;
      if (on) { const iv = _lastAutoInterval > 0 ? _lastAutoInterval : 20; updateBiliSettings({ autoInterval: iv }); }
      else { const cur = getBiliSettings().autoInterval; if (cur > 0) _lastAutoInterval = cur; updateBiliSettings({ autoInterval: 0 }); }
      render(); return;
    }
    if (t.classList.contains('th-bili-cfg-auto')) { const iv = Math.max(1, Math.min(200, Number((t as HTMLInputElement).value) || 1)); _lastAutoInterval = iv; updateBiliSettings({ autoInterval: iv }); return; }
    if (t.classList.contains('th-bili-cfg-partition')) { updateBiliSettings({ partitionPref: (t as HTMLInputElement).value }); return; }
    if (t.classList.contains('th-bili-cfg-quality')) { updateBiliSettings({ quality: (t as HTMLInputElement).value }); return; }
    if (t.classList.contains('th-bili-cfg-danmu')) { updateBiliSettings({ danmuOn: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('th-bili-cfg-deriv')) { updateBiliSettings({ derivativeOn: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('th-bili-cfg-mem')) { updateBiliSettings({ memoryEnabled: (t as HTMLInputElement).checked }); render(); return; }
    if (t.classList.contains('th-bili-cfg-sync')) { updateBiliSettings({ syncEnabled: (t as HTMLInputElement).checked }); render(); return; }
    // 生态浓度滑块（change 落库）
    const ecoMap: Record<string, keyof ReturnType<typeof getBiliSettings>> = {
      'th-bili-eco-act': 'ecoActivity', 'th-bili-eco-danmu': 'ecoDanmu', 'th-bili-eco-snark': 'ecoSnark', 'th-bili-eco-meme': 'ecoMeme',
      'th-bili-eco-erotic': 'ecoErotic', 'th-bili-eco-carnal': 'ecoCarnal', 'th-bili-eco-daily': 'ecoDaily',
    };
    for (const cls in ecoMap) {
      if (t.classList.contains(cls)) { updateBiliSettings({ [ecoMap[cls]]: Math.max(0, Math.min(200, Number((t as HTMLInputElement).value) || 0)) } as any); return; }
    }
    if (t.classList.contains('th-bili-eco-block')) { updateBiliSettings({ blockWords: (t as HTMLInputElement).value.split(/[,，\s]+/).map(x => x.trim()).filter(Boolean) }); return; }
    // 每分区引导提示词（按分区名索引），textarea 失焦/变更时落库
    if (t.classList.contains('th-bili-catprompt')) {
      const name = t.getAttribute('data-cat-name') || '';
      if (name) { const cps = { ...(getBiliSettings().catPrompts || {}) }; const val = (t as HTMLTextAreaElement).value.trim(); if (val) cps[name] = val; else delete cps[name]; updateBiliSettings({ catPrompts: cps }); }
      return;
    }
  });

  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLElement;
    if (t && t.classList.contains('thw-bili-search-q')) { _searchQ = (t as HTMLInputElement).value.trim(); /* 不重渲染，失焦/回车再过滤 */ }
    // 生态滑块拖动时实时显示数值与档位（不重渲染）
    if (t && (t.classList.contains('th-bili-eco-act') || t.classList.contains('th-bili-eco-danmu') || t.classList.contains('th-bili-eco-snark') || t.classList.contains('th-bili-eco-meme') || t.classList.contains('th-bili-eco-erotic') || t.classList.contains('th-bili-eco-carnal') || t.classList.contains('th-bili-eco-daily'))) {
      const cls = ['th-bili-eco-act', 'th-bili-eco-danmu', 'th-bili-eco-snark', 'th-bili-eco-meme', 'th-bili-eco-erotic', 'th-bili-eco-carnal', 'th-bili-eco-daily'].find(c => t.classList.contains(c));
      const lbl = rootEl()?.querySelector(`[data-eco-for="${cls}"]`); if (lbl) lbl.textContent = ecoValueText(normEco((t as HTMLInputElement).value));
    }
  });
}

// 浮层点击处理。返回 true=已消费。
function onSheetClick(t: HTMLElement, e: Event): boolean {
  // 提示词编辑浮层
  if (_promptEditId) {
    if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-bili-sheet-body]')) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.th-bili-prompt-text')) return true; _promptEditId = null; render(); return true; }
    const pClose = t.closest('[data-bili-prompt-close]') as HTMLElement | null;
    if (pClose && pClose.tagName === 'BUTTON') { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.th-bili-prompt-text')) return true; _promptEditId = null; render(); return true; }
    // AI 重写这条提示词（写回 textarea，不直接落库）
    const _peTa = rootEl()?.querySelector('.th-bili-prompt-text') as HTMLTextAreaElement | null;
    if (_peTa && bindAiPromptEditor(e, () => _peTa.value, (text) => { _peTa.value = text; })) return true;
    const saveBtn = t.closest('[data-bili-prompt-save]') as HTMLElement | null;
    if (saveBtn) {
      const txt = (rootEl()?.querySelector('.th-bili-prompt-text') as HTMLTextAreaElement | null)?.value ?? '';
      if (!txt.trim()) { thToast('提示词不能为空；需要默认内容时请点恢复默认', 'warn'); return true; } setPromptOverride(saveBtn.getAttribute('data-bili-prompt-save') || '', txt);
      _promptEditId = null; render(); thToast('已保存提示词', 'success'); return true;
    }
    const resetBtn = t.closest('[data-bili-prompt-reset]') as HTMLElement | null;
    if (resetBtn) { const id = resetBtn.getAttribute('data-bili-prompt-reset') || ''; if (!confirmPromptDraftDiscard(rootEl(), id, '.th-bili-prompt-text')) return true; resetPrompt(id); render(); thToast('已恢复默认', 'success'); return true; }
    if (t.closest('[data-bili-sheet-body]')) return true;
    return false;
  }
  if (!_sheet) return false;
  if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-bili-sheet-body]')) { closeSheet(); return true; }
  const closeBtn = t.closest('[data-bili-sheet-close]') as HTMLElement | null;
  if (closeBtn && closeBtn.tagName === 'BUTTON') { closeSheet(); return true; }

  // 图片选择（在浮层内）
  const pick = t.closest('[data-bili-pick-cover],[data-bili-pick-avatar],[data-bili-pick-banner]') as HTMLElement | null;
  if (pick) {
    const cls = pick.matches('[data-bili-pick-cover]') ? 'th-bili-up-cover' : pick.matches('[data-bili-pick-avatar]') ? 'th-bili-pe-avatar' : 'th-bili-pe-banner';
    void (async () => { const url = await pickImageFile(); if (url) { const inp = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null; if (inp) inp.value = url; thToast('图片已选好，记得保存', 'success'); } })();
    return true;
  }

  if (_sheet.kind === 'search') {
    if (t.closest('[data-bili-search-filter]')) { _searchQ = (rootEl()?.querySelector('.th-bili-search-modal') as HTMLInputElement | null)?.value.trim() || ''; closeSheet(); go({ name: 'feed', part: 'rec' }); return true; }
    if (t.closest('[data-bili-search-go]')) { const q = (rootEl()?.querySelector('.th-bili-search-modal') as HTMLInputElement | null)?.value.trim() || ''; _searchQ = q; closeSheet(); void genFeed(q); return true; }
  }
  if (_sheet.kind === 'upload' && t.closest('[data-bili-up-submit]')) {
    const r = rootEl();
    const title = (r?.querySelector('.th-bili-up-title') as HTMLInputElement | null)?.value.trim() || '';
    if (!title) { thToast('请填标题', 'warn'); return true; }
    const v = addMyVideo({
      title,
      partition: (r?.querySelector('.th-bili-up-part') as HTMLInputElement | null)?.value.trim() || '生活',
      duration: (r?.querySelector('.th-bili-up-dur') as HTMLInputElement | null)?.value.trim() || '00:00',
      desc: (r?.querySelector('.th-bili-up-desc') as HTMLTextAreaElement | null)?.value.trim() || undefined,
      cover: (r?.querySelector('.th-bili-up-cover') as HTMLInputElement | null)?.value.trim() || undefined,
      views: '0',
    });
    const nextPf = bumpMyFans(18 + Math.floor(Math.random() * 45));
    closeSheet();
    _inspector = { kind: 'related', videoId: v.id };
    go({ name: 'video', videoId: v.id });
    thToast(`投稿成功！粉丝涨至 ${nextPf.fans}（Lv.${nextPf.level}），世界正在围观`, 'success');
    void genEcho(v.id, v.desc || v.title);
    return true;
  }
  if (_sheet.kind === 'persona' && t.closest('[data-bili-persona-submit]')) {
    const id = (rootEl()?.querySelector('.th-bili-persona-id') as HTMLSelectElement | null)?.value || '';
    const topic = (rootEl()?.querySelector('.th-bili-persona-topic') as HTMLTextAreaElement | null)?.value || '';
    closeSheet();
    void genPersona(id, topic);
    return true;
  }
  if (_sheet.kind === 'profileEdit' && t.closest('[data-bili-pe-save]')) {
    const r = rootEl();
    updateProfile({
      avatar: (r?.querySelector('.th-bili-pe-avatar') as HTMLInputElement | null)?.value.trim() || undefined,
      banner: (r?.querySelector('.th-bili-pe-banner') as HTMLInputElement | null)?.value.trim() || undefined,
      nickname: (r?.querySelector('.th-bili-pe-name') as HTMLInputElement | null)?.value.trim() || '我',
      bio: (r?.querySelector('.th-bili-pe-bio') as HTMLTextAreaElement | null)?.value.trim() || undefined,
      level: Math.max(1, Math.min(6, Number((r?.querySelector('.th-bili-pe-level') as HTMLInputElement | null)?.value) || 1)),
      fans: (r?.querySelector('.th-bili-pe-fans') as HTMLInputElement | null)?.value.trim() || '0',
      following: Math.max(0, Number((r?.querySelector('.th-bili-pe-following') as HTMLInputElement | null)?.value) || 0),
    });
    closeSheet(); thToast('资料已保存', 'success');
    return true;
  }
  if (t.closest('[data-bili-sheet-body]')) return true;
  return false;
}

// 楼层自动触发
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger('bili')) return;   // 全局急停
  const s = getBiliSettings();
  if (!s.autoInterval || s.autoInterval <= 0) return;
  const cur = getTavernFloorCount();
  if (cur - s.lastFloor >= s.autoInterval) { void genFeed().then(ok => { if (ok) updateBiliSettings({ lastFloor: cur }); }); }
}

// ==================== 入口 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-tv')} B站`, phoneShellHtml({ rid: RID, appClass: 'th-bili' }), {
    maxWidth: BILI_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  maybeAutoTrigger();
}
export function openBili(): void {
  _view = { name: 'feed', part: 'rec' }; _inspector = { kind: 'rank' }; _sheet = null; _promptEditId = null;
  const daily = claimDailyCoins();
  openApp();
  if (daily.claimed) thToast(`今日登录领取 +2 硬币（当前共 ${daily.coins} 枚）`, 'info');
}

registerWorldApp({
  id: 'bili', name: 'B站', icon: 'fa-tv',
  accent: 'linear-gradient(135deg,#00aeec,#fb7299)', order: 90, open: openBili,
  wbKeys: () => { try { return getBiliSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } },
});

// 自动触发登记
registerAutoAgent({
  id: 'bili', name: 'B站', icon: 'fa-tv', desc: '每 N 楼自动铺一批视频',
  getInterval: () => { try { return getBiliSettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { if (n > 0) _lastAutoInterval = n; updateBiliSettings({ autoInterval: n }); },
  getLastFloor: () => { try { return getBiliSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { void genFeed(); },
});

void _liveDanmu;
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_bili__ = { openBili };
} catch (e) { void e; }










// red-prompts.ts — 小红书提示词模板与配置注册模块
import { registerPromptTemplate } from '../../lib/world/world-prompts';
import { registerApiPlan } from '../../lib/world/api-plan';

export function registerRedPrompts(): void {
// ==================== 破限 + 功能提示词 ====================
const RED_RULE = '小红书社区规则：\n'
  + '1. 去中心化：推荐流约八成是普通居民与博主的穿搭、饮食、探店、器物测评、避雷吐槽与实用攻略，至多两成间接呼应近期公开事件；严禁复述主线剧情。\n'
  + '2. 公私隔离：笔记是博主整理后公开发布的生活切片，评论区只依据公开图文发言，绝不泄露未公开隐私。\n'
  + '3. 分层与质感：区分素人随手分享、达人干货测评、包装精良的软广恰饭与踩雷避雷；标题控制在 20 字内抓痛点，正文可自然提及图集细节，严禁整屏模板化过度热情或堆砌过时烂梗。\n'
  + '4. 评论碰撞：评论混搭追问尺码价位、实操补充、眼尖识破软广开阴阳、酸味挑刺与同病相怜，严禁「好好看」「学到了」「+1」空洞水评与「大家怎么看」收尾。\n'
  + '5. 昵称与次元壁：同批昵称不重复且暗示生活身份；语言风格严格跟随当前世界观包。';

registerPromptTemplate({
  id: 'red.jailbreak', appId: 'red', appName: '小红书', name: '应用边界（前置规则）',
  desc: '作用于小红书全部生成；守住图文分享语感、去中心化、博主分层与次元壁口径。',
  vars: [],
  default: RED_RULE + '\n\n人物、商品与生活细节服从绑定设定，基调跟随当前生态设置。直接输出各模板要求的纯 JSON，无解释、无 Markdown 围栏。',
});

registerPromptTemplate({
  id: 'red.feed', appId: 'red', appName: '小红书', name: '生成笔记流',
  desc: '刷新发现、关注或附近频道的一屏图文笔记。',
  vars: [
    { key: 'cast', desc: '世界里可能发笔记的角色' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'channel', desc: '频道' },
    { key: 'catRule', desc: '分类铁律' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'tier', desc: '博主分层说明' },
    { key: 'count', desc: '本轮生成几篇笔记' },
  ],
  default: '为「{{channel}}」频道生成 {{count}} 篇不同账号的新鲜笔记。\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '可能发笔记的人物：\n{{cast}}\n\n分类要求：{{catRule}}\n\n博主分层：\n{{tier}}\n\n生态浓度：\n{{eco}}\n\n'
    + '发现频道覆盖全站热门与各分层混合，关注频道写已关注博主近况，附近频道必带具体本地 location。爱分享者、达人与商家优先发帖，私人角色一般不发。\n'
    + '每篇贴合博主身份与分层：素人写真实体验、踩雷吐槽或避雷求助，达人写分步教程、横评对比或隐蔽软广，商家写上新与活动种草。authorType 如实标为 normal、kol 或 merchant。\n'
    + '标题带钩子与关键词，正文亲切碎碎念并可引用具体图集画面，配 category、topics、imgCount、带量级感的 likes 与 collects。恰饭或商家笔记设 isAd 为 true 并填 sponsor，种草类可挂 goods 商品卡。\n'
    + '配齐封面字段：imgTag 用英文逗号分隔画面主体、动作、场景与光线；coverDesc 用 20~40 字中文写清图集实拍内容与审美质感，纯文字笔记留空或写纯文字分享。\n'
    + '每篇可附可选 comments 数组（1~2 条贴合笔记的真实评论 {author,content}）。直接输出纯 JSON 数组，共 {{count}} 篇：[{"author":"昵称","authorType":"normal|kol|merchant","title":"标题","body":"正文","category":"分类","topics":["话题1"],"likes":"1.2万","collects":"3400","imgCount":4,"location":"","isAd":false,"sponsor":"","goods":[{"name":"商品","price":"价位","point":"卖点"}],"comments":[{"author":"评论者","content":"简短真实评论"}],"imgTag":"","coverDesc":"中文封面描述"}]',
});

registerPromptTemplate({
  id: 'red.comments', appId: 'red', appName: '小红书', name: '笔记评论',
  desc: '为笔记生成多立场评论与楼中楼。',
  vars: [
    { key: 'note', desc: '笔记内容' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '评论条数' },
  ],
  default: '为下列笔记生成 {{count}} 条立场与身份各异的评论。\n\n笔记：\n{{note}}\n\n此刻的世界：\n{{worldBlock}}\n\n生态浓度：\n{{eco}}\n\n'
    + '评论贴合笔记性质：软广笔记须有眼尖网友识破恰饭开阴阳，也有人照样问链接；避雷求助帖以支招、同病相怜与补充避坑为主；日常种草混搭追问尺码价位、实测反驳、凡尔赛酸话与玩梗歪楼。\n'
    + '每条 1~2 句口语带情绪，配合理点赞数；达 5 条以上时至少 1~2 条用 replyTo 形成楼中楼来回。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 条：[{"author":"昵称","content":"评论","likes":36,"replyTo":""}]',
});

// __RED_PROMPTS_2__

// 指定角色开号——让某个世界角色注册小红书账号并发首篇笔记。
registerPromptTemplate({
  id: 'red.persona', appId: 'red', appName: '小红书', name: '指定角色开号发笔记',
  desc: '指定世界角色开通账号并发布首篇笔记。',
  vars: [
    { key: 'name', desc: '角色昵称' },
    { key: 'persona', desc: '角色设定' },
    { key: 'topic', desc: '发布方向' },
    { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '「{{name}}」开通了小红书账号并发布第一篇笔记。\n\n人物设定：\n{{persona}}\n\n发布方向：{{topic}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '题材与口吻完全由该人物的职业、财力、品味与性格决定。判定 authorType：普通日常为 normal，有专业领域或粉丝基础为 kol 并填 verified，店家品牌为 merchant 并填 verified。\n'
    + '标题抓眼，正文 2~5 段生活化分享并呼应图集；配齐 category、topics、imgCount、likes、collects、可选 goods、英文 imgTag 与 20~40 字中文 coverDesc。\n'
    + '直接输出纯 JSON：{"authorType":"normal|kol|merchant","verified":"","title":"标题","body":"正文","category":"分类","topics":["话题"],"likes":"320","collects":"85","imgCount":3,"goods":[],"imgTag":"","coverDesc":"中文封面描述"}',
});

// 催更——「我」催某博主更新，让博主本人下场回应 + 评论区一起催/玩梗。
registerPromptTemplate({
  id: 'red.urge', appId: 'red', appName: '小红书', name: '催更·博主下场回应',
  desc: '催某博主更新，生成博主置顶回应与粉丝催更评论。',
  vars: [
    { key: 'author', desc: '被催更的博主昵称' },
    { key: 'persona', desc: '博主设定' },
    { key: 'lastNote', desc: '最近一篇笔记' },
    { key: 'relation', desc: '我与该博主的关系' },
    { key: 'tier', desc: '博主分层' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'count', desc: '催更评论条数' },
  ],
  default: '「我」催博主「{{author}}」更新，生成博主本人回应与 {{count}} 条评论区催更。\n\n'
    + '博主：{{author}}，分层：{{tier}}\n设定：\n{{persona}}\n\n最近笔记：{{lastNote}}\n我与博主关系：{{relation}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + 'authorReply 贴合博主分层与脾气：素人随性回应，达人半画饼半卖惨，商家顺势预告上新，1~3 句不写客服套话。comments 混搭急催、夸赞、阴阳鸽王、蹲后续与跑题提问，至少 1 条用 replyTo 形成楼中楼。\n'
    + '直接输出纯 JSON：{"authorReply":"博主回应","comments":[{"author":"昵称","content":"评论","likes":18,"replyTo":""}]}',
});

// 我发笔记/评论后——评论区围观「我」的内容（贴合博主关系：铁粉/已关注像自来水）。
registerPromptTemplate({
  id: 'red.echo', appId: 'red', appName: '小红书', name: '我的笔记·评论回响',
  desc: '我发笔记或评论后生成围观评论与涨粉掉粉判定。',
  vars: [
    { key: 'title', desc: '笔记标题' },
    { key: 'mine', desc: '我刚发出的内容' },
    { key: 'fans', desc: '我当前粉丝数' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '评论条数' },
  ],
  default: '「我」在小红书公开发表了内容，生成 {{count}} 条评论区反应与涨粉判定。\n\n笔记：《{{title}}》\n\n我的内容：\n{{mine}}\n\n当前粉丝数：约 {{fans}}\n\n此刻的世界：\n{{worldBlock}}\n\n生态浓度：\n{{eco}}\n\n'
    + '粉丝越多围观越杂、挑刺也越多。comments 紧扣「我」的内容细节，混搭夸赞、求链接教程、实测质疑、挑刺抬杠、酸话与怀疑恰饭，至少 1 条带 replyTo。fansDelta 按内容质量与翻车风险给整数增减，爆款给较大正数，翻车可为负。\n'
    + '直接输出纯 JSON：{"comments":[{"author":"昵称","content":"评论","likes":24,"replyTo":""}],"fansDelta":65}',
});

// ③商单联动——粉丝达阈值，品牌方私信邀约商务合作（记入日历跟进）。
registerPromptTemplate({
  id: 'red.brandDeal', appId: 'red', appName: '小红书', name: '品牌商单私信邀约',
  desc: '粉丝达阈值后生成品牌商务人设与私信邀约开场白。',
  vars: [
    { key: 'fans', desc: '我当前粉丝数' },
    { key: 'niche', desc: '我的内容方向' },
    { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '「我」的小红书粉丝达到 {{fans}}，一位品牌或机构商务发来带货合作私信。\n\n我的内容方向：{{niche}}\n此刻的世界：\n{{worldBlock}}\n\n'
    + '结合世界观设计可信的本地品牌或商号 brand、商务昵称 agentName 与一句人设 persona。greeting 写 2~4 句商务私信开场：热情专业中透出真实套路，如试探报价、提置换或排期要求、顺带画饼后续长约。\n'
    + '直接输出纯 JSON：{"brand":"品牌名","agentName":"商务昵称","persona":"商务人设","greeting":"私信开场白"}',
});

// ③薯条投流——「我」发笔记后花钱投薯条推流，看曝光/点赞/涨粉滚动反馈。
registerPromptTemplate({
  id: 'red.touliu', appId: 'red', appName: '小红书', name: '薯条投流数据复盘',
  desc: '笔记投放付费推流后的漏斗数据与复盘小结。',
  vars: [
    { key: 'title', desc: '被投流的笔记标题' },
    { key: 'amount', desc: '投放金额档位' },
    { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '笔记《{{title}}》完成了 {{amount}} 档位的薯条推流，生成投放数据复盘。\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '投流效果视标题钩子、内容卖点与运气分化，可能放大起爆也可能点击惨淡。impressions、clicks、newLikes、newFans 保持真实转化漏斗比例，verdict 用一句带情绪的实话点破是跑爆、回本还是打水漂。\n'
    + '直接输出纯 JSON：{"impressions":"1.8万","clicks":"1420","newLikes":"215","newFans":38,"verdict":"投放小结"}',
});

// ④平台活动——话题挑战征集，世界里的博主纷纷参与上墙冲榜。
registerPromptTemplate({
  id: 'red.activity', appId: 'red', appName: '小红书', name: '平台活动·话题挑战投稿',
  desc: '围绕平台活动话题生成一批各分层博主的参与投稿。',
  vars: [
    { key: 'topic', desc: '活动话题' },
    { key: 'desc', desc: '活动说明' },
    { key: 'cast', desc: '世界里可能参与的角色' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'count', desc: '生成几篇参与投稿' },
  ],
  default: '平台发起话题挑战 #{{topic}}，活动说明：{{desc}}。生成 {{count}} 篇各路博主的参与投稿。\n\n可能参与人物：\n{{cast}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '切口与动机错开：有人认真交作业、有人蹭流量硬贴话题、商家借机推新品、有人反向整活吐槽。每篇 activityTag 统一填「{{topic}}」，topics 包含该话题，配齐 authorType、category、likes、collects、imgCount 与 20~40 字中文 coverDesc。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 篇：[{"author":"昵称","authorType":"normal|kol|merchant","title":"标题","body":"正文","category":"分类","topics":["{{topic}}"],"likes":"540","collects":"120","imgCount":4,"coverDesc":"中文封面描述","activityTag":"{{topic}}"}]',
});

// __RED_PLAN__

registerApiPlan({
  appId: 'red', appName: '小红书',
  features: [
    { id: 'feed', name: '笔记流', desc: '一次刷出一批图文笔记（核心）', defaultOn: true, standalone: true },
    { id: 'comments', name: '评论区', desc: '点开笔记时生成评论楼中楼', defaultOn: true, standalone: true },
    { id: 'echo', name: '内容回响', desc: '我发笔记/评论后，让评论区围观+涨粉掉粉', defaultOn: true, standalone: true },
    { id: 'persona', name: '角色开号', desc: '指定世界角色注册小红书发首作', defaultOn: true, standalone: true },
    { id: 'urge', name: '催更', desc: '催某博主更新，博主下场回应+粉丝起哄', defaultOn: true, standalone: true },
    { id: 'brandDeal', name: '商单邀约', desc: '达粉丝阈值，品牌商务私信邀约（记入日历）', defaultOn: true, standalone: true },
    { id: 'touliu', name: '薯条投流', desc: '给笔记投流，看曝光/涨粉数据复盘', defaultOn: true, standalone: true },
    { id: 'activity', name: '话题挑战', desc: '平台活动征集，世界博主参与冲榜', defaultOn: true, standalone: true },
    { id: 'syncWb', name: '同步到世界书', desc: '把看过的笔记写进角色卡主世界书，正文可读', defaultOn: false, standalone: false },
  ],
  counts: [
    { key: 'feedCount', name: '笔记流数量', desc: '一次刷几篇笔记', def: 10, min: 4, max: 24 },
    { key: 'commentCount', name: '评论数', desc: '点开笔记生成几条评论', def: 8, min: 3, max: 24 },
    { key: 'echoCount', name: '回响评论数', desc: '我发声后生成几条评论', def: 8, min: 3, max: 24 },
    { key: 'urgeCount', name: '催更评论数', desc: '催更生成几条粉丝评论', def: 8, min: 3, max: 24 },
    { key: 'activityCount', name: '活动投稿数', desc: '话题挑战生成几篇参与笔记', def: 8, min: 3, max: 18 },
  ],
  triggers: [
    { btn: '刷新/分类/搜索（出一批笔记）', icon: 'fa-rotate', feats: ['feed'], counts: ['feedCount'] },
    { btn: '点开笔记（评论楼中楼）', icon: 'fa-comment-dots', feats: ['comments', 'syncWb'], counts: ['commentCount'] },
    { btn: '我发笔记/评论后回响', icon: 'fa-heart', feats: ['echo'], counts: ['echoCount'] },
    { btn: '指定角色开号', icon: 'fa-user-plus', feats: ['persona'] },
    { btn: '催更（博主下场回应）', icon: 'fa-bullhorn', feats: ['urge'], counts: ['urgeCount'] },
    { btn: '商单邀约（记日历）', icon: 'fa-certificate', feats: ['brandDeal'] },
    { btn: '薯条投流复盘', icon: 'fa-megaphone', feats: ['touliu'] },
    { btn: '话题挑战投稿', icon: 'fa-hashtag', feats: ['activity'], counts: ['activityCount'] },
  ],
});

}

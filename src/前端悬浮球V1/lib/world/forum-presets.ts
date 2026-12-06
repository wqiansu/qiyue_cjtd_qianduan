import type { BoardType } from './forum-store';

export type ForumPreset = {
  key: string;
  name: string;
  type: BoardType;
  icon: string;
  desc: string;
  prompt: string;   // 注入 {{boardRule}}：补充该板块特色
};

export const FORUM_PRESETS: ForumPreset[] = [
  {
    key: 'gossip', name: '八卦茶话室', type: 'forum', icon: 'fa-comments',
    desc: '匿名八卦版：小道消息、暗流猜测、名场面复盘与真假难辨的坊间传闻。',
    prompt: '匿名八卦交流版。发帖以吃瓜群众、半遮半掩的知情人、考古党与求锤路人为主，聚焦公开圈子的人物站队、合作翻车、突发传闻、排面之争与旧账翻盘。保留传闻的真假掺半与信息差，不泄露无人目击的私域；楼下须有求证党、洗白粉、反串黑与乐子人互撕，语感跟随当前世界观包。',
  },
  {
    key: 'idol', name: '赛事与打榜区', type: 'match', icon: 'fa-crown',
    desc: '竞技、排位、选拔与公开对决的战报与支持者讨论区。',
    prompt: '赛事与公开排位讨论区，类型=赛事。生成贴合世界观的公开竞技、选拔、比武、公演或排位战报，写清对阵双方、临界转折、赛果与排位震荡。metadata 含 teamA、teamB、score、winner、round、mvp。回帖呈现看台生态：赢家吹捧、输家怪裁判场地或状态找借口、押错盘痛骂、战术党死抠失误或变阵。',
  },
  {
    key: 'paper', name: '世界周刊', type: 'news', icon: 'fa-note-sticky',
    desc: '公开媒体与专栏合辑：头条速报、风向评论、行业动态与读者来信。',
    prompt: '综合报纸周刊版，类型=报纸。生成一期完整刊物，metadata 含 issueNumber 与 articles 数组，每篇含 title、content、author、column，载体与栏目严格本土化。要闻克制实录，时评锋利带立场，商情给具体涨跌，市井有烟火气，读者来信须观点对撞；未经坐实的动向一律标明坊间传闻。',
  },
  {
    key: 'club', name: '结社与活动版', type: 'forum', icon: 'fa-people-group',
    desc: '小队、社团、公会或同好结社的招新、组队、活动筹备与日常吐槽。',
    prompt: '同好结社、小队与社团交流版。发帖围绕招新画饼、临时缺人救场、经费场地扯皮、管事吐槽、分工不均抱怨与老成员复盘踩坑，组织名、规矩与身份取自绑定设定，楼下常有内部人拆台或外人劝退。',
  },
  {
    key: 'market', name: '集市与拼单区', type: 'forum', icon: 'fa-money-bill-transfer',
    desc: '好物拼单、二手转让、装备/日常补给避雷、物价行情与代购求助。',
    prompt: '生活交易与拼单求助版。发帖围绕日常补给比价、器物装备真假鉴宝、二手闲置回血、商路延误涨价吐槽、黑店挂人避雷与拼单凑数，货币、度量衡与物品名贴合当前世界观；楼下常有狠砍价、内行指真伪与同病相怜维权。',
  },
  {
    key: 'tree', name: '深夜树洞', type: 'forum', icon: 'fa-comment-dots',
    desc: '匿名倾诉版：难以启齿的心事、迷茫、人际纠结与陌生人的真实回应。',
    prompt: '匿名树洞版。发帖者吐露难以对熟人启齿的现实困局、人际试探、前途迷茫、嫉妒羞愧或微小崩溃，落到具体处境而非空洞抒情。回帖拒绝鸡汤说教，混搭共情拍肩、犀利泼冷水指盲区、实操支招与偏题讲自己更惨经历的陌生人。',
  },
  {
    key: 'beauty', name: '风尚与美学版', type: 'forum', icon: 'fa-palette',
    desc: '穿搭、妆造、器物审美、空间布置与造型评议。',
    prompt: '审美与风尚交流版。发帖涵盖服饰制式剪裁、妆造配色、器物工料、宴会公开着装评议与实拍分享，讨论落到面料、版型、配饰、场合适配与溢价值不值；有真夸有挑刺，追捧潮流与嫌俗气并存。',
  },
  {
    key: 'tech', name: '奇物与实验版', type: 'forum', icon: 'fa-flask',
    desc: '新奇发明、道具、配方、技术测评与实验翻车现场。',
    prompt: '奇物、技术、道具与配方研发交流版。发帖涵盖新品配方实测、拆解质疑、参数争论、翻车事故复盘与安全避坑，硬核行话与搞笑翻车并存，原理遵循绑定设定，楼下常有老手指出低级操作失误。',
  },
  {
    key: 'rank', name: '避雷与种草榜', type: 'rank', icon: 'fa-ranking-star',
    desc: '带打分的民间榜单：餐馆、好物、委托、作品或服务的口碑测评与避雷。',
    prompt: '民间评分与避雷榜，类型=榜单评分。围绕贴合世界观的主题列出有序榜单，每条给 1~5 分与一句带具体口味、耗时、价格或暗坑细节的短评，高分推荐与低分避雷并存。metadata 含 title 与 items 数组，优先复用绑定设定实体名。',
  },
  {
    key: 'qa', name: '百晓问答', type: 'qa', icon: 'fa-circle-question',
    desc: '深度问答版：「如何评价…」「…是种怎样的体验」，内行科普与抖机灵齐飞。',
    prompt: '深度问答版，类型=问答。生成一个存在信息差或价值分歧的问题与 3~5 个风格迥异的高赞回答，涵括亲历者细节复盘、业内老手拆利害、唱反调泼冷水与简短毒舌抖机灵。metadata 含 question 与 answers 数组，体现不同身份的盲区、立场与暗中互怼。',
  },
];

export function getForumPreset(key: string): ForumPreset | undefined {
  return FORUM_PRESETS.find(p => p.key === key);
}

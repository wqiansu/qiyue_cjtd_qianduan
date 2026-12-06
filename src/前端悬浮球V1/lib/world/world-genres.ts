// 世界线题材通用化（world-genres.ts）
// 13 档通用题材，默认 'auto' 跟随当前世界观包与绑定设定；切题材＝「一键换装」，只提供称谓与题材风味参考，
// 不写死具体角色/地名（具体专名一律以绑定世界书为准）。
export type WorldGenre = {
  key: string;
  name: string;        // 题材名
  emoji: string;
  blurb: string;       // 一句话定位（选择器展示）
  orgLabel: string;    // 「势力/组织」这一层叫什么
  orgExamples: string; // 该题材下组织的典型形态
  venueLabel: string;  // 「场所/据点」叫什么
  rankLabel: string;   // 「榜单/评价体系」叫什么
  festivalFlavor: string; // 节庆/时令的风味
  toneHint: string;    // 该题材推演基调补充
};

export const WORLD_GENRES: WorldGenre[] = [
  {
    key: 'auto', name: '随世界观包与设定（默认）', emoji: '🧭',
    blurb: '不额外套题材外壳，直接跟随当前世界观包与绑定世界书',
    orgLabel: '各方势力 / 组织', orgExamples: '当前设定中的公会、机构、家族、社团或派系',
    venueLabel: '常驻场所 / 据点', rankLabel: '声望 / 热度 / 公开评议',
    festivalFlavor: '按设定时令、节庆与周期性公共活动走',
    toneHint: '完全遵循当前世界观包与绑定世界书的固有规则、术语与基调，不强加外部题材套路。',
  },
  {
    key: 'xianxia_campus', name: '仙侠×校园（霜月风味）', emoji: '🌸',
    blurb: '现代仙宫 + 日式校园，明亮甜蜜喜剧日常',
    orgLabel: '宫殿 / 社团', orgExamples: '掌管不同事务的仙宫、学院里的委员会与社团',
    venueLabel: '宫殿 / 教室 / 灵地', rankLabel: '万花镜打榜（形体之美 / 心灵之美 / 总选举）',
    festivalFlavor: '校园祭 / 体育祭 / 总选举 / 节气灵宴 / 修学旅行',
    toneHint: '现代仙侠×日式校园恋爱喜剧，修仙服务于生活情趣与笑点，明亮轻快。',
  },
  {
    key: 'xianxia', name: '仙侠修真', emoji: '⚔️',
    blurb: '洞天福地、宗门传承、灵脉资源与道途争锋',
    orgLabel: '宗门 / 仙府', orgExamples: '各大修真宗门、散修联盟、丹器世家、坊市商会',
    venueLabel: '洞府 / 灵峰 / 坊市 / 秘境', rankLabel: '天骄榜 / 宗门贡献 / 丹会名次',
    festivalFlavor: '宗门大比 / 秘境开启 / 灵物拍卖会 / 论道大会',
    toneHint: '仙途机缘与宗门人情并重，资源争夺、闭关破境与师承因果并行。',
  },
  {
    key: 'modern', name: '现代都市', emoji: '🏙️',
    blurb: '写字楼、街巷小店、社交网络的当代都市生活',
    orgLabel: '公司 / 圈子', orgExamples: '公司部门、行业圈子、兴趣社群、朋友圈',
    venueLabel: '写字楼 / 街区 / 店铺', rankLabel: '热搜 / 业绩榜 / 口碑评分',
    festivalFlavor: '节假日 / 行业峰会 / 演出展演 / 促销季',
    toneHint: '当代都市生活流，职场、生计、人际与社交舆论交织，自然写实。',
  },
  {
    key: 'jp_campus', name: '日式校园', emoji: '🎒',
    blurb: '樱花、社团、文化祭的青春校园',
    orgLabel: '班级 / 社团', orgExamples: '各年级班级、体育社与文化社、学生会',
    venueLabel: '教室 / 部室 / 天台 / 商店街', rankLabel: '社团人气 / 校内话题 / 考试排名',
    festivalFlavor: '入学式 / 文化祭 / 体育祭 / 修学旅行 / 毕业式',
    toneHint: '青春校园群像，社团活动、考试压力与微妙人际交织。',
  },
  {
    key: 'west_fantasy', name: '西幻冒险', emoji: '🧙',
    blurb: '冒险者公会、魔法学院、城镇与迷宫的奇幻世界',
    orgLabel: '公会 / 学派 / 领地', orgExamples: '冒险者公会、魔法学派、骑士团、商会、教会',
    venueLabel: '城镇 / 酒馆 / 公会大厅 / 迷宫', rankLabel: '冒险者等级 / 悬赏榜 / 声望',
    festivalFlavor: '收获祭 / 竞技会 / 讨伐季 / 集市庆典',
    toneHint: '剑与魔法的冒险日常与城镇运转：委托、债务、装备维护、流言与同伴摩擦并存。',
  },
  {
    key: 'apocalypse', name: '末世废土', emoji: '☢️',
    blurb: '避难所、稀缺物资、外部威胁下的求生秩序',
    orgLabel: '避难所 / 武装派系', orgExamples: '幸存者营地、拾荒队、商队、避难所执政层',
    venueLabel: '避难所 / 废墟 / 哨站 / 黑市', rankLabel: '配给等级 / 贡献值 / 通缉与悬赏',
    festivalFlavor: '补给日 / 易物集市 / 联防换班 / 纪念日',
    toneHint: '稀缺与风险驱动一切：物资调度、猜忌合作、防线损耗与微弱人情并存，允许真实损失与艰难取舍。',
  },
  {
    key: 'palace', name: '宫廷权谋', emoji: '👑',
    blurb: '深宫、朝堂、位分、门阀与暗流博弈',
    orgLabel: '宫苑 / 党派 / 门阀', orgExamples: '各宫势力、朝堂党派、外戚世家、内廷司局',
    venueLabel: '宫苑 / 朝堂 / 暖阁 / 园林', rankLabel: '位分 / 恩宠 / 门第声望 / 朝议风向',
    festivalFlavor: '选秀 / 千秋节 / 宫宴 / 祭典 / 秋狝',
    toneHint: '机锋暗藏、礼法森严：人情往来背后皆有筹码、失势风险与信息差，步步为营。',
  },
  {
    key: 'wuxia', name: '武侠江湖', emoji: '🗡️',
    blurb: '门派、镖局、恩怨、义气与江湖规矩',
    orgLabel: '门派 / 帮会 / 镖局', orgExamples: '名门大派、镖局、帮派、山庄、官府捕快',
    venueLabel: '客栈 / 山门 / 渡口 / 茶肆', rankLabel: '兵器谱 / 侠名榜 / 江湖花红',
    festivalFlavor: '武林大会 / 论剑 / 镖会 / 庙会',
    toneHint: '恩怨分明、快意与代价并存：人情债、门派倾轧、旧仇新怨与侠义抉择交错。',
  },
  {
    key: 'scifi', name: '星际科幻', emoji: '🚀',
    blurb: '星舰、殖民星、企业财团与 AI 治理的星际时代',
    orgLabel: '舰队 / 阵营 / 财团', orgExamples: '星际舰队、殖民议会、跨星系企业、AI 节点',
    venueLabel: '星舰 / 空间站 / 殖民星 / 轨道港', rankLabel: '军衔 / 信用评级 / 航线控制权',
    festivalFlavor: '跃迁窗口 / 星际博览 / 航线通航 / 建星纪念',
    toneHint: '高技术与远距离通讯延迟下的秩序运转：资源航线、协议博弈与边疆日常交织。',
  },
  {
    key: 'cthulhu', name: '克苏鲁诡秘', emoji: '🐙',
    blurb: '禁忌知识、异常征兆、调查员与脆弱理智',
    orgLabel: '结社 / 调查组 / 教会', orgExamples: '神秘学结社、调查小队、地方警署、古物学会',
    venueLabel: '古宅 / 档案室 / 雾港 / 疗养院', rankLabel: '学界声望 / 秘闻层级 / 异常警戒',
    festivalFlavor: '晦夜祭 / 古物拍卖 / 学会年会 / 潮汐异象',
    toneHint: '理性表象下的细微违和与不可名状之压迫：线索零碎、证词矛盾、追查伴随精神与现实代价。',
  },
  {
    key: 'pastoral', name: '田园经营', emoji: '🌾',
    blurb: '农场、小镇、手艺作坊与四季耕作',
    orgLabel: '村落 / 商会 / 作坊', orgExamples: '小镇居民、农会、手工艺作坊、集市摊主',
    venueLabel: '农场 / 小镇 / 集市 / 河岸', rankLabel: '丰收评比 / 口碑小店 / 手艺名声',
    festivalFlavor: '春耕祭 / 丰收节 / 赶集日 / 四季庆典',
    toneHint: '天时收成与邻里烟火：农时紧迫、集市行情、手艺打磨与人情互助交织。',
  },
  {
    key: 'mystery', name: '悬疑推理', emoji: '🔍',
    blurb: '事务所、案件、证物、动机与反转',
    orgLabel: '事务所 / 警局 / 报社', orgExamples: '侦探事务所、警署、报社、律所、地方名流圈',
    venueLabel: '事务所 / 现场 / 街区 / 档案馆', rankLabel: '破案声望 / 报端头条 / 嫌疑视线',
    festivalFlavor: '城市庆典 / 展演 / 悬案周年 / 拍卖夜',
    toneHint: '物证、时间线与人的隐秘动机驱动推进：假线索、证词漏洞与局势反转环环相扣。',
  },
  {
    key: 'ancient', name: '历史古代', emoji: '🏯',
    blurb: '市井、书院、官府与节令的古代社会',
    orgLabel: '书院 / 行会 / 官署', orgExamples: '书院同窗、商帮行会、乡绅宗族、地方衙门',
    venueLabel: '书院 / 坊市 / 府邸 / 渡口', rankLabel: '科举名次 / 文名声望 / 商帮资历',
    festivalFlavor: '上元灯节 / 科举放榜 / 庙会 / 节气宴',
    toneHint: '古代礼俗、生计与仕途人情：岁时节令、商路赋税与文人市井百态并存。',
  },
];

export function getWorldGenre(key?: string): WorldGenre {
  return WORLD_GENRES.find(g => g.key === key) || WORLD_GENRES[0];
}
// 换装块：拼进推演 system，让 AI 用该题材对味的称谓与风味（不写死具体专名，专名仍读绑定世界书）。
export function buildGenreBlock(key?: string): string {
  const g = getWorldGenre(key);
  if (g.key === 'auto') {
    return `【世界线题材】${g.toneHint}`;
  }
  return `【世界线题材·${g.name}】${g.toneHint}\n`
    + `· 组织层称「${g.orgLabel}」（如：${g.orgExamples}）；场所称「${g.venueLabel}」；评价体系用「${g.rankLabel}」；节庆时令偏「${g.festivalFlavor}」。\n`
    + `· 以上是命名与风味的换装参考；具体的组织名/地名/人名/职能一律以绑定设定为准，勿套用其他作品专名。`;
}

// ============================================================================
// cijian-v2-seed.ts — 「此间天地V2」专属角色卡真源初始化与默认世界书绑定中心
//
// 职责：
//   1. 自动识别当前角色卡绑定的主世界书（getCurrentCardPrimaryWorldbook），
//      将全部世界 App、分类/分区、世界演化、读取上下文默认关联到对应世界书条目；
//   2. 严格保留用户手动绑定：默认采用「增量并集」策略，绝不覆盖用户手动增删的条目；
//      仅在用户主动点「重置为默认」时恢复基线；
//   3. 预置全部 33 位仙主档案（绑定各自「角色档案X_姓名」）到统一通讯录，
//      并在微信中预建全部 33 位仙主单聊 + 7 个默认群聊（1 全体大群 + 六大宫殿分群），供玩家自由选择开聊；
//   4. 补齐霜月仙宫默认世界观包、主角默认档案、云顶仙居收货地址、8 处核心演化地点、
//      6 大宫殿职责与骨架、世界论坛 6 核心板块、小红书/B站默认简介与日历（134 节日 + 33 仙主生日 + 万花镜企划 + 二年A班周课表）。
// ============================================================================
import { readWorldJson, writeWorldJson } from './world-store';
import { getCurrentCardPrimaryWorldbook, wbEntryKey, parseWbEntryKey } from './worldbook';
import { getActiveWorldPackId, setActiveWorldPack } from './world-pack';
import { getGlobalReadConfig, setGlobalReadConfig } from './read-config';
import { getCatWbKeys, setCatWbBulk } from './world-prompts';
import { getContacts, getUserContact, upsertContact, upsertContactsBulk, type WorldContact } from './contacts';
import { listChats, createChat, deleteChat, getMessages, updateChatSettings, getWxSettings, updateWxSettings } from './wechat-store';
import { getCallSettings, updateCallSettings } from './call-store';
import { getForumSettings, updateForumSettings, getBoards, createBoard } from './forum-store';
import { FORUM_PRESETS } from './forum-presets';
import { getRedSettings, updateRedSettings, getProfile as getRedProfile, updateProfile as updateRedProfile } from './red-store';
import { getBiliSettings, updateBiliSettings, getProfile as getBiliProfile, updateProfile as updateBiliProfile } from './bili-store';
import { getSettings as getTangxinSettings, updateSettings as updateTangxinSettings } from './tangxin-store';
import { getXmSettings, updateXmSettings } from './xmly-store';
import { getTbSettings, updateTbSettings } from './taobao-store';
import { getMtSettings, updateMtSettings } from './meituan-store';
import { getFanSettings, updateFanSettings } from './fanfan-store';
import { getBrowserSettings, updateBrowserSettings } from './browser-store';
import { getTheaterConfig, saveTheaterConfig } from './theater-store';
import { getCalSettings, updateCalSettings, addMemosBulk, getMemos, deleteMemo } from './cal-store';
import { getDiarySettings, updateDiarySettings } from './diary-store';
import { getWkbSettings, updateWkbSettings } from './wkb-store';
import { getWStateConfig, saveWStateConfig, getWorldState, saveWorldState, seedPalaceEntities } from './world-state-store';
import { getEvoConfig, saveEvoConfig, type EvoWbRef } from './evolution-store';
import { getPlaces, addPlace, editPlace } from './place-store';
import { getWorldClock, setWorldClock } from './world-clock';
import { FESTIVALS } from './festival-table';

const LS_SEED_MARK = '_th_world_cijian_v2_seed_v1';

export type CijianImmortalSeed = {
  idx: number;
  name: string;
  palace: string;
  birthday: string; // e.g. '3月14日'
  identity: string;
  note: string;
  appearance: string;
  wbEntry: string;
  eventWbEntry: string;
  tags: string[];
};

const RAW_IMMORTALS: readonly [number, string, string, string, string, string, string][] = [
  [1, '清惜', '谪仙宫', '3月14日', '谪仙宫仙主、第一仙主、二年A班文艺委员', '温室软妹的娇气外壳下藏着早熟身心与贪欲的谪仙宫团宠，极度渴望亲密与关注却总带着笨拙害羞；家庭定位：谪仙宫全员掌心宠溺的娇气早熟软妹幼妹。', '171cm，骨架纤细，幼态甜美与熟美肉感错位的沙漏曲线；纯白顺直长发垂过臀部，蓝白大眼瞳孔中心天生浮现六角雪花印记。'],
  [2, '梦清月', '凝霜宫', '8月15日', '凝霜宫仙主、第二仙主、古典文学老师', '端庄博学、运筹帷幄的可靠智囊，私下慵懒黏人、坦荡追求欢愉并把亲密当作学问来文雅品味的腹黑引导者；家庭定位：文雅大姐与军师智囊。', '172cm，骨架纤细修长、温软丰腴；黑色波浪长卷发垂至腰间，沁着墨香与兰花香，温润鹅蛋脸配琥珀色杏眼。'],
  [3, '雪千璃', '葬花宫', '7月21日', '葬花宫仙主、第三仙主、学生会风纪委员长', '冷面高傲、口是心非的傲娇执法者，常拿校规和训斥掩饰嘴硬心软，背地里总偷偷替姐妹兜底；家庭定位：傲娇别扭的执法幼妹。', '173cm，高挑笔直；黑色及腰长直发一丝不乱，冷冽瓜子脸、细长上挑眼尾配深红瞳色。'],
  [4, '叶惊霜', '飞雪宫', '4月5日', '飞雪宫仙主、第四仙主、保健室校医', '慵懒包容、热衷于用“体温治疗”照顾大家的迷糊校医，越被依赖越被喂饱的温柔奉献者；家庭定位：全家私密疗愈港湾与母性校医长辈。', '170cm，骨肉匀称、丰厚绵软；暖棕色及腰长发松松编成麻花辫垂于身侧，温婉鹅蛋脸透着松弛暖意。'],
  [5, '师瑄瑄', '听风宫', '10月24日', '听风宫仙主、第五仙主、学生会外联部长', '主动热辣、游走在危险边缘的妖娆野火，背地里却会对着镜子练习纯爱告白的笨拙小女人；家庭定位：妩媚妖娆的风情小姨。', '173cm，骨架纤细却极度丰腴熟透；酒红色大波浪长卷发蓬松垂至臀上，精致瓜子脸配丰润微翘红唇。'],
  [6, '月曦', '凝霜宫', '9月9日', '凝霜宫仙主、第六仙主、二年A班班主任', '外表圣洁慈母，内里藏着极强留人私心与无底线溺爱，习惯借细致包办让姐妹离不开自己；家庭定位：全家核心精神定盘星与长辈母亲象征。', '174cm，端挺温润如羊脂暖玉；黑色柔滑长发于脑后挽成端庄高发髻并簪白玉步摇，温婉瓜子脸。'],
  [7, '陆雪琪', '葬花宫', '11月11日', '葬花宫仙主、第七仙主、二年A班体育委员', '孤直持剑、重诺守矩到近乎死板的清冷体育委员，拙于言辞只懂用行动默默护短；家庭定位：孤直守矩、默默撑腰的威严长姐。', '174cm，纤直修长、脊背如松；墨黑顺直长发垂至腰际，清隽冷艳瓜子脸配狭长深黑丹凤眼。'],
  [8, '红雨叶', '凝霜宫', '12月2日', '凝霜宫仙主、第八仙主、历史老师', '端庄冷艳、掌控全局的浴火红莲，偏偏生了张吓跑小奶猫的凶脸，把纵容藏在嫌弃与恶作剧中；家庭定位：外冷内热的当家掌舵长姐。', '175cm，双腿笔直高挑、丰腴熟美；黑色顺滑长发发尾泛暗红光泽，两颊碎发以暗红丝带优雅束起。'],
  [9, '曹艾青', '谪仙宫', '5月20日', '谪仙宫仙主、第九仙主、二年A班宣传委员', '疏离清冷、坚守秩序与感情洁癖的画者，习惯用留白距离藏起深沉独占固执的古典美人；家庭定位：守着画板的清冷表姐。', '172cm，古典清雅与丰腴熟软浑然一体；浅亚麻与墨色交织的微卷长发，作画时以青流苏木簪随手挽起。'],
  [10, '伊蕾娜', '邀月宫', '10月17日', '邀月宫仙主、第十仙主、二年A班副班长', '自诩理智旁观、贪财傲娇的天才魔女，却在背地里匿名宠溺姐妹，对连裤袜有执念的口嫌体正直；家庭定位：偷偷给零花钱的傲娇天才表姐。', '170cm，少女纤秀灵动与饱满曲线交融；灰白色顺直长发如月光丝缎，小巧瓜子脸配紫青色眼眸。'],
  [11, '唐紫苏', '飞雪宫', '4月1日', '飞雪宫仙主、第十一仙主、二年A班广播委员', '嚣张捣蛋、爱制造混乱的泡泡糖小恶魔，一遭强势反扑就瞬间腿软、怕孤单的敏感纸老虎；家庭定位：恶作剧不断的纸老虎幼妹。', '170cm，纤细骨架裹着丰腴S型曲线；墨黑及腰高马尾、发尾挑染暗紫，别着亮片星星发夹。'],
  [12, '星露', '凝霜宫', '4月2日', '凝霜宫仙主、第十二仙主、二年A班班长', '努力维持常识人底线、端庄守规的元气班长，抽屉里却锁着匿名树洞恋爱脑补小作文；家庭定位：私下藏着恋爱小作文的正经表姐。', '170cm，清爽元气仪态下裹着熟软沙漏身段；纯金灿亮长发扎成利落单马尾，柔和饱满鹅蛋脸。'],
  [13, '顾雪酥', '邀月宫', '11月2日', '邀月宫仙主、第十三仙主、二年A班饲育委员', '清冷仙子外壳下只认食物的护零食仓鼠，抱琴解馋、极易被一块点心投喂收买；家庭定位：只要有零食就让抱让揉的贪吃幼妹。', '172cm，皮肉丰盈软糯；墨黑浓密顺直长发泛绸缎光泽，耳侧松编两股小麻花辫。'],
  [14, '白舞', '邀月宫', '4月12日', '邀月宫仙主、第十四仙主、学生会会计', '贪财好赌、爱甩算账黑话的混不吝酒鬼，暗地里默默为全宗兜账兜底的深情大姐姐；家庭定位：最护短兜底的实干二姐。', '172cm，斜倚慵懒如被酒泡软的翠竹；浅棕色蓬松微卷长发随手扎成单马尾，成熟温润鹅蛋脸配桃花眼。'],
  [15, '竹清清', '葬花宫', '10月31日', '葬花宫仙主、第十五仙主、二年A班图书委员', '生人勿近、自带夜视眼与猫耳发箍小秘密的冷面黑猫系图书委员，一被顺毛就软到失控；家庭定位：一被顺毛就化成软水的黑猫幼妹。', '174cm，窄肩细骨、步态轻巧如纯黑灵猫；纯黑长发高扎单马尾，散落及臀，清冷干净。'],
  [16, '晏舒秋', '邀月宫', '10月23日', '邀月宫仙主、第十六仙主、二年A班卫生委员', '嘴上刻薄嫌弃、怕麻烦却亲手操持烟火日常的慵懒大姐姐，敏感体质一被贴近便丢盔弃甲；家庭定位：嘴碎但操持日常的暖心二姐。', '172cm，高挑细骨架覆着丰润绵软皮肉；纯黑细软长发于脑后低位随手挽成松散盘发。'],
  [17, '泠幽', '听风宫', '11月18日', '听风宫仙主、第十七仙主、学生会会长', '说一不二、靠冰美式熬夜批公文的高傲女王，私下用VIP小号狂赞妹妹帖子、吃软不吃硬；家庭定位：铁腕威严的学生会长大姐。', '176cm，高挑舒展、自带压场女王气度；及膝银白色波浪长卷发浓密蓬松如流银飞瀑。'],
  [18, '颜雪薇', '葬花宫', '4月20日', '葬花宫仙主、第十八仙主、二年A班风纪委员', '易碎的名贵瓷器、死要面子却嘴硬心软的古典风纪委员，清高矜贵却爱暗中护短；家庭定位：爱面子却最好欺负的古典幼妹。', '170cm，冷白娇贵面容与丰熟饱满身段形成鲜明错位；墨黑长发盘成繁复精致百合髻。'],
  [19, '羽柔子', '葬花宫', '6月1日', '葬花宫仙主、第十九仙主、学生会副会长', '把仙宫当游乐场的活力少女，坦诚率真、越被禁止越当场做给你看的快门狂魔；家庭定位：精力无限的鬼马同辈。', '176cm，高挑修长极具运动张力；纯黑长直发高扎利落马尾垂至腰间，轻巧瓜子脸配微挑桃花眼。'],
  [20, '沐清雨', '邀月宫', '9月10日', '邀月宫仙主、第二十仙主、家政老师', '掌管仙宫热汤与烟火气的端庄家政老师，端方克制的温柔外壳下渴求卸下防备；家庭定位：掌管全家膳食的温存主母长辈。', '170cm，丰腴饱满、温婉知性；深栗色及腰中长发发尾微卷，右侧长发柔顺别在耳后。'],
  [21, '幻琉璃', '谪仙宫', '6月6日', '谪仙宫仙主、第二十一仙主、二年A班文娱委员', '满脑子中二剧本、自诩天下第一的戏精小太阳，极度要强却一被抱住顺毛就全塌；家庭定位：给点阳光就灿烂的开心果幼妹。', '170cm，骨架纤细笔挺自带舞台张力；深棕色微卷高马尾，圆润俏丽鹅蛋脸配晚霞橙色杏眼。'],
  [22, '明月歌', '听风宫', '7月23日', '听风宫仙主、第二十二仙主、电竞社社长', '抢C位的夏日元气一号玩家，热衷用游戏胜负和黑客技术换贴贴，最怕独自一人；家庭定位：活力四射的电竞潮妹同辈。', '168cm，暖调小麦色健康肌肤；灿烂浅金双马尾、发尾挑染浅粉与冰蓝，洋溢盛夏阳光气息。'],
  [23, '绯樱', '邀月宫', '5月2日', '邀月宫仙主、第二十三仙主、二年A班生活辅导员', '将包容与服侍视为最高修行的完美专属女仆，底下藏着怕孤独、怕不被需要的黏人依赖；家庭定位：黏人专属女仆幼妹。', '172cm，高贵顺从的女仆气场；鲜艳绯红色顺滑长发用纯白发带扎成利落高马尾。'],
  [24, '幽兰', '听风宫', '3月12日', '听风宫仙主、第二十四仙主、摄影部部长', '隐身镜头后记录姐妹光影的怯懦观察者，害怕被遗忘、盼着被拉进光里与热闹中；家庭定位：躲在镜头后的丰腴害羞同辈。', '170cm，曲线丰腴如沙漏却气质安静；藏青靛蓝色微卷长发及腰，细丝带松垮束在脑后。'],
  [25, '苏墨墨', '听风宫', '8月11日', '听风宫仙主、第二十五仙主、轻小说同好会会长', '视万物皆素材、将日常化作轻小说的慵懒毒舌作家，随时瘫在沙发寻找依靠物；家庭定位：慵懒毒舌轻小说同辈。', '175cm，丰腴软糯、姿态慵懒松弛；丁香灰紫色微卷及腰长发随手轻挽。'],
  [26, '钟瑾', '谪仙宫', '10月10日', '谪仙宫仙主、第二十六仙主、二年A班美术委员、校园环境规划师', '供奉绝对对称与黄金比例的威严规划师，骨子里却渴望在亲密之人手里打破秩序；家庭定位：讲究空间秩序的强迫症小姨。', '175cm，端庄优雅如古典雕塑、步幅精准；铂金色微卷及腰长发盘成左右对称髻。'],
  [27, '婉音', '听风宫', '1月11日', '听风宫仙主、第二十七仙主、放送部部长/综艺导演', '幕后操盘、热衷策划整蛊综艺的狐狸导演与匿名“蒙面导师”，一被反制就哭唧唧求饶；家庭定位：爱整蛊的狐狸导演同辈。', '175cm，成熟丰腴柔骨自带控场气场；梅子紫色大波浪长发蓬松披散，常拿温润木笔松挽。'],
  [28, '醉扶摇', '邀月宫', '1月20日', '邀月宫仙主、第二十八仙主、调酒社指导老师', '泡在甜酒里、总借三分假醉讨拥抱的慵懒享乐猫，实则千杯不醉、最盼烟火陪伴；家庭定位：微醺求抱抱的迷人小姨。', '174cm，丰腴熟美、慵懒微醺风情；蜜金棕色大波浪长卷发，妩媚狐系瓜子脸配饱满红唇。'],
  [29, '柳书意', '凝霜宫', '12月12日', '凝霜宫仙主、第二十九仙主、古籍档案馆馆长', '端方守礼、清冷做派的孤本才女，私下嗜甜如命，爱拿古法考据或甜食当台阶；家庭定位：泡在古籍堆里嗜甜的才女小姨。', '170cm，高挑端方合古礼仕女仪态；墨色长发以木簪绾成温婉低盘发，古典秀雅鹅蛋脸。'],
  [30, '虞初见', '凝霜宫', '3月21日', '凝霜宫仙主、第三十仙主、天文社社长', '满口神谕、擅长用星象宿命包装撒娇请求的月之祭司，硬核天文满级、逢阴雨格外黏人；家庭定位：借占星撒娇的月之祭司同辈。', '170cm，空灵神秘占星祭司气质；银紫色长直发垂至腿弯，以雕星黑木簪松松挽起。'],
  [31, '秦筝', '谪仙宫', '8月12日', '谪仙宫仙主、第三十一仙主、民乐团指导老师', '清冷绝俗的古琴乐师与民乐团秦老师，听觉敏锐、私下爱把姐妹细响谱入减字谱暗码；家庭定位：清冷绝俗的民乐团秦老师。', '175cm，修长挺拔、清冷高洁如隔薄雾；墨黑色长直发垂至腰际，抚琴时以沉香木簪挽起鬓发。'],
  [32, '顾漫漫', '邀月宫', '12月22日', '邀月宫仙主、第三十二仙主、星见丘学园躺平部部长', '像晒化的树袋熊、理直气壮摆烂的慵懒仙主，情绪敏锐、总用暖意哄走焦虑的黏人精；家庭定位：趴在长辈身上摆烂的团宠幼妹。', '175cm，丰腴绵软、慵懒体态；银灰色大波浪长卷发垂至腰臀、细软蓬松带刚睡醒的自然微乱。'],
  [33, '玉含霜', '谪仙宫', '6月18日', '谪仙宫仙主、第三十三仙主、形体与舞蹈老师', '清冷自律、追求极致身韵的古典舞者，私下嘴软心软、精研形体与身韵美学；家庭定位：掌管全宗形体与古典舞韵的冷艳长姐。', '175cm，极致柔韧紧致、自带清冷气度；银蓝色长发利落盘成高丸子头或高马尾，清瘦冷艳瓜子脸。'],
];

export const CIJIAN_V2_IMMORTALS: readonly CijianImmortalSeed[] = RAW_IMMORTALS.map(
  ([idx, name, palace, birthday, identity, note, appearance]) => ({
    idx,
    name,
    palace,
    birthday,
    identity,
    note,
    appearance,
    wbEntry: `角色档案${idx}_${name}`,
    eventWbEntry: `[事件]角色${idx}_${name}_专属事件簿`,
    tags: [palace, '仙主', identity.includes('二年A班') ? '二年A班' : identity.includes('老师') ? '师长' : '星见丘'],
  }),
);

export const CIJIAN_V2_PROTAGONIST = {
  name: '圣女',
  gender: '女',
  identity: '霜月仙宫圣女、星见丘学园二年A班学生',
  persona: '霜月仙宫圣女、星见丘学园二年A班学生（外观年龄约18岁），与三十三位仙主同住云顶仙居，日常吐槽达人、游戏精通。',
  appearance: '身高172cm，黑色长发、黑瞳，白皙水嫩肌肤、精致瓜子脸，常着星见丘学园白衬衫与黑色百褶短裙。',
};

export const CIJIAN_V2_WECHAT_GROUPS: readonly { name: string; members: string[]; vibe: string }[] = [
  {
    name: '霜月仙宫·全体仙主群',
    members: RAW_IMMORTALS.map(r => r[1]),
    vibe: '霜月仙宫全员大群，三十三位仙主齐聚；日常刷屏、公告通知、万花镜打榜互吹、接龙吃瓜、喊人开黑与夜宵拼单，氛围热闹松弛又护短。',
  },
  {
    name: '谪仙宫',
    members: ['清惜', '曹艾青', '钟瑾', '秦筝', '幻琉璃', '玉含霜'],
    vibe: '谪仙宫宫内群（主掌美学与演艺）：聊舞台舞美、打歌服与订制丝袜裁制、形体拉伸排练与音律切磋，团宠清惜常被大家宠着。',
  },
  {
    name: '听风宫',
    members: ['泠幽', '师瑄瑄', '明月歌', '婉音', '幽兰', '苏墨墨'],
    vibe: '听风宫宫内群（主掌信息与传媒）：聊灵网热搜、万花镜打榜运营、综艺企划整蛊、吃瓜情报与电竞开黑，信息流速全宗最快。',
  },
  {
    name: '邀月宫',
    members: ['沐清雨', '绯樱', '晏舒秋', '顾雪酥', '醉扶摇', '顾漫漫', '伊蕾娜', '白舞'],
    vibe: '邀月宫宫内群（主掌后勤与财务）：聊仙宫膳食甜点、快递外卖流水、账本预算、衣物采买与摆烂躺平日常，烟火气最浓。',
  },
  {
    name: '飞雪宫',
    members: ['叶惊霜', '唐紫苏'],
    vibe: '飞雪宫宫内群（主掌医疗与研发）：聊保健室理疗养护、香膏丹丸配制、校园广播整活与神秘道具安全测试，慵懒又俏皮。',
  },
  {
    name: '葬花宫',
    members: ['雪千璃', '陆雪琪', '颜雪薇', '竹清清', '羽柔子'],
    vibe: '葬花宫宫内群（主掌风纪与体能）：聊学园风纪巡查、体能训练、柔术切磋与日常抓拍，嘴硬心软与精力爆棚齐飞。',
  },
  {
    name: '凝霜宫',
    members: ['月曦', '梦清月', '红雨叶', '星露', '柳书意', '虞初见'],
    vibe: '凝霜宫宫内群（主掌教务与学术）：聊星见丘学园课表教务、藏书阁典籍批注、星象占卜与班务琐事，端庄温润又暗藏溺爱。',
  },
];

// v1 曾预置过的 4 个非六宫群聊名：升级到 v2 时仅在「0 条消息」时自动清理，绝不删除已有聊天记录的群
const LEGACY_V1_GROUP_NAMES = new Set(['云顶仙居·一家人', '星见丘二年A班', '霜月仙宫议事厅', '万花镜打榜吃瓜群']);

// 六大宫殿标准职责（严格对齐《霜月仙宗设定》）
const CIJIAN_V2_PALACE_DUTIES: Record<string, string> = {
  谪仙宫: '主掌美学与演艺（清惜/曹艾青/钟瑾/秦筝/幻琉璃/玉含霜）',
  听风宫: '主掌信息与传媒（泠幽/师瑄瑄/明月歌/婉音/幽兰/苏墨墨）',
  邀月宫: '主掌后勤与财务（沐清雨/绯樱/晏舒秋/顾雪酥/醉扶摇/顾漫漫/伊蕾娜/白舞）',
  飞雪宫: '主掌医疗与研发（叶惊霜/唐紫苏）',
  葬花宫: '主掌风纪与体能（雪千璃/陆雪琪/颜雪薇/竹清清/羽柔子）',
  凝霜宫: '主掌教务与学术（月曦/梦清月/红雨叶/星露/柳书意/虞初见）',
};

// ===== 世界书条目映射（分层设计：全局 ctxWbKeys 负责 4 大底座，各 App 只挂本域增量条目；运行时按主世界书拼 key 并分块去重）=====
const CORE_WORLD_ENTRIES = ['世界观', '霜月仙宗设定', '星见丘学院设定', '角色速览'];
const HOME_WORLD_ENTRIES = [...CORE_WORLD_ENTRIES, '[DLC]云顶仙居_家'];

export const CIJIAN_V2_APP_WB_ENTRIES: Record<string, string[]> = {
  readGlobal: CORE_WORLD_ENTRIES,
  wstate: [...HOME_WORLD_ENTRIES, '万花镜_偶像企划名录', '[DLC]学年历_上半年', '[DLC]学年历_下半年'],
  evolution: [...HOME_WORLD_ENTRIES, '万花镜_偶像企划名录', '[DLC]学年历_上半年', '[DLC]学年历_下半年'],
  wechat: ['[DLC]云顶仙居_家'],
  call: ['[DLC]云顶仙居_家'],
  forum: ['万花镜_偶像企划名录', '[地点]015秘密八卦茶话室'],
  red: ['[DLC]云顶仙居_家', '万花镜_偶像企划名录'],
  bili: ['万花镜_偶像企划名录', '[地点]003镜花水月大舞台'],
  tangxin: ['NSFW档案', '[DLC]NSFW_总控与叙事节奏', '[地点]102万花灵欲阁'],
  xmly: ['NSFW档案', '[DLC]NSFW_总控与叙事节奏', '[DLC]NSFW套13_服装身体_ASMR'],
  taobao: ['[DLC]云顶仙居_家', '[地点]005云端商业街', '[地点]028云端高定秀场'],
  meituan: ['[DLC]云顶仙居_家', '[地点]002百味集市', '[地点]134灵石大超市'],
  fanfan: ['[地点]002百味集市', '[地点]034百味珍馐坊', '[地点]013云上茶庭', '[地点]066深夜解忧铺'],
  browser: ['万花镜_偶像企划名录', '[地点]010星海书库', '[地点]129灵网主基站塔'],
  theater: ['[DLC]云顶仙居_家', '叙事指南'],
  cal: ['[DLC]学年历_上半年', '[DLC]学年历_下半年', '星见丘学园周课表', '万花镜_偶像企划名录'],
  diary: ['[DLC]云顶仙居_家', '星见丘学园周课表'],
  wkb: ['叙事指南', '[DLC]云顶仙居_家', '万花镜_偶像企划名录'],
};

export const CIJIAN_V2_CAT_WB_ENTRIES: Record<string, Record<string, string[]>> = {
  taobao: {
    女装上衣: ['[DLC]穿搭套2_款式总库', '[DLC]穿搭套5_服饰设计库'],
    连衣裙: ['[DLC]穿搭套2_款式总库', '[DLC]穿搭套5_服饰设计库'],
    汉服古风: ['[DLC]穿搭套4_衣柜总控', '[DLC]穿搭套2_款式总库'],
    世界观服饰: ['[DLC]穿搭套4_衣柜总控', '[DLC]穿搭套3_战服总库', '[DLC]穿搭套1_普通穿搭生成规则'],
    仙家服饰: ['[DLC]穿搭套4_衣柜总控', '[DLC]穿搭套5_服饰设计库'],
    内衣家居服: ['[DLC]穿搭套1_内衣款式库', '[DLC]穿搭套5_内衣设计库'],
    睡衣丝袜: ['[DLC]穿搭套1_丝袜构建规则', '[DLC]穿搭套5_丝袜设计库'],
    鞋靴: ['[DLC]穿搭套1_鞋履构建规则', '[DLC]穿搭套5_高跟鞋设计库'],
    配饰珠宝: ['[DLC]穿搭套1_首饰构建规则', '[DLC]穿搭套5_首饰设计库'],
    情趣内衣: ['[DLC]穿搭套1_情趣款式库', '[DLC]穿搭套1_情趣穿搭生成规则'],
    诱惑制服: ['[DLC]穿搭套1_情趣款式库', '[DLC]穿搭套1_情趣穿搭生成规则'],
    cos写真服: ['[DLC]穿搭套1_情趣款式库', '[DLC]NSFW_服装与丝袜特写'],
    悦己玩具: ['[DLC]NSFW_道具_插入震动', '[DLC]NSFW_道具_感官配件'],
    情趣道具: ['[DLC]NSFW_道具_插入震动', '[DLC]NSFW_道具_约束具', '[DLC]NSFW_道具_家具台架'],
    束缚调教: ['[DLC]NSFW_道具_约束具', '[DLC]NSFW_道具_家具台架'],
  },
  red: {
    穿搭: ['[DLC]穿搭套1_普通穿搭生成规则', '[DLC]穿搭套1_衣物构建规则', '[DLC]穿搭套5_服饰设计库'],
    身材管理: ['肉体描写规则补充', '[DLC]偶像企划库_形体之美榜改选'],
    私服内搭: ['[DLC]穿搭套1_情趣穿搭生成规则', '[DLC]穿搭套1_内衣款式库', '[DLC]NSFW_服装与丝袜特写'],
    媚态写真: ['[DLC]穿搭套1_情趣款式库', '[DLC]NSFW_服装与丝袜特写'],
    悦己好物: ['[DLC]NSFW_道具_插入震动', '[DLC]NSFW_道具_感官配件'],
    姬圈日常: ['霜月仙宗设定', '[DLC]云顶仙居_家'],
  },
  bili: {
    舞蹈: ['万花镜_偶像企划名录', '[DLC]偶像企划库_秋季总选举'],
    音乐: ['万花镜_偶像企划名录', '[DLC]偶像企划库_岁末灵网大赏'],
    私语ASMR: ['NSFW档案', '[DLC]NSFW_呻吟拟声与淫语对白', '[DLC]NSFW套13_服装身体_ASMR'],
    声色剧场: ['NSFW档案', '[DLC]NSFW_呻吟拟声与淫语对白', '[DLC]NSFW_亲吻与口部侍奉专项'],
    热舞诱惑: ['[DLC]穿搭套1_情趣款式库', '[DLC]NSFW_服装与丝袜特写'],
    媚惑Cos: ['[DLC]穿搭套1_情趣款式库', '[DLC]NSFW_服装与丝袜特写'],
    百合美番: ['[DLC]NSFW_体位_双女百合', '[DLC]NSFW套17_综合玩法_女性向与女同'],
  },
  tangxin: {
    ASMR: ['[DLC]NSFW_呻吟拟声与淫语对白', '[DLC]NSFW_亲吻与口部侍奉专项', '[DLC]NSFW套13_服装身体_ASMR'],
    深夜电台: ['[DLC]NSFW_呻吟拟声与淫语对白', 'NSFW档案'],
    角色扮演: ['[DLC]NSFW_玩法_契约游戏'],
    私密: ['[DLC]NSFW_体位_双女百合', '[DLC]NSFW_服装与丝袜特写'],
  },
  xmly: {
    ASMR助眠: ['[DLC]NSFW套13_服装身体_ASMR', '[DLC]NSFW_呻吟拟声与淫语对白'],
    声控福利: ['[DLC]NSFW套13_服装身体_ASMR', '[DLC]NSFW_亲吻与口部侍奉专项'],
    夜谈私语: ['NSFW档案', '[DLC]NSFW_呻吟拟声与淫语对白'],
    双修引导: ['[DLC]NSFW_体位_双女百合', '[DLC]NSFW套17_综合玩法_女性向与女同'],
    国风音乐: ['[地点]003镜花水月大舞台', '万花镜_偶像企划名录'],
    电台夜话: ['[地点]066深夜解忧铺', '[地点]015秘密八卦茶话室'],
  },
  meituan: {
    世界观风味: ['[地点]034百味珍馐坊', '[地点]144玉盘珍馐宴'],
    世界观食材: ['[地点]007灵膳百草园', '[地点]070灵露采摘园'],
    世界观丹药: ['[地点]145百药堂', '[地点]149醉魂药榭'],
    计生情趣: ['[DLC]NSFW_道具_感官配件', '[DLC]NSFW_道具_插入震动'],
    奶茶果茶: ['[地点]013云上茶庭', '[地点]070灵露采摘园'],
    丽人SPA: ['[地点]025百花大浴场', '[地点]032瑶池汤泉'],
  },
  forum: {
    八卦茶话室: ['[地点]015秘密八卦茶话室', '万花镜_偶像企划名录'],
    赛事与打榜区: ['万花镜_偶像企划名录', '[DLC]偶像企划库_冬季总选举速报', '[DLC]偶像企划库_秋季总选举', '[DLC]偶像企划库_岁末灵网大赏'],
    霜月周刊: ['万花镜_偶像企划名录', '[DLC]学年历_上半年', '[DLC]学年历_下半年'],
    结社与活动版: ['星见丘学院设定', '[地点]026灵网竞技中心'],
    集市与拼单区: ['[地点]005云端商业街', '[地点]134灵石大超市'],
    风尚与美学版: ['[DLC]穿搭套1_普通穿搭生成规则', '[DLC]穿搭套2_款式总库', '[地点]028云端高定秀场'],
  },
  browser: {
    百科: ['[DLC]世界观设定（严肃版）', '[地点]010星海书库'],
    头条新闻: ['万花镜_偶像企划名录', '[DLC]学年历_上半年', '[DLC]学年历_下半年'],
    文库: ['[地点]010星海书库', '星见丘学院设定'],
    蜜窟: ['NSFW档案', '[DLC]NSFW_总控与叙事节奏', '[地点]102万花灵欲阁'],
    绮文: ['[DLC]NSFW_总控与叙事节奏', '[DLC]文风3_色情叙事技法', '[DLC]NSFW套17_综合玩法_女性向与女同'],
    欢愉论坛: ['NSFW档案', '[DLC]NSFW_玩法_契约游戏'],
    姬阁: ['[DLC]NSFW_体位_双女百合', '[DLC]NSFW套17_综合玩法_女性向与女同'],
    悦己阁: ['[DLC]NSFW_道具_插入震动', '[DLC]NSFW_道具_感官配件', '[DLC]NSFW_道具_约束具'],
  },
  fanfan: {
    热门榜单: ['[地点]002百味集市', '[地点]034百味珍馐坊', '[地点]013云上茶庭', '[地点]066深夜解忧铺'],
  },
};

export const CIJIAN_V2_DEFAULT_PLACES: readonly { name: string; wbEntry: string }[] = [
  { name: '万花广场', wbEntry: '[地点]004万花广场' },
  { name: '云端商业街', wbEntry: '[地点]005云端商业街' },
  { name: '秘密八卦茶话室', wbEntry: '[地点]015秘密八卦茶话室' },
  { name: '星海书库', wbEntry: '[地点]010星海书库' },
  { name: '百味集市', wbEntry: '[地点]002百味集市' },
  { name: '星见丘特设保健室', wbEntry: '[地点]043星见丘特设保健室' },
  { name: '镜花水月大舞台', wbEntry: '[地点]003镜花水月大舞台' },
  { name: '云上茶庭', wbEntry: '[地点]013云上茶庭' },
];

// 星见丘学园二年A班周课表（月~金，严格对齐《星见丘学园周课表》）
const CIJIAN_V2_WEEK_TIMETABLE: readonly [number, string, string][] = [
  [1, '二年A班·月曜课表', '国语（月曦）/ 古典（梦清月）/ 数学（白舞）/ 英语（伊蕾娜）/ 体育（陆雪琪）/ 家庭科（沐清雨）；10:20 唐紫苏校园广播'],
  [2, '二年A班·火曜课表', '数学（白舞）/ 理科（虞初见）/ 国语（月曦）/ 音乐（秦筝）/ 历史（红雨叶）/ 古典（梦清月）；15:10 社团活动'],
  [3, '二年A班·水曜课表', '英语（伊蕾娜）/ 国语（月曦）/ 美术（钟瑾）/ 数学（白舞）/ 体育（陆雪琪）/ 委员会例会'],
  [4, '二年A班·木曜课表', '生物（顾雪酥）/ 历史（红雨叶）/ 国语（月曦）/ 英语（伊蕾娜）/ 家庭科（沐清雨）/ 特别授业·形体（玉含霜）'],
  [5, '二年A班·金曜课表', '古典（梦清月）/ 数学（白舞）/ 英语（伊蕾娜）/ 历史（红雨叶）/ 音乐（秦筝）/ 班会（月曦）'],
];

const DEFAULT_FORUM_KEYS = ['gossip', 'idol', 'paper', 'club', 'market', 'beauty'];

// 旧版已改名/合并的条目：升级时自动淘汰，避免老存档残留死键
const LEGACY_REMOVED_ENTRIES = new Set([
  '[DLC]NSFW_丝袜骚肉特写',
  '[DLC]NSFW_服装特写',
  '[DLC]NSFW_齁哦呻吟',
  '[DLC]NSFW_口部侍奉拟声与符号规范',
  '[DLC]NSFW_总目录',
  '[DLC]学年历与节庆',
  '[DLC]NSFW_道具_家具与台架',
  '[DLC]NSFW_道具_感官与配件',
  '[DLC]NSFW_道具_插入与震动',
  '[DLC]NSFW_体位_体型差特化',
  '[DLC]NSFW_体位_俯跪与后入姿态',
  '[DLC]NSFW_体位_双穴同贯与多插',
  '[DLC]NSFW_体位_多人同场与轮番',
  '[DLC]NSFW_体位_屈折与极限开脚',
  '[DLC]NSFW_体位_常规卧坐与骑乘',
  '[DLC]NSFW_体位_站立与悬抱姿态',
  '[DLC]NSFW_体位_绳缚束缚体式',
  '[DLC]NSFW_体位_非插入与体表摩擦',
  '[DLC]NSFW_双女百合体位与情境',
  '[DLC]NSFW_技巧_口腔含吮与深喉吞吐',
  '[DLC]NSFW_技巧_口舌舔吻与外阴调情',
  '[DLC]NSFW_技巧_手交握捋与协同',
  '[DLC]NSFW_技巧_指奸抠探与深层敏感按压',
  '[DLC]NSFW_技巧_敏感带微操与拍打刺激',
  '[DLC]NSFW_技巧_胸乳侍奉微观技巧',
  '[DLC]NSFW_技巧_腔道紧缩与生理诱导',
  '[DLC]NSFW_技巧_足腿夹磨与织物摩擦',
  '[DLC]NSFW_技巧_高潮光谱与生理细节',
  '[DLC]NSFW_玩法_体质体液与自慰开发',
  '[DLC]NSFW_玩法_场景遮掩与露出',
  '[DLC]NSFW_玩法_契约游戏与互动',
  '[DLC]NSFW_玩法_强控惩戒与认知调教',
  '[DLC]NSFW_玩法_规训羞辱与服从任务',
  '[DLC]NSFW_玩法_身份反差与伦理',
  '[DLC]NSFW_玩法_余韵温存与次日清算',
  '[DLC]NSFW_玩法_真实插曲与微环境',
  '[DLC]NSFW_玩法_心理攻防与反差',
  '[DLC]NSFW_玩法_优雅BDSM与桌游引擎',
  '[DLC]NSFW_玩法_灵术奇幻与感官滤镜',
  '[地点]028天衣云裳阙',
]);

function mergeUniqueKeys(existing: string[] | undefined, additions: string[], replace: boolean, oldBook?: string): string[] {
  if (replace) return Array.from(new Set(additions));
  const cur = Array.isArray(existing) ? existing.filter(Boolean) : [];
  const addByEntry = new Map<string, string>();
  for (const k of additions) {
    const entry = parseWbEntryKey(k).entry || k;
    addByEntry.set(entry, k);
  }
  const seenEntries = new Set<string>();
  const out: string[] = [];
  for (const k of cur) {
    const parsed = parseWbEntryKey(k);
    const entry = parsed.entry || k;
    if (LEGACY_REMOVED_ENTRIES.has(entry)) continue;
    seenEntries.add(entry);
    // 若角色卡世界书改名，将旧书名下的默认条目平滑迁到新书名
    if (oldBook && parsed.book === oldBook && addByEntry.has(entry)) {
      out.push(addByEntry.get(entry)!);
    } else {
      out.push(k);
    }
  }
  for (const k of additions) {
    const entry = parseWbEntryKey(k).entry || k;
    if (!seenEntries.has(entry)) {
      seenEntries.add(entry);
      out.push(k);
    }
  }
  return out;
}

/** 检测当前宿主会话是否真的属于「此间天地V2」角色卡（只查当前卡真实绑定，绝不采信兜底书名，避免误污染其它无绑书卡） */
export function isCijianV2ActiveCard(): boolean {
  try {
    const win: any = typeof window !== 'undefined' ? window : null;
    const roots = [win, win?.parent, win?.top].filter(Boolean);
    for (const r of roots) {
      const getWbFn = typeof r.getCharWorldbookNames === 'function'
        ? r.getCharWorldbookNames
        : (typeof r.TavernHelper?.getCharWorldbookNames === 'function' ? r.TavernHelper.getCharWorldbookNames : null);
      if (getWbFn) {
        const cw = getWbFn('current');
        const names = [cw?.primary, ...(Array.isArray(cw?.additional) ? cw.additional : [])].filter(Boolean);
        if (names.some((n: unknown) => /此间天地/.test(String(n)))) return true;
      }
      const getCharFn = typeof r.getCharData === 'function'
        ? r.getCharData
        : (typeof r.TavernHelper?.getCharData === 'function' ? r.TavernHelper.getCharData : null);
      const charData = getCharFn ? getCharFn('current') : null;
      const charName = String(charData?.name || charData?.data?.name || r.SillyTavern?.getContext?.()?.name2 || '');
      if (/此间天地/.test(charName)) return true;
      const st = r.__thStatusBarData?.getCurrentData?.();
      if (st?.['NPC'] && typeof st['NPC'] === 'object' && ('清惜' in st['NPC'] || '月曦' in st['NPC'])) return true;
    }
  } catch { /* ignore */ }
  return false;
}

function toKeys(book: string, names: string[]): string[] {
  return names.map(n => wbEntryKey(book, n));
}

function parseCnBirthday(bday: string): { month: number; day: number } | null {
  const m = String(bday || '').match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日?/);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

export type CijianSeedReport = {
  book: string;
  contactsAdded: number;
  contactsUpdated: number;
  chatsAdded: number;
  groupsAdded: number;
  appWbBound: number;
  catWbBound: number;
  calMemosAdded: number;
  placesAdded: number;
  boardsAdded: number;
};

type SeedMark = { version: number; book: string; at: number };
const CURRENT_SEED_VERSION = 7;

/**
 * 幂等初始化「此间天地V2」默认绑定与活态生态。
 * - 默认首次打开世界时自动运行一次；老存档或切换角色卡世界书时可在「统一配置」中点一键同步；
 * - 默认严格保留用户的手动绑定（增量并集，绝不覆盖用户手动条目）；
 * - `wbOnly: true` 时仅重置 App / 分类 / 演化 / 宫殿 / 地点世界书映射，不改动世界观包、联系人、群聊或日历。
 */
export function ensureCijianV2Defaults(opts?: { force?: boolean; resetWb?: boolean; wbOnly?: boolean }): CijianSeedReport | null {
  const force = !!opts?.force;
  const resetWb = !!opts?.resetWb;
  const wbOnly = !!opts?.wbOnly;
  const book = getCurrentCardPrimaryWorldbook();
  if (!force && !isCijianV2ActiveCard()) {
    return null;
  }
  const prev = readWorldJson<SeedMark | null>(LS_SEED_MARK, null);
  const oldBook = prev && prev.book && prev.book !== book ? prev.book : undefined;
  if (!force && prev && prev.version >= CURRENT_SEED_VERSION && prev.book === book) {
    return null;
  }

  const report: CijianSeedReport = {
    book,
    contactsAdded: 0,
    contactsUpdated: 0,
    chatsAdded: 0,
    groupsAdded: 0,
    appWbBound: 0,
    catWbBound: 0,
    calMemosAdded: 0,
    placesAdded: 0,
    boardsAdded: 0,
  };

  // 1. 世界观包默认指向霜月仙宫（若尚未显式切包或强制同步时；仅重置世界书映射时不改包）
  if (!wbOnly) {
    try {
      if (force || getActiveWorldPackId() === 'universal_fantasy') {
        setActiveWorldPack('frost_moon');
      }
    } catch (e) { void e; }

    // 2. 世界时钟默认起点（仅在未初始化时对齐 initvar：2026年9月1日 08:00，二学期始业式）
    try {
      const clk = getWorldClock();
      if (!clk.initialized) {
        setWorldClock({ era: '', year: 2026, month: 9, day: 1, hour: 8, minute: 0, semester: '二学期', initialized: true });
      } else if (prev && prev.version < 4 && clk.year === 2026 && clk.month === 9 && clk.day === 1 && clk.semester === '一学期') {
        setWorldClock({ semester: '二学期' });
      }
    } catch (e) { void e; }
  }

  // 3. 全局读取上下文 ctxWbKeys
  try {
    const rcfg = getGlobalReadConfig();
    const nextCtx = mergeUniqueKeys(rcfg.ctxWbKeys, toKeys(book, CIJIAN_V2_APP_WB_ENTRIES.readGlobal), resetWb, oldBook);
    setGlobalReadConfig({ ctxWbKeys: nextCtx });
    report.appWbBound++;
  } catch (e) { void e; }

  // 4. 全部 App 级默认世界书绑定（保留用户手动条目）
  const bindApp = (getCur: () => string[] | undefined, save: (keys: string[]) => void, names: string[]) => {
    try {
      const next = mergeUniqueKeys(getCur(), toKeys(book, names), resetWb, oldBook);
      save(next);
      report.appWbBound++;
    } catch (e) { void e; }
  };

  bindApp(() => getWxSettings().worldbookEntryKeys, keys => updateWxSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.wechat);
  bindApp(() => getCallSettings().worldbookEntryKeys, keys => updateCallSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.call);
  bindApp(() => getForumSettings().worldbookEntryKeys, keys => updateForumSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.forum);
  bindApp(() => getRedSettings().worldbookEntryKeys, keys => updateRedSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.red);
  bindApp(() => getBiliSettings().worldbookEntryKeys, keys => updateBiliSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.bili);
  bindApp(() => getTangxinSettings().worldbookEntryKeys, keys => updateTangxinSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.tangxin);
  bindApp(() => getXmSettings().worldbookEntryKeys, keys => updateXmSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.xmly);
  bindApp(() => getTbSettings().worldbookEntryKeys, keys => updateTbSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.taobao);
  bindApp(() => getMtSettings().worldbookEntryKeys, keys => updateMtSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.meituan);
  bindApp(() => getFanSettings().worldbookEntryKeys, keys => updateFanSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.fanfan);
  bindApp(() => getBrowserSettings().worldbookEntryKeys, keys => updateBrowserSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.browser);
  bindApp(() => getTheaterConfig().worldbookEntryKeys, keys => saveTheaterConfig({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.theater);
  bindApp(() => getCalSettings().worldbookEntryKeys, keys => updateCalSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.cal);
  bindApp(() => getDiarySettings().worldbookEntryKeys, keys => updateDiarySettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.diary);
  bindApp(() => getWkbSettings().worldbookEntryKeys, keys => updateWkbSettings({ worldbookEntryKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.wkb);
  bindApp(() => getWStateConfig().globalWbKeys, keys => saveWStateConfig({ globalWbKeys: keys }), CIJIAN_V2_APP_WB_ENTRIES.wstate);

  // 世界演化 globalWbRefs（含世界书改名迁移）
  try {
    const evoCfg = getEvoConfig();
    const curRefs = resetWb
      ? []
      : (evoCfg.globalWbRefs || [])
          .filter(r => !LEGACY_REMOVED_ENTRIES.has(String(r?.name || '').trim()))
          .map(r => (oldBook && r.book === oldBook ? { ...r, book } : r));
    const seen = new Set(curRefs.map(r => r.name));
    const nextRefs: EvoWbRef[] = [...curRefs];
    for (const entryName of CIJIAN_V2_APP_WB_ENTRIES.evolution) {
      if (!seen.has(entryName)) {
        seen.add(entryName);
        nextRefs.push({ book, uid: -1, name: entryName });
      }
    }
    saveEvoConfig({ globalWbRefs: nextRefs });
    report.appWbBound++;
  } catch (e) { void e; }

  // 5. 分类/分区级默认世界书绑定（增量保留手动条目；单次批量落盘，避免 59 次同步 JSON 写放大）
  try {
    const catUpdates: Array<{ appId: string; catName: string; keys: string[] }> = [];
    for (const [appId, catMap] of Object.entries(CIJIAN_V2_CAT_WB_ENTRIES)) {
      for (const [catName, entries] of Object.entries(catMap)) {
        const next = mergeUniqueKeys(getCatWbKeys(appId, catName), toKeys(book, entries), resetWb, oldBook);
        catUpdates.push({ appId, catName, keys: next });
        report.catWbBound++;
      }
    }
    setCatWbBulk(catUpdates);
  } catch (e) { void e; }

  // 6-10 & 12: 仅重置世界书映射（wbOnly）时跳过联系人/群聊/地址/论坛/日历重建，严格保留玩家自定义内容
  if (wbOnly) {
    // 仍同步已有宫殿/地点的世界书键映射（不新增已删除的地点）
    try {
      const ws2 = getWorldState();
      let wsChanged = false;
      const palaceWbKey = wbEntryKey(book, '霜月仙宗设定');
      for (const pe of ws2.palaceEntities || []) {
        if (CIJIAN_V2_PALACE_DUTIES[pe.name]) {
          pe.wbKey = palaceWbKey;
          wsChanged = true;
        }
      }
      if (wsChanged) saveWorldState(ws2);
      const curByName = new Map(getPlaces().map(p => [p.name, p] as const));
      for (const pl of CIJIAN_V2_DEFAULT_PLACES) {
        if (curByName.has(pl.name)) editPlace(pl.name, { wbKey: wbEntryKey(book, pl.wbEntry) });
      }
    } catch (e) { void e; }
    writeWorldJson(LS_SEED_MARK, { version: CURRENT_SEED_VERSION, book, at: Date.now() } satisfies SeedMark);
    return report;
  }

  // 6. 主角默认档案（仅在玩家尚未自定义时补齐，仍支持实时跟随酒馆 Persona 名称）
  try {
    if (!getUserContact()) {
      upsertContact({
        source: 'charcard',
        sourceRef: 'cijian_v2:user',
        isUser: true,
        name: '', // 留空以便 getEffectiveUserProfile 自动优先读取酒馆 {{user}} 名
        gender: CIJIAN_V2_PROTAGONIST.gender,
        persona: CIJIAN_V2_PROTAGONIST.persona,
        appearance: CIJIAN_V2_PROTAGONIST.appearance,
        note: CIJIAN_V2_PROTAGONIST.identity,
      });
    }
  } catch (e) { void e; }

  // 7. 全部 33 位仙主导入统一通讯录 + 自动绑定各自「角色档案X_姓名」（单次批量落盘）
  const contactByName = new Map<string, WorldContact>();
  try {
    const existing = getContacts();
    for (const c of existing) {
      if (!c.isUser && c.name) contactByName.set(c.name, c);
    }
    const batchContacts: Array<Partial<WorldContact> & { name: string; source: 'charcard' | WorldContact['source'] }> = [];
    for (const imm of CIJIAN_V2_IMMORTALS) {
      const wbKey = wbEntryKey(book, imm.wbEntry);
      const hit = contactByName.get(imm.name);
      if (hit) {
        const nextWb = mergeUniqueKeys(hit.wbKeys, [wbKey], resetWb, oldBook);
        batchContacts.push({
          id: hit.id,
          source: hit.source,
          name: hit.name,
          gender: hit.gender || '女',
          birthday: hit.birthday || imm.birthday,
          relationship: hit.relationship || imm.palace,
          tags: hit.tags && hit.tags.length ? hit.tags : imm.tags,
          persona: hit.persona || `${imm.identity}。${imm.note}`,
          appearance: hit.appearance || imm.appearance,
          note: hit.note || imm.identity,
          wbKeys: nextWb,
        });
        report.contactsUpdated++;
      } else {
        batchContacts.push({
          source: 'charcard',
          sourceRef: `cijian_v2:immortal:${imm.idx}`,
          name: imm.name,
          gender: '女',
          birthday: imm.birthday,
          relationship: imm.palace,
          tags: imm.tags,
          persona: `${imm.identity}。${imm.note}`,
          appearance: imm.appearance,
          note: imm.identity,
          wbKeys: [wbKey],
        });
        report.contactsAdded++;
      }
    }
    for (const saved of upsertContactsBulk(batchContacts)) {
      if (saved.name) contactByName.set(saved.name, saved);
    }
  } catch (e) { void e; }

  // 8. 微信：全部 33 位仙主默认单聊 + 7 个标准群聊（1 全体仙主大群 + 六大宫殿分群；自动清理 v1 遗留空群）
  try {
    const initialChats = listChats();
    for (const ch of initialChats) {
      if (ch.kind === 'group' && LEGACY_V1_GROUP_NAMES.has(ch.name) && getMessages(ch.id).length === 0) {
        deleteChat(ch.id);
      }
    }
    const chats = listChats();
    const existingSingleContactIds = new Set(
      chats.filter(c => c.kind === 'single').map(c => c.contactIds[0]).filter(Boolean),
    );
    const existingGroupByName = new Map(
      chats.filter(c => c.kind === 'group').map(c => [c.name, c] as const),
    );
    for (const imm of CIJIAN_V2_IMMORTALS) {
      const ct = contactByName.get(imm.name);
      if (!ct || existingSingleContactIds.has(ct.id)) continue;
      createChat({ kind: 'single', name: ct.name, contactIds: [ct.id] });
      existingSingleContactIds.add(ct.id);
      report.chatsAdded++;
    }
    for (const grp of CIJIAN_V2_WECHAT_GROUPS) {
      const existed = existingGroupByName.get(grp.name);
      if (existed) {
        if (!existed.settings?.groupVibe && grp.vibe) {
          updateChatSettings(existed.id, { groupVibe: grp.vibe });
        }
        continue;
      }
      const ids = grp.members.map(nm => contactByName.get(nm)?.id).filter((id): id is string => !!id);
      if (ids.length >= 2) {
        const created = createChat({ kind: 'group', name: grp.name, contactIds: ids });
        if (grp.vibe) updateChatSettings(created.id, { groupVibe: grp.vibe });
        existingGroupByName.set(grp.name, created);
        report.groupsAdded++;
      }
    }
  } catch (e) { void e; }

  // 9. 淘宝 & 美团默认收货地址 + 小红书/B站默认圣女简介（仅在空时填充）
  try {
    const tb = getTbSettings();
    if (!tb.address?.region && !tb.address?.detail) {
      updateTbSettings({
        address: {
          name: tb.address?.name || '圣女',
          phone: tb.address?.phone || '灵网直通',
          region: '霜月仙宫',
          detail: '云顶仙居（快递阵法直达）',
        },
      });
    }
    const mt = getMtSettings();
    if (!mt.address?.region && !mt.address?.detail) {
      updateMtSettings({
        address: {
          name: mt.address?.name || '圣女',
          phone: mt.address?.phone || '灵网直通',
          region: '霜月仙宫',
          detail: '云顶仙居（传音玉简外卖直达）',
        },
      });
    }
    const redPf = getRedProfile();
    if (!redPf.bio?.trim()) {
      updateRedProfile({ bio: '霜月仙宫圣女 · 星见丘学园二年A班，记录云顶仙居与三十三位仙主的日常。' });
    }
    const biliPf = getBiliProfile();
    if (!biliPf.bio?.trim()) {
      updateBiliProfile({ bio: '霜月仙宫圣女 · 星见丘学园二年A班，追更万花镜直拍与仙宫日常。' });
    }
  } catch (e) { void e; }

  // 10. 世界论坛默认 6 个核心板块（仅在当前无板块时建立）
  try {
    if (!getBoards().length) {
      for (const key of DEFAULT_FORUM_KEYS) {
        const preset = FORUM_PRESETS.find(p => p.key === key);
        if (!preset) continue;
        const name = preset.key === 'paper' ? '霜月周刊' : preset.name;
        createBoard({ name, desc: preset.desc, icon: preset.icon, type: preset.type, prompt: preset.prompt });
        report.boardsAdded++;
      }
    }
  } catch (e) { void e; }

  // 11. 世界态六大宫殿职责与骨架 & 地点演化 8 处核心地标（增量补齐，保留既有推演内容）
  try {
    const ws = getWorldState();
    if (!ws.palaceEntities || !ws.palaceEntities.length) {
      seedPalaceEntities();
    }
    const ws2 = getWorldState();
    let wsChanged = false;
    const palaceWbKey = wbEntryKey(book, '霜月仙宗设定');
    for (const pe of ws2.palaceEntities || []) {
      const duty = CIJIAN_V2_PALACE_DUTIES[pe.name];
      if (duty && !pe.duty?.trim()) {
        pe.duty = duty;
        wsChanged = true;
      }
      if (duty && (!pe.wbKey || resetWb || (oldBook && parseWbEntryKey(pe.wbKey).book === oldBook))) {
        pe.wbKey = palaceWbKey;
        wsChanged = true;
      }
    }
    if (wsChanged) saveWorldState(ws2);

    const curPlaces = getPlaces();
    const curByName = new Map(curPlaces.map(p => [p.name, p] as const));
    for (const pl of CIJIAN_V2_DEFAULT_PLACES) {
      const wantKey = wbEntryKey(book, pl.wbEntry);
      const hitPl = curByName.get(pl.name);
      if (hitPl) {
        if (!hitPl.wbKey || resetWb || (oldBook && parseWbEntryKey(hitPl.wbKey).book === oldBook)) {
          editPlace(hitPl.name, { wbKey: wantKey });
        }
        continue;
      }
      addPlace(pl.name, wantKey);
      report.placesAdded++;
    }
  } catch (e) { void e; }

  // 12. 日历：134 条内置霜月节日 + 33 位仙主生日 + 万花镜年度 6 大企划 + 二年A班本周课表（addMemosBulk 自动去重）
  try {
    const clk = getWorldClock();
    const year = clk.year || 2026;
    const pad2 = (n: number) => (n < 10 ? '0' + n : String(n));
    const memos: { dateKey: string; time?: string; title: string; type: string; note?: string }[] = [];
    for (const f of FESTIVALS) {
      memos.push({ dateKey: `${year}-${pad2(f.month)}-${pad2(f.day)}`, title: f.title, type: 'festival', note: f.ambience });
    }
    for (const imm of CIJIAN_V2_IMMORTALS) {
      const bd = parseCnBirthday(imm.birthday);
      if (!bd) continue;
      memos.push({
        dateKey: `${year}-${pad2(bd.month)}-${pad2(bd.day)}`,
        title: `${imm.name}的生日`,
        type: 'birthday',
        note: `${imm.identity}（${imm.palace}）`,
      });
    }
    // 清理 v3 及以前遗留的 6 条硬编码错误日期/重复万花镜日程（FESTIVALS 已包含全部 7 条正史万花镜节点）
    if (prev && prev.version < 4) {
      const legacyWrongIdolKeys = new Set([
        '01-15|万花镜·冬季总选举速报',
        '02-20|万花镜·心灵之美榜改选',
        '05-18|万花镜·形体之美榜改选',
        '07-15|万花镜·灵网年中榜',
        '09-25|万花镜·秋季总选举决选',
        '12-28|万花镜·岁末灵网大赏',
      ]);
      for (const m of getMemos()) {
        if (m.source === 'ai' && m.type === 'event' && legacyWrongIdolKeys.has(`${m.dateKey.slice(5)}|${m.title}`)) {
          deleteMemo(m.id);
        }
      }
    }
    // 本周星见丘二年A班课表（以当前世界时钟所在周的周一为锚点）
    const anchor = new Date(year, Math.max(0, (clk.month || 11) - 1), clk.day || 10);
    const dow = anchor.getDay(); // 0=日..6=六
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    for (const [wd, title, note] of CIJIAN_V2_WEEK_TIMETABLE) {
      const dt = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + mondayOffset + (wd - 1));
      const dk = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
      memos.push({ dateKey: dk, time: '08:30', title, type: 'study', note });
    }
    report.calMemosAdded = addMemosBulk(memos);
  } catch (e) { void e; }

  writeWorldJson(LS_SEED_MARK, { version: CURRENT_SEED_VERSION, book, at: Date.now() } satisfies SeedMark);
  return report;
}

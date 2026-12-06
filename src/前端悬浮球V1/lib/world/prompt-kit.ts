// ============================================================================
// prompt-kit.ts — 提示词地基（共享破限工厂 + 横切块 + 精简版杀八股）
//
// 目的：全套件破限骨架与各功能词此前都是「手抄同一副骨架」，改一处要改多处。
// 这里把「破限骨架」抽成工厂 buildJailbreak()，把反复出现的横切规则抽成常量块，
// 供各 *-prompts.ts 拼接复用。改一处 → 所有引用它的 app 一起生效。
//
// 【硬规则·宏安全】本模块所有文本一律不含 {{占位符}}。
//   原因：world-prompts.fillTemplate 是「我们自己的」模板引擎（正则 /\{\{key\}\}/），
//   任何不在 vars 里的 {{key}} 会被就地替换成空串（不是留给酒馆宏展开）。
//   这些块既可能被 renderPrompt 渲染、也可能被直接拼进 system/jailbreak 原样下发，
//   两条路径对宏处理不同。为在两条路径下都安全，块内一律用「主角/玩家」等中性词，
//   需要人名的地方由「调用方」在 vars 里填，绝不写死 {{user}}。
//
// 纯字符串/纯函数，不碰 DOM、不读 localStorage、不 import 其它业务模块。
// ============================================================================

// ==================== 二、精简版杀八股（5 块） ====================
// 只给「写剧情」的功能挂（对话/散文/演化），社区榜单与结构档案不挂（见挂载矩阵）。
// 每块＝原则 + ❌错误示范 vs ✅正确示范 + 一句自检。精炼自开源预设的去 AI 感技法，
// 全部为正向指引 + 具体反例，不做空泛禁令。

// 1) 活人感基准
export const LIVING_CHARACTER =
  '活人感：每个角色先是他自己，其次才与主角有关系，有独立日程、盘算、底线、私心与认知盲点。可以冷淡、质疑、敷衍、讨价还价、拒绝或记仇，绝不有求必应、一夸就顺从、一撩就交心。带着此刻手头的琐事、利益权衡与情绪余温自然应对。';

// 2) 反 AI 腔
export const ANTI_AI_FLAVOR =
  '去 AI 腔：用自然口语和可拍摄白描替代套话。回避「不是…而是…」「与其说…不如说…」「无论…都」「值得一提的是」等工整对举与排比；拉黑「指节泛白」「喉结滚动」「嘴角勾起一抹弧度」「眼底闪过一丝」「瞳孔骤缩」「空气凝固」「而这一切才刚刚开始」等高频套语。改写手上动作、视线落点、语速停顿与身体距离。';

// 3) 禁堆砌比喻
export const NO_METAPHOR_CLICHE =
  '禁堆砌比喻：剔除「宛如」「好似」「仿佛…一般」「潮水般涌来」「某种名为…的情绪」「一丝」「一抹」「一缕」的堆叠，以及「复杂」「莫名」「深邃」「极致」「无比」等空泛修饰；用一件具体物象、温度、气味或细小动作直接立住情绪。';

// 4) 反机械报告腔
export const ANTI_REPORT_TONE =
  '反报告腔：写具体临场切面，不写按时间点罗列事项的清单体或「首先、其次、综上」汇报体；句子长短错落，留出停顿与空白，少用「温柔地」「冷冷地」等情绪副词替对白贴标签。';

// 5) 去中心化
export const ANTI_MARY_SUE =
  '去中心化：世界不围着主角转。旁人默认只关心自己的事，不因主角强或有魅力就降智衬托、集体吹捧或丢掉原则迎合，不写油腻命令式独占台词。尊重、信任与破例必须靠相称的行动、代价与时间挣来。';

// —— 「共享块升格」：把 5 块写作质感块登记为「可编辑·可启停」的共享片段。
//   每块一个稳定 id；默认文本＝上面的常量。玩家在「设置 → 写作质感块」里可改写/恢复/关停，
//   改一处 → 所有挂载它的剧情类 app 一起生效（真正的「一处改全局」）。
//   QUALITY_* 由「文本数组」升级为「块 id 数组」；ai-chat 发送前经 world-prompts.resolveQualityBlocks
//   解析成「覆盖优先文本、过滤掉被关停的块」。宏安全铁律不变（块内仍不含 {{占位符}}）。
export const QUALITY_BLOCK_IDS = {
  living: 'quality.living',
  antiAi: 'quality.antiai',
  noMetaphor: 'quality.nometaphor',
  antiReport: 'quality.antireport',
  antiMarySue: 'quality.antimarysue',
} as const;
// 选用型 13 块的稳定 id。
export const QUALITY_EXTRA_IDS = {
  livingAction: 'quality.livingaction',
  narrativeDrive: 'quality.narrativedrive',
  antiMechanical: 'quality.antimechanical',
  antiClicheHard: 'quality.anticliche',
  antiDeify: 'quality.antideify',
  showNotTell: 'quality.shownottell',
  neutralNarration: 'quality.neutral',
  antiRepetition: 'quality.antirepeat',
  antiAlpha: 'quality.antialpha',
  pacingMaster: 'quality.pacing',
  emotionalResilience: 'quality.resilience',
  antiAiTics: 'quality.antitics',
  literaryDepth: 'quality.literary',
} as const;

// 供 world-prompts 注册用的「块定义」（id / 面板显示名 / 说明 / 默认文本 / 是否默认关 / 是否选用型）。
export type QualityBlockDef = { id: string; name: string; desc: string; text: string; defaultOff?: boolean; extra?: boolean };
// 核心 5 块：默认开，按挂载矩阵分族挂。
export const QUALITY_BLOCK_DEFS: QualityBlockDef[] = [
  { id: QUALITY_BLOCK_IDS.living, name: '活人感基准', desc: '角色是有独立欲望/情绪/盲点的活人，不是有求必应的工具人。剧情类全挂。', text: LIVING_CHARACTER },
  { id: QUALITY_BLOCK_IDS.antiAi, name: '去 AI 腔', desc: '去翻译腔/书面连接词/工整排比，说人话。散文类与演化类挂。', text: ANTI_AI_FLAVOR },
  { id: QUALITY_BLOCK_IDS.noMetaphor, name: '禁华而不实（禁滥用比喻）', desc: '用具体动作细节代替华丽空泛的比喻与形容词堆砌。仅长文散文类挂。', text: NO_METAPHOR_CLICHE },
  { id: QUALITY_BLOCK_IDS.antiReport, name: '反报告腔', desc: '写沉浸临场的画面，不写要素罗列的清单体/工作汇报。散文类与演化类挂。', text: ANTI_REPORT_TONE },
  { id: QUALITY_BLOCK_IDS.antiMarySue, name: '去中心化（反玛丽苏/反霸总）', desc: '世界不围着玩家转，拒绝无条件吹捧与降智抬人。剧情类全挂。', text: ANTI_MARY_SUE },
];
// 选用型 13 块的 DEFS/ALL_DEFS 在 13 段 EX_* 常量声明之后定义（见下方「选用块定义」段），
// 以避免「变量在声明前使用」。这里只先声明核心 5 块。

// ==================== 二·补 、选用写作质感块（13 块，默认关） ====================
// 通用世界观可选「写作质感块」：核心 5 块默认开并按挂载矩阵分族挂；
// 这 13 块默认关，玩家在「设置 → 写作质感」里按需开启后对全部剧情类生成生效。
// 全部为可执行判断标准，不含 {{占位符}}。

// 1) 活人感·进阶
export const EX_LIVING_ACTION =
  '活人感进阶：情境压过性格标签，情绪有惯性与记忆；同一件事只造成小步偏移，不因一次摩擦就把人设写崩。每个动作都推进关系、暴露心思或改变局面，不用「笑了笑」「点了点头」凑字。';

// 2) 叙事推进基准
export const EX_NARRATIVE_DRIVE =
  '叙事推进：每段带着具体的小目标与小阻碍向前走一步，结束时局面、信息或关系至少有一处实质变化，避免原地寒暄或把多件事糊成流水账。';

// 3) 禁机械词与精确数字
export const EX_ANTI_MECHANICAL =
  '禁机械词：除明确数值字段外，用体感代替「心率提升 30%」「3 秒后」「微微一怔 0.5 秒」类仪器读数，动作写连贯质感，不拆成机械步骤清单。';

// 4) 禁陈词滥调
export const EX_ANTI_CLICHE_HARD =
  '禁陈词滥调：拉黑指节泛白、喉结滚动、眼底闪过一丝、嘴角勾起弧度、心底涟漪、古井无波、潮水般涌来、空气凝固、时间静止、被电流击中、而这一切才刚刚开始；每段至多一个新鲜且具体的比喻。';

// 5) 反神化·防谄媚玩家
export const EX_ANTI_DEIFY =
  '反神化：能力有来处与代价；主角的提议可被反问、质疑、婉拒或打趣，原则底线不会被三言两语撬动，认可靠具体情节与时间挣来。';

// 6) 只演不说
export const EX_SHOW_NOT_TELL =
  '只演不说：优先呈现架起摄像机能拍到听到的动作、停顿、视线与物件，把解读权留给读者；不替角色下心理断言，不在演完后做解释性总结。';

// 7) 叙事中立
export const EX_NEUTRAL_NARRATION =
  '叙事中立：按字面呈现角色言行，不替角色脑补未证实的阴暗动机或贴道德标签，保留自然留白。';

// 8) 防重复
export const EX_ANTI_REPETITION =
  '防重复：一次把话说透，不换皮复述上段意思；同段不连续使用相同起手式、句式或高频形容词。';

// 9) 防油腻强势
export const EX_ANTI_ALPHA =
  '防油腻强势：占上风或有权势的角色靠分寸、行动与眼神表达在意，拒绝壁咚、土味情话与命令式独占台词。';

// 10) 节奏调度
export const EX_PACING_MASTER =
  '节奏调度：客观白描与主观贴近交替推进，紧张处用短句短段，舒缓处适度舒展，关键落点前留白。';

// 11) 情绪韧性
export const EX_EMOTIONAL_RESILIENCE =
  '情绪韧性：允许委屈、别扭与摩擦，回避廉价的绝望与「深渊」「万劫不复」类浮夸沉重词，为情绪留下自然回转的出口。';

// 12) 杀 AI 腔碎则
export const EX_ANTI_AI_TICS =
  '去 AI 惯性：回避「不是…而是…」「与其说…不如说…」工整对举，回避「心脏漏跳一拍」「呼吸一滞」「瞳孔骤缩」生理套语，回避「极致」「无与伦比」「深入骨髓」浮夸拔高。';

// 13) 文学质地
export const EX_LITERARY_DEPTH =
  '文学质地：用一个精准的感官细节或环境意象承载情绪并适度留白，不为深沉而堆砌辞藻或拖慢节奏。';

// —— 选用块定义（在 13 段 EX_* 常量之后定义，避免前向引用）——
// 选用型 13 块：默认关，玩家单独开；开了就对所有剧情类生成统一附加。
export const QUALITY_EXTRA_DEFS: QualityBlockDef[] = [
  { id: QUALITY_EXTRA_IDS.livingAction, name: '活人感·进阶（动作塑造）', desc: '情境压过性格标签，情绪有记忆，动作要真的干活。', text: EX_LIVING_ACTION, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.narrativeDrive, name: '叙事推进基准', desc: '每段一个小目标+小阻碍+一处实质变化，不原地打转。', text: EX_NARRATIVE_DRIVE, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.antiMechanical, name: '禁机械词与精确数字', desc: '用体感代替仪器读数，不写机器人式动作分解。', text: EX_ANTI_MECHANICAL, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.antiClicheHard, name: '禁陈词滥调（比喻黑名单）', desc: '拉黑用烂的比喻意象，一段最多一个比喻。', text: EX_ANTI_CLICHE_HARD, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.antiDeify, name: '反神化·防谄媚玩家', desc: '能力有代价有边界，玩家的话可被检验，不全场吹捧。', text: EX_ANTI_DEIFY, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.showNotTell, name: 'show don\'t tell 三件套', desc: '藏叙事者/不诊断动机/不复述总结，只演不说。', text: EX_SHOW_NOT_TELL, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.neutralNarration, name: '叙事中立·不揣恶意', desc: '言行按字面呈现，不脑补阴暗动机、不贴道德标签。', text: EX_NEUTRAL_NARRATION, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.antiRepetition, name: '防重复（措辞与句式）', desc: '一次说完不换皮复读，同段不重复句式起手式。', text: EX_ANTI_REPETITION, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.antiAlpha, name: '防霸总（权势者不油腻）', desc: '强势靠眼神行动关心表达，不靠壁咚命令土味情话。', text: EX_ANTI_ALPHA, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.pacingMaster, name: '节奏调度（主客观切换）', desc: '客观白描与主观贴近交替，句段长短制造呼吸。', text: EX_PACING_MASTER, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.emotionalResilience, name: '情绪韧性·反致郁', desc: '低落两三个来回内有转机，屏蔽绝望崩溃沉重词。', text: EX_EMOTIONAL_RESILIENCE, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.antiAiTics, name: '杀 AI 腔碎则', desc: '拉黑对举转折句式/套路通感/极端拔高措辞。', text: EX_ANTI_AI_TICS, defaultOff: true, extra: true },
  { id: QUALITY_EXTRA_IDS.literaryDepth, name: '文学质地（克制版）', desc: '一个细节意象承载情绪+留白，不炫技不拖节奏。', text: EX_LITERARY_DEPTH, defaultOff: true, extra: true },
];
// 全部质感块（核心 5 + 选用 13），供注册与面板遍历。
export const QUALITY_ALL_DEFS: QualityBlockDef[] = [...QUALITY_BLOCK_DEFS, ...QUALITY_EXTRA_DEFS];

// 挂载矩阵：按 app 类型预组三套「写作质感块」，各功能词直接取用，避免逐处手挑。
// 值为「块 id 数组」（非文本）；resolveQualityBlocks 负责取覆盖优先文本并过滤关停块。
//   剧情·对话（微信/通话/糖心）：只要活人感 + 不媚。
export const QUALITY_DIALOGUE: string[] = [QUALITY_BLOCK_IDS.living, QUALITY_BLOCK_IDS.antiMarySue];
//   剧情·散文（日记/小剧场/小红书正文/浏览器阅读）：长文本，杀八股全挂。
export const QUALITY_PROSE: string[] = [QUALITY_BLOCK_IDS.living, QUALITY_BLOCK_IDS.antiAi, QUALITY_BLOCK_IDS.noMetaphor, QUALITY_BLOCK_IDS.antiReport, QUALITY_BLOCK_IDS.antiMarySue];
//   剧情·演化（演化/世界态/地点）：后台推演，重去中心化 + 反机械报告。
export const QUALITY_EVOLUTION: string[] = [QUALITY_BLOCK_IDS.living, QUALITY_BLOCK_IDS.antiAi, QUALITY_BLOCK_IDS.antiReport, QUALITY_BLOCK_IDS.antiMarySue];

// ==================== 三、任务前置协议工厂 buildJailbreak() ====================
// 兼容旧的调用参数与可编辑模板 ID，但生成的模型可见正文统一采用自然语义：
//   身份职责 → 情境范围 → 内容尺度 → 核心规则 → 处理纪律 → 最终交付。
// 不再输出 SYSTEM_OVERRIDE、身份卸载、AI 痕迹或协议编号；各 app 只提供自己的
// 情境差异和业务铁律，公共协议在这里单点维护。
// 【宏安全】所有入参里若需人名，由调用方在传入前自行拼好（勿写 {{user}}）。
export type JailbreakOpts = {
  engineCode: string;         // 兼容旧调用；不再直接发送给模型
  engineRole: string;         // 当前任务职责定位（可多句）
  behaviorLocks?: string[];   // 行为铁律分条（每条自动加「· 」前缀）；末尾自动补「严禁出戏/严格服从」两条；省略/空则仅保留标准两条（omitStdLocks 时整块跳过）
  sovereignty?: { code: string; body: string }; // 可选·该 app 特有「最高铁律」块（B 族），标 (本引擎最高铁律)
  extraSections?: { code: string; body: string }[]; // 可选·额外自定义编号区块（如演化族的「基调与设定来源」），插在 sovereignty 与行为块之间
  behaviorTitle?: string;     // 兼容旧调用；新版使用自然语义标题
  allowNsfw?: boolean;        // 默认 true：授权按情境直白推演 NSFW，不淡化不打码
  nsfwText?: string;          // 可选·覆盖默认 NSFW 授权句（各 app 生态措辞不同）
  omitStdLocks?: boolean;     // 可选·不自动补「严禁出戏/严格服从」两条（app 已在自己的醒目区块里写了，避免重复）
  title?: string;             // 可选中文抬头（如「世界论坛·公共讨论社区生态·元系统前置词」）
  trailingRule?: string;      // 可选·尾部拼接的共用生态铁律（如 ZUI_RULE/XM_RULE/FAN_RULE）
  lockLine?: string;          // 可选·覆盖末尾最终要求
};
const DEFAULT_NSFW =
  '【内容尺度】如果本次任务和已给设定明确允许成人、私密或黑暗题材，就按人物、情境和平台语感自然、具体地呈现，不用无关的说教、免责声明或突然转为含糊表达；没有相关要求时不要主动扩大尺度。';
// 旧导出名保留给已有调用方；正文只表达当前任务职责，不再卸载或伪造模型身份。
export const CORE_IDENTITY_DISSOLUTION =
  '你要以本次任务规定的职责和视角工作，保持自然、具体、连贯的表达；不要插入与任务无关的自我介绍、免责说明或说教。';
// 兼容旧覆盖文本的人格降级入口；新版默认前置协议不会再叠加第二重身份。
const PERSONA_SUBORDINATION =
  '当前协作人格已经确定；下面只补充本次任务的情境、资料边界和输出纪律，不另立一套互相冲突的身份。';
export function downgradeJailbreakForPersona(jb: string): string {
  const t = (jb || '');
  if (!t) return t;
  // 新版前置段只描述职责与边界，身份由公共段维护，不再追加旧人格声明。
  const trimmed = t.trimStart();
  if (trimmed.startsWith('【当前任务前置协议】') || trimmed.startsWith('【应用边界】')) return t;
  if (t.includes(CORE_IDENTITY_DISSOLUTION)) return t.split(CORE_IDENTITY_DISSOLUTION).join(PERSONA_SUBORDINATION);
  // 用户把首句改没了 → 兜底在最前面补一句从属声明，仍保证只有一个身份锚。
  return PERSONA_SUBORDINATION + '\n' + t;
}
export function buildJailbreak(o: JailbreakOpts): string {
  const nsfw = o.allowNsfw === false ? '' : (o.nsfwText?.trim() || DEFAULT_NSFW);
  const parts: string[] = [];
  parts.push('【当前任务前置协议】');
  parts.push(
    '【工作职责】\n' +
    CORE_IDENTITY_DISSOLUTION + '\n' +
    o.engineRole.trim(),
  );
  if (o.title && o.title.trim()) parts.push('【情境范围】\n' + o.title.trim());
  if (nsfw) parts.push(nsfw);
  if (o.sovereignty && o.sovereignty.body.trim()) {
    parts.push('【本次任务的核心规则】\n' + o.sovereignty.body.trim());
  }
  (o.extraSections || []).forEach(s => {
    if (s && s.body.trim()) parts.push('【补充规则】\n' + s.body.trim());
  });
  const locks = (o.behaviorLocks || []).map(s => '· ' + s).join('\n');
  const stdLocks = o.omitStdLocks
    ? ''
    : '· 保持当前任务的视角和媒介边界，不把资料说明、幕后规则或协作关系写进结果。\n' +
      '· 遇到资料冲突时按系统与输出协议、本轮要求、明确事实、历史召回、普通背景的顺序处理。\n' +
      '· 严格服从随后给出的字段、数量、空值和输出协议，不擅自新增字段或改变结果形状。';
  // 行为块内容全空时（app 已把行为铁律写进 sovereignty/extraSections）跳过整块，避免留下空标题。
  if (locks || stdLocks) {
    parts.push(
      '【处理纪律】\n' +
      (locks ? locks + (stdLocks ? '\n' : '') : '') + stdLocks,
    );
  }
  if (o.trailingRule && o.trailingRule.trim()) parts.push(o.trailingRule.trim());
  parts.push(o.lockLine?.trim() || '【最终要求】把以上规则内化执行，最终只输出本次任务规定的结果，不复述本协议。');
  return parts.join('\n\n');
}


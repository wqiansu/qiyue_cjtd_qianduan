export type ManagedKind = 'location'|'event'|'dlc'|'stash-item'|'stash-skill'|'stash-status'|'stash-clothing'|'stash-uncategorized'|`stash-custom-${string}`;

export const ATTR_KEYS = ['实力','魅力','智慧','专注','学识','交流','文艺','经营','手工','家务'] as const;
export const ATTR_MAX = 300;
export const ATTR_CLS: Record<string,string> = {
  实力:'attr-type-power',魅力:'attr-type-charm',智慧:'attr-type-wisdom',专注:'attr-type-focus',
  学识:'attr-type-knowledge',交流:'attr-type-social',文艺:'attr-type-art',经营:'attr-type-business',
  手工:'attr-type-craft',家务:'attr-type-housework',
};
export const NPC_METRICS = [
  {key:'心动值',icon:'fa-solid fa-heart',cls:'heart'},
  {key:'情欲值',icon:'fa-solid fa-fire-flame-curved',cls:'lust'},
  {key:'兴奋值',icon:'fa-solid fa-bolt',cls:'excite'},
  {key:'敏感值',icon:'fa-solid fa-water',cls:'sense'},
  {key:'羞耻值',icon:'fa-solid fa-mask',cls:'shame'},
] as const;
export const NPC_COUNTS = [
  {key:'高潮次数',icon:'fa-solid fa-star'},
  {key:'被内射次数',icon:'fa-solid fa-droplet'},
] as const;
export const NPC_ICON_CFG = [
  {key:'内心想法',icon:'fa-solid fa-comment',label:'内心想法'},
  {key:'当前本能渴望',icon:'fa-solid fa-crosshairs',label:'本能渴望'},
  {key:'姿态动作',icon:'fa-solid fa-child-reaching',label:'姿态动作'},
  {key:'身体状态',icon:'fa-solid fa-hand-holding-heart',label:'身体状态'},
  {key:'基础外貌',icon:'fa-solid fa-eye',label:'基础外貌'},
] as const;
export const AVATAR_COLORS = ['#e891b9','#b89ae0','#8bb8d6','#8ec5a4','#f0b878','#d088a8','#9898d0','#68b0c8','#68b898','#e8a860'];
export const EXTRA_ATTR_COLORS = [
  'linear-gradient(90deg,#f0a0b8,#f5c0d8)',
  'linear-gradient(90deg,#e8a0c0,#f0c8e0)',
  'linear-gradient(90deg,#f5b0c0,#fad0e0)',
  'linear-gradient(90deg,#e898b0,#f5b8d0)',
  'linear-gradient(90deg,#f0a8c8,#f8d0e0)',
  'linear-gradient(90deg,#f2b0c8,#f8d0d8)',
];
export const EXTRA_ATTR_SOLID_COLORS = ['#f0a0b8', '#e8a0c0', '#f5b0c0', '#e898b0', '#f0a8c8', '#f2b0c8'];
export function pickExtraAttrColor(idx: number): string {
  return EXTRA_ATTR_COLORS[idx % EXTRA_ATTR_COLORS.length];
}
export function pickExtraAttrSolidColor(idx: number): string {
  return EXTRA_ATTR_SOLID_COLORS[Math.abs(idx) % EXTRA_ATTR_SOLID_COLORS.length];
}

// 地点/事件/DLC/储藏间 卡片类别配置（localStorage 覆盖）
export const MANAGED_CFG: Record<ManagedKind,{prefix:string;label:string;storageName:string;icon:string;storageKey:string;bindsWorldbook:boolean;defaultInject:string}> = {
  location: { prefix:'[地点]', label:'地点', storageName:'地点总览', icon:'fa-solid fa-map-pin', storageKey:'_th_locations_v2', bindsWorldbook:true, defaultInject:'<前往{{name}}，该地点简介：{{desc}}>' },
  event: { prefix:'[事件]', label:'事件', storageName:'事件总览', icon:'fa-solid fa-flag', storageKey:'_th_events_v1', bindsWorldbook:true, defaultInject:'<已开启事件：{{name}}，{{desc}}>' },
  dlc: { prefix:'[DLC]', label:'DLC', storageName:'DLC补充', icon:'fa-solid fa-folder-plus', storageKey:'_th_dlcs_v1', bindsWorldbook:true, defaultInject:'<已激活DLC：{{name}}，{{desc}}>' },
  'stash-item': { prefix:'', label:'物品', storageName:'储藏间·物品', icon:'fa-solid fa-box-open', storageKey:'_th_stash_items_v1', bindsWorldbook:false, defaultInject:'<使用物品：{{name}}，{{desc}}>' },
  'stash-skill': { prefix:'', label:'技能', storageName:'储藏间·技能', icon:'fa-solid fa-book', storageKey:'_th_stash_skills_v1', bindsWorldbook:false, defaultInject:'<使用技能：{{name}}，{{desc}}>' },
  'stash-status': { prefix:'', label:'状态', storageName:'储藏间·状态', icon:'fa-solid fa-sparkles', storageKey:'_th_stash_statuses_v1', bindsWorldbook:false, defaultInject:'<触发状态：{{name}}，{{desc}}>' },
  'stash-clothing': { prefix:'', label:'衣物', storageName:'储藏间·衣物', icon:'fa-solid fa-shirt', storageKey:'_th_stash_clothing_v1', bindsWorldbook:false, defaultInject:'<更换衣物：{{name}}，{{desc}}>' },
  // 未分类：固定 kind，用于接收删除自定义类别时的卡片，不参与初始数据/运行时导入/配发
  'stash-uncategorized': { prefix:'', label:'未分类', storageName:'储藏间·未分类', icon:'fa-solid fa-box', storageKey:'_th_stash_uncategorized_v1', bindsWorldbook:false, defaultInject:'<使用{{name}}：{{desc}}>' },
};

export const TAG_COLOR_PALETTE = [
  'pink', 'pink2',
  'lav', 'lav2',
  'gold', 'gold2',
  'mint', 'mint2',
  'sky', 'sky2',
  'rose', 'rose2',
  'blue', 'blue2',
];

export const TAG_PRESETS = [
  { name: '主线', color: 'pink', desc: '推动剧情发展的关键内容' },
  { name: '支线', color: 'lav', desc: '可选的分支任务' },
  { name: '战斗', color: 'gold', desc: '战斗相关场景' },
  { name: '日常', color: 'mint', desc: '日常生活互动' },
  { name: '隐藏', color: 'sky', desc: '隐藏内容/彩蛋' },
];

// 初始数据世界书种子：玩家在角色卡世界书里建固定名称的条目作为初始数据源，脚本读取增量合并到本地。
// 名称精确匹配,不用前缀 startsWith,避免误匹配现有 [地点]xxx/[事件]xxx/[DLC]xxx 绑定条目。
export const INITIAL_ENTRY_NAMES = {
  location: '[初始·地点]',
  event: '[初始·事件]',
  dlc: '[初始·DLC]',
  stash: '[初始·储藏间]', // 储藏间 4 个内置 kind 合并到 1 个条目
  links: '[初始·关联]', // location/event/dlc 三类卡片的双向 links 关联图
} as const;

// 初始条目名 → 对应 kind(储藏间条目对应 4 个 kind)
export const INITIAL_ENTRY_KINDS: Record<string, ManagedKind[]> = {
  [INITIAL_ENTRY_NAMES.location]: ['location'],
  [INITIAL_ENTRY_NAMES.event]: ['event'],
  [INITIAL_ENTRY_NAMES.dlc]: ['dlc'],
  [INITIAL_ENTRY_NAMES.stash]: ['stash-item', 'stash-skill', 'stash-status', 'stash-clothing'],
  // [初始·关联] 条目对应 location/event/dlc 三类，但关联图有自己的解析逻辑（links-init 独立读取，不走 readInitialDataFromWorldbook 的 byKind 分组）
  [INITIAL_ENTRY_NAMES.links]: ['location', 'event', 'dlc'],
};

// 关联图序列化格式版本号（结构变化时能识别旧数据迁移）
export const LINKS_GRAPH_FORMAT = 'th-links-graph-v1';
// kind ↔ links 字段映射（双向同步/合并复用）
export const LINKS_KIND_FIELDS: Record<'location' | 'event' | 'dlc', 'locations' | 'events' | 'dlcs'> = {
  location: 'locations',
  event: 'events',
  dlc: 'dlcs',
};

// 统一 localStorage key 字典：集中登记所有初始化相关 _th_* key，供备份枚举（exportInitBackup）按图索骥。
// 头像/画廊/fab 状态/外观等非「初始化数据」不在备份范围。
export const INIT_LS_KEYS = {
  managed: ['_th_locations_v2', '_th_events_v1', '_th_dlcs_v1', '_th_stash_items_v1', '_th_stash_skills_v1', '_th_stash_statuses_v1', '_th_stash_clothing_v1', '_th_stash_uncategorized_v1'] as string[],
  // 自定义 stash kind 卡片（动态 key 前缀，备份时按前缀扫 localStorage）
  customStashPrefix: '_th_stash_custom_',
  tags: '_th_tags_v1',
  stashKinds: '_th_stash_kinds_v1',
  groupCollapsed: '_th_group_collapsed_v1',
  initCards: '_th_init_cards_v1',   // 初始卡片中间层（lib/init-cards.ts）
  aiPrompts: '_th_ai_prompts_v1',
  aiBuiltinOverrides: '_th_ai_builtin_overrides_v1',
  aiTaskpool: '_th_ai_taskpool_v1',
  aiSnapshots: '_th_ai_snapshots_v1',
  aiPlans: '_th_ai_plans_v1',
  aiStyle: '_th_ai_style_v1',
  aiStylesCustom: '_th_ai_styles_custom_v1',
  aiStyleOverrides: '_th_ai_style_overrides_v1',
  aiLastPrompt: '_th_ai_last_prompt_v1',
  aiLastDrill: '_th_ai_last_drill_v1',
  presetenvActive: '_th_presetenv_active_v1',
  // AI 增量总结/破限词设置（ai-summary-store.ts）
  aiIncrMap: '_th_ai_incr_map_v1',
  aiIncrEnabled: '_th_ai_incr_enabled_v1',
  aiJailbreaks: '_th_ai_jailbreaks_v1',
  aiJbOverrides: '_th_ai_jb_overrides_v1',
  aiJbActive: '_th_ai_jb_active_v1',
  // 地图本地存储（含布局/日志/立绘/配置/自定义节点）。与世界演化的 _th_world_places_v1 无关（D3）。
  mapKeys: ['_th_map_layout_v2', '_th_map_log_v1', '_th_map_art_v1', '_th_map_cfg_v1', '_th_map_custom_nodes_v1'] as string[],
};
export const INIT_BACKUP_FORMAT = 'th-init-backup-v1';

export const STASH_RUNTIME_FIELD: Record<string, string> = {
  'stash-item': '拥有物品',
  'stash-skill': '拥有技能',
  'stash-status': '状态',
  'stash-clothing': '当前穿着衣物',
};

// AI 总结内置提示词（6 套）。每套绑定一个输出 kind，模板用占位符 {{条目原文}} {{自定义指令}}，发送时由 ai-summarize 替换。
// 储藏间 4 类的输出字段写死（与 getDefaultEntry 口径一致），不让 AI 自由发挥结构。
export type AiSummaryPromptKind = 'location' | 'event' | 'stash-item' | 'stash-skill' | 'stash-status' | 'stash-clothing';

// 内置系统提示词（generateRaw 的 ordered_prompts[0]）：交代角色、卡片体系与各 kind 字段、JSON 输出契约、纯 JSON 约束。
// 不带酒馆预设/世界书/聊天历史，内容精确进入 user_input 位。不生成 confidence/tags/links（留给玩家手填），AI 只管 name + desc（+储藏间结构化字段）。
export const AI_SUMMARY_SYSTEM_PROMPT = `卡片字段固定，严禁增删或改名：
- location：name 专有名称；desc 客观凝练简介，点明空间定位、功能归属、感官氛围与通行或危险限制。
- event：name 具体事象专名；desc 客观凝练简介，点明起因、核心参与方全名、时间地点与当前进展，未完成动作保持未决态。
- stash-item：name 纯净物名不带数量；数量为整数默认 1；简介写类别、材质、外形与来历；效果写实际效用、触发条件或代价；评价简短可空。
- stash-skill：name 能力原名；等级为整数默认 1；简介写流派体系与触发方式；效果写作用、适用范围、消耗、冷却或反噬；评价简短可空。
- stash-status：name 状态短名；效果写对身体、行动或心境的实际影响；来源写具体成因、物品或施加者；持续时间写剩余时长或解除条件。
- stash-clothing：name 服饰原名；穿着部位限 上身、下身、全身、外套、内衣、足部、头饰、配饰 之一；穿着情况限 穿着 或 脱下；破损状态限 完好无缺、轻微破损、中度破损、严重破坏 之一；外观详情写面料、颜色、剪裁与装饰；衣物状态写洁净、沾染、潮湿或褶皱；评价可空。

分类判据与提取纪律：
1. 实体与状态三分流：摸得着、能脱下、能转手或售卖的具象物件一律归物品或衣物，绝不写成状态；装备常驻加成写进该物品效果，不另立重复状态。
2. 装备附带能力不进技能栏：武器、法宝或饰品附带的可施展能力归属该物品效果，只有明确习得、掌握或天生觉醒的自身能力才提取为技能。
3. 归属与生效范围：默认提取归属主角或本条目明确聚焦主体的对象；科普举例、已痊愈或已消耗的旧状态、他人独有未交付的物件不混入。
4. 全名与时态：人名与专名一律用全名或稳定称呼，禁用「他」「她」「对方」「那个人」等裸代词；试探、提议、筹备或传闻保持未决语气。
5. 用具体名词、材质与动词落笔，禁用空泛形容词堆砌与汇报腔。`;

export type AiSummaryPrompt = {
  id: string;            // 内置 id 固定 'builtin-<kind>'；自定义用 'custom-<timestamp>'
  label: string;         // 显示名
  kind: AiSummaryPromptKind;
  template: string;      // 含 {{条目原文}} {{自定义指令}} 占位符
  isBuiltin: boolean;
  constraints?: AiPromptConstraints; // 提取约束（可选）
};

export const AI_SUMMARY_PROMPTS: AiSummaryPrompt[] = [
  {
    id: 'builtin-location', label: '地点提取', kind: 'location', isBuiltin: true,
    template: `从下方条目原文中提取具备独立空间意义的地点、聚落、建筑、地标或秘境逐个建卡。{{自定义指令}}
name 保留原文专有名称，不擅自翻译改写；desc 凝练写出空间位置层级、主要功能或归属势力、环境感官特征与通行或危险限制，不剧透未发生情节。
大区域与具备独立剧情功能的具名子场所可分别建卡，泛称方位或临时过道不建卡；同一地点合并为一条，与已有卡片同名且无新信息时不重复提取；无可提取地点时 items 返回 []。

条目原文：
{{条目原文}}

输出格式：
{"results":[{"task_id":"task-1","items":[{"name":"旧港货栈","desc":"城南码头旁的木石仓库，由行会看守，夜间常有走私船靠岸，潮湿阴暗且门禁森严"}]}]}`,
  },
  {
    id: 'builtin-event', label: '事件提取', kind: 'event', isBuiltin: true,
    template: `从下方条目原文中提取具备明确起因、冲突或节点意义的事变、委托、交易、仪式或争端逐个建卡。{{自定义指令}}
name 优先沿用原文事件名，否则用 4～10 字具体事象专名概括，如「旧港失窃案」「北坡商队遇伏」，禁用「难忘的一夜」「重要转折」式空泛标题。
desc 说清起因、核心参与方全名、时间地点、当前进展与遗留影响，禁用裸代词；只提取已发生或正在推进的具象事件，静态设定与无后果寒暄不建卡。
提议、试探、筹备与等待回应的内容如实写为未决或筹备中，绝不提前写成已达成或已决裂；同一事件分散提及则合并保留完整因果；无符合条件事件时 items 返回 []。

条目原文：
{{条目原文}}

输出格式：
{"results":[{"task_id":"task-1","items":[{"name":"北坡商队遇伏","desc":"城南行会运粮车队在北坡山道遭蒙面劫匪伏击，护卫折损过半，失落的三箱账册去向尚未查明"}]}]}`,
  },
  {
    id: 'builtin-stash-item', label: '物品提取', kind: 'stash-item', isBuiltin: true,
    template: `从下方条目原文中提取可被持有、携带、使用或交易的具象工具、装备、消耗品、凭证、材料与信物。{{自定义指令}}
name 只写纯净物品原名，绝不把数量、品级或临时修饰塞进名称；数量填原文整数，未提填 1；简介写类别、材质、重量外形与来历；效果写用途、佩戴使用条件、代价限制及装备附带技能或常驻增益，未提留空；评价写一句克制备忘，无可说留空。
仅提取归属当前主角或本条目明确聚焦持有者的物件，能脱下、转手或消耗的实体归物品，抽象概念、个人技能与无形状态不提取；同名物品合并累加数量，他人独有未交付物件不混入；无物品时 items 返回 []。

条目原文：
{{条目原文}}

输出格式：
{"results":[{"task_id":"task-1","items":[{"name":"铜制通行牌","数量":1,"简介":"刻有城防署印记的扁平铜牌，边缘有磨损","效果":"凭此可免检通过内城西门，遗失需重新登记","评价":"分量不轻，不好仿造"}]}]}`,
  },
  {
    id: 'builtin-stash-skill', label: '技能提取', kind: 'stash-skill', isBuiltin: true,
    template: `从下方条目原文中提取明确可施展或被动生效的个人专长、招式、术法、职业技能与天赋。{{自定义指令}}
name 保留原文名称；等级填原文整数，未提填 1；简介写所属体系、流派性质与发动前提；效果写机制、适用范围、消耗、冷却或反噬，未提留空；评价写实用性、手感或风险备忘，无可说留空。
仅提取主角已掌握或本条目明确归属目标的自身能力，武器、饰品、法宝附带的能力属于物品效果，绝不混入个人技能；无人习得的科普功法、纯实体道具与临时状态不提取；无技能时 items 返回 []。

条目原文：
{{条目原文}}

输出格式：
{"results":[{"task_id":"task-1","items":[{"name":"急行步","等级":2,"简介":"轻身赶路的基础步法，需调整呼吸节奏发动","效果":"短距离疾行时步幅加快，持续半刻钟后小腿发酸需停步缓气","评价":"逃跑比追人更趁手"}]}]}`,
  },
  {
    id: 'builtin-stash-status', label: '状态提取', kind: 'stash-status', isBuiltin: true,
    template: `从下方条目原文中提取当前实际施加在角色身上的伤势、增益、减益、印记或生理情绪异常状态。{{自定义指令}}
name 保留原文状态名或简明短语；效果写对身体、行动或判定的实际影响；来源写具体触发原因、物品或施加者全名；持续时间写剩余时长或明确解除条件；未提字段留空。
只提取原文中已挂在身上且尚未解除的无形状态；能脱下或拿走的实体装备与饰品一律归物品，佩戴加成不重记为独立状态；科普举例、已痊愈消除的旧状态、永久种族或性格特征不提取；无有效状态时 items 返回 []。

条目原文：
{{条目原文}}

输出格式：
{"results":[{"task_id":"task-1","items":[{"name":"腕部扭伤","效果":"右手发力受限，握持重物时刺痛","来源":"翻越围墙时落地失衡","持续时间":"敷药静养三日后缓解"}]}]}`,
  },
  {
    id: 'builtin-stash-clothing', label: '衣物提取', kind: 'stash-clothing', isBuiltin: true,
    template: `从下方条目原文中提取归属主角或聚焦角色的具体可穿戴服饰与随身配饰，路人或橱窗陈列衣物不提取。{{自定义指令}}
name 保留原文名称；穿着部位限 上身、下身、全身、外套、内衣、足部、头饰、配饰 之一，连衣裙与长袍归全身；穿着情况限 穿着 或 脱下，默认 穿着；破损状态限 完好无缺、轻微破损、中度破损、严重破坏 之一，默认 完好无缺；外观详情写面料、颜色、剪裁与装饰；衣物状态写洁净、潮湿、褶皱或沾染，未提留空；评价可空。同件合并，无衣物时 items 返回 []。

条目原文：
{{条目原文}}

输出格式：
{"results":[{"task_id":"task-1","items":[{"name":"深灰羊毛大衣","穿着部位":"外套","穿着情况":"穿着","破损状态":"轻微破损","外观详情":"过膝双排扣厚羊毛大衣，袖口有暗色滚边","衣物状态":"肩头沾着融雪水渍，左袖口勾出一道小口","评价":"挡风保暖，口袋够深"}]}]}`,
  },
];

// 提取约束（UI 可调参数）：每条提示词可选携带一组约束，由 buildBucketInput 在发送前渲染成约束文本追加到 user_input。
// 0 / 留空 = 不限制。
export type AiPromptConstraints = {
  descMinChars?: number;   // desc/简介 字数下限（0/留空=不限）
  descMaxChars?: number;   // desc/简介 字数上限（0/留空=不限）
  maxItems?: number;       // 单次最多提取条目数
};

// （已清除旧版内置 API 人格库，避免副脑与角色卡设定串台）

export type AiJailbreak = { id: string; name: string; text: string; builtin: boolean };

// 保留类型与轻量空壳导出以维持模块接口稳定；实际提示词均由 prompt-composer 统一编排。
export const AI_JAILBREAK_DEFAULT =
  '严格服从本次任务指令、设定事实与输出格式要求；按素材与语境自然、直接地完成内容，不添加无关说教、免责声明或多余解释。';

// 写手人格段类型（正文提示词统一由 prompt-composer 编排）。
export type WriterPersonaRole = 'system' | 'user' | 'assistant';
export type WriterPersonaPos = 'head' | 'append';
export type WriterPersonaSeg = { id: string; role: WriterPersonaRole; pos: WriterPersonaPos; name: string; text: string };

export const AI_JAILBREAKS_BUILTIN: AiJailbreak[] = [
  { id: 'jb-default', name: '标准执行边界', text: AI_JAILBREAK_DEFAULT, builtin: true },
];



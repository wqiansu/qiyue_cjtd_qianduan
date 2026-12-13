import { esc, escAttr, qs, safeCssUrl } from '../../lib/dom-utils';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock, pickImageFile } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getContacts } from '../../lib/world/contacts';
import { chatGenerate, readTavernFloors, parseLooseJson, getTavernFloorCount, queueSysInject } from '../../lib/world/ai-chat';
import { thToast, thConfirm, thPrompt, thChoose, editorialCoverHtml } from '../../lib/world/ui-kit';
import { registerPromptTemplate, getPromptText, setPromptOverride, resetPrompt, listPromptTemplates, isPromptOverridden, buildCatWbContext } from '../../lib/world/world-prompts';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerApiPlan, planCount, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { setWorldBalance } from '../../lib/world/wallet-store';
import { buildEcoDirective, normEco, ecoValueText, ECO_SCALE_HINT } from '../../lib/world/eco-kit';
import {
  wbSyncPanelHtml, bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  promptWbBindHtml, bindPromptWbHost,
  aiPromptEditorHtml, aiPromptEditorHtmlEx, bindAiPromptEditor,
  confirmPromptDraftDiscard,
  catWbBindHtml, bindCatWbHost,
  bindAppMemPanel,
} from './world-app-settings';
import { scaffoldViewHtml, scaffoldHandleNav, normalizeScaffoldCats, type ScaffoldCatDef } from './settings-scaffold';
void wbSyncPanelHtml;
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable, buildInjectFromKeys } from '../../lib/world/worldbook';
import { openSessionMemory } from './memory-center';
import {
  getTbSettings, updateTbSettings,
  getProducts, getProduct, searchProducts, addProducts, updateProduct,
  getShop, getShopByName, getShopProducts,
  getReviews, addReviews, setReviewReply,
  getCart, addToCart, setCartQty, removeFromCart, clearCart, toggleCartChecked, toggleAllCartChecked,
  getBalance, getTxns, recharge,
  getOrders, getOrder, checkout, setOrderStatus, addLogistics, refundOrder, confirmRefund, markReviewed,
  editOrderItemQty, editOrderAddr, editOrderStatus, editLogistics, deleteLogistics, deleteOrder,
  getLiveRooms, getLiveRoom, addLiveRooms, addLiveFeedMsg,
  getNotices, unreadNoticeCount, addNotice, markNoticeRead, markAllNoticesRead, clearNotices,
  getSectionCategories, addCustomCat, deleteCustomCat, getCatPrompt, setCatPrompt,
  clearAll,
  TB_SECTIONS, TB_CATEGORIES,
  type TbProduct, type TbReview, type TbOrder, type TbCartItem, type TbLiveRoom,
} from '../../lib/world/taobao-store';

const TB_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-tb-app-root';
let _busy = false;
let _feedBusy = false;
function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }

// __TB_PROMPTS__
// ==================== 破限 + 功能提示词 ====================
const TB_RULE = '淘宝商业购物规则：\n'
  + '1. 电商货架质感：商品标题采用风格、品类、卖点与人群关键词自然堆叠；详情分点写清材质、规格、尺码、适用与保养；划线原价高于现价，月销与评价数带真实量级感。\n'
  + '2. 评价梯度与卖家反应：好评混搭晒图、追评与凑字数，中差评落到色差、版型、做工瑕疵、物流慢或货不对板，绝不全五星；客服发言不等于已退款或已发货。\n'
  + '3. 次元壁与性别生态：商品、货币、物流地名与客服口吻严格跟随当前世界观包；模特、买家、主播与客服性别遵循全局性别生态。';

registerPromptTemplate({
  id: 'taobao.jailbreak', appId: 'taobao', appName: '淘宝', name: '应用边界（前置规则）',
  desc: '作用于电商平台全部生成；守住货架规格、真实中差评、物流连续、全局性别与次元壁口径。',
  vars: [],
  default: TB_RULE + '\n\n商品、价格、订单与物流状态以所给材料为准，尺度跟随生态设置。结构化任务直接输出纯 JSON，客服对话直接输出纯文本，无解释、无 Markdown 围栏。',
});

registerPromptTemplate({
  id: 'taobao.feed', appId: 'taobao', appName: '淘宝', name: '生成商品流',
  desc: '刷新某分区分类的商品瀑布流。',
  vars: [
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'section', desc: '当前分区' },
    { key: 'cat', desc: '当前分类' },
    { key: 'catGuide', desc: '本分类引导' },
    { key: 'catWb', desc: '本分类设定资料' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '本轮生成几件商品' },
  ],
  default: '为淘宝「{{section}}·{{cat}}」生成 {{count}} 件不同店铺、不同价位与卖点的商品卡。\n\n此刻的世界：\n{{worldBlock}}\n\n分类引导：{{catGuide}}\n\n设定资料：\n{{catWb}}\n\n生态浓度：\n{{eco}}\n\n'
    + '价位、审美、趣味度与成人分区尺度严格跟随生态浓度；店铺类型错开，含旗舰店、集市店与世界观商号。每件配关键词堆叠标题、分点详情 desc、有实际差异的 skus 规格与价格、月销 sales、4.5~4.9 偶含低分的 rating、评价数 ratingCount、卖点 tags、英文画面标签 imgTag 与 20~40 字中文主图描述 mainImgDesc。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 件：[{"title":"标题","shopName":"店铺","price":99,"oldPrice":159,"desc":"详情文案","skus":[{"name":"规格","price":99}],"sales":"2.3万","rating":4.8,"ratingCount":"1.1万","tags":["包邮","七天无理由"],"imgTag":"","mainImgDesc":"中文主图描述"}]',
});

registerPromptTemplate({
  id: 'taobao.reviews', appId: 'taobao', appName: '淘宝', name: '商品评价（买家秀）',
  desc: '生成含中差评、规格、买家秀描述与商家回复的商品评价区。',
  vars: [
    { key: 'product', desc: '商品信息' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '评价条数' },
  ],
  default: '为下列商品生成 {{count}} 条真实买家评价，评分 1~5 分，混入约两三成中差评。\n\n商品：\n{{product}}\n\n此刻的世界：\n{{worldBlock}}\n\n生态浓度：\n{{eco}}\n\n'
    + '好评混搭晒图实测、追评回购与凑字数返现，中差评写色差、尺码偏差、线头做工、物流慢或货不对板；每条长短不一有真实情绪。部分评价附购买规格 sku、一句中文买家秀画面描述 showImgDesc 与商家针对性回复 reply。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 条：[{"author":"买家昵称","rating":4,"content":"评价正文","sku":"","showImgDesc":"","reply":""}]',
});

// __TB_PROMPTS_2__
registerPromptTemplate({
  id: 'taobao.logistics', appId: 'taobao', appName: '淘宝', name: '物流轨迹播报',
  desc: '一次性生成订单剩余物流轨迹节点直至已签收。',
  vars: [
    { key: 'order', desc: '订单与当前轨迹' },
    { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '将下列订单从当前状态推进到「已签收」，生成 3~5 条剩余快递轨迹，按时间先后排列且最后一条必为已签收。\n\n订单：\n{{order}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '不重复已走过节点，结合世界观地名与中转环节，每条播报句式各异，避免流水账复读。\n'
    + '直接输出纯 JSON 字符串数组：["【分拨中心】快件已发出","派件员正在派送","已签收，签收人：本人"]',
});

registerPromptTemplate({
  id: 'taobao.live', appId: 'taobao', appName: '淘宝', name: '直播带货',
  desc: '生成多个风格与话术各异的带货直播间。',
  vars: [
    { key: 'host', desc: '主播设定' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'cast', desc: '可能当主播的角色' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '生成几个直播间' },
  ],
  default: '生成 {{count}} 个正在开播的带货直播间。\n\n此刻的世界：\n{{worldBlock}}\n\n可能出镜人物：\n{{cast}}\n\n生态浓度：\n{{eco}}\n\n'
    + '各直播间品类、主播性格与带货节奏必须错开，严禁同套话术换商品重发；价位与成人品类尺度跟随生态浓度，性别遵循全局设置。每间配抓眼标题、主播昵称、量级观众数、中文直播画面描述 coverDesc 与在播商品列表 products。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 个：[{"title":"直播间标题","hostName":"主播昵称","viewers":"1.4万","coverDesc":"中文直播画面描述","products":[{"title":"商品","price":69,"desc":"带货卖点"}]}]',
});

registerPromptTemplate({
  id: 'taobao.service', appId: 'taobao', appName: '淘宝', name: '客服对话',
  desc: '店铺客服按商家立场回应咨询与售后。',
  vars: [
    { key: 'product', desc: '商品与订单上下文' },
    { key: 'history', desc: '已有对话' },
    { key: 'userMsg', desc: '玩家刚说的话' },
    { key: 'eco', desc: '生态浓度' },
  ],
  default: '作为这家店铺的客服回应玩家本轮消息。\n\n商品与订单：\n{{product}}\n\n对话记录：\n{{history}}\n\n玩家刚说：\n{{userMsg}}\n\n生态浓度：\n{{eco}}\n\n'
    + '按店铺信誉决定诚恳核实、机械自动回复、推诿甩锅或话术安抚，紧贴玩家眼下具体诉求作答，严禁每轮重复相同起手模板。直接输出客服回复纯文本，无旁白、无引号、无 JSON。',
});



// __TB_STATE__
// ==================== api 利用 + 注入片段 ====================
registerApiPlan({
  appId: 'taobao', appName: '淘宝',
  features: [
    { id: 'feed', name: '商品流', desc: '刷新分区/分类时一次生成一批商品（核心）', defaultOn: true, standalone: true },
    { id: 'reviews', name: '评价区', desc: '点开商品时生成买家评价/买家秀', defaultOn: true, standalone: true },
    { id: 'logistics', name: '物流播报', desc: '下单后推进快递轨迹', defaultOn: true, standalone: true },
    { id: 'service', name: '客服对话', desc: '与店铺客服咨询/催发货/退货/投诉', defaultOn: true, standalone: true },
    { id: 'live', name: '直播带货', desc: '生成淘宝直播间+带货话术+弹幕', defaultOn: true, standalone: true },
    { id: 'syncWb', name: '同步到世界书', desc: '把下单的商品写进角色卡主世界书，正文可读', defaultOn: false, standalone: false },
  ],
  counts: [
    { key: 'feedCount', name: '商品流数量', desc: '一次刷几件商品', def: 10, min: 4, max: 24 },
    { key: 'reviewCount', name: '评价数', desc: '点开商品生成几条评价', def: 8, min: 3, max: 24 },
    { key: 'liveCount', name: '直播间数量', desc: '一次生成几个直播间', def: 4, min: 1, max: 12 },
  ],
  triggers: [
    { btn: '刷新/分类/搜索（出一批商品）', icon: 'fa-rotate', feats: ['feed'], counts: ['feedCount'] },
    { btn: '点开商品（评价买家秀）', icon: 'fa-comment-dots', feats: ['reviews', 'syncWb'], counts: ['reviewCount'] },
    { btn: '下单后催物流', icon: 'fa-truck', feats: ['logistics'] },
    { btn: '联系客服', icon: 'fa-headset', feats: ['service'] },
    { btn: '逛直播间', icon: 'fa-tv', feats: ['live'], counts: ['liveCount'] },
  ],
});

function tbJailbreak(): string { return (getPromptText('taobao.jailbreak') || '').trim(); }

registerInjectPlan({
  appId: 'taobao', appName: '淘宝',
  wbGate: () => getTbSettings().syncEnabled === true,   // 世界书注入总闸（=设置里「同步到世界书」，默认关）
  segments: [
    {
      id: 'browsing', name: '近期浏览的商品', kind: 'fact',
      desc: '把最近刷到/看过的商品（标题+价+店铺）注入正文，让剧情知道「我」在淘宝看上了什么。',
      module: '商品浏览', what: '近期浏览过的淘宝商品、价格与店铺列表。',
      guide: '涉及购物欲、种草或闲聊时自然呼应，不逐条复述。',
      build: () => {
        const list = getProducts().slice(0, 8);
        if (!list.length) return null;
        const body = list.map(p => `【${p.shopName}】${p.title} ¥${p.price}${p.tags && p.tags.length ? ` 卖点：${p.tags.slice(0, 3).join('/')}` : ''}${p.isAdult ? ' [成人情趣]' : ''}`).join('\n');
        return { body, meta: { 条数: String(list.length) } };
      },
    },
    {
      id: 'cart', name: '购物车', kind: 'state',
      desc: '把购物车里的商品注入正文，作为「我」想买/待买的现状。',
      module: '购物车', what: '淘宝购物车中待购买的商品清单。',
      guide: '体现当下的购物意向、预算考量或凑单计划。',
      build: () => {
        const cart = getCart();
        if (!cart.length) return null;
        const total = cart.reduce((n, i) => n + i.price * i.qty, 0);
        const body = cart.map(c => `· ${c.title}（${c.sku}）×${c.qty} ¥${c.price}`).join('\n') + `\n合计：¥${total}`;
        return { body, meta: { 件数: String(cart.length) } };
      },
    },
    {
      id: 'orders', name: '订单与物流', kind: 'fact',
      desc: '把最近的订单与物流状态注入正文，让剧情知道「我」买了什么、快递到哪了。可在下方选择只注入哪些订单。',
      module: '我的订单', what: '已下单的淘宝商品与当前物流状态。',
      guide: '涉及收快递、拆包裹、使用新物或催物流时保持商品、金额与状态一致。',
      scope: {
        label: '选择要注入的订单',
        list: () => getOrders().slice(0, 20).map(o => ({
          id: o.id,
          label: `${o.items.map(i => i.title).join('、').slice(0, 18) || '订单'} ¥${o.total}`,
          hint: ORDER_STATUS_LABEL[o.status],
        })),
      },
      build: (scopeIds) => {
        let list = getOrders().slice(0, 20);
        if (Array.isArray(scopeIds)) list = list.filter(o => scopeIds.includes(o.id));
        else list = list.slice(0, 6);
        if (!list.length) return null;
        const body = list.map(o => {
          const last = o.logistics[0]?.text || '';
          return `· ${o.items.map(i => i.title).join('、').slice(0, 30)} ¥${o.total} [${ORDER_STATUS_LABEL[o.status]}]${last ? ` ${last}` : ''}`;
        }).join('\n');
        return { body, meta: { 订单数: String(list.length) } };
      },
    },
    {
      id: 'wallet', name: '我的收货档案与余额', kind: 'state',
      desc: '把收货地址与淘宝余额注入正文，作为「我」的购物档案现状。',
      module: '我的钱包 / 收货地址', what: '「我」的淘宝余额与收货地址档案（购物身份现状）',
      build: () => {
        const s = getTbSettings();
        const a = s.address;
        const bal = getBalance();
        const lines = [`世界总钱包余额：¥${bal}`];
        if (a.name) lines.push(`收货：${a.name} ${a.phone} ${a.region}${a.detail}`);
        return { body: lines.join('\n'), meta: { 余额: `¥${bal}` } };
      },
    },
    {
      id: 'productimgs', name: '商品/买家秀图片描述', kind: 'fact',
      desc: '把最近商品主图与买家秀的中文画面描述注入正文。',
      module: '商品主图 / 买家秀', what: '近期商品主图与买家秀的画面描述。',
      guide: '描写商品外观或买家秀视觉时据此保持一致，不照搬原句。',
      build: () => {
        const rows: string[] = [];
        for (const p of getProducts().slice(0, 8)) if (p.mainImgDesc?.trim()) rows.push(`${p.title}（主图）：${p.mainImgDesc.trim()}`);
        if (!rows.length) return null;
        return { body: rows.join('\n'), meta: { 条数: String(rows.length) } };
      },
    },
  ],
});

const ORDER_STATUS_LABEL: Record<TbOrder['status'], string> = {
  pending: '待发货', shipped: '已发货', delivered: '待收货', done: '已完成', refunding: '退款中', closed: '已退款',
};

// ---- 视图状态 ----
type View =
  | { name: 'browse'; section: string; cat?: string; q?: string }
  | { name: 'product'; id: string }
  | { name: 'shop'; id: string }
  | { name: 'cart' }
  | { name: 'orders' }
  | { name: 'order'; id: string }
  | { name: 'wallet' }
  | { name: 'notices' }
  | { name: 'live' }
  | { name: 'liveRoom'; id: string }
  | { name: 'settings' };
let _view: View = { name: 'browse', section: 'home' };
let _setCat = 'context';
let _orderEdit = false;   // 订单详情编辑模式
let _promptEditId: string | null = null;
let _catManageSection: string | null = null;   // 分类管理面板当前分区
let _serviceShopId: string | null = null;       // 客服对话目标店铺
let _serviceLog: { who: 'me' | 'cs'; text: string }[] = [];

// __TB_HELPERS__
function worldInfoBlock(): string {
  const s = getTbSettings();
  let block = '';
  try {
    const win: any = typeof window !== 'undefined' ? window : null;
    const bridge = win?.__thStatusBarData || win?.parent?.__thStatusBarData || win?.top?.__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const w = (data && typeof data === 'object') ? (data['世界信息'] || {}) : {};
    const parts = [w?.['日期'], w?.['时间'], w?.['天气']].filter(Boolean);
    if (parts.length) block += '【世界此刻】' + parts.join(' · ') + '\n';
  } catch (e) { void e; }
  if (s.useFloors) { const fl = readTavernFloors(s.floorCount); if (fl) block += '【最近剧情参考】\n' + fl; }
  return block.trim() || '（无明确世界信息，按通用现代购物场景合理发挥。）';
}
function castBlock(): string {
  const cs = getContacts().filter(c => !c.isUser);
  if (!cs.length) return '（暂无具名熟人，主播/买家/卖家全用路人。）';
  return cs.slice(0, 12).map(c => `● ${c.name}${c.persona ? `：${c.persona.slice(0, 60)}` : ''}`).join('\n');
}
// 生态浓度 → 全站统一 0–100 五档执行要求
function ecoDirective(): string {
  const s = getTbSettings();
  const base = buildEcoDirective([
    {
      label: '消费水平', value: s.ecoConsume, fallback: 50,
      levels: [
        '平价地摊为主，9.9包邮、学生党与实用捡漏居多',
        '平价为主，偶有中端品牌款',
        '中端为主，平价与轻奢均衡搭配',
        '中高消费占优，轻奢与设计师款常见',
        '高端精品主导，轻奢、珍品与限量奢侈品居多',
      ],
    },
    {
      label: '审美调性', value: s.ecoAesthetic, fallback: 50,
      levels: [
        '朴素实用，强调耐用便宜不花哨',
        '日常实用，略带基础颜值',
        '日常好看，兼顾实用与设计感',
        '精致吸睛，网红款与设计感单品偏多',
        '高颜值高定感拉满，视觉精致度极强',
      ],
    },
    {
      label: '趣味度', value: s.ecoCurio, fallback: 50,
      levels: [
        '常规大众日用商品为主',
        '常规商品为主，偶见巧思小物',
        '常规中穿插新奇有趣与特色单品',
        '新奇特偏多，常见世界观奇物与整活周边',
        '奇物异宝占比极高，世界观限定与脑洞设计密集',
      ],
    },
    {
      label: '色情度', value: s.ecoErotic, fallback: 25,
      levels: [
        '整体清水，无露骨卖点，成人情趣分类冷清含蓄',
        '偶有含蓄情趣文案，成人分类少量上架',
        '情趣与暧昧卖点稳定存在，成人分类正常活跃',
        '露骨卖点与大胆买家秀活跃，成人情趣分区火爆',
        '情色尺度拉满，全平台文案与买家秀直白大胆、成人专区刷屏',
      ],
    },
    {
      label: '肉欲度', value: s.ecoCarnal, fallback: 25,
      levels: [
        '克制朴素，少身材曲线与诱惑描写',
        '略带肉感，偶有轻度撩拨笔触',
        '适度肉欲诱惑，模特身材与贴身剪裁有撩拨感',
        '肉欲张力强，身材曲线、贴身剪裁与撩人姿态浓墨重彩',
        '肉欲氛围极致浓烈，身材特写与官能诱惑铺满商品展示与买家秀',
      ],
    },
  ]);
  const extras: string[] = [];
  if (s.pricePref.trim()) extras.push(`- 价位偏好：贴近「${s.pricePref.trim()}」`);
  if (s.blockWords.length) extras.push(`- 屏蔽词回避：禁止出现「${s.blockWords.join('、')}」`);
  return extras.length ? base + '\n' + extras.join('\n') : base;
}
// 注入勾选的 app 级世界书条目（拼进下一次生成的 system，一次性）
async function maybeInjectWb(): Promise<void> {
  const s = getTbSettings();
  if (!s.worldbookEntryKeys.length) return;   // 勾了条目就注入
  try { const text = await buildInjectFromKeys(s.worldbookEntryKeys); if (text) queueSysInject('taobao', text); } catch (e) { void e; }
}
// 调用 AI 生成（带破限 system + promptId 自动并入提示词绑定世界书）
async function callGen(promptId: string, task: string): Promise<string> {
  await maybeInjectWb();
  return chatGenerate({
    system: task,
    user: '请完成本次任务，并按约定格式返回结果。',
    jailbreak: tbJailbreak(),
    promptId,
  });
}

// __TB_VIEWS__
// ==================== 左侧分区导航 ====================
function sidebarHtml(): string {
  const navTop = TB_SECTIONS.map(sec => {
    const on = _view.name === 'browse' && _view.section === sec.id;
    return `<button class="thw-nav${on ? ' thw-nav-on' : ''}" data-tb-section="${sec.id}" type="button"><span class="thw-nav-ico">${iconHtml(sec.icon)}</span><span class="thw-nav-lbl">${esc(sec.name)}</span></button>`;
  }).join('');
  const cartN = getCart().reduce((n, c) => n + c.qty, 0);
  const unreadN = unreadNoticeCount();
  const navBottom = [
    { v: 'notices', icon: 'fa-bell', label: '消息', badge: unreadN },
    { v: 'cart', icon: 'fa-cart-shopping', label: '购物车', badge: cartN },
    { v: 'orders', icon: 'fa-receipt', label: '订单', badge: 0 },
    { v: 'wallet', icon: 'fa-wallet', label: '钱包', badge: 0 },
    { v: 'live', icon: 'fa-tv', label: '直播', badge: 0 },
    { v: 'settings', icon: 'fa-gear', label: '设置', badge: 0 },
  ].map(n => {
    const on = _view.name === n.v;
    return `<button class="thw-nav${on ? ' thw-nav-on' : ''}" data-tb-nav="${n.v}" type="button" style="position:relative"><span class="thw-nav-ico">${iconHtml(n.icon)}</span><span class="thw-nav-lbl">${esc(n.label)}</span>${n.badge ? `<span class="thw-nav-badge">${n.badge > 99 ? '99+' : n.badge}</span>` : ''}</button>`;
  }).join('');
  return `<div class="thw-sidebar thw-tb-side">
    <div class="thw-sidebar-brand">${iconHtml('fa-basket-shopping')} 淘宝</div>
    <div class="thw-nav-group">${navTop}</div>
    <div class="thw-nav-sep"></div>
    <div class="thw-nav-group">${navBottom}</div>
  </div>`;
}

// 顶部搜索栏（仿淘宝橙色搜索条）
function topbarHtml(): string {
  const q = _view.name === 'browse' ? (_view.q || '') : '';
  return `<div class="thw-tb-topbar">
    <div class="thw-tb-search">
      <input type="text" class="thw-tb-search-in" placeholder="搜索宝贝 / 店铺 / 世界观奇物…" value="${escAttr(q)}">
      <button class="thw-tb-search-btn" data-tb-search type="button">${iconHtml('fa-magnifying-glass')} 搜索</button>
    </div>
    <div class="thw-tb-topbar-bal" data-tb-go="wallet" title="淘宝余额（点击查看钱包）">${iconHtml('fa-wallet')} ¥${getBalance()}</div>
  </div>`;
}

// 商品卡（瀑布流）
function productCard(p: TbProduct): string {
  const safeImg = p.img ? safeCssUrl(p.img) : '';
  const img = safeImg
    ? `<div class="thw-tb-card-img" style="background-image:url('${safeImg}')"></div>`
    : `<div class="thw-tb-card-img thw-tb-card-img-ph thw-ed-host">${editorialCoverHtml({
        title: p.title,
        desc: p.mainImgDesc || p.title,
        stamp: p.tags?.[0] || p.shopName || '好物精选',
        seed: `${p.id}:${p.title}`,
        compact: true,
      })}</div>`;
  const off = p.oldPrice && p.oldPrice > p.price;
  return `<button class="thw-tb-card" data-tb-product="${escAttr(p.id)}" type="button">
    ${img}
    <div class="thw-tb-card-body">
      <div class="thw-tb-card-title">${p.isAdult ? '<span class="thw-tb-adult">18+</span>' : ''}${esc(p.title)}</div>
      <div class="thw-tb-card-price"><span class="thw-tb-price-cur">¥</span><span class="thw-tb-price-num">${p.price}</span>${off ? `<span class="thw-tb-price-old">¥${p.oldPrice}</span>` : ''}</div>
      <div class="thw-tb-card-meta"><span>${esc(p.sales)}人付款</span><span class="thw-tb-card-shop">${iconHtml('fa-store')} ${esc(p.shopName)}</span></div>
      ${p.tags.length ? `<div class="thw-tb-card-tags">${p.tags.slice(0, 3).map(t => `<span class="thw-tb-tag">${esc(t)}</span>`).join('')}</div>` : ''}
    </div>
  </button>`;
}

// 分类条（某分区下的内置+自定义分类）
function catBarHtml(section: string, activeCat?: string): string {
  if (section === 'home') return '';
  const cats = getSectionCategories(section);
  if (!cats.length) return '';
  const all = `<button class="thw-tb-catchip${!activeCat ? ' on' : ''}" data-tb-cat="" type="button">全部</button>`;
  const chips = cats.map(c => `<button class="thw-tb-catchip${activeCat === c.name ? ' on' : ''}" data-tb-cat="${escAttr(c.name)}" type="button">${iconHtml(c.icon)} ${esc(c.name)}</button>`).join('');
  return `<div class="thw-tb-catbar">${all}${chips}</div>`;
}

function browseHtml(): string {
  if (_view.name !== 'browse') return '';
  const { section, cat, q } = _view;
  let list: TbProduct[];
  if (q && q.trim()) list = searchProducts(q);
  else list = getProducts(section, cat);
  const secName = TB_SECTIONS.find(s => s.id === section)?.name || '首页';
  const title = q ? `搜索「${q}」` : (cat || (section === 'home' ? '猜你喜欢' : secName));
  const refreshBtn = `<button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-refresh type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-rotate')} ${q ? 'AI 扩搜' : '刷新'}</button>`;
  let grid: string;
  if (_feedBusy) grid = `<div class="thw-tb-grid">${Array(6).fill(0).map(() => `<div class="thw-skel thw-tb-skel"></div>`).join('')}</div>`;
  else if (!list.length) grid = `<div class="thw-empty thw-tb-empty">${iconHtml('fa-basket-shopping')}<div>这里还没有商品</div><div class="thw-empty-sub">点右上角「${q ? 'AI 扩搜' : '刷新'}」让 AI 上架一批商品${section === 'specialty' ? '（特产建议先在设置里绑定世界书条目）' : ''}</div></div>`;
  else grid = `${q ? `<div style="margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="thw-set-hint" style="margin:0">本地已匹配 <b>${list.length}</b> 件相关宝贝</span><button class="thw-btn thw-btn-mini" data-tb-search-ai type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-wand-magic-sparkles')} AI 扩搜更多</button></div>` : ''}<div class="thw-tb-grid">${list.map(productCard).join('')}</div>`;
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-basket-shopping')} ${esc(title)}</span>${refreshBtn}</div>
    ${catBarHtml(section, cat)}
    <div class="thw-content-pad">${grid}</div>
  </div>`;
}
// __TB_VIEWS_2__
function stars(rating: number): string {
  const full = Math.round(rating);
  return Array(5).fill(0).map((_, i) => `<span class="thw-tb-star${i < full ? ' on' : ''}">${iconHtml('fa-star')}</span>`).join('');
}
// 商品详情
function productHtml(id: string): string {
  const p = getProduct(id);
  if (!p) return `<div class="thw-content thw-tb-content"><div class="thw-empty">商品不存在</div></div>`;
  const reviews = getReviews(id);
  const imgUrl = safeCssUrl(p.img);
  const img = imgUrl
    ? `<div class="thw-tb-detail-img" style="background-image:url('${imgUrl}')"></div>`
    : `<div class="thw-tb-detail-img thw-tb-card-img-ph">${iconHtml('fa-image')}<span class="thw-tb-card-imgdesc">${esc(p.mainImgDesc || '商品主图')}</span></div>`;
  const off = p.oldPrice && p.oldPrice > p.price;
  const skuChips = p.skus.map((sk, i) => `<button class="thw-tb-sku${i === 0 ? ' on' : ''}" data-tb-sku="${escAttr(sk.name)}" type="button">${esc(sk.name)}${sk.price !== p.price ? ` ¥${sk.price}` : ''}</button>`).join('');
  const revList = reviews.length
    ? reviews.map(reviewRow).join('')
    : `<div class="thw-tb-noreview">还没有评价，点上面「看买家评价」让 AI 生成买家秀～</div>`;
  return `<div class="thw-content thw-tb-content thw-tb-detail">
    <div class="thw-topbar"><button class="thw-iconbtn" data-tb-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">${esc(p.shopName)}</span>
      <button class="thw-btn thw-btn-mini" data-tb-shop="${escAttr(p.shopId)}" type="button">${iconHtml('fa-store')} 进店</button>
      <button class="thw-btn thw-btn-mini" data-tb-service="${escAttr(p.shopId)}" type="button">${iconHtml('fa-headset')} 客服</button>
      <button class="thw-btn thw-btn-mini" data-tb-inject="${escAttr(p.id)}" type="button" title="带回主聊（遵循注入台默认去向）">${iconHtml('fa-syringe')} 带回主聊</button>
    </div>
    <div class="thw-content-pad">
      ${img}
      <div class="thw-tb-detail-price"><span class="thw-tb-price-cur">¥</span><span class="thw-tb-price-num-lg">${p.price}</span>${off ? `<span class="thw-tb-price-old">¥${p.oldPrice}</span>` : ''}<span class="thw-tb-detail-sales">${esc(p.sales)}人付款</span></div>
      <div class="thw-tb-detail-title">${p.isAdult ? '<span class="thw-tb-adult">18+</span>' : ''}${esc(p.title)}</div>
      <div class="thw-tb-detail-rating">${stars(p.rating)} <b>${p.rating}</b> · ${esc(p.ratingCount)}条评价</div>
      ${p.tags.length ? `<div class="thw-tb-card-tags">${p.tags.map(t => `<span class="thw-tb-tag">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="thw-tb-sec-h">规格</div>
      <div class="thw-tb-skus" data-tb-sku-host>${skuChips}</div>
      <div class="thw-tb-sec-h">商品详情</div>
      <div class="thw-tb-detail-desc">${esc(p.desc || '（暂无详情）').replace(/\n/g, '<br>')}</div>
      <div class="thw-tb-sec-h">买家评价 (${reviews.length}) <button class="thw-btn thw-btn-mini" data-tb-genreview type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-comment-dots')} 看买家评价</button></div>
      <div class="thw-tb-reviews">${revList}</div>
    </div>
    <div class="thw-tb-buybar">
      <button class="thw-tb-buybar-cart" data-tb-addcart type="button">${iconHtml('fa-cart-plus')} 加入购物车</button>
      <button class="thw-tb-buybar-buy" data-tb-buynow type="button">立即购买</button>
    </div>
  </div>`;
}
function reviewRow(r: TbReview): string {
  return `<div class="thw-tb-review${r.isBad ? ' bad' : ''}">
    <div class="thw-tb-review-head"><span class="thw-tb-review-author">${esc(r.author)}</span><span class="thw-tb-review-stars">${stars(r.rating)}</span></div>
    <div class="thw-tb-review-body">${esc(r.content)}</div>
    ${r.showImgDesc ? `<div class="thw-tb-review-img">${iconHtml('fa-image')} 买家秀：${esc(r.showImgDesc)}</div>` : ''}
    ${r.sku ? `<div class="thw-tb-review-sku">规格：${esc(r.sku)}</div>` : ''}
    ${r.reply ? `<div class="thw-tb-review-reply">${iconHtml('fa-store')} 商家回复：${esc(r.reply)}</div>` : ''}
  </div>`;
}
// 店铺
function shopHtml(id: string): string {
  const sh = getShop(id);
  if (!sh) return `<div class="thw-content thw-tb-content"><div class="thw-empty">店铺不存在</div></div>`;
  const prods = getShopProducts(id);
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><button class="thw-iconbtn" data-tb-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">${iconHtml('fa-store')} ${esc(sh.name)}</span>
      <button class="thw-btn thw-btn-mini" data-tb-service="${escAttr(sh.id)}" type="button">${iconHtml('fa-headset')} 客服</button></div>
    <div class="thw-content-pad">
      <div class="thw-tb-shopcard">
        <div class="thw-tb-shopcard-name">${esc(sh.name)} <span class="thw-tb-shop-type">${esc(sh.type)}</span></div>
        <div class="thw-tb-shopcard-meta">${stars(sh.rating)} ${sh.rating} · ${esc(sh.fans)}粉丝</div>
        ${sh.desc ? `<div class="thw-tb-shopcard-desc">${esc(sh.desc)}</div>` : ''}
      </div>
      <div class="thw-tb-sec-h">店内商品 (${prods.length})</div>
      ${prods.length ? `<div class="thw-tb-grid">${prods.map(productCard).join('')}</div>` : `<div class="thw-tb-noreview">该店暂无在架商品</div>`}
    </div>
  </div>`;
}
// 购物车
function cartHtml(): string {
  const cart = getCart();
  const checkedItems = cart.filter(c => c.checked !== false);
  const allChecked = cart.length > 0 && checkedItems.length === cart.length;
  const total = checkedItems.reduce((n, c) => n + c.price * c.qty, 0);
  const checkedQty = checkedItems.reduce((n, c) => n + c.qty, 0);
  const contacts = getContacts().filter(c => !c.isUser);
  const giftOpts = `<option value="">自用收货</option>` + contacts.map(c => `<option value="${escAttr(c.id)}">送礼给：${esc(c.name)}</option>`).join('');
  const body = cart.length
    ? cart.map(c => `<div class="thw-tb-cartrow" data-tb-cartrow="${escAttr(c.productId)}::${escAttr(c.sku)}">
        <input type="checkbox" class="thw-tb-cart-chk" data-tb-cart-chk ${c.checked !== false ? 'checked' : ''} title="勾选参与结算" style="margin-right:6px;accent-color:#ff5500;cursor:pointer">
        <div class="thw-tb-cartrow-img${safeCssUrl(c.img) ? '' : ' thw-tb-card-img-ph'}"${safeCssUrl(c.img) ? ` style="background-image:url('${safeCssUrl(c.img)}');background-size:cover;background-position:center"` : ''}>${safeCssUrl(c.img) ? '' : iconHtml('fa-image')}</div>
        <div class="thw-tb-cartrow-info"><div class="thw-tb-cartrow-title">${esc(c.title)}</div><div class="thw-tb-cartrow-sku">${esc(c.sku)}</div><div class="thw-tb-cartrow-price">¥${c.price}</div></div>
        <div class="thw-tb-qty"><button class="thw-tb-qty-btn" data-tb-qty="dec" type="button">−</button><span class="thw-tb-qty-n">${c.qty}</span><button class="thw-tb-qty-btn" data-tb-qty="inc" type="button">＋</button></div>
        <button class="thw-iconbtn thw-tb-cartrow-del" data-tb-cartdel type="button">${iconHtml('fa-trash')}</button>
      </div>`).join('')
    : `<div class="thw-empty thw-tb-empty">${iconHtml('fa-cart-shopping')}<div>购物车是空的</div><div class="thw-empty-sub">去逛逛，把心仪的宝贝加进来</div></div>`;
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar">
      <span class="thw-eyebrow">${iconHtml('fa-cart-shopping')} 购物车 (${cart.length})</span>
      ${cart.length ? `<label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;cursor:pointer;margin-left:auto;margin-right:8px"><input type="checkbox" data-tb-cart-chkall ${allChecked ? 'checked' : ''} style="accent-color:#ff5500"> 全选</label><button class="thw-btn thw-btn-mini" data-tb-cartclear type="button">${iconHtml('fa-trash')} 清空</button>` : ''}
    </div>
    <div class="thw-content-pad">${body}</div>
    ${cart.length ? `<div class="thw-tb-buybar" style="flex-wrap:wrap;gap:8px">
      <select class="thw-select thw-tb-gift-sel" style="width:auto;max-width:170px;height:32px;font-size:12px" title="选择送礼对象">${giftOpts}</select>
      <div class="thw-tb-cart-total" style="margin-left:auto">已选 ${checkedQty} 件 · 合计 <span class="thw-tb-price-num-lg">¥${total}</span></div>
      <button class="thw-tb-buybar-buy" data-tb-checkout type="button" ${checkedQty === 0 ? 'disabled' : ''}>结算 (${checkedQty})</button>
    </div>` : ''}
  </div>`;
}
// 订单列表
function ordersHtml(): string {
  const orders = getOrders();
  const body = orders.length
    ? orders.map(o => `<button class="thw-tb-order" data-tb-order="${escAttr(o.id)}" type="button">
        <div class="thw-tb-order-head"><span class="thw-tb-order-status thw-tb-os-${o.status}">${ORDER_STATUS_LABEL[o.status]}</span><span class="thw-tb-order-total">¥${o.total}</span></div>
        <div class="thw-tb-order-items">${o.items.map(i => esc(i.title)).join('、').slice(0, 60)}</div>
        <div class="thw-tb-order-logi">${esc(o.logistics[0]?.text || '')}</div>
      </button>`).join('')
    : `<div class="thw-empty thw-tb-empty">${iconHtml('fa-receipt')}<div>还没有订单</div><div class="thw-empty-sub">下单后这里能看到订单与物流</div></div>`;
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-receipt')} 我的订单</span></div>
    <div class="thw-content-pad">${body}</div>
  </div>`;
}
// 订单详情 + 物流
function orderHtml(id: string): string {
  const o = getOrder(id);
  if (!o) return `<div class="thw-content thw-tb-content"><div class="thw-empty">订单不存在</div></div>`;
  const canRefund = o.status !== 'closed' && o.status !== 'refunding';
  const canReview = o.status === 'delivered' || o.status === 'done';
  if (_orderEdit) return orderEditHtml(o);
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><button class="thw-iconbtn" data-tb-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">订单详情</span><span class="thw-tb-order-status thw-tb-os-${o.status}">${ORDER_STATUS_LABEL[o.status]}</span>
      <button class="thw-btn thw-btn-mini thw-tb-orderedit" data-tb-orderedit="${escAttr(o.id)}" type="button" style="margin-left:auto">${iconHtml('fa-pen-to-square')} 编辑订单</button></div>
    <div class="thw-content-pad">
      <div class="thw-tb-sec-h">物流 <button class="thw-btn thw-btn-mini" data-tb-logi="${escAttr(o.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-truck')} 查看物流全程</button></div>
      <div class="thw-tb-logitrack">${o.logistics.map((l, i) => `<div class="thw-tb-logi-node${i === 0 ? ' on' : ''}"><span class="thw-tb-logi-dot"></span><div class="thw-tb-logi-text">${esc(l.text)}<span class="thw-tb-logi-time">${new Date(l.ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></div></div>`).join('')}</div>
      <div class="thw-tb-sec-h">商品</div>
      ${o.items.map(i => `<div class="thw-tb-orderitem"><span>${esc(i.title)}（${esc(i.sku)}）×${i.qty}</span><span style="display:inline-flex;align-items:center;gap:8px">¥${i.price}${canReview ? `<button class="thw-btn thw-btn-mini" data-tb-item-review="${escAttr(o.id)}::${escAttr(i.productId)}::${escAttr(i.sku)}" type="button">${iconHtml('fa-star')} 评价</button>` : ''}</span></div>`).join('')}
      <div class="thw-tb-orderitem thw-tb-orderitem-total"><span>实付</span><span class="thw-tb-price-num">¥${o.total}</span></div>
      <div class="thw-tb-sec-h">收货</div>
      <div class="thw-tb-detail-desc">${esc(o.addrSnapshot)}</div>
      <div class="thw-tb-order-acts">
        ${o.status === 'shipped' || o.status === 'delivered' ? `<button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-confirm="${escAttr(o.id)}" type="button">确认收货</button>` : ''}
        ${canReview ? `<button class="thw-btn thw-btn-mini" data-tb-review="${escAttr(o.id)}" type="button">${iconHtml('fa-pen')} 评价晒单</button>` : ''}
        ${canRefund ? `<button class="thw-btn thw-btn-mini thw-btn-danger" data-tb-refund="${escAttr(o.id)}" type="button">申请退款</button>` : ''}
        ${o.status === 'refunding' ? `<button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-refunddone="${escAttr(o.id)}" type="button">商家同意退款（确认退回）</button>` : ''}
      </div>
    </div>
  </div>`;
}
// 订单编辑模式——改数量/删明细、改收货地址、改状态、改/删物流轨迹、删订单。
function orderEditHtml(o: TbOrder): string {
  const statusOpts = (Object.keys(ORDER_STATUS_LABEL) as TbOrder['status'][])
    .map(k => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${ORDER_STATUS_LABEL[k]}</option>`).join('');
  const items = o.items.map(i => `<div class="thw-tb-orderitem thw-tb-oe-item" data-tb-oe-item="${escAttr(i.productId)}::${escAttr(i.sku)}">
      <span class="thw-tb-oe-itemtitle">${esc(i.title)}（${esc(i.sku)}）</span>
      <span class="thw-tb-oe-qty">
        <button class="thw-iconbtn thw-tb-oe-minus" data-tb-oe-qty="dec" type="button">−</button>
        <span class="thw-tb-oe-qtynum">${i.qty}</span>
        <button class="thw-iconbtn thw-tb-oe-plus" data-tb-oe-qty="inc" type="button">＋</button>
      </span>
      <span>¥${i.price}</span>
      <button class="thw-iconbtn thw-iconbtn-danger thw-tb-oe-del" data-tb-oe-itemdel type="button" title="删除该明细">${iconHtml('fa-trash')}</button>
    </div>`).join('');
  const logi = o.logistics.map((l, i) => `<div class="thw-tb-oe-logi" data-tb-oe-logi="${i}">
      <input type="text" class="thw-input thw-tb-oe-logitext" value="${escAttr(l.text)}">
      <button class="thw-iconbtn thw-iconbtn-danger thw-tb-oe-logidel" data-tb-oe-logidel="${i}" type="button" title="删除该轨迹">${iconHtml('fa-trash')}</button>
    </div>`).join('');
  return `<div class="thw-content thw-tb-content" data-tb-oe-root="${escAttr(o.id)}">
    <div class="thw-topbar"><button class="thw-iconbtn" data-tb-oe-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">${iconHtml('fa-pen-to-square')} 编辑订单</span>
      <button class="thw-btn thw-btn-mini thw-btn-danger" data-tb-oe-delorder="${escAttr(o.id)}" type="button" style="margin-left:auto">${iconHtml('fa-trash')} 删除订单</button></div>
    <div class="thw-content-pad">
      <div class="thw-tb-sec-h">订单状态</div>
      <select class="thw-select thw-tb-oe-status" data-tb-oe-status="${escAttr(o.id)}">${statusOpts}</select>
      <div class="thw-set-hint">手动改状态用于纠正/编排剧情进度（不触发钱包变动）。</div>
      <div class="thw-tb-sec-h">商品明细（改数量 / 删明细，实付自动重算）</div>
      ${items || '<div class="thw-tb-noreview">无明细</div>'}
      <div class="thw-tb-orderitem thw-tb-orderitem-total"><span>实付（实时）</span><span class="thw-tb-price-num">¥${o.total}</span></div>
      <div class="thw-tb-sec-h">收货地址</div>
      <textarea class="thw-textarea thw-tb-oe-addr" rows="2" data-tb-oe-addr="${escAttr(o.id)}">${esc(o.addrSnapshot)}</textarea>
      <div class="thw-tb-sec-h">物流轨迹（可改文字 / 删条目）</div>
      ${logi || '<div class="thw-tb-noreview">暂无轨迹</div>'}
      <div class="thw-tb-order-acts"><button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-oe-done="${escAttr(o.id)}" type="button">${iconHtml('fa-check')} 完成编辑</button></div>
    </div>
  </div>`;
}
// 钱包
function walletHtml(): string {
  const bal = getBalance();
  const txns = getTxns();
  const rows = txns.length
    ? txns.map(t => `<div class="thw-tb-txn"><div class="thw-tb-txn-info"><div class="thw-tb-txn-label">${esc(t.label)}</div><div class="thw-tb-txn-time">${new Date(t.ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div></div><div class="thw-tb-txn-amt ${t.amount >= 0 ? 'in' : 'out'}">${t.amount >= 0 ? '+' : ''}${t.amount}</div></div>`).join('')
    : `<div class="thw-tb-noreview">还没有流水</div>`;
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-wallet')} 世界总钱包</span></div>
    <div class="thw-content-pad">
      <div class="thw-tb-balcard">
        <div class="thw-tb-balcard-lbl">世界总钱包余额（跨应用通用）</div>
        <div class="thw-tb-balcard-num">¥${bal}</div>
        <button class="thw-btn thw-btn-mini thw-tb-recharge" data-tb-recharge type="button">${iconHtml('fa-money-bill-wave')} 充值</button>
      </div>
      <div class="thw-tb-sec-h">余额流水</div>
      <div class="thw-tb-txns">${rows}</div>
    </div>
  </div>`;
}
// 消息中心（物流/退款/客服通知，纯 app 内）
function noticesHtml(): string {
  const list = getNotices();
  const ICO: Record<string, string> = { logistics: 'fa-truck', service: 'fa-comment-dots', refund: 'fa-rotate-left', order: 'fa-receipt', system: 'fa-bell' };
  const body = list.length
    ? list.map(n => `<div class="thw-tb-notice${n.read ? '' : ' unread'}" data-tb-notice="${escAttr(n.id)}"${n.orderId ? ` data-tb-notice-order="${escAttr(n.orderId)}"` : ''}>
        <div class="thw-tb-notice-ico">${iconHtml(ICO[n.kind] || 'fa-bell')}</div>
        <div class="thw-tb-notice-mid">
          <div class="thw-tb-notice-title">${esc(n.title)}${n.read ? '' : '<span class="thw-tb-notice-dot"></span>'}</div>
          <div class="thw-tb-notice-body">${esc(n.body)}</div>
          <div class="thw-tb-notice-time">${new Date(n.ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}${n.orderId ? ' · 点击查看订单' : ''}</div>
        </div>
      </div>`).join('')
    : `<div class="thw-empty thw-tb-empty">${iconHtml('fa-bell')}<div>暂无消息</div><div class="thw-empty-sub">物流推进、退款、客服回复会汇总到这里</div></div>`;
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-bell')} 消息中心</span>
      <span style="display:flex;gap:8px">
        <button class="thw-btn thw-btn-mini thw-tb-notice-readall" data-tb-notice-readall type="button">${iconHtml('fa-check-double')} 全部已读</button>
        <button class="thw-btn thw-btn-mini thw-tb-notice-clear" data-tb-notice-clear type="button">${iconHtml('fa-trash')} 清空</button>
      </span></div>
    <div class="thw-content-pad"><div class="thw-tb-notices">${body}</div></div>
  </div>`;
}
// 直播列表
function liveHtml(): string {
  const rooms = getLiveRooms();
  const body = rooms.length
    ? `<div class="thw-tb-grid">${rooms.map(r => `<button class="thw-tb-livecard" data-tb-liveroom="${escAttr(r.id)}" type="button">
        <div class="thw-tb-livecard-cover thw-tb-card-img-ph">${iconHtml('fa-tv')}<span class="thw-tb-card-imgdesc">${esc(r.coverDesc || '直播画面')}</span>${r.running ? '<span class="thw-tb-live-badge">直播中</span>' : ''}</div>
        <div class="thw-tb-card-body"><div class="thw-tb-card-title">${esc(r.title)}</div><div class="thw-tb-card-meta"><span>${esc(r.hostName)}</span><span>${esc(r.viewers)}看过</span></div></div>
      </button>`).join('')}</div>`
    : `<div class="thw-empty thw-tb-empty">${iconHtml('fa-tv')}<div>暂无直播</div><div class="thw-empty-sub">点右上角生成正在带货的直播间</div></div>`;
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-tv')} 淘宝直播</span><button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-genlive type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-rotate')} 刷新直播</button></div>
    <div class="thw-content-pad">${body}</div>
  </div>`;
}
// 直播间详情（真实带货互动：主播话术 + 观众弹幕 + 问主播 + 抢秒杀）
function liveRoomHtml(id: string): string {
  const r = getLiveRoom(id);
  if (!r) return `<div class="thw-content thw-tb-content"><div class="thw-empty">直播间已下播</div></div>`;
  const prods = r.productIds.map(pid => getProduct(pid)).filter(Boolean) as TbProduct[];
  const msgs = (r.pitches && r.pitches.length)
    ? r.pitches
    : [
        { who: 'host' as const, name: r.hostName, text: `欢迎来到「${r.title}」！今天挂在下方小黄车的宝贝全是直播间专享价，拍下优先发！`, ts: Date.now() },
        { who: 'danmu' as const, name: '蹲点买家', text: '1号链接能不能再介绍一下材质和尺码呀？', ts: Date.now() },
      ];
  const feedHtml = msgs.map(m => {
    const tag = m.who === 'host' ? '<span class="thw-tag" style="background:rgba(255,106,0,.15);color:#d9480f">主播</span>' : m.who === 'me' ? '<span class="thw-tag">我</span>' : '<span class="thw-tag">弹幕</span>';
    return `<div style="font-size:12.5px;line-height:1.5;padding:4px 0;border-bottom:1px dashed rgba(0,0,0,.06)">${tag} <b>${esc(m.name)}</b>：${esc(m.text)}</div>`;
  }).join('');
  const prodCards = prods.map((p, idx) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.78);border:1px solid rgba(255,106,0,.16)">
    <div style="min-width:0;flex:1;cursor:pointer" data-tb-product="${escAttr(p.id)}">
      <div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${idx + 1}号链接 · ${esc(p.title)}</div>
      <div style="font-size:12px;color:#d9480f;font-weight:700">直播专享 ¥${p.price} <span style="color:#888;font-weight:400;margin-left:6px">${esc((p.desc || '').slice(0, 36))}</span></div>
    </div>
    <button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-live-flash="${escAttr(p.id)}" type="button">${iconHtml('fa-bolt')} 抢秒杀</button>
  </div>`).join('');
  return `<div class="thw-content thw-tb-content">
    <div class="thw-topbar"><button class="thw-iconbtn" data-tb-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">${iconHtml('fa-tv')} ${esc(r.title)}</span><span class="thw-tag" style="margin-left:auto">${r.running !== false ? '直播中' : '回放'} · ${esc(r.viewers)}</span></div>
    <div class="thw-content-pad">
      <div class="thw-tb-liveroom-cover thw-tb-card-img-ph">${iconHtml('fa-tv')}<span class="thw-tb-card-imgdesc">${esc(r.coverDesc || '直播画面')}</span><span class="thw-tb-live-badge">${r.running !== false ? '直播中' : '回放'} · ${esc(r.viewers)}</span></div>
      <div class="thw-tb-liveroom-host">主播：${esc(r.hostName)}</div>
      <div class="thw-tb-sec-h">${iconHtml('fa-comment-dots')} 实时带货话术 & 弹幕</div>
      <div class="thw-tb-live-feed" style="max-height:190px;overflow:auto;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.7);border:1px solid rgba(0,0,0,.08);margin-bottom:8px">${feedHtml}</div>
      <div style="display:flex;gap:8px;margin-bottom:14px">
        <input type="text" class="thw-input thw-tb-live-in" placeholder="发弹幕问主播（问尺码、砍价、要福利、看细节…）" ${_busy ? 'disabled' : ''}>
        <button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-live-ask="${escAttr(r.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-paper-plane')} 问主播</button>
      </div>
      <div class="thw-tb-sec-h">${iconHtml('fa-bolt')} 小黄车秒杀 (${prods.length})</div>
      ${prods.length ? `<div style="display:flex;flex-direction:column;gap:8px">${prodCards}</div>` : `<div class="thw-tb-noreview">本场暂无关联商品</div>`}
    </div>
  </div>`;
}
// __TB_VIEWS_3__
const SET_CATS: ScaffoldCatDef[] = [
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  'auto',
  { id: 'cats', icon: 'fa-layer-group', label: '分类与玩法' },
  'prompts',
  'api',
  'eco',
  { id: 'data', canon: 'data', label: '钱包与数据' },
];
function sliderRow(label: string, hint: string, cls: string, val: number): string {
  const v = normEco(val);
  return `<div class="thw-field"><div class="thw-flabel">${label} <span class="thw-tb-eco-val" data-eco-for="${cls}">${ecoValueText(v)}</span><small>${hint}</small></div>
    <input type="range" min="0" max="100" step="5" class="thw-range ${cls}" value="${v}"></div>`;
}
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
// 分类管理：每个分区的内置+自定义分类统一编辑引导提示词 + 绑定世界书条目。
function catManagerHtml(): string {
  const section = _catManageSection || 'clothing';
  const secTabs = TB_SECTIONS.filter(s => s.id !== 'home').map(s =>
    `<button class="thw-tb-catseg${section === s.id ? ' on' : ''}" data-tb-catseg="${s.id}" type="button">${iconHtml(s.icon)} ${esc(s.name)}</button>`).join('');
  const s0 = getTbSettings();
  const cps = s0.catPrompts || {};
  const builtin = TB_CATEGORIES[section] || [];
  const custom = s0.customCats.filter(c => c.section === section);
  const builtinRows = builtin.map(c => `
    <div class="thw-tb-catrow" data-catwrap="${escAttr(c.name)}">
      <div class="thw-tb-catname">${iconHtml(c.icon)} ${esc(c.name)}<span class="thw-tag">内置</span></div>
      <textarea class="thw-textarea thw-tb-catprompt" data-cat-name="${escAttr(c.name)}" rows="3" placeholder="该分类生成商品时的引导（默认已内置高密度引导，可改写/清空）">${esc(cps[c.name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:taobao:' + c.name, { name: `淘宝「${c.name}」分类引导`, desc: '生成本分类商品时追加的引导提示词（与主商品流提示词叠加）', vars: [] })}
      ${catWbBindHtml('taobao', c.name)}
    </div>`).join('');
  const customRows = custom.map(c => `
    <div class="thw-tb-catrow" data-catwrap="${escAttr(c.name)}">
      <div class="thw-tb-catname">${iconHtml('fa-tag')} ${esc(c.name)}<span class="thw-tag">自定义</span>
        <button class="thw-iconbtn thw-iconbtn-danger thw-tb-catdel" data-cat-del="${escAttr(c.name)}" type="button" title="删除分类">${iconHtml('fa-trash')}</button></div>
      <textarea class="thw-textarea thw-tb-catprompt" data-cat-name="${escAttr(c.name)}" rows="3" placeholder="该分类生成商品时的引导（新建分类务必写引导：世界书可能只写款式设计，提示词要补「怎么生成商品」）">${esc(cps[c.name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:taobao:' + c.name, { name: `淘宝「${c.name}」分类引导`, desc: '生成本分类商品时追加的引导提示词（与主商品流提示词叠加）', vars: [] })}
      ${catWbBindHtml('taobao', c.name)}
    </div>`).join('');
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-layer-group')} 分类管理 / 每分类提示词 / 绑世界书</span></div>
    <div class="thw-set-hint">给每个分类写生成引导，可绑定世界书条目作设定来源。改设定不改主提示词。</div>
    <div class="thw-tb-catsegs">${secTabs}</div>
    <div class="thw-tb-cataddrow">
      <input type="text" class="thw-input thw-tb-catadd-name" placeholder="在「${esc(TB_SECTIONS.find(s => s.id === section)?.name || '')}」新增分类" maxlength="10">
      <button class="thw-btn-primary thw-btn-mini" data-tb-catadd type="button">${iconHtml('fa-plus')} 添加</button>
    </div>
    ${customRows}
    ${builtinRows}
  </div>`;
}
function settingsHtml(): string {
  return scaffoldViewHtml({
    attrPrefix: 'tb', title: '淘宝设置', titleIcon: 'fa-gear',
    cats: normalizeScaffoldCats(SET_CATS), active: _setCat,
    detailHtml: settingsDetailHtml(), rootClass: 'thw-tb-settings',
  });
}
function settingsDetailHtml(): string {
  const s = getTbSettings();
  if (_setCat === 'context') {
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</span></div>
      ${switchRow('参考最近正文', '生成商品/评价时读取最近几楼酒馆正文，让内容贴合当前剧情', 'thw-tb-cfg-floors', s.useFloors)}
      <div class="thw-field"><div class="thw-flabel">读取楼层数<small>参考最近几楼正文</small></div>
        <input type="number" min="0" max="30" class="thw-input thw-tb-cfg-floorcount" value="${s.floorCount}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（条目 → 淘宝）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（特产/世界观服饰强烈建议绑定），可跨多本书混选。' : '当前环境无世界书接口。'}</div>
      <div class="thw-tb-wbpick" data-tb-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>${injectPlanPanelHtml('taobao')}</div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么、各自批量额度，省 token。</div>${apiPlanPanelHtml('taobao')}</div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('taobao');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-tb-pl-row" data-tb-pl-edit="${escAttr(t.id)}" type="button">
      <span class="thw-tb-pl-mid"><span class="thw-tb-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-tb-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-tb-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项 · 破限词已置顶，点开就地编辑。每个功能独立提示词，已通用化读绑定世界书，改设定不改 prompt。</div>${rows}</div>`;
  }
  if (_setCat === 'eco') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-fire')} 淘宝生态浓度</span></div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对商品流、买家秀、直播与客服对话全部实时生效。</div>
      ${sliderRow('消费水平', '低=平价地摊9.9包邮 · 高=轻奢限量珍品居多', 'thw-tb-eco-consume', s.ecoConsume)}
      ${sliderRow('审美调性', '低=朴素实用耐用 · 高=高颜值高定设计感拉满', 'thw-tb-eco-aesthetic', s.ecoAesthetic)}
      ${sliderRow('趣味度', '低=常规日用大众品 · 高=世界观奇物与脑洞设计密集', 'thw-tb-eco-curio', s.ecoCurio)}
      ${sliderRow('色情度', '低=整体清水含蓄 · 高=露骨卖点与成人情趣刷屏', 'thw-tb-eco-erotic', s.ecoErotic)}
      ${sliderRow('肉欲度', '低=克制朴素 · 高=身材曲线与贴身诱惑浓墨重彩', 'thw-tb-eco-carnal', s.ecoCarnal)}
      <div class="thw-field"><div class="thw-flabel">价位偏好<small>尽量贴近这个价位区间（留空=不限）</small></div>
        <input type="text" class="thw-input thw-tb-cfg-pricepref" value="${escAttr(s.pricePref)}" placeholder="如 50~200元 / 学生党平价"></div>
      <div class="thw-field"><div class="thw-flabel">屏蔽词<small>生成时回避这些词，逗号/空格分隔</small></div>
        <input type="text" class="thw-input thw-tb-eco-block" value="${escAttr((s.blockWords || []).join(' '))}" placeholder="如 假货 三无"></div>
    </div>`;
  }
  if (_setCat === 'cats') {
    return catManagerHtml();
  }
  if (_setCat === 'auto') {
    const autoOn = s.autoInterval > 0;
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bolt')} 楼层自动触发</span></div>
      ${switchRow('启用自动触发', '正文每推进设定楼数，自动刷新当前分区商品', 'thw-tb-cfg-auto-on', autoOn)}
      ${autoOn ? `<div class="thw-field"><div class="thw-flabel">每隔 N 楼（仅启用时生效）<small>正文每推进 N 楼自动刷一批新商品</small></div>
        <input type="number" min="1" max="200" class="thw-input thw-tb-cfg-auto" value="${s.autoInterval}"></div>` : ''}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bell')} 通知</span></div>
      <div class="thw-set-hint">物流推进、退款、客服等通知都汇总在淘宝左侧「消息」中心（纯 app 内通知，不外推其它 app）。</div>
    </div>`;
  }
  // data（淘宝以订单/购物车与世界书注入为准，不挂载空转会话记忆）
  const a = s.address;
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 世界书同步</span></div>
      ${switchRow('同步到世界书', '把下单的商品写进角色卡主世界书，正文可读（也可在「写入管理」或 PC 注入台精细控制）', 'thw-tb-cfg-sync', s.syncEnabled)}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-wallet')} 世界总钱包</span></div>
      <div class="thw-field"><div class="thw-flabel">世界总钱包余额（元）<small>微信、美团、淘宝、糖心、小红书共用此余额</small></div>
        <input type="number" min="0" step="0.01" class="thw-input thw-tb-cfg-balance" value="${getBalance()}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-truck')} 收货地址</span></div>
      <div class="thw-field"><div class="thw-flabel">收货人</div><input type="text" class="thw-input thw-tb-addr-name" value="${escAttr(a.name)}" placeholder="姓名"></div>
      <div class="thw-field"><div class="thw-flabel">联系方式</div><input type="text" class="thw-input thw-tb-addr-phone" value="${escAttr(a.phone)}" placeholder="手机号/联络方式"></div>
      <div class="thw-field"><div class="thw-flabel">地区</div><input type="text" class="thw-input thw-tb-addr-region" value="${escAttr(a.region)}" placeholder="如 某州某城 / 仙宫某峰"></div>
      <div class="thw-field"><div class="thw-flabel">详细地址</div><input type="text" class="thw-input thw-tb-addr-detail" value="${escAttr(a.detail)}" placeholder="门牌/洞府"></div>
      <button class="thw-btn thw-btn-mini thw-btn-primary" data-tb-addr-save type="button">${iconHtml('fa-check')} 保存地址</button>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-database')} 数据</span></div>
      <button class="thw-btn thw-btn-mini thw-btn-danger" data-tb-clearall type="button">${iconHtml('fa-trash')} 清空淘宝全部数据</button>
    </div>`;
}

// 提示词编辑浮层
function promptSheetHtml(): string {
  if (!_promptEditId) return '';
  const id = _promptEditId;
  const tpl = listPromptTemplates('taobao').find(t => t.id === id);
  if (!tpl) return '';
  return `<div class="thw-wb-sheet-mask thw-tb-sheet-mask" data-tb-prompt-mask>
    <div class="thw-wb-sheet thw-tb-sheet" data-tb-sheet-body>
      <div class="thw-wb-sheet-head"><span>${iconHtml('fa-feather')} ${esc(tpl.name)}</span>
        <button class="thw-iconbtn" data-tb-prompt-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-body">
        <div class="thw-set-hint">${esc(tpl.desc || '')}</div>
        <textarea class="thw-textarea thw-tb-prompt-text" rows="14">${esc(getPromptText(id))}</textarea>
        ${promptWbBindHtml(id)}
        ${aiPromptEditorHtml(id)}
      </div>
      <div class="thw-wb-sheet-foot">
        ${isPromptOverridden(id) ? `<button class="thw-btn thw-btn-mini thw-btn-danger" data-tb-prompt-reset type="button">${iconHtml('fa-rotate-left')} 恢复默认</button>` : ''}
        <button class="thw-btn-primary thw-btn-mini" data-tb-prompt-save type="button">${iconHtml('fa-check')} 保存</button>
      </div>
    </div>
  </div>`;
}

// 客服对话浮层
function serviceSheetHtml(): string {
  if (!_serviceShopId) return '';
  const sh = getShop(_serviceShopId);
  const log = _serviceLog.map(m => `<div class="thw-tb-cs-msg thw-tb-cs-${m.who}">${esc(m.text)}</div>`).join('');
  return `<div class="thw-wb-sheet-mask thw-tb-sheet-mask" data-tb-service-mask>
    <div class="thw-wb-sheet thw-tb-sheet thw-tb-cs-sheet" data-tb-service-body>
      <div class="thw-wb-sheet-head"><span>${iconHtml('fa-headset')} ${esc(sh?.name || '店铺')} 客服</span>
        <button class="thw-iconbtn" data-tb-service-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-tb-cs-log">${log || `<div class="thw-tb-cs-tip">亲～有什么可以帮您？(咨询商品/催发货/退货/投诉)</div>`}</div>
      <div class="thw-tb-cs-inputbar">
        <input type="text" class="thw-input thw-tb-cs-in" placeholder="输入消息…">
        <button class="thw-tb-cs-send" data-tb-cs-send type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-paper-plane')}</button>
      </div>
    </div>
  </div>`;
}

// __TB_RENDER__
function contentHtml(): string {
  switch (_view.name) {
    case 'product': return productHtml(_view.id);
    case 'shop': return shopHtml(_view.id);
    case 'cart': return cartHtml();
    case 'orders': return ordersHtml();
    case 'order': return orderHtml(_view.id);
    case 'wallet': return walletHtml();
    case 'notices': return noticesHtml();
    case 'live': return liveHtml();
    case 'liveRoom': return liveRoomHtml(_view.id);
    case 'settings': return settingsHtml();
    default: return browseHtml();
  }
}
function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('taobao', _view);
  const showTop = _view.name === 'browse';
  root.innerHTML = `<div class="thw-app thw-tb-app2">
    <div class="thw-tb-shell">
      ${sidebarHtml()}
      <div class="thw-tb-main">${showTop ? topbarHtml() : ''}${contentHtml()}</div>
    </div>
    ${promptSheetHtml()}${serviceSheetHtml()}
  </div>`;
  // 上下文世界书复选器
  if (_view.name === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-tb-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getTbSettings().worldbookEntryKeys || [], (keys) => updateTbSettings({ worldbookEntryKeys: keys }));
  }
  // 分类管理里的分类绑世界书复选器
  if (_view.name === 'settings' && _setCat === 'cats') {
    const scope = (root.querySelector('.thw-set2-detail') || root.querySelector('.thw-tb-set-detail')) as HTMLElement | null;
    if (scope) bindCatWbHost(scope);
  }
  // 提示词编辑浮层的绑世界书复选器
  if (_promptEditId) {
    const sheet = root.querySelector('[data-tb-sheet-body]') as HTMLElement | null;
    if (sheet) bindPromptWbHost(sheet);
  }
}
function go(v: View): void { _view = v; render(); }

// __TB_EVENTS__
// ==================== 生成动作 ====================
async function genFeed(opts: { section?: string; cat?: string; q?: string } = {}): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('taobao', 'feed')) { thToast('「商品流」生成已在 API 设置中关闭', 'warn'); return false; }
  const section = opts.section ?? (_view.name === 'browse' ? _view.section : 'home');
  const cat = opts.cat ?? (_view.name === 'browse' ? _view.cat : undefined);
  const q = opts.q ?? '';
  _busy = true; _feedBusy = true; render();
  try {
    const count = planCount('taobao', 'feedCount');
    const secName = TB_SECTIONS.find(s => s.id === section)?.name || '首页';
    const catName = cat || (section === 'home' ? '综合推荐' : secName);
    // 分类引导：玩家自定义/默认 catPrompt + 该分类绑定的世界书条目
    const catGuide = cat ? (getCatPrompt(cat) || `「${cat}」分类，按淘宝常规出货。`) : `首页「猜你喜欢」，分区与品类尽量多样错开。`;
    let catWb = '';
    if (cat) { try { catWb = await buildCatWbContext('taobao', cat); } catch (e) { void e; } }
    const dir = q.trim() ? `玩家在搜索「${q.trim()}」，商品要尽量贴合这个搜索词。` : '';
    const system = getPromptText('taobao.feed')
      .replace('{{worldBlock}}', worldInfoBlock() + (dir ? '\n【本屏偏好】' + dir : ''))
      .replace(/\{\{section\}\}/g, secName)
      .replace(/\{\{cat\}\}/g, catName)
      .replace('{{catGuide}}', catGuide)
      .replace('{{catWb}}', catWb || '（本分类未绑定设定资料，按通用电商常识发挥）')
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(count));
    const out = await callGen('taobao.feed', system + '\n\n请生成商品列表。');
    const arr = parseLooseJson(out);
    const validItems = Array.isArray(arr) ? arr.filter((x: any) => x && typeof x === 'object' && !Array.isArray(x) && typeof x.title === 'string' && x.title.trim()) : [];
    if (validItems.length) {
      const added = addProducts(validItems.map(mapProduct), section, cat || (section === 'home' ? '综合' : secName));
      thToast(`上架 ${added.length} 件商品`, 'success');
      return added.length > 0;
    }
    thToast('生成结果解析失败', 'error');
    return false;
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return false; console.error('[taobao] genFeed', e); thToast('生成失败，请检查 API 设置', 'error'); return false; }
  finally { _busy = false; _feedBusy = false; render(); }
}
function mapProduct(x: any): Partial<TbProduct> {
  const skus = Array.isArray(x.skus) && x.skus.length
    ? x.skus.map((sk: any) => ({ name: String(sk?.name || '默认').trim(), price: Number(sk?.price) || Number(x.price) || 99 }))
    : undefined;
  return {
    title: String(x.title || '商品').trim(), shopName: String(x.shopName || '臻选旗舰店').trim(),
    price: Number(x.price) || 99, oldPrice: x.oldPrice ? Number(x.oldPrice) : undefined,
    desc: String(x.desc || '').trim(), skus,
    sales: String(x.sales || '0'), rating: typeof x.rating === 'number' ? x.rating : 4.8,
    ratingCount: String(x.ratingCount || '0'),
    tags: Array.isArray(x.tags) ? x.tags.map((t: any) => String(t).trim()).filter(Boolean) : ['包邮', '七天无理由'],
    imgTag: x.imgTag ? String(x.imgTag) : undefined, mainImgDesc: x.mainImgDesc ? String(x.mainImgDesc).trim() : undefined,
  };
}
async function genReviews(productId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('taobao', 'reviews')) { thToast('「评价区」生成已在 API 设置中关闭', 'warn'); return; }
  const p = getProduct(productId); if (!p) return;
  _busy = true; render();
  try {
    const count = planCount('taobao', 'reviewCount');
    const productCtx = `${p.title}（${p.shopName}，¥${p.price}，卖点：${p.tags.join('/')}，${p.isAdult ? '成人情趣商品' : '普通商品'}）`;
    const system = getPromptText('taobao.reviews')
      .replace('{{product}}', productCtx)
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(count));
    const out = await callGen('taobao.reviews', system + '\n\n请生成评价。');
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      addReviews(productId, arr.map((x: any) => ({
        author: String(x.author || '匿名买家').trim(), rating: Number(x.rating) || 5,
        content: String(x.content || '').trim(), sku: x.sku ? String(x.sku) : undefined,
        showImgDesc: x.showImgDesc ? String(x.showImgDesc).trim() : undefined, reply: x.reply ? String(x.reply).trim() : undefined,
      })));
      // 同步评价数到商品
      updateProduct(productId, { ratingCount: String((getReviews(productId).length)) });
      thToast(`生成 ${arr.length} 条评价`, 'success');
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[taobao] genReviews', e); thToast('生成失败', 'error'); }
  finally { _busy = false; render(); }
}
async function genLive(): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('taobao', 'live')) { thToast('「直播带货」生成已在 API 设置中关闭', 'warn'); return; }
  _busy = true; render();
  try {
    const count = planCount('taobao', 'liveCount');
    const system = getPromptText('taobao.live')
      .replace('{{host}}', '（随机或世界角色）')
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{cast}}', castBlock())
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(count));
    const out = await callGen('taobao.live', system + '\n\n请生成直播间。');
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      const rooms: Partial<TbLiveRoom>[] = arr.map((x: any) => {
        // 把在播商品先入库（直播专享），收集 id
        const prods = Array.isArray(x.products) ? addProducts(x.products.map((pp: any) => ({
          title: String(pp.title || '直播商品'), price: Number(pp.price) || 99, desc: String(pp.desc || ''),
          shopName: String(x.hostName || '直播间') + '严选', tags: ['直播专享', '限时秒杀'],
        })), 'home', '直播好物') : [];
        return {
          title: String(x.title || '直播间'), hostName: String(x.hostName || '主播'),
          viewers: String(x.viewers || '0'), coverDesc: x.coverDesc ? String(x.coverDesc).trim() : undefined,
          productIds: prods.map(p => p.id), running: true,
          pitches: [
            { who: 'host' as const, name: String(x.hostName || '主播'), text: `欢迎各位宝宝进「${String(x.title || '直播间')}」！今天小黄车 ${prods.length} 款全是直播专享价，拍下优先发！`, ts: Date.now() },
            ...(prods[0] ? [{ who: 'danmu' as const, name: '蹲点买家', text: `1号链接「${prods[0].title.slice(0, 12)}」¥${prods[0].price} 还有现货吗？`, ts: Date.now() }] : []),
            { who: 'danmu' as const, name: '回头客', text: '主播再给介绍一下材质和尺码呗，刚拍了一单！', ts: Date.now() },
          ],
        };
      });
      addLiveRooms(rooms);
      thToast(`生成 ${rooms.length} 个直播间`, 'success');
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[taobao] genLive', e); thToast('生成失败', 'error'); }
  finally { _busy = false; render(); }
}
async function pushLogistics(orderId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('taobao', 'logistics')) { thToast('「物流播报」生成已在 API 设置中关闭', 'warn'); return; }
  const o = getOrder(orderId); if (!o) return;
  _busy = true; render();
  try {
    const orderCtx = `商品：${o.items.map(i => i.title).join('、')}；收货：${o.addrSnapshot}；当前状态：${ORDER_STATUS_LABEL[o.status]}；已有轨迹：\n${o.logistics.map(l => l.text).join('\n')}`;
    const system = getPromptText('taobao.logistics').replace('{{order}}', orderCtx).replace('{{worldBlock}}', worldInfoBlock());
    const out = await callGen('taobao.logistics', system);
    const nodes = parseLogiNodes(out);
    if (nodes.length) {
      // 逐条按时间先后入库（addLogistics 用 unshift，故正序写入即可让最新在最前）
      for (const text of nodes) addLogistics(orderId, text);
      // 一次到位：直接推到「待收货」末态（确认收货仍由玩家手动点）
      if (o.status === 'pending' || o.status === 'shipped') setOrderStatus(orderId, 'delivered');
      addNotice({ kind: 'logistics', title: '物流更新', body: nodes[nodes.length - 1], orderId });
      thToast(`物流已全程更新（${nodes.length} 条）`, 'success');
    } else thToast('生成失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[taobao] pushLogistics', e); thToast('生成失败', 'error'); }
  finally { _busy = false; render(); }
}
// 解析物流轨迹：只接受约定的 JSON 字符串数组，避免把错误提示当作已送达轨迹。
function parseLogiNodes(raw: string): string[] {
  const txt = (raw || '').trim();
  if (!txt) return [];
  const j = parseLooseJson(txt);
  if (Array.isArray(j)) {
    const arr = j.map(x => typeof x === 'string' ? x.trim() : (x && typeof x === 'object' && 'text' in x && typeof (x as { text: unknown }).text === 'string' ? (x as { text: string }).text.trim() : '')).filter(Boolean);
    if (arr.length) return arr;
  }
  return [];
}
async function sendServiceMsg(text: string): Promise<void> {
  const shopId = _serviceShopId;
  if (_busy || !shopId) return;
  if (!isFeatureOn('taobao', 'service')) { thToast('「客服对话」生成已在 API 设置中关闭', 'warn'); return; }
  _serviceLog.push({ who: 'me', text });
  _busy = true; render();
  try {
    const sh = getShop(shopId);
    const history = _serviceLog.slice(-8).map(m => `${m.who === 'me' ? '我' : '客服'}：${m.text}`).join('\n');
    const system = getPromptText('taobao.service')
      .replace('{{product}}', () => (sh ? `店铺：${sh.name}（${sh.type}，评分${sh.rating}）` : '某店铺'))
      .replace('{{history}}', () => history).replace('{{userMsg}}', () => text).replace('{{eco}}', () => ecoDirective());
    const out = (await callGen('taobao.service', system)).trim().replace(/^["']|["']$/g, '');
    if (_serviceShopId === shopId) _serviceLog.push({ who: 'cs', text: out || '亲亲～客服暂时不在哦，稍后回复您～' });
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[taobao] service', e); if (_serviceShopId === shopId) _serviceLog.push({ who: 'cs', text: '（客服连接失败，请检查 API 设置）' }); }
  finally { _busy = false; render(); }
}

async function askLiveHost(roomId: string, text: string): Promise<void> {
  if (_busy || !text.trim()) return;
  const r = getLiveRoom(roomId);
  if (!r) return;
  addLiveFeedMsg(roomId, { who: 'me', name: '我', text: text.trim() });
  _busy = true; render();
  try {
    const prods = r.productIds.map(pid => getProduct(pid)).filter(Boolean) as TbProduct[];
    const prodDesc = prods.map((p, i) => `${i + 1}号链接：${p.title}（¥${p.price}）`).join('；');
    const history = (getLiveRoom(roomId)?.pitches || []).slice(-6).map(m => `${m.name}：${m.text}`).join('\n');
    const system = getPromptText('taobao.service')
      .replace('{{product}}', `淘宝直播间「${r.title}」主播：${r.hostName}；在播商品：${prodDesc || '无'}`)
      .replace('{{history}}', history)
      .replace('{{userMsg}}', text.trim())
      .replace('{{eco}}', ecoDirective());
    const reply = (await callGen('taobao.service', system)).trim().replace(/^["']|["']$/g, '');
    addLiveFeedMsg(roomId, { who: 'host', name: r.hostName, text: reply || '宝宝看小黄车链接哈，手慢无！' });
  } catch (e) {
    if (e instanceof Error && e.name === 'StaleWorldRequestError') return;
    console.error('[taobao] askLiveHost', e);
    addLiveFeedMsg(roomId, { who: 'host', name: r.hostName, text: '刚才公屏刷太快了，再问我一遍哈～' });
  } finally {
    _busy = false; render();
  }
}

// __TB_ENTRY__
// 当前商品详情选中的规格
let _selSku: Record<string, string> = {};

function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._tbBound) return;
  (root as any)._tbBound = true;

  root.addEventListener('click', (e: Event) => {
    const t = e.target as HTMLElement;
    if (!t) return;
    // 共享面板
    if (bindWbSyncPanel(e) || bindApiPlanPanel(e) || bindInjectPlanPanel(e) || bindAppMemPanel(e)) { return; }
    // 分类提示词的 AI 重写（写回本分类 textarea 并落库）
    const catWrap = t.closest('[data-catwrap]') as HTMLElement | null;
    if (catWrap) {
      const ta = catWrap.querySelector('.thw-tb-catprompt') as HTMLTextAreaElement | null;
      if (ta && bindAiPromptEditor(e, () => ta.value, (text) => { ta.value = text; const nm = ta.getAttribute('data-cat-name') || ''; if (nm) setCatPrompt(nm, text); })) return;
    }
    // 提示词列表/编辑
    if (bindPromptClicks(t, e)) return;
    // 客服浮层
    if (t.closest('[data-tb-service-close]') || t.closest('[data-tb-service-mask]') === t) { _serviceShopId = null; _serviceLog = []; render(); return; }
    if (t.closest('[data-tb-cs-send]')) { const inp = root.querySelector('.thw-tb-cs-in') as HTMLInputElement | null; const v = inp?.value.trim() || ''; if (v) void sendServiceMsg(v); return; }

    // 导航
    const sec = t.closest('[data-tb-section]') as HTMLElement | null;
    if (sec) { go({ name: 'browse', section: sec.getAttribute('data-tb-section') || 'home' }); return; }
    const nav = t.closest('[data-tb-nav]') as HTMLElement | null;
    if (nav) { const v = nav.getAttribute('data-tb-nav') || ''; goNav(v); return; }
    const goAttr = t.closest('[data-tb-go]') as HTMLElement | null;
    if (goAttr) { goNav(goAttr.getAttribute('data-tb-go') || ''); return; }
    if (t.closest('[data-tb-back]')) { goBack(); return; }
    // 设置分类切换（统一骨架导航）
    if (scaffoldHandleNav(t, {
      attrPrefix: 'tb', root: rootEl(),
      getActive: () => _setCat, setActive: (id) => { _setCat = id; },
      renderDetail: () => settingsDetailHtml(),
      rebind: (detail) => {
        if (_setCat === 'context' && isWorldbookAvailable()) {
          const host = detail.querySelector('[data-tb-wbpick-host]') as HTMLElement | null;
          if (host) bindWbPicker(host, () => getTbSettings().worldbookEntryKeys || [], (keys) => updateTbSettings({ worldbookEntryKeys: keys }));
        }
        if (_setCat === 'cats') bindCatWbHost(detail);
      },
    })) return;

    // 商品流
    if (t.closest('[data-tb-refresh]')) { void genFeed({ q: _view.name === 'browse' ? _view.q : '' }); return; }
    if (t.closest('[data-tb-search]')) {
      const inp = root.querySelector('.thw-tb-search-in') as HTMLInputElement | null;
      const q = inp?.value.trim() || '';
      _view = { name: 'browse', section: 'home', q };
      const hasLocal = q ? searchProducts(q).length > 0 : true;
      render();
      if (q && !hasLocal) void genFeed({ q });
      return;
    }
    if (t.closest('[data-tb-search-ai]')) { const q = _view.name === 'browse' ? (_view.q || '') : ''; if (q) void genFeed({ q }); return; }
    const catChip = t.closest('[data-tb-cat]') as HTMLElement | null;
    if (catChip && _view.name === 'browse') { const c = catChip.getAttribute('data-tb-cat') || ''; _view = { name: 'browse', section: _view.section, cat: c || undefined }; render(); return; }
    const prodBtn = t.closest('[data-tb-product]') as HTMLElement | null;
    if (prodBtn) { _selSku = {}; go({ name: 'product', id: prodBtn.getAttribute('data-tb-product') || '' }); return; }
    const shopBtn = t.closest('[data-tb-shop]') as HTMLElement | null;
    if (shopBtn) { go({ name: 'shop', id: shopBtn.getAttribute('data-tb-shop') || '' }); return; }
    const svcBtn = t.closest('[data-tb-service]') as HTMLElement | null;
    if (svcBtn) { _serviceShopId = svcBtn.getAttribute('data-tb-service') || ''; _serviceLog = []; render(); return; }
    // 把这件商品加入注入暂存夹
    const injectBtn = t.closest('[data-tb-inject]') as HTMLElement | null;
    if (injectBtn) {
      const p = getProduct(injectBtn.getAttribute('data-tb-inject') || '');
      if (p) {
        addToStash('taobao', `淘宝·${p.title}`, `${p.shopName} · ¥${p.price}\n${p.title}\n${p.desc || ''}`);
        thToast(backfeedToastText(p.title), 'success');
      }
      return;
    }

    // 商品详情
    const skuBtn = t.closest('[data-tb-sku]') as HTMLElement | null;
    if (skuBtn && _view.name === 'product') {
      const skuName = skuBtn.getAttribute('data-tb-sku') || '';
      _selSku[_view.id] = skuName;
      root.querySelectorAll('[data-tb-sku]').forEach(b => b.classList.toggle('on', b === skuBtn));
      const p = getProduct(_view.id);
      const skuPrice = p?.skus.find(s => s.name === skuName)?.price ?? p?.price;
      const priceEl = root.querySelector('.thw-tb-price-num-lg') as HTMLElement | null;
      if (priceEl && typeof skuPrice === 'number') priceEl.textContent = String(skuPrice);
      return;
    }
    if (t.closest('[data-tb-genreview]') && _view.name === 'product') { void genReviews(_view.id); return; }
    if ((t.closest('[data-tb-addcart]') || t.closest('[data-tb-buynow]')) && _view.name === 'product') {
      const p = getProduct(_view.id); if (!p) return;
      const sku = _selSku[_view.id] || p.skus[0]?.name || '默认';
      if (t.closest('[data-tb-buynow]')) {
        const skuPrice = p.skus.find(s => s.name === sku)?.price ?? p.price;
        void thConfirm({
          title: '单品立即购买',
          message: `确认直接购买「${p.title}」（${sku}）×1，实付 ¥${skuPrice}？（从世界总钱包扣款）`,
          confirmText: `支付 ¥${skuPrice}`,
        }).then(ok => {
          if (!ok) return;
          doCheckout([{ productId: p.id, title: p.title, price: skuPrice, sku, qty: 1, checked: true, img: p.img, mainImgDesc: p.mainImgDesc }]);
        });
      } else {
        addToCart(p, sku, 1);
        thToast('已加入购物车', 'success');
        render();
      }
      return;
    }

    // 购物车
    const cartRow = t.closest('[data-tb-cartrow]') as HTMLElement | null;
    if (cartRow) {
      const [pid, sku] = (cartRow.getAttribute('data-tb-cartrow') || '').split('::');
      if (t.closest('[data-tb-cart-chk]')) { toggleCartChecked(pid, sku); render(); return; }
      if (t.closest('[data-tb-qty]')) { const dir = t.closest('[data-tb-qty]')!.getAttribute('data-tb-qty'); const item = getCart().find(c => c.productId === pid && c.sku === sku); if (item) { setCartQty(pid, sku, item.qty + (dir === 'inc' ? 1 : -1)); render(); } return; }
      if (t.closest('[data-tb-cartdel]')) { removeFromCart(pid, sku); render(); return; }
    }
    if (t.closest('[data-tb-cart-chkall]')) {
      const chk = t.closest('[data-tb-cart-chkall]') as HTMLInputElement;
      toggleAllCartChecked(!!chk.checked);
      render();
      return;
    }
    if (t.closest('[data-tb-cartclear]')) { void thConfirm({ title: '清空购物车', message: '确定清空购物车？', danger: true, confirmText: '清空' }).then(ok => { if (ok) { clearCart(); render(); } }); return; }
    if (t.closest('[data-tb-checkout]')) {
      const selected = getCart().filter(c => c.checked !== false);
      const giftSel = root.querySelector('.thw-tb-gift-sel') as HTMLSelectElement | null;
      doCheckout(selected, giftSel?.value || '');
      return;
    }

    // 订单
    const orderBtn = t.closest('[data-tb-order]') as HTMLElement | null;
    if (orderBtn) { _orderEdit = false; go({ name: 'order', id: orderBtn.getAttribute('data-tb-order') || '' }); return; }
    // 订单编辑
    if (t.closest('[data-tb-orderedit]')) { _orderEdit = true; render(); return; }
    if (t.closest('[data-tb-oe-back]') || t.closest('[data-tb-oe-done]')) { _orderEdit = false; render(); return; }
    const oeDelOrder = t.closest('[data-tb-oe-delorder]') as HTMLElement | null;
    if (oeDelOrder) { const oid = oeDelOrder.getAttribute('data-tb-oe-delorder') || ''; void thConfirm({ title: '删除订单', message: '删除这个订单记录？（不退款，仅清记录）', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteOrder(oid); _orderEdit = false; go({ name: 'orders' }); } }); return; }
    const oeItem = t.closest('[data-tb-oe-item]') as HTMLElement | null;
    if (oeItem && _view.name === 'order') {
      const [pid, sku] = (oeItem.getAttribute('data-tb-oe-item') || '').split('::');
      if (t.closest('[data-tb-oe-qty]')) { const dir = t.closest('[data-tb-oe-qty]')!.getAttribute('data-tb-oe-qty'); const o = getOrder(_view.id); const it = o?.items.find(i => i.productId === pid && i.sku === sku); if (it) { editOrderItemQty(_view.id, pid, sku, it.qty + (dir === 'inc' ? 1 : -1)); render(); } return; }
      if (t.closest('[data-tb-oe-itemdel]')) { editOrderItemQty(_view.id, pid, sku, 0); render(); return; }
    }
    const oeLogiDel = t.closest('[data-tb-oe-logidel]') as HTMLElement | null;
    if (oeLogiDel && _view.name === 'order') { deleteLogistics(_view.id, Number(oeLogiDel.getAttribute('data-tb-oe-logidel'))); render(); return; }
    const logiBtn = t.closest('[data-tb-logi]') as HTMLElement | null;
    if (logiBtn) { void pushLogistics(logiBtn.getAttribute('data-tb-logi') || ''); return; }
    const confirmBtn = t.closest('[data-tb-confirm]') as HTMLElement | null;
    if (confirmBtn) { setOrderStatus(confirmBtn.getAttribute('data-tb-confirm') || '', 'done'); thToast('已确认收货', 'success'); render(); return; }
    const reviewBtn = t.closest('[data-tb-review]') as HTMLElement | null;
    if (reviewBtn) { doReviewOrder(reviewBtn.getAttribute('data-tb-review') || ''); return; }
    const itemReviewBtn = t.closest('[data-tb-item-review]') as HTMLElement | null;
    if (itemReviewBtn) {
      const [oid, pid, sku] = (itemReviewBtn.getAttribute('data-tb-item-review') || '').split('::');
      if (oid && pid) doReviewOrder(oid, pid, sku);
      return;
    }
    const refundBtn = t.closest('[data-tb-refund]') as HTMLElement | null;
    if (refundBtn) { void thConfirm({ title: '申请退款', message: '确定对这个订单申请退款？', confirmText: '申请退款' }).then(ok => { if (ok) { refundOrder(refundBtn.getAttribute('data-tb-refund') || ''); render(); thToast('退款申请已提交', 'success'); } }); return; }
    const refundDone = t.closest('[data-tb-refunddone]') as HTMLElement | null;
    if (refundDone) { const rid2 = refundDone.getAttribute('data-tb-refunddone') || ''; confirmRefund(rid2); addNotice({ kind: 'refund', title: '退款成功', body: '退款已原路退回淘宝余额。', orderId: rid2 }); render(); thToast('退款已退回余额', 'success'); return; }

    // 钱包
    if (t.closest('[data-tb-recharge]')) {      void thPrompt({ title: '充值', message: '输入充值金额（元）：', value: '100' }).then(v => { const n = Number(v); if (Number.isFinite(n) && n > 0) { recharge(n); render(); thToast(`已充值 ¥${n}`, 'success'); } });
      return;
    }

    // 直播
    if (t.closest('[data-tb-genlive]')) { void genLive(); return; }
    const liveBtn = t.closest('[data-tb-liveroom]') as HTMLElement | null;
    if (liveBtn) { go({ name: 'liveRoom', id: liveBtn.getAttribute('data-tb-liveroom') || '' }); return; }
    const liveAsk = t.closest('[data-tb-live-ask]') as HTMLElement | null;
    if (liveAsk) {
      const rid2 = liveAsk.getAttribute('data-tb-live-ask') || '';
      const inp = root.querySelector('.thw-tb-live-in') as HTMLInputElement | null;
      const v = inp?.value.trim() || '';
      if (rid2 && v) { if (inp) inp.value = ''; void askLiveHost(rid2, v); }
      return;
    }
    const liveFlash = t.closest('[data-tb-live-flash]') as HTMLElement | null;
    if (liveFlash) {
      const pid = liveFlash.getAttribute('data-tb-live-flash') || '';
      const p = getProduct(pid);
      if (p) {
        addToCart(p, p.skus[0]?.name || '直播秒杀款', 1);
        thToast(`已抢到秒杀「${p.title.slice(0, 14)}」并加入购物车`, 'success');
        if (_view.name === 'liveRoom') addLiveFeedMsg(_view.id, { who: 'danmu', name: '系统播报', text: `「我」刚刚抢到了 ${p.title.slice(0, 16)}！` });
        render();
      }
      return;
    }

    // 消息中心
    if (t.closest('[data-tb-notice-readall]')) { markAllNoticesRead(); render(); return; }
    if (t.closest('[data-tb-notice-clear]')) { void thConfirm({ title: '清空消息', message: '清空全部消息通知？', danger: true, confirmText: '清空' }).then(ok => { if (ok) { clearNotices(); render(); } }); return; }
    const noticeEl = t.closest('[data-tb-notice]') as HTMLElement | null;
    if (noticeEl) { markNoticeRead(noticeEl.getAttribute('data-tb-notice') || ''); const oid = noticeEl.getAttribute('data-tb-notice-order'); if (oid) go({ name: 'order', id: oid }); else render(); return; }

    // 分类管理
    const catseg = t.closest('[data-tb-catseg]') as HTMLElement | null;
    if (catseg) { _catManageSection = catseg.getAttribute('data-tb-catseg') || 'clothing'; render(); return; }
    if (t.closest('[data-tb-catadd]')) { const inp = root.querySelector('.thw-tb-catadd-name') as HTMLInputElement | null; const v = inp?.value.trim() || ''; if (v) { addCustomCat(_catManageSection || 'clothing', v); render(); } return; }
    const catDel = t.closest('[data-tb-catdel], .thw-tb-catdel') as HTMLElement | null;
    if (catDel) { deleteCustomCat(_catManageSection || 'clothing', catDel.getAttribute('data-cat-del') || ''); render(); return; }

    // 数据
    if (t.closest('[data-tb-addr-save]')) {
      updateTbSettings({ address: {
        name: (root.querySelector('.thw-tb-addr-name') as HTMLInputElement)?.value.trim() || '',
        phone: (root.querySelector('.thw-tb-addr-phone') as HTMLInputElement)?.value.trim() || '',
        region: (root.querySelector('.thw-tb-addr-region') as HTMLInputElement)?.value.trim() || '',
        detail: (root.querySelector('.thw-tb-addr-detail') as HTMLInputElement)?.value.trim() || '',
      } });
      thToast('已保存收货地址', 'success'); return;
    }
    if (t.closest('[data-tb-clearall]')) { void thConfirm({ title: '清空淘宝数据', message: '清空全部商品/订单/购物车/钱包流水？不可恢复（设置与世界总钱包余额保留）。', danger: true, confirmText: '清空' }).then(ok => { if (ok) { clearAll(); _view = { name: 'browse', section: 'home' }; render(); thToast('已清空', 'success'); } }); return; }
  });

  root.addEventListener('change', (ev: Event) => {
    const t = ev.target as HTMLElement; if (!t) return;
    if (t.closest('[data-wbsync-app]')) { bindWbSyncPanelChange(ev); }
    if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev); }
    if (t.closest('[data-inj-app]')) { bindInjectPlanPanelChange(ev); }
    if (t.closest('[data-amem-app]')) { bindAppMemPanel(ev); }
    const cls = t.className || '';
    const num = (el: HTMLElement) => Number((el as HTMLInputElement).value) || 0;
    if (t.classList.contains('thw-tb-cfg-floors')) { updateTbSettings({ useFloors: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-tb-cfg-floorcount')) { updateTbSettings({ floorCount: Math.max(0, Math.min(30, num(t))) }); return; }    if (t.classList.contains('thw-tb-cfg-mem')) { updateTbSettings({ memoryEnabled: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-tb-cfg-sync')) { updateTbSettings({ syncEnabled: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-tb-cfg-balance')) { const b = Math.max(0, num(t)); setWorldBalance(b, '淘宝设置校准余额', 'taobao'); updateTbSettings({ balance: b }); return; }
    if (t.classList.contains('thw-tb-cfg-auto-on')) {
      const on = (t as HTMLInputElement).checked;
      const prevInterval = getTbSettings().autoInterval;
      updateTbSettings({ autoInterval: on ? (prevInterval > 0 ? prevInterval : 20) : 0 }); render(); return;
    }
    if (t.classList.contains('thw-tb-cfg-auto')) { updateTbSettings({ autoInterval: Math.max(1, Math.min(200, num(t))) }); return; }
    if (t.classList.contains('thw-tb-cfg-pricepref')) { updateTbSettings({ pricePref: (t as HTMLInputElement).value }); return; }
    if (t.classList.contains('thw-tb-eco-block')) { updateTbSettings({ blockWords: (t as HTMLInputElement).value.split(/[,，\s]+/).map(x => x.trim()).filter(Boolean) }); return; }
    // 生态滑块
    const ecoMap: Record<string, keyof ReturnType<typeof getTbSettings>> = {
      'thw-tb-eco-consume': 'ecoConsume', 'thw-tb-eco-aesthetic': 'ecoAesthetic', 'thw-tb-eco-curio': 'ecoCurio',
      'thw-tb-eco-erotic': 'ecoErotic', 'thw-tb-eco-carnal': 'ecoCarnal',
    };
    for (const k in ecoMap) if (t.classList.contains(k)) {
      updateTbSettings({ [ecoMap[k]]: normEco(num(t), 0) } as any);
      return;
    }
    // 分类提示词 textarea
    if (t.classList.contains('thw-tb-catprompt')) {
      const name = t.getAttribute('data-cat-name') || ''; const val = (t as HTMLTextAreaElement).value;
      if (name) setCatPrompt(name, val);
      return;
    }
    // 订单编辑——状态/地址/物流文字
    const oeStatus = t.closest('[data-tb-oe-status]') as HTMLSelectElement | null;
    if (oeStatus) { editOrderStatus(oeStatus.getAttribute('data-tb-oe-status') || '', oeStatus.value as TbOrder['status']); render(); return; }
    const oeAddr = t.closest('[data-tb-oe-addr]') as HTMLTextAreaElement | null;
    if (oeAddr) { editOrderAddr(oeAddr.getAttribute('data-tb-oe-addr') || '', oeAddr.value); return; }
    const oeLogi = t.closest('[data-tb-oe-logi]') as HTMLElement | null;
    if (oeLogi && _view.name === 'order' && t.classList.contains('thw-tb-oe-logitext')) { editLogistics(_view.id, Number(oeLogi.getAttribute('data-tb-oe-logi')), (t as HTMLInputElement).value); return; }
    void cls;
  });

  root.addEventListener('input', (ev: Event) => {
    const t = ev.target as HTMLElement; if (!t) return;
    // 生态滑块拖动实时显示数值
    const ecoCls = ['thw-tb-eco-consume', 'thw-tb-eco-aesthetic', 'thw-tb-eco-curio', 'thw-tb-eco-erotic', 'thw-tb-eco-carnal'].find(c => t.classList.contains(c));
    if (ecoCls) { const lbl = rootEl()?.querySelector(`[data-eco-for="${ecoCls}"]`); if (lbl) lbl.textContent = ecoValueText(normEco((t as HTMLInputElement).value)); }
  });

  // 搜索框回车
  root.addEventListener('keydown', (ev: KeyboardEvent) => {
    const t = ev.target as HTMLElement;
    if (t.classList?.contains('thw-tb-search-in') && ev.key === 'Enter') {
      const q = (t as HTMLInputElement).value.trim();
      _view = { name: 'browse', section: 'home', q };
      const hasLocal = q ? searchProducts(q).length > 0 : true;
      render();
      if (q && !hasLocal) void genFeed({ q });
    }
    if (t.classList?.contains('thw-tb-cs-in') && ev.key === 'Enter') { const v = (t as HTMLInputElement).value.trim(); if (v) void sendServiceMsg(v); }
    if (t.classList?.contains('thw-tb-live-in') && ev.key === 'Enter' && _view.name === 'liveRoom') {
      const v = (t as HTMLInputElement).value.trim();
      if (v) { (t as HTMLInputElement).value = ''; void askLiveHost(_view.id, v); }
    }
  });
}

function bindPromptClicks(t: HTMLElement, e: Event): boolean {
  const edit = t.closest('[data-tb-pl-edit]') as HTMLElement | null;
  if (edit) { _promptEditId = edit.getAttribute('data-tb-pl-edit'); render(); return true; }
  if (_promptEditId) {
    if (t.closest('[data-tb-prompt-close]') || (t.hasAttribute('data-tb-prompt-mask'))) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-tb-prompt-text')) return true; _promptEditId = null; render(); return true; }
    // AI 重写本条提示词（填回文本框）
    const ta = rootEl()?.querySelector('.thw-tb-prompt-text') as HTMLTextAreaElement | null;
    if (ta && bindAiPromptEditor(e, () => ta.value, (text) => { ta.value = text; })) return true;
    if (t.closest('[data-tb-prompt-save]')) {
      const txt = ta?.value ?? '';
      if (!txt.trim()) { thToast('提示词不能为空；需要默认内容时请点恢复默认', 'warn'); return true; } setPromptOverride(_promptEditId!, txt); _promptEditId = null; render(); thToast('已保存提示词', 'success'); return true;
    }
    if (t.closest('[data-tb-prompt-reset]')) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-tb-prompt-text')) return true; resetPrompt(_promptEditId!); render(); thToast('已恢复默认', 'success'); return true; }
  }
  return false;
}

// 导航到底部入口
function goNav(v: string): void {
  if (v === 'cart') go({ name: 'cart' });
  else if (v === 'orders') go({ name: 'orders' });
  else if (v === 'wallet') go({ name: 'wallet' });
  else if (v === 'notices') { markAllNoticesRead(); go({ name: 'notices' }); }
  else if (v === 'live') go({ name: 'live' });
  else if (v === 'settings') { _setCat = 'context'; go({ name: 'settings' }); }
}
// 返回（简单回首页/上一级）
function goBack(): void {
  if (_view.name === 'order') { go({ name: 'orders' }); return; }
  if (_view.name === 'liveRoom') { go({ name: 'live' }); return; }
  go({ name: 'browse', section: 'home' });
}
function doCheckout(items: TbCartItem[], giftContactId = ''): void {
  if (!items.length) { thToast('请先勾选要结算的商品', 'warn'); return; }
  const giftContact = giftContactId ? getContacts().find(c => c.id === giftContactId) : undefined;
  const r = checkout(items, { giftTo: giftContact?.name });
  if (!r.ok) { thToast(r.reason || '下单失败', 'error'); return; }
  if (giftContact && r.order) {
    try {
      const titles = r.order.items.map(i => i.title).join('、').slice(0, 40);
      const wx = (window as any).__th_world_wechat__;
      wx?.pushContactMessage?.({
        contactId: giftContact.id,
        name: giftContact.name,
        sender: 'me',
        text: `我在淘宝给你买了一份礼物：${titles}（实付¥${r.order.total}），发货后记得查收哦～`,
      });
    } catch (e) { void e; }
    thToast(`已下单并通知「${giftContact.name}」查收礼物`, 'success');
  } else {
    thToast('下单成功！可在订单里催物流', 'success');
  }
  // 同步到世界书
  if (getTbSettings().syncEnabled && isFeatureOn('taobao', 'syncWb') && r.order) {
    try {
      const titles = r.order.items.map(i => i.title).join('、');
      void runMemorySync({ appId: 'taobao', appName: '淘宝', memType: '购物订单', memKey: r.order.id, title: `淘宝订单·${titles.slice(0, 16)}`, content: `淘宝订单${giftContact ? `（赠予${giftContact.name}）` : ''}：${titles}（实付¥${r.order.total}）` });
    } catch (e) { void e; }
  }
  go({ name: 'order', id: r.order!.id });
}
function doReviewOrder(orderId: string, targetProductId?: string, targetSku?: string): void {
  const o = getOrder(orderId); if (!o) return;
  const item = (targetProductId ? o.items.find(i => i.productId === targetProductId && (!targetSku || i.sku === targetSku)) : o.items[0]) || o.items[0];
  if (!item) return;
  void thChoose({
    title: `评价「${item.title.slice(0, 16)}」`,
    message: '请选择星级评分：',
    options: [
      { value: '5', label: '★★★★★ 5分 超满意', desc: '强烈推荐', primary: true },
      { value: '4', label: '★★★★☆ 4分 比较满意', desc: '整体不错' },
      { value: '3', label: '★★★☆☆ 3分 一般般', desc: '中规中矩' },
      { value: '2', label: '★★☆☆☆ 2分 不太行', desc: '有明显瑕疵' },
      { value: '1', label: '★☆☆☆☆ 1分 踩雷差评', desc: '货不对板' },
    ],
  }).then(scoreStr => {
    if (!scoreStr) return;
    const rating = Math.max(1, Math.min(5, Number(scoreStr) || 5));
    void thPrompt({ title: `写评价（${rating}星）`, message: `评价商品：${item.title}（${item.sku}）`, value: '', multiline: true }).then(txt => {
      if (txt == null) return;
      addReviews(item.productId, [{ author: '我', rating, content: String(txt).trim() || (rating >= 4 ? '好评！' : '一般'), sku: item.sku }]);
      markReviewed(orderId); render(); thToast(`已发布 ${rating} 星评价`, 'success');
    });
  });
}

// ==================== 入口 ====================
// 楼层自动触发：正文每推进 N 楼，自动刷新一屏当前分区商品。
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger('taobao')) return;   // 全局急停
  const s = getTbSettings();
  if (!s.autoInterval || s.autoInterval <= 0) return;
  const cur = getTavernFloorCount();
  if (cur - (s.lastFloor || 0) >= s.autoInterval) {
    void genFeed({ q: _view.name === 'browse' ? _view.q : '' }).then(ok => { if (ok) updateTbSettings({ lastFloor: cur }); });
  }
}
function openApp(): void {
  openModal2(`${iconHtml('fa-basket-shopping')} 淘宝`, phoneShellHtml({ rid: RID, appClass: 'th-tb' }), {
    maxWidth: TB_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  maybeAutoTrigger();
}
export function openTaobao(): void { openApp(); }
export function openTaobaoSearch(keyword: string): void {
  const q = (keyword || '').trim();
  _view = { name: 'browse', section: 'home', q };
  openApp();
}

registerWorldApp({ id: 'taobao', name: '淘宝', icon: 'fa-basket-shopping', accent: 'linear-gradient(135deg,#ff6a00,#ff3c00)', order: 100, open: openApp, wbKeys: () => { try { return getTbSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } } });

registerAutoAgent({
  id: 'taobao', name: '淘宝', icon: 'fa-basket-shopping', desc: '每 N 楼自动铺一批商品',
  getInterval: () => { try { return getTbSettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { updateTbSettings({ autoInterval: n }); },
  getLastFloor: () => { try { return getTbSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { void genFeed({ q: '' }); },
});

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_taobao__ = { openTaobao, openTaobaoSearch };
} catch (e) { void e; }
// 引用保留（避免 noUnusedLocals 误报）
void getShopByName; void setReviewReply; void openSessionMemory; void pickImageFile; void bindWbPicker;

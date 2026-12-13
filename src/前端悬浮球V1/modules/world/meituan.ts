import { esc, escAttr, qs } from '../../lib/dom-utils';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getContacts, listContactsForApp } from '../../lib/world/contacts';
import { chatGenerate, readTavernFloors, parseLooseJson, queueSysInject, getTavernFloorCount } from '../../lib/world/ai-chat';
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
  patchSettingsDetail,
} from './world-app-settings';
import { scaffoldNavHtml, normalizeScaffoldCats, type ScaffoldCatDef } from './settings-scaffold';
import { isWorldbookAvailable, buildInjectFromKeys } from '../../lib/world/worldbook';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import {
  getMtSettings, updateMtSettings, MtSettings,
  MT_SECTIONS, MT_CATEGORIES, getSectionCategories, addCustomCat, deleteCustomCat, getCatPrompt, setCatPrompt,
  getShops, getShop, searchShops, addShops, MtShop, MtDish,
  getReviews, addReviews,
  getCart, cartShopId, addToCart, setCartQty, clearCart, cartTotal,
  getBalance, getTxns, recharge,
  getOrders, getOrder, placeOrder, setOrderStatus, setOrderRider, addTrack, addRiderChat,
  refundOrder, confirmRefund, markReviewed, MtOrder, MtOrderStatus,
  editOrderItemQty, editOrderAddr, editOrderStatus, editTrack, deleteTrack, deleteOrder,
  getCoupons, buyCoupon, useCoupon, grantRedPacketVoucher, MtCoupon,
  getMember, signIn, consumeLottery, addMemberPoints, spendPoints,
  getNotices, unreadNoticeCount, addNotice, markNoticeRead, markAllNoticesRead, clearNotices,
} from '../../lib/world/meituan-store';
import { mountFanfanInline } from './fanfan';
import { getShop as getFanShop } from '../../lib/world/fanfan-store';

const RID = 'th-mt-root';
const MT_MODAL_MAXW = 'min(1120px,96vw)';
function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }
function starCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0;
}
function safeRating(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(5, n)) : 0;
}

// ==================== 破限 + 提示词登记 ====================
// __MT_PROMPTS__
const MT_RULE = '美团本地生活规则：\n'
  + '1. 商业平台质感：商家卡配齐真实量级月售、配送费、起送价、送达时间、距离与满减优惠，菜单主次分明，价位接地气且贴合当前世界观货币与食材。\n'
  + '2. 真实评价梯度：好评落到味道、分量、包装与出餐速度，中差评落到漏餐、洒汤、凉透、缺斤短两或态度差，绝不全五星；客服与骑手发言不等于已退款或已扣款。\n'
  + '3. 骑手与服务者：有独立性格与处境，配送轨迹按真实环节推进且措辞不套流水账；人物性别与次元壁严格遵循全局性别生态与当前世界观包。';

registerPromptTemplate({
  id: 'meituan.jailbreak', appId: 'meituan', appName: '美团', name: '应用边界（前置规则）',
  desc: '作用于美团全部生成；守住外卖与本地生活质感、轨迹连续、全局性别与次元壁口径。',
  vars: [],
  default: MT_RULE + '\n\n店铺、菜品、路线与订单状态以所给材料为准，尺度跟随当前生态设置。结构化任务直接输出纯 JSON，对话与体验直接输出纯文本，无解释、无 Markdown 围栏。',
});

registerPromptTemplate({
  id: 'meituan.feed', appId: 'meituan', appName: '美团', name: '生成商家流',
  desc: '刷新某分区分类的外卖或团购商家卡与招牌菜单。',
  vars: [
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'section', desc: '当前分区' },
    { key: 'cat', desc: '当前分类' },
    { key: 'catGuide', desc: '本分类引导' },
    { key: 'catWb', desc: '本分类设定资料' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '本轮生成几个商家' },
  ],
  default: '为美团「{{section}}·{{cat}}」生成 {{count}} 个风格、价位与促销各异的商家卡。\n\n此刻的世界：\n{{worldBlock}}\n\n分类引导：{{catGuide}}\n\n设定资料：\n{{catWb}}\n\n生态浓度：\n{{eco}}\n\n'
    + '每家店有辨识度店名、4.3~4.9 间偶含低分翻车店的评分、量级月售、配送费、起送价、送达时间、距离、满减标签、可选公告与 20~40 字中文门脸出餐画面 coverDesc；配 4~8 道 dishes，含价位、卖点、辣度 0~3 与招牌标记。\n'
    + '到店团购分区将 dishes 写为团购套餐券并标明含项与原价差；私密配送分区将 dishes 写为上门服务或情趣配送项目，尺度跟随色情与肉欲生态，人物性别遵循全局设置。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 个：[{"name":"店名","rating":4.7,"monthSold":"3000+","deliverFee":3,"deliverMin":20,"deliverTime":"30分钟","distance":"1.2km","promo":["满30减5"],"notice":"","coverDesc":"中文门店画面描述","dishes":[{"name":"菜名","price":28,"desc":"卖点","spicy":1,"hot":true}]}]',
});

registerPromptTemplate({
  id: 'meituan.reviews', appId: 'meituan', appName: '美团', name: '商家评价（食客评价）',
  desc: '生成含中差评、晒图描述与商家回复的真实食客评价。',
  vars: [
    { key: 'shop', desc: '商家信息' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '评价条数' },
  ],
  default: '为下列商家生成 {{count}} 条真实混杂的食客评价，评分 1~5 分，混入约两三成中差评。\n\n商家：\n{{shop}}\n\n此刻的世界：\n{{worldBlock}}\n\n生态浓度：\n{{eco}}\n\n'
    + '好评写具体菜品口感、分量与包装，中差评写送错、漏餐、洒汤、发凉或态度问题，避免同质句式。部分评价附一句中文晒图描述 showImgDesc，中差评可附商家回复 reply，回应具体投诉点。\n'
    + '直接输出纯 JSON 数组，共 {{count}} 条：[{"author":"食客昵称","rating":4,"content":"评价正文","showImgDesc":"","reply":""}]',
});

// __MT_PROMPTS_2__
registerPromptTemplate({
  id: 'meituan.track', appId: 'meituan', appName: '美团', name: '配送轨迹播报',
  desc: '指派或沿用骑手并一次性生成剩余配送轨迹节点直至已送达。',
  vars: [
    { key: 'order', desc: '订单详情与当前状态' },
    { key: 'worldBlock', desc: '世界信息' },
  ],
  default: '将下列外卖订单从当前状态一路推进到「已送达」，生成 3~5 条剩余配送节点，不重复已走过节点。\n\n订单：\n{{order}}\n\n此刻的世界：\n{{worldBlock}}\n\n'
    + '若订单已有骑手则沿用，否则即兴一位骑手，性别严格遵循全局性别生态，配自然姓名与一句性格小传。\n'
    + '节点按时间先后递进且最后一条必为已送达；每条句式互不雷同，结合世界观地名与天气，可自然带出爬楼、绕路或雨中急送等具体插曲。\n'
    + '直接输出纯 JSON：{"rider":{"name":"骑手名","persona":"一句性格小传"},"track":["节点1","节点2","已送达"]}',
});

registerPromptTemplate({
  id: 'meituan.rider', appId: 'meituan', appName: '美团', name: '骑手对话',
  desc: '与正在配送的骑手实时沟通。',
  vars: [
    { key: 'order', desc: '订单信息' },
    { key: 'rider', desc: '骑手档案' },
    { key: 'history', desc: '已有对话' },
    { key: 'userMsg', desc: '玩家刚说的话' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'eco', desc: '生态浓度' },
  ],
  default: '作为正在送这一单的外卖骑手，直接回复玩家刚发的消息。\n\n订单：\n{{order}}\n\n骑手：\n{{rider}}\n\n此刻的世界：\n{{worldBlock}}\n\n对话记录：\n{{history}}\n\n玩家刚说：\n{{userMsg}}\n\n生态浓度：\n{{eco}}\n\n'
    + '口语、简短、接地气，回应具体位置、时间或交付要求；骑手性别遵循全局设置，带出赶时间、爬楼、躲雨等真实处境。直接输出 1~3 句纯文本对话，无旁白、无引号、无 JSON。',
});

registerPromptTemplate({
  id: 'meituan.store', appId: 'meituan', appName: '美团', name: '到店核销体验',
  desc: '到店核销团购券或上门服务到场的沉浸体验描写。',
  vars: [
    { key: 'coupon', desc: '核销的券或服务' },
    { key: 'worldBlock', desc: '世界信息' },
    { key: 'eco', desc: '生态浓度' },
  ],
  default: '写出玩家核销下列团购券或上门服务的实时体验，3~6 句纯文本。\n\n核销项目：\n{{coupon}}\n\n此刻的世界：\n{{worldBlock}}\n\n生态浓度：\n{{eco}}\n\n'
    + '落到迎客声、环境气味、上菜卖相或具体服务手法，严禁「服务周到、体验很好」式点评总结，不新增额外消费；服务者性别遵循全局设置，私密上门项目尺度跟随色情与肉欲生态。直接输出正文，无标题、无 JSON。',
});

registerPromptTemplate({
  id: 'meituan.service', appId: 'meituan', appName: '美团', name: '商家/客服对话',
  desc: '与商家或平台客服沟通催单、缺餐与售后。',
  vars: [
    { key: 'shop', desc: '商家与订单' },
    { key: 'history', desc: '对话记录' },
    { key: 'userMsg', desc: '玩家刚说' },
    { key: 'eco', desc: '生态浓度' },
  ],
  default: '作为这家店铺的客服，直接回应玩家本轮诉求。\n\n商家与订单：\n{{shop}}\n\n对话记录：\n{{history}}\n\n玩家刚说：\n{{userMsg}}\n\n生态浓度：\n{{eco}}\n\n'
    + '按店铺信誉决定诚恳补救、机械话术、甩锅骑手或打太极；紧贴玩家眼下催单、缺餐或退款诉求作答，绝不每轮重复同一句起手模板。直接输出 1~3 句纯文本，无旁白、无引号、无 JSON。',
});

// ==================== 生态浓度 ====================
// __MT_ECO__
// 生态浓度 → 全站统一 0–100 五档执行要求
function ecoDirective(): string {
  const s = getMtSettings();
  return buildEcoDirective([
    {
      label: '城市烟火气', value: s.ecoCity, fallback: 55,
      levels: [
        '冷清萧条，商家稀少、街区安静',
        '正常平稳，常见门店正常营业',
        '热闹密集，街区烟火气充足、夜宵初显',
        '相当热闹，门店密集、深夜食堂与夜市活跃',
        '极致繁华，全城昼夜不歇、夜市与特色食肆林立',
      ],
    },
    {
      label: '口味重口度', value: s.ecoFlavor, fallback: 50,
      levels: [
        '清淡养生，少油少辣、轻食汤膳为主',
        '家常口味，温和偏清淡',
        '咸淡适中，重口与清淡均衡并存',
        '偏重口，重油重辣、下饭猛菜居多',
        '重口主导，麻辣滚烫、猎奇与特色硬菜高频出现',
      ],
    },
    {
      label: '配送时效', value: s.ecoSpeed, fallback: 55,
      levels: [
        '配送偏慢，运力紧张、动辄一小时以上',
        '配送常规，约半小时至四十五分钟',
        '配送顺畅，运力充足、半小时内送达',
        '配送偏快，二十分钟上下、准时率高',
        '极速达普遍，专送飞快、几乎零延误',
      ],
    },
    {
      label: '商家活跃度', value: s.ecoActivity, fallback: 55,
      levels: [
        '店少冷清，几乎无促销活动',
        '正常营业，偶有常规满减',
        '较活跃，新店与满减促销常见',
        '相当活跃，新店频开、神券满减密集',
        '全面内卷，新店扎堆、大额神券与限时活动刷屏',
      ],
    },
    {
      label: '色情度', value: s.ecoErotic, fallback: 25,
      levels: [
        '整体清水，不含成人或露骨暗示，私密配送冷清含蓄',
        '偶有含蓄暧昧文案，私密配送零星上架',
        '情趣与暧昧内容稳定存在，私密配送正常活跃',
        '露骨文案与成人商品活跃，私密配送与上门体验直白大胆',
        '情色尺度拉满，全平台文案直白露骨，私密配送铺满且毫不遮掩',
      ],
    },
    {
      label: '肉欲度', value: s.ecoCarnal, fallback: 25,
      levels: [
        '克制朴素，不刻意描写身材或诱惑姿态',
        '略带肉感，偶有轻微撩拨笔触',
        '适度肉感诱惑，商家/骑手/买家秀带有明显撩拨感',
        '肉欲张力强，身材曲线、媚态与诱惑氛围浓墨重彩',
        '肉欲氛围极致浓烈，身材特写与挑逗细节层层堆叠',
      ],
    },
  ]);
}

// 世界信息块（绑定世界书 + 可选最近楼层）
function worldBlock(): string {
  const s = getMtSettings();
  const parts: string[] = [];
  if (s.useFloors && s.floorCount > 0) { try { const fl = readTavernFloors(s.floorCount); if (fl && fl.trim()) parts.push('【最近剧情】\n' + fl.trim()); } catch (e) { void e; } }
  return parts.length ? parts.join('\n\n') : '（暂无额外世界信息，按本作设定与常识发挥）';
}

// ==================== 视图状态 ====================
// __MT_STATE__
type View =
  | { name: 'browse'; section: string; cat?: string; q?: string }
  | { name: 'shop'; id: string }
  | { name: 'checkout'; shopId: string; forContactRef?: string }
  | { name: 'orders' }
  | { name: 'order'; id: string }
  | { name: 'coupons' }
  | { name: 'member' }
  | { name: 'notices' }
  | { name: 'fanfan' }
  | { name: 'wallet' }
  | { name: 'settings' };
let _view: View = { name: 'browse', section: 'nearby' };
let _busy = false;
let _promptEditId: string | null = null;     // 提示词编辑浮层
let _riderOrderId: string | null = null;      // 骑手对话浮层
let _serviceShopId: string | null = null;     // 客服浮层
let _setCat = 'context';                      // 设置分类
let _catManageSection = 'food';               // 分类管理当前分区
const _selDishCat: Record<string, string> = {}; // 商家详情：当前选中的菜单分类
let _orderEdit = false;                        // 订单编辑态

// ==================== 渲染 ====================
// __MT_RENDER__
function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('meituan', _view);
  try {
    const showTop = _view.name === 'browse';
    root.innerHTML = `<div class="thw-app thw-mt-app2">
      <div class="thw-mt-shell">
        ${sidebarHtml()}
        <div class="thw-mt-main">${showTop ? topbarHtml() : ''}${contentHtml()}</div>
      </div>
      ${promptSheetHtml()}${riderSheetHtml()}${serviceSheetHtml()}
    </div>`;
    if (_view.name === 'fanfan') {
      mountFanfanInline();
    }
    if (_view.name === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
      const host = root.querySelector('[data-mt-wbpick-host]') as HTMLElement | null;
      if (host) bindWbPicker(host, () => getMtSettings().worldbookEntryKeys || [], (keys) => updateMtSettings({ worldbookEntryKeys: keys }));
    }
    if (_view.name === 'settings' && _setCat === 'cats') {
      const scope = root.querySelector('.thw-mt-set-detail') as HTMLElement | null;
      if (scope) bindCatWbHost(scope);
    }
    if (_promptEditId) {
      const sheet = root.querySelector('[data-mt-sheet-body]') as HTMLElement | null;
      if (sheet) bindPromptWbHost(sheet);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[world-meituan] render failed', error);
    root.innerHTML = `<div class="thw-app thw-mt-app2 thw-app-error" role="alert"><h3>美团暂时无法打开</h3><p>页面数据或本地配置读取失败，未写入任何新数据。</p><small>${esc(message)}</small><button type="button" data-mt-render-retry>重试</button></div>`;
    root.querySelector('[data-mt-render-retry]')?.addEventListener('click', () => render());
    return;
  }
}
function go(v: View): void { _view = v; render(); }

function sidebarHtml(): string {
  const cartN = getCart().reduce((n, i) => n + i.qty, 0);
  const noticeN = unreadNoticeCount();
  const secActive = _view.name === 'browse' ? _view.section : '';
  const secs = MT_SECTIONS.map(s =>
    `<button class="thw-mt-side-sec${secActive === s.id ? ' on' : ''}" data-mt-section="${s.id}" type="button">${iconHtml(s.icon)} <span>${esc(s.name)}</span></button>`).join('');
  const navBtn = (v: string, ico: string, label: string, badge = 0) =>
    `<button class="thw-mt-side-nav${_view.name === v ? ' on' : ''}" data-mt-nav="${v}" type="button">${iconHtml(ico)} <span>${esc(label)}</span>${badge ? `<em class="thw-mt-badge">${badge > 99 ? '99+' : badge}</em>` : ''}</button>`;
  return `<aside class="thw-mt-side">
    <div class="thw-mt-brand">${iconHtml('fa-motorcycle')} <b>美团</b><small>送啥都快</small></div>
    <div class="thw-mt-side-secs">${secs}</div>
    <div class="thw-mt-side-divider"></div>
    <div class="thw-mt-side-navs">
      ${navBtn('fanfan', 'fa-bowl-rice', '探店点评')}
      ${navBtn('orders', 'fa-receipt', '我的订单')}
      ${navBtn('coupons', 'fa-ticket', '我的券')}
      ${navBtn('member', 'fa-crown', '会员签到')}
      ${navBtn('notices', 'fa-bell', '消息', noticeN)}
      ${navBtn('wallet', 'fa-wallet', '钱包')}
      ${navBtn('settings', 'fa-gear', '设置')}
    </div>
    <button class="thw-mt-cartbtn${cartN ? ' has' : ''}" data-mt-cart type="button">${iconHtml('fa-cart-shopping')} 购物车${cartN ? `<em>${cartN}</em>` : ''}</button>
  </aside>`;
}

function topbarHtml(): string {
  if (_view.name !== 'browse') return '';
  const v = _view;
  const cats = getSectionCategories(v.section);
  const chips = v.section === 'nearby' ? '' : [`<button class="thw-mt-cat${!v.cat ? ' on' : ''}" data-mt-cat="" type="button">全部</button>`]
    .concat(cats.map(c => `<button class="thw-mt-cat${v.cat === c.name ? ' on' : ''}" data-mt-cat="${escAttr(c.name)}" type="button">${iconHtml(c.icon)} ${esc(c.name)}</button>`)).join('');
  const secName = MT_SECTIONS.find(s => s.id === v.section)?.name || '附近';
  return `<div class="thw-mt-topbar">
    <div class="thw-mt-search">${iconHtml('fa-magnifying-glass')}<input type="search" class="thw-mt-search-in" placeholder="搜商家 / 菜品 / 团购" value="${escAttr(v.q || '')}"><button class="thw-mt-search-btn" data-mt-search type="button">搜索</button></div>
    <div class="thw-mt-topbar-row">
      <span class="thw-mt-sec-title">${iconHtml(MT_SECTIONS.find(s => s.id === v.section)?.icon || 'fa-location-dot')} ${esc(secName)}</span>
      <button class="thw-mt-refresh" data-mt-refresh type="button">${iconHtml('fa-rotate')} 刷新${v.section === 'group' ? '团购' : v.section === 'private' ? '服务' : '商家'}</button>
    </div>
    ${chips ? `<div class="thw-mt-cats">${chips}</div>` : ''}
  </div>`;
}

// __MT_RENDER_2__
function contentHtml(): string {
  switch (_view.name) {
    case 'browse': return browseHtml();
    case 'shop': return shopHtml(_view.id);
    case 'checkout': return checkoutHtml(_view.shopId, _view.forContactRef);
    case 'fanfan': return fanfanHubHtml();
    case 'orders': return ordersHtml();
    case 'order': return orderHtml(_view.id);
    case 'coupons': return couponsHtml();
    case 'member': return memberHtml();
    case 'notices': return noticesHtml();
    case 'wallet': return walletHtml();
    case 'settings': return settingsHtml();
    default: return '';
  }
}

function fanfanHubHtml(): string {
  return `<div class="thw-mt-content thw-mt-fan-inline"><div id="th-fan-root" class="th-fan thw-fan-embedded"></div></div>`;
}

function backBar(label: string): string {
  return `<div class="thw-mt-backbar"><button class="thw-mt-back" data-mt-back type="button">${iconHtml('fa-chevron-left')} 返回</button><span>${esc(label)}</span></div>`;
}

function shopCardHtml(s: MtShop): string {
  const stars = '★'.repeat(starCount(s.rating)) + '☆'.repeat(5 - starCount(s.rating));
  const promo = (s.promo || []).slice(0, 3).map(p => `<em class="thw-mt-promo">${esc(p)}</em>`).join('');
  const isGroup = s.section === 'group';
  const top = s.dishes.slice(0, 2).map(d => esc(d.name)).join('、');
  return `<button class="thw-mt-shopcard${s.adult ? ' adult' : ''}${s.open === false ? ' closed' : ''}" data-mt-shop="${escAttr(s.id)}" type="button">
    <div class="thw-mt-shopcover thw-ed-host">${editorialCoverHtml({
      title: s.name,
      desc: s.coverDesc || s.name,
      stamp: isGroup ? '到店团购' : s.adult ? '私密严选' : '口碑好店',
      seed: `${s.id}:${s.name}`,
      compact: true,
    })}${s.open === false ? '<span class="thw-mt-closedtag">休息中</span>' : ''}</div>
    <div class="thw-mt-shopbody">
      <div class="thw-mt-shopname">${esc(s.name)}${s.isMine ? '<em class="thw-mt-mine">我的店</em>' : ''}</div>
      <div class="thw-mt-shopmeta"><span class="thw-mt-stars">${stars}</span> ${s.rating.toFixed(1)} · 月售${esc(s.monthSold)} · ${esc(s.distance)}</div>
      <div class="thw-mt-shopmeta2">${isGroup ? '到店核销' : `${iconHtml('fa-clock')} ${esc(s.deliverTime)} · ¥${s.deliverFee}配送 · ¥${s.deliverMin}起送`}</div>
      ${top ? `<div class="thw-mt-shoptop">${iconHtml('fa-fire')} ${top}</div>` : ''}
      ${promo ? `<div class="thw-mt-promos">${promo}</div>` : ''}
    </div>
  </button>`;
}

function browseHtml(): string {
  const sec = _view.name === 'browse' ? _view.section : 'nearby';
  const cat = _view.name === 'browse' ? _view.cat : undefined;
  const q = _view.name === 'browse' ? _view.q : undefined;
  const shops = q ? searchShops(q) : getShops(sec, cat);
  if (_busy && !shops.length) return `<div class="thw-mt-content"><div class="thw-mt-loading">${iconHtml('fa-spinner')} 正在为你找店…</div></div>`;
  if (!shops.length) {
    return `<div class="thw-mt-content"><div class="thw-mt-empty">${iconHtml('fa-bowl-food')}<p>${q ? '没搜到相关商家' : '这一带还没逛过，点上方「刷新」让 AI 上架一批商家'}</p>
      <button class="thw-mt-bigbtn" data-mt-refresh type="button">${iconHtml('fa-rotate')} 刷新商家</button></div></div>`;
  }
  const searchBanner = q
    ? `<div style="padding:8px 14px 0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <span class="thw-set-hint" style="margin:0">本地共匹配 <b>${shops.length}</b> 家「${esc(q)}」相关商家</span>
        <button class="thw-btn thw-btn-mini" data-mt-search-ai type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-wand-magic-sparkles')} AI 扩搜全城</button>
      </div>`
    : '';
  return `<div class="thw-mt-content">${searchBanner}<div class="thw-mt-shopgrid">${shops.map(shopCardHtml).join('')}</div></div>`;
}

function shopHtml(id: string): string {
  const s = getShop(id);
  if (!s) return `<div class="thw-mt-content">${backBar('商家')}<div class="thw-mt-empty">商家不存在</div></div>`;
  const cart = getCart().filter(c => c.shopId === id);
  const cartMap: Record<string, number> = {}; cart.forEach(c => cartMap[c.dishName] = c.qty);
  // 菜单按 cat 分组（无 cat 归「招牌」）
  const groups: Record<string, MtDish[]> = {};
  s.dishes.forEach(d => { const k = d.cat || (d.hot ? '招牌推荐' : '全部菜品'); (groups[k] ||= []).push(d); });
  const catNames = Object.keys(groups);
  const curCat = _selDishCat[id] && groups[_selDishCat[id]] ? _selDishCat[id] : catNames[0] || '';
  const menuNav = catNames.map(c => `<button class="thw-mt-menucat${c === curCat ? ' on' : ''}" data-mt-dishcat="${escAttr(c)}" type="button">${esc(c)}</button>`).join('');
  const isGroup = s.section === 'group';
  const dishRows = (groups[curCat] || []).map(d => {
    const qty = cartMap[d.name] || 0;
    return `<div class="thw-mt-dish">
      <div class="thw-mt-dish-img">${iconHtml(isGroup ? 'fa-ticket' : 'fa-utensils')}</div>
      <div class="thw-mt-dish-info">
        <div class="thw-mt-dish-name">${esc(d.name)}${d.hot ? ` <em class="thw-mt-hot">${iconHtml('fa-fire')}招牌</em>` : ''}${d.spicy ? ` <em class="thw-mt-spicy">${'🌶'.repeat(Math.min(3, d.spicy))}</em>` : ''}</div>
        ${d.desc ? `<div class="thw-mt-dish-desc">${esc(d.desc)}</div>` : ''}
        <div class="thw-mt-dish-bot"><span class="thw-mt-price">¥${d.price}</span>
          ${isGroup
            ? `<button class="thw-btn-primary thw-btn-mini" data-mt-dishqty="inc" data-mt-dish="${escAttr(d.name)}" type="button">${iconHtml('fa-ticket')} 立即购券</button>`
            : `<span class="thw-mt-stepper">${qty ? `<button class="thw-mt-step" data-mt-dishqty="dec" data-mt-dish="${escAttr(d.name)}" type="button">−</button><b>${qty}</b>` : ''}<button class="thw-mt-step add" data-mt-dishqty="inc" data-mt-dish="${escAttr(d.name)}" type="button">+</button></span>`}
        </div>
      </div>
    </div>`;
  }).join('');
  const cartN = cart.reduce((n, i) => n + i.qty, 0);
  const cartSum = cart.reduce((n, i) => n + i.price * i.qty, 0);
  const reach = cartSum >= s.deliverMin;
  return `<div class="thw-mt-content thw-mt-shoppage">${backBar(s.name)}
    <div class="thw-mt-shophead">
      <div class="thw-mt-shophead-cover">${iconHtml(isGroup ? 'fa-ticket' : 'fa-store')}<span>${esc(s.coverDesc || s.name)}</span></div>
      <div class="thw-mt-shophead-info">
        <div class="thw-mt-shophead-name">${esc(s.name)}</div>
        <div class="thw-mt-shophead-meta">${'★'.repeat(starCount(s.rating))} ${safeRating(s.rating).toFixed(1)} · 月售${esc(s.monthSold)} · ${esc(s.deliverTime)} · ${esc(s.distance)}</div>
        ${s.notice ? `<div class="thw-mt-shophead-notice">${iconHtml('fa-bullhorn')} ${esc(s.notice)}</div>` : ''}
        ${(s.promo || []).length ? `<div class="thw-mt-promos">${s.promo!.map(p => `<em class="thw-mt-promo">${esc(p)}</em>`).join('')}</div>` : ''}
      </div>
      <div class="thw-mt-shophead-acts">
        <button class="thw-mt-minibtn" data-mt-genreview type="button">${iconHtml('fa-comment')} 看评价</button>
        <button class="thw-mt-minibtn" data-mt-service type="button">${iconHtml('fa-headset')} 联系商家</button>
        <button class="thw-mt-minibtn" data-mt-inject type="button" title="带回主聊（遵循注入台默认去向）">${iconHtml('fa-syringe')} 带回主聊</button>
      </div>
    </div>
    <div class="thw-mt-shopbody2">
      <nav class="thw-mt-menunav">${menuNav}</nav>
      <div class="thw-mt-menulist">${dishRows || '<div class="thw-mt-empty">该商家暂无菜单，点「刷新商家」重新生成</div>'}</div>
    </div>
    <div class="thw-mt-reviews" data-mt-reviews-box>${reviewsHtml(s.id)}</div>
    <div class="thw-mt-shopbar">
      <div class="thw-mt-shopbar-sum">${cartN ? `已选 ${cartN} 件 · <b>¥${cartSum.toFixed(0)}</b>${reach ? '' : `<small>差¥${(s.deliverMin - cartSum).toFixed(0)}起送</small>`}` : `¥${s.deliverMin}起送 · ¥${s.deliverFee}配送`}</div>
      <button class="thw-mt-checkout${cartN && reach ? '' : ' disabled'}" data-mt-tocheckout type="button" ${cartN && reach ? '' : 'disabled'}>去结算</button>
    </div>
  </div>`;
}

// __MT_RENDER_3__
function checkoutHtml(shopId: string, forContactRef?: string): string {
  const s = getShop(shopId);
  const cart = getCart().filter(c => c.shopId === shopId);
  if (!s || !cart.length) return `<div class="thw-mt-content">${backBar('结算')}<div class="thw-mt-empty">购物车是空的</div></div>`;
  const goods = cart.reduce((n, i) => n + i.price * i.qty, 0);
  const packFee = Math.max(1, Math.round(cart.reduce((n, i) => n + i.qty, 0) * 0.5));
  const voucher = pickBestVoucher(goods);
  const redPacket = Math.max(voucher ? voucher.price : 0, pickRedPacket(goods));   // 优先抵扣玩家持有神券/红包
  const total = Math.max(0, goods + packFee + s.deliverFee - redPacket);
  const addr = getMtSettings().address;
  const contacts = listContactsForApp('meituan').filter(c => !c.isUser);
  const forC = forContactRef ? contacts.find(c => c.id === forContactRef) : null;
  const feedOpts = `<option value="">送给自己（${esc(addr.name || '默认地址')}）</option>` + contacts.map(c => `<option value="${escAttr(c.id)}" ${forContactRef === c.id ? 'selected' : ''}>投喂给 ${esc(c.name)}</option>`).join('');
  return `<div class="thw-mt-content thw-mt-checkout">${backBar('确认订单')}
    <div class="thw-mt-co-card">
      <div class="thw-mt-co-shop">${iconHtml('fa-store')} ${esc(s.name)}</div>
      ${cart.map(c => `<div class="thw-mt-co-item"><span>${esc(c.dishName)} ×${c.qty}</span><b>¥${(c.price * c.qty).toFixed(0)}</b></div>`).join('')}
    </div>
    <div class="thw-mt-co-card">
      <label class="thw-mt-co-row"><span>${iconHtml('fa-gift')} 送给谁</span>
        <select class="thw-mt-co-feed">${feedOpts}</select></label>
      ${forC ? `<div class="thw-mt-co-feedhint">${iconHtml('fa-heart')} 这一单将作为「投喂」送到 ${esc(forC.name)}，仅 app 内记录。</div>` : `<div class="thw-mt-co-addr">${iconHtml('fa-location-dot')} ${addr.name ? `${esc(addr.name)} ${esc(addr.phone)}｜${esc(addr.region)}${esc(addr.detail)}` : '未设置地址（去设置→钱包与地址）'}</div>`}
    </div>
    <div class="thw-mt-co-card thw-mt-co-bill">
      <div class="thw-mt-co-row"><span>商品金额</span><b>¥${goods.toFixed(0)}</b></div>
      <div class="thw-mt-co-row"><span>打包费</span><b>¥${packFee}</b></div>
      <div class="thw-mt-co-row"><span>配送费</span><b>¥${s.deliverFee}</b></div>
      ${redPacket ? `<div class="thw-mt-co-row red"><span>${iconHtml('fa-ticket')} ${voucher && voucher.price >= pickRedPacket(goods) ? esc(voucher.title) : '神券红包'}</span><b>−¥${redPacket}</b></div>` : ''}
      <div class="thw-mt-co-row total"><span>实付</span><b>¥${total.toFixed(0)}</b></div>
    </div>
    <div class="thw-mt-co-bar">
      <span class="thw-mt-co-bal">余额 ¥${getBalance().toFixed(0)}</span>
      <button class="thw-mt-co-submit" data-mt-placeorder="${escAttr(shopId)}" data-mt-pack="${packFee}" data-mt-red="${redPacket}" data-mt-voucher="${escAttr(voucher && voucher.price >= pickRedPacket(goods) ? voucher.id : '')}" type="button">${iconHtml('fa-paper-plane')} 提交订单 ¥${total.toFixed(0)}</button>
    </div>
  </div>`;
}
function pickBestVoucher(goods: number): MtCoupon | undefined {
  if (goods < 10) return undefined;
  return getCoupons()
    .filter(c => c.status === 'unused' && c.section === 'redpacket' && c.price <= goods)
    .sort((a, b) => b.price - a.price)[0];
}
// 红包/神券：按商品额给个随机减免（吃商家活跃度——活跃越高神券越大）。
function pickRedPacket(goods: number): number {
  const act = getMtSettings().ecoActivity;
  if (goods < 15) return 0;
  const cap = act < 80 ? 5 : act < 160 ? 10 : 15;
  return Math.min(cap, Math.floor(goods / 10));
}

function orderStatusLabel(st: MtOrderStatus): string {
  return { pending: '待接单', accepted: '商家已接单', cooking: '出餐中', delivering: '配送中', arrived: '即将送达', done: '已完成', refunding: '退款中', closed: '已关闭' }[st] || st;
}

function ordersHtml(): string {
  const orders = getOrders();
  if (!orders.length) return `<div class="thw-mt-content">${backBar('我的订单')}<div class="thw-mt-empty">${iconHtml('fa-receipt')}<p>还没有订单</p></div></div>`;
  const rows = orders.map(o => `<button class="thw-mt-orderrow" data-mt-order="${escAttr(o.id)}" type="button">
    <div class="thw-mt-orderrow-l">${iconHtml('fa-store')} ${esc(o.shopName)}${o.forWhom ? ` <em class="thw-mt-feedtag">${iconHtml('fa-gift')}投喂${esc(o.forWhom)}</em>` : ''}</div>
    <div class="thw-mt-orderrow-m">${o.items.map(i => esc(i.dishName) + '×' + i.qty).join('、')}</div>
    <div class="thw-mt-orderrow-r"><span class="thw-mt-orderst thw-mt-st-${o.status}">${orderStatusLabel(o.status)}</span><b>¥${o.total.toFixed(0)}</b></div>
  </button>`).join('');
  return `<div class="thw-mt-content">${backBar('我的订单')}<div class="thw-mt-orderlist">${rows}</div></div>`;
}

function orderHtml(id: string): string {
  const o = getOrder(id);
  if (!o) return `<div class="thw-mt-content">${backBar('订单')}<div class="thw-mt-empty">订单不存在</div></div>`;
  const track = o.track.map((t, i) => `<div class="thw-mt-track-row${i === 0 ? ' cur' : ''}">
    <span class="thw-mt-track-dot"></span>
    <div class="thw-mt-track-body"><div class="thw-mt-track-text">${esc(t.text)}</div><div class="thw-mt-track-ts">${new Date(t.ts).toLocaleString('zh-CN', { hour12: false }).slice(5, 16)}</div></div>
    ${_orderEdit ? `<span class="thw-mt-track-edit"><button class="thw-mt-track-editbtn" data-mt-track-edit="${i}" type="button">${iconHtml('fa-pen')}</button><button class="thw-mt-track-delbtn" data-mt-track-del="${i}" type="button">${iconHtml('fa-trash')}</button></span>` : ''}
  </div>`).join('');
  const active = !['done', 'closed', 'refunding'].includes(o.status);
  const rider = o.rider;
  return `<div class="thw-mt-content thw-mt-orderpage">${backBar('订单详情')}
    <div class="thw-mt-order-status">${iconHtml('fa-motorcycle')} <b>${orderStatusLabel(o.status)}</b>${o.forWhom ? ` · 投喂给 ${esc(o.forWhom)}` : ''}</div>
    ${rider ? `<div class="thw-mt-order-rider">
      <div class="thw-mt-rider-ava">${iconHtml('fa-helmet-safety')}</div>
      <div class="thw-mt-rider-info"><b>骑手 ${esc(rider.name)}</b><small>${esc(rider.descDesc || '正在为你配送')}</small></div>
      <button class="thw-mt-rider-chat" data-mt-riderchat type="button">${iconHtml('fa-comment-dots')} 联系骑手</button>
    </div>` : ''}
    <div class="thw-mt-order-track">${track || '<div class="thw-mt-empty">暂无配送轨迹</div>'}</div>
    <div class="thw-mt-order-acts">
      ${active ? `<button class="thw-mt-minibtn" data-mt-pushtrack type="button">${iconHtml('fa-rotate')} 查看配送全程</button>` : ''}
      ${o.status === 'arrived' || o.status === 'delivering' ? `<button class="thw-mt-minibtn primary" data-mt-confirm type="button">${iconHtml('fa-circle-check')} 确认收货</button>` : ''}
      ${o.status === 'done' && !o.reviewed ? `<button class="thw-mt-minibtn primary" data-mt-review type="button">${iconHtml('fa-star')} 评价</button>` : ''}
      ${active ? `<button class="thw-mt-minibtn" data-mt-refund type="button">${iconHtml('fa-rotate-left')} 申请退款</button>` : ''}
      ${o.status === 'refunding' ? `<button class="thw-mt-minibtn" data-mt-confirmrefund type="button">${iconHtml('fa-check')} 确认退款到账</button>` : ''}
      <button class="thw-mt-minibtn" data-mt-orderedit type="button">${iconHtml('fa-pen')} ${_orderEdit ? '完成编辑' : '编辑订单'}</button>
    </div>
    ${_orderEdit ? orderEditHtml(o) : ''}
    <div class="thw-mt-order-card">
      <div class="thw-mt-co-shop">${iconHtml('fa-store')} ${esc(o.shopName)}</div>
      ${o.items.map(i => `<div class="thw-mt-co-item"><span>${esc(i.dishName)} ×${i.qty}</span><b>¥${(i.price * i.qty).toFixed(0)}</b></div>`).join('')}
      <div class="thw-mt-co-row"><span>配送费</span><b>¥${o.deliverFee}</b></div>
      ${o.discount ? `<div class="thw-mt-co-row red"><span>优惠</span><b>−¥${o.discount}</b></div>` : ''}
      <div class="thw-mt-co-row total"><span>实付</span><b>¥${o.total.toFixed(0)}</b></div>
      <div class="thw-mt-co-addr">${iconHtml('fa-location-dot')} ${esc(o.addrSnapshot)}</div>
    </div>
  </div>`;
}
function orderEditHtml(o: MtOrder): string {
  return `<div class="thw-mt-oe">
    <div class="thw-mt-oe-h">${iconHtml('fa-pen')} 编辑订单（手动纠正/微调）</div>
    ${o.items.map(i => `<div class="thw-mt-oe-row"><span>${esc(i.dishName)}</span>
      <span class="thw-mt-stepper"><button class="thw-mt-step" data-mt-oe-qty="dec" data-mt-oe-dish="${escAttr(i.dishName)}" type="button">−</button><b>${i.qty}</b><button class="thw-mt-step add" data-mt-oe-qty="inc" data-mt-oe-dish="${escAttr(i.dishName)}" type="button">+</button></span></div>`).join('')}
    <label class="thw-mt-oe-field"><span>收货地址</span><input class="thw-mt-oe-addr" value="${escAttr(o.addrSnapshot)}"></label>
    <label class="thw-mt-oe-field"><span>订单状态</span><select class="thw-mt-oe-status">
      ${(['pending', 'accepted', 'cooking', 'delivering', 'arrived', 'done', 'refunding', 'closed'] as MtOrderStatus[]).map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${orderStatusLabel(st)}</option>`).join('')}
    </select></label>
    <div class="thw-mt-oe-acts"><button class="thw-mt-minibtn danger" data-mt-oe-delorder type="button">${iconHtml('fa-trash')} 删除整个订单</button></div>
  </div>`;
}

// __MT_RENDER_4__
function couponsHtml(): string {
  const list = getCoupons();
  if (!list.length) return `<div class="thw-mt-content">${backBar('我的券')}<div class="thw-mt-empty">${iconHtml('fa-ticket')}<p>还没有团购券。去「到店团购」分区买券，到店核销～</p>
    <button class="thw-mt-bigbtn" data-mt-nav="browse" data-mt-gosection="group" type="button">${iconHtml('fa-ticket')} 逛到店团购</button></div></div>`;
  const card = (c: MtCoupon) => `<div class="thw-mt-coupon${c.status !== 'unused' ? ' used' : ''}">
    <div class="thw-mt-coupon-l"><b>¥${c.price}</b>${c.oldPrice ? `<small>原价¥${c.oldPrice}</small>` : ''}</div>
    <div class="thw-mt-coupon-m"><div class="thw-mt-coupon-title">${esc(c.title)}</div><div class="thw-mt-coupon-shop">${esc(c.shopName)}</div>${c.desc ? `<div class="thw-mt-coupon-desc">${esc(c.desc)}</div>` : ''}</div>
    <div class="thw-mt-coupon-r">${c.status === 'unused' ? `<button class="thw-mt-coupon-use" data-mt-usecoupon="${escAttr(c.id)}" type="button">核销</button>` : `<span class="thw-mt-coupon-tag">${c.status === 'used' ? '已使用' : '已过期'}</span>`}</div>
  </div>`;
  return `<div class="thw-mt-content">${backBar('我的券')}<div class="thw-mt-couponlist">${list.map(card).join('')}</div></div>`;
}

function memberHtml(): string {
  const m = getMember();
  const today = m.lastSignTs && new Date(m.lastSignTs).toDateString() === new Date().toDateString();
  return `<div class="thw-mt-content thw-mt-member">${backBar('会员签到')}
    <div class="thw-mt-mem-card">
      <div class="thw-mt-mem-top">${iconHtml('fa-crown')} <b>美团会员</b></div>
      <div class="thw-mt-mem-stat"><div><b>${m.signedDays}</b><small>连续签到</small></div><div><b>${m.points}</b><small>积分</small></div><div><b>${m.lotteryLeft}</b><small>抽奖机会</small></div></div>
      <button class="thw-mt-mem-sign${today ? ' done' : ''}" data-mt-sign type="button" ${today ? 'disabled' : ''}>${today ? '今日已签到' : iconHtml('fa-calendar-check') + ' 签到领积分'}</button>
    </div>
    <div class="thw-mt-mem-card">
      <div class="thw-mt-mem-lottery-h">${iconHtml('fa-gift')} 霸王餐抽奖 <small>剩 ${m.lotteryLeft} 次</small></div>
      <div class="thw-mt-mem-lottery-hint">抽中霸王餐立减券、神券红包或积分。签到/下单都能攒抽奖机会。</div>
      <button class="thw-mt-mem-draw${m.lotteryLeft > 0 ? '' : ' disabled'}" data-mt-draw type="button" ${m.lotteryLeft > 0 ? '' : 'disabled'}>${iconHtml('fa-dice')} 抽一次</button>
    </div>
    <div class="thw-mt-mem-card">
      <div class="thw-mt-mem-lottery-h">${iconHtml('fa-store')} 积分商城</div>
      <div class="thw-mt-mem-shop">
        <button class="thw-mt-mem-redeem" data-mt-redeem="5::50" type="button">¥5神券<small>50积分</small></button>
        <button class="thw-mt-mem-redeem" data-mt-redeem="10::100" type="button">¥10神券<small>100积分</small></button>
        <button class="thw-mt-mem-redeem" data-mt-redeem="20::200" type="button">¥20神券<small>200积分</small></button>
      </div>
    </div>
  </div>`;
}

function noticesHtml(): string {
  const list = getNotices();
  const ICO: Record<string, string> = { delivery: 'fa-motorcycle', service: 'fa-comment-dots', refund: 'fa-rotate-left', order: 'fa-receipt', reward: 'fa-gift', system: 'fa-bell' };
  const body = list.length ? list.map(n => `<button class="thw-mt-notice${n.read ? '' : ' unread'}" ${n.orderId ? `data-mt-notice-order="${escAttr(n.orderId)}"` : ''} data-mt-notice="${escAttr(n.id)}" type="button">
    <span class="thw-mt-notice-ico">${iconHtml(ICO[n.kind] || 'fa-bell')}</span>
    <span class="thw-mt-notice-body"><b>${esc(n.title)}</b><small>${esc(n.body)}</small></span>
    <span class="thw-mt-notice-ts">${new Date(n.ts).toLocaleString('zh-CN', { hour12: false }).slice(5, 16)}</span>
  </button>`).join('') : `<div class="thw-mt-empty">${iconHtml('fa-bell')}<p>暂无消息</p></div>`;
  return `<div class="thw-mt-content">${backBar('消息通知')}
    ${list.length ? `<div class="thw-mt-notice-acts"><button class="thw-mt-minibtn" data-mt-notice-readall type="button">${iconHtml('fa-check-double')} 全部已读</button><button class="thw-mt-minibtn" data-mt-notice-clear type="button">${iconHtml('fa-trash')} 清空</button></div>` : ''}
    <div class="thw-mt-noticelist">${body}</div></div>`;
}

function walletHtml(): string {
  const txns = getTxns();
  const rows = txns.length ? txns.map(t => `<div class="thw-mt-txn"><span class="thw-mt-txn-lab">${esc(t.label)}</span><span class="thw-mt-txn-amt ${t.amount < 0 ? 'neg' : 'pos'}">${t.amount < 0 ? '' : '+'}${t.amount.toFixed(0)}</span><span class="thw-mt-txn-ts">${new Date(t.ts).toLocaleString('zh-CN', { hour12: false }).slice(5, 16)}</span></div>`).join('') : '<div class="thw-mt-empty">暂无流水</div>';
  return `<div class="thw-mt-content">${backBar('我的钱包')}
    <div class="thw-mt-wallet-card">
      <div class="thw-mt-wallet-bal"><small>美团余额</small><b>¥${getBalance().toFixed(2)}</b></div>
      <button class="thw-mt-minibtn primary" data-mt-recharge type="button">${iconHtml('fa-plus')} 充值</button>
    </div>
    <div class="thw-mt-txns">${rows}</div></div>`;
}

// __MT_RENDER_SETTINGS__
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
  return `<div class="thw-field"><div class="thw-flabel">${label} <span class="thw-mt-eco-val" data-eco-for="${cls}">${ecoValueText(v)}</span><small>${hint}</small></div>
    <input type="range" min="0" max="100" step="5" class="thw-range ${cls}" value="${v}"></div>`;
}
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
function catManagerHtml(): string {
  const section = _catManageSection || 'food';
  const secTabs = MT_SECTIONS.filter(s => s.id !== 'nearby').map(s =>
    `<button class="thw-mt-catseg${section === s.id ? ' on' : ''}" data-mt-catseg="${s.id}" type="button">${iconHtml(s.icon)} ${esc(s.name)}</button>`).join('');
  const cps = getMtSettings().catPrompts || {};
  const builtin = MT_CATEGORIES[section] || [];
  const custom = getMtSettings().customCats.filter(c => c.section === section);
  const row = (name: string, icon: string, mine: boolean) => `
    <div class="thw-mt-catrow" data-catwrap="${escAttr(name)}">
      <div class="thw-mt-catname">${iconHtml(icon)} ${esc(name)}<span class="thw-tag">${mine ? '自定义' : '内置'}</span>
        ${mine ? `<button class="thw-iconbtn thw-iconbtn-danger thw-mt-catdel" data-mt-catdel="${escAttr(name)}" type="button" title="删除分类">${iconHtml('fa-trash')}</button>` : ''}</div>
      <textarea class="thw-textarea thw-mt-catprompt" data-cat-name="${escAttr(name)}" rows="3" placeholder="该分类生成商家时的引导（默认已内置高密度引导，可改写/清空）">${esc(cps[name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:meituan:' + name, { name: `美团「${name}」分类引导`, desc: '生成本分类商家/菜单时追加的引导提示词（与主商家流提示词叠加）', vars: [] })}
      ${catWbBindHtml('meituan', name)}
    </div>`;
  const customRows = custom.map(c => row(c.name, 'fa-tag', true)).join('');
  const builtinRows = builtin.map(c => row(c.name, c.icon, false)).join('');
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-layer-group')} 分类管理 / 每分类提示词 / 绑世界书</span></div>
    <div class="thw-set-hint">给每个分类写生成引导，可绑定世界书条目作设定来源。改设定不改主提示词。</div>
    <div class="thw-mt-catsegs">${secTabs}</div>
    <div class="thw-mt-cataddrow">
      <input type="text" class="thw-input thw-mt-catadd-name" placeholder="在「${esc(MT_SECTIONS.find(s => s.id === section)?.name || '')}」新增分类" maxlength="10">
      <button class="thw-btn-primary thw-btn-mini" data-mt-catadd type="button">${iconHtml('fa-plus')} 添加</button>
    </div>
    ${customRows}${builtinRows}
  </div>`;
}
function settingsHtml(): string {
  const navs = scaffoldNavHtml('mt', normalizeScaffoldCats(SET_CATS), _setCat);
  return `<div class="thw-content thw-mt-settings">${backBar('美团设置')}
    <div class="thw-mt-set-body">
      <nav class="thw-mt-set-nav">${navs}</nav>
      <div class="thw-mt-set-detail thw-content-pad thw-view-in">${settingsDetailHtml()}</div>
    </div>
  </div>`;
}
// __MT_SETTINGS_DETAIL__
function settingsDetailHtml(): string {
  const s = getMtSettings();
  if (_setCat === 'context') {
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</span></div>
      ${switchRow('参考最近正文', '生成商家/评价/配送时读取最近几楼酒馆正文，贴合当前剧情', 'thw-mt-cfg-floors', s.useFloors)}
      <div class="thw-field"><div class="thw-flabel">读取楼层数<small>参考最近几楼正文</small></div>
        <input type="number" min="0" max="30" class="thw-input thw-mt-cfg-floorcount" value="${s.floorCount}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（条目 → 美团）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（世界观风味/食材/丹药强烈建议绑定），可跨多本书混选。' : '当前环境无世界书接口。'}</div>
      <div class="thw-mt-wbpick" data-mt-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>${injectPlanPanelHtml('meituan')}</div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么、各自批量额度，省 token。</div>${apiPlanPanelHtml('meituan')}</div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('meituan');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-mt-pl-row" data-mt-pl-edit="${escAttr(t.id)}" type="button">
      <span class="thw-mt-pl-mid"><span class="thw-mt-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-mt-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-mt-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项 · 破限词已置顶，点开就地编辑（含 AI 重写）。每个功能独立提示词，已通用化读绑定世界书，改设定不改 prompt。</div>${rows}</div>`;
  }
  if (_setCat === 'eco') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-fire')} 美团生态浓度</span></div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对商家流、评价、配送、骑手与客服对话全部实时生效。</div>
      ${sliderRow('城市烟火气', '低=街区冷清商家稀少 · 高=昼夜繁华夜市林立', 'thw-mt-eco-city', s.ecoCity)}
      ${sliderRow('口味重口度', '低=清淡养生轻食 · 高=重油重辣新奇特色硬菜', 'thw-mt-eco-flavor', s.ecoFlavor)}
      ${sliderRow('配送时效', '低=配送慢运力紧张 · 高=极速达普遍几乎零延误', 'thw-mt-eco-speed', s.ecoSpeed)}
      ${sliderRow('商家活跃度', '低=店少冷清少促销 · 高=新店扎堆大额神券刷屏', 'thw-mt-eco-activity', s.ecoActivity)}
      ${sliderRow('色情度', '低=整体清水含蓄 · 高=全平台露骨与私密配送尺度拉满', 'thw-mt-eco-erotic', s.ecoErotic)}
      ${sliderRow('肉欲度', '低=克制朴素 · 高=身材曲线与撩拨诱惑浓墨重彩', 'thw-mt-eco-carnal', s.ecoCarnal)}
    </div>`;
  }
  if (_setCat === 'cats') return catManagerHtml();
  if (_setCat === 'auto') {
    const autoOn = s.autoInterval > 0;
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bolt')} 楼层自动触发</span></div>
      ${switchRow('启用自动触发', '正文每推进设定楼数，自动刷新当前分区商家', 'thw-mt-cfg-auto-on', autoOn)}
      ${autoOn ? `<div class="thw-field"><div class="thw-flabel">每隔 N 楼（仅启用时生效）<small>正文每推进 N 楼自动刷一批新商家</small></div>
        <input type="number" min="1" max="200" class="thw-input thw-mt-cfg-auto" value="${s.autoInterval}"></div>` : ''}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bell')} 通知</span></div>
      <div class="thw-set-hint">配送进度、退款、客服等通知都汇总在美团左侧「消息」中心（纯 app 内通知）。</div>
    </div>`;
  }
  // data（美团以订单/点评与世界书同步为准，不挂载空转会话记忆）
  const a = s.address;
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 世界书同步</span></div>
      ${switchRow('同步到世界书', '把下单/常去的商家写进角色卡主世界书，正文可读（也可在「写入管理」或 PC 注入台精细控制）', 'thw-mt-cfg-sync', s.syncEnabled)}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-wallet')} 世界总钱包</span></div>
      <div class="thw-field"><div class="thw-flabel">世界总钱包余额（元）<small>微信、美团、淘宝、糖心、小红书共用此余额</small></div>
        <input type="number" min="0" step="0.01" class="thw-input thw-mt-cfg-balance" value="${getBalance()}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-location-dot')} 收货地址</span></div>
      <div class="thw-field"><div class="thw-flabel">收货人</div><input type="text" class="thw-input thw-mt-addr-name" value="${escAttr(a.name)}" placeholder="姓名"></div>
      <div class="thw-field"><div class="thw-flabel">联系方式</div><input type="text" class="thw-input thw-mt-addr-phone" value="${escAttr(a.phone)}" placeholder="手机号/联络方式"></div>
      <div class="thw-field"><div class="thw-flabel">地区</div><input type="text" class="thw-input thw-mt-addr-region" value="${escAttr(a.region)}" placeholder="如 某州某城 / 仙宫某峰"></div>
      <div class="thw-field"><div class="thw-flabel">详细地址</div><input type="text" class="thw-input thw-mt-addr-detail" value="${escAttr(a.detail)}" placeholder="门牌/洞府"></div>
      <button class="thw-btn thw-btn-mini thw-btn-primary" data-mt-addr-save type="button">${iconHtml('fa-check')} 保存地址</button>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-database')} 数据</span></div>
      <button class="thw-btn thw-btn-mini thw-btn-danger" data-mt-clearall type="button">${iconHtml('fa-trash')} 清空美团全部数据</button>
    </div>`;
}

// 提示词编辑浮层
function promptSheetHtml(): string {
  if (!_promptEditId) return '';
  const tpl = listPromptTemplates('meituan').find(t => t.id === _promptEditId);
  if (!tpl) return '';
  const varsHtml = (tpl.vars || []).map(v => `<code>{{${esc(v.key)}}}</code> ${esc(v.desc)}`).join(' ');
  return `<div class="thw-mt-sheet-mask" data-mt-prompt-mask><div class="thw-mt-sheet" data-mt-sheet-body>
    <div class="thw-mt-sheet-head"><b>${esc(tpl.name)}</b><button class="thw-mt-sheet-close" data-mt-prompt-close type="button">${iconHtml('fa-xmark')}</button></div>
    <div class="thw-mt-sheet-body">
      <div class="thw-set-hint">${esc(tpl.desc || '')}</div>
      ${varsHtml ? `<div class="thw-mt-prompt-vars">可用占位符：${varsHtml}</div>` : ''}
      <textarea class="thw-textarea thw-mt-prompt-text" rows="14">${esc(getPromptText(_promptEditId))}</textarea>
      ${promptWbBindHtml(_promptEditId)}
      ${aiPromptEditorHtml(_promptEditId)}
      <div class="thw-mt-sheet-acts"><button class="thw-btn thw-btn-mini" data-mt-prompt-reset type="button">${iconHtml('fa-rotate-left')} 恢复默认</button><button class="thw-btn thw-btn-mini thw-btn-primary" data-mt-prompt-save type="button">${iconHtml('fa-check')} 保存</button></div>
    </div>
  </div></div>`;
}
// __MT_SHEETS__
function riderSheetHtml(): string {
  if (!_riderOrderId) return '';
  const o = getOrder(_riderOrderId); if (!o) return '';
  const chat = o.riderChat || [];
  const log = chat.length ? chat.map(m => `<div class="thw-mt-chatmsg ${m.who}"><span class="thw-mt-chatbubble">${esc(m.text)}</span></div>`).join('') : `<div class="thw-mt-chat-empty">和骑手 ${esc(o.rider?.name || '')} 打个招呼吧（催单/改地址/放门口/加小费/闲聊）</div>`;
  return `<div class="thw-mt-sheet-mask" data-mt-rider-mask><div class="thw-mt-sheet thw-mt-chatsheet">
    <div class="thw-mt-sheet-head"><b>${iconHtml('fa-helmet-safety')} 骑手 ${esc(o.rider?.name || '')}</b><button class="thw-mt-sheet-close" data-mt-rider-close type="button">${iconHtml('fa-xmark')}</button></div>
    <div class="thw-mt-chatlog">${log}</div>
    <div class="thw-mt-chatbar"><input type="text" class="thw-mt-rider-in" placeholder="和骑手说点什么…"><button class="thw-mt-chat-send" data-mt-rider-send type="button">${iconHtml('fa-paper-plane')}</button></div>
  </div></div>`;
}
function serviceSheetHtml(): string {
  if (!_serviceShopId) return '';
  const s = getShop(_serviceShopId); if (!s) return '';
  const log = _serviceLog.length ? _serviceLog.map(m => `<div class="thw-mt-chatmsg ${m.who === 'me' ? 'me' : 'rider'}"><span class="thw-mt-chatbubble">${esc(m.text)}</span></div>`).join('') : `<div class="thw-mt-chat-empty">和「${esc(s.name)}」的客服聊聊（催单/缺餐/退款/咨询）</div>`;
  return `<div class="thw-mt-sheet-mask" data-mt-service-mask><div class="thw-mt-sheet thw-mt-chatsheet">
    <div class="thw-mt-sheet-head"><b>${iconHtml('fa-headset')} ${esc(s.name)} 客服</b><button class="thw-mt-sheet-close" data-mt-service-close type="button">${iconHtml('fa-xmark')}</button></div>
    <div class="thw-mt-chatlog">${log}</div>
    <div class="thw-mt-chatbar"><input type="text" class="thw-mt-cs-in" placeholder="亲，有什么可以帮您…"><button class="thw-mt-chat-send" data-mt-cs-send type="button">${iconHtml('fa-paper-plane')}</button></div>
  </div></div>`;
}
let _serviceLog: { who: 'me' | 'cs'; text: string }[] = [];

// ==================== 生成 ====================
// __MT_GEN__
function mtJailbreak(): string { return (getPromptText('meituan.jailbreak') || '').trim(); }
async function maybeInjectWb(): Promise<void> {
  const s = getMtSettings();
  if (!s.worldbookEntryKeys.length) return;   // 勾了条目就注入
  try { const text = await buildInjectFromKeys(s.worldbookEntryKeys); if (text) queueSysInject('meituan', text); } catch (e) { void e; }
}
async function callGen(promptId: string, task: string): Promise<string> {
  await maybeInjectWb();
  return chatGenerate({ system: task, user: '请完成本次任务，并按约定格式返回结果。', jailbreak: mtJailbreak(), promptId });
}

async function genFeed(opts: { section?: string; cat?: string; q?: string } = {}): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('meituan', 'feed')) { thToast('「商家流」生成已在 API 设置中关闭', 'warn'); return false; }
  const section = opts.section ?? (_view.name === 'browse' ? _view.section : 'nearby');
  const cat = opts.cat ?? (_view.name === 'browse' ? _view.cat : undefined);
  const q = opts.q ?? '';
  _busy = true; render();
  try {
    const count = planCount('meituan', 'feedCount');
    const secName = MT_SECTIONS.find(s => s.id === section)?.name || '附近';
    const catName = cat || (section === 'nearby' ? '附近综合' : secName);
    const catGuide = cat ? (getCatPrompt(cat) || `「${cat}」分类，按美团常规出店。`) : `「附近」综合，品类与价位尽量多样错开。`;
    let catWb = '';
    if (cat) { try { catWb = await buildCatWbContext('meituan', cat); } catch (e) { void e; } }
    const dir = q.trim() ? `\n【本屏偏好】玩家在搜索「${q.trim()}」，商家要尽量贴合这个搜索词。` : '';
    const system = getPromptText('meituan.feed')
      .replace('{{worldBlock}}', worldBlock() + dir)
      .replace(/\{\{section\}\}/g, secName)
      .replace(/\{\{cat\}\}/g, catName)
      .replace('{{catGuide}}', catGuide)
      .replace('{{catWb}}', catWb || '（本分类未绑定设定资料，按通用本地生活常识发挥）')
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(count));
    const out = await callGen('meituan.feed', system + '\n\n请生成商家列表。');
    const arr = parseLooseJson(out);
    const validItems = Array.isArray(arr) ? arr.filter((x: any) => x && typeof x === 'object' && !Array.isArray(x) && typeof x.name === 'string' && x.name.trim()) : [];
    if (validItems.length) {
      const added = addShops(validItems.map(mapShop), section, cat || (section === 'nearby' ? '综合' : secName));
      thToast(`找到 ${added.length} 家${section === 'group' ? '团购' : section === 'private' ? '服务' : '商家'}`, 'success');
      return added.length > 0;
    }
    thToast('生成结果解析失败', 'error');
    return false;
  } catch (e) { console.error('[meituan] genFeed', e); thToast('生成失败，请检查 API 设置', 'error'); return false; }
  finally { _busy = false; render(); }
}
function mapShop(x: any): Partial<MtShop> {
  const dishes: MtDish[] = Array.isArray(x.dishes) ? x.dishes.map((d: any) => ({
    name: String(d?.name || '菜品').trim(), price: Number(d?.price) || 20,
    desc: d?.desc ? String(d.desc).trim() : undefined, spicy: d?.spicy ? Number(d.spicy) : undefined, hot: !!d?.hot,
  })) : [];
  return {
    name: String(x.name || '商家').trim(), rating: typeof x.rating === 'number' ? x.rating : 4.7,
    monthSold: String(x.monthSold || '0'), deliverFee: Number(x.deliverFee) || 3, deliverMin: Number(x.deliverMin) || 20,
    deliverTime: String(x.deliverTime || '30分钟'), distance: String(x.distance || '1.5km'),
    notice: x.notice ? String(x.notice).trim() : undefined,
    promo: Array.isArray(x.promo) ? x.promo.map((p: any) => String(p).trim()).filter(Boolean) : [],
    coverDesc: x.coverDesc ? String(x.coverDesc).trim() : undefined, dishes,
  };
}
async function genReviews(shopId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('meituan', 'reviews')) { thToast('「评价」生成已在 API 设置中关闭', 'warn'); return; }
  const s = getShop(shopId); if (!s) return;
  _busy = true; render();
  try {
    const count = planCount('meituan', 'reviewCount');
    const shopCtx = `${s.name}（${s.cat}，评分${s.rating}，招牌：${s.dishes.slice(0, 3).map(d => d.name).join('/')}，${s.adult ? '私密配送/上门服务商家' : '普通商家'}）`;
    const system = getPromptText('meituan.reviews')
      .replace('{{shop}}', shopCtx).replace('{{worldBlock}}', worldBlock()).replace('{{eco}}', ecoDirective()).replace(/\{\{count\}\}/g, String(count));
    const out = await callGen('meituan.reviews', system + '\n\n请生成评价。');
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      addReviews(shopId, arr.map((x: any) => ({ author: String(x.author || '匿名食客').trim(), rating: Number(x.rating) || 5, content: String(x.content || '').trim(), showImgDesc: x.showImgDesc ? String(x.showImgDesc).trim() : undefined, reply: x.reply ? String(x.reply).trim() : undefined })));
      renderReviews(shopId);
      thToast(`生成 ${arr.length} 条评价`, 'success');
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { console.error('[meituan] genReviews', e); thToast('生成失败', 'error'); }
  finally { _busy = false; render(); }
}
function reviewsHtml(shopId: string): string {
  const list = getReviews(shopId);
  if (!list.length) return '';
  return `<div class="thw-mt-reviews-h">${iconHtml('fa-comment')} 食客评价（${list.length}）</div>` + list.map(r => `<div class="thw-mt-review${r.isBad ? ' bad' : ''}">
    <div class="thw-mt-review-top"><b>${esc(r.author)}</b><span class="thw-mt-stars">${'★'.repeat(starCount(r.rating))}</span></div>
    <div class="thw-mt-review-body">${esc(r.content)}</div>
    ${r.showImgDesc ? `<div class="thw-mt-review-img">${iconHtml('fa-image')} ${esc(r.showImgDesc)}</div>` : ''}
    ${r.reply ? `<div class="thw-mt-review-reply">${iconHtml('fa-reply')} 商家：${esc(r.reply)}</div>` : ''}
  </div>`).join('');
}
function renderReviews(shopId: string): void {
  const box = rootEl()?.querySelector('[data-mt-reviews-box]') as HTMLElement | null; if (!box) return;
  box.innerHTML = reviewsHtml(shopId);
}

// __MT_GEN_2__
function orderCtx(o: MtOrder): string {
  return `${o.shopName}｜${o.items.map(i => i.dishName + '×' + i.qty).join('、')}｜收货：${o.addrSnapshot}${o.forWhom ? '（投喂给' + o.forWhom + '）' : ''}｜当前状态：${orderStatusLabel(o.status)}｜已有轨迹：${o.track.slice(0, 3).map(t => t.text).join(' / ')}${o.rider ? '｜骑手：' + o.rider.name : ''}`;
}
// 推进配送轨迹：一次 API 拿到「骑手 + 从当前状态到已送达的全部剩余节点」，逐条入库并把状态机推到末态（省 API）。
async function pushTrack(orderId: string): Promise<void> {
  if (_busy) return;
  const o = getOrder(orderId); if (!o) return;
  if (!isFeatureOn('meituan', 'track')) { thToast('「配送播报」已在 API 设置中关闭', 'warn'); return; }
  _busy = true; render();
  try {
    const system = getPromptText('meituan.track').replace('{{order}}', orderCtx(getOrder(orderId)!)).replace('{{worldBlock}}', worldBlock());
    const out = await callGen('meituan.track', system + '\n\n请一次性输出骑手与剩余全部配送轨迹（JSON 对象）。');
    const { rider, nodes } = parseTrack(out);
    if (!nodes.length) { thToast('生成结果解析失败，订单状态未更改', 'error'); return; }
    // 没骑手则用 AI 即兴的骑手（性别已随全局生态）；AI 没给则跳过，不再用写死的女骑手名单
    if (!o.rider && rider) setOrderRider(orderId, rider);
    // 逐条按时间先后入库（addTrack 用 unshift，故正序写入即可让最新在最前）
    for (const text of nodes) addTrack(orderId, text);
    // 一次到位：直接推到「即将送达」末态（确认收货仍由玩家手动点）
    setOrderStatus(orderId, 'arrived');
    addNotice({ kind: 'delivery', title: `${o.shopName} 配送进度`, body: nodes[nodes.length - 1], orderId });
    thToast(`配送已全程更新（${nodes.length} 条）`, 'success');
  } catch (e) { console.error('[meituan] pushTrack', e); thToast('生成失败', 'error'); }
  finally { _busy = false; render(); }
}
// 解析配送返回：{rider:{name,persona}, track:[...]}；兼容旧的纯字符串数组。
function parseTrack(raw: string): { rider: { name: string; descDesc?: string } | null; nodes: string[] } {
  const txt = (raw || '').trim();
  if (!txt) return { rider: null, nodes: [] };
  const j = parseLooseJson(txt);
  let rider: { name: string; descDesc?: string } | null = null;
  let nodes: string[] = [];
  if (j && typeof j === 'object' && !Array.isArray(j)) {
    const obj = j as { rider?: { name?: unknown; persona?: unknown }; track?: unknown };
    if (obj.rider && obj.rider.name) rider = { name: String(obj.rider.name).trim(), descDesc: obj.rider.persona ? String(obj.rider.persona).trim() : '正在为你配送' };
    if (Array.isArray(obj.track)) nodes = (obj.track as unknown[]).map(x => typeof x === 'string' ? x.trim() : '').filter(Boolean);
  } else if (Array.isArray(j)) {
    nodes = (j as unknown[]).map(x => typeof x === 'string' ? x.trim() : (x && typeof x === 'object' && 'text' in x && typeof (x as { text: unknown }).text === 'string' ? (x as { text: string }).text.trim() : '')).filter(Boolean);
  }
  return { rider, nodes };
}
async function sendRiderMsg(text: string): Promise<void> {
  const orderId = _riderOrderId;
  if (!orderId || _busy) return;
  if (!isFeatureOn('meituan', 'rider')) { thToast('「骑手对话」已在 API 设置中关闭', 'warn'); return; }
  const o = getOrder(orderId); if (!o) return;
  _busy = true;
  addRiderChat(orderId, 'me', text); render();
  try {
    const hist = (o.riderChat || []).slice(-8).map(m => `${m.who === 'me' ? '我' : '骑手'}：${m.text}`).join('\n');
    const riderCtx = o.rider ? `${o.rider.name}${o.rider.descDesc ? '（' + o.rider.descDesc + '）' : ''}` : '一位正在配送本单的骑手（性别遵循全局性别生态设置）';
    const system = getPromptText('meituan.rider')
      .replace('{{order}}', () => orderCtx(o)).replace('{{rider}}', () => riderCtx).replace('{{history}}', () => hist).replace('{{userMsg}}', () => text).replace('{{worldBlock}}', () => worldBlock()).replace('{{eco}}', () => ecoDirective());
    const out = await callGen('meituan.rider', system + '\n\n请以骑手身份回应。');
    const reply = (out || '').trim();
    if (reply) addRiderChat(orderId, 'rider', reply);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[meituan] rider', e); thToast('骑手没回应', 'error'); }
  finally { _busy = false; render(); }
}
async function sendServiceMsg(text: string): Promise<void> {
  const shopId = _serviceShopId;
  if (!shopId || _busy) return;
  if (!isFeatureOn('meituan', 'service')) { thToast('「客服对话」已在 API 设置中关闭', 'warn'); return; }
  const s = getShop(shopId); if (!s) return;
  _busy = true;
  _serviceLog.push({ who: 'me', text }); render();
  try {
    const hist = _serviceLog.slice(-8).map(m => `${m.who === 'me' ? '我' : '客服'}：${m.text}`).join('\n');
    const system = getPromptText('meituan.service').replace('{{shop}}', () => `${s.name}（${s.cat}，评分${s.rating}）`).replace('{{history}}', () => hist).replace('{{userMsg}}', () => text).replace('{{eco}}', () => ecoDirective());
    const out = await callGen('meituan.service', system + '\n\n请以客服身份回应。');
    const reply = (out || '').trim();
    if (reply && _serviceShopId === shopId) _serviceLog.push({ who: 'cs', text: reply });
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[meituan] service', e); thToast('客服没回应', 'error'); }
  finally { _busy = false; render(); }
}
// 团购券到店核销体验
async function genStoreExp(coupon: MtCoupon): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('meituan', 'store')) { thToast('「到店核销体验」已在 API 设置中关闭', 'warn'); return; }
  _busy = true; thToast('正在前往核销…', 'info');
  try {
    const system = getPromptText('meituan.store').replace('{{coupon}}', `${coupon.title}（${coupon.shopName}）${coupon.desc ? '：' + coupon.desc : ''}`).replace('{{worldBlock}}', worldBlock()).replace('{{eco}}', ecoDirective());
    const out = await callGen('meituan.store', system + '\n\n请生成到店核销体验。');
    const text = (out || '').trim();
    if (!text) throw Error('到店体验生成结果为空');
    useCoupon(coupon.id);
    addNotice({ kind: 'order', title: `已核销：${coupon.title}`, body: text || '到店核销成功，祝体验愉快～' });
    thToast('核销成功，体验已记入消息', 'success');
  } catch (e) { console.error('[meituan] storeExp', e); thToast('体验生成失败，优惠券仍保留，可重试', 'warn'); }
  finally { _busy = false; render(); }
}

// ==================== 事件 ====================
// __MT_EVENTS__
function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._mtBound) return;
  (root as any)._mtBound = true;

  root.addEventListener('click', (e: Event) => {
    const t = e.target as HTMLElement;
    if (!t) return;
    // 内嵌「探店点评（饭饭）」位于 #th-mt-root 内部，由 #th-fan-root 独立承接，防止冒泡双触发
    if (t.closest('#th-fan-root')) return;
    // 共享面板
    if (bindWbSyncPanel(e) || bindApiPlanPanel(e) || bindInjectPlanPanel(e) || bindAppMemPanel(e)) return;
    // 分类提示词 AI 重写
    const catWrap = t.closest('[data-catwrap]') as HTMLElement | null;
    if (catWrap) {
      const ta = catWrap.querySelector('.thw-mt-catprompt') as HTMLTextAreaElement | null;
      if (ta && bindAiPromptEditor(e, () => ta.value, (text) => { ta.value = text; const nm = ta.getAttribute('data-cat-name') || ''; if (nm) setCatPrompt(nm, text); })) return;
    }
    if (bindPromptClicks(t, e)) return;
    // 浮层
    if (t.closest('[data-mt-rider-close]') || t.closest('[data-mt-rider-mask]') === t) { _riderOrderId = null; render(); return; }
    if (t.closest('[data-mt-service-close]') || t.closest('[data-mt-service-mask]') === t) { _serviceShopId = null; _serviceLog = []; render(); return; }
    if (t.closest('[data-mt-rider-send]')) { const i = root.querySelector('.thw-mt-rider-in') as HTMLInputElement | null; const v = i?.value.trim() || ''; if (v) void sendRiderMsg(v); return; }
    if (t.closest('[data-mt-cs-send]')) { const i = root.querySelector('.thw-mt-cs-in') as HTMLInputElement | null; const v = i?.value.trim() || ''; if (v) void sendServiceMsg(v); return; }

    // 左栏导航
    const sec = t.closest('[data-mt-section]') as HTMLElement | null;
    if (sec) { go({ name: 'browse', section: sec.getAttribute('data-mt-section') || 'nearby' }); return; }
    const nav = t.closest('[data-mt-nav]') as HTMLElement | null;
    if (nav) {
      const v = nav.getAttribute('data-mt-nav') || '';
      const goSec = nav.getAttribute('data-mt-gosection');
      if (v === 'browse' && goSec) { go({ name: 'browse', section: goSec }); return; }
      goNav(v); return;
    }
    if (t.closest('[data-mt-cart]')) { const sid = cartShopId(); if (sid) go({ name: 'shop', id: sid }); else thToast('购物车是空的', 'info'); return; }
    if (t.closest('[data-mt-back]')) { goBack(); return; }

    // 浏览
    if (t.closest('[data-mt-refresh]')) { void genFeed(); return; }
    if (t.closest('[data-mt-search]')) {
      const i = root.querySelector('.thw-mt-search-in') as HTMLInputElement | null;
      const q = i?.value.trim() || '';
      _view = { name: 'browse', section: _view.name === 'browse' ? _view.section : 'nearby', q };
      const hasLocal = q ? searchShops(q).length > 0 : true;
      render();
      if (q && !hasLocal) void genFeed({ q });
      return;
    }
    if (t.closest('[data-mt-search-ai]')) { const q = _view.name === 'browse' ? (_view.q || '') : ''; if (q) void genFeed({ q }); return; }
    const catChip = t.closest('[data-mt-cat]') as HTMLElement | null;
    if (catChip && _view.name === 'browse') { const c = catChip.getAttribute('data-mt-cat') || ''; _view = { name: 'browse', section: _view.section, cat: c || undefined }; render(); return; }
    const shopBtn = t.closest('[data-mt-shop]') as HTMLElement | null;
    if (shopBtn) { const id = shopBtn.getAttribute('data-mt-shop') || ''; _selDishCat[id] = ''; go({ name: 'shop', id }); return; }

    // 设置分类切换
    const setcat = t.closest('[data-mt-setcat]') as HTMLElement | null;
    if (setcat) {
      _setCat = setcat.getAttribute('data-mt-setcat') || 'context';
      patchSettingsDetail({
        root: rootEl(), detailSel: '.thw-mt-set-detail', navSel: '[data-mt-setcat]',
        navAttr: 'data-mt-setcat', navOnClass: 'thw-nav-on', cat: _setCat, html: settingsDetailHtml(),
        rebind: (detail) => {
          if (_setCat === 'context' && isWorldbookAvailable()) {
            const host = detail.querySelector('[data-mt-wbpick-host]') as HTMLElement | null;
            if (host) bindWbPicker(host, () => getMtSettings().worldbookEntryKeys || [], (keys) => updateMtSettings({ worldbookEntryKeys: keys }));
          }
          if (_setCat === 'cats') bindCatWbHost(detail);
        },
      });
      return;
    }
    const catseg = t.closest('[data-mt-catseg]') as HTMLElement | null;
    if (catseg) { _catManageSection = catseg.getAttribute('data-mt-catseg') || 'food'; render(); return; }

    if (bindShopClicks(t)) return;
    if (bindOrderClicks(t)) return;
    if (bindMiscClicks(t)) return;
  });

  // __MT_CHANGE_INPUT__
  root.addEventListener('change', (ev: Event) => {
    const t = ev.target as HTMLElement;
    if (t?.closest('#th-fan-root')) return;
    if (t.closest('[data-wbsync-app]')) { bindWbSyncPanelChange(ev); return; }
    if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev); return; }
    if (t.closest('[data-inj-app]')) { bindInjectPlanPanelChange(ev); return; }
    if (t.closest('[data-amem-app]')) { bindAppMemPanel(ev); return; }
    onSettingChange(t);
    // 订单编辑：地址/状态
    if (_view.name === 'order' && _orderEdit) {
      if (t.classList.contains('thw-mt-oe-addr')) { editOrderAddr(_view.id, (t as HTMLInputElement).value); }
      if (t.classList.contains('thw-mt-oe-status')) { editOrderStatus(_view.id, (t as HTMLSelectElement).value as MtOrderStatus); render(); }
    }
  });
  root.addEventListener('input', (ev: Event) => {
    const t = ev.target as HTMLElement;
    if (t?.closest('#th-fan-root')) return;
    // 生态滑块实时显示数值
    if (t.classList.contains('thw-range')) { const v = normEco((t as HTMLInputElement).value); const cls = Array.from(t.classList).find(c => c.startsWith('thw-mt-eco-')); if (cls) { const el = rootEl()?.querySelector(`[data-eco-for="${cls}"]`); if (el) el.textContent = ecoValueText(v); onEcoSlide(cls, v); } return; }
    // 分类提示词即时落库（按 key 隔离防抖，避免快速切框丢数据）
    if (t.classList.contains('thw-mt-catprompt')) { const nm = t.getAttribute('data-cat-name') || ''; const val = (t as HTMLTextAreaElement).value; if (nm) { mtDebounce('cat:' + nm, () => setCatPrompt(nm, val), 220); } return; }
  });
  root.addEventListener('keydown', (ev: KeyboardEvent) => {
    const t = ev.target as HTMLElement;
    if (t.classList?.contains('thw-mt-search-in') && ev.key === 'Enter') {
      const q = (t as HTMLInputElement).value.trim();
      _view = { name: 'browse', section: _view.name === 'browse' ? _view.section : 'nearby', q };
      const hasLocal = q ? searchShops(q).length > 0 : true;
      render();
      if (q && !hasLocal) void genFeed({ q });
    }
    if (t.classList?.contains('thw-mt-rider-in') && ev.key === 'Enter') { const v = (t as HTMLInputElement).value.trim(); if (v) void sendRiderMsg(v); }
    if (t.classList?.contains('thw-mt-cs-in') && ev.key === 'Enter') { const v = (t as HTMLInputElement).value.trim(); if (v) void sendServiceMsg(v); }
  });
}

const _mtTimers = new Map<string, ReturnType<typeof setTimeout>>();
function mtDebounce(key: string, fn: () => void, ms = 220): void {
  const prev = _mtTimers.get(key);
  if (prev) clearTimeout(prev);
  _mtTimers.set(key, setTimeout(() => { _mtTimers.delete(key); fn(); }, ms));
}
function onEcoSlide(cls: string, v: number): void {
  const map: Record<string, keyof MtSettings> = {
    'thw-mt-eco-city': 'ecoCity', 'thw-mt-eco-flavor': 'ecoFlavor', 'thw-mt-eco-speed': 'ecoSpeed',
    'thw-mt-eco-activity': 'ecoActivity', 'thw-mt-eco-erotic': 'ecoErotic', 'thw-mt-eco-carnal': 'ecoCarnal',
  };
  const k = map[cls];
  if (k) { mtDebounce('eco:' + k, () => updateMtSettings({ [k]: normEco(v, 0) } as Partial<MtSettings>), 220); }
}
function onSettingChange(t: HTMLElement): void {
  const cb = t as HTMLInputElement;
  if (t.classList.contains('thw-mt-cfg-floors')) updateMtSettings({ useFloors: cb.checked });
  else if (t.classList.contains('thw-mt-cfg-floorcount')) { const raw = cb.value.trim(); const n = raw === '' ? 6 : Number(raw); updateMtSettings({ floorCount: Number.isFinite(n) ? Math.max(0, Math.min(30, Math.floor(n))) : 6 }); }
  else if (t.classList.contains('thw-mt-cfg-auto-on')) { updateMtSettings({ autoInterval: cb.checked ? 10 : 0 }); render(); }
  else if (t.classList.contains('thw-mt-cfg-auto')) updateMtSettings({ autoInterval: Math.max(0, Number(cb.value) || 0) });
  else if (t.classList.contains('thw-mt-cfg-sync')) updateMtSettings({ syncEnabled: cb.checked });
  else if (t.classList.contains('thw-mt-cfg-balance')) { const b = Math.max(0, Number(cb.value) || 0); setWorldBalance(b, '美团设置校准余额', 'meituan'); updateMtSettings({ balance: b }); }
}

// __MT_EVENT_HELPERS__
function goNav(v: string): void {
  if (v === 'fanfan') go({ name: 'fanfan' });
  else if (v === 'orders') go({ name: 'orders' });
  else if (v === 'coupons') go({ name: 'coupons' });
  else if (v === 'member') go({ name: 'member' });
  else if (v === 'notices') { go({ name: 'notices' }); }
  else if (v === 'wallet') go({ name: 'wallet' });
  else if (v === 'settings') go({ name: 'settings' });
}
function goBack(): void {
  switch (_view.name) {
    case 'shop': case 'fanfan': case 'orders': case 'coupons': case 'member': case 'notices': case 'wallet': case 'settings':
      go({ name: 'browse', section: 'nearby' }); break;
    case 'checkout': go({ name: 'shop', id: _view.shopId }); break;
    case 'order': go({ name: 'orders' }); break;
    default: go({ name: 'browse', section: 'nearby' });
  }
}

function bindShopClicks(t: HTMLElement): boolean {
  if (_view.name !== 'shop') return false;
  const shopId = _view.id; const s = getShop(shopId); if (!s) return false;
  const dishCat = t.closest('[data-mt-dishcat]') as HTMLElement | null;
  if (dishCat) { _selDishCat[shopId] = dishCat.getAttribute('data-mt-dishcat') || ''; render(); return true; }
  const qtyBtn = t.closest('[data-mt-dishqty]') as HTMLElement | null;
  if (qtyBtn) {
    const dishName = qtyBtn.getAttribute('data-mt-dish') || ''; const dir = qtyBtn.getAttribute('data-mt-dishqty');
    const dish = s.dishes.find(d => d.name === dishName); if (!dish) return true;
    // 到店团购分区：菜品＝团购券，点「+」直接购券（不进购物车）
    if (s.section === 'group' && dir === 'inc') { void buyGroupCoupon(s, dish); return true; }
    const cur = getCart().find(c => c.shopId === shopId && c.dishName === dishName)?.qty || 0;
    if (dir === 'inc') { const r = addToCart(shopId, dish, 1); if (!r.ok) thToast(r.reason || '加入失败', 'warn'); }
    else setCartQty(shopId, dishName, cur - 1);
    render(); return true;
  }
  if (t.closest('[data-mt-genreview]')) { renderReviews(shopId); void genReviews(shopId); return true; }
  if (t.closest('[data-mt-service]')) { _serviceShopId = shopId; _serviceLog = []; render(); return true; }
  // 把这家商家加入注入暂存夹
  if (t.closest('[data-mt-inject]')) {
    const dishes = (s.dishes || []).slice(0, 6).map(d => `${d.name} ¥${d.price}`).join('、');
    addToStash('meituan', `美团·${s.name}`, `${s.name}（${'★'.repeat(starCount(s.rating))} ${safeRating(s.rating).toFixed(1)} · 月售${s.monthSold}）${s.notice ? '\n' + s.notice : ''}${dishes ? '\n招牌：' + dishes : ''}`);
    thToast(backfeedToastText(s.name), 'success');
    return true;
  }
  if (t.closest('[data-mt-tocheckout]')) { go({ name: 'checkout', shopId }); return true; }
  return false;
}

function bindOrderClicks(t: HTMLElement): boolean {
  // 结算页提交
  const place = t.closest('[data-mt-placeorder]') as HTMLElement | null;
  if (place) { void doPlaceOrder(place.getAttribute('data-mt-placeorder') || '', Number(place.getAttribute('data-mt-pack')) || 0, Number(place.getAttribute('data-mt-red')) || 0, place.getAttribute('data-mt-voucher') || ''); return true; }
  if (_view.name === 'order') {
    const id = _view.id;
    if (t.closest('[data-mt-pushtrack]')) { void pushTrack(id); return true; }
    if (t.closest('[data-mt-riderchat]')) { _riderOrderId = id; render(); return true; }
    if (t.closest('[data-mt-confirm]')) { setOrderStatus(id, 'done'); addTrack(id, '已确认收货，祝用餐愉快～'); render(); thToast('已确认收货', 'success'); return true; }
    if (t.closest('[data-mt-refund]')) { refundOrder(id); addNotice({ kind: 'refund', title: '退款申请已提交', body: '商家审核中', orderId: id }); render(); return true; }
    if (t.closest('[data-mt-confirmrefund]')) { confirmRefund(id); render(); thToast('退款已到账', 'success'); return true; }
    if (t.closest('[data-mt-review]')) { void doReview(id); return true; }
    if (t.closest('[data-mt-orderedit]')) { _orderEdit = !_orderEdit; render(); return true; }
    if (t.closest('[data-mt-oe-delorder]')) { void thConfirm({ title: '删除订单', message: '仅删除记录，不退款。确定？', confirmText: '删除', danger: true }).then(ok => { if (ok) { deleteOrder(id); go({ name: 'orders' }); thToast('已删除', 'success'); } }); return true; }
    const oeQty = t.closest('[data-mt-oe-qty]') as HTMLElement | null;
    if (oeQty) { const dn = oeQty.getAttribute('data-mt-oe-dish') || ''; const o = getOrder(id); const it = o?.items.find(i => i.dishName === dn); if (it) { editOrderItemQty(id, dn, it.qty + (oeQty.getAttribute('data-mt-oe-qty') === 'inc' ? 1 : -1)); render(); } return true; }
    const trackEdit = t.closest('[data-mt-track-edit]') as HTMLElement | null;
    if (trackEdit) { const idx = Number(trackEdit.getAttribute('data-mt-track-edit')); const o = getOrder(id); void thPrompt({ title: '编辑轨迹', message: '', value: o?.track[idx]?.text || '', multiline: true }).then(v => { if (v != null) { editTrack(id, idx, String(v)); render(); } }); return true; }
    const trackDel = t.closest('[data-mt-track-del]') as HTMLElement | null;
    if (trackDel) { deleteTrack(id, Number(trackDel.getAttribute('data-mt-track-del'))); render(); return true; }
  }
  const orderRow = t.closest('[data-mt-order]') as HTMLElement | null;
  if (orderRow) { _orderEdit = false; go({ name: 'order', id: orderRow.getAttribute('data-mt-order') || '' }); return true; }
  return false;
}

// __MT_EVENT_HELPERS_2__
function bindMiscClicks(t: HTMLElement): boolean {
  if (t.closest('[data-mt-open-fanfan]')) { go({ name: 'fanfan' }); return true; }
  const impFan = t.closest('[data-mt-import-fanshop]') as HTMLElement | null;
  if (impFan) {
    const fid = impFan.getAttribute('data-mt-import-fanshop') || '';
    const fs = getFanShop(fid);
    if (fs) {
      const exist = getShops().find(x => x.name === fs.name);
      if (exist) { go({ name: 'shop', id: exist.id }); return true; }
      const dishes: MtDish[] = (fs.dishes || []).length
        ? fs.dishes.map(d => ({ name: d.name, price: Math.max(1, Number(d.price) || 28), desc: d.imgDesc || '招牌菜品', spicy: d.spicy || 0, hot: !!d.signature }))
        : [{ name: `${fs.name}招牌套餐`, price: Math.max(15, Math.round(Number(fs.perCap) || 38)), desc: fs.blurb || '口碑热卖', hot: true }];
      const added = addShops([{
        name: fs.name, section: 'food', cat: fs.cat || '美食', rating: Number(fs.rating) || 4.6,
        monthSold: '1000+', deliverTime: '30分钟', distance: fs.district || '1.2km', deliverFee: 3, deliverMin: 20,
        promo: ['探店口碑推荐'], notice: fs.blurb || '来自探店点评联动上架', coverDesc: fs.coverDesc || fs.name, dishes,
      }], 'food', fs.cat || '美食');
      if (added[0]) { thToast(`已将「${fs.name}」转入美团点单`, 'success'); go({ name: 'shop', id: added[0].id }); }
    }
    return true;
  }
  // 团购券核销
  const useC = t.closest('[data-mt-usecoupon]') as HTMLElement | null;
  if (useC) { const c = getCoupons().find(x => x.id === useC.getAttribute('data-mt-usecoupon')); if (c) void genStoreExp(c); return true; }
  // 会员
  if (t.closest('[data-mt-sign]')) { const g = signIn(); render(); thToast(g ? `签到成功 +${g}积分，获得一次抽奖` : '今天已经签过啦', g ? 'success' : 'info'); return true; }
  if (t.closest('[data-mt-draw]')) { doDraw(); return true; }
  const redeem = t.closest('[data-mt-redeem]') as HTMLElement | null;
  if (redeem) { const [amt, cost] = (redeem.getAttribute('data-mt-redeem') || '').split('::').map(Number); doRedeem(amt, cost); return true; }
  // 通知
  if (t.closest('[data-mt-notice-readall]')) { markAllNoticesRead(); render(); return true; }
  if (t.closest('[data-mt-notice-clear]')) { clearNotices(); render(); return true; }
  const notice = t.closest('[data-mt-notice]') as HTMLElement | null;
  if (notice) { markNoticeRead(notice.getAttribute('data-mt-notice') || ''); const oid = notice.getAttribute('data-mt-notice-order'); if (oid && getOrder(oid)) go({ name: 'order', id: oid }); else render(); return true; }
  // 钱包充值
  if (t.closest('[data-mt-recharge]')) { void thPrompt({ title: '充值', message: '充值金额（元）', value: '100' }).then(v => { const n = Number(v); if (Number.isFinite(n) && n > 0) { recharge(n); render(); thToast(`充值 ¥${n}`, 'success'); } }); return true; }
  // 设置：地址保存 / 清空数据
  if (t.closest('[data-mt-addr-save]')) {
    const root = rootEl()!;
    updateMtSettings({ address: {
      name: (root.querySelector('.thw-mt-addr-name') as HTMLInputElement)?.value.trim() || '',
      phone: (root.querySelector('.thw-mt-addr-phone') as HTMLInputElement)?.value.trim() || '',
      region: (root.querySelector('.thw-mt-addr-region') as HTMLInputElement)?.value.trim() || '',
      detail: (root.querySelector('.thw-mt-addr-detail') as HTMLInputElement)?.value.trim() || '',
    } });
    thToast('地址已保存', 'success'); return true;
  }
  if (t.closest('[data-mt-clearall]')) { void thConfirm({ title: '清空美团数据', message: '清空所有商家/订单/券/流水/消息？设置保留，不可恢复。', confirmText: '清空', danger: true }).then(ok => { if (ok) { import('../../lib/world/meituan-store').then(m => { m.clearAll(); render(); thToast('已清空', 'success'); }); } }); return true; }
  // 分类管理：增删
  if (t.closest('[data-mt-catadd]')) { const inp = rootEl()?.querySelector('.thw-mt-catadd-name') as HTMLInputElement | null; const nm = inp?.value.trim() || ''; if (nm) { addCustomCat(_catManageSection, nm); render(); thToast('已添加分类', 'success'); } return true; }
  const catDel = t.closest('[data-mt-catdel]') as HTMLElement | null;
  if (catDel) { const nm = catDel.getAttribute('data-mt-catdel') || ''; void thConfirm({ title: '删除分类', message: `删除「${nm}」及其提示词？`, confirmText: '删除', danger: true }).then(ok => { if (ok) { deleteCustomCat(_catManageSection, nm); render(); } }); return true; }
  return false;
}

async function doPlaceOrder(shopId: string, packFee: number, redPacket: number, voucherId?: string): Promise<void> {
  const s = getShop(shopId); if (!s) return;
  const cart = getCart().filter(c => c.shopId === shopId); if (!cart.length) return;
  // 投喂对象（从结算页下拉读取）
  const feedSel = rootEl()?.querySelector('.thw-mt-co-feed') as HTMLSelectElement | null;
  const forRef = feedSel?.value || '';
  const forC = forRef ? getContacts().find(c => c.id === forRef) : null;
  const addr = forC ? `送给 ${forC.name}` : undefined;
  const r = placeOrder({
    shopId, shopName: s.name, items: cart.map(c => ({ dishName: c.dishName, price: c.price, qty: c.qty })),
    packFee, deliverFee: s.deliverFee, discount: redPacket, forWhom: forC?.name, forContactRef: forC?.id, addr,
  });
  if (!r.ok) { thToast(r.reason || '下单失败', 'error'); return; }
  if (voucherId) useCoupon(voucherId);
  addNotice({ kind: 'order', title: `下单成功：${s.name}`, body: `实付 ¥${r.order!.total.toFixed(0)}${forC ? '，投喂给 ' + forC.name : ''}，商家正在接单`, orderId: r.order!.id });
  if (forC) {
    try {
      const itemSummary = r.order!.items.map(it => `${it.dishName}×${it.qty}`).join('、');
      (window as any).__th_world_wechat__?.pushContactMessage?.({
        contactId: forC.id,
        name: forC.name,
        sender: 'me',
        text: `【美团投喂提醒】刚在「${s.name}」给你点了 ${itemSummary}，一会儿注意查收外卖～`,
      });
    } catch { /* ignore */ }
  }
  if (getMtSettings().syncEnabled) {
    const itemSummary = r.order!.items.map(it => `${it.dishName}×${it.qty}`).join('、');
    void runMemorySync({
      appId: 'meituan',
      appName: '美团',
      memType: forC ? '外卖投喂' : '外卖订单',
      memKey: `meituan:order:${r.order!.id}`,
      title: `${s.name}${forC ? `（投喂${forC.name}）` : ''}`,
      content: `在美团向「${s.name}」下单：${itemSummary}（实付 ¥${r.order!.total.toFixed(0)}${forC ? `，送给 ${forC.name}` : ''}）。`,
    });
  }
  go({ name: 'order', id: r.order!.id });
  thToast(forC ? `已为 ${forC.name} 下单投喂（+1 次霸王餐抽奖机会）` : '下单成功（+1 次霸王餐抽奖机会）', 'success');
}
function buyGroupCoupon(s: MtShop, dish: MtDish): void {
  void thConfirm({ title: '购买团购券', message: `购买「${dish.name}」¥${dish.price}？买后进「我的券」，到店核销。`, confirmText: '购买' }).then(ok => {
    if (!ok) return;
    const r = buyCoupon({ shopId: s.id, shopName: s.name, title: dish.name, price: dish.price, desc: dish.desc, section: s.section });
    if (!r.ok) { thToast(r.reason || '购买失败', 'error'); return; }
    addNotice({ kind: 'order', title: `已购团购券：${dish.name}`, body: `${s.name}，可在「我的券」核销` });
    // 跨应用日历联动：购券后写入待核销到店日程
    try {
      const calApi = (window as any).__th_world_cal__;
      const clk = (window as any).__th_world_clock__?.getWorldClock?.();
      if (typeof calApi?.calPushEvent === 'function' && clk) {
        const dk = `${String(Math.max(1, clk.year || 1)).padStart(4, '0')}-${String(clk.month || 1).padStart(2, '0')}-${String(clk.day || 1).padStart(2, '0')}`;
        calApi.calPushEvent({ dateKey: dk, title: `美团团购待核销：${dish.name}`, type: 'daily', sourceApp: 'meituan', sourceLabel: '美团', note: `${s.name} · ¥${dish.price}` });
      }
    } catch (e) { void e; }
    render(); thToast('购券成功，去「我的券」核销（已同步记入日历）', 'success');
  });
}
function doReview(orderId: string): void {
  const o = getOrder(orderId); if (!o) return;
  void thChoose({
    title: `为「${o.shopName}」打分`,
    message: '选择本次下单满意度（1~5 星）：',
    options: [
      { value: '5', label: '★★★★★ 5 分 · 非常满意', primary: true },
      { value: '4', label: '★★★★☆ 4 分 · 比较满意' },
      { value: '3', label: '★★★☆☆ 3 分 · 中规中矩' },
      { value: '2', label: '★★☆☆☆ 2 分 · 略微踩雷' },
      { value: '1', label: '★☆☆☆☆ 1 分 · 非常差评', danger: true },
    ],
  }).then(scoreStr => {
    if (!scoreStr) return;
    const rating = Math.max(1, Math.min(5, Number(scoreStr) || 5));
    void thPrompt({ title: `评价（${rating} 星）`, message: '写下你的真实体验：', value: '', multiline: true }).then(txt => {
      if (txt == null) return;
      addReviews(o.shopId, [{ author: '我', rating, content: String(txt).trim() || (rating >= 4 ? '好吃，下次还来！' : '这次体验一般。') }]);
      markReviewed(orderId); addMemberPoints(5); render(); thToast(`已提交 ${rating} 星评价 +5 积分`, 'success');
    });
  });
}
function doDraw(): void {
  if (!consumeLottery()) { thToast('没有抽奖机会了，签到/下单可获得', 'info'); return; }
  const prizes = ['霸王餐立减¥20券', '神券红包¥10', '神券红包¥5', '50积分', '谢谢参与，下次再来'];
  const win = prizes[Math.floor(Math.random() * prizes.length)];
  if (win.includes('积分')) addMemberPoints(50);
  else if (win.includes('¥20')) grantRedPacketVoucher(20, '霸王餐立减¥20券');
  else if (win.includes('¥10')) grantRedPacketVoucher(10, '神券红包¥10');
  else if (win.includes('¥5')) grantRedPacketVoucher(5, '神券红包¥5');
  addNotice({ kind: 'reward', title: '霸王餐抽奖', body: `恭喜抽中：${win}` });
  render(); thToast(`抽中：${win}`, win.includes('谢谢') ? 'info' : 'success');
}
function doRedeem(amt: number, cost: number): void {
  if (!spendPoints(cost)) { thToast('积分不足', 'warn'); return; }
  grantRedPacketVoucher(amt, `积分兑换 ¥${amt} 神券`);
  addNotice({ kind: 'reward', title: `已兑换 ¥${amt} 神券`, body: `消耗 ${cost} 积分，已放入「我的券」并在下次结算时自动抵扣` });
  render(); thToast(`兑换成功：¥${amt}神券`, 'success');
}

function bindPromptClicks(t: HTMLElement, e: Event): boolean {
  const edit = t.closest('[data-mt-pl-edit]') as HTMLElement | null;
  if (edit) { _promptEditId = edit.getAttribute('data-mt-pl-edit'); render(); return true; }
  if (_promptEditId) {
    if (t.closest('[data-mt-prompt-close]') || t.hasAttribute('data-mt-prompt-mask')) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-mt-prompt-text')) return true; _promptEditId = null; render(); return true; }
    const ta = rootEl()?.querySelector('.thw-mt-prompt-text') as HTMLTextAreaElement | null;
    if (ta && bindAiPromptEditor(e, () => ta.value, (text) => { ta.value = text; })) return true;
    if (t.closest('[data-mt-prompt-save]')) { const text = ta?.value ?? ''; if (!text.trim()) { thToast('提示词不能为空；需要默认内容时请点恢复默认', 'warn'); return true; } setPromptOverride(_promptEditId!, text); _promptEditId = null; render(); thToast('已保存提示词', 'success'); return true; }
    if (t.closest('[data-mt-prompt-reset]')) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-mt-prompt-text')) return true; resetPrompt(_promptEditId!); render(); thToast('已恢复默认', 'success'); return true; }
  }
  return false;
}

// __MT_CHANGE_INPUT_FNS__
// ==================== 入口 + 注册 ====================
// __MT_ENTRY__
registerApiPlan({
  appId: 'meituan', appName: '美团',
  features: [
    { id: 'feed', name: '商家流', desc: '刷新分区/分类时一次生成一批商家+菜单（核心）', defaultOn: true, standalone: true },
    { id: 'reviews', name: '评价区', desc: '点开商家时生成食客评价/晒图', defaultOn: true, standalone: true },
    { id: 'track', name: '配送播报', desc: '下单后推进骑手配送轨迹', defaultOn: true, standalone: true },
    { id: 'rider', name: '骑手对话', desc: '与配送骑手聊天（催单/改地址/闲聊）', defaultOn: true, standalone: true },
    { id: 'service', name: '客服对话', desc: '与商家/客服咨询/催单/退款', defaultOn: true, standalone: true },
    { id: 'store', name: '到店核销体验', desc: '团购券到店核销时生成体验', defaultOn: true, standalone: true },
  ],
  counts: [
    { key: 'feedCount', name: '商家数量', desc: '一次刷几家商家', def: 8, min: 4, max: 20 },
    { key: 'reviewCount', name: '评价数', desc: '点开商家生成几条评价', def: 8, min: 3, max: 24 },
  ],
  triggers: [
    { btn: '刷新/分类/搜索（出一批商家）', icon: 'fa-rotate', feats: ['feed'], counts: ['feedCount'] },
    { btn: '点开商家（食客评价）', icon: 'fa-comment-dots', feats: ['reviews'], counts: ['reviewCount'] },
    { btn: '下单后看配送', icon: 'fa-motorcycle', feats: ['track'] },
    { btn: '联系骑手', icon: 'fa-helmet-safety', feats: ['rider'] },
    { btn: '联系商家/客服', icon: 'fa-headset', feats: ['service'] },
    { btn: '到店核销团购券', icon: 'fa-ticket', feats: ['store'] },
  ],
});

registerInjectPlan({
  appId: 'meituan', appName: '美团',
  wbGate: () => getMtSettings().syncEnabled === true,   // 世界书注入总闸（=设置里「同步到世界书」，默认关）
  segments: [
    {
      id: 'orders', name: '近期订单与配送', kind: 'fact',
      desc: '把最近的外卖订单与配送状态注入正文，让剧情知道「我」点了什么、骑手送到哪了。可在下方选择只注入哪些订单。',
      module: '我的订单', what: '美团外卖订单与当前配送状态。',
      guide: '剧情涉及用餐、收外卖、催骑手或投喂时保持餐品、金额与配送状态一致。',
      scope: {
        label: '选择要注入的订单',
        list: () => getOrders().slice(0, 20).map(o => ({ id: o.id, label: `${o.shopName} ¥${o.total}${o.forWhom ? '（投喂' + o.forWhom + '）' : ''}`, hint: orderStatusLabel(o.status) })),
      },
      build: (scopeIds) => {
        let list = getOrders().slice(0, 20);
        if (Array.isArray(scopeIds)) list = list.filter(o => scopeIds.includes(o.id)); else list = list.slice(0, 6);
        if (!list.length) return null;
        const body = list.map(o => `· ${o.shopName}｜${o.items.map(i => i.dishName + '×' + i.qty).join('、').slice(0, 30)} ¥${o.total} [${orderStatusLabel(o.status)}]${o.forWhom ? `（投喂给${o.forWhom}）` : ''}`).join('\n');
        return { body, meta: { 订单数: String(list.length) } };
      },
    },
    {
      id: 'cart', name: '购物车', kind: 'state',
      desc: '把当前购物车（某商家待下单的菜品）注入正文，作为「我」此刻想吃/待买的现状。',
      module: '购物车', what: '美团购物车内待下单的餐品。',
      guide: '体现眼下的点餐意向或凑单想法，不必逐条复述。',
      build: () => {
        const cart = getCart(); if (!cart.length) return null;
        const sid = cartShopId(); const sh = sid ? getShop(sid) : null;
        const body = `${sh ? '【' + sh.name + '】\n' : ''}` + cart.map(c => `· ${c.dishName} ×${c.qty} ¥${c.price}`).join('\n') + `\n合计：¥${cartTotal().toFixed(0)}`;
        return { body, meta: { 件数: String(cart.length) } };
      },
    },
    {
      id: 'coupons', name: '我的团购券', kind: 'state',
      desc: '把未使用的到店团购券注入正文，作为「我」手里待核销的券。',
      module: '我的券', what: '美团已购但尚未核销的到店团购券。',
      guide: '涉及外出用餐或消费时可自然用上，保持券面内容一致。',
      build: () => {
        const list = getCoupons().filter(c => c.status === 'unused').slice(0, 12); if (!list.length) return null;
        return { body: list.map(c => `· ${c.title}（${c.shopName}）¥${c.price}`).join('\n'), meta: { 张数: String(list.length) } };
      },
    },
    {
      id: 'shops', name: '常逛/附近商家', kind: 'fact',
      desc: '把最近刷到的商家（名+品类+招牌）注入正文，让剧情知道「我」这一带有哪些可点的店。',
      module: '商家列表', what: '附近可下单的美团商家与招牌菜。',
      guide: '涉及点餐或推荐附近店铺时据此展开，不逐条罗列。',
      build: () => {
        const list = getShops().slice(0, 10); if (!list.length) return null;
        return { body: list.map(s => `【${s.cat}】${s.name} 招牌：${s.dishes.slice(0, 2).map(d => d.name).join('/')}`).join('\n'), meta: { 商家数: String(list.length) } };
      },
    },
    {
      id: 'wallet', name: '会员与余额', kind: 'state',
      desc: '把美团余额、会员积分、收货地址注入正文，作为「我」的本地生活档案现状。',
      module: '钱包 / 会员', what: '「我」的美团余额、会员积分与收货地址（本地生活身份现状）',
      build: () => {
        const s = getMtSettings(); const m = getMember(); const a = s.address; const bal = getBalance();
        const lines = [`世界总钱包余额：¥${bal}`, `会员积分：${m.points}（连签${m.signedDays}天）`];
        if (a.name) lines.push(`收货：${a.name} ${a.phone} ${a.region}${a.detail}`);
        return { body: lines.join('\n'), meta: { 余额: `¥${bal}` } };
      },
    },
  ],
});

// 楼层自动触发：正文每推进 N 楼，自动刷新一屏当前分区商家。
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger('meituan')) return;   // 全局急停
  const s = getMtSettings();
  if (!s.autoInterval || s.autoInterval <= 0) return;
  const cur = getTavernFloorCount();
  if (cur - (s.lastFloor || 0) >= s.autoInterval) {
    const sec = _view.name === 'browse' ? _view.section : 'nearby';
    void genFeed({ section: sec }).then(ok => { if (ok) updateMtSettings({ lastFloor: cur }); });
  }
}
function openApp(): void {
  openModal2(`${iconHtml('fa-bowl-food')} 美团`, phoneShellHtml({ rid: RID, appClass: 'th-mt' }), {
    maxWidth: MT_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  maybeAutoTrigger();
}
export function openMeituan(targetShop?: string | {
  name: string; cat?: string; rating?: number; perCap?: number; district?: string; blurb?: string; dishes?: Array<{ name: string; price: number }>;
}): void {
  if (targetShop && typeof targetShop === 'object' && targetShop.name) {
    const norm = targetShop.name.trim().toLowerCase();
    let hit = getShops().find(s => s.name.trim().toLowerCase() === norm);
    if (!hit) {
      const added = addShops([{
        name: targetShop.name,
        section: 'food',
        cat: targetShop.cat || '探店精选',
        rating: targetShop.rating || 4.7,
        deliverMin: Math.max(15, Math.min(40, Math.round((targetShop.perCap || 40) * 0.6))),
        deliverFee: 3,
        distance: targetShop.district || '同城商圈',
        notice: targetShop.blurb,
        dishes: (targetShop.dishes || []).length
          ? targetShop.dishes!.map(d => ({ name: d.name, price: d.price || 28, hot: true }))
          : [{ name: '招牌探店双人餐', price: Math.max(28, Math.round((targetShop.perCap || 48) * 1.4)), hot: true }],
      }], 'food', targetShop.cat || '探店精选');
      hit = added[0];
    }
    if (hit) _view = { name: 'shop', id: hit.id };
  } else if (typeof targetShop === 'string' && getShop(targetShop)) {
    _view = { name: 'shop', id: targetShop };
  }
  if (rootEl()) { render(); return; }
  openApp();
}

export function openMeituanExplore(): void {
  _view = { name: 'fanfan' };
  if (rootEl()) { render(); return; }
  openApp();
}

registerWorldApp({ id: 'meituan', name: '美团', icon: 'fa-motorcycle', accent: 'linear-gradient(135deg,#ffd000,#ff8000)', order: 110, open: openApp, wbKeys: () => { try { return getMtSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } } });

registerAutoAgent({
  id: 'meituan', name: '美团', icon: 'fa-motorcycle', desc: '每 N 楼自动铺一批外卖/团购',
  getInterval: () => { try { return getMtSettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { updateMtSettings({ autoInterval: n }); },
  getLastFloor: () => { try { return getMtSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { void genFeed({ section: 'nearby' }); },
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_meituan__ = { openMeituan, openMeituanExplore };
} catch (e) { void e; }
// 引用保留（避免 noUnusedLocals 误报）
void getContacts; void wbSyncPanelHtml; void bindWbSyncPanel; void clearCart;

// 世界套件 · 糖心（tangxin）— PC 端情色直播站
// 只读安全：绝不对真实酒馆环境做写/点击操作。
import { esc, escAttr, qs, safeCssUrl } from '../../lib/dom-utils';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock, pickImageFile } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { thConfirm, thPrompt, thChoose, thToast } from '../../lib/world/ui-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getContacts } from '../../lib/world/contacts';
import { chatGenerate, parseLooseJson, charPoolContext, getTavernFloorCount } from '../../lib/world/ai-chat';
import { tryGenImage, isImageBackendReady } from '../../lib/world/media';
import {
  getPromptText, setPromptOverride, resetPrompt, isPromptOverridden, listPromptTemplates,
  buildCatWbContext,
} from '../../lib/world/world-prompts';
import { QUALITY_DIALOGUE } from '../../lib/world/prompt-kit';
import { isWorldbookAvailable } from '../../lib/world/worldbook';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerApiPlan, planCount, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { withdrawTangxinCoinsToCash } from '../../lib/world/wallet-store';
import { normEco, ecoValueText, ECO_SCALE_HINT } from '../../lib/world/eco-kit';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  bindPromptWbHost,
  catWbBindHtml, bindCatWbHost, appMemPanelHtml, bindAppMemPanel,
  aiPromptEditorHtmlEx, bindAiPromptEditor,
  confirmPromptDraftDiscard,
} from './world-app-settings';
import { normalizeScaffoldCats, scaffoldViewHtml, scaffoldHandleNav, type ScaffoldCatDef } from './settings-scaffold';
import { openSessionMemory } from './memory-center';
import { xmlyEmbeddedHtml, bindXmlyEmbeddedHost } from './xmly';
import { noteToPool } from '../../lib/world/memory';
import {
  getRooms, getRoom, createRoom, deleteRoom, toggleFollow,
  addMsg, addGiftToRank, updateRoom, type TangxinRoom,
  getProfile, updateProfile, spendCoins, addCoins,
  getSettings, updateSettings, clearRooms, clearAllData,
  getFriendReqs, getFriends, addFriendReqs, acceptFriendReq, rejectFriendReq, removeFriend,
  addBill, setHostProfile, setLink, setLuckyBag, joinFanClub, bumpRoomGiftTotal,
  endRoom, getReplays, getLiveRooms,
  hostLevelInfo, syncHostLevel, getBadges,
  clearRecommendRooms, TANGXIN_BUILTIN_CATS,
} from '../../lib/world/tangxin-store';

const MY_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-my-app-root';

import { registerTangxinPrompts, TANGXIN_PLATFORM_RULE } from './tangxin-prompts';
import {
  ACCENTS, giftCoin,
  worldInfoBlock, buildWbInject, tangxinJailbreak, cover, fmtFans, fmtOnline, favorStage,
  styleDirective, callMeDirective, worldClockDirective,
  applyTangxinTheme,
  renderTangxinSheetHtml, renderHostPageHtml,
} from './tangxin-helpers';
registerTangxinPrompts();
function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }
function toast(kind: 'success' | 'error' | 'info' | 'warning', msg: string): void {
  thToast(msg, kind === 'warning' ? 'warn' : kind);
}

// PLACEHOLDER_PROMPTS
// 糖心 API 利用配置
registerApiPlan({
  appId: 'tangxin', appName: '糖心',
  features: [
    { id: 'recommend', name: '推荐直播间', desc: '刷新推荐页的一批直播间，填充不同主播与内容。', defaultOn: true, standalone: true },
    { id: 'host', name: '主播实况', desc: '主播台词与画面（核心）', defaultOn: true, standalone: true },
    { id: 'danmu', name: '弹幕评论', desc: '评论区匿名观众弹幕', defaultOn: true, standalone: true },
    { id: 'gifts', name: '打赏记录', desc: '观众送礼滚动', defaultOn: true, standalone: false },
    { id: 'favor', name: '好感度结算', desc: '互动后结算主播对你的好感度', defaultOn: true, standalone: false },
    { id: 'friendReq', name: '好友申请', desc: '看播互动后陌生网友来加你', defaultOn: true, standalone: false },
    { id: 'syncWb', name: '同步世界书', desc: '把直播实况写入世界书让正文可读', defaultOn: false, standalone: false },
    { id: 'order', name: '打赏点单', desc: '打赏指定礼物点主播做特定表演', defaultOn: true, standalone: true },
    { id: 'link', name: '连麦/PK', desc: '上麦私密连线或双主播 PK 对战', defaultOn: true, standalone: true },
    { id: 'luckyBag', name: '福袋开奖', desc: '主播发福袋抽奖开奖', defaultOn: true, standalone: true },
    { id: 'hostProfile', name: '主播主页', desc: '点头像生成主播档案存档', defaultOn: true, standalone: true },
    { id: 'settle', name: '下播结算', desc: '用户开播下播生成战报', defaultOn: true, standalone: true },
  ],
  counts: [
    { key: 'recommendCount', name: '推荐直播间数', desc: '推荐页一次出几个直播间', def: 10, min: 4, max: 24 },
    { key: 'danmuCount', name: '弹幕条数', desc: '一轮直播生成几条弹幕', def: 10, min: 4, max: 24 },
  ],
  // 按钮分组——每个触发按钮一张卡，卡内直接勾选它的产出 / 调数量。
  triggers: [
    { btn: '直播间·发言 / 送礼', icon: 'fa-paper-plane', always: ['主播实时回应'], feats: ['danmu', 'favor', 'friendReq', 'syncWb'], counts: ['danmuCount'] },
    { btn: '打赏点单', icon: 'fa-hand-holding-heart', always: ['主播兑现点单的露骨表演'], feats: ['order', 'danmu', 'favor'] },
    { btn: '上麦连线 / PK', icon: 'fa-tower-broadcast', always: ['连线/PK 实况 + 比分'], feats: ['link', 'danmu'] },
    { btn: '发福袋 / 开奖', icon: 'fa-gift', always: ['中奖网名 + 开奖台词'], feats: ['luckyBag', 'danmu'] },
    { btn: '主播主页·生成档案', icon: 'fa-id-badge', feats: ['hostProfile'] },
    { btn: '换一批（推荐）', icon: 'fa-rotate', always: ['一批全新直播间（避重）'], counts: ['recommendCount'] },
    { btn: '开始直播（用户开播）', icon: 'fa-video', always: ['评论区/打赏/在线/实况'], feats: ['host', 'gifts', 'friendReq'] },
    { btn: '下播结算', icon: 'fa-circle-stop', feats: ['settle'] },
  ],
});

// 注入片段：玩家可选把糖心直播内容注入正文/世界书（默认全关，封套包裹）。
registerInjectPlan({
  appId: 'tangxin', appName: '糖心',
  wbGate: () => isFeatureOn('tangxin', 'syncWb'),
  segments: [
    {
      id: 'live', name: '当前直播间近况', kind: 'fact',
      desc: '把当前正在看的这个直播间最近的主播台词/弹幕/送礼记录注入正文，让剧情知道你在糖心看了谁的直播、发生了什么。',
      module: '糖心 · 直播间',
      what: '当前观看直播间的主播台词、弹幕与送礼实况。',
      guide: '属于直播平台上的表演互动，可呼应氛围与记忆，不得当成现实面对面经历。',
      build: () => {
        // 精准定位「当前/最近这场直播」——在直播间内用当前间；
        // 离开去设置页写注入时，回退到最近进过的间，再回退到最近更新的未下播间。
        let r = _stage.kind === 'room' ? getRoom(_stage.roomId) : undefined;
        if (!r && _lastRoomId) r = getRoom(_lastRoomId);
        if (!r) {
          const live = getLiveRooms();
          r = live.slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))[0];
        }
        if (!r) return null;
        const msgs = (r.msgs || []).slice(-12);
        if (!msgs.length) return null;
        const lines = msgs.map(m => {
          if (m.kind === 'host') return `主播「${r!.hostName}」：${m.content}`;
          if (m.kind === 'gift') return `${m.author} 送出 ${m.giftName || '礼物'}`;
          if (m.kind === 'sys' || m.kind === 'bag' || m.kind === 'pk' || m.kind === 'enter') return m.content;
          return `${m.author}：${m.content}`;
        }).filter(Boolean);
        if (!lines.length) return null;
        const fav = favorStage(r.favor);
        return {
          body: lines.join('\n'),
          meta: { 主播: r.hostName, 直播间: r.title, 好感: typeof r.favor === 'number' ? `${fav.label} ${Math.round(r.favor)}%` : '未互动', 范围: `最近${lines.length}条` },
        };
      },
    },
    {
      id: 'relations', name: '与主播的关系/好感', kind: 'state',
      desc: '把你在糖心和各主播的当前关系（关注/好感阶段/好感度）注入正文，作为人物关系现状。',
      module: '糖心 · 关系',
      what: '平台内与各位主播的关注、好感阶段与粉丝团现状。',
      guide: '按既定好感与亲疏基线对待各主播，高好感熟络，未互动保持距离。',
      build: () => {
        const rooms = getLiveRooms().filter(r => r.followed || typeof r.favor === 'number');
        if (!rooms.length) return null;
        const lines = rooms.map(r => {
          const fav = favorStage(r.favor);
          const tags = [r.followed ? '已关注' : '', typeof r.favor === 'number' ? `${fav.label}(${Math.round(r.favor)}%)` : '', r.fanClub?.joined ? `粉丝团Lv.${r.fanClub.level}` : ''].filter(Boolean).join('·');
          return `「${r.hostName}」：${tags || '看过其直播'}`;
        });
        return { body: lines.join('\n'), meta: { 主播数: String(rooms.length) } };
      },
    },
    {
      id: 'scenes', name: '直播画面描述', kind: 'fact',
      desc: '把最近直播间的中文画面实况描述注入正文。',
      module: '糖心 · 画面实况',
      what: '近期直播间镜头内主播的姿态、穿着与动作画面描述。',
      guide: '描写直播视觉时据此还原，明确其属于屏幕内的表演画面。',
      build: () => {
        const rooms = getLiveRooms().filter(r => (r.sceneDesc || '').trim());
        if (!rooms.length) return null;
        const recent = rooms.slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)).slice(0, 8);
        const lines = recent.map(r => `「${r.hostName}」${r.title ? '（' + r.title + '）' : ''}：${(r.sceneDesc || '').trim()}`).filter(Boolean);
        if (!lines.length) return null;
        return { body: lines.join('\n'), meta: { 条数: String(lines.length) } };
      },
    },
    {
      id: 'myhost', name: '我的糖心账号现状', kind: 'state',
      desc: '把「我」在糖心的账号现状（昵称/金币/粉丝/主播等级/累计开播）注入正文，作为我此刻在直播平台的身份与处境。',
      module: '糖心 · 我的账号',
      what: '直播平台个人账号的昵称、金币、粉丝与开播履历。',
      guide: '涉及平台身份、粉丝量级或主播认证时与账号数据一致。',
      build: () => {
        const p = getProfile();
        const lv = hostLevelInfo(p);
        const lines = [`昵称：${p.nickname || '我'}${p.certified ? '（认证主播）' : ''}｜金币 ${p.coins}｜粉丝 ${fmtFans(p.fans || 0)}`];
        lines.push(`主播 Lv.${lv.level} ${lv.name}｜累计开播 ${p.liveCount || 0} 场｜累计收入 ${p.totalIncome || 0} 金币`);
        if ((p.intro || '').trim()) lines.push(`主播简介：${p.intro!.trim()}`);
        const body = lines.join('\n');
        if (!body.trim()) return null;
        return { body, meta: { 账号: p.nickname || '我', 等级: `Lv.${lv.level}` } };
      },
    },
    {
      id: 'friends', name: '糖心好友', kind: 'state',
      desc: '把「我」在糖心通过的好友（看播认识的网友/主播）注入正文，作为我的社交圈现状。',
      module: '糖心 · 好友',
      what: '通过看播结识的平台好友名单。',
      guide: '作为已结识的网友或主播关系，相关处自然呼应即可。',
      scope: { label: '注入哪些好友', list: () => getFriends().slice(0, 12).map(f => ({ id: f.id, label: f.name, hint: f.badge || f.status || undefined })) },
      build: (scopeIds) => {
        let list = getFriends().slice(0, 12);
        if (Array.isArray(scopeIds)) list = list.filter(f => scopeIds.includes(f.id));
        if (!list.length) return null;
        const body = list.map(f => `· ${f.name}${f.badge ? `（${f.badge}）` : ''}${f.status ? '｜' + f.status : ''}`).join('\n');
        return { body, meta: { 好友数: String(list.length) } };
      },
    },
    {
      id: 'replays', name: '最近回放', kind: 'fact',
      desc: '把最近已下播沉淀成回放的直播间（主播+标题）注入正文，反映糖心最近看过/结束的直播。',
      module: '糖心 · 回放',
      what: '近期已下播的直播回放记录。',
      guide: '作近期看播记忆与闲谈素材，属于平台表演内容。',
      build: () => {
        const list = getReplays().slice(0, 10);
        if (!list.length) return null;
        const body = list.map(r => `「${r.hostName}」《${r.title}》${r.category ? '·' + r.category : ''}`).join('\n');
        return { body, meta: { 条数: String(list.length) } };
      },
    },
  ],
});

// __MY_NEW_IMPL__
// ==================== 状态机（PC 直播站三栏：rail + 主区 + 右栏） ====================
type RailName = 'recommend' | 'live' | 'audio' | 'follow' | 'rank' | 'replay' | 'me' | 'settings';
type StageState =
  | { kind: 'browse'; rail: RailName }      // 浏览页（推荐/直播/关注/榜单/回放）
  | { kind: 'room'; roomId: string }        // 直播间（左画面右弹幕）
  | { kind: 'hostpage'; roomId: string }    // 主播资料页
  | { kind: 'me' }                          // 我的 / 主播中心
  | { kind: 'settings' };
type SheetState =
  | { kind: 'newRoom' }
  | { kind: 'gift'; roomId: string; order?: boolean }   // order=点单模式
  | { kind: 'profileEdit' }
  | { kind: 'recharge' }
  | { kind: 'bills' }
  | { kind: 'visibility' }
  | { kind: 'wbInject' }
  | { kind: 'promptList' }
  | { kind: 'prompt'; id: string }
  | { kind: 'apiPlan' }
  | { kind: 'settle'; roomId: string; data: any };       // 下播结算战报

let _stage: StageState = { kind: 'browse', rail: 'recommend' };
let _sheet: SheetState | null = null;
let _busy = false;
let _cat = '';   // 推荐页当前分类筛选（空=全部）
let _setCat = 'me';  // 设置页当前分类
let _lastRoomId = '';  // 最近进入过的直播间——离开直播间去设置页写注入时，仍能精准定位「当前/最近这场直播」

// 分类标签（推荐页顶部）：'推荐' + 内置类 + 玩家自定义类
function allCatNames(): string[] {
  return ['推荐', ...TANGXIN_BUILTIN_CATS, ...((getSettings().customCats || []).map(c => c.name))];
}

// ==================== 左侧图标轨 ====================
function railHtml(): string {
  const cur: RailName = _stage.kind === 'browse' ? _stage.rail
    : _stage.kind === 'me' ? 'me' : _stage.kind === 'settings' ? 'settings' : 'recommend';
  const reqN = getFriendReqs().length;
  const item = (name: RailName, icon: string, label: string, badge = 0) =>
    `<button class="thw-my-rail-btn${cur === name ? ' thw-my-rail-on' : ''}" data-my-rail="${name}" type="button" title="${label}">
      <span class="thw-my-rail-ico">${iconHtml(icon)}${badge > 0 ? `<span class="thw-my-rail-badge">${badge > 99 ? '99+' : badge}</span>` : ''}</span>
      <span class="thw-my-rail-lbl">${label}</span>
    </button>`;
  const p = getProfile();
  const safeRailAv = safeCssUrl(p.avatar);
  const meAv = safeRailAv
    ? `<span class="thw-my-rail-av" style="background-image:url('${safeRailAv}')"></span>`
    : `<span class="thw-my-rail-av">${esc((p.nickname || '我').slice(0, 1))}</span>`;
  return `<div class="thw-my-rail">
    <div class="thw-my-rail-brand" title="糖心">${iconHtml('fa-heart')}</div>
    <div class="thw-my-rail-grp">
      ${item('recommend', 'fa-fire', '推荐')}
      ${item('live', 'fa-video', '直播')}
      ${item('audio', 'fa-headphones', '听书')}
      ${item('follow', 'fa-heart', '关注')}
      ${item('rank', 'fa-crown', '榜单')}
      ${item('replay', 'fa-clock-rotate-left', '回放')}
    </div>
    <div class="thw-my-rail-foot">
      ${item('me', 'fa-user', '我的', reqN)}
      ${item('settings', 'fa-gear', '设置')}
      <button class="thw-my-rail-me" data-my-rail="me" title="我的">${meAv}</button>
    </div>
  </div>`;
}

// ==================== 渲染骨架 ====================
function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('tangxin', { stage: _stage, sheet: _sheet?.kind, settings: _setCat });
  root.innerHTML = `<div class="thw-app thw-my-app">
    <div class="thw-body">${railHtml()}${mainHtml()}</div>
    ${sheetHtml()}
  </div>`;
  // 直播间弹幕滚到底
  if (_stage.kind === 'room') {
    const dm = root.querySelector('.thw-my-danmus') as HTMLElement | null;
    if (dm) dm.scrollTop = dm.scrollHeight;
  }
  // wbInject sheet 绑定 picker
  if (_sheet && _sheet.kind === 'wbInject') {
    const host = root.querySelector('[data-my-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getSettings().worldbookEntryKeys || [], (keys) => updateSettings({ worldbookEntryKeys: keys }));
  }
  // 提示词编辑 sheet：绑定「绑定世界书条目」picker
  if (_sheet && _sheet.kind === 'prompt') {
    const body = root.querySelector('[data-my-sheet-body]') as HTMLElement | null;
    if (body) bindPromptWbHost(body);
  }
  // 设置→上下文与世界书：内联 picker
  if (!_sheet && _stage.kind === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-my-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getSettings().worldbookEntryKeys || [], (keys) => updateSettings({ worldbookEntryKeys: keys }));
  }
  // 分类管理里各分类绑世界书复选器
  if (!_sheet && _stage.kind === 'settings' && _setCat === 'cats') {
    const scope = root.querySelector('.thw-my-setdetail') as HTMLElement | null;
    if (scope) bindCatWbHost(scope);
  }
  // 听书·哄睡子区（原喜马拉雅原生并入糖心，无双侧边栏）
  if (_stage.kind === 'browse' && _stage.rail === 'audio') {
    const audioHost = root.querySelector('[data-my-audio-host]') as HTMLElement | null;
    if (audioHost) bindXmlyEmbeddedHost(audioHost, render);
  }
}
// 主区分发
function mainHtml(): string {
  if (_stage.kind === 'room') return roomHtml(_stage.roomId);
  if (_stage.kind === 'hostpage') return hostPageHtml(_stage.roomId);
  if (_stage.kind === 'me') return meHtml();
  if (_stage.kind === 'settings') return settingsHtml();
  if (_stage.kind === 'browse' && _stage.rail === 'audio') {
    return `<div class="thw-my-main thw-my-audio-host" data-my-audio-host style="display:flex;flex-direction:column;min-height:0;overflow:hidden">${xmlyEmbeddedHtml()}</div>`;
  }
  return browseHtml(_stage.rail);
}
function go(rail: RailName): void {
  if (rail === 'me') _stage = { kind: 'me' };
  else if (rail === 'settings') _stage = { kind: 'settings' };
  else _stage = { kind: 'browse', rail };
  _sheet = null; render();
}
function setStage(s: StageState): void { if (s.kind === 'room') _lastRoomId = s.roomId; _stage = s; _sheet = null; render(); }
function openSheet(s: SheetState): void { _sheet = s; render(); }
function closeSheet(): void { _sheet = null; render(); }

// __MY_VIEWS__
// ==================== 浏览页（PC 直播站：顶栏 + 分类标签 + 瀑布流 + 右侧栏） ====================
function topbarHtml(extraBtns = ''): string {
  const p = getProfile();
  const safeTopAv = safeCssUrl(p.avatar);
  const meAv = safeTopAv
    ? `<span class="thw-my-top-av" style="background-image:url('${safeTopAv}')"></span>`
    : `<span class="thw-my-top-av">${esc((p.nickname || '我').slice(0, 1))}</span>`;
  return `<div class="thw-my-topbar">
    <div class="thw-my-search"><span class="thw-my-search-ico">${iconHtml('fa-magnifying-glass')}</span><input type="search" class="thw-my-search-input" placeholder="找主播、直播间、分区…" data-my-search></div>
    <div class="thw-my-top-right">
      ${extraBtns}
      <button class="thw-my-coins" data-my-recharge type="button" title="充值">${iconHtml('fa-coins')} ${p.coins}</button>
      <button class="thw-my-top-me" data-my-rail="me" type="button" title="我的">${meAv}</button>
    </div>
  </div>`;
}

// 直播间卡片（瀑布流）—— 封面外框（文生图未接，外框+文字）
function roomCard(r: TangxinRoom): string {
  const fav = favorStage(r.favor);
  const safeScene = safeCssUrl(r.sceneUrl);
  const coverInner = safeScene
    ? `<span class="thw-my-card-cover" style="background-image:url('${safeScene}')"></span>`
    : `<span class="thw-my-card-cover thw-my-card-cover-frame"><span class="thw-my-card-cover-ico">${iconHtml('fa-image')}</span><span class="thw-my-card-cover-txt">${esc(r.sceneDesc ? r.sceneDesc.slice(0, 40) : r.title)}</span></span>`;
  return `<button class="thw-my-card" data-my-room="${esc(r.id)}" type="button">
    <span class="thw-my-card-coverwrap">
      ${coverInner}
      <span class="thw-my-card-live">${r.ended ? '回放' : 'LIVE'}</span>
      <span class="thw-my-card-online">${iconHtml('fa-fire')} ${fmtOnline(r.online || 0)}</span>
      ${r.isPrivate ? `<span class="thw-my-card-private">${iconHtml('fa-lock')} 私密</span>` : ''}
      ${r.isMine ? '<span class="thw-my-card-mine">我的</span>' : ''}
    </span>
    <span class="thw-my-card-body">
      <span class="thw-my-card-title">${esc(r.title)}</span>
      <span class="thw-my-card-meta">
        <span class="thw-my-card-host">${cover(r.hostName)}${esc(r.hostName)}</span>
        ${r.category ? `<span class="thw-my-card-cat">${esc(r.category)}</span>` : ''}
      </span>
      ${typeof r.favor === 'number' ? `<span class="thw-my-card-favor thw-my-favor-${fav.idx}">${iconHtml('fa-heart')} ${fav.label}</span>` : ''}
    </span>
    <span class="thw-my-card-del" data-my-room-del="${esc(r.id)}" title="关闭">${iconHtml('fa-xmark')}</span>
  </button>`;
}

function emptyBlock(sub: string): string {
  return `<div class="thw-empty thw-my-empty"><span class="thw-empty-ico">${iconHtml('fa-video')}</span><div class="thw-empty-ttl">这里还空着</div><div class="thw-empty-sub">${esc(sub)}</div></div>`;
}

// 右侧栏：我的迷你卡 + 关注的主播 + 待办
function asideHtml(): string {
  const p = getProfile();
  const rooms = getLiveRooms();
  const fo = rooms.filter(r => r.followed);
  const safeAsideAv = safeCssUrl(p.avatar);
  const meAv = safeAsideAv
    ? `<span class="thw-my-aside-av" style="background-image:url('${safeAsideAv}')"></span>`
    : `<span class="thw-my-aside-av">${esc((p.nickname || '我').slice(0, 1))}</span>`;
  const foHtml = fo.length
    ? fo.map(r => `<button class="thw-my-aside-fo" data-my-room="${esc(r.id)}" type="button">
        ${cover(r.hostName)}<span class="thw-my-aside-fo-name">${esc(r.hostName)}</span><span class="thw-my-aside-fo-live">${iconHtml('fa-fire')} 在播</span>
      </button>`).join('')
    : '<div class="thw-my-aside-empty">关注的主播开播会出现在这里</div>';
  const reqN = getFriendReqs().length;
  return `<aside class="thw-my-aside">
    <div class="thw-my-aside-card" data-my-rail="me">
      ${meAv}
      <div class="thw-my-aside-info">
        <div class="thw-my-aside-name">${esc(p.nickname || '我')}${p.certified ? ` <span class="thw-my-cert" title="认证主播">${iconHtml('fa-circle-check')}</span>` : ''}</div>
        <div class="thw-my-aside-sub">${iconHtml('fa-coins')} ${p.coins} · ${iconHtml('fa-heart')} ${fmtFans(p.fans || 0)}粉</div>
      </div>
      <button class="thw-btn thw-btn-mini" data-my-recharge type="button">充值</button>
    </div>
    <div class="thw-my-aside-sec">
      <div class="thw-my-aside-h">${iconHtml('fa-heart')} 我的关注</div>
      <div class="thw-my-aside-list">${foHtml}</div>
    </div>
    <div class="thw-my-aside-sec">
      <div class="thw-my-aside-h">${iconHtml('fa-bell')} 待办</div>
      <button class="thw-my-aside-todo" data-my-rail="me" type="button">${iconHtml('fa-user-plus')} 好友申请 <span class="thw-my-aside-badge">${reqN}</span></button>
    </div>
  </aside>`;
}

function browseHtml(rail: RailName): string {
  if (rail === 'rank') return rankPageHtml();
  if (rail === 'replay') return replayPageHtml();
  let rooms: TangxinRoom[];
  let title = '推荐';
  let icon = 'fa-fire';
  let extraBtns = '';
  if (rail === 'live') { rooms = getLiveRooms(); title = '直播中'; icon = 'fa-video'; }
  else if (rail === 'follow') { rooms = getLiveRooms().filter(r => r.followed); title = '我的关注'; icon = 'fa-heart'; }
  else {
    rooms = getLiveRooms().filter(r => !r.isMine);
    if (_cat && _cat !== '推荐') rooms = rooms.filter(r => (r.category || '').includes(_cat));
    extraBtns = `<button class="thw-btn thw-my-ghost" data-my-refresh type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-rotate')} ${(_cat && _cat !== '推荐') ? '刷新本类' : '换一批'}</button>
      <button class="thw-btn-primary" data-my-new type="button">${iconHtml('fa-plus')} 让Ta开播</button>`;
  }
  const cats = rail === 'recommend'
    ? `<div class="thw-my-cats">${allCatNames().map(c => `<button class="thw-my-cat${(_cat || '推荐') === c ? ' thw-my-cat-on' : ''}" data-my-cat="${esc(c)}" type="button">${esc(c)}</button>`).join('')}</div>`
    : '';
  const grid = rooms.length
    ? `<div class="thw-my-grid">${rooms.map(roomCard).join('')}</div>`
    : emptyBlock(rail === 'recommend' ? '点「换一批」让世界里的角色开几场直播。' : rail === 'follow' ? '进直播间点关注，喜欢的主播会出现在这里。' : '还没有直播间，去推荐页开播。');
  return `<div class="thw-my-main">
    ${topbarHtml(extraBtns)}
    <div class="thw-my-feedwrap">
      <div class="thw-my-feed">
        <div class="thw-my-feed-head"><span class="thw-my-feed-ttl">${iconHtml(icon)} ${title}</span></div>
        ${cats}
        <div class="thw-my-feed-scroll">${grid}</div>
      </div>
      ${asideHtml()}
    </div>
  </div>`;
}

// 榜单页：热门榜 / 新秀榜 / 财富榜
function rankPageHtml(): string {
  const rooms = getLiveRooms();
  const hot = rooms.slice().sort((a, b) => (b.online || 0) - (a.online || 0)).slice(0, 10);
  const wealth = rooms.slice().sort((a, b) => {
    const sa = (a.rank || []).reduce((s, e) => s + e.coins, 0);
    const sb = (b.rank || []).reduce((s, e) => s + e.coins, 0);
    return sb - sa;
  }).slice(0, 10);
  const newcomer = rooms.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 10);
  const list = (arr: TangxinRoom[], metric: (r: TangxinRoom) => string) => arr.length
    ? arr.map((r, i) => `<button class="thw-my-rankrow" data-my-room="${esc(r.id)}" type="button">
        <span class="thw-my-rankno thw-my-rankno-${i < 3 ? i + 1 : 'x'}">${i + 1}</span>
        ${cover(r.hostName)}
        <span class="thw-my-rankmid"><span class="thw-my-rankname">${esc(r.hostName)}</span><span class="thw-my-ranksub">${esc(r.title)}</span></span>
        <span class="thw-my-rankmetric">${metric(r)}</span>
      </button>`).join('')
    : '<div class="thw-my-aside-empty">暂无数据</div>';
  return `<div class="thw-my-main">
    ${topbarHtml()}
    <div class="thw-my-feedwrap">
      <div class="thw-my-feed">
        <div class="thw-my-feed-head"><span class="thw-my-feed-ttl">${iconHtml('fa-crown')} 平台榜单</span></div>
        <div class="thw-my-feed-scroll thw-my-ranks">
          <div class="thw-my-ranksec"><div class="thw-my-ranksec-h">${iconHtml('fa-fire')} 热门榜（人气）</div>${list(hot, r => `${iconHtml('fa-fire')} ${fmtOnline(r.online || 0)}`)}</div>
          <div class="thw-my-ranksec"><div class="thw-my-ranksec-h">${iconHtml('fa-gem')} 财富榜（打赏）</div>${list(wealth, r => `${iconHtml('fa-coins')} ${(r.rank || []).reduce((s, e) => s + e.coins, 0)}`)}</div>
          <div class="thw-my-ranksec"><div class="thw-my-ranksec-h">${iconHtml('fa-seedling')} 新秀榜（新开播）</div>${list(newcomer, r => `${iconHtml('fa-heart')} ${fmtFans(r.fans || 0)}粉`)}</div>
        </div>
      </div>
      ${asideHtml()}
    </div>
  </div>`;
}

// 回放页：已下播的直播间
function replayPageHtml(): string {
  const rooms = getReplays();
  const grid = rooms.length ? `<div class="thw-my-grid">${rooms.map(roomCard).join('')}</div>` : emptyBlock('下播的直播间会沉淀成回放，可重看。');
  return `<div class="thw-my-main">
    ${topbarHtml()}
    <div class="thw-my-feedwrap">
      <div class="thw-my-feed">
        <div class="thw-my-feed-head"><span class="thw-my-feed-ttl">${iconHtml('fa-clock-rotate-left')} 回放</span></div>
        <div class="thw-my-feed-scroll">${grid}</div>
      </div>
      ${asideHtml()}
    </div>
  </div>`;
}

// __MY_ROOM__
// ==================== 直播间（PC 铁律：左画面 + 右弹幕互动列） ====================
function msgRowHtml(m: TangxinRoom['msgs'][number]): string {
  if (m.kind === 'host') {
    return `<div class="thw-my-d thw-my-d-host"><span class="thw-my-d-name">${esc(m.author)}</span><span class="thw-my-d-text">${esc(m.content).replace(/\n/g, '<br>')}</span></div>`;
  }
  if (m.kind === 'gift') {
    return `<div class="thw-my-d thw-my-d-gift">${iconHtml('fa-gift')} <b>${esc(m.author)}</b> 送出 <b>${esc(m.giftName || '礼物')}</b>${m.content ? ' · ' + esc(m.content) : ''}</div>`;
  }
  if (m.kind === 'enter') {
    return `<div class="thw-my-d thw-my-d-enter${m.vip ? ' thw-my-d-vip' : ''}">${m.vip ? iconHtml('fa-crown') : iconHtml('fa-door-open')} <b>${esc(m.author)}</b> ${esc(m.content || '进入直播间')}</div>`;
  }
  if (m.kind === 'bag') {
    return `<div class="thw-my-d thw-my-d-bag">${iconHtml('fa-gift')} ${esc(m.content)}</div>`;
  }
  if (m.kind === 'pk') {
    return `<div class="thw-my-d thw-my-d-pk">${iconHtml('fa-bolt')} ${esc(m.content)}</div>`;
  }
  if (m.kind === 'sys') {
    return `<div class="thw-my-d thw-my-d-sys">${esc(m.content)}</div>`;
  }
  return `<div class="thw-my-d thw-my-d-danmu"><span class="thw-my-d-name">${esc(m.author)}：</span><span class="thw-my-d-text">${esc(m.content)}</span></div>`;
}

function roomHtml(roomId: string): string {
  const r = getRoom(roomId);
  if (!r) return browseHtml('recommend');
  const mine = !!r.isMine;
  const fav = favorStage(r.favor);
  // 左侧画面（图片外框 + 文字实况）
  const safeStage = safeCssUrl(r.sceneUrl);
  const stageBg = safeStage
    ? `<span class="thw-my-stage-img" style="background-image:url('${safeStage}')"></span>`
    : `<span class="thw-my-stage-frame"><span class="thw-my-stage-frame-ico">${iconHtml('fa-image')}</span><span class="thw-my-stage-frame-txt">${esc(r.sceneDesc || '直播画面（连文生图后端可出图，当前以文字呈现）')}</span></span>`;
  // 主播最近台词（host 类消息）浮在画面下方
  const hostLines = r.msgs.filter(m => m.kind === 'host').slice(-2);
  const hostCaption = hostLines.length
    ? `<div class="thw-my-stage-caption">${hostLines.map(m => `<div class="thw-my-stage-cap-line">${esc(m.content).replace(/\n/g, ' ')}</div>`).join('')}</div>` : '';
  // PK 比分条
  const pkBar = r.link && r.link.mode === 'pk' && r.link.active
    ? `<div class="thw-my-pkbar"><span class="thw-my-pk-me" style="flex:${Math.max(1, r.link.myScore || 1)}">${esc(r.hostName)} ${r.link.myScore || 0}</span><span class="thw-my-pk-vs">PK</span><span class="thw-my-pk-rival" style="flex:${Math.max(1, r.link.rivalScore || 1)}">${esc(r.link.name)} ${r.link.rivalScore || 0}</span></div>`
    : '';
  // 福袋条
  const bagBar = r.luckyBag && r.luckyBag.open
    ? `<div class="thw-my-bagbar">${iconHtml('fa-gift')} 福袋进行中：${esc(r.luckyBag.gift)}（门槛 ${r.luckyBag.coin} 币）
        ${r.luckyBag.joined ? '<span class="thw-my-bag-joined">已参与</span>' : `<button class="thw-btn thw-btn-mini" data-my-bag-join="${esc(r.id)}" type="button">参与</button>`}
        <button class="thw-btn thw-btn-mini" data-my-bag-open="${esc(r.id)}" type="button" ${_busy ? 'disabled' : ''}>开奖</button>
      </div>` : '';

  // 右栏弹幕/互动
  const danmu = r.msgs.length
    ? r.msgs.slice(-120).map(msgRowHtml).join('')
    : '<div class="thw-my-aside-empty">直播间刚开，发条弹幕或送个礼物热场吧。</div>';
  // 贡献榜
  const rank = Array.isArray(r.rank) ? r.rank.slice(0, 3) : [];
  const showRank = getSettings().showRealRank;
  const rankHtml = (showRank && rank.length)
    ? `<div class="thw-my-room-rank">${rank.map((e, i) => `<span class="thw-my-rrk thw-my-rrk-${i + 1}">${iconHtml('fa-crown')} ${i + 1} ${esc(e.name)} <b>${e.coins}</b></span>`).join('')}</div>`
    : '';

  // 底部操作（回放模式锁定只读，避免误送礼或二次下播）
  const ended = !!r.ended;
  const actionRow = ended
    ? `<div class="thw-my-room-acts"><span class="thw-tag">${iconHtml('fa-clock-rotate-left')} 回放归档（只读）</span></div>`
    : (mine
      ? `<div class="thw-my-room-acts">
          <button class="thw-btn thw-my-ghost" data-my-bagsend="${esc(r.id)}" type="button">${iconHtml('fa-gift')} 发福袋</button>
          <button class="thw-btn thw-my-ghost" data-my-end="${esc(r.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-circle-stop')} 下播</button>
        </div>`
      : `<div class="thw-my-room-acts">
          <button class="thw-btn thw-my-ghost" data-my-order="${esc(r.id)}" type="button">${iconHtml('fa-hand-holding-heart')} 打赏点单</button>
          <button class="thw-btn thw-my-ghost${r.fanClub?.joined ? ' thw-my-on' : ''}" data-my-fanclub="${esc(r.id)}" type="button">${iconHtml('fa-shield-heart')} ${r.fanClub?.joined ? `粉丝团 Lv.${r.fanClub.level}` : '加粉丝团'}</button>
          ${r.vipUnlocked || fav.idx >= 4 ? `<button class="thw-btn thw-my-ghost${r.link?.active ? ' thw-my-on' : ''}" data-my-link="${esc(r.id)}" type="button">${iconHtml('fa-tower-broadcast')} ${r.link?.active ? '连线中' : '上麦连线'}</button>` : ''}
        </div>`);

  return `<div class="thw-my-main thw-my-roomwrap">
    <div class="thw-my-room-stage">
      <div class="thw-my-room-top">
        <button class="thw-iconbtn" data-my-back type="button" title="返回">${iconHtml('fa-arrow-left')}</button>
        <button class="thw-my-room-host" data-my-hostpage="${esc(r.id)}" type="button">${cover(r.hostName)}<span class="thw-my-room-hostname">${esc(r.hostName)}${mine ? ' <small>（我在播）</small>' : ''}${ended ? ' <small>（回放）</small>' : ''}</span></button>
        ${mine ? '' : `<button class="thw-btn thw-btn-mini${r.followed ? ' thw-my-following' : ''}" data-my-follow="${esc(r.id)}" type="button">${r.followed ? '已关注' : '+ 关注'}</button>`}
        <span class="thw-my-room-stats">${iconHtml('fa-fire')} ${fmtOnline(r.online || 0)}${r.fans ? ` · ${iconHtml('fa-heart')} ${fmtFans(r.fans)}粉` : ''}${typeof r.favor === 'number' ? ` · <span class="thw-my-favor-${fav.idx}">${fav.label} ${Math.round(r.favor)}%</span>` : ''}</span>
        <button class="thw-iconbtn" data-my-inject="${esc(r.id)}" type="button" title="带回主聊">${iconHtml('fa-syringe')}</button>
      </div>
      <div class="thw-my-stage-screen">
        ${stageBg}
        ${pkBar}
        ${hostCaption}
        <div class="thw-my-stage-titlebar"><span class="thw-my-stage-title">${esc(r.title)}${r.isPrivate ? ' 🔒' : ''}</span>${r.notice ? `<span class="thw-my-stage-notice">${esc(r.notice)}</span>` : ''}</div>
      </div>
      ${ended ? '' : bagBar}
      ${actionRow}
      ${ended ? '' : `<div class="thw-my-inputbar">
        <input type="text" class="thw-my-input thw-input" placeholder="${mine ? '描述你这轮的表演 / 发言…' : '和主播说点什么…'}" ${_busy ? 'disabled' : ''}>
        ${mine ? '' : `<button class="thw-my-gift-btn" data-my-gift="${esc(r.id)}" type="button" title="送礼">${iconHtml('fa-gift')}</button>`}
        <button class="thw-btn-primary thw-my-send" data-my-send="${esc(r.id)}" type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-paper-plane')} 发送</button>
      </div>`}
    </div>
    <aside class="thw-my-room-side">
      <div class="thw-my-room-side-h">${iconHtml('fa-comments')} 互动区${rankHtml ? '' : ''}</div>
      ${rankHtml}
      <div class="thw-my-danmus">${danmu}</div>
    </aside>
  </div>`;
}

// ==================== 主播资料页 ====================
function hostPageHtml(roomId: string): string { return renderHostPageHtml(roomId, _busy, () => browseHtml('recommend'), topbarHtml, asideHtml); }
// __MY_ME__
// ==================== 我的 / 主播中心 ====================
function meHtml(): string {
  const p = getProfile();
  const safeMeAv = safeCssUrl(p.avatar);
  const meAv = safeMeAv
    ? `<span class="thw-my-me-av" style="background-image:url('${safeMeAv}')"></span>`
    : `<span class="thw-my-me-av">${esc((p.nickname || '我').slice(0, 1))}</span>`;
  const reqs = getFriendReqs();
  const friends = getFriends();
  const reqList = reqs.length ? reqs.map(q => `
    <div class="thw-my-fr-item">
      <span class="thw-my-fr-av">${esc((q.name || '?').slice(0, 1))}</span>
      <span class="thw-my-fr-mid"><span class="thw-my-fr-name">${esc(q.name)}${q.source ? ` <small>${esc(q.source)}</small>` : ''}</span><span class="thw-my-fr-words">${esc(q.words)}</span></span>
      <span class="thw-my-fr-ops">
        <button class="thw-btn thw-btn-mini" data-my-fr-accept="${esc(q.id)}" type="button">${iconHtml('fa-check')} 通过</button>
        <button class="thw-iconbtn" data-my-fr-reject="${esc(q.id)}" type="button" title="拒绝">${iconHtml('fa-xmark')}</button>
      </span>
    </div>`).join('') : '<div class="thw-my-aside-empty">看播互动后，陌生网友会在这里申请加你好友。</div>';
  const friendList = friends.length ? friends.map(f => `
    <div class="thw-my-fr-item">
      <span class="thw-my-fr-av">${esc((f.name || '?').slice(0, 1))}</span>
      <span class="thw-my-fr-mid"><span class="thw-my-fr-name">${esc(f.name)}${f.badge ? ` <small>${esc(f.badge)}</small>` : ''}</span><span class="thw-my-fr-words">${esc(f.status || '')}</span></span>
      <span class="thw-my-fr-ops">
        <button class="thw-iconbtn" data-my-fr-remove="${esc(f.id)}" type="button" title="删除">${iconHtml('fa-trash')}</button>
      </span>
    </div>`).join('') : '<div class="thw-my-aside-empty">通过的好友会沉淀在这里。</div>';
  const genderBtn = (g: 'female' | 'male', label: string) =>
    `<button class="thw-seg-item ${(p.gender || 'female') === g ? 'thw-seg-item-on' : ''}" data-my-gender="${g}" type="button">${label}</button>`;
  // 主播等级 + 徽章
  const lv = hostLevelInfo(p);
  const badges = getBadges(p);
  const ownedBadges = badges.filter(b => b.owned);
  const badgeWall = badges.map(b => `<span class="thw-my-badge${b.owned ? '' : ' thw-my-badge-off'}" title="${esc(b.name)}：${esc(b.desc)}${b.owned ? '' : '（未解锁）'}">
    <span class="thw-my-badge-ico">${iconHtml(b.icon)}</span><span class="thw-my-badge-nm">${esc(b.name)}</span></span>`).join('');
  const lvCard = `<div class="thw-sec thw-my-lv-card">
    <div class="thw-my-lv-top">
      <span class="thw-my-lv-badge">Lv.${lv.level}</span>
      <span class="thw-my-lv-mid"><span class="thw-my-lv-name">${esc(lv.name)}</span>
        <span class="thw-my-lv-exp">经验 ${lv.exp}${lv.level >= 10 ? '（已满级）' : ` · 距下一级还需 ${lv.next}`}</span></span>
    </div>
    <div class="thw-my-lv-bar"><span class="thw-my-lv-fill" style="width:${lv.pct}%"></span></div>
    <div class="thw-my-lv-hint">经验 = 累计开播收入 + 场次×200；多开播、多吸金即可升级解锁称号与徽章。</div>
    <div class="thw-sec-title thw-my-badge-title">${iconHtml('fa-medal')} 我的徽章 <small>已点亮 ${ownedBadges.length}/${badges.length}</small></div>
    <div class="thw-my-badge-wall">${badgeWall}</div>
  </div>`;
  return `<div class="thw-my-main">
    ${topbarHtml(`<button class="thw-btn thw-my-ghost" data-my-rail="settings" type="button">${iconHtml('fa-gear')} 设置</button>`)}
    <div class="thw-my-me-scroll">
      <div class="thw-my-me-hero">
        ${meAv}
        <div class="thw-my-me-id">
          <div class="thw-my-me-name">${esc(p.nickname || '我')}${p.certified ? ` <span class="thw-my-cert" title="认证主播">${iconHtml('fa-circle-check')}</span>` : ''} <span class="thw-my-lv-chip">Lv.${lv.level} ${esc(lv.name)}</span></div>
          <div class="thw-my-me-sub">${iconHtml('fa-coins')} ${p.coins} 金币 · ${iconHtml('fa-heart')} ${fmtFans(p.fans || 0)}粉 · ${iconHtml('fa-medal')} ${ownedBadges.length} 徽章</div>
        </div>
        <button class="thw-btn thw-btn-mini" data-my-profile-edit type="button">${iconHtml('fa-pen')} 编辑</button>
      </div>
      <div class="thw-my-me-ops">
        <button class="thw-my-me-op" data-my-recharge type="button">${iconHtml('fa-wallet')}<span>充值金币</span></button>
        <button class="thw-my-me-op" data-my-bills type="button">${iconHtml('fa-receipt')}<span>消费账单</span></button>
        <button class="thw-my-me-op" data-my-memory type="button">${iconHtml('fa-brain')}<span>记忆管理</span></button>
        <button class="thw-my-me-op" data-my-rail="settings" type="button">${iconHtml('fa-gear')}<span>糖心设置</span></button>
      </div>

      <div class="thw-sec thw-my-pv-card">
        <div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-tower-broadcast')} 主播中心</span>
          <button class="thw-btn-primary thw-btn-mini" data-my-golive type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-video')} 开始直播</button></div>
        <label class="thw-field"><span class="thw-flabel">直播昵称</span><input type="text" maxlength="20" class="thw-input thw-my-pv-nick" value="${esc(p.liveNickname || '')}" placeholder="${esc(p.nickname || '我')}（开播时显示）"></label>
        <label class="thw-field"><span class="thw-flabel">性别（决定开播默认提示词）</span><span class="thw-seg">${genderBtn('female', '女')}${genderBtn('male', '男')}</span></label>
        <label class="thw-field"><span class="thw-flabel">今日直播主题</span><input type="text" maxlength="40" class="thw-input thw-my-pv-title" value="${esc(p.liveTitle || '')}" placeholder="如：深夜陪聊 / 才艺 / 私密专场"></label>
        <label class="thw-field"><span class="thw-flabel">直播简介</span><textarea class="thw-textarea thw-my-pv-intro" rows="2" placeholder="性格、性癖、线下价位等钩子（会注入开播生成）">${esc(p.intro || '')}</textarea></label>
        <div class="thw-my-pv-stat">累计开播 ${p.liveCount || 0} 场 · 累计收入 ${iconHtml('fa-coins')} ${p.totalIncome || 0} · 主播 Lv.${lv.level} ${esc(lv.name)}${p.certified ? '' : ` · <button class="thw-btn thw-btn-mini" data-my-certify type="button">申请认证</button>`}</div>
        <div class="thw-my-form-actions"><button class="thw-btn thw-my-ghost" data-my-pv-save type="button">${iconHtml('fa-check')} 保存账号设置</button></div>
      </div>

      ${lvCard}

      <div class="thw-sec">
        <div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-user-plus')} 好友申请 <span class="thw-my-pv-badge">${reqs.length}</span></span></div>
        ${reqList}
      </div>
      <div class="thw-sec">
        <div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-users')} 好友列表 <span class="thw-my-pv-badge">${friends.length}</span></span></div>
        ${friendList}
      </div>
    </div>
  </div>`;
}

// __MY_SETTINGS__
// ==================== 设置页（左分类导航 + 右详情） ====================
const SET_CATS = normalizeScaffoldCats([
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  { id: 'auto', canon: 'auto', label: '自动触发 / 推送', icon: 'fa-bell' },
  { id: 'me', icon: 'fa-id-card', label: '资料·钱包·外观' },
  { id: 'style', icon: 'fa-wand-magic-sparkles', label: '尺度·画面·隐私' },
  { id: 'cats', icon: 'fa-layer-group', label: '分类管理 / 提示词' },
  'prompts',
  'api',
  { id: 'data', canon: 'data' },
] as ScaffoldCatDef[]);

function settingsHtml(): string {
  return scaffoldViewHtml({
    attrPrefix: 'my',
    title: '糖心设置',
    cats: SET_CATS,
    active: _setCat,
    detailHtml: settingsDetailHtml(),
    rootClass: 'thw-my-main',
    detailClass: 'thw-my-setdetail',
  });
}

function switchRow(label: string, desc: string, cls: string, checked: boolean, disabled = false): string {
  return `<label class="thw-my-toggle"><span class="thw-my-toggle-txt"><b>${label}</b><small>${desc}</small></span>
    <input type="checkbox" class="${cls}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;
}
function rangeRow(label: string, desc: string, cls: string, val: number, min = 1, max = 5, step = 1, ecoMode = false): string {
  const v = ecoMode ? normEco(val) : val;
  const txt = ecoMode ? ecoValueText(v) : String(v);
  return `<label class="thw-my-toggle"><span class="thw-my-toggle-txt"><b>${label}</b><small>${desc}</small></span>
    <span style="display:inline-flex;align-items:center;gap:6px"><input type="range" min="${min}" max="${max}" step="${step}" class="${cls}" value="${v}" style="width:130px"><b class="thw-my-range-val" style="min-width:${ecoMode ? 62 : 16}px;text-align:right">${txt}</b></span></label>`;
}

// __MY_SETDETAIL__
function settingsDetailHtml(): string {
  const s = getSettings();
  const p = getProfile();
  const wbReady = isWorldbookAvailable();
  const nWb = (s.worldbookEntryKeys || []).length;
  const nPrompts = listPromptTemplates('tangxin').length;
  if (_setCat === 'me') {
    const safePeAv = safeCssUrl(p.avatar);
    const meAv = safePeAv ? `<span class="thw-my-pe-av" style="background-image:url('${safePeAv}')"></span>` : `<span class="thw-my-pe-av">${esc((p.nickname || '我').slice(0, 1))}</span>`;
    const accents = ACCENTS.map(a => `<button class="thw-my-accent ${s.accent === a.key ? 'thw-my-accent-on' : ''}" data-my-accent="${a.key}" type="button" title="${a.label}" style="background:linear-gradient(135deg,${a.from},${a.to})"></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-id-card')} 我的资料</div>
      <div class="thw-my-pe-avrow">${meAv}<button class="thw-btn thw-btn-mini" data-my-upload="thw-my-set-avurl" type="button">${iconHtml('fa-image')} 上传头像</button></div>
      <input type="hidden" class="thw-my-set-avurl" value="${esc(p.avatar || '')}">
      <label class="thw-field"><span class="thw-flabel">昵称</span><input type="text" class="thw-input thw-my-set-nick" value="${esc(p.nickname || '')}" placeholder="你的昵称"></label>
      <label class="thw-field"><span class="thw-flabel">主播怎么称呼「我」</span><input type="text" class="thw-input thw-my-set-callme" value="${esc(p.callMe || '')}" placeholder="如：宝贝 / 哥哥 / 金主（留空=主播自由发挥）"></label>
      <div class="thw-set-hint">${iconHtml('fa-coins')} 当前余额 ${p.coins} 金币 · ${iconHtml('fa-heart')} ${fmtFans(p.fans || 0)} 粉丝</div>
      <div class="thw-my-form-actions"><button class="thw-btn-primary" data-my-set-me-save type="button">${iconHtml('fa-check')} 保存资料</button></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-wallet')} 钱包与提现</div>
      <div class="thw-set-hint">金币用于直播间送礼/点单，充值与提现自动与世界总钱包互通。当前余额 ${p.coins} 金币。</div>
      <button class="thw-btn thw-my-setrow" data-my-recharge type="button">${iconHtml('fa-coins')} 充值金币 <small>${p.firstRecharged ? '10金币=¥1' : '首充有豪礼'}</small> <span class="thw-my-setrow-arrow">${iconHtml('fa-chevron-right')}</span></button>
      <button class="thw-btn thw-my-setrow" data-my-withdraw type="button">${iconHtml('fa-money-bill-transfer')} 收益提现至世界总钱包 <small>按 10 金币 = ¥1 折算现金</small> <span class="thw-my-setrow-arrow">${iconHtml('fa-chevron-right')}</span></button>
      <button class="thw-btn thw-my-setrow" data-my-bills type="button">${iconHtml('fa-receipt')} 消费账单 <small>充值与送礼流水</small> <span class="thw-my-setrow-arrow">${iconHtml('fa-chevron-right')}</span></button>
    </div>
    <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-image')} 外观背景</div>
      <div class="thw-flabel">界面配色</div>
      <div class="thw-my-accent-row">${accents}</div>
      <button class="thw-btn thw-my-setrow" data-my-set-bg type="button">${iconHtml('fa-image')} 自定义背景图 <small>${s.bg ? '已设置（点开可更换/清除）' : '点击上传'}</small> <span class="thw-my-setrow-arrow">${iconHtml('fa-chevron-right')}</span></button>
    </div>`;
  }
  if (_setCat === 'context') {
    return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</div>
      ${switchRow('参考最近正文', '互动时把酒馆最近剧情带进上下文', 'thw-my-set-floors', s.useFloors)}
      <label class="thw-my-toggle"><span class="thw-my-toggle-txt"><b>读取楼层数</b><small>参考最近几楼正文</small></span><input type="number" min="1" class="thw-input thw-my-set-floorcount" value="${esc(String(s.floorCount))}" style="width:72px"></label>
    </div>
    <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-book')} 世界书注入</div>
      <div class="thw-set-hint">${wbReady ? `勾选任意世界书的任意条目即生效（作为上下文注入），可跨多本书混选；已选条目在上方桶外管理（当前 ${nWb} 个）。` : '世界书接口不可用。'}</div>
      <div class="thw-my-set-wbpick" data-my-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</div>
      <div class="thw-set-hint">勾选要注入的片段（默认全关），把糖心内容封套包裹后喂给酒馆正文/写入世界书。</div>
      ${injectPlanPanelHtml('tangxin')}
    </div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</div>
      <div class="thw-set-hint">每个按钮一张卡，勾选它这次产出什么、出几条，按需省 token。</div>
      ${apiPlanPanelHtml('tangxin')}
    </div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('tangxin');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-my-pl-row" data-my-prompt-edit="${esc(t.id)}" type="button">
      <span class="thw-my-pl-mid"><span class="thw-my-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ' <span class="thw-my-pl-jb">破限</span>' : ''}${isPromptOverridden(t.id) ? ' <span class="thw-my-pl-cust">已自定义</span>' : ''}</span><span class="thw-my-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-my-setrow-arrow">${iconHtml('fa-pen')}</span>
    </button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词 <small>（${nPrompts} 项 · 含破限）</small></div>
      <div class="thw-set-hint">破限词已置顶。所有 AI 生成的提示词都可编辑/恢复默认；改世界观设定请改绑定世界书，提示词保持通用。</div>
      <div class="thw-my-pl-list">${rows}</div>
    </div>`;
  }
  if (_setCat === 'memory') {
    return tangxinMemoryDataHtml();
  }
  return settingsDetailHtml2();
}
// 新建自定义分类时，给一段「糖心 直播/R18 向」的默认引导模板（套用分类名），
// 让玩家光绑一本世界书就能直接用——不必从零写提示词。玩家可在分类管理里改写或清空。
function defaultCustomCatPrompt(name: string): string {
  return `【${name}区】这是糖心直播平台的「${name}」分类（R18 向情色直播区）。本屏所有直播间都要紧扣「${name}」这个母题来构造：`
    + `主播画像、直播间标题/卖点、场景与玩法都围绕「${name}」展开，并自然融入糖心一贯的暧昧撩拨与付费表演生态（打赏点单、连麦、福利解锁）。`
    + `若本分类绑定了设定资料，务必据其设定发挥（世界观/角色/规则以绑定的设定资料为准）。`
    + `标题要有钩子、像真标题；弹幕遵循真实网名风格与当前世界观包的次元壁语态。尺度按平台「互动风格/生态浓度」设置走，整体维持直播站的表演协议（再激烈也是虚构表演）。`;
}
// __MY_SETDETAIL2__
// 糖心分类管理（内置类 + 自定义类，统一编辑每类引导提示词；自定义可增删）。
function tangxinCatManagerHtml(): string {
  const s = getSettings();
  const cps = s.catPrompts || {};
  const builtinRows = TANGXIN_BUILTIN_CATS.map(name => `
    <div class="thw-bili-catrow" data-catwrap="${escAttr(name)}">
      <div class="thw-bili-catname">${iconHtml('fa-heart')} ${esc(name)}<span class="thw-tag">内置</span></div>
      <textarea class="thw-textarea thw-input my-catprompt" data-cat-name="${escAttr(name)}" rows="2" placeholder="该分类刷新时的额外引导（留空=只按分类铁律）">${esc(cps[name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:tangxin:' + name, { name: `糖心「${name}」分类引导`, desc: '刷新本分类直播间时追加的额外引导提示词', vars: [] })}
      ${catWbBindHtml('tangxin', name)}
    </div>`).join('');
  const customRows = (s.customCats || []).map(c => `
    <div class="thw-bili-catrow" data-catwrap="${escAttr(c.name)}">
      <div class="thw-bili-catname">${iconHtml('fa-hashtag')} ${esc(c.name)}<span class="thw-tag">自定义</span>
        <button class="thw-iconbtn thw-iconbtn-danger my-catdel" data-cat-del="${escAttr(c.id)}" type="button" title="删除分类">${iconHtml('fa-trash')}</button></div>
      <textarea class="thw-textarea thw-input my-catprompt" data-cat-name="${escAttr(c.name)}" rows="2" placeholder="该分类刷新时的额外引导">${esc(cps[c.name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:tangxin:' + c.name, { name: `糖心「${c.name}」分类引导`, desc: '刷新本分类直播间时追加的额外引导提示词', vars: [] })}
      ${catWbBindHtml('tangxin', c.name)}
    </div>`).join('');
  return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-layer-group')} 分类管理 / 每分类提示词</div>
    <div class="thw-set-hint">给每个分类单独写「这个区刷新时要什么」，注入该分类的生成（推荐页随机不受影响）。自定义分类会出现在推荐页分类栏。改设定不改主提示词。内置 6 个 R18 向分类已带默认引导，可改写。</div>
    <div class="thw-my-cataddrow">
      <input type="text" class="thw-input my-catadd-name" placeholder="新分类名（如：调教反差）" maxlength="8">
      <button class="thw-btn-primary" data-my-catadd type="button">${iconHtml('fa-plus')} 添加分类</button>
    </div>
    ${customRows}
    <div class="thw-set-hint" style="margin-top:10px">内置分类（也可写引导）：</div>
    ${builtinRows}
  </div>`;
}
function settingsDetailHtml2(): string {
  const s = getSettings();
  const imgReady = isImageBackendReady();
  if (_setCat === 'style') {
    return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-wand-magic-sparkles')} 互动风格 / 尺度</div>
      <div class="thw-set-hint">这些设定会注入每次生成，决定弹幕与主播的尺度、节奏与攻略难度。玩家自由把控。</div>
      ${rangeRow('弹幕露骨度', '1 极克制 → 5 极致露骨', 'thw-my-set-spicy', s.danmuSpicy)}
      ${rangeRow('主播主动撩你', '1 几乎不撩 → 5 高频热烈', 'thw-my-set-flirt', s.hostFlirt)}
      ${rangeRow('好感攻略难度', '1 很易涨 → 5 铁石心肠', 'thw-my-set-difficulty', s.favorDifficulty)}
      ${switchRow('允许 NTR / 极端题材', '关闭后回避 NTR / 敌对等极端题材', 'thw-my-set-ntr', s.allowNtr)}
    </div>
    <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-fire')} 生态浓度</div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对推荐直播、实况互动、打赏点单、连麦 PK 与自己开播全部实时生效。</div>
      ${rangeRow('色情度', '低=偏清水含蓄 · 高=全程直白露骨拉满', 'thw-my-set-erotic', s.ecoErotic ?? 55, 0, 100, 5, true)}
      ${rangeRow('肉欲度', '低=克制朴素 · 高=身材媚态与诱惑张力拉满', 'thw-my-set-carnal', s.ecoCarnal ?? 55, 0, 100, 5, true)}
      ${rangeRow('日常度', '低=直奔情色高能 · 高=烟火日常与才艺闲聊主导', 'thw-my-set-daily', s.ecoDaily ?? 45, 0, 100, 5, true)}
    </div>
    <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-film')} 画面出图</div>
      ${switchRow('直播画面出图', '连 comfyui 时生成直播画面，否则文字外框占位', 'thw-my-set-video', s.videoEnabled)}
      ${switchRow('封面也出图', '推荐瀑布流封面尝试出图（无后端则外框占位）', 'thw-my-set-cover', s.coverImage)}
      <div class="thw-set-hint">${imgReady ? '已检测到文生图后端。' : '未配置文生图后端，画面将以文字/外框占位（不阻塞互动）。'}</div>
    </div>
    <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-user-shield')} 隐私</div>
      ${switchRow('公开我的打赏记录', '关闭后我的送礼不进公开榜单显示', 'thw-my-set-showgifts', s.showMyGifts)}
      ${switchRow('接收陌生好友申请', '关闭后看播不再产生陌生网友好友申请', 'thw-my-set-acceptfr', s.acceptFriendReqs)}
      ${switchRow('显示真实贡献榜', '关闭后直播间隐藏贡献榜', 'thw-my-set-showrank', s.showRealRank)}
    </div>`;
  }
  if (_setCat === 'cats') {
    return tangxinCatManagerHtml();
  }
  if (_setCat === 'auto') {
    return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-bolt')} 楼层自动触发</div>
      ${switchRow('启用自动触发', '正文每推进设定楼数，自动刷新', 'thw-my-set-auto', s.autoEnabled)}
      <label class="thw-my-toggle"><span class="thw-my-toggle-txt"><b>每隔 N 楼（仅启用时生效）</b><small>楼层＝AI生成楼与玩家楼共同计数（即正文总消息数），非仅AI楼</small></span><input type="number" min="1" class="thw-input thw-my-set-interval" value="${esc(String(s.autoInterval))}" style="width:72px"></label>
    </div>`;
  }
  // data（合并记忆与同步）
  return tangxinMemoryDataHtml();
}
// 记忆与同步 + 数据管理合并
function tangxinMemoryDataHtml(): string {
  return `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-brain')} 记忆与同步</div>
    <button class="thw-btn thw-my-setrow" data-my-set-memory type="button">${iconHtml('fa-brain')} 记忆管理 <small>查看/编辑各直播间记忆沉淀</small> <span class="thw-my-setrow-arrow">${iconHtml('fa-chevron-right')}</span></button>
  </div>
  <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-sliders')} 本 app 记忆总结设置</div>
    ${appMemPanelHtml('tangxin')}
  </div>
  <div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-database')} 数据管理</div>
    <button class="thw-btn thw-my-setrow" data-my-set-clearrooms type="button">${iconHtml('fa-broom')} 清空全部直播间 <small>保留资料与设置</small> <span class="thw-my-setrow-arrow">${iconHtml('fa-chevron-right')}</span></button>
    <button class="thw-btn thw-my-setrow thw-my-setrow-danger" data-my-set-clearall type="button">${iconHtml('fa-trash')} 彻底清空糖心数据 <small>直播间+资料+设置全部恢复默认</small> <span class="thw-my-setrow-arrow">${iconHtml('fa-chevron-right')}</span></button>
  </div>`;
}
function sheetHtml(): string { return renderTangxinSheetHtml(_sheet, _busy); }
// __MY_AI__
// ==================== AI 生成 ====================
function recentHistory(r: TangxinRoom, n = 8): string {
  const last = r.msgs.slice(-n);
  if (!last.length) return '（直播刚开始）';
  return last.map(m => {
    if (m.kind === 'host') return `主播：${m.content}`;
    if (m.kind === 'gift') return `${m.author} 送出 ${m.giftName}`;
    if (m.kind === 'sys') return m.content;
    return `${m.author}：${m.content}`;
  }).join('\n');
}
// 注入尾巴：风格 + 称呼 + 世界时钟（统一拼到 system）
function injTail(): string { return styleDirective() + callMeDirective() + worldClockDirective(); }
// 解析直播间主播绑定的角色档案 id（hostRef 形如 'contact:<id>' 或裸 id）。
function roomContactId(r: TangxinRoom): string | undefined {
  if (!r.hostRef) return undefined;
  const c = getContacts().find(x => 'contact:' + x.id === r.hostRef || x.id === r.hostRef);
  return c?.id;
}
function hostPersona(r: TangxinRoom): string {
  const c = r.hostRef ? getContacts().find(x => 'contact:' + x.id === r.hostRef || x.id === r.hostRef) : undefined;
  let base = c?.persona || '（无详细设定，按昵称与场景合理发挥。）';
  // 记忆池：该主播若绑定了角色档案，注入其跨 app 记忆池（角色经历），使直播延续 ta 在别处的经历。
  if (c && !c.isUser) {
    try { const pool = charPoolContext(c.id); if (pool) base += '\n\n【这位主播的过往经历（跨平台，保持连贯）】\n' + pool; } catch (e) { void e; }
  }
  return base;
}

function applyAiResult(roomId: string, host: string, out: string): void {
  const obj = parseLooseJson(out);
  const r = getRoom(roomId);
  if (!r) return;
  const hostLines = obj && Array.isArray(obj.host) ? obj.host : (obj?.host ? [obj.host] : []);
  hostLines.forEach((line: any) => {
    const c = String(line).trim();
    if (c) addMsg(roomId, { kind: 'host', author: host, content: c, isAi: true });
  });
  const danmu = obj && Array.isArray(obj.danmu) ? obj.danmu : [];
  if (isFeatureOn('tangxin', 'danmu')) danmu.forEach((d: any) => {
    const author = (d?.author || '观众').toString().trim();
    const content = (d?.content || '').toString().trim();
    if (content) addMsg(roomId, { kind: 'danmu', author, content, isAi: true });
  });
  // 结构化动作已由 chatGenerate 的中央契约校验；当结果只包含 scene/sceneDesc
  // 或合法空数组时，不得把序列化 JSON 当作主播台词写进聊天记录。
  // PK 比分变化
  if (r.link && r.link.mode === 'pk' && (Number.isFinite(Number(obj?.myDelta)) || Number.isFinite(Number(obj?.rivalDelta)))) {
    const link = { ...r.link, myScore: (r.link.myScore || 0) + (Number(obj?.myDelta) || 0), rivalScore: (r.link.rivalScore || 0) + (Number(obj?.rivalDelta) || 0) };
    setLink(roomId, link);
  }
  // 好感度结算（0-100）——受「好感度结算」开关约束
  if (isFeatureOn('tangxin', 'favor')) {
    const favorRaw = obj?.favor;
    const favor = typeof favorRaw === 'number' ? favorRaw : parseFloat(String(favorRaw ?? ''));
    if (Number.isFinite(favor)) updateRoom(roomId, { favor: Math.max(0, Math.min(100, favor)) });
  }
  // 好友申请——同时受隐私「接受好友申请」与 API「好友申请」开关约束
  if (getSettings().acceptFriendReqs && isFeatureOn('tangxin', 'friendReq')) harvestFriendReqs(obj, host);
  const scene = (obj?.scene || '').toString().trim();
  const sceneDesc = (obj?.sceneDesc || '').toString().trim();
  if (scene || sceneDesc) { updateRoom(roomId, { ...(scene ? { scene } : {}), ...(sceneDesc ? { sceneDesc } : {}) }); if (scene) void renderScene(roomId, scene); }
  // 同步到角色卡主世界书（正文可读）——受「同步世界书」开关约束
  const hostText = hostLines.map((x: any) => String(x).trim()).filter(Boolean).join(' ');
  if (isFeatureOn('tangxin', 'syncWb') && (hostText || scene || sceneDesc)) {
    void runMemorySync({
      appId: 'tangxin', appName: '糖心', memType: '直播实况', memKey: 'tangxin:room:' + roomId,
      title: r.hostName || host,
      content: `【糖心直播·${r.hostName || host}】${r.title || ''}\n${sceneDesc ? sceneDesc + '\n' : ''}${hostText}`.trim(),
      injectId: 'th_world_tangxin_' + roomId,
    });
  }
}

function harvestFriendReqs(obj: any, sourceHost?: string): void {
  const arr = obj && Array.isArray(obj.friendReqs) ? obj.friendReqs : [];
  if (!arr.length) return;
  const reqs = arr.map((q: any) => ({
    name: (q?.name || '').toString().trim(),
    words: (q?.words || q?.word || '想加你好友~').toString().trim(),
    hiddenBg: (q?.hiddenBg || q?.bg || '').toString().trim() || undefined,
    source: sourceHost ? `${sourceHost}的直播间` : '直播间申请',
  })).filter((q: any) => q.name);
  const n = addFriendReqs(reqs);
  if (n) { toast('info', `收到 ${n} 条新的好友申请`); try { (window as any).__th_world_app__?.refreshWorldUnread?.(); } catch (e) { void e; } }   // 新申请即时刷新红点
}

async function renderScene(roomId: string, tags: string): Promise<void> {
  try {
    if (!getSettings().videoEnabled || !isImageBackendReady()) return;
    const r = await tryGenImage(tags);
    if (r && r.url) {
      updateRoom(roomId, { sceneUrl: r.url });
      if (_stage.kind === 'room' && _stage.roomId === roomId) render();
    }
  } catch (e) { void e; }
}

function fillPromptVars(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : m));
}

async function openLive(room: TangxinRoom): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'host')) { toast('warning', '「主播实况」已在 API 设置中关闭'); return; }
  _busy = true; render();
  try {
    const system = fillPromptVars(getPromptText('tangxin.open'), {
      rule: TANGXIN_PLATFORM_RULE,
      host: room.hostName,
      persona: hostPersona(room),
      title: room.title,
      notice: room.notice || '（无特别设定）',
      worldBlock: worldInfoBlock(),
    }) + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请开场。', shouldStream: false, promptId: 'tangxin.open', qualityBlocks: QUALITY_DIALOGUE });
    applyAiResult(room.id, room.hostName, out);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] openLive failed', e); toast('error', '开场生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}

function rankBlock(r: TangxinRoom): string {
  const rank = Array.isArray(r.rank) ? r.rank.slice(0, 3) : [];
  if (!rank.length) return '（暂无打榜数据）';
  return rank.map((e, i) => `第${i + 1}名 ${e.name} ${e.coins}金币`).join('；');
}

async function interact(roomId: string, userAction: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'host')) { toast('warning', '「主播实况」已在 API 设置中关闭'); return; }
  const r = getRoom(roomId);
  if (!r) return;
  _busy = true; render();
  try {
    const system = fillPromptVars(getPromptText('tangxin.live'), {
      rule: TANGXIN_PLATFORM_RULE,
      host: r.hostName,
      persona: hostPersona(r),
      notice: r.notice || '（无特别设定）',
      rank: rankBlock(r),
      history: recentHistory(r),
      userAction,
      danmuCount: String(isFeatureOn('tangxin', 'danmu') ? planCount('tangxin', 'danmuCount') : 0),
      worldBlock: worldInfoBlock(),
    }) + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请回应。', shouldStream: false, promptId: 'tangxin.live', qualityBlocks: QUALITY_DIALOGUE });
    applyAiResult(roomId, r.hostName, out);
    // 记忆池：该主播绑定角色档案时，把这次直播间互动轻记一条进 ta 的记忆池（跨 app 共享）。
    try { const cid = roomContactId(r); if (cid) noteToPool(cid, r.hostName, 'tangxin', '糖心', `主播「${r.hostName}」在直播间与观众「我」互动，玩家发弹幕/操作：${userAction}`); } catch (e) { void e; }
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] interact failed', e); toast('error', '互动生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}

// 打赏点单：把点单内容喂给 AI 即时演绎
async function orderPerform(roomId: string, orderText: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'order')) { toast('warning', '「打赏点单」已在 API 设置中关闭'); return; }
  const r = getRoom(roomId);
  if (!r) return;
  _busy = true; render();
  try {
    const system = fillPromptVars(getPromptText('tangxin.order'), {
      rule: TANGXIN_PLATFORM_RULE,
      host: r.hostName,
      persona: hostPersona(r),
      history: recentHistory(r),
      order: orderText,
      worldBlock: worldInfoBlock(),
    }) + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请兑现点单。', shouldStream: false, promptId: 'tangxin.order', qualityBlocks: QUALITY_DIALOGUE });
    applyAiResult(roomId, r.hostName, out);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] orderPerform failed', e); toast('error', '点单生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}

// 连麦 / PK
async function linkInteract(roomId: string, userAction: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'link')) { toast('warning', '「连麦/PK」已在 API 设置中关闭'); return; }
  const r = getRoom(roomId);
  if (!r || !r.link) return;
  _busy = true; render();
  try {
    const system = fillPromptVars(getPromptText('tangxin.link'), {
      rule: TANGXIN_PLATFORM_RULE,
      host: r.hostName,
      persona: hostPersona(r),
      mode: r.link.mode,
      rival: r.link.name,
      history: recentHistory(r),
      userAction,
      worldBlock: worldInfoBlock(),
    }) + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请续写连线。', shouldStream: false, promptId: 'tangxin.link', qualityBlocks: QUALITY_DIALOGUE });
    applyAiResult(roomId, r.hostName, out);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] linkInteract failed', e); toast('error', '连线生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}

// 福袋开奖
async function openLuckyBag(roomId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'luckyBag')) { toast('warning', '「福袋开奖」已在 API 设置中关闭'); return; }
  const r = getRoom(roomId);
  if (!r || !r.luckyBag) return;
  _busy = true; render();
  try {
    const system = fillPromptVars(getPromptText('tangxin.luckybag'), {
      rule: TANGXIN_PLATFORM_RULE,
      host: r.hostName,
      bag: r.luckyBag.gift,
      joined: r.luckyBag.joined ? '是' : '否',
      worldBlock: worldInfoBlock(),
    }) + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请开奖。', shouldStream: false, promptId: 'tangxin.luckybag' });
    const obj = parseLooseJson(out);
    const winner = (obj?.winner || '').toString().trim();
    if (!winner) throw Error('福袋生成结果缺少 winner');
    addMsg(roomId, { kind: 'bag', author: '', content: `福袋开奖：${r.luckyBag.gift} → 恭喜 ${winner || '神秘观众'}！`, isAi: true });
    (Array.isArray(obj?.host) ? obj.host : []).forEach((l: any) => { const c = String(l).trim(); if (c) addMsg(roomId, { kind: 'host', author: r.hostName, content: c, isAi: true }); });
    if (isFeatureOn('tangxin', 'danmu')) (Array.isArray(obj?.danmu) ? obj.danmu : []).forEach((d: any) => { const c = (d?.content || '').toString().trim(); if (c) addMsg(roomId, { kind: 'danmu', author: (d?.author || '观众').toString().trim(), content: c, isAi: true }); });
    setLuckyBag(roomId, { ...r.luckyBag, open: false, winner });
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] openLuckyBag failed', e); toast('error', '开奖生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}

// 主播主页档案生成
async function genHostProfile(roomId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'hostProfile')) { toast('warning', '「主播主页」已在 API 设置中关闭'); return; }
  const r = getRoom(roomId);
  if (!r) return;
  _busy = true; render();
  try {
    const system = fillPromptVars(getPromptText('tangxin.hostprofile'), {
      rule: TANGXIN_PLATFORM_RULE,
      host: r.hostName,
      persona: hostPersona(r),
      worldBlock: worldInfoBlock(),
    }) + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请生成主播档案。', shouldStream: false, promptId: 'tangxin.hostprofile' });
    const obj = parseLooseJson(out);
    if (obj) {
      setHostProfile(roomId, {
        age: (obj.age || '').toString().trim() || undefined,
        height: (obj.height || '').toString().trim() || undefined,
        figure: (obj.figure || '').toString().trim() || undefined,
        tags: Array.isArray(obj.tags) ? obj.tags.map((t: any) => String(t).trim()).filter(Boolean) : undefined,
        priceList: (obj.priceList || '').toString().trim() || undefined,
        bio: (obj.bio || '').toString().trim() || undefined,
        history: (obj.history || '').toString().trim() || undefined,
      });
      toast('success', '主播档案已生成');
    } else { toast('error', '档案解析失败，请重试'); }
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] genHostProfile failed', e); toast('error', '档案生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}

// 推荐页「换一批」（支持按分类只刷该类 + 覆盖/增量）
async function genRecommend(count = planCount('tangxin', 'recommendCount'), opts: { cat?: string; mode?: 'incremental' | 'overwrite' } = {}): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('tangxin', 'recommend')) { toast('warning', '「推荐直播间」已在 API 设置中关闭'); return false; }
  const cat = (opts.cat && opts.cat !== '推荐') ? opts.cat : '';
  _busy = true; render();
  try {
    const cs = getContacts().filter(c => !c.isUser);
    const cast = cs.length ? cs.slice(0, 12).map(c => `● ${c.name}${c.persona ? '：' + c.persona.slice(0, 50) : ''}`).join('\n') : '（暂无具名角色，可自行合理虚构主播）';
    const prev = getLiveRooms().filter(r => !r.isPrivate).slice(0, 12).map(r => `${r.hostName}｜${r.title}`);
    const avoid = prev.length ? `【上一轮推荐页内容，必须避开重复】\n${prev.join('\n')}\n请生成全新一轮：不要复用以上主播昵称、直播标题、核心题材或相近包装。` : '';
    // 分类铁律（点分类=只出该类；推荐=全分类随机）。带玩家为该类写的引导提示词。
    const catPrompts = getSettings().catPrompts || {};
    // 该分类绑定的世界书条目（如设定来源）→ 拼进分类铁律一并喂给生成
    let catWb = '';
    if (cat) { try { catWb = await buildCatWbContext('tangxin', cat); } catch (e) { void e; } }
    const catRule = cat
      ? `\n\n【分类铁律】当前在「${cat}」分类，本屏所有直播间 **必须全部属于「${cat}」分类**，category 字段统一填「${cat}」，别混入别的分类。${catPrompts[cat] ? '\n· 本分类额外要求（玩家设定）：' + catPrompts[cat] : ''}${catWb ? `\n【「${cat}」绑定的设定来源（务必据此发挥）】\n${catWb}` : ''}`
      : '\n\n【分类铁律】当前是「推荐」首页，分类要尽量错开（才艺/ASMR/角色扮演/调教SM/人妻熟女/制服诱惑/双修慾仙…），让推荐页五花八门。';
    const system = fillPromptVars(getPromptText('tangxin.recommend'), {
      rule: TANGXIN_PLATFORM_RULE,
      cast,
      worldBlock: worldInfoBlock() || '（无特别的世界信息）',
      count: String(count),
      avoid,
    }) + catRule + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请生成推荐直播间。', shouldStream: false, promptId: 'tangxin.recommend' });
    const arr = parseLooseJson(out);
    const candidates = Array.isArray(arr) ? arr.slice(0, count + 2).filter((it: any) => it && typeof it === 'object' && String(it.host || '').trim() && String(it.title || '').trim()) : [];
    if (candidates.length) {
      if (opts.mode === 'overwrite') clearRecommendRooms(cat || undefined);
      let made = 0;
      candidates.forEach((it: any) => {
        const host = (it?.host || '').toString().trim();
        const title = (it?.title || '').toString().trim();
        if (!host || !title) return;
        const ref = cs.find(c => c.name === host);
        const onlineNum = parseFloat(String(it?.online || '').replace(/[^\d.]/g, ''));
        const onlineMul = /w|万/i.test(String(it?.online || '')) ? 10000 : (/k|千/i.test(String(it?.online || '')) ? 1000 : 1);
        const tag = (it?.tag || '').toString().trim();
        const room = createRoom({
          hostName: host, hostRef: ref ? 'contact:' + ref.id : undefined, title,
          // 分类刷新时锁死分类名，防 AI 跑偏导致过滤后看不到
          category: cat || (it?.category || '').toString().trim() || undefined,
          tags: tag ? [tag] : undefined,
          notice: (it?.notice || '').toString().trim() || undefined,
          online: Number.isFinite(onlineNum) && onlineNum > 0 ? Math.round(onlineNum * onlineMul) : undefined,
          scene: (it?.scene || '').toString().trim() || undefined,
          sceneDesc: (it?.sceneDesc || '').toString().trim() || undefined,
        });
        made++;
        if (room.scene && getSettings().coverImage) void renderScene(room.id, room.scene);
      });
      return made > 0;
    }
    toast('error', '没有生成有效直播间');
    return false;
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return false; console.error('[tangxin] genRecommend failed', e); toast('error', '推荐生成失败，请检查 API 设置'); return false;
  } finally { _busy = false; render(); }
}

// 刷新入口：弹「增量 / 覆盖」选择，按当前分类刷新。
async function refreshRecommend(): Promise<void> {
  if (_busy) return;
  const cat = (_cat && _cat !== '推荐') ? _cat : '';
  const scopeLabel = cat ? `「${cat}」分类` : '推荐首页';
  const mode = await thChoose({
    title: '换一批直播间',
    message: `要怎么刷新${scopeLabel}？`,
    options: [
      { value: 'incremental', label: '增量刷新', desc: '保留现有直播间，再开几场新的', primary: true },
      { value: 'overwrite', label: '覆盖刷新', desc: cat ? `清掉「${cat}」分类的路人直播间后重开（保留我开的/已关注的）` : '清掉路人直播间后重开（保留我开的/已关注的）' },
    ],
  });
  if (!mode) return;
  void genRecommend(planCount('tangxin', 'recommendCount'), { cat, mode: mode as 'incremental' | 'overwrite' });
}

// 用户自己开播
async function startMyLive(isPrivate: boolean): Promise<void> {
  if (_busy) return;
  const p = getProfile();
  const host = (p.liveNickname || p.nickname || '我').trim();
  const title = (p.liveTitle || '').trim() || `${host}的直播间`;
  const room = createRoom({ hostName: host, title, isMine: true, isPrivate, followed: false, notice: p.intro || '', fans: p.fans || 0 });
  updateProfile({ liveCount: (p.liveCount || 0) + 1 });
  syncHostLevel();
  addMsg(room.id, { kind: 'sys', author: '', content: isPrivate ? '你开启了私密直播' : '你开播了' });
  setStage({ kind: 'room', roomId: room.id });
  await runMyLive(room.id, '（开场）正式开播，跟进来的观众打个招呼、报今天的主题。');
}

async function runMyLive(roomId: string, userAction: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'host')) { toast('warning', '「主播实况」已在 API 设置中关闭'); return; }
  const r = getRoom(roomId);
  if (!r) return;
  const p = getProfile();
  _busy = true; render();
  try {
    const system = fillPromptVars(getPromptText('tangxin.userlive'), {
      rule: TANGXIN_PLATFORM_RULE,
      nickname: r.hostName,
      title: r.title,
      intro: p.intro || '（无特别简介，按昵称合理发挥）',
      fans: fmtFans(r.fans || 0),
      isPrivate: r.isPrivate ? '是（私密直播，省略评论区）' : '否（公开）',
      history: recentHistory(r),
      userAction,
      danmuCount: String(isFeatureOn('tangxin', 'danmu') ? planCount('tangxin', 'danmuCount') : 0),
      worldBlock: worldInfoBlock(),
    }) + injTail();
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请生成本轮直播数据。', shouldStream: false, promptId: 'tangxin.userlive', qualityBlocks: QUALITY_DIALOGUE });
    applyUserLiveResult(roomId, out);
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] runMyLive failed', e); toast('error', '直播生成失败，请检查 API 设置');
  } finally { _busy = false; render(); }
}

function applyUserLiveResult(roomId: string, out: string): void {
  const obj = parseLooseJson(out);
  const r = getRoom(roomId);
  if (!r) return;
  const patch: any = {};
  const onlineNum = parseFloat(String(obj?.online || '').replace(/[^\d.]/g, ''));
  if (Number.isFinite(onlineNum) && onlineNum > 0) {
    const mul = /w|万/i.test(String(obj?.online)) ? 10000 : (/k|千/i.test(String(obj?.online)) ? 1000 : 1);
    patch.online = Math.round(onlineNum * mul);
    patch.peakOnline = Math.max(r.peakOnline || 0, patch.online);
  }
  if (Number.isFinite(Number(obj?.fansNow))) patch.fans = Number(obj.fansNow);
  if (Object.keys(patch).length) updateRoom(roomId, patch);
  if (isFeatureOn('tangxin', 'gifts')) (Array.isArray(obj?.gifts) ? obj.gifts : []).forEach((g: any) => {
    const name = (g?.name || '观众').toString().trim();
    const gift = (g?.gift || g?.content || '礼物').toString().trim();
    if (gift) addMsg(roomId, { kind: 'gift', author: name, content: '', giftName: gift, isAi: true });
  });
  const live = (obj?.live || '').toString().trim();
  if (live) addMsg(roomId, { kind: 'host', author: r.hostName, content: live, isAi: true });
  if (isFeatureOn('tangxin', 'danmu')) (Array.isArray(obj?.comments) ? obj.comments : []).forEach((d: any) => {
    const author = (d?.author || '观众').toString().trim();
    const content = (d?.content || '').toString().trim();
    if (content) addMsg(roomId, { kind: 'danmu', author, content, isAi: true });
  });
  if (getSettings().acceptFriendReqs && isFeatureOn('tangxin', 'friendReq')) harvestFriendReqs(obj);
  const scene = (obj?.scene || '').toString().trim();
  const sceneDesc = (obj?.sceneDesc || '').toString().trim();
  if (scene || sceneDesc) { updateRoom(roomId, { ...(scene ? { scene } : {}), ...(sceneDesc ? { sceneDesc } : {}) }); if (scene) void renderScene(roomId, scene); }
}

// 下播结算
async function endMyLive(roomId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('tangxin', 'settle')) { toast('warning', '「下播结算」已在 API 设置中关闭'); return; }
  const r = getRoom(roomId);
  if (!r) return;
  _busy = true; render();
  try {
    const p = getProfile();
    const system = fillPromptVars(getPromptText('tangxin.settle'), {
      rule: TANGXIN_PLATFORM_RULE,
      nickname: r.hostName,
      title: r.title,
      history: recentHistory(r, 16),
      fans: fmtFans(r.fans || 0),
    });
    const out = await chatGenerate({ system: system + await buildWbInject(), jailbreak: tangxinJailbreak(), user: '请生成下播战报。', shouldStream: false, promptId: 'tangxin.settle' });
    const obj = parseLooseJson(out);
    const income = Number(obj?.income);
    const newFans = Number(obj?.newFans);
    if (!obj || typeof obj !== 'object' || typeof obj.income !== 'number' || typeof obj.newFans !== 'number' || !Number.isFinite(income) || !Number.isFinite(newFans)) throw Error('下播战报缺少有效 income/newFans');
    updateProfile({ totalIncome: (p.totalIncome || 0) + income, fans: (r.fans || 0) + newFans });
    if (income > 0) {
      addCoins(income, false);
      addBill('recharge', income, `下播直播收益入账（${r.title}）`);
    }
    const lvBefore = (p.hostLevel || 1);
    const lvAfter = syncHostLevel();
    if (lvAfter > lvBefore) toast('success', `主播等级提升至 Lv.${lvAfter}！`);
    updateRoom(roomId, { income, fans: (r.fans || 0) + newFans });
    endRoom(roomId);
    openSheet({ kind: 'settle', roomId, data: obj });
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[tangxin] endMyLive failed', e); toast('error', '结算生成失败，直播仍在进行，可重试');
  } finally { _busy = false; render(); }
}

// 楼层自动触发
function maybeAutoGen(): void {
  if (!shouldAutoTrigger('tangxin')) return;   // 全局急停
  const s = getSettings();
  if (!s.autoEnabled) return;
  try {
    const cur = getTavernFloorCount();
    if (cur - (s.lastFloor || 0) >= s.autoInterval) {
      void genRecommend(6).then(ok => { if (ok) updateSettings({ lastFloor: cur }); });
    }
  } catch (e) { void e; }
}

// __MY_EVENTS__
// ==================== 事件委托 ====================
function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._myBound) return;
  (root as any)._myBound = true;

  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement | null;
    if (!t || !t.hasAttribute('data-my-search')) return;
    const q = t.value.trim().toLowerCase();
    root.querySelectorAll<HTMLElement>('.thw-my-card').forEach(card => {
      const hay = (card.textContent || '').toLowerCase();
      card.style.display = !q || hay.includes(q) ? '' : 'none';
    });
  });

  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t || t.closest('[data-my-audio-host]')) return;
    if (_sheet && onSheetClick(t, ev)) return;
    // API 利用面板（设置内联）：reset 按钮 / feature 复选框。bindApiPlanPanel 处理后需重渲染反映状态。
    if (!_sheet && t.closest('[data-apiplan-app]')) {
      const reset = t.closest('[data-apiplan-reset]');
      if (bindApiPlanPanel({ target: t } as unknown as Event)) { if (reset) render(); return; }
    }
    // 世界书写入设置（折叠在注入面板里的 wb-sync 子面板）：恢复默认 / 管理条目
    if (!_sheet && t.closest('[data-wbsync-app]')) { if (bindWbSyncPanel({ target: t } as unknown as Event)) return; }
    // 注入片段面板（设置内联）：预览 / 立即同步
    if (!_sheet && t.closest('[data-inj-app]')) { if (bindInjectPlanPanel({ target: t } as unknown as Event)) return; }
    // 本 app 记忆总结设置面板（设置内联）
    if (!_sheet && t.closest('[data-amem-app]')) { if (bindAppMemPanel({ target: t } as unknown as Event)) return; }
    // 分类提示词的 AI 重写（写回本分类 textarea 并落库）
    if (!_sheet) {
      const catWrap = t.closest('[data-catwrap]') as HTMLElement | null;
      if (catWrap) {
        const ta = catWrap.querySelector('.my-catprompt') as HTMLTextAreaElement | null;
        if (ta && bindAiPromptEditor({ target: t } as unknown as Event, () => ta.value, (text) => { ta.value = text; const nm = ta.getAttribute('data-cat-name') || ''; if (nm) { const cps = { ...(getSettings().catPrompts || {}) }; if (text.trim()) cps[nm] = text; else delete cps[nm]; updateSettings({ catPrompts: cps }); } })) return;
      }
    }

    // rail 导航
    const rail = t.closest('[data-my-rail]') as HTMLElement | null;
    if (rail) { go((rail.getAttribute('data-my-rail') || 'recommend') as RailName); return; }
    // 设置分类（统一 settings-scaffold）
    if (scaffoldHandleNav(t, {
      attrPrefix: 'my',
      root: rootEl(),
      getActive: () => _setCat,
      setActive: (id) => { _setCat = id; },
      renderDetail: () => settingsDetailHtml(),
      rebind: (detail) => {
        if (_setCat === 'context' && isWorldbookAvailable()) {
          const host = detail.querySelector('[data-my-wbpick-host]') as HTMLElement | null;
          if (host) bindWbPicker(host, () => getSettings().worldbookEntryKeys || [], (keys) => updateSettings({ worldbookEntryKeys: keys }));
        }
        if (_setCat === 'cats') bindCatWbHost(detail);
      },
    })) return;
    // 分类管理：添加/删除自定义分类
    if (t.closest('[data-my-catadd]')) {
      const inp = rootEl()?.querySelector('.my-catadd-name') as HTMLInputElement | null;
      const name = (inp?.value || '').trim();
      if (!name) { toast('info', '先填分类名'); return; }
      const cur = getSettings().customCats || [];
      if ([...TANGXIN_BUILTIN_CATS, '推荐', ...cur.map(c => c.name)].includes(name)) { toast('info', '已有同名分类'); return; }
      updateSettings({ customCats: [...cur, { id: 'tc_' + Date.now().toString(36), name }] });
      // 新分类自带一段糖心 R18 向默认引导，玩家绑世界书即可用（仅当该名未设过提示词时填默认）。
      const cps = { ...(getSettings().catPrompts || {}) };
      if (!cps[name]) { cps[name] = defaultCustomCatPrompt(name); updateSettings({ catPrompts: cps }); }
      render(); toast('success', `已添加分类「${name}」`); return;
    }
    const catDel = t.closest('[data-cat-del]') as HTMLElement | null;
    if (catDel) {
      const id = catDel.getAttribute('data-cat-del') || '';
      const cur = getSettings().customCats || [];
      const gone = cur.find(c => c.id === id);
      updateSettings({ customCats: cur.filter(c => c.id !== id) });
      if (gone) { const cps = { ...(getSettings().catPrompts || {}) }; delete cps[gone.name]; updateSettings({ catPrompts: cps }); }
      render(); toast('success', '已删除分类'); return;
    }
    // 推荐分类筛选
    const cat = t.closest('[data-my-cat]') as HTMLElement | null;
    if (cat) { _cat = cat.getAttribute('data-my-cat') || ''; render(); return; }
    if (t.closest('[data-my-back]')) { setStage({ kind: 'browse', rail: 'recommend' }); return; }
    // 把这场直播加入注入暂存夹
    const injectBtn = t.closest('[data-my-inject]') as HTMLElement | null;
    if (injectBtn) {
      const r = getRoom(injectBtn.getAttribute('data-my-inject') || '');
      if (r) {
        const cap = (r.msgs || []).filter(m => m.kind === 'host' || m.kind === 'danmu').slice(-4).map(m => `${m.author}：${m.content}`).join('\n');
        addToStash('tangxin', `糖心直播·${r.hostName}`, `${r.hostName} 正在直播：${r.title}${typeof r.favor === 'number' ? `（好感${Math.round(r.favor)}%）` : ''}${r.sceneDesc ? '\n画面：' + r.sceneDesc : ''}${cap ? '\n' + cap : ''}`);
        toast('success', backfeedToastText(r.hostName));
      }
      return;
    }

    if (t.closest('[data-my-refresh]')) { void refreshRecommend(); return; }
    if (t.closest('[data-my-new]')) { openSheet({ kind: 'newRoom' }); return; }
    if (t.closest('[data-my-profile-edit]')) { openSheet({ kind: 'profileEdit' }); return; }
    if (t.closest('[data-my-recharge]')) { openSheet({ kind: 'recharge' }); return; }
    if (t.closest('[data-my-withdraw]')) {
      const p = getProfile();
      if (p.coins < 10) { toast('warning', '金币不足 10，暂不可提现'); return; }
      void thPrompt({ title: '糖心金币提现', message: `当前可用 ${p.coins} 金币（10 金币 = ¥1），输入要提现的金币数：`, value: String(Math.min(p.coins, 1000)) }).then(raw => {
        if (raw == null) return;
        const n = Math.floor(Number(raw));
        if (!Number.isFinite(n) || n < 10) { toast('warning', '最少提现 10 金币'); return; }
        if (spendCoins(n) < 0) { toast('warning', '金币余额不足'); return; }
        const res = withdrawTangxinCoinsToCash(n);
        addBill('gift', -n, `提现 ${n} 金币 → 世界总钱包 +¥${res.cash.toFixed(2)}`);
        toast('success', `已提现 ¥${res.cash.toFixed(2)} 至世界总钱包（当前余额 ¥${res.balance.toFixed(2)}）`);
        render();
      });
      return;
    }
    if (t.closest('[data-my-bills]')) { openSheet({ kind: 'bills' }); return; }

    // 主播中心
    const gender = t.closest('[data-my-gender]') as HTMLElement | null;
    if (gender) { updateProfile({ gender: (gender.getAttribute('data-my-gender') as 'female' | 'male') || 'female' }); render(); return; }
    if (t.closest('[data-my-pv-save]')) { saveBroadcasterProfile(); return; }
    if (t.closest('[data-my-golive]')) { saveBroadcasterProfile(true); openSheet({ kind: 'visibility' }); return; }
    if (t.closest('[data-my-certify]')) { updateProfile({ certified: true }); toast('success', '已通过主播认证'); render(); return; }

    // 好友申请 / 列表
    const frAccept = t.closest('[data-my-fr-accept]') as HTMLElement | null;
    if (frAccept) {
      const f = acceptFriendReq(frAccept.getAttribute('data-my-fr-accept') || '');
      if (f) {
        try {
          (window as any).__th_world_wechat__?.pushExternalContact?.({
            sourceRef: 'tangxin:friend:' + f.id,
            name: f.name,
            persona: f.hiddenBg || '在糖心直播认识并通过的好友',
            relation: '糖心好友',
            greeting: f.status || '刚在糖心通过你的好友申请啦，以后在微信也能聊～',
          });
        } catch { /* ignore */ }
        toast('success', `已通过「${f.name}」并同步至微信好友`);
      }
      render(); return;
    }
    const frReject = t.closest('[data-my-fr-reject]') as HTMLElement | null;
    if (frReject) { rejectFriendReq(frReject.getAttribute('data-my-fr-reject') || ''); render(); return; }
    const frRemove = t.closest('[data-my-fr-remove]') as HTMLElement | null;
    if (frRemove) { void onRemoveFriend(frRemove.getAttribute('data-my-fr-remove') || ''); return; }

    // 设置项入口
    if (t.closest('[data-my-memory]') || t.closest('[data-my-set-memory]')) {
      const r = getLiveRooms()[0] || getRooms()[0];
      if (r) openSessionMemory('tangxin:' + r.id); else toast('info', '还没有直播间记忆');
      return;
    }
    if (t.closest('[data-my-set-prompts]')) { openSheet({ kind: 'promptList' }); return; }
    if (t.closest('[data-my-set-wbinject]')) { openSheet({ kind: 'wbInject' }); return; }
    if (t.closest('[data-my-set-apiplan]')) { openSheet({ kind: 'apiPlan' }); return; }
    if (t.closest('[data-my-set-bg]')) { void onUploadBg(); return; }
    if (t.closest('[data-my-set-me-save]')) { saveMeProfile(); return; }
    if (t.closest('[data-my-set-clearrooms]')) { void onClearRooms(); return; }
    if (t.closest('[data-my-set-clearall]')) { void onClearAll(); return; }
    // 提示词编辑（设置内）
    const pe = t.closest('[data-my-prompt-edit]') as HTMLElement | null;
    if (pe) { openSheet({ kind: 'prompt', id: pe.getAttribute('data-my-prompt-edit') || '' }); return; }
    // 配色
    const accent = t.closest('[data-my-accent]') as HTMLElement | null;
    if (accent) { updateSettings({ accent: accent.getAttribute('data-my-accent') || 'pink' }); applyTangxinTheme(); render(); return; }
    // 通用上传
    const upBtn = t.closest('[data-my-upload]') as HTMLElement | null;
    if (upBtn) { void onUploadTo(upBtn.getAttribute('data-my-upload') || ''); return; }

    // 直播间卡片 / 删除
    const roomDel = t.closest('[data-my-room-del]') as HTMLElement | null;
    if (roomDel) { ev.stopPropagation(); void onRoomDel(roomDel.getAttribute('data-my-room-del') || ''); return; }
    const room = t.closest('[data-my-room]') as HTMLElement | null;
    if (room) { setStage({ kind: 'room', roomId: room.getAttribute('data-my-room') || '' }); return; }
    const hostpage = t.closest('[data-my-hostpage]') as HTMLElement | null;
    if (hostpage) { setStage({ kind: 'hostpage', roomId: hostpage.getAttribute('data-my-hostpage') || '' }); return; }
    const hpGen = t.closest('[data-my-hp-gen]') as HTMLElement | null;
    if (hpGen) { void genHostProfile(hpGen.getAttribute('data-my-hp-gen') || ''); return; }

    const follow = t.closest('[data-my-follow]') as HTMLElement | null;
    if (follow) { toggleFollow(follow.getAttribute('data-my-follow') || ''); render(); return; }

    // 直播间内：送礼 / 点单 / 福袋 / 连麦 / 粉丝团 / 下播
    const giftBtn = t.closest('[data-my-gift]') as HTMLElement | null;
    if (giftBtn) { openSheet({ kind: 'gift', roomId: giftBtn.getAttribute('data-my-gift') || '' }); return; }
    const orderBtn = t.closest('[data-my-order]') as HTMLElement | null;
    if (orderBtn) { openSheet({ kind: 'gift', roomId: orderBtn.getAttribute('data-my-order') || '', order: true }); return; }
    const bagJoin = t.closest('[data-my-bag-join]') as HTMLElement | null;
    if (bagJoin) { void onBagJoin(bagJoin.getAttribute('data-my-bag-join') || ''); return; }
    const bagOpen = t.closest('[data-my-bag-open]') as HTMLElement | null;
    if (bagOpen) { void openLuckyBag(bagOpen.getAttribute('data-my-bag-open') || ''); return; }
    const bagSend = t.closest('[data-my-bagsend]') as HTMLElement | null;
    if (bagSend) { void onBagSend(bagSend.getAttribute('data-my-bagsend') || ''); return; }
    const linkBtn = t.closest('[data-my-link]') as HTMLElement | null;
    if (linkBtn) { void onLinkToggle(linkBtn.getAttribute('data-my-link') || ''); return; }
    const fanBtn = t.closest('[data-my-fanclub]') as HTMLElement | null;
    if (fanBtn) { onJoinFanClub(fanBtn.getAttribute('data-my-fanclub') || ''); return; }
    const endBtn = t.closest('[data-my-end]') as HTMLElement | null;
    if (endBtn) { void endMyLive(endBtn.getAttribute('data-my-end') || ''); return; }

    const send = t.closest('[data-my-send]') as HTMLElement | null;
    if (send) { onSend(send.getAttribute('data-my-send') || ''); return; }
  });

  // 回车发送（保护中文输入法 IME 组字）
  root.addEventListener('keydown', (ev) => {
    const ke = ev as KeyboardEvent;
    if (ke.isComposing || ke.keyCode === 229) return;
    const t = ev.target as HTMLElement;
    if (t && t.classList.contains('thw-my-input') && ke.key === 'Enter') {
      ev.preventDefault();
      const sendBtn = rootEl()?.querySelector('[data-my-send]') as HTMLElement | null;
      sendBtn?.click();
    }
  });

  // 设置项即时保存（拖动滑块时立即更新数字、180ms 防抖落库；change 时立即落库）
  let sliderSaveTimer = 0;
  let pendingSliderTarget: HTMLElement | null = null;
  const flushSliderSave = () => {
    if (sliderSaveTimer) { window.clearTimeout(sliderSaveTimer); sliderSaveTimer = 0; }
    if (pendingSliderTarget) {
      const target = pendingSliderTarget;
      pendingSliderTarget = null;
      onChange({ target } as unknown as Event);
    }
  };
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement | null;
    if (t?.closest('[data-my-audio-host]')) return;
    flushSliderSave(); onChange(ev);
  });
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t?.closest('[data-my-audio-host]')) return;
    const isEco = t && (t.classList.contains('thw-my-set-erotic') || t.classList.contains('thw-my-set-carnal') || t.classList.contains('thw-my-set-daily'));
    if (t && (t.classList.contains('thw-my-set-spicy') || t.classList.contains('thw-my-set-flirt') || t.classList.contains('thw-my-set-difficulty') || isEco)) {
      const valEl = t.closest('.thw-my-toggle')?.querySelector('.thw-my-range-val') as HTMLElement | null;
      if (valEl) valEl.textContent = isEco ? ecoValueText(normEco(t.value)) : t.value;
      if (pendingSliderTarget && pendingSliderTarget !== t) flushSliderSave();
      pendingSliderTarget = t;
      if (sliderSaveTimer) window.clearTimeout(sliderSaveTimer);
      sliderSaveTimer = window.setTimeout(flushSliderSave, 180);
    }
  });
}

function onSend(roomId: string): void {
  if (_busy) { toast('info', '正在互动中，请稍候'); return; }
  const input = rootEl()?.querySelector('.thw-my-input') as HTMLInputElement | null;
  const text = (input?.value || '').trim();
  if (!text) return;
  const r = getRoom(roomId);
  if (r?.ended) { toast('warning', '该直播已下播归档为回放，不可继续发言'); return; }
  if (input) input.value = '';
  if (r?.isMine) {
    addMsg(roomId, { kind: 'host', author: r.hostName, content: text });
    void runMyLive(roomId, `主播这轮的表演/发言：「${text}」`);
  } else if (r?.link?.active && (r.link.mode === 'mic' || r.link.mode === 'pk')) {
    addMsg(roomId, { kind: 'danmu', author: getProfile().nickname || '我', content: text });
    void linkInteract(roomId, r.link.mode === 'pk' ? `PK 对战中我发弹幕助威：「${text}」` : `连线中我说：「${text}」`);
  } else {
    addMsg(roomId, { kind: 'danmu', author: getProfile().nickname || '我', content: text });
    void interact(roomId, `发了一条弹幕：「${text}」`);
  }
}

// __MY_EVENTS2__
// 设置即时保存
function onChange(ev: Event): void {
  const t = ev.target as HTMLElement;
  if (!t) return;
  const cb = (t as HTMLInputElement);
  if (t.classList.contains('thw-my-set-floors')) updateSettings({ useFloors: cb.checked });
  else if (t.classList.contains('thw-my-set-floorcount')) { const n = parseInt(cb.value, 10); if (Number.isFinite(n) && n >= 1) updateSettings({ floorCount: n }); }
  else if (t.classList.contains('thw-my-set-video')) updateSettings({ videoEnabled: cb.checked });
  else if (t.classList.contains('thw-my-set-cover')) updateSettings({ coverImage: cb.checked });
  else if (t.classList.contains('thw-my-set-auto')) updateSettings({ autoEnabled: cb.checked });
  else if (t.classList.contains('thw-my-set-interval')) { const n = parseInt(cb.value, 10); if (Number.isFinite(n) && n >= 1) updateSettings({ autoInterval: n }); }
  // 隐私
  else if (t.classList.contains('thw-my-set-showgifts')) updateSettings({ showMyGifts: cb.checked });
  else if (t.classList.contains('thw-my-set-acceptfr')) updateSettings({ acceptFriendReqs: cb.checked });
  else if (t.classList.contains('thw-my-set-showrank')) { updateSettings({ showRealRank: cb.checked }); if (_stage.kind === 'room') render(); }
  // 风格 / 尺度
  else if (t.classList.contains('thw-my-set-spicy')) updateSettings({ danmuSpicy: parseInt(cb.value, 10) || 3 });
  else if (t.classList.contains('thw-my-set-flirt')) updateSettings({ hostFlirt: parseInt(cb.value, 10) || 3 });
  else if (t.classList.contains('thw-my-set-difficulty')) updateSettings({ favorDifficulty: parseInt(cb.value, 10) || 3 });
  else if (t.classList.contains('thw-my-set-ntr')) updateSettings({ allowNtr: cb.checked });
  else if (t.classList.contains('thw-my-set-erotic')) updateSettings({ ecoErotic: normEco(cb.value, 55) });
  else if (t.classList.contains('thw-my-set-carnal')) updateSettings({ ecoCarnal: normEco(cb.value, 55) });
  else if (t.classList.contains('thw-my-set-daily')) updateSettings({ ecoDaily: normEco(cb.value, 45) });
  // 分类引导提示词：按分类名索引，textarea 变更时落库
  else if (t.classList.contains('my-catprompt')) {
    const name = t.getAttribute('data-cat-name') || '';
    if (name) { const cps = { ...(getSettings().catPrompts || {}) }; const val = (t as HTMLTextAreaElement).value.trim(); if (val) cps[name] = val; else delete cps[name]; updateSettings({ catPrompts: cps }); }
  }
  // API 利用面板（设置内联 或 sheet 内）：数字项即时落库
  if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev); }
  // 世界书写入设置（折叠在注入面板里的 wb-sync 子面板）：select/number 改值即存
  if (!_sheet && t.closest('[data-wbsync-app]')) { bindWbSyncPanelChange(ev); }
  // 注入片段面板（设置内联）：开关 / 方式即时落库
  if (!_sheet && t.closest('[data-inj-app]')) { bindInjectPlanPanelChange(ev); }
  // 本 app 记忆总结设置面板（设置内联）：开关 / 数字即时落库
  if (!_sheet && t.closest('[data-amem-app]')) { bindAppMemPanel(ev); }
}

function onSheetClick(t: HTMLElement, e: Event): boolean {
  // 关闭：① 点遮罩本身（body 之外的空白）② 点 head 上的关闭按钮。
  // 注意：遮罩本身带 data-my-sheet-close，是 body 的祖先；若用 closest('[data-my-sheet-close]')
  // 判定会命中遮罩、导致点输入框/复选框也误关（闪退根因）。故改为：mask 仅当 target 即 mask 时关闭；
  // 其余只认「关闭按钮」(BUTTON)。对齐微信/微博。
  if (t.classList?.contains('thw-my-sheet-mask') && !t.closest('[data-my-sheet-body]')) { closeSheet(); return true; }
  const closeBtn = t.closest('[data-my-sheet-close]') as HTMLElement | null;
  if (closeBtn && closeBtn.tagName === 'BUTTON') { closeSheet(); return true; }
  if (!_sheet) return false;
  if (_sheet.kind === 'apiPlan') { if (bindApiPlanPanel({ target: t } as unknown as Event)) return true; }

  const upBtn = t.closest('[data-my-upload]') as HTMLElement | null;
  if (upBtn) { void onUploadTo(upBtn.getAttribute('data-my-upload') || ''); return true; }

  if (_sheet.kind === 'newRoom' && t.closest('[data-my-nr-create]')) {
    const hostId = qs<HTMLSelectElement>('.thw-my-nr-host')?.value || '';
    const c = getContacts().find(x => x.id === hostId);
    if (!c) { toast('info', '请先在联系人中心添加角色'); return true; }
    const title = (qs<HTMLInputElement>('.thw-my-nr-title')?.value || '').trim() || `${c.name}的直播间`;
    const notice = (qs<HTMLTextAreaElement>('.thw-my-nr-notice')?.value || '').trim();
    if (qs<HTMLInputElement>('.thw-my-nr-floors')) updateSettings({ useFloors: !!qs<HTMLInputElement>('.thw-my-nr-floors')!.checked });
    const room = createRoom({ hostName: c.name, hostRef: 'contact:' + c.id, title, notice });
    addMsg(room.id, { kind: 'sys', author: '', content: `「${c.name}」开播了` });
    // 跨应用日历联动：记录开播排期
    try {
      const calApi = (window as any).__th_world_cal__;
      const clk = (window as any).__th_world_clock__?.getWorldClock?.();
      if (typeof calApi?.calPushEvent === 'function' && clk) {
        const dk = `${String(Math.max(1, clk.year || 1)).padStart(4, '0')}-${String(clk.month || 1).padStart(2, '0')}-${String(clk.day || 1).padStart(2, '0')}`;
        calApi.calPushEvent({ dateKey: dk, title: `糖心直播：${c.name}《${title.slice(0, 18)}》`, type: 'daily', sourceApp: 'tangxin', sourceLabel: '糖心', note: notice || `${c.name} 的直播间` });
      }
    } catch (e) { void e; }
    setStage({ kind: 'room', roomId: room.id });
    void openLive(room);
    return true;
  }

  const giftPick = t.closest('[data-my-gift-pick]') as HTMLElement | null;
  if (giftPick && _sheet.kind === 'gift') {
    const gift = giftPick.getAttribute('data-my-gift-pick') || '礼物';
    const coin = giftCoin(gift);
    const roomId = _sheet.roomId;
    const isOrder = !!_sheet.order;
    const orderText = isOrder ? (qs<HTMLInputElement>('.thw-my-order-text')?.value || '').trim() : '';
    const roomNow = getRoom(roomId);
    if (!roomNow || roomNow.ended) { toast('warning', '直播间已下播，无法打赏'); return true; }
    if (_busy) { toast('info', '正在互动中，请稍候再打赏'); return true; }
    if (isOrder && !orderText) { toast('warning', '请填写点单内容'); return true; }
    const isLinkActive = !isOrder && !!roomNow.link?.active && (roomNow.link.mode === 'mic' || roomNow.link.mode === 'pk');
    const needFeat = isOrder ? 'order' : isLinkActive ? 'link' : 'host';
    if (!isFeatureOn('tangxin', needFeat)) { toast('warning', `「${isOrder ? '点单演出' : isLinkActive ? '连麦/PK' : '直播互动'}」已在 API 设置中关闭`); return true; }
    if (spendCoins(coin) < 0) { toast('warning', `金币不足（需 ${coin}），去充值`); return true; }
    addBill('gift', -coin, `${gift}×1${isOrder ? '（点单）' : ''} 给 ${getRoom(roomId)?.hostName || '主播'}`);
    addMsg(roomId, { kind: 'gift', author: getProfile().nickname || '我', content: isOrder ? `点单：${orderText}` : '', giftName: gift });
    if (getSettings().showMyGifts) addGiftToRank(roomId, getProfile().nickname || '我', coin);
    if (bumpRoomGiftTotal(roomId, coin)) toast('success', '累计打赏达标，解锁私密连线房');
    closeSheet();
    if (isOrder) void orderPerform(roomId, `${orderText}（打赏「${gift}」价值 ${coin} 金币${coin >= 1000 ? '，大额点单，全场瞩目' : ''}）`);
    else if (isLinkActive) void linkInteract(roomId, `${roomNow.link!.mode === 'pk' ? 'PK 对战中' : '连麦中'}送出了礼物「${gift}」（价值 ${coin} 金币${coin >= 1000 ? '，这是个贵重大礼，全场瞩目' : ''}）`);
    else void interact(roomId, `送出了礼物「${gift}」（价值 ${coin} 金币${coin >= 1000 ? '，这是个贵重大礼，全场瞩目' : ''}）`);
    return true;
  }

  if (_sheet.kind === 'profileEdit' && t.closest('[data-my-pe-save]')) {
    const nick = (qs<HTMLInputElement>('.thw-my-pe-nick')?.value || '').trim() || '我';
    const avatar = (qs<HTMLInputElement>('.thw-my-pe-avurl')?.value || '').trim();
    updateProfile({ nickname: nick, avatar: avatar || undefined });
    toast('success', '已保存资料'); closeSheet(); return true;
  }

  const rechargePick = t.closest('[data-my-recharge-pick]') as HTMLElement | null;
  if (rechargePick && _sheet.kind === 'recharge') { doRecharge(parseInt(rechargePick.getAttribute('data-my-recharge-pick') || '0', 10)); return true; }
  if (_sheet.kind === 'recharge' && t.closest('[data-my-recharge-custom]')) {
    const n = parseInt((qs<HTMLInputElement>('.thw-my-recharge-amt')?.value || '0'), 10);
    if (!Number.isFinite(n) || n <= 0) { toast('warning', '请输入正确的金币数'); return true; }
    doRecharge(n); return true;
  }

  const vis = t.closest('[data-my-vis]') as HTMLElement | null;
  if (vis && _sheet.kind === 'visibility') {
    const priv = vis.getAttribute('data-my-vis') === 'private';
    closeSheet();
    void startMyLive(priv);
    return true;
  }

  if (_sheet.kind === 'wbInject' && t.closest('[data-my-wbi-save]')) {
    toast('success', `已选 ${(getSettings().worldbookEntryKeys || []).length} 个条目`); closeSheet(); return true;
  }

  if (_sheet.kind === 'promptList') {
    const editBtn = t.closest('[data-my-pl-edit]') as HTMLElement | null;
    if (editBtn) { openSheet({ kind: 'prompt', id: editBtn.getAttribute('data-my-pl-edit') || '' }); return true; }
  }
  if (_sheet.kind === 'prompt') {
    const _peTa = qs<HTMLTextAreaElement>('.thw-my-prompt-text');
    if (_peTa && bindAiPromptEditor(e, () => _peTa.value, (text) => { _peTa.value = text; })) return true;
    const saveBtn = t.closest('[data-my-prompt-save]') as HTMLElement | null;
    if (saveBtn) {
      const id = saveBtn.getAttribute('data-my-prompt-save') || '';
      const text = (qs<HTMLTextAreaElement>('.thw-my-prompt-text')?.value || '').trim();
      if (!text.trim()) { toast('warning', '提示词不能为空；需要默认内容时请点恢复默认'); return true; } setPromptOverride(id, text); toast('success', '已保存提示词'); closeSheet(); return true;
    }
    const resetBtn = t.closest('[data-my-prompt-reset]') as HTMLElement | null;
    if (resetBtn) {
      const id = resetBtn.getAttribute('data-my-prompt-reset') || '';
      if (!confirmPromptDraftDiscard(rootEl(), id, '.thw-my-prompt-text')) return true; resetPrompt(id); toast('success', '已恢复默认'); openSheet({ kind: 'prompt', id }); return true;
    }
  }
  return false;
}

function doRecharge(n: number): void {
  if (!Number.isFinite(n) || n <= 0) return;
  const p = getProfile();
  const isFirst = !p.firstRecharged;
  const bonus = isFirst ? 1314 : 0;
  const bal = addCoins(n + bonus, true, n);
  if (bal < 0) {
    toast('warning', `世界总钱包现金余额不足（兑换 ${n} 金币需 ¥${Math.ceil(n / 10)}），请先充值总钱包`);
    return;
  }
  if (isFirst) updateProfile({ firstRecharged: true });
  addBill('recharge', n + bonus, `充值 ${n}${bonus ? ` + 首充豪礼 ${bonus}` : ''} 金币（世界总钱包兑换）`);
  toast('success', `充值成功${bonus ? `（含首充豪礼 ${bonus}）` : ''}，余额 ${bal}`);
  closeSheet();
}

// 直播间动作
async function onRoomDel(id: string): Promise<void> {
  const r = getRoom(id);
  if (r && await thConfirm({ title: '关闭直播间', message: `关闭「${r.hostName}」的直播间？`, danger: true, confirmText: '关闭' })) { deleteRoom(id); render(); }
}
async function onBagJoin(roomId: string): Promise<void> {
  const r = getRoom(roomId);
  if (!r || !r.luckyBag || !r.luckyBag.open || r.luckyBag.joined) return;
  if (spendCoins(r.luckyBag.coin) < 0) { toast('warning', `金币不足（需 ${r.luckyBag.coin}）`); return; }
  addBill('gift', -r.luckyBag.coin, `参与福袋：${r.luckyBag.gift}`);
  setLuckyBag(roomId, { ...r.luckyBag, joined: true });
  toast('success', '已参与福袋，等待开奖'); render();
}
async function onBagSend(roomId: string): Promise<void> {
  const gift = await thPrompt({ title: '发福袋', message: '福袋奖品（填写要送出的奖品）：', value: '神秘大奖' });
  if (gift == null) return;
  setLuckyBag(roomId, { gift: gift.trim() || '神秘大奖', coin: 10, joined: false, open: true });
  addMsg(roomId, { kind: 'bag', author: '', content: `你发了一个福袋：${gift.trim() || '神秘大奖'}（门槛 10 币）` });
  render();
}
async function onLinkToggle(roomId: string): Promise<void> {
  const r = getRoom(roomId);
  if (!r) return;
  if (r.link?.active) {
    // PK 结束时结算胜负（按双方比分），播报战果
    if (r.link.mode === 'pk') {
      const my = r.link.myScore || 0; const rival = r.link.rivalScore || 0;
      const verdict = my > rival ? `「${r.hostName}」以 ${my}:${rival} 赢下这场 PK！` : my < rival ? `「${r.hostName}」以 ${my}:${rival} 惜败于「${r.link.name}」。` : `${my}:${rival} 打平，握手言和。`;
      addMsg(roomId, { kind: 'pk', author: '', content: `PK 结算：${verdict}` });
    }
    setLink(roomId, undefined); addMsg(roomId, { kind: 'sys', author: '', content: '连线已结束' }); render(); return;
  }
  // 连麦/PK 两种子模式都要可达，让玩家选。
  const mode = await thChoose({
    title: '发起连线',
    message: '上麦私密连线，还是和另一位主播 PK 对战？',
    options: [
      { value: 'mic', label: '上麦连线', desc: '主播把镜头切到与你的私密一对一连线', primary: true },
      { value: 'pk', label: 'PK 对战', desc: '主播与另一位主播连线 PK，粉丝刷礼物助攻拉分' },
    ],
  });
  if (!mode) return;
  if (mode === 'pk') {
    const rival = (await thPrompt({ title: 'PK 对手', message: '对战的另一位主播叫什么？', placeholder: '留空＝主播随机匹配一位对手' }) || '').trim() || '神秘主播';
    setLink(roomId, { name: rival, mode: 'pk', active: true, myScore: 0, rivalScore: 0 });
    addMsg(roomId, { kind: 'pk', author: '', content: `「${r.hostName}」对战「${rival}」PK 开始！` });
    render();
    void linkInteract(roomId, `（PK 对战开始）主播「${r.hostName}」连线对手「${rival}」，双方各凭本事拉粉刷分，开场先互相喊话拉票。`);
    return;
  }
  setLink(roomId, { name: getProfile().nickname || '我', mode: 'mic', active: true });
  addMsg(roomId, { kind: 'pk', author: '', content: `主播邀请「${getProfile().nickname || '我'}」上麦连线` });
  render();
  void linkInteract(roomId, '（上麦连线开始）主播把镜头切到与我的私密连线。');
}
function onJoinFanClub(roomId: string): void {
  const fc = joinFanClub(roomId);
  if (fc) toast('success', `已加入粉丝团 Lv.${fc.level}：${fc.title}`);
  render();
}

// 清空
async function onClearRooms(): Promise<void> {
  if (await thConfirm({ title: '清空直播间', message: '清空全部直播间？（保留资料与设置）', danger: true, confirmText: '清空' })) { clearRooms(); toast('success', '已清空直播间'); render(); }
}
async function onClearAll(): Promise<void> {
  if (await thConfirm({ title: '彻底清空', message: '彻底清空糖心数据？直播间、资料、设置全部恢复默认，不可恢复。', danger: true, confirmText: '清空' })) { clearAllData(); applyTangxinTheme(); go('recommend'); toast('success', '已彻底清空'); }
}
async function onRemoveFriend(id: string): Promise<void> {
  if (await thConfirm({ title: '删除好友', message: '删除该好友？', danger: true, confirmText: '删除' })) { removeFriend(id); render(); }
}

// 上传
async function onUploadTo(cls: string): Promise<void> {
  if (!cls) return;
  const url = await pickImageFile();
  if (!url) return;
  const el = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null;
  if (el) el.value = url;
  const av = rootEl()?.querySelector('.thw-my-pe-av') as HTMLElement | null;
  const safeUrl = safeCssUrl(url);
  if (av && safeUrl) { av.style.backgroundImage = `url('${safeUrl}')`; av.textContent = ''; }
  toast('success', '图片已选好，记得保存');
}
async function onUploadBg(): Promise<void> {
  const url = await pickImageFile();
  if (url == null) {
    if (getSettings().bg && await thConfirm({ title: '清除背景', message: '清除当前自定义背景？', confirmText: '清除' })) { updateSettings({ bg: '' }); applyTangxinTheme(); render(); }
    return;
  }
  updateSettings({ bg: url }); applyTangxinTheme(); render(); toast('success', '背景已更新');
}

// 保存「我的资料」（设置页）
function saveMeProfile(): void {
  const nick = (rootEl()?.querySelector('.thw-my-set-nick') as HTMLInputElement | null)?.value?.trim() || '我';
  const callMe = (rootEl()?.querySelector('.thw-my-set-callme') as HTMLInputElement | null)?.value?.trim() || '';
  const avatar = (rootEl()?.querySelector('.thw-my-set-avurl') as HTMLInputElement | null)?.value?.trim() || '';
  updateProfile({ nickname: nick, callMe, avatar: avatar || undefined });
  toast('success', '已保存资料'); render();
}

// 保存主播资料（主播中心）
function saveBroadcasterProfile(silent = false): void {
  const liveNickname = (rootEl()?.querySelector('.thw-my-pv-nick') as HTMLInputElement | null)?.value?.trim() || '';
  const liveTitle = (rootEl()?.querySelector('.thw-my-pv-title') as HTMLInputElement | null)?.value?.trim() || '';
  const intro = (rootEl()?.querySelector('.thw-my-pv-intro') as HTMLTextAreaElement | null)?.value?.trim() || '';
  updateProfile({ liveNickname, liveTitle, intro });
  if (!silent) { toast('success', '已保存账号设置'); render(); }
}

// __MY_ENTRY__
// ==================== 入口 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-heart')} 糖心`, phoneShellHtml({ rid: RID, appClass: 'th-my' }), {
    maxWidth: MY_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  applyTangxinTheme();
  bindRoot();
  render();
}

export function openTangxin(): void {
  _stage = { kind: 'browse', rail: 'recommend' }; _sheet = null; _cat = ''; _setCat = 'me';
  openApp();
  maybeAutoGen();
}
export function openTangxinAudio(): void {
  _stage = { kind: 'browse', rail: 'audio' }; _sheet = null; _cat = '';
  openApp();
}
export function openTangxinForHost(hostName: string, privateMode = true): void {
  const name = String(hostName || '').trim();
  const existing = name ? getRooms().find(r => !r.ended && r.hostName === name) : undefined;
  if (existing) {
    _stage = { kind: 'room', roomId: existing.id };
    _lastRoomId = existing.id;
  } else if (name) {
    const matched = getContacts().find(c => !c.isUser && c.name === name);
    const created = createRoom({
      hostName: name,
      hostRef: matched ? `contact:${matched.id}` : undefined,
      title: privateMode ? `${name}的私密连线间` : `${name}的直播间`,
      notice: privateMode ? '从微信蜜语直连进入的私密房间' : '',
      isPrivate: privateMode,
    });
    _stage = { kind: 'room', roomId: created.id };
    _lastRoomId = created.id;
  } else {
    _stage = { kind: 'browse', rail: 'recommend' };
  }
  _sheet = null;
  openApp();
}

registerWorldApp({
  id: 'tangxin', name: '糖心', icon: 'fa-heart',
  accent: 'linear-gradient(135deg,#ec4899,#f43f5e)', order: 60, open: openTangxin,
  unread: () => { try { return getFriendReqs().length; } catch (e) { void e; return 0; } },
  wbKeys: () => { try { return getSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } },
});

// 自动触发登记（糖心用 autoEnabled 布尔闸：间隔0=关，>0=开并设间隔）
registerAutoAgent({
  id: 'tangxin', name: '糖心', icon: 'fa-heart', desc: '每 N 楼自动刷新一批直播推荐',
  getInterval: () => { try { const s = getSettings(); return s.autoEnabled ? (s.autoInterval || 20) : 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { if (n > 0) updateSettings({ autoEnabled: true, autoInterval: n }); else updateSettings({ autoEnabled: false }); },
  getLastFloor: () => { try { return getSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { void genRecommend(6); },
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_tangxin__ = { openTangxin, openTangxinAudio, openTangxinForHost };
} catch (e) { void e; }

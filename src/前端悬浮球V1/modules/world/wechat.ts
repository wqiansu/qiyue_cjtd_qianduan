// 世界套件 · 微信（wechat）
// 安全：绝不操作真实酒馆环境（只读诊断）。
import { esc, qs, safeImgUrl } from '../../lib/dom-utils';
import { applyWxAppearance } from './wechat-appearance';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock, pickImageFile } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { renderEcoScopeNotice } from '../../lib/world/eco-kit';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { thToast, thConfirm, thPrompt, thChoose } from '../../lib/world/ui-kit';
import { readUnifiedWorldTime } from '../../lib/world/world-clock';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import {
  getContacts, getContact,
  upsertContact, deleteContact, DEFAULT_APPEARANCE, buildContactWbContext, type WorldContact,
} from '../../lib/world/contacts';
import {
  listChats, getChat, createChat, updateChat, updateChatSettings, deleteChat,
  getMessages, appendMessage, updateMessage, deleteMessage,
  listMoments, addMoment, deleteMoment, toggleMomentLike, addMomentComment,
  getStickers, addSticker, deleteSticker,
  markChatRead, incChatUnread, toggleChatPin, totalUnread, bumpAffinity,
  wxSessionId, type WxChat, type WxMessage,
  getUserInfo, userDisplayName, updateUserInfo,
  getWxSettings, updateWxSettings, updateWallet,
  clearAllChats, clearAllMoments, resetAllWechat,
} from '../../lib/world/wechat-store';
import { ensureSession, dropBufferByContent } from '../../lib/world/memory';
import { adjustWorldBalance } from '../../lib/world/wallet-store';
import { STICKER_TOTAL, isBuiltinStickerId } from '../../lib/world/wx-stickers';
import { sessionReply, groupReply, chatGenerate, parseLooseJson, readTavernFloors, getTavernFloorCount, StaleWorldRequestError } from '../../lib/world/ai-chat';
import { tryGenImage, isImageBackendReady } from '../../lib/world/media';
import {
  getPromptText, setPromptOverride, resetPrompt, isPromptOverridden, listPromptTemplates,
} from '../../lib/world/world-prompts';
import { QUALITY_DIALOGUE } from '../../lib/world/prompt-kit';
import { listWorldbookEntries, isWorldbookAvailable } from '../../lib/world/worldbook';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerApiPlan, planCount, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  bindPromptWbHost,
  bindAiPromptEditor, confirmPromptDraftDiscard,
  appMemPanelHtml, bindAppMemPanel,
} from './world-app-settings';
import { scaffoldViewHtml, scaffoldHandleNav } from './settings-scaffold';
import { openSessionMemory } from './memory-center';

import { registerWechatPrompts } from './wechat-prompts';
import {
  timeLabel, avatarHtml, contactName, contactAvatar, fullPersona, groupMembers, affinityLabel,
  readWorldClock, timeDirective, affinityDirective, chatOverrideDirective,
  buildWorldbookInject, wxJailbreak, fillVars, effSingleBubbles, effGroupSpeakers, effGroupBubbles, apiFeatureDirective,
  stickerGridHtml, chipLayout,
} from './wechat-helpers';
import {
  infoHtml as _infoHtml, contactProfileHtml, groupInfoHtml,
  momentsStageHtml as _momentsStageHtml, meStageHtml, profileEditStageHtml, walletStageHtml as _walletStageHtml,
  renderWechatSheetHtml, renderWechatMidColHtml, WX_SET_CATS as SET_CATS, newChatInner, momentPostInner, wechatWelcomeStageHtml,
} from './wechat-views';
registerWechatPrompts();
registerApiPlan({
  appId: 'wechat', appName: '微信',
  features: [
    { id: 'reply', name: '聊天回复', desc: '角色对你的消息回话（核心，建议常开）', defaultOn: true, standalone: true },
    { id: 'multiBubble', name: '多条气泡', desc: '一次拆成多条短消息，像真人连发（更沉浸、不额外耗调用）', defaultOn: true, standalone: false },
    { id: 'inlineAction', name: '内联动作', desc: '允许回复里夹带图片/语音/转账/红包/表情/位置等标签', defaultOn: true, standalone: false },
    { id: 'innerVoice', name: '内心独白', desc: '情绪强烈时附带一句没说出口的心声', defaultOn: true, standalone: false },
    { id: 'proactive', name: '主动找你', desc: '角色在你没发话时主动发来一条微信（起话头）', defaultOn: true, standalone: true },
    { id: 'momentEcho', name: '朋友圈回响', desc: '我发朋友圈后，让熟人圈来点赞评论接话', defaultOn: true, standalone: false },
    { id: 'momentPost', name: '角色发朋友圈', desc: '让指定角色发布一条朋友圈动态', defaultOn: true, standalone: true },
    { id: 'loadContacts', name: '智能加载联系人', desc: '从角色卡、世界书和聊天记录提取联系人与群组', defaultOn: true, standalone: true },
    { id: 'walletEval', name: '钱包资产评估', desc: '根据当前资料估算微信零钱余额并生成说明', defaultOn: true, standalone: true },
    { id: 'syncWb', name: '同步世界书', desc: '把本次对话写入世界书让正文可读（受上方世界书设置控制）', defaultOn: true, standalone: false },
  ],
  counts: [
    { key: 'maxBubbles', name: '单聊最多气泡', desc: '一次回复最多拆几条', def: 5, min: 1, max: 8 },
    { key: 'maxSpeakers', name: '群聊最多发言人', desc: '群里一轮最多几人冒泡', def: 3, min: 1, max: 6 },
    { key: 'groupBubbles', name: '群聊每人气泡', desc: '群里每人一轮最多几条', def: 3, min: 1, max: 6 },
    { key: 'momentEchoCount', name: '朋友圈回响条数', desc: '我发圈后熟人一次评几条', def: 5, min: 2, max: 12 },
  ],
  // 按钮分组——每个触发按钮一张卡。
  triggers: [
    { btn: '聊天发送 / 让 TA 说', icon: 'fa-paper-plane', always: ['对方回复'], feats: ['reply', 'multiBubble', 'inlineAction', 'innerVoice', 'syncWb'], counts: ['maxBubbles'] },
    { btn: '群聊·让群冒泡', icon: 'fa-users', always: ['多位成员接话'], feats: ['multiBubble', 'inlineAction'], counts: ['maxSpeakers', 'groupBubbles'] },
    { btn: '让对方主动找你（铃铛）', icon: 'fa-bell', feats: ['proactive'], counts: ['maxBubbles'] },
    { btn: '朋友圈·AI评论 / 我发圈', icon: 'fa-comment-dots', feats: ['momentEcho'], counts: ['momentEchoCount'] },
    { btn: '消息·重新生成', icon: 'fa-rotate', always: ['重 roll 这一轮回复'] },
    { btn: '智能加载联系人', icon: 'fa-address-book', feats: ['loadContacts'] },
    { btn: '钱包·资产评估', icon: 'fa-wallet', feats: ['walletEval'] },
  ],
});

// 把「一条微信消息 → 注入用文本」的格式化抽成共享函数（注入片段/写世界书共用），
//   不再依赖 _stage，支持任意会话、任意条数。
function fmtMsgForInject(m: WxMessage): string {
  switch (m.kind) {
    case 'text': return m.content + (m.inner ? `（内心：${m.inner}）` : '');
    case 'image': return `[图片：${m.content || '一张图片'}]`;
    case 'voice': return m.content;
    case 'desc': return '（' + m.content + '）';
    case 'location': return `[位置：${m.content}]`;
    case 'transfer': return `[转账${m.amount ? ' ¥' + m.amount : ''}]`;
    case 'redpacket': return `[红包${m.amount ? ' ¥' + m.amount : ''}]`;
    case 'call': return '[通话]';
    case 'system': return m.content;
    default: return '[表情]';
  }
}
// 会话最后一条消息预览（scope 勾选列表的 hint 用）。
function lastMsgPreview(chatId: string): string {
  const msgs = getMessages(chatId).filter(m => !m.recalled);
  const last = msgs[msgs.length - 1];
  if (!last) return '（无消息）';
  return fmtMsgForInject(last).slice(0, 24);
}

// 注入片段：玩家可选把微信内容注入正文/世界书（默认全关，封套包裹）。
registerInjectPlan({
  appId: 'wechat', appName: '微信',
  wbGate: () => getWxSettings().syncEnabled === true,   // 世界书注入总闸（=设置里「启用同步」，默认关）
  segments: [
    {
      id: 'chat', name: '聊天记录', kind: 'fact',
      // scope 勾选要注入哪些会话，
      //   条数由设置里的「注入条数」控制（injectMsgCount，默认 12）。默认勾当前打开的会话（若有）。
      desc: '把选定会话最近的聊天记录注入正文，让剧情知道你们在微信上聊了什么。可在下方勾选注入哪些会话，条数在「会话生成设置」里调。',
      module: '聊天会话', what: '选定微信会话近期的已发生聊天记录。',
      guide: '相关角色可自然承接或回应已聊过的内容，不原样复述整段，未参与会话者不知情。',
      scope: {
        label: '选择要注入的会话',
        list: () => listChats().map(ch => ({ id: ch.id, label: ch.name + (ch.kind === 'group' ? '（群）' : ''), hint: lastMsgPreview(ch.id) })),
      },
      build: (scopeIds) => {
        // 未勾任何会话时，回退到「当前/最近打开的那个会话」（进设置页也能命中）；勾了就按勾选来。
        let ids = Array.isArray(scopeIds) ? scopeIds : null;
        if (ids == null) {
          const fallbackId = _stage.kind === 'chat' ? _stage.chatId : (_lastChatId || listChats()[0]?.id || '');
          ids = fallbackId ? [fallbackId] : [];
        }
        if (!ids.length) return null;
        const n = Math.max(1, Math.min(100, getWxSettings().injectMsgCount ?? 12));
        const blocks: string[] = [];
        let total = 0;
        for (const cid of ids) {
          const chat = getChat(cid); if (!chat) continue;
          const msgs = getMessages(cid).slice(-n).filter(m => !m.recalled);
          if (!msgs.length) continue;
          total += msgs.length;
          const lines = msgs.map(m => `${m.senderId === 'me' ? userDisplayName() : contactName(m.senderId)}：${fmtMsgForInject(m)}`).join('\n');
          blocks.push(ids.length > 1 ? `〔${chat.name}〕\n${lines}` : lines);
        }
        if (!blocks.length) return null;
        const objLabel = ids.length === 1 ? (getChat(ids[0])?.name || '会话') : `${ids.length} 个会话`;
        return { body: blocks.join('\n\n'), meta: { 对象: objLabel, 范围: `每会话最近${n}条·共${total}条` } };
      },
    },
    {
      id: 'moments', name: '朋友圈动态', kind: 'fact',
      desc: '把最近的朋友圈动态注入正文，作为大家近况的背景。',
      module: '朋友圈', what: '联系人近期发布的朋友圈动态。',
      guide: '作为社交近况背景，可引出联想或闲谈，不逐条复述。',
      build: () => {
        const mos = listMoments().slice(0, 6);
        if (!mos.length) return null;
        const body = mos.map(mo => `【${contactName(mo.authorId)}】${mo.text}${mo.likes.length ? `（${mo.likes.length}赞）` : ''}`).join('\n');
        return { body, meta: { 条数: String(mos.length) } };
      },
    },
    {
      id: 'images', name: '近期图片描述', kind: 'fact',
      desc: '把最近聊天里出现的图片的中文画面描述注入正文，让剧情知道发过哪些图。',
      module: '聊天图片', what: '近期微信聊天图片的画面描述。',
      guide: '涉及图片内容时按画面描述保持视觉一致，不照搬原句。',
      build: () => {
        // 跨所有会话收集最近出现的「图片」消息，取最新 ~10 张，按时间倒序。
        const rows: { ts: number; line: string }[] = [];
        for (const ch of listChats()) {
          for (const m of getMessages(ch.id)) {
            if (m.recalled || m.kind !== 'image') continue;
            const desc = (m.content || '').trim() || '一张图片';
            const who = m.senderId === 'me' ? userDisplayName() : contactName(m.senderId);
            rows.push({ ts: m.ts, line: `【${ch.name}】${who} 发了图片：${desc}` });
          }
        }
        if (!rows.length) return null;
        rows.sort((a, b) => b.ts - a.ts);
        const picked = rows.slice(0, 10);
        const body = picked.map(r => r.line).join('\n');
        return { body, meta: { 条数: String(picked.length) } };
      },
    },
    {
      id: 'contacts', name: '我的联系人与关系网', kind: 'state',
      desc: '把我的微信联系人名单与对各人的关系值（亲密度）注入正文，作为我此刻的社交圈现状。可在下方选择只注入哪些联系人。',
      module: '通讯录', what: '微信联系人名单及当前亲密度关系。',
      guide: '互动亲疏与称呼须与现有关系一致，不凭空捏造不存在的关系。',
      scope: {
        label: '选择要注入的联系人',
        list: () => getContacts().filter(c => !c.isUser).map(c => ({ id: c.id, label: c.name + (c.gender ? `（${c.gender}）` : ''), hint: c.note || '' })),
      },
      build: (scopeIds) => {
        let cs = getContacts().filter(c => !c.isUser);
        if (Array.isArray(scopeIds)) cs = cs.filter(c => scopeIds.includes(c.id));
        if (!cs.length) return null;
        const affOf = (cid: string): number | null => {
          const ch = listChats().find(c => c.kind === 'single' && c.contactIds.includes(cid));
          return ch && ch.affinity != null ? ch.affinity : null;
        };
        const emitted = Array.isArray(scopeIds) ? cs : cs.slice(0, 60);
        const body = emitted.map(c => {
          const aff = affOf(c.id);
          return `· ${c.name}${c.gender ? `（${c.gender}）` : ''}${aff != null ? `｜关系值 ${aff}` : ''}${c.note ? `｜备注：${c.note}` : ''}`;
        }).join('\n');
        return { body, meta: { 联系人: String(emitted.length) } };
      },
    },
    {
      id: 'unread', name: '未读消息概览', kind: 'fact',
      desc: '把当前有未读消息的会话与未读数注入正文，让剧情知道谁还在等你回。',
      module: '会话列表', what: '当前仍有未读消息的会话与未读条数。',
      guide: '作待处理消息线索，可在合适时机顺带提起或催回，不逐条播报。',
      build: () => {
        const rows = listChats().filter(c => (c.unread || 0) > 0);
        if (!rows.length) return null;
        const body = rows.map(c => `· ${c.name}：${c.unread} 条未读${c.lastText ? `（最近：${c.lastText.slice(0, 24)}）` : ''}`).join('\n');
        return { body, meta: { 会话: String(rows.length), 合计: String(totalUnread()) } };
      },
    },
    {
      id: 'transfers', name: '最近转账红包往来', kind: 'fact',
      desc: '把最近微信里的转账/红包往来注入正文，作为金钱来往的背景。',
      module: '转账 / 红包', what: '近期微信转账与红包往来记录。',
      guide: '作为已发生的金钱往来，提及或致谢时保持金额与收付方向一致。',
      build: () => {
        const rows: { ts: number; line: string }[] = [];
        for (const ch of listChats()) {
          for (const m of getMessages(ch.id)) {
            if (m.recalled || (m.kind !== 'transfer' && m.kind !== 'redpacket')) continue;
            const who = m.senderId === 'me' ? userDisplayName() : contactName(m.senderId);
            const kindLbl = m.kind === 'transfer' ? '转账' : '红包';
            rows.push({ ts: m.ts, line: `【${ch.name}】${who} ${kindLbl}${m.amount ? ` ¥${m.amount}` : ''}${m.content ? `（${m.content}）` : ''}` });
          }
        }
        if (!rows.length) return null;
        rows.sort((a, b) => b.ts - a.ts);
        const picked = rows.slice(0, 10);
        const body = picked.map(r => r.line).join('\n');
        return { body, meta: { 条数: String(picked.length) } };
      },
    },
  ],
});


const RID = 'th-wx-app-root';
let _busy = false;

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }
function getRootW(): Window | null { try { return window.parent || window; } catch (e) { void e; return null; } }

// ==================== 状态机 ====================
// 中列主选项（rail 切换）；主舞台由 _stage 决定。
type RailName = 'chats' | 'contacts' | 'moments' | 'me' | 'settings';
type StageState =
  | { kind: 'empty' }
  | { kind: 'chat'; chatId: string }
  | { kind: 'contactProfile'; contactId: string }
  | { kind: 'groupInfo'; chatId: string }
  | { kind: 'moments' }
  | { kind: 'me' }
  | { kind: 'profileEdit' }
  | { kind: 'wallet' }
  | { kind: 'settings' };
type SheetState =
  | { kind: 'sticker'; chatId: string }
  | { kind: 'compose'; chatId: string; mode: 'image' | 'desc' | 'voice' }
  | { kind: 'contactEdit'; contactId: string | null }
  | { kind: 'newChat' }
  | { kind: 'wbPick' }
  | { kind: 'prompt'; id: string }
  | { kind: 'stickerMgr' }
  | { kind: 'avatarMgr' }
  | { kind: 'wbInject' }
  | { kind: 'promptList' }
  | { kind: 'apiPlan' }
  | { kind: 'momentPost' }
  | { kind: 'chatSettings'; chatId: string }
  | null;

let _rail: RailName = 'chats';
let _stage: StageState = { kind: 'empty' };
let _lastChatId = '';
let _sheet: SheetState = null;
let _setCat = 'me';
/** 表情面板当前分类 tab：all / 各 emoji 类 / mine */
let _stCat = 'all';
let _showChatInfo = false;
let _ceDraft: Partial<WorldContact> | null = null;
let _pendingUserText = '';
let _replyTo: { id: string; name: string; text: string } | null = null;
const WX_MSG_PAGE = 80;
const WX_MO_PAGE = 30;
let _msgLimit = WX_MSG_PAGE;
let _msgLimitChatId = '';
let _moLimit = WX_MO_PAGE;

function go(rail: RailName): void {
  _rail = rail; _sheet = null; _showChatInfo = false;
  if (rail === 'chats') {
    const list = listChats();
    if (list[0]) { _stage = { kind: 'chat', chatId: list[0].id }; _lastChatId = list[0].id; }
    else _stage = { kind: 'empty' };
  }
  else if (rail === 'contacts') _stage = { kind: 'empty' };
  else if (rail === 'moments') _stage = { kind: 'moments' };
  else if (rail === 'me') _stage = { kind: 'me' };
  else if (rail === 'settings') { _setCat = 'me'; _stage = { kind: 'settings' }; }
  render();
}
function openChat(chatId: string): void { _rail = 'chats'; _lastChatId = chatId; _stage = { kind: 'chat', chatId }; _sheet = null; render(); }
function setStage(s: StageState): void { _stage = s; _sheet = null; render(); }
function openSheet(s: SheetState): void { _sheet = s; render(); }
function closeSheet(): void { _sheet = null; render(); }

// __WX_RENDER__
// ==================== 渲染（三栏：rail + list + stage [+ info]） ====================
function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('wechat', { rail: _rail, stage: _stage, sheet: _sheet?.kind, settings: _setCat });
  // 进入会话前先清未读并通知桌面角标，确保首帧渲染的红点立刻归零
  if (_stage.kind === 'chat') {
    const chat = getChat(_stage.chatId);
    if (chat) {
      ensureSession({ id: wxSessionId(_stage.chatId), appId: 'wechat', appName: '微信', title: chat.name, contactId: chat.kind === 'single' ? chat.contactIds[0] : undefined });
      if (chat.unread) { markChatRead(_stage.chatId); refreshWorldDot(); }
    }
  }
  const inUnifiedSettings = _rail === 'settings' && _stage.kind === 'settings';
  root.innerHTML = `<div class="thw-app thw-wx-app">
    <div class="thw-body">${railHtml()}${inUnifiedSettings ? '' : listColHtml()}${stageHtml()}${infoHtml()}</div>
    ${sheetHtml()}
  </div>`;
  // 世界书条目复选器（sheet 内）渲染后绑定
  if (_sheet && _sheet.kind === 'wbInject') {
    const host = root.querySelector('[data-wx-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getWxSettings().worldbookEntryKeys || [], (keys) => updateWxSettings({ worldbookEntryKeys: keys }));
  }
  // 提示词编辑 sheet 内的「绑定世界书条目」复选器，渲染后绑定
  if (_sheet && _sheet.kind === 'prompt') {
    const body = root.querySelector('[data-wx-sheet-body]') as HTMLElement | null;
    if (body) bindPromptWbHost(body);
  }
  // 世界书条目复选器（设置→上下文与世界书，内联）渲染后绑定
  if (!_sheet && _stage.kind === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-wx-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getWxSettings().worldbookEntryKeys || [], (keys) => updateWxSettings({ worldbookEntryKeys: keys }));
  }
  if (_stage.kind === 'chat') scrollMsgsBottom();
}
function scrollMsgsBottom(): void {
  try { const box = rootEl()?.querySelector('.thw-wx-msgs') as HTMLElement | null; if (box) box.scrollTop = box.scrollHeight; } catch (e) { void e; }
}

// ---- 最左：图标轨（复刻微信 PC 左侧细窄图标列）----
function railHtml(): string {
  const unread = totalUnread();
  const ui = getUserInfo();
  const item = (name: RailName, icon: string, label: string, badge = 0) =>
    `<button class="thw-wx-rail-btn${_rail === name ? ' thw-wx-rail-on' : ''}" data-wx-rail="${name}" type="button" title="${label}">
      <span class="thw-wx-rail-ico">${iconHtml(icon)}${badge > 0 ? `<span class="thw-wx-rail-badge">${badge > 99 ? '99+' : badge}</span>` : ''}</span>
    </button>`;
  return `<div class="thw-wx-rail">
    <div class="thw-wx-rail-me" data-wx-rail="me" title="我">${avatarHtml(userDisplayName(), ui.avatar, 'thw-wx-rail-av')}</div>
    <div class="thw-wx-rail-grp">
      ${item('chats', 'fa-comment-dots', '聊天', unread)}
      ${item('contacts', 'fa-address-book', '通讯录')}
      ${item('moments', 'fa-camera-retro', '朋友圈')}
    </div>
    <div class="thw-wx-rail-foot">
      ${item('settings', 'fa-gear', '设置')}
    </div>
  </div>`;
}

function listColHtml(): string { return renderWechatMidColHtml({ rail: _rail, stage: _stage, setCat: _setCat, busy: _busy }); }
// __WX_STAGE__
// ==================== 主舞台 ====================
function stageHtml(): string {
  switch (_stage.kind) {
    case 'chat': return chatStageHtml(_stage.chatId);
    case 'contactProfile': return contactProfileHtml(_stage.contactId);
    case 'groupInfo': return groupInfoHtml(_stage.chatId);
    case 'moments': return momentsStageHtml();
    case 'me': return meStageHtml();
    case 'profileEdit': return profileEditStageHtml();
    case 'wallet': return walletStageHtml();
    case 'settings': return settingsStageHtml();
    case 'empty': default:
      return wechatWelcomeStageHtml();
  }
}

// ---- 消息气泡 ----
function bubbleInner(m: WxMessage): string {
  if (m.kind === 'image') {
    const safeUrl = safeImgUrl(m.imageUrl);
    return safeUrl
      ? `<img class="thw-wx-img" src="${esc(safeUrl)}" alt="${esc(m.content)}">`
      : `<div class="thw-wx-desccard"><span class="thw-wx-desccard-tag">${iconHtml('fa-image')} 图片</span><span class="thw-wx-desccard-txt">${esc(m.content || '一张图片')}</span></div>`;
  }
  if (m.kind === 'desc') return `<div class="thw-wx-desccard thw-wx-desccard-act"><span class="thw-wx-desccard-tag">${iconHtml('fa-feather')} 描述</span><span class="thw-wx-desccard-txt">${esc(m.content)}</span></div>`;
  if (m.kind === 'voice') {
    const sec = m.voiceSec || Math.max(1, Math.min(60, Math.round((m.content || '').length / 3)));
    return `<div class="thw-wx-voice"><span class="thw-wx-voice-bar">${iconHtml('fa-volume-high')}<span class="thw-wx-voice-wave"></span><span class="thw-wx-voice-sec">${sec}″</span></span><span class="thw-wx-voice-txt">${esc(m.content)}</span></div>`;
  }
  if (m.kind === 'sticker') {
    const safeSticker = safeImgUrl(m.imageUrl);
    if (safeSticker) return `<img class="thw-wx-sticker-img" src="${esc(safeSticker)}" alt="${esc(m.content)}">`;
    // 按内容长度分三档字号：单个 emoji 放大到 40px；「🐶 狗头」这类中号；颜文字再小一档
    const n = [...(m.content || '')].length;
    const cls = n <= 2 ? '' : (n <= 8 ? ' is-txt' : ' is-txt is-sm');
    return `<div class="thw-wx-sticker${cls}">${esc(m.content)}</div>`;
  }
  if (m.kind === 'transfer') {
    const amt = (m.amount ?? 0).toFixed(2);
    const foot = m.returned ? '已退回' : m.claimed ? '已收款' : '微信转账';
    return `<div class="thw-wx-pay thw-wx-pay-transfer ${(m.claimed || m.returned) ? 'thw-wx-pay-done' : ''}" data-wx-pay="${esc(m.id)}">
      <div class="thw-wx-pay-main"><span class="thw-wx-pay-ico">${iconHtml('fa-money-bill-transfer')}</span>
        <div class="thw-wx-pay-info"><div class="thw-wx-pay-amt">¥${esc(amt)}</div><div class="thw-wx-pay-note">${esc(m.content || '转账')}</div></div></div>
      <div class="thw-wx-pay-foot">${foot}</div></div>`;
  }
  if (m.kind === 'redpacket') {
    const foot = m.returned ? '已退回' : m.claimed ? `已领取 ¥${(m.amount ?? 0).toFixed(2)}` : '微信红包';
    return `<div class="thw-wx-pay thw-wx-pay-red ${(m.claimed || m.returned) ? 'thw-wx-pay-done' : ''}" data-wx-pay="${esc(m.id)}">
      <div class="thw-wx-pay-main"><span class="thw-wx-pay-ico">${iconHtml('fa-gift')}</span>
        <div class="thw-wx-pay-info"><div class="thw-wx-pay-note">${esc(m.content || '恭喜发财，大吉大利')}</div>
          <div class="thw-wx-pay-foot">${foot}</div></div></div></div>`;
  }
  if (m.kind === 'location') {
    return `<div class="thw-wx-loc"><div class="thw-wx-loc-info"><div class="thw-wx-loc-title">${esc(m.content || '位置')}</div><div class="thw-wx-loc-addr">${esc(m.locAddr || '')}</div></div><div class="thw-wx-loc-map">${iconHtml('fa-location-dot')}</div></div>`;
  }
  if (m.kind === 'call') {
    const ico = m.callKind === 'video' ? 'fa-video' : 'fa-phone';
    // 通话邀请：可点击接听 → 跳通话 app
    if (m.callInvite) return `<div class="thw-wx-callcard thw-wx-callcard-invite" data-wx-callanswer="${esc(m.id)}">${iconHtml(ico)}<span>${esc(m.content || '通话')}</span><span class="thw-wx-callcard-btn">${iconHtml('fa-phone')} 接听</span></div>`;
    return `<div class="thw-wx-callcard">${iconHtml(ico)}<span>${esc(m.content || '通话')}</span></div>`;
  }
  const quote = m.replyToText ? `<div class="thw-wx-quote">${esc(m.replyToName || '')}${m.replyToName ? '：' : ''}${esc(m.replyToText.slice(0, 40))}</div>` : '';
  const inner = m.inner ? `<div class="thw-wx-inner">${iconHtml('fa-comment-dots')}<span>${esc(m.inner)}</span></div>` : '';
  return `${quote}<div class="thw-wx-text">${esc(m.content).replace(/\n/g, '<br>')}</div>${inner}`;
}
// 每次渲染算一次的联系人/我方资料。逐气泡调 contactName/contactAvatar 会把
// 联系人表与整个 wechat blob 各重解析一遍（N 条消息 ~2N 次全量解析）。
type StageCtx = {
  byId: Map<string, WorldContact>;
  meName: string;
  meAvatar: string;
  recallVisible: boolean;
};
function stageCtx(): StageCtx {
  const byId = new Map<string, WorldContact>();
  for (const c of getContacts()) byId.set(c.id, c);
  return {
    byId,
    meName: userDisplayName(),
    meAvatar: contactAvatar('me'),
    recallVisible: getWxSettings().recallVisible === true,
  };
}
function ctxName(cx: StageCtx, id: string): string {
  return id === 'me' ? cx.meName : (cx.byId.get(id)?.name || '未知');
}
function ctxAvatar(cx: StageCtx, id: string, cls = ''): string {
  if (id === 'me') return cx.meAvatar;
  const c = cx.byId.get(id);
  return avatarHtml(c?.name || '?', c?.avatar, cls);
}
function bubbleHtml(chat: WxChat, m: WxMessage, isLastMine: boolean, cx: StageCtx): string {
  if (m.kind === 'system') {
    // 系统条按内容分辨「动作事件」（收款/退回/通话/蜜语/拍一拍等），渲染成带图标的清晰胶囊，
    //   一眼看清发生了什么；纯提示（如时间线备注）仍走朴素小字。
    const c = m.content || '';
    let ico = ''; let cls = '';
    if (/领取|收款|收下/.test(c)) { ico = 'fa-circle-check'; cls = ' thw-wx-sysmsg-ok'; }
    else if (/退回/.test(c)) { ico = 'fa-rotate-left'; cls = ' thw-wx-sysmsg-warn'; }
    else if (/通话|语音|视频/.test(c)) { ico = 'fa-phone'; cls = ' thw-wx-sysmsg-act'; }
    else if (/蜜语|私密/.test(c)) { ico = 'fa-heart'; cls = ' thw-wx-sysmsg-act'; }
    else if (/拍了拍|拍一拍/.test(c)) { ico = 'fa-hand'; cls = ''; }
    if (/蜜语|私密/.test(c)) {
      return `<div class="thw-wx-sysmsg thw-wx-sysmsg-pill${cls}">${iconHtml(ico)}<span>${esc(c)}</span> <button class="thw-btn thw-btn-mini" data-wx-open-miyu="${esc(chat.name)}" type="button" style="margin-left:6px;padding:1px 8px;font-size:11px">进入糖心私密房</button></div>`;
    }
    return ico
      ? `<div class="thw-wx-sysmsg thw-wx-sysmsg-pill${cls}">${iconHtml(ico)}<span>${esc(c)}</span></div>`
      : `<div class="thw-wx-sysmsg">${esc(c)}</div>`;
  }
  const mine = m.senderId === 'me';
  const side = mine ? 'thw-wx-b-me' : 'thw-wx-b-other';
  if (m.recalled) {
    const showText = cx.recallVisible && m.content;
    return `<div class="thw-wx-brow ${side}"><div class="thw-wx-recalled">${esc(mine ? '你' : ctxName(cx, m.senderId))}撤回了一条消息${showText ? `<span class="thw-wx-recalled-peek">（${esc(m.content.slice(0, 40))}）</span>` : ''}</div></div>`;
  }
  const nameLine = (chat.kind === 'group' && !mine) ? `<div class="thw-wx-sender">${esc(ctxName(cx, m.senderId))}</div>` : '';
  const ops = `<div class="thw-wx-msgops">
    ${!mine ? `<button data-wx-reroll title="重新生成">${iconHtml('fa-rotate')}</button>` : ''}
    <button data-wx-reply title="引用回复">${iconHtml('fa-reply')}</button>
    ${!mine ? `<button data-wx-pat title="拍一拍">${iconHtml('fa-hand')}</button>` : ''}
    <button data-wx-edit title="编辑">${iconHtml('fa-pen')}</button>
    <button data-wx-tocal title="将此条约定记入世界日历">${iconHtml('fa-calendar-days')}</button>
    <button data-wx-recall title="撤回">${iconHtml('fa-rotate-left')}</button>
    <button data-wx-delmsg title="删除">${iconHtml('fa-xmark')}</button>
  </div>`;
  // 已读回执（仅我方最后一条文本，且会话开了回执）
  const receipt = (mine && isLastMine && chat.kind === 'single' && chat.settings.readReceipt !== false)
    ? `<div class="thw-wx-receipt">已读</div>` : '';
  return `<div class="thw-wx-brow ${side}" data-wx-msg="${esc(m.id)}">
    ${mine ? '' : `<span class="thw-wx-av-wrap" data-wx-msg-av="${esc(m.senderId)}">${ctxAvatar(cx, m.senderId)}</span>`}
    <div class="thw-wx-bwrap">
      ${nameLine}
      <div class="thw-wx-bubble">${bubbleInner(m)}</div>
      ${ops}${receipt}
    </div>
    ${mine ? cx.meAvatar : ''}
  </div>`;
}
function needTimeDivider(prev: WxMessage | undefined, cur: WxMessage): boolean {
  if (!prev) return true;
  return (cur.ts - prev.ts) > 5 * 60 * 1000;
}

function chatStageHtml(chatId: string): string {
  const chat = getChat(chatId);
  if (!chat) return `<div class="thw-content thw-wx-stage-empty"><div class="thw-wx-bigempty">${iconHtml('fa-comment-slash')}<div>会话不存在</div></div></div>`;
  if (_msgLimitChatId !== chatId) { _msgLimitChatId = chatId; _msgLimit = WX_MSG_PAGE; }
  const msgs = getMessages(chatId);
  const cx = stageCtx();
  let lastMineId: string | undefined;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.senderId === 'me' && (m.kind === 'text' || m.kind === 'image' || m.kind === 'voice')) { lastMineId = m.id; break; }
  }
  const hiddenCount = msgs.length > _msgLimit ? msgs.length - _msgLimit : 0;
  const visibleMsgs = hiddenCount > 0 ? msgs.slice(-_msgLimit) : msgs;
  const moreBtn = hiddenCount > 0
    ? `<div style="display:flex;justify-content:center;padding:4px 0 8px"><button class="thw-btn thw-btn-mini" data-wx-more-msgs type="button">加载更早消息（还有 ${hiddenCount} 条）</button></div>`
    : '';
  const body = visibleMsgs.length
    ? moreBtn + visibleMsgs.map((m, i) => (needTimeDivider(visibleMsgs[i - 1], m) ? `<div class="thw-wx-timediv"><span>${esc(timeLabel(m.ts))}</span></div>` : '') + bubbleHtml(chat, m, m.id === lastMineId, cx)).join('')
    : `<div class="thw-empty">${iconHtml('fa-comment-dots')}<div class="thw-empty-t">还没有消息</div><div class="thw-empty-d">打个招呼吧～发出第一条，${esc(chat.name)} 就会像真人一样回你几条消息。</div></div>`;
  const typing = (_busy && _stage.kind === 'chat' && _stage.chatId === chatId)
    ? `<div class="thw-wx-brow thw-wx-b-other">${ctxAvatar(cx, chat.contactIds[0] || '')}<div class="thw-wx-bwrap"><div class="thw-wx-bubble thw-wx-typing"><span></span><span></span><span></span></div></div></div>`
    : '';
  const groupBar = (chat.kind === 'group' && !chat.settings.groupAutoSpeaker) ? `
    <div class="thw-wx-groupbar">指定发言：
      <select class="thw-select thw-wx-speaker"><option value="">（本轮自动）</option>${chat.contactIds.map(id => { const nm = esc(ctxName(cx, id)); return `<option value="${nm}">${nm}</option>`; }).join('')}</select>
    </div>` : '';
  const imgReady = isImageBackendReady();
  const singleContact = chat.kind === 'single' ? cx.byId.get(chat.contactIds[0] || '') : undefined;
  const roleHint = singleContact ? (singleContact.relationship || singleContact.note || '').trim().slice(0, 16) : '';
  const affText = (chat.kind === 'single' && getWxSettings().affinityAffects) ? affinityLabel(chat.affinity).txt : '';
  const subtitle = chat.kind === 'group'
    ? `${chat.contactIds.length} 人群聊`
    : [affText, roleHint].filter(Boolean).join(' · ');
  return `<div class="thw-content thw-wx-chat" data-wx-cid="${esc(chat.id)}">
    <div class="thw-wx-chathead">
      <div class="thw-wx-chathead-mid"><span class="thw-wx-chathead-name">${esc(chat.name)}</span>${subtitle ? `<span class="thw-wx-chathead-sub">${esc(subtitle)}</span>` : ''}</div>
      <button class="thw-iconbtn" data-wx-initiate type="button" title="让对方主动发条消息">${iconHtml('fa-bell')}</button>
      <button class="thw-iconbtn" data-wx-memory type="button" title="记忆">${iconHtml('fa-brain')}</button>
      <button class="thw-iconbtn" data-wx-inject type="button" title="带回主聊">${iconHtml('fa-syringe')}</button>
      <button class="thw-iconbtn${_showChatInfo ? ' thw-wx-on' : ''}" data-wx-toggle-info type="button" title="聊天信息">${iconHtml('fa-ellipsis')}</button>
    </div>
    <div class="thw-wx-msgs">${body}${typing}</div>
    ${groupBar}
    ${(_replyTo && _stage.kind === 'chat' && _stage.chatId === chatId) ? `<div class="thw-wx-replybar">${iconHtml('fa-reply')} 回复 ${esc(_replyTo.name)}：${esc(_replyTo.text.slice(0, 30))}<button class="thw-wx-replybar-x" data-wx-reply-cancel type="button">${iconHtml('fa-xmark')}</button></div>` : ''}
    <div class="thw-wx-inputwrap">
      <div class="thw-wx-toolrow">
        <button class="thw-wx-tool" data-wx-sticker type="button" title="表情">${iconHtml('fa-face-smile')}</button>
        <button class="thw-wx-tool" data-wx-image type="button" title="${imgReady ? '发图片（AI 生成）' : '发图片（未配置后端，将以文字描述卡呈现）'}">${iconHtml('fa-image')}</button>
        <button class="thw-wx-tool" data-wx-desc type="button" title="发描述／旁白（文字卡）">${iconHtml('fa-feather')}</button>
        <button class="thw-wx-tool" data-wx-voice type="button" title="发语音（无 TTS，转文字呈现）">${iconHtml('fa-microphone')}</button>
        <button class="thw-wx-tool" data-wx-transfer type="button" title="转账">${iconHtml('fa-money-bill-transfer')}</button>
        <button class="thw-wx-tool" data-wx-redpacket type="button" title="发红包">${iconHtml('fa-gift')}</button>
        <button class="thw-wx-tool" data-wx-location type="button" title="发位置">${iconHtml('fa-location-dot')}</button>
      </div>
      <textarea class="thw-wx-input" rows="3" placeholder="发消息（Enter 发送，Shift+Enter 换行）"></textarea>
      <div class="thw-wx-sendrow"><button class="thw-btn-primary thw-wx-send" data-wx-send type="button">${iconHtml('fa-paper-plane')} 发送</button></div>
    </div>
  </div>`;
}
function infoHtml(): string { return _infoHtml(_showChatInfo, _stage); }
function momentsStageHtml(): string { return _momentsStageHtml(_busy, _moLimit); }
function walletStageHtml(): string { return _walletStageHtml(_busy); }
// __WX_SETTINGS__
// ---- 设置详情（主舞台，跟随中列 _setCat）----
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
function settingsStageHtml(): string {
  return scaffoldViewHtml({
    attrPrefix: 'wx',
    title: '微信设置',
    cats: SET_CATS,
    active: _setCat,
    detailHtml: settingsDetailHtml(),
    rootClass: 'thw-wx-settings',
  });
}
function settingsDetailHtml(): string {
  const s = getWxSettings();
  if (_setCat === 'me') {
    const ui = getUserInfo();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-id-card')} 我的资料</span></div>
      <div class="thw-set-hint">你的微信资料：昵称、头像、微信号、签名、形象 tag。</div>
      <button class="thw-btn-primary" data-wx-stage='${esc(JSON.stringify({ kind: 'profileEdit' }))}' type="button">${iconHtml('fa-pen')} 编辑个人资料</button>
      <div class="thw-wx-prof-mini">当前：<b>${esc(ui.name || '我')}</b> · 微信号 ${esc(ui.wxid || '')}</div>
    </div>`;
  }
  if (_setCat === 'context') {
    const tl = s.timelineMode || 'real';
    const worldNow = readWorldClock();
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</span></div>
      <div class="thw-field"><div class="thw-flabel">新会话默认参考正文楼层<small>0=不读；>0 则把最近 N 楼正文作参考。单个会话可在会话设置里单独改。</small>
        <input type="number" min="0" class="thw-input th-wx-set-floors" value="${esc(String(s.readFloorsGlobal ?? 0))}"></div></div>
      ${switchRow('关系值影响语气', '开启后单聊会按亲密度调整 AI 的语气亲疏', 'th-wx-set-affinity', s.affinityAffects !== false)}
      <div class="thw-field"><div class="thw-flabel">时间线排序</div>
        <div class="thw-seg"><button class="thw-seg-item${tl === 'real' ? ' thw-seg-item-on' : ''}" data-wx-timeline="real" type="button">真实时间</button><button class="thw-seg-item${tl === 'world' ? ' thw-seg-item-on' : ''}" data-wx-timeline="world" type="button">世界时间</button></div>
        <div class="thw-set-hint">真实时间＝按现实先后；世界时间＝按世界观内时间轴叙述。</div></div>
      <div class="thw-field"${tl === 'world' ? '' : ' style="display:none"'} data-wx-worldtime-wrap>
        <div class="thw-flabel">当前世界时间锚点</div>
        <div class="thw-wx-upload-row"><input type="text" class="thw-input th-wx-worldanchor" value="${esc(s.worldAnchorText || '')}" placeholder="如：天元历327年·孟春·辰时（留空＝自动读世界信息）"><button class="thw-btn thw-btn-mini" data-wx-sync-worldtime type="button">${iconHtml('fa-rotate')} 同步当前</button></div>
        <div class="thw-set-hint">点「同步当前」从状态栏世界信息读此刻时间写入；也可手动修正。当前世界信息：<b>${esc(worldNow || '（未读到）')}</b>。该锚点会注入所有聊天生成，让时间感与正文一致。</div></div>
      ${renderEcoScopeNotice('微信', '私聊与朋友圈语气由角色人设、亲密度与聊天记忆决定')}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（条目 → 微信）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（聊天/智能加载生成时作为上下文注入），可跨多本书混选；已选条目在上方桶外管理。' : '当前环境无世界书接口。'}</div>
      <div class="thw-wx-set-wbpick" data-wx-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    // 「聊天记录注入条数」只服务于本面板的「聊天记录」片段，放这里才直觉。
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>
      <div class="thw-field"><div class="thw-flabel">聊天记录注入条数<small>下方「聊天记录」片段：每个勾选的会话取最近多少条消息（写正文/世界书都按此）。</small>
        <input type="number" min="1" max="100" class="thw-input th-wx-set-injcount" value="${esc(String(s.injectMsgCount ?? 12))}"></div></div>
      ${switchRow('启用同步', '总开关：关闭后任何「同步到世界书」都不发生', 'th-wx-set-sync', s.syncEnabled !== false)}
      ${injectPlanPanelHtml('wechat')}
    </div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么、设批量额度，省 token。</div>
      ${apiPlanPanelHtml('wechat')}
    </div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('wechat');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-wb-pl-row" data-wx-prompt-edit="${esc(t.id)}" type="button">
      <span class="thw-wb-pl-mid"><span class="thw-wb-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-wb-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-wb-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项 · 破限词已置顶，点开就地编辑。单聊/群聊/主动找你/朋友圈/破限等全部可改可恢复。</div>
      ${rows}</div>`;
  }
  if (_setCat === 'memory') {
    return memoryAndDataHtml(s);
  }
  return settingsDetailHtml2();
}
// __WX_SETTINGS2__
function settingsDetailHtml2(): string {
  const s = getWxSettings();
  if (_setCat === 'personal') {
    const nStickers = getStickers().length;
    const nCustom = getStickers().filter(x => !isBuiltinStickerId(x.id)).length;
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-face-smile')} 表情 · 头像</span></div>
      <div class="thw-wx-set-pair">
        <button class="thw-btn" data-wx-set-stickers type="button">${iconHtml('fa-face-smile')} 表情包管理</button>
        <button class="thw-btn" data-wx-set-avatars type="button">${iconHtml('fa-id-card')} 头像批量管理</button>
      </div>
      <div class="thw-wx-set-meta">
        <div class="thw-wx-set-num"><b>${STICKER_TOTAL}</b><span>内置表情</span></div>
        <div class="thw-wx-set-num"><b>${nCustom}</b><span>我的收藏</span></div>
        <div class="thw-wx-set-num"><b>${nStickers}</b><span>合计可用</span></div>
      </div>
      <div class="thw-set-hint">内置含 8 类 emoji、颜文字与网络梗图，聊天窗点笑脸即可发送；「我的收藏」里可加自己的图。</div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-user-shield')} 隐私</span></div>
      ${switchRow('新会话默认开启已读回执', '开启后你发的消息会显示「已读」（可在单个会话信息里单独关，制造已读不回的张力）', 'th-wx-set-readreceipt', s.readReceiptDefault !== false)}
      ${switchRow('可见被撤回内容', '对方撤回消息后，仍以小字显示原内容（默认关，保留撤回的张力）', 'th-wx-set-recallvis', !!s.recallVisible)}
      <div class="thw-field"><div class="thw-flabel">我的朋友圈仅最近 N 天可见<small>0=全部可见；>0 则你发的旧动态在朋友圈列表隐藏（他人动态不受限）</small>
        <input type="number" min="0" max="3650" class="thw-input th-wx-set-modays" value="${esc(String(s.momentsVisibleDays ?? 0))}"></div></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-image')} 外观背景</span></div>
      <label class="thw-flabel">聊天背景（URL，留空用默认）<div class="thw-wx-upload-row"><input type="text" class="thw-input th-wx-set-chatbg" value="${esc(s.chatBg || '')}" placeholder="http://… 背景图"><button class="thw-btn thw-btn-mini" data-wx-upload="th-wx-set-chatbg" type="button">${iconHtml('fa-image')} 上传</button></div></label>
      <label class="thw-flabel">自定义气泡 / 头像框 CSS<textarea class="thw-textarea th-wx-set-css" rows="3" placeholder=".thw-wx-bubble{…}">${esc(s.bubbleCss || '')}</textarea></label>
      <button class="thw-btn-primary thw-btn-mini" data-wx-set-appearance-save type="button">${iconHtml('fa-check')} 保存外观</button>
    </div>`;
  }
  if (_setCat === 'auto') {
    const curFloor = getTavernFloorCount();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bell')} 主动消息</span></div>
      <div class="thw-set-hint">让角色在你没发话时主动发来微信——私域最戳人的就是「TA 突然想你了」。这是<b>功能开关</b>：开了之后，手动点聊天窗顶部的铃铛就能让对方主动找你。</div>
      ${switchRow('启用主动消息', '总开关：关掉后铃铛和下面的自动触发都不会让对方主动找你', 'th-wx-set-proactive', s.proactiveEnabled !== false)}
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bolt')} 自动触发</span></div>
      <div class="thw-set-hint">上面的主动消息「什么时候自动发生」——正文每推进设定楼数，自动触发一次主动消息（不用手点铃铛）。<b>需先开启上面的「主动消息」总开关</b>才生效。</div>
      ${switchRow('按楼层自动触发', '正文每推进 N 楼，自动让对方主动找你一次', 'th-wx-set-auto', !!s.autoEnabled)}
      <div class="thw-field"><div class="thw-flabel">每隔 N 楼（仅启用时生效）<input type="number" min="1" max="200" class="thw-input th-wx-set-interval" value="${esc(String(s.autoInterval ?? 20))}"></div>
        <div class="thw-set-hint">楼层＝AI生成楼与玩家楼共同计数（正文总消息数）。当前约 ${curFloor} 层，上次主动触发记录 ${s.proactiveLastFloor || 0} 层。</div></div>
      <button class="thw-btn thw-btn-mini" data-wx-set-syncfloor type="button">${iconHtml('fa-rotate')} 修正记录楼层为当前</button>
    </div>`;
  }
  // data（合并记忆与同步）
  return memoryAndDataHtml(s);
}
// 记忆与同步 + 数据管理合并（上下文同源，合并为一页）
function memoryAndDataHtml(s: ReturnType<typeof getWxSettings>): string {
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-brain')} 会话记忆</span></div>
      ${switchRow('启用会话记忆', '关闭后聊天生成不带历史摘要上下文（聊天尤其依赖长记忆，慎关）', 'th-wx-set-memory', s.memoryEnabled !== false)}
      <div class="thw-set-hint">每个会话的记忆可在聊天窗顶部「记忆」按钮里查看/编辑。</div></div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 本 app 记忆总结设置</span></div>${appMemPanelHtml('wechat')}</div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-database')} 数据管理</span></div>
    <div class="thw-set-hint">清理只删对应内容，保留个人资料与设置偏好。全部重置会清空所有微信数据。</div>
    <button class="thw-btn thw-btn-danger" data-wx-set-clear-chats type="button">${iconHtml('fa-trash')} 清理聊天</button>
    <button class="thw-btn thw-btn-danger" data-wx-set-clear-moments type="button">${iconHtml('fa-trash')} 清理朋友圈</button>
    <button class="thw-btn thw-btn-danger" data-wx-set-reset type="button">${iconHtml('fa-rotate-left')} 全部重置</button>
  </div>`;
}
// __WX_SHEETS__
// ==================== 浮层 sheet ====================
function contactEditInner(id: string | null): string {
  const stored = id ? getContact(id) : null;
  const c: Partial<WorldContact> = _ceDraft ? _ceDraft : (stored || { gender: '女', appearance: DEFAULT_APPEARANCE });
  const wbBtn = isWorldbookAvailable() ? `<button class="thw-btn thw-btn-mini" data-wx-ce-wb type="button">${iconHtml('fa-book')} 从世界书条目导入设定</button>` : '';
  return `<div class="thw-wx-form">
    <label class="thw-flabel">昵称<input type="text" class="thw-input th-wx-ce-name" value="${esc(c.name || '')}" placeholder="联系人昵称"></label>
    <div class="thw-wx-form-2">
      <label class="thw-flabel">性别<input type="text" class="thw-input th-wx-ce-gender" value="${esc(c.gender || '女')}" placeholder="女"></label>
      <label class="thw-flabel">头像（URL，留空用首字）<div class="thw-wx-upload-row"><input type="text" class="thw-input th-wx-ce-avatar" value="${esc(c.avatar || '')}" placeholder="http://… 或留空"><button class="thw-btn thw-btn-mini" data-wx-upload="th-wx-ce-avatar" type="button">${iconHtml('fa-image')}</button></div></label>
    </div>
    <label class="thw-flabel">外观／形象（性别、身材、长相、气质）<textarea class="thw-textarea th-wx-ce-appearance" rows="3" placeholder="高挑御姐火辣身材…">${esc(c.appearance || '')}</textarea></label>
    <label class="thw-flabel">角色设定（性格、说话风格、和你的关系…）<textarea class="thw-textarea th-wx-ce-persona" rows="5" placeholder="这位联系人是谁、性格、和你的关系…">${esc(c.persona || '')}</textarea></label>
    <label class="thw-flabel">固定形象 tag（可选，出图保持一致）<input type="text" class="thw-input th-wx-ce-imgtag" value="${esc(c.imageTag || '')}" placeholder="如 1girl, silver hair, …"></label>
    <label class="thw-flabel">备注（可选）<input type="text" class="thw-input th-wx-ce-note" value="${esc(c.note || '')}" placeholder="备注"></label>
    <div class="thw-wx-form-actions">${wbBtn}<button class="thw-btn-primary" data-wx-ce-save type="button">${iconHtml('fa-check')} 保存联系人</button></div>
  </div>`;
}
function composeInner(mode: 'image' | 'desc' | 'voice'): string {
  const isImg = mode === 'image'; const isVoice = mode === 'voice';
  const hint = isImg ? (isImageBackendReady() ? '描述要发送的图片，AI 会生成图片。' : '未配置本地生图后端：将以「文字描述卡」形式发出。')
    : isVoice ? '本套件不接 TTS：语音以「语音条样式 + 转文字」呈现，对方也能读到内容。'
      : '发一段旁白／动作／场景描述，以文字描述卡显示（不触发 AI 回复）。';
  return `<div class="thw-wx-form">
    <div class="thw-set-hint">${esc(hint)}</div>
    <textarea class="thw-textarea th-wx-compose-input" rows="3" placeholder="${isImg ? '一张…的图片' : isVoice ? '（说点什么，会转成语音条）' : '（你做了什么 / 场景如何…）'}"></textarea>
    <div class="thw-wx-form-actions" style="display:flex;gap:8px;justify-content:flex-end">
      <button class="thw-btn" data-wx-compose-send type="button">${iconHtml('fa-paper-plane')} 仅发送</button>
      <button class="thw-btn-primary" data-wx-compose-send-reply type="button">${iconHtml('fa-comments')} 发送并等回应</button>
    </div>
  </div>`;
}
function sheetHtml(): string { return renderWechatSheetHtml({ sheet: _sheet, stCat: _stCat, composeInner, contactEditInner, newChatInner, momentPostInner, chatSettingsInner }); }
// __WX_EVENTS__
// ==================== 事件委托 ====================
function fieldVal(sel: string): string {
  const el = rootEl()?.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  return el ? String(el.value).trim() : '';
}
function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._wxBound) return;
  (root as any)._wxBound = true;
  root.addEventListener('click', (e: Event) => { void onClick(e); });
  root.addEventListener('keydown', (e: Event) => {
    const ev = e as KeyboardEvent;
    if (ev.isComposing || ev.keyCode === 229) return;
    const t = ev.target as HTMLElement;
    if (t.classList.contains('thw-wx-input') && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); void sendCurrentText(); }
  });
  root.addEventListener('change', (e: Event) => { void onChange(e); });
  root.addEventListener('input', (e: Event) => {
    const t = e.target as HTMLInputElement | null;
    if (!t) return;
    if (t.hasAttribute('data-wx-search')) {
      const q = t.value.trim().toLowerCase();
      root.querySelectorAll<HTMLElement>('[data-wx-convlist] .thw-wx-conv').forEach(row => {
        const hay = (row.textContent || '').toLowerCase();
        row.style.display = !q || hay.includes(q) ? '' : 'none';
      });
    } else if (t.hasAttribute('data-wx-ct-search')) {
      const q = t.value.trim().toLowerCase();
      root.querySelectorAll<HTMLElement>('[data-wx-ctlist] .thw-wx-ct-row').forEach(row => {
        const hay = (row.textContent || '').toLowerCase();
        row.style.display = !q || hay.includes(q) ? '' : 'none';
      });
    }
  });
}

async function onClick(e: Event): Promise<void> {
  const t = e.target as HTMLElement;
  // sheet 关闭：遮罩本体 或 X 按钮
  if (t.classList?.contains('thw-wx-sheet-mask') && !t.closest('[data-wx-sheet-body]')) { closeSheet(); return; }
  const closeBtn = t.closest('[data-wx-sheet-close]') as HTMLElement | null;
  if (closeBtn && closeBtn.tagName === 'BUTTON') { closeSheet(); return; }

  // 图片上传通用
  const upBtn = t.closest('[data-wx-upload]') as HTMLElement | null;
  if (upBtn) {
    const cls = upBtn.getAttribute('data-wx-upload') || '';
    const dataUrl = await pickImageFile();
    if (dataUrl) { const inp = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null; if (inp) { inp.value = dataUrl; inp.dispatchEvent(new Event('input', { bubbles: true })); } thToast('图片已选好，记得保存', 'success'); }
    return;
  }
  const upAvm = t.closest('[data-wx-upload-avm]') as HTMLElement | null;
  if (upAvm) {
    const cid = upAvm.getAttribute('data-wx-upload-avm') || '';
    const dataUrl = await pickImageFile();
    const safeCid = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(cid) : cid.replace(/["\\]/g, '\\$&');
    if (dataUrl) { const inp = rootEl()?.querySelector(`.th-wx-avm-url[data-wx-avm-cid="${safeCid}"]`) as HTMLInputElement | null; if (inp) inp.value = dataUrl; thToast('头像已选好，点保存全部生效', 'success'); }
    return;
  }

  // rail 切换
  const rail = t.closest('[data-wx-rail]') as HTMLElement | null;
  if (rail) { go(rail.getAttribute('data-wx-rail') as RailName); return; }
  // 通用 stage 跳转
  const stageBtn = t.closest('[data-wx-stage]') as HTMLElement | null;
  if (stageBtn) { try { setStage(JSON.parse(stageBtn.getAttribute('data-wx-stage') || '{}')); } catch (e2) { void e2; } return; }
  if (t.closest('[data-wx-go-settings]')) { _rail = 'settings'; _setCat = 'me'; _stage = { kind: 'settings' }; render(); return; }
  if (t.closest('[data-wx-go-moments]')) { setStage({ kind: 'moments' }); return; }

  // 会话列表「+」：发起单聊/群聊
  if (t.closest('[data-wx-new-chat]')) { openSheet({ kind: 'newChat' }); return; }
  // 会话打开
  const openEl = t.closest('[data-wx-open]') as HTMLElement | null;
  if (openEl) { openChat(openEl.getAttribute('data-wx-open') || ''); return; }
  // 设置分类（统一 settings-scaffold 局部刷新）
  if (_stage.kind === 'settings' && scaffoldHandleNav(t, {
    attrPrefix: 'wx',
    root: rootEl(),
    getActive: () => _setCat,
    setActive: (id) => { _setCat = id; },
    renderDetail: () => settingsDetailHtml(),
    rebind: (detail) => {
      if (_setCat === 'context' && isWorldbookAvailable()) {
        const host = detail.querySelector('[data-wx-wbpick-host]') as HTMLElement | null;
        if (host) bindWbPicker(host, () => getWxSettings().worldbookEntryKeys || [], (keys) => updateWxSettings({ worldbookEntryKeys: keys }));
      }
    },
  })) return;
  const setCat = t.closest('[data-wx-setcat]') as HTMLElement | null;
  if (setCat) {
    _setCat = setCat.getAttribute('data-wx-setcat') || 'me';
    _stage = { kind: 'settings' }; render(); return;
  }

  // 分派
  if (await onChatClick(t)) return;
  if (await onContactClick(t)) return;
  if (onGroupInfoClick(t)) return;
  if (await onMomentsClick(t)) return;
  if (onInfoClick(t)) return;
  if (bindWalletClicks(t)) return;
  if (bindProfileClicks(t)) return;
  if (await onSettingsClick(t)) return;
  if (await onSheetClick(t, e)) return;
}
// __WX_EVENTS2__
// ---- 内联动作标签解析（沿用原协议）----
const TAG_RE = /^\s*\[(图片|个人图片|用户照片|语音条|语音|转账|红包|收款|领取红包|退回转账|退回红包|拨打微信语音|拨打微信视频|视频通话|语音通话|蜜语|表情包|表情|定位|位置)\]\s*([\s\S]*)$/;
// 引用回复：AI 侧「引用 原发送者: 被引用内容」你的回复
const QUOTE_RE = /^\s*引用\s*([^:：]{1,20})[:：]\s*([\s\S]*)$/;
function paren(s: string): string[] {
  const out: string[] = []; const re = /[（(]([^（）()]*)[）)]/g; let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(m[1].trim());
  return out;
}
// 产生未读后即时刷新桌面/顶栏红点（走 window 桥，避免 app→world-app 循环依赖）。
function refreshWorldDot(): void { try { (window as any).__th_world_app__?.refreshWorldUnread?.(); } catch (e) { void e; } }
// 删除/撤回一条消息时，把它从会话记忆 buffer 里同步剔除，避免提示词残留（显示删了、AI 还看得到）。
//   只对有实际文字的消息生效（text/voice/desc）；系统条/转账等无文字载入记忆，跳过。
function syncDropFromMemory(chatId: string, m: WxMessage): void {
  try {
    const txt = (m.kind === 'text' || m.kind === 'voice' || m.kind === 'desc') ? (m.content || '').trim() : '';
    if (!txt) return;
    const role = m.senderId === 'me' ? 'user' : 'assistant';
    dropBufferByContent(wxSessionId(chatId), txt, role as any);
  } catch (e) { void e; }
}
function appendActionBubble(chatId: string, senderId: string, raw: string): void {
  let text = String(raw || '').trim();
  if (!text) return;
  let inner: string | undefined;
  const innerM = text.match(/\[内心\][（(]([^（）()]*)[）)]/);
  if (innerM) {
    // 关闭内心独白时连同标记一起移除，不能让禁用能力通过解析层漏进 UI/记忆。
    if (isFeatureOn('wechat', 'innerVoice')) inner = innerM[1].trim();
    text = text.replace(innerM[0], '').trim();
  }
  // 关闭内联动作时保留模型原文为普通文字，不执行图片、转账、通话等副作用。
  // 这样既不丢失模型返回的可读内容，也不会让设置开关失去实际约束。
  if (!isFeatureOn('wechat', 'inlineAction') && TAG_RE.test(text)) {
    appendMessage(chatId, { senderId, kind: 'text', content: text, inner });
    return;
  }
  // 引用回复：AI 写「引用 原发送者: 被引用内容」+ 回复，落成带引用块的消息
  const qm = text.match(QUOTE_RE);
  if (qm) {
    const quotedName = qm[1].trim();
    const restQ = qm[2] || '';
    // 被引用内容与回复正文用换行或首句分隔：取第一行做被引用摘要，其余为回复
    const parts = restQ.split(/\n/).map(s => s.trim()).filter(Boolean);
    const quotedText = parts.length > 1 ? parts[0] : restQ.trim();
    const replyBody = parts.length > 1 ? parts.slice(1).join('\n') : '';
    if (replyBody) { appendMessage(chatId, { senderId, kind: 'text', content: replyBody, inner, replyToName: quotedName, replyToText: quotedText.slice(0, 60) }); return; }
    // 没有明确回复正文就退化为普通文本
  }
  const mt = text.match(TAG_RE);
  if (!mt) { appendMessage(chatId, { senderId, kind: 'text', content: text, inner }); return; }
  const tag = mt[1]; const rest = mt[2] || ''; const ps = paren(rest);
  if (tag === '图片' || tag === '个人图片' || tag === '用户照片') {
    const desc = ps[0] || rest.replace(/[（()）]/g, '').trim() || '一张图片';
    let tags = ps[1] || '';
    // 兑现「自动拼接固定外观」：自拍/个人照拼角色固定形象 Tag（imageTag）
    if (tag === '个人图片' || /自拍|自拍照|我的|自己/.test(desc)) {
      const c = getContact(senderId);
      if (c?.imageTag) tags = [c.imageTag, tags].filter(Boolean).join(', ');
    }
    const placed = appendMessage(chatId, { senderId, kind: 'image', content: desc, imgTags: tags || undefined });
    void tryRenderImage(chatId, placed.id, desc, tags);
    return;
  }
  if (tag === '语音条' || tag === '语音') {
    const said = ps[0] || rest.replace(/[（()）]/g, '').trim();
    appendMessage(chatId, { senderId, kind: 'voice', content: said, voiceSec: Math.max(1, Math.min(60, Math.round(said.length / 3))) });
    return;
  }
  // 收款/退回：AI 处理「我」发出的待领转账/红包
  if (tag === '收款' || tag === '领取红包' || tag === '退回转账' || tag === '退回红包') {
    const isReturn = tag.startsWith('退回');
    const wantKind = (tag === '领取红包' || tag === '退回红包') ? 'redpacket' : 'transfer';
    // 找「我」发出的、尚未处理的最近一笔对应类型
    const pend = getMessages(chatId).slice().reverse().find(x => x.senderId === 'me' && x.kind === wantKind && !x.claimed && !x.returned);
    if (pend) {
      updateMessage(chatId, pend.id, isReturn ? { returned: true } : { claimed: true });
      if (isReturn && pend.amount && pend.amount > 0) {
        adjustWorldBalance(pend.amount, { app: 'wechat', label: `${contactName(senderId)}退回${wantKind === 'transfer' ? '转账' : '红包'}`, kind: 'refund' });
      }
      appendMessage(chatId, { senderId, kind: 'system', content: isReturn ? `${contactName(senderId)}退回了你的${wantKind === 'transfer' ? '转账' : '红包'}` : `${contactName(senderId)}领取了你的${wantKind === 'transfer' ? '转账' : '红包'}` });
    }
    return;
  }
  // 通话邀请：AI 发起语音/视频通话，落一条可点击的通话邀请系统条
  if (tag === '拨打微信语音' || tag === '拨打微信视频' || tag === '视频通话' || tag === '语音通话') {
    const video = /视频/.test(tag);
    appendMessage(chatId, { senderId, kind: 'call', content: `${contactName(senderId)}向你发起${video ? '视频' : '语音'}通话`, callKind: video ? 'video' : 'voice', callInvite: true });
    return;
  }
  // 蜜语：邀请进私密直播，落一条邀请系统条（等「我」响应）
  if (tag === '蜜语') {
    appendMessage(chatId, { senderId, kind: 'system', content: `${contactName(senderId)}邀请你进入「蜜语」私密视频…（${ps[0] || '等待中'}）` });
    return;
  }
  if (tag === '定位' || tag === '位置') {
    appendMessage(chatId, { senderId, kind: 'location', content: ps[0] || rest.replace(/[（()）]/g, '').trim() || '位置', locAddr: ps[1] || '' });
    return;
  }
  if (tag === '转账' || tag === '红包') {
    const amtM = rest.match(/([0-9]+(?:\.[0-9]+)?)/);
    const amount = amtM ? Math.max(0.01, Number(amtM[1])) : (tag === '红包' ? 6.66 : 100);
    const note = ps.find(p => p && !/金额|[0-9]/.test(p)) || (tag === '红包' ? '恭喜发财' : '');
    appendMessage(chatId, { senderId, kind: tag === '转账' ? 'transfer' : 'redpacket', content: note || (tag === '红包' ? '恭喜发财，大吉大利' : '转账'), amount });
    return;
  }
  if (tag === '表情包' || tag === '表情') {
    appendMessage(chatId, { senderId, kind: 'sticker', content: ps[0] || rest.replace(/[（()）]/g, '').trim() || '表情' });
    return;
  }
  appendMessage(chatId, { senderId, kind: 'text', content: text });
}
async function tryRenderImage(chatId: string, msgId: string, desc: string, tags: string): Promise<void> {
  try {
    if (!isImageBackendReady()) return;
    const r = await tryGenImage((tags && tags.trim()) ? tags.trim() : desc);
    if (r && r.url) { updateMessage(chatId, msgId, { imageUrl: r.url }); if (_stage.kind === 'chat' && _stage.chatId === chatId) render(); }
  } catch (e) { void e; }
}

async function sendCurrentText(): Promise<void> {
  if (_stage.kind !== 'chat') return;
  const chatId = _stage.chatId;
  if (_busy) { thToast('正在生成，请稍候', 'warn'); return; }
  const v = fieldVal('.thw-wx-input');
  if (!v) return;
  _pendingUserText = v;
  const reply = _replyTo;
  appendMessage(chatId, reply
    ? { senderId: 'me', kind: 'text', content: v, replyToId: reply.id, replyToName: reply.name, replyToText: reply.text }
    : { senderId: 'me', kind: 'text', content: v });
  _replyTo = null;
  render();
  await doAiReply(chatId);
}

// 关系语气微调：按对方回复整体倾向粗判（轻量启发式，无额外 API）。
function adjustAffinityByReply(chatId: string, replyText: string): void {
  if (!getWxSettings().affinityAffects) return;
  const chat = getChat(chatId);
  if (!chat || chat.kind !== 'single') return;
  const warm = /(喜欢|想你|抱抱|宝贝|爱|开心|哈哈|嘻嘻|么么|亲|乖|陪你|在的|想见)/.test(replyText);
  const cold = /(滚|烦|别理|无聊|没空|懒得|呵呵|不想|讨厌|够了|闭嘴)/.test(replyText);
  let d = 0; if (warm) d += 1; if (cold) d -= 1;
  if (d !== 0) bumpAffinity(chatId, d);
}

async function doAiReply(chatId: string): Promise<void> {
  if (_busy) { thToast('正在生成，请稍候', 'warn'); return; }
  if (!isFeatureOn('wechat', 'reply')) { thToast('「聊天回复」已在 API 设置里关闭', 'warn'); return; }
  const chat = getChat(chatId); if (!chat) return;
  const sid = wxSessionId(chatId);
  _busy = true; render(); thToast('对方正在输入…', 'info');
  try {
    const extra = [affinityDirective(chat), chatOverrideDirective(chat), timeDirective()].filter(Boolean).join('\n\n');
    if (chat.kind === 'group') {
      const forced = fieldVal('.thw-wx-speaker');
      const members = groupMembers(chat);
      if (forced) {
        const idx = members.findIndex(m => m.name === forced);
        const ct = chat.contactIds.map(id => getContact(id)).find(c => c?.name === forced);
        if (idx >= 0 && ct) {
          const wb = await buildContactWbContext(ct.id).catch(() => '');
          if (wb) members[idx] = { ...members[idx], persona: `${members[idx].persona}\n【本作绑定设定】\n${wb.slice(0, 1200)}` };
        }
      }
      const replies = await groupReply({
        sessionId: sid, members, userText: _pendingUserText,
        instruction: [fillVars(getPromptText('wechat.group'), { maxSpeakers: effGroupSpeakers(chat), maxBubbles: effGroupBubbles(chat) }), apiFeatureDirective(), extra].filter(Boolean).join('\n\n'),
        forcedSpeaker: forced || undefined,
        multiSpeaker: chat.settings.multiSpeaker !== false && !forced,
        maxSpeakers: effGroupSpeakers(chat), maxBubbles: effGroupBubbles(chat),
        readFloors: chat.settings.readFloors, aiPresetName: chat.settings.aiPresetName, jailbreak: wxJailbreak(), promptId: 'wechat.group',
        qualityBlocks: QUALITY_DIALOGUE,
        noMemory: getWxSettings().memoryEnabled === false,
      });
      for (const r of replies) { const senderId = chat.contactIds.find(id => contactName(id) === r.speaker) || chat.contactIds[0] || ''; appendActionBubble(chatId, senderId, r.content); }
    } else {
      const c = getContact(chat.contactIds[0]);
      let persona = fullPersona(c);
      if (c) { try { const wb = await buildContactWbContext(c.id); if (wb) persona += '\n【本作绑定设定，供参考界定，勿逐字复述】\n' + wb; } catch (e) { void e; } }
      const bubbles = await sessionReply({
        sessionId: sid, persona, userText: _pendingUserText,
        instruction: [fillVars(getPromptText('wechat.single'), { maxBubbles: effSingleBubbles(chat), name: c?.name || '' }), apiFeatureDirective(), extra].filter(Boolean).join('\n\n'),
        maxBubbles: effSingleBubbles(chat),
        readFloors: chat.settings.readFloors, aiPresetName: chat.settings.aiPresetName, jailbreak: wxJailbreak(), promptId: 'wechat.single',
        contactId: c?.id, appId: 'wechat', appName: '微信',
        qualityBlocks: QUALITY_DIALOGUE,
        noMemory: getWxSettings().memoryEnabled === false,
      });
      for (const b of bubbles) appendActionBubble(chatId, chat.contactIds[0] || '', b);
      adjustAffinityByReply(chatId, bubbles.join('\n'));
    }
    maybeInject(chatId);
  } catch (err) {
    if (err instanceof StaleWorldRequestError) return;
    thToast('生成失败：' + (err instanceof Error ? err.message : String(err)), 'error');
  }
  finally { _busy = false; render(); }
}

async function initiateMessage(chatId: string): Promise<boolean> {
  if (_busy) { thToast('正在生成，请稍候', 'warn'); return false; }
  if (getWxSettings().proactiveEnabled === false) { thToast('主动消息已在设置中关闭', 'warn'); return false; }
  if (!isFeatureOn('wechat', 'proactive')) { thToast('「主动找你」已在 API 设置里关闭', 'warn'); return false; }
  const chat = getChat(chatId); if (!chat) return false;
  const sid = wxSessionId(chatId);
  _busy = true; render(); thToast('对方正在输入…', 'info');
  try {
    const extra = [affinityDirective(chat), chatOverrideDirective(chat), timeDirective()].filter(Boolean).join('\n\n');
    if (chat.kind === 'group') {
      const replies = await groupReply({
        sessionId: sid, members: groupMembers(chat),
        userText: '（没有人说话，群里安静了一会儿。请让群里某些成员主动开个新话头，活跃气氛——分享、提问、起哄、艾特某人。）',
        instruction: [fillVars(getPromptText('wechat.group'), { maxSpeakers: effGroupSpeakers(chat), maxBubbles: effGroupBubbles(chat) }), apiFeatureDirective(), extra].filter(Boolean).join('\n\n'),
        multiSpeaker: chat.settings.multiSpeaker !== false,
        maxSpeakers: effGroupSpeakers(chat), maxBubbles: effGroupBubbles(chat),
        readFloors: chat.settings.readFloors, aiPresetName: chat.settings.aiPresetName, jailbreak: wxJailbreak(), promptId: 'wechat.group',
        qualityBlocks: QUALITY_DIALOGUE,
        noMemory: getWxSettings().memoryEnabled === false,
      });
      for (const r of replies) { const senderId = chat.contactIds.find(id => contactName(id) === r.speaker) || chat.contactIds[0] || ''; appendActionBubble(chatId, senderId, r.content); }
    } else {
      const c = getContact(chat.contactIds[0]);
      let persona = fullPersona(c);
      if (c) { try { const wb = await buildContactWbContext(c.id); if (wb) persona += '\n【本作绑定设定，供参考界定，勿逐字复述】\n' + wb; } catch (e) { void e; } }
      const bubbles = await sessionReply({
        sessionId: sid, persona,
        userText: '（我现在没有说话。请你作为 ta，主动给我发条微信开个话头——想起一件事、分享心情、问我在干嘛，自然一点。）',
        instruction: [fillVars(getPromptText('wechat.initiate'), { maxBubbles: effSingleBubbles(chat), name: c?.name || '' }), apiFeatureDirective(), extra].filter(Boolean).join('\n\n'),
        maxBubbles: effSingleBubbles(chat),
        readFloors: chat.settings.readFloors, aiPresetName: chat.settings.aiPresetName, jailbreak: wxJailbreak(), promptId: 'wechat.initiate',
        contactId: c?.id, appId: 'wechat', appName: '微信',
        qualityBlocks: QUALITY_DIALOGUE,
        noMemory: getWxSettings().memoryEnabled === false,
      });
      for (const b of bubbles) appendActionBubble(chatId, chat.contactIds[0] || '', b);
    }
    if (!(_stage.kind === 'chat' && _stage.chatId === chatId)) { incChatUnread(chatId, 1); refreshWorldDot(); }   // 主动消息累计未读并即时刷新红点
    maybeInject(chatId);
    return true;
  } catch (err) {
    if (err instanceof StaleWorldRequestError) return false;
    thToast('生成失败：' + (err instanceof Error ? err.message : String(err)), 'error'); return false;
  }
  finally { _busy = false; render(); }
}

function maybeInject(chatId: string): void {
  const chat = getChat(chatId); if (!chat) return;
  if (getWxSettings().syncEnabled === false) return;
  if (!isFeatureOn('wechat', 'syncWb')) return;
  const n = Math.max(1, Math.min(100, getWxSettings().injectMsgCount ?? 12));   // 条数跟随设置
  const msgs = getMessages(chatId).slice(-n).filter(m => !m.recalled);
  const text = msgs.map(m => `${m.senderId === 'me' ? userDisplayName() : contactName(m.senderId)}：${fmtMsgForInject(m)}`).join('\n');
  if (!text.trim()) return;
  void runMemorySync({
    appId: 'wechat', appName: '微信', memType: '聊天记录', memKey: 'wechat:chat:' + chatId,
    title: chat.name,
    content: `【微信·${chat.name}】玩家与其最近的微信对话（供正文参考，勿复述）：\n${text}`,
    injectId: 'th_world_wechat_' + chatId,
  });
}

function sendPay(chatId: string, kind: 'transfer' | 'redpacket'): void {
  const label = kind === 'transfer' ? '转账' : '红包';
  void thPrompt({ title: label, message: `${label}金额（元）：`, value: kind === 'transfer' ? '100' : '8.88' }).then(amtRaw => {
    if (amtRaw == null) return;
    const parsedAmt = Number(amtRaw.trim());
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) { thToast('请输入大于 0 的有效金额', 'warn'); return; }
    const amount = Math.max(0.01, parsedAmt);
    void thPrompt({ title: label + '留言', message: '留言（可空）：', value: kind === 'transfer' ? '' : '恭喜发财' }).then(note => {
      if (note == null) return;
      const chat = getChat(chatId);
      if (!chat) { thToast('该聊天已不存在，已取消发送', 'warn'); return; }
      const res = adjustWorldBalance(-amount, { app: 'wechat', label: `向${chat.name || '好友'}发${label}`, kind: 'transfer' });
      if (!res.ok) { thToast(res.reason || '世界总钱包余额不足，请先充值', 'warn'); return; }
      appendMessage(chatId, { senderId: 'me', kind, content: note.trim() || (kind === 'transfer' ? '转账' : '恭喜发财，大吉大利'), amount });
      render(); thToast(`已发${label} ¥${amount.toFixed(2)}（余额 ¥${res.balance.toFixed(2)}）`, 'success');
      if (isFeatureOn('wechat', 'reply') && !_busy) {
        void thConfirm({ title: '等待对方回应？', message: `已向 ${chat?.name || '对方'} 发送 ¥${amount.toFixed(2)} ${label}，是否立刻等待对方回应？`, confirmText: '等对方回应', cancelText: '暂不' }).then(ok => {
          if (ok) { _pendingUserText = `[${label}] ¥${amount.toFixed(2)} ${note.trim()}`; void doAiReply(chatId); }
        });
      }
    });
  });
}
function sendLocation(chatId: string): void {
  void thPrompt({ title: '发送位置', message: '位置名称（如：星巴克·人民广场店）：' }).then(title => {
    if (title == null || !title.trim()) return;
    void thPrompt({ title: '详细地址', message: '详细地址（可空）：' }).then(addr => {
      if (addr == null) return;
      appendMessage(chatId, { senderId: 'me', kind: 'location', content: title.trim(), locAddr: addr.trim() });
      render(); thToast('已发送位置', 'success');
    });
  });
}
function claimPay(chatId: string, msgId: string): void {
  const m = getMessages(chatId).find(x => x.id === msgId);
  if (!m || (m.kind !== 'transfer' && m.kind !== 'redpacket')) return;
  if (m.senderId === 'me') { thToast('这是你发出的，等对方收', 'info'); return; }
  if (m.claimed || m.returned) return;
  updateMessage(chatId, msgId, { claimed: true });
  if (m.amount && m.amount > 0) {
    const res = adjustWorldBalance(m.amount, { app: 'wechat', label: `领取${contactName(m.senderId)}的${m.kind === 'transfer' ? '转账' : '红包'}`, kind: 'income' });
    thToast(`已入账 ¥${m.amount.toFixed(2)}（总钱包 ¥${res.balance.toFixed(2)}）`, 'success');
  }
  appendMessage(chatId, { senderId: 'me', kind: 'system', content: `你领取了${contactName(m.senderId)}的${m.kind === 'transfer' ? '转账' : '红包'}` });
  render();
}

async function onChatClick(t: HTMLElement): Promise<boolean> {
  if (_stage.kind !== 'chat') return false;
  const chatId = _stage.chatId;
  if (t.closest('[data-wx-toggle-info]')) { _showChatInfo = !_showChatInfo; render(); return true; }
  if (t.closest('[data-wx-memory]')) { openSessionMemory(wxSessionId(chatId)); return true; }
  // 把最近聊天摘录加入注入暂存夹
  if (t.closest('[data-wx-inject]')) {
    const chat = getChat(chatId);
    if (chat) {
      const lines = getMessages(chatId).filter(m => !m.recalled && (m.kind === 'text' || m.kind === 'desc' || m.kind === 'voice')).slice(-12)
        .map(m => `${m.senderId === 'me' ? userDisplayName() : (contactName(m.senderId) || chat.name)}：${m.content || ''}`).filter(l => l.split('：').slice(1).join('：')).join('\n');
      if (lines) {
        addToStash('wechat', `微信·${chat.name}`, lines);
        thToast(backfeedToastText(chat.name), 'success');
      } else thToast('这个会话还没有可注入的消息', 'warn');
    }
    return true;
  }
  if (t.closest('[data-wx-more-msgs]')) { _msgLimit += WX_MSG_PAGE; render(); return true; }
  if (t.closest('[data-wx-initiate]')) { await initiateMessage(chatId); return true; }
  if (t.closest('[data-wx-send]')) { await sendCurrentText(); return true; }
  if (t.closest('[data-wx-reply-cancel]')) { _replyTo = null; render(); return true; }
  if (t.closest('[data-wx-sticker]')) { openSheet({ kind: 'sticker', chatId }); return true; }
  if (t.closest('[data-wx-image]')) { openSheet({ kind: 'compose', chatId, mode: 'image' }); return true; }
  if (t.closest('[data-wx-desc]')) { openSheet({ kind: 'compose', chatId, mode: 'desc' }); return true; }
  if (t.closest('[data-wx-voice]')) { openSheet({ kind: 'compose', chatId, mode: 'voice' }); return true; }
  if (t.closest('[data-wx-transfer]')) { sendPay(chatId, 'transfer'); return true; }
  if (t.closest('[data-wx-redpacket]')) { sendPay(chatId, 'redpacket'); return true; }
  if (t.closest('[data-wx-location]')) { sendLocation(chatId); return true; }
  const openMiyu = t.closest('[data-wx-open-miyu]') as HTMLElement | null;
  if (openMiyu) {
    const peer = openMiyu.getAttribute('data-wx-open-miyu') || '';
    const tx = (window as any).__th_world_tangxin__;
    if (tx?.openTangxinForHost) tx.openTangxinForHost(peer, true);
    else if (tx?.openTangxin) tx.openTangxin();
    else thToast('糖心应用未就绪', 'warn');
    return true;
  }
  const payEl = t.closest('[data-wx-pay]') as HTMLElement | null;
  if (payEl) { claimPay(chatId, payEl.getAttribute('data-wx-pay') || ''); return true; }
  // 接听 AI 发起的通话邀请 → 跳通话 app 续聊
  const callEl = t.closest('[data-wx-callanswer]') as HTMLElement | null;
  if (callEl) {
    const chat = getChat(chatId);
    const cid = chat?.contactIds.find(x => x !== 'me') || '';
    updateMessage(chatId, callEl.getAttribute('data-wx-callanswer') || '', { callInvite: false, callStatus: 'answered' });
    const bridge = (window as any).__th_world_call__;
    if (cid && bridge?.openCall) { bridge.openCall(cid); } else { thToast('通话 app 未就绪', 'warn'); render(); }
    return true;
  }
  const avEl = t.closest('[data-wx-msg-av]') as HTMLElement | null;
  if (avEl) { const cid = avEl.getAttribute('data-wx-msg-av') || ''; if (cid && cid !== 'me') setStage({ kind: 'contactProfile', contactId: cid }); return true; }
  const row = t.closest('[data-wx-msg]') as HTMLElement | null;
  if (row) {
    const isOp = !!t.closest('[data-wx-reroll],[data-wx-edit],[data-wx-recall],[data-wx-delmsg],[data-wx-reply],[data-wx-pat],[data-wx-tocal]');
    if (isOp) { await handleMsgOp(chatId, t, row.getAttribute('data-wx-msg') || ''); }
    else { toggleMsgActive(row); }
    return true;
  }
  return false;
}
function toggleMsgActive(row: HTMLElement): void {
  const on = row.classList.contains('thw-wx-msg-active');
  const root = rootEl();
  if (root) root.querySelectorAll('.thw-wx-brow.thw-wx-msg-active').forEach(el => el.classList.remove('thw-wx-msg-active'));
  if (!on) row.classList.add('thw-wx-msg-active');
}
async function handleMsgOp(chatId: string, t: HTMLElement, msgId: string): Promise<void> {
  const msgs = getMessages(chatId);
  const m = msgs.find(x => x.id === msgId); if (!m) return;
  if (t.closest('[data-wx-edit]')) {
    const next = await thPrompt({ title: '编辑内容', value: m.content, multiline: true });
    if (next != null && next.trim()) { syncDropFromMemory(chatId, m); updateMessage(chatId, msgId, { content: next.trim() }); render(); }   // 编辑先剔旧文，避免记忆残留旧版本
    return;
  }
  if (t.closest('[data-wx-recall]')) { updateMessage(chatId, msgId, { recalled: true }); syncDropFromMemory(chatId, m); render(); return; }
  if (t.closest('[data-wx-delmsg]')) { if (await thConfirm({ title: '删除消息', message: '删除这条消息？', danger: true, confirmText: '删除' })) { deleteMessage(chatId, msgId); syncDropFromMemory(chatId, m); render(); } return; }
  if (t.closest('[data-wx-reply]')) {
    const who = m.senderId === 'me' ? '我' : contactName(m.senderId);
    const preview = m.kind === 'text' ? m.content : m.kind === 'image' ? '[图片]' : m.kind === 'voice' ? '[语音]' : m.kind === 'desc' ? '[描述]' : '[消息]';
    _replyTo = { id: msgId, name: who, text: preview };
    render();
    try { (rootEl()?.querySelector('.thw-wx-input') as HTMLElement | null)?.focus(); } catch (e) { void e; }
    return;
  }
  if (t.closest('[data-wx-pat]')) { appendMessage(chatId, { senderId: 'me', kind: 'system', content: `我 拍了拍 ${contactName(m.senderId)}` }); render(); return; }
  if (t.closest('[data-wx-tocal]')) {
    const u = readUnifiedWorldTime();
    const mm = String(u.date || '').match(/(\d{3,4})\D+(\d{1,2})\D+(\d{1,2})/);
    const now = new Date();
    const dateKey = mm
      ? `${mm[1].padStart(4, '0')}-${mm[2].padStart(2, '0')}-${mm[3].padStart(2, '0')}`
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const who = m.senderId === 'me' ? (getChat(chatId)?.name || '好友') : contactName(m.senderId);
    const calApi = (window as any).__th_world_cal__;
    if (calApi?.calPushEvent) {
      calApi.calPushEvent({ dateKey, title: `微信约定 · ${who}`, type: 'tryst', sourceApp: 'wechat', sourceLabel: '微信·约定', note: (m.content || '').slice(0, 120) });
    }
    thToast(`已将与 ${who} 的约定记入世界日历`, 'success');
    return;
  }
  if (t.closest('[data-wx-reroll]')) {
    if (_busy) { thToast('正在生成，请稍候', 'warn'); return; }
    if (!isFeatureOn('wechat', 'reply')) { thToast('「聊天回复」已在 API 设置里关闭', 'warn'); return; }
    const idx = msgs.findIndex(x => x.id === msgId);
    const prevUser = [...msgs.slice(0, idx)].reverse().find(x => x.senderId === 'me' && x.kind === 'text');
    if (!prevUser) { thToast('没有可重新生成的上文', 'warn'); return; }
    // 删掉「上一条我发的文本」之后的整段 AI 回复（含本条），再整轮重生成，
    //   避免只删一条却重生成整轮，导致旧气泡与新气泡叠加（群聊尤甚）。
    const uIdx = msgs.findIndex(x => x.id === prevUser.id);
    msgs.slice(uIdx + 1).forEach(x => { if (x.senderId !== 'me') { syncDropFromMemory(chatId, x); deleteMessage(chatId, x.id); } });
    _pendingUserText = prevUser.content; render();
    await doAiReply(chatId);
    return;
  }
}
// __WX_EVENTS3__
// ---- 通讯录 ----
function startChatWith(id: string): void {
  const c = getContact(id); if (!c) return;
  const exist = listChats().find(ch => ch.kind === 'single' && ch.contactIds[0] === id);
  const chat = exist || createChat({ kind: 'single', name: c.name, contactIds: [id] });
  if (!exist) updateChat(chat.id, { affinity: 50 });
  openChat(chat.id);
}
async function onContactClick(t: HTMLElement): Promise<boolean> {
  if (t.closest('[data-wx-ct-new]')) { _ceDraft = null; openSheet({ kind: 'contactEdit', contactId: null }); return true; }
  if (t.closest('[data-wx-smart-load]')) { await smartLoadContacts(); return true; }
  const editBtn = t.closest('[data-wx-ct-edit]') as HTMLElement | null;
  if (editBtn) { _ceDraft = null; openSheet({ kind: 'contactEdit', contactId: editBtn.getAttribute('data-wx-ct-edit') || null }); return true; }
  const delBtn = t.closest('[data-wx-ct-del]') as HTMLElement | null;
  if (delBtn) { const id = delBtn.getAttribute('data-wx-ct-del') || ''; if (await thConfirm({ title: '删除联系人', message: '删除该联系人？（已建会话不受影响）', danger: true, confirmText: '删除' })) { deleteContact(id); _stage = { kind: 'empty' }; render(); } return true; }
  const chatBtn = t.closest('[data-wx-prof-chat]') as HTMLElement | null;
  if (chatBtn) { startChatWith(chatBtn.getAttribute('data-wx-prof-chat') || ''); return true; }
  const ctRow = t.closest('[data-wx-ct]') as HTMLElement | null;
  if (ctRow) { setStage({ kind: 'contactProfile', contactId: ctRow.getAttribute('data-wx-ct') || '' }); return true; }
  return false;
}
function readCeForm(): Partial<WorldContact> {
  return {
    name: fieldVal('.th-wx-ce-name'), gender: fieldVal('.th-wx-ce-gender') || '女',
    avatar: fieldVal('.th-wx-ce-avatar'),
    appearance: (rootEl()?.querySelector('.th-wx-ce-appearance') as HTMLTextAreaElement | null)?.value || '',
    persona: (rootEl()?.querySelector('.th-wx-ce-persona') as HTMLTextAreaElement | null)?.value || '',
    imageTag: fieldVal('.th-wx-ce-imgtag'), note: fieldVal('.th-wx-ce-note'),
  };
}

// ---- 群资料 ----
function onGroupInfoClick(t: HTMLElement): boolean {
  if (t.closest('[data-wx-group-manage]')) { if (_stage.kind === 'chat') setStage({ kind: 'groupInfo', chatId: _stage.chatId }); return true; }
  if (_stage.kind !== 'groupInfo') return false;
  const chatId = _stage.chatId;
  if (t.closest('[data-wx-gi-save]')) {
    const name = fieldVal('.thw-wx-gi-name'); const vibe = fieldVal('.thw-wx-gi-vibe');
    if (name) updateChat(chatId, { name });
    updateChatSettings(chatId, { groupVibe: vibe || undefined });
    thToast('已保存', 'success'); render(); return true;
  }
  if (t.closest('[data-wx-gm-add]')) {
    const sel = fieldVal('.thw-wx-gm-add-sel'); const chat = getChat(chatId);
    if (sel && chat && !chat.contactIds.includes(sel)) { updateChat(chatId, { contactIds: [...chat.contactIds, sel] }); render(); }
    return true;
  }
  const gmDel = t.closest('[data-wx-gm-del]') as HTMLElement | null;
  if (gmDel) {
    const rid = gmDel.getAttribute('data-wx-gm-del') || ''; const chat = getChat(chatId);
    if (chat) { if (chat.contactIds.length <= 2) { thToast('群聊至少保留 2 人', 'warn'); return true; } updateChat(chatId, { contactIds: chat.contactIds.filter(x => x !== rid) }); render(); }
    return true;
  }
  return false;
}

// ---- 聊天信息抽屉 ----
function onInfoClick(t: HTMLElement): boolean {
  if (_stage.kind !== 'chat') return false;
  const chatId = _stage.chatId;
  if (t.closest('[data-wx-open-profile]')) { const chat = getChat(chatId); if (chat?.kind === 'single') setStage({ kind: 'contactProfile', contactId: chat.contactIds[0] || '' }); return true; }
  if (t.closest('[data-wx-open-chatset]')) { openChatSettingsPrompt(chatId); return true; }
  if (t.closest('[data-wx-del-chat]')) {
    void thConfirm({ title: '删除会话', message: '删除整个会话（含消息）？记忆需在记忆中心单独删除。', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteChat(chatId); go('chats'); } });
    return true;
  }
  const infoMem = t.closest('[data-wx-info-mem]') as HTMLElement | null;
  if (infoMem) { setStage({ kind: 'contactProfile', contactId: infoMem.getAttribute('data-wx-info-mem') || '' }); return true; }
  return false;
}
// 会话生成设置：用一个 prompt 链快速设置常用项（保留轻量；细项在全局设置）
function openChatSettingsPrompt(chatId: string): void {
  openSheet({ kind: 'chatSettings', chatId });
}
function chatSettingsInner(chatId: string): string {
  const chat = getChat(chatId); if (!chat) return '';
  const st = chat.settings;
  const isGroup = chat.kind === 'group';
  return `<div class="thw-wx-form">
    <label class="thw-flabel">角色对「我」的称呼<small>留空＝按人设自由称呼</small><input type="text" class="thw-input th-wx-cs-callme" value="${esc(st.callMe || '')}" placeholder="如 宝/笨蛋/施主"></label>
    <label class="thw-flabel" style="margin-top:10px">角色当下心情／处境<small>留空＝不特别设定</small><input type="text" class="thw-input th-wx-cs-mood" value="${esc(st.mood || '')}" placeholder="如 刚加完班有点累"></label>
    ${isGroup ? `<label class="thw-flabel" style="margin-top:10px">群氛围／群规<input type="text" class="thw-input th-wx-cs-vibe" value="${esc(st.groupVibe || '')}" placeholder="如 仙宫日常吐槽群"></label>` : ''}
    <div class="thw-field" style="margin-top:10px"><div class="thw-flabel">读取酒馆正文楼层数<small>0=不读</small><input type="number" min="0" max="50" class="thw-input th-wx-cs-floors" value="${esc(String(st.readFloors))}"></div></div>
    <div class="thw-field"><div class="thw-flabel">每位每轮最多气泡数<input type="number" min="1" max="12" class="thw-input th-wx-cs-maxbub" value="${esc(String(st.maxBubbles ?? 5))}"></div></div>
    ${isGroup ? `
    ${switchRow('一轮允许多位成员发言', '关＝每轮只一人回', 'th-wx-cs-multi', st.multiSpeaker !== false)}
    <div class="thw-field"><div class="thw-flabel">本轮最多几位发言<input type="number" min="1" max="8" class="thw-input th-wx-cs-maxspk" value="${esc(String(st.maxSpeakers ?? 3))}"></div></div>
    ${switchRow('AI 自选发言角色', '关＝每轮你手动指定发言人', 'th-wx-cs-autospk', st.groupAutoSpeaker !== false)}` : ''}
    ${switchRow('本会话已读回执', '开＝你发的消息显示「已读」', 'th-wx-cs-readreceipt', st.readReceipt !== false)}
    <div class="thw-wx-form-actions"><button class="thw-btn-primary" data-wx-cs-save type="button">${iconHtml('fa-check')} 保存会话设置</button></div>
  </div>`;
}

// ---- 朋友圈 ----
async function onMomentsClick(t: HTMLElement): Promise<boolean> {
  if (t.closest('[data-wx-mo-post]')) { openSheet({ kind: 'momentPost' }); return true; }
  if (t.closest('[data-wx-mo-aipost]')) { await aiPostMoment(); return true; }
  if (t.closest('[data-wx-more-mo]')) { _moLimit += WX_MO_PAGE; render(); return true; }
  const moEl = t.closest('[data-wx-mo]') as HTMLElement | null;
  if (!moEl) return false;
  const moId = moEl.getAttribute('data-wx-mo') || '';
  if (t.closest('[data-wx-mo-like]')) { toggleMomentLike(moId, 'me'); render(); return true; }
  if (t.closest('[data-wx-mo-del]')) { if (await thConfirm({ title: '删除动态', message: '删除这条动态？', danger: true, confirmText: '删除' })) { deleteMoment(moId); render(); } return true; }
  if (t.closest('[data-wx-mo-cm]')) {
    const text = await thPrompt({ title: '评论', message: '评论：' });
    if (text != null && text.trim()) { addMomentComment(moId, 'me', text.trim()); render(); void echoMoment(moId); }
    return true;
  }
  if (t.closest('[data-wx-mo-aicm]')) { await echoMoment(moId); return true; }
  return false;
}
function pickContactId(msg: string): Promise<string | null> {
  const cs = getContacts().filter(c => !c.isUser);
  if (!cs.length) { thToast('通讯录还没有联系人', 'warn'); return Promise.resolve(null); }
  return thChoose({
    title: '选择联系人',
    message: msg.replace(/（输入序号）/, ''),
    options: cs.map((c, i) => ({
      value: c.id,
      label: c.name,
      desc: [c.relationship, (c.persona || '').slice(0, 40)].filter(Boolean).join(' · '),
      primary: i === 0,
    })),
  });
}
async function aiPostMoment(): Promise<void> {
  if (_busy) { thToast('正在生成，请稍候', 'warn'); return; }
  if (!isFeatureOn('wechat', 'momentPost')) { thToast('「角色发朋友圈」已在 API 设置里关闭', 'warn'); return; }
  const cid = await pickContactId('选择要发动态的角色：'); if (!cid || _busy) return;
  const c = getContact(cid); if (!c) return;
  _busy = true; render(); thToast(`${c.name} 正在发动态…`, 'info');
  let newMoId = '';
  try {
    const text = await chatGenerate({
      system: fillVars(getPromptText('wechat.moment_post'), { name: c.name }) + '\n' + fullPersona(c) + '\n\n' + timeDirective(),
      jailbreak: wxJailbreak(), user: '发一条此刻心情的朋友圈。', promptId: 'wechat.moment_post',
      qualityBlocks: QUALITY_DIALOGUE,
    });
    if (text.trim()) newMoId = addMoment({ authorId: cid, text: text.trim().replace(/^["「]|["」]$/g, '') }).id;
    thToast('已发布', 'success');
  } catch (err) {
    if (err instanceof StaleWorldRequestError) return;
    thToast('生成失败：' + (err instanceof Error ? err.message : String(err)), 'error');
  }
  finally { _busy = false; render(); }
  // 角色发圈后让熟人圈来评论（echoMoment 据 authorId 走 moment_comment 语境）。放在 finally 后避免 _busy 竞争。
  if (newMoId && isFeatureOn('wechat', 'momentEcho')) void echoMoment(newMoId);
}
// 熟人圈回响：「我」/某人发圈后，让通讯录熟人来评论、互相接话。
async function echoMoment(moId: string): Promise<void> {
  if (_busy) { thToast('正在生成，请稍候', 'warn'); return; }
  if (!isFeatureOn('wechat', 'momentEcho')) { thToast('「朋友圈回响」已在 API 设置里关闭', 'warn'); return; }
  const mo = listMoments().find(x => x.id === moId); if (!mo) return;
  const all = getContacts().filter(c => !c.isUser);
  if (!all.length) { thToast('通讯录还没有熟人', 'warn'); return; }
  const count = planCount('wechat', 'momentEchoCount');
  const participants = all.slice(0, Math.min(8, all.length));
  _busy = true; render(); thToast('熟人正在评论…', 'info');
  try {
    const roster = participants.map(c => `【${c.name}】${(c.persona || '').slice(0, 100)}`).join('\n');
    // 按发圈者选提示词——「我」发圈→熟人圈回响(moment_echo)；某角色发圈→别人来评(moment_comment)。
    // 据 authorId 落地两条提示词各自的语境。
    const tplId = mo.authorId === 'me' ? 'wechat.moment_echo' : 'wechat.moment_comment';
    const raw = await chatGenerate({
      system: fillVars(getPromptText(tplId), { roster, moment: `${contactName(mo.authorId)}：${mo.text}`, count }) + '\n\n' + timeDirective(),
      jailbreak: wxJailbreak(), user: '请生成评论。',
      promptId: tplId,
      jsonSchema: { type: 'object', properties: { comments: { type: 'array', items: { type: 'object', properties: { speaker: { type: 'string' }, text: { type: 'string' }, replyTo: { type: 'string' } }, required: ['speaker', 'text'] } } }, required: ['comments'] },
      qualityBlocks: QUALITY_DIALOGUE,
    });
    const obj = parseLooseJson(raw);
    const list = obj && Array.isArray(obj.comments) ? obj.comments : null;
    let n = 0;
    if (list) {
      for (const cm of list) {
        const c = participants.find(p => p.name === String(cm?.speaker).trim());
        const text = String(cm?.text ?? '').trim();
        if (c && text) { addMomentComment(moId, c.id, text, String(cm?.replyTo || '').trim() || undefined); n++; }
      }
    }
    if (!n) { thToast('评论解析失败，未写入朋友圈', 'error'); return; }
    thToast('熟人来评论了', 'success');
  } catch (err) {
    if (err instanceof StaleWorldRequestError) return;
    thToast('生成失败：' + (err instanceof Error ? err.message : String(err)), 'error');
  }
  finally { _busy = false; render(); }
}
// __WX_EVENTS4__
// ---- 设置页点击 ----
async function onSettingsClick(t: HTMLElement): Promise<boolean> {
  if (_stage.kind !== 'settings') return false;
  // API 利用面板（设置内联）：reset 按钮 / feature 复选框点击
  if (t.closest('[data-apiplan-app]')) {
    const reset = t.closest('[data-apiplan-reset]');
    if (bindApiPlanPanel({ target: t } as unknown as Event)) { if (reset) render(); return true; }
  }
  // 世界书写入设置（折叠在注入面板里的 wb-sync 子面板）：恢复默认 / 管理条目
  if (t.closest('[data-wbsync-app]')) { if (bindWbSyncPanel({ target: t } as unknown as Event)) return true; }
  // 注入片段面板（设置内联）：预览 / 立即同步
  if (t.closest('[data-inj-app]')) { if (bindInjectPlanPanel({ target: t } as unknown as Event)) return true; }
  // 本 app 记忆总结设置面板
  if (t.closest('[data-amem-app]')) { if (bindAppMemPanel({ target: t } as unknown as Event)) return true; }
  // 时间线模式
  const tl = t.closest('[data-wx-timeline]') as HTMLElement | null;
  if (tl) { updateWxSettings({ timelineMode: tl.getAttribute('data-wx-timeline') as any }); render(); return true; }
  if (t.closest('[data-wx-sync-worldtime]')) {
    const now = readWorldClock();
    if (!now) { thToast('未从状态栏读到世界时间', 'warn'); return true; }
    updateWxSettings({ worldAnchorText: now, worldAnchorTs: Date.now() }); render();
    thToast(`世界时间锚点已同步为「${now}」`, 'success'); return true;
  }
  if (t.closest('[data-wx-set-wbinject]')) { openSheet({ kind: 'wbInject' }); return true; }
  if (t.closest('[data-wx-set-stickers]')) { openSheet({ kind: 'stickerMgr' }); return true; }
  if (t.closest('[data-wx-set-avatars]')) { openSheet({ kind: 'avatarMgr' }); return true; }
  const promptEdit = t.closest('[data-wx-prompt-edit]') as HTMLElement | null;
  if (promptEdit) { openSheet({ kind: 'prompt', id: promptEdit.getAttribute('data-wx-prompt-edit') || '' }); return true; }
  if (t.closest('[data-wx-set-appearance-save]')) {
    updateWxSettings({ chatBg: fieldVal('.th-wx-set-chatbg'), bubbleCss: fieldVal('.th-wx-set-css') });
    applyWxAppearance(); thToast('外观已保存', 'success'); return true;
  }
  if (t.closest('[data-wx-set-syncfloor]')) {
    const cur = getTavernFloorCount();
    // 记录楼层统一修正主动触发基准（maybeProactiveByFloor 读 proactiveLastFloor）。
    updateWxSettings({ proactiveLastFloor: cur, lastFloor: cur });
    render(); thToast(`已把记录楼层修正为 ${cur}`, 'success'); return true;
  }
  if (t.closest('[data-wx-set-clear-chats]')) { if (await thConfirm({ title: '清理聊天', message: '清空全部聊天与消息？联系人和朋友圈保留。', danger: true, confirmText: '清空' })) { clearAllChats(); _stage = { kind: 'settings' }; render(); thToast('已清理聊天', 'success'); } return true; }
  if (t.closest('[data-wx-set-clear-moments]')) { if (await thConfirm({ title: '清理朋友圈', message: '清空全部朋友圈动态？', danger: true, confirmText: '清空' })) { clearAllMoments(); render(); thToast('已清理朋友圈', 'success'); } return true; }
  if (t.closest('[data-wx-set-reset]')) { if (await thConfirm({ title: '全部重置', message: '聊天、朋友圈、表情、设置、钱包都会清空，确定？', danger: true, confirmText: '重置' })) { resetAllWechat(); go('me'); thToast('已全部重置', 'success'); } return true; }
  return false;
}

// ---- 发起会话创建 ----
function createFromPicks(): void {
  const root = rootEl(); if (!root) return;
  const picks = [...root.querySelectorAll('.th-wx-pick:checked')].map(el => (el as HTMLInputElement).value);
  if (!picks.length) { thToast('请至少选择一个联系人', 'warn'); return; }
  if (picks.length === 1) {
    const c = getContact(picks[0]); if (!c) return;
    const existing = listChats().find(ch => ch.kind === 'single' && ch.contactIds.length === 1 && ch.contactIds[0] === c.id);
    if (existing) {
      closeSheet(); openChat(existing.id);
      return;
    }
    const chat = createChat({ kind: 'single', name: c.name, contactIds: picks });
    updateChat(chat.id, { affinity: 50 });
    closeSheet(); openChat(chat.id);
  } else {
    const nameInput = fieldVal('.th-wx-group-name');
    const auto = picks.map(id => getContact(id)?.name || '').filter(Boolean).slice(0, 3).join('、');
    const chat = createChat({ kind: 'group', name: nameInput || `${auto}${picks.length > 3 ? ' 等' : ''}的群聊`, contactIds: picks });
    closeSheet(); openChat(chat.id);
  }
}

// ---- sheet 内点击 ----
async function onSheetClick(t: HTMLElement, e?: Event): Promise<boolean> {
  if (!_sheet) return false;
  if (_sheet.kind === 'apiPlan') { if (bindApiPlanPanel({ target: t } as unknown as Event)) return true; }
  if (_sheet.kind === 'newChat') { if (t.closest('[data-wx-create]')) { createFromPicks(); return true; } return false; }
  if (_sheet.kind === 'compose') {
    const wantReply = !!t.closest('[data-wx-compose-send-reply]');
    if (t.closest('[data-wx-compose-send]') || wantReply) {
      const chatId = _sheet.chatId; const mode = _sheet.mode;
      const text = (rootEl()?.querySelector('.th-wx-compose-input') as HTMLTextAreaElement | null)?.value.trim() || '';
      if (!text) { thToast('写点什么', 'warn'); return true; }
      if (mode === 'image') {
        const ui = getUserInfo();
        const placed = appendMessage(chatId, { senderId: 'me', kind: 'image', content: text, imgTags: ui.naiTags || undefined });
        void tryRenderImage(chatId, placed.id, text, ui.naiTags || '');
      } else if (mode === 'voice') {
        appendMessage(chatId, { senderId: 'me', kind: 'voice', content: text, voiceSec: Math.max(1, Math.min(60, Math.round(text.length / 3))) });
      } else {
        appendMessage(chatId, { senderId: 'me', kind: 'desc', content: text });
      }
      closeSheet();
      if (wantReply && isFeatureOn('wechat', 'reply') && !_busy) {
        _pendingUserText = `[${mode === 'image' ? '图片' : mode === 'voice' ? '语音' : '描述'}] ${text}`;
        void doAiReply(chatId);
      }
      return true;
    }
    return false;
  }
  if (_sheet.kind === 'momentPost') {
    if (t.closest('[data-wx-mo-submit]')) {
      const text = (rootEl()?.querySelector('.th-wx-mo-text') as HTMLTextAreaElement | null)?.value.trim() || '';
      if (!text) { thToast('写点什么', 'warn'); return true; }
      const img = fieldVal('.th-wx-mo-img');
      const mo = addMoment({ authorId: 'me', text, imageUrl: img || undefined });
      closeSheet(); thToast('已发表', 'success');
      void echoMoment(mo.id);
      return true;
    }
    return false;
  }
  if (_sheet.kind === 'chatSettings') {
    if (t.closest('[data-wx-cs-save]')) {
      const chatId = _sheet.chatId; const chat = getChat(chatId);
      const isGroup = chat?.kind === 'group';
      const patch: Partial<import('../../lib/world/wechat-store').WxChatSettings> = {
        callMe: fieldVal('.th-wx-cs-callme') || undefined,
        mood: fieldVal('.th-wx-cs-mood') || undefined,
        readFloors: Math.max(0, Math.min(50, Math.floor(Number(fieldVal('.th-wx-cs-floors')) || 0))),
        maxBubbles: Math.max(1, Math.min(12, Math.floor(Number(fieldVal('.th-wx-cs-maxbub')) || 5))),
        readReceipt: !!(rootEl()?.querySelector('.th-wx-cs-readreceipt') as HTMLInputElement | null)?.checked,
      };
      if (isGroup) {
        patch.groupVibe = fieldVal('.th-wx-cs-vibe') || undefined;
        patch.multiSpeaker = !!(rootEl()?.querySelector('.th-wx-cs-multi') as HTMLInputElement | null)?.checked;
        patch.maxSpeakers = Math.max(1, Math.min(8, Math.floor(Number(fieldVal('.th-wx-cs-maxspk')) || 3)));
        patch.groupAutoSpeaker = !!(rootEl()?.querySelector('.th-wx-cs-autospk') as HTMLInputElement | null)?.checked;
      }
      updateChatSettings(chatId, patch);
      closeSheet(); thToast('已保存会话设置', 'success'); render();
      return true;
    }
    return false;
  }
  if (_sheet.kind === 'contactEdit') {
    if (t.closest('[data-wx-ce-wb]')) { _ceDraft = { ...readCeForm(), id: _sheet.contactId || undefined }; openSheet({ kind: 'wbPick' }); return true; }
    if (t.closest('[data-wx-ce-save]')) {
      const f = readCeForm();
      if (!f.name) { thToast('请填昵称', 'warn'); return true; }
      const id = _sheet.contactId;
      const existing = id ? getContact(id) : null;
      upsertContact({ id: id || undefined, source: existing?.source || 'custom', sourceRef: existing?.sourceRef, name: f.name!, gender: f.gender, avatar: f.avatar || undefined, appearance: f.appearance || undefined, persona: f.persona, imageTag: f.imageTag || undefined, note: f.note || undefined });
      _ceDraft = null; closeSheet(); thToast('已保存联系人', 'success'); render();
      return true;
    }
    return false;
  }
  if (_sheet.kind === 'wbPick') {
    const ent = t.closest('[data-wx-wb-ent]') as HTMLElement | null;
    if (ent) {
      const name = ent.getAttribute('data-wb-name') || ''; const content = ent.getAttribute('data-wb-content') || '';
      _ceDraft = { ...(_ceDraft || {}), persona: content, name: (_ceDraft?.name || name) };
      openSheet({ kind: 'contactEdit', contactId: _ceDraft.id || null });
      thToast(`已载入条目「${name}」到角色设定`, 'success');
      return true;
    }
    return false;
  }
  if (_sheet.kind === 'prompt') {
    const id = _sheet.id;
    // AI 重写本条提示词，填回 textarea
    const _peTa = rootEl()?.querySelector('.th-wx-prompt-text') as HTMLTextAreaElement | null;
    if (e && _peTa && bindAiPromptEditor(e, () => _peTa.value, (text) => { _peTa.value = text; })) return true;
    if (t.closest('[data-wx-prompt-save]')) { const txt = (rootEl()?.querySelector('.th-wx-prompt-text') as HTMLTextAreaElement | null)?.value ?? ''; if (!txt.trim()) { thToast('提示词不能为空；需要默认内容时请点恢复默认', 'warn'); return true; } setPromptOverride(id, txt); thToast('已保存提示词', 'success'); closeSheet(); return true; }
    if (t.closest('[data-wx-prompt-reset]')) { if (!confirmPromptDraftDiscard(rootEl(), id, '.th-wx-prompt-text')) return true; resetPrompt(id); thToast('已恢复默认', 'success'); render(); return true; }
    return false;
  }
  if (_sheet.kind === 'sticker' || _sheet.kind === 'stickerMgr') {
    // 分类 tab：只换网格内容，不整块重渲染 —— 整块重建会让 tab 条跳位、滚动回到顶部
    const tabBtn = t.closest('[data-wx-st-cat]') as HTMLElement | null;
    if (tabBtn) {
      _stCat = tabBtn.getAttribute('data-wx-st-cat') || 'all';
      rootEl()?.querySelectorAll('.thw-wx-stp-tab').forEach(el => {
        el.classList.toggle('on', el.getAttribute('data-wx-st-cat') === _stCat);
      });
      const gridEl = rootEl()?.querySelector('[data-wx-st-grid]') as HTMLElement | null;
      if (gridEl) {
        gridEl.classList.toggle('is-chips', chipLayout(_stCat));
        gridEl.innerHTML = stickerGridHtml(_stCat);
        const sc = gridEl.parentElement; if (sc) sc.scrollTop = 0;
      }
      const det = rootEl()?.querySelector('.thw-wx-stp-add') as HTMLDetailsElement | null;
      if (det && _stCat === 'mine') det.open = true;
      return true;
    }
    const delBtn = t.closest('[data-wx-st-del]') as HTMLElement | null;
    if (delBtn) {
      deleteSticker(delBtn.getAttribute('data-wx-st-del') || '');
      const gridEl = rootEl()?.querySelector('[data-wx-st-grid]') as HTMLElement | null;
      if (gridEl) gridEl.innerHTML = stickerGridHtml(_stCat);
      thToast('已删除', 'success');
      return true;
    }
    if (t.closest('[data-wx-st-add]')) {
      const name = fieldVal('.th-wx-st-name'); const url = fieldVal('.th-wx-st-url'); const desc = fieldVal('.th-wx-st-desc');
      if (!name && !url) { thToast('填表情名或图片 URL', 'warn'); return true; }
      _stCat = 'mine';   // 加完直接落到「我的」，能立刻看到刚加的那个
      addSticker(name || '表情', url || undefined, desc || undefined); render(); thToast('已加入收藏', 'success'); return true;
    }
    if (_sheet.kind === 'sticker') {
      const cell = t.closest('[data-wx-st]') as HTMLElement | null;
      if (cell) { const s = getStickers().find(x => x.id === cell.getAttribute('data-wx-st')); if (s) appendMessage(_sheet.chatId, { senderId: 'me', kind: 'sticker', content: s.name, imageUrl: s.url }); closeSheet(); return true; }
    }
    return false;
  }
  if (_sheet.kind === 'avatarMgr') {
    if (t.closest('[data-wx-avm-save]')) {
      const root = rootEl(); if (!root) return true;
      root.querySelectorAll('.th-wx-avm-url').forEach(el => { const inp = el as HTMLInputElement; const cid = inp.getAttribute('data-wx-avm-cid') || ''; const c = getContact(cid); if (c) upsertContact({ ...c, avatar: inp.value.trim() }); });
      root.querySelectorAll('.th-wx-avm-gender').forEach(el => { const sel = el as HTMLSelectElement; const cid = sel.getAttribute('data-wx-avm-gid') || ''; const c = getContact(cid); if (c) upsertContact({ ...c, gender: sel.value }); });
      thToast('头像与性别已保存', 'success'); closeSheet(); return true;
    }
    return false;
  }
  if (_sheet.kind === 'wbInject') { if (t.closest('[data-wx-wbi-save]')) { const n = (getWxSettings().worldbookEntryKeys || []).length; thToast(`已选 ${n} 个条目`, 'success'); closeSheet(); render(); } return true; }
  if (_sheet.kind === 'promptList') { const editBtn = t.closest('[data-wx-prompt-edit]') as HTMLElement | null; if (editBtn) { openSheet({ kind: 'prompt', id: editBtn.getAttribute('data-wx-prompt-edit') || '' }); return true; } return false; }
  return false;
}

// ---- change 事件 ----
async function onChange(e: Event): Promise<void> {
  const t = e.target as HTMLElement;
  if (!t) return;
  // 世界书选书 → 列条目
  if (t.classList.contains('th-wx-wb-book')) { await onWbBookChange((t as HTMLSelectElement).value); return; }
  // sheet 内通用面板
  if (_sheet?.kind === 'apiPlan') { bindApiPlanPanelChange(e); return; }
  // API 利用面板（设置内联）：feature 复选框 / 数量项即时落库
  if (!_sheet && t.closest('[data-apiplan-app]')) { if (bindApiPlanPanelChange(e)) return; }
  // 世界书写入设置（折叠在注入面板里的 wb-sync 子面板）：select/number 改值即存
  if (!_sheet && t.closest('[data-wbsync-app]')) { if (bindWbSyncPanelChange(e)) return; }
  // 注入片段面板（设置内联）：开关 / 方式即时落库
  if (!_sheet && t.closest('[data-inj-app]')) { if (bindInjectPlanPanelChange(e)) return; }
  // 本 app 记忆总结设置面板
  if (!_sheet && t.closest('[data-amem-app]')) { bindAppMemPanel(e); }
  // 聊天信息抽屉
  if (t.classList.contains('thw-wx-info-mute') && _stage.kind === 'chat') { updateChat(_stage.chatId, { muted: (t as HTMLInputElement).checked }); render(); return; }
  if (t.classList.contains('thw-wx-info-pin') && _stage.kind === 'chat') { toggleChatPin(_stage.chatId); render(); return; }
  if (t.classList.contains('thw-wx-aff-slider') && _stage.kind === 'chat') { updateChat(_stage.chatId, { affinity: Number((t as HTMLInputElement).value) }); render(); return; }
  // 设置开关
  if (t.classList.contains('th-wx-set-affinity')) { updateWxSettings({ affinityAffects: (t as HTMLInputElement).checked }); return; }
  if (t.classList.contains('th-wx-set-sync')) { updateWxSettings({ syncEnabled: (t as HTMLInputElement).checked }); return; }
  if (t.classList.contains('th-wx-set-memory')) { updateWxSettings({ memoryEnabled: (t as HTMLInputElement).checked }); return; }
  if (t.classList.contains('th-wx-set-proactive')) { updateWxSettings({ proactiveEnabled: (t as HTMLInputElement).checked }); return; }
  if (t.classList.contains('th-wx-set-readreceipt')) { updateWxSettings({ readReceiptDefault: (t as HTMLInputElement).checked }); return; }
  if (t.classList.contains('th-wx-set-recallvis')) { updateWxSettings({ recallVisible: (t as HTMLInputElement).checked }); return; }
  if (t.classList.contains('th-wx-set-auto')) { updateWxSettings({ autoEnabled: (t as HTMLInputElement).checked }); return; }
  if (t.classList.contains('th-wx-set-floors')) { updateWxSettings({ readFloorsGlobal: Math.max(0, Math.floor(Number((t as HTMLInputElement).value) || 0)) }); return; }
  if (t.classList.contains('th-wx-set-injcount')) { updateWxSettings({ injectMsgCount: Math.max(1, Math.min(100, Math.floor(Number((t as HTMLInputElement).value) || 12))) }); return; }   // 注入条数
  if (t.classList.contains('th-wx-set-modays')) { updateWxSettings({ momentsVisibleDays: Math.max(0, Math.floor(Number((t as HTMLInputElement).value) || 0)) }); return; }
  if (t.classList.contains('th-wx-set-interval')) { updateWxSettings({ autoInterval: Math.max(1, Math.min(200, Math.floor(Number((t as HTMLInputElement).value) || 20))) }); return; }
  if (t.classList.contains('th-wx-worldanchor')) { updateWxSettings({ worldAnchorText: (t as HTMLInputElement).value.trim(), worldAnchorTs: Date.now() }); return; }
}
async function onWbBookChange(book: string): Promise<void> {
  const box = rootEl()?.querySelector('.th-wx-wb-entries') as HTMLElement | null;
  if (!box) return;
  if (!book) { box.innerHTML = '<div class="thw-set-hint">先选一本世界书</div>'; return; }
  box.innerHTML = '<div class="thw-set-hint">加载中…</div>';
  const entries = await listWorldbookEntries(book);
  if (!_sheet || _sheet.kind !== 'wbPick') return;
  if (!entries.length) { box.innerHTML = '<div class="thw-set-hint">这本世界书没有条目</div>'; return; }
  box.innerHTML = entries.map(en => `<button class="thw-wx-wb-ent" type="button" data-wx-wb-ent data-wb-book="${esc(book)}" data-wb-uid="${esc(String(en.uid))}" data-wb-name="${esc(en.name)}" data-wb-content="${esc(en.content)}"><span class="thw-wx-wb-ent-name">${esc(en.name)}${en.enabled ? '' : ' <small>(禁用)</small>'}</span><span class="thw-wx-wb-ent-preview">${esc(en.content.slice(0, 80))}</span></button>`).join('');
}
// __WX_TAIL__
// ==================== 智能加载 / 钱包评估 / 外观 / 自动触发 ====================
function readCharCardText(): string {
  try {
    const w = window as any;
    const RC = w.RawCharacter || (getRootW() as any)?.RawCharacter;
    const card = RC?.find ? RC.find({ name: 'current' }) : null;
    if (!card) return '';
    const data = card.data || card;
    const parts = [
      data.description && `【角色描述】${data.description}`,
      data.personality && `【性格】${data.personality}`,
      (data.scenario || card.scenario) && `【场景】${data.scenario || card.scenario}`,
      data.first_mes && `【开场白】${String(data.first_mes).slice(0, 600)}`,
    ].filter(Boolean) as string[];
    const book = data.character_book?.entries;
    if (Array.isArray(book) && book.length) {
      const entries = book.slice(0, 30).map((en: any) => {
        const key = (en.comment || (Array.isArray(en.keys) ? en.keys.join('/') : '') || '').toString();
        return `${key ? `【${key}】` : ''}${String(en.content || '').slice(0, 300)}`;
      }).filter(Boolean).join('\n');
      if (entries) parts.push('【角色内嵌设定】\n' + entries);
    }
    return parts.join('\n\n');
  } catch (e) { void e; return ''; }
}
// applyWxAppearance 已拆至 ./wechat-appearance.ts（强制 .thw-wx-app 作用域与安全 URL 清洗）
async function smartLoadContacts(): Promise<void> {
  if (_busy) { thToast('正在处理，请稍候', 'info'); return; }
  if (!isFeatureOn('wechat', 'loadContacts')) { thToast('「智能加载联系人」已在 API 设置里关闭', 'warn'); return; }
  if (!await thConfirm({ title: '智能加载联系人', message: '从角色卡、勾选世界书和最近聊天记录中，让 AI 提取出现过的人物，自动加为联系人？（只补充新联系人，不覆盖已有的。）', confirmText: '开始' })) return;
  if (_busy) return;
  _busy = true; render(); thToast('正在智能加载联系人…', 'info');
  try {
    const card = readCharCardText();
    const wb = await buildWorldbookInject();
    const floors = readTavernFloors(20);
    const userName = userDisplayName();
    const system = getPromptText('wechat.loadContacts')
      + '\n\n严格只输出 JSON：{"contacts":[{"name":"全名","gender":"男/女","relation":"与我的关系","persona":"一句话人设"}],"groups":[{"name":"群名","members":["成员名"]}]}。'
      + '不要把「' + userName + '」(也就是「我」自己) 列进去。没有就给空数组。';
    const user = [card && '【角色卡】\n' + card, wb && wb, floors && '【最近聊天记录】\n' + floors, `【我的微信昵称】${userName}`].filter(Boolean).join('\n\n');
    const raw = await chatGenerate({ system, jailbreak: wxJailbreak(), user, promptId: 'wechat.loadContacts' });
    const data = parseLooseJson(raw);
    if (!data) { thToast('解析失败，AI 没有返回有效结果', 'error'); return; }
    let added = 0;
    const existing = getContacts();
    const norm = (n: string) => n.trim().replace(/[（(].*$/, '').toLowerCase();
    const has = (n: string) => existing.some(c => norm(c.name) === norm(n)) || norm(n) === norm(userName);
    for (const c of (Array.isArray(data.contacts) ? data.contacts : [])) {
      if (!c?.name || has(c.name)) continue;
      upsertContact({ source: 'custom', name: String(c.name).trim(), gender: c.gender === '男' ? '男' : c.gender === '女' ? '女' : undefined, persona: [c.relation && `关系：${c.relation}`, c.persona].filter(Boolean).join('；') || undefined });
      existing.push({ name: c.name } as WorldContact); added++;
    }
    let groupAdded = 0;
    // 必须在上面的 upsertContact 循环之后重读一次：新联系人的 id 只在落库后才有
    // （:2266 的 existing 是写入前的快照，push 进去的条目没有 id）。
    const idByNorm = new Map<string, string>();
    for (const c of getContacts()) if (!idByNorm.has(norm(c.name))) idByNorm.set(norm(c.name), c.id);
    for (const g of (Array.isArray(data.groups) ? data.groups : [])) {
      if (!g?.name || !Array.isArray(g.members) || !g.members.length) continue;
      const memberIds = g.members.map((mn: string) => idByNorm.get(norm(mn))).filter(Boolean) as string[];
      if (memberIds.length >= 2) { createChat({ kind: 'group', name: String(g.name).trim(), contactIds: memberIds }); groupAdded++; }
    }
    thToast(`已加载 ${added} 位联系人${groupAdded ? `、${groupAdded} 个群` : ''}`, 'success');
    _rail = 'contacts'; _stage = { kind: 'empty' }; render();
  } catch (err) {
    if (err instanceof StaleWorldRequestError) return;
    thToast('加载失败：' + (err instanceof Error ? err.message : String(err)), 'error');
  }
  finally { _busy = false; render(); }
}
async function evalWallet(): Promise<void> {
  if (_busy) { thToast('正在处理，请稍候', 'info'); return; }
  if (!isFeatureOn('wechat', 'walletEval')) { thToast('「钱包资产评估」已在 API 设置里关闭', 'warn'); return; }
  _busy = true; render(); thToast('正在评估资产…', 'info');
  try {
    const card = readCharCardText();
    const wb = await buildWorldbookInject();
    const system = getPromptText('wechat.walletEval') + '\n严格只输出 JSON：{"reasoning":"评估理由（50字内）","amount":数字}。amount 是微信零钱余额（元）。';
    const user = [card && '【角色卡】\n' + card, wb].filter(Boolean).join('\n\n') || '一个普通人。';
    const raw = await chatGenerate({ system, jailbreak: wxJailbreak(), user, promptId: 'wechat.walletEval' });
    const data = parseLooseJson(raw);
    const amount = Number(data?.amount);
    const reasoning = String(data?.reasoning || '').trim();
    if (!Number.isFinite(amount) || amount < 0 || !reasoning) {
      thToast('资产评估返回无效结果，未修改余额', 'error');
      return;
    }
    updateWallet({ balance: amount, evaluated: true, report: reasoning });
    thToast(`评估完成`, 'success'); render();
  } catch (err) {
    if (err instanceof StaleWorldRequestError) return;
    thToast('评估失败：' + (err instanceof Error ? err.message : String(err)), 'error');
  }
  finally { _busy = false; render(); }
}
// 钱包按钮点击分派工具函数。
function bindWalletClicks(t: HTMLElement): boolean {
  if (_stage.kind !== 'wallet') return false;
  if (t.closest('[data-wx-wallet-eval]')) { void evalWallet(); return true; }
  if (t.closest('[data-wx-wallet-save]')) { const v = Math.max(0, Number(fieldVal('.th-wx-wallet-manual')) || 0); updateWallet({ balance: v, evaluated: true }); thToast('余额已保存', 'success'); render(); return true; }
  return false;
}
function bindProfileClicks(t: HTMLElement): boolean {
  if (_stage.kind !== 'profileEdit') return false;
  if (t.closest('[data-wx-pe-save]')) {
    updateUserInfo({ avatar: fieldVal('.th-wx-pe-avatar'), name: fieldVal('.th-wx-pe-name'), wxid: fieldVal('.th-wx-pe-wxid'), signature: fieldVal('.th-wx-pe-sign'), naiTags: fieldVal('.th-wx-pe-tags') });
    thToast('资料已保存', 'success'); setStage({ kind: 'me' }); return true;
  }
  return false;
}
// 楼层自动触发：开 APP 时检查正文楼层增量，达阈值随机挑一个会话让对方主动找你。
async function maybeProactiveByFloor(): Promise<void> {
  try {
    if (!shouldAutoTrigger('wechat')) return;   // 全局急停
    const s = getWxSettings();
    if (!s.autoEnabled || s.proactiveEnabled === false || !isFeatureOn('wechat', 'proactive')) return;
    const interval = s.autoInterval || 0; if (interval <= 0) return;   // 用「自动触发」自己的间隔（autoInterval）
    const cur = getTavernFloorCount();
    if (cur <= 0) return;
    if (cur - (s.proactiveLastFloor || 0) < interval) return;
    const chats = listChats(); if (!chats.length) return;
    const pick = chats[Math.floor(Math.random() * chats.length)];
    thToast('正文推进，有人想找你了…', 'info');
    if (await initiateMessage(pick.id)) updateWxSettings({ proactiveLastFloor: cur, lastFloor: cur });
  } catch (e) { void e; }
}

// ==================== 入口 + 注册 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-comment-dots')} 微信`, phoneShellHtml({ rid: RID, appClass: 'th-wx' }), {
    maxWidth: 'min(1120px,96vw)', reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  applyWxAppearance();
  render();
}
export function openWechat(): void {
  _sheet = null; _ceDraft = null; _showChatInfo = false;
  go('chats');
  openApp();
  void maybeProactiveByFloor();
}
registerWorldApp({
  id: 'wechat', name: '微信', icon: 'fa-comment-dots', accent: 'linear-gradient(135deg,#07c160,#10b981)', order: 10,
  open: openWechat,
  unread: () => { try { return totalUnread(); } catch (e) { void e; return 0; } },
  wbKeys: () => { try { return getWxSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } },   // 集中注入本 app 绑定条目
});

// 自动触发登记（微信用 autoEnabled 布尔闸 + proactive 前置；间隔0=关，>0=开并设间隔）
registerAutoAgent({
  id: 'wechat', name: '微信', icon: 'fa-comment-dots', desc: '每 N 楼自动让对方主动找你一次',
  getInterval: () => { try { const s = getWxSettings(); return s.autoEnabled ? (s.autoInterval || 20) : 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { if (n > 0) updateWxSettings({ autoEnabled: true, autoInterval: n }); else updateWxSettings({ autoEnabled: false }); },
  getLastFloor: () => { try { return getWxSettings().proactiveLastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { const chats = listChats(); if (!chats.length) { return; } void initiateMessage(chats[Math.floor(Math.random() * chats.length)].id); },
});
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_wechat__ = { openWechat, pushExternalContact, pushContactMessage };
} catch (e) { void e; }

// ==================== 跨 app 给已有通讯录好友发消息（淘宝送礼/美团投喂/饭搭子约饭） ====================
export function pushContactMessage(opts: {
  contactId?: string;
  name?: string;
  text: string;
  sender?: 'me' | 'peer';
  sourceRef?: string;
  persona?: string;
}): { contactId: string; chatId: string } | null {
  try {
    const body = String(opts?.text || '').trim();
    if (!body) return null;
    const all = getContacts().filter(c => !c.isUser);
    const contact = (opts.contactId ? all.find(c => c.id === opts.contactId) : undefined)
      || (opts.name ? all.find(c => c.name === opts.name) : undefined);
    if (!contact) {
      if (!opts.name) return null;
      const ext = pushExternalContact({
        sourceRef: opts.sourceRef || `cross:${encodeURIComponent(opts.name)}`,
        name: opts.name,
        persona: opts.persona || '',
        greeting: opts.sender === 'me' ? undefined : body,
      });
      if (!ext) return null;
      if (opts.sender === 'me') {
        appendMessage(ext.chatId, { senderId: 'me', kind: 'text', content: body });
        try { if (rootEl()) render(); } catch (e) { void e; }
      }
      return { contactId: ext.contactId, chatId: ext.chatId };
    }
    const existChat = listChats().find(ch => ch.kind === 'single' && ch.contactIds[0] === contact!.id);
    const chat = existChat || createChat({ kind: 'single', name: contact.name, contactIds: [contact.id] });
    const senderId = opts.sender === 'me' ? 'me' : contact.id;
    appendMessage(chat.id, { senderId, kind: 'text', content: body });
    if (senderId !== 'me') { incChatUnread(chat.id, 1); refreshWorldDot(); }
    try { if (rootEl()) render(); } catch (e) { void e; }
    return { contactId: contact.id, chatId: chat.id };
  } catch (e) { console.error('[wechat] pushContactMessage failed', e); return null; }
}

// ==================== 跨 app 公开入口（供糖心等 app 把人灌进微信） ====================
// 糖心直播间认识的主播/网友通过好友申请 → 加你微信，形成「直播间认识 → 私域延续」闭环。
// 复用 upsertContact（按 sourceRef 去重）+ createChat（找不到才建）+ 可选脚本化开场白 + 未读红点。
// 不触发 LLM（避免跨 app 误调 API）；开场白由调用方给文本，渲染成普通气泡。
export function pushExternalContact(opts: {
  sourceRef: string;          // 唯一标识（如 tangxin:host_xxx），用于去重
  name: string;
  persona?: string;
  relationship?: string;
  relation?: string;
  avatar?: string;
  appearance?: string;
  gender?: string;
  greeting?: string;          // 可选：加好友后对方主动发来的第一句（脚本，不走 AI）
  affinity?: number;          // 初始好感（缺省 55，直播间认识的略高）
}): { contactId: string; chatId: string; isNew: boolean } | null {
  try {
    const exist = getContacts().find(c => c.source === 'custom' && c.sourceRef === opts.sourceRef);
    const contact = exist || upsertContact({
      source: 'custom', sourceRef: opts.sourceRef, name: opts.name,
      persona: opts.persona || '', avatar: opts.avatar,
      relationship: opts.relationship || opts.relation || undefined,
      appearance: opts.appearance || DEFAULT_APPEARANCE, gender: opts.gender,
    });
    const existChat = listChats().find(ch => ch.kind === 'single' && ch.contactIds[0] === contact.id);
    const chat = existChat || createChat({ kind: 'single', name: contact.name, contactIds: [contact.id] });
    const isNew = !existChat;
    if (isNew) updateChat(chat.id, { affinity: typeof opts.affinity === 'number' ? opts.affinity : 55 });
    if (opts.greeting && opts.greeting.trim()) {
      appendMessage(chat.id, { senderId: contact.id, kind: 'text', content: opts.greeting.trim() });
      incChatUnread(chat.id, 1); refreshWorldDot();
    }
    // 若微信此刻开着，刷新一下
    try { if (rootEl()) render(); } catch (e) { void e; }
    return { contactId: contact.id, chatId: chat.id, isNew };
  } catch (e) { console.error('[wechat] pushExternalContact failed', e); return null; }
}
// __WX_END__

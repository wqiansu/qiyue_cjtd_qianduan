// wechat-views.ts — 微信详情抽屉、联系人/群资料、朋友圈与钱包主舞台纯渲染模块
import { esc, safeImgUrl } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import { getContacts, getContact, type WorldContact } from '../../lib/world/contacts';
import { parseWbEntryKey, listWorldbookNames } from '../../lib/world/worldbook';
import { wbPickerHtml } from '../../lib/world/wb-picker';
import { getPromptText, isPromptOverridden, listPromptTemplates } from '../../lib/world/world-prompts';
import { STICKER_TOTAL, isBuiltinStickerId } from '../../lib/world/wx-stickers';
import {
  type WxChat, getChat, listChats, getUserInfo, listMoments, getWallet,
  getWxSettings, userDisplayName, getStickers,
} from '../../lib/world/wechat-store';
import { apiPlanPanelHtml, promptWbBindHtml, aiPromptEditorHtml } from './world-app-settings';
import { normalizeScaffoldCats } from './settings-scaffold';
import {
  timeLabel, avatarHtml, contactName, contactAvatar, affinityLabel, renderStickerPanelHtml,
} from './wechat-helpers';

function stageCtx() {
  const byId = new Map<string, WorldContact>();
  for (const c of getContacts()) byId.set(c.id, c);
  const u = getUserInfo();
  return { byId, meAvatar: avatarHtml(u.name || '我', u.avatar) };
}
function ctxName(cx: ReturnType<typeof stageCtx>, id: string): string {
  return id === 'me' ? userDisplayName() : (cx.byId.get(id)?.name || '未知');
}
function ctxAvatar(cx: ReturnType<typeof stageCtx>, id: string, cls = ''): string {
  if (id === 'me') return cls ? avatarHtml(userDisplayName(), getUserInfo().avatar, cls) : cx.meAvatar;
  const c = cx.byId.get(id);
  return avatarHtml(c?.name || '?', c?.avatar, cls);
}

function srcLabel(s?: string): string {
  return s === 'tavern' ? '角色卡' : s === 'ai' ? 'AI加载' : s === 'tangxin' ? '糖心' : '自定义';
}

// __WX_STAGE2__
// ---- 右侧「聊天信息」抽屉 ----
export function infoHtml(showChatInfo: boolean, stage: any): string {
  if (!showChatInfo || stage.kind !== 'chat') return '';
  const chat = getChat(stage.chatId);
  if (!chat) return '';
  const s = chat.settings;
  if (chat.kind === 'group') {
    const members = chat.contactIds.map(id => getContact(id)).filter(Boolean) as WorldContact[];
    const grid = members.map(c => `<div class="thw-wx-info-mem" data-wx-info-mem="${esc(c.id)}">${avatarHtml(c.name, c.avatar)}<span>${esc(c.name)}</span></div>`).join('');
    return `<div class="thw-inspector thw-wx-info">
      <div class="thw-inspector-head"><span class="thw-inspector-title">${iconHtml('fa-circle-info')} 群聊信息</span><button class="thw-iconbtn" data-wx-toggle-info type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-inspector-body">
        <div class="thw-wx-info-memgrid">${grid}<button class="thw-wx-info-memadd" data-wx-group-manage type="button">${iconHtml('fa-plus')}</button></div>
        <button class="thw-btn" data-wx-group-manage type="button">${iconHtml('fa-users-gear')} 管理群成员/群名</button>
        ${infoCommonRows(chat)}
      </div></div>`;
  }
  const c = getContact(chat.contactIds[0]);
  return `<div class="thw-inspector thw-wx-info">
    <div class="thw-inspector-head"><span class="thw-inspector-title">${iconHtml('fa-circle-info')} 聊天信息</span><button class="thw-iconbtn" data-wx-toggle-info type="button">${iconHtml('fa-xmark')}</button></div>
    <div class="thw-inspector-body">
      <div class="thw-wx-info-card" data-wx-open-profile>
        ${contactAvatar(chat.contactIds[0] || '', 'thw-wx-info-av')}
        <div class="thw-wx-info-id"><div class="thw-wx-info-name">${esc(c?.name || chat.name)}</div><div class="thw-wx-info-note">${esc(c?.note || c?.appearance?.slice(0, 24) || '')}</div></div>
      </div>
      <button class="thw-btn thw-btn-mini" data-wx-open-profile type="button">${iconHtml('fa-id-card')} 查看资料</button>
      ${getWxSettings().affinityAffects ? `<div class="thw-wx-info-aff">
        <div class="thw-flabel">关系：<b class="${affinityLabel(s ? chat.affinity : 50).cls}">${affinityLabel(chat.affinity).txt}</b></div>
        <input type="range" min="0" max="100" step="5" class="thw-wb-slider thw-wx-aff-slider" value="${chat.affinity ?? 50}">
        <div class="thw-set-hint">关系会随聊天慢慢变化，也可手动校正。开/关其对语气的影响在「设置→生成上下文」。</div></div>` : ''}
      ${infoCommonRows(chat)}
    </div></div>`;
}
function infoCommonRows(chat: WxChat): string {
  return `<div class="thw-wx-info-rows">
    <label class="thw-switchrow"><span class="thw-switchrow-main"><b>消息免打扰</b></span><span class="thw-switch"><input type="checkbox" class="thw-wx-info-mute" ${chat.muted ? 'checked' : ''}><span class="thw-switch-track"></span></span></label>
    <label class="thw-switchrow"><span class="thw-switchrow-main"><b>置顶聊天</b></span><span class="thw-switch"><input type="checkbox" class="thw-wx-info-pin" ${chat.pinned ? 'checked' : ''}><span class="thw-switch-track"></span></span></label>
    <button class="thw-btn thw-btn-mini" data-wx-open-chatset type="button">${iconHtml('fa-gear')} 会话生成设置</button>
    <button class="thw-btn thw-btn-mini thw-btn-danger" data-wx-del-chat type="button">${iconHtml('fa-trash')} 删除会话</button>
  </div>`;
}

// ---- 联系人资料（单聊资料）----
export function contactProfileHtml(id: string): string {
  const c = getContact(id);
  if (!c) return `<div class="thw-content thw-wx-stage-empty"><div class="thw-wx-bigempty">${iconHtml('fa-user-slash')}<div>联系人不存在</div></div></div>`;
  return `<div class="thw-content"><div class="thw-content-pad thw-view-in">
    <div class="thw-card thw-wx-profcard">
      ${avatarHtml(c.name, c.avatar, 'thw-wx-prof-bigav')}
      <div class="thw-wx-prof-id"><div class="thw-wx-prof-name">${esc(c.name)} <span class="thw-tag">${esc(c.gender || '女')}</span></div>
        <div class="thw-wx-prof-note">${esc(c.note || '')}</div></div>
    </div>
    ${c.appearance ? `<div class="thw-card thw-card-pad"><div class="thw-sec-title">${iconHtml('fa-eye')} 外观形象</div><div class="thw-wx-prof-text">${esc(c.appearance).replace(/\n/g, '<br>')}</div></div>` : ''}
    ${c.persona ? `<div class="thw-card thw-card-pad"><div class="thw-sec-title">${iconHtml('fa-masks-theater')} 角色设定</div><div class="thw-wx-prof-text">${esc(c.persona).replace(/\n/g, '<br>')}</div></div>` : ''}
    ${(c.wbKeys && c.wbKeys.length) ? `<div class="thw-card thw-card-pad"><div class="thw-sec-title">${iconHtml('fa-book')} 绑定世界书条目 <span class="thw-tag">${c.wbKeys.length}</span></div>
      <div class="thw-wx-prof-wbchips">${c.wbKeys.map(k => { const { book, entry } = parseWbEntryKey(k); return `<span class="thw-wx-wbchip"><span class="thw-wx-wbchip-book">${esc(book)}</span><span class="thw-wx-wbchip-sep">›</span>${esc(entry || book)}</span>`; }).join('')}</div>
      <div class="thw-set-hint" style="margin-top:6px">生成与 TA 的对话时，这些条目会作为 TA 的额外设定注入。可在「编辑」里增减。</div></div>` : ''}
    <div class="thw-wx-prof-acts">
      <button class="thw-btn-primary" data-wx-prof-chat="${esc(c.id)}" type="button">${iconHtml('fa-comment-dots')} 发消息</button>
      <button class="thw-btn" data-wx-ct-edit="${esc(c.id)}" type="button">${iconHtml('fa-pen')} 编辑</button>
      <button class="thw-btn thw-btn-danger" data-wx-ct-del="${esc(c.id)}" type="button">${iconHtml('fa-trash')} 删除</button>
    </div>
  </div></div>`;
}

// ---- 群资料 ----
export function groupInfoHtml(chatId: string): string {
  const chat = getChat(chatId);
  if (!chat || chat.kind !== 'group') return `<div class="thw-content thw-wx-stage-empty"><div class="thw-wx-bigempty">${iconHtml('fa-users-slash')}<div>群不存在</div></div></div>`;
  const members = chat.contactIds.map(id => getContact(id)).filter(Boolean) as WorldContact[];
  const memHtml = members.map(c => `<div class="thw-wx-gm-row">${avatarHtml(c.name, c.avatar)}<span class="thw-wx-gm-name">${esc(c.name)}</span>
      <button class="thw-iconbtn thw-iconbtn-danger" data-wx-gm-del="${esc(c.id)}" type="button" title="移出群聊">${iconHtml('fa-user-minus')}</button></div>`).join('');
  const candidates = getContacts().filter(c => !c.isUser && !chat.contactIds.includes(c.id));
  const addOpts = candidates.length
    ? `<select class="thw-select thw-wx-gm-add-sel">${candidates.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select><button class="thw-btn thw-btn-mini" data-wx-gm-add type="button">${iconHtml('fa-plus')} 加入</button>`
    : `<span class="thw-set-hint">没有可加入的联系人了</span>`;
  return `<div class="thw-content"><div class="thw-content-pad thw-view-in">
    <div class="thw-card thw-card-pad"><div class="thw-flabel">群名<input type="text" class="thw-input thw-wx-gi-name" value="${esc(chat.name)}"></div>
      <div class="thw-flabel" style="margin-top:10px">群氛围/群规设定<input type="text" class="thw-input thw-wx-gi-vibe" value="${esc(chat.settings.groupVibe || '')}" placeholder="如：仙宫日常吐槽群（影响成员发言调性）"></div>
      <button class="thw-btn-primary thw-btn-mini" data-wx-gi-save type="button" style="margin-top:10px">${iconHtml('fa-check')} 保存</button></div>
    <div class="thw-card thw-card-pad"><div class="thw-sec-title">${iconHtml('fa-users')} 群成员 ${members.length}</div>
      <div class="thw-wx-gm-list">${memHtml}</div>
      <div class="thw-wx-gm-addbar">${addOpts}</div></div>
  </div></div>`;
}

// ---- 朋友圈主舞台 ----
function momentCardHtml(moOrId: string | ReturnType<typeof listMoments>[number], cx?: ReturnType<typeof stageCtx>): string {
  const mo = typeof moOrId === 'string' ? listMoments().find(x => x.id === moOrId) : moOrId;
  if (!mo) return '';
  const nameOf = (id: string) => id === 'me' ? userDisplayName() : (cx ? ctxName(cx, id) : contactName(id));
  const avatarOf = (id: string) => cx ? (id === 'me' ? cx.meAvatar : ctxAvatar(cx, id)) : contactAvatar(id);
  const likeNames = mo.likes.map(nameOf).join('、');
  const comments = mo.comments.map(cm => `<div class="thw-wx-mo-cm"><b>${esc(nameOf(cm.authorId))}</b>${cm.replyToName ? ` <span class="thw-wx-mo-cm-reply">回复 ${esc(cm.replyToName)}</span>` : ''}：${esc(cm.text)}</div>`).join('');
  const safeMoImg = safeImgUrl(mo.imageUrl);
  const img = safeMoImg ? `<img class="thw-wx-mo-img" src="${esc(safeMoImg)}" alt="配图">` : '';
  return `<div class="thw-card thw-wx-mo thw-rise" data-wx-mo="${esc(mo.id)}">
    <div class="thw-wx-mo-head">${avatarOf(mo.authorId)}<span class="thw-wx-mo-author">${esc(nameOf(mo.authorId))}</span><span class="thw-wx-mo-time">${timeLabel(mo.ts)}</span></div>
    <div class="thw-wx-mo-text">${esc(mo.text).replace(/\n/g, '<br>')}</div>
    ${img}
    <div class="thw-wx-mo-ops">
      <button data-wx-mo-like class="${mo.likes.includes('me') ? 'thw-like-on' : ''}" type="button">${iconHtml('fa-heart')} ${mo.likes.length || ''}</button>
      <button data-wx-mo-cm type="button">${iconHtml('fa-comment')} 评论</button>
      <button data-wx-mo-aicm type="button" title="让熟人评论">${iconHtml('fa-comment-dots')} 回响</button>
      <button data-wx-mo-del type="button" class="thw-wx-mo-del">${iconHtml('fa-trash')}</button>
    </div>
    ${likeNames ? `<div class="thw-wx-mo-likes">${iconHtml('fa-heart')} ${esc(likeNames)}</div>` : ''}
    ${comments ? `<div class="thw-wx-mo-cms">${comments}</div>` : ''}
  </div>`;
}
export function momentsStageHtml(busy: boolean, moLimit: number): string {
  void busy; const _moLimit = moLimit;
  let moments = listMoments();
  // 我的朋友圈仅最近 N 天可见：>0 时隐藏「我」发的超过 N 天的旧动态（他人不受限）
  const days = getWxSettings().momentsVisibleDays ?? 0;
  if (days > 0) {
    const cutoff = Date.now() - days * 86400000;
    moments = moments.filter(m => m.authorId !== 'me' || m.ts >= cutoff);
  }
  const cx = stageCtx();
  const shown = moments.slice(0, _moLimit);
  const moreMoBtn = moments.length > shown.length
    ? `<div style="display:flex;justify-content:center;padding:8px 0 4px"><button class="thw-btn thw-btn-mini" data-wx-more-mo type="button">加载更多动态（还有 ${moments.length - shown.length} 条）</button></div>`
    : '';
  const body = moments.length ? shown.map(m => momentCardHtml(m, cx)).join('') + moreMoBtn
    : `<div class="thw-empty">${iconHtml('fa-camera-retro')}<div class="thw-empty-t">朋友圈还没有动态</div><div class="thw-empty-d">发条动态，或让角色发一条。熟人看到会来点赞评论。</div></div>`;
  const ui = getUserInfo();
  return `<div class="thw-content thw-wx-moments">
    <div class="thw-wx-mo-banner">
      <div class="thw-wx-mo-banner-bg"></div>
      <div class="thw-wx-mo-banner-me"><span class="thw-wx-mo-banner-name">${esc(userDisplayName())}</span>${avatarHtml(userDisplayName(), ui.avatar, 'thw-wx-mo-banner-av')}</div>
    </div>
    <div class="thw-wx-mo-toolbar">
      <button class="thw-btn thw-btn-mini" data-wx-mo-post type="button">${iconHtml('fa-feather')} 发表动态</button>
      <button class="thw-btn thw-btn-mini" data-wx-mo-aipost type="button">${iconHtml('fa-user-tie')} 角色发一条</button>
    </div>
    <div class="thw-content-pad thw-rise-stagger">${body}</div>
  </div>`;
}

export function wechatWelcomeStageHtml(): string {
  const contacts = getContacts().filter(c => !c.isUser);
  const chats = listChats();
  const quickPills = contacts.slice(0, 6).map(c =>
    `<button class="thw-wx-wel-chip" data-wx-prof-chat="${esc(c.id)}" type="button">${avatarHtml(c.name, c.avatar, 'thw-wx-wel-av')}<span>${esc(c.name)}</span></button>`
  ).join('');
  return `<div class="thw-content thw-wx-stage-empty">
    <div class="thw-wx-welcome">
      <div class="thw-wx-welcome-ico">${iconHtml('fa-comment-dots')}</div>
      <div class="thw-wx-welcome-t">私密通讯录</div>
      <div class="thw-wx-welcome-sub">已连线 ${contacts.length} 位熟人 · ${chats.length} 个会话，选左侧列表或点下方快速开聊</div>
      ${quickPills ? `<div class="thw-wx-wel-chips">${quickPills}</div>` : ''}
      <div class="thw-wx-wel-acts">
        <button class="thw-btn thw-btn-mini" data-wx-new-chat type="button">${iconHtml('fa-plus')} 发起会话/群聊</button>
        <button class="thw-btn thw-btn-mini" data-wx-rail="moments" type="button">${iconHtml('fa-camera-retro')} 逛朋友圈</button>
        <button class="thw-btn thw-btn-mini" data-wx-smart-load type="button">${iconHtml('fa-wand-magic-sparkles')} 智能加载熟人</button>
      </div>
    </div>
  </div>`;
}

// ---- 我的资料卡 ----
export function meStageHtml(): string {
  const ui = getUserInfo();
  const name = userDisplayName();
  return `<div class="thw-content"><div class="thw-content-pad thw-view-in">
    <div class="thw-card thw-wx-mecard">
      ${avatarHtml(name, ui.avatar, 'thw-wx-me-bigav')}
      <div class="thw-wx-me-id"><div class="thw-wx-me-name">${esc(name)}</div><div class="thw-wx-me-wxid">微信号：${esc(ui.wxid || '')}</div><div class="thw-wx-me-sign">${esc(ui.signature || '这个人很懒，什么都没写~')}</div></div>
      <button class="thw-btn" data-wx-stage='${esc(JSON.stringify({ kind: 'profileEdit' }))}' type="button">${iconHtml('fa-pen')} 编辑</button>
    </div>
    <div class="thw-wx-me-stats">
      <div class="thw-wx-me-stat"><b>${getContacts().filter(c => !c.isUser).length}</b><span>联系人</span></div>
      <div class="thw-wx-me-stat"><b>${listChats().length}</b><span>聊天</span></div>
      <div class="thw-wx-me-stat"><b>${listMoments().length}</b><span>朋友圈</span></div>
    </div>
    <div class="thw-wx-me-quick">
      <button class="thw-card thw-card-hover thw-wx-me-q" data-wx-stage='${esc(JSON.stringify({ kind: 'wallet' }))}' type="button">${iconHtml('fa-wallet')}<span>钱包</span></button>
      <button class="thw-card thw-card-hover thw-wx-me-q" data-wx-go-settings type="button">${iconHtml('fa-gear')}<span>设置</span></button>
    </div>
  </div></div>`;
}
export function profileEditStageHtml(): string {
  const ui = getUserInfo();
  return `<div class="thw-content"><div class="thw-content-pad thw-view-in" style="max-width:520px">
    <div class="thw-topbar" style="padding:0 0 8px"><span class="thw-topbar-title">${iconHtml('fa-pen')} 编辑个人资料</span></div>
    <div class="thw-card thw-card-pad">
      <div class="thw-wx-pe-avrow">${avatarHtml(userDisplayName(), ui.avatar, 'thw-wx-pe-bigav')}
        <div class="thw-wx-upload-row" style="flex:1"><input type="text" class="thw-input th-wx-pe-avatar" value="${esc(ui.avatar || '')}" placeholder="头像 URL（留空用首字）"><button class="thw-btn thw-btn-mini" data-wx-upload="th-wx-pe-avatar" type="button">${iconHtml('fa-image')} 上传</button></div></div>
      <label class="thw-flabel" style="margin-top:10px">昵称<input type="text" class="thw-input th-wx-pe-name" value="${esc(ui.name || '')}" maxlength="20" placeholder="你的微信昵称"></label>
      <label class="thw-flabel" style="margin-top:10px">微信号<input type="text" class="thw-input th-wx-pe-wxid" value="${esc(ui.wxid || '')}" placeholder="wxid_…"></label>
      <label class="thw-flabel" style="margin-top:10px">个性签名<input type="text" class="thw-input th-wx-pe-sign" value="${esc(ui.signature || '')}" maxlength="50" placeholder="写句签名"></label>
      <label class="thw-flabel" style="margin-top:10px">固定形象 Tag（生成「用户照片」用，英文 NAI tags）<textarea class="thw-textarea th-wx-pe-tags" rows="2" placeholder="1girl, long hair, …">${esc(ui.naiTags || '')}</textarea></label>
      <button class="thw-btn-primary" data-wx-pe-save type="button" style="margin-top:12px">${iconHtml('fa-check')} 保存</button>
    </div>
  </div></div>`;
}
export function walletStageHtml(busy: boolean): string {
  const _busy = busy;
  const w = getWallet();
  const bal = w.evaluated ? `¥ ${w.balance.toFixed(2)}` : '****';
  return `<div class="thw-content"><div class="thw-content-pad thw-view-in" style="max-width:520px">
    <div class="thw-topbar" style="padding:0 0 8px"><span class="thw-topbar-title">${iconHtml('fa-wallet')} 钱包</span></div>
    <div class="thw-card thw-wx-wallet-card">
      <div class="thw-wx-wallet-lbl">${iconHtml('fa-money-bill-transfer')} 微信零钱</div>
      <div class="thw-wx-wallet-bal">${bal}</div>
      <button class="thw-btn thw-wx-wallet-eval" data-wx-wallet-eval type="button" ${_busy ? 'disabled' : ''}>${iconHtml(w.evaluated ? 'fa-rotate' : 'fa-feather')} ${w.evaluated ? '重新评估资产' : '初始资产评估'}</button>
    </div>
    <label class="thw-flabel" style="margin-top:12px">手动设置余额（元）<input type="number" class="thw-input th-wx-wallet-manual" value="${w.balance}" step="0.01" min="0"></label>
    <button class="thw-btn thw-btn-mini" data-wx-wallet-save type="button" style="margin-top:8px">${iconHtml('fa-check')} 保存余额</button>
    ${w.report ? `<div class="thw-card thw-card-pad thw-wx-wallet-report" style="margin-top:12px"><div class="thw-sec-title">${iconHtml('fa-feather')} 资产评估报告</div>${esc(w.report)}</div>` : ''}
  </div></div>`;
}

export function renderWechatSheetHtml(opts: {
  sheet: any; stCat: string;
  composeInner: (m: "image" | "desc" | "voice") => string;
  contactEditInner: (id: string | null) => string;
  newChatInner: () => string;
  momentPostInner: () => string;
  chatSettingsInner: (id: string) => string;
}): string {
  const _sheet = opts.sheet; const { composeInner, contactEditInner, newChatInner, momentPostInner, chatSettingsInner } = opts;
  const stickerPanelHtml = () => renderStickerPanelHtml(opts.stCat);
  if (!_sheet) return '';
  let title = ''; let inner = ''; let lg = false;
  if (_sheet.kind === 'sticker') {
    const extra = getStickers().filter(s => !isBuiltinStickerId(s.id)).length;
    title = `表情 · ${STICKER_TOTAL + extra} 个`;
    inner = stickerPanelHtml(); lg = true;
  } else if (_sheet.kind === 'compose') { title = _sheet.mode === 'image' ? '发图片' : _sheet.mode === 'voice' ? '发语音' : '发描述／旁白'; inner = composeInner(_sheet.mode); }
  else if (_sheet.kind === 'contactEdit') { title = _sheet.contactId ? '编辑联系人' : '新建联系人'; inner = contactEditInner(_sheet.contactId); lg = true; }
  else if (_sheet.kind === 'newChat') { title = '发起会话'; inner = newChatInner(); }
  else if (_sheet.kind === 'momentPost') { title = '发表动态'; inner = momentPostInner(); }
  else if (_sheet.kind === 'chatSettings') { title = '会话设置'; inner = chatSettingsInner(_sheet.chatId); }
  else if (_sheet.kind === 'wbPick') {
    title = '从世界书导入条目';
    inner = `<div class="thw-wx-form"><select class="thw-select th-wx-wb-book"><option value="">选择世界书…</option>${listWorldbookNames().map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select><div class="th-wx-wb-entries" style="margin-top:10px"><div class="thw-set-hint">先选一本世界书</div></div></div>`;
  } else if (_sheet.kind === 'prompt') {
    const tpl = listPromptTemplates('wechat').find(t => t.id === (_sheet as any).id);
    title = '提示词 · ' + (tpl?.name || ''); lg = true;
    const varsHtml = (tpl?.vars || []).map(v => `<code>{{${esc(v.key)}}}</code> ${esc(v.desc)}`).join('　');
    inner = `<div class="thw-wx-form"><div class="thw-set-hint">${esc(tpl?.desc || '')}</div>${varsHtml ? `<div class="thw-wx-prompt-vars">可用占位符：${varsHtml}</div>` : ''}<textarea class="thw-textarea th-wx-prompt-text" rows="14">${esc(getPromptText((_sheet as any).id))}</textarea>${promptWbBindHtml((_sheet as any).id)}${aiPromptEditorHtml((_sheet as any).id)}<div class="thw-wx-form-actions"><button class="thw-btn" data-wx-prompt-reset type="button">${iconHtml('fa-rotate-left')} 恢复默认</button><button class="thw-btn-primary" data-wx-prompt-save type="button">${iconHtml('fa-check')} 保存</button></div></div>`;
  } else if (_sheet.kind === 'stickerMgr') {
    const extra = getStickers().filter(s => !isBuiltinStickerId(s.id)).length;
    title = `表情包管理 · ${STICKER_TOTAL + extra} 个`; lg = true;
    inner = stickerPanelHtml();
  } else if (_sheet.kind === 'avatarMgr') {
    title = '头像管理'; lg = true;
    const contacts = getContacts().filter(c => !c.isUser);
    const rows = contacts.length ? contacts.map(c => `<div class="thw-wx-avm-row">${avatarHtml(c.name, c.avatar)}<span class="thw-wx-avm-name">${esc(c.name)}</span><input type="text" class="thw-input th-wx-avm-url" data-wx-avm-cid="${esc(c.id)}" value="${esc(c.avatar || '')}" placeholder="头像 URL（留空首字）"><button class="thw-btn thw-btn-mini" data-wx-upload-avm="${esc(c.id)}" type="button">${iconHtml('fa-image')}</button><select class="thw-select th-wx-avm-gender" data-wx-avm-gid="${esc(c.id)}">${['女', '男', '未知'].map(g => `<option value="${g}" ${(c.gender || '女') === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>`).join('') : '<div class="thw-set-hint">通讯录还没有联系人</div>';
    inner = `<div class="thw-wx-avm-list">${rows}</div><div class="thw-wx-form-actions"><button class="thw-btn-primary" data-wx-avm-save type="button">${iconHtml('fa-check')} 保存全部</button></div>`;
  } else if (_sheet.kind === 'wbInject') {
    title = '注入的世界书条目'; lg = true;
    const sel = getWxSettings().worldbookEntryKeys || [];
    inner = `<div class="thw-wx-form"><div class="thw-set-hint">勾选任意世界书的任意条目，微信生成（聊天/智能加载）时作为上下文注入。</div><div data-wx-wbpick-host>${wbPickerHtml(sel)}</div><div class="thw-wx-form-actions"><button class="thw-btn-primary" data-wx-wbi-save type="button">${iconHtml('fa-check')} 完成</button></div></div>`;
  } else if (_sheet.kind === 'promptList') {
    title = '全部功能提示词'; lg = true;
    const tpls = listPromptTemplates('wechat');
    inner = `<div class="thw-wx-form">${tpls.map(t => `<button class="thw-card thw-card-hover thw-wb-pl-row" data-wx-prompt-edit="${esc(t.id)}" type="button"><span class="thw-wb-pl-mid"><span class="thw-wb-pl-ttl">${esc(t.name)}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-wb-pl-desc">${esc(t.desc || '')}</span></span><span class="thw-wb-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('') || '<div class="thw-set-hint">暂无提示词</div>'}</div>`;
  } else if (_sheet.kind === 'apiPlan') { title = 'API 利用设置'; lg = true; inner = `<div class="thw-wx-form">${apiPlanPanelHtml('wechat')}</div>`; }
  // 表情面板格子多，680 的通用 lg 宽度只能排 9 列、tab 还要横滑；单独放宽到 920
  const wide = (_sheet.kind === 'sticker' || _sheet.kind === 'stickerMgr') ? ' thw-wx-sheet-wide' : '';
  return `<div class="thw-wb-sheet-mask thw-wx-sheet-mask" data-wx-sheet-close>
    <div class="thw-card thw-wb-sheet${lg ? ' thw-wb-sheet-lg' : ''}${wide}" data-wx-sheet-body>
      <div class="thw-wb-sheet-head"><span>${esc(title)}</span><button class="thw-iconbtn" data-wx-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content">${inner}</div>
    </div>
  </div>`;
}


export const WX_SET_CATS = normalizeScaffoldCats([
  { id: 'me', icon: 'fa-id-card', label: '我的资料' },
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  { id: 'auto', canon: 'auto', label: '主动消息 / 自动触发', icon: 'fa-bell' },
  { id: 'personal', icon: 'fa-face-smile', label: '表情·隐私·外观' },
  'prompts',
  'api',
  { id: 'data', canon: 'data' },
]);

export function renderWechatMidColHtml(opts: {
  rail: string; stage: any; setCat: string; busy: boolean;
}): string {
  const _rail = opts.rail; const _stage = opts.stage; const _setCat = opts.setCat; void opts.busy; const SET_CATS = WX_SET_CATS;
// ---- 中列：随 rail 切换内容 ----
function listColHtml(): string {
  if (_rail === 'contacts') return contactsListHtml();
  if (_rail === 'moments') return momentsListColHtml();
  if (_rail === 'me') return meListColHtml();
  if (_rail === 'settings') return settingsNavColHtml();
  return chatsListHtml();
}

// 会话列表（含搜索框 + 主动消息红点 + 置顶）
function chatsListHtml(): string {
  const chats = listChats();
  const activeId = _stage.kind === 'chat' ? _stage.chatId : '';
  const rows = chats.length ? chats.map(c => {
    const unread = c.unread || 0;
    const last = c.kind === 'group' ? c.contactIds.length + ' 人的群聊' : '';
    return `<button class="thw-wx-conv${c.id === activeId ? ' thw-wx-conv-on' : ''}${c.pinned ? ' thw-wx-conv-pin' : ''}" data-wx-open="${esc(c.id)}" type="button">
      <span class="thw-wx-conv-avwrap">
        ${c.kind === 'group' ? avatarHtml(c.name, undefined, 'thw-wx-av-group') : contactAvatar(c.contactIds[0] || '')}
        ${unread > 0 && !c.muted ? `<span class="thw-wx-conv-unread">${unread > 99 ? '99+' : unread}</span>` : ''}
        ${unread > 0 && c.muted ? `<span class="thw-wx-conv-dot"></span>` : ''}
      </span>
      <span class="thw-wx-conv-mid">
        <span class="thw-wx-conv-top"><span class="thw-wx-conv-name">${esc(c.name)}</span><span class="thw-wx-conv-time">${c.lastAt ? timeLabel(c.lastAt) : ''}</span></span>
        <span class="thw-wx-conv-last">${c.muted ? `<span class="thw-wx-conv-mute">${iconHtml('fa-bell-slash')}</span>` : ''}${esc(c.lastText || last || '还没有消息')}</span>
      </span>
    </button>`;
  }).join('')
    : `<div class="thw-empty">${iconHtml('fa-comment-dots')}<div class="thw-empty-t">还没有会话</div><div class="thw-empty-d">点上方「+」发起单聊或群聊，或去通讯录里找人开聊。</div></div>`;
  return `<div class="thw-wx-list">
    <div class="thw-wx-list-head">
      <input type="text" class="thw-wx-search" placeholder="搜索" data-wx-search>
      <button class="thw-wx-list-add" data-wx-new-chat type="button" title="发起会话">${iconHtml('fa-plus')}</button>
    </div>
    <div class="thw-wx-list-scroll" data-wx-convlist>${rows}</div>
  </div>`;
}

// 通讯录中列（按首字母分组）
function ctFirstLetter(name: string): string {
  const ch = (name || '').trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : '#';
}
function contactsListHtml(): string {
  const contacts = getContacts().filter(c => !c.isUser);
  const activeId = _stage.kind === 'contactProfile' ? _stage.contactId : '';
  let body: string;
  if (contacts.length) {
    const buckets: Record<string, WorldContact[]> = {};
    contacts.forEach(c => { const k = ctFirstLetter(c.name); (buckets[k] = buckets[k] || []).push(c); });
    const keys = Object.keys(buckets).sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
    body = keys.map(k => `<div class="thw-wx-ct-letter">${esc(k)}</div>${buckets[k].map(c => `
      <button class="thw-wx-ct-row${c.id === activeId ? ' thw-wx-conv-on' : ''}" data-wx-ct="${esc(c.id)}" type="button">
        ${avatarHtml(c.name, c.avatar)}
        <span class="thw-wx-ct-name">${esc(c.name)}</span>
      </button>`).join('')}`).join('');
  } else {
    body = `<div class="thw-empty">${iconHtml('fa-id-card')}<div class="thw-empty-t">通讯录还是空的</div><div class="thw-empty-d">从人格/世界书导入，或新建自定义联系人。</div></div>`;
  }
  return `<div class="thw-wx-list">
    <div class="thw-wx-list-head">
      <input type="text" class="thw-wx-search" placeholder="搜索联系人" data-wx-ct-search>
      <button class="thw-wx-list-add" data-wx-ct-new type="button" title="新建联系人">${iconHtml('fa-plus')}</button>
    </div>
    <div class="thw-wx-ct-tools">
      <button class="thw-btn thw-btn-mini" data-wx-smart-load type="button">${iconHtml('fa-wand-magic-sparkles')} 智能加载</button>
    </div>
    <div class="thw-wx-list-scroll" data-wx-ctlist>${body}</div>
  </div>`;
}

// 朋友圈中列（入口卡，主舞台是时间线）
function momentsListColHtml(): string {
  const n = listMoments().length;
  return `<div class="thw-wx-list">
    <div class="thw-wx-list-head"><span class="thw-wx-list-title">${iconHtml('fa-camera-retro')} 朋友圈</span></div>
    <div class="thw-wx-list-scroll">
      <button class="thw-wx-side-entry${_stage.kind === 'moments' ? ' thw-wx-conv-on' : ''}" data-wx-go-moments type="button">
        ${iconHtml('fa-images')}<span class="thw-wx-side-entry-mid"><b>朋友圈</b><small>${n} 条动态</small></span></button>
      <button class="thw-wx-side-entry" data-wx-mo-post type="button">${iconHtml('fa-feather')}<span class="thw-wx-side-entry-mid"><b>发表新动态</b><small>晒个图、说点什么</small></span></button>
      <button class="thw-wx-side-entry" data-wx-mo-aipost type="button">${iconHtml('fa-user-tie')}<span class="thw-wx-side-entry-mid"><b>让角色发一条</b><small>挑个人替 TA 发朋友圈</small></span></button>
    </div>
  </div>`;
}

// 「我」中列（功能列表）
function meListColHtml(): string {
  const entry = (s: any, icon: string, title: string, desc: string, dataAttr = '') =>
    `<button class="thw-wx-side-entry" ${dataAttr || `data-wx-stage='${esc(JSON.stringify(s))}'`} type="button">
      ${iconHtml(icon)}<span class="thw-wx-side-entry-mid"><b>${title}</b><small>${desc}</small></span></button>`;
  return `<div class="thw-wx-list">
    <div class="thw-wx-list-head"><span class="thw-wx-list-title">${iconHtml('fa-user')} 我</span></div>
    <div class="thw-wx-list-scroll">
      ${entry({ kind: 'me' }, 'fa-id-badge', '个人主页', '头像、昵称、微信号、签名')}
      ${entry({ kind: 'profileEdit' }, 'fa-pen', '编辑资料', '改昵称/头像/签名/形象 tag')}
      ${entry({ kind: 'wallet' }, 'fa-wallet', '钱包', '微信零钱、资产评估')}
      ${entry({ kind: 'settings' }, 'fa-gear', '设置', '世界书/提示词/记忆/隐私/数据', 'data-wx-go-settings')}
    </div>
  </div>`;
}

// 设置中列（分类导航，使用模块级 WX_SET_CATS）
function settingsNavColHtml(): string {
  let lastGroup = '';
  const rows = SET_CATS.map(c => {
    const head = c.group && c.group !== lastGroup
      ? `<div class="thw-set2-grp">${esc(c.group)}</div>` : '';
    lastGroup = c.group;
    return head + `<button class="thw-wx-setnav${_setCat === c.id ? ' thw-wx-conv-on' : ''}" data-wx-setcat="${c.id}" type="button">
    <span class="thw-wx-setnav-ico">${iconHtml(c.icon)}</span><span class="thw-wx-setnav-lbl">${c.label}</span></button>`;
  }).join('');
  return `<div class="thw-wx-list">
    <div class="thw-wx-list-head"><span class="thw-wx-list-title">${iconHtml('fa-gear')} 设置</span></div>
    <div class="thw-wx-list-scroll">${rows}</div>
  </div>`;
}
  return listColHtml();
}

export function newChatInner(): string {
  const contacts = getContacts().filter(c => !c.isUser);
  const list = contacts.length ? contacts.map(c => `<label class="thw-wx-pick-row"><input type="checkbox" class="th-wx-pick" value="${esc(c.id)}">${avatarHtml(c.name, c.avatar)}<span class="thw-wx-pick-name">${esc(c.name)}</span><span class="thw-tag">${srcLabel(c.source)}</span></label>`).join('')
    : `<div class="thw-set-hint" style="padding:16px">通讯录还没有联系人，先去「通讯录」添加。</div>`;
  return `<div class="thw-wx-form">
    <div class="thw-set-hint">勾选 1 人发起单聊；勾选多人发起群聊。</div>
    <div class="thw-wx-pick-list">${list}</div>
    <label class="thw-flabel">群名（多选时填，可留空自动取名）<input type="text" class="thw-input th-wx-group-name" placeholder="群名"></label>
    <div class="thw-wx-form-actions"><button class="thw-btn-primary" data-wx-create type="button">${iconHtml('fa-check')} 创建会话</button></div>
  </div>`;
}

export function momentPostInner(): string {
  return `<div class="thw-wx-form">
    <div class="thw-set-hint">发一条朋友圈。发完通讯录里的熟人可能会来点赞/评论（熟人圈回响）。</div>
    <textarea class="thw-textarea th-wx-mo-text" rows="4" placeholder="这一刻的想法…"></textarea>
    <label class="thw-flabel">配图（URL，可空；无文生图时仅占位）<div class="thw-wx-upload-row"><input type="text" class="thw-input th-wx-mo-img" placeholder="http://…"><button class="thw-btn thw-btn-mini" data-wx-upload="th-wx-mo-img" type="button">${iconHtml('fa-image')}</button></div></label>
    <div class="thw-wx-form-actions"><button class="thw-btn-primary" data-wx-mo-submit type="button">${iconHtml('fa-paper-plane')} 发表</button></div>
  </div>`;
}

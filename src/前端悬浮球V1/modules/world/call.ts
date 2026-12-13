import { esc, qs } from '../../lib/dom-utils';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { renderEcoScopeNotice } from '../../lib/world/eco-kit';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { getContacts, buildContactWbContext, type WorldContact } from '../../lib/world/contacts';
import { formatWorldClock } from '../../lib/world/world-clock';
import { sessionReply, getTavernFloorCount, StaleWorldRequestError } from '../../lib/world/ai-chat';
import { ensureSession } from '../../lib/world/memory';
import { registerPromptTemplate, getPromptText } from '../../lib/world/world-prompts';
import { QUALITY_DIALOGUE } from '../../lib/world/prompt-kit';
import {
  promptListPanelHtml, promptEditPanelHtml, bindPromptPanelClick, bindPromptWbHost,
  wbSyncPanelHtml, bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  appMemPanelHtml, bindAppMemPanel,
} from './world-app-settings';
import { normalizeScaffoldCats, scaffoldViewHtml, scaffoldHandleNav, type ScaffoldCatDef } from './settings-scaffold';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable } from '../../lib/world/worldbook';
import { thConfirm, thToast } from '../../lib/world/ui-kit';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { registerApiPlan, isFeatureOn } from '../../lib/world/api-plan';
import { openSessionMemory } from './memory-center';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import {
  getRecords, getRecord, createRecord, getMissedCount, clearMissed, deleteLine, addLine, markCallEnd, markMissed, deleteRecord, clearAll,
  getCallSettings, updateCallSettings,
  type CallRecord,
} from '../../lib/world/call-store';

const CALL_MODAL_MAXW = 'min(920px,94vw)';
const RID = 'th-cl-app-root';
let _busy = false;
const APP_ID = 'call';

// 摘要只从已有记录派生，避免为注入用途增加另一份持久化数据。
// 仅保留首句和末句的短预览，完整内容仍由「通话记录」片段负责。
function callSummaryText(rec: CallRecord): string {
  const clean = (text: string): string => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const date = rec.lastTs ? new Date(rec.lastTs).toLocaleString() : '时间未知';
  if (rec.missed && !rec.lines.length) return `【通话摘要·${rec.peerName}】\n时间：${date}\n状态：未接来电\n没有可用的通话正文。`;
  const first = clean(rec.lines[0]?.text || '');
  const last = clean(rec.lines[rec.lines.length - 1]?.text || '');
  const preview = first && last && first !== last ? `${first}；……；${last}` : (first || last || '没有可用的通话正文');
  return `【通话摘要·${rec.peerName}】\n时间：${date}\n状态：${rec.missed ? '未接来电后已有记录' : '已通话'}\n轮数：${rec.lines.length} 句${rec.duration ? `，时长约 ${durLabel(rec.duration)}` : ''}\n内容概览：${preview}`;
}

registerApiPlan({
  appId: 'call', appName: '通话',
  features: [
    { id: 'talk', name: '通话回复', desc: '生成电话另一端的逐句口语回复（核心）', defaultOn: true, standalone: true },
  ],
  counts: [],
});

// 通话记录接入统一注入面板。挂断后的世界书同步仍保留；这里提供用户主动选择的
// 草稿、下一次参考和历史正文用途，避免自动同步与用户手动注入混为一件事。
registerInjectPlan({
  appId: APP_ID,
  appName: '通话',
  segments: [
    {
      id: 'recent-summaries',
      name: '通话摘要',
      desc: '选择近期通话的简要脉络作为本次任务参考；不会自动修改聊天正文。',
      kind: 'fact',
      module: '通话摘要',
      what: '这是根据已保存通话记录整理出的时间、状态、轮数和首尾内容概览，不是新的对话事实。',
      guide: '只把摘要当作背景线索；需要精确引用时选择完整通话记录，不要把摘要中的推测扩写成已经说过的话。',
      scope: {
        label: '选择要注入的通话',
        list: () => getRecords().filter(r => r.lines.length || r.missed).slice(0, 20).map(r => ({
          id: r.id,
          label: `与${r.peerName}的通话`,
          hint: r.missed && !r.lines.length ? '未接' : `${r.lines.length}句摘要`,
        })),
      },
      build: scopeIds => {
        const records = getRecords().filter(r => r.lines.length || r.missed);
        const picked = scopeIds == null ? records.slice(0, 8) : records.filter(r => scopeIds.includes(r.id));
        if (!picked.length) return null;
        return {
          body: picked.map(callSummaryText).join('\n\n'),
          meta: { 通话数: String(picked.length), 形式: '摘要' },
        };
      },
    },
    {
      id: 'recent-transcripts',
      name: '通话记录',
      desc: '选择已有通话记录作为本次任务参考；不会自动修改聊天正文。',
      kind: 'fact',
      module: '通话记录',
      what: '这是通话双方已经说过的内容，属于可追溯的对话事实。',
      guide: '只在相关处自然参考，不替玩家补说未发生的话，也不把通话外的想法当成已说出口。',
      scope: {
        label: '选择要注入的通话',
        list: () => getRecords().filter(r => r.lines.length).slice(0, 20).map(r => ({ id: r.id, label: `与${r.peerName}的通话`, hint: `${r.lines.length}句` })),
      },
      build: scopeIds => {
        const records = getRecords().filter(r => r.lines.length);
        const picked = scopeIds == null ? records.slice(0, 5) : records.filter(r => scopeIds.includes(r.id));
        if (!picked.length) return null;
        return {
          body: picked.map(r => `【通话·${r.peerName}】\n${r.lines.map(l => `${l.who === 'me' ? '我' : r.peerName}：${l.text}`).join('\n')}`).join('\n\n'),
          meta: { 通话数: String(picked.length) },
        };
      },
    },
  ],
});

// ==================== 提示词模板注册 ====================
registerPromptTemplate({
  id: 'call.jailbreak', appId: 'call', appName: '通话', name: "应用边界（前置规则）",
  desc: "作用于通话全部生成：纯听觉口语对话边界与输出格式。",
  vars: [],
  default: '即时通话规则：\n'
    + '- 仅经听筒传递声音，严禁任何视觉神态、肢体动作、心理旁白或舞台提示。\n'
    + '- 角色只知晓自身亲历与被告知的信息，遇未知事项自然困惑、追问或岔开，不做百科式科普。\n'
    + '- 人物带着当下手头事务、脾气与挂断压力通话，题材尺度跟随当前设置；直接输出纯 JSON，无解释、无代码围栏。',
});
registerPromptTemplate({
  id: 'call.talk', appId: 'call', appName: '通话', name: '通话发言',
  desc: '电话另一头的角色逐句口语发言。',
  vars: [
    { key: 'maxBubbles', desc: '一次最多说几句' },
  ],
  default: '你正和「我」通电话，听筒里只有声音。把你此刻的身份、手头在忙的事、所处环境、心情与双方关系带进声线和语速里。\n'
    + '写出实时通话的呼吸与节奏：自然口语、语气词、说到一半改口、轻微卡壳、听岔追问、打断抢话或短促沉默。需要时只用极轻的听觉细节透出环境，例如风声太吵挪进屋里、转头应旁人一句或一声轻笑，严禁视觉动作描写。\n'
    + '按本心与关系决定态度：亲昵、敷衍、赶时间催促长话短说、心情差语气发冲或想挂电话都照真实处境来，不迁就成客服。\n'
    + '本轮说 1~{{maxBubbles}} 句短话，每句是一口气说出来的一截，长短错落；严禁书面翻译腔、排比、重复起手式或替「我」接话。\n'
    + '直接输出纯 JSON：{"messages":["第一句","第二句"]}',
});

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }

function durLabel(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
function timeLabel(ts: number): string {
  const diff = Date.now() - ts;
  const d = new Date(ts);
  if (diff < 86400000 && new Date().getDate() === d.getDate()) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
function avatar(name: string): string {
  return `<span class="th-cl-av">${esc((name || '?').slice(0, 1))}</span>`;
}

// ==================== 状态机 ====================
type ViewState =
  | { name: 'list' }
  | { name: 'dialing'; recordId: string }
  | { name: 'incoming'; recordId: string }
  | { name: 'incall'; recordId: string }
  | { name: 'replay'; recordId: string };
type SheetState = { kind: 'pick' } | { kind: 'prompts' } | { kind: 'prompt'; id: string } | { kind: 'settings' } | null;

let _view: ViewState = { name: 'list' };
let _sheet: SheetState = null;
let _callStart = 0;                 // 本次通话开始时间戳（算时长）
let _dialTimer: ReturnType<typeof setTimeout> | null = null;
let _callGenSeq = 0;                // 用于挂断时安全取消在途回复写入

function sessionIdOf(rec: CallRecord): string { return `call_${rec.id}`; }
function contactOf(rec: CallRecord): WorldContact | undefined {
  return rec.contactId ? getContacts().find(c => c.id === rec.contactId) : undefined;
}

// ==================== 通话记录列表 ====================
function listHtml(): string {
  const records = getRecords();
  const rows = records.length
    ? records.map(r => `<button class="th-cl-row" data-cl-rec="${esc(r.id)}" type="button">
        ${avatar(r.peerName)}
        <span class="th-cl-row-main">
          <span class="th-cl-row-name">${r.missed ? '<span class="th-cl-missed">未接</span> ' : ''}${esc(r.peerName)}</span>
          <span class="th-cl-row-sub">${iconHtml(r.missed ? 'fa-phone-slash' : 'fa-phone')} ${r.lines.length} 句 ${durLabel(r.duration) ? '· ' + durLabel(r.duration) : ''}</span>
        </span>
        <span class="th-cl-row-time">${timeLabel(r.lastTs)}</span>
        <span class="th-cl-row-call" data-cl-recall="${esc(r.id)}" title="拨打">${iconHtml('fa-phone')}</span>
        <span class="th-cl-row-del" data-cl-rec-del="${esc(r.id)}" title="删除">${iconHtml('fa-trash')}</span>
      </button>`).join('')
    : `<div class="th-cl-empty">
        <i class="fa-solid fa-phone"></i>
        <div>还没有通话记录</div>
        <div class="th-cl-empty-sub">拨打一个角色，用文字「打电话」聊起来。</div>
      </div>`;
  return `<div class="th-cl-app">
    <div class="th-cl-topbar">
      <span class="th-cl-title">${iconHtml('fa-phone')} 通话</span>
      <span class="th-cl-topbar-acts">
        <button class="th-cl-iconbtn" data-cl-sim-incoming type="button" title="模拟来电响铃">${iconHtml('fa-bell')}</button>
        <button class="th-cl-iconbtn" data-cl-settings type="button" title="通话设置">${iconHtml('fa-gear')}</button>
        <button class="th-cl-iconbtn" data-cl-prompts type="button" title="功能提示词（破限/通话发言）">${iconHtml('fa-feather')}</button>
        <button class="th-cl-primary" data-cl-new type="button">${iconHtml('fa-phone')} 拨号</button>
      </span>
    </div>
    <div class="th-cl-list">${rows}</div>
  </div>`;
}

// ==================== 拨号中 ====================
function dialingHtml(recordId: string): string {
  const r = getRecord(recordId);
  if (!r) return backOnly('记录不存在');
  return `<div class="th-cl-app th-cl-calling">
    <div class="th-cl-calling-inner">
      <div class="th-cl-big-av">${esc((r.peerName || '?').slice(0, 1))}</div>
      <div class="th-cl-calling-name">${esc(r.peerName)}</div>
      <div class="th-cl-calling-status">正在拨号…</div>
    </div>
    <div class="th-cl-call-actions">
      <button class="th-cl-hangup" data-cl-cancel type="button">${iconHtml('fa-phone-slash')}</button>
    </div>
  </div>`;
}

// ==================== 来电响铃 ====================
function incomingHtml(recordId: string): string {
  const r = getRecord(recordId);
  if (!r) return backOnly('记录不存在');
  return `<div class="th-cl-app th-cl-calling th-cl-incoming">
    <div class="th-cl-calling-inner">
      <div class="th-cl-big-av">${esc((r.peerName || '?').slice(0, 1))}</div>
      <div class="th-cl-calling-name">${esc(r.peerName)}</div>
      <div class="th-cl-calling-status">${iconHtml('fa-bell')} 来电响铃中…</div>
    </div>
    <div class="th-cl-call-actions" style="display:flex;gap:28px;justify-content:center">
      <button class="th-cl-hangup" data-cl-reject="${esc(r.id)}" type="button" title="拒接（记为未接）">${iconHtml('fa-phone-slash')}</button>
      <button class="th-cl-primary" data-cl-accept="${esc(r.id)}" type="button" title="接听通话" style="border-radius:999px;padding:12px 24px;background:linear-gradient(135deg,#22c55e,#16a34a);color:#fff;border:none">${iconHtml('fa-phone')} 接听</button>
    </div>
  </div>`;
}

// ==================== 历史回放（只读归档 + 右上角回拨） ====================
function replayHtml(recordId: string): string {
  const r = getRecord(recordId);
  if (!r) return backOnly('记录不存在');
  const lines = r.lines.length
    ? r.lines.map(l => `<div class="th-cl-line ${l.who === 'me' ? 'th-cl-line-me' : 'th-cl-line-peer'}">
        <span class="th-cl-bubble">${esc(l.text).replace(/\n/g, '<br>')}</span>
        <button class="th-cl-iconbtn" data-cl-line-stash="${esc(r.id)}:${esc(l.id)}" type="button" title="带回主聊" style="width:22px;height:22px;font-size:10px;opacity:.6">${iconHtml('fa-syringe')}</button>
        <button class="th-cl-iconbtn" data-cl-line-del="${esc(r.id)}:${esc(l.id)}" type="button" title="删除本句" style="width:22px;height:22px;font-size:10px;opacity:.6">${iconHtml('fa-trash')}</button>
      </div>`).join('')
    : `<div class="th-cl-empty-sub" style="padding:24px;text-align:center">${r.missed ? '这是一通未接来电，无语音正文；可点击右上角「回拨」重新连线。' : '本次通话无正文记录。'}</div>`;
  return `<div class="th-cl-app">
    <div class="th-cl-topbar">
      <button class="th-cl-back" data-cl-back type="button">${iconHtml('fa-arrow-left')}</button>
      <span class="th-cl-title">${avatar(r.peerName)} ${esc(r.peerName)} · 通话归档</span>
      <span class="th-cl-topbar-acts">
        <span class="th-cl-row-time" style="margin-right:6px">${timeLabel(r.lastTs)}${durLabel(r.duration) ? ' · ' + durLabel(r.duration) : ''}</span>
        <button class="th-cl-primary" data-cl-redial="${esc(r.id)}" type="button">${iconHtml('fa-phone')} 回拨</button>
      </span>
    </div>
    <div class="th-cl-lines" style="flex:1;overflow:auto;padding:16px">${lines}</div>
  </div>`;
}

// ==================== 通话中（大屏双栏声波卡 + 实时字幕流，窄屏自动回落单栏） ====================
function incallHtml(recordId: string): string {
  const r = getRecord(recordId);
  if (!r) return backOnly('记录不存在');
  const lastPeerId = [...r.lines].reverse().find(x => x.who === 'peer')?.id || '';
  const lines = r.lines.length
    ? r.lines.map(l => `<div class="th-cl-line ${l.who === 'me' ? 'th-cl-line-me' : 'th-cl-line-peer'}">
        <span class="th-cl-bubble">${esc(l.text).replace(/\n/g, '<br>')}</span>
        ${l.who === 'peer' && l.id === lastPeerId && !_busy ? `<button class="th-cl-iconbtn" data-cl-line-reroll="${esc(r.id)}:${esc(l.id)}" type="button" title="重说这一句" style="width:22px;height:22px;font-size:10px;opacity:.65">${iconHtml('fa-rotate')}</button>` : ''}
        ${!_busy ? `<button class="th-cl-iconbtn" data-cl-line-stash="${esc(r.id)}:${esc(l.id)}" type="button" title="带回主聊" style="width:22px;height:22px;font-size:10px;opacity:.55">${iconHtml('fa-syringe')}</button>` : ''}
        ${!_busy ? `<button class="th-cl-iconbtn" data-cl-line-del="${esc(r.id)}:${esc(l.id)}" type="button" title="删除本句" style="width:22px;height:22px;font-size:10px;opacity:.5">${iconHtml('fa-trash')}</button>` : ''}
      </div>`).join('')
    : `<div class="th-cl-empty-sub" style="padding:18px;text-align:center">已接通，开口说点什么吧…</div>`;
  return `<div class="th-cl-app th-cl-incall th-cl-incall-v2">
    <div class="th-cl-stage">
      <div class="th-cl-stage-ring${_busy ? ' is-speaking' : ''}">${esc((r.peerName || '?').slice(0, 1))}</div>
      <div class="th-cl-stage-name">${esc(r.peerName)}</div>
      <div class="th-cl-stage-state">${iconHtml('fa-phone')} ${_busy ? '对方正在说话…' : '语音连线中'}</div>
      <div class="th-cl-eq${_busy ? ' is-speaking' : ''}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="th-cl-stage-ops">
        <button class="th-cl-hangup" data-cl-hangup="${esc(r.id)}" type="button" title="挂断通话">${iconHtml('fa-phone-slash')}</button>
      </div>
    </div>
    <div class="th-cl-stream">
      <div class="th-cl-incall-top">
        <span class="th-cl-incall-peer">${avatar(r.peerName)}<span class="th-cl-incall-name">${esc(r.peerName)} · 实时转写流</span></span>
        <span class="th-cl-incall-timer">${iconHtml('fa-phone')} 通话中${_busy ? ' · 对方说话中…' : ''}</span>
      </div>
      <div class="th-cl-lines">${lines}</div>
      <div class="th-cl-inputbar">
        <input type="text" class="th-cl-input th-cl-field" placeholder="说点什么…" ${_busy ? 'disabled' : ''}>
        <button class="th-cl-send" data-cl-send="${esc(r.id)}" type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-paper-plane')}</button>
        <button class="th-cl-hangup th-cl-hangup-sm" data-cl-hangup="${esc(r.id)}" type="button" title="挂断">${iconHtml('fa-phone-slash')}</button>
      </div>
    </div>
  </div>`;
}

function backOnly(msg: string): string {
  return `<div class="th-cl-app"><div class="th-cl-topbar"><button class="th-cl-back" data-cl-back type="button">${iconHtml('fa-arrow-left')}</button><span class="th-cl-title">${esc(msg)}</span></div></div>`;
}

// ==================== 底部 sheet：选联系人拨号 ====================
function pickInnerHtml(): string {
  const contacts = getContacts().filter(c => !c.isUser);
  const cards = contacts.length
    ? contacts.map(c => `<button class="th-cl-pcard" data-cl-pick="${esc(c.id)}" type="button">
        <span class="th-cl-pcard-av">${esc((c.name || '?').slice(0, 1))}</span>
        <span class="th-cl-pcard-name">${esc(c.name)}</span>
      </button>`).join('')
    : `<div class="th-cl-empty-sub">联系人中心暂无角色，先去添加联系人。</div>`;
  return `<div class="th-cl-form">
    <div class="th-cl-set-hint">选一个角色拨号，用文字打电话。</div>
    <label class="th-cl-frow"><span>通话参考最近正文</span><input type="checkbox" class="th-cl-pick-floors" ${getCallSettings().useFloors ? 'checked' : ''}></label>
    <div class="th-cl-pcard-grid">${cards}</div>
  </div>`;
}

const CALL_SET_CATS = normalizeScaffoldCats([
  'read',
  'write',
  'auto',
  'prompts',
  'api',
  'data',
] as ScaffoldCatDef[]);
let _callSetCat = 'read';

function settingsDetailHtml(cat = _callSetCat): string {
  const s = getCallSettings();
  const wbReady = isWorldbookAvailable();
  const row = (label: string, hint: string, cls: string, on: boolean) =>
    `<label class="th-cl-frow th-cl-frow-sw"><span>${esc(label)}<small>${esc(hint)}</small></span><input type="checkbox" class="${cls}" ${on ? 'checked' : ''}></label>`;
  if (cat === 'write') {
    return `<div class="th-cl-form">
      <div class="th-cl-set-sec">${iconHtml('fa-syringe')} 带回主聊 / 注入正文</div>
      ${injectPlanPanelHtml('call')}
      ${renderEcoScopeNotice('通话', '一对一听筒语音节奏由角色人设、关系与通话前情决定')}
      <div class="th-cl-set-sec">${iconHtml('fa-upload')} 通话 → 角色卡世界书</div>
      <div class="th-cl-set-hint">挂断后把本次通话沉淀成角色卡世界书条目，正文可读（禁递归）。</div>
      ${wbSyncPanelHtml('call')}
    </div>`;
  }
  if (cat === 'auto') {
    return `<div class="th-cl-form">
      <div class="th-cl-set-sec">${iconHtml('fa-bolt')} 楼层自动触发</div>
      ${row('启用自动触发', '正文每推进设定楼数，随机一位联系人拨来一通未接来电', 'th-cl-set-autoen', s.autoInterval > 0)}
      ${s.autoInterval > 0 ? `<label class="th-cl-frow"><span>每隔 N 楼</span><input type="number" min="1" max="200" class="th-cl-set-auto th-cl-field" value="${esc(String(s.autoInterval))}"></label>` : ''}
    </div>`;
  }
  if (cat === 'api') {
    return `<div class="th-cl-form">
      <div class="th-cl-set-sec">${iconHtml('fa-gauge-high')} API 利用</div>
      <div class="th-cl-set-hint">每次通话发言的产出项与条数，省 token。</div>
      ${apiPlanPanelHtml('call')}
    </div>`;
  }
  if (cat === 'prompts') {
    return `<div class="th-cl-form">${promptListPanelHtml('call')}</div>`;
  }
  if (cat === 'data') {
    return `<div class="th-cl-form">
      <div class="th-cl-set-sec">${iconHtml('fa-brain')} 记忆管理</div>
      <button class="th-cl-btn" data-cl-set-memory type="button">${iconHtml('fa-brain')} 查看/编辑通话会话记忆</button>
      ${appMemPanelHtml('call')}
      <div class="th-cl-set-sec">${iconHtml('fa-database')} 数据</div>
      <button class="th-cl-danger-btn" data-cl-clear type="button">${iconHtml('fa-trash')} 清空全部通话记录</button>
    </div>`;
  }
  return `<div class="th-cl-form">
    <div class="th-cl-set-sec">${iconHtml('fa-sliders')} 生成上下文</div>
    ${row('通话参考最近正文', '对方开口时读取最近几楼酒馆正文，贴合当前剧情', 'th-cl-set-floors', s.useFloors)}
    <label class="th-cl-frow"><span>参考正文读取楼层数</span><input type="number" min="1" max="30" class="th-cl-set-floorcount th-cl-field" value="${esc(String(s.floorCount))}"></label>
    <label class="th-cl-frow"><span>对方一次最多说几句</span><input type="number" min="1" max="20" class="th-cl-set-bubbles th-cl-field" value="${esc(String(s.maxBubbles))}"></label>
    ${row('启用通话会话记忆', '关闭后不读写本通话的记忆（每次通话都从头开始）', 'th-cl-set-mem', s.memoryEnabled)}
    <div class="th-cl-set-sec">${iconHtml('fa-book')} 绑定世界书（设定来源）</div>
    <div class="th-cl-set-hint">${wbReady ? '勾选要用的世界书条目即生效（作为对方角色/世界的权威设定并入生成），可跨多本书混选。' : '当前环境无世界书接口。'}</div>
    <div class="th-cl-wbpick" data-cl-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
  </div>`;
}

function settingsInnerHtml(): string {
  return `<div class="thw-app th-cl-set-app">${scaffoldViewHtml({
    attrPrefix: 'cl',
    title: '通话设置',
    cats: CALL_SET_CATS,
    active: _callSetCat,
    detailHtml: settingsDetailHtml(_callSetCat),
    rootClass: 'th-cl-settings',
    hideTopbar: true,
  })}</div>`;
}
function sheetHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet.kind === 'pick') { title = '拨号'; inner = pickInnerHtml(); }
  else if (_sheet.kind === 'settings') { title = '通话设置'; inner = settingsInnerHtml(); }
  else if (_sheet.kind === 'prompts') { title = '功能提示词'; inner = promptListPanelHtml('call'); }
  else if (_sheet.kind === 'prompt') { title = '编辑提示词'; inner = promptEditPanelHtml('call', _sheet.id); }
  return `<div class="th-cl-sheet-mask" data-cl-sheet-close>
    <div class="th-cl-sheet" data-cl-sheet-body>
      <div class="th-cl-sheet-head"><span>${title}</span><button class="th-cl-sheet-x" data-cl-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="th-cl-sheet-content">${inner}</div>
    </div>
  </div>`;
}

// ==================== 渲染 ====================
function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('call', { view: _view, sheet: _sheet?.kind });
  let view: string;
  if (_view.name === 'dialing') view = dialingHtml(_view.recordId);
  else if (_view.name === 'incoming') view = incomingHtml(_view.recordId);
  else if (_view.name === 'incall') view = incallHtml(_view.recordId);
  else if (_view.name === 'replay') view = replayHtml(_view.recordId);
  else view = listHtml();
  root.innerHTML = view + sheetHtml();
  if (_view.name === 'incall') {
    const ln = root.querySelector('.th-cl-lines') as HTMLElement | null;
    if (ln) ln.scrollTop = ln.scrollHeight;
  }
  if (_sheet && _sheet.kind === 'prompt') {
    const host = root.querySelector('.th-cl-sheet-content') as HTMLElement | null;
    if (host) bindPromptWbHost(host);
  }
  if (_sheet && _sheet.kind === 'settings' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-cl-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getCallSettings().worldbookEntryKeys || [], (keys) => updateCallSettings({ worldbookEntryKeys: keys }));
  }
}
function go(v: ViewState): void {
  if (_view.name === 'dialing' && v.name !== 'dialing' && _dialTimer) { clearTimeout(_dialTimer); _dialTimer = null; }
  _view = v; _sheet = null; render();
}
function openSheet(s: NonNullable<SheetState>): void { _sheet = s; render(); }
function closeSheet(): void { _sheet = null; render(); }

// ==================== 通话流程 ====================
function startCall(contactId: string): void {
  const c = getContacts().find(x => x.id === contactId);
  if (!c) return;
  const rec = createRecord({ contactId: c.id, peerName: c.name });
  ensureSession({ id: sessionIdOf(rec), appId: APP_ID, appName: '通话', title: `与${c.name}通话`, contactId: c.id });
  go({ name: 'dialing', recordId: rec.id });
  if (_dialTimer) clearTimeout(_dialTimer);
  _dialTimer = setTimeout(() => {
    _dialTimer = null;
    const root = rootEl();
    const overlay = root?.closest<HTMLElement>('.th-modal-overlay-2');
    if (!root || !root.isConnected || (overlay && overlay.style.display === 'none')) {
      _view = { name: 'list' };
      return;
    }
    if (_view.name !== 'dialing' || _view.recordId !== rec.id) return;
    _callStart = Date.now();
    go({ name: 'incall', recordId: rec.id });
    peerSpeak(rec.id, '（对方接起了电话）你好，是我。', true);
  }, 1200);
}

export function incomingCall(contactId?: string): void {
  const cs = getContacts().filter(c => !c.isUser);
  const c = contactId ? cs.find(x => x.id === contactId) : cs[Math.floor(Math.random() * cs.length)];
  if (!c) { thToast('暂无联系人可来电', 'warn'); return; }
  const rec = createRecord({ contactId: c.id, peerName: c.name, missed: true });
  ensureSession({ id: sessionIdOf(rec), appId: APP_ID, appName: '通话', title: `与${c.name}通话`, contactId: c.id });
  if (!rootEl()) {
    _view = { name: 'incoming', recordId: rec.id };
    _sheet = null;
    openApp();
  } else {
    go({ name: 'incoming', recordId: rec.id });
  }
}

async function peerSpeak(recordId: string, userText: string, firstTurn = false): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('call', 'talk')) { thToast('「通话回复」已在 API 设置里关闭', 'warn'); return; }
  const rec = getRecord(recordId);
  if (!rec) return;
  const c = contactOf(rec);
  const mySeq = ++_callGenSeq;
  _busy = true; render();
  try {
    const clockLine = (() => { try { return formatWorldClock(); } catch { return ''; } })();
    const contactWb = c ? await buildContactWbContext(c.id).catch(() => '') : '';
    const persona = [
      c?.persona,
      c?.relationship ? `与我的关系：${c.relationship}` : '',
      c?.appearance,
      clockLine ? `当前时刻：${clockLine}` : '',
      contactWb ? `【本作绑定设定，供参考界定，勿逐字复述】\n${contactWb}` : '',
    ].filter(Boolean).join('\n') || `你是「${rec.peerName}」。`;
    const instruction = getPromptText('call.talk');
    const cs = getCallSettings();
    const bubbles = await sessionReply({
      sessionId: sessionIdOf(rec),
      persona,
      userText: firstTurn ? (userText || '（我拨通了你的电话）') : userText,
      instruction,
      readFloors: cs.useFloors ? Math.max(1, cs.floorCount || 6) : 0,
      maxBubbles: Math.max(1, cs.maxBubbles || 4),
      jailbreak: (getPromptText('call.jailbreak') || '').trim(),
      contactId: rec.contactId, appId: APP_ID, appName: '通话',
      promptId: 'call.talk',
      actionId: 'call.talk',
      qualityBlocks: QUALITY_DIALOGUE,
      noMemory: !cs.memoryEnabled,
    });
    if (mySeq !== _callGenSeq) return;
    bubbles.forEach(b => addLine(recordId, 'peer', b));
  } catch (e) {
    if (mySeq !== _callGenSeq || e instanceof StaleWorldRequestError) return;
    console.error('[call] peerSpeak failed', e);
    thToast('通话生成失败，请检查 API 设置', 'error');
    // 生成失败不伪造对方发言，也不把占位文本写入通话记录；用户可稍后重试。
  } finally {
    if (mySeq === _callGenSeq) {
      _busy = false;
      render();
    }
  }
}


function hangup(recordId: string): void {
  // 允许随时挂断：若正在生成，则递增序列号使在途回复自动丢弃而不落库。
  if (_busy) {
    _callGenSeq++;
    _busy = false;
    thToast('已挂断通话，在途语音已取消', 'info');
  }
  const dur = _callStart ? Math.max(1, Math.round((Date.now() - _callStart) / 1000)) : 0;
  markCallEnd(recordId, dur);
  _callStart = 0;
  // 挂断后把本次通话沉淀成角色卡世界书条目（mode=off 时 runMemorySync 自行跳过）
  try {
    const rec = getRecord(recordId);
    if (rec && rec.lines.length) {
      const transcript = rec.lines.map(l => `${l.who === 'me' ? '我' : rec.peerName}：${l.text}`).join('\n');
      void runMemorySync({
        appId: 'call', appName: '通话', memType: '通话', memKey: 'call:' + recordId,
        title: `与${rec.peerName}的通话`,
        content: `【通话·${rec.peerName}】${dur ? `（${durLabel(dur)}）` : ''}\n${transcript}`,
      });
    }
  } catch (e) { void e; }
  go({ name: 'list' });
}

// ==================== 事件委托 ====================
function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._clBound) return;
  (root as any)._clBound = true;

  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (_sheet && onSheetClick(t, ev)) return;

    if (t.closest('[data-cl-back]')) { go({ name: 'list' }); return; }
    if (t.closest('[data-cl-settings]')) { openSheet({ kind: 'settings' }); return; }
    if (t.closest('[data-cl-prompts]')) { openSheet({ kind: 'prompts' }); return; }
    if (t.closest('[data-cl-new]')) { openSheet({ kind: 'pick' }); return; }
    if (t.closest('[data-cl-sim-incoming]')) { incomingCall(); return; }
    if (t.closest('[data-cl-cancel]')) { go({ name: 'list' }); return; }

    const acceptBtn = t.closest('[data-cl-accept]') as HTMLElement | null;
    if (acceptBtn) {
      const recId = acceptBtn.getAttribute('data-cl-accept') || '';
      const rec = getRecord(recId);
      if (rec) {
        clearMissed(rec.id);
        ensureSession({ id: sessionIdOf(rec), appId: APP_ID, appName: '通话', title: `与${rec.peerName}通话`, contactId: rec.contactId });
        _callStart = Date.now();
        go({ name: 'incall', recordId: rec.id });
        void peerSpeak(rec.id, '（我接听了你主动打来的电话）喂？', true);
      }
      return;
    }
    const rejectBtn = t.closest('[data-cl-reject]') as HTMLElement | null;
    if (rejectBtn) {
      const recId = rejectBtn.getAttribute('data-cl-reject') || '';
      if (recId) {
        markMissed(recId);
        const rec = getRecord(recId);
        if (rec) {
          try {
            (window as any).__th_world_wechat__?.pushContactMessage?.({
              name: rec.peerName,
              contactId: rec.contactId,
              text: '刚刚给你打电话没接通，忙完了给我回个消息呀。',
              sourceLabel: '未接来电留言',
            });
          } catch (e) { void e; }
        }
      }
      thToast('已拒接，已记为未接来电并同步转微信留言', 'info');
      go({ name: 'list' });
      return;
    }

    const redial = t.closest('[data-cl-redial]') as HTMLElement | null;
    if (redial) {
      const rec = getRecord(redial.getAttribute('data-cl-redial') || '');
      if (rec?.contactId) startCall(rec.contactId);
      else if (rec) {
        const fresh = createRecord({ peerName: rec.peerName });
        ensureSession({ id: sessionIdOf(fresh), appId: APP_ID, appName: '通话', title: `与${fresh.peerName}通话` });
        _callStart = Date.now();
        go({ name: 'incall', recordId: fresh.id });
      }
      return;
    }

    const lineStash = t.closest('[data-cl-line-stash]') as HTMLElement | null;
    if (lineStash) {
      ev.stopPropagation();
      const [recId, lineId] = (lineStash.getAttribute('data-cl-line-stash') || '').split(':');
      const r = recId ? getRecord(recId) : undefined;
      const ln = r?.lines.find(x => x.id === lineId);
      if (r && ln) {
        const who = ln.who === 'me' ? '我' : r.peerName;
        addToStash('call', `通话·${r.peerName}`, `${who}（电话里）：${ln.text}`);
        thToast(backfeedToastText('通话对白'), 'success');
      }
      return;
    }

    const lineDel = t.closest('[data-cl-line-del]') as HTMLElement | null;
    if (lineDel) {
      ev.stopPropagation();
      const [recId, lineId] = (lineDel.getAttribute('data-cl-line-del') || '').split(':');
      if (recId && lineId) { deleteLine(recId, lineId); render(); }
      return;
    }

    const lineReroll = t.closest('[data-cl-line-reroll]') as HTMLElement | null;
    if (lineReroll) {
      ev.stopPropagation();
      if (_busy) return;
      const [recId, lineId] = (lineReroll.getAttribute('data-cl-line-reroll') || '').split(':');
      if (recId && lineId) {
        deleteLine(recId, lineId);
        const r = getRecord(recId);
        const lastMe = r ? [...r.lines].reverse().find(x => x.who === 'me')?.text : '';
        void peerSpeak(recId, lastMe || '（重新回应上一句）', !lastMe);
      }
      return;
    }

    const recall = t.closest('[data-cl-recall]') as HTMLElement | null;
    if (recall) {
      ev.stopPropagation();
      const rec = getRecord(recall.getAttribute('data-cl-recall') || '');
      if (rec?.contactId) startCall(rec.contactId);
      else if (rec) {
        const fresh = createRecord({ peerName: rec.peerName });
        ensureSession({ id: sessionIdOf(fresh), appId: APP_ID, appName: '通话', title: `与${fresh.peerName}通话` });
        _callStart = Date.now();
        go({ name: 'incall', recordId: fresh.id });
      }
      return;
    }
    const recDel = t.closest('[data-cl-rec-del]') as HTMLElement | null;
    if (recDel) {
      ev.stopPropagation();
      const id = recDel.getAttribute('data-cl-rec-del') || '';
      void confirmDel('删除这条通话记录？').then(ok => { if (ok) { deleteRecord(id); render(); } });
      return;
    }
    const rec = t.closest('[data-cl-rec]') as HTMLElement | null;
    if (rec) {
      const r = getRecord(rec.getAttribute('data-cl-rec') || '');
      if (r) { clearMissed(r.id); go({ name: 'replay', recordId: r.id }); }
      return;
    }

    const send = t.closest('[data-cl-send]') as HTMLElement | null;
    if (send) {
      if (_busy) { thToast('对方正在说话，请稍候再发', 'warn'); return; }
      const recordId = send.getAttribute('data-cl-send') || '';
      const input = rootEl()?.querySelector('.th-cl-input') as HTMLInputElement | null;
      const text = (input?.value || '').trim();
      if (!text) return;
      addLine(recordId, 'me', text);
      if (input) input.value = '';
      peerSpeak(recordId, text);
      return;
    }
    const hu = t.closest('[data-cl-hangup]') as HTMLElement | null;
    if (hu) { hangup(hu.getAttribute('data-cl-hangup') || ''); return; }
  });

  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (t && t.classList.contains('th-cl-input') && (ev as KeyboardEvent).key === 'Enter') {
      ev.preventDefault();
      (rootEl()?.querySelector('[data-cl-send]') as HTMLElement | null)?.click();
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (t.classList.contains('th-cl-pick-floors')) { updateCallSettings({ useFloors: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('th-cl-set-floors')) { updateCallSettings({ useFloors: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('th-cl-set-floorcount')) { updateCallSettings({ floorCount: Math.max(1, Math.min(30, Number((t as HTMLInputElement).value) || 6)) }); return; }
    if (t.classList.contains('th-cl-set-bubbles')) { updateCallSettings({ maxBubbles: Math.max(1, Math.min(20, Number((t as HTMLInputElement).value) || 4)) }); return; }
    if (t.classList.contains('th-cl-set-mem')) { updateCallSettings({ memoryEnabled: (t as HTMLInputElement).checked }); return; }
    if (t.closest('[data-wbsync-app]')) { if (bindWbSyncPanelChange(ev as Event)) return; }
    if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev as Event); return; }
    if (t.closest('[data-inj-app]')) { bindInjectPlanPanelChange(ev as Event); return; }
    if (t.classList.contains('th-cl-set-autoen')) { updateCallSettings({ autoInterval: (t as HTMLInputElement).checked ? 20 : 0 }); render(); return; }
    if (t.classList.contains('th-cl-set-auto')) { updateCallSettings({ autoInterval: Math.max(1, Math.min(200, Number((t as HTMLInputElement).value) || 0)) }); return; }
  });
}

function onSheetClick(t: HTMLElement, ev: Event): boolean {
  if (!_sheet) return false;
  if (_sheet.kind === 'settings') {
    if (scaffoldHandleNav(t, {
      attrPrefix: 'cl',
      root: rootEl(),
      getActive: () => _callSetCat,
      setActive: (id) => { _callSetCat = id; },
      renderDetail: (cat) => settingsDetailHtml(cat),
      rebind: (detail) => {
        if (_callSetCat === 'read' && isWorldbookAvailable()) {
          const host = detail.querySelector('[data-cl-wbpick-host]') as HTMLElement | null;
          if (host) bindWbPicker(host, () => getCallSettings().worldbookEntryKeys || [], (keys) => updateCallSettings({ worldbookEntryKeys: keys }));
        }
      },
    })) return true;
    const pr = bindPromptPanelClick(ev);
    if (pr) {
      if (pr.action === 'edit') { openSheet({ kind: 'prompt', id: pr.id }); return true; }
      return true;
    }
    if (t.closest('[data-wbsync-app]')) { if (bindWbSyncPanel(ev)) return true; }
    if (t.closest('[data-apiplan-app]')) { const reset = t.closest('[data-apiplan-reset]'); if (bindApiPlanPanel(ev)) { if (reset) render(); return true; } }
    if (t.closest('[data-inj-app]')) { if (bindInjectPlanPanel(ev)) return true; }
    if (t.closest('[data-amem-app]')) { if (bindAppMemPanel(ev)) return true; }
    if (t.closest('[data-cl-set-memory]')) {
      const first = getRecords()[0];
      if (first) { try { openSessionMemory(sessionIdOf(first)); } catch (e) { void e; } }
      else thToast('还没有通话记录记忆', 'info');
      return true;
    }
    if (t.closest('[data-cl-clear]')) { void thConfirm({ title: '清空通话记录', message: '删除全部通话记录？设置保留。不可恢复。', danger: true, confirmText: '清空' }).then(ok => { if (ok) { clearAll(); render(); thToast('已清空通话记录', 'success'); } }); return true; }
    if (t.closest('[data-cl-wbpick-host]')) return true;
  }
  if (_sheet.kind === 'prompts' || _sheet.kind === 'prompt') {
    const r = bindPromptPanelClick(ev);
    if (r) {
      if (r.action === 'edit') { openSheet({ kind: 'prompt', id: r.id }); return true; }
      if (r.action === 'back') { openSheet({ kind: 'prompts' }); return true; }
      if (r.action === 'saved' || r.action === 'reset') { openSheet({ kind: 'prompts' }); return true; }
      return true;
    }
    if (t.closest('.th-wapp-pe') || t.closest('.th-wapp-pl')) return true;
  }
  if (t.classList?.contains('th-cl-sheet-mask') || t.closest('.th-cl-sheet-x')) { closeSheet(); return true; }
  const pick = t.closest('[data-cl-pick]') as HTMLElement | null;
  if (pick && _sheet.kind === 'pick') {
    updateCallSettings({ useFloors: !!qs<HTMLInputElement>('.th-cl-pick-floors')?.checked });
    closeSheet();
    startCall(pick.getAttribute('data-cl-pick') || '');
    return true;
  }
  return false;
}

async function confirmDel(msg: string): Promise<boolean> {
  try { return await thConfirm({ title: '确认删除', message: msg, confirmText: '删除', danger: true }); } catch (e) { console.error('[call] confirm failed', e); return false; }
}

// ==================== 自动触发（每 N 楼来一通未接来电，非打扰，仅落记录）====================
function spawnMissedCall(): boolean {
  const cs = getContacts().filter(c => !c.isUser);
  if (!cs.length) return false;
  const c = cs[Math.floor(Math.random() * cs.length)];
  createRecord({ contactId: c.id, peerName: c.name, missed: true });
  try {
    (window as any).__th_world_wechat__?.pushContactMessage?.({
      name: c.name,
      contactId: c.id,
      text: '刚打你电话没接，看到记得回我一下。',
      sourceLabel: '未接来电留言',
    });
  } catch (e) { void e; }
  thToast(`${c.name} 拨来的未接来电（已附微信留言）`, 'info');
  return true;
}
function maybeAutoCall(): void {
  try {
    if (!shouldAutoTrigger('call')) return;
    const s = getCallSettings();
    if (!s.autoInterval || s.autoInterval <= 0) return;
    const cur = getTavernFloorCount();
    if (cur - s.lastFloor < s.autoInterval) return;
    if (spawnMissedCall()) updateCallSettings({ lastFloor: cur });
  } catch (e) { void e; }
}

// ==================== 入口 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-phone')} 通话`, phoneShellHtml({ rid: RID, appClass: 'th-cl' }), {
    maxWidth: CALL_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  maybeAutoCall();
  render();
}

export function openCall(contactId?: string): void {
  _view = { name: 'list' }; _sheet = null; _callStart = 0;
  openApp();
  if (contactId && getContacts().some(x => x.id === contactId)) { startCall(contactId); }
}

registerWorldApp({
  id: 'call', name: '通话', icon: 'fa-phone',
  accent: 'linear-gradient(135deg,#22c55e,#16a34a)', order: 80, open: openCall,
  unread: () => { try { return getMissedCount(); } catch { return 0; } },
  wbKeys: () => getCallSettings().worldbookEntryKeys || [],
});

// 自动触发登记
registerAutoAgent({
  id: 'call', name: '通话', icon: 'fa-phone', desc: '每 N 楼随机来一通未接来电',
  getInterval: () => { try { return getCallSettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => updateCallSettings({ autoInterval: n }),
  getLastFloor: () => { try { return getCallSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { spawnMissedCall(); },
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_call__ = { openCall, incomingCall };
} catch (e) { void e; }

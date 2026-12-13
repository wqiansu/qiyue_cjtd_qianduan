import { esc, escAttr, qs, __doc, safeCssUrl } from '../../lib/dom-utils';
import { themePanel, applyAppearanceLive } from './settings-panels-ui';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock, pickImageFile } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { registerWorldApp, syncWorldAppView, getWorldConfig, saveWorldConfig, getWorldApp, getWorldStorageLedger, resolveWorldWrite, readWorldRaw, restoreWorldRaw, hasPendingWorldWrite, type GenderMode } from '../../lib/world/world-store';
import { thToast, thConfirm } from '../../lib/world/ui-kit';
import { getTavernUserPersona } from '../../lib/tavern-api';
import {
  getWorldApiPresets, getActiveWorldApiName, setActiveWorldApiName, getWorldApiPreset,
  upsertWorldApiPreset, deleteWorldApiPreset, addWorldApiPreset, isWorldApiConfigured,
  fetchWorldApiModels, testWorldApi,
  getWorldApiTiers, saveWorldApiTiers,
  type WorldApiPreset, type SamplingVal,
} from '../../lib/world/world-api';
import { listWorldPacks, getActiveWorldPack, setActiveWorldPack, exportWorldPackJson, importWorldPackJson, WORLD_GENRES, getWorldGenre, getActiveGenreKey, setActiveGenreKey } from '../../lib/world/world-pack';
import { getPulseConfig, savePulseConfig, runWorldPulse, runSocialPulse, isPulseBusy, type PulseExtendedSocialAppId } from '../../lib/world/world-pulse';
import { getWorldClock, setWorldClock, formatWorldClock } from '../../lib/world/world-clock';
import {
  getGlobalReadConfig, setGlobalReadConfig, DEFAULT_EXCLUDE_TAGS, DEFAULT_EXTRACT_TAGS, type ExcludeTag, type ExtractTag,
} from '../../lib/world/read-config';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { getTavernFloorCount, getWorldRequestReceipts, getWorldRequestReceipt } from '../../lib/world/ai-chat';
import { isWorldbookAvailable, listCurrentCharConstantEntries, getCurrentCardPrimaryWorldbook } from '../../lib/world/worldbook';
import { ensureCijianV2Defaults, isCijianV2ActiveCard } from '../../lib/world/cijian-v2-seed';
import {
  getContacts, getContact, upsertContact, deleteContact, getUserContact, getEffectiveUserProfile,
  DEFAULT_APPEARANCE, type WorldContact,
} from '../../lib/world/contacts';
import {
  qualityHubListHtml, bindQualityHubToggle, promptEditPanelHtml, bindPromptPanelClick,
} from './world-app-settings';
import { QUALITY_APP_ID, getCustomQualityBlocks, addCustomQualityBlock, updateCustomQualityBlock, deleteCustomQualityBlock } from '../../lib/world/world-prompts';
import { openPromptComposerEditor } from '../prompt-settings';
import { gotoSettingsPage, type SettingsPageId } from '../../lib/settings-center';
import { readPromptGroup } from '../../lib/prompt-composer';
import { clearAllChats, clearAllMoments } from '../../lib/world/wechat-store';
import { clearAll as clearForum } from '../../lib/world/forum-store';
import { clearAll as clearCall } from '../../lib/world/call-store';
import { clearAll as clearTangxin } from '../../lib/world/tangxin-store';
import { clearAll as clearBili } from '../../lib/world/bili-store';
import { clearAll as clearXmly } from '../../lib/world/xmly-store';
import { clearAll as clearRed } from '../../lib/world/red-store';
import { clearAll as clearTaobao } from '../../lib/world/taobao-store';
import { clearAll as clearMeituan } from '../../lib/world/meituan-store';
import { clearAll as clearFanfan } from '../../lib/world/fanfan-store';
import { clearAll as clearBrowser } from '../../lib/world/browser-store';
import { clearAll as clearCal } from '../../lib/world/cal-store';
import { clearAll as clearDiary } from '../../lib/world/diary-store';
import { clearProducts, clearCandidates } from '../../lib/world/wkb-store';
import { clearAllEvolution, saveEvoConfig } from '../../lib/world/evolution-store';
import { resetWorldState } from '../../lib/world/world-state-store';
import { resetPlaces } from '../../lib/world/place-store';
import { getAutoAgents, isAutoStopped, setAutoStopped, getAutoAgent } from '../../lib/world/auto-registry';
import { auditStoredImages, getDataSafetyDiagnostics, IMAGE_LIBRARY_WARN_COUNT, IMAGE_TOTAL_WARN_BYTES } from '../../lib/world/data-safety';
import { BACKFEED_OPTIONS, getBackfeedMode, setBackfeedMode, getBackfeedOption, type BackfeedQuickMode } from '../../lib/world/backfeed-kit';
import { cloudSyncCardHtml, handleCloudSyncClick, handleCloudSyncChange } from './settings-cloud-ui';

const SET_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-settings-app-root';
let _busy = false;
// 清空数据——按 app 复选清理。每个 app 声明其「内容数据」LS key（不含接口/读取/提示词等共享配置）。
//   记忆会话/角色池是跨 app 的（按会话/联系人 id 存），不随单 app 清；各 app 自己的「数据管理」页可清自身。
//   图标不写死——用各 app 在注册表里的真实图标（保证已在 icons.ts 登记、桌面同款渲染）；缺失兜底通用图标。
const APP_DATA_KEYS: { id: string; name: string; keys: string[] }[] = [
  { id: 'wechat', name: '微信', keys: ['_th_world_wechat_v1'] },
  { id: 'forum', name: '世界论坛', keys: ['_th_world_forum_v1'] },
  { id: 'call', name: '通话', keys: ['_th_world_call_v1'] },
  { id: 'tangxin', name: '糖心直播（含听书）', keys: ['_th_world_tangxin_v1', '_th_world_xmly_v1'] },
  { id: 'bili', name: 'B站', keys: ['_th_world_bili_v1'] },
  { id: 'red', name: '小红书', keys: ['_th_world_red_v1'] },
  { id: 'taobao', name: '淘宝', keys: ['_th_world_taobao_v1'] },
  { id: 'meituan', name: '美团（含探店）', keys: ['_th_world_meituan_v1', '_th_world_fanfan_v1'] },
  { id: 'browser', name: '浏览器', keys: ['_th_world_browser_v1'] },
  { id: 'cal', name: '日历', keys: ['_th_world_cal_v1'] },
  { id: 'diary', name: '日记', keys: ['_th_world_diary_v1'] },
  { id: 'theater', name: '小剧场', keys: ['_th_world_theater_v1'] },
  { id: 'wkb', name: '工作台', keys: ['_th_world_wkb_v1'] },
  { id: 'evolution', name: '世界演化', keys: ['_th_world_evolution_v1', '_th_world_wstate_v1', '_th_world_places_v1', '_th_world_ledger_v1'] },
];
function wipeAppIcon(id: string): string { return getWorldApp(id)?.icon || 'fa-cube'; }
const _wipeSel = new Set<string>();  // 勾选待清空的 app id

type Cat = 'api' | 'read' | 'contacts' | 'world' | 'auto' | 'apps' | 'quality' | 'image' | 'theme' | 'data' | 'about';
const CATS: { id: Cat; icon: string; label: string; sub: string }[] = [
  { id: 'api', icon: 'fa-plug', label: 'API 接口', sub: '套件专用连接' },
  { id: 'read', icon: 'fa-book-open', label: '读取管理', sub: '字数上限 / 排除标签 / 世界书' },
  { id: 'contacts', icon: 'fa-address-book', label: '通讯录', sub: '全套件人物档案' },
  { id: 'world', icon: 'fa-venus', label: '全局生态', sub: '性别 / 图片字数' },
  { id: 'auto', icon: 'fa-bolt', label: '自动触发', sub: '各 app 楼层自动 / 急停总闸' },
  { id: 'apps', icon: 'fa-table-cells-large', label: '15 应用分设', sub: '三层合流 · 一键直达' },
  { id: 'quality', icon: 'fa-feather', label: '写作质感', sub: '去 AI 腔·全局共享' },
  { id: 'image', icon: 'fa-image', label: '文生图', sub: 'comfyui 后端' },
  { id: 'theme', icon: 'fa-palette', label: '主题外观', sub: '桌面皮肤' },
  { id: 'data', icon: 'fa-database', label: '数据管理', sub: '云存档 / 导出 / 清理' },
  { id: 'about', icon: 'fa-circle-info', label: '关于', sub: '版本与说明' },
];

let _cat: Cat = 'api';
// 写作质感二级状态：null=列表 / {id}=编辑已登记块（复用 promptEditPanelHtml） / {custom:id}=编辑自定义块
let _qualityEdit: { id: string } | null = null;
let _qualityCustomEdit: { id: string } | null = null;
// 通讯录二级状态：列表 / 编辑某人（id 为空=新建）
let _contactEdit: { id: string | null } | null = null;
let _ctWbKeys: string[] = [];   // 当前编辑人物绑定的世界书条目（随表单临时态，保存时落库）
// API 编辑选中的预设名
let _apiSel = '';
let _modelCache: string[] = [];
let _requestReceiptId = '';

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }

// ==================== 共享小组件 ====================
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}

// __SETTINGS_PANELS__

// ==================== API 接口分区 ====================
function samplingInput(label: string, cls: string, val: SamplingVal): string {
  const isNum = typeof val === 'number';
  return `<label class="thw-field thw-set-sampling"><div class="thw-flabel">${esc(label)}</div>
    <div class="thw-set-samprow">
      <select class="thw-input thw-set-sampmode" data-samp-for="${cls}">
        <option value="same_as_preset" ${val === 'same_as_preset' ? 'selected' : ''}>预设默认</option>
        <option value="unset" ${val === 'unset' ? 'selected' : ''}>不设置</option>
        <option value="custom" ${isNum ? 'selected' : ''}>自定义</option>
      </select>
      <input type="number" step="0.01" class="thw-input ${cls}" value="${isNum ? esc(String(val)) : ''}" ${isNum ? '' : 'disabled'} style="width:100px">
    </div></label>`;
}
// API 编辑区（预设列表 + 编辑表单）。拆出来便于「切预设/拉模型/保存」只局部替换，避免整页重渲染闪烁。
function apiLayoutHtml(): string {
  const presets = getWorldApiPresets();
  if (!_apiSel || !presets.some(p => p.name === _apiSel)) _apiSel = getActiveWorldApiName();
  const p = getWorldApiPreset(_apiSel) || presets[0];
  const active = getActiveWorldApiName();
  const presetRows = presets.map(x => `<button class="thw-set-apipreset${x.name === _apiSel ? ' on' : ''}" data-api-sel="${escAttr(x.name)}" type="button">
    <span class="thw-set-apidot${x.name === active ? ' active' : ''}"></span>
    <span class="thw-set-apiname">${esc(x.name)}</span>
    ${x.apiurl ? '' : `<span class="thw-tag thw-set-warn">未配置</span>`}
  </button>`).join('');
  const modelOpts = _modelCache.length
    ? `<datalist id="th-set-models">${_modelCache.map(m => `<option value="${escAttr(m)}">`).join('')}</datalist>` : '';
  return `<div class="thw-set-apilayout">
        <div class="thw-set-apilist">
          <div class="thw-set-subhead">共享连接预设池</div>
          ${presetRows}
          <div class="thw-set-apilist-acts">
            <button class="thw-btn thw-btn-mini" data-api-add type="button">${iconHtml('fa-plus')} 新建</button>
          </div>
        </div>

        <div class="thw-set-apiedit">
          <div class="thw-set-apiedit-head">
            <input type="text" class="thw-input thw-set-api-name" value="${escAttr(p.name)}" placeholder="预设名">
            <button class="thw-btn thw-btn-mini ${p.name === active ? 'thw-btn-primary' : ''}" data-api-activate type="button">${p.name === active ? iconHtml('fa-check') + ' 当前活动' : '设为活动'}</button>
            <button class="thw-iconbtn thw-set-api-del" data-api-del type="button" title="删除此预设">${iconHtml('fa-trash')}</button>
          </div>
          <div class="thw-set-grid2">
            <label class="thw-field"><div class="thw-flabel">API 源</div><input type="text" class="thw-input thw-set-api-source" value="${escAttr(p.source)}" placeholder="openai"></label>
            <label class="thw-field"><div class="thw-flabel">Base URL</div><input type="text" class="thw-input thw-set-api-url" value="${escAttr(p.apiurl)}" placeholder="https://api.example.com/v1"></label>
          </div>
          <label class="thw-field"><div class="thw-flabel">API Key</div><input type="password" class="thw-input thw-set-api-key" value="${escAttr(p.key)}" placeholder="sk-…" autocomplete="off"></label>
          <label class="thw-field"><div class="thw-flabel">模型 <button class="thw-btn thw-btn-mini thw-set-inlinebtn" data-api-models type="button">${iconHtml('fa-rotate')} 拉取列表</button></div>
            <input type="text" class="thw-input thw-set-api-model" value="${escAttr(p.model)}" placeholder="gpt-4o / claude-… " list="th-set-models">${modelOpts}</label>
          <details class="thw-set-advanced"><summary>采样参数（高级）</summary>
            <div class="thw-set-grid2">
              ${samplingInput('温度 temperature', 'thw-set-api-temp', p.temperature)}
              ${samplingInput('最大 tokens', 'thw-set-api-maxtok', p.max_tokens)}
              ${samplingInput('top_p', 'thw-set-api-topp', p.top_p)}
              ${samplingInput('top_k', 'thw-set-api-topk', p.top_k)}
              ${samplingInput('频率惩罚', 'thw-set-api-freq', p.frequency_penalty)}
              ${samplingInput('存在惩罚', 'thw-set-api-pres', p.presence_penalty)}
            </div>
          </details>
          <div class="thw-set-apiedit-foot">
            <button class="thw-btn" data-api-test type="button">${iconHtml('fa-paper-plane')} 连接测试</button>
            <button class="thw-btn-primary" data-api-save type="button">${iconHtml('fa-check')} 保存预设</button>
          </div>
        </div>
      </div>`;
}
// 只刷新 API 编辑区（切预设/拉模型/保存不整页重渲染，去除闪烁）。
function refreshApiLayout(): void {
  const host = rootEl()?.querySelector('[data-api-host]') as HTMLElement | null;
  if (host) host.innerHTML = apiLayoutHtml();
  const chip = rootEl()?.querySelector('[data-api-statuschip]') as HTMLElement | null;
  if (chip) { const ok = isWorldApiConfigured(); chip.className = `thw-set-statuschip ${ok ? 'ok' : 'bad'}`; chip.innerHTML = `${iconHtml(ok ? 'fa-circle-check' : 'fa-triangle-exclamation')} ${ok ? '已就绪' : '未配置'}`; }
}
function apiTiersHtml(): string {
  const tiers = getWorldApiTiers();
  const names = getWorldApiPresets().map(x => x.name);
  const sel = (cls: string, val: string) => `<select class="thw-select ${cls}"><option value="" ${!val ? 'selected' : ''}>跟随当前活动预设</option>` +
    names.map(n => `<option value="${escAttr(n)}" ${val === n ? 'selected' : ''}>${esc(n)}</option>`).join('') + `</select>`;
  return `<div class="thw-sec" style="margin-top:14px">
    <div class="thw-sec-title">${iconHtml('fa-sliders')} 三档模型路由（可选·提效省费）</div>
    <div class="thw-set-hint">留空则统一走上方活动预设；配好后可把核心演绎交给旗舰模型、把社区与摘要分流给快/省模型。</div>
    <div class="thw-set-grid2">
      <label class="thw-field"><div class="thw-flabel">核心演绎 <small>演化 / 世界态 / 小剧场</small></div>${sel('thw-set-tier-core', tiers.core)}</label>
      <label class="thw-field"><div class="thw-flabel">轻快社区 <small>世界论坛 / 小红书 / B站 / 社区联动</small></div>${sel('thw-set-tier-fast', tiers.fast)}</label>
      <label class="thw-field"><div class="thw-flabel">提取压缩 <small>记忆小结 / 摘要提取</small></div>${sel('thw-set-tier-extract', tiers.extract)}</label>
    </div>
    <div class="thw-set-foot"><button class="thw-btn-primary thw-btn-mini" data-api-tiers-save type="button">${iconHtml('fa-check')} 保存分流路由</button></div>
  </div>`;
}
function apiPanel(): string {
  const configured = isWorldApiConfigured();
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-plug')} API 接口</span>
      <span class="thw-set-statuschip ${configured ? 'ok' : 'bad'}" data-api-statuschip>${iconHtml(configured ? 'fa-circle-check' : 'fa-triangle-exclamation')} ${configured ? '已就绪' : '未配置'}</span></div>
    <div class="thw-content-pad thw-view-in">
      <div class="thw-set-hint">${iconHtml('fa-shield-halved')} 与主面板共用<b>同一套连接预设池</b>（任一处修改与切换活动预设都会即时同步）；下方三档路由可按用途把核心演绎、社区、提取压缩分别分流给不同模型。</div>
      <div data-api-host>${apiLayoutHtml()}</div>
      ${apiTiersHtml()}
    </div>
  </div>`;
}

// __SETTINGS_PANELS_2__

// ==================== 读取管理分区 ====================
// 排除标签行（每行一对 head/tail，可删；可直接改 head/tail 输入框即时落库）。
function excludeTagsRows(tags: ExcludeTag[]): string {
  if (!tags || !tags.length) return `<div class="thw-set-extags-empty">未设置排除标签（读取正文时不剔除任何结构）。</div>`;
  return tags.map((tg, i) => `<div class="thw-set-extag-row" data-extag-i="${i}">
    <input type="text" class="thw-input thw-set-extag-h" data-extag-edit="head" value="${escAttr(tg.head)}" placeholder="&lt;XXX&gt;">
    <span class="thw-set-extag-dots">…</span>
    <input type="text" class="thw-input thw-set-extag-t" data-extag-edit="tail" value="${escAttr(tg.tail)}" placeholder="&lt;/XXX&gt;">
    <button class="thw-iconbtn thw-set-extag-del" data-extag-del="${i}" type="button" title="删除">${iconHtml('fa-trash')}</button>
  </div>`).join('');
}
function refreshExcludeTags(): void {
  const host = rootEl()?.querySelector('[data-set-extags]') as HTMLElement | null;
  if (host) host.innerHTML = excludeTagsRows(getGlobalReadConfig().excludeTags || []);
}
// 提取标签行（双保险·先跑）：每行一对 head/tail，必须成对；可删、可即时改。
function extractTagsRows(tags: ExtractTag[]): string {
  if (!tags || !tags.length) return `<div class="thw-set-extags-empty">未设置提取标签（不启用提取，直接走下方排除规则）。</div>`;
  return tags.map((tg, i) => `<div class="thw-set-extag-row" data-xtag-i="${i}">
    <input type="text" class="thw-input thw-set-extag-h" data-xtag-edit="head" value="${escAttr(tg.head)}" placeholder="&lt;content&gt;">
    <span class="thw-set-extag-dots">…</span>
    <input type="text" class="thw-input thw-set-extag-t" data-xtag-edit="tail" value="${escAttr(tg.tail)}" placeholder="&lt;/content&gt;">
    <button class="thw-iconbtn thw-set-extag-del" data-xtag-del="${i}" type="button" title="删除">${iconHtml('fa-trash')}</button>
  </div>`).join('');
}
function refreshExtractTags(): void {
  const host = rootEl()?.querySelector('[data-set-xtags]') as HTMLElement | null;
  if (host) host.innerHTML = extractTagsRows(getGlobalReadConfig().extractTags || []);
}
function readPanel(): string {
  const c = getGlobalReadConfig();
  const wbReady = isWorldbookAvailable();
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-book-open')} 读取管理</span></div>
    <div class="thw-content-pad thw-view-in">
      <div class="thw-set-hint">${iconHtml('fa-circle-info')} <b>读不读正文、读最近几楼，由各 app 在自己的设置里决定。</b>这里只管全局的读取<b>裁剪</b>：字数上限 + 结构标签剔除，对所有 app 统一生效。</div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-layer-group')} 一键带回主聊默认去向</span></div>
        <div class="thw-set-hint">统一决定 15 个世界应用里点「带回主聊」时落到哪里（与 PC 注入台顶栏实时同步）。</div>
        <label class="thw-field"><div class="thw-flabel">默认反哺通道</div>
          <select class="thw-select thw-set-backfeed-mode">
            ${BACKFEED_OPTIONS.map(o => `<option value="${o.value}" ${getBackfeedMode() === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select></label>
        <div class="thw-set-hint" style="margin-top:4px">${esc(getBackfeedOption().hint)}</div>
      </div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-align-left')} 读取裁剪（全局）</span></div>
        <div class="thw-field"><div class="thw-flabel">最大读取字数 <small>0=不限；防止把状态栏 JSON 等长文塞爆</small></div>
          <input type="number" min="0" max="20000" step="500" class="thw-input thw-set-read-maxchars" value="${esc(String(c.maxChars))}"></div>
      </div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-crop-simple')} 提取标签 <small>双保险·先跑：只保留这些标签内的正文</small></span></div>
        <div class="thw-set-hint">若正文正常包在某对标签里（默认 <code>&lt;content&gt;</code>），这里配上它，读取时<b>只提取标签内的内容</b>，标签外的结构块（状态栏/推演/JSON 等）天然被挡在外面——比逐个排除更保险。<b>必须成对闭合</b>；找不到闭合尾标签则不生效，自动退回下方排除规则。没被任何提取标签包裹的楼层（如你的输入）会原样保留、再走排除。</div>
        <div class="thw-set-extags" data-set-xtags>${extractTagsRows(c.extractTags || [])}</div>
        <div class="thw-set-extags-add">
          <input type="text" class="thw-input thw-set-xtag-head" placeholder="头标签，如 &lt;content&gt;">
          <input type="text" class="thw-input thw-set-xtag-tail" placeholder="尾标签，如 &lt;/content&gt;">
          <button class="thw-btn thw-btn-mini thw-btn-primary" data-xtag-add type="button">${iconHtml('fa-plus')} 添加</button>
          <button class="thw-btn thw-btn-mini" data-xtag-reset type="button" title="恢复默认提取标签">${iconHtml('fa-rotate-left')} 默认</button>
        </div>
      </div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-scissors')} 排除标签 <small>后跑：从读取的正文里剔除这些结构块，防止撑爆字数</small></span></div>
        <div class="thw-set-hint">读取正文时，下列「头标签 … 尾标签」之间的内容会被整段抠掉（不计入字数、不喂给 AI）。常见如 <code>&lt;think&gt;</code>、<code>&lt;summary&gt;</code>、状态栏结构等。含孤儿闭合标签兜底（开标签丢失的畸形块也能清）。</div>
        <div class="thw-set-extags" data-set-extags>${excludeTagsRows(c.excludeTags)}</div>
        <div class="thw-set-extags-add">
          <input type="text" class="thw-input thw-set-extag-head" placeholder="头标签，如 &lt;think&gt;">
          <input type="text" class="thw-input thw-set-extag-tail" placeholder="尾标签，如 &lt;/think&gt;">
          <button class="thw-btn thw-btn-mini thw-btn-primary" data-extag-add type="button">${iconHtml('fa-plus')} 添加</button>
          <button class="thw-btn thw-btn-mini" data-extag-reset type="button" title="恢复默认排除标签">${iconHtml('fa-rotate-left')} 默认</button>
        </div>
      </div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 世界书条目作为上下文</span></div>
        <div class="thw-set-hint">${wbReady ? '勾选的世界书条目会作为全局上下文供各 app 生成参考（可跨多本书混选）；发送时会自动声明仅提取世界观/人物/风土事实，忽略主聊正文格式与 MVU 更新指令。' : '当前环境无世界书接口。'}</div>
        ${wbReady ? `${switchRow('自动引入角色卡常开（蓝灯）设定条目', '自动读取当前角色卡绑定世界书里已启用的常开世界观条目，跳过 MVU/状态栏/输出格式等主聊技术规则，避免世界应用与原作设定脱轨', 'thw-set-read-constwb', c.autoIncludeConstantWb !== false)}
        ${switchRow('全生态世界活态脉络同步', '零额外 API：自动将世界演化与世界态的公开大势、已知传闻、当前地点氛围与命中角色近期动向（严格过滤 hidden 暗线，≤600 字）注入微信/论坛/小红书/B站/小剧场等全部世界应用', 'thw-set-read-worldlive', getWorldConfig().worldLiveContextOn !== false)}
        <div class="thw-set-grid2" style="margin-top:6px;align-items:end">
          <label class="thw-field"><div class="thw-flabel">常开自动引入字数上限 <small>默认 4000，0=不自动引入</small></div>
            <input type="number" min="0" max="20000" step="500" class="thw-input thw-set-read-constmax" value="${esc(String(c.constantWbMaxChars ?? 4000))}"></label>
          <div style="padding-bottom:6px"><button class="thw-btn thw-btn-mini" data-set-wb-pick-const type="button">${iconHtml('fa-wand-magic-sparkles')} 一键勾选角色卡常开设定</button></div>
        </div>` : ''}
        <div class="thw-set-wbpick" data-set-wbpick-host>${wbReady ? wbPickerHtml(c.ctxWbKeys || []) : ''}</div>
      </div>
    </div>
  </div>`;
}

// ==================== 全局生态分区（性别 / 图片字数，全 app 同步）====================
function worldPanel(): string {
  const c = getWorldConfig();
  const g = c.gender;
  const d = c.imageDesc;
  const modeOpt = (v: GenderMode, label: string) => `<option value="${v}" ${g.mode === v ? 'selected' : ''}>${label}</option>`;
  const male = Math.max(0, Math.min(100, g.malePercent));
  const chipLabel = g.mode === 'allFemale' ? '全女性（默认）'
    : g.mode === 'allMale' ? '全男性'
    : g.mode === 'ratio' ? `女${100 - male}% / 男${male}%`
    : g.mode === 'custom' ? '自定义'
    : '全女性（默认）';
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-venus')} 全局生态</span>
      <span class="thw-set-statuschip ${g.mode === 'allFemale' ? 'ok' : ''}">${chipLabel}</span></div>
    <div class="thw-content-pad thw-view-in">
      <div class="thw-set-hint">${iconHtml('fa-circle-info')} 这里的设置<b>全局生效、同步到所有 app</b>（含浏览器）。改完下一轮 AI 生成即按新设置走，无需逐 app 调整。</div>

      ${(() => {
        const up = getEffectiveUserProfile();
        const badge = up.source === 'override' ? '已自定义覆盖' : up.source === 'tavern' ? '自动同步酒馆 Persona' : '未读到酒馆人设';
        return `<div class="thw-sec">
          <div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-user')} 主角 / 我（{{user}}）人设与性别</span>
            <span class="thw-set-statuschip ${up.source !== 'default' ? 'ok' : ''}">${badge}</span></div>
          <div class="thw-set-hint">默认自动读取酒馆当前生效的用户设定（<code>{{user}}</code> / <code>{{persona}}</code>）并注入全部世界应用，防止错认性别或称呼；可在此直接覆写（与通讯录「我」同步）。</div>
          <div class="thw-set-grid2">
            <label class="thw-field"><div class="thw-flabel">我的昵称</div><input type="text" class="thw-input thw-set-up-name" value="${escAttr(up.name)}" maxlength="24" placeholder="留空则跟随酒馆 {{user}}"></label>
            <label class="thw-field"><div class="thw-flabel">我的性别 <small>决定所有 NPC 对「我」的称呼</small></div><input type="text" class="thw-input thw-set-up-gender" value="${escAttr(up.gender)}" maxlength="12" placeholder="如：女 / 男"></label>
          </div>
          <label class="thw-field"><div class="thw-flabel">我的人设描述 <small>自动继承酒馆 Persona，可按需微调</small></div>
            <textarea class="thw-textarea thw-set-up-persona" rows="3" placeholder="身份、性格、外貌与背景…">${esc(up.persona)}</textarea></label>
          <div class="thw-set-foot" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">
            <button class="thw-btn-primary thw-btn-mini" data-set-up-save type="button">${iconHtml('fa-check')} 保存主角人设</button>
            <button class="thw-btn thw-btn-mini" data-set-up-sync type="button">${iconHtml('fa-rotate')} 从酒馆重新同步</button>
            ${up.source === 'override' ? `<button class="thw-btn thw-btn-mini" data-set-up-reset type="button">${iconHtml('fa-rotate-left')} 恢复跟随酒馆</button>` : ''}
          </div>
        </div>`;
      })()}

      ${isCijianV2ActiveCard() ? `<div class="thw-sec">
        <div class="thw-sec-title">${iconHtml('fa-book')} 此间天地V2 · 角色卡世界书与默认初始化</div>
        <div class="thw-set-hint">当前自动识别角色卡主绑定世界书：<b>${esc(getCurrentCardPrimaryWorldbook())}</b>。首次打开世界会自动按该世界书关联全部 App / 分类词条、导入 33 位仙主档案与微信 33 单聊 + 7 群聊（全体仙主大群 + 六大宫殿分群）、铺入日历节日/生日/课表与 8 处核心地点。各 App 设置内仍支持随时<b>手动绑定/删改</b>任意世界书条目，增量补齐绝不覆盖你的手动绑定。</div>
        <div class="thw-set-foot" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">
          <button class="thw-btn-primary thw-btn-mini" data-set-cijian-sync type="button">${iconHtml('fa-rotate')} 一键补齐默认绑定（保留手动条目）</button>
          <button class="thw-btn thw-btn-mini" data-set-cijian-resetwb type="button">${iconHtml('fa-rotate-left')} 重置世界书绑定为默认</button>
        </div>
      </div>` : ''}

      <div class="thw-sec">
        <div class="thw-sec-title">${iconHtml('fa-earth-asia')} 世界观配置包与题材换装（单一真源）</div>
        <div class="thw-set-hint">一键切换整套世界态 / 角色演化 / 社区的默认风味：支持《素晴》等异世界奇幻（默认）、现代都市或经典「霜月仙宫」，也可导入导出自定义世界观包。</div>
        <label class="thw-field"><div class="thw-flabel">当前生效配置包 <small>当前：${esc(getActiveWorldPack().worldLabel)} · ${esc(getActiveWorldPack().factionTitle)}</small></div>
          <select class="thw-select thw-set-wpack-sel">
            ${listWorldPacks().map(pk => `<option value="${escAttr(pk.id)}" ${pk.id === getActiveWorldPack().id ? 'selected' : ''}>${esc(pk.name)}</option>`).join('')}
          </select></label>
        <div class="thw-set-hint" style="margin-top:4px">${esc(getActiveWorldPack().desc)}</div>
        <label class="thw-field" style="margin-top:8px"><div class="thw-flabel">世界线题材换装（13 档）<small>统一作用于世界演化与后台叙事称谓</small></div>
          <select class="thw-select thw-set-wgenre-sel">
            ${WORLD_GENRES.map(gr => `<option value="${escAttr(gr.key)}" ${gr.key === getActiveGenreKey() ? 'selected' : ''}>${gr.emoji} ${esc(gr.name)}</option>`).join('')}
          </select></label>
        <div class="thw-set-hint" style="margin-top:4px">${esc(getWorldGenre(getActiveGenreKey()).blurb)}</div>
        <label class="thw-field" style="margin-top:6px;display:flex;align-items:center;gap:6px;font-size:12px;color:var(--tx2)">
          <input type="checkbox" class="thw-set-wpack-sync" checked>
          <span>切换配置包时同步推荐性别模式与默认题材（不勾则保留当前性别与题材）</span>
        </label>
        <div class="thw-set-foot" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">
          <button class="thw-btn-primary thw-btn-mini" data-wpack-apply type="button">${iconHtml('fa-check')} 应用配置包</button>
          <button class="thw-btn thw-btn-mini" data-wgenre-apply type="button">${iconHtml('fa-wand-magic-sparkles')} 仅保存题材换装</button>
          <button class="thw-btn thw-btn-mini" data-wpack-export type="button">${iconHtml('fa-download')} 导出 JSON</button>
          <button class="thw-btn thw-btn-mini" data-wpack-import type="button">${iconHtml('fa-upload')} 导入自定义包</button>
        </div>
      </div>

      <div class="thw-sec">
        <div class="thw-sec-title">${iconHtml('fa-clock')} 世界时钟校准</div>
        <div class="thw-set-hint">当前世界钟：<b>${esc(formatWorldClock())}</b>（统一驱动世界演化、世界态与日历时令）。</div>
        <div class="thw-set-grid2">
          <label class="thw-field"><div class="thw-flabel">纪元/历法前缀</div><input type="text" class="thw-input thw-set-clk-era" value="${escAttr(getWorldClock().era)}" placeholder="如：王国历 / 公元"></label>
          <label class="thw-field"><div class="thw-flabel">年 / 月 / 日 / 时</div>
            <div style="display:flex;gap:4px">
              <input type="number" class="thw-input thw-set-clk-y" value="${getWorldClock().year}" style="width:68px" title="年">
              <input type="number" min="1" max="12" class="thw-input thw-set-clk-m" value="${getWorldClock().month}" style="width:52px" title="月">
              <input type="number" min="1" max="31" class="thw-input thw-set-clk-d" value="${getWorldClock().day}" style="width:52px" title="日">
              <input type="number" min="0" max="23" class="thw-input thw-set-clk-h" value="${getWorldClock().hour}" style="width:52px" title="时">
            </div></label>
        </div>
        <div class="thw-set-foot"><button class="thw-btn-primary thw-btn-mini" data-set-clock-save type="button">${iconHtml('fa-check')} 保存时钟</button></div>
      </div>

      <div class="thw-sec">
        <div class="thw-sec-title">${iconHtml('fa-venus-mars')} 互动用户性别</div>
        <div class="thw-set-hint">控制全套件 NPC 与社区路人的性别构成：支持全女、全男、按比例混合或自定义生态。</div>
        <label class="thw-field"><div class="thw-flabel">性别模式 <small>选哪个模式，下方就只有该模式的设置生效</small></div>
          <select class="thw-select thw-set-gender-mode">
            ${modeOpt('allFemale', '全女性（默认）')}
            ${modeOpt('allMale', '全男性')}
            ${modeOpt('ratio', '男女按比例混合')}
            ${modeOpt('custom', '自定义性别生态')}
          </select></label>
        <div class="thw-field" data-set-gender-ratio ${g.mode === 'ratio' ? '' : 'hidden'}>
          <div class="thw-flabel">男女比例 <small>本模式下，全 app 的人物/路人就按这根滑条的比例生成</small></div>
          <div class="thw-set-gender-scale"><span class="thw-set-gender-scale-f">♀ 女 <b class="thw-set-gender-fempct-lbl">${100 - male}%</b></span><span class="thw-set-gender-scale-m"><b class="thw-set-gender-pct-lbl">${male}%</b> 男 ♂</span></div>
          <input type="range" min="0" max="100" step="5" class="thw-range thw-set-gender-pct" value="${male}">
          <div class="thw-set-hint thw-set-gender-preview">${iconHtml('fa-circle-info')} 0% = 等同全女性；100% = 全为男性；中间则按比例混合出场。</div>
        </div>
        <label class="thw-field" data-set-gender-custom ${g.mode === 'custom' ? '' : 'hidden'}>
          <div class="thw-flabel">自定义性别生态 <small>直接写进各 app 提示词，如「以女性为主，偶有少量男性配角」</small></div>
          <textarea class="thw-textarea thw-set-gender-custom-txt" rows="3" placeholder="描述你想要的性别构成…">${esc(g.customText)}</textarea>
        </label>
        <div class="thw-set-foot"><button class="thw-btn-primary" data-set-gender-save type="button">${iconHtml('fa-check')} 保存性别设置</button></div>
      </div>

      <div class="thw-sec">
        <div class="thw-sec-title">${iconHtml('fa-image')} 图片描述字数</div>
        <div class="thw-set-hint">各 app 的图片（糖心画面/封面、B站/小红书封面、淘宝/美团商品图等）在未接文生图时以<b>中文画面描述</b>呈现。在此自定义描述篇幅，全 app 统一生效。</div>
        <div class="thw-set-imgwords-row">
          <label class="thw-field"><div class="thw-flabel">最少字数</div><input type="number" min="1" max="400" class="thw-input thw-set-imgwords-min" value="${esc(String(d.minWords))}"></label>
          <label class="thw-field"><div class="thw-flabel">最多字数</div><input type="number" min="1" max="400" class="thw-input thw-set-imgwords-max" value="${esc(String(d.maxWords))}"></label>
        </div>
        <div class="thw-set-foot"><button class="thw-btn-primary" data-set-imgwords-save type="button">${iconHtml('fa-check')} 保存图片字数</button></div>
      </div>

      <div class="thw-sec">
        <div class="thw-sec-title">${iconHtml('fa-layer-group')} 全套件生态覆盖范围</div>
        <div class="thw-set-hint"><b>全部 15 个应用</b>均自动遵循本页的「性别生态」与「图片描述字数」策略：</div>
        <div class="thw-set-kv"><span>社区/内容浓度滑条（独立 0–100 滑杆）</span><b>世界论坛 · 小红书 · B站 · 糖心/听书 · 美团/探店 · 淘宝 · 浏览器 · 日历 · 日记</b></div>
        <div class="thw-set-kv"><span>专注叙事/表单（沿用全局性别/字数，不设社区八卦/网暴滑条）</span><b>微信 · 通话 · 小剧场 · 世界演化 · 工作台</b></div>
      </div>
    </div>
  </div>`;
}
// 身份共享段与世界创作段分开编辑，实际发送统一由编译器完成。
function writerPersonaSecHtml(): string {
  const sharedSegments = readPromptGroup('shared').segments;
  const worldSegments = readPromptGroup('world').segments.filter(s => s.scope === 'world');
  const line = (s: typeof worldSegments[number]) => `<div style="display:flex;flex-wrap:wrap;gap:6px;padding:4px 0;font-size:11px;color:var(--tx3)"><span style="color:var(--tx2)">${esc(s.label)}</span><span>${s.enabled ? '已开启' : '已关闭'}</span><span>· ${esc(s.source || '用户自定义')}</span><span>· ${s.scope === 'shared' ? '共享' : '世界本地'}</span></div>`;
  return `<div class="thw-sec">
    <div class="thw-sec-title">${iconHtml('fa-feather-pointed')} 公共身份与世界创作段</div>
    <div class="thw-set-hint">静态规则段置顶利于缓存复用；后台推演、摘要与压缩类任务默认不注入叙事人格，创作类应用可在此按需开关共享段或世界本地约束段。</div>
    <details style="margin-top:8px"><summary style="font-size:12px">段落来源与状态</summary>${sharedSegments.map(line).join('')}${worldSegments.map(line).join('')}</details>
    <div class="thw-set-foot" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">
      <button class="thw-btn thw-btn-mini thw-btn-primary" data-set-prompt-shared type="button">${iconHtml('fa-user')} 编辑公共身份</button>
      <button class="thw-btn thw-btn-mini" data-set-prompt-world type="button">${iconHtml('fa-feather')} 编辑世界创作段</button>
    </div>
  </div>`;
}

// ==================== 写作质感块分区（全局共享块）====================
function qualityPanel(): string {
  if (_qualityCustomEdit) {
    const c = getCustomQualityBlocks().find(x => x.id === _qualityCustomEdit!.id);
    const name = c?.name || '';
    const text = c?.text || '';
    return `<div class="thw-content thw-set-content">
      <div class="thw-topbar"><button class="thw-iconbtn" data-quality-cback type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">${iconHtml('fa-feather')} 自定义质感块 · 编辑</span></div>
      <div class="thw-content-pad thw-view-in" data-quality-cedit>
        <div class="thw-field"><label class="thw-flabel">块名称</label>
          <input class="thw-input" data-qc-name value="${escAttr(name)}" placeholder="给这条约束起个名，如「多用短句」"></div>
        <div class="thw-field"><label class="thw-flabel">约束内容（发给 AI 的正文）</label>
          <textarea class="thw-input thw-textarea" data-qc-text rows="10" placeholder="用正向指引写清你要 AI 怎么写，可仿照已有块：【标题】原则… ❌反例 ✅正例 自检：…">${esc(text)}</textarea></div>
        <div class="thw-set-hint">开启后，这段会附加到所有剧情类 app（对话/散文/演化）的生成里。不含 {{占位符}}。</div>
        <div class="thw-btn-row"><button class="thw-btn-primary" data-qc-save type="button">${iconHtml('fa-check')} 保存</button></div>
      </div>
    </div>`;
  }
  if (_qualityEdit) {
    return `<div class="thw-content thw-set-content">
      <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-feather')} 写作质感 · 编辑</span></div>
      <div class="thw-content-pad thw-view-in" data-quality-edit>${promptEditPanelHtml(QUALITY_APP_ID, _qualityEdit.id)}</div>
    </div>`;
  }
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-feather')} 写作质感</span>
      <span class="thw-set-statuschip">全局共享</span></div>
    <div class="thw-content-pad thw-view-in">
      ${writerPersonaSecHtml()}
      <div data-quality-host>${qualityHubListHtml()}</div>
    </div>
  </div>`;
}

// ==================== 文生图分区 ====================
function imagePanel(): string {
  const cfg = getWorldConfig().comfyui;
  const imageAudit = auditStoredImages(collectWorldKeys());
  const auditWarnings = imageAudit.totalBytes > IMAGE_TOTAL_WARN_BYTES || imageAudit.count > IMAGE_LIBRARY_WARN_COUNT;
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-image')} 文生图后端</span>
      <span class="thw-set-statuschip ${cfg.enabled && cfg.url && cfg.workflowJson.trim() ? 'ok' : 'bad'}">${cfg.enabled ? '已启用' : '未启用'}</span></div>
    <div class="thw-content-pad thw-view-in">
      <div class="thw-set-hint">${iconHtml('fa-circle-info')} 未启用 / 未配置 / 连不上时，各 app 的图片会以<b>中文画面描述卡</b>呈现，不阻塞主流程。</div>
      <div class="thw-sec">
        <div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-shield-halved')} 图片资源体检</span>
          <span class="thw-set-statuschip ${auditWarnings ? 'bad' : 'ok'}">${auditWarnings ? '建议整理' : '正常'}</span></div>
        <div class="thw-set-kv"><span>已记录图片</span><b>${imageAudit.count} 项（本地 ${imageAudit.dataUrlCount}，远程 ${imageAudit.remoteCount}）</b></div>
        <div class="thw-set-kv"><span>本地图片体积</span><b>${(imageAudit.totalBytes / 1048576).toFixed(1)} MB / 建议 ${(IMAGE_TOTAL_WARN_BYTES / 1048576).toFixed(0)} MB</b></div>
        <div class="thw-set-kv"><span>大图提示</span><b>${imageAudit.oversizeCount ? `${imageAudit.oversizeCount} 项超过单图建议` : '无'}</b></div>
        ${auditWarnings ? `<div class="thw-set-hint">${iconHtml('fa-triangle-exclamation')} 超过建议数量或体积只会提示，不会删除或阻止保存。</div>` : ''}
        ${getDataSafetyDiagnostics().filter(d => d.kind === 'image').slice(-3).map(d => `<div class="thw-set-hint">${iconHtml('fa-circle-info')} ${esc(d.code)}${d.detail ? ` · ${esc(d.detail)}` : ''}</div>`).join('')}
      </div>
      <div class="thw-sec">
        ${switchRow('启用文生图', '接入本地 comfyui 出图', 'thw-set-img-enabled', cfg.enabled)}
        <label class="thw-field"><div class="thw-flabel">comfyui 地址</div><input type="text" class="thw-input thw-set-img-url" value="${escAttr(cfg.url)}" placeholder="http://127.0.0.1:8188"></label>
        <label class="thw-field"><div class="thw-flabel">工作流模板 JSON <small>含占位符 {{prompt}}；留空则不出图</small></div>
          <textarea class="thw-textarea thw-set-img-wf" rows="6" placeholder='粘贴 comfyui 工作流 JSON…'>${esc(cfg.workflowJson)}</textarea></label>
        <div class="thw-set-foot"><button class="thw-btn-primary" data-set-img-save type="button">${iconHtml('fa-check')} 保存</button></div>
      </div>
    </div>
  </div>`;
}

// themePanel / applyAppearanceLive 已拆至 ./settings-panels-ui.ts

// __SETTINGS_PANELS_3__

// ==================== 自动触发总览（真后台 vs 打开时惰性刷新 明确分栏）====================
const REAL_BG_AGENT_IDS = new Set(['evolution', 'wstate', 'world-state']);
function autoPanel(): string {
  const stopped = isAutoStopped();
  const RETIRED_AUTO_APPS = new Set(['fanfan', 'weibo', 'zui', 'xmly']);
  const agents = getAutoAgents().filter(a => !RETIRED_AUTO_APPS.has(a.id)).slice().sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  const renderRow = (a: ReturnType<typeof getAutoAgents>[number]) => {
    const iv = (() => { try { return a.getInterval(); } catch (e) { void e; return 0; } })();
    const on = iv > 0;
    const last = a.getLastFloor ? (() => { try { return a.getLastFloor!(); } catch (e) { void e; return 0; } })() : null;
    return `<div class="thw-auto-row${on ? ' on' : ''}" data-auto-id="${escAttr(a.id)}">
      <span class="thw-auto-ico">${iconHtml(a.icon || 'fa-cube')}</span>
      <span class="thw-auto-meta">
        <b>${esc(a.id === 'fanfan' ? '探店点评（已合入美团）' : a.name)}</b>
        <small>${esc(a.desc || '')}${last != null && on ? ` · 上次楼层 ${last}` : ''}</small>
      </span>
      <label class="thw-auto-ivwrap"><span>每</span>
        <input type="number" min="0" max="200" class="thw-edit-input thw-auto-iv" data-auto-iv="${escAttr(a.id)}" value="${esc(String(iv))}" style="width:64px">
        <span>楼</span></label>
      ${a.fireNow ? `<button class="thw-btn thw-btn-mini" data-auto-fire="${escAttr(a.id)}" type="button" title="不等楼数，立刻自动跑一次">${iconHtml('fa-bolt')} 立即</button>` : ''}
    </div>`;
  };
  const bgAgents = agents.filter(a => REAL_BG_AGENT_IDS.has(a.id));
  const lazyAgents = agents.filter(a => !REAL_BG_AGENT_IDS.has(a.id));
  const bgRows = bgAgents.length ? bgAgents.map(renderRow).join('') : `<div class="thw-set-hint">暂无后台推演引擎。</div>`;
  const lazyRows = lazyAgents.length ? lazyAgents.map(renderRow).join('') : `<div class="thw-set-hint">暂无已注册应用触发项。</div>`;
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-bolt')} 自动触发总览</span></div>
    <div class="thw-content-pad thw-view-in">
      ${(() => {
        const pc = getPulseConfig();
        const isPulseMode = (pc.bgAutoMode || 'pulse') === 'pulse';
        const apps: [PulseExtendedSocialAppId, string][] = [['forum', '世界论坛'], ['wechat', '微信'], ['red', '小红书'], ['bili', 'B站'], ['diary', '日记'], ['cal', '日历']];
        return `<div class="thw-sec" style="margin-bottom:12px">
          <div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-shield-halved')} 后台自动推进总闸（互斥二选一 · 防重复烧额度）</span></div>
          <div class="thw-set-hint">回合结束后只跑你选中的这一套后台引擎，彻底杜绝「统一脉搏」与「订阅组/世界态独立间隔」同时叠加触发。</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
            <button class="thw-btn ${isPulseMode ? 'thw-btn-primary' : ''}" data-bg-automode="pulse" type="button" style="text-align:left;padding:10px 12px;height:auto;display:grid;gap:2px">
              <b>${iconHtml('fa-wand-magic-sparkles')} 省额度聚合模式（推荐）</b>
              <small style="opacity:.85;font-weight:400">仅走下方「世界脉搏 / 全网联动」，1 次调用同步推进多维后台</small>
            </button>
            <button class="thw-btn ${!isPulseMode ? 'thw-btn-primary' : ''}" data-bg-automode="granular" type="button" style="text-align:left;padding:10px 12px;height:auto;display:grid;gap:2px">
              <b>${iconHtml('fa-sliders')} 精细分模块模式</b>
              <small style="opacity:.85;font-weight:400">仅走下方「世界演化订阅组 + 世界态」各自独立间隔</small>
            </button>
          </div>
        </div>
        <div class="thw-sec${!isPulseMode ? ' dimmed' : ''}" style="margin-bottom:12px${!isPulseMode ? ';opacity:.6' : ''}">
          <div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-wand-magic-sparkles')} 跨应用统一脉搏（高利用率聚合）</span>
            <span class="thw-set-statuschip ${isPulseMode && pc.triggerMode === 'auto_floor' ? 'ok' : ''}">${!isPulseMode ? '当前被精细模式接管' : pc.triggerMode === 'auto_floor' ? `每 ${pc.intervalFloors} 楼自动` : '仅手动触发（默认）'}</span></div>
          <div class="thw-set-hint">1 次调用同步推进「世界态+角色线+地点+涟漪」（世界脉搏）或同步刷新多个社区应用（全网联动）。默认为手动触发，按需切为跟随主剧情每 N 楼后台跑 1 次。</div>
          <div class="thw-set-grid2">
            <label class="thw-field"><div class="thw-flabel">触发模式</div>
              <select class="thw-select thw-set-pulse-mode">
                <option value="manual" ${pc.triggerMode === 'manual' ? 'selected' : ''}>手动一键触发（默认，省额度）</option>
                <option value="auto_floor" ${pc.triggerMode === 'auto_floor' ? 'selected' : ''}>跟随主剧情每 N 楼自动后台跑 1 次</option>
              </select></label>
            <label class="thw-field"><div class="thw-flabel">自动间隔楼层 N <small>仅自动模式生效</small></div>
              <input type="number" min="1" max="100" class="thw-input thw-set-pulse-iv" value="${pc.intervalFloors}"></label>
          </div>
          <label class="thw-field"><div class="thw-flabel">自动模式执行目标</div>
            <select class="thw-select thw-set-pulse-target">
              <option value="world" ${pc.autoTarget === 'world' ? 'selected' : ''}>仅运行「世界脉搏」（世界态+角色线+地点）</option>
              <option value="social" ${pc.autoTarget === 'social' ? 'selected' : ''}>仅运行「全网联动」（下方勾选的社区）</option>
              <option value="both" ${pc.autoTarget === 'both' ? 'selected' : ''}>两者轮流各跑 1 次</option>
            </select></label>
          <div class="thw-field"><div class="thw-flabel">全网联动勾选应用</div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;padding:4px 0">${apps.map(([id, lbl]) => `<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;padding:4px 10px;border-radius:999px;border:1px solid var(--bd);background:rgba(255,255,255,.85)"><input type="checkbox" class="thw-set-pulse-app" value="${id}" style="width:14px;height:14px;margin:0;accent-color:#ef6a80;flex:0 0 auto;appearance:auto;cursor:pointer" ${pc.enabledSocialApps.includes(id) ? 'checked' : ''}> ${lbl}</label>`).join('')}</div>
          </div>
          <div class="thw-set-foot" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">
            <button class="thw-btn-primary thw-btn-mini" data-pulse-save type="button">${iconHtml('fa-check')} 保存脉搏设置</button>
            <button class="thw-btn thw-btn-mini" data-pulse-run="world" type="button">${iconHtml('fa-bolt')} 立即世界脉搏</button>
            <button class="thw-btn thw-btn-mini" data-pulse-run="social" type="button">${iconHtml('fa-wand-magic-sparkles')} 立即全网联动</button>
          </div>
        </div>`;
      })()}
      <div class="thw-auto-stopbar${stopped ? ' on' : ''}">
        <label class="thw-set-switch">
          <input type="checkbox" class="thw-auto-stopcb" data-auto-stop ${stopped ? 'checked' : ''}>
          <span><b>${iconHtml('fa-hand')} 全局急停</b><small>打开后，所有 app 的「每 N 楼自动…」一律不触发（各自间隔设置保留）。</small></span>
        </label>
      </div>
      <div class="thw-auto-sec-head"><span>${iconHtml('fa-satellite-dish')} 回合后真正后台执行</span><small>每次主聊回复结束（GENERATION_ENDED）检查并自动推进</small></div>
      <div class="thw-auto-list${stopped ? ' dimmed' : ''}">${bgRows}</div>
      <div class="thw-auto-sec-head"><span>${iconHtml('fa-clock')} 打开应用时惰性刷新</span><small>不在后台偷跑；仅点开对应应用且距上次满 N 楼时自动刷新（0 = 关）</small></div>
      <div class="thw-auto-list${stopped ? ' dimmed' : ''}">${lazyRows}</div>
    </div>
  </div>`;
}

// ==================== 一键体检 ====================
function healthPanel(): string {
  const okIco = iconHtml('fa-circle-check'); const badIco = iconHtml('fa-circle-xmark'); const infoIco = iconHtml('fa-circle-info'); const warnIco = iconHtml('fa-triangle-exclamation');
  const apiOk = (() => { try { return isWorldApiConfigured(); } catch (e) { void e; return false; } })();
  const apiName = (() => { try { return getActiveWorldApiName() || '（未选）'; } catch (e) { void e; return '（未知）'; } })();
  const wbOk = (() => { try { return isWorldbookAvailable(); } catch (e) { void e; return false; } })();
  const floor = (() => { try { return getTavernFloorCount(); } catch (e) { void e; return 0; } })();
  const RETIRED_AUTO_APPS = new Set(['fanfan', 'weibo', 'zui', 'xmly']);
  const autoCount = (() => { try { return getAutoAgents().filter(a => !RETIRED_AUTO_APPS.has(a.id)).filter(a => { try { return a.getInterval() > 0; } catch (e) { void e; return false; } }).length; } catch (e) { void e; return 0; } })();
  const stopped = isAutoStopped();
  // 每项一张卡：左侧彩色徽章图标 + 名称 + 状态值；卡片左边缘按状态染色（绿/黄/红）。
  const card = (cls: 'ok' | 'bad' | 'warn', ico: string, label: string, val: string) =>
    `<div class="thw-health-card ${cls}"><span class="thw-health-badge">${ico}</span>` +
    `<div class="thw-health-body"><div class="thw-health-lab">${esc(label)}</div><div class="thw-health-val">${val}</div></div></div>`;
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-stethoscope')} 一键体检</span>
      <span class="thw-set-statuschip ${apiOk ? 'ok' : 'bad'}">${apiOk ? '核心就绪' : '待配置'}</span></div>
    <div class="thw-set-hint">${infoIco} 快速查看套件当前是否就绪、能读到什么。</div>
    <div class="thw-health-grid">
      ${card(apiOk ? 'ok' : 'bad', apiOk ? okIco : badIco, '套件 API 接口', apiOk ? `已配置 · ${esc(apiName)}` : '未配置（去「API 接口」填 URL/Key）')}
      ${card(wbOk ? 'ok' : 'warn', wbOk ? okIco : infoIco, '世界书接口', wbOk ? '可用' : '当前环境不可用（绑书类功能降级）')}
      ${card(floor > 0 ? 'ok' : 'warn', floor > 0 ? okIco : infoIco, '当前正文楼层', floor > 0 ? `${floor} 楼` : '读不到（未在酒馆内 / 尚无对话）')}
      ${card(stopped ? 'warn' : 'ok', stopped ? warnIco : okIco, '自动触发', stopped ? '已全局急停' : `${autoCount} 个 app 开启楼层自动`)}
    </div>
    <div class="thw-set-foot" style="justify-content:flex-start;margin-top:12px">
      <button class="thw-btn thw-btn-mini" data-health-refresh type="button">${iconHtml('fa-rotate')} 重新体检</button>
    </div>
  </div>`;
}

// ==================== 数据管理分区 ====================
function requestDiagnosticsHtml(): string {
  const receipts = getWorldRequestReceipts();
  const selected = _requestReceiptId ? getWorldRequestReceipt(_requestReceiptId) : null;
  const labels: Record<string, string> = { pending: '生成中', success: '已生成', 'provider-failure': '结果无效', 'transport-failure': '连接失败', cancelled: '已取消', stale: '已过期' };
  return `<details class="thw-sec" data-request-diagnostics ${selected ? 'open' : ''}>
    <summary>生成记录（高级）</summary>
    <div class="thw-set-foot" style="justify-content:flex-start">
      <button class="thw-btn thw-btn-mini" data-request-refresh type="button">${iconHtml('fa-rotate')} 刷新记录</button>
      <button class="thw-btn thw-btn-mini" data-request-export type="button" ${receipts.length ? '' : 'disabled'}>${iconHtml('fa-download')} 导出记录</button>
    </div>
    ${receipts.length ? receipts.map(receipt => `<button class="thw-btn thw-btn-mini" data-request-open="${escAttr(receipt.requestId)}" type="button">${esc(receipt.actionId || receipt.appId)} · ${esc(labels[receipt.status] || receipt.status)} · ${esc(receipt.createdAt.slice(11, 19))}</button>`).join(' ') : '<p>本次会话暂无生成记录。</p>'}
    ${selected ? `<pre data-request-receipt style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto">${esc(JSON.stringify(selected, null, 2))}</pre>` : ''}
  </details>`;
}

function dataPanel(): string {  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-database')} 数据管理</span></div>
    <div class="thw-content-pad thw-view-in">
      <div class="thw-set-hint">${iconHtml('fa-circle-info')} 世界套件的全部数据存于本地（_th_world_*）。建议定期导出备份，或启用下方酒馆聊天存档实现跨设备同步。</div>
      ${cloudSyncCardHtml()}
      ${requestDiagnosticsHtml()}
      <details class="thw-sec"><summary>存储范围与未保存修改</summary>
        <p>浏览器本地数据按当前站点共享。保存前重读并校验版本；浏览器存储不支持原子比较交换。</p>
        ${getWorldStorageLedger().map(row => `<div class="thw-set-hint"><b>${esc(row.key)}</b><br>${esc(row.scope)} · ${!row.readable ? '读取失败' : row.conflict ? '版本冲突' : row.pending ? '未保存' : '已同步'}
          ${row.pending ? `<button class="thw-btn thw-btn-mini" data-store-retry="${escAttr(row.key)}" type="button">重试</button><button class="thw-btn thw-btn-mini" data-store-reload="${escAttr(row.key)}" type="button">重读存储版本</button><button class="thw-btn thw-btn-mini" data-store-overwrite="${escAttr(row.key)}" type="button">以当前草稿覆盖</button>` : ''}</div>`).join('')}
      </details>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-file-export')} 备份与恢复</span></div>
        <div class="thw-set-foot" style="justify-content:flex-start">
          <button class="thw-btn" data-set-export type="button">${iconHtml('fa-download')} 导出套件数据</button>
          <button class="thw-btn" data-set-import type="button">${iconHtml('fa-upload')} 导入套件数据</button>
        </div>
      </div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-broom')} 清理</span></div>
        <div class="thw-set-hint">勾选要清空的 app，只删这些 app 的内容数据，不影响接口/读取等设置偏好。不可恢复。</div>
        <div class="thw-set-wipe-acts">
          <button class="thw-btn thw-btn-mini" data-set-wipe-all type="button">${iconHtml('fa-check-double')} 全选</button>
          <button class="thw-btn thw-btn-mini" data-set-wipe-none type="button">${iconHtml('fa-xmark')} 反选/清空</button>
        </div>
        <div class="thw-set-wipe-grid">${APP_DATA_KEYS.map(a => `
          <label class="thw-set-wipe-item${_wipeSel.has(a.id) ? ' on' : ''}">
            <input type="checkbox" class="thw-set-wipe-cb" data-set-wipe-app="${escAttr(a.id)}" ${_wipeSel.has(a.id) ? 'checked' : ''}>
            <span class="thw-set-wipe-ico">${iconHtml(wipeAppIcon(a.id))}</span>
            <span class="thw-set-wipe-name">${esc(a.name)}</span>
          </label>`).join('')}</div>
        <button class="thw-btn thw-btn-danger" data-set-wipe type="button" style="margin-top:12px">${iconHtml('fa-trash')} 清空选中的 app 数据（${_wipeSel.size}）</button>
      </div>
    </div>
  </div>`;
}

// ==================== 关于分区 ====================
function aboutPanel(): string {
  const n = getContacts().length;
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-circle-info')} 关于</span></div>
    <div class="thw-content-pad thw-view-in">
      <div class="thw-set-about">
        <div class="thw-set-about-logo">${iconHtml('fa-mobile-screen-button')}</div>
        <div class="thw-set-about-title">世界套件</div>
        <div class="thw-set-about-sub">沉浸式世界模拟 · 独立于角色卡的配件系统</div>
      </div>
      <div class="thw-sec">
        <div class="thw-set-kv"><span>API 状态</span><b>${isWorldApiConfigured() ? '已配置' : '未配置'}</b></div>
        <div class="thw-set-kv"><span>通讯录人数</span><b>${n}</b></div>
        <div class="thw-set-kv"><span>数据位置</span><b>本地 localStorage（_th_world_*）</b></div>
      </div>
      ${healthPanel()}
      <div class="thw-set-hint">${iconHtml('fa-triangle-exclamation')} 本套件内容均为虚构创作，仅用于角色扮演演绎。</div>
    </div>
  </div>`;
}

// ==================== 通讯录分区 ====================
function avatarChip(c: WorldContact, big = false): string {
  const cls = big ? 'thw-set-ct-av thw-set-ct-av-lg' : 'thw-set-ct-av';
  const avUrl = safeCssUrl(c.avatar);
  if (avUrl) return `<span class="${cls}" style="background-image:url('${avUrl}')"></span>`;
  const ch = (c.name || '?').slice(0, 1);
  return `<span class="${cls} thw-set-ct-av-ph">${esc(ch)}</span>`;
}
function contactsPanel(): string {
  if (_contactEdit) return contactEditPanel();
  const all = getContacts();
  const user = getUserContact();
  const others = all.filter(c => !c.isUser);
  const srcLabel = (s: string) => ({ persona: '人格', charcard: '角色卡', worldbook: '世界书', custom: '自建' } as any)[s] || s;
  const row = (c: WorldContact) => `<button class="thw-set-ct-row" data-ct-edit="${escAttr(c.id)}" type="button">
    ${avatarChip(c)}
    <span class="thw-set-ct-mid"><span class="thw-set-ct-name">${esc(c.name)}${c.archived ? ' <span class="thw-tag">归档</span>' : ''}</span>
      <span class="thw-set-ct-meta">${esc(srcLabel(c.source))}${c.relationship ? ' · ' + esc(c.relationship) : ''}${c.gender ? ' · ' + esc(c.gender) : ''}</span></span>
    <span class="thw-set-ct-arrow">${iconHtml('fa-chevron-right')}</span>
  </button>`;
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-address-book')} 通讯录</span>
      <button class="thw-btn thw-btn-mini thw-btn-primary" data-ct-new type="button">${iconHtml('fa-user-plus')} 新建人物</button></div>
    <div class="thw-content-pad thw-view-in">
      <div class="thw-set-hint">${iconHtml('fa-circle-info')} 全套件共享的人物档案。各 app 选人都从这里读；app 内新建的成员会自动回流到此。</div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-user')} 我（{{user}}）</span></div>
        ${user ? row(user) : `<button class="thw-set-ct-row thw-set-ct-adduser" data-ct-newuser type="button">${iconHtml('fa-user-plus')} 设置「我」的档案<small>各 app 中「我」的昵称/头像/形象统一取这里</small></button>`}
      </div>
      <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-users')} 全部联系人 <span class="thw-set-cnt">${others.length}</span></span></div>
        ${others.length ? others.map(row).join('') : `<div class="thw-empty">${iconHtml('fa-user-slash')} 还没有联系人，点右上角新建，或在各 app 里添加。</div>`}
      </div>
    </div>
  </div>`;
}
function contactEditPanel(): string {
  const id = _contactEdit?.id || null;
  const c = id ? getContact(id) : null;
  const isUser = c?.isUser || (_contactEdit as any)?.asUser || false;
  const v = (x?: string) => escAttr(x || '');
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar"><button class="thw-iconbtn" data-ct-back type="button">${iconHtml('fa-arrow-left')}</button>
      <span class="thw-eyebrow">${c ? '编辑' : '新建'}${isUser ? '「我」的档案' : '人物'}</span>
      ${c && !c.isUser ? `<button class="thw-iconbtn thw-set-ct-del" data-ct-del="${escAttr(c.id)}" type="button" title="删除">${iconHtml('fa-trash')}</button>` : ''}</div>
    <div class="thw-content-pad thw-view-in thw-set-ct-form" data-ct-form data-ct-id="${escAttr(id || '')}" data-ct-isuser="${isUser ? '1' : '0'}">
      <div class="thw-set-ct-avrow">${avatarChip(c || ({ name: '新' } as any), true)}
        <div class="thw-set-ct-avfields"><label class="thw-field"><div class="thw-flabel">头像（URL 或上传，留空用首字）</div>
          <div class="thw-set-ct-uprow"><input type="text" class="thw-input thw-set-ct-avatar" value="${v(c?.avatar)}" placeholder="https://… 或 data:image…"><button class="thw-btn thw-btn-mini" data-ct-upload="thw-set-ct-avatar" type="button">${iconHtml('fa-image')} 上传</button></div></label>
          ${isUser ? `<button class="thw-btn thw-btn-mini" data-ct-readtavern type="button" title="读取酒馆当前玩家角色(persona)的昵称与描述">${iconHtml('fa-download')} 读取酒馆角色</button>` : ''}
        </div>
      </div>
      <div class="thw-set-grid2">
        <label class="thw-field"><div class="thw-flabel">昵称</div><input type="text" class="thw-input thw-set-ct-name" value="${v(c?.name)}" maxlength="24" placeholder="${isUser ? '我的昵称' : '人物名'}"></label>
        <label class="thw-field"><div class="thw-flabel">性别</div><input type="text" class="thw-input thw-set-ct-gender" value="${v(c?.gender)}" placeholder="如：女 / 男 / 未知"></label>
      </div>
      ${isUser ? '' : `<div class="thw-set-grid2">
        <label class="thw-field"><div class="thw-flabel">与「我」的关系</div><input type="text" class="thw-input thw-set-ct-rel" value="${v(c?.relationship)}" placeholder="如：恋人/挚友/师尊"></label>
        <label class="thw-field"><div class="thw-flabel">生日（可空，联动日历）</div><input type="text" class="thw-input thw-set-ct-bday" value="${v(c?.birthday)}" placeholder="如：03-15 或 孟春初七"></label>
      </div>`}
      <label class="thw-field"><div class="thw-flabel">外观 / 形象描述</div><textarea class="thw-textarea thw-set-ct-appear" rows="3" placeholder="身材、长相、气质、惯常穿着…">${esc(c?.appearance || (c ? '' : DEFAULT_APPEARANCE))}</textarea></label>
      <label class="thw-field"><div class="thw-flabel">${isUser ? '我的人设（可空）' : '角色设定 / 人设'}</div><textarea class="thw-textarea thw-set-ct-persona" rows="4" placeholder="性格、说话方式、背景故事、与「我」的过往…">${esc(c?.persona || '')}</textarea></label>
      <label class="thw-field"><div class="thw-flabel">固定形象 Tag（出图保持一致，可空）</div><input type="text" class="thw-input thw-set-ct-imgtag" value="${v(c?.imageTag)}" placeholder="1girl, silver hair, …"></label>
      ${isUser ? '' : `<label class="thw-field"><div class="thw-flabel">标签（空格分隔）</div><input type="text" class="thw-input thw-set-ct-tags" value="${v((c?.tags || []).join(' '))}" placeholder="仙宫 同门 暧昧"></label>
      ${switchRow('归档', '归档后不在各 app 选人列表默认出现', 'thw-set-ct-archived', !!c?.archived)}`}
      <label class="thw-field"><div class="thw-flabel">备注（可空）</div><textarea class="thw-textarea thw-set-ct-note" rows="2">${esc(c?.note || '')}</textarea></label>
      ${isWorldbookAvailable() ? `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-link')} 绑定世界书条目 <small>作为这个人物的额外设定，各 app 用到 TA 时一并参考</small></span></div>
        <div class="thw-set-ct-wbpick" data-ct-wbpick-host>${wbPickerHtml(c?.wbKeys || [])}</div></div>` : ''}
      <div class="thw-set-foot"><button class="thw-btn-primary" data-ct-save type="button">${iconHtml('fa-check')} 保存</button></div>
    </div>
  </div>`;
}

// __SETTINGS_PANELS_END__

// ==================== 左导航 + 外壳 ====================
function sidebarHtml(): string {
  const configured = isWorldApiConfigured();
  const nav = (c: { id: Cat; icon: string; label: string; sub: string }) =>
    `<button class="thw-nav${_cat === c.id ? ' thw-nav-on' : ''}" data-set-cat="${c.id}" type="button">
      <span class="thw-nav-ico">${iconHtml(c.icon)}</span>
      <span class="thw-nav-lbl">${esc(c.label)}</span>
      ${c.id === 'api' && !configured ? `<span class="thw-nav-badge thw-set-warn">!</span>` : ''}
    </button>`;
  return `<div class="thw-sidebar thw-set-side">
    <div class="thw-sidebar-brand">${iconHtml('fa-gear')} 统一配置</div>
    <nav class="thw-nav-list">
      ${CATS.map(nav).join('')}
      <div class="thw-set-bridge-group">
        <div class="thw-set-bridge-title">主面板协同</div>
        <button class="thw-nav" data-set-main-jump="appearance" type="button"><span class="thw-nav-ico">${iconHtml('fa-palette')}</span><span class="thw-nav-lbl">外观与字体</span></button>
        <button class="thw-nav" data-set-main-jump="prompt" type="button"><span class="thw-nav-ico">${iconHtml('fa-pen-to-square')}</span><span class="thw-nav-lbl">提示词编排</span></button>
        <button class="thw-nav" data-set-main-jump="worldbook" type="button"><span class="thw-nav-ico">${iconHtml('fa-book-open')}</span><span class="thw-nav-lbl">世界书识别</span></button>
        <button class="thw-nav" data-set-main-jump="monitor" type="button"><span class="thw-nav-ico">${iconHtml('fa-satellite-dish')}</span><span class="thw-nav-lbl">激活监控</span></button>
        <button class="thw-nav" data-set-main-jump="tap-console" type="button"><span class="thw-nav-ico">${iconHtml('fa-layer-group')}</span><span class="thw-nav-lbl">PC 注入台</span></button>
      </div>
    </nav>
  </div>`;
}

const ECO_SLIDER_APP_IDS = new Set(['forum', 'red', 'bili', 'tangxin', 'meituan', 'taobao', 'browser', 'cal', 'diary']);
function appsPanel(): string {
  const groups: { title: string; ids: string[] }[] = [
    { title: '仿真中枢', ids: ['evolution', 'memory'] },
    { title: '私密通讯', ids: ['wechat', 'call'] },
    { title: '公共舆论与内容', ids: ['forum', 'red', 'bili'] },
    { title: '影音直播与听书', ids: ['tangxin'] },
    { title: '生活与创作', ids: ['meituan', 'taobao', 'browser', 'theater', 'cal', 'diary', 'wkb'] },
  ];
  const cards = groups.map(g => {
    const rows = g.ids.map(id => {
      const app = getWorldApp(id);
      if (!app) return '';
      const ecoTag = ECO_SLIDER_APP_IDS.has(id) ? '独立社区浓度滑杆 + 全局生态' : '沿用全局性别/字数生态';
      return `<div class="thw-card thw-card-pad" style="display:flex;align-items:center;gap:10px;justify-content:space-between">
        <div style="min-width:0">
          <div style="font-weight:700;font-size:13px">${iconHtml(app.icon)} ${esc(app.name)}</div>
          <div style="font-size:11px;color:var(--tx3);margin-top:2px">${ecoTag}</div>
        </div>
        <button class="thw-btn thw-btn-mini" data-set-open-app="${escAttr(app.id)}" type="button">${iconHtml('fa-arrow-up-right-from-square')} 进入应用</button>
      </div>`;
    }).filter(Boolean).join('');
    return `<div class="thw-sec"><div class="thw-sec-title">${esc(g.title)}</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px">${rows}</div></div>`;
  }).join('');
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-table-cells-large')} 15 应用分设总览（三层设置合流）</span></div>
    <div class="thw-content-pad">
      <div class="thw-set-hint">主面板设置中心、世界统一配置与 15 个应用内置设置已双向连通：在任意应用设置顶栏可一键跳回此处，也可直接切换至主面板统一外观 / API 池 / 提示词编排。</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
        <button class="thw-btn thw-btn-mini" data-set-main-jump="appearance" type="button">${iconHtml('fa-palette')} 主面板外观</button>
        <button class="thw-btn thw-btn-mini" data-set-main-jump="api" type="button">${iconHtml('fa-key')} 统一 API 池</button>
        <button class="thw-btn thw-btn-mini" data-set-main-jump="prompt" type="button">${iconHtml('fa-pen-to-square')} 提示词编排中心</button>
        <button class="thw-btn thw-btn-mini" data-set-main-jump="tap-console" type="button">${iconHtml('fa-layer-group')} PC 注入台</button>
      </div>
      ${cards}
    </div>
  </div>`;
}

// __SETTINGS_RENDER__

function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('settings', { category: _cat, contact: _contactEdit, prompt: _qualityEdit || _qualityCustomEdit });
  let content: string;
  if (_cat === 'api') content = apiPanel();
  else if (_cat === 'read') content = readPanel();
  else if (_cat === 'contacts') content = contactsPanel();
  else if (_cat === 'world') content = worldPanel();
  else if (_cat === 'auto') content = autoPanel();
  else if (_cat === 'apps') content = appsPanel();
  else if (_cat === 'quality') content = qualityPanel();
  else if (_cat === 'image') content = imagePanel();
  else if (_cat === 'theme') content = themePanel();
  else if (_cat === 'data') content = dataPanel();
  else content = aboutPanel();
  root.innerHTML = `<div class="thw-app thw-settings-app2">
    <div class="thw-body">${sidebarHtml()}${content}</div>
  </div>`;
  // 读取分区：世界书条目选择器
  if (_cat === 'read' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-set-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getGlobalReadConfig().ctxWbKeys || [], (keys) => setGlobalReadConfig({ ctxWbKeys: keys }));
  }
  // 通讯录编辑：人物绑定世界书条目选择器（临时态 _ctWbKeys，保存时落库）
  if (_cat === 'contacts' && _contactEdit && isWorldbookAvailable()) {
    const host = root.querySelector('[data-ct-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => _ctWbKeys, (keys) => { _ctWbKeys = keys; });
  }
}

// __SETTINGS_BIND__

function fieldVal(cls: string): string {
  const el = rootEl()?.querySelector('.' + cls) as HTMLInputElement | HTMLTextAreaElement | null;
  return el ? el.value.trim() : '';
}
function fieldChecked(cls: string): boolean {
  const el = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null;
  return !!el?.checked;
}
function numVal(cls: string, def: number, min: number, max: number): number {
  const raw = Number((rootEl()?.querySelector('.' + cls) as HTMLInputElement | null)?.value);
  if (!Number.isFinite(raw)) return def;
  return Math.max(min, Math.min(max, Math.floor(raw)));
}

// 从编辑区读出一条 API 预设
function readApiForm(): WorldApiPreset {
  const samp = (cls: string): SamplingVal => {
    const mode = (rootEl()?.querySelector(`[data-samp-for="${cls}"]`) as HTMLSelectElement | null)?.value || 'same_as_preset';
    if (mode === 'custom') { const n = Number(fieldVal(cls)); return Number.isFinite(n) ? n : 'same_as_preset'; }
    return mode as SamplingVal;
  };
  // 保留既有预设的 4H / 推理 / Schema / Proxy 扩展字段，防止世界设置保存时静默抹除并反向洗掉主面板预设
  const existing = _apiSel ? (getWorldApiPreset(_apiSel) || {}) : {};
  return {
    ...existing,
    name: fieldVal('thw-set-api-name') || '预设',
    source: fieldVal('thw-set-api-source') || 'openai',
    apiurl: fieldVal('thw-set-api-url'),
    key: (rootEl()?.querySelector('.thw-set-api-key') as HTMLInputElement | null)?.value || '',
    model: fieldVal('thw-set-api-model'),
    temperature: samp('thw-set-api-temp'), max_tokens: samp('thw-set-api-maxtok'),
    top_p: samp('thw-set-api-topp'), top_k: samp('thw-set-api-topk'),
    frequency_penalty: samp('thw-set-api-freq'), presence_penalty: samp('thw-set-api-pres'),
  };
}

// 切换预设、分类或导入时保护 API 编辑草稿；保存按钮仍然是唯一写入入口。
function apiFormDirty(): boolean {
  if (_cat !== 'api' || !_apiSel || !rootEl()) return false;
  const stored = getWorldApiPreset(_apiSel);
  if (!stored) return false;
  try {
    const form = readApiForm();
    return (Object.keys(form) as Array<keyof WorldApiPreset>).some(key => form[key] !== stored[key]);
  } catch {
    return false;
  }
}

function confirmApiDiscard(next: () => void): void {
  if (!apiFormDirty()) { next(); return; }
  void thConfirm({
    title: '丢弃未保存的 API 修改？',
    message: '当前预设还有未保存字段。继续操作会丢弃这些修改，确定继续吗？',
    danger: true,
    confirmText: '丢弃并继续',
  }).then(ok => { if (ok) next(); });
}

// 保存按钮是 world/image/contact 分区的唯一写入入口。离开分区、返回列表或
// 切换通讯录人物前，比较当前 DOM 草稿与已保存值，避免整页 render() 静默吞掉修改。
function contactFormDirty(): boolean {
  if (_cat !== 'contacts' || !_contactEdit || !rootEl()) return false;
  const value = (cls: string) => fieldVal(cls);
  const checked = (cls: string) => fieldChecked(cls);
  const existing = _contactEdit.id ? getContact(_contactEdit.id) : undefined;
  const isUser = !!(_contactEdit as any).asUser || !!existing?.isUser;
  const draft: any = {
    name: value('thw-set-ct-name'), gender: value('thw-set-ct-gender') || '女',
    avatar: value('thw-set-ct-avatar'), appearance: value('thw-set-ct-appear'),
    persona: value('thw-set-ct-persona'), imageTag: value('thw-set-ct-imgtag'),
    note: value('thw-set-ct-note'), wbKeys: _ctWbKeys.slice(), isUser,
  };
  if (!isUser) {
    draft.relationship = value('thw-set-ct-rel'); draft.birthday = value('thw-set-ct-bday');
    draft.tags = value('thw-set-ct-tags').split(/\s+/).filter(Boolean).sort();
    draft.archived = checked('thw-set-ct-archived');
  }
  const norm = (key: string, v: any) => {
    if (key === 'isUser' || key === 'archived') return !!v;
    if (key === 'tags' || key === 'wbKeys') return Array.isArray(v) ? v.slice().filter(Boolean).sort() : [];
    if (key === 'gender') return v || '女';
    if (Array.isArray(v)) return v.slice().filter(Boolean).sort();
    // 存储中的缺省 undefined、null 与空输入统一成同一基线。
    return v ?? '';
  };
  if (!existing) {
    // 新建表单的默认性别和「我」标记不是用户改动；只有实际填写、上传、绑定或勾选归档才算脏。
    return [draft.name, draft.avatar, (draft.appearance && draft.appearance !== DEFAULT_APPEARANCE) ? draft.appearance : '', draft.persona, draft.imageTag, draft.note,
      draft.relationship, draft.birthday].some(v => !!v)
      || draft.wbKeys.length > 0 || draft.tags.length > 0 || draft.archived === true;
  }
  const keys = Object.keys(draft);
  return keys.some(k => {
    const stored = k === 'appearance' && !(existing as any)[k] ? DEFAULT_APPEARANCE : (existing as any)[k];
    return JSON.stringify(norm(k, draft[k])) !== JSON.stringify(norm(k, stored));
  });
}

function worldFormDirty(): boolean {
  if (_cat !== 'world' || !rootEl()) return false;
  const c = getWorldConfig(); const g = c.gender; const d = c.imageDesc;
  const mode = (rootEl()?.querySelector('.thw-set-gender-mode') as HTMLSelectElement | null)?.value || g.mode;
  const male = Math.max(0, Math.min(100, Number((rootEl()?.querySelector('.thw-set-gender-pct') as HTMLInputElement | null)?.value) || 0));
  const custom = fieldVal('thw-set-gender-custom-txt');
  const mn = numVal('thw-set-imgwords-min', d.minWords, 1, 400);
  const mx = numVal('thw-set-imgwords-max', d.maxWords, 1, 400);
  return mode !== g.mode || male !== g.malePercent || custom !== (g.customText || '') || mn !== d.minWords || mx !== d.maxWords;
}

function imageFormDirty(): boolean {
  if (_cat !== 'image' || !rootEl()) return false;
  const c = getWorldConfig().comfyui;
  return fieldChecked('thw-set-img-enabled') !== !!c.enabled
    || fieldVal('thw-set-img-url') !== (c.url || '')
    || ((rootEl()?.querySelector('.thw-set-img-wf') as HTMLTextAreaElement | null)?.value || '') !== (c.workflowJson || '');
}

// 自定义写作质感块也属于设置草稿。返回、切换分类或关闭设置时，
// 必须和 API/通讯录/全局生态一样保护尚未保存的名称与正文。
function qualityCustomFormDirty(): boolean {
  if (_cat !== 'quality' || !_qualityCustomEdit || !rootEl()) return false;
  const stored = getCustomQualityBlocks().find(item => item.id === _qualityCustomEdit!.id);
  if (!stored) return false;
  const name = (rootEl()?.querySelector('[data-qc-name]') as HTMLInputElement | null)?.value.trim() || '';
  const text = (rootEl()?.querySelector('[data-qc-text]') as HTMLTextAreaElement | null)?.value || '';
  return name !== (stored.name || '') || text !== (stored.text || '');
}

function settingsFormDirty(): boolean {
  return apiFormDirty() || contactFormDirty() || worldFormDirty() || imageFormDirty() || qualityCustomFormDirty();
}

function confirmSettingsDiscard(next: () => void): void {
  if (!settingsFormDirty()) { next(); return; }
  void thConfirm({
    title: '丢弃未保存的修改？',
    message: '当前设置或人物档案有未保存内容。继续操作会丢弃这些修改，确定继续吗？',
    danger: true, confirmText: '丢弃并继续',
  }).then(ok => { if (ok) next(); });
}

function saveContactForm(): void {
  const form = rootEl()?.querySelector('[data-ct-form]') as HTMLElement | null;
  if (!form) return;
  const id = form.getAttribute('data-ct-id') || '';
  const isUser = form.getAttribute('data-ct-isuser') === '1';
  const name = fieldVal('thw-set-ct-name');
  if (!name) { thToast('请填昵称', 'warn'); return; }
  const tags = fieldVal('thw-set-ct-tags').split(/\s+/).map(s => s.trim()).filter(Boolean);
  const patch: any = {
    source: id ? (getContact(id)?.source || 'custom') : 'custom',
    name, gender: fieldVal('thw-set-ct-gender') || '女',
    avatar: fieldVal('thw-set-ct-avatar') || undefined,
    appearance: fieldVal('thw-set-ct-appear') || undefined,
    persona: fieldVal('thw-set-ct-persona') || undefined,
    imageTag: fieldVal('thw-set-ct-imgtag') || undefined,
    note: fieldVal('thw-set-ct-note') || undefined,
    wbKeys: _ctWbKeys.length ? _ctWbKeys.slice() : undefined,
    isUser,
  };
  if (id) patch.id = id;
  if (!isUser) {
    patch.relationship = fieldVal('thw-set-ct-rel') || undefined;
    patch.birthday = fieldVal('thw-set-ct-bday') || undefined;
    patch.tags = tags.length ? tags : undefined;
    patch.archived = fieldChecked('thw-set-ct-archived');
  }
  // 保证只有一个 isUser
  if (isUser) { const prev = getUserContact(); if (prev && prev.id !== id) upsertContact({ ...prev, isUser: false }); }
  upsertContact(patch);
  _contactEdit = null; render(); thToast('已保存', 'success');
}

function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._setBound) return;
  (root as any)._setBound = true;

  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (t.closest('[data-request-refresh]')) { render(); return; }
    const requestButton = t.closest('[data-request-open]');
    if (requestButton) { _requestReceiptId = requestButton.getAttribute('data-request-open') || ''; render(); return; }
    if (t.closest('[data-request-export]')) {
      const blob = new Blob([JSON.stringify({ kind: 'world-generation-receipts', version: 1, receipts: getWorldRequestReceipts() }, null, 2)], { type: 'application/json;charset=utf-8' });
      const doc = rootEl()?.ownerDocument || __doc;
      const link = doc.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = `world-generation-receipts-${new Date().toISOString().slice(0, 10)}.json`;
      doc.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }, 30000);
      return;
    }
    for (const choice of ['retry', 'reload', 'overwrite'] as const) {
      const button = t.closest(`[data-store-${choice}]`);
      if (!button) continue;
      const key = button.getAttribute(`data-store-${choice}`) || '';
      void (async () => {
        if (choice !== 'retry' && !await thConfirm({ title: choice === 'reload' ? '丢弃当前草稿？' : '覆盖存储版本？', message: '仅处理选中的这份资料。', danger: true })) return;
        const saved = resolveWorldWrite(key, choice);
        thToast(saved ? '已处理，请重新打开对应页面读取最新内容。' : '处理失败，草稿仍保留。', saved ? 'success' : 'warn');
        render();
      })();
      return;
    }
    // 左导航
    const navBtn = t.closest('[data-set-cat]') as HTMLElement | null;
    if (navBtn) {
      const nextCat = (navBtn.getAttribute('data-set-cat') as Cat) || 'api';
      confirmSettingsDiscard(() => { _cat = nextCat; _contactEdit = null; _qualityEdit = null; _qualityCustomEdit = null; render(); });
      return;
    }

    // ---- 写作质感：列表↔编辑 ----
    if (_cat === 'quality') {
      if (t.closest('[data-set-prompt-shared]')) { openPromptComposerEditor('shared'); return; }
      if (t.closest('[data-set-prompt-world]')) { openPromptComposerEditor('world'); return; }
      // 自定义块：新建 / 编辑 / 删除 / 返回 / 保存
      if (t.closest('[data-wapp-qc-new]')) { const b = addCustomQualityBlock('', ''); _qualityCustomEdit = { id: b.id }; render(); return; }
      const qcEdit = t.closest('[data-wapp-qc-edit]') as HTMLElement | null;
      if (qcEdit) { _qualityCustomEdit = { id: qcEdit.getAttribute('data-wapp-qc-edit') || '' }; render(); return; }
      const qcDel = t.closest('[data-wapp-qc-del]') as HTMLElement | null;
      if (qcDel) {
        const id = qcDel.getAttribute('data-wapp-qc-del') || '';
        void thConfirm({ title: '删除自定义块', message: '删除后不可恢复。确定？', confirmText: '删除', danger: true }).then(ok => {
          if (ok) { deleteCustomQualityBlock(id); const host = rootEl()?.querySelector('[data-quality-host]') as HTMLElement | null; if (host) host.innerHTML = qualityHubListHtml(); }
        });
        return;
      }
      if (t.closest('[data-quality-cback]')) {
        confirmSettingsDiscard(() => { _qualityCustomEdit = null; render(); });
        return;
      }
      if (t.closest('[data-qc-save]')) {
        const host = rootEl();
        const nameEl = host?.querySelector('[data-qc-name]') as HTMLInputElement | null;
        const textEl = host?.querySelector('[data-qc-text]') as HTMLTextAreaElement | null;
        if (_qualityCustomEdit) updateCustomQualityBlock(_qualityCustomEdit.id, { name: (nameEl?.value || '').trim() || '自定义块', text: textEl?.value || '' });
        _qualityCustomEdit = null; render(); thToast('已保存自定义块', 'success'); return;
      }
      if (_qualityCustomEdit && t.closest('[data-quality-cedit]')) return;
      // 启用开关（核心/选用/自定义块，极简按钮式）
      if (!_qualityEdit && !_qualityCustomEdit && bindQualityHubToggle(ev)) {
        const host = rootEl()?.querySelector('[data-quality-host]') as HTMLElement | null;
        if (host) host.innerHTML = qualityHubListHtml();
        return;
      }
      // 已登记块：列表↔编辑（复用共享 bindPromptPanelClick）
      const r = bindPromptPanelClick(ev);
      if (r) {
        if (r.action === 'edit') { _qualityEdit = { id: r.id }; render(); return; }
        if (r.action === 'back') { _qualityEdit = null; render(); return; }
        if (r.action === 'saved' || r.action === 'reset') { render(); return; }
        return;
      }
      if (_qualityEdit && t.closest('[data-quality-edit]')) return;
    }

    // ---- API ----
    const apiSel = t.closest('[data-api-sel]') as HTMLElement | null;
    if (apiSel) {
      const next = apiSel.getAttribute('data-api-sel') || '';
      confirmApiDiscard(() => { _apiSel = next; _modelCache = []; refreshApiLayout(); });
      return;
    }
    if (t.closest('[data-api-add]')) {
      confirmApiDiscard(() => { const list = addWorldApiPreset('新预设'); _apiSel = list[list.length - 1].name; render(); });
      return;
    }
    if (t.closest('[data-api-activate]')) { const p = readApiForm(); upsertWorldApiPreset(p, _apiSel); setActiveWorldApiName(p.name); _apiSel = p.name; render(); thToast(`已设为活动预设：${p.name}`, 'success'); return; }
    if (t.closest('[data-api-del]')) {
      confirmApiDiscard(() => {
        void thConfirm({ title: '删除预设', message: `删除「${_apiSel}」？`, danger: true, confirmText: '删除' }).then(ok => { if (ok) { const list = deleteWorldApiPreset(_apiSel); _apiSel = list[0].name; render(); thToast('已删除', 'success'); } });
      });
      return;
    }
    if (t.closest('[data-api-save]')) { const p = readApiForm(); upsertWorldApiPreset(p, _apiSel); _apiSel = p.name; render(); thToast('已保存预设', 'success'); return; }
    if (t.closest('[data-api-models]')) {
      if (_busy) return; _busy = true; const p = readApiForm();
      void fetchWorldApiModels(p).then(list => {
        _modelCache = list; _busy = false;
        // 只更新模型 datalist，不重渲染整个表单（保留焦点/滚动）
        const inp = rootEl()?.querySelector('.thw-set-api-model') as HTMLInputElement | null;
        const old = rootEl()?.querySelector('#th-set-models'); if (old) old.remove();
        if (inp && list.length) { const doc = inp.ownerDocument || __doc; const dl = doc.createElement('datalist'); dl.id = 'th-set-models'; dl.innerHTML = list.map(m => `<option value="${escAttr(m)}">`).join(''); inp.insertAdjacentElement('afterend', dl); }
        thToast(list.length ? `拉取到 ${list.length} 个模型` : '未拉取到模型（检查地址/Key）', list.length ? 'success' : 'warn');
      }).catch(() => { _busy = false; thToast('拉取失败', 'error'); });
      return;
    }
    if (t.closest('[data-api-test]')) {
      if (_busy) return; _busy = true; const p = readApiForm(); thToast('正在测试…', 'info');
      void testWorldApi(p).then(r => { _busy = false; thToast('连接成功：' + String(r).slice(0, 40), 'success'); }).catch(e => { _busy = false; thToast('连接失败：' + (e instanceof Error ? e.message : String(e)), 'error'); });
      return;
    }

    // ---- 读取管理：排除标签 ----
    if (t.closest('[data-extag-add]')) {
      const head = fieldVal('thw-set-extag-head'); const tail = fieldVal('thw-set-extag-tail');
      if (!head) { thToast('请填头标签', 'warn'); return; }
      const tags = (getGlobalReadConfig().excludeTags || []).slice();
      tags.push({ head, tail }); setGlobalReadConfig({ excludeTags: tags });
      const hi = rootEl()?.querySelector('.thw-set-extag-head') as HTMLInputElement | null; if (hi) hi.value = '';
      const ti = rootEl()?.querySelector('.thw-set-extag-tail') as HTMLInputElement | null; if (ti) ti.value = '';
      refreshExcludeTags(); thToast('已添加排除标签', 'success'); return;
    }
    if (t.closest('[data-extag-reset]')) {
      void thConfirm({ title: '恢复默认排除标签', message: '用内置默认标签覆盖当前列表？', confirmText: '恢复' }).then(ok => { if (ok) { setGlobalReadConfig({ excludeTags: DEFAULT_EXCLUDE_TAGS.slice() }); refreshExcludeTags(); thToast('已恢复默认', 'success'); } });
      return;
    }
    const exDel = t.closest('[data-extag-del]') as HTMLElement | null;
    if (exDel) {
      const i = Number(exDel.getAttribute('data-extag-del'));
      const tags = (getGlobalReadConfig().excludeTags || []).slice();
      if (i >= 0 && i < tags.length) { tags.splice(i, 1); setGlobalReadConfig({ excludeTags: tags }); refreshExcludeTags(); }
      return;
    }

    // ---- 读取管理：提取标签（双保险·先跑）----
    if (t.closest('[data-xtag-add]')) {
      const head = fieldVal('thw-set-xtag-head'); const tail = fieldVal('thw-set-xtag-tail');
      if (!head || !tail) { thToast('提取标签必须成对：头/尾都要填', 'warn'); return; }
      const tags = (getGlobalReadConfig().extractTags || []).slice();
      tags.push({ head, tail }); setGlobalReadConfig({ extractTags: tags });
      const hi = rootEl()?.querySelector('.thw-set-xtag-head') as HTMLInputElement | null; if (hi) hi.value = '';
      const ti = rootEl()?.querySelector('.thw-set-xtag-tail') as HTMLInputElement | null; if (ti) ti.value = '';
      refreshExtractTags(); thToast('已添加提取标签', 'success'); return;
    }
    if (t.closest('[data-xtag-reset]')) {
      void thConfirm({ title: '恢复默认提取标签', message: '用内置默认标签（<content>）覆盖当前列表？', confirmText: '恢复' }).then(ok => { if (ok) { setGlobalReadConfig({ extractTags: DEFAULT_EXTRACT_TAGS.slice() }); refreshExtractTags(); thToast('已恢复默认', 'success'); } });
      return;
    }
    const xDel = t.closest('[data-xtag-del]') as HTMLElement | null;
    if (xDel) {
      const i = Number(xDel.getAttribute('data-xtag-del'));
      const tags = (getGlobalReadConfig().extractTags || []).slice();
      if (i >= 0 && i < tags.length) { tags.splice(i, 1); setGlobalReadConfig({ extractTags: tags }); refreshExtractTags(); }
      return;
    }

    // ---- 三档模型路由 ----
    if (t.closest('[data-api-tiers-save]')) {
      const core = (rootEl()?.querySelector('.thw-set-tier-core') as HTMLSelectElement | null)?.value || '';
      const fast = (rootEl()?.querySelector('.thw-set-tier-fast') as HTMLSelectElement | null)?.value || '';
      const extract = (rootEl()?.querySelector('.thw-set-tier-extract') as HTMLSelectElement | null)?.value || '';
      saveWorldApiTiers({ core, fast, extract });
      thToast('已保存三档模型分流路由', 'success'); return;
    }
    // ---- 世界观配置包 & 世界时钟 ----
    if (t.closest('[data-wpack-apply]')) {
      const id = (rootEl()?.querySelector('.thw-set-wpack-sel') as HTMLSelectElement | null)?.value || 'universal_fantasy';
      const syncMeta = (rootEl()?.querySelector('.thw-set-wpack-sync') as HTMLInputElement | null)?.checked !== false;
      const pk = setActiveWorldPack(id);
      if (syncMeta) {
        const gMode: GenderMode = pk.suggestedGender === 'allFemale' ? 'allFemale' : pk.suggestedGender === 'allMale' ? 'allMale' : 'ratio';
        const curG = getWorldConfig().gender;
        saveWorldConfig({ gender: { ...curG, mode: gMode, malePercent: gMode === 'ratio' ? (curG.malePercent || 50) : curG.malePercent } });
        const genreKey = pk.genreKey || (pk.id === 'frost_moon' ? 'xianxia_campus' : pk.id === 'modern_urban' ? 'modern' : 'auto');
        const toneKey = pk.id === 'frost_moon' ? 'youth' : 'natural';
        setActiveGenreKey(genreKey);
        saveEvoConfig({ genreKey, toneKey });
      }
      render(); thToast(`已切换世界观配置包：${pk.name}${syncMeta ? '（已同步性别与题材换装）' : ''}`, 'success'); return;
    }
    if (t.closest('[data-wgenre-apply]')) {
      const key = (rootEl()?.querySelector('.thw-set-wgenre-sel') as HTMLSelectElement | null)?.value || 'auto';
      const gr = setActiveGenreKey(key);
      saveEvoConfig({ genreKey: gr.key });
      render(); thToast(`已切换统一题材换装：${gr.name}`, 'success'); return;
    }
    if (t.closest('[data-wpack-export]')) {
      try {
        const json = exportWorldPackJson();
        const blob = new Blob([json], { type: 'application/json' });
        const doc = rootEl()?.ownerDocument || __doc;
        const a = doc.createElement('a');
        const url = URL.createObjectURL(blob);
        a.href = url; a.download = `world-pack-${getActiveWorldPack().id}.json`;
        doc.body.appendChild(a);
        try { a.click(); } finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500); }
        thToast('已导出当前世界观配置包', 'success');
      } catch { thToast('导出失败', 'error'); }
      return;
    }
    if (t.closest('[data-wpack-import]')) {
      const doc = rootEl()?.ownerDocument || __doc;
      const inp = doc.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.style.position = 'fixed'; inp.style.left = '-9999px';
      inp.onchange = () => {
        const f = inp.files?.[0];
        try { inp.remove(); } catch { /* ignore */ }
        if (!f) return;
        void f.text().then(txt => {
          const pk = importWorldPackJson(txt);
          setActiveWorldPack(pk.id); render(); thToast(`已导入并启用：${pk.name}`, 'success');
        }).catch(err => thToast('导入失败：' + (err instanceof Error ? err.message : String(err)), 'error'));
      };
      doc.body.appendChild(inp);
      inp.click(); return;
    }
    if (t.closest('[data-set-clock-save]')) {
      setWorldClock({
        era: fieldVal('thw-set-clk-era'),
        year: numVal('thw-set-clk-y', getWorldClock().year, 1, 99999),
        month: numVal('thw-set-clk-m', getWorldClock().month, 1, 12),
        day: numVal('thw-set-clk-d', getWorldClock().day, 1, 31),
        hour: numVal('thw-set-clk-h', getWorldClock().hour, 0, 23),
        initialized: true,
        autoReadFloor: false,
      });
      render(); thToast(`世界时钟已更新：${formatWorldClock()}`, 'success'); return;
    }
    // ---- 后台自动推进互斥总闸 ----
    const bgModeBtn = t.closest('[data-bg-automode]') as HTMLElement | null;
    if (bgModeBtn) {
      const m = bgModeBtn.getAttribute('data-bg-automode') === 'granular' ? 'granular' : 'pulse';
      savePulseConfig({ bgAutoMode: m });
      render();
      thToast(m === 'pulse' ? '已切换为「省额度聚合模式」（仅走统一脉搏）' : '已切换为「精细分模块模式」（仅走订阅组与世界态）', 'success');
      return;
    }
    // ---- 跨应用脉搏设置与立即执行 ----
    if (t.closest('[data-pulse-save]')) {
      const mode = ((rootEl()?.querySelector('.thw-set-pulse-mode') as HTMLSelectElement | null)?.value === 'auto_floor' ? 'auto_floor' : 'manual') as 'manual' | 'auto_floor';
      const iv = numVal('thw-set-pulse-iv', 5, 1, 100);
      const target = ((rootEl()?.querySelector('.thw-set-pulse-target') as HTMLSelectElement | null)?.value || 'world') as 'world' | 'social' | 'both';
      const checkedApps = Array.from(rootEl()?.querySelectorAll('.thw-set-pulse-app:checked') || []).map(el => (el as HTMLInputElement).value as PulseExtendedSocialAppId);
      savePulseConfig({ triggerMode: mode, intervalFloors: iv, autoTarget: target, enabledSocialApps: checkedApps.length ? checkedApps : ['forum', 'wechat', 'diary'] });
      render(); thToast(mode === 'auto_floor' ? `已设为每 ${iv} 楼自动后台脉搏` : '已设为手动触发模式', 'success'); return;
    }
    const pulseRun = t.closest('[data-pulse-run]') as HTMLElement | null;
    if (pulseRun) {
      if (isPulseBusy()) { thToast('脉搏推演中，请稍候', 'warn'); return; }
      const kind = pulseRun.getAttribute('data-pulse-run');
      pulseRun.setAttribute('disabled', 'disabled');
      const prevHtml = pulseRun.innerHTML;
      pulseRun.innerHTML = `${iconHtml('fa-spinner')} 推演中…`;
      void (kind === 'social' ? runSocialPulse() : runWorldPulse()).finally(() => {
        if (pulseRun.isConnected) {
          pulseRun.removeAttribute('disabled');
          pulseRun.innerHTML = prevHtml;
        }
        render();
      });
      return;
    }

    // ---- 主角 / 我（{{user}}）人设与性别 ----
    if (t.closest('[data-set-up-save]')) {
      const name = fieldVal('thw-set-up-name') || getEffectiveUserProfile().tavernName || '我';
      const gender = fieldVal('thw-set-up-gender');
      const persona = (rootEl()?.querySelector('.thw-set-up-persona') as HTMLTextAreaElement | null)?.value.trim() || '';
      const prev = getUserContact();
      upsertContact({
        id: prev?.id, source: prev?.source || 'persona', isUser: true,
        name, gender, persona,
        avatar: prev?.avatar, appearance: prev?.appearance, imageTag: prev?.imageTag, note: prev?.note, wbKeys: prev?.wbKeys,
      });
      render(); thToast(`已保存主角人设（${name}${gender ? ' · ' + gender : ''}），已对全部 app 生效`, 'success'); return;
    }
    if (t.closest('[data-set-up-sync]')) {
      const p = getTavernUserPersona();
      if (!p.name && !p.description) { thToast('未读到酒馆当前用户 Persona', 'warn'); return; }
      const nEl = rootEl()?.querySelector('.thw-set-up-name') as HTMLInputElement | null;
      const gEl = rootEl()?.querySelector('.thw-set-up-gender') as HTMLInputElement | null;
      const pEl = rootEl()?.querySelector('.thw-set-up-persona') as HTMLTextAreaElement | null;
      if (nEl && p.name) nEl.value = p.name;
      if (gEl && p.gender) gEl.value = p.gender;
      if (pEl && p.description) pEl.value = p.description;
      thToast(`已从酒馆读取：${p.name || '玩家'}${p.gender ? '（' + p.gender + '）' : ''}，点「保存主角人设」即可覆写`, 'success'); return;
    }
    if (t.closest('[data-set-up-reset]')) {
      const prev = getUserContact();
      if (prev) deleteContact(prev.id);
      render(); thToast('已恢复自动跟随酒馆当前用户 Persona', 'success'); return;
    }
    if (t.closest('[data-set-wb-pick-const]')) {
      void listCurrentCharConstantEntries(true).then(items => {
        if (!items.length) { thToast('未发现当前角色卡已启用的常开世界观条目（已自动跳过 MVU/格式规则）', 'warn'); return; }
        const cur = new Set(getGlobalReadConfig().ctxWbKeys || []);
        let added = 0;
        for (const it of items) { if (!cur.has(it.key)) { cur.add(it.key); added++; } }
        setGlobalReadConfig({ ctxWbKeys: [...cur] });
        render(); thToast(`已勾选 ${items.length} 条角色卡常开设定（新增 ${added} 条）`, 'success');
      });
      return;
    }

    if (t.closest('[data-set-cijian-sync]')) {
      if (!isCijianV2ActiveCard()) { thToast('当前角色卡并非「此间天地V2」，已保护跳过', 'warn'); return; }
      const rep = ensureCijianV2Defaults({ force: true, resetWb: false });
      render();
      thToast(rep ? `已按「${rep.book}」补齐默认绑定：新增联系人 ${rep.contactsAdded}、更新 ${rep.contactsUpdated}、新增微信单聊 ${rep.chatsAdded}、群聊 ${rep.groupsAdded}、应用绑定 ${rep.appWbBound}、分类绑定 ${rep.catWbBound}（保留全部手动条目）` : '同步完成', 'success');
      return;
    }
    if (t.closest('[data-set-cijian-resetwb]')) {
      if (!isCijianV2ActiveCard()) { thToast('当前角色卡并非「此间天地V2」，已保护跳过', 'warn'); return; }
      void thConfirm({
        title: '重置世界书绑定为「此间天地V2」默认？',
        message: `将把各 App 与分类的世界书绑定恢复为「${getCurrentCardPrimaryWorldbook()}」的默认词条映射（聊天记录、联系人、世界观包与自定义内容均保留）。继续？`,
        confirmText: '确认重置',
        danger: true,
      }).then(ok => {
        if (!ok) return;
        const rep = ensureCijianV2Defaults({ force: true, resetWb: true, wbOnly: true });
        render();
        thToast(rep ? `已重置为「${rep.book}」默认词条绑定（应用 ${rep.appWbBound} 项 / 分类 ${rep.catWbBound} 项）` : '重置完成', 'success');
      });
      return;
    }

    // ---- 全局生态 ----
    if (t.closest('[data-set-gender-save]')) {
      const sel = rootEl()?.querySelector('.thw-set-gender-mode') as HTMLSelectElement | null;
      const mode = (sel?.value as GenderMode) || 'allFemale';
      const pct = numVal('thw-set-gender-pct', getWorldConfig().gender.malePercent, 0, 100);
      const customTxt = (rootEl()?.querySelector('.thw-set-gender-custom-txt') as HTMLTextAreaElement | null)?.value || '';
      saveWorldConfig({ gender: { mode, malePercent: pct, customText: customTxt } });
      render(); thToast('已保存性别设置，已对全部 app 生效', 'success'); return;
    }
    if (t.closest('[data-set-imgwords-save]')) {
      let mn = numVal('thw-set-imgwords-min', getWorldConfig().imageDesc.minWords, 1, 400);
      let mx = numVal('thw-set-imgwords-max', getWorldConfig().imageDesc.maxWords, 1, 400);
      if (mn > mx) { const t2 = mn; mn = mx; mx = t2; }
      saveWorldConfig({ imageDesc: { minWords: mn, maxWords: mx } });
      render(); thToast('已保存图片字数，已对全部 app 生效', 'success'); return;
    }

    // ---- 文生图 ----
    if (t.closest('[data-set-img-save]')) {
      saveWorldConfig({ comfyui: { enabled: fieldChecked('thw-set-img-enabled'), url: fieldVal('thw-set-img-url') || 'http://127.0.0.1:8188', workflowJson: (rootEl()?.querySelector('.thw-set-img-wf') as HTMLTextAreaElement | null)?.value || '' } });
      render(); thToast('已保存文生图设置', 'success'); return;
    }

    // ---- 主面板配置桥接跳转 ----
    const jumpBtn = t.closest('[data-set-main-jump]') as HTMLElement | null;
    if (jumpBtn) {
      const target = (jumpBtn.getAttribute('data-set-main-jump') || '') as SettingsPageId;
      confirmSettingsDiscard(() => { gotoSettingsPage(target); });
      return;
    }

    // ---- 主题与自定义壁纸 ----
    const themeBtn = t.closest('[data-set-theme]') as HTMLElement | null;
    if (themeBtn) { saveWorldConfig({ theme: themeBtn.getAttribute('data-set-theme') || 'candy' }); applyAppearanceLive(); render(); thToast('已切换平板氛围主题', 'success'); return; }
    const skinBtn = t.closest('[data-set-ballskin]') as HTMLElement | null;
    if (skinBtn) { saveWorldConfig({ ballSkin: skinBtn.getAttribute('data-set-ballskin') || 'crystal' }); applyAppearanceLive(); render(); thToast('已切换悬浮球皮肤', 'success'); return; }
    if (t.closest('[data-set-wall-save]')) {
      const rawVal = fieldVal('thw-set-wall-url');
      const val = rawVal ? safeCssUrl(rawVal) : '';
      if (rawVal && (!val || !/^(?:https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(val))) {
        thToast('壁纸仅支持安全的 http(s) 图片链接（不含括号/引号）或上传的 png/jpg/webp/gif 图片', 'warn');
        return;
      }
      if (val.length > 1_800_000) {
        thToast('图片过大（建议 ≤ 1 MB），请压缩后再上传', 'warn');
        return;
      }
      saveWorldConfig({ customWallpaper: val });
      applyAppearanceLive(); render(); thToast(val ? '已应用自定义桌面壁纸' : '已恢复默认桌面壁纸', 'success'); return;
    }
    if (t.closest('[data-set-wall-reset]')) {
      saveWorldConfig({ customWallpaper: '' });
      applyAppearanceLive(); render(); thToast('已恢复默认桌面壁纸', 'success'); return;
    }
    if (t.closest('[data-set-wall-upload]')) {
      void pickImageFile().then(url => {
        if (!url) return;
        if (url.length > 1_800_000) { thToast('图片过大（建议 ≤ 1 MB），请先压缩再试', 'warn'); return; }
        saveWorldConfig({ customWallpaper: url });
        applyAppearanceLive(); render(); thToast('已上传并应用桌面壁纸', 'success');
      });
      return;
    }

    // ---- 数据 ----
    if (handleCloudSyncClick(t, render)) return;
    if (t.closest('[data-set-export]')) { exportWorldData(); return; }
    if (t.closest('[data-set-import]')) { importWorldData(); return; }
    if (t.closest('[data-set-wipe-all]')) { APP_DATA_KEYS.forEach(a => _wipeSel.add(a.id)); render(); return; }
    if (t.closest('[data-set-wipe-none]')) { _wipeSel.clear(); render(); return; }
    if (t.closest('[data-set-wipe]')) {
      if (!_wipeSel.size) { thToast('先勾选要清空的 app', 'warn'); return; }
      const names = APP_DATA_KEYS.filter(a => _wipeSel.has(a.id)).map(a => a.name).join('、');
      void thConfirm({ title: '清空选中的 app 数据', message: `将删除这些 app 的内容数据：${names}。保留接口与读取等设置。不可恢复。`, danger: true, confirmText: '清空' }).then(ok => {
        if (ok) {
          const result = wipeAppData([..._wipeSel]); _wipeSel.clear(); render();
          thToast(`已清空 ${result.cleared} 个 app 的数据${result.failed ? `；${result.failed} 项未清理：${result.messages.join('；')}` : ''}`, result.failed ? 'error' : 'success');
        }
      });
      return;
    }

    // ---- 自动触发总览 ----
    const fireBtn = t.closest('[data-auto-fire]') as HTMLElement | null;
    if (fireBtn) {
      const id = fireBtn.getAttribute('data-auto-fire') || '';
      const ag = getAutoAgent(id);
      if (ag?.fireNow) {
        if (isAutoStopped()) { thToast('已全局急停，先关掉急停再手动触发', 'warn'); return; }
        try { void Promise.resolve(ag.fireNow()).catch(() => {}); thToast(`已请求「${ag.name}」立即触发一次`, 'success'); } catch (e) { void e; thToast('触发失败', 'error'); }
      }
      return;
    }
    // ---- 体检 ----
    if (t.closest('[data-health-refresh]')) { render(); thToast('已重新体检', 'success'); return; }

    // ---- 通讯录 ----
    const ctEdit = t.closest('[data-ct-edit]') as HTMLElement | null;
    if (ctEdit) {
      const cid = ctEdit.getAttribute('data-ct-edit');
      confirmSettingsDiscard(() => { _contactEdit = { id: cid }; _ctWbKeys = (cid ? getContact(cid)?.wbKeys : []) || []; render(); });
      return;
    }
    if (t.closest('[data-ct-new]')) { confirmSettingsDiscard(() => { _contactEdit = { id: null }; _ctWbKeys = []; render(); }); return; }
    if (t.closest('[data-ct-newuser]')) { confirmSettingsDiscard(() => { _contactEdit = { id: null } as any; (_contactEdit as any).asUser = true; _ctWbKeys = []; render(); }); return; }
    if (t.closest('[data-ct-back]')) { confirmSettingsDiscard(() => { _contactEdit = null; render(); }); return; }
    if (t.closest('[data-ct-save]')) { saveContactForm(); return; }
    // 头像上传
    const ctUp = t.closest('[data-ct-upload]') as HTMLElement | null;
    if (ctUp) {
      const cls = ctUp.getAttribute('data-ct-upload') || '';
      void pickImageFile().then(dataUrl => { if (dataUrl) { const inp = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null; if (inp) inp.value = dataUrl; } });
      return;
    }
    // 「我」一键读取酒馆玩家角色
    if (t.closest('[data-ct-readtavern]')) {
      const p = getTavernUserPersona();
      if (!p.name && !p.description) { thToast('未读到酒馆玩家角色（请确认已设置 persona）', 'warn'); return; }
      const nameInp = rootEl()?.querySelector('.thw-set-ct-name') as HTMLInputElement | null;
      const genInp = rootEl()?.querySelector('.thw-set-ct-gender') as HTMLInputElement | null;
      const perInp = rootEl()?.querySelector('.thw-set-ct-persona') as HTMLTextAreaElement | null;
      if (nameInp && p.name) nameInp.value = p.name;
      if (genInp && p.gender && !genInp.value.trim()) genInp.value = p.gender;
      if (perInp && p.description) perInp.value = p.description;
      thToast(`已读取酒馆角色${p.name ? '：' + p.name : ''}${p.gender ? '（' + p.gender + '）' : ''}`, 'success');
      return;
    }
    const openAppBtn = t.closest('[data-set-open-app]') as HTMLElement | null;
    if (openAppBtn) {
      const targetAppId = openAppBtn.getAttribute('data-set-open-app') || '';
      const targetApp = getWorldApp(targetAppId);
      if (targetApp) targetApp.open();
      return;
    }
    const ctDel = t.closest('[data-ct-del]') as HTMLElement | null;
    if (ctDel) { const id = ctDel.getAttribute('data-ct-del') || ''; void thConfirm({ title: '删除人物', message: '从通讯录删除这个人？各 app 已建立的会话不受影响。', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteContact(id); _contactEdit = null; render(); thToast('已删除', 'success'); } }); return; }
  });

  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLElement;
    if (t?.classList.contains('thw-set-gender-pct')) {
      const male = Math.max(0, Math.min(100, Number((t as HTMLInputElement).value) || 0));
      const ml = rootEl()?.querySelector('.thw-set-gender-pct-lbl');
      const fl = rootEl()?.querySelector('.thw-set-gender-fempct-lbl');
      if (ml) ml.textContent = `${male}%`;
      if (fl) fl.textContent = `${100 - male}%`;
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    // ---- 全局急停总闸 ----
    if (t.closest('[data-auto-stop]')) {
      setAutoStopped((t as HTMLInputElement).checked);
      render();
      thToast((t as HTMLInputElement).checked ? '已全局急停：所有自动触发暂停' : '已解除急停', 'success');
      return;
    }
    // ---- 各 app 自动触发间隔 ----
    const ivInp = t.closest('[data-auto-iv]') as HTMLInputElement | null;
    if (ivInp) {
      const id = ivInp.getAttribute('data-auto-iv') || '';
      const ag = getAutoAgent(id);
      if (ag) { const n = Math.max(0, Math.min(200, Math.floor(Number(ivInp.value) || 0))); try { ag.setInterval(n); } catch (e) { void e; } render(); }
      return;
    }
    // 跨设备聊天存档开关
    if (handleCloudSyncChange(t, render)) return;
    // 一键带回主聊默认通道
    if (t.classList.contains('thw-set-backfeed-mode')) {
      const next = setBackfeedMode((t as HTMLSelectElement).value as BackfeedQuickMode);
      thToast(`各应用「带回主聊」默认去向已设为：${getBackfeedOption(next).label}`, 'success');
      render();
      return;
    }
    // 清空数据 app 复选
    const wipeCb = t.closest('[data-set-wipe-app]') as HTMLInputElement | null;
    if (wipeCb) {
      const id = wipeCb.getAttribute('data-set-wipe-app') || '';
      if (wipeCb.checked) _wipeSel.add(id); else _wipeSel.delete(id);
      render();
      return;
    }
    // API 采样模式切换：custom 时启用数字框
    const sampMode = t.closest('.thw-set-sampmode') as HTMLSelectElement | null;
    if (sampMode) {
      const cls = sampMode.getAttribute('data-samp-for') || '';
      const inp = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null;
      if (inp) { if (sampMode.value === 'custom') { inp.disabled = false; if (!inp.value) inp.value = '1'; } else inp.disabled = true; }
      return;
    }
    // 全局生态：性别模式切换 → 显隐比例滑块 / 自定义框
    if (t.classList.contains('thw-set-gender-mode')) {
      const mode = (t as HTMLSelectElement).value;
      const ratioEl = rootEl()?.querySelector('[data-set-gender-ratio]') as HTMLElement | null;
      const customEl = rootEl()?.querySelector('[data-set-gender-custom]') as HTMLElement | null;
      if (ratioEl) ratioEl.hidden = mode !== 'ratio';
      if (customEl) customEl.hidden = mode !== 'custom';
      return;
    }
    // 全局生态：比例滑块 → 实时更新男/女百分比标签
    if (t.classList.contains('thw-set-gender-pct')) {
      const male = Math.max(0, Math.min(100, Number((t as HTMLInputElement).value) || 0));
      const ml = rootEl()?.querySelector('.thw-set-gender-pct-lbl');
      const fl = rootEl()?.querySelector('.thw-set-gender-fempct-lbl');
      if (ml) ml.textContent = `${male}%`;
      if (fl) fl.textContent = `${100 - male}%`;
      return;
    }
    // 读取管理：即时落库（只保留真正全局生效的「最大字数」与常开世界书设置；读不读/读几楼归各 app 自己设）
    if (t.classList.contains('thw-set-read-maxchars')) { setGlobalReadConfig({ maxChars: Math.max(0, Number((t as HTMLInputElement).value) || 0) }); return; }
    if (t.classList.contains('thw-set-read-constwb')) {
      setGlobalReadConfig({ autoIncludeConstantWb: (t as HTMLInputElement).checked });
      thToast((t as HTMLInputElement).checked ? '已开启自动引入角色卡常开设定条目' : '已关闭常开设定自动引入', 'success');
      return;
    }
    if (t.classList.contains('thw-set-read-worldlive')) {
      saveWorldConfig({ worldLiveContextOn: (t as HTMLInputElement).checked });
      thToast((t as HTMLInputElement).checked ? '已开启全生态世界活态脉络同步' : '已关闭全生态世界活态脉络同步', 'success');
      return;
    }
    if (t.classList.contains('thw-set-read-constmax')) { setGlobalReadConfig({ constantWbMaxChars: Math.max(0, Math.min(20000, Number((t as HTMLInputElement).value) || 0)) }); return; }
    // 排除标签：直接改 head/tail 输入框即时落库
    const exEdit = t.closest('[data-extag-edit]') as HTMLInputElement | null;
    if (exEdit) {
      const row = exEdit.closest('[data-extag-i]') as HTMLElement | null;
      const i = Number(row?.getAttribute('data-extag-i'));
      const tags = (getGlobalReadConfig().excludeTags || []).slice();
      if (i >= 0 && i < tags.length) {
        const which = exEdit.getAttribute('data-extag-edit');
        if (which === 'head') tags[i] = { ...tags[i], head: exEdit.value.trim() };
        else tags[i] = { ...tags[i], tail: exEdit.value.trim() };
        setGlobalReadConfig({ excludeTags: tags });
      }
      return;
    }
    // 提取标签：直接改 head/tail 输入框即时落库
    const xEdit = t.closest('[data-xtag-edit]') as HTMLInputElement | null;
    if (xEdit) {
      const row = xEdit.closest('[data-xtag-i]') as HTMLElement | null;
      const i = Number(row?.getAttribute('data-xtag-i'));
      const tags = (getGlobalReadConfig().extractTags || []).slice();
      if (i >= 0 && i < tags.length) {
        const which = xEdit.getAttribute('data-xtag-edit');
        if (which === 'head') tags[i] = { ...tags[i], head: xEdit.value.trim() };
        else tags[i] = { ...tags[i], tail: xEdit.value.trim() };
        setGlobalReadConfig({ extractTags: tags });
      }
      return;
    }
  });
}

// ==================== 数据导出/导入/清理 ====================
function collectWorldKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    if (k.startsWith('_th_world_') || k.startsWith('_th_map_') || k.startsWith('_th_prompt_composer_v2_') || k === '_th_nsfw_toggle_scope_v1') keys.push(k);
  }
  return keys;
}
function exportWorldData(): void {
  try {
    const data: Record<string, string> = {};
    for (const k of collectWorldKeys()) {
      const v = localStorage.getItem(k);
      if (v == null) throw Error('导出期间资料已变化');
      // 导出脱敏：剔除 API 预设里的明文 key，避免分享世界数据文件时泄露密钥（解析失败时 fail-closed 跳过该键）
      if (k === '_th_world_api_v1' || k === '_th_api_presets_v1') {
        try {
          const parsed = JSON.parse(v);
          if (Array.isArray(parsed)) {
            data[k] = JSON.stringify(parsed.map(item => (item && typeof item === 'object' ? { ...item, key: '' } : item)));
            continue;
          }
        } catch { /* fail-closed */ }
        continue;
      }
      data[k] = v;
    }
    const blob = new Blob([JSON.stringify({ _kind: 'th_world_pack', _ts: Date.now(), data }, null, 2)], { type: 'application/json;charset=utf-8' });
    const doc = rootEl()?.ownerDocument || document;
    const a = doc.createElement('a'); const url = URL.createObjectURL(blob); a.href = url;
    a.download = `世界套件数据_${new Date().toISOString().slice(0, 10)}.json`;
    doc.body.appendChild(a);
    try { a.click(); } finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000); }
    thToast('已导出套件数据（已自动隐藏 API Key）', 'success');
  } catch (e) { void e; thToast('导出失败：无法完整读取套件数据，未生成备份', 'error'); }
}

type WorldImportItem = { key: string; raw: string; before: string | null };
function readImportTargetRaw(key: string): string | null | undefined {
  return key.startsWith('_th_world_') && !key.startsWith('_th_world_slot::') ? readWorldRaw(key) : localStorage.getItem(key);
}
// 只校验现有消费者依赖的容器类型，不补字段、不改旧格式或未知扩展字段。
function validateWorldImportValue(key: string, raw: string): void {
  const logicalKey = key.replace(/^_th_world_slot::[^:]+::/, '');
  const value: unknown = JSON.parse(raw);
  const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (logicalKey === '_th_world_api_active_v1') { if (typeof value !== 'string') throw Error('活动API预设名必须是文本'); return; }
  const arrayRoots = ['_th_world_contacts_v1', '_th_world_api_v1', '_th_world_theater_v1', '_th_world_mem_index_v1', '_th_world_pool_index_v1'];
  if (arrayRoots.includes(logicalKey) && (!Array.isArray(value) || value.some(v => !object(v)))) throw Error('资料根结构不正确');
  const arrays: Record<string, string[]> = {
    wechat: ['chats', 'moments', 'stickers'], weibo: ['posts', 'hots', 'notifies', 'follows', 'supers'], forum: ['boards', 'posts', 'memes'],
    zui: ['posts', 'memes', 'ranks'], call: ['records'], tangxin: ['rooms', 'friendReqs', 'friends', 'bills'], bili: ['videos', 'history', 'ups'],
    xmly: ['albums', 'comments', 'rooms', 'ranks'], red: ['notes', 'bloggers', 'boards', 'activities'],
    taobao: ['products', 'shops', 'reviews', 'cart', 'orders', 'txns', 'live', 'notices'], meituan: ['shops', 'reviews', 'cart', 'orders', 'coupons', 'txns', 'notices'],
    fanfan: ['shops', 'reviews', 'notes', 'ranks'], browser: ['searches', 'bookmarks', 'news', 'entities', 'hot', 'navs'],
    cal: ['memos'], diary: ['entries'], wkb: ['customTemplates', 'products', 'candidates'], evolution: ['actors', 'subscriptions', 'worldEvents', 'chronicle'], places: ['places'],
  };
  const app = /^_th_world_(\w+)_v1$/.exec(logicalKey)?.[1] || '';
  if (arrays[app] && !object(value)) throw Error('应用资料必须是对象');
  if (object(value)) {
    for (const field of arrays[app] || []) {
      if (!(field in value)) continue;
      const list = value[field];
      if (!Array.isArray(list) || list.some(item => app === 'bili' && field === 'history' ? typeof item !== 'string' : !object(item))) throw Error(`${field} 必须是有效条目列表`);
    }
    if ('settings' in value && value.settings != null && !object(value.settings)) throw Error('settings 必须是对象');
    if (app === 'diary' && Array.isArray(value.entries)) {
      for (const entry of value.entries) {
        const item = entry as Record<string, unknown>;
        if (!['id', 'title', 'body', 'author'].every(field => typeof item[field] === 'string') || !Array.isArray(item.tags) || item.tags.some(tag => typeof tag !== 'string')) throw Error('日记条目缺少有效正文、作者或标签列表');
      }
    }
  }
  function visit(node: unknown, path: string, depth: number): void {
    if (depth > 80) throw Error('资料嵌套过深');
    if (Array.isArray(node)) { node.forEach((v, i) => visit(v, `${path}[${i}]`, depth + 1)); }
    else if (object(node)) {
      for (const [field, child] of Object.entries(node)) {
        if (arrays[app] && path === `${key}.settings` && field === 'worldbookEntryKeys' && (!Array.isArray(child) || child.some(v => typeof v !== 'string'))) throw Error(`${path}.${field} 必须是文本列表`);
        visit(child, `${path}.${field}`, depth + 1);
      }
    }
  }
  visit(value, key, 0);
}
function prepareWorldImport(data: Record<string, unknown>): WorldImportItem[] {
  const preserveKeys = (raw: string, beforeRaw: string | null): string => {
    try {
      const incoming = JSON.parse(raw);
      if (!Array.isArray(incoming)) return raw;
      const prevKeys = new Map<string, string>();
      for (const src of [beforeRaw, localStorage.getItem('_th_world_api_v1'), localStorage.getItem('_th_api_presets_v1')]) {
        if (!src) continue;
        try {
          const arr = JSON.parse(src);
          if (Array.isArray(arr)) for (const it of arr) if (it && typeof it === 'object' && typeof it.name === 'string' && typeof it.key === 'string' && it.key.trim() && !prevKeys.has(it.name)) prevKeys.set(it.name, it.key);
        } catch { /* ignore */ }
      }
      if (!prevKeys.size) return raw;
      return JSON.stringify(incoming.map((it: unknown) => {
        if (!it || typeof it !== 'object') return it;
        const r = it as Record<string, unknown>;
        const nm = typeof r.name === 'string' ? r.name : '';
        const ck = typeof r.key === 'string' ? r.key.trim() : '';
        return (!ck && nm && prevKeys.has(nm)) ? { ...r, key: prevKeys.get(nm)! } : r;
      }));
    } catch { return raw; }
  };
  const items = Object.entries(data).filter(([key]) => key.startsWith('_th_world_') || key.startsWith('_th_map_') || key.startsWith('_th_prompt_composer_v2_') || key === '_th_nsfw_toggle_scope_v1').map(([key, raw]) => {
    if (typeof raw !== 'string') throw Error(`${key} 必须是原始存储文本`);
    try { validateWorldImportValue(key, raw); } catch (error) { throw Error(`${key}：${error instanceof Error ? error.message : '资料格式不正确'}`, { cause: error }); }
    if (hasPendingWorldWrite(key)) throw Error(`${key} 有未保存修改，请先处理数据恢复`);
    const before = readImportTargetRaw(key);
    if (before === undefined) throw Error(`${key} 当前存储不可读`);
    const finalRaw = (key === '_th_world_api_v1' || key === '_th_api_presets_v1') ? preserveKeys(raw, before) : raw;
    return { key, raw: finalRaw, before };
  });
  if (!items.length) throw Error('文件没有可导入的套件资料');
  return items;
}
function commitWorldImport(items: WorldImportItem[]): { ok: boolean; count: number; message: string } {
  const attempted: WorldImportItem[] = [];
  try {
    if (items.some(item => hasPendingWorldWrite(item.key) || readImportTargetRaw(item.key) !== item.before)) throw Error('当前资料已变化，请重新选择文件后预览');
    for (const item of items) {
      attempted.push(item);
      if (!restoreWorldRaw(item.key, item.raw)) throw Error('存储写入或回读失败');
    }
    // 保持 _th_world_api_v1 与 _th_api_presets_v1 一致（若仅导入其中之一，则把已保留 Key 的副本同步到另一键）
    const worldApiItem = items.find(i => i.key === '_th_world_api_v1');
    const sharedApiItem = items.find(i => i.key === '_th_api_presets_v1');
    if (worldApiItem && !sharedApiItem) {
      try { restoreWorldRaw('_th_api_presets_v1', worldApiItem.raw); } catch { /* ignore */ }
    } else if (sharedApiItem && !worldApiItem) {
      try { restoreWorldRaw('_th_world_api_v1', sharedApiItem.raw); } catch { /* ignore */ }
    }
    return { ok: true, count: items.length, message: `已导入 ${items.length} 项，刷新各 app 生效` };
  } catch (error) {
    let restored = true;
    for (const item of attempted.reverse()) {
      try {
        const current = readImportTargetRaw(item.key);
        if (current !== item.raw && current !== item.before) { restored = false; continue; }
        if (!restoreWorldRaw(item.key, item.before)) restored = false;
      } catch { restored = false; }
    }
    return { ok: false, count: 0, message: `${error instanceof Error ? error.message : '导入失败'}；${restored ? '原资料已保留' : '部分恢复未确认，请保留备份并检查存储'}` };
  }
}
function importWorldData(): void {
  const doc = rootEl()?.ownerDocument || __doc;
  const inp = doc.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.style.position = 'fixed'; inp.style.left = '-9999px';
  inp.onchange = () => {
    const f = inp.files?.[0];
    try { inp.remove(); } catch (e) { void e; }
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const obj = JSON.parse(String(fr.result || '{}'));
        const data = obj?.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
          ? obj.data
          : (obj && obj._kind ? {} : obj);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          thToast('文件格式不正确：需要世界套件数据对象', 'error');
          return;
        }
        const items = prepareWorldImport(data);
        void thConfirm({ title: '导入套件数据', message: `已校验 ${items.length} 项资料，将覆盖对应套件数据。建议先导出备份。继续？`, danger: true, confirmText: '导入覆盖' }).then(ok => {
          if (!ok) return;
          const result = commitWorldImport(items);
          thToast(result.message, result.ok ? 'success' : 'error');
          render();
        });
      } catch (e) { thToast(`导入已取消：${e instanceof Error ? e.message : '文件解析失败'}；原资料未覆盖`, 'error'); }
    };
    fr.onerror = () => thToast('文件读取失败，原资料未覆盖', 'error');
    fr.readAsText(f);
  };
  doc.body.appendChild(inp);
  inp.click();
  setTimeout(() => { if (!inp.files?.length && inp.isConnected) { try { inp.remove(); } catch (e) { void e; } } }, 60_000);
}
function wipeAppData(ids: string[]): { cleared: number; failed: number; messages: string[] } {
  // 只清选中 app 的内容数据 key，保留接口/读取/提示词/通讯录等共享配置。
  let cleared = 0, failed = 0;
  const messages: string[] = [];
  const clearers: Record<string, () => unknown> = {
    wechat: () => { clearAllChats(); clearAllMoments(); }, forum: clearForum,
    call: clearCall, tangxin: () => { clearTangxin(); clearXmly(); }, bili: clearBili, red: clearRed,
    taobao: clearTaobao, meituan: () => { clearMeituan(); clearFanfan(); }, browser: clearBrowser, cal: clearCal, diary: clearDiary,
    wkb: () => { clearProducts(); clearCandidates(); }, evolution: () => { clearAllEvolution(); resetWorldState(); resetPlaces(); restoreWorldRaw('_th_world_ledger_v1', null); },
  };
  for (const id of ids) {
    const def = APP_DATA_KEYS.find(a => a.id === id);
    if (!def) continue;
    const snapshots = new Map<string, string | null>();
    try {
      for (const key of def.keys) {
        if (hasPendingWorldWrite(key)) throw Error('存在未保存草稿，请先恢复');
        const raw = readWorldRaw(key);
        if (raw === undefined) throw Error('当前聊天存储不可读');
        if (raw !== null) JSON.parse(raw);
        snapshots.set(key, raw);
      }
      if (clearers[id]) clearers[id]();
      else for (const key of def.keys) if (!restoreWorldRaw(key, null)) throw Error('删除未确认');
      for (const [key, raw] of snapshots) {
        if (hasPendingWorldWrite(key)) throw Error('写入未确认');
        const previous = raw ? JSON.parse(raw) : null;
        if (previous?.settings) {
          const curRaw = readWorldRaw(key);
          if (curRaw === undefined) throw Error('清理后回读失败');
          const current = JSON.parse(curRaw || '{}'); current.settings = previous.settings;
          if (!restoreWorldRaw(key, JSON.stringify(current))) throw Error('设置保留未确认');
        }
      }
      cleared++;
    } catch (error) {
      let restored = true;
      for (const [key, raw] of snapshots) if (!restoreWorldRaw(key, raw)) restored = false;
      failed++; messages.push(`${def.name}：${error instanceof Error ? error.message : '清理失败'}${restored ? '（原资料保留）' : '（恢复未确认）'}`);
    }
  }
  render();
  return { cleared, failed, messages };
}

// ==================== 入口 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-gear')} 设置`, phoneShellHtml({ rid: RID, appClass: 'th-settings' }), {
    maxWidth: SET_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
}
export function openSettingsApp(cat?: Cat): void {
  _cat = cat || 'api'; _contactEdit = null; _apiSel = getActiveWorldApiName(); _modelCache = [];
  openApp();
}

registerWorldApp({
  id: 'settings', name: '设置', icon: 'fa-gear',
  accent: 'linear-gradient(135deg,#64748b,#94a3b8)', order: 999, open: () => openSettingsApp(),
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_settings_app__ = { openSettingsApp };
  w.__th_open_world_settings__ = (cat?: Cat) => openSettingsApp(cat);
} catch (e) { void e; }

import { esc, escAttr, qs } from '../../lib/dom-utils';
import { getRoot, getTavernChatId } from '../../lib/tavern-api';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView, readWorldRaw, WORLD_LS_KEYS } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getWorldClock, readUnifiedWorldTime } from '../../lib/world/world-clock';
import { chatGenerate, readTavernFloors, parseLooseJson, getTavernFloorCount } from '../../lib/world/ai-chat';
import { thToast, thConfirm, thPrompt } from '../../lib/world/ui-kit';
import { registerPromptTemplate, getPromptText, setPromptOverride, resetPrompt, listPromptTemplates, isPromptOverridden } from '../../lib/world/world-prompts';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerApiPlan, planCount, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { buildEcoDirective, normEco, ecoValueText, ECO_SCALE_HINT } from '../../lib/world/eco-kit';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  promptWbBindHtml, bindPromptWbHost,
  bindAppMemPanel,
  aiPromptEditorHtml, bindAiPromptEditor,
  confirmPromptDraftDiscard,
} from './world-app-settings';
import { scaffoldViewHtml, scaffoldHandleNav, normalizeScaffoldCats, type ScaffoldCatDef } from './settings-scaffold';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable, buildInjectFromKeys } from '../../lib/world/worldbook';
import { openSessionMemory } from './memory-center';
import { getContacts } from '../../lib/world/contacts';
import {
  CAL_MEMO_TYPES, memoTypeLabel, memoTypeColor, memoTypeByLabel,
  getMemosByDate, getMemosOfMonth, getUpcomingMemos, getMemos,
  addMemo, addMemosBulk, updateMemo, deleteMemo, toggleDone, clearAll, holidayOf, pushCalendarEvent,
  getCalSettings, updateCalSettings,
} from '../../lib/world/cal-store';

const CAL_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-cal-app-root';
let _busy = false;

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }
function pad2(n: number): string { return n < 10 ? '0' + n : String(n); }
function dateKey(y: number, m: number, d: number): string {
  const yy = String(Math.max(1, Math.trunc(Number.isFinite(y) ? y : 1))).padStart(4, '0');
  return `${yy}-${pad2(m)}-${pad2(d)}`;
}

// __CAL_PROMPTS__

// ==================== 提示词 ====================
registerPromptTemplate({
  id: 'cal.jailbreak', appId: 'cal', appName: '日历', name: "应用边界（前置规则）",
  desc: "作用于日历全部生成：私人日程推演边界与输出格式。",
  vars: [],
  default: '日历与节庆规则：\n'
    + '- 严格依据当前剧情日期与设定推算时间线；待办属于未来计划而非已发生事实，不擅自改写剧情时钟。\n'
    + '- 待办直指具体对象、地点与未竟事项，严禁起床洗漱等流水账和健康作息建议；私密约定尺度跟随当前设置。\n'
    + '- 直接输出各模板要求的纯 JSON，无解释、无 Markdown 围栏。',
});

registerPromptTemplate({
  id: 'cal.schedule', appId: 'cal', appName: '日历', name: '智能日程规划',
  desc: '结合剧情与设定规划可写入日历的待办日程。',
  vars: [
    { key: 'storyTime', desc: '当前剧情时间 YYYY-MM-DD' },
    { key: 'existing', desc: '已有日程' },
    { key: 'worldBlock', desc: '世界信息与最近剧情' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'count', desc: '本轮最多规划几条' },
  ],
  default: '根据当前剧情与设定，为「我」规划至多 {{count}} 条确有剧情依据的新日程，宁缺毋滥。\n\n'
    + '当前剧情时间：{{storyTime}}\n\n已有日程：\n{{existing}}\n\n剧情与世界信息：\n{{worldBlock}}\n\n生态浓度：\n{{eco}}\n\n'
    + '待办类型仅限：' + CAL_MEMO_TYPES.map(t => t.label).join('、') + '。\n'
    + '规划原则：\n'
    + '1. 强剧情锚点：每条须源自剧情里的未竟约定、角色目标、到期账单或调查事项，严禁安排常规生理作息，除非剧情赋予其特殊意义。\n'
    + '2. 生日、纪念日与约局优先：明确日期的生辰纪念优先入历；人与人之间的赴约、密会、交易与同行用「约局」或「约会」，标题点明对象。\n'
    + '3. 时间与避重：基于剧情时间推算 YYYY-MM-DD 与 24 小时制 HH:mm，避免冲突，已有日程绝不重复。\n'
    + '4. 标题凝练：采用动作加对象或地点的极简短语，背景线索放入 note。\n'
    + '直接输出纯 JSON 数组：[{"date":"YYYY-MM-DD","time":"HH:mm","type":"中文类型","title":"具体事情","note":"备注"}]',
});

// __CAL_PROMPTS_2__
registerPromptTemplate({
  id: 'cal.festival', appId: 'cal', appName: '日历', name: '节日纪元提取',
  desc: '从设定资料提取世界专属历法、节庆、忌日与大典。',
  vars: [
    { key: 'storyTime', desc: '当前剧情时间 YYYY-MM-DD' },
    { key: 'worldBlock', desc: '世界信息与设定资料' },
    { key: 'count', desc: '本轮最多提取几个节日' },
  ],
  default: '依据下列设定资料与世界历法来源要求，整理至多 {{count}} 个该世界专属的全天节庆、祭典、节气、忌日或大典。\n\n'
    + '当前剧情时间：{{storyTime}}\n\n设定资料：\n{{worldBlock}}\n\n'
    + '非现代世界观明确使用时，绝不硬套现实地球节日。将每个节日落到当前剧情时间起未来一年内最近的 YYYY-MM-DD 日期，全天事件不设时刻。\n'
    + 'desc 用老历官口吻一句写透这天人们做什么、忌讳什么以及对局势或人情的意味，严禁百科词条腔和「是一个重要节日」式空话；各节日性质、气氛与句式彼此拉开差异。\n'
    + '直接输出纯 JSON 数组：[{"date":"YYYY-MM-DD","title":"节日名","desc":"习俗、禁忌与意味"}]',
});

registerApiPlan({
  appId: 'cal', appName: '日历',
  features: [
    { id: 'schedule', name: '智能日程规划', desc: '按剧情生成待办日程（核心）', defaultOn: true, standalone: true },
    { id: 'festival', name: '节日纪元', desc: '从绑定世界书提取这个世界的节庆历法', defaultOn: true, standalone: true },
    { id: 'syncWb', name: '同步到世界书', desc: '把规划的日程写进角色卡主世界书，正文可读', defaultOn: false, standalone: false },
  ],
  counts: [
    { key: 'scheduleCount', name: '单次规划条数', desc: '一次最多生成几条日程', def: 8, min: 3, max: 20 },
    { key: 'festivalCount', name: '节日提取数', desc: '一次最多提取几个节日', def: 8, min: 2, max: 20 },
  ],
});

// 注入片段：玩家可选把日历内容注入正文/世界书（默认全关，封套包裹）。
registerInjectPlan({
  appId: 'cal', appName: '日历',
  wbGate: () => getCalSettings().syncEnabled === true,   // 世界书注入总闸（=设置里「启用同步」，默认关）
  segments: [
    {
      id: 'upcoming', name: '即将到来的日程/约局', kind: 'fact',
      desc: '把从此刻起未来的待办、约局、约会注入正文，让剧情知道「我」接下来有哪些安排与约定。',
      module: '约局/日程',
      what: '未来一段时间内尚未完成的待办、约局与日程安排。',
      guide: '临近时间点可由相关角色主动提起、催促或赴约，不逐条复述清单。',
      scope: {
        label: '只注入这些日程',
        list: () => getUpcomingMemos(storyToday().raw, 12).filter(m => !m.done)
          .slice(0, 20).map(m => ({ id: m.id, label: `${m.dateKey}${m.time ? ' ' + m.time : ''} ${m.title}` })),
      },
      build: (scopeIds) => {
        const today = storyToday();
        let list = getUpcomingMemos(today.raw, 12).filter(m => !m.done);
        if (Array.isArray(scopeIds)) list = list.filter(m => scopeIds.includes(m.id));
        if (!list.length) return null;
        const body = list.map(m => {
          const src = m.sourceLabel ? `（来源：${m.sourceLabel}）` : '';
          return `${m.dateKey}${m.time ? ' ' + m.time : ''} [${memoTypeLabel(m.type)}] ${m.title}${m.note ? '——' + m.note : ''}${src}`;
        }).join('\n');
        return { body, meta: { 起始: today.raw, 条数: String(list.length) } };
      },
    },
    {
      id: 'festival', name: '节日纪元', kind: 'state',
      desc: '把本世界历法里即将到来的节庆/纪元/祭典注入正文，作为时间氛围与世界设定的背景。',
      module: '节日纪元',
      what: '世界历法中即将到来的节庆、纪元与祭典。',
      guide: '临近时在街景、人物言行与氛围中自然渗出节庆色彩与忌讳。',
      build: () => {
        const today = storyToday();
        const fests = getUpcomingMemos(today.raw, 200).filter(m => m.type === 'festival')
          .sort((a, b) => a.dateKey.localeCompare(b.dateKey)).slice(0, 8);
        if (!fests.length) return null;
        const body = fests.map(m => `${m.dateKey} ${m.title}${m.note ? '——' + m.note : ''}`).join('\n');
        return { body, meta: { 起始: today.raw, 个数: String(fests.length) } };
      },
    },
    {
      id: 'tryst', name: '约局/约会', kind: 'state',
      desc: '把未来的约局、约会、密会等人与人之间的约定注入正文，让剧情记得「我」答应过谁、要赴哪些约。',
      module: '约局提醒',
      what: '已定下但尚未赴约的私人约局、约会或密会。',
      guide: '相关知情角色记得此约，临近时可主动确认或现身推进会面。',
      build: () => {
        const today = storyToday();
        const list = getUpcomingMemos(today.raw, 200)
          .filter(m => !m.done && (m.type === 'tryst' || m.type === 'date'))
          .slice(0, 10);
        if (!list.length) return null;
        const body = list.map(m => `${m.dateKey}${m.time ? ' ' + m.time : ''} ${m.title}${m.note ? '——' + m.note : ''}`).join('\n');
        return { body, meta: { 起始: today.raw, 条数: String(list.length) } };
      },
    },
    {
      id: 'recent', name: '最近纪事', kind: 'fact',
      desc: '把本月日历里已记录的日程纪事注入正文，作为这段时间发生过/安排过的事务回顾。',
      module: '纪事流',
      what: '本月日历中已登记的事务与纪事回顾。',
      guide: '作既成时间线背景保持连贯，不重复当作新任务推进。',
      build: () => {
        const today = storyToday();
        const list = getMemosOfMonth(today.y, today.m).slice(0, 12);
        if (!list.length) return null;
        const body = list.map(m => `${m.dateKey}${m.time ? ' ' + m.time : ''} [${memoTypeLabel(m.type)}] ${m.title}`).join('\n');
        return { body, meta: { 月份: `${today.y}-${pad2(today.m)}`, 条数: String(list.length) } };
      },
    },
  ],
});

function calJailbreak(): string { return (getPromptText('cal.jailbreak') || '').trim(); }
function ecoDirective(): string {
  const s = getCalSettings();
  return buildEcoDirective([
    {
      label: '色情度', value: s.ecoErotic ?? 25, fallback: 25,
      levels: [
        '以正经事务为主，不排露骨或越界私密约定',
        '正经事务为主，偶有克制的暧昧约会',
        '正经事务与私密亲密约会掺半，约局意图明确',
        '私密越界约会与亲密计划频繁排期，标题直白点明性质',
        '日程被大量高浓度私密亲密约定占据，每日多档密会排期且备注直白浓烈',
      ],
    },
    {
      label: '肉欲度', value: s.ecoCarnal ?? 25, fallback: 25,
      levels: [
        '约局备注克制朴素，少感官诱惑描写',
        '偶有轻微肉感与氛围撩拨',
        '约局与密会备注带有明显体态与情欲撩拨感',
        '备注中密集铺陈身体诱惑与情欲张力细节',
        '每条约局都被浓烈媚态、身体张力与情欲渴求浸透',
      ],
    },
    {
      label: '日常度', value: s.ecoDaily ?? 55, fallback: 55,
      levels: [
        '几乎不排生活琐事，聚焦推进剧情的关键节点与大事',
        '关键剧情节点为主，偶穿插少量日常安排',
        '关键事件与采买、约饭、闲谈等生活日常均衡交替',
        '日常事务占优，起居作息、采购与社交琐事排得较密',
        '生活烟火气拉满，晨起到入睡的吃穿用度、采买保养与走动占绝大多数',
      ],
    },
  ]);
}

function matchesBirthday(birthday: string | undefined, mo: number, dy: number): boolean {
  if (!birthday) return false;
  const s = String(birthday).trim();
  const mm = String(mo).padStart(2, '0');
  const dd = String(dy).padStart(2, '0');
  const dashRe = new RegExp(`(?:^|[^\\d])0?${mo}[-/.]0?${dy}(?:$|[^\\d])`);
  const cnRe = new RegExp(`(?:^|[^\\d])0?${mo}月0?${dy}[日号]?(?:$|[^\\d])`);
  return dashRe.test(s) || cnRe.test(s) || s === `${mm}-${dd}`;
}

function dayFestAndBirthday(mo: number, dy: number, ms: ReturnType<typeof getMemosByDate>): { fest: string; bday: string } {
  const npcContacts = getContacts().filter(c => !c.isUser && c.birthday);
  const bdayHit = npcContacts.find(c => matchesBirthday(c.birthday, mo, dy));
  const bday = bdayHit ? `🎂${bdayHit.name}生日` : '';
  const wbFest = ms.find(m => m.type === 'festival')?.title || '';
  const festivalFromWb = getCalSettings().festivalFromWb;
  const fest = festivalFromWb ? (wbFest || bday) : (wbFest || bday || holidayOf(mo, dy) || '');
  return { fest, bday };
}

// __CAL_STATE__

// ==================== 状态机（三栏 master-detail） ====================
type ViewState =
  | { name: 'month' }       // 月历
  | { name: 'week' }        // 周视图
  | { name: 'stream' }      // 纪事流（时间线）
  | { name: 'tryst' }       // 约局提醒聚合
  | { name: 'festival' }    // 节日纪元
  | { name: 'settings' };
type SheetState = { kind: 'add'; mode?: 'edit' | 'copy'; memoId?: string; before?: ReturnType<typeof getMemos>[number]; chatId?: string };

const _now = new Date();
let _year = _now.getFullYear();
let _month = _now.getMonth() + 1;            // 1-12
let _selDate = dateKey(_year, _month, _now.getDate());
let _view: ViewState = { name: 'month' };
let _sheet: SheetState | null = null;
let _setCat = 'context';
let _promptEditId: string | null = null;
let _lastAutoInterval = 20;   // 开关 ON 时回填的最近非零楼数（默认 20）
let _typeFilter = '';         // 类型筛选（空=全部）
let _calQ = '';               // 日程搜索词

function storyToday(): { y: number; m: number; d: number; raw: string } {
  try {
    const u = readUnifiedWorldTime();
    const mm = String(u.date || '').match(/(\d{1,4})\D+(\d{1,2})\D+(\d{1,2})/);
    if (mm) return { y: Number(mm[1]), m: Number(mm[2]), d: Number(mm[3]), raw: dateKey(Number(mm[1]), Number(mm[2]), Number(mm[3])) };
    const clk = getWorldClock();
    if (clk.initialized) return { y: clk.year, m: clk.month, d: clk.day, raw: dateKey(clk.year, clk.month, clk.day) };
  } catch (e) { void e; }
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const w = (data && typeof data === 'object') ? (data['世界信息'] || {}) : {};
    const rawD = Array.isArray(w?.['日期']) ? w['日期'][0] : w?.['日期'];
    const ds = String(rawD || '');
    const mm = ds.match(/(\d{3,4})\D+(\d{1,2})\D+(\d{1,2})/);
    if (mm) return { y: Number(mm[1]), m: Number(mm[2]), d: Number(mm[3]), raw: `${mm[1]}-${pad2(Number(mm[2]))}-${pad2(Number(mm[3]))}` };
  } catch (e) { void e; }
  const n = new Date();
  return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate(), raw: dateKey(n.getFullYear(), n.getMonth() + 1, n.getDate()) };
}
function worldNow(): { date?: string; time?: string; weather?: string } {
  try {
    const u = readUnifiedWorldTime();
    return { date: u.date || undefined, time: u.time || undefined, weather: u.weather || undefined };
  } catch (e) { void e; return {}; }
}
function worldInfoBlock(): string {
  const s = getCalSettings();
  let block = '';
  const wn = worldNow();
  const parts = [wn.date, wn.time, wn.weather].filter(Boolean);
  if (parts.length) block += '【世界此刻】' + parts.join(' · ') + '\n';
  if (s.useFloors) { const fl = readTavernFloors(s.floorCount); if (fl) block += '【最近剧情】\n' + fl; }
  return block.trim() || '（无明确剧情信息，请基于背景设定合理规划。）';
}
// 取勾选的世界书条目文本，直接拼进 system（generateRaw 只走 ordered_prompts，
//   深度 injectPrompts 无 chat_history 锚点会丢失，故改为字符串拼接）。
async function buildCalWbInject(): Promise<string> {
  const s = getCalSettings();
  if (!s.worldbookEntryKeys.length) return '';
  try { const text = await buildInjectFromKeys(s.worldbookEntryKeys); return text ? `\n\n【本作背景设定，供参考界定，勿逐字复述】\n${text.trim()}` : ''; } catch (e) { void e; return ''; }
}
function weekDays(): { y: number; m: number; d: number; dk: string }[] {
  const base = new Date(_selDate + 'T00:00:00');
  const weekStart = getCalSettings().weekStart === 1 ? 1 : 0;
  const off = (base.getDay() - weekStart + 7) % 7;
  const start = new Date(base); start.setDate(base.getDate() - off);
  const out: { y: number; m: number; d: number; dk: string }[] = [];
  for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(start.getDate() + i); out.push({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), dk: dateKey(d.getFullYear(), d.getMonth() + 1, d.getDate()) }); }
  return out;
}
function weekdayName(dk: string): string {
  const wk = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return wk[new Date(dk + 'T00:00:00').getDay()] || '';
}

// __CAL_VIEWS__

// ---- 左侧导航 ----
function sidebarHtml(): string {
  const today = storyToday();
  const trystN = getUpcomingMemos(today.raw, 200).filter(m => (m.type === 'tryst' || m.type === 'date' || m.source === 'external') && !m.done).length;
  const nav = (name: string, icon: string, label: string, on: boolean, badge = 0) =>
    `<button class="thw-nav${on ? ' thw-nav-on' : ''}" data-cal-go="${name}" type="button">
      <span class="thw-nav-ico">${iconHtml(icon)}</span><span class="thw-nav-lbl">${label}</span>
      ${badge > 0 ? `<span class="thw-nav-badge">${badge > 99 ? '99+' : badge}</span>` : ''}
    </button>`;
  return `<div class="thw-sidebar">
    <div class="thw-sidebar-brand">${iconHtml('fa-calendar-days')} 日历</div>
    <nav class="thw-nav-list">
      ${nav('month', 'fa-calendar', '月历', _view.name === 'month')}
      ${nav('week', 'fa-calendar-day', '周视图', _view.name === 'week')}
      ${nav('stream', 'fa-list', '纪事流', _view.name === 'stream')}
      ${nav('tryst', 'fa-calendar-clock', '约局提醒', _view.name === 'tryst', trystN)}
      ${nav('festival', 'fa-gift', '节日纪元', _view.name === 'festival')}
      ${nav('settings', 'fa-gear', '设置', _view.name === 'settings')}
    </nav>
    <button class="thw-btn-primary thw-fab" data-cal-add type="button">${iconHtml('fa-plus')} 记一笔</button>
  </div>`;
}

function memoMatchesFilter(m: ReturnType<typeof getMemos>[number]): boolean {
  if (_typeFilter && m.type !== _typeFilter) return false;
  const q = _calQ.trim().toLowerCase();
  if (q && !(m.title.toLowerCase().includes(q) || (m.note || '').toLowerCase().includes(q) || memoTypeLabel(m.type).toLowerCase().includes(q))) return false;
  return true;
}

function dueTodayBannerHtml(): string {
  const today = storyToday();
  const due = getMemosByDate(today.raw).filter(m => !m.done);
  if (!due.length) return '';
  const preview = due.slice(0, 3).map(m => `${m.time ? m.time + ' ' : ''}${m.title}`).join(' · ');
  return `<div class="thw-cal-duebanner" style="display:flex;align-items:center;gap:8px;padding:8px 12px;margin-bottom:10px;border-radius:10px;background:rgba(244,63,94,.08);border:1px solid rgba(244,63,94,.22);font-size:12.5px">
    <span style="color:#e11d48;font-weight:700">${iconHtml('fa-bell')} 今日待办 (${due.length})</span>
    <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.85">${esc(preview)}${due.length > 3 ? '…' : ''}</span>
    <button class="thw-btn thw-btn-mini" data-cal-today type="button">定位今天</button>
  </div>`;
}

function calFilterBarHtml(): string {
  const quickTypes = ['', 'tryst', 'date', 'birthday', 'anniversary', 'festival', 'world', 'work', 'daily'];
  const chips = quickTypes.map(id => {
    const label = id ? memoTypeLabel(id) : '全部';
    return `<button class="thw-chip${_typeFilter === id ? ' on' : ''}" data-cal-typefilter="${escAttr(id)}" type="button">${esc(label)}</button>`;
  }).join('');
  return `<div class="thw-cal-filterbar" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px">
    <input type="text" class="thw-input thw-cal-q" value="${escAttr(_calQ)}" placeholder="搜日程标题 / 备注…" style="width:160px;height:28px;font-size:12px">
    ${chips}
  </div>`;
}

// 按日期分组的日程表。每桶的排序必须与 getMemosByDate 一致（按 time 升序）——
// dotsFor 的「取前 4 色」依赖这个顺序。
type MemoBuckets = Map<string, ReturnType<typeof getMemos>>;
function memoBuckets(applyFilter = false): MemoBuckets {
  const by: MemoBuckets = new Map();
  for (const m of getMemos()) {
    if (applyFilter && !memoMatchesFilter(m)) continue;
    const b = by.get(m.dateKey);
    if (b) b.push(m); else by.set(m.dateKey, [m]);
    if (m.repeatYearly) {
      const yDk = `${_year}-${m.dateKey.slice(5)}`;
      if (yDk !== m.dateKey) {
        const yb = by.get(yDk);
        if (yb) yb.push(m); else by.set(yDk, [m]);
      }
    }
  }
  for (const b of by.values()) b.sort((a, c) => (a.time || '').localeCompare(c.time || ''));
  return by;
}

// 当日彩点：取该日全部日程的类型色（去重，最多 4 个）
function dotsFor(ms: ReturnType<typeof getMemos>): string {
  if (!ms.length) return '';
  const colors = [...new Set(ms.map(m => memoTypeColor(m.type)))].slice(0, 4);
  return `<span class="thw-cal-dots">${colors.map(c => `<i class="thw-cal-dot thw-cal-c-${esc(c)}"></i>`).join('')}</span>`;
}

// ---- 中列：月历 ----
function monthGrid(): string {
  const buckets = memoBuckets(true);
  const weekStart = getCalSettings().weekStart === 1 ? 1 : 0;
  const first = new Date(_year, _month - 1, 1);
  const rawW = first.getDay();
  const startW = (rawW - weekStart + 7) % 7;
  const days = new Date(_year, _month, 0).getDate();
  const today = storyToday();
  const cells: string[] = [];
  const wkBase = ['日', '一', '二', '三', '四', '五', '六'];
  const wk = weekStart === 1 ? [...wkBase.slice(1), wkBase[0]] : wkBase;
  for (const w of wk) cells.push(`<div class="thw-cal-wk">${w}</div>`);
  for (let i = 0; i < startW; i++) cells.push('<div class="thw-cal-cell is-empty"></div>');
  const npcContacts = getContacts().filter(c => !c.isUser && c.birthday);
  const festivalFromWb = getCalSettings().festivalFromWb;
  for (let d = 1; d <= days; d++) {
    const dk = dateKey(_year, _month, d);
    const isToday = today.y === _year && today.m === _month && today.d === d;
    const isSel = dk === _selDate;
    const ms = buckets.get(dk) || [];
    const bdayHit = npcContacts.find(c => matchesBirthday(c.birthday, _month, d));
    const wbFest = ms.find(m => m.type === 'festival')?.title || (bdayHit ? `🎂${bdayHit.name}生日` : '');
    const hol = festivalFromWb ? wbFest : (wbFest || holidayOf(_month, d));
    const n = ms.length;
    cells.push(`<button class="thw-cal-cell${isToday ? ' is-today' : ''}${isSel ? ' is-sel' : ''}" data-cal-day="${dk}" type="button">
      <span class="thw-cal-dnum">${d}</span>
      ${hol ? `<span class="thw-cal-hol">${esc(hol)}</span>` : ''}
      ${dotsFor(ms)}
      ${n > 1 ? `<span class="thw-cal-cnt">${n}</span>` : ''}
    </button>`);
  }
  return `<div class="thw-content">
    <div class="thw-topbar">
      <button class="thw-iconbtn" data-cal-prev type="button">${iconHtml('fa-chevron-left')}</button>
      <span class="thw-cal-title">${_year} 年 ${_month} 月</span>
      <button class="thw-iconbtn" data-cal-next type="button">${iconHtml('fa-chevron-right')}</button>
      <button class="thw-btn thw-btn-mini" data-cal-today type="button">${iconHtml('fa-location-crosshairs')} 今天</button>
      <span class="thw-topbar-spacer"></span>
      <button class="thw-btn-primary thw-btn-mini" data-cal-plan type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-wand-magic-sparkles')} AI 规划</button>
    </div>
    <div class="thw-content-pad">${dueTodayBannerHtml()}${calFilterBarHtml()}<div class="thw-cal-grid">${cells.join('')}</div></div>
  </div>`;
}

// ---- 中列：周视图 ----
function weekView(): string {
  const days = weekDays();
  const today = storyToday();
  const buckets = memoBuckets();
  const cols = days.map(dd => {
    const ms = buckets.get(dd.dk) || [];
    const isToday = today.raw === dd.dk;
    const isSel = dd.dk === _selDate;
    const items = ms.length
      ? ms.map(m => `<button class="thw-cal-wk-item thw-cal-c-bd-${esc(memoTypeColor(m.type))}${m.done ? ' is-done' : ''}" data-cal-day="${dd.dk}" type="button">
          ${m.time ? `<b>${esc(m.time)}</b> ` : ''}${esc(m.title)}</button>`).join('')
      : `<div class="thw-cal-wk-empty">—</div>`;
    return `<div class="thw-cal-wk-col${isToday ? ' is-today' : ''}${isSel ? ' is-sel' : ''}">
      <button class="thw-cal-wk-head" data-cal-day="${dd.dk}" type="button"><span class="thw-cal-wk-dow">${weekdayName(dd.dk)}</span><span class="thw-cal-wk-dnum">${dd.d}</span></button>
      <div class="thw-cal-wk-body">${items}</div>
    </div>`;
  }).join('');
  return `<div class="thw-content">
    <div class="thw-topbar">
      <button class="thw-iconbtn" data-cal-week-prev type="button">${iconHtml('fa-chevron-left')}</button>
      <span class="thw-cal-title">${days[0].m}月${days[0].d}日 — ${days[6].m}月${days[6].d}日</span>
      <button class="thw-iconbtn" data-cal-week-next type="button">${iconHtml('fa-chevron-right')}</button>
      <button class="thw-btn thw-btn-mini" data-cal-today type="button">${iconHtml('fa-location-crosshairs')} 本周</button>
      <span class="thw-topbar-spacer"></span>
      <button class="thw-btn-primary thw-btn-mini" data-cal-plan type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-wand-magic-sparkles')} AI 规划</button>
    </div>
    <div class="thw-content-pad"><div class="thw-cal-week">${cols}</div></div>
  </div>`;
}

// __CAL_VIEWS2__

function emptyBlock(sub: string): string {
  return `<div class="thw-empty">${iconHtml('fa-calendar-days')}<div class="thw-empty-t">这里还是空的</div><div class="thw-empty-d">${esc(sub)}</div></div>`;
}
function memoRow(m: ReturnType<typeof getMemosByDate>[number], showDate = false): string {
  const src = m.sourceLabel ? `<span class="thw-cal-src">${iconHtml('fa-share-nodes')} ${esc(m.sourceLabel)}</span>` : '';
  return `<div class="thw-cal-row thw-cal-c-bd-${esc(memoTypeColor(m.type))}${m.done ? ' is-done' : ''}" data-cal-memo="${escAttr(m.id)}">
    <button class="thw-cal-row-chk" data-cal-toggle="${escAttr(m.id)}" type="button">${iconHtml(m.done ? 'fa-circle-check' : 'fa-circle')}</button>
    <div class="thw-cal-row-mid">
      <div class="thw-cal-row-top">
        <span class="thw-cal-row-tag thw-cal-c-${esc(memoTypeColor(m.type))}">${esc(memoTypeLabel(m.type))}</span>
        ${m.repeatYearly ? '<span class="thw-tag" style="font-size:10px;padding:1px 5px">每年</span>' : ''}
        <span class="thw-cal-row-title">${esc(m.title)}</span>
      </div>
      <div class="thw-cal-row-sub">${showDate ? `<span>${iconHtml('fa-calendar')} ${esc(m.dateKey)}</span>` : ''}${m.time ? `<span>${iconHtml('fa-clock')} ${esc(m.time)}</span>` : ''}${src}</div>
      ${m.note ? `<div class="thw-cal-row-note">${esc(m.note)}</div>` : ''}
    </div>
    <button class="thw-iconbtn" data-cal-edit="${escAttr(m.id)}" title="编辑日程" type="button">${iconHtml('fa-pen')}</button>
    <button class="thw-iconbtn" data-cal-copy="${escAttr(m.id)}" title="复制到另一日" type="button">${iconHtml('fa-copy')}</button>
    <button class="thw-iconbtn" data-cal-inject="${escAttr(m.id)}" title="带回主聊">${iconHtml('fa-syringe')}</button>
    <button class="thw-iconbtn thw-iconbtn-danger" data-cal-del="${escAttr(m.id)}" title="删除">${iconHtml('fa-trash')}</button>
  </div>`;
}

// ---- 中列：纪事流（按月分组的时间线）----
function streamView(): string {
  const list = getMemosOfMonth(_year, _month).filter(memoMatchesFilter);
  const groups: Record<string, typeof list> = {};
  for (const m of list) (groups[m.dateKey] ||= []).push(m);
  const today = storyToday();
  const body = list.length
    ? Object.keys(groups).sort().map(dk => {
      const isToday = dk === today.raw;
      const mo = Number(dk.slice(5, 7)); const dy = Number(dk.slice(8));
      const { fest } = dayFestAndBirthday(mo, dy, groups[dk]);
      return `<div class="thw-cal-stream-day">
        <div class="thw-cal-stream-date${isToday ? ' is-today' : ''}"><b>${dk.slice(8)}</b><span>${weekdayName(dk)}${fest ? ' · ' + esc(fest) : ''}</span></div>
        <div class="thw-cal-stream-items">${groups[dk].map(m => memoRow(m)).join('')}</div>
      </div>`;
    }).join('')
    : emptyBlock('这个月还没有日程。回月历点「AI 规划」，让系统按剧情排一批。');
  return `<div class="thw-content">
    <div class="thw-topbar">
      <button class="thw-iconbtn" data-cal-prev type="button">${iconHtml('fa-chevron-left')}</button>
      <span class="thw-cal-title">${_year} 年 ${_month} 月 · 纪事</span>
      <button class="thw-iconbtn" data-cal-next type="button">${iconHtml('fa-chevron-right')}</button>
      <span class="thw-topbar-spacer"></span>
      <button class="thw-btn-primary thw-btn-mini" data-cal-plan type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-wand-magic-sparkles')} AI 规划</button>
    </div>
    <div class="thw-content-pad thw-cal-stream">${dueTodayBannerHtml()}${calFilterBarHtml()}${body}</div>
  </div>`;
}

// ---- 中列：约局提醒聚合 ----
function trystView(): string {
  const today = storyToday();
  const list = getUpcomingMemos(today.raw, 200).filter(m => m.type === 'tryst' || m.type === 'date' || m.source === 'external' || m.sourceApp);
  const body = list.length
    ? list.map(m => memoRow(m, true)).join('')
    : emptyBlock('暂无约局。微信约定、小红书商单、论坛活动等会自动汇聚到这里；也可点「记一笔」手动加一个约局。');
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-calendar-clock')} 约局提醒（未来）</span>
      <span class="thw-topbar-spacer"></span><span class="thw-cal-subnote">${list.length} 个约定 · 其它 app 推来的约局会自动汇聚</span></div>
    <div class="thw-content-pad thw-cal-rows">${body}</div>
  </div>`;
}

// ---- 中列：节日纪元 ----
function festivalView(): string {
  const fests = getUpcomingMemos('0000-00-00', 400).filter(m => m.type === 'festival').sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const body = fests.length
    ? fests.map(m => `<div class="thw-cal-fest thw-card">
        <div class="thw-cal-fest-date"><b>${m.dateKey.slice(5).replace('-', '/')}</b><span>${weekdayName(m.dateKey)}</span></div>
        <div class="thw-cal-fest-mid"><div class="thw-cal-fest-name">${iconHtml('fa-gift')} ${esc(m.title)}</div>${m.note ? `<div class="thw-cal-fest-desc">${esc(m.note)}</div>` : ''}</div>
        <button class="thw-iconbtn thw-iconbtn-danger" data-cal-del="${escAttr(m.id)}" title="删除">${iconHtml('fa-trash')}</button>
      </div>`).join('')
    : emptyBlock('还没有这个世界的节日。点「提取节日」，让历官从绑定世界书里把这个世界专属的节庆/纪元/祭典翻出来。');
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-gift')} 节日纪元（本世界历法）</span>
      <span class="thw-topbar-spacer"></span>
      <button class="thw-btn thw-btn-mini" data-cal-fest-add type="button" title="手动新增一个节日">${iconHtml('fa-plus')} 手动新增</button>
      <button class="thw-btn-primary thw-btn-mini" data-cal-fest-gen type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml('fa-wand-magic-sparkles')} 提取节日</button></div>
    <div class="thw-content-pad thw-cal-fests">${body}</div>
  </div>`;
}

// __CAL_INSPECTOR__

// 风格化黄历：由日期确定性推出干支/宜忌（同一天恒定），纯展示氛围，不参与推演日期。
const _GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const _ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const _YI_POOL = ['会友', '祈福', '修行', '沐浴', '出行', '纳采', '开市', '立约', '习艺', '宴饮', '赏花', '静养', '整妆', '入学'];
const _JI_POOL = ['争讼', '动土', '远行', '嫁娶', '安床', '闭关', '破土', '赊贷', '口舌', '熬夜', '独处'];
function huangliOf(dateKey: string): { ganzhi: string; yi: string[]; ji: string[] } {
  let h = 0; for (let i = 0; i < dateKey.length; i++) h = (h * 31 + dateKey.charCodeAt(i)) >>> 0;
  const ganzhi = _GAN[h % 10] + _ZHI[h % 12] + '日';
  const pick = (pool: string[], seed: number, n: number) => {
    const out: string[] = []; let s = (h ^ (seed * 2654435761)) >>> 0;
    const avail = pool.slice();
    for (let i = 0; i < n && avail.length; i++) { s = (s * 1103515245 + 12345) >>> 0; out.push(avail.splice(s % avail.length, 1)[0]); }
    return out;
  };
  return { ganzhi, yi: pick(_YI_POOL, 7, 3), ji: pick(_JI_POOL, 13, 2) };
}

function dayInspector(): string {
  const ms = getMemosByDate(_selDate);
  const today = storyToday();
  const isToday = _selDate === today.raw;
  const wn = worldNow();
  const mo = Number(_selDate.slice(5, 7)); const dy = Number(_selDate.slice(8));
  const { fest: hol, bday } = dayFestAndBirthday(mo, dy, ms);
  const hl = huangliOf(_selDate);
  const fest = ms.find(m => m.type === 'festival');
  const list = ms.length
    ? ms.map(m => memoRow(m)).join('')
    : `<div class="thw-cal-insp-empty">这天还没有安排。<br>点「记一笔」手动加，或「补全今日」让 AI 按剧情排。</div>`;
  const metaBits = [
    isToday && wn.weather ? `${iconHtml('fa-cloud-sun')} ${esc(wn.weather)}` : '',
    isToday && wn.time ? `${iconHtml('fa-clock')} ${esc(wn.time)}` : '',
    hol ? `${iconHtml('fa-gift')} ${esc(hol)}` : '',
    bday && bday !== hol ? `${iconHtml('fa-cake-candles')} ${esc(bday)}` : '',
  ].filter(Boolean).join(' · ');
  return `<div class="thw-inspector thw-cal-insp">
    <div class="thw-inspector-head"><span class="thw-inspector-title">${iconHtml('fa-calendar-day')} 当日</span>${isToday ? '<span class="thw-tag">今天</span>' : ''}</div>
    <div class="thw-cal-insp-datehd">
      <div class="thw-cal-insp-big">${dy}</div>
      <div class="thw-cal-insp-ym">${_selDate.slice(0, 7).replace('-', ' 年 ')} 月<br><span>${weekdayName(_selDate)}</span></div>
    </div>
    ${metaBits ? `<div class="thw-cal-insp-meta">${metaBits}</div>` : ''}
    <div class="thw-cal-insp-huangli">
      <div class="thw-cal-hl-gz">${iconHtml('fa-feather')} ${esc(hl.ganzhi)}</div>
      <div class="thw-cal-hl-yj"><span class="thw-cal-hl-yi">宜</span> ${hl.yi.map(esc).join(' ')}</div>
      <div class="thw-cal-hl-yj"><span class="thw-cal-hl-ji">忌</span> ${hl.ji.map(esc).join(' ')}</div>
    </div>
    ${fest ? `<div class="thw-cal-insp-fest">${iconHtml('fa-gift')} <b>${esc(fest.title)}</b>${fest.note ? `<div>${esc(fest.note)}</div>` : ''}</div>` : ''}
    <div class="thw-cal-insp-list">${list}</div>
    <div class="thw-cal-insp-acts">
      <button class="thw-btn thw-btn-mini" data-cal-add type="button">${iconHtml('fa-plus')} 记一笔</button>
      <button class="thw-btn thw-btn-mini" data-cal-fillday type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-wand-magic-sparkles')} 补全今日</button>
      <button class="thw-btn thw-btn-mini" data-cal-todiary type="button">${iconHtml('fa-book')} 生成今日日记</button>
    </div>
  </div>`;
}

// __CAL_SETTINGS__

const SET_CATS: ScaffoldCatDef[] = [
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  'auto',
  { id: 'cal', icon: 'fa-calendar-days', label: '日历专属' },
  'prompts',
  'api',
  'eco',
  { id: 'data', canon: 'data' },
];
function sliderRow(label: string, hint: string, cls: string, val: number): string {
  const v = normEco(val);
  return `<div class="thw-field"><div class="thw-flabel">${label} <span class="thw-cal-eco-val" data-eco-for="${cls}">${ecoValueText(v)}</span><small>${hint}</small></div>
    <input type="range" min="0" max="100" step="5" class="thw-range ${cls}" value="${v}"></div>`;
}
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
function settingsHtml(): string {
  return scaffoldViewHtml({
    attrPrefix: 'cal', title: '日历设置', titleIcon: 'fa-gear',
    cats: normalizeScaffoldCats(SET_CATS), active: _setCat,
    detailHtml: settingsDetailHtml(), rootClass: 'thw-cal-settings',
  });
}
function settingsDetailHtml(): string {
  const s = getCalSettings();
  if (_setCat === 'context') {
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</span></div>
      ${switchRow('参考最近正文', 'AI 规划/补全时读取最近几楼酒馆正文，更贴合当前剧情', 'thw-cal-cfg-floors', s.useFloors)}
      <div class="thw-field"><div class="thw-flabel">读取楼层数<small>参考最近几楼正文</small></div>
        <input type="number" min="0" max="40" class="thw-input thw-cal-cfg-floorcount" value="${s.floorCount}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（条目 → 日历）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（规划/提取节日时作为上下文注入），可跨多本书混选。节日纪元正是从这里读取这个世界的历法。' : '当前环境无世界书接口。'}</div>
      <div class="thw-cal-wbpick" data-cal-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>
      ${switchRow('启用同步', '总开关：关闭后任何「同步到世界书」都不会发生', 'thw-cal-cfg-sync', s.syncEnabled)}
      ${injectPlanPanelHtml('cal')}
    </div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么、各自批量额度，省 token。</div>
      ${apiPlanPanelHtml('cal')}
    </div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('cal');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-cal-pl-row" data-cal-pl-edit="${escAttr(t.id)}" type="button">
      <span class="thw-cal-pl-mid"><span class="thw-cal-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-cal-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-cal-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项 · 破限词已置顶，点开就地编辑。提示词已通用化读绑定世界书，改设定不改 prompt。</div>
      ${rows}</div>`;
  }
  if (_setCat === 'eco') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-fire')} 日程生态浓度</span></div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对 AI 全盘规划与补全今日实时生效。</div>
      ${sliderRow('色情度', '低=正经事务为主 · 高=大量私密亲密密会排期', 'thw-cal-eco-erotic', s.ecoErotic ?? 25)}
      ${sliderRow('肉欲度', '低=克制朴素 · 高=约局备注情欲诱惑细节浓烈', 'thw-cal-eco-carnal', s.ecoCarnal ?? 25)}
      ${sliderRow('日常度', '低=聚焦剧情大事 · 高=吃穿采买与走动日常排满', 'thw-cal-eco-daily', s.ecoDaily ?? 55)}
    </div>`;
  }
  if (_setCat === 'cal') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-calendar-days')} 日历专属</span></div>
      <div class="thw-field"><div class="thw-flabel">周起始日<small>月视图/周视图每周从哪天开始</small></div>
        <select class="thw-input thw-cal-cfg-weekstart"><option value="0" ${s.weekStart === 0 ? 'selected' : ''}>周日</option><option value="1" ${s.weekStart === 1 ? 'selected' : ''}>周一</option></select></div>
      ${switchRow('约局提醒聚合', '其它 app（微信约定/小红书商单/论坛活动/世界演化）产生的约定自动汇聚到日历', 'thw-cal-cfg-agg', s.aggregateExternal)}
      ${switchRow('节日读绑定世界书', '节日纪元从绑定世界书提取这个世界专属的历法，而非套用现实节日', 'thw-cal-cfg-festwb', s.festivalFromWb)}
    </div>`;
  }
  if (_setCat === 'auto') {
    const curFloor = getTavernFloorCount();
    const autoOn = (s.autoInterval || 0) > 0;
    if (autoOn) _lastAutoInterval = s.autoInterval;
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bolt')} 楼层自动触发</span></div>
      ${switchRow('启用自动触发', '正文每推进设定楼数，自动刷新', 'thw-cal-cfg-autoon', autoOn)}
      ${autoOn ? `<div class="thw-field"><div class="thw-flabel">每隔 N 楼（仅启用时生效）<small>正文每推进 N 楼自动按剧情排一批日程</small></div>
        <input type="number" min="1" max="200" class="thw-input thw-cal-cfg-auto" value="${s.autoInterval}"></div>` : ''}
      <div class="thw-set-hint">楼层＝正文总消息数。当前约 ${curFloor} 层，上次记录 ${s.lastFloor} 层。</div>
      <button class="thw-btn thw-btn-mini" data-cal-sync-floor type="button">${iconHtml('fa-rotate')} 修正记录楼层为当前</button>
    </div>`;
  }
  // data（日历事件通过「写入管理」与 PC 注入台同步，不挂载空转会话记忆）
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-database')} 数据管理</span></div>
      <div class="thw-set-hint">日程与节日可通过「写入管理」或 PC 注入台按需注入正文。清空会移除全部日程与节日，保留设置偏好。</div>
      <button class="thw-btn thw-btn-danger" data-cal-clear type="button">${iconHtml('fa-trash')} 清空日历数据</button>
    </div>`;
}

// __CAL_SHEETS__

function addInnerHtml(): string {
  const memo = _sheet?.before;
  const initialDate = memo ? (_sheet?.mode === 'copy' ? nextMemoDate(memo.dateKey) : memo.dateKey) : _selDate;
  const opts = CAL_MEMO_TYPES.map(t => `<option value="${t.id}" ${t.id === (memo?.type || 'daily') ? 'selected' : ''}>${esc(t.label)}</option>`).join('');
  return `<div class="thw-wb-form">
    ${_sheet?.mode === 'copy' ? '<div class="thw-set-hint">复制为独立的新日程；选择另一日期，原日程保持不变。</div>' : ''}
    <div class="thw-wb-form-2">
      <label class="thw-field"><div class="thw-flabel">日期</div><input type="date" class="thw-input thw-cal-add-date" value="${escAttr(initialDate)}"></label>
      <label class="thw-field"><div class="thw-flabel">时间（可空）</div><input type="time" class="thw-input thw-cal-add-time" value="${escAttr(memo?.time || '')}"></label>
    </div>
    <label class="thw-field"><div class="thw-flabel">类型</div><select class="thw-select thw-cal-add-type">${opts}</select></label>
    <label class="thw-field"><div class="thw-flabel">事项</div><input type="text" maxlength="160" class="thw-input thw-cal-add-title" value="${escAttr(memo?.title || '')}" placeholder="如：与林约的茶会" autofocus></label>
    <label class="thw-field"><div class="thw-flabel">备注（可空）</div><textarea class="thw-textarea thw-cal-add-note" rows="2" placeholder="补充一句背景…">${esc(memo?.note || '')}</textarea></label>
    <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;margin:4px 0 8px;cursor:pointer"><input type="checkbox" class="thw-cal-add-repeat" ${memo?.repeatYearly ? 'checked' : ''}> 每年按月日循环（适合纪念日 / 生日 / 年度节庆）</label>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-cal-add-save type="button">${iconHtml('fa-check')} 保存</button></div>
  </div>`;
}
function sheetHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet.kind === 'add') { title = _sheet.mode === 'edit' ? '编辑日程' : _sheet.mode === 'copy' ? '复制到另一日' : '记一笔'; inner = addInnerHtml(); }
  return `<div class="thw-wb-sheet-mask" data-cal-sheet-close>
    <div class="thw-card thw-wb-sheet" data-cal-sheet-body>
      <div class="thw-wb-sheet-head"><span>${title}</span><button class="thw-iconbtn" data-cal-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content">${inner}</div>
    </div>
  </div>`;
}
function promptSheetHtml(): string {
  if (!_promptEditId) return '';
  const tpl = listPromptTemplates('cal').find(t => t.id === _promptEditId);
  const varsHtml = (tpl?.vars || []).map(v => `<code>{{${esc(v.key)}}}</code> ${esc(v.desc)}`).join('　');
  return `<div class="thw-wb-sheet-mask" data-cal-prompt-close>
    <div class="thw-card thw-wb-sheet thw-wb-sheet-lg" data-cal-sheet-body>
      <div class="thw-wb-sheet-head"><span>${iconHtml('fa-feather')} ${esc(tpl?.name || '编辑提示词')}</span><button class="thw-iconbtn" data-cal-prompt-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content"><div class="thw-wb-form">
        <div class="thw-set-hint">${esc(tpl?.desc || '')}</div>
        ${varsHtml ? `<div class="thw-wb-prompt-vars">可用占位符：${varsHtml}</div>` : ''}
        <textarea class="thw-textarea thw-cal-prompt-text" rows="12">${esc(getPromptText(_promptEditId))}</textarea>
        ${promptWbBindHtml(_promptEditId)}
        ${aiPromptEditorHtml(_promptEditId)}
        <div class="thw-wb-form-actions">
          <button class="thw-btn" data-cal-prompt-reset="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-rotate-left')} 恢复默认</button>
          <button class="thw-btn-primary" data-cal-prompt-save="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-check')} 保存</button>
        </div>
      </div></div>
    </div>
  </div>`;
}

// __CAL_RENDER__

function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('cal', { view: _view, date: _selDate, year: _year, month: _month, sheet: _sheet?.kind });
  let content: string;
  if (_view.name === 'settings') content = settingsHtml();
  else if (_view.name === 'week') content = weekView();
  else if (_view.name === 'stream') content = streamView();
  else if (_view.name === 'tryst') content = trystView();
  else if (_view.name === 'festival') content = festivalView();
  else content = monthGrid();
  const showInspector = _view.name !== 'settings';
  root.innerHTML = `<div class="thw-app thw-cal-app2">
    <div class="thw-body">${sidebarHtml()}${content}${showInspector ? dayInspector() : ''}</div>
    ${sheetHtml()}${promptSheetHtml()}
  </div>`;
  if (_view.name === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-cal-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getCalSettings().worldbookEntryKeys || [], (keys) => updateCalSettings({ worldbookEntryKeys: keys }));
  }
  if (_promptEditId) {
    const sheet = root.querySelector('[data-cal-sheet-body]') as HTMLElement | null;
    if (sheet) bindPromptWbHost(sheet);
  }
}
function go(v: ViewState): void { _view = v; _sheet = null; render(); }
function openSheet(s: SheetState): void { _sheet = { ...s, chatId: getTavernChatId() }; render(); }
function closeSheet(): void { _sheet = null; render(); }

function validMemoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T12:00:00');
  return Number.isFinite(d.getTime()) && d.getFullYear() === Number(value.slice(0, 4)) && d.getMonth() + 1 === Number(value.slice(5, 7)) && d.getDate() === Number(value.slice(8));
}
function nextMemoDate(value: string): string {
  if (!validMemoDate(value)) return value;
  const d = new Date(value + 'T12:00:00'); d.setDate(d.getDate() + 1);
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function openMemoEditor(id: string, mode: 'edit' | 'copy'): void {
  const memo = getMemos().find(item => item.id === id);
  if (!memo) { thToast('日程已不存在，请刷新列表', 'warn'); return; }
  openSheet({ kind: 'add', mode, memoId: id, before: { ...memo } });
}
function saveMemoDraft(): void {
  const sheet = _sheet; if (!sheet) return;
  if (!sheet.chatId || sheet.chatId !== getTavernChatId()) { thToast('聊天已改变，请重新打开日程编辑', 'warn'); return; }
  const r = rootEl();
  const value = (selector: string) => (r?.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)?.value || '').trim();
  const date = value('.thw-cal-add-date'), time = value('.thw-cal-add-time');
  const type = value('.thw-cal-add-type'), title = value('.thw-cal-add-title'), note = value('.thw-cal-add-note');
  const repeatYearly = !!(r?.querySelector<HTMLInputElement>('.thw-cal-add-repeat')?.checked);
  if (!title || title.length > 160) { thToast('请填写不超过160字的事项', 'warn'); return; }
  if (!validMemoDate(date) || (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) { thToast('请填写有效的日期和时间', 'warn'); return; }
  if (!CAL_MEMO_TYPES.some(item => item.id === type)) { thToast('请选择有效的日程类型', 'warn'); return; }
  const current = sheet.memoId ? getMemos().find(item => item.id === sheet.memoId) : undefined;
  if (sheet.memoId && (!current || JSON.stringify(current) !== JSON.stringify(sheet.before))) { thToast('原日程已改变或删除，请重新打开编辑，当前草稿未保存', 'warn'); return; }
  if (sheet.mode === 'copy' && date === sheet.before?.dateKey) { thToast('请选择另一日期；修改原日程请使用编辑', 'warn'); return; }
  if (getMemos().some(item => item.id !== (sheet.mode === 'edit' ? sheet.memoId : undefined) && item.dateKey === date && item.time === time && item.title === title)) { thToast('同一日期、时间和事项的日程已存在，未重复保存', 'warn'); return; }
  const patch = { dateKey: date, time, type, title, note: note || undefined, repeatYearly: repeatYearly ? true : undefined };
  let written: ReturnType<typeof getMemos>[number];
  if (sheet.mode === 'edit' && current) { updateMemo(current.id, patch); written = { ...current, ...patch }; }
  else written = addMemo({ ...patch, source: 'manual' });
  let stored: ReturnType<typeof getMemos>[number] | undefined;
  try { const raw = readWorldRaw(WORLD_LS_KEYS.cal); stored = raw ? JSON.parse(raw)?.memos?.find((item: { id: string }) => item.id === written.id) : undefined; } catch { /* keep draft for retry */ }
  const normCmp = (obj: Record<string, unknown> | undefined) => {
    if (!obj) return '';
    const keys = Object.keys(obj).filter(k => obj[k] !== undefined).sort();
    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = obj[k];
    return JSON.stringify(out);
  };
  if (!stored || normCmp(stored as unknown as Record<string, unknown>) !== normCmp(written as unknown as Record<string, unknown>)) {
    // A failed storage write is retained by the common store. Retry the same
    // record instead of creating another copy on the next Save click.
    _sheet = { ...sheet, mode: 'edit', memoId: written.id, before: { ...written } };
    thToast('日程未确认保存，草稿已保留，请重试', 'error'); return;
  }
  _selDate = date; _year = Number(date.slice(0, 4)); _month = Number(date.slice(5, 7));
  closeSheet(); thToast(sheet.mode === 'edit' ? '已保存日程' : sheet.mode === 'copy' ? '已复制到另一日' : '已添加', 'success');
}

// __CAL_GEN__

// ==================== AI 规划 ====================
async function genSchedule(targetDate?: string): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('cal', 'schedule')) { thToast('「智能日程规划」已在 API 设置中关闭', 'warn'); return false; }
  _busy = true; render();
  try {
    const today = storyToday();
    const count = planCount('cal', 'scheduleCount');
    const existLines: string[] = [];
    for (const [dk, ms] of memoBuckets()) {
      for (const m of ms) existLines.push(`${dk}${m.time ? ' ' + m.time : ''} [${memoTypeLabel(m.type)}] ${m.title}`);
    }
    const contactsBlock = (() => {
      try {
        const list = getContacts().filter(c => !c.isUser).slice(0, 16)
          .map(c => `- ${c.name}${c.relationship ? `（${c.relationship}）` : ''}${c.persona ? `：${c.persona.slice(0, 48)}` : ''}`);
        return list.length ? '\n【通讯录人物参考（供约局/生日/纪念日锚定）】\n' + list.join('\n') : '';
      } catch { return ''; }
    })();
    const focusLine = targetDate ? `\n【本轮聚焦】请重点把 ${targetDate} 这一天的日程补全（也可顺带排紧邻几天的强关联事项）。` : '';
    const system = getPromptText('cal.schedule')
      .replace(/\{\{storyTime\}\}/g, today.raw)
      .replace('{{existing}}', existLines.length ? existLines.join('\n') : '（暂无）')
      .replace('{{worldBlock}}', worldInfoBlock() + contactsBlock + focusLine)
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(count))
      + await buildCalWbInject();
    const out = await chatGenerate({ system, jailbreak: calJailbreak(), user: '请规划日程。', shouldStream: false, promptId: 'cal.schedule' });
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      const memos = arr.map((x: any) => ({
        dateKey: String(x.date || x.dateKey || today.raw).slice(0, 10),
        time: x.time ? String(x.time).slice(0, 5) : '',
        title: String(x.title || '').trim(),
        type: memoTypeByLabel(String(x.type || '日常')),
        note: x.note ? String(x.note).trim() : undefined,
      })).filter((x: any) => x.title);
      if (!memos.length) { thToast('生成结果缺少有效事项', 'error'); return false; }
      const added = addMemosBulk(memos);
      if (getCalSettings().syncEnabled && isFeatureOn('cal', 'syncWb') && added > 0) {
        const lines = arr.map((x: any) => `${x.date || ''}${x.time ? ' ' + x.time : ''} [${x.type || '日常'}] ${x.title || ''}`).join('\n');
        void runMemorySync({ appId: 'cal', appName: '日历', memType: '日程', memKey: 'cal:schedule:' + today.raw, title: `${today.raw} 起的日程规划`, content: '【日历·日程规划】\n' + lines });
      }
      thToast(added > 0 ? `新增 ${added} 条日程` : '没有新日程（可能都已存在）', added > 0 ? 'success' : 'info');
      if (!targetDate) { _year = today.y; _month = today.m; _selDate = today.raw; }
      return true;
    }
    thToast('生成结果解析失败', 'error');
    return false;
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return false; console.error('[cal] genSchedule', e); thToast('生成失败，请检查 API 设置', 'error'); return false; }
  finally { _busy = false; render(); }
}

async function manualAddFestival(): Promise<void> {
  const title = await thPrompt({ title: '新增节日', message: '节日名称：', value: '' });
  if (title == null || !title.trim()) return;
  const defDate = (_selDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const date = await thPrompt({ title: '新增节日', message: '日期（YYYY-MM-DD）：', value: defDate });
  if (date == null) return;
  const dk = (date.trim().match(/^\d{4}-\d{2}-\d{2}$/) ? date.trim() : defDate);
  const desc = await thPrompt({ title: '新增节日', message: '这天的习俗/禁忌/意义（可空）：', value: '' });
  addMemo({ dateKey: dk, time: '', title: title.trim(), type: 'festival', source: 'manual', note: (desc || '').trim() || undefined });
  thToast(`已新增节日「${title.trim()}」`, 'success');
  render();
}
async function genFestival(): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('cal', 'festival')) { thToast('「节日纪元」已在 API 设置中关闭', 'warn'); return; }
  _busy = true; render();
  try {
    const today = storyToday();
    const count = planCount('cal', 'festivalCount');
    const cs = getCalSettings();
    const festGuide = cs.festivalFromWb
      ? '\n\n【本世界历法来源】务必只依据下方绑定世界书/设定资料里出现的纪元、节庆、历法线索来提取，宁缺毋滥，不要套用现实世界的节日；若设定中确无节日线索，可返回空数组。'
      : '\n\n【本世界历法来源】设定中若无明确节日，可依据世界观基调（仙侠/现代/奇幻等）合理新拟贴合的节庆，但不要直接套用现实节日名。';
    const system = getPromptText('cal.festival')
      .replace(/\{\{storyTime\}\}/g, today.raw)
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace(/\{\{count\}\}/g, String(count))
      + festGuide
      + await buildCalWbInject();
    const out = await chatGenerate({ system, jailbreak: calJailbreak(), user: '请提取本世界的节日。', shouldStream: false, promptId: 'cal.festival' });
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      const added = addMemosBulk(arr.map((x: any) => ({
        dateKey: String(x.date || x.dateKey || today.raw).slice(0, 10), time: '',
        title: String(x.title || '').trim(), type: 'festival', note: x.desc ? String(x.desc).trim() : undefined,
      })).filter((x: any) => x.title));
      thToast(added > 0 ? `提取到 ${added} 个本世界节日` : '没有新节日（可能都已存在）', added > 0 ? 'success' : 'info');
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[cal] genFestival', e); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

function toDiary(): void {
  const ms = getMemosByDate(_selDate);
  const brief = ms.length ? ms.map(m => `${m.time ? m.time + ' ' : ''}[${memoTypeLabel(m.type)}] ${m.title}${m.note ? '（' + m.note + '）' : ''}`).join('\n') : '';
  try {
    const api = (window as any).__th_world_diary__;
    if (api && typeof api.openDiaryWithSeed === 'function') {
      api.openDiaryWithSeed({ dateLabel: _selDate, seed: brief });
      return;
    }
    if (api && typeof api.openDiary === 'function') { api.openDiary(); thToast('已打开日记，可在右栏「代笔今日」', 'info'); return; }
    thToast('日记模块未就绪', 'warn');
  } catch (e) { console.error('[cal] toDiary', e); thToast('打开日记失败', 'error'); }
}

// __CAL_EVENTS__

function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._calBound) return;
  (root as any)._calBound = true;

  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if ((_sheet || _promptEditId) && onSheetClick(t, ev)) return;

    // 设置内联面板
    if (t.closest('[data-wbsync-app]')) { if (bindWbSyncPanel(ev as Event)) return; }
    if (t.closest('[data-apiplan-app]')) { const reset = t.closest('[data-apiplan-reset]'); if (bindApiPlanPanel(ev as Event)) { if (reset) render(); return; } }
    if (t.closest('[data-inj-app]')) { if (bindInjectPlanPanel(ev as Event)) return; }
    if (t.closest('[data-amem-app]')) { if (bindAppMemPanel(ev as Event)) return; }

    // 左导航
    const goBtn = t.closest('[data-cal-go]') as HTMLElement | null;
    if (goBtn) { go({ name: goBtn.getAttribute('data-cal-go') || 'month' } as ViewState); return; }
    // 设置分类（统一骨架导航）
    if (scaffoldHandleNav(t, {
      attrPrefix: 'cal', root: rootEl(),
      getActive: () => _setCat, setActive: (id) => { _setCat = id; },
      renderDetail: () => settingsDetailHtml(),
      rebind: (detail) => {
        if (_setCat === 'context' && isWorldbookAvailable()) {
          const host = detail.querySelector('[data-cal-wbpick-host]') as HTMLElement | null;
          if (host) bindWbPicker(host, () => getCalSettings().worldbookEntryKeys || [], (keys) => updateCalSettings({ worldbookEntryKeys: keys }));
        }
      },
    })) return;

    // 月/纪事 上下月
    if (t.closest('[data-cal-prev]')) { _month--; if (_month < 1) { _month = 12; _year--; } render(); return; }
    if (t.closest('[data-cal-next]')) { _month++; if (_month > 12) { _month = 1; _year++; } render(); return; }
    // 周视图 上下周
    if (t.closest('[data-cal-week-prev]')) { const b = new Date(_selDate + 'T00:00:00'); b.setDate(b.getDate() - 7); _selDate = dateKey(b.getFullYear(), b.getMonth() + 1, b.getDate()); _year = b.getFullYear(); _month = b.getMonth() + 1; render(); return; }
    if (t.closest('[data-cal-week-next]')) { const b = new Date(_selDate + 'T00:00:00'); b.setDate(b.getDate() + 7); _selDate = dateKey(b.getFullYear(), b.getMonth() + 1, b.getDate()); _year = b.getFullYear(); _month = b.getMonth() + 1; render(); return; }
    if (t.closest('[data-cal-today]')) { const d = storyToday(); _year = d.y; _month = d.m; _selDate = d.raw; render(); return; }

    // 类型筛选
    const tf = t.closest('[data-cal-typefilter]') as HTMLElement | null;
    if (tf) { _typeFilter = tf.getAttribute('data-cal-typefilter') || ''; render(); return; }

    // 选日期
    const day = t.closest('[data-cal-day]') as HTMLElement | null;
    if (day) { _selDate = day.getAttribute('data-cal-day') || _selDate; render(); return; }

    // 顶栏 / 检视动作
    if (t.closest('[data-cal-plan]')) { void genSchedule(); return; }
    if (t.closest('[data-cal-fillday]')) { void genSchedule(_selDate); return; }
    if (t.closest('[data-cal-fest-gen]')) { void genFestival(); return; }
    if (t.closest('[data-cal-fest-add]')) { void manualAddFestival(); return; }
    if (t.closest('[data-cal-todiary]')) { toDiary(); return; }
    if (t.closest('[data-cal-add]')) { openSheet({ kind: 'add' }); return; }
    const edit = t.closest<HTMLElement>('[data-cal-edit]');
    if (edit) { openMemoEditor(edit.getAttribute('data-cal-edit') || '', 'edit'); return; }
    const copy = t.closest<HTMLElement>('[data-cal-copy]');
    if (copy) { openMemoEditor(copy.getAttribute('data-cal-copy') || '', 'copy'); return; }

    // 勾选 / 删除
    const tg = t.closest('[data-cal-toggle]') as HTMLElement | null;
    if (tg) { ev.stopPropagation(); toggleDone(tg.getAttribute('data-cal-toggle') || ''); render(); return; }
    const del = t.closest('[data-cal-del]') as HTMLElement | null;
    if (del) { ev.stopPropagation(); const id = del.getAttribute('data-cal-del') || ''; void thConfirm({ title: '删除', message: '删除这条日程？', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteMemo(id); render(); } }); return; }
    // 把这条日程加入注入暂存夹
    const inject = t.closest('[data-cal-inject]') as HTMLElement | null;
    if (inject) {
      ev.stopPropagation();
      const m = getMemos().find(x => x.id === (inject.getAttribute('data-cal-inject') || ''));
      if (m) {
        addToStash('cal', `日程·${m.title}`, `${m.dateKey}${m.time ? ' ' + m.time : ''} [${memoTypeLabel(m.type)}] ${m.title}${m.note ? '\n' + m.note : ''}`);
        thToast(backfeedToastText(m.title), 'success');
      }
      return;
    }

    // 提示词条目 → 编辑浮层
    const plEdit = t.closest('[data-cal-pl-edit]') as HTMLElement | null;
    if (plEdit) { _promptEditId = plEdit.getAttribute('data-cal-pl-edit') || ''; render(); return; }

    // 记忆 / 楼层 / 清空
    if (t.closest('[data-cal-set-memory]')) { if (!getCalSettings().memoryEnabled) { thToast('会话记忆已在设置中关闭', 'warn'); return; } try { openSessionMemory('cal'); } catch (e) { void e; } return; }
    if (t.closest('[data-cal-sync-floor]')) {
      const cur = getTavernFloorCount();
      updateCalSettings({ lastFloor: cur }); render(); thToast(`已把记录楼层修正为 ${cur}`, 'success'); return;
    }
    if (t.closest('[data-cal-clear]')) {
      void thConfirm({ title: '清空日历数据', message: '删除全部日程与节日？保留设置。不可恢复。', danger: true, confirmText: '清空' }).then(ok => { if (ok) { clearAll(); go({ name: 'month' }); thToast('已清空', 'success'); } });
      return;
    }
  });

  const handleSearchInput = (ev: Event) => {
    const t = ev.target as HTMLElement;
    if (t.classList.contains('thw-cal-q')) {
      if ((ev as InputEvent).isComposing) return;
      const inp = t as HTMLInputElement;
      const pos = inp.selectionStart ?? inp.value.length;
      _calQ = inp.value;
      render();
      const nextInp = rootEl()?.querySelector('.thw-cal-q') as HTMLInputElement | null;
      if (nextInp) { nextInp.focus(); try { nextInp.setSelectionRange(pos, pos); } catch (e) { void e; } }
      return;
    }
    const ecoCls = ['thw-cal-eco-erotic', 'thw-cal-eco-carnal', 'thw-cal-eco-daily'].find(c => t.classList.contains(c));
    if (ecoCls) { const lbl = rootEl()?.querySelector(`[data-eco-for="${ecoCls}"]`); if (lbl) lbl.textContent = ecoValueText(normEco((t as HTMLInputElement).value)); }
  };
  root.addEventListener('input', handleSearchInput);
  root.addEventListener('compositionend', handleSearchInput);

  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (t.closest('[data-wbsync-app]')) { bindWbSyncPanelChange(ev as Event); }
    if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev as Event); }
    if (t.closest('[data-inj-app]')) { if (bindInjectPlanPanelChange(ev as Event)) return; }
    if (t.closest('[data-amem-app]')) { bindAppMemPanel(ev as Event); }
    if (t.classList.contains('thw-cal-cfg-floors')) { updateCalSettings({ useFloors: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-cal-cfg-floorcount')) { updateCalSettings({ floorCount: Math.max(0, Math.min(40, Number((t as HTMLInputElement).value) || 8)) }); return; }    if (t.classList.contains('thw-cal-cfg-autoon')) {
      const on = (t as HTMLInputElement).checked;
      updateCalSettings({ autoInterval: on ? (_lastAutoInterval > 0 ? _lastAutoInterval : 20) : 0 });
      render(); return;
    }
    if (t.classList.contains('thw-cal-cfg-auto')) { const v = Math.max(1, Math.min(200, Number((t as HTMLInputElement).value) || 20)); _lastAutoInterval = v; updateCalSettings({ autoInterval: v }); return; }
    if (t.classList.contains('thw-cal-cfg-weekstart')) { updateCalSettings({ weekStart: Number((t as HTMLSelectElement).value) === 1 ? 1 : 0 }); render(); return; }
    if (t.classList.contains('thw-cal-cfg-agg')) { updateCalSettings({ aggregateExternal: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-cal-cfg-festwb')) { updateCalSettings({ festivalFromWb: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-cal-cfg-mem')) { updateCalSettings({ memoryEnabled: (t as HTMLInputElement).checked }); render(); return; }
    if (t.classList.contains('thw-cal-cfg-sync')) { updateCalSettings({ syncEnabled: (t as HTMLInputElement).checked }); render(); return; }
    const ecoMap: Record<string, 'ecoErotic' | 'ecoCarnal' | 'ecoDaily'> = { 'thw-cal-eco-erotic': 'ecoErotic', 'thw-cal-eco-carnal': 'ecoCarnal', 'thw-cal-eco-daily': 'ecoDaily' };
    for (const cls in ecoMap) { if (t.classList.contains(cls)) { updateCalSettings({ [ecoMap[cls]]: normEco((t as HTMLInputElement).value, 0) } as any); return; } }
  });
}

function onSheetClick(t: HTMLElement, e: Event): boolean {
  // 提示词编辑浮层
  if (_promptEditId) {
    if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-cal-sheet-body]')) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-cal-prompt-text')) return true; _promptEditId = null; render(); return true; }
    const pClose = t.closest('[data-cal-prompt-close]') as HTMLElement | null;
    if (pClose && pClose.tagName === 'BUTTON') { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-cal-prompt-text')) return true; _promptEditId = null; render(); return true; }
    const saveBtn = t.closest('[data-cal-prompt-save]') as HTMLElement | null;
    if (saveBtn) {
      const txt = (rootEl()?.querySelector('.thw-cal-prompt-text') as HTMLTextAreaElement | null)?.value ?? '';
      if (!txt.trim()) { thToast('提示词不能为空；需要默认内容时请点恢复默认', 'warn'); return true; }
      setPromptOverride(saveBtn.getAttribute('data-cal-prompt-save') || '', txt); _promptEditId = null; render(); thToast('已保存提示词', 'success'); return true;
    }
    const resetBtn = t.closest('[data-cal-prompt-reset]') as HTMLElement | null;
    if (resetBtn) { const id = resetBtn.getAttribute('data-cal-prompt-reset') || ''; if (!confirmPromptDraftDiscard(rootEl(), id, '.thw-cal-prompt-text')) return true; resetPrompt(id); render(); thToast('已恢复默认', 'success'); return true; }
    if (bindAiPromptEditor(e, () => (rootEl()?.querySelector('.thw-cal-prompt-text') as HTMLTextAreaElement | null)?.value ?? '', (text) => { const ta = rootEl()?.querySelector('.thw-cal-prompt-text') as HTMLTextAreaElement | null; if (ta) ta.value = text; })) return true;
    if (t.closest('[data-cal-sheet-body]')) return true;
    return false;
  }
  if (!_sheet) return false;
  if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-cal-sheet-body]')) { closeSheet(); return true; }
  const closeBtn = t.closest('[data-cal-sheet-close]') as HTMLElement | null;
  if (closeBtn && closeBtn.tagName === 'BUTTON') { closeSheet(); return true; }
  if (_sheet.kind === 'add' && t.closest('[data-cal-add-save]')) {
    saveMemoDraft(); return true;
  }
  if (t.closest('[data-cal-sheet-body]')) return true;
  return false;
}

// 楼层自动触发
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger('cal')) return;   // 全局急停
  const s = getCalSettings();
  if (!s.autoInterval || s.autoInterval <= 0) return;
  const cur = getTavernFloorCount();
  if (cur - s.lastFloor >= s.autoInterval) {
    void genSchedule().then(ok => { if (ok) updateCalSettings({ lastFloor: cur }); });
  }
}

// ==================== 入口 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-calendar-days')} 日历`, phoneShellHtml({ rid: RID, appClass: 'th-cal' }), {
    maxWidth: CAL_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  maybeAutoTrigger();
}
export function openCal(): void {
  const d = storyToday(); _year = d.y; _month = d.m; _selDate = d.raw; _view = { name: 'month' }; _sheet = null; _promptEditId = null;
  openApp();
}
export function calPushEvent(p: { dateKey: string; time?: string; title: string; type?: string; sourceApp: string; sourceLabel?: string; note?: string }): boolean {
  try { if (!getCalSettings().aggregateExternal) return false; return !!pushCalendarEvent(p); } catch (e) { void e; return false; }
}

registerWorldApp({
  id: 'cal', name: '日历', icon: 'fa-calendar-days',
  accent: 'linear-gradient(135deg,#f43f5e,#fb923c)', order: 110, open: openCal,
  unread: () => { try { return getMemosByDate(storyToday().raw).filter(m => !m.done).length; } catch { return 0; } },
  wbKeys: () => { try { return getCalSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } },
});

// 自动触发登记
registerAutoAgent({
  id: 'cal', name: '日历', icon: 'fa-calendar-days', desc: '每 N 楼自动生成一波日程',
  getInterval: () => { try { return getCalSettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { if (n > 0) _lastAutoInterval = n; updateCalSettings({ autoInterval: n }); },
  getLastFloor: () => { try { return getCalSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { void genSchedule(); },
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_cal__ = { openCal, calPushEvent };
} catch (e) { void e; }












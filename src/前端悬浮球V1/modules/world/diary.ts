import { esc, escAttr, qs } from '../../lib/dom-utils';
import { getRoot } from '../../lib/tavern-api';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { formatWorldClock, getWorldClock, readUnifiedWorldTime } from '../../lib/world/world-clock';
import { getContacts, buildContactWbContext } from '../../lib/world/contacts';
import { chatGenerate, readTavernFloors, parseLooseJson, getTavernFloorCount, queueSysInject } from '../../lib/world/ai-chat';
import { thToast, thConfirm } from '../../lib/world/ui-kit';
import { registerPromptTemplate, getPromptText, setPromptOverride, resetPrompt, listPromptTemplates, isPromptOverridden } from '../../lib/world/world-prompts';
import { QUALITY_PROSE } from '../../lib/world/prompt-kit';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerApiPlan, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { buildEcoDirective, normEco, ecoValueText, ECO_SCALE_HINT } from '../../lib/world/eco-kit';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  bindAppMemPanel,
  promptWbBindHtml, bindPromptWbHost,
  aiPromptEditorHtml, bindAiPromptEditor,
  confirmPromptDraftDiscard,
  patchSettingsDetail,
} from './world-app-settings';
import { scaffoldNavHtml, normalizeScaffoldCats, type ScaffoldCatDef } from './settings-scaffold';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable, buildInjectFromKeys } from '../../lib/world/worldbook';
import { openSessionMemory } from './memory-center';
import {
  getEntries, getEntry, getAllAuthors, getAllBooks, randomEntry, addEntry, updateEntry, deleteEntry, clearAll,
  toggleLock, getMoodTrail, getTagCloud,
  getDiarySettings, updateDiarySettings,
  DIARY_MOODS, moodOf,
  type DiaryEntry,
} from '../../lib/world/diary-store';

const DIARY_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-diary-app-root';
let _busy = false;
let _lastAutoInterval = 20;   // 自动触发开关回填用的「上次非零楼数」（仅 diary.ts 内，store 无 autoEnabled）

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }

// __DIARY_PROMPTS__

// ==================== 提示词 ====================
registerPromptTemplate({
  id: 'diary.jailbreak', appId: 'diary', appName: '日记', name: '应用边界（前置规则）',
  desc: '作用于日记全部生成；守住第一人称有限认知、笔触随人设分化与私密书写质感。',
  vars: [],
  default: '私密日记规则：\n'
    + '- 第一人称认知严格限于书写者亲历与推想，明确区分既成事实与主观揣测，绝不泄露他人未说出口的内心或全知设定。\n'
    + '- 笔触随性格分化：务实者干脆利落、嘴硬者绕弯转移话题、敏感者抓微小物件与停顿、急躁者碎念跳脱，严禁把所有角色写成同一种伤感文艺独白。\n'
    + '- 严格遵循各任务模板要求的输出格式（日记正文、代笔、续写与润色直接输出纯文本，不要套 JSON 或 Markdown 围栏；仅在模板要求 JSON 时输出纯 JSON）。',
});

registerPromptTemplate({
  id: 'diary.write', appId: 'diary', appName: '日记', name: '角色视角日记生成',
  desc: '按角色本人性格与说话习惯写第一人称私密手记。',
  vars: [
    { key: 'author', desc: '写日记的角色名' },
    { key: 'persona', desc: '角色设定与关系' },
    { key: 'worldBlock', desc: '最近剧情、时间与既往日记' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'wordTarget', desc: '正文字数目标' },
  ],
  default: '以「{{author}}」第一人称写一篇只给自己看的私密日记。\n\n身份设定：\n{{persona}}\n\n近期经历与既往记录：\n{{worldBlock}}\n\n浓度：\n{{eco}}\n\n'
    + '写法要求：\n'
    + '1. 白天面具与夜晚真心形成落差：写完一天里琐碎生活片段与真正硌到心头的一两个具体瞬间，顺势漏出当面没说出口的盘算、自嘲、别扭、嫉妒或私欲，绝不写成复述剧情的工作汇报。\n'
    + '2. 整日拼贴感：自然夹杂天气、吃食、手头杂务或一句没头没尾的念头，再绕到真正在意的人和事。\n'
    + '3. 删改与停顿稀缺：只有心口不一或难堪处才偶见改口、划掉或打断，整篇最多 3 处，绝不堆叠。\n'
    + '4. 篇幅约 {{wordTarget}} 字，3~5 段。title 简短无书名号；mood 仅从 愉悦、平静、一般、低落、难过、焦灼、思念、羞赧、愤懑、释然 选一。\n'
    + '直接输出纯文本（不要 JSON、不要代码块）：先按行写元信息（可省略空行）再空一行直接写日记正文：\n标题：简短标题\n天气：可选\n心情：心情词\n标签：词1、词2\n要点：30字内一句话\n\n（这里开始直接写日记正文）',
});

registerPromptTemplate({
  id: 'diary.ghost', appId: 'diary', appName: '日记', name: '代笔今日（我的视角）',
  desc: '以主角第一人称写今天的私密日记。',
  vars: [
    { key: 'dateLabel', desc: '日记日期' },
    { key: 'seed', desc: '今日素材种子' },
    { key: 'worldBlock', desc: '最近剧情与聊天记录' },
    { key: 'eco', desc: '生态浓度' },
    { key: 'wordTarget', desc: '正文字数目标' },
  ],
  default: '以「我」第一人称写今天 {{dateLabel}} 的私密日记，严格限于已发生经历与真实感受，不替「我」虚构新决定或未发生行动。\n\n'
    + '今日素材：\n{{seed}}\n\n最近经历：\n{{worldBlock}}\n\n浓度：\n{{eco}}\n\n'
    + '抓住今天最硌心或最松弛的一两件小事，写出当面压住的权衡、私心与余波；语言自然有呼吸感，不堆砌华丽比喻和空洞抒情，改口停顿痕迹整篇不超过 3 处。\n'
    + '篇幅约 {{wordTarget}} 字，3~5 段；mood 仅从 愉悦、平静、一般、低落、难过、焦灼、思念、羞赧、愤懑、释然 选一。\n'
    + '直接输出纯文本（不要 JSON、不要代码块）：先按行写元信息再空一行直接写日记正文：\n标题：简短标题\n天气：可选\n心情：心情词\n标签：词1、词2\n要点：30字内一句话\n\n（这里开始直接写日记正文）',
});

registerPromptTemplate({
  id: 'diary.continue', appId: 'diary', appName: '日记', name: '续写这篇日记',
  desc: '承接已有日记正文继续往下写。',
  vars: [
    { key: 'author', desc: '书写者' },
    { key: 'title', desc: '日记标题' },
    { key: 'body', desc: '已有正文' },
    { key: 'worldBlock', desc: '可补充语境' },
    { key: 'eco', desc: '生态浓度' },
  ],
  default: '承接「{{author}}」的日记《{{title}}》向下续写 2~4 段，保持原有句式习惯、人称与情绪基线。\n\n'
    + '已有正文：\n{{body}}\n\n可补充语境：\n{{worldBlock}}\n\n浓度：\n{{eco}}\n\n'
    + '往深一层推进思绪：进一步坦白、现实顾虑或念头转弯，不复述上文、不改写原段、不突然换腔调。\n'
    + '直接输出新增的纯文本续写正文（不要 JSON、不要代码块、不要重复上文）。',
});

registerPromptTemplate({
  id: 'diary.polish', appId: 'diary', appName: '日记', name: '润色这篇日记',
  desc: '保持事实与情绪走向不变，去掉干瘪套话并修顺书写节奏。',
  vars: [
    { key: 'author', desc: '书写者' },
    { key: 'title', desc: '日记标题' },
    { key: 'body', desc: '待润色正文' },
    { key: 'eco', desc: '生态浓度' },
  ],
  default: '润色「{{author}}」的日记《{{title}}》，事实、人称、立场与情绪底色零篡改，不增添原稿没有的新经历。\n\n'
    + '原文：\n{{body}}\n\n浓度：\n{{eco}}\n\n'
    + '删去空洞修饰、重复句式与说教腔，将笼统情绪词换成具体可感的物象、动作或口语停顿，贴合书写者原本口吻，保留原有私密浓度与张力。\n'
    + '直接输出纯文本（不要 JSON、不要代码块）：第一行可写「标题：润色后标题」，空一行后直接输出润色后的完整正文。',
});

registerPromptTemplate({
  id: 'diary.digest', appId: 'diary', appName: '日记', name: '提取要点 / 心情标注',
  desc: '从日记正文抽出摘要、关键词与情绪标签。',
  vars: [
    { key: 'title', desc: '日记标题' },
    { key: 'body', desc: '日记正文' },
  ],
  default: '仅根据下列日记内容提取标注，不猜测未写出的他人秘密。\n\n日记：《{{title}}》\n{{body}}\n\n'
    + 'summary 限 30 字内，tags 给 2~4 个主题词，mood 仅从 愉悦、平静、一般、低落、难过、焦灼、思念、羞赧、愤懑、释然 选一。\n'
    + '直接输出纯 JSON：{"summary":"一句话摘要","tags":["关键词"],"mood":"平静"}',
});

// __DIARY_PLAN__

registerApiPlan({
  appId: 'diary', appName: '日记',
  features: [
    { id: 'write', name: '角色视角日记', desc: '让某角色按 POV + 剧情写一篇（核心）', defaultOn: true, standalone: true },
    { id: 'ghost', name: '代笔今日', desc: '以「我」的视角写今天的私密日记', defaultOn: true, standalone: true },
    { id: 'continue', name: '续写', desc: '接着当前日记往下续写', defaultOn: true, standalone: true },
    { id: 'polish', name: '润色', desc: '保持原意提升文学性', defaultOn: true, standalone: true },
    { id: 'digest', name: '提取要点', desc: '补摘要/关键词/心情标注', defaultOn: true, standalone: true },
    { id: 'syncWb', name: '同步到世界书', desc: '把日记写进角色卡主世界书，正文可读（私密锁日记除外）', defaultOn: false, standalone: false },
  ],
  counts: [],
});

function syncAllowed(e: { locked?: boolean }): boolean {
  return !e.locked || !getDiarySettings().lockExcludeSync;
}

// 注入片段：按 lockExcludeSync 决定是否隔离私密锁日记
registerInjectPlan({
  appId: 'diary', appName: '日记',
  wbGate: () => getDiarySettings().syncEnabled === true,   // 世界书注入总闸（=设置里「启用同步」，默认关）
  segments: [
    {
      id: 'recent', name: '最近日记', kind: 'fact',
      module: '日记本·近篇', what: '允许同步的近期日记正文摘录。',
      guide: '作为人物内在心境底色在言行细节中透出；他人并不知晓对方日记内容，不得直接引用或跨人知情。',
      desc: '把最近几篇日记注入正文，让剧情知道大家近来写下的心境；开启「私密锁日记不进同步」时自动跳过锁定篇目。',
      scope: {
        label: '只注入这些日记',
        list: () => getEntries().filter(syncAllowed).slice(0, 12).map(e => ({
          id: e.id,
          label: `《${e.title}》${e.locked ? ' [私密]' : ''}`,
          hint: `${e.dateLabel} · ${e.pov === 'char' ? e.author + ' 手记' : '我的日记'}`,
        })),
      },
      build: (scopeIds) => {
        let list = getEntries().filter(syncAllowed);
        if (Array.isArray(scopeIds)) list = list.filter(e => scopeIds.includes(e.id));
        list = list.slice(0, 4);
        if (!list.length) return null;
        const body = list.map(e => {
          const who = e.pov === 'char' ? `${e.author} 手记` : '我的日记';
          const text = e.body.replace(/\n+/g, ' ').slice(0, 200);
          return `〔${e.dateLabel}·${who}${e.locked ? '·私密' : ''}〕《${e.title}》\n${text}${e.body.length > 200 ? '…' : ''}`;
        }).join('\n\n');
        return { body, meta: { 篇数: String(list.length), 范围: getDiarySettings().lockExcludeSync ? '最近未锁定日记' : '含私密日记' } };
      },
    },
    {
      id: 'mood', name: '心情近况', kind: 'state',
      module: '日记本·心情', what: '基于允许同步日记的心情走向，以及当下的心境基调',
      guide: '将其作为人物当前情绪的现状参考，让后文的语气、反应与微表情与之保持一致；这是内在底色而非剧情事件，不要让人物直接谈论自己的「心情走向」。',
      desc: '把最近日记的心情走向注入正文，作为当下情绪基调的现状参考。',
      build: () => {
        const list = getEntries().filter(e => syncAllowed(e) && e.mood).slice(0, 8);
        if (!list.length) return null;
        const seq = list.slice().reverse().map(e => moodOf(e.mood)?.label || '').filter(Boolean);
        if (!seq.length) return null;
        const latest = moodOf(list[0].mood)?.label || '';
        const body = `近来心情走向：${seq.join(' → ')}。\n当下心境：${latest}。`;
        return { body, meta: { 当前: latest, 取样: `${seq.length}篇` } };
      },
    },
    {
      id: 'digest', name: '最近日记摘要', kind: 'fact',
      module: '日记本·摘要索引', what: '近期日记的标题与摘要索引。',
      guide: '仅作情绪与近况线索，不得凭摘要臆造正文未提及的细节。',
      desc: '把最近几篇日记的标题与一句摘要注入正文，作为近况索引而非全文。',
      scope: {
        label: '只注入这些日记的摘要',
        list: () => getEntries().filter(syncAllowed).slice(0, 12).map(e => ({
          id: e.id,
          label: `《${e.title}》${e.locked ? ' [私密]' : ''}`,
          hint: `${e.dateLabel} · ${e.pov === 'char' ? e.author + ' 手记' : '我的日记'}`,
        })),
      },
      build: (scopeIds) => {
        let list = getEntries().filter(syncAllowed);
        if (Array.isArray(scopeIds)) list = list.filter(e => scopeIds.includes(e.id));
        list = list.slice(0, 8);
        if (!list.length) return null;
        const body = list.map(e => {
          const who = e.pov === 'char' ? `${e.author} 手记` : '我';
          const brief = e.summary?.trim() || (e.body.replace(/\n+/g, ' ').slice(0, 40) + (e.body.length > 40 ? '…' : ''));
          return `〔${e.dateLabel}·${who}${e.locked ? '·私密' : ''}〕《${e.title}》——${brief}`;
        }).join('\n');
        return { body, meta: { 篇数: String(list.length), 范围: getDiarySettings().lockExcludeSync ? '最近未锁定日记' : '含私密日记' } };
      },
    },
    {
      id: 'moodtrail', name: '心情轨迹', kind: 'state',
      module: '日记本·情绪曲线', what: '按时间排列的近期心情走势序列。',
      guide: '作为心理起伏趋势底色衔接状态，不让人物逐条复述心情记录。',
      desc: '把最近一段时间的心情曲线注入正文，作为情绪走势的现状参考。',
      build: () => {
        const list = getEntries().filter(e => syncAllowed(e) && e.mood).slice(0, 14);
        if (!list.length) return null;
        const seq = list.slice().reverse().map(e => `${e.dateLabel}:${moodOf(e.mood)?.label || ''}`).filter(s => !s.endsWith(':'));
        if (!seq.length) return null;
        const body = `心情轨迹（由远及近）：\n${seq.join('\n')}`;
        return { body, meta: { 取样: `${seq.length}篇`, 范围: getDiarySettings().lockExcludeSync ? '最近未锁定日记' : '含私密日记' } };
      },
    },
  ],
});

function diaryJailbreak(): string { return (getPromptText('diary.jailbreak') || '').trim(); }
function ecoDirective(): string {
  const s = getDiarySettings();
  return buildEcoDirective([
    {
      label: '情欲浓度', value: s.ecoErotic ?? 30, fallback: 30,
      levels: [
        '克制含蓄，聚焦心理与情感波动，几乎不写身体欲望',
        '情感为主，偶有克制的亲近念头或身体记忆闪过',
        '情感与亲密渴望并重，私下念头坦诚直白',
        '情欲与占有念头占较大比重，直白坦露私下渴望',
        '高度直白坦荡，私密身体感受与情欲念头成为全篇主线，保持人物自身口吻',
      ],
    },
    {
      label: '感官张力', value: s.ecoCarnal ?? 30, fallback: 30,
      levels: [
        '留白克制，少写体态与触感',
        '偶有呼吸、体温等克制感官细节',
        '触感、目光与肢体距离的描写具体鲜明',
        '身体触感、气息与诱惑张力浓重，贴近亲密氛围',
        '感官与诱惑张力饱满直白，紧扣触感与气氛层层推进',
      ],
    },
    {
      label: '日常占比', value: s.ecoDaily ?? 55, fallback: 55,
      levels: [
        '聚焦强情绪与核心矛盾，少写琐事',
        '情绪波动为主，略带一两笔环境或日常细节',
        '日常细节与内心情绪均衡交织，互相映照',
        '多从饮食、天气、物件与日常片段切入，情绪沉在生活缝隙里',
        '以大量具体生活肌理铺底，写实松弛，少戏剧化爆发',
      ],
    },
  ]);
}

// __DIARY_STATE__

// ==================== 状态机（三栏 master-detail） ====================
// 左=条目列表(master)；中=阅读/编辑(detail)；右=AI助手(inspector)。
type CenterState = { name: 'read'; id: string } | { name: 'edit'; id?: string } | { name: 'empty' };
type SheetState = { kind: 'aiPick' };
let _center: CenterState = { name: 'empty' };
let _sheet: SheetState | null = null;
let _filterTag: string | null = null;
let _filterAuthor: string | null = null;
let _filterMood: string | null = null;
let _filterBook: string | null = null;
let _searchQ = '';
let _showSettings = false;
let _setCat = 'context';
let _promptEditId: string | null = null;
// 编辑态草稿心情/锁（避免重渲染丢失）
let _editMood = '';
let _editLocked = false;
// 编辑态文本草稿（选心情等触发重渲染时，先从 DOM 抓存，避免清空未保存内容）
let _editDraft: { title?: string; author?: string; dateLabel?: string; weather?: string; body?: string; tags?: string; book?: string } | null = null;
function snapshotEditDraft(): void {
  const root = rootEl(); if (!root) return;
  const get = (sel: string) => (root.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? undefined;
  _editDraft = {
    title: get('.thw-diary-ed-title'), author: get('.thw-diary-ed-author'),
    dateLabel: get('.thw-diary-ed-date'),
    weather: get('.thw-diary-ed-weather'), body: get('.thw-diary-ed-body'),
    tags: get('.thw-diary-ed-tags'), book: get('.thw-diary-ed-book'),
  };
}
let _seedText = '';   // 来自日历的当日素材种子（代笔今日用）
let _seedDateLabel = ''; // 来自日历的目标日期标签（代笔今日用）
let _ghostTimer: ReturnType<typeof setTimeout> | null = null;

function recentDiariesBlock(pov: 'char' | 'player', author?: string): string {
  const prev = getEntries()
    .filter(e => e.pov === pov && (!author || e.author === author))
    .slice(0, 3);
  if (!prev.length) return '';
  const lines = prev.map(e => {
    const moodLbl = moodOf(e.mood)?.label;
    const brief = e.summary?.trim() || e.body.replace(/\n+/g, ' ').slice(0, 120);
    return `- [${e.dateLabel}]《${e.title}》${moodLbl ? `(${moodLbl})` : ''}：${brief}`;
  });
  return '\n\n【之前写过的几篇日记（保持心境延续，不要重复写同一件事）】\n' + lines.join('\n');
}

function worldInfoBlock(): string {
  const s = getDiarySettings();
  let block = '';
  const clk = (() => { try { return formatWorldClock(); } catch { return ''; } })();
  if (clk) block += '【世界时钟】' + clk + '\n';
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const w = (data && typeof data === 'object') ? (data['世界信息'] || {}) : {};
    const parts = [w?.['日期'], w?.['时间'], w?.['天气']].filter(Boolean);
    if (parts.length) block += '【世界此刻】' + parts.join(' · ') + '\n';
  } catch (e) { void e; }
  const fl = readTavernFloors(s.useFloors ? s.floorCount : 0);
  if (fl) block += '【最近剧情】\n' + fl;
  return block.trim() || '（无明确剧情，请基于角色设定合理书写当下心境。）';
}
function storyDateLabel(): string {
  try {
    const u = readUnifiedWorldTime();
    if (u.date && (u.source === 'mvu' || getWorldClock().initialized)) return u.date;
  } catch (e) { void e; }
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const w = (data && typeof data === 'object') ? (data['世界信息'] || {}) : {};
    const rawD = Array.isArray(w?.['日期']) ? w['日期'][0] : w?.['日期'];
    if (rawD) return String(rawD);
  } catch (e) { void e; }
  return new Date().toLocaleDateString('zh-CN');
}
async function maybeInjectWb(): Promise<void> {
  const s = getDiarySettings();
  if (!s.worldbookEntryKeys.length) return;   // 勾了条目就注入
  try { const text = await buildInjectFromKeys(s.worldbookEntryKeys); if (text) queueSysInject('diary', text); } catch (e) { void e; }
}
function moodChip(id?: string, withLabel = true): string {
  const m = moodOf(id);
  if (!m) return '';
  return `<span class="thw-diary-mood thw-diary-m-${esc(m.color)}">${m.emoji}${withLabel ? ' ' + esc(m.label) : ''}</span>`;
}

// __DIARY_VIEWS__

function filteredEntries(): DiaryEntry[] {
  let list = getEntries();
  if (_filterTag) list = list.filter(e => e.tags.includes(_filterTag!));
  if (_filterAuthor) list = list.filter(e => e.author === _filterAuthor);
  if (_filterMood) list = list.filter(e => e.mood === _filterMood);
  if (_filterBook) list = list.filter(e => (e.book?.trim() || '默认本') === _filterBook);
  if (_searchQ) list = list.filter(e => e.title.includes(_searchQ) || e.body.includes(_searchQ) || e.author.includes(_searchQ) || e.tags.some(t => t.includes(_searchQ)));
  return list;
}

// ---- 左侧：条目列表（master）按月分组 ----
function listPanel(): string {
  const list = filteredEntries();
  // 月份分组
  const groups: Record<string, DiaryEntry[]> = {};
  for (const e of list) { const k = (e.dateLabel.match(/(\d{3,4})\D+(\d{1,2})/) || []).slice(1, 3).join('-') || e.dateLabel.slice(0, 7) || '其它'; (groups[k] ||= []).push(e); }
  const curId = _center.name === 'read' ? _center.id : (_center.name === 'edit' ? _center.id : '');
  const itemRow = (e: DiaryEntry) => {
    const preview = e.body.replace(/\n+/g, ' ').slice(0, 28);
    return `<button class="thw-diary-item${curId === e.id ? ' on' : ''}" data-diary-open="${escAttr(e.id)}" type="button">
      <span class="thw-diary-item-side thw-diary-m-bd-${esc(moodOf(e.mood)?.color || 'lav')}"></span>
      <span class="thw-diary-item-mid">
        <span class="thw-diary-item-top">${e.locked ? iconHtml('fa-lock') + ' ' : ''}<span class="thw-diary-item-title">${esc(e.title)}</span></span>
        <span class="thw-diary-item-sub">${moodOf(e.mood)?.emoji ? moodOf(e.mood)!.emoji + ' ' : ''}${esc(e.dateLabel)} · ${e.pov === 'char' ? esc(e.author) : '我'}</span>
        <span class="thw-diary-item-prev">${esc(preview)}${e.body.length > 28 ? '…' : ''}</span>
      </span>
    </button>`;
  };
  const body = list.length
    ? Object.keys(groups).map(k => `<div class="thw-diary-mgroup"><div class="thw-diary-mglabel">${esc(k)}</div>${groups[k].map(itemRow).join('')}</div>`).join('')
    : `<div class="thw-diary-list-empty">${iconHtml('fa-book')}<div>还没有日记</div><small>右上「写日记」手写，或「角色日记」让 TA 写下心声。</small></div>`;
  // 心情筛选条
  const moodFilter = DIARY_MOODS.map(m => `<button class="thw-diary-moodf${_filterMood === m.id ? ' on' : ''}" data-diary-fmood="${m.id}" type="button" title="${esc(m.label)}">${m.emoji}</button>`).join('');
  const authors = getAllAuthors();
  const books = getAllBooks();
  const bookBar = books.length ? `<div class="thw-diary-bookbar">
      <button class="thw-chip${!_filterBook ? ' on' : ''}" data-diary-fbook="" type="button">${iconHtml('fa-book')} 全部本子</button>
      ${['默认本', ...books].filter((v, i, a) => a.indexOf(v) === i).map(b => `<button class="thw-chip${_filterBook === b ? ' on' : ''}" data-diary-fbook="${escAttr(b)}" type="button">${esc(b)}</button>`).join('')}
    </div>` : '';
  return `<div class="thw-diary-master">
    <div class="thw-diary-master-head" style="display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid rgba(0,0,0,.06)">
      <span style="font-size:13px;font-weight:700;display:inline-flex;align-items:center;gap:5px">${iconHtml('fa-book')} 日记</span>
      <span style="flex:1"></span>
      <button class="thw-iconbtn" data-diary-new type="button" title="写日记">${iconHtml('fa-pen')}</button>
      <button class="thw-iconbtn" data-diary-ai type="button" title="角色代笔">${iconHtml('fa-feather')}</button>
      <button class="thw-iconbtn" data-diary-ghost type="button" title="代笔今日">${iconHtml('fa-notebook-pen')}</button>
      <button class="thw-iconbtn" data-diary-settings type="button" title="日记设置">${iconHtml('fa-gear')}</button>
    </div>
    <div class="thw-diary-master-top">
      <div class="thw-diary-searchbox"><span class="thw-diary-searchico">${iconHtml('fa-magnifying-glass')}</span><input type="search" class="thw-input thw-diary-search-q" value="${escAttr(_searchQ)}" placeholder="搜日记…"></div>
      <button class="thw-iconbtn" data-diary-review type="button" title="随机回顾一篇">${iconHtml('fa-shuffle')}</button>
    </div>
    <div class="thw-diary-moodbar">
      <button class="thw-diary-moodf${!_filterMood && !_filterTag && !_filterAuthor && !_filterBook ? ' on' : ''}" data-diary-fall type="button">全部</button>
      ${moodFilter}
    </div>
    ${bookBar}
    ${authors.length > 1 ? `<div class="thw-diary-authorbar">${authors.map(a => `<button class="thw-chip${_filterAuthor === a ? ' on' : ''}" data-diary-fauthor="${escAttr(a)}" type="button">${esc(a)}</button>`).join('')}</div>` : ''}
    <div class="thw-diary-list">${body}</div>
  </div>`;
}

// ---- 中列：阅读（纸感书页）----
function readView(id: string): string {
  const e = getEntry(id);
  if (!e) return `<div class="thw-content"><div class="thw-topbar"><span class="thw-eyebrow">日记不存在</span></div></div>`;
  const moodTag = moodChip(e.mood);
  return `<div class="thw-content thw-diary-readwrap">
    <div class="thw-topbar">
      <span class="thw-eyebrow">${iconHtml('fa-book-open')} ${esc(e.dateLabel)}</span>
      <span class="thw-topbar-spacer"></span>
      <button class="thw-iconbtn${e.locked ? ' on' : ''}" data-diary-lock="${escAttr(e.id)}" title="${e.locked ? '已私密锁定（不进同步）' : '设为私密锁定'}">${iconHtml(e.locked ? 'fa-lock' : 'fa-lock-open')}</button>
      <button class="thw-iconbtn" data-diary-edit="${escAttr(e.id)}" title="编辑">${iconHtml('fa-pen')}</button>
      <button class="thw-iconbtn" data-diary-inject="${escAttr(e.id)}" title="带回主聊">${iconHtml('fa-syringe')}</button>
      <button class="thw-iconbtn thw-iconbtn-danger" data-diary-del="${escAttr(e.id)}" title="删除">${iconHtml('fa-trash')}</button>
    </div>
    <div class="thw-content-pad thw-diary-paper-wrap">
      <article class="thw-diary-paper">
        <div class="thw-diary-paper-head">
          <h2 class="thw-diary-paper-title">${esc(e.title)}</h2>
          <div class="thw-diary-paper-meta">
            <span>${e.pov === 'char' ? iconHtml('fa-feather') + ' ' + esc(e.author) + ' 手记' : iconHtml('fa-user-pen') + ' 我的日记'}</span>
            ${e.weather ? `<span>${iconHtml('fa-cloud-sun')} ${esc(e.weather)}</span>` : ''}
            ${moodTag}
            ${e.locked ? `<span class="thw-tag">${iconHtml('fa-lock')} 私密</span>` : ''}
          </div>
        </div>
        <div class="thw-diary-paper-body">${esc(e.body).replace(/\n/g, '<br>')}</div>
        ${e.tags.length ? `<div class="thw-diary-paper-tags">${e.tags.map(t => `<button class="thw-diary-topic" data-diary-ftag="${escAttr(t)}" type="button">#${esc(t)}</button>`).join('')}</div>` : ''}
      </article>
    </div>
  </div>`;
}

// ---- 中列：编辑（写/改）----
function editView(id?: string): string {
  const e = id ? getEntry(id) : undefined;
  // 进入编辑时同步草稿心情/锁
  const mood = _editMood || e?.mood || '';
  const locked = _editLocked;
  const d = _editDraft;   // 未保存草稿（重渲染时保留）
  const vTitle = d?.title ?? e?.title ?? '';
  const vAuthor = d?.author ?? e?.author ?? '';
  const vDate = d?.dateLabel ?? e?.dateLabel ?? (typeof storyDateLabel === 'function' ? storyDateLabel() : '');
  const vWeather = d?.weather ?? e?.weather ?? '';
  const vBody = d?.body ?? e?.body ?? '';
  const vTags = d?.tags ?? (e?.tags || []).join(',');
  const contactList = typeof getContacts === 'function' ? getContacts().filter(c => !c.isUser) : [];
  const authorOpts = ['<option value="">快捷选落款…</option>', '<option value="我">我（主角视角）</option>']
    .concat(contactList.map(c => `<option value="${escAttr(c.name)}">${esc(c.name)}</option>`)).join('');
  const moodOpts = DIARY_MOODS.map(m => `<button class="thw-diary-moodpick${mood === m.id ? ' on' : ''}" data-diary-moodpick="${m.id}" type="button">${m.emoji} ${esc(m.label)}</button>`).join('');
  return `<div class="thw-content thw-diary-editwrap">
    <div class="thw-topbar">
      <button class="thw-iconbtn" data-diary-cancel type="button">${iconHtml('fa-arrow-left')}</button>
      <span class="thw-eyebrow">${e ? '编辑日记' : '写日记'}</span>
      <span class="thw-topbar-spacer"></span>
      <label class="thw-diary-lockrow"><span class="thw-switch"><input type="checkbox" class="thw-diary-ed-lock" ${locked ? 'checked' : ''}><span class="thw-switch-track"></span></span><small>${iconHtml('fa-lock')} 私密锁</small></label>
      <button class="thw-btn-primary thw-btn-mini" data-diary-save="${escAttr(id || '')}" type="button">${iconHtml('fa-check')} 保存</button>
    </div>
    <div class="thw-content-pad thw-diary-paper-wrap">
      <div class="thw-diary-paper thw-diary-paper-edit">
        <input type="text" maxlength="80" class="thw-diary-ed-title" placeholder="标题…" value="${escAttr(vTitle)}">
        <div class="thw-diary-ed-row">
          <input type="text" maxlength="20" class="thw-input thw-diary-ed-author" placeholder="落款（默认：我）" value="${escAttr(vAuthor)}">
          <select class="thw-select thw-diary-ed-author-pick" title="快速选择角色落款" style="max-width:130px">${authorOpts}</select>
          <input type="text" maxlength="32" class="thw-input thw-diary-ed-date" placeholder="日期（如 2026-06-27）" value="${escAttr(vDate)}">
          <input type="text" maxlength="20" class="thw-input thw-diary-ed-weather" placeholder="天气（可空）" value="${escAttr(vWeather)}">
        </div>
        <div class="thw-diary-moodrow">${iconHtml('fa-face-smile')} 心情：${moodOpts}</div>
        <textarea class="thw-diary-ed-body" rows="14" placeholder="今天发生了什么，心里又在想什么……">${esc(vBody)}</textarea>
        <input type="text" maxlength="60" class="thw-input thw-diary-ed-tags" placeholder="标签，逗号分隔（如：思念,日常）" value="${escAttr(vTags)}">
        <input type="text" maxlength="20" class="thw-input thw-diary-ed-book" placeholder="收进哪本（如 情事/梦境，留空＝默认本）" value="${escAttr(d?.book ?? e?.book ?? '')}">
      </div>
    </div>
  </div>`;
}
function centerEmpty(): string {
  return `<div class="thw-content"><div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-book')} 日记本</span></div>
    <div class="thw-content-pad"><div class="thw-empty">${iconHtml('fa-book-open')}<div class="thw-empty-t">翻开一篇日记</div><div class="thw-empty-d">在左侧选一篇日记阅读，或点右下「写日记」开始记录。</div></div></div></div>`;
}

// __DIARY_INSPECTOR__

// 右栏：AI 助手 + 心情轨迹 + 关键词云
function inspectorHtml(): string {
  const curId = _center.name === 'read' ? _center.id : '';
  const hasEntry = !!curId;
  // 心情轨迹（迷你折线，用 5 档高度）
  const trail = getMoodTrail(14);
  const moodH: Record<string, number> = {
    happy: 5, relieved: 4.5, shy: 4, calm: 3.8, longing: 3.2,
    meh: 3, anxious: 2.4, angry: 2.2, down: 1.8, cry: 1,
  };
  const trailBars = trail.length
    ? `<div class="thw-diary-trail">${trail.map(p => { const m = moodOf(p.mood); const h = (moodH[p.mood] || 3) / 5 * 100; return `<span class="thw-diary-trail-bar thw-diary-m-bg-${esc(m?.color || 'lav')}" style="height:${h}%" title="${esc(m?.label || '')}"></span>`; }).join('')}</div>`
    : `<div class="thw-diary-trail-empty">还没有带心情的日记。写日记时标一个心情，这里会长出你的情绪曲线。</div>`;
  // 关键词云
  const cloud = getTagCloud().slice(0, 24);
  const maxN = cloud.length ? cloud[0].n : 1;
  const cloudHtml = cloud.length
    ? `<div class="thw-diary-cloud">${cloud.map(c => { const sz = 0.8 + (c.n / maxN) * 0.8; return `<button class="thw-diary-cloud-tag${_filterTag === c.tag ? ' on' : ''}" data-diary-ftag="${escAttr(c.tag)}" style="font-size:${sz.toFixed(2)}em" type="button">${esc(c.tag)}</button>`; }).join('')}</div>`
    : `<div class="thw-diary-cloud-empty">写得越多，这里的关键词云越丰富。</div>`;
  return `<div class="thw-inspector thw-diary-insp">
    <div class="thw-inspector-head"><span class="thw-inspector-title">${iconHtml('fa-wand-magic-sparkles')} AI 助手</span></div>
    <div class="thw-diary-ai-acts">
      <button class="thw-btn thw-btn-mini" data-diary-ghost type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-notebook-pen')} 代笔今日（我）</button>
      <button class="thw-btn thw-btn-mini" data-diary-ai type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-feather')} 角色代笔…</button>
      <button class="thw-btn thw-btn-mini" data-diary-continue="${escAttr(curId)}" type="button" ${hasEntry && !_busy ? '' : 'disabled'}>${iconHtml('fa-pen')} 续写本篇</button>
      <button class="thw-btn thw-btn-mini" data-diary-polish="${escAttr(curId)}" type="button" ${hasEntry && !_busy ? '' : 'disabled'}>${iconHtml('fa-wand-magic')} 润色本篇</button>
      <button class="thw-btn thw-btn-mini" data-diary-digest="${escAttr(curId)}" type="button" ${hasEntry && !_busy ? '' : 'disabled'}>${iconHtml('fa-tags')} 提取要点/补心情</button>
    </div>
    ${hasEntry ? '' : '<div class="thw-set-hint" style="margin:0 2px 6px">续写/润色/提取要点需要先在左侧打开一篇日记。</div>'}
    <div class="thw-diary-insp-sec"><div class="thw-diary-insp-sectitle">${iconHtml('fa-chart-line')} 心情轨迹</div>${trailBars}</div>
    <div class="thw-diary-insp-sec"><div class="thw-diary-insp-sectitle">${iconHtml('fa-tags')} 关键词云</div>${cloudHtml}</div>
  </div>`;
}

// __DIARY_SETTINGS__

const SET_CATS: ScaffoldCatDef[] = [
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  'auto',
  { id: 'diary', icon: 'fa-book', label: '日记专属' },
  'prompts',
  'api',
  'eco',
  { id: 'data', canon: 'data' },
];
function sliderRow(label: string, hint: string, cls: string, val: number): string {
  const v = normEco(val);
  return `<div class="thw-field"><div class="thw-flabel">${label} <span class="thw-diary-eco-val" data-eco-for="${cls}">${ecoValueText(v)}</span><small>${hint}</small></div>
    <input type="range" min="0" max="100" step="5" class="thw-range ${cls}" value="${v}"></div>`;
}
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
function settingsHtml(): string {
  const navs = scaffoldNavHtml('diary', normalizeScaffoldCats(SET_CATS), _setCat);
  return `<div class="thw-content thw-diary-settings">
    <div class="thw-topbar"><button class="thw-iconbtn" data-diary-set-close type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">${iconHtml('fa-gear')} 日记设置</span></div>
    <div class="thw-diary-set-body">
      <nav class="thw-diary-set-nav">${navs}</nav>
      <div class="thw-diary-set-detail thw-content-pad thw-view-in">${settingsDetailHtml()}</div>
    </div>
  </div>`;
}
function settingsDetailHtml(): string {
  const s = getDiarySettings();
  if (_setCat === 'context') {
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</span></div>
      ${switchRow('参考最近正文', 'AI 写日记时读取最近几楼酒馆正文，更贴合当前发展', 'thw-diary-cfg-floors', s.useFloors)}
      <div class="thw-field"><div class="thw-flabel">读取楼层数<small>参考最近几楼正文</small></div>
        <input type="number" min="0" max="60" class="thw-input thw-diary-cfg-floorcount" value="${s.floorCount}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（条目 → 日记）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（生成日记时作为上下文注入），可跨多本书混选。' : '当前环境无世界书接口。'}</div>
      <div class="thw-diary-wbpick" data-diary-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>
      <div class="thw-set-hint">把日记内容注入酒馆正文/世界书（默认全关）。私密锁定的日记永不注入，心声只留给自己。</div>
      ${switchRow('启用同步', '总开关：关闭后任何「同步到世界书」都不会发生（私密锁日记始终不同步）', 'thw-diary-cfg-sync', s.syncEnabled)}
      ${injectPlanPanelHtml('diary')}
    </div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么，省 token。</div>
      ${apiPlanPanelHtml('diary')}
    </div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('diary');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-diary-pl-row" data-diary-pl-edit="${escAttr(t.id)}" type="button">
      <span class="thw-diary-pl-mid"><span class="thw-diary-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-diary-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-diary-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项 · 破限词已置顶，每个功能独立提示词，点开就地编辑。</div>
      ${rows}</div>`;
  }
  if (_setCat === 'eco') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-fire')} 日记生态浓度</span></div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对代笔今日、角色代笔、续写与润色全部实时生效。</div>
      ${sliderRow('情欲浓度', '低=情感含蓄克制 · 高=私密渴望与身体感受成主线', 'thw-diary-eco-erotic', s.ecoErotic ?? 30)}
      ${sliderRow('感官张力', '低=留白克制 · 高=触感气息与诱惑张力饱满直白', 'thw-diary-eco-carnal', s.ecoCarnal ?? 30)}
      ${sliderRow('日常占比', '低=强情绪爆发 · 高=具体生活肌理铺底克制写实', 'thw-diary-eco-daily', s.ecoDaily ?? 55)}
    </div>`;
  }
  if (_setCat === 'diary') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 日记专属</span></div>
      <div class="thw-field"><div class="thw-flabel">每篇字数<small>角色/代笔日记正文字数目标</small></div>
        <input type="number" min="200" max="4000" step="100" class="thw-input thw-diary-cfg-words" value="${s.wordTarget}"></div>
      <div class="thw-field"><div class="thw-flabel">默认视角<small>新建日记时的默认归属</small></div>
        <select class="thw-input thw-diary-cfg-pov"><option value="char" ${s.defaultPov === 'char' ? 'selected' : ''}>角色</option><option value="player" ${s.defaultPov === 'player' ? 'selected' : ''}>玩家</option></select></div>
      ${switchRow('私密锁日记不进同步', '开启后，标了「私密锁」的日记永不进世界书注入/同步，角色读不到主角心声', 'thw-diary-cfg-lockex', s.lockExcludeSync)}
      <div class="thw-set-hint">私密锁是日记最后的防线——除非你想玩「角色偷看到日记」的反差，否则建议保持开启。</div>
    </div>`;
  }
  if (_setCat === 'auto') {
    const curFloor = getTavernFloorCount();
    const autoOn = (s.autoInterval || 0) > 0;
    if (autoOn) _lastAutoInterval = s.autoInterval;
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bolt')} 楼层自动触发</span></div>
      ${switchRow('启用自动触发', '正文每推进设定楼数，自动写', 'thw-diary-cfg-autoen', autoOn)}
      ${autoOn ? `<div class="thw-field"><div class="thw-flabel">每隔 N 楼（仅启用时生效）<small>正文每推进 N 楼自动让最近角色写一篇</small></div>
        <input type="number" min="1" max="200" class="thw-input thw-diary-cfg-auto" value="${s.autoInterval}"></div>` : ''}
      <div class="thw-set-hint">楼层＝正文总消息数。当前约 ${curFloor} 层，上次记录 ${s.lastFloor} 层。</div>
    </div>`;
  }
  // data（日记正文通过「写入管理」与 PC 注入台控制注入，不挂载空转会话记忆）
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-database')} 数据管理</span></div>
      <div class="thw-set-hint">未上锁的日记可通过「写入管理」或 PC 注入台按需注入正文。清空会移除全部日记，保留设置偏好。</div>
      <button class="thw-btn thw-btn-danger" data-diary-clear type="button">${iconHtml('fa-trash')} 清空日记数据</button>
    </div>`;
}

// __DIARY_SHEETS__

function aiPickInner(): string {
  const cs = getContacts().filter(c => !c.isUser);
  const opts = cs.length
    ? cs.map(c => `<button class="thw-diary-pick" data-diary-pick="${escAttr(c.id)}" type="button"><span class="thw-diary-pick-av">${esc(c.name.slice(0, 1))}</span><span class="thw-diary-pick-mid"><span class="thw-diary-pick-name">${esc(c.name)}</span>${c.persona ? `<span class="thw-diary-pick-desc">${esc(c.persona.slice(0, 40))}</span>` : ''}</span></button>`).join('')
    : '<div class="thw-set-hint" style="padding:12px">还没有具名联系人。可先在微信/通讯录里加载角色，或直接手写日记。</div>';
  return `<div class="thw-set-hint">选一个角色，AI 会代入 TA 的视角、按最近剧情写一篇 TA 的私密日记——多视角日记能拼出关系的全貌。</div><div class="thw-diary-picks">${opts}</div>`;
}
function sheetHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet.kind === 'aiPick') { title = '让谁写日记'; inner = aiPickInner(); }
  return `<div class="thw-wb-sheet-mask" data-diary-sheet-close>
    <div class="thw-card thw-wb-sheet" data-diary-sheet-body>
      <div class="thw-wb-sheet-head"><span>${title}</span><button class="thw-iconbtn" data-diary-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content">${inner}</div>
    </div>
  </div>`;
}
function promptSheetHtml(): string {
  if (!_promptEditId) return '';
  const tpl = listPromptTemplates('diary').find(t => t.id === _promptEditId);
  const varsHtml = (tpl?.vars || []).map(v => `<code>{{${esc(v.key)}}}</code> ${esc(v.desc)}`).join('　');
  return `<div class="thw-wb-sheet-mask" data-diary-prompt-close>
    <div class="thw-card thw-wb-sheet thw-wb-sheet-lg" data-diary-sheet-body>
      <div class="thw-wb-sheet-head"><span>${iconHtml('fa-feather')} ${esc(tpl?.name || '编辑提示词')}</span><button class="thw-iconbtn" data-diary-prompt-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content"><div class="thw-wb-form">
        <div class="thw-set-hint">${esc(tpl?.desc || '')}</div>
        ${varsHtml ? `<div class="thw-wb-prompt-vars">可用占位符：${varsHtml}</div>` : ''}
        <textarea class="thw-textarea thw-diary-prompt-text" rows="12">${esc(getPromptText(_promptEditId))}</textarea>
        ${promptWbBindHtml(_promptEditId)}
        ${aiPromptEditorHtml(_promptEditId)}
        <div class="thw-wb-form-actions">
          <button class="thw-btn" data-diary-prompt-reset="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-rotate-left')} 恢复默认</button>
          <button class="thw-btn-primary" data-diary-prompt-save="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-check')} 保存</button>
        </div>
      </div></div>
    </div>
  </div>`;
}

// __DIARY_RENDER__

function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('diary', { center: _center, sheet: _sheet?.kind, settings: _showSettings });
  if (_showSettings) {
    root.innerHTML = `<div class="thw-app thw-diary-app2"><div class="thw-body">${settingsHtml()}</div>${promptSheetHtml()}</div>`;
    if (_setCat === 'context' && isWorldbookAvailable()) {
      const host = root.querySelector('[data-diary-wbpick-host]') as HTMLElement | null;
      if (host) bindWbPicker(host, () => getDiarySettings().worldbookEntryKeys || [], (keys) => updateDiarySettings({ worldbookEntryKeys: keys }));
    }
    if (_promptEditId) bindPromptWbHost(root);
    return;
  }
  let center: string;
  if (_center.name === 'read') center = readView(_center.id);
  else if (_center.name === 'edit') center = editView(_center.id);
  else center = centerEmpty();
  root.innerHTML = `<div class="thw-app thw-diary-app2">
    <div class="thw-body">
      ${listPanel()}
      ${center}
      ${inspectorHtml()}
    </div>
    ${sheetHtml()}${promptSheetHtml()}
  </div>`;
  if (_promptEditId) bindPromptWbHost(root);
}
function openSheet(s: SheetState): void { _sheet = s; render(); }
function closeSheet(): void { _sheet = null; render(); }
function leaveEdit(next: () => void): void {
  const root = rootEl();
  if (_center.name !== 'edit' || !root?.querySelector('.thw-diary-ed-body')) { next(); return; }
  snapshotEditDraft();
  const saved = _center.id ? getEntry(_center.id) : undefined;
  const draft = _editDraft;
  const changed = !!draft && ['title', 'author', 'weather', 'body', 'book'].some(key =>
    String(draft[key as keyof typeof draft] || '').trim() !== String(saved?.[key as keyof DiaryEntry] || '').trim())
    || !!draft && (draft.tags || '').split(/[,，]/).map(x => x.trim()).filter(Boolean).join(',') !== (saved?.tags || []).join(',')
    || _editMood !== (saved?.mood || '') || _editLocked !== !!saved?.locked;
  if (!changed) { next(); return; }
  void thConfirm({ title: '离开日记草稿', message: '这篇日记有未保存内容。离开会丢弃修改，继续吗？', confirmText: '丢弃修改' }).then(ok => { if (ok && root.isConnected && rootEl() === root) next(); });
}
function openEntry(id: string, saved = false): void {
  const next = () => { _center = { name: 'read' as const, id }; _editDraft = null; _sheet = null; _showSettings = false; render(); };
  if (saved) next(); else leaveEdit(next);
}
function openEdit(id?: string): void { leaveEdit(() => { const e = id ? getEntry(id) : undefined; _editMood = e?.mood || ''; _editLocked = !!e?.locked; _editDraft = null; _center = { name: 'edit', id }; _sheet = null; _showSettings = false; render(); }); }

// __DIARY_GEN__

// 同步一篇日记到世界书（尊重私密锁 + 总开关）。
function maybeSyncEntry(e: DiaryEntry): void {
  const s = getDiarySettings();
  if (!s.syncEnabled || !isFeatureOn('diary', 'syncWb')) return;
  if (e.locked && s.lockExcludeSync) return;   // 私密锁日记不同步
  void runMemorySync({ appId: 'diary', appName: '日记', memType: e.pov === 'char' ? '角色手记' : '我的日记', memKey: 'diary:' + e.id, title: `${e.author}的日记·${e.title}`, content: `【${e.author}的日记】${e.title}\n${e.body}` });
}

function parsePlainDiaryOutput(raw: string, fallbackTitle = '无题'): {
  title: string;
  body: string;
  weather?: string;
  mood?: ReturnType<typeof normMood>;
  tags: string[];
  summary?: string;
} {
  const trimmed = String(raw || '').trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('```')) {
    const obj = parseLooseJson(trimmed);
    if (obj && typeof obj === 'object' && (obj.body || obj.append)) {
      return {
        title: String(obj.title || '').trim() || fallbackTitle,
        body: String(obj.body || obj.append || '').trim(),
        weather: obj.weather ? String(obj.weather).trim() : undefined,
        mood: normMood(obj.mood),
        tags: Array.isArray(obj.tags) ? obj.tags.map((t: any) => String(t).replace(/^#/, '').trim()).filter(Boolean) : [],
        summary: obj.summary ? String(obj.summary).trim() : undefined,
      };
    }
  }
  const lines = trimmed.replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let weather: string | undefined;
  let moodRaw: string | undefined;
  let tags: string[] = [];
  let summary: string | undefined;
  let bodyStart = 0;
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const line = lines[i].trim();
    if (!line) {
      if (bodyStart > 0) { bodyStart = i + 1; break; }
      bodyStart = i + 1;
      continue;
    }
    if (/^[-—=*]{3,}$/.test(line)) { bodyStart = i + 1; break; }
    const m = line.match(/^(?:标题|title)\s*[:：]\s*(.+)$/i);
    if (m) { title = m[1].replace(/^《|》$/g, '').trim(); bodyStart = i + 1; continue; }
    const w = line.match(/^(?:天气|weather)\s*[:：]\s*(.+)$/i);
    if (w) { weather = w[1].trim() || undefined; bodyStart = i + 1; continue; }
    const md = line.match(/^(?:心情|情绪|mood)\s*[:：]\s*(.+)$/i);
    if (md) { moodRaw = md[1].trim(); bodyStart = i + 1; continue; }
    const tg = line.match(/^(?:标签|tags?)\s*[:：]\s*(.+)$/i);
    if (tg) { tags = tg[1].split(/[、,，\s#/]+/).map(x => x.trim()).filter(Boolean).slice(0, 6); bodyStart = i + 1; continue; }
    const sm = line.match(/^(?:要点|摘要|summary)\s*[:：]\s*(.+)$/i);
    if (sm) { summary = sm[1].trim() || undefined; bodyStart = i + 1; continue; }
    if (i === 0 && /^#{1,3}\s+/.test(line)) { title = line.replace(/^#{1,3}\s+/, '').replace(/^《|》$/g, '').trim(); bodyStart = i + 1; continue; }
    break;
  }
  const body = lines.slice(bodyStart).join('\n').trim() || trimmed;
  return {
    title: title || fallbackTitle,
    body,
    weather,
    mood: normMood(moodRaw),
    tags,
    summary,
  };
}

// 角色视角日记
async function genCharDiary(contactId: string): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('diary', 'write')) { thToast('「角色视角日记」已在 API 设置中关闭', 'warn'); return false; }
  const c = getContacts().find(x => x.id === contactId);
  if (!c) return false;
  _sheet = null; _busy = true; render();
  try {
    const s = getDiarySettings();
    const contactWb = await buildContactWbContext(c.id).catch(() => '');
    const personaParts = [
      c.persona?.trim() || '（无详细设定，按其名字与最近剧情合理代入。）',
      c.relationship?.trim() ? `与主角关系：${c.relationship.trim()}` : '',
      c.appearance?.trim() ? `外貌特征：${c.appearance.trim()}` : '',
      contactWb ? `【本作绑定角色档案，供参考界定，勿逐字复述】\n${contactWb}` : '',
    ].filter(Boolean).join('\n');
    const system = getPromptText('diary.write')
      .replace(/\{\{author\}\}/g, c.name)
      .replace('{{persona}}', personaParts)
      .replace('{{worldBlock}}', worldInfoBlock() + recentDiariesBlock('char', c.name))
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{wordTarget\}\}/g, String(s.wordTarget));
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: diaryJailbreak(), user: '请写这篇日记。', shouldStream: false, promptId: 'diary.write', qualityBlocks: QUALITY_PROSE });
    const parsed = parsePlainDiaryOutput(out);
    if (!parsed.body) throw new Error('日记生成为空，请重试');
    const e = addEntry({ title: parsed.title, body: parsed.body, author: c.name, pov: 'char', dateLabel: storyDateLabel(), weather: parsed.weather, mood: parsed.mood, tags: parsed.tags, summary: parsed.summary });
    maybeSyncEntry(e);
    thToast(`${c.name} 写下了一篇日记`, 'success');
    openEntry(e.id);
    return true;
  } catch (err) { if (err instanceof Error && err.name === 'StaleWorldRequestError') return false; console.error('[diary] genCharDiary', err); thToast('生成失败，请检查 API 设置', 'error'); return false; }
  finally { _busy = false; render(); }
}

// 代笔今日（我的视角）
async function genGhost(): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('diary', 'ghost')) { thToast('「代笔今日」已在 API 设置中关闭', 'warn'); return; }
  _sheet = null; _busy = true; render();
  try {
    const s = getDiarySettings();
    const targetDate = _seedDateLabel.trim() || storyDateLabel();
    const system = getPromptText('diary.ghost')
      .replace(/\{\{dateLabel\}\}/g, targetDate)
      .replace('{{seed}}', _seedText.trim() || '（今天没有特别的日历事件，凭最近剧情发挥。）')
      .replace('{{worldBlock}}', worldInfoBlock() + recentDiariesBlock('player'))
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{wordTarget\}\}/g, String(s.wordTarget));
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: diaryJailbreak(), user: '请代笔今天的日记。', shouldStream: false, promptId: 'diary.ghost', qualityBlocks: QUALITY_PROSE });
    const parsed = parsePlainDiaryOutput(out);
    if (!parsed.body) throw new Error('代笔结果为空，请重试');
    const e = addEntry({ title: parsed.title, body: parsed.body, author: '我', pov: 'player', dateLabel: targetDate, weather: parsed.weather, mood: parsed.mood, tags: parsed.tags, summary: parsed.summary });
    _seedText = '';
    _seedDateLabel = '';
    maybeSyncEntry(e);
    thToast('已代笔今天的日记', 'success');
    openEntry(e.id);
  } catch (err) { if (err instanceof Error && err.name === 'StaleWorldRequestError') return; console.error('[diary] genGhost', err); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 续写
async function genContinue(id: string): Promise<void> {
  if (_busy || !id) return;
  if (!isFeatureOn('diary', 'continue')) { thToast('「续写」已在 API 设置中关闭', 'warn'); return; }
  const e = getEntry(id);
  if (!e) return;
  _busy = true; render();
  try {
    const system = getPromptText('diary.continue')
      .replace(/\{\{author\}\}/g, e.author).replace('{{title}}', e.title)
      .replace('{{body}}', e.body).replace('{{worldBlock}}', worldInfoBlock()).replace('{{eco}}', ecoDirective());
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: diaryJailbreak(), user: '请续写。', shouldStream: false, promptId: 'diary.continue', qualityBlocks: QUALITY_PROSE });
    const parsed = parsePlainDiaryOutput(out, e.title);
    const append = parsed.body.trim();
    if (!append) throw new Error('续写结果为空，请重试');
    updateEntry(id, { body: e.body + '\n\n' + append });
    thToast('已续写', 'success');
    openEntry(id);
  } catch (err) { if (err instanceof Error && err.name === 'StaleWorldRequestError') return; console.error('[diary] genContinue', err); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 润色
async function genPolish(id: string): Promise<void> {
  if (_busy || !id) return;
  if (!isFeatureOn('diary', 'polish')) { thToast('「润色」已在 API 设置中关闭', 'warn'); return; }
  const e = getEntry(id);
  if (!e) return;
  const ok = await thConfirm({ title: '润色这篇日记', message: '将用润色后的版本覆盖当前正文（标题可能微调）。继续？', confirmText: '润色' });
  if (!ok) return;
  _busy = true; render();
  try {
    const system = getPromptText('diary.polish')
      .replace(/\{\{author\}\}/g, e.author).replace('{{title}}', e.title).replace('{{body}}', e.body).replace('{{eco}}', ecoDirective());
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: diaryJailbreak(), user: '请润色。', shouldStream: false, promptId: 'diary.polish', qualityBlocks: QUALITY_PROSE });
    const parsed = parsePlainDiaryOutput(out, e.title);
    if (parsed.body) { updateEntry(id, { body: parsed.body, title: parsed.title || e.title }); thToast('已润色', 'success'); openEntry(id); }
    else thToast('润色结果为空', 'error');
  } catch (err) { if (err instanceof Error && err.name === 'StaleWorldRequestError') return; console.error('[diary] genPolish', err); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 提取要点 / 补心情标注
async function genDigest(id: string): Promise<void> {
  if (_busy || !id) return;
  if (!isFeatureOn('diary', 'digest')) { thToast('「提取要点」已在 API 设置中关闭', 'warn'); return; }
  const e = getEntry(id);
  if (!e) return;
  _busy = true; render();
  try {
    const system = getPromptText('diary.digest').replace('{{title}}', e.title).replace('{{body}}', e.body);
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: diaryJailbreak(), user: '请提取要点。', shouldStream: false, promptId: 'diary.digest' });
    const obj = parseLooseJson(out);
    const tags = Array.isArray(obj?.tags) ? obj.tags.map((t: any) => String(t).replace(/^#/, '')) : e.tags;
    const mood = normMood(obj?.mood) || e.mood;
    const summary = (obj?.summary || '').toString().trim();
    // 合并标签（去重），补心情；摘要入库（供注入/回看）
    const merged = [...new Set([...(e.tags || []), ...tags])];
    updateEntry(id, { tags: merged, mood, summary: summary || e.summary });
    thToast(summary ? `要点：${summary}` : '已补全心情与关键词', 'success');
    openEntry(id);
  } catch (err) { if (err instanceof Error && err.name === 'StaleWorldRequestError') return; console.error('[diary] genDigest', err); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 把 AI 给的心情词归一到 mood id
function normMood(v: any): string | undefined {
  const s = String(v || '').trim();
  if (!s) return undefined;
  const m = DIARY_MOODS.find(x => x.label === s || x.id === s || s.includes(x.label));
  return m?.id;
}

// __DIARY_EVENTS__

function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._diaryBound) return;
  (root as any)._diaryBound = true;

  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (root.querySelector('.thw-diary-ed-body')) snapshotEditDraft();
    if ((_sheet || _promptEditId) && onSheetClick(t, ev)) return;

    // 设置内联面板
    if (t.closest('[data-wbsync-app]')) { if (bindWbSyncPanel(ev as Event)) return; }
    if (t.closest('[data-apiplan-app]')) { const reset = t.closest('[data-apiplan-reset]'); if (bindApiPlanPanel(ev as Event)) { if (reset) render(); return; } }
    if (t.closest('[data-inj-app]')) { if (bindInjectPlanPanel(ev as Event)) return; }

    // 设置开关
    if (t.closest('[data-diary-settings]')) { _showSettings = true; render(); return; }
    if (t.closest('[data-diary-set-close]')) { _showSettings = false; render(); return; }
    const setCat = t.closest('[data-diary-setcat]') as HTMLElement | null;
    if (setCat) {
      _setCat = setCat.getAttribute('data-diary-setcat') || 'context';
      patchSettingsDetail({
        root: rootEl(), detailSel: '.thw-diary-set-detail', navSel: '[data-diary-setcat]',
        navAttr: 'data-diary-setcat', navOnClass: 'thw-nav-on', cat: _setCat, html: settingsDetailHtml(),
        rebind: (detail) => {
          if (_setCat === 'context' && isWorldbookAvailable()) {
            const host = detail.querySelector('[data-diary-wbpick-host]') as HTMLElement | null;
            if (host) bindWbPicker(host, () => getDiarySettings().worldbookEntryKeys || [], (keys) => updateDiarySettings({ worldbookEntryKeys: keys }));
          }
        },
      });
      return;
    }

    // 轨 / AI 助手按钮
    if (t.closest('[data-diary-new]')) { openEdit(); return; }
    if (t.closest('[data-diary-ai]')) { openSheet({ kind: 'aiPick' }); return; }
    if (t.closest('[data-diary-ghost]')) { void genGhost(); return; }
    const cont = t.closest('[data-diary-continue]') as HTMLElement | null;
    if (cont) { void genContinue(cont.getAttribute('data-diary-continue') || ''); return; }
    const pol = t.closest('[data-diary-polish]') as HTMLElement | null;
    if (pol) { void genPolish(pol.getAttribute('data-diary-polish') || ''); return; }
    const dig = t.closest('[data-diary-digest]') as HTMLElement | null;
    if (dig) { void genDigest(dig.getAttribute('data-diary-digest') || ''); return; }

    // 列表筛选
    if (t.closest('[data-diary-fall]')) { _filterTag = null; _filterAuthor = null; _filterMood = null; _filterBook = null; render(); return; }
    if (t.closest('[data-diary-review]')) { const e = randomEntry(false); if (e) openEntry(e.id); else thToast('还没有可回顾的日记', 'info'); return; }
    const fbook = t.closest('[data-diary-fbook]') as HTMLElement | null;
    if (fbook) { const b = fbook.getAttribute('data-diary-fbook') || ''; _filterBook = b ? (_filterBook === b ? null : b) : null; render(); return; }
    const fmood = t.closest('[data-diary-fmood]') as HTMLElement | null;
    if (fmood) { const m = fmood.getAttribute('data-diary-fmood'); _filterMood = _filterMood === m ? null : m; render(); return; }
    const ftag = t.closest('[data-diary-ftag]') as HTMLElement | null;
    if (ftag) { _filterTag = ftag.getAttribute('data-diary-ftag'); _filterAuthor = null; _filterMood = null; render(); return; }
    const fau = t.closest('[data-diary-fauthor]') as HTMLElement | null;
    if (fau) { const a = fau.getAttribute('data-diary-fauthor'); _filterAuthor = _filterAuthor === a ? null : a; render(); return; }

    // 打开 / 编辑 / 删除 / 锁 / 取消 / 保存
    const open = t.closest('[data-diary-open]') as HTMLElement | null;
    if (open) { openEntry(open.getAttribute('data-diary-open') || ''); return; }
    const edit = t.closest('[data-diary-edit]') as HTMLElement | null;
    if (edit) { openEdit(edit.getAttribute('data-diary-edit') || undefined); return; }
    if (t.closest('[data-diary-cancel]')) {
      leaveEdit(() => {
        _editDraft = null;
        if (_center.name === 'edit' && _center.id) openEntry(_center.id, true);
        else { _center = { name: 'empty' }; render(); }
      });
      return;
    }
    const del = t.closest('[data-diary-del]') as HTMLElement | null;
    if (del) { const id = del.getAttribute('data-diary-del') || ''; void thConfirm({ title: '删除日记', message: '删除这篇日记？', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteEntry(id); _center = { name: 'empty' }; render(); } }); return; }
    const lock = t.closest('[data-diary-lock]') as HTMLElement | null;
    if (lock) { const now = toggleLock(lock.getAttribute('data-diary-lock') || ''); thToast(now ? '已设为私密（不进同步）' : '已取消私密', 'success'); render(); return; }
    // 把这篇日记加入注入暂存夹
    const inject = t.closest('[data-diary-inject]') as HTMLElement | null;
    if (inject) {
      const e = getEntry(inject.getAttribute('data-diary-inject') || '');
      if (e) {
        // 私密锁的日记必须同时阻断手动暂存；否则它虽被自动注入链路过滤，
        // 仍可通过这里绕过保护进入注入暂存夹。
        if (!syncAllowed(e)) {
          thToast('已开启「私密锁日记不进同步」，请先在日记设置关闭该开关或解除私密锁', 'warn');
          return;
        }
        addToStash('diary', `日记·${e.title}`, `${e.dateLabel}${e.weather ? ' · ' + e.weather : ''}\n${e.title}\n${e.body || ''}`);
        thToast(backfeedToastText(e.title), 'success');
      }
      return;
    }
    const moodPick = t.closest('[data-diary-moodpick]') as HTMLElement | null;
    if (moodPick) { snapshotEditDraft(); const m = moodPick.getAttribute('data-diary-moodpick') || ''; _editMood = _editMood === m ? '' : m; render(); return; }
    const save = t.closest('[data-diary-save]') as HTMLElement | null;
    if (save) { doSave(save.getAttribute('data-diary-save') || ''); return; }

    // 提示词条目
    const plEdit = t.closest('[data-diary-pl-edit]') as HTMLElement | null;
    if (plEdit) { _promptEditId = plEdit.getAttribute('data-diary-pl-edit') || ''; render(); return; }

    // 记忆管理
    if (t.closest('[data-diary-set-memory]')) { try { openSessionMemory('diary'); } catch (e) { void e; } return; }
    if (t.closest('[data-amem-app]')) { if (bindAppMemPanel(ev as Event)) return; }

    // 清空
    if (t.closest('[data-diary-clear]')) { void thConfirm({ title: '清空日记数据', message: '删除全部日记？保留设置。不可恢复。', danger: true, confirmText: '清空' }).then(ok => { if (ok) { clearAll(); _center = { name: 'empty' }; _showSettings = false; render(); thToast('已清空', 'success'); } }); return; }
  });

  let _searchTimer: ReturnType<typeof setTimeout> | null = null;
  let _searchComposing = false;
  const scheduleDiarySearch = (inp: HTMLInputElement) => {
    _searchQ = inp.value;
    if (_searchTimer) clearTimeout(_searchTimer);
    _searchTimer = setTimeout(() => {
      _searchTimer = null;
      const focused = rootEl()?.ownerDocument?.activeElement === inp;
      const prevPos = inp.selectionStart;
      render();
      if (focused) {
        const nextInp = rootEl()?.querySelector<HTMLInputElement>('.thw-diary-search-q');
        if (nextInp) { nextInp.focus(); if (prevPos != null) try { nextInp.setSelectionRange(prevPos, prevPos); } catch { /* ignore */ } }
      }
    }, 200);
  };
  root.addEventListener('compositionstart', (ev) => {
    if ((ev.target as HTMLElement)?.classList?.contains('thw-diary-search-q')) _searchComposing = true;
  });
  root.addEventListener('compositionend', (ev) => {
    const t = ev.target as HTMLInputElement | null;
    if (t?.classList?.contains('thw-diary-search-q')) { _searchComposing = false; scheduleDiarySearch(t); }
  });
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.matches('[class*="thw-diary-ed-"]')) snapshotEditDraft();
    if (t.classList.contains('thw-diary-search-q')) {
      if (_searchComposing || (ev as InputEvent).isComposing) return;
      scheduleDiarySearch(t as HTMLInputElement);
    }
    const ecoCls = ['thw-diary-eco-erotic', 'thw-diary-eco-carnal', 'thw-diary-eco-daily'].find(c => t.classList.contains(c));
    if (ecoCls) { const lbl = rootEl()?.querySelector(`[data-eco-for="${ecoCls}"]`); if (lbl) lbl.textContent = ecoValueText(normEco((t as HTMLInputElement).value)); }
  });
  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (t && t.classList.contains('thw-diary-search-q') && (ev as KeyboardEvent).key === 'Enter' && !_searchComposing) {
      if (_searchTimer) { clearTimeout(_searchTimer); _searchTimer = null; }
      _searchQ = (t as HTMLInputElement).value; render();
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (t.closest('[data-wbsync-app]')) { bindWbSyncPanelChange(ev as Event); }
    if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev as Event); }
    if (t.closest('[data-inj-app]')) { bindInjectPlanPanelChange(ev as Event); }
    if (t.closest('[data-amem-app]')) { bindAppMemPanel(ev as Event); }
    if (t.classList.contains('thw-diary-ed-lock')) { _editLocked = (t as HTMLInputElement).checked; return; }
    if (t.classList.contains('thw-diary-ed-author-pick')) {
      const val = (t as HTMLSelectElement).value;
      if (val) {
        const inp = rootEl()?.querySelector('.thw-diary-ed-author') as HTMLInputElement | null;
        if (inp) inp.value = val;
        snapshotEditDraft();
        (t as HTMLSelectElement).value = '';
      }
      return;
    }
    if (t.classList.contains('thw-diary-cfg-floors')) { updateDiarySettings({ useFloors: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-diary-cfg-floorcount')) { updateDiarySettings({ floorCount: Math.max(0, Math.min(60, Number((t as HTMLInputElement).value) || 8)) }); return; }    if (t.classList.contains('thw-diary-cfg-autoen')) {
      const on = (t as HTMLInputElement).checked;
      updateDiarySettings({ autoInterval: on ? (_lastAutoInterval > 0 ? _lastAutoInterval : 20) : 0 });
      render(); return;
    }
    if (t.classList.contains('thw-diary-cfg-auto')) { const n = Math.max(1, Math.min(200, Number((t as HTMLInputElement).value) || 1)); _lastAutoInterval = n; updateDiarySettings({ autoInterval: n }); return; }
    if (t.classList.contains('thw-diary-cfg-words')) { updateDiarySettings({ wordTarget: Math.max(200, Math.min(4000, Number((t as HTMLInputElement).value) || 1000)) }); return; }
    if (t.classList.contains('thw-diary-cfg-pov')) { updateDiarySettings({ defaultPov: (t as HTMLSelectElement).value === 'player' ? 'player' : 'char' }); return; }
    if (t.classList.contains('thw-diary-cfg-lockex')) { updateDiarySettings({ lockExcludeSync: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-diary-cfg-sync')) { updateDiarySettings({ syncEnabled: (t as HTMLInputElement).checked }); render(); return; }
    const ecoMap: Record<string, 'ecoErotic' | 'ecoCarnal' | 'ecoDaily'> = { 'thw-diary-eco-erotic': 'ecoErotic', 'thw-diary-eco-carnal': 'ecoCarnal', 'thw-diary-eco-daily': 'ecoDaily' };
    for (const cls in ecoMap) { if (t.classList.contains(cls)) { updateDiarySettings({ [ecoMap[cls]]: normEco((t as HTMLInputElement).value, 0) } as any); return; } }
  });
}

function doSave(id: string): void {
  const r = rootEl();
  const title = (r?.querySelector('.thw-diary-ed-title') as HTMLInputElement | null)?.value?.trim() || '';
  const author = (r?.querySelector('.thw-diary-ed-author') as HTMLInputElement | null)?.value?.trim() || '我';
  const dateLabel = (r?.querySelector('.thw-diary-ed-date') as HTMLInputElement | null)?.value?.trim() || storyDateLabel();
  const weather = (r?.querySelector('.thw-diary-ed-weather') as HTMLInputElement | null)?.value?.trim() || '';
  const body = (r?.querySelector('.thw-diary-ed-body') as HTMLTextAreaElement | null)?.value?.trim() || '';
  const tags = ((r?.querySelector('.thw-diary-ed-tags') as HTMLInputElement | null)?.value || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
  const book = (r?.querySelector('.thw-diary-ed-book') as HTMLInputElement | null)?.value?.trim() || undefined;
  const mood = _editMood || undefined;
  const locked = _editLocked;
  if (!title && !body) { thToast('写点什么再保存吧', 'warn'); return; }
  _editDraft = null;   // 保存后清草稿
  if (id) {
    updateEntry(id, { title: title || '无题', author, dateLabel, weather, body, tags, mood, locked, book });
    thToast('已更新', 'success'); openEntry(id, true);
  } else {
    const pov = author !== '我' ? 'char' : 'player';
    const e = addEntry({ title: title || '无题', body, author, pov, dateLabel, weather, mood, locked, tags, book });
    thToast('已保存', 'success'); openEntry(e.id, true);
  }
}

function onSheetClick(t: HTMLElement, e: Event): boolean {
  // 提示词编辑浮层
  if (_promptEditId) {
    if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-diary-sheet-body]')) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-diary-prompt-text')) return true; _promptEditId = null; render(); return true; }
    const pClose = t.closest('[data-diary-prompt-close]') as HTMLElement | null;
    if (pClose && pClose.tagName === 'BUTTON') { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-diary-prompt-text')) return true; _promptEditId = null; render(); return true; }
    // AI 重写这条提示词（写回 textarea，不直接落库）
    const _peTa = rootEl()?.querySelector('.thw-diary-prompt-text') as HTMLTextAreaElement | null;
    if (_peTa && bindAiPromptEditor(e, () => _peTa.value, (text) => { _peTa.value = text; })) return true;
    const saveBtn = t.closest('[data-diary-prompt-save]') as HTMLElement | null;
    if (saveBtn) {
      const txt = _peTa?.value ?? '';
      if (!txt.trim()) { thToast('提示词不能为空；需要默认内容时请点恢复默认', 'warn'); return true; }
      setPromptOverride(saveBtn.getAttribute('data-diary-prompt-save') || '', txt); _promptEditId = null; render(); thToast('已保存提示词', 'success'); return true;
    }
    const resetBtn = t.closest('[data-diary-prompt-reset]') as HTMLElement | null;
    if (resetBtn) { const id = resetBtn.getAttribute('data-diary-prompt-reset') || ''; if (!confirmPromptDraftDiscard(rootEl(), id, '.thw-diary-prompt-text')) return true; resetPrompt(id); render(); thToast('已恢复默认', 'success'); return true; }
    if (t.closest('[data-diary-sheet-body]')) return true;
    return false;
  }
  if (!_sheet) return false;
  if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-diary-sheet-body]')) { closeSheet(); return true; }
  const closeBtn = t.closest('[data-diary-sheet-close]') as HTMLElement | null;
  if (closeBtn && closeBtn.tagName === 'BUTTON') { closeSheet(); return true; }
  if (_sheet.kind === 'aiPick') {
    const pick = t.closest('[data-diary-pick]') as HTMLElement | null;
    if (pick) { void genCharDiary(pick.getAttribute('data-diary-pick') || ''); return true; }
  }
  if (t.closest('[data-diary-sheet-body]')) return true;
  return false;
}

// 优先挑选在场 NPC，否则在通讯录联系人之间轮转（避免永远只抽 contacts[0]）
function pickAutoDiaryContact(): string | null {
  const cs = getContacts().filter(c => !c.isUser);
  if (!cs.length) return null;
  const lastId = getDiarySettings().lastAutoContactId || '';
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const npc = (data && typeof data === 'object') ? (data['NPC'] || {}) : {};
    const onStage = cs.filter(c => npc[c.name]?.['是否在场'] === true);
    if (onStage.length) {
      const idx = onStage.findIndex(c => c.id === lastId);
      return onStage[(idx + 1) % onStage.length].id;
    }
  } catch (e) { void e; }
  const idx = cs.findIndex(c => c.id === lastId);
  return cs[(idx + 1) % cs.length].id;
}

// 楼层自动触发
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger('diary')) return;   // 全局急停
  const s = getDiarySettings();
  if (!s.autoInterval || s.autoInterval <= 0) return;
  const cur = getTavernFloorCount();
  if (cur - s.lastFloor >= s.autoInterval) {
    const cid = pickAutoDiaryContact();
    if (cid) void genCharDiary(cid).then(ok => { if (ok) updateDiarySettings({ lastFloor: cur, lastAutoContactId: cid }); });
  }
}

// ==================== 入口 ====================
function openApp(skipAuto = false): void {
  openModal2(`${iconHtml('fa-book')} 日记`, phoneShellHtml({ rid: RID, appClass: 'th-diary' }), {
    maxWidth: DIARY_MODAL_MAXW, reset: true, revive: () => openApp(), phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  if (!skipAuto) maybeAutoTrigger();
}
export function openDiary(skipAuto = false): void {
  if (_ghostTimer) { clearTimeout(_ghostTimer); _ghostTimer = null; }
  _center = { name: 'empty' }; _sheet = null; _showSettings = false; _filterTag = null; _filterAuthor = null; _filterMood = null; _searchQ = ''; openApp(skipAuto);
}
// 供日历「生成今日日记」联动：带当日素材种子打开日记并直接代笔（跳过自动触发避免抢占 _busy 锁）。
export function openDiaryWithSeed(p: { dateLabel?: string; seed?: string }): void {
  _seedText = p.seed || '';
  _seedDateLabel = p.dateLabel || '';
  openDiary(true);
  // 打开后直接代笔今日（用种子）
  if (_ghostTimer) clearTimeout(_ghostTimer);
  _ghostTimer = setTimeout(() => { _ghostTimer = null; void genGhost(); }, 60);
}

registerWorldApp({
  id: 'diary', name: '日记', icon: 'fa-book',
  accent: 'linear-gradient(135deg,#8b5cf6,#ec4899)', order: 120, open: openDiary,
  wbKeys: () => { try { return getDiarySettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } },
});

// 自动触发登记
registerAutoAgent({
  id: 'diary', name: '日记', icon: 'fa-book', desc: '每 N 楼自动生成一篇角色日记',
  getInterval: () => { try { return getDiarySettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { if (n > 0) _lastAutoInterval = n; updateDiarySettings({ autoInterval: n }); },
  getLastFloor: () => { try { return getDiarySettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { const cid = pickAutoDiaryContact(); if (cid) void genCharDiary(cid).then(ok => { if (ok) updateDiarySettings({ lastAutoContactId: cid }); }); },
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_diary__ = { openDiary, openDiaryWithSeed };
} catch (e) { void e; }











// ============================================================================
// theater.ts — 小剧场 · 平行番外与互动切片工坊（v2 去舞台化重构版）
//
// 核心定位：脱离酒馆正史、零污染主线的平行番外 / IF 线 / 脑洞切片 / 特殊文体沙盒。
// 关键升级：
//   1. 彻底清除“演舞台剧/拍戏/NG/剧评打分/院线海报/台下弹幕”异化，回归流畅文学与多载体阅读；
//   2. 完全本地化 8 大类 126 张精选原创灵感卡 + 单条自由写梗/粘贴即玩 + 我的自建卡；
//   3. 统一自由开篇台：任意组合 4 档正史关联、{{user}} 本人登场开关、AU 临时身份、载体、篇幅与 1d100 命运骰子；
//   4. 真流式生成（shouldStream + onStreamToken）+ Owner Guard 防切聊串台 + 智能滚动守卫；
//   5. 底部常驻玩家下场互动框（防误触软引导标签）+ 3 分支走向 + 附意见重写 + 独立滚动前情提要防失忆；
//   6. 全屏无干扰阅读（Esc 退出）+ Markdown 战报导出（含可选主角名打码）+ 可选「一键精装排版」。
// ============================================================================
import { esc, escAttr, qs } from '../../lib/dom-utils';
import { getRoot, getTavernChatId } from '../../lib/tavern-api';
import { openModal2 } from '../../lib/status-bar-bridge';
import { thToast, thConfirm, thPrompt, thChoose } from '../../lib/world/ui-kit';
import { worldRuntime } from '../../lib/runtime-scope';
import { phoneShellHtml, startPhoneClock } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { renderEcoScopeNotice } from '../../lib/world/eco-kit';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView, floorDeltaSince } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getContacts, getEffectiveUserProfile, buildContactWbContext } from '../../lib/world/contacts';
import { getActors as getEvoActors } from '../../lib/world/evolution-store';
import { getAiStyleList } from '../../lib/ai-summary-store';
import { getWorldApiPresetNames as getApiPresetNames } from '../../lib/world/world-api';
import { chatGenerate, readTavernFloors, parseLooseJson, getTavernFloorCount, onStreamToken, StaleWorldRequestError } from '../../lib/world/ai-chat';
import { appendToInputDraft } from '../../lib/world/input-draft-inject';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable } from '../../lib/world/worldbook';
import { registerPromptTemplate, getPromptText, isPromptOverridden, getPromptTemplate } from '../../lib/world/world-prompts';
import { QUALITY_PROSE } from '../../lib/world/prompt-kit';
import { registerApiPlan, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { imageWordsDirective, genderDirective } from '../../lib/world/world-globals';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  promptListPanelHtml, promptEditPanelHtml, bindPromptPanelClick, bindPromptWbHost,
} from './world-app-settings';
import { normalizeScaffoldCats, scaffoldNavHtml, type ScaffoldCatDef } from './settings-scaffold';
import {
  getPlays, getPlay, createPlay, updatePlay, deletePlay, clearDraftPlays,
  addAct, updateAct, deleteAct, truncateAfter,
  getTheaterConfig, saveTheaterConfig,
  getCustomCards, saveCustomCard, deleteCustomCard,
  THEATER_DRAFT_CAP,
  type Play, type Act, type PlayActor, type ExtendMode,
} from '../../lib/world/theater-store';
import {
  THEATER_PRESETS, THEATER_TONES, CARRIER_META, LENGTH_TIERS,
  getTheaterPreset, theaterPresetGroups, getTheaterTone, getToneInject,
  searchTheaterPresets, pickRandomPreset, rollFateDice, theaterFragmentIds, buildPresetPromptBlueprint,
  type PlayPreset, type CastStrategy, type TheaterCarrier, type LengthTier,
} from '../../lib/world/theater-presets';
import {
  renderProseHtml, sanitizePolishedHtml, normalizePastedPrompt, exportPlayMarkdown,
} from '../../lib/world/theater-renderer';

const THR_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-thr-app-root';
const APP_ID = 'theater';

let _busy = false;
let _stream = '';
let _activeReqToken = 0;

// ==================== 提示词模板注册 ====================
registerPromptTemplate({
  id: 'theater.jailbreak', appId: APP_ID, appName: '小剧场', name: '应用边界（前置规则）',
  desc: '作用于小剧场全部生成；界定正史之外的平行番外与切片规则，锁住人设与文笔质感。',
  vars: [],
  default: '小剧场平行番外创作规则：\n'
    + '- 本空间是脱离正史、不计入主线存档的独立平行番外/IF 线/脑洞切片沙盒；所有登场角色（含玩家「我」）的性格、语气、性别与习惯严格贴合设定，绝不 OOC。\n'
    + '- 用具体感官、动作、对白与潜台词写出真实沉浸感，严禁拆成“旁白：/台词：/舞台提示：”式的舞台剧台本，严禁空洞梗概与作文式收尾。\n'
    + '- 直接输出最终中文正文（或对应载体文本），不要输出解释说明、代码块围栏或思维步骤。',
});

registerPromptTemplate({
  id: 'theater.prose.open', appId: APP_ID, appName: '小剧场', name: '开篇·直出番外正文',
  desc: '根据灵感命题、角色设定、阅读载体与篇幅档位直接生成流式番外开篇。',
  vars: [
    { key: 'title', desc: '本篇标题' },
    { key: 'cast', desc: '登场角色与人设（含 AU 临时身份）' },
    { key: 'promptText', desc: '核心脑洞 / 灵感命题' },
    { key: 'carrierRule', desc: '阅读载体格式要求' },
    { key: 'lengthGuide', desc: '目标篇幅指导' },
    { key: 'toneBlock', desc: '基调透镜与放飞度' },
    { key: 'extendBlock', desc: '与酒馆正文的关联说明' },
    { key: 'refBlock', desc: '正文背景参考（若开启）' },
    { key: 'fateBlock', desc: '可选命运骰子结果' },
  ],
  default: '请为小剧场番外《{{title}}》撰写开篇正文。\n\n'
    + '登场角色：\n{{cast}}\n\n'
    + '核心命题与情境：\n{{promptText}}\n\n'
    + '载体与文体要求：{{carrierRule}}\n'
    + '篇幅要求：{{lengthGuide}}\n\n'
    + '{{toneBlock}}\n\n{{fateBlock}}{{extendBlock}}{{refBlock}}'
    + '直接从具体瞬间、感官细节或一句贴合人设的开口切入画面，自然立住角色神态与情绪张力，末尾留出可供玩家接续互动的自然余地。直接输出正文，不要重复标题。',
});

registerPromptTemplate({
  id: 'theater.prose.continue', appId: APP_ID, appName: '小剧场', name: '续写·玩家互动与推进下一节',
  desc: '承接前情提要、最近正文与玩家下场输入继续流式写作。',
  vars: [
    { key: 'cast', desc: '登场角色' },
    { key: 'promptText', desc: '本篇核心命题' },
    { key: 'carrierRule', desc: '载体格式要求' },
    { key: 'lengthGuide', desc: '篇幅要求' },
    { key: 'toneBlock', desc: '基调与放飞度' },
    { key: 'summaryBlock', desc: '前情提要（长篇防失忆）' },
    { key: 'recentText', desc: '最近完整正文' },
    { key: 'userInputBlock', desc: '玩家下场发言/动作或走向提示' },
  ],
  default: '承接前文自然续写下一节，把情境、情绪或关系往前推进实质一步，绝不原地打转或复述上节。\n\n'
    + '登场角色：\n{{cast}}\n\n'
    + '本篇命题：{{promptText}}\n载体要求：{{carrierRule}}\n篇幅要求：{{lengthGuide}}\n{{toneBlock}}\n\n'
    + '{{summaryBlock}}已写正文：\n{{recentText}}\n\n{{userInputBlock}}'
    + '接住玩家刚给出的动作、对白或指令（若玩家留空则自然顺承推进），保持角色性格与细节连贯，不越权替玩家做关键抉择。直接输出新增正文。',
});

registerPromptTemplate({
  id: 'theater.prose.rewrite', appId: APP_ID, appName: '小剧场', name: '重写·按意见重做指定节',
  desc: '结合玩家修改意见重新生成指定段落，保持前情衔接。',
  vars: [
    { key: 'cast', desc: '登场角色' },
    { key: 'carrierRule', desc: '载体格式要求' },
    { key: 'toneBlock', desc: '基调与放飞度' },
    { key: 'beforeText', desc: '此前正文' },
    { key: 'targetText', desc: '待重写原节' },
    { key: 'hint', desc: '玩家修改意见' },
  ],
  default: '请根据修改意见重写下面这一节正文，保持人物性格、设定与此前情节连贯。\n\n'
    + '登场角色：\n{{cast}}\n载体要求：{{carrierRule}}\n{{toneBlock}}\n\n'
    + '此前内容：\n{{beforeText}}\n\n原节内容：\n{{targetText}}\n\n修改意见：{{hint}}\n\n'
    + '直接输出重写后的这一节完整中文正文，不要附带说明。',
});

registerPromptTemplate({
  id: 'theater.branch', appId: APP_ID, appName: '小剧场', name: '分支·生成 3 个走向选项',
  desc: '基于当前局面抛出 3 个情绪与后果截然不同的下一步走向。',
  vars: [
    { key: 'cast', desc: '登场角色' },
    { key: 'promptText', desc: '本篇命题' },
    { key: 'toneBlock', desc: '基调' },
    { key: 'recentText', desc: '最近正文' },
  ],
  default: '基于当前进展，为玩家提供 3 个看点与走向截然不同的后续分支选项。\n\n'
    + '登场角色：\n{{cast}}\n命题：{{promptText}}\n{{toneBlock}}\n\n当前正文：\n{{recentText}}\n\n'
    + '每项 12~26 字，分别指向亲近升温、趣味插曲与意外反转等不同路径，不替玩家拍板。\n'
    + '直接输出纯 JSON：{"options":["走向一","走向二","走向三"]}',
});

registerPromptTemplate({
  id: 'theater.prose.summary', appId: APP_ID, appName: '小剧场', name: '前情提要·长篇防失忆压缩',
  desc: '把较早的番外段落凝练为 200~300 字客观前情，仅限本篇使用，绝不污染主记忆池。',
  vars: [{ key: 'prevSummary', desc: '已有前情' }, { key: 'chunk', desc: '需要并入的早期段落' }],
  default: '请把下方平行番外的较早情节凝练为 180~280 字客观前情提要，记清核心设定、关键事件、人物关系与未完伏笔，严禁编造新事件。\n\n'
    + '已有前情：{{prevSummary}}\n\n新增归档段落：\n{{chunk}}',
});

registerPromptTemplate({
  id: 'theater.prose.polish', appId: APP_ID, appName: '小剧场', name: '可选精装排版（受限语义）',
  desc: '在不增删改写原文字词的前提下，用 5 个受限语义 class 做轻盈精装排版。',
  vars: [{ key: 'content', desc: '待排版完整正文' }],
  default: '请为下方已定稿的番外正文做轻量精装排版。\n'
    + '硬性要求：\n'
    + '1. 必须完整保留每一个原始汉字与标点，严禁增删、改写或总结情节；\n'
    + '2. 仅允许使用 <p class="th-thr-prose">、<hr class="th-thr-break">、<blockquote class="th-thr-inset">（信件/纸条/引用）、<p class="th-thr-aside">（轻声旁注/PS）、<span class="th-thr-emph">（情绪重音）这 5 个 class；\n'
    + '3. 严禁写 style 属性、<style>、<script> 或任何其他 class；直接输出 HTML 片段，无围栏。\n\n原文：\n{{content}}',
});

registerPromptTemplate({
  id: 'theater.poster', appId: APP_ID, appName: '小剧场', name: '画面意象·提炼一句封面描述',
  desc: '为本篇番外提炼一句干净的中文静态画面意象描述。',
  vars: [{ key: 'title', desc: '标题' }, { key: 'cast', desc: '登场角色' }, { key: 'recentText', desc: '正文摘要' }],
  default: '为小剧场番外《{{title}}》提炼一句安静有氛围感的中文静态画面意象描述。\n登场角色：{{cast}}\n正文参考：{{recentText}}\n直接输出一段中文画面描述，不加引号和解释。',
});

// ==================== API 利用计划（保留既有 contract gate：title & poster）====================
registerApiPlan({
  appId: APP_ID, appName: '小剧场',
  features: [
    { id: 'play',     name: '开篇生成',     desc: '流式生成平行番外开篇正文', defaultOn: true, standalone: true },
    { id: 'title',    name: '自动润色标题', desc: '无自定义标题时结合首段提炼更贴切标题', defaultOn: true, standalone: false },
    { id: 'continue', name: '互动续写',     desc: '玩家下场发言或点击继续生成下一节', defaultOn: true, standalone: true },
    { id: 'branch',   name: '走向分支',     desc: '生成 3 个不同走向供选择', defaultOn: true, standalone: true },
    { id: 'reroll',   name: '重写本节',     desc: '附修改意见重新生成指定段落', defaultOn: true, standalone: true },
    { id: 'summary',  name: '长篇防失忆',   desc: '超过 3 节自动压缩本篇前情提要', defaultOn: true, standalone: false },
    { id: 'polish',   name: '一键精装排版', desc: '可选按需对完结篇章做语义精装排版', defaultOn: true, standalone: true },
    { id: 'poster',   name: '画面意象描述', desc: '可选提炼一句番外意象画面描述', defaultOn: true, standalone: true },
  ],
  counts: [],
});

function actPlainLine(a: Act): string {
  if (a.kind === '玩家') return `【玩家下场】${a.text}`;
  if (a.kind === '台词' && a.speaker) return `${a.speaker}：${a.text}`;
  return a.text;
}

// ==================== 注入片段登记（默认全关，严格隔离至非正史桶）====================
registerInjectPlan({
  appId: APP_ID, appName: '小剧场',
  segments: [
    {
      id: 'lastPlay', name: '勾选番外（非正史参考）', kind: 'direction',
      desc: '仅把显式带回的平行番外作为梦境/灵感参考，绝不混入正史与共享记忆池。',
      module: '番外切片',
      what: '玩家显式选定的正史之外平行番外片段，仅作氛围与幻想参考，并非正史事实。',
      guide: '可偶尔借其氛围或玩笑呼应，不得当成正史真实发生的共同经历或既成关系。',
      scope: {
        label: '选择要作为参考的番外',
        list: () => getPlays().filter(p => p.acts.length).map(p => ({ id: p.id, label: p.title, hint: `${p.acts.length}节` })),
      },
      build: (scopeIds) => {
        const list = getPlays().filter(p => p.acts.length && (scopeIds ? scopeIds.includes(p.id) : true)).slice(0, scopeIds ? 10 : 1);
        if (!list.length) return null;
        const body = list.map(p => `【正史之外·平行番外】《${p.title}》\n${p.acts.filter(a => a.kind !== '分支').slice(-2).map(actPlainLine).join('\n').slice(0, 600)}`).join('\n\n');
        return { body, meta: { 篇数: String(list.length), 性质: '正史之外·非正史参考' } };
      },
    },
  ],
});

// ==================== 视图与状态 ====================
type NavTab = 'library' | 'create' | 'fav' | 'detail' | 'settings';
type SheetState =
  | null
  | { kind: 'compose' }
  | { kind: 'director'; playId: string }
  | { kind: 'actEdit'; playId: string; actId: string }
  | { kind: 'prompt'; id: string };

type DraftPlay = {
  title: string;
  presetKey: string;
  type: Play['type'];
  carrier: TheaterCarrier;
  lengthTier: LengthTier;
  toneKey: string;
  riot: number;
  r18: boolean;
  includeUser: boolean;
  promptText: string;
  extendMode: ExtendMode;
  floorCount: number;
  actors: PlayActor[];
  fateRoll?: { roll: number; label: string; hint: string };
  seriesId?: string;
  episode?: number;
  prevSummary?: string;
};

let _nav: NavTab = 'library';
let _playId: string | null = null;
let _sheet: SheetState = null;
let _draft: DraftPlay | null = null;
let _search = '';
let _createSearch = '';
let _createGroup = 'all';
let _groupBySeries = false;
let _fullscreen = false;
let _usePolishedView = false;
let _lastRandomKey = '';
let _setCat = 'general';
let _autoRecommendPreset: PlayPreset | null = null;
let _playerInputDraft = '';

function rootEl(): HTMLElement | null { return qs('#' + RID); }

// ==================== 角色候选聚合（默认纳入玩家本人 + 联系人 + 在场/离场 NPC + 演化角色）====================
type Candidate = PlayActor & { onScene?: boolean; badge: string };

function readUserActor(): PlayActor {
  const up = getEffectiveUserProfile();
  const name = up.name || '我';
  const bits = [
    up.gender ? `性别：${up.gender}` : '',
    up.appearance ? `外观：${up.appearance.slice(0, 80)}` : '',
    up.persona ? up.persona.slice(0, 180) : '',
  ].filter(Boolean);
  return { source: 'user', ref: 'user:self', name, persona: bits.join('；') };
}

function collectCandidates(): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const c of getContacts().filter(x => !x.isUser && !x.archived)) {
    if (!c.name || seen.has(c.name)) continue;
    seen.add(c.name);
    out.push({
      source: 'contact', ref: `contact:${c.id}`, name: c.name,
      persona: [c.relationship ? `与玩家关系：${c.relationship}` : '', c.persona || ''].filter(Boolean).join('；'),
      badge: '联系人',
    });
  }
  try {
    const b = (window as any).__thStatusBarData || (getRoot() as any)?.__thStatusBarData;
    const d = b?.getCurrentData?.();
    const npcs = (d && typeof d === 'object') ? (d['NPC'] || {}) : {};
    for (const [name, info] of Object.entries<any>(npcs)) {
      if (!name || !info) continue;
      const onScene = info['是否在场'] === true;
      const hit = out.find(x => x.name === name);
      if (hit) { hit.onScene = onScene; if (onScene) hit.badge = '在场'; continue; }
      seen.add(name);
      const persona = [
        info['身份'] ? `身份：${info['身份']}` : '',
        info['性格'] ? `性格：${info['性格']}` : '',
        info['当前情绪状态与心情'] ? `近况心境：${String(info['当前情绪状态与心情']).slice(0, 40)}` : '',
        info['基础外貌'] ? `外貌：${String(info['基础外貌']).slice(0, 80)}` : '',
        info['简介'] || info['描述'] || '',
      ].filter(Boolean).join('；');
      out.push({ source: 'npc', ref: `npc:${name}`, name, persona, onScene, badge: onScene ? '在场' : '离场' });
    }
  } catch { /* ignore */ }
  try {
    for (const a of getEvoActors()) {
      if (!a.name || a.source === 'world') continue;
      const last = a.timeline[a.timeline.length - 1]?.summary || '';
      const hit = out.find(x => x.name === a.name);
      if (hit) {
        if (last) hit.persona = [hit.persona, `近期离场动态：${last.slice(0, 80)}`].filter(Boolean).join('；');
        continue;
      }
      seen.add(a.name);
      out.push({
        source: 'world', ref: `world:${a.id}`, name: a.name,
        persona: [a.persona || '', last ? `近期离场动态：${last.slice(0, 80)}` : ''].filter(Boolean).join('；'),
        badge: '演化线',
      });
    }
  } catch { /* ignore */ }
  return out;
}

function autoPickActors(strategy: CastStrategy, preferredNames?: string[]): PlayActor[] {
  const cands = collectCandidates();
  if (preferredNames?.length) {
    const picked = preferredNames.map(n => cands.find(c => c.name === n) || { source: 'custom' as const, ref: `custom:${n}`, name: n, persona: '' });
    if (picked.length) return picked.map(({ source, ref, name, persona }) => ({ source, ref, name, persona }));
  }
  const on = cands.filter(c => c.onScene);
  let chosen: Candidate[];
  if (strategy === 'onScene') chosen = on.length ? on.slice(0, 3) : cands.slice(0, 2);
  else if (strategy === 'harem') chosen = (on.length >= 2 ? on : cands).slice(0, 4);
  else if (strategy === 'pair' || strategy === 'main') chosen = (on.length ? on : cands).slice(0, 1);
  else chosen = (on.length ? on : cands).slice(0, 2);
  return chosen.map(({ source, ref, name, persona }) => ({ source, ref, name, persona }));
}

// ==================== Prompt 拼装 ====================
function buildCastText(p: Pick<Play, 'actors' | 'includeUser'>): string {
  const lines: string[] = [];
  if (p.includeUser !== false) {
    const u = readUserActor();
    lines.push(`- ${u.name}（玩家本人 / 「我」${u.persona ? '；' + u.persona : ''}）`);
  }
  for (const a of p.actors) {
    const roleBit = a.role ? `｜本篇身份：${a.role}` : '';
    const perBit = a.persona ? `｜设定：${a.persona.slice(0, 160)}` : '';
    lines.push(`- ${a.name}${roleBit}${perBit}`);
  }
  return lines.length ? lines.join('\n') : '- 结合当前角色卡与玩家人设自然登场';
}

async function buildCastWithWbText(p: Pick<Play, 'actors' | 'includeUser'>): Promise<string> {
  const base = buildCastText(p);
  const contacts = getContacts();
  const docs: string[] = [];
  let total = 0;
  for (const a of p.actors.slice(0, 3)) {
    const ct = contacts.find(c => !c.isUser && (c.id === a.ref || `contact:${c.id}` === a.ref || c.name === a.name));
    if (!ct || !ct.wbKeys?.length) continue;
    const wb = await buildContactWbContext(ct.id).catch(() => '');
    if (!wb) continue;
    const clip = wb.slice(0, 1100);
    if (total + clip.length > 2800) break;
    docs.push(`【${ct.name}·角色档案】\n${clip}`);
    total += clip.length;
  }
  return docs.length ? `${base}\n\n【登场角色绑定档案，供对齐性格与口吻】\n${docs.join('\n\n')}` : base;
}

function buildToneBlock(p: Pick<Play, 'toneKey' | 'riot' | 'r18'>): string {
  const cfg = getTheaterConfig();
  const tone = getTheaterTone(p.toneKey);
  const inj = getToneInject(p.toneKey);
  const riotDesc = p.riot < 30 ? '克制写实、细腻克己' : p.riot < 65 ? '鲜活自然、张弛有度' : '脑洞大开、节奏爽快';
  const r18Line = p.r18
    ? (cfg.r18On ? '【情感尺度】深夜亲密向已开启，可细腻刻画升温张力与贴近感。' : '【情感尺度】保持暧昧撩人、心跳拉扯与留白，不越界写露骨细节。')
    : '';
  const styleHit = cfg.styleId && cfg.styleId !== 'default' ? getAiStyleList().find(s => s.id === cfg.styleId) : undefined;
  const extra = [
    styleHit?.systemSuffix ? `【复用写作风格·${styleHit.name}】${styleHit.systemSuffix}` : '',
    cfg.tonePrompt ? `【笔调补充】${cfg.tonePrompt}` : '',
    genderDirective(),
  ].filter(Boolean).join('\n');
  return `【基调：${tone.name}】${inj}\n【放飞度 ${p.riot}/100】${riotDesc}${r18Line ? '\n' + r18Line : ''}${extra ? '\n' + extra : ''}`;
}

function buildExtendBlock(p: Pick<Play, 'extendMode' | 'prevSummary'>): string {
  const parts: string[] = [];
  if (p.prevSummary) parts.push(`【前篇承接（同设定续篇）】\n${p.prevSummary}\n`);
  if (p.extendMode === 'context') parts.push('【与正史关系】仅借用近期酒馆正文里的人物关系、称呼与近况底色，在独立平行时空展开本次灵感，不推进正史。\n');
  else if (p.extendMode === 'from') parts.push('【与正史关系】紧承下方酒馆正文此刻停下的画面自然延伸一段私密余韵，不改写正史主线结果。\n');
  else if (p.extendMode === 'branch') parts.push('【与正史关系】从下方酒馆正文的关键节点岔入一条平行 IF 线，推演截然不同的走向。\n');
  else if (p.extendMode === 'after') parts.push('【与正史关系】设想在下方酒馆正文告一段落之后的安静时光展开后续切片。\n');
  return parts.join('\n');
}

function recentStoryText(p: Play, take = 3): string {
  const list = p.acts.filter(a => a.kind !== '分支').slice(-take);
  return list.map((a, idx) => {
    if (a.kind === '玩家') return `【玩家下场（${a.speaker || '我'}）】${a.text}`;
    if (a.kind === '台词' && a.speaker) return `${a.speaker}：「${a.text}」`;
    return `【第 ${Math.max(1, p.acts.length - list.length + idx + 1)} 节】\n${a.text}`;
  }).join('\n\n');
}

function fill(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? '');
}

// ==================== 流式推送与 Owner Guard（60ms 节流避免逐 token O(N²) 重排）====================
let _streamFlushTimer: ReturnType<typeof setTimeout> | null = null;
function flushStreamLive(): void {
  _streamFlushTimer = null;
  const root = rootEl();
  if (!root) return;
  const box = root.querySelector('[data-thr-stream-body]') as HTMLElement | null;
  if (box) {
    const p = _playId ? getPlay(_playId) : null;
    box.innerHTML = renderProseHtml(_stream, p?.carrier || 'prose') || '<p class="th-thr-p">正在落笔……</p>';
    const scroller = root.querySelector('.th-thr-detail-scroll') as HTMLElement | null;
    if (scroller && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 140) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }
}
function pushStreamLive(text: string): void {
  _stream = text;
  if (_streamFlushTimer !== null) return;
  _streamFlushTimer = setTimeout(flushStreamLive, 60);
}

function makeOwner(playId: string): { token: number; chatId: string; playId: string; valid: () => boolean } {
  const token = ++_activeReqToken;
  const chatId = getTavernChatId() || '';
  return {
    token, chatId, playId,
    valid: () => _activeReqToken === token && (getTavernChatId() || '') === chatId && !!getPlay(playId),
  };
}

// ==================== 核心生成链路（真流式 + 防失忆 + 防串台）====================
async function runOpenProse(playId: string): Promise<void> {
  if (!isFeatureOn(APP_ID, 'play')) { thToast('「开篇生成」已在 API 设置中关闭', 'warn'); return; }
  if (_busy) { thToast('正在生成中，请稍候或点击停止', 'warn'); return; }
  const p = getPlay(playId);
  if (!p) return;
  const owner = makeOwner(playId);
  _busy = true; _stream = '';
  render();

  let off: (() => void) | null = null;
  try {
    const cfg = getTheaterConfig();
    const carrier = CARRIER_META[p.carrier || 'prose'] || CARRIER_META.prose;
    const len = LENGTH_TIERS[p.lengthTier || 'medium'] || LENGTH_TIERS.medium;
    const userName = readUserActor().name;
    const charNames = p.actors.map(a => a.name);
    const cleanPrompt = normalizePastedPrompt(p.promptText || p.tagline || p.title, userName, charNames);
    const refFloors = p.useFloors && p.floorCount > 0 ? readTavernFloors(p.floorCount) : '';
    const refBlock = refFloors ? `【酒馆近期正文参考（仅对齐人设、称呼与处境，勿机械复述）】\n${refFloors}\n\n` : '';
    const fateBlock = p.fateRoll ? `【命运骰子 · ${p.fateRoll.roll}/100 · ${p.fateRoll.label}】${p.fateRoll.hint}\n\n` : '';

    const castText = await buildCastWithWbText(p);
    if (!owner.valid()) return;
    const system = fill(getPromptText('theater.prose.open'), {
      title: p.title,
      cast: castText,
      promptText: cleanPrompt || '围绕当前角色展开一段贴合人设的平行日常切片。',
      carrierRule: carrier.prompt,
      lengthGuide: len.guide,
      toneBlock: buildToneBlock(p),
      extendBlock: buildExtendBlock(p),
      refBlock,
      fateBlock,
    });

    off = onStreamToken(pushStreamLive);
    const raw = await chatGenerate({
      system,
      user: `请开始撰写《${p.title}》的开篇正文。`,
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: true,
      jailbreak: getPromptText('theater.jailbreak'),
      qualityBlocks: QUALITY_PROSE,
      promptId: 'theater.prose.open',
      actionId: 'theater.prose.open',
      appId: APP_ID,
    });
    if (!owner.valid()) return;
    const text = String(raw || '').trim();
    if (!text) { thToast('未生成有效正文', 'error'); return; }
    addAct(playId, { kind: '正文', text });
    // 若开启「自动润色标题」且标题是默认占位名，从首句自动提炼简短副标题
    if (isFeatureOn(APP_ID, 'title')) {
      if (!p.tagline || p.title === '自由小剧场') {
        const firstLine = text.replace(/^[#>*\s]+/, '').split(/[。\n！？!?]/)[0].trim().slice(0, 28);
        if (firstLine) updatePlay(playId, { tagline: p.tagline || firstLine });
      }
    }
    thToast('番外开篇已生成', 'success');
  } catch (e) {
    if (!owner.valid() || e instanceof StaleWorldRequestError) return;
    thToast('生成失败：' + (e instanceof Error ? e.message : String(e)), 'error');
  } finally {
    off?.();
    if (_activeReqToken === owner.token) { _busy = false; _stream = ''; render(); }
  }
}

async function runContinueProse(playId: string, userLine?: string, mode: 'act' | 'direction' = 'act'): Promise<void> {
  if (!isFeatureOn(APP_ID, 'continue')) { thToast('「互动续写」已在 API 设置中关闭', 'warn'); return; }
  if (_busy) { thToast('正在生成中，请稍候', 'warn'); return; }
  const p0 = getPlay(playId);
  if (!p0) return;

  const trimmed = String(userLine || '').trim();
  if (trimmed && mode === 'act') {
    addAct(playId, { kind: '玩家', speaker: readUserActor().name, text: trimmed });
  }
  const p = getPlay(playId);
  if (!p) return;

  const owner = makeOwner(playId);
  _busy = true; _stream = '';
  render();

  let off: (() => void) | null = null;
  try {
    const cfg = getTheaterConfig();
    const carrier = CARRIER_META[p.carrier || 'prose'] || CARRIER_META.prose;
    const len = LENGTH_TIERS[p.lengthTier || 'medium'] || LENGTH_TIERS.medium;
    const summaryBlock = p.runningSummary ? `【前情提要（请保持连贯，勿推翻）】\n${p.runningSummary}\n\n` : '';
    const userInputBlock = trimmed
      ? (mode === 'act'
          ? `【玩家刚刚亲自下场行动/发言（${readUserActor().name}）】\n${trimmed}\n请紧接这句玩家互动写出角色们的真实反应与局面推进。\n\n`
          : `【玩家给出的走向指示】\n${trimmed}\n请按此方向推进下一节。\n\n`)
      : '【推进方式】玩家未指定额外输入，请自然顺承当前情绪与伏笔往下推进一节。\n\n';

    const castText = await buildCastWithWbText(p);
    if (!owner.valid()) return;
    const system = fill(getPromptText('theater.prose.continue'), {
      cast: castText,
      promptText: p.promptText || p.title,
      carrierRule: carrier.prompt,
      lengthGuide: len.guide,
      toneBlock: buildToneBlock(p),
      summaryBlock,
      recentText: recentStoryText(p, 4),
      userInputBlock,
    });

    off = onStreamToken(pushStreamLive);
    const raw = await chatGenerate({
      system,
      user: '请继续撰写下一节正文。',
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: true,
      jailbreak: getPromptText('theater.jailbreak'),
      qualityBlocks: QUALITY_PROSE,
      promptId: 'theater.prose.continue',
      actionId: 'theater.prose.continue',
      appId: APP_ID,
    });
    if (!owner.valid()) return;
    const text = String(raw || '').trim();
    if (!text) { thToast('续写返回空内容', 'error'); return; }
    addAct(playId, { kind: '正文', text });
    // 长篇防失忆：非分支段落超过 4 节时，静默刷新本篇专属 runningSummary（绝不污染共享记忆池）
    const latest = getPlay(playId);
    if (latest && isFeatureOn(APP_ID, 'summary')) {
      const contentActs = latest.acts.filter(a => a.kind !== '分支');
      if (contentActs.length >= 4 && contentActs.length % 2 === 0) {
        void refreshRunningSummary(playId);
      }
    }
  } catch (e) {
    if (!owner.valid() || e instanceof StaleWorldRequestError) return;
    thToast('续写失败：' + (e instanceof Error ? e.message : String(e)), 'error');
  } finally {
    off?.();
    if (_activeReqToken === owner.token) { _busy = false; _stream = ''; render(); }
  }
}

async function refreshRunningSummary(playId: string): Promise<void> {
  const p = getPlay(playId);
  if (!p) return;
  const contentActs = p.acts.filter(a => a.kind !== '分支');
  if (contentActs.length < 4) return;
  const older = contentActs.slice(0, -2).slice(-3).map(a => a.text.slice(0, 320)).join('\n\n');
  if (!older) return;
  try {
    const cfg = getTheaterConfig();
    const sys = fill(getPromptText('theater.prose.summary'), {
      prevSummary: p.runningSummary || '（无）',
      chunk: older,
    });
    const sum = await chatGenerate({
      system: sys,
      user: '请输出压缩后的客观前情提要。',
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: false,
      promptId: 'theater.prose.summary',
      actionId: 'theater.prose.summary',
      appId: APP_ID,
    });
    const clean = String(sum || '').trim();
    if (clean && getPlay(playId)) updatePlay(playId, { runningSummary: clean.slice(0, 420) });
  } catch { /* silent background summary */ }
}

async function runRewriteAct(playId: string, actId: string, hint: string): Promise<void> {
  if (!isFeatureOn(APP_ID, 'reroll')) { thToast('「重写本节」已在 API 设置中关闭', 'warn'); return; }
  if (_busy) { thToast('正在生成中，请稍候', 'warn'); return; }
  const p = getPlay(playId);
  if (!p) return;
  const idx = p.acts.findIndex(a => a.id === actId);
  if (idx < 0) return;
  const target = p.acts[idx];
  const owner = makeOwner(playId);
  _busy = true; _stream = '';
  render();

  let off: (() => void) | null = null;
  try {
    const cfg = getTheaterConfig();
    const carrier = CARRIER_META[p.carrier || 'prose'] || CARRIER_META.prose;
    const before = p.acts.slice(Math.max(0, idx - 3), idx).filter(a => a.kind !== '分支').map(a => a.text).join('\n\n');
    const system = fill(getPromptText('theater.prose.rewrite'), {
      cast: buildCastText(p),
      carrierRule: carrier.prompt,
      toneBlock: buildToneBlock(p),
      beforeText: before || '（本节为开篇）',
      targetText: target.text,
      hint: hint.trim() || '换一种更自然有张力的节奏与细节重新写这一节',
    });

    off = onStreamToken(pushStreamLive);
    const raw = await chatGenerate({
      system,
      user: '请按修改意见重写本节。',
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: true,
      jailbreak: getPromptText('theater.jailbreak'),
      qualityBlocks: QUALITY_PROSE,
      promptId: 'theater.prose.rewrite',
      actionId: 'theater.prose.rewrite',
      appId: APP_ID,
    });
    if (!owner.valid()) return;
    const text = String(raw || '').trim();
    if (!text) { thToast('重写返回空内容', 'error'); return; }
    updateAct(playId, actId, { text, kind: target.kind === '玩家' ? '玩家' : '正文' });
    thToast('已重写本节', 'success');
  } catch (e) {
    if (!owner.valid()) return;
    thToast('重写失败：' + (e instanceof Error ? e.message : String(e)), 'error');
  } finally {
    off?.();
    if (_activeReqToken === owner.token) { _busy = false; _stream = ''; render(); }
  }
}

async function runBranches(playId: string): Promise<void> {
  if (!isFeatureOn(APP_ID, 'branch')) { thToast('「走向分支」已在 API 设置中关闭', 'warn'); return; }
  if (_busy) return;
  const p = getPlay(playId);
  if (!p) return;
  const owner = makeOwner(playId);
  _busy = true; render();
  try {
    const cfg = getTheaterConfig();
    const system = fill(getPromptText('theater.branch'), {
      cast: buildCastText(p),
      promptText: p.promptText || p.title,
      toneBlock: buildToneBlock(p),
      recentText: recentStoryText(p, 3),
    });
    const raw = await chatGenerate({
      system,
      user: '请生成 3 个不同的后续走向选项，只输出 JSON。',
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: false,
      promptId: 'theater.branch',
      actionId: 'theater.branch',
      appId: APP_ID,
    });
    if (!owner.valid()) return;
    const obj = parseLooseJson(raw);
    const options = Array.isArray(obj?.options) ? obj.options.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 3) : [];
    if (!options.length) { thToast('未生成有效分支', 'warn'); return; }
    addAct(playId, { kind: '分支', text: '选择接下来的走向', branchOptions: options });
  } catch (e) {
    if (!owner.valid()) return;
    thToast('生成分支失败：' + (e instanceof Error ? e.message : String(e)), 'error');
  } finally {
    if (_activeReqToken === owner.token) { _busy = false; render(); }
  }
}

async function runPolishTypeset(playId: string): Promise<void> {
  if (!isFeatureOn(APP_ID, 'polish')) { thToast('「一键精装排版」已在 API 设置中关闭', 'warn'); return; }
  if (_busy) return;
  const p = getPlay(playId);
  if (!p) return;
  const fullPlain = p.acts.filter(a => a.kind !== '分支').map(a => a.text).join('\n\n').trim();
  if (!fullPlain) { thToast('暂无正文可排版', 'info'); return; }
  const owner = makeOwner(playId);
  _busy = true; render();
  thToast('正在进行受限语义精装排版…', 'info');
  try {
    const cfg = getTheaterConfig();
    const system = fill(getPromptText('theater.prose.polish'), { content: fullPlain });
    const raw = await chatGenerate({
      system,
      user: '请保留全部原文字词并输出受限语义排版 HTML。',
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: false,
      promptId: 'theater.prose.polish',
      actionId: 'theater.prose.polish',
      appId: APP_ID,
    });
    if (!owner.valid()) return;
    const safe = sanitizePolishedHtml(raw, fullPlain);
    if (!safe) {
      thToast('精装排版未通过安全/完整性校验，已保持纯净原版视图', 'warn');
      return;
    }
    updatePlay(playId, { polishedHtml: safe });
    _usePolishedView = true;
    _busy = false;
    render();
    const scroller = rootEl()?.querySelector('.th-thr-detail-scroll') as HTMLElement | null;
    if (scroller) scroller.scrollTop = 0;
    thToast('精装排版已完成，随时可切回标准视图', 'success');
  } catch (e) {
    if (!owner.valid()) return;
    thToast('精装排版失败：' + (e instanceof Error ? e.message : String(e)), 'error');
  } finally {
    if (_activeReqToken === owner.token && _busy) { _busy = false; render(); }
  }
}

async function runVisualImagery(playId: string): Promise<void> {
  if (!isFeatureOn(APP_ID, 'poster')) { thToast('「画面意象描述」已在 API 设置中关闭', 'warn'); return; }
  if (_busy) return;
  const p = getPlay(playId);
  if (!p) return;
  const owner = makeOwner(playId);
  _busy = true; render();
  try {
    const cfg = getTheaterConfig();
    const system = fill(getPromptText('theater.poster'), {
      title: p.title,
      cast: buildCastText(p),
      recentText: recentStoryText(p, 2).slice(0, 600),
    }) + '\n' + imageWordsDirective();
    const raw = await chatGenerate({
      system,
      user: '请输出一句静态画面意象描述。',
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: false,
      promptId: 'theater.poster',
      actionId: 'theater.poster',
      appId: APP_ID,
    });
    if (!owner.valid()) return;
    const desc = String(raw || '').trim();
    if (desc) { updatePlay(playId, { posterDesc: desc }); thToast('已生成画面意象', 'success'); }
  } catch (e) {
    if (!owner.valid()) return;
    thToast('生成意象失败：' + (e instanceof Error ? e.message : String(e)), 'error');
  } finally {
    if (_activeReqToken === owner.token) { _busy = false; render(); }
  }
}

// ==================== 视图渲染 ====================
function railHtml(): string {
  const plays = getPlays();
  const favN = plays.filter(p => p.favorite || p.pinned).length;
  const item = (tab: NavTab, ico: string, label: string, cnt?: number) =>
    `<button class="th-thr-nav${_nav === tab ? ' on' : ''}" data-thr-nav="${tab}" type="button">
      ${iconHtml(ico)}<span>${esc(label)}</span>${cnt != null ? `<em>${cnt}</em>` : ''}
    </button>`;
  return `<aside class="th-thr-rail">
    <div class="th-thr-brand">${iconHtml('fa-book-open')} <b>小剧场</b></div>
    ${item('library', 'fa-scroll', '番外书架', plays.length)}
    ${item('create', 'fa-wand-magic-sparkles', '灵感工坊', THEATER_PRESETS.length)}
    ${item('fav', 'fa-heart', '永久收藏', favN)}
    ${item('settings', 'fa-gear', '设置')}
    <div class="th-thr-rail-foot">
      <button class="th-thr-randbtn" data-thr-random type="button" title="从 126 张本地灵感卡中随机抽一张（填进开篇台，确认后再生成）">${iconHtml('fa-dice-three')} 随机灵感</button>
    </div>
  </aside>`;
}

function playCardHtml(p: Play): string {
  const tone = getTheaterTone(p.toneKey);
  const carrier = CARRIER_META[p.carrier || 'prose'] || CARRIER_META.prose;
  const cast = p.actors.map(a => a.name).join(' · ') || '随正文角色';
  const lastContent = [...p.acts].reverse().find(a => a.kind !== '分支')?.text || '';
  const excerpt = lastContent.replace(/\s+/g, ' ').slice(0, 76);
  const contentCnt = p.acts.filter(a => a.kind !== '分支').length;
  return `<article class="th-thr-card-v2" data-thr-open="${esc(p.id)}">
    <div class="th-thr-card-v2-hd">
      <div class="th-thr-card-v2-title">
        ${p.pinned ? `<span class="th-thr-badge is-pin">${iconHtml('fa-thumbtack')}</span>` : ''}
        ${p.favorite ? `<span class="th-thr-badge is-fav">${iconHtml('fa-heart')}</span>` : `<span class="th-thr-badge">草稿</span>`}
        <b>${esc(p.title)}</b>
        ${p.episode ? `<span class="th-thr-badge">续篇 ${p.episode}</span>` : ''}
      </div>
      <div class="th-thr-card-v2-ops">
        <button class="th-thr-ibtn" data-thr-del="${esc(p.id)}" type="button" title="删除">${iconHtml('fa-trash')}</button>
      </div>
    </div>
    <div class="th-thr-card-v2-meta">
      <span>${iconHtml(carrier.icon)} ${esc(carrier.label)}</span>
      <span>${iconHtml(tone.icon)} ${esc(tone.name)}</span>
      <span>${iconHtml('fa-users')} ${esc(cast)}</span>
      <span>${contentCnt} 节</span>
    </div>
    ${excerpt ? `<div class="th-thr-card-v2-excerpt">${esc(excerpt)}${lastContent.length > 76 ? '…' : ''}</div>` : (p.tagline ? `<div class="th-thr-card-v2-excerpt">${esc(p.tagline)}</div>` : '')}
  </article>`;
}

function libraryHtml(favOnly = false): string {
  const all = getPlays();
  const base = favOnly ? all.filter(p => p.favorite || p.pinned) : all;
  const q = _search.trim().toLowerCase();
  const list = q
    ? base.filter(p => p.title.toLowerCase().includes(q)
        || (p.tagline || '').toLowerCase().includes(q)
        || p.actors.some(a => a.name.toLowerCase().includes(q))
        || p.acts.some(a => a.text.toLowerCase().includes(q)))
    : base;

  const banner = !favOnly && _autoRecommendPreset
    ? `<div class="th-thr-autobanner">
        <div class="th-thr-autobanner-tx">
          <b>${iconHtml('fa-wand-magic-sparkles')} 今日灵感推荐：${esc(_autoRecommendPreset.name)}</b>
          <span>${esc(_autoRecommendPreset.tagline)}</span>
        </div>
        <button class="th-thr-btn-primary" data-thr-auto-play="${esc(_autoRecommendPreset.key)}" type="button">填进开篇台</button>
        <button class="th-thr-ibtn" data-thr-auto-dismiss type="button" title="收起">${iconHtml('fa-xmark')}</button>
      </div>`
    : '';

  const draftN = all.filter(p => !p.favorite && !p.pinned).length;
  const head = `<div class="th-thr-head">
    <div>
      <h3>${favOnly ? '永久收藏' : '番外书架'}</h3>
      <div class="th-thr-sub">${favOnly ? '星标锁存的平行番外，不受草稿箱上限影响' : `脱离正史的平行番外与互动切片 · 未收藏草稿自动保留最近 ${THEATER_DRAFT_CAP} 篇（当前 ${draftN} 篇）`}</div>
    </div>
    <div class="th-thr-head-ops">
      <input type="text" class="th-thr-search" data-thr-search value="${escAttr(_search)}" placeholder="搜索标题、角色或正文…">
      <button class="th-thr-btn${_groupBySeries ? ' on' : ''}" data-thr-group-series type="button">${iconHtml('fa-layer-group')} 按合集</button>
      <button class="th-thr-btn-primary" data-thr-nav="create" type="button">${iconHtml('fa-plus')} 新开小剧场</button>
    </div>
  </div>`;

  if (!list.length) {
    return `${head}${banner}<div class="th-thr-empty">
      ${iconHtml('fa-book-open')}
      <p>${favOnly ? '还没有永久收藏的番外，在阅读页点心形图标即可锁存。' : '书架还是空的。去「灵感工坊」挑一张本地灵感卡，或粘贴任意脑洞直接开写！'}</p>
      <button class="th-thr-btn-primary" data-thr-nav="create" type="button">${iconHtml('fa-wand-magic-sparkles')} 逛逛 126 张本地灵感卡</button>
    </div>`;
  }

  let body: string;
  if (_groupBySeries) {
    const groups = new Map<string, Play[]>();
    const singles: Play[] = [];
    for (const p of list) {
      if (p.seriesId) {
        const arr = groups.get(p.seriesId) || [];
        arr.push(p);
        groups.set(p.seriesId, arr);
      } else singles.push(p);
    }
    const parts: string[] = [];
    for (const [, eps] of groups) {
      eps.sort((a, b) => (a.episode || 1) - (b.episode || 1));
      parts.push(`<div class="th-thr-series-grp"><div class="th-thr-series-hd">${iconHtml('fa-layer-group')} 同设定合集 · ${esc(eps[0].title)}（${eps.length} 篇）</div>${eps.map(playCardHtml).join('')}</div>`);
    }
    if (singles.length) parts.push(`<div class="th-thr-list">${singles.map(playCardHtml).join('')}</div>`);
    body = parts.join('');
  } else {
    body = `<div class="th-thr-list">${list.map(playCardHtml).join('')}</div>`;
  }

  return `${head}${banner}${body}`;
}

function createHtml(): string {
  const cfg = getTheaterConfig();
  const groups = theaterPresetGroups();
  const customCards = getCustomCards();
  const isCustomTab = _createGroup === 'custom';
  const filtered = isCustomTab ? [] : searchTheaterPresets({ query: _createSearch, group: _createGroup, allowR18: cfg.r18On });
  const q = _createSearch.trim().toLowerCase();
  const filteredCustom = isCustomTab
    ? customCards.filter(c => !q || c.name.toLowerCase().includes(q) || c.promptText.toLowerCase().includes(q))
    : [];

  const groupTabs = [
    `<button class="th-thr-pill${_createGroup === 'all' ? ' on' : ''}" data-thr-cgroup="all" type="button">全部 (${searchTheaterPresets({ allowR18: cfg.r18On }).length})</button>`,
    `<button class="th-thr-pill${isCustomTab ? ' on' : ''}" data-thr-cgroup="custom" type="button">${iconHtml('fa-star')} 我的自建 (${customCards.length})</button>`,
    ...groups.map(g => {
      const cnt = g.presets.filter(p => cfg.r18On || !p.r18).length;
      const shortName = g.group.replace(/^[A-H]\s*·\s*/, '');
      return `<button class="th-thr-pill${_createGroup === g.group ? ' on' : ''}" data-thr-cgroup="${escAttr(g.group)}" type="button">${esc(shortName)} (${cnt})</button>`;
    }),
  ].join('');

  const quickBar = `<div class="th-thr-quickbar">
    <button class="th-thr-quickbtn" data-thr-compose-free type="button">${iconHtml('fa-pen-to-square')} <b>自由写梗 / 粘贴即玩</b><small>支持直接贴社区小剧场提示词</small></button>
    <button class="th-thr-quickbtn" data-thr-compose-extend="from" type="button">${iconHtml('fa-feather-pointed')} <b>承接此刻正文延伸</b><small>读取最近剧情续写私密余韵</small></button>
    <button class="th-thr-quickbtn" data-thr-compose-extend="branch" type="button">${iconHtml('fa-diagram-project')} <b>从正文岔出 IF 线</b><small>改写关键节点走平行分支</small></button>
    <button class="th-thr-quickbtn" data-thr-random type="button">${iconHtml('fa-dice-three')} <b>随机抽一张灵感卡</b><small>先填进开篇台，确认再生成</small></button>
  </div>`;

  const cardsHtml = isCustomTab
    ? (filteredCustom.length
        ? `<div class="th-thr-pgrid">${filteredCustom.map(c => {
            const car = CARRIER_META[c.carrier] || CARRIER_META.prose;
            return `<div class="th-thr-pcard" data-thr-pick-custom="${esc(c.id)}">
              <div class="th-thr-pcard-hd"><b>${esc(c.name)}</b><button class="th-thr-ibtn" data-thr-del-custom="${esc(c.id)}" type="button" title="删除自建卡">${iconHtml('fa-xmark')}</button></div>
              <div class="th-thr-pcard-sub">${esc(c.tagline || c.promptText.slice(0, 52))}</div>
              <div class="th-thr-pcard-tags"><span>${iconHtml(car.icon)} ${esc(car.label)}</span></div>
            </div>`;
          }).join('')}</div>`
        : `<div class="th-thr-empty"><p>还没有自建灵感卡。点上方「自由写梗 / 粘贴即玩」，写完点「存为我的自建卡」即可永久本地复用。</p></div>`)
    : (filtered.length
        ? `<div class="th-thr-pgrid">${filtered.map(p => {
            const car = CARRIER_META[p.carrier] || CARRIER_META.prose;
            return `<div class="th-thr-pcard" data-thr-pick-preset="${esc(p.key)}">
              <div class="th-thr-pcard-hd"><b>${esc(p.name)}</b>${p.r18 ? '<span class="th-thr-r18">深夜</span>' : ''}</div>
              <div class="th-thr-pcard-sub">${esc(p.tagline)}</div>
              <div class="th-thr-pcard-tags"><span>${iconHtml(car.icon)} ${esc(car.label)}</span>${p.tags.slice(0, 2).map(tg => `<span>#${esc(tg)}</span>`).join('')}</div>
            </div>`;
          }).join('')}</div>`
        : `<div class="th-thr-empty"><p>没有匹配「${esc(_createSearch)}」的灵感卡，换个关键词或直接「自由写梗」吧。</p></div>`);

  return `<div class="th-thr-head">
    <div>
      <h3>灵感工坊</h3>
      <div class="th-thr-sub">精选 8 大类 ${THEATER_PRESETS.length} 张完全本地化原创灵感卡 · 选卡后可自由改命题、配角色、定载体再开写${cfg.r18On ? '' : '（深夜分区可在设置中开启）'}</div>
    </div>
    <input type="text" class="th-thr-search" data-thr-csearch value="${escAttr(_createSearch)}" placeholder="搜梗：痛觉共享 / 日记 / 超话 / 规则怪谈…">
  </div>
  ${quickBar}
  <div class="th-thr-pills">${groupTabs}</div>
  ${cardsHtml}`;
}

function detailHtml(playId: string): string {
  const p = getPlay(playId);
  if (!p) return `<div class="th-thr-empty"><p>这篇番外已不存在。</p><button class="th-thr-btn" data-thr-nav="library" type="button">返回书架</button></div>`;
  const carrier = CARRIER_META[p.carrier || 'prose'] || CARRIER_META.prose;
  const tone = getTheaterTone(p.toneKey);
  const len = LENGTH_TIERS[p.lengthTier || 'medium'] || LENGTH_TIERS.medium;
  const highlights = new Set(p.highlights || []);

  const topbar = `<div class="th-thr-dhead">
    <div class="th-thr-dhead-l">
      <button class="th-thr-ibtn" data-thr-nav="library" type="button" title="返回书架">${iconHtml('fa-arrow-left')}</button>
      <div class="th-thr-dtitle-wrap">
        <b class="th-thr-dtitle">${esc(p.title)}</b>
        <span class="th-thr-dmeta">${esc(carrier.label)} · ${esc(tone.name)} · ${esc(len.label)}${p.fateRoll ? ` · 骰子 ${p.fateRoll.roll} (${esc(p.fateRoll.label)})` : ''}</span>
      </div>
    </div>
    <div class="th-thr-dhead-r">
      <button class="th-thr-ibtn${p.favorite ? ' on' : ''}" data-thr-fav type="button" title="${p.favorite ? '取消永久收藏' : '加入永久收藏'}">${iconHtml('fa-heart')}</button>
      <button class="th-thr-ibtn${p.pinned ? ' on' : ''}" data-thr-pin type="button" title="${p.pinned ? '取消置顶' : '置顶'}">${iconHtml('fa-thumbtack')}</button>
      <button class="th-thr-btn" data-thr-director type="button" title="篇内微调基调/篇幅/载体与角色">${iconHtml('fa-sliders')} 调整</button>
      <button class="th-thr-btn" data-thr-polish type="button" ${_busy ? 'disabled' : ''} title="${p.polishedHtml ? '切换精装/标准视图或重新精排' : '可选：AI 受限语义精装排版'}">${iconHtml('fa-wand-magic-sparkles')} ${p.polishedHtml && _usePolishedView ? '标准视图' : '精装排版'}</button>
      <button class="th-thr-btn" data-thr-export type="button" title="复制 Markdown 战报（可选给主角昵称打码）">${iconHtml('fa-file-export')} 导出战报</button>
      <button class="th-thr-ibtn${_fullscreen ? ' on' : ''}" data-thr-fullscreen type="button" title="${_fullscreen ? '退出全屏 (Esc)' : '全屏沉浸阅读'}">${iconHtml(_fullscreen ? 'fa-xmark' : 'fa-arrow-up-right-from-square')}</button>
    </div>
  </div>`;

  const promptDrawer = p.promptText
    ? `<details class="th-thr-promptbox"><summary>${iconHtml('fa-circle-info')} 查看本篇原始命题与登场角色（${p.actors.map(a => a.role ? `${esc(a.name)}·${esc(a.role)}` : esc(a.name)).join('、') || '默认角色'}）</summary><div class="th-thr-promptbox-body">${esc(p.promptText)}${p.runningSummary ? `<div class="th-thr-sumbox"><b>本篇前情提要（防失忆）：</b>${esc(p.runningSummary)}</div>` : ''}</div></details>`
    : '';

  let storyHtml: string;
  const safePolished = _usePolishedView && p.polishedHtml ? sanitizePolishedHtml(p.polishedHtml, '') : null;
  if (safePolished) {
    storyHtml = `<div class="th-thr-polished-wrap">
      <div class="th-thr-polished-bar"><span>${iconHtml('fa-wand-magic-sparkles')} 精装阅读视图（保留全部原文字词）</span>
        <button class="th-thr-btn" data-thr-polish-rerun type="button" ${_busy ? 'disabled' : ''}>重新精排</button>
      </div>
      ${safePolished}
    </div>`;
  } else {
    storyHtml = p.acts.map((act, idx) => renderActBlock(p, act, idx, highlights.has(act.id))).join('');
    if (_busy) {
      storyHtml += `<div class="th-thr-sec is-streaming">
        <div class="th-thr-sec-hd"><span>${iconHtml('fa-feather-pointed')} 正在落笔生成…</span>
          <button class="th-thr-btn" data-thr-stop type="button">${iconHtml('fa-stop')} 停止生成</button>
        </div>
        <div data-thr-stream-body>${renderProseHtml(_stream || '……', p.carrier || 'prose')}</div>
      </div>`;
    }
    if (!p.acts.length && !_busy) {
      storyHtml = `<div class="th-thr-empty"><p>尚未落笔，点下方按钮立即生成开篇。</p><button class="th-thr-btn-primary" data-thr-reopen type="button">${iconHtml('fa-wand-magic-sparkles')} 开始生成开篇</button></div>`;
    }
  }

  // 右侧极简工具条（全屏时自动隐藏）
  const sideTools = `<div class="th-thr-foot-extras">
    <button class="th-thr-btn" data-thr-sequel type="button" ${_busy || !p.acts.length ? 'disabled' : ''} title="继承本篇设定与前情摘要，另开一篇同设定续篇">${iconHtml('fa-plus')} 同设定续篇</button>
    <button class="th-thr-btn" data-thr-imagery type="button" ${_busy || !p.acts.length ? 'disabled' : ''} title="提炼一句画面意象描述">${iconHtml('fa-eye')} 画面意象</button>
    <button class="th-thr-btn" data-thr-draft-fill type="button" ${!p.acts.length ? 'disabled' : ''} title="将梗概填入酒馆输入框草稿（不代发，由你决定是否发送）">${iconHtml('fa-pen-to-square')} 填入酒馆输入框</button>
    <button class="th-thr-btn" data-thr-backfeed type="button" ${!p.acts.length ? 'disabled' : ''} title="加入非正史暂存夹，绝不污染正史记忆">${iconHtml('fa-paper-plane')} 带回主聊(非正史)</button>
  </div>`;

  // 底部常驻玩家下场互动栏（点击软引导标签只填框，绝不误触烧 API！）
  const nudgeTags = [
    ['切对方视角', '【切换视角：请从对方内心视角展开这一节，写出没说出口的真实想法】'],
    ['情绪升温', '【走向提示：让两人之间的距离与暧昧张力再往前推进一步】'],
    ['加个小反转', '【走向提示：在顺理成章处埋一个出人意料的小反转或反差细节】'],
    ['温柔收尾', '【走向提示：放慢节奏，用余韵悠长的细节为本篇画上温柔句号】'],
  ];
  const interactBar = `<div class="th-thr-interact">
    <div class="th-thr-nudges">
      <span class="th-thr-nudges-lab">软引导（点按仅填入输入框）：</span>
      ${nudgeTags.map(([lbl, text]) => `<button class="th-thr-nudge" data-thr-nudge="${escAttr(text)}" type="button">${esc(lbl)}</button>`).join('')}
      <button class="th-thr-nudge is-branch" data-thr-gen-branch type="button" ${_busy || !p.acts.length ? 'disabled' : ''}>${iconHtml('fa-diagram-project')} 生成 3 个走向分支</button>
    </div>
    <div class="th-thr-inputrow">
      <textarea class="th-thr-input" data-thr-user-input rows="2" placeholder="直接以「${escAttr(readUserActor().name)}」身份说话或行动（如：我把伞往对方那边偏了偏：“站进来些。”），或写【指令】，留空直接点「继续下一节」…">${esc(_playerInputDraft)}</textarea>
      <div class="th-thr-inputbtns">
        <button class="th-thr-btn-primary" data-thr-send-act type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-paper-plane')} ${_playerInputDraft.trim() ? '下场互动' : '继续下一节'}</button>
        <button class="th-thr-btn" data-thr-send-dir type="button" ${_busy ? 'disabled' : ''} title="不以角色身份发言，仅把输入框文字当作走向指示推进下一节">${iconHtml('fa-wand-magic-sparkles')} 按指示续写</button>
      </div>
    </div>
    ${sideTools}
  </div>`;

  return `<div class="th-thr-detail${_fullscreen ? ' is-fullscreen' : ''}">
    ${topbar}
    <div class="th-thr-detail-scroll">
      ${promptDrawer}
      ${p.posterDesc ? `<div class="th-thr-imagery-bar">${iconHtml('fa-eye')} <span>${esc(p.posterDesc)}</span></div>` : ''}
      <div class="th-thr-reader">${storyHtml}</div>
    </div>
    ${interactBar}
  </div>`;
}

function renderActBlock(p: Play, act: Act, idx: number, isHl: boolean): string {
  if (act.kind === '分支' && act.branchOptions?.length) {
    return `<div class="th-thr-branchbox" data-thr-act-id="${esc(act.id)}">
      <div class="th-thr-branch-hd">${iconHtml('fa-diagram-project')} 选择接下来的走向</div>
      <div class="th-thr-branch-opts">${act.branchOptions.map((opt, oi) =>
        `<button class="th-thr-branch-opt${act.chosen === oi ? ' chosen' : ''}" data-thr-choose-branch="${esc(act.id)}:${oi}" type="button" ${_busy ? 'disabled' : ''}><b>${oi + 1}.</b> ${esc(opt)}</button>`,
      ).join('')}</div>
    </div>`;
  }
  if (act.kind === '玩家') {
    return `<div class="th-thr-player-turn" data-thr-act-id="${esc(act.id)}">
      <div class="th-thr-player-hd">
        <span>${iconHtml('fa-user')} ${esc(act.speaker || readUserActor().name)}</span>
        <span class="th-thr-sec-ops">
          <button data-thr-act-edit="${esc(act.id)}" type="button" title="编辑">${iconHtml('fa-pen')}</button>
          <button data-thr-act-branch-from="${esc(act.id)}" type="button" title="从此节开新岔路（清掉后续）">${iconHtml('fa-rotate-left')}</button>
          <button data-thr-act-del="${esc(act.id)}" type="button" title="删除">${iconHtml('fa-xmark')}</button>
        </span>
      </div>
      <div class="th-thr-player-body">${esc(act.text).replace(/\n/g, '<br>')}</div>
    </div>`;
  }
  // 兼容旧版台词/旁白/舞台提示等只读展示，新版正文直接走 renderProseHtml
  const label = act.kind === '正文' ? `第 ${idx + 1} 节` : (act.speaker ? `${act.speaker} · ${act.kind}` : act.kind);
  return `<section class="th-thr-sec${isHl ? ' is-hl' : ''}" data-thr-act-id="${esc(act.id)}">
    <div class="th-thr-sec-hd">
      <span>${esc(label)}${isHl ? ' · ★ 名段落' : ''}</span>
      <span class="th-thr-sec-ops">
        <button data-thr-act-hl="${esc(act.id)}" type="button" title="${isHl ? '取消名段标记' : '收藏名段'}">${iconHtml('fa-star')}</button>
        <button data-thr-act-rewrite="${esc(act.id)}" type="button" ${_busy ? 'disabled' : ''} title="附修改意见重写本节">${iconHtml('fa-rotate-cw')}</button>
        <button data-thr-act-edit="${esc(act.id)}" type="button" title="手工编辑本节">${iconHtml('fa-pen')}</button>
        <button data-thr-act-branch-from="${esc(act.id)}" type="button" title="从此节开新岔路（截断后续重演）">${iconHtml('fa-rotate-left')}</button>
        <button data-thr-act-del="${esc(act.id)}" type="button" title="删除本节">${iconHtml('fa-xmark')}</button>
      </span>
    </div>
    ${renderProseHtml(act.text, p.carrier || 'prose')}
  </section>`;
}

// ==================== 统一自由开篇台（compose）====================
function composeSheetHtml(): string {
  if (!_draft) return '';
  const d = _draft;
  const cands = collectCandidates();
  const selRefs = new Set(d.actors.map(a => a.ref));
  const userName = readUserActor().name;

  const actorChips = cands.map(c => {
    const on = selRefs.has(c.ref);
    return `<button class="th-thr-actorchip${on ? ' on' : ''}" data-thr-draft-toggle-actor="${escAttr(c.ref)}" type="button">
      <b>${esc(c.name)}</b><em>${esc(c.badge)}</em>
    </button>`;
  }).join('');

  const selectedRows = d.actors.map((a, idx) => `<div class="th-thr-selactor">
    <b>${esc(a.name)}</b>
    <input type="text" class="th-thr-roleinp" data-thr-draft-role="${idx}" value="${escAttr(a.role || '')}" placeholder="可选：AU 临时身份（如：旧书店老板 / 宿敌 / 守塔人）">
    <button class="th-thr-ibtn" data-thr-draft-rm-actor="${idx}" type="button" title="移除">${iconHtml('fa-xmark')}</button>
  </div>`).join('');

  return `<div class="th-thr-sheet">
    <div class="th-thr-sheet-hd">
      <button class="th-thr-ibtn" data-thr-sheet-close type="button">${iconHtml('fa-arrow-left')}</button>
      <b>开篇配置台 · 自由组合后立即落笔</b>
    </div>
    <div class="th-thr-sheet-body">
      <div class="th-thr-fgrid2">
        <label class="th-thr-field"><span>番外标题</span>
          <input type="text" class="th-thr-inp th-thr-d-title" value="${escAttr(d.title)}" placeholder="如：雨夜痛觉共享 / 平行宇宙吐槽群"></label>
        <label class="th-thr-field"><span>阅读载体</span>
          <select class="th-thr-inp th-thr-d-carrier">${(Object.keys(CARRIER_META) as TheaterCarrier[]).map(k =>
            `<option value="${k}" ${d.carrier === k ? 'selected' : ''}>${esc(CARRIER_META[k].label)} — ${esc(CARRIER_META[k].desc.slice(0, 18))}</option>`,
          ).join('')}</select></label>
      </div>

      <label class="th-thr-field">
        <div class="th-thr-flabel-row">
          <span>核心命题 / 灵感提示词（支持直接粘贴社区小剧场 Prompt，自动识别 {{user}}/{{char}}）</span>
          <button class="th-thr-btn" data-thr-save-custom type="button">${iconHtml('fa-star')} 存为我的自建卡</button>
        </div>
        <textarea class="th-thr-inp th-thr-d-prompt" rows="4" placeholder="写下你的脑洞、特殊机制、想要的情绪走向，或直接把喜欢的单条小剧场提示词粘贴在这里…">${esc(d.promptText)}</textarea>
      </label>

      <div class="th-thr-fgrid3">
        <label class="th-thr-field"><span>与酒馆正史关联</span>
          <select class="th-thr-inp th-thr-d-extend">
            <option value="none" ${d.extendMode === 'none' ? 'selected' : ''}>纯独立平行（不读正文）</option>
            <option value="context" ${d.extendMode === 'context' ? 'selected' : ''}>读取近期背景（对齐人设关系）</option>
            <option value="from" ${d.extendMode === 'from' ? 'selected' : ''}>从此刻正文自然延伸</option>
            <option value="branch" ${d.extendMode === 'branch' ? 'selected' : ''}>从正文节点岔出 IF 线</option>
            <option value="after" ${d.extendMode === 'after' ? 'selected' : ''}>续正文告一段落之后</option>
          </select></label>
        <label class="th-thr-field"><span>目标篇幅</span>
          <select class="th-thr-inp th-thr-d-length">${(Object.keys(LENGTH_TIERS) as LengthTier[]).map(k =>
            `<option value="${k}" ${d.lengthTier === k ? 'selected' : ''}>${esc(LENGTH_TIERS[k].label)}</option>`,
          ).join('')}</select></label>
        <label class="th-thr-field"><span>氛围基调</span>
          <select class="th-thr-inp th-thr-d-tone">${THEATER_TONES.map(t =>
            `<option value="${t.key}" ${d.toneKey === t.key ? 'selected' : ''}>${esc(t.name)}</option>`,
          ).join('')}</select></label>
      </div>

      <div class="th-thr-fgrid2" style="align-items:center">
        <label class="th-thr-field"><span>放飞度 <b class="th-thr-d-riot-val">${d.riot}</b></span>
          <input type="range" min="0" max="100" class="th-thr-d-riot" value="${d.riot}"></label>
        <div class="th-thr-dice-row">
          <button class="th-thr-btn" data-thr-roll-dice type="button">${iconHtml('fa-dice-three')} ${d.fateRoll ? `命运骰子：${d.fateRoll.roll} · ${esc(d.fateRoll.label)}（重投）` : '可选：投掷 1d100 命运骰子'}</button>
          ${d.fateRoll ? `<button class="th-thr-ibtn" data-thr-clear-dice type="button" title="取消骰子">${iconHtml('fa-xmark')}</button>` : ''}
        </div>
      </div>

      <div class="th-thr-castbox">
        <div class="th-thr-flabel-row">
          <span><b>登场角色</b></span>
          <label class="th-thr-chk"><input type="checkbox" class="th-thr-d-incuser" ${d.includeUser ? 'checked' : ''}> 玩家本人「${esc(userName)}」亲自登场</label>
          <button class="th-thr-btn" data-thr-draft-add-guest type="button">${iconHtml('fa-plus')} 添加临时角色</button>
        </div>
        <div class="th-thr-actorchips">${actorChips || '<span class="th-thr-dim">当前未读取到通讯录或状态栏角色，可点右上角「添加临时角色」或直接开写</span>'}</div>
        ${selectedRows ? `<div class="th-thr-selactors">${selectedRows}</div>` : ''}
      </div>

      <div class="th-thr-sheet-foot">
        <button class="th-thr-btn" data-thr-sheet-close type="button">取消</button>
        <button class="th-thr-btn-primary" data-thr-launch type="button">${iconHtml('fa-feather-pointed')} 开始流式生成</button>
      </div>
    </div>
  </div>`;
}

// 保留 function directorInnerHtml 签名（供篇内实时调整基调/篇幅/载体/放飞度与角色身份）
function directorInnerHtml(playId: string): string {
  const p = getPlay(playId);
  if (!p) return '<p>番外不存在</p>';
  return `<div class="th-thr-sheet">
    <div class="th-thr-sheet-hd">
      <button class="th-thr-ibtn" data-thr-sheet-close type="button">${iconHtml('fa-arrow-left')}</button>
      <b>本篇实时微调</b>
    </div>
    <div class="th-thr-sheet-body">
      <label class="th-thr-field"><span>标题</span><input type="text" class="th-thr-inp th-thr-dir-title" value="${escAttr(p.title)}"></label>
      <div class="th-thr-fgrid3">
        <label class="th-thr-field"><span>阅读载体</span><select class="th-thr-inp th-thr-dir-carrier">${(Object.keys(CARRIER_META) as TheaterCarrier[]).map(k =>
          `<option value="${k}" ${(p.carrier || 'prose') === k ? 'selected' : ''}>${esc(CARRIER_META[k].label)}</option>`,
        ).join('')}</select></label>
        <label class="th-thr-field"><span>目标篇幅</span><select class="th-thr-inp th-thr-dir-len">${(Object.keys(LENGTH_TIERS) as LengthTier[]).map(k =>
          `<option value="${k}" ${(p.lengthTier || 'medium') === k ? 'selected' : ''}>${esc(LENGTH_TIERS[k].label)}</option>`,
        ).join('')}</select></label>
        <label class="th-thr-field"><span>基调透镜</span><select class="th-thr-inp th-thr-dir-tone">${THEATER_TONES.map(t =>
          `<option value="${t.key}" ${p.toneKey === t.key ? 'selected' : ''}>${esc(t.name)}</option>`,
        ).join('')}</select></label>
      </div>
      <label class="th-thr-field"><span>放飞度（当前 ${p.riot}）</span><input type="range" min="0" max="100" class="th-thr-dir-riot" value="${p.riot}"></label>
      <label class="th-thr-field"><span>命题补充说明</span><textarea class="th-thr-inp th-thr-dir-prompt" rows="3">${esc(p.promptText || '')}</textarea></label>
      <div class="th-thr-sheet-foot">
        <button class="th-thr-btn-primary" data-thr-dir-save="${esc(p.id)}" type="button">${iconHtml('fa-check')} 保存微调</button>
      </div>
    </div>
  </div>`;
}

function actEditSheetHtml(playId: string, actId: string): string {
  const p = getPlay(playId);
  const a = p?.acts.find(x => x.id === actId);
  if (!p || !a) return '';
  return `<div class="th-thr-sheet">
    <div class="th-thr-sheet-hd">
      <button class="th-thr-ibtn" data-thr-sheet-close type="button">${iconHtml('fa-arrow-left')}</button>
      <b>手工编辑本节</b>
    </div>
    <div class="th-thr-sheet-body">
      <textarea class="th-thr-inp th-thr-aedit-text" rows="12">${esc(a.text)}</textarea>
      <div class="th-thr-sheet-foot">
        <button class="th-thr-btn" data-thr-sheet-close type="button">取消</button>
        <button class="th-thr-btn-primary" data-thr-aedit-save="${esc(playId)}:${esc(actId)}" type="button">${iconHtml('fa-check')} 保存修改</button>
      </div>
    </div>
  </div>`;
}

// ==================== 设置页 ====================
const SETTINGS_CATS: ScaffoldCatDef[] = [
  { id: 'general', label: '默认偏好', icon: 'fa-sliders' },
  { id: 'inject',  label: '写入管理', icon: 'fa-paper-plane' },
  { id: 'prompts', label: '功能提示词', icon: 'fa-pen' },
  { id: 'apiplan', label: 'API 利用', icon: 'fa-plug' },
  { id: 'data',    label: '数据与草稿', icon: 'fa-database' },
];

function settingsDetailHtml(cat: string): string {
  const cfg = getTheaterConfig();
  if (cat === 'inject') return injectPlanPanelHtml(APP_ID);
  if (cat === 'prompts') {
    const frags = theaterFragmentIds();
    const toneList = frags.tones.map(id => getPromptTemplate(id)).filter((x): x is NonNullable<typeof x> => !!x);
    return promptListPanelHtml(APP_ID)
      + `<div class="th-thr-set-sec"><h4>基调透镜提示词（可覆盖）</h4><div class="th-thr-fraglist">${toneList.map(t =>
          `<button class="th-thr-fragbtn${isPromptOverridden(t.id) ? ' mod' : ''}" data-thr-edit-prompt="${esc(t.id)}" type="button">${esc(t.name)}</button>`,
        ).join('')}</div></div>`;
  }
  if (cat === 'apiplan') return apiPlanPanelHtml(APP_ID);
  if (cat === 'data') {
    const plays = getPlays();
    const draftN = plays.filter(p => !p.favorite && !p.pinned).length;
    return `<div class="th-thr-set-sec">
      <h4>草稿箱与本地数据</h4>
      <p class="th-thr-dim">当前共 ${plays.length} 篇番外（未收藏草稿 ${draftN} 篇，草稿箱自动上限 ${THEATER_DRAFT_CAP} 篇；我的自建灵感卡 ${getCustomCards().length} 张）。小剧场全程不写入共享记忆池，不污染主线正史。</p>
      <div class="th-thr-set-ops">
        <button class="th-thr-btn" data-thr-clear-drafts type="button">${iconHtml('fa-trash')} 仅清空未收藏草稿</button>
        <button class="th-thr-btn is-danger" data-thr-clear-all type="button">${iconHtml('fa-trash')} 清空全部番外</button>
      </div>
    </div>`;
  }
  const presets = getApiPresetNames();
  const styles = getAiStyleList();
  return `<div class="th-thr-set-sec">
    ${renderEcoScopeNotice('小剧场', '小剧场仅生成独立平行番外，默认遵循全局生态与玩家人设，不写正史记忆')}
    <div class="th-thr-fgrid2">
      <label class="th-thr-field"><span>默认阅读载体</span>
        <select class="th-thr-inp th-thr-s-carrier">${(Object.keys(CARRIER_META) as TheaterCarrier[]).map(k =>
          `<option value="${k}" ${(cfg.defaultCarrier || 'prose') === k ? 'selected' : ''}>${esc(CARRIER_META[k].label)}</option>`,
        ).join('')}</select></label>
      <label class="th-thr-field"><span>默认目标篇幅</span>
        <select class="th-thr-inp th-thr-s-len">${(Object.keys(LENGTH_TIERS) as LengthTier[]).map(k =>
          `<option value="${k}" ${(cfg.defaultLength || 'medium') === k ? 'selected' : ''}>${esc(LENGTH_TIERS[k].label)}</option>`,
        ).join('')}</select></label>
      <label class="th-thr-field"><span>默认基调透镜</span>
        <select class="th-thr-inp th-thr-s-tone">${THEATER_TONES.map(t =>
          `<option value="${t.key}" ${cfg.defaultTone === t.key ? 'selected' : ''}>${esc(t.name)}</option>`,
        ).join('')}</select></label>
      <label class="th-thr-field"><span>正文关联默认读几楼</span>
        <input type="number" min="1" max="20" class="th-thr-inp th-thr-s-floors" value="${cfg.readFloors}"></label>
      <label class="th-thr-field"><span>独立 API 预设（留空跟套件）</span>
        <select class="th-thr-inp th-thr-s-api"><option value="">跟随套件活动预设</option>${presets.map(n =>
          `<option value="${escAttr(n)}" ${cfg.aiPresetName === n ? 'selected' : ''}>${esc(n)}</option>`,
        ).join('')}</select></label>
      <label class="th-thr-field"><span>自动灵感推荐间隔（楼，0=关）</span>
        <input type="number" min="0" max="100" class="th-thr-inp th-thr-s-auto" value="${cfg.autoInterval || 0}"></label>
      <label class="th-thr-field"><span>写作风格复用</span>
        <select class="th-thr-inp th-thr-s-style"><option value="default">默认</option>${styles.map(s =>
          `<option value="${escAttr(s.id)}" ${cfg.styleId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`,
        ).join('')}</select></label>
    </div>
    <label class="th-thr-chk" style="margin:8px 0"><input type="checkbox" class="th-thr-s-r18" ${cfg.r18On ? 'checked' : ''}> 显示「深夜张力」分区（包含深夜亲密向灵感卡）</label>
    <label class="th-thr-field"><span>自定义全局笔调补充</span>
      <textarea class="th-thr-inp th-thr-s-toneprompt" rows="2" placeholder="如：少用比喻句、偏日系克制细腻、对白利落自然">${esc(cfg.tonePrompt || '')}</textarea></label>
    ${isWorldbookAvailable() ? `<div class="th-thr-field"><span>小剧场额外绑定世界书条目</span><div data-thr-wbpick>${wbPickerHtml(cfg.worldbookEntryKeys || [])}</div></div>` : ''}
  </div>`;
}

function settingsHtml(): string {
  const cats = normalizeScaffoldCats(SETTINGS_CATS);
  return `<div class="th-thr-settings">
    <nav class="thw-set-nav">${scaffoldNavHtml('thr-setcat', cats, _setCat)}</nav>
    <div class="th-thr-setdetail" data-thr-setdetail>${settingsDetailHtml(_setCat)}</div>
  </div>`;
}

// ==================== 整体渲染与局部保位 ====================
function render(opts?: { preserveScroll?: boolean }): void {
  const root = rootEl();
  if (!root) return;
  const prevScroll = opts?.preserveScroll ? (root.querySelector('.th-thr-detail-scroll') as HTMLElement | null)?.scrollTop ?? null : null;
  syncWorldAppView(APP_ID, { nav: _nav, playId: _playId, sheet: _sheet?.kind || null });

  let main: string;
  if (_sheet?.kind === 'compose') main = composeSheetHtml();
  else if (_sheet?.kind === 'director') main = directorInnerHtml(_sheet.playId);
  else if (_sheet?.kind === 'actEdit') main = actEditSheetHtml(_sheet.playId, _sheet.actId);
  else if (_sheet?.kind === 'prompt') {
    const tpl = getPromptTemplate(_sheet.id);
    main = `<div class="th-thr-sheet"><div class="th-thr-sheet-hd"><button class="th-thr-ibtn" data-thr-sheet-close type="button">${iconHtml('fa-arrow-left')}</button><b>提示词 · ${esc(tpl?.name || _sheet.id)}</b></div><div class="th-thr-sheet-body" data-thr-prompt-host>${promptEditPanelHtml(APP_ID, _sheet.id)}</div></div>`;
  } else if (_nav === 'library') main = libraryHtml(false);
  else if (_nav === 'fav') main = libraryHtml(true);
  else if (_nav === 'create') main = createHtml();
  else if (_nav === 'detail' && _playId) main = detailHtml(_playId);
  else if (_nav === 'settings') main = settingsHtml();
  else main = libraryHtml(false);

  root.innerHTML = `<div class="th-thr-app-v2${_fullscreen ? ' is-fullscreen' : ''}">${_fullscreen ? '' : railHtml()}<main class="th-thr-main">${main}</main></div>`;

  // 绑定嵌套组件
  if (_nav === 'settings' && !_sheet) {
    const wbHost = root.querySelector('[data-thr-wbpick]') as HTMLElement | null;
    if (wbHost) bindWbPicker(wbHost, () => getTheaterConfig().worldbookEntryKeys || [], (keys) => saveTheaterConfig({ worldbookEntryKeys: keys }));
  }
  if (_sheet?.kind === 'prompt') {
    const ph = root.querySelector('[data-thr-prompt-host]') as HTMLElement | null;
    if (ph) bindPromptWbHost(ph);
  }
  // 智能滚动保持：不强行甩到底部
  if (prevScroll != null) {
    const sc = root.querySelector('.th-thr-detail-scroll') as HTMLElement | null;
    if (sc) sc.scrollTop = prevScroll;
  }
}

// ==================== 草稿构建与开篇辅助 ====================
function openComposeFromPreset(preset: PlayPreset, extra?: Partial<DraftPlay>): void {
  const cfg = getTheaterConfig();
  _draft = {
    title: preset.name,
    presetKey: preset.key,
    type: preset.type,
    carrier: preset.carrier || cfg.defaultCarrier || 'prose',
    lengthTier: cfg.defaultLength || 'medium',
    toneKey: preset.defaultTone || cfg.defaultTone,
    riot: preset.defaultRiot ?? cfg.defaultRiot,
    r18: !!preset.r18,
    includeUser: true,
    promptText: buildPresetPromptBlueprint(preset),
    extendMode: preset.type === 'ifline' ? 'context' : 'none',
    floorCount: cfg.readFloors || 6,
    actors: autoPickActors(preset.castStrategy),
    ...extra,
  };
  _sheet = { kind: 'compose' };
  render();
}

function openComposeFree(extra?: Partial<DraftPlay>): void {
  const cfg = getTheaterConfig();
  _draft = {
    title: extra?.title || '自由小剧场',
    presetKey: '',
    type: 'sidestory',
    carrier: cfg.defaultCarrier || 'prose',
    lengthTier: cfg.defaultLength || 'medium',
    toneKey: cfg.defaultTone || 'sweet',
    riot: cfg.defaultRiot ?? 50,
    r18: false,
    includeUser: true,
    promptText: extra?.promptText || '',
    extendMode: extra?.extendMode || 'none',
    floorCount: cfg.readFloors || 6,
    actors: extra?.actors || autoPickActors('pair'),
    ...extra,
  };
  _sheet = { kind: 'compose' };
  render();
}

function syncDraftFromDom(): void {
  const root = rootEl();
  if (!root || !_draft) return;
  const val = (sel: string) => (root.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null)?.value;
  const t = val('.th-thr-d-title'); if (t != null) _draft.title = t;
  const p = val('.th-thr-d-prompt'); if (p != null) _draft.promptText = p;
  const c = val('.th-thr-d-carrier') as TheaterCarrier | undefined; if (c) _draft.carrier = c;
  const l = val('.th-thr-d-length') as LengthTier | undefined; if (l) _draft.lengthTier = l;
  const tn = val('.th-thr-d-tone'); if (tn) _draft.toneKey = tn;
  const ex = val('.th-thr-d-extend') as ExtendMode | undefined; if (ex) _draft.extendMode = ex;
  const r = val('.th-thr-d-riot'); if (r != null && Number.isFinite(Number(r))) _draft.riot = Number(r);
  const iu = root.querySelector('.th-thr-d-incuser') as HTMLInputElement | null;
  if (iu) _draft.includeUser = iu.checked;
  root.querySelectorAll<HTMLInputElement>('[data-thr-draft-role]').forEach(inp => {
    const idx = Number(inp.getAttribute('data-thr-draft-role'));
    if (_draft && _draft.actors[idx]) _draft.actors[idx].role = inp.value.trim();
  });
}

// ==================== 事件绑定 ====================
let _thrKeyBound = false;
function bindRoot(): void {
  const root = rootEl();
  if (!root || root.dataset.thrBound === '1') return;
  root.dataset.thrBound = '1';

  // Esc 退出全屏阅读（全局仅注册一次，避免反复进出小剧场时累积 parent.keydown 捕获监听）
  if (!_thrKeyBound) {
    _thrKeyBound = true;
    const hostWin = (window.parent || window) as Window;
    const onKeyDown = (e: Event) => {
      const ke = e as KeyboardEvent;
      if (ke.key === 'Escape' && _fullscreen && rootEl()) {
        ke.preventDefault();
        ke.stopPropagation();
        ke.stopImmediatePropagation();
        _fullscreen = false;
        render({ preserveScroll: true });
      }
    };
    try {
      worldRuntime.host.listen(hostWin, 'keydown', onKeyDown, true);
      worldRuntime.host.addCleanup(() => { _thrKeyBound = false; });
    } catch { _thrKeyBound = false; }
  }

  root.addEventListener('click', (ev: Event) => {
    const t = ev.target as HTMLElement;
    if (!t) return;

    // 设置面板通用委托
    if (_nav === 'settings' && !_sheet) {
      if (bindApiPlanPanel(ev)) { render(); return; }
      if (bindInjectPlanPanel(ev)) { render(); return; }
      if (bindWbSyncPanel(ev)) { render(); return; }
      const pRes = bindPromptPanelClick(ev);
      if (pRes) {
        if (pRes.action === 'edit') { _sheet = { kind: 'prompt', id: pRes.id }; render(); }
        else render();
        return;
      }
      const pEdit = t.closest('[data-thr-edit-prompt]') as HTMLElement | null;
      if (pEdit) { _sheet = { kind: 'prompt', id: pEdit.getAttribute('data-thr-edit-prompt') || '' }; render(); return; }
    }
    if (_sheet?.kind === 'prompt') {
      const pRes = bindPromptPanelClick(ev);
      if (pRes) {
        if (pRes.action === 'back') _sheet = null;
        render();
        return;
      }
    }

    // 导航切换
    const navBtn = t.closest('[data-thr-nav]') as HTMLElement | null;
    if (navBtn) {
      const next = navBtn.getAttribute('data-thr-nav') as NavTab;
      _nav = next; _sheet = null; _fullscreen = false; _usePolishedView = false;
      if (next !== 'detail') _playId = null;
      render();
      return;
    }
    if (t.closest('[data-thr-sheet-close]')) { _sheet = null; render({ preserveScroll: true }); return; }

    // 随机抽一张灵感卡（先填进开篇台，绝不盲抽烧 API）
    if (t.closest('[data-thr-random]')) {
      const cfg = getTheaterConfig();
      const picked = pickRandomPreset(_lastRandomKey, cfg.r18On);
      _lastRandomKey = picked.key;
      openComposeFromPreset(picked);
      return;
    }
    const autoPlay = t.closest('[data-thr-auto-play]') as HTMLElement | null;
    if (autoPlay) {
      const p = getTheaterPreset(autoPlay.getAttribute('data-thr-auto-play') || '');
      _autoRecommendPreset = null;
      if (p) openComposeFromPreset(p);
      return;
    }
    if (t.closest('[data-thr-auto-dismiss]')) { _autoRecommendPreset = null; render(); return; }

    // 书架操作
    if (t.closest('[data-thr-group-series]')) { _groupBySeries = !_groupBySeries; render(); return; }
    const delBtn = t.closest('[data-thr-del]') as HTMLElement | null;
    if (delBtn) {
      ev.stopPropagation();
      const id = delBtn.getAttribute('data-thr-del') || '';
      void thConfirm({ title: '删除番外', message: '确认删除这篇小剧场番外？不可恢复。', danger: true, confirmText: '删除' }).then(ok => {
        if (ok) { deletePlay(id); if (_playId === id) { _playId = null; _nav = 'library'; } render(); }
      });
      return;
    }
    const openCard = t.closest('[data-thr-open]') as HTMLElement | null;
    if (openCard) {
      _playId = openCard.getAttribute('data-thr-open') || null;
      _nav = 'detail'; _sheet = null; _usePolishedView = false; _playerInputDraft = '';
      render();
      return;
    }

    // 灵感工坊操作
    const cGrp = t.closest('[data-thr-cgroup]') as HTMLElement | null;
    if (cGrp) { _createGroup = cGrp.getAttribute('data-thr-cgroup') || 'all'; render(); return; }
    if (t.closest('[data-thr-compose-free]')) { openComposeFree(); return; }
    const cExt = t.closest('[data-thr-compose-extend]') as HTMLElement | null;
    if (cExt) {
      const ex = (cExt.getAttribute('data-thr-compose-extend') as ExtendMode) || 'from';
      openComposeFree({
        title: ex === 'branch' ? '正文岔路 · IF 线' : '正文余韵 · 番外切片',
        extendMode: ex,
        promptText: ex === 'branch' ? '从当前酒馆正文的关键处岔出去，看看如果做出另一种选择会发生什么。' : '紧接此刻酒馆正文停下的画面，续写一段镜头外的私密余韵。',
      });
      return;
    }
    const delCust = t.closest('[data-thr-del-custom]') as HTMLElement | null;
    if (delCust) {
      ev.stopPropagation();
      deleteCustomCard(delCust.getAttribute('data-thr-del-custom') || '');
      thToast('已删除自建灵感卡', 'success');
      render();
      return;
    }
    const pickCust = t.closest('[data-thr-pick-custom]') as HTMLElement | null;
    if (pickCust) {
      const c = getCustomCards().find(x => x.id === pickCust.getAttribute('data-thr-pick-custom'));
      if (c) openComposeFree({ title: c.name, promptText: c.promptText, carrier: c.carrier, toneKey: c.toneKey });
      return;
    }
    const pickPre = t.closest('[data-thr-pick-preset]') as HTMLElement | null;
    if (pickPre) {
      const p = getTheaterPreset(pickPre.getAttribute('data-thr-pick-preset') || '');
      if (p) openComposeFromPreset(p);
      return;
    }

    // 开篇配置台操作
    if (_sheet?.kind === 'compose' && _draft) {
      const togActor = t.closest('[data-thr-draft-toggle-actor]') as HTMLElement | null;
      if (togActor) {
        syncDraftFromDom();
        const ref = togActor.getAttribute('data-thr-draft-toggle-actor') || '';
        const idx = _draft.actors.findIndex(a => a.ref === ref);
        if (idx >= 0) _draft.actors.splice(idx, 1);
        else {
          const hit = collectCandidates().find(c => c.ref === ref);
          if (hit) _draft.actors.push({ source: hit.source, ref: hit.ref, name: hit.name, persona: hit.persona });
        }
        render(); return;
      }
      const rmActor = t.closest('[data-thr-draft-rm-actor]') as HTMLElement | null;
      if (rmActor) {
        syncDraftFromDom();
        const idx = Number(rmActor.getAttribute('data-thr-draft-rm-actor'));
        if (idx >= 0) _draft.actors.splice(idx, 1);
        render(); return;
      }
      if (t.closest('[data-thr-draft-add-guest]')) {
        syncDraftFromDom();
        void thPrompt({ title: '添加临时登场角色', placeholder: '输入角色名（如：巷口书店老板 / 神秘来客）' }).then(name => {
          if (name && name.trim() && _draft) {
            _draft.actors.push({ source: 'custom', ref: `custom:${name.trim()}`, name: name.trim(), persona: '' });
            render();
          }
        });
        return;
      }
      if (t.closest('[data-thr-roll-dice]')) { syncDraftFromDom(); _draft.fateRoll = rollFateDice(); render(); return; }
      if (t.closest('[data-thr-clear-dice]')) { syncDraftFromDom(); _draft.fateRoll = undefined; render(); return; }
      if (t.closest('[data-thr-save-custom]')) {
        syncDraftFromDom();
        if (!_draft.promptText.trim()) { thToast('请先填写命题内容再保存', 'warn'); return; }
        saveCustomCard({
          name: _draft.title.trim() || '自定义灵感',
          tagline: _draft.promptText.trim().slice(0, 48),
          promptText: _draft.promptText.trim(),
          carrier: _draft.carrier,
          toneKey: _draft.toneKey,
          tags: ['自建'],
        });
        thToast('已存入「我的自建灵感卡」', 'success');
        return;
      }
      if (t.closest('[data-thr-launch]')) {
        syncDraftFromDom();
        const d = _draft;
        const created = createPlay({
          title: d.title.trim() || '平行番外',
          presetKey: d.presetKey,
          type: d.type,
          carrier: d.carrier,
          lengthTier: d.lengthTier,
          toneKey: d.toneKey,
          riot: d.riot,
          r18: d.r18,
          includeUser: d.includeUser,
          promptText: d.promptText.trim(),
          extendMode: d.extendMode,
          useFloors: d.extendMode !== 'none',
          floorCount: d.floorCount,
          actors: d.actors,
          fateRoll: d.fateRoll,
          seriesId: d.seriesId,
          episode: d.episode,
          prevSummary: d.prevSummary,
        });
        _draft = null; _sheet = null; _playId = created.id; _nav = 'detail'; _usePolishedView = false;
        void runOpenProse(created.id);
        return;
      }
    }

    // 篇内调整保存 / 手工编辑保存
    const dirSave = t.closest('[data-thr-dir-save]') as HTMLElement | null;
    if (dirSave) {
      const id = dirSave.getAttribute('data-thr-dir-save') || '';
      const qv = (sel: string) => (root.querySelector(sel) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value;
      updatePlay(id, {
        title: (qv('.th-thr-dir-title') || '').trim() || '平行番外',
        carrier: (qv('.th-thr-dir-carrier') as TheaterCarrier) || 'prose',
        lengthTier: (qv('.th-thr-dir-len') as LengthTier) || 'medium',
        toneKey: qv('.th-thr-dir-tone') || 'sweet',
        riot: Number(qv('.th-thr-dir-riot') || 50),
        promptText: qv('.th-thr-dir-prompt') || '',
      });
      _sheet = null; thToast('已保存微调', 'success'); render({ preserveScroll: true });
      return;
    }
    const aeSave = t.closest('[data-thr-aedit-save]') as HTMLElement | null;
    if (aeSave) {
      const [pid, aid] = (aeSave.getAttribute('data-thr-aedit-save') || '').split(':');
      const txt = (root.querySelector('.th-thr-aedit-text') as HTMLTextAreaElement | null)?.value || '';
      if (pid && aid && txt.trim()) updateAct(pid, aid, { text: txt.trim() });
      _sheet = null; thToast('已保存编辑', 'success'); render({ preserveScroll: true });
      return;
    }

    // 阅读页操作
    if (_nav === 'detail' && _playId) {
      const pid = _playId;
      const p = getPlay(pid);
      if (!p) return;
      if (t.closest('[data-thr-stop]')) { _activeReqToken++; _busy = false; _stream = ''; thToast('已停止生成', 'info'); render({ preserveScroll: true }); return; }
      if (t.closest('[data-thr-fav]')) { updatePlay(pid, { favorite: !p.favorite }); render({ preserveScroll: true }); return; }
      if (t.closest('[data-thr-pin]')) { updatePlay(pid, { pinned: !p.pinned }); render({ preserveScroll: true }); return; }
      if (t.closest('[data-thr-fullscreen]')) { _fullscreen = !_fullscreen; render({ preserveScroll: true }); return; }
      if (t.closest('[data-thr-director]')) { _sheet = { kind: 'director', playId: pid }; render(); return; }
      if (t.closest('[data-thr-reopen]')) { void runOpenProse(pid); return; }
      if (t.closest('[data-thr-polish]')) {
        if (p.polishedHtml) { _usePolishedView = !_usePolishedView; render({ preserveScroll: true }); }
        else void runPolishTypeset(pid);
        return;
      }
      if (t.closest('[data-thr-polish-rerun]')) { void runPolishTypeset(pid); return; }
      if (t.closest('[data-thr-imagery]')) { void runVisualImagery(pid); return; }
      if (t.closest('[data-thr-export]')) {
        const uName = readUserActor().name;
        void thChoose({
          title: '导出 Markdown 战报',
          message: `选择复制方式（关闭弹窗将取消操作，不会写入剪贴板）：`,
          options: [
            { value: 'mask', label: `打码主角昵称「${uName}」→「██」并复制（推荐分享 repo）` },
            { value: 'raw', label: '保留原名直接复制 Markdown 全文' },
          ],
        }).then(choice => {
          if (!choice) return;
          const md = exportPlayMarkdown(p, choice === 'mask' ? { maskUserName: uName } : undefined);
          let copied = false;
          try {
            const clip = (window.parent || window).navigator?.clipboard || navigator.clipboard;
            if (clip?.writeText) { void clip.writeText(md); copied = true; }
          } catch { /* fallback */ }
          if (!copied) {
            try {
              const doc = (window.parent || window).document;
              const ta = doc.createElement('textarea');
              ta.value = md;
              ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
              doc.body.appendChild(ta);
              ta.select();
              doc.execCommand('copy');
              ta.remove();
            } catch { /* ignore */ }
          }
          thToast(choice === 'mask' ? '已复制打码 Markdown 战报到剪贴板' : '已复制 Markdown 战报到剪贴板', 'success');
        });
        return;
      }
      if (t.closest('[data-thr-sequel]')) {
        const sid = p.seriesId || p.id;
        if (!p.seriesId) updatePlay(pid, { seriesId: sid, episode: p.episode || 1 });
        const eps = getPlays().filter(x => x.seriesId === sid);
        const lastSnippet = p.runningSummary || p.acts.filter(a => a.kind !== '分支').slice(-2).map(a => a.text.slice(0, 200)).join('\n');
        openComposeFree({
          title: `${p.title.replace(/·续篇\d+$/, '')}·续篇${eps.length + 1}`,
          carrier: p.carrier || 'prose',
          lengthTier: p.lengthTier || 'medium',
          toneKey: p.toneKey,
          riot: p.riot,
          r18: p.r18,
          includeUser: p.includeUser !== false,
          promptText: p.promptText || '',
          actors: p.actors.map(a => ({ ...a })),
          seriesId: sid,
          episode: eps.length + 1,
          prevSummary: lastSnippet,
        });
        return;
      }
      if (t.closest('[data-thr-draft-fill]')) {
        const brief = `【平行番外参考（非正史）·《${p.title}》】\n${p.acts.filter(a => a.kind !== '分支').slice(-1)[0]?.text.slice(0, 260) || ''}`;
        appendToInputDraft({ body: brief });
        thToast('已填入酒馆输入框草稿（不会自动发送）', 'success');
        return;
      }
      if (t.closest('[data-thr-backfeed]')) {
        const body = p.acts.filter(a => a.kind !== '分支').slice(-2).map(a => a.text.slice(0, 300)).join('\n\n');
        addToStash(APP_ID, `《${p.title}》（非正史）`, body);
        thToast(backfeedToastText(`《${p.title}》`), 'success');
        return;
      }

      // 软引导标签：只填入输入框，不立即发请求！
      const nudge = t.closest('[data-thr-nudge]') as HTMLElement | null;
      if (nudge) {
        const txt = nudge.getAttribute('data-thr-nudge') || '';
        const inp = root.querySelector('[data-thr-user-input]') as HTMLTextAreaElement | null;
        if (inp) {
          inp.value = inp.value.trim() ? `${inp.value.trim()}\n${txt}` : txt;
          _playerInputDraft = inp.value;
          inp.focus();
        }
        return;
      }
      if (t.closest('[data-thr-gen-branch]')) { void runBranches(pid); return; }
      const chooseBr = t.closest('[data-thr-choose-branch]') as HTMLElement | null;
      if (chooseBr) {
        const [aid, oiStr] = (chooseBr.getAttribute('data-thr-choose-branch') || '').split(':');
        const oi = Number(oiStr);
        const a = p.acts.find(x => x.id === aid);
        const chosenText = a?.branchOptions?.[oi];
        if (a && chosenText) {
          updateAct(pid, aid, { chosen: oi });
          truncateAfter(pid, aid);
          void runContinueProse(pid, `玩家选择了这个走向：${chosenText}`, 'direction');
        }
        return;
      }
      if (t.closest('[data-thr-send-act]') || t.closest('[data-thr-send-dir]')) {
        const isDir = !!t.closest('[data-thr-send-dir]');
        const inp = root.querySelector('[data-thr-user-input]') as HTMLTextAreaElement | null;
        const text = (inp?.value || _playerInputDraft || '').trim();
        _playerInputDraft = '';
        void runContinueProse(pid, text, isDir ? 'direction' : 'act');
        return;
      }

      // 单节操作
      const hlBtn = t.closest('[data-thr-act-hl]') as HTMLElement | null;
      if (hlBtn) {
        const aid = hlBtn.getAttribute('data-thr-act-hl') || '';
        const set = new Set(p.highlights || []);
        if (set.has(aid)) set.delete(aid); else set.add(aid);
        updatePlay(pid, { highlights: [...set] });
        render({ preserveScroll: true });
        return;
      }
      const edBtn = t.closest('[data-thr-act-edit]') as HTMLElement | null;
      if (edBtn) { _sheet = { kind: 'actEdit', playId: pid, actId: edBtn.getAttribute('data-thr-act-edit') || '' }; render(); return; }
      const rwBtn = t.closest('[data-thr-act-rewrite]') as HTMLElement | null;
      if (rwBtn) {
        const aid = rwBtn.getAttribute('data-thr-act-rewrite') || '';
        void thPrompt({ title: '重写本节 · 附修改意见（可留空直接换一种写法）', placeholder: '如：把情绪写得更克制一点 / 加一段对话交锋 / 改从对方视角写' }).then(hint => {
          if (hint != null) void runRewriteAct(pid, aid, hint);
        });
        return;
      }
      const brFrom = t.closest('[data-thr-act-branch-from]') as HTMLElement | null;
      if (brFrom) {
        const aid = brFrom.getAttribute('data-thr-act-branch-from') || '';
        void thConfirm({ title: '从此节开新岔路', message: '将清除本节之后的后续段落，方便从这里改走新方向。继续？', danger: true, confirmText: '截断并重来' }).then(ok => {
          if (ok) { truncateAfter(pid, aid); render({ preserveScroll: true }); }
        });
        return;
      }
      const delActBtn = t.closest('[data-thr-act-del]') as HTMLElement | null;
      if (delActBtn) {
        const aid = delActBtn.getAttribute('data-thr-act-del') || '';
        deleteAct(pid, aid);
        render({ preserveScroll: true });
        return;
      }
    }

    // 设置页分类切换 & 清空按钮
    const setCat = t.closest('[data-thr-setcat]') as HTMLElement | null;
    if (setCat) {
      _setCat = setCat.getAttribute('data-thr-setcat') || 'general';
      render();
      return;
    }
    if (t.closest('[data-thr-clear-drafts]')) {
      const n = clearDraftPlays();
      thToast(`已清理 ${n} 篇未收藏草稿（收藏番外完好保留）`, 'success');
      render();
      return;
    }
    if (t.closest('[data-thr-clear-all]')) {
      void thConfirm({ title: '清空全部番外', message: '确认删除全部小剧场番外（含收藏）？不可恢复。', danger: true, confirmText: '全部清空' }).then(ok => {
        if (ok) { for (const x of getPlays()) deletePlay(x.id); thToast('已清空', 'success'); render(); }
      });
      return;
    }
  });

  const applySearchCommit = (t: HTMLElement) => {
    if (t.matches('[data-thr-search]')) {
      _search = (t as HTMLInputElement).value;
      render();
      const el = root.querySelector('[data-thr-search]') as HTMLInputElement | null;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      return true;
    }
    if (t.matches('[data-thr-csearch]')) {
      _createSearch = (t as HTMLInputElement).value;
      render();
      const el = root.querySelector('[data-thr-csearch]') as HTMLInputElement | null;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      return true;
    }
    return false;
  };
  root.addEventListener('compositionend', (ev: Event) => {
    const t = ev.target as HTMLElement;
    if (t) applySearchCommit(t);
  });
  root.addEventListener('input', (ev: Event) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (t.matches('[data-thr-search]') || t.matches('[data-thr-csearch]')) {
      if ((ev as InputEvent).isComposing) return;
      applySearchCommit(t);
      return;
    }
    if (t.matches('[data-thr-user-input]')) {
      _playerInputDraft = (t as HTMLTextAreaElement).value;
      const btn = root.querySelector('[data-thr-send-act]') as HTMLElement | null;
      if (btn) btn.innerHTML = `${iconHtml('fa-paper-plane')} ${_playerInputDraft.trim() ? '下场互动' : '继续下一节'}`;
      return;
    }
    if (t.classList.contains('th-thr-d-riot')) {
      const lbl = root.querySelector('.th-thr-d-riot-val');
      if (lbl) lbl.textContent = (t as HTMLInputElement).value;
    }
  });

  root.addEventListener('change', (ev: Event) => {
    const t = ev.target as HTMLElement;
    if (!t || _nav !== 'settings' || _sheet) return;
    if (bindApiPlanPanelChange(ev)) { render(); return; }
    if (bindInjectPlanPanelChange(ev)) { render(); return; }
    if (bindWbSyncPanelChange(ev)) { render(); return; }
    if (t.classList.contains('th-thr-s-carrier')) saveTheaterConfig({ defaultCarrier: (t as HTMLSelectElement).value as TheaterCarrier });
    else if (t.classList.contains('th-thr-s-len')) saveTheaterConfig({ defaultLength: (t as HTMLSelectElement).value as LengthTier });
    else if (t.classList.contains('th-thr-s-tone')) saveTheaterConfig({ defaultTone: (t as HTMLSelectElement).value });
    else if (t.classList.contains('th-thr-s-floors')) saveTheaterConfig({ readFloors: Math.max(1, Math.min(20, Number((t as HTMLInputElement).value) || 6)) });
    else if (t.classList.contains('th-thr-s-api')) saveTheaterConfig({ aiPresetName: (t as HTMLSelectElement).value });
    else if (t.classList.contains('th-thr-s-auto')) saveTheaterConfig({ autoInterval: Math.max(0, Number((t as HTMLInputElement).value) || 0) });
    else if (t.classList.contains('th-thr-s-style')) saveTheaterConfig({ styleId: (t as HTMLSelectElement).value });
    else if (t.classList.contains('th-thr-s-r18')) { saveTheaterConfig({ r18On: (t as HTMLInputElement).checked }); thToast((t as HTMLInputElement).checked ? '已显示深夜张力分区' : '已隐藏深夜张力分区', 'info'); }
    else if (t.classList.contains('th-thr-s-toneprompt')) saveTheaterConfig({ tonePrompt: (t as HTMLTextAreaElement).value });
  });
}

// ==================== 公开入口与跨 App 种子桥 ====================
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger(APP_ID)) return;
  const cfg = getTheaterConfig();
  const iv = cfg.autoInterval || 0;
  if (iv <= 0) return;
  const cur = getTavernFloorCount();
  if (cur <= 0 || floorDeltaSince(cur, cfg.lastFloor || 0) < iv) return;
  saveTheaterConfig({ lastFloor: cur });
  _autoRecommendPreset = pickRandomPreset(_lastRandomKey, cfg.r18On);
  render();
}

function openApp(): void {
  openModal2(`${iconHtml('fa-book-open')} 小剧场`, phoneShellHtml({ rid: RID, appClass: 'th-thr' }), {
    maxWidth: THR_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  maybeAutoTrigger();
}

export function openTheater(): void {
  _nav = 'library'; _sheet = null; _fullscreen = false; _usePolishedView = false;
  openApp();
}

/** 供世界演化等模块单向传入灵感种子，直接打开开篇配置台（小剧场绝不反向污染正史） */
export function openTheaterWithSeed(seed: { title?: string; topic?: string; actorNames?: string[] }): void {
  openApp();
  openComposeFree({
    title: seed.title || '镜头外番外切片',
    promptText: seed.topic || '',
    extendMode: 'context',
    actors: autoPickActors('pair', seed.actorNames),
  });
}

registerWorldApp({
  id: APP_ID, name: '小剧场', icon: 'fa-book-open',
  accent: 'linear-gradient(135deg,#f472b6,#a855f7)', order: 30, open: openTheater,
  wbKeys: () => { try { return getTheaterConfig().worldbookEntryKeys || []; } catch { return []; } },
});

registerAutoAgent({
  id: APP_ID, name: '小剧场', icon: 'fa-book-open', desc: '每 N 楼在书架顶部推荐一张灵感卡（不自动耗费 API）',
  getInterval: () => { try { return getTheaterConfig().autoInterval || 0; } catch { return 0; } },
  setInterval: (n) => { saveTheaterConfig({ autoInterval: n }); },
  getLastFloor: () => { try { return getTheaterConfig().lastFloor || 0; } catch { return 0; } },
  fireNow: () => {
    _autoRecommendPreset = pickRandomPreset(_lastRandomKey, getTheaterConfig().r18On);
    if (rootEl()) render();
  },
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_theater__ = { openTheater, openWithSeed: openTheaterWithSeed };
} catch { /* ignore */ }

// 世界演化（evolution.ts）
import { esc, qs } from '../../lib/dom-utils';
import { openModal2 } from '../../lib/status-bar-bridge';
import { thToast, thConfirm, thPrompt } from '../../lib/world/ui-kit';
import { phoneShellHtml, startPhoneClock } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { renderEcoScopeNotice } from '../../lib/world/eco-kit';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { getRoot } from '../../lib/tavern-api';
import { registerWorldApp, syncWorldAppView, WORLD_LS_KEYS, floorDeltaSince } from '../../lib/world/world-store';
import { worldRuntime } from '../../lib/runtime-scope';
import { captureEvolutionBase, stageEvolutionCandidate, commitStagedEvolution, listEvolutionSnapshots, restoreEvolutionSnapshot, readStagedEvolution, clearStagedEvolution, recoverStagedEvolution, isEvolutionLocked, setEvolutionLocked, evolutionChatId } from '../../lib/world/evolution-snapshot';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getPulseConfig } from '../../lib/world/world-pulse';
import { getPromptText, isPromptOverridden, listPromptTemplates, getPromptTemplate, isPromptBlockEnabled, getPromptWbKeys } from '../../lib/world/world-prompts';
import { getActiveWorldPack, getActiveWorldPackId, getActiveGenreKey, getWorldGenre, buildUnifiedGenreBlock } from '../../lib/world/world-pack';
import { QUALITY_EVOLUTION, QUALITY_DIALOGUE } from '../../lib/world/prompt-kit';
import { chatGenerate, injectWorldPersistent, uninjectWorld, parseLooseJson, readTavernFloors, onStreamToken, makeSummarizer } from '../../lib/world/ai-chat';
import { ensureSession, appendTurn, buildMemoryContext, runShortSummary, getSession, effectiveMemConfig } from '../../lib/world/memory';
import { getContacts, getContact } from '../../lib/world/contacts';
import { getWorldApiPresetNames as getApiPresetNames } from '../../lib/world/world-api';
import { getAiStyleList } from '../../lib/ai-summary-store';
import { runMemorySync } from '../../lib/world/wb-sync';
import { registerApiPlan, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  appMemPanelHtml, bindAppMemPanel,
  promptEditPanelHtml, bindPromptPanelClick, bindPromptWbHost,
  patchSettingsDetail,
} from './world-app-settings';
import { normalizeScaffoldCats, scaffoldNavHtml, type ScaffoldCat, type ScaffoldCatDef } from './settings-scaffold';
import { listWorldbookEntries, isWorldbookAvailable, resolveWbRefsByName, buildInjectFromKeys, parseWbEntryKey } from '../../lib/world/worldbook';
import { bindWbPicker } from '../../lib/world/wb-picker';
import {
  EvoWbRef, EvoActor,
  getActors, getActor, ensureActor, updateActorConfig, deleteActor,
  addEntry, updateEntry, deleteEntry, buildInjectText,
  getEvoConfig, saveEvoConfig,
  EVO_TONES, getEvoTone, GOAL_STAGES, REFLOW_LABEL, type EvoReflow, type EvoSubMode,
  mergeActorGoals, mergeActorRelations, mergeActorGrowth, GROWTH_KIND_LABEL, tickClock,
  getSubscriptions, addSubscription, updateSubscription, deleteSubscription,
  getWorldEvents, upsertWorldEvent, deleteWorldEvent, advanceEventStage, type EvoEventKind,
  getChronicle, addChronicle, deleteChronicle, clearChronicle, clearAllEvolution, setReturnFloor,
} from '../../lib/world/evolution-store';
import { getWorldPreset, buildActorBuiltinPrompt } from '../../lib/world/evolution-presets';
import {
  getWorldClock, setWorldClock, advanceClock, advanceHours, advanceDays, jumpToNextMorning,
  formatWorldClock, formatClockShort, dayPhaseOf, DAY_PHASE_LABEL, seasonOf, parseStoryTime, numToCn,
} from '../../lib/world/world-clock';
import { festivalsInWindow, festivalsOn, FESTIVALS, semesterOf, PHENOLOGY } from '../../lib/world/festival-table';
import { addMemosBulk } from '../../lib/world/cal-store';
import { createChat, listChats, appendMessage } from '../../lib/world/wechat-store';
import { wstateInnerHtml, wstateClick, wstateChange, wstateSetRender, wstateBindPickers, maybeAutoWorldAdvance, refreshWorldInject, wstateSettingsPanelHtml, wstateBindSettingsPicker, wstateSetGotoSettings } from './world-state-ui';
import { buildWorldStateSummary } from '../../lib/world/world-state-prompts'; // 注册 wstate.* 提示词模板
import { getWorldState, hasWorldState, getSharedGlobalWbKeys } from '../../lib/world/world-state-store';
// 地点演化独立视图（顶部「地点」tab）
import { placesInnerHtml, placesClick, placesSetRender, placesBindPickers, placesSettingsPanelHtml, placesSettingsClick } from './places-ui';
import { evoHubBarHtml, handleEvoHubClick, buildConsolidatedReturnBrief, handleActorProfileClick } from './evolution-hub-ui';
import { renderWorldDailyBriefHtml } from './evolution-visuals';

import { registerEvolutionPrompts, evoToneDirective, evoFragmentToneIds } from './evolution-prompts';
import { renderEvoListViewHtml, renderSubsViewHtml, renderBeatViewHtml, renderWbPickSheetHtml, renderSubSheetHtml, renderWorldEventSheetHtml, renderClockSheetHtml, renderEvoDetailHtml, refsToKeys, keysToRefs } from './evolution-views';
registerEvolutionPrompts();
const EVO_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-evo-app-root';
let _busy = false;
let _selected = new Set<string>();        // 列表多选（批量/联合推演）
let _stream = '';                          // 流式预览文本（推演中实时显示）
let _ceWb: EvoWbRef[] = [];                // charConfig sheet 内编辑中的世界书引用暂存
let _gWb: EvoWbRef[] = [];                  // settings sheet 内编辑中的全局世界书引用暂存
let _wbPickSel: string[] = [];              // 当前 wbPick sheet 选中条目 key 列表
// 方向提示快捷 chip（点一下追加到方向输入框）
const DIR_CHIPS = ['遇到旧识', '心境转变', '筹备一件事', '卷入一桩麻烦', '关系升温', '关系生变', '有所收获', '暗中谋划', '身体状态变化', '一件意外插曲'];

// ==================== 视图状态机 ====================
type ViewState = { name: 'list' | 'detail'; actorId?: string };
type SheetState =
  | { kind: 'pick' }                                  // 选演化对象（离场 NPC / 联系人 / 世界线程）
  | { kind: 'advance'; actorId: string }              // 单人推进表单
  | { kind: 'coadvance' }                             // 联合推进（多选）表单
  | { kind: 'charConfig'; actorId: string }           // 角色配置（专属世界书/额外设定/人设/内置提示词）
  | { kind: 'wbPick'; actorId?: string; target: 'actor' | 'global' } // 给角色或全局选世界书条目
  | { kind: 'settings' }                              // 世界演化设置（API/正文/注入/全局世界书）
  | { kind: 'entryEdit'; actorId: string; entryId: string } // 编辑某条演化
  | { kind: 'prompt'; id: string }                    // 提示词编辑
  | { kind: 'streaming' }                             // 推演流式预览
  | { kind: 'subEdit'; subId?: string }               // 订阅组 新建/编辑
  | { kind: 'worldEvent'; id?: string }               // 世界事件 新建/编辑
  | { kind: 'returnBrief'; text: string }             // 回归简报结果
  | { kind: 'clock' }                                 // 世界钟盘（授时）
  | { kind: 'versions' }
  | null;
let _view: ViewState = { name: 'list' };
let _sheet: SheetState = null;
// 世界大事编辑草稿（切事件类型重渲染时暂存表单输入，避免丢字）
let _weDraft: { name: string; kind: EvoEventKind; stage: number; desc: string } | null = null;
let _setCat = 'general';   // 设置分类导航
// 左轨四视图 —— 世界线(角色/世界背景线) / 世界态(结构化仙宫后台) / 订阅(自动推演组) / 节拍(编年史总览)
type EvoMode = 'actors' | 'wstate' | 'places' | 'subs' | 'pulse';
let _mode: EvoMode = 'actors'; let _actorViewMode: 'cards' | 'star' = 'cards';

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }
function toast(kind: 'success' | 'error' | 'info' | 'warning', msg: string): void { thToast(msg, kind === 'warning' ? 'warn' : kind); }
function ask(msg: string, def = ''): Promise<string | null> { return thPrompt({ title: msg, value: def }); }
function confirmBox(msg: string): Promise<boolean> { return thConfirm({ title: '确认', message: msg, confirmText: '确定' }); }
function evoSessionId(actorId: string): string { return 'evo_' + actorId; }
function evolutionKeys(actorIds: string[]): string[] {
  return [WORLD_LS_KEYS.evolution, '_th_world_clock_v1', WORLD_LS_KEYS.memIndex, '_th_world_mem_provenance_v1', ...actorIds.map(id => WORLD_LS_KEYS.memPrefix + evoSessionId(id))];
}
function evoJailbreak(): string { return (getPromptText('evolution.jailbreak') || '').trim(); }

// 流式预览：只更新 <pre data-evo-stream> 文本，避免整树重渲染导致闪烁/滚动跳动。
function pushStream(text: string): void {
  _stream = text;
  const el = rootEl()?.querySelector('[data-evo-stream]') as HTMLElement | null;
  if (el) { el.textContent = text || '……'; el.scrollTop = el.scrollHeight; }
}

// 读世界时间锚点：以结构化 WorldClock 为准（已初始化则用它）；否则回退酒馆「世界信息」。
function worldTimeLabel(): string {
  const c = getWorldClock();
  if (c.initialized) return formatWorldClock(c);
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const d = bridge?.getCurrentData?.();
    const w = (d && typeof d === 'object') ? (d['世界信息'] || {}) : {};
    const lbl = [w['日期'], w['时间']].filter(Boolean).join(' ');
    return lbl || formatWorldClock(c);
  } catch (e) { void e; return formatWorldClock(c); }
}
// 「今天是什么日子」+ 时段基调 + ±30天窗口节日（霜月仙宫专属节庆表仅在 frost_moon 世界观包生效）。
function buildTimeContext(c = getWorldClock()): string {
  const parts: string[] = [];
  const isFrostMoon = getActiveWorldPackId() === 'frost_moon';
  parts.push(`【此刻】${formatWorldClock(c)}，${seasonOf(c.month)}季${isFrostMoon ? `（${semesterOf(c.month)}）` : ''}。`);
  const phase = DAY_PHASE_LABEL[dayPhaseOf(c.hour)];
  parts.push(`时段是${phase}，${phaseAmbience(dayPhaseOf(c.hour))}`);
  if (isFrostMoon) {
    const phen = PHENOLOGY[seasonOf(c.month)];
    if (phen) parts.push(`物候：${phen}。`);
    const win = festivalsInWindow(c.month, c.day, 30);
    if (win.today.length) {
      parts.push('【今天是什么日子】' + win.today.map(f => `${f.title}（${f.category}）——${f.ambience}`).join('；'));
    }
    if (win.windowed.length) {
      const near = win.windowed.slice(0, 8).map(w => `${numToCn(w.month)}月${numToCn(w.day)}·${w.title}（${w.offset > 0 ? '还有' + w.offset + '天' : Math.abs(w.offset) + '天前'}）`);
      parts.push('【临近的节日/活动】' + near.join('，') + '。可预热或余韵。');
    }
  }
  return parts.join('\n');
}
function phaseAmbience(p: 'dawn' | 'day' | 'dusk' | 'night'): string {
  return p === 'dawn' ? '晨光熹微、万物初醒，宜清新与铺垫。'
    : p === 'day' ? '白昼明亮、事务繁忙，宜热闹与推进。'
      : p === 'dusk' ? '暮色四合、灯火渐上，宜暧昧与舒缓。'
        : '夜深人静、私密时分，宜独处、心事与亲昵。';
}
// 「今天是什么日子」正文持久注入（开关在世界钟盘）：让正文模型知道当天节令、临近活动。
const DATE_INJECT_ID = 'th_world_date';
function refreshDateInject(): void {
  const c = getWorldClock();
  if (!c.injectDate || !c.initialized) { uninjectWorld(DATE_INJECT_ID); return; }
  injectWorldPersistent(DATE_INJECT_ID, '【世界时间】' + buildTimeContext());
}

// 读离场 NPC（getCurrentData.NPC 里 是否在场 !== true 的）。返回 {name, persona}。
function offlineNpcs(): { name: string; persona: string }[] {
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const d = bridge?.getCurrentData?.();
    const npc = (d && typeof d === 'object') ? (d['NPC'] || {}) : {};
    return Object.entries(npc)
      .filter(([, info]: [string, any]) => info && info['是否在场'] !== true)
      .map(([name, info]: [string, any]) => {
        const bits = [
          info['身份'] ? `身份：${info['身份']}` : '',
          info['性格'] ? `性格：${info['性格']}` : '',
          info['当前情绪状态与心情'] ? `近况心境：${String(info['当前情绪状态与心情']).slice(0, 40)}` : '',
          info['基础外貌'] ? `外貌：${String(info['基础外貌']).slice(0, 80)}` : '',
          info['简介'] || info['描述'] || '',
        ].filter(Boolean);
        return { name, persona: bits.join('；') };
      });
  } catch (e) { void e; return []; }
}

// MARK_RENDER

// ==================== 中央渲染 ====================
// Rendering only updates an existing view; explicit app entry owns opening it.
function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('evolution', { view: _view, mode: _mode, sheet: _sheet?.kind });
  root.innerHTML = appShell();
  // 世界书复选器：sheet 为 wbPick 时绑定共享多选组件（即时回写 _wbPickSel）
  if (_sheet?.kind === 'wbPick') {
    const host = root.querySelector('.th-evo-wbpick-host') as HTMLElement | null;
    if (host) bindWbPicker(host, () => _wbPickSel, (keys) => { _wbPickSel = keys; });
  }
  // 世界态子模块的复选器（pickPlaces）由其自身绑定
  if (_mode === 'wstate' && !_sheet) wstateBindPickers(root);
  // 地点子模块的复选器（绑定地点世界书）由其自身绑定
  if (_mode === 'places' && !_sheet) placesBindPickers(root);
  // 设置分类「世界态」内联锚点复选器的绑定
  if (_sheet?.kind === 'settings' && _setCat === 'wstate') {
    const detail = root.querySelector('.th-evo-setdetail') as HTMLElement | null;
    if (detail) wstateBindSettingsPicker(detail);
  }
  // 提示词编辑面板内嵌的「绑定世界书条目」复选器
  if (_sheet?.kind === 'prompt') {
    const sheet = root.querySelector('.th-evo-view-body') as HTMLElement | null;
    if (sheet) bindPromptWbHost(sheet);
  }
}
function go(v: ViewState): void { _view = v; _sheet = null; render(); }
function openSheet(s: SheetState): void { _weDraft = null; _sheet = s; render(); }
function closeSheet(): void { _weDraft = null; _sheet = null; render(); }

// 三栏外壳：左轨（四视图切换 + 全局操作）+ 主区（按当前视图渲染）。
// 采用 .thw-evo-app2 三栏设计系统。
function appShell(): string {
  const navBtn = (m: EvoMode, ico: string, label: string, sub: string) =>
    `<button class="thw-evo-nav${_mode === m ? ' on' : ''}" data-evo-mode="${m}" type="button">
      <span class="thw-evo-nav-ico">${iconHtml(ico)}</span>
      <span class="thw-evo-nav-tx"><b>${esc(label)}</b><small>${esc(sub)}</small></span>
    </button>`;
  const wc = getWorldClock();
  const todayFest = getActiveWorldPackId() === 'frost_moon' ? festivalsOn(wc.month, wc.day)[0] : undefined;
  const rail = `<aside class="thw-evo-rail">
    <div class="thw-evo-brand">${iconHtml('fa-seedling')} <b>世界演化</b></div>
    <button class="thw-evo-clock thw-evo-clock-btn" data-evo-clock type="button" title="点开世界钟盘·授时">
      <span class="thw-evo-clock-time">${iconHtml('fa-clock')} ${esc(formatClockShort(wc))}</span>
      <span class="thw-evo-clock-full">${esc(formatWorldClock(wc))}</span>
      ${todayFest ? `<span class="thw-evo-clock-fest">${iconHtml('fa-star')} ${esc(todayFest.title)}</span>` : ''}
    </button>
    <nav class="thw-evo-navs">
      ${navBtn('actors', 'fa-users', '人物暗线', '离场角色 / 世界背景线')}
      ${navBtn('wstate', 'fa-earth-asia', '世界全景', '大势 · 事件线 · 势力 · 传闻')}
      ${navBtn('places', 'fa-location-dot', '现场与暗账', '镜头外地点 · 时间暗账 · 风物')}
      ${navBtn('subs', 'fa-bolt', '订阅与编年', '定时推演组 · 世界大事 · 编年史')}
    </nav>
    <div class="thw-evo-rail-foot">
      <button class="thw-evo-railop${_sheet?.kind === 'prompt' ? ' on' : ''}" data-evo-prompts type="button" title="提示词">${iconHtml('fa-pen')} 提示词</button>
      <button class="thw-evo-railop${_sheet?.kind === 'settings' ? ' on' : ''}" data-evo-settings type="button" title="设置">${iconHtml('fa-gear')} 设置</button>
    </div>
  </aside>`;
  return `<div class="thw-app thw-evo-app2"><div class="thw-evo-shell">${rail}<main class="thw-evo-main">${mainHtml()}</main></div></div>`;
}

function mainHtml(): string {
  // 有 sheet 打开时主区渲染该面板（带返回条）
  if (_sheet) return sheetHtml();
  const hub = evoHubBarHtml();
  if (_mode === 'wstate') return `${hub}<div class="thw-evo-wstate-host">${wstateInnerHtml()}</div>`;
  if (_mode === 'places') return `${hub}<div class="thw-evo-wstate-host">${placesInnerHtml()}</div>`;
  if (_mode === 'subs') return `${hub}${subsHtml()}<div style="margin-top:14px">${pulseViewHtml()}</div>`;
  if (_mode === 'pulse') return `${hub}${pulseViewHtml()}`;
  if (_view.name === 'detail' && _view.actorId) return `${hub}${detailHtml(_view.actorId)}`;
  return `${hub}${listHtml()}`;
}

function avatarChip(name: string): string {
  const ch = (name || '?').slice(0, 1);
  return `<span class="th-evo-av">${esc(ch)}</span>`;
}

// MARK_LIST

function listHtml(): string { return renderEvoListViewHtml({ busy: _busy, selected: _selected, viewMode: _actorViewMode }); }
function detailHtml(actorId: string): string { return renderEvoDetailHtml(actorId, _busy); }
function subsHtml(): string { return renderSubsViewHtml(_busy); }
function pulseViewHtml(): string { return renderBeatViewHtml(_busy); }
// ==================== 设置 sheet 内容（分类左右分栏）====================
// 统一设置骨架：context→读取上下文 / inject→写入管理 / auto→自动触发；general/wstate/places 为内容玩法段；mem→记忆与数据。
const EVO_SET_CATS: ScaffoldCat[] = normalizeScaffoldCats([
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  { id: 'auto', canon: 'auto' },
  { id: 'general', icon: 'fa-palette', label: '基调演化' },
  { id: 'wstate', icon: 'fa-earth-asia', label: '世界态' },
  { id: 'places', icon: 'fa-location-dot', label: '地点' },
  'prompts',
  'api',
  { id: 'mem', canon: 'data' },
] as ScaffoldCatDef[]);
function settingsInnerHtml(): string {
  const navs = scaffoldNavHtml('evo', EVO_SET_CATS, _setCat);
  return `<div class="th-evo-setwrap">
    <div class="th-evo-setnav-col">${navs}</div>
    <div class="th-evo-setdetail">${settingsDetailHtml()}</div>
  </div>`;
}
function settingsDetailHtml(): string {
  const cfg = getEvoConfig();
  if (_setCat === 'general') {
    const toneOpts = EVO_TONES.map(t => `<option value="${esc(t.key)}" ${t.key === (cfg.toneKey || 'natural') ? 'selected' : ''}>${t.emoji} ${esc(t.name)}</option>`).join('');
    const rfOpts = (['background', 'rumor', 'intrude'] as EvoReflow[]).map(r => `<option value="${r}" ${(cfg.defaultReflow || 'background') === r ? 'selected' : ''}>${REFLOW_LABEL[r]}</option>`).join('');
    const smOpts = (['packed', 'fine'] as EvoSubMode[]).map(m => `<option value="${m}" ${(cfg.defaultSubMode || 'packed') === m ? 'selected' : ''}>${m === 'packed' ? '拼推（一次API，省）' : '精推（逐个API，质量优先）'}</option>`).join('');
    const styleOpts = (() => { try { return getAiStyleList().map(s => `<option value="${esc(s.id)}" ${(cfg.styleId || 'default') === s.id ? 'selected' : ''}>${esc(s.name)}</option>`); } catch (e) { void e; return ['<option value="default">默认（中性客观）</option>']; } })().join('');
    const activePack = getActiveWorldPack();
    const curGenre = getWorldGenre(getActiveGenreKey(cfg.genreKey));
    return `<div class="th-evo-form">
      <div class="th-evo-set-glabel">${iconHtml('fa-palette')} 基调与演化</div>
      <div class="th-evo-set-hint" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span>${iconHtml('fa-earth-asia')} <b>世界观与题材（统一真源）</b>：${esc(activePack.name)} · ${curGenre.emoji} ${esc(curGenre.name)}</span>
        <button class="thw-btn thw-btn-mini" data-evo-goto-worldpack type="button">${iconHtml('fa-sliders')} 去统一配置切换</button>
      </div>
      <label class="th-evo-frow th-evo-frow-stack"><span>基调透镜（默认青春喜剧，罩住所有推演）</span><select class="th-evo-field th-evo-s-tonekey">${toneOpts}</select></label>
      <label class="th-evo-frow th-evo-frow-stack"><span>演化烈度（越高事件越大、转折越多）· <b class="th-evo-s-int-lbl">${esc(String(cfg.intensity ?? 45))}</b></span><input type="range" min="0" max="100" step="5" class="th-evo-field th-evo-s-intensity" value="${esc(String(cfg.intensity ?? 45))}"></label>
      ${renderEcoScopeNotice('世界演化', '后台推演烈度由上方「基调透镜 + 演化烈度」控制，因果严格锚定设定与世界钟')}
      <label class="th-evo-frow th-evo-frow-stack"><span>新演化默认回流档</span><select class="th-evo-field th-evo-s-reflow">${rfOpts}</select></label>
      <label class="th-evo-frow th-evo-frow-stack"><span>订阅组默认推演模式</span><select class="th-evo-field th-evo-s-submode">${smOpts}</select></label>
      <label class="th-evo-toggle2"><span>回归简报：久离后汇总「你不在时世界发生了什么」</span><input type="checkbox" class="th-evo-s-returnbrief" ${cfg.returnBriefOn !== false ? 'checked' : ''}></label>
      <label class="th-evo-frow th-evo-frow-stack"><span>回归简报轻提示阈值（正文多推进这么多楼后，首页给条软提示；0=关）</span><input type="number" min="0" class="th-evo-field th-evo-s-returnfloors" value="${esc(String(cfg.returnEveryFloors ?? 30))}"></label>
      <label class="th-evo-toggle2"><span>涟漪外溢：够格的演化自动扩散到世界论坛/微信（可传闻→论坛公域；可闯入→再私聊闯入微信）</span><input type="checkbox" class="th-evo-s-ripple" ${cfg.rippleEnabled !== false ? 'checked' : ''}></label>
      <label class="th-evo-toggle2 th-evo-toggle-sub"><span> └ 世界论坛公域讨论（每次涟漪多花 1 次生成）</span><input type="checkbox" class="th-evo-s-ripple-weibo" ${cfg.rippleWeibo !== false ? 'checked' : ''}></label>
      <label class="th-evo-toggle2 th-evo-toggle-sub"><span> └ 微信私聊闯入（仅可闯入·通讯录角色，多花 1 次生成）</span><input type="checkbox" class="th-evo-s-ripple-wechat" ${cfg.rippleWechat !== false ? 'checked' : ''}></label>
      <label class="th-evo-toggle2 th-evo-toggle-sub"><span> └ 涟漪发生时给一条轻提示（让你知道额度花在哪）</span><input type="checkbox" class="th-evo-s-ripple-notify" ${cfg.rippleNotify !== false ? 'checked' : ''}></label>
      <div class="th-evo-set-hint">${iconHtml('fa-coins')} 省额度提醒：一次「可闯入」推演最多会额外触发世界论坛+微信共 2 次生成。嫌费/太吵可关掉分档或整个涟漪；后台自动推进也会走涟漪。</div>
      <div class="th-evo-set-hint">回流档：纯背景=只作设定不打扰；可成传闻=旁人可提及、可写进注入让别人聊起；可闯入=角色主动找上主角、成为剧情焦点。在每个对象详情里也能单独改。涟漪按回流档自动外溢（纯背景不外溢）；生成静默进行，不打断你当前操作。</div>
      <div class="th-evo-set-glabel">${iconHtml('fa-feather')} 语气 / 人格 / 风格</div>
      <label class="th-evo-frow th-evo-frow-stack"><span>自定义笔调（自由文本，叠加在基调透镜之上）</span><textarea class="th-evo-field th-evo-s-tone" rows="2" placeholder="如：多写吐槽与玩梗，网感拉满，甜度再高一点。">${esc(cfg.tonePrompt || '')}</textarea></label>
      <label class="th-evo-frow th-evo-frow-stack"><span>复用 API 设置里的「风格」</span><select class="th-evo-field th-evo-s-style">${styleOpts}</select></label>
      <div class="th-evo-set-hint">人格定叙述口吻、风格定文风题材，与基调透镜+自定义笔调叠加生效。</div>
      <div class="th-evo-form-actions"><button class="th-evo-primary" data-evo-settings-save type="button">${iconHtml('fa-check')} 保存设置</button></div>
    </div>`;
  }
  if (_setCat === 'context') {
    const presets = (() => { try { return getApiPresetNames(); } catch (e) { void e; return []; } })();
    const presetOpts = ['<option value="">（跟随当前 / 默认）</option>'].concat(presets.map(p => `<option value="${esc(p)}" ${cfg.aiPresetName === p ? 'selected' : ''}>${esc(p)}</option>`)).join('');
    return `<div class="th-evo-form">
      <div class="th-evo-set-glabel">${iconHtml('fa-plug')} API 预设</div>
      <label class="th-evo-frow th-evo-frow-stack"><span>推演使用的 API 预设</span><select class="th-evo-field th-evo-s-preset">${presetOpts}</select></label>
      <div class="th-evo-set-hint">指定一个已保存的 API 预设来跑推演（与正文用的可以不同）；留空则跟随酒馆当前设置。</div>
      <div class="th-evo-set-glabel">${iconHtml('fa-book-open')} 正文参考</div>
      <label class="th-evo-frow th-evo-frow-stack"><span>推演时附带最近几楼酒馆正文（0=不读）</span><input type="number" min="0" class="th-evo-field th-evo-s-floors" value="${esc(String(cfg.readFloors))}"></label>
      <div class="th-evo-set-hint">让推演衔接当前剧情。0 表示纯凭角色设定与演化记忆推演，不读正文。</div>
      <div class="th-evo-set-glabel">${iconHtml('fa-book-bookmark')} 默认绑定世界书条目（全局锚点）</div>
      <div class="th-evo-set-hint">这里绑定的条目会作为「世界观锚点」附加进每一次推演（单人/联合/世界背景都带），让所有演化共享同一套设定基底。</div>
      <div class="th-evo-wbrefs">${(_gWb && _gWb.length) ? _gWb.map((r, i) => `<span class="th-evo-wbref">${iconHtml('fa-book')} ${esc(r.name)}<button class="th-evo-wbref-x" data-evo-gwb-del="${i}" type="button">${iconHtml('fa-xmark')}</button></span>`).join('') : `<span class="th-evo-empty-sub">未绑定（推演只用各对象自己的设定）</span>`}</div>
      <button class="th-evo-chip" data-evo-gwb-add type="button" ${isWorldbookAvailable() ? '' : 'disabled'}>${iconHtml('fa-plus')} ${isWorldbookAvailable() ? '从世界书添加' : '当前环境无世界书接口'}</button>
      <div class="th-evo-form-actions"><button class="th-evo-primary" data-evo-settings-save type="button">${iconHtml('fa-check')} 保存设置</button></div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="th-evo-form">
      <div class="th-evo-set-glabel">${iconHtml('fa-syringe')} 注入正文</div>
      <label class="th-evo-frow th-evo-frow-stack"><span>注入时每个对象附带最近几条演化</span><input type="number" min="1" class="th-evo-field th-evo-s-inject" value="${esc(String(cfg.injectRecent))}"><button class="th-evo-chip" data-evo-settings-save type="button" style="margin-top:6px">${iconHtml('fa-check')} 保存</button></label>
      ${injectPlanPanelHtml('evolution')}
    </div>`;
  }
  if (_setCat === 'api') {
    return `<div class="th-evo-form">
      <div class="th-evo-set-glabel">${iconHtml('fa-gauge-high')} API 利用</div>
      <label class="th-evo-frow th-evo-frow-stack"><span>单次联合推演最多角色数</span><input type="number" min="2" class="th-evo-field th-evo-s-batch" value="${esc(String(cfg.maxBatch))}"><button class="th-evo-chip" data-evo-settings-save type="button" style="margin-top:6px">${iconHtml('fa-check')} 保存</button></label>
      ${apiPlanPanelHtml('evolution')}
    </div>`;
  }
  if (_setCat === 'prompts') {
    // 主列表排除小片段（基调）与封套（各有专属入口）
    const tpls = listPromptTemplates('evolution').filter(t => !t.id.startsWith('evolution.frag.') && !t.id.startsWith('inject.envelope.'));
    const plRow = (t: { id: string; name: string; desc?: string }) => {
      const isTaskV2 = t.id.endsWith('.task-v2');
      const taskOff = isTaskV2 && !isPromptBlockEnabled(t.id);
      const wbCount = getPromptWbKeys(t.id).length;
      return `<button class="th-evo-plrow" data-evo-pl-edit="${esc(t.id)}" type="button"><span class="th-evo-pl-m"><b>${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <em class="th-evo-pl-jb">边界</em>` : ''}${isTaskV2 ? ` <em class="th-evo-pl-jb">${taskOff ? '任务段关' : '任务段开'}</em>` : ''}${wbCount ? ` <em class="th-evo-pl-ov">设定${wbCount}</em>` : ''}${isPromptOverridden(t.id) ? ' <em class="th-evo-pl-ov">已改</em>' : ''}</b><small>${esc(t.desc || '')}</small></span>${iconHtml('fa-chevron-right')}</button>`;
    };
    const rows = tpls.map(plRow).join('');
    // 把「世界态」「地点演化」「跨应用脉搏」的提示词也一并列出，并各成一组。
    const wstateTpls = listPromptTemplates('wstate').filter(t => !t.id.startsWith('inject.envelope.'));
    const wplaceTpls = listPromptTemplates('wplace').filter(t => !t.id.startsWith('inject.envelope.'));
    const pulseTpls = [...listPromptTemplates('world'), ...listPromptTemplates('social')].filter(t => !t.id.startsWith('inject.envelope.'));
    const toneIds = evoFragmentToneIds();
    const fragRow = (id: string) => { const tp = getPromptTemplate(id); if (!tp) return ''; return `<button class="th-evo-plrow" data-evo-pl-edit="${esc(id)}" type="button"><span class="th-evo-pl-m"><b>${esc(tp.name)}${isPromptOverridden(id) ? ' <em class="th-evo-pl-ov">已改</em>' : ''}</b><small>${esc(tp.desc || '')}</small></span>${iconHtml('fa-chevron-right')}</button>`; };
    return `<div class="th-evo-form"><div class="th-evo-set-glabel">${iconHtml('fa-feather')} 功能提示词</div>
      <div class="th-evo-set-hint">${tpls.length + wstateTpls.length + wplaceTpls.length + pulseTpls.length} 项 · 点开可编辑、绑定世界书条目或用 AI 重写。</div>
      <div class="th-evo-set-glabel" style="margin-top:6px;font-size:12px;opacity:.8">${iconHtml('fa-seedling')} 世界演化（角色 / 世界背景线）</div>${rows}
      <div class="th-evo-set-glabel" style="margin-top:10px;font-size:12px;opacity:.8">${iconHtml('fa-earth-asia')} 世界态（后台仪表盘 · 含势力/榜单统一演化）</div>${wstateTpls.map(plRow).join('')}
      <div class="th-evo-set-glabel" style="margin-top:10px;font-size:12px;opacity:.8">${iconHtml('fa-location-dot')} 地点演化</div>${wplaceTpls.map(plRow).join('')}
      ${pulseTpls.length ? `<div class="th-evo-set-glabel" style="margin-top:10px;font-size:12px;opacity:.8">${iconHtml('fa-heart-pulse')} 统一脉搏（世界脉搏 / 社区联动）</div>${pulseTpls.map(plRow).join('')}` : ''}
      <details class="th-evo-fragsec"><summary>${iconHtml('fa-palette')} 基调透镜小片段（${toneIds.length}）· 罩住所有推演的定调指令</summary>${toneIds.map(fragRow).join('')}</details>
    </div>`;
  }
  if (_setCat === 'wstate') {
    return `<div class="th-evo-form"><div class="th-evo-set-glabel">${iconHtml('fa-earth-asia')} 世界态（结构化仙宫后台）</div>
      <div class="th-evo-set-hint">世界态的推演 API / 世界观锚点 / 地点绑定 / 笔调 / 自动推进都在这里配置——原「世界态」页顶的设置入口已并到这里，对标其它分类。仪表盘、「建立开局」与「推进一轮」仍在左轨「世界态」视图里。</div>
      ${wstateSettingsPanelHtml()}
      <div class="th-evo-set-glabel" style="margin-top:14px">${iconHtml('fa-syringe')} 世界态注入正文/世界书</div>
      <div class="th-evo-set-hint">和其它 app 一样的片段化注入：勾选要注入的世界态片段（全景/时令氛围/打榜综艺社团/八卦修罗场/单元剧），各自选去向「写入输入框」或「写入角色卡世界书」，默认全关。</div>
      ${injectPlanPanelHtml('wstate')}</div>`;
  }
  if (_setCat === 'places') {
    return `<div class="th-evo-form"><div class="th-evo-set-glabel">${iconHtml('fa-location-dot')} 地点演化</div>
      <div class="th-evo-set-hint">推演各个地点在主角镜头之外自己在发生什么。地点的绑定与推演在左轨「地点」tab 里操作；这里配置注入与数据。地点演化只写地方本身，不会把正文角色拉进来演戏。</div>
      ${placesSettingsPanelHtml()}
      <div class="th-evo-set-glabel" style="margin-top:14px">${iconHtml('fa-syringe')} 地点注入正文/世界书</div>
      <div class="th-evo-set-hint">和其它 app 一样的片段化注入：勾选「地点·镜头外动静」，选去向「写入输入框」或「写入角色卡世界书」，默认全关。</div>
      ${injectPlanPanelHtml('wplace')}</div>`;
  }
  if (_setCat === 'mem') {
    return `<div class="th-evo-form"><div class="th-evo-set-glabel">${iconHtml('fa-brain')} 本 app 记忆总结设置</div>${appMemPanelHtml('evolution')}</div>`;
  }
  // auto
  return `<div class="th-evo-form"><div class="th-evo-set-glabel">${iconHtml('fa-bolt')} 楼层自动推进（世界背景线）</div>
    <label class="th-evo-frow th-evo-frow-stack"><span>正文每推进 N 楼，自动推进一次世界背景演化（0=关）</span><input type="number" min="0" max="200" class="th-evo-field th-evo-s-auto" value="${esc(String(cfg.autoInterval || 0))}"></label>
    <div class="th-evo-set-hint">开启后，打开世界演化时若正文已推进够 N 楼，会自动为「世界背景」线各推进一次（无世界线则跳过）。订阅组的自动推进在「订阅」视图里单独配置。</div>
    <div class="th-evo-form-actions"><button class="th-evo-primary" data-evo-settings-save type="button">${iconHtml('fa-check')} 保存设置</button></div>
  </div>`;
}


function wbPickInnerHtml(): string { return renderWbPickSheetHtml(_wbPickSel); }
const subEditInnerHtml = renderSubSheetHtml;
function worldEventInnerHtml(id?: string): string { const draft = _weDraft; _weDraft = null; return renderWorldEventSheetHtml(id, draft); }
// MARK_SHEET

// ==================== app 内页内 sheet ====================
// 世界钟盘视图：大字时间 + 三授时（自动读/手动拨/自动前进）+ 学期 + 临近节日。
const clockSheetHtml = renderClockSheetHtml;
function sheetHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet.kind === 'pick') {
    title = '添加演化对象';
    const npcs = offlineNpcs();
    const existRefs = new Set(getActors().map(a => `${a.source}:${a.sourceRef || a.name}`));
    const npcList = npcs.length
      ? npcs.map(n => {
          const done = existRefs.has('npc:' + n.name);
          return `<button class="th-evo-pcard${done ? ' th-evo-pcard-done' : ''}" data-evo-pick-npc="${esc(n.name)}" data-evo-persona="${esc(n.persona)}" type="button">
            ${avatarChip(n.name)}
            <span class="th-evo-pcard-body">
              <span class="th-evo-pcard-name">${esc(n.name)}</span>
              <span class="th-evo-pcard-tag">离场 NPC</span>
              ${n.persona ? `<span class="th-evo-pcard-desc">${esc(n.persona.slice(0, 40))}</span>` : ''}
            </span>
            ${done ? `<span class="th-evo-pcard-flag">${iconHtml('fa-check')} 已添加</span>` : ''}
          </button>`;
        }).join('')
      : `<div class="th-evo-empty-sub" style="padding:12px">当前没有离场 NPC（NPC.是否在场=false）。</div>`;
    const contacts = getContacts().filter(c => !c.isUser);
    const ctList = contacts.length
      ? contacts.map(c => {
          const done = existRefs.has('contact:' + c.id);
          return `<button class="th-evo-pcard${done ? ' th-evo-pcard-done' : ''}" data-evo-pick-contact="${esc(c.id)}" type="button">
            ${avatarChip(c.name)}
            <span class="th-evo-pcard-body">
              <span class="th-evo-pcard-name">${esc(c.name)}</span>
              <span class="th-evo-pcard-tag">联系人</span>
            </span>
            ${done ? `<span class="th-evo-pcard-flag">${iconHtml('fa-check')} 已添加</span>` : ''}
          </button>`;
        }).join('')
      : `<div class="th-evo-empty-sub" style="padding:12px">还没有联系人。</div>`;
    inner = `<div class="th-evo-pick">
      <div class="th-evo-pick-group"><div class="th-evo-pick-glabel">离场 NPC</div><div class="th-evo-pcard-grid">${npcList}</div></div>
      <div class="th-evo-pick-group"><div class="th-evo-pick-glabel">联系人</div><div class="th-evo-pcard-grid">${ctList}</div></div>
      <div class="th-evo-pick-group">
        <button class="th-evo-chip" data-evo-pick-custom type="button">${iconHtml('fa-user-plus')} 自定义一个角色</button>
        <div class="th-evo-set-hint">想推演整个世界的背景（宗门/学院/社会风向），关掉这里、用主界面上方的「世界背景演化线」。</div>
      </div>
    </div>`;
  } else if (_sheet.kind === 'coadvance') {
    const sel = getActors().filter(a => _selected.has(a.id));
    title = `联合推演 · ${sel.length} 个对象`;
    inner = `<div class="th-evo-form">
      <div class="th-evo-co-roster">${sel.map(a => `<span class="th-evo-co-chip">${a.source === 'world' ? iconHtml('fa-globe') : avatarChip(a.name)}${esc(a.name)}</span>`).join('')}</div>
      <div class="th-evo-set-hint">这些对象将在同一段时间里各自演化，并可能彼此产生交集——只消耗一次 API 调用。</div>
      <label class="th-evo-frow th-evo-frow-stack">
        <span>时间跨度</span>
        <input type="text" class="th-evo-field th-evo-f-span" value="约半天" placeholder="如：约半天 / 三天 / 一个月">
      </label>
      <label class="th-evo-frow th-evo-frow-stack">
        <span>世界时间锚点（可选）</span>
        <input type="text" class="th-evo-field th-evo-f-worldtime" value="${esc(worldTimeLabel())}" placeholder="如：第三日 黄昏">
      </label>
      <label class="th-evo-frow th-evo-frow-stack">
        <span>总体方向提示（可选，作用于全体）</span>
        <div class="th-evo-dirchips">${DIR_CHIPS.map(d => `<button class="th-evo-dirchip" data-evo-dirchip="${esc(d)}" type="button">${esc(d)}</button>`).join('')}</div>
        <textarea class="th-evo-field th-evo-f-dir" rows="2" placeholder="如：城里出了件大事，让他们各自被卷入…"></textarea>
      </label>
      <div class="th-evo-form-actions">
        <button class="th-evo-primary" data-evo-coadvance-run type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-forward')} 开始联合推演</button>
      </div>
    </div>`;
  } else if (_sheet.kind === 'charConfig') {
    const a = getActor(_sheet.actorId);
    title = (a?.source === 'world' ? '线程配置 · ' : '角色配置 · ') + (a?.name || '');
    const isWorld = a?.source === 'world';
    const wbList = _ceWb.length
      ? _ceWb.map((r, i) => `<span class="th-evo-wbref">${iconHtml('fa-book')} ${esc(r.name)}<button class="th-evo-wbref-x" data-evo-wbref-del="${i}" type="button">${iconHtml('fa-xmark')}</button></span>`).join('')
      : `<span class="th-evo-empty-sub">未关联任何世界书条目</span>`;
    inner = `<div class="th-evo-form">
      <label class="th-evo-frow th-evo-frow-stack"><span>名称</span>
        <input type="text" class="th-evo-field th-evo-c-name" value="${esc(a?.name || '')}"></label>
      ${isWorld ? `<label class="th-evo-frow th-evo-frow-stack"><span>演化维度（如：势力动向 / 民生经济）</span>
        <input type="text" class="th-evo-field th-evo-c-dim" value="${esc(a?.dimension || '')}"></label>` : ''}
      <label class="th-evo-frow th-evo-frow-stack"><span>${isWorld ? '世界观背景设定' : '角色设定'}</span>
        <textarea class="th-evo-field th-evo-c-persona" rows="4" placeholder="${isWorld ? '这条世界线的背景、格局、已知态势…' : '这个角色的身份、性格、处境…'}">${esc(a?.persona || '')}</textarea></label>
      <div class="th-evo-frow th-evo-frow-stack">
        <span>专属世界书条目（推演时附加进设定）</span>
        <div class="th-evo-wbrefs">${wbList}</div>
        <button class="th-evo-chip" data-evo-wb-add type="button" ${isWorldbookAvailable() ? '' : 'disabled'}>${iconHtml('fa-plus')} ${isWorldbookAvailable() ? '从世界书添加' : '当前环境无世界书接口'}</button>
      </div>
      <label class="th-evo-frow th-evo-frow-stack"><span>额外设定/约束（可选）</span>
        <textarea class="th-evo-field th-evo-c-note" rows="2" placeholder="如：固定口癖 / 不可发生的事 / 当前隐藏目标…">${esc(a?.extraNote || '')}</textarea></label>
      <div class="th-evo-set-glabel">${iconHtml('fa-wand-magic-sparkles')} 专属内置提示词</div>
      <label class="th-evo-pck"><input type="checkbox" class="th-evo-c-usecustom" ${a?.useCustomPrompt ? 'checked' : ''}>
        <span>勾选则推演用下面这条专属提示词；不勾则用${isWorld ? '「世界背景推演」' : '「单人推演」'}默认模板</span></label>
      <textarea class="th-evo-field th-evo-c-prompt" rows="6" placeholder="该对象专属的推演提示词（留空＝用默认模板）。可用占位符：{{name}} {{span}} {{worldTime}} {{directionBlock}}">${esc(a?.customPrompt || '')}</textarea>
      <button class="th-evo-chip th-evo-chip-sm" data-evo-c-prompt-fill type="button">${iconHtml('fa-rotate-left')} 填入内置范本</button>
      <div class="th-evo-form-actions"><button class="th-evo-primary" data-evo-charcfg-save type="button">${iconHtml('fa-check')} 保存配置</button></div>
    </div>`;
  } else if (_sheet.kind === 'wbPick') {
    title = '选世界书条目';
    inner = wbPickInnerHtml();
  } else if (_sheet.kind === 'settings') {
    title = '世界演化设置';
    inner = settingsInnerHtml();
  } else if (_sheet.kind === 'streaming') {
    title = '推演中…';
    inner = `<div class="th-evo-streaming">
      <div class="th-evo-stream-spin">${iconHtml('fa-spinner')} 正在推演，AI 生成的内容会实时显示在下方</div>
      <pre class="th-evo-stream-text" data-evo-stream>${esc(_stream || '……')}</pre>
    </div>`;
  } else if (_sheet.kind === 'subEdit') {
    title = _sheet.subId ? '编辑订阅组' : '新建订阅组';
    inner = subEditInnerHtml(_sheet.subId);
  } else if (_sheet.kind === 'worldEvent') {
    title = _sheet.id ? '编辑世界大事' : '登记世界大事';
    inner = worldEventInnerHtml(_sheet.id);
  } else if (_sheet.kind === 'returnBrief') {
    title = '此间世界日报 · 统一归来简报';
    inner = `<div class="th-evo-form"><div class="th-evo-set-hint">${iconHtml('fa-newspaper')} 零额度自动汇总当前世界大势、离场人物、地点近况、时间暗账与编年史；也可一键交由 AI 润色为开场故事旁白。</div>
      ${renderWorldDailyBriefHtml(_sheet.text, worldTimeLabel())}
      <div class="th-evo-form-actions" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="th-evo-chip" data-evo-brief-polish type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-wand-magic-sparkles')} AI 润色成故事日报</button>
        <button class="th-evo-chip" data-evo-brief-copy type="button">${iconHtml('fa-copy')} 复制全文</button>
        <button class="th-evo-primary" data-evo-brief-inject type="button" title="带回主聊（遵循注入台默认去向）">${iconHtml('fa-paper-plane')} 带回主聊</button>
      </div></div>`;
  } else if (_sheet.kind === 'advance') {
    const a = getActor(_sheet.actorId);
    title = '推进演化 · ' + (a?.name || '');
    inner = `<div class="th-evo-form">
      <label class="th-evo-frow th-evo-frow-stack">
        <span>时间跨度（这段不在场过了多久）</span>
        <input type="text" class="th-evo-field th-evo-f-span" value="约半天" placeholder="如：约半天 / 三天 / 一个月">
      </label>
      <label class="th-evo-frow th-evo-frow-stack">
        <span>世界时间锚点（可选，留空自动读世界信息）</span>
        <input type="text" class="th-evo-field th-evo-f-worldtime" value="${esc(worldTimeLabel())}" placeholder="如：第三日 黄昏">
      </label>
      <label class="th-evo-frow th-evo-frow-stack">
        <span>方向提示（可选，给个走向/侧重）</span>
        <div class="th-evo-dirchips">${DIR_CHIPS.map(d => `<button class="th-evo-dirchip" data-evo-dirchip="${esc(d)}" type="button">${esc(d)}</button>`).join('')}</div>
        <textarea class="th-evo-field th-evo-f-dir" rows="2" placeholder="如：让她在这段时间里筹备一件事 / 遇到旧识 / 心境转变…"></textarea>
      </label>
      <div class="th-evo-form-actions">
        <button class="th-evo-primary" data-evo-advance-run type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-forward')} 开始推演</button>
      </div>
    </div>`;
  } else if (_sheet.kind === 'entryEdit') {
    const a = getActor(_sheet.actorId);
    const entry = a?.timeline.find(x => x.id === (_sheet as any).entryId);
    title = '编辑这段演化';
    inner = `<div class="th-evo-form">
      <label class="th-evo-frow th-evo-frow-stack"><span>世界时间</span>
        <input type="text" class="th-evo-field th-evo-e-worldtime" value="${esc(entry?.worldTime || '')}"></label>
      <label class="th-evo-frow th-evo-frow-stack"><span>摘要</span>
        <textarea class="th-evo-field th-evo-e-summary" rows="5">${esc(entry?.summary || '')}</textarea></label>
      <label class="th-evo-frow th-evo-frow-stack"><span>关键事件（每行一条）</span>
        <textarea class="th-evo-field th-evo-e-events" rows="3">${esc((entry?.events || []).join('\n'))}</textarea></label>
      <div class="th-evo-form-actions"><button class="th-evo-primary" data-evo-entry-save type="button">${iconHtml('fa-check')} 保存</button></div>
    </div>`;
  } else if (_sheet.kind === 'prompt') {
    // 提示词可能属于 evolution / wstate / wplace，任取其模板名，appId 从 id 前缀推导。
    const pid = (_sheet as any).id as string;
    const pApp = pid === 'world.pulse' ? 'world' : pid === 'social.pulse' ? 'social' : pid.startsWith('wstate') ? 'wstate' : pid.startsWith('wplace') ? 'wplace' : 'evolution';
    const tpl = getPromptTemplate(pid);
    title = '提示词 · ' + (tpl?.name || '');
    inner = promptEditPanelHtml(pApp, pid);
  } else if (_sheet.kind === 'clock') {
    title = '世界钟盘 · 授时';
    inner = clockSheetHtml();
  } else if (_sheet.kind === 'versions') {
    title = '版本快照与恢复';
    const staged = readStagedEvolution();
    const snapshots = listEvolutionSnapshots().filter(x => x.chatId === evolutionChatId());
    inner = `${staged && staged.status !== 'committed' ? `<div role="status">候选状态：${esc(staged.status)} · 来源版本 ${esc(staged.sourceRevision)}</div>
      <details><summary>查看候选内容</summary><pre>${esc(JSON.stringify(staged.data, null, 2))}</pre></details>
      ${staged.status === 'blocked' ? `<button class="th-evo-chip" data-evo-recover type="button">${iconHtml('fa-rotate-left')} 重试恢复旧状态</button>` : `<button class="th-evo-chip" data-evo-discard-candidate type="button">${iconHtml('fa-trash')} 丢弃候选</button>`}` : '<div>没有未提交候选。</div>'}
      ${snapshots.map(x => `<div class="thw-evo-chron"><div>${esc(new Date(x.createdAt).toLocaleString())} · ${esc(x.sourceRevision)} · ${x.storeKeys.length} 份资料</div><button class="th-evo-chip" data-evo-restore="${esc(x.snapshotId)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-rotate-left')} 恢复</button></div>`).join('') || '<div>尚无推进前快照。</div>'}`;
  }
  return `<div class="th-evo-view" role="region">
    <div class="th-evo-view-head"><button class="th-evo-view-back" data-evo-sheet-close type="button">${iconHtml('fa-arrow-left')}</button><span>${esc(title)}</span></div>
    <div class="th-evo-view-body">${inner}</div>
  </div>`;
}

// MARK_PROMPTS_LIST

function openPromptsList(): void { _setCat = 'prompts'; _gWb = (getEvoConfig().globalWbRefs || []).slice(); openSheet({ kind: 'settings' }); }

// MARK_EVT

// ==================== 事件绑定（一次性委托）====================
function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._evoBound) return;
  (root as any)._evoBound = true;
  root.addEventListener('click', (e: Event) => { void onClick(e); });
  root.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target as HTMLElement | null;
    if (!t || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/i.test(t.tagName)) return;
    const btn = t.closest('[role="button"][tabindex="0"]') as HTMLElement | null;
    if (btn) { e.preventDefault(); void onClick({ target: btn } as unknown as Event); }
  });
  root.addEventListener('input', (e: Event) => {
    const t = e.target as HTMLElement;
    if (t?.classList.contains('th-evo-s-intensity')) {
      const lbl = rootEl()?.querySelector('.th-evo-s-int-lbl');
      if (lbl) lbl.textContent = (t as HTMLInputElement).value;
    }
  });
  root.addEventListener('change', (e: Event) => {
    const t = e.target as HTMLElement;
    // 世界书同步面板的 select/number 改值即存（app→角色卡世界书，方向②）
    if (t.closest('[data-wbsync-app]') && bindWbSyncPanelChange(e)) return;
    // 注入片段 / API 利用 / 记忆面板的 change
    if (t.closest('[data-inj-app]') && bindInjectPlanPanelChange(e)) return;
    if (t.closest('[data-apiplan-app]') && bindApiPlanPanelChange(e)) return;
    if (t.closest('[data-amem-app]') && bindAppMemPanel(e)) return;
    // 基调透镜：世界线视图顶栏下拉，改即存、即重渲染（罩住后续推演）
    if (t.classList.contains('thw-evo-tone-sel')) { saveEvoConfig({ toneKey: (t as HTMLSelectElement).value }); render(); return; }
    // 设置面板：烈度滑条实时标签
    if (t.classList.contains('th-evo-s-intensity')) { const lbl = rootEl()?.querySelector('.th-evo-s-int-lbl'); if (lbl) lbl.textContent = (t as HTMLInputElement).value; return; }
    // 世界大事：切换事件类型 → 重渲染以更新阶段选项与进度条
    if (t.classList.contains('th-evo-we-kind') && _sheet?.kind === 'worldEvent') {
      const stEl = rootEl()?.querySelector('.th-evo-we-stage') as HTMLSelectElement | null;
      const nameEl = rootEl()?.querySelector('.th-evo-we-name') as HTMLInputElement | null;
      const descEl = rootEl()?.querySelector('.th-evo-we-desc') as HTMLTextAreaElement | null;
      // 暂存当前输入，重渲染时不丢（用一次性覆盖）
      _weDraft = { name: nameEl?.value || '', kind: (t as HTMLSelectElement).value as EvoEventKind, stage: Number(stEl?.value) || 0, desc: descEl?.value || '' };
      render(); return;
    }
    // 订阅开关（即时启停）
    const subTog = t.closest('[data-evo-sub-toggle]') as HTMLInputElement | null;
    if (subTog) { updateSubscription(subTog.getAttribute('data-evo-sub-toggle') || '', { enabled: subTog.checked }); return; }
    // 设置分类「世界态」内联字段（无论当前 _mode）改值即存
    if (_sheet?.kind === 'settings' && _setCat === 'wstate') { if (wstateChange(t)) return; }
    if (_mode === 'wstate') { if (wstateChange(t)) return; return; }
    // 列表多选 checkbox
    const sel = t.closest('[data-evo-sel]') as HTMLInputElement | null;
    if (sel) {
      const id = sel.getAttribute('data-evo-sel') || '';
      if (sel.checked) _selected.add(id); else _selected.delete(id);
      render();
      return;
    }
    // 世界书选择走共享复选器 wbPicker（自管展开/勾选/加载），此处无需再处理 change。
  });
}

async function onClick(e: Event): Promise<void> {
  const t = e.target as HTMLElement;
  if (t.closest('[data-evo-versions]')) { openSheet({ kind: 'versions' }); return; }
  const lock = t.closest('[data-evo-lock]');
  if (lock) { const id = lock.getAttribute('data-evo-lock') || ''; if (!setEvolutionLocked(id, !isEvolutionLocked(id))) toast('error', '锁定状态未保存'); render(); return; }
  if (t.closest('[data-evo-discard-candidate]')) { if (!clearStagedEvolution()) toast('error', '候选未能清除，原内容保留'); render(); return; }
  if (t.closest('[data-evo-recover]')) { const status = recoverStagedEvolution(); toast(status === 'failed' ? 'success' : 'error', status === 'failed' ? '已恢复推进前状态' : `恢复未完成：${status}`); render(); return; }
  const restore = t.closest('[data-evo-restore]');
  if (restore && !_busy) {
    const id = restore.getAttribute('data-evo-restore') || '';
    const chat = evolutionChatId();
    const snapshot = listEvolutionSnapshots().find(x => x.snapshotId === id && x.chatId === chat);
    const base = snapshot && captureEvolutionBase(snapshot.storeKeys, snapshot.actorIds);
    if (!base) { toast('warning', '对象已锁定或当前资料未保存，不能恢复'); return; }
    if (await confirmBox('恢复这次推进之前的演化、世界钟和相关场景记忆？当前版本也会保留快照。') && chat === evolutionChatId()) {
      const status = restoreEvolutionSnapshot(id, base);
      toast(status === 'committed' ? 'success' : 'error', status === 'committed' ? '版本已恢复' : `恢复未完成：${status}`);
      if (status === 'committed') { refreshDateInject(); for (const actor of getActors()) refreshInject(actor.id); }
      render();
    }
    return;
  }
  // 仿真一体化总控条
  if (t.closest('[data-evo-hub]') && await handleEvoHubClick(t, render, openUnifiedBrief, { isExternalBusy: () => _busy, onAfterRollback: () => { refreshDateInject(); for (const a of getActors()) refreshInject(a.id); } })) return;
  // 左轨四视图切换 + 人物暗线卡片墙/关系星图切换
  const modeBtn = t.closest('[data-evo-mode]') as HTMLElement | null;
  if (modeBtn) { _mode = (modeBtn.getAttribute('data-evo-mode') as EvoMode) || 'actors'; _sheet = null; render(); return; }
  const aviewBtn = t.closest('[data-evo-aview]') as HTMLElement | null;
  if (aviewBtn) { _actorViewMode = aviewBtn.getAttribute('data-evo-aview') === 'star' ? 'star' : 'cards'; render(); return; }
  // sheet/页内面板 关闭（全模式通用）：点返回条即返回上层
  if (t.closest('[data-evo-sheet-close]')) { closeSheet(); return; }
  // 左轨全局操作（全模式通用，须在 wstate 委托之前）
  if (t.closest('[data-evo-prompts]')) { openPromptsList(); return; }
  if (t.closest('[data-evo-settings]')) { _setCat = 'general'; _gWb = (getEvoConfig().globalWbRefs || []).slice(); openSheet({ kind: 'settings' }); return; }
  // 世界钟盘
  if (t.closest('[data-evo-clock]')) { openSheet({ kind: 'clock' }); return; }
  const clk = t.closest('[data-evo-clk]') as HTMLElement | null;
  if (clk) {
    const op = clk.getAttribute('data-evo-clk');
    if (op === '+1h') advanceHours(1);        // +1 小时
    else if (op === '+halfday') advanceHours(12);
    else if (op === '+1d') advanceDays(1);
    else if (op === 'nextmorning') jumpToNextMorning();
    refreshDateInject();
    render(); return;
  }
  if (t.closest('[data-evo-clk-set]')) {
    const root = rootEl(); if (!root) return;
    const num = (sel: string, def: number) => { const el = root.querySelector(sel) as HTMLInputElement | null; const n = Number(el?.value); return el && Number.isFinite(n) ? Math.floor(n) : def; };
    const eraEl = root.querySelector('.th-evo-clk-era') as HTMLInputElement | null;
    const c = getWorldClock();
    setWorldClock({
      era: (eraEl?.value || '').trim(), year: num('.th-evo-clk-year', c.year), month: num('.th-evo-clk-month', c.month),
      day: num('.th-evo-clk-day', c.day), hour: num('.th-evo-clk-hour', c.hour), minute: num('.th-evo-clk-min', c.minute),
      initialized: true,
    });
    refreshDateInject();
    toast('success', '世界起点已设定'); render(); return;
  }
  if (t.closest('[data-evo-clk-saveauto]')) {
    const root = rootEl(); if (!root) return;
    const ck = (sel: string) => (root.querySelector(sel) as HTMLInputElement | null)?.checked;
    const per = Number((root.querySelector('.th-evo-clk-perround') as HTMLInputElement | null)?.value);
    setWorldClock({
      autoReadFloor: !!ck('.th-evo-clk-autoread'), autoAdvance: !!ck('.th-evo-clk-auto'),
      injectDate: !!ck('.th-evo-clk-injdate'),
      perRoundMinutes: Number.isFinite(per) ? Math.max(0, Math.floor(per)) : getWorldClock().perRoundMinutes,
    });
    refreshDateInject();
    toast('success', '授时设置已保存'); render(); return;
  }
  if (t.closest('[data-evo-clk-readnow]')) {
    try {
      const floors = readTavernFloors(4) || '';
      const parsed = parseStoryTime(String(floors));
      if (parsed) { setWorldClock({ ...parsed, initialized: true }); toast('success', '已从正文读取时间'); }
      else toast('info', '正文里没找到明确的日期/时间线索');
    } catch (err) { void err; toast('warning', '读取失败'); }
    render(); return;
  }
  if (t.closest('[data-evo-clk-seedcal]')) {
    try {
      const c = getWorldClock();
      const pad2 = (n: number) => (n < 10 ? '0' + n : String(n));
      const list = FESTIVALS.map(f => ({ dateKey: `${c.year}-${pad2(f.month)}-${pad2(f.day)}`, title: f.title, type: 'festival', note: f.ambience }));
      const n = addMemosBulk(list);
      toast('success', `已铺入 ${n} 个节日到日历（${c.year} 年）`);
    } catch (err) { void err; toast('warning', '铺入失败'); }
    return;
  }
  if (t.closest('[data-evo-returnbrief]')) { openUnifiedBrief(); return; }
  if (t.closest('[data-evo-brief-polish]')) { void runReturnBrief(); return; }
  if (t.closest('[data-evo-brief-copy]')) {
    if (_sheet?.kind === 'returnBrief') {
      copySafeText(_sheet.text);
      toast('success', '已复制简报全文');
    }
    return;
  }
  if (t.closest('[data-evo-brief-inject]')) { if (_sheet?.kind === 'returnBrief') { addToStash('evolution', '统一归来简报', _sheet.text); toast('success', backfeedToastText('统一归来简报')); closeSheet(); } return; }
  // 节拍视图：手动新增世界级大事（打开 worldEvent 编辑 sheet；保存后行内即有「引到论坛」入口）
  if (t.closest('[data-evo-we-new]')) { openSheet({ kind: 'worldEvent' }); return; }
  const weEdit = t.closest('[data-evo-we-edit]') as HTMLElement | null;
  if (weEdit) { openSheet({ kind: 'worldEvent', id: weEdit.getAttribute('data-evo-we-edit') || '' }); return; }
  const weDel = t.closest('[data-evo-we-del]') as HTMLElement | null;
  if (weDel) { deleteWorldEvent(weDel.getAttribute('data-evo-we-del') || ''); render(); return; }
  // 把世界大事引到世界论坛，让匿名网友吃瓜热议
  const weEcho = t.closest('[data-evo-we-echo]') as HTMLElement | null;
  if (weEcho) {
    const w = getWorldEvents().find(x => x.id === (weEcho.getAttribute('data-evo-we-echo') || ''));
    if (w) {
      try {
        const fn = (window as any).__th_world_forum__?.forumEchoEvent;
        if (typeof fn === 'function') fn(`${w.name}（${w.phase}）：${w.desc}`);
        else toast('warning', '世界论坛未就绪');
      } catch (e) { void e; toast('error', '引流到论坛失败'); }
    }
    return;
  }
  const chronDel = t.closest('[data-evo-chron-del]') as HTMLElement | null;
  if (chronDel) { deleteChronicle(chronDel.getAttribute('data-evo-chron-del') || ''); render(); return; }
  // 清空编年史 / 清空全部演化数据（破坏性，走二次确认）
  if (t.closest('[data-evo-chron-clear]')) { void thConfirm({ title: '清空编年史', message: '删除全部大事记？演化对象与时间线保留。不可恢复。', danger: true, confirmText: '清空' }).then(ok => { if (ok) { clearChronicle(); render(); thToast('已清空编年史', 'success'); } }); return; }
  if (t.closest('[data-evo-clear-all]')) { void thConfirm({ title: '清空全部演化数据', message: '删除全部演化对象/世界线、时间线、订阅、世界大事、编年史与世界钟？设置偏好保留。不可恢复。', danger: true, confirmText: '全部清空' }).then(ok => { if (ok) { clearAllEvolution(); render(); thToast('已清空全部演化数据', 'success'); } }); return; }
  // 订阅视图：CRUD（全在主区，非 wstate）
  if (t.closest('[data-evo-sub-new]')) { openSheet({ kind: 'subEdit' }); return; }
  const subEdit = t.closest('[data-evo-sub-edit]') as HTMLElement | null;
  if (subEdit) { openSheet({ kind: 'subEdit', subId: subEdit.getAttribute('data-evo-sub-edit') || '' }); return; }
  const subDel = t.closest('[data-evo-sub-del]') as HTMLElement | null;
  if (subDel) { const id = subDel.getAttribute('data-evo-sub-del') || ''; confirmBox('删除这个订阅组？组内对象与其演化都保留，只删除这个自动推进的分组。').then(ok => { if (ok) { deleteSubscription(id); render(); } }); return; }
  const subRun = t.closest('[data-evo-sub-run]') as HTMLElement | null;
  if (subRun) { void runSubscription(subRun.getAttribute('data-evo-sub-run') || ''); return; }
  // 设置分类「世界态」内联面板的点击（锚点展开/完成、清空、删锚点、地点绑定）
  if (_sheet?.kind === 'settings' && _setCat === 'wstate') {
    // 地点绑定需要世界态视图的全屏复选 sheet：切到世界态视图再打开，避免在设置里绑不了
    if (t.closest('[data-ws-place-add]')) { _sheet = null; _mode = 'wstate'; render(); setTimeout(() => { const r = rootEl(); if (r) { const btn = r.querySelector('[data-ws-place-add]') as HTMLElement | null; btn?.click(); } }, 0); return; }
    if (wstateClick(t)) return;
  }
  // 设置分类「地点」内联面板的点击（清空地点）
  if (_sheet?.kind === 'settings' && _setCat === 'places') {
    if (placesSettingsClick(t)) return;
  }
  // 若有 sheet 打开，sheet 内的提交类点击优先处理（含 wstate 模式下从左轨打开的 设置/提示词/世界书 sheet）。
  if (_sheet && await onSheetClick(t)) return;
  // 世界态模式：其余点击交给 world-state-ui 处理
  if (_mode === 'wstate') { if (wstateClick(t)) return; return; }
  // 地点模式：其余点击交给 places-ui 处理
  if (_mode === 'places') { if (placesClick(t)) return; return; }
  if (t.closest('[data-evo-back]')) { go({ name: 'list' }); return; }
  if (t.closest('[data-evo-pick]')) { openSheet({ kind: 'pick' }); return; }
  if (t.closest('[data-evo-selclear]')) { _selected.clear(); render(); return; }
  if (t.closest('[data-evo-coadvance]')) { if (_selected.size >= 2) { openSheet({ kind: 'coadvance' }); } else { toast('warning', '至少选 2 个对象再联合推演'); } return; }

  // 世界背景演化线：主 modal 上的预设按钮（一点开线）
  const presetBtn = t.closest('[data-evo-preset]') as HTMLElement | null;
  if (presetBtn) {
    const key = presetBtn.getAttribute('data-evo-preset') || '';
    const p = getWorldPreset(key);
    if (p) {
      const existed = getActors().find(x => x.presetKey === p.key);
      const a = ensureActor({ source: 'world', name: p.name, dimension: p.dimension, persona: p.backdrop, presetKey: p.key, customPrompt: p.prompt, worldbookRefs: [] });
      // 预设按名自动绑定世界书条目并持久化（仅首次开线时绑，之后尊重玩家手动增删）。
      if (!existed && p.wbBind?.length && isWorldbookAvailable()) {
        resolveWbRefsByName(p.wbBind).then(refs => {
          if (refs.length) {
            const cur = getActor(a.id);
            if (cur && !(cur.worldbookRefs && cur.worldbookRefs.length)) {
              updateActorConfig(a.id, { worldbookRefs: refs });
              if (_view.name === 'detail' && _view.actorId === a.id) render();
            }
          }
        });
      }
      go({ name: 'detail', actorId: a.id });
    }
    return;
  }
  // 主 modal 上的「自定义维度」（data-evo-pick-world 空值，与 pick sheet 内同名按钮共用语义）
  if (_view.name === 'list') {
    const wbtn = t.closest('[data-evo-pick-world]') as HTMLElement | null;
    if (wbtn) {
      ask('自定义世界演化维度（如：宫廷权斗 / 灵气复苏）：').then(v => {
        if (v != null && v.trim()) { const a = ensureActor({ source: 'world', name: '世界·' + v.trim(), dimension: v.trim() }); go({ name: 'detail', actorId: a.id }); }
      });
      return;
    }
    // 卡片上的「推进」「配置」按钮
    const cav = t.closest('[data-evo-card-advance]') as HTMLElement | null;
    if (cav) { openSheet({ kind: 'advance', actorId: cav.getAttribute('data-evo-card-advance') || '' }); return; }
    const ccfg = t.closest('[data-evo-card-cfg]') as HTMLElement | null;
    if (ccfg) { const id = ccfg.getAttribute('data-evo-card-cfg') || ''; const a = getActor(id); _ceWb = (a?.worldbookRefs || []).slice(); openSheet({ kind: 'charConfig', actorId: id }); return; }
  }

  const openBtn = t.closest('[data-evo-open]') as HTMLElement | null;
  if (openBtn) { go({ name: 'detail', actorId: openBtn.getAttribute('data-evo-open') || '' }); return; }

  if (await onSheetClick(t)) return;
  if (onDetailClick(t)) return;
}

// 详情视图点击
function onDetailClick(t: HTMLElement): boolean {
  if (_view.name !== 'detail' || !_view.actorId) return false;
  const aid = _view.actorId;
  if (t.closest('[data-evo-advance]')) { openSheet({ kind: 'advance', actorId: aid }); return true; }
  if (t.closest('[data-evo-charcfg]')) { const a = getActor(aid); _ceWb = (a?.worldbookRefs || []).slice(); openSheet({ kind: 'charConfig', actorId: aid }); return true; }
  // 回流档切换（详情条上的三按钮）
  const rfBtn = t.closest('[data-evo-reflow]') as HTMLElement | null;
  if (rfBtn) { updateActorConfig(aid, { reflowDefault: (rfBtn.getAttribute('data-evo-reflow') as EvoReflow) || 'background' }); render(); return true; }
  // 置顶切换
  if (t.closest('[data-evo-pin]')) { const a = getActor(aid); updateActorConfig(aid, { pinned: !a?.pinned }); render(); return true; }
  if (t.closest('[data-evo-actor-del]')) {
    confirmBox('删除这个演化对象及其全部时间线？').then(ok => { if (ok) { uninjectWorld('th_world_evo_' + aid); deleteActor(aid); go({ name: 'list' }); } });
    return true;
  }
  const ee = t.closest('[data-evo-entry-edit]') as HTMLElement | null;
  if (ee) { openSheet({ kind: 'entryEdit', actorId: aid, entryId: ee.getAttribute('data-evo-entry-edit') || '' }); return true; }
  const ed = t.closest('[data-evo-entry-del]') as HTMLElement | null;
  if (ed) { const eid = ed.getAttribute('data-evo-entry-del') || ''; confirmBox('删除这段演化？').then(ok => { if (ok) { deleteEntry(aid, eid); refreshInject(aid); render(); } }); return true; }
  const ewx = t.closest('[data-evo-entry-wx]') as HTMLElement | null;
  if (ewx) { void evoToWechat(aid, ewx.getAttribute('data-evo-entry-wx') || ''); return true; }
  const eth = t.closest('[data-evo-entry-theater]') as HTMLElement | null;
  if (eth) {
    const a = getActor(aid);
    const e = a?.timeline.find(x => x.id === (eth.getAttribute('data-evo-entry-theater') || ''));
    if (a && e) {
      const opener = (window as any).__th_world_theater__?.openWithSeed;
      if (typeof opener === 'function') {
        opener({ title: `${a.name} · 镜头外番外`, topic: `承接 ${a.name} 刚才在镜头外的这段经历展开一段平行切片：${e.summary}`, actorNames: a.source !== 'world' ? [a.name] : [] });
      } else { toast('info', '小剧场入口尚未就绪'); }
    }
    return true;
  }
  const ecp = t.closest('[data-evo-entry-copy]') as HTMLElement | null;
  if (ecp) {
    const a = getActor(aid);
    const e = a?.timeline.find(x => x.id === (ecp.getAttribute('data-evo-entry-copy') || ''));
    if (a && e) { copySafeText(`${a.name}${e.worldTime ? `（${e.worldTime}）` : ''}：${e.summary}`); toast('success', '已复制这段演化'); }
    return true;
  }
  if (t.closest('[data-evo-goal-add],[data-evo-goal-done],[data-evo-goal-del],[data-evo-rel-add],[data-evo-rel-del],[data-evo-growth-add],[data-evo-growth-del]')) {
    void handleActorProfileClick(t, render);
    return true;
  }
  const ebf = t.closest('[data-evo-entry-backfeed]') as HTMLElement | null;
  if (ebf) {
    const a = getActor(aid);
    const e = a?.timeline.find(x => x.id === (ebf.getAttribute('data-evo-entry-backfeed') || ''));
    if (a && e) {
      const body = `${a.name}${e.worldTime ? `（${e.worldTime}）` : ''}：${e.summary}${e.events?.length ? '\n关键事件：' + e.events.join('；') : ''}`;
      addToStash('evolution', `${a.name} · 演化片段`, body);
      toast('success', backfeedToastText(`${a.name}的演化片段`));
    }
    return true;
  }
  return false;
}

// 设计补充：演化 → 微信联动。把某条演化转成「ta 主动发来的微信」，落到微信会话里等你回复。
async function evoToWechat(actorId: string, entryId: string): Promise<void> {
  if (_busy) { toast('warning', '正在生成，请稍候'); return; }
  const a = getActor(actorId); if (!a) return;
  if (!requireEvolutionFeature('message', '演化主动消息')) return;
  if (a.source === 'world') { toast('warning', '世界背景线没有可联系的角色'); return; }
  const entry = a.timeline.find(x => x.id === entryId); if (!entry) return;
  // 找/建一个该角色的联系人：优先 contact 来源直接用；否则按名字找已有联系人；都没有则提示去微信建
  let contactId = '';
  if (a.source === 'contact' && a.sourceRef) contactId = a.sourceRef;
  if (!contactId) { const c = getContacts().find(x => x.name === a.name); if (c) contactId = c.id; }
  if (!contactId) { toast('warning', `请先在微信通讯录里添加「${a.name}」，再用此功能`); return; }
  if (!getContact(contactId)) { toast('warning', '联系人已不存在'); return; }
  // 复用已有单聊或新建
  const exist = listChats().find(ch => ch.kind === 'single' && ch.contactIds[0] === contactId);
  const chat = exist || createChat({ kind: 'single', name: getContact(contactId)?.name || a.name, contactIds: [contactId] });
  // 生成一条「想找你」的开场消息（基于这段演化）
  _busy = true; toast('info', `${a.name} 正在给你发消息…`);
  try {
    const msgSys = getPromptText('evolution.message')
      .replace(/\{\{\s*name\s*\}\}/g, a.name)
      .replace(/\{\{\s*persona\s*\}\}/g, a.persona ? `你的设定：${a.persona}` : '')
      .replace(/\{\{\s*summary\s*\}\}/g, entry.summary);
    const text = await chatGenerate({ system: msgSys, user: '发一条想找我聊的微信开场消息。', aiPresetName: getEvoConfig().aiPresetName || undefined, jailbreak: evoJailbreak(), qualityBlocks: QUALITY_DIALOGUE, promptId: 'evolution.message', actionId: 'evolution.message' });
    const msg = (text || '').trim().replace(/^["「]|["」]$/g, '') || `欸，在吗？刚发生了点事想跟你说…`;
    appendMessage(chat.id, { senderId: contactId, kind: 'text', content: msg });
    toast('success', `${a.name} 给你发了微信，去微信看看吧`);
  } catch (err) {
    if (err instanceof Error && err.name === 'StaleWorldRequestError') return;
    toast('warning', 'AI 生成失败，未写入消息，可稍后重试');
  } finally { _busy = false; render(); }
}

// ==================== 涟漪外溢（够格的演化静默扩散到其它 app）====================
// 铁律：涟漪是锦上添花，全程静默、不切 app、不阻塞演化，任何一步失败都吞掉。
//   分档：rumor(可成传闻)→微博公域讨论(只用公开信息)；intrude(可闯入)→在微博基础上，
//   若该角色已在通讯录，再私聊发一条「想找你」的微信。background(纯背景)不外溢。
async function maybeRipple(o: { actorName: string; isWorld: boolean; reflow: EvoReflow; summary: string; rumor?: string; events: string[] }, isCurrent: () => boolean): Promise<void> {
  try {
    if (!isCurrent()) return;
    if (!isFeatureOn('evolution', 'ripple')) return;
    const rc = getEvoConfig();
    if (!rc.rippleEnabled) return;
    if (o.reflow === 'background') return; // 纯背景不外溢
    // 公域可见的话头：优先用「可外传的风声」，否则退回首条 event / summary 概要
    const publicGist = (o.rumor && o.rumor.trim()) || o.events[0] || o.summary.slice(0, 80);
    if (!publicGist) return;
    const spread: string[] = [];
    // ① 公域讨论（rumor / intrude 都发；直接推入世界论坛，保留旧桥兜底）
    if (rc.rippleWeibo !== false) {
      try {
        const forumApi = (window as any).__th_world_forum__;
        const forumFn = forumApi?.forumSilentEcho;
        if (typeof forumFn === 'function') {
          const text = o.isWorld ? publicGist : `【${o.actorName}】${publicGist}`;
          if (await forumFn(text)) spread.push('世界论坛');
        } else {
          const wb = (window as any).__th_world_weibo__?.weiboEchoEvent;
          if (typeof wb === 'function') { await wb(publicGist, { actor: o.isWorld ? undefined : o.actorName }); spread.push('世界论坛'); }
        }
      } catch (e) { void e; }
    }
    // ①b 重大世界演化事件自动汇入世界日历（尊重日历 aggregateExternal 开关与去重）
    try {
      const calApi = (window as any).__th_world_cal__;
      if (typeof calApi?.calPushEvent === 'function' && publicGist) {
        const clk = getWorldClock();
        const dk = `${String(Math.max(1, clk.year || 1)).padStart(4, '0')}-${String(clk.month || 1).padStart(2, '0')}-${String(clk.day || 1).padStart(2, '0')}`;
        const title = o.isWorld ? `世界事件：${publicGist.slice(0, 26)}` : `${o.actorName} 动向：${publicGist.slice(0, 22)}`;
        if (calApi.calPushEvent({ dateKey: dk, title, type: 'world', sourceApp: 'evolution', sourceLabel: '世界演化', note: publicGist.slice(0, 140) })) {
          spread.push('日历');
        }
      }
    } catch (e) { void e; }
    if (!isCurrent()) return;
    // ② 仅 intrude 且是具体角色：私聊闯入一条微信（分档可关）
    if (o.reflow === 'intrude' && !o.isWorld && rc.rippleWechat !== false) {
      try {
        const c = getContacts().find(x => !x.isUser && x.name === o.actorName);
        if (c) {
          const exist = listChats().find(ch => ch.kind === 'single' && ch.contactIds[0] === c.id);
          const chat = exist || createChat({ kind: 'single', name: c.name, contactIds: [c.id] });
          const personaBit = c.persona?.trim() ? `【你的人设】${c.persona.trim()}` : '';
          const rippleSys = getPromptText('evolution.ripple')
            .replace(/\{\{\s*name\s*\}\}/g, o.actorName)
            .replace(/\{\{\s*persona\s*\}\}/g, personaBit)
            .replace(/\{\{\s*summary\s*\}\}/g, o.summary);
          const text = await chatGenerate({
            system: rippleSys,
            user: '发一条想找我聊的微信开场消息。',
            aiPresetName: getEvoConfig().aiPresetName || undefined,
            jailbreak: evoJailbreak(),
            qualityBlocks: QUALITY_DIALOGUE,
            promptId: 'evolution.ripple',
            actionId: 'evolution.ripple',
          });
          const msg = (text || '').trim().replace(/^["「]|["」]$/g, '');
          if (msg && isCurrent()) { appendMessage(chat.id, { senderId: c.id, kind: 'text', content: msg }); spread.push('微信'); }
        }
      } catch (e) { void e; }
    }
    // 轻回执：让玩家知道这次涟漪额外花了额度、花在哪（默认开，可关）
    if (isCurrent() && spread.length && rc.rippleNotify !== false) {
      toast('info', `涟漪外溢：${o.actorName} 的动静扩散到了${spread.join('、')}`);
    }
  } catch (e) { void e; }
}

// MARK_EVT_SHEET

function fieldVal(sel: string): string {
  const el = rootEl()?.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | null;
  return el ? el.value.trim() : '';
}

// sheet 点击。返回 true=已处理。
async function onSheetClick(t: HTMLElement): Promise<boolean> {
  if (!_sheet) return false;
  // 方向 chip 快捷填（advance/coadvance 共用）：点一下把短语追加进方向输入框
  const dch = t.closest('[data-evo-dirchip]') as HTMLElement | null;
  if (dch) {
    const ta = rootEl()?.querySelector('.th-evo-f-dir') as HTMLTextAreaElement | null;
    if (ta) { const v = ta.value.trim(); const add = dch.getAttribute('data-evo-dirchip') || ''; ta.value = v ? v + '；' + add : add; ta.focus(); }
    return true;
  }
  // ---- 选对象 ----
  if (_sheet.kind === 'pick') {
    const npc = t.closest('[data-evo-pick-npc]') as HTMLElement | null;
    if (npc) {
      const name = npc.getAttribute('data-evo-pick-npc') || '';
      const persona = npc.getAttribute('data-evo-persona') || '';
      const a = ensureActor({ source: 'npc', sourceRef: name, name, persona });
      go({ name: 'detail', actorId: a.id }); return true;
    }
    const ct = t.closest('[data-evo-pick-contact]') as HTMLElement | null;
    if (ct) {
      const id = ct.getAttribute('data-evo-pick-contact') || '';
      const c = getContacts().find(x => x.id === id);
      if (c) {
        const a = ensureActor({ source: 'contact', sourceRef: c.id, name: c.name, persona: c.persona });
        if (c.wbKeys?.length && !(a.worldbookRefs || []).length) {
          const refs = c.wbKeys.map(k => { const p = parseWbEntryKey(k); return p.entry ? { book: p.book, uid: -1, name: p.entry } : null; }).filter((x): x is EvoWbRef => !!x);
          if (refs.length) updateActorConfig(a.id, { worldbookRefs: refs });
        }
        go({ name: 'detail', actorId: a.id });
      }
      return true;
    }
    if (t.closest('[data-evo-pick-custom]')) {
      ask('对象名称：').then(name => {
        if (name == null || !name.trim()) return;
        ask('角色设定（可空）：', '').then(persona => {
          const a = ensureActor({ source: 'custom', name: name.trim(), persona: (persona || '').trim() });
          go({ name: 'detail', actorId: a.id });
        });
      });
      return true;
    }
    return true;
  }
  // ---- 推进演化 ----
  if (_sheet.kind === 'advance') {
    if (t.closest('[data-evo-advance-run]')) {
      const aid = _sheet.actorId;
      const span = fieldVal('.th-evo-f-span') || '一段时间';
      const worldTime = fieldVal('.th-evo-f-worldtime') || worldTimeLabel();
      const dir = fieldVal('.th-evo-f-dir');
      await runAdvance(aid, { span, worldTime, direction: dir });
      return true;
    }
    return true;
  }
  // ---- 联合推演（多选一次 API）----
  if (_sheet.kind === 'coadvance') {
    if (t.closest('[data-evo-coadvance-run]')) {
      const span = fieldVal('.th-evo-f-span') || '一段时间';
      const worldTime = fieldVal('.th-evo-f-worldtime') || worldTimeLabel();
      const dir = fieldVal('.th-evo-f-dir');
      await runCoAdvance({ span, worldTime, direction: dir });
      return true;
    }
    return true;
  }
  // ---- 角色/线程配置 ----
  if (_sheet.kind === 'charConfig') {
    const aid = _sheet.actorId;
    if (t.closest('[data-evo-wb-add]')) { _wbPickSel = refsToKeys(_ceWb); openSheet({ kind: 'wbPick', actorId: aid, target: 'actor' }); return true; }
    const wbDel = t.closest('[data-evo-wbref-del]') as HTMLElement | null;
    if (wbDel) { _ceWb.splice(Number(wbDel.getAttribute('data-evo-wbref-del')), 1); render(); return true; }
    if (t.closest('[data-evo-c-prompt-fill]')) {
      const a = getActor(aid);
      const txt = a?.source === 'world'
        ? (getWorldPreset(a.presetKey || '')?.prompt || getPromptText('evolution.world'))
        : buildActorBuiltinPrompt(a?.name || '');
      const ta = rootEl()?.querySelector('.th-evo-c-prompt') as HTMLTextAreaElement | null;
      if (ta) ta.value = txt;
      const ck = rootEl()?.querySelector('.th-evo-c-usecustom') as HTMLInputElement | null;
      if (ck) ck.checked = true;
      return true;
    }
    if (t.closest('[data-evo-charcfg-save]')) {
      const name = fieldVal('.th-evo-c-name');
      const persona = (rootEl()?.querySelector('.th-evo-c-persona') as HTMLTextAreaElement | null)?.value.trim() || '';
      const note = (rootEl()?.querySelector('.th-evo-c-note') as HTMLTextAreaElement | null)?.value.trim() || '';
      const dim = fieldVal('.th-evo-c-dim');
      const customPrompt = (rootEl()?.querySelector('.th-evo-c-prompt') as HTMLTextAreaElement | null)?.value.trim() || '';
      const useCustomPrompt = !!(rootEl()?.querySelector('.th-evo-c-usecustom') as HTMLInputElement | null)?.checked;
      updateActorConfig(aid, { name: name || undefined, persona, extraNote: note, worldbookRefs: _ceWb.slice(), dimension: dim || undefined, customPrompt, useCustomPrompt });
      toast('success', '已保存配置'); closeSheet(); return true;
    }
    return true;
  }
  // ---- 世界书条目选择（复选；给角色或全局）----
  if (_sheet.kind === 'wbPick') {
    if (t.closest('[data-evo-wbpick-done]')) {
      const refs = await keysToRefs(_wbPickSel);
      if (_sheet.target === 'global') { _gWb = refs; openSheet({ kind: 'settings' }); }
      else { _ceWb = refs; openSheet({ kind: 'charConfig', actorId: _sheet.actorId || '' }); }
      return true;
    }
    return true;
  }
  // ---- 设置 ----
  if (_sheet.kind === 'settings') {
    // 分类切换：只替换右侧详情面板，不整根重渲染
    const setcat = t.closest('[data-evo-setcat]') as HTMLElement | null;
    if (setcat) {
      _setCat = setcat.getAttribute('data-evo-setcat') || 'general';
      patchSettingsDetail({ root: rootEl(), detailSel: '.th-evo-setdetail', navSel: '[data-evo-setcat]', navAttr: 'data-evo-setcat', navOnClass: 'thw-nav-on', cat: _setCat, html: settingsDetailHtml(), rebind: (detail) => { if (_setCat === 'wstate') wstateBindSettingsPicker(detail); } });
      return true;
    }
    // 共享面板点击（注入/API/记忆/同步世界书）——各 bind 只用 e.target，合成最小事件
    if (t.closest('[data-inj-app]') && bindInjectPlanPanel({ target: t } as unknown as Event)) return true;
    if (t.closest('[data-apiplan-app]') && bindApiPlanPanel({ target: t } as unknown as Event)) return true;
    if (t.closest('[data-amem-app]') && bindAppMemPanel({ target: t } as unknown as Event)) return true;
    if (t.closest('[data-wbsync-app]') && bindWbSyncPanel({ target: t } as unknown as Event)) return true;
    // 功能提示词：进编辑（复用共享 promptEditPanelHtml，走 kind:'prompt'）
    const plEdit = t.closest('[data-evo-pl-edit]') as HTMLElement | null;
    if (plEdit) { openSheet({ kind: 'prompt', id: plEdit.getAttribute('data-evo-pl-edit') || '' }); return true; }
    if (t.closest('[data-evo-gwb-add]')) { _wbPickSel = refsToKeys(_gWb); openSheet({ kind: 'wbPick', target: 'global' }); return true; }
    const gwbDel = t.closest('[data-evo-gwb-del]') as HTMLElement | null;
    if (gwbDel) { _gWb.splice(Number(gwbDel.getAttribute('data-evo-gwb-del')), 1); render(); return true; }
    if (t.closest('[data-evo-goto-worldpack]')) {
      try { (window as any).__th_open_world_settings__?.('world'); } catch (e) { void e; }
      return true;
    }
    if (t.closest('[data-evo-settings-save]')) {
      const root = rootEl();
      const cur = getEvoConfig();
      // 分类分栏后，字段可能不在当前 DOM——一律「有则读、无则保持当前值」，避免误重置。
      const valOf = (sel: string): string | undefined => { const el = root?.querySelector(sel) as HTMLInputElement | HTMLSelectElement | null; return el ? el.value : undefined; };
      const numOf = (sel: string, def: number, min: number): number => { const raw = valOf(sel); if (raw == null) return def; const v = Number(raw); return Number.isFinite(v) && v >= min ? Math.floor(v) : def; };
      const chkOf = (sel: string, def: boolean): boolean => { const el = root?.querySelector(sel) as HTMLInputElement | null; return el ? el.checked : def; };
      saveEvoConfig({
        aiPresetName: valOf('.th-evo-s-preset') ?? cur.aiPresetName,
        readFloors: numOf('.th-evo-s-floors', cur.readFloors, 0),
        injectRecent: numOf('.th-evo-s-inject', cur.injectRecent, 1),
        maxBatch: numOf('.th-evo-s-batch', cur.maxBatch, 2),
        globalWbRefs: _gWb.slice(),
        tonePrompt: valOf('.th-evo-s-tone') ?? cur.tonePrompt,
        styleId: valOf('.th-evo-s-style') ?? cur.styleId,
        autoInterval: numOf('.th-evo-s-auto', cur.autoInterval || 0, 0),
        toneKey: valOf('.th-evo-s-tonekey') ?? cur.toneKey,
        defaultReflow: (valOf('.th-evo-s-reflow') as EvoReflow) ?? cur.defaultReflow,
        defaultSubMode: (valOf('.th-evo-s-submode') as EvoSubMode) ?? cur.defaultSubMode,
        intensity: numOf('.th-evo-s-intensity', cur.intensity ?? 45, 0),
        genreKey: valOf('.th-evo-s-genre') ?? cur.genreKey,
        returnBriefOn: chkOf('.th-evo-s-returnbrief', cur.returnBriefOn !== false),
        returnEveryFloors: numOf('.th-evo-s-returnfloors', cur.returnEveryFloors ?? 30, 0),
        rippleEnabled: chkOf('.th-evo-s-ripple', cur.rippleEnabled !== false),
        rippleWeibo: chkOf('.th-evo-s-ripple-weibo', cur.rippleWeibo !== false),
        rippleWechat: chkOf('.th-evo-s-ripple-wechat', cur.rippleWechat !== false),
        rippleNotify: chkOf('.th-evo-s-ripple-notify', cur.rippleNotify !== false),
      });
      toast('success', '已保存设置'); render(); return true;
    }
    return true;
  }
  // ---- 编辑条目 ----
  if (_sheet.kind === 'entryEdit') {
    if (t.closest('[data-evo-entry-save]')) {
      const aid = _sheet.actorId; const eid = _sheet.entryId;
      const summary = fieldVal('.th-evo-e-summary');
      const worldTime = fieldVal('.th-evo-e-worldtime');
      const events = (rootEl()?.querySelector('.th-evo-e-events') as HTMLTextAreaElement | null)?.value
        .split('\n').map(s => s.trim()).filter(Boolean) || [];
      updateEntry(aid, eid, { summary, worldTime, events });
      refreshInject(aid);
      toast('success', '已保存'); closeSheet(); return true;
    }
    return true;
  }
  // ---- 提示词编辑（共享面板 bindPromptPanelClick）----
  if (_sheet.kind === 'prompt') {
    const r = bindPromptPanelClick({ target: t } as unknown as Event);
    if (r) {
      if (r.action === 'edit') openSheet({ kind: 'prompt', id: r.id });
      else if (r.action === 'back') openSheet({ kind: 'settings' });
      else if (r.action === 'saved') closeSheet();
      else if (r.action === 'reset') render();
      return true;
    }
    return true;
  }
  // ---- 订阅组保存 ----
  if (_sheet.kind === 'subEdit') {
    if (t.closest('[data-evo-sub-save]')) {
      const root = rootEl();
      const name = fieldVal('.th-evo-sub-name') || '未命名订阅组';
      const ids = Array.from(root?.querySelectorAll('.th-evo-sub-aid:checked') || []).map(el => (el as HTMLInputElement).value);
      if (!ids.length) { toast('warning', '至少选 1 个对象'); return true; }
      const everyFloors = Math.max(0, Number((root?.querySelector('.th-evo-sub-floors') as HTMLInputElement | null)?.value) || 0);
      const mode = ((root?.querySelector('.th-evo-sub-mode') as HTMLSelectElement | null)?.value || 'packed') as EvoSubMode;
      const span = fieldVal('.th-evo-sub-span') || '约半天';
      if (_sheet.subId) updateSubscription(_sheet.subId, { name, actorIds: ids, everyFloors, mode, span });
      else addSubscription({ name, actorIds: ids, everyFloors, mode, span, enabled: true });
      toast('success', '已保存订阅组'); closeSheet(); return true;
    }
    return true;
  }
  // ---- 世界大事保存 ----
  if (_sheet.kind === 'worldEvent') {
    if (t.closest('[data-evo-we-adv]')) {
      const id = (t.closest('[data-evo-we-adv]') as HTMLElement).getAttribute('data-evo-we-adv') || '';
      const next = advanceEventStage(id); if (next) toast('success', '已推进到：' + next); render(); return true;
    }
    if (t.closest('[data-evo-we-save]')) {
      const name = fieldVal('.th-evo-we-name');
      if (!name) { toast('warning', '请填大事名'); return true; }
      const kind = (fieldVal('.th-evo-we-kind') || 'progress') as EvoEventKind;
      const stageRaw = Number(fieldVal('.th-evo-we-stage'));
      const stage = Number.isFinite(stageRaw) ? stageRaw : 0;
      upsertWorldEvent({ id: _sheet.id, name, kind, stage, desc: fieldVal('.th-evo-we-desc') });
      toast('success', '已保存'); closeSheet(); return true;
    }
    return true;
  }
  return false;
}

// ==================== 推进演化（AI 一发）====================
async function runAdvance(actorId: string, opts: { span: string; worldTime: string; direction: string }): Promise<boolean> {
  if (_busy) { toast('warning', '正在推演，请稍候'); return false; }
  const a = getActor(actorId); if (!a) return false;
  if (!requireEvolutionFeature(a.source === 'world' ? 'world' : 'advance', a.source === 'world' ? '世界线推进' : '角色推进')) return false;
  const sid = evoSessionId(actorId);
  ensureSession({ id: sid, appId: 'evolution', appName: '世界演化', title: a.name });
  const base = captureEvolutionBase(evolutionKeys([actorId]), [actorId]);
  if (!base || readStagedEvolution()?.status && readStagedEvolution()?.status !== 'committed') { toast('warning', '对象已锁定、资料未保存或有待处理候选，请先到版本快照处理'); return false; }
  const cfg = getEvoConfig();

  _busy = true; _stream = '';
  const foreground = !!rootEl();
  if (foreground) openSheet({ kind: 'streaming' });
  // Freeze after our own view transition; a hidden task only establishes data ownership.
  if (!worldRuntime.captureView()) worldRuntime.openApp('evolution', base.chatId);
  const view = worldRuntime.captureView();
  const isCurrent = () => evolutionChatId() === base.chatId && worldRuntime.isViewCurrent(view);
  try {
    const mem = buildMemoryContext(sid);
    const isWorld = a.source === 'world';
    const dirBlock = opts.direction ? `【方向提示】玩家希望这段演化朝这个方向走：${opts.direction}\n` : '';
    // 提示词解析：勾选了「专属内置提示词」用 customPrompt，否则用默认模板（world 用 evolution.world，角色用 evolution.advance）
    const baseTpl = (a.useCustomPrompt && a.customPrompt)
      ? a.customPrompt
      : getPromptText(isWorld ? 'evolution.world' : 'evolution.advance');
    const instruction = baseTpl
      .replace(/\{\{\s*name\s*\}\}/g, a.name)
      .replace(/\{\{\s*dimension\s*\}\}/g, a.dimension || a.name)
      .replace(/\{\{\s*span\s*\}\}/g, opts.span)
      .replace(/\{\{\s*worldTime\s*\}\}/g, opts.worldTime || '未知')
      .replace(/\{\{\s*direction\s*\}\}/g, opts.direction || '（无）')
      .replace(/\{\{\s*directionBlock\s*\}\}/g, dirBlock)
      .replace(/\{\{\s*backdropBlock\s*\}\}/g, a.persona ? `【世界观背景】${a.persona}\n` : '')
      .replace(/\{\{\s*backdrop\s*\}\}/g, a.persona || '');

    const settingText = await buildActorSetting(a);
    const globalWb = await buildGlobalWbText();
    const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';
    // 自动从正文读时间（若开），再把「此刻/今天是什么日子/时段基调/临近节日」作为时间上下文注入。
    const parsedTime = getWorldClock().autoReadFloor && floors ? parseStoryTime(floors) : null;
    const timeCtx = buildTimeContext(parsedTime ? { ...getWorldClock(), ...parsedTime, initialized: true } : getWorldClock());
    const systemParts = [globalWb, settingText, instruction];
    if (timeCtx) systemParts.push('【世界时间与节令】\n' + timeCtx);
    // 互喂上下文：把仙宫此刻的世界态大背景喂给角色线，让 ta 的演化贴合当前榜单/宫务/氛围（世界背景线本身在推世界态，不重复喂）。
    if (!isWorld && hasWorldState()) {
      const wsSum = buildWorldStateSummary(getWorldState() as any);
      if (wsSum) systemParts.push('【此刻世界大背景（供对齐，勿直接复述）】\n' + wsSum);
    }
    if (mem.memoryText) systemParts.push('【既有的演化记忆，请保持连贯】\n' + mem.memoryText);
    // 成长轴（角色线专属）：把已沉淀的长期变化喂回去，让新演化在此基础上生长、偶尔再添一条里程碑。
    if (!isWorld) {
      const gtext = (a.growth || []).slice(-8).map(g => `· [${GROWTH_KIND_LABEL[g.kind] || '成长'}] ${g.text}`).join('\n');
      if (gtext) systemParts.push('【' + a.name + ' 的成长轴（长期积累，勿推翻，可在此之上再进一步）】\n' + gtext);
      systemParts.push('【成长轴产出要求】若这段经历确实带来了值得长期记住的变化（技艺精进/境界突破/新的心结或释怀/被揭开的过往/羁绊深化），在 growth 数组里补 0-2 条 {kind,text}；kind∈skill技艺/realm境界/knot心结/past过往/bond羁绊。没有实质长期变化就留空，别硬凑。');
    }
    if (floors) systemParts.push('【当前剧情正文（参考，勿复述）】\n' + floors);
    const toneBlock = buildToneBlock();
    if (toneBlock) systemParts.push(toneBlock);
    const system = systemParts.filter(Boolean).join('\n\n');
    const history = mem.recentTurns.length
      ? mem.recentTurns.map(t => `${t.role === 'user' ? '推进' : '经历'}：${t.content}`).join('\n')
      : (a.timeline || []).slice(-4).map(e => `经历（${e.worldTime || e.span || '此前'}）：${e.summary}`).join('\n');
    const user = (history ? '此前演化：\n' + history + '\n\n' : '') + `请推演 ${a.name} 在这段「${opts.span}」里${isWorld ? '于该维度上的变化' : '独自经历了什么'}。`;

    if (!isCurrent()) return false;
    const off = onStreamToken(pushStream);
    let raw = '';
    try { raw = await chatGenerate({ system, user, jsonSchema: ENTRY_SCHEMA, aiPresetName: cfg.aiPresetName || undefined, shouldStream: true, jailbreak: evoJailbreak(), qualityBlocks: QUALITY_EVOLUTION, promptId: isWorld ? 'evolution.world' : 'evolution.advance' }); }
    finally { off(); }
    if (!isCurrent()) return false;
    const obj = parseLooseJson(raw) || {};
    // 结构化动作缺少 summary 时必须失败隔离；不要把规范化 JSON 原文当作演化正文写入时间线。
    const summary = String(obj.summary || '').trim();
    if (!summary) { toast('error', '推演没有返回有效内容'); return false; }
    const events = parseEvents(obj);
    const mood = String(obj.mood || '').trim() || undefined;
    const rumor = String(obj.rumor || '').trim() || undefined;
    const goals = parseGoals(obj);
    const relations = parseRelations(obj);
    const worldEvts = parseWorldEvents(obj);
    const growth = parseGrowth(obj);
    const goalsTouched = goals.map(g => g.text).slice(0, 4);

    const staged = stageEvolutionCandidate(base, { actorId, opts, result: obj, summary });
    if (!staged) { toast('error', '候选无法保存，演化未提交'); return false; }
    const status = commitStagedEvolution(staged, () => {
    if (parsedTime) setWorldClock({ ...parsedTime, initialized: true });
    addEntry(actorId, { summary, events, worldTime: opts.worldTime, span: opts.span, mood, rumor, goalsTouched });
    if (goals.length && !isWorld) mergeActorGoals(actorId, goals); // 世界背景线不并入「惦记的事」
    if (relations.length) mergeActorRelations(actorId, relations);
    if (growth.length && !isWorld) mergeActorGrowth(actorId, growth.map(g => ({ ...g, worldTime: opts.worldTime }))); // 世界背景线无个人成长轴
    if (isWorld) for (const w of worldEvts) upsertWorldEvent(w);
    tickClock(1);
    // 随推演自动前进世界钟（若开）
    if (getWorldClock().autoAdvance) advanceClock(getWorldClock().perRoundMinutes);
    // 编年史：把有分量的事件沉淀（取首条 event 或带火候推进的目标）
    if (events[0]) addChronicle({ text: events[0], worldTime: opts.worldTime, actorName: a.name });
    appendTurn(sid, 'user', `推进演化（${opts.span}${opts.direction ? '，方向：' + opts.direction : ''}）`);
    const after = appendTurn(sid, 'assistant', summary + (events.length ? '\n关键事件：' + events.join('；') : ''));
    void after;
    });
    if (status !== 'committed') { toast('error', `推进未提交：${status}，请查看版本快照`); return false; }
    refreshDateInject();
    if (isCurrent()) { try { await runShortSummaryIfDue(sid, cfg.aiPresetName); } catch (e) { void e; } }
    if (!isCurrent()) return false;
    refreshInject(actorId);
    syncActorToWorldbook(actorId);
    toast('success', `${a.name} 的演化已生成`);
    // 涟漪外溢：够格的演化(可传闻/可闯入)静默扩散到微博/微信（不切 app，失败静默）。
    // 必须 await：涟漪内部会再起生成，要在生成锁(_busy)保护内串行，避免与下一次推演抢锁。
    await maybeRipple({ actorName: a.name, isWorld, reflow: a.reflowDefault || 'background', summary, rumor, events }, isCurrent);
    return isCurrent();
  } catch (err) {
    if (!isCurrent() || err instanceof Error && err.name === 'StaleWorldRequestError') return false;
    toast('error', '推演失败：' + (err instanceof Error ? err.message : String(err)));
    return false;
  } finally {
    _busy = false;
    if (isCurrent()) {
      if (foreground && _sheet?.kind === 'streaming') closeSheet();
      else render();
    }
  }
}

async function runShortSummaryIfDue(sid: string, presetName: string): Promise<void> {
  // appendTurn already evaluated the threshold; re-evaluate without adding a turn.
  const session = getSession(sid);
  if (!session) return;
  const cfg = effectiveMemConfig(session);
  if (session.buffer.length >= cfg.shortThreshold || session.buffer.reduce((n, t) => n + t.content.length, 0) >= cfg.charThreshold) await runShortSummary(sid, makeSummarizer(presetName || undefined));
}

// 演化产出的统一 json_schema（含 mood/goals/rumor/relations/worldEvents/growth）
const GOAL_ITEM = { type: 'object', properties: { text: { type: 'string' }, stage: { type: 'number' }, status: { type: 'string', enum: ['active', 'blocked', 'pivoted', 'done', 'dropped'] }, secret: { type: 'boolean' }, resolved: { type: 'boolean' } }, required: ['text'] };
const REL_ITEM = { type: 'object', properties: { to: { type: 'string' }, tie: { type: 'string' } }, required: ['to', 'tie'] };
const WE_ITEM = { type: 'object', properties: { name: { type: 'string' }, phase: { type: 'string' }, desc: { type: 'string' }, visibility: { type: 'string', enum: ['hidden', 'trace', 'known', 'direct'] }, publicTrace: { type: 'string' } }, required: ['name'] };
const GROWTH_ITEM = { type: 'object', properties: { kind: { type: 'string', enum: ['skill', 'realm', 'knot', 'past', 'bond', 'cost'] }, text: { type: 'string' } }, required: ['text'] };
const ENTRY_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    mood: { type: 'string' },
    events: { type: 'array', items: { type: 'string' } },
    goals: { type: 'array', items: GOAL_ITEM },
    rumor: { type: 'string' },
    relations: { type: 'array', items: REL_ITEM },
    worldEvents: { type: 'array', items: WE_ITEM },
    growth: { type: 'array', items: GROWTH_ITEM },
  },
  required: ['summary'],
};
function parseGrowth(obj: any): { kind?: string; text: string }[] {
  return Array.isArray(obj?.growth)
    ? obj.growth.map((g: any) => ({ kind: g?.kind ? String(g.kind) : undefined, text: String(g?.text || '').trim() })).filter((g: any) => g.text)
    : [];
}
function parseEvents(obj: any): string[] {
  return Array.isArray(obj?.events) ? obj.events.map((x: any) => String(x).trim()).filter(Boolean) : [];
}
function parseGoals(obj: any): { text: string; stage?: number; status?: string; secret?: boolean; resolved?: boolean }[] {
  return Array.isArray(obj?.goals)
    ? obj.goals.map((g: any) => ({
        text: String(g?.text || '').trim(),
        stage: Number.isFinite(Number(g?.stage)) ? Number(g.stage) : undefined,
        status: g?.status ? String(g.status).trim() : undefined,
        secret: !!g?.secret,
        resolved: !!g?.resolved,
      })).filter((g: any) => g.text)
    : [];
}
function parseRelations(obj: any): { to: string; tie: string }[] {
  return Array.isArray(obj?.relations)
    ? obj.relations.map((r: any) => ({ to: String(r?.to || '').trim(), tie: String(r?.tie || '').trim() })).filter((r: any) => r.to && r.tie)
    : [];
}
function parseWorldEvents(obj: any): { name: string; phase: string; desc: string; visibility?: 'hidden' | 'trace' | 'known' | 'direct'; publicTrace?: string }[] {
  return Array.isArray(obj?.worldEvents)
    ? obj.worldEvents.map((w: any) => ({
        name: String(w?.name || '').trim(),
        phase: String(w?.phase || w?.stage || '进行中').trim(),
        desc: String(w?.desc || '').trim(),
        visibility: ['hidden', 'trace', 'known', 'direct'].includes(String(w?.visibility || '')) ? w.visibility : undefined,
        publicTrace: w?.publicTrace ? String(w.publicTrace).trim() : undefined,
      })).filter((w: any) => w.name)
    : [];
}
function parseCollided(obj: any): string[] {
  return Array.isArray(obj?.collided) ? obj.collided.map((x: any) => String(x).trim()).filter(Boolean) : [];
}
// 拼全局绑定世界书条目的内容（统一读取共享锚点真源 getSharedGlobalWbKeys，避免世界线与世界态双套锚点脱轨）。
async function buildGlobalWbText(): Promise<string> {
  const keys = getSharedGlobalWbKeys();
  if (keys.length) {
    try {
      const merged = await buildInjectFromKeys(keys);
      if (merged) return '【世界观锚点（所有演化共享，请严格遵守）】\n' + merged;
    } catch (e) { void e; }
  }
  const refs = getEvoConfig().globalWbRefs || [];
  if (!refs.length) return '';
  const parts: string[] = [];
  for (const ref of refs) {
    try {
      const list = await listWorldbookEntries(ref.book);
      const hit = list.find(x => x.uid === ref.uid) || list.find(x => x.name === ref.name);
      if (hit?.content) parts.push(`【世界设定·${ref.name}】\n${hit.content}`);
    } catch (e) { void e; }
  }
  return parts.length ? '【世界观锚点（所有演化共享，请严格遵守）】\n' + parts.join('\n\n') : '';
}

// 把「基调透镜 + 烈度阀 + 自定义笔调 + 复用人格/风格」拼成 system 里的【基调】总段。
// jailbreak 里声明「基调由此段唯一指定」，三者叠加生效。
function buildToneBlock(): string {
  const cfg = getEvoConfig();
  const parts: string[] = [];
  // 统一题材换装真源（跟随世界观包与统一配置中的题材换装）
  parts.push(buildUnifiedGenreBlock(cfg.genreKey));
  // 基调透镜（必出，默认青春喜剧）；定调指令 override 优先
  const tone = getEvoTone(cfg.toneKey);
  parts.push(`${tone.emoji} ${evoToneDirective(cfg.toneKey)}`);
  // 演化烈度阀
  const it = typeof cfg.intensity === 'number' ? cfg.intensity : 45;
  const itLine = it < 25 ? '【演化烈度·低】只写细水长流的小日常，几乎不起波澜，重在氛围与质感。'
    : it < 55 ? '【演化烈度·中】以日常为主，偶尔来一桩有起伏的小事件或转折，张弛有度。'
    : it < 80 ? '【演化烈度·较高】多给有推进、有变数的事件，让局面明显往前走，常留新钩子。'
    : '【演化烈度·高】每轮都要有显著的新进展或意外转折，世界变化快、信息量大（但仍守基调底线，不越界写阴暗）。';
  parts.push(itLine);
  // 自定义笔调
  const custom = (cfg.tonePrompt || '').trim();
  if (custom) parts.push('【自定义笔调】' + custom);
  // 复用 API 设置里的写作风格
  if (cfg.styleId && cfg.styleId !== 'default') {
    try {
      const s = getAiStyleList().find(x => x.id === cfg.styleId);
      if (s && s.systemSuffix.trim()) parts.push(s.systemSuffix.trim());
    } catch (e) { void e; }
  }
  return '【基调】以下设定唯一指定本轮叙事的色彩、节奏与边界，全程罩住所有文字。\n' + parts.join('\n');
}

async function buildActorSetting(a: { name: string; persona?: string; worldbookRefs?: EvoWbRef[]; extraNote?: string; source?: string }): Promise<string> {
  const parts: string[] = [];
  parts.push(a.persona ? `【${a.source === 'world' ? '世界观背景' : '角色设定'}】${a.name}：${a.persona}` : `${a.source === 'world' ? '世界线' : '角色'}：${a.name}`);
  if (a.worldbookRefs?.length) {
    for (const ref of a.worldbookRefs) {
      try {
        const list = await listWorldbookEntries(ref.book);
        const hit = list.find(x => x.uid === ref.uid) || list.find(x => x.name === ref.name);
        if (hit?.content) parts.push(`【专属设定·${ref.name}】\n${hit.content}`);
      } catch (e) { void e; }
    }
  }
  if (a.extraNote) parts.push(`【额外设定/约束】${a.extraNote}`);
  return parts.join('\n\n');
}

// ==================== 联合推演（多对象，一次 API 调用）====================
async function runCoAdvance(opts: { span: string; worldTime: string; direction: string }): Promise<boolean> {
  if (_busy) { toast('warning', '正在推演，请稍候'); return false; }
  if (!requireEvolutionFeature('coadvance', '联合推演')) return false;
  const cfg = getEvoConfig();
  let actors = getActors().filter(a => _selected.has(a.id));
  if (actors.length < 2) { toast('warning', '至少选 2 个对象'); return false; }
  if (actors.length > cfg.maxBatch) { actors = actors.slice(0, cfg.maxBatch); toast('info', `单次最多 ${cfg.maxBatch} 个，已取前 ${cfg.maxBatch} 个`); }
  for (const a of actors) ensureSession({ id: evoSessionId(a.id), appId: 'evolution', appName: '世界演化', title: a.name });
  const base = captureEvolutionBase(evolutionKeys(actors.map(a => a.id)), actors.map(a => a.id));
  if (!base || readStagedEvolution()?.status && readStagedEvolution()?.status !== 'committed') { toast('warning', '包含锁定对象、未保存资料或待处理候选，请先到版本快照处理'); return false; }
  _busy = true; _stream = '';
  const foreground = !!rootEl();
  if (foreground) openSheet({ kind: 'streaming' });
  if (!worldRuntime.captureView()) worldRuntime.openApp('evolution', base.chatId);
  const view = worldRuntime.captureView();
  const isCurrent = () => evolutionChatId() === base.chatId && worldRuntime.isViewCurrent(view);
  try {
    // 为每位角色拼设定 + 既有记忆 + 活跃盘算 + 成长轴，组成 roster
    const rosterParts: string[] = [];
    for (const a of actors) {
      const sid = evoSessionId(a.id);
      ensureSession({ id: sid, appId: 'evolution', appName: '世界演化', title: a.name });
      const setting = await buildActorSetting(a);
      const mem = buildMemoryContext(sid);
      const memFallback = mem.memoryText
        || (a.timeline || []).slice(-3).map(e => `${e.worldTime ? `[${e.worldTime}] ` : ''}${e.summary}`).join('；');
      const activeGoals = (a.goals || []).filter(g => !g.resolved).slice(0, 4).map(g => `${g.text}(${GOAL_STAGES[g.stage] || '进行中'}${g.status && g.status !== 'active' ? '/' + g.status : ''})`).join('；');
      const gtext = (a.growth || []).slice(-4).map(g => `[${GROWTH_KIND_LABEL[g.kind] || '成长'}]${g.text}`).join('；');
      rosterParts.push(
        `▼ ${a.name}\n${setting}`
        + (activeGoals ? `\n【当前惦记的事】${activeGoals}` : '')
        + (gtext ? `\n【成长轴】${gtext}` : '')
        + (memFallback ? '\n【既往演化记忆】' + memFallback : ''),
      );
    }
    const names = actors.map(a => a.name);
    const dirBlock = opts.direction ? `【总体方向提示】${opts.direction}\n` : '';
    const instruction = getPromptText('evolution.coadvance')
      .replace(/\{\{\s*roster\s*\}\}/g, rosterParts.join('\n\n'))
      .replace(/\{\{\s*names\s*\}\}/g, names.join('、'))
      .replace(/\{\{\s*span\s*\}\}/g, opts.span)
      .replace(/\{\{\s*worldTime\s*\}\}/g, opts.worldTime || '未知')
      .replace(/\{\{\s*direction\s*\}\}/g, opts.direction || '（无）')
      .replace(/\{\{\s*directionBlock\s*\}\}/g, dirBlock);
    const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';
    const globalWb = await buildGlobalWbText();
    const timeCtx = buildTimeContext(getWorldClock());
    const wsSum = hasWorldState() ? buildWorldStateSummary(getWorldState() as any) : '';
    const system = [
      globalWb,
      instruction,
      timeCtx ? '【世界时间与节令】\n' + timeCtx : '',
      wsSum ? '【此刻世界大背景（供对齐，勿直接复述）】\n' + wsSum : '',
      floors ? '【当前剧情正文（参考，勿复述）】\n' + floors : '',
      buildToneBlock(),
    ].filter(Boolean).join('\n\n');
    const user = `请为这 ${actors.length} 位（${names.join('、')}）各自推演在「${opts.span}」里的经历，注意他们之间可能产生的交集。`;

    const schema = {
      type: 'object',
      properties: {
        actors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              summary: { type: 'string' },
              mood: { type: 'string' },
              events: { type: 'array', items: { type: 'string' } },
              goals: { type: 'array', items: GOAL_ITEM },
              collided: { type: 'array', items: { type: 'string' } },
              rumor: { type: 'string' },
              relations: { type: 'array', items: REL_ITEM },
              growth: { type: 'array', items: GROWTH_ITEM },
            },
            required: ['name', 'summary'],
          },
        },
      },
      required: ['actors'],
    };
    if (!isCurrent()) return false;
    const off = onStreamToken(pushStream);
    let raw = '';
    try { raw = await chatGenerate({ system, user, jsonSchema: schema, aiPresetName: cfg.aiPresetName || undefined, shouldStream: true, jailbreak: evoJailbreak(), qualityBlocks: QUALITY_EVOLUTION, promptId: 'evolution.coadvance' }); }
    finally { off(); }
    if (!isCurrent()) return false;
    const obj = parseLooseJson(raw) || {};
    const results: any[] = Array.isArray(obj.actors) ? obj.actors : (Array.isArray(obj) ? obj : []);
    if (!results.length) { toast('error', '联合推演没有返回有效内容'); return false; }

    const batchId = 'b_' + Date.now().toString(36);
    let ok = 0;
    const committedActors: { actor: EvoActor; summary: string; rumor?: string; events: string[] }[] = [];
    const staged = stageEvolutionCandidate(base, { actors: actors.map(a => a.id), opts, results });
    if (!staged) { toast('error', '联合候选无法保存，演化未提交'); return false; }
    const status = commitStagedEvolution(staged, () => {
    for (const a of actors) {
      const r = results.find(x => String(x?.name || '').trim() === a.name) || (results.length === actors.length ? results[actors.indexOf(a)] : null);
      const summary = String(r?.summary || '').trim();
      if (!summary) continue;
      const events = parseEvents(r);
      const mood = String(r?.mood || '').trim() || undefined;
      const rumor = String(r?.rumor || '').trim() || undefined;
      const goals = parseGoals(r);
      const relations = parseRelations(r);
      const growth = parseGrowth(r);
      const collided = parseCollided(r);
      addEntry(a.id, { summary, events, worldTime: opts.worldTime, span: opts.span, batchId, mood, rumor, goalsTouched: goals.map(g => g.text).slice(0, 4), collided });
      if (goals.length && a.source !== 'world') mergeActorGoals(a.id, goals);
      if (relations.length) mergeActorRelations(a.id, relations);
      if (growth.length && a.source !== 'world') mergeActorGrowth(a.id, growth.map(g => ({ ...g, worldTime: opts.worldTime })));
      if (events[0]) addChronicle({ text: events[0], worldTime: opts.worldTime, actorName: a.name });
      const sid = evoSessionId(a.id);
      appendTurn(sid, 'user', `联合推演（${opts.span}${opts.direction ? '，方向：' + opts.direction : ''}）`);
      const after = appendTurn(sid, 'assistant', summary + (events.length ? '\n关键事件：' + events.join('；') : ''));
      void after;
      committedActors.push({ actor: a, summary, rumor, events });
      ok++;
    }
    tickClock(1);
    if (getWorldClock().autoAdvance) advanceClock(getWorldClock().perRoundMinutes);
    });
    if (status !== 'committed') { toast('error', `联合推进未提交：${status}，请查看版本快照`); return false; }
    refreshDateInject();
    for (const result of committedActors) {
      if (!isCurrent()) return false;
      try { await runShortSummaryIfDue(evoSessionId(result.actor.id), cfg.aiPresetName); } catch (e) { void e; }
      if (!isCurrent()) return false;
      refreshInject(result.actor.id);
      syncActorToWorldbook(result.actor.id);
      await maybeRipple({ actorName: result.actor.name, isWorld: result.actor.source === 'world', reflow: result.actor.reflowDefault || 'background', summary: result.summary, rumor: result.rumor, events: result.events }, isCurrent);
    }
    if (!isCurrent()) return false;
    toast('success', `联合推演完成：${ok}/${actors.length} 个对象已更新`);
    _selected.clear();
    return ok === actors.length;
  } catch (err) {
    if (!isCurrent() || err instanceof Error && err.name === 'StaleWorldRequestError') return false;
    toast('error', '联合推演失败：' + (err instanceof Error ? err.message : String(err)));
    return false;
  } finally {
    _busy = false;
    if (isCurrent()) {
      if (foreground && _sheet?.kind === 'streaming') closeSheet();
      else render();
    }
  }
}

// ==================== 订阅组推进（拼推 / 精推）====================
// 拼推：把组内对象塞进 _selected，复用 runCoAdvance 一次 API 推全组；
// 精推：逐个 await runAdvance（串行，质量优先、各自一次 API）。
async function runSubscription(subId: string): Promise<boolean> {
  if (_busy) { toast('warning', '正在推演，请稍候'); return false; }
  const sub = getSubscriptions().find(s => s.id === subId); if (!sub) return false;
  const ids = sub.actorIds.filter(id => getActor(id));
  if (!ids.length) { toast('warning', '订阅组里没有有效对象'); return false; }
  const wt = worldTimeLabel();
  let ok: boolean;
  if (sub.mode === 'fine' || ids.length < 2) {
    // 精推：逐个单独推演
    ok = true;
    for (const id of ids) {
      if (!(await runAdvance(id, { span: sub.span, worldTime: wt, direction: '' }))) { ok = false; break; }
    }
    if (ok) toast('success', `订阅组「${sub.name}」精推完成`);
  } else {
    // 拼推：复用联合推演（一次 API）。runCoAdvance 用全局 _selected，故借用后恢复，
    // 避免污染/清空用户在「世界线」视图里的手动多选（成功会 clear，失败不 clear，统一在此还原）。
    const prevSel = _selected;
    _selected = new Set(ids);
    try { ok = await runCoAdvance({ span: sub.span, worldTime: wt, direction: '' }); }
    finally { _selected = prevSel; }
  }
  if (ok) updateSubscription(subId, { lastFloor: currentFloorCount() });
  return ok;
}

// ==================== 统一归来简报（零额度秒开 + 可选 AI 润色）====================
function copySafeText(text: string): void {
  try {
    const clip = (window.parent || window).navigator?.clipboard || navigator.clipboard;
    if (clip?.writeText) { void clip.writeText(text); return; }
  } catch { /* fallback */ }
  try {
    const doc = (window.parent || window).document;
    const ta = doc.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
    doc.body.appendChild(ta);
    ta.select();
    doc.execCommand('copy');
    ta.remove();
  } catch { /* ignore */ }
}
function openUnifiedBrief(): void {
  const text = buildConsolidatedReturnBrief();
  if (!text) { toast('info', '暂无演化、世界态或地点记录可汇总，先推进一轮吧'); return; }
  setReturnFloor(currentFloorCount());
  openSheet({ kind: 'returnBrief', text });
}
async function runReturnBrief(): Promise<void> {
  if (_busy) { toast('warning', '正在生成，请稍候'); return; }
  if (!requireEvolutionFeature('return', '回归简报')) return;
  const fullBrief = buildConsolidatedReturnBrief();
  if (!fullBrief) { toast('warning', '还没有任何演化或世界态记录，先推进一次再润色'); return; }
  _busy = true; toast('info', '正在由 AI 润色为故事简报…'); render();
  try {
    const cfg = getEvoConfig();
    const system = [buildToneBlock(), getPromptText('evolution.return').replace(/\{\{\s*digestRoster\s*\}\}/g, fullBrief).replace(/\{\{\s*span\s*\}\}/g, '一段时间')].filter(Boolean).join('\n\n');
    const raw = await chatGenerate({ system, user: '请把这份多维度世界动静凝练润色成一段自然流畅的回归开场旁白。', aiPresetName: cfg.aiPresetName || undefined, jailbreak: evoJailbreak(), qualityBlocks: QUALITY_EVOLUTION, promptId: 'evolution.return' });
    const text = (raw || '').trim();
    if (!text) { toast('error', '简报润色失败'); return; }
    setReturnFloor(currentFloorCount());
    _busy = false;
    openSheet({ kind: 'returnBrief', text });
  } catch (err) {
    if (err instanceof Error && err.name === 'StaleWorldRequestError') return;
    toast('error', '简报生成失败：' + (err instanceof Error ? err.message : String(err)));
  } finally { _busy = false; render(); }
}

// 当前正文楼层数（统一取一次）
function currentFloorCount(): number {
  try { return Math.max(0, getLastMessageId() + 1); } catch (e) { void e; return 0; }
}

// ==================== 注入正文 ====================
// refreshInject/reviveAllInjects 是兼容旧持久注入的清理器：injectEnabled 现在无处可开（UI 已移除），
//   故它们对新对象是 no-op；仅用于愈合历史上曾开启过持久注入的老数据（撤销残留注入）。
function injectId(actorId: string): string { return 'th_world_evo_' + actorId; }
// 内容变化后：若该对象仍带历史 injectEnabled，用最新文本重建/撤销注入（新对象不会进此分支）。
function refreshInject(actorId: string): void {
  const a = getActor(actorId); if (!a) return;
  if (!a.injectEnabled) { uninjectWorld(injectId(actorId)); return; }
  const text = buildInjectText(actorId, getEvoConfig().injectRecent);
  if (text) injectWorldPersistent(injectId(actorId), text);
  else uninjectWorld(injectId(actorId));
}

// 启动时清理/恢复历史持久注入（老数据兼容）
function reviveAllInjects(): void {
  try { for (const a of getActors()) { if (a.injectEnabled) refreshInject(a.id); } } catch (e) { void e; }
}

// 把某对象最新的演化写入角色卡主世界书。
// 受 API 利用计划里的 syncWb 开关控制；按 wb-sync 的策略/位置/递归约束 upsert。memKey 用对象 id 去重，
// 每次只保留该对象「最新演化摘要」一条，避免越写越多。失败静默降级。
function syncActorToWorldbook(actorId: string): void {
  if (!isFeatureOn('evolution', 'syncWb')) return;
  const a = getActor(actorId); if (!a) return;
  const text = buildInjectText(actorId, getEvoConfig().injectRecent);
  if (!text || !text.trim()) return;
  const isWorld = a.source === 'world';
  void runMemorySync({
    appId: 'evolution', appName: '世界演化',
    memType: isWorld ? '世界线演化' : '角色演化',
    memKey: 'evolution:actor:' + a.id,
    title: a.name,
    content: `【世界演化·${a.name}】${isWorld ? '该世界线' : '该角色'}在玩家镜头之外的最新动向（供正文参考，勿复述）：\n${text}`,
  });
}

// MARK_REGISTER

// ==================== 公开入口 + 注册 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-seedling')} 世界演化`, phoneShellHtml({ rid: RID, appClass: 'th-evo' }), {
    maxWidth: EVO_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  wstateSetRender(render);
  placesSetRender(render);
  // 世界态仪表盘「设置」按钮 → 打开演化设置并定位到「世界态」分类
  wstateSetGotoSettings(() => { _setCat = 'wstate'; _gWb = (getEvoConfig().globalWbRefs || []).slice(); openSheet({ kind: 'settings' }); });
  render();
  // 打开 app 时也沿用后台总线的串行顺序与互斥总闸：仅在精细分模块模式下触发分模块补算。
  if ((getPulseConfig().bgAutoMode || 'pulse') === 'granular') {
    void (async () => {
      try { await maybeAutoEvolve(); } catch (e) { void e; }
      try { await maybeAutoWorldAdvance(currentFloorCount); } catch (e) { void e; }
    })();
  }
}

// 打开时检查订阅组——对「正文已推进够 everyFloors」的组自动推进一次。
// 智能节拍：一次只触发一个最该推进的组（避免连撞生成锁），其余下次打开再补。
// 节日自动发事件——当日/临近(±3天)的节日自动落一条 festive 世界大事(按 fromFestival 去重)。
//   纯数据(upsertWorldEvent 幂等)，不生成、不阻塞。
function maybeFestivalEvents(): void {
  try {
    if (getActiveWorldPackId() !== 'frost_moon') return;
    const c = getWorldClock();
    if (!c || !c.initialized) return; // 世界钟未授时不猜
    const win = festivalsInWindow(c.month, c.day, 3);
    const hits = [
      ...win.today.map(f => ({ title: f.title, offset: 0 })),
      ...win.windowed.filter(w => w.offset >= 0 && w.offset <= 3).map(w => ({ title: w.title, offset: w.offset })),
    ];
    const worldLbl = getActiveWorldPack().worldLabel || '城中';
    for (const h of hits) {
      // festive 阶段链 = 预热(0)→当天(1)→余韵(2)。当天落 stage=1，临近落 stage=0；
      const stage = h.offset === 0 ? 1 : 0;
      const desc = h.offset === 0 ? `${h.title}到了，${worldLbl}上下都在过节。` : `${h.title}还有 ${h.offset} 天，各处开始张罗筹备。`;
      upsertWorldEvent({ name: h.title, stage, desc, kind: 'festive', fromFestival: h.title });
    }
  } catch (e) { void e; }
}

// 也由「后台自动推进总线」(world-app.ts) 在正文推进后调用，实现真·后台演化（不必打开 app）。
export async function maybeAutoEvolve(): Promise<boolean> {
  if (_busy) return false;
  maybeFestivalEvents(); // 先把当日/临近节日落成世界大事（幂等、不生成）
  if (!shouldAutoTrigger('evolution')) return false;   // 全局急停（节日落库幂等不受限，生成类演化受急停）
  const cur = currentFloorCount();
  const subs = getSubscriptions().filter(s => s.enabled && s.everyFloors > 0 && s.actorIds.length);
  // 找出已到期的组，挑「超期最多」的那个先推（最久没动优先）
  const due = subs.filter(s => floorDeltaSince(cur, s.lastFloor || 0) >= s.everyFloors)
    .sort((a, b) => floorDeltaSince(cur, a.lastFloor || 0) / a.everyFloors < floorDeltaSince(cur, b.lastFloor || 0) / b.everyFloors ? 1 : -1);
  if (due.length) return await runSubscription(due[0].id);
  // 兼容旧设置：世界背景线全局自动推进（保留）
  const cfg = getEvoConfig();
  if (!cfg.autoInterval || cfg.autoInterval <= 0) return false;
  if (floorDeltaSince(cur, cfg.lastFloor || 0) < cfg.autoInterval) return false;
  const worldActors = getActors().filter(a => a.source === 'world');
  if (!worldActors.length) { saveEvoConfig({ lastFloor: cur }); return true; }
  const wt = worldTimeLabel();
  for (const a of worldActors) {
    if (!(await runAdvance(a.id, { span: `约 ${cfg.autoInterval} 楼剧情`, worldTime: wt, direction: '' }))) return false;
  }
  saveEvoConfig({ lastFloor: cur });
  return true;
}

export function openEvolution(): void {
  _view = { name: 'list' }; _sheet = null; _selected = new Set<string>();
  openApp();
}

registerWorldApp({
  id: 'evolution', name: '世界演化', icon: 'fa-seedling',
  accent: 'linear-gradient(135deg,#0ea5e9,#6366f1)', order: 20, open: openEvolution,
});

// 自动触发登记（世界背景线全局自动推进的间隔；订阅组各自的 everyFloors 仍在订阅编辑里管）
registerAutoAgent({
  id: 'evolution', name: '世界演化', icon: 'fa-seedling', desc: '每 N 楼自动推进一次世界背景演化',
  getInterval: () => { try { return getEvoConfig().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { saveEvoConfig({ autoInterval: n }); },
  getLastFloor: () => { try { return getEvoConfig().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => {
    const worldActors = getActors().filter(a => a.source === 'world');
    if (!worldActors.length) { return; }
    const wt = worldTimeLabel();
    void (async () => {
      for (const a of worldActors) {
        if (_busy) break;
        try { await runAdvance(a.id, { span: '手动推进一段剧情', worldTime: wt, direction: '' }); } catch (e) { void e; }
      }
    })();
  },
});

// 登记 API 利用计划——把「推演结果写入角色卡世界书」作为一个可开关的产出项。
registerApiPlan({
  appId: 'evolution', appName: '世界演化',
  features: [
    { id: 'advance', name: '角色推进', desc: '为单个角色生成一段镜头外经历', defaultOn: true, standalone: true },
    { id: 'world', name: '世界线推进', desc: '为世界背景线生成一段整体变化', defaultOn: true, standalone: true },
    { id: 'coadvance', name: '联合推演', desc: '为多个对象一次生成相互影响的经历', defaultOn: true, standalone: true },
    { id: 'return', name: '回归简报', desc: '把最近各条演化凝练成回归开场旁白', defaultOn: true, standalone: true },
    { id: 'message', name: '演化主动消息', desc: '让角色把一段演化转成主动发来的微信', defaultOn: true, standalone: true },
    { id: 'ripple', name: '涟漪外溢', desc: '把允许公开或闯入的演化扩散到世界论坛与微信', defaultOn: true, standalone: false },
    { id: 'syncWb', name: '同步到角色卡世界书', desc: '可选：每生成一段演化后同步写入角色卡主世界书（默认关闭，推荐优先使用「写入管理 / 注入台」预览后按需写入）。', defaultOn: false, standalone: false },
  ],
  counts: [],
  triggers: [
    { btn: '角色推进', icon: 'seedling', feats: ['advance'] },
    { btn: '世界线推进', icon: 'globe', feats: ['world'] },
    { btn: '联合推演', icon: 'people-group', feats: ['coadvance'] },
    { btn: '回归简报', icon: 'file-lines', feats: ['return'] },
    { btn: '演化主动消息', icon: 'comment-dots', feats: ['message'] },
    { btn: '涟漪外溢', icon: 'water', feats: ['ripple'] },
    { btn: '世界书同步', icon: 'book', feats: ['syncWb'] },
  ],
});

function requireEvolutionFeature(id: string, name: string): boolean {
  if (isFeatureOn('evolution', id)) return true;
  toast('warning', `「${name}」已在 API 设置中关闭`);
  return false;
}

// 注入片段：把演化动态注入正文/世界书。默认全关、封套包裹、勾选不自动写。
//   统一走片段面板，用 scope 精确勾选注入哪些对象/哪条线。
registerInjectPlan({
  appId: 'evolution', appName: '世界演化',
  segments: [
    {
      id: 'actors', name: '角色近况', kind: 'fact',
      desc: '把离场角色在你不在场时的最近动向注入正文，让剧情知道 ta 们最近经历了什么。',
      module: '世界线', what: '若干角色在主视角之外的近期动向、经历与牵挂。',
      guide: '相关角色出场或被提及时据此保持心境与事态连贯，只限于各自知情范围，不逐条复述。',
      scope: {
        label: '选择要注入的角色',
        list: () => getActors().filter(a => a.source !== 'world' && a.timeline.length).map(a => ({ id: a.id, label: a.name, hint: `${a.timeline.length}段` })),
      },
      build: (scopeIds) => {
        const recent = getEvoConfig().injectRecent || 3;
        const actors = getActors().filter(a => a.source !== 'world' && a.timeline.length);
        const picked = (scopeIds && scopeIds.length) ? actors.filter(a => scopeIds.includes(a.id)) : actors;
        const blocks = picked.map(a => buildInjectText(a.id, recent)).filter(t => t && t.trim());
        if (!blocks.length) return null;
        return { body: blocks.join('\n\n'), meta: { 范围: picked.length > 1 ? `${picked.length}个角色` : (picked[0]?.name || '') } };
      },
    },
    {
      id: 'worldlines', name: '世界背景线', kind: 'fact',
      desc: '把「世界背景线」（社会风向/宗门动向/校园日常等）的最近动态注入正文，作为大局背景。',
      module: '世界线', what: '若干条世界背景线的近期局势与风向变化。',
      guide: '作为正在流转的大局底色，允许风声或局势自然影响场景与人物，不照搬原文。',
      scope: {
        label: '选择要注入的世界线',
        list: () => getActors().filter(a => a.source === 'world' && a.timeline.length).map(a => ({ id: a.id, label: a.name, hint: `${a.timeline.length}段` })),
      },
      build: (scopeIds) => {
        const recent = getEvoConfig().injectRecent || 3;
        const lines = getActors().filter(a => a.source === 'world' && a.timeline.length);
        const picked = (scopeIds && scopeIds.length) ? lines.filter(a => scopeIds.includes(a.id)) : lines;
        const blocks = picked.map(a => buildInjectText(a.id, recent)).filter(t => t && t.trim());
        if (!blocks.length) return null;
        return { body: blocks.join('\n\n'), meta: { 范围: picked.length > 1 ? `${picked.length}条线` : (picked[0]?.name || '') } };
      },
    },
    {
      id: 'chronicle', name: '世界编年史', kind: 'fact',
      desc: '把最近的世界编年（大事时间线）注入正文，作为世界走到此刻的脉络。',
      module: '节拍', what: '世界编年史近期已发生的关键节点大事记。',
      guide: '作为已成定局的时间线常识，人物认知与提及须与此一致。',
      build: () => {
        const chron = getChronicle().slice(0, 12);
        if (!chron.length) return null;
        const body = chron.map(c => `· ${c.worldTime ? c.worldTime + '：' : ''}${c.text}${c.actorName ? `（${c.actorName}）` : ''}`).join('\n');
        return { body, meta: { 条数: String(chron.length) } };
      },
    },
  ],
});

// 模块加载即恢复已开启的持久注入（脚本重载后不丢）
reviveAllInjects();
try { refreshWorldInject(); } catch (e) { void e; }

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_evolution__ = { openEvolution };
} catch (e) { void e; }





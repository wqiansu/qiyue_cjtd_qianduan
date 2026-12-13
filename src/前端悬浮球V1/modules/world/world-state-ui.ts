import { esc } from '../../lib/dom-utils';
import { worldRuntime } from '../../lib/runtime-scope';
import { iconHtml } from '../../lib/icons';
import { thToast, thConfirm, thFormSheet, thChoose } from '../../lib/world/ui-kit';
import { getWorldApiPresetNames as getApiPresetNames } from '../../lib/world/world-api';
import { chatGenerate, readTavernFloors, injectWorldPersistent, uninjectWorld } from '../../lib/world/ai-chat';
import { getPromptText } from '../../lib/world/world-prompts';
import { isWorldbookAvailable, buildInjectFromKeys, parseWbEntryKey } from '../../lib/world/worldbook';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { buildWorldStateSummary } from '../../lib/world/world-state-prompts';
import { getActiveWorldPack, buildWorldPackToneDirective } from '../../lib/world/world-pack';
import { QUALITY_EVOLUTION } from '../../lib/world/prompt-kit';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { formatWorldClock } from '../../lib/world/world-clock';
import { getChronicle, addChronicle, getActors as getEvoActors } from '../../lib/world/evolution-store';
import {
  getWorldState,
  saveWorldState,
  resetWorldState,
  mergeWorldUpdate,
  getWStateConfig,
  saveWStateConfig,
  getSharedGlobalWbKeys,
  seedPalaceEntities,
  deleteWsItem,
  editWsItem,
  deleteSubRankEntry,
  deleteSubRank,
  editWsScalar,
  THREAD_STAGES,
  RIVALRY_STAGES,
} from '../../lib/world/world-state-store';
import { listEvolutionSnapshots, restoreEvolutionSnapshot, evolutionChatId } from '../../lib/world/evolution-snapshot';
import { registerApiPlan, isFeatureOn } from '../../lib/world/api-plan';
import {
  renderStageStepperHtml,
  renderHeatMeterHtml,
  renderSpreadDotsHtml,
  renderPodiumRankingHtml,
} from './evolution-visuals';

registerApiPlan({
  appId: 'wstate', appName: '世界态',
  features: [
    { id: 'seed', name: '建立开局世界态', desc: '首次生成世界后台基础快照', defaultOn: true, standalone: true },
    { id: 'advance', name: '推进世界态', desc: '推进当前世界后台的一小步', defaultOn: true, standalone: true },
    { id: 'palaces', name: '推进势力', desc: '一次生成主要势力/机构动态', defaultOn: true, standalone: true },
    { id: 'mirror', name: '推进榜单', desc: '一次生成主榜与子榜动态', defaultOn: true, standalone: true },
  ], counts: [],
});

const WS_INJECT_ID = 'th_world_wstate';

// 本模块自有 sheet 状态（仅推演流式）
type WSheet = { kind: 'streaming' } | null;
let _wsheet: WSheet = null;
let _wbusy = false;
let _wsPickSel: string[] = []; // 设置里锚点复选器选中条目 key
// 设置内联锚点复选器的展开态 + 仪表盘分区筛选
let _wsAnchorOpen = false;
let _wsSection = 'all'; // 仪表盘分区筛选
let _dimCfgOpen = false; // 维度显示/隐藏配置面板展开态

// evolution 注入的重渲染回调（避免循环依赖）
let _requestRender: () => void = () => {};
export function wstateSetRender(fn: () => void): void {
  _requestRender = fn;
}

function wsJailbreak(): string {
  return (getPromptText('wstate.jailbreak') || '').trim();
}

// JSON 能解析并不代表本轮真的产出了可合并的世界态。mergeWorldUpdate 会
// 对空对象做“无变化合并”，因此在写入/推进轮次前先做动作级最小字段校验。
function isRecord(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function hasText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}
function hasMeaningfulObject(value: unknown, keys: string[]): boolean {
  return isRecord(value) && keys.some(key => hasText(value[key]));
}
function hasMeaningfulArray(value: unknown, identityKeys: string[]): boolean {
  return Array.isArray(value) && value.some(item => isRecord(item) && identityKeys.some(key => hasText(item[key])));
}

function validateWorldAdvance(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('世界态推演必须返回 JSON 对象');
  const meaningful =
    hasText(value.digest) ||
    hasMeaningfulArray(value.threads, ['name']) ||
    hasMeaningfulArray(value.palaces, ['name']) ||
    hasMeaningfulArray(value.buzz, ['topic', 'content']) ||
    hasMeaningfulObject(value.charm, ['beauty', 'soul', 'rank', 'topic', 'lastChange']) ||
    hasMeaningfulObject(value.vibe, ['mood']) ||
    hasMeaningfulArray(value.vibe && (value.vibe as any).signals, ['summary']) ||
    hasMeaningfulArray(value.rivalries, ['who', 'desc']) ||
    hasMeaningfulArray(value.season, ['name']) ||
    hasMeaningfulArray(value.secrets, ['what']) ||
    hasMeaningfulArray(value.places, ['name']) ||
    hasMeaningfulObject(value.ranking, ['title', 'note']) ||
    hasMeaningfulArray(value.variety, ['name']) ||
    hasMeaningfulArray(value.clubs, ['name']) ||
    hasMeaningfulObject(value.calendar, ['season', 'festival', 'ambiance']) ||
    isRecord(value.ambience3) ||
    hasMeaningfulArray(value.subRankings, ['title']) ||
    hasMeaningfulArray(value.identities, ['name']) ||
    hasMeaningfulArray(value.palaceEntities, ['name']) ||
    hasMeaningfulArray(value.incidents, ['text']);
  if (!meaningful) throw new Error('世界态推演返回了空对象或缺少有效字段');
  return value;
}

function validateWorldSeed(value: unknown): Record<string, unknown> {
  // 建档允许比推进更完整，也允许某些维度暂时为空，但不能接受空对象。
  return validateWorldAdvance(value);
}

function validateGroupAdvance(group: 'palaces' | 'mirror', value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('统一演化必须返回 JSON 对象');
  if (group === 'palaces') {
    if (
      !hasMeaningfulArray(value.palaces, ['name', 'busy', 'mood', 'toward']) &&
      !hasMeaningfulArray(value.palaceEntities, ['name', 'duty', 'recent', 'mood'])
    ) {
      throw new Error('势力演化缺少 palaces 或 palaceEntities 有效条目');
    }
  } else if (
    !hasMeaningfulObject(value.ranking, ['title', 'note']) &&
    !hasMeaningfulArray(value.subRankings, ['title']) &&
    !hasMeaningfulObject(value.charm, ['beauty', 'soul', 'rank', 'topic', 'lastChange'])
  ) {
    throw new Error('榜单演化缺少 ranking、subRankings 或 charm 有效字段');
  }
  return value;
}

// 互喂：拼一段「角色线最近动态 + 近期编年史」，供世界态推演对齐（消除世界态与角色线的孤岛/矛盾）。
function buildEvoContextForWState(): string {
  try {
    const lines: string[] = [];
    const actors = (getEvoActors() || []).filter((a: any) => a && a.name && a.source !== 'world');
    // 每条具体角色线取最新一条 summary（最多 8 位，避免撑爆）
    const recent = actors
      .map((a: any) => {
        const last = Array.isArray(a.timeline) && a.timeline.length ? a.timeline[a.timeline.length - 1] : null;
        return last?.summary ? `- ${a.name}：${String(last.summary).slice(0, 100)}` : '';
      })
      .filter(Boolean)
      .slice(0, 8);
    if (recent.length) lines.push('【角色线最近动态】\n' + recent.join('\n'));
    const chron = (getChronicle() || [])
      .slice(0, 10)
      .map((c: any) => `- ${c.actorName ? c.actorName + '：' : ''}${c.text}`)
      .filter(Boolean);
    if (chron.length) lines.push('【近期大事记】\n' + chron.join('\n'));
    return lines.join('\n\n');
  } catch (e) {
    void e;
    return '';
  }
}

// ---- 推演：调 LLM 推进一轮世界态 ----
async function runWorldAdvance(): Promise<boolean> {
  if (!isFeatureOn('wstate', 'advance')) { thToast('「推进世界态」已在 API 设置中关闭', 'warn'); return false; }
  if (_wbusy) {
    thToast('正在推演，请稍候', 'warn');
    return false;
  }
  _wbusy = true;
  _wsheet = { kind: 'streaming' };
  _requestRender();
  try {
    const startChatId = evolutionChatId();
    const cfg = getWStateConfig();
    const state = getWorldState();
    // 拼绑定世界书设定（全局共享锚点）——地点已拆到「地点」tab 独立演化
    const wbKeys = getSharedGlobalWbKeys();
    const wbText = wbKeys.length ? await buildInjectFromKeys(wbKeys) : '';
    const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';

    const stateJson = JSON.stringify(
      {
        round: state.round,
        threads: state.threads,
        palaces: state.palaces,
        buzz: state.buzz.map(({ quiet, ...w }) => {
          void quiet;
          return w;
        }),
        ranking: state.ranking,
        variety: state.variety,
        clubs: state.clubs,
        calendar: state.calendar,
        charm: state.charm,
        vibe: state.vibe,
        rivalries: state.rivalries,
        season: state.season,
        secrets: state.secrets,
        ambience3: state.ambience3,
        subRankings: state.subRankings,
        palaceEntities: state.palaceEntities,
        identities: state.identities,
        incidents: state.incidents,
      },
      null,
      0,
    );

    const tpl = getPromptText('wstate.advance');
    const pack = getActiveWorldPack();
    const toneBlock = cfg.tonePrompt && cfg.tonePrompt.trim() ? cfg.tonePrompt.trim() : buildWorldPackToneDirective();
    // 互喂上下文：把角色线最近动态 + 编年史喂进来，让世界态与具体角色线不打架。
    const evoCtx = buildEvoContextForWState();
    const system =
      (wbText ? `【绑定设定（世界观与地点的唯一事实来源，务必遵守）】\n${wbText}\n\n` : '') +
      (evoCtx ? `【角色线近况与近期大事（供对齐，勿直接复述，别与之矛盾）】\n${evoCtx}\n\n` : '') +
      tpl
        .replace(/\{\{\s*state\s*\}\}/g, stateJson)
        .replace(/\{\{\s*dialogue\s*\}\}/g, floors || '（未读取正文）')
        .replace(/\{\{\s*tone\s*\}\}/g, toneBlock);
    const user = `请推进「${pack.worldLabel}」后台日常一小步，只输出 JSON。`;

    // chatGenerate 内部已统一执行一次 requestJsonWithRetry + validateData，不再外层套娃重试（避免失败烧 4 次请求）
    const raw = await chatGenerate({
      system,
      user,
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: false,
      jailbreak: wsJailbreak(),
      qualityBlocks: QUALITY_EVOLUTION,
      promptId: 'wstate.advance',
      validateData: validateWorldAdvance,
    });
    if (evolutionChatId() !== startChatId) return false;
    const obj: any = JSON.parse(raw);
    const next = mergeWorldUpdate(state, obj);
    next.round = state.round + 1;
    if (!saveWorldState(next)) return false;
    // 编年史补全：世界态推进也沉淀一条进共享编年史（供回归简报/跨源时间线聚合）。
    try {
      const gist =
        (Array.isArray(obj.incidents) && obj.incidents[0]?.text) ||
        (Array.isArray(obj.threads) && obj.threads[0]?.desc) ||
        (obj.vibe?.mood ? `${pack.worldLabel}氛围：${obj.vibe.mood}` : '');
      if (gist) addChronicle({ text: String(gist).slice(0, 120), actorName: `${pack.worldLabel}后台` });
    } catch (e) {
      void e;
    }
    // 若注入开启，刷新注入
    if (cfg.injectOn) refreshWorldInject();
    thToast('世界态已推进一轮', 'success');
    _wsheet = null;
    return true;
  } catch (err) {
    thToast('推演失败：' + (err instanceof Error ? err.message : String(err)), 'error');
    return false;
  } finally {
    _wbusy = false;
    _wsheet = null;
    _requestRender();
  }
}

// 一键「建立开局世界态」——据 canon+绑定世界书+正文，一次铺满所有维度的丰满开局。
async function runWorldSeed(): Promise<void> {
  if (!isFeatureOn('wstate', 'seed')) { thToast('「建立开局世界态」已在 API 设置中关闭', 'warn'); return; }
  if (_wbusy) {
    thToast('正在处理，请稍候', 'warn');
    return;
  }
  const cur = getWorldState();
  const doSeed = async () => {
    _wbusy = true;
    _wsheet = { kind: 'streaming' };
    _requestRender();
    try {
      const startChatId = evolutionChatId();
      const cfg = getWStateConfig();
      const wbKeys = getSharedGlobalWbKeys();
      const wbText = wbKeys.length ? await buildInjectFromKeys(wbKeys) : '';
      const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';
      const tpl = getPromptText('wstate.seed');
      const pack = getActiveWorldPack();
      const toneBlock = cfg.tonePrompt && cfg.tonePrompt.trim() ? cfg.tonePrompt.trim() : buildWorldPackToneDirective();
      const system =
        (wbText ? `【绑定设定（世界观与地点的唯一事实来源，务必遵守）】\n${wbText}\n\n` : '') +
        tpl.replace(/\{\{\s*dialogue\s*\}\}/g, floors || '（未读取正文）').replace(/\{\{\s*tone\s*\}\}/g, toneBlock);
      const user = `请为「${pack.worldLabel}」建立一份丰满的开局世界态快照，只输出 JSON。`;
      const raw = await chatGenerate({
        system,
        user,
        aiPresetName: cfg.aiPresetName || undefined,
        shouldStream: false,
        jailbreak: wsJailbreak(),
        qualityBlocks: QUALITY_EVOLUTION,
        promptId: 'wstate.seed',
        validateData: validateWorldSeed,
      });
      if (evolutionChatId() !== startChatId) return;
      const obj: any = JSON.parse(raw);
      // 建档＝重建：先在内存中从空态合并，落盘成功再替换，避免中途失败把旧档清成空态
      const freshBase = { ...getWorldState(), round: 0, digest: '', threads: [], palaces: [], palaceEntities: [], buzz: [], season: [], rivalries: [], clubs: [], variety: [], ranking: null, subRankings: [], identities: [], incidents: [], secrets: [] };
      const next = mergeWorldUpdate(freshBase, obj);
      next.round = 1;
      if (!saveWorldState(next)) return;
      if (cfg.injectOn) refreshWorldInject();
      thToast('开局世界态已建立', 'success');
      _wsheet = null;
    } catch (err) {
      thToast('建档失败：' + (err instanceof Error ? err.message : String(err)), 'error');
    } finally {
      _wbusy = false;
      _wsheet = null;
      _requestRender();
    }
  };
  if (cur.round > 0 || cur.threads.length || cur.digest) {
    const ok = await thConfirm({
      title: '重建开局世界态',
      message: '已有世界态数据。重新建档会用 AI 生成的丰满开局覆盖当前推演结果（已绑定的地点保留）。继续？',
      confirmText: '重新建档',
      danger: true,
    });
    if (!ok) return;
  }
  void doSeed();
}

// 分组统一演化——只推「势力」或「榜单」一个维度组，一次 API，聚焦省 token。
async function runGroupAdvance(group: 'palaces' | 'mirror'): Promise<void> {
  const pack = getActiveWorldPack();
  const feature = group === 'palaces' ? 'palaces' : 'mirror';
  if (!isFeatureOn('wstate', feature)) { thToast(`「${group === 'palaces' ? '推进势力' : '推进榜单'}」已在 API 设置中关闭`, 'warn'); return; }
  if (_wbusy) {
    thToast('正在推演，请稍候', 'warn');
    return;
  }
  _wbusy = true;
  _wsheet = { kind: 'streaming' };
  _requestRender();
  try {
    const startChatId = evolutionChatId();
    const cfg = getWStateConfig();
    const s = getWorldState();
    const wbKeys = [...getSharedGlobalWbKeys()];
    // 势力若绑了世界书条目，一并带上
    if (group === 'palaces') for (const p of s.palaceEntities || []) if (p.wbKey) wbKeys.push(p.wbKey);
    const wbText = wbKeys.length ? await buildInjectFromKeys(Array.from(new Set(wbKeys))) : '';
    const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';
    const promptId = group === 'palaces' ? 'wstate.advance.palaces' : 'wstate.advance.mirror';
    const toneBlock =
      cfg.tonePrompt && cfg.tonePrompt.trim() ? cfg.tonePrompt.trim() : buildWorldPackToneDirective();
    const curJson =
      group === 'palaces'
        ? JSON.stringify({ palaces: s.palaces, palaceEntities: s.palaceEntities }, null, 0)
        : JSON.stringify({ ranking: s.ranking, subRankings: s.subRankings, charm: s.charm }, null, 0);
    const tpl = getPromptText(promptId)
      .replace(/\{\{\s*state\s*\}\}/g, curJson)
      .replace(/\{\{\s*dialogue\s*\}\}/g, floors || '（未读取正文）')
      .replace(/\{\{\s*tone\s*\}\}/g, toneBlock);
    const system = (wbText ? `【绑定设定（唯一事实来源，务必遵守）】\n${wbText}\n\n` : '') + tpl;
    const user =
      group === 'palaces'
        ? `请统一推进「${pack.worldLabel}」中${pack.factionTitle}的最新动态，只输出 JSON。`
        : `请统一推进「${pack.worldLabel}」的${pack.rankingTitle}各榜单动态，只输出 JSON。`;
    const raw = await chatGenerate({
      system,
      user,
      aiPresetName: cfg.aiPresetName || undefined,
      shouldStream: false,
      jailbreak: wsJailbreak(),
      qualityBlocks: QUALITY_EVOLUTION,
      promptId,
      validateData: value => validateGroupAdvance(group, value),
    });
    if (evolutionChatId() !== startChatId) return;
    const obj: any = JSON.parse(raw);
    const next = mergeWorldUpdate(s, obj);
    if (!saveWorldState(next)) return;
    if (cfg.injectOn) refreshWorldInject();
    thToast(group === 'palaces' ? `${pack.factionTitle}已统一推进` : `${pack.rankingTitle}已统一推进`, 'success');
    _wsheet = null;
  } catch (err) {
    thToast('推演失败：' + (err instanceof Error ? err.message : String(err)), 'error');
  } finally {
    _wbusy = false;
    _wsheet = null;
    _requestRender();
  }
}

export function refreshWorldInject(): void {
  const cfg = getWStateConfig();
  if (!cfg.injectOn) {
    uninjectWorld(WS_INJECT_ID);
    return;
  }
  const s = getWorldState();
  const summary = buildWorldStateSummary(s, cfg.hiddenDims);
  const tpl = getPromptText('wstate.inject').replace(/\{\{\s*summary\s*\}\}/g, summary);
  injectWorldPersistent(WS_INJECT_ID, tpl);
}

// PLACEHOLDER_WS_VIEW
// ---- 视图 HTML（单栏仪表盘）----
function sectionCard(title: string, ico: string, bodyHtml: string, extra = ''): string {
  return `<div class="th-ws-card"><div class="th-ws-card-h"><span class="th-ws-card-ttl">${iconHtml(ico)} ${esc(title)}</span>${extra}</div><div class="th-ws-card-b">${bodyHtml || '<div class="th-ws-empty">暂无</div>'}</div></div>`;
}
// 条目行右上角的 编辑/删除 小按钮（data-ws-item-edit/del + field + index，编辑字段名以逗号分隔）
function itemOps(field: string, index: number, editFields: string): string {
  return `<span class="th-ws-itemops"><button class="th-ws-iop" data-ws-item-edit="${field}:${index}:${editFields}" type="button" title="编辑">${iconHtml('fa-pen')}</button><button class="th-ws-iop th-ws-iop-del" data-ws-item-del="${field}:${index}" type="button" title="删除">${iconHtml('fa-trash')}</button></span>`;
}
function worldClockLabel(): string {
  try {
    return formatWorldClock();
  } catch (e) {
    void e;
    return '';
  }
}
// __WS_DASH_MARKER__

export function wstateInnerHtml(): string {
  const s = getWorldState();
  const pack = getActiveWorldPack();

  const wc = worldClockLabel();
  const head = `<div class="th-ws-head">
    <span class="th-ws-round">${iconHtml('fa-earth-asia')} ${esc(pack.worldLabel)}后台 · 第 ${s.round} 轮</span>
    <span class="th-ws-clockline">${iconHtml('fa-clock')} ${esc(wc)}</span>
    <span class="th-ws-head-ops">
      <button class="th-ws-chipbtn" data-ws-manual-add type="button" title="手动新增一条线索 / 传闻 / 突发 / 当季大事">${iconHtml('fa-plus')} 新增</button>
      <button class="th-ws-chipbtn" data-ws-snapshots type="button" title="回滚到此前推演或世界脉搏前的历史快照">${iconHtml('fa-clock-rotate-left')} 快照</button>
      <button class="th-ws-chipbtn" data-ws-goset type="button" title="世界态设置已并入「世界演化 设置」">${iconHtml('fa-gear')} 设置</button>
      <button class="th-ws-chipbtn" data-ws-seed type="button" ${_wbusy ? 'disabled' : ''} title="据角色卡设定一键铺出丰满的开局世界态（省去从零一轮轮攒）">${iconHtml('fa-wand-magic-sparkles')} 建立开局</button>
      <button class="th-ws-primary" data-ws-advance type="button" ${_wbusy ? 'disabled' : ''}>${iconHtml('fa-gauge-high')} 推进一轮</button>
    </span>
  </div>`;

  // 分区筛选（动态跟随当前世界观包标签）
  const SECTIONS: { id: string; label: string; ico: string }[] = [
    { id: 'all', label: '全部', ico: 'fa-layer-group' },
    { id: 'threads', label: '线索', ico: 'fa-clapperboard' },
    { id: 'ranking', label: pack.rankingTitle || '榜单', ico: 'fa-ranking-star' },
    { id: 'palaces', label: pack.factionTitle || '势力', ico: 'fa-crown' },
    { id: 'amb', label: '氛围', ico: 'fa-wind' },
    { id: 'variety', label: '企划活动', ico: 'fa-clapperboard' },
    { id: 'clubs', label: pack.clubTitle || '组织社团', ico: 'fa-people-group' },
    { id: 'buzz', label: '坊间传闻', ico: 'fa-comments' },
    { id: 'riv', label: '竞争摩擦', ico: 'fa-fire' },
    { id: 'season', label: '当季', ico: 'fa-calendar-days' },
    { id: 'incident', label: '突发', ico: 'fa-bolt' },
    { id: 'identity', label: '身份对照', ico: 'fa-id-badge' },
    { id: 'secret', label: '隐秘记录', ico: 'fa-lock' },
  ];
  // 隐藏的维度既不出现在筛选条、也不显示卡片、也不注入。仅「全部」恒显。
  const hidden = new Set(getWStateConfig().hiddenDims || []);
  const filterBar = `<div class="th-ws-filter">${SECTIONS.filter(x => x.id === 'all' || !hidden.has(x.id))
    .map(
      x =>
        `<button class="th-ws-fchip${_wsSection === x.id ? ' on' : ''}" data-ws-section="${x.id}" type="button">${iconHtml(x.ico)} ${esc(x.label)}</button>`,
    )
    .join('')}
    <button class="th-ws-fchip th-ws-fchip-cfg${_dimCfgOpen ? ' on' : ''}" data-ws-dimcfg type="button" title="选择要显示/隐藏哪些维度">${iconHtml('fa-sliders')} 维度</button></div>${
      _dimCfgOpen
        ? `<div class="th-ws-dimcfg">
      <div class="th-ws-dimcfg-hint">${iconHtml('fa-circle-info')} 取消勾选＝该维度不显示、也不注入正文。「全部」不可隐藏。</div>
      <div class="th-ws-dimcfg-grid">${SECTIONS.filter(x => x.id !== 'all')
        .map(
          x =>
            `<label class="th-ws-dimcfg-chip${hidden.has(x.id) ? '' : ' on'}"><input type="checkbox" data-ws-dimtoggle="${x.id}" ${hidden.has(x.id) ? '' : 'checked'}>${iconHtml(x.ico)} ${esc(x.label)}</label>`,
        )
        .join('')}</div>
    </div>`
        : ''
    }`;
  const showSec = (id: string) => !hidden.has(id) && (_wsSection === 'all' || _wsSection === id);

  // 头版世界大势 + 时令节气双列横幅
  const calHeroCard = showSec('season') && s.calendar
    ? `<div class="th-ws-cal-card">
      <div class="th-ws-digest-eyebrow">${iconHtml('fa-calendar-days')} 时令节气仪</div>
      <div class="th-ws-cal-main"><span class="th-ws-cal-season">${esc(s.calendar.season || '—')}</span>${s.calendar.festival ? `<span class="th-ws-cal-fest">${iconHtml('fa-star')} ${esc(s.calendar.festival)}</span>` : ''}</div>
      ${s.calendar.daysToNext ? `<div class="th-ws-cal-days">${iconHtml('fa-hourglass-half')} ${esc(s.calendar.daysToNext)}</div>` : ''}
      ${s.calendar.ambiance ? `<div class="th-ws-cal-amb">${esc(s.calendar.ambiance)}</div>` : ''}
    </div>`
    : '';
  const digestCard = s.digest
    ? `<div class="th-ws-digest-card"><div class="th-ws-digest-eyebrow">${iconHtml('fa-feather')} 头版世界大势</div><div class="th-ws-digest-text">${esc(s.digest)}</div></div>`
    : '';
  const heroBand = digestCard || calHeroCard
    ? `<div class="th-ws-hero-band${digestCard && calHeroCard ? '' : ' is-solo'}">${digestCard}${calHeroCard}</div>`
    : '';

  const spoilerFree = getWStateConfig().spoilerFree !== false;
  // threads（5阶阶段推进轨 + 3格热度进度槽 + 防剧透 + agency/stallReason + 每条可编辑/删除）
  const hiddenThreadsN = spoilerFree ? s.threads.filter(t => t.visibility === 'hidden').length : 0;
  const visibleThreads = s.threads
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => !spoilerFree || t.visibility !== 'hidden');
  const threadsBody = visibleThreads
    .map(({ t, i }) => {
      const agencyBadge = t.agency === 'player'
        ? ' <span class="th-ws-tag">待主角介入</span>'
        : t.agency === 'world'
          ? ' <span class="th-ws-tag th-ws-tag-wb">世界自演</span>'
          : '';
      const stallBadge = t.stall ? ` <span class="th-ws-tag">⏸ 暂缓${t.stallReason ? '·' + esc(t.stallReason.slice(0, 18)) : ''}</span>` : '';
      const visBadge = !spoilerFree && t.visibility === 'hidden'
        ? ' <span class="th-ws-tag">暗线</span>'
        : t.visibility === 'trace'
          ? ' <span class="th-ws-tag">留痕</span>'
          : '';
      const bodyText = spoilerFree && t.visibility === 'trace'
        ? (t.publicTrace ? `外溢端倪：${t.publicTrace}` : '（隐秘推进中·暂无公开端倪）')
        : t.desc;
      const stIdx = Math.max(0, THREAD_STAGES.indexOf(t.stage));
      return `<div class="th-ws-thread">
    <span class="th-ws-th-stage th-ws-stage-${stIdx}">${esc(t.stage)}</span>
    <div class="th-ws-th-mid">
      <div class="th-ws-th-name">${esc(t.name)}${agencyBadge}${visBadge}${stallBadge}</div>
      <div class="th-ws-th-desc">${esc(bodyText)}</div>
      ${renderStageStepperHtml(THREAD_STAGES, stIdx)}
    </div>
    ${renderHeatMeterHtml(t.heat)}
    <button class="th-ws-iop" data-ws-th-theater="${i}" type="button" title="以这条世界线索开平行小剧场">${iconHtml('fa-book-open')}</button>
    <button class="th-ws-iop" data-ws-th-backfeed="${i}" type="button" title="将这条线索带回主聊">${iconHtml('fa-paper-plane')}</button>${itemOps('threads', i, 'name,desc')}
  </div>`;
    })
    .join('')
    + (hiddenThreadsN > 0 ? `<div class="thw-secret-seal"><div class="thw-secret-seal-l">${iconHtml('fa-lock')} <span>暗处仍有 <b>${hiddenThreadsN}</b> 条未揭示暗线正在运转（防剧透已遮蔽）</span></div><button class="th-ws-cardbtn" data-ws-toggle-spoiler type="button">${iconHtml('fa-eye')} 切上帝视角</button></div>` : '');

  // buzz（4格扩散圆点 + 失真提示 + 一键「引到论坛」+ 编辑/删除）
  const spreadLabel = ['', '小圈子', '局部', '半域', '全域'];
  const buzzBody = s.buzz
    .map(
      (w, i) =>
        `<div class="th-ws-buzz"><span class="th-ws-buzz-kind">${esc(w.kind)}</span><div class="th-ws-buzz-mid"><div class="th-ws-buzz-c">${esc(w.content)}</div><div class="th-ws-buzz-s">${renderSpreadDotsHtml(w.spread)}传到${esc(spreadLabel[w.spread] || '')} · ${esc(w.source)}${w.drift ? ` · 失真：${esc(w.drift)}` : ''}</div></div><button class="th-ws-buzz-echo" data-ws-buzz-echo="${i}" type="button" title="引到世界论坛展开讨论">${iconHtml('fa-comments')}</button>${itemOps('buzz', i, 'content,source')}</div>`,
    )
    .join('');

  // rivalries
  const rivBody = s.rivalries
    .map(
      (r, i) =>
        `<div class="th-ws-riv"><span class="th-ws-riv-stage th-ws-rstage-${RIVALRY_STAGES.indexOf(r.stage)}">${esc(r.stage)}</span><div class="th-ws-riv-mid"><div class="th-ws-riv-who">${esc(r.who)}</div><div class="th-ws-riv-over">为「${esc(r.over)}」· ${esc(r.desc)}</div></div>${itemOps('rivalries', i, 'who,over,desc')}</div>`,
    )
    .join('');

  // season（防剧透隐藏 hidden）
  const hiddenSeasonN = spoilerFree ? s.season.filter(x => x.visibility === 'hidden').length : 0;
  const seasonBody = s.season
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => !spoilerFree || x.visibility !== 'hidden')
    .map(({ x, i }) => {
      const descText = spoilerFree && x.visibility === 'trace'
        ? (x.publicTrace ? `风声端倪：${x.publicTrace}` : '（筹备中·暂无公开风声）')
        : x.desc;
      return `<div class="th-ws-season"><span class="th-ws-season-st">${esc(x.status)}</span><div class="th-ws-season-mid"><div class="th-ws-season-n">${esc(x.name)}</div><div class="th-ws-season-d">${esc(descText)}</div></div>${itemOps('season', i, 'name,desc')}</div>`;
    })
    .join('')
    + (hiddenSeasonN > 0 ? `<div class="th-ws-empty">${iconHtml('fa-lock')} 另有 <b>${hiddenSeasonN}</b> 桩当季隐秘筹备正在推进</div>` : '');

  // secrets（防剧透雾面封印卡 ↔ 上帝视角暴露度进度条卡）
  const secBody = spoilerFree
    ? (s.secrets.length ? `<div class="thw-secret-seal"><div class="thw-secret-seal-l">${iconHtml('fa-lock')} <span>暗处已封存 <b>${s.secrets.length}</b> 条私密黑箱（防剧透已遮蔽，不剧透幕后真相）</span></div><button class="th-ws-cardbtn" data-ws-toggle-spoiler type="button">${iconHtml('fa-eye')} 揭封查看</button></div>` : '')
    : s.secrets
        .map(
          (x, i) => {
            const exp = Math.max(0, Math.min(100, Number(x.exposure) || 0));
            return `<div class="th-ws-secret">${iconHtml('fa-lock')} <span class="th-ws-secret-w">${esc(x.what)}</span> <span class="th-ws-secret-m">目击:${esc(x.witnesses)}</span> <span class="thw-exp-bar"><span class="thw-exp-track"><i style="width:${exp}%"></i></span>${exp}%</span>${itemOps('secrets', i, 'what,witnesses')}</div>`;
          },
        )
        .join('');

  // 势力大区（Bento 卡片矩阵 + 「统一演化」钮）
  const palEnts = s.palaceEntities && s.palaceEntities.length ? s.palaceEntities : [];
  const palaceBody = palEnts.length
    ? `<div class="th-ws-pal-grid">${palEnts
        .map(
          (p, i) => `<div class="th-ws-palrow">
    <div class="th-ws-palrow-h"><b>${iconHtml('fa-crown')} ${esc(p.name)}</b>${p.wbKey ? ' <em class="th-ws-tag th-ws-tag-wb">设定</em>' : ''}${itemOps('palaceEntities', i, 'duty,recent,mood')}</div>
    <div class="th-ws-palrow-b"><span>${esc(p.recent || p.duty || '——')}</span>${p.mood ? `<em class="th-ws-palrow-mood">${esc(p.mood)}</em>` : ''}</div>
  </div>`,
        )
        .join('')}</div>`
    : `<div class="th-ws-empty">暂无${esc(pack.factionTitle)}数据。可点「建立开局」或右上「统一演化」从设定生成${pack.defaultFactions.length ? '，或点魔棒铺入预设骨架' : ''}。</div>`;
  const palaceExtra = `${pack.defaultFactions.length ? `<button class="th-ws-cardbtn" data-ws-seed-palaces type="button" title="铺入当前世界观包预设骨架">${iconHtml('fa-wand-magic-sparkles')}</button>` : ''}<button class="th-ws-cardbtn th-ws-cardbtn-go" data-ws-group-advance="palaces" type="button" ${_wbusy ? 'disabled' : ''} title="一次 API 只推势力维度">${iconHtml('fa-gauge-high')} 统一演化</button>`;

  // 万花镜大区（Top-3 视觉领奖台 + 10 子榜多列矩阵 + 「统一演化」钮）
  const rankRow = (e: any, field: 'main' | 'sub', ri: number, ei: number) =>
    `<div class="th-ws-rank-row"><span class="th-ws-rank-no th-ws-rank-no-${e.rank <= 3 ? e.rank : 'n'}">${e.rank}</span><span class="th-ws-rank-name">${esc(e.name)}</span><span class="th-ws-rank-trend th-ws-trend-${e.trend === '↑' ? 'up' : e.trend === '↓' ? 'down' : e.trend === 'NEW' ? 'new' : 'flat'}">${esc(e.trend)}</span><span class="th-ws-rank-reason">${esc(e.reason)}</span>${field === 'sub' ? `<button class="th-ws-iop th-ws-iop-del" data-ws-subrank-del="${ri}:${ei}" type="button" title="删除">${iconHtml('fa-xmark')}</button>` : ''}</div>`;
  const mirrorBody = renderPodiumRankingHtml(s.ranking, s.subRankings, rankRow);
  const mirrorExtra = `<button class="th-ws-cardbtn th-ws-cardbtn-go" data-ws-group-advance="mirror" type="button" ${_wbusy ? 'disabled' : ''} title="一次 API 只推主榜与子榜">${iconHtml('fa-gauge-high')} 统一演化</button>`;

  // 综艺/企划
  const varBody = s.variety
    .map(
      (v, i) =>
        `<div class="th-ws-var"><span class="th-ws-var-kind">${esc(v.kind)}</span><div class="th-ws-var-mid"><div class="th-ws-var-n">《${esc(v.name)}》<span class="th-ws-var-stage">${esc(v.stage)}</span></div><div class="th-ws-var-hook">${esc(v.hook)}</div>${v.host ? `<div class="th-ws-var-host">${iconHtml('fa-crown')} ${esc(v.host)}</div>` : ''}</div>${itemOps('variety', i, 'name,hook,host')}</div>`,
    )
    .join('');

  // 社团（独立分区，可编辑/删除）
  const clubBody = s.clubs
    .map(
      (c, i) =>
        `<div class="th-ws-club"><b>${iconHtml('fa-people-group')} ${esc(c.name)}</b><span class="th-ws-club-lead">${esc(c.lead || '')}</span><div class="th-ws-club-doing">${esc(c.doing || '——')}</div>${c.mood ? `<em class="th-ws-club-mood">${esc(c.mood)}</em>` : ''}${itemOps('clubs', i, 'name,lead,doing,mood')}</div>`,
    )
    .join('');

  // 氛围 3 维（每维三个词 + 一句；单独存在，不与顶部重复）
  const amb = s.ambience3;
  const [ambL0, ambL1, ambL2] = pack.ambienceLabels;
  const ambBody = amb
    ? `<div class="th-ws-amb3">
    ${[
      ['palace', ambL0],
      ['academy', ambL1],
      ['public', ambL2],
    ]
      .map(([k, lbl]) => {
        const d = (amb as any)[k];
        const words = d?.words && d.words.length ? d.words : [];
        return `<div class="th-ws-amb-dim"><div class="th-ws-amb-head"><span class="th-ws-amb-lbl">${esc(lbl as string)}</span><div class="th-ws-amb-words">${words.length ? words.map((w: string) => `<em class="th-ws-amb-word">${esc(w)}</em>`).join('') : '<em class="th-ws-amb-word th-ws-dim">—</em>'}</div><button class="th-ws-iop" data-ws-amb-edit="${k}" type="button" title="编辑">${iconHtml('fa-pen')}</button></div><span class="th-ws-amb-line">${esc(d?.line || '')}</span></div>`;
      })
      .join('')}
  </div>`
    : '';

  // 突发事件
  const incBody =
    s.incidents && s.incidents.length
      ? s.incidents
          .map(
            (x, i) =>
              `<div class="th-ws-inc">${iconHtml('fa-bolt')} <span class="th-ws-inc-t">${esc(x.text)}</span>${x.from ? `<span class="th-ws-inc-from">起于${esc(x.from)}</span>` : ''}${itemOps('incidents', i, 'text,from')}</div>`,
          )
          .join('')
      : '';

  // 身份双轨花名册（多列紧凑对照卡片）
  const idBody =
    s.identities && s.identities.length
      ? `<div class="th-ws-id-grid">${s.identities
          .map(
            (x, i) =>
              `<div class="th-ws-idrow"><b>${esc(x.name)}</b><span class="th-ws-id-aca">${iconHtml('fa-school')} ${esc(x.academy || '—')}</span><span class="th-ws-id-pal">${iconHtml('fa-crown')} ${esc(x.palace || '—')}</span>${itemOps('identities', i, 'name,academy,palace')}</div>`,
          )
          .join('')}</div>`
      : '';

  const empty = !s.round && !s.threads.length && !s.palaces.length && !(s.palaceEntities && s.palaceEntities.length);
  const emptyHint = empty
    ? `<div class="th-ws-firsthint">${iconHtml('fa-earth-asia')}<div>这里是「${esc(pack.worldLabel)}」的后台日常。先点<b>「建立开局」</b>铺一盘，再用<b>「推进一轮」</b>让它生长；也可用各区的「统一演化」只推某一块。</div></div>`
    : '';

  const varAndClubHtml = showSec('variety') && showSec('clubs')
    ? `<div class="th-ws-dual-cols">${sectionCard('企划与公共活动', 'fa-clapperboard', varBody)}${sectionCard(pack.clubTitle || '小队与结社', 'fa-people-group', clubBody)}</div>`
    : `${showSec('variety') ? sectionCard('企划与公共活动', 'fa-clapperboard', varBody) : ''}${showSec('clubs') ? sectionCard(pack.clubTitle || '小队与结社', 'fa-people-group', clubBody) : ''}`;

  const buzzAndRivHtml = showSec('buzz') && showSec('riv')
    ? `<div class="th-ws-dual-cols">${sectionCard('坊间传闻', 'fa-comments', buzzBody)}${sectionCard('竞争与摩擦', 'fa-fire', rivBody)}</div>`
    : `${showSec('buzz') ? sectionCard('坊间传闻', 'fa-comments', buzzBody) : ''}${showSec('riv') ? sectionCard('竞争与摩擦', 'fa-fire', rivBody) : ''}`;

  const dash = `<div class="th-ws-wrap th-ws-panorama">${heroBand}${emptyHint}${filterBar}
    ${showSec('incident') && incBody ? sectionCard('突发事件快讯', 'fa-bolt', incBody) : ''}
    ${showSec('amb') && ambBody ? sectionCard('氛围·三维风向（每维三词）', 'fa-wind', ambBody) : ''}
    ${showSec('threads') ? sectionCard('后台线索推进轨', 'fa-clapperboard', threadsBody) : ''}
    ${showSec('ranking') ? sectionCard(`${pack.rankingTitle}（主榜领奖台与子榜）`, 'fa-ranking-star', mirrorBody, mirrorExtra) : ''}
    ${showSec('palaces') ? sectionCard(`${pack.factionTitle}格局`, 'fa-crown', palaceBody, palaceExtra) : ''}
    ${varAndClubHtml}
    ${buzzAndRivHtml}
    ${showSec('season') ? sectionCard('当季大事件', 'fa-star', seasonBody) : ''}
    ${showSec('identity') && idBody ? sectionCard('身份双轨对照', 'fa-id-badge', idBody) : ''}
    ${showSec('secret') ? sectionCard('隐秘记录黑箱', 'fa-lock', secBody) : ''}
  </div>`;

  // 单栏仪表盘
  return `<div class="th-ws-outer">${head}<div class="th-ws-single">${dash}</div></div>${wstateSheetHtml()}`;
}
// PLACEHOLDER_WS_SHEET
// ---- Sheet HTML ----
function wstateSheetHtml(): string {
  if (!_wsheet) return '';
  let title = '';
  let inner = '';
  if (_wsheet.kind === 'streaming') {
    title = '正在推演…';
    inner = `<div class="th-ws-streaming">${iconHtml('fa-gauge-high')}<div class="th-ws-streaming-t">${esc(getActiveWorldPack().worldLabel)}后台推演中…</div></div>`;
  }
  return `<div class="th-ws-sheet-mask" data-ws-sheet-close><div class="th-ws-sheet" data-ws-sheet-stop>

    <div class="th-ws-sheet-h"><span>${esc(title)}</span><button class="th-ws-sheet-x" data-ws-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
    <div class="th-ws-sheet-b">${inner}</div>
  </div></div>`;
}

// 世界态设置面板 —— 供「世界演化 → 设置 → 世界态」内联嵌入（锚点用内联展开的共享 wbPicker）。
export function wstateSettingsPanelHtml(): string {
  const cfg = getWStateConfig();
  const presets = (() => {
    try {
      return getApiPresetNames();
    } catch (e) {
      void e;
      return [];
    }
  })();
  const presetOpts = ['<option value="">（跟随当前 / 默认）</option>']
    .concat(
      presets.map(p => `<option value="${esc(p)}" ${cfg.aiPresetName === p ? 'selected' : ''}>${esc(p)}</option>`),
    )
    .join('');
  const boundList =
    (cfg.globalWbKeys || [])
      .map(
        k =>
          `<span class="th-ws-wbtag" title="${esc(parseWbEntryKey(k).book)}">${esc(parseWbEntryKey(k).entry || k)}<button data-ws-gwb-del="${esc(k)}" type="button">${iconHtml('fa-xmark')}</button></span>`,
      )
      .join('') ||
    '<span class="th-ws-dim">未绑定（建议绑定当前角色卡的世界观、势力、城镇或叙事设定条目作为锚点）</span>';
  const anchorPicker = _wsAnchorOpen
    ? `<div class="th-ws-wbpick-host" data-ws-pick="anchor"><div class="th-ws-wbadd" style="margin:6px 0"><button class="th-ws-primary" data-ws-anchor-done type="button">${iconHtml('fa-check')} 完成绑定</button></div>${wbPickerHtml(_wsPickSel)}</div>`
    : `<button class="th-ws-mini" data-ws-anchor-open type="button" ${isWorldbookAvailable() ? '' : 'disabled'}>${iconHtml('fa-plus')} 从世界书勾选锚点（多选）</button>`;

  return `<div class="th-ws-form th-ws-form-embed">
    <div class="th-ws-set-g">${iconHtml('fa-plug')} 推演 API</div>
    <label class="th-ws-frow"><span>推演使用的 API 预设</span><select class="th-ws-field th-ws-s-preset">${presetOpts}</select></label>

    <div class="th-ws-set-g">${iconHtml('fa-book-open')} 世界观锚点（绑定世界书条目）</div>
    <div class="th-ws-set-hint">绑定的条目内容会作为「唯一事实来源」注入每次推演——设定改了只改世界书、不动提示词。可跨多本书勾选多个条目。</div>
    <div class="th-ws-wbbound">${boundList}</div>
    ${anchorPicker}

    <div class="th-ws-set-hint">${iconHtml('fa-circle-info')} 地点演化已挪到「世界演化 → 地点」独立 tab；这里绑定的世界观锚点会同时供世界态与地点演化使用。</div>

    <div class="th-ws-set-g">${iconHtml('fa-book-open')} 正文参考</div>
    <label class="th-ws-frow"><span>推演时附带最近几楼正文（0=不读）</span><input type="number" min="0" class="th-ws-field th-ws-s-floors" value="${esc(String(cfg.readFloors))}"></label>
    <div class="th-ws-set-hint">${iconHtml('fa-shield-halved')} 正文写入已统一收口至「写入管理」分段面板（支持预览与按需开关），已停用旧版重复注入开关以防双重注入。</div>

    <div class="th-ws-set-g">${iconHtml('fa-feather')} 语气 / 笔调预设（可选）</div>
    <label class="th-ws-frow th-ws-frow-stack"><span>附加到每次推演，统一笔调</span><textarea class="th-ws-field th-ws-s-tone" rows="2" placeholder="如：多写吐槽与玩梗，网感拉满，甜度再高一点。">${esc(cfg.tonePrompt || '')}</textarea></label>

    <div class="th-ws-set-g">${iconHtml('fa-bolt')} 楼层自动推进</div>
    <label class="th-ws-frow"><span>正文每推进 N 楼自动推演一次（0=关）</span><input type="number" min="0" max="200" class="th-ws-field th-ws-s-auto" value="${esc(String(cfg.autoInterval || 0))}"></label>

    <div class="th-ws-set-g">${iconHtml('fa-database')} 数据</div>
    <button class="th-ws-danger" data-ws-reset type="button">${iconHtml('fa-trash')} 清空世界态（设置保留）</button>
  </div>`;
}

// 由演化 render() 后调用：若锚点复选器展开，绑定它（内联在设置分类里）
export function wstateBindSettingsPicker(root: HTMLElement): void {
  if (!_wsAnchorOpen) return;
  const host = root.querySelector('.th-ws-wbpick-host[data-ws-pick="anchor"]') as HTMLElement | null;
  if (host)
    bindWbPicker(
      host,
      () => _wsPickSel,
      keys => {
        _wsPickSel = keys;
      },
    );
}

// 由 evolution render() 后调用：当前无内嵌复选器（no-op 兼容）
export function wstateBindPickers(_root: HTMLElement): void {
  /* no-op：地点复选已移到 places-ui */
}
// PLACEHOLDER_WS_HANDLERS
// 仪表盘「设置」按钮 → 跳到「世界演化 设置 · 世界态」分类（由 evolution 注入回调）
let _gotoSettings: () => void = () => {};
export function wstateSetGotoSettings(fn: () => void): void {
  _gotoSettings = fn;
}

const WS_FIELD_LABEL: Record<string, string> = {
  name: '名称 / 标题',
  title: '标题',
  desc: '详细描述',
  detail: '详情',
  summary: '摘要',
  note: '备注',
  status: '当前状态',
  stage: '阶段',
  who: '涉及人物',
  where: '发生地点',
  when: '时间节点',
  effect: '产生影响',
  rumor: '流言内容',
  source: '消息来源',
  rule: '规则条文',
  price: '价格 / 行情',
  trend: '走势',
  tag: '标签',
  mood: '氛围基调',
  duty: '职责分工',
  recent: '近期动向',
  witnesses: '在场目击',
  doing: '当前事项',
  over: '争执焦点',
  palace: '所属势力',
  academy: '学园 / 班级',
  lead: '主理人',
  kind: '类型',
  hook: '看点 / 悬念',
  host: '主持人',
  heat: '热度',
  location: '所在地点',
  content: '内容',
};

// 条目编辑——一次滑出粉白单页抽屉表单（field:index:字段名逗号分隔），告别连环弹窗。
async function handleItemEdit(spec: string): Promise<void> {
  const parts = spec.split(':');
  const field = parts[0];
  const index = Number(parts[1]);
  const fieldNames = (parts[2] || '').split(',').filter(Boolean);
  const s = getWorldState();
  const arr = (s as any)[field] as any[];
  if (!Array.isArray(arr) || !arr[index]) return;
  const item = arr[index];
  const sheetFields = fieldNames.map(fn => {
    const cur = item[fn] != null ? String(item[fn]) : '';
    const isLong = fn === 'desc' || fn === 'detail' || fn === 'summary' || fn === 'note' || fn === 'rumor' || cur.length > 22;
    return {
      key: fn,
      label: WS_FIELD_LABEL[fn] || fn,
      value: cur,
      multiline: isLong,
      rows: isLong ? 4 : 2,
    };
  });
  const res = await thFormSheet({
    title: '编辑世界态条目',
    subtitle: '修改完成后一次保存，支持 Ctrl+Enter 快捷提交',
    fields: sheetFields,
    confirmText: '保存修改',
  });
  if (!res) return;
  const patch: Record<string, any> = {};
  for (const fn of fieldNames) patch[fn] = res[fn] ?? '';
  editWsItem(field as any, index, patch);
  _requestRender();
}
// 氛围某维编辑（三词 + 一句）——单页抽屉一次编辑
async function handleAmbEdit(dimKey: string): Promise<void> {
  const s = getWorldState();
  const amb: any = s.ambience3 || {
    palace: { words: [], line: '' },
    academy: { words: [], line: '' },
    public: { words: [], line: '' },
  };
  const cur = amb[dimKey] || { words: [], line: '' };
  const res = await thFormSheet({
    title: '编辑场景氛围',
    subtitle: '三个关键词用顿号或逗号分隔，配一句氛围速写',
    fields: [
      { key: 'words', label: '三个氛围词', value: (cur.words || []).join('、'), placeholder: '例如：晴朗、微风、花香' },
      { key: 'line', label: '氛围一句描述', value: String(cur.line || ''), multiline: true, rows: 4 },
    ],
    confirmText: '保存氛围',
  });
  if (!res) return;
  amb[dimKey] = {
    words: (res.words || '')
      .split(/[、,，\s]+/)
      .filter(Boolean)
      .slice(0, 3),
    line: res.line || '',
  };
  editWsScalar({ ambience3: amb });
  _requestRender();
}

// ---- 点击处理（返回 true 表示已处理）----
export function wstateClick(t: HTMLElement): boolean {
  // sheet 关闭：点击右上角 X 按钮或遮罩空白均可关闭
  const closeEl = t.closest('[data-ws-sheet-close]') as HTMLElement | null;
  if (closeEl && (closeEl.classList.contains('th-ws-sheet-x') || !t.closest('[data-ws-sheet-stop]'))) {
    _wsheet = null;
    _requestRender();
    return true;
  }
  if (t.closest('[data-ws-advance]')) {
    void runWorldAdvance();
    return true;
  }
  if (t.closest('[data-ws-seed]')) {
    void runWorldSeed();
    return true;
  }
  if (t.closest('[data-ws-toggle-spoiler]')) {
    const cur = getWStateConfig().spoilerFree !== false;
    saveWStateConfig({ spoilerFree: !cur });
    thToast(!cur ? '已开启防剧透视角（隐秘暗线与私密记录自动遮蔽）' : '已切为上帝视角（显示全部幕后暗线与私密记录）', 'info');
    _requestRender();
    return true;
  }
  if (t.closest('[data-ws-goset]')) {
    _gotoSettings();
    return true;
  }
  if (t.closest('[data-ws-seed-palaces]')) {
    const pack = getActiveWorldPack();
    if (!pack.defaultFactions.length) {
      thToast('当前世界观包未预设固定势力骨架，请直接点「建立开局」或「统一演化」从绑定设定生成', 'info');
      return true;
    }
    seedPalaceEntities(pack.defaultFactions);
    thToast(`已铺入${pack.factionTitle}骨架`, 'success');
    _requestRender();
    return true;
  }
  // 六宫/万花镜统一演化
  const grpBtn = t.closest('[data-ws-group-advance]') as HTMLElement | null;
  if (grpBtn) {
    void runGroupAdvance((grpBtn.getAttribute('data-ws-group-advance') as any) || 'palaces');
    return true;
  }
  // 条目编辑/删除
  const iEdit = t.closest('[data-ws-item-edit]') as HTMLElement | null;
  if (iEdit) {
    void handleItemEdit(iEdit.getAttribute('data-ws-item-edit') || '');
    return true;
  }
  const iDel = t.closest('[data-ws-item-del]') as HTMLElement | null;
  if (iDel) {
    const [field, idxStr] = (iDel.getAttribute('data-ws-item-del') || '').split(':');
    thConfirm({ title: '删除这条', message: '删除后不可恢复。', confirmText: '删除', danger: true }).then(ok => {
      if (ok) {
        deleteWsItem(field as any, Number(idxStr));
        _requestRender();
      }
    });
    return true;
  }
  // 万花镜子榜：删单条 / 删整榜
  const srDel = t.closest('[data-ws-subrank-del]') as HTMLElement | null;
  if (srDel) {
    const [ri, ei] = (srDel.getAttribute('data-ws-subrank-del') || '').split(':').map(Number);
    deleteSubRankEntry(ri, ei);
    _requestRender();
    return true;
  }
  const srClr = t.closest('[data-ws-subrank-clr]') as HTMLElement | null;
  if (srClr) {
    const ri = Number(srClr.getAttribute('data-ws-subrank-clr'));
    thConfirm({ title: '删整个子榜', message: '删除这个子榜的全部名次？', confirmText: '删除', danger: true }).then(
      ok => {
        if (ok) {
          deleteSubRank(ri);
          _requestRender();
        }
      },
    );
    return true;
  }
  // 氛围某维 编辑
  const ambEdit = t.closest('[data-ws-amb-edit]') as HTMLElement | null;
  if (ambEdit) {
    void handleAmbEdit(ambEdit.getAttribute('data-ws-amb-edit') || '');
    return true;
  }
  // 分区筛选切换
  const secBtn = t.closest('[data-ws-section]') as HTMLElement | null;
  if (secBtn) {
    _wsSection = secBtn.getAttribute('data-ws-section') || 'all';
    _requestRender();
    return true;
  }
  // 维度显示/隐藏配置面板开合
  if (t.closest('[data-ws-dimcfg]')) {
    _dimCfgOpen = !_dimCfgOpen;
    _requestRender();
    return true;
  }
  // 世界线索 → 以此开小剧场 / 单条带回主聊
  const thTheater = t.closest('[data-ws-th-theater]') as HTMLElement | null;
  if (thTheater) {
    const idx = Number(thTheater.getAttribute('data-ws-th-theater') || '-1');
    const item = getWorldState().threads[idx];
    if (item) {
      const opener = (window as any).__th_world_theater__?.openWithSeed;
      if (typeof opener === 'function') {
        opener({ title: `${item.name} · 平行番外`, topic: `围绕世界后台正在发酵的线索「${item.name}（${item.stage}）」展开一段平行番外：${item.desc}` });
      } else thToast('小剧场入口尚未就绪', 'warn');
    }
    return true;
  }
  const thBackfeed = t.closest('[data-ws-th-backfeed]') as HTMLElement | null;
  if (thBackfeed) {
    const idx = Number(thBackfeed.getAttribute('data-ws-th-backfeed') || '-1');
    const item = getWorldState().threads[idx];
    if (item) {
      addToStash('wstate', `世界线索 · ${item.name}`, `【${item.name}（${item.stage}）】${item.desc}`);
      thToast(`已将「${item.name}」带回主聊`, 'success');
    }
    return true;
  }
  // 八卦引到论坛（世界态生态联动，与演化世界大事同款）
  const buzzEcho = t.closest('[data-ws-buzz-echo]') as HTMLElement | null;
  if (buzzEcho) {
    const idx = Number(buzzEcho.getAttribute('data-ws-buzz-echo') || '-1');
    const w = getWorldState().buzz[idx];
    if (w) {
      try {
        const fn = (window as any).__th_world_forum__?.forumEchoEvent;
        if (typeof fn === 'function') fn(`【坊间传闻·${w.kind}】${w.content}（传播：${w.source}）`);
        else thToast('世界论坛未就绪', 'warn');
      } catch (e) {
        void e;
        thToast('引流到论坛失败', 'error');
      }
    }
    return true;
  }
  if (t.closest('[data-ws-manual-add]')) {
    void (async () => {
      const kind = await thChoose({
        title: '手动新增世界态条目',
        message: '选择要手动添加的世界后台维度：',
        options: [
          { value: 'threads', label: '后台线索', desc: '正在暗中发酵或推进的事务', primary: true },
          { value: 'buzz', label: '坊间传闻', desc: '官宣、小道消息或吃瓜传言' },
          { value: 'season', label: '当季大事件', desc: '节庆、赛事、大典或阶段大事' },
          { value: 'incidents', label: '突发事件', desc: '当前正在发生的应景突发状况' },
          { value: 'secrets', label: '隐秘记录', desc: '无目击则不外传的私房/暗面事件' },
        ],
      });
      if (!kind) return;
      if (kind === 'threads') {
        const res = await thFormSheet({ title: '新增后台线索', fields: [
          { key: 'name', label: '线索名称', placeholder: '如：黑市药材涨价' },
          { key: 'desc', label: '现状描述', multiline: true, rows: 3, placeholder: '简述当前进展与阻力' },
        ] });
        if (!res || !res.name.trim()) return;
        const s = getWorldState();
        s.threads.unshift({ name: res.name.trim(), stage: '苗头', heat: 2, desc: (res.desc || '').trim() });
        saveWorldState(s); refreshWorldInject(); _requestRender(); thToast('已新增后台线索', 'success');
      } else if (kind === 'buzz') {
        const res = await thFormSheet({ title: '新增坊间传闻', fields: [
          { key: 'topic', label: '话题', placeholder: '如：城南夜市闭市风声' },
          { key: 'content', label: '流传说法', multiline: true, rows: 3 },
          { key: 'source', label: '传播来源', placeholder: '如：茶馆闲谈' },
        ] });
        if (!res || !res.topic.trim() || !res.content.trim()) return;
        const s = getWorldState();
        s.buzz.unshift({ topic: res.topic.trim(), kind: '小道消息', spread: 2, content: res.content.trim(), source: (res.source || '坊间').trim() });
        saveWorldState(s); refreshWorldInject(); _requestRender(); thToast('已新增坊间传闻', 'success');
      } else if (kind === 'season') {
        const res = await thFormSheet({ title: '新增当季大事件', fields: [
          { key: 'name', label: '事件名称' },
          { key: 'scope', label: '涉及范围', placeholder: '如：全城 / 学院' },
          { key: 'desc', label: '事件说明', multiline: true, rows: 3 },
        ] });
        if (!res || !res.name.trim()) return;
        const s = getWorldState();
        s.season.unshift({ name: res.name.trim(), scope: (res.scope || '全局').trim(), status: '进行中', desc: (res.desc || '').trim() });
        saveWorldState(s); refreshWorldInject(); _requestRender(); thToast('已新增当季大事件', 'success');
      } else if (kind === 'incidents') {
        const res = await thFormSheet({ title: '新增突发事件', fields: [
          { key: 'text', label: '突发内容', multiline: true, rows: 3 },
          { key: 'from', label: '起因/关联', placeholder: '可选' },
        ] });
        if (!res || !res.text.trim()) return;
        const s = getWorldState();
        s.incidents = [{ text: res.text.trim(), from: (res.from || '').trim(), cooldown: 2 }, ...(s.incidents || [])];
        saveWorldState(s); refreshWorldInject(); _requestRender(); thToast('已新增突发事件', 'success');
      } else if (kind === 'secrets') {
        const res = await thFormSheet({ title: '新增隐秘记录', fields: [
          { key: 'what', label: '隐秘事件', multiline: true, rows: 3 },
          { key: 'witnesses', label: '目击者', placeholder: '如：无 / 仅某人' },
        ] });
        if (!res || !res.what.trim()) return;
        const s = getWorldState();
        s.secrets.unshift({ what: res.what.trim(), witnesses: (res.witnesses || '无').trim(), exposure: 10 });
        saveWorldState(s); refreshWorldInject(); _requestRender(); thToast('已新增隐秘记录', 'success');
      }
    })();
    return true;
  }
  if (t.closest('[data-ws-snapshots]')) {
    void (async () => {
      const cid = evolutionChatId();
      const allSnaps = listEvolutionSnapshots();
      const snaps = cid ? allSnaps.filter(sn => sn.chatId === cid) : allSnaps;
      if (!snaps.length) { thToast('当前聊天还没有可回滚的历史快照（每次世界脉搏/演化推进会自动存档）', 'info'); return; }
      const pick = await thChoose({
        title: '世界态历史快照回滚',
        message: '选择要恢复的快照节点（将还原当时保存的世界态/演化/地点状态）：',
        options: snaps.slice(0, 8).map((sn, i) => ({
          value: sn.snapshotId,
          label: `快照 #${snaps.length - i} · ${new Date(sn.createdAt).toLocaleString()}`,
          desc: `覆盖 ${sn.storeKeys.length} 份存储${sn.actorIds.length ? ` · ${sn.actorIds.length} 位角色` : ''}`,
          primary: i === 0,
        })),
      });
      if (!pick) return;
      const ok = await thConfirm({ title: '确认回滚快照', message: '回滚将覆盖当前世界态与对应快照内的存储数据，确定恢复吗？', confirmText: '确认回滚', danger: true });
      if (!ok) return;
      const status = restoreEvolutionSnapshot(pick);
      const committed = status === 'committed';
      const errMsg = status === 'conflict'
        ? '快照恢复受阻（聊天已切换、角色被锁定或状态已变更）'
        : status === 'blocked'
          ? '快照恢复失败且自动恢复受阻，请检查存储'
          : '快照恢复失败（写入校验未通过）';
      thToast(committed ? '已恢复到所选快照' : errMsg, committed ? 'success' : 'error');
      if (committed) { refreshWorldInject(); _requestRender(); }
    })();
    return true;
  }
  if (t.closest('[data-ws-reset]')) {
    thConfirm({
      title: '清空世界态',
      message: '清空所有后台日常推演结果？设置保留，不可恢复。',
      confirmText: '清空',
      danger: true,
    }).then(ok => {
      if (ok) {
        resetWorldState();
        uninjectWorld(WS_INJECT_ID);
        _wsheet = null;
        thToast('世界态已清空', 'success');
        _requestRender();
      }
    });
    return true;
  }
  // 世界观锚点：内联展开复选器
  if (t.closest('[data-ws-anchor-open]')) {
    _wsPickSel = [...(getWStateConfig().globalWbKeys || [])];
    _wsAnchorOpen = true;
    _requestRender();
    return true;
  }
  if (t.closest('[data-ws-anchor-done]')) {
    saveWStateConfig({ globalWbKeys: _wsPickSel.slice() });
    _wsAnchorOpen = false;
    thToast(`已绑定 ${_wsPickSel.length} 个锚点`, 'success');
    _requestRender();
    return true;
  }
  // 删全局世界书锚点
  const gwbDel = t.closest('[data-ws-gwb-del]') as HTMLElement | null;
  if (gwbDel) {
    const key = gwbDel.getAttribute('data-ws-gwb-del') || '';
    const cfg = getWStateConfig();
    saveWStateConfig({ globalWbKeys: (cfg.globalWbKeys || []).filter(k => k !== key) });
    _requestRender();
    return true;
  }
  return false;
}

// ---- change 处理（返回 true 表示已处理）----
// 设置字段已内联到「演化设置·世界态」分类（无 sheet），故不再要求 _wsheet 存在。
export function wstateChange(t: HTMLElement): boolean {
  if (t.classList.contains('th-ws-s-preset')) {
    saveWStateConfig({ aiPresetName: (t as HTMLSelectElement).value });
    return true;
  }
  if (t.classList.contains('th-ws-s-floors')) {
    saveWStateConfig({ readFloors: Math.max(0, Number((t as HTMLInputElement).value) || 0) });
    return true;
  }
  if (t.classList.contains('th-ws-s-inject')) {
    const on = (t as HTMLInputElement).checked;
    saveWStateConfig({ injectOn: on });
    refreshWorldInject();
    thToast(on ? '已开启世界态注入正文' : '已关闭注入', 'info');
    return true;
  }
  if (t.classList.contains('th-ws-s-tone')) {
    saveWStateConfig({ tonePrompt: (t as HTMLTextAreaElement).value });
    return true;
  }
  if (t.classList.contains('th-ws-s-auto')) {
    saveWStateConfig({ autoInterval: Math.max(0, Number((t as HTMLInputElement).value) || 0) });
    return true;
  }
  // 维度显示/隐藏勾选（勾=显示，取消=隐藏）
  const dimTog = t.closest('[data-ws-dimtoggle]') as HTMLElement | null;
  if (dimTog) {
    const id = dimTog.getAttribute('data-ws-dimtoggle') || '';
    const on = (t as HTMLInputElement).checked;
    const hid = new Set(getWStateConfig().hiddenDims || []);
    if (on) hid.delete(id);
    else hid.add(id);
    saveWStateConfig({ hiddenDims: Array.from(hid) });
    refreshWorldInject(); // 隐藏维度也从注入里剔除
    _requestRender();
    return true;
  }
  return false;
}

// ---- 楼层自动推进（evolution 打开 app 时调一次）----
export async function maybeAutoWorldAdvance(getFloorCount: () => number): Promise<boolean> {
  if (!shouldAutoTrigger('wstate')) return false; // 全局急停
  const cfg = getWStateConfig();
  if (!cfg.autoInterval || cfg.autoInterval <= 0) return false;
  const cur = getFloorCount();
  if (cur - (cfg.lastFloor || 0) < cfg.autoInterval) return false;
  const ok = await runWorldAdvance();
  if (ok) saveWStateConfig({ lastFloor: cur });
  return ok;
}

// 世界脉搏落盘后自动同步刷新世界态持久注入，监听托管至 worldRuntime.host 防热重载泄漏
try {
  if (typeof window !== 'undefined') {
    worldRuntime.host.listen(window, 'th-world-pulse-committed', () => { try { refreshWorldInject(); } catch { /* ignore */ } });
  }
} catch { /* ignore */ }

// 自动触发登记（世界态推演；本模块是 evolution 的子视图，故在模块加载末尾登记）
registerAutoAgent({
  id: 'wstate',
  name: '世界态推演',
  icon: 'fa-earth-asia',
  desc: '每 N 楼自动推演一次世界态',
  getInterval: () => {
    try {
      return getWStateConfig().autoInterval || 0;
    } catch (e) {
      void e;
      return 0;
    }
  },
  setInterval: n => {
    saveWStateConfig({ autoInterval: n });
  },
  getLastFloor: () => {
    try {
      return getWStateConfig().lastFloor || 0;
    } catch (e) {
      void e;
      return 0;
    }
  },
  fireNow: () => {
    void runWorldAdvance();
  },
});

// 世界态注入片段（注入面板可选勾选）
function segBody(kind: 'all' | 'ambiance' | 'ranking' | 'gossip' | 'threads'): string | null {
  const s = getWorldState();
  if (!s.round && !s.threads.length && !s.digest) return null;
  const hiddenDims = getWStateConfig().hiddenDims || [];
  const hidden = new Set(hiddenDims);
  const isHidden = (...keys: string[]) => keys.some(k => hidden.has(k));
  if (kind === 'all') return buildWorldStateSummary(s, hiddenDims);
  if (kind === 'ambiance') {
    const parts: string[] = [];
    if (!isHidden('season') && s.calendar && (s.calendar.season || s.calendar.festival))
      parts.push(
        `时令：${[s.calendar.season, s.calendar.festival].filter(Boolean).join('·')}${s.calendar.ambiance ? '；' + s.calendar.ambiance : ''}`,
      );
    if (!isHidden('ambience', 'amb') && s.ambience3) {
      const a = s.ambience3;
      const bits = [a.palace, a.academy, a.public]
        .filter(d => d && ((d.words && d.words.length) || d.line))
        .map(d => `${(d.words || []).join('·')}${d.line ? '（' + d.line + '）' : ''}`);
      if (bits.length) parts.push(`氛围：${bits.join('｜')}`);
    } else if (!isHidden('ambience', 'amb') && s.vibe?.mood) {
      parts.push(`今日氛围：${s.vibe.mood}${(s.vibe.signals || []).map(x => '；' + x.summary).join('')}`);
    }
    if (!isHidden('season')) {
      const seasonOn = s.season.filter(x => x.status !== '已落幕' && (x as any).visibility !== 'hidden');
      if (seasonOn.length) {
        parts.push(`当季大事：${seasonOn.map(x => {
          const vis = (x as any).visibility;
          const trace = (x as any).publicTrace;
          return vis === 'trace' && trace ? `${x.name}（风声：${trace}）` : `${x.name}(${x.status})`;
        }).join('、')}`);
      }
    }
    return parts.length ? parts.map(p => '· ' + p).join('\n') : null;
  }
  if (kind === 'ranking') {
    const out: string[] = [];
    if (!isHidden('mirror', 'ranking') && s.ranking?.entries?.length)
      out.push(
        `· 榜单${s.ranking.title ? '·' + s.ranking.title : ''}：${s.ranking.entries
          .slice(0, 6)
          .map(e => `${e.rank}.${e.name}${e.trend && e.trend !== '→' ? e.trend : ''}`)
          .join('　')}${s.ranking.note ? `（${s.ranking.note}）` : ''}`,
      );
    if (!isHidden('variety')) {
      s.variety
        .filter(v => v.stage !== '已收官')
        .slice(0, 3)
        .forEach(v => out.push(`· 企划[${v.kind}·${v.stage}]：《${v.name}》${v.hook ? '——' + v.hook : ''}`));
    }
    if (!isHidden('club', 'clubs')) {
      s.clubs
        .filter(c => c.doing)
        .slice(0, 4)
        .forEach(c => out.push(`· 社团[${c.name}]：${c.doing}`));
    }
    return out.length ? out.join('\n') : null;
  }
  if (kind === 'gossip') {
    const out: string[] = [];
    if (!isHidden('buzz')) {
      s.buzz
        .filter(w => w.spread >= 2)
        .slice(0, 5)
        .forEach(w => out.push(`· 八卦[${w.kind}]：${w.content}（传播：${w.source}）`));
    }
    if (!isHidden('rivalry', 'riv')) {
      s.rivalries.slice(0, 4).forEach(r => out.push(`· 修罗场：${r.who} 正为「${r.over}」${r.stage}`));
    }
    return out.length ? out.join('\n') : null;
  }
  if (isHidden('thread', 'threads')) return null;
  // threads（严格过滤 hidden，trace 仅暴露 publicTrace，守住信息隔离纪律）
  const th = s.threads
    .filter(t => !t.stall && (t as any).visibility !== 'hidden')
    .sort((a, b) => b.heat - a.heat)
    .slice(0, 6);
  if (!th.length) return null;
  return th.map(t => {
    const vis = (t as any).visibility;
    const trace = (t as any).publicTrace;
    const body = vis === 'trace' && trace ? `外溢端倪：${trace}` : t.desc;
    return `· 「${t.name}」(${t.stage}) ${body}`;
  }).join('\n');
}
registerInjectPlan({
  appId: 'wstate',
  appName: '世界态',
  segments: [
    {
      id: 'all',
      name: '世界后台·全景',
      kind: 'state',
      desc: '把当前世界态公开摘要（时令/氛围/榜单/活动/社团/传闻/地点…）整体注入，让正文知晓镜头外的世界动向。',
      module: '世界态仪表盘',
      what: '当前世界在主角视线之外正在流转的后台全景摘要',
      guide: '作正在流转的世界背景底色，自然渗入闲谈、告示或远景动静，保持镜头聚焦当前主线。',
      build: () => {
        const b = segBody('all');
        return b ? { body: b, meta: { 范围: '全景' } } : null;
      },
    },
    {
      id: 'ambiance',
      name: '时令·氛围·当季',
      kind: 'state',
      desc: '只注入当前节令、今日氛围与当季大事，作为场景底色。',
      module: '世界态',
      what: '当前世界的时令节气、整体氛围与进行中的当季大事。',
      guide: '作为场景与季节底色，让天气物候、节日气氛与当季忙碌自然透出。',
      build: () => {
        const b = segBody('ambiance');
        return b ? { body: b } : null;
      },
    },
    {
      id: 'ranking',
      name: '榜单·活动·组织',
      kind: 'fact',
      desc: '注入榜单、进行中的企划活动与小队社团近况。',
      module: '世界态',
      what: '公开榜单名次、进行中的企划活动与各组织动态。',
      guide: '角色可自然提及榜单涨跌、热门活动或组织动向，作日常背景。',
      build: () => {
        const b = segBody('ranking');
        return b ? { body: b } : null;
      },
    },
    {
      id: 'gossip',
      name: '传闻·竞争摩擦',
      kind: 'fact',
      desc: '注入已传开的坊间传闻与公开竞争摩擦，供知情角色反应。',
      module: '世界态',
      what: '已经传开的坊间传闻与各方竞争摩擦动态。',
      guide: '仅限知情角色据此试探、避嫌或站队，基调与分寸跟随当前设定。',
      build: () => {
        const b = segBody('gossip');
        return b ? { body: b } : null;
      },
    },
    {
      id: 'threads',
      name: '进行中的线索',
      kind: 'fact',
      desc: '注入正在发酵或临近高潮的后台公开线索，作为可随时展开的引子。',
      module: '世界态',
      what: '后台正在发酵、僵持或临近节点的若干条线索。',
      guide: '剧情自然触及时可由相关人物或风声带入主线，否则留在背景持续发酵。',
      build: () => {
        const b = segBody('threads');
        return b ? { body: b } : null;
      },
    },
  ],
});

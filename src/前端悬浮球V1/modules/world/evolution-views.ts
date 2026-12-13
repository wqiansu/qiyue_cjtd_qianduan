// evolution-views.ts — 世界演化视图与浮层表单纯渲染模块
import { esc, safeCssUrl } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import { getRoot } from '../../lib/tavern-api';
import { wbEntryKey, parseWbEntryKey, loadEntriesCached } from '../../lib/world/worldbook';
import { wbPickerHtml } from '../../lib/world/wb-picker';
import { isEvolutionLocked } from '../../lib/world/evolution-snapshot';
import { getWStateConfig } from '../../lib/world/world-state-store';
import {
  type EvoEntry, type EvoWbRef, type EvoActor, type EvoEventKind, type EvoReflow,
  getActors, getActor, getEvoConfig, GROWTH_KIND_LABEL, EVO_TONES, getEvoTone, GOAL_STAGES,
  REFLOW_LABEL, getSubscriptions, getWorldEvents, EVENT_STAGES,
  getChronicle, getClockTurn, getReturnFloor,
} from '../../lib/world/evolution-store';
import { WORLD_PRESETS } from '../../lib/world/evolution-presets';
import {
  getWorldClock, formatWorldClock, dayPhaseOf, DAY_PHASE_LABEL, seasonOf, numToCn,
} from '../../lib/world/world-clock';
import { festivalsInWindow, semesterOf } from '../../lib/world/festival-table';
import { getActiveWorldPackId } from '../../lib/world/world-pack';
import { renderRelationshipConstellationSvg, renderStageStepperHtml } from './evolution-visuals';

function currentFloorCount(): number {
  try {
    const r = getRoot() as any;
    const chat = r?.SillyTavern?.getContext?.()?.chat || r?.chat;
    return Array.isArray(chat) ? chat.length : 0;
  } catch { return 0; }
}
function timeLabel(ts: number): string {
  const d = Date.now() - ts;
  if (d < 60_000) return '刚刚';
  if (d < 3600_000) return Math.floor(d / 60_000) + '分钟前';
  if (d < 86400_000) return Math.floor(d / 3600_000) + '小时前';
  const dt = new Date(ts);
  return (dt.getMonth() + 1) + '/' + dt.getDate();
}
function worldTimeLabel(): string {
  const c = getWorldClock();
  return formatWorldClock(c);
}
function avatarChip(name: string, url?: string, cls = ''): string {
  const safe = safeCssUrl(url);
  return safe
    ? `<span class="th-evo-av ${cls}" style="background-image:url('${safe}')"></span>`
    : `<span class="th-evo-av ${cls}">${esc((name || '?').slice(0, 1))}</span>`;
}

// ==================== 世界线视图：master 列表（角色 + 世界背景线 / 关系星图）====================
let _selected = new Set<string>(); let _busy = false;
export function renderEvoListViewHtml(opts: { busy: boolean; selected: Set<string>; viewMode?: 'cards' | 'star' }): string {
  _busy = opts.busy; _selected = opts.selected;
  const viewMode = opts.viewMode === 'star' ? 'star' : 'cards';
  const actors = getActors();
  const cfg = getEvoConfig();
  const tone = getEvoTone(cfg.toneKey);
  // 顶栏：标题 + 视图切换（卡片墙 / 关系星图）+ 基调透镜 + 添加
  const toneOpts = EVO_TONES.map(t => `<option value="${esc(t.key)}" ${t.key === cfg.toneKey ? 'selected' : ''}>${t.emoji} ${esc(t.name)}</option>`).join('');
  const viewSeg = `<div class="thw-evo-vseg" role="tablist" aria-label="人物暗线视图">
    <button class="thw-evo-vseg-btn${viewMode === 'cards' ? ' on' : ''}" data-evo-aview="cards" type="button" role="tab" aria-selected="${viewMode === 'cards'}">${iconHtml('fa-layer-group')} 卡片墙</button>
    <button class="thw-evo-vseg-btn${viewMode === 'star' ? ' on' : ''}" data-evo-aview="star" type="button" role="tab" aria-selected="${viewMode === 'star'}">${iconHtml('fa-sparkles')} 关系星图</button>
  </div>`;
  const head = `<div class="thw-evo-top">
    <div class="thw-evo-top-l"><span class="thw-evo-top-ttl">${iconHtml('fa-users')} 人物暗线</span>
      <span class="thw-evo-top-sub">当前基调：${tone.emoji} ${esc(tone.name)} · 离场的人与看不见的角落各自运转</span></div>
    <div class="thw-evo-top-r">
      ${viewSeg}
      <label class="thw-evo-tonepick" title="基调透镜：罩住所有推演的色彩与节奏">${iconHtml('fa-palette')}
        <select class="thw-evo-tone-sel">${toneOpts}</select></label>
      <button class="thw-evo-btn thw-evo-btn-primary" data-evo-pick type="button">${iconHtml('fa-user-plus')} 添加对象</button>
      <button class="thw-evo-mini ghost" data-evo-versions type="button" title="版本快照与恢复" aria-label="版本快照与恢复">${iconHtml('fa-clock-rotate-left')}</button>
    </div>
  </div>`;

  // 世界背景演化线预设条（默认收纳为轻盈折叠条，点击即开线）
  const existPresetKeys = new Set(actors.map(a => a.presetKey).filter(Boolean) as string[]);
  const presetChips = WORLD_PRESETS.map(p =>
    `<button class="thw-evo-wpreset${existPresetKeys.has(p.key) ? ' on' : ''}" data-evo-preset="${esc(p.key)}" type="button" title="${esc(p.group)}">
      ${iconHtml('fa-earth-asia')} ${esc(p.name)}${existPresetKeys.has(p.key) ? ' ·已开' : ''}</button>`).join('');
  const worldRow = `<details class="thw-evo-wbar-fold"${actors.length === 0 ? ' open' : ''}>
    <summary>${iconHtml('fa-globe')} <span>世界背景线预设</span><span class="thw-evo-wbar-hint">已开 ${existPresetKeys.size} 条 · 点击展开快速开线 ▾</span></summary>
    <div class="thw-evo-wbar-chips">${presetChips}
      <button class="thw-evo-wpreset thw-evo-wpreset-add" data-evo-pick-world="" type="button">${iconHtml('fa-plus')} 自定义维度</button></div>
  </details>`;

  // 多选联合推演：仅在勾选对象时浮出底部悬浮条，平日保持画面通透
  const selN = actors.filter(a => _selected.has(a.id)).length;
  const floatBar = selN > 0 ? `<div class="thw-evo-floatbar">
    <span class="thw-evo-floatbar-info">${iconHtml('fa-people-group')} 已选 ${selN} 个对象${selN < 2 ? '（再勾选 1 个即可一次 API 拼推）' : '，可合并为一次 API 联合推演'}</span>
    <span class="thw-evo-floatbar-ops">
      <button class="thw-evo-btn thw-evo-btn-ghost" data-evo-selclear type="button">取消选择</button>
      <button class="thw-evo-btn thw-evo-btn-primary" data-evo-coadvance type="button" ${(_busy || selN < 2) ? 'disabled' : ''}>${iconHtml('fa-people-group')} 联合推演（${selN}人·一次API）</button>
    </span>
  </div>` : '';

  if (!actors.length) {
    return `${head}${worldRow}
      <div class="thw-evo-empty">${iconHtml('fa-seedling')}
        <div class="thw-evo-empty-t">还没有演化对象</div>
        <div class="thw-evo-empty-s">点上方「推进世界」或展开「世界背景线预设」开一条世界线，或点「添加对象」从离场 NPC / 联系人里挑一个，让你不在场时世界也在悄悄转动。</div>
      </div>`;
  }
  const mainBody = viewMode === 'star'
    ? renderRelationshipConstellationSvg(actors)
    : `<div class="thw-evo-grid">${actors.map(a => actorCardHtml(a)).join('')}</div>`;
  return `${head}${worldRow}${returnNudgeHtml()}${mainBody}${floatBar}`;
}

// 回归简报「轻提示」：正文比上次简报多推进 ≥阈值 楼、且确有演化素材时，在首页给一条软提示条。
//   纯提示、不自动生成（不烧额度、不打断），点一下才真正生成简报。返回空串=不显示。
function returnNudgeHtml(): string {
  try {
    const cfg = getEvoConfig();
    if (cfg.returnBriefOn === false) return '';
    const every = cfg.returnEveryFloors ?? 30;
    if (!every || every <= 0) return '';
    const cur = currentFloorCount();
    const diff = cur - getReturnFloor();
    if (diff < every) return '';
    // 需确有可汇总的演化（任一对象有时间线）
    if (!getActors().some(a => a.timeline.length)) return '';
    return `<div class="thw-evo-nudge" data-evo-returnbrief role="button" tabindex="0" title="生成回归简报">
      ${iconHtml('fa-scroll')}
      <span class="thw-evo-nudge-tx">世界攒了不少动静（约 ${diff} 楼没回顾了）——看看「你不在时发生了什么」？</span>
      <span class="thw-evo-nudge-go">${iconHtml('fa-arrow-right')}</span>
    </div>`;
  } catch (e) { void e; return ''; }
}

// 火候条：把 goals 的 stage 渲染成小进度点
function goalPipsHtml(a: EvoActor): string {
  if (a.source === 'world') return ''; // 世界背景线不展示「惦记的事」火候
  const hideSecret = getWStateConfig().spoilerFree !== false;
  const active = (a.goals || []).filter(g => !g.resolved).slice(0, 3);
  if (!active.length) return '';
  return `<div class="thw-evo-goals">${active.map(g => {
    const lock = g.secret ? `<span class="thw-evo-goal-lock" title="私密盘算">${iconHtml('fa-lock')}</span>` : '';
    const pips = GOAL_STAGES.map((_, i) => `<i class="thw-evo-pip${i <= g.stage ? ' on' : ''}"></i>`).join('');
    const label = g.secret && hideSecret ? '（私密盘算·防剧透已隐）' : g.text.slice(0, 18);
    return `<div class="thw-evo-goal" title="${esc(GOAL_STAGES[g.stage] || '')}">${lock}<span class="thw-evo-goal-tx">${esc(label)}</span><span class="thw-evo-pips">${pips}</span></div>`;
  }).join('')}</div>`;
}

// 单个演化对象卡片（玻璃质感，含心境/火候/回流/关系数）
function actorCardHtml(a: EvoActor): string {
  const last = a.timeline[a.timeline.length - 1];
  const preview = last ? esc((last.mood || last.summary).slice(0, 56)) : '尚未推进演化';
  const isWorld = a.source === 'world';
  const checked = _selected.has(a.id) ? 'checked' : '';
  const rawReflow = a.reflowDefault;
  const reflow: 'background' | 'rumor' | 'intrude' = rawReflow === 'intrude' || rawReflow === 'rumor' ? rawReflow : 'background';
  const reflowTag = `<span class="thw-evo-rftag thw-evo-rf-${reflow}" title="回流档：${esc(REFLOW_LABEL[reflow])}">${reflow === 'intrude' ? iconHtml('fa-bolt') : reflow === 'rumor' ? iconHtml('fa-comment-dots') : iconHtml('fa-feather')} ${esc(REFLOW_LABEL[reflow])}</span>`;
  const relN = (a.relations || []).length;
  const flags = [
    a.useCustomPrompt ? `<span class="thw-evo-flag" title="专属提示词">${iconHtml('fa-wand-magic-sparkles')}</span>` : '',
    a.pinned ? `<span class="thw-evo-flag" title="已置顶">${iconHtml('fa-thumbtack')}</span>` : '',
  ].join('');
  return `<div class="thw-evo-card${_selected.has(a.id) ? ' sel' : ''}${isWorld ? ' world' : ''}">
    <label class="thw-evo-card-ck" title="选中以联合推演"><input type="checkbox" data-evo-sel="${esc(a.id)}" ${checked}></label>
    <button class="thw-evo-card-open" data-evo-open="${esc(a.id)}" type="button">
      ${isWorld ? `<span class="thw-evo-av world">${iconHtml('fa-earth-asia')}</span>` : avatarChip(a.name)}
      <span class="thw-evo-card-main">
        <span class="thw-evo-card-name">${esc(a.name)}${isWorld && a.dimension ? `<span class="thw-evo-card-dim">${esc(a.dimension)}</span>` : ''} ${flags}</span>
        <span class="thw-evo-card-meta">${a.timeline.length} 段 · ${last ? timeLabel(last.ts) : '未推进'} ${relN ? `· ${iconHtml('fa-link')} ${relN}` : ''}</span>
        <span class="thw-evo-card-prev">${preview}</span>
      </span>
    </button>
    ${goalPipsHtml(a)}
    <div class="thw-evo-card-foot">
      ${reflowTag}
      <span class="thw-evo-card-ops">
        <button class="thw-evo-mini" data-evo-card-advance="${esc(a.id)}" type="button" ${_busy || isEvolutionLocked(a.id) ? 'disabled' : ''} title="精推这一个">${iconHtml('fa-forward')} 推进</button>
        <button class="thw-evo-mini ghost" data-evo-card-cfg="${esc(a.id)}" type="button" title="配置">${iconHtml('fa-id-card')}</button>
      </span>
    </div>
  </div>`;
}

// MARK_DETAIL


// ==================== 订阅视图（按楼自动推演组）====================
export function renderSubsViewHtml(busy: boolean): string {
  _busy = busy;
  const subs = getSubscriptions();
  const actors = getActors();
  const head = `<div class="thw-evo-top">
    <div class="thw-evo-top-l"><span class="thw-evo-top-ttl">${iconHtml('fa-bolt')} 演化订阅</span>
      <span class="thw-evo-top-sub">把一组对象订阅起来，正文每推进 N 楼自动推演——拼推共用一次 API，省调用</span></div>
    <div class="thw-evo-top-r"><button class="thw-evo-btn thw-evo-btn-primary" data-evo-sub-new type="button" ${actors.length ? '' : 'disabled'}>${iconHtml('fa-plus')} 新建订阅组</button></div>
  </div>`;
  if (!actors.length) return `${head}<div class="thw-evo-empty">${iconHtml('fa-bolt')}<div class="thw-evo-empty-t">先去「世界线」加几个对象</div><div class="thw-evo-empty-s">有了演化对象，才能把它们组成订阅组、按楼层自动推进。</div></div>`;
  if (!subs.length) return `${head}<div class="thw-evo-empty">${iconHtml('fa-bolt')}<div class="thw-evo-empty-t">还没有订阅组</div><div class="thw-evo-empty-s">新建一个订阅组，选几个角色或一个地点，设定「每 N 楼自动推进」，世界就会自己往前走。</div></div>`;
  const cards = subs.map(s => {
    const names = s.actorIds.map(id => actors.find(a => a.id === id)?.name).filter(Boolean) as string[];
    const modeLab = s.mode === 'packed' ? '拼推（一次API）' : '精推（逐个API·质量优先）';
    return `<div class="thw-evo-subcard${s.enabled ? '' : ' off'}">
      <div class="thw-evo-subcard-h">
        <span class="thw-evo-subcard-name">${iconHtml('fa-layer-group')} ${esc(s.name)}</span>
        <label class="thw-evo-switch" title="启用自动推进"><input type="checkbox" data-evo-sub-toggle="${esc(s.id)}" ${s.enabled ? 'checked' : ''}><span></span></label>
      </div>
      <div class="thw-evo-subcard-meta">${iconHtml('fa-users')} ${names.length} 个对象 · ${iconHtml('fa-bolt')} 每 ${s.everyFloors || '—'} 楼 · ${modeLab}</div>
      <div class="thw-evo-subcard-roster">${names.map(n => `<span class="thw-evo-subchip">${esc(n)}</span>`).join('') || '<span class="thw-evo-dim">（组内无对象）</span>'}</div>
      <div class="thw-evo-subcard-ops">
        <button class="thw-evo-mini" data-evo-sub-run="${esc(s.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-forward')} 立即推进</button>
        <button class="thw-evo-mini ghost" data-evo-sub-edit="${esc(s.id)}" type="button">${iconHtml('fa-pen')} 编辑</button>
        <button class="thw-evo-mini danger" data-evo-sub-del="${esc(s.id)}" type="button">${iconHtml('fa-trash')}</button>
      </div>
    </div>`;
  }).join('');
  // 末尾补一张虚线「新建」占位卡：只有一个订阅组时，右边一大片空白像没做完。
  // 卡片本身就是 topbar 「新建订阅组」的第二个入口，事件复用 data-evo-sub-new。
  const addCard = `<button class="thw-evo-subcard thw-evo-subcard-new" data-evo-sub-new type="button" ${actors.length ? '' : 'disabled'}>
    ${iconHtml('fa-plus')}<span>新建订阅组</span><small>选几个对象，设定每 N 楼自动推进</small></button>`;
  return `${head}<div class="thw-evo-subgrid">${cards}${addCard}</div>`;
}

// ==================== 节拍视图（编年史 + 世界事件 + 跨对象总览）====================
export function renderBeatViewHtml(busy: boolean): string {
  _busy = busy;
  const actors = getActors();
  const chron = getChronicle().slice(0, 40);
  const worldEvents = getWorldEvents();
  type Row = { name: string; isWorld: boolean; e: EvoEntry };
  const rows: Row[] = [];
  for (const a of actors) for (const e of a.timeline) rows.push({ name: a.name, isWorld: a.source === 'world', e });
  rows.sort((x, y) => y.e.ts - x.e.ts);
  const recent = rows.slice(0, 24);

  const head = `<div class="thw-evo-top">
    <div class="thw-evo-top-l"><span class="thw-evo-top-ttl">${iconHtml('fa-wave-square')} 世界节拍</span>
      <span class="thw-evo-top-sub">你不在场时，世界整体在往哪走</span></div>
  </div>`;
  const stat = `<div class="thw-evo-pulsestat">
    <span>${iconHtml('fa-users')} 角色线 ${actors.filter(a => a.source !== 'world').length}</span>
    <span>${iconHtml('fa-earth-asia')} 世界线 ${actors.filter(a => a.source === 'world').length}</span>
    <span>${iconHtml('fa-clock-rotate-left')} 总演化 ${rows.length} 段 · 世界钟 ${getClockTurn()} 刻</span>
  </div>`;

  const weBody = worldEvents.length ? worldEvents.map(w => {
    const stages = EVENT_STAGES[w.kind || 'progress'];
    const stIdx = typeof w.stage === 'number' ? w.stage : Math.max(0, stages.indexOf(w.phase));
    const bar = renderStageStepperHtml(stages, stIdx);
    return `<div class="thw-evo-we"><span class="thw-evo-we-phase">${esc(w.phase)}</span><div class="thw-evo-we-mid"><b>${esc(w.name)}</b><small>${esc(w.desc)}</small>${bar}</div><button class="thw-evo-we-edit" data-evo-we-edit="${esc(w.id)}" type="button" title="编辑/推进阶段">${iconHtml('fa-pen')}</button><button class="thw-evo-we-echo" data-evo-we-echo="${esc(w.id)}" type="button" title="引到世界论坛，让匿名网友围观吃瓜、盖楼热议这件大事">${iconHtml('fa-comments')}</button><button class="thw-evo-we-del" data-evo-we-del="${esc(w.id)}" type="button" title="删除">${iconHtml('fa-xmark')}</button></div>`;
  }).join('') : '<div class="thw-evo-dim" style="padding:8px">还没有世界级大事。推进「世界背景线」时 AI 会自动登记节庆/活动到这里，也可点右上「+ 添加大事」手动加一条。</div>';

  const chronBody = chron.length ? chron.map(c => `<div class="thw-evo-chron"><span class="thw-evo-chron-dot"></span><div class="thw-evo-chron-mid"><div class="thw-evo-chron-tx">${esc(c.text)}</div><div class="thw-evo-chron-meta">${c.actorName ? esc(c.actorName) + ' · ' : ''}${c.worldTime ? esc(c.worldTime) : timeLabel(c.ts)}</div></div><button class="thw-evo-chron-del" data-evo-chron-del="${esc(c.id)}" type="button">${iconHtml('fa-xmark')}</button></div>`).join('') : '<div class="thw-evo-dim" style="padding:8px">还没有大事记。每次推演的关键事件会自动沉淀到这里。</div>';

  const feedBody = recent.length ? recent.map(r => `<div class="thw-evo-feed${r.isWorld ? ' world' : ''}">
    <span class="thw-evo-feed-tag">${r.isWorld ? iconHtml('fa-earth-asia') : iconHtml('fa-user')} ${esc(r.name)}</span>
    <span class="thw-evo-feed-when">${r.e.worldTime ? esc(r.e.worldTime) : timeLabel(r.e.ts)}</span>
    <span class="thw-evo-feed-sum">${esc((r.e.mood || r.e.summary).slice(0, 64))}</span>
  </div>`).join('') : '<div class="thw-evo-dim" style="padding:8px">还没有演化。去「世界线」推进几次，这里会汇总各处动静。</div>';

  return `${head}${stat}${worldDailyHtml()}
    <div class="thw-evo-pulsecols">
      <div class="thw-evo-pulsecol">
        <div class="thw-evo-sec-h"><span>${iconHtml('fa-calendar-days')} 世界大事 / 历法</span><button class="thw-evo-sec-add" data-evo-we-new type="button" title="手动添加一条世界级大事，加完可一键引到论坛让网友吃瓜">${iconHtml('fa-plus')} 添加大事</button></div>${weBody}
        <div class="thw-evo-sec-h" style="margin-top:14px">${iconHtml('fa-clock-rotate-left')} 最近动静</div>${feedBody}
      </div>
      <div class="thw-evo-pulsecol">
        <div class="thw-evo-sec-h"><span>${iconHtml('fa-book-bookmark')} 全世界大事记（编年史）</span>${chron.length ? `<button class="thw-evo-sec-add" data-evo-chron-clear type="button" title="清空全部大事记（保留演化对象与时间线）">${iconHtml('fa-broom')} 清空编年史</button>` : ''}</div>${chronBody}
        <div class="thw-evo-pulse-dangeract"><button class="th-btn th-btn-mini th-btn-danger" data-evo-clear-all type="button" title="清空全部演化数据：角色/世界线、时间线、订阅、世界大事、编年史、世界钟（设置偏好保留）">${iconHtml('fa-trash')} 清空全部演化数据</button></div>
      </div>
    </div>`;
}

// 世界早报：把最近的编年史大事聚合成一条「近日速览」（纯聚合、零额度），一眼掌握世界走向。
function worldDailyHtml(): string {
  const recent = getChronicle().slice(0, 6);
  if (!recent.length) return '';
  const items = recent.map(c => `<li><span class="thw-evo-daily-dot"></span>${esc(c.text)}${c.actorName ? ` <em>— ${esc(c.actorName)}</em>` : ''}</li>`).join('');
  const wt = worldTimeLabel();
  return `<div class="thw-evo-daily">
    <div class="thw-evo-daily-h">${iconHtml('fa-newspaper')} 世界早报${wt ? ' · ' + esc(wt) : ''}<small>你不在时，世界最近发生的大事</small></div>
    <ul class="thw-evo-daily-list">${items}</ul>
  </div>`;
}


// ==================== 世界书条目选择 sheet（复选，复用共享 wbPicker）====================
// EvoWbRef[] → 条目 key（与 wbPicker/buildInjectFromKeys 同口径）
export function refsToKeys(refs: EvoWbRef[]): string[] { return (refs || []).map(r => wbEntryKey(r.book, r.name)); }
// 选中的 key 列表 → EvoWbRef[]（按名在对应书里查 uid；查不到则 uid=-1，注入仍可按名兜底）
export async function keysToRefs(keys: string[]): Promise<EvoWbRef[]> {
  const out: EvoWbRef[] = [];
  const byBook: Record<string, string[]> = {};
  for (const k of keys) { const { book, entry } = parseWbEntryKey(k); if (!book || !entry) continue; (byBook[book] ||= []).push(entry); }
  for (const book of Object.keys(byBook)) {
    let list: { uid: number; name: string }[] = [];
    try { list = await loadEntriesCached(book); } catch (e) { void e; }
    for (const name of byBook[book]) {
      const hit = list.find(x => x.name === name);
      out.push({ book, uid: hit ? hit.uid : -1, name });
    }
  }
  return out;
}
export function renderWbPickSheetHtml(wbPickSel: string[]): string {
  return `<div class="th-evo-wbpick-host">
    <div class="th-evo-form-actions" style="margin-bottom:8px">
      <button class="th-evo-primary" data-evo-wbpick-done type="button">${iconHtml('fa-check')} 完成绑定</button>
    </div>
    ${wbPickerHtml(wbPickSel)}
  </div>`;
}

// ==================== 订阅组 新建/编辑 sheet ====================
export function renderSubSheetHtml(subId?: string): string {
  const cfg = getEvoConfig();
  const sub = subId ? getSubscriptions().find(s => s.id === subId) : undefined;
  const actors = getActors();
  const sel = new Set(sub?.actorIds || []);
  const checks = actors.map(a => `<label class="th-evo-subpick${sel.has(a.id) ? ' on' : ''}"><input type="checkbox" class="th-evo-sub-aid" value="${esc(a.id)}" ${sel.has(a.id) ? 'checked' : ''}>
    <span>${a.source === 'world' ? iconHtml('fa-earth-asia') : iconHtml('fa-user')} ${esc(a.name)}</span></label>`).join('');
  const mode = sub?.mode || cfg.defaultSubMode || 'packed';
  return `<div class="th-evo-form">
    <label class="th-evo-frow th-evo-frow-stack"><span>订阅组名称</span>
      <input type="text" class="th-evo-field th-evo-sub-name" value="${esc(sub?.name || '')}" placeholder="如：学园三人组 / 西街一带"></label>
    <div class="th-evo-frow th-evo-frow-stack"><span>组内对象（勾选要一起自动推演的）</span>
      <div class="th-evo-subpicks">${checks || '<span class="thw-evo-dim">还没有可选对象</span>'}</div></div>
    <label class="th-evo-frow th-evo-frow-stack"><span>正文每推进 N 楼自动推进一次（0=仅手动）</span>
      <input type="number" min="0" max="500" class="th-evo-field th-evo-sub-floors" value="${esc(String(sub?.everyFloors ?? 30))}"></label>
    <label class="th-evo-frow th-evo-frow-stack"><span>推演模式</span>
      <select class="th-evo-field th-evo-sub-mode">
        <option value="packed" ${mode === 'packed' ? 'selected' : ''}>拼推（一组共用一次 API，省调用）</option>
        <option value="fine" ${mode === 'fine' ? 'selected' : ''}>精推（逐个单独 API，质量优先）</option>
      </select></label>
    <label class="th-evo-frow th-evo-frow-stack"><span>每次自动推进的时间跨度</span>
      <input type="text" class="th-evo-field th-evo-sub-span" value="${esc(sub?.span || '约半天')}" placeholder="如：约半天 / 三天"></label>
    <div class="th-evo-form-actions"><button class="th-evo-primary" data-evo-sub-save type="button">${iconHtml('fa-check')} ${sub ? '保存订阅组' : '创建订阅组'}</button></div>
  </div>`;
}

// ==================== 世界大事 新建/编辑 sheet ====================
export function renderWorldEventSheetHtml(id: string | undefined, weDraft: any): string {
  const we = id ? getWorldEvents().find(w => w.id === id) : undefined;
  const draft = weDraft;
  const name = draft?.name ?? we?.name ?? '';
  const desc = draft?.desc ?? we?.desc ?? '';
  const kind = (draft?.kind || we?.kind || 'progress') as EvoEventKind;
  const stages = EVENT_STAGES[kind];
  const stage = Math.min(stages.length - 1, draft?.stage ?? we?.stage ?? 0);
  const kindOpts = ([['progress', '进展型（筹备→执行→关键→已完成）'], ['conflict', '冲突型（萌芽→发酵→逼近→已爆发）'], ['festive', '节庆三态（预热→当天→余韵）'], ['relationship', '关系链（暧昧→试探→捅破→尘埃落定）'], ['mystery', '悬念线（伏笔→线索浮现→逼近真相→揭晓）']] as const)
    .map(([k, lbl]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${lbl}</option>`).join('');
  const stageBar = `<div class="thw-evo-stagebar">${stages.map((sName, i) => `<span class="thw-evo-stagepip${i === stage ? ' on' : ''}${i < stage ? ' done' : ''}">${esc(sName)}</span>`).join('<i class="thw-evo-stagesep"></i>')}</div>`;
  const stageOpts = stages.map((sName, i) => `<option value="${i}" ${i === stage ? 'selected' : ''}>${esc(sName)}</option>`).join('');
  return `<div class="th-evo-form">
    <label class="th-evo-frow th-evo-frow-stack"><span>大事/活动名</span>
      <input type="text" class="th-evo-field th-evo-we-name" value="${esc(name)}" placeholder="如：学园祭 / 总选举 / 上元灯会"></label>
    <label class="th-evo-frow th-evo-frow-stack"><span>事件类型（决定阶段链）</span>
      <select class="th-evo-field th-evo-we-kind">${kindOpts}</select></label>
    <label class="th-evo-frow th-evo-frow-stack"><span>当前阶段</span>
      <select class="th-evo-field th-evo-we-stage">${stageOpts}</select></label>
    ${stageBar}
    <label class="th-evo-frow th-evo-frow-stack"><span>一句话描述</span>
      <textarea class="th-evo-field th-evo-we-desc" rows="2" placeholder="这件大事现在的状况…">${esc(desc)}</textarea></label>
    <div class="th-evo-form-actions">${id ? `<button class="th-evo-chip" data-evo-we-adv="${esc(id)}" type="button">${iconHtml('fa-forward-step')} 推进到下一阶段</button>` : ''}<button class="th-evo-primary" data-evo-we-save type="button">${iconHtml('fa-check')} 保存</button></div>
  </div>`;
}


export function renderClockSheetHtml(): string {
  const c = getWorldClock();
  const isFrostMoon = getActiveWorldPackId() === 'frost_moon';
  const win = isFrostMoon ? festivalsInWindow(c.month, c.day, 30) : { today: [], windowed: [] };
  const todayLine = win.today.length ? win.today.map(f => `${f.title}（${f.category}）`).join('、') : '寻常的一天';
  const nearLine = win.windowed.slice(0, 6).map(w => `${numToCn(w.month)}月${numToCn(w.day)} ${esc(w.title)}<em>${w.offset > 0 ? '还有' + w.offset + '天' : Math.abs(w.offset) + '天前'}</em>`).join('');
  const subParts = [esc(seasonOf(c.month)) + '季', isFrostMoon ? esc(semesterOf(c.month)) : '', esc(DAY_PHASE_LABEL[dayPhaseOf(c.hour)])].filter(Boolean).join(' · ');
  return `<div class="th-evo-form thw-evo-clocksheet">
    <div class="thw-evo-clockface">
      <div class="thw-evo-clockface-time">${esc(formatWorldClock(c))}</div>
      <div class="thw-evo-clockface-sub">${subParts}</div>
      ${isFrostMoon ? `<div class="thw-evo-clockface-fest">${iconHtml('fa-star')} 今天：${esc(todayLine)}</div>` : ''}
    </div>

    <div class="th-evo-set-sec"><div class="th-evo-set-sec-h">${iconHtml('fa-forward')} 手动拨钟</div>
      <div class="thw-evo-clock-quick">
        <button class="th-evo-chip" data-evo-clk="+1h" type="button">+1小时</button>
        <button class="th-evo-chip" data-evo-clk="+halfday" type="button">+半日</button>
        <button class="th-evo-chip" data-evo-clk="+1d" type="button">+1日</button>
        <button class="th-evo-chip" data-evo-clk="nextmorning" type="button">到次日清晨</button>
      </div>
    </div>

    <div class="th-evo-set-sec"><div class="th-evo-set-sec-h">${iconHtml('fa-pen')} 精确设定（起点/校准）</div>
      <div class="thw-evo-clock-grid">
        <label class="th-evo-frow th-evo-frow-stack"><span>纪元</span><input type="text" class="th-evo-field th-evo-clk-era" value="${esc(c.era)}" placeholder="如：景元（可空）"></label>
        <label class="th-evo-frow th-evo-frow-stack"><span>年</span><input type="number" min="1" class="th-evo-field th-evo-clk-year" value="${c.year}"></label>
        <label class="th-evo-frow th-evo-frow-stack"><span>月</span><input type="number" min="1" max="12" class="th-evo-field th-evo-clk-month" value="${c.month}"></label>
        <label class="th-evo-frow th-evo-frow-stack"><span>日</span><input type="number" min="1" max="31" class="th-evo-field th-evo-clk-day" value="${c.day}"></label>
        <label class="th-evo-frow th-evo-frow-stack"><span>时</span><input type="number" min="0" max="23" class="th-evo-field th-evo-clk-hour" value="${c.hour}"></label>
        <label class="th-evo-frow th-evo-frow-stack"><span>分</span><input type="number" min="0" max="59" class="th-evo-field th-evo-clk-min" value="${c.minute}"></label>
      </div>
      <div class="th-evo-form-actions"><button class="th-evo-primary" data-evo-clk-set type="button">${iconHtml('fa-check')} 设为此刻（作为世界起点/校准）</button></div>
    </div>

    <div class="th-evo-set-sec"><div class="th-evo-set-sec-h">${iconHtml('fa-wand-magic-sparkles')} 自动授时</div>
      <label class="th-evo-switch-row"><span>从剧情自动读日期<small>推演时借正文里「X月X日/X时」线索回填</small></span>
        <input type="checkbox" class="th-evo-clk-autoread" ${c.autoReadFloor ? 'checked' : ''}></label>
      <label class="th-evo-switch-row"><span>随推演自动前进<small>每推演一轮前进设定的分钟数</small></span>
        <input type="checkbox" class="th-evo-clk-auto" ${c.autoAdvance ? 'checked' : ''}></label>
      <label class="th-evo-frow th-evo-frow-stack"><span>每轮前进分钟数</span><input type="number" min="0" class="th-evo-field th-evo-clk-perround" value="${c.perRoundMinutes}"></label>
      <label class="th-evo-switch-row"><span>「今天是什么日子」注入正文<small>让角色主动提及当天节令/临近活动</small></span>
        <input type="checkbox" class="th-evo-clk-injdate" ${c.injectDate ? 'checked' : ''}></label>
      <div class="th-evo-form-actions"><button class="th-evo-chip" data-evo-clk-readnow type="button">${iconHtml('fa-book-open')} 立即从正文读一次</button>
        <button class="th-evo-primary" data-evo-clk-saveauto type="button">${iconHtml('fa-check')} 保存授时设置</button></div>
    </div>

    <div class="th-evo-set-sec"><div class="th-evo-set-sec-h">${iconHtml('fa-calendar-plus')} 节日历</div>
      <div class="th-evo-set-hint">把本卡内置节日表（134 条）按当前年份铺入「日历」app，与世界钟共享同一份节日数据源。</div>
      <div class="th-evo-form-actions"><button class="th-evo-chip" data-evo-clk-seedcal type="button">${iconHtml('fa-calendar-plus')} 一键铺入本卡节日历</button></div>
    </div>

    ${nearLine ? `<div class="th-evo-set-sec"><div class="th-evo-set-sec-h">${iconHtml('fa-calendar-days')} 临近节日（±30天窗口）</div>
      <div class="thw-evo-clock-near">${nearLine}</div></div>` : ''}
  </div>`;
}


// ==================== 详情视图：单角色时间线（含目标/关系 inspector）====================
export function renderEvoDetailHtml(actorId: string, busy: boolean): string {
  _busy = busy;
  const a = getActor(actorId);
  if (!a) return backHead('对象不存在');
  const isWorld = a.source === 'world';
  const head = `<div class="thw-evo-dhead">
    <button class="thw-evo-back" data-evo-back type="button">${iconHtml('fa-arrow-left')}</button>
    ${isWorld ? `<span class="thw-evo-av world">${iconHtml('fa-globe')}</span>` : avatarChip(a.name)}
    <span class="thw-evo-dtitle">${esc(a.name)}${isWorld && a.dimension ? ` · ${esc(a.dimension)}` : ''}</span>
    <span class="thw-evo-dops">
      <button class="thw-evo-mini" data-evo-pin type="button" title="${a.pinned ? '取消置顶' : '置顶'}">${iconHtml('fa-thumbtack')}</button>
      <button class="thw-evo-mini" data-evo-lock="${esc(a.id)}" type="button" title="${isEvolutionLocked(a.id) ? '解除推进锁定' : '锁定推进'}" aria-pressed="${isEvolutionLocked(a.id)}">${iconHtml(isEvolutionLocked(a.id) ? 'fa-lock' : 'fa-lock-open')}</button>
      <button class="thw-evo-mini ghost" data-evo-charcfg type="button" title="配置">${iconHtml('fa-id-card')}</button>
      <button class="thw-evo-mini danger" data-evo-actor-del type="button" title="删除对象">${iconHtml('fa-trash')}</button>
    </span>
  </div>`;

  // 推进条：精推 + 回流档切换
  const reflow = a.reflowDefault || 'background';
  const rfBtns = (['background', 'rumor', 'intrude'] as EvoReflow[]).map(r =>
    `<button class="thw-evo-rfbtn${reflow === r ? ' on' : ''}" data-evo-reflow="${r}" type="button" title="新演化默认回流档">${REFLOW_LABEL[r]}</button>`).join('');
  const advanceBar = `<div class="thw-evo-dbar">
    <button class="thw-evo-btn thw-evo-btn-primary" data-evo-advance type="button" ${_busy || isEvolutionLocked(a.id) ? 'disabled' : ''}>${iconHtml('fa-forward')} ${isEvolutionLocked(a.id) ? '已锁定推进' : _busy ? '推演中…' : '推进演化'}</button>
    <span class="thw-evo-rfgroup" title="回流档：这条线的新演化默认怎样回流到正文">${iconHtml('fa-arrows-turn-to-dots')} 回流 ${rfBtns}</span>
  </div>`;

  // inspector：人设 + 目标 + 关系网
  const cfgInfo: string[] = [];
  if (a.worldbookRefs?.length) cfgInfo.push(`${iconHtml('fa-book')} 专属设定 ${a.worldbookRefs.length} 条`);
  if (a.extraNote) cfgInfo.push(`${iconHtml('fa-note-sticky')} 额外约束`);
  const personaCard = `<div class="thw-evo-ins-card"><div class="thw-evo-ins-h">${iconHtml('fa-id-card')} ${isWorld ? '世界线设定' : '人设'}</div>
    <div class="thw-evo-ins-b">${a.persona ? esc(a.persona.slice(0, 200)) : '<span class="thw-evo-dim">（未填设定，可在「配置」里补）</span>'}${cfgInfo.length ? `<div class="thw-evo-ins-tags">${cfgInfo.join('　')}</div>` : ''}</div></div>`;
  const goals = (a.goals || []).filter(g => !g.resolved);
  // 世界背景线不写「ta 此刻惦记的事」（那是角色私事），改展示这条线酝酿中的大事/伏笔。
  let goalsCard: string;
  if (isWorld) {
    const brewing = getWorldEvents().filter(w => w.phase !== '落幕').slice(0, 6);
    const recentRumors = a.timeline.slice().reverse().map(e => e.rumor).filter(Boolean).slice(0, 4) as string[];
    const brewBody = brewing.map(w => `<div class="thw-evo-igoal"><span>${esc(w.name)}</span><em>${esc(w.phase)}</em></div>`).join('')
      + recentRumors.map(r => `<div class="thw-evo-igoal">${iconHtml('fa-comment-dots')} <span>${esc(r)}</span></div>`).join('');
    goalsCard = brewBody ? `<div class="thw-evo-ins-card"><div class="thw-evo-ins-h">${iconHtml('fa-flag')} 这条线在酝酿的大事</div>
      <div class="thw-evo-ins-b">${brewBody}</div></div>` : '';
  } else {
    const hideSecret = getWStateConfig().spoilerFree !== false;
    goalsCard = `<div class="thw-evo-ins-card"><div class="thw-evo-ins-h" style="display:flex;justify-content:space-between;align-items:center"><span>${iconHtml('fa-bullseye')} ta 此刻惦记的事</span><button class="th-ws-iop" data-evo-goal-add="${esc(a.id)}" type="button" title="手工添加目标">${iconHtml('fa-plus')}</button></div>
    <div class="thw-evo-ins-b">${goals.length ? goals.map(g => `<div class="thw-evo-igoal" style="display:flex;align-items:center;gap:5px">${g.secret ? iconHtml('fa-lock') + ' ' : ''}<span style="flex:1">${esc(g.secret && hideSecret ? '（私密盘算·防剧透模式已隐去）' : g.text)}</span><em>${esc(GOAL_STAGES[g.stage] || '')}</em><button class="th-ws-iop" data-evo-goal-done="${esc(a.id)}:${esc(g.id)}" type="button" title="标记了结">${iconHtml('fa-check')}</button><button class="th-ws-iop th-ws-iop-del" data-evo-goal-del="${esc(a.id)}:${esc(g.id)}" type="button" title="删除">${iconHtml('fa-xmark')}</button></div>`).join('') : '<span class="thw-evo-dim">暂无目标，点右上角 + 可手工添加</span>'}</div></div>`;
  }
  const rels = a.relations || [];
  const relCard = `<div class="thw-evo-ins-card"><div class="thw-evo-ins-h" style="display:flex;justify-content:space-between;align-items:center"><span>${iconHtml('fa-link')} 关系网</span><button class="th-ws-iop" data-evo-rel-add="${esc(a.id)}" type="button" title="手工添加关系">${iconHtml('fa-plus')}</button></div>
    <div class="thw-evo-ins-b">${rels.length ? rels.map(r => `<div class="thw-evo-irel" style="display:flex;align-items:center;gap:5px"><span style="flex:1"><b>${esc(r.to)}</b>：${esc(r.tie)}</span><button class="th-ws-iop th-ws-iop-del" data-evo-rel-del="${esc(a.id)}:${esc(r.to)}" type="button" title="删除">${iconHtml('fa-xmark')}</button></div>`).join('') : '<span class="thw-evo-dim">暂无关系记录</span>'}</div></div>`;
  // 成长轴：角色线专属的长期变化里程碑（新→旧），世界背景线不展示
  const growth = (!isWorld && a.growth?.length) ? a.growth.slice().reverse() : [];
  const growthCard = !isWorld ? `<div class="thw-evo-ins-card"><div class="thw-evo-ins-h" style="display:flex;justify-content:space-between;align-items:center"><span>${iconHtml('fa-seedling')} 成长轴</span><button class="th-ws-iop" data-evo-growth-add="${esc(a.id)}" type="button" title="手工记录长期成长">${iconHtml('fa-plus')}</button></div>
    <div class="thw-evo-ins-b">${growth.length ? growth.slice(0, 12).map(g => {
      const gk = Object.prototype.hasOwnProperty.call(GROWTH_KIND_LABEL, g.kind) ? g.kind : 'growth';
      return `<div class="thw-evo-igrowth" style="display:flex;align-items:center;gap:5px"><span class="thw-evo-gk thw-evo-gk-${esc(gk)}">${esc(GROWTH_KIND_LABEL[g.kind] || '成长')}</span><span style="flex:1">${esc(g.text)}</span>${g.worldTime ? `<em>${esc(g.worldTime)}</em>` : ''}<button class="th-ws-iop th-ws-iop-del" data-evo-growth-del="${esc(a.id)}:${esc(g.id || String(g.ts))}" type="button" title="删除">${iconHtml('fa-xmark')}</button></div>`;
    }).join('') : '<span class="thw-evo-dim">暂无长期成长记录</span>'}</div></div>` : '';

  const timeline = a.timeline.length
    ? a.timeline.slice().reverse().map(e => entryCardHtml(e)).join('')
    : `<div class="thw-evo-empty-s" style="padding:24px;text-align:center">还没有演化。点「推进演化」让 ${esc(a.name)} 动起来。</div>`;

  return `${head}${advanceBar}
    <div class="thw-evo-dbody">
      <div class="thw-evo-timeline thw-evo-tl-v2">${timeline}</div>
      <div class="thw-evo-inspector">${personaCard}${goalsCard}${growthCard}${relCard}</div>
    </div>`;
}

function entryCardHtml(e: EvoEntry): string {
  const events = e.events && e.events.length
    ? `<ul class="thw-evo-events">${e.events.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const mood = e.mood ? `<div class="thw-evo-emood">${iconHtml('fa-face-smile')} ${esc(e.mood)}</div>` : '';
  const collided = e.collided && e.collided.length ? `<div class="thw-evo-ecollide">${iconHtml('fa-people-arrows')} 交集：${e.collided.map(c => esc(c)).join('、')}</div>` : '';
  const rumor = e.rumor ? `<div class="thw-evo-erumor">${iconHtml('fa-comment-dots')} 风声：${esc(e.rumor)}</div>` : '';
  const erf = e.reflow === 'intrude' || e.reflow === 'rumor' ? e.reflow : '';
  const rf = erf ? `<span class="thw-evo-etag thw-evo-rf-${erf}">${esc(REFLOW_LABEL[erf])}</span>` : '';
  return `<div class="thw-evo-entry" data-evo-entry="${esc(e.id)}">
    <div class="thw-evo-entry-top">
      <span class="thw-evo-entry-when">${e.worldTime ? esc(e.worldTime) + ' · ' : ''}${e.span ? esc(e.span) : timeLabel(e.ts)} ${rf}</span>
      <span class="thw-evo-entry-ops">
        <button data-evo-entry-theater="${esc(e.id)}" title="以这段经历开一段平行小剧场番外">${iconHtml('fa-book-open')}</button>
        <button data-evo-entry-copy="${esc(e.id)}" title="复制这段演化文本">${iconHtml('fa-copy')}</button>
        <button data-evo-entry-backfeed="${esc(e.id)}" title="将这段演化带回主聊（遵循注入台默认去向）">${iconHtml('fa-paper-plane')}</button>
        <button data-evo-entry-wx="${esc(e.id)}" title="生成一条 ta 发来的微信（想找你）">${iconHtml('fa-comment-dots')}</button>
        <button data-evo-entry-edit="${esc(e.id)}" title="编辑">${iconHtml('fa-pen')}</button>
        <button data-evo-entry-del="${esc(e.id)}" title="删除">${iconHtml('fa-xmark')}</button>
      </span>
    </div>
    ${mood}
    <div class="thw-evo-entry-sum">${esc(e.summary)}</div>
    ${events}${collided}${rumor}
  </div>`;
}

function backHead(title: string): string {
  return `<div class="thw-evo-dhead"><button class="thw-evo-back" data-evo-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-evo-dtitle">${esc(title)}</span></div>`;
}


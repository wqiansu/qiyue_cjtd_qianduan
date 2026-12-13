// ============================================================================
// evolution-hub-ui.ts — 仿真中枢一体化总控条、防误触脉搏入口与生成结果明细面板
// 把「世界脉搏」「全网联动」「统一归来简报」「快照回滚」统一收束到世界演化内部：
//   1. 桌面不再保留易误触的一键直发按钮；
//   2. 点击「世界脉搏」或「全网联动」先弹清晰范围确认窗（列出涉及对象与当前模型）；
//   3. 完成后在总控条下方直接展开「本次生成明细」，让玩家一眼看清所有产出内容。
// ============================================================================
import { esc } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import { thToast, thConfirm, thPrompt } from '../../lib/world/ui-kit';
import {
  getActors, getChronicle,
  addActorGoalManual, toggleActorGoalResolved, deleteActorGoal,
  addActorRelationManual, deleteActorRelation,
  addActorGrowthManual, deleteActorGrowth,
} from '../../lib/world/evolution-store';
import { getWorldState, hasWorldState, getWStateConfig, saveWStateConfig } from '../../lib/world/world-state-store';
import { buildWorldStateSummary } from '../../lib/world/world-state-prompts';
import { getPlaces } from '../../lib/world/place-store';
import { getActiveLedgerEntries, formatLedgerTimeHint, LEDGER_KIND_LABEL } from '../../lib/world/world-ledger-store';
import {
  getPulseConfig,
  savePulseConfig,
  runWorldPulse,
  runSocialPulse,
  isPulseBusy,
  getLastPulseReport,
  clearPulseReports,
  type PulseRunReport,
} from '../../lib/world/world-pulse';
import { listEvolutionSnapshots, restoreEvolutionSnapshot, evolutionChatId, type EvolutionCommitStatus } from '../../lib/world/evolution-snapshot';
import { readUnifiedWorldTime } from '../../lib/world/world-clock';
import { addToStash } from '../../lib/world/inject-plan';
import { resolveWorldApiConfig } from '../../lib/world/world-api';

let _reportExpanded = false;
let _hubBusy = false;

function currentChatSnapshots() {
  const cid = evolutionChatId();
  const all = listEvolutionSnapshots();
  return cid ? all.filter(s => s.chatId === cid) : all;
}

function rollbackStatusMessage(status: EvolutionCommitStatus): string {
  if (status === 'committed') return '已回滚到推进前状态';
  if (status === 'conflict') return '快照回滚受阻：聊天已切换、角色被锁定或状态已变动';
  if (status === 'blocked') return '快照回滚失败且无法自动恢复原状，请检查存储状态';
  return '快照回滚失败：写入校验未通过';
}

/** 零消耗汇总「角色线 + 世界态 + 地点动态 + 编年史」为一份统一归来简报 */
export function buildConsolidatedReturnBrief(): string {
  const clk = readUnifiedWorldTime();
  const actors = getActors();
  const places = getPlaces();
  const chronicle = getChronicle().slice(0, 6);
  const lines: string[] = [`【世界统一归来简报 · ${clk.date} ${clk.time}（${clk.phaseLabel}）】`];

  if (hasWorldState()) {
    const wsSummary = (buildWorldStateSummary(getWorldState(), getWStateConfig().hiddenDims) || '').trim();
    if (wsSummary) lines.push('一、世界大势\n' + wsSummary.slice(0, 360));
  }

  const actorBits = actors
    .filter(a => a.timeline.length > 0)
    .slice(0, 6)
    .map(a => {
      const last = a.timeline[a.timeline.length - 1];
      return `- ${a.name}：${(last.summary || '').slice(0, 90)}${last.rumor ? `（风声：${last.rumor.slice(0, 40)}）` : ''}`;
    });
  if (actorBits.length) lines.push('二、离场角色动向\n' + actorBits.join('\n'));

  const placeBits = places
    .filter(p => p.busy || p.mood)
    .slice(0, 5)
    .map(p => `- ${p.name}：${[p.busy, p.mood].filter(Boolean).join(' · ').slice(0, 80)}`);
  if (placeBits.length) lines.push('三、地点近况\n' + placeBits.join('\n'));

  const ledgerActive = getActiveLedgerEntries().slice(0, 6);
  if (ledgerActive.length) {
    lines.push('四、活跃时间暗账\n' + ledgerActive.map(e => `- [${LEDGER_KIND_LABEL[e.kind]}] ${e.title}（${formatLedgerTimeHint(e)}）：${e.statusText}`).join('\n'));
  }

  if (chronicle.length) {
    lines.push('五、近期编年史\n' + chronicle.map(c => `- ${c.worldTime ? `[${c.worldTime}] ` : ''}${c.text}`).join('\n'));
  }

  return lines.length > 1 ? lines.join('\n\n') : '';
}

function reportToPlainText(rep: PulseRunReport): string {
  const title = rep.kind === 'world' ? '世界脉搏推进明细' : '全网联动同步明细';
  const lines: string[] = [`【${title} · ${new Date(rep.at).toLocaleTimeString()}】${rep.summaryLine}`];
  if (rep.clockAfter) lines.push(`推进后世界时间：${rep.clockAfter}`);
  if (rep.worldDigest) lines.push(`世界大势：${rep.worldDigest}`);
  if (rep.actorUpdates?.length) {
    lines.push('角色动态：\n' + rep.actorUpdates.map(a => `- ${a.name}${a.mood ? `（${a.mood}）` : ''}：${a.summary}${a.rumor ? `｜风声：${a.rumor}` : ''}`).join('\n'));
  }
  if (rep.placeUpdates?.length) {
    lines.push('地点近况：\n' + rep.placeUpdates.map(p => `- ${p.name}：${p.busy || ''}${p.mood ? `（${p.mood}）` : ''}${p.traces ? `｜留痕：${p.traces}` : ''}`).join('\n'));
  }
  if (rep.socialItems?.length) {
    lines.push('跨端产出：\n' + rep.socialItems.map(s => `- [${s.app}] ${s.title}：${s.preview}`).join('\n'));
  }
  return lines.join('\n\n');
}

function pulseReportHtml(rep: PulseRunReport | null): string {
  if (!rep) return '';
  const kindLbl = rep.kind === 'world' ? '世界脉搏' : '全网联动';
  const sec = (rep.elapsedMs / 1000).toFixed(1);
  const timeStr = new Date(rep.at).toLocaleTimeString();
  const stateCls = rep.ok ? 'is-ok' : 'is-err';

  if (!_reportExpanded) {
    return `<div class="thw-evo-report is-collapsed ${stateCls}" data-evo-hub-report>
      <span class="thw-evo-report-title">${iconHtml(rep.ok ? 'fa-circle-check' : 'fa-circle-xmark')} 最近${kindLbl}（${timeStr} · ${sec}s）：${esc(rep.summaryLine)}</span>
      <button class="thw-btn thw-btn-mini" data-evo-hub-report-toggle type="button">展开明细</button>
    </div>`;
  }

  const blocks: string[] = [];
  if (rep.error) {
    blocks.push(`<div class="thw-evo-report-err">错误原因：${esc(rep.error)}</div>`);
  }
  if (rep.worldDigest) {
    blocks.push(`<div class="thw-evo-report-digest"><b>世界大势</b><span>${esc(rep.worldDigest)}</span></div>`);
  }
  if (rep.actorUpdates?.length) {
    blocks.push(`<div class="thw-evo-report-sec">
      <div class="thw-evo-report-sec-hd">角色线更新 <em>${rep.actorUpdates.length}</em></div>
      <div class="thw-evo-report-grid">${rep.actorUpdates.map(a => `<div class="thw-evo-report-item">
        <div class="thw-evo-report-item-hd"><b>${esc(a.name)}</b>${a.mood ? `<span class="thw-badge">${esc(a.mood)}</span>` : ''}${a.eventsCount ? `<span class="thw-badge">${a.eventsCount}件事件</span>` : ''}</div>
        <div class="thw-evo-report-item-body">${esc(a.summary)}</div>
        ${a.rumor ? `<div class="thw-evo-report-item-sub">风声：${esc(a.rumor)}</div>` : ''}
      </div>`).join('')}</div>
    </div>`);
  }
  if (rep.placeUpdates?.length) {
    blocks.push(`<div class="thw-evo-report-sec">
      <div class="thw-evo-report-sec-hd">地点近况更新 <em>${rep.placeUpdates.length}</em></div>
      <div class="thw-evo-report-grid">${rep.placeUpdates.map(p => `<div class="thw-evo-report-item">
        <div class="thw-evo-report-item-hd"><b>${esc(p.name)}</b>${p.mood ? `<span class="thw-badge">${esc(p.mood)}</span>` : ''}</div>
        <div class="thw-evo-report-item-body">${esc(p.busy || '')}${p.traces ? `（留痕：${esc(p.traces)}）` : ''}</div>
      </div>`).join('')}</div>
    </div>`);
  }
  if (rep.socialItems?.length) {
    blocks.push(`<div class="thw-evo-report-sec">
      <div class="thw-evo-report-sec-hd">跨应用生成明细 <em>${rep.socialItems.length}</em></div>
      <div class="thw-evo-report-grid">${rep.socialItems.map(s => `<div class="thw-evo-report-item">
        <div class="thw-evo-report-item-hd"><span class="thw-badge">${esc(s.app)}</span><b>${esc(s.title)}</b></div>
        <div class="thw-evo-report-item-body">${esc(s.preview)}</div>
      </div>`).join('')}</div>
    </div>`);
  }

  return `<div class="thw-evo-report ${stateCls}" data-evo-hub-report>
    <div class="thw-evo-report-head">
      <div class="thw-evo-report-title">
        ${iconHtml(rep.ok ? 'fa-circle-check' : 'fa-circle-xmark')} 本次${kindLbl}结果（${timeStr} · ${sec}s）：${esc(rep.summaryLine)}${rep.clockAfter ? ` · 时钟→${esc(rep.clockAfter)}` : ''}
      </div>
      <div class="thw-evo-report-ops">
        ${rep.ok ? `<button class="thw-btn thw-btn-mini" data-evo-hub-report-backfeed type="button" title="把本次推进明细带回主聊">${iconHtml('fa-paper-plane')} 带回主聊</button>` : ''}
        <button class="thw-btn thw-btn-mini" data-evo-hub-report-toggle type="button">收起</button>
        <button class="thw-btn thw-btn-mini" data-evo-hub-report-clear type="button" title="清除本条明细记录">${iconHtml('fa-xmark')}</button>
      </div>
    </div>
    ${blocks.join('')}
  </div>`;
}

/** 渲染世界演化单行导演台（保持紧凑、高可读与全套防误触脉搏/快照契约） */
export function evoHubBarHtml(): string {
  const actorN = getActors().length;
  const ws = hasWorldState() ? getWorldState() : null;
  const pCfg = getPulseConfig();
  const busy = isPulseBusy() || _hubBusy;
  const snaps = currentChatSnapshots();
  const modeLabel = pCfg.bgAutoMode === 'granular' ? '精细分模块' : '聚合脉搏';
  const spoilerFree = getWStateConfig().spoilerFree !== false;
  const lastRep = getLastPulseReport();

  return `<div class="thw-evo-hub thw-evo-director" data-evo-hub>
    <div class="thw-evo-hub-row">
      <div class="thw-evo-hub-stats">
        <b class="thw-evo-hub-brand">${iconHtml('fa-compass')} 世界导演台</b>
        <span class="thw-evo-hub-chip"><b>${ws ? `第 ${ws.round || 1} 轮` : '未开局'}</b> · ${actorN} 位暗线</span>
        <button class="thw-evo-hub-chip thw-evo-hub-modebtn${spoilerFree ? '' : ' is-god'}" data-evo-hub-toggle-spoiler type="button" title="${spoilerFree ? '当前为防剧透视角（隐秘暗线与黑箱仅显示计数）；点击切换上帝视角查看全部幕后真相' : '当前为上帝视角（展示全部隐秘暗线与黑箱）；点击切回防剧透视角'}">${iconHtml(spoilerFree ? 'fa-lock' : 'fa-eye')} <b>${spoilerFree ? '防剧透视角' : '上帝视角'}</b></button>
        <button class="thw-evo-hub-chip thw-evo-hub-modebtn" data-evo-hub-toggle-bgmode type="button" title="点击切换后台自动推进模式（省额度聚合脉搏 ↔ 精细分模块）">${iconHtml('fa-repeat')} ${modeLabel}</button>
      </div>
      <div class="thw-evo-hub-acts">
        <button class="thw-btn-primary thw-btn-mini thw-evo-hub-pulsebtn" data-evo-hub-pulse type="button" ${busy ? 'disabled' : ''} title="点击后先确认范围，再以 1 次 API 推进世界态/角色线/地点并展示详细生成结果">${iconHtml(busy ? 'fa-spinner' : 'fa-bolt')} 推进世界</button>
        <button class="thw-btn thw-btn-mini thw-evo-hub-socialbtn" data-evo-hub-social type="button" ${busy ? 'disabled' : ''} title="点击后先确认联动平台，再以 1 次 API 同步刷新论坛/微信/日记/日历并展示明细">${iconHtml('fa-satellite-dish')} 全网联动</button>
        <button class="thw-btn thw-btn-mini" data-evo-hub-brief type="button" title="零消耗汇总角色/世界态/地点/编年史，并一键带回主聊">${iconHtml('fa-newspaper')} 归来简报</button>
        ${snaps.length ? `<button class="thw-btn thw-btn-mini" data-evo-hub-rollback type="button" title="恢复最近一次推进前快照">${iconHtml('fa-rotate-left')} 快照(${snaps.length})</button>` : ''}
      </div>
    </div>
    ${pulseReportHtml(lastRep)}
  </div>`;
}

const SOCIAL_APP_NAME: Record<string, string> = {
  forum: '世界论坛',
  wechat: '微信/朋友圈',
  red: '小红书',
  bili: 'B站',
  diary: '角色日记',
  cal: '日历日程',
};

export async function handleEvoHubClick(
  t: HTMLElement,
  onRefresh: () => void,
  onOpenBrief?: () => void,
  opts?: { isExternalBusy?: () => boolean; onAfterRollback?: () => void },
): Promise<boolean> {
  const anyBusy = () => isPulseBusy() || _hubBusy || !!opts?.isExternalBusy?.();
  if (t.closest('[data-evo-hub-toggle-bgmode]')) {
    const cur = getPulseConfig().bgAutoMode || 'pulse';
    const next = cur === 'pulse' ? 'granular' : 'pulse';
    savePulseConfig({ bgAutoMode: next });
    thToast(next === 'pulse' ? '已切为「省额度聚合脉搏」模式（后台由统一脉搏接管）' : '已切为「精细分模块」模式（后台按订阅组与世界态各自节拍运行）', 'success');
    onRefresh();
    return true;
  }
  if (t.closest('[data-evo-hub-toggle-spoiler]')) {
    const cur = getWStateConfig().spoilerFree !== false;
    saveWStateConfig({ spoilerFree: !cur });
    thToast(!cur ? '已开启防剧透视角（隐秘暗线与私密记录自动遮蔽）' : '已切为上帝视角（显示全部幕后暗线与私密记录）', 'info');
    onRefresh();
    return true;
  }
  if (t.closest('[data-evo-hub-report-toggle]')) {
    _reportExpanded = !_reportExpanded;
    onRefresh();
    return true;
  }
  if (t.closest('[data-evo-hub-report-clear]')) {
    clearPulseReports();
    onRefresh();
    return true;
  }
  if (t.closest('[data-evo-hub-report-backfeed]')) {
    const rep = getLastPulseReport();
    if (!rep) return true;
    const body = reportToPlainText(rep);
    addToStash('evolution', rep.kind === 'world' ? '世界脉搏推进明细' : '全网联动同步明细', body);
    thToast('已将本次推进明细带回主聊（遵循注入台默认去向）', 'success');
    return true;
  }
  if (t.closest('[data-evo-hub-pulse]')) {
    if (anyBusy()) { thToast('仿真推进中，请稍候', 'warn'); return true; }
    const pCfg = getPulseConfig();
    const apiCfg = resolveWorldApiConfig(pCfg.aiPresetName || undefined, 'world.pulse');
    const actorN = getActors().filter(a => a.source !== 'world').length;
    const placeN = getPlaces().length;
    const modelLbl = apiCfg.configured ? `${apiCfg.usedPresetName || '活动预设'}（${apiCfg.custom_api?.model || '默认模型'}）` : '未配置 API';
    const okConfirm = await thConfirm({
      title: '确认执行「世界脉搏」？',
      message: `本次将消耗 1 次独立 API 调用，原子推进：\n• 世界态大势 + 时钟推进\n• 订阅/置顶角色线（当前共 ${actorN} 条，最多取 4 条）\n• 地点近况（当前共 ${placeN} 处，最多取 6 处）与公开微信涟漪\n• 使用接口：${modelLbl}\n\n推进前会自动拍快照，完成后会在此处直接展示完整生成明细，随时可一键回滚。`,
      confirmText: '确认推进',
    });
    if (!okConfirm || anyBusy()) return true;
    _reportExpanded = true;
    _hubBusy = true;
    onRefresh();
    thToast('正在执行世界脉搏（1 次 API）…', 'info');
    try {
      const ok = await runWorldPulse({ silent: false });
      if (!ok) thToast('推进未完成，请展开下方明细检查原因或 API 配置', 'warn');
    } catch (e) {
      thToast(`推进失败：${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      _hubBusy = false;
      onRefresh();
    }
    return true;
  }
  if (t.closest('[data-evo-hub-social]')) {
    if (anyBusy()) { thToast('仿真推进中，请稍候', 'warn'); return true; }
    const pCfg = getPulseConfig();
    const apiCfg = resolveWorldApiConfig(pCfg.aiPresetName || undefined, 'social.pulse');
    const appsLbl = (pCfg.enabledSocialApps || []).map(id => SOCIAL_APP_NAME[id] || id).join(' / ') || '未勾选';
    const modelLbl = apiCfg.configured ? `${apiCfg.usedPresetName || '活动预设'}（${apiCfg.custom_api?.model || '默认模型'}）` : '未配置 API';
    const okConfirm = await thConfirm({
      title: '确认执行「全网联动」？',
      message: `本次将消耗 1 次独立 API 调用，同步生成以下平台动态：\n• 联动范围：${appsLbl}\n• 使用接口：${modelLbl}\n\n完成后会在此处直接列出每条新帖、热搜、消息、日记与日程明细。`,
      confirmText: '确认刷新',
    });
    if (!okConfirm || anyBusy()) return true;
    _reportExpanded = true;
    _hubBusy = true;
    onRefresh();
    thToast('正在执行全网联动（1 次 API）…', 'info');
    try {
      const ok = await runSocialPulse({ silent: false });
      if (!ok) thToast('全网联动未完成，请展开下方明细检查原因或 API 配置', 'warn');
    } catch (e) {
      thToast(`刷新失败：${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      _hubBusy = false;
      onRefresh();
    }
    return true;
  }
  if (t.closest('[data-evo-hub-brief]')) {
    if (onOpenBrief) { onOpenBrief(); return true; }
    const brief = buildConsolidatedReturnBrief();
    if (!brief) { thToast('暂无演化、世界态或地点记录可汇总，先点「世界脉搏」推进一轮吧', 'info'); return true; }
    addToStash('evolution', '世界统一归来简报', brief);
    thToast('统一归来简报已带回主聊', 'success');
    return true;
  }
  if (t.closest('[data-evo-hub-rollback]')) {
    if (anyBusy()) { thToast('仿真推进中，暂不可回滚', 'warn'); return true; }
    const snaps = currentChatSnapshots();
    if (!snaps.length) { thToast('当前聊天暂无可回滚快照', 'info'); return true; }
    const latest = snaps[0];
    const ok = await thConfirm({
      title: '回滚最近推进快照',
      message: `恢复到快照「${latest.appId || latest.snapshotId}」（${new Date(latest.createdAt).toLocaleString()}）？`,
      danger: true,
      confirmText: '确认回滚',
    });
    if (ok && !anyBusy()) {
      const status = restoreEvolutionSnapshot(latest.snapshotId);
      const committed = status === 'committed';
      if (committed) { try { opts?.onAfterRollback?.(); } catch { /* ignore */ } }
      thToast(rollbackStatusMessage(status), committed ? 'success' : 'error');
      onRefresh();
    }
    return true;
  }
  return false;
}

/** 人物详情右栏手工档案 CRUD（目标/关系网/成长轴），独立外置防 evolution.ts 膨胀 */
export async function handleActorProfileClick(t: HTMLElement, onRefresh: () => void): Promise<boolean> {
  const gAdd = t.closest('[data-evo-goal-add]') as HTMLElement | null;
  if (gAdd) {
    const aid = gAdd.getAttribute('data-evo-goal-add') || '';
    const txt = await thPrompt({ title: '为角色添加惦记的目标', placeholder: '如：暗中打探某件事 / 准备一份礼物' });
    if (txt && txt.trim()) { addActorGoalManual(aid, txt.trim()); thToast('已添加目标', 'success'); onRefresh(); }
    return true;
  }
  const gDone = t.closest('[data-evo-goal-done]') as HTMLElement | null;
  if (gDone) {
    const [aid, gid] = (gDone.getAttribute('data-evo-goal-done') || '').split(':');
    if (aid && gid) { toggleActorGoalResolved(aid, gid); thToast('已标记目标状态', 'success'); onRefresh(); }
    return true;
  }
  const gDel = t.closest('[data-evo-goal-del]') as HTMLElement | null;
  if (gDel) {
    const [aid, gid] = (gDel.getAttribute('data-evo-goal-del') || '').split(':');
    if (aid && gid) { deleteActorGoal(aid, gid); onRefresh(); }
    return true;
  }
  const rAdd = t.closest('[data-evo-rel-add]') as HTMLElement | null;
  if (rAdd) {
    const aid = rAdd.getAttribute('data-evo-rel-add') || '';
    const to = await thPrompt({ title: '关系对象名称', placeholder: '如：云杪 / 掌门师姐' });
    if (!to || !to.trim()) return true;
    const tie = await thPrompt({ title: `与「${to.trim()}」的关系描述`, placeholder: '如：表面客气实则暗中提防 / 推心置腹的挚友' });
    if (tie && tie.trim()) { addActorRelationManual(aid, to.trim(), tie.trim()); thToast('已记录关系', 'success'); onRefresh(); }
    return true;
  }
  const rDel = t.closest('[data-evo-rel-del]') as HTMLElement | null;
  if (rDel) {
    const raw = rDel.getAttribute('data-evo-rel-del') || '';
    const sep = raw.indexOf(':');
    if (sep > 0) { deleteActorRelation(raw.slice(0, sep), raw.slice(sep + 1)); onRefresh(); }
    return true;
  }
  const grAdd = t.closest('[data-evo-growth-add]') as HTMLElement | null;
  if (grAdd) {
    const aid = grAdd.getAttribute('data-evo-growth-add') || '';
    const txt = await thPrompt({ title: '记录一条长期成长里程碑', placeholder: '如：解开了早年心结，剑意更稳' });
    if (txt && txt.trim()) { addActorGrowthManual(aid, txt.trim(), 'bond'); thToast('已记入成长轴', 'success'); onRefresh(); }
    return true;
  }
  const grDel = t.closest('[data-evo-growth-del]') as HTMLElement | null;
  if (grDel) {
    const [aid, gid] = (grDel.getAttribute('data-evo-growth-del') || '').split(':');
    if (aid && gid) { deleteActorGrowth(aid, gid); onRefresh(); }
    return true;
  }
  return false;
}

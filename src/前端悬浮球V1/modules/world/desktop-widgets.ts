// ============================================================================
// desktop-widgets.ts — 世界平板桌面「左活态小组件 + 底部轻悬浮 Dock」
//
// 纯本地零 Token 读取：实时聚合世界时钟、总钱包、云海舆图坐标、世界演化大势、
// 活跃时间暗账倒计时与各 App 未读提醒，让桌面打开即有「世界在呼吸」的活态感。
// ============================================================================
import { esc, escAttr } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import { getWorldBalance, getWalletSyncPrefs, syncBalanceFromMvu } from '../../lib/world/wallet-store';
import { getWorldState, getWStateConfig } from '../../lib/world/world-state-store';
import { getActors } from '../../lib/world/evolution-store';
import {
  getActiveLedgerEntries,
  daysSinceStart,
  daysUntilDue,
  formatLedgerTimeHint,
  LEDGER_KIND_LABEL,
} from '../../lib/world/world-ledger-store';
import type { WorldAppDef } from '../../lib/world/world-store';

export interface DesktopWorldInfo {
  date: string;
  time: string;
  phaseLabel: string;
  weather: string;
  location: string;
}

type DayPhaseKey = 'morning' | 'noon' | 'dusk' | 'night';

function inferDayPhaseKey(phaseLabel: string, time: string): DayPhaseKey {
  const p = String(phaseLabel || '');
  if (/夜|深夜|子时|亥|凌晨/.test(p)) return 'night';
  if (/黄昏|傍晚|暮|夕/.test(p)) return 'dusk';
  if (/晨|早|卯|辰|上午/.test(p)) return 'morning';
  if (/午|正午|下午|晴昼/.test(p)) return 'noon';
  const m = String(time || '').match(/^(\d{1,2}):/);
  if (m) {
    const h = Number(m[1]);
    if (h >= 20 || h < 5) return 'night';
    if (h >= 17) return 'dusk';
    if (h >= 11) return 'noon';
    return 'morning';
  }
  return 'morning';
}

function readUnread(app: WorldAppDef): number {
  try {
    return app.unread ? (app.unread() || 0) : 0;
  } catch {
    return 0;
  }
}

export function renderDesktopLeftColumn(info: DesktopWorldInfo, apps: WorldAppDef[]): string {
  const phaseKey = inferDayPhaseKey(info.phaseLabel, info.time);
  try {
    if (getWalletSyncPrefs().followMvuMoney) syncBalanceFromMvu();
  } catch { /* ignore */ }
  const bal = getWorldBalance();

  // 0 Token 聚合世界脉搏
  let round = 0;
  let digest = '';
  let threadCount = 0;
  let actorCount = 0;
  let activeLedger: ReturnType<typeof getActiveLedgerEntries> = [];
  let festivalHint = '';
  try {
    const ws = getWorldState();
    const spoilerFree = getWStateConfig().spoilerFree !== false;
    const visibleThreads = spoilerFree
      ? (ws.threads || []).filter(t => t.visibility !== 'hidden')
      : (ws.threads || []);
    round = ws.round || 0;
    threadCount = visibleThreads.length;
    festivalHint = ws.calendar?.festival || ws.calendar?.season || '';
    digest = (ws.digest || '').trim();
    if (!digest && visibleThreads.length) {
      const top = visibleThreads[0];
      const text = spoilerFree && top.visibility === 'trace'
        ? (top.publicTrace || '隐约有些异动，尚不明朗')
        : (top.desc || '');
      digest = `${top.name}（${top.stage}）${text ? '· ' + text : ''}`.trim();
    }
  } catch { /* ignore */ }
  try {
    const actors = getActors();
    actorCount = actors.length;
    if (!digest) {
      const latestActor = actors.find(a => a.timeline?.length);
      if (latestActor) {
        const last = latestActor.timeline[latestActor.timeline.length - 1];
        digest = `${latestActor.name}：${last.summary}`;
      }
    }
  } catch { /* ignore */ }
  try {
    activeLedger = getActiveLedgerEntries();
  } catch { /* ignore */ }

  // 挑最紧迫的一条活跃暗账作小组件倒计时条
  const topLedger = (() => {
    if (!activeLedger.length) return null;
    const sorted = [...activeLedger].sort((a, b) => {
      const da = daysUntilDue(a);
      const db = daysUntilDue(b);
      if (da == null && db == null) return (b.updatedAt || 0) - (a.updatedAt || 0);
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db;
    });
    return sorted[0];
  })();

  let ledgerHtml = '';
  if (topLedger) {
    const since = daysSinceStart(topLedger);
    const due = daysUntilDue(topLedger);
    const total = topLedger.kind === 'cycle' ? (topLedger.cycleDays || 0) : (topLedger.dueDays || 0);
    const pct = total > 0 ? Math.max(8, Math.min(100, Math.round((since / total) * 100))) : 35;
    const isUrgent = due != null && due <= 1;
    const hint = formatLedgerTimeHint(topLedger);
    ledgerHtml = `<button class="th-wd-ledger-teaser${isUrgent ? ' is-urgent' : ''}" data-world-open="evolution" type="button" title="前往世界演化查看全部暗账">
      <div class="th-wd-lt-top">
        <span class="th-wd-lt-kind">${esc(LEDGER_KIND_LABEL[topLedger.kind] || '暗账')}</span>
        <span class="th-wd-lt-title">${esc(topLedger.title)}</span>
        <span class="th-wd-lt-hint">${esc(hint)}</span>
      </div>
      <div class="th-wd-lt-bar"><span style="width:${pct}%"></span></div>
    </button>`;
  }

  const unreadItems = apps
    .map(app => ({ app, count: readUnread(app) }))
    .filter(x => x.count > 0)
    .slice(0, 3);

  const unreadHtml = unreadItems.length
    ? `<div class="th-wd-unread-row">${unreadItems.map(({ app, count }) => `
        <button class="th-wd-unread-pill" data-world-open="${escAttr(app.id)}" type="button" title="前往 ${escAttr(app.name)}">
          <span class="th-wd-up-ico" style="${app.accent ? `background:${escAttr(app.accent)}` : ''}">${iconHtml(app.icon)}</span>
          <span class="th-wd-up-name">${esc(app.name)}</span>
          <span class="th-wd-up-num">${count > 99 ? '99+' : count}</span>
        </button>`).join('')}</div>`
    : '';

  return `<aside class="th-wd-left-col" aria-label="此刻世界概览">
    <section class="th-wd-hero-card is-${phaseKey}">
      <div class="th-wd-hero-eyebrow">
        <span class="th-wd-phase-pill">${esc(info.phaseLabel || '此刻')}</span>
        ${festivalHint ? `<span class="th-wd-fest-pill">${esc(festivalHint)}</span>` : ''}
        <button class="th-wd-cal-btn" data-world-open-clock type="button" title="快捷校准世界时钟">${iconHtml('fa-clock')} 校准</button>
      </div>
      <button class="th-wd-clock-btn" data-world-open-clock type="button" title="点击快捷校准世界时钟">
        <span class="th-wd-clock-main">${info.time ? esc(info.time) : '--:--'}</span>
        <span class="th-wd-clock-meta">
          ${info.date ? `<span>${iconHtml('fa-calendar-days')} ${esc(info.date)}</span>` : ''}
          ${info.weather ? `<span>${iconHtml('fa-cloud-sun')} ${esc(info.weather)}</span>` : ''}
        </span>
      </button>
      <div class="th-wd-quick-stats">
        <button class="th-wd-stat-tile" data-world-open-wallet type="button" title="打开世界总钱包（跨微信/美团/淘宝/糖心/小红书统一账本）">
          <span class="th-wd-st-ico is-wallet">${iconHtml('fa-wallet')}</span>
          <span class="th-wd-st-body">
            <span class="th-wd-st-lbl">世界总钱包</span>
            <b class="th-wd-st-val">¥${bal.toFixed(2)}</b>
          </span>
        </button>
        <button class="th-wd-stat-tile" data-world-open-map type="button" title="打开云海舆图">
          <span class="th-wd-st-ico is-map">${iconHtml('fa-map-pin')}</span>
          <span class="th-wd-st-body">
            <span class="th-wd-st-lbl">当前所在</span>
            <b class="th-wd-st-val">${esc(info.location || '云海舆图')}</b>
          </span>
        </button>
      </div>
    </section>

    <section class="th-wd-pulse-card">
      <div class="th-wd-pulse-head">
        <span class="th-wd-pulse-title"><i class="th-wd-pulse-dot" aria-hidden="true"></i> 此刻世界脉搏</span>
        <span class="th-wd-pulse-round">${round > 0 ? `第 ${round} 轮` : '待唤醒'}</span>
        <button class="th-wd-pulse-go" data-world-open="evolution" type="button">世界演化 ›</button>
      </div>
      <div class="th-wd-pulse-digest">${esc(digest || '世界正在静候你的第一缕风——点进「世界演化」推进一轮，唤醒后台人物暗线与全域动态。')}</div>
      <div class="th-wd-pulse-chips">
        <button class="th-wd-pchip" data-world-open="evolution" type="button">人物暗线 <b>${actorCount}</b></button>
        <button class="th-wd-pchip" data-world-open="evolution" type="button">后台线索 <b>${threadCount}</b></button>
        <button class="th-wd-pchip" data-world-open="evolution" type="button">待办暗账 <b>${activeLedger.length}</b></button>
      </div>
      ${ledgerHtml}
      ${unreadHtml}
    </section>
  </aside>`;
}

export function renderDesktopDock(apps: WorldAppDef[]): string {
  const byId = new Map(apps.map(a => [a.id, a]));
  const dockIds = ['wechat', 'evolution', 'theater'];
  const dockApps = dockIds
    .map(id => byId.get(id))
    .filter((a): a is WorldAppDef => !!a);

  const appBtns = dockApps.map(a => {
    const u = readUnread(a);
    const badge = u > 0 ? `<span class="th-wd-dock-badge">${u > 99 ? '99+' : u}</span>` : '';
    return `<button class="th-wd-dock-btn" data-world-open="${escAttr(a.id)}" type="button" title="${escAttr(a.name)}">
      <span class="th-wd-dock-ico" style="${a.accent ? `background:${escAttr(a.accent)}` : ''}">${iconHtml(a.icon)}${badge}</span>
      <span class="th-wd-dock-lbl">${esc(a.name)}</span>
    </button>`;
  }).join('');

  return `<nav class="th-wd-dock" aria-label="快捷悬浮坞">
    <div class="th-wd-dock-pill">
      ${appBtns}
      <span class="th-wd-dock-sep" aria-hidden="true"></span>
      <button class="th-wd-dock-btn is-sys" data-world-open-tap type="button" title="打开 PC 注入台（持续挂载 / 楼层嵌入 / 世界书回写）">
        <span class="th-wd-dock-ico is-tap">${iconHtml('fa-layer-group')}</span>
        <span class="th-wd-dock-lbl">注入台</span>
      </button>
      <button class="th-wd-dock-btn is-sys" data-world-open="settings" type="button" title="打开统一配置中心">
        <span class="th-wd-dock-ico is-set">${iconHtml('fa-gear')}</span>
        <span class="th-wd-dock-lbl">统一配置</span>
      </button>
    </div>
  </nav>`;
}

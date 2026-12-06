// ============================================================================
// evolution-visuals.ts — 世界演化纯内联 SVG / HTML 可视化组件引擎（零外部依赖）
//
// 提供：
//   1. renderRelationshipConstellationSvg：人物暗线 · 互动式 SVG 关系星图
//   2. renderStageStepperHtml / renderHeatMeterHtml / renderSpreadDotsHtml
//   3. renderPodiumRankingHtml：万花镜 Top-3 视觉领奖台 + 子榜矩阵
//   4. renderLedgerCountdownCardHtml：时间暗账倒计时进度卡
//   5. renderWorldDailyBriefHtml：双栏杂志「此间世界日报」归来简报
// ============================================================================
import { esc, escAttr } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import type { EvoActor } from '../../lib/world/evolution-store';
import type { WRanking, WRankEntry } from '../../lib/world/world-state-store';
import {
  type LedgerEntry,
  LEDGER_KIND_LABEL,
  daysSinceStart,
  daysUntilDue,
  formatLedgerTimeHint,
} from '../../lib/world/world-ledger-store';

function moodStrokeColor(mood?: string, isWorld?: boolean): string {
  if (isWorld) return '#8b7cf6';
  const m = String(mood || '');
  if (/喜|甜|暖|轻快|期待|开心|愉悦|心动|笑/.test(m)) return '#ef6a80';
  if (/思|静|淡|悠|闲|懒|微醺|惬意/.test(m)) return '#63a4eb';
  if (/忧|紧|暗|疑|烦|沉|忙|备战|急|怒/.test(m)) return '#f59e0b';
  if (/稳|专|修|练|研|清/.test(m)) return '#10b981';
  return '#ec7a95';
}

function truncateText(s: string, max: number): string {
  const t = String(s || '').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/** 互动式 SVG 关系星图：中心玩家节点 + 环绕人物节点 + 贝塞尔羁绊曲线（点击节点直达角色纵轴时间线） */
export function renderRelationshipConstellationSvg(actors: EvoActor[], playerName = '你'): string {
  if (!actors.length) {
    return `<div class="thw-evo-star-wrap">
      <div class="thw-evo-empty">${iconHtml('fa-compass')}
        <div class="thw-evo-empty-t">星图尚待点亮</div>
        <div class="thw-evo-empty-s">添加离场角色或开启世界背景线后，这里会生成人物关系星图，点击任意星辰即可查看 ta 的暗线经历。</div>
      </div>
    </div>`;
  }

  const W = 760;
  const H = 396;
  const CX = W / 2;
  const CY = H / 2;
  const shown = actors.slice(0, 12);
  const overflow = Math.max(0, actors.length - shown.length);

  type Pos = { actor: EvoActor; x: number; y: number; color: string; mood: string; latest: string };
  const positions: Pos[] = shown.map((actor, idx) => {
    const angle = (-Math.PI / 2) + (idx * (Math.PI * 2)) / shown.length;
    const rx = shown.length <= 4 ? 215 : 268;
    const ry = shown.length <= 4 ? 116 : 134;
    const x = Math.round(CX + Math.cos(angle) * rx);
    const y = Math.round(CY + Math.sin(angle) * ry);
    const last = actor.timeline[actor.timeline.length - 1];
    const mood = (last?.mood || '').trim();
    const latest = (last?.summary || '尚待推进').trim();
    return {
      actor,
      x,
      y,
      color: moodStrokeColor(mood, actor.source === 'world'),
      mood,
      latest,
    };
  });

  const byName = new Map<string, Pos>();
  for (const p of positions) byName.set(p.actor.name, p);

  // 1. 角色与玩家中心的柔和连线 + 角色间显式羁绊曲弧
  const playerEdges: string[] = [];
  const crossEdges: string[] = [];
  const seenCross = new Set<string>();

  for (const p of positions) {
    const mx = Math.round((CX + p.x) / 2 + (p.y - CY) * 0.08);
    const my = Math.round((CY + p.y) / 2 - (p.x - CX) * 0.08);
    const hasLink = (p.actor.timeline.length > 0);
    playerEdges.push(
      `<path d="M ${CX} ${CY} Q ${mx} ${my} ${p.x} ${p.y}" fill="none" stroke="${hasLink ? p.color : '#dcc4d2'}" stroke-opacity="${hasLink ? '0.38' : '0.24'}" stroke-width="${hasLink ? '1.8' : '1.2'}" stroke-dasharray="${p.actor.source === 'world' ? '5 4' : 'none'}" />`,
    );

    // 角色间关系弧线
    for (const rel of p.actor.relations || []) {
      const target = byName.get(rel.to);
      if (!target || target.actor.id === p.actor.id) continue;
      const pairKey = [p.actor.id, target.actor.id].sort().join('::');
      if (seenCross.has(pairKey)) continue;
      seenCross.add(pairKey);
      const qx = Math.round((p.x + target.x) / 2 + (CX - (p.x + target.x) / 2) * 0.28);
      const qy = Math.round((p.y + target.y) / 2 + (CY - (p.y + target.y) / 2) * 0.28);
      const lx = Math.round((p.x + target.x + qx * 2) / 4);
      const ly = Math.round((p.y + target.y + qy * 2) / 4);
      const tieLbl = truncateText(rel.tie || '关联', 8);
      crossEdges.push(`
        <path d="M ${p.x} ${p.y} Q ${qx} ${qy} ${target.x} ${target.y}" fill="none" stroke="#c084fc" stroke-opacity="0.56" stroke-width="1.6" stroke-dasharray="4 3" />
        <g transform="translate(${lx}, ${ly})">
          <rect x="-34" y="-9" width="68" height="18" rx="9" fill="#ffffff" fill-opacity="0.92" stroke="#dfc7f7" stroke-width="1" />
          <text x="0" y="3.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#7c3aed">${esc(tieLbl)}</text>
        </g>`);
    }
  }

  // 2. 节点渲染（可点击进入单角色纵轴时间线）
  const nodesSvg = positions.map(p => {
    const isWorld = p.actor.source === 'world';
    const initial = esc((p.actor.name || '?').slice(0, 1));
    const nameLbl = esc(truncateText(p.actor.name, 7));
    const subLbl = esc(truncateText(p.mood || (p.actor.timeline.length ? `${p.actor.timeline.length}段暗线` : '待推进'), 9));
    const goalCount = (p.actor.goals || []).filter(g => !g.resolved).length;
    return `<g class="thw-evo-star-node" data-evo-open="${escAttr(p.actor.id)}" transform="translate(${p.x}, ${p.y})" role="button" tabindex="0">
      <title>${esc(p.actor.name)}：${esc(p.latest)}</title>
      <circle class="thw-star-ring" r="26" fill="#ffffff" fill-opacity="0.95" stroke="${p.color}" stroke-width="2.6" />
      <circle r="21" fill="${p.color}" fill-opacity="0.14" />
      <text x="0" y="5" text-anchor="middle" font-size="14" font-weight="900" fill="${isWorld ? '#6d4cd8' : '#4a263e'}">${initial}</text>
      ${goalCount > 0 ? `<circle cx="19" cy="-19" r="8.5" fill="#ef6a80" stroke="#ffffff" stroke-width="1.6" />
      <text x="19" y="-15.8" text-anchor="middle" font-size="9" font-weight="800" fill="#ffffff">${goalCount}</text>` : ''}
      <rect x="-46" y="30" width="92" height="22" rx="11" fill="#ffffff" fill-opacity="0.92" stroke="rgba(232,190,212,0.75)" stroke-width="1" />
      <text x="0" y="44.5" text-anchor="middle" font-size="11" font-weight="800" fill="#3c2335">${nameLbl}</text>
      <text x="0" y="63" text-anchor="middle" font-size="9.5" font-weight="600" fill="#8b6980">${subLbl}</text>
    </g>`;
  }).join('');

  return `<div class="thw-evo-star-wrap">
    <div class="thw-evo-star-hd">
      <span class="thw-evo-star-ttl">${iconHtml('fa-sparkles')} 人物关系星图（点击星辰查看 ta 的暗线时间轴）</span>
      <span class="thw-evo-star-legend">
        <span><i style="background:#ef6a80"></i>心动/轻快</span>
        <span><i style="background:#63a4eb"></i>平静/悠闲</span>
        <span><i style="background:#f59e0b"></i>紧绷/忙碌</span>
        <span><i style="background:#8b7cf6"></i>世界背景线</span>
        ${overflow > 0 ? `<span>（其余 ${overflow} 位请切卡片墙）</span>` : ''}
      </span>
    </div>
    <svg class="thw-evo-star-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="人物关系星图">
      <defs>
        <radialGradient id="thwStarCenterGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#ff8ba4" />
          <stop offset="100%" stop-color="#e55376" />
        </radialGradient>
      </defs>
      <ellipse cx="${CX}" cy="${CY}" rx="268" ry="134" fill="none" stroke="#e9c8da" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="4 6" />
      <ellipse cx="${CX}" cy="${CY}" rx="154" ry="78" fill="none" stroke="#e9c8da" stroke-opacity="0.4" stroke-width="1" stroke-dasharray="3 5" />
      ${playerEdges.join('')}
      ${crossEdges.join('')}
      <g transform="translate(${CX}, ${CY})">
        <circle r="36" fill="#ef6a80" fill-opacity="0.14" />
        <circle r="28" fill="url(#thwStarCenterGrad)" stroke="#ffffff" stroke-width="3" />
        <text x="0" y="5" text-anchor="middle" font-size="13" font-weight="900" fill="#ffffff">${esc(truncateText(playerName, 4))}</text>
        <text x="0" y="42" text-anchor="middle" font-size="10" font-weight="800" fill="#a23d5e">主视角核心</text>
      </g>
      ${nodesSvg}
    </svg>
  </div>`;
}

/** 水平阶段进度轨（线索/世界大事共用） */
export function renderStageStepperHtml(stages: readonly string[], currentIdx: number): string {
  const safeIdx = Math.max(0, Math.min(stages.length - 1, currentIdx));
  return `<div class="thw-stepper">${stages.map((label, i) => {
    const cls = i === safeIdx ? ' is-now' : i < safeIdx ? ' is-done' : '';
    const sep = i < stages.length - 1 ? '<span class="thw-step-sep" aria-hidden="true"></span>' : '';
    return `<span class="thw-step-node${cls}">${esc(label)}</span>${sep}`;
  }).join('')}</div>`;
}

/** 3 格热度可视化进度槽 */
export function renderHeatMeterHtml(heat: number): string {
  const h = Math.max(1, Math.min(3, Math.round(Number(heat) || 1)));
  return `<span class="thw-heat-meter" title="热度 ${h}/3" aria-label="热度 ${h} 级">${[1, 2, 3].map(n => `<i class="${n <= h ? 'on' : ''}"></i>`).join('')}</span>`;
}

/** 4 格传闻扩散半径圆点 */
export function renderSpreadDotsHtml(spread: number): string {
  const s = Math.max(1, Math.min(4, Math.round(Number(spread) || 1)));
  return `<span class="thw-spread-dots" title="扩散范围 ${s}/4">${[1, 2, 3, 4].map(n => `<i class="${n <= s ? 'on' : ''}"></i>`).join('')}</span>`;
}

/** 万花镜主榜 Top-3 领奖台 + 其余行 + 多列子榜矩阵 */
export function renderPodiumRankingHtml(
  ranking: WRanking | null,
  subRankings: WRanking[] | undefined,
  renderRow: (e: WRankEntry, field: 'main' | 'sub', ri: number, ei: number) => string,
): string {
  let mainHtml = '';
  if (ranking && ranking.entries.length) {
    const top3 = ranking.entries.slice(0, 3);
    const rest = ranking.entries.slice(3);
    const podium = top3.length >= 2
      ? `<div class="thw-podium">${top3.map((e, idx) => {
          const rankNum = idx + 1;
          const trendCls = e.trend === '↑' ? 'up' : e.trend === '↓' ? 'down' : e.trend === 'NEW' ? 'new' : 'flat';
          return `<div class="thw-podium-card is-r${rankNum}">
            <div class="thw-podium-top">
              <span class="thw-podium-medal">NO.${e.rank || rankNum}</span>
              <span class="th-ws-rank-trend th-ws-trend-${trendCls}">${esc(e.trend || '→')}</span>
            </div>
            <div class="thw-podium-name">${esc(e.name)}</div>
            <div class="thw-podium-reason">${esc(e.reason || '人气稳步上升中')}</div>
          </div>`;
        }).join('')}</div>`
      : ranking.entries.map((e, ei) => renderRow(e, 'main', -1, ei)).join('');
    const restHtml = rest.length
      ? `<div class="thw-podium-rest">${rest.map((e, idx) => renderRow(e, 'main', -1, idx + 3)).join('')}</div>`
      : '';
    mainHtml = `<div class="th-ws-subrank thw-mainrank-card">
      <div class="th-ws-subrank-h">${iconHtml('fa-ranking-star')} ${esc(ranking.title || '主榜')}${ranking.note ? ` <em>${esc(ranking.note)}</em>` : ''}</div>
      ${podium}${restHtml}
    </div>`;
  }

  const subHtml = subRankings && subRankings.length
    ? `<div class="thw-subrank-grid">${subRankings.map((rk, ri) => `<div class="th-ws-subrank">
        <div class="th-ws-subrank-h">${iconHtml('fa-ranking-star')} ${esc(rk.title)}${rk.note ? ` <em>${esc(rk.note)}</em>` : ''}
          <button class="th-ws-iop th-ws-iop-del" data-ws-subrank-clr="${ri}" type="button" title="删整个子榜">${iconHtml('fa-trash')}</button>
        </div>
        ${rk.entries.map((e, ei) => renderRow(e, 'sub', ri, ei)).join('')}
      </div>`).join('')}</div>`
    : '';

  return mainHtml || subHtml
    ? `${mainHtml}${subHtml}`
    : `<div class="th-ws-empty">还没有榜单数据。「建立开局」或点右上「统一演化」。</div>`;
}

/** 时间暗账倒计时追踪卡（进度条 + 紧迫态 + 全量操作按钮） */
export function renderLedgerCountdownCardHtml(e: LedgerEntry): string {
  const since = daysSinceStart(e);
  const due = daysUntilDue(e);
  const span = e.kind === 'cycle' ? (e.cycleDays || 0) : (e.dueDays || 0);
  const pct = span > 0 ? Math.max(8, Math.min(100, Math.round((since / span) * 100))) : 30;
  const isUrgent = e.state === 'active' && due != null && due <= 1;
  const isResolved = e.state === 'resolved';
  const kindCls = e.kind === 'promise' ? ' is-promise' : e.kind === 'cycle' ? ' is-cycle' : '';

  return `<article class="thw-lg-card${isUrgent ? ' is-urgent' : ''}${isResolved ? ' is-resolved' : ''}">
    <div class="thw-lg-top">
      <span class="thw-lg-kind${kindCls}">${esc(LEDGER_KIND_LABEL[e.kind] || e.kind)}</span>
      <span class="thw-lg-title" title="${escAttr(e.title)}">${esc(e.title)}</span>
      ${e.locked ? `<span class="th-ws-tag th-ws-tag-wb">锁定</span>` : ''}
      ${e.muted ? `<span class="th-ws-tag">静音</span>` : ''}
    </div>
    <div class="thw-lg-time">${iconHtml('fa-hourglass-half')} ${esc(formatLedgerTimeHint(e))}</div>
    ${span > 0 ? `<div class="thw-lg-bar"><span style="width:${pct}%"></span></div>` : ''}
    <div class="thw-lg-desc">${esc(e.statusText)}</div>
    <div class="thw-lg-foot">
      <span class="thw-lg-actors">${e.actors.length ? `牵扯：${esc(e.actors.join('、'))}` : '全局追踪'}</span>
      <span class="th-ws-head-ops" style="gap:4px">
        ${e.state === 'active' ? `<button class="th-ws-iop" data-lg-resolve="${escAttr(e.id)}" type="button" title="${e.kind === 'cycle' ? '完成本周期并滚到下一轮' : '标记已了结'}">${iconHtml('fa-check')}</button>` : ''}
        <button class="th-ws-iop" data-lg-lock="${escAttr(e.id)}" type="button" title="${e.locked ? '解除锁定' : '锁定（防 AI 覆盖）'}">${iconHtml(e.locked ? 'fa-lock' : 'fa-lock-open')}</button>
        <button class="th-ws-iop" data-lg-mute="${escAttr(e.id)}" type="button" title="${e.muted ? '取消静音' : '静音（不自动注入）'}">${iconHtml(e.muted ? 'fa-volume-xmark' : 'fa-volume-high')}</button>
        <button class="th-ws-iop th-ws-iop-del" data-lg-del="${escAttr(e.id)}" type="button" title="删除">${iconHtml('fa-trash')}</button>
      </span>
    </div>
  </article>`;
}

/** 双栏杂志式「此间世界日报」归来简报 */
export function renderWorldDailyBriefHtml(rawText: string, clockLabel = ''): string {
  const cleaned = String(rawText || '').trim();
  const blocks = cleaned.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
  let issueLine = clockLabel || '特别刊';
  const sections: { title: string; body: string; wide?: boolean }[] = [];

  for (const blk of blocks) {
    if (blk.startsWith('【') && blk.endsWith('】') && !blk.includes('\n')) {
      issueLine = blk.replace(/^【|】$/g, '');
      continue;
    }
    const nl = blk.indexOf('\n');
    if (nl > 0 && /^[一二三四五六七八九十]+、/.test(blk)) {
      const title = blk.slice(0, nl).trim();
      const body = blk.slice(nl + 1).trim();
      sections.push({ title, body, wide: sections.length === 0 });
    } else {
      sections.push({ title: sections.length === 0 ? '头版旁白' : '续篇纪要', body: blk, wide: true });
    }
  }

  const bodyHtml = sections.length
    ? `<div class="thw-daily-cols">${sections.map(sec => `<section class="thw-daily-sec${sec.wide ? ' is-wide' : ''}">
        <div class="thw-daily-sec-h">${esc(sec.title)}</div>
        <div class="thw-daily-sec-b">${esc(sec.body)}</div>
      </section>`).join('')}</div>`
    : `<div class="thw-daily-sec is-wide"><div class="thw-daily-sec-b">${esc(cleaned || '暂无可汇总的后台动态。')}</div></div>`;

  return `<div class="thw-daily-paper">
    <header class="thw-daily-masthead">
      <span class="thw-daily-brand">此间世界日报</span>
      <span class="thw-daily-issue">${esc(issueLine)}</span>
    </header>
    ${bodyHtml}
  </div>`;
}

// ============================================================================
// calendar-sync-modal.ts — 历法与节日世界书自动调度控制面板（Modal 2）
// ============================================================================
import { esc, qs2 } from '../lib/dom-utils';
import { openModal2, getCurrentStatusData } from '../lib/status-bar-bridge';
import {
  getCalendarWbSyncConfig,
  saveCalendarWbSyncConfig,
  syncCalendarWorldbookForDate,
  previewCalendarWbSync,
  getLastCalendarSyncResult,
  parseGameDate,
  resetCalendarSyncCache,
  type CalendarWbSyncResult,
} from '../lib/world/calendar-wb-sync';

function shortFestName(fullName: string): string {
  return fullName
    .replace(/^\[事件\]节日_(\d{2})(\d{2})_/, (_, m: string, d: string) => `${Number(m)}/${Number(d)} `)
    .replace(/_专属事件簿$/, '');
}

function statusBadge(r: CalendarWbSyncResult | null): string {
  if (!r) return '<span style="color:#8c7290;">尚未执行</span>';
  switch (r.status) {
    case 'synced':
      return `<span style="color:#1f8a62;font-weight:700;">已同步（调整 ${r.changedCount} 条 / 共纳管 ${r.totalManaged} 条）</span>`;
    case 'unchanged':
      return `<span style="color:#2b7ab8;font-weight:700;">已是最新（共纳管 ${r.totalManaged} 条，无需写入）</span>`;
    case 'disabled':
      return '<span style="color:#9a7d96;">自动调度已关闭</span>';
    case 'no_date':
      return '<span style="color:#c47a2b;">未读取到有效日期（世界信息.日期）</span>';
    case 'no_book':
      return '<span style="color:#c47a2b;">当前角色卡未绑定主世界书</span>';
    case 'no_entries':
      return '<span style="color:#8c7290;">当前主世界书无月度学年历或节日事件簿条目（已安全跳过）</span>';
    case 'error':
      return `<span style="color:#d1436a;">同步失败：${esc(r.error || '未知错误')}</span>`;
  }
}

function buildHtml(rawDate: string, res: CalendarWbSyncResult | null): string {
  const cfg = getCalendarWbSyncConfig();
  const parsed = parseGameDate(rawDate);
  const dateLabel = parsed ? `${parsed.year}年${parsed.month}月${parsed.day}日` : (rawDate || '未读取');
  const monthPills = res?.activeMonths?.length
    ? res.activeMonths.map(m => `<span class="th-tag-pill" style="background:rgba(255,228,240,.92);color:#c94d7f;border:1px solid rgba(255,190,218,.9);padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700;">[历法]${String(m).padStart(2, '0')}月_学年历</span>`).join('')
    : '<span style="font-size:12px;color:#9b829d;">暂无启用月历</span>';
  const festPills = res?.activeFestivals?.length
    ? res.activeFestivals.map(n => `<span style="background:rgba(232,248,240,.95);color:#1f8a62;border:1px solid rgba(168,230,202,.95);padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700;">${esc(shortFestName(n))}</span>`).join('')
    : '<span style="font-size:12px;color:#9b829d;">当前窗口内无临近节日事件簿（仅在命中日期窗口时打开绿灯）</span>';
  const idolPills = cfg.manageIdolCampaigns
    ? (res?.activeIdols?.length
        ? res.activeIdols.map(n => `<span style="background:rgba(242,235,255,.95);color:#7a54bd;border:1px solid rgba(214,196,248,.95);padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700;">${esc(n.replace(/^\[DLC\]/, ''))}</span>`).join('')
        : '<span style="font-size:12px;color:#9b829d;">当前窗口内无活跃偶像企划</span>')
    : '<span style="font-size:12px;color:#9b829d;">未纳管（6 条偶像企划库保持原有精准绿灯常开）</span>';

  return `
    <div class="th-calsync-wrap" style="display:flex;flex-direction:column;gap:14px;color:#4a3346;">
      <div class="th-calsync-hero">
        <div style="display:flex;flex-direction:column;gap:4px;">
          <div style="font-size:13px;font-weight:800;color:var(--pw-accent-ink,#a52d4e);">当前游戏日期：${esc(dateLabel)}</div>
          <div style="font-size:12px;color:var(--pw-muted,#6b516e);">主世界书：<b>${esc(res?.book || '自动识别')}</b> · 状态：${statusBadge(res)}</div>
        </div>
        <button type="button" class="th-btn-primary th-calsync-run" style="padding:7px 14px;border-radius:999px;font-size:12.5px;font-weight:700;cursor:pointer;">
          <i class="fa-solid fa-rotate"></i> 保存并立即同步
        </button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.92);border:1px solid rgba(255,220,236,.9);">
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;cursor:pointer;grid-column:1 / -1;">
          <input type="checkbox" class="th-calsync-enabled" ${cfg.enabled ? 'checked' : ''} />
          <span>启用随 MVU 日期自动开关月历与节日事件簿</span>
        </label>

        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#6f5572;">
          <span>月历月底提前预热天数（0–15 天）</span>
          <input type="number" min="0" max="15" class="th-input th-calsync-mlead" value="${cfg.monthLeadDays}" style="padding:6px 10px;border-radius:9px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#6f5572;">
          <span>节日事件簿提前开启天数（0–14 天）</span>
          <input type="number" min="0" max="14" class="th-input th-calsync-flead" value="${cfg.festLeadDays}" style="padding:6px 10px;border-radius:9px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#6f5572;">
          <span>节日结束后余韵保留天数（0–7 天）</span>
          <input type="number" min="0" max="7" class="th-input th-calsync-ftrail" value="${cfg.festTrailDays}" style="padding:6px 10px;border-radius:9px;" />
        </label>

        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#6b526d;cursor:pointer;grid-column:1 / -1;padding-top:4px;border-top:1px dashed rgba(240,214,232,.9);">
          <input type="checkbox" class="th-calsync-idol" ${cfg.manageIdolCampaigns ? 'checked' : ''} />
          <span>同时按档期自动开关 6 条「[DLC]偶像企划库_*」（默认关闭，保持原有精准绿灯）</span>
        </label>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.92);border:1px solid rgba(255,220,236,.9);">
        <div style="display:flex;flex-direction:column;gap:6px;">
          <div style="font-size:12px;font-weight:800;color:#d66090;">当前已启用月度学年历（蓝灯常驻）</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${monthPills}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <div style="font-size:12px;font-weight:800;color:#1f8a62;">当前窗口内已打开的节日事件簿（绿灯按关键词触发）</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${festPills}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <div style="font-size:12px;font-weight:800;color:#7a54bd;">偶像企划库调度状态</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${idolPills}</div>
        </div>
      </div>

      <div style="font-size:11.5px;line-height:1.65;color:#8a6f8c;padding:0 2px;">
        说明：<b>学年历_总纲</b>（公历规则与三学期骨架）始终常驻蓝灯；12 份月度学年历仅在当月及月底预热期启用；82 份节日专属事件簿已全部绿灯化，仅在临近日期窗口打开供关键词触发，窗口外自动关闭以极致节省上下文。
      </div>
    </div>
  `;
}

export async function openCalendarSyncModal(replace = false): Promise<void> {
  const data = getCurrentStatusData();
  const worldObj = (data && typeof data['世界信息'] === 'object' && data['世界信息']) ? data['世界信息'] : {};
  const rawDate = String(worldObj['日期'] || '');
  let res = getLastCalendarSyncResult();
  if (!res && rawDate) {
    res = await previewCalendarWbSync(rawDate);
  }
  const title = '<i class="fa-solid fa-calendar-days"></i> 历法与节日世界书自动调度';
  openModal2(title, buildHtml(rawDate, res), {
    maxWidth: '660px',
    replace,
    revive: () => { void openCalendarSyncModal(true); },
  });

  const body = qs2('.th-modal-body-2');
  if (!body) return;

  const readAndSave = () => {
    const enabled = (body.querySelector('.th-calsync-enabled') as HTMLInputElement | null)?.checked ?? true;
    const monthLeadDays = Number((body.querySelector('.th-calsync-mlead') as HTMLInputElement | null)?.value ?? 5);
    const festLeadDays = Number((body.querySelector('.th-calsync-flead') as HTMLInputElement | null)?.value ?? 3);
    const festTrailDays = Number((body.querySelector('.th-calsync-ftrail') as HTMLInputElement | null)?.value ?? 1);
    const manageIdolCampaigns = (body.querySelector('.th-calsync-idol') as HTMLInputElement | null)?.checked ?? false;
    saveCalendarWbSyncConfig({ enabled, monthLeadDays, festLeadDays, festTrailDays, manageIdolCampaigns });
    resetCalendarSyncCache();
  };

  let busy = false;
  body.querySelectorAll('input').forEach(inp => {
    inp.addEventListener('change', () => {
      readAndSave();
      toastr?.info?.('调度参数已保存，点击右上角「保存并立即同步」生效到世界书');
    });
  });

  body.querySelector('.th-calsync-run')?.addEventListener('click', async ev => {
    if (busy) return;
    busy = true;
    const btn = ev.currentTarget as HTMLButtonElement | null;
    if (btn) { btn.disabled = true; btn.textContent = '同步中…'; }
    try {
      readAndSave();
      const r = await syncCalendarWorldbookForDate(rawDate, { force: true });
      if (r.status === 'synced') toastr?.success?.(`历法世界书已同步（调整 ${r.changedCount} 条）`);
      else if (r.status === 'unchanged') toastr?.info?.('历法与节日世界书已与当前日期对齐');
      else if (r.status === 'error') toastr?.error?.(`同步失败：${r.error || ''}`);
      await openCalendarSyncModal(true);
    } catch (err) {
      toastr?.error?.(`历法同步失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      busy = false;
    }
  });
}

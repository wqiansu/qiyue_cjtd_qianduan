// ============================================================================
// review-center-modal.ts — 独立变量审核中心（类世界速览分页卡片风格，支持缩放/最大化，不弹主面板）
// ============================================================================
import { esc, escAttr, qs2 } from '../lib/dom-utils';
import { openModal2, getCurrentStatusData, getUserKey, renderCurrent } from '../lib/status-bar-bridge';
import { thConfirm, thPrompt } from '../lib/world/ui-kit';
import {
  getReviewQueue,
  getPendingCount,
  getSnapshots,
  approveAllPending,
  rejectAllPending,
  clearAll as clearReviewAll,
  applyReviewItem,
  deleteSnapshot,
  restoreSnapshot,
  subscribeReview,
  type ReviewItem,
} from '../lib/variable-review';

type ReviewTab = 'pending' | 'all' | 'snapshots';

const _rcState = {
  tab: 'pending' as ReviewTab,
  groupFilter: 'all',
  query: '',
};

let _liveUnsub: (() => void) | null = null;
let _rerenderTimer: number | null = null;
let _searchTimer: number | null = null;
let _isRendering = false;
let _rcScrollTop = 0;
let _rcComposing = false;

export function disposeReviewCenter(): void {
  if (_rerenderTimer !== null) { window.clearTimeout(_rerenderTimer); _rerenderTimer = null; }
  if (_searchTimer !== null) { window.clearTimeout(_searchTimer); _searchTimer = null; }
  if (_liveUnsub) { try { _liveUnsub(); } catch { /* ignore */ } _liveUnsub = null; }
}

function scheduleReviewCenterRerender(): void {
  if (_rerenderTimer !== null) return;
  _rerenderTimer = window.setTimeout(() => {
    _rerenderTimer = null;
    const ov2 = qs2<HTMLElement>('.th-modal-overlay-2');
    if (!ov2 || ov2.style.display === 'none' || !qs2('.th-rc-wrap')) {
      if (_liveUnsub) { try { _liveUnsub(); } catch { /* ignore */ } _liveUnsub = null; }
      return;
    }
    openReviewCenterModal(true);
  }, 16);
}

function ensureLiveSubscription(): void {
  if (_liveUnsub) return;
  _liveUnsub = subscribeReview(() => {
    if (_isRendering) return;
    scheduleReviewCenterRerender();
  });
}

function resolveOwnerGroup(item: ReviewItem, userKey: string): string {
  const segs = Array.isArray(item.pathSegs) && item.pathSegs.length
    ? item.pathSegs
    : String(item.path || '').split('.').filter(Boolean);
  if (!segs.length) return '其它';
  if (segs[0] === '世界信息') return '世界信息';
  if (segs[0] === 'NPC' && segs[1]) return segs[1];
  if (segs[0] === userKey || segs[0] === '主角') return '主角';
  return segs[0];
}

function shortFieldPath(item: ReviewItem, userKey: string): string {
  const segs = Array.isArray(item.pathSegs) && item.pathSegs.length
    ? item.pathSegs
    : String(item.path || '').split('.').filter(Boolean);
  if (!segs.length) return item.path || '(未知字段)';
  if (segs[0] === 'NPC' && segs.length > 2) return segs.slice(2).join(' · ');
  if ((segs[0] === '世界信息' || segs[0] === userKey || segs[0] === '主角') && segs.length > 1) return segs.slice(1).join(' · ');
  return segs.join(' · ');
}

function fmtFullVal(v: any): string {
  if (v === undefined) return '（无）';
  if (v === null) return 'null';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try { return JSON.stringify(v, null, 2); } catch { return String(v); }
}

function renderValBox(v: any, boxStyle: string): string {
  const full = fmtFullVal(v);
  if (full.length <= 160) {
    return `<div style="${boxStyle}">${esc(full)}</div>`;
  }
  const preview = full.slice(0, 160) + '…';
  return `<details style="${boxStyle}"><summary style="cursor:pointer;list-style:none;">${esc(preview)} <span style="font-size:11px;font-weight:700;color:var(--pw-accent-ink,#a52d4e);">[展开全文]</span></summary><div style="margin-top:6px;padding-top:6px;border-top:1px dashed rgba(180,140,170,.35);">${esc(full)}</div></details>`;
}

function statusPill(st: ReviewItem['status']): string {
  if (st === 'pending') return '<span style="padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:rgba(255,236,214,.96);color:#c26a1a;">待审核</span>';
  if (st === 'approved') return '<span style="padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:rgba(226,250,238,.96);color:#1f865f;">已同意</span>';
  if (st === 'rejected') return '<span style="padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:rgba(255,232,238,.96);color:#c83c64;">已回滚</span>';
  return '<span style="padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:rgba(238,232,255,.96);color:#7450b8;">已修改</span>';
}

function renderItemCard(item: ReviewItem, userKey: string): string {
  const field = shortFieldPath(item, userKey);
  const newRaw = item.status === 'edited' && item.editedValue !== undefined ? item.editedValue : item.newValue;
  const tsStr = item.timestamp ? new Date(item.timestamp).toLocaleTimeString() : '';
  const floorTag = item.messageId >= 0 ? `#${item.messageId}楼` : '';
  const isPending = item.status === 'pending';

  return `
    <div class="th-rc-item" data-rc-id="${escAttr(item.id)}" style="display:flex;flex-direction:column;gap:6px;padding:9px 11px;border-radius:12px;background:${isPending ? 'var(--pw-surface,rgba(255,252,254,.98))' : 'rgba(249,246,252,.82)'};border:1px solid ${isPending ? 'var(--pw-line,rgba(250,204,226,.95))' : 'var(--pw-line,rgba(232,222,240,.85))'};box-shadow:0 2px 6px rgba(226,184,210,.12);">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
        <b style="font-size:12.5px;color:var(--pw-ink,#3c263a);">${esc(field)}</b>
        ${statusPill(item.status)}
        <span style="font-size:11px;color:var(--pw-muted,#6b516e);margin-left:auto;">${esc([floorTag, tsStr].filter(Boolean).join(' · '))}</span>
      </div>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:7px;font-size:12px;">
        ${renderValBox(item.oldValue, 'padding:5px 8px;border-radius:8px;background:rgba(255,240,244,.88);border:1px solid rgba(248,214,224,.9);color:#7b3e52;word-break:break-word;white-space:pre-wrap;')}
        <span style="font-weight:800;color:var(--pw-accent-ink,#b83a6c);padding-top:5px;">→</span>
        ${renderValBox(newRaw, 'padding:5px 8px;border-radius:8px;background:rgba(234,250,242,.92);border:1px solid rgba(188,236,214,.92);color:#1f6147;word-break:break-word;white-space:pre-wrap;')}
      </div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px;">
        ${isPending ? `
          <button type="button" class="th-rc-act" data-act="approve" data-rc-id="${escAttr(item.id)}" style="padding:4px 11px;border-radius:999px;border:1px solid rgba(146,220,190,.95);background:rgba(232,250,242,.98);color:#196e4e;font-size:11.5px;font-weight:800;cursor:pointer;"><i class="fa-solid fa-check"></i> 同意</button>
          <button type="button" class="th-rc-act" data-act="reject" data-rc-id="${escAttr(item.id)}" style="padding:4px 11px;border-radius:999px;border:1px solid rgba(248,180,200,.95);background:rgba(255,236,242,.98);color:#b52f5c;font-size:11.5px;font-weight:800;cursor:pointer;"><i class="fa-solid fa-rotate-left"></i> 拒绝回滚</button>
          <button type="button" class="th-rc-act" data-act="edit" data-rc-id="${escAttr(item.id)}" style="padding:4px 11px;border-radius:999px;border:1px solid rgba(214,194,246,.95);background:rgba(244,238,255,.98);color:#5e3ca6;font-size:11.5px;font-weight:800;cursor:pointer;"><i class="fa-solid fa-pen"></i> 修改数值</button>
        ` : `
          <button type="button" class="th-rc-act" data-act="edit" data-rc-id="${escAttr(item.id)}" style="padding:3px 10px;border-radius:999px;border:1px solid rgba(226,212,244,.9);background:#fff;color:#5e3ca6;font-size:11.5px;font-weight:700;cursor:pointer;"><i class="fa-solid fa-pen"></i> 重新编辑</button>
          ${item.status !== 'rejected' ? `<button type="button" class="th-rc-act" data-act="reject" data-rc-id="${escAttr(item.id)}" style="padding:3px 10px;border-radius:999px;border:1px solid rgba(246,200,214,.9);background:#fff;color:#b52f5c;font-size:11.5px;font-weight:700;cursor:pointer;"><i class="fa-solid fa-rotate-left"></i> 撤销回滚</button>` : ''}
        `}
      </div>
    </div>
  `;
}

function buildReviewCenterHtml(): string {
  const data = getCurrentStatusData() || {};
  const userKey = getUserKey(data);
  const queue = getReviewQueue();
  const snaps = getSnapshots();
  const pendingList = queue.filter(i => i.status === 'pending');
  const approvedCount = queue.filter(i => i.status === 'approved').length;
  const rejectedCount = queue.filter(i => i.status === 'rejected').length;

  const tabBtn = (id: ReviewTab, label: string, count: number) => `
    <button type="button" class="th-rc-tab" data-rc-tab="${id}" style="padding:6px 13px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1px solid ${_rcState.tab === id ? 'transparent' : 'rgba(242,214,232,.95)'};background:${_rcState.tab === id ? 'linear-gradient(135deg,#ff8eb6,#c894ff)' : 'rgba(255,255,255,.95)'};color:${_rcState.tab === id ? '#fff' : '#654862'};">
      ${label} <span style="opacity:.9;font-size:11px;">${count}</span>
    </button>
  `;

  let bodyHtml = '';

  if (_rcState.tab === 'snapshots') {
    bodyHtml = snaps.length
      ? `<div class="th-rc-scroll" style="display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:180px;overflow-y:auto;">
          ${snaps.map((s, idx) => {
            const w = s.stat_data?.['世界信息'] || {};
            const meta = [w['日期'], w['时间'], w['具体位置']].filter(Boolean).join(' · ');
            const npcCnt = s.stat_data?.['NPC'] && typeof s.stat_data['NPC'] === 'object' ? Object.keys(s.stat_data['NPC']).length : 0;
            return `
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 13px;border-radius:13px;background:rgba(255,255,255,.95);border:1px solid rgba(244,218,236,.95);">
                <div style="display:flex;flex-direction:column;gap:3px;">
                  <div style="font-size:13px;font-weight:800;color:#5a3c56;">
                    ${idx === 0 ? '<span style="padding:1px 6px;border-radius:6px;background:linear-gradient(135deg,#ff90b8,#c894ff);color:#fff;font-size:10px;margin-right:5px;">最新</span>' : ''}
                    第 ${s.messageId >= 0 ? s.messageId : '?'} 楼快照 · ${esc(new Date(s.timestamp).toLocaleString())}
                  </div>
                  <div style="font-size:11.5px;color:#8a6e8e;">${esc(meta || '含完整楼层变量')} · ${npcCnt} 位角色数据</div>
                </div>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="th-btn-primary th-rc-snap-restore" data-sid="${escAttr(s.id)}" style="padding:5px 12px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;">恢复此快照</button>
                  <button type="button" class="th-btn-sm th-rc-snap-del" data-sid="${escAttr(s.id)}" style="padding:5px 10px;border-radius:999px;font-size:11.5px;cursor:pointer;">删除</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>`
      : '<div style="padding:26px;text-align:center;color:#967c9a;font-size:13px;">暂无楼层变量快照。</div>';
  } else {
    const baseList = _rcState.tab === 'pending' ? pendingList : queue;
    const groupCounts = new Map<string, number>();
    for (const it of baseList) {
      const g = resolveOwnerGroup(it, userKey);
      groupCounts.set(g, (groupCounts.get(g) || 0) + 1);
    }
    const groups = Array.from(groupCounts.entries()).sort((a, b) => {
      const rank = (k: string) => (k === '世界信息' ? 0 : k === '主角' ? 1 : 2);
      return rank(a[0]) - rank(b[0]) || b[1] - a[1];
    });
    if (_rcState.groupFilter !== 'all' && !groupCounts.has(_rcState.groupFilter)) {
      _rcState.groupFilter = 'all';
    }

    const q = _rcState.query.trim().toLowerCase();
    const filtered = baseList.filter(it => {
      const g = resolveOwnerGroup(it, userKey);
      if (_rcState.groupFilter !== 'all' && g !== _rcState.groupFilter) return false;
      if (!q) return true;
      return `${g} ${it.path} ${fmtFullVal(it.oldValue)} ${fmtFullVal(it.newValue)}`.toLowerCase().includes(q);
    });

    const grouped = new Map<string, ReviewItem[]>();
    for (const it of filtered) {
      const g = resolveOwnerGroup(it, userKey);
      const arr = grouped.get(g) || [];
      arr.push(it);
      grouped.set(g, arr);
    }

    const filterPills = [
      `<button type="button" class="th-rc-grp" data-grp="all" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid ${_rcState.groupFilter === 'all' ? '#ff94bb' : 'rgba(236,214,236,.9)'};background:${_rcState.groupFilter === 'all' ? 'rgba(255,232,242,.95)' : '#fff'};color:${_rcState.groupFilter === 'all' ? '#c84b7c' : '#6e5270'};">全部 (${baseList.length})</button>`,
      ...groups.map(([g, c]) => {
        const active = _rcState.groupFilter === g;
        return `<button type="button" class="th-rc-grp" data-grp="${escAttr(g)}" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid ${active ? '#ff94bb' : 'rgba(236,214,236,.9)'};background:${active ? 'rgba(255,232,242,.95)' : '#fff'};color:${active ? '#c84b7c' : '#6e5270'};">${esc(g)} (${c})</button>`;
      }),
    ].join('');

    const sectionsHtml = grouped.size
      ? Array.from(grouped.entries()).map(([g, items]) => `
          <div style="display:flex;flex-direction:column;gap:7px;padding:11px 12px;border-radius:15px;background:linear-gradient(155deg,rgba(255,255,255,.94),rgba(255,248,252,.84));border:1px solid rgba(250,218,236,.92);">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="width:10px;height:3px;border-radius:3px;background:linear-gradient(90deg,#ff94bc,#caa2ff);"></span>
              <b style="font-size:13px;color:#c94d7f;">${esc(g)}</b>
              <span style="padding:0 7px;border-radius:999px;font-size:10.5px;font-weight:800;color:#fff;background:linear-gradient(135deg,#ffa2c4,#c89eff);">${items.length}</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;">
              ${items.map(it => renderItemCard(it, userKey)).join('')}
            </div>
          </div>
        `).join('')
      : `<div style="padding:28px;text-align:center;color:var(--pw-muted,#6b516e);font-size:13px;">${_rcState.tab === 'pending' ? '当前没有待审核的变量变动，一切安好' : '暂无匹配的审核记录。'}</div>`;

    bodyHtml = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
        ${filterPills}
        <input id="th-rc-search-input" type="search" class="th-input th-rc-search" value="${escAttr(_rcState.query)}" placeholder="搜索字段或变更内容..." style="margin-left:auto;min-width:180px;flex:0 1 240px;padding:5px 11px;border-radius:999px;font-size:12px;" />
      </div>
      <div class="th-rc-scroll" style="display:flex;flex-direction:column;gap:10px;flex:1 1 auto;min-height:180px;overflow-y:auto;padding-right:2px;">
        ${sectionsHtml}
      </div>
    `;
  }

  return `
    <div class="th-rc-wrap" style="display:flex;flex-direction:column;gap:11px;color:var(--pw-ink,#3c263a);height:100%;min-height:0;">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 13px;border-radius:var(--ap-r-card,14px);background:var(--pw-accent-soft,rgba(255,240,248,.94));border:1px solid var(--pw-line,rgba(255,208,230,.92));">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12.5px;">
          <span>待审 <b style="color:#b83464;">${pendingList.length}</b></span>
          <span style="opacity:.4;">·</span>
          <span>已同意 <b style="color:#196e4e;">${approvedCount}</b></span>
          <span style="opacity:.4;">·</span>
          <span>已回滚 <b style="color:#a83358;">${rejectedCount}</b></span>
          <span style="opacity:.4;">·</span>
          <span>快照 <b>${snaps.length}</b></span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="th-btn-primary th-rc-approve-all" ${pendingList.length ? '' : 'disabled'} style="padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;"><i class="fa-solid fa-check-double"></i> 全部同意</button>
          <button type="button" class="th-btn-sm th-rc-reject-all" ${pendingList.length ? '' : 'disabled'} style="padding:5px 12px;border-radius:999px;font-size:12px;cursor:pointer;"><i class="fa-solid fa-rotate-left"></i> 全部拒绝回滚</button>
          <button type="button" class="th-btn-sm th-rc-clear-all" style="padding:5px 11px;border-radius:999px;font-size:12px;cursor:pointer;">清空历史</button>
        </div>
      </div>

      <div role="tablist" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
        ${tabBtn('pending', '待审核', pendingList.length)}
        ${tabBtn('all', '全部记录', queue.length)}
        ${tabBtn('snapshots', '楼层快照', snaps.length)}
      </div>

      ${bodyHtml}
    </div>
  `;
}

export function openReviewCenterModal(replace = false): void {
  if (_rerenderTimer !== null) { window.clearTimeout(_rerenderTimer); _rerenderTimer = null; }
  const prevScroll = qs2<HTMLElement>('.th-rc-scroll');
  if (replace && prevScroll) _rcScrollTop = prevScroll.scrollTop;
  else if (!replace) _rcScrollTop = 0;

  const prevSearch = qs2<HTMLInputElement>('#th-rc-search-input');
  const hadSearchFocus = replace && !!prevSearch && prevSearch.ownerDocument.activeElement === prevSearch;
  const prevCaretStart = hadSearchFocus ? prevSearch.selectionStart : null;
  const prevCaretEnd = hadSearchFocus ? prevSearch.selectionEnd : null;

  _isRendering = true;
  try {
    openModal2('<i class="fa-solid fa-bell"></i> 变量审核与快照中心', buildReviewCenterHtml(), {
      maxWidth: '860px',
      replace,
      revive: () => openReviewCenterModal(true),
    });
  } finally {
    _isRendering = false;
  }

  ensureLiveSubscription();

  const body = qs2('.th-modal-body-2');
  if (!body) return;
  const newScroll = body.querySelector<HTMLElement>('.th-rc-scroll');
  if (newScroll && _rcScrollTop > 0) newScroll.scrollTop = _rcScrollTop;
  if (hadSearchFocus) {
    const newSearch = body.querySelector<HTMLInputElement>('#th-rc-search-input');
    if (newSearch) {
      newSearch.focus({ preventScroll: true });
      if (prevCaretStart !== null && prevCaretEnd !== null) {
        try { newSearch.setSelectionRange(prevCaretStart, prevCaretEnd); } catch { /* ignore */ }
      }
    }
  }

  const rerender = () => {
    const sc = body.querySelector<HTMLElement>('.th-rc-scroll');
    if (sc) _rcScrollTop = sc.scrollTop;
    openReviewCenterModal(true);
  };

  body.querySelectorAll('.th-rc-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-rc-tab') as ReviewTab | null;
      if (t) { _rcState.tab = t; _rcScrollTop = 0; rerender(); }
    });
  });

  body.querySelectorAll('.th-rc-grp').forEach(btn => {
    btn.addEventListener('click', () => {
      _rcState.groupFilter = btn.getAttribute('data-grp') || 'all';
      _rcScrollTop = 0;
      rerender();
    });
  });

  const searchEl = body.querySelector<HTMLInputElement>('#th-rc-search-input');
  searchEl?.addEventListener('compositionstart', () => { _rcComposing = true; });
  searchEl?.addEventListener('compositionend', e => {
    _rcComposing = false;
    _rcState.query = (e.target as HTMLInputElement).value;
    if (_searchTimer !== null) window.clearTimeout(_searchTimer);
    _searchTimer = window.setTimeout(rerender, 120);
  });
  searchEl?.addEventListener('input', e => {
    if (_rcComposing || (e as InputEvent).isComposing) return;
    _rcState.query = (e.target as HTMLInputElement).value;
    if (_searchTimer !== null) window.clearTimeout(_searchTimer);
    _searchTimer = window.setTimeout(rerender, 180);
  });

  body.querySelector('.th-rc-approve-all')?.addEventListener('click', () => {
    approveAllPending();
    toastr?.success?.('已同意全部待审核变量');
    rerender();
  });

  body.querySelector('.th-rc-reject-all')?.addEventListener('click', () => {
    const n = getPendingCount();
    if (!n) return;
    void thConfirm({
      title: '全部拒绝并回滚',
      message: `确定拒绝全部 ${n} 条待审核变动并回滚对应 MVU 变量？`,
      confirmText: '全部回滚',
      cancelText: '取消',
      danger: true,
    }).then(async ok => {
      if (!ok) return;
      try { await rejectAllPending(); } catch { /* ignore */ }
      renderCurrent();
      rerender();
    });
  });

  body.querySelector('.th-rc-clear-all')?.addEventListener('click', () => {
    void thConfirm({
      title: '清空审核与快照',
      message: '确定清空全部审核记录与历史快照？此操作不可撤销。',
      confirmText: '清空',
      cancelText: '取消',
      danger: true,
    }).then(ok => {
      if (!ok) return;
      clearReviewAll();
      rerender();
    });
  });

  body.querySelectorAll('.th-rc-act').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-rc-id') || '';
      const act = btn.getAttribute('data-act') || '';
      const item = getReviewQueue().find(x => x.id === id);
      if (!item) return;

      if (act === 'approve') {
        void applyReviewItem(id, 'approve').then(() => rerender());
        return;
      }
      if (act === 'reject') {
        void applyReviewItem(id, 'reject').then(() => { renderCurrent(); rerender(); });
        return;
      }
      if (act === 'edit') {
        const curVal = item.status === 'edited' && item.editedValue !== undefined ? item.editedValue : item.newValue;
        const isNum = typeof item.newValue === 'number' || typeof item.oldValue === 'number';
        const isObj = curVal !== null && typeof curVal === 'object';
        const initText = isObj ? JSON.stringify(curVal, null, 2) : String(curVal ?? '');
        void thPrompt({
          title: `修改变量：${item.path}`,
          message: isNum ? '请输入合法数字（将直接写回 MVU）：' : (isObj ? '请输入合法 JSON：' : '请输入修改后的值：'),
          value: initText,
          multiline: !isNum,
          rows: isObj ? 8 : 4,
        }).then(async val => {
          if (val == null) return;
          let parsed: any = val;
          if (isNum) {
            const n = Number(String(val).trim());
            if (!Number.isFinite(n)) { toastr?.warning?.('请输入有效数字'); return; }
            parsed = n;
          } else if (isObj) {
            try { parsed = JSON.parse(String(val)); } catch { toastr?.warning?.('JSON 格式无效'); return; }
          }
          await applyReviewItem(id, 'edit', parsed);
          renderCurrent();
          rerender();
        });
      }
    });
  });

  body.querySelectorAll('.th-rc-snap-restore').forEach(btn => {
    btn.addEventListener('click', () => {
      const sid = btn.getAttribute('data-sid') || '';
      if (!sid) return;
      void thConfirm({
        title: '覆盖恢复快照',
        message: '将用该历史快照覆盖当前楼层变量（覆盖前会自动保存一份保护快照），确定继续？',
        confirmText: '覆盖恢复',
        cancelText: '取消',
        danger: true,
      }).then(async ok => {
        if (!ok) return;
        try {
          await restoreSnapshot(sid);
          renderCurrent();
          toastr?.success?.('已恢复到所选楼层快照');
          rerender();
        } catch (err) {
          toastr?.error?.(`恢复楼层快照失败：${err instanceof Error ? err.message : String(err)}`);
        }
      });
    });
  });

  body.querySelectorAll('.th-rc-snap-del').forEach(btn => {
    btn.addEventListener('click', () => {
      const sid = btn.getAttribute('data-sid') || '';
      if (!sid) return;
      void thConfirm({
        title: '删除楼层快照',
        message: '确定永久删除这份楼层变量快照？删除后将无法恢复到该楼层状态。',
        confirmText: '确认删除',
        cancelText: '取消',
        danger: true,
      }).then(ok => {
        if (!ok) return;
        deleteSnapshot(sid);
        toastr?.info?.('已删除该楼层快照');
        rerender();
      });
    });
  });
}

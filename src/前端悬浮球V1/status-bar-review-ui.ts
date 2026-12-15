// status-bar-review-ui.ts — MVU 变量审核与快照抽屉事件与渲染模块
import { esc, escAttr, qs, qsa, qsRoot, __doc, __body, __win } from './lib/dom-utils';
import { thConfirm, thToast } from './lib/world/ui-kit';
import {
  approveAllPending, rejectAllPending, clearAll as clearReviewAll,
  getReviewQueue, getPendingCount, getSnapshots, applyReviewItem,
  deleteSnapshot, restoreSnapshot, subscribeReview,
} from './lib/variable-review';

export interface ReviewDrawerDeps {
  syncTopbarBottom: () => void;
  sigOpt: () => { signal?: AbortSignal };
  setReviewUnsub: (fn: (() => void) | null) => void;
  clearReviewUnsub?: () => void;
  getCurrentStatusData: () => Record<string, any> | null;
  getUserKey: (d: Record<string, any>) => string;
  refresetH: () => void;
}

export function bindReviewDrawer(deps: ReviewDrawerDeps): void {
  const { syncTopbarBottom, sigOpt: __sigOpt, getCurrentStatusData, getUserKey } = deps;
  let lastReviewPendingCount = getPendingCount();
  // 审核来源筛选当前值（'all' 或具体 source key）
  let reviewSourceFilter = 'all';
  function renderActiveReviewTab(): void {
    const tab = qs<HTMLElement>('.th-review-tab.active')?.getAttribute('data-tab') || 'review';
    if (tab === 'snapshot') renderSnapshotList();
    else renderReviewList();
  }
  // 铃铛按钮 → 切换审核面板显隐 + 首次展开时渲染内容（抽屉）
  (function bindReviewEvents() {
    const btn = qs('.th-btn-review');
    const panel = qs('.th-review-panel');
    if (!btn || !panel) return;
    // 初始与 resize 时同步 topbar 底沿高度到 wrapper CSS 变量
    syncTopbarBottom();
    // resize 必须挂父页 window：状态栏 DOM 在父页，iframe 收不到父页视口缩放
    __win.addEventListener('resize', syncTopbarBottom, __sigOpt());
    window.addEventListener('th:topbar-resize', syncTopbarBottom as EventListener, __sigOpt());
    const setOpen = (open: boolean) => {
      if (open) {
        // 打开审核抽屉时先收起顶栏菜单浮层，避免两者重叠
        const mp = qs<HTMLElement>('.th-menu-popover');
        if (mp && mp.style.display !== 'none') { mp.style.display = 'none'; qs('.th-btn-menu')?.classList.remove('active'); }
        // 打开：先把 panel 挂回渲染态（display:flex）作为起点，下一帧再加 .shown 触发滑入动画
        syncTopbarBottom();
        panel.classList.add('open');
        btn.classList.add('active');
        btn.setAttribute('aria-expanded', 'true');
        renderActiveReviewTab();
        const raf = typeof __win.requestAnimationFrame === 'function'
          ? __win.requestAnimationFrame.bind(__win)
          : (cb: FrameRequestCallback) => __win.setTimeout(() => cb(Date.now()), 16);
        raf(() => raf(() => { if (panel.classList.contains('open')) panel.classList.add('shown'); }));
      } else {
        // 关闭：不动画，直接从渲染树移除（CSS display:none），彻底无 transform 残留
        panel.classList.remove('shown', 'open');
        btn.classList.remove('active');
        btn.setAttribute('aria-expanded', 'false');
      }
    };
    btn.addEventListener('click', () => {
      setOpen(!panel.classList.contains('open'));
    });
    // 抽屉关闭：× 按钮 + Esc
    qs('.th-review-panel-close')?.addEventListener('click', () => setOpen(false));
    __doc.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && panel.classList.contains('open')) {
        if (__doc.querySelector('.th-review-edit-modal, .th-tap-overlay, .th-dlg-overlay:not([aria-hidden="true"])')) return;
        const ov2 = __doc.querySelector<HTMLElement>('.th-modal-overlay-2');
        if (ov2 && ov2.style.display !== 'none') return;
        setOpen(false);
        e.preventDefault();
        e.stopPropagation();
      }
    }, __sigOpt());
    // tab 切换
    qsa('.th-review-tab').forEach(t => {
      t.addEventListener('click', function(this: HTMLElement) {
        const tab = this.getAttribute('data-tab');
        qsa('.th-review-tab').forEach(x => x.classList.remove('active'));
        this.classList.add('active');
        const rl = qs('.th-review-list');
        const sl = qs('.th-snapshot-list');
        const sf = qs('.th-review-source-filter');
        if (tab === 'snapshot') { if (rl) rl.style.display = 'none'; if (sl) sl.style.display = ''; if (sf) sf.style.display = 'none'; renderSnapshotList(); }
        else { if (rl) rl.style.display = ''; if (sl) sl.style.display = 'none'; renderReviewList(); }
      });
    });
    // 全部同意 / 全部拒绝 / 清空全部（破坏性动作接入二次确认）
    qs('.th-review-approve-all')?.addEventListener('click', () => { approveAllPending(); renderActiveReviewTab(); });
    qs('.th-review-reject-all')?.addEventListener('click', async () => {
      const n = getPendingCount();
      if (!n) return;
      if (!await thConfirm({ title: '全部拒绝并回滚', message: `确定拒绝全部 ${n} 条待审核变更并回滚对应变量？`, confirmText: '全部回滚', danger: true })) return;
      try { await rejectAllPending(); } catch(e) { void e; }
      renderActiveReviewTab();
    });
    qs('.th-review-clear-all')?.addEventListener('click', async () => {
      if (!await thConfirm({ title: '清空审核与快照', message: '确定清空全部审核记录与历史快照？此操作不可撤销。', confirmText: '清空', danger: true })) return;
      clearReviewAll();
      renderActiveReviewTab();
    });
    // 审核列表事件委托（✓/✗/修改/跳 NPC）
    const list = qs('.th-review-list');
    if (list) {
      list.addEventListener('click', async (e) => {
        const target = e.target as HTMLElement;
        const btn = target.closest<HTMLElement>('[data-action]');
        if (!btn) return;
        const itemEl = btn.closest<HTMLElement>('.th-review-item');
        if (!itemEl) return;
        const id = itemEl.getAttribute('data-id') || '';
        const action = btn.getAttribute('data-action') || '';
        const queue = getReviewQueue();
        const item = queue.find(i => i.id === id);
        if (!item) return;
        if (action === 'approve') {
          try { await applyReviewItem(id, 'approve'); } catch(e) { void e; }
        } else if (action === 'reject') {
          try { await applyReviewItem(id, 'reject'); } catch(e) { void e; }
        } else if (action === 'edit') {
          showReviewEditModal(id, item);
          return;
        } else if (action === 'jump-npc') {
          jumpToNpc(btn.getAttribute('data-npc') || '');
          return;
        }
        renderActiveReviewTab();
      });
    }
    // 快照列表事件委托（覆盖 / 删除）
    const slist = qs('.th-snapshot-list');
    if (slist) {
      slist.addEventListener('click', async (e) => {
        const target = e.target as HTMLElement;
        const btn = target.closest<HTMLElement>('[data-snap-action]');
        if (!btn) return;
        const itemEl = btn.closest<HTMLElement>('.th-snapshot-item');
        if (!itemEl) return;
        const id = itemEl.getAttribute('data-id') || '';
        const action = btn.getAttribute('data-snap-action') || '';
        if (action === 'restore') {
          if (!await thConfirm({ title: '覆盖恢复快照', message: '将用该历史快照覆盖当前楼层变量（覆盖前会自动备份当前状态为保护快照），确定继续？', confirmText: '覆盖恢复', danger: true })) return;
          try { await restoreSnapshot(id); toastr?.success?.('已恢复到所选楼层快照'); }
          catch(err) { toastr?.error?.(`恢复快照失败：${err instanceof Error ? err.message : String(err)}`); }
        } else if (action === 'delete') {
          if (!await thConfirm({ title: '删除楼层快照', message: '确定永久删除这份楼层快照？删除后将无法恢复到该楼层状态。', confirmText: '确认删除', danger: true })) return;
          deleteSnapshot(id);
        }
        renderSnapshotList();
      });
    }
    // 订阅 review 队列变化 → 实时更新 badge + 当前 tab 内容（保存退订函数供 destroy 清理）
    try { deps.clearReviewUnsub?.(); } catch (e) { void e; }
    deps.setReviewUnsub(subscribeReview(() => { updateReviewBadge(); if (panel.classList.contains('open')) renderActiveReviewTab(); }));
    updateReviewBadge();
  })();
  // 更新铃铛 badge（pending 数 + 有 pending 时脉动 + 全部完成态）
  function updateReviewBadge(): void {
    const btn = qs('.th-btn-review');
    const badge = qs('.th-review-badge');
    const count = qs('.th-review-pending-count');
    if (!btn || !badge) return;
    const n = getPendingCount();
    const wasPending = lastReviewPendingCount > 0;
    if (n > 0) {
      badge.style.display = '';
      badge.textContent = String(n);
      btn.classList.add('has-pending');
      btn.classList.remove('reviewed-all');
    } else {
      badge.style.display = 'none';
      btn.classList.remove('has-pending');
      if (wasPending) {
        btn.classList.remove('reviewed-all');
        void btn.offsetWidth;
        btn.classList.add('reviewed-all');
        window.setTimeout(() => btn.classList.remove('reviewed-all'), 1500);
      }
    }
    lastReviewPendingCount = n;
    if (count) count.textContent = n > 0 ? String(n) : '';
  }
  // 渲染审核列表（path + 旧值→新值 + diff 色 + 4 个按钮 + 跳 NPC）
  function renderReviewList(): void {
    const list = qs('.th-review-list');
    const empty = qs('.th-review-empty');
    if (!list || !empty) return;
    // 先渲染来源筛选条（动态显示有审核项的来源）
    renderReviewSourceFilter();
    const queue = getReviewQueue();
    if (!queue.length) {
      list.innerHTML = '';
      empty.style.display = '';
      empty.textContent = '都批完啦，好乖';
      return;
    }
    // 按当前来源筛选过滤
    const filtered = reviewSourceFilter === 'all' ? queue : queue.filter(it => getReviewSource(it.path) === reviewSourceFilter);
    if (!filtered.length) {
      list.innerHTML = '';
      empty.style.display = '';
      empty.textContent = `「${reviewSourceLabel(reviewSourceFilter)}」都批完啦，好乖`;
      return;
    }
    empty.style.display = 'none';
    const sorted = filtered.slice().sort((a, b) => b.timestamp - a.timestamp);
    list.innerHTML = sorted.slice(0, 50).map(item => {
      const path = esc(item.path);
      const oldV = esc(formatReviewVal(item.oldValue));
      const newV = esc(formatReviewVal(item.newValue));
      let diffHtml = '';
      if (typeof item.diff === 'number') {
        const cls = item.diff > 0 ? 'pos' : item.diff < 0 ? 'neg' : 'zero';
        const sign = item.diff > 0 ? '+' : '';
        diffHtml = `<span class="th-review-item-diff ${cls}">${sign}${item.diff}</span>`;
      }
      const npc = parseNpcFromPath(item.path);
      const jumpBtn = npc ? `<button class="th-review-item-btn th-btn-jump-npc" data-action="jump-npc" data-npc="${esc(npc)}" title="查看 ${esc(npc)} 详情">👤</button>` : '';
      return `<div class="th-review-item status-${item.status}" data-id="${item.id}"><span class="th-review-item-path" title="${path}">${path}</span>${diffHtml}<div class="th-review-item-old" title="原值: ${oldV}">${oldV}</div><span class="th-review-item-arrow">→</span><div class="th-review-item-new" title="新值: ${newV}">${newV}</div><div class="th-review-item-actions">${jumpBtn}<button class="th-review-item-btn th-btn-approve" data-action="approve" title="同意"><svg class="th-rr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></button><button class="th-review-item-btn th-btn-reject" data-action="reject" title="拒绝"><svg class="th-rr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 6.5l-11 11M6.5 6.5l11 11"/></svg></button><button class="th-review-item-btn th-btn-edit" data-action="edit" title="修改新值"><svg class="th-rr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button></div></div>`;
    }).join('');
  }
  // 渲染来源筛选条 — 全部/世界信息/主角/各NPC(动态)/其他
  function renderReviewSourceFilter(): void {
    const bar = qs('.th-review-source-filter');
    if (!bar) return;
    const queue = getReviewQueue();
    if (!queue.length) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
    // 统计各来源条目数(保留顺序:世界信息/主角/各NPC按出现顺序/其他)
    const counts = new Map<string, number>();
    const npcOrder: string[] = [];
    for (const it of queue) {
      const src = getReviewSource(it.path);
      counts.set(src, (counts.get(src) || 0) + 1);
      if (src.startsWith('npc:') && !npcOrder.includes(src)) npcOrder.push(src);
    }
    const chips: {key:string;label:string}[] = [{key:'all',label:'全部'}];
    if (counts.has('world')) chips.push({key:'world',label:'世界信息'});
    if (counts.has('user')) chips.push({key:'user',label:'主角'});
    for (const nk of npcOrder) chips.push({key:nk,label:reviewSourceLabel(nk)});
    if (counts.has('other')) chips.push({key:'other',label:'其他'});
    bar.style.display = '';
    bar.innerHTML = chips.map(c => {
      const cnt = c.key === 'all' ? queue.length : (counts.get(c.key) || 0);
      const active = c.key === reviewSourceFilter ? ' active' : '';
      return `<button class="th-review-src-chip${active}" data-src="${escAttr(c.key)}" type="button">${esc(c.label)}<span class="th-review-src-cnt">${cnt}</span></button>`;
    }).join('');
    // 绑定点击(每次渲染重绑,条目少无性能问题)
    qsa('.th-review-src-chip').forEach(chip => chip.addEventListener('click', function(this:HTMLElement){
      reviewSourceFilter = this.getAttribute('data-src') || 'all';
      renderReviewList();
    }));
  }
  // 渲染快照列表
  function renderSnapshotList(): void {
    const list = qs('.th-snapshot-list');
    const empty = qs('.th-review-empty');
    if (!list || !empty) return;
    const snaps = getSnapshots();
    if (!snaps.length) {
      list.innerHTML = '';
      empty.style.display = '';
      empty.textContent = '还没封存时光呢';
      return;
    }
    empty.style.display = 'none';
    empty.textContent = '都批完啦，好乖';
    list.innerHTML = snaps.slice().reverse().map(s => {
      const time = new Date(s.timestamp).toLocaleString('zh-CN', { hour12: false });
      return `<div class="th-snapshot-item" data-id="${s.id}"><div class="th-snapshot-item-info"><span class="th-snapshot-item-time">${time}</span><span class="th-snapshot-item-floor">#${s.messageId}</span></div><div class="th-snapshot-item-actions"><button class="th-snapshot-item-btn th-snapshot-btn-restore" data-snap-action="restore" type="button">覆盖</button><button class="th-snapshot-item-btn th-snapshot-btn-delete" data-snap-action="delete" type="button">删除</button></div></div>`;
    }).join('');
  }
  // edit modal——点修改按钮时弹出
  function showReviewEditModal(id: string, item: any): void {
    __doc.querySelector('.th-review-edit-modal')?.remove();
    const overlay = __doc.createElement('div');
    overlay.className = 'th-review-edit-modal';
    overlay.innerHTML = `<div class="th-review-edit-modal-content"><div class="th-review-edit-modal-title">修改变量新值</div><div class="th-review-edit-modal-path">${esc(item.path)}</div><div class="th-review-edit-modal-row"><label>原值</label><span class="th-review-edit-old">${esc(formatReviewVal(item.oldValue))}</span></div><div class="th-review-edit-modal-row th-review-edit-modal-row-stack"><label>新值</label><textarea class="th-review-edit-input th-edit-textarea" rows="6">${esc(formatReviewVal(item.newValue))}</textarea></div><div class="th-review-edit-modal-actions"><button class="th-mini-btn th-review-edit-cancel" type="button">取消</button><button class="th-mini-btn th-review-edit-confirm" type="button">确认</button></div></div>`;
    __body.appendChild(overlay);
    const input = qsRoot<HTMLTextAreaElement>('.th-review-edit-input', overlay);
    if (input) { input.focus(); input.setSelectionRange(0, input.value.length); }
    const close = () => {
      __doc.removeEventListener('keydown', onEditEsc, true);
      overlay.remove();
      renderReviewList();
    };
    const onEditEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    };
    __doc.addEventListener('keydown', onEditEsc, { capture: true, signal: deps.sigOpt()?.signal });
    qsRoot('.th-review-edit-cancel', overlay)?.addEventListener('click', close);
    qsRoot('.th-review-edit-confirm', overlay)?.addEventListener('click', async () => {
      const newValRaw = input?.value ?? '';
      let parsed: any = newValRaw;
      const isNumField = typeof item.newValue === 'number' || (item.newValue === undefined && typeof item.oldValue === 'number');
      if (isNumField) {
        const trimmed = newValRaw.trim();
        const n = trimmed === '' ? Number.NaN : Number(trimmed);
        if (!Number.isFinite(n)) {
          thToast('请输入有效的数字', 'error');
          return;
        }
        parsed = n;
      } else if (typeof item.newValue === 'boolean' || (item.newValue === undefined && typeof item.oldValue === 'boolean')) {
        parsed = newValRaw.trim() === 'true';
      } else if (item.newValue !== null && typeof item.newValue === 'object') {
        try {
          parsed = JSON.parse(newValRaw);
        } catch {
          thToast('JSON 格式有误，请修正后再确认保存', 'error');
          return;
        }
      }
      try { await applyReviewItem(id, 'edit', parsed); } catch(e) { void e; }
      close();
    });
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  }
  // 跳到状态栏里的 NPC 卡（scrollIntoView + 临时高亮 2s）
  function jumpToNpc(npcName: string): void {
    if (!npcName) return;
    const cards = qsa<HTMLElement>('.th-npc-card');
    let target: HTMLElement | null = null;
    for (const c of cards) {
      const name = c.querySelector('.th-npc-name')?.textContent?.trim() || '';
      if (name === npcName) { target = c; break; }
    }
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('th-npc-card-flash');
    setTimeout(() => target?.classList.remove('th-npc-card-flash'), 2000);
  }
  // 从 path 解析 NPC 名
  function parseNpcFromPath(path: string): string {
    const parts = path.split('.');
    if (parts.length >= 2 && (parts[0] === '角色' || parts[0] === 'NPC' || parts[0] === '角色卡')) {
      return parts[1];
    }
    return '';
  }
  // 从 path 推断审核变量来源分类
  // 返回 source key：'world'(世界信息) / 'user'(主角) / `npc:<名>`(某NPC) / 'other'(其他)
  function getReviewSource(path: string): string {
    if (!path) return 'other';
    const parts = path.split('.');
    const head = parts[0];
    if (head === '世界信息') return 'world';
    if (head === '角色' || head === 'NPC' || head === '角色卡') {
      return parts[1] ? `npc:${parts[1]}` : 'other';
    }
    // 主角键：当前数据 userKey 开头
    const cd = getCurrentStatusData();
    if (cd) {
      const uk = getUserKey(cd);
      if (uk && (head === uk || path.startsWith(uk + '.'))) return 'user';
    }
    return 'other';
  }
  // source key → 显示标签
  function reviewSourceLabel(key: string): string {
    if (key === 'world') return '世界信息';
    if (key === 'user') return '主角';
    if (key === 'other') return '其他';
    if (key.startsWith('npc:')) return key.slice(4);
    return key;
  }
  // 格式化变量值显示（保留完整内容，CSS 控制截断 + title hover 看完整）
  function formatReviewVal(v: unknown): string {
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (typeof v === 'bigint') return `${v}n`;
    if (typeof v === 'symbol') return v.toString();
    if (typeof v === 'function') return '[Function]';
    try {
      return JSON.stringify(v) ?? String(v);
    } catch {
      return Object.prototype.toString.call(v);
    }
  }
}

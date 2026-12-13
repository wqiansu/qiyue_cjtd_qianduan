import { esc, escAttr, qs, qs2, qsa, __doc } from '../lib/dom-utils';
import { openModal2, closeModal2, closeAllModal2 } from '../lib/status-bar-bridge';
import { safeGetWorldbook, getRoot } from '../lib/tavern-api';
import { getCharWorldbookList } from './managed-modal-helpers';
import { AI_SUMMARY_SYSTEM_PROMPT, MANAGED_CFG, type ManagedKind, type AiSummaryPrompt, type AiSummaryPromptKind } from '../lib/config';
import {
  getTasks, addTask, removeTask, moveTask, updateTask, clearTasks,
  getIncrEnabled, setIncrEnabled, isIncrChanged, recordIncrSent, clearIncrMap,
  getLastPromptId, setLastPromptId,
  getLastDrillBook, setLastDrillBook,
  getAiStyleSuffix,
  getPlans, savePlan, deletePlan,
  type AiTask,
} from '../lib/ai-summary-store';
import { getAllAsSummaryPrompts } from '../lib/prompt-registry';
import { openPromptSettings } from './prompt-settings';
import { buildSummaryEnvelopeSchema, validateSummaryData, SUMMARY_EXTRACT_ACTION_ID, normalizeItems, repairSummaryJson, type NormalizedItem } from '../lib/ai-summary-schema';
import { requestJsonWithRetry, isJsonEnvelopeSuccess } from '../lib/json-envelope';
import { compilePromptGroup, readPromptGroup, type PromptSegment } from '../lib/prompt-composer';
import { resolveGenerateApiConfig } from '../lib/preset-env';
import { getManagedItems, addManagedItem } from '../lib/managed-store';
import { thConfirm } from '../lib/world/ui-kit';
import { getSnapshots, rollbackSnapshot, deleteSnapshot, pushSnapshot, clearSnapshots } from '../lib/ai-snapshots';
import { writeInitialItemsForKind, type InitialWriteItem, type InitialWriteMode } from './stash-io';
import {
  normalizeModelMessages,
  sanitizeSamplingForModel,
  normalizeWireJsonSchema,
  isWireSchemaFallbackCached,
  rememberWireSchemaFallback,
  isWireSchemaRejectionError,
  type NormalizeModelMessagesResult,
} from '../lib/world/model-capabilities';

function allPrompts(): AiSummaryPrompt[] {
  return getAllAsSummaryPrompts();
}
function promptById(id: string): AiSummaryPrompt | undefined {
  return allPrompts().find(p => p.id === id);
}

type WbSource = '全部' | '全局' | '角色卡';
type WbBookInfo = { name: string; source: WbSource; loaded?: boolean; entries?: { name: string; enabled: boolean; contentLen: number; content?: string }[] };

function listWorldbooks(): WbBookInfo[] {
  const out: WbBookInfo[] = [];
  const seen = new Set<string>();
  const push = (name: string, src: WbSource) => { if (name && !seen.has(name)) { seen.add(name); out.push({ name, source: src }); } };
  try { getCharWorldbookList().forEach(n => push(n, '角色卡')); } catch (e) { void e; }
  try {
    const w = window as any;
    const fn = (typeof w.getGlobalWorldbookNames === 'function' ? w.getGlobalWorldbookNames : null) || (() => []);
    (fn() as string[]).forEach(n => push(n, '全局'));
  } catch (e) { void e; }
  try {
    const w = window as any;
    const fn = (typeof w.getWorldbookNames === 'function' ? w.getWorldbookNames : null) || (() => []);
    (fn() as string[]).forEach(n => push(n, '全部'));
  } catch (e) { void e; }
  return out;
}

type PanelState = {
  books: WbBookInfo[];
  drillBook: string | null;
  selectedEntries: Set<string>;
  promptId: string;
  searchQ: string;
  searchHits: Set<string>;
  searchBooks: Set<string>;
};

function freshState(): PanelState {
  const prompts = allPrompts();
  const last = getLastPromptId();
  const promptId = (last && prompts.some(p => p.id === last)) ? last : (prompts[0]?.id ?? '');
  const books = listWorldbooks();
  const lastDrill = getLastDrillBook();
  const drillBook = (lastDrill && books.some(b => b.name === lastDrill)) ? lastDrill : null;
  return { books, drillBook, selectedEntries: new Set(), promptId, searchQ: '', searchHits: new Set(), searchBooks: new Set() };
}

let ST: PanelState = freshState();
let _imeComposing = false;
let _listScroll = 0;

export function openAiSummarize(): void {
  ST = freshState();
  renderPanel();
  if (ST.drillBook) {
    const b = ST.books.find(x => x.name === ST.drillBook);
    if (b && !b.loaded) { void loadBook(b).then(() => { if (ST.drillBook === b.name) rerenderBody(); }); }
  }
}

function renderPanel(): void {
  const html = `
  <div class="th-ai-sum" style="padding:14px;display:flex;flex-direction:column;gap:12px">
    <div class="th-ai-actions" style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;align-items:center">
      <span style="flex:1;font-size:12px;color:var(--tx3)">选条目→加入任务池→发送并注入。AI 总结使用内置提取提示词，不携带酒馆预设/世界书。</span>
      <button class="th-btn th-btn-mini" id="th-ai-add" disabled><i class="fa-solid fa-plus"></i> 加入任务池</button>
      <button class="th-btn th-btn-mini" id="th-ai-preview" title="预览最终拼装文本（人格+系统+风格+约束+条目原文）"><i class="fa-solid fa-eye"></i> 发送前预览</button>
      <button class="th-btn" id="th-ai-close">关闭</button>
      <button class="th-btn th-btn-primary" id="th-ai-send"><i class="fa-solid fa-paper-plane"></i> 发送并注入</button>
    </div>
    <div class="th-ai-cols" style="display:grid;grid-template-columns:1fr 1fr;gap:14px;height:min(440px,56vh)">
      ${renderSelector()}
      ${renderTaskpool()}
    </div>
  </div>`;
  openModal2('AI 总结注入', html, { reset: true, revive: renderPanel });
  bindPanelEvents();
}

function renderSelector(): string {
  const prompts = allPrompts();
  const promptOpts = prompts.map(p =>
    `<option value="${escAttr(p.id)}">${esc(p.label)}${p.isBuiltin ? '' : '（自定义）'}</option>`).join('');

  const inDrill = ST.drillBook != null;
  const head = `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <span style="font-weight:700;color:var(--pink);font-size:13px">① 世界书条目</span>
      <span style="color:var(--tx3);font-size:11px">${inDrill ? '勾选条目 → 加入任务池' : '点世界书进入查看条目'}</span>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <span style="color:var(--tx2);font-size:13px">提示词：</span>
      <select id="th-ai-prompt" class="th-edit-select" style="max-width:200px">${promptOpts}</select>
      <button class="th-btn th-btn-mini" id="th-ai-prompt-edit" title="管理提示词"><i class="fa-solid fa-pen"></i></button>
    </div>
    <label style="display:flex;gap:6px;align-items:center;font-size:12px;color:var(--tx2);cursor:pointer" title="开启后，内容未变更的条目会跳过发送（按上次结果保留）">
      <input type="checkbox" id="th-ai-incr" ${getIncrEnabled() ? 'checked' : ''}> 增量模式（仅发送内容有变更的条目）
      <a id="th-ai-incr-clear" style="color:var(--tx3);font-size:11px;cursor:pointer;margin-left:auto">清除记录</a>
    </label>
    <input id="th-ai-search" class="th-edit-input" style="width:100%;font-size:12px" placeholder="${inDrill ? '在本世界书内搜索条目…' : '搜索世界书 / 条目（命中的世界书才会显示）'}" value="${escAttr(ST.searchQ)}">`;

  const body = inDrill ? renderEntriesView() : renderBooksView();
  return `<div class="th-ai-sel" style="display:flex;flex-direction:column;gap:10px;min-height:0">
    ${head}
    <div class="th-ai-body" style="display:flex;flex-direction:column;flex:1;min-height:0">${body}</div>
  </div>`;
}

function renderBooksView(): string {
  const q = ST.searchQ.trim();
  const books = q ? ST.books.filter(b => ST.searchBooks.has(b.name)) : ST.books;
  const rows = books.map(b => {
    const srcColor = b.source === '角色卡' ? 'var(--pink)' : b.source === '全局' ? 'var(--mint)' : 'var(--sky)';
    const hitCnt = q ? (b.entries?.filter(e => ST.searchHits.has(`${b.name}::${e.name}`)).length || 0) : 0;
    const selCnt = ST.selectedEntries.size ? Array.from(ST.selectedEntries).filter(k => k.startsWith(b.name + '::')).length : 0;
    return `<div class="th-ai-book" data-book="${escAttr(b.name)}">
      <div class="th-ai-book-head" data-act="enter" style="display:flex;align-items:center;gap:8px;padding:9px 10px;background:var(--bg3);border-radius:10px;cursor:pointer">
        <i class="fa-solid fa-book" style="color:${srcColor}"></i>
        <span style="flex:1">${esc(b.name)}</span>
        ${selCnt ? `<span style="font-size:11px;color:var(--mint)">已选 ${selCnt}</span>` : ''}
        ${hitCnt ? `<span style="font-size:11px;color:var(--pink)">命中 ${hitCnt}</span>` : ''}
        <span style="font-size:11px;color:var(--tx3)">${b.source}</span>
        <i class="fa-solid fa-chevron-right" style="font-size:11px;color:var(--tx3)"></i>
      </div>
    </div>`;
  }).join('');
  const empty = q ? '<div style="padding:14px;color:var(--tx3);font-size:12px;text-align:center">无命中的世界书</div>'
    : '<div style="padding:14px;color:var(--tx3);font-size:12px;text-align:center">没有可用世界书</div>';
  return `<div class="th-ai-books" style="display:grid;gap:6px;flex:1;overflow:auto;min-height:120px;padding-right:4px">${rows || empty}</div>`;
}

function renderEntriesView(): string {
  const b = ST.books.find(x => x.name === ST.drillBook);
  const backBar = `<div style="display:flex;align-items:center;gap:8px">
      <button class="th-btn th-btn-mini" id="th-ai-back"><i class="fa-solid fa-chevron-left"></i> 返回世界书列表</button>
      <span style="font-weight:600;font-size:13px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><i class="fa-solid fa-book" style="color:var(--pink)"></i> ${esc(ST.drillBook || '')}</span>
    </div>`;
  return `<div style="display:flex;flex-direction:column;gap:8px;flex:1;min-height:0">
    ${backBar}
    <div class="th-ai-books" style="display:grid;gap:6px;flex:1;overflow:auto;min-height:120px;padding-right:4px">${b ? renderBookEntries(b) : ''}</div>
  </div>`;
}

function renderBookEntries(b: WbBookInfo): string {
  if (!b.loaded) return `<div style="padding:10px;color:var(--tx3);font-size:12px">搅匀甜蜜中…</div>`;
  const q = ST.searchQ.trim().toLowerCase();
  let entries = b.entries || [];
  if (q) entries = entries.filter(e => e.name.toLowerCase().includes(q));
  if (!entries.length) return `<div style="padding:10px;color:var(--tx3);font-size:12px">${q ? '（无匹配条目）' : '（无条目）'}</div>`;
  const rows = entries.map(e => {
    const key = `${b.name}::${e.name}`;
    const checked = ST.selectedEntries.has(key) ? 'checked' : '';
    const offCls = e.enabled ? '' : ' th-ai-entry-off';
    const hitCls = ST.searchHits.has(key) ? ' th-ai-hit' : '';
    return `<label class="th-ai-entry${offCls}${hitCls}" data-entry-key="${escAttr(key)}" style="display:flex;align-items:center;gap:8px;padding:5px 10px;font-size:13px;cursor:pointer">
      <input type="checkbox" data-act="entry" data-key="${escAttr(key)}" ${checked}>
      <span style="flex:1">${esc(e.name)}</span>
      <span style="font-size:11px;color:var(--tx3)">${e.contentLen}字</span>
    </label>`;
  }).join('');
  return `<div class="th-ai-entries" style="padding:4px 0">
    <div style="padding:4px 10px;display:flex;gap:12px;font-size:12px">
      <a data-act="all" data-book="${escAttr(b.name)}" style="cursor:pointer;color:var(--pink)">全选</a>
      <a data-act="none" data-book="${escAttr(b.name)}" style="cursor:pointer;color:var(--tx3)">反选</a>
    </div>
    ${rows}
  </div>`;
}

function renderTaskpool(): string {
  const tasks = getTasks();
  const cnt = tasks.length;
  const buckets = new Map<AiSummaryPromptKind, number>();
  for (const t of tasks) buckets.set(t.kind, (buckets.get(t.kind) || 0) + 1);
  const bucketStr = Array.from(buckets.entries()).map(([k, n]) => `${MANAGED_CFG[k as ManagedKind].label}×${n}`).join(' / ') || '空';
  const rows = tasks.map((t) => {
    const p = promptById(t.promptId);
    return `<div class="th-ai-task" data-tid="${escAttr(t.taskId)}" style="display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;padding:8px 10px;background:var(--bg3);border-radius:10px">
      <div style="display:flex;flex-direction:column;gap:2px">
        <button class="th-icon-btn" data-act="up" title="上移"><i class="fa-solid fa-chevron-up" style="font-size:10px"></i></button>
        <button class="th-icon-btn" data-act="down" title="下移"><i class="fa-solid fa-chevron-down" style="font-size:10px"></i></button>
      </div>
      <div style="min-width:0">
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <i class="${MANAGED_CFG[t.kind as ManagedKind].icon}" style="color:var(--pink)"></i>
          <span style="font-weight:600">${esc(t.entryName)}</span>
          <span style="font-size:11px;color:var(--tx3)">${esc(p?.label || '?')} · ${esc(t.book)}</span>
        </div>
        <input class="th-edit-input th-ai-task-instr" data-act="instr" data-tid="${escAttr(t.taskId)}"
          placeholder="本任务备注指令（可选，如：更详细）" value="${escAttr(t.customInstruction)}"
          style="width:100%;margin-top:4px;font-size:12px">
      </div>
      <button class="th-icon-btn" data-act="del" title="删除"><i class="fa-solid fa-trash"></i></button>
    </div>`;
  }).join('');
  return `<div class="th-ai-pool" style="display:flex;flex-direction:column;gap:8px;min-height:0">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <span style="font-weight:700;color:var(--pink);font-size:13px">② 任务池</span>
      <span style="font-size:12px;color:var(--tx3)">${cnt} 个 · 分桶：${bucketStr}</span>
      <div style="margin-left:auto;display:flex;gap:6px">
        <button class="th-btn th-btn-mini" id="th-ai-plan-save" title="把当前任务池存为提取方案">存为方案</button>
        <button class="th-btn th-btn-mini" id="th-ai-plan-load" title="载入已存方案到任务池">载入方案</button>
        <button class="th-btn th-btn-mini" id="th-ai-pool-export" title="导出任务池为 JSON"><i class="fa-solid fa-file-export"></i></button>
        <button class="th-btn th-btn-mini" id="th-ai-pool-import" title="从 JSON 导入任务池"><i class="fa-solid fa-file-import"></i></button>
        <input type="file" id="th-ai-pool-file" accept=".json,application/json" style="display:none">
        ${cnt ? `<button class="th-btn th-btn-mini" id="th-ai-pool-clear">清空</button>` : ''}
      </div>
    </div>
    <div class="th-ai-tasks" style="display:grid;gap:6px;flex:1;overflow:auto;min-height:120px;padding-right:4px">
      ${rows || `<div style="padding:14px;color:var(--tx3);font-size:13px;text-align:center">任务池为空，从左侧选择世界书条目加入</div>`}
    </div>
  </div>`;
}

function bindSelectorEvents(): void {
  qs('#th-ai-add')?.addEventListener('click', onAddToPool);
  qs('#th-ai-prompt')?.addEventListener('change', e => {
    ST.promptId = (e.target as HTMLSelectElement).value;
    setLastPromptId(ST.promptId);
  });
  qs('#th-ai-prompt-edit')?.addEventListener('click', openPromptSettings);
  qs('#th-ai-incr')?.addEventListener('change', e => {
    setIncrEnabled(!!(e.target as HTMLInputElement).checked);
    toastr?.info?.((e.target as HTMLInputElement).checked ? '增量模式已开启' : '增量模式已关闭');
  });
  qs('#th-ai-incr-clear')?.addEventListener('click', () => {
    clearIncrMap(); toastr?.success?.('已清除增量记录（下次将全量发送）');
  });
  // 搜索框 — 跨所有书过滤条目/世界书名，命中自动展开高亮（防抖 + IME 中文输入保护）。
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  const searchInput = qs<HTMLInputElement>('#th-ai-search');
  searchInput?.addEventListener('compositionstart', () => { _imeComposing = true; });
  searchInput?.addEventListener('compositionend', (e) => {
    _imeComposing = false;
    const q = (e.target as HTMLInputElement).value;
    ST.searchQ = q;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { void onSearch(q); }, 220);
  });
  searchInput?.addEventListener('input', (e) => {
    const q = (e.target as HTMLInputElement).value;
    ST.searchQ = q;
    if (_imeComposing) return;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { void onSearch(q); }, 280);
  });

  const sel = qs<HTMLSelectElement>('#th-ai-prompt');
  if (sel && ST.promptId) sel.value = ST.promptId;

  bindBodyEvents();
}

function bindTaskpoolEvents(): void {
  qs('.th-ai-tasks')?.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const btn = t.closest('[data-act]') as HTMLElement | null;
    if (!btn) return;
    const tid = btn.getAttribute('data-tid') || btn.closest('.th-ai-task')?.getAttribute('data-tid');
    if (!tid) return;
    const act = btn.getAttribute('data-act');
    if (act === 'del') removeTask(tid);
    else if (act === 'up') moveTask(tid, -1);
    else if (act === 'down') moveTask(tid, 1);
    if (act === 'del' || act === 'up' || act === 'down') rerenderTaskpool();
  });
  qs('.th-ai-tasks')?.addEventListener('change', (e) => {
    const inp = e.target as HTMLInputElement;
    if (inp.dataset.act !== 'instr') return;
    updateTask(inp.dataset.tid!, { customInstruction: inp.value });
  });
  qs('#th-ai-pool-clear')?.addEventListener('click', () => {
    clearTasks(); rerenderTaskpool();
  });
  qs('#th-ai-pool-export')?.addEventListener('click', exportTaskpool);
  qs('#th-ai-pool-import')?.addEventListener('click', () => qs<HTMLInputElement>('#th-ai-pool-file')?.click());
  qs<HTMLInputElement>('#th-ai-pool-file')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) void importTaskpool(f);
    (e.target as HTMLInputElement).value = '';
  });
  qs('#th-ai-plan-save')?.addEventListener('click', onSavePlan);
  qs('#th-ai-plan-load')?.addEventListener('click', () => openLoadPlanModal(false));
}

function bindPanelEvents(): void {
  qs('#th-ai-close')?.addEventListener('click', () => { hideEntryPreview(); closeModal2(); });
  qs('#th-ai-send')?.addEventListener('click', () => { hideEntryPreview(); void onSend(); });
  qs('#th-ai-preview')?.addEventListener('click', () => { hideEntryPreview(); void openSendPreview(); });
  bindSelectorEvents();
  bindTaskpoolEvents();
}

function onSavePlan(): void {
  const tasks = getTasks();
  if (!tasks.length) { toastr?.warning?.('任务池为空，无法存为方案'); return; }
  const html = `<div style="padding:16px;display:flex;flex-direction:column;gap:12px">
    <div style="font-size:13px;color:var(--tx2)">为当前 ${tasks.length} 个任务的方案取个名字（同名覆盖）：</div>
    <input id="th-ai-plan-name" class="th-edit-input" placeholder="如：核心地点+主线事件" style="width:100%">
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn" id="th-ai-plan-save-cancel">取消</button>
      <button class="th-btn th-btn-primary" id="th-ai-plan-save-go">保存</button>
    </div>
  </div>`;
  openModal2('存为提取方案', html);
  qs('#th-ai-plan-save-cancel')?.addEventListener('click', closeModal2);
  qs('#th-ai-plan-save-go')?.addEventListener('click', () => {
    const name = (qs<HTMLInputElement>('#th-ai-plan-name')?.value || '').trim();
    if (!name) { toastr?.warning?.('请填方案名'); return; }
    const planTasks = getTasks().map(({ taskId, ...rest }) => { void taskId; return rest; });
    savePlan(name, planTasks);
    toastr?.success?.(`已存为方案「${name}」`);
    closeModal2();
  });
}

function openLoadPlanModal(replace = false): void {
  const plans = getPlans();
  const rows = plans.length ? plans.map(p => `<div class="th-ai-plan-row" style="display:flex;gap:8px;align-items:center;padding:8px 10px;background:var(--bg3);border-radius:8px">
    <div style="flex:1;min-width:0">
      <div style="font-weight:600;font-size:13px">${esc(p.name)}</div>
      <div style="font-size:11px;color:var(--tx3)">${p.tasks.length} 个任务</div>
    </div>
    <button class="th-btn th-btn-mini th-btn-primary" data-plan-load="${escAttr(p.id)}">载入</button>
    <button class="th-btn th-btn-mini" data-plan-del="${escAttr(p.id)}">删</button>
  </div>`).join('') : '<div style="padding:14px;color:var(--tx3);font-size:13px;text-align:center">暂无已存方案</div>';
  const html = `<div class="th-ai-plans" style="padding:14px;display:flex;flex-direction:column;gap:8px;max-height:70vh">
    <div style="font-size:13px;color:var(--tx2);line-height:1.6">载入方案会<b>清空当前任务池</b>并填入方案任务。</div>
    <div style="display:flex;flex-direction:column;gap:6px;overflow:auto;padding-right:4px">${rows}</div>
    <div style="display:flex;justify-content:flex-end"><button class="th-btn" id="th-ai-plan-load-close">关闭</button></div>
  </div>`;
  openModal2('载入提取方案', html, replace ? { replace: true } : undefined);
  qs('#th-ai-plan-load-close')?.addEventListener('click', closeModal2);
  qs('.th-ai-plans')?.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const loadBtn = t.closest('[data-plan-load]') as HTMLElement | null;
    const delBtn = t.closest('[data-plan-del]') as HTMLElement | null;
    if (loadBtn) {
      const id = loadBtn.getAttribute('data-plan-load')!;
      const plan = getPlans().find(p => p.id === id);
      if (!plan) return;
      clearTasks();
      for (const t2 of plan.tasks) addTask(t2);
      toastr?.success?.(`已载入方案「${plan.name}」（${plan.tasks.length} 个任务）`);
      closeModal2();
      rerenderTaskpool();
    } else if (delBtn) {
      const id = delBtn.getAttribute('data-plan-del')!;
      deletePlan(id);
      toastr?.success?.('已删除方案');
      openLoadPlanModal(true);
    }
  });
}

function exportTaskpool(): void {
  const tasks = getTasks();
  if (!tasks.length) { toastr?.warning?.('任务池为空，无可导出'); return; }
  try {
    const payload = JSON.stringify({ format: 'th-ai-taskpool-v1', tasks }, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const a = __doc.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ai任务池_${tasks.length}项.json`;
    __doc.body.appendChild(a); a.click(); __doc.body.removeChild(a);
    URL.revokeObjectURL(a.href);
    toastr?.success?.(`已导出 ${tasks.length} 个任务`);
  } catch (e) { toastr?.error?.('导出失败：' + (e instanceof Error ? e.message : String(e))); }
}

async function importTaskpool(file: File): Promise<void> {
  try {
    const text = await file.text();
    const obj = JSON.parse(text);
    const arr: any[] = Array.isArray(obj) ? obj : (Array.isArray(obj?.tasks) ? obj.tasks : null as any);
    if (!arr) { toastr?.error?.('文件格式不符（需任务数组或 {tasks:[...]}）'); return; }
    const validKinds = new Set<string>(['location', 'event', 'stash-item', 'stash-skill', 'stash-status', 'stash-clothing']);
    let added = 0;
    for (const t of arr) {
      if (!t || typeof t !== 'object') continue;
      if (!t.kind || !validKinds.has(t.kind) || !t.book || !t.entryName) continue;
      addTask({
        kind: t.kind, promptId: t.promptId || `builtin-${t.kind}`, book: String(t.book), entryName: String(t.entryName),
        content: '', customInstruction: t.customInstruction || '',
      });
      added++;
    }
    rerenderTaskpool();
    toastr?.success?.(`已导入 ${added} 个任务到任务池`);
  } catch (e) { toastr?.error?.('导入失败：' + (e instanceof Error ? e.message : String(e))); }
}

function refreshAddBtn(): void {
  const btn = qs<HTMLButtonElement>('#th-ai-add');
  if (btn) btn.disabled = ST.selectedEntries.size === 0;
}

async function enterBook(bookName: string): Promise<void> {
  const b = ST.books.find(x => x.name === bookName);
  if (b && !b.loaded) await loadBook(b);
  ST.drillBook = bookName;
  setLastDrillBook(bookName);
  _listScroll = 0;
  rerenderBody();
}

function toggleBookAll(bookName: string, selectAll: boolean): void {
  const b = ST.books.find(x => x.name === bookName);
  if (!b || !b.entries) return;
  for (const e of b.entries) {
    const key = `${bookName}::${e.name}`;
    if (selectAll) ST.selectedEntries.add(key); else ST.selectedEntries.delete(key);
  }
  rerenderBody();
  refreshAddBtn();
}

let _previewEl: HTMLElement | null = null;
function showEntryPreview(anchor: HTMLElement, key: string): void {
  const [book, entryName] = key.split('::');
  const b = ST.books.find(x => x.name === book);
  const e = b?.entries?.find(x => x.name === entryName);
  const content = (e?.content || '').trim();
  if (!content) return;
  hideEntryPreview();
  const el = __doc.createElement('div');
  el.className = 'th-ai-entry-preview';
  // Keep the source entry intact; constrain the preview box instead of silently dropping text.
  el.textContent = content;
  __doc.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  const w = 320;
  let left = r.right + 8;
  if (left + w > (__doc.documentElement.clientWidth || 9999)) left = Math.max(8, r.left - w - 8);
  el.style.left = `${left}px`;
  el.style.top = `${Math.max(8, r.top)}px`;
  el.style.maxWidth = `${w}px`;
  el.style.maxHeight = `${Math.max(180, Math.min(520, (__doc.defaultView?.innerHeight || 720) - 32))}px`;
  el.style.overflowY = 'auto';
  el.style.whiteSpace = 'pre-wrap';
  el.style.overflowWrap = 'anywhere';
  _previewEl = el;
}
function hideEntryPreview(): void {
  if (_previewEl) { try { _previewEl.remove(); } catch (e) { void e; } _previewEl = null; }
}

async function loadBook(b: WbBookInfo): Promise<void> {
  if (b.loaded) return;
  try {
    const entries = await safeGetWorldbook(b.name);
    b.entries = entries.map(e => ({ name: e.name, enabled: !!e.enabled, contentLen: (e.content || '').length, content: e.content || '' }));
  } catch (err) {
    console.warn('[ai-summarize] 读取世界书失败', b.name, err);
    b.entries = [];
  }
  b.loaded = true;
}

async function onSearch(q: string): Promise<void> {
  const query = q.trim().toLowerCase();
  ST.searchHits = new Set();
  ST.searchBooks = new Set();
  if (!query) { rerenderBody(); return; }
  if (ST.drillBook != null) { rerenderBody(); return; }
  for (const b of ST.books) {
    await loadBook(b);
    const bookNameHit = b.name.toLowerCase().includes(query);
    let anyEntryHit = false;
    for (const e of (b.entries || [])) {
      if (bookNameHit || e.name.toLowerCase().includes(query)) {
        ST.searchHits.add(`${b.name}::${e.name}`);
        anyEntryHit = true;
      }
    }
    if (bookNameHit || anyEntryHit) ST.searchBooks.add(b.name);
  }
  rerenderBody();
}

function onAddToPool(): void {
  const prompt = promptById(ST.promptId);
  if (!prompt) { toastr?.warning?.('请先选择提示词'); return; }
  if (!ST.selectedEntries.size) { toastr?.warning?.('请先勾选世界书条目'); return; }
  let added = 0;
  for (const key of ST.selectedEntries) {
    const [book, entryName] = key.split('::');
    const b = ST.books.find(x => x.name === book);
    const e = b?.entries?.find(x => x.name === entryName);
    if (!b || !e) continue;
    addTask({
      kind: prompt.kind, promptId: prompt.id, book, entryName,
      content: '',
      customInstruction: '',
    });
    added++;
  }
  ST.selectedEntries.clear();
  rerenderBody();
  rerenderTaskpool();
  refreshAddBtn();
  toastr?.success?.(`已加入 ${added} 个任务到任务池`);
}

function rerenderSelector(): void {
  const slot = qs('.th-ai-sel');
  if (slot) { slot.outerHTML = renderSelector(); bindSelectorEvents(); }
}
function rerenderBody(): void {
  const body = qs('.th-ai-body');
  if (!body) { rerenderSelector(); return; }
  body.innerHTML = ST.drillBook != null ? renderEntriesView() : renderBooksView();
  bindBodyEvents();
}
function bindBodyEvents(): void {
  const listEl = qs<HTMLElement>('.th-ai-books');
  if (listEl) {
    listEl.scrollTop = _listScroll;
    listEl.addEventListener('scroll', () => { _listScroll = listEl.scrollTop; });
  }
  qs('#th-ai-back')?.addEventListener('click', () => { ST.drillBook = null; setLastDrillBook(null); _listScroll = 0; rerenderBody(); });
  qs('.th-ai-books')?.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const enter = t.closest('[data-act="enter"]') as HTMLElement | null;
    if (enter) { await enterBook(enter.closest('.th-ai-book')!.getAttribute('data-book')!); return; }
    const allLink = t.closest('[data-act="all"]') as HTMLElement | null;
    if (allLink) { toggleBookAll(allLink.getAttribute('data-book')!, true); return; }
    const noneLink = t.closest('[data-act="none"]') as HTMLElement | null;
    if (noneLink) { toggleBookAll(noneLink.getAttribute('data-book')!, false); return; }
  });
  qs('.th-ai-books')?.addEventListener('change', (e) => {
    const cb = e.target as HTMLInputElement;
    if (cb.dataset.act !== 'entry') return;
    if (cb.checked) ST.selectedEntries.add(cb.dataset.key!); else ST.selectedEntries.delete(cb.dataset.key!);
    refreshAddBtn();
  });
  qs('.th-ai-books')?.addEventListener('mouseover', (e) => {
    const label = (e.target as HTMLElement).closest('[data-entry-key]') as HTMLElement | null;
    if (!label) return;
    const key = label.getAttribute('data-entry-key') || '';
    showEntryPreview(label, key);
  });
  qs('.th-ai-books')?.addEventListener('mouseout', (e) => {
    const label = (e.target as HTMLElement).closest('[data-entry-key]') as HTMLElement | null;
    if (label) hideEntryPreview();
  });
}
function rerenderTaskpool(): void {
  const slot = qs('.th-ai-pool');
  if (slot) { slot.outerHTML = renderTaskpool(); bindTaskpoolEvents(); }
}

// 用 generateRaw + ordered_prompts 不带酒馆预设/世界书/聊天历史
function getGenerateRaw(): ((cfg: any) => Promise<unknown>) | null {
  try {
    const w = window as any;
    if (typeof w.generateRaw === 'function') return w.generateRaw;
    const p = getRoot();
    if (p && typeof p.generateRaw === 'function') return p.generateRaw;
  } catch (e) { void e; }
  return null;
}

// 跨窗口取 injectPrompts（@types/function/inject.d.ts，window.TavernHelper 导出）
function getInjectPrompts(): ((p: any[], opts?: any) => { uninject: () => void }) | null {
  try {
    const w = window as any;
    if (typeof w.injectPrompts === 'function') return w.injectPrompts;
    const p = getRoot();
    if (p && typeof p.injectPrompts === 'function') return p.injectPrompts;
  } catch (e) { void e; }
  return null;
}

function getFn(name: string): any {
  try {
    const w = window as any;
    if (typeof w[name] === 'function') return w[name];
    const p = getRoot();
    if (p && typeof p[name] === 'function') return p[name];
  } catch (e) { void e; }
  return null;
}

function getCurrentCharName(): string {
  try {
    const fn = getFn('getCharData');
    const d = fn ? fn('current') : null;
    const name = d && (d.name || d.data?.name);
    if (name) return String(name);
  } catch (e) { void e; }
  return '';
}

function getRecentChatSummary(n = 5): string {
  try {
    const fn = getFn('getChatMessages');
    const lastIdFn = getFn('getLastMessageId');
    if (!fn) return '';
    const last = typeof lastIdFn === 'function' ? Number(lastIdFn()) : -1;
    const range = (last >= 0) ? `${Math.max(0, last - n + 1)}-${last}` : -1;
    const msgs = fn(range) as Array<{ name?: string; role?: string; message?: string }>;
    if (!Array.isArray(msgs) || !msgs.length) return '';
    return msgs.map(m => {
      const who = m.name || m.role || '?';
      const text = (m.message || '').replace(/\s+/g, ' ').trim();
      return text ? `${who}：${text.slice(0, 200)}` : '';
    }).filter(Boolean).join('\n');
  } catch (e) { void e; }
  return '';
}

type Bucket = { key?: string; kind: AiSummaryPromptKind; tasks: AiTask[] };
type BucketResult = {
  bucketKey?: string;
  kind: AiSummaryPromptKind;
  ok: boolean;
  error?: string;
  items: NormalizedItem[];
  taskIds: string[];
};

function bucketKeyOf(b: { key?: string; kind: AiSummaryPromptKind; tasks?: AiTask[] }): string {
  return b.key || `${b.kind}::${b.tasks?.[0]?.promptId || ''}`;
}

function bucketTasks(tasks: AiTask[]): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const t of tasks) {
    const key = `${t.kind}::${t.promptId || ''}`;
    if (!map.has(key)) map.set(key, { key, kind: t.kind, tasks: [] });
    map.get(key)!.tasks.push(t);
  }
  return Array.from(map.values());
}

async function loadTaskContents(tasks: AiTask[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const bookCache = new Map<string, any[]>();
  for (const t of tasks) {
    let entries = bookCache.get(t.book);
    if (!entries) {
      try { entries = await safeGetWorldbook(t.book); bookCache.set(t.book, entries); }
      catch (e) { console.warn('[ai-summarize] 读世界书失败', t.book, e); entries = []; bookCache.set(t.book, entries); }
    }
    const found = entries.find(e => e.name === t.entryName);
    out.set(t.taskId, found?.content || '');
  }
  return out;
}

function buildBucketInput(bucket: Bucket, contents: Map<string, string>, prompt: AiSummaryPrompt): string {
  const blocks: string[] = [];
  blocks.push(`【本轮任务清单】共 ${bucket.tasks.length} 个任务（类别：${prompt.label}），请按 task_id 逐一提取并返回 {"results":[{"task_id":"...","items":[...]}]}。`);
  // 同桶多任务共用同一世界书条目原文时，抽取共享 <materials>（M1/M2...）仅发一遍，省 50%+ 重复输入 Token
  const contentCounts = new Map<string, number>();
  for (const t of bucket.tasks) {
    const c = (contents.get(t.taskId) || '').trim();
    if (c.length >= 80) contentCounts.set(c, (contentCounts.get(c) || 0) + 1);
  }
  const sharedMatId = new Map<string, string>();
  const sharedMatBlocks: string[] = [];
  let matIdx = 0;
  for (const [text, cnt] of contentCounts) {
    if (cnt >= 2) {
      const id = `M${++matIdx}`;
      sharedMatId.set(text, id);
      sharedMatBlocks.push(`[${id}]\n${text}`);
    }
  }
  if (sharedMatBlocks.length) {
    blocks.push(`<materials>\n${sharedMatBlocks.join('\n\n')}\n</materials>`);
  }
  for (const t of bucket.tasks) {
    const instr = t.customInstruction ? `\n[本任务附加指令] ${t.customInstruction}` : '';
    const rawBody = contents.get(t.taskId) || '(空)';
    const refId = sharedMatId.get(rawBody.trim());
    blocks.push(`--- task_id: ${t.taskId} ---${instr}\n${refId ? `（原文见上方 <materials> [${refId}]）` : rawBody}`);
  }
  let tmpl = prompt.template
    .replace(/【条目原文】\s*\n?\s*\{\{条目原文\}\}/g, '【条目原文】见下方各 task_id 块')
    .replace(/\{\{条目原文\}\}/g, '见下方各 task_id 块')
    .replace(/\{\{自定义指令\}\}/g, bucket.tasks.some(t => t.customInstruction) ? '（各任务附加指令见下方对应块）' : '');
  if (tmpl.includes('{{当前卡片名列表}}')) {
    const names = Object.keys(getManagedItems(bucket.kind as ManagedKind));
    tmpl = tmpl.replace(/\{\{当前卡片名列表\}\}/g, names.length ? names.join('、') : '（本类别暂无卡片）');
  }
  if (tmpl.includes('{{角色名}}')) {
    tmpl = tmpl.replace(/\{\{角色名\}\}/g, getCurrentCharName() || '（未知角色）');
  }
  if (tmpl.includes('{{最近剧情}}')) {
    const recent = getRecentChatSummary(5);
    tmpl = tmpl.replace(/\{\{最近剧情\}\}/g, recent || '（无最近聊天记录）');
  }
  const c = prompt.constraints;
  if (c) {
    const lines: string[] = [];
    const lo = c.descMinChars && c.descMinChars > 0 ? c.descMinChars : 0;
    const hi = c.descMaxChars && c.descMaxChars > 0 ? c.descMaxChars : 0;
    if (lo && hi) lines.push(`每项 desc/简介控制在 ${lo}~${hi} 字之间`);
    else if (hi) lines.push(`每项 desc/简介控制在 ${hi} 字以内`);
    else if (lo) lines.push(`每项 desc/简介不少于 ${lo} 字`);
    if (c.maxItems && c.maxItems > 0) lines.push(`单个任务最多提取 ${c.maxItems} 个条目（按重要性取前 ${c.maxItems} 个）`);
    if (lines.length) tmpl += `\n\n【提取约束】\n${lines.map(l => '- ' + l).join('\n')}`;
  }
  return `${tmpl}\n\n${blocks.join('\n\n')}`;
}

/** 跨多类（地点/事件/物品/技能/DLC等）合并为单次请求的共享 <materials> 拼装器。 */
function buildCombinedBucketsInput(buckets: Bucket[], contents: Map<string, string>): string {
  const matIdByKey = new Map<string, string>();
  const sharedMatBlocks: string[] = [];
  let matSeq = 0;
  for (const b of buckets) {
    for (const t of b.tasks) {
      const matKey = `${t.book}::${t.entryName}`;
      if (!matIdByKey.has(matKey)) {
        const rawBody = contents.get(t.taskId) || '（条目为空）';
        const refId = `M${++matSeq}`;
        matIdByKey.set(matKey, refId);
        sharedMatBlocks.push(`[${refId}] 《${t.entryName}》（来源：${t.book}）\n${rawBody}`);
      }
    }
  }
  const sections: string[] = [];
  if (sharedMatBlocks.length) {
    sections.push(`<materials>\n${sharedMatBlocks.join('\n\n')}\n</materials>`);
  }
  const charName = getCurrentCharName() || '（未知角色）';
  const recentChat = getRecentChatSummary(5) || '（无最近聊天记录）';
  for (const b of buckets) {
    const prompt = promptById(b.tasks[0]?.promptId);
    const bKey = b.key || `${b.kind}::${b.tasks[0]?.promptId || ''}`;
    let tmpl = (prompt?.template || '').trim()
      .replace(/【条目原文】\s*\n?\s*\{\{条目原文\}\}/g, '【条目原文】见下方本桶 task_id 对应的 <materials> 引用')
      .replace(/\{\{条目原文\}\}/g, '见下方本桶 task_id 对应的 <materials> 引用')
      .replace(/\{\{自定义指令\}\}/g, b.tasks.some(t => t.customInstruction) ? '见下方对应 task_id 的自定义要求' : '')
      .replace(/\{\{角色名\}\}/g, charName)
      .replace(/\{\{最近剧情\}\}/g, recentChat)
      // 多桶合并时由外层统一约束 {"buckets":{...}}，去掉单桶模板末尾的 {"results":[...]} 外壳指令避免与外层冲突
      .replace(/(?:^|\n)输出格式[：:]\s*\{[^\n]*"results"[^\n]*\}\s*$/gm, '')
      .trim();
    const existingNames = Object.keys(getManagedItems(b.kind as ManagedKind));
    tmpl = tmpl.replace(/\{\{当前卡片名列表\}\}/g, existingNames.length ? existingNames.join('、') : '（本类别暂无卡片）');
    const c = prompt?.constraints;
    if (c) {
      const lines: string[] = [];
      const lo = c.descMinChars && c.descMinChars > 0 ? c.descMinChars : 0;
      const hi = c.descMaxChars && c.descMaxChars > 0 ? c.descMaxChars : 0;
      if (lo && hi) lines.push(`每项 desc/简介控制在 ${lo}~${hi} 字之间`);
      else if (hi) lines.push(`每项 desc/简介控制在 ${hi} 字以内`);
      else if (lo) lines.push(`每项 desc/简介不少于 ${lo} 字`);
      if (c.maxItems && c.maxItems > 0) lines.push(`单个任务最多提取 ${c.maxItems} 个条目`);
      if (lines.length) tmpl += `\n【提取约束】${lines.join('；')}`;
    }
    const taskLines = b.tasks.map(t => {
      const refId = matIdByKey.get(`${t.book}::${t.entryName}`) || '';
      const instr = t.customInstruction ? `\n自定义要求：${t.customInstruction}` : '';
      return `--- task_id: ${t.taskId} ---${instr}\n原文引用：<materials> [${refId}]（《${t.entryName}》）`;
    }).join('\n');
    sections.push(`=== 桶 bucket_key: ${bKey}（类别：${prompt?.label || b.kind}）===\n${tmpl}\n${taskLines}`);
  }
  const keyList = buckets.map(b => `"${b.key || `${b.kind}::${b.tasks[0]?.promptId || ''}`}"`).join(', ');
  return `请一次性完成以下 ${buckets.length} 类世界书提取，所有类别共用上方 <materials> 原文，不要重复复述原文。\n`
    + `严格只输出一个 JSON 对象：{"buckets":{ ${keyList} }}，其中每个 bucket_key 的值都是 {"results":[{"task_id":"...","items":[...]}]}。\n\n`
    + sections.join('\n\n');
}

function buildCombinedBucketsRequest(buckets: Bucket[], contents: Map<string, string>, retryInput?: string) {
  const userInput = retryInput ?? buildCombinedBucketsInput(buckets, contents);
  const allExisting = buckets.map(b => {
    const names = Object.keys(getManagedItems(b.kind as ManagedKind));
    return `${MANAGED_CFG[b.kind as ManagedKind]?.label || b.kind}：${names.length ? names.join('、') : '无'}`;
  }).join('；');
  const variables: Record<string, string> = {
    角色名: getCurrentCharName() || '（未知角色）',
    最近剧情: getRecentChatSummary(5) || '（无最近聊天记录）',
    当前卡片名列表: allExisting || '（暂无卡片）',
    条目原文: '见 user_input 共享 <materials> 与各 bucket_key 任务块',
    自定义指令: buckets.some(b => b.tasks.some(t => t.customInstruction)) ? '见各任务块' : '',
  };
  const dynamicSegments: PromptSegment[] = [
    {
      id: 'runtime.summary.business',
      label: '主面板字段体系与当前风格',
      content:
        AI_SUMMARY_SYSTEM_PROMPT +
        getAiStyleSuffix() +
        '\n\n【本次为多类合并提取】最外层唯一返回对象格式固定为 {"buckets":{"<bucket_key>":{"results":[{"task_id":"任务编号","items":[...]}]}}}；请把每一类的 {"results":[...]} 放进对应 bucket_key 下，不要省略外层 buckets 键。',
      position: 'body',
      order: 60,
      role: 'system',
      enabled: true,
      deletable: false,
      scope: 'summary',
      kind: 'context',
      jsonCompatible: true,
      mainSlot: '',
      source: '主面板字段规范（运行时）',
    },
  ];
  const compiled = compilePromptGroup(readPromptGroup('summary'), {
    scope: 'summary',
    userInput,
    jsonMode: true,
    disableIdentity: true,
    mergeAdjacentSystem: true,
    dynamicSegments,
    softTokenLimit: 18000,
    variables,
  });
  const bucketProps: Record<string, unknown> = {};
  const requiredKeys: string[] = [];
  for (const b of buckets) {
    const bKey = b.key || `${b.kind}::${b.tasks[0]?.promptId || ''}`;
    bucketProps[bKey] = buildSummaryEnvelopeSchema(b.kind);
    requiredKeys.push(bKey);
  }
  const rawSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['buckets'],
    properties: {
      buckets: {
        type: 'object',
        additionalProperties: false,
        required: requiredKeys,
        properties: bucketProps,
      },
    },
  };
  const jsonSchema = typeof normalizeWireJsonSchema === 'function' ? normalizeWireJsonSchema(rawSchema) : rawSchema;
  return { userInput, compiled, orderedPrompts: compiled.orderedPrompts, jsonSchema };
}

/** 预览、首次发送和纠错重试共用；纯业务 JSON 输出、静态规则前置合并。 */
function buildBucketRequest(bucket: Bucket, contents: Map<string, string>, prompt: AiSummaryPrompt | undefined, retryInput?: string) {
  if (!prompt) throw new Error('本桶提示词已不存在，请重新选择任务提示词');
  const userInput = retryInput ?? buildBucketInput(bucket, contents, prompt);
  const existingNames = Object.keys(getManagedItems(bucket.kind as ManagedKind));
  const variables: Record<string, string> = {
    角色名: getCurrentCharName() || '（未知角色）',
    最近剧情: getRecentChatSummary(5) || '（无最近聊天记录）',
    当前卡片名列表: existingNames.length ? existingNames.join('、') : '（本类别暂无卡片）',
    条目原文: '见 user_input 各 task_id 块',
    自定义指令: bucket.tasks.some(t => t.customInstruction) ? '见各任务块' : '',
  };
  const dynamicSegments: PromptSegment[] = [
    {
      id: 'runtime.summary.business',
      label: '主面板字段体系与当前风格',
      content:
        AI_SUMMARY_SYSTEM_PROMPT +
        getAiStyleSuffix(),
      position: 'body',
      order: 60,
      role: 'system',
      enabled: true,
      deletable: false,
      scope: 'summary',
      kind: 'context',
      jsonCompatible: true,
      mainSlot: '',
      source: '主面板字段规范（运行时）',
    },
  ];
  const compiled = compilePromptGroup(readPromptGroup('summary'), {
    scope: 'summary',
    userInput,
    jsonMode: true,
    disableIdentity: true,
    mergeAdjacentSystem: true,
    dynamicSegments,
    softTokenLimit: 16000,
    variables,
  });
  const rawSchema = buildSummaryEnvelopeSchema(bucket.kind);
  const jsonSchema = typeof normalizeWireJsonSchema === 'function' ? normalizeWireJsonSchema(rawSchema) : rawSchema;
  return { userInput, compiled, orderedPrompts: compiled.orderedPrompts, jsonSchema };
}

function adaptSummaryRequest(request: ReturnType<typeof buildBucketRequest>, cfg: ReturnType<typeof resolveGenerateApiConfig>) {
  // Keep the extracted offline summary fixture usable without loading the
  // browser-only adapter module; the real bundle always has the adapter.
  const modelCompatibility: NormalizeModelMessagesResult = typeof normalizeModelMessages === 'function'
    ? normalizeModelMessages({
      provider: cfg.custom_api?.source,
      model: cfg.custom_api?.model,
      messages: request.orderedPrompts,
      terminalUser: 'user_input',
    })
    : {
      messages: [...request.orderedPrompts],
      capability: { provider: '', model: '', supportsAssistantPrefill: true, reason: '离线提取夹具未加载模型能力适配器。' },
      changed: false,
      removedAssistantPrefillCount: 0,
      appendedTerminalUser: false,
      reasons: [],
    };
  return {
    ...request,
    orderedPrompts: modelCompatibility.messages as typeof request.orderedPrompts,
    modelCompatibility,
  };
}

function assertSummaryCompiled(request: ReturnType<typeof buildBucketRequest>): void {
  const errors = request.compiled.diagnostics.filter(d => d.level === 'error');
  if (errors.length) throw new Error(`提示词编译失败，未发送请求：${errors.map(d => d.message).join('；')}`);
}

function requestDiagnosticsHtml(request: ReturnType<typeof buildBucketRequest>): string {
  const messages = [
    ...request.compiled.diagnostics.map(d => d.message),
    ...request.compiled.filteredSegments.map(f => `${f.segment.label}：${f.reason}`),
  ];
  return messages.length ? `<div style="font-size:11px;color:var(--gold)">${messages.map(esc).join('<br>')}</div>` : '';
}

async function dryRunPreview(buckets: Bucket[], contents: Map<string, string>): Promise<boolean> {
  const cfg = resolveGenerateApiConfig();
  const isMerged = buckets.length > 1;
  let requests;
  try {
    requests = isMerged
      ? [adaptSummaryRequest(buildCombinedBucketsRequest(buckets, contents), cfg)]
      : buckets.map(b => adaptSummaryRequest(buildBucketRequest(b, contents, promptById(b.tasks[0].promptId)), cfg));
  } catch (e) {
    toastr?.error?.('构建提示词失败（可能引用了已删除的自定义提示词）：' + (e instanceof Error ? e.message : String(e)));
    return false;
  }
  if (requests.some(request => request.compiled.diagnostics.some(d => d.level === 'error'))) {
    toastr?.error?.('提示词编译存在错误，已阻止发送；请打开发送前预览查看诊断并修正段落');
    return false;
  }
  const totalTokens = requests.reduce((s, r) => s + r.compiled.estimatedTokens, 0);
  const bucketLines = buckets.map((b, i) => {
    const prompt = promptById(b.tasks[0].promptId);
    return `<div style="padding:5px 10px;background:var(--bg3);border-radius:8px;font-size:13px;display:flex;align-items:center;gap:6px">
      <i class="${MANAGED_CFG[b.kind as ManagedKind].icon}" style="color:var(--pink)"></i>
      <span style="flex:1">${esc(prompt?.label || b.kind)} · ${b.tasks.length} 个任务${isMerged ? '（合入单次请求）' : ' → 1 次请求'}</span>
      <span style="font-size:11px;color:var(--tx3)">${isMerged ? '共享 <materials>' : `≈${requests[i]?.compiled.estimatedTokens ?? 0} tok`}</span>
    </div>`;
  }).join('');
  const apiName = cfg.usedApiPresetName || '(活动预设)';
  const hasApi = !!cfg.custom_api;
  const html = `<div class="th-ai-dry" style="padding:14px;display:grid;gap:12px">
    <div style="font-size:13px;line-height:1.7;color:var(--tx2)">
      ${isMerged ? `已合并 <b>${buckets.length}</b> 类为 <b>1 次请求</b>（共用 &lt;materials&gt; 去重原文，异常时自动按桶兜底）` : `将发送 <b>1</b> 次请求`}，预估输入约 <b>${totalTokens}</b> token。<br>
      API 预设：<b>${esc(apiName)}</b>${hasApi ? '' : ' <span style="color:var(--gold)">（未配置 custom_api，将走酒馆当前源）</span>'} · 提示词：<b>内置提取提示词</b>（generateRaw，不携带酒馆预设/世界书）
    </div>
    <div style="display:grid;gap:6px">${bucketLines}</div>
    ${requests.map(request => requestDiagnosticsHtml(request) + (request.modelCompatibility.reasons.length
      ? `<div style="font-size:11px;color:var(--gold)">${request.modelCompatibility.reasons.map(esc).join('<br>')}</div>` : '')).join('')}
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn" id="th-dry-cancel">取消</button>
      <button class="th-btn th-btn-primary" id="th-dry-go"><i class="fa-solid fa-paper-plane"></i> 确认发送</button>
    </div>
  </div>`;
  openModal2('发送预览', html);
  return new Promise(resolve => {
    let settled = false;
    const finish = (v: boolean) => { if (settled) return; settled = true; obs?.disconnect(); resolve(v); };
    const ov = qs2('.th-modal-overlay-2');
    const obs = ov && typeof MutationObserver !== 'undefined' ? new MutationObserver(() => {
      if (ov.style.display === 'none' || !qs('.th-ai-dry')) finish(false);
    }) : null;
    if (ov && obs) obs.observe(ov, { attributes: true, attributeFilter: ['style'], childList: true, subtree: true });
    qs('#th-dry-cancel')?.addEventListener('click', () => { closeModal2(); finish(false); });
    qs('#th-dry-go')?.addEventListener('click', () => { closeModal2(); finish(true); });
  });
}

async function openSendPreview(): Promise<void> {
  const tasks = getTasks();
  if (!tasks.length) { toastr?.warning?.('任务池为空，先从左侧加入条目'); return; }
  toastr?.info?.('正在读取条目原文以拼装预览…');
  const contents = await loadTaskContents(tasks);
  const cfg = resolveGenerateApiConfig();
  const buckets = bucketTasks(tasks);
  let blocks: string;
  try {
    blocks = buckets.map((b, i) => {
      const prompt = promptById(b.tasks[0].promptId);
      const request = adaptSummaryRequest(buildBucketRequest(b, contents, prompt), cfg);
      const { userInput: userText, compiled } = request;
      const tok = compiled.estimatedTokens;
      const messagesHtml = request.orderedPrompts.map((m, idx) => m === 'user_input'
        ? ''
        : `<div style="font-size:11px;color:var(--tx3)">消息 ${idx + 1} · [${esc(m.role)}]</div><pre class="th-ai-raw" style="white-space:pre-wrap;word-break:break-word;font-size:11px;background:var(--bg2);padding:8px;max-height:200px;overflow:auto">${esc(m.content)}</pre>`).join('');
      return `<div style="display:flex;flex-direction:column;gap:4px">
        <div style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:var(--bg3);border-radius:8px;font-size:12px">
          <i class="${MANAGED_CFG[b.kind as ManagedKind].icon}" style="color:var(--pink)"></i>
          <span style="flex:1;font-weight:600">桶 ${i + 1}：${esc(prompt?.label || b.kind)}（${b.tasks.length} 个任务）</span>
          <span style="font-size:11px;color:var(--tx3)">≈${tok} tok</span>
        </div>
        ${messagesHtml}${requestDiagnosticsHtml(request)}
        <div style="font-size:11px;color:var(--tx3);margin-top:2px">【user_input：提取模板 + 约束 + 各 task 条目原文】</div>
        <pre class="th-ai-raw" style="white-space:pre-wrap;word-break:break-word;font-family:monospace;font-size:11px;background:var(--bg2);border-radius:8px;padding:8px 10px;max-height:220px;overflow:auto;margin:0">${esc(userText)}</pre>
        <details><summary style="font-size:11px;color:var(--tx3)">本桶 JSON Schema（纯业务结构）</summary><pre class="th-ai-raw" style="white-space:pre-wrap;word-break:break-word;font-size:11px;background:var(--bg2);padding:8px;max-height:200px;overflow:auto">${esc(JSON.stringify(request.jsonSchema, null, 2))}</pre></details>
      </div>`;
    }).join('');
  } catch (e) {
    toastr?.error?.('预览失败（可能引用了已删除的自定义提示词）：' + (e instanceof Error ? e.message : String(e)));
    return;
  }
  const html = `<div class="th-ai-sendpv" style="padding:14px;display:flex;flex-direction:column;gap:10px;height:min(620px,80vh)">
    <div style="font-size:13px;color:var(--tx2);line-height:1.6">这是实际发送使用的编译顺序（${buckets.length} 桶，串行发送）。每桶独立计入全部段落与唯一 user_input；token 为粗估。</div>
    <div style="flex:1;overflow:auto;display:flex;flex-direction:column;gap:12px;padding-right:4px">${blocks}</div>
    <div style="display:flex;justify-content:flex-end"><button class="th-btn" id="th-ai-sendpv-close">关闭</button></div>
  </div>`;
  openModal2('发送前预览（最终拼装文本）', html);
  qs('#th-ai-sendpv-close')?.addEventListener('click', () => { closeModal2(); });
}

async function onSend(): Promise<void> {
  const tasks = getTasks();
  if (!tasks.length) { toastr?.warning?.('任务池为空'); return; }
  const generateRaw = getGenerateRaw();
  if (!generateRaw) { toastr?.error?.('当前环境无 generateRaw 接口'); return; }

  toastr?.info?.('正在读取世界书条目…');
  const contents = await loadTaskContents(tasks);

  let toSend = tasks;
  if (getIncrEnabled()) {
    toSend = tasks.filter(t => isIncrChanged(t.book, t.entryName, contents.get(t.taskId) || ''));
    const skippedIncr = tasks.length - toSend.length;
    if (skippedIncr > 0) toastr?.info?.(`增量模式：跳过 ${skippedIncr} 个未变更条目，发送 ${toSend.length} 个`);
    if (!toSend.length) {
      toastr?.success?.('全部条目内容未变更，无需发送');
      setTimeout(() => { renderPanel(); }, 1000);
      return;
    }
  }

  const buckets = bucketTasks(toSend);
  const ok = await dryRunPreview(buckets, contents);
  if (!ok) return;

  const raws = await runSendLoop(buckets, contents);
  if (!raws.length) { closeAllModal2(); renderPanel(); return; }
  showOutputPreview(buckets, raws, contents);
}

let _sendCancelled = false;
let _activeSummaryGenId = '';
function stopActiveSummaryGen(): void {
  if (!_activeSummaryGenId) return;
  try {
    const w = window as any;
    const stop = typeof w.stopGenerationById === 'function' ? w.stopGenerationById : (getRoot() as any)?.stopGenerationById;
    if (typeof stop === 'function') stop(_activeSummaryGenId);
  } catch (e) { void e; }
}

function resolveSummarySkipWireSchema(
  cfg: ReturnType<typeof resolveGenerateApiConfig>,
  safeCustomApi: { apiurl?: unknown; model?: unknown } | undefined,
): boolean {
  if (cfg.wireSchemaMode === 'off') return true;
  if (cfg.wireSchemaMode === 'strict') return false;
  return typeof isWireSchemaFallbackCached === 'function' && isWireSchemaFallbackCached(safeCustomApi);
}

async function callSummaryGenerateRaw(
  generateRaw: (c: any) => Promise<unknown>,
  genCfg: any,
  timeoutSec?: number,
): Promise<unknown> {
  const ms = typeof timeoutSec === 'number' && Number.isFinite(timeoutSec) && timeoutSec > 0 ? timeoutSec * 1000 : 0;
  if (!ms) return await generateRaw(genCfg);
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      generateRaw(genCfg),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          stopActiveSummaryGen();
          reject(new Error(`生成超时（超过 ${Math.round(ms / 1000)} 秒）`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function sendCombinedBuckets(
  buckets: Bucket[], contents: Map<string, string>,
  cfg: ReturnType<typeof resolveGenerateApiConfig>, generateRaw: (c: any) => Promise<unknown>,
): Promise<BucketRaw[] | null> {
  try {
    const requestPreview = adaptSummaryRequest(buildCombinedBucketsRequest(buckets, contents), cfg);
    assertSummaryCompiled(requestPreview);
    const safeCustomApi = cfg.custom_api && typeof sanitizeSamplingForModel === 'function'
      ? sanitizeSamplingForModel(cfg.custom_api as Record<string, unknown>).customApi
      : cfg.custom_api;
    let skipWireSchema = resolveSummarySkipWireSchema(cfg, safeCustomApi);
    const snapshot = {
      actionId: `${SUMMARY_EXTRACT_ACTION_ID}.combined`,
      promptId: buckets.map(b => b.kind).join('+'),
      userInput: requestPreview.userInput,
      compiled: { ...requestPreview.compiled, orderedPrompts: requestPreview.orderedPrompts },
      jsonSchema: { name: `${SUMMARY_EXTRACT_ACTION_ID}_combined`, value: requestPreview.jsonSchema },
      createdAt: new Date().toISOString(),
    };
    const result = await requestJsonWithRetry({
      kind: `${SUMMARY_EXTRACT_ACTION_ID}.combined`,
      userInput: requestPreview.userInput,
      requireEnvelope: false,
      recoverableParse: true,
      repairJson: typeof repairSummaryJson === 'function' ? repairSummaryJson : undefined,
      isCancelled: () => typeof _sendCancelled === 'boolean' && _sendCancelled,
      request: async (input, attempt) => {
        const genId = `th-sum-all-${Date.now().toString(36)}-${attempt}`;
        if (typeof _activeSummaryGenId === 'string') _activeSummaryGenId = genId;
        const makeCfg = (noSchema: boolean) => {
          const genCfg: any = {
            user_input: input,
            ordered_prompts: requestPreview.orderedPrompts,
            should_silence: true,
            should_stream: cfg.should_stream ?? true,
            generation_id: genId,
          };
          if (!noSchema) genCfg.json_schema = { name: `${SUMMARY_EXTRACT_ACTION_ID}_combined`, value: requestPreview.jsonSchema };
          if (safeCustomApi) genCfg.custom_api = safeCustomApi;
          return genCfg;
        };
        try {
          return await callSummaryGenerateRaw(generateRaw, makeCfg(skipWireSchema), cfg.timeoutSec);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isReject = typeof isWireSchemaRejectionError === 'function'
            ? isWireSchemaRejectionError(msg)
            : /bad request|400|422|response_format|json_schema/i.test(msg);
          if (skipWireSchema || !isReject) throw err;
          skipWireSchema = true;
          if (typeof rememberWireSchemaFallback === 'function') rememberWireSchemaFallback(safeCustomApi);
          return await callSummaryGenerateRaw(generateRaw, makeCfg(true), cfg.timeoutSec);
        }
      },
      validate: value => {
        const obj = value as any;
        const map = obj && typeof obj === 'object' && obj.buckets && typeof obj.buckets === 'object' ? obj.buckets : null;
        if (!map) throw new Error('合并提取结果缺少 buckets 字段');
        const out: BucketResult[] = [];
        for (const b of buckets) {
          const bKey = b.key || `${b.kind}::${b.tasks[0]?.promptId || ''}`;
          const bucketPayload = map[bKey] ?? map[b.kind];
          const parsed = validateSummaryData(b.kind, bucketPayload, b.tasks.map(t => t.taskId));
          const allItems: any[] = [];
          for (const r of parsed.results) allItems.push(...(r.items || []));
          out.push({ bucketKey: bKey, kind: b.kind, ok: true, items: normalizeItems(b.kind, allItems).items, taskIds: b.tasks.map(t => t.taskId) });
        }
        return out;
      },
    });
    try {
      const w = (typeof window !== 'undefined' ? window : globalThis) as any;
      w.__th_summary_last_request__ = { preview: snapshot, result };
    } catch { /* ignore */ }
    if (isJsonEnvelopeSuccess(result.envelope)) {
      return result.envelope.data.map((res, idx) => ({
        kind: buckets[idx].kind,
        ok: true,
        raw: result.raw,
        taskIds: buckets[idx].tasks.map(t => t.taskId),
        retryCount: result.retryCount,
        requestId: result.requestId,
        result: res,
      }));
    }
    return null;
  } catch {
    return null;
  }
}

async function runSendLoop(buckets: Bucket[], contents: Map<string, string>): Promise<BucketRaw[]> {
  const cfg = resolveGenerateApiConfig();
  const generateRaw = getGenerateRaw();
  if (!generateRaw) { toastr?.error?.('当前环境无 generateRaw 接口'); return []; }
  _sendCancelled = false;
  _activeSummaryGenId = '';
  openProgressModal();
  startStreamListener();
  const raws: BucketRaw[] = [];
  if (buckets.length > 1) {
    const totalTasks = buckets.reduce((s, b) => s + b.tasks.length, 0);
    setProgress(`合并单次发送：${buckets.length} 类共 ${totalTasks} 个任务（共用 <materials>）…`, 0, 1);
    setStream('');
    const merged = await sendCombinedBuckets(buckets, contents, cfg, generateRaw);
    if (merged && merged.length === buckets.length && !_sendCancelled) {
      raws.push(...merged);
      appendLog(`✓ 已用 1 次合并请求完成全部 ${buckets.length} 类提取（共 ${merged[0]?.raw.length || 0} 字${merged[0]?.retryCount ? `，纠错重试 ${merged[0].retryCount} 次` : ''}）`);
      _activeSummaryGenId = '';
      setProgress('发送完成', 1, 1);
      stopStreamListener();
      return raws;
    }
    if (!_sendCancelled) appendLog('合并单次提取未完整命中，自动降级为逐桶发送…');
  }
  for (let i = 0; i < buckets.length; i++) {
    if (_sendCancelled) {
      appendLog('已取消剩余任务');
      break;
    }
    const b = buckets[i];
    const prompt = promptById(b.tasks[0].promptId);
    setProgress(`(${i + 1}/${buckets.length}) 发送：${prompt?.label || b.kind}（${b.tasks.length} 个任务）…`, i, buckets.length);
    setStream('');
    const r = await sendOneBucket(b, contents, prompt, cfg, generateRaw);
    raws.push(r);
    if (_sendCancelled) {
      appendLog(`✗ ${prompt?.label || b.kind} 已取消`);
      break;
    }
    if (r.ok) {
      appendLog(`✓ ${prompt?.label || b.kind}：已收到 ${r.raw.length} 字输出${r.retryCount ? `（纠错重试 ${r.retryCount} 次）` : ''}`);
    } else appendLog(`✗ ${prompt?.label || b.kind} 失败：${r.error}`);
  }
  _activeSummaryGenId = '';
  setProgress(_sendCancelled ? '已取消' : '发送完成', _sendCancelled ? raws.length : buckets.length, buckets.length);
  stopStreamListener();
  return raws;
}

function openProgressModal(): void {
  openModal2('AI 总结中', `<div class="th-ai-progress" style="padding:18px;display:grid;gap:10px">
    <div id="th-ai-prog-text" style="font-size:14px">准备发送…</div>
    <div style="height:8px;background:var(--bg3);border-radius:4px;overflow:hidden"><div id="th-ai-prog-bar" style="height:100%;width:0;background:var(--pink);transition:width .3s"></div></div>
    <div style="display:flex;align-items:center;gap:8px"><span style="font-size:12px;color:var(--tx3)">实时输出</span><button class="th-btn th-btn-mini" id="th-ai-prog-copy" style="margin-left:auto"><i class="fa-solid fa-copy"></i> 复制</button><button class="th-btn th-btn-mini" id="th-ai-prog-cancel" style="color:var(--crimson)"><i class="fa-solid fa-stop"></i> 取消</button></div>
    <div id="th-ai-prog-stream" class="th-ai-stream" style="font-size:11px;color:var(--tx2);background:var(--bg2);border-radius:8px;padding:8px 10px;max-height:280px;overflow:auto;font-family:monospace;white-space:pre-wrap;min-height:48px"></div>
    <div id="th-ai-prog-log" style="font-size:12px;color:var(--tx3);max-height:120px;overflow:auto"></div>
  </div>`, { replace: true });
  qs('#th-ai-prog-copy')?.addEventListener('click', () => { copyText(_streamText); toastr?.success?.('已复制当前输出'); });
  qs('#th-ai-prog-cancel')?.addEventListener('click', () => {
    _sendCancelled = true;
    stopActiveSummaryGen();
    const btn = qs<HTMLButtonElement>('#th-ai-prog-cancel');
    if (btn) { btn.disabled = true; btn.textContent = '取消中…'; }
    toastr?.info?.('正在中止当前总结请求…');
  });
}

function showOutputPreview(buckets: Bucket[], raws: BucketRaw[], contents: Map<string, string>): void {
  const anyOk = raws.some(r => r.ok && r.raw);
  const allText = raws.map(r => r.raw).filter(Boolean).join('\n\n----\n\n');
  const blocksHtml = raws.map((r, i) => {
    const prompt = promptById(buckets[i].tasks[0].promptId);
    const head = `<div style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:var(--bg3);border-radius:8px;font-size:12px">
      <i class="${MANAGED_CFG[r.kind as ManagedKind].icon}" style="color:var(--pink)"></i>
      <span style="flex:1">${esc(prompt?.label || r.kind)}（${buckets[i].tasks.length} 个任务）</span>
      <span style="color:${r.ok ? 'var(--mint)' : 'var(--gold)'};font-size:11px">${r.ok ? `${r.raw.length}字` : '失败'}</span>
    </div>`;
    const body = r.ok
      ? `<pre class="th-ai-raw" style="white-space:pre-wrap;word-break:break-word;font-family:monospace;font-size:11px;background:var(--bg2);border-radius:8px;padding:8px 10px;max-height:200px;overflow:auto;margin:4px 0 10px">${esc(r.raw)}</pre>`
      : `<div style="font-size:11px;color:var(--gold);padding:6px 10px">${esc(r.error || '失败')} · 未提交业务数据</div><pre class="th-ai-raw" style="white-space:pre-wrap;word-break:break-word;max-height:200px;overflow:auto;font-size:11px">${esc(r.raw || '（无返回原文）')}</pre>`;
    return head + body + `<div style="font-size:11px;color:var(--tx3)">请求 ${esc(r.requestId || '未发出')} · 纠错重试 ${r.retryCount || 0} 次</div>`;
  }).join('');
  const html = `<div class="th-ai-preview" style="padding:14px;display:flex;flex-direction:column;gap:10px;height:min(560px,74vh)">
    <div style="font-size:13px;color:var(--tx2);line-height:1.6">${anyOk ? 'AI 已返回输出，确认后解析并注入。可先复制查看原文。' : '全部任务失败或返回为空，可重试发送或返回。'}</div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn th-btn-mini" id="th-ai-pv-copy" ${allText ? '' : 'disabled'}><i class="fa-solid fa-copy"></i> 复制全部原文</button>
    </div>
    <div style="flex:1;overflow:auto;display:flex;flex-direction:column;gap:4px;padding-right:4px">${blocksHtml}</div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn" id="th-ai-pv-back">返回</button>
      <button class="th-btn" id="th-ai-pv-retry"><i class="fa-solid fa-rotate"></i> 重试发送</button>
      ${anyOk ? `<button class="th-btn th-btn-primary" id="th-ai-pv-confirm"><i class="fa-solid fa-circle-down"></i> 确认解析注入</button>` : ''}
    </div>
  </div>`;
  openModal2('AI 输出预览', html, { replace: true });
  qs('#th-ai-pv-copy')?.addEventListener('click', () => { copyText(allText); toastr?.success?.('已复制全部输出'); });
  qs('#th-ai-pv-back')?.addEventListener('click', () => { closeAllModal2(); renderPanel(); });
  qs('#th-ai-pv-retry')?.addEventListener('click', async () => {
    const again = await runSendLoop(buckets, contents);
    if (again.length) showOutputPreview(buckets, again, contents); else { closeAllModal2(); renderPanel(); }
  });
  qs('#th-ai-pv-confirm')?.addEventListener('click', () => {
    const results: BucketResult[] = [];
    for (let i = 0; i < raws.length; i++) {
      if (!raws[i].ok || !raws[i].raw) continue;
      if (raws[i].result) results.push(raws[i].result!);
    }
    const totalItems = results.reduce((s, r) => s + r.items.length, 0);
    if (totalItems === 0) {
      toastr?.warning?.('解析后无可注入内容（可重试或返回）');
      return;
    }
    LAST_SEND = { buckets, contents, results };
    openInjectConfirm(results);
  });
}

type BucketRaw = { kind: AiSummaryPromptKind; ok: boolean; raw: string; error?: string; taskIds: string[]; retryCount?: number; requestId?: string; result?: BucketResult };

async function sendOneBucket(
  b: Bucket, contents: Map<string, string>, prompt: AiSummaryPrompt | undefined,
  cfg: ReturnType<typeof resolveGenerateApiConfig>, generateRaw: (c: any) => Promise<unknown>,
): Promise<BucketRaw> {
  try {
    const requestPreview = adaptSummaryRequest(buildBucketRequest(b, contents, prompt), cfg);
    assertSummaryCompiled(requestPreview);
    const bKey = b.key || `${b.kind}::${b.tasks[0]?.promptId || ''}`;
    const safeCustomApi = cfg.custom_api && typeof sanitizeSamplingForModel === 'function'
      ? sanitizeSamplingForModel(cfg.custom_api as Record<string, unknown>).customApi
      : cfg.custom_api;
    let skipWireSchema = resolveSummarySkipWireSchema(cfg, safeCustomApi);
    const snapshot = {
      actionId: SUMMARY_EXTRACT_ACTION_ID,
      promptId: prompt?.label || b.kind,
      userInput: requestPreview.userInput,
      compiled: { ...requestPreview.compiled, orderedPrompts: requestPreview.orderedPrompts },
      jsonSchema: { name: SUMMARY_EXTRACT_ACTION_ID, value: requestPreview.jsonSchema },
      createdAt: new Date().toISOString(),
    };
    const result = await requestJsonWithRetry({
      kind: SUMMARY_EXTRACT_ACTION_ID,
      userInput: requestPreview.userInput,
      requireEnvelope: false,
      recoverableParse: true,
      repairJson: typeof repairSummaryJson === 'function' ? repairSummaryJson : undefined,
      isCancelled: () => typeof _sendCancelled === 'boolean' && _sendCancelled,
      request: async (input, attempt) => {
        const genId = `th-sum-${Date.now().toString(36)}-${attempt}`;
        if (typeof _activeSummaryGenId === 'string') _activeSummaryGenId = genId;
        const makeCfg = (noSchema: boolean) => {
          const genCfg: any = {
            user_input: input,
            ordered_prompts: requestPreview.orderedPrompts,
            should_silence: true,
            should_stream: cfg.should_stream ?? true,
            generation_id: genId,
          };
          if (!noSchema) genCfg.json_schema = { name: SUMMARY_EXTRACT_ACTION_ID, value: requestPreview.jsonSchema };
          if (safeCustomApi) genCfg.custom_api = safeCustomApi;
          return genCfg;
        };
        try {
          return await callSummaryGenerateRaw(generateRaw, makeCfg(skipWireSchema), cfg.timeoutSec);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isReject = typeof isWireSchemaRejectionError === 'function'
            ? isWireSchemaRejectionError(msg)
            : /bad request|400|422|response_format|json_schema/i.test(msg);
          if (skipWireSchema || !isReject) throw err;
          skipWireSchema = true;
          if (typeof rememberWireSchemaFallback === 'function') rememberWireSchemaFallback(safeCustomApi);
          return await callSummaryGenerateRaw(generateRaw, makeCfg(true), cfg.timeoutSec);
        }
      },
      validate: value => {
        const parsed = validateSummaryData(b.kind, value, b.tasks.map(t => t.taskId));
        const allItems: any[] = [];
        for (const r of parsed.results) allItems.push(...(r.items || []));
        return { bucketKey: bKey, kind: b.kind, ok: true, items: normalizeItems(b.kind, allItems).items, taskIds: b.tasks.map(t => t.taskId) };
      },
    });
    try {
      const w = (typeof window !== 'undefined' ? window : globalThis) as any;
      w.__th_summary_last_request__ = { preview: snapshot, result };
    } catch { /* ignore */ }
    if (isJsonEnvelopeSuccess(result.envelope)) {
      return { kind: b.kind, ok: true, raw: result.raw, taskIds: b.tasks.map(t => t.taskId), retryCount: result.retryCount, requestId: result.requestId, result: result.envelope.data };
    }
    return { kind: b.kind, ok: false, raw: result.raw, error: result.envelope.error, taskIds: b.tasks.map(t => t.taskId), retryCount: result.retryCount, requestId: result.requestId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { kind: b.kind, ok: false, raw: '', error: msg, taskIds: b.tasks.map(t => t.taskId) };
  }
}

let LAST_SEND: { buckets: Bucket[]; contents: Map<string, string>; results: BucketResult[] } | null = null;

function setProgress(text: string, done: number, total: number): void {
  const t = qs('#th-ai-prog-text'); if (t) t.textContent = text;
  const bar = qs<HTMLElement>('#th-ai-prog-bar'); if (bar) bar.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
}
function appendLog(line: string): void {
  const log = qs('#th-ai-prog-log'); if (log) log.innerHTML += esc(line) + '<br>';
}

let _streamOff: (() => void) | null = null;
let _streamText = '';
function setStream(text: string): void {
  _streamText = text || '';
  const el = qs('#th-ai-prog-stream');
  if (el) el.textContent = _streamText || '（等待 AI 输出…）';
}

function copyText(text: string): void {
  try {
    const ta = __doc.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    __doc.body.appendChild(ta); ta.select();
    try { __doc.execCommand('copy'); } catch (e) { void e; }
    __doc.body.removeChild(ta);
  } catch (e) { console.warn('[ai-summarize] 复制失败', e); }
}
function startStreamListener(): void {
  try {
    const w = window as any;
    const root = getRoot();
    const evOn = (typeof w.eventOn === 'function' ? w.eventOn : null) || (root && typeof root.eventOn === 'function' ? root.eventOn : null);
    const evOff = (typeof w.eventRemoveListener === 'function' ? w.eventRemoveListener : null)
      || (root && typeof root.eventRemoveListener === 'function' ? root.eventRemoveListener : null)
      || (typeof w.eventOff === 'function' ? w.eventOff : null)
      || (root && typeof root.eventOff === 'function' ? root.eventOff : null);
    const events = (w.iframe_events) || (root && root.iframe_events);
    if (typeof evOn !== 'function' || !events?.STREAM_TOKEN_RECEIVED_FULLY) return;
    const handler = (fullText: string, eventGenId?: unknown) => {
      if (_activeSummaryGenId && typeof eventGenId === 'string' && eventGenId && eventGenId !== _activeSummaryGenId) return;
      setStream(String(fullText || ''));
    };
    const ret = evOn(events.STREAM_TOKEN_RECEIVED_FULLY, handler);
    // eventOn 返回卸载句柄（{ stop } 或函数），优先用它；否则记 evOff 兜底
    _streamOff = typeof ret?.stop === 'function'
      ? () => { try { ret.stop(); } catch (e) { void e; } }
      : typeof ret === 'function'
        ? ret
        : (typeof evOff === 'function' ? () => { try { evOff(events.STREAM_TOKEN_RECEIVED_FULLY, handler); } catch (e) { void e; } } : null);
  } catch (e) { console.warn('[ai-summarize] 流式监听启动失败', e); }
}
function stopStreamListener(): void {
  try { if (_streamOff) { _streamOff(); _streamOff = null; } } catch (e) { void e; }
}

type Injectable = {
  kind: AiSummaryPromptKind;
  name: string;
  desc: string;
  tags: string[];
  exists: boolean;
  locked: boolean;
};

function collectInjectables(results: BucketResult[]): Injectable[] {
  const out: Injectable[] = [];
  for (const r of results) {
    if (!r.ok) continue;
    const localItems = getManagedItems(r.kind as ManagedKind);
    const existing = new Set(Object.keys(localItems));
    for (const it of r.items) {
      const isStash = r.kind.startsWith('stash-');
      const desc = isStash ? JSON.stringify(it.fields || {}) : (it.desc || '');
      out.push({
        kind: r.kind, name: it.name, desc, tags: [],
        exists: existing.has(it.name),
        locked: !!localItems[it.name]?.locked,
      });
    }
  }
  return out;
}

function openInjectConfirm(results: BucketResult[]): void {
  const injectables = collectInjectables(results);
  if (!injectables.length) { toastr?.warning?.('无可注入内容'); renderPanel(); return; }

  const groups: { kind: AiSummaryPromptKind; label: string; icon: string; idxs: number[] }[] = [];
  for (let i = 0; i < injectables.length; i++) {
    const it = injectables[i];
    const g = groups[groups.length - 1];
    if (g && g.kind === it.kind) g.idxs.push(i);
    else groups.push({ kind: it.kind, label: MANAGED_CFG[it.kind as ManagedKind].label, icon: MANAGED_CFG[it.kind as ManagedKind].icon, idxs: [i] });
  }

  const rowHtml = (it: Injectable, i: number): string => {
    const cfg = MANAGED_CFG[it.kind as ManagedKind];
    const conflict = it.locked
      ? `<span style="font-size:11px;color:var(--gold)" title="该卡片已锁定，注入将强制跳过"><i class="fa-solid fa-lock"></i> 已锁定·跳过</span>`
      : it.exists
        ? `<select class="th-edit-select th-ai-conflict" data-idx="${i}" style="font-size:11px">
            <option value="skip" selected>跳过</option>
            <option value="overwrite">覆盖</option>
            <option value="merge">合并</option>
            <option value="copy">建副本</option>
          </select>`
        : `<span style="font-size:11px;color:var(--mint)">新建</span>`;
    const descPrev = it.kind.startsWith('stash-')
      ? '<span style="color:var(--tx3)">（结构化字段）</span>'
      : esc(it.desc.slice(0, 40)) + (it.desc.length > 40 ? '…' : '');
    return `<label class="th-ai-inj-row" data-idx="${i}" style="display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;padding:7px 10px;background:var(--bg3);border-radius:8px">
      <input type="checkbox" class="th-ai-inj-ck" data-idx="${i}" ${it.locked ? 'disabled' : (it.exists ? '' : 'checked')}>
      <div style="min-width:0">
        <div style="display:flex;gap:6px;align-items:center">
          <i class="${cfg.icon}" style="color:var(--pink)"></i>
          <span style="font-weight:600">${esc(it.name)}</span>${it.locked ? ' <i class="fa-solid fa-lock" style="color:var(--gold);font-size:10px"></i>' : ''}
        </div>
        <div style="font-size:11px;color:var(--tx3)">${descPrev}</div>
      </div>
      <div class="th-ai-inj-conflict">${conflict}</div>
    </label>`;
  };
  const listHtml = groups.map(g => {
    const head = `<div class="th-ai-inj-group" style="display:flex;align-items:center;gap:8px;padding:6px 4px;margin-top:4px">
      <i class="${g.icon}" style="color:var(--pink)"></i>
      <span style="font-weight:700;font-size:13px">${esc(g.label)}</span>
      <span style="font-size:11px;color:var(--tx3)">${g.idxs.length} 项</span>
      <button class="th-btn th-btn-mini th-ai-reroll" data-reroll="${g.kind}" title="重新生成此类别（不影响其他桶）" style="margin-left:auto"><i class="fa-solid fa-rotate"></i> 重新生成</button>
    </div>`;
    return head + g.idxs.map(i => rowHtml(injectables[i], i)).join('');
  }).join('');

  const html = `<div class="th-ai-inject" style="padding:14px;display:grid;gap:12px">
    <div style="font-size:13px;color:var(--tx2);line-height:1.6">AI 返回 ${injectables.length} 项，逐条勾选后注入为本地卡片。同名冲突可选「跳过/覆盖/合并/建副本」；已锁定卡片强制跳过。</div>
    <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:13px">
      <label><input type="checkbox" id="th-ai-writeback"> 同时回写初始数据（[初始·xxx] 条目）</label>
      <label>模式：
        <select id="th-ai-wb-mode" class="th-edit-select" style="font-size:12px">
          <option value="dedupe" selected>检测重名</option>
          <option value="append">增量</option>
        </select>
      </label>
      <button class="th-btn th-btn-mini" id="th-ai-snapshots" title="查看注入快照，可回滚被覆盖的卡片" style="margin-left:auto"><i class="fa-solid fa-clock-rotate-left"></i> 快照/回滚</button>
    </div>
    <div class="th-ai-inj-list" style="display:grid;gap:6px;max-height:300px;overflow:auto;padding-right:4px">${listHtml}</div>
    <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
      <button class="th-btn" id="th-ai-inj-cancel">取消</button>
      <button class="th-btn" id="th-ai-inj-ctx" title="把选中项作为提示词临时注入下次 AI 请求（不建卡，仅本次有效）"><i class="fa-solid fa-comment-dots"></i> 注入到AI上下文(临时)</button>
      <button class="th-btn th-btn-primary" id="th-ai-inj-go"><i class="fa-solid fa-circle-down"></i> 注入选中项(建卡)</button>
    </div>
  </div>`;
  openModal2('注入确认', html, { replace: true });

  qs('#th-ai-inj-cancel')?.addEventListener('click', () => { closeModal2(); renderPanel(); });
  qs('#th-ai-snapshots')?.addEventListener('click', openSnapshotsModal);
  qsa<HTMLButtonElement>('.th-ai-reroll').forEach(btn => {
    btn.addEventListener('click', () => { void rerollBucket(btn.dataset.reroll as AiSummaryPromptKind, btn); });
  });
  qs('#th-ai-inj-go')?.addEventListener('click', () => {
    const writeback = !!qs<HTMLInputElement>('#th-ai-writeback')?.checked;
    const wbMode = (qs<HTMLSelectElement>('#th-ai-wb-mode')?.value || 'dedupe') as InitialWriteMode;
    const picks = collectPicks(injectables);
    if (!picks.length) { toastr?.warning?.('未勾选任何项'); return; }
    void doInject(injectables, picks, writeback, wbMode, results, LAST_SEND?.contents);
  });
  qs('#th-ai-inj-ctx')?.addEventListener('click', () => {
    const picks = collectPicks(injectables);
    if (!picks.length) { toastr?.warning?.('未勾选任何项'); return; }
    void injectToContext(injectables, picks);
  });
}

function collectPicks(injectables: Injectable[]): { idx: number; conflict: 'skip' | 'overwrite' | 'merge' | 'copy' }[] {
  const picks: { idx: number; conflict: 'skip' | 'overwrite' | 'merge' | 'copy' }[] = [];
  qsa<HTMLInputElement>('.th-ai-inj-ck').forEach(ck => {
    if (ck.checked) {
      const idx = Number(ck.dataset.idx);
      if (injectables[idx]?.locked) return;
      const exists = injectables[idx].exists;
      const conflictSel = qs<HTMLSelectElement>(`.th-ai-conflict[data-idx="${idx}"]`);
      const conflict = exists && conflictSel ? (conflictSel.value as 'skip' | 'overwrite' | 'merge' | 'copy') : 'overwrite';
      picks.push({ idx, conflict });
    }
  });
  return picks;
}

async function injectToContext(injectables: Injectable[], picks: { idx: number }[]): Promise<void> {
  const injectPrompts = getInjectPrompts();
  if (!injectPrompts) { toastr?.error?.('当前环境无 injectPrompts 接口'); return; }
  const text = formatInjectContextText(injectables, picks);
  try {
    injectPrompts(
      [{ id: 'th_ai_summary_ctx', position: 'in_chat', depth: 0, role: 'system', content: text, should_scan: true }],
      { once: true },
    );
    toastr?.success?.(`已注入 ${picks.length} 项到下次 AI 请求上下文（仅本次有效，不建卡）`);
    closeModal2();
    renderPanel();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    toastr?.error?.(`注入上下文失败：${msg}`);
  }
}

function formatInjectContextText(injectables: Injectable[], picks: { idx: number }[]): string {
  const byKind = new Map<AiSummaryPromptKind, Injectable[]>();
  for (const p of picks) {
    const it = injectables[p.idx];
    if (!it) continue;
    if (!byKind.has(it.kind)) byKind.set(it.kind, []);
    byKind.get(it.kind)!.push(it);
  }
  const lines: string[] = ['【AI总结·注入上下文（仅本次有效）】以下是本轮从世界书提取的设定要素，请在后续生成中参考：'];
  for (const [kind, items] of byKind) {
    lines.push(`\n[${MANAGED_CFG[kind as ManagedKind].label}]`);
    for (const it of items) lines.push('- ' + formatItemLine(it));
  }
  return lines.join('\n');
}

function formatItemLine(it: Injectable): string {
  if (it.kind === 'location' || it.kind === 'event') {
    return `${it.name}：${it.desc || '(无简介)'}`;
  }
  let f: Record<string, any> = {};
  try { f = it.desc ? JSON.parse(it.desc) : {}; } catch (e) { void e; }
  const g = (k: string) => (f[k] != null && f[k] !== '') ? String(f[k]) : '';
  if (it.kind === 'stash-item') {
    let line = `${it.name}×${f.数量 ?? 1}：${g('简介')}`;
    if (g('效果')) line += `（效果：${g('效果')}）`;
    return line;
  }
  if (it.kind === 'stash-skill') {
    let line = `${it.name} Lv${f.等级 ?? 1}：${g('简介')}`;
    if (g('效果')) line += `（效果：${g('效果')}）`;
    return line;
  }
  if (it.kind === 'stash-status') {
    let line = `${it.name}：${g('效果')}`;
    if (g('来源')) line += `（来源：${g('来源')}）`;
    if (g('持续时间')) line += ` 持续${g('持续时间')}`;
    return line;
  }
  return `${it.name}（${g('穿着部位') || '?'}·${g('穿着情况') || '穿着'}）：${g('外观详情')}`;
}

async function rerollBucket(kind: AiSummaryPromptKind, btn: HTMLButtonElement): Promise<void> {
  if (!LAST_SEND) { toastr?.warning?.('无可重生的上下文'); return; }
  const generateRaw = getGenerateRaw();
  if (!generateRaw) { toastr?.error?.('当前环境无 generateRaw 接口'); return; }
  const matchingBuckets = LAST_SEND.buckets.filter(b => b.kind === kind);
  if (!matchingBuckets.length) { toastr?.warning?.('未找到该桶任务'); return; }
  const cfg = resolveGenerateApiConfig();
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 重生中…';
  let totalItems = 0;
  let lastErr = '';
  for (const bucket of matchingBuckets) {
    const bKey = bucketKeyOf(bucket);
    const ri = LAST_SEND.results.findIndex(r => (r.bucketKey ? r.bucketKey === bKey : r.kind === kind));
    const prompt = promptById(bucket.tasks[0].promptId);
    const raw = await sendOneBucket(bucket, LAST_SEND.contents, prompt, cfg, generateRaw);
    const newRes: BucketResult = raw.ok && raw.result
      ? raw.result
      : { bucketKey: bKey, kind, ok: false, error: raw.error, items: [], taskIds: bucket.tasks.map(t => t.taskId) };
    if (ri >= 0) LAST_SEND.results[ri] = newRes;
    else LAST_SEND.results.push(newRes);
    if (newRes.ok) totalItems += newRes.items.length;
    else lastErr = newRes.error || '未知错误';
  }
  if (!lastErr) toastr?.success?.(`已重新生成「${MANAGED_CFG[kind as ManagedKind]?.label || kind}」：${totalItems} 项`);
  else toastr?.error?.(`部分或全部重生失败：${lastErr}`);
  openInjectConfirm(LAST_SEND.results);
}

async function doInject(
  injectables: Injectable[],
  picks: { idx: number; conflict: 'skip' | 'overwrite' | 'merge' | 'copy' }[],
  writeback: boolean,
  wbMode: InitialWriteMode,
  results: BucketResult[],
  contents?: Map<string, string>,
): Promise<void> {
  let injected = 0, skipped = 0, copied = 0, merged = 0;
  const committedKinds = new Set<AiSummaryPromptKind>();
  const wbByKind = new Map<ManagedKind, InitialWriteItem[]>();
  const addWb = (kind: ManagedKind, item: InitialWriteItem) => {
    if (!wbByKind.has(kind)) wbByKind.set(kind, []);
    wbByKind.get(kind)!.push(item);
  };

  const willOverwriteByKind = new Map<ManagedKind, string[]>();
  for (const p of picks) {
    const it = injectables[p.idx];
    if (it.exists && (p.conflict === 'overwrite' || p.conflict === 'merge')) {
      const k = it.kind as ManagedKind;
      if (!willOverwriteByKind.has(k)) willOverwriteByKind.set(k, []);
      willOverwriteByKind.get(k)!.push(it.name);
    }
  }
  for (const [k, names] of willOverwriteByKind) {
    pushSnapshot(k, names, `AI注入覆盖/合并 · ${MANAGED_CFG[k].label} · ${names.length}项`);
  }

  for (const p of picks) {
    const it = injectables[p.idx];
    if (it.exists && p.conflict === 'skip') { skipped++; continue; }
    let name = it.name;
    if (it.exists && p.conflict === 'copy') {
      let i = 1; name = `${it.name} (副本)`;
      while (getManagedItems(it.kind as ManagedKind)[name]) name = `${it.name} (副本${++i})`;
      copied++;
    } else if (it.exists && p.conflict === 'merge') {
      merged++;
    } else {
      injected++;
    }
    const kindKey = it.kind as ManagedKind;
    const desc = (it.exists && p.conflict === 'merge')
      ? mergeDesc(kindKey, it.name, it.desc)
      : it.desc;
    const existingItem = getManagedItems(kindKey)[name];
    const mergedTags = (it.exists && p.conflict === 'merge' && existingItem) ? existingItem.tags : it.tags;
    const keepLinks = (it.exists && p.conflict === 'merge' && existingItem) ? existingItem.links : undefined;
    const keepInject = (it.exists && p.conflict === 'merge' && existingItem) ? existingItem.inject : undefined;
    addManagedItem(kindKey, name, { favorite: existingItem?.favorite, locked: existingItem?.locked, order: existingItem?.order, desc, tags: mergedTags, links: keepLinks, inject: keepInject });
    committedKinds.add(it.kind);
    if (writeback) addWb(kindKey, { name, desc, tags: mergedTags });
  }

  let wbSummary = '';
  if (writeback && wbByKind.size) {
    let wbWritten = 0, wbSkipped = 0;
    for (const [kind, items] of wbByKind) {
      try {
        const res = await writeInitialItemsForKind(kind, items, wbMode);
        wbWritten += res.written; wbSkipped += res.skipped;
      } catch (e) { console.warn('[ai-summarize] 回写初始失败', kind, e); }
    }
    wbSummary = `；回写初始 ${wbWritten} 项（跳过 ${wbSkipped}）`;
  }

  closeModal2();
  toastr?.success?.(`已注入 ${injected} 项${merged ? `、合并 ${merged} 项` : ''}${copied ? `、建副本 ${copied} 项` : ''}${skipped ? `、跳过 ${skipped} 项` : ''}${wbSummary}`);
  // 只有用户确认并确实写入/合并/复制了至少一项后，才消耗对应桶的增量指纹。
  // 发送成功但取消、全选跳过或解析后无可注入内容，都不会让下一轮误跳过原条目。
  const committedTaskIds = new Set<string>();
  for (const result of results) {
    if (!committedKinds.has(result.kind)) continue;
    for (const taskId of result.taskIds || []) {
      committedTaskIds.add(taskId);
      const task = getTasks().find(t => t.taskId === taskId);
      if (getIncrEnabled() && task && contents) recordIncrSent(task.book, task.entryName, contents.get(taskId) || '');
    }
  }
  // 只清本轮已执行的任务（按 taskId），其它排队任务保留
  for (const id of committedTaskIds) { try { removeTask(id); } catch (e) { void e; } }
  renderPanel();
}

function openSnapshotsModal(): void {
  const snaps = getSnapshots();
  const rows = snaps.length ? snaps.map(s => {
    const time = new Date(s.ts).toLocaleString();
    const names = s.snapshots.map(x => x.name).join('、');
    return `<div class="th-ai-snap-row" style="display:flex;gap:8px;align-items:center;padding:8px 10px;background:var(--bg3);border-radius:8px">
      <div style="min-width:0;flex:1">
        <div style="font-weight:600;font-size:13px">${esc(s.label)}</div>
        <div style="font-size:11px;color:var(--tx3)">${esc(time)} · ${s.snapshots.length} 项：${esc(names.slice(0, 60))}${names.length > 60 ? '…' : ''}</div>
      </div>
      <button class="th-btn th-btn-mini th-btn-primary" data-snap-roll="${s.ts}"><i class="fa-solid fa-rotate-left"></i> 回滚</button>
      <button class="th-btn th-btn-mini" data-snap-del="${s.ts}">删</button>
    </div>`;
  }).join('') : '<div style="padding:14px;color:var(--tx3);font-size:13px;text-align:center">还没封存时光呢（AI 注入覆盖/合并卡片时自动记录）</div>';
  const html = `<div class="th-ai-snaps" style="padding:14px;display:flex;flex-direction:column;gap:10px;max-height:74vh">
    <div style="font-size:13px;color:var(--tx2);line-height:1.6">注入快照（最近 20 次覆盖/合并前的旧卡片值），可回滚恢复。</div>
    <div style="display:flex;flex-direction:column;gap:6px;overflow:auto;padding-right:4px">${rows}</div>
    <div style="display:flex;justify-content:space-between;align-items:center">
      <button class="th-btn th-btn-mini th-btn-reject" id="th-ai-snap-clear" type="button" style="visibility:${snaps.length?'visible':'hidden'}"><i class="fa-solid fa-trash-can"></i> 清空全部</button>
      <button class="th-btn" id="th-ai-snap-back" type="button">返回</button>
    </div>
  </div>`;
  openModal2('注入快照 / 回滚', html, { replace: true, revive: openSnapshotsModal });
  qs('#th-ai-snap-back')?.addEventListener('click', () => {
    if (LAST_SEND) openInjectConfirm(LAST_SEND.results); else { closeAllModal2(); renderPanel(); }
  });
  qs('#th-ai-snap-clear')?.addEventListener('click', () => {
    if(!getSnapshots().length) return;
    void thConfirm({
      title: '清空全部快照', message: '确认删除所有注入快照？此操作不可恢复。', confirmText: '清空',
      danger: true,
    }).then(ok => {
      if(!ok) return;
      clearSnapshots();
      toastr?.success?.('已清空全部快照');
      openSnapshotsModal();
    });
  });
  qs('.th-ai-snaps')?.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const rollBtn = t.closest('[data-snap-roll]') as HTMLElement | null;
    const delBtn = t.closest('[data-snap-del]') as HTMLElement | null;
    if (rollBtn) {
      const ts = Number(rollBtn.getAttribute('data-snap-roll'));
      confirmRollback(ts);
    } else if (delBtn) {
      const ts = Number(delBtn.getAttribute('data-snap-del'));
      deleteSnapshot(ts);
      toastr?.success?.('已删除快照');
      openSnapshotsModal();
    }
  });
}

function confirmRollback(ts: number): void {
  const html = `<div style="padding:16px;display:flex;flex-direction:column;gap:14px">
    <div style="font-size:13px;color:var(--tx2);line-height:1.7">确认回滚？将把该快照记录的卡片恢复为注入前的旧值（注入前不存在的卡片会被删除）。此操作会覆盖当前这些卡片的内容。</div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn" id="th-ai-roll-cancel">取消</button>
      <button class="th-btn th-btn-primary" id="th-ai-roll-go"><i class="fa-solid fa-rotate-left"></i> 确认回滚</button>
    </div>
  </div>`;
  openModal2('确认回滚', html);
  qs('#th-ai-roll-cancel')?.addEventListener('click', closeModal2);
  qs('#th-ai-roll-go')?.addEventListener('click', () => {
    const r = rollbackSnapshot(ts);
    toastr?.success?.(`已回滚：恢复 ${r.restored} 项${r.deleted ? `、删除 ${r.deleted} 项` : ''}`);
    closeModal2();
  });
}
function mergeDesc(kind: ManagedKind, name: string, newDesc: string): string {
  const old = getManagedItems(kind)[name];
  if (!old) return newDesc;
  if (kind === 'location' || kind === 'event') {
    return (newDesc && newDesc.trim()) ? newDesc : old.desc;
  }
  let oldObj: Record<string, any> = {};
  let newObj: Record<string, any> = {};
  try { oldObj = old.desc ? JSON.parse(old.desc) : {}; } catch (e) { void e; }
  try { newObj = newDesc ? JSON.parse(newDesc) : {}; } catch (e) { void e; }
  const out: Record<string, any> = { ...oldObj };
  for (const [k, v] of Object.entries(newObj)) {
    if (v != null && v !== '' && !(typeof v === 'number' && v === 0 && oldObj[k])) out[k] = v;
  }
  return JSON.stringify(out);
}

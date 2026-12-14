// 世界书激活监控
// 监听 tavern_events.WORLD_INFO_ACTIVATED，记录每轮 AI 请求激活了哪些世界书条目，
// 在面板里实时列出（条目名 / 所属世界书 / 触发关键词）。调试绿灯关键词时能看见到底喂了什么给 AI。
// 命令式 innerHTML + openModal2 + getRoot 跨窗口兜底，不引 Vue。
import { esc, qs } from '../lib/dom-utils';
import { openModal2 } from '../lib/status-bar-bridge';
import { centerNav, registerCenterPage } from '../lib/settings-center';
import { getRoot } from '../lib/tavern-api';

export type ActivatedEntry = { world?: string; comment?: string; key?: string[]; keys?: string[]; uid?: number | string };
export type ActivationRecord = { ts: number; entries: ActivatedEntry[] };

const MAX_RECORDS = 20;
let _records: ActivationRecord[] = [];
let _listening = false;
let _off: (() => void) | null = null;

export function getLatestActivationRecord(): ActivationRecord | null {
  return _records[0] ? { ts: _records[0].ts, entries: [..._records[0].entries] } : null;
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
function getEvents(): any {
  try {
    const w = window as any;
    return w.tavern_events || (getRoot() && getRoot().tavern_events) || null;
  } catch { return null; }
}

// 在模块加载后即开始监听（不依赖面板打开），把激活记录攒进环形缓冲。
export function startActivationMonitor(): void {
  if (_listening) return;
  const evOn = getFn('eventOn');
  const events = getEvents();
  const evtName = events?.WORLD_INFO_ACTIVATED || 'world_info_activated';
  if (typeof evOn !== 'function') return;
  const handler = (entries: ActivatedEntry[]) => {
    try {
      const arr = Array.isArray(entries) ? entries : [];
      _records.unshift({ ts: Date.now(), entries: arr.map(e => ({ world: e?.world, comment: e?.comment, key: e?.key, keys: (e as any)?.keys, uid: e?.uid })) });
      if (_records.length > MAX_RECORDS) _records = _records.slice(0, MAX_RECORDS);
      refreshMonitorBody();
    } catch (e) { console.warn('[activation-monitor] handler', e); }
  };
  try {
    const ret = evOn(evtName, handler);
    _off = typeof ret?.stop === 'function'
      ? () => { try { ret.stop(); } catch (e) { void e; } }
      : typeof ret === 'function'
        ? ret
        : (() => { try { const evOff = getFn('eventRemoveListener') || getFn('eventOff'); evOff?.(evtName, handler); } catch (e) { void e; } });
    _listening = true;
  } catch (e) { console.warn('[activation-monitor] 监听启动失败', e); }
}

export function stopActivationMonitor(): void {
  try { if (_off) { _off(); _off = null; } } catch (e) { void e; }
  _listening = false;
}

function entryKeys(e: ActivatedEntry): string {
  const ks = e.key || e.keys || [];
  return Array.isArray(ks) && ks.length ? ks.join(' / ') : '';
}

function renderRecords(): string {
  if (!_records.length) {
    return `<div style="padding:18px;color:var(--tx3);font-size:13px;text-align:center;line-height:1.8">
      暂无激活记录。<br>发起一次 AI 对话后，这里会实时列出本轮激活的世界书条目（绿灯/蓝灯触发）。
    </div>`;
  }
  return _records.map((rec, i) => {
    const time = new Date(rec.ts).toLocaleTimeString();
    const rows = rec.entries.length ? rec.entries.map(e => {
      const ks = entryKeys(e);
      return `<div class="th-am-entry">
        <i class="fa-solid fa-circle-dot" style="color:var(--mint);font-size:9px"></i>
        <span class="th-am-name">${esc(e.comment || '(无名条目)')}</span>
        <span class="th-am-world"><i class="fa-solid fa-book"></i> ${esc(e.world || '?')}</span>
        ${ks ? `<span class="th-am-keys" title="触发关键词">🔑 ${esc(ks.slice(0, 60))}</span>` : ''}
      </div>`;
    }).join('') : '<div style="font-size:12px;color:var(--tx3);padding:4px 8px">本轮无条目激活</div>';
    return `<div class="th-am-rec">
      <div class="th-am-rec-head">${i === 0 ? '<span class="th-am-latest">最新</span> ' : ''}${esc(time)} · 激活 ${rec.entries.length} 条</div>
      <div class="th-am-rec-body">${rows}</div>
    </div>`;
  }).join('');
}

function refreshMonitorBody(): void {
  const body = qs('#th-am-body');
  if (body) body.innerHTML = renderRecords();
  const nums = qs('#th-am-nums');
  if (nums) nums.innerHTML = renderNums();
}

/** 三格统计：本轮条目 / 记录轮次 / 累计条目。全部来自 _records，不造数。 */
function renderNums(): string {
  const latest = _records[0] ? _records[0].entries.length : 0;
  const rounds = _records.length;
  const total = _records.reduce((a, r) => a + r.entries.length, 0);
  return `<div class="th-am-num"><b>${latest}</b><em>本轮条目</em></div>
    <i class="th-am-div"></i>
    <div class="th-am-num"><b>${rounds}</b><em>记录轮次</em></div>
    <i class="th-am-div"></i>
    <div class="th-am-num"><b>${total}</b><em>累计条目</em></div>`;
}

export function openActivationMonitor(): void {
  startActivationMonitor(); // 打开即确保在监听
  const supported = typeof getFn('eventOn') === 'function';
  /* 顶部统计条按设计稿 .mon-head（L1605-1612）：三个大数字 + 分隔线 + 右侧刷新。
     原来这里只有一行「世界书激活监控 · 最近 20 轮」的标题，面板打开后是一片空框，
     看不出「这一轮到底喂了多少条」——而这正是这个面板存在的理由。 */
  const html = `<div class="th-am">
    <div class="th-am-head">
      <div class="th-am-nums" id="th-am-nums">${renderNums()}</div>
      <span class="th-am-sp"></span>
      <button class="th-btn th-btn-mini" id="th-am-refresh" title="手动刷新激活列表"><i class="fa-solid fa-rotate"></i> 刷新</button>
      <button class="th-btn th-btn-mini" id="th-am-clear">清空</button>
    </div>
    ${supported ? '' : '<div class="th-am-warn">当前环境未提供 eventOn 接口，无法监听激活事件。</div>'}
    <div class="th-am-body" id="th-am-body">${renderRecords()}</div>
  </div>`;
  openModal2('<i class="fa-solid fa-satellite-dish"></i> 激活监控', html, { maxWidth: 'min(640px,94vw)', reset: true, revive: openActivationMonitor, nav: centerNav('monitor') });
  qs('#th-am-clear')?.addEventListener('click', () => { _records = []; refreshMonitorBody(); });
  qs('#th-am-refresh')?.addEventListener('click', () => {
    startActivationMonitor(); // 确保监听仍在（环境重载后可能掉线）
    refreshMonitorBody();
    try { (window as any).toastr?.info?.(`已刷新 · 当前 ${_records.length} 轮记录`); } catch { /* noop */ }
  });
}

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {})) as any;
  w.__th_activation__ = { openActivationMonitor, startActivationMonitor, stopActivationMonitor };
} catch (e) { void e; }

// 登记到设置中心导航
registerCenterPage('monitor', openActivationMonitor);

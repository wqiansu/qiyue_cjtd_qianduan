// ============================================================================
// wb-trigger-console.ts — 世界书触发控制台（地点 / 节日 / 事件簿 / NSFW 防爆 Token 总控）
//
// 职责：
//   1. 解决绿灯条目过多导致单轮误触爆 Token 的痛点，让玩家在一个面板内精细控制：
//      - 地点（202 条 · 按云海舆图 9 大区归类 · 支持「全关手选 / 仅开当前大区 / 仅开当前地点 / 全开」+ 自定义情景方案）
//      - 节日与历法（学年历总纲 + 12 月历 + 82 节日绿灯 + 一键按当前日期同步）
//      - 角色/地点专属事件簿（235 条默认关闭，支持「在场角色优先」筛选与手动勾选 + 一键清场）
//      - NSFW 与 DLC 套装（45 条绿灯 NSFW 玩法/体位/技巧/道具 + 穿搭/文风，与顶栏 SFW/NSFW 开关完全联动）
//      - 角色档案（33 条，遵循设计保持绿灯常开不自动关闭）与基础设定集
//   2. 全部修改走单次原子 safeUpdateWorldbookWith 落盘，并同步刷新 clearEntryCache 与 SFW/NSFW 状态。
// ============================================================================
import { esc, escAttr, qs2 } from '../lib/dom-utils';
import { openModal2, getCurrentStatusData } from '../lib/status-bar-bridge';
import { safeGetWorldbook, safeUpdateWorldbookWith } from '../lib/tavern-api';
import { clearEntryCache } from '../lib/world/worldbook';
import { allRegionGeo, mapNodes } from '../lib/world/map-geo';
import {
  resolveActiveBoundWorldbook,
  inspectNsfwStatus,
  toggleNsfwMode,
  openNsfwScopeEditor,
  refreshNsfwToggleControl,
  type NsfwStatusSnapshot,
} from './nsfw-toggle';
import { openCalendarSyncModal } from './calendar-sync-modal';
import { syncCalendarWorldbookForDate } from '../lib/world/calendar-wb-sync';
import { openActivationMonitor, getLatestActivationRecord } from './activation-monitor';
import { getLocationWbSyncConfig, saveLocationWbSyncConfig } from '../lib/world/location-wb-sync';
import { thPrompt, thConfirm } from '../lib/world/ui-kit';

export interface WorldbookLoadSummary {
  book: string;
  blueOn: number;
  greenOn: number;
  totalChars: number;
  level: 'ok' | 'warn' | 'hot';
}

export async function inspectWorldbookLoadSummary(): Promise<WorldbookLoadSummary | null> {
  const book = resolveActiveBoundWorldbook();
  if (!book) return null;
  try {
    const entries = await safeGetWorldbook(book);
    if (!Array.isArray(entries)) return null;
    const stats = estimateEnabledChars(entries);
    const level: 'ok' | 'warn' | 'hot' = stats.greenOn > 150 ? 'hot' : stats.greenOn > 80 ? 'warn' : 'ok';
    return { book, blueOn: stats.blueOn, greenOn: stats.greenOn, totalChars: stats.blueChars + stats.greenChars, level };
  } catch {
    return null;
  }
}

type ConsoleTab = 'locations' | 'festivals' | 'events' | 'dlc' | 'chars';

interface ScenePreset {
  id: string;
  name: string;
  enabledNames: string[];
  createdAt: number;
}

const LS_PRESETS_KEY = '_th_wb_console_presets_v1';

const _ui = {
  tab: 'locations' as ConsoleTab,
  query: '',
  onlyEnabled: false,
  regionId: 'all',
  festMonth: 0, // 0 = all
  onlyPresentEvents: false,
  dlcGroup: 'all',
};

function loadPresets(): ScenePreset[] {
  try {
    const raw = localStorage.getItem(LS_PRESETS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(x => x && typeof x.name === 'string' && Array.isArray(x.enabledNames)) : [];
  } catch {
    return [];
  }
}

function savePresets(list: ScenePreset[]): void {
  try {
    localStorage.setItem(LS_PRESETS_KEY, JSON.stringify(list));
  } catch (e) {
    void e;
  }
}

function isConstantEntry(e: WorldbookEntry): boolean {
  return (e as any)?.strategy?.type === 'constant' || (e as any)?.constant === true;
}

function getKeywords(e: WorldbookEntry): string[] {
  const sKeys = (e as any)?.strategy?.keys;
  if (Array.isArray(sKeys)) return sKeys.map((k: unknown) => String(k || '').trim()).filter(Boolean);
  const keys = (e as any)?.keys;
  if (Array.isArray(keys)) return keys.map((k: unknown) => String(k || '').trim()).filter(Boolean);
  return [];
}

function classifyEntry(name: string): ConsoleTab {
  if (name.startsWith('[地点]')) return 'locations';
  if (name === '学年历_总纲' || /^\[历法\]\d{2}月_/.test(name) || name.startsWith('[事件]节日_')) return 'festivals';
  if (name.startsWith('[事件]')) return 'events';
  if (name.startsWith('[DLC]') || name === 'NSFW档案') return 'dlc';
  return 'chars';
}

function dlcSubGroup(name: string): string {
  if (name.includes('NSFW_玩法') || name.includes('NSFW套17')) return 'NSFW玩法';
  if (name.includes('NSFW_体位')) return 'NSFW体位';
  if (name.includes('NSFW_技巧')) return 'NSFW技巧';
  if (name.includes('NSFW_道具')) return 'NSFW道具';
  if (name.includes('NSFW')) return 'NSFW核心';
  if (name.includes('穿搭')) return '穿搭衣柜';
  if (name.includes('文风')) return '文风流派';
  if (name.includes('偶像企划库')) return '偶像企划';
  return '其它DLC';
}

function buildPlaceRegionLookup(): Map<string, string> {
  const m = new Map<string, string>();
  try {
    for (const n of mapNodes()) {
      if (n.wb) m.set(n.wb, n.rg);
      if (n.full) m.set(n.full, n.rg);
    }
  } catch { /* ignore */ }
  return m;
}

function readMvuContext(): { date: string; region: string; place: string; presentNpcs: string[] } {
  const data = getCurrentStatusData() || {};
  const w = (data['世界信息'] && typeof data['世界信息'] === 'object') ? data['世界信息'] : {};
  const npcs = (data['NPC'] && typeof data['NPC'] === 'object') ? data['NPC'] : {};
  const presentNpcs: string[] = [];
  for (const [nm, info] of Object.entries(npcs)) {
    if (nm.startsWith('$') || nm.startsWith('_') || !info || typeof info !== 'object') continue;
    const raw = Array.isArray((info as any)['是否在场']) ? (info as any)['是否在场'][0] : (info as any)['是否在场'];
    if (raw === true || raw === 'true' || raw === 1 || raw === '是') presentNpcs.push(nm);
  }
  return {
    date: String(w['日期'] || '').trim(),
    region: String(w['当前所处区域名称'] || '').trim(),
    place: String(w['具体位置'] || '').trim(),
    presentNpcs,
  };
}

function estimateEnabledChars(entries: WorldbookEntry[]): { blueOn: number; greenOn: number; blueChars: number; greenChars: number } {
  let blueOn = 0;
  let greenOn = 0;
  let blueChars = 0;
  let greenChars = 0;
  for (const e of entries) {
    if (!e.enabled) continue;
    const len = String(e.content || '').length;
    if (isConstantEntry(e)) {
      blueOn++;
      blueChars += len;
    } else {
      greenOn++;
      greenChars += len;
    }
  }
  return { blueOn, greenOn, blueChars, greenChars };
}

function fmtK(chars: number): string {
  return chars >= 1000 ? `${(chars / 1000).toFixed(1)}k` : String(chars);
}

async function batchMutateWorldbook(
  book: string,
  mutator: (entries: WorldbookEntry[]) => WorldbookEntry[],
): Promise<void> {
  await safeUpdateWorldbookWith(book, mutator);
  try { clearEntryCache(); } catch { /* ignore */ }
  void refreshNsfwToggleControl();
  try { window.dispatchEvent(new CustomEvent('th-wb-console-changed')); } catch { /* ignore */ }
}

function renderEntryRow(
  e: WorldbookEntry,
  showKeywords = true,
  contextTag?: { label: string; color: string; bg: string } | null,
): string {
  const nm = String(e.name || '');
  const isBlue = isConstantEntry(e);
  const kws = getKeywords(e);
  const len = String(e.content || '').length;
  const kwPreview = showKeywords && !isBlue && kws.length
    ? `<span style="font-size:11px;color:#8e7292;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escAttr(kws.join('、'))}">词：${esc(kws.slice(0, 5).join(' · '))}${kws.length > 5 ? ` +${kws.length - 5}` : ''}</span>`
    : '';
  const ctxPill = contextTag
    ? `<span style="flex:none;padding:0 6px;border-radius:999px;font-size:10px;font-weight:800;background:${contextTag.bg};color:${contextTag.color};border:1px solid ${contextTag.color}33;">${esc(contextTag.label)}</span>`
    : '';
  return `
    <div class="th-wbc-row" data-wbc-name="${escAttr(nm)}" style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:${e.enabled ? 'rgba(255,248,252,.98)' : (contextTag ? 'rgba(255,253,247,.95)' : 'rgba(250,248,252,.72)')};border:1px solid ${e.enabled ? 'rgba(248,196,222,.92)' : (contextTag ? 'rgba(244,216,184,.9)' : 'rgba(232,222,238,.8)')};">
      <input type="checkbox" class="th-wbc-toggle" data-wbc-name="${escAttr(nm)}" ${e.enabled ? 'checked' : ''} style="flex:none;width:15px;height:15px;cursor:pointer;accent-color:#ea6898;" />
      <button type="button" class="th-wbc-lamp" data-wbc-name="${escAttr(nm)}" title="点击切换蓝灯（常驻）/ 绿灯（关键词触发）" style="flex:none;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:800;cursor:pointer;border:1px solid ${isBlue ? 'rgba(130,178,246,.9)' : 'rgba(134,218,184,.9)'};background:${isBlue ? 'rgba(232,243,255,.96)' : 'rgba(230,250,240,.96)'};color:${isBlue ? '#2d6cc4' : '#1e865f'};">
        ${isBlue ? '蓝灯' : '绿灯'}
      </button>
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;">
        <div style="display:flex;align-items:center;gap:5px;min-width:0;">
          <span style="font-size:12.5px;font-weight:700;color:${e.enabled ? '#4b3248' : (contextTag ? '#5f4258' : '#8d7890')};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escAttr(nm)}">${esc(nm)}</span>
          ${ctxPill}
        </div>
        ${kwPreview}
      </div>
      <span style="flex:none;font-size:11px;color:#98809b;font-variant-numeric:tabular-nums;">${fmtK(len)}字</span>
    </div>
  `;
}

function buildConsoleHtml(
  book: string,
  entries: WorldbookEntry[],
  nsfw: NsfwStatusSnapshot | null,
): string {
  const mvu = readMvuContext();
  const stats = estimateEnabledChars(entries);
  const presets = loadPresets();
  const regions = allRegionGeo();
  const placeRgMap = buildPlaceRegionLookup();

  const byTab: Record<ConsoleTab, WorldbookEntry[]> = {
    locations: [],
    festivals: [],
    events: [],
    dlc: [],
    chars: [],
  };
  for (const e of entries) {
    byTab[classifyEntry(String(e.name || ''))].push(e);
  }

  const countOn = (arr: WorldbookEntry[]) => arr.filter(e => e.enabled).length;
  // 提取当前已启用的地点编号/地名、已启用的月度历法月份、以及当前在场 NPC，用于把对应事件簿自动排到最前面
  const enabledPlaceIds = new Set<string>();
  const enabledPlaceNames = new Set<string>();
  const enabledCalMonths = new Set<string>();
  for (const e of entries) {
    if (!e.enabled) continue;
    const nm = String(e.name || '');
    const lm = nm.match(/^\[地点\](\d{1,3})(.+)$/);
    if (lm) {
      enabledPlaceIds.add(lm[1].padStart(3, '0'));
      enabledPlaceNames.add(lm[2].trim());
    }
    const cm = nm.match(/^\[历法\](\d{2})月_/);
    if (cm) enabledCalMonths.add(cm[1]);
  }
  const presentNpcSet = new Set(mvu.presentNpcs);

  type EventLinkMeta = { priority: number; label: string; color: string; bg: string };
  const getEventLinkMeta = (e: WorldbookEntry): EventLinkMeta | null => {
    const nm = String(e.name || '');
    const fm = nm.match(/^\[事件\]节日_(\d{2})\d{2}_/);
    if (fm && enabledCalMonths.has(fm[1])) {
      return { priority: 1, label: '已开月历关联', color: '#2b6ec2', bg: 'rgba(232,243,255,.96)' };
    }
    const pm = nm.match(/^\[事件\]地点(\d{1,3})_([^_]+)/);
    if (pm) {
      const pid = pm[1].padStart(3, '0');
      const pname = pm[2].trim();
      const isCurPlace = !!mvu.place && (pname === mvu.place || mvu.place.includes(pname) || pname.includes(mvu.place));
      if (isCurPlace) {
        return { priority: 0, label: '当前地点关联', color: '#b85c14', bg: 'rgba(255,240,218,.98)' };
      }
      if (enabledPlaceIds.has(pid) || enabledPlaceNames.has(pname)) {
        return { priority: 1, label: '已开地点关联', color: '#1e865f', bg: 'rgba(230,250,240,.96)' };
      }
    }
    const rm = nm.match(/^\[事件\]角色\d+_([^_]+)/);
    if (rm && presentNpcSet.has(rm[1].trim())) {
      return { priority: 1, label: '在场角色关联', color: '#c84b7c', bg: 'rgba(255,232,242,.96)' };
    }
    return null;
  };

  const sortEnabledFirst = (arr: WorldbookEntry[]) => {
    const on: WorldbookEntry[] = [];
    const off: WorldbookEntry[] = [];
    for (const e of arr) (e.enabled ? on : off).push(e);
    return [...on, ...off];
  };
  const sortWithContextLinks = (arr: WorldbookEntry[]) => {
    const tierOn: WorldbookEntry[] = [];
    const tierLinkedCur: WorldbookEntry[] = [];
    const tierLinked: WorldbookEntry[] = [];
    const tierRest: WorldbookEntry[] = [];
    for (const e of arr) {
      if (e.enabled) { tierOn.push(e); continue; }
      const meta = getEventLinkMeta(e);
      if (meta && meta.priority === 0) tierLinkedCur.push(e);
      else if (meta) tierLinked.push(e);
      else tierRest.push(e);
    }
    return [...tierOn, ...tierLinkedCur, ...tierLinked, ...tierRest];
  };
  const q = _ui.query.trim().toLowerCase();
  const matchSearch = (e: WorldbookEntry) => {
    if (_ui.onlyEnabled && !e.enabled) return false;
    if (!q) return true;
    const nm = String(e.name || '').toLowerCase();
    if (nm.includes(q)) return true;
    return getKeywords(e).some(k => k.toLowerCase().includes(q));
  };

  const tabBtn = (id: ConsoleTab, label: string, on: number, total: number) => `
    <button type="button" class="th-wbc-tab" data-wbc-tab="${id}" style="padding:6px 12px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1px solid ${_ui.tab === id ? 'transparent' : 'rgba(242,214,232,.95)'};background:${_ui.tab === id ? 'linear-gradient(135deg,#ff8eb6,#c894ff)' : 'rgba(255,255,255,.94)'};color:${_ui.tab === id ? '#fff' : '#654862'};">
      ${label} <span style="opacity:.88;font-size:11px;">${on}/${total}</span>
    </button>
  `;

  let bodySection = '';

  if (_ui.tab === 'locations') {
    const locEntries = byTab.locations;
    const regPills = [
      `<button type="button" class="th-wbc-rg" data-wbc-rg="all" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid ${_ui.regionId === 'all' ? '#ff94bb' : 'rgba(236,214,236,.9)'};background:${_ui.regionId === 'all' ? 'rgba(255,232,242,.95)' : '#fff'};color:${_ui.regionId === 'all' ? '#c84b7c' : '#6e5270'};">全部大区 (${countOn(locEntries)}/${locEntries.length})</button>`,
      ...regions.map(rg => {
        const list = locEntries.filter(e => placeRgMap.get(String(e.name || '')) === rg.id);
        const on = countOn(list);
        const active = _ui.regionId === rg.id;
        return `<button type="button" class="th-wbc-rg" data-wbc-rg="${escAttr(rg.id)}" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid ${active ? '#ff94bb' : 'rgba(236,214,236,.9)'};background:${active ? 'rgba(255,232,242,.95)' : '#fff'};color:${active ? '#c84b7c' : '#6e5270'};">${esc(rg.name)} (${on}/${list.length})</button>`;
      }),
    ].join('');

    const visibleLocs = sortEnabledFirst(locEntries.filter(e => {
      if (_ui.regionId !== 'all' && placeRgMap.get(String(e.name || '')) !== _ui.regionId) return false;
      return matchSearch(e);
    }));

    const locSyncCfg = getLocationWbSyncConfig();
    bodySection = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:9px 11px;border-radius:12px;background:rgba(255,244,250,.92);border:1px solid rgba(248,212,232,.9);">
        <span style="font-size:12px;font-weight:800;color:#c24b7c;">防爆快捷模式：</span>
        <button type="button" class="th-btn-sm th-wbc-loc-act" data-act="none" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;">全关（仅手动点选）</button>
        <button type="button" class="th-btn-sm th-wbc-loc-act" data-act="region" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;" title="当前 MVU 区域：${escAttr(mvu.region || '未读取')}">仅开当前大区</button>
        <button type="button" class="th-btn-sm th-wbc-loc-act" data-act="place" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;" title="当前 MVU 具体位置：${escAttr(mvu.place || '未读取')}">仅开当前地点</button>
        <button type="button" class="th-btn-sm th-wbc-loc-act" data-act="all" style="padding:4px 10px;border-radius:999px;font-size:11.5px;cursor:pointer;">全开绿灯</button>
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:700;color:#8c547a;cursor:pointer;margin-left:auto;" title="跨大区移动时默认自动切换为新大区地点绿灯，并在快捷栏提示可一键「不切换」恢复">
          <input type="checkbox" class="th-wbc-loc-autosync" ${locSyncCfg.enabled ? 'checked' : ''} />
          <span>跨大区自动切绿灯（可点不切换）</span>
        </label>
        ${_ui.regionId !== 'all' ? '<button type="button" class="th-btn-sm th-wbc-rg-bulk" data-val="1" style="padding:4px 10px;border-radius:999px;font-size:11.5px;cursor:pointer;">本区全开</button><button type="button" class="th-btn-sm th-wbc-rg-bulk" data-val="0" style="padding:4px 10px;border-radius:999px;font-size:11.5px;cursor:pointer;">本区全关</button>' : ''}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">${regPills}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:6px;max-height:330px;overflow-y:auto;padding-right:2px;">
        ${visibleLocs.length ? visibleLocs.map(e => renderEntryRow(e, true)).join('') : '<div style="font-size:12px;color:#937996;padding:12px 4px;">当前筛选下暂无地点条目。</div>'}
      </div>
    `;
  } else if (_ui.tab === 'festivals') {
    const festEntries = byTab.festivals;
    const months = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const mPills = months.map(m => {
      const active = _ui.festMonth === m;
      return `<button type="button" class="th-wbc-fm" data-m="${m}" style="padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid ${active ? '#ff94bb' : 'rgba(236,214,236,.9)'};background:${active ? 'rgba(255,232,242,.95)' : '#fff'};color:${active ? '#c84b7c' : '#6e5270'};">${m === 0 ? '全年' : `${m}月`}</button>`;
    }).join('');
    const visibleFests = sortWithContextLinks(festEntries.filter(e => {
      const nm = String(e.name || '');
      if (_ui.festMonth > 0) {
        const mm = String(_ui.festMonth).padStart(2, '0');
        const hitM = nm.startsWith(`[历法]${mm}月_`) || nm.startsWith(`[事件]节日_${mm}`);
        if (!hitM) return false;
      }
      return matchSearch(e);
    }));
    bodySection = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:9px 11px;border-radius:12px;background:rgba(255,244,250,.92);border:1px solid rgba(248,212,232,.9);">
        <span style="font-size:12px;font-weight:800;color:#c24b7c;">当前日期：${esc(mvu.date || '未读取')}</span>
        <button type="button" class="th-btn-primary th-wbc-fest-sync" style="padding:4px 12px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;">按当前日期自动同步</button>
        <button type="button" class="th-btn-sm th-wbc-open-calsync" style="padding:4px 11px;border-radius:999px;font-size:11.5px;cursor:pointer;">自动窗口设置</button>
        <button type="button" class="th-btn-sm th-wbc-fest-clear" style="padding:4px 11px;border-radius:999px;font-size:11.5px;cursor:pointer;margin-left:auto;">全关 82 条节日事件簿</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">${mPills}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:6px;max-height:330px;overflow-y:auto;padding-right:2px;">
        ${visibleFests.length ? visibleFests.map(e => renderEntryRow(e, true, getEventLinkMeta(e))).join('') : '<div style="font-size:12px;color:#937996;padding:12px 4px;">当前筛选下暂无历法或节日条目。</div>'}
      </div>
    `;
  } else if (_ui.tab === 'events') {
    const evEntries = byTab.events;
    const visibleEvents = sortWithContextLinks(evEntries.filter(e => {
      if (_ui.onlyPresentEvents && !getEventLinkMeta(e)) return false;
      return matchSearch(e);
    }));
    const linkedCount = evEntries.filter(e => !!getEventLinkMeta(e)).length;
    bodySection = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:9px 11px;border-radius:12px;background:rgba(255,244,250,.92);border:1px solid rgba(248,212,232,.9);">
        <span style="font-size:12px;color:#6f5270;">已开地点 / 在场角色对应的事件簿已自动置顶，按需手动勾选：</span>
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;cursor:pointer;color:#b84979;">
          <input type="checkbox" class="th-wbc-ev-present" ${_ui.onlyPresentEvents ? 'checked' : ''} />
          <span>仅看已开地点 / 在场角色关联 (${linkedCount}条)</span>
        </label>
        <button type="button" class="th-btn-sm th-wbc-ev-clear" style="padding:4px 11px;border-radius:999px;font-size:11.5px;cursor:pointer;margin-left:auto;">一键全关所有专属事件簿</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:6px;max-height:350px;overflow-y:auto;padding-right:2px;">
        ${visibleEvents.length ? visibleEvents.map(e => renderEntryRow(e, true, getEventLinkMeta(e))).join('') : '<div style="font-size:12px;color:#937996;padding:12px 4px;">没有匹配的专属事件簿条目。</div>'}
      </div>
    `;
  } else if (_ui.tab === 'dlc') {
    const dlcEntries = byTab.dlc;
    const groupOrder = ['all', 'NSFW玩法', 'NSFW体位', 'NSFW技巧', 'NSFW道具', 'NSFW核心', '穿搭衣柜', '文风流派', '偶像企划', '其它DLC'];
    const gPills = groupOrder.map(g => {
      const list = g === 'all' ? dlcEntries : dlcEntries.filter(e => dlcSubGroup(String(e.name || '')) === g);
      if (g !== 'all' && !list.length) return '';
      const active = _ui.dlcGroup === g;
      return `<button type="button" class="th-wbc-dg" data-dg="${escAttr(g)}" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid ${active ? '#ff94bb' : 'rgba(236,214,236,.9)'};background:${active ? 'rgba(255,232,242,.95)' : '#fff'};color:${active ? '#c84b7c' : '#6e5270'};">${g === 'all' ? '全部' : esc(g)} (${countOn(list)}/${list.length})</button>`;
    }).join('');
    const visibleDlc = sortEnabledFirst(dlcEntries.filter(e => {
      if (_ui.dlcGroup !== 'all' && dlcSubGroup(String(e.name || '')) !== _ui.dlcGroup) return false;
      return matchSearch(e);
    }));
    const isNsfwOn = (nsfw?.enabledCount || 0) > 0;
    bodySection = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:9px 11px;border-radius:12px;background:rgba(255,244,250,.92);border:1px solid rgba(248,212,232,.9);">
        <button type="button" class="th-btn-primary th-wbc-nsfw-toggle" style="padding:5px 13px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;">
          ${isNsfwOn ? `当前 NSFW (${nsfw?.enabledCount}/${nsfw?.matchedTotal}) · 点击切 SFW 全关` : `当前 SFW · 点击一键开启受控 NSFW (${nsfw?.matchedTotal || 45}条)`}
        </button>
        <button type="button" class="th-btn-sm th-wbc-nsfw-scope" style="padding:4px 11px;border-radius:999px;font-size:11.5px;cursor:pointer;">编辑 SFW/NSFW 默认范围</button>
        ${_ui.dlcGroup !== 'all' ? '<button type="button" class="th-btn-sm th-wbc-dg-bulk" data-val="1" style="padding:4px 10px;border-radius:999px;font-size:11.5px;cursor:pointer;margin-left:auto;">本组全开</button><button type="button" class="th-btn-sm th-wbc-dg-bulk" data-val="0" style="padding:4px 10px;border-radius:999px;font-size:11.5px;cursor:pointer;">本组全关</button>' : ''}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">${gPills}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:6px;max-height:330px;overflow-y:auto;padding-right:2px;">
        ${visibleDlc.length ? visibleDlc.map(e => renderEntryRow(e, true)).join('') : '<div style="font-size:12px;color:#937996;padding:12px 4px;">没有匹配的 NSFW / DLC 条目。</div>'}
      </div>
    `;
  } else {
    const visibleChars = sortEnabledFirst(byTab.chars.filter(matchSearch));
    bodySection = `
      <div style="padding:8px 11px;border-radius:12px;background:rgba(238,248,255,.9);border:1px solid rgba(190,222,248,.9);font-size:12px;color:#3b618a;">
        <b>角色档案保护说明：</b>33 位仙主的角色档案默认保持绿灯全开，不执行任何自动关闭策略；这里仅供查阅与必要时的单条手动微调。
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:6px;max-height:360px;overflow-y:auto;padding-right:2px;">
        ${visibleChars.length ? visibleChars.map(e => renderEntryRow(e, true)).join('') : '<div style="font-size:12px;color:#937996;padding:12px 4px;">没有匹配的角色或设定集条目。</div>'}
      </div>
    `;
  }

  const presetBar = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:7px 10px;border-radius:11px;background:rgba(255,255,255,.9);border:1px dashed rgba(232,206,238,.95);font-size:11.5px;">
      <span style="font-weight:800;color:#8e68b4;">情景方案：</span>
      ${presets.map(p => `
        <span style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:999px;background:rgba(244,238,255,.95);border:1px solid rgba(218,200,248,.95);">
          <button type="button" class="th-wbc-preset-apply" data-pid="${escAttr(p.id)}" style="border:none;background:none;color:#6c4ca6;font-size:11.5px;font-weight:700;cursor:pointer;padding:0;">${esc(p.name)} (${p.enabledNames.length})</button>
          <button type="button" class="th-wbc-preset-del" data-pid="${escAttr(p.id)}" title="删除方案" style="border:none;background:none;color:#b292c8;font-size:11px;cursor:pointer;padding:0 0 0 3px;">×</button>
        </span>
      `).join('')}
      <button type="button" class="th-btn-sm th-wbc-preset-save" style="padding:2px 10px;border-radius:999px;font-size:11px;cursor:pointer;">+ 保存当前勾选为方案</button>
    </div>
  `;

  const entryByName = new Map<string, WorldbookEntry>();
  for (const e of entries) entryByName.set(String(e.name || ''), e);
  const latestAct = getLatestActivationRecord();
  const lastHits = (latestAct?.entries || [])
    .map(hit => {
      const nm = String(hit.comment || '').trim();
      const matched = entryByName.get(nm);
      return { name: nm, matched, chars: matched ? String(matched.content || '').length : 0 };
    })
    .filter(x => x.name);
  const lastHitChars = lastHits.reduce((a, b) => a + b.chars, 0);
  const lastActBar = lastHits.length
    ? `
      <div style="display:flex;flex-direction:column;gap:6px;padding:8px 11px;border-radius:12px;background:rgba(255,250,242,.95);border:1px solid rgba(246,210,164,.9);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;">
          <b style="color:#b86b24;">上一轮真实触发：${lastHits.length} 条（约 ${fmtK(lastHitChars)} 字）· 点「闭麦」立关误触条目</b>
          <span style="font-size:11px;color:#9b7c5e;">${new Date(latestAct!.ts).toLocaleTimeString()}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:5px;max-height:92px;overflow-y:auto;">
          ${lastHits.map(h => {
            const canMute = !!h.matched && h.matched.enabled;
            const muted = !!h.matched && !h.matched.enabled;
            return `<span style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;background:${muted ? 'rgba(240,236,244,.85)' : '#fff'};border:1px solid ${muted ? 'rgba(216,206,226,.9)' : 'rgba(244,200,152,.95)'};color:${muted ? '#9b8ca2' : '#5e4038'};">
              <span style="${muted ? 'text-decoration:line-through;' : ''}">${esc(h.name)}</span>
              ${h.chars ? `<em style="font-style:normal;opacity:.7;font-size:10px;">${fmtK(h.chars)}</em>` : ''}
              ${canMute ? `<button type="button" class="th-wbc-mute" data-wbc-mute="${escAttr(h.name)}" title="立即关闭此世界书条目" style="border:none;background:rgba(255,222,232,.95);color:#c43b68;border-radius:999px;padding:0 6px;font-size:10px;font-weight:800;cursor:pointer;">闭麦</button>` : (muted ? '<span style="font-size:10px;color:#8c7b96;">已关</span>' : '')}
            </span>`;
          }).join('')}
        </div>
      </div>
    `
    : '';

  return `
    <div class="th-wbc-wrap" style="display:flex;flex-direction:column;gap:11px;color:#4a3346;">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 13px;border-radius:14px;background:linear-gradient(135deg,rgba(255,240,248,.94),rgba(242,244,255,.88));border:1px solid rgba(255,208,230,.92);">
        <div style="display:flex;flex-direction:column;gap:3px;">
          <div style="font-size:13px;font-weight:800;color:#c94d7f;">主世界书：${esc(book)}（共 ${entries.length} 条）</div>
          <div style="font-size:12px;color:#6c526f;">常驻蓝灯 <b>${stats.blueOn}</b> 条（约 ${fmtK(stats.blueChars)} 字） · 已开绿灯 <b>${stats.greenOn}</b> 条（池总计 ${fmtK(stats.greenChars)} 字）</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="th-btn-sm th-wbc-open-monitor" style="padding:5px 11px;border-radius:999px;font-size:12px;cursor:pointer;"><i class="fa-solid fa-satellite-dish"></i> 激活监控</button>
          <button type="button" class="th-btn-sm th-wbc-open-calsync" style="padding:5px 11px;border-radius:999px;font-size:12px;cursor:pointer;"><i class="fa-solid fa-calendar-days"></i> 节历调度</button>
        </div>
      </div>

      ${lastActBar}
      ${presetBar}

      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
        ${tabBtn('locations', '地点控制', countOn(byTab.locations), byTab.locations.length)}
        ${tabBtn('festivals', '节日与历法', countOn(byTab.festivals), byTab.festivals.length)}
        ${tabBtn('events', '专属事件簿', countOn(byTab.events), byTab.events.length)}
        ${tabBtn('dlc', 'NSFW与DLC', countOn(byTab.dlc), byTab.dlc.length)}
        ${tabBtn('chars', '角色与设定', countOn(byTab.chars), byTab.chars.length)}
      </div>

      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
        <input type="search" class="th-input th-wbc-search" value="${escAttr(_ui.query)}" placeholder="搜索条目名或绿灯关键词..." style="flex:1 1 220px;padding:6px 11px;border-radius:999px;font-size:12.5px;" />
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;cursor:pointer;color:#6c526f;">
          <input type="checkbox" class="th-wbc-only-on" ${_ui.onlyEnabled ? 'checked' : ''} />
          <span>仅看已开启</span>
        </label>
      </div>

      ${bodySection}
    </div>
  `;
}

export async function openWbTriggerConsole(replace = false): Promise<void> {
  const book = resolveActiveBoundWorldbook();
  if (!book) {
    toastr?.warning?.('当前角色卡未绑定主世界书');
    return;
  }
  let entries: WorldbookEntry[] = [];
  let nsfw: NsfwStatusSnapshot | null = null;
  try {
    [entries, nsfw] = await Promise.all([safeGetWorldbook(book), inspectNsfwStatus(book)]);
  } catch (e) {
    toastr?.error?.(`读取世界书失败：${e instanceof Error ? e.message : String(e)}`);
    return;
  }

  openModal2('<i class="fa-solid fa-book-open"></i> 世界书触发控制台（防爆 Token 总控）', buildConsoleHtml(book, entries, nsfw), {
    maxWidth: '880px',
    replace,
    revive: () => { void openWbTriggerConsole(true); },
  });

  const body = qs2('.th-modal-body-2');
  if (!body) return;
  const rerender = () => { void openWbTriggerConsole(true); };
  const placeRgMap = buildPlaceRegionLookup();
  const mvu = readMvuContext();

  // 页签切换
  body.querySelectorAll('.th-wbc-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-wbc-tab') as ConsoleTab | null;
      if (t) { _ui.tab = t; rerender(); }
    });
  });

  // 搜索与仅看已开
  let searchTimer: number | null = null;
  body.querySelector('.th-wbc-search')?.addEventListener('input', e => {
    _ui.query = (e.target as HTMLInputElement).value;
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(rerender, 180);
  });
  body.querySelector('.th-wbc-only-on')?.addEventListener('change', e => {
    _ui.onlyEnabled = (e.target as HTMLInputElement).checked;
    rerender();
  });

  // 快捷入口 & 上一轮真实触发一键闭麦
  body.querySelector('.th-wbc-open-monitor')?.addEventListener('click', () => openActivationMonitor());
  body.querySelectorAll('.th-wbc-open-calsync').forEach(b => b.addEventListener('click', () => { void openCalendarSyncModal(); }));
  body.querySelectorAll('.th-wbc-mute').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-wbc-mute') || '';
      if (!name) return;
      void batchMutateWorldbook(book, wb => wb.map(e => (String(e.name || '') === name ? { ...e, enabled: false } : e)))
        .then(() => { toastr?.success?.(`已闭麦「${name}」`); rerender(); });
    });
  });
  body.querySelector('.th-wbc-loc-autosync')?.addEventListener('change', e => {
    const on = (e.target as HTMLInputElement).checked;
    saveLocationWbSyncConfig({ enabled: on });
    toastr?.info?.(on ? '已开启跨大区自动切地点绿灯（移动时提示可一键撤回）' : '已关闭跨大区自动切换');
  });

  // 单条启用勾选
  body.querySelectorAll('.th-wbc-toggle').forEach(chk => {
    chk.addEventListener('change', () => {
      const name = chk.getAttribute('data-wbc-name') || '';
      const want = (chk as HTMLInputElement).checked;
      if (!name) return;
      void batchMutateWorldbook(book, wb => wb.map(e => (String(e.name || '') === name ? { ...e, enabled: want } : e)))
        .then(rerender);
    });
  });

  // 单条蓝/绿灯切换
  body.querySelectorAll('.th-wbc-lamp').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-wbc-name') || '';
      if (!name) return;
      void batchMutateWorldbook(book, wb => wb.map(e => {
        if (String(e.name || '') !== name) return e;
        const nextType = isConstantEntry(e) ? 'selective' : 'constant';
        const prevStrat = (e as any).strategy && typeof (e as any).strategy === 'object' ? (e as any).strategy : { keys: getKeywords(e) };
        return { ...e, strategy: { ...prevStrat, type: nextType } } as WorldbookEntry;
      })).then(rerender);
    });
  });

  // 地点大区筛选 & 防爆快捷动作
  body.querySelectorAll('.th-wbc-rg').forEach(btn => {
    btn.addEventListener('click', () => {
      _ui.regionId = btn.getAttribute('data-wbc-rg') || 'all';
      rerender();
    });
  });

  body.querySelectorAll('.th-wbc-loc-act').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-act');
      const regions = allRegionGeo();
      const matchedRg = regions.find(r => mvu.region && (mvu.region.includes(r.name) || r.name.includes(mvu.region)))?.id || '';
      void batchMutateWorldbook(book, wb => wb.map(e => {
        const nm = String(e.name || '');
        if (!nm.startsWith('[地点]')) return e;
        if (act === 'none') return { ...e, enabled: false };
        if (act === 'all') return { ...e, enabled: true };
        if (act === 'region') {
          if (!matchedRg) return e;
          return { ...e, enabled: placeRgMap.get(nm) === matchedRg };
        }
        if (act === 'place') {
          if (!mvu.place) return { ...e, enabled: false };
          const bare = nm.replace(/^\[地点\]\d*/, '');
          const hit = bare === mvu.place || mvu.place.includes(bare) || bare.includes(mvu.place);
          return { ...e, enabled: hit };
        }
        return e;
      })).then(() => {
        if (act === 'region' && !matchedRg) toastr?.warning?.(`未能将当前区域「${mvu.region || '空'}」匹配到 9 大区，请手动选择大区`);
        else toastr?.success?.('地点触发范围已更新');
        rerender();
      });
    });
  });

  body.querySelectorAll('.th-wbc-rg-bulk').forEach(btn => {
    btn.addEventListener('click', () => {
      const want = btn.getAttribute('data-val') === '1';
      const rg = _ui.regionId;
      if (rg === 'all') return;
      void batchMutateWorldbook(book, wb => wb.map(e => {
        const nm = String(e.name || '');
        if (!nm.startsWith('[地点]') || placeRgMap.get(nm) !== rg) return e;
        return { ...e, enabled: want };
      })).then(rerender);
    });
  });

  // 节日筛选 & 动作
  body.querySelectorAll('.th-wbc-fm').forEach(btn => {
    btn.addEventListener('click', () => {
      _ui.festMonth = Number(btn.getAttribute('data-m') || 0);
      rerender();
    });
  });
  body.querySelector('.th-wbc-fest-sync')?.addEventListener('click', () => {
    void syncCalendarWorldbookForDate(mvu.date, { force: true }).then(r => {
      if (r.status === 'synced') toastr?.success?.(`已按 ${mvu.date} 同步历法与节日（调整 ${r.changedCount} 条）`);
      else toastr?.info?.('历法与节日已与当前日期对齐');
      rerender();
    });
  });
  body.querySelector('.th-wbc-fest-clear')?.addEventListener('click', () => {
    void batchMutateWorldbook(book, wb => wb.map(e => (String(e.name || '').startsWith('[事件]节日_') ? { ...e, enabled: false } : e)))
      .then(() => { toastr?.success?.('已关闭全部 82 条节日事件簿'); rerender(); });
  });

  // 专属事件簿筛选 & 一键清场
  body.querySelector('.th-wbc-ev-present')?.addEventListener('change', e => {
    _ui.onlyPresentEvents = (e.target as HTMLInputElement).checked;
    rerender();
  });
  body.querySelector('.th-wbc-ev-clear')?.addEventListener('click', () => {
    void batchMutateWorldbook(book, wb => wb.map(e => {
      const nm = String(e.name || '');
      if (nm.startsWith('[事件]') && !nm.startsWith('[事件]节日_')) return { ...e, enabled: false };
      return e;
    })).then(() => { toastr?.success?.('已关闭全部角色/地点专属事件簿'); rerender(); });
  });

  // NSFW & DLC 动作
  body.querySelector('.th-wbc-nsfw-toggle')?.addEventListener('click', () => {
    void toggleNsfwMode(undefined, book).then(() => rerender());
  });
  body.querySelector('.th-wbc-nsfw-scope')?.addEventListener('click', () => openNsfwScopeEditor());
  body.querySelectorAll('.th-wbc-dg').forEach(btn => {
    btn.addEventListener('click', () => {
      _ui.dlcGroup = btn.getAttribute('data-dg') || 'all';
      rerender();
    });
  });
  body.querySelectorAll('.th-wbc-dg-bulk').forEach(btn => {
    btn.addEventListener('click', () => {
      const want = btn.getAttribute('data-val') === '1';
      const dg = _ui.dlcGroup;
      if (dg === 'all') return;
      void batchMutateWorldbook(book, wb => wb.map(e => {
        const nm = String(e.name || '');
        if (classifyEntry(nm) !== 'dlc' || dlcSubGroup(nm) !== dg) return e;
        return { ...e, enabled: want };
      })).then(rerender);
    });
  });

  // 情景方案（仅保存地点 + 事件簿 + DLC 的当前勾选态，绝不触碰 33 条角色档案与核心蓝灯）
  body.querySelector('.th-wbc-preset-save')?.addEventListener('click', () => {
    void thPrompt({
      title: '保存情景方案',
      message: '给当前已勾选的地点 / 事件簿 / NSFW 组合起个名字（如：校园日常 / 温泉约会）：',
      value: '校园日常',
    }).then(name => {
      const trimmed = String(name || '').trim();
      if (!trimmed) return;
      const enabledNames = entries
        .filter(e => e.enabled && ['locations', 'events', 'dlc'].includes(classifyEntry(String(e.name || ''))))
        .map(e => String(e.name || ''));
      const list = loadPresets().filter(p => p.name !== trimmed);
      list.unshift({ id: `p_${Date.now()}`, name: trimmed, enabledNames, createdAt: Date.now() });
      savePresets(list.slice(0, 12));
      toastr?.success?.(`已保存情景方案「${trimmed}」（含 ${enabledNames.length} 条）`);
      rerender();
    });
  });

  body.querySelectorAll('.th-wbc-preset-apply').forEach(btn => {
    btn.addEventListener('click', () => {
      const pid = btn.getAttribute('data-pid');
      const preset = loadPresets().find(p => p.id === pid);
      if (!preset) return;
      const wantSet = new Set(preset.enabledNames);
      void batchMutateWorldbook(book, wb => wb.map(e => {
        const nm = String(e.name || '');
        const tab = classifyEntry(nm);
        if (tab !== 'locations' && tab !== 'events' && tab !== 'dlc') return e;
        return { ...e, enabled: wantSet.has(nm) };
      })).then(() => {
        toastr?.success?.(`已切换至情景方案「${preset.name}」`);
        rerender();
      });
    });
  });

  body.querySelectorAll('.th-wbc-preset-del').forEach(btn => {
    btn.addEventListener('click', () => {
      const pid = btn.getAttribute('data-pid');
      const preset = loadPresets().find(p => p.id === pid);
      if (!preset) return;
      void thConfirm({
        title: '删除情景方案',
        message: `确定删除方案「${preset.name}」？`,
        confirmText: '确认删除',
        cancelText: '取消',
        danger: true,
      }).then(ok => {
        if (!ok) return;
        savePresets(loadPresets().filter(p => p.id !== pid));
        rerender();
      });
    });
  });
}

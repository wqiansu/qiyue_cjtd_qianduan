// ============================================================================
// calendar-wb-sync.ts — 根据 MVU 当前日期自动调度月度学年历与节日事件簿世界书开关
//
// 原则：
//   1. 严格仅操作当前角色卡主世界书（getCharWorldbookNames('current').primary），
//      且仅匹配 `[历法]MM月_*`、`[事件]节日_MMDD_*`（及可选 6 条 `[DLC]偶像企划库_*`），
//      非此间天地卡（无匹配条目）零写入静默跳过；
//   2. 月度学年历：启用当月 + 距月末 <= monthLeadDays 天时预热下月（12 月跨年预热 1 月）；
//   3. 82 条绿灯节日事件簿：在 [开始日 - festLeadDays, 结束日 + festTrailDays] 窗口内启用，
//      窗口外自动关闭，跨年（12/31 ↔ 01/01）与多日节庆均按公历 UTC 天数精确计算；
//   4. 零变化零写入；仅当实际启用态有差异时才执行一次原子 safeUpdateWorldbookWith。
// ============================================================================
import { safeGetCharWorldbookNames, safeGetWorldbook, safeUpdateWorldbookWith, getTavernChatId } from '../tavern-api';
import { clearEntryCache } from './worldbook';

const LS_CAL_SYNC_CFG = '_th_cal_wb_sync_v1';

export interface CalendarWbSyncConfig {
  enabled: boolean;
  monthLeadDays: number;
  festLeadDays: number;
  festTrailDays: number;
  manageIdolCampaigns: boolean;
}

export const DEFAULT_CAL_SYNC_CONFIG: CalendarWbSyncConfig = {
  enabled: true,
  monthLeadDays: 5,
  festLeadDays: 3,
  festTrailDays: 1,
  manageIdolCampaigns: false,
};

export interface ParsedGameDate {
  year: number;
  month: number;
  day: number;
  raw: string;
}

export interface CalendarWbPlanItem {
  name: string;
  kind: 'month' | 'festival' | 'idol';
  shouldEnable: boolean;
  windowLabel: string;
}

export interface CalendarWbPlan {
  date: ParsedGameDate;
  activeMonths: number[];
  items: CalendarWbPlanItem[];
  desiredByName: Map<string, boolean>;
}

export interface CalendarWbSyncResult {
  status: 'synced' | 'unchanged' | 'disabled' | 'no_date' | 'no_book' | 'no_entries' | 'error';
  book: string;
  date: ParsedGameDate | null;
  activeMonths: number[];
  activeFestivals: string[];
  activeIdols: string[];
  totalManaged: number;
  changedCount: number;
  at: number;
  error?: string;
}

// 明确持续多日的节日事件簿（按文件名中段键精确匹配，避免同日多节误判，如 0525 中间考 2 天 vs 鲜灵乳 1 天）
const MULTI_DAY_FESTIVAL_BY_SUBSTR: readonly [string, number][] = [
  ['0101_元旦', 3],
  ['0122_冬季总选举', 2],
  ['0323_霜月赏樱', 3],
  ['0325_春假', 6],
  ['0412_社团招新', 5],
  ['0525_一学期中间考', 2],
  ['0616_修学旅行', 4],
  ['0728_夏日祭', 2],
  ['0803_灵网夏日直拍', 3],
  ['0828_暑假作业', 3],
  ['0919_万花镜秋季总选举', 5],
  ['0928_体育祭筹备', 3],
  ['1001_国庆', 3],
  ['1015_学园文化祭', 3],
  ['1031_万圣节', 2],
  ['1126_二学期中间考', 2],
  ['1201_岁末灵网大赏筹备', 3],
];

// 可选纳管的 6 条偶像企划深化卷（默认不开启，保持独立精准绿灯）
const IDOL_CAMPAIGN_WINDOWS: Record<string, { month: number; day: number; duration: number }> = {
  '[DLC]偶像企划库_冬季总选举速报': { month: 1, day: 22, duration: 2 },
  '[DLC]偶像企划库_心灵之美榜改选': { month: 2, day: 28, duration: 1 },
  '[DLC]偶像企划库_形体之美榜改选': { month: 5, day: 28, duration: 1 },
  '[DLC]偶像企划库_灵网年中榜': { month: 7, day: 1, duration: 1 },
  '[DLC]偶像企划库_秋季总选举': { month: 9, day: 19, duration: 37 },
  '[DLC]偶像企划库_岁末灵网大赏': { month: 12, day: 1, duration: 28 },
};

const MONTH_ENTRY_RE = /^\[历法\](\d{2})月_/;
const FEST_ENTRY_RE = /^\[事件\]节日_(\d{2})(\d{2})_/;

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function getCalendarWbSyncConfig(): CalendarWbSyncConfig {
  try {
    const raw = localStorage.getItem(LS_CAL_SYNC_CFG);
    if (!raw) return { ...DEFAULT_CAL_SYNC_CONFIG };
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return { ...DEFAULT_CAL_SYNC_CONFIG };
    return {
      enabled: p.enabled !== false,
      monthLeadDays: clampInt(p.monthLeadDays, 0, 15, DEFAULT_CAL_SYNC_CONFIG.monthLeadDays),
      festLeadDays: clampInt(p.festLeadDays, 0, 14, DEFAULT_CAL_SYNC_CONFIG.festLeadDays),
      festTrailDays: clampInt(p.festTrailDays, 0, 7, DEFAULT_CAL_SYNC_CONFIG.festTrailDays),
      manageIdolCampaigns: !!p.manageIdolCampaigns,
    };
  } catch {
    return { ...DEFAULT_CAL_SYNC_CONFIG };
  }
}

export function saveCalendarWbSyncConfig(patch: Partial<CalendarWbSyncConfig>): CalendarWbSyncConfig {
  const next: CalendarWbSyncConfig = {
    ...getCalendarWbSyncConfig(),
    ...patch,
  };
  next.monthLeadDays = clampInt(next.monthLeadDays, 0, 15, DEFAULT_CAL_SYNC_CONFIG.monthLeadDays);
  next.festLeadDays = clampInt(next.festLeadDays, 0, 14, DEFAULT_CAL_SYNC_CONFIG.festLeadDays);
  next.festTrailDays = clampInt(next.festTrailDays, 0, 7, DEFAULT_CAL_SYNC_CONFIG.festTrailDays);
  next.enabled = !!next.enabled;
  next.manageIdolCampaigns = !!next.manageIdolCampaigns;
  try {
    localStorage.setItem(LS_CAL_SYNC_CFG, JSON.stringify(next));
  } catch (e) {
    void e;
  }
  return next;
}

const CN_DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function parseCnSmallInt(s: string): number {
  const t = s.trim();
  if (/^\d+$/.test(t)) return Number(t);
  if (t === '十') return 10;
  if (t.includes('十')) {
    const [a, b] = t.split('十');
    const tens = a ? (CN_DIGIT[a] ?? 0) : 1;
    const ones = b ? (CN_DIGIT[b] ?? 0) : 0;
    return tens * 10 + ones;
  }
  return CN_DIGIT[t] ?? NaN;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function utcDayNumber(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

/** 解析 MVU `世界信息.日期`（支持 2026年9月1日 / 9月1日 / 2026-09-01 / 2026/9/1 / 九月一日） */
export function parseGameDate(raw: string): ParsedGameDate | null {
  const s = String(raw || '').trim();
  if (!s) return null;

  let year = 2026;
  let month = NaN;
  let day = NaN;

  const ymdCn = s.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
  const ymdIso = !ymdCn ? s.match(/(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})/) : null;
  const mdCn = !ymdCn && !ymdIso ? s.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/) : null;
  const mdText = !ymdCn && !ymdIso && !mdCn ? s.match(/([一二三四五六七八九十]{1,3})\s*月\s*([一二三四五六七八九十]{1,3})\s*[日号]?/) : null;

  if (ymdCn) {
    year = Number(ymdCn[1]);
    month = Number(ymdCn[2]);
    day = Number(ymdCn[3]);
  } else if (ymdIso) {
    year = Number(ymdIso[1]);
    month = Number(ymdIso[2]);
    day = Number(ymdIso[3]);
  } else if (mdCn) {
    month = Number(mdCn[1]);
    day = Number(mdCn[2]);
  } else if (mdText) {
    const yMatch = s.match(/(\d{4})\s*年/);
    if (yMatch) year = Number(yMatch[1]);
    month = parseCnSmallInt(mdText[1]);
    day = parseCnSmallInt(mdText[2]);
  } else {
    return null;
  }

  if (!Number.isFinite(year) || year < 1900 || year > 2999) year = 2026;
  if (!Number.isFinite(month) || month < 1 || month > 12) return null;
  const dim = daysInMonth(year, month);
  if (!Number.isFinite(day) || day < 1 || day > dim) return null;
  return { year, month, day, raw: s };
}

function getFestivalDuration(entryName: string): number {
  for (const [sub, dur] of MULTI_DAY_FESTIVAL_BY_SUBSTR) {
    if (entryName.includes(sub)) return dur;
  }
  return 1;
}

function isWithinAnnualWindow(
  cur: ParsedGameDate,
  targetMonth: number,
  targetDay: number,
  durationDays: number,
  leadDays: number,
  trailDays: number,
): boolean {
  const curUtc = utcDayNumber(cur.year, cur.month, cur.day);
  for (const fy of [cur.year - 1, cur.year, cur.year + 1]) {
    const clampedDay = Math.min(targetDay, daysInMonth(fy, targetMonth));
    const startUtc = utcDayNumber(fy, targetMonth, clampedDay);
    const endUtc = startUtc + Math.max(1, durationDays) - 1;
    if (curUtc >= startUtc - leadDays && curUtc <= endUtc + trailDays) return true;
  }
  return false;
}

export function computeCalendarWbPlan(
  date: ParsedGameDate,
  entryNames: readonly string[],
  cfg: CalendarWbSyncConfig = getCalendarWbSyncConfig(),
): CalendarWbPlan {
  const dim = daysInMonth(date.year, date.month);
  const remainDays = dim - date.day;
  const activeMonths = [date.month];
  if (remainDays <= cfg.monthLeadDays) {
    const nextMonth = date.month === 12 ? 1 : date.month + 1;
    if (!activeMonths.includes(nextMonth)) activeMonths.push(nextMonth);
  }
  const activeMonthSet = new Set(activeMonths);

  const items: CalendarWbPlanItem[] = [];
  const desiredByName = new Map<string, boolean>();

  for (const name of entryNames) {
    const mMatch = name.match(MONTH_ENTRY_RE);
    if (mMatch) {
      const m = Number(mMatch[1]);
      if (m >= 1 && m <= 12) {
        const shouldEnable = activeMonthSet.has(m);
        desiredByName.set(name, shouldEnable);
        items.push({ name, kind: 'month', shouldEnable, windowLabel: `${m}月全月` });
      }
      continue;
    }

    const fMatch = name.match(FEST_ENTRY_RE);
    if (fMatch) {
      const fm = Number(fMatch[1]);
      const fd = Number(fMatch[2]);
      if (fm >= 1 && fm <= 12 && fd >= 1 && fd <= 31) {
        const dur = getFestivalDuration(name);
        const shouldEnable = isWithinAnnualWindow(date, fm, fd, dur, cfg.festLeadDays, cfg.festTrailDays);
        desiredByName.set(name, shouldEnable);
        const durTag = dur > 1 ? `·${dur}天` : '';
        items.push({ name, kind: 'festival', shouldEnable, windowLabel: `${fm}/${fd}${durTag}` });
      }
      continue;
    }

    if (cfg.manageIdolCampaigns && Object.prototype.hasOwnProperty.call(IDOL_CAMPAIGN_WINDOWS, name)) {
      const win = IDOL_CAMPAIGN_WINDOWS[name];
      const shouldEnable = isWithinAnnualWindow(date, win.month, win.day, win.duration, cfg.festLeadDays, cfg.festTrailDays);
      desiredByName.set(name, shouldEnable);
      items.push({ name, kind: 'idol', shouldEnable, windowLabel: `${win.month}/${win.day}·${win.duration}天` });
    }
  }

  return { date, activeMonths, items, desiredByName };
}

let _lastSig = '';
let _lastResult: CalendarWbSyncResult | null = null;
let _inflight: { sig: string; run: Promise<CalendarWbSyncResult> } | null = null;

export function getLastCalendarSyncResult(): CalendarWbSyncResult | null {
  return _lastResult;
}

export function resetCalendarSyncCache(): void {
  _lastSig = '';
}

function getStrictPrimaryWorldbook(): string {
  try {
    const cw = safeGetCharWorldbookNames('current');
    if (cw?.primary && String(cw.primary).trim()) return String(cw.primary).trim();
  } catch (e) {
    void e;
  }
  return '';
}

export async function previewCalendarWbSync(rawDate: string): Promise<CalendarWbSyncResult> {
  const cfg = getCalendarWbSyncConfig();
  const parsed = parseGameDate(rawDate);
  const book = getStrictPrimaryWorldbook();
  const now = Date.now();
  if (!parsed) {
    return { status: 'no_date', book, date: null, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: now };
  }
  if (!book) {
    return { status: 'no_book', book: '', date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: now };
  }
  try {
    const entries = await safeGetWorldbook(book);
    if (!Array.isArray(entries) || !entries.length) {
      return { status: 'no_entries', book, date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: Date.now() };
    }
    const plan = computeCalendarWbPlan(parsed, entries.map(e => String(e?.name || '')), cfg);
    if (plan.desiredByName.size === 0) {
      return { status: 'no_entries', book, date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: Date.now() };
    }
    let changedCount = 0;
    for (const e of entries) {
      const nm = String(e?.name || '');
      if (!plan.desiredByName.has(nm)) continue;
      if (Boolean(e.enabled) !== plan.desiredByName.get(nm)!) changedCount++;
    }
    return {
      status: cfg.enabled ? (changedCount > 0 ? 'synced' : 'unchanged') : 'disabled',
      book,
      date: parsed,
      activeMonths: plan.activeMonths,
      activeFestivals: plan.items.filter(i => i.kind === 'festival' && i.shouldEnable).map(i => i.name),
      activeIdols: plan.items.filter(i => i.kind === 'idol' && i.shouldEnable).map(i => i.name),
      totalManaged: plan.desiredByName.size,
      changedCount,
      at: Date.now(),
    };
  } catch (err) {
    return {
      status: 'error',
      book,
      date: parsed,
      activeMonths: [],
      activeFestivals: [],
      activeIdols: [],
      totalManaged: 0,
      changedCount: 0,
      at: Date.now(),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function syncCalendarWorldbookForDate(
  rawDate: string,
  opts?: { force?: boolean },
): Promise<CalendarWbSyncResult> {
  const cfg = getCalendarWbSyncConfig();
  const parsed = parseGameDate(rawDate);
  const chatId = getTavernChatId();
  const book = getStrictPrimaryWorldbook();
  const now = Date.now();

  if (!opts?.force && !cfg.enabled) {
    const r: CalendarWbSyncResult = { status: 'disabled', book, date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: now };
    _lastResult = r;
    return r;
  }
  if (!parsed) {
    const r: CalendarWbSyncResult = { status: 'no_date', book, date: null, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: now };
    _lastResult = r;
    return r;
  }
  if (!book) {
    const r: CalendarWbSyncResult = { status: 'no_book', book: '', date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: now };
    _lastResult = r;
    return r;
  }

  const sig = `${chatId}|${book}|${parsed.year}-${parsed.month}-${parsed.day}|${cfg.enabled}|${cfg.monthLeadDays}|${cfg.festLeadDays}|${cfg.festTrailDays}|${cfg.manageIdolCampaigns}`;
  if (!opts?.force && sig === _lastSig && _lastResult) {
    return _lastResult;
  }
  if (_inflight && !opts?.force && _inflight.sig === sig) {
    return _inflight.run;
  }

  const run = (async (): Promise<CalendarWbSyncResult> => {
    try {
      const entries = await safeGetWorldbook(book);
      if (getTavernChatId() !== chatId || getStrictPrimaryWorldbook() !== book) {
        return { status: 'unchanged', book, date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: Date.now() };
      }
      if (!Array.isArray(entries) || !entries.length) {
        const r: CalendarWbSyncResult = { status: 'no_entries', book, date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: Date.now() };
        _lastSig = sig;
        _lastResult = r;
        return r;
      }

      const plan = computeCalendarWbPlan(parsed, entries.map(e => String(e?.name || '')), cfg);
      if (plan.desiredByName.size === 0) {
        const r: CalendarWbSyncResult = { status: 'no_entries', book, date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: Date.now() };
        _lastSig = sig;
        _lastResult = r;
        return r;
      }

      let changedCount = 0;
      for (const e of entries) {
        const nm = String(e?.name || '');
        if (!plan.desiredByName.has(nm)) continue;
        const want = plan.desiredByName.get(nm)!;
        if (Boolean(e.enabled) !== want) changedCount++;
      }

      const activeFestivals = plan.items.filter(i => i.kind === 'festival' && i.shouldEnable).map(i => i.name);
      const activeIdols = plan.items.filter(i => i.kind === 'idol' && i.shouldEnable).map(i => i.name);

      if (changedCount > 0) {
        if (getTavernChatId() !== chatId || getStrictPrimaryWorldbook() !== book) {
          return { status: 'unchanged', book, date: parsed, activeMonths: plan.activeMonths, activeFestivals, activeIdols, totalManaged: plan.desiredByName.size, changedCount: 0, at: Date.now() };
        }
        await safeUpdateWorldbookWith(book, wb =>
          wb.map(e => {
            const nm = String(e?.name || '');
            if (!plan.desiredByName.has(nm)) return e;
            const want = plan.desiredByName.get(nm)!;
            return Boolean(e.enabled) === want ? e : { ...e, enabled: want };
          }),
        );
        try { clearEntryCache(); } catch (e) { void e; }
      }

      const r: CalendarWbSyncResult = {
        status: changedCount > 0 ? 'synced' : 'unchanged',
        book,
        date: parsed,
        activeMonths: plan.activeMonths,
        activeFestivals,
        activeIdols,
        totalManaged: plan.desiredByName.size,
        changedCount,
        at: Date.now(),
      };
      _lastSig = sig;
      _lastResult = r;
      return r;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[此间天地] calendar-wb-sync error:', msg);
      const r: CalendarWbSyncResult = { status: 'error', book, date: parsed, activeMonths: [], activeFestivals: [], activeIdols: [], totalManaged: 0, changedCount: 0, at: Date.now(), error: msg };
      _lastResult = r;
      return r;
    }
  })();

  const inflightEntry = { sig, run };
  _inflight = inflightEntry;
  try {
    return await run;
  } finally {
    if (_inflight === inflightEntry) _inflight = null;
  }
}

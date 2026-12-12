// 世界日历系统（world-clock.ts）
// 定位：全套件共享的「结构化世界时间」。真实公历（12 月按实际大小月与闰年 365/366 天计算，24 小时制），
//   世界演化、账本与日历 app 均调用此模块，时间口径完全统一。
// 三种授时：① 从剧情自动读日期（cnToNum + 正则窗口）；② 手动拨钟；③ 随推演自动前进。
// 数据落 _th_world_clock_v1（纳入 _th_world_ 前缀整包导出）。纯数据 + 纯函数，不碰 DOM/generate。
import { readWorldJson, readWorldRaw, writeWorldJson, hasPendingWorldWrite } from './world-store';

export const CLOCK_LS_KEY = '_th_world_clock_v1';
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_MONTH = 31; // 保留导出兼容旧引用；按月实际天数请调用 daysInMonth(month, year)
export const DAYS_PER_YEAR = 365; // 保留导出兼容旧引用；按年实际天数请调用 daysInYear(year)

export function isLeapYear(year: number): boolean {
  const y = Math.floor(year || 1);
  return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
}
export function daysInMonth(month: number, year?: number): number {
  const m = clampWrap(month, 1, MONTHS_PER_YEAR);
  const y = year ?? getWorldClock().year;
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  if (m === 4 || m === 6 || m === 9 || m === 11) return 30;
  return 31;
}
export function daysInYear(year?: number): number {
  const y = year ?? getWorldClock().year;
  return isLeapYear(y) ? 366 : 365;
}
// 真实公历绝对日序号（使用 setUTCFullYear 避免 1..99 年被 JS 补成 1900+）
export function absoluteDayOf(year: number, month: number, day: number): number {
  const y = Math.max(1, Math.floor(year || 1));
  const m = clampWrap(month, 1, MONTHS_PER_YEAR);
  const d = clampWrap(day, 1, daysInMonth(m, y));
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  dt.setUTCHours(0, 0, 0, 0);
  return Math.floor(dt.getTime() / 86_400_000);
}

// 纯 24 小时制。SHICHEN 表保留仅为兼容旧引用（不再对外展示）。
export const SHICHEN = ['子时', '丑时', '寅时', '卯时', '辰时', '巳时', '午时', '未时', '申时', '酉时', '戌时', '亥时'];
// 粗时段（清晨/白昼/黄昏/深夜）——供「时段影响基调」，与时辰制无关，保留。
export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';
export const DAY_PHASE_LABEL: Record<DayPhase, string> = { dawn: '清晨', day: '白昼', dusk: '黄昏', night: '深夜' };

export type WorldClock = {
  era: string;              // 纪元/年号名，可空（如「景元」）
  year: number;             // 年
  month: number;            // 月 1..12
  day: number;              // 日 1..31（按真实公历当月天数裁剪）
  hour: number;             // 0..23
  minute: number;           // 0..59
  useShichen: boolean;      // 保留字段仅兼容旧存档，恒当作纯 24 小时数字处理
  autoAdvance: boolean;     // 随推演自动走时间
  perRoundMinutes: number;  // 每推演一轮前进多少分钟
  autoReadFloor: boolean;   // 从剧情自动读日期
  injectDate: boolean;      // 把「今天是什么日子」自动注入正文（角色能主动提及）
  semester?: string;        // 当前学期阶段（学期制）
  initialized?: boolean;    // 是否已由玩家设过起点（否则展示「未设定」引导）
};

export const DEFAULT_CLOCK: WorldClock = {
  era: '景元', year: 3, month: 4, day: 8, hour: 8, minute: 0,
  useShichen: false, autoAdvance: false, perRoundMinutes: 240, autoReadFloor: true, injectDate: false,
  semester: '一学期', initialized: false,
};

let _cache: WorldClock | null = null;
let _clockRaw: string | null | undefined = null;
export function getWorldClock(): WorldClock {
  const raw = readWorldRaw(CLOCK_LS_KEY);
  if (raw === undefined && _cache) return _cache;
  if (_cache && !hasPendingWorldWrite(CLOCK_LS_KEY) && raw === _clockRaw) return _cache;
  _clockRaw = raw;
  const parsed = readWorldJson<Partial<WorldClock>>(CLOCK_LS_KEY, {});
  _cache = { ...DEFAULT_CLOCK, ...(parsed || {}) };
  return _cache;
}
export function setWorldClock(patch: Partial<WorldClock>): WorldClock {
  const next = { ...getWorldClock(), ...patch };
  next.year = Math.max(1, Math.floor(next.year || 1));
  next.month = clampWrap(next.month, 1, MONTHS_PER_YEAR);
  next.day = clampWrap(next.day, 1, daysInMonth(next.month, next.year));
  next.hour = ((Math.floor(next.hour) % 24) + 24) % 24;
  next.minute = ((Math.floor(next.minute) % 60) + 60) % 60;
  _cache = next;
  _clockRaw = writeWorldJson(CLOCK_LS_KEY, next) ? readWorldRaw(CLOCK_LS_KEY) : undefined;
  return next;
}
function clampWrap(v: number, lo: number, hi: number): number {
  const n = Math.floor(v || lo);
  if (n < lo) return lo; if (n > hi) return hi; return n;
}

// 线性日序号：0..364（闰年 0..365）。用于 ±N 天窗口计算（取模绕年）。
export function dayIndexOf(month: number, day: number, year?: number): number {
  const y = year ?? getWorldClock().year;
  const m = clampWrap(month, 1, MONTHS_PER_YEAR);
  const d = clampWrap(day, 1, daysInMonth(m, y));
  let idx = 0;
  for (let k = 1; k < m; k++) idx += daysInMonth(k, y);
  return idx + (d - 1);
}
export function currentDayIndex(): number { const c = getWorldClock(); return dayIndexOf(c.month, c.day, c.year); }
// 由线性日序号反解月/日
export function monthDayOf(dayIndex: number, year?: number): { month: number; day: number } {
  const y = year ?? getWorldClock().year;
  const total = daysInYear(y);
  let di = ((dayIndex % total) + total) % total;
  for (let m = 1; m <= MONTHS_PER_YEAR; m++) {
    const dim = daysInMonth(m, y);
    if (di < dim) return { month: m, day: di + 1 };
    di -= dim;
  }
  return { month: 12, day: 31 };
}
// 绕年的最短天数距离（0..182/183）
export function ringDistance(a: number, b: number, year?: number): number {
  const total = daysInYear(year);
  const d = Math.abs(((a - b) % total + total) % total);
  return Math.min(d, total - d);
}

// 时段（粗）
export function dayPhaseOf(hour: number): DayPhase {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 9) return 'dawn';
  if (h >= 9 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'dusk';
  return 'night';
}
function pad2(n: number): string { return n < 10 ? '0' + n : String(n); }

// 季节（据公历月份：春3-5 夏6-8 秋9-11 冬12-2）
export function seasonOf(month: number): string {
  const m = clampWrap(month, 1, 12);
  if (m >= 3 && m <= 5) return '春';
  if (m >= 6 && m <= 8) return '夏';
  if (m >= 9 && m <= 11) return '秋';
  return '冬';
}

// ==================== 推进 ====================
// 前进分钟数，带真实公历日/月/年与闰年进位。返回新钟。
export function advanceClock(minutes: number): WorldClock {
  const c = getWorldClock();
  let total = c.hour * 60 + c.minute + Math.max(0, Math.floor(minutes));
  const addDays = Math.floor(total / (24 * 60));
  total = total % (24 * 60);
  const hour = Math.floor(total / 60), minute = total % 60;
  // 日序号推进（跨年时按当年真实总天数进位）
  let year = c.year;
  let di = dayIndexOf(c.month, c.day, year) + addDays;
  while (di >= daysInYear(year)) { di -= daysInYear(year); year += 1; }
  const md = monthDayOf(di, year);
  return setWorldClock({ year, month: md.month, day: md.day, hour, minute });
}
// 快捷拨钟
export function advanceHours(h: number): WorldClock { return advanceClock(Math.round(h * 60)); }
export function advanceDays(d: number): WorldClock { return advanceClock(d * 24 * 60); }
// 到次日清晨（次日 06:00）
export function jumpToNextMorning(): WorldClock {
  const c = getWorldClock();
  const cur = c.hour * 60 + c.minute;
  const target = 6 * 60;
  const mins = (24 * 60 - cur) + target;
  return advanceClock(mins);
}

// ==================== 格式化 ====================
const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export function numToCn(n: number): string {
  if (n <= 10) return CN_NUM[n] || String(n);
  if (n < 20) return '十' + (n % 10 === 0 ? '' : CN_NUM[n % 10]);
  if (n < 100) { const t = Math.floor(n / 10), o = n % 10; return CN_NUM[t] + '十' + (o === 0 ? '' : CN_NUM[o]); }
  return String(n);
}
// 统一产出：「景元三年·五月十六 · 黄昏 18:00」（纯 24 小时，粗时段仅作氛围提示）
export function formatWorldClock(c?: WorldClock): string {
  const k = c || getWorldClock();
  const eraYear = k.era ? `${k.era}${numToCn(k.year)}年` : `${numToCn(k.year)}年`;
  const md = `${numToCn(k.month)}月${numToCn(k.day)}`;
  const phase = DAY_PHASE_LABEL[dayPhaseOf(k.hour)];
  const clock = `${pad2(k.hour)}:${pad2(k.minute)}`;
  return `${eraYear}·${md} · ${phase} ${clock}`;
}
// 短格式：「五月十六 黄昏」
export function formatClockShort(c?: WorldClock): string {
  const k = c || getWorldClock();
  return `${numToCn(k.month)}月${numToCn(k.day)} ${DAY_PHASE_LABEL[dayPhaseOf(k.hour)]}`;
}

// ==================== 从剧情自动读日期 ====================
// 中文数字转阿拉伯（支持 一~三十、十X、二十X 等常见表达）。
export function cnToNum(s: string): number | null {
  if (!s) return null;
  const t = s.trim();
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  const map: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  if (t.length === 1) return map[t] ?? null;
  // 十X / X十 / X十Y
  if (t.includes('十')) {
    const [a, b] = t.split('十');
    const tens = a === '' ? 1 : (map[a] ?? null);
    const ones = b === '' ? 0 : (map[b] ?? null);
    if (tens == null || ones == null) return null;
    return tens * 10 + ones;
  }
  return map[t] ?? null;
}
// 从一段正文里抽取「月/日/时」线索，回填一个部分钟。命中才返回，未命中返回 null。
export function parseStoryTime(text: string): Partial<WorldClock> | null {
  if (!text) return null;
  const out: Partial<WorldClock> = {};
  let hit = false;
  const mYear = text.match(/(\d{4})\s*年/);
  if (mYear) { const y = parseInt(mYear[1], 10); if (y >= 1 && y <= 9999) { out.year = y; hit = true; } }
  const mMonth = text.match(/([一二三四五六七八九十\d]{1,3})月/);
  if (mMonth) { const n = cnToNum(mMonth[1]); if (n && n >= 1 && n <= 12) { out.month = n; hit = true; } }
  const mDay = text.match(/([一二三四五六七八九十\d]{1,3})[日号]/);
  if (mDay) { const n = cnToNum(mDay[1]); if (n && n >= 1 && n <= 31) { out.day = n; hit = true; } }
  const mHour = text.match(/([一二三四五六七八九十\d]{1,3})[点時时]/);
  if (mHour) { const n = cnToNum(mHour[1]); if (n != null && n >= 0 && n <= 23) { out.hour = n; hit = true; } }
  // 时段词兜底（无精确小时时）
  if (out.hour == null) {
    if (/清晨|拂晓|破晓|一早|早晨/.test(text)) { out.hour = 6; hit = true; }
    else if (/正午|中午|晌午/.test(text)) { out.hour = 12; hit = true; }
    else if (/黄昏|傍晚|日暮|夕阳/.test(text)) { out.hour = 18; hit = true; }
    else if (/深夜|午夜|夜半|三更/.test(text)) { out.hour = 0; hit = true; }
    else if (/夜里|晚上|入夜/.test(text)) { out.hour = 21; hit = true; }
  }
  return hit ? out : null;
}

export type UnifiedWorldTime = {
  date: string;
  time: string;
  phase: DayPhase;
  phaseLabel: string;
  weather: string;
  location: string;
  source: 'mvu' | 'clock';
};

/** 单一世界时钟读取器：优先读 MVU「世界信息」并平滑对齐结构化 WorldClock，缺失时回退 WorldClock */
export function readUnifiedWorldTime(): UnifiedWorldTime {
  const c = getWorldClock();
  let mvuDate = '';
  let mvuTime = '';
  let weather = '';
  let location = '';
  try {
    const win: any = typeof window !== 'undefined' ? window : null;
    const bridge = win?.__thStatusBarData || win?.parent?.__thStatusBarData || win?.top?.__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const w = data && typeof data === 'object' ? (data['世界信息'] || {}) : {};
    const unwrapMvu = (v: unknown): string => Array.isArray(v) ? String(v[0] ?? '').trim() : String(v ?? '').trim();
    mvuDate = unwrapMvu(w?.['日期']);
    mvuTime = unwrapMvu(w?.['时间']);
    weather = unwrapMvu(w?.['天气']);
    location = unwrapMvu(w?.['当前地点'] ?? w?.['地点'] ?? w?.['具体位置']);
  } catch { /* ignore */ }

  // 若 MVU 含有效时间且开启自动授时，将结构化 WorldClock 静默对齐，避免舆图/演化时段与桌面分裂
  if ((mvuDate || mvuTime) && c.autoReadFloor) {
    const patch: Partial<WorldClock> = {};
    const hm = /(\d{1,2})\s*[:：]\s*(\d{1,2})/.exec(mvuTime);
    if (hm) {
      const hh = Number(hm[1]); const mm = Number(hm[2]);
      if (hh >= 0 && hh <= 23 && (hh !== c.hour || mm !== c.minute)) { patch.hour = hh; patch.minute = Math.min(59, Math.max(0, mm)); }
    } else if (mvuTime) {
      const parsed = parseStoryTime(mvuTime);
      if (parsed?.hour != null && parsed.hour !== c.hour) patch.hour = parsed.hour;
    }
    if (mvuDate) {
      const parsedD = parseStoryTime(mvuDate);
      if (parsedD?.year && parsedD.year !== c.year) patch.year = parsedD.year;
      if (parsedD?.month && parsedD.month !== c.month) patch.month = parsedD.month;
      if (parsedD?.day && parsedD.day !== c.day) patch.day = parsedD.day;
    }
    if (Object.keys(patch).length) setWorldClock({ ...patch, initialized: true });
  }

  const latest = getWorldClock();
  const fallbackDate = `${latest.era ? latest.era + latest.year + '年' : latest.year + '年'}${latest.month}月${latest.day}日`;
  const fallbackTime = `${pad2(latest.hour)}:${pad2(latest.minute)}`;
  const useMvu = !!(latest.autoReadFloor && (mvuDate || mvuTime));
  const date = useMvu ? (mvuDate || fallbackDate) : fallbackDate;
  const time = useMvu ? (mvuTime || fallbackTime) : fallbackTime;
  const phase = dayPhaseOf(latest.hour);
  return {
    date,
    time,
    phase,
    phaseLabel: DAY_PHASE_LABEL[phase],
    weather,
    location,
    source: useMvu ? 'mvu' : 'clock',
  };
}

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_clock__ = { getWorldClock, setWorldClock, advanceClock, formatWorldClock, parseStoryTime, cnToNum, currentDayIndex, dayIndexOf, monthDayOf, ringDistance, readUnifiedWorldTime, isLeapYear, daysInMonth, daysInYear, absoluteDayOf };
} catch (e) { void e; }

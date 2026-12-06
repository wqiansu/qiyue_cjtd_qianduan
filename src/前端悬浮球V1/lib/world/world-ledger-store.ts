// ============================================================================
// world-ledger-store.ts — 时间暗账（Shadow Ledger）+ 风物冷知识（Dashed Lore）
//
// 解决主楼/后台 AI 算不清时间差与遗忘持续状态（伤病/禁足/三日之约/周期节会）的痛点：
//   · 所有「距今 X 天 / 还有 X 天 / 已过期 X 天」一律由前端结合 WorldClock 精确算好喂给 AI；
//   · 挂载 window.__th_world_ledger__，采用「闹钟（到期/刚登记）+ 门铃（近景关键词命中）」双闸
//     零凑数供 world-live-bridge 消费；
//   · 同时沉淀随世界脉搏产出的风物冷知识（Dashed Lore），丰满世界肌理。
// ============================================================================
import { WORLD_LS_KEYS, readWorldJson, writeWorldJson } from './world-store';
import { absoluteDayOf, getWorldClock, type WorldClock } from './world-clock';

export type LedgerKind = 'condition' | 'promise' | 'cycle';
export type LedgerState = 'active' | 'resolved';

export type LedgerClockAnchor = {
  year: number;
  month: number;
  day: number;
};

export type LedgerEntry = {
  id: string;
  title: string;
  kind: LedgerKind;
  actors: string[];
  tags: string[];
  startClock: LedgerClockAnchor;
  statusText: string;
  dueDays?: number;    // 自 startClock 起多少天到期（promise / condition 适用）
  cycleDays?: number;  // 周期天数（cycle 适用，了结后自动滚到下一个周期）
  state: LedgerState;
  locked?: boolean;
  muted?: boolean;
  updatedAt: number;
};

export type DashedLore = {
  id: string;
  category: string;    // 风物 / 俗语 / 旧闻 / 规矩 / 地理
  title: string;
  text: string;
  createdAt: number;
};

type LedgerStoreData = {
  entries: LedgerEntry[];
  lore: DashedLore[];
};

const CAP_ENTRIES = 40;
const CAP_LORE = 40;

export const LEDGER_KIND_LABEL: Record<LedgerKind, string> = {
  condition: '持续状态',
  promise: '约定待办',
  cycle: '周期事项',
};

function clockToDays(c: LedgerClockAnchor): number {
  return absoluteDayOf(
    Math.max(1, Math.floor(Number(c.year) || 1)),
    Math.max(1, Math.min(12, Math.floor(Number(c.month) || 1))),
    Math.max(1, Math.min(31, Math.floor(Number(c.day) || 1))),
  );
}

function nowAnchor(clk?: WorldClock): LedgerClockAnchor {
  const c = clk || getWorldClock();
  return { year: c.year || 1, month: c.month || 1, day: c.day || 1 };
}

export function daysSinceStart(e: LedgerEntry, clk?: WorldClock): number {
  return Math.max(0, clockToDays(nowAnchor(clk)) - clockToDays(e.startClock));
}

export function daysUntilDue(e: LedgerEntry, clk?: WorldClock): number | null {
  const span = e.kind === 'cycle' ? e.cycleDays : e.dueDays;
  if (!span || span <= 0) return null;
  return span - daysSinceStart(e, clk);
}

export function formatLedgerTimeHint(e: LedgerEntry, clk?: WorldClock): string {
  const since = daysSinceStart(e, clk);
  const due = daysUntilDue(e, clk);
  const parts: string[] = [since === 0 ? '今日登记' : `已历 ${since} 天`];
  if (due != null) {
    if (due > 0) parts.push(`距到期还有 ${due} 天`);
    else if (due === 0) parts.push('今日到期');
    else parts.push(`已逾期 ${Math.abs(due)} 天`);
  }
  return parts.join(' · ');
}

function readData(): LedgerStoreData {
  const raw = readWorldJson<Partial<LedgerStoreData> | null>(WORLD_LS_KEYS.ledger, null);
  const entries = Array.isArray(raw?.entries) ? raw.entries.filter(x => x && x.id && x.title) : [];
  const lore = Array.isArray(raw?.lore) ? raw.lore.filter(x => x && x.id && x.title && x.text) : [];
  return { entries, lore };
}

function writeData(data: LedgerStoreData): void {
  writeWorldJson(WORLD_LS_KEYS.ledger, {
    entries: data.entries.slice(0, CAP_ENTRIES),
    lore: data.lore.slice(0, CAP_LORE),
  });
}

export function getLedgerEntries(): LedgerEntry[] {
  return readData().entries;
}

export function getActiveLedgerEntries(): LedgerEntry[] {
  return readData().entries.filter(e => e.state === 'active');
}

export function addLedgerEntry(input: {
  title: string;
  kind?: LedgerKind;
  actors?: string[];
  tags?: string[];
  statusText?: string;
  dueDays?: number;
  cycleDays?: number;
  locked?: boolean;
}): LedgerEntry | null {
  const title = String(input.title || '').trim();
  if (!title) return null;
  const data = readData();
  const existing = data.entries.find(e => e.title === title && e.state === 'active');
  const now = Date.now();
  if (existing) {
    if (!existing.locked) {
      if (input.statusText) existing.statusText = String(input.statusText).trim();
      if (input.dueDays != null) existing.dueDays = Math.max(0, Math.floor(Number(input.dueDays) || 0)) || undefined;
      if (input.cycleDays != null) existing.cycleDays = Math.max(0, Math.floor(Number(input.cycleDays) || 0)) || undefined;
      existing.updatedAt = now;
      writeData(data);
    }
    return existing;
  }
  const kind: LedgerKind = input.kind === 'promise' || input.kind === 'cycle' ? input.kind : 'condition';
  const entry: LedgerEntry = {
    id: 'lg_' + now.toString(36) + Math.random().toString(36).slice(2, 5),
    title,
    kind,
    actors: (input.actors || []).map(x => String(x).trim()).filter(Boolean).slice(0, 6),
    tags: (input.tags || []).map(x => String(x).trim()).filter(Boolean).slice(0, 6),
    startClock: nowAnchor(),
    statusText: String(input.statusText || '进行中').trim(),
    dueDays: input.dueDays && input.dueDays > 0 ? Math.floor(input.dueDays) : undefined,
    cycleDays: input.cycleDays && input.cycleDays > 0 ? Math.floor(input.cycleDays) : undefined,
    state: 'active',
    locked: !!input.locked,
    muted: false,
    updatedAt: now,
  };
  data.entries.unshift(entry);
  writeData(data);
  return entry;
}

export function updateLedgerEntry(id: string, patch: Partial<Omit<LedgerEntry, 'id'>>): void {
  const data = readData();
  const hit = data.entries.find(e => e.id === id);
  if (!hit) return;
  Object.assign(hit, patch, { updatedAt: Date.now() });
  writeData(data);
}

export function resolveLedgerEntry(id: string): void {
  const data = readData();
  const hit = data.entries.find(e => e.id === id);
  if (!hit) return;
  if (hit.kind === 'cycle' && hit.cycleDays && hit.cycleDays > 0) {
    // 周期事项：滚到下一周期，重钉起始时钟锚点
    hit.startClock = nowAnchor();
    hit.updatedAt = Date.now();
  } else {
    hit.state = 'resolved';
    hit.updatedAt = Date.now();
  }
  writeData(data);
}

export function deleteLedgerEntry(id: string): void {
  const data = readData();
  data.entries = data.entries.filter(e => e.id !== id);
  writeData(data);
}

export function getDashedLore(): DashedLore[] {
  return readData().lore;
}

export function addDashedLore(input: { category?: string; title: string; text: string }): DashedLore | null {
  const title = String(input.title || '').trim();
  const text = String(input.text || '').trim();
  if (!title || !text) return null;
  const data = readData();
  if (data.lore.some(x => x.title === title)) return null;
  const item: DashedLore = {
    id: 'lr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    category: String(input.category || '风物').trim() || '风物',
    title: title.slice(0, 32),
    text: text.slice(0, 180),
    createdAt: Date.now(),
  };
  data.lore.unshift(item);
  writeData(data);
  return item;
}

export function deleteDashedLore(id: string): void {
  const data = readData();
  data.lore = data.lore.filter(x => x.id !== id);
  writeData(data);
}

/** 供 world.pulse 喂给副 API：把活跃时间暗账与精确算好的天数差拼成紧凑块 */
export function buildLedgerPromptBlock(): string {
  const active = getActiveLedgerEntries().slice(0, 10);
  if (!active.length) return '（暂无登记的时间暗账，如有持续伤病/限时约定/周期事项可在 ledgerUpdates 新增 0~2 条）';
  const clk = getWorldClock();
  return active.map(e => {
    const hint = formatLedgerTimeHint(e, clk);
    const who = e.actors.length ? `｜牵扯:${e.actors.join('/')}` : '';
    const lock = e.locked ? ' [用户锁定·勿改]' : '';
    return `- [${LEDGER_KIND_LABEL[e.kind]}] ${e.title}${lock}（${hint}${who}）：${e.statusText}`;
  }).join('\n');
}

/** 接收 world.pulse 返回的增量暗账变更（严格尊重 locked，不篡改用户锁） */
export function applyLedgerDelta(list: any): number {
  if (!Array.isArray(list) || !list.length) return 0;
  const data = readData();
  let changed = 0;
  const now = Date.now();
  for (const item of list.slice(0, 6)) {
    const title = String(item?.title || '').trim();
    if (!title) continue;
    const action = String(item?.action || 'update').trim();
    const hit = data.entries.find(e => e.title === title && e.state === 'active');
    if (hit) {
      if (hit.locked) continue;
      if (action === 'resolve' || action === 'done') {
        if (hit.kind === 'cycle' && hit.cycleDays && hit.cycleDays > 0) {
          hit.startClock = nowAnchor();
          if (item?.statusText) hit.statusText = String(item.statusText).trim();
        } else {
          hit.state = 'resolved';
          if (item?.statusText) hit.statusText = String(item.statusText).trim();
        }
        hit.updatedAt = now;
        changed++;
      } else if (item?.statusText) {
        hit.statusText = String(item.statusText).trim();
        hit.updatedAt = now;
        changed++;
      }
    } else if (action !== 'resolve' && action !== 'done') {
      const kind: LedgerKind = item?.kind === 'promise' || item?.kind === 'cycle' ? item.kind : 'condition';
      const statusText = String(item?.statusText || '').trim();
      if (!statusText) continue;
      data.entries.unshift({
        id: 'lg_' + now.toString(36) + Math.random().toString(36).slice(2, 5),
        title: title.slice(0, 32),
        kind,
        actors: Array.isArray(item?.actors) ? item.actors.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 6) : [],
        tags: Array.isArray(item?.tags) ? item.tags.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 6) : [],
        startClock: nowAnchor(),
        statusText: statusText.slice(0, 120),
        dueDays: Number(item?.dueDays) > 0 ? Math.floor(Number(item.dueDays)) : undefined,
        cycleDays: Number(item?.cycleDays) > 0 ? Math.floor(Number(item.cycleDays)) : undefined,
        state: 'active',
        locked: false,
        muted: false,
        updatedAt: now,
      });
      changed++;
    }
  }
  if (changed) writeData(data);
  return changed;
}

/**
 * 闹钟（到期/临期/刚登记）+ 门铃（近景关键词或人物命中）双闸选择，绝不为凑数塞无关项。
 */
export function buildSalientLedgerLines(contextText: string, max = 3): string[] {
  const active = getActiveLedgerEntries().filter(e => !e.muted);
  if (!active.length) return [];
  const clk = getWorldClock();
  const ctx = String(contextText || '');
  const picked: string[] = [];
  for (const e of active) {
    if (picked.length >= max) break;
    const due = daysUntilDue(e, clk);
    const alarm = due != null && due <= 1; // 闹钟：1天内到期或已逾期
    const doorbell = ctx.length > 0 && (
      e.actors.some(a => a && ctx.includes(a))
      || e.tags.some(tg => tg && tg.length >= 2 && ctx.includes(tg))
      || (e.title.length >= 2 && ctx.includes(e.title))
    );
    if (!alarm && !doorbell) continue;
    picked.push(`时间暗账[${LEDGER_KIND_LABEL[e.kind]}] ${e.title}（${formatLedgerTimeHint(e, clk)}）：${e.statusText}`);
  }
  return picked;
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_ledger__ = { buildSalientLedgerLines };
} catch { /* ignore */ }

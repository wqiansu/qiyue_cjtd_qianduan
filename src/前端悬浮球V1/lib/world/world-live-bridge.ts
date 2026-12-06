// ============================================================================
// world-live-bridge.ts — 全生态「此刻世界活态脉络」零额外 API 摘要桥
//
// 通过 window.__th_world_live__ 挂载，供 ai-chat.ts 的 buildUnifiedWorldContext()
// 无循环依赖消费，让微信/论坛/小红书/B站/糖心/美团/淘宝/日记/日历/电话/浏览器/小剧场
// 自动感知世界演化与世界态的最新公开动态。
//
// 硬纪律：
//   1. 绝不泄露 visibility === 'hidden' 的暗线、秘密目标（secret）或 secrets 黑箱；
//   2. visibility === 'trace' 只暴露 publicTrace（端倪），不暴露内部 desc；
//   3. 传闻（buzz）只暴露 spread >= 2 的公开传播版（content），不暴露 truth；
//   4. 严格总字数预算（<= 600 字），零额外 API 调用。
// ============================================================================
import { getWorldConfig } from './world-store';
import { getWorldState, hasWorldState } from './world-state-store';
import { getActors, getWorldEvents } from './evolution-store';
import { getPlaces } from './place-store';
import { readUnifiedWorldTime } from './world-clock';

const LIVE_CAP = 600;
const CONSUMING_APPS = new Set([
  'wechat', 'call', 'forum', 'red', 'bili', 'tangxin',
  'meituan', 'taobao', 'diary', 'cal', 'browser', 'theater', 'fanfan', 'xmly',
]);

function trimTo(s: string, max: number): string {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

export function buildLiveWorldContext(appId: string, existingSys: string): string {
  if (!appId || !CONSUMING_APPS.has(appId)) return '';
  if (existingSys && existingSys.includes('【此刻世界活态脉络】')) return '';
  try {
    const wcfg = getWorldConfig();
    if (wcfg.worldLiveContextOn === false) return '';
  } catch { /* ignore */ }

  const lines: string[] = [];
  const usedNames = new Set<string>();

  // 1. 世界态公开大势 + 已公开传闻 / 进行中公开线索 / 势力动向
  try {
    if (hasWorldState()) {
      const ws = getWorldState();
      if (ws.digest) {
        lines.push(`· 世界大势：${trimTo(ws.digest, 120)}`);
      }
      const pubThreads = (ws.threads || [])
        .filter(t => !t.stall && (t as any).visibility !== 'hidden')
        .sort((a, b) => (b.heat || 0) - (a.heat || 0))
        .slice(0, 2);
      for (const t of pubThreads) {
        const vis = (t as any).visibility;
        const trace = String((t as any).publicTrace || '').trim();
        if (vis === 'trace' && !trace) continue;
        const body = vis === 'trace' ? `外溢端倪：${trace}` : t.desc;
        if (body) lines.push(`· 进行中「${trimTo(t.name, 20)}」：${trimTo(body, 65)}`);
      }
      const pubBuzz = (ws.buzz || [])
        .filter(b => (b.spread || 0) >= 2 && b.content)
        .slice(0, 2);
      for (const b of pubBuzz) {
        lines.push(`· 坊间风声：${trimTo(b.content, 65)}`);
      }
      const factions = (ws.palaceEntities || [])
        .filter(p => p.recent)
        .slice(0, 2);
      if (factions.length && lines.length < 5) {
        lines.push(`· 势力近况：${factions.map(p => `${p.name}（${trimTo(p.recent, 36)}）`).join('；')}`);
      }
    }
  } catch { /* ignore */ }

  // 2. 演化世界大事（公开或有 publicTrace 端倪）
  try {
    const wevts = getWorldEvents()
      .filter(e => e.visibility !== 'hidden' && (e.desc || e.publicTrace))
      .slice(0, 2);
    for (const e of wevts) {
      const trace = String(e.publicTrace || '').trim();
      if (e.visibility === 'trace' && !trace) continue;
      const body = e.visibility === 'trace' ? `外溢端倪：${trace}` : e.desc;
      if (body && lines.length < 6) {
        lines.push(`· 世界大事「${trimTo(e.name, 20)}」(${e.phase})：${trimTo(body, 60)}`);
      }
    }
  } catch { /* ignore */ }

  // 3. 当前地点镜头外氛围（若当前时钟地点匹配已追踪地点）
  try {
    const loc = readUnifiedWorldTime().location || '';
    if (loc) {
      const hit = getPlaces().find(p => p.name && (loc.includes(p.name) || p.name.includes(loc)));
      if (hit && (hit.busy || hit.mood)) {
        lines.push(`· 此刻「${hit.name}」现场：${trimTo([hit.busy, hit.mood].filter(Boolean).join('；'), 70)}`);
      }
    }
  } catch { /* ignore */ }

  // 4. 命中具体角色：若当前提示词提及某演化角色，附带其最新 1 条非隐秘经历与心境（严禁读心）
  try {
    if (existingSys) {
      const actors = getActors().filter(a => a.source !== 'world' && a.timeline.length > 0);
      const matched = actors.filter(a => a.name && existingSys.includes(a.name)).slice(0, 2);
      for (const a of matched) {
        if (usedNames.has(a.name)) continue;
        usedNames.add(a.name);
        const last = a.timeline[a.timeline.length - 1];
        if (!last?.summary) continue;
        const moodBit = last.mood ? `（心境：${trimTo(last.mood, 16)}）` : '';
        const rumorBit = last.rumor ? `；可公开风声：${trimTo(last.rumor, 45)}` : '';
        lines.push(`· ${a.name}近期离场动向${moodBit}：${trimTo(last.summary, 90)}${rumorBit}`);
      }
    }
  } catch { /* ignore */ }

  // 5. 时间暗账到期/近期公开提醒（由 world-ledger-store 注册，若已加载则纳入）
  try {
    const ledgerBridge = (window as any).__th_world_ledger__;
    if (ledgerBridge && typeof ledgerBridge.buildSalientLedgerLines === 'function') {
      const extra: string[] = ledgerBridge.buildSalientLedgerLines(existingSys, 2) || [];
      for (const ln of extra) {
        if (ln && lines.length < 9) lines.push(`· ${trimTo(ln, 70)}`);
      }
    }
  } catch { /* ignore */ }

  if (!lines.length) return '';

  // 严格预算裁剪（<= 600 字）
  const out: string[] = [];
  let chars = 0;
  for (const ln of lines) {
    if (chars + ln.length + 1 > LIVE_CAP) break;
    out.push(ln);
    chars += ln.length + 1;
  }
  if (!out.length) return '';
  return `【此刻世界活态脉络（仅作背景参照与自然呼应，严禁逐条复述、读心或越权知晓未公开隐秘）】\n${out.join('\n')}`;
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_live__ = { buildLiveWorldContext };
} catch { /* ignore */ }

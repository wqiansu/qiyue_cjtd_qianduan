// status-bar-snapshot.ts — 世界速览快照类型定义与全量 MVU 字段提取器
import { ATTR_KEYS, ATTR_MAX, ATTR_CLS, NPC_METRICS, NPC_COUNTS, pickExtraAttrColor } from './lib/config';
import { clamp } from './lib/dom-utils';

function attrPct(v: number) { return clamp(Math.round(v * 100 / ATTR_MAX), 0, 100); }

export type SnapStatus = { name: string; effect: string; source: string; duration: string };
export type SnapClothing = { name: string; part: string; wear: string; dmg: string; state: string; detail: string; comment: string };
export type SnapAttr = { name: string; value: number; pct: number; cls: string };
export type SnapMetric = { key: string; label: string; value: number; cls: string };
export type SnapCount = { label: string; value: number };
export type SnapItem = { name: string; count: string; desc: string; effect: string; extra: string };
export type SnapSkill = { name: string; level: string; desc: string; effect: string; extra: string };
export type SnapKV = { label: string; value: string };

export type SnapActor = {
  name: string;
  present: boolean;
  avatar: string;
  initial: string;
  color: string;
  headline: SnapKV[];
  moodTags: string[];
  fields: SnapKV[];
  attrs: SnapAttr[];
  metrics: SnapMetric[];
  counts: SnapCount[];
  status: SnapStatus[];
  clothing: SnapClothing[];
  items: SnapItem[];
  skills: SnapSkill[];
  currencies: SnapKV[];
  extra: SnapKV[];
  galleryCount: number;
  money: number;
  itemCount: number;
  skillCount: number;
};

export type WorldSnapshot = {
  world: SnapKV[];
  user: SnapActor;
  present: SnapActor[];
  absent: SnapActor[];
  hasData: boolean;
};

export const SNAP_NPC_HEADLINE: { keys: string[]; label: string }[] = [
  { keys: ['身份'], label: '身份' },
  { keys: ['生日日期', '生日', '生辰', '出生日期'], label: '生日' },
  { keys: ['位置'], label: '位置' },
];
export const SNAP_NPC_BODY: { keys: string[]; label: string }[] = [
  { keys: ['当前本能渴望', '本能渴望'], label: '本能渴望' },
  { keys: ['姿态动作'], label: '姿态动作' },
  { keys: ['内心想法'], label: '内心想法' },
  { keys: ['身体状态'], label: '身体状态' },
  { keys: ['基础外貌', '外貌'], label: '基础外貌' },
];
export const SNAP_MOOD_KEYS = ['当前情绪状态与心情', '心情', '当前心情', '情绪'];
export const SNAP_USER_HEADLINE: { keys: string[]; label: string }[] = [
  { keys: ['位置'], label: '位置' },
  { keys: ['身份'], label: '身份' },
  { keys: ['境界', '修为'], label: '境界' },
];
export const SNAP_USER_BODY: { keys: string[]; label: string }[] = [
  { keys: ['姿态动作'], label: '姿态动作' },
  { keys: ['身体状态'], label: '身体状态' },
  { keys: ['内心想法'], label: '内心想法' },
  { keys: ['当前本能渴望', '本能渴望'], label: '本能渴望' },
  { keys: ['基础外貌', '外貌'], label: '基础外貌' },
];

export function snapVal(v: any): string {
  if (v == null) return '';
  if (Array.isArray(v)) {
    // 兼容 MVU [值, 说明] 元组结构
    if (v.length === 2 && typeof v[1] === 'string' && (typeof v[0] === 'string' || typeof v[0] === 'number' || typeof v[0] === 'boolean')) {
      return String(v[0]);
    }
    return v.map(x => snapVal(x)).filter(Boolean).join('、');
  }
  if (typeof v === 'object') {
    const e = v['效果'] ?? v['名称'] ?? v['描述'] ?? v['说明'];
    if (e != null && String(e).trim()) return String(e);
    const pairs = Object.entries(v)
      .filter(([k]) => !k.startsWith('$') && !k.startsWith('_'))
      .map(([k, val]) => `${k}: ${snapVal(val)}`)
      .filter(s => !s.endsWith(': '));
    return pairs.join('；');
  }
  return String(v);
}

export function pickVal(info: Record<string, any>, keys: string[]): string {
  for (const k of keys) {
    const v = snapVal(info[k]).trim();
    if (v) return v;
  }
  return '';
}

export function extractStatus(info: Record<string, any>): SnapStatus[] {
  const st = info['状态'];
  if (!st || typeof st !== 'object') return [];
  return Object.entries(st)
    .filter(([k]) => !k.startsWith('$') && !k.startsWith('_'))
    .map(([name, v]) => {
      const o = (v && typeof v === 'object') ? v as any : null;
      return {
        name,
        effect: o ? snapVal(o['效果'] ?? o['描述'] ?? '').trim() : snapVal(v).trim(),
        source: o ? snapVal(o['来源'] ?? '').trim() : '',
        duration: o ? snapVal(o['持续时间'] ?? '').trim() : '',
      };
    })
    .filter(s => s.name);
}

export function extractClothing(info: Record<string, any>): SnapClothing[] {
  const cl = info['当前穿着衣物'];
  if (!cl || typeof cl !== 'object') return [];
  return Object.entries(cl)
    .filter(([k]) => !k.startsWith('$') && !k.startsWith('_'))
    .map(([name, v]) => {
      const o = (v && typeof v === 'object') ? v as any : {};
      return {
        name,
        part: snapVal(o['穿着部位']).trim(),
        wear: snapVal(o['穿着情况']).trim(),
        dmg: snapVal(o['破损状态']).trim(),
        state: snapVal(o['衣物状态']).trim(),
        detail: snapVal(o['外观详情'] ?? o['外观'] ?? o['描述']).trim(),
        comment: snapVal(o['评价'] ?? o['备注']).trim(),
      };
    })
    .filter(c => c.name);
}

export function extractItems(info: Record<string, any>): SnapItem[] {
  const raw = info['拥有物品'];
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw)
    .filter(([k]) => !k.startsWith('$') && !k.startsWith('_'))
    .map(([name, v]) => {
      if (!v || typeof v !== 'object') {
        return { name, count: '', desc: snapVal(v).trim(), effect: '', extra: '' };
      }
      const o = v as Record<string, any>;
      const count = o['数量'] != null ? snapVal(o['数量']).trim() : '';
      const desc = snapVal(o['简介'] ?? o['描述'] ?? o['外观'] ?? o['说明']).trim();
      const effect = snapVal(o['效果'] ?? o['功能']).trim();
      const known = new Set(['数量', '简介', '描述', '外观', '说明', '效果', '功能', '名称']);
      const extraParts = Object.entries(o)
        .filter(([k]) => !known.has(k) && !k.startsWith('$') && !k.startsWith('_'))
        .map(([k, val]) => { const sv = snapVal(val).trim(); return sv ? `${k}：${sv}` : ''; })
        .filter(Boolean);
      return { name, count, desc, effect, extra: extraParts.join(' · ') };
    })
    .filter(it => it.name);
}

export function extractSkills(info: Record<string, any>): SnapSkill[] {
  const raw = info['拥有技能'];
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw)
    .filter(([k]) => !k.startsWith('$') && !k.startsWith('_'))
    .map(([name, v]) => {
      if (!v || typeof v !== 'object') {
        return { name, level: '', desc: snapVal(v).trim(), effect: '', extra: '' };
      }
      const o = v as Record<string, any>;
      const level = o['等级'] != null ? snapVal(o['等级']).trim() : (o['熟练度'] != null ? snapVal(o['熟练度']).trim() : '');
      const desc = snapVal(o['简介'] ?? o['描述'] ?? o['说明']).trim();
      const effect = snapVal(o['效果'] ?? o['消耗']).trim();
      const known = new Set(['等级', '熟练度', '简介', '描述', '说明', '效果', '消耗', '名称']);
      const extraParts = Object.entries(o)
        .filter(([k]) => !known.has(k) && !k.startsWith('$') && !k.startsWith('_'))
        .map(([k, val]) => { const sv = snapVal(val).trim(); return sv ? `${k}：${sv}` : ''; })
        .filter(Boolean);
      return { name, level, desc, effect, extra: extraParts.join(' · ') };
    })
    .filter(sk => sk.name);
}

export function extractCurrencies(info: Record<string, any>): SnapKV[] {
  const raw = info['货币'];
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw)
    .filter(([k]) => !k.startsWith('$') && !k.startsWith('_'))
    .map(([label, val]) => ({ label, value: snapVal(val).trim() }))
    .filter(x => x.value !== '');
}

function toFiniteNum(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function extractAttrs(info: Record<string, any>): SnapAttr[] {
  const attrs = _.get(info, '属性', {}) || {};
  if (!attrs || typeof attrs !== 'object') return [];
  const out: SnapAttr[] = [];
  for (const k of ATTR_KEYS) {
    if (!(k in attrs)) continue;
    const raw = Array.isArray(attrs[k]) ? attrs[k][0] : attrs[k];
    const parsed = toFiniteNum(raw);
    if (parsed === null) continue;
    const v = clamp(parsed, 0, ATTR_MAX);
    out.push({ name: k, value: v, pct: attrPct(v), cls: ATTR_CLS[k] || 'attr-type-default' });
  }
  for (const [k, rawVal] of Object.entries(attrs)) {
    if (k.startsWith('$') || k.startsWith('_') || (ATTR_KEYS as readonly string[]).includes(k)) continue;
    const raw = Array.isArray(rawVal) ? rawVal[0] : rawVal;
    const parsed = toFiniteNum(raw);
    if (parsed === null) continue;
    const v = clamp(parsed, 0, ATTR_MAX);
    out.push({ name: k, value: v, pct: attrPct(v), cls: '' });
  }
  out.sort((a, b) => b.value - a.value);
  return out;
}

export function extractMetrics(info: Record<string, any>): SnapMetric[] {
  const out: SnapMetric[] = [];
  for (const m of NPC_METRICS) {
    if (!(m.key in info)) continue;
    const raw = Array.isArray(info[m.key]) ? info[m.key][0] : info[m.key];
    const parsed = toFiniteNum(raw);
    if (parsed === null) continue;
    out.push({
      key: m.key,
      label: m.key.replace('值', ''),
      value: clamp(parsed, 0, 100),
      cls: m.cls,
    });
  }
  return out;
}

export function extractCounts(info: Record<string, any>): SnapCount[] {
  const out: SnapCount[] = [];
  for (const c of NPC_COUNTS) {
    if (!(c.key in info)) continue;
    const raw = Array.isArray(info[c.key]) ? info[c.key][0] : info[c.key];
    const parsed = toFiniteNum(raw);
    if (parsed === null) continue;
    out.push({ label: c.key, value: parsed });
  }
  return out;
}

export function extractExtraFields(info: Record<string, any>, consumedKeys: Set<string>): SnapKV[] {
  if (!info || typeof info !== 'object') return [];
  const out: SnapKV[] = [];
  for (const [k, raw] of Object.entries(info)) {
    if (k.startsWith('$') || k.startsWith('_') || consumedKeys.has(k)) continue;
    const v = snapVal(raw).trim();
    if (!v) continue;
    out.push({ label: k, value: v });
  }
  return out;
}

export function snapExtraAttrColor(idx: number): string { return pickExtraAttrColor(idx); }

export function buildActorFields(info: Record<string, any>, defs: { keys: string[]; label: string }[]): SnapKV[] {
  return defs.map(f => ({ label: f.label, value: pickVal(info, f.keys) })).filter(f => f.value);
}

export function extractMoodTags(info: Record<string, any>): string[] {
  const mood = pickVal(info, SNAP_MOOD_KEYS);
  if (!mood) return [];
  return mood.split(/[/、·]+/).map(t => t.trim()).filter(t => t.length > 0);
}

export function emptyActor(): SnapActor {
  return {
    name: '', present: true, avatar: '', initial: '', color: '',
    headline: [], moodTags: [], fields: [], attrs: [], metrics: [], counts: [],
    status: [], clothing: [], items: [], skills: [], currencies: [], extra: [],
    galleryCount: 0, money: 0, itemCount: 0, skillCount: 0,
  };
}

export function emptySnapshot(): WorldSnapshot {
  return { world: [], user: emptyActor(), present: [], absent: [], hasData: false };
}

const USER_CONSUMED = new Set<string>([
  '属性', '状态', '当前穿着衣物', '拥有物品', '拥有技能', '货币', '是否在场',
  ...SNAP_USER_HEADLINE.flatMap(d => d.keys),
  ...SNAP_USER_BODY.flatMap(d => d.keys),
]);
const NPC_CONSUMED = new Set<string>([
  '属性', '状态', '当前穿着衣物', '拥有物品', '拥有技能', '货币', '是否在场',
  ...SNAP_NPC_HEADLINE.flatMap(d => d.keys),
  ...SNAP_NPC_BODY.flatMap(d => d.keys),
  ...SNAP_MOOD_KEYS,
  ...NPC_METRICS.map(m => m.key),
  ...NPC_COUNTS.map(c => c.key),
]);

export function buildFullWorldSnapshot(params: {
  data: Record<string, any>;
  imgs: Record<string, string>;
  user: Record<string, any>;
  uname: string;
  npcs: { name: string; info: Record<string, any> }[];
  getAvatarColor: (name: string, idx: number) => string;
  getNPCGallery: (name: string) => string[];
}): WorldSnapshot {
  const { data, imgs, user, uname, npcs, getAvatarColor, getNPCGallery } = params;
  const w = _.get(data, '世界信息', {}) || {};
  const worldRows: SnapKV[] = [];
  const worldKnown = new Set(['日期', '时间', '天气', '当前所处区域名称', '具体位置']);
  const pushW = (label: string, key: string) => { const v = snapVal(w[key]).trim(); if (v) worldRows.push({ label, value: v }); };
  pushW('日期', '日期'); pushW('时间', '时间'); pushW('天气', '天气'); pushW('所处区域', '当前所处区域名称'); pushW('具体位置', '具体位置');
  for (const [k, val] of Object.entries(w)) {
    if (k.startsWith('$') || k.startsWith('_') || worldKnown.has(k)) continue;
    const sv = snapVal(val).trim();
    if (sv) worldRows.push({ label: k, value: sv });
  }

  const uItems = extractItems(user);
  const uSkills = extractSkills(user);
  const uCurrencies = extractCurrencies(user);
  const uMoneyRaw = _.get(user, '货币.金钱', 0);
  const uMoney = Number(Array.isArray(uMoneyRaw) ? uMoneyRaw[0] : uMoneyRaw) || 0;
  const uActor: SnapActor = {
    name: uname,
    present: true,
    avatar: imgs['user'] || '',
    initial: (uname || '?').charAt(0),
    color: getAvatarColor(uname || 'user', 0),
    headline: buildActorFields(user, SNAP_USER_HEADLINE),
    moodTags: [],
    fields: buildActorFields(user, SNAP_USER_BODY),
    attrs: extractAttrs(user),
    metrics: [],
    counts: [],
    status: extractStatus(user),
    clothing: extractClothing(user),
    items: uItems,
    skills: uSkills,
    currencies: uCurrencies,
    extra: extractExtraFields(user, USER_CONSUMED),
    galleryCount: 0,
    money: uMoney,
    itemCount: uItems.length,
    skillCount: uSkills.length,
  };

  const toNpcActor = (n: { name: string; info: Record<string, any> }, idx: number): SnapActor => {
    const info = n.info || {};
    const items = extractItems(info);
    const skills = extractSkills(info);
    const currencies = extractCurrencies(info);
    const moneyRaw = _.get(info, '货币.金钱', 0);
    return {
      name: n.name,
      present: (() => {
        const raw = Array.isArray(info['是否在场']) ? info['是否在场'][0] : info['是否在场'];
        return raw === true || raw === 'true' || raw === 1 || raw === '是';
      })(),
      avatar: imgs['npc:' + n.name] || '',
      initial: (n.name || '?').charAt(0),
      color: getAvatarColor(n.name, idx),
      headline: buildActorFields(info, SNAP_NPC_HEADLINE),
      moodTags: extractMoodTags(info),
      fields: buildActorFields(info, SNAP_NPC_BODY),
      attrs: extractAttrs(info),
      metrics: extractMetrics(info),
      counts: extractCounts(info),
      status: extractStatus(info),
      clothing: extractClothing(info),
      items,
      skills,
      currencies,
      extra: extractExtraFields(info, NPC_CONSUMED),
      galleryCount: getNPCGallery(n.name).length,
      money: Number(Array.isArray(moneyRaw) ? moneyRaw[0] : moneyRaw) || 0,
      itemCount: items.length,
      skillCount: skills.length,
    };
  };

  const allNpcActors = npcs.map((n, idx) => toNpcActor(n, idx));
  const present = allNpcActors.filter(n => n.present);
  const absent = allNpcActors.filter(n => !n.present);
  const hasData = worldRows.length > 0
    || uActor.headline.length > 0 || uActor.fields.length > 0 || uActor.attrs.length > 0
    || uActor.status.length > 0 || uActor.clothing.length > 0 || uActor.items.length > 0 || uActor.skills.length > 0
    || present.length > 0 || absent.length > 0;
  return { world: worldRows, user: uActor, present, absent, hasData };
}

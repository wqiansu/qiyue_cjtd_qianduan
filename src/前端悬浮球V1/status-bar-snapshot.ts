// status-bar-snapshot.ts — 世界速览快照类型定义与字段提取器
import { ATTR_KEYS, ATTR_MAX, ATTR_CLS, NPC_METRICS, NPC_COUNTS, pickExtraAttrColor } from './lib/config';
import { clamp } from './lib/dom-utils';

function attrPct(v: number) { return clamp(Math.round(v * 100 / ATTR_MAX), 0, 100); }

// ================================================================
//  世界速览快照（悬浮球 hover 卡用）
//  读实时 stat_data，拼成结构化对象：世界信息 + user 状态 + 在场角色全量字段。
//  Shell.vue 直接 import 调用；纯读，不触发渲染。
// ================================================================
export type SnapStatus = { name: string; effect: string; source: string; duration: string }; // 状态：名称 + 效果 + 来源 + 持续时间（零截断全展开）
export type SnapClothing = { name: string; part: string; wear: string; dmg: string; state: string }; // 衣物：名称 + 部位 + 穿着情况 + 破损状态 + 衣物状态
export type SnapAttr = { name: string; value: number; pct: number; cls: string };             // 属性：名称 + 数值 + 百分比 + 色类（额外键 cls 为空走渐变）
export type SnapMetric = { key: string; label: string; value: number; cls: string };          // 情感值：心动/情欲/兴奋/敏感/羞耻（0-100）
export type SnapCount = { label: string; value: number };                                     // 亲密记录：高潮/被内射次数
export type SnapActor = {
  name: string;
  avatar: string;                                // 头像图片 URL（空=用占位）
  initial: string;                               // 占位首字
  color: string;                                 // 占位底色
  headline: { label: string; value: string }[];  // 头部右侧短字段（身份/生日/位置…紧贴头像不闲置）
  moodTags: string[];                            // 心情浮帖（按 / 、· 拆分，仅 NPC）
  fields: { label: string; value: string }[];    // 下方长文本字段（本能渴望/姿态动作/内心想法/身体状态…靠 CSS 平铺不截断）
  attrs: SnapAttr[];                              // 属性（仅主角，遍历非 0 项）
  metrics: SnapMetric[];                          // 情感值（仅 NPC）
  counts: SnapCount[];                            // 亲密记录（仅 NPC，有值才列）
  status: SnapStatus[];                           // 状态卡片
  clothing: SnapClothing[];                       // 衣物卡片
  galleryCount: number;                           // 画廊图片数（仅 NPC，用于速览卡画廊入口）
  money: number;                                  // 货币.金钱（仅主角，与状态栏 .th-money-text 同口径）
  itemCount: number;                              // 拥有物品条数（仅主角，明细走 hover 浮窗）
  skillCount: number;                             // 拥有技能条数（仅主角，明细走 hover 浮窗）
};
export type WorldSnapshot = {
  world: { label: string; value: string }[];        // 世界信息（日期/时间/天气/区域）
  user: SnapActor;                                   // 主角状态
  present: SnapActor[];                              // 在场角色
  hasData: boolean;
};
// 速览卡文本字段（顺序即展示顺序）。keys=多个别名，取第一个有值的（应对角色卡字段命名差异）。
// 注意：状态/当前穿着衣物 不在此列——它们是 map 结构，单独走 extractStatus/extractClothing 渲染成卡片。
// headline=短字段（贴头像右侧，不闲置留白）；body=长文本（下方整行平铺，零截断）。
// NPC 心情单独走 moodTags（浮帖），不进 headline/body；不含「基础外貌」（用户指定不展示）。
export const SNAP_NPC_HEADLINE: { keys: string[]; label: string }[] = [
  { keys: ['身份'], label: '身份' },
  { keys: ['生日日期', '生日', '生辰', '出生日期'], label: '生日' },
];
export const SNAP_NPC_BODY: { keys: string[]; label: string }[] = [
  { keys: ['当前本能渴望', '本能渴望'], label: '本能渴望' },
  { keys: ['姿态动作'], label: '姿态动作' },
  { keys: ['内心想法'], label: '内心想法' },
  { keys: ['身体状态'], label: '身体状态' },
];
// NPC 心情键：真实字段名「当前情绪状态与心情」（旧别名命不中，放首位）。
export const SNAP_MOOD_KEYS = ['当前情绪状态与心情', '心情', '当前心情', '情绪'];
// 主角：无情绪字段（schema 未定义）。位置=短字段贴头像；姿态动作/身体状态全文平铺。
export const SNAP_USER_HEADLINE: { keys: string[]; label: string }[] = [
  { keys: ['位置'], label: '位置' },
];
export const SNAP_USER_BODY: { keys: string[]; label: string }[] = [
  { keys: ['姿态动作'], label: '姿态动作' },
  { keys: ['身体状态'], label: '身体状态' },
];
export function snapVal(v: any): string {
  if (v == null) return '';
  if (typeof v === 'object') { const e = v['效果'] ?? v['名称'] ?? ''; return String(e || JSON.stringify(v)); }
  return String(v);
}
// 从 info 里按别名取第一个有值的文本字段。
export function pickVal(info: Record<string, any>, keys: string[]): string {
  for (const k of keys) { const v = snapVal(info[k]).trim(); if (v) return v; }
  return '';
}
// 「状态」是 { 名称: {效果,来源,持续时间} } 的 map — 拆成 [{name, effect, source, duration}]，全字段供全展开（不截断）。
export function extractStatus(info: Record<string, any>): SnapStatus[] {
  const st = info['状态'];
  if (!st || typeof st !== 'object') return [];
  return Object.entries(st)
    .map(([name, v]) => {
      const o = (v && typeof v === 'object') ? v as any : null;
      return {
        name,
        effect: o ? String(o['效果'] ?? '') : String(v ?? ''),
        source: o ? String(o['来源'] ?? '') : '',
        duration: o ? String(o['持续时间'] ?? '') : '',
      };
    })
    .filter(s => s.name);
}
// 「当前穿着衣物」是 { 名称: {穿着部位,穿着情况,破损状态,衣物状态,…} } 的 map — 拆成 [{name, part, wear, dmg, state}]。
// 衣物状态是短文本（湿透/凌乱/整洁…），进快照直接上卡；外观详情/评价 是长文，仍留给 hover 浮窗现读。
export function extractClothing(info: Record<string, any>): SnapClothing[] {
  const cl = info['当前穿着衣物'];
  if (!cl || typeof cl !== 'object') return [];
  return Object.entries(cl)
    .map(([name, v]) => ({
      name,
      part: String((v as any)?.['穿着部位'] || ''),
      wear: String((v as any)?.['穿着情况'] || ''),
      dmg: String((v as any)?.['破损状态'] || ''),
      state: String((v as any)?.['衣物状态'] || ''),
    }))
    .filter(c => c.name);
}
// 「属性」遍历（与 buildAttrBarHtml 同口径）：先 ATTR_KEYS 固定 10 项，再额外自定义键；非 0 才列，pct/cls 复用现成常量。
export function extractAttrs(info: Record<string, any>): SnapAttr[] {
  const attrs = _.get(info, '属性', {}) || {};
  const out: SnapAttr[] = [];
  for (const k of ATTR_KEYS) {
    const v = clamp(Number(attrs[k]) || 0, 0, ATTR_MAX);
    if (v > 0) out.push({ name: k, value: v, pct: attrPct(v), cls: ATTR_CLS[k] || 'attr-type-default' });
  }
  for (const [k, raw] of Object.entries(attrs)) {
    if ((ATTR_KEYS as readonly string[]).includes(k)) continue;
    const v = clamp(Number(raw) || 0, 0, ATTR_MAX);
    if (v > 0) out.push({ name: k, value: v, pct: attrPct(v), cls: '' }); // cls 空 → 渲染侧走 pickExtraAttrColor
  }
  // 速览卡按值降序：一眼看出擅长什么（渲染侧给前三加冕）。
  out.sort((a, b) => b.value - a.value);
  return out;
}
// NPC 情感值（与 buildNPCCard 同口径）：NPC_METRICS 五项，0-100。
export function extractMetrics(info: Record<string, any>): SnapMetric[] {
  return NPC_METRICS.map(m => ({
    key: m.key,
    label: m.key.replace('值', ''),
    value: clamp(Number(info[m.key]) || 0, 0, 100),
    cls: m.cls,
  }));
}
// NPC 亲密记录（与 buildNPCCard 同口径）：高潮次数/被内射次数，有值才列。
export function extractCounts(info: Record<string, any>): SnapCount[] {
  return NPC_COUNTS
    .map(c => ({ label: c.key, value: Number(info[c.key]) || 0 }))
    .filter(c => c.value > 0);
}
// 额外属性色（cls 为空的自定义属性用）：Vue 侧按 index 调用，复用 config 现成调色板。
export function snapExtraAttrColor(idx: number): string { return pickExtraAttrColor(idx); }
export function buildActorFields(info: Record<string, any>, defs: { keys: string[]; label: string }[]): { label: string; value: string }[] {
  return defs.map(f => ({ label: f.label, value: pickVal(info, f.keys) })).filter(f => f.value);
}
// 心情浮帖：取心情字段后按 / 、· 拆分（与 npc-detail 的 buildMoodTags 同口径），去空。
export function extractMoodTags(info: Record<string, any>): string[] {
  const mood = pickVal(info, SNAP_MOOD_KEYS);
  if (!mood) return [];
  return mood.split(/[/、·]+/).map(t => t.trim()).filter(t => t.length > 0);
}
export function emptyActor(): SnapActor {
  return { name: '', avatar: '', initial: '', color: '', headline: [], moodTags: [], fields: [], attrs: [], metrics: [], counts: [], status: [], clothing: [], galleryCount: 0, money: 0, itemCount: 0, skillCount: 0 };
}

// 全站统一生态浓度工具（eco-kit.ts）
// 统一量程：0–100（5 档：0–10 关闭/极淡 · 11–35 偏淡 · 36–65 标准 · 66–85 偏浓 · 86–100 极浓）
// 兼容旧存档：历史 0–200 数值在读取/归一化时自动折算至 0–100，避免档位截断或失效。
import { esc } from '../dom-utils';

export const ECO_MIN = 0;
export const ECO_MAX = 100;
export const ECO_STEP = 5;

export type EcoTier = 0 | 1 | 2 | 3 | 4;

export interface EcoSpec {
  label: string;
  value: unknown;
  fallback?: number;
  levels: [string, string, string, string, string];
}

/** 将任意旧存档（含 0–200）或用户输入归一化到 0–100 整数 */
export function normEco(raw: unknown, fallback = 50): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return Math.max(ECO_MIN, Math.min(ECO_MAX, Math.round(fallback)));
  const scaled = n > ECO_MAX ? Math.round(n / 2) : Math.round(n);
  return Math.max(ECO_MIN, Math.min(ECO_MAX, scaled));
}

export function ecoTier(value: unknown, fallback = 50): EcoTier {
  const v = normEco(value, fallback);
  if (v <= 10) return 0;
  if (v <= 35) return 1;
  if (v <= 65) return 2;
  if (v <= 85) return 3;
  return 4;
}

const TIER_LABELS: readonly [string, string, string, string, string] = [
  '极淡', '偏淡', '标准', '偏浓', '极浓',
];

export function ecoTierLabel(value: unknown, fallback = 50): string {
  const v = normEco(value, fallback);
  if (v === 0) return '关闭';
  return TIER_LABELS[ecoTier(v, fallback)];
}

export function ecoValueText(value: unknown, fallback = 50): string {
  const v = normEco(value, fallback);
  return `${v} · ${ecoTierLabel(v, fallback)}`;
}

/** 构造直接注入 AI 提示词的生态执行指令，纯净无冗余说明 */
export function buildEcoDirective(specs: EcoSpec[], header = '生态浓度执行要求（严格按各维度分值控制内容占比与尺度）：'): string {
  const lines = specs.map(spec => {
    const v = normEco(spec.value, spec.fallback ?? 50);
    const t = ecoTier(v, spec.fallback ?? 50);
    const rule = spec.levels[t];
    return `- ${spec.label} ${v}/100（${ecoTierLabel(v, spec.fallback ?? 50)}）：${rule}`;
  });
  return `${header}\n${lines.join('\n')}`;
}

export const ECO_SCALE_HINT = '滑杆 0–100：0 关闭 · 1–35 偏淡 · 36–65 标准 · 66–85 偏浓 · 86–100 极浓';

/** 统一渲染生态滑条行（兼容现有多种样式前缀） */
export function renderEcoSliderRow(opts: {
  label: string;
  value: unknown;
  fallback?: number;
  cls: string;
  sliderCls?: string;
  rowCls?: string;
  valCls?: string;
  hint?: string;
}): string {
  const v = normEco(opts.value, opts.fallback ?? 50);
  const rowCls = opts.rowCls || 'thw-set-row thw-set-slider';
  const sliderCls = opts.sliderCls || 'thw-range';
  const valCls = opts.valCls || 'thw-val';
  const titleAttr = opts.hint ? ` title="${esc(opts.hint)}"` : '';
  return `<div class="${rowCls}"${titleAttr}>
    <div class="thw-slider-hd"><span>${esc(opts.label)}</span><b class="${valCls}">${ecoValueText(v)}</b></div>
    <input type="range" min="${ECO_MIN}" max="${ECO_MAX}" step="${ECO_STEP}" class="${sliderCls} ${opts.cls}" value="${v}">
  </div>`;
}

/** 同步某个滑条同组数值展示文本（用于 input 实时联动） */
export function syncEcoSliderLabel(input: HTMLInputElement): number {
  const v = normEco(input.value);
  const row = input.closest('.thw-set-slider, .thw-fan-slider-row, .thw-fm-slider-row, .thw-zui-slider-row, .thw-xmly-slider-row, .thw-wb-slider-row, .thw-tx-slider-row') || input.parentElement;
  const valEl = row?.querySelector('b, .thw-val, .thw-wb-val, .thw-tx-val');
  if (valEl) valEl.textContent = ecoValueText(v);
  return v;
}

/**
 * 为不设独立社区浓度滑条的 5 个应用（微信/小剧场/世界演化/通话/工作台）
 * 渲染统一、明确的生态生效范围说明卡，避免玩家困惑滑条是否作用于该应用。
 */
export function renderEcoScopeNotice(appName: string, reason: string): string {
  return `<div class="thw-set-hint thw-eco-scope-notice">
    <b>生态生效说明（${esc(appName)}）：</b>已自动遵循统一配置中的「全局性别生态 / 字数与图片策略」；不单独启用社区八卦/网暴浓度滑条（${esc(reason)}）。
  </div>`;
}

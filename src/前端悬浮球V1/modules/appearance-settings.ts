import { esc, qs, qsa, __doc, gw } from '../lib/dom-utils';
import { openModal2 } from '../lib/status-bar-bridge';
import { centerNav, registerCenterPage } from '../lib/settings-center';
import { getWorldConfig, saveWorldConfig, type SnapDockMode } from '../lib/world/world-store';
import { SNAP_DOCK_INFO, normalizeSnapDock } from '../lib/snap-dock';

/**
 * 外观设置（第三版）
 * ===========================================================================
 * 这一版解决的是「点了没反应」，不是「再加几个格子」。
 *
 * 上一版的根本错误：把所有控制都写在 `.th-status-wrapper` 上 ——
 *   w.setAttribute('data-radius', …) / w.style.fontSize / w.style.filter
 *   w 是 .th-status-wrapper，也就是**主面板内容区**。
 * 但实测 DOM 链是这样的：
 *
 *   .thw-app → .th-phone-stage → .th-phone-screen → .th-phone-frame
 *           → .th-phone.th-phone-pad → .th-modal-body-2 → .th-center-body
 *
 *   —— 20 个 app **根本不在 .th-status-wrapper 里面**（平板 app 是盖在上面
 *   的一层 phone 框）。于是：
 *     · data-radius="pill"           → 一条规则都没匹配到（全站 [data-radius] = 0 处）
 *     · w.style.fontSize             → app 不继承，只有面板内几个字变
 *     · w.style.filter = saturate()  → 饱和度对 app 完全无效
 *     · --pw-r-* / --pw-t-* 令牌      → 定义了，但 CSS 里引用 0 次
 *
 * 所以本版的做法：
 *   ① **一切走 :root 上的 CSS 变量**（唯一能同时覆盖面板与 app 的层），
 *      新增一批 `--ap-*` 外观变量，由新建的 status-bar-粉白-appearance.css
 *      接到真实载体上（卡片/按钮/输入/面板/弹窗/导航/头像）。
 *   ② 字号 = 真缩放（zoom），挂在 .thw-app 与 .th-status-wrapper 上，
 *      变量宽度做补偿，视觉占位不变、内容整体放大。
 *   ③ 新增 7 项确实能改到东西的自定义：辅助色 / 描边强度 / 面板通透度 /
 *      头像形状 / 强调用法 / 背景浓度 / 底色 8→14。
 *   ④ 预设 6 → 12 套。
 * ===========================================================================
 */

const LS_KEY = '_th_appearance_v2';
const LEGACY_LS = '_th_appearance_v1';
const VAR_STYLE_ID = 'th-ap-vars';

type FontScale = 's' | 'm' | 'l' | 'xl';
type Density = 'compact' | 'normal' | 'loose';
type Motion = 'off' | 'light' | 'normal' | 'strong';
type Ring = 'breath' | 'static' | 'off';
type RadiusKey = 'sharp' | 'normal' | 'soft' | 'pill';
type BgKey =
  | 'dream' | 'pure' | 'sakura' | 'star' | 'dusk' | 'mint' | 'paper' | 'cloud'
  | 'milk' | 'lilac' | 'aqua' | 'peach' | 'gray' | 'night';
type ShadowKey = 'flat' | 'soft' | 'deep';
type SatKey = 'pastel' | 'normal' | 'vivid';
type LhKey = 'tight' | 'normal' | 'airy';
type FontKey = 'round' | 'sans';
type LineKey = 'none' | 'thin' | 'bold';
type ShapeKey = 'circle' | 'squircle' | 'square';
type FillKey = 'solid' | 'outline';

export interface AppearanceSettings {
  accent: string;          // 主色（hex，兼容旧版 'pink' 这类 key）
  accent2: string;         // 辅助色：'auto' = 由主色派生
  fontScale: FontScale;
  density: Density;
  motion: Motion;
  ring: Ring;
  radius: RadiusKey;
  bg: BgKey;
  bgAlpha: number;         // 背景浓度 0–100
  shadow: ShadowKey;
  sat: SatKey;
  lh: LhKey;
  font: FontKey;
  line: LineKey;           // 描边强度
  shape: ShapeKey;         // 头像形状
  fill: FillKey;           // 强调用法（实心 / 描边）
  surface: number;         // 面板通透度 70–100（越大越实）
  glass: boolean;
  glassBlur: number;
  mist: boolean;
  glow: boolean;
}

const DEFAULTS: AppearanceSettings = {
  accent: '#ef6a80', accent2: 'auto',
  fontScale: 'm', density: 'normal', motion: 'normal', ring: 'breath',
  radius: 'normal', bg: 'dream', bgAlpha: 100, shadow: 'soft', sat: 'normal',
  lh: 'normal', font: 'round', line: 'thin', shape: 'circle', fill: 'solid',
  surface: 100, glass: true, glassBlur: 12, mist: true, glow: true,
};

/* ── 色板：14 色，全部冷调、不发黄 ──────────────────────────────────────── */
const ACCENTS: { key: string; name: string; hex: string }[] = [
  { key: 'rose',   name: '玫瑰', hex: '#ef6a80' },
  { key: 'coral',  name: '珊瑚', hex: '#f4706a' },
  { key: 'peach',  name: '蜜桃', hex: '#f7896f' },
  { key: 'sunset', name: '落日', hex: '#e2739a' },
  { key: 'lilac',  name: '紫藤', hex: '#a874f0' },
  { key: 'lav',    name: '薰衣草', hex: '#8f7ce8' },
  { key: 'sky',    name: '晴空', hex: '#4aa6e0' },
  { key: 'denim',  name: '牛仔蓝', hex: '#5a7fd6' },
  { key: 'mint',   name: '薄荷', hex: '#3fae86' },
  { key: 'jade',   name: '青玉', hex: '#2f9e9a' },
  { key: 'honey',  name: '蜜糖', hex: '#dda03c' },
  { key: 'cocoa',  name: '可可', hex: '#a9785f' },
  { key: 'ink',    name: '墨蓝', hex: '#3f4a63' },
  { key: 'plum',   name: '梅子', hex: '#9c4f6e' },
];
const LEGACY_ACCENT: Record<string, string> = {
  pink: '#ef6a80', lav: '#8f7ce8', mint: '#3fae86', sky: '#4aa6e0', gold: '#dda03c',
};

/* ── 背景主题：14 档，缩略图与真背景共用同一段 css 字符串 ──────────────── */
const BG_LIST: { key: BgKey; name: string; css: string; size?: string }[] = [
  { key: 'dream', name: '梦幻', css: 'radial-gradient(120% 90% at 12% 0%, #ffe4ee 0%, transparent 58%), radial-gradient(100% 80% at 92% 100%, #eee1ff 0%, transparent 60%), linear-gradient(168deg, #fffafc 0%, #fdf3f9 60%, #fff9fc 100%)' },
  { key: 'pure',  name: '纯净', css: 'radial-gradient(120% 80% at 50% 0%, #ffffff 0%, transparent 62%), linear-gradient(180deg, #fdfbfd 0%, #fbf8fc 100%)' },
  { key: 'sakura',name: '樱雾', css: 'radial-gradient(70% 50% at 18% 16%, rgba(255,178,205,.42) 0%, transparent 60%), radial-gradient(60% 46% at 82% 74%, rgba(255,196,214,.36) 0%, transparent 62%), linear-gradient(170deg, #fff6f9 0%, #ffeef4 52%, #fff6f9 100%)' },
  { key: 'star',  name: '星河', css: 'radial-gradient(46% 34% at 76% 22%, rgba(186,170,255,.42) 0%, transparent 62%), radial-gradient(40% 30% at 22% 78%, rgba(150,190,255,.34) 0%, transparent 64%), linear-gradient(160deg, #f8f2ff 0%, #f0eafb 55%, #f7f2fc 100%)' },
  { key: 'dusk',  name: '暮光', css: 'radial-gradient(70% 52% at 84% 8%, rgba(255,170,190,.34) 0%, transparent 62%), radial-gradient(72% 56% at 8% 92%, rgba(150,145,220,.3) 0%, transparent 64%), linear-gradient(166deg, #fdf4f8 0%, #f6ecf6 50%, #f3ecf7 100%)' },
  { key: 'mint',  name: '薄荷', css: 'radial-gradient(70% 54% at 16% 10%, rgba(175,232,214,.4) 0%, transparent 62%), radial-gradient(64% 50% at 88% 86%, rgba(190,225,246,.34) 0%, transparent 64%), linear-gradient(170deg, #f8fdfb 0%, #f1faf7 60%, #f9fdfb 100%)' },
  { key: 'paper', name: '纸感', css: 'radial-gradient(circle at 1px 1px, rgba(180,150,170,.16) 1px, transparent 0), linear-gradient(172deg, #fdfaf9 0%, #fbf7f8 100%)', size: '14px 14px, auto' },
  { key: 'cloud', name: '云蓝', css: 'radial-gradient(74% 56% at 12% 6%, rgba(186,216,248,.4) 0%, transparent 62%), radial-gradient(70% 54% at 92% 92%, rgba(206,200,246,.32) 0%, transparent 64%), linear-gradient(168deg, #f9fbfe 0%, #f3f7fd 58%, #fafcff 100%)' },
  { key: 'milk',  name: '奶白', css: 'radial-gradient(90% 70% at 50% 0%, #ffffff 0%, transparent 66%), linear-gradient(180deg, #fdfcfd 0%, #faf7fa 100%)' },
  { key: 'lilac', name: '丁香', css: 'radial-gradient(66% 52% at 22% 8%, rgba(214,200,250,.46) 0%, transparent 62%), radial-gradient(60% 46% at 84% 88%, rgba(246,206,226,.34) 0%, transparent 64%), linear-gradient(170deg, #fbf8ff 0%, #f6f1fd 58%, #fbf8ff 100%)' },
  { key: 'aqua',  name: '水感', css: 'radial-gradient(72% 54% at 12% 12%, rgba(178,232,238,.44) 0%, transparent 62%), radial-gradient(66% 50% at 88% 84%, rgba(186,214,250,.32) 0%, transparent 64%), linear-gradient(168deg, #f7fdfe 0%, #f1fafc 58%, #f8fdfe 100%)' },
  { key: 'peach', name: '蜜桃', css: 'radial-gradient(70% 52% at 80% 10%, rgba(255,208,214,.44) 0%, transparent 62%), radial-gradient(64% 48% at 14% 86%, rgba(255,228,208,.34) 0%, transparent 64%), linear-gradient(170deg, #fff9f9 0%, #fdf2f4 58%, #fff9f9 100%)' },
  { key: 'gray',  name: '素灰', css: 'linear-gradient(172deg, #fafafa 0%, #f4f4f6 55%, #fafafb 100%)' },
  { key: 'night', name: '夜蓝', css: 'radial-gradient(70% 54% at 18% 8%, rgba(120,140,200,.3) 0%, transparent 62%), radial-gradient(66% 50% at 86% 88%, rgba(150,120,190,.26) 0%, transparent 64%), linear-gradient(168deg, #f2f4fa 0%, #eceff8 58%, #f3f5fb 100%)' },
];

/* ── 预设：12 套完整搭配 ───────────────────────────────────────────────── */
const PRESETS: { key: string; name: string; hint: string; set: Partial<AppearanceSettings> }[] = [
  { key: 'sakura', name: '樱雾', hint: '柔和 · 标准', set: { accent: '#ef6a80', bg: 'dream', sat: 'pastel', radius: 'soft', shadow: 'soft', density: 'normal', fontScale: 'm', lh: 'normal', motion: 'normal', glassBlur: 12, line: 'thin', fill: 'solid', surface: 96, mist: true, glow: true, font: 'round', shape: 'circle' } },
  { key: 'candy',  name: '糖果', hint: '甜 · 大圆角', set: { accent: '#f4706a', bg: 'peach', sat: 'vivid', radius: 'pill', shadow: 'deep', density: 'loose', fontScale: 'l', lh: 'airy', motion: 'strong', glassBlur: 14, line: 'none', fill: 'solid', surface: 92, mist: true, glow: true, font: 'round', shape: 'circle' } },
  { key: 'clear',  name: '晴空', hint: '干净 · 紧凑', set: { accent: '#4aa6e0', bg: 'cloud', sat: 'normal', radius: 'normal', shadow: 'flat', density: 'compact', fontScale: 'm', lh: 'tight', motion: 'light', glassBlur: 6, line: 'thin', fill: 'solid', surface: 100, mist: false, glow: false, font: 'sans', shape: 'squircle' } },
  { key: 'moss',   name: '苔原', hint: '静谧 · 硬边', set: { accent: '#3fae86', bg: 'mint', sat: 'pastel', radius: 'sharp', shadow: 'flat', density: 'compact', fontScale: 's', lh: 'normal', motion: 'light', glassBlur: 4, line: 'bold', fill: 'outline', surface: 100, mist: false, glow: false, font: 'sans', shape: 'square' } },
  { key: 'dusk',   name: '暮紫', hint: '夜色 · 深影', set: { accent: '#a874f0', bg: 'dusk', sat: 'vivid', radius: 'soft', shadow: 'deep', density: 'normal', fontScale: 'm', lh: 'normal', motion: 'normal', glassBlur: 10, line: 'thin', fill: 'solid', surface: 94, mist: true, glow: true, font: 'round', shape: 'circle' } },
  { key: 'honey',  name: '蜜糖', hint: '暖调 · 舒展', set: { accent: '#dda03c', bg: 'paper', sat: 'pastel', radius: 'soft', shadow: 'soft', density: 'loose', fontScale: 'l', lh: 'airy', motion: 'normal', glassBlur: 8, line: 'thin', fill: 'solid', surface: 98, mist: true, glow: false, font: 'round', shape: 'squircle' } },
  /* —— 新增 6 套：覆盖上一版没有的气质（素净 / 冷清 / 夜读 / 极简）—— */
  { key: 'milk',   name: '奶白', hint: '极简 · 无彩', set: { accent: '#9c8f96', bg: 'milk', sat: 'pastel', radius: 'soft', shadow: 'flat', density: 'normal', fontScale: 'm', lh: 'normal', motion: 'light', glassBlur: 8, line: 'thin', fill: 'outline', surface: 100, mist: false, glow: false, font: 'sans', shape: 'squircle' } },
  { key: 'soda',   name: '海盐', hint: '冷清 · 通透', set: { accent: '#2f9e9a', bg: 'aqua', sat: 'normal', radius: 'normal', shadow: 'flat', density: 'normal', fontScale: 'm', lh: 'normal', motion: 'normal', glassBlur: 16, line: 'thin', fill: 'outline', surface: 82, mist: true, glow: false, font: 'sans', shape: 'circle' } },
  { key: 'grape',  name: '青提', hint: '清爽 · 小圆角', set: { accent: '#3fae86', bg: 'lilac', sat: 'normal', radius: 'sharp', shadow: 'soft', density: 'compact', fontScale: 'm', lh: 'tight', motion: 'light', glassBlur: 10, line: 'thin', fill: 'solid', surface: 96, mist: true, glow: false, font: 'round', shape: 'circle' } },
  { key: 'snow',   name: '雪松', hint: '素灰 · 硬朗', set: { accent: '#3f4a63', bg: 'gray', sat: 'pastel', radius: 'sharp', shadow: 'flat', density: 'compact', fontScale: 'm', lh: 'normal', motion: 'off', glassBlur: 0, line: 'bold', fill: 'outline', surface: 100, mist: false, glow: false, font: 'sans', shape: 'square' } },
  { key: 'plum',   name: '梅子', hint: '浓郁 · 柔影', set: { accent: '#9c4f6e', bg: 'lilac', sat: 'vivid', radius: 'soft', shadow: 'deep', density: 'normal', fontScale: 'l', lh: 'normal', motion: 'normal', glassBlur: 12, line: 'thin', fill: 'solid', surface: 92, mist: true, glow: true, font: 'round', shape: 'circle' } },
  { key: 'night',  name: '夜读', hint: '冷蓝 · 大字号', set: { accent: '#5a7fd6', bg: 'night', sat: 'pastel', radius: 'normal', shadow: 'soft', density: 'loose', fontScale: 'xl', lh: 'airy', motion: 'light', glassBlur: 8, line: 'thin', fill: 'outline', surface: 100, mist: false, glow: false, font: 'sans', shape: 'squircle' } },
];

/* ── 数值表 ────────────────────────────────────────────────────────────── */
const FONT_ZOOM: Record<FontScale, number> = { s: 0.9, m: 1, l: 1.1, xl: 1.2 };
const FONT_K: Record<FontScale, number> = { s: 0.9, m: 1, l: 1.1, xl: 1.2 };
const RADIUS: Record<RadiusKey, { xs: number; sm: number; md: number; lg: number; xl: number }> = {
  sharp:  { xs: 4,  sm: 6,  md: 8,  lg: 10, xl: 12 },
  normal: { xs: 8,  sm: 12, md: 16, lg: 20, xl: 24 },
  soft:   { xs: 10, sm: 16, md: 20, lg: 26, xl: 30 },
  pill:   { xs: 12, sm: 18, md: 26, lg: 32, xl: 36 },
};
/** 密度：card = 卡片内边距 / gap = 卡片内元素间距 / page = 内容区留白 */
const DENSITY: Record<Density, { card: string; gap: string; page: string }> = {
  compact: { card: '10px 13px 12px', gap: '8px',  page: '12px 14px 14px' },
  normal:  { card: '15px 17px 17px', gap: '12px', page: '16px 18px 18px' },
  loose:   { card: '20px 23px 23px', gap: '16px', page: '22px 24px 24px' },
};
const MOTION_DUR: Record<Motion, { fast: string; base: string; slow: string }> = {
  off:    { fast: '0ms',   base: '0ms',   slow: '0ms' },
  light:  { fast: '90ms',  base: '140ms', slow: '200ms' },
  normal: { fast: '160ms', base: '240ms', slow: '380ms' },
  strong: { fast: '220ms', base: '340ms', slow: '560ms' },
};
const SHADOW: Record<ShadowKey, { s1: string; s2: string; s3: string }> = {
  flat: {
    s1: '0 1px 2px rgba(60,30,50,.04)',
    s2: '0 2px 8px rgba(60,30,50,.06)',
    s3: '0 8px 22px rgba(60,30,50,.09)',
  },
  soft: {
    s1: '0 2px 8px rgba(90,40,70,.06)',
    s2: '0 8px 24px rgba(90,40,70,.10)',
    s3: '0 24px 64px rgba(90,40,70,.16)',
  },
  deep: {
    s1: '0 4px 14px rgba(60,20,45,.12)',
    s2: '0 14px 36px rgba(60,20,45,.18)',
    s3: '0 34px 80px rgba(60,20,45,.26)',
  },
};
const SAT_FILTER: Record<SatKey, string> = {
  pastel: 'saturate(.78)',
  normal: 'none',
  vivid: 'saturate(1.24)',
};
const LH: Record<LhKey, string> = { tight: '1.45', normal: '1.65', airy: '1.85' };
const SHADOW_NAME: Record<ShadowKey, string> = { flat: '无影', soft: '柔和影', deep: '深影' };
const FONT_DISPLAY: Record<FontKey, string> = {
  round: '"PW Round", "ChillRoundF", "寒蝉全圆体", "PingFang SC", "Microsoft YaHei", sans-serif',
  sans: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
};
/** 描边强度：线宽 + 线色。thin 是现在基线（#f2ebf0 1px）。 */
const LINE: Record<LineKey, { w: string; c: string }> = {
  none: { w: '0px', c: 'transparent' },
  thin: { w: '1px', c: '#f2ebf0' },
  /* 「明显」原来写 1px + #e6d5de —— 和「细」只差一点色值，probe 出来两张卡
     肉的差别肉眼看不出来，等于给了个空选项。改成 1.5px 才真的粗一档。 */
  bold: { w: '1.5px', c: '#e4cfdb' },
};
const AV_R: Record<ShapeKey, string> = {
  circle: '50%', squircle: '32%', square: '22%',
};

/* ── 颜色工具（不依赖 color-mix，老内核也能跑） ─────────────────────────── */
export function hex2rgb(h: string): [number, number, number] {
  let s = (h || '').trim().replace('#', '');
  if (s.length === 3) s = s.split('').map(c => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [239, 106, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgb2hex(r: number, g: number, b: number): string {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + f(r) + f(g) + f(b);
}
/** 向白（t>0）或向黑（t<0）混色，t ∈ [-1,1] */
function shade(hex: string, t: number): string {
  const [r, g, b] = hex2rgb(hex);
  const target = t >= 0 ? 255 : 0;
  const k = Math.abs(t);
  return rgb2hex(r + (target - r) * k, g + (target - g) * k, b + (target - b) * k);
}
/** 把 hex 变 rgba()：用于「通透度」这类需要 alpha 的场合 */
function rgba(hex: string, a: number): string {
  const [r, g, b] = hex2rgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
/**
 * 色彩浓度：按比例缩放 HSL 的饱和度（k<1 变灰、k>1 变艳）。
 *
 * 为什么不用 `filter: saturate()` —— `.th-fab-panel` 一旦带 filter 就会
 * 变成面板内 position:fixed 子元素的包含块，顶栏弹窗 / 悬停提示 / 大图
 * 覆盖层全部定位错乱（Shell.vue 里有这条注释，是踩过的坑）。
 * 而改调色板本身没有任何副作用：全站 95% 的颜色都由 --pw-accent 派生，
 * 把「主色」的饱和度调下来，整站的重色块自然跟着变淡。
 */
function saturate(hex: string, k: number): string {
  if (!Number.isFinite(k) || Math.abs(k - 1) < 0.001) return hex;
  const [r0, g0, b0] = hex2rgb(hex);
  const r = r0 / 255, g = g0 / 255, b = b0 / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return hex; // 纯灰没有饱和度可调
  const d = max - min;
  let s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  s = Math.max(0, Math.min(1, s * k));
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p2 = 2 * l - q;
  const f = (tt: number) => {
    let t = tt;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p2 + (q - p2) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p2 + (q - p2) * (2 / 3 - t) * 6;
    return p2;
  };
  return rgb2hex(f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255);
}
export function normAccent(v: string): string {
  if (!v) return DEFAULTS.accent;
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v.length === 4
    ? ('#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]).toLowerCase()
    : v.slice(0, 7).toLowerCase();
  return LEGACY_ACCENT[v] || DEFAULTS.accent;
}

function loadSettings(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(LS_KEY) || localStorage.getItem(LEGACY_LS);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) || {};
    const m: AppearanceSettings = { ...DEFAULTS, ...p };
    m.accent = normAccent(String(m.accent || ''));
    if (m.accent2 !== 'auto') m.accent2 = normAccent(String(m.accent2 || ''));
    if (!FONT_K[m.fontScale]) m.fontScale = DEFAULTS.fontScale;
    if (!RADIUS[m.radius]) m.radius = DEFAULTS.radius;
    if (!SHADOW[m.shadow]) m.shadow = DEFAULTS.shadow;
    if (!SAT_FILTER[m.sat]) m.sat = DEFAULTS.sat;
    if (!LH[m.lh]) m.lh = DEFAULTS.lh;
    if (!FONT_DISPLAY[m.font]) m.font = DEFAULTS.font;
    if (!LINE[m.line]) m.line = DEFAULTS.line;
    if (!AV_R[m.shape]) m.shape = DEFAULTS.shape;
    if (!['solid', 'outline'].includes(m.fill)) m.fill = DEFAULTS.fill;
    if (!BG_LIST.some(b => b.key === m.bg)) m.bg = DEFAULTS.bg;
    if (!['off', 'light', 'normal', 'strong'].includes(m.motion)) m.motion = DEFAULTS.motion;
    if (!['compact', 'normal', 'loose'].includes(m.density)) m.density = DEFAULTS.density;
    if (!['breath', 'static', 'off'].includes(m.ring)) m.ring = DEFAULTS.ring;
    const gb = Number(m.glassBlur);
    m.glassBlur = Number.isFinite(gb) ? Math.max(0, Math.min(16, gb)) : 12;
    const bgA = Number(m.bgAlpha);
    m.bgAlpha = Number.isFinite(bgA) ? Math.max(0, Math.min(100, bgA)) : 100;
    const sf = Number(m.surface);
    m.surface = Number.isFinite(sf) ? Math.max(60, Math.min(100, sf)) : 100;
    m.glass = m.glassBlur > 0;
    m.mist = m.mist !== false;
    m.glow = m.glow !== false;
    return m;
  } catch (e) { void e; return { ...DEFAULTS }; }
}
function saveSettings(s: AppearanceSettings): void {
  try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch (e) { void e; }
}

function injectVars(css: string, id = VAR_STYLE_ID): void {
  const doc = __doc || document;
  let el = doc.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    el = doc.createElement('style');
    el.id = id;
    (doc.head || doc.documentElement).appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;
}

export function applyAppearance(s: AppearanceSettings): void {
  /* 色彩浓度落在主色本身上：淡雅 0.74 / 标准 1 / 浓烈 1.28。
     全站 95% 的颜色由主色派生，所以调这一处 = 整站浓淡一起动。 */
  const satK = ({ pastel: 0.74, normal: 1, vivid: 1.28 } as Record<SatKey, number>)[s.sat] || 1;
  const a = saturate(normAccent(s.accent), satK);
  const a2 = s.accent2 === 'auto' ? shade(a, -0.18) : saturate(normAccent(s.accent2), satK);
  const aSoft = shade(a, 0.88);
  const aInk = shade(a, -0.46);
  const r = RADIUS[s.radius] || RADIUS.normal;
  const sh = SHADOW[s.shadow] || SHADOW.soft;
  const ln = LINE[s.line] || LINE.thin;
  const den = DENSITY[s.density] || DENSITY.normal;
  const dur = MOTION_DUR[s.motion] || MOTION_DUR.normal;
  const zoom = FONT_ZOOM[s.fontScale] || 1;
  const surfaceA = Math.max(0.6, Math.min(1, s.surface / 100));
  const glassOn = s.glassBlur > 0;
  const glassAlpha = glassOn ? Math.max(0.5, 0.95 - s.glassBlur * 0.022) : 0.98;

  /* 强调用法：实心 = 玫瑰底白字；描边 = 白底玫瑰字 + 玫瑰细线。
     这不是纯装饰 —— 描边模式下整站的重色块会减少一半，适合喜欢素净的人。 */
  const solid = s.fill !== 'outline';
  const btnBg = solid ? `linear-gradient(180deg, ${shade(a, 0.1)} 0%, ${a} 100%)` : '#ffffff';
  const btnFg = solid ? '#ffffff' : aInk;
  const btnBd = solid ? 'transparent' : shade(a, 0.5);
  const btnShadow = solid ? `0 4px 12px ${rgba(a, 0.28)}` : 'none';

  const isDark = s.bg === 'night';
  const surfHex = isDark ? '#241f2f' : '#ffffff';
  const surf2Hex = isDark ? '#2c263a' : '#fdfbfd';
  const surf3Hex = isDark ? '#352e45' : '#faf6f9';
  const darkDecls = isDark ? [
    '--pw-bg:#1c1824',
    '--pw-surface:#241f2f',
    '--pw-surface-2:#2c263a',
    '--pw-surface-3:#352e45',
    '--pw-line:#443958',
    '--pw-line-soft:#382f4a',
    '--pw-line-strong:#574870',
    '--pw-ink:#f2eaf6',
    '--pw-ink-2:#d8c8e2',
    '--pw-muted:#b7a3c4',
    '--pw-faint:#9b88aa',
    '--pw-accent-soft:#3a2846',
    '--pw-accent-ink:#ff9ec2',
    '--bg:#1c1824',
    '--bg2:#241f2f',
    '--bg3:#2c263a',
    '--bg4:#352e45',
    '--tx:#f2eaf6',
    '--tx1:#f2eaf6',
    '--tx2:#d8c8e2',
    '--tx3:#b7a3c4',
    '--bd:#443958',
    '--thw-card:#241f2f',
    '--thw-text-1:#f2eaf6',
    '--thw-text-3:#b7a3c4',
    `--th-glass-bg:${rgba('#241f2f', 0.92)}`,
  ] : [];

  const decls = [
    ...darkDecls,
    /* —— 主色：新（pw）+ 旧（pink）两套一起给 —— */
    `--pw-accent:${a}`,
    `--pw-accent-2:${a2}`,
    `--pw-accent-soft:${aSoft}`,
    `--pw-accent-ink:${aInk}`,
    `--pw-rose-50:${shade(a, 0.96)}`,
    `--pw-rose-100:${shade(a, 0.92)}`,
    `--pw-rose-200:${shade(a, 0.84)}`,
    `--pw-rose-300:${shade(a, 0.7)}`,
    `--pw-rose-400:${shade(a, 0.44)}`,
    `--pw-rose-500:${a}`,
    `--pw-rose-600:${a}`,
    `--pw-rose-700:${shade(a, -0.2)}`,
    `--pw-rose-800:${shade(a, -0.36)}`,
    `--pw-rose-900:${shade(a, -0.52)}`,
    `--pink:${a}`, `--pink2:${a2}`, `--pink3:${shade(a, 0.84)}`, `--pink4:${shade(a, 0.94)}`,
    `--accent-pink:${a}`,
    /* —— 圆角：面板 / 弹窗 / 卡片 / 按钮 / 输入 / 导航 六档 —— */
    `--pw-r-xs:${r.xs}px`, `--pw-r-sm:${r.sm}px`, `--pw-r-md:${r.md}px`,
    `--pw-r-lg:${r.lg}px`, `--pw-r-xl:${r.xl}px`,
    `--r:${r.xl}px`, `--rs:${r.lg}px`, `--rx:${r.md}px`, `--rl:${r.xl + 4}px`,
    `--ap-r-panel:${r.xl}px`,
    `--ap-r-modal:${r.lg}px`,
    `--ap-r-card:${r.md}px`,
    `--ap-r-btn:${r.xs + 1}px`,
    `--ap-r-input:${r.xs}px`,
    `--ap-r-chip:${r.xs}px`,
    `--ap-r-nav:${r.sm}px`,
    /* —— 阴影 —— */
    `--pw-sh-1:${sh.s1}`, `--pw-sh-2:${sh.s2}`, `--pw-sh-3:${sh.s3}`,
    `--sh-1:${sh.s1}`, `--sh-2:${sh.s2}`, `--sh-3:${sh.s3}`,
    `--ap-sh-1:${sh.s1}`, `--ap-sh-2:${sh.s2}`, `--ap-sh-3:${sh.s3}`,
    /* —— 字阶 / 行高 / 缩放 —— */
    `--pw-t-hero:${(26 * FONT_K[s.fontScale]).toFixed(1)}px`,
    `--pw-t-title:${(20 * FONT_K[s.fontScale]).toFixed(1)}px`,
    `--pw-t-lg:${(17 * FONT_K[s.fontScale]).toFixed(1)}px`,
    `--pw-t-md:${(14.5 * FONT_K[s.fontScale]).toFixed(1)}px`,
    `--pw-t-sm:${(13 * FONT_K[s.fontScale]).toFixed(1)}px`,
    `--pw-t-xs:${(11.5 * FONT_K[s.fontScale]).toFixed(1)}px`,
    `--pw-t-micro:${(10 * FONT_K[s.fontScale]).toFixed(1)}px`,
    `--pw-lh-base:${LH[s.lh] || '1.62'}`,
    `--pw-lh-tight:${Math.max(1.15, (parseFloat(LH[s.lh] || '1.62') - 0.28)).toFixed(2)}`,
    `--pw-lh-airy:${(parseFloat(LH[s.lh] || '1.62') + 0.2).toFixed(2)}`,
    `--pw-font-display:${FONT_DISPLAY[s.font]}`,
    `--ap-fs:${zoom}`,
    `--ap-lh:${LH[s.lh] || '1.62'}`,
    /* —— 密度 —— */
    `--card-pad:${den.card}`, `--card-gap:${den.gap}`, `--ap-pad-page:${den.page}`,
    /* —— 动效：写 --pw-dur-* 才真的动到（--ui-dur 全站只 3 处引用）—— */
    `--ui-dur:${dur.base}`, `--env-dur:${s.motion === 'off' ? '0s' : (25 - ({ off: 0, light: 8, normal: 5, strong: 1 }[s.motion] || 0)) + 's'}`,
    `--pw-dur-fast:${dur.fast}`, `--pw-dur-base:${dur.base}`, `--pw-dur-slow:${dur.slow}`,
    /* —— 玻璃 / 面板通透度 —— */
    `--glass:${rgba(surfHex, glassAlpha * surfaceA)}`,
    `--glass2:${rgba(surf2Hex, Math.min(1, glassAlpha * surfaceA + 0.04))}`,
    `--glass-blur:${glassOn ? s.glassBlur : 0}px`,
    `--ap-surf:${rgba(surfHex, surfaceA)}`,
    `--ap-surf-2:${rgba(surf2Hex, surfaceA)}`,
    `--ap-surf-3:${rgba(surf3Hex, surfaceA)}`,
    `--ap-glass-blur:${glassOn ? s.glassBlur : 0}px`,
    /* —— 描边 —— */
    `--ap-line-w:${ln.w}`,
    `--ap-line-c:${ln.c}`,
    /* —— 形状 —— */
    `--ap-av-r:${AV_R[s.shape] || '50%'}`,
    /* —— 强调用法 —— */
    `--ap-btn-bg:${btnBg}`,
    `--ap-btn-fg:${btnFg}`,
    `--ap-btn-bd:${btnBd}`,
    `--ap-btn-sh:${btnShadow}`,
    `--ap-tint:${rgba(a, solid ? 0.1 : 0.06)}`,
    `--ap-tint-2:${rgba(a, solid ? 0.16 : 0.1)}`,
    /* —— 签名流光 —— */
    `--pw-signature:${s.glow ? `linear-gradient(90deg, ${a2} 0%, ${shade('#a874f0', 0.1)} 48%, #5ad0ee 100%)` : 'linear-gradient(90deg, transparent 0%, transparent 100%)'}`,
    /* —— 底色渐变本体：仅传合法 <image> 层（纸感网格尺寸走独立 --ap-bg-size，避免 background-image IACVT） —— */
    `--ap-bg-img:${(BG_LIST.find(b => b.key === s.bg) || BG_LIST[0]).css}`,
    `--ap-bg-size:${(BG_LIST.find(b => b.key === s.bg) || BG_LIST[0]).size ? `auto, ${(BG_LIST.find(b => b.key === s.bg) || BG_LIST[0]).size}` : 'auto'}`,
    /* 背景浓度：0% → 铺满白纱（等于看不见底色）；100% → 原样 */
    `--ap-bg-veil:${((100 - s.bgAlpha) / 100).toFixed(2)}`,
  ];
  /* :root 是唯一能同时罩住主面板、全部一/二级弹窗、平板桌面、快照卡与注入台的层 */
  injectVars(`:root { ${decls.join(';')} }`);

  /* data-* 只留真正有 CSS 规则读的四个（其余已改走变量，写着只是冗余） */
  const doc = __doc || document;
  const root = doc.documentElement;
  root.setAttribute('data-motion', s.motion);
  root.setAttribute('data-glow', s.glow ? 'on' : 'off');
  root.setAttribute('data-mist', s.mist ? 'on' : 'off');
  root.setAttribute('data-ring', s.ring);
  root.setAttribute('data-bg', s.bg);
  root.setAttribute('data-sat', s.sat);
  /* 这四个只为让引擎层能写「仅某档才生效」的规则（如立体档才给卡片一点抬起）。
     值本身不参与样式计算，真正的数值都走 --ap-* 变量。 */
  root.setAttribute('data-shadow', s.shadow);
  root.setAttribute('data-radius', s.radius);
  root.setAttribute('data-density', s.density);
  root.setAttribute('data-line', s.line);
  root.setAttribute('data-fill', s.fill);
  root.setAttribute('data-shape', s.shape);
  if (isDark) root.setAttribute('data-th-dark', '1');
  else root.removeAttribute('data-th-dark');
  const w = gw() || doc.querySelector('.th-status-wrapper');
  if (w) {
    w.setAttribute('data-bg', s.bg);
    w.setAttribute('data-mist', s.mist ? 'on' : 'off');
    w.setAttribute('data-ring', s.ring);
    w.setAttribute('data-sat', s.sat);
  }
}

export function disposeAppearance(): void {
  const doc = __doc || document;
  try { doc.getElementById(VAR_STYLE_ID)?.remove(); } catch { /* ignore */ }
  const root = doc.documentElement;
  for (const attr of ['data-motion', 'data-glow', 'data-mist', 'data-ring', 'data-bg', 'data-sat', 'data-shadow', 'data-radius', 'data-density', 'data-line', 'data-fill', 'data-shape', 'data-th-dark']) {
    try { root.removeAttribute(attr); } catch { /* ignore */ }
  }
}

export function initAppearance(): void {
  applyAppearance(loadSettings());
}

/* ══ 面板渲染 ════════════════════════════════════════════════════════════ */
function seg(group: string, val: string, label: string, active: boolean, extra = ''): string {
  return `<button class="th-ap-seg${active ? ' on' : ''}" data-ap-${group}="${val}" type="button">${extra}${esc(label)}</button>`;
}
function accentSwatches(s: AppearanceSettings): string {
  const cur = normAccent(s.accent);
  const items = ACCENTS.map(c => {
    const on = normAccent(c.hex) === cur;
    return `<button class="th-ap-sw${on ? ' on' : ''}" data-ap-accent="${esc(c.hex)}" type="button" title="${esc(c.name)}" aria-label="${esc(c.name)}">
      <i style="background:${esc(c.hex)}"></i><em>${esc(c.name)}</em></button>`;
  }).join('');
  const isCustom = !ACCENTS.some(c => normAccent(c.hex) === cur);
  return `${items}
    <label class="th-ap-sw th-ap-sw-pick${isCustom ? ' on' : ''}" title="自定义颜色">
      <input type="color" data-ap-color value="${esc(cur)}">
      <i class="th-ap-sw-rainbow"></i><em>自定义</em>
    </label>`;
}
/** 辅助色：'auto' 一颗 + 14 色。点了就把 accent2 设成该色（自动派生交给「跟随」按钮）。 */
function accent2Row(s: AppearanceSettings): string {
  const auto = s.accent2 === 'auto';
  const cur = auto ? '' : normAccent(s.accent2);
  return `<button class="th-ap-sw th-ap-sw-auto${auto ? ' on' : ''}" data-ap-accent2="auto" type="button" title="跟随主色（自动派生深一档）">
      <i class="th-ap-sw-auto-ico"></i><em>跟随</em></button>`
    + ACCENTS.map(c => {
      const on = !auto && normAccent(c.hex) === cur;
      return `<button class="th-ap-sw th-ap-sw-mini${on ? ' on' : ''}" data-ap-accent2="${esc(c.hex)}" type="button" title="辅助色 ${esc(c.name)}" aria-label="${esc(c.name)}">
        <i style="background:${esc(c.hex)}"></i></button>`;
    }).join('');
}
function bgRow(s: AppearanceSettings): string {
  return BG_LIST.map(b => `<button class="th-ap-bg${s.bg === b.key ? ' on' : ''}" data-ap-bg="${b.key}" type="button">
    <span class="th-ap-bgthumb" style="background-image:${esc(b.css)}${b.size ? `;background-size:${b.size}` : ''}"></span><em>${esc(b.name)}</em></button>`).join('');
}
function presetRow(s: AppearanceSettings): string {
  const cur = normAccent(s.accent);
  return PRESETS.map(p => {
    const set = p.set;
    const a = normAccent(set.accent || cur);
    const bg = BG_LIST.find(b => b.key === (set.bg || s.bg)) || BG_LIST[0];
    const on = normAccent(set.accent || '') === cur && set.bg === s.bg;
    return `<button class="th-ap-preset${on ? ' on' : ''}" data-ap-preset="${p.key}" type="button">
      <span class="th-ap-pv" style="background-image:${esc(bg.css)}${bg.size ? `;background-size:${bg.size}` : ''}">
        <span class="th-ap-pv-bar" style="background:${esc(a)}"></span>
        <span class="th-ap-pv-card" style="border-radius:${(RADIUS[set.radius || s.radius] || RADIUS.normal).md}px">
          <span class="th-ap-pv-dot" style="background:${esc(a)}"></span>
          <span class="th-ap-pv-line"></span><span class="th-ap-pv-line short"></span>
        </span>
      </span>
      <b>${esc(p.name)}</b><em>${esc(p.hint)}</em>
    </button>`;
  }).join('');
}

/* 色相偏移：给「建议配色」用（rgb→hsl→rgb，不依赖 color-mix） */
function hueShift(hex: string, deg: number): string {
  const [r0, g0, b0] = hex2rgb(hex);
  const r = r0 / 255, g = g0 / 255, b = b0 / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, sat = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  h = (h + deg / 360 + 1) % 1;
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
  const p2 = 2 * l - q;
  const h2r = (tt: number) => {
    let t = tt;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p2 + (q - p2) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p2 + (q - p2) * (2 / 3 - t) * 6;
    return p2;
  };
  return rgb2hex(Math.round(h2r(h + 1 / 3) * 255), Math.round(h2r(h) * 255), Math.round(h2r(h - 1 / 3) * 255));
}

/* ── ① 实时预览舞台 ─────────────────────────────────────────────────────
   不只是色卡：迷你界面里有头像 / 气泡 / 标签 / 主按钮 / 一块卡片边界，
   把「圆角 / 阴影 / 描边 / 头像形状 / 强调用法 / 字号」六项一次演示清楚。 */
function stageHtml(s: AppearanceSettings): string {
  const a = normAccent(s.accent);
  const a2 = s.accent2 === 'auto' ? shade(a, -0.18) : normAccent(s.accent2);
  const bg = BG_LIST.find(b => b.key === s.bg) || BG_LIST[0];
  const r = RADIUS[s.radius] || RADIUS.normal;
  const sh = SHADOW[s.shadow] || SHADOW.soft;
  const fs = FONT_ZOOM[s.fontScale] || 1;
  const ln = LINE[s.line] || LINE.thin;
  const solid = s.fill !== 'outline';
  const avR = AV_R[s.shape] || '50%';
  const cardBg = `rgba(255,255,255,${Math.max(0.6, s.surface / 100).toFixed(2)})`;
  /* 背景浓度用「叠白纱」而不是 opacity —— opacity 会把里面的迷你卡片一起压暗，
     看起来像整块蒙了层雾；白纱只盖背景层，卡片仍然是自己的白色。 */
  const veil = ((100 - s.bgAlpha) / 100).toFixed(2);
  const stageBg = `linear-gradient(rgba(255,255,255,${veil}), rgba(255,255,255,${veil})), ${bg.css}`;
  return `<section class="th-ap-stage">
    <div class="th-ap-stage-head">
      <b>实时预览</b>
      <span>每一项改动都会立刻反映在这里</span>
      <em>${esc(bg.name)} · 圆角 ${r.md} · ${esc(SHADOW_NAME[s.shadow] || '柔和影')} · ${esc(FILL_NAME[s.fill] || '实心')}</em>
    </div>
    <div class="th-ap-stage-ui" style="background-image:${esc(stageBg)};background-size:${bg.size ? `auto, ${bg.size}` : 'auto'}">
      <div class="th-ap-stage-card" style="background:${cardBg};border-radius:${r.lg}px;box-shadow:${sh.s2};border-width:${ln.w};border-color:${ln.c}">
        <div class="th-ap-sc-top">
          <span class="th-ap-sc-av" style="background:${a};border-radius:${avR};font-size:${13 * fs}px">清</span>
          <span class="th-ap-sc-id"><b style="font-size:${13 * fs}px">清楸</b><small style="font-size:${10 * fs}px">亲密度 62 · 在线</small></span>
          <span class="th-ap-sc-bell" style="background:${a2};border-radius:${r.xs}px"></span>
        </div>
        <div class="th-ap-sc-msgs">
          <span class="th-ap-sc-b" style="border-radius:${r.md}px ${r.xs}px ${r.md}px ${r.md}px;font-size:${12 * fs}px;line-height:${LH[s.lh]}">今晚八点，老地方见。</span>
          <span class="th-ap-sc-b me" style="background:${solid ? a : '#fff'};color:${solid ? '#fff' : shade(a, -0.42)};border:1px solid ${solid ? 'transparent' : shade(a, 0.5)};border-radius:${r.xs}px ${r.md}px ${r.md}px ${r.md}px;font-size:${12 * fs}px;line-height:${LH[s.lh]}">好，我先到。</span>
        </div>
        <div class="th-ap-sc-foot">
          <span class="th-ap-sc-chip" style="border-radius:${Math.max(6, r.xs - 2)}px;font-size:${10.5 * fs}px">宜 出行</span>
          <span class="th-ap-sc-chip" style="border-radius:${Math.max(6, r.xs - 2)}px;font-size:${10.5 * fs}px">晴 24°</span>
          <span class="th-ap-sc-btn" style="background:${solid ? a : '#fff'};color:${solid ? '#fff' : shade(a, -0.42)};border:1px solid ${solid ? 'transparent' : shade(a, 0.5)};border-radius:${r.sm}px;font-size:${11.5 * fs}px">发消息</span>
        </div>
      </div>
    </div>
  </section>`;
}
const FILL_NAME: Record<string, string> = { solid: '实心', outline: '描边' };

/* ── ② 建议配色：由当前主色派生 4 个邻近色 ─────────────────────────────── */
function toneRow(s: AppearanceSettings): string {
  const cur = normAccent(s.accent);
  const tones = [
    { hex: hueShift(cur, 24), name: '邻近' },
    { hex: hueShift(cur, -24), name: '邻近' },
    { hex: hueShift(cur, 180), name: '互补' },
    { hex: shade(cur, 0.45), name: '淡一档' },
  ];
  return tones.map(t => `<button class="th-ap-tone" data-ap-accent="${esc(t.hex)}" type="button" title="${esc(t.name)} ${esc(t.hex)}">
    <i style="background:${esc(t.hex)}"></i><em>${esc(t.name)}</em></button>`).join('');
}

function slider(key: string, val: number, min: number, max: number, unit = ''): string {
  return `<div class="th-ap-slider">
    <input type="range" min="${min}" max="${max}" step="1" value="${val}" data-ap-slider="${key}" aria-label="${key}">
    <b>${val}${unit}</b></div>`;
}

function renderBody(s: AppearanceSettings): string {
  const r = RADIUS[s.radius] || RADIUS.normal;
  const wCfg = (() => { try { return getWorldConfig(); } catch { return { ballSkin: 'crystal', theme: 'candy', customWallpaper: '', snapDock: 'message' as SnapDockMode, fabBallVisible: false }; } })();
  const ballSkin = wCfg.ballSkin || 'crystal';
  const fabBallVisible = wCfg.fabBallVisible === true;
  const snapDock = normalizeSnapDock(wCfg.snapDock);
  const worldTheme = wCfg.theme || 'candy';
  const customWall = wCfg.customWallpaper || '';
  return `<div class="th-ap">
    ${stageHtml(s)}

    <section class="th-ap-sec">
      <div class="th-ap-h"><b>12 套现成主题</b><span>一键换掉配色 · 圆角 · 阴影 · 排版 · 形状</span></div>
      <div class="th-ap-presets">${presetRow(s)}</div>
    </section>

    <div class="th-ap-duo">
      <section class="th-ap-sec">
        <div class="th-ap-h"><b>高频项 · 主色与字号</b><span>最常用的两项直接调节</span></div>
        <div class="th-ap-sws">${accentSwatches(s)}</div>
        <div class="th-ap-line" style="margin-top:8px">
          <span class="th-ap-lab">界面字号</span>
          <div class="th-ap-segbar">
            ${seg('fontscale', 's', '小', s.fontScale === 's')}
            ${seg('fontscale', 'm', '标准', s.fontScale === 'm')}
            ${seg('fontscale', 'l', '大', s.fontScale === 'l')}
            ${seg('fontscale', 'xl', '特大', s.fontScale === 'xl')}
          </div>
        </div>
        <div class="th-ap-line">
          <span class="th-ap-lab">悬浮球皮肤<small>同步世界设置</small></span>
          <div class="th-ap-segbar">
            <button class="th-ap-seg${ballSkin === 'crystal' ? ' on' : ''}" data-ap-ballskin="crystal" type="button">清透</button>
            <button class="th-ap-seg${ballSkin === 'ink' ? ' on' : ''}" data-ap-ballskin="ink" type="button">夜色</button>
            <button class="th-ap-seg${ballSkin === 'glass' ? ' on' : ''}" data-ap-ballskin="glass" type="button">月白</button>
          </div>
        </div>
        <div class="th-ap-line" style="margin-top:6px">
          <span class="th-ap-lab">桌面悬浮球<small>默认隐藏，走正文尾栏</small></span>
          <div class="th-ap-segbar">
            <button class="th-ap-seg${!fabBallVisible ? ' on' : ''}" data-ap-fabball="0" type="button">隐藏（推荐）</button>
            <button class="th-ap-seg${fabBallVisible ? ' on' : ''}" data-ap-fabball="1" type="button">显示悬浮球</button>
          </div>
        </div>
        <div class="th-ap-line" style="margin-top:6px">
          <span class="th-ap-lab">速览卡位置<small>可与正文尾栏搭配</small></span>
          <div class="th-ap-segbar">
            <button class="th-ap-seg${snapDock === 'hover' ? ' on' : ''}" data-ap-snapdock="hover" type="button" title="${esc(SNAP_DOCK_INFO.hover.desc)}">悬浮球 Hover</button>
            <button class="th-ap-seg${snapDock === 'qr' ? ' on' : ''}" data-ap-snapdock="qr" type="button" title="${esc(SNAP_DOCK_INFO.qr.desc)}">QR 栏</button>
            <button class="th-ap-seg${snapDock === 'message' ? ' on' : ''}" data-ap-snapdock="message" type="button" title="${esc(SNAP_DOCK_INFO.message.desc)}">正文最后一楼</button>
          </div>
        </div>
      </section>

      <section class="th-ap-sec">
        <div class="th-ap-h"><b>高频项 · 底色与世界终端</b><span>主面板与世界平板统一管理</span></div>
        <div class="th-ap-bgs">${bgRow(s)}</div>
        <div class="th-ap-line" style="margin-top:8px">
          <span class="th-ap-lab">平板氛围<small>同步世界设置</small></span>
          <div class="th-ap-segbar">
            <button class="th-ap-seg${worldTheme === 'candy' ? ' on' : ''}" data-ap-wtheme="candy" type="button">糖果粉</button>
            <button class="th-ap-seg${worldTheme === 'lavender' ? ' on' : ''}" data-ap-wtheme="lavender" type="button">樱雾紫</button>
            <button class="th-ap-seg${worldTheme === 'jade' ? ' on' : ''}" data-ap-wtheme="jade" type="button">青瓷玉</button>
            <button class="th-ap-seg${worldTheme === 'dawn' ? ' on' : ''}" data-ap-wtheme="dawn" type="button">晨曦杏</button>
          </div>
        </div>
        <div class="th-ap-line" style="margin-top:6px;gap:6px">
          <span class="th-ap-lab">桌面壁纸<small>支持图片链接</small></span>
          <input type="text" class="th-edit-input th-ap-wall-inp" value="${esc(customWall)}" placeholder="https://… 留空使用默认" style="flex:1;min-width:0;font-size:12px">
          <button class="th-ap-seg" data-ap-wall-save type="button">应用</button>
          ${customWall ? '<button class="th-ap-seg" data-ap-wall-clear type="button">还原</button>' : ''}
        </div>
      </section>
    </div>

    <details class="th-ap-adv" style="margin-top:10px;border:1px solid var(--bd);border-radius:14px;padding:10px 14px;background:rgba(255,255,255,.55)">
      <summary style="cursor:pointer;font-weight:700;font-size:13px;color:var(--tx);user-select:none">高级微调（派生色 · 通透度 · 排版密度 · 圆角阴影 · 动效）</summary>
      <div class="th-ap-duo" style="margin-top:12px">
        <section class="th-ap-sec">
          <div class="th-ap-h"><b>色彩细节</b><span>派生色 · 辅助色 · 饱和度</span></div>
          <div class="th-ap-sug">
            <span class="th-ap-sug-lab">由当前色派生</span>
            <div class="th-ap-tones">${toneRow(s)}</div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">辅助色<small>次级强调 · 渐变的第二端</small></span>
            <div class="th-ap-a2">${accent2Row(s)}</div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">色彩浓度</span>
            <div class="th-ap-segbar">
              ${seg('sat', 'pastel', '淡雅', s.sat === 'pastel')}
              ${seg('sat', 'normal', '标准', s.sat === 'normal')}
              ${seg('sat', 'vivid', '浓烈', s.sat === 'vivid')}
            </div>
          </div>
        </section>

        <section class="th-ap-sec">
          <div class="th-ap-h"><b>层次与材质</b><span>背景浓度 · 通透度 · 玻璃模糊</span></div>
          <div class="th-ap-line">
            <span class="th-ap-lab">背景浓度</span>
            ${slider('bgAlpha', s.bgAlpha, 0, 100, '%')}
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">面板通透度<small>越小越能透出底色</small></span>
            ${slider('surface', s.surface, 60, 100, '%')}
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">玻璃强度</span>
            ${slider('glassBlur', s.glassBlur, 0, 16, '')}
          </div>
        </section>
      </div>

      <div class="th-ap-duo">
        <section class="th-ap-sec">
          <div class="th-ap-h"><b>版式</b><span>行高 · 密度 · 标题字 · 头像</span></div>
          <div class="th-ap-line">
            <span class="th-ap-lab">行高</span>
            <div class="th-ap-segbar">
              ${seg('lh', 'tight', '紧凑', s.lh === 'tight')}
              ${seg('lh', 'normal', '标准', s.lh === 'normal')}
              ${seg('lh', 'airy', '舒展', s.lh === 'airy')}
            </div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">卡片密度</span>
            <div class="th-ap-segbar">
              ${seg('density', 'compact', '紧凑', s.density === 'compact')}
              ${seg('density', 'normal', '标准', s.density === 'normal')}
              ${seg('density', 'loose', '宽松', s.density === 'loose')}
            </div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">标题字体</span>
            <div class="th-ap-segbar">
              ${seg('font', 'round', '团圆体', s.font === 'round')}
              ${seg('font', 'sans', '系统黑', s.font === 'sans')}
            </div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">头像形状</span>
            <div class="th-ap-segbar">
              ${seg('shape', 'circle', '圆', s.shape === 'circle', `<span class="th-ap-avs" style="border-radius:50%"></span>`)}
              ${seg('shape', 'squircle', '方糖', s.shape === 'squircle', `<span class="th-ap-avs" style="border-radius:34%"></span>`)}
              ${seg('shape', 'square', '方', s.shape === 'square', `<span class="th-ap-avs" style="border-radius:22%"></span>`)}
            </div>
          </div>
        </section>

        <section class="th-ap-sec">
          <div class="th-ap-h"><b>形态</b><span>圆角 · 阴影 · 描边 · 强调用法</span></div>
          <div class="th-ap-line">
            <span class="th-ap-lab">圆角</span>
            <div class="th-ap-segbar">
              ${seg('radius', 'sharp', '利', s.radius === 'sharp', `<span class="th-ap-rs" style="border-radius:3px"></span>`)}
              ${seg('radius', 'normal', '标准', s.radius === 'normal', `<span class="th-ap-rs" style="border-radius:6px"></span>`)}
              ${seg('radius', 'soft', '柔', s.radius === 'soft', `<span class="th-ap-rs" style="border-radius:9px"></span>`)}
              ${seg('radius', 'pill', '胶囊', s.radius === 'pill', `<span class="th-ap-rs" style="border-radius:14px"></span>`)}
            </div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">阴影</span>
            <div class="th-ap-segbar">
              ${seg('shadow', 'flat', '扁平', s.shadow === 'flat')}
              ${seg('shadow', 'soft', '柔和', s.shadow === 'soft')}
              ${seg('shadow', 'deep', '立体', s.shadow === 'deep')}
            </div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">描边<small>卡片与输入框的线</small></span>
            <div class="th-ap-segbar">
              ${seg('line', 'none', '无', s.line === 'none')}
              ${seg('line', 'thin', '细', s.line === 'thin')}
              ${seg('line', 'bold', '明显', s.line === 'bold')}
            </div>
          </div>
          <div class="th-ap-line">
            <span class="th-ap-lab">强调用法<small>实心按钮 / 描边按钮</small></span>
            <div class="th-ap-segbar">
              ${seg('fill', 'solid', '实心', s.fill === 'solid')}
              ${seg('fill', 'outline', '描边', s.fill === 'outline')}
            </div>
          </div>
          <div class="th-ap-demo">
            <span class="th-ap-demo-card" style="border-radius:${r.md}px;box-shadow:${(SHADOW[s.shadow] || SHADOW.soft).s1}">
              <i></i><b>圆角 ${r.md}</b><em>${esc(SHADOW_NAME[s.shadow] || '柔和影')}</em>
            </span>
            <span class="th-ap-demo-btn" style="border-radius:${r.sm}px">主按钮</span>
            <span class="th-ap-demo-chip" style="border-radius:${r.xs}px">标签</span>
          </div>
        </section>
      </div>

      <section class="th-ap-sec">
        <div class="th-ap-h"><b>质感与动效</b><span>想安静就把它们全关掉</span></div>
        <div class="th-ap-line">
          <span class="th-ap-lab">动效</span>
          <div class="th-ap-segbar">
            ${seg('motion', 'off', '关', s.motion === 'off')}
            ${seg('motion', 'light', '轻', s.motion === 'light')}
            ${seg('motion', 'normal', '标准', s.motion === 'normal')}
            ${seg('motion', 'strong', '强', s.motion === 'strong')}
          </div>
        </div>
        <div class="th-ap-toggles">
          ${toggle('mist', '流光薄雾', '背景那层缓慢流动的光', s.mist)}
          ${toggle('glow', '签名流光', '顶栏与标题的细线', s.glow)}
          <div class="th-ap-trow">
            <span class="th-ap-tlab">头像光环<small>呼吸 / 静态 / 关</small></span>
            <div class="th-ap-segbar th-ap-segbar-sm">
              ${seg('ring', 'breath', '呼吸', s.ring === 'breath')}
              ${seg('ring', 'static', '静态', s.ring === 'static')}
              ${seg('ring', 'off', '关', s.ring === 'off')}
            </div>
          </div>
        </div>
      </section>
    </details>

    <div class="th-ap-foot">
      <span class="th-ap-note">改动实时生效并自动保存。想回到最初，点「恢复默认」。</span>
      <button class="th-btn-sm th-ap-random" type="button">换一套</button>
      <button class="th-btn-sm th-ap-reset" type="button">恢复默认</button>
    </div>
  </div>`;
}

function toggle(key: 'mist' | 'glow', label: string, hint: string, on: boolean): string {
  return `<div class="th-ap-trow">
    <span class="th-ap-tlab">${esc(label)}<small>${esc(hint)}</small></span>
    <label class="th-ap-switch"><input type="checkbox" data-ap-toggle="${key}" ${on ? 'checked' : ''}><span class="th-ap-switch-track"><span class="th-ap-switch-thumb"></span></span></label>
  </div>`;
}

/* ══ 交互 ════════════════════════════════════════════════════════════════ */
let _apState: AppearanceSettings = { ...DEFAULTS };

export function openAppearanceSettings(): void {
  _apState = loadSettings();
  openModal2(`<i class="fa-solid fa-palette"></i> 外观`, renderBody(_apState), { reset: true, revive: openAppearanceSettings, nav: centerNav('appearance') });
  bindAppearance();
}

function repaint(s: AppearanceSettings): void {
  const body = qs<HTMLElement>('.th-modal-body-2');
  if (!body) return;
  const advOpen = Boolean(body.querySelector<HTMLDetailsElement>('.th-ap-adv')?.open);
  const prevScroll = body.scrollTop;
  body.innerHTML = renderBody(s);
  if (advOpen) {
    const adv = body.querySelector<HTMLDetailsElement>('.th-ap-adv');
    if (adv) adv.open = true;
  }
  body.scrollTop = prevScroll;
}
function commit(s: AppearanceSettings, needRepaint = false): void {
  applyAppearance(s);
  saveSettings(s);
  if (needRepaint) repaint(s);
}

function bindAppearance(): void {
  const body = qs<HTMLElement>('.th-modal-body-2');
  if (!body || body.dataset.apBound === '1') return;
  body.dataset.apBound = '1';

  body.addEventListener('click', ev => {
    const t = ev.target as HTMLElement;
    if (!t || !t.closest('.th-ap')) return;
    const s = _apState;

    const accent = t.closest('[data-ap-accent]') as HTMLElement | null;
    if (accent) {
      s.accent = normAccent(accent.getAttribute('data-ap-accent') || '');
      commit(s, true);
      return;
    }
    const a2 = t.closest('[data-ap-accent2]') as HTMLElement | null;
    if (a2) {
      const v = a2.getAttribute('data-ap-accent2') || 'auto';
      s.accent2 = v === 'auto' ? 'auto' : normAccent(v);
      commit(s, true);
      return;
    }
    const ballBtn = t.closest('[data-ap-ballskin]') as HTMLElement | null;
    if (ballBtn) {
      const v = (ballBtn.getAttribute('data-ap-ballskin') || 'crystal') as 'crystal' | 'ink' | 'glass';
      try {
        saveWorldConfig({ ballSkin: v });
        window.dispatchEvent(new CustomEvent('th-appearance-change'));
      } catch (e) { void e; }
      const bar = ballBtn.parentElement;
      if (bar) bar.querySelectorAll('[data-ap-ballskin]').forEach(b => b.classList.toggle('on', b === ballBtn));
      return;
    }
    const fabBtn = t.closest('[data-ap-fabball]') as HTMLElement | null;
    if (fabBtn) {
      const show = fabBtn.getAttribute('data-ap-fabball') === '1';
      try {
        saveWorldConfig({ fabBallVisible: show });
        window.dispatchEvent(new CustomEvent('th-appearance-change'));
        (window as any).toastr?.info?.(show ? '已显示桌面悬浮球' : '已隐藏桌面悬浮球');
      } catch (e) { void e; }
      const bar = fabBtn.parentElement;
      if (bar) bar.querySelectorAll('[data-ap-fabball]').forEach(b => b.classList.toggle('on', b === fabBtn));
      return;
    }
    const dockBtn = t.closest('[data-ap-snapdock]') as HTMLElement | null;
    if (dockBtn) {
      const v = normalizeSnapDock(dockBtn.getAttribute('data-ap-snapdock'));
      try {
        saveWorldConfig({ snapDock: v });
        window.dispatchEvent(new CustomEvent('th-appearance-change'));
        (window as any).toastr?.info?.(SNAP_DOCK_INFO[v].toast);
      } catch (e) { void e; }
      const bar = dockBtn.parentElement;
      if (bar) bar.querySelectorAll('[data-ap-snapdock]').forEach(b => b.classList.toggle('on', b === dockBtn));
      return;
    }
    const wThemeBtn = t.closest('[data-ap-wtheme]') as HTMLElement | null;
    if (wThemeBtn) {
      const v = (wThemeBtn.getAttribute('data-ap-wtheme') || 'candy') as 'candy' | 'lavender' | 'jade' | 'dawn';
      try {
        saveWorldConfig({ theme: v });
        const phone = __doc.querySelector('.th-phone') as HTMLElement | null;
        if (phone) { phone.className = phone.className.replace(/\s*th-wtheme-\S+/g, '').trim() + ` th-wtheme-${v}`; }
        window.dispatchEvent(new CustomEvent('th-appearance-change'));
      } catch (e) { void e; }
      const bar = wThemeBtn.parentElement;
      if (bar) bar.querySelectorAll('[data-ap-wtheme]').forEach(b => b.classList.toggle('on', b === wThemeBtn));
      return;
    }
    if (t.closest('[data-ap-wall-save]')) {
      const inp = body.querySelector('.th-ap-wall-inp') as HTMLInputElement | null;
      const val = (inp?.value || '').trim();
      try {
        saveWorldConfig({ customWallpaper: val });
        window.dispatchEvent(new CustomEvent('th-appearance-change'));
        (window as any).toastr?.success?.(val ? '已更新世界桌面壁纸' : '已还原默认桌面壁纸');
      } catch (e) { void e; }
      repaint(s);
      return;
    }
    if (t.closest('[data-ap-wall-clear]')) {
      try {
        saveWorldConfig({ customWallpaper: '' });
        window.dispatchEvent(new CustomEvent('th-appearance-change'));
        (window as any).toastr?.success?.('已还原默认桌面壁纸');
      } catch (e) { void e; }
      repaint(s);
      return;
    }
    const bg = t.closest('[data-ap-bg]') as HTMLElement | null;
    if (bg) {
      s.bg = (bg.getAttribute('data-ap-bg') || 'dream') as BgKey;
      commit(s, true);
      return;
    }
    const preset = t.closest('[data-ap-preset]') as HTMLElement | null;
    if (preset) {
      const p = PRESETS.find(x => x.key === preset.getAttribute('data-ap-preset'));
      if (p) {
        Object.assign(s, DEFAULTS, p.set);
        s.accent = normAccent(s.accent);
        s.glass = s.glassBlur > 0;
        commit(s, true);
      }
      return;
    }
    /* 分组按钮：字串型字段（radius/shadow/line/fill/shape/sat/lh/density/font/motion/ring/fontscale） */
    const groups: [string, keyof AppearanceSettings][] = [
      ['sat', 'sat'], ['fontscale', 'fontScale'], ['lh', 'lh'], ['density', 'density'],
      ['font', 'font'], ['radius', 'radius'], ['shadow', 'shadow'], ['line', 'line'],
      ['fill', 'fill'], ['shape', 'shape'], ['motion', 'motion'], ['ring', 'ring'],
    ];
    for (const [attr, field] of groups) {
      const btn = t.closest(`[data-ap-${attr}]`) as HTMLElement | null;
      if (btn) {
        const v = btn.getAttribute(`data-ap-${attr}`);
        if (v) {
          (s as unknown as Record<string, string>)[field] = v;
          commit(s, false);
          const bar = btn.parentElement;
          if (bar) bar.querySelectorAll(`[data-ap-${attr}]`).forEach(b => b.classList.toggle('on', b === btn));
          /* 形态/版式类改动要重画舞台与示例（圆角、阴影、描边、头像、强调用法、字号、行高、通透度） */
          if (['radius', 'shadow', 'line', 'fill', 'shape', 'fontScale', 'lh', 'sat'].includes(String(field))) repaint(s);
        }
        return;
      }
    }
    if (t.closest('.th-ap-reset')) {
      Object.assign(s, DEFAULTS);
      commit(s, true);
      try { (window as any).toastr?.success?.('换回最初的样子啦'); } catch (e) { void e; }
      return;
    }
    if (t.closest('.th-ap-random')) {
      const others = PRESETS.filter(p => !(normAccent(p.set.accent || '') === normAccent(s.accent) && p.set.bg === s.bg));
      const pick = others[Math.floor(Math.random() * others.length)] || PRESETS[0];
      Object.assign(s, DEFAULTS, pick.set);
      s.accent = normAccent(s.accent);
      s.glass = s.glassBlur > 0;
      commit(s, true);
      return;
    }
  });

  let apApplyRaf = 0;
  let apSaveTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleLiveAppearance = () => {
    if (!apApplyRaf) {
      apApplyRaf = window.requestAnimationFrame(() => {
        apApplyRaf = 0;
        applyAppearance(_apState);
      });
    }
    if (apSaveTimer) clearTimeout(apSaveTimer);
    apSaveTimer = setTimeout(() => {
      apSaveTimer = null;
      saveSettings(_apState);
    }, 180);
  };
  const flushAppearanceSave = () => {
    if (apSaveTimer) { clearTimeout(apSaveTimer); apSaveTimer = null; }
    applyAppearance(_apState);
    saveSettings(_apState);
  };

  /* 滑块：三个都是「拖动即时生效 + 只更新数字标签」，不整块重绘（避免拖动中被重绘打断） */
  body.addEventListener('input', ev => {
    const t = ev.target as HTMLElement;
    if (!t || !t.closest('.th-ap')) return;
    const s = _apState;
    if (t.matches('[data-ap-slider]')) {
      const key = t.getAttribute('data-ap-slider') || '';
      const v = Number((t as HTMLInputElement).value);
      if (!Number.isFinite(v)) return;
      if (key === 'glassBlur') { s.glassBlur = Math.max(0, Math.min(16, v)); s.glass = s.glassBlur > 0; }
      else if (key === 'surface') s.surface = Math.max(60, Math.min(100, v));
      else if (key === 'bgAlpha') s.bgAlpha = Math.max(0, Math.min(100, v));
      else return;
      const lab = t.parentElement?.querySelector('b');
      if (lab) lab.textContent = key === 'glassBlur' ? String(v) : `${v}%`;
      scheduleLiveAppearance();
      return;
    }
    if (t.matches('[data-ap-color]')) {
      s.accent = normAccent((t as HTMLInputElement).value);
      scheduleLiveAppearance();
      qsa('[data-ap-accent]').forEach(b => b.classList.remove('on'));
      qsa('.th-ap-sw-pick').forEach(b => b.classList.add('on'));
      return;
    }
  });
  body.addEventListener('change', ev => {
    const t = ev.target as HTMLElement;
    if (!t || !t.closest('.th-ap')) return;
    const s = _apState;
    if (t.matches('[data-ap-toggle]')) {
      const k = t.getAttribute('data-ap-toggle');
      if (k === 'mist') s.mist = (t as HTMLInputElement).checked;
      if (k === 'glow') s.glow = (t as HTMLInputElement).checked;
      flushAppearanceSave();
    }
    if (t.matches('[data-ap-slider]') || t.matches('[data-ap-color]')) {
      flushAppearanceSave();
      /* 松手后重画一次舞台，颜色/透明度同步到位 */
      repaint(s);
    }
  });
}

// 登记到设置中心导航
registerCenterPage('appearance', openAppearanceSettings);

/** 供其它模块读取当前强调色（比如生成占位图时对齐主题） */
export function currentAccent(): string {
  return normAccent(_apState.accent || loadSettings().accent);
}

// ============================================================================
// settings-panels-ui.ts — 统一设置：主题外观面板与实时换肤逻辑（从 settings-app.ts 拆出）
// ============================================================================
import { esc, escAttr, qs2, safeCssUrl } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import { getWorldConfig } from '../../lib/world/world-store';

export const SHELL_THEMES = [
  { id: 'candy', name: '糖果粉', desc: '默认甜美粉白瓷', sw: 'linear-gradient(135deg,#fb7185,#f9a8d4)' },
  { id: 'lavender', name: '樱雾紫', desc: '柔雾粉紫白瓷', sw: 'linear-gradient(135deg,#f472b6,#c084fc)' },
  { id: 'jade', name: '青瓷玉', desc: '清雅薄荷青瓷', sw: 'linear-gradient(135deg,#34d399,#6ee7b7)' },
  { id: 'dawn', name: '晨曦杏', desc: '暖润杏粉晨光', sw: 'linear-gradient(135deg,#fbbf24,#fda4af)' },
];

export const BALL_SKINS = [
  { id: 'crystal', name: '清透', desc: '原色 · 浅蓝发', sw: 'radial-gradient(circle at 38% 30%,#bfdcf0,#8fc2e0)' },
  { id: 'ink', name: '夜色', desc: '压暗 · 深蓝发', sw: 'radial-gradient(circle at 38% 30%,#7d9cbb,#4d6f92)' },
  { id: 'glass', name: '月白', desc: '提亮 · 淡彩', sw: 'radial-gradient(circle at 38% 30%,#e3eff8,#c3dcec)' },
];

const SECT_LABEL = 'font-size:13px;font-weight:800;color:var(--tx);margin:16px 2px 2px;display:flex;align-items:center;gap:6px;';

export function themePanel(): string {
  const cfg = getWorldConfig();
  const cur = cfg.theme;
  const curSkin = cfg.ballSkin;
  const curWall = cfg.customWallpaper || '';
  const card = (list: { id: string; name: string; desc: string; sw: string }[], sel: string, attr: string) =>
    `<div class="thw-set-themes">${list.map(t => `<button class="thw-set-theme${sel === t.id ? ' on' : ''}" ${attr}="${t.id}" type="button">
      <span class="thw-set-theme-sw" style="background:${t.sw}"></span>
      <span class="thw-set-theme-name">${esc(t.name)}</span><span class="thw-set-theme-desc">${esc(t.desc)}</span>
      ${sel === t.id ? `<span class="thw-set-theme-on">${iconHtml('fa-circle-check')}</span>` : ''}
    </button>`).join('')}</div>`;
  return `<div class="thw-content thw-set-content">
    <div class="thw-topbar">
      <span class="thw-eyebrow">${iconHtml('fa-palette')} 主题外观</span>
      <button class="thw-btn thw-btn-mini" data-set-main-jump="appearance" type="button">${iconHtml('fa-sliders')} 全局色板与字体</button>
    </div>
    <div class="thw-content-pad thw-view-in">
      <div style="${SECT_LABEL}margin-top:2px;">${iconHtml('fa-tablet-screen-button')} 平板氛围主题</div>
      <div class="thw-set-hint">${iconHtml('fa-circle-info')} 粉白瓷四档氛围；全局色板、圆角、字号与团圆体请在右上角「全局色板与字体」调节。</div>
      ${card(SHELL_THEMES, cur, 'data-set-theme')}
      <div style="${SECT_LABEL}">${iconHtml('fa-image')} 自定义桌面壁纸（可选）</div>
      <div class="thw-sec" style="margin-top:6px">
        <div class="thw-set-hint">支持图片 URL 或单张本地图片（建议 ≤ 1 MB），直接替换世界桌面背景；留空使用默认壁纸。</div>
        <div class="thw-set-ct-uprow">
          <input type="text" class="thw-input thw-set-wall-url" value="${escAttr(curWall)}" placeholder="https://… 或上传本地图片">
          <button class="thw-btn thw-btn-mini" data-set-wall-upload type="button">${iconHtml('fa-image')} 上传</button>
          <button class="thw-btn-primary thw-btn-mini" data-set-wall-save type="button">${iconHtml('fa-check')} 应用</button>
          ${curWall ? `<button class="thw-btn thw-btn-mini" data-set-wall-reset type="button">恢复默认</button>` : ''}
        </div>
      </div>
      <div style="${SECT_LABEL}">${iconHtml('fa-circle-dot')} 桌面悬浮球皮肤</div>
      <div class="thw-set-hint">${iconHtml('fa-circle-info')} 桌面悬浮球的外观；悬停球体滑出「世界」与「注入台」入口。</div>
      ${card(BALL_SKINS, curSkin, 'data-set-ballskin')}
    </div>
  </div>`;
}

/** 换肤后实时作用于当前打开的外壳 + 通知悬浮球（Shell.vue 监听同名事件换皮肤） */
export function applyAppearanceLive(): void {
  const cfg = getWorldConfig();
  const phone = qs2<HTMLElement>('.th-phone');
  if (phone) {
    phone.className = phone.className.replace(/\s*th-wtheme-\S+/g, '').trim();
    phone.classList.add(`th-wtheme-${cfg.theme}`);
    const wall = cfg.customWallpaper || '';
    const cleanedWall = safeCssUrl(wall);
    const safeWall = cleanedWall && /^(?:https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(cleanedWall) ? cleanedWall : '';
    phone.classList.toggle('has-custom-wall', !!safeWall);
    if (safeWall) phone.style.setProperty('--th-custom-wall', `url('${safeWall}')`);
    else phone.style.removeProperty('--th-custom-wall');
  }
  const ov = qs2<HTMLElement>('.th-modal-overlay-2');
  if (ov) ov.setAttribute('data-wtheme', cfg.theme);
  try { window.dispatchEvent(new CustomEvent('th-appearance-change')); } catch (e) { void e; }
}

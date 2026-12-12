// ============================================================================
// wechat-appearance.ts — 微信外观自定义样式安全注入（严格限定在 .thw-wx-app 作用域）
// ============================================================================
import { safeCssUrl } from '../../lib/dom-utils';
import { worldRuntime } from '../../lib/runtime-scope';
import { getWxSettings } from '../../lib/world/wechat-store';

const WX_SCOPE_PREFIX = '.thw-wx-app';

function getHostDocument(): Document {
  try {
    if (window.parent && window.parent !== window && window.parent.document) return window.parent.document;
  } catch { /* ignore */ }
  return document;
}

/** 清理单个 CSS 选择器列表，强制将每条选择器收束到 .thw-wx-app 下，绝不污染宿主酒馆 DOM */
function scopeSelectorList(selRaw: string): string {
  const parts = selRaw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (!parts.length) return '';
  return parts
    .map(sel => {
      // 严禁利用根兄弟选择器（.thw-wx-app ~ ... / .thw-wx-app + ...）或伪前缀类名（.thw-wx-app-xxx）逃逸作用域
      if (/^\.thw-wx-app\s*[~+]/.test(sel)) return '';
      if (/^\.thw-wx-app(?=$|[\s.:#[>])/.test(sel)) return sel;
      if (/^(html|body|:root)\b/i.test(sel)) {
        return sel.replace(/^(html|body|:root)/i, WX_SCOPE_PREFIX);
      }
      return `${WX_SCOPE_PREFIX} ${sel}`;
    })
    .filter(Boolean)
    .join(', ');
}

/** 清洗声明体：移除危险函数/协议与外链 url(...)（聊天背景请走专用 chatBg 字段） */
function sanitizeDeclarations(declRaw: string): string {
  return declRaw
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/-moz-binding\s*:[^;]*(;|$)/gi, '')
    .replace(/behavior\s*:[^;]*(;|$)/gi, '')
    .replace(/url\s*\(\s*(['"]?)(.*?)\1\s*\)/gi, (_m, _q, inner) => {
      const cleaned = safeCssUrl(inner);
      return cleaned && /^data:image\/(?!svg\+xml)[a-z0-9.+-]+;base64,/i.test(cleaned)
        ? `url('${cleaned}')`
        : 'none';
    });
}

/** 将玩家自定义 bubbleCss 安全裁剪并限定在 .thw-wx-app 作用域内 */
export function sanitizeScopedWxCss(raw: string): string {
  let src = String(raw || '').slice(0, 16_000);
  if (!src.trim()) return '';
  src = src
    .replace(/<\/style/gi, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@(?:import|charset|namespace)\b[^;]*;?/gi, '');

  const out: string[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    while (i < n && /\s/.test(src[i])) i++;
    if (i >= n) break;
    const braceStart = src.indexOf('{', i);
    if (braceStart < 0) break;
    const header = src.slice(i, braceStart).trim();
    // 找匹配的右花括号
    let depth = 1;
    let j = braceStart + 1;
    while (j < n && depth > 0) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
      j++;
    }
    const endIdx = depth === 0 ? Math.max(braceStart + 1, j - 1) : j;
    const body = src.slice(braceStart + 1, endIdx);
    i = j;
    if (!header) continue;
    if (header.startsWith('@')) {
      if (/^@keyframes\b/i.test(header)) {
        out.push(`${header}{${sanitizeDeclarations(body)}}`);
      } else if (/^@media\b/i.test(header)) {
        const innerScoped = sanitizeScopedWxCss(body);
        if (innerScoped) out.push(`${header}{${innerScoped}}`);
      }
      continue;
    }
    const scopedSel = scopeSelectorList(header);
    const safeBody = sanitizeDeclarations(body).trim();
    if (scopedSel && safeBody) out.push(`${scopedSel}{${safeBody}}`);
  }
  return out.join('\n');
}

export function applyWxAppearance(): void {
  try {
    const s = getWxSettings();
    const doc = getHostDocument();
    let el = doc.getElementById('th-wx-appearance') as HTMLStyleElement | null;
    if (!el) {
      el = doc.createElement('style');
      el.id = 'th-wx-appearance';
      doc.head?.appendChild(el);
      worldRuntime.host.addCleanup(() => { try { doc.getElementById('th-wx-appearance')?.remove(); } catch { /* ignore */ } });
    }
    const safeBg = safeCssUrl(s.chatBg || '');
    const bg = safeBg ? `.thw-wx-app .thw-wx-msgs{background-image:url('${safeBg}');background-size:cover;background-position:center;}` : '';
    const safeCustomCss = sanitizeScopedWxCss(s.bubbleCss || '');
    el.textContent = bg + (safeCustomCss ? '\n' + safeCustomCss : '');
  } catch (e) { void e; }
}

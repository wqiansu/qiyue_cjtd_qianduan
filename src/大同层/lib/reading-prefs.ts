/**
 * 大同层 · 阅读排版与视觉体验偏好（持久化 + 零侵入 CSS 变量驱动）
 */

import { getRoot } from './v1-bridge';

export type ChatFontPreset = 'sans' | 'serif' | 'kai';
export type ChatColumnWidth = 680 | 780 | 920;

export interface ReadingPrefs {
  columnWidth: ChatColumnWidth;
  fontSize: number;
  lineHeight: number;
  fontPreset: ChatFontPreset;
  highlightQuote: boolean;
  highlightEm: boolean;
  reducedMotion: boolean;
}

const LS_KEY = 'dtc_reading_prefs_v1';

export const DEFAULT_READING_PREFS: ReadingPrefs = {
  columnWidth: 780,
  fontSize: 15.5,
  lineHeight: 1.98,
  fontPreset: 'sans',
  highlightQuote: true,
  highlightEm: true,
  reducedMotion: false,
};

function getStorage(): Storage | null {
  try {
    return (getRoot() as any)?.localStorage || window.parent?.localStorage || window.localStorage || null;
  } catch {
    return null;
  }
}

export function loadReadingPrefs(): ReadingPrefs {
  try {
    const raw = getStorage()?.getItem(LS_KEY);
    if (!raw) return { ...DEFAULT_READING_PREFS };
    const parsed = JSON.parse(raw);
    const col = parsed?.columnWidth === 680 || parsed?.columnWidth === 920 ? parsed.columnWidth : 780;
    const fontPreset: ChatFontPreset =
      parsed?.fontPreset === 'serif' || parsed?.fontPreset === 'kai' ? parsed.fontPreset : 'sans';
    const fontSize = Math.min(19, Math.max(14, Number(parsed?.fontSize) || 15.5));
    const lineHeight = Math.min(2.2, Math.max(1.7, Number(parsed?.lineHeight) || 1.98));
    return {
      columnWidth: col,
      fontSize: Math.round(fontSize * 2) / 2,
      lineHeight: Math.round(lineHeight * 100) / 100,
      fontPreset,
      highlightQuote: parsed?.highlightQuote !== false,
      highlightEm: parsed?.highlightEm !== false,
      reducedMotion: !!parsed?.reducedMotion,
    };
  } catch {
    return { ...DEFAULT_READING_PREFS };
  }
}

export function saveReadingPrefs(prefs: ReadingPrefs): void {
  try {
    getStorage()?.setItem(LS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

function resolveFontStack(preset: ChatFontPreset): string {
  if (preset === 'serif') return 'var(--dtc-font-serif)';
  if (preset === 'kai') return 'var(--dtc-font-kai)';
  return 'var(--dtc-font-body)';
}

export function applyReadingPrefs(doc: Document, prefs: ReadingPrefs): void {
  const html = doc.documentElement;
  html.style.setProperty('--dtc-chat-max-w', `${prefs.columnWidth}px`);
  html.style.setProperty('--dtc-chat-font-size', `${prefs.fontSize}px`);
  html.style.setProperty('--dtc-chat-line-height', String(prefs.lineHeight));
  html.style.setProperty('--dtc-chat-font-family', resolveFontStack(prefs.fontPreset));
  html.setAttribute('data-dtc-hl-q', prefs.highlightQuote ? '1' : '0');
  html.setAttribute('data-dtc-hl-em', prefs.highlightEm ? '1' : '0');
  if (prefs.reducedMotion) html.setAttribute('data-dtc-reduced-motion', '1');
  else html.removeAttribute('data-dtc-reduced-motion');
}

export function clearReadingPrefsFromDoc(doc: Document): void {
  const html = doc.documentElement;
  html.style.removeProperty('--dtc-chat-max-w');
  html.style.removeProperty('--dtc-chat-font-size');
  html.style.removeProperty('--dtc-chat-line-height');
  html.style.removeProperty('--dtc-chat-font-family');
  html.removeAttribute('data-dtc-hl-q');
  html.removeAttribute('data-dtc-hl-em');
  html.removeAttribute('data-dtc-reduced-motion');
}

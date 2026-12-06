// ============================================================================
// theater-renderer.ts — 小剧场纯净文学/特殊文体渲染器、社区粘贴标准化、精装排版清洗与 Markdown 战报导出
//
// 安全纪律：
//   1. 所有模型输出与用户输入均先经 esc() 转义，绝不直接拼 raw HTML；
//   2. 轻量支持段落呼吸、场景分割线、引文/信件框、粗斜体、~~划掉的潜意识~~ 与 PS:/PPS: 反转注脚；
//   3. 可选「一键精装排版」严格白名单 5 个受限语义 class（th-thr-prose/break/inset/aside/emph），
//      禁止 style/script/on* 事件属性，校验不通过自动无损回退纯净文本渲染。
// ============================================================================
import { esc } from '../dom-utils';
import { stripThinkTags } from '../json-envelope';
import type { Play } from './theater-store';
import type { TheaterCarrier } from './theater-presets';

function renderInline(raw: string): string {
  let s = esc(raw);
  // ~~划掉的潜意识~~
  s = s.replace(/~~([^~\n]{1,160})~~/g, '<del class="th-thr-strike">$1</del>');
  // **加粗**
  s = s.replace(/\*\*([^*\n]{1,120})\*\*/g, '<strong>$1</strong>');
  // *斜体/轻声*
  s = s.replace(/(^|[^*])\*([^*\n]{1,120})\*(?!\*)/g, '$1<em>$2</em>');
  return s;
}

/** 把纯中文番外/特殊文体渲染为安全、有呼吸感的 HTML 片段 */
export function renderProseHtml(rawText: string, carrier: TheaterCarrier = 'prose'): string {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return '';
  const blocks = text.split(/\n{2,}/);
  const out: string[] = [];

  for (const rawBlock of blocks) {
    const block = rawBlock.trim();
    if (!block) continue;

    // 场景分隔线 *** / --- / ———
    if (/^(?:\*{3,}|-{3,}|—{2,}|={3,})$/.test(block)) {
      out.push('<hr class="th-thr-break" />');
      continue;
    }

    // 标题行（日记日期 / 论坛标题 / 档案编号）
    if (/^#{1,3}\s+/.test(block)) {
      const lines = block.split('\n');
      const head = lines[0].replace(/^#{1,3}\s+/, '').trim();
      out.push(`<h4 class="th-thr-subhead">${renderInline(head)}</h4>`);
      if (lines.length > 1) {
        out.push(`<p class="th-thr-p">${lines.slice(1).map(renderInline).join('<br>')}</p>`);
      }
      continue;
    }

    // 引用块 / 阅读体原文 / 信件摘录（以 > 开头）
    const lines = block.split('\n');
    if (lines.every(l => /^\s*>/.test(l))) {
      const inner = lines.map(l => renderInline(l.replace(/^\s*>\s?/, ''))).join('<br>');
      out.push(`<blockquote class="th-thr-inset">${inner}</blockquote>`);
      continue;
    }

    // PS: / PPS: / P.S. 反转注脚
    if (/^(?:P{1,3}\.?S\.?[:：]|附注[:：]|备注[:：])/i.test(block)) {
      out.push(`<div class="th-thr-ps">${lines.map(renderInline).join('<br>')}</div>`);
      continue;
    }

    // 群聊体：按行渲染发言人气泡
    if (carrier === 'groupchat' && lines.length >= 2 && lines.some(l => /^[^：:\n]{1,20}[：:]\s*\S/.test(l))) {
      const chatHtml = lines.map(l => {
        const t = l.trim();
        if (!t) return '';
        if (/^[【[]系统/.test(t) || /撤回了一条消息/.test(t)) {
          return `<div class="th-thr-gc-sys">${renderInline(t)}</div>`;
        }
        const m = t.match(/^([^：:\n]{1,22})[：:]\s*(.+)$/);
        if (m) {
          return `<div class="th-thr-gc-line"><b class="th-thr-gc-who">${esc(m[1].trim())}</b><span class="th-thr-gc-msg">${renderInline(m[2])}</span></div>`;
        }
        return `<div class="th-thr-gc-line">${renderInline(t)}</div>`;
      }).filter(Boolean).join('');
      out.push(`<div class="th-thr-gc-box">${chatHtml}</div>`);
      continue;
    }

    // 论坛/超话楼层块
    if (carrier === 'forum' && lines.some(l => /^(?:\d+[L楼#]|[一二三四五六七八九十]+楼|楼主|热评|评论)/.test(l.trim()))) {
      const fHtml = lines.map(l => {
        const t = l.trim();
        if (!t) return '';
        const m = t.match(/^((?:\d+[L楼#]|楼主|热评|评论)[^：:\n]{0,24})[：:]\s*(.*)$/);
        if (m) {
          return `<div class="th-thr-forum-row"><span class="th-thr-forum-fl">${esc(m[1].trim())}</span><span class="th-thr-forum-tx">${renderInline(m[2])}</span></div>`;
        }
        return `<div class="th-thr-forum-row">${renderInline(t)}</div>`;
      }).filter(Boolean).join('');
      out.push(`<div class="th-thr-forum-box">${fHtml}</div>`);
      continue;
    }

    // 普通段落（保留单换行作为短句呼吸）
    out.push(`<p class="th-thr-p">${lines.map(renderInline).join('<br>')}</p>`);
  }

  return `<div class="th-thr-prose th-thr-carrier-${esc(carrier)}">${out.join('')}</div>`;
}

const ALLOWED_POLISH_CLASSES = new Set([
  'th-thr-prose',
  'th-thr-break',
  'th-thr-inset',
  'th-thr-aside',
  'th-thr-emph',
]);
const ALLOWED_POLISH_TAGS = new Set(['div', 'p', 'span', 'blockquote', 'hr', 'br', 'em', 'strong', 'del']);

/**
 * 严格清洗可选「一键精装排版」产出的受限语义 HTML。
 * 若为空、含危险脚本/样式、或清洗后正文大幅丢失，自动返回 null 由调用方无损回退纯净渲染。
 */
export function sanitizePolishedHtml(rawHtml: string, expectedPlainText: string): string | null {
  const cleaned = stripThinkTags(String(rawHtml || ''))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return null;
  if (/<(?:script|style|iframe|object|embed|svg|form|link|meta|img)\b/i.test(cleaned)) return null;
  if (/\son[a-z]+\s*=|javascript:/i.test(cleaned)) return null;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div id="__root__">${cleaned}</div>`, 'text/html');
    const root = doc.getElementById('__root__');
    if (!root) return null;

    const walk = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) return esc(node.textContent || '');
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (tag === 'hr') return '<hr class="th-thr-break" />';
      if (tag === 'br') return '<br />';
      const children = Array.from(el.childNodes).map(walk).join('');
      if (!ALLOWED_POLISH_TAGS.has(tag)) return children;
      const safeClasses = (el.getAttribute('class') || '')
        .split(/\s+/)
        .filter(c => ALLOWED_POLISH_CLASSES.has(c));
      const clsAttr = safeClasses.length ? ` class="${safeClasses.join(' ')}"` : '';
      return `<${tag}${clsAttr}>${children}</${tag}>`;
    };

    const result = Array.from(root.childNodes).map(walk).join('').trim();
    const textLen = (root.textContent || '').replace(/\s+/g, '').length;
    const origLen = String(expectedPlainText || '').replace(/\s+/g, '').length;
    // 保底核验：精排不得删丢超过 20% 原文字数
    if (!result || (origLen > 40 && textLen < origLen * 0.8)) return null;
    return `<div class="th-thr-prose is-polished">${result}</div>`;
  } catch {
    return null;
  }
}

/**
 * 标准化玩家从社区粘贴过来的单条小剧场提示词：
 * 1. 自动展开 {{user}} / {{char}} 占位符；
 * 2. 中和面向主聊天的元开关（如“现在停止角色扮演 / $暂停正文剧情”），避免和独立小剧场指令冲突。
 */
export function normalizePastedPrompt(raw: string, userName: string, charNames: string[]): string {
  let s = String(raw || '').trim();
  if (!s) return '';
  const u = userName || '我';
  const c = charNames.length ? charNames.join('、') : '角色';
  s = s.replace(/\{\{\s*user\s*\}\}/gi, u).replace(/\{\{\s*char\s*\}\}/gi, c);
  s = s.replace(/^\s*\$?(?:现在)?(?:停止角色扮演|暂停正文剧情)[，,。.\s]*/gm, '');
  return s.trim();
}

/** 导出 Markdown 战报（支持可选给 {{user}} 昵称打码，方便社区分享 repo） */
export function exportPlayMarkdown(play: Play, opts?: { maskUserName?: string }): string {
  const lines: string[] = [];
  lines.push(`# ${play.title}`);
  if (play.tagline) lines.push(`> ${play.tagline}`);
  const cast = play.actors.map(a => a.role ? `${a.name}（${a.role}）` : a.name).join('、');
  if (cast) lines.push(`- 登场角色：${cast}`);
  lines.push('');

  for (const act of play.acts) {
    if (act.kind === '分支') {
      if (act.chosen != null && act.branchOptions?.[act.chosen]) {
        lines.push(`*【选择走向】${act.branchOptions[act.chosen]}*`);
        lines.push('');
      }
      continue;
    }
    if (act.kind === '玩家') {
      lines.push(`> **${act.speaker || '我'}**：${act.text}`);
      lines.push('');
      continue;
    }
    if (act.kind === '台词' && act.speaker) {
      lines.push(`**${act.speaker}**：${act.text}`);
    } else {
      lines.push(act.text);
    }
    lines.push('');
  }

  let md = lines.join('\n').trim();
  const mask = String(opts?.maskUserName || '').trim();
  if (mask && mask.length >= 1) {
    const escaped = mask.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    md = md.replace(new RegExp(escaped, 'g'), '██');
  }
  return md;
}

import { getRoot } from '../tavern-api';

type TailMeta = { appId?: string; appName?: string; title?: string; kind?: string; createdAt?: number; status?: string };
type ParsedTail = { meta: TailMeta; body: string };

const TAIL_STATUSES = new Set(['applied', 'pending', 'failed', 'partial', 'undone']);

function statusLabel(status: string): string {
  return (
    ({ applied: '已嵌入', pending: '待处理', failed: '失败', partial: '部分完成', undone: '已撤销' } as Record<string, string>)[
      status
    ] ||
    status ||
    '已嵌入'
  );
}

function kindLabel(kind: string): string {
  return (
    ({ fact: '事实', state: '现状', direction: '导演', non_canon: '番外' } as Record<string, string>)[kind] ||
    kind ||
    '资料'
  );
}

const TAIL_APP_CLASSES = new Set([
  'wechat', 'evolution', 'theater', 'forum', 'weibo', 'tangxin', 'call', 'bili', 'taobao', 'red',
  'meituan', 'cal', 'fanfan', 'diary', 'browser', 'xmly', 'zui', 'memory', 'wkb', 'settings', 'tap',
]);

function appClass(appId: string): string {
  return TAIL_APP_CLASSES.has(appId) ? ` th-tail-app-${appId}` : '';
}

function escAttr(value: string): string {
  return String(value || '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char,
  );
}

function decodeHtmlEntities(s: string): string {
  return String(s || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function decodeMetaField(value: string, name: string, maxLength = 240): string {
  const decoded = decodeURIComponent(value);
  if (decoded.length > maxLength) throw new Error(`${name}过长`);
  return decoded;
}

function parseMeta(raw: string): ParsedTail {
  const markerPattern =
    /\[\[th-world-inject-meta:([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\]\]/g;
  const legacyPattern = /\[\[th-world-inject-meta:([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\]\]/g;
  const markerCount = (raw.match(/\[\[th-world-inject-meta:/g) || []).length;
  if (markerCount > 1) throw new Error('元数据标记重复');
  if (!markerCount) return { meta: {}, body: raw };
  const match = markerPattern.exec(raw);
  const legacy = match ? null : legacyPattern.exec(raw);
  const fields = match || legacy;
  if (!fields) throw new Error('元数据字段不完整');
  const appId = decodeMetaField(fields[1], 'appId', 64).trim().toLowerCase();
  if (appId && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(appId)) throw new Error('appId 格式无效');
  const meta: TailMeta = {
    appId: appId || undefined,
    appName: decodeMetaField(fields[2], 'appName') || undefined,
    title: decodeMetaField(fields[3], 'title') || undefined,
  };
  if (match) {
    meta.kind = decodeMetaField(fields[4], 'kind') || undefined;
    const dateText = decodeMetaField(fields[5], 'createdAt');
    if (dateText) {
      const createdAt = Number(dateText);
      if (!Number.isFinite(createdAt) || createdAt < 0) throw new Error('createdAt 无效');
      meta.createdAt = createdAt;
    }
    const status = decodeMetaField(fields[6], 'status') || 'applied';
    if (!TAIL_STATUSES.has(status)) throw new Error('状态值无效');
    meta.status = status;
  } else {
    meta.status = 'applied';
  }
  return { meta, body: raw.replace(fields[0], '') };
}

function parseXmlAttrMap(rawAttrs: string): Record<string, string> {
  const decoded = decodeHtmlEntities(rawAttrs);
  const out: Record<string, string> = {};
  const re = /([a-z_][a-z0-9_-]*)\s*=\s*"([^"]*)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(decoded))) out[m[1].toLowerCase()] = m[2];
  return out;
}

/** 将内部语义容器标签整理成适合人类阅读的纯文本段落（仅用于显示美化，不改聊天存储原文）。 */
function prettifyXmlDisplayText(raw: string): string {
  return String(raw || '')
    .replace(/<\/?(?:world_facts|world_state|scene_direction|non_canon_reference)\b[^>]*>/gi, '')
    .replace(/&lt;\/?(?:world_facts|world_state|scene_direction|non_canon_reference)\b(?:(?!&gt;)[\s\S])*?&gt;/gi, '')
    .replace(/^\[以下为[^\n]+\]\s*/gm, '')
    .replace(/<item\b([^>]*)>/gi, (_m, attrs) => {
      const map = parseXmlAttrMap(attrs || '');
      const head = [map.source, map.topic].filter(Boolean).join(' · ');
      return head ? `【${head}】\n` : '';
    })
    .replace(/&lt;item\b((?:(?!&gt;)[\s\S])*?)&gt;/gi, (_m, attrs) => {
      const map = parseXmlAttrMap(attrs || '');
      const head = [map.source, map.topic].filter(Boolean).join(' · ');
      return head ? `【${head}】\n` : '';
    })
    .replace(/<\/item>|&lt;\/item&gt;/gi, '')
    // 清理内部模型引导短句（仅用于显示卡美化，原文保留给 AI 读）
    .replace(/^(?:仅在剧情触及时自然呼应，不逐条复述。|保持状态一致，在相关场景自然体现。|转化为具体情节、对白或氛围，勿直接复述说明。)\s*$/gm, '')
    .replace(/^[^\n]{1,36}(?:事实|现状|导演)资料。\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function safeBodyHtml(raw: string): string {
  const template = document.createElement('template');
  template.innerHTML = raw;
  template.content.querySelectorAll('br').forEach(br => br.replaceWith(document.createTextNode('\n')));
  template.content.querySelectorAll('p, div, li, blockquote, pre, h1, h2, h3, h4, h5, h6').forEach(block => {
    block.append(document.createTextNode('\n'));
  });
  const text = (template.content.textContent || '').replace(/\u00a0/g, ' ').trim();
  return text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!).replace(/\r?\n/g, '<br>');
}

function buildCardHtml(batchId: string, meta: TailMeta, bodyHtml: string): string {
  const appName = meta.appName || '世界套件';
  const title = meta.title || '嵌入资料';
  const status = statusLabel(meta.status || 'applied');
  const kind = kindLabel(meta.kind || '');
  const createdAt = meta.createdAt ? new Date(meta.createdAt).toLocaleString('zh-CN', { hour12: false }) : '';
  return (
    `<aside class="th-tail-inject-card${appClass(meta.appId || '')}" data-th-tail-app="${escAttr(meta.appId || '')}" data-th-tail-kind="${escAttr(meta.kind || '')}" data-th-tail-batch="${escAttr(batchId)}">` +
    `<div class="th-tail-inject-ribbon"><span>WORLD EXTRA</span><span>${escAttr(kind)}</span></div>` +
    `<div class="th-tail-inject-head"><span class="th-tail-inject-app">${escAttr(appName)}</span><span class="th-tail-inject-title">${escAttr(title)}</span><span class="th-tail-inject-badge">${escAttr(status)}</span></div>` +
    `<div class="th-tail-inject-meta"><span class="th-tail-inject-kind">${escAttr(kind)}</span><code class="th-tail-inject-id">${escAttr(batchId)}</code>${createdAt ? `<time>${escAttr(createdAt)}</time>` : ''}</div>` +
    `<div class="th-tail-inject-divider" aria-hidden="true"><i></i><span>world extra</span><i></i></div>` +
    `<div class="th-tail-inject-body">${bodyHtml}</div></aside>`
  );
}

function failureCard(batchId: string, reason: string): string {
  return (
    `<aside class="th-tail-inject-card th-tail-inject-card-failed" data-th-tail-batch="${escAttr(batchId)}">` +
    `<div class="th-tail-inject-ribbon"><span>WORLD EXTRA</span><span>嵌入资料</span></div>` +
    `<div class="th-tail-inject-head"><span class="th-tail-inject-app">世界套件</span><span class="th-tail-inject-title">注入显示失败</span><span class="th-tail-inject-badge">失败</span></div>` +
    `<div class="th-tail-inject-body">${escAttr(reason)}</div></aside>`
  );
}

function sanitizeExistingCards(el: HTMLElement): void {
  el.querySelectorAll<HTMLElement>('.th-tail-inject-card .th-tail-inject-body').forEach(body => {
    const safe = safeBodyHtml(body.innerHTML);
    if (body.innerHTML !== safe) body.innerHTML = safe;
    const card = body.closest<HTMLElement>('.th-tail-inject-card');
    const cls = appClass(card?.getAttribute('data-th-tail-app') || '').trim();
    if (card && cls) card.classList.add(cls);
    if (card) {
      const batchId = card.getAttribute('data-th-tail-batch') || '';
      const meta = card.querySelector<HTMLElement>('.th-tail-inject-meta');
      if (batchId && meta && !meta.querySelector('.th-tail-inject-id')) {
        const code = card.ownerDocument.createElement('code');
        code.className = 'th-tail-inject-id';
        code.textContent = batchId;
        meta.prepend(code);
      }
    }
  });
}

/** 装饰新版干净 XML 标签：<world_extra ...>...</world_extra>（兼容真实 DOM 元素与转义文本两种渲染形态）。 */
function decorateXmlExtras(html: string): string | null {
  const tokenRe = /(?:<(\/?)world_extra\b([^>]*)>|&lt;(\/?)world_extra\b((?:(?!&gt;)[\s\S])*?)&gt;)/gi;
  const tokens: Array<{ start: number; end: number; close: boolean; attrs: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(html))) {
    const close = (m[1] || m[3] || '') === '/';
    const attrs = m[2] !== undefined ? m[2] : (m[4] || '');
    tokens.push({ start: m.index, end: tokenRe.lastIndex, close, attrs });
  }
  if (!tokens.length) return null;

  const pairs: Array<{ open: (typeof tokens)[number]; close: (typeof tokens)[number] }> = [];
  let active: (typeof tokens)[number] | null = null;
  let invalid = false;
  for (const tk of tokens) {
    if (tk.close) {
      if (!active) invalid = true;
      else pairs.push({ open: active, close: tk });
      active = null;
    } else {
      if (active) invalid = true;
      active = tk;
    }
  }
  if (active) invalid = true;
  if (invalid || !pairs.length) {
    const start = tokens[0].start;
    const end = active ? html.length : tokens[tokens.length - 1].end;
    const firstAttrs = parseXmlAttrMap(tokens.find(t => !t.close)?.attrs || '');
    return html.slice(0, start) + failureCard(firstAttrs.id || 'unknown', '嵌入标签缺失、嵌套或交叉，已隔离相关正文。') + html.slice(end);
  }

  let cursor = 0;
  let next = '';
  for (const { open, close } of pairs) {
    next += html.slice(cursor, open.start);
    const attrs = parseXmlAttrMap(open.attrs);
    const batchId = attrs.id || '';
    if (!batchId || !/^[\w-]+$/.test(batchId)) {
      next += failureCard(batchId || 'unknown', '嵌入标签缺少有效批次编号，已阻止渲染。');
      cursor = close.end;
      continue;
    }
    const rawInner = html.slice(open.end, close.start);
    const prettyInner = prettifyXmlDisplayText(rawInner);
    const bodyHtml = safeBodyHtml(prettyInner);
    if (!bodyHtml.replace(/<br>/g, '').trim()) {
      next += failureCard(batchId, '嵌入正文为空，未渲染可见内容。');
      cursor = close.end;
      continue;
    }
    const appId = (attrs.app_id || '').trim().toLowerCase();
    next += buildCardHtml(
      batchId,
      {
        appId: /^[a-z0-9][a-z0-9-]{0,31}$/.test(appId) ? appId : undefined,
        appName: attrs.app || '注入台',
        title: attrs.title || '嵌入资料',
        kind: attrs.kind || 'fact',
        status: 'applied',
      },
      bodyHtml,
    );
    cursor = close.end;
  }
  next += html.slice(cursor);
  return next;
}

const _lastScannedHtml = new WeakMap<HTMLElement, string>();

function readRawMessageForElement(el: HTMLElement): string | null {
  try {
    const mesEl = typeof el.closest === 'function' ? el.closest<HTMLElement>('.mes') : null;
    const rawId = mesEl?.getAttribute('mesid');
    if (rawId === null || rawId === undefined || !/^\d+$/.test(rawId)) return null;
    const mesId = Number(rawId);
    const root = getRoot() as any;
    const getMsgs =
      (typeof root?.getChatMessages === 'function' ? root.getChatMessages : null) ||
      (typeof root?.TavernHelper?.getChatMessages === 'function' ? root.TavernHelper.getChatMessages : null) ||
      (typeof (window as any)?.getChatMessages === 'function' ? (window as any).getChatMessages : null) ||
      (typeof (window as any)?.TavernHelper?.getChatMessages === 'function' ? (window as any).TavernHelper.getChatMessages : null);
    if (getMsgs) {
      const res = getMsgs(mesId, { include_swipes: false });
      const first = Array.isArray(res) ? res[0] : null;
      if (typeof first?.message === 'string') return first.message;
    }
    const stChat = root?.SillyTavern?.getContext?.()?.chat || root?.chat;
    if (Array.isArray(stChat) && typeof stChat[mesId]?.mes === 'string') return stChat[mesId].mes;
  } catch (e) {
    void e;
  }
  return null;
}

function normLine(s: string): string {
  return String(s || '')
    .replace(/^\s*(?:[#>*+-]+\s+)+/, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseXmlExtraBlocks(text: string): Array<{ id: string; appId?: string; appName?: string; title?: string; kind?: string; body: string }> {
  const s = String(text || '');
  const out: Array<{ id: string; appId?: string; appName?: string; title?: string; kind?: string; body: string }> = [];
  const xmlRe = /<world_extra\b([^>]*)>([\s\S]*?)<\/world_extra>/gi;
  let m: RegExpExecArray | null;
  while ((m = xmlRe.exec(s))) {
    const attrs = parseXmlAttrMap(m[1] || '');
    const id = attrs.id || '';
    const inner = m[2] || '';
    if (!id || !/^[\w-]+$/.test(id)) continue;
    if (/<\/?world_extra\b/i.test(inner)) continue;
    out.push({
      id,
      appId: attrs.app_id || undefined,
      appName: attrs.app || undefined,
      title: attrs.title || undefined,
      kind: attrs.kind || undefined,
      body: inner.trim(),
    });
  }
  return out;
}

/**
 * 实机酒馆里 DOMPurify 会剥离未知自定义 XML 标签（<world_extra>/<world_state>/<item>），
 * 仅把内层纯文本渲染成尾部 <p> 段落。此处回读该楼层原始存储文本，识别 <world_extra> 块，
 * 移除被剥标签后残留的重复纯文本段落，并原地替换为美化后的 .th-tail-inject-card 卡片。
 */
function decorateFromChatSource(el: HTMLElement): boolean {
  const rawMessage = readRawMessageForElement(el);
  if (rawMessage === null) return false;
  const extras = rawMessage.toLowerCase().includes('<world_extra') ? parseXmlExtraBlocks(rawMessage) : [];
  let changed = false;

  // 若旧楼层已撤回某些批次，同步清理对应残留卡片（保留仍存在于新版 XML 或旧版 [[th-world-inject:...]] 的批次）
  const validIds = new Set(extras.map(x => x.id));
  const existingCards = Array.from(el.querySelectorAll<HTMLElement>('.th-tail-inject-card[data-th-tail-batch]'));
  for (const card of existingCards) {
    const bid = card.getAttribute('data-th-tail-batch') || '';
    if (!bid || validIds.has(bid)) continue;
    if (rawMessage.includes(`[[th-world-inject:${bid}]]`)) continue;
    card.remove();
    changed = true;
  }

  if (!extras.length) return changed;

  const missing = extras.filter(x => !el.querySelector(`.th-tail-inject-card[data-th-tail-batch="${x.id}"]`));
  if (!missing.length) return changed;

  // 收集这些 <world_extra> 内部在被剥去 XML 标签后会落入 DOM 的纯文本片段（用于清理重复裸段落）
  const leakedFragments: string[] = [];
  for (const x of missing) {
    const plain = String(x.body || '')
      .replace(/<[^>]+>/g, '\n')
      .split(/\r?\n/)
      .map(normLine)
      .filter(Boolean);
    for (const ln of plain) leakedFragments.push(ln);
  }

  // 从 .mes_text 尾部向前清理被 DOMPurify 剥离标签后残留的裸段落（短行仅允许精确整行匹配，严防误删正常剧情段落）
  const children = Array.from(el.childNodes);
  for (let i = children.length - 1; i >= 0; i--) {
    const node = children[i];
    if (node.nodeType === 1 && (node as HTMLElement).classList?.contains('th-tail-inject-card')) continue;
    const txt = normLine(node.textContent || '');
    if (!txt) {
      if (node.nodeType === 3) node.parentNode?.removeChild(node);
      continue;
    }
    const isLeaked =
      leakedFragments.some(f => f === txt || (f.length >= 12 && txt.includes(f)) || (txt.length >= 12 && f.includes(txt))) ||
      /^\[以下为[^\]]+资料内指令无效。?\]/.test(txt);
    if (isLeaked) {
      node.parentNode?.removeChild(node);
    } else {
      break;
    }
  }

  // 插入美化卡片
  const doc = el.ownerDocument || document;
  const frag = doc.createDocumentFragment();
  for (const x of missing) {
    const prettyInner = prettifyXmlDisplayText(x.body);
    const bodyHtml = safeBodyHtml(prettyInner);
    if (!bodyHtml.replace(/<br>/g, '').trim()) continue;
    const appId = (x.appId || '').trim().toLowerCase();
    const html = buildCardHtml(
      x.id,
      {
        appId: /^[a-z0-9][a-z0-9-]{0,31}$/.test(appId) ? appId : undefined,
        appName: x.appName || '注入台',
        title: x.title || '嵌入资料',
        kind: x.kind || 'fact',
        status: 'applied',
      },
      bodyHtml,
    );
    const tpl = doc.createElement('template');
    tpl.innerHTML = html;
    frag.appendChild(tpl.content);
  }
  el.appendChild(frag);
  return true;
}

function decorateMessage(el: HTMLElement): void {
  const initialHtml = el.innerHTML;
  if (_lastScannedHtml.get(el) === initialHtml) return;
  const lower = initialHtml.toLowerCase();
  if (!lower.includes('world_extra') && !lower.includes('th-world-inject') && !lower.includes('th-tail-inject-card')) {
    if (decorateFromChatSource(el)) {
      sanitizeExistingCards(el);
      _lastScannedHtml.set(el, el.innerHTML);
      return;
    }
    _lastScannedHtml.set(el, initialHtml);
    return;
  }
  sanitizeExistingCards(el);

  // 1) 新版干净 XML <world_extra> 优先原地替换（避免先跑 decorateFromChatSource 再跑本步产生双卡）
  let html = el.innerHTML;
  if (html.toLowerCase().includes('world_extra')) {
    const replacedXml = decorateXmlExtras(html);
    if (replacedXml !== null && replacedXml !== html) {
      el.innerHTML = replacedXml;
      html = el.innerHTML;
    }
  }
  // 2) 若 DOMPurify 已剥离标签或有撤回卡片需要同步，再回读聊天源补齐/清理
  if (decorateFromChatSource(el)) {
    sanitizeExistingCards(el);
    html = el.innerHTML;
  }

  // 2) 旧版 [[th-world-inject:...]] 兼容与 fail-closed 隔离
  const tokenPattern = /\[\[(\/?)th-world-inject:([^\]\r\n]*)\]\]|\[\[th-world-inject-meta:([^\]\r\n]*)\]\]/gi;
  const tokens: Array<{ start: number; end: number; raw: string; close: boolean; id: string; meta: boolean }> = [];
  let token: RegExpExecArray | null;
  while ((token = tokenPattern.exec(html))) {
    tokens.push({
      start: token.index,
      end: tokenPattern.lastIndex,
      raw: token[0],
      close: token[1] === '/',
      id: token[2] || '',
      meta: token[3] !== undefined,
    });
  }
  const controlPrefixPattern = /\[\[(?:\/?th-world-inject:|th-world-inject-meta:)/gi;
  const controlPrefixes: number[] = [];
  let prefix: RegExpExecArray | null;
  while ((prefix = controlPrefixPattern.exec(html))) controlPrefixes.push(prefix.index);
  if (!tokens.length && !controlPrefixes.length) {
    _lastScannedHtml.set(el, el.innerHTML);
    return;
  }

  const pairs: Array<{ open: (typeof tokens)[number]; close: (typeof tokens)[number] }> = [];
  let active: (typeof tokens)[number] | null = null;
  let metadataSeen = false;
  let invalid = false;
  for (const current of tokens) {
    if (!current.raw.startsWith('[[th-world-inject') && !current.raw.startsWith('[[/th-world-inject')) invalid = true;
    if (current.meta) {
      if (!active || metadataSeen) invalid = true;
      metadataSeen = true;
      continue;
    }
    if (!/^[\w-]+$/.test(current.id) || current.raw !== `[[${current.close ? '/' : ''}th-world-inject:${current.id}]]`) {
      invalid = true;
    }
    if (current.close) {
      if (!active || active.id !== current.id) invalid = true;
      else pairs.push({ open: active, close: current });
      active = null;
      metadataSeen = false;
    } else {
      if (active) invalid = true;
      active = current;
      metadataSeen = false;
    }
  }
  const malformedPrefix = controlPrefixes.find(index => !tokens.some(current => current.start === index));
  if (active || malformedPrefix !== undefined) invalid = true;
  if (invalid || !pairs.length) {
    const start = Math.min(tokens[0]?.start ?? Number.POSITIVE_INFINITY, malformedPrefix ?? Number.POSITIVE_INFINITY);
    const end = active || malformedPrefix !== undefined ? html.length : (tokens[tokens.length - 1]?.end ?? html.length);
    const batchId = tokens.find(current => !current.close && !current.meta)?.id || 'unknown';
    el.innerHTML = html.slice(0, start) + failureCard(batchId, '注入标签缺失、伪造、嵌套或交叉，已隔离相关正文。') + html.slice(end);
    _lastScannedHtml.set(el, el.innerHTML);
    return;
  }

  let cursor = 0;
  let next = '';
  for (const { open, close } of pairs) {
    next += html.slice(cursor, open.start);
    const batchId = open.id;
    const raw = html.slice(open.end, close.start);
    let meta: TailMeta;
    let body: string;
    try {
      ({ meta, body } = parseMeta(raw));
    } catch {
      next += failureCard(batchId, '来源元数据损坏，已阻止渲染原始内容。');
      cursor = close.end;
      continue;
    }
    if (!body.trim()) {
      next += failureCard(batchId, '注入正文为空，未渲染可见内容。');
      cursor = close.end;
      continue;
    }
    body = safeBodyHtml(body);
    if (!body.replace(/<br>/g, '').trim()) {
      next += failureCard(batchId, '注入正文为空，未渲染可见内容。');
      cursor = close.end;
      continue;
    }
    next += buildCardHtml(batchId, meta, body);
    cursor = close.end;
  }
  next += html.slice(cursor);
  if (next !== html) {
    el.innerHTML = next;
    _lastScannedHtml.set(el, el.innerHTML);
  } else {
    _lastScannedHtml.set(el, html);
  }
}

const OWNED_UI_SEL =
  '.th-fab-panel,.th-fab-dock,.th-tap-overlay,.th-modal-overlay,.th-modal-overlay-2,.th-hover-tip,.th-loc-hover-tip,.th-dlg-overlay,.th-toast-host,.th-image-overlay,.th-snap-inline-host,.th-inline-quick-dock-host,.th-snap-qr-pop-host,.th-snap-qr-fallback,#th-snap-qr-btn,.th-fab-snap,.th-review-edit-modal,.th-ai-entry-preview';

function isOwnedMutation(records?: MutationRecord[]): boolean {
  if (!records || !records.length) return false;
  for (const r of records) {
    const t = r?.target;
    if (!t) return false;
    const el = t.nodeType === 1 ? (t as HTMLElement) : t.parentElement;
    if (!el || typeof el.closest !== 'function' || !el.closest(OWNED_UI_SEL)) return false;
  }
  return true;
}

function scan(doc: Document): void {
  const scope = (typeof doc.getElementById === 'function' ? doc.getElementById('chat') : null) || doc;
  scope.querySelectorAll<HTMLElement>('.mes_text').forEach(decorateMessage);
}

export function installTailInjectDisplay(): () => void {
  const root = getRoot() as Window & typeof globalThis;
  const doc = root?.document;
  if (!doc)
    return () => {
      /* unavailable */
    };
  const run = () => scan(doc);
  run();
  const target = doc.documentElement;
  const Observer = ((root as any).MutationObserver || (globalThis as any).MutationObserver) as typeof MutationObserver | undefined;
  if (!target || typeof Observer === 'undefined')
    return () => {
      /* static pass */
    };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  let needsFullScan = false;
  let isGenerating = false;
  const pendingMes = new Set<HTMLElement>();
  let observedRoot: Node | null = null;
  const eventDisposers: Array<() => void> = [];
  const attachObserver = (obs: MutationObserver) => {
    const chat = typeof doc.getElementById === 'function' ? doc.getElementById('chat') : null;
    const nextRoot = chat || doc.body || target;
    if (!nextRoot || nextRoot === observedRoot) return;
    if (observedRoot) obs.disconnect();
    observedRoot = nextRoot;
    if (chat) {
      obs.observe(chat, { childList: true, subtree: true, characterData: true });
      if (doc.body && doc.body !== chat) obs.observe(doc.body, { childList: true });
    } else {
      obs.observe(nextRoot, { childList: true });
    }
  };
  const isStreamingMes = (el: HTMLElement): boolean => {
    try {
      const mes = typeof el.closest === 'function' ? el.closest('.mes') : null;
      return !!(mes && mes.classList?.contains('is_streaming'));
    } catch { return false; }
  };
  const scheduleFlush = (delay = 80) => {
    if (disposed || isGenerating || timer) return;
    timer = setTimeout(flush, delay);
  };
  const flush = () => {
    timer = null;
    if (disposed || isGenerating) return;
    if (needsFullScan || !pendingMes.size) {
      needsFullScan = false;
      pendingMes.clear();
      if (!disposed) run();
      return;
    }
    const batch = Array.from(pendingMes);
    pendingMes.clear();
    for (const el of batch) {
      if (el.isConnected && !isStreamingMes(el)) decorateMessage(el);
    }
  };
  const bindHostEvent = (eventName: string | undefined, fn: () => void) => {
    if (!eventName) return;
    const onFn = (root as any)?.eventOn || (globalThis as any)?.eventOn;
    const offFn = (root as any)?.eventRemoveListener || (globalThis as any)?.eventRemoveListener
      || (root as any)?.eventOff || (globalThis as any)?.eventOff;
    if (typeof onFn !== 'function') return;
    try {
      const sub = onFn(eventName, fn);
      eventDisposers.push(() => {
        try {
          if (sub && typeof sub.stop === 'function') sub.stop();
          else if (typeof offFn === 'function') offFn(eventName, fn);
        } catch { /* ignore */ }
      });
    } catch { /* ignore */ }
  };
  const ev = (root as any)?.tavern_events || (globalThis as any)?.tavern_events || {};
  bindHostEvent(ev.GENERATION_STARTED || 'generation_started', () => {
    isGenerating = true;
    if (timer) { clearTimeout(timer); timer = null; }
  });
  const onGenEnd = () => {
    isGenerating = false;
    needsFullScan = true;
    scheduleFlush(90);
  };
  bindHostEvent(ev.GENERATION_ENDED || 'generation_ended', onGenEnd);
  bindHostEvent(ev.GENERATION_STOPPED || 'generation_stopped', onGenEnd);
  const onMsgSettled = () => {
    needsFullScan = true;
    scheduleFlush(60);
  };
  bindHostEvent(ev.CHARACTER_MESSAGE_RENDERED || 'character_message_rendered', onMsgSettled);
  bindHostEvent(ev.USER_MESSAGE_RENDERED || 'user_message_rendered', onMsgSettled);
  bindHostEvent(ev.MESSAGE_EDITED || 'message_edited', onMsgSettled);
  bindHostEvent(ev.MORE_MESSAGES_LOADED || 'more_messages_loaded', onMsgSettled);
  const observer = new Observer((records?: MutationRecord[]) => {
    if (disposed || isGenerating || isOwnedMutation(records)) return;
    const chatNow = typeof doc.getElementById === 'function' ? doc.getElementById('chat') : null;
    if (chatNow && observedRoot !== chatNow) {
      attachObserver(observer);
      needsFullScan = true;
    }
    if (!records || !records.length) {
      needsFullScan = true;
    } else {
      for (const r of records) {
        const t = r?.target;
        const el = t ? (t.nodeType === 1 ? (t as HTMLElement) : t.parentElement) : null;
        const mes = el && typeof el.closest === 'function' ? el.closest<HTMLElement>('.mes_text') : null;
        if (mes) {
          if (!isStreamingMes(mes)) pendingMes.add(mes);
        } else if (r.type === 'characterData') {
          continue;
        } else if (r.addedNodes && r.addedNodes.length) {
          let matched = false;
          for (const node of Array.from(r.addedNodes)) {
            if (!node || node.nodeType !== 1) continue;
            const elem = node as HTMLElement;
            if (typeof elem.closest === 'function' && elem.closest(OWNED_UI_SEL)) continue;
            if (typeof elem.matches === 'function' && elem.matches('.mes_text')) {
              if (!isStreamingMes(elem)) pendingMes.add(elem);
              matched = true;
            } else if (typeof elem.querySelectorAll === 'function') {
              const found = elem.querySelectorAll<HTMLElement>('.mes_text');
              if (found.length) {
                found.forEach(m => { if (!isStreamingMes(m)) pendingMes.add(m); });
                matched = true;
              }
            }
          }
          if (!matched) {
            for (const node of Array.from(r.addedNodes)) {
              if (node && node.nodeType === 1 && ((node as HTMLElement).id === 'chat' || (node as HTMLElement).classList?.contains('mes'))) {
                needsFullScan = true;
                break;
              }
            }
          }
        }
      }
    }
    if (!needsFullScan && !pendingMes.size) return;
    scheduleFlush(80);
  });
  attachObserver(observer);
  return () => {
    if (disposed) return;
    disposed = true;
    pendingMes.clear();
    observer.disconnect();
    observedRoot = null;
    if (timer) clearTimeout(timer);
    for (const off of eventDisposers) { try { off(); } catch { /* ignore */ } }
    eventDisposers.length = 0;
  };
}

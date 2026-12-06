/**
 * The shared, storage-agnostic contract for generated injection batches.
 *
 * A batch is deliberately separate from a destination adapter.  Apps can
 * prepare one result once and let the user choose whether it should be sent
 * to the next request, the input draft, worldbook, or the previous message.
 */
export type InjectTarget = 'persist' | 'request' | 'chat-draft' | 'worldbook' | 'previous-message-tail' | 'both';
export type InjectBatchStatus = 'draft' | 'ready' | 'applied' | 'partial' | 'failed' | 'consumed' | 'undone';

export type InjectBatchFailure = {
  segmentId?: string;
  code: string;
  message: string;
};

/**
 * A durable record of one worldbook entry touched by a batch.  `before` is
 * kept for updates so an undo can restore the exact entry without clobbering
 * unrelated edits.  Created entries intentionally have no before snapshot.
 */
export type InjectBatchWorldbookManifest = {
  segmentId?: string;
  memKey: string;
  book: string;
  uid?: number;
  action: 'created' | 'updated' | 'unchanged' | 'failed';
  beforeHash?: string;
  afterHash?: string;
  /** JSON-safe partial WorldbookEntry snapshot captured before the write. */
  before?: Record<string, any>;
  /** JSON-safe partial WorldbookEntry snapshot written by this batch. */
  after?: Record<string, any>;
  failureCode?: string;
  failureMessage?: string;
};

export type InjectBatchSegment = {
  segmentId: string;
  title: string;
  kind: 'fact' | 'state' | 'direction' | string;
  body: string;
  contentHash: string;
  sourceFloorIds?: number[];
};

export type InjectBatch = {
  batchId: string;
  appId: string;
  actionId?: string;
  createdAt: number;
  target: InjectTarget;
  chatId?: string;
  characterId?: string;
  segments: InjectBatchSegment[];
  status: InjectBatchStatus;
  inputBeforeHash?: string;
  inputAfterHash?: string;
  messageId?: number;
  messageBeforeHash?: string;
  messageAfterHash?: string;
  worldbookKeys?: string[];
  worldbookManifest?: InjectBatchWorldbookManifest[];
  failures?: InjectBatchFailure[];
};

/** A small deterministic hash used for optimistic concurrency checks. */
export function contentHash(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function nextInjectBatchId(prefix = 'inject'): string {
  const now = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${now}-${random}`;
}

/**
 * Clean XML wrapper for floor-embedded world extras.
 * Stored verbatim in message text so the LLM reads clean structured context
 * without URL-encoded noise, while script regex decoration renders a card UI.
 */
export function injectMarker(batchId: string): string {
  return `<world_extra id="${batchId}"`;
}

function sanitizeAttr(value: string, maxLen = 48): string {
  return String(value || '')
    .replace(/[\r\n\t<>"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function containsInjectControlMarker(text: string): boolean {
  const s = String(text || '');
  return (
    /<\/?world_extra\b/i.test(s) ||
    /\[\[(?:\/?th-world-inject:|th-world-inject-meta:)/i.test(s) ||
    /<!--\s*\/?th-world-inject:[\w-]+\s*-->/i.test(s)
  );
}

export type MarkedExtraBlock = {
  id: string;
  appId?: string;
  appName?: string;
  title?: string;
  kind?: string;
  body: string;
  start: number;
  end: number;
  format: 'xml' | 'legacy';
};

export function buildMarkedTail(
  body: string,
  batchId: string,
  meta?: { appId?: string; appName?: string; title?: string; kind?: string; createdAt?: number; status?: string },
): string {
  const text = body.trim();
  if (!text) return '';
  if (!/^[\w-]+$/.test(batchId)) throw new Error('无效的注入批次标识');
  if (containsInjectControlMarker(text)) throw new Error('正文包含保留的注入标签，已阻止写入');
  const attrs: string[] = [`id="${batchId}"`];
  const appName = sanitizeAttr(meta?.appName || '', 32);
  const appId = sanitizeAttr(meta?.appId || '', 32).toLowerCase();
  const title = sanitizeAttr(meta?.title || '', 60);
  const kind = sanitizeAttr(meta?.kind || '', 24);
  if (appName) attrs.push(`app="${appName}"`);
  if (appId && /^[a-z0-9][a-z0-9-]{0,31}$/.test(appId)) attrs.push(`app_id="${appId}"`);
  if (title) attrs.push(`title="${title}"`);
  if (kind) attrs.push(`kind="${kind}"`);
  return `<world_extra ${attrs.join(' ')}>\n${text}\n</world_extra>`;
}

export function hasInjectMarker(text: string, batchId: string): boolean {
  if (!batchId) return false;
  return (
    new RegExp(`<world_extra\\b[^>]*\\bid="${escapeRe(batchId)}"[^>]*>`, 'i').test(text) ||
    text.includes(`[[th-world-inject:${batchId}]]`)
  );
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseXmlAttrs(rawAttrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-z_][a-z0-9_-]*)\s*=\s*"([^"]*)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawAttrs))) out[m[1].toLowerCase()] = m[2];
  return out;
}

/** Parse all well-formed <world_extra> (and legacy [[th-world-inject]]) blocks from a message. */
export function parseMarkedExtras(text: string): MarkedExtraBlock[] {
  const s = String(text || '');
  const out: MarkedExtraBlock[] = [];
  const xmlRe = /<world_extra\b([^>]*)>([\s\S]*?)<\/world_extra>/gi;
  let m: RegExpExecArray | null;
  while ((m = xmlRe.exec(s))) {
    const attrs = parseXmlAttrs(m[1] || '');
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
      start: m.index,
      end: m.index + m[0].length,
      format: 'xml',
    });
  }
  const legRe = /\[\[th-world-inject:([\w-]+)\]\]([\s\S]*?)\[\[\/th-world-inject:\1\]\]/g;
  while ((m = legRe.exec(s))) {
    const id = m[1];
    const rawInner = m[2] || '';
    if (/\[\[\/?th-world-inject:/i.test(rawInner)) continue;
    const stripped = stripOwnedMeta(rawInner);
    if (stripped === null) continue;
    out.push({
      id,
      body: stripped.trim(),
      start: m.index,
      end: m.index + m[0].length,
      format: 'legacy',
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Remove the one legacy metadata envelope emitted by older builds.
 */
function stripOwnedMeta(body: string): string | null {
  const markerCount = (body.match(/\[\[th-world-inject-meta:/gi) || []).length;
  if (!markerCount) return body;
  if (markerCount !== 1) return null;
  const match = body.match(
    /^\n?\[\[th-world-inject-meta:([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\|([^\r\n|\]]*)\]\](?:\n|$)/,
  );
  if (!match) return null;
  try {
    for (const value of match.slice(1)) decodeURIComponent(value);
  } catch {
    return null;
  }
  return body.slice(match[0].length);
}

/** Remove only the block belonging to a batch; unrelated user edits remain. Fail-closed on malformed/nested tags. */
export function removeMarkedTail(text: string, batchId: string): string | null {
  if (!batchId || !/^[\w-]+$/.test(batchId)) return null;
  // 1) New clean XML format: <world_extra id="batchId" ...>...</world_extra>
  const openRe = new RegExp(`<world_extra\\b[^>]*\\bid="${escapeRe(batchId)}"[^>]*>`, 'g');
  const openMatches = [...text.matchAll(openRe)];
  if (openMatches.length === 1) {
    const start = openMatches[0].index!;
    const afterOpen = start + openMatches[0][0].length;
    const closeTag = '</world_extra>';
    const end = text.indexOf(closeTag, afterOpen);
    if (end < 0) return null;
    const body = text.slice(afterOpen, end);
    if (containsInjectControlMarker(body)) return null;
    const after = end + closeTag.length;
    const prefix = text.slice(0, start);
    const beforeText = prefix.endsWith('\n\n') ? prefix.slice(0, -2) : prefix.endsWith('\n') ? prefix.slice(0, -1) : prefix;
    const suffix = text.slice(after);
    const cleanSuffix = !beforeText && suffix.startsWith('\n\n') ? suffix.slice(2) : suffix;
    return beforeText + cleanSuffix;
  }
  if (openMatches.length > 1) return null;

  // 2) Legacy [[th-world-inject:batchId]] fallback for safe undo of older messages
  const marker = `[[th-world-inject:${batchId}]]`;
  const close = `[[/th-world-inject:${batchId}]]`;
  const start = text.indexOf(marker);
  if (start < 0) return null;
  const end = text.indexOf(close, start + marker.length);
  if (end < 0) return null;
  const rawBody = text.slice(start + marker.length, end);
  const body = stripOwnedMeta(rawBody);
  if (body === null || /\[\[(?:\/?th-world-inject:|th-world-inject-meta:)/i.test(body)) return null;
  if (text.indexOf(marker, start + marker.length) >= 0 || text.indexOf(close, end + close.length) >= 0) return null;
  const after = end + close.length;
  const prefix = text.slice(0, start);
  const beforeText = prefix.endsWith('\n\n') ? prefix.slice(0, -2) : prefix;
  return beforeText + text.slice(after);
}

/** Replace the body (and optional title) inside one well-formed <world_extra> block. */
export function replaceMarkedTail(
  text: string,
  batchId: string,
  nextBody: string,
  nextMeta?: { appId?: string; appName?: string; title?: string; kind?: string },
): string | null {
  if (!batchId || !/^[\w-]+$/.test(batchId)) return null;
  const trimmed = String(nextBody || '').trim();
  if (!trimmed || containsInjectControlMarker(trimmed)) return null;
  const openRe = new RegExp(`<world_extra\\b([^>]*)\\bid="${escapeRe(batchId)}"([^>]*)>`, 'g');
  const matches = [...text.matchAll(openRe)];
  if (matches.length !== 1) return null;
  const start = matches[0].index!;
  const afterOpen = start + matches[0][0].length;
  const closeTag = '</world_extra>';
  const end = text.indexOf(closeTag, afterOpen);
  if (end < 0) return null;
  const oldBody = text.slice(afterOpen, end);
  if (containsInjectControlMarker(oldBody)) return null;
  const oldAttrs = parseXmlAttrs(`${matches[0][1] || ''} id="${batchId}" ${matches[0][2] || ''}`);
  const rebuilt = buildMarkedTail(trimmed, batchId, {
    appId: nextMeta?.appId ?? oldAttrs.app_id,
    appName: nextMeta?.appName ?? oldAttrs.app,
    title: nextMeta?.title ?? oldAttrs.title,
    kind: nextMeta?.kind ?? oldAttrs.kind,
  });
  return text.slice(0, start) + rebuilt + text.slice(end + closeTag.length);
}

export function createInjectBatch(
  args: Omit<InjectBatch, 'batchId' | 'createdAt' | 'status'> & {
    batchId?: string;
    createdAt?: number;
    status?: InjectBatchStatus;
  },
): InjectBatch {
  return {
    ...args,
    batchId: args.batchId || nextInjectBatchId(),
    createdAt: args.createdAt || Date.now(),
    status: args.status || 'ready',
    segments: args.segments.map(segment => ({
      ...segment,
      contentHash: segment.contentHash || contentHash(segment.body),
    })),
  };
}

/** Attach a worldbook operation manifest and keep the batch status coherent. */
export function applyWorldbookManifestToBatch(
  batch: InjectBatch,
  manifest: InjectBatchWorldbookManifest[],
  failures: InjectBatchFailure[] = [],
): InjectBatch {
  const applied = manifest.filter(
    item => item.action === 'created' || item.action === 'updated' || item.action === 'unchanged',
  ).length;
  const total = manifest.length + failures.length;
  const status: InjectBatchStatus =
    total === 0 || applied === 0 ? 'failed' : failures.length > 0 ? 'partial' : 'applied';
  return {
    ...batch,
    status,
    worldbookKeys: [...new Set(manifest.filter(item => item.action !== 'failed').map(item => item.memKey))],
    worldbookManifest: manifest.map(item => ({ ...item })),
    failures: failures.length ? [...(batch.failures || []), ...failures] : batch.failures,
  };
}

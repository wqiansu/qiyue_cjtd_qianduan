/** 结构化生成的统一结果、本地容错修复与定向纠错重试。纯数据工具，零外部依赖，不写入任何业务 store。 */

export type JsonSuccessEnvelope<T> = {
  version: 1;
  kind: string;
  data: T;
  meta: { requestId: string; attempt: number; retryCount: number };
};

export type JsonFailureEnvelope = {
  version: 1;
  kind: string;
  data: null;
  content: string;
  error: string;
  retryCount: number;
};

export type JsonEnvelope<T> = JsonSuccessEnvelope<T> | JsonFailureEnvelope;

export type JsonRequestResult<T> = {
  envelope: JsonEnvelope<T>;
  raw: string;
  requestId: string;
  attempt: number;
  retryCount: number;
  transportError?: boolean;
};

function requestId(): string {
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeRaw(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && 'content' in (value as any)) return String((value as any).content || '').trim();
  return value == null ? '' : JSON.stringify(value);
}

/** 剥离推理模型思维链：支持闭合块、未闭合截断块、HTML 注释包裹（<!-- <think_nya>...</think_nya> -->）以及孤儿闭合标签。 */
export function stripThinkTags(text: string): string {
  let out = String(text || '');
  const tag = '(?:think|thinking|thought|reasoning|think_nya|scratchpad)';
  out = out.replace(new RegExp(`<!--\\s*<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>\\s*-->`, 'gi'), '');
  out = out.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi'), '');
  // 孤儿 </think>（部分模型因 prefill 或模板回显缺失开标签，兼容尾随 HTML 注释闭符 -->）
  const orphanClose = out.match(new RegExp(`^[\\s\\S]*?<\\/${tag}>(?:\\s*-->)?`, 'i'));
  if (orphanClose) out = out.slice(orphanClose[0].length);
  // 未闭合的尾部 <think>...（推理被截断在思维链内，兼容前导 <!--）：直接丢弃未闭合思维链，避免把内部草稿当正文输出或阻断 4H 空回退
  const unclosed = out.search(new RegExp(`(?:<!--\\s*)?<${tag}\\b[^>]*>`, 'i'));
  if (unclosed >= 0) {
    out = out.slice(0, unclosed).trim();
  }
  return out.trim();
}

function stripTrailingCommas(jsonText: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < jsonText.length; i++) {
    const c = jsonText[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === ',') {
      let j = i + 1;
      while (j < jsonText.length && /\s/.test(jsonText[j])) j++;
      if (j < jsonText.length && (jsonText[j] === '}' || jsonText[j] === ']')) continue;
    }
    out += c;
  }
  return out;
}

function escapeRawControlCharsInStrings(jsonText: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < jsonText.length; i++) {
    const c = jsonText[i];
    if (inStr) {
      if (esc) { out += c; esc = false; }
      else if (c === '\\') { out += c; esc = true; }
      else if (c === '"') { out += c; inStr = false; }
      else if (c === '\n') out += '\\n';
      else if (c === '\r') out += '\\r';
      else if (c === '\t') out += '\\t';
      else out += c;
    } else {
      if (c === '"') inStr = true;
      out += c;
    }
  }
  return out;
}

/** 轻量宽容修复：处理 JSON 外部注释与裸键名（零依赖兜底）。 */
function lenientRepairCandidate(jsonText: string): string {
  const s = stripTrailingCommas(escapeRawControlCharsInStrings(jsonText));
  // 去掉字符串外部的 // 单行注释
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === '/' && s[i + 1] === '/') {
      while (i < s.length && s[i] !== '\n') i++;
      if (i < s.length) out += '\n';
    } else {
      out += c;
    }
  }
  return stripTrailingCommas(out);
}

/** 判断文本是否像因 max_tokens 截断而未闭合的 JSON。 */
export function isLikelyTruncatedJson(value: string): boolean {
  const text = stripThinkTags(String(value || '').replace(/^\uFEFF/, '').trim())
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!text) return false;
  const first = text.search(/[{[]/);
  if (first < 0) return false;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = first; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
    } else if (c === '{' || c === '[') {
      depth++;
    } else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return false;
    }
  }
  return inStr || depth > 0;
}

function extractBalancedJsonCandidates(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const open = text[i];
    if (open !== '{' && open !== '[') continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') {
        inStr = true;
      } else if (c === '{' || c === '[') {
        depth++;
      } else if (c === '}' || c === ']') {
        depth--;
        if (depth === 0) {
          out.push(text.slice(i, j + 1));
          i = j;
          break;
        }
        if (depth < 0) break;
      }
    }
  }
  return out;
}

function trySafeParse(candidate: string, repairJson?: (raw: string) => string): { ok: true; value: unknown } | { ok: false } {
  try { return { ok: true, value: JSON.parse(candidate) }; } catch { /* fall through */ }
  const cleaned = lenientRepairCandidate(candidate);
  if (cleaned !== candidate) {
    try { return { ok: true, value: JSON.parse(cleaned) }; } catch { /* fall through */ }
  }
  if (typeof repairJson === 'function') {
    try {
      const repaired = repairJson(candidate);
      if (repaired) return { ok: true, value: JSON.parse(repaired) };
    } catch { /* fall through */ }
  }
  return { ok: false };
}

export function parseCompleteJson(value: string, repairJson?: (raw: string) => string): unknown {
  let text = stripThinkTags(value.replace(/^\uFEFF/, '').trim());
  if (!text) throw new Error('AI 返回为空');
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) text = fenced[1].trim();
  const direct = trySafeParse(text, repairJson);
  if (direct.ok) return direct.value;
  throw new Error('AI 返回不是完整的 JSON，或 JSON 前后含有额外内容');
}

/** 容错解析：剥离思维块与围栏后，自动提取首个完整闭合的 JSON 并尝试本地修复。 */
export function parseRecoverableJson(value: string, repairJson?: (raw: string) => string): unknown {
  try { return parseCompleteJson(value, repairJson); } catch { /* fall through */ }
  let text = stripThinkTags(value.replace(/^\uFEFF/, '').trim());
  if (!text) throw new Error('AI 返回为空');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced) {
    const inner = trySafeParse(fenced[1].trim(), repairJson);
    if (inner.ok) return inner.value;
    text = fenced[1].trim();
  }
  const candidates = extractBalancedJsonCandidates(text);
  // 第一轮：先在全部闭合候选上尝试严格 JSON.parse + 温和清洗，避免前导中文括号 `[提示]` 被 jsonrepair 误当合法 JSON 拦截
  for (const cand of candidates) {
    const strict = trySafeParse(cand);
    if (strict.ok) return strict.value;
  }
  // 第二轮：再尝试 repairJson，优先处理对象 `{...}` 候选
  if (typeof repairJson === 'function') {
    const ordered = [...candidates.filter(c => c.startsWith('{')), ...candidates.filter(c => !c.startsWith('{'))];
    for (const cand of ordered) {
      const recovered = trySafeParse(cand, repairJson);
      if (recovered.ok) return recovered.value;
    }
  }
  if (typeof repairJson === 'function') {
    const first = text.search(/[{[]/);
    if (first >= 0 && !isLikelyTruncatedJson(text)) {
      try {
        return JSON.parse(repairJson(text.slice(first)));
      } catch { /* fall through */ }
    }
  }
  throw new Error(isLikelyTruncatedJson(value) ? 'AI 返回在输出中途被截断（JSON 未闭合）' : 'AI 返回无法解析为有效 JSON');
}

function unwrapModelEnvelope(value: unknown, expectedKind: string, requireEnvelope = false, allowedMetaFields: readonly string[] = []): unknown {
  if (requireEnvelope && (!value || typeof value !== 'object' || Array.isArray(value))) throw new Error('返回结果必须为 JSON 对象');
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const candidate = value as Record<string, unknown>;
  const looksLikeEnvelope = 'version' in candidate
    || ('kind' in candidate && ('data' in candidate || 'meta' in candidate));
  if (!looksLikeEnvelope) {
    if (requireEnvelope) throw new Error('返回缺少 version/kind/data 外层结构');
    return value;
  }
  // 容忍偶发输出旧外壳，自动解包 data；仅在显式 requireEnvelope=true 时严格校验外壳字段
  if (!requireEnvelope && candidate.version === 1 && 'data' in candidate && candidate.data != null) {
    return candidate.data;
  }
  if (!('data' in candidate) || !('version' in candidate) || !('kind' in candidate) || (requireEnvelope && !('meta' in candidate))) {
    throw new Error('外层结构缺少 version、kind、data 或 meta');
  }
  if (candidate.version !== 1) throw new Error(`外层版本不支持：${String(candidate.version)}`);
  if (candidate.kind !== expectedKind) throw new Error(`外层 kind 不匹配：期望 ${expectedKind}，得到 ${String(candidate.kind)}`);
  if (candidate.data == null) throw new Error('外层 data 为空');
  if (requireEnvelope && (!candidate.meta || typeof candidate.meta !== 'object' || Array.isArray(candidate.meta))) throw new Error('外层 meta 必须为对象');
  if (requireEnvelope) {
    const allowed = new Set(allowedMetaFields);
    const extraMeta = Object.keys(candidate.meta as Record<string, unknown>).filter(key => !allowed.has(key));
    if (extraMeta.length) throw new Error(`外层 meta 含未声明字段：${extraMeta.join('、')}`);
    const extra = Object.keys(candidate).filter(key => !['version', 'kind', 'data', 'meta'].includes(key));
    if (extra.length) throw new Error(`外层含未声明顶层字段：${extra.join('、')}`);
  }
  return candidate.data;
}

/**
 * 只对解析/校验失败重试一次；网络、认证、取消或配置错误直接返回失败。
 * 默认走直出纯业务 JSON + 本地容错修复，失败时把上轮问题与残片回喂给模型定向修正。
 */
export async function requestJsonWithRetry<T>(args: {
  kind: string;
  userInput: string;
  request: (userInput: string, attempt: number) => Promise<unknown>;
  validate: (value: unknown) => T;
  requestId?: string;
  /** 默认 false：模型直接输出纯业务 JSON，客户端本地封装。 */
  requireEnvelope?: boolean;
  /** 默认 true：启用思维块剥离、平衡括号提取与本地语法修复，避免因多余解释句白烧重试。 */
  recoverableParse?: boolean;
  repairJson?: (raw: string) => string;
  isCancelled?: () => boolean;
  allowedMetaFields?: readonly string[];
  maxAttempts?: 1 | 2;
}): Promise<JsonRequestResult<T>> {
  const id = args.requestId || requestId();
  let lastRaw = '';
  let lastError = '';
  let retryCount = 0;
  const maxAttempts = args.maxAttempts || 2;
  const requireEnvelope = args.requireEnvelope === true;
  const recoverable = args.recoverableParse !== false;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (args.isCancelled?.()) {
      return {
        envelope: { version: 1, kind: args.kind, data: null, content: lastRaw, error: '用户已取消生成', retryCount },
        raw: lastRaw,
        requestId: id,
        attempt,
        retryCount,
        transportError: true,
      };
    }
    const prevSnippet = lastRaw ? stripThinkTags(lastRaw).slice(0, 600) : '';
    const truncHint = lastRaw && isLikelyTruncatedJson(lastRaw)
      ? '上一次回复疑似过长导致中途截断，请精简可选条目数量，确保 JSON 完整闭合。'
      : '请修正上述具体字段或语法错误，仅输出一个完整合法的 JSON，不要附加说明或代码块围栏。';
    const input = attempt === 1
      ? args.userInput
      : [
          args.userInput,
          '',
          `【纠错重试】上一次输出未通过校验：${lastError.slice(0, 400)}`,
          prevSnippet ? `上一次返回片段：\n${prevSnippet}` : '',
          truncHint,
        ].filter(Boolean).join('\n');
    let raw: string;
    try {
      raw = normalizeRaw(await args.request(input, attempt));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        envelope: { version: 1, kind: args.kind, data: null, content: lastRaw, error: message, retryCount },
        raw: lastRaw,
        requestId: id,
        attempt,
        retryCount,
        transportError: true,
      };
    }
    if (args.isCancelled?.()) {
      return {
        envelope: { version: 1, kind: args.kind, data: null, content: raw, error: '用户已取消生成', retryCount },
        raw,
        requestId: id,
        attempt,
        retryCount,
        transportError: true,
      };
    }
    lastRaw = raw;
    try {
      const parsed = recoverable
        ? parseRecoverableJson(raw, args.repairJson)
        : parseCompleteJson(raw, args.repairJson);
      const data = args.validate(unwrapModelEnvelope(parsed, args.kind, requireEnvelope, args.allowedMetaFields));
      return {
        envelope: { version: 1, kind: args.kind, data, meta: { requestId: id, attempt, retryCount } },
        raw,
        requestId: id,
        attempt,
        retryCount,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (attempt < maxAttempts) { retryCount = 1; continue; }
    }
  }
  return {
    envelope: { version: 1, kind: args.kind, data: null, content: lastRaw, error: lastError || 'JSON 校验失败', retryCount },
    raw: lastRaw,
    requestId: id,
    attempt: maxAttempts,
    retryCount,
  };
}

export function isJsonEnvelopeSuccess<T>(value: JsonEnvelope<T>): value is JsonSuccessEnvelope<T> {
  return value.data !== null && 'meta' in value;
}

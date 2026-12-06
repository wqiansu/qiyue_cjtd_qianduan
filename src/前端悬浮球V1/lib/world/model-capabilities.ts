/**
 * Model capability normalization, sampling sanitization, wire JSON Schema
 * normalization, and persistent schema-fallback cache shared by both main modal
 * and world-app requests.
 *
 * Pure utility module with zero Tavern or DOM dependency.
 */

export type ModelPromptMessage =
  | 'user_input'
  | {
    role: string;
    content?: unknown;
    [key: string]: unknown;
  };

export type ModelCapabilityInput = {
  provider?: unknown;
  model?: unknown;
};

export type ModelCapability = {
  provider: string;
  model: string;
  supportsAssistantPrefill: boolean;
  is4hModel?: boolean;
  reason: string;
};

export type NormalizeModelMessagesOptions = ModelCapabilityInput & {
  messages: readonly ModelPromptMessage[];
  terminalUser?: ModelPromptMessage;
};

export type NormalizeModelMessagesResult = {
  messages: ModelPromptMessage[];
  capability: ModelCapability;
  changed: boolean;
  removedAssistantPrefillCount: number;
  appendedTerminalUser: boolean;
  reasons: string[];
};

const WIRE_FALLBACK_LS_KEY = '_th_wire_schema_fallback_v1';
const _wireFallbackMemory = new Set<string>();
let _wireFallbackLoaded = false;

function ensureWireFallbackLoaded(): void {
  if (_wireFallbackLoaded) return;
  _wireFallbackLoaded = true;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(WIRE_FALLBACK_LS_KEY) : null;
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) for (const k of arr) if (typeof k === 'string' && k) _wireFallbackMemory.add(k);
  } catch { /* ignore */ }
}

export function wireSchemaCacheKey(customApi?: { apiurl?: unknown; model?: unknown }): string {
  const url = String(customApi?.apiurl || '').trim().toLowerCase();
  const model = String(customApi?.model || '').trim().toLowerCase();
  return url && model ? `${url}::${model}` : '';
}

export function isWireSchemaFallbackCached(customApi?: { apiurl?: unknown; model?: unknown }): boolean {
  const key = wireSchemaCacheKey(customApi);
  if (!key) return false;
  ensureWireFallbackLoaded();
  return _wireFallbackMemory.has(key);
}

export function rememberWireSchemaFallback(customApi?: { apiurl?: unknown; model?: unknown }): void {
  const key = wireSchemaCacheKey(customApi);
  if (!key) return;
  ensureWireFallbackLoaded();
  if (_wireFallbackMemory.has(key)) return;
  _wireFallbackMemory.add(key);
  try {
    if (typeof localStorage !== 'undefined') {
      const list = [..._wireFallbackMemory].slice(-40);
      localStorage.setItem(WIRE_FALLBACK_LS_KEY, JSON.stringify(list));
    }
  } catch { /* ignore */ }
}

export function isWireSchemaRejectionError(message: string): boolean {
  return /bad request|400|422|response_format|json_schema|structured.?output|schema.*not.?support|grammar|unsupported.*schema|不支持.*结构化|不支持.*schema/i.test(message);
}

/** 识别 4h / Gemini 4 / Hydrogen 系列推理模型（无末尾 assistant prefill，不接受频率/存在惩罚，需充裕 max_tokens 防思维链挤占正文）。 */
export function is4hOrGemini4Model(provider: string, model: string): boolean {
  const combined = `${provider} ${model}`;
  return /(?:^|[\s/:._-])4h(?:$|[\s._-])/i.test(model)
    || /hydrogen|gemini[\s._-]*4/i.test(combined);
}

function identifier(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['name', 'id', 'model', 'source', 'provider']) {
      if (typeof record[key] === 'string' && record[key].trim()) return record[key].trim();
    }
  }
  return value == null ? '' : String(value).trim();
}

function normalized(value: unknown): string {
  return identifier(value).toLowerCase().replace(/[\u2010-\u2015]/g, '-');
}

function isKnownNoAssistantPrefillModel(provider: string, model: string): { matched: boolean; reason: string } {
  const combined = `${provider} ${model}`;
  if (is4hOrGemini4Model(provider, model)) {
    return { matched: true, reason: '已识别为 4H / Gemini-4 推理模型，不支持末尾 assistant 预填充。' };
  }
  const hasGemini = /gemini|gemni/i.test(combined);
  const hasThreeEightF = /(?:gemini|gemni)?[\s._-]*3[\s._-]*8[\s._-]*f(?:lash)?/i.test(combined)
    || (/google|vertex/i.test(provider) && /(?:^|[\s._-])3[\s._-]*8[\s._-]*f(?:lash)?(?:$|[\s._-])/i.test(model));
  if (hasThreeEightF && (hasGemini || /google|vertex/i.test(provider))) {
    return { matched: true, reason: '已识别为 Gemini 3.8f 变体，不支持 assistant 预填充。' };
  }
  const isClaude = /claude|anthropic/i.test(combined);
  if (isClaude && (/thinking/i.test(model) || /opus[\s._-]*4[\s._-]*(?:[7-9]|[1-9]\d)/i.test(model))) {
    return { matched: true, reason: '已识别为 Claude Thinking / Opus 4.7+，不支持末尾 assistant 预填充。' };
  }
  const isOpenAiReasoning = /(?:^|[/:._-])(?:o1|o3|o4)(?:$|[\s._-])/i.test(model)
    || (/(?:^|[/:._-])gpt[\s._-]*5(?:$|[\s._-])/i.test(model) && !/gpt[\s._-]*5[\s._-]*chat/i.test(model));
  if (isOpenAiReasoning) {
    return { matched: true, reason: '已识别为推理模型（o 系列 / GPT-5），不支持末尾 assistant 预填充。' };
  }
  return { matched: false, reason: '未识别到需要移除 assistant 预填充的模型限制。' };
}

/** Resolve only the capabilities needed by the request adapter. */
export function resolveModelCapabilities(input: ModelCapabilityInput = {}): ModelCapability {
  const provider = normalized(input.provider);
  const model = normalized(input.model);
  const check = isKnownNoAssistantPrefillModel(provider, model);
  return {
    provider,
    model,
    supportsAssistantPrefill: !check.matched,
    is4hModel: is4hOrGemini4Model(provider, model),
    reason: check.reason,
  };
}

function isUserMessage(message: ModelPromptMessage): boolean {
  return message === 'user_input'
    || (typeof message === 'object' && message !== null && String(message.role || '').toLowerCase() === 'user');
}

function isAssistantMessage(message: ModelPromptMessage): boolean {
  return typeof message === 'object'
    && message !== null
    && String(message.role || '').toLowerCase() === 'assistant';
}

/**
 * Adapt ordered prompt messages without mutating the caller's array or its
 * message objects. Non-tail assistant history is retained exactly.
 */
export function normalizeModelMessages(options: NormalizeModelMessagesOptions): NormalizeModelMessagesResult {
  const capability = resolveModelCapabilities(options);
  const messages = options.messages.map(message => typeof message === 'object' && message !== null ? { ...message } : message);
  const reasons: string[] = [];
  let removedAssistantPrefillCount = 0;
  let appendedTerminalUser = false;

  if (!capability.supportsAssistantPrefill) {
    while (messages.length && isAssistantMessage(messages[messages.length - 1])) {
      messages.pop();
      removedAssistantPrefillCount += 1;
    }
    if (removedAssistantPrefillCount) {
      reasons.push(`移除了末尾连续的 ${removedAssistantPrefillCount} 条 assistant 预填充。`);
    }
    if (!messages.length || !isUserMessage(messages[messages.length - 1])) {
      const terminalUser = options.terminalUser === undefined ? 'user_input' : options.terminalUser;
      messages.push(typeof terminalUser === 'object' && terminalUser !== null ? { ...terminalUser } : terminalUser);
      appendedTerminalUser = true;
      reasons.push('已补上末尾 user 消息，避免模型把上一段 assistant 当作续写前缀。');
    }
  }

  return {
    messages,
    capability,
    changed: removedAssistantPrefillCount > 0 || appendedTerminalUser,
    removedAssistantPrefillCount,
    appendedTerminalUser,
    reasons,
  };
}

export type SanitizedApiResult<T extends Record<string, unknown>> = {
  customApi: T;
  adjustedReasons: string[];
};

function isNumericSampling(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Provider-aware sampling parameter sanitizer:
 * - Claude Opus 4.7+: rejects numeric temperature/top_p/top_k overrides.
 * - Claude 4.6+ (Sonnet 4.6 / Opus 4.6): rejects sending both temperature and top_p simultaneously.
 * - OpenAI reasoning models (o1/o3/o4/gpt-5 except gpt-5-chat): reject temperature/top_p/top_k/penalties.
 * - Gemini: drops unsupported OpenAI-style frequency_penalty/presence_penalty when numeric.
 */
export function sanitizeSamplingForModel<T extends Record<string, unknown>>(customApi: T): SanitizedApiResult<T> {
  const out: Record<string, unknown> = { ...customApi };
  const adjustedReasons: string[] = [];
  const provider = normalized(customApi.source);
  const model = normalized(customApi.model);
  const combined = `${provider} ${model}`;

  const isClaude = /claude|anthropic/i.test(combined);
  const isOpus47Plus = isClaude && /opus[\s._-]*4[\s._-]*(?:[7-9]|[1-9]\d)/i.test(model);
  const isClaude46Plus = isClaude && /(?:sonnet|opus)[\s._-]*4[\s._-]*(?:[6-9]|[1-9]\d)/i.test(model);
  const isOpenAiReasoning = /(?:^|[/:._-])(?:o1|o3|o4)(?:$|[\s._-])/i.test(model)
    || (/(?:^|[/:._-])gpt[\s._-]*5(?:$|[\s._-])/i.test(model) && !/gpt[\s._-]*5[\s._-]*chat/i.test(model));
  const isGemini = /gemini|google|vertex/i.test(combined);
  const is4h = is4hOrGemini4Model(provider, model);

  if (isOpus47Plus) {
    let stripped = false;
    for (const k of ['temperature', 'top_p', 'top_k']) {
      if (isNumericSampling(out[k])) {
        out[k] = 'unset';
        stripped = true;
      }
    }
    if (stripped) adjustedReasons.push('Claude Opus 4.7+ 不支持手动采样覆盖，已自动置为 unset。');
  } else if (isClaude46Plus && isNumericSampling(out.temperature) && isNumericSampling(out.top_p)) {
    out.top_p = 'unset';
    adjustedReasons.push('Claude 4.6+ 不允许同时传 temperature 与 top_p，已保留 temperature 并忽略 top_p。');
  }

  if (isOpenAiReasoning) {
    let stripped = false;
    for (const k of ['temperature', 'top_p', 'top_k', 'frequency_penalty', 'presence_penalty']) {
      if (isNumericSampling(out[k])) {
        out[k] = 'unset';
        stripped = true;
      }
    }
    if (stripped) adjustedReasons.push('推理模型不支持 temperature/top_p/惩罚参数，已自动置为 unset。');
  }

  if (isGemini || is4h) {
    let stripped = false;
    for (const k of ['frequency_penalty', 'presence_penalty']) {
      if (isNumericSampling(out[k])) {
        out[k] = 'unset';
        stripped = true;
      }
    }
    if (stripped) adjustedReasons.push(`${is4h ? '4H 模型' : 'Gemini 端点'}已忽略不支持的 frequency/presence penalty。`);
  }

  if (is4h && isNumericSampling(out.max_tokens) && out.max_tokens < 4096) {
    out.max_tokens = 4096;
    adjustedReasons.push('4H 推理模型思考阶段会占用输出额度，已将过低的 max_tokens 自动提升至 4096。');
  }

  // 透传现代自定义参数前移除内部配置字段，避免污染底层 TavernHelper custom_api
  const customBodyRaw = typeof out.custom_include_body === 'string' ? out.custom_include_body.trim() : '';
  const extraBody: Record<string, unknown> = {};
  if (customBodyRaw) {
    try {
      const parsed = JSON.parse(customBodyRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) Object.assign(extraBody, parsed);
    } catch { /* ignore invalid JSON */ }
  }
  if (typeof out.reasoning_effort === 'string' && out.reasoning_effort.trim()) {
    extraBody.reasoning_effort = out.reasoning_effort.trim();
  }
  if (isNumericSampling(out.thinking_budget) && out.thinking_budget >= 0) {
    extraBody.thinking_budget = Math.floor(out.thinking_budget);
  }
  if (Object.keys(extraBody).length) {
    out.custom_include_body = extraBody;
  } else {
    delete out.custom_include_body;
  }
  if (typeof out.proxy_preset === 'string' && !out.proxy_preset.trim()) delete out.proxy_preset;
  delete out.wire_schema_mode;
  delete out.reasoning_effort;
  delete out.thinking_budget;
  delete out.timeout_sec;

  return { customApi: out as T, adjustedReasons };
}

/**
 * 将大型 JSON Schema 压缩成紧凑的字段结构提纲（供原生 json_schema 已开启时的系统提示词参考），
 * 避免 7KB+ 原始 Schema 文本重复塞进 system 浪费 token；降级关闭 wireSchema 时仍会发完整定义。
 */
export function summarizeCompactSchema(schema: unknown, depth = 0): string {
  if (!schema || typeof schema !== 'object') return 'any';
  const s = schema as Record<string, unknown>;
  if (Array.isArray(s.enum) && s.enum.length) {
    return s.enum.slice(0, 8).map(v => JSON.stringify(v)).join('|') + (s.enum.length > 8 ? '|...' : '');
  }
  if (s.type === 'array') {
    const inner = depth >= 2 ? 'item' : summarizeCompactSchema(s.items, depth + 1);
    return `[${inner}]`;
  }
  if (s.type === 'object' || s.properties) {
    const props = (s.properties && typeof s.properties === 'object' ? s.properties : {}) as Record<string, unknown>;
    const req = new Set(Array.isArray(s.required) ? s.required.map(String) : []);
    const keys = Object.keys(props);
    if (!keys.length) return '{}';
    if (depth >= 2) return `{${keys.slice(0, 8).join(',')}${keys.length > 8 ? ',...' : ''}}`;
    const parts = keys.map(k => `${k}${req.has(k) ? '' : '?'}:${summarizeCompactSchema(props[k], depth + 1)}`);
    return `{${parts.join(', ')}}`;
  }
  return String(s.type || 'any');
}

/**
 * Recursively normalize wire JSON Schema for Gemini / OpenAI / Anthropic endpoints:
 * - Converts `const` to string `enum: [value]` (or plain `type` for non-string const).
 * - Drops empty `properties: {}` on `type: 'object'` (Gemini rejects empty object schemas).
 */
export function normalizeWireJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(item => normalizeWireJsonSchema(item));
  if (!schema || typeof schema !== 'object') return schema;
  const src = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === 'const') continue;
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) {
      continue;
    }
    out[k] = normalizeWireJsonSchema(v);
  }
  if ('const' in src) {
    const c = src.const;
    if (typeof c === 'string') {
      out.type = out.type || 'string';
      out.enum = [c];
    } else if (typeof c === 'number') {
      out.type = out.type || (Number.isInteger(c) ? 'integer' : 'number');
    } else if (typeof c === 'boolean') {
      out.type = out.type || 'boolean';
    }
  }
  return out;
}

try {
  const root = (typeof window !== 'undefined' ? window : globalThis) as Record<string, unknown>;
  root.__th_world_model_capabilities__ = {
    resolveModelCapabilities,
    normalizeModelMessages,
    sanitizeSamplingForModel,
    normalizeWireJsonSchema,
    wireSchemaCacheKey,
    isWireSchemaFallbackCached,
    rememberWireSchemaFallback,
    isWireSchemaRejectionError,
  };
} catch {
  // The module remains usable in static tests and non-browser tooling.
}

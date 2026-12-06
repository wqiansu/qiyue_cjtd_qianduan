import { createMonthlightPromptSegments } from './monthlight-prompts';
import { getWorldActionContract } from './world/action-contracts';

/**
 * 提示词组模型与编译器（V2 · 缓存友好版）。
 * - 预览和发送共用 compilePromptGroup；
 * - 支持将连续相邻的同 role system 消息合并为单一静态前缀消息，最大化 KV Cache 与 Claude/Gemini 兼容性；
 * - user_input 是固定锚点，JSON 模式不允许尾部 assistant prefill。
 */

export type PromptScope = 'summary' | 'world' | 'shared';
export type PromptRole = 'system' | 'user' | 'assistant';
export type PromptMainSlot = '' | 'A' | 'B';
export type PromptPosition = 'head' | 'body' | 'tail';
export type PromptKind =
  | 'identity'
  | 'extraction'
  | 'creative'
  | 'context'
  | 'format'
  | 'anchor'
  | 'user-input'
  | 'tail'
  | 'custom';

export const PROMPT_COMPOSER_VERSION = 1;
export const PROMPT_COMPOSER_KEYS: Record<PromptScope, string> = {
  summary: '_th_prompt_composer_v2_summary',
  world: '_th_prompt_composer_v2_world',
  shared: '_th_prompt_composer_v2_shared',
};

export type PromptSegment = {
  id: string;
  label: string;
  role: PromptRole;
  content: string;
  enabled: boolean;
  deletable: boolean;
  scope: PromptScope;
  kind: PromptKind;
  jsonCompatible: boolean;
  mainSlot: PromptMainSlot;
  position: PromptPosition;
  order: number;
  source?: string;
  actionId?: string;
};

export type PromptGroup = {
  version: typeof PROMPT_COMPOSER_VERSION;
  scope: PromptScope;
  segments: PromptSegment[];
  updatedAt?: string;
  diagnostics?: PromptDiagnostic[];
};

export type PromptDiagnostic = {
  level: 'warning' | 'error';
  code: string;
  message: string;
  segmentId?: string;
};

export type PromptCompileOptions = {
  scope: PromptScope;
  userInput: string;
  variables?: Record<string, string | number | undefined>;
  jsonMode?: boolean;
  includeDisabled?: boolean;
  sharedGroup?: PromptGroup;
  dynamicSegments?: PromptSegment[];
  softTokenLimit?: number;
  actionId?: string;
  /** 后台引擎/工具任务设为 true 时，自动跳过 identity（协作人格）段。 */
  disableIdentity?: boolean;
  /** 默认 true：合并连续相邻的 system 消息为单条系统消息，减少碎片化并兼容各类网关。 */
  mergeAdjacentSystem?: boolean;
};

export type CompiledPrompt = {
  scope: PromptScope;
  orderedPrompts: Array<{ role: PromptRole; content: string } | 'user_input'>;
  renderedSegments: PromptSegment[];
  filteredSegments: Array<{ segment: PromptSegment; reason: string }>;
  diagnostics: PromptDiagnostic[];
  estimatedTokensBySegment: Record<string, number>;
  estimatedTokens: number;
};

const _pendingPromptGroups = new Map<string, { raw: string; group: PromptGroup }>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function asText(value: unknown, fallback = ''): string {
  return value == null ? fallback : String(value);
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asRole(value: unknown): PromptRole {
  const role = String(value || '').trim().toLowerCase();
  if (role === 'user' || role === 'assistant') return role;
  return 'system';
}

function asScope(value: unknown, fallback: PromptScope): PromptScope {
  const scope = String(value || '').trim().toLowerCase();
  return scope === 'summary' || scope === 'world' || scope === 'shared' ? scope : fallback;
}

function asKind(value: unknown): PromptKind {
  const kind = String(value || '').trim().toLowerCase();
  const allowed: PromptKind[] = ['identity', 'extraction', 'creative', 'context', 'format', 'anchor', 'user-input', 'tail', 'custom'];
  return (allowed.includes(kind as PromptKind) ? kind : 'custom') as PromptKind;
}

function asPosition(value: unknown, kind: PromptKind, role: PromptRole): PromptPosition {
  const pos = String(value || '').trim().toLowerCase();
  if (pos === 'head' || pos === 'body' || pos === 'tail') return pos;
  if (pos === 'append') return 'tail';
  if (kind === 'tail' || kind === 'user-input') return 'tail';
  if (role === 'assistant' && kind === 'anchor') return 'head';
  return 'body';
}

function asMainSlot(value: unknown, isMain?: unknown, isMain2?: unknown): PromptMainSlot {
  const slot = String(value || '').trim().toUpperCase();
  if (value != null && slot !== '' && slot !== 'A' && slot !== 'B') return '';
  if (slot === 'A' || slot === 'B') return slot;
  if (isMain === true) return 'A';
  if (isMain2 === true) return 'B';
  return '';
}

function uniqueId(raw: string, used: Set<string>, fallback: string, diagnostics: PromptDiagnostic[]): string {
  const base = raw.trim() || fallback;
  if (!used.has(base)) { used.add(base); return base; }
  diagnostics.push({ level: 'error', code: 'duplicate-id', segmentId: base, message: `重复段 ID：${base}；请先修改再导入` });
  let i = 2;
  while (used.has(`${base}-${i}`)) i++;
  const id = `${base}-${i}`;
  used.add(id);
  return id;
}

export function normalizePromptSegment(input: unknown, scope: PromptScope, index: number, diagnostics: PromptDiagnostic[] = []): PromptSegment | null {
  if (!isRecord(input)) {
    diagnostics.push({ level: 'error', code: 'segment-not-object', message: `第 ${index + 1} 段不是对象` });
    return null;
  }
  const role = asRole(input.role);
  const kind = asKind(input.kind);
  const content = asText(input.content ?? input.text ?? input.template);
  const id = asText(input.id, `segment-${index + 1}`);
  const normalizedScope = asScope(input.scope, scope);
  const mainSlot = asMainSlot(input.mainSlot, input.isMain, input.isMain2);
  const position = asPosition(input.position ?? input.pos, kind, role);
  const unknown = Object.keys(input).filter(k => ![
    'id', 'label', 'name', 'role', 'content', 'text', 'template', 'enabled', 'on', 'deletable',
    'scope', 'kind', 'jsonCompatible', 'mainSlot', 'isMain', 'isMain2', 'position', 'pos', 'order', 'source', 'actionId', 'snapshotTemplate',
  ].includes(k));
  if (unknown.length) {
    diagnostics.push({ level: 'warning', code: 'unknown-segment-fields', segmentId: id, message: `段「${id}」含未识别字段：${unknown.join('、')}` });
  }
  if (input.role !== undefined && !['system', 'user', 'assistant'].includes(String(input.role).trim().toLowerCase())) {
    diagnostics.push({ level: 'error', code: 'role-unsupported', segmentId: id, message: `段「${id}」的 role 不受支持，请使用 system/user/assistant` });
  }
  if (input.scope !== undefined && normalizedScope !== String(input.scope).trim().toLowerCase()) {
    diagnostics.push({ level: 'error', code: 'scope-unsupported', segmentId: id, message: `段「${id}」的 scope 未知，请明确指定 summary/world/shared` });
  }
  if (normalizedScope !== scope && (scope === 'shared' || normalizedScope !== 'shared')) diagnostics.push({ level: 'error', code: 'scope-mismatch', segmentId: id, message: `段「${id}」属于 ${normalizedScope}，请在对应入口导入` });
  if (input.kind != null && kind === 'custom' && input.kind !== 'custom') diagnostics.push({ level: 'warning', code: 'unknown-kind', segmentId: id, message: `未知类型 ${String(input.kind)}，已标记为 custom` });
  if (input.snapshotTemplate) diagnostics.push({ level: 'error', code: 'snapshot-unsupported', segmentId: id, message: '不支持外部快照或 SQL 模板语法' });
  if (hasUnsupportedTemplate(content)) {
    diagnostics.push({ level: 'error', code: 'unsupported-template', segmentId: id, message: `段「${id}」含未支持的变量宏、查询或可执行模板；不会执行这些内容` });
  }
  if (input.mainSlot != null && !['', 'A', 'B'].includes(String(input.mainSlot).trim().toUpperCase())) {
    diagnostics.push({ level: 'warning', code: 'main-slot-normalized', segmentId: id, message: `段「${id}」的主插槽未知，已清空` });
  }
  if ((input.isMain === true && input.isMain2 === true)
    || (input.isMain === true && mainSlot === 'B') || (input.isMain2 === true && mainSlot === 'A')) {
    diagnostics.push({ level: 'error', code: 'main-slot-conflict', segmentId: id, message: `段「${id}」的主插槽标记冲突` });
  }
  const actionId = input.actionId === undefined ? undefined : String(input.actionId).trim();
  if (actionId !== undefined && (!actionId || !getWorldActionContract(actionId))) {
    diagnostics.push({ level: 'error', code: 'unknown-action', segmentId: id, message: `段「${id}」绑定的动作尚未注册` });
  }
  if (actionId && normalizedScope !== 'world') diagnostics.push({ level: 'error', code: 'action-scope-mismatch', segmentId: id, message: '动作绑定段只能属于 world 作用域' });
  return {
    id,
    label: asText(input.label ?? input.name, id),
    role,
    content,
    enabled: asBool(input.enabled ?? input.on, true),
    deletable: asBool(input.deletable, true),
    scope: normalizedScope,
    kind,
    jsonCompatible: asBool(input.jsonCompatible, position !== 'tail' && kind !== 'tail'),
    mainSlot,
    position,
    order: Number.isFinite(Number(input.order)) ? Number(input.order) : index,
    source: input.source == null ? undefined : String(input.source),
    actionId,
  };
}

function hasUnsupportedTemplate(content: string): boolean {
  return /\{\{\s*(?:setvar|addvar|incvar|decvar|getvar|query|sql)\s*::|\$\{[^}]+\}|\$[A-Za-z_][\w.]*|<%[\s\S]*?%>/i.test(content);
}

export function normalizePromptGroup(input: unknown, scope: PromptScope, diagnostics: PromptDiagnostic[] = []): PromptGroup {
  const root = isRecord(input) ? input : {};
  if (root.kind !== undefined && root.kind !== 'prompt-group') diagnostics.push({ level: 'error', code: 'group-kind-mismatch', message: '提示词组 kind 必须是 prompt-group' });
  if (root.meta !== undefined && (!isRecord(root.meta) || Object.keys(root.meta).length)) diagnostics.push({ level: 'error', code: 'invalid-group-meta', message: '提示词组 meta 必须是空对象 {}' });
  const unknown = Object.keys(root).filter(k => !['version', 'kind', 'scope', 'segments', 'promptGroup', 'prompts', 'meta', 'updatedAt', 'diagnostics'].includes(k));
  if (unknown.length) diagnostics.push({ level: 'warning', code: 'unknown-group-fields', message: `忽略未识别的提示词组字段：${unknown.join('、')}` });
  if (root.version != null && root.version !== PROMPT_COMPOSER_VERSION) diagnostics.push({ level: 'error', code: 'unsupported-version', message: `不支持提示词版本 ${String(root.version)}` });
  if (root.scope != null && String(root.scope).trim().toLowerCase() !== scope) diagnostics.push({ level: 'error', code: 'group-scope-mismatch', message: `提示词组属于 ${String(root.scope)}，当前入口是 ${scope}` });
  const rawSegments: unknown[] = Array.isArray(input)
    ? input
    : (Array.isArray(root.segments) ? root.segments : (Array.isArray(root.promptGroup) ? root.promptGroup : (Array.isArray(root.prompts) ? root.prompts : [])));
  if (!Array.isArray(input) && !Array.isArray(root.segments) && !Array.isArray(root.promptGroup) && !Array.isArray(root.prompts)) {
    diagnostics.push({ level: 'error', code: 'segments-missing', message: '导入内容缺少 segments 数组' });
  }
  const used = new Set<string>();
  const segments: PromptSegment[] = [];
  for (let i = 0; i < rawSegments.length; i++) {
    const seg = normalizePromptSegment(rawSegments[i], scope, i, diagnostics);
    if (!seg) continue;
    seg.id = uniqueId(seg.id, used, `segment-${i + 1}`, diagnostics);
    segments.push(seg);
  }
  const anchorCount = segments.filter(s => s.kind === 'user-input').length;
  if (anchorCount > 0) diagnostics.push({ level: 'warning', code: 'user-input-imported', message: '导入内容中的 user-input 段不会被直接发送，将由编译器固定生成唯一锚点' });
  for (const segmentScope of new Set(segments.map(s => s.scope))) {
    for (const slot of ['A', 'B'] as const) {
      if (segments.filter(s => s.scope === segmentScope && s.mainSlot === slot).length > 1) {
        diagnostics.push({ level: 'error', code: `duplicate-main-${slot.toLowerCase()}`, message: `${segmentScope} 作用域只能有一个 ${slot} 主插槽` });
      }
    }
  }
  return {
    version: PROMPT_COMPOSER_VERSION,
    scope,
    segments,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultPromptGroup(scope: PromptScope): PromptGroup {
  return { version: PROMPT_COMPOSER_VERSION, scope, segments: createMonthlightPromptSegments(scope), updatedAt: new Date().toISOString() };
}

function renderContent(content: string, vars: Record<string, string | number | undefined>, segmentId: string, diagnostics: PromptDiagnostic[]): string {
  return content.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_match, rawKey: string) => {
    const key = rawKey.trim();
    const randomMatch = key.match(/^random\s*::\s*(.*)$/i);
    if (randomMatch) {
      const choices = randomMatch[1].split(/::|,/).map(x => x.trim()).filter(Boolean);
      if (!choices.length) {
        diagnostics.push({ level: 'error', code: 'empty-random', segmentId, message: `段「${segmentId}」的 random 宏没有可选项` });
        return '';
      }
      return choices[Math.floor(Math.random() * choices.length)];
    }
    if (!/^[\p{L}\p{N}_.-]+$/u.test(key)) {
      diagnostics.push({ level: 'error', code: 'unsupported-variable', segmentId, message: `段「${segmentId}」包含不支持的模板 {{${key}}}` });
      return '';
    }
    const value = Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : undefined;
    if (value == null) {
      diagnostics.push({ level: 'warning', code: 'unknown-variable', segmentId, message: `段「${segmentId}」使用了未提供的变量 {{${key}}}` });
      return `{{${key}}}`;
    }
    return String(value);
  }).trim();
}

function segmentSort(a: PromptSegment, b: PromptSegment): number {
  const position = (s: PromptSegment) => s.position === 'head' ? 0 : s.position === 'body' ? 1 : 2;
  return position(a) - position(b) || a.order - b.order;
}

export function estimatePromptTokens(text: string): number {
  const value = (text || '').trim();
  // eslint-disable-next-line no-control-regex
  const ascii = value.replace(/[^\x00-\x7f]/g, '').length;
  return Math.ceil(ascii / 4 + (value.length - ascii) / 1.5);
}

function mergeSystemRuns(messages: Array<{ role: PromptRole; content: string }>): Array<{ role: PromptRole; content: string }> {
  const merged: Array<{ role: PromptRole; content: string }> = [];
  for (const msg of messages) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === 'system' && msg.role === 'system') {
      prev.content = `${prev.content}\n\n${msg.content}`;
    } else {
      merged.push({ ...msg });
    }
  }
  return merged;
}

/** 预览与发送共用的编译入口。 */
export function compilePromptGroup(group: PromptGroup, options: PromptCompileOptions): CompiledPrompt {
  const diagnostics: PromptDiagnostic[] = [...(group.diagnostics || []), ...(options.sharedGroup?.diagnostics || [])];
  const vars = options.variables || {};
  if (group.scope !== options.scope) diagnostics.push({ level: 'error', code: 'compile-scope-mismatch', message: `编排作用域 ${group.scope} 与请求作用域 ${options.scope} 不符；只会选择请求作用域与共享段` });
  const sourceSegments = [
    ...(options.sharedGroup?.segments || []).filter(s => {
      if (s.scope === 'shared') return true;
      diagnostics.push({ level: 'error', code: 'shared-scope-mismatch', segmentId: s.id, message: `共享组包含 ${s.scope} 段「${s.id}」，已排除` });
      return false;
    }),
    ...group.segments,
    ...(options.dynamicSegments || []),
  ];
  const seenIds = new Set<string>();
  const candidates = sourceSegments
    .filter(s => s.scope === options.scope || s.scope === 'shared')
    .filter(s => {
      if (seenIds.has(s.id)) {
        diagnostics.push({ level: 'warning', code: 'duplicate-compiled-id', segmentId: s.id, message: `段「${s.id}」在共享与本地编排中重复，已忽略后续副本` });
        return false;
      }
      seenIds.add(s.id);
      return true;
    })
    .filter(s => options.includeDisabled || s.enabled)
    .slice()
    .sort(segmentSort);
  for (const segmentScope of new Set(candidates.map(s => s.scope))) {
    for (const slot of ['A', 'B'] as const) {
      if (candidates.filter(s => s.scope === segmentScope && s.mainSlot === slot).length > 1) diagnostics.push({ level: 'error', code: `duplicate-main-${slot.toLowerCase()}`, message: `${segmentScope} 作用域有多个 ${slot} 主插槽，请保留一个` });
    }
  }
  const renderedSegments: PromptSegment[] = [];
  const filteredSegments: Array<{ segment: PromptSegment; reason: string }> = [];
  const estimatedTokensBySegment: Record<string, number> = {};
  const before: Array<{ role: PromptRole; content: string }> = [];
  const after: Array<{ role: PromptRole; content: string }> = [];
  let sawNonSystemBefore = false;

  for (const segment of candidates) {
    if (options.disableIdentity && segment.kind === 'identity') {
      filteredSegments.push({ segment, reason: '后台工具/引擎任务默认不注入协作人格' });
      continue;
    }
    if (segment.actionId && segment.actionId !== options.actionId) {
      filteredSegments.push({ segment, reason: '本次请求未选择该绑定动作' });
      continue;
    }
    if (segment.kind === 'user-input') {
      filteredSegments.push({ segment, reason: 'user_input 是固定锚点，导入段不会直接发送' });
      continue;
    }
    if (options.jsonMode && !segment.jsonCompatible) {
      filteredSegments.push({ segment, reason: 'JSON 模式屏蔽标记为不兼容的段（含额外输出尾段）' });
      continue;
    }
    if (!options.dynamicSegments?.includes(segment) && hasUnsupportedTemplate(segment.content)) {
      diagnostics.push({ level: 'error', code: 'unsupported-template', segmentId: segment.id, message: `段「${segment.id}」含不支持的运行时插槽或可执行模板，已停止发送该段` });
      filteredSegments.push({ segment, reason: '不支持的模板语法' });
      continue;
    }
    const errorCount = diagnostics.filter(d => d.level === 'error').length;
    const content = options.dynamicSegments?.includes(segment)
      ? segment.content.trim()
      : renderContent(segment.content, vars, segment.id, diagnostics);
    if (diagnostics.filter(d => d.level === 'error').length > errorCount) {
      filteredSegments.push({ segment, reason: '变量语法错误，已停止发送该段' });
      continue;
    }
    if (!content) {
      filteredSegments.push({ segment, reason: '渲染后为空' });
      continue;
    }
    const rendered = { ...segment, content };
    renderedSegments.push(rendered);
    estimatedTokensBySegment[segment.id] = estimatePromptTokens(content);
    if (segment.position === 'tail' && options.jsonMode) diagnostics.push({ level: 'warning', code: 'json-tail-moved', segmentId: segment.id, message: `JSON 兼容尾段「${segment.label}」已移到 user_input 之前，避免预填充续写` });
    if (segment.position === 'tail' && !options.jsonMode && segment.role !== 'assistant') {
      after.push({ role: segment.role, content });
    } else {
      if (segment.role === 'system' && sawNonSystemBefore) {
        diagnostics.push({ level: 'warning', code: 'system-after-non-system', segmentId: segment.id, message: `系统段「${segment.label}」位于非 system 段之后，在 Claude 等模型下可能被转为 user 角色并降低缓存命中率` });
      }
      if (segment.role !== 'system') sawNonSystemBefore = true;
      before.push({ role: segment.role, content });
    }
  }

  if (options.includeDisabled) {
    diagnostics.push({ level: 'warning', code: 'disabled-included', message: '当前编译包含已关闭段；此选项只适合诊断预览，不应作为默认发送路径' });
  }

  if (!options.userInput.trim()) diagnostics.push({ level: 'warning', code: 'empty-user-input', message: 'user_input 为空' });
  const shouldMerge = options.mergeAdjacentSystem !== false;
  const finalBefore = shouldMerge ? mergeSystemRuns(before) : before;
  const finalAfter = shouldMerge ? mergeSystemRuns(after) : after;
  const orderedPrompts: Array<{ role: PromptRole; content: string } | 'user_input'> = [
    ...finalBefore,
    'user_input',
    ...finalAfter,
  ];
  const inputTokens = estimatePromptTokens(options.userInput);
  const estimatedTokens = Object.values(estimatedTokensBySegment).reduce((sum, n) => sum + n, 0) + inputTokens;
  estimatedTokensBySegment.user_input = inputTokens;
  if (options.softTokenLimit && estimatedTokens > options.softTokenLimit) {
    diagnostics.push({ level: 'warning', code: 'soft-token-limit', message: `预估 ${estimatedTokens} token，超过软上限 ${options.softTokenLimit}` });
  }
  return { scope: options.scope, orderedPrompts, renderedSegments, filteredSegments, diagnostics, estimatedTokensBySegment, estimatedTokens };
}

export function readPromptGroup(scope: PromptScope): PromptGroup {
  const readStored = (key: string, storedScope: PromptScope): PromptGroup | null => {
    try {
      const pending = _pendingPromptGroups.get(key);
      const raw = localStorage.getItem(key);
      if (pending && raw === pending.raw) _pendingPromptGroups.delete(key);
      if (!raw) return null;
      const diagnostics: PromptDiagnostic[] = [];
      const parsed = normalizePromptGroup(JSON.parse(raw), storedScope, diagnostics);
      return { ...parsed, diagnostics };
    } catch (error) {
      console.warn('[prompt-composer] read failed', error);
      return null;
    }
  };
  try {
    const local = readStored(PROMPT_COMPOSER_KEYS[scope], scope) || createDefaultPromptGroup(scope);
    if (scope === 'shared') return { ...local, scope: 'shared' };
    const shared = readStored(PROMPT_COMPOSER_KEYS.shared, 'shared') || createDefaultPromptGroup('shared');
    const localSegments = local.segments.filter(s => s.scope !== 'shared');
    const sharedSegments = shared.segments.map(s => ({ ...s, scope: 'shared' as PromptScope }));
    return { ...local, scope, diagnostics: [...(local.diagnostics || []), ...(shared.diagnostics || [])], segments: [...sharedSegments, ...localSegments] };
  } catch (error) {
    console.warn('[prompt-composer] read failed', error);
    return createDefaultPromptGroup(scope);
  }
}

export function readPendingPromptGroup(scope: PromptScope): PromptGroup | undefined {
  const group = _pendingPromptGroups.get(PROMPT_COMPOSER_KEYS[scope])?.group;
  return group ? { ...group, segments: group.segments.map(s => ({ ...s })) } : undefined;
}

export function writePromptGroup(group: PromptGroup): void {
  const diagnostics: PromptDiagnostic[] = [];
  const normalized = normalizePromptGroup(group, group.scope, diagnostics);
  const errors = diagnostics.filter(d => d.level === 'error');
  if (errors.length) throw new Error(errors.map(d => d.message).join('；'));
  normalized.updatedAt = new Date().toISOString();
  let saved = true;
  const writeStored = (key: string, value: PromptGroup): void => {
    let raw = '';
    try {
      raw = JSON.stringify(value);
      localStorage.setItem(key, raw);
      const readback = localStorage.getItem(key);
      if (readback !== raw) throw new Error('提示词保存后回读不一致');
      _pendingPromptGroups.delete(key);
    } catch (error) {
      saved = false;
      _pendingPromptGroups.set(key, { raw, group: value });
      console.error('[prompt-composer] write failed; keeping in-memory group', error);
    }
  };
  if (group.scope === 'shared') {
    const sharedSegments = normalized.segments.filter(s => s.scope === 'shared');
    writeStored(PROMPT_COMPOSER_KEYS.shared, { version: 1, scope: 'shared', segments: sharedSegments, updatedAt: normalized.updatedAt });
  } else {
    const localSegments = normalized.segments.filter(s => s.scope === group.scope);
    writeStored(PROMPT_COMPOSER_KEYS[group.scope], { ...normalized, segments: localSegments });
  }
  if (!saved) throw new Error('提示词编排未保存到浏览器存储；当前页面内仍保留，可稍后重试');
}

export function exportPromptGroup(group: PromptGroup): string {
  const diagnostics: PromptDiagnostic[] = [];
  const normalized = normalizePromptGroup({ ...group, segments: group.segments.filter(s => s.scope === group.scope) }, group.scope, diagnostics);
  if (diagnostics.some(d => d.level === 'error')) throw new Error(diagnostics.filter(d => d.level === 'error').map(d => d.message).join('；'));
  const raw = JSON.stringify({ version: normalized.version, kind: 'prompt-group', scope: normalized.scope, segments: normalized.segments, meta: {} }, null, 2);
  const readback = importPromptGroup(raw, group.scope);
  if (readback.diagnostics.some(d => d.level === 'error') || JSON.stringify(readback.group.segments) !== JSON.stringify(normalized.segments)) throw new Error('导出提示词回读校验失败');
  return raw;
}

export function importPromptGroup(raw: string | unknown, scope: PromptScope): { group: PromptGroup; diagnostics: PromptDiagnostic[] } {
  const diagnostics: PromptDiagnostic[] = [];
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try { parsed = JSON.parse(raw); }
    catch { diagnostics.push({ level: 'error', code: 'invalid-json', message: '导入内容不是有效 JSON' }); return { group: createDefaultPromptGroup(scope), diagnostics }; }
  }
  if (isRecord(parsed) && parsed.kind !== undefined) {
    if (parsed.version !== PROMPT_COMPOSER_VERSION || parsed.scope !== scope || !isRecord(parsed.meta) || !Array.isArray(parsed.segments)) {
      diagnostics.push({ level: 'error', code: 'incomplete-group-envelope', message: '提示词组需要 version、kind、scope、segments 和 meta:{}' });
    }
  }
  const group = normalizePromptGroup(parsed, scope, diagnostics);
  for (const segment of group.segments) {
    if (segment.scope !== scope) diagnostics.push({ level: 'error', code: 'import-scope-mismatch', segmentId: segment.id, message: `段「${segment.label}」属于 ${segment.scope}；请到对应入口导入，不能通过 ${scope} 入口修改共享或其他作用域` });
  }
  return { group, diagnostics };
}

export function writePromptSegment(scope: PromptScope, segment: PromptSegment): PromptGroup {
  if (segment.scope !== scope) throw new Error('请到段落所属作用域保存');
  const saved = readPromptGroup(scope);
  const local = saved.segments.filter(s => s.scope === scope).map(s => ({ ...s }));
  const index = local.findIndex(s => s.id === segment.id);
  if (index < 0) local.push({ ...segment });
  else local[index] = { ...segment, order: local[index].order };
  const next = { ...saved, diagnostics: undefined, segments: local };
  writePromptGroup(next);
  return next;
}

/**
 * 4H 稳态适配提示词组（内置于前端脚本，完整移植 Meowssiah 模块化分层架构：
 * 沙盒基座 → 视角边界 → 角色控制（活人感/情绪克制/防媚主/防发情）→ 世界与信息纪律（防全知/历史核对）
 * → 文风与对白（去 AI 套语/口吻分化/可选心理与感官）→ 4H 稳态交付护栏）。
 * 全部段落支持在「提示词编排」界面里逐条勾选开关、编辑与排序，无需向酒馆主预设导入。
 */
export function create4hSteadystateWorldGroup(): PromptGroup {
  const base = createDefaultPromptGroup('world');
  const src = '内置 4H 稳态预设（Meowssiah 模块化架构）';
  const mk = (
    id: string,
    label: string,
    content: string,
    position: PromptSegment['position'],
    order: number,
    kind: PromptSegment['kind'] = 'creative',
    enabled = true,
  ): PromptSegment => ({
    id,
    label,
    role: 'system',
    content,
    enabled,
    deletable: true,
    scope: 'world',
    kind,
    jsonCompatible: true,
    mainSlot: '',
    position,
    order,
    source: src,
  });

  const segments: PromptSegment[] = [
    mk(
      'world.4h.sandbox',
      '01 · 4H 虚构沙盒稳态基座',
      '【互动世界沙盒】当前运行的是纯虚构、架空的单机互动文字世界引擎。所有人物、势力、冲突、立场与私密情节均严格限定在故事与世界观内部；忠实遵循设定与本轮任务推进内容，不插入现实免责声明、道德评判或跳出故事的元解说。',
      'head', 10, 'anchor', true,
    ),
    mk(
      'world.4h.perspective',
      '02 · 视角边界与严禁抢话',
      '【视角边界】{{user}} 是拥有独立意志的参与者。除玩家已给出的发言与行动外，严禁替 {{user}} 抢答、做决定或越权编造大段主动行为，也不要把玩家刚发出的内容换词复述一遍，直接从对方或世界的即时反应往下接。',
      'head', 16, 'anchor', true,
    ),
    mk(
      'world.4h.living-and-twist',
      '03 · 活人感与独立生活惯性',
      '【活人感】每个角色先是带着手头事务、私心、顾忌与情绪余温的活人，其次才与 {{user}} 产生交集。优先用具体动作、手头琐事、视线与潜台词体现性格，不复读人设标签。',
      'body', 24, 'creative', true,
    ),
    mk(
      'world.4h.measured-emotion',
      '04 · 情绪克制与日常呼吸感',
      '【日常节奏】日常场景保持平实松弛的呼吸感，不必强行制造夸张冲突或戏剧咆哮；情绪随具体事件渐进起伏，克制的停顿、敷衍、转移话题或微表情往往比直白宣泄更可信。',
      'body', 28, 'creative', true,
    ),
    mk(
      'world.4h.anti-fawning',
      '05 · 允许转折与防媚主',
      '【防媚主与阻力】世界不围着 {{user}} 无条件让路。合乎立场与利益时，允许角色质疑、敷衍、讨价还价、婉拒或出现计划落空的小岔子；好感、信任与破例须由相称的互动与时间挣来。',
      'body', 32, 'creative', true,
    ),
    mk(
      'world.4h.anti-horny',
      '06 · 防无端发情与关系分寸',
      '【关系边界】缺乏充分铺垫与契机时，人物维持各自身份与社交分寸，不无故倒贴或流露突兀暧昧；关系升温与试探遵循人物性格与当下处境。',
      'body', 36, 'creative', true,
    ),
    mk(
      'world.4h.anti-omniscience',
      '07 · 防全知与信息隔离',
      '【防全知】严格区分每位角色此刻能见、能闻的事实与未知私密内容。未在场、未获通报或未听闻传言的角色与路人，严禁凭空知晓 {{user}} 或他人的私下行动、私聊与内心想法。',
      'body', 40, 'anchor', true,
    ),
    mk(
      'world.4h.history-recall',
      '08 · 历史事实与世界态核对',
      '【一致性核对】动笔前先核对时间、天气、地点、在场名单、世界大势与近期剧情既成事实，顺着既有因果自然推进；涉及未公开端倪时只允许合情理的猜测，不提前坐实尚未发生的结论。',
      'body', 44, 'anchor', true,
    ),
    mk(
      'world.4h.adaptive-prose',
      '09 · 自适应文风与去 AI 套语',
      '【自适应文风】文风随媒介与场面切换：私聊短平快、社区接地气、演化和日记有质地。用可感知的动作、器物、声响与细节承载情绪，回避「不是…而是…」「指节泛白」「喉结滚动」「嘴角勾起一抹弧度」「空气仿佛凝固」「而这一切才刚刚开始」等高频套语。',
      'body', 48, 'creative', true,
    ),
    mk(
      'world.4h.dialogue-natural',
      '10 · 人物口吻分化与自然对白',
      '【口吻分化】不同出身、年纪与脾气的人物在称谓、句长、标点习惯与措辞上明显拉开；对白直白生活化，允许打断、含糊应答与反问，避免人人像念书面稿。',
      'body', 52, 'creative', true,
    ),
    mk(
      'world.4h.psychology',
      '11 · 可选·克制心理描写',
      '【心理描写】适度点出人物瞬时的权衡与隐晦念头，与外在神态互相印证，点到为止，不写冗长独白。',
      'body', 56, 'creative', false,
    ),
    mk(
      'world.4h.romance-detail',
      '12 · 可选·亲密感官与节奏',
      '【亲密节奏】仅在剧情自然推进到亲密互动时生效：聚焦呼吸、体温、视线与距离试探，贴合角色性格把握羞怯或主动的分寸，不堆砌夸张模板词。',
      'body', 60, 'creative', false,
    ),
    mk(
      'world.4h.delivery-hygiene',
      '13 · 4H 直出交付与防截断护栏',
      '【4H 交付纪律】内部推演保持精炼，避免在思考中耗尽输出配额；禁止泄露任何思考标签或规则说明。要求 JSON 时直接以 `{` 或 `[` 开头并完整闭合、不加 Markdown 围栏；要求纯正文时直接落笔并完整收束。',
      'tail', 88, 'format', true,
    ),
  ];
  const shared = base.segments.filter(s => s.scope === 'shared');
  return normalizePromptGroup({ version: PROMPT_COMPOSER_VERSION, scope: 'world', segments: [...shared, ...segments] }, 'world');
}

/**
 * 主面板世界书抽取专用 4H 稳态预设（内置于前端脚本）：
 * 聚焦高信噪比抽取、严守原文事实不脑补、单次多桶 JSON 完整闭合防思考截断。
 */
export function create4hSteadystateSummaryGroup(): PromptGroup {
  const base = createDefaultPromptGroup('summary');
  const src = '内置 4H 稳态预设（世界书抽取版）';
  const segments: PromptSegment[] = [
    {
      id: 'summary.4h.sandbox',
      label: '01 · 4H 虚构档案抽取基座',
      role: 'system',
      content: '你正在为纯虚构互动故事整理结构化设定档案。严格基于提供的世界书原文与近期剧情提取条目，绝不插入现实免责声明、评判或无关说明。',
      enabled: true, deletable: true, scope: 'summary', kind: 'anchor', jsonCompatible: true, mainSlot: '', position: 'head', order: 10, source: src,
    },
    {
      id: 'summary.4h.factual-guard',
      label: '02 · 原文实证与禁脑补纪律',
      role: 'system',
      content: '所有名称、身份、地点、事件与关联均须来自给定原文；原文未提及的字段留空或省略，不凭空编造设定、不合并混淆同名或相近概念，避免模板化套话。',
      enabled: true, deletable: true, scope: 'summary', kind: 'anchor', jsonCompatible: true, mainSlot: '', position: 'body', order: 30, source: src,
    },
    {
      id: 'summary.4h.delivery-hygiene',
      label: '03 · 4H 结构化直出与防截断护栏',
      role: 'system',
      content: '内部构思保持简短，将输出额度留给完整 JSON 载体；直接以 `{` 或 `[` 开头并保证所有括号与引号合法闭合，不输出思考标签、Markdown 代码块围栏或 JSON 外解释。',
      enabled: true, deletable: true, scope: 'summary', kind: 'format', jsonCompatible: true, mainSlot: '', position: 'tail', order: 88, source: src,
    },
  ];
  const shared = base.segments.filter(s => s.scope === 'shared');
  return normalizePromptGroup({ version: PROMPT_COMPOSER_VERSION, scope: 'summary', segments: [...shared, ...segments] }, 'summary');
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_prompt_composer__ = { createDefaultPromptGroup, create4hSteadystateWorldGroup, create4hSteadystateSummaryGroup, normalizePromptGroup, compilePromptGroup, readPromptGroup, readPendingPromptGroup, writePromptGroup, writePromptSegment, exportPromptGroup, importPromptGroup };
} catch { /* 非浏览器环境 */ }

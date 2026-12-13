// 主面板提示词设置中心（3 分区：规则编排 / 提取风格与卡片模板 / 整包导入导出与最近请求）
import { esc, escAttr, qs, qs2, __doc, __sigOptCapture } from '../lib/dom-utils';
import { getRoot } from '../lib/tavern-api';
import { openModal2, closeModal2 } from '../lib/status-bar-bridge';
import { centerNav, registerCenterPage } from '../lib/settings-center';
import { MANAGED_CFG, AI_SUMMARY_SYSTEM_PROMPT, type ManagedKind, type AiSummaryPromptKind, type AiPromptConstraints } from '../lib/config';
import { getAllPrompts, getPrompt, savePrompt, deletePrompt, resetBuiltin, type PromptEntry } from '../lib/prompt-registry';
import {
  getAiStyleList, getAiStyleId, setAiStyleId, saveAiStyle, deleteAiStyle, resetAiStyle, isBuiltinStyle, getAiStyleSuffix,
  type AiStyle,
} from '../lib/ai-summary-store';
import {
  createDefaultPromptGroup, create4hSteadystateWorldGroup, create4hSteadystateSummaryGroup, readPromptGroup, readPendingPromptGroup, writePromptGroup, writePromptSegment, exportPromptGroup, importPromptGroup,
  compilePromptGroup, normalizePromptSegment, estimatePromptTokens, type PromptScope, type PromptRole, type PromptKind,
} from '../lib/prompt-composer';
import { thToast, thConfirm } from '../lib/world/ui-kit';

const toastr = {
  success: (message: string) => thToast(message, 'success'),
  warning: (message: string) => thToast(message, 'warn'),
  error: (message: string) => thToast(message, 'error'),
};

const PLACEHOLDER_HELP = [
  '{{条目原文}} — 必填，被选中世界书条目的正文',
  '{{自定义指令}} — 任务池里单任务的备注指令',
  '{{当前卡片名列表}} — 该类别本地已有卡片名',
  '{{角色名}} — 酒馆当前角色名',
  '{{最近剧情}} — 最近若干条聊天摘要',
];

const KINDS: AiSummaryPromptKind[] = ['location', 'event', 'stash-item', 'stash-skill', 'stash-status', 'stash-clothing'];
const ROLE_LABELS: Record<PromptRole, string> = { system: '系统规则', user: '用户输入', assistant: '助手示范' };
const KIND_LABELS: Record<PromptKind, string> = {
  identity: '协作人格',
  extraction: '提取规则',
  creative: '叙事准则',
  context: '上下文与边界',
  format: '输出格式',
  anchor: '前置引导',
  'user-input': '用户输入锚点',
  tail: '尾部追加',
  custom: '自定义',
};

function kindLabel(k: AiSummaryPromptKind): string {
  try { return MANAGED_CFG[k as ManagedKind].label; } catch { return k; }
}
function kindIcon(k: AiSummaryPromptKind): string {
  try { return MANAGED_CFG[k as ManagedKind].icon; } catch { return 'fa-solid fa-tag'; }
}
function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}
function estTokens(text: string): number {
  return estimatePromptTokens(text || '');
}

let _activeTab: 'composer' | 'templates' | 'backup' = 'composer';
const composerDrafts = new Map<PromptScope, ReturnType<typeof readPromptGroup>>();

export function openPromptSettings(): void {
  renderListPanel();
}

type WorldRequestBridge = {
  getLastRequestPreview?: () => unknown;
  getLastRequestResult?: () => unknown;
};

function getWorldRequestBridge(): WorldRequestBridge | null {
  try {
    const current = typeof window !== 'undefined' ? window : null;
    const candidates: any[] = [current, getRoot()];
    const seen = new Set<any>();
    for (const candidate of candidates) {
      if (!candidate || seen.has(candidate)) continue;
      seen.add(candidate);
      try {
        const bridge = candidate.__th_world_ai_chat__;
        if (bridge && (typeof bridge.getLastRequestPreview === 'function' || typeof bridge.getLastRequestResult === 'function')) return bridge;
      } catch { /* ignore */ }
    }
  } catch (error) { console.warn('[prompt-settings] 读取世界请求桥失败', error); }
  return null;
}

function readWorldRequestSnapshot(): { preview: any; result: any } {
  const bridge = getWorldRequestBridge();
  if (!bridge) return { preview: null, result: null };
  let preview: any = null;
  let result: any = null;
  try { preview = bridge.getLastRequestPreview?.() || null; } catch (error) { console.warn('[prompt-settings] 读取最近请求预览失败', error); }
  try { result = bridge.getLastRequestResult?.() || null; } catch (error) { console.warn('[prompt-settings] 读取最近请求结果失败', error); }
  return { preview, result };
}

function readSummaryRequestSnapshot(): { preview: any; result: any } {
  try {
    const snap = (window as any).__th_summary_last_request__ || (getRoot() as any)?.__th_summary_last_request__;
    if (snap && (snap.preview || snap.result)) return snap;
  } catch { /* ignore */ }
  return { preview: null, result: null };
}

function formatSnapshotJson(value: unknown): string {
  if (value == null) return '';
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function openRecentRequestModal(mode: 'world' | 'summary'): void {
  const snapshot = mode === 'summary' ? readSummaryRequestSnapshot() : readWorldRequestSnapshot();
  const title = mode === 'summary' ? '最近实际请求（主面板提取）' : '最近实际请求（世界套件）';
  if (!snapshot.preview && !snapshot.result) {
    openModal2(title, `<div style="padding:18px;color:var(--tx3);font-size:13px">当前还没有${mode === 'summary' ? '主面板总结' : '世界套件'}请求记录。先执行一次生成后再回来查看真实发送的消息顺序与原文。<div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="th-btn" data-pc-close>返回</button></div></div>`, { maxWidth: 'min(620px,94vw)' });
    qs2('[data-pc-close]')?.addEventListener('click', closeModal2);
    return;
  }
  const preview = snapshot.preview || {};
  const result = snapshot.result || {};
  const compiled = preview.compiled || {};
  const ordered = Array.isArray(compiled.orderedPrompts) ? compiled.orderedPrompts : [];
  const messages = ordered.map((item: any, index: number) => item === 'user_input'
    ? `${index + 1}. [user] ${preview.userInput || ''}`
    : `${index + 1}. [${item?.role || 'system'}] ${item?.content || ''}`).join('\n\n');
  const filtered = Array.isArray(compiled.filteredSegments)
    ? compiled.filteredSegments.map((item: any) => `${item.segment?.label || item.segment?.id || '段落'}：${item.reason || '已过滤'}`).join('\n')
    : '';
  const diagnostics = Array.isArray(compiled.diagnostics)
    ? compiled.diagnostics.map((item: any) => `${item.level === 'error' ? '错误' : '提醒'}：${item.message || item.code || ''}`).join('\n')
    : '';
  const tokenBySegment = compiled.estimatedTokensBySegment && typeof compiled.estimatedTokensBySegment === 'object'
    ? Object.entries(compiled.estimatedTokensBySegment).map(([key, value]) => `${key}: ≈${value} tok`).join('；')
    : '';
  const raw = result.raw == null ? '' : String(result.raw);
  const resultSummary = result.envelope != null ? formatSnapshotJson(result.envelope) : raw;
  const resultError = result.envelope && typeof result.envelope === 'object' && 'error' in result.envelope
    ? String((result.envelope as any).error || '') : '';
  const html = `<div style="padding:14px;display:grid;gap:10px;max-height:82vh;overflow:auto">
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:6px;font-size:12px;background:var(--bg2);padding:8px;border-radius:8px">
      <div>动作：${esc(String(preview.actionId || preview.promptId || '未标记'))}</div>
      <div>消息数：${ordered.length} 条</div>
      <div>总 token：≈${esc(String(compiled.estimatedTokens ?? '未知'))}</div>
      <div>时间：${esc(String(preview.createdAt || '未知'))}</div>
    </div>
    <div><b style="font-size:12px">实际发送消息（已合并静态 system 前缀）</b><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;background:var(--bg2);padding:8px;font-size:11px">${esc(messages || '无消息顺序')}</pre></div>
    <div><b style="font-size:12px">JSON Schema</b><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:160px;overflow:auto;background:var(--bg2);padding:8px;font-size:11px">${esc(formatSnapshotJson(preview.jsonSchema) || '本次请求为纯文本通道（未使用 JSON Schema）')}</pre></div>
    <div><b style="font-size:12px">分段 Token</b><div style="font-size:11px;color:var(--tx3);padding:4px 0">${esc(tokenBySegment || '无分段数据')}</div></div>
    ${diagnostics || filtered ? `<div><b style="font-size:12px">过滤与诊断</b><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:140px;overflow:auto;background:var(--bg2);padding:8px;font-size:11px">${esc([diagnostics, filtered].filter(Boolean).join('\n'))}</pre></div>` : ''}
    <div><b style="font-size:12px">最近返回结果</b><div style="font-size:11px;color:${resultError ? 'var(--crimson)' : 'var(--tx3)'};padding:4px 0">请求：${esc(String(result.requestId || '未知'))} · 尝试：${esc(String(result.attempt ?? 1))} · 重试：${esc(String(result.retryCount ?? 0))}${resultError ? ` · ${esc(resultError)}` : ''}</div><pre data-pc-last-raw style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:200px;overflow:auto;background:var(--bg2);padding:8px;font-size:11px">${esc(resultSummary || '暂无返回原文')}</pre></div>
    <details><summary style="font-size:12px">模型原始输出</summary><textarea readonly class="th-edit-textarea" rows="7" aria-label="模型原始输出" style="font-size:11px;font-family:monospace">${esc(raw || '暂无原文')}</textarea></details>
    <div style="display:flex;justify-content:flex-end;gap:8px"><button class="th-btn" data-pc-copy-raw ${raw ? '' : 'disabled'}>复制原文</button><button class="th-btn th-btn-primary" data-pc-close>返回</button></div>
  </div>`;
  openModal2(title, html, { maxWidth: 'min(900px,96vw)' });
  qs2('[data-pc-close]')?.addEventListener('click', closeModal2);
  qs2('[data-pc-copy-raw]')?.addEventListener('click', async () => {
    if (!raw) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('当前环境不支持自动复制，请展开手动复制');
      await navigator.clipboard.writeText(raw); toastr?.success?.('最近请求原文已复制');
    } catch (error) { toastr?.warning?.(error instanceof Error ? error.message : '复制失败'); }
  });
}

export function openPromptComposerEditor(scope: PromptScope): void {
  const localOnly = (g: ReturnType<typeof readPromptGroup>) => ({ ...g, segments: g.segments.filter(s => s.scope === scope).map(s => ({ ...s })) });
  let group = localOnly(composerDrafts.get(scope) || readPendingPromptGroup(scope) || readPromptGroup(scope));
  let savedSegments = localOnly(readPromptGroup(scope)).segments;
  const defaults = createDefaultPromptGroup(scope).segments;
  let firstRender = true;
  const owner = genId('pc');
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  const scopeLabel = scope === 'summary' ? '主面板·结构化提取' : scope === 'world' ? '世界套件·创作与推演' : '全局共享规则';
  const kinds: PromptKind[] = ['identity', 'extraction', 'creative', 'context', 'format', 'anchor', 'tail', 'custom'];
  const rootOf = () => { const r = qs2<HTMLElement>('.th-pc'); return r?.dataset.pcOwner === owner ? r : null; };
  const fingerprint = (s: typeof group.segments[number] | undefined) => s ? JSON.stringify(normalizePromptSegment(s, scope, s.order)) : '';
  const dirty = () => group.segments.map(fingerprint).join('\n') !== savedSegments.map(fingerprint).join('\n');
  const segmentDirty = (s: typeof group.segments[number]) => fingerprint(s) !== fingerprint(savedSegments.find(x => x.id === s.id));
  const segmentStatus = (s: typeof group.segments[number]) => {
    const saved = savedSegments.find(x => x.id === s.id);
    return `${defaults.some(x => x.id === s.id) ? '内置段' : '自定义段'} · ${saved ? (saved.enabled ? '已启用' : '已停用') : '未保存'}${segmentDirty(s) ? ' · 有未保存改动' : ''}${s.actionId ? ` · 仅动作 ${s.actionId}` : ''}`;
  };
  const readRows = () => {
    rootOf()?.querySelectorAll<HTMLElement>('.th-pc-row').forEach(row => {
      const s = group.segments.find(x => x.id === row.dataset.pcId); if (!s) return;
      const val = (field: string) => row.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-pc-field="${field}"]`);
      s.label = val('label')?.value.trim() || s.label; s.content = val('content')?.value || '';
      s.role = (val('role')?.value || 'system') as PromptRole; s.kind = (val('kind')?.value || 'custom') as PromptKind;
      s.position = (val('position')?.value || 'body') as typeof s.position;
      s.enabled = !!(val('enabled') as HTMLInputElement | null)?.checked;
      s.jsonCompatible = !!(val('jsonCompatible') as HTMLInputElement | null)?.checked;
    });
    composerDrafts.set(scope, localOnly(group));
  };
  const previewHtml = () => {
    const softLimit = scope === 'world' ? 18000 : 16000;
    const dynamicSegments = scope === 'summary' ? [{
      id: 'runtime.summary.business',
      label: '主面板字段体系与当前风格（运行时）',
      role: 'system' as PromptRole,
      content: AI_SUMMARY_SYSTEM_PROMPT + getAiStyleSuffix(),
      enabled: true,
      deletable: false,
      scope: 'summary' as PromptScope,
      kind: 'context' as PromptKind,
      jsonCompatible: true,
      mainSlot: '' as const,
      position: 'body' as const,
      order: 60,
    }] : [];
    const c = compilePromptGroup(group, {
      scope,
      userInput: scope === 'summary' ? '（本轮提取模板 + 约束 + 任务条目原文）' : '（本轮场景任务与用户输入）',
      jsonMode: true,
      disableIdentity: scope === 'summary',
      mergeAdjacentSystem: true,
      dynamicSegments,
      softTokenLimit: softLimit,
      sharedGroup: scope === 'shared' ? undefined : readPromptGroup('shared'),
      variables: scope === 'summary'
        ? { 角色名: '当前角色', 最近剧情: '（最近剧情摘要）', 当前卡片名列表: '（已有卡片名）', 条目原文: '（条目正文）', 自定义指令: '' }
        : { user: '主角', char: '角色' },
    });
    const preview = c.orderedPrompts.map((x, idx) => x === 'user_input'
      ? `消息 ${idx + 1} [user]\n${scope === 'summary' ? '（本轮提取模板 + 约束 + 任务条目原文）' : '（本轮场景任务与用户输入）'}`
      : `消息 ${idx + 1} [${x.role}]\n${x.content}`).join('\n\n──────────\n\n');
    const diag = [...c.diagnostics.map(x => `${x.level === 'error' ? '错误' : '提醒'}：${x.message}`), ...c.filteredSegments.map(x => `已跳过 ${x.segment.label}：${x.reason}`)].join('\n');
    const tokens = c.renderedSegments.map(s => `${s.label}：≈${c.estimatedTokensBySegment[s.id]}`).join('；');
    return `<div style="font-size:11px;color:var(--tx3)">合并后共 <b>${c.orderedPrompts.length}</b> 条消息 · 预估 ≈<b>${c.estimatedTokens}</b> token（软上限 ${softLimit}）<br>${esc(tokens)}</div><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px"><div style="flex:1 1 300px;min-width:0"><b style="font-size:12px">最终发送消息预览（静态系统段自动合并）</b><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto;font-size:11px;background:var(--bg2);padding:8px">${esc(preview)}</pre></div><div style="flex:1 1 200px;min-width:0"><b style="font-size:12px">编译诊断</b><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto;font-size:11px;background:var(--bg2);padding:8px">${esc(diag || '无编译问题')}</pre></div></div>`;
  };
  const confirm = (title: string, text: string, yes: () => void) => {
    openModal2(esc(title), `<div style="padding:16px;display:grid;gap:12px"><p style="font-size:13px">${esc(text)}</p><div style="display:flex;justify-content:flex-end;gap:8px"><button class="th-btn" data-pc-no>取消</button><button class="th-btn th-btn-primary" data-pc-yes>确定</button></div></div>`, { maxWidth: 'min(440px,94vw)' });
    qs2('[data-pc-no]')?.addEventListener('click', closeModal2);
    qs2('[data-pc-yes]')?.addEventListener('click', () => { closeModal2(); yes(); });
  };
  let guardDoc: Document | null = null;
  const release = () => { clearTimeout(previewTimer); guardDoc?.removeEventListener('click', clickGuard, true); guardDoc?.removeEventListener('keydown', keyGuard, true); guardDoc = null; };
  const close = () => {
    readRows();
    if (!dirty()) { composerDrafts.delete(scope); release(); closeModal2(); return; }
    confirm('关闭未保存草稿', '当前有未保存的编排改动，关闭后仅在当前页面暂存。确定关闭？', () => { release(); closeModal2(); });
  };
  const clickGuard = (e: Event) => {
    if (!rootOf()) { release(); return; }
    const t = e.target as HTMLElement; if (!t?.closest) return;
    if (t.closest('.th-modal-close-2') || t.matches('.th-modal-overlay-2')) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  };
  const keyGuard = (e: KeyboardEvent) => {
    if (!rootOf()) { release(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  };
  const transfer = (mode: 'import' | 'export') => {
    const importing = mode === 'import';
    let exported = '';
    try { if (!importing) exported = exportPromptGroup(group); }
    catch (error) { toastr?.error?.(error instanceof Error ? error.message : '导出校验失败'); return; }
    openModal2(importing ? '导入提示词组' : '导出提示词组', `<div style="padding:14px;display:grid;gap:10px"><div style="font-size:12px;color:var(--tx3)">仅作用于当前作用域（${esc(scopeLabel)}）；共享规则请在共享入口导入导出。</div><textarea class="th-edit-textarea" data-pc-transfer rows="14" ${importing ? '' : 'readonly'} style="font-family:monospace;font-size:12px">${esc(exported)}</textarea><pre data-pc-import-diag style="white-space:pre-wrap;font-size:12px"></pre><div style="display:flex;justify-content:flex-end;gap:8px"><button class="th-btn" data-pc-back>返回</button><button class="th-btn th-btn-primary" data-pc-apply>${importing ? '校验并导入草稿' : '复制 JSON'}</button></div></div>`, { maxWidth: 'min(760px,94vw)' });
    qs2('[data-pc-back]')?.addEventListener('click', closeModal2);
    qs2('[data-pc-apply]')?.addEventListener('click', async () => {
      const area = qs2<HTMLTextAreaElement>('[data-pc-transfer]'); if (!area) return;
      if (!importing) {
        try { if (!navigator.clipboard?.writeText) throw new Error('当前环境不支持自动复制，请手动复制'); await navigator.clipboard.writeText(area.value); toastr?.success?.('提示词 JSON 已复制'); }
        catch (e) { toastr?.warning?.(e instanceof Error ? e.message : '复制失败'); } return;
      }
      const result = importPromptGroup(area.value, scope);
      const diag = qs2<HTMLElement>('[data-pc-import-diag]'); if (diag) diag.textContent = result.diagnostics.map(x => `${x.level === 'error' ? '错误' : '提醒'}：${x.message}`).join('\n') || '校验通过';
      if (result.diagnostics.some(x => x.level === 'error')) return;
      const apply = () => { group = localOnly(result.group); composerDrafts.set(scope, localOnly(group)); render(); toastr?.success?.('已导入草稿，保存后生效'); };
      closeModal2(); if (dirty()) confirm('替换当前草稿', '导入将替换未保存草稿，确定继续？', apply); else apply();
    });
  };
  const render = () => {
    clearTimeout(previewTimer);
    const rows = group.segments.map((s, i) => `<section class="th-pc-row" data-pc-id="${escAttr(s.id)}" style="display:flex;flex-wrap:wrap;gap:6px;align-items:flex-start;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--bg2)">
      <span style="font-size:11px;color:var(--tx3);padding-top:8px">${i + 1}</span>
      <div style="display:grid;gap:5px;flex:1 1 240px;min-width:170px">
        <input aria-label="段落名称" class="th-edit-input" data-pc-field="label" value="${escAttr(s.label)}">
        <textarea aria-label="段落正文" class="th-edit-textarea" data-pc-field="content" rows="3" style="font-size:12px;line-height:1.5">${esc(s.content)}</textarea>
        <span style="font-size:10px;color:var(--tx3)">${esc(s.source || '用户自定义')} · ${esc(s.id)}${s.deletable ? '' : ' · 固定段'}</span>
      </div>
      <select aria-label="消息角色" class="th-edit-select" data-pc-field="role" style="flex:0 0 auto;min-width:104px">${(['system','user','assistant'] as PromptRole[]).map(r => `<option value="${r}"${r === s.role ? ' selected' : ''}>${ROLE_LABELS[r]}</option>`).join('')}</select>
      <select aria-label="段落类型" class="th-edit-select" data-pc-field="kind" style="flex:0 0 auto;min-width:112px">${kinds.map(k => `<option value="${k}"${k === s.kind ? ' selected' : ''}>${KIND_LABELS[k]}</option>`).join('')}</select>
      <select aria-label="段落位置" class="th-edit-select" data-pc-field="position" style="flex:0 0 auto;min-width:86px"><option value="head"${s.position === 'head' ? ' selected' : ''}>头部</option><option value="body"${s.position === 'body' ? ' selected' : ''}>正文</option><option value="tail"${s.position === 'tail' ? ' selected' : ''}>尾部</option></select>
      <label style="font-size:12px"><input type="checkbox" data-pc-field="enabled"${s.enabled ? ' checked' : ''}>启用</label>
      <label style="font-size:12px" title="勾选后该段会在 JSON 结构化请求中生效"><input type="checkbox" data-pc-field="jsonCompatible"${s.jsonCompatible ? ' checked' : ''}>用于 JSON</label>
      <div style="display:flex;flex-wrap:wrap;gap:4px;flex:1 1 100%;align-items:center"><span data-pc-row-status style="font-size:11px;color:var(--tx3)">${esc(segmentStatus(s))}</span><button class="th-btn th-btn-mini" data-pc-act="save-segment">保存本段</button><button class="th-btn th-btn-mini" data-pc-act="restore-segment"${defaults.some(x => x.id === s.id) ? '' : ' disabled'}>恢复默认</button><button class="th-btn th-btn-mini" data-pc-act="discard-segment"${savedSegments.some(x => x.id === s.id) ? '' : ' disabled'}>撤销草稿</button><button class="th-btn th-btn-mini" data-pc-act="up"${i === 0 ? ' disabled' : ''}>上移</button><button class="th-btn th-btn-mini" data-pc-act="down"${i === group.segments.length - 1 ? ' disabled' : ''}>下移</button><button class="th-btn th-btn-mini" data-pc-act="copy">复制</button><button class="th-btn th-btn-mini" data-pc-act="delete"${s.deletable ? '' : ' disabled'}>删除</button></div>
    </section>`).join('');
    const shared = scope === 'shared' ? '' : readPromptGroup('shared').segments.map(s => `<div style="font-size:11px;color:var(--tx3);padding:3px 4px">${esc(s.label)} · ${s.enabled ? '开启' : '关闭'}</div>`).join('');
    const varHint = scope === 'world'
      ? '世界套件支持 {{user}}（主角名）、{{char}}（当前角色名）与 {{random::选项A::选项B}}。动态场景、世界观包与时钟会在发送时置于静态规则之后以保持缓存命中。'
      : '主面板提取支持 {{角色名}}、{{最近剧情}}、{{当前卡片名列表}}、{{条目原文}}、{{自定义指令}}；静态规则段会自动合并为单条 system 消息发送。';
    const html = `<div class="th-pc" data-pc-owner="${owner}" style="padding:14px;display:flex;flex-direction:column;gap:10px;max-height:82vh;overflow:auto">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><b style="color:var(--pink)">规则编排 · ${esc(scopeLabel)}</b><span data-pc-status style="font-size:11px;color:var(--tx3)">${dirty() ? '草稿有修改，尚未保存' : '已保存'}</span></div>
      <div style="font-size:11px;color:var(--tx3);line-height:1.6">相邻的系统规则段会在发送时自动合并为单条缓存友好前缀；结构化任务直出纯业务 JSON，长文任务直出纯正文。</div>
      ${scope === 'shared' ? '' : `<details style="background:var(--bg2);padding:8px;border-radius:8px"><summary style="font-size:12px">全局共享规则（只读）</summary>${shared}<button class="th-btn th-btn-mini" data-pc-act="shared" style="margin-top:4px">编辑共享规则</button></details>`}
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="th-btn th-btn-mini" data-pc-act="add">新增段</button>${scope !== 'shared' ? '<button class="th-btn th-btn-mini th-btn-primary" data-pc-act="preset-4h" title="内置于前端脚本的 Meowssiah 模块化 4H 稳态预设，按模块逐条开关，无需导入酒馆">套用内置 4H 稳态预设</button>' : ''}<button class="th-btn th-btn-mini" data-pc-act="reset">恢复默认</button><button class="th-btn th-btn-mini" data-pc-act="export">导出</button><button class="th-btn th-btn-mini" data-pc-act="import">导入</button>${scope !== 'shared' ? '<button class="th-btn th-btn-mini" data-pc-act="recent">查看最近实际请求</button>' : ''}</div>
      <div style="display:flex;flex-direction:column;gap:6px">${rows || '<div style="font-size:12px;color:var(--tx3)">暂无本域段落；共享规则仍按开关生效。</div>'}</div>
      <details style="font-size:11px;color:var(--tx3)"><summary>变量与缓存说明</summary><div style="padding-top:4px">${esc(varHint)}</div></details>
      <div data-pc-preview>${previewHtml()}</div>
      <div style="display:flex;justify-content:flex-end;gap:8px"><button class="th-btn" data-pc-act="close">关闭</button><button class="th-btn th-btn-primary" data-pc-act="save">保存编排</button></div>
    </div>`;
    openModal2(`提示词编排 · ${scopeLabel}`, html, { maxWidth: 'min(980px,96vw)', replace: !firstRender, revive: render });
    firstRender = false; bind();
  };
  const bind = () => {
    const root = rootOf(); if (!root || root.dataset.pcBound === '1') return; root.dataset.pcBound = '1';
    if (!guardDoc) { guardDoc = root.ownerDocument; guardDoc.addEventListener('click', clickGuard, __sigOptCapture()); guardDoc.addEventListener('keydown', keyGuard, __sigOptCapture()); }
    const updatePreview = () => {
      const preview = root.querySelector<HTMLElement>('[data-pc-preview]'); if (preview) preview.innerHTML = previewHtml();
      const status = root.querySelector<HTMLElement>('[data-pc-status]'); if (status) status.textContent = dirty() ? '草稿有修改，尚未保存' : '已保存';
      root.querySelectorAll<HTMLElement>('.th-pc-row').forEach(row => {
        const s = group.segments.find(x => x.id === row.dataset.pcId);
        const statusEl = row.querySelector<HTMLElement>('[data-pc-row-status]');
        if (s && statusEl) statusEl.textContent = segmentStatus(s);
      });
    };
    root.addEventListener('input', () => {
      readRows(); clearTimeout(previewTimer);
      previewTimer = setTimeout(() => { if (rootOf() === root) updatePreview(); }, 120);
    });
    root.addEventListener('change', () => { clearTimeout(previewTimer); readRows(); updatePreview(); });
    root.addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pc-act]');
      const act = btn?.dataset.pcAct; if (!act || btn?.disabled) return; readRows();
      if (act === 'close') { close(); return; }
      if (act === 'save') {
        try { writePromptGroup(group); composerDrafts.delete(scope); release(); toastr?.success?.('提示词编排已保存'); closeModal2(); }
        catch (error) { console.error('[前端悬浮球V1] 提示词编排保存失败：', error); toastr?.error?.(error instanceof Error ? error.message : '保存失败'); } return;
      }
      if (act === 'shared') { openPromptComposerEditor('shared'); return; }
      if (act === 'recent') { openRecentRequestModal(scope === 'summary' ? 'summary' : 'world'); return; }
      if (act === 'import' || act === 'export') { transfer(act); return; }
      if (act === 'reset') { confirm('恢复默认编排', '将使用最新默认规则替换当前草稿（保存后生效）。确定继续？', () => { group = localOnly(createDefaultPromptGroup(scope)); composerDrafts.set(scope, localOnly(group)); render(); }); return; }
      if (act === 'preset-4h' && scope !== 'shared') {
        const desc = scope === 'world'
          ? '将载入内置于前端脚本的 13 段 Meowssiah 模块化 4H 稳态预设（沙盒基座、视角边界、活人感、情绪克制、防媚主、防发情、防全知、历史核对、去 AI 腔、口吻分化、可选心理/感官及防截断护栏），每段均可单独开关，点「保存编排」生效。确定继续？'
          : '将载入内置于前端脚本的 4H 世界书抽取稳态预设（虚构档案基座、原文实证禁脑补、结构化直出防截断），点「保存编排」生效。确定继续？';
        confirm('套用内置 4H 稳态预设（Meowssiah 模块化架构）', desc, () => {
          group = localOnly(scope === 'world' ? create4hSteadystateWorldGroup() : create4hSteadystateSummaryGroup());
          composerDrafts.set(scope, localOnly(group));
          render();
          toastr?.success?.('已载入内置 4H 模块化稳态预设草稿，点「保存编排」即可生效');
        });
        return;
      }
      if (act === 'add') group.segments.push({ id: genId('custom'), label: '新规则段', role: 'system', content: '', enabled: true, deletable: true, scope, kind: 'custom', jsonCompatible: true, mainSlot: '', position: 'body', order: group.segments.length, source: '用户自定义' });
      else {
        const id = btn?.closest<HTMLElement>('.th-pc-row')?.dataset.pcId;
        const index = group.segments.findIndex(s => s.id === id); if (index < 0) return;
        const s = group.segments[index];
        if (act === 'save-segment') {
          try {
            savedSegments = localOnly(writePromptSegment(scope, s)).segments;
            composerDrafts.set(scope, localOnly(group)); render(); toastr?.success?.('本段已保存');
          } catch (error) { toastr?.error?.(error instanceof Error ? error.message : '保存失败'); }
          return;
        }
        if (act === 'restore-segment' || act === 'discard-segment') {
          const original = (act === 'restore-segment' ? defaults : savedSegments).find(x => x.id === id);
          if (!original) return;
          confirm(act === 'restore-segment' ? '恢复本段默认' : '撤销本段草稿', `仅替换「${s.label}」的内容，保存后生效。`, () => {
            group.segments[index] = { ...original, order: s.order }; composerDrafts.set(scope, localOnly(group)); render();
          }); return;
        }
        if (act === 'copy') group.segments.splice(index + 1, 0, { ...s, id: genId('copy'), label: s.label + ' 副本', deletable: true, mainSlot: '', source: `复制自 ${s.id}` });
        if (act === 'delete' && s.deletable) { confirm('删除段落', `删除「${s.label}」？保存后生效。`, () => { group.segments = group.segments.filter(s => s.id !== id); group.segments.forEach((s, i) => { s.order = i; }); composerDrafts.set(scope, localOnly(group)); render(); }); return; }
        const dest = act === 'up' ? index - 1 : act === 'down' ? index + 1 : -1;
        if (dest >= 0 && dest < group.segments.length) { group.segments.splice(index, 1); group.segments.splice(dest, 0, s); }
      }
      group.segments.forEach((s, i) => { s.order = i; }); composerDrafts.set(scope, localOnly(group)); render();
    });
  };
  render();
}

// ==================== 整包导出/导入（编排 + 风格 + 提取模板）====================
function exportFullPromptPack(): string {
  return JSON.stringify({
    format: 'th-prompt-pack',
    version: 4,
    exportedAt: new Date().toISOString(),
    composer: {
      shared: readPromptGroup('shared').segments.filter(s => s.scope === 'shared'),
      summary: readPromptGroup('summary').segments.filter(s => s.scope === 'summary'),
      world: readPromptGroup('world').segments.filter(s => s.scope === 'world'),
    },
    activeStyleId: getAiStyleId(),
    styles: getAiStyleList().map(({ id, name, systemSuffix, builtin }) => ({ id, name, systemSuffix, builtin: !!builtin })),
    templates: getAllPrompts().map(({ id, kind, label, template, builtin, constraints }) => ({ id, kind, label, template, builtin, constraints })),
  }, null, 2);
}

function importFullPromptPack(raw: string): { summary: string } {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') throw new Error('无效的 JSON 配置包');
  let count = 0;
  if (parsed.composer && typeof parsed.composer === 'object') {
    for (const sc of ['shared', 'summary', 'world'] as PromptScope[]) {
      if (!Array.isArray(parsed.composer[sc])) continue;
      const res = importPromptGroup({ version: 1, kind: 'prompt-group', scope: sc, segments: parsed.composer[sc], meta: {} }, sc);
      if (!res.diagnostics.some(d => d.level === 'error')) {
        writePromptGroup(res.group);
        count++;
      }
    }
  }
  if (Array.isArray(parsed.styles)) {
    for (const s of parsed.styles) {
      if (s && s.id && s.name) { saveAiStyle({ id: String(s.id), name: String(s.name), systemSuffix: String(s.systemSuffix || ''), builtin: !!s.builtin }); count++; }
    }
  }
  if (typeof parsed.activeStyleId === 'string') setAiStyleId(parsed.activeStyleId);
  if (Array.isArray(parsed.templates)) {
    for (const t of parsed.templates) {
      if (t && t.id && t.kind && t.label && typeof t.template === 'string') {
        savePrompt({ id: String(t.id), kind: t.kind, label: String(t.label), template: t.template, builtin: !!t.builtin, constraints: t.constraints });
        count++;
      }
    }
  }
  return { summary: `已导入 ${count} 项提示词配置（含规则编排 / 风格 / 模板）` };
}

// ==================== 主面板（3 标签）====================
function renderListPanel(): void {
  const all = getAllPrompts();
  const builtins = all.filter(p => p.builtin);
  const customs = all.filter(p => !p.builtin);
  const styles = getAiStyleList();
  const activeSid = getAiStyleId();

  const promptRow = (p: PromptEntry) => `<div class="th-ps-row" data-id="${escAttr(p.id)}">
    <i class="${kindIcon(p.kind)}" style="color:var(--pink)"></i>
    <span class="th-ps-label">${esc(p.label)}</span>
    <span class="th-ps-tag">${p.builtin ? (p.overridden ? '内置·已改' : '内置') : '自定义'}</span>
    <span class="th-ps-kind">${esc(kindLabel(p.kind))}</span>
    <span class="th-ps-acts">
      <button class="th-btn th-btn-mini" data-ps-act="edit" data-id="${escAttr(p.id)}">编辑</button>
      <button class="th-btn th-btn-mini" data-ps-act="copy" data-id="${escAttr(p.id)}">复制</button>
      ${p.builtin
        ? (p.overridden ? `<button class="th-btn th-btn-mini" data-ps-act="reset" data-id="${escAttr(p.id)}">恢复默认</button>` : '')
        : `<button class="th-btn th-btn-mini" data-ps-act="del" data-id="${escAttr(p.id)}">删除</button>`}
    </span>
  </div>`;

  const STYLE_GROUPS: { label: string; ids: string[] }[] = [
    { label: '通用与档案', ids: ['default', 'concise', 'detailed', 'system-panel', 'serious'] },
    { label: '情绪与文风', ids: ['gentle', 'humor', 'hotblood', 'poetic', 'dark', 'thriller'] },
    { label: '东方题材', ids: ['xianxia', 'wuxia', 'xuanhuan', 'guofeng'] },
    { label: '幻想与科幻', ids: ['western-fantasy', 'scifi', 'cyberpunk', 'cthulhu'] },
  ];
  const optHtml = (s: typeof styles[number]) =>
    `<option value="${escAttr(s.id)}"${s.id === activeSid ? ' selected' : ''}>${esc(s.name)}${s.builtin ? (s.overridden ? '（已改）' : '') : '（自定义）'}</option>`;
  const groupedIds = new Set(STYLE_GROUPS.flatMap(g => g.ids));
  const styleOpts = STYLE_GROUPS.map(g => {
    const items = styles.filter(s => g.ids.includes(s.id));
    return items.length ? `<optgroup label="${escAttr(g.label)}">${items.map(optHtml).join('')}</optgroup>` : '';
  }).join('') + (() => {
    const rest = styles.filter(s => !groupedIds.has(s.id));
    return rest.length ? `<optgroup label="自定义与其他">${rest.map(optHtml).join('')}</optgroup>` : '';
  })();
  const tabBtn = (id: typeof _activeTab, label: string, icon: string) =>
    `<button class="th-btn th-btn-mini${_activeTab === id ? ' th-btn-primary' : ''}" data-ps-tab="${id}"><i class="${icon}"></i> ${label}</button>`;

  const tabComposer = `
    <div class="th-ps-sec" style="border-color:rgba(232,145,185,.35)">
      <div class="th-ps-sec-h"><i class="fa-solid fa-layer-group" style="color:var(--pink)"></i> 核心规则编排<span class="th-ps-sec-sub">静态前缀自动合并，后台引擎零人格直出，结构化任务输出纯 JSON</span></div>
      <div class="th-ps-sec-row" style="flex-wrap:wrap">
        <button class="th-btn th-btn-mini th-btn-primary" data-ps-act="composer-summary">编辑主面板提取规则</button>
        <button class="th-btn th-btn-mini" data-ps-act="composer-world">编辑世界套件规则</button>
        <button class="th-btn th-btn-mini" data-ps-act="composer-shared">编辑全局共享规则</button>
      </div>
    </div>`;

  const tabTemplates = `
    <div class="th-ps-sec">
      <div class="th-ps-sec-h"><i class="fa-solid fa-wand-sparkles" style="color:var(--pink)"></i> 提取风格<span class="th-ps-sec-sub">作用于 AI 总结与卡片润色</span></div>
      <div class="th-ps-sec-row" style="flex-wrap:wrap">
        <select id="th-ps-style" class="th-edit-select" style="flex:1;min-width:160px;max-width:280px;font-size:12px">${styleOpts}</select>
        <button class="th-btn th-btn-mini th-btn-primary" data-ps-act="style-new"><i class="fa-solid fa-plus"></i> 新建</button>
        <button class="th-btn th-btn-mini" data-ps-act="style-edit">编辑</button>
        <button class="th-btn th-btn-mini" data-ps-act="style-del">删除</button>
        <button class="th-btn th-btn-mini" data-ps-act="style-reset">恢复默认</button>
      </div>
    </div>
    <div class="th-ps-sec">
      <div class="th-ps-sec-h"><i class="fa-solid fa-pen-to-square" style="color:var(--pink)"></i> 6 类卡片提取模板<span class="th-ps-sec-sub">内置 ${builtins.length} 套 · 自定义 ${customs.length} 套</span>
        <button class="th-btn th-btn-mini th-btn-primary" data-ps-act="new" style="margin-left:auto"><i class="fa-solid fa-plus"></i> 新建</button>
      </div>
      <div class="th-ps-list" style="display:flex;flex-direction:column;gap:6px">
        <div style="font-size:12px;color:var(--tx3);margin-top:2px">内置模板</div>
        ${builtins.map(promptRow).join('')}
        <div style="font-size:12px;color:var(--tx3);margin-top:8px">自定义模板</div>
        ${customs.length ? customs.map(promptRow).join('') : '<div style="font-size:12px;color:var(--tx3);padding:6px 8px">（暂无，可从内置模板「复制」或点「新建」）</div>'}
      </div>
    </div>`;

  const tabBackup = `
    <div class="th-ps-sec">
      <div class="th-ps-sec-h"><i class="fa-solid fa-stethoscope" style="color:var(--pink)"></i> 最近实际请求审计<span class="th-ps-sec-sub">核查最终发给模型的真实消息顺序、Token 占用与模型原文</span></div>
      <div class="th-ps-sec-row" style="flex-wrap:wrap">
        <button class="th-btn th-btn-mini th-btn-primary" data-ps-act="recent-summary">查看主面板最近请求</button>
        <button class="th-btn th-btn-mini" data-ps-act="recent-world">查看世界套件最近请求</button>
      </div>
    </div>
    <div class="th-ps-sec">
      <div class="th-ps-sec-h"><i class="fa-solid fa-box-archive" style="color:var(--pink)"></i> 整包提示词导入 / 导出<span class="th-ps-sec-sub">一键打包全部规则编排、提取风格与 6 类模板</span></div>
      <div class="th-ps-sec-row" style="flex-wrap:wrap">
        <button class="th-btn th-btn-mini th-btn-primary" data-ps-act="pack-export">导出整包 JSON</button>
        <button class="th-btn th-btn-mini" data-ps-act="pack-import">导入整包 JSON</button>
      </div>
    </div>`;

  const html = `<div class="th-ps" style="padding:14px;display:flex;flex-direction:column;gap:12px;max-height:78vh;overflow:auto">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      ${tabBtn('composer', '规则编排', 'fa-solid fa-layer-group')}
      ${tabBtn('templates', '模板与风格', 'fa-solid fa-pen-to-square')}
      ${tabBtn('backup', '请求审计与备份', 'fa-solid fa-box-archive')}
    </div>
    ${_activeTab === 'composer' ? tabComposer : _activeTab === 'templates' ? tabTemplates : tabBackup}
    <div style="display:flex;justify-content:flex-end">
      <button class="th-btn" data-ps-act="close">关闭</button>
    </div>
  </div>`;
  openModal2('<i class="fa-solid fa-pen-to-square"></i> 提示词', html, { maxWidth: 'min(780px,94vw)', reset: true, revive: renderListPanel, nav: centerNav('prompt') });
  bindListEvents();
}

function selVal(id: string): string { return qs<HTMLSelectElement>(id)?.value || ''; }

function bindListEvents(): void {
  qs<HTMLSelectElement>('#th-ps-style')?.addEventListener('change', function (this: HTMLSelectElement) {
    setAiStyleId(this.value);
    toastr?.success?.('已切换提取风格');
  });
  qs('.th-ps')?.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const tabBtn = t.closest('[data-ps-tab]') as HTMLElement | null;
    if (tabBtn) {
      const next = tabBtn.getAttribute('data-ps-tab') as typeof _activeTab;
      if (next && next !== _activeTab) { _activeTab = next; renderListPanel(); }
      return;
    }
    const btn = t.closest('[data-ps-act]') as HTMLElement | null;
    if (!btn) return;
    const act = btn.getAttribute('data-ps-act');
    const id = btn.getAttribute('data-id') || '';
    switch (act) {
      case 'close': closeModal2(); return;
      case 'composer-summary': openPromptComposerEditor('summary'); return;
      case 'composer-world': openPromptComposerEditor('world'); return;
      case 'composer-shared': openPromptComposerEditor('shared'); return;
      case 'recent-summary': openRecentRequestModal('summary'); return;
      case 'recent-world': openRecentRequestModal('world'); return;
      case 'pack-export': openPackTransfer('export'); return;
      case 'pack-import': openPackTransfer('import'); return;
      // 模板
      case 'new': openEditor(null); return;
      case 'edit': if (id) openEditor(id); return;
      case 'copy': if (id) openEditor(id, true); return;
      case 'del': if (id) confirmDanger('删除自定义提示词', '删除后将从列表移除，确定继续？', () => { deletePrompt(id); toastr?.success?.('已删除模板'); renderListPanel(); }); return;
      case 'reset': if (id) confirmDanger('恢复内置提示词', '这会用最新默认内容替换当前修改，确定继续？', () => { resetBuiltin(id); toastr?.success?.('已恢复默认'); renderListPanel(); }); return;
      // 风格
      case 'style-new': openStyleEditor(null); return;
      case 'style-edit': { const sid = selVal('#th-ps-style'); if (!sid) { toastr?.warning?.('请先选择风格'); return; } openStyleEditor(sid); return; }
      case 'style-del': { const sid = selVal('#th-ps-style'); if (!sid) { toastr?.warning?.('请先选择风格'); return; } if (isBuiltinStyle(sid)) { toastr?.warning?.('内置风格不可删除，可点「恢复默认」'); return; } confirmDanger('删除自定义文风', '确定删除该自定义风格？', () => { deleteAiStyle(sid); toastr?.success?.('已删除风格'); renderListPanel(); }); return; }
      case 'style-reset': { const sid = selVal('#th-ps-style'); if (!sid || !isBuiltinStyle(sid)) { toastr?.warning?.('请选择一个内置风格'); return; } confirmDanger('恢复内置文风', '这会用内置默认内容替换当前修改，确定继续？', () => { resetAiStyle(sid); toastr?.success?.('已恢复默认风格'); renderListPanel(); }); return; }
    }
  });
}

function openPackTransfer(mode: 'export' | 'import'): void {
  const isImp = mode === 'import';
  const exported = isImp ? '' : exportFullPromptPack();
  openModal2(isImp ? '导入整包提示词' : '导出整包提示词', `<div style="padding:14px;display:grid;gap:10px">
    <div style="font-size:12px;color:var(--tx3)">${isImp ? '粘贴之前导出的整包提示词 JSON，将同步恢复编排规则、风格与模板。' : '包含全部规则编排、提取风格与 6 类模板，可复制备份。'}</div>
    <textarea class="th-edit-textarea" id="th-pack-ta" rows="14" ${isImp ? '' : 'readonly'} style="font-family:monospace;font-size:11px">${esc(exported)}</textarea>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn" id="th-pack-close">关闭</button>
      <button class="th-btn th-btn-primary" id="th-pack-go">${isImp ? '导入并应用' : '复制 JSON'}</button>
    </div>
  </div>`, { maxWidth: 'min(760px,94vw)' });
  qs2('#th-pack-close')?.addEventListener('click', closeModal2);
  qs2('#th-pack-go')?.addEventListener('click', async () => {
    const ta = qs2<HTMLTextAreaElement>('#th-pack-ta');
    if (!ta) return;
    if (!isImp) {
      try { await navigator.clipboard.writeText(ta.value); toastr?.success?.('整包提示词已复制'); }
      catch { toastr?.warning?.('请手动全选复制上方 JSON'); }
      return;
    }
    try {
      const res = importFullPromptPack(ta.value);
      toastr?.success?.(res.summary);
      closeModal2();
      renderListPanel();
    } catch (e) {
      toastr?.error?.(`导入失败：${e instanceof Error ? e.message : String(e)}`);
    }
  });
}

function confirmDanger(title: string, msg: string, onYes: () => void): void {
  void thConfirm({ title, message: msg, confirmText: '确定', cancelText: '取消', danger: true }).then(ok => {
    if (ok) onYes();
  });
}

// ==================== 模板编辑器 ====================
function openEditor(id: string | null, copyFrom = false): void {
  const src = id ? getPrompt(id) : null;
  const isBuiltinEdit = !!src && src.builtin && !copyFrom;
  const editId = (src && !copyFrom) ? src.id : '';
  const label = src ? (copyFrom ? src.label + ' 副本' : src.label) : '';
  const kind = src ? src.kind : 'location';
  const template = src ? src.template : '';
  const c: AiPromptConstraints = src?.constraints ? { ...src.constraints } : {};
  const title = id && !copyFrom ? '编辑提取模板' : (copyFrom ? '复制为自定义模板' : '新建提取模板');

  const kindOpts = KINDS.map(k => `<option value="${k}"${k === kind ? ' selected' : ''}>${esc(kindLabel(k))}</option>`).join('');
  const helpHtml = PLACEHOLDER_HELP.map(h => `<div style="font-size:11px;color:var(--tx3)">${esc(h)}</div>`).join('');
  const lockMeta = isBuiltinEdit;
  const html = `<div class="th-pe2" style="padding:14px;display:flex;flex-direction:column;gap:10px;max-height:80vh;overflow:auto">
    <div style="display:flex;align-items:center;gap:8px">
      <span style="font-weight:700;color:var(--pink)">${esc(title)}</span>
      ${lockMeta ? '<span style="font-size:11px;color:var(--tx3)">（内置模板可自由改写正文与约束，随时可恢复默认）</span>' : ''}
    </div>
    <label style="display:grid;gap:4px"><span style="font-size:13px">名称</span>
      <input id="th-pe2-label" class="th-edit-input" value="${escAttr(label)}" placeholder="如：悬疑风格地点提取" ${lockMeta ? 'disabled' : ''}></label>
    <label style="display:grid;gap:4px"><span style="font-size:13px">输出类别</span>
      <select id="th-pe2-kind" class="th-edit-select" ${lockMeta ? 'disabled' : ''}>${kindOpts}</select></label>
    <label style="display:grid;gap:4px"><span style="font-size:13px">模板 <span id="th-pe2-tok" style="font-size:11px;color:var(--tx3);font-weight:400">≈${estTokens(template)} token</span></span>
      <textarea id="th-pe2-template" class="th-edit-textarea" rows="11" style="font-family:monospace;font-size:12px;line-height:1.5">${esc(template)}</textarea></label>
    <div class="th-pe2-cons" style="display:flex;flex-direction:column;gap:6px;background:var(--bg3);border-radius:8px;padding:10px">
      <div style="font-size:12px;color:var(--tx2);font-weight:600"><i class="fa-solid fa-sliders" style="color:var(--pink)"></i> 提取约束（0 或留空 = 不限制）</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <label style="display:flex;align-items:center;gap:5px;font-size:12px">简介字数
          <input id="th-pe2-c-descmin" class="th-edit-input" type="number" min="0" value="${c.descMinChars || ''}" placeholder="下限" style="width:64px">
          <span style="color:var(--tx3)">~</span>
          <input id="th-pe2-c-desc" class="th-edit-input" type="number" min="0" value="${c.descMaxChars || ''}" placeholder="上限" style="width:64px"></label>
        <label style="display:flex;align-items:center;gap:5px;font-size:12px">单次最多条目
          <input id="th-pe2-c-items" class="th-edit-input" type="number" min="0" value="${c.maxItems || ''}" style="width:80px"></label>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:2px;background:var(--bg3);border-radius:8px;padding:8px 10px">
      <div style="font-size:12px;color:var(--tx2);font-weight:600">可用占位符</div>
      ${helpHtml}
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn" id="th-pe2-cancel">取消</button>
      <button class="th-btn th-btn-primary" id="th-pe2-save"><i class="fa-solid fa-floppy-disk"></i> 保存</button>
    </div>
  </div>`;
  openModal2(esc(title), html, { maxWidth: 'min(720px,94vw)' });

  const editorFingerprint = (): string => JSON.stringify({
    label: qs<HTMLInputElement>('#th-pe2-label')?.value || label,
    kind: qs<HTMLSelectElement>('#th-pe2-kind')?.value || kind,
    template: qs<HTMLTextAreaElement>('#th-pe2-template')?.value || '',
    descMin: qs<HTMLInputElement>('#th-pe2-c-descmin')?.value || '',
    descMax: qs<HTMLInputElement>('#th-pe2-c-desc')?.value || '',
    items: qs<HTMLInputElement>('#th-pe2-c-items')?.value || '',
  });
  const originalFingerprint = JSON.stringify({
    label,
    kind,
    template,
    descMin: c.descMinChars != null ? String(c.descMinChars) : '',
    descMax: c.descMaxChars != null ? String(c.descMaxChars) : '',
    items: c.maxItems != null ? String(c.maxItems) : '',
  });
  const dirty = () => editorFingerprint() !== originalFingerprint;
  const guardDoc = __doc;
  const releaseGuard = () => {
    guardDoc.removeEventListener('click', guardClick, true);
    guardDoc.removeEventListener('keydown', guardKey, true);
  };
  const requestClose = () => {
    if (dirty()) {
      confirmDanger('关闭未保存提示词', '当前模板有未保存修改，关闭后会丢失草稿。确定关闭吗？', () => { releaseGuard(); closeModal2(); });
      return false;
    }
    releaseGuard(); closeModal2(); return true;
  };
  const guardClick = (event: Event) => {
    if (!qs2('.th-pe2')) { releaseGuard(); return; }
    if (__doc.querySelector('.th-dlg-overlay:not([aria-hidden="true"])')) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.th-modal-close-2') && !target?.matches('.th-modal-overlay-2')) return;
    if (dirty()) { event.preventDefault(); event.stopImmediatePropagation(); requestClose(); }
    else releaseGuard();
  };
  const guardKey = (event: KeyboardEvent) => {
    if (!qs2('.th-pe2')) { releaseGuard(); return; }
    if (__doc.querySelector('.th-dlg-overlay:not([aria-hidden="true"])')) return;
    if (event.key !== 'Escape') return;
    if (dirty()) { event.preventDefault(); event.stopImmediatePropagation(); requestClose(); }
    else releaseGuard();
  };
  guardDoc.addEventListener('click', guardClick, __sigOptCapture());
  guardDoc.addEventListener('keydown', guardKey, __sigOptCapture());

  qs<HTMLTextAreaElement>('#th-pe2-template')?.addEventListener('input', function (this: HTMLTextAreaElement) {
    const tokEl = qs('#th-pe2-tok'); if (tokEl) tokEl.textContent = `≈${estTokens(this.value)} token`;
  });
  qs('#th-pe2-cancel')?.addEventListener('click', requestClose);
  qs('#th-pe2-save')?.addEventListener('click', () => {
    const newLabel = lockMeta ? label : (qs<HTMLInputElement>('#th-pe2-label')?.value || '').trim();
    const newKind = (lockMeta ? kind : (qs<HTMLSelectElement>('#th-pe2-kind')?.value as AiSummaryPromptKind)) || 'location';
    const newTemplate = qs<HTMLTextAreaElement>('#th-pe2-template')?.value || '';
    if (!newLabel) { toastr?.warning?.('请填名称'); return; }
    if (!newTemplate.includes('{{条目原文}}')) { toastr?.warning?.('模板必须含 {{条目原文}} 占位符'); return; }
    const numOf = (sel: string): number | undefined => { const v = parseInt(qs<HTMLInputElement>(sel)?.value || '', 10); return (Number.isFinite(v) && v > 0) ? v : undefined; };
    const constraints: AiPromptConstraints = { descMinChars: numOf('#th-pe2-c-descmin'), descMaxChars: numOf('#th-pe2-c-desc'), maxItems: numOf('#th-pe2-c-items') };
    if (constraints.descMinChars && constraints.descMaxChars && constraints.descMinChars > constraints.descMaxChars) {
      toastr?.warning?.('字数下限不能大于上限'); return;
    }
    const hasCons = constraints.descMinChars || constraints.descMaxChars || constraints.maxItems;
    if (isBuiltinEdit) {
      savePrompt({ id: editId, kind: newKind, label: newLabel, template: newTemplate, builtin: true, constraints: hasCons ? constraints : undefined });
    } else {
      const cid = editId || genId('custom');
      savePrompt({ id: cid, kind: newKind, label: newLabel, template: newTemplate, builtin: false, constraints: hasCons ? constraints : undefined });
    }
    toastr?.success?.('已保存');
    releaseGuard(); closeModal2();
  });
}

// ==================== 风格编辑器 ====================
function openStyleEditor(id: string | null): void {
  const src = id ? getAiStyleList().find(s => s.id === id) || null : null;
  const isBuiltinEdit = !!src && src.builtin;
  const name = src ? src.name : '';
  const suffix = src ? src.systemSuffix : '';
  const title = id ? '编辑风格' : '新建风格';
  const html = `<div class="th-pe2" style="padding:14px;display:flex;flex-direction:column;gap:10px;max-height:80vh;overflow:auto">
    <div style="display:flex;align-items:center;gap:8px">
      <span style="font-weight:700;color:var(--pink)">${esc(title)}</span>
      ${isBuiltinEdit ? '<span style="font-size:11px;color:var(--tx3)">（内置风格可改写文风要求，随时可恢复默认）</span>' : ''}
    </div>
    <label style="display:grid;gap:4px"><span style="font-size:13px">风格名称</span>
      <input id="th-pe2-sname" class="th-edit-input" value="${escAttr(name)}" placeholder="如：古风笔记体" ${isBuiltinEdit ? 'disabled' : ''}></label>
    <label style="display:grid;gap:4px"><span style="font-size:13px">文风指令 <span id="th-pe2-stok" style="font-size:11px;color:var(--tx3);font-weight:400">≈${estTokens(suffix)} token</span></span>
      <textarea id="th-pe2-ssuffix" class="th-edit-textarea" rows="6" style="font-size:12px;line-height:1.6" placeholder="【文风】用具体感官与短句描述，忠于原文事实，不堆砌套话。">${esc(suffix)}</textarea></label>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="th-btn" id="th-pe2-scancel">取消</button>
      <button class="th-btn th-btn-primary" id="th-pe2-ssave"><i class="fa-solid fa-floppy-disk"></i> 保存</button>
    </div>
  </div>`;
  openModal2(esc(title), html, { maxWidth: 'min(640px,94vw)' });
  const styleDirty = () => {
    const curName = isBuiltinEdit ? name : (qs<HTMLInputElement>('#th-pe2-sname')?.value || '');
    const curSuffix = qs<HTMLTextAreaElement>('#th-pe2-ssuffix')?.value || '';
    return curName !== name || curSuffix !== suffix;
  };
  const guardDoc = __doc;
  const releaseGuard = () => {
    guardDoc.removeEventListener('click', guardClick, true);
    guardDoc.removeEventListener('keydown', guardKey, true);
  };
  const requestClose = () => {
    if (styleDirty()) {
      confirmDanger('关闭未保存文风', '当前风格有未保存修改，关闭后会丢失草稿。确定关闭吗？', () => { releaseGuard(); closeModal2(); });
      return false;
    }
    releaseGuard(); closeModal2(); return true;
  };
  const guardClick = (event: Event) => {
    if (!qs2('.th-pe2')) { releaseGuard(); return; }
    if (__doc.querySelector('.th-dlg-overlay:not([aria-hidden="true"])')) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.th-modal-close-2') && !target?.matches('.th-modal-overlay-2')) return;
    if (styleDirty()) { event.preventDefault(); event.stopImmediatePropagation(); requestClose(); }
    else releaseGuard();
  };
  const guardKey = (event: KeyboardEvent) => {
    if (!qs2('.th-pe2')) { releaseGuard(); return; }
    if (__doc.querySelector('.th-dlg-overlay:not([aria-hidden="true"])')) return;
    if (event.key !== 'Escape') return;
    if (styleDirty()) { event.preventDefault(); event.stopImmediatePropagation(); requestClose(); }
    else releaseGuard();
  };
  guardDoc.addEventListener('click', guardClick, __sigOptCapture());
  guardDoc.addEventListener('keydown', guardKey, __sigOptCapture());
  qs<HTMLTextAreaElement>('#th-pe2-ssuffix')?.addEventListener('input', function (this: HTMLTextAreaElement) {
    const el = qs('#th-pe2-stok'); if (el) el.textContent = `≈${estTokens(this.value)} token`;
  });
  qs('#th-pe2-scancel')?.addEventListener('click', requestClose);
  qs('#th-pe2-ssave')?.addEventListener('click', () => {
    const newName = isBuiltinEdit ? name : (qs<HTMLInputElement>('#th-pe2-sname')?.value || '').trim();
    const newSuffix = qs<HTMLTextAreaElement>('#th-pe2-ssuffix')?.value || '';
    if (!newName) { toastr?.warning?.('请填风格名称'); return; }
    const sid = isBuiltinEdit ? src!.id : (src?.id || genId('style'));
    const entry: AiStyle = { id: sid, name: newName, systemSuffix: newSuffix, builtin: isBuiltinEdit };
    saveAiStyle(entry);
    if (!isBuiltinEdit) setAiStyleId(sid);
    toastr?.success?.('已保存风格');
    releaseGuard(); closeModal2();
  });
}

try {
  const w = (typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {})) as any;
  w.__th_prompt_settings__ = { openPromptSettings };
} catch (e) { void e; }

registerCenterPage('prompt', openPromptSettings);

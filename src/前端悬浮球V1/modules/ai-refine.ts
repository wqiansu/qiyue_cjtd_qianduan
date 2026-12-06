import { esc, escAttr, qs } from '../lib/dom-utils';
import { openModal2, closeModal2 } from '../lib/status-bar-bridge';
import { getRoot } from '../lib/tavern-api';
import { getManagedItems, addManagedItem, type ManagedItemV2 } from '../lib/managed-store';
import { MANAGED_CFG, type ManagedKind } from '../lib/config';
import { resolveGenerateApiConfig } from '../lib/preset-env';
import { stripThinkTags, parseRecoverableJson } from '../lib/json-envelope';
import { repairSummaryJson } from '../lib/ai-summary-schema';
import { sanitizeSamplingForModel } from '../lib/world/model-capabilities';
import {
  getAiStyleSuffix,
  getAiStyleList, getAiStyleId,
} from '../lib/ai-summary-store';

const REFINE_SYSTEM = `只改措辞与质感，不改硬事实。
1. 原有专有名称、归属关系、数字等级、使用条件、冷却代价与未决状态全部原样保留，绝不删减事实或补造冲突设定。
2. 忠实保留原文的亲密、冷峻、暴力或情绪尺度，不淡化、不拔高、不说教。
3. 用具体材质、动作、光影、声响与利落动词替代抽象形容词与套话，回避「不是…而是…」「仿佛…一般」「极其」「无比」「复杂的光芒」「值得一提的是」与工整三连排比。
4. 严格服从指定字数或口吻；直接输出改写正文，结构化 JSON 卡片保持原字段名与合法枚举输出纯 JSON，无寒暄、无标题、无解释、无代码围栏。`;

const REWRITE_TEXT_SYSTEM = `根据卡片名、当前内容与可选最近剧情，重写一段凝练、具体、可检索的中文简介。
1. 人物与地名用全名，忠于已有事实，不编造冲突设定，不把未完成事项写成既成结局。
2. 落到具体空间定位、材质用途、关键制约或可感氛围，剔除空泛修饰；除非另行指定字数，控制在 45～110 字。
3. 直接输出简介纯文本，无标题、无引号、无解释、无代码围栏。`;

const REWRITE_STASH_SYSTEM = `润色结构化 JSON 卡片：严格保留全部原有字段名、数值、枚举值与硬事实不变，仅提升文本字段的准确性、材质感与凝练度，杜绝套话与信息丢失。直接输出合法纯 JSON 对象，无解释、无代码围栏。`;

function resolveStyleSuffix(styleId?: string): string {
  if (styleId === undefined) return getAiStyleSuffix();
  return getAiStyleList().find(s => s.id === styleId)?.systemSuffix || '';
}
function buildRefineSystem(styleId?: string): string {
  return REFINE_SYSTEM + resolveStyleSuffix(styleId);
}

function renderStyleControls(): string {
  const styles = getAiStyleList();
  const activeSid = getAiStyleId();
  const styleOpts = styles.map(s =>
    `<option value="${escAttr(s.id)}"${s.id === activeSid ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  return `<div style="display:flex;gap:8px;flex-wrap:wrap;background:var(--bg3);border-radius:8px;padding:8px 10px">
    <label style="display:grid;gap:3px;flex:1;min-width:130px"><span style="font-size:12px;color:var(--tx2)"><i class="fa-solid fa-wand-sparkles"></i> 风格</span>
      <select id="th-aip-style" class="th-edit-select" style="font-size:12px">${styleOpts}</select></label>
  </div>`;
}
function readStyleId(): string { return qs<HTMLSelectElement>('#th-aip-style')?.value ?? getAiStyleId(); }

function getGenerateRaw(): ((cfg: any) => Promise<unknown>) | null {
  try {
    const w = window as any;
    if (typeof w.generateRaw === 'function') return w.generateRaw;
    const p = getRoot();
    if (p && typeof p.generateRaw === 'function') return p.generateRaw;
  } catch (e) { void e; }
  return null;
}
function getFn(name: string): any {
  try {
    const w = window as any;
    if (typeof w[name] === 'function') return w[name];
    const p = getRoot();
    if (p && typeof p[name] === 'function') return p[name];
  } catch (e) { void e; }
  return null;
}
function getRecentChatSummary(n = 5): string {
  try {
    const fn = getFn('getChatMessages');
    const lastIdFn = getFn('getLastMessageId');
    if (!fn) return '';
    const last = typeof lastIdFn === 'function' ? Number(lastIdFn()) : -1;
    const range = (last >= 0) ? `${Math.max(0, last - n + 1)}-${last}` : -1;
    const msgs = fn(range) as Array<{ name?: string; role?: string; message?: string }>;
    if (!Array.isArray(msgs)) return '';
    return msgs.map(m => { const who = m.name || m.role || '?'; const t = (m.message || '').replace(/\s+/g, ' ').trim(); return t ? `${who}：${t.slice(0, 200)}` : ''; }).filter(Boolean).join('\n');
  } catch (e) { void e; }
  return '';
}
function extractRawOutput(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object') return String((raw as any).content ?? (raw as any).message ?? JSON.stringify(raw));
  return String(raw ?? '');
}
function cleanProseOutput(raw: unknown): string {
  const s = stripThinkTags(extractRawOutput(raw))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*-->+\s*/g, '')
    .replace(/\s*<!--+\s*$/g, '')
    .replace(/^```(?:json|text|markdown)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  // 若仅剩无意义闭合符/标点（推理模型只输出思考块、正文缺失），按空串返回触发重试提示
  if (!s || /^[-–—>•*\s`<>!]+$/.test(s)) return '';
  return s;
}
function parseStashJsonOutput(raw: unknown): string {
  const parsed = parseRecoverableJson(extractRawOutput(raw), repairSummaryJson);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('返回内容不是有效的对象 JSON');
  }
  return JSON.stringify(parsed, null, 2);
}

export type RefineModalOptions = {
  curDesc?: string;
  initialMode?: 'refine' | 'rewrite';
  onApplyDraft?: (text: string) => void;
  onSaved?: () => void;
};

export function openRefineModal(kind: ManagedKind, name: string, opts?: RefineModalOptions): void {
  const item = getManagedItems(kind)[name];
  const sourceDesc = opts?.curDesc !== undefined ? opts.curDesc : (item?.desc || '');
  const cfg = MANAGED_CFG[kind] || { label: kind, icon: 'fa-solid fa-wand-magic-sparkles' };
  const isStash = kind.startsWith('stash-');
  const isStashJson = isStash && (() => {
    try { const v = JSON.parse(sourceDesc); return !!v && typeof v === 'object' && !Array.isArray(v); }
    catch { return false; }
  })();
  const mode: 'refine' | 'rewrite' = opts?.initialMode || (sourceDesc.trim() ? 'refine' : 'rewrite');

  const html = `<div class="th-refine" style="padding:14px;display:flex;flex-direction:column;gap:10px;max-height:80vh">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <span style="font-size:13px;color:var(--tx2)">卡片「<b>${esc(name)}</b>」（${esc(cfg.label)}）</span>
      <div style="display:inline-flex;gap:4px">
        <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;padding:3px 9px;border-radius:999px;border:1px solid var(--dv);cursor:pointer">
          <input type="radio" name="th-refine-mode" value="refine"${mode === 'refine' ? ' checked' : ''}> 润色当前
        </label>
        <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;padding:3px 9px;border-radius:999px;border:1px solid var(--dv);cursor:pointer">
          <input type="radio" name="th-refine-mode" value="rewrite"${mode === 'rewrite' ? ' checked' : ''}> 重新生成
        </label>
      </div>
    </div>
    <div style="font-size:12px;color:var(--tx3)">当前内容</div>
    <pre class="th-refine-cur" style="white-space:pre-wrap;word-break:break-word;font-size:12px;background:var(--bg2);border-radius:8px;padding:8px 10px;max-height:140px;overflow:auto;margin:0">${esc(sourceDesc || '(空)')}</pre>
    ${renderStyleControls()}
    <label style="display:flex;gap:6px;align-items:center;font-size:12px;color:var(--tx2);cursor:pointer">
      <input type="checkbox" id="th-refine-recent"> 结合最近剧情（最近 5 楼）
    </label>
    <label style="display:grid;gap:4px"><span style="font-size:13px">额外要求（可空）</span>
      <textarea id="th-refine-req" class="th-edit-textarea" rows="3" placeholder="如：补充感官细节 / 控制在 60 字内 / 改为冷静档案口吻"></textarea></label>
    <div class="th-refine-result-wrap" style="display:none;gap:4px;flex-direction:column">
      <span style="font-size:12px;color:var(--tx3)">生成结果（可微调后再填入或保存）</span>
      <textarea id="th-refine-result" class="th-edit-textarea" rows="5" style="font-size:12px"></textarea>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
      <button class="th-btn" id="th-refine-cancel" type="button">取消</button>
      <button class="th-btn th-btn-primary" id="th-refine-go" type="button"><i class="fa-solid fa-wand-magic-sparkles"></i> 开始生成</button>
      ${opts?.onApplyDraft ? `<button class="th-btn th-btn-primary" id="th-refine-fill" type="button" style="display:none"><i class="fa-solid fa-pen-to-square"></i> 填入编辑框</button>` : ''}
      <button class="th-btn" id="th-refine-apply" type="button" style="display:none"><i class="fa-solid fa-floppy-disk"></i> 直接保存卡片</button>
    </div>
  </div>`;
  openModal2(`<i class="${cfg.icon}"></i> AI 润色改写 · ${esc(name)}`, html, { maxWidth: 'min(680px,94vw)' });

  const normalizeResult = (): string | null => {
    let val = (qs<HTMLTextAreaElement>('#th-refine-result')?.value || '').trim();
    if (!val) { toastr?.warning?.('结果为空'); return null; }
    if (isStash && isStashJson) {
      try {
        const parsed = parseRecoverableJson(val, repairSummaryJson);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('非对象 JSON');
        val = JSON.stringify(parsed);
      } catch {
        toastr?.error?.('储藏间卡片内容不是有效 JSON，请修正后再写入');
        return null;
      }
    }
    return val;
  };

  qs('#th-refine-cancel')?.addEventListener('click', closeModal2);
  qs('#th-refine-go')?.addEventListener('click', () => {
    const picked = (qs<HTMLInputElement>('input[name="th-refine-mode"]:checked')?.value === 'rewrite') ? 'rewrite' : 'refine';
    void runRefineOrRewrite(kind, name, sourceDesc, isStash, isStashJson, picked);
  });
  qs('#th-refine-fill')?.addEventListener('click', () => {
    const val = normalizeResult();
    if (!val) return;
    closeModal2();
    opts?.onApplyDraft?.(val);
    toastr?.success?.('已填入编辑框，保存前可继续调整');
  });
  qs('#th-refine-apply')?.addEventListener('click', () => {
    const val = normalizeResult();
    if (!val) return;
    const cur = getManagedItems(kind)[name];
    const patch: ManagedItemV2 = { ...(cur || { desc: '', tags: [] }), desc: val };
    addManagedItem(kind, name, patch);
    opts?.onApplyDraft?.(val);
    toastr?.success?.('已直接保存到卡片');
    closeModal2();
    opts?.onSaved?.();
  });
}

async function runRefineOrRewrite(
  kind: ManagedKind,
  name: string,
  sourceDesc: string,
  _isStash: boolean,
  isStashJson: boolean,
  mode: 'refine' | 'rewrite',
): Promise<void> {
  const generateRaw = getGenerateRaw();
  if (!generateRaw) { toastr?.error?.('当前环境无 generateRaw 接口'); return; }
  const cfg = MANAGED_CFG[kind] || { label: kind };
  const req = (qs<HTMLTextAreaElement>('#th-refine-req')?.value || '').trim();
  const withRecent = !!qs<HTMLInputElement>('#th-refine-recent')?.checked;
  const recent = withRecent ? getRecentChatSummary(5) : '';
  const styleId = readStyleId();
  const goBtn = qs<HTMLButtonElement>('#th-refine-go');
  if (goBtn) { goBtn.disabled = true; goBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 生成中…'; }

  const sysPrompt = mode === 'refine'
    ? buildRefineSystem(styleId)
    : ((isStashJson ? REWRITE_STASH_SYSTEM : REWRITE_TEXT_SYSTEM) + resolveStyleSuffix(styleId));
  const userInput = [
    `【卡片类别】${cfg.label}${isStashJson ? '（结构化 JSON，保持原有字段名输出合法 JSON）' : ''}`,
    `【卡片名】${name}`,
    `【当前内容】\n${sourceDesc || '(空)'}`,
    recent ? `【最近剧情】\n${recent}` : '',
    req ? `【额外要求】${req}` : (mode === 'refine' ? '【额外要求】提升细节具体度与表达质感' : ''),
  ].filter(Boolean).join('\n\n');

  try {
    const apiCfg = resolveGenerateApiConfig();
    const genCfg: any = {
      user_input: userInput,
      ordered_prompts: [{ role: 'system', content: sysPrompt }, 'user_input'],
      should_silence: true,
    };
    if (apiCfg.custom_api) {
      genCfg.custom_api = sanitizeSamplingForModel(apiCfg.custom_api as Record<string, unknown>).customApi;
    }
    const ret = await generateRaw(genCfg);
    let cleaned = '';
    if (isStashJson) {
      try { cleaned = parseStashJsonOutput(ret); }
      catch {
        cleaned = cleanProseOutput(ret);
        toastr?.warning?.('返回内容不是有效 JSON，请检查后手动修正或重试');
      }
    } else {
      cleaned = cleanProseOutput(ret);
      if (mode === 'rewrite') cleaned = cleaned.replace(/^["“”']+|["“”']+$/g, '').trim();
    }
    if (!cleaned) {
      toastr?.warning?.('模型仅返回思考过程或正文为空，请点击「重新生成」重试');
      return;
    }
    const wrap = qs<HTMLElement>('.th-refine-result-wrap');
    const resEl = qs<HTMLTextAreaElement>('#th-refine-result');
    if (wrap) wrap.style.display = 'flex';
    if (resEl) resEl.value = cleaned;
    const fillBtn = qs<HTMLElement>('#th-refine-fill');
    if (fillBtn) fillBtn.style.display = '';
    const applyBtn = qs<HTMLElement>('#th-refine-apply');
    if (applyBtn) applyBtn.style.display = '';
    toastr?.success?.('生成完成，可编辑后填入或保存');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    toastr?.error?.(`生成失败：${msg}`);
  } finally {
    if (goBtn) { goBtn.disabled = false; goBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> 重新生成'; }
  }
}

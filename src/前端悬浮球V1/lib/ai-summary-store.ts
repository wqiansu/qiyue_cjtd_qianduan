// AI 总结 持久化层（任务池 + 自定义提示词 + 文风）。命令式、纯 localStorage，不引 Vue。
import { type AiSummaryPrompt, type AiSummaryPromptKind } from './config';

const LS_TASKPOOL = '_th_ai_taskpool_v1';
const LS_PROMPTS = '_th_ai_prompts_v1';
// 增量模式。记录每条世界书条目上次发送时的内容 hash，下次内容未变更则跳过。
const LS_INCR_MAP = '_th_ai_incr_map_v1';     // { "<book>::<entry>": "<hash>" }
const LS_INCR_ENABLED = '_th_ai_incr_enabled_v1'; // '1' | undefined

// ==================== 任务池 ====================

// 一个任务 = 一条世界书条目 + 选定的提示词（决定输出 kind）+ 可选自定义指令。
// task_id 由本层分配（addTask 时生成），用于统一发送时拼装 user_input 并回拆结果。
export type AiTask = {
  taskId: string;
  kind: AiSummaryPromptKind;        // 输出 kind（由选的提示词决定）
  promptId: string;                 // 用的提示词 id（内置或自定义）
  book: string;                     // 世界书名
  entryName: string;                // 条目名
  content: string;                  // 条目原文（发送时喂给 AI）
  customInstruction: string;        // 玩家给本任务的单条备注指令（可空）
};

function readTaskpool(): AiTask[] {
  try {
    const raw = localStorage.getItem(LS_TASKPOOL);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr as AiTask[] : [];
  } catch (e) { console.warn('[ai-summary] 读任务池失败', e); return []; }
}
function writeTaskpool(tasks: AiTask[]): void {
  try { localStorage.setItem(LS_TASKPOOL, JSON.stringify(tasks)); } catch (e) { console.warn('[ai-summary] 写任务池失败', e); }
}

let _taskSeq = 0;
function nextTaskId(): string {
  // 任务内自增序号 + 随机后缀，避免同会话重复；不依赖 Date.now（脚本环境受限时仍可用）
  _taskSeq += 1;
  return `t_${_taskSeq}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function getTasks(): AiTask[] { return readTaskpool(); }

export function addTask(task: Omit<AiTask, 'taskId'>): AiTask {
  const tasks = readTaskpool();
  const full: AiTask = { ...task, taskId: nextTaskId() };
  tasks.push(full);
  writeTaskpool(tasks);
  return full;
}

export function updateTask(taskId: string, patch: Partial<Omit<AiTask, 'taskId'>>): void {
  const tasks = readTaskpool();
  const idx = tasks.findIndex(t => t.taskId === taskId);
  if (idx >= 0) { tasks[idx] = { ...tasks[idx], ...patch }; writeTaskpool(tasks); }
}

export function removeTask(taskId: string): void {
  writeTaskpool(readTaskpool().filter(t => t.taskId !== taskId));
}

export function moveTask(taskId: string, dir: -1 | 1): void {
  const tasks = readTaskpool();
  const idx = tasks.findIndex(t => t.taskId === taskId);
  const j = idx + dir;
  if (idx < 0 || j < 0 || j >= tasks.length) return;
  [tasks[idx], tasks[j]] = [tasks[j], tasks[idx]];
  writeTaskpool(tasks);
}

export function clearTasks(): void { writeTaskpool([]); }

// ==================== 提取方案（存/载任务池预设）====================
const LS_PLANS = '_th_ai_plans_v1';
export type AiPlanTask = Omit<AiTask, 'taskId'>;
export type AiPlan = { id: string; name: string; tasks: AiPlanTask[] };

export function getPlans(): AiPlan[] {
  try {
    const raw = localStorage.getItem(LS_PLANS);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr as AiPlan[] : [];
  } catch (e) { console.warn('[ai-summary] 读方案失败', e); return []; }
}
function writePlans(list: AiPlan[]): void {
  try { localStorage.setItem(LS_PLANS, JSON.stringify(list)); } catch (e) { console.warn('[ai-summary] 写方案失败', e); }
}
export function savePlan(name: string, tasks: AiPlanTask[]): AiPlan {
  const list = getPlans();
  const plan: AiPlan = { id: `plan-${Date.now().toString(36)}`, name, tasks };
  const idx = list.findIndex(p => p.name === name);
  if (idx >= 0) list[idx] = plan; else list.push(plan);
  writePlans(list);
  return plan;
}
export function deletePlan(id: string): void {
  writePlans(getPlans().filter(p => p.id !== id));
}

// ==================== 自定义提示词 ====================

function readCustomPrompts(): AiSummaryPrompt[] {
  try {
    const raw = localStorage.getItem(LS_PROMPTS);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr as AiSummaryPrompt[] : [];
  } catch (e) { console.warn('[ai-summary] 读自定义提示词失败', e); return []; }
}
function writeCustomPrompts(p: AiSummaryPrompt[]): void {
  try { localStorage.setItem(LS_PROMPTS, JSON.stringify(p)); } catch (e) { console.warn('[ai-summary] 写自定义提示词失败', e); }
}

export function getCustomPrompts(): AiSummaryPrompt[] { return readCustomPrompts(); }

export function saveCustomPrompt(p: Omit<AiSummaryPrompt, 'isBuiltin'> & { isBuiltin?: boolean }): AiSummaryPrompt {
  const list = readCustomPrompts();
  const full: AiSummaryPrompt = { ...p, isBuiltin: false } as AiSummaryPrompt;
  const idx = list.findIndex(x => x.id === full.id);
  if (idx >= 0) list[idx] = full; else list.push(full);
  writeCustomPrompts(list);
  return full;
}

export function deleteCustomPrompt(id: string): void {
  writeCustomPrompts(readCustomPrompts().filter(p => p.id !== id));
}

// ==================== 增量模式（内容 hash 持久化）====================
// 简易 djb2 字符串 hash（无需密码学强度，仅用于判断内容是否变更）。脚本环境无 crypto，自实现。
export function contentHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h + text.charCodeAt(i)) | 0; // djb2，|0 保 32 位
  }
  return (h >>> 0).toString(36);
}

function readIncrMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LS_INCR_MAP);
    if (!raw) return {};
    const o = JSON.parse(raw);
    return o && typeof o === 'object' ? o as Record<string, string> : {};
  } catch (e) { console.warn('[ai-summary] 读增量记录失败', e); return {}; }
}
function writeIncrMap(m: Record<string, string>): void {
  try { localStorage.setItem(LS_INCR_MAP, JSON.stringify(m)); } catch (e) { console.warn('[ai-summary] 写增量记录失败', e); }
}

export function getIncrEnabled(): boolean { try { return localStorage.getItem(LS_INCR_ENABLED) === '1'; } catch { return false; } }
export function setIncrEnabled(on: boolean): void {
  try { if (on) localStorage.setItem(LS_INCR_ENABLED, '1'); else localStorage.removeItem(LS_INCR_ENABLED); } catch { /* ignore */ }
}

const LS_LAST_PROMPT = '_th_ai_last_prompt_v1';
export function getLastPromptId(): string { try { return localStorage.getItem(LS_LAST_PROMPT) || ''; } catch { return ''; } }
export function setLastPromptId(id: string): void {
  try { if (id) localStorage.setItem(LS_LAST_PROMPT, id); else localStorage.removeItem(LS_LAST_PROMPT); } catch { /* ignore */ }
}

const LS_LAST_DRILL = '_th_ai_last_drill_v1';
export function getLastDrillBook(): string { try { return localStorage.getItem(LS_LAST_DRILL) || ''; } catch { return ''; } }
export function setLastDrillBook(book: string | null): void {
  try { if (book) localStorage.setItem(LS_LAST_DRILL, book); else localStorage.removeItem(LS_LAST_DRILL); } catch { /* ignore */ }
}

// 判断该条目相对上次发送是否变更（无记录视为变更，需发送）
export function isIncrChanged(book: string, entryName: string, content: string): boolean {
  const m = readIncrMap();
  const key = `${book}::${entryName}`;
  return m[key] !== contentHash(content);
}

// 记录条目本次发送的 hash（发送成功后调用）
export function recordIncrSent(book: string, entryName: string, content: string): void {
  const m = readIncrMap();
  m[`${book}::${entryName}`] = contentHash(content);
  writeIncrMap(m);
}

export function clearIncrMap(): void { writeIncrMap({}); }

// ==================== 风格预设（8 内置 + 自定义 + override）====================
const LS_STYLE = '_th_ai_style_v1';
const LS_STYLES_CUSTOM = '_th_ai_styles_custom_v1';
const LS_STYLE_OVERRIDES = '_th_ai_style_overrides_v1';
export type AiStyle = { id: string; name: string; systemSuffix: string; builtin?: boolean };
export const AI_STYLES_BUILTIN: AiStyle[] = [
  { id: 'default', name: '默认（白描客观）', systemSuffix: '', builtin: true },
  { id: 'concise', name: '极简词条（低字数高密度）', systemSuffix: '\n\n【文风】极简档案风：删去修饰语和铺垫，只保留决定性事实、功能与约束，每条描述尽量压在一句以内。', builtin: true },
  { id: 'detailed', name: '详尽档案（多维留存）', systemSuffix: '\n\n【文风】详尽设定档案风：尽可能保留原文中的空间细节、材质特征、因果前提、使用条件与多方关联，行文分明有条理，不脑补原文未提事实。', builtin: true },
  { id: 'system-panel', name: '系统面板（条目数据感）', systemSuffix: '\n\n【文风】克制的系统面板口吻：以分号或短句切分核心属性、条件与副作用，读起来像利落的游戏检视窗，不写抒情句。', builtin: true },
  { id: 'dark', name: '冷峻暗黑', systemSuffix: '\n\n【文风】冷峻克制的暗调笔触：把重心放在隐患、磨损、代价与压迫感，用具体物象（潮气、锈迹、静默）交代氛围，不堆砌廉价恐怖形容词。', builtin: true },
  { id: 'humor', name: '轻巧冷幽默', systemSuffix: '\n\n【文风】克制的反差与冷幽默：主体描述保持清晰准确，评价字段可用一两句贴近原文细节的犀利吐槽收尾，避免过时网络烂梗和强行卖萌。', builtin: true },
  { id: 'serious', name: '严谨考据', systemSuffix: '\n\n【文风】史料/百科考据体：措辞精确、因果分明、情绪归零，按客观事实与限定条件陈述，不抒情、不卖关子。', builtin: true },
  { id: 'gentle', name: '温润日常', systemSuffix: '\n\n【文风】平和温润的日常笔触：多留心光线、温度与生活使用痕迹，语气舒缓自然，不刻意拔高煽情，也不弱化原文中的客观风险。', builtin: true },
  { id: 'hotblood', name: '明快张力', systemSuffix: '\n\n【文风】短句有力、动作感强的明快笔触：突出锋芒、速度与决断，删去拖沓虚词，但不虚夸原文未给出的战力层级。', builtin: true },
  { id: 'poetic', name: '克制文学', systemSuffix: '\n\n【文风】含蓄有节制的文学散文感：选一个精准的感官或环境切面带出余韵，讲究句式长短错落，严禁堆砌陈旧比喻。', builtin: true },
  { id: 'thriller', name: '悬疑留白', systemSuffix: '\n\n【文风】克制冷静的调查笔录感：点出原文已有的反常细节、信息缺口或潜藏矛盾，点到为止，不凭空编造反转。', builtin: true },
  { id: 'xianxia', name: '修真·清逸', systemSuffix: '\n\n【文风】清雅克制的东方修真志异语感：句式简练有古意，偏重境界制约、器物来历与因果讲究，不机械堆砌仙侠陈词。', builtin: true },
  { id: 'wuxia', name: '武侠·劲利', systemSuffix: '\n\n【文风】劲利干脆的江湖笔法：短句见骨，着眼招式路数、门第规矩与人情利害，如老江湖随口点破要害。', builtin: true },
  { id: 'xuanhuan', name: '东方奇幻·厚重', systemSuffix: '\n\n【文风】沉厚开阔的东方幻想志怪语感：交代渊源、禁忌与代价，气象稳重不浮夸，不擅自拔高原文实力设定。', builtin: true },
  { id: 'western-fantasy', name: '西幻·冒险日志', systemSuffix: '\n\n【文风】老练冒险者公会的检定手记口吻：看重材质工艺、法术制约、区域风险与实际盘缠价值，自然带些旧世界译文质感，不生硬套腔。', builtin: true },
  { id: 'scifi', name: '硬核科幻·观测档', systemSuffix: '\n\n【文风】冷静理性的技术观测记录：强调结构原理、能耗限制与异常参数，句式干练克制，不把非科幻原设硬改写成科技。', builtin: true },
  { id: 'cyberpunk', name: '赛博·街头黑话', systemSuffix: '\n\n【文风】冷硬带点街头讥诮的都市地下档口吻：盯紧实用价值、黑市流通、监控隐患与代价，不机械复读酸雨霓虹套话。', builtin: true },
  { id: 'guofeng', name: '古风·笔记体', systemSuffix: '\n\n【文风】明清笔记小品式的雅致白话：简淡典雅、言简意赅，兼顾可读性与古韵，不堆砌生僻词。', builtin: true },
  { id: 'cthulhu', name: '诡秘·调查档案', systemSuffix: '\n\n【文风】冷静克制的异常调查档案口吻：忠实记录目击现象、认知不适与未解矛盾，以平淡笔触衬出寒意，禁用廉价疯狂词堆砌。', builtin: true },
];
export const AI_STYLES = AI_STYLES_BUILTIN;

function readStyleOverrides(): Record<string, string> {
  try { const o = JSON.parse(localStorage.getItem(LS_STYLE_OVERRIDES) || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch { return {}; }
}
function writeStyleOverrides(m: Record<string, string>): void {
  try { localStorage.setItem(LS_STYLE_OVERRIDES, JSON.stringify(m)); } catch (e) { void e; }
}
function readCustomStyles(): AiStyle[] {
  try { const a = JSON.parse(localStorage.getItem(LS_STYLES_CUSTOM) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function writeCustomStyles(a: AiStyle[]): void {
  try { localStorage.setItem(LS_STYLES_CUSTOM, JSON.stringify(a)); } catch (e) { void e; }
}

export function getAiStyleList(): (AiStyle & { overridden?: boolean })[] {
  const ov = readStyleOverrides();
  const builtins = AI_STYLES_BUILTIN.map(s => ({ ...s, systemSuffix: ov[s.id] != null ? ov[s.id] : s.systemSuffix, overridden: ov[s.id] != null }));
  const customs = readCustomStyles().map(s => ({ ...s, builtin: false }));
  return [...builtins, ...customs];
}
export function getAiStyleId(): string {
  try { return localStorage.getItem(LS_STYLE) || 'default'; } catch { return 'default'; }
}
export function setAiStyleId(id: string): void {
  try { if (id && id !== 'default') localStorage.setItem(LS_STYLE, id); else localStorage.removeItem(LS_STYLE); } catch (e) { void e; }
}
export function getAiStyleSuffix(): string {
  const id = getAiStyleId();
  return getAiStyleList().find(s => s.id === id)?.systemSuffix || '';
}
export function saveAiStyle(s: AiStyle): void {
  if (AI_STYLES_BUILTIN.some(b => b.id === s.id)) {
    const m = readStyleOverrides(); m[s.id] = s.systemSuffix; writeStyleOverrides(m);
  } else {
    const list = readCustomStyles(); const idx = list.findIndex(x => x.id === s.id);
    if (idx >= 0) list[idx] = s; else list.push(s); writeCustomStyles(list);
  }
}
export function deleteAiStyle(id: string): void {
  writeCustomStyles(readCustomStyles().filter(s => s.id !== id));
  if (getAiStyleId() === id) setAiStyleId('default');
}
export function resetAiStyle(id: string): void {
  const m = readStyleOverrides(); if (id in m) { delete m[id]; writeStyleOverrides(m); }
}
export function isBuiltinStyle(id: string): boolean { return AI_STYLES_BUILTIN.some(s => s.id === id); }



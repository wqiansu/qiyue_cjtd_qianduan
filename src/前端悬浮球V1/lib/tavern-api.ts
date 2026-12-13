// 酒馆助手 API 封装层。
// 把对 window / TavernHelper / Mvu / getVariables / 世界书 API 的访问集中封装，
// 统一走“window 优先，回退 TavernHelper”的双路兜底。
// 全部为纯函数，无模块级可变状态。
// 类型 CharWorldbooks / WorldbookEntry / WorldbookUpdater / ReplaceWorldbookOptions
// 来自 @types/function/worldbook.d.ts（全局 ambient，无需 import）。
// ================================================================

export function getRoot(): any {
  try {
    const parentWindow = window.parent as any;
    if(parentWindow&&parentWindow!==window) return parentWindow;
  } catch(e) { void e; }
  return window as any;
}

/** The helper frame exports the context directly; the host exposes getContext(). */
export function getTavernChatId(): string {
  const read = (surface: any): string => {
    try {
      const context = typeof surface?.getContext === 'function' ? surface.getContext() : surface;
      const id = typeof context?.getCurrentChatId === 'function' ? context.getCurrentChatId() : context?.chatId;
      return typeof id === 'string' ? id.trim() : '';
    } catch { return ''; }
  };
  try {
    const local = read(typeof SillyTavern !== 'undefined' ? SillyTavern : null);
    if (local) return local;
  } catch { /* The host context below is also supported outside helper frames. */ }
  return read((window as any).SillyTavern) || read(getRoot()?.SillyTavern);
}

export function getHelper(): any {
  return (window as any).TavernHelper || getRoot().TavernHelper || {};
}

export function getMvu(): any {
  return (window as any).Mvu || getRoot().Mvu;
}

export function hasVariableApi(): boolean {
  return typeof (window as any).getVariables === 'function' || typeof getHelper().getVariables === 'function';
}

export function safeGetVariables(option: any): Record<string,any> {
  const localGet = (window as any).getVariables;
  if(typeof localGet==='function') return localGet(option);
  const helperGet = getHelper().getVariables;
  if(typeof helperGet==='function') return helperGet(option);
  throw new Error('getVariables is not available');
}

export function safeUpdateVariablesWith(updater: (variables: Record<string,any>) => Record<string,any>, option: any) {
  const localUpdate = (window as any).updateVariablesWith;
  if(typeof localUpdate==='function') return localUpdate(updater, option);
  const helperUpdate = getHelper().updateVariablesWith;
  if(typeof helperUpdate==='function') return helperUpdate(updater, option);
  throw new Error('updateVariablesWith is not available');
}

/** 读取酒馆当前聊天级变量中的指定槽位（仅 type:'chat'，绝不读写 MVU stat_data） */
export function readChatVariableSlot<T = unknown>(slotKey: string): T | null {
  try {
    if (!hasVariableApi()) return null;
    const vars = safeGetVariables({ type: 'chat' });
    if (!vars || typeof vars !== 'object') return null;
    return (slotKey in vars ? vars[slotKey] : null) as T | null;
  } catch {
    return null;
  }
}

/** 写入酒馆当前聊天级变量中的指定槽位（仅 type:'chat'，绝不触碰楼层 MVU stat_data） */
export function writeChatVariableSlot<T = unknown>(slotKey: string, value: T): boolean {
  try {
    if (!hasVariableApi()) return false;
    safeUpdateVariablesWith((vars) => ({ ...(vars || {}), [slotKey]: value }), { type: 'chat' });
    return true;
  } catch {
    return false;
  }
}

export function safeTriggerSlash(command: string) {
  const localTrigger = (window as any).triggerSlash;
  if(typeof localTrigger==='function') return localTrigger(command);
  const helperTrigger = getHelper().triggerSlash;
  if(typeof helperTrigger==='function') return helperTrigger(command);
}

export function safeGetCharWorldbookNames(characterName: 'current'): CharWorldbooks {
  const localGet = (window as any).getCharWorldbookNames;
  if(typeof localGet==='function') return localGet(characterName);
  const helperGet = getHelper().getCharWorldbookNames;
  if(typeof helperGet==='function') return helperGet(characterName);
  throw new Error('getCharWorldbookNames is not available');
}

export async function safeGetWorldbook(worldbookName: string): Promise<WorldbookEntry[]> {
  const localGet = (window as any).getWorldbook;
  if(typeof localGet==='function') return localGet(worldbookName);
  const helperGet = getHelper().getWorldbook;
  if(typeof helperGet==='function') return helperGet(worldbookName);
  throw new Error('getWorldbook is not available');
}

export async function safeUpdateWorldbookWith(worldbookName: string, updater: WorldbookUpdater, options?: ReplaceWorldbookOptions): Promise<WorldbookEntry[]> {
  const localUpdate = (window as any).updateWorldbookWith;
  if(typeof localUpdate==='function') return localUpdate(worldbookName, updater, options);
  const helperUpdate = getHelper().updateWorldbookWith;
  if(typeof helperUpdate==='function') return helperUpdate(worldbookName, updater, options);
  throw new Error('updateWorldbookWith is not available');
}

// 从人设文本温和提取性别线索（仅在玩家未手动填性别时作自动兜底；有歧义则返回空串）。
export function inferGenderFromPersona(text: string): string {
  const s = String(text || '').trim();
  if (!s) return '';
  const explicit = s.match(/(?:性别|gender)\s*[:：=]\s*([^\n，,。；;]{1,24})/i);
  if (explicit) {
    const val = explicit[1].trim();
    if (/女|\b(?:female|girl|woman)\b|she\/her/i.test(val) && !/男|\bmale\b/i.test(val)) return '女';
    if (/男|\b(?:male|boy|man)\b|he\/him/i.test(val) && !/女|\bfemale\b/i.test(val)) return '男';
    return val.slice(0, 12);
  }
  const hasFemale = /(?:^|[\s，,。；;（(])(?:女性|少女|女孩|女子|女生|师妹|师姐|大小姐|千金|女修|仙子|美少女|她是|身为女|女装|百合|she\/her)/i.test(s);
  const hasMale = /(?:^|[\s，,。；;（(])(?:男性|少年|男孩|男子|男生|师兄|师弟|少爷|公子|男修|他是|身为男|he\/him)/i.test(s);
  if (hasFemale && !hasMale) return '女';
  if (hasMale && !hasFemale) return '男';
  return '';
}

// 读取酒馆当前「玩家角色(persona)」名字、描述与推断性别。
// 优先通过 substitudeMacros 展开当前聊天/角色生效的 {{user}}/{{persona}}（支持单角色绑定 Persona），
// 再回落 SillyTavern.getContext() / name1 / power_user.persona_description，全部 window→getRoot 兜底。
export function getTavernUserPersona(): { name: string; description: string; gender: string } {
  const out = { name: '', description: '', gender: '' };
  const tryMacro = (host: any) => {
    const fn = host?.substitudeMacros || host?.TavernHelper?.substitudeMacros;
    if (typeof fn !== 'function') return;
    try {
      if (!out.name) {
        const u = String(fn('{{user}}') || '').trim();
        if (u && !/^\{\{.*\}\}$/.test(u)) out.name = u;
      }
      if (!out.description) {
        const p = String(fn('{{persona}}') || '').trim();
        if (p && !/^\{\{.*\}\}$/.test(p)) out.description = p;
      }
    } catch (e) { void e; }
  };
  try { tryMacro(window as any); } catch (e) { void e; }
  try { tryMacro(getRoot() as any); } catch (e) { void e; }

  const tryCtx = (st: any) => {
    if (!st) return;
    try { if (!out.name && typeof st.name1 === 'string') out.name = st.name1.trim(); } catch (e) { void e; }
    try {
      const ctx = typeof st.getContext === 'function' ? st.getContext() : null;
      if (ctx) {
        if (!out.name && typeof ctx.name1 === 'string') out.name = ctx.name1.trim();
        const pu = ctx.powerUserSettings || ctx.power_user;
        if (!out.description && pu && typeof pu.persona_description === 'string') out.description = pu.persona_description.trim();
      }
    } catch (e) { void e; }
  };
  try { tryCtx((window as any).SillyTavern); } catch (e) { void e; }
  try { const r = getRoot(); tryCtx(r?.SillyTavern); } catch (e) { void e; }
  // 兜底：power_user 直挂
  try {
    const pu = (window as any).power_user || (getRoot() as any)?.power_user;
    if (!out.description && pu && typeof pu.persona_description === 'string') out.description = pu.persona_description.trim();
  } catch (e) { void e; }
  out.gender = inferGenderFromPersona(out.description);
  return out;
}

export async function waitForVariableApi() {
  if(hasVariableApi()) return;
  await waitUntil(()=>hasVariableApi(), 150, 15000);
}

export function waitUntil(check: () => boolean, interval = 300, timeout = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    try { if (check()) { resolve(); return; } } catch { /* retry in interval */ }
    const start = Date.now();
    const t = setInterval(() => {
      try { if (check()) { clearInterval(t); resolve(); } else if (Date.now()-start>timeout) { clearInterval(t); reject(new Error('timeout')); } }
      catch (e) { if (Date.now()-start>timeout) { clearInterval(t); reject(new Error('timeout')); } }
    }, interval);
  });
}

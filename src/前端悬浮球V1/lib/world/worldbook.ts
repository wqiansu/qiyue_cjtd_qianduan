import { getRoot } from '../tavern-api';

function getFn<T = any>(name: string): T | null {
  try {
    const w = window as any;
    if (typeof w[name] === 'function') return w[name] as T;
    const r = getRoot() as any;
    if (r && typeof r[name] === 'function') return r[name] as T;
  } catch (e) { void e; }
  return null;
}

export type WbEntryLite = { uid: number; name: string; content: string; enabled: boolean; constant?: boolean };

// 当前角色卡主绑定世界书（优先取角色卡 primary → additional[0] → 已加载的「--此间天地」→ 首个可用世界书）。
export function getCurrentCardPrimaryWorldbook(): string {
  try {
    const cw = getFn<(c: string) => { primary: string | null; additional: string[] }>('getCharWorldbookNames')?.('current');
    if (cw?.primary) return cw.primary;
    if (cw?.additional && cw.additional.length && cw.additional[0]) return cw.additional[0];
  } catch (e) { void e; }
  const all = listWorldbookNames();
  if (all.includes('--此间天地')) return '--此间天地';
  return all[0] || '--此间天地';
}

// 所有世界书名（含全局/角色卡/聊天绑定的并集，去重）。
export function listWorldbookNames(): string[] {
  const names = new Set<string>();
  try {
    const all = getFn<() => string[]>('getWorldbookNames')?.() || [];
    all.forEach(n => n && names.add(n));
  } catch (e) { void e; }
  // 兜底：把当前角色卡/全局绑定的也并进来（有些环境 getWorldbookNames 只回已加载的）
  try {
    const g = getFn<() => string[]>('getGlobalWorldbookNames')?.() || [];
    g.forEach(n => n && names.add(n));
  } catch (e) { void e; }
  try {
    const cw = getFn<(c: string) => { primary: string | null; additional: string[] }>('getCharWorldbookNames')?.('current');
    if (cw) { if (cw.primary) names.add(cw.primary); (cw.additional || []).forEach(n => n && names.add(n)); }
  } catch (e) { void e; }
  return [...names];
}

// 某本世界书的条目（轻量）。异步：getWorldbook 返回 Promise；失败时区分返回 null 避免缓存脏空数组。
async function fetchWorldbookEntriesRaw(book: string): Promise<WbEntryLite[] | null> {
  const fn = getFn<(b: string) => Promise<any[]>>('getWorldbook');
  if (!fn || !book) return null;
  try {
    const entries = await fn(book);
    if (!Array.isArray(entries)) return null;
    return entries.map((e: any) => ({
      uid: Number(e?.uid ?? -1),
      name: String(e?.name ?? '') || `条目#${e?.uid ?? '?'}`,
      content: String(e?.content ?? ''),
      enabled: !!e?.enabled,
      constant: e?.strategy?.type === 'constant' || e?.constant === true,
    }));
  } catch (e) { void e; return null; }
}
export async function listWorldbookEntries(book: string): Promise<WbEntryLite[]> {
  return loadEntriesCached(book);
}

export function isWorldbookAvailable(): boolean {
  return !!getFn('getWorldbookNames') || !!getFn('getWorldbook');
}

// 选择以 `${book}<U+241F>${entryName}` 为 key（单元分隔符须可打印，NUL 会被 JSON 往返损坏成 U+FFFD）。
const KEY_SEP = '␟';
const LEGACY_SEPS = ['\u0000', '�'];
export function wbEntryKey(book: string, entry: string): string { return `${book}${KEY_SEP}${entry}`; }
export function parseWbEntryKey(key: string): { book: string; entry: string } {
  let i = key.indexOf(KEY_SEP);
  if (i < 0) { for (const sep of LEGACY_SEPS) { const j = key.indexOf(sep); if (j >= 0) { i = j; break; } } }
  if (i < 0) return { book: key, entry: '' };
  return { book: key.slice(0, i), entry: key.slice(i + 1) };
}
// 把任意(含历史损坏)key 规整成当前标准分隔符的 key。已是标准格式则原样返回。
export function normalizeEntryKey(key: string): string {
  if (key.indexOf(KEY_SEP) >= 0) return key;
  const { book, entry } = parseWbEntryKey(key);
  return entry ? wbEntryKey(book, entry) : key;
}

// 条目缓存：同一 sheet 内多次展开/勾选不重复请求；仅成功结果入缓存，并监听世界书/切聊事件自动失效。
const _entryCache: Record<string, WbEntryLite[]> = {};
const _inflightEntries = new Map<string, Promise<WbEntryLite[]>>();
let _cacheInvalidationBound = false;
function ensureCacheInvalidation(): void {
  if (_cacheInvalidationBound) return;
  try {
    const evOn = getFn<(ev: string, cb: () => void) => unknown>('eventOn');
    const w = (window as any);
    const r = getRoot() as any;
    const te = w?.tavern_events || r?.tavern_events;
    if (evOn && te) {
      const handles: unknown[] = [];
      for (const evName of [te.WORLDINFO_UPDATED, te.CHAT_CHANGED].filter(Boolean)) {
        handles.push(evOn(evName, () => clearEntryCache()));
      }
      if (handles.length) _cacheInvalidationBound = true;
      if (typeof window !== 'undefined') {
        const cleanup = () => {
          for (const h of handles) {
            try {
              if (typeof h === 'function') (h as () => void)();
              else if (h && typeof (h as { stop?: () => void }).stop === 'function') (h as { stop: () => void }).stop();
            } catch { /* ignore */ }
          }
          _cacheInvalidationBound = false;
          window.removeEventListener('pagehide', cleanup);
        };
        window.addEventListener('pagehide', cleanup);
      }
    }
  } catch { /* ignore */ }
}
let _cacheEpoch = 0;
export async function loadEntriesCached(book: string): Promise<WbEntryLite[]> {
  ensureCacheInvalidation();
  if (_entryCache[book]) return _entryCache[book];
  const pending = _inflightEntries.get(book);
  if (pending) return pending;
  const epoch = _cacheEpoch;
  const req = (async () => {
    const e = await fetchWorldbookEntriesRaw(book);
    if (e) {
      if (epoch === _cacheEpoch) _entryCache[book] = e;
      return e;
    }
    return [];
  })();
  _inflightEntries.set(book, req);
  try {
    return await req;
  } finally {
    if (_inflightEntries.get(book) === req) _inflightEntries.delete(book);
  }
}
export function clearEntryCache(): void {
  _cacheEpoch++;
  for (const k of Object.keys(_entryCache)) delete _entryCache[k];
  _inflightEntries.clear();
}

// 由「条目 key 列表」拼装注入文本（按书分组；显式绑定条目即使在酒馆主世界书中设为禁用也照常读取，避免逼迫玩家开启海量 DLC/地点污染主聊；若原书改名则自动兜底当前角色卡主世界书）。
// 跨卡隔离：若当前角色卡显式绑定了自己的世界书，而某条全局遗留绑定指向非当前卡也非全局启用的其它卡专属书（如切卡后残留的「--此间天地」），则自动跳过避免污染其它角色卡。
export async function buildInjectFromKeys(keys: string[]): Promise<string> {
  if (!keys.length) return '';
  const byBook: Record<string, Set<string>> = {};
  for (const k of keys) { const { book, entry } = parseWbEntryKey(normalizeEntryKey(k)); if (!book || !entry) continue; (byBook[book] ||= new Set()).add(entry); }
  let activeCardBooks: Set<string> | null = null;
  try {
    const cw = getFn<(c: string) => { primary: string | null; additional: string[] }>('getCharWorldbookNames')?.('current');
    if (cw && (cw.primary || (Array.isArray(cw.additional) && cw.additional.length))) {
      activeCardBooks = new Set<string>();
      if (cw.primary) activeCardBooks.add(cw.primary);
      for (const n of cw.additional || []) if (n) activeCardBooks.add(n);
      const globals = getFn<() => string[]>('getGlobalWorldbookNames')?.() || [];
      for (const g of globals) if (g) activeCardBooks.add(g);
    }
  } catch (e) { void e; }
  const primaryBook = getCurrentCardPrimaryWorldbook();
  const chunks: string[] = [];
  const missedNames = new Set<string>();
  for (const book of Object.keys(byBook)) {
    if (activeCardBooks && !activeCardBooks.has(book) && /此间天地/.test(book)) continue;
    try {
      const entries = await loadEntriesCached(book);
      const wanted = byBook[book];
      const matched = entries.filter(e => wanted.has(e.name));
      const matchedNames = new Set(matched.map(e => e.name));
      for (const name of wanted) {
        if (!matchedNames.has(name) && book !== primaryBook) missedNames.add(name);
      }
      const body = matched
        .map(e => String(e.content || '').trim())
        .filter(Boolean)
        .join('\n---\n');
      if (body) chunks.push(`【${book}】\n${body}`);
    } catch (e) { void e; }
  }
  // 兜底：若角色卡世界书被重命名，把未在旧书名命中的条目名自动在当前角色卡主绑定世界书中查找
  if (missedNames.size && primaryBook) {
    try {
      const primaryEntries = await loadEntriesCached(primaryBook);
      const fallbackBody = primaryEntries
        .filter(e => missedNames.has(e.name))
        .map(e => String(e.content || '').trim())
        .filter(Boolean)
        .join('\n---\n');
      if (fallbackBody) chunks.push(`【${primaryBook}】\n${fallbackBody}`);
    } catch (e) { void e; }
  }
  return chunks.join('\n\n');
}

// 按条目名跨所有世界书解析出引用（用于预设/地点自动绑定）。
// names 支持精确名或「包含匹配」（如传 "霜月仙宗设定" 命中同名条目；传 "甘霖天池" 命中所有含该串的地点条目）。
// 返回 { book, uid, name }[]，与 EvoWbRef 结构兼容；找不到则跳过。
export async function resolveWbRefsByName(names: string[], opts?: { contains?: boolean }): Promise<{ book: string; uid: number; name: string }[]> {
  if (!names.length || !isWorldbookAvailable()) return [];
  const books = listWorldbookNames();
  const out: { book: string; uid: number; name: string }[] = [];
  const seen = new Set<string>();
  for (const book of books) {
    let entries: WbEntryLite[];
    try { entries = await loadEntriesCached(book); } catch (e) { void e; continue; }
    for (const want of names) {
      for (const e of entries) {
        const hit = opts?.contains ? e.name.includes(want) : e.name === want;
        if (!hit) continue;
        const k = `${book}${KEY_SEP}${e.name}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ book, uid: e.uid, name: e.name });
      }
    }
  }
  return out;
}

// 识别「面向主聊 AI RP 的技术/格式/MVU 变量更新规则」常开条目：
// 世界书常开条目常混有状态栏模板、JSONPatch 变量更新规则、破限与正文字数格式要求，
// 引入世界 App 时默认过滤掉这类纯规则块，只保留世界观/势力/人物/地点/风土设定。
const RP_SYSTEM_NAME_RE = /(?:变量更新|更新规则|变量结构|MVU|initvar|状态栏|输出格式|格式规范|格式要求|标签规范|正文规范|写作规则|系统指令|破限|思维链|JSONPatch|UpdateVariable|StatusPlaceHolder|提示词规则)/i;
const RP_SYSTEM_BODY_RE = /<UpdateVariable>|<JSONPatch>|<StatusPlaceHolderImpl>|_\.(?:set|assign|insert|remove)\s*\(\s*['"]|stat_data\s*[[.]/i;

export function isRpSystemRuleEntry(entry: { name: string; content: string }): boolean {
  const name = String(entry?.name || '');
  const content = String(entry?.content || '');
  if (RP_SYSTEM_NAME_RE.test(name)) return true;
  if (RP_SYSTEM_BODY_RE.test(content)) return true;
  return false;
}

// 枚举当前角色卡绑定世界书（primary + additional）中已启用的常开（constant/蓝灯）条目。
export async function listCurrentCharConstantEntries(excludeSystemRules = true): Promise<Array<WbEntryLite & { book: string; key: string }>> {
  if (!isWorldbookAvailable()) return [];
  const books: string[] = [];
  try {
    const cw = getFn<(c: string) => { primary: string | null; additional: string[] }>('getCharWorldbookNames')?.('current');
    if (cw?.primary) books.push(cw.primary);
    if (Array.isArray(cw?.additional)) for (const b of cw.additional) if (b && !books.includes(b)) books.push(b);
  } catch (e) { void e; }
  if (!books.length) return [];
  const out: Array<WbEntryLite & { book: string; key: string }> = [];
  for (const book of books) {
    let entries: WbEntryLite[];
    try { entries = await loadEntriesCached(book); } catch { continue; }
    for (const e of entries) {
      if (!e.enabled || !e.constant) continue;
      if (!String(e.content || '').trim()) continue;
      if (excludeSystemRules && isRpSystemRuleEntry(e)) continue;
      out.push({ ...e, book, key: wbEntryKey(book, e.name) });
    }
  }
  return out;
}

// 按预算拼装当前角色卡常开设定条目（自动跳过已在 excludeKeys 中手动勾选的条目，避免重复）。
export async function buildCurrentCharConstantWbText(maxChars = 4000, excludeKeys?: Set<string>): Promise<string> {
  const limit = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : 4000;
  if (limit === 0) return '';
  const items = await listCurrentCharConstantEntries(true);
  if (!items.length) return '';
  const normEx = new Set<string>();
  if (excludeKeys) for (const k of excludeKeys) normEx.add(normalizeEntryKey(k));
  const chunks: string[] = [];
  let used = 0;
  for (const e of items) {
    if (normEx.has(e.key)) continue;
    const body = String(e.content || '').trim();
    if (!body) continue;
    const block = `【${e.book} · ${e.name}】\n${body}`;
    if (used + block.length > limit) {
      const rem = limit - used;
      if (rem >= 160) chunks.push(block.slice(0, rem - 1) + '…');
      break;
    }
    chunks.push(block);
    used += block.length + 2;
  }
  return chunks.join('\n\n');
}

// 调试挂载
try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_worldbook__ = {
    listWorldbookNames, listWorldbookEntries, isWorldbookAvailable, resolveWbRefsByName,
    listCurrentCharConstantEntries, buildCurrentCharConstantWbText, isRpSystemRuleEntry,
  };
} catch (e) { void e; }

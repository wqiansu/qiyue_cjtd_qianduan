// ============================================================================
// nsfw-toggle.ts — 前端主 Modal 顶栏「SFW / NSFW 一键切换」与受控范围编辑器
//
// 职责：
//   1. 默认受控范围严格对齐《此间天地V2》当前初始已开启的 45 条绿灯 NSFW 套组条目
//      （不含常驻世界观底座「NSFW档案」与默认关闭条目）；
//   2. 一键切换：若受控范围中存在已启用条目 → 一次性全关（切换至 SFW）；
//      若受控范围已全部关闭 → 一次性全开（切换至 NSFW）；
//   3. 范围编辑器（openModal2）：支持搜索、筛选（已纳入/NSFW相关/全部已开/全部条目）、
//      自由勾选增删受控条目、一键恢复默认 45 条、或从当前世界书抓取已开 NSFW 条目。
// ============================================================================
import { esc, escAttr, qs, qsa } from '../lib/dom-utils';
import { iconHtml } from '../lib/icons';
import { openModal2, closeModal2 } from '../lib/status-bar-bridge';
import { safeGetWorldbook, safeUpdateWorldbookWith, getRoot } from '../lib/tavern-api';
import { getCurrentCardPrimaryWorldbook, clearEntryCache } from '../lib/world/worldbook';
import { thToast } from '../lib/world/ui-kit';

export const NSFW_SCOPE_LS_KEY = '_th_nsfw_toggle_scope_v1';

/** 默认受控的 30 条核心绿灯 NSFW 套组条目（道具 4 + 体位 14 + 技巧 12；15 条 NSFW_玩法_* 默认关闭，按需在控制台手动勾选） */
export const DEFAULT_NSFW_TOGGLE_ENTRIES: readonly string[] = [
  // —— 4 卷道具 ——
  '[DLC]NSFW_道具_家具台架',
  '[DLC]NSFW_道具_约束具',
  '[DLC]NSFW_道具_感官配件',
  '[DLC]NSFW_道具_插入震动',
  // —— 14 卷体位 ——
  '[DLC]NSFW_体位_常规卧位',
  '[DLC]NSFW_体位_坐位骑乘',
  '[DLC]NSFW_体位_俯跪后入',
  '[DLC]NSFW_体位_站立悬抱',
  '[DLC]NSFW_体位_屈折开脚',
  '[DLC]NSFW_体位_体表贴磨',
  '[DLC]NSFW_体位_侍奉摆位',
  '[DLC]NSFW_体位_双女百合',
  '[DLC]NSFW_体位_体型差',
  '[DLC]NSFW_体位_常规绳缚',
  '[DLC]NSFW_体位_悬吊缚具',
  '[DLC]NSFW_体位_双穴多插',
  '[DLC]NSFW_体位_三人夹击',
  '[DLC]NSFW_体位_多人轮番',
  // —— 12 卷技巧 ——
  '[DLC]NSFW_技巧_口舌调情',
  '[DLC]NSFW_技巧_口腔深喉',
  '[DLC]NSFW_技巧_胸乳侍奉',
  '[DLC]NSFW_技巧_手交协同',
  '[DLC]NSFW_技巧_丝袜腿夹',
  '[DLC]NSFW_技巧_赤足足交',
  '[DLC]NSFW_技巧_敏感带',
  '[DLC]NSFW_技巧_拍打刺激',
  '[DLC]NSFW_技巧_指奸按压',
  '[DLC]NSFW_技巧_腔道控节',
  '[DLC]NSFW_技巧_生理诱导',
  '[DLC]NSFW_技巧_高潮细节',
];

// 旧版含 15 条玩法的 45 条默认快照：自动平滑迁至新版 30 条（玩法默认关闭防爆 Token）
const LEGACY_V2_45_DEFAULT_SET = new Set<string>([
  ...DEFAULT_NSFW_TOGGLE_ENTRIES,
  '[DLC]NSFW_玩法_体质开发',
  '[DLC]NSFW_玩法_女性自慰',
  '[DLC]NSFW_玩法_身份反差',
  '[DLC]NSFW_玩法_心理攻防',
  '[DLC]NSFW_玩法_室内暗侵',
  '[DLC]NSFW_玩法_户外露出',
  '[DLC]NSFW_玩法_日常插曲',
  '[DLC]NSFW_玩法_契约游戏',
  '[DLC]NSFW_玩法_桌游雅戏',
  '[DLC]NSFW_玩法_优雅支配',
  '[DLC]NSFW_玩法_轻度规训',
  '[DLC]NSFW_玩法_高压调教',
  '[DLC]NSFW_玩法_灵术滤镜',
  '[DLC]NSFW_玩法_替身幻阵',
  '[DLC]NSFW_玩法_事后余韵',
]);

// 旧版拆卷/精简前的 34 条绿灯快照：自动平滑升至新版 45 条
const LEGACY_V2_34_DEFAULT_SET = new Set<string>([
  '[DLC]NSFW_道具_家具与台架',
  '[DLC]NSFW_道具_感官与配件',
  '[DLC]NSFW_道具_插入与震动',
  '[DLC]NSFW_道具_约束具',
  '[DLC]NSFW_体位_体型差特化',
  '[DLC]NSFW_体位_俯跪与后入姿态',
  '[DLC]NSFW_体位_双穴同贯与多插',
  '[DLC]NSFW_体位_多人同场与轮番',
  '[DLC]NSFW_体位_屈折与极限开脚',
  '[DLC]NSFW_体位_常规卧坐与骑乘',
  '[DLC]NSFW_体位_站立与悬抱姿态',
  '[DLC]NSFW_体位_绳缚束缚体式',
  '[DLC]NSFW_体位_非插入与体表摩擦',
  '[DLC]NSFW_双女百合体位与情境',
  '[DLC]NSFW_技巧_口腔含吮与深喉吞吐',
  '[DLC]NSFW_技巧_口舌舔吻与外阴调情',
  '[DLC]NSFW_技巧_手交握捋与协同',
  '[DLC]NSFW_技巧_指奸抠探与深层敏感按压',
  '[DLC]NSFW_技巧_敏感带微操与拍打刺激',
  '[DLC]NSFW_技巧_胸乳侍奉微观技巧',
  '[DLC]NSFW_技巧_腔道紧缩与生理诱导',
  '[DLC]NSFW_技巧_足腿夹磨与织物摩擦',
  '[DLC]NSFW_技巧_高潮光谱与生理细节',
  '[DLC]NSFW_玩法_体质体液与自慰开发',
  '[DLC]NSFW_玩法_场景遮掩与露出',
  '[DLC]NSFW_玩法_契约游戏与互动',
  '[DLC]NSFW_玩法_强控惩戒与认知调教',
  '[DLC]NSFW_玩法_规训羞辱与服从任务',
  '[DLC]NSFW_玩法_身份反差与伦理',
  '[DLC]NSFW_玩法_余韵温存与次日清算',
  '[DLC]NSFW_玩法_真实插曲与微环境',
  '[DLC]NSFW_玩法_心理攻防与反差',
  '[DLC]NSFW_玩法_优雅BDSM与桌游引擎',
  '[DLC]NSFW_玩法_灵术奇幻与感官滤镜',
]);

// 旧版含「[DLC]NSFW_总目录」的 35 条默认快照：总目录已移除后自动平滑迁至新版 45 条
const LEGACY_V2_35_DEFAULT_SET = new Set<string>([
  '[DLC]NSFW_总目录',
  ...LEGACY_V2_34_DEFAULT_SET,
]);

// 旧版默认 34 条快照（6 蓝灯 + 28 绿灯）：用于识别「从未手动定制、仅自动落盘过旧默认范围」的存档并平滑升至新版 45 条
const LEGACY_V1_34_DEFAULT_SET = new Set<string>([
  '[DLC]NSFW_总控与叙事节奏',
  '肉体描写规则补充',
  '[DLC]NSFW_服装与丝袜特写',
  '[DLC]NSFW_呻吟拟声与淫语对白',
  '[DLC]NSFW_亲吻与口部侍奉专项',
  '[DLC]NSFW_总目录',
  '[DLC]NSFW_道具_家具与台架',
  '[DLC]NSFW_道具_感官与配件',
  '[DLC]NSFW_道具_插入与震动',
  '[DLC]NSFW_道具_约束具',
  '[DLC]NSFW_体位_体型差特化',
  '[DLC]NSFW_体位_俯跪与后入姿态',
  '[DLC]NSFW_体位_双穴同贯与多插',
  '[DLC]NSFW_体位_多人同场与轮番',
  '[DLC]NSFW_体位_屈折与极限开脚',
  '[DLC]NSFW_体位_常规卧坐与骑乘',
  '[DLC]NSFW_体位_站立与悬抱姿态',
  '[DLC]NSFW_体位_绳缚束缚体式',
  '[DLC]NSFW_体位_非插入与体表摩擦',
  '[DLC]NSFW_双女百合体位与情境',
  '[DLC]NSFW_技巧_口腔含吮与深喉吞吐',
  '[DLC]NSFW_技巧_口舌舔吻与外阴调情',
  '[DLC]NSFW_技巧_手交握捋与协同',
  '[DLC]NSFW_技巧_指奸抠探与深层敏感按压',
  '[DLC]NSFW_技巧_敏感带微操与拍打刺激',
  '[DLC]NSFW_技巧_胸乳侍奉微观技巧',
  '[DLC]NSFW_技巧_腔道紧缩与生理诱导',
  '[DLC]NSFW_技巧_足腿夹磨与织物摩擦',
  '[DLC]NSFW_玩法_体质体液与自慰开发',
  '[DLC]NSFW_玩法_场景遮掩与露出',
  '[DLC]NSFW_玩法_契约游戏与互动',
  '[DLC]NSFW_玩法_强控惩戒与认知调教',
  '[DLC]NSFW_玩法_规训羞辱与服从任务',
  '[DLC]NSFW_玩法_身份反差与伦理',
]);

const NSFW_NAME_RE = /nsfw|肉体描写|情趣|色情|性技巧|体位|侍奉|调教|呻吟|骚肉|百合|自慰|露出|羞辱/i;

// 旧版 NSFW 条目改名/拆分迁移表：兼容已保存过自定义范围的旧存档
const LEGACY_NSFW_RENAMES: Record<string, readonly string[]> = {
  '[DLC]NSFW_丝袜骚肉特写': ['[DLC]NSFW_服装与丝袜特写'],
  '[DLC]NSFW_服装特写': ['[DLC]NSFW_服装与丝袜特写'],
  '[DLC]NSFW_齁哦呻吟': ['[DLC]NSFW_呻吟拟声与淫语对白'],
  '[DLC]NSFW_口部侍奉拟声与符号规范': ['[DLC]NSFW_亲吻与口部侍奉专项'],
  '[DLC]NSFW_道具_家具与台架': ['[DLC]NSFW_道具_家具台架'],
  '[DLC]NSFW_道具_感官与配件': ['[DLC]NSFW_道具_感官配件'],
  '[DLC]NSFW_道具_插入与震动': ['[DLC]NSFW_道具_插入震动'],
  '[DLC]NSFW_体位_常规卧坐与骑乘': ['[DLC]NSFW_体位_常规卧位', '[DLC]NSFW_体位_坐位骑乘'],
  '[DLC]NSFW_体位_俯跪与后入姿态': ['[DLC]NSFW_体位_俯跪后入'],
  '[DLC]NSFW_体位_站立与悬抱姿态': ['[DLC]NSFW_体位_站立悬抱'],
  '[DLC]NSFW_体位_屈折与极限开脚': ['[DLC]NSFW_体位_屈折开脚'],
  '[DLC]NSFW_体位_非插入与体表摩擦': ['[DLC]NSFW_体位_体表贴磨', '[DLC]NSFW_体位_侍奉摆位'],
  '[DLC]NSFW_双女百合体位与情境': ['[DLC]NSFW_体位_双女百合'],
  '[DLC]NSFW_体位_体型差特化': ['[DLC]NSFW_体位_体型差'],
  '[DLC]NSFW_体位_绳缚束缚体式': ['[DLC]NSFW_体位_常规绳缚', '[DLC]NSFW_体位_悬吊缚具'],
  '[DLC]NSFW_体位_双穴同贯与多插': ['[DLC]NSFW_体位_双穴多插'],
  '[DLC]NSFW_体位_多人同场与轮番': ['[DLC]NSFW_体位_三人夹击', '[DLC]NSFW_体位_多人轮番'],
  '[DLC]NSFW_技巧_口舌舔吻与外阴调情': ['[DLC]NSFW_技巧_口舌调情'],
  '[DLC]NSFW_技巧_口腔含吮与深喉吞吐': ['[DLC]NSFW_技巧_口腔深喉'],
  '[DLC]NSFW_技巧_胸乳侍奉微观技巧': ['[DLC]NSFW_技巧_胸乳侍奉'],
  '[DLC]NSFW_技巧_手交握捋与协同': ['[DLC]NSFW_技巧_手交协同'],
  '[DLC]NSFW_技巧_足腿夹磨与织物摩擦': ['[DLC]NSFW_技巧_丝袜腿夹', '[DLC]NSFW_技巧_赤足足交'],
  '[DLC]NSFW_技巧_敏感带微操与拍打刺激': ['[DLC]NSFW_技巧_敏感带', '[DLC]NSFW_技巧_拍打刺激'],
  '[DLC]NSFW_技巧_指奸抠探与深层敏感按压': ['[DLC]NSFW_技巧_指奸按压'],
  '[DLC]NSFW_技巧_腔道紧缩与生理诱导': ['[DLC]NSFW_技巧_腔道控节', '[DLC]NSFW_技巧_生理诱导'],
  '[DLC]NSFW_技巧_高潮光谱与生理细节': ['[DLC]NSFW_技巧_高潮细节'],
  '[DLC]NSFW_玩法_体质体液与自慰开发': ['[DLC]NSFW_玩法_体质开发', '[DLC]NSFW_玩法_女性自慰'],
  '[DLC]NSFW_玩法_身份反差与伦理': ['[DLC]NSFW_玩法_身份反差'],
  '[DLC]NSFW_玩法_心理攻防与反差': ['[DLC]NSFW_玩法_心理攻防'],
  '[DLC]NSFW_玩法_场景遮掩与露出': ['[DLC]NSFW_玩法_室内暗侵', '[DLC]NSFW_玩法_户外露出'],
  '[DLC]NSFW_玩法_真实插曲与微环境': ['[DLC]NSFW_玩法_日常插曲'],
  '[DLC]NSFW_玩法_契约游戏与互动': ['[DLC]NSFW_玩法_契约游戏'],
  '[DLC]NSFW_玩法_优雅BDSM与桌游引擎': ['[DLC]NSFW_玩法_优雅支配', '[DLC]NSFW_玩法_桌游雅戏'],
  '[DLC]NSFW_玩法_规训羞辱与服从任务': ['[DLC]NSFW_玩法_轻度规训'],
  '[DLC]NSFW_玩法_强控惩戒与认知调教': ['[DLC]NSFW_玩法_高压调教'],
  '[DLC]NSFW_玩法_灵术奇幻与感官滤镜': ['[DLC]NSFW_玩法_灵术滤镜', '[DLC]NSFW_玩法_替身幻阵'],
  '[DLC]NSFW_玩法_余韵温存与次日清算': ['[DLC]NSFW_玩法_事后余韵'],
};

type ScopeStore = Record<string, string[]>;

function readScopeStore(): ScopeStore {
  try {
    const raw = localStorage.getItem(NSFW_SCOPE_LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as ScopeStore;
  } catch { /* ignore */ }
  return {};
}

function writeScopeStore(store: ScopeStore): void {
  try {
    localStorage.setItem(NSFW_SCOPE_LS_KEY, JSON.stringify(store));
  } catch { /* ignore */ }
}

/** 严格解析当前角色卡真实绑定的主世界书；若宿主 API 明确返回未绑定，绝不回退去改动其它卡的世界书 */
export function resolveActiveBoundWorldbook(): string | null {
  try {
    const win: any = typeof window !== 'undefined' ? window : null;
    const root: any = getRoot();
    const candidates = [
      win?.getCharWorldbookNames,
      win?.TavernHelper?.getCharWorldbookNames,
      root?.getCharWorldbookNames,
      root?.TavernHelper?.getCharWorldbookNames,
    ].filter(fn => typeof fn === 'function');
    if (candidates.length) {
      for (const fn of candidates) {
        try {
          const cw = fn('current');
          if (cw?.primary) return String(cw.primary).trim() || null;
          if (Array.isArray(cw?.additional) && cw.additional[0]) return String(cw.additional[0]).trim() || null;
        } catch { /* try next */ }
      }
      return null;
    }
  } catch { /* ignore */ }
  const fallback = getCurrentCardPrimaryWorldbook();
  return fallback || null;
}

/** 读取指定世界书的受控条目名列表；未自定义时默认返回 45 条初始已开 NSFW 条目 */
export function getNsfwToggleScope(book?: string, liveEntries?: WorldbookEntry[]): string[] {
  const targetBook = book || resolveActiveBoundWorldbook() || getCurrentCardPrimaryWorldbook();
  const store = readScopeStore();
  if (Array.isArray(store[targetBook])) {
    // 若调用方显式传入了 liveEntries 但为空（瞬时读取失败），避免无校验地改写本地已存 scope
    if (Array.isArray(liveEntries) && liveEntries.length === 0) {
      return Array.from(new Set(store[targetBook].map(s => String(s || '').trim()).filter(Boolean)));
    }
    const nameSet = Array.isArray(liveEntries) && liveEntries.length
      ? new Set(liveEntries.map(e => String(e?.name || '').trim()).filter(Boolean))
      : null;
    const migrated: string[] = [];
    for (const rawName of store[targetBook]) {
      const n = String(rawName || '').trim();
      if (!n) continue;
      if (n === '[DLC]NSFW_总目录' && (!nameSet || !nameSet.has(n))) continue;
      const expanded = LEGACY_NSFW_RENAMES[n];
      if (expanded && (!nameSet || (!nameSet.has(n) && expanded.some(t => nameSet.has(t))))) {
        for (const t of expanded) {
          if (!nameSet || nameSet.has(t)) migrated.push(t);
        }
      } else {
        migrated.push(n);
      }
    }
    const deduped = Array.from(new Set(migrated));
    // 若本地存档与任一旧版默认（v0/v1 34条、v2 35条、v2 34条）一致且当前世界书已含新版细分绿灯，则平滑迁至新版默认 45 条
    const rawNames = Array.from(new Set(store[targetBook].map(s => String(s || '').trim()).filter(Boolean)));
    const matchesSet = (arr: string[], target: Set<string>) =>
      arr.length === target.size && arr.every(n => target.has(n));
    const matchesLegacy =
      matchesSet(rawNames, LEGACY_V1_34_DEFAULT_SET) ||
      matchesSet(deduped, LEGACY_V1_34_DEFAULT_SET) ||
      matchesSet(rawNames, LEGACY_V2_35_DEFAULT_SET) ||
      matchesSet(rawNames, LEGACY_V2_34_DEFAULT_SET) ||
      matchesSet(rawNames, LEGACY_V2_45_DEFAULT_SET) ||
      matchesSet(deduped, LEGACY_V2_45_DEFAULT_SET);
    if (
      matchesLegacy &&
      (!nameSet || nameSet.has('[DLC]NSFW_体位_常规卧位'))
    ) {
      const upgraded = nameSet
        ? DEFAULT_NSFW_TOGGLE_ENTRIES.filter(n => nameSet.has(n))
        : [...DEFAULT_NSFW_TOGGLE_ENTRIES];
      if (upgraded.length) {
        setNsfwToggleScope(targetBook, upgraded);
        return upgraded;
      }
    }
    const changed =
      deduped.length !== store[targetBook].length ||
      deduped.some((v, idx) => v !== store[targetBook][idx]);
    if (changed) {
      setNsfwToggleScope(targetBook, deduped);
    }
    return deduped;
  }
  if (Array.isArray(liveEntries) && liveEntries.length) {
    const nameSet = new Set(liveEntries.map(e => String(e?.name || '').trim()).filter(Boolean));
    const matchedDefaults = DEFAULT_NSFW_TOGGLE_ENTRIES.filter(n => nameSet.has(n));
    if (matchedDefaults.length) return matchedDefaults;
    // 兼容其他角色卡：若不含此间天地默认 45 条，则默认识别该卡当前已启用的 NSFW 相关条目
    return liveEntries
      .filter(e => e?.enabled !== false && NSFW_NAME_RE.test(String(e?.name || '')))
      .map(e => String(e.name).trim())
      .filter(Boolean);
  }
  return [...DEFAULT_NSFW_TOGGLE_ENTRIES];
}

export function setNsfwToggleScope(book: string, entryNames: string[]): string[] {
  const clean = Array.from(new Set(entryNames.map(s => String(s || '').trim()).filter(Boolean)));
  const store = readScopeStore();
  store[book] = clean;
  writeScopeStore(store);
  return clean;
}

export function resetNsfwToggleScope(book: string): string[] {
  const store = readScopeStore();
  delete store[book];
  writeScopeStore(store);
  return [...DEFAULT_NSFW_TOGGLE_ENTRIES];
}

function isEntryConstant(entry: WorldbookEntry): boolean {
  const st = (entry as any)?.strategy;
  if (st && typeof st === 'object') return st.type === 'constant';
  return !!(entry as any)?.constant;
}

export type NsfwStatusSnapshot = {
  book: string;
  scope: string[];
  matchedTotal: number;
  enabledCount: number;
  blueCount: number;
  greenCount: number;
  mode: 'nsfw' | 'sfw' | 'empty';
};

let _busy = false;
let _lastStatus: NsfwStatusSnapshot | null = null;
let _editorSessionId = 0;

export async function inspectNsfwStatus(explicitBook?: string): Promise<NsfwStatusSnapshot> {
  const book = explicitBook !== undefined ? explicitBook : (resolveActiveBoundWorldbook() || '');
  if (!book) {
    const emptySnap: NsfwStatusSnapshot = { book: '', scope: [], matchedTotal: 0, enabledCount: 0, blueCount: 0, greenCount: 0, mode: 'empty' };
    _lastStatus = emptySnap;
    return emptySnap;
  }
  let entries: WorldbookEntry[] = [];
  try {
    entries = await safeGetWorldbook(book);
  } catch { /* ignore */ }
  const scope = getNsfwToggleScope(book, entries);
  const scopeSet = new Set(scope);
  let matchedTotal = 0;
  let enabledCount = 0;
  let blueCount = 0;
  let greenCount = 0;
  for (const e of entries) {
    if (!scopeSet.has(e.name)) continue;
    matchedTotal++;
    if (e.enabled) enabledCount++;
    if (isEntryConstant(e)) blueCount++;
    else greenCount++;
  }
  const mode: NsfwStatusSnapshot['mode'] = matchedTotal === 0 ? 'empty' : enabledCount > 0 ? 'nsfw' : 'sfw';
  const snap: NsfwStatusSnapshot = { book, scope, matchedTotal, enabledCount, blueCount, greenCount, mode };
  _lastStatus = snap;
  return snap;
}

function paintTopbarPill(snap: NsfwStatusSnapshot | null): void {
  const wrap = qs<HTMLElement>('.th-nsfw-pill');
  const btn = qs<HTMLButtonElement>('.th-nsfw-toggle-btn');
  if (!wrap || !btn) return;
  if (!snap) {
    wrap.dataset.mode = 'loading';
    btn.innerHTML = `${iconHtml('fa-fire')}<span class="th-nsfw-label">NSFW</span>`;
    return;
  }
  wrap.dataset.mode = snap.mode;
  if (snap.mode === 'empty') {
    if (!snap.book) {
      btn.innerHTML = `${iconHtml('fa-sliders')}<span class="th-nsfw-label">未绑世界书</span>`;
      btn.title = '当前角色卡未绑定世界书，SFW/NSFW 一键开关已自动保护停用';
    } else {
      btn.innerHTML = `${iconHtml('fa-sliders')}<span class="th-nsfw-label">未设范围</span>`;
      btn.title = `世界书「${snap.book}」暂未匹配到受控 NSFW 条目，点右侧按钮自定义范围`;
    }
    return;
  }
  if (snap.mode === 'nsfw') {
    const partial = snap.enabledCount < snap.matchedTotal;
    btn.innerHTML = `${iconHtml('fa-fire')}<span class="th-nsfw-label">NSFW</span><span class="th-nsfw-count">${snap.enabledCount}/${snap.matchedTotal}</span>`;
    btn.title = `当前 NSFW 开启（${snap.enabledCount}/${snap.matchedTotal} 条启用${partial ? '，部分开启' : ''}：蓝灯 ${snap.blueCount} · 绿灯 ${snap.greenCount}）\n点击一键切至 SFW（关闭全部受控条目）`;
  } else {
    btn.innerHTML = `${iconHtml('fa-leaf')}<span class="th-nsfw-label">SFW</span><span class="th-nsfw-count">0/${snap.matchedTotal}</span>`;
    btn.title = `当前 SFW 纯净模式（受控 ${snap.matchedTotal} 条 NSFW 世界书已全关：蓝灯 ${snap.blueCount} · 绿灯 ${snap.greenCount}）\n点击一键切回 NSFW 开启`;
  }
}

export async function refreshNsfwToggleControl(): Promise<NsfwStatusSnapshot | null> {
  try {
    const snap = await inspectNsfwStatus();
    paintTopbarPill(snap);
    return snap;
  } catch {
    return null;
  }
}

export async function toggleNsfwMode(forceTarget?: boolean, explicitBook?: string): Promise<NsfwStatusSnapshot | null> {
  if (_busy) return _lastStatus;
  _busy = true;
  const wrap = qs<HTMLElement>('.th-nsfw-pill');
  if (wrap) wrap.classList.add('is-busy');
  try {
    const before = await inspectNsfwStatus(explicitBook);
    if (!before.book) {
      thToast('当前角色卡未绑定世界书，已跳过切换以避免误改其它世界书', 'warn');
      return before;
    }
    if (before.matchedTotal === 0) {
      thToast('当前受控范围内未匹配到世界书条目，请先编辑范围', 'warn');
      openNsfwScopeEditor();
      return before;
    }
    const targetEnabled = typeof forceTarget === 'boolean' ? forceTarget : before.enabledCount === 0;
    // 若当前世界书尚未持久化受控范围（例如非此间天地卡首次走自动识别），在关闭前先固化范围，
    // 防止全部关闭后 enabled 过滤变空、顶栏沦为「未设范围」而无法一键切回 NSFW。
    const curStore = readScopeStore();
    if (!Array.isArray(curStore[before.book]) && before.scope.length > 0) {
      setNsfwToggleScope(before.book, before.scope);
    }
    const scopeSet = new Set(before.scope);
    let touched = 0;
    let changed = 0;
    await safeUpdateWorldbookWith(
      before.book,
      entries =>
        entries.map(entry => {
          if (!scopeSet.has(entry.name)) return entry;
          touched++;
          if (!!entry.enabled !== targetEnabled) changed++;
          return { ...entry, enabled: targetEnabled };
        }),
      { render: 'debounced' },
    );
    try { clearEntryCache(); } catch { /* ignore */ }
    const after = await inspectNsfwStatus(before.book);
    paintTopbarPill(after);
    try { window.dispatchEvent(new CustomEvent('th-wb-console-changed')); } catch { /* ignore */ }
    if (targetEnabled) {
      thToast(`已切至 NSFW 模式：开启 ${touched} 条受控世界书（本次变更 ${changed} 条）`, 'success');
    } else {
      thToast(`已切至 SFW 模式：关闭 ${touched} 条受控 NSFW 世界书（本次变更 ${changed} 条）`, 'success');
    }
    return after;
  } catch (err) {
    console.error('[nsfw-toggle] toggle failed', err);
    thToast('切换失败：' + (err instanceof Error ? err.message : String(err)), 'error');
    return _lastStatus;
  } finally {
    _busy = false;
    if (wrap) wrap.classList.remove('is-busy');
  }
}

// ==================== 范围编辑器（openModal2）====================
type EditorFilter = 'selected' | 'nsfw' | 'enabled' | 'all';

export function openNsfwScopeEditor(): void {
  const book = resolveActiveBoundWorldbook();
  if (!book) {
    thToast('当前角色卡未绑定世界书，无法编辑 SFW/NSFW 开关范围', 'warn');
    return;
  }
  const sid = ++_editorSessionId;
  openModal2(
    `${iconHtml('fa-sliders')} SFW / NSFW 一键开关范围`,
    `<div class="th-nsfw-ed-loading" data-nsfw-ed-sid="${sid}">正在读取世界书条目…</div>`,
    { maxWidth: 'min(780px,94vw)' },
  );
  const initBody = qs<HTMLElement>('.th-modal-body-2');
  if (initBody) initBody.dataset.nsfwEdSid = String(sid);

  const isSessionAlive = (): HTMLElement | null => {
    if (sid !== _editorSessionId) return null;
    const body = qs<HTMLElement>('.th-modal-body-2');
    if (!body || !body.isConnected || body.dataset.nsfwEdSid !== String(sid)) return null;
    return body;
  };

  void (async () => {
    let entries: WorldbookEntry[] = [];
    try {
      entries = await safeGetWorldbook(book);
    } catch (e) {
      const body = isSessionAlive();
      if (body) body.innerHTML = `<div class="th-nsfw-ed-empty">读取世界书「${esc(book)}」失败：${esc(e instanceof Error ? e.message : String(e))}</div>`;
      return;
    }

    const mountBody = isSessionAlive();
    if (!mountBody) return;

    const draft = new Set<string>(getNsfwToggleScope(book, entries));
    let filter: EditorFilter = 'selected';
    let keyword = '';
    let isComposing = false;

    const calcFiltered = (): WorldbookEntry[] => {
      const q = keyword.trim().toLowerCase();
      return entries.filter(e => {
        const name = String(e.name || '');
        if (q && !name.toLowerCase().includes(q)) return false;
        if (filter === 'selected') return draft.has(name);
        if (filter === 'nsfw') return NSFW_NAME_RE.test(name) || draft.has(name);
        if (filter === 'enabled') return !!e.enabled;
        return true;
      });
    };

    // 仅挂载一次外壳，避免搜索输入时重建 <input> 打断中文输入法（IME）组合
    mountBody.innerHTML = `<div class="th-nsfw-ed" data-nsfw-ed-sid="${sid}">
      <div class="th-nsfw-ed-head">
        <div class="th-nsfw-ed-meta">
          <span class="th-nsfw-ed-book">${iconHtml('fa-book-open')} ${esc(book)}</span>
          <span class="th-nsfw-ed-stat"></span>
        </div>
        <div class="th-nsfw-ed-quick">
          <button class="th-nsfw-ed-btn is-sfw" data-nsfw-act="apply-sfw" type="button">${iconHtml('fa-leaf')} 保存并切 SFW</button>
          <button class="th-nsfw-ed-btn is-nsfw" data-nsfw-act="apply-nsfw" type="button">${iconHtml('fa-fire')} 保存并切 NSFW</button>
        </div>
      </div>
      <div class="th-nsfw-ed-tools">
        <div class="th-nsfw-ed-search">
          ${iconHtml('fa-magnifying-glass')}
          <input type="search" class="th-nsfw-ed-input" placeholder="搜索世界书条目名…" autocomplete="off" spellcheck="false" />
        </div>
        <div class="th-nsfw-ed-tabs">
          <button type="button" class="th-nsfw-ed-tab active" data-nsfw-filter="selected">已纳入 (0)</button>
          <button type="button" class="th-nsfw-ed-tab" data-nsfw-filter="nsfw">NSFW相关 (0)</button>
          <button type="button" class="th-nsfw-ed-tab" data-nsfw-filter="enabled">当前已开 (0)</button>
          <button type="button" class="th-nsfw-ed-tab" data-nsfw-filter="all">全部 (${entries.length})</button>
        </div>
      </div>
      <div class="th-nsfw-ed-batch">
        <button type="button" class="th-nsfw-ed-mini" data-nsfw-act="reset-default">${iconHtml('fa-rotate-left')} 恢复默认 (${DEFAULT_NSFW_TOGGLE_ENTRIES.length}条)</button>
        <button type="button" class="th-nsfw-ed-mini" data-nsfw-act="capture-live">${iconHtml('fa-wand-magic-sparkles')} 抓取当前已开 NSFW</button>
        <button type="button" class="th-nsfw-ed-mini" data-nsfw-act="select-visible">${iconHtml('fa-check')} 全选当前列表</button>
        <button type="button" class="th-nsfw-ed-mini" data-nsfw-act="clear-visible">${iconHtml('fa-xmark')} 取消当前列表</button>
      </div>
      <div class="th-nsfw-ed-list"></div>
      <div class="th-nsfw-ed-foot">
        <span class="th-nsfw-ed-hint">仅控制勾选条目的开/关状态，绝不触碰其余世界书条目。</span>
        <div class="th-nsfw-ed-foot-r">
          <button type="button" class="th-nsfw-ed-btn" data-nsfw-act="cancel">取消</button>
          <button type="button" class="th-nsfw-ed-btn is-primary" data-nsfw-act="save">${iconHtml('fa-check')} 保存受控范围</button>
        </div>
      </div>
    </div>`;

    const updateEditorView = () => {
      const body = isSessionAlive();
      if (!body) return;
      let selBlue = 0, selGreen = 0, selEnabled = 0, selMatched = 0;
      for (const e of entries) {
        if (!draft.has(e.name)) continue;
        selMatched++;
        if (e.enabled) selEnabled++;
        if (isEntryConstant(e)) selBlue++;
        else selGreen++;
      }
      const list = calcFiltered();
      const nsfwCount = entries.filter(e => NSFW_NAME_RE.test(String(e.name || '')) || draft.has(e.name)).length;
      const enabledAllCount = entries.filter(e => !!e.enabled).length;

      const statEl = body.querySelector('.th-nsfw-ed-stat');
      if (statEl) {
        statEl.innerHTML = `受控 <b>${selMatched}</b> 条（蓝灯 ${selBlue} · 绿灯 ${selGreen}）· 当前开启 <b>${selEnabled}/${selMatched}</b>`;
      }
      const tabLabels: Record<EditorFilter, string> = {
        selected: `已纳入 (${selMatched})`,
        nsfw: `NSFW相关 (${nsfwCount})`,
        enabled: `当前已开 (${enabledAllCount})`,
        all: `全部 (${entries.length})`,
      };
      qsa<HTMLButtonElement>('.th-modal-body-2 [data-nsfw-filter]').forEach(b => {
        const f = (b.getAttribute('data-nsfw-filter') as EditorFilter) || 'selected';
        b.classList.toggle('active', f === filter);
        b.textContent = tabLabels[f];
      });

      const listEl = body.querySelector('.th-nsfw-ed-list') as HTMLElement | null;
      if (!listEl) return;
      const prevScroll = listEl.scrollTop;
      listEl.innerHTML = list.length
        ? list
            .map(e => {
              const name = String(e.name || '');
              const checked = draft.has(name);
              const isConst = isEntryConstant(e);
              return `<label class="th-nsfw-ed-row${checked ? ' is-checked' : ''}" data-nsfw-row="${escAttr(name)}">
                <input type="checkbox" class="th-nsfw-ed-cb" data-nsfw-name="${escAttr(name)}" ${checked ? 'checked' : ''} />
                <span class="th-nsfw-ed-name">${esc(name)}</span>
                <span class="th-nsfw-ed-tags">
                  <span class="th-nsfw-tag ${isConst ? 'is-blue' : 'is-green'}">${isConst ? '蓝灯' : '绿灯'}</span>
                  <span class="th-nsfw-tag ${e.enabled ? 'is-on' : 'is-off'}">${e.enabled ? '已开' : '已关'}</span>
                </span>
              </label>`;
            })
            .join('')
        : '<div class="th-nsfw-ed-empty">当前筛选下没有匹配条目</div>';
      listEl.scrollTop = prevScroll;
    };

    const inp = mountBody.querySelector('.th-nsfw-ed-input') as HTMLInputElement | null;
    if (inp) {
      inp.addEventListener('compositionstart', () => { isComposing = true; });
      inp.addEventListener('compositionend', () => {
        isComposing = false;
        keyword = inp.value;
        updateEditorView();
      });
      inp.addEventListener('input', () => {
        if (isComposing) return;
        keyword = inp.value;
        updateEditorView();
      });
    }
    const listWrap = mountBody.querySelector('.th-nsfw-ed-list') as HTMLElement | null;
    if (listWrap) {
      listWrap.addEventListener('change', ev => {
        const target = ev.target as HTMLInputElement | null;
        if (!target || !target.classList.contains('th-nsfw-ed-cb')) return;
        const nm = target.getAttribute('data-nsfw-name') || '';
        if (!nm) return;
        if (target.checked) draft.add(nm);
        else draft.delete(nm);
        updateEditorView();
      });
    }
    qsa<HTMLButtonElement>('.th-modal-body-2 [data-nsfw-filter]').forEach(b => {
      b.addEventListener('click', () => {
        filter = (b.getAttribute('data-nsfw-filter') as EditorFilter) || 'selected';
        updateEditorView();
      });
    });
    qsa<HTMLButtonElement>('.th-modal-body-2 [data-nsfw-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const act = btn.getAttribute('data-nsfw-act');
        if (act === 'reset-default') {
          draft.clear();
          const nameSet = new Set(entries.map(e => e.name));
          for (const n of DEFAULT_NSFW_TOGGLE_ENTRIES) if (!nameSet.size || nameSet.has(n)) draft.add(n);
          updateEditorView();
          thToast(`已重置为默认 ${draft.size} 条已开 NSFW 套`, 'info');
        } else if (act === 'capture-live') {
          draft.clear();
          for (const e of entries) {
            if (e.enabled && NSFW_NAME_RE.test(String(e.name || ''))) draft.add(e.name);
          }
          updateEditorView();
          thToast(`已从当前世界书抓取 ${draft.size} 条已开启的 NSFW 条目`, 'info');
        } else if (act === 'select-visible') {
          for (const e of calcFiltered()) draft.add(e.name);
          updateEditorView();
        } else if (act === 'clear-visible') {
          for (const e of calcFiltered()) draft.delete(e.name);
          updateEditorView();
        } else if (act === 'cancel') {
          closeModal2();
        } else if (act === 'save') {
          setNsfwToggleScope(book, [...draft]);
          await refreshNsfwToggleControl();
          thToast(`已保存 SFW / NSFW 一键开关范围（共 ${draft.size} 条）`, 'success');
          if (isSessionAlive()) closeModal2();
        } else if (act === 'apply-sfw' || act === 'apply-nsfw') {
          setNsfwToggleScope(book, [...draft]);
          await toggleNsfwMode(act === 'apply-nsfw', book);
          if (!isSessionAlive()) return;
          entries = await safeGetWorldbook(book).catch(() => entries);
          if (!isSessionAlive()) return;
          updateEditorView();
        }
      });
    });

    updateEditorView();
  })();
}

/** 在前端主 Modal 顶栏绑定「SFW/NSFW 一键切换」与「编辑范围」按钮 */
export function bindNsfwToggleControl(): () => void {
  const toggleBtn = qs<HTMLButtonElement>('.th-nsfw-toggle-btn');
  const editBtn = qs<HTMLButtonElement>('.th-nsfw-edit-btn');
  const onToggle = () => { void toggleNsfwMode(); };
  const onEdit = () => { openNsfwScopeEditor(); };
  toggleBtn?.addEventListener('click', onToggle);
  editBtn?.addEventListener('click', onEdit);
  void refreshNsfwToggleControl();

  // 监听酒馆世界书条目变更 + 切卡/切聊事件，保持顶栏按钮实时同步
  const offList: (() => void)[] = [];
  try {
    const win: any = typeof window !== 'undefined' ? window : null;
    const root: any = getRoot();
    const evOn = typeof win?.eventOn === 'function' ? win.eventOn : (typeof root?.eventOn === 'function' ? root.eventOn : null);
    const te = win?.tavern_events || root?.tavern_events || {};
    const eventsToWatch = Array.from(new Set([
      te.WORLDINFO_UPDATED || 'worldinfo_updated',
      te.CHAT_CHANGED || 'chat_id_changed',
    ]));
    if (evOn) {
      const onRefresh = () => { void refreshNsfwToggleControl(); };
      for (const evName of eventsToWatch) {
        const h = evOn(evName, onRefresh);
        if (typeof h === 'function') offList.push(h);
        else if (h && typeof h.stop === 'function') offList.push(() => h.stop());
      }
    }
  } catch { /* ignore */ }

  return () => {
    _editorSessionId++;
    toggleBtn?.removeEventListener('click', onToggle);
    editBtn?.removeEventListener('click', onEdit);
    for (const off of offList) { try { off(); } catch { /* ignore */ } }
  };
}

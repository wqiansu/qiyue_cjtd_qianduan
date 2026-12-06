// status-bar-helpers.ts — FA 字体条、本地筛选偏好持久化、数字滚动与双向关联迁移工具
import { gsap } from 'gsap';
import { stripFa } from './lib/icons';
import { type ManagedKind } from './lib/config';
import { qsa, gw, __doc, __win } from './lib/dom-utils';
import { getManagedItems, setCurrentManagedItems, addManagedItem } from './lib/managed-store';

let __faStripRestore: (() => void) | null = null;
export function restoreFaStrip(): void {
  try { __faStripRestore?.(); } catch (e) { void e; }
  __faStripRestore = null;
}

export function installFaStrip(): void {
  const restorers: Array<() => void> = [];
  function installOnProto(proto: any, realmObject: ObjectConstructor) {
    if (!proto || proto.__thFaOwner === window) return;
    // 原描述符存放在 proto 自身（parent realm 内），iframe 被摘除也不失效。
    // 新 realm 接管时靠它取回原生 setter；否则只能取到上一个已死 realm 的拦截器。
    let orig = proto.__thFaOrig;
    if (!orig) {
      const desc = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
      if (!desc || !desc.set) return;
      orig = realmObject.assign(realmObject.create(null), desc);
      proto.__thFaOrig = orig;
    }
    const originalSet = orig.set as (this: Element, v: string) => void;
    const OWNED_SELECTOR = '.th-status-wrapper,.th-modal-overlay,.th-modal-overlay-2,.th-hover-tip,.th-loc-hover-tip,.th-review-edit-modal,.th-fab-dock,.th-fab-panel,.th-dlg-overlay,.th-toast-host,.th-ai-entry-preview,.th-image-overlay';
    Object.defineProperty(proto, 'innerHTML', {
      configurable: true,
      enumerable: orig.enumerable,
      get: orig.get,
      set(v: string) {
        // O(1) 快路径：绝大多数 DOM 赋值不含 FontAwesome 类，免去 11 选择器 .closest() 与正则扫表
        if (typeof v !== 'string' || !v.includes('fa-')) {
          originalSet.call(this, v);
          return;
        }
        // 仅对本插件作用域节点执行 stripFa，绝不篡改酒馆宿主页或其他插件的在屏/离屏 DOM
        const ownedConnected = this.isConnected && !!this.closest?.(OWNED_SELECTOR);
        const ownedDetached = !this.isConnected && (!!this.closest?.(OWNED_SELECTOR) || /\b(?:th|thw|pk)-/.test(String((this as Element).className || '')));
        if (!ownedConnected && !ownedDetached) {
          originalSet.call(this, v);
          return;
        }
        originalSet.call(this, stripFa(v));
      },
    });
    proto.__thFaOwner = window;
    restorers.push(() => {
      // 已被更新的 realm 接管时不还原，否则会掀掉对方的拦截器
      if (proto.__thFaOwner !== window) return;
      Object.defineProperty(proto, 'innerHTML', orig);
      delete proto.__thFaOwner;
      delete proto.__thFaOrig;
    });
  }
  // 1. iframe 自己的原型（iframe 内元素）
  installOnProto(Element.prototype, Object);
  // 2. parent 的原型（modal/状态栏 DOM 实际所在）— 必须装，否则 fa 图标不被替换
  try {
    const pw = window.parent as (Window & typeof globalThis) | null;
    if (pw && pw !== window) installOnProto(pw.Element.prototype, pw.Object);
  } catch (e) { void e; }
  __faStripRestore = () => {
    for (const r of restorers.splice(0)) { try { r(); } catch (e) { void e; } }
  };
}
// 由 setupStatusBar() 在加载生命周期内安装、destroy() 时还原，不在模块导入期修改宿主原型。


const NPC_FILTER_STORAGE_KEY = '_th_npc_filter_v2';
const NPC_SEARCH_STORAGE_KEY = '_th_npc_search_v2'; // 搜索文本持久化
function __parentStorage(): Storage | null {
  try { return (window.parent as Window).localStorage; } catch(e){ void e; return null; }
}
export function loadPersistedNpcFilter(): 'all'|'present'|'absent' {
  try {
    const ls = __parentStorage() || localStorage;
    const v = ls.getItem(NPC_FILTER_STORAGE_KEY);
    if (v === 'all' || v === 'present' || v === 'absent') return v;
  } catch(e){ void e; }
  return 'all';
}
export function savePersistedNpcFilter(v: 'all'|'present'|'absent') {
  try {
    const ls = __parentStorage() || localStorage;
    ls.setItem(NPC_FILTER_STORAGE_KEY, v);
  } catch(e){ void e; }
}

// 名册显示模式持久化（跟 npcFilter 同一套 parent localStorage）
const ROSTER_MODE_STORAGE_KEY = '_th_roster_mode_v2';
export function loadPersistedRosterMode(): 'row'|'card' {
  try {
    const ls = __parentStorage() || localStorage;
    return ls.getItem(ROSTER_MODE_STORAGE_KEY) === 'card' ? 'card' : 'row';
  } catch(e){ void e; return 'row'; }
}
export function savePersistedRosterMode(v: 'row'|'card') {
  try {
    const ls = __parentStorage() || localStorage;
    ls.setItem(ROSTER_MODE_STORAGE_KEY, v);
  } catch(e){ void e; }
}

// NPC 搜索文本持久化（沿用 _v2 后缀，max 200 字符防滥用）
export function loadPersistedNpcSearch(): string {
  try {
    const ls = __parentStorage() || localStorage;
    const v = ls.getItem(NPC_SEARCH_STORAGE_KEY) || '';
    return typeof v === 'string' ? v.slice(0, 200) : '';
  } catch(e){ void e; return ''; }
}
export function savePersistedNpcSearch(v: string) {
  try {
    const ls = __parentStorage() || localStorage;
    ls.setItem(NPC_SEARCH_STORAGE_KEY, v.slice(0, 200));
  } catch(e){ void e; }
}

// 同步合并后的"在场/离场"按钮 textContent + active（模块顶层，启动时 init 也能调）

const _countedElements = new WeakSet<HTMLElement>();
export function countUpNumericValues() {
  // 只对当前可见的数字做（按父元素可见性）
  const w = gw();
  if (!w) return;
  const sels = ['.th-attr-val', '.th-npc-metric-val', '.th-wheel-val-cascade'];
  for (const sel of sels) {
    qsa<HTMLElement>(sel).forEach(el => {
      if (_countedElements.has(el)) return;
      // 跳过编辑模式（input 元素，不是 span）
      if (el.tagName === 'INPUT') return;
      const txt = el.textContent || '';
      const target = parseInt(txt.trim(), 10);
      if (!Number.isFinite(target) || target === 0) {
        // 值为 0 或 NaN：不滚动，直接显示
        _countedElements.add(el);
        return;
      }
      const obj = { val: 0 };
      el.textContent = '0'; // 起点
      _countedElements.add(el);
      gsap.to(obj, {
        val: target,
        duration: 0.8,
        ease: 'power2.out',
        onUpdate() {
          el.textContent = String(Math.round(obj.val));
        },
      });
    });
  }
}


const BIDIR_LINKS_MIGRATED_KEY = '_th_bidir_links_migrated_v1';
export function migrateBidirectionalLinks(): void {
  try {
    if (localStorage.getItem(BIDIR_LINKS_MIGRATED_KEY)) return;
  } catch { return; }
  const KIND_FIELD: Record<string, 'locations'|'events'|'dlcs'> = { location:'locations', event:'events', dlc:'dlcs' };
  const TARGET_KIND: Record<string, ManagedKind> = { locations:'location', events:'event', dlcs:'dlc' };
  const managedKinds: ManagedKind[] = ['location','event','dlc'];
  // 先把三个 kind 的数据全载入内存
  for (const k of managedKinds) setCurrentManagedItems(k, getManagedItems(k));
  let changed = false;
  for (const k of managedKinds) {
    const selfField = KIND_FIELD[k];
    const items = getManagedItems(k);
    for (const [name, item] of Object.entries(items)) {
      const links = item.links || { locations:[], events:[], dlcs:[] };
      for (const field of ['locations','events','dlcs'] as const) {
        const targetKind = TARGET_KIND[field];
        const arr = links[field] || [];
        for (const targetName of arr) {
          if (targetName === name && k === targetKind) continue; // 自关联跳过
          const targetItems = getManagedItems(targetKind);
          const target = targetItems[targetName];
          if (!target) continue;
          const targetLinks = target.links || { locations:[], events:[], dlcs:[] };
          const targetArr = targetLinks[selfField] || [];
          if (!targetArr.includes(name)) {
            targetArr.push(name);
            targetLinks[selfField] = targetArr;
            addManagedItem(targetKind, targetName, { ...target, links: targetLinks });
            changed = true;
          }
        }
      }
    }
  }
  try { localStorage.setItem(BIDIR_LINKS_MIGRATED_KEY, '1'); } catch (e) { void e; }
  if (changed) { /* 已通过 addManagedItem 持久化 */ }
}

export function _statDataHash(data: any): string {
  try { return JSON.stringify(data || {}); } catch { return ''; }
}

// --- Pure User/NPC data helpers ---
const DOLLAR_KEY = String.fromCharCode(36);
const MACRO_L = String.fromCharCode(123,123);
const MACRO_R = String.fromCharCode(125,125);
const ANGLE_USER_KEY = [60,117,115,101,114,62].map(code=>String.fromCharCode(code)).join('');
export function tavernMacro(name:string): string { return MACRO_L+name+MACRO_R; }
const SK=['世界信息','NPC','_',DOLLAR_KEY];
export function isUserPlaceholderKey(key:string): boolean {
  return key===tavernMacro('user')||key===ANGLE_USER_KEY||key==='user';
}
// 主角候选键。要求 d[k]['属性'] 会漏掉「只有物品/技能/衣物、没有属性栏」的主角卡（表现为状态栏空白）。
//   放宽为：有 属性 或 任一公认角色数据栏（拥有物品/拥有技能/当前穿着衣物/状态）即算候选；打分再从候选里挑真主角。
const USER_DATA_FIELDS=['属性','拥有物品','拥有技能','当前穿着衣物','状态'];
export function looksLikeCharacter(o:any): boolean {
  return !!o && typeof o==='object' && !Array.isArray(o) && USER_DATA_FIELDS.some(f=>o[f]!=null);
}
export function getUserCandidateKeys(d:Record<string,any>): string[] {
  return Object.keys(d).filter(k=>!SK.includes(k)&&!k.startsWith('_')&&!k.startsWith(DOLLAR_KEY)&&looksLikeCharacter(d[k]));
}
// 打分：候选玩家键里「真的装了数据」的分量（物品/技能/衣物条数 + 非零属性数）。
// 背景：MVU 在 message 作用域常会写一个空壳 `{{user}}`（有「属性」但全 0、无物品/技能/衣物）。
// 「取第一个非占位符键」会在「真数据在 {{user}} 下、另有一个空壳非占位键」时选错空壳，
// 表现为「状态栏读不到变量」。故按真实数据量选主角，占位符只作同分时的降序偏好（重命名过的键更可能是真主角）。
export function userKeyDataScore(o:any): number {
  if(!o||typeof o!=='object') return -1;
  const cnt=(x:any)=> x==null?0:(Array.isArray(x)?x.length:(typeof x==='object'?Object.keys(x).length:0));
  let attrNonZero=0;
  const attr=o['属性'];
  if(attr&&typeof attr==='object'){ for(const v of Object.values(attr)){ if(v&&v!=='0'&&v!==0) attrNonZero++; } }
  return cnt(o['拥有物品'])*3 + cnt(o['拥有技能'])*3 + cnt(o['当前穿着衣物'])*2 + cnt(o['状态']) + attrNonZero;
}
export function getUK(d:Record<string,any>): string|null {
  const keys=getUserCandidateKeys(d);
  if(!keys.length) return null;
  // 选真实数据量最高的候选；同分时优先非占位符键（重命名过的更像真主角），再退回原顺序。
  let best=keys[0], bestScore=userKeyDataScore(d[best]), bestPlaceholder=isUserPlaceholderKey(best);
  for(let i=1;i<keys.length;i++){
    const k=keys[i], s=userKeyDataScore(d[k]), ph=isUserPlaceholderKey(k);
    if(s>bestScore || (s===bestScore && bestPlaceholder && !ph)){ best=k; bestScore=s; bestPlaceholder=ph; }
  }
  return best;
}
export function getUser(d:Record<string,any>): Record<string,any> { const k=getUK(d); return k?d[k] as Record<string,any>:(_.get(d,tavernMacro('user'),{})||{}); }
export function setUser(d:Record<string,any>,ud:Record<string,any>) { const k=getUK(d); if(k)d[k]=ud; else _.set(d,tavernMacro('user'),ud); }
export function getNPCs(d:Record<string,any>) { const n=_.get(d,'NPC',{})||{}; return Object.entries(n).map(([k,v])=>({name:k,info:v as Record<string,any>})); }
export function getNPCInfo(d:Record<string,any>|null, npcName:string): Record<string,any>|null {
  if(!d||!npcName) return null;
  const npcs=_.get(d,'NPC',{})||{};
  const info=npcs[npcName];
  return info&&typeof info==='object'?info as Record<string,any>:null;
}

// 解析中文序号（支持 一~九十九 及百位，覆盖全部三十三位仙主与扩展序号）
function parseCnOrdinal(raw: string): number {
  const digits: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const units: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };
  if (/^\d+$/.test(raw)) return Number(raw) || Infinity;
  let total = 0;
  let cur = 0;
  for (const ch of raw) {
    if (ch in digits) {
      cur = digits[ch];
    } else if (ch in units) {
      const u = units[ch];
      total += (cur || 1) * u;
      cur = 0;
    } else {
      return Infinity;
    }
  }
  const res = total + cur;
  return res > 0 ? res : Infinity;
}

// NPC排序 — 在场优先，在场内按仙主顺序，不在场内按首字母
export function extractXianzhuOrder(identity:string): number {
  const m=identity.match(/第([零一二两三四五六七八九十百千0-9]+)仙主/);
  if(!m) return Infinity;
  return parseCnOrdinal(m[1]);
}
export function sortNPCs(npcs:{name:string;info:Record<string,any>}[]): {name:string;info:Record<string,any>}[] {
  const present=npcs.filter(n=>n.info['是否在场']===true);
  const absent=npcs.filter(n=>n.info['是否在场']!==true);
  // 在场内排序：按仙主顺序，若都没有仙主则按名称首字母
  present.sort((a,b)=>{
    const oa=extractXianzhuOrder(a.info['身份']||'');
    const ob=extractXianzhuOrder(b.info['身份']||'');
    if(oa!==ob) return oa-ob;
    return a.name.localeCompare(b.name,'zh');
  });
  // 不在场内按名称首字母排序
  absent.sort((a,b)=>a.name.localeCompare(b.name,'zh'));
  return [...present,...absent];
}

// 路径段解析：优先支持 JSON 数组路径，否则按 stat_data 现有键名最长前缀贪心拆段，
// 防止角色/物品/技能名含 "." 或 "[" 时被 lodash 字符串路径误解析破坏 stat_data。
export function resolvePathSegments(path: string, data: Record<string, any> | null): string[] {
  const userMacro = tavernMacro('user');
  const ukey = data ? (getUK(data) || userMacro) : userMacro;
  const subUser = (s: string) => (s.includes(userMacro) ? s.replaceAll(userMacro, ukey) : s);
  const raw = path.trim();
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) return parsed.map(x => subUser(String(x)));
    } catch { /* fallback to dot parser */ }
  }
  const resolved = subUser(raw);
  if (!data || typeof data !== 'object') return resolved.split('.').filter(Boolean);
  const segs: string[] = [];
  let cur: any = data;
  let rest = resolved;
  while (rest.length > 0) {
    if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
      if (Object.prototype.hasOwnProperty.call(cur, rest)) {
        segs.push(rest);
        break;
      }
      let matchedKey = '';
      for (const k of Object.keys(cur)) {
        if (rest.startsWith(`${k}.`) && k.length > matchedKey.length) matchedKey = k;
      }
      if (matchedKey) {
        segs.push(matchedKey);
        cur = cur[matchedKey];
        rest = rest.slice(matchedKey.length + 1);
        continue;
      }
    }
    const dot = rest.indexOf('.');
    if (dot < 0) { segs.push(rest); break; }
    const head = rest.slice(0, dot);
    segs.push(head);
    cur = (cur && typeof cur === 'object') ? cur[head] : undefined;
    rest = rest.slice(dot + 1);
  }
  return segs;
}

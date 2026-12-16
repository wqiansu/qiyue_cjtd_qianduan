/**
 * 大同层 · MVU 实时在线编辑器与自定义头像存取层
 *
 * 100% 兼容旧版前端悬浮球 V1 的数据结构、字段名与聊天变量键（_th_avatar_images / _th_npc_gallery），
 * 每次写入后自动触发 collectStatDataChange，确保变量审核与历史快照实时记录。
 */

import {
  collectStatDataChange,
  getMvu,
  getRoot,
  safeGetVariables,
  safeUpdateVariablesWith,
  type WorldSnapshot,
} from './v1-bridge';
import { pushDtcNotice } from './notice-bus';

export type EditableEntryKind = 'status' | 'clothing' | 'item' | 'skill';

const METRIC_FIELD_MAP: Record<string, string> = {
  heart: '好感',
  lust: '情欲',
  excite: '兴奋',
  sense: '敏感',
  shame: '羞耻',
};

const CLOTHING_WEAR_ORDER = ['穿着', '脱下'] as const;
const CLOTHING_DMG_ORDER = ['完好无缺', '轻微破损', '中度破损', '严重破坏'] as const;
const AVATAR_VAR_KEY = '_th_avatar_images';

let lastStatScope: 'message' | 'chat' = 'message';

export function readRawStatData(): Record<string, any> | null {
  try {
    const vars = safeGetVariables({ type: 'message', message_id: 'latest' });
    const s = (vars as any)?.stat_data;
    if (s && typeof s === 'object' && !Array.isArray(s)) {
      lastStatScope = 'message';
      return s;
    }
  } catch {
    /* ignore */
  }
  try {
    const vars = safeGetVariables({ type: 'chat' });
    const s = (vars as any)?.stat_data;
    if (s && typeof s === 'object' && !Array.isArray(s)) {
      lastStatScope = 'chat';
      return s;
    }
  } catch {
    /* ignore */
  }
  try {
    const mvu = getMvu();
    const s = mvu?.getMvuData?.({ type: 'message', message_id: 'latest' })?.stat_data;
    if (s && typeof s === 'object') return s;
  } catch {
    /* ignore */
  }
  return null;
}

export function resolveStatUserKey(stat: Record<string, any>): string {
  const reserved = new Set(['世界信息', 'NPC', '地点总览', '事件簿', '任务', '剧情', '$meta']);
  for (const [k, v] of Object.entries(stat || {})) {
    if (k.startsWith('$') || k.startsWith('_') || reserved.has(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) return k;
  }
  return '主角';
}

export function saveRawStatData(nextStat: Record<string, any>, label = 'dtc-edit'): boolean {
  const option: VariableOption =
    lastStatScope === 'chat' ? { type: 'chat' } : { type: 'message', message_id: 'latest' };
  let ok = false;
  try {
    safeUpdateVariablesWith(v => {
      (v as any).stat_data = nextStat;
      return v;
    }, option);
    ok = true;
  } catch {
    /* fallback to mvu */
  }
  if (!ok) {
    try {
      const mvu = getMvu();
      if (mvu?.getMvuData && mvu?.replaceMvuData) {
        const cur = mvu.getMvuData(option);
        cur.stat_data = nextStat;
        void mvu.replaceMvuData(cur, option);
        ok = true;
      }
    } catch {
      /* ignore */
    }
  }
  if (ok) {
    try {
      collectStatDataChange(nextStat, { snapshot: true, label });
    } catch {
      /* ignore */
    }
  } else {
    pushDtcNotice({ kind: 'warn', message: '变量写入失败：未检测到可用的酒馆变量接口' });
  }
  return ok;
}

function cloneStat(stat: Record<string, any>): Record<string, any> {
  try {
    return JSON.parse(JSON.stringify(stat));
  } catch {
    return { ...stat };
  }
}

/** MVU 兼容写值：若原值是 `[值, 描述]` 包装数组，仅替换索引 0，保留原描述。 */
function setMvuWrappedValue(obj: Record<string, any>, key: string, nextVal: any): void {
  const cur = obj[key];
  if (Array.isArray(cur) && cur.length >= 2) {
    obj[key] = [nextVal, ...cur.slice(1)];
  } else {
    obj[key] = nextVal;
  }
}

function getActorTarget(stat: Record<string, any>, actorName: string, isUser: boolean): Record<string, any> | null {
  if (isUser) {
    const uk = resolveStatUserKey(stat);
    if (!stat[uk] || typeof stat[uk] !== 'object') stat[uk] = {};
    return stat[uk];
  }
  if (!stat['NPC'] || typeof stat['NPC'] !== 'object') return null;
  return stat['NPC'][actorName] || null;
}

export function toggleNpcPresenceLive(npcName: string): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const npc = next?.['NPC']?.[npcName];
  if (!npc || typeof npc !== 'object') return false;
  const curRaw = npc['是否在场'];
  const curBool = Array.isArray(curRaw) ? Boolean(curRaw[0]) : Boolean(curRaw);
  setMvuWrappedValue(npc, '是否在场', !curBool);
  const saved = saveRawStatData(next, `togglePresence:${npcName}`);
  if (saved) {
    pushDtcNotice({
      kind: 'success',
      message: `${npcName} 已切换为「${!curBool ? '此刻在场' : '暂离此地'}」`,
    });
  }
  return saved;
}

export function updateNpcMetricLive(npcName: string, metricKeyOrLabel: string, value: number): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const npc = next?.['NPC']?.[npcName];
  if (!npc || typeof npc !== 'object') return false;
  const fieldName = METRIC_FIELD_MAP[metricKeyOrLabel] || metricKeyOrLabel;
  const clamped = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  setMvuWrappedValue(npc, fieldName, clamped);
  return saveRawStatData(next, `metric:${npcName}.${fieldName}`);
}

export function updateActorAttrLive(actorName: string, isUser: boolean, attrName: string, value: number): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const target = getActorTarget(next, actorName, isUser);
  if (!target) return false;
  if (!target['属性'] || typeof target['属性'] !== 'object') target['属性'] = {};
  const clamped = Math.max(0, Math.min(9999, Math.round(Number(value) || 0)));
  setMvuWrappedValue(target['属性'], attrName, clamped);
  return saveRawStatData(next, `attr:${actorName}.${attrName}`);
}

export function updateActorTextFieldLive(actorName: string, isUser: boolean, fieldName: string, value: string): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const target = getActorTarget(next, actorName, isUser);
  if (!target) return false;
  // 映射展示标签回实际 MVU 键名
  const aliasMap: Record<string, string> = {
    本能渴望: '当前本能渴望',
    姿态: '姿态动作',
    基础外貌: '基础外貌',
    身体状态: '身体状态',
    内心想法: '内心想法',
    心情: '当前情绪状态与心情',
  };
  const realKey =
    fieldName in target
      ? fieldName
      : aliasMap[fieldName] && aliasMap[fieldName] in target
        ? aliasMap[fieldName]
        : aliasMap[fieldName] || fieldName;
  setMvuWrappedValue(target, realKey, value);
  return saveRawStatData(next, `field:${actorName}.${realKey}`);
}

export function updateUserCurrencyLive(label: string, value: string | number): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const uk = resolveStatUserKey(next);
  const user = next[uk];
  if (!user || typeof user !== 'object') return false;
  if (user['货币'] && typeof user['货币'] === 'object') {
    const num = Number(value);
    setMvuWrappedValue(user['货币'], label, Number.isFinite(num) && String(value).trim() !== '' ? num : value);
  } else {
    setMvuWrappedValue(user, label, value);
  }
  return saveRawStatData(next, `currency:${label}`);
}

export function updateWorldFieldLive(label: string, value: string): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  if (!next['世界信息'] || typeof next['世界信息'] !== 'object') next['世界信息'] = {};
  const w = next['世界信息'];
  const aliasMap: Record<string, string> = {
    所处区域: '当前所处区域名称',
    区域: '当前所处区域名称',
    地点: '具体位置',
  };
  const realKey =
    label in w
      ? label
      : aliasMap[label] && aliasMap[label] in w
        ? aliasMap[label]
        : label;
  setMvuWrappedValue(w, realKey, value);
  return saveRawStatData(next, `world:${realKey}`);
}

export function toggleClothingFieldLive(
  actorName: string,
  isUser: boolean,
  clothingName: string,
  field: '穿着情况' | '破损状态',
): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const target = getActorTarget(next, actorName, isUser);
  const map = target?.['当前穿着衣物'];
  if (!map || typeof map !== 'object' || !map[clothingName]) return false;
  const entry = map[clothingName];
  const order: readonly string[] = field === '穿着情况' ? CLOTHING_WEAR_ORDER : CLOTHING_DMG_ORDER;
  const curRaw = entry[field];
  const curVal = String(Array.isArray(curRaw) ? curRaw[0] : curRaw || '');
  const idx = order.indexOf(curVal);
  const nextVal = order[(idx + 1) % order.length];
  setMvuWrappedValue(entry, field, nextVal);
  const saved = saveRawStatData(next, `clothing:${actorName}.${clothingName}.${field}`);
  if (saved) {
    pushDtcNotice({ kind: 'success', message: `${clothingName} · ${field} → ${nextVal}` });
  }
  return saved;
}

const KIND_SECTION_KEY: Record<EditableEntryKind, string> = {
  status: '状态',
  clothing: '当前穿着衣物',
  item: '拥有物品',
  skill: '拥有技能',
};

export function getDefaultEditableEntry(kind: EditableEntryKind): Record<string, any> {
  if (kind === 'status') return { 效果: '', 持续时间: '短期', 来源: '手动添加' };
  if (kind === 'clothing') {
    return {
      部位: '上衣',
      款式颜色: '',
      材质: '',
      风格: '',
      穿着情况: '穿着',
      破损状态: '完好无缺',
    };
  }
  if (kind === 'item') return { 数量: 1, 类型: '道具', 描述: '', 来源: '手动添加' };
  return { 等级: '熟练', 熟练度: '', 类型: '生活', 描述: '' };
}

export function addActorEntryLive(
  actorName: string,
  isUser: boolean,
  kind: EditableEntryKind,
  entryName: string,
  payload: Record<string, any>,
): boolean {
  const name = entryName.trim();
  if (!name) return false;
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const target = getActorTarget(next, actorName, isUser);
  if (!target) return false;
  const secKey = KIND_SECTION_KEY[kind];
  if (!target[secKey] || typeof target[secKey] !== 'object') target[secKey] = {};
  target[secKey][name] = { ...getDefaultEditableEntry(kind), ...payload };
  const saved = saveRawStatData(next, `add:${actorName}.${secKey}.${name}`);
  if (saved) pushDtcNotice({ kind: 'success', message: `已为 ${actorName} 新增「${name}」` });
  return saved;
}

export function deleteActorEntryLive(
  actorName: string,
  isUser: boolean,
  kind: EditableEntryKind,
  entryName: string,
): boolean {
  const raw = readRawStatData();
  if (!raw) return false;
  const next = cloneStat(raw);
  const target = getActorTarget(next, actorName, isUser);
  const secKey = KIND_SECTION_KEY[kind];
  if (!target?.[secKey] || !(entryName in target[secKey])) return false;
  delete target[secKey][entryName];
  const saved = saveRawStatData(next, `del:${actorName}.${secKey}.${entryName}`);
  if (saved) pushDtcNotice({ kind: 'info', message: `已从 ${actorName} 移除「${entryName}」` });
  return saved;
}

/** 读取聊天级自定义头像表（与 V1 _th_avatar_images 100% 互通） */
export function readCustomAvatarMap(): Record<string, string> {
  try {
    const vars = safeGetVariables({ type: 'chat' });
    const raw = (vars as any)?.[AVATAR_VAR_KEY];
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return { ...raw };
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function saveCustomAvatarLive(targetKey: string, dataUrl: string): boolean {
  try {
    safeUpdateVariablesWith(
      v => {
        const cur = ((v as any)[AVATAR_VAR_KEY] && typeof (v as any)[AVATAR_VAR_KEY] === 'object')
          ? { ...(v as any)[AVATAR_VAR_KEY] }
          : {};
        if (dataUrl) cur[targetKey] = dataUrl;
        else delete cur[targetKey];
        (v as any)[AVATAR_VAR_KEY] = cur;
        return v;
      },
      { type: 'chat' },
    );
    try {
      const root = getRoot() as any;
      window.dispatchEvent(new CustomEvent('th-local-gallery-updated'));
      root?.dispatchEvent?.(new CustomEvent('th-local-gallery-updated'));
    } catch {
      /* ignore */
    }
    pushDtcNotice({ kind: 'success', message: dataUrl ? '自定义立绘头像已保存至当前存档' : '已清除自定义头像，恢复默认/本地图库' });
    return true;
  } catch {
    pushDtcNotice({ kind: 'warn', message: '自定义头像保存失败' });
    return false;
  }
}

/** 导出当前存档 MVU 全量状态 JSON 快照 */
export function exportStatSnapshotJson(snapshot?: WorldSnapshot): void {
  const raw = readRawStatData();
  const payload = {
    exportedAt: new Date().toISOString(),
    source: '此间天地·大同层',
    stat_data: raw || {},
    summary: snapshot
      ? {
          user: snapshot.user.name,
          present: snapshot.present.map(n => n.name),
          absentCount: snapshot.absent.length,
        }
      : undefined,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  a.href = url;
  a.download = `cijian-state-${stamp}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  pushDtcNotice({ kind: 'success', message: '已导出当前存档状态 JSON 快照' });
}

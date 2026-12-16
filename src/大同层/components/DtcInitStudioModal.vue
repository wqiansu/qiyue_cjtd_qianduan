<template>
  <div
    id="dtc-modal-init-studio"
    class="dtc-root dtc-in-mask"
    role="dialog"
    aria-modal="true"
    aria-label="初始化体检与备份工坊"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-in-dialog" :style="dialogStyle">
      <div class="dtc-in-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <header class="dtc-in-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-in-brand">
          <span class="dtc-in-crest"><DtcIcon name="status" :size="15" /></span>
          <div>
            <h2>初始化体检 · 全量配置备份工坊</h2>
            <p>实时核验角色世界书、MVU 变量结构与资产库完整度，支持全量配置一键备份与恢复</p>
          </div>
        </div>
        <div class="dtc-in-hright">
          <button type="button" class="dtc-in-pill" @click="runAudit">
            <DtcIcon name="reset" :size="12" />
            <span>重新体检</span>
          </button>
          <button type="button" class="dtc-in-icon" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-in-close" type="button" class="dtc-in-icon" aria-label="关闭初始化体检" @click="$emit('close')">
            <DtcIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <div class="dtc-in-body">
        <!-- 1. 四维健康评分卡 -->
        <section class="dtc-in-scoregrid">
          <div class="dtc-is-card" :class="bookOk ? 'ok' : 'warn'">
            <span>角色绑定世界书</span>
            <strong>{{ bookName || '未绑定' }}</strong>
            <em>总计 {{ bookStats.total }} 条（蓝 {{ bookStats.blue }} / 绿 {{ bookStats.green }}）</em>
          </div>
          <div class="dtc-is-card" :class="mvuOk ? 'ok' : 'warn'">
            <span>MVU 变量结构</span>
            <strong>{{ mvuOk ? '完整在线' : '待初始化' }}</strong>
            <em>世界信息 {{ snapshot.world.length }} 项 · 角色 {{ snapshot.present.length + snapshot.absent.length }} 位</em>
          </div>
          <div class="dtc-is-card ok">
            <span>世界书分类覆盖</span>
            <strong>地点 {{ bookStats.loc }} · 事件 {{ bookStats.ev }}</strong>
            <em>历法节日 {{ bookStats.cal }} · DLC/NSFW {{ bookStats.dlc }}</em>
          </div>
          <div class="dtc-is-card ok">
            <span>本地资产与储物池</span>
            <strong>共 {{ totalManagedCount }} 条</strong>
            <em>已覆盖全部 7 大资产与储物分类</em>
          </div>
        </section>

        <!-- 2. 七大分类初始化核对表 -->
        <section class="dtc-in-sec">
          <div class="dtc-ins-head">
            <DtcIcon name="layers" :size="13" />
            <span>七大资产与初始卡池对账</span>
          </div>
          <div class="dtc-in-table">
            <div v-for="row in kindAuditRows" :key="row.kind" class="dtc-it-row">
              <strong>{{ row.label }}</strong>
              <span class="dtc-it-num">内置初始池：{{ row.initCount }} 条</span>
              <span class="dtc-it-num gold">当前有效：{{ row.liveCount }} 条</span>
              <span class="dtc-it-badge" :class="row.liveCount > 0 ? 'ok' : 'idle'">
                {{ row.liveCount > 0 ? '正常' : '空池' }}
              </span>
            </div>
          </div>
        </section>

        <!-- 3. 全量备份与一键恢复 -->
        <section class="dtc-in-sec">
          <div class="dtc-ins-head">
            <DtcIcon name="scroll" :size="13" />
            <span>全量配置备份、恢复与缓存维护</span>
          </div>
          <p class="dtc-in-tip">
            备份文件包含：七大资产与储物条目、标签库、副 API 预设、阅读排版偏好与当前 MVU 状态快照（不含酒馆主聊天记录）。
          </p>
          <div class="dtc-in-acts">
            <button type="button" class="dtc-in-btn primary" @click="onExportFullBackup">
              <DtcIcon name="scroll" :size="13" />
              <span>导出全量配置备份 JSON</span>
            </button>
            <label class="dtc-in-btn">
              <DtcIcon name="layers" :size="13" />
              <span>从备份 JSON 一键恢复</span>
              <input type="file" accept=".json,application/json" hidden @change="onImportFullBackup" />
            </label>
            <button type="button" class="dtc-in-btn" @click="onResetCache">
              <DtcIcon name="reset" :size="13" />
              <span>重建资产内存缓存</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import { pushDtcNotice } from '../lib/notice-bus';
import { readRawStatData } from '../lib/mvu-editor';
import {
  addManagedItem,
  ensureManagedKindInitialized,
  getInitCardCount,
  getManagedItems,
  INIT_CARD_KINDS,
  loadTags,
  MANAGED_CFG,
  resetManagedMemoryCache,
  resolveActiveBoundWorldbook,
  safeGetWorldbook,
  type ManagedItemV2,
  type ManagedKind,
  type WorldSnapshot,
} from '../lib/v1-bridge';

const props = defineProps<{ snapshot: WorldSnapshot }>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'changed'): void;
}>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 520,
  minH: 400,
});

const bookName = ref<string | null>(null);
const tick = ref(0);
const bookStats = reactive({ total: 0, blue: 0, green: 0, loc: 0, ev: 0, cal: 0, dlc: 0 });

const bookOk = computed(() => !!bookName.value && bookStats.total > 0);
const mvuOk = computed(() => props.snapshot.world.length > 0 || props.snapshot.present.length > 0);

const kindAuditRows = computed(() => {
  void tick.value;
  return INIT_CARD_KINDS.map(kind => {
    try {
      ensureManagedKindInitialized(kind);
    } catch {
      /* ignore */
    }
    const liveCount = Object.keys(getManagedItems(kind)).length;
    const initCount = getInitCardCount(kind);
    return {
      kind,
      label: MANAGED_CFG[kind]?.label || kind,
      initCount,
      liveCount,
    };
  });
});

const totalManagedCount = computed(() => kindAuditRows.value.reduce((s, r) => s + r.liveCount, 0));

async function runAudit() {
  bookName.value = resolveActiveBoundWorldbook();
  Object.assign(bookStats, { total: 0, blue: 0, green: 0, loc: 0, ev: 0, cal: 0, dlc: 0 });
  if (bookName.value) {
    try {
      const list = await safeGetWorldbook(bookName.value);
      if (Array.isArray(list)) {
        bookStats.total = list.length;
        for (const e of list) {
          const nm = String(e.name || '');
          const isConst = (e as any)?.strategy?.type === 'constant' || (e as any)?.constant === true;
          if (e.enabled) {
            if (isConst) bookStats.blue++;
            else bookStats.green++;
          }
          if (nm.startsWith('[地点]')) bookStats.loc++;
          else if (/^\[历法\]\d{2}月_/.test(nm) || nm.startsWith('[事件]节日_')) bookStats.cal++;
          else if (nm.startsWith('[事件]')) bookStats.ev++;
          else if (nm.startsWith('[DLC]') || nm === 'NSFW档案') bookStats.dlc++;
        }
      }
    } catch {
      /* ignore */
    }
  }
  tick.value++;
}

function onExportFullBackup() {
  const managed: Record<string, Record<string, ManagedItemV2>> = {};
  for (const kind of INIT_CARD_KINDS) {
    managed[kind] = getManagedItems(kind);
  }
  const payload = {
    format: 'dtc-full-backup-v2',
    exportedAt: new Date().toISOString(),
    managed,
    tags: loadTags(),
    readingPrefs: localStorage.getItem('dtc_reading_prefs_v1'),
    apiPresets: localStorage.getItem('_th_api_presets_v1'),
    apiActive: localStorage.getItem('_th_api_active_v1'),
    statSnapshot: readRawStatData(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cijian-dtc-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1400);
  pushDtcNotice({ kind: 'success', message: '已导出大同层全量配置备份 JSON' });
}

function onImportFullBackup(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result || '{}'));
      let restored = 0;
      if (data?.managed && typeof data.managed === 'object') {
        for (const kind of INIT_CARD_KINDS) {
          const map = data.managed[kind];
          if (map && typeof map === 'object') {
            for (const [k, v] of Object.entries(map)) {
              addManagedItem(kind as ManagedKind, k, v as ManagedItemV2);
              restored++;
            }
          }
        }
      }
      if (typeof data?.readingPrefs === 'string') localStorage.setItem('dtc_reading_prefs_v1', data.readingPrefs);
      if (typeof data?.apiPresets === 'string') {
        localStorage.setItem('_th_api_presets_v1', data.apiPresets);
        localStorage.setItem('_th_world_api_v1', data.apiPresets);
      }
      if (typeof data?.apiActive === 'string') {
        localStorage.setItem('_th_api_active_v1', data.apiActive);
        localStorage.setItem('_th_world_api_active_v1', JSON.stringify(data.apiActive));
      }
      tick.value++;
      emit('changed');
      pushDtcNotice({ kind: 'success', message: `配置恢复完成：已导入 ${restored} 条资产与偏好配置` });
    } catch {
      pushDtcNotice({ kind: 'warn', message: '备份文件格式无效，无法恢复' });
    }
  };
  reader.readAsText(file);
}

function onResetCache() {
  resetManagedMemoryCache();
  void runAudit();
  pushDtcNotice({ kind: 'info', message: '已重建资产库内存缓存并完成重新体检' });
}

onMounted(() => {
  void runAudit();
});
</script>

<style scoped lang="scss">
.dtc-in-mask {
  position: fixed;
  inset: 0;
  z-index: 2560;
  background: rgba(8, 5, 14, 0.72);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  display: grid;
  place-items: center;
  padding: 18px;
}

.dtc-in-dialog {
  position: relative;
  width: min(860px, 95vw);
  max-height: min(86vh, 760px);
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-in-shine {
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1.3px;
  pointer-events: none;
  background: var(--dtc-shine-grad);
  background-size: 300% 300%;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask-composite: xor;
  animation: dtcShinePan 11s linear infinite;
  z-index: 3;
}

.dtc-in-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 18px;
  border-bottom: 1px solid var(--dtc-line);
  background: linear-gradient(180deg, var(--dtc-gold-soft), transparent);
  cursor: move;
  user-select: none;
}
.dtc-in-brand { display: flex; align-items: center; gap: 10px; }
.dtc-in-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-in-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; letter-spacing: 0.08em; }
.dtc-in-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }

.dtc-in-hright { display: flex; align-items: center; gap: 6px; }
.dtc-in-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-in-icon {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}

.dtc-in-body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; }

.dtc-in-scoregrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
.dtc-is-card {
  padding: 12px 13px;
  border-radius: 12px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dtc-is-card.ok { border-color: rgba(111, 216, 180, 0.34); }
.dtc-is-card.warn { border-color: rgba(240, 184, 114, 0.45); }
.dtc-is-card span { font-size: 10.5px; color: var(--dtc-gold); }
.dtc-is-card strong { font-size: 14px; color: var(--dtc-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-is-card em { font-style: normal; font-size: 11px; color: var(--dtc-muted); }

.dtc-in-sec {
  padding: 13px 15px;
  border-radius: 13px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dtc-ins-head { display: flex; align-items: center; gap: 7px; font-family: var(--dtc-font-serif); font-size: 13px; font-weight: 700; color: var(--dtc-gold-hi); }

.dtc-in-table { display: flex; flex-direction: column; gap: 6px; }
.dtc-it-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 11px;
  border-radius: 9px;
  background: var(--dtc-surface-2);
  border: 1px solid var(--dtc-line);
  font-size: 12px;
}
.dtc-it-row strong { min-width: 96px; }
.dtc-it-num { font-size: 11.5px; color: var(--dtc-muted); font-family: var(--dtc-font-num); }
.dtc-it-num.gold { color: var(--dtc-gold-hi); margin-right: auto; }
.dtc-it-badge { padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; }
.dtc-it-badge.ok { background: rgba(111, 216, 180, 0.16); color: #7ce6c2; }
.dtc-it-badge.idle { background: var(--dtc-surface); color: var(--dtc-muted); }

.dtc-in-tip { margin: 0; font-size: 12px; color: var(--dtc-muted); line-height: 1.6; }
.dtc-in-acts { display: flex; flex-wrap: wrap; gap: 8px; }
.dtc-in-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-in-btn.primary { border-color: transparent; background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }
</style>

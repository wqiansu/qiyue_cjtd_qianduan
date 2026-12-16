<template>
  <div
    id="dtc-modal-review"
    class="dtc-root dtc-rv-mask"
    role="dialog"
    aria-modal="true"
    aria-label="变量审核与历史快照中心"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-rv-dialog" :style="dialogStyle">
      <div class="dtc-rv-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <!-- 顶栏 -->
      <header class="dtc-rv-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-rv-brand">
          <span class="dtc-rv-crest"><DtcIcon name="bell" :size="15" /></span>
          <div>
            <h2>变量审核与快照中心</h2>
            <p>逐条复核 MVU 变量变动，可一键回滚或行内修正写回当前楼层</p>
          </div>
        </div>

        <nav class="dtc-rv-tabs" role="tablist" aria-label="审核分区">
          <button
            id="dtc-rv-tab-pending"
            type="button"
            role="tab"
            class="dtc-rv-tab"
            :class="{ on: activeTab === 'pending' }"
            :aria-selected="activeTab === 'pending'"
            @click="activeTab = 'pending'"
          >
            <span>待审变更</span>
            <em>{{ pendingItems.length }}</em>
          </button>
          <button
            id="dtc-rv-tab-snapshots"
            type="button"
            role="tab"
            class="dtc-rv-tab"
            :class="{ on: activeTab === 'snapshots' }"
            :aria-selected="activeTab === 'snapshots'"
            @click="activeTab = 'snapshots'"
          >
            <span>历史快照</span>
            <em>{{ snapshots.length }}</em>
          </button>
        </nav>

        <div class="dtc-rv-hacts">
          <button type="button" class="dtc-rv-close" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-rv-close" type="button" class="dtc-rv-close" aria-label="关闭变量审核中心" @click="$emit('close')">
            <DtcIcon name="close" :size="17" />
          </button>
        </div>
      </header>

      <!-- 待审变更列表 -->
      <section v-if="activeTab === 'pending'" class="dtc-rv-body">
        <div class="dtc-rv-toolbar">
          <div class="dtc-rv-search-wrap">
            <DtcIcon name="search" :size="13" />
            <input
              v-model.trim="query"
              type="search"
              class="dtc-rv-search"
              placeholder="按角色名、字段路径或数值筛选…"
            />
          </div>

          <div class="dtc-rv-batch">
            <button
              id="dtc-rv-approve-all"
              type="button"
              class="dtc-rv-btn primary"
              :disabled="!pendingItems.length || busy"
              @click="onApproveAll"
            >
              <DtcIcon name="check" :size="13" />
              <span>全部通过</span>
            </button>
            <button
              id="dtc-rv-reject-all"
              type="button"
              class="dtc-rv-btn danger"
              :disabled="!pendingItems.length || busy"
              @click="onRejectAll"
            >
              <DtcIcon name="reset" :size="13" />
              <span>{{ confirmRejectAll ? '确认全部回滚？' : '全部驳回回滚' }}</span>
            </button>
          </div>
        </div>

        <div v-if="!filteredPending.length" class="dtc-rv-empty">
          <DtcIcon name="check" :size="26" />
          <strong>{{ pendingItems.length ? '没有匹配筛选条件的变更' : '当前所有变量变更均已审核完毕' }}</strong>
          <span>每次 AI 回复触发 MVU 变量更新后，明细会自动记录于此处供你复核或一键撤回。</span>
        </div>

        <div v-else class="dtc-rv-list">
          <article v-for="item in filteredPending" :key="item.id" class="dtc-rv-card">
            <div class="dtc-rc-head">
              <span class="dtc-rc-path">{{ formatPath(item) }}</span>
              <span v-if="typeof item.diff === 'number' && item.diff !== 0" class="dtc-rc-delta" :class="item.diff > 0 ? 'up' : 'down'">
                {{ item.diff > 0 ? '+' + item.diff : item.diff }}
              </span>
              <span class="dtc-rc-meta">
                <template v-if="item.messageId >= 0">#{{ item.messageId }} · </template>{{ formatTime(item.timestamp) }}
              </span>
            </div>

            <div class="dtc-rc-diff">
              <div class="dtc-rc-val old">
                <em>原值</em>
                <span>{{ formatVal(item.oldValue) }}</span>
              </div>
              <DtcIcon name="chevron-right" :size="13" class="dtc-rc-arrow" />
              <div class="dtc-rc-val new">
                <em>新值</em>
                <span>{{ formatVal(item.newValue) }}</span>
              </div>
            </div>

            <!-- 行内改值表单 -->
            <div v-if="editingId === item.id" class="dtc-rc-edit-row">
              <input
                v-model="editDraft"
                type="text"
                class="dtc-rc-input"
                placeholder="输入修正值（数字/文本/true/false）"
                @keydown.enter.prevent="commitEdit(item)"
                @keydown.esc.prevent="editingId = ''"
              />
              <button type="button" class="dtc-rv-btn primary sm" :disabled="busy" @click="commitEdit(item)">写回</button>
              <button type="button" class="dtc-rv-btn sm" @click="editingId = ''">取消</button>
            </div>

            <div v-else class="dtc-rc-actions">
              <button type="button" class="dtc-rv-btn sm primary" :disabled="busy" @click="onApprove(item.id)">
                <DtcIcon name="check" :size="12" />
                <span>通过</span>
              </button>
              <button type="button" class="dtc-rv-btn sm" :disabled="busy" @click="startEdit(item)">
                <span>改值</span>
              </button>
              <button type="button" class="dtc-rv-btn sm danger" :disabled="busy" @click="onReject(item.id)">
                <DtcIcon name="reset" :size="12" />
                <span>驳回回滚</span>
              </button>
            </div>
          </article>
        </div>
      </section>

      <!-- 历史快照 -->
      <section v-else class="dtc-rv-body">
        <div class="dtc-rv-toolbar">
          <span class="dtc-rv-tip">系统最多自动保留最近 10 份 MVU 完整状态快照；恢复前会自动备份当前状态。</span>
          <button
            v-if="snapshots.length || pendingItems.length"
            type="button"
            class="dtc-rv-btn sm danger"
            @click="onClearAll"
          >
            {{ confirmClear ? '确认清空全部队列与快照？' : '清空历史' }}
          </button>
        </div>

        <div v-if="!snapshots.length" class="dtc-rv-empty">
          <DtcIcon name="scroll" :size="26" />
          <strong>暂无历史快照</strong>
          <span>随着对话推进和变量变更，系统会自动归档可回溯快照。</span>
        </div>

        <div v-else class="dtc-rv-list">
          <article v-for="(snap, idx) in snapshotsDesc" :key="snap.id" class="dtc-rv-card">
            <div class="dtc-rc-head">
              <strong class="dtc-rc-path">快照 #{{ snapshots.length - idx }}</strong>
              <span class="dtc-rc-meta">
                <template v-if="snap.messageId >= 0">楼层 #{{ snap.messageId }} · </template>{{ formatTime(snap.timestamp) }}
              </span>
            </div>
            <p class="dtc-snap-summary">{{ summarizeSnapshot(snap) }}</p>
            <div class="dtc-rc-actions">
              <button
                type="button"
                class="dtc-rv-btn sm primary"
                :disabled="busy"
                @click="onRestoreSnap(snap.id)"
              >
                <DtcIcon name="reset" :size="12" />
                <span>{{ confirmSnapId === snap.id ? '确认覆盖恢复？' : '恢复到此快照' }}</span>
              </button>
              <button type="button" class="dtc-rv-btn sm danger" :disabled="busy" @click="onDeleteSnap(snap.id)">
                <span>删除</span>
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import {
  applyReviewItem,
  approveAllPending,
  clearAllReviewData,
  deleteSnapshot,
  getPendingItems,
  getSnapshots,
  rejectAllPending,
  restoreSnapshot,
  subscribeReview,
  type ReviewItem,
  type SnapshotItem,
} from '../lib/v1-bridge';
import { pushDtcNotice } from '../lib/notice-bus';

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'changed'): void;
}>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 480,
  minH: 360,
});

const activeTab = ref<'pending' | 'snapshots'>('pending');
const query = ref('');
const busy = ref(false);
const pendingItems = ref<ReviewItem[]>([]);
const snapshots = ref<SnapshotItem[]>([]);

const editingId = ref('');
const editDraft = ref('');
const confirmRejectAll = ref(false);
const confirmClear = ref(false);
const confirmSnapId = ref('');
let unsub: (() => void) | null = null;

function refresh() {
  pendingItems.value = getPendingItems();
  snapshots.value = getSnapshots();
}

const filteredPending = computed(() => {
  const q = query.value.toLowerCase();
  const list = [...pendingItems.value].reverse();
  if (!q) return list;
  return list.filter(it =>
    `${formatPath(it)} ${formatVal(it.oldValue)} ${formatVal(it.newValue)}`.toLowerCase().includes(q),
  );
});

const snapshotsDesc = computed(() => [...snapshots.value].reverse());

function formatPath(it: ReviewItem): string {
  if (it.pathSegs?.length) return it.pathSegs.join(' › ');
  return (it.path || '未知路径').replace(/\./g, ' › ');
}

function formatVal(v: unknown): string {
  if (v === undefined) return '（未定义 / 新增）';
  if (v === null) return '空';
  if (typeof v === 'boolean') return v ? '是 (true)' : '否 (false)';
  if (typeof v === 'object') {
    try { return JSON.stringify(v); } catch { return String(v); }
  }
  const s = String(v);
  return s.length > 96 ? `${s.slice(0, 94)}…` : s;
}

function formatTime(ts: number): string {
  try {
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return '';
  }
}

function summarizeSnapshot(snap: SnapshotItem): string {
  const d = snap.stat_data || {};
  const w = d['世界信息'] || {};
  const npcs = d['NPC'] && typeof d['NPC'] === 'object' ? Object.keys(d['NPC']).filter(k => !k.startsWith('$')).length : 0;
  const parts = [w['日期'], w['时间'], w['具体位置'] || w['当前所处区域名称'], npcs ? `${npcs} 位角色` : ''].filter(Boolean);
  return parts.join(' · ') || '完整状态数据快照';
}

function parseEditedInput(raw: string, template: unknown): unknown {
  const s = raw.trim();
  if (typeof template === 'number') {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  if (typeof template === 'boolean') {
    if (/^(true|是|1)$/i.test(s)) return true;
    if (/^(false|否|0)$/i.test(s)) return false;
  }
  return raw;
}

function startEdit(item: ReviewItem) {
  editingId.value = item.id;
  editDraft.value = item.newValue === undefined || item.newValue === null ? '' : String(item.newValue);
}

async function commitEdit(item: ReviewItem) {
  busy.value = true;
  try {
    const val = parseEditedInput(editDraft.value, item.newValue ?? item.oldValue);
    await applyReviewItem(item.id, 'edit', val);
    editingId.value = '';
    refresh();
    emit('changed');
    pushDtcNotice({ kind: 'success', message: `已修正并写回「${formatPath(item)}」` });
  } finally {
    busy.value = false;
  }
}

async function onApprove(id: string) {
  busy.value = true;
  try {
    await applyReviewItem(id, 'approve');
    refresh();
    emit('changed');
  } finally {
    busy.value = false;
  }
}

async function onReject(id: string) {
  busy.value = true;
  try {
    await applyReviewItem(id, 'reject');
    refresh();
    emit('changed');
    pushDtcNotice({ kind: 'info', message: '已驳回该条变更并回滚到原值' });
  } finally {
    busy.value = false;
  }
}

function onApproveAll() {
  approveAllPending();
  refresh();
  emit('changed');
  pushDtcNotice({ kind: 'success', message: '已全部审核通过' });
}

async function onRejectAll() {
  if (!confirmRejectAll.value) {
    confirmRejectAll.value = true;
    setTimeout(() => { confirmRejectAll.value = false; }, 4000);
    return;
  }
  confirmRejectAll.value = false;
  busy.value = true;
  try {
    await rejectAllPending();
    refresh();
    emit('changed');
    pushDtcNotice({ kind: 'warn', message: '已批量驳回并回滚所有待审变更' });
  } finally {
    busy.value = false;
  }
}

async function onRestoreSnap(id: string) {
  if (confirmSnapId.value !== id) {
    confirmSnapId.value = id;
    setTimeout(() => { if (confirmSnapId.value === id) confirmSnapId.value = ''; }, 4000);
    return;
  }
  confirmSnapId.value = '';
  busy.value = true;
  try {
    await restoreSnapshot(id);
    refresh();
    emit('changed');
    pushDtcNotice({ kind: 'success', message: '已恢复到选定快照（原状态已自动备份）' });
  } finally {
    busy.value = false;
  }
}

function onDeleteSnap(id: string) {
  deleteSnapshot(id);
  refresh();
}

function onClearAll() {
  if (!confirmClear.value) {
    confirmClear.value = true;
    setTimeout(() => { confirmClear.value = false; }, 4000);
    return;
  }
  confirmClear.value = false;
  clearAllReviewData();
  refresh();
  emit('changed');
  pushDtcNotice({ kind: 'info', message: '已清空审核队列与历史快照' });
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}

onMounted(() => {
  refresh();
  unsub = subscribeReview(refresh);
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  unsub?.();
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped lang="scss">
.dtc-rv-mask {
  position: fixed;
  inset: 0;
  z-index: 2630;
  background: rgba(8, 5, 14, 0.74);
  -webkit-backdrop-filter: blur(14px);
  backdrop-filter: blur(14px);
  display: grid;
  place-items: center;
  padding: 20px;
}

.dtc-rv-dialog {
  position: relative;
  width: min(760px, 94vw);
  max-height: 84dvh;
  border-radius: 16px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-panel-bg);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.dtc-rv-shine {
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 2px;
  background: var(--dtc-signature);
  pointer-events: none;
}

.dtc-rv-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  cursor: move;
  user-select: none;
}
.dtc-rv-hacts { margin-left: auto; display: flex; align-items: center; gap: 6px; }
.dtc-rv-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.dtc-rv-crest {
  width: 34px; height: 34px;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
  display: grid; place-items: center; flex: none;
}
.dtc-rv-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; color: var(--dtc-ink); letter-spacing: 0.08em; }
.dtc-rv-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }

.dtc-rv-tabs { margin-left: auto; display: flex; gap: 6px; }
.dtc-rv-tab {
  display: inline-flex; align-items: center; gap: 6px;
  height: 30px; padding: 0 12px;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-family: var(--dtc-font-serif); font-size: 12px; font-weight: 600;
  cursor: pointer;
}
.dtc-rv-tab em { font-style: normal; font-family: var(--dtc-font-num); font-size: 11px; color: var(--dtc-gold-hi); }
.dtc-rv-tab.on { border-color: var(--dtc-gold-hi); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-rv-close {
  width: 36px; height: 36px; border-radius: 50%;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2); color: var(--dtc-ink);
  display: grid; place-items: center; cursor: pointer; flex: none;
}
.dtc-rv-close:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-rv-body {
  flex: 1; min-height: 0;
  display: flex; flex-direction: column;
  gap: 10px; padding: 14px 18px 16px;
  overflow: hidden;
}

.dtc-rv-toolbar {
  flex: none;
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}
.dtc-rv-search-wrap {
  flex: 1 1 220px;
  display: flex; align-items: center; gap: 7px;
  padding: 0 10px; height: 32px;
  border-radius: 8px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2); color: var(--dtc-muted);
}
.dtc-rv-search {
  flex: 1; border: none; background: transparent; outline: none;
  color: var(--dtc-ink); font-size: 12px;
}
.dtc-rv-batch { display: flex; gap: 7px; }
.dtc-rv-tip { font-size: 11.5px; color: var(--dtc-muted); }

.dtc-rv-btn {
  display: inline-flex; align-items: center; gap: 5px;
  height: 31px; padding: 0 12px;
  border-radius: 8px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg); color: var(--dtc-ink);
  font-size: 11.5px; font-weight: 600; cursor: pointer;
}
.dtc-rv-btn.sm { height: 26px; padding: 0 9px; font-size: 11px; }
.dtc-rv-btn.primary { border-color: var(--dtc-accent); background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }
.dtc-rv-btn.danger { border-color: rgba(238, 125, 141, 0.5); color: var(--dtc-danger); }
.dtc-rv-btn:disabled { opacity: 0.42; cursor: default; }

.dtc-rv-empty {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; padding: 36px 16px; text-align: center; color: var(--dtc-muted);
}
.dtc-rv-empty strong { font-family: var(--dtc-font-serif); font-size: 14px; color: var(--dtc-ink); }
.dtc-rv-empty span { font-size: 12px; max-width: 380px; }

.dtc-rv-list {
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 8px; padding-right: 4px;
}
.dtc-rv-card {
  padding: 11px 13px;
  border-radius: 11px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-elev);
  display: flex; flex-direction: column; gap: 8px;
}
.dtc-rc-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dtc-rc-path { font-family: var(--dtc-font-serif); font-size: 12.5px; font-weight: 700; color: var(--dtc-gold-hi); }
.dtc-rc-delta {
  font-family: var(--dtc-font-num); font-size: 11px; font-weight: 700;
  padding: 1px 7px; border-radius: 999px;
}
.dtc-rc-delta.up { background: var(--dtc-mint-soft); color: var(--dtc-mint); }
.dtc-rc-delta.down { background: var(--dtc-danger-soft); color: var(--dtc-danger); }
.dtc-rc-meta { margin-left: auto; font-size: 10.5px; color: var(--dtc-muted); font-family: var(--dtc-font-num); }

.dtc-rc-diff { display: flex; align-items: center; gap: 8px; }
.dtc-rc-val {
  flex: 1; min-width: 0;
  padding: 6px 9px; border-radius: 7px;
  background: var(--dtc-surface-2); border: 1px solid var(--dtc-line);
  display: flex; flex-direction: column; gap: 2px;
}
.dtc-rc-val em { font-style: normal; font-size: 9.5px; color: var(--dtc-muted); }
.dtc-rc-val span { font-size: 12px; color: var(--dtc-ink); word-break: break-word; }
.dtc-rc-val.new { border-color: rgba(229, 122, 149, 0.35); background: var(--dtc-accent-soft); }
.dtc-rc-arrow { flex: none; color: var(--dtc-gold); }

.dtc-rc-actions, .dtc-rc-edit-row { display: flex; align-items: center; gap: 7px; justify-content: flex-end; }
.dtc-rc-input {
  flex: 1; height: 28px; padding: 0 9px; border-radius: 7px;
  border: 1px solid var(--dtc-gold-hi); background: var(--dtc-surface-2); color: var(--dtc-ink); font-size: 12px;
}
.dtc-snap-summary { margin: 0; font-size: 12px; color: var(--dtc-ink-2); }
</style>

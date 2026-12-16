<template>
  <div
    id="dtc-modal-activation"
    class="dtc-root dtc-am-mask"
    role="dialog"
    aria-modal="true"
    aria-label="世界书实时激活监控与全书检视"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-am-dialog" :style="dialogStyle">
      <div class="dtc-am-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <header class="dtc-am-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-am-brand">
          <span class="dtc-am-crest"><DtcIcon name="eye" :size="15" /></span>
          <div>
            <h2>世界书激活监控 · 全书深度检视</h2>
            <p v-if="bookName">当前绑定世界书：{{ bookName }}（共 {{ allEntries.length }} 条 · 监控缓冲 {{ rounds.length }} 轮）</p>
            <p v-else>未检测到角色绑定世界书</p>
          </div>
        </div>

        <nav class="dtc-am-tabs" role="tablist">
          <button type="button" role="tab" class="dtc-am-tab" :class="{ on: tab === 'live' }" @click="tab = 'live'">
            <span>实时激活流</span>
            <em>{{ rounds.length }}</em>
          </button>
          <button type="button" role="tab" class="dtc-am-tab" :class="{ on: tab === 'inspect' }" @click="tab = 'inspect'">
            <span>全书深度检视</span>
            <em>{{ allEntries.length }}</em>
          </button>
        </nav>

        <div class="dtc-am-hright">
          <button type="button" class="dtc-am-icon" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-am-close" type="button" class="dtc-am-icon" aria-label="关闭激活监控" @click="$emit('close')">
            <DtcIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <!-- Tab 1: 实时激活监控流 -->
      <section v-if="tab === 'live'" class="dtc-am-live">
        <div class="dtc-am-bar">
          <div class="dtc-am-search">
            <DtcIcon name="search" :size="13" />
            <input v-model.trim="liveQuery" type="search" placeholder="筛选已触发条目名称、所属世界书或关键词…" />
          </div>
          <button type="button" class="dtc-am-btn" :disabled="!rounds.length" @click="clearDtcActivationRounds">
            清空记录
          </button>
        </div>

        <div v-if="!rounds.length" class="dtc-am-empty">
          <DtcIcon name="eye" :size="24" />
          <p>尚无世界书触发记录。发起一次 AI 生成后，这里会实时列出该轮实际送入提示词的蓝灯/绿灯条目。</p>
        </div>

        <div v-else class="dtc-am-rounds">
          <article v-for="(r, idx) in rounds" :key="r.id" class="dtc-am-round">
            <header class="dtc-ar-head">
              <span v-if="idx === 0" class="dtc-ar-latest">最新一轮</span>
              <strong>{{ formatTime(r.ts) }}</strong>
              <em>共触发 {{ filterRoundEntries(r.entries).length }} / {{ r.entries.length }} 条</em>
            </header>
            <div v-if="!filterRoundEntries(r.entries).length" class="dtc-ar-none">无匹配条目</div>
            <div v-else class="dtc-ar-grid">
              <button
                v-for="(e, ei) in filterRoundEntries(r.entries)"
                :key="e.uid + ':' + ei"
                type="button"
                class="dtc-ar-chip"
                title="点击跳转到全书检视并编辑该条目"
                @click="jumpInspectEntry(e.comment)"
              >
                <div class="dtc-arc-top">
                  <i class="dtc-arc-dot"></i>
                  <strong>{{ e.comment }}</strong>
                  <span>{{ e.world }}</span>
                </div>
                <div v-if="e.keys.length" class="dtc-arc-keys">词：{{ e.keys.slice(0, 5).join(' · ') }}</div>
              </button>
            </div>
          </article>
        </div>
      </section>

      <!-- Tab 2: 全书深度检视与实时编辑 -->
      <section v-else class="dtc-am-inspect">
        <aside class="dtc-ai-list-pane">
          <div class="dtc-ai-toolbar">
            <div class="dtc-am-search">
              <DtcIcon name="search" :size="13" />
              <input v-model.trim="inspectQuery" type="search" placeholder="搜索全书条目名、正文或关键词…" />
            </div>
            <div class="dtc-ai-filters">
              <button type="button" class="dtc-ai-f" :class="{ on: strategyFilter === 'all' }" @click="strategyFilter = 'all'">全部</button>
              <button type="button" class="dtc-ai-f" :class="{ on: strategyFilter === 'enabled' }" @click="strategyFilter = 'enabled'">已开</button>
              <button type="button" class="dtc-ai-f" :class="{ on: strategyFilter === 'constant' }" @click="strategyFilter = 'constant'">蓝灯</button>
              <button type="button" class="dtc-ai-f" :class="{ on: strategyFilter === 'selective' }" @click="strategyFilter = 'selective'">绿灯</button>
            </div>
          </div>

          <div class="dtc-ai-list">
            <button
              v-for="e in filteredBookEntries"
              :key="e.key"
              type="button"
              class="dtc-ai-row"
              :class="{ on: selectedEntryName === e.name }"
              @click="selectBookEntry(e)"
            >
              <div class="dtc-air-top">
                <span class="dtc-air-dot" :class="e.isConstant ? 'blue' : e.enabled ? 'green' : 'off'"></span>
                <strong>{{ e.name }}</strong>
                <em>{{ e.chars }}字</em>
              </div>
              <span class="dtc-air-sub">{{ e.isConstant ? '蓝灯常驻' : e.keys.slice(0, 3).join(' · ') || '无关键词' }}</span>
            </button>
          </div>
        </aside>

        <div class="dtc-ai-detail-pane">
          <div v-if="!selectedEntryName" class="dtc-am-empty">从左侧选择任意世界书条目即可检视正文、策略与触发关键词</div>
          <div v-else class="dtc-ai-editor">
            <div class="dtc-aie-head">
              <h3>{{ editForm.name }}</h3>
              <label class="dtc-aie-check">
                <input v-model="editForm.enabled" type="checkbox" />
                <span>{{ editForm.enabled ? '已启用' : '已停用' }}</span>
              </label>
              <select v-model="editForm.strategyType" class="dtc-aie-sel">
                <option value="constant">蓝灯常驻</option>
                <option value="selective">绿灯关键词</option>
              </select>
            </div>

            <label class="dtc-aie-lab">
              <span>触发关键词（逗号分隔）</span>
              <input v-model="editForm.keysText" type="text" placeholder="蓝灯条目可留空…" />
            </label>

            <label class="dtc-aie-lab grow">
              <span>条目正文（{{ editForm.content.length }} 字 · 约 {{ Math.ceil(editForm.content.length / 2.2) }} tok）</span>
              <textarea v-model="editForm.content" rows="13"></textarea>
            </label>

            <div class="dtc-aie-foot">
              <button type="button" class="dtc-am-btn" @click="loadBook">重新拉取</button>
              <button type="button" class="dtc-am-btn primary" :disabled="saving" @click="saveEntry">
                <DtcIcon name="check" :size="12" />
                <span>{{ saving ? '写回中…' : '保存写回世界书' }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import { pushDtcNotice } from '../lib/notice-bus';
import {
  activationRounds,
  clearDtcActivationRounds,
  type DtcActivatedEntry,
} from '../lib/activation-bus';
import {
  clearEntryCache,
  resolveActiveBoundWorldbook,
  safeGetWorldbook,
  safeUpdateWorldbookWith,
} from '../lib/v1-bridge';

const props = defineProps<{ initialTab?: 'live' | 'inspect' }>();
defineEmits<{ (e: 'close'): void }>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 580,
  minH: 420,
});

const tab = ref<'live' | 'inspect'>(props.initialTab || 'live');
const liveQuery = ref('');
const inspectQuery = ref('');
const strategyFilter = ref<'all' | 'enabled' | 'constant' | 'selective'>('all');
const bookName = ref<string | null>(null);
const rawEntries = ref<WorldbookEntry[]>([]);
const selectedEntryName = ref('');
const saving = ref(false);

const editForm = reactive({
  name: '',
  enabled: true,
  strategyType: 'selective' as 'constant' | 'selective',
  keysText: '',
  content: '',
});

const rounds = activationRounds;

function getKeys(e: WorldbookEntry): string[] {
  const s = (e as any)?.strategy?.keys;
  if (Array.isArray(s)) return s.map((k: unknown) => String(k || '').trim()).filter(Boolean);
  const k = (e as any)?.keys;
  if (Array.isArray(k)) return k.map((x: unknown) => String(x || '').trim()).filter(Boolean);
  return [];
}

const allEntries = computed(() =>
  rawEntries.value.map((e, idx) => {
    const name = String(e.name || `(无名条目#${idx})`);
    const isConstant = (e as any)?.strategy?.type === 'constant' || (e as any)?.constant === true;
    const keys = getKeys(e);
    const content = String(e.content || '');
    return {
      key: `${(e as any).uid ?? idx}:${name}`,
      name,
      enabled: !!e.enabled,
      isConstant,
      keys,
      content,
      chars: content.length,
    };
  }),
);

const filteredBookEntries = computed(() => {
  const q = inspectQuery.value.toLowerCase();
  return allEntries.value
    .filter(e => {
      if (strategyFilter.value === 'enabled' && !e.enabled) return false;
      if (strategyFilter.value === 'constant' && !e.isConstant) return false;
      if (strategyFilter.value === 'selective' && e.isConstant) return false;
      if (q && !`${e.name} ${e.keys.join(' ')} ${e.content.slice(0, 200)}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
});

function filterRoundEntries(list: DtcActivatedEntry[]): DtcActivatedEntry[] {
  const q = liveQuery.value.toLowerCase();
  if (!q) return list;
  return list.filter(e => `${e.comment} ${e.world} ${e.keys.join(' ')}`.toLowerCase().includes(q));
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString();
}

function selectBookEntry(e: (typeof allEntries.value)[number]) {
  selectedEntryName.value = e.name;
  editForm.name = e.name;
  editForm.enabled = e.enabled;
  editForm.strategyType = e.isConstant ? 'constant' : 'selective';
  editForm.keysText = e.keys.join(', ');
  editForm.content = e.content;
}

function jumpInspectEntry(comment: string) {
  tab.value = 'inspect';
  inspectQuery.value = comment;
  const hit = allEntries.value.find(e => e.name === comment || e.name.includes(comment));
  if (hit) selectBookEntry(hit);
}

async function loadBook() {
  bookName.value = resolveActiveBoundWorldbook();
  if (!bookName.value) {
    rawEntries.value = [];
    return;
  }
  const list = await safeGetWorldbook(bookName.value);
  rawEntries.value = Array.isArray(list) ? list : [];
}

async function saveEntry() {
  if (!bookName.value || !selectedEntryName.value) return;
  saving.value = true;
  try {
    const keys = editForm.keysText
      .split(/[,，、\n]/)
      .map(s => s.trim())
      .filter(Boolean);
    await safeUpdateWorldbookWith(bookName.value, entries => {
      const hit = entries.find(e => String(e.name || '') === selectedEntryName.value);
      if (!hit) return entries;
      hit.enabled = editForm.enabled;
      hit.content = editForm.content;
      if ((hit as any).strategy && typeof (hit as any).strategy === 'object') {
        (hit as any).strategy.type = editForm.strategyType;
        (hit as any).strategy.keys = keys;
      } else {
        (hit as any).constant = editForm.strategyType === 'constant';
        (hit as any).keys = keys;
      }
      return entries;
    });
    clearEntryCache();
    await loadBook();
    pushDtcNotice({ kind: 'success', message: `已写回世界书条目「${selectedEntryName.value}」` });
  } catch (err: any) {
    pushDtcNotice({ kind: 'warn', message: err?.message || '保存失败' });
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void loadBook();
});
</script>

<style scoped lang="scss">
.dtc-am-mask {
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

.dtc-am-dialog {
  position: relative;
  width: min(1040px, 95vw);
  height: min(84vh, 780px);
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-am-shine {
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

.dtc-am-head {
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
.dtc-am-brand { display: flex; align-items: center; gap: 10px; }
.dtc-am-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-am-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; letter-spacing: 0.08em; }
.dtc-am-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }

.dtc-am-tabs { display: flex; gap: 6px; }
.dtc-am-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-muted);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-am-tab em { font-style: normal; font-family: var(--dtc-font-num); }
.dtc-am-tab.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-am-hright { display: flex; align-items: center; gap: 6px; }
.dtc-am-icon {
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

.dtc-am-live { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.dtc-am-bar { display: flex; gap: 8px; padding: 10px 18px; border-bottom: 1px solid var(--dtc-line); background: var(--dtc-surface-2); }
.dtc-am-search {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface);
  color: var(--dtc-muted);
}
.dtc-am-search input { flex: 1; border: none; outline: none; background: transparent; color: var(--dtc-ink); font-size: 12px; }

.dtc-am-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-am-btn.primary { border-color: transparent; background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }

.dtc-am-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 36px;
  color: var(--dtc-muted);
  font-size: 12.5px;
  text-align: center;
}

.dtc-am-rounds { flex: 1; overflow-y: auto; padding: 14px 18px; display: flex; flex-direction: column; gap: 12px; }
.dtc-am-round { padding: 12px 14px; border-radius: 13px; border: 1px solid var(--dtc-line); background: var(--dtc-card-bg); display: flex; flex-direction: column; gap: 9px; }
.dtc-ar-head { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.dtc-ar-latest { padding: 1px 7px; border-radius: 999px; background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); font-size: 10.5px; font-weight: 700; }
.dtc-ar-head em { margin-left: auto; font-style: normal; color: var(--dtc-gold); font-family: var(--dtc-font-num); }
.dtc-ar-none { font-size: 11.5px; color: var(--dtc-muted); }
.dtc-ar-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 7px; }
.dtc-ar-chip {
  text-align: left;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dtc-ar-chip:hover { border-color: var(--dtc-gold-line); }
.dtc-arc-top { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.dtc-arc-dot { width: 7px; height: 7px; border-radius: 50%; background: #6fd8b4; flex: none; }
.dtc-arc-top strong { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-arc-top span { font-size: 10px; color: var(--dtc-gold); max-width: 90px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-arc-keys { font-size: 10.5px; color: var(--dtc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.dtc-am-inspect { flex: 1; min-height: 0; display: grid; grid-template-columns: 330px 1fr; overflow: hidden; }
@media (max-width: 780px) { .dtc-am-inspect { grid-template-columns: 1fr; overflow-y: auto; } }

.dtc-ai-list-pane { display: flex; flex-direction: column; border-right: 1px solid var(--dtc-line); min-height: 0; }
.dtc-ai-toolbar { padding: 10px 12px; border-bottom: 1px solid var(--dtc-line); display: flex; flex-direction: column; gap: 7px; }
.dtc-ai-filters { display: flex; gap: 5px; }
.dtc-ai-f {
  flex: 1;
  height: 25px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-muted);
  font-size: 11px;
  cursor: pointer;
}
.dtc-ai-f.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-ai-list { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 5px; }
.dtc-ai-row {
  text-align: left;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dtc-ai-row.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-air-top { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.dtc-air-top strong { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-air-top em { font-style: normal; font-size: 10.5px; color: var(--dtc-muted); font-family: var(--dtc-font-num); }
.dtc-air-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.dtc-air-dot.blue { background: #8ebce2; }
.dtc-air-dot.green { background: #6fd8b4; }
.dtc-air-dot.off { background: var(--dtc-faint); }
.dtc-air-sub { font-size: 10.5px; color: var(--dtc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.dtc-ai-detail-pane { padding: 14px 18px; overflow-y: auto; display: flex; flex-direction: column; }
.dtc-ai-editor { display: flex; flex-direction: column; gap: 10px; height: 100%; }
.dtc-aie-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dtc-aie-head h3 { margin: 0; margin-right: auto; font-family: var(--dtc-font-serif); font-size: 15px; color: var(--dtc-gold-hi); }
.dtc-aie-check { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; cursor: pointer; }
.dtc-aie-check input { accent-color: var(--dtc-accent); }
.dtc-aie-sel { height: 28px; padding: 0 9px; border-radius: 7px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2); color: var(--dtc-ink); font-size: 11.5px; }
.dtc-aie-lab { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: var(--dtc-gold); }
.dtc-aie-lab.grow { flex: 1; }
.dtc-aie-lab input,
.dtc-aie-lab textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 12.5px;
  font-family: inherit;
  line-height: 1.65;
}
.dtc-aie-lab textarea { flex: 1; min-height: 220px; resize: vertical; }
.dtc-aie-foot { display: flex; justify-content: flex-end; gap: 8px; padding-top: 8px; border-top: 1px solid var(--dtc-line); }
</style>

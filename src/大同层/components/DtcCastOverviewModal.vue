<template>
  <div
    id="dtc-modal-cast-overview"
    class="dtc-root dtc-co-mask"
    role="dialog"
    aria-modal="true"
    aria-label="群像角色总览与在场编排"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-co-dialog" :style="dialogStyle">
      <div class="dtc-co-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <header class="dtc-co-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-co-brand">
          <span class="dtc-co-crest"><DtcIcon name="layers" :size="15" /></span>
          <div>
            <h2>群像角色总览 · 在场编排台</h2>
            <p>主角 {{ snapshot.user.name }} · 此刻在场 {{ snapshot.present.length }} 人 · 暂离 {{ snapshot.absent.length }} 人</p>
          </div>
        </div>

        <div class="dtc-co-hright">
          <button
            id="dtc-co-edit-toggle"
            type="button"
            class="dtc-co-pill"
            :class="{ on: editMode }"
            @click="editMode = !editMode"
          >
            <DtcIcon name="sliders" :size="12" />
            <span>{{ editMode ? '编辑模式：开' : '在线编辑' }}</span>
          </button>

          <button id="dtc-co-export" type="button" class="dtc-co-pill" title="导出当前 MVU 全量状态 JSON" @click="onExport">
            <DtcIcon name="scroll" :size="12" />
            <span>导出快照</span>
          </button>

          <button type="button" class="dtc-co-icon" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>

          <button id="dtc-co-close" type="button" class="dtc-co-icon" aria-label="关闭角色总览" @click="$emit('close')">
            <DtcIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <!-- 筛选与搜索条 -->
      <div class="dtc-co-bar">
        <div class="dtc-co-filters" role="tablist" aria-label="在场状态筛选">
          <button type="button" class="dtc-co-chip" :class="{ on: filter === 'all' }" @click="filter = 'all'">
            全部 <em>{{ totalCount }}</em>
          </button>
          <button type="button" class="dtc-co-chip" :class="{ on: filter === 'present' }" @click="filter = 'present'">
            在场 <em>{{ snapshot.present.length }}</em>
          </button>
          <button type="button" class="dtc-co-chip" :class="{ on: filter === 'absent' }" @click="filter = 'absent'">
            离场 <em>{{ snapshot.absent.length }}</em>
          </button>
        </div>

        <div class="dtc-co-search-wrap">
          <DtcIcon name="search" :size="13" />
          <input v-model.trim="query" type="search" class="dtc-co-search" placeholder="搜索角色名、封号、心情或状态…" />
        </div>

        <div class="dtc-co-view">
          <button type="button" class="dtc-co-vbtn" :class="{ on: viewMode === 'card' }" @click="viewMode = 'card'">画卡</button>
          <button type="button" class="dtc-co-vbtn" :class="{ on: viewMode === 'row' }" @click="viewMode = 'row'">名册</button>
        </div>
      </div>

      <!-- 编辑模式下：世界信息（日期/时间/天气/区域/地点）行内直改条 -->
      <section v-if="editMode && snapshot.world.length" class="dtc-co-world-edit" aria-label="编辑世界信息">
        <label v-for="w in snapshot.world" :key="w.label" class="dtc-cwe-cell">
          <span>{{ w.label }}</span>
          <input
            type="text"
            :value="w.value"
            @change="onWorldChange(w.label, ($event.target as HTMLInputElement).value)"
          />
        </label>
      </section>

      <!-- 角色网格/列表 -->
      <div class="dtc-co-body">
        <div v-if="!filteredRows.length" class="dtc-co-empty">未找到匹配的角色</div>

        <div v-else-if="viewMode === 'card'" class="dtc-co-grid">
          <article
            v-for="row in filteredRows"
            :key="row.key"
            class="dtc-co-card"
            :class="{ user: row.isUser, here: !row.isUser && row.actor.present }"
          >
            <div class="dtc-cc-top">
              <div class="dtc-cc-ava" @click="focusAndOpenArchive(row.key, false)">
                <img v-if="row.actor.avatar" :src="row.actor.avatar" :alt="row.actor.name" />
                <em v-else>{{ (row.actor.name || '此').slice(0, 1) }}</em>
              </div>
              <div class="dtc-cc-meta">
                <div class="dtc-cc-nrow">
                  <strong>{{ row.actor.name }}</strong>
                  <span v-if="row.isUser" class="dtc-cc-tag user">主角</span>
                  <button
                    v-else
                    type="button"
                    class="dtc-cc-tag"
                    :class="row.actor.present ? 'here' : 'away'"
                    title="点击切换该角色是否在场"
                    @click="onTogglePresence(row.actor.name)"
                  >
                    {{ row.actor.present ? '在场' : '离场' }}
                  </button>
                </div>
                <span class="dtc-cc-title">{{ primaryTitle(row.actor) }}</span>
                <div v-if="row.actor.moodTags.length" class="dtc-cc-moods">
                  <span v-for="m in row.actor.moodTags.slice(0, 3)" :key="m">{{ m.split(/[（(]/)[0] }}</span>
                </div>
              </div>
            </div>

            <!-- 五维速览（编辑模式下可直接滑动修改） -->
            <div v-if="!row.isUser && row.actor.metrics.length" class="dtc-cc-metrics">
              <div v-for="m in row.actor.metrics" :key="m.key" class="dtc-cm-row">
                <span>{{ m.label }}</span>
                <template v-if="editMode">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    :value="m.value"
                    @change="onMetricChange(row.actor.name, m.key, ($event.target as HTMLInputElement).value)"
                  />
                </template>
                <span v-else class="dtc-cm-tr"><i :style="{ width: m.value + '%', background: metricGrad(m.cls) }"></i></span>
                <strong>{{ m.value }}</strong>
              </div>
            </div>

            <!-- 主角货币与修为概要 -->
            <div v-else-if="row.isUser" class="dtc-cc-user-info">
              <span v-for="c in row.actor.currencies" :key="c.label" class="dtc-cu-pill">
                <DtcIcon name="coin" :size="11" /> {{ c.label }}：{{ c.value }}
              </span>
              <span class="dtc-cu-pill">修为 {{ row.actor.attrs.length }} 项</span>
              <span class="dtc-cu-pill">行囊 {{ row.actor.items.length }}</span>
            </div>

            <!-- 状态摘要 -->
            <div v-if="row.actor.status.length" class="dtc-cc-statuses">
              <span v-for="st in row.actor.status.slice(0, 3)" :key="st.name" class="dtc-cs-chip">{{ st.name }}</span>
              <span v-if="row.actor.status.length > 3" class="dtc-cs-more">+{{ row.actor.status.length - 3 }}</span>
            </div>

            <div class="dtc-cc-acts">
              <button type="button" class="dtc-ca-btn" @click="focusInShrine(row.key)">聚焦左栏</button>
              <button type="button" class="dtc-ca-btn primary" @click="focusAndOpenArchive(row.key, editMode)">
                {{ editMode ? '全量编辑' : '典藏档案' }}
              </button>
            </div>
          </article>
        </div>

        <!-- 名册紧凑列表视图 -->
        <div v-else class="dtc-co-rows">
          <div v-for="row in filteredRows" :key="row.key" class="dtc-co-line">
            <span class="dtc-cl-ava">
              <img v-if="row.actor.avatar" :src="row.actor.avatar" :alt="row.actor.name" />
              <em v-else>{{ (row.actor.name || '此').slice(0, 1) }}</em>
            </span>
            <strong class="dtc-cl-name">{{ row.actor.name }}</strong>
            <span class="dtc-cl-title">{{ primaryTitle(row.actor) }}</span>
            <span v-if="!row.isUser && row.actor.metrics.length" class="dtc-cl-heart">
              好感 {{ row.actor.metrics[0]?.value ?? 0 }}
            </span>
            <button
              v-if="!row.isUser"
              type="button"
              class="dtc-cc-tag"
              :class="row.actor.present ? 'here' : 'away'"
              @click="onTogglePresence(row.actor.name)"
            >
              {{ row.actor.present ? '在场' : '离场' }}
            </button>
            <button type="button" class="dtc-ca-btn" @click="focusInShrine(row.key)">切至左栏</button>
            <button type="button" class="dtc-ca-btn primary" @click="focusAndOpenArchive(row.key, editMode)">档案</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import { actorKey, listAllActors } from '../lib/theater-state';
import { METRIC_GEM_MAP, parseIdentityTitles } from '../lib/dossier-actions';
import {
  exportStatSnapshotJson,
  toggleNpcPresenceLive,
  updateNpcMetricLive,
  updateWorldFieldLive,
} from '../lib/mvu-editor';
import type { SnapActor, WorldSnapshot } from '../lib/v1-bridge';

const props = defineProps<{ snapshot: WorldSnapshot }>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'changed'): void;
  (e: 'select-actor', key: string): void;
  (e: 'open-archive', key: string, editMode: boolean): void;
}>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 520,
  minH: 380,
});

const filter = ref<'all' | 'present' | 'absent'>('all');
const viewMode = ref<'card' | 'row'>('card');
const query = ref('');
const editMode = ref(false);

const allRows = computed(() => listAllActors(props.snapshot));
const totalCount = computed(() => allRows.value.length);

const filteredRows = computed(() => {
  const q = query.value.toLowerCase();
  return allRows.value.filter(item => {
    if (filter.value === 'present' && !item.isUser && !item.actor.present) return false;
    if (filter.value === 'absent' && (item.isUser || item.actor.present)) return false;
    if (!q) return true;
    const hay = [
      item.actor.name,
      ...item.actor.headline.map(h => h.value),
      ...item.actor.moodTags,
      ...item.actor.status.map(s => s.name),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
});

function primaryTitle(actor: SnapActor): string {
  const idVal = actor.headline.find(h => h.label === '身份')?.value || actor.headline[0]?.value || '';
  return parseIdentityTitles(idVal).primary || '此间人物';
}

function metricGrad(cls: string): string {
  return (METRIC_GEM_MAP[cls] || METRIC_GEM_MAP.heart).grad;
}

function onTogglePresence(name: string) {
  if (toggleNpcPresenceLive(name)) emit('changed');
}

function onMetricChange(name: string, key: string, rawVal: string) {
  if (updateNpcMetricLive(name, key, Number(rawVal))) emit('changed');
}

function onWorldChange(label: string, val: string) {
  if (updateWorldFieldLive(label, val)) emit('changed');
}

function focusInShrine(key: string) {
  emit('select-actor', key);
  emit('close');
}

function focusAndOpenArchive(key: string, openEdit: boolean) {
  emit('open-archive', key, openEdit);
  emit('close');
}

function onExport() {
  exportStatSnapshotJson(props.snapshot);
}

void actorKey;
</script>

<style scoped lang="scss">
.dtc-co-mask {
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

.dtc-co-dialog {
  position: relative;
  width: min(1040px, 95vw);
  height: min(82vh, 780px);
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-co-shine {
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
  z-index: 2;
}

.dtc-co-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--dtc-line);
  background: linear-gradient(180deg, var(--dtc-gold-soft), transparent);
  cursor: move;
  user-select: none;
}
.dtc-co-brand { display: flex; align-items: center; gap: 11px; }
.dtc-co-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
}
.dtc-co-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; letter-spacing: 0.08em; }
.dtc-co-brand p { margin: 2px 0 0; font-size: 11.5px; color: var(--dtc-muted); }

.dtc-co-hright { display: flex; align-items: center; gap: 7px; }
.dtc-co-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-co-pill.on {
  border-color: var(--dtc-accent);
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}
.dtc-co-icon {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.dtc-co-icon:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-co-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
}
.dtc-co-filters,
.dtc-co-view { display: inline-flex; gap: 5px; }
.dtc-co-chip,
.dtc-co-vbtn {
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-muted);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-co-chip em { font-style: normal; margin-left: 3px; font-family: var(--dtc-font-num); }
.dtc-co-chip.on,
.dtc-co-vbtn.on {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}
.dtc-co-search-wrap {
  flex: 1;
  min-width: 180px;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface);
  color: var(--dtc-muted);
}
.dtc-co-search {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: var(--dtc-ink);
  font-size: 12.5px;
}

.dtc-co-world-edit {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 8px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--dtc-line);
  background: var(--dtc-gold-soft);
}
.dtc-cwe-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 10.5px;
  color: var(--dtc-gold-hi);
}
.dtc-cwe-cell input {
  height: 28px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface);
  color: var(--dtc-ink);
  font-size: 12px;
}

.dtc-co-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 18px;
}
.dtc-co-empty { text-align: center; padding: 48px; color: var(--dtc-muted); }

.dtc-co-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}

.dtc-co-card {
  padding: 13px;
  border-radius: 14px;
  background: var(--dtc-card-bg);
  border: 1px solid var(--dtc-line);
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: border-color 160ms, transform 160ms;
}
.dtc-co-card:hover { border-color: var(--dtc-gold-line); transform: translateY(-1px); }
.dtc-co-card.here { border-color: rgba(111, 216, 180, 0.34); }
.dtc-co-card.user { border-color: var(--dtc-gold-line); }

.dtc-cc-top { display: flex; gap: 11px; align-items: center; }
.dtc-cc-ava {
  width: 54px;
  height: 66px;
  flex: none;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  cursor: pointer;
  display: grid;
  place-items: center;
}
.dtc-cc-ava img { width: 100%; height: 100%; object-fit: cover; object-position: center top; }
.dtc-cc-ava em { font-style: normal; font-family: var(--dtc-font-serif); font-size: 20px; color: var(--dtc-gold); }

.dtc-cc-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dtc-cc-nrow { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.dtc-cc-nrow strong { font-family: var(--dtc-font-serif); font-size: 14.5px; color: var(--dtc-ink); }
.dtc-cc-title { font-size: 11px; color: var(--dtc-gold); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.dtc-cc-tag {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}
.dtc-cc-tag.user { border-color: var(--dtc-gold-line); color: var(--dtc-gold-hi); cursor: default; }
.dtc-cc-tag.here { border-color: rgba(111, 216, 180, 0.45); background: rgba(111, 216, 180, 0.14); color: #7ae5c0; }
.dtc-cc-tag.away:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-cc-moods { display: flex; flex-wrap: wrap; gap: 4px; }
.dtc-cc-moods span {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}

.dtc-cc-metrics { display: flex; flex-direction: column; gap: 5px; }
.dtc-cm-row { display: grid; grid-template-columns: 30px 1fr 26px; align-items: center; gap: 7px; font-size: 11px; }
.dtc-cm-row span:first-child { color: var(--dtc-muted); }
.dtc-cm-row input[type="range"] { width: 100%; accent-color: var(--dtc-accent); }
.dtc-cm-tr { height: 5px; border-radius: 999px; background: var(--dtc-dot); overflow: hidden; }
.dtc-cm-tr i { display: block; height: 100%; border-radius: 999px; }
.dtc-cm-row strong { text-align: right; font-family: var(--dtc-font-num); color: var(--dtc-gold-hi); }

.dtc-cc-user-info { display: flex; flex-wrap: wrap; gap: 6px; }
.dtc-cu-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 7px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 11px;
}

.dtc-cc-statuses { display: flex; flex-wrap: wrap; gap: 4px; }
.dtc-cs-chip {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink-2);
}
.dtc-cs-more { font-size: 10.5px; color: var(--dtc-muted); }

.dtc-cc-acts { display: flex; gap: 7px; margin-top: auto; }
.dtc-ca-btn {
  flex: 1;
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-ca-btn:hover { border-color: var(--dtc-gold-hi); color: var(--dtc-ink); }
.dtc-ca-btn.primary {
  border-color: transparent;
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}

.dtc-co-rows { display: flex; flex-direction: column; gap: 6px; }
.dtc-co-line {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
}
.dtc-cl-ava {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  overflow: hidden;
  border: 1px solid var(--dtc-gold-line);
  display: grid;
  place-items: center;
  flex: none;
}
.dtc-cl-ava img { width: 100%; height: 100%; object-fit: cover; object-position: center top; }
.dtc-cl-ava em { font-style: normal; font-size: 12px; color: var(--dtc-gold); }
.dtc-cl-name { font-family: var(--dtc-font-serif); font-size: 13.5px; min-width: 64px; }
.dtc-cl-title { flex: 1; min-width: 0; font-size: 11.5px; color: var(--dtc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-cl-heart { font-family: var(--dtc-font-num); font-size: 11.5px; color: var(--dtc-accent-ink); }
.dtc-co-line .dtc-ca-btn { flex: none; }
</style>

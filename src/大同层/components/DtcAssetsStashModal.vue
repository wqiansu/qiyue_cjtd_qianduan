<template>
  <div
    id="dtc-modal-assets-stash"
    class="dtc-root dtc-as-mask"
    role="dialog"
    aria-modal="true"
    aria-label="世界资产库与跨存档储物间"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-as-dialog" :style="dialogStyle">
      <div class="dtc-as-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <!-- 顶栏 -->
      <header class="dtc-as-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-as-brand">
          <span class="dtc-as-crest"><DtcIcon name="bag" :size="15" /></span>
          <div>
            <h2>世界资产库 · 跨存档储物间</h2>
            <p>统一收纳管理地点、事件簿、DLC 与跨存档物品/技艺/衣物/状态，支持一键下发角色或写入世界书</p>
          </div>
        </div>

        <div class="dtc-as-hright">
          <label class="dtc-as-pill" title="导入 JSON 资产包">
            <DtcIcon name="layers" :size="12" />
            <span>导入 JSON</span>
            <input type="file" accept=".json,application/json" hidden @change="onImportJson" />
          </label>
          <button type="button" class="dtc-as-pill" title="导出当前分类资产为 JSON" @click="onExportJson">
            <DtcIcon name="scroll" :size="12" />
            <span>导出本类</span>
          </button>
          <button type="button" class="dtc-as-icon" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-as-close" type="button" class="dtc-as-icon" aria-label="关闭资产库与储物间" @click="$emit('close')">
            <DtcIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <!-- 七分类页签 -->
      <nav class="dtc-as-tabs" role="tablist" aria-label="资产与储物分类">
        <button
          v-for="t in KIND_TABS"
          :key="t.id"
          type="button"
          role="tab"
          class="dtc-as-tab"
          :class="{ on: activeKind === t.id }"
          :aria-selected="activeKind === t.id"
          @click="switchKind(t.id)"
        >
          <DtcIcon :name="t.icon" :size="13" />
          <span>{{ t.label }}</span>
          <em>{{ countForKind(t.id) }}</em>
        </button>
      </nav>

      <!-- 主体双栏 -->
      <div class="dtc-as-body">
        <!-- 左栏：检索、标签筛选与条目名录 -->
        <aside class="dtc-as-list-pane">
          <div class="dtc-as-toolbar">
            <div class="dtc-as-search-wrap">
              <DtcIcon name="search" :size="13" />
              <input v-model.trim="query" type="search" placeholder="搜索名称、正文或标签…" />
            </div>
            <button type="button" class="dtc-as-mini" :class="{ on: onlyFav }" @click="onlyFav = !onlyFav">
              <DtcIcon name="star" :size="12" />
              <span>收藏</span>
            </button>
            <button type="button" class="dtc-as-mini primary" @click="startCreate">
              <span>+ 新建</span>
            </button>
          </div>

          <!-- 标签筛选带 -->
          <div v-if="kindTags.length" class="dtc-as-tags">
            <button type="button" class="dtc-at-pill" :class="{ on: selectedTag === '' }" @click="selectedTag = ''">全部标签</button>
            <button
              v-for="tg in kindTags"
              :key="tg.name"
              type="button"
              class="dtc-at-pill"
              :class="{ on: selectedTag === tg.name }"
              @click="selectedTag = selectedTag === tg.name ? '' : tg.name"
            >
              <i :style="{ background: tg.color }"></i>
              <span>{{ tg.name }}</span>
            </button>
          </div>

          <div class="dtc-as-list">
            <div v-if="!filteredItems.length" class="dtc-as-empty">当前分类暂无条目，可点击右上「+ 新建」或导入 JSON。</div>
            <button
              v-for="row in filteredItems"
              :key="row.name"
              type="button"
              class="dtc-as-row"
              :class="{ on: selectedName === row.name && !creating }"
              @click="selectItem(row.name)"
            >
              <div class="dtc-ar-top">
                <strong class="dtc-ar-name">{{ row.name }}</strong>
                <span v-if="row.item.favorite" class="dtc-ar-star" title="已收藏"><DtcIcon name="star" :size="11" /></span>
                <span v-if="row.item.locked" class="dtc-ar-lock" title="已锁定"><DtcIcon name="pin" :size="11" /></span>
              </div>
              <p class="dtc-ar-desc">{{ row.item.desc || '（暂无描述正文）' }}</p>
              <div v-if="row.item.tags.length" class="dtc-ar-tags">
                <span v-for="t in row.item.tags.slice(0, 4)" :key="t">{{ t }}</span>
              </div>
            </button>
          </div>
        </aside>

        <!-- 右栏：详览编辑台 + 下发/写回动作区 -->
        <section class="dtc-as-editor-pane">
          <div v-if="!selectedName && !creating" class="dtc-as-placeholder">
            <DtcIcon name="diamond" :size="26" />
            <p>从左侧选择一条资产或储物条目查看编辑，或点击「+ 新建」创建新条目</p>
          </div>

          <div v-else class="dtc-as-editor">
            <div class="dtc-ae-head">
              <input
                v-model.trim="form.name"
                type="text"
                class="dtc-ae-title-inp"
                :disabled="!creating"
                :placeholder="`输入${activeTabMeta.label}名称…`"
              />
              <template v-if="!creating && selectedItem">
                <button type="button" class="dtc-as-mini" :class="{ on: selectedItem.favorite }" @click="onToggleFav">
                  <DtcIcon name="star" :size="12" />
                  <span>{{ selectedItem.favorite ? '已收藏' : '收藏' }}</span>
                </button>
                <button type="button" class="dtc-as-mini" :class="{ on: selectedItem.locked }" @click="onToggleLock">
                  <DtcIcon name="pin" :size="12" />
                  <span>{{ selectedItem.locked ? '已锁定' : '锁定' }}</span>
                </button>
                <button type="button" class="dtc-as-mini" @click="onDuplicate">复制</button>
                <button
                  type="button"
                  class="dtc-as-mini danger"
                  :disabled="!!selectedItem.locked"
                  @click="onDelete"
                >
                  {{ confirmDelete ? '确认删除？' : '删除' }}
                </button>
              </template>
            </div>

            <label class="dtc-ae-lab">
              <span>正文描述 / 设定内容</span>
              <textarea v-model="form.desc" rows="10" placeholder="填写详细设定、效果、来源或剧情描述…"></textarea>
            </label>

            <div class="dtc-ae-lab">
              <span>分类标签（逗号分隔，自动同步至标签库）</span>
              <input v-model="form.tagsText" type="text" placeholder="如：常用, 重要, 秘境" />
            </div>

            <!-- 动作栏：保存 + 写入世界书 / 下发给角色 -->
            <div class="dtc-ae-actions">
              <button type="button" class="dtc-as-btn primary" @click="onSaveItem">
                <DtcIcon name="check" :size="13" />
                <span>{{ creating ? '创建条目' : '保存修改' }}</span>
              </button>

              <!-- 地点/事件簿/DLC：一键写入当前绑定世界书 -->
              <button
                v-if="!creating && isWorldbookKind"
                type="button"
                class="dtc-as-btn"
                :disabled="busy"
                @click="onPushToWorldbook"
              >
                <DtcIcon name="scroll" :size="13" />
                <span>写入角色世界书</span>
              </button>

              <!-- 储物间条目：一键发放给主角或任意在场/离场 NPC -->
              <div v-if="!creating && !isWorldbookKind" class="dtc-ae-grant">
                <select v-model="grantTarget" class="dtc-ae-sel" aria-label="选择发放目标角色">
                  <option value="__user__">主角 · {{ snapshot.user.name }}</option>
                  <option v-for="npc in allNpcs" :key="npc.name" :value="'npc:' + npc.name">
                    {{ npc.present ? '在场 · ' : '离场 · ' }}{{ npc.name }}
                  </option>
                </select>
                <button type="button" class="dtc-as-btn" @click="onGrantToActor">
                  <DtcIcon name="gift" :size="13" />
                  <span>发放至角色</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import { pushDtcNotice } from '../lib/notice-bus';
import { addActorEntryLive, type EditableEntryKind } from '../lib/mvu-editor';
import {
  addManagedItem,
  addTag,
  clearEntryCache,
  copyManagedItem,
  deleteManagedItem,
  ensureManagedKindInitialized,
  getManagedItems,
  loadTags,
  MANAGED_CFG,
  resolveActiveBoundWorldbook,
  safeUpdateWorldbookWith,
  saveManagedOverrides,
  TAG_COLOR_PALETTE,
  toggleFavorite,
  toggleLock,
  type ManagedItemV2,
  type ManagedKind,
  type WorldSnapshot,
} from '../lib/v1-bridge';

const props = defineProps<{
  snapshot: WorldSnapshot;
  initialKind?: ManagedKind;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'changed'): void;
}>();

const KIND_TABS: Array<{ id: ManagedKind; label: string; icon: DtcIconName }> = [
  { id: 'location', label: '地点资产', icon: 'map' },
  { id: 'event', label: '事件簿', icon: 'scroll' },
  { id: 'dlc', label: 'DLC 扩展', icon: 'diamond' },
  { id: 'stash-item', label: '储物·物品', icon: 'bag' },
  { id: 'stash-skill', label: '储物·技艺', icon: 'skills' },
  { id: 'stash-clothing', label: '储物·衣物', icon: 'top' },
  { id: 'stash-status', label: '储物·状态', icon: 'status' },
];

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 580,
  minH: 420,
});

const activeKind = ref<ManagedKind>(props.initialKind || 'location');
const versionTick = ref(0);
const query = ref('');
const onlyFav = ref(false);
const selectedTag = ref('');
const selectedName = ref('');
const creating = ref(false);
const confirmDelete = ref(false);
const busy = ref(false);
const grantTarget = ref('__user__');

const form = reactive({ name: '', desc: '', tagsText: '' });

for (const t of KIND_TABS) {
  try {
    ensureManagedKindInitialized(t.id);
  } catch {
    /* ignore */
  }
}

const activeTabMeta = computed(() => KIND_TABS.find(t => t.id === activeKind.value) || KIND_TABS[0]);
const isWorldbookKind = computed(
  () => activeKind.value === 'location' || activeKind.value === 'event' || activeKind.value === 'dlc',
);
const allNpcs = computed(() => [...props.snapshot.present, ...props.snapshot.absent]);

function countForKind(kind: ManagedKind): number {
  void versionTick.value;
  try {
    return Object.keys(getManagedItems(kind)).length;
  } catch {
    return 0;
  }
}

const currentMap = computed<Record<string, ManagedItemV2>>(() => {
  void versionTick.value;
  try {
    return getManagedItems(activeKind.value);
  } catch {
    return {};
  }
});

const kindTags = computed(() => {
  void versionTick.value;
  const tagMap = loadTags()[activeKind.value] || {};
  return Object.entries(tagMap).map(([name, meta]) => ({ name, color: meta.color || '#d6a882' }));
});

const filteredItems = computed(() => {
  const q = query.value.toLowerCase();
  return Object.entries(currentMap.value)
    .map(([name, item]) => ({ name, item }))
    .filter(({ name, item }) => {
      if (onlyFav.value && !item.favorite) return false;
      if (selectedTag.value && !item.tags.includes(selectedTag.value)) return false;
      if (q && !`${name} ${item.desc} ${item.tags.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      if (!!a.item.favorite !== !!b.item.favorite) return a.item.favorite ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
});

const selectedItem = computed<ManagedItemV2 | null>(() =>
  selectedName.value ? currentMap.value[selectedName.value] || null : null,
);

function switchKind(kind: ManagedKind) {
  activeKind.value = kind;
  selectedTag.value = '';
  selectedName.value = '';
  creating.value = false;
  confirmDelete.value = false;
}

function selectItem(name: string) {
  const it = currentMap.value[name];
  if (!it) return;
  creating.value = false;
  confirmDelete.value = false;
  selectedName.value = name;
  form.name = name;
  form.desc = it.desc || '';
  form.tagsText = (it.tags || []).join(', ');
}

function startCreate() {
  creating.value = true;
  confirmDelete.value = false;
  selectedName.value = '';
  form.name = '';
  form.desc = '';
  form.tagsText = '';
}

function parseTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，、\s]+/)
        .map(s => s.trim())
        .filter(Boolean),
    ),
  );
}

function onSaveItem() {
  const name = form.name.trim();
  if (!name) {
    pushDtcNotice({ kind: 'warn', message: '请先填写条目名称' });
    return;
  }
  const tags = parseTags(form.tagsText);
  const existingTags = loadTags()[activeKind.value] || {};
  tags.forEach((t, idx) => {
    if (!existingTags[t]) {
      addTag(activeKind.value, t, { color: TAG_COLOR_PALETTE[idx % TAG_COLOR_PALETTE.length] || '#d6a882', desc: '' });
    }
  });
  const prev = currentMap.value[name];
  addManagedItem(activeKind.value, name, {
    ...(prev || {}),
    desc: form.desc,
    tags,
  });
  versionTick.value++;
  creating.value = false;
  selectedName.value = name;
  pushDtcNotice({ kind: 'success', message: `已保存「${name}」` });
}

function onToggleFav() {
  if (!selectedName.value) return;
  toggleFavorite(activeKind.value, selectedName.value);
  versionTick.value++;
}

function onToggleLock() {
  if (!selectedName.value) return;
  toggleLock(activeKind.value, selectedName.value);
  versionTick.value++;
}

function onDuplicate() {
  if (!selectedName.value) return;
  const nextName = copyManagedItem(activeKind.value, selectedName.value);
  versionTick.value++;
  if (nextName) {
    selectItem(nextName);
    pushDtcNotice({ kind: 'success', message: `已复制为「${nextName}」` });
  }
}

function onDelete() {
  if (!selectedName.value) return;
  if (!confirmDelete.value) {
    confirmDelete.value = true;
    return;
  }
  const nm = selectedName.value;
  deleteManagedItem(activeKind.value, nm);
  saveManagedOverrides(activeKind.value);
  selectedName.value = '';
  confirmDelete.value = false;
  versionTick.value++;
  pushDtcNotice({ kind: 'info', message: `已删除「${nm}」` });
}

async function onPushToWorldbook() {
  if (!selectedName.value || !selectedItem.value) return;
  const book = resolveActiveBoundWorldbook();
  if (!book) {
    pushDtcNotice({ kind: 'warn', message: '未检测到当前角色卡绑定的世界书' });
    return;
  }
  busy.value = true;
  try {
    const prefix = MANAGED_CFG[activeKind.value]?.prefix || '';
    const fullName = selectedName.value.startsWith(prefix) ? selectedName.value : `${prefix}${selectedName.value}`;
    const bodyText = form.desc;
    await safeUpdateWorldbookWith(book, entries => {
      const hit = entries.find(e => String(e.name || '') === fullName);
      if (hit) {
        hit.content = bodyText;
        hit.enabled = true;
      } else {
        entries.push({
          uid: Date.now(),
          name: fullName,
          enabled: true,
          strategy: { type: 'selective', keys: [selectedName.value], keys_secondary: { logic: 'and_any', keys: [] }, scan_depth: 'same_as_global' },
          position: { type: 'before_character_definition', role: 'system', depth: 4, order: 100 },
          content: bodyText,
          probability: 100,
          recursion: { prevent_incoming: false, prevent_outgoing: false, delay_until: null },
          effect: { sticky: null, cooldown: null, delay: null },
        } as unknown as WorldbookEntry);
      }
      return entries;
    });
    clearEntryCache();
    pushDtcNotice({ kind: 'success', message: `已写入世界书《${book}》：${fullName}` });
  } catch (err: any) {
    pushDtcNotice({ kind: 'warn', message: err?.message || '写入世界书失败' });
  } finally {
    busy.value = false;
  }
}

function onGrantToActor() {
  if (!selectedName.value) return;
  const kindMap: Partial<Record<ManagedKind, EditableEntryKind>> = {
    'stash-item': 'item',
    'stash-skill': 'skill',
    'stash-clothing': 'clothing',
    'stash-status': 'status',
  };
  const targetKind = kindMap[activeKind.value];
  if (!targetKind) return;
  const isUser = grantTarget.value === '__user__';
  const actorName = isUser ? props.snapshot.user.name : grantTarget.value.slice(4);
  const payload =
    targetKind === 'item'
      ? { 数量: 1, 描述: form.desc, 来源: '储物间下发' }
      : targetKind === 'skill'
        ? { 等级: '熟练', 描述: form.desc }
        : targetKind === 'clothing'
          ? { 部位: '上衣', 款式颜色: form.desc, 穿着情况: '穿着', 破损状态: '完好无缺' }
          : { 效果: form.desc, 持续时间: '短期', 来源: '储物间下发' };
  if (addActorEntryLive(actorName, isUser, targetKind, selectedName.value, payload)) {
    emit('changed');
  }
}

function onExportJson() {
  const payload = {
    kind: activeKind.value,
    exportedAt: new Date().toISOString(),
    items: currentMap.value,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cijian-${activeKind.value}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  pushDtcNotice({ kind: 'success', message: `已导出「${activeTabMeta.value.label}」JSON` });
}

function onImportJson(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || '{}'));
      const map = parsed?.items && typeof parsed.items === 'object' ? parsed.items : parsed;
      let count = 0;
      for (const [k, v] of Object.entries(map || {})) {
        if (!k || k.startsWith('_') || k === 'exportedAt' || k === 'kind') continue;
        if (typeof v === 'string') {
          addManagedItem(activeKind.value, k, { desc: v, tags: [] });
          count++;
        } else if (v && typeof v === 'object') {
          addManagedItem(activeKind.value, k, v as ManagedItemV2);
          count++;
        }
      }
      versionTick.value++;
      pushDtcNotice({ kind: 'success', message: `已导入 ${count} 条至「${activeTabMeta.value.label}」` });
    } catch {
      pushDtcNotice({ kind: 'warn', message: 'JSON 格式解析失败，请确认文件内容有效' });
    }
  };
  reader.readAsText(file);
}
</script>

<style scoped lang="scss">
.dtc-as-mask {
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

.dtc-as-dialog {
  position: relative;
  width: min(1060px, 95vw);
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

.dtc-as-shine {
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

.dtc-as-head {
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
.dtc-as-brand { display: flex; align-items: center; gap: 10px; }
.dtc-as-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-as-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; letter-spacing: 0.08em; }
.dtc-as-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }

.dtc-as-hright { display: flex; align-items: center; gap: 6px; }
.dtc-as-pill {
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
.dtc-as-pill:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }
.dtc-as-icon {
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
.dtc-as-icon:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-as-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 18px;
  border-bottom: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  overflow-x: auto;
}
.dtc-as-tab {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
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
.dtc-as-tab em { font-style: normal; font-family: var(--dtc-font-num); opacity: 0.85; }
.dtc-as-tab.on {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}

.dtc-as-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 330px 1fr;
  overflow: hidden;
}
@media (max-width: 780px) { .dtc-as-body { grid-template-columns: 1fr; overflow-y: auto; } }

.dtc-as-list-pane {
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--dtc-line);
  min-height: 0;
}
.dtc-as-toolbar { display: flex; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--dtc-line); }
.dtc-as-search-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
}
.dtc-as-search-wrap input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; color: var(--dtc-ink); font-size: 12px; }

.dtc-as-mini {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-as-mini.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }
.dtc-as-mini.primary { border-color: transparent; background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }
.dtc-as-mini.danger { color: var(--dtc-danger); }

.dtc-as-tags { display: flex; flex-wrap: wrap; gap: 5px; padding: 7px 12px; border-bottom: 1px solid var(--dtc-line); }
.dtc-at-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-size: 10.5px;
  cursor: pointer;
}
.dtc-at-pill i { width: 6px; height: 6px; border-radius: 50%; }
.dtc-at-pill.on { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); background: var(--dtc-accent-soft); }

.dtc-as-list { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.dtc-as-empty { padding: 30px 14px; text-align: center; font-size: 12px; color: var(--dtc-muted); }
.dtc-as-row {
  text-align: left;
  padding: 10px 11px;
  border-radius: 10px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dtc-as-row:hover { border-color: var(--dtc-gold-line); }
.dtc-as-row.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-ar-top { display: flex; align-items: center; gap: 6px; }
.dtc-ar-name { font-size: 13px; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-ar-star { color: var(--dtc-gold-hi); }
.dtc-ar-lock { color: var(--dtc-muted); }
.dtc-ar-desc { margin: 0; font-size: 11px; color: var(--dtc-muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dtc-ar-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.dtc-ar-tags span { font-size: 10px; padding: 1px 6px; border-radius: 4px; background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); }

.dtc-as-editor-pane { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; }
.dtc-as-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--dtc-muted);
  font-size: 13px;
}
.dtc-as-editor { display: flex; flex-direction: column; gap: 12px; height: 100%; }
.dtc-ae-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.dtc-ae-title-inp {
  flex: 1;
  min-width: 180px;
  height: 34px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-family: var(--dtc-font-serif);
  font-size: 14.5px;
  font-weight: 700;
}
.dtc-ae-lab { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: var(--dtc-gold); }
.dtc-ae-lab input,
.dtc-ae-lab textarea {
  width: 100%;
  padding: 9px 11px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 12.5px;
  font-family: inherit;
  line-height: 1.65;
}
.dtc-ae-lab textarea { resize: vertical; min-height: 190px; }

.dtc-ae-actions {
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--dtc-line);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.dtc-as-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-as-btn.primary {
  border-color: transparent;
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}
.dtc-ae-grant { margin-left: auto; display: inline-flex; align-items: center; gap: 7px; }
.dtc-ae-sel {
  height: 34px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 12px;
}
</style>

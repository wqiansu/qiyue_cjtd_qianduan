<template>
  <div
    id="dtc-modal-palette"
    class="dtc-root dtc-cmd-mask"
    role="dialog"
    aria-modal="true"
    aria-label="全局快捷命令面板"
    @pointerdown.self="$emit('close')"
  >
    <div class="dtc-cmd-box">
      <div class="dtc-cmd-shine" aria-hidden="true"></div>

      <div class="dtc-cmd-head">
        <DtcIcon name="search" :size="15" class="dtc-cmd-sico" />
        <input
          ref="inputRef"
          v-model="raw"
          type="search"
          class="dtc-cmd-input"
          placeholder="搜索角色、左侧页签、世界书、阅读排版或工作台动作…"
          @compositionstart="composing = true"
          @compositionend="onCompEnd"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="runActive"
          @keydown.esc.prevent="$emit('close')"
        />
        <kbd class="dtc-cmd-esc">ESC</kbd>
      </div>

      <div class="dtc-cmd-list" role="listbox">
        <div v-if="!filtered.length" class="dtc-cmd-empty">没有找到匹配指令，试试输入角色名、世界书或专注阅读</div>
        <button
          v-for="(item, i) in filtered"
          :key="item.id"
          type="button"
          role="option"
          class="dtc-cmd-row"
          :class="{ on: i === activeIdx }"
          :aria-selected="i === activeIdx"
          @mouseenter="activeIdx = i"
          @click="execute(item)"
        >
          <span class="dtc-cmd-ico"><DtcIcon :name="item.icon || 'star'" :size="14" /></span>
          <span class="dtc-cmd-cat">{{ item.category }}</span>
          <strong class="dtc-cmd-label">{{ item.label }}</strong>
          <span v-if="item.hint" class="dtc-cmd-hint">{{ item.hint }}</span>
          <kbd v-if="item.shortcut" class="dtc-cmd-kbd">{{ item.shortcut }}</kbd>
        </button>
      </div>

      <footer class="dtc-cmd-foot">
        <span><kbd>↑</kbd><kbd>↓</kbd> 切换</span>
        <span><kbd>Enter</kbd> 立即执行</span>
        <span><kbd>Ctrl</kbd>+<kbd>K</kbd> 呼出/关闭</span>
        <span><kbd>Alt</kbd>+<kbd>F</kbd> 专注阅读</span>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import type { WorldSnapshot } from '../lib/v1-bridge';

export type PaletteCommand = {
  id: string;
  category: string;
  icon?: DtcIconName;
  shortcut?: string;
  label: string;
  hint?: string;
  keywords: string;
  run: () => void;
};

const props = defineProps<{
  snapshot: WorldSnapshot;
  commands: PaletteCommand[];
}>();

const emit = defineEmits<{ (e: 'close'): void }>();

const inputRef = ref<HTMLInputElement | null>(null);
const raw = ref('');
const committed = ref('');
const composing = ref(false);
const activeIdx = ref(0);

function onCompEnd() {
  composing.value = false;
  committed.value = raw.value.trim().toLowerCase();
}

const query = computed(() => (composing.value ? committed.value : raw.value.trim().toLowerCase()));

const filtered = computed(() => {
  const q = query.value;
  if (!q) return props.commands.slice(0, 26);
  return props.commands.filter(
    c =>
      c.label.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.keywords.toLowerCase().includes(q),
  );
});

watch(filtered, () => {
  activeIdx.value = 0;
});

function move(delta: number) {
  const n = filtered.value.length;
  if (!n) return;
  activeIdx.value = (activeIdx.value + delta + n) % n;
}

function execute(item: PaletteCommand) {
  emit('close');
  item.run();
}

function runActive() {
  const item = filtered.value[activeIdx.value];
  if (item) execute(item);
}

onMounted(() => {
  void nextTick(() => inputRef.value?.focus());
});
</script>

<style scoped lang="scss">
.dtc-cmd-mask {
  position: fixed;
  inset: 0;
  z-index: 3400;
  background: rgba(8, 5, 14, 0.68);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 11vh 16px 24px;
}

.dtc-cmd-box {
  position: relative;
  width: min(620px, 94vw);
  max-height: 72dvh;
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-cmd-shine {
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
  animation: dtcShinePan 10s linear infinite;
  z-index: 2;
}

.dtc-cmd-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--dtc-line);
  background: linear-gradient(180deg, var(--dtc-gold-soft), transparent);
}
.dtc-cmd-sico { color: var(--dtc-gold-hi); flex: none; }

.dtc-cmd-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--dtc-ink);
  font-size: 14.5px;
  font-family: inherit;
}
.dtc-cmd-input::placeholder { color: var(--dtc-faint); }

.dtc-cmd-esc,
.dtc-cmd-kbd,
.dtc-cmd-foot kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-gold);
  font-family: var(--dtc-font-num);
  font-size: 10.5px;
  font-weight: 600;
}

.dtc-cmd-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.dtc-cmd-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dtc-ink);
  text-align: left;
  cursor: pointer;
  transition: background 140ms, border-color 140ms;
}
.dtc-cmd-row.on {
  background: var(--dtc-accent-soft);
  border-color: var(--dtc-gold-line);
}

.dtc-cmd-ico {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
  flex: none;
}
.dtc-cmd-row.on .dtc-cmd-ico {
  border-color: var(--dtc-accent);
  color: var(--dtc-accent-ink);
}

.dtc-cmd-cat {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  flex: none;
}

.dtc-cmd-label {
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dtc-cmd-hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--dtc-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 190px;
}

.dtc-cmd-kbd {
  margin-left: auto;
  flex: none;
}
.dtc-cmd-hint + .dtc-cmd-kbd { margin-left: 6px; }

.dtc-cmd-empty {
  text-align: center;
  padding: 28px 16px;
  color: var(--dtc-muted);
  font-size: 13px;
}

.dtc-cmd-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  padding: 9px 16px;
  border-top: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  font-size: 11px;
  color: var(--dtc-muted);
}
.dtc-cmd-foot span { display: inline-flex; align-items: center; gap: 4px; }
</style>

<template>
  <div
    class="dtc-root dtc-cmd-mask"
    role="dialog"
    aria-modal="true"
    aria-label="全局快捷命令面板"
    @pointerdown.self="$emit('close')"
  >
    <div class="dtc-cmd-box">
      <div class="dtc-cmd-head">
        <input
          ref="inputRef"
          v-model="raw"
          type="search"
          class="dtc-cmd-input"
          placeholder="输入角色名、工具或视图动作（↑↓ 选择，Enter 执行，Esc 关闭）…"
          @compositionstart="composing = true"
          @compositionend="onCompEnd"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="runActive"
          @keydown.esc.prevent="$emit('close')"
        />
      </div>

      <div class="dtc-cmd-list" role="listbox">
        <div v-if="!filtered.length" class="dtc-cmd-empty">没有匹配项</div>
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
          <span class="dtc-cmd-cat">{{ item.category }}</span>
          <strong class="dtc-cmd-label">{{ item.label }}</strong>
          <span v-if="item.hint" class="dtc-cmd-hint">{{ item.hint }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { WorldSnapshot } from '../lib/v1-bridge';

export type PaletteCommand = {
  id: string;
  category: string;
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
  if (!q) return props.commands.slice(0, 20);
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
  background: rgba(24, 14, 28, 0.36);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 12vh 16px 24px;
}

.dtc-cmd-box {
  width: min(560px, 94vw);
  max-height: 70dvh;
  border-radius: var(--dtc-r-lg);
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-line-strong);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.dtc-cmd-head {
  padding: 12px 14px;
  border-bottom: 1px solid var(--dtc-line);
}

.dtc-cmd-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--dtc-ink);
  font-size: 14.5px;
  font-family: inherit;
}

.dtc-cmd-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.dtc-cmd-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: var(--dtc-r-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--dtc-ink);
  text-align: left;
  cursor: pointer;
}
.dtc-cmd-row.on {
  background: var(--dtc-accent-soft);
  border-color: rgba(239, 106, 128, 0.35);
}

.dtc-cmd-cat {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--dtc-surface-3);
  color: var(--dtc-muted);
  flex: none;
}

.dtc-cmd-label {
  font-size: 13.5px;
  font-weight: 600;
}

.dtc-cmd-hint {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--dtc-muted);
}

.dtc-cmd-empty {
  text-align: center;
  padding: 24px;
  color: var(--dtc-muted);
  font-size: 13px;
}
</style>

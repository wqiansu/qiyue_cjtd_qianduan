<template>
  <div id="dtc-notice-center" class="dtc-notice-stack" aria-live="polite" aria-label="系统内部通知">
    <div
      v-for="item in dtcNotices"
      :key="item.id"
      class="dtc-notice-card"
      :class="'kind-' + item.kind"
      role="status"
    >
      <span class="dtc-nc-ico">
        <DtcIcon :name="item.kind === 'success' ? 'check' : item.kind === 'warn' ? 'bell' : 'star'" :size="15" />
      </span>
      <span class="dtc-nc-msg">{{ item.message }}</span>
      <button v-if="item.undo" type="button" class="dtc-nc-undo" @click="runUndo(item)">
        {{ item.undoLabel || '撤销' }}
      </button>
      <button type="button" class="dtc-nc-close" aria-label="关闭通知" @click="dismissDtcNotice(item.id)">
        <DtcIcon name="close" :size="12" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import DtcIcon from './DtcIcon.vue';
import { dismissDtcNotice, dtcNotices, type DtcNoticeItem } from '../lib/notice-bus';

async function runUndo(item: DtcNoticeItem) {
  dismissDtcNotice(item.id);
  try {
    await item.undo?.();
  } catch {
    /* ignore */
  }
}
</script>

<style scoped lang="scss">
.dtc-notice-stack {
  position: fixed;
  right: 76px;
  top: calc(var(--dtc-st-top, 0px) + 64px);
  z-index: 2680;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
  max-width: min(380px, calc(100vw - 96px));
}

.dtc-notice-card {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--dtc-panel-bg);
  -webkit-backdrop-filter: blur(22px) saturate(1.2);
  backdrop-filter: blur(22px) saturate(1.2);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  color: var(--dtc-ink);
  font-size: 12.5px;
  line-height: 1.45;
  animation: dtcNoticeIn 260ms var(--dtc-ease) both;
}

.dtc-notice-card.kind-success { border-color: rgba(111, 216, 180, 0.45); }
.dtc-notice-card.kind-warn { border-color: rgba(235, 185, 128, 0.50); }

.dtc-nc-ico {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
}
.dtc-notice-card.kind-success .dtc-nc-ico {
  background: var(--dtc-mint-soft);
  color: var(--dtc-mint);
}
.dtc-notice-card.kind-warn .dtc-nc-ico {
  background: var(--dtc-amber-soft);
  color: var(--dtc-amber);
}

.dtc-nc-msg {
  flex: 1;
  min-width: 0;
}

.dtc-nc-undo {
  flex: none;
  padding: 3px 9px;
  border-radius: 6px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-nc-undo:hover { border-color: var(--dtc-accent); }

.dtc-nc-close {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--dtc-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.dtc-nc-close:hover { color: var(--dtc-ink); }

@keyframes dtcNoticeIn {
  from { opacity: 0; transform: translateY(10px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .dtc-notice-card { animation: none; }
}
</style>

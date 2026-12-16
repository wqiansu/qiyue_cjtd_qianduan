<template>
  <header id="dtc-sky-header" class="dtc-root dtc-crest-bar" aria-label="当前天时地候">
    <!-- 卷首天时星仪横楣 -->
    <div id="dtc-sky-pill" class="dtc-crest-pill" :title="worldFullText">
      <DtcIcon :name="skyIconName" :size="14" class="dtc-crest-orn" />
      <span v-if="dateText" class="dtc-ci">{{ dateText }}</span>
      <span v-if="timeText" class="dtc-ci accent">{{ timeText }}</span>
      <span v-if="weatherText" class="dtc-ci">{{ weatherText }}</span>
      <span v-if="placeText" class="dtc-ci strong">{{ placeText }}</span>
      <span class="dtc-ci muted">在场 {{ presentCount }} 人</span>
    </div>

    <!-- 右侧即时事件 + 快捷切境 + 返回原生 -->
    <div class="dtc-crest-right">
      <div v-if="regionNotice" id="dtc-region-banner" class="dtc-crest-notice">
        <span>已切至「{{ regionNotice.toRegion }}」</span>
        <button type="button" class="dtc-cn-btn" @click="$emit('undo-region')">保留原样</button>
        <button type="button" class="dtc-cn-btn icon" aria-label="关闭提醒" @click="$emit('dismiss-region')">
          <DtcIcon name="close" :size="11" />
        </button>
      </div>

      <button
        v-if="reviewPending > 0"
        id="dtc-btn-review-pulse"
        type="button"
        class="dtc-crest-pulse"
        title="点击打开变量审核中心"
        @click="$emit('open-review')"
      >
        <DtcIcon name="bell" :size="13" />
        <span>{{ reviewPending }} 项待审</span>
      </button>

      <button
        id="dtc-btn-quick-theme"
        type="button"
        class="dtc-crest-theme"
        :title="'当前色调：' + themeLabel + '，点击切换绯夜暗金 / 暖瓷浅色'"
        @click="$emit('cycle-theme')"
      >
        <DtcIcon :name="themePref === 'light' ? 'sun' : 'moon'" :size="13" />
        <span>{{ themeLabel }}</span>
      </button>

      <button
        id="dtc-btn-return-native"
        type="button"
        class="dtc-crest-exit"
        title="随时切回酒馆原生聊天界面"
        @click="$emit('return-native')"
      >
        <DtcIcon name="return" :size="13" />
        <span>返回原生</span>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import DtcIcon from './DtcIcon.vue';
import type { RegionAutoSwitchNotice, WorldSnapshot } from '../lib/v1-bridge';
import type { ThemePref } from '../lib/host-shell';
import { worldField } from '../lib/theater-state';

const props = defineProps<{
  snapshot: WorldSnapshot;
  reviewPending: number;
  regionNotice: RegionAutoSwitchNotice | null;
  themePref: ThemePref;
}>();

defineEmits<{
  (e: 'open-review'): void;
  (e: 'undo-region'): void;
  (e: 'dismiss-region'): void;
  (e: 'cycle-theme'): void;
  (e: 'return-native'): void;
}>();

const dateText = computed(() => worldField(props.snapshot, '日期'));
const timeText = computed(() => worldField(props.snapshot, '时间'));
const weatherText = computed(() => worldField(props.snapshot, '天气').split(/[，,。；;]/)[0]?.trim() || '');
const placeText = computed(() => worldField(props.snapshot, '具体位置') || worldField(props.snapshot, '所处区域'));
const presentCount = computed(() => props.snapshot.present.length);
const worldFullText = computed(() =>
  [dateText.value, timeText.value, worldField(props.snapshot, '天气'), placeText.value].filter(Boolean).join(' · '),
);

const skyIconName = computed(() => {
  const t = timeText.value;
  if (/夜|子|丑|寅|午夜|凌晨/.test(t)) return 'moon';
  const m = t.match(/(\d{1,2})\s*[:：点时]/);
  if (m && (Number(m[1]) >= 20 || Number(m[1]) < 6)) return 'moon';
  return 'sun';
});

const themeLabel = computed(() =>
  props.themePref === 'light' ? '暖瓷' : props.themePref === 'auto' ? '随天时' : '绯夜',
);
</script>

<style scoped lang="scss">
.dtc-crest-bar {
  position: fixed;
  top: var(--dtc-st-top, 0px);
  left: var(--dtc-left-w, 382px);
  right: var(--dtc-right-w, 64px);
  height: 54px;
  z-index: 2350;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 24px;
  background: linear-gradient(180deg, var(--dtc-bg) 0%, transparent 100%);
  pointer-events: none;
  transition: left var(--dtc-dur-base) var(--dtc-ease), top var(--dtc-dur-base) var(--dtc-ease);
}

.dtc-crest-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: 100%;
  min-width: 0;
  height: 34px;
  padding: 0 16px;
  border-radius: 999px;
  background: var(--dtc-panel-bg);
  -webkit-backdrop-filter: blur(20px) saturate(1.18);
  backdrop-filter: blur(20px) saturate(1.18);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-sm);
  font-family: var(--dtc-font-serif);
  font-size: 12.5px;
  letter-spacing: 0.05em;
  color: var(--dtc-ink-2);
  overflow: hidden;
  white-space: nowrap;
}

.dtc-crest-orn { color: var(--dtc-gold-hi); }

.dtc-ci { flex: none; white-space: nowrap; }
.dtc-ci + .dtc-ci::before {
  content: "·";
  margin-right: 8px;
  color: var(--dtc-faint);
}
.dtc-ci.accent { color: var(--dtc-accent-ink); font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-weight: 700; }
.dtc-ci.strong { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--dtc-ink); font-weight: 600; }
.dtc-ci.muted { color: var(--dtc-muted); }

.dtc-crest-right {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 7px;
  flex: none;
}

.dtc-crest-pulse {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.dtc-crest-notice {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid rgba(142, 188, 226, 0.36);
  background: var(--dtc-sky-soft);
  color: var(--dtc-sky);
  font-size: 11.5px;
  font-weight: 600;
}
.dtc-cn-btn {
  border: none;
  background: rgba(255, 255, 255, 0.16);
  color: inherit;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
}
.dtc-cn-btn.icon { padding: 4px; }

.dtc-crest-theme,
.dtc-crest-exit {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-panel-bg);
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
  box-shadow: var(--dtc-shadow-sm);
  color: var(--dtc-ink-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: color 160ms, border-color 160ms, transform 150ms;
}
.dtc-crest-theme:hover,
.dtc-crest-exit:hover {
  color: var(--dtc-accent-ink);
  border-color: var(--dtc-accent);
  transform: translateY(-1px);
}
</style>

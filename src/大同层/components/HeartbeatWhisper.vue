<template>
  <section
    v-if="hasThought || hasDesire"
    id="dtc-heartbeat-whisper"
    class="dtc-hw-card"
    :class="{ intense: pulseLevel >= 70, desire: activeTab === 'desire', auto: autoPlay && !showFull && beats.length > 1 }"
    aria-label="角色心声与渴望剧场"
    @mouseenter="hoverPaused = true"
    @mouseleave="hoverPaused = false"
  >
    <!-- 1. 顶部标签与自动演播 / 逐句全文切换 -->
    <header class="dtc-hw-head">
      <div class="dtc-hw-tabs" role="tablist" aria-label="切换心声频道">
        <button
          v-if="hasThought"
          id="dtc-hw-tab-thought"
          type="button"
          role="tab"
          class="dtc-hw-tab"
          :class="{ on: activeTab === 'thought' }"
          :aria-selected="activeTab === 'thought'"
          @click="selectTab('thought')"
        >
          <DtcIcon name="mind" :size="12" />
          <span>内心想法</span>
        </button>
        <button
          v-if="hasDesire"
          id="dtc-hw-tab-desire"
          type="button"
          role="tab"
          class="dtc-hw-tab"
          :class="{ on: activeTab === 'desire' }"
          :aria-selected="activeTab === 'desire'"
          @click="selectTab('desire')"
        >
          <DtcIcon name="heart" :size="12" />
          <span>本能渴望</span>
        </button>
      </div>

      <div v-if="beats.length > 1" class="dtc-hw-ctrls">
        <button
          v-if="!showFull"
          id="dtc-hw-autoplay"
          type="button"
          class="dtc-hw-mode"
          :class="{ on: autoPlay }"
          :title="autoPlay ? '暂停自动演播（悬停时也会自动暂停）' : '开启 Galgame 自动轮播心声'"
          @click="autoPlay = !autoPlay"
        >
          <span>{{ autoPlay ? (hoverPaused ? '悬停暂停' : '演播中') : '自动' }}</span>
        </button>
        <button
          id="dtc-hw-mode-toggle"
          type="button"
          class="dtc-hw-mode"
          :title="showFull ? '切回 Galgame 逐句模式' : '展开全部心声全文'"
          @click="showFull = !showFull"
        >
          <DtcIcon :name="showFull ? 'layers' : 'scroll'" :size="11" />
          <span>{{ showFull ? '逐句' : '全文' }}</span>
        </button>
      </div>
    </header>

    <!-- 2. 联动心动/兴奋值的 SVG 心跳脉动波形 -->
    <div class="dtc-hw-wave-wrap" aria-hidden="true">
      <svg class="dtc-hw-wave" viewBox="0 0 320 26" preserveAspectRatio="none">
        <defs>
          <linearGradient id="dtcHwWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="rgba(214, 168, 130, 0.08)" />
            <stop offset="28%" :stop-color="activeTab === 'desire' ? 'rgba(238, 108, 134, 0.72)' : 'rgba(229, 122, 149, 0.65)'" />
            <stop offset="52%" stop-color="rgba(244, 214, 184, 0.96)" />
            <stop offset="76%" :stop-color="activeTab === 'desire' ? 'rgba(229, 122, 149, 0.65)' : 'rgba(185, 146, 242, 0.62)'" />
            <stop offset="100%" stop-color="rgba(214, 168, 130, 0.08)" />
          </linearGradient>
        </defs>
        <path class="dtc-hw-path" :d="wavePath" fill="none" stroke="url(#dtcHwWaveGrad)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="dtc-hw-bpm">
        <DtcIcon :name="activeTab === 'desire' ? 'flame' : 'heart'" :size="10" />
        {{ pulseLabel }}
      </span>
    </div>

    <!-- 3. 逐句演出舞台（点击或轻滑滚轮皆可切句） -->
    <div
      v-if="!showFull"
      id="dtc-hw-stage"
      class="dtc-hw-stage"
      :class="{ clickable: beats.length > 1 }"
      role="button"
      tabindex="0"
      :aria-label="beats.length > 1 ? '点击或滚轮切换下一句心声' : '当前心声'"
      @click="nextBeat"
      @wheel="onStageWheel"
      @keydown.enter.prevent="nextBeat"
      @keydown.space.prevent="nextBeat"
    >
      <span class="dtc-hw-corner tl" aria-hidden="true"></span>
      <span class="dtc-hw-corner br" aria-hidden="true"></span>

      <Transition name="dtc-beat" mode="out-in">
        <p :key="activeTab + ':' + beatIndex" class="dtc-hw-line">
          {{ currentBeat }}
        </p>
      </Transition>

      <div v-if="autoPlay && beats.length > 1" class="dtc-hw-auto-bar" :class="{ paused: hoverPaused }" aria-hidden="true">
        <i :key="activeTab + ':' + beatIndex + ':' + autoTick"></i>
      </div>
    </div>

    <!-- 全文舒展模式 -->
    <div v-else id="dtc-hw-full" class="dtc-hw-full">
      <p>{{ activeText }}</p>
    </div>

    <!-- 4. 逐句分页点阵与翻句控制条 -->
    <footer v-if="!showFull && beats.length > 1" class="dtc-hw-foot">
      <div class="dtc-hw-dots" role="tablist" aria-label="心声句段索引">
        <button
          v-for="(_, bi) in beats"
          :key="bi"
          type="button"
          class="dtc-hw-dot"
          :class="{ on: bi === beatIndex }"
          :aria-label="'第 ' + (bi + 1) + ' 句'"
          @click.stop="beatIndex = bi"
        ></button>
      </div>

      <div class="dtc-hw-stepper">
        <button id="dtc-hw-prev" type="button" class="dtc-hw-nav" aria-label="上一句" @click.stop="prevBeat">
          <DtcIcon name="chevron-left" :size="12" />
        </button>
        <span class="dtc-hw-idx">{{ beatIndex + 1 }} / {{ beats.length }}</span>
        <button id="dtc-hw-next" type="button" class="dtc-hw-nav" aria-label="下一句" @click.stop="nextBeat">
          <DtcIcon name="chevron-right" :size="12" />
        </button>
      </div>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import DtcIcon from './DtcIcon.vue';
import { splitHeartbeatBeats } from '../lib/dossier-actions';

const props = defineProps<{
  actorName: string;
  thought: string;
  desire: string;
  pulseLevel: number;
}>();

const activeTab = ref<'thought' | 'desire'>('thought');
const showFull = ref(false);
const beatIndex = ref(0);
const autoPlay = ref(false);
const hoverPaused = ref(false);
const autoTick = ref(0);
let autoTimer: ReturnType<typeof setInterval> | null = null;
let lastWheelAt = 0;

const hasThought = computed(() => !!(props.thought || '').trim());
const hasDesire = computed(() => !!(props.desire || '').trim());

const activeText = computed(() => {
  if (activeTab.value === 'desire' && hasDesire.value) return props.desire.trim();
  return (props.thought || props.desire || '').trim();
});

const beats = computed(() => splitHeartbeatBeats(activeText.value));
const currentBeat = computed(() => beats.value[beatIndex.value] || activeText.value);

const pulseLabel = computed(() => {
  const p = Math.max(0, Math.min(100, Math.round(props.pulseLevel || 0)));
  if (activeTab.value === 'desire') {
    if (p >= 75) return '炽潮涌动';
    if (p >= 45) return '暗意浮沉';
    return '隐秘微澜';
  }
  if (p >= 80) return '心弦骤颤';
  if (p >= 55) return '悸动渐急';
  if (p >= 30) return '轻澜微起';
  return '静水听心';
});

const wavePath = computed(() => {
  const p = Math.max(12, Math.min(100, props.pulseLevel || 35));
  const amp = 3.5 + (p / 100) * 8.5;
  const hi = (13 - amp).toFixed(1);
  const lo = (13 + amp * 0.72).toFixed(1);
  const subHi = (13 - amp * 0.42).toFixed(1);
  const subLo = (13 + amp * 0.34).toFixed(1);
  return `M 0 13 L 78 13 L 92 ${subHi} L 104 ${subLo} L 118 13 L 138 13 L 150 ${hi} L 162 ${lo} L 174 ${subHi} L 186 13 L 214 13 L 226 ${subHi} L 238 ${subLo} L 250 13 L 320 13`;
});

function selectTab(tab: 'thought' | 'desire') {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
  beatIndex.value = 0;
}

function nextBeat() {
  if (beats.value.length <= 1) return;
  beatIndex.value = (beatIndex.value + 1) % beats.value.length;
}

function prevBeat() {
  if (beats.value.length <= 1) return;
  beatIndex.value = (beatIndex.value - 1 + beats.value.length) % beats.value.length;
}

function onStageWheel(e: WheelEvent) {
  if (beats.value.length <= 1 || showFull.value) return;
  if (Math.abs(e.deltaY) < 8) return;
  e.preventDefault();
  const now = Date.now();
  if (now - lastWheelAt < 220) return;
  lastWheelAt = now;
  if (e.deltaY > 0) nextBeat();
  else prevBeat();
}

function syncAutoTimer() {
  if (autoTimer) {
    clearInterval(autoTimer);
    autoTimer = null;
  }
  if (!autoPlay.value || showFull.value || beats.value.length <= 1) return;
  autoTimer = setInterval(() => {
    if (hoverPaused.value) return;
    nextBeat();
    autoTick.value++;
  }, 4500);
}

watch([autoPlay, showFull, () => beats.value.length], () => syncAutoTimer(), { immediate: true });
onBeforeUnmount(() => {
  if (autoTimer) clearInterval(autoTimer);
});

watch(
  () => [props.actorName, props.thought, props.desire] as const,
  () => {
    beatIndex.value = 0;
    if (activeTab.value === 'thought' && !hasThought.value && hasDesire.value) activeTab.value = 'desire';
    else if (activeTab.value === 'desire' && !hasDesire.value && hasThought.value) activeTab.value = 'thought';
  },
  { immediate: true },
);
</script>

<style scoped lang="scss">
.dtc-hw-card {
  position: relative;
  border-radius: 13px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-elev);
  box-shadow: var(--dtc-shadow-sm);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.dtc-hw-card.desire {
  border-color: rgba(229, 122, 149, 0.44);
}

.dtc-hw-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
}
.dtc-hw-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 2px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.16);
  border: 1px solid var(--dtc-line);
}
.dtc-hw-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: var(--dtc-muted);
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 160ms, color 160ms;
}
.dtc-hw-tab.on {
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
  box-shadow: 0 3px 10px rgba(201, 88, 116, 0.32);
}

.dtc-hw-ctrls {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.dtc-hw-mode {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 23px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-gold-hi);
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms, color 150ms, background 150ms;
}
.dtc-hw-mode:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }
.dtc-hw-mode.on {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}

.dtc-hw-auto-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: rgba(214, 168, 130, 0.14);
  overflow: hidden;
  pointer-events: none;
}
.dtc-hw-auto-bar i {
  display: block;
  height: 100%;
  width: 100%;
  transform-origin: left;
  background: var(--dtc-signature);
  animation: dtcAutoBeat 4.5s linear forwards;
}
.dtc-hw-auto-bar.paused i { animation-play-state: paused; }
@keyframes dtcAutoBeat {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
@media (prefers-reduced-motion: reduce) { .dtc-hw-auto-bar i { animation: none; } }

/* 波形带 */
.dtc-hw-wave-wrap {
  position: relative;
  height: 24px;
  display: flex;
  align-items: center;
  padding: 0 10px;
  background: linear-gradient(180deg, rgba(229, 122, 149, 0.06), transparent);
}
.dtc-hw-wave {
  width: 100%;
  height: 22px;
  display: block;
}
.dtc-hw-path {
  stroke-dasharray: 380;
  stroke-dashoffset: 0;
  animation: dtcWavePulse 4.2s ease-in-out infinite;
}
.dtc-hw-card.intense .dtc-hw-path { animation-duration: 2.6s; }
@keyframes dtcWavePulse {
  0%, 100% { opacity: 0.72; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) { .dtc-hw-path { animation: none; } }

.dtc-hw-bpm {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  font-size: 9.5px;
  letter-spacing: 0.08em;
  color: var(--dtc-accent-ink);
}

/* Galgame 逐句对话舞台 */
.dtc-hw-stage {
  position: relative;
  min-height: 82px;
  padding: 10px 15px 12px;
  display: flex;
  align-items: center;
  outline: none;
}
.dtc-hw-stage.clickable { cursor: pointer; }
.dtc-hw-stage.clickable:hover { background: rgba(244, 214, 184, 0.03); }

.dtc-hw-corner {
  position: absolute;
  width: 10px;
  height: 10px;
  pointer-events: none;
  opacity: 0.52;
}
.dtc-hw-corner.tl {
  top: 6px;
  left: 8px;
  border-top: 1.25px solid var(--dtc-gold-hi);
  border-left: 1.25px solid var(--dtc-gold-hi);
}
.dtc-hw-corner.br {
  right: 8px;
  bottom: 6px;
  border-right: 1.25px solid var(--dtc-gold-hi);
  border-bottom: 1.25px solid var(--dtc-gold-hi);
}

.dtc-hw-line {
  margin: 0;
  font-family: var(--dtc-font-kai);
  font-size: 13.5px;
  line-height: 1.82;
  letter-spacing: 0.02em;
  color: var(--dtc-ink);
}

.dtc-beat-enter-active,
.dtc-beat-leave-active {
  transition: opacity 180ms var(--dtc-ease), transform 180ms var(--dtc-ease);
}
.dtc-beat-enter-from { opacity: 0; transform: translateY(5px); }
.dtc-beat-leave-to { opacity: 0; transform: translateY(-4px); }

.dtc-hw-full {
  padding: 10px 14px 13px;
  max-height: 200px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--dtc-gold-line) transparent;
}
.dtc-hw-full p {
  margin: 0;
  font-family: var(--dtc-font-kai);
  font-size: 13px;
  line-height: 1.8;
  color: var(--dtc-ink);
}

/* 底部翻句条 */
.dtc-hw-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px 7px;
  border-top: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
}
.dtc-hw-dots {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.dtc-hw-dot {
  width: 7px;
  height: 7px;
  padding: 0;
  border-radius: 999px;
  border: none;
  background: var(--dtc-gold-line);
  cursor: pointer;
  transition: width 180ms var(--dtc-ease), background 180ms;
}
.dtc-hw-dot.on {
  width: 18px;
  background: linear-gradient(90deg, var(--dtc-gold-hi), var(--dtc-accent));
}

.dtc-hw-stepper {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.dtc-hw-nav {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: border-color 150ms, color 150ms;
}
.dtc-hw-nav:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }
.dtc-hw-idx {
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--dtc-gold-hi);
  min-width: 34px;
  text-align: center;
}
</style>

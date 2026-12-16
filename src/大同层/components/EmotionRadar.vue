<template>
  <div class="dtc-radar-wrap" aria-label="可交互人物多维星图">
    <div v-if="displayAxes.length >= 3" class="dtc-radar-stage">
      <svg class="dtc-radar-svg" viewBox="0 0 260 218" role="img" :aria-label="ariaSummary">
        <defs>
          <radialGradient id="dtcRadarFillB" cx="50%" cy="50%" r="54%">
            <stop offset="0%" stop-color="#f0b98d" stop-opacity="0.18" />
            <stop offset="65%" stop-color="#e57a95" stop-opacity="0.38" />
            <stop offset="100%" stop-color="#b992f2" stop-opacity="0.54" />
          </radialGradient>
          <filter id="dtcRadarGlowB" x="-22%" y="-22%" width="144%" height="144%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <!-- 四层香槟金星轨网格 -->
        <polygon
          v-for="(ring, idx) in gridRings"
          :key="'r' + idx"
          :points="ring"
          fill="none"
          :stroke="idx === gridRings.length - 1 ? 'var(--dtc-gold-line)' : 'var(--dtc-line)'"
          :stroke-width="idx === gridRings.length - 1 ? 1.15 : 0.7"
        />

        <!-- 中心放射星轴 -->
        <line
          v-for="(pt, i) in outerPoints"
          :key="'ax' + i"
          :x1="CX"
          :y1="CY"
          :x2="pt.x"
          :y2="pt.y"
          :stroke="i === safeSelected ? 'var(--dtc-accent)' : 'var(--dtc-line)'"
          :stroke-width="i === safeSelected ? 1.45 : 0.75"
          class="dtc-radar-spoke"
        />

        <circle :cx="CX" :cy="CY" r="2.2" fill="var(--dtc-gold-hi)" opacity="0.72" />

        <!-- 发光数值多边形 -->
        <polygon
          :points="valuePolygon"
          fill="url(#dtcRadarFillB)"
          stroke="var(--dtc-accent)"
          stroke-width="1.7"
          stroke-linejoin="round"
          filter="url(#dtcRadarGlowB)"
          class="dtc-radar-poly"
        />

        <!-- 可点击顶点星辉 -->
        <g
          v-for="(pt, i) in valuePoints"
          :key="'vp' + i"
          class="dtc-radar-hit"
          :class="{ active: i === safeSelected }"
          role="button"
          tabindex="0"
          :aria-label="displayAxes[i].label + ' ' + displayAxes[i].val"
          @mouseenter="$emit('hover', i)"
          @mouseleave="$emit('hover', -1)"
          @click="$emit('select', i)"
          @keydown.enter.prevent="$emit('select', i)"
          @keydown.space.prevent="$emit('select', i)"
        >
          <circle :cx="pt.x" :cy="pt.y" r="13" fill="transparent" />
          <circle v-if="i === safeSelected" :cx="pt.x" :cy="pt.y" r="8.8" class="dtc-radar-pulse" />
          <circle
            :cx="pt.x"
            :cy="pt.y"
            :r="i === safeSelected ? 5.2 : 4.1"
            fill="rgba(229, 122, 149, 0.28)"
          />
          <circle
            :cx="pt.x"
            :cy="pt.y"
            :r="i === safeSelected ? 3.2 : 2.3"
            :fill="i === safeSelected ? 'var(--dtc-accent)' : 'var(--dtc-gold-hi)'"
            stroke="#fff"
            stroke-width="1.35"
          />
        </g>

        <!-- 可点击轴标与等宽数值 -->
        <g
          v-for="(lbl, i) in labelNodes"
          :key="'lb' + i"
          class="dtc-radar-hit"
          :class="{ active: i === safeSelected }"
          role="button"
          tabindex="0"
          :aria-label="'查看 ' + lbl.label + ' ' + lbl.val"
          @mouseenter="$emit('hover', i)"
          @mouseleave="$emit('hover', -1)"
          @click="$emit('select', i)"
          @keydown.enter.prevent="$emit('select', i)"
          @keydown.space.prevent="$emit('select', i)"
        >
          <rect
            :x="lbl.boxX"
            :y="lbl.y - 16"
            width="54"
            height="32"
            rx="7"
            :fill="i === safeSelected ? 'var(--dtc-accent-soft)' : 'transparent'"
            :stroke="i === safeSelected ? 'var(--dtc-accent)' : 'transparent'"
            stroke-width="0.95"
            class="dtc-radar-pill"
          />
          <text :x="lbl.x" :y="lbl.y - 3" :text-anchor="lbl.anchor" class="dtc-radar-lab">{{ lbl.label }}</text>
          <text :x="lbl.x" :y="lbl.y + 11" :text-anchor="lbl.anchor" class="dtc-radar-num">{{ lbl.val }}</text>
        </g>
      </svg>
    </div>

    <div v-else-if="displayAxes.length > 0" class="dtc-radar-fallback">
      <button
        v-for="(a, i) in displayAxes"
        :key="a.label"
        type="button"
        class="dtc-rf-row"
        :class="{ active: i === safeSelected }"
        @mouseenter="$emit('hover', i)"
        @mouseleave="$emit('hover', -1)"
        @click="$emit('select', i)"
      >
        <div class="dtc-rf-top">
          <span>{{ a.label }}</span>
          <strong>{{ a.val }}</strong>
        </div>
        <div class="dtc-rf-bar"><i :style="{ width: a.pct + '%' }"></i></div>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

export type RadarAxis = { label: string; val: number; pct: number };

const props = withDefaults(defineProps<{ axes: RadarAxis[]; selectedIndex?: number }>(), { selectedIndex: 0 });
defineEmits<{
  (e: 'select', index: number): void;
  (e: 'hover', index: number): void;
}>();

const CX = 130;
const CY = 110;
const R = 68;

const displayAxes = computed(() => props.axes.slice(0, 8));
const safeSelected = computed(() => {
  const len = displayAxes.value.length;
  if (!len) return -1;
  return Math.max(0, Math.min(len - 1, props.selectedIndex ?? 0));
});

function polar(idx: number, total: number, radius: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / total;
  return { x: Number((CX + radius * Math.cos(angle)).toFixed(1)), y: Number((CY + radius * Math.sin(angle)).toFixed(1)) };
}

const outerPoints = computed(() => displayAxes.value.map((_, i) => polar(i, displayAxes.value.length, R)));
const gridRings = computed(() => {
  const n = displayAxes.value.length;
  if (n < 3) return [];
  return [0.25, 0.5, 0.75, 1].map(scale =>
    displayAxes.value.map((_, i) => { const p = polar(i, n, R * scale); return `${p.x},${p.y}`; }).join(' '),
  );
});
const valuePoints = computed(() => {
  const n = displayAxes.value.length;
  return displayAxes.value.map((a, i) => polar(i, n, R * Math.max(0.08, Math.min(1, a.pct / 100))));
});
const valuePolygon = computed(() => valuePoints.value.map(p => `${p.x},${p.y}`).join(' '));
const labelNodes = computed(() => {
  const n = displayAxes.value.length;
  return displayAxes.value.map((a, i) => {
    const p = polar(i, n, R + 25);
    const dx = p.x - CX;
    const anchor = Math.abs(dx) < 10 ? 'middle' : dx > 0 ? 'start' : 'end';
    const x = Number((p.x + (anchor === 'start' ? -4 : anchor === 'end' ? 4 : 0)).toFixed(1));
    const y = Number(p.y.toFixed(1));
    const boxX = anchor === 'middle' ? x - 27 : anchor === 'start' ? x - 6 : x - 48;
    return { x, y, boxX, anchor, label: a.label, val: a.val };
  });
});
const ariaSummary = computed(() => displayAxes.value.map(a => `${a.label} ${a.val}`).join('，'));
</script>

<style scoped lang="scss">
.dtc-radar-wrap { width: 100%; }
.dtc-radar-stage { display: flex; justify-content: center; padding: 0; }
.dtc-radar-svg { width: 100%; max-width: 256px; height: auto; overflow: visible; user-select: none; }
.dtc-radar-spoke { transition: stroke 180ms ease, stroke-width 180ms ease; }
.dtc-radar-poly { transition: all 240ms var(--dtc-ease); }
.dtc-radar-hit { cursor: pointer; outline: none; }
.dtc-radar-pill { transition: fill 180ms ease, stroke 180ms ease; }
.dtc-radar-hit:hover .dtc-radar-pill { fill: var(--dtc-gold-soft); }

.dtc-radar-pulse {
  fill: rgba(229, 122, 149, 0.22);
  stroke: var(--dtc-accent);
  stroke-width: 0.9;
  transform-box: fill-box;
  transform-origin: center;
  animation: dtcNodePulse 2.4s ease-in-out infinite;
}
@keyframes dtcNodePulse {
  0%, 100% { transform: scale(0.92); opacity: 0.78; }
  50% { transform: scale(1.26); opacity: 0.24; }
}
@media (prefers-reduced-motion: reduce) { .dtc-radar-pulse { animation: none; } }

.dtc-radar-lab { font-family: var(--dtc-font-serif); font-size: 11px; font-weight: 600; fill: var(--dtc-ink-2); letter-spacing: 0.06em; }
.dtc-radar-num { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 11.5px; font-weight: 700; fill: var(--dtc-muted); }
.dtc-radar-hit.active .dtc-radar-lab, .dtc-radar-hit:hover .dtc-radar-lab { fill: var(--dtc-accent-ink); }
.dtc-radar-hit.active .dtc-radar-num { fill: var(--dtc-gold-hi); }

.dtc-radar-fallback { display: flex; flex-direction: column; gap: 6px; padding: 4px 2px; }
.dtc-rf-row { text-align: left; border: 1px solid transparent; border-radius: 7px; padding: 6px 8px; background: transparent; cursor: pointer; }
.dtc-rf-row.active, .dtc-rf-row:hover { background: var(--dtc-accent-soft); border-color: var(--dtc-gold-line); }
.dtc-rf-top { display: flex; justify-content: space-between; font-size: 12px; color: var(--dtc-ink-2); margin-bottom: 4px; }
.dtc-rf-top strong { font-family: var(--dtc-font-num); color: var(--dtc-accent-ink); }
.dtc-rf-bar { height: 4px; background: var(--dtc-dot); border-radius: 999px; overflow: hidden; }
.dtc-rf-bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--dtc-gold), var(--dtc-accent)); }
</style>

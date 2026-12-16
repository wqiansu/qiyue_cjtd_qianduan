<template>
  <div id="dtc-ambient-stage" class="dtc-ambient-stage" aria-hidden="true">
    <!-- 焦点角色柔焦画境底幕 -->
    <div
      v-if="backdropUrl"
      class="dtc-ambient-art"
      :style="{ backgroundImage: `url(${JSON.stringify(backdropUrl)})` }"
    ></div>
    <!-- 绯夜丝绒 / 暖瓷柔雾罩 -->
    <div class="dtc-ambient-veil"></div>
    <!-- 三层天时星穹光场 -->
    <div class="dtc-ambient-glow"></div>
    <!-- 同心星轨罗盘暗纹 -->
    <svg class="dtc-celestial-rings" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
      <circle cx="260" cy="180" r="240" fill="none" stroke="var(--dtc-gold-line)" stroke-width="0.7" stroke-dasharray="3 6" />
      <circle cx="260" cy="180" r="158" fill="none" stroke="var(--dtc-gold-line)" stroke-width="0.5" opacity="0.75" />
      <circle cx="1220" cy="720" r="320" fill="none" stroke="var(--dtc-gold-line)" stroke-width="0.7" stroke-dasharray="4 8" />
      <circle cx="1220" cy="720" r="210" fill="none" stroke="var(--dtc-gold-line)" stroke-width="0.5" opacity="0.6" />
      <line x1="0" y1="450" x2="1440" y2="450" stroke="var(--dtc-gold-line)" stroke-width="0.4" opacity="0.4" />
    </svg>
    <!-- 轻飘星尘/花瓣光粒 -->
    <div class="dtc-motes">
      <span v-for="n in 9" :key="n" class="dtc-mote" :class="'m' + n"></span>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ backdropUrl: string }>();
</script>

<style scoped lang="scss">
.dtc-ambient-stage {
  position: fixed;
  inset: 0;
  z-index: 1100;
  pointer-events: none;
  overflow: hidden;
  background: var(--dtc-bg);
}

.dtc-ambient-art {
  position: absolute;
  inset: -48px;
  background-size: cover;
  background-position: center 20%;
  filter: blur(52px) saturate(1.22) brightness(1.04);
  opacity: 0.36;
  transform: scale(1.08);
  transition: background-image 620ms ease, opacity 480ms ease;
}
:root[data-dtc-dark="1"] .dtc-ambient-art {
  filter: blur(56px) saturate(1.18) brightness(0.36);
  opacity: 0.50;
}

.dtc-ambient-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(247, 240, 236, 0.72) 0%, rgba(246, 237, 234, 0.80) 58%, rgba(244, 233, 232, 0.88) 100%);
}
:root[data-dtc-dark="1"] .dtc-ambient-veil {
  background: linear-gradient(180deg, rgba(14, 10, 20, 0.74) 0%, rgba(14, 10, 20, 0.82) 55%, rgba(11, 8, 16, 0.90) 100%);
}

.dtc-ambient-glow {
  position: absolute;
  inset: 0;
  background-image: var(--dtc-atmo-top), var(--dtc-atmo-side), var(--dtc-atmo-base);
}

.dtc-celestial-rings {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.52;
}

.dtc-motes {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.dtc-mote {
  position: absolute;
  top: -16px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: radial-gradient(circle, var(--dtc-gold-hi) 0%, var(--dtc-accent) 70%, transparent 100%);
  box-shadow: 0 0 10px var(--dtc-gold);
  opacity: 0;
  animation: dtcMoteFloat linear infinite;
}
.dtc-mote.m1 { left: 8%; animation-duration: 18s; animation-delay: 0s; }
.dtc-mote.m2 { left: 19%; animation-duration: 24s; animation-delay: -6s; width: 4px; height: 4px; }
.dtc-mote.m3 { left: 34%; animation-duration: 20s; animation-delay: -11s; }
.dtc-mote.m4 { left: 48%; animation-duration: 26s; animation-delay: -3s; width: 6px; height: 6px; }
.dtc-mote.m5 { left: 61%; animation-duration: 19s; animation-delay: -9s; width: 4px; height: 4px; }
.dtc-mote.m6 { left: 73%; animation-duration: 22s; animation-delay: -15s; }
.dtc-mote.m7 { left: 84%; animation-duration: 25s; animation-delay: -4s; width: 3.5px; height: 3.5px; }
.dtc-mote.m8 { left: 92%; animation-duration: 21s; animation-delay: -13s; }
.dtc-mote.m9 { left: 28%; animation-duration: 28s; animation-delay: -19s; width: 3.5px; height: 3.5px; }

@keyframes dtcMoteFloat {
  0% { transform: translate3d(0, -10px, 0) scale(0.7); opacity: 0; }
  14% { opacity: 0.62; }
  84% { opacity: 0.42; }
  100% { transform: translate3d(68px, 104vh, 0) scale(1.1); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) { .dtc-motes { display: none; } }
:root[data-motion="off"] .dtc-motes { display: none; }
</style>

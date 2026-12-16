<template>
  <div
    id="dtc-cover-stage"
    class="dtc-root dtc-cover-stage"
    :class="{ opening: isOpening }"
    role="dialog"
    aria-modal="true"
    aria-label="此间天地 · 暗金爱心情书封面"
  >
    <div class="dtc-cover-inner">
      <!-- 顶部宫廷题签（零 Emoji，定制 SVG 星徽） -->
      <div class="dtc-cover-crest" aria-hidden="true">
        <span class="dtc-crest-line"></span>
        <DtcIcon name="star" :size="13" class="dtc-crest-gem" />
        <span class="dtc-crest-label">见字如晤 · 展笺启卷</span>
        <DtcIcon name="star" :size="13" class="dtc-crest-gem" />
        <span class="dtc-crest-line"></span>
      </div>

      <!-- 绯夜暗金 / 暖瓷双境精装爱心情书信封 -->
      <button
        id="dtc-btn-open-envelope"
        type="button"
        class="dtc-envelope-btn"
        :class="{ opened: isOpening }"
        :disabled="isOpening"
        aria-label="轻启爱心情书，步入此间天地"
        @click="openEnvelope"
      >
        <div class="dtc-env-halo" aria-hidden="true"></div>
        <div class="dtc-env-shell">
          <div class="dtc-env-shine" aria-hidden="true"></div>

          <!-- 内部精装鎏金信笺 -->
          <div class="dtc-letter-card">
            <div class="dtc-letter-border">
              <svg class="dtc-filigree tl" viewBox="0 0 40 40" aria-hidden="true"><path d="M2 30 Q2 2 30 2 M8 22 Q8 8 22 8" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
              <svg class="dtc-filigree tr" viewBox="0 0 40 40" aria-hidden="true"><path d="M38 30 Q38 2 10 2 M32 22 Q32 8 18 8" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
              <svg class="dtc-filigree bl" viewBox="0 0 40 40" aria-hidden="true"><path d="M2 10 Q2 38 30 38 M8 18 Q8 32 22 32" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
              <svg class="dtc-filigree br" viewBox="0 0 40 40" aria-hidden="true"><path d="M38 10 Q38 38 10 38 M32 18 Q32 32 18 32" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>

              <h1 class="dtc-letter-title">此间天地</h1>
              <p class="dtc-letter-meta" :title="archiveFull">{{ archiveLine }}</p>
              <div v-if="presentMedallions.length" class="dtc-letter-cast" aria-label="此刻身畔角色">
                <span v-for="npc in presentMedallions" :key="npc.name" class="dtc-lc-medal" :title="npc.name">
                  <img v-if="npc.avatar" :src="npc.avatar" :alt="npc.name" />
                  <em v-else>{{ npc.name.slice(0, 1) }}</em>
                </span>
              </div>
              <p class="dtc-letter-sub">{{ presenceLine }}</p>
              <span class="dtc-letter-cta">
                <DtcIcon name="heart" :size="13" />
                <span>{{ isOpening ? '展笺启卷中…' : '轻启火漆 · 步入此间' }}</span>
              </span>
            </div>
          </div>

          <!-- 暗金丝绒 / 象牙瓷双境 SVG 折面（通过 CSS 变量自动适配暗金与暖瓷双主题） -->
          <svg class="dtc-env-svg" viewBox="0 0 600 375" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="dtcEnvSideL" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" style="stop-color: var(--env-side-l-0, #2a1c36)" />
                <stop offset="100%" style="stop-color: var(--env-side-l-1, #191022)" />
              </linearGradient>
              <linearGradient id="dtcEnvSideR" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0%" style="stop-color: var(--env-side-r-0, #2b1c37)" />
                <stop offset="100%" style="stop-color: var(--env-side-r-1, #170f20)" />
              </linearGradient>
              <linearGradient id="dtcEnvBot" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style="stop-color: var(--env-bot-0, #251832)" />
                <stop offset="100%" style="stop-color: var(--env-bot-1, #140c1d)" />
              </linearGradient>
            </defs>
            <polygon points="0,0 306,204 0,375" fill="url(#dtcEnvSideL)" />
            <polygon points="600,0 294,204 600,375" fill="url(#dtcEnvSideR)" />
            <path d="M0,375 L268,186 Q300,164 332,186 L600,375 Z" fill="url(#dtcEnvBot)" stroke="var(--env-stroke, rgba(214,168,130,0.42))" stroke-width="1.2" />
            <line x1="0" y1="0" x2="268" y2="186" stroke="var(--env-stroke-soft, rgba(214,168,130,0.34))" stroke-width="1" />
            <line x1="600" y1="0" x2="332" y2="186" stroke="var(--env-stroke-soft, rgba(214,168,130,0.34))" stroke-width="1" />
          </svg>

          <!-- 3D 可翻开顶盖 -->
          <div class="dtc-env-flap-wrap" aria-hidden="true">
            <svg class="dtc-env-flap-svg" viewBox="0 0 600 220" preserveAspectRatio="none">
              <defs>
                <linearGradient id="dtcFlapGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" style="stop-color: var(--env-flap-0, #322142)" />
                  <stop offset="68%" style="stop-color: var(--env-flap-1, #221630)" />
                  <stop offset="100%" style="stop-color: var(--env-flap-2, #1a1026)" />
                </linearGradient>
              </defs>
              <path d="M0,0 L600,0 L330,196 Q300,218 270,196 Z" fill="url(#dtcFlapGrad)" stroke="var(--env-stroke, rgba(214,168,130,0.52))" stroke-width="1.4" />
              <path d="M28,12 L572,12 L326,184 Q300,202 274,184 Z" fill="none" stroke="var(--env-dash, rgba(244,214,184,0.42))" stroke-width="1" stroke-dasharray="4 4" />
            </svg>
          </div>

          <!-- 立体浮雕绯红玫瑰火漆印章 -->
          <div class="dtc-wax-seal" aria-hidden="true">
            <div class="dtc-wax-ring"></div>
            <svg class="dtc-wax-heart-svg" viewBox="0 0 32 32">
              <path d="M16 27.5 C16 27.5 4.5 20.2 4.5 12.2 C4.5 8.1 7.6 5.2 11.4 5.2 C13.7 5.2 15.3 6.5 16 7.8 C16.7 6.5 18.3 5.2 20.6 5.2 C24.4 5.2 27.5 8.1 27.5 12.2 C27.5 20.2 16 27.5 16 27.5 Z" fill="#fceee9" />
            </svg>
          </div>

          <!-- 封皮烫金铭文（未破封即可一眼识卷，破封后淡出） -->
          <div class="dtc-env-front-plate" aria-hidden="true">
            <div class="dtc-efp-title">此 间 天 地</div>
            <div class="dtc-efp-sub">{{ archiveLine }}</div>
          </div>
        </div>
      </button>

      <!-- 底部偏好与 44×44 返回原生 -->
      <div class="dtc-cover-foot">
        <label class="dtc-cover-auto">
          <input
            id="dtc-cover-auto-enter"
            type="checkbox"
            :checked="autoEnter"
            @change="$emit('toggle-auto-enter', ($event.target as HTMLInputElement).checked)"
          />
          <span>下次开卡直接步入此间</span>
        </label>
        <button id="dtc-cover-return" type="button" class="dtc-cover-return" @click="$emit('return-native')">
          <DtcIcon name="return" :size="14" />
          <span>返回酒馆原生聊天</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import type { WorldSnapshot } from '../lib/v1-bridge';
import { worldField } from '../lib/theater-state';

const props = defineProps<{ snapshot: WorldSnapshot; autoEnter: boolean }>();
const emit = defineEmits<{
  (e: 'enter'): void;
  (e: 'return-native'): void;
  (e: 'toggle-auto-enter', val: boolean): void;
}>();

const isOpening = ref(false);
let openTimer: ReturnType<typeof setTimeout> | null = null;

const archiveFull = computed(() =>
  [worldField(props.snapshot, '日期'), worldField(props.snapshot, '时间'), worldField(props.snapshot, '天气'), worldField(props.snapshot, '具体位置') || worldField(props.snapshot, '所处区域')].filter(Boolean).join(' · '),
);
const archiveLine = computed(() => {
  const shortWeather = worldField(props.snapshot, '天气').split(/[，,。；;]/)[0]?.trim() || '';
  const parts = [worldField(props.snapshot, '日期'), worldField(props.snapshot, '时间'), shortWeather, worldField(props.snapshot, '具体位置') || worldField(props.snapshot, '所处区域')].filter(Boolean);
  return parts.length ? parts.join(' · ') : '星河初度 · 静待君来';
});
const presentMedallions = computed(() => props.snapshot.present.slice(0, 5));

const presenceLine = computed(() => {
  const present = props.snapshot.present.map(n => n.name);
  if (present.length) {
    const shown = present.slice(0, 4).join('、');
    return present.length > 4 ? `此刻身畔：${shown} 等 ${present.length} 人` : `此刻身畔：${shown}`;
  }
  return '轻点绯红火漆，展开此间光景';
});

function openEnvelope() {
  if (isOpening.value) return;
  const reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) { emit('enter'); return; }
  isOpening.value = true;
  openTimer = setTimeout(() => { openTimer = null; emit('enter'); }, 680);
}

onBeforeUnmount(() => { if (openTimer) clearTimeout(openTimer); });
</script>

<style scoped lang="scss">
.dtc-cover-stage {
  position: fixed;
  inset: 0;
  z-index: 2600;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  overflow: auto;
}
.dtc-cover-stage.opening { pointer-events: none; }

.dtc-cover-inner {
  position: relative;
  z-index: 2;
  width: min(640px, 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
}

.dtc-cover-crest {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--dtc-gold-hi);
}
.dtc-crest-line {
  width: 64px;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--dtc-gold), transparent);
}
.dtc-crest-gem { color: var(--dtc-accent); }
.dtc-crest-label {
  font-family: var(--dtc-font-serif);
  font-size: 13px;
  letter-spacing: 0.26em;
  text-indent: 0.26em;
  font-weight: 600;
}

.dtc-envelope-btn {
  position: relative;
  width: min(580px, 92vw);
  aspect-ratio: 16 / 10;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  perspective: 1400px;
  outline: none;
  transition: transform 320ms var(--dtc-ease);
}
.dtc-envelope-btn:hover:not(.opened) { transform: translateY(-6px) scale(1.014); }
.dtc-envelope-btn:focus-visible .dtc-env-shell { outline: 2.5px solid var(--dtc-gold-hi); outline-offset: 6px; }

.dtc-env-halo {
  position: absolute;
  inset: 14px 20px -22px;
  border-radius: 30px;
  background: radial-gradient(ellipse at center, rgba(229, 122, 149, 0.34) 0%, rgba(185, 146, 242, 0.16) 45%, transparent 74%);
  filter: blur(26px);
}

.dtc-env-shell {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 20px;
  background: linear-gradient(155deg, #271a34 0%, #170f22 65%, #110a1a 100%);
  border: 1.5px solid rgba(214, 168, 130, 0.48);
  box-shadow: 0 28px 72px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(255, 228, 210, 0.18);
}

.dtc-env-shine {
  position: absolute;
  inset: -1.5px;
  border-radius: inherit;
  padding: 1.5px;
  pointer-events: none;
  background: var(--dtc-shine-grad);
  background-size: 300% 300%;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask-composite: xor;
  animation: dtcShinePan 9s linear infinite;
  z-index: 6;
}
@media (prefers-reduced-motion: reduce) { .dtc-env-shine { animation: none; } }

.dtc-letter-card {
  position: absolute;
  left: 6.5%;
  right: 6.5%;
  top: 6%;
  bottom: 9%;
  z-index: 2;
  border-radius: 13px;
  background: linear-gradient(180deg, #241832 0%, #191024 100%);
  border: 1px solid rgba(214, 168, 130, 0.45);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.42);
  padding: 11px;
  display: flex;
  transition: transform 540ms var(--dtc-ease) 140ms, opacity 340ms ease 360ms;
}
.dtc-envelope-btn.opened .dtc-letter-card { transform: translateY(-48%) scale(1.06); opacity: 0; }

.dtc-letter-border {
  position: relative;
  flex: 1;
  min-width: 0;
  width: 100%;
  overflow: hidden;
  border-radius: 9px;
  border: 1px solid rgba(214, 168, 130, 0.36);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px 24px;
  text-align: center;
  background: radial-gradient(85% 70% at 50% 0%, rgba(229, 122, 149, 0.16), transparent 72%);
}

.dtc-filigree { position: absolute; width: 28px; height: 28px; color: rgba(244, 214, 184, 0.65); pointer-events: none; }
.dtc-filigree.tl { top: 6px; left: 6px; }
.dtc-filigree.tr { top: 6px; right: 6px; }
.dtc-filigree.bl { bottom: 6px; left: 6px; }
.dtc-filigree.br { bottom: 6px; right: 6px; }

.dtc-letter-title {
  margin: 0;
  font-family: var(--dtc-font-serif);
  font-size: clamp(28px, 4.4vw, 38px);
  font-weight: 700;
  letter-spacing: 0.22em;
  text-indent: 0.22em;
  color: #f8ebe4;
  text-shadow: 0 2px 16px rgba(229, 122, 149, 0.32);
}
.dtc-letter-meta { margin: 0; width: 100%; font-size: 13px; color: #d9c0b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-letter-sub { margin: 0; width: 100%; font-size: 12px; color: #aa90a2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-letter-cta {
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 20px;
  border-radius: 999px;
  background: linear-gradient(90deg, #e57a95, #b992f2);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  box-shadow: 0 6px 20px rgba(229, 122, 149, 0.36);
}

.dtc-env-svg { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 3; border-radius: 20px; pointer-events: none; }

.dtc-env-flap-wrap {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 59%;
  z-index: 4;
  transform-origin: top center;
  transform-style: preserve-3d;
  transition: transform 400ms cubic-bezier(0.32, 0.9, 0.36, 1);
  pointer-events: none;
}
.dtc-envelope-btn.opened .dtc-env-flap-wrap { transform: rotateX(-170deg); z-index: 1; }
.dtc-env-flap-svg { width: 100%; height: 100%; display: block; border-radius: 20px 20px 0 0; filter: drop-shadow(0 10px 18px rgba(0, 0, 0, 0.45)); }

.dtc-wax-seal {
  position: absolute;
  left: 50%;
  top: 54%;
  z-index: 5;
  width: 70px;
  height: 70px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: radial-gradient(circle at 32% 28%, #f39ab0 0%, #cf476b 52%, #851d3a 100%);
  box-shadow: 0 12px 28px rgba(133, 29, 58, 0.56), inset 0 2px 6px rgba(255, 255, 255, 0.48), inset 0 -4px 8px rgba(72, 10, 28, 0.50);
  display: grid;
  place-items: center;
  transition: transform 260ms var(--dtc-ease), opacity 220ms ease;
}
.dtc-wax-ring { position: absolute; inset: 5px; border-radius: 50%; border: 1.5px solid rgba(255, 232, 224, 0.65); }
.dtc-wax-heart-svg { width: 30px; height: 30px; filter: drop-shadow(0 2px 4px rgba(82, 12, 32, 0.45)); }
.dtc-envelope-btn:hover:not(.opened) .dtc-wax-seal {
  transform: translate(-50%, -50%) scale(1.1);
  box-shadow: 0 14px 36px rgba(229, 122, 149, 0.56), 0 0 0 7px rgba(229, 122, 149, 0.22);
}
.dtc-envelope-btn.opened .dtc-wax-seal { transform: translate(-50%, -50%) scale(1.42); opacity: 0; }

.dtc-env-front-plate {
  position: absolute;
  left: 10%;
  right: 10%;
  bottom: 10%;
  z-index: 5;
  text-align: center;
  pointer-events: none;
  transition: opacity 220ms ease, transform 260ms var(--dtc-ease);
}
.dtc-efp-title {
  font-family: var(--dtc-font-serif);
  font-size: clamp(20px, 3vw, 26px);
  font-weight: 700;
  letter-spacing: 0.28em;
  text-indent: 0.28em;
  color: #f4d6b8;
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.55);
}
.dtc-efp-sub {
  margin-top: 5px;
  font-size: 11.5px;
  color: rgba(236, 210, 198, 0.78);
  letter-spacing: 0.06em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dtc-envelope-btn.opened .dtc-env-front-plate { opacity: 0; transform: translateY(8px); }

.dtc-letter-cast {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 2px 0;
}
.dtc-lc-medal {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1.5px solid var(--dtc-gold);
  background: var(--dtc-gold-soft);
  overflow: hidden;
  display: grid;
  place-items: center;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
}
.dtc-lc-medal img { width: 100%; height: 100%; object-fit: cover; object-position: center top; }
.dtc-lc-medal em { font-style: normal; font-size: 11px; font-weight: 700; color: var(--dtc-gold-hi); }

/* 暖瓷鎏金浅色主题信封自适应 */
:root:not([data-dtc-dark="1"]) .dtc-env-shell {
  --env-side-l-0: #fff7f4;
  --env-side-l-1: #f5e5e2;
  --env-side-r-0: #fff8f6;
  --env-side-r-1: #f2e0dd;
  --env-bot-0: #fdf2ef;
  --env-bot-1: #efdbd8;
  --env-flap-0: #fffbfa;
  --env-flap-1: #f7e9e6;
  --env-flap-2: #efdad7;
  --env-stroke: rgba(196, 145, 114, 0.56);
  --env-stroke-soft: rgba(196, 145, 114, 0.42);
  --env-dash: rgba(196, 145, 114, 0.54);
  background: linear-gradient(155deg, #fffbfa 0%, #f6e7e4 65%, #eed9d6 100%);
  border-color: rgba(196, 145, 114, 0.55);
  box-shadow: 0 24px 58px rgba(108, 48, 66, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.9);
}
:root:not([data-dtc-dark="1"]) .dtc-letter-card {
  background: linear-gradient(180deg, #fffefd 0%, #faf1ee 100%);
  border-color: rgba(196, 145, 114, 0.5);
  box-shadow: 0 10px 26px rgba(112, 54, 72, 0.14);
}
:root:not([data-dtc-dark="1"]) .dtc-letter-title {
  color: #4b2333;
  text-shadow: 0 2px 12px rgba(201, 88, 116, 0.16);
}
:root:not([data-dtc-dark="1"]) .dtc-letter-meta { color: #7a4c5a; }
:root:not([data-dtc-dark="1"]) .dtc-letter-sub { color: #9c7482; }
:root:not([data-dtc-dark="1"]) .dtc-efp-title {
  color: #6b3848;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);
}
:root:not([data-dtc-dark="1"]) .dtc-efp-sub { color: rgba(107, 56, 72, 0.78); }
:root:not([data-dtc-dark="1"]) .dtc-filigree { color: rgba(188, 134, 102, 0.72); }

.dtc-cover-foot { display: flex; align-items: center; justify-content: center; gap: 18px; flex-wrap: wrap; }
.dtc-cover-auto { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; color: var(--dtc-ink-2); cursor: pointer; }
.dtc-cover-auto input { accent-color: var(--dtc-accent); width: 16px; height: 16px; cursor: pointer; }
.dtc-cover-return {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 44px;
  min-height: 44px;
  padding: 0 20px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-panel-bg);
  color: var(--dtc-ink-2);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--dtc-shadow-sm);
  transition: border-color 180ms, color 180ms, transform 180ms;
}
.dtc-cover-return:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); transform: translateY(-1px); }
</style>

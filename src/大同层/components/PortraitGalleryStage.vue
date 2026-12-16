<template>
  <div
    id="dtc-portrait-gallery"
    class="dtc-root dtc-pg-backdrop"
    :class="{ pure: pureMode }"
    role="dialog"
    aria-modal="true"
    :aria-label="actor.name + ' · 立绘鉴赏剧场'"
    @click.self="emit('close')"
  >
    <!-- 1. 柔光立绘倒影背景 + 星穹旋转星轨 -->
    <div class="dtc-pg-ambient" aria-hidden="true">
      <img v-if="activeFullUrl" class="dtc-pg-blur" :src="activeFullUrl" alt="" />
      <div class="dtc-pg-vignette"></div>
      <svg class="dtc-pg-orbit" viewBox="0 0 800 800" fill="none">
        <circle cx="400" cy="400" r="270" stroke="rgba(244, 214, 184, 0.14)" stroke-width="0.9" stroke-dasharray="4 10" />
        <circle cx="400" cy="400" r="340" stroke="rgba(229, 122, 149, 0.12)" stroke-width="0.7" stroke-dasharray="2 14" />
        <polygon points="400,118 408,136 400,144 392,136" fill="rgba(244, 214, 184, 0.34)" />
        <polygon points="400,682 408,664 400,656 392,664" fill="rgba(229, 122, 149, 0.34)" />
      </svg>
    </div>

    <!-- 2. 顶部鎏金控制栏（纯净模式隐去，仅留退出钮） -->
    <header v-if="!pureMode" id="dtc-pg-topbar" class="dtc-pg-topbar">
      <div class="dtc-pg-brand">
        <span class="dtc-pg-emblem"><DtcIcon name="crown" :size="14" /></span>
        <div class="dtc-pg-bmeta">
          <strong>{{ actor.name }}</strong>
          <span v-if="parsedIdentity.primary">{{ parsedIdentity.primary }}</span>
        </div>
        <span v-if="galleryItems.length > 1" class="dtc-pg-count">{{ activeGalleryIndex + 1 }} / {{ galleryItems.length }}</span>
      </div>

      <div class="dtc-pg-tools">
        <div class="dtc-pg-zoom-group" role="group" aria-label="缩放控制">
          <button id="dtc-pg-zoom-out" type="button" class="dtc-pg-tbtn" title="缩小 (-)" :disabled="scale <= 1" @click="stepZoom(-0.25)">
            <DtcIcon name="zoom-out" :size="15" />
          </button>
          <span class="dtc-pg-pct">{{ Math.round(scale * 100) }}%</span>
          <button id="dtc-pg-zoom-in" type="button" class="dtc-pg-tbtn" title="放大 (+)" :disabled="scale >= 2.4" @click="stepZoom(0.25)">
            <DtcIcon name="zoom-in" :size="15" />
          </button>
          <button id="dtc-pg-reset" type="button" class="dtc-pg-tbtn" title="还原视图 (0)" :disabled="scale === 1 && panX === 0 && panY === 0" @click="resetView">
            <DtcIcon name="reset" :size="14" />
          </button>
        </div>

        <button id="dtc-pg-pure" type="button" class="dtc-pg-pill" title="隐藏全部浮层界面 (H)" @click="pureMode = true">
          <DtcIcon name="eye-off" :size="14" />
          <span>纯净模式</span>
        </button>

        <button id="dtc-pg-close" type="button" class="dtc-pg-close" aria-label="关闭立绘鉴赏" @click="emit('close')">
          <DtcIcon name="close" :size="18" />
        </button>
      </div>
    </header>

    <!-- 纯净模式下的极简退出浮钮 -->
    <div v-else class="dtc-pg-pure-bar">
      <button id="dtc-pg-exit-pure" type="button" class="dtc-pg-pill" @click="pureMode = false">
        <DtcIcon name="eye" :size="14" />
        <span>退出纯净</span>
      </button>
      <button type="button" class="dtc-pg-close" aria-label="关闭立绘鉴赏" @click="emit('close')">
        <DtcIcon name="close" :size="18" />
      </button>
    </div>

    <!-- 3. 居中高精度缩放与拖拽画布 -->
    <div
      id="dtc-pg-stage"
      class="dtc-pg-stage"
      :class="{ zoomable: scale > 1.01, dragging }"
      @wheel.prevent="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @dblclick="toggleDoubleZoom"
      @click.self="emit('close')"
    >
      <button
        v-if="galleryItems.length > 1 && !pureMode"
        id="dtc-pg-prev"
        type="button"
        class="dtc-pg-nav prev"
        aria-label="上一张立绘"
        @click.stop="stepGallery(-1)"
      >
        <DtcIcon name="chevron-left" :size="20" />
      </button>

      <figure class="dtc-pg-figure" :style="transformStyle" @click.stop>
        <img
          v-if="activeFullUrl"
          :key="activeFullUrl"
          class="dtc-pg-img"
          :src="activeFullUrl"
          :alt="actor.name"
          draggable="false"
        />
        <div v-else class="dtc-pg-loading">正在唤醒高清原画…</div>
      </figure>

      <button
        v-if="galleryItems.length > 1 && !pureMode"
        id="dtc-pg-next"
        type="button"
        class="dtc-pg-nav next"
        aria-label="下一张立绘"
        @click.stop="stepGallery(1)"
      >
        <DtcIcon name="chevron-right" :size="20" />
      </button>
    </div>

    <!-- 4. 左下浮雕名帖与心语摘录（非纯净模式可见） -->
    <aside v-if="!pureMode" id="dtc-pg-plaque" class="dtc-pg-plaque" aria-label="角色赏析铭牌">
      <div class="dtc-pg-plaque-head">
        <span class="dtc-pg-role">{{ isUser ? '主角档案' : actor.present ? '此刻在场' : '云游离场' }}</span>
        <span v-if="birthdayText" class="dtc-pg-bday">{{ birthdayText }}</span>
      </div>
      <h3 class="dtc-pg-pname">{{ actor.name }}</h3>
      <div v-if="parsedIdentity.all.length" class="dtc-pg-titles">
        <span v-for="(t, i) in parsedIdentity.all.slice(0, 3)" :key="t" class="dtc-pg-tchip" :class="{ main: i === 0 }">{{ t }}</span>
      </div>
      <div v-if="crystals.length" class="dtc-pg-crystals">
        <span v-for="c in crystals" :key="c.full" class="dtc-pg-cgem" :class="'tone-' + c.tone" :title="c.full">
          <i></i>{{ c.core }}
        </span>
      </div>
      <p v-if="excerptQuote" class="dtc-pg-quote">「{{ excerptQuote }}」</p>
      <div class="dtc-pg-hint">滚轮或双击放大 · 放大后可拖拽平移 · Esc 退出</div>
    </aside>

    <!-- 5. 底部本地图库胶片切换带（多图角色自动显现） -->
    <nav v-if="galleryItems.length > 1 && !pureMode" id="dtc-pg-filmstrip" class="dtc-pg-filmstrip" aria-label="角色本地画廊切换">
      <button
        v-for="(item, idx) in galleryItems"
        :key="item.fullRef || item.thumbUrl || idx"
        type="button"
        class="dtc-pg-thumb"
        :class="{ on: idx === activeGalleryIndex }"
        :title="item.name || ('图 ' + (idx + 1))"
        @click="selectGalleryIndex(idx)"
      >
        <img :src="item.thumbUrl || item.fullRef" :alt="item.name || actor.name" loading="lazy" />
      </button>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import DtcIcon from './DtcIcon.vue';
import {
  getLocalGalleryPage,
  type LocalGalleryPageItem,
  type SnapActor,
} from '../lib/v1-bridge';
import { resolveFullPortraitUrl } from '../lib/theater-state';
import {
  parseIdentityTitles,
  parseMoodCrystals,
  splitHeartbeatBeats,
} from '../lib/dossier-actions';

const props = defineProps<{
  actor: SnapActor;
  isUser: boolean;
  initialUrl: string;
  galleryKey: string;
  galleryTotal: number;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const pureMode = ref(false);
const scale = ref(1);
const panX = ref(0);
const panY = ref(0);
const dragging = ref(false);
const activeFullUrl = ref('');
const galleryItems = ref<LocalGalleryPageItem[]>([]);
const activeGalleryIndex = ref(0);

let activeBlobUrl = '';
let loadToken = 0;
let dragStartX = 0;
let dragStartY = 0;
let dragOriginX = 0;
let dragOriginY = 0;

function getHostWin(): Window {
  try {
    return window.parent && window.parent !== window && window.parent.document ? window.parent : window;
  } catch {
    return window;
  }
}

const parsedIdentity = computed(() => {
  const id = props.actor.headline.find(h => h.label === '身份')?.value || '';
  return parseIdentityTitles(id);
});

const birthdayText = computed(() => {
  const b = props.actor.headline.find(h => h.label === '生日' && h.value && h.value !== '未知')?.value || '';
  return b;
});

const crystals = computed(() => parseMoodCrystals(props.actor.moodTags).slice(0, 3));

const excerptQuote = computed(() => {
  const thought = props.actor.fields.find(f => f.label === '内心想法')?.value || '';
  if (thought) {
    const first = splitHeartbeatBeats(thought)[0] || thought;
    return first.length > 54 ? `${first.slice(0, 52)}…` : first;
  }
  const look = props.actor.fields.find(f => f.label === '基础外貌')?.value || '';
  if (look) return look.length > 54 ? `${look.slice(0, 52)}…` : look;
  return '';
});

const transformStyle = computed(() => ({
  transform: `translate3d(${panX.value}px, ${panY.value}px, 0) scale(${scale.value})`,
}));

function revokeBlob() {
  if (activeBlobUrl) {
    try { URL.revokeObjectURL(activeBlobUrl); } catch { /* ignore */ }
    activeBlobUrl = '';
  }
}

async function loadPortrait(rawUrl: string) {
  const token = ++loadToken;
  if (!rawUrl) {
    activeFullUrl.value = '';
    return;
  }
  // 先立即展示传入 URL 作为零等待过渡，再异步替换为无损高清原图
  activeFullUrl.value = rawUrl;
  try {
    const resolved = await resolveFullPortraitUrl(rawUrl);
    if (token !== loadToken || !resolved) return;
    if (resolved !== activeFullUrl.value) {
      revokeBlob();
      if (resolved.startsWith('blob:')) activeBlobUrl = resolved;
      activeFullUrl.value = resolved;
    }
  } catch {
    /* 保留原图即可 */
  }
}

function hydrateGallery() {
  if (props.galleryTotal <= 1) {
    galleryItems.value = [];
    activeGalleryIndex.value = 0;
    return;
  }
  try {
    const page = getLocalGalleryPage(props.galleryKey, 0, 24);
    galleryItems.value = page.items || [];
    const hit = galleryItems.value.findIndex(
      it => it.thumbUrl === props.initialUrl || it.fullRef === props.initialUrl,
    );
    activeGalleryIndex.value = hit >= 0 ? hit : 0;
  } catch {
    galleryItems.value = [];
    activeGalleryIndex.value = 0;
  }
}

function resetView() {
  scale.value = 1;
  panX.value = 0;
  panY.value = 0;
}

function clampPan(nx: number, ny: number, s: number): [number, number] {
  if (s <= 1.01) return [0, 0];
  const hw = getHostWin();
  const limitX = Math.round((hw.innerWidth * 0.42) * (s - 1));
  const limitY = Math.round((hw.innerHeight * 0.42) * (s - 1));
  return [
    Math.max(-limitX, Math.min(limitX, nx)),
    Math.max(-limitY, Math.min(limitY, ny)),
  ];
}

function stepZoom(delta: number) {
  const next = Math.max(1, Math.min(2.4, Math.round((scale.value + delta) * 100) / 100));
  scale.value = next;
  const [cx, cy] = clampPan(panX.value, panY.value, next);
  panX.value = cx;
  panY.value = cy;
}

function toggleDoubleZoom() {
  if (scale.value > 1.15) resetView();
  else scale.value = 1.75;
}

function onWheel(e: WheelEvent) {
  stepZoom(e.deltaY < 0 ? 0.18 : -0.18);
}

function onPointerDown(e: PointerEvent) {
  if (scale.value <= 1.01 || e.button !== 0) return;
  dragging.value = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragOriginX = panX.value;
  dragOriginY = panY.value;
  (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
}

function onPointerMove(e: PointerEvent) {
  if (!dragging.value) return;
  const [cx, cy] = clampPan(
    dragOriginX + (e.clientX - dragStartX),
    dragOriginY + (e.clientY - dragStartY),
    scale.value,
  );
  panX.value = cx;
  panY.value = cy;
}

function onPointerUp(e: PointerEvent) {
  if (!dragging.value) return;
  dragging.value = false;
  (e.currentTarget as HTMLElement)?.releasePointerCapture?.(e.pointerId);
}

function selectGalleryIndex(idx: number) {
  const item = galleryItems.value[idx];
  if (!item) return;
  activeGalleryIndex.value = idx;
  resetView();
  void loadPortrait(item.fullRef || item.thumbUrl);
}

function stepGallery(delta: number) {
  const len = galleryItems.value.length;
  if (len <= 1) return;
  const next = (activeGalleryIndex.value + delta + len) % len;
  selectGalleryIndex(next);
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    emit('close');
  } else if (e.key === '+' || e.key === '=') {
    stepZoom(0.25);
  } else if (e.key === '-') {
    stepZoom(-0.25);
  } else if (e.key === '0') {
    resetView();
  } else if (e.key === 'h' || e.key === 'H') {
    pureMode.value = !pureMode.value;
  } else if (e.key === 'ArrowRight' && galleryItems.value.length > 1) {
    stepGallery(1);
  } else if (e.key === 'ArrowLeft' && galleryItems.value.length > 1) {
    stepGallery(-1);
  }
}

watch(
  () => [props.initialUrl, props.galleryKey, props.galleryTotal] as const,
  ([url]) => {
    resetView();
    hydrateGallery();
    void loadPortrait(url);
  },
  { immediate: true },
);

onMounted(() => {
  const hw = getHostWin();
  hw.addEventListener('keydown', onKeyDown);
  if (hw !== window) window.addEventListener('keydown', onKeyDown);
});
onBeforeUnmount(() => {
  const hw = getHostWin();
  hw.removeEventListener('keydown', onKeyDown);
  if (hw !== window) window.removeEventListener('keydown', onKeyDown);
  revokeBlob();
});
</script>

<style scoped lang="scss">
.dtc-pg-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2660;
  background: #09060e;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  user-select: none;
  animation: dtcPgFade 240ms var(--dtc-ease) both;
}
@keyframes dtcPgFade {
  from { opacity: 0; }
  to { opacity: 1; }
}

.dtc-pg-ambient {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.dtc-pg-blur {
  position: absolute;
  inset: -10%;
  width: 120%;
  height: 120%;
  object-fit: cover;
  filter: blur(46px) saturate(1.22) brightness(0.42);
  opacity: 0.64;
  transform: scale(1.06);
}
.dtc-pg-vignette {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(64% 64% at 50% 48%, rgba(26, 17, 38, 0.22) 0%, rgba(9, 6, 14, 0.86) 82%),
    linear-gradient(180deg, rgba(8, 5, 13, 0.65) 0%, transparent 24%, transparent 74%, rgba(8, 5, 13, 0.82) 100%);
}
.dtc-pg-orbit {
  position: absolute;
  left: 50%;
  top: 50%;
  width: min(86vmin, 780px);
  height: min(86vmin, 780px);
  transform: translate(-50%, -50%);
  animation: dtcPgOrbitSpin 64s linear infinite;
}
@keyframes dtcPgOrbitSpin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .dtc-pg-orbit, .dtc-pg-backdrop { animation: none; }
}

/* 顶部控制栏 */
.dtc-pg-topbar {
  position: relative;
  z-index: 6;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 22px;
  background: linear-gradient(180deg, rgba(12, 8, 18, 0.82), rgba(12, 8, 18, 0));
}
.dtc-pg-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.dtc-pg-emblem {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid rgba(244, 214, 184, 0.45);
  background: linear-gradient(135deg, rgba(214, 168, 130, 0.26), rgba(229, 122, 149, 0.16));
  color: #f6dcb8;
  display: grid;
  place-items: center;
}
.dtc-pg-bmeta {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.dtc-pg-bmeta strong {
  font-family: var(--dtc-font-serif);
  font-size: 16px;
  letter-spacing: 0.14em;
  color: #fbf2ee;
}
.dtc-pg-bmeta span {
  font-size: 11.5px;
  color: #e6c29d;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid rgba(232, 195, 160, 0.34);
  background: rgba(214, 168, 130, 0.14);
}
.dtc-pg-count {
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 11.5px;
  color: rgba(246, 236, 232, 0.72);
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
}

.dtc-pg-tools {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dtc-pg-zoom-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 999px;
  border: 1px solid rgba(232, 195, 160, 0.30);
  background: rgba(20, 14, 28, 0.76);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
}
.dtc-pg-tbtn {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: #f6ece8;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background 150ms, color 150ms;
}
.dtc-pg-tbtn:hover:not(:disabled) { background: rgba(229, 122, 149, 0.26); color: #fff; }
.dtc-pg-tbtn:disabled { opacity: 0.34; cursor: default; }
.dtc-pg-pct {
  min-width: 44px;
  text-align: center;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  font-weight: 700;
  color: #f4d6b8;
}

.dtc-pg-pill {
  height: 38px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid rgba(232, 195, 160, 0.36);
  background: rgba(20, 14, 28, 0.78);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  color: #f8ece6;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: border-color 160ms, background 160ms;
}
.dtc-pg-pill:hover { border-color: #e57a95; background: rgba(229, 122, 149, 0.24); }

.dtc-pg-close {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid rgba(232, 195, 160, 0.42);
  background: rgba(20, 14, 28, 0.84);
  color: #fbf2ee;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: transform 150ms, border-color 150ms, background 150ms;
}
.dtc-pg-close:hover { border-color: #e57a95; background: rgba(229, 122, 149, 0.32); transform: rotate(90deg); }

.dtc-pg-pure-bar {
  position: fixed;
  top: 16px;
  right: 22px;
  z-index: 8;
  display: flex;
  align-items: center;
  gap: 8px;
  opacity: 0.48;
  transition: opacity 180ms;
}
.dtc-pg-pure-bar:hover { opacity: 1; }

/* 中央高清画布 */
.dtc-pg-stage {
  position: relative;
  z-index: 3;
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  padding: 6px 64px 18px;
  overflow: hidden;
  cursor: zoom-in;
}
.dtc-pg-stage.zoomable { cursor: grab; }
.dtc-pg-stage.dragging { cursor: grabbing; }

.dtc-pg-figure {
  margin: 0;
  position: relative;
  display: grid;
  place-items: center;
  transition: transform 160ms var(--dtc-ease);
  will-change: transform;
}
.dtc-pg-stage.dragging .dtc-pg-figure { transition: none; }

.dtc-pg-img {
  max-width: min(84vw, 980px);
  max-height: 78dvh;
  border-radius: 14px;
  border: 1px solid rgba(244, 214, 184, 0.34);
  box-shadow:
    0 28px 80px rgba(0, 0, 0, 0.68),
    0 0 0 1px rgba(229, 122, 149, 0.18),
    0 0 42px rgba(214, 168, 130, 0.16);
  object-fit: contain;
  display: block;
}
.dtc-pg-backdrop.pure .dtc-pg-img {
  max-width: 94vw;
  max-height: 92dvh;
}
.dtc-pg-loading {
  padding: 24px 36px;
  border-radius: 12px;
  border: 1px solid rgba(232, 195, 160, 0.30);
  background: rgba(20, 14, 28, 0.84);
  color: #f4d6b8;
  font-family: var(--dtc-font-serif);
  font-size: 13px;
}

.dtc-pg-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 6;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid rgba(232, 195, 160, 0.36);
  background: rgba(20, 14, 28, 0.72);
  color: #fbf2ee;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background 160ms, border-color 160ms, transform 160ms;
}
.dtc-pg-nav.prev { left: 18px; }
.dtc-pg-nav.next { right: 18px; }
.dtc-pg-nav:hover { background: rgba(229, 122, 149, 0.30); border-color: #f4d6b8; transform: translateY(-50%) scale(1.06); }

/* 左下赏析铭牌 */
.dtc-pg-plaque {
  position: fixed;
  left: 24px;
  bottom: 24px;
  z-index: 6;
  width: min(312px, calc(100vw - 48px));
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid rgba(244, 214, 184, 0.30);
  background: linear-gradient(155deg, rgba(24, 16, 34, 0.84), rgba(14, 10, 22, 0.82));
  -webkit-backdrop-filter: blur(18px) saturate(1.18);
  backdrop-filter: blur(18px) saturate(1.18);
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.50);
  display: flex;
  flex-direction: column;
  gap: 7px;
  pointer-events: auto;
}
.dtc-pg-plaque-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10px;
  letter-spacing: 0.12em;
  color: #e6c29d;
}
.dtc-pg-bday { font-family: var(--dtc-font-num); opacity: 0.85; }
.dtc-pg-pname {
  margin: 0;
  font-family: var(--dtc-font-serif);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #fdf5f0;
}
.dtc-pg-titles { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-pg-tchip {
  font-size: 10.5px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(232, 195, 160, 0.28);
  background: rgba(255, 255, 255, 0.05);
  color: #dfc8c0;
}
.dtc-pg-tchip.main {
  border-color: rgba(244, 214, 184, 0.56);
  background: linear-gradient(135deg, rgba(214, 168, 130, 0.26), rgba(229, 122, 149, 0.16));
  color: #fae3c6;
  font-weight: 600;
}
.dtc-pg-crystals { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-pg-cgem {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  padding: 2px 8px;
  border-radius: 5px;
  border: 1px solid rgba(229, 122, 149, 0.34);
  background: rgba(229, 122, 149, 0.14);
  color: #f8c6d3;
}
.dtc-pg-cgem i { width: 5px; height: 5px; transform: rotate(45deg); background: currentColor; }
.dtc-pg-cgem.tone-gold { border-color: rgba(244, 214, 184, 0.42); background: rgba(214, 168, 130, 0.16); color: #fae0be; }
.dtc-pg-cgem.tone-amethyst { border-color: rgba(185, 146, 242, 0.42); background: rgba(185, 146, 242, 0.16); color: #dcc5fa; }
.dtc-pg-cgem.tone-crimson { border-color: rgba(238, 108, 134, 0.50); background: rgba(210, 62, 96, 0.22); color: #ffb8c6; }
.dtc-pg-quote {
  margin: 2px 0 0;
  font-family: var(--dtc-font-kai);
  font-size: 12.5px;
  line-height: 1.65;
  color: #eadbe0;
}
.dtc-pg-hint {
  font-size: 10px;
  color: rgba(216, 198, 207, 0.58);
  padding-top: 4px;
  border-top: 1px solid rgba(232, 195, 160, 0.14);
}

/* 底部多图画廊切换带 */
.dtc-pg-filmstrip {
  position: relative;
  z-index: 6;
  flex: none;
  display: flex;
  justify-content: center;
  gap: 8px;
  padding: 10px 24px 16px;
  overflow-x: auto;
  scrollbar-width: thin;
}
.dtc-pg-thumb {
  flex: none;
  width: 52px;
  height: 68px;
  padding: 2px;
  border-radius: 8px;
  border: 1.5px solid rgba(232, 195, 160, 0.24);
  background: rgba(20, 14, 28, 0.80);
  cursor: pointer;
  overflow: hidden;
  transition: transform 160ms, border-color 160ms, box-shadow 160ms;
}
.dtc-pg-thumb:hover { transform: translateY(-2px); border-color: rgba(244, 214, 184, 0.65); }
.dtc-pg-thumb.on {
  border-color: #f4d6b8;
  box-shadow: 0 0 0 2px rgba(229, 122, 149, 0.45);
  transform: translateY(-3px);
}
.dtc-pg-thumb img { width: 100%; height: 100%; object-fit: cover; object-position: center top; border-radius: 5px; display: block; }

@media (max-width: 900px) {
  .dtc-pg-plaque { display: none; }
  .dtc-pg-stage { padding: 6px 16px 14px; }
}
</style>

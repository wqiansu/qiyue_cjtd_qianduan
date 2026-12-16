<template>
  <div class="dtc-root">
    <!-- 右侧悬浮双栏注入台 V2 精装抽屉（带外缘流动金边） -->
    <section
      v-if="drawerOpen"
      id="dtc-drawer-inject"
      class="dtc-slide-drawer"
      :style="{ width: drawerWidthPx + 'px' }"
      role="dialog"
      aria-label="注入台工作台"
    >
      <div class="dtc-drawer-shine" aria-hidden="true"></div>
      <div class="dtc-drawer-resizer" title="拖动调节工作台宽度" @pointerdown="startResize"></div>
      <InjectWorkbench closable @close="$emit('close-drawer')" />
    </section>

    <!-- 绯夜星穹 · 琉璃浮翼工作台（全定制线雕 SVG，避开右下第三方悬浮球） -->
    <nav id="dtc-wing-dock" class="dtc-wing-dock" aria-label="此间工作台">
      <button
        id="dtc-wing-inject"
        type="button"
        class="dtc-wing-btn"
        :class="{ on: drawerOpen }"
        title="注入台 V2（导演指令与下轮投喂）"
        @click="$emit('toggle-inject')"
      >
        <DtcIcon name="bolt" :size="17" />
        <span>注入</span>
      </button>

      <button id="dtc-wing-world" type="button" class="dtc-wing-btn" title="世界平板（20 个生活应用）" @click="$emit('tool-action', 'world')">
        <DtcIcon name="globe" :size="17" />
        <span>世界</span>
      </button>

      <button id="dtc-wing-map" type="button" class="dtc-wing-btn" title="地点名册与云海舆图" @click="$emit('tool-action', 'map')">
        <DtcIcon name="map" :size="17" />
        <span>名册</span>
      </button>

      <button id="dtc-wing-wb" type="button" class="dtc-wing-btn" title="世界书绿灯触发控制台" @click="$emit('tool-action', 'wb')">
        <DtcIcon name="sliders" :size="17" />
        <span>绿灯</span>
      </button>

      <button
        id="dtc-wing-review"
        type="button"
        class="dtc-wing-btn"
        :class="{ alert: reviewPending > 0 }"
        title="变量审核中心"
        @click="$emit('tool-action', 'review')"
      >
        <DtcIcon name="bell" :size="17" />
        <span v-if="reviewPending > 0" class="dtc-wing-badge">{{ reviewPending > 99 ? '99+' : reviewPending }}</span>
        <span>审核</span>
      </button>

      <div class="dtc-wing-div" aria-hidden="true"></div>

      <button
        id="dtc-wing-menu"
        type="button"
        class="dtc-wing-btn"
        :class="{ on: moreOpen }"
        title="此间系统菜单"
        @click="moreOpen = !moreOpen"
      >
        <DtcIcon name="menu" :size="17" />
        <span>菜单</span>
      </button>
    </nav>

    <!-- 精装暗金系统弹出菜单 -->
    <div v-if="moreOpen" id="dtc-system-menu-mask" class="dtc-more-mask" @pointerdown.self="moreOpen = false">
      <div id="dtc-system-menu" class="dtc-more-pop" role="menu" aria-label="此间系统菜单">
        <div class="dtc-more-head">
          <DtcIcon name="star" :size="13" />
          <span>此间系统菜单</span>
        </div>
        <div class="dtc-more-grid">
          <button type="button" class="dtc-more-item" @click="pickV1('main')"><DtcIcon name="layers" :size="13" /><span>群像总览</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('gallery')"><DtcIcon name="gallery" :size="13" /><span>本地图库</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('appearance')"><DtcIcon name="sliders" :size="13" /><span>阅读外观</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('calendar')"><DtcIcon name="sun" :size="13" /><span>日历同步</span></button>
          <button
            type="button"
            class="dtc-more-item"
            :class="{ on: nsfwOn }"
            :disabled="nsfwBusy"
            @click="$emit('toggle-nsfw')"
          >
            <DtcIcon name="flame" :size="13" />
            <span>{{ nsfwBusy ? '切换中…' : nsfwOn ? '成人：开启' : '成人：关闭' }}</span>
          </button>
          <button type="button" class="dtc-more-item" @click="openPaletteAndClose"><DtcIcon name="search" :size="13" /><span>指令速搜</span></button>
        </div>

        <div class="dtc-more-subhead">此间工坊 · 全量扩展套件</div>
        <div class="dtc-more-grid">
          <button type="button" class="dtc-more-item" @click="pickV1('assets')"><DtcIcon name="map" :size="13" /><span>世界资产库</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('stash')"><DtcIcon name="bag" :size="13" /><span>储物间</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('summarize')"><DtcIcon name="spark" :size="13" /><span>AI 剧情总结</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('activation')"><DtcIcon name="eye" :size="13" /><span>激活监控</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('init')"><DtcIcon name="status" :size="13" /><span>初始化体检</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('api')"><DtcIcon name="bolt" :size="13" /><span>副 API 设置</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('prompts')"><DtcIcon name="scroll" :size="13" /><span>提示词中心</span></button>
          <button type="button" class="dtc-more-item" @click="pickV1('wb-inspector')"><DtcIcon name="diamond" :size="13" /><span>世界书检视</span></button>
        </div>
        <div class="dtc-more-sep"></div>
        <div class="dtc-more-foot">
          <button type="button" class="dtc-more-link" @click="toggleTopbarAndClose">
            <DtcIcon name="sliders" :size="13" />
            <span>{{ showStTopbar ? '隐藏酒馆原生顶栏' : '显出酒馆顶栏（调预设/接口）' }}</span>
          </button>
          <button type="button" class="dtc-more-link" @click="cycleThemeAndClose">
            <DtcIcon :name="themePref === 'light' ? 'sun' : 'moon'" :size="13" />
            <span>视觉境域：{{ themePref === 'dark' ? '绯夜星穹（暗金）' : themePref === 'light' ? '暖瓷鎏金（浅色）' : '随天时自动' }}</span>
          </button>
          <button type="button" class="dtc-more-link" @click="openCoverAndClose">
            <DtcIcon name="envelope" :size="13" />
            <span>重看爱心情书封面</span>
          </button>
          <button type="button" class="dtc-more-link danger" @click="returnNativeAndClose">
            <DtcIcon name="return" :size="13" />
            <span>返回酒馆原生聊天界面</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import type { NsfwStatusSnapshot } from '../lib/v1-bridge';
import type { ThemePref } from '../lib/host-shell';
import type { DtcToolAction } from '../lib/theater-state';

const InjectWorkbench = defineAsyncComponent(
  () => import(/* webpackChunkName: "inject-workbench" */ './InjectWorkbench.vue'),
);

const props = defineProps<{
  drawerOpen: boolean;
  drawerWidthPx: number;
  reviewPending: number;
  nsfw: NsfwStatusSnapshot | null;
  nsfwBusy: boolean;
  showStTopbar: boolean;
  themePref: ThemePref;
}>();

const emit = defineEmits<{
  (e: 'toggle-inject'): void;
  (e: 'close-drawer'): void;
  (e: 'resize-drawer', widthPx: number): void;
  (e: 'tool-action', action: DtcToolAction): void;
  (e: 'toggle-nsfw'): void;
  (e: 'toggle-st-topbar'): void;
  (e: 'cycle-theme'): void;
  (e: 'open-palette'): void;
  (e: 'open-cover'): void;
  (e: 'return-native'): void;
}>();

const moreOpen = ref(false);
const nsfwOn = computed(() => !!(props.nsfw && props.nsfw.enabledCount > 0));

function pickV1(action: DtcToolAction) { moreOpen.value = false; emit('tool-action', action); }
function openPaletteAndClose() { moreOpen.value = false; emit('open-palette'); }
function toggleTopbarAndClose() { moreOpen.value = false; emit('toggle-st-topbar'); }
function cycleThemeAndClose() { emit('cycle-theme'); }
function openCoverAndClose() { moreOpen.value = false; emit('open-cover'); }
function returnNativeAndClose() { moreOpen.value = false; emit('return-native'); }

let dragging = false;
let dragStartX = 0;
let dragStartW = 0;
const hostWin = (() => {
  try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; }
})();

function startResize(e: PointerEvent) {
  if (e.button !== 0) return;
  e.preventDefault();
  dragging = true;
  dragStartX = e.clientX;
  dragStartW = props.drawerWidthPx;
  hostWin.addEventListener('pointermove', onMove);
  hostWin.addEventListener('pointerup', onEnd);
  hostWin.addEventListener('pointercancel', onEnd);
}

function onMove(e: PointerEvent) {
  if (!dragging) return;
  const vw = hostWin.innerWidth || 1280;
  const maxW = Math.max(460, Math.round(vw * 0.82));
  const next = Math.min(maxW, Math.max(420, Math.round(dragStartW + (dragStartX - e.clientX))));
  emit('resize-drawer', next);
}

function onEnd() {
  dragging = false;
  hostWin.removeEventListener('pointermove', onMove);
  hostWin.removeEventListener('pointerup', onEnd);
  hostWin.removeEventListener('pointercancel', onEnd);
}

onBeforeUnmount(() => onEnd());
</script>

<style scoped lang="scss">
.dtc-wing-dock {
  position: fixed;
  right: 10px;
  top: calc(var(--dtc-st-top, 0px) + 64px);
  z-index: 2460;
  width: 50px;
  padding: 9px 5px;
  border-radius: 18px;
  background: var(--dtc-panel-bg);
  -webkit-backdrop-filter: blur(22px) saturate(1.18);
  backdrop-filter: blur(22px) saturate(1.18);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.dtc-wing-btn {
  position: relative;
  width: 40px;
  min-height: 44px;
  padding: 4px 2px;
  border-radius: 12px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dtc-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  cursor: pointer;
  font-size: 10px;
  font-weight: 600;
  transition: background 170ms, color 170ms, border-color 170ms, transform 150ms;
}
.dtc-wing-btn:hover {
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
  border-color: var(--dtc-gold-line);
  transform: translateY(-1px);
}
.dtc-wing-btn.on {
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
  border-color: transparent;
  box-shadow: 0 5px 14px rgba(201, 88, 116, 0.34);
}
.dtc-wing-btn.alert { color: var(--dtc-accent-ink); }

.dtc-wing-badge {
  position: absolute;
  top: 2px;
  right: 1px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--dtc-accent);
  color: #fff;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 9.5px;
  font-weight: 700;
  display: grid;
  place-items: center;
}

.dtc-wing-div {
  width: 26px;
  height: 1px;
  margin: 2px 0;
  background: var(--dtc-gold-line);
}

.dtc-slide-drawer {
  position: fixed;
  top: calc(var(--dtc-st-top, 0px) + 12px);
  right: 70px;
  bottom: 12px;
  max-width: calc(100vw - 86px);
  z-index: 2450;
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.dtc-drawer-shine {
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1.4px;
  pointer-events: none;
  background: var(--dtc-shine-grad);
  background-size: 300% 300%;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask-composite: xor;
  animation: dtcShinePan 10s linear infinite;
  z-index: 12;
}
@media (prefers-reduced-motion: reduce) { .dtc-drawer-shine { animation: none; } }

.dtc-drawer-resizer {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 7px;
  cursor: ew-resize;
  z-index: 14;
}
.dtc-drawer-resizer:hover { background: var(--dtc-accent-soft); }

.dtc-more-mask { position: fixed; inset: 0; z-index: 2470; }
.dtc-more-pop {
  position: fixed;
  right: 70px;
  top: calc(var(--dtc-st-top, 0px) + 84px);
  width: 282px;
  padding: 15px;
  border-radius: 16px;
  background: var(--dtc-surface);
  -webkit-backdrop-filter: blur(24px);
  backdrop-filter: blur(24px);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.dtc-more-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-family: var(--dtc-font-serif);
  font-size: 13.5px;
  font-weight: 700;
  color: var(--dtc-gold-hi);
  letter-spacing: 0.1em;
}
.dtc-more-subhead {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--dtc-gold);
  letter-spacing: 0.1em;
  padding-top: 2px;
}
.dtc-more-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.dtc-more-item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 35px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms, color 150ms, background 150ms;
}
.dtc-more-item:hover, .dtc-more-item.on {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}

.dtc-more-sep { height: 1px; background: var(--dtc-gold-line); opacity: 0.55; }
.dtc-more-foot { display: flex; flex-direction: column; gap: 4px; }
.dtc-more-link {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  padding: 7px 10px;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: var(--dtc-ink-2);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.dtc-more-link:hover { background: var(--dtc-surface-2); color: var(--dtc-ink); }
.dtc-more-link.danger { color: var(--dtc-danger); font-weight: 600; }
</style>

<template>
  <div
    id="dtc-modal-reading"
    class="dtc-root dtc-rd-mask"
    role="dialog"
    aria-modal="true"
    aria-label="阅读与外观设置"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-rd-dialog" :style="dialogStyle">
      <div class="dtc-rd-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <header class="dtc-rd-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-rd-brand">
          <span class="dtc-rd-crest"><DtcIcon name="sliders" :size="15" /></span>
          <div>
            <h2>剧场外观与阅读排版</h2>
            <p>即时调节书页栏宽、字号行距、字体质感、对白高亮与天时主题</p>
          </div>
        </div>
        <div class="dtc-rd-hacts">
          <button type="button" class="dtc-rd-close" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-rd-close" type="button" class="dtc-rd-close" aria-label="关闭阅读设置" @click="$emit('close')">
            <DtcIcon name="close" :size="17" />
          </button>
        </div>
      </header>

      <div class="dtc-rd-body">
        <!-- 实时书页预览 -->
        <section class="dtc-rd-preview" :style="previewStyle" aria-label="实时排版预览">
          <span class="dtc-rp-tag">实时书页预览</span>
          <p class="dtc-rp-p">
            夜风拂过云海廊檐，灯火在琉璃瓦上碎成细金。她轻轻抬眼，指尖摩挲着温热的瓷杯。
          </p>
          <p class="dtc-rp-p">
            <span :class="{ 'dtc-rp-q': draft.highlightQuote }">“既然已经走到这一步，今晚就别急着回去了吧？”</span>
          </p>
          <p class="dtc-rp-p">
            <span :class="{ 'dtc-rp-em': draft.highlightEm }">心底那一点克制许久的念头，此刻竟随着烛影轻轻晃动起来。</span>
          </p>
        </section>

        <!-- 1. 视觉主题 -->
        <section class="dtc-rd-sec">
          <div class="dtc-rs-row">
            <span class="dtc-rs-lab">视觉境域</span>
            <div class="dtc-rs-chips">
              <button
                v-for="t in THEME_OPTS"
                :key="t.id"
                type="button"
                class="dtc-rd-chip"
                :class="{ on: themePref === t.id }"
                @click="$emit('set-theme', t.id)"
              >
                <DtcIcon :name="t.icon" :size="12" />
                <span>{{ t.label }}</span>
              </button>
            </div>
          </div>

          <div class="dtc-rs-row">
            <span class="dtc-rs-lab">专注阅读</span>
            <div class="dtc-rs-chips">
              <button
                type="button"
                class="dtc-rd-chip"
                :class="{ on: pureReading }"
                @click="$emit('toggle-pure-reading')"
              >
                <DtcIcon :name="pureReading ? 'eye' : 'layers'" :size="12" />
                <span>{{ pureReading ? '已收起左栏（纯享阅读）' : '双栏并置（立绘 + 剧情）' }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- 2. 排印尺度 -->
        <section class="dtc-rd-sec">
          <div class="dtc-rs-row">
            <span class="dtc-rs-lab">正文栏宽</span>
            <div class="dtc-rs-chips">
              <button
                v-for="w in WIDTH_OPTS"
                :key="w.value"
                type="button"
                class="dtc-rd-chip"
                :class="{ on: draft.columnWidth === w.value }"
                @click="updatePref({ columnWidth: w.value })"
              >
                <span>{{ w.label }}</span>
              </button>
            </div>
          </div>

          <div class="dtc-rs-row">
            <span class="dtc-rs-lab">正文字体</span>
            <div class="dtc-rs-chips">
              <button
                v-for="f in FONT_OPTS"
                :key="f.id"
                type="button"
                class="dtc-rd-chip"
                :class="{ on: draft.fontPreset === f.id }"
                @click="updatePref({ fontPreset: f.id })"
              >
                <span>{{ f.label }}</span>
              </button>
            </div>
          </div>

          <div class="dtc-rs-row">
            <span class="dtc-rs-lab">正文字号</span>
            <div class="dtc-rs-slider">
              <input
                type="range"
                min="14"
                max="19"
                step="0.5"
                :value="draft.fontSize"
                @input="updatePref({ fontSize: Number(($event.target as HTMLInputElement).value) })"
              />
              <strong>{{ draft.fontSize.toFixed(1) }} px</strong>
            </div>
          </div>

          <div class="dtc-rs-row">
            <span class="dtc-rs-lab">行距留白</span>
            <div class="dtc-rs-slider">
              <input
                type="range"
                min="1.7"
                max="2.2"
                step="0.04"
                :value="draft.lineHeight"
                @input="updatePref({ lineHeight: Number(($event.target as HTMLInputElement).value) })"
              />
              <strong>{{ draft.lineHeight.toFixed(2) }}</strong>
            </div>
          </div>
        </section>

        <!-- 3. 文本高亮与动效开关 -->
        <section class="dtc-rd-sec">
          <div class="dtc-rs-toggles">
            <label class="dtc-rd-toggle">
              <input
                type="checkbox"
                :checked="draft.highlightQuote"
                @change="updatePref({ highlightQuote: ($event.target as HTMLInputElement).checked })"
              />
              <span>
                <strong>对白引号鎏光突出</strong>
                <em>用玫瑰绛红衬线与浅底光凸显人物对话</em>
              </span>
            </label>
            <label class="dtc-rd-toggle">
              <input
                type="checkbox"
                :checked="draft.highlightEm"
                @change="updatePref({ highlightEm: ($event.target as HTMLInputElement).checked })"
              />
              <span>
                <strong>内心独白柔雾楷书</strong>
                <em>以烟紫楷体和渐隐雾纱区隔心理描写</em>
              </span>
            </label>
            <label class="dtc-rd-toggle">
              <input
                type="checkbox"
                :checked="draft.reducedMotion"
                @change="updatePref({ reducedMotion: ($event.target as HTMLInputElement).checked })"
              />
              <span>
                <strong>静谧低动效模式</strong>
                <em>暂停装饰性流光与呼吸动画，进一步降低功耗</em>
              </span>
            </label>
          </div>
        </section>
      </div>

      <footer class="dtc-rd-foot">
        <button id="dtc-rd-reset" type="button" class="dtc-rd-reset" @click="onReset">
          <DtcIcon name="reset" :size="13" />
          <span>恢复典藏默认</span>
        </button>
        <button id="dtc-rd-done" type="button" class="dtc-rd-done" @click="$emit('close')">
          <DtcIcon name="check" :size="13" />
          <span>完成</span>
        </button>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import type { ThemePref } from '../lib/host-shell';
import {
  DEFAULT_READING_PREFS,
  type ChatColumnWidth,
  type ChatFontPreset,
  type ReadingPrefs,
} from '../lib/reading-prefs';
import { pushDtcNotice } from '../lib/notice-bus';

const props = defineProps<{
  prefs: ReadingPrefs;
  themePref: ThemePref;
  pureReading: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'update-prefs', next: ReadingPrefs): void;
  (e: 'set-theme', pref: ThemePref): void;
  (e: 'toggle-pure-reading'): void;
}>();

const draft = reactive<ReadingPrefs>({ ...props.prefs });
const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 460,
  minH: 360,
});

watch(
  () => props.prefs,
  val => Object.assign(draft, val),
  { deep: true },
);

const THEME_OPTS: Array<{ id: ThemePref; label: string; icon: DtcIconName }> = [
  { id: 'dark', label: '绯夜星穹（暗金）', icon: 'moon' },
  { id: 'light', label: '暖瓷鎏金（浅色）', icon: 'sun' },
  { id: 'auto', label: '随天时自动', icon: 'spark' },
];

const WIDTH_OPTS: Array<{ value: ChatColumnWidth; label: string }> = [
  { value: 680, label: '舒雅窄栏 (680px)' },
  { value: 780, label: '典藏画册 (780px)' },
  { value: 920, label: '宽幅长卷 (920px)' },
];

const FONT_OPTS: Array<{ id: ChatFontPreset; label: string }> = [
  { id: 'sans', label: '现代雅黑' },
  { id: 'serif', label: '典雅宋体' },
  { id: 'kai', label: '柔墨楷书' },
];

const previewStyle = computed(() => ({
  fontFamily:
    draft.fontPreset === 'serif'
      ? 'var(--dtc-font-serif)'
      : draft.fontPreset === 'kai'
        ? 'var(--dtc-font-kai)'
        : 'var(--dtc-font-body)',
  fontSize: `${draft.fontSize}px`,
  lineHeight: String(draft.lineHeight),
}));

function updatePref(patch: Partial<ReadingPrefs>) {
  Object.assign(draft, patch);
  emit('update-prefs', { ...draft });
}

function onReset() {
  Object.assign(draft, DEFAULT_READING_PREFS);
  emit('update-prefs', { ...DEFAULT_READING_PREFS });
  pushDtcNotice({ kind: 'info', message: '已恢复典藏默认阅读排版参数' });
}
</script>

<style scoped lang="scss">
.dtc-rd-mask {
  position: fixed;
  inset: 0;
  z-index: 2560;
  background: rgba(8, 5, 14, 0.72);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  display: grid;
  place-items: center;
  padding: 20px;
}

.dtc-rd-dialog {
  position: relative;
  width: min(740px, 95vw);
  max-height: min(86vh, 760px);
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-rd-shine {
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
  animation: dtcShinePan 12s linear infinite;
  z-index: 2;
}

.dtc-rd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--dtc-line);
  background: linear-gradient(180deg, var(--dtc-gold-soft), transparent);
  cursor: move;
  user-select: none;
}
.dtc-rd-hacts { display: flex; align-items: center; gap: 6px; }
.dtc-rd-brand { display: flex; align-items: center; gap: 11px; }
.dtc-rd-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
}
.dtc-rd-brand h2 {
  margin: 0;
  font-family: var(--dtc-font-serif);
  font-size: 16px;
  color: var(--dtc-ink);
  letter-spacing: 0.08em;
}
.dtc-rd-brand p { margin: 2px 0 0; font-size: 11.5px; color: var(--dtc-muted); }

.dtc-rd-close {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.dtc-rd-close:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-rd-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dtc-rd-preview {
  position: relative;
  padding: 16px 20px 14px;
  border-radius: 14px;
  background: var(--dtc-panel-bg);
  border: 1px solid var(--dtc-gold-line);
}
.dtc-rp-tag {
  position: absolute;
  top: 8px;
  right: 12px;
  font-size: 10px;
  font-family: var(--dtc-font-body);
  letter-spacing: 0.12em;
  color: var(--dtc-gold);
}
.dtc-rp-p { margin: 0 0 0.55em; color: var(--dtc-ink); }
.dtc-rp-p:last-child { margin-bottom: 0; }
.dtc-rp-q {
  font-family: var(--dtc-font-serif);
  font-weight: 600;
  color: var(--dtc-accent-ink);
  background: linear-gradient(180deg, transparent 58%, rgba(224, 148, 162, 0.2) 58%);
  border-radius: 3px;
}
.dtc-rp-em {
  font-family: var(--dtc-font-kai);
  color: #d2bfe8;
  background: rgba(168, 136, 208, 0.14);
  padding: 1px 4px;
  border-radius: 4px;
}
:root:not([data-dtc-dark="1"]) .dtc-rp-em {
  color: #624a7d;
  background: rgba(138, 110, 174, 0.09);
}

.dtc-rd-sec {
  padding: 14px 16px;
  border-radius: 13px;
  background: var(--dtc-card-bg);
  border: 1px solid var(--dtc-line);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dtc-rs-row {
  display: grid;
  grid-template-columns: 78px 1fr;
  align-items: center;
  gap: 12px;
}
.dtc-rs-lab { font-size: 12px; font-weight: 600; color: var(--dtc-gold); }
.dtc-rs-chips { display: flex; flex-wrap: wrap; gap: 7px; }
.dtc-rd-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms, background 150ms, color 150ms;
}
.dtc-rd-chip:hover { border-color: var(--dtc-gold-hi); color: var(--dtc-ink); }
.dtc-rd-chip.on {
  border-color: var(--dtc-accent);
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}

.dtc-rs-slider { display: flex; align-items: center; gap: 12px; }
.dtc-rs-slider input[type="range"] { flex: 1; accent-color: var(--dtc-accent); cursor: pointer; }
.dtc-rs-slider strong {
  min-width: 58px;
  text-align: right;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 12.5px;
  color: var(--dtc-gold-hi);
}

.dtc-rs-toggles { display: flex; flex-direction: column; gap: 10px; }
.dtc-rd-toggle {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
}
.dtc-rd-toggle input { margin-top: 3px; accent-color: var(--dtc-accent); }
.dtc-rd-toggle strong { display: block; font-size: 12.5px; color: var(--dtc-ink); }
.dtc-rd-toggle em { display: block; font-style: normal; font-size: 11px; color: var(--dtc-muted); margin-top: 1px; }

.dtc-rd-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  border-top: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
}
.dtc-rd-reset,
.dtc-rd-done {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 15px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-rd-reset {
  border: 1px solid var(--dtc-gold-line);
  background: transparent;
  color: var(--dtc-muted);
}
.dtc-rd-reset:hover { color: var(--dtc-ink); border-color: var(--dtc-gold-hi); }
.dtc-rd-done {
  border: 1px solid transparent;
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}
</style>

<template>
  <header id="dtc-sky-header" class="dtc-root dtc-crest-bar" aria-label="当前天时地候">
    <!-- 窄屏 (<960px) 左侧神龛抽屉唤起按钮 -->
    <button
      id="dtc-btn-narrow-shrine"
      type="button"
      class="dtc-narrow-shrine-btn"
      :class="{ on: narrowRailOpen }"
      title="展开/收起左侧人物光锥殿堂"
      @click="$emit('toggle-narrow-rail')"
    >
      <DtcIcon name="star" :size="13" />
      <span>人物</span>
    </button>

    <!-- 卷首天时星仪横楣（悬停自然垂落完整天时地候与在场名录浮笺） -->
    <div
      id="dtc-sky-wrap"
      class="dtc-crest-wrap"
      @mouseenter="skyPeekOpen = true"
      @mouseleave="skyPeekOpen = false"
    >
      <div id="dtc-sky-pill" class="dtc-crest-pill" :class="{ lit: skyPeekOpen }">
        <DtcIcon :name="skyIconName" :size="14" class="dtc-crest-orn" />
        <span v-if="dateText" class="dtc-ci">{{ dateText }}</span>
        <span v-if="timeText" class="dtc-ci accent">{{ timeText }}</span>
        <span v-if="weatherText" class="dtc-ci">{{ weatherText }}</span>
        <span v-if="placeText" class="dtc-ci strong">{{ placeText }}</span>
        <span class="dtc-ci muted">在场 {{ presentCount }} 人</span>
      </div>

      <Transition name="dtc-sky-drop">
        <aside v-if="skyPeekOpen && snapshot.world.length" id="dtc-sky-popover" class="dtc-sky-popover" aria-label="完整天时地候与在场名录">
          <div class="dtc-sp-head">
            <DtcIcon :name="skyIconName" :size="13" />
            <span>天时地候 · 全境星仪</span>
            <em v-if="timeText">{{ timeText }}</em>
          </div>
          <div class="dtc-sp-grid">
            <div
              v-for="w in snapshot.world"
              :key="w.label"
              class="dtc-sp-cell"
              :class="{ wide: w.value.length > 14 || w.label === '天气' }"
            >
              <span>{{ w.label }}</span>
              <strong>{{ w.value }}</strong>
            </div>
          </div>
          <div v-if="snapshot.present.length" class="dtc-sp-cast">
            <span class="dtc-sp-clab">此刻在场（点击切换画境角色）</span>
            <div class="dtc-sp-avatars">
              <button
                v-for="npc in snapshot.present"
                :key="npc.name"
                type="button"
                class="dtc-sp-chip"
                @click="$emit('select-actor', actorKey(npc.name, false)); skyPeekOpen = false"
              >
                <img v-if="npc.avatar" :src="npc.avatar" :alt="npc.name" />
                <em v-else>{{ npc.name.slice(0, 1) }}</em>
                <span>{{ npc.name }}</span>
              </button>
            </div>
          </div>
        </aside>
      </Transition>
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
        id="dtc-btn-focus-reading"
        type="button"
        class="dtc-crest-theme"
        :class="{ active: pureReading }"
        :title="pureReading ? '展开左侧角色殿堂' : '收起左栏进入专注阅读模式'"
        @click="$emit('toggle-pure-reading')"
      >
        <DtcIcon :name="pureReading ? 'layers' : 'eye'" :size="13" />
        <span>{{ pureReading ? '展栏' : '专注' }}</span>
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
import { computed, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import type { RegionAutoSwitchNotice, WorldSnapshot } from '../lib/v1-bridge';
import type { ThemePref } from '../lib/host-shell';
import { actorKey, worldField } from '../lib/theater-state';

const props = defineProps<{
  snapshot: WorldSnapshot;
  reviewPending: number;
  regionNotice: RegionAutoSwitchNotice | null;
  themePref: ThemePref;
  pureReading: boolean;
  narrowRailOpen?: boolean;
}>();

const skyPeekOpen = ref(false);

defineEmits<{
  (e: 'open-review'): void;
  (e: 'undo-region'): void;
  (e: 'dismiss-region'): void;
  (e: 'cycle-theme'): void;
  (e: 'toggle-pure-reading'): void;
  (e: 'toggle-narrow-rail'): void;
  (e: 'select-actor', key: string): void;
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

.dtc-narrow-shrine-btn {
  display: none;
  pointer-events: auto;
  flex: none;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-panel-bg);
  color: var(--dtc-gold-hi);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.dtc-narrow-shrine-btn.on {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}
@media (max-width: 959px) {
  .dtc-narrow-shrine-btn { display: inline-flex; }
}

.dtc-crest-wrap {
  position: relative;
  pointer-events: auto;
  max-width: 100%;
  min-width: 0;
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
  cursor: default;
  transition: border-color 180ms, box-shadow 180ms;
}
.dtc-crest-pill.lit {
  border-color: var(--dtc-gold-hi);
  box-shadow: var(--dtc-shadow-md);
}

.dtc-sky-popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  width: min(360px, calc(100vw - 440px));
  min-width: 280px;
  padding: 12px 14px;
  clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
  border: 1px solid rgba(244, 214, 184, 0.44);
  background: linear-gradient(155deg, rgba(28, 19, 39, 0.96), rgba(16, 11, 25, 0.95));
  -webkit-backdrop-filter: blur(22px) saturate(1.22);
  backdrop-filter: blur(22px) saturate(1.22);
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.54);
  display: flex;
  flex-direction: column;
  gap: 9px;
  z-index: 2560;
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-sky-popover {
  background: linear-gradient(155deg, rgba(255, 252, 250, 0.97), rgba(247, 236, 239, 0.96));
  border-color: rgba(196, 149, 110, 0.52);
  box-shadow: 0 18px 42px rgba(96, 40, 60, 0.18);
}
.dtc-sp-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: var(--dtc-font-serif);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-gold-hi);
  padding-bottom: 6px;
  border-bottom: 1px solid var(--dtc-line);
}
.dtc-sp-head em { margin-left: auto; font-style: normal; font-family: var(--dtc-font-num); color: var(--dtc-accent-ink); }
.dtc-sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.dtc-sp-cell {
  padding: 5px 8px;
  border-radius: 7px;
  background: var(--dtc-surface-2);
  border: 1px solid var(--dtc-line);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dtc-sp-cell.wide { grid-column: 1 / -1; }
.dtc-sp-cell span { font-size: 9.5px; color: var(--dtc-gold); }
.dtc-sp-cell strong { font-size: 11.5px; line-height: 1.5; color: var(--dtc-ink); font-weight: 600; }

.dtc-sp-cast { display: flex; flex-direction: column; gap: 5px; padding-top: 4px; border-top: 1px solid var(--dtc-line); }
.dtc-sp-clab { font-size: 10px; color: var(--dtc-muted); letter-spacing: 0.08em; }
.dtc-sp-avatars { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-sp-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px 2px 3px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  font-size: 11px;
  color: var(--dtc-ink);
  cursor: pointer;
  transition: border-color 140ms, background 140ms;
}
.dtc-sp-chip:hover {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
}
.dtc-sp-chip img,
.dtc-sp-chip em {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  object-fit: cover;
  object-position: center top;
  display: grid;
  place-items: center;
  font-style: normal;
  font-size: 10px;
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
}

.dtc-sky-drop-enter-active,
.dtc-sky-drop-leave-active { transition: opacity 160ms var(--dtc-ease), transform 160ms var(--dtc-ease); }
.dtc-sky-drop-enter-from,
.dtc-sky-drop-leave-to { opacity: 0; transform: translateY(-6px); }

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
.dtc-crest-theme.active {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}
.dtc-crest-theme:hover,
.dtc-crest-exit:hover {
  color: var(--dtc-accent-ink);
  border-color: var(--dtc-accent);
  transform: translateY(-1px);
}
</style>

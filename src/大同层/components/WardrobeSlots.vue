<template>
  <div id="dtc-deck-wardrobe-panel" class="dtc-wardrobe" aria-label="衣橱部位分组与织物图鉴">
    <div v-if="!allSlots.length" class="dtc-wd-empty">当前暂无穿着记录</div>

    <template v-else>
      <!-- 1. 霓裳完整度星轨与部位筛选匣 -->
      <div id="dtc-wardrobe-telemetry" class="dtc-wd-telemetry">
        <div class="dtc-wt-head">
          <span class="dtc-wt-title">
            <span class="dtc-wt-ico"><DtcIcon name="top" :size="12" /></span>
            <span>霓裳完整度</span>
          </span>
          <span class="dtc-wt-score">
            <strong>{{ counts.ok }}</strong> / {{ allSlots.length }} 完好
          </span>
        </div>

        <!-- 互动完整度晶条（每格对应一件织物，悬停可见名称与状态） -->
        <div class="dtc-wt-pips" aria-label="每件衣物完好状态分布">
          <button
            v-for="(s, idx) in allSlots"
            :key="'pip:' + idx"
            type="button"
            class="dtc-wt-pip"
            :class="[s.tone, { active: activeSlot?.item.name === s.item.name }]"
            :title="s.item.name + '（' + s.shortBadge + '）'"
            @click="jumpToSlot(s.item.name)"
          ></button>
        </div>

        <div class="dtc-wt-legend">
          <span class="ok"><i></i>完好 {{ counts.ok }}</span>
          <span v-if="counts.lav" class="lav"><i></i>微乱 {{ counts.lav }}</span>
          <span v-if="counts.warn + counts.bad" class="warn"><i></i>破损 {{ counts.warn + counts.bad }}</span>
          <span v-if="counts.off" class="off"><i></i>已脱 {{ counts.off }}</span>
        </div>

        <div class="dtc-part-filter" role="tablist" aria-label="按穿着部位筛选">
          <button
            v-for="chip in filterChips"
            :key="chip.key"
            type="button"
            role="tab"
            class="dtc-pf-chip"
            :class="[chip.tone, { on: activeFilter === chip.key }]"
            :aria-selected="activeFilter === chip.key"
            @click="selectFilter(chip.key)"
          >
            <span>{{ chip.label }}</span>
            <em>{{ chip.count }}</em>
          </button>
        </div>
      </div>

      <!-- 2. 切角 RPG 衣饰装备槽格网（滑览即显 · 点击锁定） -->
      <div
        id="dtc-wardrobe-slots"
        class="dtc-slot-grid"
        role="listbox"
        aria-label="衣饰装备槽位"
        @mouseleave="clearPreview"
      >
        <button
          v-for="(s, idx) in filteredSlots"
          :key="s.item.name + ':' + idx"
          type="button"
          role="option"
          class="dtc-slot-tile"
          :class="[s.tone, { active: idx === displayIdx, pinned: idx === safeSelectedIdx }]"
          :aria-selected="idx === safeSelectedIdx"
          @mouseenter="schedulePreview(idx)"
          @click="pinSlot(idx)"
        >
          <span class="dtc-slot-rail" aria-hidden="true"></span>
          <span class="dtc-slot-ico" aria-hidden="true">
            <DtcIcon :name="slotIconName(s.slotKind)" :size="15" />
          </span>
          <div class="dtc-slot-info">
            <div class="dtc-slot-meta">
              <span class="dtc-slot-part">{{ s.slotLabel }}</span>
              <span v-if="s.layer && s.layer !== '单层'" class="dtc-slot-layer">{{ s.layer }}</span>
            </div>
            <strong class="dtc-slot-name">{{ s.shortName }}</strong>
          </div>
          <span class="dtc-slot-badge" :class="s.tone">{{ s.shortBadge }}</span>
        </button>
      </div>

      <!-- 3. 巡游光束织物典藏赏析台 -->
      <Transition name="dtc-swap" mode="out-in">
        <section
          v-if="activeSlot"
          :key="activeSlot.item.name + ':' + activeSlot.item.part"
          id="dtc-garment-appraisal"
          class="dtc-garment-inspect"
          aria-label="当前选中织物鉴赏"
        >
          <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
          <span class="dtc-gi-corner tl" aria-hidden="true"></span>
          <span class="dtc-gi-corner br" aria-hidden="true"></span>

          <header class="dtc-gi-head">
            <span class="dtc-gi-medallion" :class="activeSlot.tone" aria-hidden="true">
              <DtcIcon :name="slotIconName(activeSlot.slotKind)" :size="18" />
            </span>
            <div class="dtc-gi-title-col">
              <strong>{{ activeSlot.item.name }}</strong>
              <span class="dtc-gi-sub">
                {{ activeSlot.item.part || activeSlot.slotLabel }}
                <template v-if="activeSlot.layer"> · {{ activeSlot.layer }}</template>
              </span>
            </div>
            <div class="dtc-gi-badges">
              <span v-if="isPreviewing" class="dtc-gi-badge preview">滑览中 · 点击锁定</span>
              <span class="dtc-gi-badge wear" :class="activeSlot.item.wear === '脱下' ? 'off' : 'on'">
                {{ activeSlot.item.wear || '穿着' }}
              </span>
              <span class="dtc-gi-badge" :class="activeSlot.tone">
                {{ activeSlot.item.dmg || '完好无缺' }}
              </span>
            </div>
          </header>

          <div v-if="activeSlot.extraStateNote" class="dtc-gi-state-note">
            <span class="dtc-gi-k">织物状态</span>
            <p>{{ activeSlot.extraStateNote }}</p>
          </div>

          <div v-if="activeSlot.item.detail" class="dtc-gi-detail-box">
            <span class="dtc-gi-k">织纹细描</span>
            <p class="dtc-gi-detail">{{ activeSlot.item.detail }}</p>
          </div>

          <div v-if="activeSlot.item.comment" class="dtc-gi-cmt">
            <span class="dtc-gi-cmt-tag">评</span>
            <span>「{{ activeSlot.item.comment }}」</span>
          </div>

          <p v-if="!activeSlot.item.detail && !activeSlot.item.comment && !activeSlot.extraStateNote" class="dtc-gi-empty">
            织物纹理整齐贴身，暂无额外细描。
          </p>
        </section>
      </Transition>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import { GROUP_ORDER, type SnapActor } from '../lib/v1-bridge';
import { classifyGarment, type GarmentSlotKind } from '../lib/dossier-actions';

const props = defineProps<{ actor: SnapActor }>();

const activeFilter = ref<string>('__all');
const selectedIdx = ref(0);
const previewIdx = ref<number | null>(null);
let previewTimer: ReturnType<typeof setTimeout> | null = null;

const allSlots = computed(() => props.actor.clothing.map(classifyGarment));
const counts = computed(() => {
  const c = { ok: 0, lav: 0, warn: 0, bad: 0, off: 0 };
  for (const s of allSlots.value) c[s.tone]++;
  return c;
});

const filterChips = computed(() => {
  const chips: Array<{ key: string; label: string; count: number; tone: string }> = [
    { key: '__all', label: '全部', count: allSlots.value.length, tone: 'all' },
  ];
  for (const g of GROUP_ORDER) {
    const n = allSlots.value.filter(s => s.tone !== 'off' && s.group === g).length;
    if (n > 0) chips.push({ key: g, label: g, count: n, tone: 'part' });
  }
  const offN = allSlots.value.filter(s => s.tone === 'off').length;
  if (offN > 0) chips.push({ key: '__off', label: '已脱下', count: offN, tone: 'off' });
  return chips;
});

const filteredSlots = computed(() => {
  if (activeFilter.value === '__all') return allSlots.value;
  if (activeFilter.value === '__off') return allSlots.value.filter(s => s.tone === 'off');
  return allSlots.value.filter(s => s.tone !== 'off' && s.group === activeFilter.value);
});

const safeSelectedIdx = computed(() => {
  if (!filteredSlots.value.length) return -1;
  return Math.max(0, Math.min(filteredSlots.value.length - 1, selectedIdx.value));
});
const displayIdx = computed(() => {
  if (previewIdx.value !== null && previewIdx.value >= 0 && previewIdx.value < filteredSlots.value.length) {
    return previewIdx.value;
  }
  return safeSelectedIdx.value;
});
const isPreviewing = computed(() => previewIdx.value !== null && previewIdx.value !== safeSelectedIdx.value);
const activeSlot = computed(() => (displayIdx.value >= 0 ? filteredSlots.value[displayIdx.value] : null));

function schedulePreview(idx: number) {
  if (previewTimer) clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    previewIdx.value = idx;
    previewTimer = null;
  }, 65);
}
function clearPreview() {
  if (previewTimer) { clearTimeout(previewTimer); previewTimer = null; }
  previewIdx.value = null;
}
function pinSlot(idx: number) {
  clearPreview();
  selectedIdx.value = idx;
}

function selectFilter(key: string) {
  clearPreview();
  activeFilter.value = key;
  selectedIdx.value = 0;
}

onBeforeUnmount(() => clearPreview());

function jumpToSlot(name: string) {
  activeFilter.value = '__all';
  const idx = allSlots.value.findIndex(s => s.item.name === name);
  if (idx >= 0) selectedIdx.value = idx;
}

function slotIconName(kind: GarmentSlotKind): DtcIconName {
  if (kind === 'acc') return 'diamond';
  return kind;
}

watch(
  () => props.actor.name,
  () => {
    activeFilter.value = '__all';
    selectedIdx.value = 0;
  },
);
</script>

<style scoped lang="scss">
.dtc-wardrobe { display: flex; flex-direction: column; gap: 10px; }
.dtc-wd-empty { text-align: center; font-size: 12px; color: var(--dtc-faint); padding: 20px 6px; }

/* 1. 霓裳完整度星轨匣 */
.dtc-wd-telemetry {
  padding: 9px 11px;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.dtc-wt-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dtc-wt-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--dtc-font-serif);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-gold-hi);
}
.dtc-wt-ico {
  width: 20px;
  height: 20px;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-wt-score {
  font-size: 10.5px;
  color: var(--dtc-muted);
  font-variant-numeric: tabular-nums;
}
.dtc-wt-score strong {
  font-family: var(--dtc-font-num);
  font-size: 13px;
  color: var(--dtc-mint);
}

.dtc-wt-pips { display: flex; gap: 4px; }
.dtc-wt-pip {
  flex: 1;
  height: 6px;
  padding: 0;
  border: none;
  border-radius: 2px;
  background: linear-gradient(90deg, #3fae86, #7ad8b4);
  cursor: pointer;
  opacity: 0.72;
  transition: opacity 150ms, transform 150ms;
}
.dtc-wt-pip:hover,
.dtc-wt-pip.active { opacity: 1; transform: scaleY(1.35); }
.dtc-wt-pip.lav { background: linear-gradient(90deg, #9874d8, #c7aef5); }
.dtc-wt-pip.warn { background: linear-gradient(90deg, #d89242, #f2c278); }
.dtc-wt-pip.bad { background: linear-gradient(90deg, #cf4c60, #ee8294); }
.dtc-wt-pip.off { background: var(--dtc-dot); }

.dtc-wt-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 10px;
  color: var(--dtc-muted);
}
.dtc-wt-legend span { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.dtc-wt-legend i { width: 6px; height: 6px; transform: rotate(45deg); background: currentColor; }
.dtc-wt-legend .ok { color: var(--dtc-mint); }
.dtc-wt-legend .lav { color: var(--dtc-lav); }
.dtc-wt-legend .warn { color: var(--dtc-amber); }
.dtc-wt-legend .off { color: var(--dtc-muted); }

.dtc-part-filter { display: flex; flex-wrap: wrap; gap: 5px; padding-top: 2px; border-top: 1px solid var(--dtc-line); }
.dtc-pf-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  clip-path: polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms, background 150ms, color 150ms;
}
.dtc-pf-chip em { font-style: normal; font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 9.5px; opacity: 0.85; }
.dtc-pf-chip.on {
  border-color: var(--dtc-gold-hi);
  background: linear-gradient(135deg, var(--dtc-accent-soft), rgba(214, 168, 130, 0.16));
  color: var(--dtc-gold-hi);
}
.dtc-pf-chip.off { border-style: dashed; }

/* 2. 切角 RPG 衣饰装备槽格网 */
.dtc-slot-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.dtc-slot-tile {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 8px 8px 10px;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms, transform 140ms, background 160ms;
}
.dtc-slot-tile::before {
  content: "";
  position: absolute;
  inset: 0;
  width: 240%;
  height: 240%;
  pointer-events: none;
  background-image: linear-gradient(-35deg, transparent 58%, var(--dtc-glare) 68%, transparent 78%);
  transform: translate(65%, 65%);
  transition: transform 620ms ease-in-out;
}
.dtc-slot-tile:hover::before { transform: translate(-65%, -65%); }
.dtc-slot-tile:hover { border-color: var(--dtc-gold-hi); transform: translateY(-1px); }
.dtc-slot-tile.active {
  border-color: var(--dtc-gold-hi);
  background: linear-gradient(135deg, var(--dtc-accent-soft), rgba(185, 146, 242, 0.16));
  box-shadow: inset 0 0 0 1px rgba(244, 214, 184, 0.24);
}
.dtc-slot-tile.off { opacity: 0.65; border-style: dashed; }

.dtc-slot-rail {
  position: absolute;
  left: 0;
  top: 7px;
  bottom: 7px;
  width: 2.5px;
  background: #6fd8b4;
}
.dtc-slot-tile.lav .dtc-slot-rail { background: #b992f2; }
.dtc-slot-tile.warn .dtc-slot-rail { background: #ebb980; }
.dtc-slot-tile.bad .dtc-slot-rail { background: #ee7d8d; }
.dtc-slot-tile.off .dtc-slot-rail { background: var(--dtc-faint); }

.dtc-slot-ico {
  flex: none;
  width: 28px;
  height: 28px;
  clip-path: polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
  transition: background 160ms, color 160ms;
}
.dtc-slot-tile.active .dtc-slot-ico {
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}

.dtc-slot-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1.5px; }
.dtc-slot-meta { display: flex; align-items: center; gap: 4px; font-size: 9px; color: var(--dtc-muted); }
.dtc-slot-part { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-slot-layer {
  flex: none;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 8.5px;
}
.dtc-slot-name { font-family: var(--dtc-font-serif); font-size: 11.5px; font-weight: 600; color: var(--dtc-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.dtc-slot-badge {
  flex: none;
  font-size: 9px;
  font-weight: 700;
  padding: 1.5px 5px;
  border-radius: 4px;
  background: var(--dtc-mint-soft);
  color: var(--dtc-mint);
}
.dtc-slot-badge.lav { background: var(--dtc-lav-soft); color: var(--dtc-lav); }
.dtc-slot-badge.warn { background: var(--dtc-amber-soft); color: var(--dtc-amber); }
.dtc-slot-badge.bad { background: var(--dtc-danger-soft); color: var(--dtc-danger); }
.dtc-slot-badge.off { background: var(--dtc-dot); color: var(--dtc-muted); }

/* 3. 织物典藏赏析台 */
.dtc-garment-inspect {
  position: relative;
  border-radius: 12px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-elev);
  box-shadow: var(--dtc-shadow-sm);
  padding: 12px 13px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dtc-gi-corner { position: absolute; width: 9px; height: 9px; pointer-events: none; opacity: 0.55; }
.dtc-gi-corner.tl { top: 6px; left: 6px; border-top: 1.2px solid var(--dtc-gold-hi); border-left: 1.2px solid var(--dtc-gold-hi); }
.dtc-gi-corner.br { right: 6px; bottom: 6px; border-right: 1.2px solid var(--dtc-gold-hi); border-bottom: 1.2px solid var(--dtc-gold-hi); }

.dtc-beam-ring {
  position: absolute;
  inset: -1px;
  border-radius: 12px;
  padding: 1.3px;
  overflow: hidden;
  pointer-events: none;
  mask-image: linear-gradient(#fff 0 0), linear-gradient(#fff 0 0);
  mask-clip: content-box, border-box;
  mask-composite: exclude;
  -webkit-mask-composite: xor;
}
.dtc-beam-light {
  position: absolute;
  width: 88px;
  height: 88px;
  offset-path: rect(0 auto auto 0 round 12px);
  background: linear-gradient(to left, var(--dtc-beam-from), var(--dtc-beam-mid), transparent);
  animation: dtcBeamOrbit 6s linear infinite;
}
@media (prefers-reduced-motion: reduce) { .dtc-beam-light { animation: none; opacity: 0.35; } }

.dtc-gi-head {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--dtc-line);
}
.dtc-gi-medallion {
  flex: none;
  width: 34px;
  height: 34px;
  clip-path: polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px);
  background: linear-gradient(135deg, rgba(214, 168, 130, 0.28), rgba(229, 122, 149, 0.22));
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-gi-medallion.lav { background: linear-gradient(135deg, rgba(185, 146, 242, 0.34), rgba(229, 122, 149, 0.22)); }
.dtc-gi-medallion.bad { background: linear-gradient(135deg, rgba(238, 125, 141, 0.34), rgba(214, 168, 130, 0.18)); }
.dtc-gi-title-col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dtc-gi-title-col strong { font-family: var(--dtc-font-serif); font-size: 13.5px; color: var(--dtc-ink); }
.dtc-gi-sub { font-size: 10.5px; color: var(--dtc-gold); }

.dtc-gi-badges { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; flex: none; }
.dtc-gi-badge {
  font-size: 9.5px;
  font-weight: 700;
  padding: 1.5px 7px;
  border-radius: 999px;
  white-space: nowrap;
  background: var(--dtc-mint-soft);
  color: var(--dtc-mint);
}
.dtc-gi-badge.wear.on { background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }
.dtc-gi-badge.wear.off, .dtc-gi-badge.off { background: var(--dtc-dot); color: var(--dtc-muted); }
.dtc-gi-badge.lav { background: var(--dtc-lav-soft); color: var(--dtc-lav); }
.dtc-gi-badge.warn { background: var(--dtc-amber-soft); color: var(--dtc-amber); }
.dtc-gi-badge.bad { background: var(--dtc-danger-soft); color: var(--dtc-danger); }
.dtc-gi-badge.preview { background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); border: 1px solid var(--dtc-gold-line); }

.dtc-gi-k {
  display: block;
  font-family: var(--dtc-font-serif);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-gold);
  margin-bottom: 3px;
}
.dtc-gi-state-note {
  padding: 6px 9px;
  border-radius: 8px;
  background: var(--dtc-gold-soft);
  border-left: 2px solid var(--dtc-gold-hi);
}
.dtc-gi-state-note p { margin: 0; font-size: 11.5px; line-height: 1.54; color: var(--dtc-ink); }

.dtc-gi-detail-box { display: flex; flex-direction: column; }
.dtc-gi-detail { margin: 0; font-size: 12px; line-height: 1.7; color: var(--dtc-ink-2); max-height: 132px; overflow-y: auto; }
.dtc-gi-empty { margin: 0; font-size: 11.5px; color: var(--dtc-faint); }

.dtc-gi-cmt {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--dtc-accent-soft);
  border: 1px solid rgba(229, 122, 149, 0.22);
  font-family: var(--dtc-font-kai);
  font-size: 12px;
  line-height: 1.62;
  color: var(--dtc-accent-ink);
}
.dtc-gi-cmt-tag {
  flex: none;
  font-family: var(--dtc-font-serif);
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(229, 122, 149, 0.24);
  margin-top: 1px;
}

.dtc-swap-enter-active,
.dtc-swap-leave-active { transition: opacity 150ms var(--dtc-ease), transform 150ms var(--dtc-ease); }
.dtc-swap-enter-from { opacity: 0; transform: translateY(4px); }
.dtc-swap-leave-to { opacity: 0; transform: translateY(-3px); }
</style>

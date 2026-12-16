<template>
  <div :id="mode === 'bag' ? 'dtc-deck-bag-panel' : 'dtc-deck-skills-panel'" class="dtc-vault" :aria-label="mode === 'bag' ? '随身行囊与资产' : '技艺修为与隐秘密录'">
    <!-- 模式 A：随身行囊与财帛金库 -->
    <template v-if="mode === 'bag'">
      <div v-if="actor.currencies.length" id="dtc-bag-treasury" class="dtc-curr-row">
        <div v-for="cur in actor.currencies" :key="cur.label" class="dtc-curr-plaque">
          <span class="dtc-curr-socket" aria-hidden="true"><DtcIcon name="coin" :size="15" /></span>
          <div class="dtc-curr-meta">
            <span class="dtc-curr-k">{{ cur.label }}</span>
            <strong class="dtc-curr-v">{{ cur.value }}</strong>
          </div>
        </div>
      </div>

      <div v-if="!actor.items.length && !actor.currencies.length" class="dtc-vt-empty">行囊空空如也</div>

      <template v-if="actor.items.length">
        <div class="dtc-sec-head">
          <span><DtcIcon name="bag" :size="12" /> 随身珍宝匣</span>
          <em>{{ actor.items.length }} 件珍藏</em>
        </div>

        <div id="dtc-bag-grid" class="dtc-bag-grid" role="listbox" aria-label="随身行囊珍宝格" @mouseleave="clearItemPreview">
          <button
            v-for="(it, idx) in enrichedItems"
            :key="it.raw.name + ':' + idx"
            type="button"
            role="option"
            class="dtc-bag-slot"
            :class="['tone-' + it.cat.tone, { active: idx === displayItemIdx, pinned: idx === safeItemIdx }]"
            :aria-selected="idx === safeItemIdx"
            :title="it.raw.name + '（' + it.cat.label + '）'"
            @mouseenter="scheduleItemPreview(idx)"
            @click="pinItem(idx)"
          >
            <span class="dtc-bag-aura" aria-hidden="true"></span>
            <span class="dtc-bag-socket" aria-hidden="true">
              <DtcIcon :name="it.icon" :size="18" />
            </span>
            <span class="dtc-bag-name">{{ it.raw.name }}</span>
            <em v-if="it.raw.count" class="dtc-bag-qty">×{{ it.raw.count }}</em>
          </button>
        </div>

        <Transition name="dtc-swap" mode="out-in">
          <section
            v-if="activeItemDetail"
            :key="activeItemDetail.name + ':' + safeItemIdx"
            id="dtc-bag-appraisal"
            class="dtc-vault-inspect"
            aria-label="当前选中器物鉴赏"
          >
            <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
            <span class="dtc-vi-corner tl" aria-hidden="true"></span>
            <span class="dtc-vi-corner br" aria-hidden="true"></span>

            <header class="dtc-vi-head">
              <span class="dtc-vi-medallion" :class="'tone-' + activeItemDetail.cat.tone" aria-hidden="true">
                <DtcIcon :name="activeItemDetail.icon" :size="18" />
              </span>
              <div class="dtc-vi-title-col">
                <strong>{{ activeItemDetail.name }}</strong>
                <span class="dtc-vi-cat">{{ activeItemDetail.cat.label }}<template v-if="isPreviewingItem"> · 滑览预览中</template></span>
              </div>
              <em v-if="activeItemDetail.count" class="dtc-vi-qty">×{{ activeItemDetail.count }}</em>
            </header>

            <div v-if="activeItemDetail.desc" class="dtc-vi-block">
              <span class="dtc-vi-k">器物志</span>
              <p class="dtc-vi-desc">{{ activeItemDetail.desc }}</p>
            </div>

            <div v-if="activeItemDetail.effect" class="dtc-vi-eff">
              <span class="dtc-vi-k">器韵效用</span>
              <p>{{ activeItemDetail.effect }}</p>
            </div>

            <div v-if="activeItemDetail.comment" class="dtc-vi-cmt">
              <span class="dtc-cmt-badge">评</span>
              <span>「{{ activeItemDetail.comment }}」</span>
            </div>

            <p v-if="activeItemDetail.rest" class="dtc-vi-extra">{{ activeItemDetail.rest }}</p>
          </section>
        </Transition>
      </template>
    </template>

    <!-- 模式 B：秘法星纹典籍、秘境刻痕与火漆密匣 -->
    <template v-else>
      <div v-if="!actor.skills.length && !actor.counts.length && !actor.extra.length" class="dtc-vt-empty">
        暂无技艺或隐秘记录
      </div>

      <template v-if="actor.skills.length">
        <div class="dtc-sec-head">
          <span><DtcIcon name="skills" :size="12" /> 秘法星纹典籍</span>
          <em>{{ actor.skills.length }} 项技艺</em>
        </div>

        <div id="dtc-skill-grid" class="dtc-skill-grid" role="listbox" aria-label="技艺星纹印章" @mouseleave="clearSkillPreview">
          <button
            v-for="(sk, idx) in enrichedSkills"
            :key="sk.raw.name + ':' + idx"
            type="button"
            role="option"
            class="dtc-skill-crest"
            :class="['tone-' + sk.cat.tone, { active: idx === displaySkillIdx, pinned: idx === safeSkillIdx }]"
            :aria-selected="idx === safeSkillIdx"
            @mouseenter="scheduleSkillPreview(idx)"
            @click="pinSkill(idx)"
          >
            <span class="dtc-sk-socket" aria-hidden="true">
              <DtcIcon :name="sk.icon" :size="14" />
            </span>
            <div class="dtc-sk-body">
              <div class="dtc-sk-top">
                <span class="dtc-sk-name">{{ sk.raw.name }}</span>
                <em v-if="sk.raw.level" class="dtc-sk-lv">Lv.{{ sk.raw.level }}</em>
              </div>
              <div class="dtc-sk-pips" aria-hidden="true">
                <i v-for="n in 5" :key="n" :class="{ on: sk.pips >= n }"></i>
              </div>
            </div>
          </button>
        </div>

        <Transition name="dtc-swap" mode="out-in">
          <section
            v-if="activeSkillDetail"
            :key="activeSkillDetail.name + ':' + safeSkillIdx"
            id="dtc-skill-appraisal"
            class="dtc-vault-inspect"
            aria-label="当前选中技艺典籍"
          >
            <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
            <span class="dtc-vi-corner tl" aria-hidden="true"></span>
            <span class="dtc-vi-corner br" aria-hidden="true"></span>

            <header class="dtc-vi-head">
              <span class="dtc-vi-medallion skill" :class="'tone-' + activeSkillDetail.cat.tone" aria-hidden="true">
                <DtcIcon :name="activeSkillDetail.icon" :size="18" />
              </span>
              <div class="dtc-vi-title-col">
                <strong>{{ activeSkillDetail.name }}</strong>
                <span class="dtc-vi-cat">{{ activeSkillDetail.cat.label }}<template v-if="isPreviewingSkill"> · 滑览预览中</template></span>
              </div>
              <em v-if="activeSkillDetail.level" class="dtc-vi-qty skill">Lv.{{ activeSkillDetail.level }}</em>
            </header>

            <div v-if="activeSkillDetail.desc" class="dtc-vi-block">
              <span class="dtc-vi-k">法诀简介</span>
              <p class="dtc-vi-desc">{{ activeSkillDetail.desc }}</p>
            </div>

            <div v-if="activeSkillDetail.effect" class="dtc-vi-eff">
              <span class="dtc-vi-k">实战效用</span>
              <p>{{ activeSkillDetail.effect }}</p>
            </div>

            <div v-if="activeSkillDetail.comment" class="dtc-vi-cmt">
              <span class="dtc-cmt-badge">评</span>
              <span>「{{ activeSkillDetail.comment }}」</span>
            </div>

            <p v-if="activeSkillDetail.rest" class="dtc-vi-extra">{{ activeSkillDetail.rest }}</p>
          </section>
        </Transition>
      </template>

      <!-- 秘境刻痕 -->
      <div v-if="actor.counts.length" class="dtc-section">
        <div class="dtc-sec-head">
          <span><DtcIcon name="diamond" :size="12" /> 秘境刻痕</span>
          <em>{{ actor.counts.length }} 项印记</em>
        </div>
        <div class="dtc-milestone-grid">
          <div v-for="cnt in actor.counts" :key="cnt.label" class="dtc-ms-gauge" :class="{ lit: cnt.value > 0 }">
            <div class="dtc-mg-top">
              <span>{{ cnt.label }}</span>
              <strong>{{ cnt.value }}</strong>
            </div>
            <div class="dtc-mg-pips" aria-hidden="true">
              <i v-for="n in 5" :key="n" :class="{ on: cnt.value >= n }"></i>
            </div>
          </div>
        </div>
      </div>

      <!-- 火漆密匣 -->
      <div v-if="actor.extra.length" class="dtc-seal-box" :class="{ open: secretUnsealed }">
        <button type="button" class="dtc-sb-trigger" :aria-expanded="secretUnsealed" @click="secretUnsealed = !secretUnsealed">
          <span class="dtc-wax-seal" aria-hidden="true"><DtcIcon name="seal" :size="15" /></span>
          <div class="dtc-sb-meta">
            <strong>隐秘密匣 · 扩展隐藏变量</strong>
            <span>收录 {{ actor.extra.length }} 条 · {{ secretUnsealed ? '点击重新缄封' : '点击启封窥视' }}</span>
          </div>
          <DtcIcon :name="secretUnsealed ? 'chevron-up' : 'chevron-down'" :size="14" class="dtc-sb-arrow" />
        </button>

        <div v-if="secretUnsealed" class="dtc-sb-body">
          <div v-for="ex in actor.extra" :key="ex.label" class="dtc-secret-slip">
            <div class="dtc-ss-top">
              <DtcIcon name="diamond" :size="10" />
              <span>{{ ex.label }}</span>
            </div>
            <p class="dtc-ss-val">{{ ex.value }}</p>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import type { SnapActor, SnapItem, SnapSkill } from '../lib/v1-bridge';
import {
  classifyItemEmblem,
  classifySkillEmblem,
  itemCategoryMeta,
  parseSkillLevelPips,
  skillCategoryMeta,
  splitCommentFromExtra,
} from '../lib/dossier-actions';

const props = defineProps<{
  actor: SnapActor;
  mode: 'bag' | 'skills';
}>();

const selectedItemIdx = ref(0);
const previewItemIdx = ref<number | null>(null);
const selectedSkillIdx = ref(0);
const previewSkillIdx = ref<number | null>(null);
const secretUnsealed = ref(false);
let itemTimer: ReturnType<typeof setTimeout> | null = null;
let skillTimer: ReturnType<typeof setTimeout> | null = null;

const safeItemIdx = computed(() => (!props.actor.items.length ? -1 : Math.max(0, Math.min(props.actor.items.length - 1, selectedItemIdx.value))));
const safeSkillIdx = computed(() => (!props.actor.skills.length ? -1 : Math.max(0, Math.min(props.actor.skills.length - 1, selectedSkillIdx.value))));

const displayItemIdx = computed(() =>
  previewItemIdx.value !== null && previewItemIdx.value >= 0 && previewItemIdx.value < props.actor.items.length
    ? previewItemIdx.value
    : safeItemIdx.value,
);
const displaySkillIdx = computed(() =>
  previewSkillIdx.value !== null && previewSkillIdx.value >= 0 && previewSkillIdx.value < props.actor.skills.length
    ? previewSkillIdx.value
    : safeSkillIdx.value,
);
const isPreviewingItem = computed(() => previewItemIdx.value !== null && previewItemIdx.value !== safeItemIdx.value);
const isPreviewingSkill = computed(() => previewSkillIdx.value !== null && previewSkillIdx.value !== safeSkillIdx.value);

function scheduleItemPreview(idx: number) {
  if (itemTimer) clearTimeout(itemTimer);
  itemTimer = setTimeout(() => { previewItemIdx.value = idx; itemTimer = null; }, 65);
}
function clearItemPreview() {
  if (itemTimer) { clearTimeout(itemTimer); itemTimer = null; }
  previewItemIdx.value = null;
}
function pinItem(idx: number) { clearItemPreview(); selectedItemIdx.value = idx; }

function scheduleSkillPreview(idx: number) {
  if (skillTimer) clearTimeout(skillTimer);
  skillTimer = setTimeout(() => { previewSkillIdx.value = idx; skillTimer = null; }, 65);
}
function clearSkillPreview() {
  if (skillTimer) { clearTimeout(skillTimer); skillTimer = null; }
  previewSkillIdx.value = null;
}
function pinSkill(idx: number) { clearSkillPreview(); selectedSkillIdx.value = idx; }

onBeforeUnmount(() => { clearItemPreview(); clearSkillPreview(); });

function itemIcon(it: SnapItem): DtcIconName {
  const k = classifyItemEmblem(it);
  if (k === 'jewelry') return 'diamond';
  if (k === 'artifact') return 'star';
  return k;
}

function skillIcon(sk: SnapSkill): DtcIconName {
  const k = classifySkillEmblem(sk);
  if (k === 'charm') return 'heart';
  if (k === 'spark') return 'star';
  return k;
}

const enrichedItems = computed(() =>
  props.actor.items.map(raw => {
    const kind = classifyItemEmblem(raw);
    return { raw, icon: itemIcon(raw), cat: itemCategoryMeta(kind) };
  }),
);

const enrichedSkills = computed(() =>
  props.actor.skills.map(raw => {
    const kind = classifySkillEmblem(raw);
    return { raw, icon: skillIcon(raw), cat: skillCategoryMeta(kind), pips: parseSkillLevelPips(raw.level) };
  }),
);

const activeItemDetail = computed(() => {
  if (displayItemIdx.value < 0) return null;
  const entry = enrichedItems.value[displayItemIdx.value];
  const { comment, rest } = splitCommentFromExtra(entry.raw.extra);
  return {
    name: entry.raw.name,
    count: entry.raw.count,
    desc: entry.raw.desc,
    effect: entry.raw.effect,
    icon: entry.icon,
    cat: entry.cat,
    comment,
    rest,
  };
});

const activeSkillDetail = computed(() => {
  if (displaySkillIdx.value < 0) return null;
  const entry = enrichedSkills.value[displaySkillIdx.value];
  const { comment, rest } = splitCommentFromExtra(entry.raw.extra);
  return {
    name: entry.raw.name,
    level: entry.raw.level,
    desc: entry.raw.desc,
    effect: entry.raw.effect,
    icon: entry.icon,
    cat: entry.cat,
    comment,
    rest,
  };
});

watch(
  () => props.actor.name,
  () => {
    selectedItemIdx.value = 0;
    selectedSkillIdx.value = 0;
    secretUnsealed.value = false;
  },
);
</script>

<style scoped lang="scss">
.dtc-vault { display: flex; flex-direction: column; gap: 10px; }
.dtc-vt-empty { text-align: center; font-size: 12px; color: var(--dtc-faint); padding: 20px 6px; }

/* 财帛鎏金印匣 */
.dtc-curr-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 7px; }
.dtc-curr-plaque {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  border: 1px solid rgba(244, 214, 184, 0.42);
  background: linear-gradient(135deg, rgba(214, 168, 130, 0.22), rgba(32, 23, 44, 0.72));
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-curr-plaque {
  background: linear-gradient(135deg, rgba(196, 149, 110, 0.18), rgba(255, 250, 246, 0.94));
}
.dtc-curr-socket {
  flex: none;
  width: 28px;
  height: 28px;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  background: linear-gradient(135deg, rgba(244, 214, 184, 0.30), rgba(214, 168, 130, 0.16));
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-curr-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dtc-curr-k { font-size: 10px; color: var(--dtc-muted); }
.dtc-curr-v { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 15px; font-weight: 700; color: var(--dtc-gold-hi); line-height: 1.2; }

.dtc-section { display: flex; flex-direction: column; gap: 7px; }
.dtc-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-gold-hi);
}
.dtc-sec-head span { display: inline-flex; align-items: center; gap: 5px; }
.dtc-sec-head em { font-style: normal; font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 10px; color: var(--dtc-muted); }

/* RPG 珍宝遗物格网 */
.dtc-bag-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
.dtc-bag-slot {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 76px;
  padding: 10px 6px 8px;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  cursor: pointer;
  transition: border-color 160ms, transform 140ms, background 160ms;
}
.dtc-bag-aura {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(circle at 50% 34%, rgba(214, 168, 130, 0.18), transparent 68%);
  opacity: 0.7;
}
.dtc-bag-slot.tone-rose .dtc-bag-aura { background: radial-gradient(circle at 50% 34%, rgba(229, 122, 149, 0.22), transparent 68%); }
.dtc-bag-slot.tone-amethyst .dtc-bag-aura { background: radial-gradient(circle at 50% 34%, rgba(185, 146, 242, 0.22), transparent 68%); }
.dtc-bag-slot.tone-mint .dtc-bag-aura { background: radial-gradient(circle at 50% 34%, rgba(111, 216, 180, 0.20), transparent 68%); }
.dtc-bag-slot.tone-sky .dtc-bag-aura { background: radial-gradient(circle at 50% 34%, rgba(142, 188, 226, 0.20), transparent 68%); }

.dtc-bag-slot:hover { border-color: var(--dtc-gold-hi); transform: translateY(-1.5px); }
.dtc-bag-slot.active {
  border-color: var(--dtc-gold-hi);
  background: linear-gradient(155deg, var(--dtc-accent-soft), rgba(185, 146, 242, 0.18));
  box-shadow: inset 0 0 0 1px rgba(244, 214, 184, 0.28);
}

.dtc-bag-socket {
  position: relative;
  z-index: 1;
  width: 34px;
  height: 34px;
  clip-path: polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px);
  background: rgba(16, 11, 24, 0.56);
  border: 1px solid var(--dtc-gold-line);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-bag-socket { background: rgba(255, 250, 246, 0.85); }
.dtc-bag-slot.active .dtc-bag-socket {
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  border-color: transparent;
  color: #fff;
}
.dtc-bag-name {
  position: relative;
  z-index: 1;
  font-family: var(--dtc-font-serif);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--dtc-ink);
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dtc-bag-qty {
  position: absolute;
  top: 4px;
  right: 5px;
  z-index: 2;
  font-style: normal;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 9px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(90deg, var(--dtc-accent), var(--dtc-accent-2));
  padding: 1px 5px;
  border-radius: 3px;
}

/* 秘法星纹典籍卡 */
.dtc-skill-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.dtc-skill-crest {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 9px;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  cursor: pointer;
  text-align: left;
  transition: border-color 150ms, transform 140ms, background 150ms;
}
.dtc-skill-crest:hover { border-color: var(--dtc-gold-hi); transform: translateY(-1px); }
.dtc-skill-crest.active {
  border-color: var(--dtc-gold-hi);
  background: linear-gradient(135deg, var(--dtc-lav-soft), var(--dtc-accent-soft));
  box-shadow: inset 0 0 0 1px rgba(244, 214, 184, 0.22);
}

.dtc-sk-socket {
  flex: none;
  width: 28px;
  height: 28px;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  background: var(--dtc-lav-soft);
  color: var(--dtc-lav);
  display: grid;
  place-items: center;
}
.dtc-skill-crest.tone-rose .dtc-sk-socket { background: var(--dtc-accent-soft); color: var(--dtc-accent); }
.dtc-skill-crest.tone-gold .dtc-sk-socket { background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); }
.dtc-skill-crest.tone-mint .dtc-sk-socket { background: var(--dtc-mint-soft); color: var(--dtc-mint); }
.dtc-skill-crest.tone-sky .dtc-sk-socket { background: var(--dtc-sky-soft); color: var(--dtc-sky); }
.dtc-skill-crest.active .dtc-sk-socket {
  background: linear-gradient(135deg, var(--dtc-accent-2), var(--dtc-accent));
  color: #fff;
}

.dtc-sk-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.dtc-sk-top { display: flex; align-items: center; gap: 5px; }
.dtc-sk-name { flex: 1; min-width: 0; font-family: var(--dtc-font-serif); font-size: 11.5px; font-weight: 600; color: var(--dtc-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-sk-lv {
  flex: none;
  font-style: normal;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--dtc-gold-hi);
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--dtc-gold-soft);
}
.dtc-sk-pips { display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; }
.dtc-sk-pips i { height: 3.5px; border-radius: 2px; background: var(--dtc-dot); }
.dtc-sk-pips i.on { background: linear-gradient(90deg, var(--dtc-accent-2), var(--dtc-gold-hi)); }

/* 鉴赏/解构台（Border Beam） */
.dtc-vault-inspect {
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
.dtc-vi-corner { position: absolute; width: 9px; height: 9px; pointer-events: none; opacity: 0.55; }
.dtc-vi-corner.tl { top: 6px; left: 6px; border-top: 1.2px solid var(--dtc-gold-hi); border-left: 1.2px solid var(--dtc-gold-hi); }
.dtc-vi-corner.br { right: 6px; bottom: 6px; border-right: 1.2px solid var(--dtc-gold-hi); border-bottom: 1.2px solid var(--dtc-gold-hi); }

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

.dtc-vi-head {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--dtc-line);
}
.dtc-vi-medallion {
  flex: none;
  width: 34px;
  height: 34px;
  clip-path: polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px);
  background: linear-gradient(135deg, rgba(214, 168, 130, 0.30), rgba(229, 122, 149, 0.22));
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-vi-medallion.skill {
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  background: linear-gradient(135deg, rgba(185, 146, 242, 0.34), rgba(229, 122, 149, 0.24));
}
.dtc-vi-title-col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dtc-vi-title-col strong { font-family: var(--dtc-font-serif); font-size: 13.5px; color: var(--dtc-ink); }
.dtc-vi-cat { font-size: 10px; color: var(--dtc-gold); letter-spacing: 0.08em; }
.dtc-vi-qty {
  flex: none;
  font-style: normal;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  padding: 2px 8px;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--dtc-accent), var(--dtc-gold));
}
.dtc-vi-qty.skill { background: linear-gradient(90deg, var(--dtc-accent-2), var(--dtc-accent)); }

.dtc-vi-k {
  display: block;
  font-family: var(--dtc-font-serif);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-gold);
  margin-bottom: 3px;
}
.dtc-vi-block { display: flex; flex-direction: column; }
.dtc-vi-desc { margin: 0; font-size: 12px; line-height: 1.68; color: var(--dtc-ink-2); }
.dtc-vi-eff {
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--dtc-lav-soft);
  border-left: 2px solid var(--dtc-lav);
}
.dtc-vi-eff p { margin: 0; font-size: 11.5px; line-height: 1.58; color: var(--dtc-ink); }

.dtc-vi-cmt {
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
.dtc-cmt-badge { flex: none; font-family: var(--dtc-font-serif); font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; background: rgba(229, 122, 149, 0.24); margin-top: 1px; }
.dtc-vi-extra { margin: 0; font-size: 11px; color: var(--dtc-muted); }

/* 秘境刻痕 */
.dtc-milestone-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.dtc-ms-gauge {
  padding: 8px 10px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dtc-ms-gauge.lit { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-mg-top { display: flex; align-items: baseline; justify-content: space-between; font-size: 10.5px; color: var(--dtc-muted); }
.dtc-mg-top strong { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 14px; color: var(--dtc-accent-ink); }
.dtc-mg-pips { display: flex; gap: 5px; }
.dtc-mg-pips i { flex: 1; height: 4px; border-radius: 2px; background: var(--dtc-dot); }
.dtc-mg-pips i.on { background: linear-gradient(90deg, var(--dtc-accent), var(--dtc-accent-2)); box-shadow: 0 0 7px rgba(229, 122, 149, 0.55); }

/* 火漆密匣 */
.dtc-seal-box {
  border-radius: 12px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  overflow: hidden;
}
.dtc-sb-trigger { width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 11px; border: none; background: transparent; text-align: left; cursor: pointer; }
.dtc-wax-seal {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 28%, #f28ba2, #8c2842 74%, #5a1628);
  border: 1px solid rgba(244, 214, 184, 0.42);
  color: #fceee9;
  display: grid;
  place-items: center;
  box-shadow: 0 3px 12px rgba(140, 40, 66, 0.44);
  transition: transform 240ms var(--dtc-ease);
}
.dtc-seal-box.open .dtc-wax-seal { transform: rotate(45deg) scale(0.94); }
.dtc-sb-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.dtc-sb-meta strong { font-family: var(--dtc-font-serif); font-size: 12px; color: var(--dtc-accent-ink); }
.dtc-sb-meta span { font-size: 10.5px; color: var(--dtc-muted); }
.dtc-sb-arrow { color: var(--dtc-gold-hi); }

.dtc-sb-body { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 6px; border-top: 1px dashed var(--dtc-line); }
.dtc-secret-slip {
  padding: 7px 10px;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  background: var(--dtc-surface-2);
  border: 1px solid var(--dtc-line);
}
.dtc-ss-top { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; color: var(--dtc-gold-hi); margin-bottom: 3px; }
.dtc-ss-val { margin: 0; font-size: 11.5px; line-height: 1.58; color: var(--dtc-ink-2); }

.dtc-swap-enter-active,
.dtc-swap-leave-active { transition: opacity 150ms var(--dtc-ease), transform 150ms var(--dtc-ease); }
.dtc-swap-enter-from { opacity: 0; transform: translateY(4px); }
.dtc-swap-leave-to { opacity: 0; transform: translateY(-3px); }
</style>

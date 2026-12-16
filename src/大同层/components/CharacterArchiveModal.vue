<template>
  <div
    id="dtc-modal-archive"
    class="dtc-arch-mask"
    role="dialog"
    aria-modal="true"
    :aria-label="actor.name + ' 人物典藏全览'"
    @pointerdown.self="$emit('close')"
  >
    <div class="dtc-arch-dialog">
      <div class="dtc-arch-shine" aria-hidden="true"></div>

      <!-- 顶栏 -->
      <header class="dtc-arch-head">
        <div class="dtc-ah-title-grp">
          <span class="dtc-ah-crest"><DtcIcon name="star" :size="15" /></span>
          <div>
            <h2 class="dtc-ah-name">{{ actor.name }} · 人物典藏档案</h2>
            <p class="dtc-ah-sub">{{ headerSub }}</p>
          </div>
        </div>

        <nav class="dtc-arch-tabs" role="tablist" aria-label="典藏档案分区">
          <button
            v-for="t in archiveTabs"
            :key="t.id"
            :id="'dtc-arch-tab-' + t.id"
            type="button"
            role="tab"
            class="dtc-atab"
            :class="{ on: tab === t.id }"
            :aria-selected="tab === t.id"
            @click="tab = t.id"
          >
            <DtcIcon :name="t.icon" :size="13" />
            <span>{{ t.label }}</span>
          </button>
        </nav>

        <button id="dtc-arch-close" type="button" class="dtc-arch-close" aria-label="关闭典藏档案" @click="$emit('close')">
          <DtcIcon name="close" :size="16" />
        </button>
      </header>

      <!-- 主体双栏 -->
      <div class="dtc-arch-body">
        <!-- 左侧：大画幅切角光锥收藏卡 + 实时总览 -->
        <aside class="dtc-arch-left">
          <div
            id="dtc-arch-portrait"
            class="dtc-arch-cone"
            :class="{ clickable: !!portraitUrl }"
            title="点击查看高清原图"
            @click="portraitUrl && $emit('open-lightbox', portraitUrl)"
          >
            <img v-if="portraitUrl" :src="portraitUrl" :alt="actor.name" />
            <div v-else class="dtc-arch-mono">{{ (actor.name || '此').slice(0, 1) }}</div>
            <svg class="dtc-arch-cone-svg" viewBox="0 0 220 310" preserveAspectRatio="none" aria-hidden="true">
              <polygon points="16,1 219,1 219,294 204,309 1,309 1,16" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.88" />
              <polygon points="20,6 214,6 214,290 200,304 6,304 6,20" fill="none" stroke="currentColor" stroke-width="0.6" opacity="0.45" />
            </svg>
            <span class="dtc-arch-presence" :class="isUser ? 'user' : actor.present ? 'here' : 'away'">
              <i></i>{{ isUser ? '主角' : actor.present ? '此刻在场' : '暂离此地' }}
            </span>
          </div>

          <div v-if="titleInfo.primary" class="dtc-arch-titles">
            <span class="dtc-at-badge">
              <DtcIcon name="crown" :size="11" />
              <span>{{ titleInfo.primary }}</span>
            </span>
            <span v-for="t in titleInfo.extras" :key="t" class="dtc-at-sub">{{ t }}</span>
          </div>

          <div v-if="moodCrystals.length" class="dtc-arch-moods">
            <span
              v-for="m in moodCrystals"
              :key="m.full"
              class="dtc-am-chip"
              :class="'tone-' + m.tone"
              :title="m.full"
            >
              {{ m.core }}
            </span>
          </div>

          <div v-if="!isUser && actor.metrics.length" class="dtc-arch-metrics">
            <div v-for="m in actor.metrics" :key="m.key" class="dtc-am-bar">
              <span class="dtc-amb-k">{{ m.label }}</span>
              <span class="dtc-amb-tr"><i :style="{ width: m.value + '%', background: metricGem(m.cls).grad }"></i></span>
              <strong class="dtc-amb-v">{{ m.value }}</strong>
            </div>
          </div>

          <div v-if="actor.currencies.length" class="dtc-arch-curr">
            <div v-for="c in actor.currencies" :key="c.label" class="dtc-ac-row">
              <DtcIcon name="coin" :size="14" />
              <span>{{ c.label }}</span>
              <strong>{{ c.value }}</strong>
            </div>
          </div>

          <div v-if="actor.headline.length" class="dtc-arch-kv">
            <div v-for="h in actor.headline" :key="h.label" class="dtc-akv-row">
              <span>{{ h.label }}</span>
              <strong>{{ h.value }}</strong>
            </div>
          </div>
        </aside>

        <!-- 右侧：宽屏全量变量展厅 -->
        <section class="dtc-arch-right">
          <!-- 分区 1：全量属性与心体 -->
          <div v-if="tab === 'overview'" class="dtc-arch-pane">
            <div v-if="actor.attrs.length" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="star" :size="13" />
                <span>全量属性维度（共 {{ actor.attrs.length }} 项）</span>
              </div>
              <div class="dtc-arch-attr-grid">
                <div v-for="a in actor.attrs" :key="a.name" class="dtc-aag-cell">
                  <div class="dtc-aag-top">
                    <span>{{ a.name }}</span>
                    <em class="dtc-aag-roman">{{ evaluateAxisStage(a.value, 'attr').roman }}</em>
                    <strong>{{ a.value }}</strong>
                  </div>
                  <div class="dtc-aag-bar"><i :style="{ width: a.pct + '%', background: attrGemGrad(a.name) }"></i></div>
                </div>
              </div>
            </div>

            <div v-if="actor.status.length" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="status" :size="13" />
                <span>当前状态印记（{{ actor.status.length }} 项）</span>
              </div>
              <div class="dtc-arch-status-grid">
                <article v-for="st in actor.status" :key="st.name" class="dtc-ast-card">
                  <div class="dtc-ast-top">
                    <strong>{{ st.name }}</strong>
                    <span>{{ st.duration || '长期' }}</span>
                  </div>
                  <p v-if="st.effect">{{ st.effect }}</p>
                  <em v-if="st.source">来源：{{ st.source }}</em>
                </article>
              </div>
            </div>

            <div v-if="actor.fields.length" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="body" :size="13" />
                <span>心声、姿态与容貌档案</span>
              </div>
              <div class="dtc-arch-field-grid">
                <article v-for="f in actor.fields" :key="f.label" class="dtc-af-card" :class="{ kai: f.label === '内心想法' || f.label === '本能渴望' }">
                  <header>{{ f.label }}</header>
                  <p>{{ f.value }}</p>
                </article>
              </div>
            </div>

            <div v-if="actor.extra.length" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="spark" :size="13" />
                <span>隐藏与扩展变量（{{ actor.extra.length }} 项）</span>
              </div>
              <div class="dtc-arch-field-grid">
                <article v-for="ex in actor.extra" :key="ex.label" class="dtc-af-card">
                  <header>{{ ex.label }}</header>
                  <p>{{ ex.value }}</p>
                </article>
              </div>
            </div>
          </div>

          <!-- 分区 2：衣橱典藏 -->
          <div v-else-if="tab === 'wardrobe'" class="dtc-arch-pane">
            <WardrobeSlots :actor="actor" />
          </div>

          <!-- 分区 3：行囊与技艺密录 -->
          <div v-else-if="tab === 'vault'" class="dtc-arch-pane dtc-arch-split">
            <VaultInventory :actor="actor" mode="bag" />
            <VaultInventory :actor="actor" mode="skills" />
          </div>

          <!-- 分区 4：角色本地画廊 -->
          <div v-else class="dtc-arch-pane">
            <div v-if="!galleryItems.length" class="dtc-arch-empty">
              当前角色暂无额外本地画廊立绘，可在「本地图库」中添加多张立绘自动归档展示。
            </div>
            <div v-else class="dtc-arch-gallery">
              <button
                v-for="(g, gi) in galleryItems"
                :key="g.fileName + ':' + gi"
                type="button"
                class="dtc-ag-card"
                @click="$emit('open-lightbox', g.thumbUrl || g.fullRef)"
              >
                <img v-if="g.thumbUrl" :src="g.thumbUrl" :alt="g.fileName" loading="lazy" />
                <span v-else class="dtc-ag-wait">缩略图载入中</span>
                <span class="dtc-ag-cap">{{ g.fileName }}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import WardrobeSlots from './WardrobeSlots.vue';
import VaultInventory from './VaultInventory.vue';
import { getLocalGalleryPage, type LocalGalleryPageItem, type SnapActor } from '../lib/v1-bridge';
import {
  attrGemGrad,
  evaluateAxisStage,
  METRIC_GEM_MAP,
  parseIdentityTitles,
  parseMoodCrystals,
  type GemMeta,
} from '../lib/dossier-actions';

type ArchiveTab = 'overview' | 'wardrobe' | 'vault' | 'gallery';

const props = defineProps<{
  actor: SnapActor;
  isUser: boolean;
  portraitUrl: string;
  initialTab?: ArchiveTab;
}>();

defineEmits<{
  (e: 'close'): void;
  (e: 'open-lightbox', url: string): void;
}>();

const tab = ref<ArchiveTab>(props.initialTab || 'overview');

const archiveTabs: Array<{ id: ArchiveTab; label: string; icon: DtcIconName }> = [
  { id: 'overview', label: '全量档案', icon: 'star' },
  { id: 'wardrobe', label: '衣橱典藏', icon: 'top' },
  { id: 'vault', label: '行囊技艺', icon: 'bag' },
  { id: 'gallery', label: '角色画廊', icon: 'gallery' },
];

const headerSub = computed(() =>
  props.actor.headline.map(h => `${h.label}：${h.value}`).join(' · ') || '全量状态与变量典藏总览',
);

const titleInfo = computed(() => {
  const idRow = props.actor.headline.find(h => h.label === '身份');
  return parseIdentityTitles(idRow?.value || '');
});

const moodCrystals = computed(() => parseMoodCrystals(props.actor.moodTags));

const galleryItems = computed<LocalGalleryPageItem[]>(() => {
  try {
    const key = props.isUser ? 'user' : `npc:${props.actor.name}`;
    return getLocalGalleryPage(key, 0, 24).items;
  } catch {
    return [];
  }
});

function metricGem(cls: string): GemMeta {
  return METRIC_GEM_MAP[cls] || METRIC_GEM_MAP.heart;
}
</script>

<style scoped lang="scss">
.dtc-arch-mask {
  position: fixed;
  inset: 0;
  z-index: 2580;
  background: rgba(8, 5, 14, 0.72);
  -webkit-backdrop-filter: blur(14px);
  backdrop-filter: blur(14px);
  display: grid;
  place-items: center;
  padding: 20px;
}

.dtc-arch-dialog {
  position: relative;
  width: min(960px, 94vw);
  height: min(760px, 88dvh);
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: dtcModalIn 260ms var(--dtc-ease) both;
}

.dtc-arch-shine {
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1.5px;
  pointer-events: none;
  background: var(--dtc-shine-grad);
  background-size: 300% 300%;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask-composite: xor;
  animation: dtcShinePan 10s linear infinite;
  z-index: 5;
}

.dtc-arch-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
}

.dtc-ah-title-grp {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.dtc-ah-crest {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-ah-name {
  margin: 0;
  font-family: var(--dtc-font-serif);
  font-size: 16.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-ink);
}
.dtc-ah-sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--dtc-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 340px;
}

.dtc-arch-tabs {
  display: flex;
  gap: 6px;
  padding: 3px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
}
.dtc-atab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 13px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--dtc-muted);
  font-family: var(--dtc-font-serif);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 180ms, color 180ms;
}
.dtc-atab.on {
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}

.dtc-arch-close {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.dtc-arch-close:hover {
  border-color: var(--dtc-accent);
  color: var(--dtc-ink);
}

.dtc-arch-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
}
@media (max-width: 780px) {
  .dtc-arch-body { grid-template-columns: 1fr; overflow-y: auto; }
}

.dtc-arch-left {
  padding: 18px 16px;
  border-right: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dtc-arch-cone {
  position: relative;
  width: 100%;
  aspect-ratio: 220 / 304;
  clip-path: polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px);
  background: var(--dtc-surface-3);
  overflow: hidden;
}
.dtc-arch-cone.clickable { cursor: zoom-in; }
.dtc-arch-cone img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
  display: block;
}
.dtc-arch-cone::before {
  content: "";
  position: absolute;
  inset: 0;
  width: 250%;
  height: 250%;
  pointer-events: none;
  z-index: 3;
  background-image: linear-gradient(-35deg, transparent 58%, var(--dtc-glare) 68%, transparent 78%);
  transform: translate(60%, 60%);
  transition: transform 680ms ease-in-out;
}
.dtc-arch-cone:hover::before { transform: translate(-60%, -60%); }
.dtc-arch-cone-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--dtc-gold-hi);
  pointer-events: none;
  z-index: 4;
}
.dtc-arch-mono {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  font-family: var(--dtc-font-serif);
  font-size: 64px;
  color: var(--dtc-gold);
  opacity: 0.35;
}
.dtc-arch-presence {
  position: absolute;
  left: 10px;
  top: 10px;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(14, 10, 20, 0.72);
  border: 1px solid rgba(232, 195, 160, 0.42);
  color: #f9efec;
  font-size: 10px;
}
.dtc-arch-presence i { width: 5px; height: 5px; border-radius: 50%; background: #a899aa; }
.dtc-arch-presence.here i { background: #6fd8b4; box-shadow: 0 0 8px #6fd8b4; }
.dtc-arch-presence.user i { background: #f29bb2; }

.dtc-arch-titles { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-at-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 6px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 11px;
  font-weight: 700;
}
.dtc-at-sub {
  padding: 3px 7px;
  border-radius: 6px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-muted);
  font-size: 10.5px;
}

.dtc-arch-moods { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-am-chip {
  font-size: 10.5px;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--dtc-accent-soft);
  border-left: 2px solid var(--dtc-accent);
  color: var(--dtc-accent-ink);
}
.dtc-am-chip.tone-mint { background: rgba(98, 206, 166, 0.14); border-left-color: #62cea6; color: #7be2bc; }
.dtc-am-chip.tone-lav { background: rgba(185, 146, 242, 0.14); border-left-color: #b992f2; color: #d6beff; }
.dtc-am-chip.tone-amber { background: rgba(240, 184, 114, 0.14); border-left-color: #f0b872; color: #f6cf94; }
.dtc-am-chip.tone-sky { background: rgba(142, 188, 226, 0.14); border-left-color: #8ebce2; color: #b5d6f2; }
.dtc-aag-roman {
  margin-left: auto;
  margin-right: 6px;
  font-style: normal;
  font-family: var(--dtc-font-serif);
  font-size: 10px;
  font-weight: 700;
  color: var(--dtc-gold);
}

.dtc-arch-metrics { display: flex; flex-direction: column; gap: 6px; }
.dtc-am-bar { display: flex; align-items: center; gap: 7px; font-size: 11px; }
.dtc-amb-k { width: 28px; color: var(--dtc-ink-2); }
.dtc-amb-tr { flex: 1; height: 5px; border-radius: 999px; background: var(--dtc-dot); overflow: hidden; }
.dtc-amb-tr i { display: block; height: 100%; border-radius: 999px; }
.dtc-amb-v { width: 24px; text-align: right; font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; color: var(--dtc-accent-ink); }

.dtc-arch-curr { display: flex; flex-direction: column; gap: 5px; }
.dtc-ac-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 11.5px;
}
.dtc-ac-row strong { margin-left: auto; font-family: var(--dtc-font-num); color: var(--dtc-ink); }

.dtc-arch-kv { display: flex; flex-direction: column; gap: 5px; }
.dtc-akv-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--dtc-card-bg);
  border: 1px solid var(--dtc-line);
}
.dtc-akv-row span { color: var(--dtc-muted); flex: none; }
.dtc-akv-row strong { color: var(--dtc-ink); text-align: right; }

.dtc-arch-right {
  padding: 18px 20px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--dtc-gold-line) transparent;
}
.dtc-arch-pane { display: flex; flex-direction: column; gap: 16px; }
.dtc-arch-split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
@media (max-width: 720px) { .dtc-arch-split { grid-template-columns: 1fr; } }

.dtc-arch-sec { display: flex; flex-direction: column; gap: 9px; }
.dtc-as-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-family: var(--dtc-font-serif);
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--dtc-gold-hi);
  padding-bottom: 6px;
  border-bottom: 1px solid var(--dtc-gold-line);
}

.dtc-arch-attr-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.dtc-aag-cell {
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
}
.dtc-aag-top { display: flex; justify-content: space-between; font-size: 11.5px; margin-bottom: 5px; }
.dtc-aag-top strong { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; color: var(--dtc-accent-ink); }
.dtc-aag-bar { height: 4.5px; border-radius: 999px; background: var(--dtc-dot); overflow: hidden; }
.dtc-aag-bar i { display: block; height: 100%; border-radius: 999px; }

.dtc-arch-status-grid,
.dtc-arch-field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}
.dtc-ast-card,
.dtc-af-card {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
}
.dtc-ast-top { display: flex; justify-content: space-between; margin-bottom: 5px; font-size: 12.5px; }
.dtc-ast-top span { font-size: 11px; color: var(--dtc-accent-ink); }
.dtc-ast-card p, .dtc-af-card p { margin: 0; font-size: 12.5px; line-height: 1.68; color: var(--dtc-ink-2); }
.dtc-ast-card em { display: block; margin-top: 4px; font-style: normal; font-size: 11px; color: var(--dtc-muted); }
.dtc-af-card header { font-family: var(--dtc-font-serif); font-size: 11.5px; font-weight: 700; color: var(--dtc-gold-hi); margin-bottom: 5px; letter-spacing: 0.08em; }
.dtc-af-card.kai p { font-family: var(--dtc-font-kai); font-size: 13px; color: var(--dtc-ink); }

.dtc-arch-gallery {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.dtc-ag-card {
  position: relative;
  aspect-ratio: 3 / 4;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  padding: 0;
  cursor: zoom-in;
}
.dtc-ag-card img { width: 100%; height: 100%; object-fit: cover; object-position: center top; display: block; }
.dtc-ag-wait { font-size: 11px; color: var(--dtc-muted); }
.dtc-ag-cap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 18px 8px 6px;
  background: linear-gradient(transparent, rgba(10, 6, 16, 0.85));
  color: #f6ece8;
  font-size: 10.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dtc-arch-empty {
  text-align: center;
  padding: 40px 16px;
  color: var(--dtc-muted);
  font-size: 13px;
}

@keyframes dtcModalIn {
  from { opacity: 0; transform: scale(0.97) translateY(8px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  .dtc-arch-dialog, .dtc-arch-shine { animation: none !important; }
}
</style>

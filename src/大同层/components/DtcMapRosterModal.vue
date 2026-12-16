<template>
  <div
    id="dtc-modal-map"
    class="dtc-root dtc-mp-mask"
    role="dialog"
    aria-modal="true"
    aria-label="云海名册与舆图总览"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-mp-dialog" :style="dialogStyle">
      <div class="dtc-mp-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <!-- 顶栏 -->
      <header class="dtc-mp-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-mp-brand">
          <span class="dtc-mp-crest"><DtcIcon name="map" :size="15" /></span>
          <div>
            <h2>云海名册 · 九域舆图</h2>
            <p>此刻身处：{{ currentRegionName || '未知大区' }} · {{ currentPlaceName || '未知地点' }}</p>
          </div>
        </div>

        <nav class="dtc-mp-views" role="tablist" aria-label="名册与舆图切换">
          <button
            id="dtc-mp-view-roster"
            type="button"
            role="tab"
            class="dtc-mp-vbtn"
            :class="{ on: viewMode === 'roster' }"
            :aria-selected="viewMode === 'roster'"
            @click="viewMode = 'roster'"
          >
            <DtcIcon name="scroll" :size="13" />
            <span>九域名册</span>
          </button>
          <button
            id="dtc-mp-view-atlas"
            type="button"
            role="tab"
            class="dtc-mp-vbtn"
            :class="{ on: viewMode === 'atlas' }"
            :aria-selected="viewMode === 'atlas'"
            @click="viewMode = 'atlas'"
          >
            <DtcIcon name="globe" :size="13" />
            <span>星图舆览</span>
          </button>
        </nav>

        <div class="dtc-mp-hacts">
          <button type="button" class="dtc-mp-close" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-mp-close" type="button" class="dtc-mp-close" aria-label="关闭云海名册" @click="$emit('close')">
            <DtcIcon name="close" :size="17" />
          </button>
        </div>
      </header>

      <!-- 视图 A：九域名册（默认） -->
      <div v-if="viewMode === 'roster'" class="dtc-mp-roster">
        <!-- 左侧九大区目录 -->
        <aside class="dtc-mp-regions" role="tablist" aria-label="九大区域分类">
          <button
            type="button"
            role="tab"
            class="dtc-rg-btn"
            :class="{ on: selectedRegionId === 'all' }"
            @click="selectedRegionId = 'all'"
          >
            <span class="dtc-rg-dot all"></span>
            <span class="dtc-rg-name">全部九域</span>
            <em>{{ allNodes.length }}</em>
          </button>
          <button
            v-for="rg in regions"
            :key="rg.id"
            type="button"
            role="tab"
            class="dtc-rg-btn"
            :class="{ on: selectedRegionId === rg.id, here: isCurrentRegion(rg) }"
            @click="selectedRegionId = rg.id"
          >
            <span class="dtc-rg-dot" :style="{ background: rg.color }"></span>
            <span class="dtc-rg-name">{{ rg.name }}</span>
            <em>{{ regionNodeCount(rg.id) }}</em>
          </button>
        </aside>

        <!-- 右侧地点卡片列 -->
        <section class="dtc-mp-main">
          <div class="dtc-mp-bar">
            <div class="dtc-mp-search-wrap">
              <DtcIcon name="search" :size="13" />
              <input v-model.trim="query" type="search" class="dtc-mp-search" placeholder="搜索地点名称、别名或所属大区…" />
            </div>
            <span v-if="activeRegionObj" class="dtc-mp-rdesc">{{ activeRegionObj.desc }}</span>
          </div>

          <div class="dtc-mp-cards">
            <article
              v-for="node in filteredNodes"
              :key="node.id"
              class="dtc-loc-card"
              :class="{ here: isCurrentPlace(node), lit: isWbEnabled(node.wb) }"
            >
              <div class="dtc-lc-head">
                <span class="dtc-lc-dot" :style="{ background: regionColor(node.rg) }"></span>
                <strong>{{ node.full }}</strong>
                <span v-if="isCurrentPlace(node)" class="dtc-lc-here">此刻所在</span>
                <span v-else class="dtc-lc-rg">{{ regionName(node.rg) }}</span>
              </div>
              <p v-if="node.alt" class="dtc-lc-alt">{{ node.alt }}</p>
              <div class="dtc-lc-foot">
                <button
                  v-if="node.wb && bookName"
                  type="button"
                  class="dtc-lc-btn"
                  :class="{ on: isWbEnabled(node.wb) }"
                  :disabled="busy"
                  @click="togglePlaceWb(node)"
                >
                  <DtcIcon name="scroll" :size="11" />
                  <span>{{ isWbEnabled(node.wb) ? '绿灯已开' : '开启绿灯' }}</span>
                </button>
                <button type="button" class="dtc-lc-btn primary" @click="sendTravelDraft(node)">
                  <DtcIcon name="chevron-right" :size="11" />
                  <span>写入前往草稿</span>
                </button>
              </div>
            </article>
          </div>
        </section>
      </div>

      <!-- 视图 B：交互星图舆览（基于 map-geo 真实坐标） -->
      <section v-else class="dtc-mp-atlas">
        <svg class="dtc-atlas-svg" viewBox="0 0 3600 1950" role="img" aria-label="云海九域星图">
          <defs>
            <radialGradient id="dtcAtlasBg" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stop-color="#2a1d3a" />
              <stop offset="100%" stop-color="#0f0a16" />
            </radialGradient>
          </defs>
          <rect x="0" y="0" width="3600" height="1950" fill="url(#dtcAtlasBg)" />
          <circle cx="1800" cy="975" r="820" fill="none" stroke="rgba(214,168,130,0.16)" stroke-width="4" stroke-dasharray="18 22" />
          <circle cx="1800" cy="975" r="540" fill="none" stroke="rgba(185,146,242,0.14)" stroke-width="3" />

          <!-- 九大区星域节点 -->
          <g
            v-for="rg in regions"
            :key="'rg:' + rg.id"
            class="dtc-atlas-region"
            @click="selectedRegionId = rg.id; viewMode = 'roster'"
          >
            <circle :cx="rg.cx" :cy="rg.cy" r="145" :fill="rg.color" fill-opacity="0.16" :stroke="rg.color" stroke-width="4" stroke-opacity="0.72" />
            <circle v-if="isCurrentRegion(rg)" :cx="rg.cx" :cy="rg.cy" r="172" fill="none" stroke="#f4d6b8" stroke-width="6" stroke-dasharray="14 14" />
            <text :x="rg.cx" :y="rg.cy - 12" text-anchor="middle" class="dtc-ar-name">{{ rg.name }}</text>
            <text :x="rg.cx" :y="rg.cy + 42" text-anchor="middle" class="dtc-ar-cnt">{{ regionNodeCount(rg.id) }} 处地点</text>
          </g>
        </svg>
        <p class="dtc-atlas-hint">点击任意大区星域，即可直入该区名册查阅全部地点与绿灯状态。</p>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import {
  allRegionGeo,
  appendToInputDraft,
  clearEntryCache,
  mapNodes,
  resolveActiveBoundWorldbook,
  safeGetWorldbook,
  safeUpdateWorldbookWith,
  undoInputDraft,
  type MapNode,
  type MapRegionGeo,
  type WorldSnapshot,
} from '../lib/v1-bridge';
import { worldField } from '../lib/theater-state';
import { pushDtcNotice } from '../lib/notice-bus';

const props = defineProps<{ snapshot: WorldSnapshot }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 520,
  minH: 400,
});

const viewMode = ref<'roster' | 'atlas'>('roster');
const selectedRegionId = ref<string>('all');
const query = ref('');
const busy = ref(false);
const bookName = ref<string | null>(null);
const enabledWbSet = ref<Set<string>>(new Set());

const regions = computed<MapRegionGeo[]>(() => {
  try { return allRegionGeo(); } catch { return []; }
});
const allNodes = computed<MapNode[]>(() => {
  try { return mapNodes(); } catch { return []; }
});

const currentRegionName = computed(() => worldField(props.snapshot, '所处区域'));
const currentPlaceName = computed(() => worldField(props.snapshot, '具体位置'));

const activeRegionObj = computed(() => regions.value.find(r => r.id === selectedRegionId.value) || null);

function isCurrentRegion(rg: MapRegionGeo): boolean {
  const cur = currentRegionName.value;
  return !!cur && (cur.includes(rg.name) || rg.name.includes(cur));
}
function isCurrentPlace(n: MapNode): boolean {
  const cur = currentPlaceName.value;
  return !!cur && (cur.includes(n.full) || n.full.includes(cur) || (!!n.short && cur.includes(n.short)));
}
function regionName(id: string): string {
  return regions.value.find(r => r.id === id)?.name || id;
}
function regionColor(id: string): string {
  return regions.value.find(r => r.id === id)?.color || '#d6a882';
}
function regionNodeCount(id: string): number {
  return allNodes.value.filter(n => n.rg === id).length;
}
function isWbEnabled(wb?: string): boolean {
  return !!wb && enabledWbSet.value.has(wb);
}

const filteredNodes = computed(() => {
  const q = query.value.toLowerCase();
  const list = allNodes.value.filter(n => {
    if (selectedRegionId.value !== 'all' && n.rg !== selectedRegionId.value) return false;
    if (q && !`${n.full} ${n.short} ${n.alt || ''} ${regionName(n.rg)}`.toLowerCase().includes(q)) return false;
    return true;
  });
  return list.sort((a, b) => {
    const ah = isCurrentPlace(a) ? 1 : 0;
    const bh = isCurrentPlace(b) ? 1 : 0;
    if (ah !== bh) return bh - ah;
    const ae = isWbEnabled(a.wb) ? 1 : 0;
    const be = isWbEnabled(b.wb) ? 1 : 0;
    if (ae !== be) return be - ae;
    return a.full.localeCompare(b.full, 'zh-Hans-CN');
  });
});

async function refreshWbState() {
  bookName.value = resolveActiveBoundWorldbook();
  if (!bookName.value) return;
  try {
    const list = await safeGetWorldbook(bookName.value);
    const set = new Set<string>();
    if (Array.isArray(list)) {
      for (const e of list) if (e.enabled && e.name) set.add(String(e.name));
    }
    enabledWbSet.value = set;
  } catch { /* ignore */ }
}

async function togglePlaceWb(node: MapNode) {
  if (!bookName.value || !node.wb) return;
  const targetWb = node.wb;
  const want = !enabledWbSet.value.has(targetWb);
  busy.value = true;
  try {
    await safeUpdateWorldbookWith(bookName.value, entries => {
      const hit = entries.find(e => e.name === targetWb);
      if (hit) hit.enabled = want;
      return entries;
    });
    clearEntryCache();
    await refreshWbState();
    pushDtcNotice({ kind: 'success', message: `地点「${node.full}」绿灯已${want ? '开启' : '关闭'}` });
  } finally {
    busy.value = false;
  }
}

function sendTravelDraft(node: MapNode) {
  const rg = regionName(node.rg);
  const text = `前往${rg}的「${node.full}」。`;
  const res = appendToInputDraft(text);
  if (res.ok) {
    pushDtcNotice({
      kind: 'success',
      message: `已写入前往「${node.full}」到输入框`,
      undoLabel: '撤回',
      onUndo: () => { undoInputDraft(); },
    });
    emit('close');
  } else {
    pushDtcNotice({ kind: 'warn', message: res.message || '未能写入酒馆输入框' });
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}

onMounted(() => {
  const curRg = regions.value.find(r => isCurrentRegion(r));
  if (curRg) selectedRegionId.value = curRg.id;
  void refreshWbState();
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.addEventListener('keydown', onKeyDown);
});
onBeforeUnmount(() => {
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped lang="scss">
.dtc-mp-mask {
  position: fixed; inset: 0; z-index: 2630;
  background: rgba(8, 5, 14, 0.74);
  -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
  display: grid; place-items: center; padding: 18px;
}
.dtc-mp-dialog {
  position: relative; width: min(920px, 95vw); height: min(86dvh, 760px);
  border-radius: 16px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-panel-bg); box-shadow: var(--dtc-shadow-lg);
  display: flex; flex-direction: column; overflow: hidden;
}
.dtc-mp-shine { position: absolute; top: 0; left: 0; right: 0; height: 2px; background: var(--dtc-signature); pointer-events: none; }

.dtc-mp-head {
  flex: none; display: flex; align-items: center; gap: 14px;
  padding: 13px 18px; border-bottom: 1px solid var(--dtc-gold-line); background: var(--dtc-card-bg);
  cursor: move; user-select: none;
}
.dtc-mp-hacts { margin-left: auto; display: flex; align-items: center; gap: 6px; }
.dtc-mp-brand { display: flex; align-items: center; gap: 10px; }
.dtc-mp-crest {
  width: 34px; height: 34px;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff;
  display: grid; place-items: center;
}
.dtc-mp-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; color: var(--dtc-ink); }
.dtc-mp-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-gold); }

.dtc-mp-views { margin-left: auto; display: flex; gap: 6px; }
.dtc-mp-vbtn {
  display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2);
  color: var(--dtc-muted); font-family: var(--dtc-font-serif); font-size: 12px; font-weight: 600; cursor: pointer;
}
.dtc-mp-vbtn.on { border-color: var(--dtc-gold-hi); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-mp-close {
  width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2); color: var(--dtc-ink); display: grid; place-items: center; cursor: pointer;
}

.dtc-mp-roster { flex: 1; min-height: 0; display: flex; overflow: hidden; }
.dtc-mp-regions {
  flex: none; width: 176px; padding: 10px 8px;
  border-right: 1px solid var(--dtc-gold-line); background: var(--dtc-surface);
  overflow-y: auto; display: flex; flex-direction: column; gap: 5px;
}
.dtc-rg-btn {
  display: flex; align-items: center; gap: 7px; padding: 7px 9px;
  border-radius: 8px; border: 1px solid transparent; background: transparent;
  color: var(--dtc-ink-2); font-size: 12px; font-family: var(--dtc-font-serif); cursor: pointer; text-align: left;
}
.dtc-rg-btn:hover { background: var(--dtc-surface-2); }
.dtc-rg-btn.on { border-color: var(--dtc-gold-hi); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); font-weight: 700; }
.dtc-rg-btn.here .dtc-rg-name::after { content: " · 今"; font-size: 10px; color: var(--dtc-mint); }
.dtc-rg-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.dtc-rg-dot.all { background: var(--dtc-signature); }
.dtc-rg-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-rg-btn em { font-style: normal; font-family: var(--dtc-font-num); font-size: 10.5px; color: var(--dtc-muted); }

.dtc-mp-main { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 12px 14px; gap: 10px; overflow: hidden; }
.dtc-mp-bar { flex: none; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dtc-mp-search-wrap {
  display: flex; align-items: center; gap: 7px; padding: 0 10px; height: 32px; width: 240px;
  border-radius: 8px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2); color: var(--dtc-muted);
}
.dtc-mp-search { flex: 1; border: none; background: transparent; outline: none; color: var(--dtc-ink); font-size: 12px; }
.dtc-mp-rdesc { flex: 1; font-family: var(--dtc-font-kai); font-size: 12px; color: var(--dtc-muted); }

.dtc-mp-cards { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(225px, 1fr)); gap: 8px; align-content: start; padding-right: 4px; }
.dtc-loc-card {
  padding: 10px 11px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-card-elev);
  display: flex; flex-direction: column; gap: 6px;
}
.dtc-loc-card.here { border-color: var(--dtc-mint); box-shadow: inset 0 0 0 1px rgba(111, 216, 180, 0.3); }
.dtc-lc-head { display: flex; align-items: center; gap: 6px; }
.dtc-lc-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.dtc-lc-head strong { flex: 1; min-width: 0; font-family: var(--dtc-font-serif); font-size: 12.5px; color: var(--dtc-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-lc-here { font-size: 9.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; background: var(--dtc-mint-soft); color: var(--dtc-mint); }
.dtc-lc-rg { font-size: 9.5px; color: var(--dtc-muted); }
.dtc-lc-alt { margin: 0; font-size: 11px; color: var(--dtc-muted); line-height: 1.45; }
.dtc-lc-foot { display: flex; gap: 6px; margin-top: auto; padding-top: 4px; }
.dtc-lc-btn {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  height: 26px; padding: 0 7px; border-radius: 6px;
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2);
  color: var(--dtc-ink-2); font-size: 10.5px; font-weight: 600; cursor: pointer;
}
.dtc-lc-btn.on { border-color: var(--dtc-mint); background: var(--dtc-mint-soft); color: var(--dtc-mint); }
.dtc-lc-btn.primary { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-mp-atlas { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 14px 18px; gap: 8px; }
.dtc-atlas-svg { width: 100%; max-height: 100%; border-radius: 12px; border: 1px solid var(--dtc-gold-line); }
.dtc-atlas-region { cursor: pointer; }
.dtc-atlas-region:hover circle { fill-opacity: 0.30; }
.dtc-ar-name { fill: #fbf2ee; font-family: var(--dtc-font-serif); font-size: 56px; font-weight: 700; }
.dtc-ar-cnt { fill: #e8c3a0; font-family: var(--dtc-font-num); font-size: 36px; }
.dtc-atlas-hint { margin: 0; font-size: 11.5px; color: var(--dtc-muted); }
</style>

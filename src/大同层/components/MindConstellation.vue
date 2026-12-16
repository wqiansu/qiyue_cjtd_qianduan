<template>
  <div id="dtc-deck-body-panel" class="dtc-mind" aria-label="身姿心体星轨检视盘">
    <!-- 顶部：状态印记宝石条 -->
    <div v-if="actor.status.length" class="dtc-seal-bar">
      <button
        v-for="st in actor.status"
        :key="st.name"
        type="button"
        class="dtc-seal-pill"
        :class="[statusTone(st.effect), { active: selectedKind === 'status' && selectedKey === st.name }]"
        @click="pickStatus(st.name)"
      >
        <DtcIcon name="status" :size="12" class="dtc-seal-ico" />
        <span>{{ st.name }}</span>
        <em v-if="st.duration">{{ st.duration }}</em>
      </button>
    </div>
    <div v-else class="dtc-calm-line">
      <span class="dtc-cl-rule"></span>
      <DtcIcon name="star" :size="11" />
      <span>气韵平和 · 当前无异常状态</span>
      <DtcIcon name="star" :size="11" />
      <span class="dtc-cl-rule"></span>
    </div>

    <!-- 华丽双环星穹身形热区盘 -->
    <div class="dtc-const-stage">
      <svg class="dtc-const-svg" viewBox="0 0 300 154" role="img" aria-label="心体五维星轨热区图">
        <defs>
          <radialGradient id="dtcObsidianAura" cx="50%" cy="48%" r="48%">
            <stop offset="0%" stop-color="#e57a95" stop-opacity="0.24" />
            <stop offset="52%" stop-color="#b992f2" stop-opacity="0.12" />
            <stop offset="100%" stop-color="#d6a882" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="dtcObsidianSilk" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#f0b98d" />
            <stop offset="50%" stop-color="#e57a95" />
            <stop offset="100%" stop-color="#b992f2" />
          </linearGradient>
        </defs>

        <circle cx="150" cy="77" r="60" fill="url(#dtcObsidianAura)" />
        <circle cx="150" cy="77" r="57" fill="none" stroke="var(--dtc-gold-line)" stroke-width="0.9" stroke-dasharray="2 3.5" />
        <circle cx="150" cy="77" r="44" fill="none" stroke="rgba(185, 146, 242, 0.28)" stroke-width="0.7" />
        <circle cx="150" cy="77" r="28" fill="none" stroke="var(--dtc-gold-line)" stroke-width="0.6" stroke-dasharray="1.5 2.5" />
        <path d="M150 13 L152 20 L150 23 L148 20 Z M150 141 L152 134 L150 131 L148 134 Z" fill="var(--dtc-gold)" opacity="0.6" />

        <g stroke="var(--dtc-gold)" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.82">
          <circle cx="150" cy="39" r="10.5" stroke-width="1.2" />
          <path d="M 150 22 L 150 26 M 144 25 L 146 27.5 M 156 25 L 154 27.5" stroke-width="0.95" />
          <path d="M 146.5 49.5 C 146.5 55, 134 58, 131 69 C 128 81, 136 93, 140 105 C 143 114, 137 126, 134 134" stroke-width="1.15" />
          <path d="M 153.5 49.5 C 153.5 55, 166 58, 169 69 C 172 81, 164 93, 160 105 C 157 114, 163 126, 166 134" stroke-width="1.15" />
          <path d="M 150 65 L 155 72.5 L 150 80 L 145 72.5 Z" stroke-width="1" fill="rgba(229, 122, 149, 0.22)" />
          <line x1="150" y1="82" x2="150" y2="124" stroke-width="0.75" stroke-dasharray="2 3" opacity="0.65" />
        </g>

        <g v-for="node in nodes" :key="'ln:' + node.id">
          <polyline
            :points="node.linePoints"
            fill="none"
            :stroke="isNodeActive(node.id) ? 'url(#dtcObsidianSilk)' : node.hasValue ? 'var(--dtc-gold-line)' : 'rgba(214, 168, 130, 0.14)'"
            :stroke-width="isNodeActive(node.id) ? 1.7 : 0.85"
            :stroke-dasharray="isNodeActive(node.id) ? 'none' : '2.5 2.5'"
            class="dtc-const-line"
          />
          <circle
            :cx="node.anchorX"
            :cy="node.anchorY"
            :r="isNodeActive(node.id) ? 3.5 : 2.2"
            :fill="isNodeActive(node.id) ? 'var(--dtc-accent)' : node.hasValue ? 'var(--dtc-gold)' : 'rgba(214, 168, 130, 0.24)'"
          />
          <circle v-if="isNodeActive(node.id)" :cx="node.anchorX" :cy="node.anchorY" r="7.8" class="dtc-const-pulse" />
        </g>

        <g
          v-for="node in nodes"
          :key="'nd:' + node.id"
          class="dtc-const-node"
          :class="{ active: isNodeActive(node.id), empty: !node.hasValue }"
          role="button"
          tabindex="0"
          :aria-label="node.fullLabel"
          @click="node.hasValue && pickField(node.id)"
          @keydown.enter.prevent="node.hasValue && pickField(node.id)"
          @keydown.space.prevent="node.hasValue && pickField(node.id)"
        >
          <rect :x="node.bx" :y="node.by" width="76" height="28" rx="14" class="dtc-cn-pill" />
          <text :x="node.bx + 38" :y="node.by + 17.5" text-anchor="middle" class="dtc-cn-txt">
            {{ node.shortLabel }}
          </text>
        </g>
      </svg>
    </div>

    <!-- 单点变量鉴赏匣（巡游光束边框） -->
    <div v-if="activeDetail" class="dtc-inspect-card" :class="activeDetail.isKai ? 'kai' : ''">
      <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
      <div class="dtc-ic-head">
        <span class="dtc-ic-badge">
          <DtcIcon :name="activeDetail.icon" :size="11" />
          <span>{{ activeDetail.badge }}</span>
        </span>
        <strong class="dtc-ic-title">{{ activeDetail.title }}</strong>
        <span v-if="activeDetail.meta" class="dtc-ic-meta">{{ activeDetail.meta }}</span>
      </div>
      <p class="dtc-ic-body">{{ activeDetail.body }}</p>
      <p v-if="activeDetail.sub" class="dtc-ic-sub">{{ activeDetail.sub }}</p>
    </div>
    <div v-else class="dtc-mind-empty">轻点上方星标或状态印记，检视完整变量细描</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import type { SnapActor } from '../lib/v1-bridge';

const props = defineProps<{
  actor: SnapActor;
  defaultNode?: 'pose' | 'thought' | 'body' | 'look' | 'desire';
}>();

type NodeSlot = {
  id: 'thought' | 'desire' | 'look' | 'pose' | 'body';
  matchLabels: string[];
  shortLabel: string;
  fullLabel: string;
  icon: DtcIconName;
  bx: number;
  by: number;
  anchorX: number;
  anchorY: number;
  linePoints: string;
  isKai: boolean;
};

const NODE_DEFS: NodeSlot[] = [
  { id: 'thought', matchLabels: ['内心想法'], shortLabel: '心念', fullLabel: '内心想法', icon: 'mind', bx: 6, by: 18, anchorX: 150, anchorY: 36, linePoints: '82,32 118,32 150,36', isKai: true },
  { id: 'desire', matchLabels: ['本能渴望', '当前本能渴望'], shortLabel: '渴望', fullLabel: '当前本能渴望', icon: 'heart', bx: 6, by: 102, anchorX: 150, anchorY: 72.5, linePoints: '82,116 112,116 150,72.5', isKai: true },
  { id: 'look', matchLabels: ['基础外貌', '外貌'], shortLabel: '容貌', fullLabel: '基础外貌', icon: 'eye', bx: 218, by: 12, anchorX: 160, anchorY: 42, linePoints: '218,26 186,26 160,42', isKai: false },
  { id: 'pose', matchLabels: ['姿态动作'], shortLabel: '姿态', fullLabel: '姿态动作', icon: 'feather', bx: 218, by: 63, anchorX: 168, anchorY: 69, linePoints: '218,77 188,77 168,69', isKai: false },
  { id: 'body', matchLabels: ['身体状态'], shortLabel: '体态', fullLabel: '身体状态', icon: 'body', bx: 218, by: 114, anchorX: 154, anchorY: 105, linePoints: '218,128 184,128 154,105', isKai: false },
];

const selectedKind = ref<'field' | 'status'>('field');
const selectedKey = ref<string>(props.defaultNode || 'pose');

const fieldByNodeId = computed(() => {
  const map: Record<string, string> = {};
  for (const def of NODE_DEFS) {
    const hit = props.actor.fields.find(f => def.matchLabels.includes(f.label) && f.value.trim());
    if (hit) map[def.id] = hit.value.trim();
  }
  return map;
});

const nodes = computed(() =>
  NODE_DEFS.map(def => ({
    ...def,
    value: fieldByNodeId.value[def.id] || '',
    hasValue: !!fieldByNodeId.value[def.id],
  })),
);

function ensureValidSelection() {
  if (selectedKind.value === 'status' && props.actor.status.some(s => s.name === selectedKey.value)) return;
  if (selectedKind.value === 'field' && fieldByNodeId.value[selectedKey.value]) return;
  const preferred = props.defaultNode && fieldByNodeId.value[props.defaultNode] ? props.defaultNode : '';
  if (preferred) {
    selectedKind.value = 'field';
    selectedKey.value = preferred;
    return;
  }
  const firstValid = nodes.value.find(n => n.hasValue);
  if (firstValid) {
    selectedKind.value = 'field';
    selectedKey.value = firstValid.id;
    return;
  }
  if (props.actor.status.length) {
    selectedKind.value = 'status';
    selectedKey.value = props.actor.status[0].name;
  }
}

watch(
  () => [props.actor.name, props.actor.fields.length, props.actor.status.length],
  () => ensureValidSelection(),
  { immediate: true },
);

function isNodeActive(id: string): boolean {
  return selectedKind.value === 'field' && selectedKey.value === id;
}
function pickField(id: string) {
  selectedKind.value = 'field';
  selectedKey.value = id;
}
function pickStatus(name: string) {
  selectedKind.value = 'status';
  selectedKey.value = name;
}
function statusTone(effect: string): string {
  const s = (effect || '').toLowerCase();
  if (/负面|debuff|虚弱|痛|损|羞|乱/.test(s)) return 'warn';
  if (/增益|buff|愉|喜|护/.test(s)) return 'good';
  return 'lav';
}

const activeDetail = computed(() => {
  if (selectedKind.value === 'status') {
    const st = props.actor.status.find(s => s.name === selectedKey.value);
    if (!st) return null;
    return {
      icon: 'status' as DtcIconName,
      badge: '状态印记',
      title: st.name,
      meta: st.duration || '长期',
      body: st.effect || '当前处于该特殊状态影响之中。',
      sub: st.source ? `来源：${st.source}` : '',
      isKai: false,
    };
  }
  const node = nodes.value.find(n => n.id === selectedKey.value && n.hasValue);
  if (!node) return null;
  return {
    icon: node.icon,
    badge: node.shortLabel,
    title: node.fullLabel,
    meta: '',
    body: node.value,
    sub: '',
    isKai: node.isKai,
  };
});
</script>

<style scoped lang="scss">
.dtc-mind { display: flex; flex-direction: column; gap: 10px; }

.dtc-seal-bar { display: flex; flex-wrap: wrap; gap: 6px; }
.dtc-seal-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  box-shadow: var(--dtc-shadow-sm);
  color: var(--dtc-ink);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 160ms, transform 140ms;
}
.dtc-seal-pill:hover { transform: translateY(-1px); border-color: var(--dtc-accent); }
.dtc-seal-pill.active {
  background: var(--dtc-accent-soft);
  border-color: var(--dtc-accent);
  color: var(--dtc-accent-ink);
}
.dtc-seal-pill.warn .dtc-seal-ico { color: var(--dtc-danger); }
.dtc-seal-pill.good .dtc-seal-ico { color: var(--dtc-mint); }
.dtc-seal-pill.lav .dtc-seal-ico { color: var(--dtc-lav); }
.dtc-seal-pill em { font-style: normal; font-size: 10px; color: var(--dtc-muted); }

.dtc-calm-line {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 10.5px;
  color: var(--dtc-muted);
  letter-spacing: 0.1em;
}
.dtc-cl-rule {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--dtc-gold-line), transparent);
}

.dtc-const-stage {
  border-radius: 12px;
  background: var(--dtc-card-bg);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-sm);
  padding: 6px 4px;
}
.dtc-const-svg { width: 100%; height: auto; display: block; user-select: none; }
.dtc-const-line { transition: stroke 180ms ease, stroke-width 180ms ease; }
.dtc-const-pulse {
  fill: rgba(229, 122, 149, 0.22);
  stroke: var(--dtc-accent);
  stroke-width: 0.9;
  transform-box: fill-box;
  transform-origin: center;
  animation: dtcMindPulse 2.4s ease-in-out infinite;
}
@keyframes dtcMindPulse {
  0%, 100% { transform: scale(0.9); opacity: 0.78; }
  50% { transform: scale(1.26); opacity: 0.22; }
}
@media (prefers-reduced-motion: reduce) { .dtc-const-pulse { animation: none; } }

.dtc-const-node { cursor: pointer; outline: none; }
.dtc-const-node.empty { cursor: default; opacity: 0.34; }
.dtc-cn-pill {
  fill: var(--dtc-surface-2);
  stroke: var(--dtc-gold-line);
  stroke-width: 1;
  transition: fill 160ms, stroke 160ms;
}
.dtc-const-node:not(.empty):hover .dtc-cn-pill {
  fill: var(--dtc-accent-soft);
  stroke: var(--dtc-accent);
}
.dtc-const-node.active .dtc-cn-pill {
  fill: var(--dtc-accent);
  stroke: var(--dtc-gold-hi);
  stroke-width: 1.2;
}
.dtc-cn-txt {
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 600;
  fill: var(--dtc-ink-2);
  letter-spacing: 0.1em;
}
.dtc-const-node.active .dtc-cn-txt { fill: #fff; }

.dtc-inspect-card {
  position: relative;
  border-radius: 12px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-elev);
  box-shadow: var(--dtc-shadow-sm);
  padding: 11px 13px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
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

.dtc-ic-head {
  display: flex;
  align-items: center;
  gap: 7px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--dtc-line);
}
.dtc-ic-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--dtc-font-serif);
  font-size: 10.5px;
  font-weight: 700;
  color: #fff;
  padding: 2px 8px;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--dtc-accent), var(--dtc-accent-2));
}
.dtc-ic-title { font-family: var(--dtc-font-serif); font-size: 13px; color: var(--dtc-ink); letter-spacing: 0.06em; }
.dtc-ic-meta { margin-left: auto; font-size: 10.5px; color: var(--dtc-accent-ink); font-weight: 600; }

.dtc-ic-body {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.74;
  color: var(--dtc-ink-2);
  max-height: 196px;
  overflow-y: auto;
  padding-right: 3px;
}
.dtc-inspect-card.kai .dtc-ic-body { font-family: var(--dtc-font-kai); font-size: 13px; color: var(--dtc-ink); }
.dtc-ic-sub { margin: 0; font-size: 11px; color: var(--dtc-muted); }
.dtc-mind-empty { text-align: center; font-size: 12px; color: var(--dtc-faint); padding: 14px 6px; }
</style>

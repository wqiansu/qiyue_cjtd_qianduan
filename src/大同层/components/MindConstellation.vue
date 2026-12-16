<template>
  <div id="dtc-deck-body-panel" class="dtc-mind" aria-label="角色活跃状态与身姿体态星轨盘">
    <!-- 1. 活跃状态符文区（增益/减益/中性显性陈列，不再隐没） -->
    <section id="dtc-status-deck" class="dtc-status-section" aria-label="当前活跃状态印记">
      <div class="dtc-st-head">
        <span class="dtc-st-title">
          <DtcIcon name="status" :size="12" />
          <span>当前状态印记</span>
        </span>
        <em class="dtc-st-cnt">{{ actor.status.length ? actor.status.length + ' 项生效中' : '气韵澄明' }}</em>
      </div>

      <div v-if="actor.status.length" class="dtc-seal-grid" role="listbox" aria-label="生效中的状态列表" @mouseleave="clearPreview">
        <button
          v-for="st in actor.status"
          :key="st.name"
          type="button"
          role="option"
          class="dtc-seal-card"
          :class="[statusTone(st.effect), { active: isStatusActive(st.name) }]"
          :aria-selected="selectedKind === 'status' && selectedKey === st.name"
          @mouseenter="previewTarget('status', st.name)"
          @click="pickStatus(st.name)"
        >
          <span class="dtc-sc-socket" aria-hidden="true">
            <DtcIcon name="status" :size="13" />
          </span>
          <div class="dtc-sc-main">
            <div class="dtc-sc-top">
              <strong>{{ st.name }}</strong>
              <em v-if="st.duration" class="dtc-sc-dur">{{ st.duration }}</em>
            </div>
            <span v-if="st.effect" class="dtc-sc-sub">{{ st.effect }}</span>
          </div>
        </button>
      </div>

      <div v-else class="dtc-calm-banner">
        <span class="dtc-cb-dot" aria-hidden="true"></span>
        <span>当前未附着任何增益 / 异常状态（状态变量为空）</span>
      </div>
    </section>

    <!-- 2. 星穹身姿热区盘（悬停星标即刻预览，点击锁定） -->
    <div v-if="visibleNodes.length" class="dtc-const-stage" @mouseleave="clearPreview">
      <svg class="dtc-const-svg" viewBox="0 0 300 154" role="img" aria-label="心体身姿星轨热区图">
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

        <g v-for="node in visibleNodes" :key="'ln:' + node.id">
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
          v-for="node in visibleNodes"
          :key="'nd:' + node.id"
          class="dtc-const-node"
          :class="{ active: isNodeActive(node.id), empty: !node.hasValue }"
          role="button"
          tabindex="0"
          :aria-label="node.fullLabel"
          @mouseenter="node.hasValue && previewTarget('field', node.id)"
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

    <!-- 3. 单点变量 / 状态详匣（巡游光束边框） -->
    <Transition name="dtc-swap" mode="out-in">
      <div v-if="activeDetail" :key="selectedKind + ':' + selectedKey" class="dtc-inspect-card" :class="activeDetail.isKai ? 'kai' : ''">
        <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
        <div class="dtc-ic-head">
          <span class="dtc-ic-badge" :class="activeDetail.tone">
            <DtcIcon :name="activeDetail.icon" :size="11" />
            <span>{{ activeDetail.badge }}</span>
          </span>
          <strong class="dtc-ic-title">{{ activeDetail.title }}</strong>
          <span v-if="activeDetail.meta" class="dtc-ic-meta">{{ activeDetail.meta }}</span>
        </div>
        <p class="dtc-ic-body">{{ activeDetail.body }}</p>
        <p v-if="activeDetail.sub" class="dtc-ic-sub">{{ activeDetail.sub }}</p>
      </div>
      <div v-else class="dtc-mind-empty">轻点上方状态符文或身姿星标，检视完整变量细描</div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import type { SnapActor } from '../lib/v1-bridge';

const props = defineProps<{
  actor: SnapActor;
  isUser?: boolean;
  defaultNode?: 'pose' | 'thought' | 'body' | 'look' | 'desire';
  focusStatusName?: string;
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

const USER_NODE_DEFS: NodeSlot[] = [
  { id: 'pose', matchLabels: ['姿态动作'], shortLabel: '姿态', fullLabel: '姿态动作', icon: 'feather', bx: 6, by: 63, anchorX: 132, anchorY: 69, linePoints: '82,77 112,77 132,69', isKai: false },
  { id: 'body', matchLabels: ['身体状态'], shortLabel: '体态', fullLabel: '身体状态', icon: 'body', bx: 218, by: 63, anchorX: 168, anchorY: 72, linePoints: '218,77 188,77 168,72', isKai: false },
  { id: 'look', matchLabels: ['基础外貌', '外貌'], shortLabel: '容貌', fullLabel: '基础外貌', icon: 'eye', bx: 218, by: 14, anchorX: 160, anchorY: 42, linePoints: '218,28 186,28 160,42', isKai: false },
  { id: 'thought', matchLabels: ['内心想法'], shortLabel: '心念', fullLabel: '内心想法', icon: 'mind', bx: 6, by: 14, anchorX: 150, anchorY: 36, linePoints: '82,28 118,28 150,36', isKai: true },
  { id: 'desire', matchLabels: ['本能渴望', '当前本能渴望'], shortLabel: '渴望', fullLabel: '当前本能渴望', icon: 'heart', bx: 6, by: 112, anchorX: 150, anchorY: 96, linePoints: '82,126 116,126 150,96', isKai: true },
];

const selectedKind = ref<'field' | 'status'>('status');
const selectedKey = ref<string>(props.focusStatusName || props.defaultNode || 'pose');
const hoveredKind = ref<'field' | 'status' | null>(null);
const hoveredKey = ref<string>('');

const displayKind = computed<'field' | 'status'>(() => hoveredKind.value || selectedKind.value);
const displayKey = computed<string>(() => (hoveredKind.value ? hoveredKey.value : selectedKey.value));

const fieldByNodeId = computed(() => {
  const map: Record<string, string> = {};
  for (const def of NODE_DEFS) {
    const hit = props.actor.fields.find(f => def.matchLabels.includes(f.label) && f.value.trim());
    if (hit) map[def.id] = hit.value.trim();
  }
  return map;
});

const visibleNodes = computed(() => {
  const defs = props.isUser ? USER_NODE_DEFS : NODE_DEFS;
  const mapped = defs.map(def => ({
    ...def,
    value: fieldByNodeId.value[def.id] || '',
    hasValue: !!fieldByNodeId.value[def.id],
  }));
  if (!props.isUser) return mapped;
  // 主角隐藏无值的 NPC 专属节点，始终保留核心「姿态」与「体态」对称呈现
  return mapped.filter(n => n.hasValue || n.id === 'pose' || n.id === 'body');
});

function ensureValidSelection() {
  if (props.focusStatusName && props.actor.status.some(s => s.name === props.focusStatusName)) {
    selectedKind.value = 'status';
    selectedKey.value = props.focusStatusName;
    return;
  }
  if (selectedKind.value === 'status' && props.actor.status.some(s => s.name === selectedKey.value)) return;
  if (selectedKind.value === 'field' && fieldByNodeId.value[selectedKey.value]) return;

  // 有活跃状态时优先聚焦首条状态印记，让 Buff/Debuff 第一眼可见
  if (props.actor.status.length) {
    selectedKind.value = 'status';
    selectedKey.value = props.actor.status[0].name;
    return;
  }
  const preferred = props.defaultNode && fieldByNodeId.value[props.defaultNode] ? props.defaultNode : '';
  if (preferred) {
    selectedKind.value = 'field';
    selectedKey.value = preferred;
    return;
  }
  const firstValid = visibleNodes.value.find(n => n.hasValue);
  if (firstValid) {
    selectedKind.value = 'field';
    selectedKey.value = firstValid.id;
  }
}

watch(
  () => [props.actor.name, props.actor.fields.length, props.actor.status.length, props.focusStatusName],
  () => ensureValidSelection(),
  { immediate: true },
);

function isNodeActive(id: string): boolean {
  return displayKind.value === 'field' && displayKey.value === id;
}
function isStatusActive(name: string): boolean {
  return displayKind.value === 'status' && displayKey.value === name;
}
function previewTarget(kind: 'field' | 'status', key: string) {
  hoveredKind.value = kind;
  hoveredKey.value = key;
}
function clearPreview() {
  hoveredKind.value = null;
  hoveredKey.value = '';
}
function pickField(id: string) {
  clearPreview();
  selectedKind.value = 'field';
  selectedKey.value = id;
}
function pickStatus(name: string) {
  clearPreview();
  selectedKind.value = 'status';
  selectedKey.value = name;
}
function statusTone(effect: string): string {
  const s = (effect || '').toLowerCase();
  if (/负面|debuff|虚弱|痛|损|羞|乱|寒|毒|疲|倦|失/.test(s)) return 'warn';
  if (/增益|buff|愉|喜|护|暖|明|盛|愈|福/.test(s)) return 'good';
  return 'lav';
}

const activeDetail = computed(() => {
  if (displayKind.value === 'status') {
    const st = props.actor.status.find(s => s.name === displayKey.value);
    if (!st) return null;
    return {
      icon: 'status' as DtcIconName,
      badge: hoveredKind.value ? '滑览状态' : '状态印记',
      tone: statusTone(st.effect),
      title: st.name,
      meta: st.duration || '长期',
      body: st.effect || '当前处于该特殊状态影响之中。',
      sub: st.source ? `来源：${st.source}` : '',
      isKai: false,
    };
  }
  const node = visibleNodes.value.find(n => n.id === displayKey.value && n.hasValue);
  if (!node) return null;
  return {
    icon: node.icon,
    badge: hoveredKind.value ? '滑览 · ' + node.shortLabel : node.shortLabel,
    tone: 'default',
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

/* 1. 活跃状态符文区 */
.dtc-status-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.dtc-st-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-gold-hi);
}
.dtc-st-title { display: inline-flex; align-items: center; gap: 5px; }
.dtc-st-cnt { font-style: normal; font-size: 10px; color: var(--dtc-muted); letter-spacing: 0.04em; }

.dtc-seal-grid {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dtc-seal-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms, transform 140ms, background 160ms;
}
.dtc-seal-card:hover { transform: translateY(-1px); border-color: var(--dtc-gold-hi); }
.dtc-seal-card.active {
  border-color: var(--dtc-gold-hi);
  background: linear-gradient(135deg, var(--dtc-accent-soft), rgba(185, 146, 242, 0.14));
  box-shadow: inset 0 0 0 1px rgba(244, 214, 184, 0.22);
}

.dtc-sc-socket {
  flex: none;
  width: 26px;
  height: 26px;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  background: var(--dtc-lav-soft);
  color: var(--dtc-lav);
  display: grid;
  place-items: center;
}
.dtc-seal-card.warn .dtc-sc-socket { background: var(--dtc-danger-soft); color: var(--dtc-danger); }
.dtc-seal-card.good .dtc-sc-socket { background: var(--dtc-mint-soft); color: var(--dtc-mint); }
.dtc-seal-card.active .dtc-sc-socket { background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }

.dtc-sc-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dtc-sc-top { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
.dtc-sc-top strong { font-family: var(--dtc-font-serif); font-size: 12px; color: var(--dtc-ink); }
.dtc-sc-dur {
  flex: none;
  font-style: normal;
  font-size: 9.5px;
  font-weight: 600;
  color: var(--dtc-gold-hi);
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--dtc-gold-soft);
}
.dtc-sc-sub {
  font-size: 10.5px;
  color: var(--dtc-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dtc-calm-banner {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px dashed var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  font-size: 11px;
  color: var(--dtc-muted);
}
.dtc-cb-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dtc-mint);
  box-shadow: 0 0 8px var(--dtc-mint);
}

/* 2. 星穹身姿热区盘 */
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

/* 3. 单点变量详匣 */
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
.dtc-ic-badge.good { background: linear-gradient(90deg, #3fae86, #6fd8b4); color: #0e1a16; }
.dtc-ic-badge.warn { background: linear-gradient(90deg, #cf4c60, #ee7d8d); }
.dtc-ic-title { font-family: var(--dtc-font-serif); font-size: 13px; color: var(--dtc-ink); letter-spacing: 0.06em; }
.dtc-ic-meta { margin-left: auto; font-size: 10.5px; color: var(--dtc-gold-hi); font-weight: 600; }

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
.dtc-ic-sub { margin: 0; font-size: 11px; color: var(--dtc-gold); }
.dtc-mind-empty { text-align: center; font-size: 12px; color: var(--dtc-faint); padding: 14px 6px; }

.dtc-swap-enter-active,
.dtc-swap-leave-active { transition: opacity 150ms var(--dtc-ease), transform 150ms var(--dtc-ease); }
.dtc-swap-enter-from { opacity: 0; transform: translateY(4px); }
.dtc-swap-leave-to { opacity: 0; transform: translateY(-3px); }
</style>

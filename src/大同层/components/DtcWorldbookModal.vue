<template>
  <div
    id="dtc-modal-wb"
    class="dtc-root dtc-wb-mask"
    role="dialog"
    aria-modal="true"
    aria-label="世界书触发与 NSFW 防爆控台"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-wb-dialog" :style="dialogStyle">
      <div class="dtc-wb-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <!-- 顶栏 -->
      <header class="dtc-wb-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-wb-brand">
          <span class="dtc-wb-crest"><DtcIcon name="scroll" :size="15" /></span>
          <div>
            <h2>世界书触发与防爆 Token 控台</h2>
            <p v-if="bookName">当前绑定世界书：{{ bookName }} · 激活条目自动置顶</p>
            <p v-else>未检测到角色绑定世界书</p>
          </div>
        </div>

        <div class="dtc-wb-hright">
          <button
            id="dtc-wb-nsfw-btn"
            type="button"
            class="dtc-wb-pill"
            :class="{ hot: nsfwOn }"
            :disabled="busy"
            @click="onToggleNsfw"
          >
            <DtcIcon :name="nsfwOn ? 'flame' : 'moon'" :size="13" />
            <span>{{ nsfwOn ? 'NSFW 已开' : 'SFW 纯净' }}</span>
          </button>

          <button id="dtc-wb-refresh" type="button" class="dtc-wb-pill" :disabled="busy" @click="loadEntries">
            <DtcIcon name="reset" :size="13" />
            <span>刷新</span>
          </button>

          <button type="button" class="dtc-wb-close" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>

          <button id="dtc-wb-close" type="button" class="dtc-wb-close" aria-label="关闭世界书控台" @click="$emit('close')">
            <DtcIcon name="close" :size="17" />
          </button>
        </div>
      </header>

      <!-- 负载仪与一键情景条 -->
      <section class="dtc-wb-telemetry">
        <div class="dtc-wt-stats">
          <span class="dtc-wt-chip blue">蓝灯常驻 <strong>{{ stats.blueOn }}</strong></span>
          <span class="dtc-wt-chip green">绿灯启用 <strong>{{ stats.greenOn }}</strong></span>
          <span class="dtc-wt-chip">已启字符 <strong>{{ formatChars(stats.enabledChars) }}</strong></span>
          <span class="dtc-wt-chip" :class="'lvl-' + stats.level">
            负载：<strong>{{ stats.level === 'hot' ? '偏高（建议精简绿灯）' : stats.level === 'warn' ? '适中' : '轻盈流畅' }}</strong>
          </span>
        </div>

        <div class="dtc-wt-actions">
          <button type="button" class="dtc-wb-act" :disabled="busy || !curRegionId" @click="applyLocationPolicy('region')">
            仅开当前大区
          </button>
          <button type="button" class="dtc-wb-act" :disabled="busy || !curPlaceName" @click="applyLocationPolicy('place')">
            仅开当前地点
          </button>
          <button type="button" class="dtc-wb-act" :disabled="busy" @click="applyLocationPolicy('off')">
            全关地点
          </button>
          <button type="button" class="dtc-wb-act" :disabled="busy" @click="disableAllEvents">
            全关事件簿
          </button>
          <button type="button" class="dtc-wb-act primary" :disabled="busy || !curDateText" @click="onSyncCalendar">
            同步当日历法
          </button>
          <label class="dtc-wt-auto">
            <input type="checkbox" :checked="locSyncCfg.enabled" @change="onToggleAutoRegion" />
            <span>切区自动联动地点绿灯</span>
          </label>
        </div>
      </section>

      <!-- 五分类页签 + 筛选栏 -->
      <div class="dtc-wb-nav-row">
        <nav class="dtc-wb-tabs" role="tablist" aria-label="世界书条目分类">
          <button
            v-for="t in TAB_DEFS"
            :key="t.id"
            type="button"
            role="tab"
            class="dtc-wb-tab"
            :class="{ on: activeTab === t.id }"
            :aria-selected="activeTab === t.id"
            @click="activeTab = t.id"
          >
            <span>{{ t.label }}</span>
            <em>{{ tabEnabledCount(t.id) }}/{{ tabTotalCount(t.id) }}</em>
          </button>
        </nav>

        <div class="dtc-wb-search-box">
          <DtcIcon name="search" :size="13" />
          <input v-model.trim="query" type="search" class="dtc-wb-search" placeholder="搜条目名或触发关键词…" />
          <label class="dtc-wb-only">
            <input v-model="onlyEnabled" type="checkbox" />
            <span>仅看已开</span>
          </label>
        </div>
      </div>

      <!-- 分类专属二级筛选 -->
      <div v-if="activeTab === 'locations'" class="dtc-wb-subfilter">
        <button type="button" class="dtc-sf-chip" :class="{ on: regionFilter === 'all' }" @click="regionFilter = 'all'">全部大区</button>
        <button
          v-for="rg in regions"
          :key="rg.id"
          type="button"
          class="dtc-sf-chip"
          :class="{ on: regionFilter === rg.id }"
          @click="regionFilter = rg.id"
        >
          {{ rg.name }}
        </button>
      </div>

      <div v-else-if="activeTab === 'events'" class="dtc-wb-subfilter">
        <button type="button" class="dtc-sf-chip" :class="{ on: !onlyPresentEvents }" @click="onlyPresentEvents = false">全部事件簿</button>
        <button type="button" class="dtc-sf-chip" :class="{ on: onlyPresentEvents }" @click="onlyPresentEvents = true">
          仅看在场角色 / 已开地点关联
        </button>
      </div>

      <div v-else-if="activeTab === 'dlc'" class="dtc-wb-subfilter">
        <button v-for="g in dlcGroups" :key="g" type="button" class="dtc-sf-chip" :class="{ on: dlcGroup === g }" @click="dlcGroup = g">
          {{ g === 'all' ? '全部 DLC' : g }}
        </button>
      </div>

      <!-- 条目网格 -->
      <section class="dtc-wb-list-wrap">
        <div v-if="loading" class="dtc-wb-empty">正在读取绑定世界书…</div>
        <div v-else-if="!bookName" class="dtc-wb-empty">当前角色卡未绑定世界书，请先在酒馆确认角色世界书已绑定。</div>
        <div v-else-if="!visibleEntries.length" class="dtc-wb-empty">当前筛选条件下暂无匹配条目</div>

        <div v-else class="dtc-wb-grid">
          <div
            v-for="item in visibleEntries"
            :key="item.uid"
            class="dtc-wb-card"
            :class="{ on: item.enabled, blue: item.isConstant, linked: item.linked }"
          >
            <button
              type="button"
              class="dtc-wb-card-main"
              :disabled="busy"
              @click="toggleSingleEntry(item)"
            >
              <div class="dtc-wc-top">
                <span class="dtc-wc-dot" :class="item.isConstant ? 'blue' : item.enabled ? 'green' : 'off'"></span>
                <strong class="dtc-wc-name" :title="item.name">{{ item.shortName }}</strong>
                <span v-if="item.linked" class="dtc-wc-tag">联动置顶</span>
                <span class="dtc-wc-state">{{ item.enabled ? '已开' : '已关' }}</span>
              </div>
              <div class="dtc-wc-meta">
                <span v-if="item.keywords.length" class="dtc-wc-keys" :title="item.keywords.join('、')">
                  词：{{ item.keywords.slice(0, 3).join(' · ') }}
                </span>
                <span v-else class="dtc-wc-keys">{{ item.isConstant ? '蓝灯常驻策略' : '无触发词' }}</span>
                <em>{{ item.chars }} 字</em>
              </div>
            </button>
            <button
              type="button"
              class="dtc-wb-inspect-btn"
              title="查看或编辑该条目正文与关键词"
              @click.stop="openEntryEditor(item)"
            >
              <DtcIcon name="eye" :size="12" />
            </button>
          </div>
        </div>
      </section>

      <!-- 行内条目正文检视与编辑弹层 -->
      <div v-if="editingEntry" class="dtc-wb-edit-mask" @pointerdown.self="editingEntry = null">
        <div class="dtc-wb-edit-box">
          <header class="dtc-wbe-head">
            <strong>{{ editingEntry.name }}</strong>
            <span>{{ editingEntry.content.length }} 字</span>
            <button type="button" class="dtc-wb-close" @click="editingEntry = null">
              <DtcIcon name="close" :size="15" />
            </button>
          </header>
          <div class="dtc-wbe-body">
            <label class="dtc-wbe-lab">
              <span>触发关键词（逗号分隔）</span>
              <input v-model="editingEntry.keysText" type="text" />
            </label>
            <label class="dtc-wbe-lab grow">
              <span>世界书正文内容</span>
              <textarea v-model="editingEntry.content" rows="12"></textarea>
            </label>
          </div>
          <footer class="dtc-wbe-foot">
            <button type="button" class="dtc-wb-act" @click="editingEntry = null">取消</button>
            <button type="button" class="dtc-wb-act primary" :disabled="busy" @click="saveEditedEntry">写回世界书</button>
          </footer>
        </div>
      </div>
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
  clearEntryCache,
  getLocationWbSyncConfig,
  inspectNsfwStatus,
  mapNodes,
  resolveActiveBoundWorldbook,
  safeGetWorldbook,
  safeUpdateWorldbookWith,
  saveLocationWbSyncConfig,
  syncCalendarWorldbookForDate,
  toggleNsfwMode,
  type NsfwStatusSnapshot,
  type WorldSnapshot,
} from '../lib/v1-bridge';
import { pushDtcNotice } from '../lib/notice-bus';
import { worldField } from '../lib/theater-state';

type TabId = 'locations' | 'festivals' | 'events' | 'dlc' | 'chars';

type WbItemView = {
  uid: string;
  name: string;
  shortName: string;
  tab: TabId;
  enabled: boolean;
  isConstant: boolean;
  keywords: string[];
  chars: number;
  regionId: string;
  dlcGroup: string;
  linked: boolean;
};

const TAB_DEFS: Array<{ id: TabId; label: string }> = [
  { id: 'locations', label: '地点' },
  { id: 'festivals', label: '历法节日' },
  { id: 'events', label: '事件簿' },
  { id: 'dlc', label: 'NSFW / DLC' },
  { id: 'chars', label: '角色与基础' },
];

const props = defineProps<{ snapshot: WorldSnapshot; initialTab?: TabId }>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'nsfw-changed', snap: NsfwStatusSnapshot | null): void;
}>();

const activeTab = ref<TabId>(props.initialTab || 'locations');
const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 540,
  minH: 400,
});
const editingEntry = ref<{ name: string; keysText: string; content: string } | null>(null);
const query = ref('');
const onlyEnabled = ref(false);
const regionFilter = ref('all');
const onlyPresentEvents = ref(false);
const dlcGroup = ref('all');

const loading = ref(true);
const busy = ref(false);
const bookName = ref<string | null>(null);
const rawEntries = ref<WorldbookEntry[]>([]);
const nsfwSnap = ref<NsfwStatusSnapshot | null>(null);
const locSyncCfg = ref(getLocationWbSyncConfig());

const regions = computed(() => {
  try { return allRegionGeo(); } catch { return []; }
});

const placeRegionLookup = computed(() => {
  const m = new Map<string, string>();
  try {
    for (const n of mapNodes()) {
      if (n.wb) m.set(n.wb, n.rg);
      if (n.full) m.set(n.full, n.rg);
    }
  } catch { /* ignore */ }
  return m;
});

const curDateText = computed(() => worldField(props.snapshot, '日期'));
const curRegionText = computed(() => worldField(props.snapshot, '所处区域'));
const curPlaceName = computed(() => worldField(props.snapshot, '具体位置'));
const curRegionId = computed(() => {
  const hit = regions.value.find(r => curRegionText.value.includes(r.name) || r.name.includes(curRegionText.value));
  return hit?.id || '';
});
const presentNpcNames = computed(() => props.snapshot.present.map(p => p.name));
const nsfwOn = computed(() => !!(nsfwSnap.value && nsfwSnap.value.enabledCount > 0));

function classifyEntry(name: string): TabId {
  if (name.startsWith('[地点]')) return 'locations';
  if (name === '学年历_总纲' || /^\[历法\]\d{2}月_/.test(name) || name.startsWith('[事件]节日_')) return 'festivals';
  if (name.startsWith('[事件]')) return 'events';
  if (name.startsWith('[DLC]') || name === 'NSFW档案') return 'dlc';
  return 'chars';
}

function classifyDlc(name: string): string {
  if (name.includes('NSFW_玩法') || name.includes('NSFW套17')) return 'NSFW玩法';
  if (name.includes('NSFW_体位')) return 'NSFW体位';
  if (name.includes('NSFW_技巧')) return 'NSFW技巧';
  if (name.includes('NSFW_道具')) return 'NSFW道具';
  if (name.includes('NSFW')) return 'NSFW核心';
  if (name.includes('穿搭')) return '穿搭衣柜';
  if (name.includes('文风')) return '文风流派';
  if (name.includes('偶像企划库')) return '偶像企划';
  return '其它DLC';
}

function getKeywords(e: WorldbookEntry): string[] {
  const sKeys = (e as any)?.strategy?.keys;
  if (Array.isArray(sKeys)) return sKeys.map((k: unknown) => String(k || '').trim()).filter(Boolean);
  const keys = (e as any)?.keys;
  if (Array.isArray(keys)) return keys.map((k: unknown) => String(k || '').trim()).filter(Boolean);
  return [];
}

const enabledLocationCores = computed(() => {
  const cores: string[] = [];
  for (const e of rawEntries.value) {
    if (!e.enabled) continue;
    const nm = String(e.name || '');
    if (nm.startsWith('[地点]')) {
      const c = nm.replace(/^\[地点\]/, '').replace(/^[^_]+_/, '').trim();
      if (c.length >= 2) cores.push(c);
    } else if (/^\[历法\]\d{2}月_/.test(nm) || nm.startsWith('[事件]节日_')) {
      const c = nm.replace(/^\[历法\]\d{2}月_/, '').replace(/^\[事件\]节日_/, '').trim();
      if (c.length >= 2) cores.push(c);
    }
  }
  return cores;
});

const allViews = computed<WbItemView[]>(() => {
  const lookup = placeRegionLookup.value;
  const present = presentNpcNames.value;
  const locCores = enabledLocationCores.value;

  return rawEntries.value.map((e, i) => {
    const name = String(e.name || '');
    const tab = classifyEntry(name);
    const isConstant = (e as any)?.strategy?.type === 'constant' || (e as any)?.constant === true;
    const keywords = getKeywords(e);
    const chars = String(e.content || '').length;
    const shortName = name.replace(/^\[(地点|事件|历法|DLC)\]/, '').trim() || name;
    const regionId = lookup.get(name) || lookup.get(shortName) || '';
    const dlcG = tab === 'dlc' ? classifyDlc(name) : '';
    let linked = false;
    if (tab === 'events') {
      linked =
        present.some(p => name.includes(p) || keywords.some(k => k.includes(p))) ||
        locCores.some(c => name.includes(c) || keywords.some(k => k.includes(c)));
    }
    return {
      uid: String((e as any).uid ?? i) + ':' + name,
      name,
      shortName,
      tab,
      enabled: !!e.enabled,
      isConstant,
      keywords,
      chars,
      regionId,
      dlcGroup: dlcG,
      linked,
    };
  });
});

const dlcGroups = computed(() => {
  const set = new Set<string>(['all']);
  for (const it of allViews.value) if (it.tab === 'dlc' && it.dlcGroup) set.add(it.dlcGroup);
  return Array.from(set);
});

const stats = computed(() => {
  let blueOn = 0;
  let greenOn = 0;
  let enabledChars = 0;
  for (const it of allViews.value) {
    if (!it.enabled) continue;
    enabledChars += it.chars;
    if (it.isConstant) blueOn++;
    else greenOn++;
  }
  const level: 'ok' | 'warn' | 'hot' = greenOn > 150 ? 'hot' : greenOn > 80 ? 'warn' : 'ok';
  return { blueOn, greenOn, enabledChars, level };
});

function tabTotalCount(tab: TabId): number {
  return allViews.value.filter(x => x.tab === tab).length;
}
function tabEnabledCount(tab: TabId): number {
  return allViews.value.filter(x => x.tab === tab && x.enabled).length;
}

const visibleEntries = computed(() => {
  const q = query.value.toLowerCase();
  const list = allViews.value.filter(it => {
    if (it.tab !== activeTab.value) return false;
    if (onlyEnabled.value && !it.enabled) return false;
    if (activeTab.value === 'locations' && regionFilter.value !== 'all' && it.regionId !== regionFilter.value) return false;
    if (activeTab.value === 'events' && onlyPresentEvents.value && !it.linked) return false;
    if (activeTab.value === 'dlc' && dlcGroup.value !== 'all' && it.dlcGroup !== dlcGroup.value) return false;
    if (q && !`${it.name} ${it.keywords.join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  });

  // 已激活条目始终排最前；事件簿中与当前在场角色/已开地点联动的紧随置顶
  return list.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    if (a.linked !== b.linked) return a.linked ? -1 : 1;
    return a.shortName.localeCompare(b.shortName, 'zh-Hans-CN');
  });
});

function openEntryEditor(item: WbItemView) {
  const raw = rawEntries.value.find(e => String(e.name || '') === item.name);
  if (!raw) return;
  editingEntry.value = {
    name: item.name,
    keysText: getKeywords(raw).join(', '),
    content: String(raw.content || ''),
  };
}

async function saveEditedEntry() {
  if (!editingEntry.value) return;
  const target = editingEntry.value;
  const nextKeys = target.keysText
    .split(/[,，、\n]/)
    .map(s => s.trim())
    .filter(Boolean);
  await mutateEntries(
    entries => {
      const hit = entries.find(e => String(e.name || '') === target.name);
      if (!hit) return 0;
      hit.content = target.content;
      if ((hit as any).strategy && typeof (hit as any).strategy === 'object') {
        (hit as any).strategy.keys = nextKeys;
      } else {
        (hit as any).keys = nextKeys;
      }
      return 1;
    },
    () => `已保存世界书条目「${target.name}」`,
  );
  editingEntry.value = null;
}

function formatChars(n: number): string {
  return n >= 10000 ? `${(n / 10000).toFixed(1)}万` : String(n);
}

async function loadEntries() {
  loading.value = true;
  try {
    bookName.value = resolveActiveBoundWorldbook();
    if (!bookName.value) {
      rawEntries.value = [];
      return;
    }
    const list = await safeGetWorldbook(bookName.value);
    rawEntries.value = Array.isArray(list) ? list : [];
    nsfwSnap.value = await inspectNsfwStatus(bookName.value);
  } finally {
    loading.value = false;
  }
}

async function mutateEntries(mutator: (entries: WorldbookEntry[]) => number, successMsg: (changed: number) => string) {
  if (!bookName.value) return;
  busy.value = true;
  try {
    let changed = 0;
    await safeUpdateWorldbookWith(bookName.value, entries => {
      changed = mutator(entries);
      return entries;
    });
    clearEntryCache();
    await loadEntries();
    emit('nsfw-changed', nsfwSnap.value);
    pushDtcNotice({ kind: 'success', message: successMsg(changed) });
  } catch (e: any) {
    pushDtcNotice({ kind: 'warn', message: e?.message || '更新世界书失败' });
  } finally {
    busy.value = false;
  }
}

async function toggleSingleEntry(item: WbItemView) {
  const next = !item.enabled;
  await mutateEntries(
    entries => {
      const hit = entries.find(e => e.name === item.name);
      if (!hit) return 0;
      hit.enabled = next;
      return 1;
    },
    () => `「${item.shortName}」已${next ? '开启' : '关闭'}`,
  );
}

async function applyLocationPolicy(mode: 'region' | 'place' | 'off') {
  const lookup = placeRegionLookup.value;
  const rgId = curRegionId.value;
  const place = curPlaceName.value;
  await mutateEntries(
    entries => {
      let c = 0;
      for (const e of entries) {
        const nm = String(e.name || '');
        if (!nm.startsWith('[地点]')) continue;
        let want = false;
        if (mode === 'region' && rgId) {
          want = lookup.get(nm) === rgId || nm.includes(curRegionText.value);
        } else if (mode === 'place' && place) {
          want = nm.includes(place);
        }
        if (!!e.enabled !== want) {
          e.enabled = want;
          c++;
        }
      }
      return c;
    },
    c =>
      mode === 'off'
        ? `已关闭全部地点绿灯（变更 ${c} 条）`
        : mode === 'region'
          ? `已切换为仅开「${curRegionText.value}」大区地点（变更 ${c} 条）`
          : `已切换为仅开当前地点「${place}」（变更 ${c} 条）`,
  );
}

async function disableAllEvents() {
  await mutateEntries(
    entries => {
      let c = 0;
      for (const e of entries) {
        const nm = String(e.name || '');
        if (nm.startsWith('[事件]') && !nm.startsWith('[事件]节日_') && e.enabled) {
          e.enabled = false;
          c++;
        }
      }
      return c;
    },
    c => `已关闭全部角色/地点事件簿（变更 ${c} 条）`,
  );
}

async function onSyncCalendar() {
  if (!curDateText.value) return;
  busy.value = true;
  try {
    const res = await syncCalendarWorldbookForDate(curDateText.value, { force: true });
    clearEntryCache();
    await loadEntries();
    pushDtcNotice({
      kind: 'success',
      message: res?.changed ? `已按「${curDateText.value}」同步历法与近期节日（更新 ${res.changed} 条）` : `「${curDateText.value}」历法已是最新状态`,
    });
  } catch (e: any) {
    pushDtcNotice({ kind: 'warn', message: e?.message || '同步历法失败' });
  } finally {
    busy.value = false;
  }
}

async function onToggleNsfw() {
  busy.value = true;
  try {
    const res = await toggleNsfwMode(undefined, bookName.value || undefined);
    nsfwSnap.value = await inspectNsfwStatus(bookName.value || undefined);
    await loadEntries();
    emit('nsfw-changed', nsfwSnap.value);
    pushDtcNotice({
      kind: 'info',
      message: res?.target ? '已切换至 NSFW 完整模式' : '已切换至 SFW 纯净模式（已关闭 NSFW 玩法条目）',
    });
  } finally {
    busy.value = false;
  }
}

function onToggleAutoRegion(e: Event) {
  const checked = (e.target as HTMLInputElement).checked;
  locSyncCfg.value = saveLocationWbSyncConfig({ enabled: checked });
  pushDtcNotice({ kind: 'info', message: checked ? '已开启切区自动联动地点绿灯' : '已暂停切区自动联动，改为纯手动控灯' });
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}

onMounted(() => {
  void loadEntries();
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.addEventListener('keydown', onKeyDown);
});
onBeforeUnmount(() => {
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped lang="scss">
.dtc-wb-mask {
  position: fixed; inset: 0; z-index: 2630;
  background: rgba(8, 5, 14, 0.74);
  -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
  display: grid; place-items: center; padding: 18px;
}
.dtc-wb-dialog {
  position: relative; width: min(920px, 95vw); height: min(86dvh, 780px);
  border-radius: 16px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-panel-bg); box-shadow: var(--dtc-shadow-lg);
  display: flex; flex-direction: column; overflow: hidden;
}
.dtc-wb-shine { position: absolute; top: 0; left: 0; right: 0; height: 2px; background: var(--dtc-signature); pointer-events: none; }

.dtc-wb-head {
  flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 13px 18px; border-bottom: 1px solid var(--dtc-gold-line); background: var(--dtc-card-bg);
  cursor: move; user-select: none;
}
.dtc-wb-card { display: flex; align-items: stretch; padding: 0; overflow: hidden; }
.dtc-wb-card-main {
  flex: 1; min-width: 0; border: none; background: transparent; color: inherit;
  padding: 10px 11px; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 5px;
}
.dtc-wb-inspect-btn {
  flex: none; width: 30px; border: none; border-left: 1px solid var(--dtc-line);
  background: transparent; color: var(--dtc-muted); display: grid; place-items: center; cursor: pointer;
}
.dtc-wb-inspect-btn:hover { background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); }

.dtc-wb-edit-mask {
  position: absolute; inset: 0; z-index: 25; background: rgba(8, 5, 14, 0.72);
  display: grid; place-items: center; padding: 18px;
}
.dtc-wb-edit-box {
  width: min(640px, 94%); max-height: 86%; border-radius: 14px;
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface);
  display: flex; flex-direction: column; overflow: hidden; box-shadow: var(--dtc-shadow-lg);
}
.dtc-wbe-head {
  display: flex; align-items: center; gap: 10px; padding: 12px 15px;
  border-bottom: 1px solid var(--dtc-line); background: var(--dtc-card-bg);
}
.dtc-wbe-head strong { margin-right: auto; font-size: 13.5px; color: var(--dtc-gold-hi); }
.dtc-wbe-head span { font-size: 11px; color: var(--dtc-muted); font-family: var(--dtc-font-num); }
.dtc-wbe-body { flex: 1; min-height: 0; padding: 14px 15px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
.dtc-wbe-lab { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: var(--dtc-gold); }
.dtc-wbe-lab.grow { flex: 1; }
.dtc-wbe-lab input,
.dtc-wbe-lab textarea {
  width: 100%; padding: 8px 10px; border-radius: 8px;
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2);
  color: var(--dtc-ink); font-size: 12.5px; font-family: inherit;
}
.dtc-wbe-lab textarea { flex: 1; min-height: 200px; line-height: 1.65; resize: vertical; }
.dtc-wbe-foot {
  display: flex; justify-content: flex-end; gap: 8px; padding: 10px 15px;
  border-top: 1px solid var(--dtc-line); background: var(--dtc-surface-2);
}
.dtc-wb-brand { display: flex; align-items: center; gap: 10px; }
.dtc-wb-crest {
  width: 34px; height: 34px;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  background: linear-gradient(135deg, var(--dtc-gold), var(--dtc-accent)); color: #fff;
  display: grid; place-items: center;
}
.dtc-wb-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; color: var(--dtc-ink); }
.dtc-wb-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }

.dtc-wb-hright { display: flex; align-items: center; gap: 8px; }
.dtc-wb-pill {
  display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 12px;
  border-radius: 999px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2);
  color: var(--dtc-ink); font-size: 11.5px; font-weight: 600; cursor: pointer;
}
.dtc-wb-pill.hot { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }
.dtc-wb-close {
  width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2); color: var(--dtc-ink); display: grid; place-items: center; cursor: pointer;
}

.dtc-wb-telemetry {
  flex: none; padding: 10px 18px; border-bottom: 1px solid var(--dtc-line);
  background: var(--dtc-surface); display: flex; flex-direction: column; gap: 8px;
}
.dtc-wt-stats, .dtc-wt-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.dtc-wt-chip {
  font-size: 11px; color: var(--dtc-muted); padding: 2.5px 9px;
  border-radius: 999px; border: 1px solid var(--dtc-line); background: var(--dtc-surface-2);
}
.dtc-wt-chip strong { font-family: var(--dtc-font-num); color: var(--dtc-ink); }
.dtc-wt-chip.blue strong { color: var(--dtc-sky); }
.dtc-wt-chip.green strong { color: var(--dtc-mint); }
.dtc-wt-chip.lvl-hot { border-color: rgba(238, 125, 141, 0.45); background: var(--dtc-danger-soft); }
.dtc-wt-chip.lvl-hot strong { color: var(--dtc-danger); }

.dtc-wb-act {
  height: 26px; padding: 0 10px; border-radius: 6px;
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-card-bg);
  color: var(--dtc-ink-2); font-size: 11px; font-weight: 600; cursor: pointer;
}
.dtc-wb-act:hover:not(:disabled) { border-color: var(--dtc-gold-hi); color: var(--dtc-ink); }
.dtc-wb-act.primary { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }
.dtc-wb-act:disabled { opacity: 0.4; cursor: default; }
.dtc-wt-auto { margin-left: auto; display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--dtc-muted); cursor: pointer; }

.dtc-wb-nav-row {
  flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 10px 18px 8px; border-bottom: 1px solid var(--dtc-line);
}
.dtc-wb-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.dtc-wb-tab {
  display: inline-flex; align-items: center; gap: 5px; height: 29px; padding: 0 11px;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2);
  color: var(--dtc-muted); font-family: var(--dtc-font-serif); font-size: 11.5px; font-weight: 600; cursor: pointer;
}
.dtc-wb-tab em { font-style: normal; font-family: var(--dtc-font-num); font-size: 10px; color: var(--dtc-gold); }
.dtc-wb-tab.on { border-color: var(--dtc-gold-hi); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-wb-search-box {
  display: flex; align-items: center; gap: 7px; padding: 0 10px; height: 30px;
  border-radius: 8px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2); color: var(--dtc-muted);
}
.dtc-wb-search { width: 170px; border: none; background: transparent; outline: none; color: var(--dtc-ink); font-size: 11.5px; }
.dtc-wb-only { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dtc-ink-2); cursor: pointer; white-space: nowrap; }

.dtc-wb-subfilter {
  flex: none; display: flex; gap: 5px; flex-wrap: wrap; padding: 7px 18px;
  border-bottom: 1px solid var(--dtc-line); background: rgba(0, 0, 0, 0.12);
}
.dtc-sf-chip {
  height: 23px; padding: 0 9px; border-radius: 999px;
  border: 1px solid var(--dtc-line); background: var(--dtc-surface-2);
  color: var(--dtc-muted); font-size: 10.5px; cursor: pointer;
}
.dtc-sf-chip.on { border-color: var(--dtc-gold-hi); background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); font-weight: 600; }

.dtc-wb-list-wrap { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 18px 18px; }
.dtc-wb-empty { text-align: center; padding: 40px 16px; font-size: 12.5px; color: var(--dtc-faint); }
.dtc-wb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px; }

.dtc-wb-card {
  padding: 9px 11px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid var(--dtc-line); background: var(--dtc-card-bg);
  text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 5px;
  transition: border-color 140ms, transform 130ms, background 140ms;
}
.dtc-wb-card:hover { border-color: var(--dtc-gold-hi); transform: translateY(-1px); }
.dtc-wb-card.on { border-color: rgba(111, 216, 180, 0.55); background: linear-gradient(145deg, rgba(63, 138, 116, 0.16), var(--dtc-card-bg)); }
.dtc-wb-card.on.blue { border-color: rgba(142, 188, 226, 0.55); background: linear-gradient(145deg, rgba(79, 123, 158, 0.16), var(--dtc-card-bg)); }

.dtc-wc-top { display: flex; align-items: center; gap: 6px; }
.dtc-wc-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--dtc-faint); }
.dtc-wc-dot.green { background: var(--dtc-mint); box-shadow: 0 0 7px var(--dtc-mint); }
.dtc-wc-dot.blue { background: var(--dtc-sky); box-shadow: 0 0 7px var(--dtc-sky); }
.dtc-wc-name { flex: 1; min-width: 0; font-family: var(--dtc-font-serif); font-size: 12px; color: var(--dtc-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-wc-tag { font-size: 9px; padding: 1px 5px; border-radius: 4px; background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }
.dtc-wc-state { font-size: 10px; font-weight: 700; color: var(--dtc-muted); flex: none; }
.dtc-wb-card.on .dtc-wc-state { color: var(--dtc-mint); }
.dtc-wb-card.on.blue .dtc-wc-state { color: var(--dtc-sky); }

.dtc-wc-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10px; color: var(--dtc-muted); }
.dtc-wc-keys { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-wc-meta em { font-style: normal; font-family: var(--dtc-font-num); flex: none; }
</style>

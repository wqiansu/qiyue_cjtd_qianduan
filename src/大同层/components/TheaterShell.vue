<template>
  <div class="dtc-root">
    <!-- 0. 全视口景深画境底幕（封面与剧场无缝共用同一张呼吸画幕） -->
    <AmbientBackdrop v-if="mode !== 'native'" :backdrop-url="backdropUrl" />

    <!-- 1. 原生聊天模式：顶栏下方轻巧入口 -->
    <button
      v-if="mode === 'native'"
      id="dtc-btn-enter-theater"
      type="button"
      class="dtc-native-entry"
      title="展开爱心情书并步入《此间天地》剧场"
      @click="openFromNative"
    >
      <DtcIcon name="heart" :size="14" />
      <span>打开剧情界面</span>
    </button>

    <!-- 2. 爱心情书 Galgame Title Screen -->
    <LoveLetterCover
      v-if="mode === 'cover'"
      :snapshot="snapshot"
      :auto-enter="autoEnter"
      @enter="enterTheater"
      @return-native="returnNative"
      @toggle-auto-enter="onToggleAutoEnter"
    />

    <!-- 3. 统一精雕 Galgame RP 剧场（零繁杂模式切换） -->
    <template v-if="mode === 'theater'">
      <PortraitRail
        :snapshot="snapshot"
        :selected-key="effectiveActorKey"
        :local-gallery="localGallery"
        @select-actor="onSelectActor"
        @regrant-gallery="onRegrantGallery"
      />

      <AtmosphereHeader
        :snapshot="snapshot"
        :review-pending="reviewPending"
        :region-notice="regionNotice"
        :theme-pref="themePref"
        @open-review="onV1Action('review')"
        @undo-region="onUndoRegion"
        @dismiss-region="onDismissRegion"
        @cycle-theme="cycleTheme"
        @return-native="returnNative"
      />

      <ToolRailDrawer
        :drawer-open="injectDrawerOpen"
        :drawer-width-px="injectDrawerWidth"
        :review-pending="reviewPending"
        :nsfw="nsfw"
        :nsfw-busy="nsfwBusy"
        :show-st-topbar="showStTopbar"
        :theme-pref="themePref"
        @toggle-inject="toggleInjectDrawer"
        @close-drawer="closeInjectDrawer"
        @resize-drawer="onResizeDrawer"
        @v1-action="onV1Action"
        @toggle-nsfw="onToggleNsfw"
        @toggle-st-topbar="toggleStTopbar"
        @cycle-theme="cycleTheme"
        @open-palette="paletteOpen = true"
        @open-cover="openCover"
        @return-native="returnNative"
      />

      <CommandPalette
        v-if="paletteOpen"
        :snapshot="snapshot"
        :commands="paletteCommands"
        @close="paletteOpen = false"
      />

      <DtcNoticeCenter />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import AmbientBackdrop from './AmbientBackdrop.vue';
import DtcIcon from './DtcIcon.vue';
import DtcNoticeCenter from './DtcNoticeCenter.vue';
import LoveLetterCover from './LoveLetterCover.vue';
import PortraitRail from './PortraitRail.vue';
import AtmosphereHeader from './AtmosphereHeader.vue';
import ToolRailDrawer from './ToolRailDrawer.vue';
import type { PaletteCommand } from './CommandPalette.vue';

const CommandPalette = defineAsyncComponent(
  () => import(/* webpackChunkName: "command-palette" */ './CommandPalette.vue'),
);
import { pushDtcNotice } from '../lib/notice-bus';
import {
  createHostShell,
  inferTimeOfDay,
  type HostShellController,
  type ShellMode,
  type ThemePref,
} from '../lib/host-shell';
import {
  actorKey,
  dismissRegionNotice,
  getRegionNotice,
  getReviewPendingCount,
  listAllActors,
  readTheaterSnapshot,
  refreshNsfwState,
  regrantLocalPortraitPermission,
  subscribeTheaterUpdates,
  toggleNsfwQuick,
  triggerV1Panel,
  undoRegionNotice,
  worldField,
  type V1PanelAction,
} from '../lib/theater-state';
import { disposeInjectV2Lifecycle, installInjectV2Lifecycle } from '../lib/inject-v2-store';
import type { LocalGalleryState, NsfwStatusSnapshot, RegionAutoSwitchNotice, WorldSnapshot } from '../lib/v1-bridge';

const host: HostShellController = createHostShell();

const autoEnter = ref(host.getAutoEnter());
const mode = ref<ShellMode>(autoEnter.value ? 'theater' : 'cover');
const showStTopbar = ref(false);
const themePref = ref<ThemePref>(host.getThemePref());

const initialRead = readTheaterSnapshot();
const snapshot = ref<WorldSnapshot>(initialRead.snapshot);
const localGallery = ref<LocalGalleryState>(initialRead.localGallery);
const autoFocusKey = ref<string>(initialRead.autoFocusActorKey);
const manualActorKey = ref<string>('');

const reviewPending = ref<number>(getReviewPendingCount());
const regionNotice = ref<RegionAutoSwitchNotice | null>(getRegionNotice());
const nsfw = ref<NsfwStatusSnapshot | null>(null);
const nsfwBusy = ref(false);

const injectDrawerOpen = ref(false);
const injectDrawerWidth = ref(680);
const paletteOpen = ref(false);

const effectiveActorKey = computed(() => manualActorKey.value || autoFocusKey.value || '__user__');

const backdropUrl = computed(() => {
  const key = effectiveActorKey.value;
  if (key === '__user__') return snapshot.value.user.avatar || snapshot.value.present[0]?.avatar || '';
  const hit = [...snapshot.value.present, ...snapshot.value.absent].find(a => actorKey(a.name, false) === key);
  return hit?.avatar || snapshot.value.present[0]?.avatar || snapshot.value.user.avatar || '';
});

function syncHost() {
  host.setTimeOfDay(inferTimeOfDay(worldField(snapshot.value, '时间')));
  host.setThemePref(themePref.value);
  host.setShowStTopbar(showStTopbar.value);
  host.applyMode(mode.value);
}

function refreshLiveState() {
  const next = readTheaterSnapshot();
  snapshot.value = next.snapshot;
  localGallery.value = next.localGallery;
  autoFocusKey.value = next.autoFocusActorKey;
  reviewPending.value = getReviewPendingCount();
  regionNotice.value = getRegionNotice();
  host.setTimeOfDay(inferTimeOfDay(worldField(next.snapshot, '时间')));
}

function enterTheater() {
  mode.value = 'theater';
  syncHost();
  refreshLiveState();
}

function openCover() {
  injectDrawerOpen.value = false;
  paletteOpen.value = false;
  mode.value = 'cover';
  syncHost();
}

function openFromNative() {
  refreshLiveState();
  mode.value = autoEnter.value ? 'theater' : 'cover';
  syncHost();
}

function returnNative() {
  injectDrawerOpen.value = false;
  paletteOpen.value = false;
  mode.value = 'native';
  syncHost();
}

function onToggleAutoEnter(val: boolean) {
  autoEnter.value = val;
  host.setAutoEnter(val);
}

function onSelectActor(key: string) {
  manualActorKey.value = key;
}

async function onRegrantGallery() {
  const ok = await regrantLocalPortraitPermission(snapshot.value);
  if (ok) refreshLiveState();
}

function toggleStTopbar() {
  showStTopbar.value = !showStTopbar.value;
  host.setShowStTopbar(showStTopbar.value);
}

function cycleTheme() {
  const order: ThemePref[] = ['dark', 'light', 'auto'];
  const next = order[(order.indexOf(themePref.value) + 1) % order.length];
  themePref.value = next;
  host.setThemePref(next);
  const label = next === 'dark' ? '绯夜星穹（暗金歌剧院）' : next === 'light' ? '暖瓷鎏金（昼瓷画册）' : '随天时自动切换';
  pushDtcNotice({ kind: 'info', message: `已切换至：${label}` });
}

function toggleInjectDrawer() {
  injectDrawerOpen.value = !injectDrawerOpen.value;
}

function closeInjectDrawer() {
  injectDrawerOpen.value = false;
}

function onResizeDrawer(px: number) {
  injectDrawerWidth.value = px;
}

function onV1Action(action: V1PanelAction) {
  triggerV1Panel(action);
}

async function onToggleNsfw() {
  if (nsfwBusy.value) return;
  nsfwBusy.value = true;
  try {
    const res = await toggleNsfwQuick();
    if (res) {
      nsfw.value = res;
      pushDtcNotice({
        kind: 'success',
        message: res.enabledCount > 0 ? `成人条目已开启（${res.enabledCount} 条）` : '已切换为全年龄纯爱模式',
      });
    }
  } finally {
    nsfwBusy.value = false;
  }
}

async function onUndoRegion() {
  await undoRegionNotice();
  regionNotice.value = getRegionNotice();
}

function onDismissRegion() {
  dismissRegionNotice();
  regionNotice.value = null;
}

const paletteCommands = computed<PaletteCommand[]>(() => {
  const cmds: PaletteCommand[] = [
    { id: 'act:inject', category: '工作台', label: '打开/收起注入台 V2', keywords: 'zhuru inject prompt', run: toggleInjectDrawer },
    { id: 'act:world', category: '工作台', label: '打开世界平板（20 应用）', keywords: 'world phone wechat forum', run: () => onV1Action('world') },
    { id: 'act:map', category: '工作台', label: '打开地点名册与舆图', keywords: 'map roster location', run: () => onV1Action('map') },
    { id: 'act:wb', category: '工作台', label: '打开世界书绿灯触发控制台', keywords: 'worldbook lorebook green', run: () => onV1Action('wb') },
    { id: 'act:review', category: '工作台', label: '打开变量审核中心', keywords: 'review mvu diff snapshot', run: () => onV1Action('review') },
    { id: 'act:gallery', category: '工作台', label: '打开本地图库管理', keywords: 'gallery image portrait', run: () => onV1Action('gallery') },
    { id: 'act:main', category: '工作台', label: '打开角色总览主面板', keywords: 'status main modal', run: () => onV1Action('main') },
    { id: 'act:appearance', category: '工作台', label: '打开外观设置', keywords: 'theme appearance color', run: () => onV1Action('appearance') },
    { id: 'view:topbar', category: '系统', label: showStTopbar.value ? '隐藏酒馆原生顶栏' : '显出酒馆原生顶栏', keywords: 'topbar settings api preset', run: toggleStTopbar },
    { id: 'view:theme', category: '系统', label: '切换粉白釉瓷 / 夜瓷暗调 / 随天时', keywords: 'dark light night theme', run: cycleTheme },
    { id: 'view:cover', category: '系统', label: '重看爱心情书封面', keywords: 'cover letter envelope', run: openCover },
    { id: 'view:native', category: '系统', label: '返回酒馆原生聊天界面', keywords: 'native exit return chat', run: returnNative },
  ];
  for (const item of listAllActors(snapshot.value)) {
    const a = item.actor;
    const hint = a.headline.map(h => h.value).filter(Boolean).join(' · ');
    cmds.push({
      id: `actor:${item.key}`,
      category: item.isUser ? '主角' : a.present ? '在场' : '离场',
      label: `切换画境人物：${a.name}`,
      hint,
      keywords: `${a.name} ${hint}`,
      run: () => onSelectActor(item.key),
    });
  }
  return cmds;
});

function onKeydown(e: KeyboardEvent) {
  if (mode.value === 'theater' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    e.stopPropagation();
    paletteOpen.value = !paletteOpen.value;
    return;
  }
  if (e.key === 'Escape') {
    if (paletteOpen.value) {
      e.preventDefault();
      e.stopPropagation();
      paletteOpen.value = false;
      return;
    }
    if (injectDrawerOpen.value) {
      e.preventDefault();
      e.stopPropagation();
      closeInjectDrawer();
    }
  }
}

let unsubUpdates: (() => void) | null = null;

onMounted(() => {
  installInjectV2Lifecycle();
  syncHost();
  refreshLiveState();
  void refreshNsfwState().then(res => {
    if (res) nsfw.value = res;
  });
  unsubUpdates = subscribeTheaterUpdates(refreshLiveState);
  host.parentDoc.addEventListener('keydown', onKeydown, true);
});

onBeforeUnmount(() => {
  unsubUpdates?.();
  host.parentDoc.removeEventListener('keydown', onKeydown, true);
  disposeInjectV2Lifecycle();
  host.dispose();
});
</script>

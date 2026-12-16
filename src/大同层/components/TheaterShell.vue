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

    <!-- 3. 统一精雕 Galgame RP 剧场（100% 独立运行，完整承载原悬浮球 V1 全量功能） -->
    <template v-if="mode === 'theater'">
      <div
        v-if="narrowRailOpen"
        class="dtc-narrow-mask"
        aria-hidden="true"
        @pointerdown="narrowRailOpen = false"
      ></div>

      <PortraitRail
        ref="portraitRailRef"
        :snapshot="snapshot"
        :selected-key="effectiveActorKey"
        :local-gallery="localGallery"
        :pinned="actorPinned"
        :narrow-open="narrowRailOpen"
        @select-actor="onSelectActor"
        @regrant-gallery="onRegrantGallery"
        @toggle-pin="onTogglePin"
        @changed="refreshLiveState"
      />

      <AtmosphereHeader
        :snapshot="snapshot"
        :review-pending="reviewPending"
        :region-notice="regionNotice"
        :theme-pref="themePref"
        :pure-reading="pureReading"
        :narrow-rail-open="narrowRailOpen"
        @open-review="openStandaloneModal('review')"
        @undo-region="onUndoRegion"
        @dismiss-region="onDismissRegion"
        @cycle-theme="cycleTheme"
        @toggle-pure-reading="togglePureReading"
        @toggle-narrow-rail="narrowRailOpen = !narrowRailOpen"
        @select-actor="onSelectActor"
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
        @tool-action="onToolAction"
        @toggle-nsfw="onToggleNsfw"
        @toggle-st-topbar="toggleStTopbar"
        @cycle-theme="cycleTheme"
        @open-palette="paletteOpen = true"
        @open-cover="openCover"
        @return-native="returnNative"
      />

      <!-- 长对话快速楼层导航（轻盈悬浮于右侧浮翼下方） -->
      <nav id="dtc-floor-nav" class="dtc-floor-nav" aria-label="剧情楼层快捷跳转">
        <button
          id="dtc-nav-top"
          type="button"
          class="dtc-fnav-btn"
          title="回到首楼开篇"
          @click="host.scrollChatToTop()"
        >
          <DtcIcon name="arrow-up" :size="14" />
        </button>
        <button
          id="dtc-nav-bottom"
          type="button"
          class="dtc-fnav-btn"
          title="直达最新楼层"
          @click="host.scrollChatToBottom()"
        >
          <DtcIcon name="arrow-down" :size="14" />
        </button>
      </nav>

      <!-- 按需懒加载独立模态框群（全与主容器同级挂载，规避 backdrop-filter 包含块限制） -->
      <DtcCastOverviewModal
        v-if="activeModal === 'cast'"
        :snapshot="snapshot"
        @close="activeModal = null"
        @changed="refreshLiveState"
        @select-actor="onSelectActor"
        @open-archive="onOpenActorArchive"
      />

      <DtcReviewModal
        v-if="activeModal === 'review'"
        @close="activeModal = null"
        @changed="refreshLiveState"
      />

      <DtcGalleryModal
        v-if="activeModal === 'gallery'"
        :extra-npc-names="allNpcNames"
        @close="activeModal = null"
        @updated="refreshLiveState"
      />

      <DtcWorldbookModal
        v-if="activeModal === 'wb'"
        :snapshot="snapshot"
        :initial-tab="wbInitialTab"
        @close="activeModal = null"
        @nsfw-changed="nsfw = $event"
      />

      <DtcMapRosterModal
        v-if="activeModal === 'map'"
        :snapshot="snapshot"
        @close="activeModal = null"
      />

      <DtcReadingSettingsModal
        v-if="activeModal === 'reading'"
        :prefs="readingPrefs"
        :theme-pref="themePref"
        :pure-reading="pureReading"
        @close="activeModal = null"
        @update-prefs="onUpdateReadingPrefs"
        @set-theme="setThemeDirect"
        @toggle-pure-reading="togglePureReading"
      />

      <DtcAssetsStashModal
        v-if="activeModal === 'assets'"
        :snapshot="snapshot"
        :initial-kind="assetsInitialKind"
        @close="activeModal = null"
        @changed="refreshLiveState"
      />

      <DtcSummarizeModal
        v-if="activeModal === 'summarize'"
        @close="activeModal = null"
      />

      <DtcActivationModal
        v-if="activeModal === 'activation'"
        :initial-tab="activationInitialTab"
        @close="activeModal = null"
      />

      <DtcInitStudioModal
        v-if="activeModal === 'init'"
        :snapshot="snapshot"
        @close="activeModal = null"
        @changed="refreshLiveState"
      />

      <DtcAiConfigModal
        v-if="activeModal === 'ai-config'"
        :initial-tab="aiConfigInitialTab"
        @close="activeModal = null"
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
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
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
const DtcCastOverviewModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "cast-overview" */ './DtcCastOverviewModal.vue'),
);
const DtcReviewModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "review-modal" */ './DtcReviewModal.vue'),
);
const DtcGalleryModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "gallery-modal" */ './DtcGalleryModal.vue'),
);
const DtcWorldbookModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "wb-console-modal" */ './DtcWorldbookModal.vue'),
);
const DtcMapRosterModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "map-roster-modal" */ './DtcMapRosterModal.vue'),
);
const DtcReadingSettingsModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "reading-settings" */ './DtcReadingSettingsModal.vue'),
);
const DtcAssetsStashModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "assets-stash-modal" */ './DtcAssetsStashModal.vue'),
);
const DtcSummarizeModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "summarize-modal" */ './DtcSummarizeModal.vue'),
);
const DtcActivationModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "activation-modal" */ './DtcActivationModal.vue'),
);
const DtcInitStudioModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "init-studio-modal" */ './DtcInitStudioModal.vue'),
);
const DtcAiConfigModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "ai-config-modal" */ './DtcAiConfigModal.vue'),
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
  applyReadingPrefs,
  clearReadingPrefsFromDoc,
  loadReadingPrefs,
  saveReadingPrefs,
  type ReadingPrefs,
} from '../lib/reading-prefs';
import {
  actorKey,
  dismissRegionNotice,
  disposeStandaloneWorldTabletIfLoaded,
  getRegionNotice,
  getReviewPendingCount,
  initStandaloneEngines,
  listAllActors,
  openWorldTabletStandalone,
  readTheaterSnapshot,
  refreshNsfwState,
  regrantLocalPortraitPermission,
  subscribeTheaterUpdates,
  syncStandaloneEnginesOnUpdate,
  toggleNsfwQuick,
  undoRegionNotice,
  worldField,
  type DtcToolAction,
} from '../lib/theater-state';
import { disposeInjectV2Lifecycle, installInjectV2Lifecycle } from '../lib/inject-v2-store';
import type {
  LocalGalleryState,
  ManagedKind,
  NsfwStatusSnapshot,
  RegionAutoSwitchNotice,
  WorldSnapshot,
} from '../lib/v1-bridge';

type StandaloneModalId =
  | null
  | 'cast'
  | 'review'
  | 'gallery'
  | 'wb'
  | 'map'
  | 'reading'
  | 'assets'
  | 'summarize'
  | 'activation'
  | 'init'
  | 'ai-config';
type WbTabId = 'locations' | 'festivals' | 'events' | 'dlc' | 'chars';
type DeckId = 'emotion' | 'attrs' | 'body' | 'wardrobe' | 'bag' | 'skills';

const host: HostShellController = createHostShell();
const portraitRailRef = ref<InstanceType<typeof PortraitRail> | null>(null);

const autoEnter = ref(host.getAutoEnter());
const mode = ref<ShellMode>(autoEnter.value ? 'theater' : 'cover');
const showStTopbar = ref(false);
const pureReading = ref(host.getPureReading());
const narrowRailOpen = ref(false);
const themePref = ref<ThemePref>(host.getThemePref());
const readingPrefs = ref<ReadingPrefs>(loadReadingPrefs());

const initialRead = readTheaterSnapshot();
const snapshot = ref<WorldSnapshot>(initialRead.snapshot);
const localGallery = ref<LocalGalleryState>(initialRead.localGallery);
const autoFocusKey = ref<string>(initialRead.autoFocusActorKey);
const manualActorKey = ref<string>('');
const actorPinned = ref<boolean>(false);

const reviewPending = ref<number>(getReviewPendingCount());
const regionNotice = ref<RegionAutoSwitchNotice | null>(getRegionNotice());
const nsfw = ref<NsfwStatusSnapshot | null>(null);
const nsfwBusy = ref(false);

const injectDrawerOpen = ref(false);
const injectDrawerWidth = ref(680);
const paletteOpen = ref(false);
const activeModal = ref<StandaloneModalId>(null);
const wbInitialTab = ref<WbTabId>('locations');
const assetsInitialKind = ref<ManagedKind>('location');
const activationInitialTab = ref<'live' | 'inspect'>('live');
const aiConfigInitialTab = ref<'api' | 'prompts'>('api');

const effectiveActorKey = computed(() => {
  if (actorPinned.value && manualActorKey.value) return manualActorKey.value;
  return manualActorKey.value || autoFocusKey.value || '__user__';
});

const allNpcNames = computed(() =>
  [...snapshot.value.present, ...snapshot.value.absent].map(a => a.name).filter(Boolean),
);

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
  host.setPureReading(pureReading.value);
  applyReadingPrefs(host.parentDoc, readingPrefs.value);
  host.applyMode(mode.value);
}

function refreshLiveState() {
  const next = readTheaterSnapshot();
  snapshot.value = next.snapshot;
  localGallery.value = next.localGallery;
  if (next.autoFocusActorKey !== autoFocusKey.value) {
    autoFocusKey.value = next.autoFocusActorKey;
    if (!actorPinned.value) {
      manualActorKey.value = '';
    }
  }
  syncStandaloneEnginesOnUpdate(next.snapshot);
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
  narrowRailOpen.value = false;
  activeModal.value = null;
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
  narrowRailOpen.value = false;
  activeModal.value = null;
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

function onOpenActorArchive(key: string, openEdit: boolean) {
  manualActorKey.value = key;
  void nextTick(() => {
    portraitRailRef.value?.openArchive('overview', openEdit);
  });
}

function onTogglePin() {
  actorPinned.value = !actorPinned.value;
  if (actorPinned.value) {
    manualActorKey.value = effectiveActorKey.value;
    pushDtcNotice({ kind: 'info', message: '已锁定当前人物视角，新楼层将保持聚焦此角色' });
  } else {
    manualActorKey.value = '';
    pushDtcNotice({ kind: 'info', message: '已恢复自动跟随最新发言角色' });
  }
}

async function onRegrantGallery() {
  const ok = await regrantLocalPortraitPermission(snapshot.value);
  if (ok) refreshLiveState();
}

function toggleStTopbar() {
  showStTopbar.value = !showStTopbar.value;
  host.setShowStTopbar(showStTopbar.value);
}

function togglePureReading() {
  pureReading.value = !pureReading.value;
  host.setPureReading(pureReading.value);
  pushDtcNotice({
    kind: 'info',
    message: pureReading.value ? '已进入专注阅读模式（左栏已收起）' : '已展开左侧人物光锥殿堂',
  });
}

function setThemeDirect(next: ThemePref) {
  themePref.value = next;
  host.setThemePref(next);
  const label = next === 'dark' ? '绯夜星穹（暗金歌剧院）' : next === 'light' ? '暖瓷鎏金（昼瓷画册）' : '随天时自动切换';
  pushDtcNotice({ kind: 'info', message: `已切换至：${label}` });
}

function cycleTheme() {
  const order: ThemePref[] = ['dark', 'light', 'auto'];
  const next = order[(order.indexOf(themePref.value) + 1) % order.length];
  setThemeDirect(next);
}

function onUpdateReadingPrefs(next: ReadingPrefs) {
  readingPrefs.value = next;
  saveReadingPrefs(next);
  applyReadingPrefs(host.parentDoc, next);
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

function openStandaloneModal(id: Exclude<StandaloneModalId, null>, wbTab?: WbTabId) {
  if (id === 'wb') wbInitialTab.value = wbTab || 'locations';
  activeModal.value = id;
}

function jumpShrineDeck(deck: DeckId) {
  if (pureReading.value) {
    pureReading.value = false;
    host.setPureReading(false);
  }
  portraitRailRef.value?.setDeck(deck);
}

function onToolAction(action: DtcToolAction) {
  switch (action) {
    case 'world':
      void openWorldTabletStandalone(refreshLiveState);
      return;
    case 'main':
      openStandaloneModal('cast');
      return;
    case 'review':
      openStandaloneModal('review');
      return;
    case 'gallery':
      openStandaloneModal('gallery');
      return;
    case 'wb':
      openStandaloneModal('wb', 'locations');
      return;
    case 'calendar':
      openStandaloneModal('wb', 'festivals');
      return;
    case 'map':
      openStandaloneModal('map');
      return;
    case 'appearance':
      openStandaloneModal('reading');
      return;
    case 'assets':
      assetsInitialKind.value = 'location';
      openStandaloneModal('assets');
      return;
    case 'events':
      assetsInitialKind.value = 'event';
      openStandaloneModal('assets');
      return;
    case 'dlcs':
      assetsInitialKind.value = 'dlc';
      openStandaloneModal('assets');
      return;
    case 'stash':
      assetsInitialKind.value = 'stash-item';
      openStandaloneModal('assets');
      return;
    case 'summarize':
      openStandaloneModal('summarize');
      return;
    case 'activation':
      activationInitialTab.value = 'live';
      openStandaloneModal('activation');
      return;
    case 'wb-inspector':
      activationInitialTab.value = 'inspect';
      openStandaloneModal('activation');
      return;
    case 'init':
      openStandaloneModal('init');
      return;
    case 'api':
      aiConfigInitialTab.value = 'api';
      openStandaloneModal('ai-config');
      return;
    case 'prompts':
      aiConfigInitialTab.value = 'prompts';
      openStandaloneModal('ai-config');
      return;
  }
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
    { id: 'act:inject', category: '工作台', icon: 'bolt', shortcut: '抽屉', label: '打开/收起注入台 V2', keywords: 'zhuru inject prompt', run: toggleInjectDrawer },
    { id: 'act:world', category: '工作台', icon: 'globe', shortcut: '20 应用', label: '打开世界平板（独立运行）', keywords: 'world phone wechat forum', run: () => onToolAction('world') },
    { id: 'act:main', category: '工作台', icon: 'layers', shortcut: '群像', label: '打开群像角色总览与在场编排台', keywords: 'status cast overview main modal', run: () => onToolAction('main') },
    { id: 'act:map', category: '工作台', icon: 'map', shortcut: '九域', label: '打开云海名册与星图舆览', keywords: 'map roster location', run: () => onToolAction('map') },
    { id: 'act:wb', category: '工作台', icon: 'scroll', shortcut: '绿灯', label: '打开世界书触发与防爆控台', keywords: 'worldbook lorebook green', run: () => onToolAction('wb') },
    { id: 'act:calendar', category: '工作台', icon: 'sun', shortcut: '历法', label: '打开历法节日同步页', keywords: 'calendar festival date', run: () => onToolAction('calendar') },
    { id: 'act:review', category: '工作台', icon: 'bell', shortcut: reviewPending.value ? `${reviewPending.value} 待审` : 'MVU', label: '打开变量审核与快照中心', keywords: 'review mvu diff snapshot', run: () => onToolAction('review') },
    { id: 'act:gallery', category: '工作台', icon: 'gallery', shortcut: '图库', label: '打开本地角色图库管理', keywords: 'gallery image portrait', run: () => onToolAction('gallery') },
    { id: 'act:reading', category: '工作台', icon: 'sliders', shortcut: '排版', label: '打开外观与阅读排版设置', keywords: 'theme appearance font reading', run: () => onToolAction('appearance') },
    { id: 'suite:assets', category: '工坊', icon: 'map', shortcut: '资产', label: '打开世界资产库（地点 / 事件簿 / DLC）', keywords: 'assets locations events dlc managed', run: () => onToolAction('assets') },
    { id: 'suite:stash', category: '工坊', icon: 'bag', shortcut: '收纳', label: '打开跨存档储物间与导入导出', keywords: 'stash vault import export', run: () => onToolAction('stash') },
    { id: 'suite:summarize', category: '工坊', icon: 'spark', shortcut: 'AI', label: '打开 AI 剧情总结与记忆提炼中心', keywords: 'ai summarize summary memory refine', run: () => onToolAction('summarize') },
    { id: 'suite:activation', category: '工坊', icon: 'eye', shortcut: '监控', label: '打开世界书实时激活监控', keywords: 'activation monitor token trigger', run: () => onToolAction('activation') },
    { id: 'suite:init', category: '工坊', icon: 'status', shortcut: '体检', label: '打开初始化体检与可视化编辑器', keywords: 'init manager seed visual editor', run: () => onToolAction('init') },
    { id: 'suite:api', category: '工坊', icon: 'bolt', shortcut: '接口', label: '打开独立副 API 设置与测速', keywords: 'api settings endpoint key', run: () => onToolAction('api') },
    { id: 'suite:prompts', category: '工坊', icon: 'scroll', shortcut: '模板', label: '打开提示词模板设置中心', keywords: 'prompt settings template composer', run: () => onToolAction('prompts') },
    { id: 'suite:wbi', category: '工坊', icon: 'diamond', shortcut: '检视', label: '打开世界书深度检视器', keywords: 'worldbook inspector detail', run: () => onToolAction('wb-inspector') },
    { id: 'deck:emotion', category: '殿堂', icon: 'heart', label: '切至左侧页签：心声 / 档案', keywords: 'tab heart dossier', run: () => jumpShrineDeck('emotion') },
    { id: 'deck:attrs', category: '殿堂', icon: 'star', label: '切至左侧页签：十维属性星盘', keywords: 'tab attrs radar', run: () => jumpShrineDeck('attrs') },
    { id: 'deck:body', category: '殿堂', icon: 'status', label: '切至左侧页签：状态与身姿体态', keywords: 'tab status body buff', run: () => jumpShrineDeck('body') },
    { id: 'deck:wardrobe', category: '殿堂', icon: 'top', label: '切至左侧页签：衣橱图鉴', keywords: 'tab wardrobe clothes', run: () => jumpShrineDeck('wardrobe') },
    { id: 'deck:bag', category: '殿堂', icon: 'bag', label: '切至左侧页签：随身行囊', keywords: 'tab bag inventory', run: () => jumpShrineDeck('bag') },
    { id: 'deck:skills', category: '殿堂', icon: 'skills', label: '切至左侧页签：修为技艺', keywords: 'tab skills grimoire', run: () => jumpShrineDeck('skills') },
    { id: 'view:focus', category: '阅读', icon: 'eye', shortcut: 'Alt+F', label: pureReading.value ? '展开左侧角色殿堂' : '切换专注阅读模式（收起左栏）', keywords: 'focus pure reading collapse', run: togglePureReading },
    { id: 'view:pin', category: '阅读', icon: 'pin', label: actorPinned.value ? '解除角色视角锁定（恢复自动跟随）' : '锁定当前画境角色（不随新回复切换）', keywords: 'pin lock actor', run: onTogglePin },
    { id: 'view:top', category: '阅读', icon: 'arrow-up', label: '滚动至首楼开篇', keywords: 'scroll top first floor', run: () => host.scrollChatToTop() },
    { id: 'view:bottom', category: '阅读', icon: 'arrow-down', label: '直达最新楼层底部', keywords: 'scroll bottom latest floor', run: () => host.scrollChatToBottom() },
    { id: 'view:topbar', category: '系统', icon: 'sliders', label: showStTopbar.value ? '隐藏酒馆原生顶栏' : '显出酒馆原生顶栏', keywords: 'topbar settings api preset', run: toggleStTopbar },
    { id: 'view:theme', category: '系统', icon: 'moon', label: '切换绯夜星穹 / 暖瓷鎏金 / 随天时', keywords: 'dark light night theme', run: cycleTheme },
    { id: 'view:cover', category: '系统', icon: 'envelope', label: '重看爱心情书封面', keywords: 'cover letter envelope', run: openCover },
    { id: 'view:native', category: '系统', icon: 'return', label: '返回酒馆原生聊天界面', keywords: 'native exit return chat', run: returnNative },
  ];
  for (const item of listAllActors(snapshot.value)) {
    const a = item.actor;
    const hint = a.headline.map(h => h.value).filter(Boolean).join(' · ');
    cmds.push({
      id: `actor:${item.key}`,
      category: item.isUser ? '主角' : a.present ? '在场' : '离场',
      icon: item.isUser ? 'crown' : 'star',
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
  if (mode.value === 'theater' && e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    e.stopPropagation();
    togglePureReading();
    return;
  }
  if (e.key === 'Escape') {
    if (paletteOpen.value) {
      e.preventDefault();
      e.stopPropagation();
      paletteOpen.value = false;
      return;
    }
    if (activeModal.value) {
      e.preventDefault();
      e.stopPropagation();
      activeModal.value = null;
      return;
    }
    if (narrowRailOpen.value) {
      e.preventDefault();
      e.stopPropagation();
      narrowRailOpen.value = false;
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
  initStandaloneEngines(snapshot.value, refreshLiveState);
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
  disposeStandaloneWorldTabletIfLoaded();
  clearReadingPrefsFromDoc(host.parentDoc);
  host.dispose();
});
</script>

<style scoped lang="scss">
.dtc-narrow-mask {
  position: fixed;
  inset: 0;
  z-index: 2510;
  background: rgba(8, 5, 14, 0.56);
}

.dtc-floor-nav {
  position: fixed;
  right: 14px;
  bottom: 24px;
  z-index: 2440;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 5px;
  border-radius: 14px;
  background: var(--dtc-panel-bg);
  -webkit-backdrop-filter: blur(18px) saturate(1.16);
  backdrop-filter: blur(18px) saturate(1.16);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-md);
}

.dtc-fnav-btn {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dtc-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background 150ms, color 150ms, border-color 150ms, transform 140ms;
}
.dtc-fnav-btn:hover {
  background: var(--dtc-accent-soft);
  border-color: var(--dtc-gold-line);
  color: var(--dtc-accent-ink);
  transform: translateY(-1px);
}
</style>

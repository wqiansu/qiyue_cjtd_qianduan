/**
 * 大同层 → 前端悬浮球V1 只读复用适配层
 *
 * 约束：绝不修改 src/前端悬浮球V1 内任何文件；
 * 所有跨目录复用集中收口于本文件，便于阶段 3 按需分包与边界审计。
 */

export {
  getRoot,
  getTavernChatId,
  safeGetVariables,
  safeUpdateVariablesWith,
  safeGetWorldbook,
  safeUpdateWorldbookWith,
  getMvu,
} from '../../前端悬浮球V1/lib/tavern-api';

export {
  buildFullWorldSnapshot,
  emptySnapshot,
  type WorldSnapshot,
  type SnapActor,
  type SnapClothing,
  type SnapItem,
  type SnapSkill,
  type SnapStatus,
  type SnapCount,
  type SnapAttr,
  type SnapMetric,
  type SnapKV,
} from '../../前端悬浮球V1/status-bar-snapshot';

export {
  parsePart,
  partGroup,
  GROUP_ORDER,
  type PartGroup,
} from '../../前端悬浮球V1/lib/body-parts';

export {
  getLocalGalleryState,
  getLocalGalleryConfig,
  saveLocalGalleryConfig,
  initLocalGallery,
  supportsDirectoryPicker,
  pickLocalGalleryDirectory,
  regrantPickedDirectoryPermission,
  buildCharacterFolderStructure,
  clearLocalThumbCache,
  listScannedLocalCharacters,
  getLocalPrimaryAvatarUrl,
  getLocalGalleryCount,
  getLocalGalleryPage,
  resolveLocalFullImageUrl,
  type LocalGalleryMode,
  type LocalGalleryConfig,
  type LocalGalleryState,
  type LocalGalleryPageItem,
} from '../../前端悬浮球V1/lib/local-gallery';

export {
  configureReview,
  collectStatDataChange,
  getPendingCount,
  getReviewQueue,
  getPendingItems,
  approveAllPending,
  rejectAllPending,
  applyReviewItem,
  getSnapshots,
  restoreSnapshot,
  deleteSnapshot,
  clearAll as clearAllReviewData,
  subscribeReview,
  type ReviewItem,
  type SnapshotItem,
} from '../../前端悬浮球V1/lib/variable-review';

export {
  resolveActiveBoundWorldbook,
  inspectNsfwStatus,
  toggleNsfwMode,
  type NsfwStatusSnapshot,
} from '../../前端悬浮球V1/modules/nsfw-toggle';

export {
  getLocationWbSyncConfig,
  saveLocationWbSyncConfig,
  getActiveRegionSwitchNotice,
  undoLastRegionAutoSwitch,
  dismissRegionSwitchNotice,
  syncLocationWorldbookForPlace,
  type LocationWbSyncConfig,
  type RegionAutoSwitchNotice,
} from '../../前端悬浮球V1/lib/world/location-wb-sync';

export {
  syncCalendarWorldbookForDate,
  type CalendarWbSyncResult,
} from '../../前端悬浮球V1/lib/world/calendar-wb-sync';

export {
  allRegionGeo,
  mapNodes,
  type MapRegionGeo,
  type MapNode,
} from '../../前端悬浮球V1/lib/world/map-geo';

export { clearEntryCache } from '../../前端悬浮球V1/lib/world/worldbook';

export {
  listInjectPlans,
  effectiveSegments,
  buildSingleSegmentPayload,
  listPersistMounts,
  upsertPersistMount,
  updatePersistMount,
  removePersistMount,
  rehydratePersistMounts,
  getPersistDefaults,
  setPersistDefaults,
  addCustomSeg,
  removeCustomSeg,
  syncAppWorldbookSegments,
  undoLastAppWorldbookBatch,
  recordFloorEmbed,
  removeFloorLedger,
  type InjectPlanDef,
  type InjectSegmentDef,
  type PersistMount,
  type PersistRole,
  type SegmentKind,
} from '../../前端悬浮球V1/lib/world/inject-plan';

export {
  chatGenerate,
  readTavernFloors,
  getTavernFloorCount,
  injectWorldPersistent,
  uninjectWorld,
  getPersistentInjectSnapshot,
} from '../../前端悬浮球V1/lib/world/ai-chat';

export {
  MANAGED_CFG,
  TAG_COLOR_PALETTE,
  type ManagedKind,
  type AiSummaryPromptKind,
} from '../../前端悬浮球V1/lib/config';

export {
  getManagedItems,
  ensureManagedKindInitialized,
  addManagedItem,
  deleteManagedItem,
  toggleFavorite,
  toggleLock,
  copyManagedItem,
  loadTags,
  addTag,
  deleteTag,
  addItemTag,
  removeItemTag,
  saveManagedOverrides,
  resetManagedMemoryCache,
  type ManagedItemV2,
  type Tag as ManagedTag,
} from '../../前端悬浮球V1/lib/managed-store';

export {
  getAiStyleList,
  getAiStyleId,
  setAiStyleId,
  getAiStyleSuffix,
  type AiStyle,
} from '../../前端悬浮球V1/lib/ai-summary-store';

export {
  getAllPrompts,
  savePrompt,
  deletePrompt,
  resetBuiltin,
  type PromptEntry,
} from '../../前端悬浮球V1/lib/prompt-registry';

export {
  INIT_CARD_KINDS,
  getInitCards,
  getInitCardCount,
  type InitCardKind,
} from '../../前端悬浮球V1/lib/init-cards';

export {
  appendToInputDraft,
  undoInputDraft,
  type InputDraftResult,
} from '../../前端悬浮球V1/lib/world/input-draft-inject';

export {
  listAssistantMessages,
  listChatEmbeddedExtras,
  appendToPreviousMessageTail,
  editMessageTailExtra,
  removeMessageTailExtra,
  scrollToChatFloor,
  type AssistantFloorSummary,
  type ChatEmbeddedExtra,
} from '../../前端悬浮球V1/lib/world/message-tail-inject';

export {
  listSyncEntries,
  setSyncEntryEnabled,
  deleteSyncEntry,
  getSyncEntryContent,
  updateSyncEntryContent,
  type WbSyncEntryLite,
} from '../../前端悬浮球V1/lib/world/wb-sync';

export { createInjectBatch, contentHash } from '../../前端悬浮球V1/lib/world/inject-batch';

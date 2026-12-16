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
  getLocalPrimaryAvatarUrl,
  getLocalGalleryCount,
  getLocalGalleryPage,
  regrantPickedDirectoryPermission,
  resolveLocalFullImageUrl,
  type LocalGalleryState,
  type LocalGalleryPageItem,
} from '../../前端悬浮球V1/lib/local-gallery';

export {
  getPendingCount,
  subscribeReview,
} from '../../前端悬浮球V1/lib/variable-review';

export {
  inspectNsfwStatus,
  toggleNsfwMode,
  type NsfwStatusSnapshot,
} from '../../前端悬浮球V1/modules/nsfw-toggle';

export {
  getActiveRegionSwitchNotice,
  undoLastRegionAutoSwitch,
  dismissRegionSwitchNotice,
  type RegionAutoSwitchNotice,
} from '../../前端悬浮球V1/lib/world/location-wb-sync';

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
  injectWorldPersistent,
  uninjectWorld,
  getPersistentInjectSnapshot,
} from '../../前端悬浮球V1/lib/world/ai-chat';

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

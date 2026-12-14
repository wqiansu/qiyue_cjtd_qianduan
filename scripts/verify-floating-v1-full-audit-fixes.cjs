'use strict';
/**
 * Permanent anti-regression suite for Batch 1 (P0 + UI/CSS/Icons P1)
 * and Batch 2 (Core/Stash/Review/World P1) full-codebase audit fixes.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../src/前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// =========================================================================
// Batch 1: P0 + UI/CSS/Icons P1
// =========================================================================

// P0-1: 02-tokens.css & 03-fonts.css must NOT shadow :root --pw-* tokens on descendant roots
const css02 = read('styles/02-tokens.css');
const css03 = read('styles/03-fonts.css');
assert.match(css02, /^:root\s*\{/m, '02-tokens.css must declare default tokens on :root');
assert.doesNotMatch(css02, /:where\(:root,\s*\.th-status-wrapper/, '02-tokens.css must not shadow :root tokens on descendant surfaces');
assert.doesNotMatch(css03, /--pw-font-display\s*:/, '03-fonts.css must not re-declare --pw-font-display on descendant roots');
assert.match(css02, /\[data-motion="off"\][^}]*\.th-modal-overlay[^}]*\.th-tap-overlay/, '02-tokens.css [data-motion="off"] must cover .th-modal-overlay and .th-tap-overlay');

// P0-2: status-bar-init.ts [data-add-trigger] must accept portaled .th-modal-overlay (Modal 1)
const sbi = read('status-bar-init.ts');
assert.match(sbi, /inOwned\s*=\s*!!trigger\s*&&\s*\(!!gw\(\)\?\.contains\(trigger\)\s*\|\|\s*!!qs\('\.th-modal-overlay'\)\?\.contains\(trigger\)/,
  'status-bar-init.ts [data-add-trigger] must accept triggers inside portaled .th-modal-overlay');

// P1-1: stripFa() must handle <i> tags with extra attributes (style, title, aria-hidden)
const iconsSrc = read('lib/icons.ts');
assert.match(iconsSrc, /<i\\b\(\[\^>\]\*\)><\\\/i>/, 'lib/icons.ts stripFa() must match <i> tags with arbitrary attributes');
assert.match(iconsSrc, /\(style\|title\|id\|role\|data-\[a-z0-9_-\]\+\)/, 'lib/icons.ts stripFa() must forward safe attributes onto <svg>');

// P1-2: .th-loc-hover-tip must hide only on body.th-modal2-open (NOT body.th-modal-open)
const css04 = read('styles/04-panels-and-shell.css');
assert.match(css04, /body\.th-modal2-open\s+\.th-loc-hover-tip/, '04-panels-and-shell.css must hide .th-loc-hover-tip only on body.th-modal2-open');
assert.doesNotMatch(css04, /body\.th-modal-open\s+\.th-loc-hover-tip/, '04-panels-and-shell.css must not kill .th-loc-hover-tip on Modal 1 open');
assert.match(sbi, /__body\.classList\.toggle\('th-modal2-open'/, 'status-bar-init.ts syncModalOpenClass must toggle th-modal2-open');

// P1-3: shell-scoped.scss must not hardcode width: 100% on .th-status-wrapper (breaks zoom compensation)
const shellScss = read('shell-scoped.scss');
assert.doesNotMatch(shellScss, /\.th-fab-panel-body\s+:deep\(\.th-status-wrapper\)\s*\{[^}]*\bwidth\s*:\s*100%/, 'shell-scoped.scss must not defeat zoom width compensation');
assert.match(shellScss, /\.th-fab-panel\.folded\s*\{[^}]*overflow\s*:\s*visible/, 'shell-scoped.scss folded panel must not clip topbar popovers');

// P1-4 & P1-5: Appearance [data-ring="off"], paper bg --ap-bg-size (no IACVT), no legacy [data-bg] overrides
const apSrc = read('modules/appearance-settings.ts');
const css06 = read('styles/06-world-apps-and-settings.css');
const css07 = read('styles/07-appearance-bindings.css');
assert.doesNotMatch(apSrc, /key:\s*'paper'[^\n]*0 0 \/ 14px 14px/, 'appearance-settings.ts paper bg must not put shorthand size inside --ap-bg-img');
assert.match(apSrc, /--ap-bg-size:/, 'appearance-settings.ts must emit --ap-bg-size');
assert.doesNotMatch(css06, /\.th-status-wrapper\[data-bg="dream"\]/, '06-world-apps-and-settings.css must not override --ap-bg-veil with legacy [data-bg]');
assert.match(css07, /:root\[data-ring="off"\]/, '07-appearance-bindings.css must define [data-ring="off"] rules');
assert.match(css07, /\.th-phone\.th-phone-pad\s+\.th-phone-frame/, '07-appearance-bindings.css must match tablet .th-phone-frame specificity');

// P1-6 & P1-7: Host dark-theme isolation covers .th-modal-overlay & .th-tap-overlay (no .th-fab-tap typo); .th-review-panel sits above .th-topbar
const css01 = read('styles/01-legacy-base.css');
assert.doesNotMatch(css01, /\.th-fab-tap\b/, '01-legacy-base.css must not contain .th-fab-tap typo');
assert.match(css01, /:where\([^)]*\.th-modal-overlay[^)]*\.th-tap-overlay/, '01-legacy-base.css dark-host isolation must include .th-modal-overlay and .th-tap-overlay');
assert.match(css01, /\.th-review-panel\s*\{[^}]*z-index\s*:\s*calc\(var\(--z-popover,\s*9000\)\s*\+\s*20\)/, '01-legacy-base.css .th-review-panel z-index must sit above .th-topbar');
assert.match(css04, /\.th-review-panel\s*\{[^}]*z-index\s*:\s*calc\(var\(--z-popover,\s*9000\)\s*\+\s*20\)/, '04-panels-and-shell.css must reinforce .th-review-panel z-index above .th-topbar');

// P1-8: .th-modal-body bound via _ov1CloseHost, Escape prioritizes .th-image-overlay before Modal 2 & yields to .th-tap-overlay
assert.match(sbi, /_ov1CloseHost\?\.querySelector\('\.th-modal-body'\)/, 'status-bar-init.ts must bind .th-modal-body via _ov1CloseHost');
assert.match(sbi, /__doc\.querySelector\('\.th-tap-overlay'\)/, 'status-bar-init.ts keydown must yield to .th-tap-overlay');
const shellVue = read('Shell.vue');
assert.match(shellVue, /onQrKeydown[\s\S]{0,360}\.th-tap-overlay[\s\S]{0,200}stopImmediatePropagation/, 'Shell.vue onQrKeydown must guard .th-tap-overlay and call stopImmediatePropagation');

// =========================================================================
// Batch 2: Core/Stash/Review/World P1
// =========================================================================

// P1-9: Stash filter reset, collapse rebind on recent/fav, Stash 'all' preservation & tag registration
const stashModal = read('modules/stash-modal.ts');
assert.match(stashModal, /openStashModal\([^)]*filterTag[^)]*\)(?::\s*Promise<void>)?\s*\{[\s\S]{0,520}setCurrentFilterTag\(/, 'openStashModal must reset/apply currentFilterTag');
assert.ok((stashModal.match(/bindCollapseToggleEvents\(currentStashTab,\s*idPrefix\)/g) || []).length >= 3, 'stash-modal.ts must rebind collapse toggles in recent/fav handlers');
const managedModal = read('modules/managed-modal.ts');
assert.match(managedModal, /function restoreMainModalState\(\)[\s\S]{0,450}getStatusStashAllTab\(\)/, 'restoreMainModalState must preserve Stash all-tab view');
assert.match(managedModal, /grid\.getAttribute\('data-kind'\)\s*===\s*'all'\)\s*\{\s*openStashModal\(cardKind,\s*tagName\)/, 'tag-dot click on Stash all-tab must switch to cardKind with tagName');
const stashIo = read('modules/stash-io.ts');
assert.match(stashIo, /getAttribute\('data-kind'\)\s*===\s*'all'\)\s*\{\s*openStashModal\('all'\)/, 'openRuntimeImportModal must preserve Stash all-tab view');
assert.match(stashIo, /registeredTagKinds\.add\(kind\)/, 'importAllStashKinds must register new tags per imported kind');

// P1-10: Variable review chat-ID scoping, scoped writeback, empty-parent pruning
const reviewSrc = read('lib/variable-review.ts');
assert.match(reviewSrc, /scopedReviewKey\(LS_REVIEW_KEY\)/, 'variable-review.ts must scope review queue by chatId');
assert.match(reviewSrc, /scopedReviewKey\(LS_SNAPSHOT_KEY\)/, 'variable-review.ts must scope snapshots by chatId');
assert.match(reviewSrc, /function unsetAndPrune\(/, 'variable-review.ts must prune empty zombie parent objects on reject');
assert.match(sbi, /configureReview\(\{[\s\S]{0,360}readStatData:[\s\S]{0,160}writeStatData:/, 'status-bar-init.ts must wire scoped readStatData/writeStatData into configureReview');

// P1-11: Missing source node in links graph emits [name] under selfField
const managedStore = read('lib/managed-store.ts');
assert.match(managedStore, /orphans\.push\(\{\s*kind,\s*field:\s*selfField,\s*name,\s*refs:\s*\[name\]\s*\}\)/, 'mergeLinksGraphIntoLocal must record missing source node name itself');

// P1-12: prompt-settings.ts must not use dead .th-ps-confirm guard
const promptSet = read('modules/prompt-settings.ts');
assert.doesNotMatch(promptSet, /\.th-ps-confirm\b/, 'prompt-settings.ts must not reference dead .th-ps-confirm');
assert.match(promptSet, /__doc\.querySelector\('\.th-dlg-overlay:not\(\[aria-hidden="true"\]\)'\)/, 'prompt-settings.ts must check live .th-dlg-overlay');

// P1-13: ai-summarize send preview & init-visual-editor preserve Modal 2 stack
const aiSum = read('modules/ai-summarize.ts');
assert.doesNotMatch(aiSum, /openModal2\('发送前预览（最终拼装文本）',\s*html,\s*\{\s*replace:\s*true\s*\}\)/, 'ai-summarize send preview must not replace Modal 2 stack');
const initVed = read('modules/init-visual-editor.ts');
assert.doesNotMatch(initVed, /openModal2\(title,\s*body,\s*\{[^}]*reset:\s*true/, 'init-visual-editor must not reset Modal 2 stack');

// P1-14: tag-manager.ts must not put escAttr() inside CSS attribute selectors
const tagMgr = read('modules/tag-manager.ts');
assert.doesNotMatch(tagMgr, /\[data-tag-name="\$\{escAttr\(/, 'tag-manager.ts must not use HTML escAttr() inside CSS attribute selectors');

// P1-15: taobao.ts must match .thw-set2-detail on settings cats re-render
const taobao = read('modules/world/taobao.ts');
assert.match(taobao, /root\.querySelector\('\.thw-set2-detail'\)\s*\|\|\s*root\.querySelector\('\.thw-tb-set-detail'\)/, 'taobao.ts must bind cat WB pickers on .thw-set2-detail');

// P1-16: tangxin.ts must ignore events bubbling from embedded [data-my-audio-host]
const tangxin = read('modules/world/tangxin.ts');
assert.ok((tangxin.match(/closest\('\[data-my-audio-host\]'\)/g) || []).length >= 3, 'tangxin.ts must guard click/change/input from embedded [data-my-audio-host]');

// P1-17: evolution.ts ripple must call forumSilentEcho (not modal-hijacking forumEchoEvent)
const evo = read('modules/world/evolution.ts');
const rippleBlock = evo.slice(evo.indexOf('async function maybeRipple'), evo.indexOf('async function maybeRipple') + 1400);
assert.match(rippleBlock, /forumApi\?\.forumSilentEcho/, 'evolution.ts maybeRipple must use forumSilentEcho');
assert.doesNotMatch(rippleBlock, /forumEchoEvent/, 'evolution.ts maybeRipple must not call modal-hijacking forumEchoEvent');

// P1-18: action-contracts optional null handling + bili-store danmus preservation
const contracts = read('lib/world/action-contracts.ts');
assert.match(contracts, /!requiredSet\.has\(key\)\s*&&\s*\(copy\[key\]\s*===\s*null\s*\|\|\s*copy\[key\]\s*===\s*undefined\)/, 'action-contracts.ts must strip null/undefined on optional keys');
const biliStore = read('lib/world/bili-store.ts');
assert.match(biliStore, /danmus:\s*Array\.isArray\(p\.danmus\)\s*\?\s*p\.danmus\s*:\s*\[\]/, 'bili-store.ts addVideos must preserve pulse danmus');

// P1-19: Chat-scoped floor watermarks + rewind recovery
const worldStore = read('lib/world/world-store.ts');
assert.match(worldStore, /export function readChatFloorMark\(/, 'world-store.ts must export readChatFloorMark');
assert.match(worldStore, /export function floorDeltaSince\(/, 'world-store.ts must export floorDeltaSince');
assert.match(read('lib/world/world-pulse.ts'), /readChatFloorMark\('pulse\.world'/, 'world-pulse.ts must use chat-scoped floor watermark');
assert.match(read('lib/world/world-state-store.ts'), /readChatFloorMark\('wstate'/, 'world-state-store.ts must use chat-scoped floor watermark');
assert.match(read('lib/world/evolution-store.ts'), /readChatFloorMark\('evo'/, 'evolution-store.ts must use chat-scoped floor watermark');
assert.match(read('lib/world/theater-store.ts'), /readChatFloorMark\('theater'/, 'theater-store.ts must use chat-scoped floor watermark');

// P1-20: Cloud sync map slot isolation & getWorldStorageKeys completeness
const cloudSync = read('lib/world/cloud-sync.ts');
assert.match(cloudSync, /isForeignMapSlotKey\(/, 'cloud-sync.ts must skip foreign chat map slot keys');
assert.match(worldStore, /'_th_world_pulse_reports_v1'/, 'getWorldStorageKeys must include pulse reports');
assert.match(worldStore, /'_th_world_theater_custom_v1'/, 'getWorldStorageKeys must include theater custom cards');
assert.match(worldStore, /k\.startsWith\('_th_map_log_v1::'\)/, 'getWorldStorageKeys must include slotted map logs');

// P1-21: map-geo.ts regionGeo/allRegionGeo lazy init + CELL_SYS Proxy has trap
const mapGeo = read('lib/world/map-geo.ts');
assert.match(mapGeo, /export function regionGeo\(id: string\)[^}]*ensureMapGeo\(\)/, 'regionGeo must call ensureMapGeo()');
assert.match(mapGeo, /export function allRegionGeo\(\)[^}]*ensureMapGeo\(\)/, 'allRegionGeo must call ensureMapGeo()');
assert.match(mapGeo, /has\(_target,\s*prop\)\s*\{\s*return Reflect\.has\(ensureMapGeo\(\)\.cellSys,\s*prop\);/, 'CELL_SYS Proxy must implement has trap');

// =========================================================================
// Batch 3: High-Value P2 Fixes (Security, Init, Modals, Core, World Apps, CSS)
// =========================================================================
assert.match(read('modules/world/memory-center.ts'), /safeImgUrl\(c\?\.avatar\)/, 'memory-center poolAvatar must sanitize URL via safeImgUrl');
assert.match(read('modules/npc-detail.ts'), /safeImgUrl\(url\)/, 'npc-detail openGalleryModal must sanitize gallery URLs via safeImgUrl');
assert.match(read('modules/world/world-state-ui.ts'), /visibility !== 'trace' \|\| !!\(t as any\)\.publicTrace/, 'world-state-ui must not leak private t.desc for trace threads without publicTrace');
assert.match(read('lib/tavern-api.ts'), /\\bmale\\b/, 'inferGenderFromPersona must use word boundaries so "female" is not rejected');
assert.match(read('lib/json-envelope.ts'), /function extractBalancedJsonCandidates\(/, 'json-envelope must scan all balanced JSON candidates before jsonrepair');
assert.match(read('lib/world/worldbook.ts'), /let _cacheEpoch = 0/, 'worldbook loadEntriesCached must guard against stale in-flight cache poisoning');
assert.match(read('lib/world/memory.ts'), /catch \(e\) \{ console\.warn\('\[memory\] cascadePoolCompress/, 'memory archiveToPool must swallow cascadePoolCompress errors after shortterm commit');
assert.match(read('modules/world/evolution.ts'), /icon:\s*'comment-dots'/, 'evolution API plan trigger must use mapped comment-dots icon');
assert.match(css04, /\.th-modal-title > :is\(i, svg\):first-child/, '04-panels-and-shell.css Section B must style Lucide <svg> modal title icons');
assert.match(css04, /\.th-menu-item > :is\(i, svg\)/, '04-panels-and-shell.css Section B must style Lucide <svg> menu item chips');

// ==================== Batch 3b (Remaining 9 P2 items) ====================
assert.match(read('modules/stash-modal.ts'), /export async function openStashModal[\s\S]*?await autoSeedInitialWorldbookData\(\)/, 'openStashModal must call autoSeedInitialWorldbookData on demand');
assert.match(read('modules/stash-modal.ts'), /Object\.prototype\.hasOwnProperty\.call\(existing, name\)[\s\S]*?thConfirm\(/, 'stash add form must confirm before overwriting an existing card name');
assert.match(read('modules/managed-modal.ts'), /#\$\{idPrefix\}-save-btn[\s\S]*?Object\.prototype\.hasOwnProperty\.call\(existing, name\)[\s\S]*?thConfirm\(/, 'managed add form must confirm before overwriting an existing card name');
assert.match(read('lib/managed-store.ts'), /export function loadBucketCollapsed[\s\S]*?!Array\.isArray\(parsed\)/, 'loadBucketCollapsed must guard against non-object/null JSON');
assert.match(read('lib/managed-store.ts'), /if \(dirty\.size > 0\) \{[\s\S]*?saveLinksGraph\(\);[\s\S]*?\}/, 'mergeLinksGraphIntoLocal must skip saveLinksGraph when dirty is empty');
assert.match(read('modules/ai-summarize.ts'), /openLoadPlanModal\(true\)/, 'openLoadPlanModal delete refresh must replace modal2 frame');
assert.match(read('modules/tag-manager.ts'), /syncTagRowSwatches\(kind,/, 'tag-manager check toggle must live-update row mini-swatches');
assert.match(read('modules/tag-manager.ts'), /\.th-tag-manager-stats/, 'tag-manager updateTagCount must live-update stats counter');
assert.match(read('status-bar-init.ts'), /catch\(e\) \{ teardown\(\); throw e; \}/, 'setupStatusBar must run full teardown on partial-init failure');
assert.match(read('index.ts'), /\[data-th-portal="1"\], \.th-review-edit-modal/, 'index.ts must sweep orphan portal nodes before mounting');
assert.match(css04, /\.th-stash-kind-tab\.active :is\(i, svg\)/, '04-panels-and-shell.css must style SVG icons inside stash kind tabs');
assert.match(css04, /\.th-modal-label > :is\(i, svg\)/, '04-panels-and-shell.css must style SVG icons inside modal labels');
assert.match(read('styles/01-legacy-base.css'), /@container \(max-width: 600px\) \{\s*\.th-main \{ flex-direction: column; \}/, '01-legacy-base.css must stack .th-main vertically via container query below 600px');
assert.match(read('styles/06-world-apps-and-settings.css'), /\.th-ap-duo\s*\{[\s\S]{0,120}repeat\(auto-fit,\s*minmax\(min\(300px,\s*100%\),\s*1fr\)\)/, '06-world-apps-and-settings.css must intrinsically collapse .th-ap-duo on narrow panels');

// ==================== Batch 4 (CSS short-class scoping + P3 & dead-code closure) ====================
assert.match(read('styles/01-legacy-base.css'), /\.th-doodles \.thd-cat/, '01-legacy-base.css must scope .thd-* under .th-doodles');
assert.match(read('styles/01-legacy-base.css'), /\.th-npc-x-text\.x-posture/, '01-legacy-base.css must scope .x-* modifiers onto .th-npc-x-text');
assert.match(read('styles/05-atlas.css'), /\.mk-compass \.cc-plate/, '05-atlas.css must scope .cc-* under .mk-compass');
assert.match(read('styles/05-atlas.css'), /\.mk-mini \.mm-sea/, '05-atlas.css must scope .mm-* under .mk-mini');
assert.match(css04, /\.th-tap-modal \.ktag/, '04-panels-and-shell.css must scope .ktag under .th-tap-modal');
assert.match(css04, /\.th-tap-modal \.td-scope/, '04-panels-and-shell.css must scope .td-* under .th-tap-modal');
assert.match(css04, /\.th-tap-pv \.pv-sec/, '04-panels-and-shell.css must scope .pv-* under .th-tap-pv');
assert.doesNotMatch(read('status-bar.html'), /th-menu-mk/, 'status-bar.html must not keep dead th-menu-mk placeholder');
assert.match(read('Shell.vue'), /const wSign = \(d === 'nw' \|\| d === 'sw'\) \? -1 : 1;/, 'Shell.vue hover snapshot resize wSign must follow dragged corner direction');
assert.match(read('lib/snap-dock.ts'), /typeof \(t as Node\)\?\.nodeType === 'number'/, 'snap-dock.ts must avoid cross-realm instanceof Node');
assert.match(read('status-bar-review-ui.ts'), /!Number\.isFinite\(n\)/, 'status-bar-review-ui.ts must validate numeric edit inputs');
assert.match(read('modules/world/forum.ts'), /t\.classList\?\.contains\('thw-frm-search'\)/, 'forum.ts Enter-to-search must match .thw-frm-search');
assert.match(read('modules/world/meituan.ts'), /const cap = act < 40 \? 5 : act < 75 \? 10 : 15;/, 'meituan.ts pickRedPacket tiers must align with 0-100 ecoActivity scale');
assert.doesNotMatch(read('lib/world/eco-kit.ts'), /renderEcoSliderRow|syncEcoSliderLabel/, 'eco-kit.ts must remove dead zero-caller slider helpers');

// ==================== Map default Roster mode + backup Atlas switcher ====================
assert.match(read('modules/world/map-modal.ts'), /export function openWorldMapModal\(mode:\s*'roster'\s*\|\s*'atlas'\s*=\s*'roster'/, 'openWorldMapModal must default to categorized roster mode');
assert.match(read('modules/world/map-modal.ts'), /if \(act === 'list'\) \{\s*openWorldMapModal\('roster', true\);/, 'Atlas topbar list button must switch back to categorized roster mode');
assert.match(read('modules/world/map-roster.ts'), /data-mkr-act="atlas"/, 'map-roster.ts must expose one-click backup Atlas toggle');
assert.match(read('modules/world/map-roster.ts'), /allRegionGeo\(\)/, 'map-roster.ts must categorize places strictly by the 9 atlas regions');
assert.match(read('styles/05-atlas.css'), /\.mkr-body \{[\s\S]{0,80}position: relative;/, '05-atlas.css .mkr-body must establish positioning context for L3 card and drawers');

// ==================== Centered Topbar, Tabbed Full-MVU WorldSnapshotCard, Auto Calendar WB Sync ====================
assert.match(read('status-bar.html'), /<div class="th-topbar-center">[\s\S]*th-world-pill-date[\s\S]*th-world-time[\s\S]*th-world-weather/, 'status-bar.html must place Date/Time/Weather in .th-topbar-center');
assert.match(read('status-bar.html'), /th-btn-calendar-sync/, 'status-bar.html menu must include calendar auto-sync trigger');
assert.match(read('components/WorldSnapshotCard.vue'), /class="th-snap-tabs"/, 'WorldSnapshotCard.vue must render tabbed character pages');
assert.match(read('components/WorldSnapshotCard.vue'), /activeActor\.items\.length \|\| activeActor\.skills\.length/, 'WorldSnapshotCard.vue must expose full items/skills');
assert.match(read('components/WorldSnapshotCard.vue'), /activeActor\.extra\.length/, 'WorldSnapshotCard.vue must render catch-all extra MVU variables');
assert.match(read('status-bar-snapshot.ts'), /export function buildFullWorldSnapshot\(/, 'status-bar-snapshot.ts must export buildFullWorldSnapshot');
assert.match(read('lib/world/calendar-wb-sync.ts'), /export function computeCalendarWbPlan\(/, 'calendar-wb-sync.ts must export computeCalendarWbPlan');
assert.match(read('lib/world/calendar-wb-sync.ts'), /safeUpdateWorldbookWith\(/, 'calendar-wb-sync.ts must batch-update worldbook via safeUpdateWorldbookWith');
assert.match(read('status-bar-init.ts'), /syncCalendarWorldbookForDate\(/, 'status-bar-init.ts must auto-sync calendar worldbook on date render');
assert.match(read('status-bar-init.ts'), /openCalendarSyncModal\(/, 'status-bar-init.ts must wire calendar sync control modal');

// ==================== Inline Quick Dock, Absent Roster Fix, Local Gallery, WB Trigger Console ====================
assert.match(read('components/world-snapshot-card.scss'), /\.th-snap-roster-wrap\s*\{\s*flex:\s*none;/, 'world-snapshot-card.scss .th-snap-roster-wrap must set flex:none to prevent flex collapse');
assert.match(read('components/InlineQuickDock.vue'), /th-iqd-bar/, 'InlineQuickDock.vue must define last-message quick action bar');
assert.match(read('Shell.vue'), /<Teleport v-if="quickDockHostEl" :to="quickDockHostEl">/, 'Shell.vue must Teleport InlineQuickDock above WorldSnapshotCard');
assert.match(read('Shell.vue'), /v-if="fabBallVisible"/, 'Shell.vue must gate floating ball rendering on fabBallVisible');
assert.match(read('lib/local-gallery.ts'), /export async function buildCharacterFolderStructure\(/, 'local-gallery.ts must export 1-click folder builder');
assert.match(read('lib/local-gallery.ts'), /compressBlobToWebp\(/, 'local-gallery.ts must compress local images into WebP thumbnails');
assert.match(read('modules/wb-trigger-console.ts'), /export async function openWbTriggerConsole\(/, 'wb-trigger-console.ts must export openWbTriggerConsole');
assert.match(read('modules/wb-trigger-console.ts'), /sortEnabledFirst\(/, 'wb-trigger-console.ts must sort enabled entries to top');
assert.match(read('components/InlineQuickDock.vue'), /<div class="th-iqd-right">[\s\S]*th-iqd-nsfw/, 'InlineQuickDock.vue must isolate NSFW toggle on the right');
assert.match(read('components/WorldSnapshotCard.vue'), /startLocalResize\(/, 'WorldSnapshotCard.vue must expose drag-to-resize controls across dock modes');
assert.match(read('components/WorldSnapshotCard.vue'), /th-fab-snap-edge/, 'WorldSnapshotCard.vue must render edge drag-resize handles');
assert.match(read('components/WorldSnapshotCard.vue'), /class="th-sd-dossier"/, 'WorldSnapshotCard.vue must use the 2-column editorial dossier layout');
assert.match(read('lib/modal-resize.ts'), /export function initModalResizeControls\(/, 'modal-resize.ts must wire maximize/reset/8-dir drag-resize on all modals');
assert.match(read('lib/modal-resize.ts'), /ALL_DIRS:\s*(?:readonly\s+)?ResizeDir\[\]\s*=\s*\['n',\s*'s',\s*'e',\s*'w',\s*'nw',\s*'ne',\s*'sw',\s*'se'\]/, 'modal-resize.ts must support all 8 resize directions');
assert.match(read('lib/modal-resize.ts'), /function pinToFixedBox\(/, 'modal-resize.ts must support header drag-to-move via pinToFixedBox');
assert.doesNotMatch(read('Shell.vue'), /function onSnapBagJump[\s\S]{0,240}panelOpen\.value = true/, 'Shell.vue onSnapBagJump must not force-open main panel');
assert.match(read('modules/wb-trigger-console.ts'), /export async function inspectWorldbookLoadSummary\(/, 'A1: wb-trigger-console must export inspectWorldbookLoadSummary');
assert.match(read('modules/wb-trigger-console.ts'), /th-wbc-mute/, 'A2: wb-trigger-console must expose 1-click mute for last-turn activated entries');
assert.match(read('lib/world/location-wb-sync.ts'), /export async function syncLocationWorldbookForPlace\(/, 'A3: location-wb-sync must export syncLocationWorldbookForPlace');
assert.match(read('lib/world/location-wb-sync.ts'), /export async function undoLastRegionAutoSwitch\(/, 'A3: location-wb-sync must export undoLastRegionAutoSwitch');
assert.match(read('modules/wb-trigger-console.ts'), /sortWithContextLinks\(/, 'wb-trigger-console must float event books linked to enabled locations/calendars/present NPCs to top');
assert.match(read('modules/review-center-modal.ts'), /export function openReviewCenterModal\(/, 'review-center-modal must export standalone openReviewCenterModal');
assert.match(read('lib/variable-review.ts'), /for \(const fn of Array\.from\(listeners\)\)/, 'variable-review notify() must snapshot listeners before iterating to prevent Set re-entry infinite loop');
assert.match(read('modules/review-center-modal.ts'), /function ensureLiveSubscription\(/, 'review-center-modal must keep a single coalesced subscription instead of resubscribing on every render');

console.log('PASS full-audit-fixes: all Batch 1-4 + roster + quick-dock + local-gallery + wb-console + modal-zoom + A1-A3 + review-center guards verified');

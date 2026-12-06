#!/usr/bin/env node
'use strict';

// Wave 4 contract gate: 15-app desktop architecture, Forum 3-in-1,
// Tangxin+Xmly native audio merge, Meituan+Fanfan true merge (no nested sidebar),
// Pure Workbench fixes, and Main Panel efficiency upgrades.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(SRC, rel), 'utf8');

// 1. Desktop 5 groups x 15 apps (fanfan/xmly embedded & hidden; weibo/zui detached from bundle)
const worldApp = read('modules/world/world-app.ts');
assert.match(worldApp, /HIDDEN_DESKTOP_APPS\s*=\s*new Set\(\[[^\]]*'fanfan'[^\]]*'xmly'/, 'world-app.ts must hide embedded fanfan/xmly from desktop');
assert.doesNotMatch(worldApp, /import '\.\/weibo'/, 'world-app.ts must not bundle retired weibo');
assert.doesNotMatch(worldApp, /import '\.\/zui'/, 'world-app.ts must not bundle retired zui');
assert.match(worldApp, /ids:\s*\['forum',\s*'red',\s*'bili'\]/, 'social desktop group must keep forum, red, bili');
assert.match(worldApp, /ids:\s*\['tangxin'\]/, 'media desktop group must consolidate into tangxin');

// 2. Forum 3-in-1 (hot search, god comment pin, Battle PK, chain post, bounty 1-click pick, search, thFormSheet)
const forumStore = read('lib/world/forum-store.ts');
assert.match(forumStore, /'chain'/, 'forum-store.ts must support chain post type');
assert.match(forumStore, /export function toggleReplyGod/, 'forum-store.ts must export toggleReplyGod');
assert.match(forumStore, /export function startReplyBattle/, 'forum-store.ts must export startReplyBattle');
assert.match(forumStore, /export function voteReplyBattle/, 'forum-store.ts must export voteReplyBattle');
assert.match(forumStore, /export function pushHotItem/, 'forum-store.ts must export pushHotItem');

const forum = read('modules/world/forum.ts');
assert.match(forum, /id:\s*'forum\.serial'/, 'forum.ts must register forum.serial prompt template');
assert.match(forum, /id:\s*'forum\.hot'/, 'forum.ts must register forum.hot prompt template');
assert.match(forum, /hotListInspectorHtml/, 'forum.ts must render live hot search inspector');
assert.match(forum, /data-frm-reply-god/, 'forum.ts must support god-comment pinning');
assert.match(forum, /data-frm-battle-start/, 'forum.ts must support god-comment Battle PK');
assert.match(forum, /data-frm-bounty-pick/, 'forum.ts must support 1-click bounty answer adoption');
assert.match(forum, /data-frm-meme-filter/, 'forum.ts must support clickable meme filter');
assert.match(forum, /thFormSheet/, 'forum.ts editBoard must use single thFormSheet');

const pulse = read('lib/world/world-pulse.ts');
assert.match(pulse, /setForumHotList/, 'world-pulse.ts must mirror hot search into visible 世界论坛');

// 3. Tangxin + Xmly native merge (dead radio code removed, tasteTags wired, zero double-sidebar)
const xmly = read('modules/world/xmly.ts');
assert.doesNotMatch(xmly, /async function aiLiveRooms/, 'xmly.ts must remove dead aiLiveRooms code');
assert.doesNotMatch(xmly, /function roomDetailHtml/, 'xmly.ts must remove dead roomDetailHtml code');
assert.match(xmly, /export function xmlyEmbeddedHtml/, 'xmly.ts must export xmlyEmbeddedHtml');
assert.match(xmly, /export function bindXmlyEmbeddedHost/, 'xmly.ts must export bindXmlyEmbeddedHost');
assert.match(xmly, /data-xm-play-hist/, 'xmly.ts must make listen history clickable');
assert.match(xmly, /findPlaylistStep/, 'xmly.ts must support cross-album playlist next/prev');
assert.match(xmly, /getUser\(\)\.tasteTags/, 'xmly.ts must feed tasteTags into generation');

const tangxin = read('modules/world/tangxin.ts');
assert.match(tangxin, /item\('audio',\s*'fa-headphones',\s*'听书'\)/, 'tangxin.ts must include native audio rail item');
assert.match(tangxin, /xmlyEmbeddedHtml\(\)/, 'tangxin.ts must render xmlyEmbeddedHtml inside audio stage');
assert.match(tangxin, /bindXmlyEmbeddedHost/, 'tangxin.ts must bind xmly embedded host');

// 4. Meituan + Fanfan true merge (no nested sidebar in inline mode, WorldPack categories, order lottery & rating)
const fanfan = read('modules/world/fanfan.ts');
assert.match(fanfan, /inlineSubNavHtml/, 'fanfan.ts must render native top sub-tabs in inline mode');
assert.match(fanfan, /data-fan-buddy-invite/, 'fanfan.ts must support WeChat+Calendar food buddy invite');
const fanStore = read('lib/world/fanfan-store.ts');
assert.match(fanStore, /FAN_CATS_UNIVERSAL/, 'fanfan-store.ts must adapt categories to non-Xianxia WorldPacks');
const mtStore = read('lib/world/meituan-store.ts');
assert.match(mtStore, /d\.member\.lotteryLeft\s*=\s*\(d\.member\.lotteryLeft \|\| 0\) \+ 1[\s\S]*d\.cart/, 'meituan-store.ts placeOrder must grant lottery chance');
const meituan = read('modules/world/meituan.ts');
assert.match(meituan, /立即购券/, 'meituan.ts group section must show explicit buy-coupon button');
assert.match(meituan, /thChoose\(/, 'meituan.ts review must offer interactive 1~5 star rating');

// 5. Pure Workbench (no allowBeyondInput, synced readStory/batchCount, tags, visible note, alwaysPreview, custom guide)
const wkb = read('modules/world/wkb.ts');
assert.doesNotMatch(wkb, /thw-wkb-s-beyond/, 'wkb.ts must remove dead allowBeyondInput toggle');
assert.match(wkb, /data-wkb-tags/, 'wkb.ts must support product tag editing');
assert.match(wkb, /thw-wkb-prod-note/, 'wkb.ts must display private note visibly');
assert.match(wkb, /alwaysPreview/, 'wkb.ts must honor alwaysPreview before deliver');
assert.match(wkb, /syncRefModeFromSettings/, 'wkb.ts must sync _refMode from readStory');
assert.match(wkb, /data-wkb-cus-guide/, 'wkb.ts must support custom template guidePrompt');

// 6. Main Panel efficiency (edit banner, hover dispatch, structured stash form, orphan repair, snap jump)
const statusHtml = read('status-bar.html');
assert.match(statusHtml, /th-edit-mode-banner/, 'status-bar.html must include persistent edit-mode banner');
assert.match(statusHtml, /云海舆图/, 'status-bar.html must label locations button clearly as 云海舆图');
const managedModal = read('modules/managed-modal.ts');
assert.match(managedModal, /data-card-act="dispatch"/, 'managed-modal.ts must add quick-dispatch button on fixed stash cards');
assert.match(managedModal, /th-stash-struct-fields/, 'managed-modal.ts must edit fixed stash items via structured form');
const initMgr = read('modules/init-manager.ts');
assert.match(initMgr, /th-init-orphan-fix/, 'init-manager.ts must wire orphan-link repair button');
const shellVue = read('Shell.vue');
assert.match(shellVue, /onSnapBagJump/, 'Shell.vue hover snapshot must click-jump to bag/skill');

console.log('PASS Wave 4 contracts (15-app desktop, Forum 3-in-1, Tangxin+Xmly, Meituan+Fanfan, pure Workbench, Main Panel)');

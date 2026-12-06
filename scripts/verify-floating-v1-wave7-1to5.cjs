#!/usr/bin/env node
'use strict';

// Wave 7 (Items 1-5) contract gate:
// 1. Cross-app bridges: MVU read-only money/time sync, bili charge, forum cash bounty, meituan/tangxin calendar, call->wechat missed msg
// 2. Unified one-click backfeed funnel (backfeed-kit + inject-plan + inject-tap + settings-app)
// 3. Integrated simulation hub & consolidated zero-API return brief (evolution-hub-ui + evolution)
// 4. Cross-device persistence via SillyTavern chat variables (tavern-api chat slot + cloud-sync + settings-cloud-ui)
// 5. Monolith decomposition & Layer-1 CSS cleanup
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(SRC, rel), 'utf8');

// Item 1: Cross-app bridges & read-only MVU sync
const wallet = read('lib/world/wallet-store.ts');
assert.match(wallet, /'bili'/, 'wallet-store must support bili source');
assert.match(wallet, /'forum'/, 'wallet-store must support forum source');
assert.match(wallet, /export function readMvuMoneySnapshot/, 'wallet-store must expose read-only MVU money reader');
assert.match(wallet, /export function syncBalanceFromMvu/, 'wallet-store must expose syncBalanceFromMvu');

const walletUi = read('modules/world/world-wallet-clock-ui.ts');
assert.match(walletUi, /data-ww-sync-mvu/, 'world wallet view must offer MVU sync button');
assert.match(walletUi, /data-wc-sync-mvu/, 'world clock view must offer MVU time sync button');

assert.match(read('modules/world/bili.ts'), /data-bili-charge/, 'bili must support creator charging via world wallet');
assert.match(read('modules/world/forum.ts'), /thw-frm-np-bounty-cash/, 'forum must support optional cash bounty via world wallet');
assert.match(read('modules/world/meituan.ts'), /calPushEvent[\s\S]{0,200}美团团购待核销/, 'meituan buyCoupon must push calendar reminder');
assert.match(read('modules/world/tangxin.ts'), /calPushEvent[\s\S]{0,200}糖心直播/, 'tangxin createRoom must push calendar reminder');
assert.match(read('modules/world/call.ts'), /pushContactMessage[\s\S]{0,200}未接来电留言/, 'call reject/missed must push WeChat follow-up message');

// Item 2: Unified one-click backfeed funnel
const bf = read('lib/world/backfeed-kit.ts');
assert.match(bf, /export function getBackfeedMode/, 'backfeed-kit must export getBackfeedMode');
assert.match(bf, /export function setBackfeedMode/, 'backfeed-kit must export setBackfeedMode');
assert.match(read('lib/world/inject-plan.ts'), /getBackfeedMode/, 'inject-plan addToStash must honor player backfeed default channel');
assert.match(read('lib/world/inject-tap.ts'), /data-tap-quickmode/, 'PC tap console header must expose quick-backfeed selector');
assert.match(read('Shell.vue'), /data-tap-quickmode/, 'Shell.vue must handle quick-backfeed mode change');
assert.match(read('modules/world/settings-app.ts'), /thw-set-backfeed-mode/, 'settings-app must expose quick-backfeed selector');

// Item 3: Unified simulation hub & consolidated brief
const evoHub = read('modules/world/evolution-hub-ui.ts');
assert.match(evoHub, /export function buildConsolidatedReturnBrief/, 'evolution-hub-ui must export consolidated return brief');
assert.match(evoHub, /data-evo-hub-pulse/, 'evolution-hub-ui must expose 1-click world pulse');
assert.match(evoHub, /data-evo-hub-social/, 'evolution-hub-ui must expose 1-click social pulse');
assert.match(evoHub, /data-evo-hub-brief/, 'evolution-hub-ui must expose 1-click consolidated brief');
assert.match(evoHub, /data-evo-hub-rollback/, 'evolution-hub-ui must expose 1-click snapshot rollback');
assert.match(read('modules/world/evolution.ts') + read('modules/world/evolution-views.ts'), /evoHubBarHtml\(\)/, 'evolution must mount evoHubBarHtml');

// Item 4: Chat-variable cross-device persistence
const tavApi = read('lib/tavern-api.ts');
assert.match(tavApi, /export function readChatVariableSlot/, 'tavern-api must expose readChatVariableSlot');
assert.match(tavApi, /export function writeChatVariableSlot/, 'tavern-api must expose writeChatVariableSlot');
const cloud = read('lib/world/cloud-sync.ts');
assert.match(cloud, /_th_world_api_v1/, 'cloud-sync must exclude API key storage');
assert.match(cloud, /export function saveWorldToChatCloud/, 'cloud-sync must export saveWorldToChatCloud');
assert.match(cloud, /export function restoreWorldFromChatCloud/, 'cloud-sync must export restoreWorldFromChatCloud');
assert.match(read('modules/world/settings-cloud-ui.ts'), /data-cloud-save/, 'settings-cloud-ui must expose save/restore controls');
assert.match(read('modules/world/settings-app.ts'), /cloudSyncCardHtml\(\)/, 'settings-app dataPanel must mount cloudSyncCardHtml');

// Item 5: Monolith splits & CSS de-escalation
assert.match(read('modules/world/world-app.ts'), /renderWorldWalletView/, 'world-app.ts must delegate wallet/clock to world-wallet-clock-ui.ts');
assert.match(read('modules/world/map-modal.ts'), /renderMapSettingsHtml/, 'map-modal.ts must delegate settings/books templates to map-books-settings-ui.ts');
const css01 = read('styles/01-legacy-base.css');
assert.ok((css01.match(/!important/g) || []).length <= 450, '01-legacy-base.css !important count must stay reduced (<= 450)');

console.log('Wave 7 (Items 1-5) contract gate passed.');

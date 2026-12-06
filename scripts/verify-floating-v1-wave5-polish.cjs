'use strict';

// Wave 5 verification gate:
// Covers Wave 5A (Red & Bili), Wave 5B (WeChat & Call), Wave 5C (Taobao & Browser),
// and Wave 5D (Theater, Calendar & Diary) polish contracts.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'src', '前端悬浮球V1');
function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

// 1. Wave 5A: Red & Bili
const redStore = read('lib/world/red-store.ts');
const red = read('modules/world/red.ts');
assert.match(redStore, /export function setNoteCover\(/, 'red-store must export setNoteCover');
assert.match(redStore, /export function toggleCommentLike\(/, 'red-store must export toggleCommentLike');
assert.match(redStore, /export function deleteComment\(/, 'red-store must export deleteComment');
assert.match(redStore, /bloggerLevelByFans/, 'red-store must auto-level blogger by fans');
assert.match(red, /tryGenImage\(/, 'red must wire coverOn to tryGenImage');
assert.match(red, /data-red-cmt-like/, 'red must support comment like');
assert.match(red, /data-red-cmt-del/, 'red must support comment delete');
assert.match(red, /thw-red-cmt-in.*Enter|Enter.*thw-red-cmt-in/s, 'red must support Enter-to-send comment');

const biliStore = read('lib/world/bili-store.ts');
const bili = read('modules/world/bili.ts');
assert.match(biliStore, /export function claimDailyCoins\(/, 'bili-store must export claimDailyCoins');
assert.match(biliStore, /export function bumpMyFans\(/, 'bili-store must export bumpMyFans');
assert.match(biliStore, /export function toggleCommentLike\(/, 'bili-store must export toggleCommentLike');
assert.match(biliStore, /export function deleteComment\(/, 'bili-store must export deleteComment');
assert.match(bili, /claimDailyCoins\(\)/, 'bili must claim daily login coins');
assert.match(bili, /data-bili-share-forum/, 'bili must support sharing video to World Forum');
assert.match(bili, /data-bili-cmt-like/, 'bili must support comment like');
assert.match(bili, /thw-bili-danmu-in/, 'bili must support Enter-to-send danmu');

// 2. Wave 5B: WeChat & Call
const wechat = read('modules/world/wechat.ts');
assert.match(wechat, /data-wx-open-miyu/, 'wechat must render clickable Miyu pill');
assert.match(wechat, /openTangxinForHost/, 'wechat Miyu pill must bridge to Tangxin host');
assert.match(wechat, /data-wx-compose-send-reply/, 'wechat compose sheet must support send+reply');
assert.match(wechat, /data-wx-tocal/, 'wechat messages must support saving to Calendar');

const callStore = read('lib/world/call-store.ts');
const call = read('modules/world/call.ts');
assert.match(callStore, /export function createRecord\(/, 'call-store must create separate archive per call');
assert.match(callStore, /export function getMissedCount\(/, 'call-store must expose missed call count');
assert.match(callStore, /export function clearMissed\(/, 'call-store must expose clearMissed');
assert.match(callStore, /export function deleteLine\(/, 'call-store must expose deleteLine');
assert.match(call, /function replayHtml\(/, 'call must have read-only replay view');
assert.match(call, /function incomingHtml\(/, 'call must have incoming ringing UI');
assert.match(call, /data-cl-accept/, 'call incoming UI must support accept');
assert.match(call, /data-cl-reject/, 'call incoming UI must support reject');
assert.match(call, /_callGenSeq/, 'call must safely cancel late peerSpeak on mid-generation hangup');
assert.match(call, /unread:\s*\(\)\s*=>/, 'call must register unread missed-call badge');

// 3. Wave 5C: Taobao & Browser
const tbStore = read('lib/world/taobao-store.ts');
const tb = read('modules/world/taobao.ts');
assert.match(tbStore, /export function toggleCartChecked\(/, 'taobao-store must support cart item selection');
assert.match(tbStore, /export function addLiveFeedMsg\(/, 'taobao-store must support live shopping room messages');
assert.match(tb, /data-tb-live-ask/, 'taobao live room must support asking host');
assert.match(tb, /data-tb-live-flash/, 'taobao live room must support flash deal snatch');
assert.match(tb, /thw-tb-gift-sel/, 'taobao cart must support gifting to contacts');
assert.match(tb, /data-tb-item-review/, 'taobao order detail must support per-item review');

const brwStore = read('lib/world/browser-store.ts');
const brw = read('modules/world/browser.ts');
assert.doesNotMatch(brwStore, /nav_forum:|nav_shop:|nav_video:|nav_map:|nav_music:|nav_r18live:/, 'browser-store must drop dead site prompts');
assert.match(brwStore, /snapshotText\?:/, 'browser-store bookmarks must store snapshotText');
assert.match(brw, /data-br-back/, 'browser must support real Back button');
assert.match(brw, /data-br-fwd/, 'browser must support real Forward button');
assert.match(brw, /function entitiesHtml\(/, 'browser must provide wiki entities library view');
assert.match(brw, /bmSnapshotInspector/, 'browser must render offline bookmark snapshot when history cleared');
assert.match(brw, /bindPromptWbHost\(/, 'browser prompt editor must wire prompt WB binding');

// 4. Wave 5D: Theater, Calendar & Diary
const thr = read('modules/world/theater.ts');
assert.match(thr, /_autoRecommendPreset/, 'theater auto trigger must use non-hijacking banner');
assert.match(thr, /data-thr-auto-play/, 'theater banner must have play button');
assert.match(thr, /function directorInnerHtml\(/, 'theater must have in-play real-time director drawer');
assert.match(thr, /data-thr-act-edit/, 'theater must support inline single-act edit');
assert.match(thr, /data-thr-group-series/, 'theater library must support series grouping');

const calStore = read('lib/world/cal-store.ts');
const cal = read('modules/world/cal.ts');
assert.match(calStore, /repeatYearly\?:/, 'cal-store must support yearly recurring memos');
assert.match(cal, /function dueTodayBannerHtml\(/, 'cal must render due-today banner');
assert.match(cal, /data-cal-typefilter/, 'cal must support type filter chips');
assert.match(cal, /thw-cal-q/, 'cal must support search input');
assert.match(cal, /unread:\s*\(\)\s*=>/, 'cal must register unread badge for today due memos');

const diaryStore = read('lib/world/diary-store.ts');
const diary = read('modules/world/diary.ts');
assert.match(diaryStore, /lastAutoContactId\?:/, 'diary-store must track lastAutoContactId');
assert.match(diary, /function pickAutoDiaryContact\(/, 'diary auto trigger must rotate/prioritize on-stage NPC');
assert.match(diary, /thw-diary-ed-date/, 'diary manual editor must allow editing date');
assert.match(diary, /thw-diary-ed-author-pick/, 'diary manual editor must provide quick author picker');

console.log('PASS wave5 polish: Red/Bili, WeChat/Call, Taobao/Browser, Theater/Cal/Diary all verified');

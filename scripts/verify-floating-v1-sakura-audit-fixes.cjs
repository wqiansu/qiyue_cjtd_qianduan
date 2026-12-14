const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const v1 = path.join(root, 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(v1, rel), 'utf8');

// 1. P0-1 & P0-2: evolution.ts (_weDraft clearing + runReturnBrief busy unlock + rebind + evoToWechat + world goals guard)
{
  const evo = read('modules/world/evolution.ts');
  assert.match(evo, /function openSheet\([\s\S]*?_weDraft = null;/, 'openSheet must clear _weDraft');
  assert.match(evo, /function closeSheet\([\s\S]*?_weDraft = null;/, 'closeSheet must clear _weDraft');
  assert.match(evo, /function worldEventInnerHtml[\s\S]*?const draft = _weDraft;\s*_weDraft = null;/, 'worldEventInnerHtml must consume and clear _weDraft');
  assert.match(evo, /setReturnFloor\(currentFloorCount\(\)\);\s*_busy = false;\s*openSheet\(\{ kind: 'returnBrief', text \}\);/, 'runReturnBrief must clear _busy before opening returnBrief sheet');
  assert.match(evo, /finally \{ _busy = false; render\(\); \}/, 'runReturnBrief finally must unconditionally re-render');
  assert.match(evo, /async function evoToWechat[\s\S]{0,160}if \(_busy\)/, 'evoToWechat must check _busy');
  assert.match(evo, /rebind:\s*\(detail\)\s*=>\s*\{\s*if \(_setCat === 'wstate'\) wstateBindSettingsPicker\(detail\);\s*\}/, 'evolution settings tab switch must rebind wstate picker');
  assert.match(evo, /if \(goals\.length && a\.source !== 'world'\) mergeActorGoals\(a\.id, goals\);/, 'runCoAdvance must not write hidden goals onto world lines');
}

// 2. P0-3 & P1/P2: managed-modal.ts + managed-modal-helpers.ts
{
  const mm = read('modules/managed-modal.ts');
  const mmh = read('modules/managed-modal-helpers.ts');
  assert.ok(mm.includes('const hydrateStructuredFieldsFromDesc ='), 'managed-modal must sync AI-refined desc back into structured .th-stash-sf fields');
  assert.ok(mm.includes('hydrateStructuredFieldsFromDesc(editDraft.desc);'), 'editDraft restore must hydrate structured stash fields');
  assert.ok(mm.includes('hydrateStructuredFieldsFromDesc(text);'), 'onApplyDraft must hydrate structured stash fields');
  assert.ok(mm.includes("if (cardKind.startsWith('stash-') && getStatusStashAllTab()) openStashModal('all');"), 'fav/copy in stash all-tab must refresh all-tab');
  assert.ok(mm.includes('if (closeParent) closeModal2();'), 'openAddToNpcPopover must only close parent modal2 when closeParent is true');
  assert.ok(mm.includes('let _managedModalSeq = 0;'), 'openManagedModal must guard against rapid tab-switch race');
  assert.ok(!mmh.includes('qs(`[data-bucket-tag="${escAttr(tagName)}"]`)'), 'updateBucketVisual must not put HTML escAttr inside CSS selector');
}

// 3. P1-1: settings-app.ts preserves 4H/reasoning/proxy fields on save + gates cijian-v2 card
{
  const sa = read('modules/world/settings-app.ts');
  assert.match(sa, /const existing = _apiSel \? \(getWorldApiPreset\(_apiSel\) \|\| \{\}\) : \{\};\s*return \{\s*\.\.\.existing,/, 'readApiForm must preserve extended preset fields');
  assert.ok(sa.includes('isCijianV2ActiveCard() ? `<div class="thw-sec">'), 'Cijian V2 settings block must be gated by isCijianV2ActiveCard()');
  assert.ok(sa.includes('ensureCijianV2Defaults({ force: true, resetWb: true, wbOnly: true })'), 'Reset worldbook button must pass wbOnly: true');
}

// 4. P1-2 & V2 sync: nsfw-toggle.ts persists auto-detected scope + 30 core green NSFW entries (all 15 NSFW_玩法_* default OFF)
{
  const nt = read('modules/nsfw-toggle.ts');
  assert.match(nt, /if \(!Array\.isArray\(curStore\[before\.book\]\) && before\.scope\.length > 0\)\s*\{\s*setNsfwToggleScope\(before\.book, before\.scope\);\s*\}/, 'toggleNsfwMode must persist auto-detected scope before disabling');
  const defBlock = nt.match(/export const DEFAULT_NSFW_TOGGLE_ENTRIES: readonly string\[\] = \[([\s\S]*?)\];/);
  assert.ok(defBlock, 'DEFAULT_NSFW_TOGGLE_ENTRIES must exist');
  const entries = [...defBlock[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.equal(entries.length, 30, 'DEFAULT_NSFW_TOGGLE_ENTRIES must align with 30 core V2 green NSFW entries (玩法 default OFF)');
  for (const mustHave of [
    '[DLC]NSFW_道具_家具台架',
    '[DLC]NSFW_体位_双女百合',
    '[DLC]NSFW_体位_常规卧位',
    '[DLC]NSFW_技巧_口舌调情',
    '[DLC]NSFW_技巧_高潮细节',
  ]) {
    assert.ok(entries.includes(mustHave), `DEFAULT_NSFW_TOGGLE_ENTRIES missing ${mustHave}`);
  }
  for (const mustExclude of [
    '[DLC]NSFW_总目录',
    'NSFW档案',
    '肉体描写规则补充',
    '[DLC]NSFW_总控与叙事节奏',
    '[DLC]NSFW_服装与丝袜特写',
    '[DLC]NSFW_呻吟拟声与淫语对白',
    '[DLC]NSFW_亲吻与口部侍奉专项',
    '[DLC]NSFW_玩法_事后余韵',
    '[DLC]NSFW_玩法_高压调教',
    '[DLC]NSFW_玩法_灵术滤镜',
  ]) {
    assert.ok(!entries.includes(mustExclude), `DEFAULT_NSFW_TOGGLE_ENTRIES must exclude removed/default-OFF/玩法 entry ${mustExclude}`);
  }
  assert.ok(nt.includes('LEGACY_V1_34_DEFAULT_SET'), 'nsfw-toggle must migrate unmodified legacy 34-entry default scope');
  assert.ok(nt.includes('LEGACY_V2_35_DEFAULT_SET'), 'nsfw-toggle must migrate legacy 35-entry scope containing deleted 总目录');
  assert.ok(nt.includes('LEGACY_V2_34_DEFAULT_SET'), 'nsfw-toggle must migrate pre-split 34-entry green scope');
  assert.ok(nt.includes('LEGACY_V2_45_DEFAULT_SET'), 'nsfw-toggle must migrate legacy 45-entry scope with 玩法 ON');
}

// 5. P1-3: cijian-v2-seed.ts v7 migration + wbOnly + worldbook foreign guard
{
  const seed = read('lib/world/cijian-v2-seed.ts');
  const wb = read('lib/world/worldbook.ts');
  const verMatch = seed.match(/const CURRENT_SEED_VERSION\s*=\s*(\d+);/);
  assert.ok(verMatch && Number(verMatch[1]) >= 7, 'cijian-v2-seed version must be >= 7');
  assert.ok(seed.includes("'[DLC]NSFW_总目录'"), 'deleted 总目录 entry must be in legacy cleanup set');
  assert.ok(seed.includes("'[DLC]学年历与节庆'"), 'split calendar entry must be in legacy cleanup set');
  assert.ok(seed.includes("'[DLC]学年历_上半年'") && seed.includes("'[DLC]学年历_下半年'"), 'half-year calendar entries must be in legacy cleanup set');
  assert.ok(seed.includes("'[地点]028天衣云裳阙'"), 'renamed old place entry must be in legacy cleanup set');
  assert.ok(seed.includes('export function isCijianV2ActiveCard(): boolean'), 'isCijianV2ActiveCard must be exported');
  assert.ok(seed.includes('if (wbOnly) {'), 'ensureCijianV2Defaults must support wbOnly reset path');
  assert.ok(wb.includes('if (activeCardBooks && !activeCardBooks.has(book) && /此间天地/.test(book)) continue;'), 'buildInjectFromKeys must skip foreign cijian worldbook on other cards');
}

// 6. P1-4: world-clock.ts + world-wallet-clock-ui.ts manual clock calibration
{
  const wc = read('lib/world/world-clock.ts');
  const wcui = read('modules/world/world-wallet-clock-ui.ts');
  assert.ok(wc.includes('const useMvu = !!(latest.autoReadFloor && (mvuDate || mvuTime));'), 'readUnifiedWorldTime must respect autoReadFloor flag');
  assert.ok(wcui.includes('setWorldClock({ autoReadFloor: false, initialized: true });'), 'manual clock advance must disable autoReadFloor');
}

// 7. P1-5, P1-6 & P2: map-modal.ts + map-books-settings-ui.ts
{
  const mm = read('modules/world/map-modal.ts');
  const mb = read('modules/world/map-books-settings-ui.ts');
  assert.ok(mm.includes('wbEntryKey(getCurrentCardPrimaryWorldbook(), p.wb)'), 'map L3 addPlace must pass book-prefixed wbKey');
  assert.ok(mm.includes('const safeArt = safeImgUrl(art);'), 'map L3 art must pass through safeImgUrl');
  assert.ok(mm.includes('if (rt.card?.typer) { __win.clearInterval(rt.card.typer);'), 'openPlaceCard must clear previous typewriter interval');
  assert.ok(mm.includes("if (rt.altFocus) { rt.altFocus = ''; setAltFocus(rt, '', false); }"), 'search must clear rt.altFocus');
  assert.ok(mm.includes('if (box.isConnected) openCustomPlacesPanel(rt, true);'), 'custom places async refresh must check box.isConnected');
  assert.ok(mb.includes('const del = raw ?'), 'map settings must allow clearing invalid stored art URLs');
}

// 8. P1-7 & P2-5: 08-sakura-tablet-evolution.css
{
  const css = read('styles/08-sakura-tablet-evolution.css');
  assert.match(css, /\.th-phone\.th-phone-pad \.th-phone-frame \{[\s\S]*?background:\s*var\(--phone-frame,/, 'Sakura tablet frame must honor var(--phone-frame)');
  assert.match(css, /\.th-phone\.th-phone-pad \.th-phone-home \{\s*height:\s*18px;\s*width:\s*100%;\s*background:\s*transparent;\s*\}/, 'Sakura .th-phone-home must stay full-width clickable area');
  assert.ok(css.includes('.th-phone.th-phone-pad .th-phone-home::before {'), 'Sakura home pill styling must target ::before');
  assert.ok(css.includes('.th-phone.has-custom-wall .th-world-desktop.th-wd-v3::before {'), 'custom wallpaper must clear Konosuba radial mask');
}

// 9. P1-8: status-bar-review-ui.ts JSON parse + Escape close
{
  const rev = read('status-bar-review-ui.ts');
  assert.ok(rev.includes("item.newValue !== null && typeof item.newValue === 'object'"), 'review edit confirm must JSON.parse object values');
  assert.ok(rev.includes("const onEditEsc = (e: KeyboardEvent)"), 'review edit modal must support Escape close');
  const sbi = read('status-bar-init.ts');
  assert.ok(sbi.includes('[data-thm-l3].show [data-l3-act="close"]'), 'modal2 capture Escape must close map L3 card / drawers before closing map modal');
}

// 10. P1-9..13: WeChat, Tangxin, Shell, Desktop Widgets, World State, Settings
{
  const wx = read('modules/world/wechat.ts');
  const wxa = read('modules/world/wechat-appearance.ts');
  const tx = read('modules/world/tangxin.ts');
  const sh = read('Shell.vue');
  const dw = read('modules/world/desktop-widgets.ts');
  const ws = read('modules/world/world-state-ui.ts');
  const was = read('modules/world/world-app-settings.ts');
  const hub = read('modules/world/evolution-hub-ui.ts');

  assert.ok(wx.includes('let _lastChatId = \'\';'), 'wechat must track _lastChatId for settings inject fallback');
  assert.ok(!wx.includes('.filter(c => !c.isUser).slice(0, 30)'), 'wechat contacts picker must not truncate 33 immortals at 30');
  assert.ok(wx.includes('if (ev.isComposing || ev.keyCode === 229) return;'), 'wechat Enter-to-send must guard IME composition');
  assert.ok(wxa.includes("if (/^\\.thw-wx-app\\s*[~+]/.test(sel)) return '';"), 'wechat-appearance must block root sibling scope escape');
  assert.ok(tx.includes('else if (isLinkActive) void linkInteract('), 'tangxin gift during PK/mic must call linkInteract');
  assert.ok(tx.includes('if (ke.isComposing || ke.keyCode === 229) return;'), 'tangxin Enter-to-send must guard IME composition');
  assert.ok(tx.includes('function fillPromptVars('), 'tangxin must use single-pass fillPromptVars');
  assert.ok(sh.includes('@compositionend="onTapInput"'), 'Shell.vue Tap search must handle compositionend');
  assert.ok(/hostWindow\.document\?\.querySelector\(['"]\.th-dlg-overlay(?::not\(\[aria-hidden="true"\]\))?['"]\)/.test(sh), 'Shell.vue onTapKeydown must yield to upper th-dlg-overlay');
  assert.ok(dw.includes('getWStateConfig().spoilerFree !== false'), 'desktop widget must respect spoilerFree');
  assert.ok(dw.includes('getWalletSyncPrefs().followMvuMoney'), 'desktop widget wallet must sync MVU balance when enabled');
  assert.ok(ws.includes("const calHeroCard = showSec('season') && s.calendar"), 'world-state calendar hero card must respect season toggle');
  assert.ok(was.includes('if (panel.isConnected) panel.outerHTML = injectPlanPanelHtml(appId);'), 'world-app-settings async callbacks must check panel.isConnected');
  assert.ok(hub.includes('if (!okConfirm || anyBusy()) return true;'), 'evolution-hub-ui must re-check busy lock after thConfirm');
}

// 11. Zero unsafe <img src="${esc(...)}"> regressions across audited image sites
for (const rel of [
  'modules/npc-detail.ts',
  'modules/world/wechat.ts',
  'modules/world/wechat-helpers.ts',
  'modules/world/wechat-views.ts',
  'modules/world/map-modal.ts',
]) {
  const src = read(rel);
  assert.ok(src.includes('safeImgUrl'), `${rel} must use safeImgUrl for rendered image URLs`);
}

// 12. Pre-release hardening: jsDelivr avatar thumb + lightbox fallback + pinned CDN externals
{
  const sbi = read('status-bar-init.ts');
  assert.ok(sbi.includes("const ROLE_AVATAR_THUMB_BASE = 'https://testingcf.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@main/"), 'avatar thumbs must default to testingcf.jsdelivr.net');
  assert.ok(sbi.includes('i.onerror = u && u.startsWith(ROLE_AVATAR_BASE)'), 'showImage must fall back to thumbnail when full LFS avatar fails');
  const wp = fs.readFileSync(path.join(root, 'webpack.config.ts'), 'utf8');
  assert.ok(wp.includes("'lucide-static': 'https://testingcf.jsdelivr.net/npm/lucide-static@1.91.0/+esm'"), 'webpack.config.ts must pin lucide-static version');
  assert.ok(wp.includes("'@floating-ui/dom': 'https://testingcf.jsdelivr.net/npm/@floating-ui/dom@1.8.0/+esm'"), 'webpack.config.ts must pin @floating-ui/dom version');
}

console.log('PASS floating-v1 sakura audit fixes verified');

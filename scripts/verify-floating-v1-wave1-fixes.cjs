'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'src', '前端悬浮球V1');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// 1. 安全脱敏、套件导入对称、系统挂载正规卸载
const initMgr = read('modules/init-manager.ts');
assert.match(initMgr, /API_SECRET_KEYS[\s\S]*_th_world_api_v1[\s\S]*_th_api_presets_v1/, 'exportFullPack must strip API keys');
const setApp = read('modules/world/settings-app.ts');
assert.match(setApp, /prepareWorldImport[\s\S]*key\.startsWith\('_th_map_'\)[\s\S]*key\.startsWith\('_th_prompt_composer_v2_'\)/, 'prepareWorldImport must accept map and prompt composer v2 keys');
const shell = read('Shell.vue');
assert.doesNotMatch(shell, /c\.injectRecent\s*=\s*false/, 'Shell.vue must not corrupt numeric injectRecent with boolean false');
assert.match(shell, /saveEvoConfig\(\{\s*injectRecent:\s*0\s*\}\)/, 'Shell.vue must disable evolution mount via saveEvoConfig');

// 2. 隐藏 modal1 防串查、编辑改名、删除能力与快照二次确认
const domUtils = read('lib/dom-utils.ts');
assert.match(domUtils, /host1\.style\.display\s*!==\s*'none'/, 'qs/qsa must skip hidden modal1PortalHost descendants');
const sbInit = read('status-bar-init.ts');
const sbReview = read('status-bar-review-ui.ts');
assert.match(sbInit, /resolvedPath\.endsWith\('\.名称'\)/, 'applyEdit must intercept .名称 for atomic key rename');
assert.match(sbInit, /export async function deleteStatEntry/, 'status-bar-init must export deleteStatEntry');
assert.match(sbInit + '\n' + sbReview, /thConfirm\(\{\s*title:\s*'覆盖恢复快照'/, 'snapshot restore must confirm first');
const varRev = read('lib/variable-review.ts');
assert.match(varRev, /覆盖前自动保留一份当前状态保护快照/, 'restoreSnapshot must auto-backup current state');
const itemGrid = read('modules/item-skill-grid.ts');
assert.match(itemGrid, /th-btn-discard-skill/, 'showSkillDetail must provide skill deletion');
const hoverTip = read('modules/hover-tip.ts');
assert.match(hoverTip, /deleteStatEntry\(editPath,\s*name,\s*'状态'\)/, 'status detail must support deletion');
assert.match(hoverTip, /deleteStatEntry\(editPath,\s*name,\s*'衣物'\)/, 'clothing detail must support deletion');
const stashIo = read('modules/stash-io.ts');
assert.doesNotMatch(stashIo, /tags:\s*\(item\.tags\s*\|\|\s*\[\]\)\.slice\(0,\s*1\)/, 'stash-io must preserve multi-tags');

// 3. 全站统一生态浓度模块 eco-kit.ts 及全量接入
const ecoKit = read('lib/world/eco-kit.ts');
assert.match(ecoKit, /export const ECO_MAX = 100;/, 'eco-kit must standardize max=100');
assert.match(ecoKit, /export function normEco\(/, 'eco-kit must normalize legacy >100 values');
const ecoApps = [
  'modules/world/bili.ts', 'modules/world/red.ts', 'modules/world/forum.ts',
  'modules/world/tangxin.ts', 'modules/world/cal.ts', 'modules/world/diary.ts',
  'modules/world/meituan.ts', 'modules/world/taobao.ts', 'modules/world/browser.ts',
  'modules/world/fanfan.ts', 'modules/world/xmly.ts',
];
for (const rel of ecoApps) {
  const src = read(rel);
  assert.match(src, /from '\.\.\/\.\.\/lib\/world\/eco-kit'/, `${rel} must import eco-kit`);
  assert.doesNotMatch(src, /type="range"[^>]*max="200"/, `${rel} must not keep max="200" range sliders`);
}

// 4. 单点 P0 修复核验
const bili = read('modules/world/bili.ts');
assert.match(bili, /\.thw-set2-detail/, 'bili must bind catWb on .thw-set2-detail');
assert.match(bili, /getPromptText\('bili\.detail'\)[\s\S]*?\+\s*'\\n\\n'\s*\+\s*ecoDirective\(\)/, 'bili.detail must include ecoDirective');
assert.match(bili, /getPromptText\('bili\.echo'\)[\s\S]*?\+\s*'\\n\\n'\s*\+\s*ecoDirective\(\)/, 'bili.echo must include ecoDirective');
assert.doesNotMatch(bili, /if \(v && !v\.detailLoaded && !v\.isMine\) void genDetail\(id\);/, 'bili must not auto-burn API on opening video');

const red = read('modules/world/red.ts');
assert.match(red, /\.thw-set2-detail/, 'red must bind catWb on .thw-set2-detail');

const tangxin = read('modules/world/tangxin.ts');
assert.match(tangxin, /sourceRef:\s*'tangxin:friend:'\s*\+\s*f\.id/, 'tangxin friend sync must pass sourceRef/persona/greeting');
assert.match(tangxin, /r\.link\.mode === 'pk'/, 'tangxin onSend must route PK messages to linkInteract');
assert.match(tangxin, /回放归档（只读）/, 'tangxin replay rooms must be read-only');
assert.match(tangxin, /wbGate:\s*\(\)\s*=>\s*isFeatureOn\('tangxin',\s*'syncWb'\)/, 'tangxin injectPlan must define wbGate');

const txStore = read('lib/world/tangxin-store.ts');
assert.match(txStore, /if \(!res\.debited\) return -1;/, 'tangxin addCoins must reject when cash debit fails');

const wechat = read('modules/world/wechat.ts');
assert.match(wechat, /openSheet\(\{\s*kind:\s*'contactEdit',\s*contactId:\s*_ceDraft\.id\s*\|\|\s*null\s*\}\)/, 'wechat wbPick return must preserve editing contactId');

const callMod = read('modules/world/call.ts');
assert.match(callMod, /injectPlanPanelHtml\('call'\)/, 'call settings must render injectPlanPanelHtml');
assert.match(callMod, /openSessionMemory\(sessionIdOf\(first\)\)/, 'call memory button must open real sessionIdOf(record)');

const diary = read('modules/world/diary.ts');
assert.match(diary, /function syncAllowed\([\s\S]*lockExcludeSync/, 'diary must honor lockExcludeSync setting');

const cal = read('modules/world/cal.ts');
assert.match(cal, /function dayFestAndBirthday\(/, 'cal must unify festivalFromWb and NPC birthdays across views');

console.log('PASS wave1 fixes: security, modal isolation, rename/delete, unified eco-kit (active apps), and all P0 app fixes');

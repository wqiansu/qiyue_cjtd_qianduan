#!/usr/bin/env node
'use strict';

// Wave 10 final closure gate:
// 1. Full modular Meowssiah-4H-稳态适配预设.json (valid ST preset, >=20 modular entries, 4H-safe params, zero catgodml)
// 2. social.pulse contract & PulseSocialAppId stripped of retired weibo residue
// 3. ZERO .ts/.vue files > 2,000 lines across src/前端悬浮球V1
// 4. CSS @media max-width = 0 and !important slimmed <= 560 across styles/*.css
// 5. Flagship UX/UI polish markers present for evolution, wechat, and forum
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(SRC, rel), 'utf8');

// 1. Full modular 4H preset (both built into prompt-composer.ts AND optional standalone JSON)
const composerSrc = read('lib/prompt-composer.ts');
assert.match(composerSrc, /export function create4hSteadystateWorldGroup/, 'prompt-composer must embed 4H world group');
assert.match(composerSrc, /export function create4hSteadystateSummaryGroup/, 'prompt-composer must embed 4H summary group');
assert.match(composerSrc, /world\.4h\.anti-omniscience/, 'built-in 4H world group must include anti-omniscience module');
assert.match(composerSrc, /world\.4h\.adaptive-prose/, 'built-in 4H world group must include adaptive-prose module');
const preset = JSON.parse(read('presets/Meowssiah-4H-稳态适配预设.json'));
assert.ok(Array.isArray(preset.prompts) && preset.prompts.length >= 25, '4H preset must contain >=25 modular entries');
assert.equal(preset.frequency_penalty, 0, '4H preset frequency_penalty must be 0');
assert.equal(preset.presence_penalty, 0, '4H preset presence_penalty must be 0');
assert.equal(preset.assistant_prefill, '', '4H preset assistant_prefill must be empty');
assert.equal(preset.continue_prefill, false, '4H preset continue_prefill must be false');
assert.ok(preset.openai_max_tokens >= 16384, '4H preset openai_max_tokens must be >= 16384');
const presetRaw = read('presets/Meowssiah-4H-稳态适配预设.json');
assert.doesNotMatch(presetRaw, /catgodml/, '4H preset must not rely on external catgodml macros');

// 2. social.pulse & PulseSocialAppId clean of weibo
const contracts = read('lib/world/action-contracts.ts');
const socialPulseSlice = contracts.slice(contracts.indexOf("register('social.pulse'"));
assert.doesNotMatch(socialPulseSlice, /\bweibo\b/, 'social.pulse contract must not contain retired weibo');
const worldPulse = read('lib/world/world-pulse.ts');
assert.match(worldPulse, /export type PulseSocialAppId = 'forum' \| 'wechat' \| 'diary' \| 'cal';/, 'PulseSocialAppId must exclude weibo');

// 3. Zero .ts/.vue files > 2,000 lines
function walk(dir) {
  let out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out = out.concat(walk(p));
    else if (ent.name.endsWith('.ts') || ent.name.endsWith('.vue')) out.push(p);
  }
  return out;
}
const oversized = walk(SRC)
  .map(p => ({ rel: path.relative(SRC, p), lines: fs.readFileSync(p, 'utf8').split(/\r?\n/).length }))
  .filter(x => x.lines > 2000);
assert.deepEqual(oversized, [], `No .ts/.vue files may exceed 2000 lines, found: ${JSON.stringify(oversized)}`);

// 4. CSS hygiene
const cssDir = path.join(SRC, 'styles');
let totalImp = 0;
let totalMedia = 0;
for (const f of fs.readdirSync(cssDir).filter(x => x.endsWith('.css'))) {
  const txt = fs.readFileSync(path.join(cssDir, f), 'utf8');
  totalImp += (txt.match(/!important/g) || []).length;
  totalMedia += (txt.match(/@media[^{]*max-width/g) || []).length;
}
assert.equal(totalMedia, 0, 'styles/*.css must have 0 @media max-width rules');
assert.ok(totalImp <= 560, `styles/*.css !important count should be <= 560, got ${totalImp}`);

// 5. Flagship polish markers
assert.match(read('modules/world/evolution-hub-ui.ts'), /thw-evo-report-digest/, 'evolution-hub-ui must use dark-glass 星暮 report classes');
assert.match(read('modules/world/wechat-views.ts'), /thw-wx-welcome/, 'wechat-views.ts must render polished PC welcome card');
assert.match(read('modules/world/forum.ts'), /thw-frm-prow-excerpt/, 'forum.ts must render post excerpts');
assert.match(read('modules/world/forum.ts'), /thw-frm-hotrank/, 'forum.ts must render ranked hot-search badges');

console.log(`verify-floating-v1-wave10-closure: PASS (4H preset=${preset.prompts.length} entries, oversized=0, styles !important=${totalImp})`);

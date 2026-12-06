'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// 1. 4H model capabilities + compact schema + think_nya stripping
const cap = read('lib/world/model-capabilities.ts');
assert.match(cap, /export function is4hOrGemini4Model/, '4H model detector must be exported');
assert.match(cap, /export function summarizeCompactSchema/, 'compact schema summarizer must be exported');
assert.match(cap, /is4hModel/, 'ModelCapability must expose is4hModel');

const env = read('lib/json-envelope.ts');
assert.match(env, /think_nya/, 'stripThinkTags must strip think_nya / scratchpad tags');

// 2. Modern 2026 API controls + 4H steady-state preset
const apiSet = read('modules/api-settings.ts');
assert.match(apiSet, /th-api-wireschema/, 'api-settings must expose wire_schema_mode');
assert.match(apiSet, /th-api-apply-4h/, 'api-settings must expose 1-click 4H parameters button');
assert.match(apiSet, /th-api-reasoning/, 'api-settings must expose reasoning_effort');
assert.match(apiSet, /th-api-timeout/, 'api-settings must expose timeout_sec');

const composer = read('lib/prompt-composer.ts');
assert.match(composer, /export function create4hSteadystateWorldGroup/, '4H steady-state prompt group must exist');
const promptSet = read('modules/prompt-settings.ts');
assert.match(promptSet, /preset-4h/, 'prompt-settings must expose 1-click 4H steady-state preset button');

const presetPath = path.join(root, 'presets', 'Meowssiah-4H-稳态适配预设.json');
assert.ok(fs.existsSync(presetPath), 'standalone Meowssiah-4H preset JSON must exist');
const presetJson = JSON.parse(fs.readFileSync(presetPath, 'utf8'));
assert.ok(Array.isArray(presetJson.prompts) && presetJson.prompts.length >= 10, '4H preset must contain structured prompts');
assert.equal(presetJson.continue_prefill, false, '4H preset must disable trailing assistant prefill');

// 3. World Desktop removes misclick pulse buttons; Evolution Hub owns pulse with confirm + visible report
const worldApp = read('modules/world/world-app.ts');
assert.doesNotMatch(worldApp, /data-world-pulse="world"/, 'World Desktop hero must not keep instant-fire world pulse button');
assert.doesNotMatch(worldApp, /data-world-pulse="social"/, 'World Desktop hero must not keep instant-fire social pulse button');

const hub = read('modules/world/evolution-hub-ui.ts');
assert.match(hub, /确认执行「世界脉搏」/, 'Evolution hub world pulse must require confirmation');
assert.match(hub, /确认执行「全网联动」/, 'Evolution hub social pulse must require confirmation');
assert.match(hub, /data-evo-hub-report/, 'Evolution hub must render visible pulse result report panel');

const pulse = read('lib/world/world-pulse.ts');
assert.match(pulse, /export function getLastPulseReport/, 'world-pulse must persist and expose PulseRunReport');

// 4. Schema compaction, TavernHelper.injectPrompts fallback, frost_moon gate, chat-slot isolation, shared materials
const aiChat = read('lib/world/ai-chat.ts');
assert.match(aiChat, /summarizeCompactSchema/, 'ai-chat must use compact schema outline when wireSchema is active');
assert.match(aiChat, /TavernHelper\?\.injectPrompts/, 'ai-chat must fallback to TavernHelper.injectPrompts');
assert.match(aiChat, /【相关联系人档案】/, 'ai-chat must inject matched contact context across apps');

const evo = read('modules/world/evolution.ts');
assert.match(evo, /getActiveWorldPackId\(\) === 'frost_moon' \? festivalsOn/, 'evolution sidebar clock must gate frost_moon festivals');

const store = read('lib/world/world-store.ts');
assert.match(store, /_th_world_slot::/, 'world-store must isolate per-chat save slots');
assert.match(store, /export function isChatScopedWorldKey/, 'world-store must classify chat-scoped vs global-pref keys');

const summarize = read('modules/ai-summarize.ts');
assert.match(summarize, /<materials>/, 'ai-summarize must deduplicate shared entries into <materials>');

console.log('Wave 8 (4H preset + Evolution Pulse UX + audit closure) contract gate passed.');

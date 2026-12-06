'use strict';

// Focused offline contract check for the call app's unified injection plan.
// It intentionally inspects source only; real host writes remain runtime-gated.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'modules', 'world', 'call.ts');
const source = fs.readFileSync(file, 'utf8');

assert.match(source, /registerInjectPlan\(\{[\s\S]*?appId:\s*APP_ID/);
assert.match(source, /id:\s*'recent-summaries'/, 'call summary segment is registered');
assert.match(source, /id:\s*'recent-transcripts'/, 'call transcript segment remains registered');
assert.match(source, /function callSummaryText\(rec:\s*CallRecord\)/);
assert.match(source, /r\.lines\.length \|\| r\.missed/, 'summary includes missed calls without inventing transcript lines');
assert.match(source, /picked = scopeIds == null \? records\.slice\(0, 8\)/, 'summary has a bounded default selection');
assert.match(source, /meta:\s*\{ 通话数: String\(picked\.length\), 形式: '摘要' \}/);

const planBlock = source.slice(source.indexOf('registerInjectPlan({'), source.indexOf('// ==================== 提示词模板注册 ===================='));
assert.doesNotMatch(planBlock, /writeWorldJson|updateWorldbook|replaceWorldbook|addLine\(/, 'registering the plan must not write call data');

console.log('PASS V1 call injection plan: bounded summaries, selectable transcripts, no default writes');

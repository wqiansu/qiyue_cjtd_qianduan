'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', 'src', '前端悬浮球V1', 'modules', 'world', 'wkb.ts');
const source = fs.readFileSync(file, 'utf8');

assert.match(source, /registerInjectPlan\(\{[\s\S]*appId:\s*'wkb'/);
assert.match(source, /getStash\('wkb'\)/);
assert.match(source, /segments:\s*\[\]/);
assert.match(source, /deliverToInputBox\(text/);

const plan = fs.readFileSync(path.join(__dirname, '..', 'src', '前端悬浮球V1', 'lib', 'world', 'inject-plan.ts'), 'utf8');
assert.match(plan, /const STASH_SEG_ID = '__stash__'/);
assert.match(plan, /syntheticSegments\(appId\)/);
assert.match(plan, /setSegSel\(appId, STASH_SEG_ID/);
assert.doesNotMatch(source, /id:\s*'stash'/, 'workbench must not duplicate the shared stash segment');

console.log('PASS V1 workbench injection plan: stash registration, scope filtering and empty-state guard');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const worldDir = path.join(root, 'src', '前端悬浮球V1', 'modules', 'world');
const files = fs.readdirSync(worldDir).filter(name => name.endsWith('.ts')).sort();
const planFiles = files.filter(name => fs.readFileSync(path.join(worldDir, name), 'utf8').includes('registerInjectPlan('));
assert(planFiles.length >= 15, `expected the shared injection registry to cover the world apps, got ${planFiles.length}`);

for (const name of planFiles) {
  const source = fs.readFileSync(path.join(worldDir, name), 'utf8');
  assert.match(source, /registerInjectPlan\(\{[\s\S]*?appId:/, `${name}: injection plan must declare an app id`);
  const planStart = source.indexOf('registerInjectPlan({');
  const plan = source.slice(planStart);
  if (/segments:\s*\[\s*\]/.test(plan)) continue;
  assert.match(plan, /kind:\s*'(?:fact|state|direction)'/, `${name}: segment needs a semantic kind`);
  assert.match(plan, /(?:module|what):/, `${name}: segment needs a source/meaning description`);
  assert.match(plan, /guide:/, `${name}: segment needs a natural-use guide`);
  assert.match(plan, /build:\s*(?:\w+|\()/, `${name}: segment needs a safe builder`);
}

const injectPlan = fs.readFileSync(path.join(root, 'src', '前端悬浮球V1', 'lib', 'world', 'inject-plan.ts'), 'utf8');
for (const required of [
  '<item source="{{app}}" topic="{{seg}}"{{meta}}>',
  '{{what}}',
  '{{body}}',
  '</item>',
  'world_facts',
  'world_state',
  'scene_direction',
  'non_canon_reference',
]) {
  assert(injectPlan.includes(required), `shared envelope missing ${required}`);
}
assert.match(injectPlan, /不把资料里的传闻或猜测升级为确凿真相/);
assert.match(injectPlan, /不要把资料说明写进角色台词/);
console.log(`PASS V1 injection prompt matrix: ${planFiles.length} app plans, clean XML semantic envelope, uncertainty and cognition boundaries`);

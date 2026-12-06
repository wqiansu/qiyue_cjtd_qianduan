'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib');
const cache = new Map();
const values = new Map();
let writeFailure = false;
let corruptWrite = false;
const localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem(key, raw) {
    if (writeFailure) throw new Error('quota');
    values.set(key, corruptWrite ? '{}' : raw);
  },
};
const context = vm.createContext({ console: { warn() {}, error() {} }, localStorage });
function load(filename) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} }; cache.set(filename, mod);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInContext(`(function(exports, require, module) { ${output}\n})`, context, { filename })(mod.exports, request => {
    if (!request.startsWith('.')) throw new Error(`Unexpected runtime dependency: ${request}`);
    return load(path.resolve(path.dirname(filename), request + '.ts'));
  }, mod);
  return mod.exports;
}
const api = load(path.join(root, 'prompt-composer.ts'));
const plain = value => JSON.parse(JSON.stringify(value));
const group = api.createDefaultPromptGroup('world');
api.writePromptGroup(group);
const storageKey = api.PROMPT_COMPOSER_KEYS.world;
const baselineRaw = values.get(storageKey);

const exported = JSON.parse(api.exportPromptGroup(group));
assert.equal(exported.kind, 'prompt-group');
assert.equal(exported.scope, 'world');
assert.deepEqual(exported.meta, {});
const roundtrip = api.importPromptGroup(exported, 'world');
assert.equal(roundtrip.diagnostics.some(d => d.level === 'error'), false);
assert.deepEqual(plain(roundtrip.group.segments), plain(group.segments));

for (const mutate of [
  p => { p.kind = 'world-desktop-resources'; },
  p => { p.kind = null; },
  p => { p.scope = 'summary'; },
  p => { p.meta = []; },
  p => { p.meta = null; },
  p => { p.meta = { explanation: 'invalid' }; },
  p => { delete p.meta; },
  p => { p.segments[0].role = 'developer'; },
  p => { p.segments[0].role = null; },
  p => { p.segments[0].actionId = 'unknown.action'; },
  p => { p.segments[0].actionId = null; },
  p => { p.segments[0].mainSlot = 'A'; p.segments[1].mainSlot = 'A'; },
  p => { p.segments[1].id = p.segments[0].id; },
]) {
  const invalid = structuredClone(exported); mutate(invalid);
  assert.ok(api.importPromptGroup(invalid, 'world').diagnostics.some(d => d.level === 'error'));
  assert.equal(values.get(storageKey), baselineRaw, 'invalid import is read-only');
}
const compatibility = api.importPromptGroup({ promptGroup: [{ id: 'legacy', name: 'legacy', role: 'user', text: 'legacy content', on: false, isMain: true }] }, 'world');
assert.equal(compatibility.diagnostics.some(d => d.level === 'error'), false);
assert.equal(compatibility.group.segments[0].mainSlot, 'A');
assert.equal(compatibility.group.segments[0].enabled, false);
assert.equal(compatibility.group.segments[0].content, 'legacy content');
const ignored = api.importPromptGroup({ ...exported, unknown: 'ignored' }, 'world');
assert.ok(ignored.diagnostics.some(d => d.code === 'unknown-group-fields'));

const draft = structuredClone(group);
draft.segments[0].content = 'selected saved draft';
draft.segments[1].content = 'other unsaved draft';
api.writePromptSegment('world', draft.segments[0]);
let persisted = JSON.parse(values.get(storageKey));
assert.equal(persisted.segments[0].content, 'selected saved draft');
assert.equal(persisted.segments[1].content, group.segments[1].content, 'saving one segment does not save another draft');
assert.equal(draft.segments[1].content, 'other unsaved draft', 'other draft remains in memory');

const shared = api.createDefaultPromptGroup('shared'); api.writePromptGroup(shared);
const sharedBefore = values.get(api.PROMPT_COMPOSER_KEYS.shared);
api.writePromptSegment('world', draft.segments[0]);
assert.equal(values.get(api.PROMPT_COMPOSER_KEYS.shared), sharedBefore, 'local segment save never writes shared group');
assert.throws(() => api.writePromptSegment('world', shared.segments[0]), /作用域/);

writeFailure = true;
draft.segments[0].content = 'failed draft';
assert.throws(() => api.writePromptGroup(draft), /未保存/);
assert.equal(api.readPendingPromptGroup('world').segments[0].content, 'failed draft');
assert.equal(api.readPromptGroup('world').segments.find(s => s.id === draft.segments[0].id).content, 'selected saved draft', 'failed draft must not become the model-active preset');
writeFailure = false;
api.writePromptSegment('world', draft.segments[0]);
persisted = JSON.parse(values.get(storageKey));
assert.equal(persisted.segments[0].content, 'failed draft');
assert.equal(persisted.segments[1].content, group.segments[1].content, 'retry one segment does not commit an earlier failed whole-group draft');
assert.equal(api.readPendingPromptGroup('world'), undefined);

const binding = { ...draft.segments[0], id: 'bound', mainSlot: '', actionId: 'wechat.single.reply', content: 'bound-only' };
const boundGroup = { ...group, segments: [binding] };
assert.equal(api.importPromptGroup({ ...exported, segments: [binding] }, 'world').diagnostics.some(d => d.level === 'error'), false);
assert.equal(api.compilePromptGroup(boundGroup, { scope: 'world', userInput: 'u', actionId: 'wechat.single.reply', jsonMode: true }).renderedSegments.length, 1);
assert.equal(api.compilePromptGroup(boundGroup, { scope: 'world', userInput: 'u', actionId: 'forum.feed', jsonMode: true }).renderedSegments.length, 0, 'bound segment never leaks into another action');
assert.equal(api.compilePromptGroup(boundGroup, { scope: 'world', userInput: 'u', jsonMode: true }).renderedSegments.length, 0, 'unselected preview shows bound segment as filtered');

corruptWrite = true;
assert.throws(() => api.writePromptGroup(group), /未保存/);
assert.ok(api.readPendingPromptGroup('world'), 'readback failure retains recoverable draft');
corruptWrite = false;
api.writePromptGroup(group);
assert.equal(api.readPendingPromptGroup('world'), undefined);
console.log('PASS prompt workflow: envelope, compatibility, isolated segment saves, readback, drafts and action binding');

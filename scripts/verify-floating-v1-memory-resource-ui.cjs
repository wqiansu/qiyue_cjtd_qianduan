'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const memoryUi = fs.readFileSync(path.resolve(__dirname, '../src/前端悬浮球V1/modules/world/memory-center.ts'), 'utf8');

assert.match(memoryUi, /data-mem-export-diagnostic/, 'memory center must expose diagnostic export');
assert.match(memoryUi, /previewText: diag\.previewText/, 'diagnostic export must include the user-visible preview');
assert.match(memoryUi, /data-memory-operation-failure/, 'memory center must render a recoverable failure state');
assert.match(memoryUi, /data-mem-retry/, 'memory center must expose retry');
assert.match(memoryUi, /data-mem-ignore/, 'memory center must expose explicit ignore');
assert.match(memoryUi, /记忆数据未改变/, 'ignore must state that memory data is unchanged');

function declaration(source, names) {
  const file = ts.createSourceFile('ui.ts', source, ts.ScriptTarget.Latest, true);
  return file.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text)).map(node => node.getText(file)).join('\n');
}
function compile(source) {
  return ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
}
function downloads() {
  const events = [], timers = [], blobs = [];
  const doc = {
    body: { appendChild() { events.push('append'); } },
    createElement() { return { click() { events.push('click'); }, remove() { events.push('remove'); } }; },
  };
  return {
    events, timers, blobs, doc,
    URL: { createObjectURL(blob) { blobs.push(blob); return 'blob:test'; }, revokeObjectURL() { events.push('revoke'); } },
    setTimeout(fn, delay) { timers.push({ fn, delay }); },
  };
}
async function main() {
  const dl = downloads();
  let modelText = '   ';
  const mem = vm.createContext({ Blob, document: dl.doc, URL: dl.URL, setTimeout: dl.setTimeout, rootEl: () => null, makeSummarizer: () => async () => modelText, _summarizerFailure: '' });
  vm.runInContext(compile(declaration(memoryUi, ['trackedSummarizer', 'downloadMemoryJson'])), mem);
  await assert.rejects(mem.trackedSummarizer()({}), /空记忆/, 'empty model output must produce recoverable failure');
  assert.match(mem._summarizerFailure, /空记忆/, 'swallowed library errors remain visible to the UI');
  modelText = '有效记忆';
  assert.equal(await mem.trackedSummarizer()({}), modelText);
  mem.downloadMemoryJson({ previewText: '完整诊断正文' }, 'diagnostic.json');
  assert.deepEqual(dl.events, ['append', 'click', 'remove'], 'URL must remain valid when browser starts download');
  assert.ok(dl.timers[0].delay >= 1000);
  dl.timers[0].fn();
  assert.equal(dl.events.at(-1), 'revoke');
  assert.equal(JSON.parse(await dl.blobs[0].text()).previewText, '完整诊断正文');
  console.log('memory UI: recovery, full download payload, delayed URL release passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

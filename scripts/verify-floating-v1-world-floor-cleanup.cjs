'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const lib = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib');
const source = path.join(lib, 'world', 'ai-chat.ts');
function loadTypeScript(filename, dependencies, globals = {}) {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const result = { exports: {} };
  const requireMock = name => { assert.ok(name in dependencies, `Unexpected dependency ${name}`); return dependencies[name]; };
  vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, { console, setTimeout, clearTimeout, ...globals }, { filename })(result.exports, requireMock, result);
  return result.exports;
}
const output = ts.transpileModule(fs.readFileSync(source, 'utf8'), {
  fileName: source,
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const floors = [
  { name: '玩家', message: '普通正文<br><!--th-world-inject:legacy-a-->旧批次<!--/th-world-inject:legacy-a-->' },
  { name: '角色', message: '旧格式交叉 <!--th-world-inject:legacy-x-->A <!--th-world-inject:legacy-y-->B<!--/th-world-inject:legacy-x--> C<!--/th-world-inject:legacy-y--> 保留' },
  { name: '角色', message: '前情 [[th-world-inject:batch-a]]注入一[[th-world-inject-meta:theater|剧场|番外|direction|1|applied]][[/th-world-inject:batch-a]] 中间 [[th-world-inject:batch-b]]注入二[[/th-world-inject:batch-b]] 尾声' },
  { name: '角色', message: '保留开标记 [[th-world-inject:forged]]以及错配 [[/th-world-inject:other]] 和普通文本' },
  { name: '角色', message: '[[th-world-inject:empty]][[/th-world-inject:empty]]' },
  { name: '角色', message: '交叉 [[th-world-inject:cross-a]]A [[th-world-inject:cross-b]]B[[/th-world-inject:cross-a]] C[[/th-world-inject:cross-b]] 仍保留' },
  { name: '角色', message: '嵌套 [[th-world-inject:nest-a]]A [[th-world-inject:nest-a]]B[[/th-world-inject:nest-a]] C[[/th-world-inject:nest-a]] 仍保留' },
];
let extractArgs;
let stripArgs;
const window = {
  __th_world_readcfg__: {
    getGlobalReadConfig: () => ({
      extractTags: ['<content>', '</content>'],
      excludeTags: [{ head: '<think>', tail: '</think>' }],
    }),
    extractByTags: (text, tags) => { extractArgs = tags; return null; },
    stripExcludeTags: (text, tags) => { stripArgs = tags; return text.replace(/<think>[\s\S]*?<\/think>/g, ''); },
  },
  getChatMessages: () => floors,
  getLastMessageId: () => floors.length - 1,
};
const noOp = () => {};
const injectBatch = loadTypeScript(path.join(lib, 'world', 'inject-batch.ts'), {});
const deps = {
  './world-api': { resolveWorldApiConfig: noOp }, '../tavern-api': { getRoot: () => window, getTavernChatId: noOp },
  './memory': {}, './world-prompts': { buildPromptWbContext: noOp, expandLocalMacros: x => x, resolveQualityBlocks: noOp, getActionTaskText: noOp },
  './worldbook': { buildInjectFromKeys: noOp }, './media': { isImageBackendReady: () => false },
  './world-store': { getWorldConfig: () => ({}), DEFAULT_WORLD_CONFIG: {} }, './world-globals': {}, './prompt-kit': {},
  '../prompt-composer': { compilePromptGroup: noOp, readPromptGroup: noOp }, '../json-envelope': { requestJsonWithRetry: noOp, isJsonEnvelopeSuccess: noOp },
  './action-contracts': { getWorldActionContract: noOp }, './contacts': { getUserContact: noOp }, '../runtime-scope': { worldRuntime: {} },
  './model-capabilities': { normalizeModelMessages: noOp },
  './inject-batch': injectBatch,
};
const moduleResult = { exports: {} };
const requireMock = name => { assert.ok(name in deps, `Unexpected dependency ${name}`); return deps[name]; };
vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, { window, console, setTimeout, clearTimeout }, { filename: source })(moduleResult.exports, requireMock, moduleResult);

const result = moduleResult.exports.readTavernFloors(floors.length);
assert.match(result, /普通正文/, 'ordinary floor text survives legacy cleanup');
assert.match(result, /旧格式交叉 <!--th-world-inject:legacy-x-->.*保留/, 'crossed legacy markers fail closed');
assert.match(result, /前情/);
assert.match(result, /中间/);
assert.match(result, /尾声/);
assert.doesNotMatch(result, /注入一|注入二|旧批次|th-world-inject-meta/);
assert.match(result, /保留开标记 \[\[th-world-inject:forged\]\]/, 'unclosed forged markers remain unchanged');
assert.match(result, /错配 \[\[\/th-world-inject:other\]\]/, 'mismatched markers remain unchanged');
assert.doesNotMatch(result, /empty/, 'a floor emptied by cleanup is filtered out');
assert.match(result, /交叉 \[\[th-world-inject:cross-a\]\].*仍保留/, 'crossed markers fail closed');
assert.match(result, /嵌套 \[\[th-world-inject:nest-a\]\].*仍保留/, 'nested markers fail closed');
assert.deepEqual(extractArgs, ['<content>', '</content>'], 'existing extraction rules still run');
assert.equal(stripArgs[0].head, '<think>', 'existing exclusion rules still run');
console.log('PASS V1 world floor cleanup: current/legacy batches, multiple blocks, malformed markers, extraction/exclusion and empty-floor filtering');

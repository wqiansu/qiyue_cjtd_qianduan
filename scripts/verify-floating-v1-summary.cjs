'use strict';
/**
 * 可重复的离线总结验收：加载实际 schema/外壳/编译器，提取实际请求 builder
 * 与发送函数；仅模拟世界书/宿主读取和模型响应，不访问酒馆、不调用付费 API。
 * 运行：node scripts/verify-floating-v1-summary.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const ROOT = path.resolve(__dirname, '..');
const LIB = path.join(ROOT, 'src', '前端悬浮球V1', 'lib');
const cache = new Map();
const memoryStorage = new Map();
const localStorage = { getItem: key => memoryStorage.get(key) ?? null, setItem: (key, value) => memoryStorage.set(key, value) };
function loadTs(filename) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} }; cache.set(filename, mod);
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, { fileName: filename, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const localRequire = request => request.startsWith('.') ? loadTs(path.resolve(path.dirname(filename), request + '.ts')) : require(request);
  const execute = vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, { localStorage, console }, { filename });
  execute(mod.exports, localRequire, mod); return mod.exports;
}
const schema = loadTs(path.join(LIB, 'ai-summary-schema.ts'));
const envelope = loadTs(path.join(LIB, 'json-envelope.ts'));
const kinds = ['location', 'event', 'stash-item', 'stash-skill', 'stash-status', 'stash-clothing'];
for (const kind of kinds) {
  const outer = schema.buildSummaryEnvelopeSchema(kind);
  assert.equal(outer.type, 'object');
  assert.equal(outer.required.join(','), 'results');
  assert.equal(outer.properties.results.type, 'array');
  const item = kind === 'location' || kind === 'event' ? { name: '测试', desc: '' } : { name: '测试' };
  const data = { results: [{ task_id: 't1', items: [item] }, { task_id: 't2', items: [] }] };
  assert.equal(schema.validateSummaryData(kind, data, ['t1', 't2']).results.length, 2);
}
assert.throws(() => schema.validateSummaryData('location', { results: [{ task_id: 't1', items: [] }] }, ['t1', 't2']), /缺少任务/);
assert.throws(() => schema.validateSummaryData('location', { results: [{ task_id: 't1', items: [] }, { task_id: 't1', items: [] }] }, ['t1']), /重复/);
assert.throws(() => schema.validateSummaryData('location', { results: [{ task_id: 'other', items: [] }] }, ['t1']), /未知/);
assert.throws(() => schema.validateSummaryData('location', { results: [{ task_id: 't1', items: [{ name: 'x', desc: '', tags: [] }] }] }, ['t1']), /schema/);
assert.equal(schema.validateSummaryData('stash-item', { results: [{ task_id: 't1', items: [{ name: 'x', 数量: '1' }] }] }, ['t1']).results[0].items[0].数量, 1, 'numeric string integer should normalize cleanly');
assert.throws(() => schema.validateSummaryData('stash-item', { results: [{ task_id: 't1', items: [{ name: 'x', 数量: '非数字' }] }] }, ['t1']), /schema/);
assert.throws(() => schema.validateSummaryData('stash-clothing', { results: [{ task_id: 't1', items: [{ name: 'x', 穿着情况: '错误枚举' }] }] }, ['t1']), /schema/);

// 从实际 UI 模块取纯 builder/发送函数，隔离 DOM 初始化和写入行为。
const sourceFilename = path.join(ROOT, 'src', '前端悬浮球V1', 'modules', 'ai-summarize.ts');
const source = fs.readFileSync(sourceFilename, 'utf8');
const sourceAst = ts.createSourceFile(sourceFilename, source, ts.ScriptTarget.Latest, true);
const names = new Set(['buildBucketInput', 'buildBucketRequest', 'adaptSummaryRequest', 'assertSummaryCompiled', 'resolveSummarySkipWireSchema', 'callSummaryGenerateRaw', 'sendOneBucket']);
const functions = sourceAst.statements.filter(node => ts.isFunctionDeclaration(node) && names.has(node.name?.text));
assert.equal(functions.length, names.size, '实际总结 builder 或发送函数更名后请同步验收入口');
const configFilename = path.join(LIB, 'config.ts');
const configAst = ts.createSourceFile(configFilename, fs.readFileSync(configFilename, 'utf8'), ts.ScriptTarget.Latest, true);
let businessSystemPrompt = '';
for (const node of configAst.statements) {
  if (!ts.isVariableStatement(node)) continue;
  for (const declaration of node.declarationList.declarations) {
    if (declaration.name.getText(configAst) === 'AI_SUMMARY_SYSTEM_PROMPT') businessSystemPrompt = declaration.initializer.text;
  }
}
assert.ok(businessSystemPrompt, '未读到实际业务 system 提示词');
const composer = loadTs(path.join(LIB, 'prompt-composer.ts'));
const modelCapabilities = loadTs(path.join(LIB, 'world', 'model-capabilities.ts'));
const sourceExports = {};
let styleSuffix = '\n文风：凝练';
const environment = {
  exports: sourceExports, console, ...composer, ...schema, ...envelope,
  AI_SUMMARY_SYSTEM_PROMPT: businessSystemPrompt,
  ...modelCapabilities,
  getAiStyleSuffix: () => styleSuffix, getManagedItems: () => ({}),
  getCurrentCharName: () => '测试角色', getRecentChatSummary: () => '测试剧情',
};
const testSource = functions.map(node => node.getText(sourceAst)).join('\n') + '\nexports.test = { buildBucketRequest, adaptSummaryRequest, sendOneBucket };';
vm.runInNewContext(ts.transpileModule(testSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, environment);
const actual = sourceExports.test;
const bucket = { kind: 'location', tasks: [{ taskId: 't1', promptId: 'builtin-location' }] };
const prompt = { label: '地点', template: '【角色】你是地理专家。{{条目原文}}\n旧示例：{"results":[]}', kind: 'location' };
const contents = new Map([['t1', '测试地点是一片密林。']]);
const preview = actual.buildBucketRequest(bucket, contents, prompt);
assert.match(preview.userInput, /\{"results":\[\{"task_id":/);
assert.equal(preview.orderedPrompts.at(-1), 'user_input');
assert.equal(preview.compiled.renderedSegments.filter(segment => segment.kind === 'identity').length, 0, 'summary engine defaults to zero persona');
assert.ok(!preview.compiled.renderedSegments.some(segment => segment.id === 'runtime.summary.jailbreak'));
assert.ok(!preview.compiled.renderedSegments.some(segment => segment.content.includes('你是一名资深的游戏设定结构化提取专家')));
assert.ok(preview.compiled.renderedSegments.some(segment => segment.content.includes('文风：凝练')));
const geminiAdapted = actual.adaptSummaryRequest({
  ...preview,
  orderedPrompts: [{ role: 'system', content: '协议' }, { role: 'assistant', content: '预填充' }],
}, { custom_api: { source: 'google', model: 'gemni3.8f' } });
assert.equal(geminiAdapted.orderedPrompts.at(-1), 'user_input');
assert.equal(geminiAdapted.modelCompatibility.capability.supportsAssistantPrefill, false);
assert.equal(geminiAdapted.modelCompatibility.removedAssistantPrefillCount, 1);
(async () => {
  let calls = 0; const inputs = [];
  const goodData = { results: [{ task_id: 't1', items: [{ name: '测试', desc: '' }] }] };
  const retried = await envelope.requestJsonWithRetry({ kind: 'summary.extract', userInput: '任务', requireEnvelope: false, request: async input => { inputs.push(input); calls++; return calls === 1 ? JSON.stringify({ results: [] }) : JSON.stringify(goodData); }, validate: value => schema.validateSummaryData('location', value, ['t1']) });
  assert.equal(retried.retryCount, 1); assert.equal(calls, 2); assert.match(inputs[1], /纠错重试/);
  let failedCalls = 0;
  const failed = await envelope.requestJsonWithRetry({ kind: 'summary.extract', userInput: '任务', requireEnvelope: false, request: async () => { failedCalls++; return JSON.stringify({ results: [] }); }, validate: value => schema.validateSummaryData('location', value, ['t1']) });
  assert.equal(failedCalls, 2); assert.equal(failed.envelope.data, null); assert.match(failed.envelope.error, /缺少任务/);
  const sent = [];
  const result = await actual.sendOneBucket(bucket, contents, prompt, {}, async request => {
    sent.push(request);
    if (sent.length === 1) {
      // 若重试重新编译请求，这次变化会污染第二次 ordered_prompts/schema；正确行为应保持首次快照。
      styleSuffix = '\n文风：修改后的风格';
      const current = composer.readPromptGroup('summary');
      let changed = false;
      memoryStorage.set(composer.PROMPT_COMPOSER_KEYS.summary, JSON.stringify({
        ...current,
        segments: current.segments.map(segment => {
          if (!changed && segment.scope === 'summary') {
            changed = true;
            return { ...segment, content: `${segment.content}\n中途修改：不得改变本次请求协议。` };
          }
          return segment;
        }),
      }));
      return JSON.stringify({ results: [] });
    }
    return JSON.stringify(goodData);
  });
  assert.equal(result.ok, true); assert.equal(sent.length, 2);
  assert.equal(JSON.stringify(sent[0].ordered_prompts), JSON.stringify(preview.orderedPrompts));
  assert.equal(JSON.stringify(sent[0].json_schema.value), JSON.stringify(preview.jsonSchema));
  assert.equal(JSON.stringify(sent[0].ordered_prompts), JSON.stringify(sent[1].ordered_prompts));
  assert.equal(JSON.stringify(sent[0].json_schema), JSON.stringify(sent[1].json_schema));
  assert.notEqual(JSON.stringify(actual.buildBucketRequest(bucket, contents, prompt).orderedPrompts), JSON.stringify(sent[1].ordered_prompts), '中途配置变化应作用于下次新请求，不能污染本次纠错重试');
  assert.match(sent[1].user_input, /纠错重试/);
  assert.equal(result.result.items[0].name, '测试');

  // wireSchemaMode === 'off' (e.g. 4H steady-state preset) must omit json_schema on wire
  const sentNoSchema = [];
  const offRes = await actual.sendOneBucket(bucket, contents, prompt, { wireSchemaMode: 'off' }, async req => {
    sentNoSchema.push(req);
    return JSON.stringify(goodData);
  });
  assert.equal(offRes.ok, true);
  assert.equal(sentNoSchema.length, 1);
  assert.equal(sentNoSchema[0].json_schema, undefined, 'wireSchemaMode=off must omit json_schema');

  const group = composer.readPromptGroup('summary');
  group.segments.push({ ...group.segments.find(segment => segment.scope === 'summary'), id: 'summary.invalid', mainSlot: '', content: '$HISTORY_ANCHOR' });
  memoryStorage.set(composer.PROMPT_COMPOSER_KEYS.summary, JSON.stringify({ ...group, segments: group.segments.filter(segment => segment.scope === 'summary') }));
  let blockedCalls = 0;
  const blocked = await actual.sendOneBucket(bucket, contents, prompt, {}, async () => { blockedCalls++; return ''; });
  assert.equal(blockedCalls, 0); assert.equal(blocked.ok, false); assert.match(blocked.error, /编译失败/);
  console.log('PASS summary.extract: six pure-JSON schemas, field/task validation, preview/send parity, zero-persona + style, frozen retry snapshot, failed data isolation, compile error blocks API calls');
})().catch(error => { console.error(error); process.exitCode = 1; });

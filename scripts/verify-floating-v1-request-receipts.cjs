'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const base = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib');
function load(filename, dependencies, globals = {}) {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const result = { exports: {} };
  const requireMock = name => {
    assert.ok(name in dependencies, `Unexpected dependency ${name}`);
    return dependencies[name];
  };
  vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, {
    console: { info() {}, warn() {}, error() {} }, setTimeout, clearTimeout, ...globals,
  }, { filename })(result.exports, requireMock, result);
  return result.exports;
}

const runtime = load(path.join(base, 'runtime-scope.ts'), {});
const envelopes = load(path.join(base, 'json-envelope.ts'), {});
assert.equal(JSON.stringify(envelopes.parseCompleteJson('{"items":["a"]}')), '{"items":["a"]}');
assert.equal(JSON.stringify(envelopes.parseCompleteJson('```json\n{"items":["a"]}\n```')), '{"items":["a"]}');
for (const malformed of [
  '结果如下：{"items":["a"]}',
  '{"items":["a"]} 以上是结果。',
  '{"items":["a"',
  '{"items":["a"]}\n{"items":["b"]}',
]) assert.throws(() => envelopes.parseCompleteJson(malformed), undefined, `must reject non-complete JSON: ${malformed}`);
let chatId = 'chat-a';
let handler;
const wireCalls = [];
const window = {
  SillyTavern: { getCurrentChatId: () => chatId },
  generateRaw: config => {
    wireCalls.push(config);
    return handler(config);
  },
  stopGenerationById() {},
};
const imageDesc = { minWords: 10, maxWords: 100 };
let nextBatchId = 'fixture-batch';
const api = load(path.join(base, 'world', 'ai-chat.ts'), {
  './world-api': { resolveWorldApiConfig: () => ({ configured: true, custom_api: { source: 'test', model: 'test', key: 'private-key-never-record' } }) },
  '../tavern-api': { getRoot: () => window, getTavernChatId: () => chatId },
  './memory': {},
  './world-prompts': {
    buildPromptWbContext: async () => '', expandLocalMacros: text => text,
    resolveQualityBlocks: () => [], getActionTaskText: () => '',
  },
  './worldbook': { buildInjectFromKeys: async () => '' },
  './media': { isImageBackendReady: () => true },
  './world-store': { getWorldConfig: () => ({ gender: { mode: 'allFemale' }, imageDesc }), DEFAULT_WORLD_CONFIG: { imageDesc } },
  './world-globals': {}, './prompt-kit': {},
  '../prompt-composer': {
    readPromptGroup: () => ({ segments: [] }),
    compilePromptGroup: (_group, args) => ({
      orderedPrompts: [...args.dynamicSegments.map(segment => ({ role: segment.role, content: segment.content })), 'user_input'],
      diagnostics: [],
    }),
  },
  '../json-envelope': envelopes,
  './action-contracts': { getWorldActionContract: () => ({ output: 'json', dataSchema: { type: 'object' }, normalize: value => {
    if (typeof value?.value !== 'string') throw new Error('value must be string');
    return value;
  } }) },
  './contacts': { getUserContact: () => null },
  '../runtime-scope': runtime,
  './model-capabilities': { normalizeModelMessages: ({ messages }) => ({ messages, capability: {} }) },
  './inject-batch': { contentHash: text => String(text.length), createInjectBatch: input => ({ ...input, batchId: nextBatchId }) },
}, { window });

const generate = user => api.chatGenerate({ system: 'Source-backed task', user, appId: 'test', actionId: 'test.action' });
const valid = value => JSON.stringify({ version: 1, kind: 'test.action', data: { value }, meta: {} });
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const settle = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };

async function main() {
  const first = deferred();
  const second = deferred();
  handler = config => config.user_input.startsWith('first') ? first.promise : second.promise;
  api.queueSysInject('test', 'One-time source');
  api.queueSysInject('test', 'One-time source');
  assert.equal(api.getPendingSysInjectSnapshot()[0].chars, 'One-time source'.length, 'repeated UI enqueue does not duplicate source');
  api.queueSysInject('test', 'Second source');
  api.queueSysInject('test', 'One-time source');
  assert.equal(api.getPendingSysInjectSnapshot()[0].chars, 'One-time source\n\nSecond source'.length, 'exact parts remain idempotent across intervening enqueues');
  const firstResult = generate('first');
  const firstId = api.getLastWorldRequestReceipt().requestId;
  const secondResult = generate('second');
  const secondId = api.getLastWorldRequestReceipt().requestId;
  await settle();
  second.resolve(valid('second-output'));
  await secondResult;
  first.resolve(valid('first-output'));
  await firstResult;
  assert.equal(api.getLastWorldRequestReceipt().requestId, secondId, 'older completion must not replace newest request');
  assert.equal(api.getWorldRequestReceipt(firstId).normalizedOutput.value, 'first-output');
  assert.equal(api.getWorldRequestReceipt(secondId).normalizedOutput.value, 'second-output');
  assert.equal(api.getWorldRequestReceipt(firstId).consumedBatchId, undefined, 'only the request that removed the queue owns the consume receipt');
  assert.equal(api.getWorldRequestReceipt(secondId).consumedBatchId, 'fixture-batch');
  assert.ok(api.getWorldRequestReceipt(firstId).sentMessages.at(-1).content.startsWith('first'));

  let calls = 0;
  handler = async () => ++calls === 1 ? 'invalid JSON from first attempt' : valid('repaired');
  await generate('repair');
  const repaired = api.getLastWorldRequestReceipt();
  assert.equal(repaired.attempts.length, 2);
  assert.equal(repaired.attempts[0].rawOutput, 'invalid JSON from first attempt');
  assert.equal(repaired.attempts[0].status, 'provider-failure');
  assert.ok(repaired.attempts[1].userInput.includes('【纠错重试】'));
  assert.equal(repaired.attempts[1].sentMessages.at(-1).content, wireCalls.at(-1).user_input, 'correction snapshot must match actual input');
  assert.equal(repaired.attempts[1].normalizedOutput.value, 'repaired');

  calls = 0;
  handler = async () => `结果如下：${JSON.stringify({ value: 'with-prose' })} 以上是生成内容。`;
  await generate('tolerant-json-extraction');
  assert.equal(api.getLastWorldRequestReceipt().attempts.length, 1, 'valid JSON with brief chatter recovers without wasting a retry');
  assert.equal(api.getLastWorldRequestReceipt().attempts[0].status, 'success');
  assert.equal(api.getLastWorldRequestReceipt().attempts[0].normalizedOutput.value, 'with-prose');

  calls = 0;
  handler = async () => ++calls === 1
    ? '{"value":"truncated'
    : JSON.stringify({ value: 'strict-repair' });
  await generate('truncated-json-boundary');
  assert.equal(api.getLastWorldRequestReceipt().attempts[0].rawOutput, '{"value":"truncated');
  assert.equal(api.getLastWorldRequestReceipt().attempts[0].status, 'provider-failure');
  assert.equal(api.getLastWorldRequestReceipt().attempts[1].normalizedOutput.value, 'strict-repair');

  calls = 0;
  handler = async () => ++calls === 1
    ? JSON.stringify({ version: 1, kind: 'test.action', data: { value: 123 }, meta: {} })
    : valid('semantic-repair');
  await generate('semantic');
  assert.match(api.getLastWorldRequestReceipt().attempts[0].error, /value must be string/);
  assert.equal(api.getLastWorldRequestReceipt().attempts[1].normalizedOutput.value, 'semantic-repair');

  handler = async () => 'unparseable';
  await assert.rejects(generate('invalid-twice'), /生成失败/);
  assert.equal(api.getLastWorldRequestReceipt().status, 'provider-failure');
  assert.equal(api.getLastWorldRequestReceipt().attempts.length, 2);
  assert.equal(api.getLastWorldRequestReceipt().attempts[1].rawOutput, 'unparseable');

  handler = async () => ' plain response ';
  assert.equal(await api.chatGenerate({ system: 'plain task', user: 'plain', appId: 'test' }), 'plain response');
  assert.equal(api.getLastWorldRequestReceipt().status, 'success');
  assert.equal(api.getLastWorldRequestReceipt().attempts[0].rawOutput, ' plain response ');

  calls = 0;
  handler = async () => { if (++calls === 1) throw new Error('400 bad request schema'); return valid('fallback'); };
  await generate('schema');
  const fallback = api.getLastWorldRequestReceipt();
  assert.equal(fallback.attempts.length, 2);
  assert.ok(fallback.attempts[0].jsonSchema);
  assert.equal(fallback.attempts[0].status, 'transport-failure');
  assert.equal(fallback.attempts[1].jsonSchema, undefined);
  assert.equal(fallback.attempts[1].wireSchemaFallback, true);

  handler = async () => { throw new Error('connection reset'); };
  await assert.rejects(generate('transport'), /connection reset/);
  assert.equal(api.getLastWorldRequestReceipt().status, 'transport-failure');
  assert.equal(api.getLastWorldRequestReceipt().attempts.length, 1);

  handler = async () => { const error = new Error('operation aborted'); error.name = 'AbortError'; throw error; };
  await assert.rejects(generate('cancel'), /aborted/);
  assert.equal(api.getLastWorldRequestReceipt().status, 'cancelled');

  const staleResponse = deferred();
  handler = () => staleResponse.promise;
  const stale = generate('stale');
  await settle();
  runtime.worldRuntime.closeWorld();
  staleResponse.resolve(valid('old-chat-output'));
  await assert.rejects(stale, /已过期/);
  const staleReceipt = api.getLastWorldRequestReceipt();
  assert.equal(staleReceipt.status, 'stale');
  assert.equal(staleReceipt.attempts[0].status, 'stale');
  assert.equal(staleReceipt.rawOutput, valid('old-chat-output'), 'stale output must remain diagnostic evidence');
  assert.equal(staleReceipt.normalizedOutput, undefined, 'stale output must not be accepted');

  const chatSwitchResponse = deferred();
  handler = () => chatSwitchResponse.promise;
  const switched = generate('old-chat');
  await settle();
  chatId = 'chat-b';
  chatSwitchResponse.resolve(valid('old-chat-must-not-commit'));
  await assert.rejects(switched, /已过期/);
  assert.equal(api.getLastWorldRequestReceipt().chatId, 'chat-a');
  assert.equal(api.getLastWorldRequestReceipt().status, 'stale');
  assert.equal(api.getLastWorldRequestReceipt().normalizedOutput, undefined);

  const missingIdentityResponse = deferred();
  handler = () => missingIdentityResponse.promise;
  const missingIdentity = generate('identity-lost');
  await settle();
  chatId = '';
  missingIdentityResponse.resolve(valid('unidentified-chat-output'));
  await assert.rejects(missingIdentity, /已过期/);
  assert.equal(api.getLastWorldRequestReceipt().status, 'stale');
  const beforeUnknownCalls = wireCalls.length;
  await assert.rejects(generate('unknown-start'), /已过期/);
  assert.equal(wireCalls.length, beforeUnknownCalls, 'unknown identity must stop before sending');
  assert.equal(api.getLastWorldRequestReceipt().status, 'stale');
  chatId = 'chat-a';

  calls = 0;
  handler = async () => { if (++calls === 1) return 'failed original'; throw new Error('retry connection reset'); };
  await assert.rejects(generate('retry-transport'), /retry connection reset/);
  assert.equal(api.getLastWorldRequestReceipt().rawOutput, 'failed original');
  assert.equal(api.getLastWorldRequestReceipt().attempts[0].rawOutput, 'failed original');
  assert.equal(api.getLastWorldRequestReceipt().attempts[1].status, 'transport-failure');

  handler = async () => valid('readonly');
  await generate('readonly');
  const snapshot = api.getLastWorldRequestReceipt();
  snapshot.attempts[0].sentMessages[0].content = 'changed';
  snapshot.normalizedOutput.value = 'changed';
  snapshot.attempts[0].jsonSchema.value.type = 'changed';
  assert.notEqual(api.getLastWorldRequestReceipt().attempts[0].sentMessages[0].content, 'changed');
  assert.equal(api.getLastWorldRequestReceipt().normalizedOutput.value, 'readonly');
  assert.equal(api.getLastWorldRequestReceipt().attempts[0].jsonSchema.value.type, 'object');
  for (let i = 0; i < 35; i++) await generate(`history-${i}`);
  assert.equal(api.getWorldRequestReceipts().length, 30);
  assert.equal(api.getWorldRequestReceipts(2).length, 2);
  assert.equal(api.getWorldRequestReceipts(-1).length, 0);
  assert.equal(api.getWorldRequestReceipt(firstId), null);
  assert.ok(!JSON.stringify(api.getWorldRequestReceipts()).includes('private-key-never-record'), 'receipts must exclude API credentials');
  api.queueSysInject('test', 'Full queued text\n<img onerror=alert(1)>');
  const pending = api.getPendingSysInject('test', 'chat-a');
  assert.equal(pending.body, 'Full queued text\n<img onerror=alert(1)>', 'preview preserves complete queued text');
  pending.body = 'mutated';
  assert.notEqual(api.getPendingSysInject('test', 'chat-a').body, 'mutated', 'preview is detached from queue');
  nextBatchId = 'newer-fixture-batch';
  api.queueSysInject('test', 'Another queued part');
  assert.equal(api.cancelPendingSysInject({ appId: 'test', batchId: pending.batchId, expectedChatId: 'chat-a' }).code,
    'batch-changed', 'stale receipt cannot cancel a replacement queue');
  assert.ok(api.getPendingSysInject('test', 'chat-a').body.includes('Another queued part'));
  chatId = 'chat-b';
  assert.equal(api.getPendingSysInject('test', 'chat-a'), null, 'another chat cannot preview old queued content');
  assert.equal(api.cancelPendingSysInject({ appId: 'test', batchId: nextBatchId, expectedChatId: 'chat-a' }).code, 'chat-changed');
  chatId = '';
  assert.equal(api.getPendingSysInject('test', 'chat-a'), null, 'unknown identity cannot preview queue');
  chatId = 'chat-a';
  assert.equal(api.cancelPendingSysInject({ appId: 'test', batchId: nextBatchId, expectedChatId: 'chat-a' }).code, 'cancelled');
  assert.equal(api.getPendingSysInject('test', 'chat-a'), null, 'cancel removes only the matching batch');
  assert.equal(api.cancelPendingSysInject({ appId: 'test', batchId: nextBatchId, expectedChatId: 'chat-a' }).code, 'not-found');
  console.log('PASS V1 request receipts: concurrency, correction, schema fallback, transport, cancel, stale, raw preservation, readonly and bounded history');
}

main().catch(error => { console.error(error); process.exitCode = 1; });

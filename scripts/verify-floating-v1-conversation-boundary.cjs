'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const base = path.resolve(__dirname, '../src/前端悬浮球V1/lib');
function load(relative, dependencies = {}, globals = {}) {
  const filename = path.join(base, relative);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(`(function(exports, require, module) {${code}\n})`, {
    console: { info() {}, warn() {}, error() {} }, setTimeout, clearTimeout, ...globals,
  }, { filename })(module.exports, name => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`); return dependencies[name];
  }, module);
  return module.exports;
}
const runtime = load('runtime-scope.ts');
const envelopes = load('json-envelope.ts');
const contracts = load('world/action-contracts.ts');
let history = [], memoryReads = 0, memoryWrites = 0, migrations = 0, fail = false;
const wire = [];
const window = {
  generateRaw: async config => {
    wire.push(config);
    if (fail) throw new Error('fixture transport failure');
    const isGroup = Boolean(config.json_schema?.value?.properties?.replies);
    const data = isGroup
      ? { replies: [{ speaker: '阿岚', messages: ['嗯。', '嗯。', '第三条'] }] }
      : { messages: ['嗯。', '嗯。', '第三条'] };
    return JSON.stringify(data);
  },
  stopGenerationById() {},
};
const imageDesc = { minWords: 10, maxWords: 100 };
const api = load('world/ai-chat.ts', {
  './world-api': { resolveWorldApiConfig: () => ({ configured: true, custom_api: { source: 'test', model: 'test' } }) },
  '../tavern-api': { getRoot: () => window, getTavernChatId: () => 'conversation-fixture' },
  './memory': {
    buildMemoryContext: () => { memoryReads++; return { memoryText: '已归档的旧约定', recentTurns: history }; },
    appendTurn: () => { memoryWrites++; return { reachedThreshold: false }; },
    ensureSession: () => { migrations++; }, migrateSessionToPool: () => { migrations++; },
  },
  './world-prompts': { buildPromptWbContext: async () => '', expandLocalMacros: text => text, resolveQualityBlocks: () => [], getActionTaskText: () => '' },
  './worldbook': { buildInjectFromKeys: async () => '' }, './media': { isImageBackendReady: () => true },
  './world-store': { getWorldConfig: () => ({ gender: { mode: 'allFemale' }, imageDesc }), DEFAULT_WORLD_CONFIG: { imageDesc } },
  './world-globals': {}, './prompt-kit': {},
  '../prompt-composer': {
    readPromptGroup: () => ({ segments: [] }),
    compilePromptGroup: (_group, args) => ({ orderedPrompts: [...args.dynamicSegments.map(segment => ({ role: segment.role, content: segment.content })), 'user_input'], diagnostics: [] }),
  },
  '../json-envelope': envelopes, './action-contracts': contracts, './contacts': { getUserContact: () => null },
  '../runtime-scope': runtime,
  './model-capabilities': { normalizeModelMessages: ({ messages }) => ({ messages, capability: {} }) },
  './inject-batch': { contentHash: text => String(text.length), createInjectBatch: input => ({ ...input, batchId: 'fixture-batch' }) },
}, { window });

async function main() {
  for (const action of ['wechat.single.reply', 'call.talk', 'wechat.group.reply']) {
    for (const mode of ['history', 'empty', 'noMemory']) {
      history = mode === 'empty' ? [] : [
        { role: 'user', content: '先前的来电请求' },
        { role: 'assistant', content: action === 'wechat.group.reply' ? '阿岚：旧开场问候' : '旧开场问候' },
      ];
      const before = { memoryReads, memoryWrites, migrations };
      const userText = '只确认明天上午十点是否方便？';
      const noMemory = mode === 'noMemory';
      const common = { sessionId: 'fixture-session', userText, maxBubbles: 2, noMemory };
      const result = action === 'wechat.group.reply'
        ? await api.groupReply({ ...common, members: [{ name: '阿岚', persona: '说话简洁' }], forcedSpeaker: '阿岚', maxSpeakers: 1 })
        : await api.sessionReply({ ...common, persona: '阿岚，说话简洁', promptId: action === 'call.talk' ? 'call.talk' : 'wechat.single', actionId: action, contactId: 'contact-fixture' });
      const receipt = api.getLastWorldRequestReceipt();
      assert.equal(receipt.status, 'success');
      const sent = receipt.sentMessages.at(-1).content;
      assert.equal(sent, wire.at(-1).user_input, 'receipt matches actual final request');
      assert.match(sent, /【本轮新收到的消息】/);
      assert.equal(sent.split(userText).length - 1, 1, 'current question appears once');
      assert.match(sent, /历史内容不要重新发送/);
      const systems = receipt.sentMessages.filter(message => message.role === 'system').map(message => message.content).join('\n');
      assert.match(systems, /不重播历史问候、不逐条重答旧消息/);
      assert.match(systems, /也不替用户发言/);
      if (mode === 'history') {
        assert.match(sent, /已发生的对话（仅供承接，不是本轮待发送内容）/);
        assert.ok(sent.indexOf('旧开场问候') < sent.indexOf('【本轮新收到的消息】'));
      } else {
        assert.ok(!sent.includes('旧开场问候'));
        assert.ok(!sent.includes('【已发生的对话'));
      }
      if (noMemory) {
        assert.equal(memoryReads, before.memoryReads);
        assert.equal(memoryWrites, before.memoryWrites);
        assert.equal(migrations, before.migrations);
      } else assert.equal(memoryWrites - before.memoryWrites, 2, 'only successful turn pair commits');
      assert.deepEqual(Array.from(action === 'wechat.group.reply' ? result.map(item => item.content) : result), ['嗯。', '嗯。'], 'maxBubbles stays active without deleting legitimate repeats');
      if (action === 'wechat.group.reply') assert.ok(result.every(item => item.speaker === '阿岚'));
    }
  }
  fail = true;
  for (const group of [false, true]) {
    const before = { memoryWrites, migrations };
    await assert.rejects(group
      ? api.groupReply({ sessionId: 'failure', members: [{ name: '阿岚', persona: '' }], userText: '失败测试' })
      : api.sessionReply({ sessionId: 'failure', persona: '', userText: '失败测试', contactId: 'contact-fixture' }), /transport failure|生成失败|解析失败/);
    assert.equal(memoryWrites, before.memoryWrites, 'failed generation never writes conversation memory');
    assert.equal(migrations, before.migrations, 'failed generation never migrates memory');
  }
  console.log('PASS conversation boundaries: final wire messages for single/call/group, history/empty/noMemory, duplicate speech, bubble limit and failure writes');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

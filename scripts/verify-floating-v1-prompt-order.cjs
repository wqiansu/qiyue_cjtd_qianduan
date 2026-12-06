'use strict';

// Execute the real prompt compiler and generation bridge; only host/transport boundaries are mocked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const base = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib');
const cache = new Map();
const stored = new Map();
const window = { generateRaw: async config => config.user_input.includes('text-fixture')
  ? '整理后的正文'
  : JSON.stringify({ rating: 3, review: '具体点评' }) };
const imageDesc = { minWords: 10, maxWords: 100 };
const bridgeMocks = {
  './world-api': { resolveWorldApiConfig: () => ({ configured: true }) },
  '../tavern-api': { getRoot: () => window, getTavernChatId: () => 'prompt-order-chat' },
  './memory': {},
  './world-prompts': {
    buildPromptWbContext: async () => '', expandLocalMacros: value => value,
    resolveQualityBlocks: () => [], getActionTaskText: () => '【本次任务】本动作的任务目标。',
  },
  './worldbook': { buildInjectFromKeys: async () => '' },
  './media': { isImageBackendReady: () => true },
  './world-store': { getWorldConfig: () => ({ gender: { mode: 'allFemale' }, imageDesc }), DEFAULT_WORLD_CONFIG: { imageDesc } },
  './world-globals': {},
  './prompt-kit': { downgradeJailbreakForPersona: text => text },
  './contacts': { getUserContact: () => null },
  './model-capabilities': { normalizeModelMessages: ({ messages }) => ({ messages, capability: {} }) },
  './inject-batch': { contentHash: value => String(value.length), createInjectBatch: input => ({ ...input, batchId: 'fixture-batch' }) },
};

function load(filename) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const requireLocal = name => {
    if (filename === path.join(base, 'world', 'ai-chat.ts') && name in bridgeMocks) return bridgeMocks[name];
    assert.ok(name.startsWith('.'), `Unexpected dependency ${name}`);
    return load(path.resolve(path.dirname(filename), `${name}.ts`));
  };
  vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, {
    window, console, setTimeout, clearTimeout,
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, String(value)) },
  }, { filename })(module.exports, requireLocal, module);
  return module.exports;
}

async function main() {
  const composer = load(path.join(base, 'prompt-composer.ts'));
  const ai = load(path.join(base, 'world', 'ai-chat.ts'));
  const run = (actionId = 'theater.review', user = 'review-fixture') => ai.chatGenerate({
    system: '【本次关联资料】舞台正文。', user, actionId, appId: 'theater', jailbreak: '保留的应用前置边界。',
  });
  await run();
  let segments = ai.getLastWorldRequestPreview().compiled.renderedSegments;
  const index = id => segments.findIndex(segment => segment.id === id);
  const ordered = [
    'shared.monthlight.priority', 'shared.monthlight.language',
    'world.monthlight.creative', 'world.monthlight.source-boundary',
    'runtime.world.jailbreak', 'theater.review.task-v2',
    'runtime.world.output-contract', 'runtime.world.system',
  ].map(index);
  assert.ok(ordered.every(value => value >= 0));
  assert.deepEqual([...ordered].sort((a, b) => a - b), ordered,
    'static rules, action task and output contract must precede dynamic context for KV prefix caching');
  assert.ok(!segments.some(segment => segment.id === 'shared.monthlight.identity'),
    'background/world engines default to zero persona unless explicitly enabled');
  const contractText = () => segments.find(segment => segment.id === 'runtime.world.output-contract').content;
  assert.match(contractText(), /仅输出一个合法的 JSON 对象/);
  assert.match(contractText(), /字段结构定义：/);
  assert.doesNotMatch(contractText(), /meta 默认必须为空对象/, 'pure business JSON contract must not inject legacy meta envelope');

  const group = composer.readPromptGroup('world');
  const custom = group.segments.find(segment => segment.id === 'world.monthlight.source-boundary');
  custom.order = 5;
  custom.content = '用户自行放在前面的信息隔离规则。';
  composer.writePromptGroup(group);
  const before = stored.get(composer.PROMPT_COMPOSER_KEYS.world);
  await run();
  segments = ai.getLastWorldRequestPreview().compiled.renderedSegments;
  assert.equal(segments.find(segment => segment.id === custom.id).content, custom.content);
  assert.ok(index(custom.id) < index('theater.review.task-v2'), 'explicit custom order remains honored');
  assert.equal(stored.get(composer.PROMPT_COMPOSER_KEYS.world), before, 'generation never rewrites stored prompts');

  await run('internal.prompt.rewrite', 'text-fixture');
  segments = ai.getLastWorldRequestPreview().compiled.renderedSegments;
  assert.match(contractText(), /直接输出最终中文正文/, 'prose/text actions must use pure text direct track');
  assert.equal(ai.getLastWorldRequestPreview().jsonSchema, undefined, 'pure text actions must not attach wire json_schema');
  const source = fs.readFileSync(path.join(base, 'world', 'ai-chat.ts'), 'utf8');
  const tree = ts.createSourceFile('ai-chat.ts', source, ts.ScriptTarget.Latest, true);
  const directive = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'worldOutputDirective');
  assert.ok(directive);
  const functionCode = ts.transpileModule(directive.getText(tree), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const buildDirective = vm.runInNewContext(`${functionCode}\nworldOutputDirective`);
  const arrayDir = buildDirective('fixture.list', 'json', { type: 'array', items: { type: 'string' } });
  assert.match(arrayDir, /JSON 数组/);
  const textDir = buildDirective('fixture.text', 'text', undefined);
  assert.match(textDir, /直接输出最终中文正文/);
  console.log('PASS actual world prompt ordering, zero-persona default, pure JSON & pure text dual-track, and custom order preservation');
}

main().catch(error => { console.error(error); process.exitCode = 1; });

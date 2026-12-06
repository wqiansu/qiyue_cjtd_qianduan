'use strict';

/**
 * Offline regression gate for the V1 prompt compiler and world generation bridge.
 * This loads the real TypeScript modules through the project's TypeScript compiler;
 * host APIs and the model transport are mocked at the module boundary. No model or
 * SillyTavern runtime is contacted.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', '前端悬浮球V1', 'lib');
const WORLD = path.join(SRC, 'world');

const moduleCache = new Map();
function loadTs(filename) {
  if (moduleCache.has(filename)) return moduleCache.get(filename).exports;
  const mod = { exports: {} };
  moduleCache.set(filename, mod);
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      sourceMap: false,
    },
  }).outputText;
  const localRequire = request => {
    if (filename === path.join(WORLD, 'ai-chat.ts') && Object.prototype.hasOwnProperty.call(mocks, request))
      return mocks[request];
    if (request.startsWith('.')) return loadTs(path.resolve(path.dirname(filename), request + '.ts'));
    throw new Error(`Offline gate refuses external runtime module ${request} from ${filename}`);
  };
  const execute = vm.runInThisContext(`(function(exports, require, module) { ${output}\n})`, { filename });
  execute(mod.exports, localRequire, mod);
  return mod.exports;
}

const calls = { generate: [], append: [] };
let transport = async () => '';
let memory = new Map();
let macroCalls = 0;

function createOfflineDocument() {
  const body = {
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: () => {},
  };
  return {
    body,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({
      classList: { add() {}, remove() {}, contains: () => false },
      setAttribute() {},
      appendChild() {},
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => [],
      remove() {},
      isConnected: false,
    }),
  };
}

const mocks = {
  './world-api': { resolveWorldApiConfig: () => ({ configured: true, custom_api: undefined }) },
  '../tavern-api': { getRoot: () => ({}), getTavernChatId: () => 'fixture-chat' },
  './memory': {
    buildMemoryContext: id => ({ memoryText: memory.get(id) || '', recentTurns: [] }),
    appendTurn: (id, role, content) => {
      calls.append.push({ id, role, content });
      return { reachedThreshold: false };
    },
    runShortSummary: async () => {},
    ensureSession: () => {},
    migrateSessionToPool: () => {},
    buildPoolContext: () => '',
  },
  './world-prompts': {
    buildPromptWbContext: async () => '',
    expandLocalMacros: value => String(value || '').replace(/\{\{random::fixture\}\}/g, () => `frozen-${++macroCalls}`),
    resolveQualityBlocks: () => [],
    getActionTaskText: () => '',
  },
  './worldbook': { buildInjectFromKeys: async () => '' },
  './media': { isImageBackendReady: () => false },
  './world-store': {
    getWorldConfig: () => ({ gender: { mode: 'allFemale' }, imageDesc: { minWords: 0, maxWords: 0 } }),
    DEFAULT_WORLD_CONFIG: { gender: { mode: 'allFemale' }, imageDesc: { minWords: 0, maxWords: 0 } },
  },
  './world-globals': { genderDirective: () => '', imageWordsDirective: () => '' },
  './world-writer-persona': { getActiveWriterPersonaSegments: () => [] },
  './prompt-kit': { downgradeJailbreakForPersona: value => value },
};

function resetRuntime() {
  calls.generate.length = 0;
  calls.append.length = 0;
  macroCalls = 0;
  memory = new Map();
  const offlineDocument = createOfflineDocument();
  global.document = offlineDocument;
  global.window = {
    parent: { document: offlineDocument },
    generateRaw: async cfg => {
      calls.generate.push(cfg);
      return transport(cfg, calls.generate.length);
    },
  };
  global.localStorage = {
    _data: new Map(),
    getItem(key) {
      return this._data.has(key) ? this._data.get(key) : null;
    },
    setItem(key, value) {
      this._data.set(key, String(value));
    },
    removeItem(key) {
      this._data.delete(key);
    },
  };
}

resetRuntime();
const envelope = loadTs(path.join(SRC, 'json-envelope.ts'));
const composer = loadTs(path.join(SRC, 'prompt-composer.ts'));
const contracts = loadTs(path.join(WORLD, 'action-contracts.ts'));
const guidance = loadTs(path.join(WORLD, 'action-prompt-guidance.ts'));
const ai = loadTs(path.join(WORLD, 'ai-chat.ts'));
const worldPromptsSource = fs.readFileSync(path.join(WORLD, 'world-prompts.ts'), 'utf8');

function schemaSample(schema) {
  if (!schema) return null;
  if (schema.enum) return schema.enum[0];
  if (schema.anyOf && schema.anyOf.length) {
    const branch = schema.anyOf[0];
    const selected = { ...schema, ...branch, anyOf: undefined };
    if (schema.required || branch.required)
      selected.required = [...(schema.required || []), ...(branch.required || [])];
    return schemaSample(selected);
  }
  if (schema.type === 'object' || schema.properties || schema.required) {
    const result = {};
    for (const key of schema.required || [])
      result[key] = schemaSample((schema.properties || {})[key] || { type: 'string' });
    return result;
  }
  if (schema.type === 'array') {
    const count = schema.minItems || 0;
    return Array.from({ length: count }, () => schemaSample(schema.items || { type: 'string' }));
  }
  if (schema.type === 'number') return schema.minimum || 0;
  if (schema.type === 'boolean') return true;
  return 'x';
}

function envelopeFor(kind, data) {
  return JSON.stringify({ version: 1, kind, data, meta: {} });
}

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function staticCallInventory() {
  const known = new Set(contracts.listWorldActionContracts().map(item => item.actionId));
  // Central-only prose adapters are intentionally outside the 20 app inventory.
  known.add('internal.memory.summary');
  known.add('internal.prompt.rewrite');
  const rows = [];
  const literalIds = new Set();
  const defaults = { sessionReply: 'wechat.single.reply', groupReply: 'wechat.group.reply' };
  for (const filename of sourceFiles(path.join(ROOT, 'src', '前端悬浮球V1'))) {
    const source = fs.readFileSync(filename, 'utf8');
    const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (ts.isCallExpression(node)) {
        const name = ts.isIdentifier(node.expression)
          ? node.expression.text
          : ts.isPropertyAccessExpression(node.expression)
            ? node.expression.name.text
            : '';
        if (name === 'chatGenerate' || name === 'sessionReply' || name === 'groupReply') {
          const arg = node.arguments[0];
          const values = {};
          if (arg && ts.isObjectLiteralExpression(arg))
            for (const prop of arg.properties) {
              if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) continue;
              const key = prop.name.getText(ast);
              if (key === 'promptId' || key === 'actionId')
                values[key] = ts.isPropertyAssignment(prop) ? prop.initializer : prop.name;
            }
          const idNode = values.actionId || values.promptId;
          let scope = node.parent;
          while (scope.parent && !ts.isFunctionDeclaration(scope)) scope = scope.parent;
          rows.push({ filename, ast, node, name, idNode, scope });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  const unresolved = [];
  function declarations(row, name) {
    const matches = [];
    function visit(node) {
      if (node !== row.scope && ts.isFunctionDeclaration(node)) return;
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer)
        matches.push(node.initializer);
      ts.forEachChild(node, visit);
    }
    visit(row.scope);
    return matches;
  }
  function resolve(node, row, depth = 0) {
    if (!node || depth > 10) return [];
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node))
      return resolve(node.expression, row, depth + 1);
    if (ts.isConditionalExpression(node))
      return [...resolve(node.whenTrue, row, depth + 1), ...resolve(node.whenFalse, row, depth + 1)];
    if (
      ts.isBinaryExpression(node) &&
      [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)
    )
      return [...resolve(node.left, row, depth + 1), ...resolve(node.right, row, depth + 1)];
    if (ts.isIdentifier(node)) {
      const values = declarations(row, node.text);
      if (values.length) return values.flatMap(value => resolve(value, row, depth + 1));
      if (row.scope.name?.text === 'callGen' && node.text === 'promptId') {
        const ids = [];
        function visit(n) {
          if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'callGen')
            ids.push(...resolve(n.arguments[0], row, depth + 1));
          ts.forEachChild(n, visit);
        }
        visit(row.ast);
        return ids;
      }
    }
    if (ts.isPropertyAccessExpression(node)) {
      if (node.expression.getText(row.ast) === 'args' && node.name.text === 'promptId') {
        return rows
          .filter(other => other.name === row.scope.name?.text)
          .flatMap(other => (other.idNode ? resolve(other.idNode, other, depth + 1) : [defaults[other.name]]))
          .filter(Boolean);
      }
      if (node.expression.getText(row.ast) === 'spec' && node.name.text === 'pid') {
        const maps = declarations(row, 'promptMap');
        return maps.flatMap(map =>
          map.properties.flatMap(prop =>
            ts.isPropertyAssignment(prop) && ts.isObjectLiteralExpression(prop.initializer)
              ? prop.initializer.properties
                  .filter(p => ts.isPropertyAssignment(p) && p.name.getText(row.ast) === 'pid')
                  .flatMap(p => resolve(p.initializer, row, depth + 1))
              : [],
          ),
        );
      }
    }
    return [];
  }
  const counts = {};
  for (const row of rows) {
    counts[row.name] = (counts[row.name] || 0) + 1;
    const ids = [...new Set(row.idNode ? resolve(row.idNode, row) : defaults[row.name] ? [defaults[row.name]] : [])];
    if (!ids.length)
      unresolved.push(
        `${path.relative(ROOT, row.filename)}:${row.ast.getLineAndCharacterOfPosition(row.node.getStart()).line + 1} ${row.name} ${row.idNode?.getText(row.ast) || '(missing ID)'}`,
      );
    for (const id of ids) {
      assert.ok(known.has(id), `${row.filename} uses unregistered action ${id}`);
      literalIds.add(id);
    }
    if (row.idNode && !ts.isStringLiteral(row.idNode))
      console.log(
        `  DYNAMIC ${path.relative(ROOT, row.filename)}:${row.ast.getLineAndCharacterOfPosition(row.node.getStart()).line + 1} -> ${ids.join(', ')}`,
      );
  }
  assert.deepEqual(unresolved, [], 'all direct and wrapper action calls must resolve registered IDs');
  assert.ok(literalIds.size >= 80, `expected broad action coverage, got ${literalIds.size}`);
  console.log(`PASS AST action inventory: ${JSON.stringify(counts)}, ${literalIds.size} registered resolved actions`);
}

async function expectReject(fn, message) {
  await assert.rejects(fn, message);
}

function testModelPromptVocabulary() {
  const roots = [
    path.join(ROOT, 'src', '前端悬浮球V1', 'lib', 'world'),
    path.join(ROOT, 'src', '前端悬浮球V1', 'modules', 'world'),
  ];
  const forbidden =
    /\b(?:app|module|task-v2|fieldOutline|tplGuide|sceneNote)\b|世界书|模块|任务段|动作任务|数据契约|输出契约|本作背景|绑定世界书/i;
  const violations = [];

  for (const root of roots) {
    for (const name of fs.readdirSync(root)) {
      if (!name.endsWith('.ts')) continue;
      const filename = path.join(root, name);
      const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
      const visit = node => {
        if (
          ts.isPropertyAssignment(node) &&
          ((ts.isIdentifier(node.name) && node.name.text === 'default') ||
            (ts.isStringLiteral(node.name) && node.name.text === 'default'))
        ) {
          const fragments = [];
          const collect = current => {
            if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current))
              fragments.push(current.text);
            else ts.forEachChild(current, collect);
          };
          collect(node.initializer);
          const text = fragments.join(' ').replace(/\{\{[^{}]+\}\}/g, ' ');
          const match = forbidden.exec(text);
          if (match) {
            const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            violations.push(
              `${path.relative(ROOT, filename)}:${line} contains model-facing engineering term "${match[0]}"`,
            );
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  }

  assert.deepEqual(violations, [], 'default model prompt text must explain tasks in natural language');
  console.log('PASS model-facing default prompt vocabulary scan');
}

function testEvolutionConfigStorageFallback() {
  const storage = new Map();
  let readBlocked = false;
  let writeBlocked = false;
  const toasts = [];
  storage.set(
    '_th_world_config_v1',
    JSON.stringify({ theme: 'legacy-theme', ballSkin: 'legacy-skin', autoStop: true }),
  );
  storage.set('_th_world_evo_config_v1', JSON.stringify({ autoInterval: 4, lastFloor: 12 }));
  storage.set(
    '_th_world_clock_v1',
    JSON.stringify({ era: '测试纪元', year: 8, month: 2, day: 3, hour: 6, minute: 10 }),
  );
  storage.set('_th_world_wstate_config_v1', JSON.stringify({ readFloors: 9, lastFloor: 13 }));
  storage.set('_th_world_wstate_v1', JSON.stringify({ digest: '已存在的世界状态' }));
  const context = {
    localStorage: {
      getItem: key => {
        if (readBlocked) throw new Error('storage reads blocked');
        return storage.get(key) ?? null;
      },
      setItem: (key, value) => {
        if (writeBlocked) throw new Error('storage writes blocked');
        storage.set(key, String(value));
      },
      get length() {
        if (readBlocked) throw new Error('storage reads blocked');
        return storage.size;
      },
      key: index => {
        if (readBlocked) throw new Error('storage reads blocked');
        return [...storage.keys()][index] ?? null;
      },
    },
    console: { ...console, error: () => {} },
    window: undefined,
    globalThis: {},
  };
  function loadModule(name, dependencies = {}) {
    const filename = path.join(WORLD, `${name}.ts`);
    const source = fs.readFileSync(filename, 'utf8');
    const output = ts.transpileModule(source, {
      fileName: filename,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText;
    const exports = {};
    const module = { exports };
    const localRequire = request => {
      if (request in dependencies) return dependencies[request];
      throw new Error(`Unexpected ${name} dependency ${request}`);
    };
    const execute = vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, context, { filename });
    execute(exports, localRequire, module);
    return module.exports;
  }
  const worldStore = loadModule('world-store', {
    './ui-kit': { thToast: (...args) => toasts.push(args) },
    '../runtime-scope': { worldRuntime: { syncView: () => {} } },
    '../tavern-api': { getTavernChatId: () => 'storage-fallback-test-chat' },
  });
  const evolution = loadModule('evolution-store', { './world-store': worldStore });
  const places = loadModule('place-store', { './world-store': worldStore });
  const clock = loadModule('world-clock', { './world-store': worldStore });
  const worldState = loadModule('world-state-store', { './world-store': worldStore });
  const mapStore = loadModule('map-store', { './ui-kit': { thToast: (...args) => toasts.push(args) } });

  assert.equal(evolution.getEvoConfig().autoInterval, 4);
  assert.equal(clock.getWorldClock().era, '测试纪元');
  assert.equal(worldStore.getWorldConfig().theme, 'legacy-theme');
  assert.equal(worldState.getWStateConfig().readFloors, 9);
  assert.equal(worldState.getWorldState().digest, '已存在的世界状态');

  readBlocked = true;
  assert.equal(
    worldStore.readWorldRaw('blocked'),
    undefined,
    'blocked reads must be distinguishable from missing keys',
  );
  assert.equal(evolution.getEvoConfig().lastFloor, 12, 'read errors must preserve the loaded evolution cache');
  assert.equal(clock.getWorldClock().day, 3, 'read errors must preserve the loaded clock cache');
  assert.equal(
    worldStore.getWorldConfig().ballSkin,
    'legacy-skin',
    'read errors must preserve the loaded suite config',
  );
  assert.equal(worldState.getWStateConfig().lastFloor, 13, 'read errors must preserve the loaded world-state config');
  worldStore.saveWorldConfig({ theme: 'forest' });
  assert.equal(
    JSON.parse(storage.get('_th_world_config_v1')).ballSkin,
    'legacy-skin',
    'a partial save after a read error must preserve untouched persisted settings',
  );
  readBlocked = false;

  writeBlocked = true;
  assert.equal(evolution.getEvoConfig().autoInterval, 4);
  assert.equal(evolution.saveEvoConfig({ autoInterval: 7 }).autoInterval, 7);
  assert.equal(evolution.getEvoConfig().autoInterval, 7, 'failed persistence must keep the current page memory state');
  places.addPlace('临时故障测试地点');
  assert.equal(
    places.getPlaces().some(item => item.name === '临时故障测试地点'),
    true,
    'place edits must remain readable in memory',
  );
  clock.setWorldClock({ hour: 19, minute: 25 });
  assert.equal(clock.getWorldClock().hour, 19, 'clock edits must remain readable in memory');
  worldState.editWsScalar({ digest: '临时故障测试正文' });
  assert.equal(
    worldState.getWorldState().digest,
    '临时故障测试正文',
    'world-state edits must remain readable in memory',
  );
  worldStore.saveWorldConfig({ theme: 'forest' });
  assert.equal(worldStore.getWorldConfig().theme, 'forest', 'suite configuration must remain readable in memory');
  mapStore.setPlacePos('测试地图地点', 123, 456);
  assert.deepEqual(
    { ...mapStore.getMapLayout().pos['测试地图地点'] },
    { x: 123, y: 456 },
    'map edits must remain readable in memory after storage failure',
  );
  assert.ok(toasts.length >= 5, 'each affected storage key must visibly report an unsaved change');

  storage.set('_th_world_evo_config_v1', JSON.stringify({ autoInterval: 3, lastFloor: 77 }));
  assert.equal(
    evolution.getEvoConfig().autoInterval,
    7,
    'pending in-page edits must remain authoritative after an external write',
  );
  assert.ok(
    toasts.some(args => String(args[0]).includes('其他页面也修改了')),
    'a conflicting external write must be explicitly reported',
  );
  writeBlocked = false;
  assert.equal(evolution.saveEvoConfig({ autoInterval: 9 }).autoInterval, 9);
  assert.equal(
    evolution.getEvoConfig().autoInterval,
    9,
    'successful retry should persist and clear pending memory state',
  );
  mapStore.saveCam(80, 90, 1.25);
  assert.deepEqual(
    JSON.parse(storage.get('_th_map_layout_v2')).cam,
    { x: 80, y: 90, s: 1.25 },
    'map changes should persist after storage recovers',
  );
  assert.equal(
    JSON.parse(storage.get('_th_world_evo_config_v1')).lastFloor,
    12,
    'retry policy must be explicit: the pending in-page snapshot wins the conflict',
  );
  assert.ok(
    worldStore.getWorldStorageKeys().includes('_th_world_mofang_v1'),
    'legacy storage must remain included in exports',
  );
  console.log('PASS world stores preserve pending state, report storage errors, and recover on retry');
}

async function testContracts() {
  const all = contracts.listWorldActionContracts();
  assert.ok(all.length >= 100, `expected full action inventory, got ${all.length}`);
  for (const contract of all) {
    const taskGuidance = guidance.getWorldActionGuidance(contract.actionId).trim();
    assert.ok(taskGuidance, `${contract.actionId} is missing its central task segment`);
    assert.ok(!taskGuidance.includes('undefined'), `${contract.actionId} has an unresolved app boundary`);
    const sample = contract.output === 'text' ? '纯文本正文样例' : schemaSample(contract.dataSchema);
    const normalized = contract.normalize(sample);
    assert.notEqual(normalized, undefined, `${contract.actionId} normalized undefined`);
    resetRuntime();
    transport = async () => (contract.output === 'text' ? String(sample) : JSON.stringify(sample));
    const out = await ai.chatGenerate({ system: 'fixture', user: 'fixture', actionId: contract.actionId });
    const restored = contract.output === 'text' ? out : JSON.parse(out);
    assert.deepEqual(restored, normalized, `${contract.actionId} central adapter mismatch`);
    assert.equal(calls.generate.length, 1, `${contract.actionId} valid result should not retry`);
    if (contract.output === 'text') {
      assert.equal(calls.generate[0].json_schema, undefined, `${contract.actionId} pure text action must not send wire json_schema`);
    } else {
      const schema = calls.generate[0].json_schema.value;
      assert.deepEqual(schema, contract.dataSchema, `${contract.actionId} wire data schema mismatch`);
    }
  }
  for (const appId of ['fanfan', 'xmly', 'wkb']) {
    assert.match(worldPromptsSource, new RegExp(`${appId}:\\s*['\"]`), `${appId} is missing a user-facing app label`);
  }
  assert.equal(contracts.getWorldActionContract('xmly.live'), undefined, 'xmly.live must not be an ambiguous action');
  assert.ok(contracts.getWorldActionContract('xmly.live.open'));
  assert.ok(contracts.getWorldActionContract('xmly.live.interact'));
  const forumCases = [
    ['forum.match', { teamA: 'A', teamB: 'B', score: '3:2' }, { teamA: 'A', score: '3:2' }],
    [
      'forum.news',
      { articles: [{ title: '头条', content: '正文', author: '编辑', column: '头条' }] },
      { articles: [] },
    ],
    [
      'forum.rank',
      { title: '榜单', items: [{ name: '甲', score: 4, note: '表现稳定' }] },
      { title: '榜单', items: [{ name: '甲', score: 8, note: '高分' }] },
    ],
    [
      'forum.qa',
      { question: '如何修行？', answers: [{ author: '答主', votes: 12, content: '答案' }] },
      { question: '如何修行？', answers: [{ author: '答主', votes: 12 }] },
    ],
  ];
  for (const [id, metadata, invalidMetadata] of forumCases) {
    const contract = contracts.getWorldActionContract(id);
    assert.doesNotThrow(() => contract.normalize({ title: '专题', content: '正文', metadata }));
    assert.throws(
      () => contract.normalize({ title: '专题', content: '正文', metadata: invalidMetadata }),
      `${id} must reject incomplete metadata`,
    );
  }
  console.log(`PASS action-contract schemas and task guidance: ${all.length}`);
}

async function testEnvelopeFailures() {
  const cases = [
    JSON.stringify({ kind: 'bili.feed', data: [] }),
    JSON.stringify({ version: 2, kind: 'bili.feed', data: [] }),
    JSON.stringify({ version: 1, kind: 'wrong', data: [] }),
    JSON.stringify({ version: 1, kind: 'bili.feed', data: null }),
    '{"version":1,"kind":"bili.feed","data":[',
  ];
  for (const raw of cases) {
    const result = await envelope.requestJsonWithRetry({
      kind: 'bili.feed',
      userInput: 'u',
      maxAttempts: 1,
      requireEnvelope: true,
      request: async () => raw,
      validate: value => value,
    });
    assert.equal(envelope.isJsonEnvelopeSuccess(result.envelope), false, raw);
    assert.equal(result.envelope.data, null, raw);
  }
  const text = await envelope.requestJsonWithRetry({
    kind: 'meituan.store',
    userInput: 'u',
    maxAttempts: 1,
    requireEnvelope: true,
    request: async () => envelopeFor('meituan.store', { content: '体验正文' }),
    validate: value => contracts.getWorldActionContract('meituan.store').normalize(value),
  });
  assert.equal(envelope.isJsonEnvelopeSuccess(text.envelope), true);
  assert.equal(text.envelope.data, '体验正文');
  console.log('PASS envelope errors and text data.content restoration');
}

async function testChatSuccess() {
  resetRuntime();
  const data = schemaSample(contracts.getWorldActionContract('bili.feed').dataSchema);
  transport = async () => JSON.stringify(data);
  const out = await ai.chatGenerate({ system: 'system snapshot', user: 'generate', promptId: 'bili.feed' });
  assert.deepEqual(JSON.parse(out), data);
  assert.equal(calls.generate.length, 1);
  resetRuntime();
  transport = async () => '体验正文';
  assert.equal(await ai.chatGenerate({ system: 's', user: 'u', actionId: 'meituan.store' }), '体验正文');
  console.log('PASS chatGenerate structured & pure-text success');
}

async function testRetrySnapshot() {
  resetRuntime();
  const data = schemaSample(contracts.getWorldActionContract('bili.feed').dataSchema);
  transport = async (_cfg, n) =>
    n === 1 ? '{"version":1,"kind":"bili.feed","data":[' : envelopeFor('bili.feed', data);
  ai.queueSysInject('bili', 'once-only-context');
  const pendingBefore = ai.getPendingSysInjectSnapshot();
  assert.equal(pendingBefore[0].target, 'request');
  assert.ok(pendingBefore[0].batchId, 'queued context must have a batch identity');
  const out = await ai.chatGenerate({
    system: 'retry snapshot {{random::fixture}}',
    user: 'generate',
    promptId: 'bili.feed',
  });
  assert.deepEqual(JSON.parse(out), data);
  assert.equal(calls.generate.length, 2, 'parse failure must retry exactly once');
  assert.deepEqual(
    calls.generate[0].ordered_prompts,
    calls.generate[1].ordered_prompts,
    'retry must reuse compiled system snapshot',
  );
  assert.ok(JSON.stringify(calls.generate[0].ordered_prompts).includes('once-only-context'));
  assert.equal(macroCalls, 1, 'retry must not re-expand random macro');
  assert.match(calls.generate[1].user_input, /纠错重试/);
  resetRuntime();
  transport = async () => envelopeFor('bili.feed', data);
  await ai.chatGenerate({ system: 's', user: 'u', promptId: 'bili.feed' });
  assert.ok(
    !JSON.stringify(calls.generate[0].ordered_prompts).includes('once-only-context'),
    'queued context should be consumed once',
  );
  console.log('PASS one correction retry and stable system snapshot');
}

async function testTransportAndUnknown() {
  resetRuntime();
  transport = async () => {
    throw new Error('transport down');
  };
  ai.queueSysInject('bili', 'retry-after-transport-failure');
  await expectReject(() => ai.chatGenerate({ system: 's', user: 'u', promptId: 'bili.feed' }), /生成失败/);
  assert.equal(calls.generate.length, 1, 'transport error must not retry');
  assert.equal(ai.getPendingSysInjectSnapshot().length, 1, 'failed request must retain pending batch');
  resetRuntime();
  let called = false;
  transport = async () => {
    called = true;
    return '{}';
  };
  await expectReject(
    () => ai.chatGenerate({ system: 's', user: 'u', promptId: 'bili.feed', actionId: 'unknown.action' }),
    /尚未登记/,
  );
  assert.equal(called, false, 'unknown action must be blocked before transport');
  console.log('PASS transport one-shot and unknown action guard');
}

async function testCompilerGuards() {
  resetRuntime();
  const group = composer.createDefaultPromptGroup('world');
  group.segments.push({ ...group.segments[0], id: 'duplicate-main-a-1', mainSlot: 'A', order: 999 });
  group.segments.push({ ...group.segments[0], id: 'duplicate-main-a-2', mainSlot: 'A', order: 1000 });
  const compiled = composer.compilePromptGroup(group, { scope: 'world', userInput: 'u', jsonMode: true });
  assert.ok(compiled.diagnostics.some(d => d.level === 'error' && d.code === 'duplicate-main-a'));
  const key = composer.PROMPT_COMPOSER_KEYS.world;
  const invalidVariable = composer.createDefaultPromptGroup('world');
  invalidVariable.segments.push({
    ...invalidVariable.segments[0],
    id: 'invalid-variable',
    content: '{{bad::unsupported}}',
    scope: 'world',
    mainSlot: '',
    jsonCompatible: true,
  });
  localStorage.setItem(key, JSON.stringify(invalidVariable));
  ai.queueSysInject('bili', 'preserve-queue-on-compile-error');
  transport = async () => {
    throw new Error('compiler should block');
  };
  await expectReject(() => ai.chatGenerate({ system: 's', user: 'u', promptId: 'bili.feed' }), /提示词编译失败/);
  assert.equal(calls.generate.length, 0, 'compiler error must block transport');
  localStorage.removeItem(key);
  transport = async () =>
    envelopeFor('bili.feed', schemaSample(contracts.getWorldActionContract('bili.feed').dataSchema));
  await ai.chatGenerate({ system: 's', user: 'u', promptId: 'bili.feed' });
  assert.equal(ai.getPendingSysInjectSnapshot().length, 0, 'successful retry must consume pending batch');
  assert.ok(
    JSON.stringify(calls.generate[0].ordered_prompts).includes('preserve-queue-on-compile-error'),
    'compilation failure must not consume pending context',
  );
  for (const change of [{ role: 'tool' }, { scope: 'summary' }, { version: 2 }]) {
    resetRuntime();
    const invalidStored = composer.createDefaultPromptGroup('world');
    invalidStored.segments.push({
      ...invalidStored.segments[0],
      id: 'invalid-stored',
      content: 'stored invalid',
      scope: 'world',
      mainSlot: '',
      jsonCompatible: true,
      ...change,
    });
    if (change.version) invalidStored.version = change.version;
    localStorage.setItem(key, JSON.stringify(invalidStored));
    transport = async () => {
      throw new Error('invalid stored group should block');
    };
    await expectReject(() => ai.chatGenerate({ system: 's', user: 'u', promptId: 'bili.feed' }), /提示词编译失败/);
    assert.equal(calls.generate.length, 0, 'invalid stored role/scope/version must block transport');
  }
  const segments = ['A', 'B'].map((slot, index) => ({
    id: `slot-${slot}`,
    label: slot,
    role: 'system',
    content: `unique-slot-${slot}`,
    enabled: true,
    deletable: true,
    scope: 'world',
    kind: 'custom',
    jsonCompatible: true,
    mainSlot: slot,
    position: 'body',
    order: index,
  }));
  const unique = composer.compilePromptGroup(
    { version: 1, scope: 'world', segments },
    { scope: 'world', userInput: 'u', jsonMode: true },
  );
  assert.equal(unique.orderedPrompts.filter(p => p === 'user_input').length, 1);
  assert.equal(unique.orderedPrompts.filter(p => p !== 'user_input').length, 1, 'adjacent system segments should merge into one KV-cache-friendly system message');
  for (const slot of ['A', 'B']) {
    assert.equal(unique.renderedSegments.filter(s => s.content === `unique-slot-${slot}`).length, 1);
    assert.ok(unique.orderedPrompts[0].content.includes(`unique-slot-${slot}`));
  }
  assert.ok(!unique.diagnostics.some(d => d.level === 'error'));
  const macroGroup = {
    version: 1,
    scope: 'world',
    segments: [
      {
        id: 'macro-fixture',
        label: 'macro fixture',
        role: 'system',
        content: '{{random::a::b}} / {{random::a,b}} / {{unknown_var}}',
        enabled: true,
        deletable: true,
        scope: 'world',
        kind: 'custom',
        jsonCompatible: true,
        mainSlot: '',
        position: 'body',
        order: 0,
      },
    ],
  };
  const macroCompiled = composer.compilePromptGroup(macroGroup, { scope: 'world', userInput: 'u', jsonMode: true });
  const macroText = macroCompiled.orderedPrompts.find(p => p.role === 'system')?.content || '';
  assert.match(macroText, /^(a|b) \/ (a|b) \/ \{\{unknown_var\}\}$/);
  assert.ok(macroCompiled.diagnostics.some(d => d.level === 'warning' && d.code === 'unknown-variable'));
  const invalidMacroGroup = {
    ...macroGroup,
    segments: [{ ...macroGroup.segments[0], content: '{{random::}}' }],
  };
  const invalidMacroCompiled = composer.compilePromptGroup(invalidMacroGroup, {
    scope: 'world',
    userInput: 'u',
    jsonMode: true,
  });
  assert.ok(invalidMacroCompiled.diagnostics.some(d => d.level === 'error' && d.code === 'empty-random'));
  console.log('PASS compiler error, macro compatibility, and duplicate main-slot guard');
}

async function testCentralEnvelopeRejection() {
  for (const raw of [
    'null',
    '{}',
    '[]',
    '[{"up":"缺少标题"}]',
    '[{"title":123}]',
    '[{"title":"未闭合',
    '非 JSON 文本输出',
  ]) {
    resetRuntime();
    transport = async () => raw;
    await expectReject(() => ai.chatGenerate({ system: 's', user: 'u', actionId: 'bili.feed' }), /生成失败/);
    assert.equal(calls.generate.length, 2, 'validation failure must make exactly two transport attempts');
    const result = ai.getLastWorldRequestResult();
    assert.equal(result.envelope.data, null);
    assert.equal(result.raw, raw);
    assert.equal(result.retryCount, 1);
  }
  for (const actionId of ['xmly.live.open', 'xmly.live.interact']) {
    resetRuntime();
    const contract = contracts.getWorldActionContract(actionId);
    const data = schemaSample(contract.dataSchema);
    transport = async () => JSON.stringify(data);
    await ai.chatGenerate({ system: 's', user: 'u', promptId: 'xmly.live', actionId });
    assert.deepEqual(calls.generate[0].json_schema.value, contract.dataSchema);
  }
  for (const actionId of ['internal.memory.summary', 'internal.prompt.rewrite']) {
    resetRuntime();
    transport = async () => 'internal text result';
    assert.equal(await ai.chatGenerate({ system: 's', user: 'u', actionId }), 'internal text result');
    assert.equal(calls.generate.length, 1);
    assert.equal(calls.generate[0].json_schema, undefined);
  }
  console.log('PASS central bad-JSON failure retention, pure-text internal actions, and independent xmly.live actions');
}

async function testConcurrentDiagnostics() {
  resetRuntime();
  const data = schemaSample(contracts.getWorldActionContract('bili.feed').dataSchema);
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  transport = async cfg => {
    const current = cfg.user_input.includes('first') ? 'first' : 'second';
    if (current === 'first') await gate;
    return envelopeFor('bili.feed', data);
  };
  const first = ai.chatGenerate({ system: 'first', user: 'first', promptId: 'bili.feed' });
  const second = ai.chatGenerate({ system: 'second', user: 'second', promptId: 'bili.feed' });
  await new Promise(resolve => setTimeout(resolve, 0));
  release();
  await Promise.all([first, second]);
  const preview = ai.getLastWorldRequestPreview();
  const result = ai.getLastWorldRequestResult();
  assert.equal(preview.userInput.includes('second'), true, 'latest preview should identify the latest request');
  assert.equal(result.requestId, preview.requestId, 'result must belong to the latest preview request');
  console.log('PASS concurrent preview/result association');
}

async function testConsumerSemanticRetry() {
  resetRuntime();
  transport = async (_cfg, n) =>
    envelopeFor('bili.feed', [{ title: n === 1 ? 'wrong business target' : 'requested target' }]);
  const out = await ai.chatGenerate({
    system: 's',
    user: 'u',
    actionId: 'bili.feed',
    validateData: data => {
      if (data[0].title !== 'requested target') throw new Error('消费者目标不匹配');
      return data;
    },
  });
  assert.equal(JSON.parse(out)[0].title, 'requested target');
  assert.equal(calls.generate.length, 2, 'consumer semantic rejection must use exactly one correction');
  assert.deepEqual(calls.generate[0].ordered_prompts, calls.generate[1].ordered_prompts);
  console.log('PASS consumer semantic validation shares the correction budget');
}

function testForumMetadataConsumers() {
  const filename = path.join(ROOT, 'src', '前端悬浮球V1', 'modules', 'world', 'forum.ts');
  const sourceText = fs.readFileSync(filename, 'utf8');
  const sourceFile = ts.createSourceFile(filename, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let node;
  const visit = current => {
    if (ts.isFunctionDeclaration(current) && current.name?.text === 'metadataHtml') node = current;
    ts.forEachChild(current, visit);
  };
  visit(sourceFile);
  assert.ok(node, 'forum metadata renderer must exist');
  const raw = sourceText.slice(node.getStart(sourceFile), node.end);
  const output =
    ts.transpileModule(raw, {
      fileName: filename,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText + '\nmetadataHtml';
  const render = vm.runInNewContext(
    output,
    {
      esc: value =>
        String(value ?? '').replace(
          /[&<>"']/g,
          char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
        ),
      iconHtml: name => `icon:${name}`,
    },
    { filename },
  );

  const match = render(
    { metadata: { teamA: '北星', teamB: '南月', score: '3:2', round: '决赛', winner: '北星', mvp: '小梨' } },
    'match',
  );
  assert.match(match, /北星[\s\S]*3:2[\s\S]*南月/);
  assert.match(match, /决赛[\s\S]*胜：北星[\s\S]*MVP：小梨/);
  const news = render(
    { metadata: { issueNumber: 8, articles: [{ title: '校庆', content: '正文', author: '编辑', column: '校园' }] } },
    'news',
  );
  assert.match(news, /第 8 期[\s\S]*校园[\s\S]*校庆[\s\S]*正文[\s\S]*编辑/);
  const rank = render({ metadata: { title: '人气榜', items: [{ name: '小梨', score: 5, note: '领先' }] } }, 'rank');
  assert.match(rank, /人气榜[\s\S]*小梨[\s\S]*领先/);
  assert.match(rank, /★{5}/);
  const qa = render(
    { metadata: { question: '怎么选？', answers: [{ author: '答主', votes: 12, content: '看喜好' }] } },
    'qa',
  );
  assert.match(qa, /怎么选？[\s\S]*答主[\s\S]*12 赞同[\s\S]*看喜好/);
  console.log('PASS forum metadata consumers: match, news, rank, qa');
}

async function testForumConsensusSyncGate() {
  const filename = path.join(ROOT, 'src', '前端悬浮球V1', 'modules', 'world', 'forum.ts');
  const sourceText = fs.readFileSync(filename, 'utf8');
  const sourceFile = ts.createSourceFile(filename, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const node = sourceFile.statements.find(
    current => ts.isFunctionDeclaration(current) && current.name?.text === 'aiConsensus',
  );
  assert.ok(node);
  const output = ts.transpileModule(sourceText.slice(node.getStart(sourceFile), node.end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  for (const enabled of [false, true]) {
    let syncCount = 0,
      stashCount = 0;
    const context = {
      _busy: false,
      render() {},
      console,
      getPost: () => ({ title: '校庆讨论', author: '编辑', content: '周六召开', replies: [] }),
      getPromptText: () => '{{post}}\n{{worldBlock}}',
      worldInfoBlock: () => '',
      forumJailbreak: () => '',
      chatGenerate: async () => '同学们讨论周六校庆。',
      isFeatureOn: (appId, feature) => {
        assert.equal(appId, 'forum');
        if (feature === 'consensus') return true;
        assert.equal(feature, 'syncWb');
        return enabled;
      },
      runMemorySync: async () => {
        syncCount++;
      },
      addToStash: () => {
        stashCount++;
      },
      toast() {},
    };
    const run = vm.runInNewContext(output + '\naiConsensus', context, { filename });
    await run('test-post');
    assert.equal(syncCount, enabled ? 1 : 0, 'worldbook synchronization must obey its existing switch');
    assert.equal(stashCount, 1, 'disabling synchronization must preserve the consensus stash workflow');
    assert.equal(context._busy, false, 'consensus busy state must be released');
  }
  console.log('PASS forum consensus worldbook switch and stash independence');
}

function testDedicatedApiFeatureGates() {
  const checks = [
    ['wechat.ts', 'momentPost', 'aiPostMoment'],
    ['wechat.ts', 'loadContacts', 'smartLoadContacts'],
    ['wechat.ts', 'walletEval', 'evalWallet'],
    ['forum.ts', 'consensus', 'aiConsensus'],
  ];
  for (const [file, feature, fn] of checks) {
    const source = fs.readFileSync(path.join(ROOT, 'src', '前端悬浮球V1', 'modules', 'world', file), 'utf8');
    const start = source.indexOf(`function ${fn}`);
    assert.ok(start >= 0, `${fn} must remain present`);
    const body = source.slice(start, source.indexOf('\n}', start) + 2);
    assert.match(body, new RegExp(`isFeatureOn\\(['\"](?:wechat|forum)['\"],\\s*['\"]${feature}['\"]\\)`), `${fn} must honor ${feature} API gate`);
  }
  console.log('PASS dedicated API feature gates');
}

function testTaobaoCheckoutSyncGate() {
  const filename = path.join(ROOT, 'src', '前端悬浮球V1', 'modules', 'world', 'taobao.ts');
  const sourceText = fs.readFileSync(filename, 'utf8');
  const sourceFile = ts.createSourceFile(filename, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const node = sourceFile.statements.find(
    current => ts.isFunctionDeclaration(current) && current.name?.text === 'doCheckout',
  );
  assert.ok(node);
  const output = ts.transpileModule(sourceText.slice(node.getStart(sourceFile), node.end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  for (const enabled of [false, true]) {
    let syncCount = 0,
      orderOpened = 0;
    const context = {
      thToast() {},
      getTbSettings: () => ({ syncEnabled: true }),
      checkout: () => ({ ok: true, order: { id: 'test-order', items: [{ title: '校庆徽章' }], total: 10 } }),
      isFeatureOn: (appId, feature) => {
        assert.equal(appId, 'taobao');
        assert.equal(feature, 'syncWb');
        return enabled;
      },
      runMemorySync: () => {
        syncCount++;
      },
      go: view => {
        assert.equal(view.name, 'order');
        orderOpened++;
      },
    };
    const run = vm.runInNewContext(output + '\ndoCheckout', context, { filename });
    run([{ title: '校庆徽章', price: 10, qty: 1 }]);
    assert.equal(syncCount, enabled ? 1 : 0);
    assert.equal(orderOpened, 1, 'disabling worldbook synchronization must not block checkout');
    context.checkout = () => ({ ok: false, reason: '余额不足' });
    run([{ title: '校庆徽章', price: 10, qty: 1 }]);
    assert.equal(syncCount, enabled ? 1 : 0, 'failed checkout must not synchronize an order');
    assert.equal(orderOpened, 1, 'failed checkout must not open a nonexistent order');
  }
  console.log('PASS taobao checkout worldbook switch and failed-order isolation');
}

async function testNoBusinessWrite() {
  resetRuntime();
  transport = async () => '{"version":1,"kind":"wechat.single.reply","data":{"messages":[]},"meta":{}}';
  const before = calls.append.length;
  await expectReject(() => ai.sessionReply({ sessionId: 's', persona: 'p', userText: 'hello' }), /回复解析失败|JSON/);
  assert.equal(calls.append.length, before, 'failed session reply must not write user turn');
  assert.equal(calls.generate.length, 2, 'session validation must share one correction budget');
  resetRuntime();
  transport = async () => '{"version":1,"kind":"wechat.group.reply","data":{"replies":[]},"meta":{}}';
  await expectReject(
    () => ai.groupReply({ sessionId: 'g', members: [{ name: 'A', persona: 'p' }], userText: 'hello' }),
    /回复解析失败|JSON/,
  );
  assert.equal(calls.append.length, 0, 'failed group reply must not write user turn');
  assert.equal(calls.generate.length, 2, 'group validation must share one correction budget');
  resetRuntime();
  transport = async () => envelopeFor('wechat.single.reply', { messages: ['first', 'second'] });
  const single = await ai.sessionReply({ sessionId: 's', persona: 'p', userText: 'hello' });
  assert.deepEqual(single, ['first', 'second']);
  assert.deepEqual(
    calls.append.map(item => item.role),
    ['user', 'assistant'],
  );
  assert.equal(calls.append[1].content, 'first\nsecond');
  assert.equal(calls.generate.length, 1);
  resetRuntime();
  memory.set('no-memory', 'PRIVATE_MEMORY_SHOULD_NOT_BE_SENT');
  let ensured = 0;
  let migrated = 0;
  const originalEnsure = mocks['./memory'].ensureSession;
  const originalMigrate = mocks['./memory'].migrateSessionToPool;
  mocks['./memory'].ensureSession = () => {
    ensured++;
  };
  mocks['./memory'].migrateSessionToPool = () => {
    migrated++;
  };
  try {
    transport = async () => envelopeFor('call.talk', { messages: ['received'] });
    const noMemory = await ai.sessionReply({
      sessionId: 'no-memory',
      persona: 'p',
      userText: 'hello',
      actionId: 'call.talk',
      contactId: 'contact',
      noMemory: true,
    });
    assert.deepEqual(noMemory, ['received']);
    assert.equal(calls.append.length, 0, 'disabled memory must not append successful turns');
    assert.equal(ensured, 0, 'disabled memory must not create a session');
    assert.equal(migrated, 0, 'disabled memory must not migrate prior memory');
    assert.ok(!JSON.stringify(calls.generate).includes('PRIVATE_MEMORY_SHOULD_NOT_BE_SENT'));
    await ai.sessionReply({
      sessionId: 'with-memory',
      persona: 'p',
      userText: 'hello',
      actionId: 'call.talk',
      contactId: 'contact',
    });
    assert.equal(ensured, 1);
    assert.equal(migrated, 1);
    assert.deepEqual(
      calls.append.map(item => item.role),
      ['user', 'assistant'],
    );
  } finally {
    mocks['./memory'].ensureSession = originalEnsure;
    mocks['./memory'].migrateSessionToPool = originalMigrate;
  }
  resetRuntime();
  transport = async () =>
    envelopeFor('wechat.group.reply', { replies: [{ speaker: 'A', messages: ['group message'] }] });
  const group = await ai.groupReply({ sessionId: 'g', members: [{ name: 'A', persona: 'p' }], userText: 'hello' });
  assert.deepEqual(group, [{ speaker: 'A', content: 'group message' }]);
  assert.deepEqual(
    calls.append.map(item => item.role),
    ['user', 'assistant'],
  );
  assert.equal(calls.append[1].content, 'A：group message');
  assert.equal(calls.generate.length, 1);
  console.log('PASS business failure does not write memory');
}

(async () => {
  testModelPromptVocabulary();
  testEvolutionConfigStorageFallback();
  await testContracts();
  staticCallInventory();
  await testEnvelopeFailures();
  await testChatSuccess();
  await testRetrySnapshot();
  await testCentralEnvelopeRejection();
  await testConcurrentDiagnostics();
  await testConsumerSemanticRetry();
  testForumMetadataConsumers();
  testDedicatedApiFeatureGates();
  await testForumConsensusSyncGate();
  testTaobaoCheckoutSyncGate();
  await testTransportAndUnknown();
  await testCompilerGuards();
  await testNoBusinessWrite();
  console.log('VERIFY PASS');
})().catch(error => {
  console.error(`VERIFY FAIL: ${error && error.stack ? error.stack : error}`);
  process.exitCode = 1;
});

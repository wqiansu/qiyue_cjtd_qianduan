'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', 'src', '前端悬浮球V1');
const runtimePath = path.join(root, 'lib', 'runtime-scope.ts');
const appPath = path.join(root, 'modules', 'world', 'evolution.ts');
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const runtimeModule = { exports: {} };
vm.runInNewContext(`(function(exports,module){${transpile(fs.readFileSync(runtimePath, 'utf8'))}\n})`, { console })(runtimeModule.exports, runtimeModule);
const { RuntimeCoordinator } = runtimeModule.exports;
const parsed = ts.createSourceFile(appPath, fs.readFileSync(appPath, 'utf8'), ts.ScriptTarget.Latest, true);
const functions = ['runAdvance', 'runCoAdvance', 'maybeRipple'].map(name => {
  const node = parsed.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
  assert.ok(node, `${name} exists`);
  return node.getText(parsed);
}).join('\n');

function makeHarness(options = {}) {
  const runtime = new RuntimeCoordinator();
  const events = [];
  const actor = id => ({ id, name: id, source: 'contact', timeline: [], reflowDefault: options.ripple ? 'intrude' : 'background' });
  const actors = [actor('a'), actor('b')];
  const cfg = { maxBatch: 4, readFloors: 0, rippleEnabled: !!options.ripple, rippleWeibo: true, rippleWechat: true };
  const context = {
    console, worldRuntime: runtime, _busy: false, _stream: '', _sheet: { kind: 'advance' },
    _selected: new Set(['a', 'b']), chatId: 'chat-a', foreground: options.foreground !== false,
    rootEl: () => context.foreground ? {} : null,
    evolutionChatId: () => context.chatId,
    getActor: id => actors.find(a => a.id === id), getActors: () => actors,
    requireEvolutionFeature: () => true, isFeatureOn: () => true,
    evoSessionId: id => `evolution:${id}`, ensureSession: () => {},
    evolutionKeys: () => [], captureEvolutionBase: () => ({ chatId: context.chatId }),
    readStagedEvolution: () => null, getEvoConfig: () => cfg,
    buildMemoryContext: () => ({ memoryText: '', recentTurns: [] }),
    getPromptText: () => 'Generate the current event.',
    buildActorSetting: async () => { if (options.prepare) await options.prepare(context); return ''; },
    buildGlobalWbText: async () => '', getWorldClock: () => ({}), buildTimeContext: () => '',
    hasWorldState: () => false, buildToneBlock: () => '', onStreamToken: () => () => {},
    pushStream: () => {}, evoJailbreak: () => '', QUALITY_EVOLUTION: [], QUALITY_DIALOGUE: [],
    ENTRY_SCHEMA: {}, GOAL_ITEM: {}, REL_ITEM: {}, GROWTH_ITEM: {},
    parseLooseJson: JSON.parse, parseEvents: () => [], parseGoals: () => [],
    parseRelations: () => [], parseWorldEvents: () => [], parseGrowth: () => [], parseCollided: () => [],
    stageEvolutionCandidate: () => ({}),
    commitStagedEvolution: (_staged, commit) => { commit(); events.push('commit'); return 'committed'; },
    addEntry: id => events.push(`entry:${id}`), tickClock: () => {}, appendTurn: () => {},
    mergeActorGoals: () => {}, mergeActorRelations: () => {}, mergeActorGrowth: () => {},
    refreshDateInject: () => {}, runShortSummaryIfDue: async () => { if (options.summary) await options.summary(context); },
    refreshInject: () => {}, syncActorToWorldbook: () => {},
    toast: () => {}, getContacts: () => [{ id: 'contact-a', name: 'a' }], listChats: () => [],
    createChat: () => { events.push('create-chat'); return { id: 'wechat-a' }; },
    appendMessage: () => events.push('wechat-message'),
    window: { __th_world_weibo__: { weiboEchoEvent: async () => {
      events.push('weibo');
      if (options.weibo) await options.weibo(context);
    } } },
  };
  context.render = () => {
    events.push(`render:${context._busy}`);
    if (context.foreground) runtime.syncView('evolution', context.chatId, JSON.stringify({ sheet: context._sheet?.kind }));
  };
  context.openSheet = sheet => { context._sheet = sheet; context.render(); };
  context.closeSheet = () => { events.push('close-sheet'); context._sheet = null; context.render(); };
  context.chatGenerate = async args => {
    events.push(`request:${args.promptId || args.actionId}`);
    const handle = runtime.beginRequest('evolution', context.chatId);
    try {
      if (options.generate) await options.generate(context);
      if (!runtime.isCurrent(handle.epoch)) throw Error('stale');
      return JSON.stringify(args.promptId === 'evolution.coadvance'
        ? { actors: actors.map(a => ({ name: a.name, summary: 'New event.' })) }
        : { summary: 'New event.' });
    } finally { handle.scope.dispose(); runtime.releaseRequest(handle.epoch); }
  };
  if (context.foreground) context.render();
  if (options.desktop) runtime.syncView('desktop', context.chatId, 'desktop');
  vm.createContext(context);
  vm.runInContext(transpile(functions), context, { filename: appPath });
  return { context, events, runtime };
}

async function execute(method, options) {
  const harness = makeHarness(options);
  const args = { span: 'one day', worldTime: 'today', direction: '' };
  const ok = await (method === 'runAdvance' ? harness.context.runAdvance('a', args) : harness.context.runCoAdvance(args));
  return { ...harness, ok };
}

(async () => {
  for (const method of ['runAdvance', 'runCoAdvance']) {
    const foreground = await execute(method);
    assert.equal(foreground.ok, true, `${method}: its own streaming view must remain current`);
    assert.ok(foreground.events.includes('commit'));
    assert.ok(foreground.events.includes('close-sheet'));
    assert.equal(foreground.events.at(-1), 'render:false', 'finish must restore enabled UI after clearing busy');

    const background = await execute(method, { foreground: false });
    assert.equal(background.ok, true, `${method}: a first hidden request must not invalidate its outer view`);
    assert.ok(background.events.includes('commit'));
    assert.equal(background.events.includes('close-sheet'), false, 'hidden work must not alter foreground sheet state');
    assert.equal(background.context._sheet.kind, 'advance');

    const desktop = await execute(method, { foreground: false, desktop: true });
    assert.equal(desktop.ok, true);
    assert.equal(desktop.runtime.captureView().appId, 'desktop', 'background work must preserve another active app');

    const changed = await execute(method, { generate: async ctx => ctx.worldRuntime.syncView('diary', ctx.chatId, 'today') });
    assert.equal(changed.ok, false);
    assert.equal(changed.events.includes('commit'), false, 'navigation during generation must block commit');
    assert.equal(changed.events.includes('close-sheet'), false, 'stale work must not close the current view');

    const preparation = await execute(method, { prepare: async ctx => ctx.worldRuntime.syncView('diary', ctx.chatId, 'today') });
    assert.equal(preparation.ok, false);
    assert.equal(preparation.events.some(e => e.startsWith('request:')), false, 'navigation while reading sources must prevent a new request');

    const switchedChat = await execute(method, { summary: async ctx => { ctx.chatId = 'chat-b'; } });
    assert.equal(switchedChat.ok, false, 'a committed partial result must not continue a subscription in another chat');
  }

  const ripple = await execute('runAdvance', { ripple: true, weibo: async ctx => ctx.worldRuntime.syncView('diary', ctx.chatId, 'today') });
  assert.equal(ripple.ok, false);
  assert.ok(ripple.events.includes('weibo'));
  assert.equal(ripple.events.includes('create-chat'), false, 'stale ripple must not start its second destination');
  console.log('PASS evolution lifecycle: foreground, background, own transitions, early navigation, stale commits and ripple isolation');
})().catch(error => { console.error(error); process.exitCode = 1; });

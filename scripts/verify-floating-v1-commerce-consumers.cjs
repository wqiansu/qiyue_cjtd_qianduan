'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const base = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'modules', 'world');
function readFunction(file, name) {
  const source = fs.readFileSync(path.join(base, file), 'utf8');
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const declaration = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(declaration, `${file}: ${name} exists`);
  return declaration.getText(tree);
}
function loadFunction(source, name, globals, prefix = '') {
  const output = ts.transpileModule(`${prefix}\n${source}\nglobalThis.subject = ${name};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const context = vm.createContext(globals);
  vm.runInContext(output, context);
  return context.subject;
}

async function main() {
  let request;
  let injected = 0;
  const callGen = loadFunction(readFunction('taobao.ts', 'callGen'), 'callGen', {
    maybeInjectWb: async () => { injected++; }, tbJailbreak: () => 'application boundary',
    chatGenerate: async args => { request = args; return 'result'; },
  });
  assert.equal(await callGen('taobao.feed', 'expanded task with category and world data'), 'result');
  assert.equal(injected, 1);
  assert.equal(request.system, 'expanded task with category and world data');
  assert.equal(request.jailbreak, 'application boundary');
  assert.equal(request.promptId, 'taobao.feed');
  assert.notEqual(request.user, request.system);
  assert.notEqual(request.system, request.jailbreak);
  const meituanCallGen = loadFunction(readFunction('meituan.ts', 'callGen'), 'callGen', {
    maybeInjectWb: async () => {}, mtJailbreak: () => 'delivery application boundary',
    chatGenerate: async args => { request = args; return 'result'; },
  });
  assert.equal(await meituanCallGen('meituan.feed', 'expanded restaurant task'), 'result');
  assert.equal(request.system, 'expanded restaurant task');
  assert.equal(request.jailbreak, 'delivery application boundary');
  assert.equal(request.promptId, 'meituan.feed');
  assert.notEqual(request.user, request.system);

  let active = true;
  let result = { brand: '测试品牌', agentName: '测试商务', persona: '仅洽谈合作', greeting: '你好，想洽谈一次合作。' };
  let wireCount = 0;
  let failDelivery = false;
  const profile = { brandDealsTaken: [] };
  const delivered = [];
  const calendar = [];
  const notices = [];
  const bridge = { pushExternalContact: args => { if (failDelivery) return null; delivered.push(args); return { chatId: 'test-chat' }; } };
  const runtimeWindow = { __th_world_wechat__: bridge };
  const maybeBrandDeal = loadFunction(readFunction('red.ts', 'maybeBrandDeal'), 'maybeBrandDeal', {
    window: runtimeWindow, getRoot: () => ({}),
    getRedSettings: () => ({ brandDealOn: true, brandDealThreshold: 100 }),
    isFeatureOn: () => active, getProfile: () => profile, getMyNotes: () => [],
    fansLabel: String, worldInfoBlock: () => 'world', getPromptText: () => '{{fans}} {{niche}} {{worldBlock}}',
    redJailbreak: () => '', maybeInjectWb: async () => {},
    chatGenerate: async () => { wireCount++; return JSON.stringify(result); }, parseLooseJson: JSON.parse,
    markBrandDealTaken: brand => profile.brandDealsTaken.push(brand), pushDealToCalendar: brand => calendar.push(brand),
    thToast: (...args) => notices.push(args), render() {}, console: { error() {} },
  }, 'let _brandDealBusy = false;');

  await maybeBrandDeal(99, true);
  assert.equal(wireCount, 0, 'ineligible account never calls model');
  active = false;
  await maybeBrandDeal(100, true);
  assert.equal(wireCount, 0, 'API off never calls model');
  active = true;
  delete runtimeWindow.__th_world_wechat__;
  await maybeBrandDeal(100, true);
  assert.equal(wireCount, 0, 'missing consumer never spends a model request');
  runtimeWindow.__th_world_wechat__ = bridge;
  await Promise.all([maybeBrandDeal(100, true), maybeBrandDeal(100, true)]);
  assert.equal(wireCount, 1, 'concurrent checks use one request');
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].persona, result.persona);
  assert.equal(delivered[0].greeting, result.greeting);
  assert.equal(delivered[0].sourceRef, 'red:brand:' + encodeURIComponent(result.brand));
  assert.deepEqual(profile.brandDealsTaken, [result.brand]);
  assert.deepEqual(calendar, [result.brand]);

  await maybeBrandDeal(100, true);
  assert.equal(wireCount, 1, 'same milestone does not repeat');
  await maybeBrandDeal(200, true);
  assert.equal(delivered.length, 1, 'same generated brand does not duplicate invitation');

  result = { brand: '第二品牌', greeting: '' };
  await maybeBrandDeal(200, true);
  assert.equal(profile.brandDealsTaken.length, 1, 'missing body does not consume milestone');
  result.greeting = '合作邀请';
  failDelivery = true;
  await maybeBrandDeal(200, true);
  assert.equal(profile.brandDealsTaken.length, 1, 'failed delivery remains retryable');
  assert.equal(calendar.length, 1);
  failDelivery = false;
  await maybeBrandDeal(200, true);
  assert.equal(delivered.length, 2, 'retry succeeds');
  assert.equal(calendar.length, 2);
  assert.equal(profile.brandDealsTaken.length, 2);
  assert.ok(notices.some(([message]) => message.includes('未送达')));
  console.log('PASS commerce prompt roles and brand invitation delivery / dedupe / API gate / retry');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

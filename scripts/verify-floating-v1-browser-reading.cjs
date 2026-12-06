'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../src/前端悬浮球V1/modules/world/browser.ts'), 'utf8');
const tree = ts.createSourceFile('browser.ts', source, ts.ScriptTarget.Latest, true);
const definitions = [];
const functions = [];
for (const node of tree.statements) {
  if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)
      && node.expression.expression.getText(tree) === 'registerPromptTemplate') {
    const id = node.expression.arguments[0]?.properties.find(property => property.name?.getText(tree) === 'id')?.initializer?.text;
    if (['browser.summary', 'browser.ask'].includes(id)) definitions.push(node.getText(tree));
  }
  if (ts.isFunctionDeclaration(node) && ['genSummary', 'genAsk'].includes(node.name?.text)) functions.push(node.getText(tree));
}
assert.equal(definitions.length, 2);
assert.equal(functions.length, 2);
const templates = new Map();
const overrides = new Map();
const requests = [];
const page = { title: '新电池试验进展', site: '未来科技评论', page: '记者采访未来能源实验室。受访者称，初步测试尚未完成独立验证。', qa: [] };
const patches = [];
const world = '私域故事资料：未公开的约会和心理。';
const context = vm.createContext({
  registerPromptTemplate: template => templates.set(template.id, template),
  getPromptText: id => overrides.get(id) ?? templates.get(id).default,
  isFeatureOn: () => true, getPageObj: () => page, worldInfoBlock: () => world,
  thPrompt: async () => '这篇文章是谁发布的？', browserJailbreak: () => 'shared application boundary',
  chatGenerate: async args => { requests.push(args); return JSON.stringify(args.promptId === 'browser.summary' ? { summary: '摘要正文' } : { answer: '网页未注明作者。' }); },
  patchPageObj: (...args) => patches.push(args), parseLooseJson: JSON.parse,
  thToast() {}, render() {}, console,
});
const output = ts.transpileModule(`let _busy = false; const _inspector = { kind: 'page', refKind: 'news', refId: 'news-1' };\n${definitions.join('\n')}\n${functions.join('\n')}\nglobalThis.api = { genSummary, genAsk };`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;
vm.runInContext(output, context);

async function main() {
  await context.api.genSummary();
  const summary = requests.at(-1);
  assert.equal(summary.promptId, 'browser.summary');
  assert.ok(summary.system.includes('来源站点】未来科技评论'));
  assert.ok(summary.system.includes(page.page));
  assert.ok(!summary.system.includes(world), 'default summary omits private world material');
  assert.ok(!summary.system.includes('整个互联网后端'), 'reading action does not repeat generative backend instruction');
  assert.match(summary.system, /来源站点、文章作者、受访者和被引用机构分别归因/);
  assert.match(summary.system, /只有正文出现明确推广/);
  assert.match(summary.system, /不能因为谈技术、产品或引用机构就断言广告/);
  assert.match(summary.system, /不添加正文没有的新结论/);
  assert.equal(patches.at(-1)[3].summary, '摘要正文');

  await context.api.genAsk();
  const ask = requests.at(-1);
  assert.equal(ask.promptId, 'browser.ask');
  assert.ok(ask.system.includes('来源站点】未来科技评论'));
  assert.ok(ask.system.includes(page.page));
  assert.ok(ask.system.includes('这篇文章是谁发布的？'));
  assert.ok(!ask.system.includes(world));
  assert.ok(!ask.system.includes('整个互联网后端'));
  assert.match(ask.system, /不把引用者当成发布者/);
  assert.match(ask.system, /不能断言发布者与被引用机构是同一个或不是同一个/);
  assert.match(ask.system, /不能编造作者、来源、报价/);
  assert.match(ask.system, /这张网页没有提到/);
  assert.equal(patches.at(-1)[3].qa[0].a, '网页未注明作者。');

  page.site = '';
  page.source = '来源新闻站';
  await context.api.genAsk();
  assert.ok(requests.at(-1).system.includes('来源站点】来源新闻站'), 'news source reaches reading request');
  page.source = '';
  await context.api.genAsk();
  assert.ok(requests.at(-1).system.includes('来源站点】未提供'), 'unknown source stays explicit');
  page.site = '未来科技评论';
  assert.ok(templates.get('browser.ask').vars.some(variable => variable.key === 'site'));

  for (const id of ['browser.summary', 'browser.ask']) {
    assert.ok(templates.get(id).vars.some(variable => variable.key === 'worldBlock'), 'advanced world variable stays available');
    const custom = '我的自定义规则。{{worldBlock}}\n{{title}}\n{{site}}\n{{page}}';
    overrides.set(id, custom);
    await context.api[id === 'browser.summary' ? 'genSummary' : 'genAsk']();
    assert.ok(requests.at(-1).system.includes(world), 'custom material expansion stays supported');
    assert.ok(requests.at(-1).system.startsWith('我的自定义规则。'));
    assert.ok(requests.at(-1).system.includes('未来科技评论'), 'custom source variable expands');
    assert.equal(overrides.get(id), custom, 'stored custom prompt is untouched');
  }
  console.log('PASS browser reading prompts: source attribution, page-only evidence, promotion proof and custom compatibility');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

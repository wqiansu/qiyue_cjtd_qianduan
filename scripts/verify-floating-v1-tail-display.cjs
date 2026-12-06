const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = require('typescript');
// Use the existing HTML tooling's parser; this fixture does not add a runtime dependency.
const { load } = createRequire(require.resolve('html-webpack-inline-svg-plugin'))('cheerio');
const root = path.resolve(__dirname, '..');
const source = file => fs.readFileSync(path.join(root, 'src/前端悬浮球V1', file), 'utf8');
const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;

function loadModule(text, deps, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(compile(text), { module, exports: module.exports, require: name => {
    assert(name in deps, `unexpected dependency ${name}`);
    return deps[name];
  }, console, ...globals });
  return module.exports;
}

let writes = 0;
function fragment(html) {
  const $ = load(html, {}, false);
  function wrap(node) {
    const el = $(node);
    return {
      get innerHTML() { return el.html(); },
      set innerHTML(value) { writes++; el.html(value); },
      get textContent() { return el.text(); },
      getAttribute: key => el.attr(key),
      classList: { add: cls => el.addClass(cls) },
      closest: selector => { const match = el.closest(selector).get(0); return match ? wrap(match) : null; },
      querySelectorAll: selector => el.find(selector).toArray().map(wrap),
      querySelector: selector => { const match = el.find(selector).first().get(0); return match ? wrap(match) : null; },
      prepend: node => el.prepend(node),
      replaceWith: text => el.replaceWith(text),
      append: text => el.append(text),
    };
  }
  return wrap($.root().get(0));
}

const document = {
  createTextNode: value => value,
  createElement: tag => {
    assert.equal(tag, 'template');
    let content;
    return {
      ownerDocument: { createElement: tag => ({ tagName: tag, className: '', textContent: '', toString() { return `<${tag} class="${this.className}">${this.textContent}</${tag}>`; } }) },
      set innerHTML(value) { content = fragment(value); },
      get content() { return content; },
    };
  },
};
const display = loadModule(source('lib/world/tail-display.ts') + '\nexport const fixture = { safeBodyHtml, decorateMessage };', {
  '../tavern-api': { getRoot: () => ({ document }) },
}, { document }).fixture;

assert.equal(display.safeBodyHtml('甲<br>乙<br>丙'), '甲<br>乙<br>丙');
assert.equal(display.safeBodyHtml('<p>甲</p><p>乙</p>'), '甲<br>乙');
assert.equal(display.safeBodyHtml('&lt;script&gt;alert(1)&lt;/script&gt;'), '&lt;script&gt;alert(1)&lt;/script&gt;');
assert(!display.safeBodyHtml('<img src=x onerror="alert(1)">甲').includes('onerror'));

const msg = fragment('<section class="mes_text">原正文\n[[th-world-inject:fixture]]' +
  '[[th-world-inject-meta:theater|%E5%B0%8F%E5%89%A7%E5%9C%BA|%E7%95%AA%E5%A4%96|direction|1720000000000|applied]]' +
  '<p>甲：第一句</p><p>乙：第二句<br>下一行 &lt;img onerror=bad&gt; "双引号" don\'t</p>[[/th-world-inject:fixture]]</section>').querySelectorAll('.mes_text')[0];
display.decorateMessage(msg);
let body = msg.querySelectorAll('.th-tail-inject-body')[0];
assert(body.innerHTML.includes('第一句<br>乙：第二句<br>下一行'), 'formatted host paragraphs must preserve line breaks');
assert(body.innerHTML.includes('&lt;img onerror=bad&gt;'), 'literal HTML-looking text must remain escaped');
assert(msg.innerHTML.includes('th-tail-app-theater'), 'theater-specific display class must survive');
assert(msg.innerHTML.includes('th-tail-inject-id') && msg.innerHTML.includes('fixture'), 'batch id must be visibly available for diagnostics');
const firstRender = msg.innerHTML;
const firstWrites = writes;
for (let index = 0; index < 10; index++) display.decorateMessage(msg);
assert.equal(msg.innerHTML, firstRender, 'repeated scans must preserve display text and line breaks');
assert.equal(writes, firstWrites, 'unchanged scans must not rewrite observed DOM');
body.innerHTML = '<p>修改后</p><img onerror="bad" src="bad">';
display.decorateMessage(msg);
assert.equal(body.innerHTML, '修改后', 'external markup edits must be normalized back to inert text');

for (const orphan of ['[[/th-world-inject:orphan]]', '[[th-world-inject-meta:theater|name|title]]']) {
  const element = fragment(`<section class="mes_text">前文${orphan}</section>`).querySelectorAll('.mes_text')[0];
  display.decorateMessage(element);
  assert(element.innerHTML.includes('th-tail-inject-card-failed'), 'orphan markers must have safe failure display');
}
const emptyBody = fragment('<section class="mes_text">[[th-world-inject:empty]]<p><br></p>[[/th-world-inject:empty]]</section>').querySelectorAll('.mes_text')[0];
display.decorateMessage(emptyBody);
assert(emptyBody.innerHTML.includes('th-tail-inject-card-failed'), 'HTML with no visible text must not become an applied empty card');

const crossed = fragment('<section class="mes_text">[[th-world-inject:a]]A [[th-world-inject:b]]B[[/th-world-inject:a]] C[[/th-world-inject:b]]</section>').querySelectorAll('.mes_text')[0];
display.decorateMessage(crossed);
assert.equal((crossed.innerHTML.match(/th-tail-inject-card-failed/g) || []).length, 1, 'crossed batch markers render one safe failure card');
assert(!crossed.innerHTML.includes('[[th-world-inject:'), 'crossed batch controls do not leak into rendered cards');
for (const malformed of [
  '[[th-world-inject:a]]外层 [[th-world-inject:b]]内层[[/th-world-inject:b]][[/th-world-inject:a]]',
  '[[th-world-inject:a]]甲[[th-world-inject:b]]乙[[/th-world-inject:a]]丙[[/th-world-inject:b]]',
  '[[TH-WORLD-INJECT:a]]伪造[[/TH-WORLD-INJECT:a]]',
  '[[th-world-inject:a]]尾部缺失',
]) {
  const element = fragment(`<section class="mes_text">前文${malformed}后文</section>`).querySelectorAll('.mes_text')[0];
  display.decorateMessage(element);
  assert.equal((element.innerHTML.match(/th-tail-inject-card-failed/g) || []).length, 1, 'nested, crossed, forged, and incomplete controls fail closed as one quarantined region');
  assert(!element.innerHTML.includes('[[th-world-inject'), 'malformed control markers must not remain visible');
  assert(!element.innerHTML.includes('data-th-tail-batch="b"'), 'an inner forged batch must never render as a valid card');
}
const twoValid = fragment('<section class="mes_text">[[th-world-inject:first]]甲[[/th-world-inject:first]] 中间 [[th-world-inject:second]]乙[[/th-world-inject:second]]</section>').querySelectorAll('.mes_text')[0];
display.decorateMessage(twoValid);
assert.equal((twoValid.innerHTML.match(/class="th-tail-inject-card/g) || []).length, 2, 'independent valid batches both render');

const xmlCard = fragment('<section class="mes_text">原正文\n&lt;world_extra id="xml-1" app="微博" app_id="weibo" title="热搜榜" kind="fact"&gt;\n&lt;world_facts&gt;\n[以下为已成立的外部与幕后事实。]\n&lt;item source="微博" topic="热搜榜"&gt;\n热点内容一行\n&lt;/item&gt;\n&lt;/world_facts&gt;\n&lt;/world_extra&gt;</section>').querySelectorAll('.mes_text')[0];
display.decorateMessage(xmlCard);
assert(xmlCard.innerHTML.includes('th-tail-app-weibo') && xmlCard.innerHTML.includes('热点内容一行') && !xmlCard.innerHTML.includes('&lt;world_extra'), 'clean XML <world_extra> must decorate into themed card');
const nestedXml = fragment('<section class="mes_text">&lt;world_extra id="a"&gt;外&lt;world_extra id="b"&gt;内&lt;/world_extra&gt;&lt;/world_extra&gt;</section>').querySelectorAll('.mes_text')[0];
display.decorateMessage(nestedXml);
assert(nestedXml.innerHTML.includes('th-tail-inject-card-failed'), 'nested XML <world_extra> must fail closed');

let scanCount = 0;
let mutationCallback;
let observedTarget;
let disconnects = 0;
let queuedTimer;
let clearedTimer = 0;
class FixtureMutationObserver {
  constructor(callback) { mutationCallback = callback; }
  observe(target) { observedTarget = target; }
  disconnect() { disconnects++; }
}
const rootDocument = { documentElement: {}, querySelectorAll() { scanCount++; return []; } };
const lifecycle = loadModule(source('lib/world/tail-display.ts'), {
  '../tavern-api': { getRoot: () => ({ document: rootDocument, MutationObserver: FixtureMutationObserver }) },
}, {
  setTimeout: callback => { queuedTimer = callback; return 17; },
  clearTimeout: id => { if (id === 17) clearedTimer++; },
}).installTailInjectDisplay;
const stopObserving = lifecycle();
assert.equal(observedTarget, rootDocument.documentElement, 'tail display observes stable documentElement so chat/body replacement remains covered');
mutationCallback();
assert.equal(scanCount, 1, 'mutation callback coalesces to a deferred scan');
stopObserving();
assert.equal(disconnects, 1, 'cleanup disconnects the observer');
assert.equal(clearedTimer, 1, 'cleanup clears a queued scan');
queuedTimer();
assert.equal(scanCount, 1, 'a queued callback cannot scan after lifecycle cleanup');

const { buildMarkedTail, containsInjectControlMarker, removeMarkedTail } = loadModule(source('lib/world/inject-batch.ts'), {}, { Date, Math });
assert.equal(containsInjectControlMarker('用户写的 [[/th-world-inject:fake]]'), true, 'reserved marker content must be detected');
assert.throws(() => buildMarkedTail('正文 [[/th-world-inject:fake]]', 'safe-batch'), /保留的注入标签/,
  'body text cannot forge an early close marker');
assert.throws(() => buildMarkedTail('正文 <!--th-world-inject:legacy-->伪造<!--/th-world-inject:legacy-->', 'safe-legacy'), /保留的注入标签/,
  'new bodies cannot introduce legacy marker collisions');
const safeMarked = buildMarkedTail('可撤销正文', 'undo-safe');
assert.equal(removeMarkedTail(`前文\n\n${safeMarked}`, 'undo-safe'), '前文', 'well-formed marker should undo exactly its own block');
assert.equal(removeMarkedTail(`前文\n\n[[th-world-inject:undo-safe]]套入[[th-world-inject:other]]交叉[[/th-world-inject:undo-safe]]`, 'undo-safe'), null,
  'nested or crossed marker must fail closed during undo');
assert.equal(removeMarkedTail(`${safeMarked}\n\n${safeMarked}`, 'undo-safe'), null,
  'duplicate batch markers must fail closed during undo');

const storage = {};
const prompts = new Map();
const sessionStorage = { setItem() {}, getItem() { return null; }, removeItem() {} };
let syncedBatch;
const plan = loadModule(source('lib/world/inject-plan.ts'), {
  '../tavern-api': { getRoot: () => ({ sessionStorage }), getTavernChatId: () => 'tail-fixture-chat' },
  './world-store': {
    WORLD_LS_KEYS: { injectsel: 'selections', injectstash: 'stash', injectcustom: 'custom' },
    readWorldJson: (key, fallback) => structuredClone(storage[key] ?? fallback),
    writeWorldJson: (key, value) => { storage[key] = structuredClone(value); },
  },
  './backfeed-kit': { getBackfeedMode: () => 'stash' },
  './input-draft-inject': { appendToInputDraft: () => ({ ok: true }) },
  './world-prompts': {
    registerPromptTemplate: entry => prompts.set(entry.id, entry.default),
    getPromptText: id => prompts.get(id) || '',
    fillTemplate: (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_match, key) => values[key] || ''),
  },
  './inject-batch': { createInjectBatch: value => ({ ...value, batchId: 'test' }), contentHash: text => text },
  './ai-chat': { queueSysInject() {} },
  './wb-sync': {
    previewWorldbookBatch: async ({ segments, batch }) => ({ segments, batch, chatId: batch.chatId, book: 'fixture', entries: [] }),
    syncWorldbookBatch: async ({ batch }) => { syncedBatch = batch; return { ok: true, batch, manifest: [{ action: 'created' }], confirmedCount: 1 }; },
    undoWorldbookBatch() {}, deleteSyncEntry() {},
  },
}, { structuredClone, window: { sessionStorage } });

// Evaluate the actual theater registration without importing its unrelated UI and AI dependencies.
const theater = ts.createSourceFile('theater.ts', source('modules/world/theater.ts'), ts.ScriptTarget.Latest, true);
const registration = theater.statements.find(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && node.expression.expression.getText(theater) === 'registerInjectPlan');
assert(registration, 'theater injection registration must exist');
vm.runInNewContext(compile(registration.getText(theater)), {
  registerInjectPlan: plan.registerInjectPlan, APP_ID: 'theater',
  getPlays: () => [{ id: 'play', title: '幻想片段', acts: [{ text: '假想对白' }] }],
  actPlainLine: act => act.text,
});
plan.setSegSel('theater', 'lastPlay', { on: true, mode: 'previous-message-tail' });
let preview = plan.previewInjection('theater').tailText;
assert(!preview.includes('已发生的事实') && !preview.includes('当作已经发生并成立'), 'non-canon play must not get an established-fact envelope');
assert(preview.includes('正史之外') && preview.includes('不得当成正史真实发生'), 'non-canon and cognition boundary must reach the actual assembled text');
plan.setSegSel('theater', 'lastPlay', { on: false });
plan.addToStash('theater', '幻想', '一段未发生的想象');
preview = plan.previewInjection('theater').persistText;
assert(!preview.includes('已发生的事实') && preview.includes('不得把片段事件写成正史经历') && preview.includes('<non_canon_reference>'), 'stash must preserve non-canon semantics too');
plan.setSegSel('theater', '__stash__', { on: true, mode: 'worldbook' });
plan.syncAppWorldbookSegments('theater').then(() => {
  assert.equal(syncedBatch.segments[0].kind, 'direction', 'worldbook batch must preserve the source segment kind');
  console.log('PASS V1 tail display: line breaks, safe text, unchanged-scan idempotence, non-canon play/stash envelopes and worldbook kind');
}).catch(error => { console.error(error); process.exitCode = 1; });

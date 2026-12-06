const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/lib/world/scroll-anchor.ts'), 'utf8');
const required = [
  ['stable record selectors', /data-record-id.*data-item-id.*data-key/],
  ['bottom preservation', /nearBottom[\s\S]*scrollHeight - el\.clientHeight/],
  ['relative fallback diagnostic', /relative-scroll-fallback/],
  ['mutation observation', /new MutationObserver/],
  ['scroll capture', /addEventListener\('scroll', onScroll, true\)/],
];
const failed = required.filter(([, pattern]) => !pattern.test(source));
if (failed.length) {
  console.error(`scroll anchor contract failed: ${failed.map(([name]) => name).join(', ')}`);
  process.exit(1);
}
const assert = require('node:assert/strict');
const vm = require('node:vm');
const ts = require('typescript');
const moduleScope = { exports: {} };
vm.runInNewContext(ts.transpileModule(source + '\nexport const fixture = { capture, restore, keyOf };', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { module: moduleScope, exports: moduleScope.exports, require: () => ({ recordStaleDiagnostic() {} }) });
const { capture, restore, keyOf } = moduleScope.exports.fixture;
let shift = 0;
const scroller = {
  scrollTop: 250, scrollHeight: 1000, clientHeight: 200,
  getBoundingClientRect: () => ({ top: 10, bottom: 210 }),
};
const records = [0, 100, 200, 300, 400].map((y, index) => ({
  getAttribute: attribute => attribute === 'data-wx-open' ? `contact-${index}` : null,
  getBoundingClientRect: () => ({ top: 10 + y + shift - scroller.scrollTop, bottom: 110 + y + shift - scroller.scrollTop, height: 100 }),
}));
// A fixed wrapper id must not outrank the visible app record beneath it.
const wrapper = { getAttribute: attribute => attribute === 'id' ? 'list-wrapper' : null, getBoundingClientRect: () => ({ top: 10, bottom: 210, height: 200 }) };
scroller.querySelectorAll = () => [wrapper, ...records];
const snapshot = capture(scroller);
assert.equal(snapshot.recordId, 'contact-2', 'capture must choose the visible row rather than the first offscreen row or a wrapper');
assert.equal(snapshot.recordAttribute, 'data-wx-open', 'app-specific record attributes must survive restore');
shift = 100; scroller.scrollHeight += 100;
restore(scroller, snapshot);
assert.equal(scroller.scrollTop, 350, 'inserting content above must preserve the visible record offset');
const bottom = { ...snapshot, nearBottom: true };
restore(scroller, bottom);
assert.equal(scroller.scrollTop, scroller.scrollHeight - scroller.clientHeight, 'near-bottom readers must follow the new bottom');
assert.equal(typeof keyOf({ dataset: {}, id: '', classList: ['list'], className: 'list', parentElement: { children: [], classList: ['host'] } }), 'string', 'host-realm nodes must not depend on iframe instanceof');
console.log('scroll anchor contract: ok (5 checks)');

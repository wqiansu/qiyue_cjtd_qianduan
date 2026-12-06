const fs = require('node:fs');
const path = require('node:path');

const store = fs.readFileSync(path.resolve(__dirname, '../src/前端悬浮球V1/lib/world/wkb-store.ts'), 'utf8');
const ui = fs.readFileSync(path.resolve(__dirname, '../src/前端悬浮球V1/modules/world/wkb.ts'), 'utf8');
const assert = (value, message) => { if (!value) throw new Error(message); };

assert(store.includes('cur.endsWith(joiner + t)'), 'delivery must detect an identical trailing block');
assert(store.includes("return { ok: true, chars: 0, appended: '' }"), 'duplicate delivery must be a no-op receipt');
assert(ui.includes('if (r.appended) _lastAppended = r.appended;'), 'duplicate delivery must preserve the undo receipt');
assert(ui.includes('内容已在输入框中，未重复追加'), 'duplicate delivery must expose an explicit user-facing result');
console.log('PASS V1 workbench input delivery idempotency contract');

// Execute the actual handler with no selected product: stash controls live on
// the list view too and must not silently fall through the detail-only guard.
const ts = require('typescript');
const vm = require('node:vm');
const ast = ts.createSourceFile('wkb.ts', ui, ts.ScriptTarget.Latest, true);
const handler = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'onOutClick');
const code = ts.transpileModule(handler.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const calls = [];
const context = {
  curProduct: () => null, render: () => calls.push('render'),
  getStash: () => [{ body: 'one' }, { body: 'two' }],
  doDeliver: text => calls.push(['deliver', text]),
  clearStash: app => calls.push(['clear', app]),
  removeStashItem: (app, id) => calls.push(['remove', app, id]),
};
vm.createContext(context);
vm.runInContext(code, context);
const target = selector => ({ closest: query => query === selector ? { getAttribute: () => 'temporary-item' } : null });
(async () => {
  await context.onOutClick(target('[data-wkb-stash-del]'));
  await context.onOutClick(target('[data-wkb-stash-clear]'));
  await context.onOutClick(target('[data-wkb-stash-deliver]'));
  require('node:assert/strict').deepEqual(calls, [['remove', 'wkb', 'temporary-item'], 'render', ['clear', 'wkb'], 'render', ['deliver', 'one\n\ntwo']]);
  console.log('PASS V1 workbench stash controls without selected product');
})().catch(error => { console.error(error); process.exitCode = 1; });

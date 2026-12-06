'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const filename = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib', 'runtime-scope.ts');
const source = fs.readFileSync(filename, 'utf8');
const aiChatSource = fs.readFileSync(path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib', 'world', 'ai-chat.ts'), 'utf8');
assert.match(aiChatSource, /generation_id:\s*request\.requestId/, 'world requests must carry a generation id');
assert.match(aiChatSource, /stopGenerationById/, 'request scope must stop the provider generation on cleanup');
assert.match(aiChatSource, /GENERATION_TIMEOUT_MS/, 'world requests must have a provider timeout');
assert.match(aiChatSource, /AI 生成超时/, 'provider timeout must retain a user-visible failure reason');
const output = ts.transpileModule(source, {
  fileName: filename,
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const listeners = new Map();
const target = {
  addEventListener(type, listener) { listeners.set(type, listener); },
  removeEventListener(type, listener) { if (listeners.get(type) === listener) listeners.delete(type); },
};
const window = {
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  requestAnimationFrame: cb => setTimeout(() => cb(Date.now()), 0),
  cancelAnimationFrame: clearTimeout,
};
const runtimeModule = { exports: {} };
vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, { console, window, globalThis: window, setTimeout, clearTimeout, setInterval, clearInterval }, { filename })(runtimeModule.exports, require, runtimeModule);
const { RuntimeScope, RuntimeCoordinator, createRequestEpoch, commitIfCurrent, getStaleDiagnostics } = runtimeModule.exports;

const root = new RuntimeScope('root');
let called = 0;
root.listen(target, 'change', () => { called += 1; });
assert.equal(listeners.size, 1);
root.dispose();
root.dispose();
assert.equal(listeners.size, 0, 'dispose must be idempotent and remove listeners');

const coordinator = new RuntimeCoordinator();
const first = coordinator.beginRequest('wechat', 'chat-a').epoch;
const second = coordinator.beginRequest('wechat', 'chat-a').epoch;
assert.equal(coordinator.isCurrent(first), true, 'overlapping requests in one live view remain independently committable');
assert.equal(coordinator.isCurrent(second), true);
let committed = false;
assert.equal(coordinator.commitIfCurrent(first, () => { committed = true; return true; }), true);
assert.equal(committed, true, 'the first overlapping request may commit before a lifecycle transition');
assert.equal(coordinator.commitIfCurrent(second, () => { committed = true; return true; }), true);
assert.equal(committed, true);

const epoch = createRequestEpoch('chat-b', 'forum', 'view', 3);
assert.equal(commitIfCurrent(epoch, null, () => 1), undefined);
assert.ok(getStaleDiagnostics().some(item => item.requestId === epoch.requestId));

coordinator.closeWorld();
assert.equal(coordinator.isCurrent(second), false, 'closing world invalidates request');
coordinator.dispose();
coordinator.dispose();

const views = new RuntimeCoordinator();
views.syncView('wechat', 'chat-a', 'contact-a');
const inView = views.beginRequest('wechat', 'chat-a');
let stopped = false;
inView.scope.addCleanup(() => { stopped = true; });
views.syncView('wechat', 'chat-a', 'contact-a');
assert.equal(views.isCurrent(inView.epoch), true, 'busy/data rerenders in one view must preserve its request');
views.syncView('wechat', 'chat-a', 'contact-b');
assert.equal(views.isCurrent(inView.epoch), false, 'switching records in the same app must invalidate old requests');
assert.equal(stopped, true, 'view navigation must dispose request scope and its cancellation hook');
views.syncView('diary', 'chat-a', 'today');
assert.equal(views.captureView().appId, 'diary', 'cross-app entry must take ownership even without a desktop registry click');
views.dispose();

const modalViews = new RuntimeCoordinator();
modalViews.openApp('theater', 'chat-a');
modalViews.openModal('theater');
modalViews.syncView('theater', 'chat-a', 'library');
modalViews.syncView('theater', 'chat-a', 'detail');
let modalRequestStopped = false;
const modalRequest = modalViews.beginRequest('theater', 'chat-a');
modalRequest.scope.addCleanup(() => { modalRequestStopped = true; });
modalViews.closeModal();
assert.equal(modalRequestStopped, true, 'closing a modal after local navigation must still abort its request');
assert.equal(modalViews.isCurrent(modalRequest.epoch), false);
modalViews.openModal('diary');
modalViews.syncView('diary', 'chat-a', 'today');
let crossAppStopped = false;
const crossAppRequest = modalViews.beginRequest('diary', 'chat-a');
crossAppRequest.scope.addCleanup(() => { crossAppStopped = true; });
modalViews.closeModal();
assert.equal(crossAppStopped, true, 'direct cross-app entry must retain a closeable modal request scope');
modalViews.dispose();

// Execute every app's real render entry without a mounted view. A late finally
// may reset its local busy state, but must never reopen a view the user left.
for (const app of ['wechat', 'evolution', 'theater', 'forum', 'tangxin', 'call', 'bili', 'taobao', 'red', 'meituan', 'cal', 'fanfan', 'diary', 'browser', 'xmly', 'memory-center', 'wkb', 'settings-app']) {
  const appSource = fs.readFileSync(path.resolve(__dirname, '..', 'src/前端悬浮球V1/modules/world', `${app}.ts`), 'utf8');
  const parsed = ts.createSourceFile(`${app}.ts`, appSource, ts.ScriptTarget.Latest, true);
  const render = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'render');
  assert.ok(render, `${app} render entry exists`);
  assert.match(render.getText(parsed), /syncWorldAppView\(/, `${app} must bind its local view to the common lifecycle`);
  const scope = { rootEl: () => null, openApp: () => { throw Error(`${app} reopened after leaving`); } };
  vm.createContext(scope);
  vm.runInContext(ts.transpileModule(render.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope);
  scope.render();
}
console.log('runtime scope contract: ok');

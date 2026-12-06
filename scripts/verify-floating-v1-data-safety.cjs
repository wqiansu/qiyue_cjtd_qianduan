'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const filename = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib', 'world', 'data-safety.ts');
const source = fs.readFileSync(filename, 'utf8');
const settingsSource = fs.readFileSync(path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'modules', 'world', 'settings-app.ts'), 'utf8');
assert.match(settingsSource, /typeof raw !== 'string'/, 'world import must reject structured values');
assert.match(settingsSource, /restoreWorldRaw\(item\.key, item\.raw\)/, 'world import must use readback-aware storage path');
const output = ts.transpileModule(source, {
  fileName: filename,
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const localStorage = new Map();
const runtimeModule = { exports: {} };
const window = {};
vm.runInNewContext(`(function(exports, require, module) { ${output}\n})`, {
  console, window, globalThis: window, localStorage: {
    getItem: key => localStorage.has(key) ? localStorage.get(key) : null,
    setItem: (key, value) => localStorage.set(key, String(value)),
    removeItem: key => localStorage.delete(key),
    get length() { return localStorage.size; },
    key: index => [...localStorage.keys()][index] ?? null,
  },
}, { filename })(runtimeModule.exports, require, runtimeModule);

const api = runtimeModule.exports;
api.clearDataSafetyDiagnostics();
assert.equal(api.validateImageFile({ type: 'image/png', size: 1 }).accepted, true);
assert.equal(api.validateImageFile({ type: 'application/javascript', size: 1 }).accepted, false);
assert.equal(api.validateImageFile({ type: 'image/png', size: api.IMAGE_WARN_BYTES + 1 }).accepted, true);
assert.ok(api.getDataSafetyDiagnostics().some(x => x.code === 'mime-not-allowed'));
assert.ok(api.getDataSafetyDiagnostics().some(x => x.code === 'size-warning'));

const valid = `data:image/png;base64,${Buffer.from('png').toString('base64')}`;
const validInfo = api.inspectImageDataUrl(valid);
assert.equal(validInfo.mime, 'image/png');
assert.equal(validInfo.bytes, 3);
assert.equal(api.validateImageDataUrl('data:image/png;base64,%%%'), null);
assert.ok(api.getDataSafetyDiagnostics().some(x => x.code === 'invalid-data-url'));

localStorage.set('_th_world_wechat_v1', JSON.stringify({ contacts: [{ avatar: valid }], malformed: { cover: 'data:image/png;base64,%%%'} }));
const audit = api.auditStoredImages(['_th_world_wechat_v1']);
assert.equal(audit.count, 1);
assert.equal(audit.dataUrlCount, 1);
assert.equal(audit.totalBytes, 3);
assert.ok(api.getDataSafetyDiagnostics().some(x => x.code === 'invalid-data-url'));

for (let i = 0; i < 250; i++) api.validateImageFile({ type: 'image/bmp', size: 1 });
assert.ok(api.getDataSafetyDiagnostics().length <= 200, 'diagnostics must stay bounded');
console.log('data safety contract: ok');

const storeFile = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib', 'world', 'world-store.ts');
const storeAst = ts.createSourceFile(storeFile, fs.readFileSync(storeFile, 'utf8'), ts.ScriptTarget.Latest, true);
const restore = storeAst.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'restoreWorldRaw');
const restoreScope = {
  localStorage: { getItem: () => 'original', setItem: () => { throw Error('quota'); }, removeItem: () => { throw Error('quota'); } },
  _rwPending: new Map([['key', { val: 'unsaved' }]]),
  _rwJsonMemo: new Map([['key', {}]]),
  _rwWriteFailures: new Set(['key']),
  WORLD_LS_KEYS: { config: 'config' }, _configCache: {}, _configRaw: 'original',
};
vm.createContext(restoreScope);
vm.runInContext(ts.transpileModule(restore.getText(storeAst).replace(/^export /, ''), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, restoreScope);
assert.equal(restoreScope.restoreWorldRaw('key', 'original'), true, 'quota failures must not prevent restoring an already unchanged value');
assert.equal(restoreScope._rwPending.has('key'), false, 'successful rollback clears unsaved draft state');
restoreScope._rwPending.set('key', { val: 'keep me' });
assert.equal(restoreScope.restoreWorldRaw('key', 'different'), false);
assert.equal(restoreScope._rwPending.has('key'), true, 'failed rollback retains the pending recovery value');
console.log('data rollback under storage quota: ok');

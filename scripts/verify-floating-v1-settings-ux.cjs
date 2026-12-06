const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const files = {
  settings: path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'settings-app.ts'),
  appSettings: path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'world-app-settings.ts'),
  prompts: path.join(root, 'src', '前端悬浮球V1', 'modules', 'prompt-settings.ts'),
};

const checks = [
  ['settings API dirty fingerprint', files.settings, 'function apiFormDirty()'],
  ['settings API discard confirmation', files.settings, 'function confirmApiDiscard(next: () => void)'],
  ['settings navigation guard covers all drafts', files.settings, 'confirmSettingsDiscard(() => { _cat = nextCat'],
  ['settings custom quality draft dirty guard', files.settings, 'function qualityCustomFormDirty()'],
  ['settings custom quality back guard', files.settings, "confirmSettingsDiscard(() => { _qualityCustomEdit = null; render(); })"],
  ['contact draft default baseline', files.settings, 'draft.appearance !== DEFAULT_APPEARANCE'],
  ['contact draft optional fields normalized', files.settings, 'if (key === \'isUser\' || key === \'archived\') return !!v'],
  ['contact appearance baseline normalized', files.settings, "const stored = k === 'appearance' && !(existing as any)[k] ? DEFAULT_APPEARANCE"],
  ['app prompt accessible label', files.appSettings, 'aria-describedby="th-wapp-pe-help-'],
  ['app prompt live status', files.appSettings, 'data-wapp-pe-status aria-live="polite"'],
  ['app prompt back guard', files.appSettings, '未保存修改，返回后会丢失草稿'],
  ['app prompt reset guard', files.appSettings, '未保存修改，恢复默认会丢失草稿'],
  ['app prompt uses glass discard dialog', files.appSettings, 'void thConfirm({'],
  ['app prompt shared guard documents native confirm removal', files.appSettings, "browser's blocking `window.confirm`"],
  ['app prompt rejects empty override', files.appSettings, '提示词正文不能为空；如需停用本动作，请关闭任务段开关。'],
  ['global prompt editor dirty fingerprint', files.prompts, 'const editorFingerprint = (): string'],
  ['global prompt editor escape guard', files.prompts, 'const guardKey = (event: KeyboardEvent)'],
  ['global prompt editor uses ui-kit discard modal', files.prompts, "confirmDanger('关闭未保存提示词'"],
  ['global style editor dirty guard', files.prompts, 'const styleDirty = ()'],
  ['global style editor uses ui-kit discard modal', files.prompts, "confirmDanger('关闭未保存文风'"],
  ['legacy prompt delete requires confirmation', files.prompts, "confirmDanger('删除自定义提示词'"],
  ['builtin prompt reset requires confirmation', files.prompts, "confirmDanger('恢复内置提示词'"],
  ['builtin style reset requires confirmation', files.prompts, "confirmDanger('恢复内置文风'"],
];

const customPromptGuards = [
  ['bili', '.th-bili-prompt-text'],
  ['browser', '.thw-brw-prompt-text'],
  ['cal', '.thw-cal-prompt-text'],
  ['diary', '.thw-diary-prompt-text'],
  ['fanfan', '.thw-fan-pe-text'],
  ['meituan', '.thw-mt-prompt-text'],
  ['red', '.thw-red-prompt-text'],
  ['taobao', '.thw-tb-prompt-text'],
  ['wkb', '.thw-wkb-pe-text'],
  ['xmly', '.thw-xmly-pe-text'],
];
for (const [appId, selector] of customPromptGuards) {
  const file = path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', `${appId}.ts`);
  checks.push([`${appId} custom prompt discard guard`, file, `confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '${selector}')`]);
}
checks.push(
  ['fanfan prompt navigation guard', path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'fanfan.ts'), "confirmPromptDraftDiscard(rootEl(), _promptEditId, '.thw-fan-pe-text')"],
  ['xmly prompt navigation guard', path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'xmly.ts'), "confirmPromptDraftDiscard(rootEl(), _promptEditId, '.thw-xmly-pe-text')"],
  ['wkb prompt navigation guard', path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'wkb.ts'), "confirmPromptDraftDiscard(rootEl(), _promptEditId, '.thw-wkb-pe-text')"],
  ['tangxin prompt reset guard', path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'tangxin.ts'), "confirmPromptDraftDiscard(rootEl(), id, '.thw-my-prompt-text')"],
  ['wechat prompt reset guard', path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'wechat.ts'), "confirmPromptDraftDiscard(rootEl(), id, '.th-wx-prompt-text')"],
  ['memory prompt reset guard', path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', 'memory-center.ts'), "confirmPromptDraftDiscard(peBox, pid, '.th-amem-pe-text')"],
);
const promptSaveGuards = [
  'bili.ts', 'browser.ts', 'fanfan.ts', 'meituan.ts', 'red.ts', 'taobao.ts', 'tangxin.ts',
  'wechat.ts', 'wkb.ts', 'xmly.ts',
];
for (const appId of promptSaveGuards) {
  checks.push([
    `${appId} empty prompt save guard`,
    path.join(root, 'src', '前端悬浮球V1', 'modules', 'world', appId),
    '提示词不能为空',
  ]);
}

let failed = 0;
for (const [name, file, needle] of checks) {
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(needle)) {
    console.error(`FAIL ${name}: ${needle}`);
    failed++;
  }
}

if (failed) process.exit(1);
const assert = require('node:assert/strict');
const ts = require('typescript');
const vm = require('node:vm');
const settingsSource = fs.readFileSync(files.settings, 'utf8');
const parsed = ts.createSourceFile('settings.ts', settingsSource, ts.ScriptTarget.Latest, true);
const dirtyFunction = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'apiFormDirty');
assert(dirtyFunction, 'must execute the actual API dirty-state function');
const scope = { _cat: 'api', _apiSel: 'default', rootEl: () => ({}), getWorldApiPreset: () => scope.stored, readApiForm: () => scope.form };
vm.createContext(scope);
vm.runInContext(ts.transpileModule(dirtyFunction.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, scope);
scope.stored = { model: 'test-model', name: 'default', temperature: 0.6, key: 'test-only-key', importedMetadata: 'preserved' };
scope.form = { name: 'default', key: 'test-only-key', temperature: 0.6, model: 'test-model' };
assert.equal(scope.apiFormDirty(), false, 'same values in different property order must not prompt discard');
scope.form.model = 'changed-model';
assert.equal(scope.apiFormDirty(), true, 'actual form edits must still be protected');
scope._cat = 'data';
assert.equal(scope.apiFormDirty(), false, 'a different settings category must not be compared to API form');
console.log(`settings UX contract passed (${checks.length} checks)`);

const appSettingsSource = ts.createSourceFile('world-app-settings.ts', fs.readFileSync(files.appSettings, 'utf8'), ts.ScriptTarget.Latest, true);
const discardFunction = appSettingsSource.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'confirmPromptDraftDiscard');
assert(discardFunction, 'must execute the shared custom prompt discard guard');
const discardScope = {
  thConfirm: () => Promise.resolve(discardScope.confirmResult),
  getPromptText: () => 'saved prompt',
  confirmResult: false,
  textarea: { value: 'saved prompt' },
  root: { querySelector: () => discardScope.textarea },
};
vm.createContext(discardScope);
vm.runInContext(ts.transpileModule(discardFunction.getText(appSettingsSource).replace(/^export /, ''), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, discardScope);
assert.equal(discardScope.confirmPromptDraftDiscard(discardScope.root, 'prompt.id', '.prompt'), true, 'unchanged prompt may leave without confirmation');
discardScope.textarea.value = 'edited prompt';
assert.equal(discardScope.confirmPromptDraftDiscard(discardScope.root, 'prompt.id', '.prompt'), false, 'cancelled discard must keep editor open');
setImmediate(() => {
  discardScope.confirmResult = true;
  assert.equal(discardScope.confirmPromptDraftDiscard(discardScope.root, 'prompt.id', '.prompt'), false, 'a second dialog remains safe before confirmation resolves');
  setImmediate(() => {
    assert.equal(discardScope.confirmPromptDraftDiscard(discardScope.root, 'prompt.id', '.prompt'), true, 'confirmed discard is accepted on the next click');
  });
});

const appSource = ts.createSourceFile('app-settings.ts', fs.readFileSync(files.appSettings, 'utf8'), ts.ScriptTarget.Latest, true);
const rewriteNames = new Set(['findAiPromptSourceEditor', 'aiPromptEditorVersion', 'bindAiPromptEditor']);
const rewriteStatements = appSource.statements.filter(node =>
  (ts.isFunctionDeclaration(node) && rewriteNames.has(node.name?.text || '')) ||
  (ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration =>
    ts.isIdentifier(declaration.name) && ['_aiPromptEditorVersions', '_aiPromptEditorVersionListeners'].includes(declaration.name.text),
  )),
);
assert.equal(rewriteStatements.length, 5, 'must execute the maintained rewrite handler and its source-editor guards');
const rewriteCode = ts.transpileModule(rewriteStatements.map(node => node.getText(appSource).replace(/^export /, '')).join('\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
function rewriteFixture() {
  const state = { chatId: 'a', text: 'Keep {{name}}', categoryId: 'fixture', calls: 0, applies: 0, sourceEditor: null };
  const button = { disabled: false };
  const status = { textContent: '', isConnected: true };
  const sourceEditor = () => ({
    isConnected: true,
    value: 'Keep {{name}}',
    classList: { contains: () => false },
    addEventListener(type, listener) { if (type === 'input') this.inputListener = listener; },
  });
  state.sourceEditor = sourceEditor();
  const parent = { parentElement: null, querySelectorAll: selector => selector === 'textarea' ? [state.sourceEditor] : [] };
  const box = { isConnected: true, parentElement: parent, contains: node => node === box,
    getAttribute: name => name === 'data-aipe-id' ? state.categoryId : '',
    querySelector: selector => selector === '[data-aipe-gen]' ? button : selector === '[data-aipe-status]' ? status : { value: 'Improve wording' } };
  const context = {
    getTavernChatId: () => state.chatId,
    getPromptTemplate: () => ({ name: 'Fixture', vars: [{ key: 'name' }] }),
    toast() {},
    chatGenerate: args => { state.calls++; state.args = args; return new Promise(resolve => { state.resolve = resolve; }); },
  };
  vm.createContext(context);
  vm.runInContext(rewriteCode, context);
  const click = () => context.bindAiPromptEditor({ target: { closest: selector => selector === '[data-aipe-id]' ? box : button } },
    () => state.text, text => { state.text = text; state.applies++; });
  return { state, box, status, button, click, sourceEditor };
}

(async () => {
  for (const change of ['none', 'text', 'chat', 'detached', 'replaced-editor', 'category', 'edited-and-restored']) {
    const fixture = rewriteFixture();
    fixture.click();
    fixture.click();
    assert.equal(fixture.state.calls, 1, 'busy rewrite cannot be submitted twice');
    assert.throws(() => fixture.state.args.validateData('lost variable'), /占位符不一致/);
    assert.throws(() => fixture.state.args.validateData('Keep {{name}} plus {{new}}'), /占位符不一致/);
    assert.equal(fixture.state.args.validateData('Better {{name}}'), 'Better {{name}}');
    if (change === 'text') fixture.state.text = 'User has edited {{name}}';
    if (change === 'chat') fixture.state.chatId = 'b';
    if (change === 'detached') fixture.box.isConnected = false;
    if (change === 'replaced-editor') fixture.state.sourceEditor = fixture.sourceEditor();
    if (change === 'category') fixture.state.categoryId = 'another-category';
    if (change === 'edited-and-restored') {
      fixture.state.text = 'Temporary edit {{name}}';
      fixture.state.sourceEditor.value = fixture.state.text;
      fixture.state.sourceEditor.inputListener();
      fixture.state.text = 'Keep {{name}}';
      fixture.state.sourceEditor.value = fixture.state.text;
      fixture.state.sourceEditor.inputListener();
    }
    fixture.state.resolve('Better {{name}}');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(fixture.state.applies, change === 'none' ? 1 : 0, `${change} source guard`);
    assert.equal(fixture.button.disabled, false);
  }
  const unknown = rewriteFixture();
  unknown.state.chatId = '';
  unknown.click();
  assert.equal(unknown.state.calls, 0, 'unknown chat cannot start a rewrite');
  console.log('PASS maintained AI rewrite identity/source-version/disconnected-page/replaced-editor/category-change/duplicate/placeholder guards');
})().catch(error => { console.error(error); process.exitCode = 1; });

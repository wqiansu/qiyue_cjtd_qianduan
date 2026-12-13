'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const v1 = path.join(root, 'src', '前端悬浮球V1');

function read(rel) {
  return fs.readFileSync(path.join(v1, rel), 'utf8');
}
function compile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
}
function loadModule(rel, globals = {}, deps = {}) {
  const mod = { exports: {} };
  vm.runInNewContext(compile(read(rel)), {
    module: mod,
    exports: mod.exports,
    console,
    ...globals,
    require: id => {
      if (id in deps) return deps[id];
      throw new Error(`Unexpected require(${id}) in ${rel}`);
    },
  });
  return mod.exports;
}

// 1. Behavioral: json-envelope stripThinkTags drops unclosed <think> body instead of leaking CoT
const envelope = loadModule('lib/json-envelope.ts', {}, { './tavern-api': {} });
assert.equal(envelope.stripThinkTags('<think>未闭合的内部思维链草稿'), '', 'unclosed <think> with empty prefix must return empty string');
assert.equal(envelope.stripThinkTags('<think_nya>internal draft without close'), '', 'unclosed <think_nya> must return empty string');
assert.equal(envelope.stripThinkTags('真实正文\n<think>尾部被截断草稿'), '真实正文', 'unclosed <think> after prose keeps prose prefix');
assert.equal(envelope.stripThinkTags('<think>ok</think>{"a":1}'), '{"a":1}', 'closed <think> stripped cleanly');

// 2. Behavioral: world-state-store getSharedGlobalWbKeys uses wbEntryKey (␟) parseable by worldbook.parseWbEntryKey
const wb = loadModule('lib/world/worldbook.ts', {}, { '../tavern-api': {}, './world-store': {} });
const wsStore = loadModule('lib/world/world-state-store.ts', {}, {
  './world-store': {
    WORLD_LS_KEYS: { wstate: '_th_world_wstate_v1', wstateCfg: '_th_world_wstate_cfg_v1' },
    readWorldJson: (k, fb) => {
      if (k === '_th_world_wstate_config_v1') return { globalWbKeys: [wb.wbEntryKey('书A', '条目1')] };
      if (k === '_th_world_evo_config_v1') return { globalWbRefs: [{ book: '书B', name: '条目2' }] };
      return fb;
    },
    readWorldRaw: () => null,
    writeWorldJson: () => true,
    hasPendingWorldWrite: () => false,
    readChatFloorMark: (_k, fb = 0) => fb,
    writeChatFloorMark: () => {},
  },
});
const sharedKeys = wsStore.getSharedGlobalWbKeys();
assert.equal(sharedKeys.length, 2);
const parsedB = wb.parseWbEntryKey(sharedKeys[1]);
assert.equal(parsedB.book, '书B', 'globalWbRefs book must parse cleanly via wbEntryKey');
assert.equal(parsedB.entry, '条目2', 'globalWbRefs entry must parse cleanly via wbEntryKey');

// 3. Behavioral: tail-display.ts handles &amp;/&#39; attrs, escaped <item>, strips meta guides, and protects story lines
const tailSrc = read('lib/world/tail-display.ts');
const tailTree = ts.createSourceFile('tail-display.ts', tailSrc, ts.ScriptTarget.Latest, true);
const tailFns = tailTree.statements
  .filter(n => ts.isFunctionDeclaration(n) || ts.isVariableStatement(n))
  .map(n => n.getText(tailTree))
  .filter(t => !t.startsWith('export function installTailInjectDisplay'))
  .join('\n');
const tailCtx = {
  document: {
    createElement: () => ({
      _html: '',
      set innerHTML(v) { this._html = String(v); },
      get innerHTML() { return this._html; },
      content: {
        querySelectorAll: () => [],
        get textContent() { return ''; },
      },
    }),
  },
};
// Override safeBodyHtml in isolated VM test so we can verify prettifyXmlDisplayText & decorateXmlExtras cleanly
const tailSandbox = {
  ...tailCtx,
  getRoot: () => ({}),
};
vm.createContext(tailSandbox);
vm.runInContext(compile(tailFns.replace(/function safeBodyHtml\(raw: string\): string \{[\s\S]*?\n\}/, 'function safeBodyHtml(raw) { return String(raw || "").trim().replace(/\\r?\\n/g, "<br>"); }')), tailSandbox);

const escapedWithEntities = '&lt;world_extra id="b_1" app="A &amp; B" title="Tom&#39;s Note" kind="fact"&gt;&lt;item source="A &amp; B" topic="线索"&gt;\n地点事实资料。\n仅在剧情触及时自然呼应，不逐条复述。\n真正内容在此\n&lt;/item&gt;&lt;/world_extra&gt;';
const decorated = tailSandbox.decorateXmlExtras(escapedWithEntities);
assert.ok(decorated && !decorated.includes('th-tail-inject-card-failed'), 'entities like &amp; and &#39; must not trigger red error card');
assert.ok(!decorated.includes('&lt;item'), 'escaped <item> with &quot; attrs must be unwrapped');
assert.ok(!decorated.includes('仅在剧情触及时自然呼应'), 'internal KIND_GUIDE boilerplate must be stripped from display card');
assert.ok(!decorated.includes('地点事实资料。'), 'internal seg.what boilerplate must be stripped from display card');
assert.ok(decorated.includes('真正内容在此'), 'real body text must remain intact');

// Verify decorateMessage orders decorateXmlExtras BEFORE decorateFromChatSource
const xmlIdx = tailSrc.indexOf('const replacedXml = decorateXmlExtras(html);');
const srcIdx = tailSrc.indexOf('if (decorateFromChatSource(el)) {', xmlIdx);
assert.ok(xmlIdx > 0 && srcIdx > xmlIdx, 'decorateXmlExtras must run before decorateFromChatSource to avoid duplicate cards');
assert.match(tailSrc, /f\.length >= 12 && txt\.includes\(f\)/, 'short lines in leakedFragments must not substring-delete real story paragraphs');

// 4. Contract checks: preset-env, ai-summarize, ai-chat, inject-plan, inject-tap, evolution-hub-ui, world-state-ui
const presetEnv = read('lib/preset-env.ts');
for (const field of ['proxy_preset', 'wire_schema_mode', 'reasoning_effort', 'thinking_budget', 'timeout_sec', 'custom_include_body', 'wireSchemaMode', 'timeoutSec']) {
  assert.ok(presetEnv.includes(field), `preset-env.ts must propagate ${field}`);
}

const aiSum = read('modules/ai-summarize.ts');
const combStart = aiSum.indexOf('function buildCombinedBucketsInput(');
const combEnd = aiSum.indexOf('function buildCombinedBucketsRequest(', combStart);
const combBody = aiSum.slice(combStart, combEnd);
for (const ph of ['条目原文', '自定义指令', '角色名', '最近剧情', '当前卡片名列表']) {
  assert.ok(combBody.includes(ph), `buildCombinedBucketsInput must substitute {{${ph}}}`);
}
assert.match(aiSum, /resolveSummarySkipWireSchema/, 'ai-summarize.ts must honor cfg.wireSchemaMode');
assert.match(aiSum, /callSummaryGenerateRaw/, 'ai-summarize.ts must honor cfg.timeoutSec');

const aiChat = read('lib/world/ai-chat.ts');
assert.match(aiChat, /trackedGenIds\.add\(attemptGenId\)/, 'ai-chat.ts must track retry attemptGenId for cancellation');

const injectPlan = read('lib/world/inject-plan.ts');
assert.match(injectPlan, /sel\.mode === 'persist' \|\| sel\.mode === 'request'/, 'inject-plan.ts must merge legacy request mode into persistBuckets');

const injectTap = read('lib/world/inject-tap.ts');
assert.match(injectTap, /if \(targetFloorId != null && !target\)/, 'inject-tap.ts must refuse stale explicit targetFloorId instead of writing wrong floor');

const evoHub = read('modules/world/evolution-hub-ui.ts');
assert.match(evoHub, /status === 'committed'/, 'evolution-hub-ui.ts must check restoreEvolutionSnapshot === committed');
assert.match(evoHub, /s\.chatId === cid/, 'evolution-hub-ui.ts must filter snapshots by evolutionChatId()');
assert.match(evoHub, /_hubBusy = true/, 'evolution-hub-ui.ts must render busy state while pulse runs');

const wsUi = read('modules/world/world-state-ui.ts');
assert.match(wsUi, /status === 'committed'/, 'world-state-ui.ts must check restoreEvolutionSnapshot === committed');
assert.match(wsUi, /sn\.chatId === cid/, 'world-state-ui.ts must filter snapshots by evolutionChatId()');

console.log('PASS batch2-p1: 4H preset forwarding + unclosed think + retry stop + multi-bucket summary + tail-display + inject-tap + evolution rollback & WB keys');

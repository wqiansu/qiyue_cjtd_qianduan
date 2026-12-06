'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const file = path.resolve(__dirname, '../src/前端悬浮球V1/lib/world/memory.ts');
const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const data = new Map();
const prompts = new Map();
const overrides = new Map();
let available = true, chat = 'chat-a', floor = 2, writes = 0, view = 0;
const keys = { memPrefix: 'mem:', memIndex: 'index', poolPrefix: 'pool:', poolIndex: 'pindex', memAppCfg: 'cfg' };
const config = { charThreshold: 99999, shortThreshold: 99, midThreshold: 99, farThreshold: 99, recentRawCount: 1, recentShortCount: 3, recentCap: 400, midCap: 600, farCap: 1000 };
const storage = {
  WORLD_LS_KEYS: keys,
  readWorldRaw: key => available ? (data.has(key) ? JSON.stringify(data.get(key)) : null) : undefined,
  readWorldJson: (key, fallback) => available ? data.get(key) ?? fallback : fallback,
  writeWorldJson: (key, value) => { data.set(key, JSON.parse(JSON.stringify(value))); writes++; return true; },
  getWorldConfig: () => ({ memory: config }),
};
const mod = { exports: {} };
vm.runInNewContext(`(function(exports, require, module) {${code}\n})`, {
  console, SillyTavern: { getCurrentChatId: () => chat }, getLastMessageId: () => floor,
  localStorage: { removeItem: key => data.delete(key) },
})(mod.exports, name => name === './world-store' ? storage : name === '../runtime-scope' ? { worldRuntime: { captureView: () => view, isViewCurrent: captured => captured === view } } : {
  registerPromptTemplate: template => prompts.set(template.id, template.default),
  getPromptText: id => overrides.get(id) ?? prompts.get(id) ?? '{{content}}',
}, mod);
const api = mod.exports;
async function main() {
  api.ensureSession({ id: 's', appId: 'evolution', appName: '演化', title: 'test' });
  api.appendTurn('s', 'user', 'same text');
  floor = 4;
  api.appendTurn('s', 'assistant', 'same text');
  api.setSessionOverrides('s', { recentRawCount: 1 });
  const before = JSON.stringify([...data]);
  const count = writes;
  const diag = api.diagnoseMemoryInjection('s', { knownFloors: [0, 2, 4] });
  assert.equal(writes, count, 'diagnostics do not write');
  assert.equal(JSON.stringify([...data]), before, 'normalization must not mutate memoized store objects');
  assert.deepEqual(Array.from(diag.recall.filter(x => x.included).map(x => x.floor)), [4], 'same text must not make an older record recalled');
  assert.deepEqual(Array.from(diag.missingFloors), [0, 2]);
  assert.equal(diag.previewText, api.previewMemoryInjection('s').text);
  assert.equal(diag.inputHash, api.memoryInputHash(diag.previewText));
  assert.match(diag.revision, /^[0-9a-f]{8}$/);
  assert.equal(diag.freshness, 'partial');
  api.setSessionOverrides('s', { recentRawCount: 0 });
  assert.equal(api.buildMemoryContext('s').recentTurns.length, 0, 'zero recent raw count carries no records');
  await api.runShortSummary('s', async () => 'summary');
  const summaryDiag = api.diagnoseMemoryInjection('s');
  assert.deepEqual(Array.from(summaryDiag.sourceFloors), [2, 4], 'compression keeps source provenance');
  api.ensurePool('c', 'character');
  api.noteToPool('c', 'character', 'wechat', '微信', 'experience');
  assert.deepEqual(Array.from(api.diagnosePoolInjection('c').sourceFloors), [4]);
  api.setPoolMuted('c', true);
  assert.equal(api.diagnosePoolInjection('c').recall.filter(x => x.included).length, 0);
  assert.equal(api.diagnoseMemoryInjection('missing').status, 'empty');
  assert.equal(api.diagnoseMemoryInjection('missing').freshness, 'fresh');
  data.set('mem:bad', 'malformed record');
  assert.equal(api.diagnoseMemoryInjection('bad').status, 'read-failed');
  assert.equal(api.diagnoseMemoryInjection('bad').freshness, 'stale');
  available = false;
  assert.equal(api.diagnoseMemoryInjection('missing').status, 'read-failed');
  assert.equal(api.diagnosePoolInjection('missing').failure, 'storage-unavailable');
  assert.equal(api.diagnosePoolInjection('missing').freshness, 'stale');
  available = true;
  api.appendTurn('s', 'user', 'old');
  await assert.rejects(
    api.runShortSummary('s', async () => { chat = 'chat-b'; return 'stale'; }),
    /已过期/,
    'chat switch must surface a recoverable stale-memory failure',
  );
  assert.equal(api.getSession('s').buffer.length, 1, 'chat switch does not commit old summary');
  chat = 'chat-a';
  await assert.rejects(
    api.runShortSummary('s', async () => { api.appendTurn('s', 'assistant', 'newer'); return 'old summary'; }),
    /已过期/,
    'concurrent append must surface a recoverable stale-memory failure',
  );
  assert.equal(api.getSession('s').buffer.length, 2, 'concurrent appends are not lost');
  await assert.rejects(api.runShortSummary('s', async () => ''), /空记忆/, 'empty summary must remain retryable');
  api.setPoolMuted('c', false);
  const original = api.getPool('c').shortterm[0];
  await assert.rejects(api.selectiveSummarize('c', 'short', [original.id], 'up', async () => {
    api.noteToPool('c', 'character', 'wechat', '微信', 'concurrent experience');
    return 'stale selection';
  }), /已过期/, 'selection must surface stale-write failure');
  assert.equal(api.getPool('c').shortterm.length, 2, 'selection preserves records appended during generation');
  assert.equal(api.getPool('c').mid.length, 0, 'stale selection does not create a summary');
  await assert.rejects(api.mergePoolItems('c', [{ tier: 'short', id: original.id }], async () => {
    chat = 'chat-b';
    return 'wrong chat';
  }), /已过期/, 'cross-chat merge must surface stale-write failure');
  assert.equal(api.getPool('c').shortterm.length, 2, 'cross-chat merge cannot commit');
  chat = 'chat-a';
  await assert.rejects(api.selectiveSummarize('c', 'short', [original.id], 'up', async () => {
    view++;
    return 'old view';
  }), /已过期/, 'closed view must surface stale-write failure');
  assert.equal(api.getPool('c').shortterm.length, 2, 'closed view cannot commit selection');
  await api.selectiveSummarize('c', 'short', [original.id], 'up', async () => 'selected summary');
  assert.equal(api.getPool('c').shortterm.length, 1);
  assert.deepEqual(Array.from(api.diagnosePoolInjection('c').sourceFloors), [4], 'selection keeps source floors');
  const middle = api.getPool('c').mid[0];
  assert.deepEqual(Array.from(api.diagnosePoolInjection('c').recall.find(x => x.id === middle.id).floors), [4], 'selected summary owns its source floors');
  await api.mergePoolItems('c', [{ tier: 'mid', id: middle.id }], async () => 'merged summary');
  assert.equal(api.getPool('c').mid.length, 1);
  assert.deepEqual(Array.from(api.diagnosePoolInjection('c').sourceFloors), [4], 'merge keeps source floors');
  const merged = api.getPool('c').mid[0];
  assert.deepEqual(Array.from(api.diagnosePoolInjection('c').recall.find(x => x.id === merged.id).floors), [4], 'merged summary owns its source floors');

  // Capture the actual rendered requests, rather than checking source strings:
  // mid/long retain old rows and append a new row, so their defaults must ask
  // for this batch's increment instead of a replacement of all prior memory.
  function incrementalRequest(args, previous, current) {
    assert.match(args.system, /本批/);
    assert.match(args.system, /原条目仍会保留/);
    assert.match(args.system, /不复述已经覆盖的事实/);
    assert.ok(args.system.includes(previous));
    assert.ok(args.system.includes(current));
    assert.match(args.system, /已有记忆（仅供承接与去重；原条目保留，不要复述）/);
    assert.match(args.user, /仅供承接与去重；原条目保留，不要复述/);
    assert.doesNotMatch(args.system, /\{\{(?:prev|prevLong|content|cap)\}\}/);
  }
  async function shortSession(text) {
    api.appendTurn('incremental', 'assistant', text);
    await api.runShortSummary('incremental', async () => text);
  }
  api.ensureSession({ id: 'incremental', appId: 'evolution', appName: '演化', title: '增量合同' });
  await shortSession('第一批近期');
  await api.runMidCompress('incremental', async () => '旧中期');
  await shortSession('第二批近期');
  await api.runMidCompress('incremental', async args => {
    incrementalRequest(args, '旧中期', '第二批近期'); return '新增中期';
  });
  assert.deepEqual(Array.from(api.getSession('incremental').mid.map(item => item.text)), ['旧中期', '新增中期']);
  await api.runLongCompress('incremental', async () => '旧远期');
  await shortSession('第三批近期');
  await api.runMidCompress('incremental', async () => '本批中期');
  await api.runLongCompress('incremental', async args => {
    incrementalRequest(args, '旧远期', '本批中期'); return '新增远期';
  });
  assert.deepEqual(Array.from(api.getSession('incremental').longterm.map(item => item.text)), ['旧远期', '新增远期']);

  api.ensurePool('incremental-pool', '增量角色');
  api.noteToPool('incremental-pool', '增量角色', 'wechat', '微信', '第一批近期');
  await api.runPoolMidCompress('incremental-pool', async () => '旧池中期');
  api.noteToPool('incremental-pool', '增量角色', 'wechat', '微信', '第二批近期');
  await api.runPoolMidCompress('incremental-pool', async args => {
    incrementalRequest(args, '旧池中期', '第二批近期'); return '新增池中期';
  });
  assert.equal(api.getPool('incremental-pool').mid.length, 2);
  await api.runPoolLongCompress('incremental-pool', async () => '旧池远期');
  api.noteToPool('incremental-pool', '增量角色', 'wechat', '微信', '第三批近期');
  await api.runPoolMidCompress('incremental-pool', async () => '本批池中期');
  await api.runPoolLongCompress('incremental-pool', async args => {
    incrementalRequest(args, '旧池远期', '本批池中期'); return '新增池远期';
  });
  assert.equal(api.getPool('incremental-pool').longterm.length, 2);

  const custom = '用户自定义段落，保持此规则。\n{{prevLong}}本次资料：{{content}}；上限{{cap}}字。';
  overrides.set('memory.summarize.mid', custom);
  await shortSession('自定义批次一');
  await api.runMidCompress('incremental', async () => '自定义旧中期');
  await shortSession('自定义批次二');
  await api.runMidCompress('incremental', async args => {
    assert.ok(args.system.startsWith('用户自定义段落，保持此规则。'));
    assert.ok(args.system.includes('自定义旧中期'));
    assert.ok(args.system.includes('自定义批次二'));
    assert.doesNotMatch(args.system, /请把本批近期记忆合并/);
    assert.doesNotMatch(args.system, /\{\{prevLong\}\}/);
    return '自定义新增中期';
  });
  assert.equal(overrides.get('memory.summarize.mid'), custom, 'custom segment is not rewritten');
  overrides.delete('memory.summarize.mid');
  console.log('memory diagnostics behavior: ok');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

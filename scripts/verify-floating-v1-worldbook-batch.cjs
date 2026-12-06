process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: 'commonjs', moduleResolution: 'node' });
require('ts-node/register/transpile-only');

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const entries = [];
let chatId = 'fixture-chat';
let primaryBook = 'fixture-book';
let writes = 0;

global.window = {};
window.parent = window;
global.document = {
  body: { querySelector: () => null, querySelectorAll: () => [], appendChild() {} },
  querySelector: () => null,
  querySelectorAll: () => [],
};
window.document = global.document;
window.getCharWorldbookNames = () => ({ primary: primaryBook, additional: [] });
window.getWorldbook = async () => entries.map(entry => ({ ...entry }));
window.updateWorldbookWith = async (_book, updater) => {
  writes++;
  const next = await updater(entries.map(entry => ({ ...entry })));
  entries.splice(0, entries.length, ...next.map(entry => ({ ...entry })));
  return entries;
};
window.deleteWorldbookEntries = async (_book, predicate) => {
  const next = entries.filter(entry => !predicate(entry));
  entries.splice(0, entries.length, ...next);
  return entries;
};
window.SillyTavern = { getContext: () => ({ chatId }) };

(async () => {
  const sync = require('../src/前端悬浮球V1/lib/world/wb-sync.ts');
  const batch = require('../src/前端悬浮球V1/lib/world/inject-batch.ts');
  const first = await sync.syncWorldbookBatch({ segments: [
    { segmentId: 'one', appId: 'fixture', appName: '测试', memType: '事实', memKey: 'fixture:one', title: '一', content: '正文一' },
    { segmentId: 'bad', appId: 'fixture', appName: '测试', memType: '事实', memKey: '', title: '坏', content: '' },
  ] });
  assert(first.status === 'partial' && first.manifest.some(item => item.action === 'created'), 'create plus invalid segment must be partial');
  assert(entries.length === 1 && entries[0].content === '正文一', 'created entry must be written');
  assert(first.readback?.source === 'getWorldbook' && first.readback.ok, 'create must include a successful host readback receipt');

  // Simulate the helper's normalized nested fields and changed property order.
  entries[0].strategy = { scan_depth: entries[0].strategy.scan_depth, hostDefault: true,
    keys_secondary: { keys: [], logic: 'and_any', hostSetting: 7 }, keys: entries[0].strategy.keys, type: entries[0].strategy.type };
  const unchanged = await sync.syncWorldbookBatch({ segments: [
    { segmentId: 'one', appId: 'fixture', appName: '测试', memType: '事实', memKey: 'fixture:one', title: '一', content: '正文一' },
  ] });
  assert(unchanged.ok && unchanged.manifest[0].action === 'unchanged', 'normalized host defaults/order must not turn a no-op into an update');

  const getWorldbook = window.getWorldbook;
  window.getWorldbook = async () => [];
  const staleReadback = await sync.syncWorldbookBatch({ segments: [
    { segmentId: 'stale', appId: 'fixture', appName: '测试', memType: '事实', memKey: 'fixture:stale', title: '回读', content: '宿主未提交' },
  ] });
  assert(!staleReadback.ok && staleReadback.failures.some(item => item.code === 'readback-mismatch'), 'stale host readback must fail closed');
  assert(staleReadback.status === 'failed' && staleReadback.confirmedCount === 0, 'unconfirmed writes must not count as successful or partial success');
  assert(staleReadback.manifest[0].failureCode === 'readback-mismatch', 'unconfirmed physical writes must retain a diagnosable manifest');
  window.getWorldbook = getWorldbook;
  entries.splice(0, entries.length, ...entries.filter(entry => entry.extra?.thWorldSync?.key !== 'fixture:stale'));

  const second = await sync.syncWorldbookBatch({ segments: [
    { segmentId: 'one', appId: 'fixture', appName: '测试', memType: '事实', memKey: 'fixture:one', title: '一', content: '正文二' },
  ] });
  assert(second.status === 'applied' && second.manifest[0].action === 'updated', 'existing entry must be updated with manifest');
  assert(entries[0].strategy.hostDefault === true && entries[0].strategy.keys_secondary.hostSetting === 7, 'updates preserve unrelated nested host settings');
  entries[0].extra.otherExtension = { revision: 2, memo: '修改后新增' };
  entries[0].hostMetadata = { revision: 3 };
  const undone = await sync.undoWorldbookBatch(second.batch);
  assert(undone.ok && entries[0].content === '正文一', 'undo must restore the exact previous entry');
  assert(entries[0].extra.otherExtension?.revision === 2 && entries[0].hostMetadata?.revision === 3,
    'undo must retain unrelated extension and host fields added after apply');
  assert(undone.readback?.source === 'getWorldbook' && undone.readback.ok, 'undo must include a successful host readback receipt');

  const third = await sync.syncWorldbookBatch({ segments: [
    { segmentId: 'one', appId: 'fixture', appName: '测试', memType: '事实', memKey: 'fixture:one', title: '一', content: '正文三' },
  ] });
  entries[0].content = '外部修改';
  const conflict = await sync.undoWorldbookBatch(third.batch);
  assert(!conflict.ok && conflict.status === 'failed' && entries[0].content === '外部修改', 'external edit must block undo');
  entries[0].content = '正文三';
  entries[0].enabled = false;
  const metadataConflict = await sync.undoWorldbookBatch(third.batch);
  assert(!metadataConflict.ok && entries[0].enabled === false, 'metadata edits must also block undo');
  entries[0].content = '正文三';
  entries[0].enabled = true;
  assert(await sync.deleteSyncEntry('fixture:one'), 'delete must confirm absence through host readback');
  assert(entries.length === 0, 'deleted entry must be absent after host readback');
  const segment = (key, content = '待确认正文') => ({ segmentId: key, appId: 'fixture', appName: '测试', memType: '事实', memKey: `fixture:${key}`, title: key, content });
  const frozenInput = segment('frozen');
  const frozen = await sync.previewWorldbookBatch({ segments: [frozenInput] });
  assert(entries.length === 0, 'preview must not write');
  frozenInput.content = '预览后的源内容';
  const frozenResult = await sync.syncWorldbookBatch({ segments: [frozenInput], preview: frozen });
  assert(frozenResult.ok && entries[0].content === '待确认正文', 'confirmation must use the preview copy rather than changing source data');
  assert(frozenResult.batch.chatId === 'fixture-chat', 'every new batch must freeze the actual chat identity');

  const conflictPreview = await sync.previewWorldbookBatch({ segments: [segment('frozen', '新正文'), segment('new')] });
  entries[0].content = '用户外部编辑';
  const partial = await sync.syncWorldbookBatch({ segments: [], preview: conflictPreview });
  assert(partial.status === 'partial' && partial.confirmedCount === 1, 'one conflicted entry must not prevent an independent valid entry');
  assert(entries[0].content === '用户外部编辑' && entries.some(entry => entry.extra.thWorldSync.key === 'fixture:new'), 'confirmation must preserve external edits');

  const switchPreview = await sync.previewWorldbookBatch({ segments: [segment('switch')] });
  const writesBeforeSwitch = writes;
  chatId = 'another-chat';
  const switched = await sync.syncWorldbookBatch({ segments: [], preview: switchPreview });
  assert(!switched.ok && switched.confirmedCount === 0 && writes === writesBeforeSwitch, 'switching chat before confirmation must block writes');
  const switchedUndo = await sync.undoWorldbookBatch(frozenResult.batch);
  assert(!switchedUndo.ok && writes === writesBeforeSwitch, 'switching chat must prevent undo of the old batch');
  chatId = 'fixture-chat';
  const oldBatch = { ...frozenResult.batch, chatId: undefined };
  assert(!(await sync.undoWorldbookBatch(oldBatch)).ok && writes === writesBeforeSwitch, 'legacy receipts without a chat identity must be rejected');
  assert(!(await sync.undoWorldbookBatch(frozenResult.manifest)).ok && writes === writesBeforeSwitch, 'bare manifests cannot authorize an identity-free undo');
  chatId = '';
  assert(!(await sync.syncWorldbookBatch({ segments: [segment('unknown')] })).ok && writes === writesBeforeSwitch, 'unknown identity must fail before writing');
  chatId = 'fixture-chat';

  const bookPreview = await sync.previewWorldbookBatch({ segments: [segment('book-switch')] });
  primaryBook = 'another-book';
  assert(!(await sync.syncWorldbookBatch({ segments: [], preview: bookPreview })).ok && writes === writesBeforeSwitch, 'changing the bound primary worldbook must invalidate confirmation');
  primaryBook = 'fixture-book';

  const hostUpdate = window.updateWorldbookWith;
  const latePreview = await sync.previewWorldbookBatch({ segments: [segment('late')] });
  window.updateWorldbookWith = async (...args) => {
    const result = await hostUpdate(...args);
    chatId = 'another-chat';
    return result;
  };
  const late = await sync.syncWorldbookBatch({ segments: [], preview: latePreview });
  assert(!late.ok && late.confirmedCount === 0 && late.batch.chatId === 'fixture-chat', 'chat switching during a host write must leave an unconfirmed old-chat receipt');
  assert(late.manifest.some(item => item.memKey === 'fixture:late' && item.failureCode === 'write-unconfirmed'), 'late identity loss must retain the physical write snapshot for safe diagnosis');
  window.updateWorldbookWith = hostUpdate;
  chatId = 'fixture-chat';

  const readbackPreview = await sync.previewWorldbookBatch({ segments: [segment('present'), segment('not-confirmed')] });
  window.getWorldbook = async () => entries.filter(entry => entry.extra.thWorldSync.key !== 'fixture:not-confirmed').map(entry => ({ ...entry }));
  const readbackPartial = await sync.syncWorldbookBatch({ segments: [], preview: readbackPreview });
  assert(readbackPartial.status === 'partial' && readbackPartial.confirmedCount === 1, 'partial host readback must count only the confirmed entry');
  window.getWorldbook = getWorldbook;
  const undoPreview = await sync.previewWorldbookBatch({ segments: [segment('undo-readback')] });
  const undoTarget = await sync.syncWorldbookBatch({ segments: [], preview: undoPreview });
  delete window.getWorldbook;
  const unavailableUndo = await sync.undoWorldbookBatch(undoTarget.batch);
  assert(!unavailableUndo.ok && unavailableUndo.status === 'failed' && unavailableUndo.failures.some(item => item.code === 'undo-readback-mismatch'), 'missing read API must not confirm a deletion merely because absence was expected');
  window.getWorldbook = getWorldbook;
  const retryTarget = await sync.syncWorldbookBatch({ segments: [segment('undo-one'), segment('undo-two')] });
  const secondUndoEntry = entries.find(entry => entry.extra.thWorldSync.key === 'fixture:undo-two');
  secondUndoEntry.content = '保留外部编辑';
  const partialUndo = await sync.undoWorldbookBatch(retryTarget.batch);
  assert(partialUndo.status === 'partial' && partialUndo.remainingManifest.length === 1, 'partial undo must retain only pending changes for retry');
  assert(!entries.some(entry => entry.extra.thWorldSync.key === 'fixture:undo-one'), 'independent confirmed undo should be applied');
  entries.find(entry => entry.extra.thWorldSync.key === 'fixture:undo-two').content = '待确认正文';
  const retryUndo = await sync.undoWorldbookBatch({ ...retryTarget.batch, worldbookManifest: partialUndo.remainingManifest });
  assert(retryUndo.ok && !entries.some(entry => entry.extra.thWorldSync.key === 'fixture:undo-two'), 'retry must not re-run already confirmed undo items');
  const protectedCreate = await sync.syncWorldbookBatch({ segments: [segment('protected-create')] });
  const protectedEntry = entries.find(entry => entry.extra.thWorldSync.key === 'fixture:protected-create');
  protectedEntry.extra.otherExtension = { note: '附加资料' };
  const protectedUndo = await sync.undoWorldbookBatch(protectedCreate.batch);
  assert(!protectedUndo.ok && protectedUndo.failures.some(item => item.code === 'undo-conflict') &&
    entries.some(entry => entry.extra.thWorldSync.key === 'fixture:protected-create' && entry.extra.otherExtension),
    'undo must refuse to delete a created entry that gained unrelated extension data');
  const marked = batch.applyWorldbookManifestToBatch(batch.createInjectBatch({ appId: 'fixture', target: 'worldbook', segments: [], chatId: 'fixture' }), first.manifest, first.failures);
  assert(marked.status === 'partial' && marked.worldbookManifest?.length === first.manifest.length, 'batch status must retain partial manifest');
  console.log('PASS V1 worldbook batch diff/partial/undo fixture');
})().catch(error => { console.error(error); process.exitCode = 1; });

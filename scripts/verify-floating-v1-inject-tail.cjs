const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const plan = read('src/前端悬浮球V1/lib/world/inject-plan.ts');
const batch = read('src/前端悬浮球V1/lib/world/inject-batch.ts');
const tail = read('src/前端悬浮球V1/lib/world/message-tail-inject.ts');
const ui = read('src/前端悬浮球V1/modules/world/world-app-settings.ts');
const ai = read('src/前端悬浮球V1/lib/world/ai-chat.ts');
const wkb = read('src/前端悬浮球V1/modules/world/wkb.ts');
const display = read('src/前端悬浮球V1/lib/world/tail-display.ts');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(/previous-message-tail/.test(plan), 'inject plan must expose the history-tail destination');
assert(/tailText/.test(plan) && /pv\.tailText/.test(ui), 'history-tail preview must use its own assembled text');
assert(!/get\(-2\)/.test(tail), 'history-tail must not assume the second-to-last floor is an assistant body');
assert(/readLatestAssistantMessage/.test(tail) && /role: 'assistant', hide_state: 'unhidden', include_swipes: false/.test(tail), 'history-tail must select the latest visible assistant body');
assert(/data-inj-tail-message-id/.test(ui) && /expectedRole: target\.role/.test(ui), 'history-tail preview must freeze the floor, role and content before confirmation');
assert(!/倒数第二条消息/.test(ui), 'history-tail UI must describe the actual latest assistant target');
assert(
  /setChatMessages/.test(tail) && /refresh: 'affected'/.test(tail),
  'history-tail writes must use the persistent affected refresh API',
);
assert(
  /message-changed/.test(tail) && /undo-conflict/.test(tail),
  'history-tail must reject stale writes and unsafe undo',
);
assert(
  /injectMarker/.test(batch) && /removeMarkedTail/.test(batch),
  'history-tail must have a stable idempotent marker',
);
assert(/thConfirm/.test(ui) && /data-inj-tail-undo/.test(ui), 'history-tail UI must confirm and expose undo');
assert(
  /prev\.mode === 'previous-message-tail'/.test(ui) && /panel\.outerHTML = injectPlanPanelHtml\(appId\)/.test(ui),
  'switching the history-tail mode must refresh its advanced controls',
);
assert(
  /PENDING_SYS_INJECT_TTL/.test(ai) && /chatId/.test(ai) && /getPendingSysInjectSnapshot/.test(ai),
  'legacy one-shot system injection must be chat-bound, expiring, and diagnosable',
);
assert(
  /createInjectBatch/.test(ai) && /target:\s*'request'[\s\S]{0,160}chatId/.test(ai),
  'legacy one-shot context must expose a request batch identity',
);
assert(
  /consumePendingSysInject\(appId, queuedRecord\)/.test(ai),
  'one-shot context must consume only after a successful result',
);
assert(
  /getPersistentInjectSnapshot/.test(ai) && /_persistentInjects\.delete\(id\)/.test(ai),
  'persistent context must expose diagnostics and exact removal',
);
assert(
  /registerInjectPlan\(\{/.test(wkb) && /appId: 'wkb'/.test(wkb) && /getStash\('wkb'\)/.test(wkb),
  'workbench stash must be registered with the shared injection plan',
);
assert(/InjectMode = 'persist' \| 'worldbook' \| 'floor' \| 'request' \| 'previous-message-tail'/.test(plan) && /persistText/.test(plan) && /requestText/.test(plan) && /flushRequestInjection/.test(plan), 'persist, floor-tail, worldbook, draft and request modes must be available in the shared plan');
assert(/<world_extra /.test(batch) && /<\/world_extra>/.test(batch), 'floor-tail must wrap content with clean <world_extra> XML tags');
assert(/data-inj-request/.test(ui) && /下一次生成参考/.test(ui), 'request injection must have a visible UI action');
assert(/th-tail-inject-card/.test(display) && /MutationObserver/.test(display), 'history-tail injection must render a host-side themed card');
assert(/BATCH_SESSION_PREFIX/.test(plan) && /saveLastWorldbookBatch/.test(plan), 'worldbook batch undo must survive live reload within the session');
assert(!/previous-message-tail.*worldbook/.test(plan), 'history-tail must not be routed into worldbook assembly');

console.log('PASS V1 history-tail injection contract');

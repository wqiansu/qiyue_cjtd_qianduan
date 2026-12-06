process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: 'commonjs', moduleResolution: 'node' });
require('ts-node/register/transpile-only');
const assert = require('node:assert/strict');
const { getTavernChatId } = require('../src/前端悬浮球V1/lib/tavern-api.ts');

global.window = { parent: { SillyTavern: { getContext: () => ({ getCurrentChatId: () => 'host-chat' }) } } };
assert.equal(getTavernChatId(), 'host-chat', 'host namespace exposes context through getContext');
global.SillyTavern = { getCurrentChatId: () => 'helper-chat' };
assert.equal(getTavernChatId(), 'helper-chat', 'helper context is authoritative before host fallback');
global.SillyTavern = { getCurrentChatId() { throw Error('context reloading'); } };
assert.equal(getTavernChatId(), 'host-chat', 'unavailable helper context can use the current host context');
delete global.SillyTavern;
window.parent.SillyTavern = { getContext: () => ({ chatId: 'context-chat' }) };
assert.equal(getTavernChatId(), 'context-chat');
window.parent.SillyTavern = { getContext: () => ({}) };
assert.equal(getTavernChatId(), '', 'missing identity stays unavailable, never becomes a shared fake chat');
window.SillyTavern = { getCurrentChatId: () => 'local-chat' };
assert.equal(getTavernChatId(), 'local-chat');
console.log('PASS Tavern chat identity: helper context, host getContext, fallback and unavailable identity');

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.resolve(__dirname, '../src/前端悬浮球V1/modules/world/world-app-settings.ts'), 'utf8');
const assert = (value, message) => { if (!value) throw new Error(message); };

assert(source.includes("th-v1-injection-receipts-v1"), 'injection receipts need a session-scoped key');
assert(source.includes('persistInjectionReceipts'), 'receipt writes must have an explicit persistence helper');
assert(source.includes('hydrateInjectionReceipts'), 'receipt state must hydrate after hot reload');
assert(source.includes('getTavernChatId()') && source.includes('parsed.chatId'), 'hydrated receipts must be chat-scoped');
assert(source.includes('sessionStorage'), 'receipt persistence must stay in browser session storage');
console.log('PASS V1 injection receipt hot-reload/session contract');

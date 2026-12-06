process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: 'commonjs', moduleResolution: 'node' });
require('ts-node/register/transpile-only');

const assert = (value, message) => { if (!value) throw new Error(message); };
const { resolveModelCapabilities, normalizeModelMessages } = require('../src/前端悬浮球V1/lib/world/model-capabilities.ts');

const historyAssistant = { role: 'assistant', content: '已有历史回复', name: '角色' };
const tailAssistant = { role: 'assistant', content: '{"version":1' };
const source = [
  { role: 'system', content: '协议' },
  historyAssistant,
  { role: 'user', content: '本轮任务' },
  tailAssistant,
  { role: 'assistant', content: '继续补全' },
];
const adapted = normalizeModelMessages({ provider: 'google', model: 'gemni3.8f', messages: source });
assert(!adapted.capability.supportsAssistantPrefill, 'Gemini 3.8f alias must disable prefill');
assert(adapted.removedAssistantPrefillCount === 2, 'only trailing assistant messages are removed');
assert(adapted.messages.at(-1).role === 'user', 'adapted request must end with a user message');
assert(adapted.messages[1].content === '已有历史回复', 'non-tail assistant history must be retained');
assert(source.length === 5 && source.at(-1).content === '继续补全', 'input messages must not be mutated');

const flash = normalizeModelMessages({ provider: 'google', model: 'build-gemini-3.5-flash-lite', messages: [
  { role: 'system', content: '协议' },
  { role: 'user', content: '任务' },
  { role: 'assistant', content: '前缀' },
] });
assert(flash.capability.supportsAssistantPrefill, 'Gemini 3.5 Flash Lite must retain assistant prefill capability');
assert(flash.removedAssistantPrefillCount === 0 && flash.messages.at(-1).role === 'assistant', 'supported Flash Lite must remain unchanged');

const customTerminal = normalizeModelMessages({ provider: 'openai', model: 'gpt-4o', messages: [
  { role: 'system', content: '协议' },
  { role: 'user', content: '任务' },
] });
assert(!customTerminal.changed && customTerminal.messages.length === 2, 'supported models must remain unchanged');

const noUser = normalizeModelMessages({ provider: 'google', model: 'gemini-3.8-flash', messages: [
  { role: 'system', content: '协议' },
  { role: 'assistant', content: '前缀' },
] });
assert(noUser.messages.at(-1) === 'user_input', 'missing user anchor must be repaired');
console.log('PASS V1 model capability normalization: Gemini prefill guard, history preservation, immutability, supported-model no-op');

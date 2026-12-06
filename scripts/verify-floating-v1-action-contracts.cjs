const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const contracts = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/lib/world/action-contracts.ts'), 'utf8');
const aiChat = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/lib/world/ai-chat.ts'), 'utf8');
const guidance = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/lib/world/action-prompt-guidance.ts'), 'utf8');
const worldModules = path.join(root, 'src', '前端悬浮球V1', 'modules', 'world');

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

/**
 * Extract the ids declared by action-contracts.ts without executing TypeScript.
 * Contracts are intentionally registered through register/list/prose helpers,
 * including small loops for families with the same shape.
 */
function declaredContractIds(source) {
  const ids = [];
  for (const match of source.matchAll(/(?:register|list|prose)\('([^']+)'/g)) ids.push(match[1]);
  for (const match of source.matchAll(/for \(const id of \[([^\]]+)\]\)\s*(?:register|list|prose)\(/g)) {
    for (const id of match[1].matchAll(/'([^']+)'/g)) ids.push(id[1]);
  }
  // Destructured loops such as for (const [id, label] of [['forum.match', ...]]) {
  for (const match of source.matchAll(/for \(const \[[^\]]+\] of \[((?:.|\n)*?)\]\s*(?:as const\s*)?\)\s*(?:\{\s*)?(?:register|list|prose)\(/g)) {
    for (const id of match[1].matchAll(/\[\s*'([^']+)'/g)) ids.push(id[1]);
  }
  return unique(ids);
}

function moduleActionIds() {
  const ids = [];
  const promptIdsWithExplicitAction = [];
  for (const name of fs.readdirSync(worldModules)) {
    if (!name.endsWith('.ts')) continue;
    const source = fs.readFileSync(path.join(worldModules, name), 'utf8');
    for (const match of source.matchAll(/(?:promptId|actionId|pid):\s*'([^']+)'/g)) ids.push(match[1]);
    // Thin app wrappers (淘宝/美团 callGen) forward this literal directly
    // into chatGenerate, so include those call sites in the same contract gate.
    for (const match of source.matchAll(/\bcallGen\('([^']+)'/g)) ids.push(match[1]);
    // A promptId is allowed to be a template-only id when the same
    // chatGenerate call explicitly supplies a different actionId contract
    // (for example xmly.live -> xmly.live.open / xmly.live.interact).
    for (const line of source.split(/\r?\n/)) {
      if (!line.includes('promptId:') || !line.includes('actionId:')) continue;
      const prompt = line.match(/promptId:\s*'([^']+)'/)?.[1];
      if (prompt) promptIdsWithExplicitAction.push(prompt);
    }
  }
  return { ids: unique(ids), promptIdsWithExplicitAction: new Set(unique(promptIdsWithExplicitAction)) };
}

const contractIds = declaredContractIds(contracts);
const moduleActionInfo = moduleActionIds();
const moduleIds = moduleActionInfo.ids;
const specialIds = new Set(['internal.prompt.rewrite']);
const missingContracts = moduleIds.filter(
  id => !specialIds.has(id) && !moduleActionInfo.promptIdsWithExplicitAction.has(id) && !contractIds.includes(id),
);
if (missingContracts.length) {
  throw new Error(`模块存在未登记动作合同：${missingContracts.join(', ')}`);
}
if (!contractIds.includes('fanfan.quest')) throw new Error('饭饭试吃任务必须是数组合同');
if (!contracts.includes("prose('evolution.return'")) throw new Error('演化回归简报必须声明正文合同');
if (!contracts.includes("prose('internal.prompt.rewrite'") && !aiChat.includes("actionId === 'internal.prompt.rewrite'")) {
  throw new Error('内部提示词重写必须声明专用正文合同');
}

const requiredActions = ['wechat.single', 'evolution.advance', 'theater.play', 'forum.post', 'fanfan.quest'];
for (const id of requiredActions) {
  if (!contracts.includes(`'${id}'`)) throw new Error(`缺少动作合同：${id}`);
  if (!guidance.includes(`'${id}'`)) throw new Error(`缺少动作提示词指导：${id}`);
}
const combinedGuidance = `${guidance}\n${contracts}\n${aiChat}`;
for (const phrase of ['空结果', '解析失败', '私密']) {
  if (!combinedGuidance.includes(phrase)) throw new Error(`缺少边界规则：${phrase}`);
}
if (!aiChat.includes('function worldOutputDirective(')) throw new Error('双轨输出协议函数 worldOutputDirective 缺失');
if (!contracts.includes("list('fanfan.quest'")) throw new Error('饭饭试吃任务必须是数组合同');
console.log('action contract matrix passed');

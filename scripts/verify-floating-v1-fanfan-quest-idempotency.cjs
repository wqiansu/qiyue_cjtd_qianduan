'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const file = path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'lib', 'world', 'fanfan-store.ts');
const source = fs.readFileSync(file, 'utf8');
const fanfanUi = fs.readFileSync(path.resolve(__dirname, '..', 'src', '前端悬浮球V1', 'modules', 'world', 'fanfan.ts'), 'utf8');
assert.match(fanfanUi, /const\s+seenIds\s*=\s*new\s+Set\(before\)/, 'quest consumer must track duplicate ids within one model response');
assert.match(fanfanUi, /if\s*\(seenIds\.has\(created\.id\)\)\s+duplicates\+\+/s, 'quest consumer must count reused ids as duplicates');
const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
const names = ['rid', 'levelOfExp', 'grantExp', 'refreshBadges', 'addQuest', 'completeQuest'];
const declarations = names.map(name => {
  const node = tree.statements.find(item => ts.isFunctionDeclaration(item) && item.name?.text === name);
  assert.ok(node, `missing ${name}`);
  return node.getText(tree);
}).join('\n').replace(/export\s+function/g, 'function');
const output = ts.transpileModule(`${declarations}\nglobalThis.completeQuest = completeQuest;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

const data = {
  user: { level: 1, exp: 0, badges: [], checkins: [], collects: [], wantList: [], buddies: [], quests: [{ id: 'q1', shopName: '小店', task: '试吃招牌菜', reward: '经验', status: 'open' }] },
  reviews: [], shops: [],
};
const context = vm.createContext({
  FAN_LEVEL_TITLES: ['吃货萌新', '扫街学徒', '资深饕客', '探店达人', '八方食神', '仙膳品鉴官'],
  read: () => data,
  write: next => Object.assign(data, next),
});
vm.runInContext(`${output}\nglobalThis.addQuest = addQuest;`, context);
const addQuest = context.addQuest;
const completeQuest = context.completeQuest;
const duplicate = addQuest({ shopId: undefined, shopName: ' 小店 ', task: '试吃招牌菜', reward: '经验' });
assert.equal(duplicate.id, 'q1', 'same unfinished quest must be reused');
assert.equal(data.user.quests.length, 1, 'duplicate unfinished quest must not be appended');
const first = completeQuest('q1');
assert.equal(first.changed, true);
assert.equal(data.user.quests[0].status, 'done');
assert.equal(data.user.exp, 20);
const second = completeQuest('q1');
assert.equal(second.changed, false);
assert.equal(data.user.exp, 20, 'repeated completion must not grant experience again');
const afterDone = addQuest({ shopId: undefined, shopName: '小店', task: '试吃招牌菜', reward: '经验' });
assert.notEqual(afterDone.id, 'q1', 'a completed quest may be dispatched again');
assert.equal(data.user.quests.length, 2, 'completed quest re-dispatch should append a new quest');
assert.equal(completeQuest('missing').changed, false);
console.log('PASS fanfan quest dedupe, completion idempotence, and post-completion redispatch');

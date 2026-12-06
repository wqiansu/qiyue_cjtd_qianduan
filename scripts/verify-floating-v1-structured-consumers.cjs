const fs = require('node:fs');

const targets = [
  'src/前端悬浮球V1/modules/world/bili.ts',
  'src/前端悬浮球V1/modules/world/browser.ts',
  'src/前端悬浮球V1/modules/world/diary.ts',
  'src/前端悬浮球V1/modules/world/fanfan.ts',
  'src/前端悬浮球V1/modules/world/forum.ts',
  'src/前端悬浮球V1/modules/world/tangxin.ts',
];
const forbiddenFallback = /(?:page|summary|answer|content|desc)\s*=\s*\([^\n;]+\)\s*\|\|\s*out\.trim\(\)/;
for (const path of targets) {
  const source = fs.readFileSync(path, 'utf8');
  if (forbiddenFallback.test(source)) throw new Error(`${path} still falls back from structured data to serialized output`);
}
const browser = fs.readFileSync(targets[1], 'utf8');
for (const field of ['summary', 'answer']) {
  if (!browser.includes(`返回缺少 ${field} 字段`)) throw new Error(`browser consumer does not fail closed for missing ${field}`);
}
if (!browser.includes('网页正文生成为空')) throw new Error('browser.page plain-text consumer does not fail closed when empty');
const fanfan = fs.readFileSync('src/前端悬浮球V1/modules/world/fanfan.ts', 'utf8');
if (!fanfan.includes('const before = new Set(getQuests().map(q => q.id))') || !fanfan.includes('跳过 ${duplicates} 个重复任务')) {
  throw new Error('fanfan quest consumer must report actual inserts and skipped duplicates');
}
const forum = fs.readFileSync('src/前端悬浮球V1/modules/world/forum.ts', 'utf8');
if ((forum.match(/帖子正文未生成，请重试/g) || []).length < 2) {
  throw new Error('forum AI post consumers must fail closed when structured content is missing');
}
const tangxin = fs.readFileSync('src/前端悬浮球V1/modules/world/tangxin.ts', 'utf8');
if (/!hostLines\.length\s*&&\s*!danmu\.length\s*&&\s*out\.trim\(\)/.test(tangxin)) {
  throw new Error('tangxin consumer must not display serialized structured JSON as a host message');
}
const evolution = fs.readFileSync('src/前端悬浮球V1/modules/world/evolution.ts', 'utf8');
if (/String\(obj\.summary\s*\|\|\s*raw\s*\)/.test(evolution)) {
  throw new Error('evolution consumer must not use serialized structured JSON as a timeline summary');
}
console.log('PASS structured app consumers never display serialized JSON as prose');

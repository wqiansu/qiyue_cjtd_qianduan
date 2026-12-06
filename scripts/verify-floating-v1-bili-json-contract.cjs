const fs = require('node:fs');

const contracts = fs.readFileSync('src/前端悬浮球V1/lib/world/action-contracts.ts', 'utf8');
const bili = fs.readFileSync('src/前端悬浮球V1/modules/world/bili.ts', 'utf8');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(/const videoDetail = object\(\{ desc: nonempty/.test(contracts), 'bili.detail must require a non-empty desc');
assert(/danmus: array\(danmu, 1\), comments: array\(comment, 1\)/.test(contracts) && /additionalProperties: false/.test(contracts), 'bili.echo must reject an empty response and undeclared fields');
assert(/const desc = typeof obj\?\.desc === 'string'/.test(bili), 'bili.detail must normalize desc explicitly');
assert(!/desc:\s*\(obj\?\.desc \|\| ''\)\.toString\(\)\.trim\(\) \|\| out\.trim\(\)/.test(bili), 'bili.detail must not display serialized JSON as prose');
assert(/let added = 0/.test(bili) && /本次没有生成可用回应/.test(bili), 'bili.echo must report an empty result instead of false success');
console.log('PASS Bilibili structured-output contract and consumer guard');

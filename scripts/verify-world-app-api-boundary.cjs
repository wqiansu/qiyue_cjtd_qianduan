#!/usr/bin/env node
/** World-suite API boundary guard. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const roots = [
  path.join(root, 'src', '前端悬浮球V1', 'modules', 'world'),
  path.join(root, 'src', '前端悬浮球V1', 'lib', 'world'),
];
const forbidden = [
  { label: 'MVU write', re: /\b(?:Mvu\s*\.\s*replaceMvuData|replaceVariables|updateVariablesWith|setVariables)\b/g },
  // #send_textarea is a legitimate target for the current-chat-draft injection.
  // Only the host send action itself is forbidden as a world-app generation path.
  { label: 'host chat send', re: /#send_but\b|\b(?:send_button|sendTextarea)\b/g },
];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    return /\.(?:ts|tsx|js|jsx)$/.test(entry.name) ? [file] : [];
  });
}

const violations = [];
for (const file of roots.flatMap(walk)) {
  const source = fs.readFileSync(file, 'utf8');
  for (const item of forbidden) {
    for (const match of source.matchAll(item.re)) {
      const line = source.slice(0, match.index).split('\n').length;
      violations.push(`${path.relative(root, file)}:${line} ${item.label}: ${match[0]}`);
    }
  }
}

if (violations.length) {
  console.error('World app API boundary violation(s):');
  for (const violation of violations) console.error(`- ${violation}`);
  console.error('Use chatGenerate() in lib/world/ai-chat.ts for world app model requests.');
  process.exit(1);
}

console.log('World app API boundary: pass (chatGenerate -> generateRaw; no MVU write or host chat send path).');

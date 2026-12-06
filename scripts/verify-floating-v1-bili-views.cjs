const fs = require('node:fs');

const source = fs.readFileSync('src/前端悬浮球V1/modules/world/bili.ts', 'utf8');
const match = source.match(/function formatBiliViews\(value: string\): string \{([\s\S]*?)\n\}/);
if (!match) throw new Error('formatBiliViews must exist as the display-only legacy value normalizer');

const formatBiliViews = new Function('value', match[1]);
const packed = '56.4w_views_4510comments_38910likes_34120favs_tags: challenge_description: prank';
const legacyValue = packed;

function assertEqual(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

assertEqual(formatBiliViews(packed), '56.4w', 'packed serialized video metadata should display only its views prefix');
assertEqual(formatBiliViews('89.2w_views_7891comments_tags: parody'), '89.2w', 'packed value with another count should be normalized');
assertEqual(formatBiliViews('890_views_451comments_tags: parody'), '890', 'packed value without a unit should be normalized');
assertEqual(formatBiliViews('12.3万'), '12.3万', 'ordinary Chinese-unit value should remain intact');
assertEqual(formatBiliViews('890'), '890', 'ordinary integer value should remain intact');
assertEqual(formatBiliViews('5.6w'), '5.6w', 'ordinary Latin-unit value should remain intact');
assertEqual(formatBiliViews(packed), '56.4w', 'formatting must not require rewriting the legacy source value');
assertEqual(legacyValue, packed, 'legacy source value must remain untouched');

if (/\$\{esc\(v\.views\)\}|\$\{v\.views\}/.test(source)) throw new Error('video card and detail views must not render stored values directly');
if (!/formatBiliViews\(v\.views\)/.test(source) || !/formatBiliViews\(r\.views\)/.test(source)) {
  throw new Error('video cards, detail, ranking, recommendations, and context must use the display normalizer');
}

console.log('PASS Bilibili legacy views display normalization');

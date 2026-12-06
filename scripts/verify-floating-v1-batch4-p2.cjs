const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', '前端悬浮球V1');

function read(rel) {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

function loadTsModule(rel, deps = {}, globals = {}) {
  const full = path.join(SRC, rel);
  const code = fs.readFileSync(full, 'utf8');
  const compiled = ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  const ctx = vm.createContext({
    module: mod,
    exports: mod.exports,
    require: id => {
      if (Object.prototype.hasOwnProperty.call(deps, id)) return deps[id];
      throw new Error(`Unexpected require('${id}') in ${rel}`);
    },
    console,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    RegExp,
    JSON,
    ...globals,
  });
  vm.runInContext(compiled, ctx, { filename: full });
  return mod.exports;
}

// 1. body-parts.ts: 左右手 = both, 外套/内衣/配饰 mapped
{
  const bp = loadTsModule('lib/body-parts.ts');
  assert.equal(bp.parsePart('左右手').side, 'both', '左右手 must be side=both');
  assert.equal(bp.parsePart('左右耳').side, 'both', '左右耳 must be side=both');
  assert.equal(bp.parsePart('左手').side, 'left', '左手 must be side=left');
  assert.equal(bp.parsePart('右手').side, 'right', '右手 must be side=right');
  assert.equal(bp.parsePart('外套').slots.includes('chest'), true, '外套 must map to chest');
  assert.equal(bp.parsePart('内衣').slots.includes('chest'), true, '内衣 must map to chest');
  assert.equal(bp.parsePart('配饰').slots.includes('head'), true, '配饰 must map to head');
}

// 2. world-clock.ts: Day 31 support + MVU [val, desc] tuple unwrap
{
  const mem = new Map();
  const worldStoreMock = {
    readWorldRaw: k => (mem.has(k) ? mem.get(k) : null),
    readWorldJson: (k, def) => (mem.has(k) ? JSON.parse(mem.get(k)) : def),
    writeWorldJson: (k, v) => { mem.set(k, JSON.stringify(v)); return true; },
    hasPendingWorldWrite: () => false,
  };
  const fakeWin = {
    __thStatusBarData: {
      getCurrentData: () => ({
        世界信息: {
          日期: ['2026年1月31日', '当前游戏日期'],
          时间: ['18:30', '当前时刻'],
          天气: ['晴转多云', '天气'],
          当前地点: ['云海广场', '地点'],
        },
      }),
    },
  };
  const clock = loadTsModule('lib/world/world-clock.ts', { './world-store': worldStoreMock }, { window: fakeWin, globalThis: fakeWin });
  const parsed = clock.parseStoryTime('1月31日 18时');
  assert.equal(parsed.month, 1);
  assert.equal(parsed.day, 31, 'parseStoryTime must preserve real Gregorian day 31');
  assert.equal(clock.setWorldClock({ year: 2026, month: 12, day: 31 }).day, 31, 'setWorldClock allows day 31 in 31-day months');
  assert.equal(clock.setWorldClock({ year: 2026, month: 2, day: 31 }).day, 28, 'setWorldClock clamps Feb to 28 in non-leap years');
  assert.equal(clock.setWorldClock({ year: 2024, month: 2, day: 31 }).day, 29, 'setWorldClock clamps Feb to 29 in leap years');
  assert.equal(clock.setWorldClock({ year: 2026, month: 4, day: 31 }).day, 30, 'setWorldClock clamps 30-day months to 30');
  const u = clock.readUnifiedWorldTime();
  assert.equal(u.date, '2026年1月31日', 'MVU [val, desc] tuple must be unwrapped and preserve verbatim date');
  assert.equal(u.time, '18:30', 'MVU [val, desc] tuple must be unwrapped for time');
  assert.equal(u.weather, '晴转多云', 'MVU [val, desc] tuple must be unwrapped for weather');
  assert.equal(u.location, '云海广场', 'MVU [val, desc] tuple must be unwrapped for location');
}

// 3. wallet-store.ts: MVU [val, desc] tuple unwrap
{
  const mem = new Map();
  const worldStoreMock = {
    readWorldJson: (k, def) => (mem.has(k) ? JSON.parse(mem.get(k)) : def),
    writeWorldJson: (k, v) => { mem.set(k, JSON.stringify(v)); return true; },
  };
  const fakeWin = {
    __thStatusBarData: {
      getCurrentData: () => ({
        主角: { 金钱: [2560.5, '当前携带灵石'] },
      }),
    },
  };
  const wallet = loadTsModule('lib/world/wallet-store.ts', { './world-store': worldStoreMock }, { window: fakeWin, globalThis: fakeWin });
  const snap = wallet.readMvuMoneySnapshot();
  assert.ok(snap, 'wallet snapshot should resolve from MVU tuple');
  assert.equal(snap.raw, '2560.5');
  assert.equal(snap.amount, 2560.5);
}

// 4. IME composition guards across 4 search apps
for (const file of [
  'modules/world/forum.ts',
  'modules/world/xmly.ts',
  'modules/world/theater.ts',
  'modules/world/cal.ts',
]) {
  const src = read(file);
  assert.match(src, /isComposing/, `${file} must guard search input against IME isComposing`);
  assert.match(src, /compositionend/, `${file} must listen to compositionend for IME commit`);
}

// 5. cal.ts & diary.ts unified clock + exact birthday boundary
{
  const calSrc = read('modules/world/cal.ts');
  assert.match(calSrc, /function matchesBirthday\(/, 'cal.ts must use exact boundary matchesBirthday helper');
  assert.match(calSrc, /readUnifiedWorldTime/, 'cal.ts must read unified world time');
  const diarySrc = read('modules/world/diary.ts');
  assert.match(diarySrc, /readUnifiedWorldTime/, 'diary.ts must read unified world time');
}

// 6. Dead file deleted, retired weibo copy cleaned, evolution pulse gate & world-app dead handler cleaned
{
  assert.equal(
    fs.existsSync(path.join(SRC, 'lib/world/world-writer-persona.ts')),
    false,
    'dead world-writer-persona.ts must be deleted',
  );
  const apg = read('lib/world/action-prompt-guidance.ts');
  assert.doesNotMatch(apg, /微博、论坛/, 'action-prompt-guidance.ts must not mention retired weibo');
  const fest = read('lib/world/festival-table.ts');
  assert.doesNotMatch(fest, /微博与灵网/, 'festival-table.ts must not mention retired weibo');
  const evo = read('modules/world/evolution.ts');
  assert.match(evo, /getPulseConfig\(\)\.bgAutoMode/, 'evolution.ts must check bgAutoMode before open-time auto-advance');
  assert.doesNotMatch(evo, /扩散到微博与微信/, 'evolution.ts ripple desc must not mention retired weibo');
  const wa = read('modules/world/world-app.ts');
  assert.doesNotMatch(wa, /data-world-pulse/, 'world-app.ts must not keep dead [data-world-pulse] handler');
  const wx = read('modules/world/wechat.ts');
  assert.match(wx, /listChats\(\)\.find\(/, 'wechat.ts createFromPicks must reuse existing single chat');
  const tb = read('modules/world/taobao.ts');
  assert.match(tb, /thw-tb-cartrow-img[\s\S]*safeCssUrl\(c\.img\)/, 'taobao.ts cart row must render safeCssUrl(c.img)');
  const setSrc = read('modules/world/settings-app.ts');
  assert.match(setSrc, /max="31"[^>]*thw-set-clk-d/, 'settings-app.ts clock day input aligns with Gregorian calendar');
  assert.match(setSrc, /RETIRED_AUTO_APPS/, 'settings-app.ts healthPanel must exclude retired auto agents');
}

// 7. CSS cleanup & docs freshness
{
  const css04 = read('styles/04-panels-and-shell.css');
  const c7Start = css04.indexOf('C7.');
  const c8Start = css04.indexOf('C8.');
  assert.ok(c7Start > 0 && c8Start > c7Start);
  const c7Slice = css04.slice(c7Start, c8Start);
  assert.doesNotMatch(c7Slice, /#6366f1|#4338ca|99,\s*102,\s*241/, '04-panels-and-shell.css C7 must not leak indigo');

  const styleDir = path.join(SRC, 'styles');
  const totalImp = fs.readdirSync(styleDir)
    .filter(f => f.endsWith('.css'))
    .reduce((n, f) => n + (fs.readFileSync(path.join(styleDir, f), 'utf8').match(/!important/g) || []).length, 0);
  assert.ok(totalImp <= 480, `styles/*.css !important should drop significantly after dead CSS pruning (got ${totalImp})`);

  const readme = read('README.md');
  const guide = read('使用文档.md');
  assert.doesNotMatch(readme, /PROGRESS\.md/, 'README.md must not link deleted PROGRESS.md');
  assert.doesNotMatch(guide, /PROGRESS\.md/, '使用文档.md must not link deleted PROGRESS.md');
  assert.match(readme, /15 个/, 'README.md must reflect 15 converged desktop apps');
  assert.match(guide, /15 个/, '使用文档.md must reflect 15 converged desktop apps');
}

// 8. Final edge-item polish checks (config protection, map export, eco/prompt tails, dead listeners, tag refresh, map idle rAF)
{
  const wApi = read('lib/world/world-api.ts');
  assert.match(wApi, /const mainOnly\s*=/, 'world-api mirrorWorldPresetsToMain must preserve main-panel-only presets');

  const initMgr = read('modules/init-manager.ts');
  assert.match(initMgr, /prevKeys\.has\(name\)/, 'init-manager importFullPack must preserve existing local API keys when imported key is empty');

  const cfg = read('lib/config.ts');
  const wStore = read('lib/world/world-store.ts');
  assert.match(cfg, /_th_map_custom_nodes_v1/, 'config.ts INIT_LS_KEYS.mapKeys must include _th_map_custom_nodes_v1');
  assert.match(wStore, /_th_map_custom_nodes_v1/, 'world-store.ts getWorldStorageKeys must include _th_map_custom_nodes_v1');

  const redSrc = read('modules/world/red.ts');
  const thrSrc = read('modules/world/theater.ts');
  assert.doesNotMatch(redSrc, /【高利用率】/, 'red.ts must not hardcode uneditable 【高利用率】 runtime suffix');
  assert.doesNotMatch(thrSrc, /【高利用率】/, 'theater.ts must not hardcode uneditable 【高利用率】 runtime suffix');

  const biliSrc = read('modules/world/bili.ts');
  assert.match(biliSrc, /async function genPersona[\s\S]{0,900}ecoDirective\(\)/, 'bili.ts genPersona must include ecoDirective()');

  const pulseSrc = read('lib/world/world-pulse.ts');
  assert.match(pulseSrc, /buildPulseEcoDirective/, 'world-pulse.ts must inject eco directive');

  const sbi = read('status-bar-init.ts');
  assert.doesNotMatch(sbi, /qs\('\.th-btn-(?:events|dlcs|stash)'\)/, 'status-bar-init.ts must not retain dead removed-button listeners');

  const tagMgr = read('modules/tag-manager.ts');
  assert.match(tagMgr, /\.th-stash-kind-tab\.active/, 'tag-manager.ts must query .th-stash-kind-tab.active');

  const mapModal = read('modules/world/map-modal.ts');
  assert.match(mapModal, /function ensureLoop\(rt: MapRT\)/, 'map-modal.ts must use demand-driven ensureLoop');
  assert.match(mapModal, /if \(moving\) rt\.rafId = __win\.requestAnimationFrame/, 'map-modal.ts must stop rAF when map is idle');
}

console.log('PASS batch4 P2 regression verification');

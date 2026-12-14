const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const v1 = path.join(root, 'src', '前端悬浮球V1');
const read = rel => fs.readFileSync(path.join(v1, rel), 'utf8');

function transpile(rel) {
  const src = read(rel);
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
}

// 1. Structural assertions across Shell.vue, WorldSnapshotCard.vue, appearance-settings.ts, status-bar-init.ts, world-store.ts
{
  const shell = read('Shell.vue');
  const card = read('components/WorldSnapshotCard.vue');
  const scss = read('components/world-snapshot-card.scss');
  const ap = read('modules/appearance-settings.ts');
  const sbi = read('status-bar-init.ts');
  const ws = read('lib/world/world-store.ts');

  assert.ok(shell.includes("import WorldSnapshotCard, { type SnapResizeDir } from './components/WorldSnapshotCard.vue';"), 'Shell.vue must import WorldSnapshotCard');
  assert.ok(shell.includes('<Teleport v-if="effectiveSnapDock === \'message\' && inlineHostEl" :to="inlineHostEl">'), 'Shell.vue must Teleport inline snapshot card into last message host');
  assert.ok(shell.includes('<Teleport v-if="effectiveSnapDock === \'qr\' && qrPopHostEl" :to="qrPopHostEl">'), 'Shell.vue must Teleport QR snapshot card into QR popup host');
  assert.ok(shell.includes("if (effectiveSnapDock.value !== 'hover') return;"), 'Shell.vue reviewEnter/reviewLeave must suppress floating hover card when docked elsewhere');
  assert.ok(shell.includes("window.addEventListener('th-snapshot-dirty', scheduleSnapshotRefresh);"), 'Shell.vue must auto-refresh docked snapshot card on th-snapshot-dirty');

  assert.ok(card.includes('data-swipe-ignore="true"'), 'WorldSnapshotCard must guard against SillyTavern touch swipe');
  assert.ok(card.includes('v-if="dockMode === \'message\'"'), 'WorldSnapshotCard must support inline message mode controls');
  assert.ok(card.includes('v-show="dockMode !== \'message\' || inlineOpen"'), 'WorldSnapshotCard must toggle body visibility in message mode');
  assert.ok(scss.includes('.th-fab-snap.is-inline'), 'world-snapshot-card.scss must define inline message styles');
  assert.ok(scss.includes('.th-fab-snap.is-qr-pop'), 'world-snapshot-card.scss must define QR popover styles');
  assert.ok(scss.includes('.th-snap-qr-btn'), 'world-snapshot-card.scss must define QR bar button styles');

  assert.ok(ap.includes('data-ap-snapdock="hover"'), 'appearance-settings must expose hover option');
  assert.ok(ap.includes('data-ap-snapdock="qr"'), 'appearance-settings must expose qr option');
  assert.ok(ap.includes('data-ap-snapdock="message"'), 'appearance-settings must expose message option');
  assert.ok(ap.includes('saveWorldConfig({ snapDock: v })'), 'appearance-settings must persist snapDock to world config');

  assert.ok(sbi.includes("window.dispatchEvent(new CustomEvent('th-snapshot-dirty'))"), 'status-bar-init render must dispatch th-snapshot-dirty');

  assert.ok(ws.includes("snapDock: 'message'"), 'DEFAULT_WORLD_CONFIG.snapDock must default to message');
  assert.ok(ws.includes('fabBallVisible: false'), 'DEFAULT_WORLD_CONFIG.fabBallVisible must default to false (hidden)');
  assert.ok(ws.includes('snapInlineOpen: true'), 'DEFAULT_WORLD_CONFIG.snapInlineOpen must default to true (expanded)');
}

// 2. Runtime behavior test of lib/snap-dock.ts with a minimal mock DOM (hover / qr / message + fallback + cleanup)
{
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', 'window', transpile('lib/snap-dock.ts'));
  fn(() => ({}), mod, mod.exports, {});
  const { createSnapDockController, normalizeSnapDock, nextSnapDockMode } = mod.exports;

  assert.equal(normalizeSnapDock('qr'), 'qr');
  assert.equal(normalizeSnapDock('message'), 'message');
  assert.equal(normalizeSnapDock('unknown'), 'hover');
  assert.equal(nextSnapDockMode('hover'), 'qr');
  assert.equal(nextSnapDockMode('qr'), 'message');
  assert.equal(nextSnapDockMode('message'), 'hover');

  // Minimal DOM mock for mounting/unmounting verification
  class FakeEl {
    constructor(tag, id = '') {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.className = '';
      this.attrs = {};
      this.style = {};
      this.hidden = false;
      this.children = [];
      this.parentElement = null;
      this.listeners = {};
      this.textContent = '';
      this.classList = {
        _set: new Set(),
        add: c => this.classList._set.add(c),
        remove: c => this.classList._set.delete(c),
        contains: c => this.classList._set.has(c),
        toggle: (c, f) => (f ? this.classList._set.add(c) : this.classList._set.delete(c)),
      };
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc.body || cur === doc.documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    append(...nodes) {
      for (const n of nodes) {
        if (n.parentElement) n.remove();
        n.parentElement = this;
        this.children.push(n);
      }
    }
    appendChild(n) { this.append(n); return n; }
    prepend(n) {
      if (n.parentElement) n.remove();
      n.parentElement = this;
      this.children.unshift(n);
    }
    remove() {
      if (!this.parentElement) return;
      const arr = this.parentElement.children;
      const i = arr.indexOf(this);
      if (i >= 0) arr.splice(i, 1);
      this.parentElement = null;
    }
    addEventListener(t, cb) { (this.listeners[t] ||= []).push(cb); }
    click() { (this.listeners.click || []).forEach(cb => cb({ preventDefault() {}, stopPropagation() {} })); }
    getBoundingClientRect() { return { top: 680, height: 32, width: 100 }; }
    querySelector(sel) {
      if (sel === '.mes_block') return this.children.find(c => c.className.includes('mes_block')) || null;
      if (sel === ':scope > .qr--buttons') return this.children.find(c => c.className.includes('qr--buttons')) || null;
      return null;
    }
    querySelectorAll(sel) {
      if (sel === ':scope > .mes') return this.children.filter(c => c.className.includes('mes'));
      return [];
    }
  }

  const byId = new Map();
  const findById = (node, id) => {
    if (!node) return null;
    if (node.id === id) return node;
    for (const c of node.children || []) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  };
  const doc = {
    documentElement: new FakeEl('html'),
    body: new FakeEl('body'),
    createElement: tag => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    getElementById: id => {
      const hit = byId.get(id);
      if (hit && hit.isConnected) return hit;
      return findById(doc.body, id);
    },
    querySelectorAll: () => [],
  };
  doc.documentElement.append(doc.body);

  const chat = new FakeEl('div', 'chat');
  doc.body.append(chat);
  byId.set('chat', chat);

  const sendForm = new FakeEl('form', 'send_form');
  const qrBar = new FakeEl('div', 'qr--bar');
  const qrButtons = new FakeEl('div');
  qrButtons.className = 'qr--buttons';
  qrBar.append(qrButtons);
  sendForm.append(qrBar);
  doc.body.append(sendForm);
  byId.set('send_form', sendForm);
  byId.set('qr--bar', qrBar);

  let latestState = null;
  let qrToggleCount = 0;
  const fakeWin = {
    document: doc,
    innerHeight: 800,
    requestAnimationFrame: cb => { cb(); return 1; },
    cancelAnimationFrame: () => {},
  };

  const ctrl = createSnapDockController(fakeWin, {
    onStateChange: st => { latestState = st; },
    onQrToggle: () => { qrToggleCount++; },
  });

  // Case A: message mode with 0 messages -> graceful fallback to hover
  ctrl.setMode('message');
  assert.equal(latestState.requested, 'message');
  assert.equal(latestState.effective, 'hover', 'empty chat must fall back to hover');
  assert.equal(latestState.inlineHost, null);

  // Case B: add 2 messages -> mounts into last message .mes_block
  const mes1 = new FakeEl('div'); mes1.className = 'mes';
  const blk1 = new FakeEl('div'); blk1.className = 'mes_block'; mes1.append(blk1);
  const mes2 = new FakeEl('div'); mes2.className = 'mes';
  const blk2 = new FakeEl('div'); blk2.className = 'mes_block'; mes2.append(blk2);
  chat.append(mes1, mes2);
  ctrl.refreshMount();
  assert.equal(latestState.effective, 'message');
  assert.ok(latestState.inlineHost && blk2.lastElementChild === latestState.inlineHost, 'inline host must append to last .mes_block');
  assert.equal(latestState.inlineHost.getAttribute('data-swipe-ignore'), 'true');

  // Case C: switch to qr mode -> removes inline host, prepends QR button into #qr--bar .qr--buttons, toggles on click
  ctrl.setMode('qr');
  assert.equal(latestState.effective, 'qr');
  assert.equal(blk2.children.length, 0, 'switching away from message must remove inline host');
  assert.equal(qrButtons.children.length, 1, 'QR button must mount inside #qr--bar .qr--buttons');
  assert.ok(latestState.qrPopHost && latestState.qrPopHost.isConnected, 'QR popup host must mount on body');
  qrButtons.children[0].click();
  assert.equal(qrToggleCount, 1, 'clicking QR button must invoke onQrToggle');

  // Case C2: hidden #qr--bar falls back to #th-snap-qr-fallback inside #send_form (never traps button)
  qrBar.style.display = 'none';
  ctrl.refreshMount();
  assert.equal(latestState.effective, 'qr', 'hidden #qr--bar must fall back to #send_form bar');
  assert.ok(doc.getElementById('th-snap-qr-fallback')?.children?.length === 1, 'fallback bar inside #send_form must hold QR button');
  qrBar.style.display = '';
  ctrl.refreshMount();
  assert.equal(doc.getElementById('th-snap-qr-fallback'), null, 'fallback bar must be removed once #qr--bar becomes visible again');

  // Case D: switch back to hover & dispose -> cleans all injected DOM nodes
  ctrl.setMode('hover');
  assert.equal(latestState.effective, 'hover');
  assert.equal(qrButtons.children.length, 0, 'switching back to hover must remove QR button');
  ctrl.dispose();
}

// 4. Permanent anti-regression guard: verify every relative named value import in all .vue SFCs is actually exported by target .ts
{
  const vueFiles = [];
  const walk = dir => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name.endsWith('.vue')) vueFiles.push(full);
    }
  };
  walk(v1);
  assert.ok(vueFiles.length >= 2, 'expected Shell.vue and WorldSnapshotCard.vue');
  for (const vf of vueFiles) {
    const src = fs.readFileSync(vf, 'utf8');
    const scriptMatch = src.match(/<script\b[^>]*>([\s\S]*?)<\/script>/);
    if (!scriptMatch) continue;
    const importRe = /import\s+(?!type\s)\{([^}]*)\}\s+from\s+['"](\.[^'"]+)['"]/g;
    for (const m of scriptMatch[1].matchAll(importRe)) {
      const spec = m[2];
      const base = path.resolve(path.dirname(vf), spec);
      const targetFile = ['.ts', '.js', '/index.ts'].map(ext => base + ext).find(p => fs.existsSync(p));
      if (!targetFile) continue;
      const targetSrc = fs.readFileSync(targetFile, 'utf8');
      const names = m[1]
        .split(',')
        .map(s => s.trim())
        .filter(s => s && !s.startsWith('type '))
        .map(s => s.split(/\s+as\s+/)[0].trim());
      for (const sym of names) {
        const exported =
          new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function|const|let|var|class|enum)\\s+${sym}\\b`).test(targetSrc) ||
          new RegExp(`\\bexport\\s*\\{[\\s\\S]*?\\b${sym}\\b[\\s\\S]*?\\}`).test(targetSrc);
        assert.ok(exported, `${path.relative(root, vf)} imports missing export "${sym}" from ${spec}`);
      }
    }
  }
}

// 5. Teleported snapshot theme & P0 contract anti-regression guards
{
  const css04 = read('styles/04-panels-and-shell.css');
  assert.ok(!/\.th-fab-dock\s+\.th-fab-snap/.test(css04), '04-panels-and-shell.css must not lock .th-fab-snap theme rules behind .th-fab-dock');
  assert.ok(!/body:has\(\.th-modal-overlay/.test(css04), '04-panels-and-shell.css must use body.th-modal-open instead of body:has(...)');
  const contracts = read('lib/world/action-contracts.ts');
  assert.ok(/red:\s*array\(oneOfFields\(\{[\s\S]{0,160}body:\s*text/.test(contracts), 'social.pulse.red contract must accept body');
  assert.ok(/lore:\s*object\(/.test(contracts), 'world.pulse contract must include lore');
  const tailDisp = read('lib/world/tail-display.ts');
  assert.ok(tailDisp.includes('.th-snap-inline-host'), 'tail-display OWNED_UI_SEL must exclude .th-snap-inline-host');
  // 6. Live-test regression guards (appearance root class, topbar icon unification, stash 5-row grid, initial WB auto-seed)
  const apSrc = read('modules/appearance-settings.ts');
  assert.ok(apSrc.includes('return `<div class="th-ap">'), 'appearance-settings renderBody root class must be .th-ap');
  assert.ok(!apSrc.includes('.th-ap-wrap'), 'appearance-settings listeners must not guard against non-existent .th-ap-wrap');
  const shellSrc = read('Shell.vue');
  assert.ok(shellSrc.includes('stripFa(extractStatusBarBody())'), 'Shell.vue must convert status-bar.html FA icons via stripFa for unified Lucide icons and non-blank treasure-chest');
  assert.ok(/\.th-stash-modal\s*>\s*\.th-asset-hub-bar\s*\{[\s\S]*?grid-column:\s*1\s*\/\s*-1/.test(css04), 'stash modal must span .th-asset-hub-bar across full top row');
  const initMgr = read('modules/init-manager.ts');
  const managedModal = read('modules/managed-modal.ts');
  const sbInit = read('status-bar-init.ts');
  assert.ok(initMgr.includes('export function autoSeedInitialWorldbookData()'), 'init-manager must export autoSeedInitialWorldbookData');
  assert.ok(managedModal.includes('await autoSeedInitialWorldbookData()'), 'openManagedModal must await autoSeedInitialWorldbookData');
  assert.ok(sbInit.includes('void autoSeedInitialWorldbookData()'), 'setupStatusBar must trigger autoSeedInitialWorldbookData');
}

console.log('PASS floating-v1 snap-dock multi-mount verified');

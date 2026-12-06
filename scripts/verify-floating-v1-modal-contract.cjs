const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ui = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/lib/world/ui-kit.ts'), 'utf8');
const phone = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/lib/world/phone-shell.ts'), 'utf8');

const checks = [
  ['dialog stack', ui, /const _dialogs: HTMLElement\[\] = \[\]/],
  ['opener focus restore', ui, /const opener = active && active !== __doc\.body/],
  ['escape cancellation', ui, /e\.key === 'Escape'/],
  ['tab focus loop', ui, /e\.key !== 'Tab'/],
  ['backdrop cancellation', ui, /event\.target === overlay/],
  ['idempotent close', ui, /if \(settled\) return/],
  ['drag RAF', phone, /host\.requestAnimationFrame\(apply\)/],
  ['visual viewport clamp', phone, /host\.visualViewport/],
  ['pointer cancel cleanup', phone, /pointercancel/],
  ['window blur cleanup', phone, /host\.addEventListener\('blur'/],
];

const failed = checks.filter(([, source, pattern]) => !pattern.test(source));
if (failed.length) {
  console.error(`modal/drag contract failed: ${failed.map(([name]) => name).join(', ')}`);
  process.exit(1);
}
const assert = require('node:assert/strict');
const ts = require('typescript');
const vm = require('node:vm');
const host = fs.readFileSync(path.join(root, 'src/前端悬浮球V1/status-bar-init.ts'), 'utf8');
const parsed = ts.createSourceFile('status-bar-init.ts', host, ts.ScriptTarget.Latest, true);
const watchFocus = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'watchModal2Focus');
const listeners = new Map();
const modal = { addEventListener: (key, listener) => listeners.set(key, listener), removeEventListener: key => listeners.delete(key) };
const body = {};
let callback, disconnected = false, nestedDialog = false;
const focused = [];
const scope = {
  _modal2FocusCleanup: null,
  qs2: selector => selector === '.th-modal-2' ? modal : body,
  captureModalFocus: () => ({ id: 'opener' }),
  _modal2OverlayVisible: () => true,
  __doc: { body, activeElement: body, querySelector: () => nestedDialog ? {} : null },
  focusModal2: target => focused.push(target),
  MutationObserver: class { constructor(fn) { callback = fn; } observe() {} disconnect() { disconnected = true; } },
};
vm.createContext(scope);
vm.runInContext(ts.transpileModule(watchFocus.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, scope);
scope.watchModal2Focus();
listeners.get('focusin')();
callback();
assert.equal(focused[0].id, 'opener', 'a lost focus after rerender must restore its prior logical control');
scope.__doc.activeElement = { isConnected: true };
callback();
assert.equal(focused.length, 1, 'live focused controls must retain cursor and selection');
scope.__doc.activeElement = body;
nestedDialog = true;
callback();
assert.equal(focused.length, 1, 'nested dialogs own their focus');
scope._modal2FocusCleanup();
assert(disconnected && !listeners.size && scope._modal2FocusCleanup === null, 'close and unload must disconnect focus observation');

async function verifyUiKitLifecycle() {
  let nextId = 0;
  const timers = new Map(), frames = new Map(), lateCallbacks = [];
  let mounted = true;
  const doc = { activeElement: null };
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.children = []; this.attrs = new Map(); this.events = new Map();
      this.style = {}; this.className = ''; this.parentElement = null; this.value = ''; this.ownerDocument = doc;
      this.classList = { add: name => { if (!this.className.split(' ').includes(name)) this.className += ` ${name}`; },
        remove: name => { this.className = this.className.split(' ').filter(value => value !== name).join(' '); },
        contains: name => this.className.split(' ').includes(name) };
    }
    get isConnected() { return this === doc.body || !!this.parentElement?.isConnected; }
    setAttribute(key, value) { this.attrs.set(key, String(value)); }
    getAttribute(key) { return this.attrs.get(key) ?? null; }
    hasAttribute(key) { return this.attrs.has(key); }
    appendChild(child) { child.remove(); this.children.push(child); child.parentElement = this; return child; }
    remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; }
    addEventListener(name, callback) { if (!this.events.has(name)) this.events.set(name, []); this.events.get(name).push(callback); }
    contains(target) { return target === this || this.children.some(child => child.contains(target)); }
    focus() { doc.activeElement = this; }
    select() {}
    matches(selector) {
      const classes = [...selector.matchAll(/\.([\w-]+)/g)].map(match => match[1]);
      const attrs = [...selector.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)];
      return classes.every(name => this.classList.contains(name)) && attrs.every(([, key, value]) =>
        value === undefined ? this.hasAttribute(key) : this.getAttribute(key) === value);
    }
    querySelectorAll(selector) {
      const all = this.children.flatMap(child => [child, ...child.querySelectorAll('*')]);
      return all.filter(child => selector.split(',').some(part => child.matches(part)));
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    set innerHTML(value) {
      this.children.forEach(child => { child.parentElement = null; }); this.children = [];
      for (const match of value.matchAll(/<(div|button|input|textarea|span|svg)\b([^>]*)>/g)) {
        const child = new Element(match[1]);
        for (const attr of match[2].matchAll(/([\w-]+)="([^"]*)"/g)) {
          if (attr[1] === 'class') child.className = attr[2];
          else child.setAttribute(attr[1], attr[2]);
        }
        this.appendChild(child);
      }
    }
  }
  doc.body = new Element('body'); doc.activeElement = doc.body;
  doc.createElement = tag => new Element(tag);
  doc.querySelectorAll = selector => doc.body.querySelectorAll(selector);
  doc.querySelector = selector => doc.body.querySelector(selector);
  const wrapper = new Element(); wrapper.className = 'th-status-wrapper'; wrapper.setAttribute('data-th-id', 'fixture-owner'); doc.body.appendChild(wrapper);
  const portal = (className, owner) => {
    const el = new Element(); el.className = className; el.setAttribute('data-th-portal', '1');
    if (owner) el.setAttribute('data-th-owner', owner);
    doc.body.appendChild(el); return el;
  };
  const legacyToast = portal('th-toast-host');
  const legacyDialog = portal('th-dlg-overlay'); let legacyValue = 'pending';
  legacyDialog.__cancelValue = false; legacyDialog.__resolve = value => { legacyValue = value; };
  const otherOwner = portal('th-toast-host', 'other-instance');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(ui, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, require: () => ({ __doc: doc, __body: doc.body, _wrapperId: 'fixture-owner', gw: () => mounted ? wrapper : null,
      esc: value => String(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`) }),
    setTimeout: callback => { const id = ++nextId; timers.set(id, callback); lateCallbacks.push(callback); return id; },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: callback => { const id = ++nextId; frames.set(id, callback); lateCallbacks.push(callback); return id; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  exports.initUiKit();
  assert(!legacyToast.isConnected && !legacyDialog.isConnected && legacyValue === false, 'single-wrapper migration clears only legacy V1 portals and cancels old decisions');
  assert(otherOwner.isConnected, 'another instance must retain its owned portals');
  for (let i = 0; i < 5; i++) exports.thToast(`queued-${i}`, 'error');
  const confirm = exports.thConfirm();
  const prompt = exports.thPrompt();
  const choose = exports.thChoose({ options: [{ value: 'yes', label: 'Yes' }] });
  const alert = exports.thAlert();
  const oldConfirm = doc.querySelector('.th-dlg-overlay[data-th-owner="fixture-owner"] .th-dlg-ok') ||
    doc.querySelector('.th-dlg-overlay[data-th-owner="fixture-owner"]').querySelector('.th-dlg-ok');
  exports.disposeUiKit();
  assert.deepEqual(await Promise.all([confirm, prompt, choose, alert]), [false, null, null, undefined], 'unload cancels every in-flight dialog rather than leave promises pending');
  assert(!doc.querySelector('.th-toast-host[data-th-owner="fixture-owner"]') && !doc.querySelector('.th-dlg-overlay[data-th-owner="fixture-owner"]'), 'unload removes owned toast and dialog portals');
  assert.equal(timers.size + frames.size, 0, 'unload cancels all UI timers and animation frames');
  assert(otherOwner.isConnected, 'dispose must not remove another instance portal');
  for (const callback of oldConfirm.events.get('click') || []) callback({});
  exports.thToast('late failure');
  for (const callback of lateCallbacks) callback();
  assert(!doc.querySelector('.th-toast-host[data-th-owner="fixture-owner"]'), 'late callbacks and errors cannot recreate a disposed host');
  exports.initUiKit();
  for (const callback of [...lateCallbacks]) callback();
  assert(!doc.querySelector('.th-toast-host[data-th-owner="fixture-owner"]'), 'previous epoch callbacks remain inert after remount');
  exports.thToast('fresh lifecycle');
  assert(doc.querySelector('.th-toast-host[data-th-owner="fixture-owner"]'), 'new lifecycle can show new notifications');
  exports.disposeUiKit();
  const secondWrapper = new Element(); secondWrapper.className = 'th-status-wrapper'; doc.body.appendChild(secondWrapper);
  const ambiguousLegacy = portal('th-toast-host');
  exports.initUiKit();
  assert(ambiguousLegacy.isConnected, 'migration must not guess ownership when multiple wrappers coexist');
  secondWrapper.remove();
  exports.initUiKit();
  assert(!ambiguousLegacy.isConnected, 'single-wrapper migration can retire remaining unowned legacy portal');
  exports.disposeUiKit();
  mounted = false;
  exports.initUiKit();
  assert.equal(await exports.thConfirm(), false, 'missing wrapper immediately cancels confirm');
  assert.equal(await exports.thPrompt(), null, 'missing wrapper immediately cancels prompt');
  assert.equal(await exports.thChoose({ options: [] }), null, 'missing wrapper immediately cancels choices');
}

verifyUiKitLifecycle().then(() => console.log(`modal/drag contract: ok (${checks.length} checks + owned UI lifecycle)`))
  .catch(error => { console.error(error); process.exitCode = 1; });

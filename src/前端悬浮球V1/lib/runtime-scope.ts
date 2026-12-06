export type Cleanup = () => void | Promise<void>;

export type RequestEpoch = {
  chatId: string;
  appId: string;
  viewInstanceId: string;
  requestEpoch: number;
  requestId: string;
};

export type StaleDiagnostic = {
  requestId: string;
  appId: string;
  status: 'stale' | 'cancelled' | 'disposed';
  reason: string;
  timestamp: number;
};

const diagnostics: StaleDiagnostic[] = [];
const DIAGNOSTIC_LIMIT = 200;
let idSeed = 0;

function nextId(prefix: string): string {
  idSeed = (idSeed + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}-${idSeed.toString(36)}`;
}

function safeId(value: unknown, fallback: string): string {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, 160) : fallback;
}

export function recordStaleDiagnostic(entry: Omit<StaleDiagnostic, 'timestamp'>): void {
  diagnostics.push({ ...entry, timestamp: Date.now() });
  if (diagnostics.length > DIAGNOSTIC_LIMIT) diagnostics.splice(0, diagnostics.length - DIAGNOSTIC_LIMIT);
}

export function getStaleDiagnostics(): readonly StaleDiagnostic[] {
  return diagnostics.map(entry => ({ ...entry }));
}

export function createRequestEpoch(chatId: string, appId: string, viewInstanceId: string, requestEpoch: number): RequestEpoch {
  return { chatId, appId, viewInstanceId, requestEpoch, requestId: nextId('req') };
}

export class RuntimeScope {
  private disposed = false;
  private readonly cleanups = new Set<Cleanup>();
  private readonly children = new Set<RuntimeScope>();

  constructor(public readonly name: string, parent?: RuntimeScope) {
    if (parent) this.addCleanup(parent.addCleanup(() => this.dispose()));
  }

  get isDisposed(): boolean { return this.disposed; }

  addCleanup(cleanup: Cleanup): () => void {
    if (this.disposed) {
      void Promise.resolve().then(cleanup).catch(() => undefined);
      return () => undefined;
    }
    this.cleanups.add(cleanup);
    return () => this.cleanups.delete(cleanup);
  }

  /** Register a disposer returned by an external event bus or observer. */
  external(disposer: unknown): () => void {
    if (typeof disposer === 'function') return this.addCleanup(disposer as Cleanup);
    if (disposer && typeof (disposer as { stop?: unknown }).stop === 'function') {
      return this.addCleanup(() => (disposer as { stop: () => void }).stop());
    }
    return () => undefined;
  }

  child(name: string): RuntimeScope {
    const child = new RuntimeScope(name, this);
    this.children.add(child);
    child.addCleanup(() => { this.children.delete(child); });
    return child;
  }

  listen(target: EventTarget, type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean): void {
    target.addEventListener(type, listener, options);
    this.addCleanup(() => target.removeEventListener(type, listener, options));
  }

  timeout(callback: () => void, delay: number): number {
    const timer = typeof window !== 'undefined' ? window : globalThis;
    const handle = timer.setTimeout(() => { remove(); if (!this.disposed) callback(); }, delay) as unknown as number;
    const remove = this.addCleanup(() => timer.clearTimeout(handle));
    return handle;
  }

  interval(callback: () => void, delay: number): number {
    const timer = typeof window !== 'undefined' ? window : globalThis;
    const handle = timer.setInterval(() => { if (!this.disposed) callback(); }, delay) as unknown as number;
    this.addCleanup(() => timer.clearInterval(handle));
    return handle;
  }

  raf(callback: FrameRequestCallback): number {
    const rafHost = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
      ? window
      : null;
    if (!rafHost) {
      const handle = this.timeout(() => callback(Date.now()), 0);
      return handle;
    }
    const handle = rafHost.requestAnimationFrame(time => { remove(); if (!this.disposed) callback(time); });
    const remove = this.addCleanup(() => rafHost.cancelAnimationFrame(handle));
    return handle;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const child of Array.from(this.children)) child.dispose();
    this.children.clear();
    const pending = Array.from(this.cleanups).reverse();
    this.cleanups.clear();
    for (const cleanup of pending) {
      try { void Promise.resolve(cleanup()).catch(() => undefined); } catch { /* cleanup is isolated */ }
    }
  }
}

/**
 * Owns the host -> world -> app -> modal -> request hierarchy.  The coordinator
 * is deliberately data-only: callers still decide which business stores to
 * update, but every update can use the same current-result gate.
 */
export class RuntimeCoordinator {
  readonly host = new RuntimeScope('host');
  private world: RuntimeScope | null = null;
  private app: RuntimeScope | null = null;
  private modal: RuntimeScope | null = null;
  private current: RequestEpoch | null = null;
  private readonly activeRequests = new Map<string, RequestEpoch>();
  private epoch = 0;
  private viewInstanceId = '';
  private activeAppId = '';
  private activeViewKey = '';
  private disposed = false;

  get isDisposed(): boolean { return this.disposed; }
  get currentEpoch(): RequestEpoch | null { return this.current; }

  mountWorld(): RuntimeScope {
    if (this.disposed) throw new Error('runtime coordinator disposed');
    if (!this.world || this.world.isDisposed) this.world = this.host.child('world');
    return this.world;
  }

  openApp(appId: string, chatId: string): RuntimeScope {
    const id = safeId(appId, 'world');
    const chat = safeId(chatId, 'unknown-chat');
    this.mountWorld();
    if (this.app && !this.app.isDisposed && this.activeAppId === id && this.current?.chatId === chat) return this.app;
    this.modal?.dispose(); this.modal = null;
    this.app?.dispose();
    this.app = this.world!.child(`app:${id}`);
    this.activeAppId = id;
    this.activeViewKey = '';
    this.viewInstanceId = nextId('view');
    this.epoch += 1;
    this.current = { chatId: chat, appId: id, viewInstanceId: this.viewInstanceId, requestEpoch: this.epoch, requestId: '' };
    return this.app;
  }

  openModal(modalId = 'modal'): RuntimeScope {
    const app = this.app || this.openApp(this.activeAppId || 'world', this.current?.chatId || 'unknown-chat');
    this.modal?.dispose();
    this.modal = app.child(`modal:${safeId(modalId, 'modal')}`);
    this.epoch += 1;
    if (this.current) this.current = { ...this.current, requestEpoch: this.epoch };
    return this.modal;
  }

  syncView(appId: string, chatId: string, viewKey: string): void {
    const id = safeId(appId, 'world');
    const chat = safeId(chatId, 'unknown-chat');
    const modalName = this.modal?.name;
    if (this.activeAppId !== id || this.current?.chatId !== chat) this.openApp(id, chat);
    if (this.activeViewKey && this.activeViewKey !== viewKey) {
      this.modal?.dispose(); this.modal = null;
      this.app?.dispose(); this.app = null;
      this.activeAppId = '';
      this.openApp(id, chat);
    }
    if (modalName && !this.modal) this.modal = this.app!.child(modalName);
    this.activeViewKey = viewKey;
  }

  captureView(): RequestEpoch | null { return this.current ? { ...this.current } : null; }

  isViewCurrent(view: RequestEpoch | null): boolean {
    return !this.disposed && (view ? isCurrentEpoch(view, this.current) : this.current === null);
  }

  beginRequest(appId: string, chatId: string): { epoch: RequestEpoch; scope: RuntimeScope } {
    // Generation must not navigate away from the user's active app. Background
    // tasks share its lifecycle epoch while retaining their own diagnostic app id.
    const chat = safeId(chatId, 'unknown-chat');
    if (this.current && this.current.chatId !== chat) this.closeWorld();
    const app = this.app || this.openApp(appId, chat);
    const requestScope = (this.modal || app).child('request');
    const base = this.current || { chatId: safeId(chatId, 'unknown-chat'), appId: safeId(appId, 'world'), viewInstanceId: this.viewInstanceId || nextId('view'), requestEpoch: this.epoch, requestId: '' };
    // Requests in one live view may overlap. Their request ids are independent;
    // only a lifecycle transition (chat/app/modal/world change) invalidates them.
    // Incrementing the lifecycle epoch here would make a legitimate concurrent
    // request stale before it can commit.
    const epoch = createRequestEpoch(base.chatId, base.appId, base.viewInstanceId, base.requestEpoch);
    this.activeRequests.set(epoch.requestId, epoch);
    requestScope.addCleanup(() => {
      this.activeRequests.delete(epoch.requestId);
      if (this.current?.requestId === epoch.requestId) this.current = null;
    });
    return { epoch, scope: requestScope };
  }

  releaseRequest(epoch: RequestEpoch): void {
    if (!this.activeRequests.has(epoch.requestId)) return;
    this.activeRequests.delete(epoch.requestId);
  }

  closeModal(): void { this.modal?.dispose(); this.modal = null; this.epoch += 1; if (this.current) this.current = { ...this.current, requestEpoch: this.epoch }; }
  closeWorld(): void {
    this.modal?.dispose(); this.modal = null;
    this.app?.dispose(); this.app = null;
    this.world?.dispose(); this.world = null;
    this.activeAppId = '';
    this.activeViewKey = '';
    this.viewInstanceId = '';
    this.epoch += 1;
    this.current = null;
    this.activeRequests.clear();
  }

  isCurrent(epoch: RequestEpoch): boolean {
    const current = this.current;
    return !this.disposed
      && this.activeRequests.has(epoch.requestId)
      && !!current
      && epoch.chatId === current.chatId
      && epoch.appId === current.appId
      && epoch.viewInstanceId === current.viewInstanceId
      && epoch.requestEpoch === current.requestEpoch;
  }

  commitIfCurrent<T>(epoch: RequestEpoch, commit: () => T): T | undefined {
    if (this.isCurrent(epoch)) return commit();
    recordStaleDiagnostic({ requestId: epoch.requestId, appId: epoch.appId, status: this.disposed ? 'disposed' : 'stale', reason: 'epoch-mismatch' });
    return undefined;
  }

  dispose(): void { if (this.disposed) return; this.disposed = true; this.closeWorld(); this.host.dispose(); this.current = null; }
}

export const worldRuntime = new RuntimeCoordinator();

export function isCurrentEpoch(epoch: RequestEpoch, current: RequestEpoch | null): boolean {
  return !!current
    && epoch.chatId === current.chatId
    && epoch.appId === current.appId
    && epoch.viewInstanceId === current.viewInstanceId
    && epoch.requestEpoch === current.requestEpoch;
}

export function commitIfCurrent<T>(epoch: RequestEpoch, current: RequestEpoch | null, commit: () => T): T | undefined {
  if (isCurrentEpoch(epoch, current)) return commit();
  recordStaleDiagnostic({ requestId: epoch.requestId, appId: epoch.appId, status: 'stale', reason: 'epoch-mismatch' });
  return undefined;
}

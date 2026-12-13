// managed-modal-bridge.ts — 无环桥接层：供 stash-modal / stash-io / tag-manager 调用资产与储藏间弹窗，避免循环依赖
import type { ManagedKind } from './config';

export type AssetHubTab = 'location' | 'event' | 'dlc' | 'stash';

export interface ManagedModalBridge {
  rerenderManagedGrid: (kind: ManagedKind, idPrefix: string, query?: string) => void;
  openLocationsModal: () => void;
  openEventsModal: () => void;
  openDlcsModal: () => void;
  renderAssetHubTabs: (active: AssetHubTab) => string;
  bindAssetHubTabs: (active: AssetHubTab) => void;
  renderManagedBuckets: (kind: ManagedKind, idPrefix: string, query?: string) => string;
  bindManagedCardEvents: (kind: ManagedKind, idPrefix: string) => void;
  openDispatchByTagModal: (kind: ManagedKind, idPrefix: string) => void;
}

export interface StashModalBridge {
  getCurrentStashTab: () => ManagedKind;
  openStashModal: (initialTab?: ManagedKind | 'all', filterTag?: string | null) => void;
}

let _mm: ManagedModalBridge | null = null;
let _sm: StashModalBridge | null = null;

export function registerManagedModalBridge(impl: ManagedModalBridge): void {
  _mm = impl;
}

export function registerStashModalBridge(impl: StashModalBridge): void {
  _sm = impl;
}

function reqMM(): ManagedModalBridge {
  if (!_mm) throw new Error('[managed-modal-bridge] managed-modal bridge not registered yet');
  return _mm;
}

function reqSM(): StashModalBridge {
  if (!_sm) throw new Error('[managed-modal-bridge] stash-modal bridge not registered yet');
  return _sm;
}

export function rerenderManagedGrid(kind: ManagedKind, idPrefix: string, query = ''): void {
  reqMM().rerenderManagedGrid(kind, idPrefix, query);
}
export function openLocationsModal(): void { reqMM().openLocationsModal(); }
export function openEventsModal(): void { reqMM().openEventsModal(); }
export function openDlcsModal(): void { reqMM().openDlcsModal(); }
export function renderAssetHubTabs(active: AssetHubTab): string { return reqMM().renderAssetHubTabs(active); }
export function bindAssetHubTabs(active: AssetHubTab): void { reqMM().bindAssetHubTabs(active); }
export function renderManagedBuckets(kind: ManagedKind, idPrefix: string, query = ''): string {
  return reqMM().renderManagedBuckets(kind, idPrefix, query);
}
export function bindManagedCardEvents(kind: ManagedKind, idPrefix: string): void {
  reqMM().bindManagedCardEvents(kind, idPrefix);
}
export function openDispatchByTagModal(kind: ManagedKind, idPrefix: string): void {
  reqMM().openDispatchByTagModal(kind, idPrefix);
}
export function getCurrentStashTab(): ManagedKind { return reqSM().getCurrentStashTab(); }
export function openStashModal(initialTab?: ManagedKind | 'all', filterTag?: string | null): void { reqSM().openStashModal(initialTab, filterTag); }

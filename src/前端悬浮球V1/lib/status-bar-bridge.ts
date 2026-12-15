// status-bar-bridge.ts — 无环桥接层：供 modules/* 调用主状态栏弹窗/数据能力，避免反向依赖 status-bar-init.ts
import type { ManagedKind } from './config';
import { tavernMacro, getUser, setUser, getNPCs, getNPCInfo } from '../status-bar-helpers';

export { tavernMacro, getUser, setUser, getNPCs, getNPCInfo };

export type AddKind = 'item' | 'skill' | 'status' | 'clothing';

export interface CenterNavItem { label: string; icon: string; badge?: string | number }
export interface CenterNavGroup { t: string; ids: string[] }
export interface CenterNav {
  key: string;
  groups: CenterNavGroup[];
  items: Record<string, CenterNavItem>;
  onGo: (id: string) => void;
  hint?: string;
}

export interface OpenModal2Opts {
  maxWidth?: string;
  revive?: () => void;
  replace?: boolean;
  reset?: boolean;
  phone?: boolean;
  nav?: CenterNav;
}

export const showRecentOnly: Record<ManagedKind, boolean> = {} as Record<ManagedKind, boolean>;
export const showFavOnly: Record<ManagedKind, boolean> = {} as Record<ManagedKind, boolean>;

export interface StatusBarBridge {
  openModal: (t: string, b: string) => void;
  closeModal: () => void;
  openModal2: (t: string, b: string, opts?: OpenModal2Opts) => void;
  closeModal2: () => void;
  closeAllModal2: () => void;
  showImage: (u: string) => void;
  getCurrentStatusData: () => Record<string, any> | null;
  getUserKey: (d: Record<string, any>) => string;
  getUN: (d: Record<string, any>) => string;
  saveData: (d: Record<string, any>) => boolean;
  renderCurrent: () => void;
  getStatusEditMode: () => boolean;
  toggleStatusEditMode: () => boolean;
  deleteStatEntry: (editPath: string, displayName: string, kindLabel: string) => Promise<boolean>;
  commitAdd: (
    basePath: string,
    name: string,
    payload: Record<string, any>,
    opts?: { onDuplicate?: 'reject' | 'overwrite' | 'stack-qty' },
  ) => boolean;
  toggleClothingField: (
    ownerPath: string,
    clothingName: string,
    field: '穿着情况' | '破损状态',
    opts?: { skipRender?: boolean },
  ) => void;
  getDefaultEntry: (kind: AddKind) => Record<string, any>;
  getAvatarImages: () => Record<string, string>;
  getAvatarFullUrl: (u: string) => string;
  getAvatarColor: (name: string, idx: number) => string;
  deleteAvatar: (t: string) => void;
  setUploadingTarget: (t: string) => void;
  getNPCGallery: (npcName: string) => string[];
  deleteNPCGalleryImage: (npcName: string, idx: number) => void;
  toggleNpcPresence: (npcName: string) => void;
  getDotCls: (effectOrState: string) => string;
  attrPct: (v: number) => number;
  openClothingListModal: (npcName: string, clothing: Record<string, any>) => void;
  bindBlockHoverAndClick: (container: HTMLElement, type: string) => void;
  getCurrentFilterTag: () => string | null;
  setCurrentFilterTag: (v: string | null) => void;
  getCurrentlyCollapsed: () => Record<string, boolean>;
  setCurrentlyCollapsed: (v: Record<string, boolean>) => void;
}

let _bridge: StatusBarBridge | null = null;

export function registerStatusBarBridge(impl: StatusBarBridge): void {
  _bridge = impl;
}

function req(): StatusBarBridge {
  if (!_bridge) throw new Error('[status-bar-bridge] bridge not registered yet');
  return _bridge;
}

export function openModal(t: string, b: string): void { req().openModal(t, b); }
export function closeModal(): void { req().closeModal(); }
export function openModal2(t: string, b: string, opts?: OpenModal2Opts): void { req().openModal2(t, b, opts); }
export function closeModal2(): void { req().closeModal2(); }
export function closeAllModal2(): void { req().closeAllModal2(); }
export function showImage(u: string): void { req().showImage(u); }
export function getCurrentStatusData(): Record<string, any> | null { return _bridge ? _bridge.getCurrentStatusData() : null; }
export function getUserKey(d: Record<string, any>): string { return req().getUserKey(d); }
export function getUN(d: Record<string, any>): string { return req().getUN(d); }
export function saveData(d: Record<string, any>): void { req().saveData(d); }
export function renderCurrent(): void { req().renderCurrent(); }
export function getStatusEditMode(): boolean { return _bridge ? _bridge.getStatusEditMode() : false; }
export function toggleStatusEditMode(): boolean { return _bridge ? _bridge.toggleStatusEditMode() : false; }
export function deleteStatEntry(editPath: string, displayName: string, kindLabel: string): Promise<boolean> {
  return req().deleteStatEntry(editPath, displayName, kindLabel);
}
export function commitAdd(
  basePath: string,
  name: string,
  payload: Record<string, any>,
  opts?: { onDuplicate?: 'reject' | 'overwrite' | 'stack-qty' },
): boolean {
  return req().commitAdd(basePath, name, payload, opts);
}
export function toggleClothingField(
  ownerPath: string,
  clothingName: string,
  field: '穿着情况' | '破损状态',
  opts?: { skipRender?: boolean },
): void {
  req().toggleClothingField(ownerPath, clothingName, field, opts);
}
export function getDefaultEntry(kind: AddKind): Record<string, any> { return req().getDefaultEntry(kind); }
export function getAvatarImages(): Record<string, string> { return _bridge ? _bridge.getAvatarImages() : {}; }
export function getAvatarFullUrl(u: string): string { return req().getAvatarFullUrl(u); }
export function getAvatarColor(name: string, idx: number): string { return req().getAvatarColor(name, idx); }
export function deleteAvatar(t: string): void { req().deleteAvatar(t); }
export function setUploadingTarget(t: string): void { req().setUploadingTarget(t); }
export function getNPCGallery(npcName: string): string[] { return _bridge ? _bridge.getNPCGallery(npcName) : []; }
export function deleteNPCGalleryImage(npcName: string, idx: number): void { req().deleteNPCGalleryImage(npcName, idx); }
export function toggleNpcPresence(npcName: string): void { req().toggleNpcPresence(npcName); }
export function getDotCls(effectOrState: string): string { return req().getDotCls(effectOrState); }
export function attrPct(v: number): number { return req().attrPct(v); }
export function openClothingListModal(npcName: string, clothing: Record<string, any>): void {
  req().openClothingListModal(npcName, clothing);
}
export function bindBlockHoverAndClick(container: HTMLElement, type: string): void {
  req().bindBlockHoverAndClick(container, type);
}
export function getCurrentFilterTag(): string | null { return _bridge ? _bridge.getCurrentFilterTag() : null; }
export function setCurrentFilterTag(v: string | null): void { req().setCurrentFilterTag(v); }
export function getCurrentlyCollapsed(): Record<string, boolean> { return _bridge ? _bridge.getCurrentlyCollapsed() : {}; }
export function setCurrentlyCollapsed(v: Record<string, boolean>): void { req().setCurrentlyCollapsed(v); }

// ============================================================================
// local-gallery.ts — 本地角色图库引擎（双模式 + IndexedDB WebP 缩略图零卡顿缓存）
//
// 双模式：
//   1. st_images（酒馆静态路径，默认免授权秒开）：读取 `/user/images/_th_local_gallery_manifest.json`
//      或直接经 `/user/images/<stBasePath>/<角色文件夹>/<文件名>` 访问本地目录联接；
//   2. dir_picker（浏览器原生 File System Access API）：用户任选硬盘目录（句柄存 IndexedDB），
//      支持跨电脑换目录、实时重扫、以及「一键构建全部角色文件夹」。
//
// 防卡核心：
//   原图常为 8~13 MB PNG，绝不直塞 <img>。引擎按最大并发 2 异步压缩为 ≤480px WebP 缩略图
//   （约 20~40 KB，体积缩小 ~300 倍）持久化到 IndexedDB；仅点击「查看大图」时按需加载原图。
// ============================================================================
import { CIJIAN_V2_IMMORTALS } from './world/cijian-v2-seed';
import { getRoot } from './tavern-api';

const LS_LOCAL_GALLERY_CFG = '_th_local_gallery_cfg_v1';
const IDB_NAME = '_th_local_gallery_db_v1';
const IDB_VERSION = 1;
const STORE_HANDLES = 'handles';
const STORE_THUMBS = 'thumbs';
const MANIFEST_FILENAME = '_th_local_gallery_manifest.json';

export type LocalGalleryMode = 'st_images' | 'dir_picker' | 'off';

export interface LocalGalleryConfig {
  mode: LocalGalleryMode;
  stBasePath: string;           // 酒馆 user/images/ 下的目录名，默认 '生图人物'
  thumbMaxPx: number;           // 缩略图最长边像素，默认 480
  includeOthersInGallery: boolean; // 文件夹其余图片默认进角色画廊
}

export const DEFAULT_LOCAL_GALLERY_CONFIG: LocalGalleryConfig = {
  mode: 'st_images',
  stBasePath: '生图人物',
  thumbMaxPx: 480,
  includeOthersInGallery: true,
};

export interface LocalGalleryFileRef {
  folder: string;
  fileName: string;
  size: number;
  mtime: number;
  source: 'st_images' | 'dir_picker';
  stUrl?: string;
  fileHandle?: FileSystemFileHandle;
  cacheKey: string;
}

export interface LocalGalleryCharacterEntry {
  targetKey: string; // 'user' | 'npc:<name>'
  folder: string;
  primary: LocalGalleryFileRef;
  all: LocalGalleryFileRef[];
}

export interface LocalGalleryState {
  ready: boolean;
  scanning: boolean;
  mode: LocalGalleryMode;
  rootLabel: string;
  needsPermission: boolean;
  folderCount: number;
  imageCount: number;
  thumbCachedCount: number;
  lastError: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;
const ZH_COLLATOR = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });

export function getLocalGalleryConfig(): LocalGalleryConfig {
  try {
    const raw = localStorage.getItem(LS_LOCAL_GALLERY_CFG);
    if (!raw) return { ...DEFAULT_LOCAL_GALLERY_CONFIG };
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return { ...DEFAULT_LOCAL_GALLERY_CONFIG };
    const mode: LocalGalleryMode = p.mode === 'dir_picker' || p.mode === 'off' ? p.mode : 'st_images';
    const thumbMaxPx = Math.max(192, Math.min(960, Math.round(Number(p.thumbMaxPx) || 480)));
    return {
      mode,
      stBasePath: typeof p.stBasePath === 'string' ? p.stBasePath.trim().replace(/^[/\\]+|[/\\]+$/g, '') : DEFAULT_LOCAL_GALLERY_CONFIG.stBasePath,
      thumbMaxPx,
      includeOthersInGallery: p.includeOthersInGallery !== false,
    };
  } catch {
    return { ...DEFAULT_LOCAL_GALLERY_CONFIG };
  }
}

export function saveLocalGalleryConfig(patch: Partial<LocalGalleryConfig>): LocalGalleryConfig {
  const next: LocalGalleryConfig = { ...getLocalGalleryConfig(), ...patch };
  next.stBasePath = String(next.stBasePath || '').trim().replace(/^[/\\]+|[/\\]+$/g, '');
  next.thumbMaxPx = Math.max(192, Math.min(960, Math.round(Number(next.thumbMaxPx) || 480)));
  next.includeOthersInGallery = next.includeOthersInGallery !== false;
  try {
    localStorage.setItem(LS_LOCAL_GALLERY_CFG, JSON.stringify(next));
  } catch (e) {
    void e;
  }
  return next;
}

// ==================== 文件夹与文件名匹配规则 ====================

const CANONICAL_IMMORTAL_NAMES = CIJIAN_V2_IMMORTALS.map(x => x.name);

export function matchFolderToTarget(folderName: string, extraNpcNames: readonly string[] = []): string | null {
  const raw = String(folderName || '').trim();
  if (!raw || raw.startsWith('.') || raw.startsWith('_')) return null;
  if (/^00(?:\D|$)/.test(raw) || /(?:^|[\d_\-\s])(?:女?user|男?user|主角|圣女)$/i.test(raw)) {
    return 'user';
  }
  const core = raw.replace(/^\d+[\s._-]*/, '').trim();
  if (!core) return null;
  const known = Array.from(new Set([...CANONICAL_IMMORTAL_NAMES, ...extraNpcNames.filter(Boolean)]));
  if (known.includes(core)) return 'npc:' + core;
  for (const name of known) {
    if (core === name || core.startsWith(name) || core.endsWith(name)) return 'npc:' + name;
  }
  return 'npc:' + core;
}

/** 优先级：头像 > 初始 > 登场（优先非“拒绝”的第1张） > 自然排序第1张 */
export function pickPrimaryImageFile(fileNames: readonly string[]): string {
  const sorted = [...fileNames].filter(f => IMAGE_EXT_RE.test(f)).sort(ZH_COLLATOR.compare);
  if (!sorted.length) return '';
  const hitAvatar = sorted.find(f => /头像|avatar/i.test(f));
  if (hitAvatar) return hitAvatar;
  const hitInit = sorted.find(f => /初始|init/i.test(f));
  if (hitInit) return hitInit;
  const hitDebutClean = sorted.find(f => /登场/.test(f) && !/拒绝/.test(f));
  if (hitDebutClean) return hitDebutClean;
  const hitDebutAny = sorted.find(f => /登场/.test(f));
  if (hitDebutAny) return hitDebutAny;
  return sorted[0];
}

// ==================== IndexedDB（目录句柄 + WebP 缩略图缓存） ====================

let _dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise(resolve => {
    try {
      const idb = (getRoot()?.indexedDB || window.indexedDB) as IDBFactory | undefined;
      if (!idb) { resolve(null); return; }
      const req = idb.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_HANDLES)) db.createObjectStore(STORE_HANDLES);
        if (!db.objectStoreNames.contains(STORE_THUMBS)) db.createObjectStore(STORE_THUMBS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return _dbPromise;
}

async function idbGet<T>(store: string, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(store: string, key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearLocalThumbCache(): Promise<void> {
  const db = await openDb();
  for (const url of _thumbUrlByKey.values()) {
    try { if (url.startsWith('blob:')) URL.revokeObjectURL(url); } catch { /* ignore */ }
  }
  _thumbUrlByKey.clear();
  _refByThumbUrl.clear();
  _state.thumbCachedCount = 0;
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_THUMBS, 'readwrite');
      tx.objectStore(STORE_THUMBS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  notifyGalleryUpdated();
}

// ==================== 运行时状态与并发限流压缩队列 ====================

const _entriesByTarget = new Map<string, LocalGalleryCharacterEntry>();
const _thumbUrlByKey = new Map<string, string>();
const _refByThumbUrl = new Map<string, LocalGalleryFileRef>();
const _refByFullUrl = new Map<string, LocalGalleryFileRef>();
const _queuedKeys = new Set<string>();
const _thumbQueue: LocalGalleryFileRef[] = [];
let _activeThumbWorkers = 0;
const MAX_CONCURRENT_THUMBS = 2;

let _pickedDirHandle: FileSystemDirectoryHandle | null = null;
let _notifyTimer: number | null = null;

const _state: LocalGalleryState = {
  ready: false,
  scanning: false,
  mode: getLocalGalleryConfig().mode,
  rootLabel: '',
  needsPermission: false,
  folderCount: 0,
  imageCount: 0,
  thumbCachedCount: 0,
  lastError: '',
};

export function getLocalGalleryState(): LocalGalleryState {
  return { ..._state };
}

function notifyGalleryUpdated(): void {
  if (_notifyTimer !== null) return;
  _notifyTimer = window.setTimeout(() => {
    _notifyTimer = null;
    try {
      window.dispatchEvent(new CustomEvent('th-local-gallery-updated'));
      const r = getRoot();
      if (r && r !== window) r.dispatchEvent(new CustomEvent('th-local-gallery-updated'));
    } catch { /* ignore */ }
  }, 90);
}

async function compressBlobToWebp(blob: Blob, maxPx: number): Promise<Blob> {
  const hostWin = getRoot() || window;
  const doc = hostWin.document || document;
  let w = 0;
  let h = 0;
  let source: CanvasImageSource | null = null;
  let cleanup: (() => void) | null = null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      w = bmp.width;
      h = bmp.height;
      source = bmp;
      cleanup = () => { try { bmp.close(); } catch { /* ignore */ } };
    } catch { /* fallback to HTMLImageElement */ }
  }

  if (!source) {
    const tmpUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = tmpUrl;
      });
      w = img.naturalWidth || img.width;
      h = img.naturalHeight || img.height;
      source = img;
      cleanup = () => { try { URL.revokeObjectURL(tmpUrl); } catch { /* ignore */ } };
    } catch (e) {
      try { URL.revokeObjectURL(tmpUrl); } catch { /* ignore */ }
      throw e;
    }
  }

  try {
    const scale = Math.min(1, maxPx / Math.max(1, w, h));
    const tw = Math.max(1, Math.round(w * scale));
    const th = Math.max(1, Math.round(h * scale));
    const canvas = doc.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, tw, th);
    const out = await new Promise<Blob | null>(resolve => canvas.toBlob((b: Blob | null) => resolve(b), 'image/webp', 0.82));
    return out || blob;
  } finally {
    cleanup?.();
  }
}

async function loadRawBlobForRef(ref: LocalGalleryFileRef): Promise<Blob | null> {
  try {
    if (ref.source === 'dir_picker' && ref.fileHandle) {
      return await ref.fileHandle.getFile();
    }
    if (ref.source === 'st_images' && ref.stUrl) {
      const res = await fetch(ref.stUrl, { cache: 'force-cache' });
      if (!res.ok) return null;
      return await res.blob();
    }
  } catch { /* ignore */ }
  return null;
}

async function ensureThumbForRef(ref: LocalGalleryFileRef): Promise<string> {
  const existing = _thumbUrlByKey.get(ref.cacheKey);
  if (existing) return existing;

  // 1. 先查 IndexedDB 永久缩略图缓存（命中仅 ~2ms，完全不碰 12MB 原图）
  const cachedBlob = await idbGet<Blob>(STORE_THUMBS, ref.cacheKey);
  if (cachedBlob instanceof Blob && cachedBlob.size > 0) {
    const url = URL.createObjectURL(cachedBlob);
    _thumbUrlByKey.set(ref.cacheKey, url);
    _refByThumbUrl.set(url, ref);
    _state.thumbCachedCount = _thumbUrlByKey.size;
    return url;
  }

  // 2. 未命中则读原图压缩成轻量 WebP 缩略图并持久化
  const rawBlob = await loadRawBlobForRef(ref);
  if (!rawBlob) return '';
  const cfg = getLocalGalleryConfig();
  const thumbBlob = await compressBlobToWebp(rawBlob, cfg.thumbMaxPx);
  await idbSet(STORE_THUMBS, ref.cacheKey, thumbBlob);
  const url = URL.createObjectURL(thumbBlob);
  _thumbUrlByKey.set(ref.cacheKey, url);
  _refByThumbUrl.set(url, ref);
  _state.thumbCachedCount = _thumbUrlByKey.size;
  return url;
}

function pumpThumbQueue(): void {
  while (_activeThumbWorkers < MAX_CONCURRENT_THUMBS && _thumbQueue.length > 0) {
    const ref = _thumbQueue.shift()!;
    _activeThumbWorkers++;
    void ensureThumbForRef(ref)
      .then(url => { if (url) notifyGalleryUpdated(); })
      .catch(() => { /* ignore */ })
      .finally(() => {
        _queuedKeys.delete(ref.cacheKey);
        _activeThumbWorkers--;
        pumpThumbQueue();
      });
  }
}

function enqueueThumb(ref: LocalGalleryFileRef, highPriority = false): void {
  if (_thumbUrlByKey.has(ref.cacheKey) || _queuedKeys.has(ref.cacheKey)) return;
  _queuedKeys.add(ref.cacheKey);
  if (highPriority) _thumbQueue.unshift(ref);
  else _thumbQueue.push(ref);
  pumpThumbQueue();
}

// ==================== 扫描引擎（模式 A: 酒馆静态路径 / 模式 B: 目录授权） ====================

function encodeStImageUrl(basePath: string, folder: string, fileName: string): string {
  const parts = [basePath, folder, fileName].filter(Boolean).map(seg => encodeURIComponent(seg));
  return `/user/images/${parts.join('/')}`;
}

interface ManifestPayload {
  basePath?: string;
  generatedAt?: number;
  folders?: Record<string, Array<{ name: string; size?: number; mtime?: number }>>;
}

function registerScannedFolders(
  folders: Map<string, LocalGalleryFileRef[]>,
  extraNpcNames: readonly string[],
): void {
  _entriesByTarget.clear();
  let totalImages = 0;

  for (const [folder, rawRefs] of folders.entries()) {
    if (!rawRefs.length) continue;
    const targetKey = matchFolderToTarget(folder, extraNpcNames);
    if (!targetKey) continue;
    const sorted = [...rawRefs].sort((a, b) => ZH_COLLATOR.compare(a.fileName, b.fileName));
    const primaryName = pickPrimaryImageFile(sorted.map(r => r.fileName));
    const primary = sorted.find(r => r.fileName === primaryName) || sorted[0];
    const orderedAll = [primary, ...sorted.filter(r => r !== primary)];
    for (const r of orderedAll) {
      if (r.stUrl) _refByFullUrl.set(r.stUrl, r);
    }
    _entriesByTarget.set(targetKey, { targetKey, folder, primary, all: orderedAll });
    totalImages += orderedAll.length;
    // 仅预热每个角色的 1 张主头像/登场缩略图（画廊其余图点开时再懒压），瞬间完成且极低内存！
    enqueueThumb(primary, targetKey === 'user');
  }

  _state.folderCount = _entriesByTarget.size;
  _state.imageCount = totalImages;
  _state.ready = true;
}

async function scanStImagesMode(cfg: LocalGalleryConfig, extraNpcNames: readonly string[]): Promise<boolean> {
  const basePath = cfg.stBasePath || '生图人物';
  _state.rootLabel = `/user/images/${basePath || '(根目录)'}`;
  _state.needsPermission = false;

  const manifestCandidates = [
    `/user/images/${MANIFEST_FILENAME}`,
    basePath ? `/user/images/${encodeURIComponent(basePath)}/${MANIFEST_FILENAME}` : '',
  ].filter(Boolean);

  for (const url of manifestCandidates) {
    try {
      const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = (await res.json()) as ManifestPayload;
      if (!json || !json.folders || typeof json.folders !== 'object') continue;
      const effectiveBase = typeof json.basePath === 'string' && !cfg.stBasePath ? json.basePath : basePath;
      const map = new Map<string, LocalGalleryFileRef[]>();
      for (const [folder, items] of Object.entries(json.folders)) {
        if (!Array.isArray(items)) continue;
        const refs: LocalGalleryFileRef[] = [];
        for (const it of items) {
          const fileName = String(it?.name || '');
          if (!IMAGE_EXT_RE.test(fileName)) continue;
          const size = Number(it?.size || 0);
          const mtime = Number(it?.mtime || 0);
          const stUrl = encodeStImageUrl(effectiveBase, folder, fileName);
          refs.push({
            folder,
            fileName,
            size,
            mtime,
            source: 'st_images',
            stUrl,
            cacheKey: `st|${effectiveBase}|${folder}|${fileName}|${size}|${mtime}|${cfg.thumbMaxPx}`,
          });
        }
        if (refs.length) map.set(folder, refs);
      }
      registerScannedFolders(map, extraNpcNames);
      _state.lastError = '';
      notifyGalleryUpdated();
      return true;
    } catch { /* try next candidate */ }
  }

  _state.lastError = `未在 /user/images/${basePath} 找到索引清单（可点「选择本地文件夹」或重建酒馆目录联接）`;
  _state.ready = true;
  notifyGalleryUpdated();
  return false;
}

async function scanPickedDirectory(
  handle: FileSystemDirectoryHandle,
  cfg: LocalGalleryConfig,
  extraNpcNames: readonly string[],
): Promise<boolean> {
  _state.rootLabel = `本地目录：${handle.name}`;
  const map = new Map<string, LocalGalleryFileRef[]>();
  const iter = (handle as any).entries?.() as AsyncIterable<[string, FileSystemHandle]> | undefined;
  if (!iter) return false;

  for await (const [dirName, entry] of iter) {
    if (entry.kind !== 'directory') continue;
    const sub = entry as FileSystemDirectoryHandle;
    const subIter = (sub as any).entries?.() as AsyncIterable<[string, FileSystemHandle]> | undefined;
    if (!subIter) continue;
    const refs: LocalGalleryFileRef[] = [];
    for await (const [fileName, fEntry] of subIter) {
      if (fEntry.kind !== 'file' || !IMAGE_EXT_RE.test(fileName)) continue;
      const fh = fEntry as FileSystemFileHandle;
      let size = 0;
      let mtime = 0;
      try {
        const f = await fh.getFile();
        size = f.size;
        mtime = f.lastModified;
      } catch { /* ignore */ }
      refs.push({
        folder: dirName,
        fileName,
        size,
        mtime,
        source: 'dir_picker',
        fileHandle: fh,
        cacheKey: `fs|${handle.name}|${dirName}|${fileName}|${size}|${mtime}|${cfg.thumbMaxPx}`,
      });
    }
    if (refs.length) map.set(dirName, refs);
  }

  registerScannedFolders(map, extraNpcNames);
  _state.needsPermission = false;
  _state.lastError = '';
  notifyGalleryUpdated();
  return true;
}

export async function initLocalGallery(extraNpcNames: readonly string[] = []): Promise<LocalGalleryState> {
  const cfg = getLocalGalleryConfig();
  _state.mode = cfg.mode;
  _state.scanning = true;
  _state.lastError = '';

  try {
    if (cfg.mode === 'off') {
      _entriesByTarget.clear();
      _state.folderCount = 0;
      _state.imageCount = 0;
      _state.ready = true;
      _state.rootLabel = '已关闭';
      notifyGalleryUpdated();
      return getLocalGalleryState();
    }

    if (cfg.mode === 'dir_picker') {
      if (!_pickedDirHandle) {
        _pickedDirHandle = await idbGet<FileSystemDirectoryHandle>(STORE_HANDLES, 'root');
      }
      if (_pickedDirHandle) {
        const qp = await (_pickedDirHandle as any).queryPermission?.({ mode: 'read' });
        if (qp === 'granted') {
          await scanPickedDirectory(_pickedDirHandle, cfg, extraNpcNames);
          return getLocalGalleryState();
        }
        _state.rootLabel = `本地目录：${_pickedDirHandle.name}（待点击授权）`;
        _state.needsPermission = true;
        // 若浏览器重启尚未点授权，自动优雅兜底到酒馆静态路径，保证头像不断档
        if (cfg.stBasePath) {
          await scanStImagesMode(cfg, extraNpcNames);
          _state.needsPermission = true;
        }
        return getLocalGalleryState();
      }
      _state.lastError = '尚未选择本地图片根目录';
      _state.ready = true;
      notifyGalleryUpdated();
      return getLocalGalleryState();
    }

    await scanStImagesMode(cfg, extraNpcNames);
    return getLocalGalleryState();
  } finally {
    _state.scanning = false;
  }
}

export function supportsDirectoryPicker(): boolean {
  const hostWin = getRoot() || window;
  return typeof (hostWin as any).showDirectoryPicker === 'function';
}

export async function pickLocalGalleryDirectory(extraNpcNames: readonly string[] = []): Promise<LocalGalleryState> {
  const hostWin = getRoot() || window;
  const picker = (hostWin as any).showDirectoryPicker as ((opts?: any) => Promise<FileSystemDirectoryHandle>) | undefined;
  if (!picker) throw new Error('当前浏览器不支持原生目录选择器（请使用 Chrome / Edge 桌面版）');
  const handle = await picker({ id: 'cjtd-local-gallery', mode: 'readwrite' });
  _pickedDirHandle = handle;
  await idbSet(STORE_HANDLES, 'root', handle);
  const cfg = saveLocalGalleryConfig({ mode: 'dir_picker' });
  _state.mode = 'dir_picker';
  _state.scanning = true;
  try {
    await scanPickedDirectory(handle, cfg, extraNpcNames);
  } finally {
    _state.scanning = false;
  }
  return getLocalGalleryState();
}

export async function regrantPickedDirectoryPermission(extraNpcNames: readonly string[] = []): Promise<boolean> {
  if (!_pickedDirHandle) {
    _pickedDirHandle = await idbGet<FileSystemDirectoryHandle>(STORE_HANDLES, 'root');
  }
  if (!_pickedDirHandle) return false;
  const perm = await (_pickedDirHandle as any).requestPermission?.({ mode: 'readwrite' });
  if (perm !== 'granted') return false;
  const cfg = getLocalGalleryConfig();
  await scanPickedDirectory(_pickedDirHandle, cfg, extraNpcNames);
  return true;
}

/** 一键按当前角色列表在用户选定的本地文件夹中构建标准文件夹结构（00user、01清惜 ~ 33玉含霜 + 扩展 NPC，绝不覆盖已有目录） */
export async function buildCharacterFolderStructure(
  extraNpcNames: readonly string[] = [],
): Promise<{ rootName: string; created: string[]; existed: string[] }> {
  const hostWin = getRoot() || window;
  let handle = _pickedDirHandle || (await idbGet<FileSystemDirectoryHandle>(STORE_HANDLES, 'root'));
  if (!handle) {
    const picker = (hostWin as any).showDirectoryPicker as ((opts?: any) => Promise<FileSystemDirectoryHandle>) | undefined;
    if (!picker) throw new Error('当前浏览器不支持原生目录写入（请使用 Chrome / Edge 桌面版）');
    handle = await picker({ id: 'cjtd-local-gallery', mode: 'readwrite' });
    _pickedDirHandle = handle;
    await idbSet(STORE_HANDLES, 'root', handle);
  } else {
    const perm = await (handle as any).requestPermission?.({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('未获得文件夹写入权限');
  }

  const existingDirs = new Set<string>();
  const iter = (handle as any).entries?.() as AsyncIterable<[string, FileSystemHandle]> | undefined;
  if (iter) {
    for await (const [nm, ent] of iter) {
      if (ent.kind === 'directory') existingDirs.add(nm);
    }
  }

  const wanted: string[] = [];
  const hasUserDir = Array.from(existingDirs).some(d => /^00(?:\D|$)/.test(d) || /user|主角/i.test(d));
  if (!hasUserDir) wanted.push('00user');

  const seenNames = new Set<string>();
  for (const im of CIJIAN_V2_IMMORTALS) {
    seenNames.add(im.name);
    const hasMatch = Array.from(existingDirs).some(d => matchFolderToTarget(d, [im.name]) === 'npc:' + im.name);
    if (!hasMatch) {
      wanted.push(`${String(im.idx).padStart(2, '0')}${im.name}`);
    }
  }
  let nextIdx = CIJIAN_V2_IMMORTALS.length + 1;
  for (const rawName of extraNpcNames) {
    const nm = String(rawName || '').trim();
    if (!nm || seenNames.has(nm)) continue;
    seenNames.add(nm);
    const hasMatch = Array.from(existingDirs).some(d => matchFolderToTarget(d, [nm]) === 'npc:' + nm);
    if (!hasMatch) {
      wanted.push(`${String(nextIdx).padStart(2, '0')}${nm}`);
      nextIdx++;
    }
  }

  const created: string[] = [];
  for (const dirName of wanted) {
    await handle.getDirectoryHandle(dirName, { create: true });
    created.push(dirName);
  }
  return { rootName: handle.name, created, existed: Array.from(existingDirs).sort(ZH_COLLATOR.compare) };
}

// ==================== 供头像与画廊消费的零卡顿读取接口 ====================

/** 返回某角色主图（已缓存 WebP 缩略图直接返回；未缓存则后台入队压缩并先返回空串避免卡顿） */
export function getLocalPrimaryAvatarUrl(targetKey: string): string {
  const entry = _entriesByTarget.get(targetKey);
  if (!entry) return '';
  const cached = _thumbUrlByKey.get(entry.primary.cacheKey);
  if (cached) return cached;
  enqueueThumb(entry.primary, true);
  return '';
}

/** 返回某角色本地画廊的缩略图列表（按需入队懒压缩，保证打开画廊丝滑不卡） */
export function getLocalGalleryUrls(targetKey: string, triggerLoad = false): string[] {
  const cfg = getLocalGalleryConfig();
  if (!cfg.includeOthersInGallery) return [];
  const entry = _entriesByTarget.get(targetKey);
  if (!entry || !entry.all.length) return [];
  const urls: string[] = [];
  for (const ref of entry.all) {
    const cached = _thumbUrlByKey.get(ref.cacheKey);
    if (cached) {
      urls.push(cached);
    } else if (triggerLoad) {
      enqueueThumb(ref, false);
    } else if (ref.stUrl) {
      // 未打开画廊时仅保留计数占位，不在主屏触发原图下载
      urls.push(`local-pending://${ref.cacheKey}`);
    } else {
      urls.push(`local-pending://${ref.cacheKey}`);
    }
  }
  return urls;
}

export function getLocalGalleryCount(targetKey: string): number {
  const cfg = getLocalGalleryConfig();
  if (!cfg.includeOthersInGallery) return 0;
  return _entriesByTarget.get(targetKey)?.all.length || 0;
}

export interface LocalGalleryPageItem {
  fileName: string;
  thumbUrl: string;
  fullRef: string;
  loading: boolean;
}

/** 分页懒加载某角色的本地画廊（仅对当前可见页入队压缩，100 张原图也能 0 卡顿打开） */
export function getLocalGalleryPage(
  targetKey: string,
  offset = 0,
  limit = 24,
): { total: number; items: LocalGalleryPageItem[] } {
  const cfg = getLocalGalleryConfig();
  if (!cfg.includeOthersInGallery) return { total: 0, items: [] };
  const entry = _entriesByTarget.get(targetKey);
  if (!entry || !entry.all.length) return { total: 0, items: [] };
  const slice = entry.all.slice(offset, offset + limit);
  const items: LocalGalleryPageItem[] = slice.map(ref => {
    const thumb = _thumbUrlByKey.get(ref.cacheKey) || '';
    if (!thumb) enqueueThumb(ref, false);
    return {
      fileName: ref.fileName,
      thumbUrl: thumb,
      fullRef: thumb || ref.stUrl || '',
      loading: !thumb,
    };
  });
  return { total: entry.all.length, items };
}

/** 点开大图（Lightbox）时按需解析高清原图 URL（仅加载用户正在看的这一张！） */
export async function resolveLocalFullImageUrl(thumbOrUrl: string): Promise<string> {
  const ref = _refByThumbUrl.get(thumbOrUrl) || _refByFullUrl.get(thumbOrUrl);
  if (!ref) return thumbOrUrl;
  if (ref.source === 'st_images' && ref.stUrl) return ref.stUrl;
  if (ref.source === 'dir_picker' && ref.fileHandle) {
    try {
      const f = await ref.fileHandle.getFile();
      return URL.createObjectURL(f);
    } catch {
      return thumbOrUrl;
    }
  }
  return thumbOrUrl;
}

export function listScannedLocalCharacters(): Array<{ targetKey: string; folder: string; primaryName: string; count: number; hasThumb: boolean }> {
  return Array.from(_entriesByTarget.values())
    .sort((a, b) => ZH_COLLATOR.compare(a.folder, b.folder))
    .map(e => ({
      targetKey: e.targetKey,
      folder: e.folder,
      primaryName: e.primary.fileName,
      count: e.all.length,
      hasThumb: _thumbUrlByKey.has(e.primary.cacheKey),
    }));
}

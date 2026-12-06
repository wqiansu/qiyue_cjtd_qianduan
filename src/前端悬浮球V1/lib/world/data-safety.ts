/**
 * 世界套件数据安全辅助。
 *
 * 这里仅保存诊断元数据，不改变任何业务数据形状或 localStorage key。
 * 诊断内容必须脱敏：不保存图片正文、提示词、聊天正文或 API 凭据。
 */

export const IMAGE_MIME_ALLOWLIST = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const IMAGE_WARN_BYTES = 5 * 1024 * 1024;
export const IMAGE_TOTAL_WARN_BYTES = 25 * 1024 * 1024;
export const IMAGE_LIBRARY_WARN_COUNT = 100;
const MAX_DIAGNOSTICS = 200;
// 避免损坏或恶意输入在解析前占用过多内存；正常 5 MiB 图片 data URL 低于此值。
export const MAX_DATA_URL_CHARS = 16 * 1024 * 1024;

export type DataSafetyDiagnostic = {
  kind: 'image' | 'storage';
  code: string;
  timestamp: number;
  key?: string;
  detail?: string;
};

const diagnostics: DataSafetyDiagnostic[] = [];

function safeDetail(value: unknown): string | undefined {
  if (value == null) return undefined;
  // 诊断只接受短的结构化描述，避免误把原文、data URL 或密钥写入内存/日志。
  return String(value).replace(/[\r\n\t]+/g, ' ').slice(0, 160);
}

export function recordDataSafetyDiagnostic(
  diagnostic: Omit<DataSafetyDiagnostic, 'timestamp'>,
): void {
  diagnostics.push({
    ...diagnostic,
    timestamp: Date.now(),
    key: diagnostic.key?.slice(0, 120),
    detail: safeDetail(diagnostic.detail),
  });
  if (diagnostics.length > MAX_DIAGNOSTICS) diagnostics.splice(0, diagnostics.length - MAX_DIAGNOSTICS);
}

export function getDataSafetyDiagnostics(): DataSafetyDiagnostic[] {
  return diagnostics.map(item => ({ ...item }));
}

export function clearDataSafetyDiagnostics(): void {
  diagnostics.length = 0;
}

export type ImageDataUrlInfo = {
  mime: string;
  bytes: number;
};

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i;

/** 只解析图片 data URL，不读取或保留正文。 */
export function inspectImageDataUrl(value: string): ImageDataUrlInfo | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  if (value.length > MAX_DATA_URL_CHARS) {
    recordDataSafetyDiagnostic({ kind: 'image', code: 'data-url-too-long', detail: String(value.length) });
    return null;
  }
  const match = DATA_URL_RE.exec(value.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  if (!(IMAGE_MIME_ALLOWLIST as readonly string[]).includes(mime)) return null;
  const payload = match[2].replace(/\s/g, '');
  if (!payload || payload.length % 4 === 1 || !/^[a-z0-9+/]*={0,2}$/i.test(payload)) {
    return null;
  }
  // base64 每四个字符对应最多三个字节；末尾 padding 需要扣除。
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  const bytes = Math.max(0, Math.floor(payload.length * 3 / 4) - padding);
  return { mime, bytes };
}

export type ImageFileCheck = {
  accepted: boolean;
  warning?: 'size';
  message?: string;
};

/**
 * MIME 不在白名单时拒绝；超过建议大小只警告并继续读取，保持旧的“允许保存”体验。
 */
export function validateImageFile(file: { type?: string; size?: number }, warnBytes = IMAGE_WARN_BYTES): ImageFileCheck {
  const mime = String(file?.type || '').toLowerCase();
  if (!(IMAGE_MIME_ALLOWLIST as readonly string[]).includes(mime)) {
    recordDataSafetyDiagnostic({ kind: 'image', code: 'mime-not-allowed', detail: mime || 'missing-mime' });
    return { accepted: false, message: '图片格式不受支持，仅允许 PNG、JPEG、WebP 或 GIF。' };
  }
  const size = Number(file?.size || 0);
  if (!Number.isFinite(size) || size < 0) {
    recordDataSafetyDiagnostic({ kind: 'image', code: 'invalid-size', detail: mime });
    return { accepted: false, message: '图片大小信息无效。' };
  }
  if (size > warnBytes) {
    recordDataSafetyDiagnostic({ kind: 'image', code: 'size-warning', detail: `${mime};${size}` });
    return {
      accepted: true,
      warning: 'size',
      message: `图片约 ${(size / 1048576).toFixed(1)}MB，超过建议大小 ${(warnBytes / 1048576).toFixed(0)}MB，仍可继续保存。`,
    };
  }
  return { accepted: true };
}

export function validateImageDataUrl(value: string): ImageDataUrlInfo | null {
  const info = inspectImageDataUrl(value);
  if (!info) {
    recordDataSafetyDiagnostic({ kind: 'image', code: 'invalid-data-url', detail: 'data-url' });
  }
  return info;
}

export type StoredImageAudit = {
  count: number;
  totalBytes: number;
  dataUrlCount: number;
  remoteCount: number;
  oversizeCount: number;
  keys: string[];
};

const IMAGE_FIELD_RE = /(?:avatar|banner|cover|image|img|photo|sticker|background)/i;
const REMOTE_IMAGE_RE = /^(?:https?:|blob:)/i;

/**
 * 以字段名为线索统计已存图片，不返回图片正文。用于设置页诊断与总量警告。
 */
export function auditStoredImages(storageKeys: string[]): StoredImageAudit {
  const result: StoredImageAudit = { count: 0, totalBytes: 0, dataUrlCount: 0, remoteCount: 0, oversizeCount: 0, keys: [] };
  const seen = new Set<string>();
  const visit = (value: unknown, field = ''): void => {
    if (typeof value === 'string') {
      if (!IMAGE_FIELD_RE.test(field)) return;
      const data = inspectImageDataUrl(value);
      if (data) {
        result.count += 1; result.dataUrlCount += 1; result.totalBytes += data.bytes;
        if (data.bytes > IMAGE_WARN_BYTES) result.oversizeCount += 1;
      } else if (/^data:image\//i.test(value.trim())) {
        recordDataSafetyDiagnostic({ kind: 'image', code: 'invalid-data-url', detail: field });
      } else if (REMOTE_IMAGE_RE.test(value)) {
        result.count += 1; result.remoteCount += 1;
      }
      return;
    }
    if (Array.isArray(value)) { value.forEach(item => visit(item, field)); return; }
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) visit(child, key);
  };
  for (const key of storageKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed: unknown = JSON.parse(raw);
      const before = result.count;
      visit(parsed);
      if (result.count > before && !seen.has(key)) { seen.add(key); result.keys.push(key); }
    } catch (error) {
      void error;
      recordDataSafetyDiagnostic({ kind: 'storage', code: 'image-audit-read-failed', key });
    }
  }
  if (result.totalBytes > IMAGE_TOTAL_WARN_BYTES || result.count > IMAGE_LIBRARY_WARN_COUNT) {
    recordDataSafetyDiagnostic({ kind: 'image', code: 'library-size-warning', detail: `${result.count};${result.totalBytes}` });
  }
  return result;
}

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_data_safety__ = {
    getDataSafetyDiagnostics,
    clearDataSafetyDiagnostics,
    inspectImageDataUrl,
    validateImageFile,
    validateImageDataUrl,
    auditStoredImages,
    IMAGE_WARN_BYTES,
    IMAGE_TOTAL_WARN_BYTES,
    IMAGE_LIBRARY_WARN_COUNT,
    MAX_DATA_URL_CHARS,
  };
} catch (error) { void error; }

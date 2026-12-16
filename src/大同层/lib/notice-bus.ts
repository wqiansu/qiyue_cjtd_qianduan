/**
 * 大同层 · 内部高定通知总线（不依赖外部 toastr / 浏览器弹窗）
 */

import { ref } from 'vue';

export type DtcNoticeKind = 'info' | 'success' | 'warn';

export type DtcNoticeItem = {
  id: string;
  kind: DtcNoticeKind;
  message: string;
  undoLabel?: string;
  undo?: () => void | Promise<void>;
};

export const dtcNotices = ref<DtcNoticeItem[]>([]);
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function dismissDtcNotice(id: string): void {
  const t = timers.get(id);
  if (t) {
    clearTimeout(t);
    timers.delete(id);
  }
  dtcNotices.value = dtcNotices.value.filter(n => n.id !== id);
}

export function pushDtcNotice(args: {
  message: string;
  kind?: DtcNoticeKind;
  durationMs?: number;
  undoLabel?: string;
  undo?: () => void | Promise<void>;
}): string {
  const id = `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const item: DtcNoticeItem = {
    id,
    kind: args.kind || 'info',
    message: args.message,
    undoLabel: args.undoLabel,
    undo: args.undo,
  };
  dtcNotices.value = [...dtcNotices.value.slice(-3), item];
  const ms = args.durationMs ?? 3400;
  if (ms > 0) {
    timers.set(
      id,
      setTimeout(() => dismissDtcNotice(id), ms),
    );
  }
  return id;
}

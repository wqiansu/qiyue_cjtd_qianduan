/**
 * 大同层 · 原生世界书实时激活监听总线（纯 TS 轻量反应式，开卡即运行）
 */

import { ref } from 'vue';
import { getRoot } from './v1-bridge';

export interface DtcActivatedEntry {
  world: string;
  comment: string;
  keys: string[];
  uid: string;
}

export interface DtcActivationRound {
  id: string;
  ts: number;
  entries: DtcActivatedEntry[];
}

const MAX_ROUNDS = 24;
export const activationRounds = ref<DtcActivationRound[]>([]);

let listening = false;
let stopFn: (() => void) | null = null;

export function startDtcActivationBus(): void {
  if (listening) return;
  try {
    const root = getRoot() as any;
    const evOn = (window as any).eventOn || root?.eventOn;
    const evOff =
      (window as any).eventRemoveListener ||
      root?.eventRemoveListener ||
      (window as any).eventOff ||
      root?.eventOff;
    const events = (window as any).tavern_events || root?.tavern_events || {};
    const evtName = events.WORLD_INFO_ACTIVATED || 'world_info_activated';
    if (typeof evOn !== 'function') return;

    const handler = (rawEntries: any) => {
      try {
        const arr = Array.isArray(rawEntries) ? rawEntries : [];
        const entries: DtcActivatedEntry[] = arr.map((e: any, idx: number) => {
          const ks = Array.isArray(e?.key) ? e.key : Array.isArray(e?.keys) ? e.keys : [];
          return {
            world: String(e?.world || '未命名世界书'),
            comment: String(e?.comment || e?.name || '(无名条目)'),
            keys: ks.map((k: unknown) => String(k || '').trim()).filter(Boolean),
            uid: String(e?.uid ?? idx),
          };
        });
        const next: DtcActivationRound = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ts: Date.now(),
          entries,
        };
        activationRounds.value = [next, ...activationRounds.value].slice(0, MAX_ROUNDS);
      } catch {
        /* ignore */
      }
    };

    const sub = evOn(evtName, handler);
    stopFn =
      typeof sub?.stop === 'function'
        ? () => {
            try {
              sub.stop();
            } catch {
              /* ignore */
            }
          }
        : typeof sub === 'function'
          ? sub
          : () => {
              try {
                evOff?.(evtName, handler);
              } catch {
                /* ignore */
              }
            };
    listening = true;
  } catch {
    /* ignore */
  }
}

export function clearDtcActivationRounds(): void {
  activationRounds.value = [];
}

export function stopDtcActivationBus(): void {
  try {
    stopFn?.();
  } catch {
    /* ignore */
  }
  stopFn = null;
  listening = false;
}

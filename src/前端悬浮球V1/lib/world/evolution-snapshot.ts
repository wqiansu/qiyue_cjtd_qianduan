import { WORLD_LS_KEYS, readWorldJson, readWorldRaw, writeWorldJson, restoreWorldRaw, hasPendingWorldWrite } from './world-store';
import { getTavernChatId } from '../tavern-api';

type RawState = Record<string, string | null>;
export type EvolutionBase = { chatId: string; appId: string; sourceRevision: string; storeKeys: string[]; actorIds: string[]; before: RawState; lockRaw: string | null };
export type EvolutionSnapshot<T = RawState> = { snapshotId: string; chatId: string; appId: string; sourceRevision: string; createdAt: number; data: T; storeKeys: string[]; actorIds: string[] };
export type EvolutionCommitStatus = 'committed' | 'conflict' | 'failed' | 'blocked';
export type StagedEvolution<T = unknown> = EvolutionBase & { snapshotId: string; createdAt: number; data: T; status: 'staged' | EvolutionCommitStatus; recoveryState?: RawState };
const KEY = WORLD_LS_KEYS.evoSnapshots;
const STAGED_KEY = WORLD_LS_KEYS.evoStaged;
const LOCK_KEY = WORLD_LS_KEYS.evoLocks;
const LIMIT = 8;
const id = () => `evo-snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export function evolutionChatId(): string {
  try {
    const direct = (globalThis as any).SillyTavern?.getCurrentChatId?.();
    if (direct) return String(direct);
  } catch { /* ignore */ }
  return getTavernChatId() || '';
}
function readState(keys: string[], allowPending = false): RawState | null {
  const state: RawState = {};
  for (const key of keys) { const raw = readWorldRaw(key); if (raw === undefined || (!allowPending && hasPendingWorldWrite(key))) return null; state[key] = raw; }
  return state;
}
function revision(state: RawState): string {
  let hash = 2166136261;
  const text = JSON.stringify(state);
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
function sameState(a: RawState | null, b: RawState): boolean { return !!a && Object.keys(b).every(key => a[key] === b[key]); }
function persist(key: string, data: unknown): boolean { return writeWorldJson(key, data) && readWorldRaw(key) === JSON.stringify(data) && !hasPendingWorldWrite(key); }
function persistStage(staged: StagedEvolution | null): boolean {
  const raw = readWorldJson<Record<string, StagedEvolution>>(STAGED_KEY, {});
  const map = raw && typeof raw === 'object' && !('snapshotId' in raw) ? clone(raw) : {};
  const chat = staged?.chatId || evolutionChatId();
  if (staged) map[chat] = staged; else delete map[chat];
  return persist(STAGED_KEY, map);
}
export function isEvolutionLocked(actorId: string): boolean {
  return !!readWorldJson<Record<string, Record<string, boolean>>>(LOCK_KEY, {})[evolutionChatId()]?.[actorId];
}
export function setEvolutionLocked(actorId: string, locked: boolean): boolean {
  const chat = evolutionChatId(); if (!chat) return false;
  const map = clone(readWorldJson<Record<string, Record<string, boolean>>>(LOCK_KEY, {}));
  map[chat] = { ...map[chat] };
  if (locked) map[chat][actorId] = true; else delete map[chat][actorId];
  return persist(LOCK_KEY, map);
}
export function captureEvolutionBase(storeKeys: string[], actorIds: string[]): EvolutionBase | null {
  const chatId = evolutionChatId();
  const before = readState([...new Set(storeKeys)]);
  const lockRaw = readWorldRaw(LOCK_KEY);
  if (!chatId || !before || lockRaw === undefined || hasPendingWorldWrite(LOCK_KEY) || actorIds.some(isEvolutionLocked)) return null;
  return { chatId, appId: 'evolution', storeKeys: Object.keys(before), actorIds: [...actorIds], sourceRevision: revision(before), before, lockRaw };
}
export function listEvolutionSnapshots<T = RawState>(): EvolutionSnapshot<T>[] {
  const list = readWorldJson<EvolutionSnapshot<T>[]>(KEY, []);
  return Array.isArray(list) ? clone(list).filter(x => x && Array.isArray(x.storeKeys)).sort((a, b) => b.createdAt - a.createdAt) : [];
}
export function createEvolutionSnapshot(scope: EvolutionBase): EvolutionSnapshot | null {
  const snapshot = { snapshotId: id(), chatId: scope.chatId, appId: scope.appId, sourceRevision: scope.sourceRevision, createdAt: Date.now(), storeKeys: [...scope.storeKeys], actorIds: [...scope.actorIds], data: clone(scope.before) };
  return persist(KEY, [snapshot, ...listEvolutionSnapshots()].slice(0, LIMIT)) ? snapshot : null;
}
export function stageEvolutionCandidate<T>(scope: EvolutionBase, data: T): StagedEvolution<T> | null {
  if (evolutionChatId() !== scope.chatId) return null;
  const previous = readStagedEvolution();
  if (previous && previous.status !== 'committed') return null;
  const staged: StagedEvolution<T> = { ...clone(scope), snapshotId: id(), createdAt: Date.now(), data: clone(data), status: 'staged' };
  if (!persistStage(staged)) return null;
  return staged;
}
function restore(state: RawState): boolean {
  let ok = true;
  for (const [key, raw] of Object.entries(state)) if (!restoreWorldRaw(key, raw)) ok = false;
  return ok && sameState(readState(Object.keys(state)), state);
}
function mark(staged: StagedEvolution, status: EvolutionCommitStatus): EvolutionCommitStatus {
  staged.status = status;
  persistStage(staged);
  return status;
}
export function commitStagedEvolution<T>(staged: StagedEvolution<T>, commit: (data: T) => void): EvolutionCommitStatus {
  // Never write even diagnostic state to the new chat on a stale completion.
  if (evolutionChatId() !== staged.chatId) return 'conflict';
  const current = readStagedEvolution();
  if (current?.snapshotId !== staged.snapshotId || current.status !== 'staged') return 'conflict';
  if (!sameState(readState(staged.storeKeys), staged.before) || readWorldRaw(LOCK_KEY) !== staged.lockRaw || staged.actorIds.some(isEvolutionLocked)) return mark(staged, 'conflict');
  if (!createEvolutionSnapshot(staged)) return mark(staged, 'failed');
  try {
    commit(clone(staged.data));
    if (!readState(staged.storeKeys)) throw new Error('evolution write not persisted');
    if (!persistStage({ ...staged, status: 'committed' })) throw new Error('evolution receipt not persisted');
  } catch {
    const recovered = restore(staged.before);
    const after = readState(staged.storeKeys, true);
    if (after) staged.recoveryState = after;
    return mark(staged, recovered ? 'failed' : 'blocked');
  }
  return 'committed';
}
export function clearStagedEvolution(): boolean {
  const staged = readStagedEvolution();
  if (staged && (staged.chatId !== evolutionChatId() || staged.status === 'blocked')) return false;
  return persistStage(null);
}
export function readStagedEvolution<T = unknown>(): StagedEvolution<T> | null {
  const raw = readWorldJson<Record<string, StagedEvolution<T>> | StagedEvolution<T> | null>(STAGED_KEY, null);
  const staged = raw && ('snapshotId' in raw ? raw as StagedEvolution<T> : raw[evolutionChatId()] as StagedEvolution<T>);
  return staged && typeof staged === 'object' && Array.isArray(staged.storeKeys) && staged.before ? clone(staged) : null;
}
export function recoverStagedEvolution(): EvolutionCommitStatus {
  const staged = readStagedEvolution();
  if (!staged || staged.chatId !== evolutionChatId() || !staged.recoveryState || !sameState(readState(staged.storeKeys, true), staged.recoveryState)) return 'conflict';
  return mark(staged, restore(staged.before) ? 'failed' : 'blocked');
}
export function restoreEvolutionSnapshot(snapshotId: string, expectedBase?: EvolutionBase): EvolutionCommitStatus {
  const snapshot = listEvolutionSnapshots().find(x => x.snapshotId === snapshotId && x.chatId === evolutionChatId());
  if (!snapshot) return 'conflict';
  const base = expectedBase || captureEvolutionBase(snapshot.storeKeys, snapshot.actorIds);
  if (!base) return 'conflict';
  const staged = stageEvolutionCandidate(base, snapshot.data);
  if (!staged) return 'failed';
  return commitStagedEvolution(staged, state => { if (!restore(state)) throw new Error('restore failed'); });
}
try { (globalThis as any).__th_world_evolution_snapshot__ = { listEvolutionSnapshots, captureEvolutionBase, stageEvolutionCandidate, commitStagedEvolution, clearStagedEvolution, readStagedEvolution, recoverStagedEvolution, restoreEvolutionSnapshot, isEvolutionLocked, setEvolutionLocked }; } catch { /* non-browser */ }

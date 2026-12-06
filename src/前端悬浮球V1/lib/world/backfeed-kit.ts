// ============================================================================
// backfeed-kit.ts — 统一「一键带回主聊」反哺默认通道偏好
// 让 15 个世界应用里的「加入注入 / 带回主聊」按玩家选定的首选通道直达：
//   - stash   : 仅入注入暂存夹（默认，在 PC 注入台统一审阅后投放）
//   - persist : 同步直挂「主聊·持续生效」（不改历史，随时在注入台暂停/删）
//   - floor   : 同步塞进酒馆输入框草稿（便于手改后随本轮发出）
// ============================================================================
import { readWorldJson, writeWorldJson } from './world-store';

export type BackfeedQuickMode = 'stash' | 'persist' | 'floor';

const LS_BACKFEED = '_th_world_backfeed_pref_v1';

export const BACKFEED_OPTIONS: readonly { value: BackfeedQuickMode; label: string; short: string; hint: string }[] = [
  { value: 'stash', label: '仅入暂存夹（去注入台审阅）', short: '暂存待审', hint: '最稳妥：先集中收进注入暂存夹，打开 PC 注入台统一挑选投放' },
  { value: 'persist', label: '一键直挂 · 主聊持续生效', short: '直挂持续', hint: '点「带回主聊」后立即作为持续生效项挂载到主聊，不改历史消息' },
  { value: 'floor', label: '一键塞进 · 酒馆输入框', short: '直塞输入框', hint: '点「带回主聊」后立即追加到聊天输入框草稿，方便手改发出' },
];

export function getBackfeedMode(): BackfeedQuickMode {
  const raw = readWorldJson<{ mode?: string } | null>(LS_BACKFEED, null);
  const m = raw?.mode;
  return m === 'persist' || m === 'floor' ? m : 'stash';
}

export function setBackfeedMode(mode: BackfeedQuickMode): BackfeedQuickMode {
  const next: BackfeedQuickMode = mode === 'persist' || mode === 'floor' ? mode : 'stash';
  writeWorldJson(LS_BACKFEED, { mode: next });
  return next;
}

export function getBackfeedOption(mode = getBackfeedMode()) {
  return BACKFEED_OPTIONS.find(o => o.value === mode) || BACKFEED_OPTIONS[0];
}

/** 统一生成「带回主聊」操作完成提示，准确反映当前首选通道 */
export function backfeedToastText(subject?: string, mode = getBackfeedMode()): string {
  const prefix = subject ? `已将「${subject}」带回主聊` : '已带回主聊';
  if (mode === 'persist') return `${prefix}（已直挂主聊·持续生效）`;
  if (mode === 'floor') return `${prefix}（已塞入酒馆输入框）`;
  return `${prefix}（已入暂存夹，可在 PC 注入台统一投放）`;
}

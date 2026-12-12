// wechat-helpers.ts — 微信纯辅助函数、时间/亲密度指令与表情面板渲染
import { esc, safeCssUrl, safeImgUrl } from '../../lib/dom-utils';
import { getRoot } from '../../lib/tavern-api';
import { iconHtml } from '../../lib/icons';
import { getContact, type WorldContact } from '../../lib/world/contacts';
import { getPromptText } from '../../lib/world/world-prompts';
import { planCount, isFeatureOn } from '../../lib/world/api-plan';
import { buildInjectFromKeys, listWorldbookEntries } from '../../lib/world/worldbook';
import {
  type WxChat, type WxSticker, getWxSettings, userDisplayName, getUserInfo, getStickers,
} from '../../lib/world/wechat-store';
import {
  STICKER_CATS, isBuiltinStickerId,
} from '../../lib/world/wx-stickers';

// ==================== 工具 ====================
export function timeLabel(ts: number): string {
  try {
    const d = new Date(ts); const now = new Date();
    const hh = String(d.getHours()).padStart(2, '0'); const mm = String(d.getMinutes()).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) return `${hh}:${mm}`;
    const yd = new Date(now); yd.setDate(now.getDate() - 1);
    if (d.toDateString() === yd.toDateString()) return `昨天 ${hh}:${mm}`;
    return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
  } catch (e) { void e; return ''; }
}
export function avatarHtml(name: string, url?: string, cls = ''): string {
  const safeUrl = safeCssUrl(url);
  if (safeUrl) return `<span class="thw-wx-av ${cls}" style="background-image:url('${safeUrl}')"></span>`;
  const ch = (name || '?').trim().charAt(0) || '?';
  return `<span class="thw-wx-av thw-wx-av-txt ${cls}">${esc(ch)}</span>`;
}
export function contactName(id: string): string { return id === 'me' ? userDisplayName() : (getContact(id)?.name || '未知'); }
export function contactAvatar(id: string, cls = ''): string {
  if (id === 'me') return avatarHtml(userDisplayName(), getUserInfo().avatar, cls);
  const c = getContact(id); return avatarHtml(c?.name || '?', c?.avatar, cls);
}
export function fullPersona(c: WorldContact | undefined): string {
  if (!c) return '一位朋友';
  const parts = [c.persona || c.name];
  const look = [c.gender ? `性别：${c.gender}` : '', c.appearance ? `外观：${c.appearance}` : ''].filter(Boolean).join('；');
  if (look) parts.push('【人物形象】' + look);
  return parts.filter(Boolean).join('\n');
}
export function groupMembers(chat: WxChat): { name: string; persona: string }[] {
  return chat.contactIds.map(id => getContact(id)).filter(Boolean).map(c => ({
    name: (c as WorldContact).name, persona: fullPersona(c as WorldContact),
  }));
}
// 关系值 → 文字标签（玩家看标签不看数字）
export function affinityLabel(v: number | undefined): { txt: string; cls: string } {
  const n = typeof v === 'number' ? v : 50;
  if (n >= 90) return { txt: '如胶似漆', cls: 'thw-wx-aff-5' };
  if (n >= 70) return { txt: '亲密', cls: 'thw-wx-aff-4' };
  if (n >= 45) return { txt: '熟络', cls: 'thw-wx-aff-3' };
  if (n >= 20) return { txt: '普通', cls: 'thw-wx-aff-2' };
  return { txt: '疏离', cls: 'thw-wx-aff-1' };
}

// ==================== 世界时间 / 时间相关 ====================
export function readWorldClock(): string {
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const d = bridge?.getCurrentData?.();
    const w = (d && typeof d === 'object') ? (d['世界信息'] || {}) : {};
    return [w?.['日期'], w?.['时间']].filter(Boolean).join(' ');
  } catch (e) { void e; return ''; }
}
export function readWorldWeather(): string {
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const d = bridge?.getCurrentData?.();
    const w = (d && typeof d === 'object') ? (d['世界信息'] || {}) : {};
    return w?.['天气'] ? String(w['天气']) : '';
  } catch (e) { void e; return ''; }
}
export function timeDirective(): string {
  const s = getWxSettings();
  const anchor = (s.worldAnchorText || '').trim() || readWorldClock();
  const mode = s.timelineMode === 'world' ? '世界时间' : '真实时间';
  const weather = readWorldWeather();
  const parts: string[] = ['【时间相关】（聊天的措辞、问候、作息都要与此刻契合）'];
  if (anchor) parts.push('· 当前时间：' + anchor + (weather ? '，' + weather : '') + '——“早/午/夜/刚睡醒/还没下班”等都以此为基准，别穿越到未发生的时段。');
  else parts.push('· 暂无明确时间，按剧情合理推断「此刻」，时间表述保持自洽。');
  parts.push('· 时间线模式：' + mode + (s.timelineMode === 'world'
    ? '——用世界观内的时间流逝叙述（时辰/天数），不要用现实日期。'
    : '——按现实先后，用「刚刚/几分钟前/晚上了」这类相对口吻。'));
  return parts.join('\n');
}
// 「未接文生图 → 抑制图片标签」指令由全 app 横切统一注入
//   （ai-chat.buildGlobalCrosscut 的「图片说明·全局」），微信不再重复注入同一段，避免同一 prompt 里
//   出现两遍近乎一样的「不要用图片标签」造成 token 浪费与措辞打架。
export function affinityDirective(chat: WxChat): string {
  if (!getWxSettings().affinityAffects) return '';
  if (chat.kind !== 'single') return '';
  const v = chat.affinity ?? 50;
  const lab = affinityLabel(v).txt;
  // 从可编辑模板读取（玩家可在提示词管理里改写四档语气）。
  const tier = v >= 70 ? '熟稔亲昵、可撒娇/打趣/直球，话里有在乎。'
    : v >= 45 ? '自然熟络，有来有往但不过分黏。'
      : v >= 20 ? '客气而略有距离，不会主动交心。'
        : '明显疏离戒备，回话简短、留有分寸，别热络。';
  // 仅取模板首行（指令体）做注入；下方「四档参考」是给玩家看的说明，不进生成。
  const tpl = (getPromptText('wechat.affinity') || '').split('\n')[0] || '';
  return tpl
    .replace(/\{\{label\}\}/g, lab)
    .replace(/\{\{value\}\}/g, String(v))
    .replace(/\{\{tier\}\}/g, tier);
}
export function chatOverrideDirective(chat: WxChat): string {
  const parts: string[] = [];
  if (chat.settings.callMe) parts.push('· 你称呼「我」为：' + chat.settings.callMe + '（保持这个称呼）。');
  if (chat.settings.mood) parts.push('· 你此刻的处境/心情：' + chat.settings.mood + '（让它渗进语气，但别每句都明说）。');
  if (chat.kind === 'group' && chat.settings.groupVibe) parts.push('· 本群的氛围/定位：' + chat.settings.groupVibe + '——成员发言要贴合这个群的调性。');
  if (!parts.length) return '';
  // 从可编辑模板读取，{{lines}} 替换为已填项。
  return (getPromptText('wechat.chatOverride') || '【角色专属设定】\n{{lines}}').replace(/\{\{lines\}\}/g, parts.join('\n'));
}

export async function buildWorldbookInject(): Promise<string> {
  const s = getWxSettings();
  // 勾了条目/绑了整本就注入（与全局同口径）。
  const keys = s.worldbookEntryKeys || [];
  if (keys.length) {
    const body = await buildInjectFromKeys(keys);
    return body ? `【本作背景设定，供参考界定，勿逐字复述】\n${body}` : '';
  }
  if (!s.worldbookIds.length) return '';
  const chunks: string[] = [];
  for (const book of s.worldbookIds) {
    try {
      const entries = await listWorldbookEntries(book);
      const body = entries.filter(e => e.enabled !== false).map(e => String(e.content || '').trim()).filter(Boolean).join('\n---\n');
      if (body) chunks.push(`【${book}】\n${body}`);
    } catch (e) { void e; }
  }
  return chunks.length ? `【本作背景设定，供参考界定，勿逐字复述】\n${chunks.join('\n\n')}` : '';
}
export function wxJailbreak(): string { return (getPromptText('wechat.jailbreak') || '').trim(); }
export function fillVars(tpl: string, vars: Record<string, string | number | undefined>): string {
  return tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, k: string) => { const v = vars[k]; return v == null ? '' : String(v); });
}
// API 利用开关必须同时约束请求提示词与结果消费者：关闭「多条气泡」时，
// 无论会话级数量设置如何，都只允许落库一条消息，避免 UI 开关只是展示。
export function effSingleBubbles(chat: WxChat): number {
  if (!isFeatureOn('wechat', 'multiBubble')) return 1;
  return chat.settings.maxBubbles ?? planCount('wechat', 'maxBubbles');
}
export function effGroupSpeakers(chat: WxChat): number { return chat.settings.maxSpeakers ?? planCount('wechat', 'maxSpeakers'); }
export function effGroupBubbles(chat: WxChat): number {
  if (!isFeatureOn('wechat', 'multiBubble')) return 1;
  return chat.settings.maxBubbles ?? planCount('wechat', 'groupBubbles');
}

// 将 API 利用开关写进本轮可见协议，确保模型知道关闭的能力不可产出；
// 解析层仍有对应兜底，避免模型忽略提示词时把禁用标签写入消息。
export function apiFeatureDirective(): string {
  const rules: string[] = [];
  if (!isFeatureOn('wechat', 'multiBubble')) rules.push('本轮只发送一条完整消息，不要拆成多条气泡。');
  if (!isFeatureOn('wechat', 'inlineAction')) rules.push('本轮只输出普通文字，不要使用[图片]、[语音]、[转账]、[红包]、[表情]、[位置]、[通话]等动作标签。');
  if (!isFeatureOn('wechat', 'innerVoice')) rules.push('本轮不要输出[内心]（……）或任何内心独白字段。');
  return rules.length ? '【本轮已关闭的输出能力】\n' + rules.join('\n') : '';
}

// ==================== 表情面板 ====================
// 310 个内置 + 玩家自定义，分 tab 浏览。分类元数据来自 lib/world/wx-stickers.ts。
export function stickerCellHtml(st: WxSticker, del = false): string {
  const safeUrl = safeImgUrl(st.url);
  const body = safeUrl
    ? `<img src="${esc(safeUrl)}" alt="${esc(st.name)}" loading="lazy">`
    : `<span class="thw-wx-st-emoji">${esc(st.name)}</span>`;
  // 一个 emoji 走大字号；梗图 / 颜文字这类长文本走小字号，否则会在格子里溢出。
  // 颜文字再宽一档（跨三格）：(ノಠ益ಠ)ノ彡┻━┻ 这种十几字符的，跨两格仍会被裁掉两头。
  const isTxt = !st.url && [...(st.name || '')].length > 2;
  const isKao = isTxt && st.cat === 'kao';
  const x = del ? `<span class="thw-wx-st-del" data-wx-st-del="${esc(st.id)}" title="删除">${iconHtml('fa-xmark')}</span>` : '';
  return `<button class="thw-wx-st-cell${isTxt ? ' is-txt' : ''}${isKao ? ' is-kao' : ''}" data-wx-st="${esc(st.id)}" type="button" title="${esc(st.desc || st.name)}">${body}${x}</button>`;
}
export function stickerGridHtml(cat: string): string {
  const all = getStickers();
  if (cat === 'mine') {
    const mine = all.filter(s => !isBuiltinStickerId(s.id));
    return mine.length
      ? mine.map(s => stickerCellHtml(s, true)).join('')
      : '<div class="thw-wx-stp-empty">还没有收藏。下面可以加 emoji 文字，也可以贴图片 URL。</div>';
  }
  const list = cat === 'all' ? all : all.filter(s => s.cat === cat);
  return list.map(s => stickerCellHtml(s)).join('') || '<div class="thw-wx-stp-empty">这一类还没有表情</div>';
}
export function stickerTabsHtml(stCat: string): string {
  const _stCat = stCat;
  const tabs = [
    { id: 'all', label: '全部', icon: '✨' },
    ...STICKER_CATS.map(c => ({ id: c.id, label: c.label, icon: c.icon })),
    { id: 'mine', label: '我的', icon: '📌' },
  ];
  return tabs.map(t => `<button class="thw-wx-stp-tab${_stCat === t.id ? ' on' : ''}" data-wx-st-cat="${t.id}" type="button"><span class="thw-wx-stp-tab-ico">${esc(t.icon)}</span>${esc(t.label)}</button>`).join('');
}
// 颜文字 / 梗图两类的条目宽度差得太多（从「(・∀・)」到「(ノಠ益ಠ)ノ彡┻━┻」），
// 塞进等宽网格必然裁字，所以这两类改用 flex chips：宽度按内容走，单行不换。
export function chipLayout(cat: string): boolean { return cat === 'kao' || cat === 'meme'; }
export function renderStickerPanelHtml(stCat: string): string {
  const _stCat = stCat;
  const mine = getStickers().filter(s => !isBuiltinStickerId(s.id)).length;
  return `<div class="thw-wx-stp">
    <div class="thw-wx-stp-tabs">${stickerTabsHtml(_stCat)}</div>
    <div class="thw-wx-stp-scroll"><div class="thw-wx-stp-grid${chipLayout(_stCat) ? ' is-chips' : ''}" data-wx-st-grid>${stickerGridHtml(_stCat)}</div></div>
    <details class="thw-wx-stp-add"${_stCat === 'mine' ? ' open' : ''}>
      <summary>${iconHtml('fa-plus')} 添加我的表情（已有 ${mine} 个）</summary>
      <div class="thw-wx-stp-form">
        <input type="text" class="thw-input th-wx-st-name" placeholder="表情文字 / emoji（如 😺 或 🐶 狗头）">
        <div class="thw-wx-upload-row"><input type="text" class="thw-input th-wx-st-url" placeholder="图片 URL（可选，留空按文字显示）"><button class="thw-btn thw-btn-mini" data-wx-upload="th-wx-st-url" type="button">${iconHtml('fa-image')}</button></div>
        <input type="text" class="thw-input th-wx-st-desc" placeholder="描述（可选：这个表情是什么情绪，方便 AI 理解）">
        <button class="thw-btn-primary thw-btn-mini" data-wx-st-add type="button">${iconHtml('fa-plus')} 加入收藏</button>
      </div>
    </details>
  </div>`;
}


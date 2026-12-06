// tangxin-helpers.ts — 糖心直播纯展示辅助、主题配色、生态指令与弹窗模板
import { esc, safeCssUrl } from '../../lib/dom-utils';
import { worldRuntime } from '../../lib/runtime-scope';
import { getRoot } from '../../lib/tavern-api';
import { iconHtml } from '../../lib/icons';
import { getContacts } from '../../lib/world/contacts';
import { readTavernFloors } from '../../lib/world/ai-chat';
import { getPromptText, isPromptOverridden, listPromptTemplates } from '../../lib/world/world-prompts';
import { wbPickerHtml } from '../../lib/world/wb-picker';
import { buildInjectFromKeys } from '../../lib/world/worldbook';
import { buildEcoDirective } from '../../lib/world/eco-kit';
import { apiPlanPanelHtml, promptWbBindHtml, aiPromptEditorHtml } from './world-app-settings';
import { getRoom, getProfile, getSettings, getBills } from '../../lib/world/tangxin-store';

// 界面配色可选项（情欲粉·魅惑系，本 app 独立保存，不影响全局外观）
export const ACCENTS: { key: string; label: string; from: string; to: string }[] = [
  { key: 'pink', label: '甜心粉', from: '#ffa6cf', to: '#f07bb2' },
  { key: 'lav', label: '薰衣紫', from: '#d3a6ff', to: '#f08fd0' },
  { key: 'rose', label: '蜜桃酡', from: '#ffb3c1', to: '#f47a96' },
  { key: 'peach', label: '蜜糖橘', from: '#ffc4a0', to: '#ff9bbf' },
  { key: 'violet', label: '梦境蓝紫', from: '#b8a6ff', to: '#f090c8' },
];
export function accentDef(key: string) { return ACCENTS.find(a => a.key === key) || ACCENTS[0]; }

// 礼物经济表（金币价值，影响主播回应热度）
export const GIFTS: { name: string; coin: number; icon: string }[] = [
  { name: '小心心', coin: 1, icon: '💗' },
  { name: '棒棒糖', coin: 5, icon: '🍭' },
  { name: '玫瑰', coin: 10, icon: '🌹' },
  { name: '香水', coin: 52, icon: '🧴' },
  { name: '跑车', coin: 520, icon: '🏎️' },
  { name: '火箭', coin: 1000, icon: '🚀' },
  { name: '皇冠', coin: 3000, icon: '👑' },
  { name: '城堡', coin: 6666, icon: '🏰' },
  { name: '嘉年华', coin: 88888, icon: '🎆' },
];
export function giftCoin(name: string): number { return GIFTS.find(g => g.name === name)?.coin ?? 1; }


// PLACEHOLDER_HELPERS
export function worldInfoBlock(): string {
  const s = getSettings();
  if (!s.useFloors) return '';
  const floors = readTavernFloors(s.floorCount);
  return floors.trim() ? `【最近剧情参考】\n${floors}` : '';
}
export async function buildWbInject(): Promise<string> {
  const s = getSettings();
  if (!(s.worldbookEntryKeys || []).length) return '';   // 勾了条目就注入
  const body = await buildInjectFromKeys(s.worldbookEntryKeys || []);
  return body ? `\n\n【本作背景设定，供参考界定，勿逐字复述】\n${body}` : '';
}
export function tangxinJailbreak(): string { return (getPromptText('tangxin.jailbreak') || '').trim(); }
export function cover(name: string): string {
  return `<span class="thw-my-cover">${esc((name || '?').slice(0, 1))}</span>`;
}
export function fmtFans(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(n % 10000 === 0 ? 0 : 1) + '万';
  return String(n);
}
// 在线人数量级感（1.2k / 1.2w）
export function fmtOnline(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + 'w';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(n || 0);
}
// 好感度 5 阶文字标签（路人→眼熟→暧昧→金主专属→线下奔现）
export function favorStage(favor?: number): { idx: number; label: string } {
  const f = typeof favor === 'number' ? favor : 0;
  if (f >= 90) return { idx: 5, label: '线下奔现' };
  if (f >= 70) return { idx: 4, label: '金主专属' };
  if (f >= 45) return { idx: 3, label: '暧昧拉扯' };
  if (f >= 20) return { idx: 2, label: '眼熟常客' };
  return { idx: 1, label: '路人观众' };
}
// 互动风格 / 尺度注入（玩家自由：弹幕露骨度、主播主动、好感难度、是否允许极端题材）
// 包装语从可编辑模板 tangxin.style 读，档位文字按设置即时替换。
export function styleDirective(): string {
  const s = getSettings();
  const spicy = ['极克制含蓄', '偏含蓄', '正常露骨', '相当露骨直白', '极致露骨炸裂'][Math.max(0, Math.min(4, (s.danmuSpicy || 3) - 1))];
  const flirt = ['几乎不主动撩你', '偶尔撩你', '正常互动', '经常主动撩你', '高频热烈地撩你'][Math.max(0, Math.min(4, (s.hostFlirt || 3) - 1))];
  const diff = ['好感很容易涨', '好感较易涨', '好感正常推进', '好感较难涨', '好感极难涨（铁石心肠）'][Math.max(0, Math.min(4, (s.favorDifficulty || 3) - 1))];
  const ntr = s.allowNtr ? '允许 NTR / 敌对 / 极端题材自由发挥。' : '回避 NTR / 极端敌对题材，聚焦主播与观众的互动。';
  const eco = '\n' + buildEcoDirective([
    {
      label: '色情度', value: s.ecoErotic ?? 55, fallback: 55,
      levels: [
        '偏清水，情色氛围克制点到为止，露骨描写一笔带过',
        '情色与日常掺半，适度撩拨调情，露骨处收着写',
        '情色浓度拉满，暧昧与露骨氛围常态化',
        '情色浓度偏浓，露骨直白成为主旋律，官能细节密集铺陈',
        '情色浓度极致拉满，全程高密度直白露骨，情色张力推到顶点',
      ],
    },
    {
      label: '肉欲度', value: s.ecoCarnal ?? 55, fallback: 55,
      levels: [
        '克制朴素，少身材诱惑与肉感描写',
        '适度肉感，偶有身材曲线与姿态撩拨特写',
        '肉欲张力明显，身材曲线、媚态与诱惑氛围浓墨重彩',
        '肉欲表现偏浓，曲线、体态、媚眼与喘息层层堆叠成为镜头焦点',
        '肉欲表现极致浓烈，身材、体态、媚态与感官诱惑铺满全场',
      ],
    },
    {
      label: '日常度', value: s.ecoDaily ?? 45, fallback: 45,
      levels: [
        '几乎不写平淡日常，直奔情色与高能互动主题',
        '主轴偏情色高能，偶穿插少量才艺或闲聊',
        '穿插真实日常、才艺与闲聊，与情色张弛交替',
        '日常气息占优，才艺、闲聊与烟火人情味篇幅偏多，情色作调味',
        '烟火日常主导，整场以真实直播闲聊、吃喝与生活琐事为主',
      ],
    },
  ]);
  return (getPromptText('tangxin.style') || '')
    .replace(/\{\{spicy\}\}/g, spicy).replace(/\{\{flirt\}\}/g, flirt)
    .replace(/\{\{diff\}\}/g, diff).replace(/\{\{ntr\}\}/g, ntr) + eco;
}
// 称呼注入（主播怎么称呼「我」）；包装语从可编辑模板 tangxin.callme 读。
export function callMeDirective(): string {
  const c = (getProfile().callMe || '').trim();
  return c ? (getPromptText('tangxin.callme') || '').replace(/\{\{callme\}\}/g, c) : '';
}
// 世界时钟锚点（注入时间相关，对齐微信）
export function readWorldClock(): string {
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any)?.__thStatusBarData;
    const d = bridge?.getCurrentData?.()?.['世界信息'];
    if (!d) return '';
    const parts = [d['日期'], d['时间'], d['天气']].filter(Boolean);
    return parts.length ? parts.join(' · ') : '';
  } catch (e) { void e; return ''; }
}
export function worldClockDirective(): string {
  const c = readWorldClock();
  return c ? `\n【此刻世界时间】${c}（直播氛围/作息可与之呼应）` : '';
}
// 应用界面配色到承载 modal（注入一个 <style>，作用于本 app 根容器）。
// 把糖心配色写进 .thw-my-app 的 --thw-accent token，其余 token 由 color-mix 派生。
export function applyTangxinTheme(): void {
  try {
    const a = accentDef(getSettings().accent);
    const docW = (getRoot() as any)?.document || document;
    let el = docW.getElementById('th-my-theme') as HTMLStyleElement | null;
    if (!el) {
      const ne = docW.createElement('style') as HTMLStyleElement;
      ne.id = 'th-my-theme';
      docW.head?.appendChild(ne);
      el = ne;
      worldRuntime.host.addCleanup(() => { try { docW.getElementById('th-my-theme')?.remove(); } catch { /* ignore */ } });
    }
    const s = getSettings();
    const rawBg = String(s.bg || '').trim();
    const safeBg = /^(?:https?:\/\/|data:image\/|\/|\.\.?\/)/i.test(rawBg) ? rawBg.replace(/['"()\\;\r\n<>}]/g, '') : '';
    const bg = safeBg ? `.thw-my-app .thw-my-feed{background-image:linear-gradient(180deg,rgba(10,8,14,0.5),rgba(10,8,14,0.72)),url('${safeBg}')!important;background-size:cover!important;background-position:center!important;}` : '';
    // --thw-accent 被大量选择器当「浅底上的文字色」用，故取「深玫瑰墨」(accent 渐变压深保证浅底可读)，
    // 渐变仍走 --my-grad-a/-b 保持甜美；--thw-accent-ink 再压一档供通用组件用。
    const accentInk = darkenHex(a.to, 0.58);   // 文字主色：深到在浅底清晰
    const ink2 = darkenHex(a.to, 0.72);        // 更深，供 -ink token
    el.textContent = `.thw-my-app{--thw-accent:${accentInk};--thw-accent-ink:${ink2};--my-grad-a:${a.from};--my-grad-b:${a.to};--my-glow:${hexA(a.from, 0.4)};} ${bg}`;
  } catch (e) { void e; }
}
// hex 向深玫瑰底色混合：amount=0 原色，1 全黑底色。用于把浅粉文字压深到可读。
export function darkenHex(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#5a2c46';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  // 深玫瑰墨底 (#3a1428) 而非纯黑，保留色相
  const dr = 0x3a, dg = 0x14, db = 0x28;
  const mix = (c: number, d: number) => Math.round(c * (1 - amount) + d * amount);
  const to2 = (x: number) => x.toString(16).padStart(2, '0');
  return `#${to2(mix(r, dr))}${to2(mix(g, dg))}${to2(mix(b, db))}`;
}
// hex → rgba（给 --my-soft 用）
export function hexA(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(255,77,141,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}


// __MY_SHEETS__
// ==================== 底部 sheet（复用 .thw-wb-sheet 容器） ====================
export function newRoomInnerHtml(busy: boolean): string {
  const contacts = getContacts().filter(c => !c.isUser);
  const hostOpts = contacts.length
    ? contacts.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')
    : '<option value="">（联系人中心暂无角色）</option>';
  const s = getSettings();
  return `<div class="thw-my-form">
    <div class="thw-set-hint">选一个角色当主播开播，AI 会以其身份生成开场和实时互动。</div>
    <label class="thw-field"><span class="thw-flabel">主播（角色）</span><select class="thw-select thw-my-nr-host">${hostOpts}</select></label>
    <label class="thw-field"><span class="thw-flabel">直播间标题</span><input type="text" class="thw-input thw-my-nr-title" placeholder="如：深夜陪你聊聊天"></label>
    <label class="thw-field"><span class="thw-flabel">场景/公告（可空）</span><textarea class="thw-textarea thw-my-nr-notice" rows="2" placeholder="直播的情境设定，如：在自己房间、刚沐浴完、心情很好…"></textarea></label>
    <label class="thw-my-toggle"><span class="thw-my-toggle-txt"><b>开场参考最近正文</b></span><input type="checkbox" class="thw-my-nr-floors" ${s.useFloors ? 'checked' : ''}></label>
    <div class="thw-my-form-actions"><button class="thw-btn-primary" data-my-nr-create type="button" ${busy ? 'disabled' : ''}>${iconHtml('fa-video')} 让Ta开播</button></div>
  </div>`;
}
function giftInnerHtml(order = false): string {
  const p = getProfile();
  return `<div class="thw-my-form">
    <div class="thw-set-hint">${order ? '打赏指定礼物「点单」，主播会按点单内容当场表演。礼物越贵越出格。' : '送出礼物，主播会有特别回应。礼物越贵越上心。'}当前余额 ${p.coins} 金币。</div>
    <div class="thw-my-gift-grid">
      ${GIFTS.map(g => `<button class="thw-my-gift-item" data-my-gift-pick="${esc(g.name)}" type="button"><span class="thw-my-gift-emoji">${g.icon}</span><span class="thw-my-gift-name">${esc(g.name)}</span><span class="thw-my-gift-coin">${g.coin}币</span></button>`).join('')}
    </div>
    ${order ? `<label class="thw-field"><span class="thw-flabel">点单内容（想让主播做什么）</span><input type="text" class="thw-input thw-my-order-text" placeholder="如：贴着镜头说情话 / 换上那套…"></label>` : ''}
  </div>`;
}
function profileEditInnerHtml(): string {
  const p = getProfile();
  const safePeAv = safeCssUrl(p.avatar);
  const av = safePeAv ? `<span class="thw-my-pe-av" style="background-image:url('${safePeAv}')"></span>` : `<span class="thw-my-pe-av">${esc((p.nickname || '我').slice(0, 1))}</span>`;
  return `<div class="thw-my-form">
    <div class="thw-my-pe-avrow">${av}<button class="thw-btn thw-btn-mini" data-my-upload="thw-my-pe-avurl" type="button">${iconHtml('fa-image')} 上传头像</button></div>
    <input type="hidden" class="thw-my-pe-avurl" value="${esc(p.avatar || '')}">
    <label class="thw-field"><span class="thw-flabel">昵称</span><input type="text" class="thw-input thw-my-pe-nick" value="${esc(p.nickname || '')}" placeholder="你的昵称"></label>
    <div class="thw-my-form-actions"><button class="thw-btn-primary" data-my-pe-save type="button">${iconHtml('fa-check')} 保存</button></div>
  </div>`;
}
function rechargeInnerHtml(): string {
  const p = getProfile();
  const packs = [60, 300, 1000, 3000, 6480, 18800];
  const firstGift = p.firstRecharged ? '' : `<div class="thw-set-hint">${iconHtml('fa-gift')} 首充任意档位额外赠送 <b>1314</b> 金币豪礼！</div>`;
  return `<div class="thw-my-form">
    <div class="thw-set-hint">充值金币用于送礼/点单（本地模拟，无实际支付）。当前余额 ${p.coins}。</div>
    ${firstGift}
    <div class="thw-my-gift-grid">
      ${packs.map(n => `<button class="thw-my-gift-item" data-my-recharge-pick="${n}" type="button"><span class="thw-my-gift-emoji">${iconHtml('fa-coins')}</span><span class="thw-my-gift-name">${n}</span><span class="thw-my-gift-coin">金币</span></button>`).join('')}
    </div>
    <label class="thw-field"><span class="thw-flabel">自定义金额（金币）</span>
      <span class="thw-my-recharge-custom"><input type="number" min="1" step="1" class="thw-input thw-my-recharge-amt" placeholder="输入金币数"><button class="thw-btn-primary" data-my-recharge-custom type="button">${iconHtml('fa-bolt')} 充值</button></span>
    </label>
  </div>`;
}
function billsInnerHtml(): string {
  const bills = getBills();
  if (!bills.length) return '<div class="thw-my-aside-empty">还没有充值/消费记录。</div>';
  return `<div class="thw-my-bills">${bills.map(b => `<div class="thw-my-bill-row">
    <span class="thw-my-bill-ico">${iconHtml(b.kind === 'recharge' ? 'fa-coins' : 'fa-gift')}</span>
    <span class="thw-my-bill-note">${esc(b.note)}<small>${new Date(b.ts).toLocaleString()}</small></span>
    <span class="thw-my-bill-amt ${b.amount >= 0 ? 'thw-my-bill-plus' : 'thw-my-bill-minus'}">${b.amount >= 0 ? '+' : ''}${b.amount}</span>
  </div>`).join('')}</div>`;
}
function visibilityInnerHtml(): string {
  return `<div class="thw-my-form">
    <div class="thw-set-hint">公开直播会正常生成评论区互动；私密直播进入【私密中】，不要求评论区，聚焦你与镜头/打赏/连线。</div>
    <div class="thw-my-vis-row">
      <button class="thw-my-vis-btn" data-my-vis="public" type="button">${iconHtml('fa-eye')}<b>公开直播</b><small>评论区热闹围观</small></button>
      <button class="thw-my-vis-btn thw-my-vis-private" data-my-vis="private" type="button">${iconHtml('fa-lock')}<b>私密直播</b><small>仅你与连线对象</small></button>
    </div>
  </div>`;
}
function wbInjectInnerHtml(): string {
  const s = getSettings();
  return `<div class="thw-my-form">
    <div class="thw-set-hint">勾选任意世界书的任意条目，糖心生成时作为上下文注入，可跨多本书混选。</div>
    <div data-my-wbpick-host>${wbPickerHtml(s.worldbookEntryKeys || [])}</div>
    <div class="thw-my-form-actions"><button class="thw-btn-primary" data-my-wbi-save type="button">${iconHtml('fa-check')} 完成</button></div>
  </div>`;
}
function promptListInnerHtml(): string {
  const tpls = listPromptTemplates('tangxin');
  const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-my-pl-row" data-my-pl-edit="${esc(t.id)}" type="button">
    <span class="thw-my-pl-mid"><span class="thw-my-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ' <span class="thw-my-pl-jb">破限</span>' : ''}${isPromptOverridden(t.id) ? ' <span class="thw-my-pl-cust">已自定义</span>' : ''}</span><span class="thw-my-pl-desc">${esc(t.desc || '')}</span></span>
    <span class="thw-my-setrow-arrow">${iconHtml('fa-pen')}</span>
  </button>`).join('');
  return `<div class="thw-my-pl-list">${rows || '<div class="thw-my-aside-empty">暂无提示词</div>'}</div>`;
}
function promptInnerHtml(id: string): string {
  const t = listPromptTemplates('tangxin').find(x => x.id === id);
  if (!t) return '<div class="thw-my-aside-empty">提示词不存在</div>';
  const vars = (t.vars || []).map(v => `<code>{{${esc(v.key)}}}</code> ${esc(v.desc || '')}`).join('　');
  return `<div class="thw-my-form">
    <div class="thw-set-hint">${esc(t.desc || '')}${vars ? '<br>可用变量：' + vars : ''}</div>
    <textarea class="thw-textarea thw-my-prompt-text" rows="14">${esc(getPromptText(id))}</textarea>
    ${promptWbBindHtml(id)}
    ${aiPromptEditorHtml(id)}
    <div class="thw-my-form-actions">
      <button class="thw-btn thw-my-ghost" data-my-prompt-reset="${esc(id)}" type="button">${iconHtml('fa-rotate-left')} 恢复默认</button>
      <button class="thw-btn-primary" data-my-prompt-save="${esc(id)}" type="button">${iconHtml('fa-check')} 保存</button>
    </div>
  </div>`;
}
function settleInnerHtml(data: any): string {
  const top = Array.isArray(data?.topGifters) ? data.topGifters : [];
  return `<div class="thw-my-form thw-my-settle">
    <div class="thw-my-settle-grid">
      <div class="thw-my-settle-cell"><span>本场收入</span><b>${iconHtml('fa-coins')} ${Number(data?.income) || 0}</b></div>
      <div class="thw-my-settle-cell"><span>新增粉丝</span><b>${iconHtml('fa-heart')} +${Number(data?.newFans) || 0}</b></div>
      <div class="thw-my-settle-cell"><span>峰值在线</span><b>${iconHtml('fa-fire')} ${fmtOnline(Number(data?.peakOnline) || 0)}</b></div>
    </div>
    ${top.length ? `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-crown')} 打赏 Top</div>${top.map((g: any, i: number) => `<div class="thw-my-settle-top"><span class="thw-my-rankno thw-my-rankno-${i + 1}">${i + 1}</span> ${esc(g?.name || '')} <b>${Number(g?.coins) || 0}</b></div>`).join('')}</div>` : ''}
    ${data?.highlight ? `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-star')} 名场面</div><div class="thw-my-hp-text">${esc(String(data.highlight))}</div></div>` : ''}
    ${data?.words ? `<div class="thw-my-settle-words">${iconHtml('fa-quote-left')} ${esc(String(data.words))}</div>` : ''}
    <div class="thw-my-form-actions"><button class="thw-btn-primary" data-my-sheet-close type="button">${iconHtml('fa-check')} 知道了</button></div>
  </div>`;
}

export function renderTangxinSheetHtml(sheet: any, busy: boolean): string {
  if (!sheet) return '';
  let title = ''; let inner = ''; let lg = false;
  if (sheet.kind === 'newRoom') { title = '让世界里的人开播'; inner = newRoomInnerHtml(busy); }
  else if (sheet.kind === 'gift') { title = sheet.order ? '打赏点单' : '送礼物'; inner = giftInnerHtml(sheet.order); }
  else if (sheet.kind === 'profileEdit') { title = '编辑资料'; inner = profileEditInnerHtml(); }
  else if (sheet.kind === 'recharge') { title = '充值金币'; inner = rechargeInnerHtml(); }
  else if (sheet.kind === 'bills') { title = '消费账单'; inner = billsInnerHtml(); }
  else if (sheet.kind === 'visibility') { title = '选择直播模式'; inner = visibilityInnerHtml(); }
  else if (sheet.kind === 'wbInject') { title = '注入的世界书条目'; inner = wbInjectInnerHtml(); lg = true; }
  else if (sheet.kind === 'promptList') { title = '全部功能提示词'; inner = promptListInnerHtml(); lg = true; }
  else if (sheet.kind === 'prompt') { title = '编辑提示词'; inner = promptInnerHtml(sheet.id); lg = true; }
  else if (sheet.kind === 'apiPlan') { title = 'API 利用设置'; inner = apiPlanPanelHtml('tangxin'); lg = true; }
  else if (sheet.kind === 'settle') { title = '下播战报'; inner = settleInnerHtml(sheet.data); }
  return `<div class="thw-wb-sheet-mask thw-my-sheet-mask" data-my-sheet-close>
    <div class="thw-card thw-wb-sheet${lg ? ' thw-wb-sheet-lg' : ''}" data-my-sheet-body>
      <div class="thw-wb-sheet-head"><span>${esc(title)}</span><button class="thw-iconbtn" data-my-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content">${inner}</div>
    </div>
  </div>`;
}

export function renderHostPageHtml(roomId: string, busy: boolean, fallbackHtml: () => string, topbarHtml: () => string, asideHtml: () => string): string {
  const r = getRoom(roomId);
  if (!r) return fallbackHtml();
  const hp = r.hostProfile;
  const fav = favorStage(r.favor);
  const tags = hp?.tags?.length ? hp.tags.map(t => `<span class="thw-tag thw-my-tag">${esc(t)}</span>`).join('') : '';
  const body = hp
    ? `<div class="thw-my-hp-grid">
        ${hp.age ? `<div class="thw-my-hp-cell"><span>年龄</span><b>${esc(hp.age)}</b></div>` : ''}
        ${hp.height ? `<div class="thw-my-hp-cell"><span>身高</span><b>${esc(hp.height)}</b></div>` : ''}
        ${hp.figure ? `<div class="thw-my-hp-cell"><span>三围/身材</span><b>${esc(hp.figure)}</b></div>` : ''}
      </div>
      ${tags ? `<div class="thw-sec"><div class="thw-sec-title">风格/性癖</div><div class="thw-my-tags">${tags}</div></div>` : ''}
      ${hp.priceList ? `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-tags')} 私密价位</div><div class="thw-my-hp-text">${esc(hp.priceList).replace(/\n/g, '<br>')}</div></div>` : ''}
      ${hp.bio ? `<div class="thw-sec"><div class="thw-sec-title">简介</div><div class="thw-my-hp-text">${esc(hp.bio).replace(/\n/g, '<br>')}</div></div>` : ''}
      ${hp.history ? `<div class="thw-sec"><div class="thw-sec-title">${iconHtml('fa-clock-rotate-left')} 过往直播</div><div class="thw-my-hp-text">${esc(hp.history).replace(/\n/g, '<br>')}</div></div>` : ''}`
    : `<div class="thw-empty thw-my-empty"><span class="thw-empty-ico">${iconHtml('fa-id-badge')}</span><div class="thw-empty-ttl">还没有主播档案</div><div class="thw-empty-sub">点下方「生成档案」让 AI 为这位主播建一份个人主页。</div></div>`;
  return `<div class="thw-my-main">
    ${topbarHtml()}
    <div class="thw-my-feedwrap">
      <div class="thw-my-feed">
        <div class="thw-my-feed-head">
          <button class="thw-iconbtn" data-my-room="${esc(r.id)}" type="button" title="回直播间">${iconHtml('fa-arrow-left')}</button>
          <span class="thw-my-feed-ttl">主播主页</span>
        </div>
        <div class="thw-my-feed-scroll">
          <div class="thw-my-hp-hero">
            ${cover(r.hostName)}
            <div class="thw-my-hp-id">
              <div class="thw-my-hp-name">${esc(r.hostName)}</div>
              <div class="thw-my-hp-sub">${iconHtml('fa-heart')} ${fmtFans(r.fans || 0)}粉 · ${typeof r.favor === 'number' ? `好感 ${fav.label} ${Math.round(r.favor)}%` : '未互动'}</div>
            </div>
            <button class="thw-btn thw-btn-mini${r.followed ? ' thw-my-following' : ''}" data-my-follow="${esc(r.id)}" type="button">${r.followed ? '已关注' : '+ 关注'}</button>
          </div>
          ${body}
          <div class="thw-my-hp-acts">
            <button class="thw-btn-primary" data-my-hp-gen="${esc(r.id)}" type="button" ${busy ? 'disabled' : ''}>${busy ? iconHtml('fa-spinner') : iconHtml('fa-wand-magic-sparkles')} ${hp ? '重新生成档案' : '生成档案'}</button>
            <button class="thw-btn thw-my-ghost" data-my-room="${esc(r.id)}" type="button">${iconHtml('fa-video')} 回直播间</button>
          </div>
        </div>
      </div>
      ${asideHtml()}
    </div>
  </div>`;
}


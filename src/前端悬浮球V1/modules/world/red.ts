import { registerRedPrompts } from './red-prompts';
// 世界套件 —— 小红书（red）模块（red.ts）
import { esc, escAttr, qs, safeCssUrl, safeImgUrl } from '../../lib/dom-utils';
import { getRoot } from '../../lib/tavern-api';
import { openModal2 } from '../../lib/status-bar-bridge';
import { phoneShellHtml, startPhoneClock, pickImageFile } from '../../lib/world/phone-shell';
import { iconHtml } from '../../lib/icons';
import { backfeedToastText } from '../../lib/world/backfeed-kit';
import { registerWorldApp, syncWorldAppView } from '../../lib/world/world-store';
import { registerAutoAgent, shouldAutoTrigger } from '../../lib/world/auto-registry';
import { getContacts } from '../../lib/world/contacts';
import { chatGenerate, readTavernFloors, parseLooseJson, getTavernFloorCount, queueSysInject } from '../../lib/world/ai-chat';
import { thToast, thConfirm, thPrompt, thChoose, editorialCoverHtml } from '../../lib/world/ui-kit';
import { getPromptText, setPromptOverride, resetPrompt, listPromptTemplates, isPromptOverridden, buildCatWbContext } from '../../lib/world/world-prompts';
import { QUALITY_PROSE } from '../../lib/world/prompt-kit';
import { runMemorySync } from '../../lib/world/wb-sync';
import { planCount, isFeatureOn } from '../../lib/world/api-plan';
import { registerInjectPlan, addToStash } from '../../lib/world/inject-plan';
import { adjustWorldBalance } from '../../lib/world/wallet-store';
import { readUnifiedWorldTime } from '../../lib/world/world-clock';
import { buildEcoDirective, normEco, ecoValueText, ECO_SCALE_HINT } from '../../lib/world/eco-kit';
import {
  bindWbSyncPanel, bindWbSyncPanelChange,
  apiPlanPanelHtml, bindApiPlanPanel, bindApiPlanPanelChange,
  injectPlanPanelHtml, bindInjectPlanPanel, bindInjectPlanPanelChange,
  promptWbBindHtml, bindPromptWbHost,
  catWbBindHtml, bindCatWbHost, appMemPanelHtml, bindAppMemPanel,
  aiPromptEditorHtml, aiPromptEditorHtmlEx, bindAiPromptEditor,
  confirmPromptDraftDiscard,
} from './world-app-settings';
import { scaffoldViewHtml, scaffoldHandleNav, normalizeScaffoldCats, type ScaffoldCatDef } from './settings-scaffold';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { isWorldbookAvailable, buildInjectFromKeys } from '../../lib/world/worldbook';
import { openSessionMemory } from './memory-center';
import { tryGenImage, isImageBackendReady } from '../../lib/world/media';
import {
  getNotes, getNote, getCollected, getNotesByAuthor, getMyNotes,
  addNotes, addMyNote, addNoteLikes, deleteNote, toggleCollect, toggleLike, setNoteCover, setComments, addComment, appendComments, toggleCommentLike, deleteComment,
  clearAll, clearRecommendNotes,
  getBlogger, getBloggers, upsertBlogger, toggleFollow, getFollowed, getFollowNotes,
  getTopicRanking, getBoards, addBoard, deleteBoard, toggleNoteInBoard,
  getActivities, addActivity, deleteActivity,
  getProfile, updateProfile, addFans, markBrandDealTaken,
  getRedSettings, updateRedSettings, RED_CATEGORIES,
  type RedNote, type RedAuthorType,
} from '../../lib/world/red-store';

const RED_MODAL_MAXW = 'min(1120px,96vw)';
const RID = 'th-red-app-root';
let _busy = false;       // 任意 AI 生成中（禁用按钮用）
let _feedBusy = false;   // 仅「笔记流刷新」中（瀑布流骨架屏用，避免点详情/评论时误显骨架）
let _brandDealBusy = false;

function rootEl(): HTMLElement | null { return qs<HTMLElement>('#' + RID); }

// __RED_PROMPTS__

registerRedPrompts();

function redJailbreak(): string { return (getPromptText('red.jailbreak') || '').trim(); }

// 注入片段：玩家可选把小红书内容注入正文/世界书（默认全关，封套包裹）。
registerInjectPlan({
  appId: 'red', appName: '小红书',
  wbGate: () => getRedSettings().syncEnabled === true,   // 世界书注入总闸（=设置里「启用同步」，默认关）
  segments: [
    {
      id: 'feed', name: '笔记流', kind: 'fact',
      desc: '把发现页最近的图文笔记（标题+博主+话题）注入正文，让剧情知道此刻小红书在流行什么。可在下方勾选注入哪几条（不勾＝最近 8 条）。',
      module: '发现', what: '小红书发现页当前流行的公开图文笔记。',
      guide: '涉及刷手机或流行风潮时自然带出话题，不逐条复述。',
      // 自选注入哪几条笔记（不勾＝最近 8 条）
      scope: { label: '选择要注入的笔记', list: () => getNotes().filter(n => n.channel !== 'follow').slice(0, 30).map(n => ({ id: n.id, label: `${n.author}《${(n.title || '').slice(0, 16)}》` })) },
      build: (scopeIds) => {
        const pool = getNotes().filter(n => n.channel !== 'follow');
        const list = Array.isArray(scopeIds) ? pool.filter(n => scopeIds.includes(n.id)) : pool.slice(0, 8);
        if (!list.length) return null;
        const body = list.map(n => `【${n.author}·${TIER_LABEL[n.authorType]}${n.isAd ? '·赞助' : ''}】《${n.title}》${n.topics.length ? ' #' + n.topics.slice(0, 3).join(' #') : ''}（${n.likes}赞）`).join('\n');
        return { body, meta: { 条数: String(list.length) } };
      },
    },
    {
      id: 'mine', name: '我的资料与笔记', kind: 'state',
      desc: '把「我」的小红书人设（昵称/粉丝数/合作品牌）与我发过的笔记注入正文，作为当前账号现状。',
      module: '我的主页', what: '小红书账号资料、粉丝量级、品牌合作与已发笔记。',
      guide: '涉及社交影响力、合作品牌或公开内容方向时与资料一致。',
      build: () => {
        const pf = getProfile();
        const mine = getMyNotes().slice(0, 6);
        const lines = [`昵称：${pf.nickname || '我'}（${pf.level}）｜粉丝 ${fansLabel(pf.fansNum)}｜${getFollowed().length} 关注`];
        if (pf.bio) lines.push(`简介：${pf.bio}`);
        if (pf.brandDealsTaken.length) lines.push(`合作品牌：${pf.brandDealsTaken.join('、')}`);
        if (mine.length) lines.push('我发过的笔记：\n' + mine.map(n => `· 《${n.title}》（${n.category}）`).join('\n'));
        const body = lines.join('\n');
        if (!body.trim()) return null;
        return { body, meta: { 账号: pf.nickname || '我', 笔记: String(mine.length) } };
      },
    },
    {
      id: 'covers', name: '笔记封面描述', kind: 'fact',
      desc: '把最近小红书笔记的中文封面画面描述注入正文。',
      module: '发现', what: '近期小红书笔记封面与配图的画面描述。',
      guide: '描写笔记视觉画面时据此还原细节，不照搬原句。',
      build: () => {
        const list = getNotes().filter(n => n.coverDesc && n.coverDesc.trim()).slice(0, 10);
        if (!list.length) return null;
        const body = list.map(n => `《${n.title}》封面：${n.coverDesc!.trim()}`).join('\n');
        return { body, meta: { 条数: String(list.length) } };
      },
    },
    {
      id: 'collected', name: '我的收藏笔记', kind: 'state',
      desc: '把「我」收藏/点赞过的笔记注入正文，反映我此刻的兴趣与种草清单。',
      module: '收藏', what: '已收藏与点赞的小红书笔记清单。',
      guide: '涉及消费偏好、种草清单或兴趣领域时自然呼应。',
      scope: { label: '选择要注入的收藏笔记', list: () => getCollected().slice(0, 20).map(n => ({ id: n.id, label: n.title })) },
      build: (scopeIds) => {
        let list = getCollected().slice(0, 20);
        if (Array.isArray(scopeIds)) list = list.filter(n => scopeIds.includes(n.id));
        list = list.slice(0, 8);
        if (!list.length) return null;
        const body = list.map(n => `· 《${n.title}》（${n.category}·${n.author}）${n.goods && n.goods.length ? '｜想买：' + n.goods.map(g => g.name).join('、') : ''}`).join('\n');
        return { body, meta: { 条数: String(list.length) } };
      },
    },
    {
      id: 'follows', name: '我关注的博主', kind: 'state',
      desc: '把「我」关注的博主名单注入正文，作为我在小红书上的社交圈现状。',
      module: '关注', what: '小红书已关注博主名单与简介。',
      guide: '涉及关注圈层与信息来源时与名单一致。',
      scope: { label: '选择要注入的关注博主', list: () => getFollowed().slice(0, 20).map(b => ({ id: b.name, label: b.name })) },
      build: (scopeIds) => {
        let list = getFollowed().slice(0, 20);
        if (Array.isArray(scopeIds)) list = list.filter(b => scopeIds.includes(b.name));
        list = list.slice(0, 12);
        if (!list.length) return null;
        const body = list.map(b => `· ${b.name}${b.verified ? `（${b.verified}）` : ''}｜${fansLabel(b.fansNum)}粉`).join('\n');
        return { body, meta: { 关注数: String(list.length) } };
      },
    },
  ],
});

// __RED_HELPERS__

function worldInfoBlock(): string {
  const s = getRedSettings();
  let block = '';
  try {
    const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    const w = (data && typeof data === 'object') ? (data['世界信息'] || {}) : {};
    const parts = [w?.['日期'], w?.['时间'], w?.['天气']].filter(Boolean);
    if (parts.length) block += '【世界此刻】' + parts.join(' · ') + '\n';
  } catch (e) { void e; }
  const localPlace = (s.nearbyPlace && s.nearbyPlace.trim()) || (() => { try { return readUnifiedWorldTime().location || ''; } catch { return ''; } })();
  if (localPlace) block += '【附近默认地点】本地/附近类笔记默认发生在「' + localPlace + '」一带，给 location 时优先用它或它周边。\n';
  if (s.useFloors) { const fl = readTavernFloors(s.floorCount); if (fl) block += '【最近剧情参考】\n' + fl; }
  return block.trim() || '（无明确世界信息，按通用现代生活场景合理发挥。）';
}
function castBlock(): string {
  const cs = getContacts().filter(c => !c.isUser);
  if (!cs.length) return '（暂无具名熟人，全部用路人博主。）';
  return cs.slice(0, 12).map(c => `● ${c.name}${c.persona ? `：${c.persona.slice(0, 60)}` : ''}`).join('\n');
}
// 注入勾选的世界书条目（拼进下一次生成的 system，一次性）
async function maybeInjectWb(): Promise<void> {
  const s = getRedSettings();
  if (!s.worldbookEntryKeys.length) return;   // 勾了条目就注入
  try { const text = await buildInjectFromKeys(s.worldbookEntryKeys); if (text) queueSysInject('red', text); } catch (e) { void e; }
}
// 我与某博主的关系（催更/回响用）
function relationTo(name: string): string {
  if (getNotesByAuthor(name).some(n => n.isMine)) return '这是我自己的账号';
  const b = getBlogger(name);
  if (b?.followed && getNotesByAuthor(name).some(n => n.liked || n.collected)) return '铁粉（我关注了 TA 还常点赞收藏）';
  if (b?.followed) return '已关注（我关注了 TA）';
  return '陌生（我没关注过 TA）';
}
const TIER_LABEL: Record<RedAuthorType, string> = { normal: '素人', kol: '达人KOL', merchant: '商家号' };
// 博主分层说明（注入 feed，按生态浓度的恰饭浓度调整比例描述）。
function tierDirective(): string {
  const s = getRedSettings();
  const heavy = s.ecoCommerce >= 67;
  const lite = s.ecoCommerce < 34;
  return [
    '· 素人 normal：普通用户发真实日常、踩雷吐槽、避雷求助、深夜 emo，不带货、最接地气，数量应最多。',
    '· 达人 KOL kol：有专业领域和粉丝基础，发教程干货/测评/穿搭美妆，给 verified 认证（如「美妆博主」）；' + (lite ? '恰饭克制，多是真心安利。' : heavy ? '恰饭频繁，软广（isAd=true）占比高。' : '偶尔恰饭软广。'),
    '· 商家号 merchant：店铺/品牌官方，发上新/活动/种草，verified 认证（如「XX品牌官方」），isAd 多为 true，常挂 goods 好物卡。',
  ].join('\n');
}
// 生态浓度 → 全站统一 0–100 五档执行要求
function ecoDirective(): string {
  const s = getRedSettings();
  const base = buildEcoDirective([
    {
      label: '出片活跃度', value: s.ecoActivity, fallback: 50,
      levels: [
        '冷清，仅少量老博主零星更新，少见热点扎堆',
        '正常偏稳，各分类平稳出片',
        '较活跃，热点与新笔记交替涌现，社区气氛热闹',
        '相当活跃，新号涌入、热门选题扎堆、首页高频上新',
        '全网井喷，爆款笔记与跟风模板连番刷屏',
      ],
    },
    {
      label: '恰饭/软广浓度', value: s.ecoCommerce, fallback: 40,
      levels: [
        '几乎全是真实自来水分享，不出现恰饭软广',
        '真实分享为主，极少见软广带货',
        '真诚分享与软广种草各半',
        '商业化偏重，商家号、品牌软广与好物转化钩子常见',
        '带货主导，满屏软广种草、商家号刷屏、处处挂好物卡求转化',
      ],
    },
    {
      label: '酸/对线/翻车浓度', value: s.ecoSnark, fallback: 35,
      levels: [
        '评论区和气友好，以姐妹互夸和真诚交流为主',
        '偶尔有酸言或小吐槽，不至于开撕',
        '有一定争议，偶现避雷帖、暗讽与轻度对线',
        '火药味明显，扒皮翻车帖与楼中楼互怼常见',
        '评论区火药味极重，群嘲、挂人、避雷扒皮与激烈骂战频出',
      ],
    },
    {
      label: '网感/玩梗浓度', value: s.ecoMeme, fallback: 50,
      levels: [
        '平实分享为主，少用网络流行梗',
        '适度网感，偶见常用标签与轻松口吻',
        '网感明显，热梗与幽默吐槽穿插自然',
        '玩梗密集，嘴替梗、谐音梗与黑话高频出现',
        '整活拉满，标题文案与评论句句是梗、网感爆棚',
      ],
    },
    {
      label: '色情度', value: s.ecoErotic ?? 25, fallback: 25,
      levels: [
        '纯日常分享，不出现情色或露骨引导',
        '正经生活为主，极少见轻微擦边',
        '日常与情色分类并存，成人区有稳定更新',
        '情色向内容活跃，首页明显混入露骨文案与成人种草',
        '情色向强势刷屏，文案与买家秀直白大胆，尺度拉满',
      ],
    },
    {
      label: '肉欲度', value: s.ecoCarnal ?? 25, fallback: 25,
      levels: [
        '克制朴素，不刻意描写身材曲线或诱惑细节',
        '偶有轻微肉感与姿态撩拨',
        '适度肉欲张力，穿搭/自拍文案带有明显撩拨感',
        '肉欲张力浓重，身材曲线、媚态与诱惑特写大量铺陈',
        '肉欲氛围极致浓烈，通篇聚焦贴身曲线、媚态挑逗与直白官能描写',
      ],
    },
    {
      label: '日常度', value: s.ecoDaily ?? 50, fallback: 50,
      levels: [
        '几乎无平淡日常，集中于高浓度强吸睛题材',
        '吸睛爆点为主，偶穿插生活碎片',
        '生活日常与强吸睛内容均衡交替',
        '生活日常占优，平实烟火气与真实切片居多',
        '烟火气拉满，柴米油盐、琐碎记录与松弛日常占绝大多数',
      ],
    },
  ]);
  const block = s.blockWords && s.blockWords.length ? `\n- 屏蔽词回避：禁止出现「${s.blockWords.join('、')}」` : '';
  return base + block;
}
// 内置分类 + 玩家自定义分类合并。
function allCats(): { id: string; name: string; icon: string }[] {
  return [...RED_CATEGORIES, ...(getRedSettings().customCats || [])];
}
// 分类铁律（分类刷新只出该类；推荐则错开）+ 追加该类玩家自定义引导提示词。
function catRuleFor(cat: string): { rule: string; catName: string } {
  const def = allCats().find(c => c.id === cat);
  if (!cat || cat === 'rec' || !def) {
    return { rule: '当前是「推荐」发现页，分类要尽量错开（穿搭/美妆/美食/旅行/好物/家居/情感/健身/萌宠…），让首页五花八门。', catName: '' };
  }
  const extra = (getRedSettings().catPrompts || {})[def.name];
  const extraLine = extra && extra.trim() ? `\n· 本分类额外要求（玩家设定）：${extra.trim()}` : '';
  return { rule: `当前在「${def.name}」分类，这一屏的笔记 **必须全部属于「${def.name}」**，category 字段统一填「${def.name}」，不要混入别的分类。${extraLine}`, catName: def.name };
}

// __RED_STATE__

// ==================== 状态机（三栏 master-detail） ====================
type ViewState =
  | { name: 'feed'; cat: string }            // 发现/分类瀑布流
  | { name: 'follow' }                       // 关注流
  | { name: 'collect' }                      // 我的收藏（含灵感板）
  | { name: 'me' }                           // 我的主页
  | { name: 'blogger'; author: string }      // 博主主页
  | { name: 'activity' }                     // 平台活动征集页
  | { name: 'settings' };
type InspectorState =
  | { kind: 'topic' }                        // 话题热榜（默认）
  | { kind: 'note'; noteId: string }         // 笔记详情 + 评论
  | { kind: 'blogger'; author: string };     // 博主名片
type SheetState =
  | { kind: 'search' }
  | { kind: 'publish' }                      // 我发笔记
  | { kind: 'persona' }                      // 指定角色开号
  | { kind: 'profileEdit' }
  | { kind: 'board' }                        // 收藏到灵感板
  | { kind: 'activityNew' };                 // 发起话题挑战

let _view: ViewState = { name: 'feed', cat: 'rec' };
let _inspector: InspectorState = { kind: 'topic' };
let _sheet: SheetState | null = null;
let _setCat = 'context';
let _promptEditId: string | null = null;
let _searchQ = '';
let _boardTargetNote = '';   // 收藏到灵感板时记住目标笔记
let _redLastAutoInterval = 0; // 自动触发开关用：记住上次非零间隔（开→恢复，关→0）

function timeLabel(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}-${d.getDate()}`;
}
function fansLabel(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(n % 10000 === 0 ? 0 : 1) + '万';
  return String(n);
}
function tierBadge(type: RedAuthorType, verified?: string): string {
  if (type === 'merchant') return `<span class="thw-red-tier thw-red-tier-m">${iconHtml('fa-shop')} ${esc(verified || '商家')}</span>`;
  if (type === 'kol') return `<span class="thw-red-tier thw-red-tier-k">${iconHtml('fa-badge-check')} ${esc(verified || '达人')}</span>`;
  return '';
}

// __RED_VIEWS__

// ---- 左侧导航 ----
function sidebarHtml(): string {
  const followN = getFollowNotes().length;
  const nav = (name: string, icon: string, label: string, on: boolean, badge = 0) =>
    `<button class="thw-nav${on ? ' thw-nav-on' : ''}" data-red-go="${name}" type="button">
      <span class="thw-nav-ico">${iconHtml(icon)}</span><span class="thw-nav-lbl">${label}</span>
      ${badge > 0 ? `<span class="thw-nav-badge">${badge > 99 ? '99+' : badge}</span>` : ''}
    </button>`;
  return `<div class="thw-sidebar">
    <div class="thw-sidebar-brand">${iconHtml('fa-book-open')} 小红书</div>
    <nav class="thw-nav-list">
      ${nav('feed', 'fa-compass', '发现', _view.name === 'feed')}
      ${nav('follow', 'fa-heart', '关注', _view.name === 'follow', followN)}
      ${nav('activity', 'fa-hashtag', '活动', _view.name === 'activity')}
      ${nav('collect', 'fa-bookmark', '收藏', _view.name === 'collect')}
      ${nav('me', 'fa-id-badge', '我的', _view.name === 'me' || _view.name === 'blogger')}
      ${nav('settings', 'fa-gear', '设置', _view.name === 'settings')}
    </nav>
    <button class="thw-btn-primary thw-fab" data-red-publish type="button">${iconHtml('fa-pen')} 发笔记</button>
  </div>`;
}

// ---- 笔记卡（双列瀑布流） ----
// 一格一次 getBlogger 会把整个 red blob 重解析 N 遍，故按名建表一次传下去。
// 不给 noteCard 加可选参数：调用点全是 list.map(noteCard)，第二参会被 map 的 index 顶掉。
function noteGrid(list: RedNote[]): string {
  const byName = new Map(getBloggers().map(b => [b.name, b]));
  return `<div class="thw-red-grid">${list.map(n => noteCard(n, byName.get(n.author))).join('')}</div>`;
}
function noteCard(n: RedNote, b: ReturnType<typeof getBlogger>): string {
  const safeCover = safeImgUrl(n.img);
  const cover = safeCover
    ? `<img src="${escAttr(safeCover)}" alt="">`
    : `<span class="thw-red-cover-ph thw-ed-host">${editorialCoverHtml({
        title: n.title,
        desc: n.coverDesc || n.title,
        stamp: n.category || (n.activityTag ? `#${n.activityTag}` : '手账笔记'),
        sub: n.author ? `${n.author} · 笔记掠影` : undefined,
        seed: `${n.id}:${n.title}`,
      })}</span>`;
  const badges: string[] = [];
  if (n.isMine) badges.push(`<span class="thw-red-cbadge thw-red-mine">我的</span>`);
  if (n.isAd) badges.push(`<span class="thw-red-cbadge thw-red-ad">赞助</span>`);
  if (n.activityTag) badges.push(`<span class="thw-red-cbadge thw-red-actb">#${esc(n.activityTag)}</span>`);
  return `<div class="thw-red-card thw-card-hover thw-rise" data-red-open="${escAttr(n.id)}">
    <div class="thw-red-cover">${cover}
      ${n.imgCount > 1 ? `<span class="thw-red-imgcount">${iconHtml('fa-images')} ${n.imgCount}</span>` : ''}
      ${badges.length ? `<span class="thw-red-cbadges">${badges.join('')}</span>` : ''}
    </div>
    <div class="thw-red-cbody">
      <div class="thw-red-ctitle">${esc(n.title)}</div>
      <div class="thw-red-cfoot">
        <span class="thw-red-cauthor" data-red-blogger="${escAttr(n.author)}"><span class="thw-red-cav">${esc(n.author.slice(0, 1))}</span>${esc(n.author)}${b && b.type !== 'normal' ? iconHtml('fa-badge-check') : ''}</span>
        <span class="thw-red-clike${n.liked ? ' on' : ''}">${iconHtml('fa-heart')} ${esc(n.likes)}</span>
      </div>
    </div>
    <button class="thw-iconbtn thw-iconbtn-danger thw-red-cdel" data-red-del="${escAttr(n.id)}" title="删除">${iconHtml('fa-trash')}</button>
  </div>`;
}
function feedSkeleton(n = 8): string {
  return `<div class="thw-red-grid">${Array.from({ length: n }).map((_, i) => `<div class="thw-red-card"><div class="thw-skel" style="aspect-ratio:${i % 2 ? '3/4' : '4/5'};border-radius:12px"></div><div style="padding:9px 10px"><div class="thw-skel thw-skel-line" style="width:92%"></div><div class="thw-skel thw-skel-line" style="width:46%"></div></div></div>`).join('')}</div>`;
}
function emptyBlock(sub: string): string {
  return `<div class="thw-empty">${iconHtml('fa-book-open')}<div class="thw-empty-t">这里还是空的</div><div class="thw-empty-d">${esc(sub)}</div></div>`;
}

// ---- 分类栏 ----
function catsBar(active: string): string {
  return `<div class="thw-red-cats">${allCats().map(c =>
    `<button class="thw-red-cat${active === c.id ? ' on' : ''}" data-red-cat="${escAttr(c.id)}" type="button">${iconHtml(c.icon)} ${esc(c.name)}</button>`).join('')}</div>`;
}

// ---- 中列：发现/分类瀑布流 ----
function feedHtml(cat: string): string {
  let list = getNotes().filter(n => n.channel !== 'follow');
  const def = allCats().find(c => c.id === cat);
  if (cat !== 'rec' && def) list = list.filter(n => n.category === def.name);
  if (_searchQ) list = list.filter(n => n.title.includes(_searchQ) || n.body.includes(_searchQ) || n.author.includes(_searchQ) || n.topics.some(t => t.includes(_searchQ)));
  const body = _feedBusy
    ? feedSkeleton()
    : (list.length
      ? noteGrid(list)
      : emptyBlock(_searchQ ? `没搜到「${_searchQ}」相关笔记，换个词或点刷新让世界里的人发一批。` : '点「刷新」让世界里的人发一批笔记。'));
  return `<div class="thw-content">
    <div class="thw-topbar">
      <div class="thw-red-searchbox"><span class="thw-red-searchico">${iconHtml('fa-magnifying-glass')}</span><input type="search" class="thw-input thw-red-search-q" value="${escAttr(_searchQ)}" placeholder="搜笔记 / 博主 / 话题…"></div>
      <span class="thw-topbar-spacer"></span>
      ${_searchQ ? `<button class="thw-btn thw-btn-mini" data-red-search-clear type="button">${iconHtml('fa-xmark')} 清除</button>` : ''}
      <button class="thw-btn thw-btn-mini" data-red-persona type="button" title="指定世界角色开通小红书账号">${iconHtml('fa-user-plus')} 开号</button>
      <button class="thw-btn-primary thw-btn-mini" data-red-refresh type="button" ${_busy ? 'disabled' : ''}>${_feedBusy ? iconHtml('fa-spinner') + ' 刷新中…' : iconHtml('fa-rotate') + (cat === 'rec' ? ' 刷新' : ' 刷新本类')}</button>
    </div>
    ${catsBar(cat)}
    <div class="thw-content-pad thw-red-feed">${body}</div>
  </div>`;
}

// ---- 关注流 ----
function followHtml(): string {
  const list = getFollowNotes();
  const followed = getFollowed();
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-heart')} 关注</span><span class="thw-topbar-spacer"></span><span class="thw-red-subnote">${followed.length} 位博主</span></div>
    <div class="thw-content-pad thw-red-feed">${list.length ? noteGrid(list) : emptyBlock('你还没关注博主。点开笔记里的博主名片关注 TA，TA 的新笔记会出现在这里。')}</div>
  </div>`;
}

// __RED_VIEWS2__

// ---- 收藏（含灵感板分类·①）----
function collectHtml(): string {
  const boards = getBoards();
  const collected = getCollected();
  const boardBlock = boards.length
    ? boards.map(bd => {
      const notes = bd.noteIds.map(id => getNote(id)).filter(Boolean) as RedNote[];
      return `<div class="thw-red-board">
        <div class="thw-red-board-head"><span class="thw-sec-title">${iconHtml('fa-bag-shopping')} ${esc(bd.name)} <span class="thw-tag">${notes.length}</span></span>
          <button class="thw-iconbtn thw-iconbtn-danger" data-red-board-del="${escAttr(bd.id)}" title="删除灵感板">${iconHtml('fa-trash')}</button></div>
        ${notes.length ? noteGrid(notes) : `<div class="thw-empty-d" style="padding:8px 2px">空板子——在笔记详情里点「收藏到灵感板」往这里收。</div>`}
      </div>`;
    }).join('')
    : '';
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-bookmark')} 我的收藏</span><span class="thw-topbar-spacer"></span>
      <button class="thw-btn thw-btn-mini" data-red-board-new type="button">${iconHtml('fa-folder-plus')} 新建灵感板</button></div>
    <div class="thw-content-pad">
      ${boardBlock}
      <div class="thw-sec-title" style="margin-top:4px">${iconHtml('fa-bookmark')} 全部收藏 ${collected.length}</div>
      ${collected.length ? noteGrid(collected) : emptyBlock('在笔记详情里点收藏，会出现在这里；还能归类到灵感板。')}
    </div>
  </div>`;
}

// ---- 我的主页 ----
function meHtml(): string {
  const pf = getProfile();
  const mine = getMyNotes();
  const followed = getFollowed();
  const avUrl = safeCssUrl(pf.avatar);
  const av = avUrl
    ? `<span class="thw-red-bigav" style="background-image:url('${avUrl}')"></span>`
    : `<span class="thw-red-bigav thw-red-bigav-txt">${esc((pf.nickname || '我').slice(0, 1))}</span>`;
  const bannerUrl = safeCssUrl(pf.banner);
  const banner = bannerUrl ? `background-image:url('${bannerUrl}')` : '';
  const dealBlock = pf.brandDealsTaken.length
    ? `<div class="thw-red-deals">${iconHtml('fa-certificate')} 合作品牌：${pf.brandDealsTaken.map(b => `<span class="thw-chip">${esc(b)}</span>`).join('')}</div>` : '';
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-id-badge')} 我的主页</span><span class="thw-topbar-spacer"></span>
      <button class="thw-btn thw-btn-mini" data-red-check-deal type="button" ${_busy || _brandDealBusy ? 'disabled' : ''}>${iconHtml('fa-certificate')} ${_brandDealBusy ? '检查商单中…' : '检查商单'}</button>
      <button class="thw-btn thw-btn-mini" data-red-persona type="button">${iconHtml('fa-user-plus')} 指定角色开号</button>
      <button class="thw-btn thw-btn-mini" data-red-profile-edit type="button">${iconHtml('fa-pen')} 编辑资料</button>
      <button class="thw-btn-primary thw-btn-mini" data-red-publish type="button">${iconHtml('fa-pen')} 发笔记</button></div>
    <div class="thw-content-pad">
      <div class="thw-red-space-head" style="${banner}">
        <div class="thw-red-space-mask">
          ${av}
          <div class="thw-red-space-info">
            <div class="thw-red-space-name">${esc(pf.nickname || '我')} <span class="thw-tag">${esc(pf.level)}</span></div>
            <div class="thw-red-space-bio">${esc(pf.bio || '这个人很神秘，还没写简介~')}</div>
            <div class="thw-red-space-stat">${fansLabel(pf.fansNum)} 粉丝 · ${followed.length} 关注 · ${mine.length} 笔记</div>
          </div>
        </div>
      </div>
      ${dealBlock}
      <div class="thw-sec-title" style="margin-top:6px">${iconHtml('fa-user-group')} 我关注的博主 ${followed.length}</div>
      ${followed.length ? `<div class="thw-red-folrow">${followed.map(b => `<div class="thw-red-folcard" data-red-blogger="${escAttr(b.name)}">
        <span class="thw-red-folav">${safeImgUrl(b.avatar) ? `<img src="${escAttr(safeImgUrl(b.avatar))}" alt="">` : esc(b.name.slice(0, 1))}</span>
        <span class="thw-red-folname">${esc(b.name)}</span>
        <span class="thw-red-folfans">${fansLabel(b.fansNum)} 粉</span>
        <button class="thw-red-folunfol" data-red-follow="${escAttr(b.name)}" type="button" title="取消关注">${iconHtml('fa-xmark')}</button>
      </div>`).join('')}</div>` : emptyBlock('你还没关注任何博主。')}
      <div class="thw-sec-title" style="margin-top:6px">${iconHtml('fa-book-open')} 我的笔记 ${mine.length}</div>
      ${mine.length ? noteGrid(mine) : emptyBlock('点右上「发笔记」发布你的第一篇，世界会来围观、点赞、涨粉。')}
    </div>
  </div>`;
}

// ---- 博主主页 ----
function bloggerHtml(name: string): string {
  const b = getBlogger(name);
  const notes = getNotesByAuthor(name);
  const followed = !!b?.followed;
  const avUrl = safeCssUrl(b?.avatar);
  const av = avUrl
    ? `<span class="thw-red-bigav" style="background-image:url('${avUrl}')"></span>`
    : `<span class="thw-red-bigav thw-red-bigav-txt">${esc(name.slice(0, 1))}</span>`;
  return `<div class="thw-content">
    <div class="thw-topbar"><button class="thw-iconbtn" data-red-back type="button">${iconHtml('fa-arrow-left')}</button><span class="thw-eyebrow">博主主页</span></div>
    <div class="thw-content-pad">
      <div class="thw-red-space-head">
        <div class="thw-red-space-mask">
          ${av}
          <div class="thw-red-space-info">
            <div class="thw-red-space-name">${esc(name)} ${b ? tierBadge(b.type, b.verified) : ''}</div>
            ${b?.identity ? `<div class="thw-red-space-identity">${iconHtml('fa-id-card')} 这个号其实是：${esc(b.identity)}</div>` : ''}
            <div class="thw-red-space-bio">${esc(b?.bio || '这个博主很神秘~')}</div>
            <div class="thw-red-space-stat">${fansLabel(b?.fansNum || 0)} 粉丝 · ${notes.length} 笔记</div>
          </div>
          <div class="thw-red-space-acts">
            <button class="thw-btn-primary${followed ? ' thw-red-following' : ''}" data-red-follow="${escAttr(name)}" type="button">${followed ? iconHtml('fa-check') + ' 已关注' : iconHtml('fa-user-plus') + ' 关注'}</button>
            <button class="thw-btn" data-red-urge="${escAttr(name)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-bullhorn')} 催更</button>
          </div>
        </div>
      </div>
      <div class="thw-sec-title" style="margin-top:6px">${iconHtml('fa-book-open')} TA 的笔记 ${notes.length}</div>
      ${notes.length ? noteGrid(notes) : emptyBlock('TA 还没有公开的笔记。')}
    </div>
  </div>`;
}

// ---- 平台活动征集页（④）----
function activityHtml(): string {
  const acts = getActivities();
  const body = acts.length
    ? acts.map(a => {
      const joined = getNotes().filter(n => n.activityTag === a.topic);
      return `<div class="thw-red-act-card thw-card">
        <div class="thw-red-act-head"><span class="thw-red-act-topic">#${esc(a.topic)}</span>
          <span class="thw-red-act-stat">${joined.length} 篇参与</span>
          <button class="thw-iconbtn thw-iconbtn-danger" data-red-act-del="${escAttr(a.id)}" title="删除活动">${iconHtml('fa-trash')}</button></div>
        <div class="thw-red-act-desc">${esc(a.desc)}</div>
        <div class="thw-red-act-foot">
          <button class="thw-btn-primary thw-btn-mini" data-red-act-gen="${escAttr(a.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-wand-magic-sparkles')} 征集投稿上墙</button>
          <button class="thw-btn thw-btn-mini" data-red-act-join="${escAttr(a.id)}" type="button">${iconHtml('fa-pen')} 我也参与</button>
        </div>
        ${joined.length ? `<div class="thw-red-act-wall">${joined.slice(0, 8).map(n => { const su = safeImgUrl(n.img); return `<button class="thw-red-act-thumb" data-red-open="${escAttr(n.id)}" type="button">${su ? `<img src="${escAttr(su)}" alt="">` : iconHtml('fa-image')}<span>${esc(n.title.slice(0, 14))}</span></button>`; }).join('')}</div>` : ''}
      </div>`;
    }).join('')
    : emptyBlock('还没有活动。点右上「发起话题挑战」，世界里的博主就会围绕话题投稿冲榜。');
  return `<div class="thw-content">
    <div class="thw-topbar"><span class="thw-eyebrow">${iconHtml('fa-hashtag')} 平台活动</span><span class="thw-topbar-spacer"></span>
      <button class="thw-btn-primary thw-btn-mini" data-red-act-new type="button">${iconHtml('fa-plus')} 发起话题挑战</button></div>
    <div class="thw-content-pad">${body}</div>
  </div>`;
}

// __RED_INSPECTOR__

// 笔记详情（inspector 中态）：图集 + 正文 + #话题 + 同款好物卡 + 操作 + 评论楼中楼。
function noteDetailInspector(id: string): string {
  const n = getNote(id);
  if (!n) return `<div class="thw-inspector"><div class="thw-inspector-empty">${iconHtml('fa-book-open')}<div>笔记不存在</div></div></div>`;
  const b = getBlogger(n.author);
  const coverUrl = safeCssUrl(n.img);
  const cover = coverUrl
    ? `<div class="thw-red-d-cover" style="background-image:url('${coverUrl}')"></div>`
    : `<div class="thw-red-d-cover"><span class="thw-red-cover-ph" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:20px;text-align:center;">${iconHtml(n.imgCount === 0 ? 'fa-align-left' : 'fa-image')}${n.coverDesc ? `<span style="font-size:12.5px;line-height:1.6;font-weight:600;color:var(--thw-accent);opacity:.92;max-width:240px;">${esc(n.coverDesc)}</span>` : ''}</span>${n.imgCount > 1 ? `<span class="thw-red-imgcount">${iconHtml('fa-images')} 1/${n.imgCount}</span>` : ''}</div>`;
  const topics = n.topics.length ? `<div class="thw-red-d-topics">${n.topics.map(t => `<span class="thw-red-topic">#${esc(t)}</span>`).join('')}</div>` : '';
  const goods = (n.goods && n.goods.length)
    ? `<div class="thw-red-goods"><div class="thw-red-goods-h">${iconHtml('fa-bag-shopping')} 笔记同款</div>${n.goods.map(g => `<div class="thw-red-goods-row">
        <span class="thw-red-goods-name">${esc(g.name)}</span>
        <span class="thw-red-goods-price">${esc(g.price || '看主页')}</span>
        <span class="thw-red-goods-point">${esc(g.point || '')}</span>
        <button class="thw-btn thw-btn-mini thw-red-goods-ask" data-red-ask-link="${escAttr(n.id)}" type="button">${iconHtml('fa-cart-shopping')} 求链接</button>
        <button class="thw-btn thw-btn-mini" data-red-go-taobao="${escAttr(g.name)}" type="button" title="去淘宝搜同款">${iconHtml('fa-basket-shopping')} 去淘宝</button>
      </div>`).join('')}</div>`
    : '';
  const adNote = n.isAd ? `<div class="thw-red-adnote">${iconHtml('fa-certificate')} 这是一篇赞助/recommend 笔记${n.sponsor ? `（合作：${esc(n.sponsor)}）` : ''}</div>` : '';
  const helpNote = n.isHelp ? `<div class="thw-red-helpnote">${iconHtml('fa-circle-question')} 避雷求助帖——评论区在线支招</div>` : '';
  const comments = n.comments.length
    ? n.comments.map(c => `<div class="thw-red-cmt${c.replyTo ? ' is-reply' : ''}">
        <span class="thw-red-cmt-av">${esc((c.author || '?').slice(0, 1))}</span>
        <div class="thw-red-cmt-body">
          <div class="thw-red-cmt-name">${esc(c.author)}${c.replyTo ? ` <em>${iconHtml('fa-reply')} ${esc(c.replyTo)}</em>` : ''}</div>
          <div class="thw-red-cmt-text">${esc(c.content)}</div>
          <div class="thw-red-cmt-meta" style="display:flex;align-items:center;gap:10px">
            <button class="thw-iconbtn" data-red-cmt-like="${escAttr(n.id)}|${escAttr(c.id)}" type="button" title="赞评论" style="font-size:11px;padding:1px 6px">${iconHtml('fa-heart')} ${c.likes}</button>
            <button class="thw-iconbtn" data-red-cmt-reply="${escAttr(n.id)}|${escAttr(c.author)}" type="button" title="回复评论" style="font-size:11px;padding:1px 6px">${iconHtml('fa-reply')} 回复</button>
            <button class="thw-iconbtn" data-red-cmt-del="${escAttr(n.id)}|${escAttr(c.id)}" type="button" title="删除评论" style="font-size:11px;padding:1px 6px">${iconHtml('fa-trash')}</button>
          </div>
        </div>
      </div>`).join('')
    : `<div class="thw-empty-d" style="padding:12px">还没有评论，点下面「生成评论」让评论区热闹起来。</div>`;
  return `<div class="thw-inspector thw-red-detail">
    <div class="thw-inspector-head">
      <button class="thw-iconbtn" data-red-insp-topic type="button" title="返回热榜">${iconHtml('fa-arrow-left')}</button>
      <span class="thw-red-d-author" data-red-blogger="${escAttr(n.author)}"><span class="thw-red-cav">${esc(n.author.slice(0, 1))}</span>${esc(n.author)}</span>
      ${b && b.type !== 'normal' ? tierBadge(b.type, b.verified) : ''}
      <span class="thw-topbar-spacer"></span>
      <button class="thw-btn thw-btn-mini${b?.followed ? ' thw-red-following' : ''}" data-red-follow="${escAttr(n.author)}" type="button">${b?.followed ? '已关注' : '+ 关注'}</button>
    </div>
    <div class="thw-red-d-scroll">
      ${cover}
      ${adNote}${helpNote}
      <div class="thw-red-d-title">${esc(n.title)}</div>
      <div class="thw-red-d-text">${esc(n.body).replace(/\n/g, '<br>')}</div>
      ${topics}
      ${goods}
      <div class="thw-red-d-meta">${iconHtml('fa-heart')} ${esc(n.likes)} · ${iconHtml('fa-bookmark')} ${esc(n.collects)}${n.location ? ' · ' + iconHtml('fa-location-dot') + ' ' + esc(n.location) : ''} · ${timeLabel(n.ts)}</div>
      <div class="thw-red-d-acts">
        <button class="thw-red-d-act${n.liked ? ' on' : ''}" data-red-like="${escAttr(n.id)}" type="button">${iconHtml('fa-heart')} ${n.liked ? '已赞' : '点赞'}</button>
        <button class="thw-red-d-act${n.collected ? ' on' : ''}" data-red-collect="${escAttr(n.id)}" type="button">${iconHtml('fa-bookmark')} ${n.collected ? '已藏' : '收藏'}</button>
        <button class="thw-red-d-act" data-red-board-add="${escAttr(n.id)}" type="button">${iconHtml('fa-folder-plus')} 灵感板</button>
        <button class="thw-red-d-act" data-red-inject="${escAttr(n.id)}" type="button" title="带回主聊（遵循注入台默认去向）">${iconHtml('fa-syringe')} 带回主聊</button>
        ${n.isMine ? `<button class="thw-red-d-act" data-red-touliu="${escAttr(n.id)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-megaphone')} 投薯条</button>` : `<button class="thw-red-d-act" data-red-urge="${escAttr(n.author)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-bullhorn')} 催更</button>`}
      </div>
      <div class="thw-red-cmts">
        <div class="thw-red-cmts-head">${iconHtml('fa-comment-dots')} 评论 ${n.comments.length}
          <button class="thw-btn thw-btn-mini" data-red-gen="${escAttr(n.id)}" type="button" ${_busy ? 'disabled' : ''}>${_busy ? iconHtml('fa-spinner') : iconHtml(n.detailLoaded ? 'fa-rotate' : 'fa-wand-magic-sparkles')} ${n.detailLoaded ? '重生成' : '生成评论'}</button>
        </div>
        ${comments}
      </div>
      <div class="thw-red-cmt-bar">
        <input type="text" class="thw-input thw-red-cmt-in" placeholder="评论一下…（发完世界会围观）">
        <button class="thw-btn-primary thw-btn-mini" data-red-send-cmt="${escAttr(n.id)}" type="button">发送</button>
      </div>
    </div>
  </div>`;
}

function bloggerInspector(name: string): string {
  const b = getBlogger(name);
  const notes = getNotesByAuthor(name);
  return `<div class="thw-inspector">
    <div class="thw-inspector-head"><button class="thw-iconbtn" data-red-insp-topic type="button" title="返回热榜">${iconHtml('fa-arrow-left')}</button><span class="thw-inspector-title">${iconHtml('fa-id-card')} 博主名片</span></div>
    <div class="thw-red-bcard">
      <span class="thw-red-bcard-av">${safeImgUrl(b?.avatar) ? `<img src="${escAttr(safeImgUrl(b?.avatar))}" alt="">` : esc(name.slice(0, 1))}</span>
      <div class="thw-red-bcard-name">${esc(name)}</div>
      ${b ? tierBadge(b.type, b.verified) : ''}
      ${b?.identity ? `<div class="thw-red-bcard-identity">${iconHtml('fa-id-card')} ${esc(b.identity)}</div>` : ''}
      <div class="thw-red-bcard-fans">${fansLabel(b?.fansNum || 0)} 粉丝 · ${notes.length} 笔记</div>
      <div class="thw-red-bcard-bio">${esc(b?.bio || '这个博主很神秘~')}</div>
      <button class="thw-btn-primary thw-btn-mini${b?.followed ? ' thw-red-following' : ''}" data-red-follow="${escAttr(name)}" type="button">${b?.followed ? '已关注' : '+ 关注'}</button>
      <button class="thw-btn thw-btn-mini" data-red-urge="${escAttr(name)}" type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-bullhorn')} 催更</button>
      <button class="thw-btn thw-btn-mini" data-red-blogger="${escAttr(name)}" type="button">${iconHtml('fa-id-badge')} 进 TA 主页</button>
    </div>
    <div class="thw-inspector-title" style="font-size:12px;margin-top:6px">TA 的笔记</div>
    ${notes.slice(0, 6).map(n => `<button class="thw-red-rank-row" data-red-open="${escAttr(n.id)}" type="button"><span class="thw-red-rank-t">${esc(n.title)}</span><span class="thw-red-rank-v">${iconHtml('fa-heart')} ${esc(n.likes)}</span></button>`).join('') || `<div class="thw-empty-d" style="padding:10px">暂无</div>`}
  </div>`;
}

function inspectorHtml(): string {
  if (_inspector.kind === 'note') return noteDetailInspector(_inspector.noteId);
  if (_inspector.kind === 'blogger') return bloggerInspector(_inspector.author);
  // 默认：话题热榜（分类 feed 里时只统计该分类）
  const curCat = _view.name === 'feed' ? _view.cat : 'rec';
  const catName = curCat !== 'rec' ? (allCats().find(c => c.id === curCat)?.name) : undefined;
  const rank = getTopicRanking(14, catName);
  return `<div class="thw-inspector">
    <div class="thw-inspector-head"><span class="thw-inspector-title">${iconHtml('fa-fire')} ${catName ? esc(catName) + '·话题榜' : '话题热榜'}</span></div>
    ${rank.length ? rank.map((r, i) => `<button class="thw-red-rank-row" data-red-topic="${escAttr(r.topic)}" type="button">
      <span class="thw-red-rank-no${i < 3 ? ' top' : ''}">${i + 1}</span>
      <span class="thw-red-rank-t">#${esc(r.topic)}</span>
      <span class="thw-red-rank-v">${iconHtml('fa-fire')} ${r.heat > 10000 ? (r.heat / 10000).toFixed(1) + '万' : r.heat}</span>
    </button>`).join('') : `<div class="thw-inspector-empty">${iconHtml('fa-fire')}<div>还没有话题</div><div class="thw-empty-d">刷新发现页让世界发笔记，话题榜会自动汇总。</div></div>`}
  </div>`;
}

// __RED_SETTINGS__

const SET_CATS: ScaffoldCatDef[] = [
  { id: 'context', canon: 'read' },
  { id: 'inject', canon: 'write' },
  'auto',
  { id: 'cats', icon: 'fa-layer-group', label: '分类与玩法' },
  'prompts',
  'api',
  'eco',
  { id: 'data', canon: 'data' },
];
function sliderRow(label: string, hint: string, cls: string, val: number): string {
  const v = normEco(val);
  return `<div class="thw-field"><div class="thw-flabel">${label} <span class="thw-red-eco-val" data-eco-for="${cls}">${ecoValueText(v)}</span><small>${hint}</small></div>
    <input type="range" min="0" max="100" step="5" class="thw-range ${cls}" value="${v}"></div>`;
}
function switchRow(label: string, hint: string, cls: string, on: boolean, disabled = false): string {
  return `<label class="thw-switchrow"><span class="thw-switchrow-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
    <span class="thw-switch"><input type="checkbox" class="${cls}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="thw-switch-track"></span></span></label>`;
}
// 分类管理（内置+自定义统一编辑引导提示词；自定义可增删）。
function catManagerHtml(): string {
  const s = getRedSettings();
  const cps = s.catPrompts || {};
  const builtinRows = RED_CATEGORIES.filter(c => c.id !== 'rec').map(c => `
    <div class="thw-red-catrow" data-catwrap="${escAttr(c.name)}">
      <div class="thw-red-catname">${iconHtml(c.icon)} ${esc(c.name)}<span class="thw-tag">内置</span></div>
      <textarea class="thw-textarea thw-red-catprompt" data-cat-name="${escAttr(c.name)}" rows="2" placeholder="该分类刷新时的额外引导（留空=只按分类铁律）">${esc(cps[c.name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:red:' + c.name, { name: `小红书「${c.name}」分类引导`, desc: '刷新本分类笔记时追加的额外引导提示词', vars: [] })}
      ${catWbBindHtml('red', c.name)}
    </div>`).join('');
  const customRows = (s.customCats || []).map(c => `
    <div class="thw-red-catrow" data-catwrap="${escAttr(c.name)}">
      <div class="thw-red-catname">${iconHtml(c.icon || 'fa-hashtag')} ${esc(c.name)}<span class="thw-tag">自定义</span>
        <button class="thw-iconbtn thw-iconbtn-danger thw-red-catdel" data-cat-del="${escAttr(c.id)}" type="button" title="删除分类">${iconHtml('fa-trash')}</button></div>
      <textarea class="thw-textarea thw-red-catprompt" data-cat-name="${escAttr(c.name)}" rows="2" placeholder="该分类刷新时的额外引导（如：只出宠物用品测评）">${esc(cps[c.name] || '')}</textarea>
      ${aiPromptEditorHtmlEx('cat:red:' + c.name, { name: `小红书「${c.name}」分类引导`, desc: '刷新本分类笔记时追加的额外引导提示词', vars: [] })}
      ${catWbBindHtml('red', c.name)}
    </div>`).join('');
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-layer-group')} 分类管理 / 每分类提示词</span></div>
    <div class="thw-set-hint">给每个分类单独写「这个类刷新时要什么」，注入该分类的生成（推荐页不受影响）。自定义分类会出现在发现页分类栏。改设定不改主提示词。</div>
    <div class="thw-red-cataddrow">
      <input type="text" class="thw-input thw-red-catadd-name" placeholder="新分类名（如：母婴）" maxlength="8">
      <button class="thw-btn-primary thw-btn-mini" data-red-catadd type="button">${iconHtml('fa-plus')} 添加分类</button>
    </div>
    ${customRows}
    <div class="thw-set-hint" style="margin-top:10px">内置分类（也可写引导）：</div>
    ${builtinRows}
  </div>`;
}
function settingsHtml(): string {
  return scaffoldViewHtml({
    attrPrefix: 'red', title: '小红书设置', titleIcon: 'fa-gear',
    cats: normalizeScaffoldCats(SET_CATS), active: _setCat,
    detailHtml: settingsDetailHtml(), rootClass: 'thw-red-settings',
  });
}
function settingsDetailHtml(): string {
  const s = getRedSettings();
  if (_setCat === 'context') {
    const wbReady = isWorldbookAvailable();
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 生成上下文</span></div>
      ${switchRow('参考最近正文', '生成笔记/评论时读取最近几楼酒馆正文，让内容贴合当前剧情', 'thw-red-cfg-floors', s.useFloors)}
      <div class="thw-field"><div class="thw-flabel">读取楼层数<small>参考最近几楼正文</small></div>
        <input type="number" min="0" max="30" class="thw-input thw-red-cfg-floorcount" value="${s.floorCount}"></div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-book')} 注入酒馆世界书（条目 → 小红书）</span></div>
      <div class="thw-set-hint">${wbReady ? '勾选要注入的世界书条目即生效（生成笔记/评论时作为上下文注入），可跨多本书混选。' : '当前环境无世界书接口。'}</div>
      <div class="thw-red-wbpick" data-red-wbpick-host>${wbReady ? wbPickerHtml(s.worldbookEntryKeys || []) : ''}</div>
    </div>`;
  }
  if (_setCat === 'inject') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-syringe')} 注入正文</span></div>
      ${switchRow('启用同步', '总开关：关闭后任何「同步到世界书」都不会发生', 'thw-red-cfg-sync', s.syncEnabled)}
      ${injectPlanPanelHtml('red')}
    </div>`;
  }
  if (_setCat === 'api') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-gauge-high')} API 利用</span></div>
      <div class="thw-set-hint">每个按钮一张卡：勾选它这次产出什么、各自批量额度，省 token。</div>
      ${apiPlanPanelHtml('red')}
    </div>`;
  }
  if (_setCat === 'prompts') {
    const tpls = listPromptTemplates('red');
    const rows = tpls.map(t => `<button class="thw-card thw-card-hover thw-red-pl-row" data-red-pl-edit="${escAttr(t.id)}" type="button">
      <span class="thw-red-pl-mid"><span class="thw-red-pl-ttl">${esc(t.name)}${t.id.endsWith('.jailbreak') ? ` <span class="thw-tag">${iconHtml('fa-unlock-keyhole')}破限</span>` : ''}${isPromptOverridden(t.id) ? ' <span class="thw-tag">已改</span>' : ''}</span><span class="thw-red-pl-desc">${esc(t.desc || '')}</span></span>
      <span class="thw-red-pl-arrow">${iconHtml('fa-chevron-right')}</span></button>`).join('');
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-feather')} 功能提示词</span></div>
      <div class="thw-set-hint">${tpls.length} 项 · 破限词已置顶，点开就地编辑。每个功能独立提示词，已通用化读绑定世界书，改设定不改 prompt。</div>
      ${rows}</div>`;
  }
  if (_setCat === 'eco') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-fire')} 小红书生态浓度</span></div>
      <div class="thw-set-hint">${ECO_SCALE_HINT} · 对笔记流、评论、回响、开号、催更、投流与活动征稿全部实时生效。</div>
      ${sliderRow('出片活跃度', '低=零星更新 · 高=热门选题与新号密集刷屏', 'thw-red-eco-act', s.ecoActivity)}
      ${sliderRow('恰饭/软广浓度', '低=真实自来水 · 高=满屏软广与好物转化钩子', 'thw-red-eco-com', s.ecoCommerce)}
      ${sliderRow('酸/对线/翻车浓度', '低=姐妹互夸 · 高=避雷扒皮与激烈对线频出', 'thw-red-eco-snark', s.ecoSnark)}
      ${sliderRow('网感/玩梗浓度', '低=平实分享 · 高=嘴替梗谐音梗刷屏', 'thw-red-eco-meme', s.ecoMeme)}
      ${sliderRow('色情度', '低=纯日常分享 · 高=成人种草与露骨文案刷屏', 'thw-red-eco-erotic', s.ecoErotic ?? 25)}
      ${sliderRow('肉欲度', '低=克制朴素 · 高=身材曲线与撩拨诱惑拉满', 'thw-red-eco-carnal', s.ecoCarnal ?? 25)}
      ${sliderRow('日常度', '低=强吸睛爆点 · 高=平实烟火气与日常切片主导', 'thw-red-eco-daily', s.ecoDaily ?? 50)}
      <div class="thw-field"><div class="thw-flabel">屏蔽词<small>生成时回避这些词，逗号/空格分隔</small></div>
        <input type="text" class="thw-input thw-red-eco-block" value="${escAttr((s.blockWords || []).join(' '))}" placeholder="如：踩雷 引战"></div>
    </div>`;
  }
  if (_setCat === 'cats') {
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-certificate')} 商单联动（达粉丝阈值收品牌私信）</span></div>
      ${switchRow('启用商单邀约', '我的粉丝涨过阈值时，品牌方商务会私信邀约带货，收到后记入日历跟进', 'thw-red-cfg-deal', s.brandDealOn)}
      <div class="thw-field"><div class="thw-flabel">触发阈值（粉丝数）<small>涨到这个数开始有品牌来谈商单</small></div>
        <input type="number" min="100" max="1000000" step="100" class="thw-input thw-red-cfg-dealth" value="${s.brandDealThreshold}"></div>
      <div class="thw-set-hint">当前我的粉丝数：${fansLabel(getProfile().fansNum)}。涨粉靠发优质笔记（内容回响里判定 fansDelta）。</div>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-image')} 笔记封面出图</span></div>
      ${switchRow('封面出图（可降级）', '调 comfyui 给笔记生成封面；无后端时自动降级为占位图+文字描述', 'thw-red-cfg-cover', s.coverOn)}
    </div>
    ${catManagerHtml()}`;
  }
  if (_setCat === 'auto') {
    const curFloor = getTavernFloorCount();
    const autoOn = s.autoInterval > 0;
    return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-bolt')} 楼层自动触发</span></div>
      ${switchRow('启用自动触发', '正文每推进设定楼数，自动刷新', 'thw-red-cfg-auto-on', autoOn)}
      ${autoOn ? `<div class="thw-field"><div class="thw-flabel">每隔 N 楼（仅启用时生效）<small>正文每推进 N 楼自动刷一批新笔记</small></div>
        <input type="number" min="1" max="200" class="thw-input thw-red-cfg-auto" value="${s.autoInterval}"></div>` : ''}
      <div class="thw-set-hint">楼层＝正文总消息数。当前约 ${curFloor} 层，上次记录 ${s.lastFloor} 层。</div>
      <button class="thw-btn thw-btn-mini" data-red-sync-floor type="button">${iconHtml('fa-rotate')} 修正记录楼层为当前</button>
    </div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 小红书专属偏好</span></div>
      <div class="thw-field"><div class="thw-flabel">笔记类型偏好<small>偏向某类型（留空=不限）</small></div>
        <input type="text" class="thw-input thw-red-cfg-notetype" value="${escAttr(s.noteTypePref)}" placeholder="如 美食/穿搭/旅行"></div>
      <div class="thw-field"><div class="thw-flabel">滤镜风格<small>笔记整体调性文字档</small></div>
        <input type="text" class="thw-input thw-red-cfg-filter" value="${escAttr(s.filterStyle)}" placeholder="清新"></div>
      <div class="thw-field"><div class="thw-flabel">附近默认地点<small>附近内容默认地点（留空=按世界发挥）</small></div>
        <input type="text" class="thw-input thw-red-cfg-nearby" value="${escAttr(s.nearbyPlace)}" placeholder="如 三里屯/古镇"></div>
    </div>`;
  }
  // data
  return `<div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-brain')} 会话记忆</span></div>
      ${switchRow('启用会话记忆', '关闭后不读写小红书会话记忆（生成将不带历史摘要上下文）', 'thw-red-cfg-mem', s.memoryEnabled)}
      <button class="thw-btn" data-red-set-memory type="button" ${s.memoryEnabled ? '' : 'disabled'}>${iconHtml('fa-brain')} 查看/编辑小红书会话记忆</button></div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-sliders')} 本 app 记忆总结设置</span></div>
      ${appMemPanelHtml('red')}</div>
    <div class="thw-sec"><div class="thw-sec-head"><span class="thw-sec-title">${iconHtml('fa-database')} 数据管理</span></div>
      <div class="thw-set-hint">清空会移除全部笔记与收藏，保留个人资料与灵感板/活动结构。</div>
      <button class="thw-btn thw-btn-danger" data-red-clear type="button">${iconHtml('fa-trash')} 清空小红书数据</button>
    </div>`;
}

// __RED_SHEETS__

function publishInnerHtml(): string {
  const pf = getProfile();
  return `<div class="thw-wb-form">
    <div class="thw-set-hint">以「${esc(pf.nickname || '我')}」的身份发一篇笔记。发布后世界会来点赞、评论、围观，内容戳中还会涨粉（可在 API 设置里关「内容回响」）。</div>
    <label class="thw-field"><div class="thw-flabel">标题</div><input type="text" class="thw-input thw-red-pub-title" placeholder="emoji 开头 + 钩子，来个小红书味标题…"></label>
    <div class="thw-wb-form-2">
      <label class="thw-field"><div class="thw-flabel">分类</div><input type="text" class="thw-input thw-red-pub-cat" placeholder="穿搭" value="穿搭"></label>
      <label class="thw-field"><div class="thw-flabel">图集张数</div><input type="number" min="0" max="9" class="thw-input thw-red-pub-imgcount" value="3"></label>
    </div>
    <label class="thw-field"><div class="thw-flabel">正文</div><textarea class="thw-textarea thw-red-pub-body" rows="4" placeholder="碎碎念分享一下…可分点、带 emoji"></textarea></label>
    <label class="thw-field"><div class="thw-flabel">话题标签（空格分隔，不带#）</div><input type="text" class="thw-input thw-red-pub-topics" placeholder="日常 好物分享 学生党"></label>
    <label class="thw-field"><div class="thw-flabel">封面（可空，图片 URL）</div>
      <div class="thw-red-upload-row"><input type="text" class="thw-input thw-red-pub-cover" placeholder="封面图 URL（留空用占位）"><button class="thw-btn thw-btn-mini" data-red-pick-cover type="button">${iconHtml('fa-image')} 选图</button></div></label>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-red-pub-submit type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-pen')} 发布笔记</button></div>
  </div>`;
}
function personaInnerHtml(): string {
  const contacts = getContacts().filter(c => !c.isUser);
  const opts = contacts.length
    ? contacts.map(c => `<option value="${escAttr(c.id)}">${esc(c.name)}</option>`).join('')
    : '<option value="">（暂无具名角色）</option>';
  return `<div class="thw-wb-form">
    <div class="thw-set-hint">指定世界里的一个角色「开通小红书账号」并发首篇笔记。AI 会贴死 TA 的人设生成笔记并定位 TA 的博主分层（素人/达人/商家）。</div>
    <label class="thw-field"><div class="thw-flabel">选择角色</div><select class="thw-select thw-red-persona-id">${opts}</select></label>
    <label class="thw-field"><div class="thw-flabel">发布方向（给 AI 的提示，可空）</div><textarea class="thw-textarea thw-red-persona-topic" rows="2" placeholder="如：发美食教程 / 穿搭分享 / 开店上新 / 深夜 emo…"></textarea></label>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-red-persona-submit type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-user-plus')} 让 TA 开号发笔记</button></div>
  </div>`;
}
function profileEditInnerHtml(): string {
  const pf = getProfile();
  return `<div class="thw-wb-form">
    <label class="thw-field"><div class="thw-flabel">头像（URL，可空）</div>
      <div class="thw-red-upload-row"><input type="text" class="thw-input thw-red-pe-avatar" value="${escAttr(pf.avatar || '')}" placeholder="头像 URL"><button class="thw-btn thw-btn-mini" data-red-pick-avatar type="button">${iconHtml('fa-image')} 选图</button></div></label>
    <label class="thw-field"><div class="thw-flabel">主页背景（URL，可空）</div>
      <div class="thw-red-upload-row"><input type="text" class="thw-input thw-red-pe-banner" value="${escAttr(pf.banner || '')}" placeholder="背景图 URL"><button class="thw-btn thw-btn-mini" data-red-pick-banner type="button">${iconHtml('fa-image')} 选图</button></div></label>
    <label class="thw-field"><div class="thw-flabel">昵称</div><input type="text" class="thw-input thw-red-pe-name" value="${escAttr(pf.nickname || '')}" maxlength="20" placeholder="你的小红书昵称"></label>
    <label class="thw-field"><div class="thw-flabel">简介</div><textarea class="thw-textarea thw-red-pe-bio" rows="2" placeholder="一句话简介">${esc(pf.bio || '')}</textarea></label>
    <div class="thw-wb-form-2">
      <label class="thw-field"><div class="thw-flabel">等级文字</div><input type="text" class="thw-input thw-red-pe-level" value="${escAttr(pf.level)}" placeholder="薯队长 Lv.5"></label>
      <label class="thw-field"><div class="thw-flabel">粉丝数</div><input type="number" class="thw-input thw-red-pe-fans" value="${pf.fansNum}" min="0"></label>
    </div>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-red-pe-save type="button">${iconHtml('fa-check')} 保存资料</button></div>
  </div>`;
}
function searchInnerHtml(): string {
  return `<div class="thw-wb-form">
    <label class="thw-field"><div class="thw-flabel">搜什么</div><input type="text" class="thw-input thw-red-search-modal" placeholder="如：早八穿搭 / 减脂餐 / 古镇旅行" value="${escAttr(_searchQ)}"></label>
    <div class="thw-set-hint">先在已有笔记里过滤；点「搜索生成」让世界按搜索词新发一批。</div>
    <div class="thw-wb-form-actions"><button class="thw-btn" data-red-search-filter type="button">${iconHtml('fa-magnifying-glass')} 仅过滤现有</button><button class="thw-btn-primary" data-red-search-go type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-wand-magic-sparkles')} 搜索生成</button></div>
  </div>`;
}
function boardInnerHtml(): string {
  const boards = getBoards();
  const note = getNote(_boardTargetNote);
  const rows = boards.length
    ? boards.map(b => `<button class="thw-red-board-pick" data-red-board-toggle="${escAttr(b.id)}" type="button">
        <span>${iconHtml('fa-bag-shopping')} ${esc(b.name)} <span class="thw-tag">${b.noteIds.length}</span></span>
        <span>${note && b.noteIds.includes(note.id) ? iconHtml('fa-circle-check') : iconHtml('fa-plus')}</span></button>`).join('')
    : `<div class="thw-empty-d" style="padding:8px">还没有灵感板，下面新建一个。</div>`;
  return `<div class="thw-wb-form">
    <div class="thw-set-hint">把《${esc(note?.title || '这篇笔记')}》收进灵感板（可建多个分类板：穿搭灵感 / 想买清单 / 旅行收藏…）。</div>
    ${rows}
    <div class="thw-red-upload-row" style="margin-top:8px"><input type="text" class="thw-input thw-red-board-new-name" placeholder="新灵感板名"><button class="thw-btn-primary thw-btn-mini" data-red-board-create type="button">${iconHtml('fa-folder-plus')} 新建并收入</button></div>
  </div>`;
}
function activityNewInnerHtml(): string {
  return `<div class="thw-wb-form">
    <div class="thw-set-hint">发起一个平台话题挑战，世界里的博主会围绕话题投稿冲榜上墙。</div>
    <label class="thw-field"><div class="thw-flabel">活动话题（不带#）</div><input type="text" class="thw-input thw-red-act-topic" placeholder="如：夏日多巴胺穿搭"></label>
    <label class="thw-field"><div class="thw-flabel">活动说明</div><textarea class="thw-textarea thw-red-act-desc" rows="2" placeholder="一句话说明这个挑战征集什么…"></textarea></label>
    <div class="thw-wb-form-actions"><button class="thw-btn-primary" data-red-act-create type="button">${iconHtml('fa-hashtag')} 发起挑战</button></div>
  </div>`;
}
function sheetHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet.kind === 'search') { title = '搜索笔记'; inner = searchInnerHtml(); }
  else if (_sheet.kind === 'publish') { title = '发笔记'; inner = publishInnerHtml(); }
  else if (_sheet.kind === 'persona') { title = '指定角色开号'; inner = personaInnerHtml(); }
  else if (_sheet.kind === 'profileEdit') { title = '编辑个人资料'; inner = profileEditInnerHtml(); }
  else if (_sheet.kind === 'board') { title = '收藏到灵感板'; inner = boardInnerHtml(); }
  else if (_sheet.kind === 'activityNew') { title = '发起话题挑战'; inner = activityNewInnerHtml(); }
  return `<div class="thw-wb-sheet-mask" data-red-sheet-close>
    <div class="thw-card thw-wb-sheet" data-red-sheet-body>
      <div class="thw-wb-sheet-head"><span>${title}</span><button class="thw-iconbtn" data-red-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content">${inner}</div>
    </div>
  </div>`;
}
function promptSheetHtml(): string {
  if (!_promptEditId) return '';
  const tpl = listPromptTemplates('red').find(t => t.id === _promptEditId);
  const varsHtml = (tpl?.vars || []).map(v => `<code>{{${esc(v.key)}}}</code> ${esc(v.desc)}`).join('　');
  return `<div class="thw-wb-sheet-mask" data-red-prompt-close>
    <div class="thw-card thw-wb-sheet thw-wb-sheet-lg" data-red-sheet-body>
      <div class="thw-wb-sheet-head"><span>${iconHtml('fa-feather')} ${esc(tpl?.name || '编辑提示词')}</span><button class="thw-iconbtn" data-red-prompt-close type="button">${iconHtml('fa-xmark')}</button></div>
      <div class="thw-wb-sheet-content"><div class="thw-wb-form">
        <div class="thw-set-hint">${esc(tpl?.desc || '')}</div>
        ${varsHtml ? `<div class="thw-wb-prompt-vars">可用占位符：${varsHtml}</div>` : ''}
        <textarea class="thw-textarea thw-red-prompt-text" rows="12">${esc(getPromptText(_promptEditId))}</textarea>
        ${promptWbBindHtml(_promptEditId)}
        ${aiPromptEditorHtml(_promptEditId)}
        <div class="thw-wb-form-actions">
          <button class="thw-btn" data-red-prompt-reset="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-rotate-left')} 恢复默认</button>
          <button class="thw-btn-primary" data-red-prompt-save="${escAttr(_promptEditId)}" type="button">${iconHtml('fa-check')} 保存</button>
        </div>
      </div></div>
    </div>
  </div>`;
}

// __RED_RENDER__

function render(): void {
  const root = rootEl();
  if (!root) return;
  syncWorldAppView('red', { view: _view, sheet: _sheet?.kind });
  let content: string;
  if (_view.name === 'settings') content = settingsHtml();
  else if (_view.name === 'blogger') content = bloggerHtml(_view.author);
  else if (_view.name === 'me') content = meHtml();
  else if (_view.name === 'follow') content = followHtml();
  else if (_view.name === 'collect') content = collectHtml();
  else if (_view.name === 'activity') content = activityHtml();
  else content = feedHtml(_view.cat);
  const showInspector = _view.name !== 'settings';
  // 详情态（笔记/博主）让详情列占主宽、中列收窄
  const hasDetail = showInspector && (_inspector.kind === 'note' || _inspector.kind === 'blogger') ? ' thw-red-hasdetail' : '';
  root.innerHTML = `<div class="thw-app thw-red-app2${hasDetail}">
    <div class="thw-body">${sidebarHtml()}${content}${showInspector ? inspectorHtml() : ''}</div>
    ${sheetHtml()}${promptSheetHtml()}
  </div>`;
  if (_view.name === 'settings' && _setCat === 'context' && isWorldbookAvailable()) {
    const host = root.querySelector('[data-red-wbpick-host]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => getRedSettings().worldbookEntryKeys || [], (keys) => updateRedSettings({ worldbookEntryKeys: keys }));
  }
  // 分类管理里各分类绑世界书复选器
  if (_view.name === 'settings' && _setCat === 'cats') {
    const scope = (root.querySelector('.thw-set2-detail') || root.querySelector('.thw-red-set-detail')) as HTMLElement | null;
    if (scope) bindCatWbHost(scope);
  }
  if (_promptEditId) {
    const sheet = root.querySelector('[data-red-prompt-close]')?.closest('.thw-wb-sheet-mask') as HTMLElement | null;
    if (sheet) bindPromptWbHost(sheet);
  }
}
function go(v: ViewState): void { _view = v; _sheet = null; render(); }
function openSheet(s: SheetState): void { _sheet = s; render(); }
function closeSheet(): void { _sheet = null; render(); }
function inspect(i: InspectorState): void { _inspector = i; render(); }

// ==================== AI 生成 ====================
async function genFeed(query = '', opts: { cat?: string; mode?: 'incremental' | 'overwrite' } = {}): Promise<boolean> {
  if (_busy) return false;
  if (!isFeatureOn('red', 'feed')) { thToast('「笔记流」生成已在 API 设置中关闭', 'warn'); return false; }
  const cat = opts.cat ?? (_view.name === 'feed' ? _view.cat : 'rec');
  const { rule, catName } = catRuleFor(cat);
  _busy = true; _feedBusy = true; render();
  try {
    const count = planCount('red', 'feedCount');
    const s = getRedSettings();
    // 该分类绑定的世界书条目（如风格指南）→ 拼进分类铁律一并喂给生成
    let catWb = '';
    if (catName) { try { catWb = await buildCatWbContext('red', catName); } catch (e) { void e; } }
    const ruleFull = rule + (catWb ? `\n【「${catName}」绑定的设定来源（务必据此发挥）】\n${catWb}` : '');
    const dir = [
      query.trim() ? `玩家在搜索「${query.trim()}」，生成的笔记要尽量贴合这个搜索词。` : (catName ? `玩家正在「${catName}」分类里刷新。` : '发现页推荐，自由发挥、分类多样。'),
      s.noteTypePref.trim() && !catName ? `玩家偏好「${s.noteTypePref.trim()}」类型，可适当多给这类，但仍保留多样性。` : '',
      s.filterStyle.trim() ? `整体调性偏「${s.filterStyle.trim()}」滤镜风格。` : '',
    ].filter(Boolean).join(' ');
    const system = getPromptText('red.feed')
      .replace('{{cast}}', castBlock())
      .replace('{{worldBlock}}', worldInfoBlock() + (dir ? '\n【本屏偏好】' + dir : ''))
      .replace(/\{\{channel\}\}/g, '发现')
      .replace('{{catRule}}', ruleFull)
      .replace('{{eco}}', ecoDirective())
      .replace('{{tier}}', tierDirective())
      .replace(/\{\{count\}\}/g, String(count));
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成笔记列表。', shouldStream: false, promptId: 'red.feed', qualityBlocks: QUALITY_PROSE });
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      const pairs = arr
        .filter((x: any) => x && typeof x === 'object' && !Array.isArray(x))
        .map((x: any) => ({ note: mapNote(x, catName), rawComments: Array.isArray(x.comments) ? x.comments : [] }))
        .filter(p => p.note.title?.trim() && p.note.body?.trim());
      if (!pairs.length) { thToast('没有生成有效笔记', 'warn'); return false; }
      // 先完成解析与映射，再覆盖同一分类的推荐笔记。
      if (opts.mode === 'overwrite') clearRecommendNotes(query.trim() ? '' : (catName || undefined));
      const added = addNotes(pairs.map(p => p.note), 'recommend');
      added.forEach((created, idx) => {
        const rawC = pairs[idx]?.rawComments;
        if (Array.isArray(rawC)) {
          rawC.slice(0, 3).forEach((cm: any) => {
            const cc = String(cm?.content || '').trim();
            if (cc) addComment(created.id, { author: String(cm?.author || '薯友').trim(), content: cc, likes: Number(cm?.likes) || 0 });
          });
        }
      });
      // 兑现 coverOn：若文生图后端就绪，异步为前 3 篇带 coverDesc 的新笔记生成封面图
      if (getRedSettings().coverOn && isImageBackendReady()) {
        void (async () => {
          for (const created of added.filter(x => !x.img && (x.coverDesc || x.imgTag || x.title)).slice(0, 3)) {
            const res = await tryGenImage(created.coverDesc || created.imgTag || created.title);
            if (res?.url) { setNoteCover(created.id, res.url); render(); }
          }
        })();
      }
      thToast(`${opts.mode === 'overwrite' ? '覆盖刷出' : '刷出'} ${added.length} 篇笔记`, 'success');
      return added.length > 0;
    }
    thToast('生成结果解析失败', 'error');
    return false;
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return false; console.error('[red] genFeed', e); thToast('生成失败，请检查 API 设置', 'error'); return false; }
  finally { _busy = false; _feedBusy = false; render(); }
}
// AI 笔记对象 → store 入参（统一净化）。
function mapNote(x: any, lockCat?: string): Partial<RedNote> {
  const at: RedAuthorType = (x.authorType === 'kol' || x.authorType === 'merchant') ? x.authorType : 'normal';
  const goods = Array.isArray(x.goods) ? x.goods.map((g: any) => ({ name: String(g?.name || '').trim(), price: String(g?.price || '').trim(), point: String(g?.point || '').trim() })).filter((g: any) => g.name) : undefined;
  return {
    author: String(x.author || '路人').trim(), authorType: at,
    title: String(x.title || '').trim(), body: String(x.body || '').trim(),
    category: lockCat || String(x.category || '推荐'),
    topics: Array.isArray(x.topics) ? x.topics.map((t: any) => String(t).replace(/^#/, '')) : [],
    likes: String(x.likes || '0'), collects: String(x.collects || '0'),
    imgCount: typeof x.imgCount === 'number' ? Math.max(0, Math.min(9, x.imgCount)) : 1,
    location: x.location ? String(x.location) : undefined, imgTag: x.imgTag ? String(x.imgTag) : undefined,
    coverDesc: x.coverDesc ? String(x.coverDesc).trim() : undefined,
    isAd: !!x.isAd, sponsor: x.sponsor ? String(x.sponsor) : undefined,
    activityTag: x.activityTag ? String(x.activityTag).replace(/^#/, '') : undefined,
    goods: goods && goods.length ? goods : undefined,
  };
}

async function refreshFeed(query = ''): Promise<void> {
  if (_busy) return;
  const cat = _view.name === 'feed' ? _view.cat : 'rec';
  const { catName } = catRuleFor(cat);
  const scopeLabel = query.trim() ? `搜索「${query.trim()}」` : (catName ? `「${catName}」分类` : '发现页');
  const mode = await thChoose({
    title: '刷新笔记',
    message: `要怎么刷新${scopeLabel}？`,
    options: [
      { value: 'incremental', label: '增量刷新', desc: '保留现有笔记，在前面追加一批新笔记', primary: true },
      { value: 'overwrite', label: '覆盖刷新', desc: query.trim() ? '清掉路人笔记后重出（保留我的/收藏/点赞过的）' : (catName ? `清掉「${catName}」分类的路人笔记后重出（保留我的/收藏/赞过的）` : '清掉发现页路人笔记后重出（保留我的/收藏/赞过的）') },
    ],
  });
  if (!mode) return;
  void genFeed(query, { cat, mode: mode as 'incremental' | 'overwrite' });
}

async function genComments(id: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('red', 'comments')) { thToast('「评论区」生成已在 API 设置中关闭', 'warn'); return; }
  const n = getNote(id);
  if (!n) return;
  _busy = true; render();
  try {
    const count = planCount('red', 'commentCount');
    const noteBlock = `${n.author}（${TIER_LABEL[n.authorType]}${n.isAd ? '·赞助笔记' : ''}${n.isHelp ? '·避雷求助' : ''}）：《${n.title}》\n${n.body}`;
    const system = getPromptText('red.comments')
      .replace('{{note}}', noteBlock)
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(count));
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成评论。', shouldStream: false, promptId: 'red.comments' });
    const arr = parseLooseJson(out);
    if (!Array.isArray(arr)) throw Error('评论生成结果不是数组');
    setComments(id, arr.map((c: any) => ({ author: String(c.author || '路人').trim(), content: String(c.content || '').trim(), likes: Number(c.likes) || 0, replyTo: c.replyTo ? String(c.replyTo) : undefined })));
    if (getRedSettings().syncEnabled && isFeatureOn('red', 'syncWb')) {
      const fresh = getNote(id);
      if (fresh) void runMemorySync({ appId: 'red', appName: '小红书', memType: '笔记', memKey: 'red:note:' + id, title: fresh.title, content: `【小红书】${fresh.author}《${fresh.title}》\n${fresh.body}` });
    }
    thToast('已生成评论', 'success');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[red] genComments', e); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// __RED_GEN2__

// 指定角色开号发笔记
async function genPersona(contactId: string, topic: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('red', 'persona')) { thToast('「角色开号」已在 API 设置中关闭', 'warn'); return; }
  const c = getContacts().find(x => x.id === contactId);
  if (!c) { thToast('请选择一个角色', 'warn'); return; }
  _busy = true; render();
  try {
    const system = getPromptText('red.persona')
      .replace(/\{\{name\}\}/g, c.name)
      .replace('{{persona}}', c.persona || '（无详细设定，按昵称合理发挥。）')
      .replace('{{topic}}', topic.trim() || '（自由发挥，发一篇符合 TA 身份的笔记。）')
      .replace('{{worldBlock}}', worldInfoBlock())
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成这个角色的笔记。', shouldStream: false, promptId: 'red.persona', qualityBlocks: QUALITY_PROSE });
    const obj = parseLooseJson(out);
    if (obj && obj.title) {
      const at: RedAuthorType = (obj.authorType === 'kol' || obj.authorType === 'merchant') ? obj.authorType : 'normal';
      addNotes([{ ...mapNote({ ...obj, author: c.name, authorType: at }), authorRef: 'contact:' + c.id }], 'recommend');
      const identity = [c.name, c.gender, (c.persona || '').split(/[。\n]/)[0]].filter(Boolean).join(' · ').slice(0, 80);
      upsertBlogger(c.name, {
        ref: 'contact:' + c.id, identity, type: at,
        verified: obj.verified ? String(obj.verified) : undefined,
        avatar: c.avatar || undefined, bio: (c.persona || '').slice(0, 60) || undefined,
        fansNum: at === 'kol' ? 50000 + Math.floor(Math.random() * 200000) : at === 'merchant' ? 8000 + Math.floor(Math.random() * 40000) : Math.floor(Math.random() * 5000),
      });
      thToast(`「${c.name}」开号并发布了笔记`, 'success');
      go({ name: 'feed', cat: 'rec' });
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[red] genPersona', e); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 催更——博主下场回应 + 粉丝催更评论，落到该博主最近一篇笔记的评论区。
async function genUrge(author: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('red', 'urge')) { thToast('「催更」已在 API 设置中关闭', 'warn'); return; }
  const name = (author || '').trim();
  if (!name) return;
  const notes = getNotesByAuthor(name);
  const target = notes[0];
  if (!target) { thToast('这位博主还没有笔记可催', 'warn'); return; }
  _busy = true; render();
  try {
    const cc = planCount('red', 'urgeCount');
    const b = getBlogger(name);
    const persona = b?.identity ? `（真实身份：${b.identity}）${b.bio || ''}` : (b?.bio || '（这个博主的底细不明，按 TA 的笔记风格合理发挥。）');
    const system = getPromptText('red.urge')
      .replace(/\{\{author\}\}/g, name)
      .replace('{{persona}}', persona)
      .replace('{{lastNote}}', `《${target.title}》`)
      .replace('{{relation}}', relationTo(name))
      .replace('{{tier}}', TIER_LABEL[b?.type || 'normal'])
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace(/\{\{count\}\}/g, String(cc))
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成催更回应。', shouldStream: false, promptId: 'red.urge' });
    const obj = parseLooseJson(out);
    const newCmts: { author: string; content: string; likes?: number; replyTo?: string }[] = [];
    const reply = String(obj?.authorReply || '').trim();
    if (reply) newCmts.push({ author: name, content: '【博主】' + reply, likes: Math.floor(Math.random() * 6000) + 666 });
    if (Array.isArray(obj?.comments)) for (const c of obj.comments) { const content = String(c?.content || '').trim(); if (content) newCmts.push({ author: String(c?.author || '路人').trim(), content, likes: Number(c?.likes) || 0, replyTo: c?.replyTo ? String(c.replyTo) : undefined }); }
    if (newCmts.length) {
      appendComments(target.id, newCmts);
      inspect({ kind: 'note', noteId: target.id });
      thToast(reply ? `${name} 下场回应了！` : '催更评论来了', 'success');
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[red] genUrge', e); thToast('催更失败，请检查 API 设置', 'error'); }
  finally { _busy = false; render(); }
}

// 内容回响——我发笔记/评论后，评论区围观 + 涨粉掉粉 + 达阈值触发商单。
async function genEcho(id: string, mine: string): Promise<void> {
  if (_busy) { thToast('正在生成，请稍候', 'warn'); return; }
  if (!isFeatureOn('red', 'echo')) return;
  const n = getNote(id);
  if (!n || !mine.trim()) return;
  _busy = true; render();
  try {
    const cc = planCount('red', 'echoCount');
    const pf = getProfile();
    const system = getPromptText('red.echo')
      .replace('{{title}}', n.title)
      .replace('{{mine}}', mine.trim())
      .replace('{{fans}}', fansLabel(pf.fansNum))
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace('{{eco}}', ecoDirective())
      .replace(/\{\{count\}\}/g, String(cc));
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成对我内容的围观反应。', shouldStream: false, promptId: 'red.echo' });
    const obj = parseLooseJson(out);
    if (!obj || typeof obj !== 'object') {
      thToast('围观反应解析失败，请稍后重试', 'warn');
      return;
    }
    if (Array.isArray(obj?.comments)) appendComments(id, obj.comments.map((c: any) => ({ author: String(c.author || '路人').trim(), content: String(c.content || '').trim(), likes: Number(c.likes) || 0, replyTo: c.replyTo ? String(c.replyTo) : undefined })).filter((c: any) => c.content));
    const delta = Number(obj?.fansDelta);
    if (Number.isFinite(delta) && delta !== 0) {
      const now = addFans(delta);
      thToast(delta > 0 ? `涨粉 +${delta}！现在 ${fansLabel(now)} 粉` : `掉粉 ${delta}…现在 ${fansLabel(now)} 粉`, delta > 0 ? 'success' : 'warn');
      maybeBrandDeal(now);
    } else {
      thToast('评论区热闹起来了', 'success');
    }
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[red] genEcho', e); thToast('生成围观反应失败', 'error'); }
  finally { _busy = false; render(); }
}

// ③达粉丝阈值 → 品牌商单私信邀约（生成后记入日历跟进）。
async function maybeBrandDeal(fans: number, notify = false): Promise<void> {
  if (_brandDealBusy) return;
  const s = getRedSettings();
  if (!s.brandDealOn || !isFeatureOn('red', 'brandDeal')) { if (notify) thToast('商单邀约已关闭，可在小红书设置中开启', 'warn'); return; }
  if (fans < s.brandDealThreshold) { if (notify) thToast(`达到 ${fansLabel(s.brandDealThreshold)} 粉丝后可收到商单邀约`, 'info'); return; }
  // 节流：每次涨粉跨过阈值的整数倍才触发一次（避免每条都弹）
  const tier = Math.floor(fans / Math.max(1, s.brandDealThreshold));
  const taken = getProfile().brandDealsTaken.length;
  if (tier <= taken) { if (notify) thToast('当前商单已检查，继续涨粉可解锁新的邀约', 'info'); return; }
  _brandDealBusy = true; render();
  try {
    const bridge = (window as any).__th_world_wechat__ || (getRoot() as any).__th_world_wechat__;
    if (typeof bridge?.pushExternalContact !== 'function') throw new Error('微信 app 未就绪，暂时无法接收商务私信');
    const niche = (() => {
      const cats = getMyNotes().map(n => n.category);
      const top = [...new Set(cats)].slice(0, 3).join('/');
      return top || '生活方式';
    })();
    const system = getPromptText('red.brandDeal')
      .replace(/\{\{fans\}\}/g, fansLabel(fans))
      .replace('{{niche}}', niche)
      .replace('{{worldBlock}}', worldInfoBlock());
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成一条品牌商单私信邀约。', shouldStream: false, promptId: 'red.brandDeal' });
    const obj = parseLooseJson(out);
    if (!obj || typeof obj.brand !== 'string' || !obj.brand.trim()) throw new Error('商单缺少有效品牌名称');
    const brand = String(obj.brand).trim();
    if (getProfile().brandDealsTaken.includes(brand)) { if (notify) thToast(`已收到「${brand}」的邀约，没有重复添加`, 'info'); return; }
    const agentName = String(obj.agentName || (brand + '商务')).trim();
    const greeting = typeof obj.greeting === 'string' ? obj.greeting.trim() : '';
    if (!greeting) throw new Error('商单缺少邀约正文，请重试');
    const delivered = bridge.pushExternalContact({
      sourceRef: 'red:brand:' + encodeURIComponent(brand),
      name: agentName,
      persona: typeof obj.persona === 'string' ? obj.persona.trim() : '',
      greeting,
      affinity: 50,
    });
    if (!delivered) throw new Error('商务私信未送达微信，请重试');
    markBrandDealTaken(brand);
    pushDealToCalendar(brand);
    thToast(`收到「${agentName}」的商单邀约，去微信查看正文；已记入日历`, 'success');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[red] maybeBrandDeal', e); thToast(e instanceof Error ? e.message : '商单邀约失败，请重试', 'error'); }
  finally { _brandDealBusy = false; render(); }
}
// 把商单洽谈推一个约局提醒进日历（约局提醒聚合）。
function pushDealToCalendar(brand: string): void {
  try {
    const api = (window as any).__th_world_cal__;
    if (!api || typeof api.calPushEvent !== 'function') return;
    let dk = '';
    try {
      const bridge = (window as any).__thStatusBarData || (getRoot() as any).__thStatusBarData;
      const w = bridge?.getCurrentData?.()?.['世界信息'] || {};
      const mm = String(w?.['日期'] || '').match(/(\d{3,4})\D+(\d{1,2})\D+(\d{1,2})/);
      if (mm) { const d = new Date(Number(mm[1]), Number(mm[2]) - 1, Number(mm[3]) + 2); dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    } catch (e) { void e; }
    if (!dk) { const d = new Date(); d.setDate(d.getDate() + 2); dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    api.calPushEvent({ dateKey: dk, title: `与「${brand}」洽谈商单`, type: 'tryst', sourceApp: 'red', sourceLabel: '小红书·商单', note: '小红书涨粉后收到的品牌合作邀约，记得跟进。' });
  } catch (e) { void e; }
}

// ③薯条投流复盘
async function genTouliu(id: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('red', 'touliu')) { thToast('「薯条投流」已在 API 设置中关闭', 'warn'); return; }
  const n = getNote(id);
  if (!n) return;
  const amount = await thChoose({
    title: '投薯条推流', message: `给《${n.title}》投多少薯条？将从世界总钱包扣款。`,
    options: [
      { value: '薯条x1（轻推）', label: '薯条 ×1（¥30）', desc: '小试水，曝光有限' },
      { value: '薯条x3（标准）', label: '薯条 ×3（¥100）', desc: '标准投放', primary: true },
      { value: '薯条x10（猛冲）', label: '薯条 ×10（¥300）', desc: '重金猛冲，赌一个爆款' },
    ],
  });
  if (!amount) return;
  const cost = amount.includes('x10') ? 300 : amount.includes('x3') ? 100 : 30;
  const debit = adjustWorldBalance(-cost, { app: 'red', label: `投薯条推广《${n.title}》`, kind: 'spend' });
  if (!debit.ok) { thToast(debit.reason || `世界总钱包余额不足（需 ¥${cost}）`, 'warn'); return; }
  _busy = true; render();
  try {
    const system = getPromptText('red.touliu')
      .replace('{{title}}', n.title).replace('{{amount}}', amount)
      .replace('{{worldBlock}}', worldInfoBlock())
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成投流复盘数据。', shouldStream: false, promptId: 'red.touliu' });
    const obj = parseLooseJson(out);
    if (obj && obj.impressions) {
      const nf = Number(obj.newFans) || 0;
      if (nf) { const now = addFans(nf); maybeBrandDeal(now); }
      // 把曝光带来的新增赞累加到笔记原总量级（原先直接覆盖会把总赞冲掉）
      if (obj.newLikes) addNoteLikes(id, obj.newLikes);
      await thConfirm({
        title: '薯条投放复盘 📊',
        message: `《${n.title}》（${amount}）\n\n曝光：${obj.impressions}\n点击：${obj.clicks || '—'}\n新增赞：${obj.newLikes || '—'}\n新增粉丝：${nf}\n\n${obj.verdict || ''}`,
        confirmText: '知道了', cancelText: '关闭',
      });
      render();
    } else {
      adjustWorldBalance(cost, { app: 'red', label: `薯条投流失败退款《${n.title}》`, kind: 'income' });
      thToast('生成结果解析失败，已自动退回投流费用', 'error');
    }
  } catch (e) {
    adjustWorldBalance(cost, { app: 'red', label: `薯条投流异常退款《${n.title}》`, kind: 'income' });
    if (e instanceof Error && e.name === 'StaleWorldRequestError') return;
    console.error('[red] genTouliu', e);
    thToast('投流失败，已退回费用，请检查 API 设置', 'error');
  }
  finally { _busy = false; render(); }
}

// ④平台活动征集投稿
async function genActivity(actId: string): Promise<void> {
  if (_busy) return;
  if (!isFeatureOn('red', 'activity')) { thToast('「话题挑战」已在 API 设置中关闭', 'warn'); return; }
  const a = getActivities().find(x => x.id === actId);
  if (!a) return;
  _busy = true; _feedBusy = true; render();
  try {
    const count = planCount('red', 'activityCount');
    const system = getPromptText('red.activity')
      .replace(/\{\{topic\}\}/g, a.topic).replace('{{desc}}', a.desc)
      .replace('{{cast}}', castBlock())
      .replace('{{worldBlock}}', worldInfoBlock())
      .replace(/\{\{count\}\}/g, String(count))
      + '\n\n' + ecoDirective();
    await maybeInjectWb();
    const out = await chatGenerate({ system, jailbreak: redJailbreak(), user: '请生成参与活动的投稿。', shouldStream: false, promptId: 'red.activity' });
    const arr = parseLooseJson(out);
    if (Array.isArray(arr) && arr.length) {
      addNotes(arr.map((x: any) => ({ ...mapNote(x), activityTag: a.topic })), 'recommend');
      thToast(`${arr.length} 篇笔记参与了 #${a.topic}`, 'success');
    } else thToast('生成结果解析失败', 'error');
  } catch (e) { if (e instanceof Error && e.name === 'StaleWorldRequestError') return; console.error('[red] genActivity', e); thToast('生成失败，请检查 API 设置', 'error'); }
  finally { _busy = false; _feedBusy = false; render(); }
}

// __RED_EVENTS__

function bindRoot(): void {
  const root = rootEl();
  if (!root || (root as any)._redBound) return;
  (root as any)._redBound = true;

  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if ((_sheet || _promptEditId) && onSheetClick(t, ev)) return;

    // 设置内联面板：世界书同步 / API 利用
    if (t.closest('[data-wbsync-app]')) { if (bindWbSyncPanel(ev as Event)) return; }
    if (t.closest('[data-apiplan-app]')) { const reset = t.closest('[data-apiplan-reset]'); if (bindApiPlanPanel(ev as Event)) { if (reset) render(); return; } }
    if (t.closest('[data-inj-app]')) { if (bindInjectPlanPanel(ev as Event)) return; }
    if (t.closest('[data-amem-app]')) { if (bindAppMemPanel(ev as Event)) return; }

    // 分类提示词的 AI 重写（写回本分类 textarea 并落库）
    const catWrap = t.closest('[data-catwrap]') as HTMLElement | null;
    if (catWrap) {
      const ta = catWrap.querySelector('.thw-red-catprompt') as HTMLTextAreaElement | null;
      if (ta && bindAiPromptEditor(ev as Event, () => ta.value, (text) => { ta.value = text; const nm = ta.getAttribute('data-cat-name') || ''; if (nm) { const cps = { ...(getRedSettings().catPrompts || {}) }; if (text.trim()) cps[nm] = text; else delete cps[nm]; updateRedSettings({ catPrompts: cps }); } })) return;
    }

    // 左导航
    const goBtn = t.closest('[data-red-go]') as HTMLElement | null;
    if (goBtn) {
      const n = goBtn.getAttribute('data-red-go') || 'feed';
      if (n === 'feed') go({ name: 'feed', cat: 'rec' });
      else go({ name: n } as ViewState);
      return;
    }
    if (t.closest('[data-red-back]')) { go({ name: 'feed', cat: (_view.name === 'feed' ? _view.cat : 'rec') }); return; }
    // 设置分类（统一骨架导航）
    if (scaffoldHandleNav(t, {
      attrPrefix: 'red', root: rootEl(),
      getActive: () => _setCat, setActive: (id) => { _setCat = id; },
      renderDetail: () => settingsDetailHtml(),
      rebind: (detail) => {
        if (_setCat === 'context' && isWorldbookAvailable()) {
          const host = detail.querySelector('[data-red-wbpick-host]') as HTMLElement | null;
          if (host) bindWbPicker(host, () => getRedSettings().worldbookEntryKeys || [], (keys) => updateRedSettings({ worldbookEntryKeys: keys }));
        }
        if (_setCat === 'cats') bindCatWbHost(detail);
      },
    })) return;
    // 分类切换
    const cat = t.closest('[data-red-cat]') as HTMLElement | null;
    if (cat) { go({ name: 'feed', cat: cat.getAttribute('data-red-cat') || 'rec' }); return; }

    // 顶栏动作
    if (t.closest('[data-red-refresh]')) { void refreshFeed(_searchQ); return; }
    if (t.closest('[data-red-search-clear]')) { _searchQ = ''; render(); return; }
    if (t.closest('[data-red-publish]')) { openSheet({ kind: 'publish' }); return; }
    if (t.closest('[data-red-persona]')) { openSheet({ kind: 'persona' }); return; }
    if (t.closest('[data-red-profile-edit]')) { openSheet({ kind: 'profileEdit' }); return; }
    if (t.closest('[data-red-check-deal]')) { if (!_busy) void maybeBrandDeal(getProfile().fansNum, true); return; }

    // 图片选择
    const pick = t.closest('[data-red-pick-cover],[data-red-pick-avatar],[data-red-pick-banner]') as HTMLElement | null;
    if (pick) {
      const cls = pick.matches('[data-red-pick-cover]') ? 'thw-red-pub-cover' : pick.matches('[data-red-pick-avatar]') ? 'thw-red-pe-avatar' : 'thw-red-pe-banner';
      void (async () => { const url = await pickImageFile(); if (url) { const inp = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null; if (inp) inp.value = url; thToast('图片已选好，记得保存', 'success'); } })();
      return;
    }

    // 删除笔记
    const del = t.closest('[data-red-del]') as HTMLElement | null;
    if (del) {
      ev.stopPropagation();
      const id = del.getAttribute('data-red-del') || '';
      void thConfirm({ title: '删除笔记', message: '删除这篇笔记？', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteNote(id); if (_inspector.kind === 'note' && _inspector.noteId === id) _inspector = { kind: 'topic' }; render(); } });
      return;
    }
    // 子按钮优先于父卡片：催更 / 注入 / 关注取关 → 博主名片/主页 → 打开笔记
    const urge = t.closest('[data-red-urge]') as HTMLElement | null;
    if (urge) { ev.stopPropagation(); void genUrge(urge.getAttribute('data-red-urge') || ''); return; }
    // 把这条笔记加入注入暂存夹
    const inject = t.closest('[data-red-inject]') as HTMLElement | null;
    if (inject) {
      ev.stopPropagation();
      const n = getNote(inject.getAttribute('data-red-inject') || '');
      if (n) {
        const top = (n.comments || []).slice(0, 3).map(c => `${c.author}：${c.content}`).join('\n');
        addToStash('red', `小红书·${n.title}`, `${n.author}：${n.title}\n${n.body || ''}${top ? '\n热评：\n' + top : ''}`);
        thToast(backfeedToastText(n.title), 'success');
      }
      return;
    }
    // 关注/取关（在博主卡片前拦截，防止「我关注的博主」× 按钮被父卡片吞掉）
    const follow = t.closest('[data-red-follow]') as HTMLElement | null;
    if (follow) {
      ev.stopPropagation();
      const name = follow.getAttribute('data-red-follow') || '';
      const now = toggleFollow(name);
      thToast(now ? `已关注 @${name}` : `已取关 @${name}`, 'success');
      render();
      return;
    }
    // 博主名片/主页（在打开笔记前拦截，防止卡片作者名被父卡片吞掉）
    const blogger = t.closest('[data-red-blogger]') as HTMLElement | null;
    if (blogger) {
      ev.stopPropagation();
      const name = blogger.getAttribute('data-red-blogger') || '';
      if (blogger.classList.contains('thw-red-folcard') || blogger.classList.contains('thw-btn') || blogger.classList.contains('thw-btn-mini')) go({ name: 'blogger', author: name });
      else inspect({ kind: 'blogger', author: name });
      return;
    }
    // 打开笔记 → inspector 详情
    const open = t.closest('[data-red-open]') as HTMLElement | null;
    if (open) {
      const id = open.getAttribute('data-red-open') || '';
      inspect({ kind: 'note', noteId: id });
      // 不再点开笔记就自动烧 API；笔记流已可附带初始评论，需要更多请点「生成评论」。
      return;
    }
    // 话题（热榜点选 → 当作搜索词）
    const topic = t.closest('[data-red-topic]') as HTMLElement | null;
    if (topic) { _searchQ = topic.getAttribute('data-red-topic') || ''; go({ name: 'feed', cat: 'rec' }); return; }
    // 点赞/收藏
    const like = t.closest('[data-red-like]') as HTMLElement | null;
    if (like) { toggleLike(like.getAttribute('data-red-like') || ''); render(); return; }
    const col = t.closest('[data-red-collect]') as HTMLElement | null;
    if (col) { toggleCollect(col.getAttribute('data-red-collect') || ''); render(); return; }
    // 收藏到灵感板
    const boardAdd = t.closest('[data-red-board-add]') as HTMLElement | null;
    if (boardAdd) { _boardTargetNote = boardAdd.getAttribute('data-red-board-add') || ''; openSheet({ kind: 'board' }); return; }
    const goTb = t.closest('[data-red-go-taobao]') as HTMLElement | null;
    if (goTb) {
      const kw = goTb.getAttribute('data-red-go-taobao') || '';
      const tb = (window as any).__th_world_taobao__;
      if (tb?.openTaobaoSearch) tb.openTaobaoSearch(kw);
      else thToast('淘宝未就绪', 'warn');
      return;
    }
    // 求链接（①种草钩子）
    const askLink = t.closest('[data-red-ask-link]') as HTMLElement | null;
    if (askLink) {
      const id = askLink.getAttribute('data-red-ask-link') || '';
      addComment(id, { author: getProfile().nickname || '我', content: '求链接！这个在哪买呀🙋‍♀️', likes: 0 });
      render(); void genEcho(id, '（评论）求链接！这个在哪买呀');
      return;
    }
    // 投薯条 / 生成评论
    const touliu = t.closest('[data-red-touliu]') as HTMLElement | null;
    if (touliu) { void genTouliu(touliu.getAttribute('data-red-touliu') || ''); return; }
    const gen = t.closest('[data-red-gen]') as HTMLElement | null;
    if (gen) { void genComments(gen.getAttribute('data-red-gen') || ''); return; }
    // 评论赞/回/删
    const cmtLike = t.closest('[data-red-cmt-like]') as HTMLElement | null;
    if (cmtLike) {
      const [nid, cid] = (cmtLike.getAttribute('data-red-cmt-like') || '').split('|');
      if (nid && cid) { toggleCommentLike(nid, cid); render(); }
      return;
    }
    const cmtReply = t.closest('[data-red-cmt-reply]') as HTMLElement | null;
    if (cmtReply) {
      const [nid, author] = (cmtReply.getAttribute('data-red-cmt-reply') || '').split('|');
      if (nid) {
        void thPrompt({ title: `回复 @${author || '薯友'}`, placeholder: '输入回复内容…' }).then(txt => {
          if (txt && txt.trim()) { addComment(nid, { author: getProfile().nickname || '我', content: txt.trim(), replyTo: author }); render(); void genEcho(nid, `回复@${author}：${txt.trim()}`); }
        });
      }
      return;
    }
    const cmtDel = t.closest('[data-red-cmt-del]') as HTMLElement | null;
    if (cmtDel) {
      const [nid, cid] = (cmtDel.getAttribute('data-red-cmt-del') || '').split('|');
      if (nid && cid) { deleteComment(nid, cid); render(); }
      return;
    }
    // 发评论
    const sendCmt = t.closest('[data-red-send-cmt]') as HTMLElement | null;
    if (sendCmt) {
      const id = sendCmt.getAttribute('data-red-send-cmt') || '';
      const inp = rootEl()?.querySelector('.thw-red-cmt-in') as HTMLInputElement | null;
      const txt = (inp?.value || '').trim();
      if (!txt) return;
      addComment(id, { author: getProfile().nickname || '我', content: txt });
      if (inp) inp.value = '';
      render();
      void genEcho(id, txt);
      return;
    }

    // inspector 切回热榜
    if (t.closest('[data-red-insp-topic]')) { inspect({ kind: 'topic' }); return; }

    // 灵感板
    if (t.closest('[data-red-board-new]')) {
      void thPrompt({ title: '新建灵感板', placeholder: '如：想买清单 / 穿搭灵感' }).then(name => { if (name && name.trim()) { addBoard(name.trim()); render(); thToast('已建灵感板', 'success'); } });
      return;
    }
    const boardDel = t.closest('[data-red-board-del]') as HTMLElement | null;
    if (boardDel) { deleteBoard(boardDel.getAttribute('data-red-board-del') || ''); render(); return; }

    // 活动
    if (t.closest('[data-red-act-new]')) { openSheet({ kind: 'activityNew' }); return; }
    const actGen = t.closest('[data-red-act-gen]') as HTMLElement | null;
    if (actGen) { void genActivity(actGen.getAttribute('data-red-act-gen') || ''); return; }
    const actJoin = t.closest('[data-red-act-join]') as HTMLElement | null;
    if (actJoin) {
      const a = getActivities().find(x => x.id === (actJoin.getAttribute('data-red-act-join') || ''));
      if (a) { _pendingActivityTag = a.topic; openSheet({ kind: 'publish' }); }
      return;
    }
    const actDel = t.closest('[data-red-act-del]') as HTMLElement | null;
    if (actDel) { void thConfirm({ title: '删除活动', message: '删除这个话题挑战？参与笔记不受影响。', danger: true, confirmText: '删除' }).then(ok => { if (ok) { deleteActivity(actDel.getAttribute('data-red-act-del') || ''); render(); } }); return; }

    // 提示词条目 → 编辑浮层
    const plEdit = t.closest('[data-red-pl-edit]') as HTMLElement | null;
    if (plEdit) { _promptEditId = plEdit.getAttribute('data-red-pl-edit') || ''; render(); return; }

    // 记忆 / 同步楼层 / 清空
    if (t.closest('[data-red-set-memory]')) {
      if (!getRedSettings().memoryEnabled) { thToast('会话记忆已在设置中关闭', 'warn'); return; }
      try { openSessionMemory('red'); } catch (e) { void e; } return;
    }
    if (t.closest('[data-red-sync-floor]')) {
      const cur = getTavernFloorCount();
      updateRedSettings({ lastFloor: cur }); render(); thToast(`已把记录楼层修正为 ${cur}`, 'success'); return;
    }
    if (t.closest('[data-red-clear]')) {
      void thConfirm({ title: '清空小红书数据', message: '删除全部笔记与收藏？保留资料与灵感板/活动结构。不可恢复。', danger: true, confirmText: '清空' }).then(ok => {
        if (ok) { clearAll(); go({ name: 'feed', cat: 'rec' }); thToast('已清空', 'success'); }
      });
      return;
    }
    // 添加自定义分类
    if (t.closest('[data-red-catadd]')) {
      const inp = rootEl()?.querySelector('.thw-red-catadd-name') as HTMLInputElement | null;
      const name = (inp?.value || '').trim();
      if (!name) { thToast('先填分类名', 'warn'); return; }
      const cur = getRedSettings().customCats || [];
      if ([...RED_CATEGORIES, ...cur].some(c => c.name === name)) { thToast('已有同名分类', 'warn'); return; }
      const id = 'rc_' + Date.now().toString(36);
      const cps = { ...(getRedSettings().catPrompts || {}) };
      if (!cps[name] || !cps[name].trim()) {
        cps[name] = `【${name}区】这一屏只出「${name}」分类的小红书笔记。内容母题、创作者画像、标题套路、招牌元素都紧扣「${name}」这个主题展开：标题带 emoji 钩子与关键词、正文亲切碎碎念可分点带 emoji、结尾甩 #话题；配齐拟真点赞/收藏数据与图集张数；素人真情分享/达人测评教程/商家上新带货按生态分层错开。若本分类绑定了设定资料，务必据其设定发挥。`;
      }
      updateRedSettings({ customCats: [...cur, { id, name, icon: 'fa-hashtag' }], catPrompts: cps });
      render(); thToast(`已添加分类「${name}」`, 'success'); return;
    }
    const catDel = t.closest('[data-cat-del]') as HTMLElement | null;
    if (catDel) {
      const id = catDel.getAttribute('data-cat-del') || '';
      const cur = getRedSettings().customCats || [];
      const gone = cur.find(c => c.id === id);
      updateRedSettings({ customCats: cur.filter(c => c.id !== id) });
      if (gone) { const cps = { ...(getRedSettings().catPrompts || {}) }; delete cps[gone.name]; updateRedSettings({ catPrompts: cps }); }
      render(); thToast('已删除分类', 'success'); return;
    }
  });

  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    const ke = ev as KeyboardEvent;
    if (ke.key !== 'Enter') return;
    if (t && t.classList.contains('thw-red-search-q')) {
      _searchQ = (t as HTMLInputElement).value.trim(); render();
    } else if (t && t.classList.contains('thw-red-cmt-in')) {
      ke.preventDefault();
      rootEl()?.querySelector<HTMLElement>('[data-red-send-cmt]')?.click();
    }
  });

  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLElement;
    if (t && t.classList.contains('thw-red-search-q')) { _searchQ = (t as HTMLInputElement).value.trim(); }
    const ecoCls = ['thw-red-eco-act', 'thw-red-eco-com', 'thw-red-eco-snark', 'thw-red-eco-meme', 'thw-red-eco-erotic', 'thw-red-eco-carnal', 'thw-red-eco-daily'].find(c => t.classList.contains(c));
    if (ecoCls) { const lbl = rootEl()?.querySelector(`[data-eco-for="${ecoCls}"]`); if (lbl) lbl.textContent = ecoValueText(normEco((t as HTMLInputElement).value)); }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t) return;
    if (t.closest('[data-wbsync-app]')) { bindWbSyncPanelChange(ev as Event); }
    if (t.closest('[data-apiplan-app]')) { bindApiPlanPanelChange(ev as Event); }
    if (t.closest('[data-inj-app]')) { bindInjectPlanPanelChange(ev as Event); }
    if (t.classList.contains('thw-red-cfg-floors')) { updateRedSettings({ useFloors: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-red-cfg-floorcount')) { const raw = (t as HTMLInputElement).value.trim(); const n = raw === '' ? 6 : Number(raw); updateRedSettings({ floorCount: Number.isFinite(n) ? Math.max(0, Math.min(30, Math.floor(n))) : 6 }); return; }    if (t.classList.contains('thw-red-cfg-auto-on')) {
      const on = (t as HTMLInputElement).checked;
      if (on) { _redLastAutoInterval = _redLastAutoInterval > 0 ? _redLastAutoInterval : (getRedSettings().autoInterval > 0 ? getRedSettings().autoInterval : 20); updateRedSettings({ autoInterval: _redLastAutoInterval }); }
      else { const cur = getRedSettings().autoInterval; if (cur > 0) _redLastAutoInterval = cur; updateRedSettings({ autoInterval: 0 }); }
      render(); return;
    }
    if (t.classList.contains('thw-red-cfg-auto')) { const v = Math.max(1, Math.min(200, Number((t as HTMLInputElement).value) || 20)); _redLastAutoInterval = v; updateRedSettings({ autoInterval: v }); return; }
    if (t.classList.contains('thw-red-cfg-notetype')) { updateRedSettings({ noteTypePref: (t as HTMLInputElement).value }); return; }
    if (t.classList.contains('thw-red-cfg-filter')) { updateRedSettings({ filterStyle: (t as HTMLInputElement).value }); return; }
    if (t.classList.contains('thw-red-cfg-nearby')) { updateRedSettings({ nearbyPlace: (t as HTMLInputElement).value }); return; }
    if (t.classList.contains('thw-red-cfg-cover')) { updateRedSettings({ coverOn: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-red-cfg-deal')) { updateRedSettings({ brandDealOn: (t as HTMLInputElement).checked }); return; }
    if (t.classList.contains('thw-red-cfg-dealth')) { updateRedSettings({ brandDealThreshold: Math.max(100, Number((t as HTMLInputElement).value) || 5000) }); return; }
    if (t.classList.contains('thw-red-cfg-mem')) { updateRedSettings({ memoryEnabled: (t as HTMLInputElement).checked }); render(); return; }
    if (t.classList.contains('thw-red-cfg-sync')) { updateRedSettings({ syncEnabled: (t as HTMLInputElement).checked }); render(); return; }
    const ecoMap: Record<string, keyof ReturnType<typeof getRedSettings>> = {
      'thw-red-eco-act': 'ecoActivity', 'thw-red-eco-com': 'ecoCommerce', 'thw-red-eco-snark': 'ecoSnark', 'thw-red-eco-meme': 'ecoMeme',
      'thw-red-eco-erotic': 'ecoErotic', 'thw-red-eco-carnal': 'ecoCarnal', 'thw-red-eco-daily': 'ecoDaily',
    };
    for (const cls in ecoMap) {
      if (t.classList.contains(cls)) { updateRedSettings({ [ecoMap[cls]]: normEco((t as HTMLInputElement).value, 0) } as any); return; }
    }
    if (t.classList.contains('thw-red-eco-block')) { updateRedSettings({ blockWords: (t as HTMLInputElement).value.split(/[,，\s]+/).map(x => x.trim()).filter(Boolean) }); return; }
    if (t.classList.contains('thw-red-catprompt')) {
      const name = t.getAttribute('data-cat-name') || '';
      if (name) { const cps = { ...(getRedSettings().catPrompts || {}) }; const val = (t as HTMLTextAreaElement).value.trim(); if (val) cps[name] = val; else delete cps[name]; updateRedSettings({ catPrompts: cps }); }
      return;
    }
  });
}

let _pendingActivityTag = '';   // 「我也参与」活动时带上的话题标

// __RED_SHEETCLICK__

function onSheetClick(t: HTMLElement, e: Event): boolean {
  // 提示词编辑浮层
  if (_promptEditId) {
    if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-red-sheet-body]')) { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-red-prompt-text')) return true; _promptEditId = null; render(); return true; }
    const pClose = t.closest('[data-red-prompt-close]') as HTMLElement | null;
    if (pClose && pClose.tagName === 'BUTTON') { if (!confirmPromptDraftDiscard(rootEl(), _promptEditId || '', '.thw-red-prompt-text')) return true; _promptEditId = null; render(); return true; }
    const _peTa = rootEl()?.querySelector('.thw-red-prompt-text') as HTMLTextAreaElement | null;
    if (_peTa && bindAiPromptEditor(e, () => _peTa.value, (text) => { _peTa.value = text; })) return true;
    const saveBtn = t.closest('[data-red-prompt-save]') as HTMLElement | null;
    if (saveBtn) {
      const txt = (rootEl()?.querySelector('.thw-red-prompt-text') as HTMLTextAreaElement | null)?.value ?? '';
      if (!txt.trim()) { thToast('提示词不能为空；需要默认内容时请点恢复默认', 'warn'); return true; } setPromptOverride(saveBtn.getAttribute('data-red-prompt-save') || '', txt);
      _promptEditId = null; render(); thToast('已保存提示词', 'success'); return true;
    }
    const resetBtn = t.closest('[data-red-prompt-reset]') as HTMLElement | null;
    if (resetBtn) { const id = resetBtn.getAttribute('data-red-prompt-reset') || ''; if (!confirmPromptDraftDiscard(rootEl(), id, '.thw-red-prompt-text')) return true; resetPrompt(id); render(); thToast('已恢复默认', 'success'); return true; }
    if (t.closest('[data-red-sheet-body]')) return true;
    return false;
  }
  if (!_sheet) return false;
  if (t.classList?.contains('thw-wb-sheet-mask') && !t.closest('[data-red-sheet-body]')) { _pendingActivityTag = ''; closeSheet(); return true; }
  const closeBtn = t.closest('[data-red-sheet-close]') as HTMLElement | null;
  if (closeBtn && closeBtn.tagName === 'BUTTON') { _pendingActivityTag = ''; closeSheet(); return true; }

  // 图片选择（浮层内）
  const pick = t.closest('[data-red-pick-cover],[data-red-pick-avatar],[data-red-pick-banner]') as HTMLElement | null;
  if (pick) {
    const cls = pick.matches('[data-red-pick-cover]') ? 'thw-red-pub-cover' : pick.matches('[data-red-pick-avatar]') ? 'thw-red-pe-avatar' : 'thw-red-pe-banner';
    void (async () => { const url = await pickImageFile(); if (url) { const inp = rootEl()?.querySelector('.' + cls) as HTMLInputElement | null; if (inp) inp.value = url; thToast('图片已选好，记得保存', 'success'); } })();
    return true;
  }

  if (_sheet.kind === 'search') {
    if (t.closest('[data-red-search-filter]')) { _searchQ = (rootEl()?.querySelector('.thw-red-search-modal') as HTMLInputElement | null)?.value.trim() || ''; closeSheet(); go({ name: 'feed', cat: 'rec' }); return true; }
    if (t.closest('[data-red-search-go]')) { const q = (rootEl()?.querySelector('.thw-red-search-modal') as HTMLInputElement | null)?.value.trim() || ''; _searchQ = q; closeSheet(); void genFeed(q); return true; }
  }
  if (_sheet.kind === 'publish' && t.closest('[data-red-pub-submit]')) {
    const r = rootEl();
    const title = (r?.querySelector('.thw-red-pub-title') as HTMLInputElement | null)?.value.trim() || '';
    if (!title) { thToast('请填标题', 'warn'); return true; }
    const topicsRaw = (r?.querySelector('.thw-red-pub-topics') as HTMLInputElement | null)?.value.trim() || '';
    const tag = _pendingActivityTag; _pendingActivityTag = '';
    const n = addMyNote({
      title,
      category: (r?.querySelector('.thw-red-pub-cat') as HTMLInputElement | null)?.value.trim() || '推荐',
      body: (r?.querySelector('.thw-red-pub-body') as HTMLTextAreaElement | null)?.value.trim() || '',
      topics: [...topicsRaw.split(/[\s,，]+/).map(x => x.replace(/^#/, '').trim()).filter(Boolean), ...(tag ? [tag] : [])],
      imgCount: (() => { const raw = ((r?.querySelector('.thw-red-pub-imgcount') as HTMLInputElement | null)?.value ?? '').trim(); const n = raw === '' ? 3 : Number(raw); return Number.isFinite(n) ? Math.max(0, Math.min(9, Math.floor(n))) : 3; })(),
      img: (r?.querySelector('.thw-red-pub-cover') as HTMLInputElement | null)?.value.trim() || undefined,
      activityTag: tag || undefined,
    });
    closeSheet();
    inspect({ kind: 'note', noteId: n.id });
    thToast('发布成功！世界正在围观', 'success');
    void genEcho(n.id, n.body || n.title);
    return true;
  }
  if (_sheet.kind === 'persona' && t.closest('[data-red-persona-submit]')) {
    const id = (rootEl()?.querySelector('.thw-red-persona-id') as HTMLSelectElement | null)?.value || '';
    const topic = (rootEl()?.querySelector('.thw-red-persona-topic') as HTMLTextAreaElement | null)?.value || '';
    closeSheet();
    void genPersona(id, topic);
    return true;
  }
  if (_sheet.kind === 'profileEdit' && t.closest('[data-red-pe-save]')) {
    const r = rootEl();
    updateProfile({
      avatar: (r?.querySelector('.thw-red-pe-avatar') as HTMLInputElement | null)?.value.trim() || undefined,
      banner: (r?.querySelector('.thw-red-pe-banner') as HTMLInputElement | null)?.value.trim() || undefined,
      nickname: (r?.querySelector('.thw-red-pe-name') as HTMLInputElement | null)?.value.trim() || '我',
      bio: (r?.querySelector('.thw-red-pe-bio') as HTMLTextAreaElement | null)?.value.trim() || undefined,
      level: (r?.querySelector('.thw-red-pe-level') as HTMLInputElement | null)?.value.trim() || '薯薯生 Lv.1',
      fansNum: Math.max(0, Number((r?.querySelector('.thw-red-pe-fans') as HTMLInputElement | null)?.value) || 0),
    });
    closeSheet(); thToast('资料已保存', 'success');
    return true;
  }
  if (_sheet.kind === 'board') {
    const toggle = t.closest('[data-red-board-toggle]') as HTMLElement | null;
    if (toggle) { if (_boardTargetNote) { toggleNoteInBoard(toggle.getAttribute('data-red-board-toggle') || '', _boardTargetNote); toggleCollectEnsure(_boardTargetNote); } render(); return true; }
    if (t.closest('[data-red-board-create]')) {
      const name = (rootEl()?.querySelector('.thw-red-board-new-name') as HTMLInputElement | null)?.value.trim() || '';
      if (!name) { thToast('先填灵感板名', 'warn'); return true; }
      const b = addBoard(name);
      if (_boardTargetNote) { toggleNoteInBoard(b.id, _boardTargetNote); toggleCollectEnsure(_boardTargetNote); }
      thToast(`已收进「${name}」`, 'success'); render(); return true;
    }
  }
  if (_sheet.kind === 'activityNew' && t.closest('[data-red-act-create]')) {
    const r = rootEl();
    const topic = (r?.querySelector('.thw-red-act-topic') as HTMLInputElement | null)?.value.trim().replace(/^#/, '') || '';
    if (!topic) { thToast('先填活动话题', 'warn'); return true; }
    const desc = (r?.querySelector('.thw-red-act-desc') as HTMLTextAreaElement | null)?.value.trim() || '一起来参与这个话题挑战吧！';
    addActivity(topic, desc);
    closeSheet(); go({ name: 'activity' });
    thToast(`已发起 #${topic}`, 'success');
    return true;
  }
  if (t.closest('[data-red-sheet-body]')) return true;
  return false;
}
// 收进灵感板时确保该笔记也标记为已收藏（语义一致）。
function toggleCollectEnsure(id: string): void {
  const n = getNote(id);
  if (n && !n.collected) toggleCollect(id);
}

// 楼层自动触发
function maybeAutoTrigger(): void {
  if (!shouldAutoTrigger('red')) return;   // 全局急停
  const s = getRedSettings();
  if (!s.autoInterval || s.autoInterval <= 0) return;
  const cur = getTavernFloorCount();
  if (cur - s.lastFloor >= s.autoInterval) { void genFeed().then(ok => { if (ok) updateRedSettings({ lastFloor: cur }); }); }
}

// ==================== 入口 ====================
function openApp(): void {
  openModal2(`${iconHtml('fa-book-open')} 小红书`, phoneShellHtml({ rid: RID, appClass: 'th-red' }), {
    maxWidth: RED_MODAL_MAXW, reset: true, revive: openApp, phone: true,
  });
  startPhoneClock();
  bindRoot();
  render();
  maybeAutoTrigger();
}
export function openRed(): void { _view = { name: 'feed', cat: 'rec' }; _inspector = { kind: 'topic' }; _sheet = null; _promptEditId = null; openApp(); }

registerWorldApp({
  id: 'red', name: '小红书', icon: 'fa-book-open',
  accent: 'linear-gradient(135deg,#ff2442,#ff6b81)', order: 100, open: openRed,
  wbKeys: () => { try { return getRedSettings().worldbookEntryKeys || []; } catch (e) { void e; return []; } },
});

registerAutoAgent({
  id: 'red', name: '小红书', icon: 'fa-book-open', desc: '每 N 楼自动铺一批笔记',
  getInterval: () => { try { return getRedSettings().autoInterval || 0; } catch (e) { void e; return 0; } },
  setInterval: (n) => { updateRedSettings({ autoInterval: n }); },
  getLastFloor: () => { try { return getRedSettings().lastFloor || 0; } catch (e) { void e; return 0; } },
  fireNow: () => { void genFeed(); },
});

try {
  const w = (typeof window !== 'undefined' ? window : globalThis) as any;
  w.__th_world_red__ = { openRed };
} catch (e) { void e; }














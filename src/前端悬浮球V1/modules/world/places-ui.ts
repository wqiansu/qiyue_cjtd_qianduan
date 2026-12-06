// 地点推演：镜头外地方自己过日子，绝不把正文主角搬进来演（见 place-prompts）。
import { esc } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import { thToast, thConfirm, thPrompt } from '../../lib/world/ui-kit';
import { getWorldApiPresetNames as getApiPresetNames } from '../../lib/world/world-api';
import { chatGenerate, readTavernFloors, parseLooseJson } from '../../lib/world/ai-chat';
import { getPromptText } from '../../lib/world/world-prompts';
import { QUALITY_EVOLUTION } from '../../lib/world/prompt-kit';
import { isWorldbookAvailable, buildInjectFromKeys, parseWbEntryKey } from '../../lib/world/worldbook';
import { wbPickerHtml, bindWbPicker } from '../../lib/world/wb-picker';
import { registerInjectPlan } from '../../lib/world/inject-plan';
import { getWStateConfig, getWorldState, getSharedGlobalWbKeys } from '../../lib/world/world-state-store';
import { buildWorldPackToneDirective } from '../../lib/world/world-pack';
import { formatWorldClock } from '../../lib/world/world-clock';
import { addChronicle } from '../../lib/world/evolution-store';
import {
  getPlaces, addPlace, removePlace, editPlace, mergePlacesUpdate, resetPlaces, hasPlaces,
} from '../../lib/world/place-store';
import {
  getLedgerEntries, addLedgerEntry, updateLedgerEntry, resolveLedgerEntry, deleteLedgerEntry,
  getDashedLore, addDashedLore, deleteDashedLore, type LedgerKind,
} from '../../lib/world/world-ledger-store';
import '../../lib/world/place-prompts'; // 注册 wplace.* 提示词
import { registerApiPlan, isFeatureOn } from '../../lib/world/api-plan';
import { renderLedgerCountdownCardHtml } from './evolution-visuals';

registerApiPlan({
  appId: 'wplace', appName: '地点演化',
  features: [{ id: 'advance', name: '推进地点', desc: '推进选中地点在镜头外的最新动静', defaultOn: true, standalone: true }],
  counts: [],
});

let _requestRender: () => void = () => {};
export function placesSetRender(fn: () => void): void { _requestRender = fn; }

let _busy = false;
let _sel: string | null = null;          // 选中的地点名（右栏详情）
let _sheet: 'pick' | 'streaming' | null = null;
let _pickSel: string[] = [];             // 复选器选中条目 key

function plJailbreak(): string { return (getPromptText('wplace.jailbreak') || '').trim(); }

// ---- 推演：一个或全部地点 ----
async function runPlaceAdvance(names: string[]): Promise<void> {
  if (!isFeatureOn('wplace', 'advance')) { thToast('「推进地点」已在 API 设置中关闭', 'warn'); return; }
  if (_busy) { thToast('正在推演，请稍候', 'warn'); return; }
  const targets = getPlaces().filter(p => names.includes(p.name));
  if (!targets.length) { thToast('没有可推演的地点，先绑定地点世界书条目', 'warn'); return; }
  _busy = true; _sheet = 'streaming'; _requestRender();
  try {
    const cfg = getWStateConfig();
    // 拼绑定设定：全局共享锚点 + 各地点专属条目
    const wbKeys = [...getSharedGlobalWbKeys()];
    for (const p of targets) if (p.wbKey) wbKeys.push(p.wbKey);
    const wbText = wbKeys.length ? await buildInjectFromKeys(Array.from(new Set(wbKeys))) : '';
    const floors = cfg.readFloors > 0 ? readTavernFloors(cfg.readFloors) : '';
    const clockLine = (() => { try { return formatWorldClock(); } catch { return ''; } })();
    const ws = getWorldState();
    const wsHint = [
      ws.calendar?.season || ws.calendar?.festival ? `时令：${[ws.calendar.season, ws.calendar.festival, ws.calendar.ambiance].filter(Boolean).join('·')}` : '',
      ws.vibe?.mood ? `大环境氛围：${ws.vibe.mood}` : '',
    ].filter(Boolean).join('；');
    const placesBlock = targets.map(p => {
      const bits = [
        `近况「${p.busy || '暂无动静'}」`,
        p.who ? `上次出没「${p.who}」` : '',
        p.mood ? `上次氛围「${p.mood}」` : '',
        p.traces ? `上次留痕「${p.traces}」` : '',
      ].filter(Boolean).join('，');
      return `· ${p.name}${p.wbKey ? '（已绑定设定，见上方）' : ''}：${bits}`;
    }).join('\n');
    const toneBlock = cfg.tonePrompt && cfg.tonePrompt.trim() ? cfg.tonePrompt.trim() : buildWorldPackToneDirective();
    const tpl = getPromptText('wplace.advance')
      .replace(/\{\{\s*places\s*\}\}/g, placesBlock)
      .replace(/\{\{\s*tone\s*\}\}/g, toneBlock);
    const system = (wbText ? `【绑定设定（地点与世界观的唯一事实来源，务必遵守）】\n${wbText}\n\n` : '')
      + (clockLine || wsHint ? `【当前世界时令与大环境】${[clockLine, wsHint].filter(Boolean).join('｜')}\n\n` : '')
      + (floors ? `【正文（仅供对齐当前时节/时段/流速，不要复述、不要把这里的角色搬进地点）】\n${floors}\n\n` : '')
      + tpl;
    const user = `请推进${targets.length > 1 ? '这些地点' : `「${targets[0].name}」`}镜头外的最新动静一小步，只输出 JSON。`;
    const raw = await chatGenerate({ system, user, aiPresetName: cfg.aiPresetName || undefined, shouldStream: false, jailbreak: plJailbreak(), qualityBlocks: QUALITY_EVOLUTION, promptId: 'wplace.advance' });
    const obj = parseLooseJson(raw);
    if (!obj || typeof obj !== 'object') { thToast('推演没有返回有效 JSON', 'error'); _sheet = null; return; }
    mergePlacesUpdate(obj);
    // 编年史补全：地点推进也沉淀一条（取更新后第一个目标地点的最新动静）。
    try {
      const first = getPlaces().find(p => names.includes(p.name));
      if (first?.busy) addChronicle({ text: `${first.name}：${String(first.busy).slice(0, 100)}`, actorName: first.name });
    } catch (e) { void e; }
    thToast(targets.length > 1 ? '地点已整体推进' : `「${targets[0].name}」已更新`, 'success');
    _sheet = null;
  } catch (err) {
    thToast('推演失败：' + (err instanceof Error ? err.message : String(err)), 'error');
    _sheet = null;
  } finally {
    _busy = false; if (_sheet === 'streaming') _sheet = null; _requestRender();
  }
}

export async function runSinglePlaceAdvance(name: string): Promise<boolean> {
  if (!name || !getPlaces().some(p => p.name === name)) return false;
  await runPlaceAdvance([name]);
  return true;
}

// ---- 视图 ----
export function placesInnerHtml(): string {
  const places = getPlaces();
  const head = `<div class="th-ws-head">
    <span class="th-ws-round">${iconHtml('fa-location-dot')} 地点后台 · ${places.length} 处</span>
    <span class="th-ws-head-ops">
      <button class="th-ws-chipbtn" data-pl-add type="button" ${isWorldbookAvailable() ? '' : 'disabled'}>${iconHtml('fa-plus')} 绑定地点</button>
      <button class="th-ws-primary" data-pl-advance-all type="button" ${_busy || !places.length ? 'disabled' : ''}>${iconHtml('fa-gauge-high')} 演化全部地点</button>
    </span>
  </div>`;

  const ledgerHtml = renderLedgerAndLoreHtml();
  if (!places.length) {
    const hint = `<div class="th-ws-firsthint">${iconHtml('fa-location-dot')}<div>推演各<b>地点</b>在主角镜头之外的日常。先点<b>「绑定地点」</b>从世界书挑地点条目，绑定后即可单独或整体推演。<br><em>只写地方本身，不把正文角色拉进来演戏。</em></div></div>`;
    return `<div class="th-pl-outer">${head}${hint}${ledgerHtml}</div>${placesSheetHtml()}`;
  }

  if (!_sel || !places.some(p => p.name === _sel)) {
    _sel = places[0]?.name || null;
  }
  const list = places.map(p => {
    const on = _sel === p.name;
    return `<button class="th-ws-ent${on ? ' on' : ''}" data-pl-sel="${esc(p.name)}" type="button">
      <span class="th-ws-ent-n">${iconHtml('fa-location-dot')} ${esc(p.name)}${p.wbKey ? ' <em class="th-ws-tag th-ws-tag-wb">设定</em>' : ''}</span>
      <span class="th-ws-ent-sub">${esc(p.busy || '（还没什么动静）')}</span></button>`;
  }).join('');

  const detail = placesDetailHtml();
  return `<div class="th-pl-outer">${head}
    <div class="th-pl-cols">
      <aside class="th-pl-list">${list}</aside>
      <section class="th-pl-detail">${detail}</section>
    </div>
    ${ledgerHtml}
  </div>${placesSheetHtml()}`;
}

function renderLedgerAndLoreHtml(): string {
  const entries = getLedgerEntries();
  const active = entries.filter(e => e.state === 'active');
  const resolved = entries.filter(e => e.state === 'resolved').slice(0, 6);
  const lore = getDashedLore();
  const loreCards = lore.slice(0, 12).map(x => `<article class="thw-lore-note">
    <div class="thw-lore-note-hd">
      <span class="thw-lore-cat">${esc(x.category)}</span>
      <span class="thw-lore-title">${esc(x.title)}</span>
      <button class="th-ws-iop th-ws-iop-del" data-lr-del="${esc(x.id)}" type="button" title="删除">${iconHtml('fa-trash')}</button>
    </div>
    <div class="thw-lore-text">${esc(x.text)}</div>
  </article>`).join('');
  return `<div class="th-ws-wrap" style="margin-top:14px">
    <div class="th-ws-sec">
      <div class="th-ws-sec-h"><span>${iconHtml('fa-hourglass-half')} 时间暗账（伤病 / 约定 / 周期 · 精确倒计时）</span>
        <button class="th-ws-cardbtn" data-lg-add type="button">${iconHtml('fa-plus')} 记一条暗账</button>
      </div>
      <div class="th-ws-sec-b">${active.length ? `<div class="thw-lg-grid">${active.map(renderLedgerCountdownCardHtml).join('')}</div>` : '<div class="th-ws-empty">暂无活跃时间暗账。可用于追踪伤势愈合、三日之约、闭关期限或周期性集市，代码自动计算天数差。</div>'}${resolved.length ? `<details style="margin-top:8px"><summary style="cursor:pointer;font-size:12px;opacity:.75">已了结归档（${resolved.length}）</summary><div class="thw-lg-grid" style="margin-top:8px">${resolved.map(renderLedgerCountdownCardHtml).join('')}</div></details>` : ''}</div>
    </div>
    <div class="th-ws-sec">
      <div class="th-ws-sec-h"><span>${iconHtml('fa-feather-pointed')} 风物冷知识便签墙（世界肌理补完）</span>
        <button class="th-ws-cardbtn" data-lr-add type="button">${iconHtml('fa-plus')} 记一条风物</button>
      </div>
      <div class="th-ws-sec-b">${loreCards ? `<div class="thw-lore-wall">${loreCards}</div>` : '<div class="th-ws-empty">世界脉搏推进时会随手沉淀街角旧店、坊间俗语或地方规矩，也可手工添加。</div>'}</div>
    </div>
  </div>`;
}

function placesDetailHtml(): string {
  if (!_sel) return `<div class="th-ws-einsp-empty">${iconHtml('fa-hand-pointer')}<div>选择左侧一个地点，查看它镜头外的近况，或单独推演它。</div></div>`;
  const p = getPlaces().find(x => x.name === _sel);
  if (!p) return `<div class="th-ws-einsp-empty">${iconHtml('fa-hand-pointer')}<div>地点已移除。</div></div>`;
  const cell = (field: 'busy' | 'who' | 'mood' | 'traces', label: string, val?: string) => `<div class="th-pl-pc-cell">
    <div class="th-pl-pc-cell-hd"><span>${esc(label)}</span><button class="th-pl-mini" data-pl-edit="${field}" type="button" title="编辑${esc(label)}">${iconHtml('fa-pen')}</button></div>
    <div class="th-pl-pc-cell-val">${esc(val || '——')}</div>
  </div>`;
  return `<div class="th-pl-postcard">
    <div class="th-pl-pc-banner">
      <span class="th-pl-pc-title">${iconHtml('fa-location-dot')} ${esc(p.name)}${p.wbKey ? ' <em class="th-ws-tag th-ws-tag-wb">已绑设定</em>' : ''}</span>
      <span class="th-ws-head-ops">
        <button class="th-ws-primary" data-pl-advance-one type="button" ${_busy ? 'disabled' : ''}>${iconHtml('fa-gauge-high')} 单独演化这里</button>
        <button class="th-pl-mini th-ws-danger" data-pl-del type="button" title="移除地点">${iconHtml('fa-trash')}</button>
      </span>
    </div>
    <div class="th-pl-pc-grid">
      ${cell('busy', '此刻动态', p.busy)}
      ${cell('who', '近来出没', p.who)}
      ${cell('mood', '现场氛围', p.mood)}
      ${cell('traces', '可感知留痕', p.traces)}
    </div>
    <div class="th-pl-pc-foot">
      <div class="th-ws-einsp-hint">${iconHtml('fa-circle-info')} 只推这一个地点，比整体演化更聚焦省 token。地点动静与正文时间线同步，但不会把正文角色拉进来。</div>
    </div>
  </div>`;
}

function placesSheetHtml(): string {
  if (!_sheet) return '';
  let title = ''; let inner = '';
  if (_sheet === 'streaming') { title = '正在推演…'; inner = `<div class="th-ws-streaming">${iconHtml('fa-gauge-high')}<div class="th-ws-streaming-t">地点后台推演中…</div></div>`; }
  else if (_sheet === 'pick') {
    title = '绑定地点世界书条目（可多选）';
    inner = `<div class="th-ws-wbpick-host" data-pl-pick>
      <div class="th-ws-set-hint">挑「地点」世界书条目（场所/场景），绑定后即可推演这些地方镜头外的日常。地点环境与常驻人物以条目内容为准，可一次勾选多个。</div>
      <div class="th-ws-wbadd" style="margin:8px 0"><button class="th-ws-primary" data-pl-pick-done type="button">${iconHtml('fa-check')} 完成绑定</button></div>
      ${wbPickerHtml(_pickSel)}
    </div>`;
  }
  return `<div class="th-ws-sheet-mask" data-pl-sheet-close><div class="th-ws-sheet" data-pl-sheet-stop>
    <div class="th-ws-sheet-h"><span>${esc(title)}</span><button class="th-ws-sheet-x" data-pl-sheet-close type="button">${iconHtml('fa-xmark')}</button></div>
    <div class="th-ws-sheet-b">${inner}</div>
  </div></div>`;
}

// evolution render() 后调用：绑定地点复选器
export function placesBindPickers(root: HTMLElement): void {
  if (_sheet === 'pick') {
    const host = root.querySelector('.th-ws-wbpick-host[data-pl-pick]') as HTMLElement | null;
    if (host) bindWbPicker(host, () => _pickSel, (keys) => { _pickSel = keys; });
  }
}

// ---- 点击处理 ----
export function placesClick(t: HTMLElement): boolean {
  const closeEl = t.closest('[data-pl-sheet-close]') as HTMLElement | null;
  if (closeEl && (closeEl.classList.contains('th-ws-sheet-x') || !t.closest('[data-pl-sheet-stop]'))) { _sheet = null; _requestRender(); return true; }
  if (t.closest('[data-pl-advance-all]')) { void runPlaceAdvance(getPlaces().map(p => p.name)); return true; }
  if (t.closest('[data-pl-advance-one]')) { if (_sel) void runPlaceAdvance([_sel]); return true; }
  const selBtn = t.closest('[data-pl-sel]') as HTMLElement | null;
  if (selBtn) { _sel = selBtn.getAttribute('data-pl-sel') || null; _requestRender(); return true; }
  if (t.closest('[data-pl-add]')) {
    _pickSel = getPlaces().filter(p => p.wbKey).map(p => p.wbKey as string);
    _sheet = 'pick'; _requestRender(); return true;
  }
  if (t.closest('[data-pl-pick-done]')) {
    const sel = _pickSel.slice();
    // 取消勾选的已绑定地点移除；新勾选的加入
    for (const p of getPlaces()) { if (p.wbKey && !sel.includes(p.wbKey)) removePlace(p.name); }
    for (const k of sel) { const { entry } = parseWbEntryKey(k); if (entry) addPlace(entry, k); }
    thToast(`已绑定 ${sel.length} 个地点`, 'success');
    _sheet = null; _requestRender(); return true;
  }
  const editBtn = t.closest('[data-pl-edit]') as HTMLElement | null;
  if (editBtn && _sel) {
    const field = editBtn.getAttribute('data-pl-edit') as 'busy' | 'who' | 'mood' | 'traces';
    const p = getPlaces().find(x => x.name === _sel);
    const cur = p ? (p as any)[field] || '' : '';
    const label = field === 'busy' ? '动态' : field === 'who' ? '出没的人' : field === 'traces' ? '现场留痕' : '氛围';
    thPrompt({ title: `编辑「${_sel}」的${label}`, value: cur, multiline: true }).then(v => {
      if (v != null && _sel) { editPlace(_sel, { [field]: v } as any); _requestRender(); }
    });
    return true;
  }
  if (t.closest('[data-pl-del]')) {
    const name = _sel;
    if (!name) return true;
    thConfirm({ title: '移除地点', message: `不再演化「${name}」？已有的该地点动态会一并移除。`, confirmText: '移除', danger: true }).then(ok => {
      if (ok) { removePlace(name); _sel = null; thToast('已移除', 'success'); _requestRender(); }
    });
    return true;
  }
  if (t.closest('[data-lg-add]')) {
    void (async () => {
      const title = await thPrompt({ title: '新增时间暗账 · 事由名称', placeholder: '如：左肩剑伤 / 与云杪三日后赏雪之约 / 坊市月初开市' });
      if (!title || !title.trim()) return;
      const statusText = (await thPrompt({ title: '当前状态描述', value: '进行中', placeholder: '如：包扎休养中，不可提重物' })) || '进行中';
      const kindRaw = (await thPrompt({ title: '类型（condition=持续状态 / promise=约定待办 / cycle=周期事项）', value: 'condition' })) || 'condition';
      const kind: LedgerKind = kindRaw.trim() === 'promise' || kindRaw.trim() === 'cycle' ? (kindRaw.trim() as LedgerKind) : 'condition';
      const daysRaw = await thPrompt({ title: kind === 'cycle' ? '周期天数（正整数，留空则不限）' : '预计到期天数（正整数，如 3，留空则仅计已历天数）', value: '' });
      const days = Number(daysRaw);
      const actorsRaw = await thPrompt({ title: '牵扯人物（顿号/逗号分隔，可留空）', value: '' });
      const actors = (actorsRaw || '').split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean);
      addLedgerEntry({
        title: title.trim(), kind, statusText: statusText.trim(), actors,
        dueDays: kind !== 'cycle' && Number.isFinite(days) && days > 0 ? days : undefined,
        cycleDays: kind === 'cycle' && Number.isFinite(days) && days > 0 ? days : undefined,
      });
      thToast('已登记时间暗账', 'success');
      _requestRender();
    })();
    return true;
  }
  const lgResolve = t.closest('[data-lg-resolve]') as HTMLElement | null;
  if (lgResolve) { resolveLedgerEntry(lgResolve.getAttribute('data-lg-resolve') || ''); thToast('已更新暗账状态', 'success'); _requestRender(); return true; }
  const lgLock = t.closest('[data-lg-lock]') as HTMLElement | null;
  if (lgLock) {
    const id = lgLock.getAttribute('data-lg-lock') || '';
    const hit = getLedgerEntries().find(x => x.id === id);
    if (hit) { updateLedgerEntry(id, { locked: !hit.locked }); _requestRender(); }
    return true;
  }
  const lgMute = t.closest('[data-lg-mute]') as HTMLElement | null;
  if (lgMute) {
    const id = lgMute.getAttribute('data-lg-mute') || '';
    const hit = getLedgerEntries().find(x => x.id === id);
    if (hit) { updateLedgerEntry(id, { muted: !hit.muted }); _requestRender(); }
    return true;
  }
  const lgDel = t.closest('[data-lg-del]') as HTMLElement | null;
  if (lgDel) { deleteLedgerEntry(lgDel.getAttribute('data-lg-del') || ''); _requestRender(); return true; }
  if (t.closest('[data-lr-add]')) {
    void (async () => {
      const title = await thPrompt({ title: '新增风物冷知识 · 标题', placeholder: '如：南巷糖炒栗子摊 / 仙宗夜禁旧例' });
      if (!title || !title.trim()) return;
      const text = await thPrompt({ title: '简短描述（1~2 句）', multiline: true });
      if (!text || !text.trim()) return;
      addDashedLore({ title: title.trim(), text: text.trim() });
      thToast('已记录风物冷知识', 'success');
      _requestRender();
    })();
    return true;
  }
  const lrDel = t.closest('[data-lr-del]') as HTMLElement | null;
  if (lrDel) { deleteDashedLore(lrDel.getAttribute('data-lr-del') || ''); _requestRender(); return true; }
  return false;
}

// ---- 设置面板（供「世界演化 → 设置 → 地点」内联）----
export function placesSettingsPanelHtml(): string {
  const cfg = getWStateConfig();
  const presets = (() => { try { return getApiPresetNames(); } catch (e) { void e; return []; } })();
  const presetHint = cfg.aiPresetName ? `当前：${cfg.aiPresetName}` : '跟随世界态设置的推演 API';
  void presets;
  return `<div class="th-ws-form th-ws-form-embed">
    <div class="th-ws-set-hint">${iconHtml('fa-circle-info')} 地点演化与「世界态」共用同一套推演 API / 世界观锚点 / 正文楼层设置（在「世界态」分类里配置）。${esc(presetHint)}。</div>
    <div class="th-ws-set-g">${iconHtml('fa-location-dot')} 已绑定地点</div>
    <div class="th-ws-set-hint">在「地点」tab 里点「绑定地点」从世界书勾选场所条目；这里显示当前已绑定的地点数量。</div>
    <div class="th-ws-wbbound">${getPlaces().length ? getPlaces().map(p => `<span class="th-ws-wbtag">${esc(p.name)}</span>`).join('') : '<span class="th-ws-dim">还没绑定地点</span>'}</div>
    <div class="th-ws-set-g">${iconHtml('fa-database')} 数据</div>
    <button class="th-ws-danger" data-pl-reset type="button">${iconHtml('fa-trash')} 清空全部地点动态</button>
  </div>`;
}

// 设置分类里的「清空地点」也走 placesClick
export function placesSettingsClick(t: HTMLElement): boolean {
  if (t.closest('[data-pl-reset]')) {
    thConfirm({ title: '清空地点', message: '清空所有地点动态与绑定？不可恢复。', confirmText: '清空', danger: true }).then(ok => {
      if (ok) { resetPlaces(); thToast('地点已清空', 'success'); _requestRender(); }
    });
    return true;
  }
  if (t.closest('[data-lg-add]')) {
    void (async () => {
      const title = await thPrompt({ title: '新增时间暗账 · 事由名称', placeholder: '如：左肩剑伤 / 与云杪三日后赏雪之约 / 坊市月初开市' });
      if (!title || !title.trim()) return;
      const statusText = (await thPrompt({ title: '当前状态描述', value: '进行中', placeholder: '如：包扎休养中，不可提重物' })) || '进行中';
      const kindRaw = (await thPrompt({ title: '类型（condition=持续状态 / promise=约定待办 / cycle=周期事项）', value: 'condition' })) || 'condition';
      const kind: LedgerKind = kindRaw.trim() === 'promise' || kindRaw.trim() === 'cycle' ? (kindRaw.trim() as LedgerKind) : 'condition';
      const daysRaw = await thPrompt({ title: kind === 'cycle' ? '周期天数（正整数，留空则不限）' : '预计到期天数（正整数，如 3，留空则仅计已历天数）', value: '' });
      const days = Number(daysRaw);
      const actorsRaw = await thPrompt({ title: '牵扯人物（顿号/逗号分隔，可留空）', value: '' });
      const actors = (actorsRaw || '').split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean);
      addLedgerEntry({
        title: title.trim(), kind, statusText: statusText.trim(), actors,
        dueDays: kind !== 'cycle' && Number.isFinite(days) && days > 0 ? days : undefined,
        cycleDays: kind === 'cycle' && Number.isFinite(days) && days > 0 ? days : undefined,
      });
      thToast('已登记时间暗账', 'success');
      _requestRender();
    })();
    return true;
  }
  const lgResolve = t.closest('[data-lg-resolve]') as HTMLElement | null;
  if (lgResolve) { resolveLedgerEntry(lgResolve.getAttribute('data-lg-resolve') || ''); thToast('已更新暗账状态', 'success'); _requestRender(); return true; }
  const lgLock = t.closest('[data-lg-lock]') as HTMLElement | null;
  if (lgLock) {
    const id = lgLock.getAttribute('data-lg-lock') || '';
    const hit = getLedgerEntries().find(x => x.id === id);
    if (hit) { updateLedgerEntry(id, { locked: !hit.locked }); _requestRender(); }
    return true;
  }
  const lgMute = t.closest('[data-lg-mute]') as HTMLElement | null;
  if (lgMute) {
    const id = lgMute.getAttribute('data-lg-mute') || '';
    const hit = getLedgerEntries().find(x => x.id === id);
    if (hit) { updateLedgerEntry(id, { muted: !hit.muted }); _requestRender(); }
    return true;
  }
  const lgDel = t.closest('[data-lg-del]') as HTMLElement | null;
  if (lgDel) { deleteLedgerEntry(lgDel.getAttribute('data-lg-del') || ''); _requestRender(); return true; }
  if (t.closest('[data-lr-add]')) {
    void (async () => {
      const title = await thPrompt({ title: '新增风物冷知识 · 标题', placeholder: '如：南巷糖炒栗子摊 / 仙宗夜禁旧例' });
      if (!title || !title.trim()) return;
      const text = await thPrompt({ title: '简短描述（1~2 句）', multiline: true });
      if (!text || !text.trim()) return;
      addDashedLore({ title: title.trim(), text: text.trim() });
      thToast('已记录风物冷知识', 'success');
      _requestRender();
    })();
    return true;
  }
  const lrDel = t.closest('[data-lr-del]') as HTMLElement | null;
  if (lrDel) { deleteDashedLore(lrDel.getAttribute('data-lr-del') || ''); _requestRender(); return true; }
  return false;
}

// ---- 注入片段 ----
function placeSegBody(): string | null {
  const places = getPlaces().filter(p => p.busy);
  if (!places.length) return null;
  return places.slice(0, 8).map(p => `· 地点[${p.name}]：${p.busy}${p.who ? `（出没：${p.who}）` : ''}${p.traces ? `〔留痕：${p.traces}〕` : ''}`).join('\n');
}
registerInjectPlan({
  appId: 'wplace', appName: '地点演化',
  segments: [
    {
      id: 'places', name: '地点·镜头外动静', kind: 'state',
      desc: '把各地点镜头外正在发生的日常动静注入正文，让主角所在世界的其它角落也活着。',
      module: '地点演化', what: '主视角之外各地点此刻正在发生的日常动静。',
      guide: '仅在路过、听闻或他人提及时自然透出，保持镜头聚焦当前场景。',
      build: () => { const b = placeSegBody(); return b ? { body: b, meta: { 范围: '地点' } } : null; },
    },
  ],
});

export { hasPlaces };

// ============================================================================
// world-wallet-clock-ui.ts — 世界总钱包与世界时钟校准视图（从 world-app.ts 独立拆出）
// 支持只读对齐主状态栏 MVU 金钱与时间（严禁反写 MVU）
// ============================================================================
import { esc } from '../../lib/dom-utils';
import { iconHtml } from '../../lib/icons';
import { setWorldCapsuleBusy } from '../../lib/world/phone-shell';
import { thToast, thPrompt } from '../../lib/world/ui-kit';
import {
  getWorldBalance, getWorldTxns, rechargeWorldBalance, setWorldBalance,
  readMvuMoneySnapshot, getWalletSyncPrefs, setWalletSyncPrefs, syncBalanceFromMvu,
  type WalletAppSource,
} from '../../lib/world/wallet-store';
import { readUnifiedWorldTime, getWorldClock, setWorldClock, advanceClock } from '../../lib/world/world-clock';

let _walletFilter: 'all' | WalletAppSource = 'all';

export function renderWorldWalletView(screen: HTMLElement, onBack: () => void, skipAutoSync = false): void {
  const prefs = getWalletSyncPrefs();
  const mvuMoney = readMvuMoneySnapshot();
  if (!skipAutoSync && prefs.followMvuMoney && mvuMoney && Math.abs(mvuMoney.amount - getWorldBalance()) >= 0.01) {
    setWorldBalance(mvuMoney.amount, `自动同步主状态栏（${mvuMoney.raw}）`, 'system');
  }
  const bal = getWorldBalance();
  const txns = getWorldTxns(150).filter(t => _walletFilter === 'all' || t.app === _walletFilter);
  const tabs: ['all' | WalletAppSource, string][] = [
    ['all', '全部'], ['wechat', '微信'], ['meituan', '美团'], ['taobao', '淘宝'],
    ['tangxin', '糖心'], ['red', '小红书'], ['bili', 'B站'], ['forum', '世界论坛'], ['system', '系统'],
  ];
  const rows = txns.length
    ? txns.map(t => `<div class="thw-card" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;margin-bottom:8px">
        <div>
          <div style="font-weight:600;font-size:13px">${esc(t.label)}</div>
          <div style="font-size:11px;opacity:.65;margin-top:2px">${new Date(t.ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · 结余 ¥${t.balanceAfter.toFixed(2)}</div>
        </div>
        <div style="font-weight:700;font-size:14px;color:${t.amount >= 0 ? '#16a34a' : '#e11d48'}">${t.amount >= 0 ? '+' : ''}¥${t.amount.toFixed(2)}</div>
      </div>`).join('')
    : '<div style="padding:32px;text-align:center;opacity:.6">暂无该分类流水记录</div>';

  const mvuStrip = `<div class="thw-card" style="padding:12px 16px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
    <div style="font-size:12.5px">
      ${iconHtml('fa-link')} <b>主状态栏金钱同步（只读）</b>：${mvuMoney ? `检测到主状态栏金钱 <b>${esc(mvuMoney.raw)}</b>` : '<span style="opacity:.65">当前楼层未读到数值型金钱字段</span>'}
    </div>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;cursor:pointer">
        <input type="checkbox" class="thw-ww-follow-mvu" ${prefs.followMvuMoney ? 'checked' : ''}> 自动跟随主状态栏
      </label>
      <button class="thw-btn thw-btn-mini" data-ww-sync-mvu type="button" ${mvuMoney ? '' : 'disabled'}>${iconHtml('fa-rotate')} 立即校准</button>
    </div>
  </div>`;

  screen.innerHTML = `<div class="thw-app th-world-wallet-view" data-world-wallet-root style="display:block;padding:20px 24px;height:100%;overflow:auto;box-sizing:border-box">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">
      <button class="thw-btn thw-btn-mini" data-ww-back type="button">${iconHtml('fa-arrow-left')} 返回桌面</button>
      <h3 style="margin:0;font-size:16px">${iconHtml('fa-wallet')} 世界总钱包</h3>
      <span style="font-size:12px;opacity:.65">微信 / 美团 / 淘宝 / 糖心 / 小红书 / B站 / 世界论坛统一账本</span>
    </div>
    <div class="thw-card" style="padding:18px 20px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
      <div>
        <div style="font-size:12px;opacity:.7">当前总余额</div>
        <div style="font-size:28px;font-weight:800;letter-spacing:.5px;margin-top:4px">¥${bal.toFixed(2)}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="thw-btn thw-btn-mini" data-ww-add="100" type="button">+ ¥100</button>
        <button class="thw-btn thw-btn-mini" data-ww-add="1000" type="button">+ ¥1000</button>
        <button class="thw-btn thw-btn-mini" data-ww-add="5000" type="button">+ ¥5000</button>
        <button class="thw-btn-primary thw-btn-mini" data-ww-set type="button">${iconHtml('fa-pen')} 校准余额</button>
      </div>
    </div>
    ${mvuStrip}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
      ${tabs.map(([k, lbl]) => `<button class="thw-btn thw-btn-mini${_walletFilter === k ? ' thw-btn-primary' : ''}" data-ww-filter="${k}" type="button">${lbl}</button>`).join('')}
    </div>
    <div>${rows}</div>
  </div>`;

  const wRoot = screen.querySelector('[data-world-wallet-root]');
  wRoot?.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.classList.contains('thw-ww-follow-mvu')) {
      const checked = (t as HTMLInputElement).checked;
      setWalletSyncPrefs({ followMvuMoney: checked });
      thToast(checked ? '已开启：打开总钱包时自动只读跟随主状态栏金钱' : '已关闭自动跟随主状态栏金钱', 'info');
      renderWorldWalletView(screen, onBack);
    }
  });
  wRoot?.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-ww-back]')) { onBack(); return; }
    const flt = t.closest('[data-ww-filter]') as HTMLElement | null;
    if (flt) { _walletFilter = (flt.getAttribute('data-ww-filter') || 'all') as any; renderWorldWalletView(screen, onBack, true); return; }
    if (t.closest('[data-ww-sync-mvu]')) {
      const r = syncBalanceFromMvu();
      thToast(r.ok ? `已同步主状态栏金钱：¥${r.balance.toFixed(2)}` : (r.reason || '同步失败'), r.ok ? 'success' : 'warn');
      renderWorldWalletView(screen, onBack, true);
      return;
    }
    const add = t.closest('[data-ww-add]') as HTMLElement | null;
    if (add) {
      const n = Number(add.getAttribute('data-ww-add')) || 0;
      if (n > 0) {
        if (getWalletSyncPrefs().followMvuMoney) setWalletSyncPrefs({ followMvuMoney: false });
        rechargeWorldBalance(n, 'system', `快捷充值 ¥${n}`);
        thToast(`已充值 ¥${n}`, 'success');
        renderWorldWalletView(screen, onBack, true);
      }
      return;
    }
    if (t.closest('[data-ww-set]')) {
      void thPrompt({ title: '校准世界总钱包余额', message: '输入目标余额（元）：', value: String(getWorldBalance()) }).then(raw => {
        if (raw == null) return;
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0) { thToast('请输入有效非负金额', 'warn'); return; }
        if (getWalletSyncPrefs().followMvuMoney) setWalletSyncPrefs({ followMvuMoney: false });
        setWorldBalance(n, '桌面总钱包校准', 'system');
        thToast(`总钱包余额已校准为 ¥${n.toFixed(2)}`, 'success');
        renderWorldWalletView(screen, onBack, true);
      });
    }
  });
}

export function renderWorldClockView(screen: HTMLElement, onBack: () => void): void {
  const c = getWorldClock();
  const info = readUnifiedWorldTime();
  screen.innerHTML = `<div class="thw-app th-world-clock-view" data-world-clock-root style="display:block;padding:20px 24px;height:100%;overflow:auto;box-sizing:border-box">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">
      <button class="thw-btn thw-btn-mini" data-wc-back type="button">${iconHtml('fa-arrow-left')} 返回桌面</button>
      <h3 style="margin:0;font-size:16px">${iconHtml('fa-clock')} 世界时钟校准</h3>
      <span style="font-size:12px;opacity:.65">当前来源：${info.source === 'mvu' ? 'MVU 状态栏对齐' : '结构化世界时钟'}</span>
    </div>
    <div class="thw-card" style="padding:18px 20px;margin-bottom:14px">
      <div style="font-size:22px;font-weight:700">${esc(info.date)} · ${esc(info.time)}（${esc(info.phaseLabel)}）</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px">
        <button class="thw-btn thw-btn-mini" data-wc-adv="60" type="button">+1 小时</button>
        <button class="thw-btn thw-btn-mini" data-wc-adv="360" type="button">+6 小时</button>
        <button class="thw-btn thw-btn-mini" data-wc-adv="1440" type="button">+1 天</button>
        <button class="thw-btn thw-btn-mini" data-wc-sync-mvu type="button">${iconHtml('fa-rotate')} 对齐主状态栏时间</button>
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;margin-left:auto;cursor:pointer">
          <input type="checkbox" class="thw-wc-autofollow" ${c.autoReadFloor ? 'checked' : ''}> 自动跟随主状态栏时间
        </label>
      </div>
    </div>
    <div class="thw-card" style="padding:16px 20px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">
      <label class="thw-field"><div class="thw-flabel">纪元</div><input type="text" class="thw-input thw-wc-era" value="${esc(c.era)}"></label>
      <label class="thw-field"><div class="thw-flabel">年</div><input type="number" min="1" class="thw-input thw-wc-year" value="${c.year}"></label>
      <label class="thw-field"><div class="thw-flabel">月 (1-12)</div><input type="number" min="1" max="12" class="thw-input thw-wc-month" value="${c.month}"></label>
      <label class="thw-field"><div class="thw-flabel">日 (1-31)</div><input type="number" min="1" max="31" class="thw-input thw-wc-day" value="${c.day}"></label>
      <label class="thw-field"><div class="thw-flabel">时 (0-23)</div><input type="number" min="0" max="23" class="thw-input thw-wc-hour" value="${c.hour}"></label>
      <label class="thw-field"><div class="thw-flabel">分 (0-59)</div><input type="number" min="0" max="59" class="thw-input thw-wc-min" value="${c.minute}"></label>
      <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
        <button class="thw-btn-primary thw-btn-mini" data-wc-save type="button">${iconHtml('fa-check')} 保存时钟</button>
      </div>
    </div>
  </div>`;
  const cRoot = screen.querySelector('[data-world-clock-root]');
  cRoot?.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.classList.contains('thw-wc-autofollow')) {
      const checked = (t as HTMLInputElement).checked;
      setWorldClock({ autoReadFloor: checked });
      thToast(checked ? '已开启自动跟随主状态栏时间' : '已切换为独立手动世界时钟', 'info');
      renderWorldClockView(screen, onBack);
    }
  });
  cRoot?.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-wc-back]')) { onBack(); return; }
    if (t.closest('[data-wc-sync-mvu]')) {
      const prev = getWorldClock().autoReadFloor;
      setWorldClock({ autoReadFloor: true });
      const synced = readUnifiedWorldTime();
      if (!prev) setWorldClock({ autoReadFloor: false });
      setWorldCapsuleBusy(null);
      thToast(synced.source === 'mvu' ? `已对齐主状态栏：${synced.date} ${synced.time}` : '未检测到主状态栏时间，保持当前时钟', synced.source === 'mvu' ? 'success' : 'info');
      renderWorldClockView(screen, onBack);
      return;
    }
    const adv = t.closest('[data-wc-adv]') as HTMLElement | null;
    if (adv) {
      advanceClock(Number(adv.getAttribute('data-wc-adv')) || 60);
      setWorldClock({ autoReadFloor: false, initialized: true });
      setWorldCapsuleBusy(null);
      thToast('世界时钟已拨进（已切为手动时钟）', 'success');
      renderWorldClockView(screen, onBack);
      return;
    }
    if (t.closest('[data-wc-save]')) {
      const q = (cls: string) => (cRoot.querySelector('.' + cls) as HTMLInputElement | null)?.value || '';
      setWorldClock({
        era: q('thw-wc-era').trim(),
        year: Number(q('thw-wc-year')) || 1,
        month: Number(q('thw-wc-month')) || 1,
        day: Number(q('thw-wc-day')) || 1,
        hour: Number(q('thw-wc-hour')) || 0,
        minute: Number(q('thw-wc-min')) || 0,
        autoReadFloor: false,
        initialized: true,
      });
      setWorldCapsuleBusy(null);
      thToast('已校准世界时钟（已切为手动时钟）', 'success');
      renderWorldClockView(screen, onBack);
    }
  });
}

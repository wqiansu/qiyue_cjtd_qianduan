// ============================================================================
// wallet-store.ts — 统一世界总钱包（微信 / 美团 / 淘宝 现金统一 + 糖心币兑换流水）
// 存储键：_th_world_wallet_v1（通过 world-store 统一持久化与整包导出）
// ============================================================================
import { WORLD_LS_KEYS, readWorldJson, writeWorldJson } from './world-store';

export type WalletAppSource = 'wechat' | 'meituan' | 'taobao' | 'tangxin' | 'red' | 'bili' | 'forum' | 'system';
export type WalletTxnKind = 'recharge' | 'spend' | 'refund' | 'income' | 'transfer' | 'exchange';

export type WorldWalletTxn = {
  id: string;
  ts: number;
  app: WalletAppSource;
  amount: number;
  balanceAfter: number;
  label: string;
  kind: WalletTxnKind;
};

type WorldWalletData = {
  balance: number;
  txns: WorldWalletTxn[];
  migrated?: boolean;
  /** 可选只读跟随主状态栏 MVU 金钱（绝不反写 MVU） */
  followMvuMoney?: boolean;
};

const DEFAULT_BALANCE = 8888;
const APP_TAG: Record<WalletAppSource, string> = {
  wechat: '微信',
  meituan: '美团',
  taobao: '淘宝',
  tangxin: '糖心',
  red: '小红书',
  bili: 'B站',
  forum: '世界论坛',
  system: '世界钱包',
};

function rid(): string {
  return 'ww_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
}

function roundMoney(n: number): number {
  return Math.max(0, Math.round(n * 100) / 100);
}

function readLegacyCashSeed(): number {
  try {
    const candidates: number[] = [];
    const tb = readWorldJson<any>(WORLD_LS_KEYS.taobao, null);
    if (typeof tb?.settings?.balance === 'number' && Number.isFinite(tb.settings.balance)) candidates.push(tb.settings.balance);
    const mt = readWorldJson<any>(WORLD_LS_KEYS.meituan, null);
    if (typeof mt?.settings?.balance === 'number' && Number.isFinite(mt.settings.balance)) candidates.push(mt.settings.balance);
    const wx = readWorldJson<any>(WORLD_LS_KEYS.wechat, null);
    const wxBal = Number(String(wx?.wallet?.balance ?? '').replace(/[^\d.-]/g, ''));
    if (Number.isFinite(wxBal) && wxBal > 0) candidates.push(wxBal);
    if (candidates.length) return roundMoney(Math.max(...candidates));
  } catch { /* ignore */ }
  return DEFAULT_BALANCE;
}

function readWallet(): WorldWalletData {
  const raw = readWorldJson<Partial<WorldWalletData> | null>(WORLD_LS_KEYS.wallet, null);
  if (raw && typeof raw.balance === 'number' && Number.isFinite(raw.balance)) {
    return {
      balance: roundMoney(raw.balance),
      txns: Array.isArray(raw.txns) ? raw.txns : [],
      migrated: true,
      followMvuMoney: !!raw.followMvuMoney,
    };
  }
  const seeded: WorldWalletData = {
    balance: readLegacyCashSeed(),
    txns: raw && Array.isArray(raw.txns) ? raw.txns : [],
    migrated: true,
    followMvuMoney: raw ? !!raw.followMvuMoney : undefined,
  };
  writeWorldJson(WORLD_LS_KEYS.wallet, seeded);
  return seeded;
}

function writeWallet(d: WorldWalletData): void {
  if (d.txns.length > 300) d.txns = d.txns.slice(0, 300);
  writeWorldJson(WORLD_LS_KEYS.wallet, d);
}

export function getWorldBalance(): number {
  return readWallet().balance;
}

export function getWorldTxns(limit = 200): WorldWalletTxn[] {
  return readWallet().txns.slice(0, limit).sort((a, b) => b.ts - a.ts);
}

export function setWorldBalance(balance: number, label = '余额校准', app: WalletAppSource = 'system'): number {
  const d = readWallet();
  const next = roundMoney(Number.isFinite(balance) ? balance : d.balance);
  const delta = Math.round((next - d.balance) * 100) / 100;
  d.balance = next;
  if (delta !== 0) {
    d.txns.unshift({
      id: rid(),
      ts: Date.now(),
      app,
      amount: delta,
      balanceAfter: d.balance,
      label: `[${APP_TAG[app]}] ${label}`,
      kind: delta > 0 ? 'recharge' : 'spend',
    });
  }
  writeWallet(d);
  return d.balance;
}

export function adjustWorldBalance(
  delta: number,
  opts: { app: WalletAppSource; label: string; kind: WalletTxnKind; allowOverdraft?: boolean },
): { ok: boolean; balance: number; txn?: WorldWalletTxn; reason?: string } {
  const d = readWallet();
  if (typeof delta !== 'number' || !Number.isFinite(delta)) {
    return { ok: false, balance: d.balance, reason: '金额无效' };
  }
  const amt = Math.round(delta * 100) / 100;
  if (!opts.allowOverdraft && amt < 0 && Math.abs(amt) > d.balance) {
    return { ok: false, balance: d.balance, reason: '世界总钱包余额不足，请先充值' };
  }
  d.balance = roundMoney(d.balance + amt);
  const tag = `[${APP_TAG[opts.app]}]`;
  const cleanLabel = opts.label.startsWith('[') ? opts.label : `${tag} ${opts.label}`;
  const txn: WorldWalletTxn = {
    id: rid(),
    ts: Date.now(),
    app: opts.app,
    amount: amt,
    balanceAfter: d.balance,
    label: cleanLabel,
    kind: opts.kind,
  };
  d.txns.unshift(txn);
  writeWallet(d);
  return { ok: true, balance: d.balance, txn };
}

export function rechargeWorldBalance(amount: number, app: WalletAppSource = 'system', label = '充值'): WorldWalletTxn {
  const res = adjustWorldBalance(Math.abs(amount), { app, label, kind: 'recharge' });
  return res.txn!;
}

/** 用世界总钱包现金兑换糖心币（默认 10 币 = ¥1；余额不足返回 debited: false） */
export function recordTangxinCoinExchange(coins: number, rate = 10): { cost: number; balance: number; debited: boolean } {
  if (!Number.isFinite(coins) || coins <= 0 || !Number.isFinite(rate) || rate <= 0) {
    return { cost: 0, balance: getWorldBalance(), debited: false };
  }
  const cost = Math.max(1, Math.round((coins / rate) * 100) / 100);
  const res = adjustWorldBalance(-cost, {
    app: 'tangxin',
    label: `兑换 ${coins} 糖心币`,
    kind: 'exchange',
  });
  return { cost, balance: res.balance, debited: res.ok };
}

/** 糖心主播收益提现回世界总钱包现金（默认 10 币 = ¥1） */
export function withdrawTangxinCoinsToCash(coins: number, rate = 10): { cash: number; balance: number } {
  if (!Number.isFinite(coins) || coins <= 0 || !Number.isFinite(rate) || rate <= 0) {
    return { cash: 0, balance: getWorldBalance() };
  }
  const cash = Math.max(0.1, Math.round((coins / rate) * 100) / 100);
  const res = adjustWorldBalance(cash, {
    app: 'tangxin',
    label: `主播收益提现（${coins} 金币）`,
    kind: 'income',
  });
  return { cash, balance: res.balance };
}

/** 只读读取主状态栏 MVU 主角金钱（绝不反写 MVU，保证世界边界安全） */
export function readMvuMoneySnapshot(): { raw: string; amount: number } | null {
  try {
    const win: any = typeof window !== 'undefined' ? window : null;
    const bridge = win?.__thStatusBarData || win?.parent?.__thStatusBarData || win?.top?.__thStatusBarData;
    const data = bridge?.getCurrentData?.();
    if (!data || typeof data !== 'object') return null;
    const userObj = data['主角'] || data['玩家'] || data['user'] || Object.values(data).find((v: any) => v && typeof v === 'object' && ('金钱' in v || '灵石' in v || '银两' in v || (v['货币'] && typeof v['货币'] === 'object')));
    if (!userObj || typeof userObj !== 'object') return null;
    const currencyObj = userObj['货币'] && typeof userObj['货币'] === 'object' ? userObj['货币'] : null;
    const rawVal = userObj['金钱'] ?? currencyObj?.['金钱'] ?? userObj['灵石'] ?? currencyObj?.['灵石'] ?? userObj['银两'] ?? currencyObj?.['银两'] ?? userObj['资产'];
    const unwrapped = Array.isArray(rawVal) ? rawVal[0] : rawVal;
    if (unwrapped == null) return null;
    const raw = String(unwrapped).trim();
    const numMatch = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    if (!numMatch) return null;
    const amount = roundMoney(Number(numMatch[0]));
    if (!Number.isFinite(amount)) return null;
    return { raw, amount };
  } catch {
    return null;
  }
}

export function getWalletSyncPrefs(): { followMvuMoney: boolean } {
  return { followMvuMoney: !!readWallet().followMvuMoney };
}

export function setWalletSyncPrefs(patch: { followMvuMoney?: boolean }): void {
  const d = readWallet();
  if (typeof patch.followMvuMoney === 'boolean') d.followMvuMoney = patch.followMvuMoney;
  writeWallet(d);
}

/** 从主状态栏只读校准总钱包余额 */
export function syncBalanceFromMvu(): { ok: boolean; balance: number; raw?: string; reason?: string } {
  const snap = readMvuMoneySnapshot();
  if (!snap) return { ok: false, balance: getWorldBalance(), reason: '未读取到主状态栏金钱数值' };
  const next = setWorldBalance(snap.amount, `从主状态栏同步（${snap.raw}）`, 'system');
  return { ok: true, balance: next, raw: snap.raw };
}

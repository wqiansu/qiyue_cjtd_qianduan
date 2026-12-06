/**
 * 设置中心 —— 菜单下 6 个二级弹窗共用一套外壳。
 *
 * 设计稿 `设计升级/顶栏弹窗-粉白.html#ov-set` 把「外观 / API / 提示词 / 初始化 /
 * 激活监控 / 世界书识别」放在**同一个 964×812 的窗口**里，左侧 212px 分组导航、
 * 右侧内容区、底部一条完成栏；产品是 6 个各自独立的小弹窗，点一项换一个窗，
 * 既记不住自己在哪一层，也没法横向比较。
 *
 * 这里把六个入口接到同一套导航上：任意一项打开的都是这个中心，只是定位到
 * 不同分区。分区归属沿用设计稿的三组（界面 / 接入 / 数据）。
 */
import type { CenterNav, CenterNavGroup } from '../status-bar-init';

export type SettingsPageId = 'appearance' | 'api' | 'prompt' | 'init' | 'monitor' | 'worldbook' | 'world-config' | 'world-apps' | 'tap-console';

/** 四个分组：界面 / 接入 / 数据 / 世界协同（直达世界配置、15 应用分设与 PC 注入台）。 */
export const SETTINGS_GROUPS: CenterNavGroup[] = [
  { t: '界 面', ids: ['appearance'] },
  { t: '接 入', ids: ['api', 'prompt'] },
  { t: '数 据', ids: ['init', 'monitor', 'worldbook'] },
  { t: '世 界', ids: ['world-config', 'world-apps', 'tap-console'] },
];

export const SETTINGS_ITEMS: Record<SettingsPageId, { label: string; icon: string }> = {
  appearance:     { label: '外观', icon: 'fa-solid fa-palette' },
  api:            { label: 'API（统一池）', icon: 'fa-solid fa-key' },
  prompt:         { label: '提示词', icon: 'fa-solid fa-pen-to-square' },
  init:           { label: '初始化与整包', icon: 'fa-solid fa-database' },
  monitor:        { label: '激活监控', icon: 'fa-solid fa-satellite-dish' },
  worldbook:      { label: '世界书识别', icon: 'fa-solid fa-book-open' },
  'world-config': { label: '世界套件配置', icon: 'fa-solid fa-globe' },
  'world-apps':   { label: '15 应用分设', icon: 'fa-solid fa-table-cells-large' },
  'tap-console':  { label: 'PC 注入台', icon: 'fa-solid fa-layer-group' },
};

/** 页脚说明：每个分区讲清「这些改动落在哪」，不用另加文案。 */
const HINTS: Record<SettingsPageId, string> = {
  appearance:     '作用于全界面（含悬浮球、速览卡、注入台与世界平板）；改完立即生效',
  api:            '主面板与世界套件共享同一预设池，存在本地，不随角色卡导出',
  prompt:         '改的是注入给模型的模板，不是角色卡正文',
  init:           '管理初始世界书条目与本地卡册的备份和恢复',
  monitor:        '查看每轮真实触发的世界书条目与关键词',
  worldbook:      '扫描并编辑角色绑定的全部世界书条目',
  'world-config': '跳转至世界套件配置（3 档路由 / 通讯录 / 全局生态 / 后台调度 / 云存档）',
  'world-apps':   '集中查看全部 15 个世界应用的生态归属并一键直达其应用设置',
  'tap-console':  '打开 PC 注入台总控（持续生效 / 楼层嵌入 / 世界书回写）',
};

const registry: Partial<Record<SettingsPageId, () => void>> = {};

/** 各模块加载时把自己的 open 函数登记进来，避免 lib 反向 import 造成环。 */
export function registerCenterPage(id: SettingsPageId, open: () => void): void {
  registry[id] = open;
}

export function gotoSettingsPage(id: SettingsPageId): void {
  if (id === 'world-config') {
    try { (window as any).__th_open_world_settings__?.(); } catch (e) { void e; }
    return;
  }
  if (id === 'world-apps') {
    try { (window as any).__th_open_world_settings__?.('apps'); } catch (e) { void e; }
    return;
  }
  if (id === 'tap-console') {
    try { (window as any).__th_open_tap__?.(); } catch (e) { void e; }
    return;
  }
  const open = registry[id];
  if (open) open();
}

/** 生成传给 openModal2 的 nav 配置。badge 只挂在当前分区上（世界书识别会传条数）。 */
export function centerNav(key: SettingsPageId, extra?: { badge?: string | number }): CenterNav {
  const items: CenterNav['items'] = {};
  (Object.keys(SETTINGS_ITEMS) as SettingsPageId[]).forEach(id => {
    const it = SETTINGS_ITEMS[id];
    items[id] = {
      label: it.label,
      icon: it.icon,
      badge: id === key ? extra?.badge : undefined,
    };
  });
  return {
    key,
    groups: SETTINGS_GROUPS,
    items,
    onGo: (id: string) => gotoSettingsPage(id as SettingsPageId),
    hint: HINTS[key],
  };
}

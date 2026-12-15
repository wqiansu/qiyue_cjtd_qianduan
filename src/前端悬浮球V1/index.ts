// 前端悬浮球V1：状态栏以悬浮球+可拖拽缩放窗口挂在酒馆主页面 body（parent document）。
// 脚本运行在后台 iframe 内，故挂载点、样式复制、数据访问都作用于 window.parent（脚本.mdc 的"独立组件"模式）。
import { createScriptIdDiv, reloadOnChatChange, teleportStyle } from '@util/script';
import { createApp, type App } from 'vue';
import Shell from './Shell.vue';
import './styles/01-legacy-base.css';          // 层 1：历史基座（已剥离废弃 .thm-* 旧地图规则）
import './styles/02-tokens.css';               // 层 2：全表面粉白瓷设计令牌（--pw-* 覆盖 :root 与全部浮层）
import fontCss from './styles/03-fonts.css?raw'; // 层 3：内嵌团圆体子集（"PW Round"）
import './styles/04-panels-and-shell.css';     // 层 4：主模态族 / 悬浮球外壳 / 速览卡 / PC 注入台
import './styles/05-atlas.css';                // 层 5：云海舆图（mk-* 独立命名空间）
import './styles/06-world-apps-and-settings.css'; // 层 6：世界平板外壳 / 20 应用宽屏版式 / 统一设置骨架
import './styles/08-sakura-tablet-evolution.css'; // 层 6b：樱瓷画境平板活态桌面 & 世界演化可视化重构层
import './styles/07-appearance-bindings.css';  // 层 7：外观动态引擎（--ap-* 全表面绑定，最后加载确保最高优先级）
import { RuntimeScope, worldRuntime } from './lib/runtime-scope';
import { disposeWorldAppBridge } from './modules/world/world-app';
import { installTailInjectDisplay } from './lib/world/tail-display';
import { installHScroll } from './lib/world/hscroll';

const SINGLETON_KEY = '__TH_FLOATING_V1_RUNTIME__';

console.info('[前端悬浮球V1] 入口产物已执行');

$(() => {
  const parentWin = (() => {
    try { return (window.parent && window.parent !== window && window.parent.document) ? window.parent : window; }
    catch { return window; }
  })();
  const parentDoc = parentWin.document;

  // 宿主级全局单例保护：若全局脚本与卡内脚本同时启用或异常热重载，先销毁旧实例再挂载新实例
  try {
    (parentWin as any)[SINGLETON_KEY]?.dispose?.();
  } catch (e) { void e; }

  const hostScope = new RuntimeScope('floating-host');
  let app: App | null = null;
  let $mount: JQuery<HTMLElement> | null = null;
  let styleHandle: { destroy: () => void } | null = null;
  let tailDisplayCleanup: (() => void) | null = null;
  let hscrollCleanup: (() => void) | null = null;
  let disposed = false;

  const disposeAll = (removeFonts = false) => {
    if (disposed) return;
    disposed = true;
    hostScope.dispose();
    try { worldRuntime.dispose(); } catch (e) { void e; }
    try { disposeWorldAppBridge(); } catch (e) { void e; }
    try { app?.unmount(); } catch (e) { void e; }
    try { $mount?.remove(); } catch (e) { void e; }
    try { styleHandle?.destroy(); } catch (e) { void e; }
    try { tailDisplayCleanup?.(); } catch (e) { void e; }
    try { hscrollCleanup?.(); } catch (e) { void e; }
    if (removeFonts) {
      try { parentDoc.getElementById('th-fonts-v1')?.remove(); } catch (e) { void e; }
    }
    try {
      if ((parentWin as any)[SINGLETON_KEY] === runtimeHandle) delete (parentWin as any)[SINGLETON_KEY];
    } catch (e) { void e; }
    app = null;
    $mount = null;
    styleHandle = null;
    tailDisplayCleanup = null;
    hscrollCleanup = null;
  };
  const runtimeHandle = { dispose: () => disposeAll(false) };
  try { (parentWin as any)[SINGLETON_KEY] = runtimeHandle; } catch (e) { void e; }

  try {
    hostScope.external(reloadOnChatChange());
    try {
      const sid = getScriptId();
      if (sid) parentDoc.querySelectorAll(`[script_id="${sid}"]`).forEach(el => el.remove());
      parentDoc.querySelectorAll('[data-th-portal="1"], .th-review-edit-modal').forEach(el => el.remove());
    } catch { /* ignore */ }
    try {
      if (fontCss && !parentDoc.getElementById('th-fonts-v1')) {
        const fontStyle = parentDoc.createElement('style');
        fontStyle.id = 'th-fonts-v1';
        fontStyle.textContent = fontCss;
        parentDoc.head?.appendChild(fontStyle);
      }
    } catch { /* ignore */ }
    styleHandle = teleportStyle($('head', parentDoc));
    app = createApp(Shell);
    $mount = createScriptIdDiv().appendTo($('body', parentDoc)) as JQuery<HTMLElement>;
    app.mount($mount[0]);
    console.info('[前端悬浮球V1] 已挂载到酒馆主页面');
    tailDisplayCleanup = installTailInjectDisplay();
    hscrollCleanup = installHScroll(parentDoc);
  } catch (e) {
    console.error('[前端悬浮球V1] 加载失败：', e);
  }

  $(window).on('pagehide', () => disposeAll(true));
});

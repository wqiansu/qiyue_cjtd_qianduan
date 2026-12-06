// 前端悬浮球V1：状态栏以悬浮球+可拖拽缩放窗口挂在酒馆主页面 body（parent document）。
// 脚本运行在后台 iframe 内，故挂载点、样式复制、数据访问都作用于 window.parent（脚本.mdc 的"独立组件"模式）。
import { createScriptIdDiv, reloadOnChatChange, teleportStyle } from '@util/script';
import { createApp, type App } from 'vue';
import Shell from './Shell.vue';
import './styles/01-legacy-base.css';          // 层 1：历史基座（已剥离废弃 .thm-* 旧地图规则）
import './styles/02-tokens.css';               // 层 2：全表面粉白瓷设计令牌（--pw-* 覆盖 :root 与全部浮层）
import './styles/03-fonts.css';                // 层 3：内嵌团圆体子集（"PW Round"，断网可用）
import './styles/04-panels-and-shell.css';     // 层 4：主模态族 / 悬浮球外壳 / 速览卡 / PC 注入台
import './styles/05-atlas.css';                // 层 5：云海舆图（mk-* 独立命名空间）
import './styles/06-world-apps-and-settings.css'; // 层 6：世界平板外壳 / 20 应用宽屏版式 / 统一设置骨架
import './styles/08-sakura-tablet-evolution.css'; // 层 6b：樱瓷画境平板活态桌面 & 世界演化可视化重构层
import './styles/07-appearance-bindings.css';  // 层 7：外观动态引擎（--ap-* 全表面绑定，最后加载确保最高优先级）
import { RuntimeScope, worldRuntime } from './lib/runtime-scope';
import { disposeWorldAppBridge } from './modules/world/world-app';
import { installTailInjectDisplay } from './lib/world/tail-display';
import { installHScroll } from './lib/world/hscroll';

console.info('[前端悬浮球V1] 入口产物已执行');

$(() => {
  const hostScope = new RuntimeScope('floating-host');
  let app: App | null = null;
  let $mount: JQuery<HTMLElement> | null = null;
  let styleHandle: { destroy: () => void } | null = null;
  let tailDisplayCleanup: (() => void) | null = null;
  let hscrollCleanup: (() => void) | null = null;

  try {
    // 聊天切换后重载整个脚本，清除当前聊天相关的临时状态和 DOM；句柄注册到 hostScope 防卸载泄漏。
    hostScope.external(reloadOnChatChange());
    app = createApp(Shell);
    // 挂载到酒馆主页面 body，position: fixed 让悬浮球/面板始终漂浮在视口上
    $mount = createScriptIdDiv().appendTo($('body', window.parent.document)) as JQuery<HTMLElement>;
    app.mount($mount[0]);
    console.info('[前端悬浮球V1] 已挂载到酒馆主页面');
    // 把本脚本 iframe head 内 webpack 注入的样式复制到主页面 head（包括 status-bar.css 与 Shell.vue 的 scoped 样式）。
    styleHandle = teleportStyle($('head', window.parent.document));
    tailDisplayCleanup = installTailInjectDisplay();
    /* 各 app 的分区条被压成单行横滑后，鼠标没有横向滚轮 —— 滚轮转横滚 + 拖拽
       统一在 document 上委托一次（app 的 innerHTML 反复重建也不会掉）。 */
    hscrollCleanup = installHScroll(window.parent.document);
  } catch (e) {
    console.error('[前端悬浮球V1] 加载失败：', e);
  }

  $(window).on('pagehide', () => {
    hostScope.dispose();
    try {
      worldRuntime.dispose();
    } catch (e) {
      void e;
    }
    try {
      disposeWorldAppBridge();
    } catch (e) {
      void e;
    }
    try {
      app?.unmount();
    } catch (e) {
      void e;
    }
    try {
      $mount?.remove();
    } catch (e) {
      void e;
    }
    try {
      styleHandle?.destroy();
    } catch (e) {
      void e;
    }
    try {
      tailDisplayCleanup?.();
    } catch (e) {
      void e;
    }
    try {
      hscrollCleanup?.();
    } catch (e) {
      void e;
    }
    app = null;
    $mount = null;
    styleHandle = null;
    tailDisplayCleanup = null;
    hscrollCleanup = null;
  });
});

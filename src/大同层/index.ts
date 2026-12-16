/**
 * 大同层（《此间天地》伪 0 层沉浸式同层大前端）主入口
 *
 * 架构：
 *   - 宿主级单例保护（__DTC_DATONGCENG_RUNTIME__），重复加载/热重载前先完整清理旧实例；
 *   - 宿主页独立挂载 44×44px 兜底逃生按钮（极端异常时也可一键恢复原生 #chat）；
 *   - 挂载 TheaterShell.vue（爱心情书封面 + 左画右书精装轻卡片剧场 + 48px 隐形工具细轨 + 注入台 V2 + Ctrl+K 命令面板）。
 */

import { createScriptIdDiv, reloadOnChatChange, teleportStyle } from '@util/script';
import { createApp, type App } from 'vue';
import './styles/dtc-tokens.css';
import './styles/dtc-theater-chat.css';
import './styles/dtc-v1-suite-theme.css';
import './styles/dtc-world-tablet-theme.css';
import TheaterShell from './components/TheaterShell.vue';

const SINGLETON_KEY = '__DTC_DATONGCENG_RUNTIME__';

console.info('[大同层] 入口产物已执行');

$(() => {
  const parentWin = (() => {
    try {
      return window.parent && window.parent !== window && window.parent.document ? window.parent : window;
    } catch {
      return window;
    }
  })();
  const parentDoc = parentWin.document;

  try {
    (parentWin as any)[SINGLETON_KEY]?.dispose?.();
  } catch {
    /* ignore */
  }

  let app: App | null = null;
  let $mount: JQuery<HTMLElement> | null = null;
  let styleHandle: { destroy: () => void } | null = null;
  let headStyleObserver: MutationObserver | null = null;
  let asyncStyleEl: HTMLStyleElement | null = null;
  let chatReloadOff: { stop?: () => void } | null = null;
  let disposed = false;

  const emergencyRestoreHost = () => {
    try {
      const html = parentDoc.documentElement;
      html.removeAttribute('data-dtc-cover');
      html.classList.remove('dtc-theater-on', 'dtc-pure-viewport', 'dtc-pure-reading', 'dtc-st-drawer-open', 'dtc-narrow');
      for (const id of ['chat', 'form_sheld', 'send_form']) {
        const el = parentDoc.getElementById(id);
        if (el) {
          el.removeAttribute('data-dtc-hidden');
          el.removeAttribute('inert');
          (el as any).inert = false;
        }
      }
    } catch {
      /* ignore */
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    try {
      chatReloadOff?.stop?.();
    } catch {
      /* ignore */
    }
    try {
      app?.unmount();
    } catch {
      /* ignore */
    }
    try {
      $mount?.remove();
    } catch {
      /* ignore */
    }
    try {
      headStyleObserver?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      asyncStyleEl?.remove();
    } catch {
      /* ignore */
    }
    try {
      styleHandle?.destroy();
    } catch {
      /* ignore */
    }
    emergencyRestoreHost();
    try {
      if ((parentWin as any)[SINGLETON_KEY] === handle) delete (parentWin as any)[SINGLETON_KEY];
    } catch {
      /* ignore */
    }
    app = null;
    $mount = null;
    styleHandle = null;
    headStyleObserver = null;
    asyncStyleEl = null;
  };

  const handle = { dispose, emergencyRestoreHost };
  try {
    (parentWin as any)[SINGLETON_KEY] = handle;
  } catch {
    /* ignore */
  }

  try {
    chatReloadOff = reloadOnChatChange();
    try {
      const sid = getScriptId();
      if (sid) parentDoc.querySelectorAll(`[script_id="${sid}"]`).forEach(el => el.remove());
    } catch {
      /* ignore */
    }
    styleHandle = teleportStyle($('head', parentDoc));

    // 阶段 3 按需分包：监听异步 chunk 注入到隐藏 iframe <head> 的 <style>，实时转发到酒馆宿主页
    if (parentDoc !== document && document.head) {
      const sid = (() => {
        try {
          return getScriptId();
        } catch {
          return '';
        }
      })();
      const ensureAsyncStyle = () => {
        if (!asyncStyleEl) {
          asyncStyleEl = parentDoc.createElement('style');
          if (sid) asyncStyleEl.setAttribute('script_id', sid);
          asyncStyleEl.setAttribute('data-dtc-async-styles', '1');
          parentDoc.head.appendChild(asyncStyleEl);
        }
        return asyncStyleEl;
      };
      const flushIframeStyles = () => {
        const nodes = Array.from(document.head.querySelectorAll('style'));
        if (!nodes.length) return;
        const targetStyle = ensureAsyncStyle();
        for (const node of nodes) {
          const css = (node.textContent || '').split(String.fromCharCode(0xfeff)).join('');
          if (css.trim()) targetStyle.appendChild(parentDoc.createTextNode(`\n${css}`));
          try {
            node.remove();
          } catch {
            /* ignore */
          }
        }
      };
      headStyleObserver = new MutationObserver(() => flushIframeStyles());
      headStyleObserver.observe(document.head, { childList: true, subtree: true });
      flushIframeStyles();
    }

    app = createApp(TheaterShell);
    $mount = createScriptIdDiv().appendTo($('body', parentDoc)) as JQuery<HTMLElement>;
    app.mount($mount[0]);
    console.info('[大同层] 爱心情书与沉浸剧场已挂载到酒馆主页面');
  } catch (e) {
    console.error('[大同层] 启动失败，已自动恢复酒馆原生界面：', e);
    dispose();
  }

  $(window).on('pagehide', () => dispose());
});

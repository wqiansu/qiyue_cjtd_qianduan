/**
 * 《此间天地》大同层 · 固定入口热更新加载器（GitHub Pages + 多 CDN 自动降级）
 *
 * 玩家在「酒馆助手 → 脚本库 → 当前角色卡 → 角色脚本」中只需粘贴 1 行并启用：
 *   import 'https://wqiansu.github.io/qiyue_cjtd_qianduan/loader.js';
 *
 * 发版或回滚时，作者只需修改下方 VERSION（对应 Git tag）并推送即可，玩家无需修改导入地址。
 */

const OWNER = 'wqiansu';
const REPO = 'qiyue_cjtd_qianduan';
const VERSION = 'v2.0.0';
const ENTRY_PATH = 'release/datongceng/fullscreen.mjs';
const TIMEOUT_MS = 12000;

function emergencyRestoreHost() {
  try {
    const parentWin = window.parent && window.parent !== window && window.parent.document ? window.parent : window;
    const doc = parentWin.document;
    const html = doc.documentElement;
    html.removeAttribute('data-dtc-cover');
    html.classList.remove('dtc-theater-on', 'dtc-pure-viewport', 'dtc-pure-reading', 'dtc-st-drawer-open', 'dtc-narrow');
    for (const id of ['chat', 'form_sheld', 'send_form']) {
      const el = doc.getElementById(id);
      if (el) {
        el.removeAttribute('data-dtc-hidden');
        el.removeAttribute('inert');
        el.inert = false;
      }
    }
  } catch {
    /* ignore */
  }
}

function buildCandidateUrls() {
  const urls = [
    `https://testingcf.jsdelivr.net/gh/${OWNER}/${REPO}@${VERSION}/${ENTRY_PATH}`,
    `https://fastly.jsdelivr.net/gh/${OWNER}/${REPO}@${VERSION}/${ENTRY_PATH}`,
    `https://cdn.jsdelivr.net/gh/${OWNER}/${REPO}@${VERSION}/${ENTRY_PATH}`,
  ];
  try {
    const relative = new URL(`./${ENTRY_PATH}?v=${encodeURIComponent(VERSION)}`, import.meta.url).href;
    if (/^https?:\/\//i.test(relative) && !urls.includes(relative)) {
      urls.push(relative);
    }
  } catch {
    /* ignore */
  }
  return urls;
}

function importWithTimeout(url, timeoutMs) {
  let timer = 0;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`加载超时（>${timeoutMs}ms）`)), timeoutMs);
  });
  return Promise.race([
    import(/* webpackIgnore: true */ url).finally(() => clearTimeout(timer)),
    timeoutPromise,
  ]);
}

async function bootDatongceng() {
  const candidates = buildCandidateUrls();
  const errors = [];

  for (const url of candidates) {
    try {
      await importWithTimeout(url, TIMEOUT_MS);
      console.info(`[大同层 loader] 已通过 ${url} 启动（${VERSION}）`);
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${url} -> ${msg}`);
      console.warn(`[大同层 loader] 源不可用，尝试下一备源：${url}`, err);
    }
  }

  emergencyRestoreHost();
  console.error('[大同层 loader] 全部 CDN/备源均加载失败，已自动恢复酒馆原生聊天界面：\n' + errors.join('\n'));
  try {
    if (typeof globalThis.toastr?.warning === 'function') {
      globalThis.toastr.warning('《此间天地》大同层外链加载超时，已保留酒馆原生聊天界面，可刷新或检查网络后重试。', '大同层加载提示');
    }
  } catch {
    /* ignore */
  }
}

void bootDatongceng();

// ============================================================================
// local-gallery-modal.ts — 本地角色图库管理与一键建文件夹面板（Modal 2）
// ============================================================================
import { esc, escAttr, qs2 } from '../lib/dom-utils';
import { openModal2, getCurrentStatusData, renderCurrent } from '../lib/status-bar-bridge';
import { thConfirm } from '../lib/world/ui-kit';
import {
  getLocalGalleryConfig,
  saveLocalGalleryConfig,
  getLocalGalleryState,
  initLocalGallery,
  supportsDirectoryPicker,
  pickLocalGalleryDirectory,
  regrantPickedDirectoryPermission,
  buildCharacterFolderStructure,
  clearLocalThumbCache,
  listScannedLocalCharacters,
  type LocalGalleryMode,
} from '../lib/local-gallery';
import { openGalleryModal } from './npc-detail';

let _lgSearch = '';
let _lgBusy = false;

function collectCurrentNpcNames(): string[] {
  const data = getCurrentStatusData();
  const npcs = data?.['NPC'];
  if (!npcs || typeof npcs !== 'object') return [];
  return Object.keys(npcs).filter(k => !k.startsWith('$') && !k.startsWith('_'));
}

function buildModalHtml(): string {
  const cfg = getLocalGalleryConfig();
  const st = getLocalGalleryState();
  const scanned = listScannedLocalCharacters();
  const canPick = supportsDirectoryPicker();
  const q = _lgSearch.trim().toLowerCase();
  const visibleChars = q
    ? scanned.filter(c => c.folder.toLowerCase().includes(q) || c.primaryName.toLowerCase().includes(q))
    : scanned;

  const isFreshUnconfigured = !st.scanning && st.folderCount === 0 && cfg.mode === 'st_images' && !!st.lastError;
  const statusText = st.scanning
    ? '<span style="color:#a85a12;font-weight:700;">正在扫描本地图片…</span>'
    : isFreshUnconfigured
      ? '<span style="color:#6b516e;font-weight:700;">尚未接入本地图库目录：推荐点击下方「选择本地图片文件夹」直接加载硬盘立绘；如果是空文件夹，可点「一键构建角色文件夹」自动建好各角色子目录。</span>'
      : st.lastError
        ? `<span style="color:#b82f58;font-weight:700;">${esc(st.lastError)}</span>`
        : `<span style="color:#186f4e;font-weight:700;">已识别 ${st.folderCount} 个角色目录 · 共 ${st.imageCount} 张图 · 已缓存 ${st.thumbCachedCount} 张轻量化缩略图</span>`;

  const charGrid = visibleChars.length
    ? visibleChars.map(c => {
        const cleanNpc = c.folder.replace(/^\d+/, '').trim();
        const canOpenGallery = cleanNpc && cleanNpc.toLowerCase() !== 'user';
        return `
        <button type="button" class="th-lg-char-card" data-lg-npc="${escAttr(canOpenGallery ? cleanNpc : '')}" ${canOpenGallery ? '' : 'disabled'} title="${canOpenGallery ? `点击打开「${escAttr(cleanNpc)}」画廊` : '主角目录（用于主角立绘）'}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--pw-surface,rgba(255,255,255,.96));border:1px solid var(--pw-line,rgba(244,218,236,.92));font-size:12px;text-align:left;cursor:${canOpenGallery ? 'pointer' : 'default'};">
          <div style="min-width:0;display:flex;flex-direction:column;gap:2px;">
            <b style="color:var(--pw-ink,#3c263a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.folder)}</b>
            <span style="font-size:11px;color:var(--pw-muted,#6b516e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">主图：${esc(c.primaryName)}</span>
          </div>
          <span style="flex:none;font-size:11px;font-weight:800;padding:1px 7px;border-radius:999px;background:var(--pw-accent-soft,rgba(255,232,244,.95));color:var(--pw-accent-ink,#a52d4e);">${c.count} 张</span>
        </button>`;
      }).join('')
    : `<div style="font-size:12px;color:var(--pw-muted,#6b516e);padding:8px 2px;">${q ? '没有匹配的角色目录。' : '暂无已扫描的角色图片目录。'}</div>`;

  return `
    <div class="th-lg-wrap" style="display:flex;flex-direction:column;gap:12px;color:var(--pw-ink,#3c263a);height:100%;min-height:0;">
      <div style="padding:12px 14px;border-radius:var(--ap-r-card,14px);background:var(--pw-accent-soft,rgba(255,240,248,.92));border:1px solid var(--pw-line,rgba(255,208,230,.9));display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
          <div style="font-size:13px;font-weight:800;color:var(--pw-accent-ink,#a52d4e);">当前来源：${esc(st.rootLabel || '未配置')}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${st.needsPermission ? '<button type="button" class="th-btn-primary th-lg-regrant" style="padding:5px 12px;border-radius:999px;font-size:12px;cursor:pointer;">重新授权目录</button>' : ''}
            <button type="button" class="th-btn-sm th-lg-rescan" style="padding:5px 12px;border-radius:999px;font-size:12px;cursor:pointer;"><i class="fa-solid fa-rotate"></i> 刷新扫描</button>
          </div>
        </div>
        <div style="font-size:12px;line-height:1.55;">${statusText}</div>
      </div>

      <div style="padding:12px 14px;border-radius:var(--ap-r-card,14px);background:var(--pw-surface,rgba(255,255,255,.94));border:1px solid var(--pw-line,rgba(255,220,236,.9));display:flex;flex-direction:column;gap:10px;">
        <div style="font-size:12.5px;font-weight:800;color:var(--pw-accent-ink,#a52d4e);">读取模式与路径设置</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;padding:6px 11px;border-radius:999px;border:1px solid var(--pw-line,rgba(244,210,230,.95));background:${cfg.mode === 'st_images' ? 'var(--pw-accent-soft,rgba(255,232,242,.95))' : 'var(--pw-surface,#fff)'};">
            <input type="radio" name="th-lg-mode" value="st_images" ${cfg.mode === 'st_images' ? 'checked' : ''} />
            <span>酒馆静态目录（免授权秒开）</span>
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;padding:6px 11px;border-radius:999px;border:1px solid var(--pw-line,rgba(244,210,230,.95));background:${cfg.mode === 'dir_picker' ? 'var(--pw-accent-soft,rgba(255,232,242,.95))' : 'var(--pw-surface,#fff)'};">
            <input type="radio" name="th-lg-mode" value="dir_picker" ${cfg.mode === 'dir_picker' ? 'checked' : ''} ${canPick ? '' : 'disabled'} />
            <span>浏览器任选本地目录（推荐）</span>
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;padding:6px 11px;border-radius:999px;border:1px solid var(--pw-line,rgba(244,210,230,.95));background:${cfg.mode === 'off' ? 'rgba(244,240,248,.95)' : 'var(--pw-surface,#fff)'};">
            <input type="radio" name="th-lg-mode" value="off" ${cfg.mode === 'off' ? 'checked' : ''} />
            <span>关闭本地自动加载</span>
          </label>
        </div>

        ${cfg.mode === 'st_images' ? `
        <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--pw-muted,#6b516e);">
            <span>酒馆 <code>user/images/</code> 下子目录名（需含索引清单，默认 <code>生图人物</code>）</span>
            <input type="text" class="th-input th-lg-stpath" value="${escAttr(cfg.stBasePath)}" placeholder="例如：生图人物" style="padding:7px 10px;border-radius:9px;" />
          </label>
          <button type="button" class="th-btn-primary th-lg-save-path" style="height:34px;padding:0 14px;border-radius:9px;font-size:12px;font-weight:700;cursor:pointer;">保存并重扫</button>
        </div>` : ''}

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-top:4px;border-top:1px dashed var(--pw-line,rgba(240,214,232,.9));">
          <button type="button" class="th-btn-sm th-lg-pick-dir" ${canPick ? '' : 'disabled'} style="padding:6px 13px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;">
            <i class="fa-solid fa-folder-open"></i> 选择本地图片文件夹
          </button>
          <button type="button" class="th-btn-primary th-lg-build-dirs" ${canPick ? '' : 'disabled'} style="padding:6px 13px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;">
            <i class="fa-solid fa-folder-plus"></i> 一键构建角色文件夹结构
          </button>
          <button type="button" class="th-btn-sm th-lg-clear-cache" style="padding:6px 12px;border-radius:999px;font-size:12px;cursor:pointer;margin-left:auto;">
            <i class="fa-solid fa-broom"></i> 清理缩略图缓存
          </button>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;font-size:12px;color:var(--pw-muted,#6b516e);">
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" class="th-lg-gallery-all" ${cfg.includeOthersInGallery ? 'checked' : ''} />
            <span>文件夹其余图片自动加入该角色画廊（按需加载）</span>
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;">
            <span>缩略图清晰度</span>
            <select class="th-input th-lg-thumbpx" style="padding:3px 8px;border-radius:8px;font-size:12px;">
              <option value="320" ${cfg.thumbMaxPx === 320 ? 'selected' : ''}>320px（极速省内存）</option>
              <option value="480" ${cfg.thumbMaxPx === 480 ? 'selected' : ''}>480px（推荐清晰）</option>
              <option value="720" ${cfg.thumbMaxPx === 720 ? 'selected' : ''}>720px（高清立绘）</option>
            </select>
          </label>
        </div>
      </div>

      <div style="padding:12px 14px;border-radius:var(--ap-r-card,14px);background:var(--pw-surface,rgba(255,255,255,.94));border:1px solid var(--pw-line,rgba(255,220,236,.9));display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:170px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
          <div style="font-size:12.5px;font-weight:800;color:var(--pw-accent-ink,#a52d4e);">已识别角色目录（点角色可直达画廊）</div>
          <input id="th-lg-search-input" type="search" class="th-input th-lg-search" value="${escAttr(_lgSearch)}" placeholder="筛选角色文件夹…" style="width:180px;padding:4px 10px;border-radius:999px;font-size:12px;" />
        </div>
        <div class="th-lg-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px;flex:1 1 auto;min-height:120px;overflow-y:auto;align-content:start;">
          ${charGrid}
        </div>
      </div>

      <div style="font-size:11.5px;line-height:1.6;color:var(--pw-muted,#6b516e);">
        防卡说明：原图会自动压缩为轻量化缩略图并缓存在浏览器本地，再次打开秒显不卡顿；仅在点击「查看大图」时按需加载原图。
      </div>
    </div>
  `;
}

export function openLocalGalleryModal(replace = false): void {
  const prevSearch = qs2<HTMLInputElement>('#th-lg-search-input');
  const hadFocus = replace && !!prevSearch && prevSearch.ownerDocument.activeElement === prevSearch;
  const cStart = hadFocus ? prevSearch.selectionStart : null;
  const cEnd = hadFocus ? prevSearch.selectionEnd : null;

  const title = '<i class="fa-solid fa-images"></i> 本地角色图库与目录管理';
  openModal2(title, buildModalHtml(), {
    maxWidth: '760px',
    replace,
    revive: () => openLocalGalleryModal(true),
  });

  const body = qs2('.th-modal-body-2');
  if (!body) return;
  if (hadFocus) {
    const ns = body.querySelector<HTMLInputElement>('#th-lg-search-input');
    if (ns) {
      ns.focus({ preventScroll: true });
      if (cStart !== null && cEnd !== null) { try { ns.setSelectionRange(cStart, cEnd); } catch { /* ignore */ } }
    }
  }
  const npcNames = collectCurrentNpcNames();

  const persistUnsavedPath = () => {
    const inp = body.querySelector<HTMLInputElement>('.th-lg-stpath');
    if (inp) saveLocalGalleryConfig({ stBasePath: inp.value });
  };

  const refreshAll = async () => {
    if (_lgBusy) return;
    _lgBusy = true;
    try {
      await initLocalGallery(npcNames);
      renderCurrent();
      openLocalGalleryModal(true);
    } finally {
      _lgBusy = false;
    }
  };

  let searchTimer: number | null = null;
  let composing = false;
  const searchEl = body.querySelector<HTMLInputElement>('#th-lg-search-input');
  searchEl?.addEventListener('compositionstart', () => { composing = true; });
  searchEl?.addEventListener('compositionend', e => {
    composing = false;
    _lgSearch = (e.target as HTMLInputElement).value;
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => openLocalGalleryModal(true), 100);
  });
  searchEl?.addEventListener('input', e => {
    if (composing || (e as InputEvent).isComposing) return;
    _lgSearch = (e.target as HTMLInputElement).value;
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => openLocalGalleryModal(true), 160);
  });

  body.querySelectorAll('.th-lg-char-card').forEach(btn => {
    btn.addEventListener('click', () => {
      const npc = btn.getAttribute('data-lg-npc') || '';
      if (npc) openGalleryModal(npc);
    });
  });

  body.querySelectorAll('input[name="th-lg-mode"]').forEach(el => {
    el.addEventListener('change', () => {
      persistUnsavedPath();
      const mode = (el as HTMLInputElement).value as LocalGalleryMode;
      saveLocalGalleryConfig({ mode });
      void refreshAll();
    });
  });

  body.querySelector('.th-lg-save-path')?.addEventListener('click', () => {
    const val = (body.querySelector('.th-lg-stpath') as HTMLInputElement | null)?.value || '';
    saveLocalGalleryConfig({ mode: 'st_images', stBasePath: val });
    toastr?.success?.(`已切换酒馆图片目录为「${val.trim() || '根目录'}」`);
    void refreshAll();
  });

  body.querySelector('.th-lg-gallery-all')?.addEventListener('change', e => {
    saveLocalGalleryConfig({ includeOthersInGallery: (e.target as HTMLInputElement).checked });
    renderCurrent();
  });

  body.querySelector('.th-lg-thumbpx')?.addEventListener('change', e => {
    persistUnsavedPath();
    const px = Number((e.target as HTMLSelectElement).value) || 480;
    saveLocalGalleryConfig({ thumbMaxPx: px });
    void refreshAll();
  });

  body.querySelector('.th-lg-rescan')?.addEventListener('click', () => {
    void refreshAll().then(() => toastr?.success?.('本地图库扫描完成'));
  });

  body.querySelector('.th-lg-regrant')?.addEventListener('click', async () => {
    if (_lgBusy) return;
    _lgBusy = true;
    try {
      const ok = await regrantPickedDirectoryPermission(npcNames);
      if (ok) { toastr?.success?.('目录权限已恢复并完成扫描'); renderCurrent(); }
      else toastr?.warning?.('未获得目录读取权限');
      openLocalGalleryModal(true);
    } finally {
      _lgBusy = false;
    }
  });

  body.querySelector('.th-lg-pick-dir')?.addEventListener('click', async () => {
    if (_lgBusy) return;
    _lgBusy = true;
    try {
      const st = await pickLocalGalleryDirectory(npcNames);
      toastr?.success?.(`已绑定本地目录，识别 ${st.folderCount} 位角色、共 ${st.imageCount} 张图`);
      renderCurrent();
      openLocalGalleryModal(true);
    } catch (err) {
      if ((err as any)?.name !== 'AbortError') {
        toastr?.error?.(`目录选择失败：${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      _lgBusy = false;
    }
  });

  body.querySelector('.th-lg-build-dirs')?.addEventListener('click', async () => {
    if (_lgBusy) return;
    const ok = await thConfirm({
      title: '一键构建角色文件夹结构',
      message: `将在所选本地目录下自动创建「00user」及全部角色子目录（已存在的文件夹会安全保留，绝不覆盖文件），确定继续？`,
      confirmText: '开始构建',
      cancelText: '取消',
    });
    if (!ok) return;
    _lgBusy = true;
    try {
      const res = await buildCharacterFolderStructure(npcNames);
      if (res.created.length) {
        toastr?.success?.(`已在「${res.rootName}」新建 ${res.created.length} 个角色文件夹（保留原有 ${res.existed.length} 个）`);
      } else {
        toastr?.info?.(`「${res.rootName}」下全部角色文件夹均已齐全（共 ${res.existed.length} 个）`);
      }
      _lgBusy = false;
      await refreshAll();
    } catch (err) {
      _lgBusy = false;
      if ((err as any)?.name !== 'AbortError') {
        toastr?.error?.(`创建文件夹失败：${err instanceof Error ? err.message : String(err)}`);
      }
    }
  });

  body.querySelector('.th-lg-clear-cache')?.addEventListener('click', async () => {
    if (_lgBusy) return;
    const ok = await thConfirm({
      title: '清理缩略图缓存',
      message: '将清空浏览器内缓存的压缩缩略图（不会删除硬盘原图），下次浏览时自动按需重建，确定继续？',
      confirmText: '确认清理',
      cancelText: '取消',
      danger: true,
    });
    if (!ok) return;
    _lgBusy = true;
    try {
      await clearLocalThumbCache();
      toastr?.info?.('缩略图缓存已清空，将在下次显示时按需重建');
    } finally {
      _lgBusy = false;
    }
    await refreshAll();
  });
}

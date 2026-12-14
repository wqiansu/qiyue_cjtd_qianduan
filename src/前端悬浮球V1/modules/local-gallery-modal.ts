// ============================================================================
// local-gallery-modal.ts — 本地角色图库管理与一键建文件夹面板（Modal 2）
// ============================================================================
import { esc, escAttr, qs2 } from '../lib/dom-utils';
import { openModal2, getCurrentStatusData, renderCurrent } from '../lib/status-bar-bridge';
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

  const statusText = st.scanning
    ? '<span style="color:#c47a2b;font-weight:700;">正在扫描本地图片...</span>'
    : st.lastError
      ? `<span style="color:#d1436a;font-weight:700;">${esc(st.lastError)}</span>`
      : `<span style="color:#1f8a62;font-weight:700;">已识别 ${st.folderCount} 个角色目录 · 共 ${st.imageCount} 张图 · 已缓存 ${st.thumbCachedCount} 张 WebP 缩略图</span>`;

  const charGrid = scanned.length
    ? scanned.map(c => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.94);border:1px solid rgba(244,218,236,.92);font-size:12px;">
          <div style="min-width:0;display:flex;flex-direction:column;gap:2px;">
            <b style="color:#5c3f58;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.folder)}</b>
            <span style="font-size:11px;color:#8e7292;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">主图：${esc(c.primaryName)}</span>
          </div>
          <span style="flex:none;font-size:11px;font-weight:800;padding:1px 7px;border-radius:999px;background:rgba(255,232,244,.95);color:#c74f82;">${c.count} 张</span>
        </div>
      `).join('')
    : '<div style="font-size:12px;color:#937996;padding:6px 2px;">暂无已扫描的角色图片目录。</div>';

  return `
    <div class="th-lg-wrap" style="display:flex;flex-direction:column;gap:14px;color:#4a3346;">
      <div style="padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,rgba(255,240,248,.92),rgba(242,244,255,.86));border:1px solid rgba(255,208,230,.9);display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
          <div style="font-size:13px;font-weight:800;color:#c94d7f;">当前来源：${esc(st.rootLabel || '未配置')}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${st.needsPermission ? '<button type="button" class="th-btn-primary th-lg-regrant" style="padding:5px 12px;border-radius:999px;font-size:12px;cursor:pointer;">重新授权目录</button>' : ''}
            <button type="button" class="th-btn-sm th-lg-rescan" style="padding:5px 12px;border-radius:999px;font-size:12px;cursor:pointer;"><i class="fa-solid fa-rotate"></i> 刷新扫描</button>
          </div>
        </div>
        <div style="font-size:12px;">${statusText}</div>
      </div>

      <div style="padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.92);border:1px solid rgba(255,220,236,.9);display:flex;flex-direction:column;gap:10px;">
        <div style="font-size:12.5px;font-weight:800;color:#b84878;">读取模式与路径设置</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;padding:6px 11px;border-radius:999px;border:1px solid rgba(244,210,230,.95);background:${cfg.mode === 'st_images' ? 'rgba(255,232,242,.95)' : '#fff'};">
            <input type="radio" name="th-lg-mode" value="st_images" ${cfg.mode === 'st_images' ? 'checked' : ''} />
            <span>酒馆静态目录（免授权秒开）</span>
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;padding:6px 11px;border-radius:999px;border:1px solid rgba(244,210,230,.95);background:${cfg.mode === 'dir_picker' ? 'rgba(255,232,242,.95)' : '#fff'};">
            <input type="radio" name="th-lg-mode" value="dir_picker" ${cfg.mode === 'dir_picker' ? 'checked' : ''} ${canPick ? '' : 'disabled'} />
            <span>浏览器任选本地目录</span>
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;padding:6px 11px;border-radius:999px;border:1px solid rgba(244,210,230,.95);background:${cfg.mode === 'off' ? 'rgba(244,240,248,.95)' : '#fff'};">
            <input type="radio" name="th-lg-mode" value="off" ${cfg.mode === 'off' ? 'checked' : ''} />
            <span>关闭本地自动加载</span>
          </label>
        </div>

        <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#6f5572;">
            <span>酒馆 <code>user/images/</code> 下子目录名（默认 <code>生图人物</code>，可修改）</span>
            <input type="text" class="th-input th-lg-stpath" value="${escAttr(cfg.stBasePath)}" placeholder="例如：生图人物" style="padding:7px 10px;border-radius:9px;" />
          </label>
          <button type="button" class="th-btn-primary th-lg-save-path" style="height:34px;padding:0 14px;border-radius:9px;font-size:12px;font-weight:700;cursor:pointer;">保存并重扫</button>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-top:4px;border-top:1px dashed rgba(240,214,232,.9);">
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

        <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;font-size:12px;color:#6f5572;">
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" class="th-lg-gallery-all" ${cfg.includeOthersInGallery ? 'checked' : ''} />
            <span>文件夹其余图片自动加入该角色画廊（懒加载）</span>
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;">
            <span>缩略图最长边</span>
            <select class="th-input th-lg-thumbpx" style="padding:3px 8px;border-radius:8px;font-size:12px;">
              <option value="320" ${cfg.thumbMaxPx === 320 ? 'selected' : ''}>320px（极速省内存）</option>
              <option value="480" ${cfg.thumbMaxPx === 480 ? 'selected' : ''}>480px（推荐清晰）</option>
              <option value="720" ${cfg.thumbMaxPx === 720 ? 'selected' : ''}>720px（高清立绘）</option>
            </select>
          </label>
        </div>
      </div>

      <div style="padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.92);border:1px solid rgba(255,220,236,.9);display:flex;flex-direction:column;gap:8px;">
        <div style="font-size:12.5px;font-weight:800;color:#b84878;">已识别角色目录（主图规则：头像 &gt; 初始 &gt; 登场 &gt; 首张）</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px;max-height:240px;overflow-y:auto;">
          ${charGrid}
        </div>
      </div>

      <div style="font-size:11.5px;line-height:1.6;color:#8a6f8c;">
        防卡说明：原图若为 8~13MB PNG，前端会自动按并发 2 压成约 25KB 的 WebP 缩略图永久缓存在浏览器 IndexedDB 中，再次打开秒显不卡；仅在你点击「查看大图」时按需加载原图。
      </div>
    </div>
  `;
}

export function openLocalGalleryModal(replace = false): void {
  const title = '<i class="fa-solid fa-images"></i> 本地角色图库与目录管理';
  openModal2(title, buildModalHtml(), {
    maxWidth: '720px',
    replace,
    revive: () => openLocalGalleryModal(true),
  });

  const body = qs2('.th-modal-body-2');
  if (!body) return;
  const npcNames = collectCurrentNpcNames();

  const refreshAll = async () => {
    await initLocalGallery(npcNames);
    renderCurrent();
    openLocalGalleryModal(true);
  };

  body.querySelectorAll('input[name="th-lg-mode"]').forEach(el => {
    el.addEventListener('change', () => {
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
    const px = Number((e.target as HTMLSelectElement).value) || 480;
    saveLocalGalleryConfig({ thumbMaxPx: px });
    void refreshAll();
  });

  body.querySelector('.th-lg-rescan')?.addEventListener('click', () => {
    void refreshAll().then(() => toastr?.success?.('本地图库扫描完成'));
  });

  body.querySelector('.th-lg-regrant')?.addEventListener('click', () => {
    void regrantPickedDirectoryPermission(npcNames).then(ok => {
      if (ok) {
        toastr?.success?.('目录权限已恢复并完成扫描');
        renderCurrent();
      } else {
        toastr?.warning?.('未获得目录读取权限');
      }
      openLocalGalleryModal(true);
    });
  });

  body.querySelector('.th-lg-pick-dir')?.addEventListener('click', () => {
    void pickLocalGalleryDirectory(npcNames)
      .then(st => {
        toastr?.success?.(`已绑定本地目录，识别 ${st.folderCount} 位角色、共 ${st.imageCount} 张图`);
        renderCurrent();
        openLocalGalleryModal(true);
      })
      .catch(err => {
        if ((err as any)?.name === 'AbortError') return;
        toastr?.error?.(`目录选择失败：${err instanceof Error ? err.message : String(err)}`);
      });
  });

  body.querySelector('.th-lg-build-dirs')?.addEventListener('click', () => {
    void buildCharacterFolderStructure(npcNames)
      .then(res => {
        if (res.created.length) {
          toastr?.success?.(`已在「${res.rootName}」新建 ${res.created.length} 个角色文件夹（保留原有 ${res.existed.length} 个）`);
        } else {
          toastr?.info?.(`「${res.rootName}」下全部角色文件夹均已齐全（共 ${res.existed.length} 个）`);
        }
        return refreshAll();
      })
      .catch(err => {
        if ((err as any)?.name === 'AbortError') return;
        toastr?.error?.(`创建文件夹失败：${err instanceof Error ? err.message : String(err)}`);
      });
  });

  body.querySelector('.th-lg-clear-cache')?.addEventListener('click', () => {
    void clearLocalThumbCache().then(() => {
      toastr?.info?.('缩略图缓存已清空，将在下次显示时按需重建');
      void refreshAll();
    });
  });
}

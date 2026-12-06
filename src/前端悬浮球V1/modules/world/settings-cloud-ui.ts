// ============================================================================
// settings-cloud-ui.ts — 跨设备聊天变量存档卡片（从 settings-app.ts 独立拆出）
// ============================================================================
import { iconHtml } from '../../lib/icons';
import { thToast, thConfirm } from '../../lib/world/ui-kit';
import {
  getCloudSyncPrefs, setCloudSyncPrefs, inspectChatCloudArchive,
  saveWorldToChatCloud, restoreWorldFromChatCloud,
} from '../../lib/world/cloud-sync';

export function cloudSyncCardHtml(): string {
  const prefs = getCloudSyncPrefs();
  const info = inspectChatCloudArchive();
  const savedLabel = info.exists
    ? `${new Date(info.savedAt).toLocaleString('zh-CN')} · ${info.keyCount} 项（${(info.bytes / 1024).toFixed(1)} KB）`
    : '当前聊天尚无云端世界存档';

  return `<div class="thw-sec" data-cloud-sync-card>
    <div class="thw-sec-head">
      <span class="thw-sec-title">${iconHtml('fa-cloud')} 跨设备聊天存档（酒馆聊天变量）</span>
      <span class="thw-set-statuschip ${info.exists ? 'ok' : ''}">${info.available ? (info.exists ? '已有存档' : '未存档') : '不可用'}</span>
    </div>
    <div class="thw-set-hint">把世界终端数据随<b>当前酒馆聊天文件</b>保存（自动排除 API Key 与超大图片，不碰 MVU 状态栏），换浏览器或清缓存后可一键恢复。</div>
    <div class="thw-set-kv"><span>最近存档</span><b>${savedLabel}</b></div>
    <label class="thw-switchrow" style="margin-top:6px">
      <span class="thw-switchrow-main"><b>自动同步到聊天存档</b><small>关闭时仅在你点下方按钮时保存；开启后在数据变更后自动节流备份</small></span>
      <span class="thw-switch"><input type="checkbox" class="thw-set-cloud-auto" ${prefs.autoSync ? 'checked' : ''} ${info.available ? '' : 'disabled'}><span class="thw-switch-track"></span></span>
    </label>
    <div class="thw-btn-row" style="margin-top:8px">
      <button class="thw-btn-primary thw-btn-mini" data-cloud-save type="button" ${info.available ? '' : 'disabled'}>${iconHtml('fa-upload')} 保存到当前聊天存档</button>
      <button class="thw-btn thw-btn-mini" data-cloud-restore type="button" ${info.exists ? '' : 'disabled'}>${iconHtml('fa-download')} 从当前聊天存档恢复</button>
    </div>
  </div>`;
}

export function handleCloudSyncClick(t: HTMLElement, onRefresh: () => void): boolean {
  if (t.closest('[data-cloud-save]')) {
    const r = saveWorldToChatCloud();
    thToast(r.message, r.ok ? 'success' : 'warn');
    onRefresh();
    return true;
  }
  if (t.closest('[data-cloud-restore]')) {
    const info = inspectChatCloudArchive();
    void thConfirm({
      title: '从当前聊天存档恢复世界数据',
      message: `将用 ${new Date(info.savedAt).toLocaleString('zh-CN')} 的聊天存档（${info.keyCount} 项）覆盖本地世界数据（保留本地 API Key）。继续？`,
      danger: true,
      confirmText: '确认恢复',
    }).then(ok => {
      if (!ok) return;
      const r = restoreWorldFromChatCloud();
      thToast(r.message, r.ok ? 'success' : 'error');
      onRefresh();
    });
    return true;
  }
  return false;
}

export function handleCloudSyncChange(t: HTMLElement, onRefresh: () => void): boolean {
  if (t.classList.contains('thw-set-cloud-auto')) {
    const on = (t as HTMLInputElement).checked;
    setCloudSyncPrefs({ autoSync: on });
    thToast(on ? '已开启自动同步到酒馆聊天存档' : '已切换为手动保存聊天存档', 'info');
    if (on) {
      const r = saveWorldToChatCloud();
      if (r.ok) thToast('已立即完成首次聊天存档同步', 'success');
    }
    onRefresh();
    return true;
  }
  return false;
}

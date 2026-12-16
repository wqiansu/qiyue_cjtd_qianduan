<template>
  <div
    id="dtc-modal-gallery"
    class="dtc-root dtc-gl-mask"
    role="dialog"
    aria-modal="true"
    aria-label="本地角色图库管理器"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-gl-dialog" :style="dialogStyle">
      <div class="dtc-gl-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <header class="dtc-gl-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-gl-brand">
          <span class="dtc-gl-crest"><DtcIcon name="gallery" :size="15" /></span>
          <div>
            <h2>本地角色图库管理器</h2>
            <p>IndexedDB WebP 零卡顿缩略图缓存 · 支持酒馆静态路径、硬盘直连与自定义头像替换</p>
          </div>
        </div>
        <div class="dtc-gl-hacts">
          <button type="button" class="dtc-gl-close" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-gl-close" type="button" class="dtc-gl-close" aria-label="关闭本地图库管理器" @click="$emit('close')">
            <DtcIcon name="close" :size="17" />
          </button>
        </div>
      </header>

      <div class="dtc-gl-body">
        <!-- 1. 实时状态概览 -->
        <section class="dtc-gl-stats">
          <div class="dtc-gs-tile">
            <span>当前图源</span>
            <strong>{{ state.rootLabel || modeLabel(cfg.mode) }}</strong>
          </div>
          <div class="dtc-gs-tile">
            <span>已匹配角色目录</span>
            <strong>{{ state.folderCount }} 个</strong>
          </div>
          <div class="dtc-gs-tile">
            <span>识别立绘总数</span>
            <strong>{{ state.imageCount }} 张</strong>
          </div>
          <div class="dtc-gs-tile">
            <span>WebP 缓存</span>
            <strong>{{ state.thumbCachedCount }} 张</strong>
          </div>
        </section>

        <div v-if="state.needsPermission || state.lastError" class="dtc-gl-alert">
          <DtcIcon name="bell" :size="14" />
          <span>{{ state.lastError || '浏览器重启后需点击一次恢复硬盘目录读取权限' }}</span>
          <button v-if="state.needsPermission" type="button" class="dtc-gl-btn primary sm" :disabled="busy" @click="onRegrant">
            一键恢复授权
          </button>
        </div>

        <!-- 2. 图库模式与参数 -->
        <section class="dtc-gl-card">
          <div class="dtc-gc-row">
            <span class="dtc-gc-lab">加载模式</span>
            <div class="dtc-gc-modes">
              <button
                v-for="m in MODE_OPTS"
                :key="m.id"
                type="button"
                class="dtc-gl-chip"
                :class="{ on: cfg.mode === m.id }"
                @click="onSelectMode(m.id)"
              >
                {{ m.label }}
              </button>
            </div>
          </div>

          <div v-if="cfg.mode === 'st_images'" class="dtc-gc-row">
            <span class="dtc-gc-lab">酒馆目录名</span>
            <div class="dtc-gc-inline">
              <span class="dtc-gc-prefix">/user/images/</span>
              <input v-model.trim="cfg.stBasePath" type="text" class="dtc-gc-input" placeholder="生图人物" />
              <button type="button" class="dtc-gl-btn primary sm" :disabled="busy" @click="onSaveAndRescan">保存并扫描</button>
            </div>
          </div>

          <div class="dtc-gc-row">
            <span class="dtc-gc-lab">缩略图上限</span>
            <div class="dtc-gc-inline">
              <input v-model.number="cfg.thumbMaxPx" type="range" min="192" max="960" step="32" class="dtc-gc-range" />
              <strong class="dtc-gc-num">{{ cfg.thumbMaxPx }} px</strong>
              <label class="dtc-gc-check">
                <input v-model="cfg.includeOthersInGallery" type="checkbox" @change="onSaveAndRescan" />
                <span>其余图片自动入画廊</span>
              </label>
            </div>
          </div>

          <div class="dtc-gc-actions">
            <button
              v-if="canPickDir"
              id="dtc-gl-pick-dir"
              type="button"
              class="dtc-gl-btn primary"
              :disabled="busy"
              @click="onPickDirectory"
            >
              <DtcIcon name="gallery" :size="13" />
              <span>选择本地硬盘目录</span>
            </button>
            <button
              v-if="canPickDir"
              id="dtc-gl-scaffold"
              type="button"
              class="dtc-gl-btn"
              :disabled="busy"
              @click="onScaffold"
            >
              <DtcIcon name="layers" :size="13" />
              <span>一键构建角色文件夹结构</span>
            </button>
            <button id="dtc-gl-rescan" type="button" class="dtc-gl-btn" :disabled="busy" @click="onSaveAndRescan">
              <DtcIcon name="reset" :size="13" />
              <span>{{ busy ? '扫描中…' : '重新扫描' }}</span>
            </button>
            <button id="dtc-gl-clear-cache" type="button" class="dtc-gl-btn danger" :disabled="busy" @click="onClearCache">
              <span>清空缩略图缓存</span>
            </button>
          </div>
        </section>

        <!-- 3. 已扫描角色目录名录（点击展开可视化缩略图画廊 + 自定义立绘上传） -->
        <section class="dtc-gl-roster">
          <div class="dtc-gr-head">
            <span>已识别角色文件夹（点击任一角色可预览缩略图或上传自定义头像）</span>
            <em>{{ scannedList.length }} 项</em>
          </div>
          <div v-if="!scannedList.length" class="dtc-gr-empty">
            尚未扫描到角色图片文件夹。可点击上方「选择本地硬盘目录」或「一键构建角色文件夹结构」。
          </div>
          <div v-else class="dtc-gr-grid">
            <button
              v-for="ch in scannedList"
              :key="ch.targetKey"
              type="button"
              class="dtc-gr-chip"
              :class="{ on: selectedCharKey === ch.targetKey }"
              @click="selectChar(ch.targetKey)"
            >
              <div class="dtc-gr-top">
                <strong>{{ ch.folder }}</strong>
                <em>{{ ch.count }} 张</em>
              </div>
              <span class="dtc-gr-file" :title="ch.primaryName">主图：{{ ch.primaryName }}</span>
            </button>
          </div>

          <div v-if="selectedCharKey" class="dtc-gl-preview-box">
            <div class="dtc-gp-head">
              <strong>角色画廊预览：{{ selectedCharFolder }}</strong>
              <label class="dtc-gl-btn sm">
                <DtcIcon name="gallery" :size="12" />
                <span>上传覆盖主立绘</span>
                <input type="file" accept="image/*" hidden @change="onUploadForSelected" />
              </label>
              <button type="button" class="dtc-gl-btn sm" @click="onClearCustomForSelected">恢复目录主图</button>
            </div>
            <div v-if="!selectedThumbs.length" class="dtc-gr-empty">该目录暂无可预览缩略图</div>
            <div v-else class="dtc-gp-grid">
              <div v-for="(it, idx) in selectedThumbs" :key="it.fileName + ':' + idx" class="dtc-gp-card">
                <img v-if="it.thumbUrl" :src="it.thumbUrl" :alt="it.fileName" loading="lazy" />
                <span v-else class="dtc-gp-wait">载入中…</span>
                <em>{{ it.fileName }}</em>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import { saveCustomAvatarLive } from '../lib/mvu-editor';
import {
  buildCharacterFolderStructure,
  clearLocalThumbCache,
  getLocalGalleryConfig,
  getLocalGalleryPage,
  getLocalGalleryState,
  initLocalGallery,
  listScannedLocalCharacters,
  pickLocalGalleryDirectory,
  regrantPickedDirectoryPermission,
  saveLocalGalleryConfig,
  supportsDirectoryPicker,
  type LocalGalleryMode,
  type LocalGalleryPageItem,
  type LocalGalleryState,
} from '../lib/v1-bridge';
import { pushDtcNotice } from '../lib/notice-bus';

const props = defineProps<{ extraNpcNames: string[] }>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'updated'): void;
}>();

const MODE_OPTS: Array<{ id: LocalGalleryMode; label: string }> = [
  { id: 'st_images', label: '酒馆静态路径（免授权秒开）' },
  { id: 'dir_picker', label: '本地硬盘目录直连' },
  { id: 'off', label: '停用本地图库' },
];

const cfg = reactive(getLocalGalleryConfig());
const state = ref<LocalGalleryState>(getLocalGalleryState());
const scannedList = ref(listScannedLocalCharacters());
const busy = ref(false);
const canPickDir = computed(() => supportsDirectoryPicker());
const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 480,
  minH: 380,
});
const selectedCharKey = ref('');
const selectedThumbs = ref<LocalGalleryPageItem[]>([]);
const selectedCharFolder = computed(
  () => scannedList.value.find(c => c.targetKey === selectedCharKey.value)?.folder || selectedCharKey.value,
);

function selectChar(targetKey: string) {
  selectedCharKey.value = selectedCharKey.value === targetKey ? '' : targetKey;
  if (!selectedCharKey.value) {
    selectedThumbs.value = [];
    return;
  }
  try {
    selectedThumbs.value = getLocalGalleryPage(targetKey, 0, 24).items;
  } catch {
    selectedThumbs.value = [];
  }
}

function onUploadForSelected(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file || !selectedCharKey.value) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string' && saveCustomAvatarLive(selectedCharKey.value, reader.result)) {
      emit('updated');
    }
  };
  reader.readAsDataURL(file);
}

function onClearCustomForSelected() {
  if (!selectedCharKey.value) return;
  if (saveCustomAvatarLive(selectedCharKey.value, '')) emit('updated');
}

function syncView() {
  state.value = getLocalGalleryState();
  scannedList.value = listScannedLocalCharacters();
}

function modeLabel(m: LocalGalleryMode): string {
  return MODE_OPTS.find(x => x.id === m)?.label || m;
}

async function onSelectMode(m: LocalGalleryMode) {
  cfg.mode = m;
  saveLocalGalleryConfig({ mode: m });
  await onSaveAndRescan();
}

async function onSaveAndRescan() {
  busy.value = true;
  try {
    saveLocalGalleryConfig({
      mode: cfg.mode,
      stBasePath: cfg.stBasePath,
      thumbMaxPx: cfg.thumbMaxPx,
      includeOthersInGallery: cfg.includeOthersInGallery,
    });
    await initLocalGallery(props.extraNpcNames);
    syncView();
    emit('updated');
    pushDtcNotice({ kind: 'success', message: `本地图库扫描完成：${state.value.folderCount} 位角色，${state.value.imageCount} 张图` });
  } catch (e: any) {
    pushDtcNotice({ kind: 'warn', message: e?.message || '扫描失败' });
  } finally {
    busy.value = false;
  }
}

async function onPickDirectory() {
  busy.value = true;
  try {
    await pickLocalGalleryDirectory(props.extraNpcNames);
    Object.assign(cfg, getLocalGalleryConfig());
    syncView();
    emit('updated');
    pushDtcNotice({ kind: 'success', message: `已连接本地目录并扫描到 ${state.value.imageCount} 张图片` });
  } catch (e: any) {
    if (e?.name !== 'AbortError') pushDtcNotice({ kind: 'warn', message: e?.message || '选择目录失败' });
  } finally {
    busy.value = false;
  }
}

async function onRegrant() {
  busy.value = true;
  try {
    const ok = await regrantPickedDirectoryPermission(props.extraNpcNames);
    syncView();
    emit('updated');
    pushDtcNotice({ kind: ok ? 'success' : 'warn', message: ok ? '本地目录授权已恢复' : '未获得目录读取权限' });
  } finally {
    busy.value = false;
  }
}

async function onScaffold() {
  busy.value = true;
  try {
    const res = await buildCharacterFolderStructure(props.extraNpcNames);
    await initLocalGallery(props.extraNpcNames);
    syncView();
    emit('updated');
    pushDtcNotice({
      kind: 'success',
      message: `目录「${res.rootName}」已新建 ${res.created.length} 个角色文件夹（已有 ${res.existed.length} 个未覆盖）`,
    });
  } catch (e: any) {
    if (e?.name !== 'AbortError') pushDtcNotice({ kind: 'warn', message: e?.message || '构建目录失败' });
  } finally {
    busy.value = false;
  }
}

async function onClearCache() {
  busy.value = true;
  try {
    await clearLocalThumbCache();
    await initLocalGallery(props.extraNpcNames);
    syncView();
    emit('updated');
    pushDtcNotice({ kind: 'info', message: '已清理 IndexedDB WebP 缩略图缓存并重建索引' });
  } finally {
    busy.value = false;
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}

onMounted(() => {
  syncView();
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.addEventListener('keydown', onKeyDown);
});
onBeforeUnmount(() => {
  const hw = (() => { try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; } })();
  hw.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped lang="scss">
.dtc-gl-mask {
  position: fixed; inset: 0; z-index: 2630;
  background: rgba(8, 5, 14, 0.74);
  -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
  display: grid; place-items: center; padding: 20px;
}
.dtc-gl-dialog {
  position: relative; width: min(760px, 94vw); max-height: 84dvh;
  border-radius: 16px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-panel-bg); box-shadow: var(--dtc-shadow-lg);
  display: flex; flex-direction: column; overflow: hidden;
}
.dtc-gl-shine { position: absolute; top: 0; left: 0; right: 0; height: 2px; background: var(--dtc-signature); pointer-events: none; }

.dtc-gl-head {
  flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 14px 18px; border-bottom: 1px solid var(--dtc-gold-line); background: var(--dtc-card-bg);
  cursor: move; user-select: none;
}
.dtc-gl-hacts { display: flex; align-items: center; gap: 6px; }
.dtc-gr-chip { text-align: left; cursor: pointer; }
.dtc-gr-chip.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-gl-preview-box {
  margin-top: 10px; padding: 12px; border-radius: 12px;
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2);
  display: flex; flex-direction: column; gap: 10px;
}
.dtc-gp-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dtc-gp-head strong { margin-right: auto; font-size: 12.5px; color: var(--dtc-gold-hi); }
.dtc-gp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
.dtc-gp-card { display: flex; flex-direction: column; gap: 4px; padding: 4px; border-radius: 8px; border: 1px solid var(--dtc-line); background: var(--dtc-card-bg); }
.dtc-gp-card img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; object-position: center top; border-radius: 6px; }
.dtc-gp-card em { font-style: normal; font-size: 10px; color: var(--dtc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-gp-wait { height: 110px; display: grid; place-items: center; font-size: 10.5px; color: var(--dtc-muted); }
.dtc-gl-brand { display: flex; align-items: center; gap: 10px; }
.dtc-gl-crest {
  width: 34px; height: 34px;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  background: linear-gradient(135deg, var(--dtc-gold), var(--dtc-accent)); color: #fff;
  display: grid; place-items: center;
}
.dtc-gl-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; color: var(--dtc-ink); }
.dtc-gl-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }
.dtc-gl-close {
  width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2); color: var(--dtc-ink); display: grid; place-items: center; cursor: pointer;
}

.dtc-gl-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 18px 18px; display: flex; flex-direction: column; gap: 12px; }

.dtc-gl-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.dtc-gs-tile {
  padding: 9px 11px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-card-elev);
  display: flex; flex-direction: column; gap: 3px;
}
.dtc-gs-tile span { font-size: 10px; color: var(--dtc-muted); }
.dtc-gs-tile strong { font-family: var(--dtc-font-serif); font-size: 13px; color: var(--dtc-gold-hi); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dtc-gl-alert {
  display: flex; align-items: center; gap: 8px; padding: 9px 12px;
  border-radius: 10px; border: 1px solid rgba(235, 185, 128, 0.48); background: var(--dtc-amber-soft);
  color: var(--dtc-ink); font-size: 12px;
}
.dtc-gl-alert button { margin-left: auto; }

.dtc-gl-card {
  padding: 13px 14px; border-radius: 12px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-elev); display: flex; flex-direction: column; gap: 11px;
}
.dtc-gc-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.dtc-gc-lab { width: 76px; flex: none; font-family: var(--dtc-font-serif); font-size: 12px; font-weight: 600; color: var(--dtc-gold-hi); }
.dtc-gc-modes, .dtc-gc-inline { flex: 1; display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.dtc-gc-prefix { font-family: var(--dtc-font-mono); font-size: 11.5px; color: var(--dtc-muted); }
.dtc-gc-input {
  flex: 1 1 160px; height: 30px; padding: 0 9px; border-radius: 7px;
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2); color: var(--dtc-ink); font-size: 12px;
}
.dtc-gc-range { accent-color: var(--dtc-accent); width: 130px; }
.dtc-gc-num { font-family: var(--dtc-font-num); font-size: 12px; color: var(--dtc-gold-hi); min-width: 48px; }
.dtc-gc-check { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--dtc-ink-2); cursor: pointer; }

.dtc-gl-chip {
  height: 28px; padding: 0 11px; border-radius: 999px;
  border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2);
  color: var(--dtc-muted); font-size: 11.5px; font-weight: 600; cursor: pointer;
}
.dtc-gl-chip.on { border-color: var(--dtc-gold-hi); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-gc-actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 6px; border-top: 1px solid var(--dtc-line); }
.dtc-gl-btn {
  display: inline-flex; align-items: center; gap: 5px; height: 31px; padding: 0 12px;
  border-radius: 8px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-card-bg);
  color: var(--dtc-ink); font-size: 11.5px; font-weight: 600; cursor: pointer;
}
.dtc-gl-btn.sm { height: 27px; padding: 0 10px; font-size: 11px; }
.dtc-gl-btn.primary { border-color: var(--dtc-accent); background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }
.dtc-gl-btn.danger { border-color: rgba(238, 125, 141, 0.45); color: var(--dtc-danger); }
.dtc-gl-btn:disabled { opacity: 0.45; cursor: default; }

.dtc-gl-roster { display: flex; flex-direction: column; gap: 8px; }
.dtc-gr-head { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--dtc-gold-hi); }
.dtc-gr-head em { font-style: normal; font-family: var(--dtc-font-num); color: var(--dtc-muted); }
.dtc-gr-empty { padding: 20px; text-align: center; font-size: 12px; color: var(--dtc-faint); border: 1px dashed var(--dtc-gold-line); border-radius: 10px; }
.dtc-gr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(156px, 1fr)); gap: 7px; }
.dtc-gr-chip {
  padding: 7px 9px; border-radius: 9px; border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg); display: flex; flex-direction: column; gap: 3px;
}
.dtc-gr-top { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
.dtc-gr-top strong { font-family: var(--dtc-font-serif); font-size: 12px; color: var(--dtc-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-gr-top em { font-style: normal; font-family: var(--dtc-font-num); font-size: 10.5px; color: var(--dtc-gold-hi); flex: none; }
.dtc-gr-file { font-size: 10px; color: var(--dtc-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

@media (max-width: 680px) { .dtc-gl-stats { grid-template-columns: repeat(2, 1fr); } }
</style>

<template>
  <div class="th-iqd-bar" data-swipe-ignore="true">
    <div class="th-iqd-group">
      <button class="th-iqd-btn th-iqd-primary" type="button" title="打开主状态栏面板" @click.stop="emit('open-panel')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/></svg>
        <span>主面板</span>
      </button>

      <button class="th-iqd-btn" type="button" title="地点名册 / 云海舆图" @click.stop="emit('open-map')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
        <span>地图</span>
      </button>

      <button class="th-iqd-btn" type="button" title="世界书触发控制台（地点 / 节日 / 事件簿 / NSFW 防爆 Token 管理）" @click.stop="emit('open-wb-console')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        <span>世界书</span>
      </button>

      <button class="th-iqd-btn" type="button" title="打开世界终端 App" @click.stop="emit('open-world')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
        <span>世界</span>
      </button>

      <button class="th-iqd-btn" :class="{ active: tapOpen }" type="button" title="注入台（反哺主聊总控）" @click.stop="emit('toggle-tap')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
        <span>注入台</span>
        <em v-if="tapBadge > 0" class="th-iqd-badge">{{ tapBadge > 99 ? '99+' : tapBadge }}</em>
      </button>

      <button class="th-iqd-btn" type="button" title="本地角色图库与目录管理" @click.stop="emit('open-local-gallery')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
        <span>本地图库</span>
      </button>

      <button class="th-iqd-btn" type="button" title="变量审核抽屉" @click.stop="emit('open-review')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg>
        <span>审核</span>
        <em v-if="reviewPending > 0" class="th-iqd-badge is-alert">{{ reviewPending > 99 ? '99+' : reviewPending }}</em>
      </button>
    </div>

    <div class="th-iqd-right">
      <button
        class="th-iqd-btn th-iqd-nsfw"
        :class="nsfwMode === 'nsfw' ? 'is-nsfw' : nsfwMode === 'sfw' ? 'is-sfw' : ''"
        type="button"
        :title="nsfwMode === 'nsfw' ? '当前 NSFW 已开启 · 点击一键切为 SFW（关闭受控 NSFW 绿灯）' : '当前 SFW 模式 · 点击一键开启受控 NSFW 绿灯'"
        @click.stop="emit('toggle-nsfw')"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
        <span>{{ nsfwMode === 'sfw' ? 'SFW' : 'NSFW' }}</span>
        <em v-if="nsfwCountText" class="th-iqd-pill">{{ nsfwCountText }}</em>
      </button>
      <span class="th-iqd-sep" aria-hidden="true"></span>
      <button
        class="th-iqd-btn th-iqd-subtle"
        :class="{ active: fabBallVisible }"
        type="button"
        :title="fabBallVisible ? '隐藏桌面悬浮球' : '显示桌面悬浮球'"
        @click.stop="emit('toggle-fab-ball')"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/></svg>
        <span>{{ fabBallVisible ? '球:开' : '球:隐' }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  nsfwMode: 'nsfw' | 'sfw' | 'loading' | 'unavailable';
  nsfwCountText: string;
  tapOpen: boolean;
  tapBadge: number;
  reviewPending: number;
  fabBallVisible: boolean;
}>();

const emit = defineEmits<{
  (e: 'open-panel'): void;
  (e: 'open-map'): void;
  (e: 'open-wb-console'): void;
  (e: 'toggle-nsfw'): void;
  (e: 'open-world'): void;
  (e: 'toggle-tap'): void;
  (e: 'open-local-gallery'): void;
  (e: 'open-review'): void;
  (e: 'toggle-fab-ball'): void;
}>();
</script>

<style lang="scss">
.th-inline-quick-dock-host {
  display: block;
  width: 100%;
  margin: 12px 0 6px;
  text-align: left;
  font-style: normal;
  line-height: 1.4;
  position: relative;
  z-index: 3;
}
.th-iqd-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
  padding: 7px 10px;
  border-radius: 15px;
  background: linear-gradient(135deg, rgba(255, 250, 253, 0.96), rgba(246, 242, 255, 0.92));
  border: 1px solid rgba(255, 206, 228, 0.85);
  box-shadow: 0 4px 14px rgba(226, 166, 198, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.98);
  font-family: var(--font-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif);
  box-sizing: border-box;
}
.th-iqd-bar * { box-sizing: border-box; }
.th-iqd-group,
.th-iqd-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.th-iqd-right {
  margin-left: auto;
  padding-left: 8px;
  border-left: 1px dashed rgba(232, 198, 222, 0.9);
}
.th-iqd-sep {
  width: 1px;
  height: 16px;
  background: rgba(232, 198, 222, 0.85);
  margin: 0 2px;
}
.th-iqd-btn {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  gap: 5px;
  flex: 0 0 auto;
  width: auto !important;
  min-width: 0;
  min-height: 0;
  height: 30px;
  padding: 0 10px;
  margin: 0;
  border-radius: 999px;
  border: 1px solid rgba(244, 212, 232, 0.95);
  background: rgba(255, 255, 255, 0.95);
  color: #5f425b;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  text-shadow: none;
  appearance: none;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(214, 166, 196, 0.14);
  transition: transform .14s ease, background .16s ease, border-color .16s ease, box-shadow .16s ease, color .16s ease;
}
.th-iqd-btn svg {
  flex: none;
  color: #e66e9b;
}
.th-iqd-btn:hover {
  transform: translateY(-1px);
  background: #fff5f9;
  border-color: #ff9dc0;
  color: #c84b7b;
  box-shadow: 0 3px 10px rgba(235, 146, 184, 0.22);
}
.th-iqd-btn.active {
  background: linear-gradient(135deg, #ff90b8, #c894ff);
  border-color: rgba(255, 255, 255, 0.92);
  color: #fff;
}
.th-iqd-btn.active svg { color: #fff; }
.th-iqd-primary {
  background: linear-gradient(135deg, #ff8db6, #d094ff);
  border-color: rgba(255, 255, 255, 0.9);
  color: #fff;
  box-shadow: 0 2px 8px rgba(232, 132, 180, 0.3);
}
.th-iqd-primary svg { color: #fff; }
.th-iqd-primary:hover {
  background: linear-gradient(135deg, #ff7aa9, #c484ff);
  color: #fff;
  border-color: #fff;
}
.th-iqd-nsfw.is-nsfw {
  background: linear-gradient(135deg, rgba(255, 232, 240, 0.98), rgba(255, 220, 234, 0.94));
  border-color: rgba(255, 148, 186, 0.9);
  color: #c63b6e;
}
.th-iqd-nsfw.is-nsfw svg { color: #e84c82; }
.th-iqd-nsfw.is-sfw {
  background: linear-gradient(135deg, rgba(232, 250, 242, 0.98), rgba(236, 246, 255, 0.94));
  border-color: rgba(146, 218, 192, 0.95);
  color: #1f8260;
}
.th-iqd-nsfw.is-sfw svg { color: #269c72; }
.th-iqd-subtle {
  padding: 0 9px;
  font-size: 11.5px;
  color: #826784;
  border-style: dashed;
}
.th-iqd-pill {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 800;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  font-variant-numeric: tabular-nums;
}
.th-iqd-badge {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 800;
  line-height: 1.4;
  padding: 0 6px;
  border-radius: 999px;
  background: linear-gradient(135deg, #c492ff, #ff8eb6);
  color: #fff;
  font-variant-numeric: tabular-nums;
}
.th-iqd-badge.is-alert {
  background: linear-gradient(135deg, #ff547d, #ff3668);
}
</style>

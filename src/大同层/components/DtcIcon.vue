<template>
  <svg
    class="dtc-svg-ico"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <!-- 四芒星徽 -->
    <path v-if="name === 'star'" d="M12 2L14.7 9.3L22 12L14.7 14.7L12 22L9.3 14.7L2 12L9.3 9.3L12 2Z" />
    <!-- 心动/爱意 -->
    <path v-else-if="name === 'heart'" d="M12 20.5S4 15.2 4 9.6A4.5 4.5 0 0 1 12 6.9 4.5 4.5 0 0 1 20 9.6c0 5.6-8 10.9-8 10.9z" />
    <!-- 情欲/绯焰 -->
    <path v-else-if="name === 'flame'" d="M12 2.8c3.2 3.1 5.8 6.4 5.8 10a5.8 5.8 0 1 1-11.6 0c0-2.1 1-4.1 2.4-5.7.2 1.8 1.2 2.8 2.4 3-.4-2.5.1-5.1 1-7.3z" />
    <!-- 兴奋/脉动 -->
    <path v-else-if="name === 'bolt'" d="M13 2.5L4.5 13.5h6.8l-1 8 9.2-11.5h-6.8l.3-7.5z" />
    <!-- 敏感/水纹 -->
    <template v-else-if="name === 'ripple'">
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="7.5" stroke-dasharray="3 3" />
    </template>
    <!-- 羞耻/花瓣 -->
    <template v-else-if="name === 'blush'">
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 3.5c2 2.2 2 4.3 0 6m0 5c2 1.7 2 3.8 0 6M3.5 12c2.2-2 4.3-2 6 0m5 0c1.7-2 3.8-2 6 0" />
    </template>
    <!-- 菱钻/宝石 -->
    <template v-else-if="name === 'diamond'">
      <polygon points="12 2.5 19.5 9.5 12 21.5 4.5 9.5 12 2.5" />
      <line x1="4.5" y1="9.5" x2="19.5" y2="9.5" />
    </template>
    <!-- 货币/金币 -->
    <template v-else-if="name === 'coin'">
      <circle cx="12" cy="12" r="8.5" />
      <polygon points="12 7.5 15.2 12 12 16.5 8.8 12 12 7.5" />
    </template>
    <!-- 身姿体态/星轮 -->
    <template v-else-if="name === 'body'">
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" />
    </template>
    <!-- 状态印记 -->
    <template v-else-if="name === 'status'">
      <path d="M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z" />
      <circle cx="18.5" cy="18.5" r="1.5" />
    </template>
    <!-- 姿态/羽翎 -->
    <path v-else-if="name === 'feather'" d="M20 4c-5.5.5-10 3.5-12.5 8.5L4 20l7.5-3.5C16.5 14 19.5 9.5 20 4zM9 15l5-5" />
    <!-- 容貌/星眸 -->
    <template v-else-if="name === 'eye'">
      <path d="M2.5 12s3.6-6.2 9.5-6.2S21.5 12 21.5 12s-3.6 6.2-9.5 6.2S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.6" />
    </template>
    <!-- 衣橱 6 部位 -->
    <template v-else-if="name === 'head'">
      <path d="M4 15.5c2-6 5-9 8-9s6 3 8 9" />
      <path d="M12 6.5l1.6-2.8L12 2.2 10.4 3.7 12 6.5z" />
      <path d="M7 15.5h10" />
    </template>
    <path v-else-if="name === 'top'" d="M8 4l4 2.5L16 4l4 3-2 4-2-1v10H8V10l-2 1-2-4 4-3z" />
    <template v-else-if="name === 'bottom'">
      <path d="M8 5h8l3 14H5L8 5z" />
      <path d="M12 5v14" stroke-dasharray="2 2" />
    </template>
    <template v-else-if="name === 'inner'">
      <path d="M7 5v5c0 2.5 2 4 5 2 3 2 5 .5 5-2V5" />
      <path d="M6 14h12l-2.5 5h-7L6 14z" />
    </template>
    <path v-else-if="name === 'socks'" d="M9 4h6v9l3 3.2a2.2 2.2 0 0 1-1.6 3.8H11a3 3 0 0 1-3-3v-4l1-9z" />
    <!-- 行囊/物品 -->
    <template v-else-if="name === 'bag'">
      <rect x="4" y="8" width="16" height="12" rx="2.5" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      <line x1="9" y1="13" x2="15" y2="13" />
    </template>
    <template v-else-if="name === 'food'">
      <path d="M7 11h10a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8z" />
      <path d="M9.5 7c0-1.5 1-2.5 2.5-2.5S14.5 5.5 14.5 7" />
    </template>
    <template v-else-if="name === 'potion'">
      <path d="M10 3h4v4l4.5 7.5A4 4 0 0 1 15 20H9a4 4 0 0 1-3.5-5.5L10 7V3z" />
      <line x1="8" y1="14" x2="16" y2="14" />
    </template>
    <template v-else-if="name === 'device'">
      <rect x="6" y="3" width="12" height="18" rx="2.5" />
      <circle cx="12" cy="17" r="1" />
    </template>
    <template v-else-if="name === 'scroll'">
      <rect x="5" y="4" width="14" height="16" rx="2" />
      <line x1="8.5" y1="9" x2="15.5" y2="9" />
      <line x1="8.5" y1="13" x2="13.5" y2="13" />
    </template>
    <template v-else-if="name === 'gift'">
      <rect x="4" y="9" width="16" height="11" rx="1.5" />
      <line x1="12" y1="9" x2="12" y2="20" />
      <path d="M12 9c0-3-3.5-4.5-4.5-2.5S10 9 12 9zm0 0c0-3 3.5-4.5 4.5-2.5S14 9 12 9z" />
    </template>
    <!-- 技艺 6 纹章 -->
    <template v-else-if="name === 'skills'">
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <circle cx="12" cy="12" r="2.8" />
    </template>
    <path v-else-if="name === 'sword'" d="M14.5 4.5L19.5 4.5L19.5 9.5L9.5 19.5L4.5 14.5L14.5 4.5ZM5.5 18.5L3.5 20.5" />
    <template v-else-if="name === 'music'">
      <path d="M9 17.5V6.5l10-2v11" />
      <circle cx="6.8" cy="17.5" r="2.2" />
      <circle cx="16.8" cy="15.5" r="2.2" />
    </template>
    <template v-else-if="name === 'mind'">
      <polygon points="12 3 20 12 12 21 4 12 12 3" />
      <circle cx="12" cy="12" r="2.5" />
    </template>
    <template v-else-if="name === 'craft'">
      <path d="M12 3v18M3 12h18" />
      <rect x="8.5" y="8.5" width="7" height="7" transform="rotate(45 12 12)" />
    </template>
    <!-- 火漆密印 -->
    <template v-else-if="name === 'seal'">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.2l1.4 3.4 3.4 1.4-3.4 1.4L12 16.8l-1.4-3.4-3.4-1.4 3.4-1.4L12 7.2z" />
    </template>
    <!-- 天时/工作台/系统 -->
    <template v-else-if="name === 'sun'">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </template>
    <path v-else-if="name === 'moon'" d="M20 14.5A8 8 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5z" />
    <template v-else-if="name === 'globe'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5a13 13 0 0 1 0 17M12 3.5a13 13 0 0 0 0 17" />
    </template>
    <template v-else-if="name === 'map'">
      <polygon points="3 6 9 3.5 15 6 21 3.5 21 18 15 20.5 9 18 3 20.5 3 6" />
      <line x1="9" y1="3.5" x2="9" y2="18" />
      <line x1="15" y1="6" x2="15" y2="20.5" />
    </template>
    <template v-else-if="name === 'sliders'">
      <line x1="4" y1="6" x2="20" y2="6" />
      <circle cx="9" cy="6" r="2" fill="var(--dtc-surface)" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <circle cx="15" cy="12" r="2" fill="var(--dtc-surface)" />
      <line x1="4" y1="18" x2="20" y2="18" />
      <circle cx="10.5" cy="18" r="2" fill="var(--dtc-surface)" />
    </template>
    <template v-else-if="name === 'bell'">
      <path d="M18 8.5a6 6 0 0 0-12 0c0 6.5-2.8 8.5-2.8 8.5h17.6S18 15 18 8.5z" />
      <path d="M13.7 20.5a2 2 0 0 1-3.4 0" />
    </template>
    <template v-else-if="name === 'menu'">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v2.5M12 19v2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2.5 12H5M19 12h2.5M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </template>
    <template v-else-if="name === 'expand'">
      <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
    </template>
    <template v-else-if="name === 'close'">
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </template>
    <template v-else-if="name === 'return'">
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </template>
    <template v-else-if="name === 'search'">
      <circle cx="11" cy="11" r="6.5" />
      <line x1="16" y1="16" x2="20.5" y2="20.5" />
    </template>
    <template v-else-if="name === 'gallery'">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="9.5" r="1.5" />
      <path d="M20.5 16l-4.8-4.8a1.5 1.5 0 0 0-2.1 0L6 19.5" />
    </template>
    <template v-else-if="name === 'envelope'">
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3.5 6.5L12 13l8.5-6.5" />
    </template>
    <template v-else-if="name === 'layers'">
      <polygon points="12 3 21 7.8 12 12.6 3 7.8 12 3" />
      <polyline points="3 12.2 12 17 21 12.2" />
      <polyline points="3 16.5 12 21.3 21 16.5" />
    </template>
    <polyline v-else-if="name === 'chevron-down'" points="6 9 12 15 18 9" />
    <polyline v-else-if="name === 'chevron-up'" points="6 15 12 9 18 15" />
    <polyline v-else-if="name === 'chevron-right'" points="9 6 15 12 9 18" />
    <polyline v-else-if="name === 'chevron-left'" points="15 6 9 12 15 18" />
    <polyline v-else-if="name === 'check'" points="5 12.5 9.8 17.2 19 7.5" />
    <template v-else-if="name === 'zoom-in'">
      <circle cx="11" cy="11" r="6.5" />
      <line x1="16" y1="16" x2="20.5" y2="20.5" />
      <line x1="8.5" y1="11" x2="13.5" y2="11" />
      <line x1="11" y1="8.5" x2="11" y2="13.5" />
    </template>
    <template v-else-if="name === 'zoom-out'">
      <circle cx="11" cy="11" r="6.5" />
      <line x1="16" y1="16" x2="20.5" y2="20.5" />
      <line x1="8.5" y1="11" x2="13.5" y2="11" />
    </template>
    <template v-else-if="name === 'reset'">
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
      <polyline points="4.5 4.5 4.5 9 9 9" />
    </template>
    <template v-else-if="name === 'eye-off'">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2.5 2.5 0 0 0 2.8 2.8" />
      <path d="M9.4 5.5A9.6 9.6 0 0 1 12 5.2c5.5 0 9.2 5.6 9.5 6.8-.3.9-1.4 2.7-3.3 4.2M6.2 7.8C4.3 9.2 3.1 11 2.5 12c.4 1.2 4.1 6.8 9.5 6.8 1.4 0 2.7-.3 3.8-.9" />
    </template>
    <template v-else-if="name === 'crown'">
      <path d="M3.5 17.5L5.2 7.5L10 11.8L12 5.5L14 11.8L18.8 7.5L20.5 17.5H3.5Z" />
      <line x1="4.5" y1="20" x2="19.5" y2="20" />
    </template>
    <template v-else-if="name === 'pin'">
      <path d="M12 17v5" />
      <path d="M8.5 4h7l-1 5.5L17 12v1.5H7V12l2.5-2.5L8.5 4z" />
    </template>
    <template v-else-if="name === 'pin-off'">
      <path d="M3 3l18 18" />
      <path d="M12 17v5" />
      <path d="M9.5 4h6l-1 5.5L17 12v1.5h-2.5M7 13.5V12l2.2-2.2" />
    </template>
    <template v-else-if="name === 'arrow-up'">
      <line x1="12" y1="19" x2="12" y2="5" />
      <polyline points="6.5 10.5 12 5 17.5 10.5" />
    </template>
    <template v-else-if="name === 'arrow-down'">
      <line x1="12" y1="5" x2="12" y2="19" />
      <polyline points="6.5 13.5 12 19 17.5 13.5" />
    </template>
    <template v-else-if="name === 'spark'">
      <path d="M12 2.5L14 8.5L20 10.5L14 12.5L12 18.5L10 12.5L4 10.5L10 8.5L12 2.5Z" />
      <path d="M18.5 16L19.4 18.6L22 19.5L19.4 20.4L18.5 23L17.6 20.4L15 19.5L17.6 18.6L18.5 16Z" />
    </template>
    <!-- 兜底菱星 -->
    <polygon v-else points="12 3 19 12 12 21 5 12 12 3" />
  </svg>
</template>

<script setup lang="ts">
export type DtcIconName =
  | 'star' | 'heart' | 'flame' | 'bolt' | 'ripple' | 'blush' | 'diamond' | 'coin'
  | 'body' | 'status' | 'feather' | 'eye'
  | 'head' | 'top' | 'bottom' | 'inner' | 'socks'
  | 'bag' | 'food' | 'potion' | 'device' | 'scroll' | 'gift'
  | 'skills' | 'sword' | 'music' | 'mind' | 'craft' | 'seal'
  | 'sun' | 'moon' | 'globe' | 'map' | 'sliders' | 'bell' | 'menu'
  | 'expand' | 'close' | 'return' | 'search' | 'gallery' | 'envelope' | 'layers'
  | 'chevron-down' | 'chevron-up' | 'chevron-right' | 'chevron-left' | 'check'
  | 'zoom-in' | 'zoom-out' | 'reset' | 'eye-off' | 'crown'
  | 'pin' | 'pin-off' | 'arrow-up' | 'arrow-down' | 'spark';

withDefaults(
  defineProps<{
    name: DtcIconName | string;
    size?: number;
    strokeWidth?: number;
  }>(),
  { size: 15, strokeWidth: 1.5 },
);
</script>

<style scoped>
.dtc-svg-ico {
  flex: none;
  display: inline-block;
  vertical-align: middle;
}
</style>

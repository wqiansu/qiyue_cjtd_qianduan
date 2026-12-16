<template>
  <span
    v-for="edge in EDGES"
    :key="edge"
    class="dtc-wh"
    :class="'e-' + edge"
    aria-hidden="true"
    @pointerdown="$emit('resize', edge, $event)"
  ></span>
</template>

<script setup lang="ts">
import type { ResizeEdge } from '../lib/modal-window';

const EDGES: readonly ResizeEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

defineEmits<{
  (e: 'resize', edge: ResizeEdge, ev: PointerEvent): void;
}>();
</script>

<style scoped>
.dtc-wh { position: absolute; z-index: 20; touch-action: none; }
.dtc-wh.e-n { top: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.dtc-wh.e-s { bottom: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.dtc-wh.e-e { right: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
.dtc-wh.e-w { left: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
.dtc-wh.e-nw { top: 0; left: 0; width: 12px; height: 12px; cursor: nwse-resize; }
.dtc-wh.e-se { bottom: 0; right: 0; width: 12px; height: 12px; cursor: nwse-resize; }
.dtc-wh.e-ne { top: 0; right: 0; width: 12px; height: 12px; cursor: nesw-resize; }
.dtc-wh.e-sw { bottom: 0; left: 0; width: 12px; height: 12px; cursor: nesw-resize; }
</style>

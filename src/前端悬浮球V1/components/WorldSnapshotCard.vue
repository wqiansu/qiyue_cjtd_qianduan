<template>
  <div
    ref="cardEl"
    class="th-fab-snap"
    :class="[
      {
        'on-left': dockMode === 'hover' && snapOnLeft,
        pinned: dockMode === 'hover' && snapPinned,
        resizing: dockMode === 'hover' && snapResizing,
        'is-inline': dockMode === 'message',
        'is-collapsed': dockMode === 'message' && !inlineOpen,
        'is-qr-pop': dockMode === 'qr',
      },
      snapDaypart,
    ]"
    :style="cardStyle"
    data-swipe-ignore="true"
    @mouseenter="emit('card-enter')"
    @mouseleave="emit('card-leave')"
  >
    <!-- 四角缩放手柄（仅 hover 浮动态展示） -->
    <template v-if="dockMode === 'hover'">
      <span class="th-fab-snap-rz nw" title="拖动缩放（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'nw')" @dblclick.stop="emit('reset-size')"></span>
      <span class="th-fab-snap-rz ne" title="拖动缩放（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'ne')" @dblclick.stop="emit('reset-size')"></span>
      <span class="th-fab-snap-rz sw" title="拖动缩放（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'sw')" @dblclick.stop="emit('reset-size')"></span>
      <span class="th-fab-snap-rz se" title="拖动缩放（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'se')" @dblclick.stop="emit('reset-size')"></span>
    </template>

    <!-- 表头：世界信息胶囊 + 操作钮；最后一楼固定模式下点击整行表头可展开/收起 -->
    <div
      class="th-fab-snap-head"
      @click="onHeadClick"
    >
      <div class="th-fab-snap-wchips">
        <span v-if="dockMode === 'message'" class="th-fab-snap-inline-tag">
          世界速览
          <em v-if="snapshot.present.length">{{ snapshot.present.length }}人在场</em>
        </span>
        <span v-for="(f, i) in snapshot.world" :key="'w'+i" class="th-fab-snap-wchip">
          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="snapWIcon(f)"/></svg>
          <b>{{ f.label }}</b>{{ f.value }}
        </span>
      </div>
      <div class="th-fab-snap-acts" @click.stop>
        <!-- 快捷切换显示位置（同步外观设置：悬浮球 Hover / QR 栏 / 正文最后一楼） -->
        <button
          class="th-fab-snap-act th-fab-snap-act-dock"
          type="button"
          :title="`当前显示位置：${dockShortLabel}（点击切换：悬浮球 Hover / QR 栏 / 正文最后一楼）`"
          @click.stop="emit('cycle-dock')"
        >
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18"/></svg>
          <span>{{ dockShortLabel }}</span>
        </button>
        <!-- 仅 hover 态：钉住 + 尺寸复原 -->
        <template v-if="dockMode === 'hover'">
          <button class="th-fab-snap-act" type="button" :class="{ on: snapPinned }" :title="snapPinned ? '取消钉住' : '钉住卡片（可选中复制长文）'" @click.stop="emit('toggle-pin')">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16.5V22"/><path d="M8 3h8l-1.4 7 2.9 3.5H6.5L9.4 10z"/></svg>
          </button>
          <button v-if="hasCustomSize" class="th-fab-snap-act" type="button" title="尺寸复原为自动" @click.stop="emit('reset-size')">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3H4v5"/><path d="M15 21h5v-5"/><path d="M20 8V4h-4"/><path d="M4 16v4h4"/></svg>
          </button>
        </template>
        <button class="th-fab-snap-act" type="button" title="刷新" @click.stop="onRefreshClick">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v5h-5"/></svg>
        </button>
        <!-- 最后一楼模式：展开/收起按钮 -->
        <button
          v-if="dockMode === 'message'"
          class="th-fab-snap-act"
          type="button"
          :title="inlineOpen ? '收起速览卡' : '展开速览卡'"
          :aria-expanded="String(inlineOpen)"
          @click.stop="emit('toggle-inline')"
        >
          <svg class="th-fab-snap-chev" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <!-- hover 钉住态 或 qr 弹窗态：关闭按钮 -->
        <button
          v-if="(dockMode === 'hover' && snapPinned) || dockMode === 'qr'"
          class="th-fab-snap-act"
          type="button"
          title="关闭"
          @click.stop="emit('close')"
        >
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
    </div>

    <div v-show="dockMode !== 'message' || inlineOpen" ref="snapBodyEl" class="th-fab-snap-body">
      <div v-if="!snapshot.hasData" class="th-fab-snap-empty">暂时读不到世界/角色数据。开始对话或让状态栏更新后再看。</div>
      <template v-else>
        <!-- 第一排：主角通栏 -->
        <div v-if="snapHasUser" class="th-fab-snap-col-u">
          <div class="th-fab-snap-ucard">
            <div class="th-fab-snap-uhead">
              <div
                class="th-fab-snap-ava th-fab-snap-ava-user"
                :class="{ ph: !snapshot.user.avatar, zoom: !!snapshot.user.avatar }"
                :style="{ '--ava-c': snapshot.user.color }"
                :title="snapshot.user.avatar ? '点击看大图' : ''"
                @click.stop="emit('avatar-view', snapshot.user.avatar)"
              >
                <img v-if="snapshot.user.avatar && !brokenAvatars[snapshot.user.avatar]" :src="snapshot.user.avatar" alt="" @error="markBrokenAvatar(snapshot.user.avatar)" />
                <span v-else>{{ snapshot.user.initial }}</span>
              </div>
              <div class="th-fab-snap-uside">
                <div class="th-fab-snap-urow">
                  <span class="th-fab-snap-uname">{{ snapshot.user.name || '主角' }}<em>你</em></span>
                  <div v-if="snapshot.user.headline.length" class="th-fab-snap-hls">
                    <span v-for="(f, i) in snapshot.user.headline" :key="'uh'+i" class="th-fab-snap-hl"><b>{{ f.label }}</b>{{ f.value }}</span>
                  </div>
                  <div class="th-fab-snap-ubag">
                    <span class="th-fab-snap-money" title="金钱">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18"/></svg>
                      {{ snapshot.user.money }}
                    </span>
                    <button class="th-fab-snap-mini" type="button" title="背包（悬停看明细，点击直达背包）" @mouseenter="emit('bag-enter', $event, 'item')" @mouseleave="emit('bag-leave')" @click.stop="emit('bag-jump', 'item')">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v13H3z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/></svg>
                      背包<i>{{ snapshot.user.itemCount }}</i>
                    </button>
                    <button class="th-fab-snap-mini" type="button" title="技能（悬停看明细，点击直达技能）" @mouseenter="emit('bag-enter', $event, 'skill')" @mouseleave="emit('bag-leave')" @click.stop="emit('bag-jump', 'skill')">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 4a2 2 0 0 0-2 2v12"/></svg>
                      技能<i>{{ snapshot.user.skillCount }}</i>
                    </button>
                  </div>
                </div>
                <div v-if="snapshot.user.attrs.length" class="th-fab-snap-grp">
                  <span class="th-fab-snap-grp-t">修行属性</span>
                  <div class="th-fab-snap-attrs">
                    <span
                      v-for="(a, i) in snapshot.user.attrs"
                      :key="'ua'+i"
                      class="th-fab-snap-attr"
                      :class="[a.cls, { top: i < 3 }]"
                      :style="snapAttrStyle(a, i)"
                    >
                      <b>{{ a.name }}</b><i>{{ a.value }}</i>
                    </span>
                  </div>
                </div>
                <div v-if="snapshot.user.status.length || snapshot.user.clothing.length" class="th-fab-snap-urow2">
                  <div v-if="snapshot.user.status.length" class="th-fab-snap-grp">
                    <span class="th-fab-snap-grp-t">状态</span>
                    <div class="th-fab-snap-cards">
                      <span v-for="(s, i) in snapshot.user.status" :key="'us'+i" class="th-fab-snap-card th-fab-snap-card-st">
                        <span class="th-fab-snap-card-r1"><b>{{ s.name }}</b><em v-if="s.duration">{{ s.duration }}</em></span>
                        <span v-if="s.effect || s.source" class="th-fab-snap-card-r2"><i v-if="s.effect">{{ s.effect }}</i><u v-if="s.source">{{ s.source }}</u></span>
                      </span>
                    </div>
                  </div>
                  <div v-if="snapshot.user.clothing.length" class="th-fab-snap-grp th-fab-snap-grp-cl">
                    <span class="th-fab-snap-grp-t">穿着</span>
                    <div class="th-fab-snap-cards">
                      <span
                        v-for="(c, i) in snapshot.user.clothing"
                        :key="'uc'+i"
                        class="th-fab-snap-card th-fab-snap-card-cl"
                        :class="[snapDmgCls(c.dmg), { off: c.wear === '脱下' }]"
                        title="悬停看外观详情"
                        @mouseenter="emit('cloth-enter', $event, '', c.name)"
                        @mouseleave="emit('bag-leave')"
                      >
                        <span class="th-fab-snap-cl-r1">
                          <svg class="th-fab-snap-cl-ico" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3l4 3 4-3 3 2-2 5v11H7V10L5 5z"/></svg>
                          <b>{{ c.name }}</b>
                          <span v-if="c.part" class="th-fab-snap-cl-part">{{ c.part }}</span>
                        </span>
                        <span class="th-fab-snap-cl-r2">
                          <span class="th-fab-snap-cl-wear">{{ c.wear || '穿着' }}</span>
                          <span class="th-fab-snap-cl-dmg" :title="'破损状态：' + (c.dmg || '完好无缺')">
                            <s class="th-fab-snap-pips"><i></i><i></i><i></i></s>{{ c.dmg || '完好无缺' }}
                          </span>
                        </span>
                        <span v-if="c.state" class="th-fab-snap-cl-state" :title="'衣物状态：' + c.state">
                          <em>{{ c.state }}</em>
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="snapshot.user.fields.length" class="th-fab-snap-ubody">
              <div
                v-for="(f, i) in snapshot.user.fields"
                :key="'u'+i"
                class="th-fab-snap-field"
                :class="snapFieldCls(f.label)"
              >
                <span class="th-fab-snap-flabel">{{ f.label }}</span>
                <span class="th-fab-snap-fval">{{ f.value }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 在场角色 -->
        <div v-if="snapshot.present.length" class="th-fab-snap-col-n">
          <div class="th-fab-snap-sec-h">
            <span class="th-fab-snap-sec-t">在场角色<em>{{ snapshot.present.length }}</em></span>
            <span v-if="snapshot.present.length > 1" class="th-fab-snap-nav">
              <button
                v-for="(n, ni) in snapshot.present"
                :key="'nav'+ni"
                class="th-fab-snap-navdot"
                type="button"
                :class="{ ph: !n.avatar }"
                :style="{ '--ava-c': n.color }"
                :title="n.name"
                @click.stop="scrollToNpc(ni)"
              >
                <img v-if="n.avatar && !brokenAvatars[n.avatar]" :src="n.avatar" alt="" @error="markBrokenAvatar(n.avatar)" />
                <span v-else>{{ n.initial }}</span>
              </button>
            </span>
          </div>
          <div class="th-fab-snap-npc-list">
            <div
              v-for="(n, ni) in snapshot.present"
              :key="'n'+ni"
              :ref="el => setNpcRef(el, ni)"
              class="th-fab-snap-npc"
              :style="snapNpcStyle(n, ni)"
            >
              <div class="th-fab-snap-npc-head">
                <div class="th-fab-snap-npc-left">
                  <div
                    class="th-fab-snap-ava th-fab-snap-ava-npc"
                    :class="{ ph: !n.avatar, zoom: !!n.avatar }"
                    :style="{ '--ava-c': n.color }"
                    :title="n.avatar ? '点击看大图' : '点击去详情设置头像'"
                    @click.stop="n.avatar ? emit('avatar-view', n.avatar) : emit('npc-click', n.name)"
                  >
                    <img v-if="n.avatar && !brokenAvatars[n.avatar]" :src="n.avatar" alt="" @error="markBrokenAvatar(n.avatar)" />
                    <span v-else>{{ n.initial }}</span>
                    <span class="th-fab-snap-plate">{{ n.name }}</span>
                    <button
                      class="th-fab-snap-gallery"
                      type="button"
                      :class="{ empty: !n.galleryCount }"
                      :title="n.galleryCount ? '画廊 (' + n.galleryCount + ')' : '画廊（暂无图片，可添加）'"
                      @click.stop="emit('gallery-click', n.name)"
                    >
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                      <span v-if="n.galleryCount" class="th-fab-snap-gallery-cnt">{{ n.galleryCount }}</span>
                    </button>
                  </div>
                </div>
                <div class="th-fab-snap-npc-head-main">
                  <div class="th-fab-snap-npc-top">
                    <button class="th-fab-snap-npc-name" type="button" :title="'查看 ' + n.name + ' 详情'" @click.stop="emit('npc-click', n.name)">
                      详情
                      <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
                    </button>
                    <span v-for="(f, fi) in n.headline" :key="'nh'+fi" class="th-fab-snap-hl"><b>{{ f.label }}</b>{{ f.value }}</span>
                    <span v-for="(c, ci) in n.counts" :key="'ncnt'+ci" class="th-fab-snap-cnt">
                      <b>{{ c.label }}</b><i>{{ c.value }}</i>
                    </span>
                  </div>
                  <div v-if="n.moodTags.length" class="th-fab-snap-moods">
                    <span v-for="(t, ti) in n.moodTags" :key="'nmt'+ti" class="th-fab-snap-mood">{{ t }}</span>
                  </div>
                  <div v-if="n.metrics.length" class="th-fab-snap-metrics">
                    <span
                      v-for="(m, mi) in n.metrics"
                      :key="'nm'+mi"
                      class="th-fab-snap-metric"
                      :class="[m.cls, { hi: m.value >= 80 }]"
                      :style="{ '--p': m.value + '%' }"
                      :title="m.key + ' ' + m.value + ' / 100'"
                    >
                      <b>{{ m.label }}</b><s></s><i>{{ m.value }}</i>
                    </span>
                  </div>
                  <div v-if="n.status.length || n.clothing.length" class="th-fab-snap-npc-cards">
                    <div v-if="n.status.length" class="th-fab-snap-grp">
                      <span class="th-fab-snap-grp-t">状态</span>
                      <div class="th-fab-snap-cards">
                        <span v-for="(s, si) in n.status" :key="'ns'+si" class="th-fab-snap-card th-fab-snap-card-st">
                          <span class="th-fab-snap-card-r1"><b>{{ s.name }}</b><em v-if="s.duration">{{ s.duration }}</em></span>
                          <span v-if="s.effect || s.source" class="th-fab-snap-card-r2"><i v-if="s.effect">{{ s.effect }}</i><u v-if="s.source">{{ s.source }}</u></span>
                        </span>
                      </div>
                    </div>
                    <div v-if="n.clothing.length" class="th-fab-snap-grp th-fab-snap-grp-cl">
                      <span class="th-fab-snap-grp-t">穿着</span>
                      <div class="th-fab-snap-cards">
                        <span
                          v-for="(c, ci) in n.clothing"
                          :key="'nc'+ci"
                          class="th-fab-snap-card th-fab-snap-card-cl"
                          :class="[snapDmgCls(c.dmg), { off: c.wear === '脱下' }]"
                          title="悬停看外观详情"
                          @mouseenter="emit('cloth-enter', $event, n.name, c.name)"
                          @mouseleave="emit('bag-leave')"
                        >
                          <span class="th-fab-snap-cl-r1">
                            <svg class="th-fab-snap-cl-ico" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3l4 3 4-3 3 2-2 5v11H7V10L5 5z"/></svg>
                            <b>{{ c.name }}</b>
                            <span v-if="c.part" class="th-fab-snap-cl-part">{{ c.part }}</span>
                          </span>
                          <span class="th-fab-snap-cl-r2">
                            <span class="th-fab-snap-cl-wear">{{ c.wear || '穿着' }}</span>
                            <span class="th-fab-snap-cl-dmg" :title="'破损状态：' + (c.dmg || '完好无缺')">
                              <s class="th-fab-snap-pips"><i></i><i></i><i></i></s>{{ c.dmg || '完好无缺' }}
                            </span>
                          </span>
                          <span v-if="c.state" class="th-fab-snap-cl-state" :title="'衣物状态：' + c.state">
                            <em>{{ c.state }}</em>
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div v-if="n.fields.length" class="th-fab-snap-npc-body">
                <div v-for="(f, fi) in n.fields" :key="'nf'+fi" class="th-fab-snap-field" :class="snapFieldCls(f.label)">
                  <span class="th-fab-snap-flabel">{{ f.label }}</span>
                  <span class="th-fab-snap-fval">{{ f.value }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { WorldSnapshot } from '../status-bar-init';
import { pickExtraAttrSolidColor } from '../lib/config';
import type { SnapDockMode } from '../lib/world/world-store';
import { SNAP_DOCK_INFO } from '../lib/snap-dock';

export type SnapResizeDir = 'nw' | 'ne' | 'sw' | 'se';

const props = defineProps<{
  snapshot: WorldSnapshot;
  dockMode: SnapDockMode;
  requestedDock: SnapDockMode;
  inlineOpen: boolean;
  snapOnLeft: boolean;
  snapPinned: boolean;
  snapResizing: boolean;
  snapStyle: Record<string, string>;
  qrAnchorBottom: number;
  hasCustomSize: boolean;
}>();

const emit = defineEmits<{
  (e: 'card-enter'): void;
  (e: 'card-leave'): void;
  (e: 'resize-start', ev: PointerEvent, dir: SnapResizeDir): void;
  (e: 'reset-size'): void;
  (e: 'toggle-pin'): void;
  (e: 'refresh'): void;
  (e: 'close'): void;
  (e: 'toggle-inline'): void;
  (e: 'cycle-dock'): void;
  (e: 'npc-click', name: string): void;
  (e: 'gallery-click', name: string): void;
  (e: 'avatar-view', url: string): void;
  (e: 'bag-enter', ev: MouseEvent, kind: 'item' | 'skill'): void;
  (e: 'bag-leave'): void;
  (e: 'bag-jump', kind: 'item' | 'skill'): void;
  (e: 'cloth-enter', ev: MouseEvent, npcName: string, clothingName: string): void;
}>();

const cardEl = ref<HTMLElement | null>(null);
const snapBodyEl = ref<HTMLElement | null>(null);
const npcEls: (HTMLElement | null)[] = [];
const brokenAvatars = ref<Record<string, true>>({});

defineExpose({ cardEl });

function markBrokenAvatar(url: string) {
  if (url && !brokenAvatars.value[url]) brokenAvatars.value = { ...brokenAvatars.value, [url]: true };
}
function setNpcRef(el: any, idx: number) {
  npcEls[idx] = (el as HTMLElement) || null;
}
function scrollToNpc(idx: number) {
  const el = npcEls[idx];
  if (!el) return;
  if (props.dockMode === 'message') {
    try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch { /* ignore */ }
    return;
  }
  const box = snapBodyEl.value;
  if (!box) return;
  box.scrollTo({ top: Math.max(0, el.offsetTop - box.offsetTop - 8), behavior: 'smooth' });
}

function onHeadClick() {
  if (props.dockMode === 'message') emit('toggle-inline');
}

function onRefreshClick() {
  if (Object.keys(brokenAvatars.value).length) brokenAvatars.value = {};
  emit('refresh');
}

const dockShortLabel = computed(() => SNAP_DOCK_INFO[props.requestedDock]?.short || '悬浮球');

const cardStyle = computed<Record<string, string>>(() => {
  if (props.dockMode === 'hover') return props.snapStyle;
  if (props.dockMode === 'qr') return { bottom: `${props.qrAnchorBottom}px`, '--th-qr-bottom': `${props.qrAnchorBottom}px` };
  return {};
});

const SNAP_W_ICON: Record<string, string> = {
  日期: 'M8 2v4M16 2v4M3 9h18M4 5h16v16H4z',
  时间: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  天气: 'M5 17a4 4 0 0 1 .6-8A6 6 0 0 1 17 9.5a3.75 3.75 0 0 1-.4 7.5z',
  所处区域: 'M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  具体位置: 'M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
};
function snapWIcon(f: { label: string }): string {
  return SNAP_W_ICON[f.label] || SNAP_W_ICON['所处区域'];
}
const snapHasUser = computed(() => {
  const u = props.snapshot.user;
  return u.headline.length > 0 || u.fields.length > 0 || u.attrs.length > 0 || u.status.length > 0 || u.clothing.length > 0;
});
const snapDaypart = computed(() => {
  const t = props.snapshot.world.find(w => w.label === '时间')?.value || '';
  const h = Number((t.match(/(\d{1,2})\s*[:：时点]/) || [])[1]);
  if (!Number.isFinite(h)) return '';
  if (h < 5 || h >= 21) return 'dp-night';
  if (h < 9) return 'dp-dawn';
  if (h < 17) return 'dp-day';
  return 'dp-dusk';
});
function snapFieldCls(label: string): string {
  if (label === '内心想法') return 'th-fab-snap-field-quote';
  return label === '身体状态' || label === '本能渴望' || label === '姿态动作' ? 'th-fab-snap-field-long' : '';
}
function snapAttrStyle(a: { pct: number; cls: string }, i: number): Record<string, string> {
  const st: Record<string, string> = { '--p': `${a.pct}%` };
  if (!a.cls) st['--ac'] = pickExtraAttrSolidColor(i);
  return st;
}
const SNAP_DMG_CLS: Record<string, string> = { 完好无缺: 'dmg0', 轻微破损: 'dmg1', 中度破损: 'dmg2', 严重破坏: 'dmg3' };
function snapDmgCls(dmg: string): string {
  return SNAP_DMG_CLS[dmg] || 'dmg0';
}
function snapNpcStyle(n: { metrics: { key: string; value: number }[] }, idx: number): Record<string, string> {
  const v = (k: string) => n.metrics.find(m => m.key === k)?.value || 0;
  const heat = Math.max(v('情欲值'), v('兴奋值'));
  const shy = v('羞耻值');
  const love = v('心动值');
  const peak = Math.max(heat, shy, love);
  const hue = heat >= shy && heat >= love ? '340, 92%, 62%' : shy > love ? '224, 76%, 64%' : '350, 100%, 74%';
  return { '--aura': `hsla(${hue}, ${(0.05 + (peak / 100) * 0.3).toFixed(3)})`, '--stagger': `${Math.min(idx, 6) * 40}ms` };
}
</script>

<style lang="scss" src="./world-snapshot-card.scss"></style>

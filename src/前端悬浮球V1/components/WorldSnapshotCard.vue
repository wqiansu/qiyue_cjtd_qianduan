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

    <!-- 表头：世界信息胶囊 + 快捷操作；最后一楼模式下点击整行表头可展开/收起 -->
    <div class="th-fab-snap-head" @click="onHeadClick">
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
        <div class="th-snap-zoom-grp" title="缩放世界速览（点击中间复位 100%）">
          <button class="th-fab-snap-act th-snap-zoom-btn" type="button" title="缩小速览" @click.stop="stepZoom(-10)">−</button>
          <button class="th-fab-snap-act th-snap-zoom-val" type="button" title="复位 100%" @click.stop="resetZoom">{{ snapZoom }}%</button>
          <button class="th-fab-snap-act th-snap-zoom-btn" type="button" title="放大速览" @click.stop="stepZoom(10)">+</button>
        </div>
        <button
          class="th-fab-snap-act th-fab-snap-act-dock"
          type="button"
          :title="`当前显示位置：${dockShortLabel}（点击切换：悬浮球 Hover / QR 栏 / 正文最后一楼）`"
          @click.stop="emit('cycle-dock')"
        >
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18"/></svg>
          <span>{{ dockShortLabel }}</span>
        </button>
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

    <div v-show="dockMode !== 'message' || inlineOpen" ref="snapBodyEl" class="th-fab-snap-body th-snap-tabbed-body" :style="snapBodyZoomStyle">
      <div v-if="!snapshot.hasData" class="th-fab-snap-empty">暂时读不到世界/角色数据。开始对话或让状态栏更新后再看。</div>
      <template v-else>
        <!-- 分页切换栏：点击即切主角 / 各在场 NPC / 离场名册，彻底告别长页面上下狂滑 -->
        <div class="th-snap-tabs" role="tablist" aria-label="角色页面切换">
          <button
            class="th-snap-tab"
            :class="{ active: resolvedTab === 'user' }"
            type="button"
            role="tab"
            :aria-selected="String(resolvedTab === 'user')"
            @click.stop="selectTab('user')"
          >
            <span class="th-snap-tab-ava" :style="{ '--ava-c': snapshot.user.color }">
              <img v-if="snapshot.user.avatar && !brokenAvatars[snapshot.user.avatar]" :src="snapshot.user.avatar" alt="" @error="markBrokenAvatar(snapshot.user.avatar)" />
              <span v-else>{{ snapshot.user.initial || '主' }}</span>
            </span>
            <span class="th-snap-tab-name">{{ snapshot.user.name || '主角' }}</span>
            <em class="th-snap-tab-tag th-snap-tab-tag-user">主角</em>
          </button>

          <button
            v-for="n in snapshot.present"
            :key="'tab-' + n.name"
            class="th-snap-tab"
            :class="{ active: resolvedTab === 'npc:' + n.name }"
            type="button"
            role="tab"
            :aria-selected="String(resolvedTab === 'npc:' + n.name)"
            @click.stop="selectTab('npc:' + n.name)"
          >
            <span class="th-snap-tab-ava" :style="{ '--ava-c': n.color }">
              <img v-if="n.avatar && !brokenAvatars[n.avatar]" :src="n.avatar" alt="" @error="markBrokenAvatar(n.avatar)" />
              <span v-else>{{ n.initial }}</span>
            </span>
            <span class="th-snap-tab-name">{{ n.name }}</span>
            <span class="th-snap-tab-dot" title="在场"></span>
          </button>

          <button
            v-if="snapshot.absent.length"
            class="th-snap-tab th-snap-tab-roster"
            :class="{ active: resolvedTab === 'absent' }"
            type="button"
            role="tab"
            :aria-selected="String(resolvedTab === 'absent')"
            @click.stop="selectTab('absent')"
          >
            <span class="th-snap-tab-name">离场名册</span>
            <em class="th-snap-tab-cnt">{{ snapshot.absent.length }}</em>
          </button>
        </div>

        <!-- 离场名册选人条（仅切换到「离场名册」页时出现，内置快速搜索） -->
        <div v-if="resolvedTab === 'absent' && snapshot.absent.length" class="th-snap-roster-wrap">
          <div class="th-snap-roster-tools">
            <input
              v-model.trim="absentQuery"
              class="th-snap-roster-search"
              type="search"
              placeholder="筛选离场角色（姓名 / 身份）..."
              @click.stop
            />
            <span class="th-snap-roster-stat">{{ filteredAbsent.length }} / {{ snapshot.absent.length }} 位</span>
          </div>
          <div class="th-snap-roster-bar">
            <button
              v-for="n in filteredAbsent"
              :key="'abs-' + n.name"
              class="th-snap-roster-chip"
              :class="{ active: selectedAbsentName === n.name }"
              type="button"
              @click.stop="selectAbsent(n.name)"
            >
              <span class="th-snap-tab-ava" :style="{ '--ava-c': n.color }">
                <img v-if="n.avatar && !brokenAvatars[n.avatar]" :src="n.avatar" alt="" @error="markBrokenAvatar(n.avatar)" />
                <span v-else>{{ n.initial }}</span>
              </span>
              <span class="th-snap-roster-cname">{{ n.name }}</span>
            </button>
            <span v-if="!filteredAbsent.length" class="th-snap-roster-empty">没有匹配的离场角色</span>
          </div>
        </div>

        <!-- 当前选中角色的全量变量页面卡 -->
        <div v-if="activeActor" class="th-snap-page" :class="{ 'is-user': isUserPage, 'is-npc': !isUserPage }" :style="isUserPage ? undefined : snapNpcStyle(activeActor)">
          <!-- 1. 头部档案卡：头像 + 基本信息 + 货币/背包/技能/详情入口 + 心情 + 五维情感 -->
          <div class="th-snap-hero">
            <div class="th-snap-hero-left">
              <div
                class="th-fab-snap-ava th-snap-hero-ava"
                :class="{ ph: !activeActor.avatar, zoom: !!activeActor.avatar }"
                :style="{ '--ava-c': activeActor.color }"
                :title="activeActor.avatar ? '点击看大图' : (isUserPage ? '' : '点击去详情设置头像')"
                @click.stop="activeActor.avatar ? emit('avatar-view', activeActor.avatar) : (!isUserPage && emit('npc-click', activeActor.name))"
              >
                <img v-if="activeActor.avatar && !brokenAvatars[activeActor.avatar]" :src="activeActor.avatar" alt="" @error="markBrokenAvatar(activeActor.avatar)" />
                <span v-else>{{ activeActor.initial || '?' }}</span>
                <span class="th-fab-snap-plate">{{ activeActor.name || '主角' }}</span>
                <button
                  v-if="!isUserPage"
                  class="th-fab-snap-gallery"
                  type="button"
                  :class="{ empty: !activeActor.galleryCount }"
                  :title="activeActor.galleryCount ? '画廊 (' + activeActor.galleryCount + ')' : '画廊（暂无图片，可添加）'"
                  @click.stop="emit('gallery-click', activeActor.name)"
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                  <span v-if="activeActor.galleryCount" class="th-fab-snap-gallery-cnt">{{ activeActor.galleryCount }}</span>
                </button>
              </div>
            </div>

            <div class="th-snap-hero-main">
              <div class="th-snap-hero-top">
                <span class="th-snap-hero-name">
                  {{ activeActor.name || '主角' }}
                  <em v-if="isUserPage" class="th-snap-role-badge is-user">主角</em>
                  <em v-else class="th-snap-role-badge" :class="activeActor.present ? 'is-present' : 'is-absent'">{{ activeActor.present ? '在场' : '离场' }}</em>
                </span>
                <div class="th-snap-hero-meta">
                  <span v-for="(f, i) in activeActor.headline" :key="'hl'+i" class="th-fab-snap-hl"><b>{{ f.label }}</b>{{ f.value }}</span>
                  <span v-for="(c, i) in activeActor.currencies" :key="'cur'+i" class="th-fab-snap-money" :title="c.label">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18"/></svg>
                    <span>{{ c.label === '金钱' ? c.value : `${c.label} ${c.value}` }}</span>
                  </span>
                </div>
                <div class="th-snap-hero-btns">
                  <template v-if="isUserPage">
                    <button class="th-fab-snap-mini" type="button" title="直达背包管理" @mouseenter="emit('bag-enter', $event, 'item')" @mouseleave="emit('bag-leave')" @click.stop="emit('bag-jump', 'item')">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v13H3z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/></svg>
                      背包<i>{{ activeActor.itemCount }}</i>
                    </button>
                    <button class="th-fab-snap-mini" type="button" title="直达技能管理" @mouseenter="emit('bag-enter', $event, 'skill')" @mouseleave="emit('bag-leave')" @click.stop="emit('bag-jump', 'skill')">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 4a2 2 0 0 0-2 2v12"/></svg>
                      技能<i>{{ activeActor.skillCount }}</i>
                    </button>
                  </template>
                  <button v-else class="th-fab-snap-npc-name" type="button" :title="'打开 ' + activeActor.name + ' 完整编辑弹窗'" @click.stop="emit('npc-click', activeActor.name)">
                    打开详情
                    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
                  </button>
                </div>
              </div>

              <!-- 情绪标签 + 亲密计数 -->
              <div v-if="activeActor.moodTags.length || activeActor.counts.length" class="th-snap-subrow">
                <div v-if="activeActor.moodTags.length" class="th-fab-snap-moods">
                  <span v-for="(t, ti) in activeActor.moodTags" :key="'mt'+ti" class="th-fab-snap-mood">{{ t }}</span>
                </div>
                <div v-if="activeActor.counts.length" class="th-snap-counts">
                  <span v-for="(c, ci) in activeActor.counts" :key="'cnt'+ci" class="th-fab-snap-cnt">
                    <b>{{ c.label }}</b><i>{{ c.value }}</i>
                  </span>
                </div>
              </div>

              <!-- 情感五维条（NPC） -->
              <div v-if="activeActor.metrics.length" class="th-fab-snap-metrics">
                <span
                  v-for="(m, mi) in activeActor.metrics"
                  :key="'m'+mi"
                  class="th-fab-snap-metric"
                  :class="[m.cls, { hi: m.value >= 80 }]"
                  :style="{ '--p': m.value + '%' }"
                  :title="m.key + ' ' + m.value + ' / 100'"
                >
                  <b>{{ m.label }}</b><s></s><i>{{ m.value }}</i>
                </span>
              </div>

              <!-- 修行属性（主角 & NPC 全量展示） -->
              <div v-if="activeActor.attrs.length" class="th-fab-snap-grp">
                <span class="th-fab-snap-grp-t">修行属性<em>{{ activeActor.attrs.length }}</em></span>
                <div class="th-fab-snap-attrs">
                  <span
                    v-for="(a, i) in activeActor.attrs"
                    :key="'at'+i"
                    class="th-fab-snap-attr"
                    :class="[a.cls, { top: i < 3 && a.value > 0 }]"
                    :style="snapAttrStyle(a, i)"
                  >
                    <b>{{ a.name }}</b><i>{{ a.value }}</i>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. 实时状态描写与内心（零截断全展开） -->
          <div v-if="activeActor.fields.length" class="th-snap-sec">
            <span class="th-fab-snap-grp-t">当前状态与描写</span>
            <div class="th-snap-fields-grid">
              <div
                v-for="(f, fi) in activeActor.fields"
                :key="'f'+fi"
                class="th-fab-snap-field"
                :class="snapFieldCls(f.label)"
              >
                <span class="th-fab-snap-flabel">{{ f.label }}</span>
                <span class="th-fab-snap-fval">{{ f.value }}</span>
              </div>
            </div>
          </div>

          <!-- 3. 状态 & 当前穿着（双列 Bento，含完整衣物外观/评价） -->
          <div v-if="activeActor.status.length || activeActor.clothing.length" class="th-snap-bento">
            <div v-if="activeActor.status.length" class="th-snap-box">
              <span class="th-fab-snap-grp-t">当前状态<em>{{ activeActor.status.length }}</em></span>
              <div class="th-fab-snap-cards">
                <span v-for="(s, si) in activeActor.status" :key="'st'+si" class="th-fab-snap-card th-fab-snap-card-st">
                  <span class="th-fab-snap-card-r1"><b>{{ s.name }}</b><em v-if="s.duration">{{ s.duration }}</em></span>
                  <span v-if="s.effect || s.source" class="th-fab-snap-card-r2"><i v-if="s.effect">{{ s.effect }}</i><u v-if="s.source">{{ s.source }}</u></span>
                </span>
              </div>
            </div>

            <div v-if="activeActor.clothing.length" class="th-snap-box th-snap-box-wide">
              <span class="th-fab-snap-grp-t">当前穿着<em>{{ activeActor.clothing.length }}</em></span>
              <div class="th-fab-snap-cards">
                <span
                  v-for="(c, ci) in activeActor.clothing"
                  :key="'cl'+ci"
                  class="th-fab-snap-card th-fab-snap-card-cl"
                  :class="[snapDmgCls(c.dmg), { off: c.wear === '脱下' }]"
                  title="悬停看外观浮窗"
                  @mouseenter="emit('cloth-enter', $event, isUserPage ? '' : activeActor.name, c.name)"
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
                  <span v-if="c.state" class="th-fab-snap-cl-state"><em>{{ c.state }}</em></span>
                  <span v-if="c.detail" class="th-snap-cl-detail">{{ c.detail }}</span>
                  <span v-if="c.comment" class="th-snap-cl-comment">{{ c.comment }}</span>
                </span>
              </div>
            </div>
          </div>

          <!-- 4. 拥有物品 & 拥有技能（直接全量展开，无需悬停翻找） -->
          <div v-if="activeActor.items.length || activeActor.skills.length" class="th-snap-bento">
            <div v-if="activeActor.items.length" class="th-snap-box">
              <span class="th-fab-snap-grp-t">拥有物品<em>{{ activeActor.items.length }}</em></span>
              <div class="th-snap-inv-list">
                <div v-for="(it, ii) in activeActor.items" :key="'it'+ii" class="th-snap-inv-card">
                  <div class="th-snap-inv-hd">
                    <b>{{ it.name }}</b>
                    <em v-if="it.count">×{{ it.count }}</em>
                  </div>
                  <div v-if="it.effect" class="th-snap-inv-eff">{{ it.effect }}</div>
                  <div v-if="it.desc && it.desc !== it.effect" class="th-snap-inv-desc">{{ it.desc }}</div>
                  <div v-if="it.extra" class="th-snap-inv-extra">{{ it.extra }}</div>
                </div>
              </div>
            </div>

            <div v-if="activeActor.skills.length" class="th-snap-box">
              <span class="th-fab-snap-grp-t">拥有技能<em>{{ activeActor.skills.length }}</em></span>
              <div class="th-snap-inv-list">
                <div v-for="(sk, si) in activeActor.skills" :key="'sk'+si" class="th-snap-inv-card th-snap-inv-skill">
                  <div class="th-snap-inv-hd">
                    <b>{{ sk.name }}</b>
                    <em v-if="sk.level">Lv.{{ sk.level }}</em>
                  </div>
                  <div v-if="sk.effect" class="th-snap-inv-eff">{{ sk.effect }}</div>
                  <div v-if="sk.desc && sk.desc !== sk.effect" class="th-snap-inv-desc">{{ sk.desc }}</div>
                  <div v-if="sk.extra" class="th-snap-inv-extra">{{ sk.extra }}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- 5. 其余自定义/扩展变量（100% 兜底展示所有剩余 MVU 变量） -->
          <div v-if="activeActor.extra.length" class="th-snap-sec">
            <span class="th-fab-snap-grp-t">其余变量<em>{{ activeActor.extra.length }}</em></span>
            <div class="th-snap-extra-grid">
              <div v-for="(ex, ei) in activeActor.extra" :key="'ex'+ei" class="th-snap-extra-item">
                <b>{{ ex.label }}</b>
                <span>{{ ex.value }}</span>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { SnapActor, WorldSnapshot } from '../status-bar-init';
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
const brokenAvatars = ref<Record<string, true>>({});
const activeTab = ref<string>('user');
const selectedAbsentName = ref<string>('');
const absentQuery = ref<string>('');
const LS_SNAP_ZOOM = '_th_snap_zoom_v1';
const snapZoom = ref<number>((() => {
  try {
    const n = Number(localStorage.getItem(LS_SNAP_ZOOM));
    if (Number.isFinite(n) && n >= 70 && n <= 135) return Math.round(n);
  } catch { /* ignore */ }
  return 100;
})());
const snapBodyZoomStyle = computed<Record<string, string>>(() =>
  snapZoom.value === 100 ? {} : { zoom: String(snapZoom.value / 100) },
);
function stepZoom(delta: number) {
  const next = Math.max(70, Math.min(135, snapZoom.value + delta));
  snapZoom.value = next;
  try { localStorage.setItem(LS_SNAP_ZOOM, String(next)); } catch { /* ignore */ }
}
function resetZoom() {
  snapZoom.value = 100;
  try { localStorage.setItem(LS_SNAP_ZOOM, '100'); } catch { /* ignore */ }
}

defineExpose({ cardEl });

const filteredAbsent = computed(() => {
  const list = props.snapshot.absent;
  const q = absentQuery.value.trim().toLowerCase();
  if (!q) return list;
  return list.filter(n => {
    if (n.name.toLowerCase().includes(q)) return true;
    return n.headline.some(h => h.value.toLowerCase().includes(q));
  });
});

function selectAbsent(name: string) {
  selectedAbsentName.value = name;
}

function markBrokenAvatar(url: string) {
  if (url && !brokenAvatars.value[url]) brokenAvatars.value = { ...brokenAvatars.value, [url]: true };
}

function selectTab(tab: string) {
  activeTab.value = tab;
  if (tab === 'absent' && !selectedAbsentName.value && props.snapshot.absent.length) {
    selectedAbsentName.value = props.snapshot.absent[0].name;
  }
  if (snapBodyEl.value && props.dockMode !== 'message') {
    snapBodyEl.value.scrollTop = 0;
  }
}

watch(() => props.snapshot.absent, (list) => {
  if (!list.length) { selectedAbsentName.value = ''; return; }
  if (!list.some(n => n.name === selectedAbsentName.value)) {
    selectedAbsentName.value = list[0].name;
  }
}, { immediate: true });

const resolvedTab = computed<string>(() => {
  const cur = activeTab.value;
  if (cur === 'user') return 'user';
  if (cur === 'absent') return props.snapshot.absent.length ? 'absent' : 'user';
  if (cur.startsWith('npc:')) {
    const nm = cur.slice(4);
    if (props.snapshot.present.some(n => n.name === nm)) return cur;
    return props.snapshot.present.length ? 'npc:' + props.snapshot.present[0].name : 'user';
  }
  return 'user';
});

const isUserPage = computed(() => resolvedTab.value === 'user');

const activeActor = computed<SnapActor | null>(() => {
  const t = resolvedTab.value;
  if (t === 'user') return props.snapshot.user;
  if (t === 'absent') {
    return props.snapshot.absent.find(n => n.name === selectedAbsentName.value) || props.snapshot.absent[0] || null;
  }
  if (t.startsWith('npc:')) {
    const nm = t.slice(4);
    return props.snapshot.present.find(n => n.name === nm) || props.snapshot.present[0] || null;
  }
  return props.snapshot.user;
});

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
  return 'th-fab-snap-field-long';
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
function snapNpcStyle(n: { metrics: { key: string; value: number }[] }): Record<string, string> {
  const v = (k: string) => n.metrics.find(m => m.key === k)?.value || 0;
  const heat = Math.max(v('情欲值'), v('兴奋值'));
  const shy = v('羞耻值');
  const love = v('心动值');
  const peak = Math.max(heat, shy, love);
  const hue = heat >= shy && heat >= love ? '340, 92%, 62%' : shy > love ? '224, 76%, 64%' : '350, 100%, 74%';
  return { '--aura': `hsla(${hue}, ${(0.05 + (peak / 100) * 0.25).toFixed(3)})` };
}
</script>

<style lang="scss" src="./world-snapshot-card.scss"></style>

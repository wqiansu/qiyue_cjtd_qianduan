<template>
  <div
    ref="cardEl"
    class="th-fab-snap"
    :class="[
      {
        'on-left': dockMode === 'hover' && snapOnLeft,
        pinned: dockMode === 'hover' && snapPinned,
        resizing: (dockMode === 'hover' && snapResizing) || localResizing,
        'is-inline': dockMode === 'message',
        'is-inline-sized': dockMode === 'message' && inlineCustomH !== null,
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
    <!-- Hover 浮动态：四角自由拖拽缩放手柄 -->
    <template v-if="dockMode === 'hover'">
      <span class="th-fab-snap-rz nw" title="拖动缩放窗口大小（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'nw')" @dblclick.stop="emit('reset-size')"></span>
      <span class="th-fab-snap-rz ne" title="拖动缩放窗口大小（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'ne')" @dblclick.stop="emit('reset-size')"></span>
      <span class="th-fab-snap-rz sw" title="拖动缩放窗口大小（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'sw')" @dblclick.stop="emit('reset-size')"></span>
      <span class="th-fab-snap-rz se" title="拖动缩放窗口大小（双击复原）" @pointerdown.stop="emit('resize-start', $event, 'se')" @dblclick.stop="emit('reset-size')"></span>
    </template>

    <!-- QR 栏弹层态：上 / 左 / 右 / 上左 / 上右 自由拖拽缩放手柄 -->
    <template v-else-if="dockMode === 'qr'">
      <span class="th-fab-snap-edge n" title="向上/下拖动调整高度（双击复原）" @pointerdown.stop="startLocalResize($event, 'n')" @dblclick.stop="resetLocalSize"></span>
      <span class="th-fab-snap-edge w" title="向左/右拖动调整宽度（双击复原）" @pointerdown.stop="startLocalResize($event, 'w')" @dblclick.stop="resetLocalSize"></span>
      <span class="th-fab-snap-edge e" title="向左/右拖动调整宽度（双击复原）" @pointerdown.stop="startLocalResize($event, 'e')" @dblclick.stop="resetLocalSize"></span>
      <span class="th-fab-snap-rz nw" title="拖动缩放窗口大小（双击复原）" @pointerdown.stop="startLocalResize($event, 'nw')" @dblclick.stop="resetLocalSize"></span>
      <span class="th-fab-snap-rz ne" title="拖动缩放窗口大小（双击复原）" @pointerdown.stop="startLocalResize($event, 'ne')" @dblclick.stop="resetLocalSize"></span>
    </template>

    <!-- 正文最后一楼内嵌态：底边 / 右边 / 右下角 自由拖拽缩放手柄 -->
    <template v-else-if="dockMode === 'message' && inlineOpen">
      <span class="th-fab-snap-edge s" title="向下/上拖动调整速览高度（双击复原自适应）" @pointerdown.stop="startLocalResize($event, 's')" @dblclick.stop="resetLocalSize"></span>
      <span class="th-fab-snap-edge e" title="向左/右拖动调整速览宽度（双击复原）" @pointerdown.stop="startLocalResize($event, 'e')" @dblclick.stop="resetLocalSize"></span>
      <span class="th-fab-snap-rz se is-visible" title="拖动缩放速览宽高（双击复原）" @pointerdown.stop="startLocalResize($event, 'se')" @dblclick.stop="resetLocalSize"></span>
    </template>

    <!-- 顶栏：世界时间/天气/地点胶囊 + 工具按钮 -->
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
        <button
          class="th-fab-snap-act th-fab-snap-act-dock"
          type="button"
          :title="`当前显示位置：${dockShortLabel}（点击切换：悬浮球 Hover / QR 栏 / 正文最后一楼）`"
          @click.stop="emit('cycle-dock')"
        >
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18"/></svg>
          <span>{{ dockShortLabel }}</span>
        </button>
        <button v-if="dockMode === 'hover'" class="th-fab-snap-act" type="button" :class="{ on: snapPinned }" :title="snapPinned ? '取消钉住' : '钉住卡片（可选中复制长文）'" @click.stop="emit('toggle-pin')">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16.5V22"/><path d="M8 3h8l-1.4 7 2.9 3.5H6.5L9.4 10z"/></svg>
        </button>
        <button v-if="anyCustomSize" class="th-fab-snap-act" type="button" title="复原默认尺寸" @click.stop="onResetAnySize">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3H4v5"/><path d="M15 21h5v-5"/><path d="M20 8V4h-4"/><path d="M4 16v4h4"/></svg>
        </button>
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

    <!-- 主体：角色分页轨道 + 瓷韵画册双栏角色档案 -->
    <div v-show="dockMode !== 'message' || inlineOpen" ref="snapBodyEl" class="th-fab-snap-body th-snap-tabbed-body">
      <div v-if="!snapshot.hasData" class="th-fab-snap-empty">暂时读不到世界/角色数据。开始对话或让状态栏更新后再看。</div>
      <template v-else>
        <!-- 分页轨道：一人一页，清爽切换主角 / 在场 NPC / 离场名册 -->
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

        <!-- 离场名册快速筛选条 -->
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

        <!-- 瓷韵画册双栏角色档案页（左：3:4 立绘展柜 + 情感仪表 + 快捷动作；右：全量结构化档案） -->
        <div
          v-if="activeActor"
          class="th-sd-dossier"
          :class="{ 'is-user': isUserPage, 'is-npc': !isUserPage }"
          :style="isUserPage ? undefined : snapNpcStyle(activeActor)"
        >
          <!-- 左纵栏：立绘展柜 + 快捷动作 + 情绪与五维情感仪 -->
          <aside class="th-sd-side" :class="{ 'has-panel': !!(activeActor.moodTags.length || activeActor.counts.length || activeActor.metrics.length) }">
            <div
              class="th-sd-portrait"
              :class="{ ph: !hasValidAvatar, 'is-compact': !hasValidAvatar, zoom: hasValidAvatar }"
              :style="{ '--ava-c': activeActor.color }"
              :title="hasValidAvatar ? '点击查看高清原图' : (isUserPage ? '点击打开本地图库设置头像' : '点击打开角色详情')"
              role="button"
              tabindex="0"
              @click.stop="onPortraitClick()"
              @keydown.enter.prevent.stop="onPortraitClick()"
              @keydown.space.prevent.stop="onPortraitClick()"
            >
              <img v-if="hasValidAvatar" :src="activeActor.avatar" alt="" @error="markBrokenAvatar(activeActor.avatar)" />
              <span v-else class="th-sd-portrait-init">{{ activeActor.initial || '?' }}</span>

              <span class="th-sd-presence" :class="isUserPage ? 'is-user' : (activeActor.present ? 'is-present' : 'is-absent')">
                <i></i>{{ isUserPage ? '主角' : (activeActor.present ? '在场' : '离场') }}
              </span>

              <button
                v-if="!isUserPage && hasValidAvatar && activeActor.galleryCount > 0"
                class="th-sd-gal-btn"
                type="button"
                :title="'打开画廊（共 ' + activeActor.galleryCount + ' 张）'"
                @click.stop="emit('gallery-click', activeActor.name)"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                <span>{{ activeActor.galleryCount }}</span>
              </button>

              <div class="th-sd-scrim">
                <div class="th-sd-scrim-name">{{ activeActor.name || '主角' }}</div>
                <div v-if="primarySubtitle" class="th-sd-scrim-sub">{{ primarySubtitle }}</div>
              </div>
            </div>

            <!-- 快捷功能按钮 -->
            <div class="th-sd-actions">
              <template v-if="isUserPage">
                <button class="th-sd-act-btn" type="button" title="直达背包管理" @mouseenter="emit('bag-enter', $event, 'item')" @mouseleave="emit('bag-leave')" @click.stop="emit('bag-jump', 'item')">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v13H3z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/></svg>
                  <span>背包</span><em>{{ activeActor.itemCount }}</em>
                </button>
                <button class="th-sd-act-btn" type="button" title="直达技能管理" @mouseenter="emit('bag-enter', $event, 'skill')" @mouseleave="emit('bag-leave')" @click.stop="emit('bag-jump', 'skill')">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 4a2 2 0 0 0-2 2v12"/></svg>
                  <span>技能</span><em>{{ activeActor.skillCount }}</em>
                </button>
              </template>
              <template v-else>
                <button class="th-sd-act-btn is-accent" type="button" :title="'打开 ' + activeActor.name + ' 完整编辑档案'" @click.stop="emit('npc-click', activeActor.name)">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                  <span>编辑档案</span>
                </button>
                <button class="th-sd-act-btn" type="button" :title="'打开 ' + activeActor.name + ' 本地画廊'" @click.stop="emit('gallery-click', activeActor.name)">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                  <span>画廊</span><em>{{ activeActor.galleryCount }}</em>
                </button>
              </template>
            </div>

            <!-- 情绪、亲密计数与五维情感仪 -->
            <div v-if="activeActor.moodTags.length || activeActor.counts.length || activeActor.metrics.length" class="th-sd-panel">
              <div v-if="activeActor.moodTags.length" class="th-sd-moods">
                <span v-for="(t, ti) in activeActor.moodTags" :key="'mt'+ti" class="th-sd-mood">{{ t }}</span>
              </div>

              <div v-if="activeActor.metrics.length" class="th-sd-gauges">
                <div
                  v-for="(m, mi) in activeActor.metrics"
                  :key="'m'+mi"
                  class="th-sd-gauge"
                  :class="[m.cls, { hi: m.value >= 80 }]"
                  :style="{ '--p': m.value + '%' }"
                  :title="m.key + ' ' + m.value + ' / 100'"
                >
                  <span class="th-sd-g-lab">{{ m.label }}</span>
                  <span class="th-sd-g-track"><i></i></span>
                  <b class="th-sd-g-val">{{ m.value }}</b>
                </div>
              </div>

              <div v-if="activeActor.counts.length" class="th-sd-counts">
                <span v-for="(c, ci) in activeActor.counts" :key="'cnt'+ci" class="th-sd-cnt">
                  <b>{{ c.label }}</b><i>{{ c.value }}</i>
                </span>
              </div>
            </div>
          </aside>

          <!-- 右主栏：结构化全量变量信息流 -->
          <div class="th-sd-main">
            <!-- 1. 档案抬头与基础资料胶囊 -->
            <header class="th-sd-header">
              <div class="th-sd-title-row">
                <h3 class="th-sd-name">{{ activeActor.name || '主角' }}</h3>
                <div v-if="activeActor.currencies.length" class="th-sd-currencies">
                  <span v-for="(c, i) in activeActor.currencies" :key="'cur'+i" class="th-sd-money" :title="c.label">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18"/></svg>
                    <span>{{ c.label === '金钱' ? c.value : `${c.label} ${c.value}` }}</span>
                  </span>
                </div>
              </div>
              <div v-if="activeActor.headline.length" class="th-sd-meta-pills">
                <span v-for="(f, i) in activeActor.headline" :key="'hl'+i" class="th-sd-meta-pill">
                  <b>{{ f.label }}</b><span>{{ f.value }}</span>
                </span>
              </div>
            </header>

            <!-- 2. 内心独白 / 本能渴望 / 实时描写（零截断阅读体验） -->
            <section v-if="activeActor.fields.length" class="th-sd-sec">
              <div class="th-sd-sec-hd"><span>此刻神态与心声</span></div>
              <div v-if="thoughtField || cravingField" class="th-sd-spotlight">
                <div v-if="thoughtField" class="th-sd-quote">
                  <span class="th-sd-quote-lab">{{ thoughtField.label }}</span>
                  <p class="th-sd-quote-txt">{{ thoughtField.value }}</p>
                </div>
                <div v-if="cravingField" class="th-sd-craving">
                  <span class="th-sd-craving-lab">{{ cravingField.label }}</span>
                  <p class="th-sd-craving-txt">{{ cravingField.value }}</p>
                </div>
              </div>
              <div v-if="narrativeFields.length" class="th-sd-prose-grid">
                <div v-for="(f, fi) in narrativeFields" :key="'nf'+fi" class="th-sd-prose-card">
                  <span class="th-sd-prose-lab">{{ f.label }}</span>
                  <p class="th-sd-prose-val">{{ f.value }}</p>
                </div>
              </div>
            </section>

            <!-- 3. 修行属性矩阵 -->
            <section v-if="activeActor.attrs.length" class="th-sd-sec">
              <div class="th-sd-sec-hd"><span>修行属性</span><em>{{ activeActor.attrs.length }}</em></div>
              <div class="th-sd-attrs">
                <span
                  v-for="(a, i) in activeActor.attrs"
                  :key="'at'+i"
                  class="th-fab-snap-attr th-sd-attr"
                  :class="[a.cls, { top: i < 3 && a.value > 0 }]"
                  :style="snapAttrStyle(a, i)"
                >
                  <b>{{ a.name }}</b><i>{{ a.value }}</i>
                </span>
              </div>
            </section>

            <!-- 4. 状态 & 当前穿着（瓷感双栏 Bento） -->
            <section v-if="activeActor.status.length || activeActor.clothing.length" class="th-sd-bento">
              <div v-if="activeActor.status.length" class="th-sd-box">
                <div class="th-sd-sec-hd"><span>当前状态</span><em>{{ activeActor.status.length }}</em></div>
                <div class="th-sd-cards">
                  <span v-for="(s, si) in activeActor.status" :key="'st'+si" class="th-fab-snap-card th-fab-snap-card-st">
                    <span class="th-fab-snap-card-r1"><b>{{ s.name }}</b><em v-if="s.duration">{{ s.duration }}</em></span>
                    <span v-if="s.effect || s.source" class="th-fab-snap-card-r2"><i v-if="s.effect">{{ s.effect }}</i><u v-if="s.source">{{ s.source }}</u></span>
                  </span>
                </div>
              </div>

              <div v-if="activeActor.clothing.length" class="th-sd-box th-sd-box-wide">
                <div class="th-sd-sec-hd"><span>当前穿着</span><em>{{ activeActor.clothing.length }}</em></div>
                <div class="th-sd-wardrobe">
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
            </section>

            <!-- 5. 拥有物品 & 拥有技能（直接全量展开） -->
            <section v-if="activeActor.items.length || activeActor.skills.length" class="th-sd-bento">
              <div v-if="activeActor.items.length" class="th-sd-box">
                <div class="th-sd-sec-hd"><span>拥有物品</span><em>{{ activeActor.items.length }}</em></div>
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

              <div v-if="activeActor.skills.length" class="th-sd-box">
                <div class="th-sd-sec-hd"><span>拥有技能</span><em>{{ activeActor.skills.length }}</em></div>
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
            </section>

            <!-- 6. 其余自定义/扩展变量（100% 兜底覆盖） -->
            <section v-if="activeActor.extra.length" class="th-sd-sec">
              <div class="th-sd-sec-hd"><span>其余变量</span><em>{{ activeActor.extra.length }}</em></div>
              <div class="th-snap-extra-grid">
                <div v-for="(ex, ei) in activeActor.extra" :key="'ex'+ei" class="th-snap-extra-item">
                  <b>{{ ex.label }}</b>
                  <span>{{ ex.value }}</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { SnapActor, WorldSnapshot } from '../status-bar-init';
import { pickExtraAttrSolidColor } from '../lib/config';
import type { SnapDockMode } from '../lib/world/world-store';
import { SNAP_DOCK_INFO } from '../lib/snap-dock';

export type SnapResizeDir = 'nw' | 'ne' | 'sw' | 'se';
type LocalResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'se';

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

// QR 栏与正文最后一楼自由拖拽改尺寸（各自持久化）
const LS_QR_SIZE = '_th_snap_qr_size_v1';
const LS_INLINE_SIZE = '_th_snap_inline_size_v1';

function loadDim(key: string): { w: number | null; h: number | null } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { w: null, h: null };
    const p = JSON.parse(raw);
    const w = typeof p?.w === 'number' && Number.isFinite(p.w) && p.w >= 360 ? Math.round(p.w) : null;
    const h = typeof p?.h === 'number' && Number.isFinite(p.h) && p.h >= 240 ? Math.round(p.h) : null;
    return { w, h };
  } catch {
    return { w: null, h: null };
  }
}

function saveDim(key: string, w: number | null, h: number | null): void {
  try {
    if (w === null && h === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ w, h }));
  } catch { /* ignore */ }
}

const initQr = loadDim(LS_QR_SIZE);
const initInline = loadDim(LS_INLINE_SIZE);
const qrCustomW = ref<number | null>(initQr.w);
const qrCustomH = ref<number | null>(initQr.h);
const inlineCustomW = ref<number | null>(initInline.w);
const inlineCustomH = ref<number | null>(initInline.h);
const localResizing = ref(false);
const viewportW = ref<number>(1280);
const viewportH = ref<number>(800);

let _dragCleanup: (() => void) | null = null;
let _viewportCleanup: (() => void) | null = null;

function getHostWin(): Window {
  try {
    if (cardEl.value?.ownerDocument?.defaultView) return cardEl.value.ownerDocument.defaultView;
  } catch { /* ignore */ }
  return window;
}

function syncViewportSize(): void {
  const hw = getHostWin();
  const vv = hw.visualViewport;
  viewportW.value = Math.round(vv?.width || hw.innerWidth || 1280);
  viewportH.value = Math.round(vv?.height || hw.innerHeight || 800);
}

onMounted(() => {
  syncViewportSize();
  const hw = getHostWin();
  hw.addEventListener('resize', syncViewportSize);
  try { hw.visualViewport?.addEventListener('resize', syncViewportSize); } catch { /* ignore */ }
  _viewportCleanup = () => {
    hw.removeEventListener('resize', syncViewportSize);
    try { hw.visualViewport?.removeEventListener('resize', syncViewportSize); } catch { /* ignore */ }
    _viewportCleanup = null;
  };
});

function startLocalResize(ev: PointerEvent, dir: LocalResizeDir): void {
  if (ev.button !== 0 || !cardEl.value) return;
  ev.preventDefault();
  ev.stopPropagation();
  _dragCleanup?.();

  const hw = getHostWin();
  const handleEl = ev.currentTarget as HTMLElement | null;
  const pointerId = ev.pointerId;
  try { handleEl?.setPointerCapture(pointerId); } catch { /* ignore */ }
  try { hw.document.body.classList.add('th-dragging-active'); } catch { /* ignore */ }

  syncViewportSize();
  const rect = cardEl.value.getBoundingClientRect();
  const startX = ev.clientX;
  const startY = ev.clientY;
  const startW = Math.round(rect.width);
  const startH = Math.round(rect.height);
  const mode = props.dockMode;
  const minW = Math.min(340, Math.max(240, viewportW.value - 24));
  const maxW = Math.max(minW, viewportW.value - 24);
  const maxH = Math.max(260, viewportH.value - (mode === 'qr' ? props.qrAnchorBottom + 24 : 36));
  localResizing.value = true;

  const onMove = (m: PointerEvent) => {
    if (m.pointerId !== pointerId) return;
    const dx = m.clientX - startX;
    const dy = m.clientY - startY;
    if (mode === 'qr') {
      if (dir.includes('e') || dir.includes('w')) {
        const sign = dir.includes('e') ? 1 : -1;
        qrCustomW.value = Math.max(minW, Math.min(maxW, Math.round(startW + dx * sign * 2)));
      }
      if (dir.includes('n')) {
        qrCustomH.value = Math.max(240, Math.min(maxH, Math.round(startH - dy)));
      }
    } else if (mode === 'message') {
      if (dir.includes('e')) {
        const parentW = cardEl.value?.parentElement?.getBoundingClientRect().width || maxW;
        const inlineMin = Math.min(minW, Math.round(parentW));
        inlineCustomW.value = Math.max(inlineMin, Math.min(Math.round(parentW), Math.round(startW + dx)));
      }
      if (dir.includes('s')) {
        inlineCustomH.value = Math.max(240, Math.min(Math.max(960, maxH), Math.round(startH + dy)));
      }
    }
  };

  const finish = (e?: Event) => {
    if (e && 'pointerId' in e && (e as PointerEvent).pointerId !== pointerId) return;
    localResizing.value = false;
    if (mode === 'qr') saveDim(LS_QR_SIZE, qrCustomW.value, qrCustomH.value);
    else if (mode === 'message') saveDim(LS_INLINE_SIZE, inlineCustomW.value, inlineCustomH.value);
    _dragCleanup?.();
  };

  hw.addEventListener('pointermove', onMove);
  hw.addEventListener('pointerup', finish);
  hw.addEventListener('pointercancel', finish);
  hw.addEventListener('blur', finish);
  handleEl?.addEventListener('lostpointercapture', finish);
  _dragCleanup = () => {
    localResizing.value = false;
    try { hw.document.body.classList.remove('th-dragging-active'); } catch { /* ignore */ }
    try { handleEl?.releasePointerCapture(pointerId); } catch { /* ignore */ }
    hw.removeEventListener('pointermove', onMove);
    hw.removeEventListener('pointerup', finish);
    hw.removeEventListener('pointercancel', finish);
    hw.removeEventListener('blur', finish);
    handleEl?.removeEventListener('lostpointercapture', finish);
    _dragCleanup = null;
  };
}

function resetLocalSize(): void {
  if (props.dockMode === 'qr') {
    qrCustomW.value = null;
    qrCustomH.value = null;
    saveDim(LS_QR_SIZE, null, null);
  } else if (props.dockMode === 'message') {
    inlineCustomW.value = null;
    inlineCustomH.value = null;
    saveDim(LS_INLINE_SIZE, null, null);
  }
}

const anyCustomSize = computed(() => {
  if (props.dockMode === 'hover') return props.hasCustomSize;
  if (props.dockMode === 'qr') return qrCustomW.value !== null || qrCustomH.value !== null;
  return inlineCustomW.value !== null || inlineCustomH.value !== null;
});

function onResetAnySize(): void {
  if (props.dockMode === 'hover') emit('reset-size');
  else resetLocalSize();
}

onUnmounted(() => { _dragCleanup?.(); _viewportCleanup?.(); });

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
  if (snapBodyEl.value && (props.dockMode !== 'message' || inlineCustomH.value !== null)) {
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

const hasValidAvatar = computed(() => {
  const u = activeActor.value?.avatar || '';
  return !!u && !brokenAvatars.value[u];
});

function onPortraitClick(): void {
  const a = activeActor.value;
  if (!a) return;
  if (hasValidAvatar.value) {
    emit('avatar-view', a.avatar);
  } else if (isUserPage.value) {
    emit('gallery-click', 'user');
  } else {
    emit('npc-click', a.name);
  }
}

const primarySubtitle = computed(() => {
  const a = activeActor.value;
  if (!a) return '';
  const idField = a.headline.find(h => h.label === '身份') || a.headline[0];
  return idField ? idField.value : '';
});

const thoughtField = computed(() => activeActor.value?.fields.find(f => f.label === '内心想法') || null);
const cravingField = computed(() => activeActor.value?.fields.find(f => f.label === '本能渴望') || null);
const narrativeFields = computed(() => (activeActor.value?.fields || []).filter(f => f.label !== '内心想法' && f.label !== '本能渴望'));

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
  const maxW = Math.max(240, viewportW.value - 24);
  if (props.dockMode === 'qr') {
    const maxH = Math.max(220, viewportH.value - props.qrAnchorBottom - 20);
    const st: Record<string, string> = {
      bottom: `${props.qrAnchorBottom}px`,
      '--th-qr-bottom': `${props.qrAnchorBottom}px`,
    };
    if (qrCustomW.value !== null) st.width = `${Math.min(qrCustomW.value, maxW)}px`;
    if (qrCustomH.value !== null) {
      const clampedH = Math.min(qrCustomH.value, maxH);
      st.height = `${clampedH}px`;
      st.maxHeight = `${clampedH}px`;
    }
    return st;
  }
  const inlineSt: Record<string, string> = {};
  if (inlineCustomW.value !== null) inlineSt.width = `${Math.min(inlineCustomW.value, maxW)}px`;
  if (props.inlineOpen && inlineCustomH.value !== null) {
    inlineSt.height = `${inlineCustomH.value}px`;
    inlineSt.maxHeight = `${inlineCustomH.value}px`;
  }
  return inlineSt;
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
  const hue = heat >= shy && heat >= love ? '340, 88%, 64%' : shy > love ? '224, 72%, 66%' : '348, 92%, 72%';
  return { '--aura': `hsla(${hue}, ${(0.04 + (peak / 100) * 0.2).toFixed(3)})` };
}
</script>

<style lang="scss" src="./world-snapshot-card.scss"></style>

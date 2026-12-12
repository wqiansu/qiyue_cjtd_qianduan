<template>
  <!-- 悬浮球：折叠态（球 + 悬停下滑的「世界」卫星入口） -->
  <Transition name="th-fab-ball">
    <div
      v-show="!panelOpen"
      class="th-fab-dock"
      :class="{ dragging: ballDragging }"
      :data-skin="ballSkin"
      :style="dockStyle"
    >
      <button
        class="th-fab-ball"
        :class="{ dragging: ballDragging }"
        title="此间天地 · 点击展开 / 拖动可移动"
        @pointerdown="onBallPointerDown"
        @click.stop="onBallClick"
        @mouseenter="satEnter(); reviewEnter()"
        @mouseleave="satLeave(); reviewLeave()"
      >
        <!-- 悬浮球形象：Q 版简笔画胸像（见 status-bar-粉白-shell.css 第 13 节）。
             原版是一颗渐变圆球 + 星星图标；中间试过一版手绘内联 SVG，用户认为
             「手绘太难看」，最终改成生成的角色图 —— 《为美好的世界献上祝福》的阿克娅：
             浅蓝长发 / 蓝瞳 / 水滴宝石发饰 / 蓝白水手领，扁平简笔画风，已抠白底
             （256×256，内容填充 95%）。
             三套皮肤 = 同一张图的三种调色（crystal 原色 / ink 夜色 / glass 月白），
             用 PIL 直接出图，不走 CSS filter（带 alpha 的 img 加 filter 会浮出白方块）。
             `?url` 走 webpack 的 asset/inline 规则（config 里有 resourceQuery: /url/），
             所以单文件预览里是 data URL，不会出现外链。 -->
        <img
          class="th-fab-av"
          :src="ballArtSrc"
          alt=""
          draggable="false"
          aria-hidden="true"
        />
        <!-- 右上角角标——已更新但未在变量审核处理的条目数 -->
        <span v-if="reviewPending > 0" class="th-fab-badge">{{ reviewPending > 99 ? '99+' : reviewPending }}</span>
      </button>
      <!-- 悬停世界速览卡——世界信息 + 主角状态 + 在场角色全量字段，卡片内部滚动 -->
      <Transition name="th-fab-pop">
        <div
          v-if="reviewHover"
          ref="snapEl"
          class="th-fab-snap"
          :class="[{ 'on-left': snapOnLeft, pinned: snapPinned, resizing: snapResizing }, snapDaypart]"
          :style="snapStyle"
          @mouseenter="reviewEnter"
          @mouseleave="reviewLeave"
        >
          <!-- 四角缩放手柄（只做四角：四边会压住卡内滚动条 / 贴球侧的间隙）。双击任一角回到自动尺寸。 -->
          <span class="th-fab-snap-rz nw" title="拖动缩放（双击复原）" @pointerdown.stop="onSnapResizeStart($event,'nw')" @dblclick.stop="resetSnapSize"></span>
          <span class="th-fab-snap-rz ne" title="拖动缩放（双击复原）" @pointerdown.stop="onSnapResizeStart($event,'ne')" @dblclick.stop="resetSnapSize"></span>
          <span class="th-fab-snap-rz sw" title="拖动缩放（双击复原）" @pointerdown.stop="onSnapResizeStart($event,'sw')" @dblclick.stop="resetSnapSize"></span>
          <span class="th-fab-snap-rz se" title="拖动缩放（双击复原）" @pointerdown.stop="onSnapResizeStart($event,'se')" @dblclick.stop="resetSnapSize"></span>
          <!-- 表头只放世界信息胶囊 + 操作钮（标题文字去掉，不占位） -->
          <div class="th-fab-snap-head">
            <div v-if="snapshot.world.length" class="th-fab-snap-wchips">
              <span v-for="(f, i) in snapshot.world" :key="'w'+i" class="th-fab-snap-wchip">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="snapWIcon(f)"/></svg>
                <b>{{ f.label }}</b>{{ f.value }}
              </span>
            </div>
            <div class="th-fab-snap-acts">
              <!-- 钉住：鼠标离开不自动收，长文可选中复制 -->
              <button class="th-fab-snap-act" :class="{ on: snapPinned }" :title="snapPinned ? '取消钉住' : '钉住卡片（可选中复制长文）'" @click.stop="toggleSnapPin">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16.5V22"/><path d="M8 3h8l-1.4 7 2.9 3.5H6.5L9.4 10z"/></svg>
              </button>
              <!-- 只在用户拖过尺寸后出现：一键回自动尺寸（等价于双击任一角） -->
              <button v-if="snapW !== null || snapH !== null" class="th-fab-snap-act" title="尺寸复原为自动" @click.stop="resetSnapSize">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3H4v5"/><path d="M15 21h5v-5"/><path d="M20 8V4h-4"/><path d="M4 16v4h4"/></svg>
              </button>
              <button class="th-fab-snap-act" title="刷新" @click.stop="refreshSnapshot">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v5h-5"/></svg>
              </button>
              <button v-if="snapPinned" class="th-fab-snap-act" title="关闭" @click.stop="closeSnap">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
          </div>
          <div ref="snapBodyEl" class="th-fab-snap-body">
            <div v-if="!snapshot.hasData" class="th-fab-snap-empty">暂时读不到世界/角色数据。开始对话或让状态栏更新后再看。</div>
            <template v-else>
              <!-- 第一排：主角通栏（立绘左，名字/金钱/属性右；长文与状态穿着在下方一排铺开） -->
              <div v-if="snapHasUser" class="th-fab-snap-col-u">
                <div class="th-fab-snap-ucard">
                  <!-- 头像缩小成小半身，右侧放名字 + 身份/生日等短字段，不再独占一整行高度 -->
                  <div class="th-fab-snap-uhead">
                    <div
                      class="th-fab-snap-ava th-fab-snap-ava-user"
                      :class="{ ph: !snapshot.user.avatar, zoom: !!snapshot.user.avatar }"
                      :style="{ '--ava-c': snapshot.user.color }"
                      :title="snapshot.user.avatar ? '点击看大图' : ''"
                      @click.stop="onSnapAvatarView(snapshot.user.avatar)"
                    >
                      <img v-if="snapshot.user.avatar && !brokenAvatars[snapshot.user.avatar]" :src="snapshot.user.avatar" alt="" @error="markBrokenAvatar(snapshot.user.avatar)" />
                      <span v-else>{{ snapshot.user.initial }}</span>
                    </div>
                    <div class="th-fab-snap-uside">
                      <!-- 通栏后名字/短字段/金钱背包挤在一行，纵向省两行 -->
                      <div class="th-fab-snap-urow">
                        <span class="th-fab-snap-uname">{{ snapshot.user.name || '主角' }}<em>你</em></span>
                        <div v-if="snapshot.user.headline.length" class="th-fab-snap-hls">
                          <span v-for="(f, i) in snapshot.user.headline" :key="'uh'+i" class="th-fab-snap-hl"><b>{{ f.label }}</b>{{ f.value }}</span>
                        </div>
                        <!-- 金钱 + 背包/技能（明细走状态栏现成 hover 浮窗，不占卡内高度） -->
                        <div class="th-fab-snap-ubag">
                          <span class="th-fab-snap-money" title="金钱">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18"/></svg>
                            {{ snapshot.user.money }}
                          </span>
                          <button class="th-fab-snap-mini" title="背包（悬停看明细，点击直达背包）" @mouseenter="onSnapBagEnter($event, 'item')" @mouseleave="onSnapBagLeave" @click.stop="onSnapBagJump('item')">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v13H3z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/></svg>
                            背包<i>{{ snapshot.user.itemCount }}</i>
                          </button>
                          <button class="th-fab-snap-mini" title="技能（悬停看明细，点击直达技能）" @mouseenter="onSnapBagEnter($event, 'skill')" @mouseleave="onSnapBagLeave" @click.stop="onSnapBagJump('skill')">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 4a2 2 0 0 0-2 2v12"/></svg>
                          技能<i>{{ snapshot.user.skillCount }}</i>
                          </button>
                        </div>
                      </div>
                      <!-- 属性挪到立绘右侧（这里宽 900px，六列铺开不再堆三行） -->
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
                      <!-- 状态 + 穿着并排（各自内部多列小卡）：跟在属性下面，吃满立绘右侧 900px -->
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
                              @mouseenter="onSnapClothEnter($event, '', c.name)"
                              @mouseleave="onSnapBagLeave"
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
                  <!-- 主角长文：通栏两列（姿态动作 / 身体状态），零截断 -->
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
              <!-- 右栏：在场角色（立绘 + 铭牌 + 心情/五值，长文两列铺开） -->
              <div v-if="snapshot.present.length" class="th-fab-snap-col-n">
                <div class="th-fab-snap-sec-h">
                  <span class="th-fab-snap-sec-t">在场角色<em>{{ snapshot.present.length }}</em></span>
                  <!-- 多人在场时的快速导航：小圆头像点击滚到对应卡 -->
                  <span v-if="snapshot.present.length > 1" class="th-fab-snap-nav">
                    <button
                      v-for="(n, ni) in snapshot.present"
                      :key="'nav'+ni"
                      class="th-fab-snap-navdot"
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
                      <!-- 左列：只放立绘（250×334），下面不再挂竖排小卡，避免右侧留大片空白 -->
                      <div class="th-fab-snap-npc-left">
                        <div
                          class="th-fab-snap-ava th-fab-snap-ava-npc"
                          :class="{ ph: !n.avatar, zoom: !!n.avatar }"
                          :style="{ '--ava-c': n.color }"
                          :title="n.avatar ? '点击看大图' : '点击去详情设置头像'"
                          @click.stop="n.avatar ? onSnapAvatarView(n.avatar) : onSnapNpcClick(n.name)"
                        >
                          <img v-if="n.avatar && !brokenAvatars[n.avatar]" :src="n.avatar" alt="" @error="markBrokenAvatar(n.avatar)" />
                          <span v-else>{{ n.initial }}</span>
                          <!-- 铭牌压在立绘底部：省一整行名字高度 -->
                          <span class="th-fab-snap-plate">{{ n.name }}</span>
                          <!-- 画廊入口：立绘右上角；0 张也能进（弹窗里有 + 添加） -->
                          <button
                            class="th-fab-snap-gallery"
                            :class="{ empty: !n.galleryCount }"
                            :title="n.galleryCount ? '画廊 (' + n.galleryCount + ')' : '画廊（暂无图片，可添加）'"
                            @click.stop="onSnapGalleryClick(n.name)"
                          >
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                            <span v-if="n.galleryCount" class="th-fab-snap-gallery-cnt">{{ n.galleryCount }}</span>
                          </button>
                        </div>
                      </div>
                      <div class="th-fab-snap-npc-head-main">
                        <div class="th-fab-snap-npc-top">
                          <button class="th-fab-snap-npc-name" :title="'查看 ' + n.name + ' 详情'" @click.stop="onSnapNpcClick(n.name)">
                            详情
                            <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
                          </button>
                          <span v-for="(f, fi) in n.headline" :key="'nh'+fi" class="th-fab-snap-hl"><b>{{ f.label }}</b>{{ f.value }}</span>
                          <span v-for="(c, ci) in n.counts" :key="'ncnt'+ci" class="th-fab-snap-cnt">
                            <b>{{ c.label }}</b><i>{{ c.value }}</i>
                          </span>
                        </div>
                        <!-- 心情浮帖 -->
                        <div v-if="n.moodTags.length" class="th-fab-snap-moods">
                          <span v-for="(t, ti) in n.moodTags" :key="'nmt'+ti" class="th-fab-snap-mood">{{ t }}</span>
                        </div>
                        <!-- 情感值：标签+条+数值三段栅格，一眼横向对比 -->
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
                        <!-- 状态 + 穿着：立绘右侧这块宽 ~750px，两组并排、组内小卡自动多列铺满 -->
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
                          <!-- 穿着：双层小卡 + 悬停看外观详情（长文不进快照，浮窗现读） -->
                          <div v-if="n.clothing.length" class="th-fab-snap-grp th-fab-snap-grp-cl">
                            <span class="th-fab-snap-grp-t">穿着</span>
                            <div class="th-fab-snap-cards">
                              <span
                                v-for="(c, ci) in n.clothing"
                                :key="'nc'+ci"
                                class="th-fab-snap-card th-fab-snap-card-cl"
                                :class="[snapDmgCls(c.dmg), { off: c.wear === '脱下' }]"
                                title="悬停看外观详情"
                                @mouseenter="onSnapClothEnter($event, n.name, c.name)"
                                @mouseleave="onSnapBagLeave"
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
                    <!-- 下半：四段长文田字格（本能渴望/姿态动作 上排，内心想法/身体状态 下排），零截断 -->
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
      </Transition>
      <!-- 第一颗卫星：世界入口。形象 = 惠惠（《为美好的世界献上祝福》），与主球的阿克娅、
           第二颗的达克妮斯构成同一套角色挂件。球的渐变底与白描边已去掉，只留角色本体
           + drop-shadow 做与背景的分离。 -->
      <button
        class="th-fab-sat"
        :class="{ show: satVisible && !ballDragging }"
        title="进入「世界」"
        @pointerdown.stop
        @click.stop="openWorldFromBall"
        @mouseenter="satEnter"
        @mouseleave="satLeave"
      >
        <img class="th-fab-sat-art" :src="MEGUMIN_ART" alt="" draggable="false" aria-hidden="true" />
      </button>
      <!-- 第二颗卫星：注入台（点击打开 PC 居中工作台，悬停仅保活不误触弹窗）。形象 = 达克妮斯。 -->
      <button
        class="th-fab-tapbtn"
        :class="{ show: satVisible && !ballDragging, on: tapOpen }"
        :title="tapTitle"
        @pointerdown.stop
        @click.stop="toggleTap"
        @mouseenter="satEnter"
        @mouseleave="satLeave"
      >
        <img class="th-fab-tapart" :src="DARKNESS_ART" alt="" draggable="false" aria-hidden="true" />
        <span v-if="tapBadge > 0" class="th-fab-tapbadge">{{ tapBadge > 99 ? '99+' : tapBadge }}</span>
      </button>
    </div>
  </Transition>

  <!-- 注入台 PC 主控工作台（独立全屏遮罩居中，与主 Modal 瓷白风格一致） -->
  <Transition name="th-fab-pop">
    <div
      v-if="tapOpen"
      class="th-tap-overlay"
      @click.self="closeTap"
    >
      <div
        ref="tapPanelEl"
        class="th-tap-modal"
        role="dialog"
        aria-modal="true"
        aria-label="注入台"
        @click.stop="onTapClick"
        @change="onTapChange"
        @input="onTapInput"
        @compositionend="onTapInput"
      >
        <div class="th-tap-inner" v-html="tapHtml"></div>
      </div>
    </div>
  </Transition>

  <!-- 展开窗口：状态栏外壳 -->
  <!-- 常驻渲染（不用 v-show 的 display:none）：世界 modal 的 overlay 嵌在本面板内的 .th-status-wrapper 里，
       display:none 会连世界一起隐藏。折叠态改挂 .collapsed，只隐藏可见区+中和外框，overlay 仍可弹出。 -->
  <div
    class="th-fab-panel"
    :class="{ dragging: panelDragging, maximized, resizing: !!resizeDir, collapsed: !panelOpen, folded: panelFolded }"
    :style="panelStyle"
  >
    <!-- 外框窄条已删除（v3）：标题/最大化/收起三件事平移进状态栏顶栏
         —— 标题「此间天地」点击 = 收起为球，左皇冠 = 全屏/还原，右皇冠 = 折叠正文，顶栏空白 = 拖动。
         顶栏是 innerHTML 注入的静态骨架，桥接见 bindTopbarControls()。 -->

    <!-- 状态栏宿主：HTML 在 onMounted 后注入 -->
    <div ref="bodyRef" class="th-fab-panel-body"></div>

    <!-- 8 个缩放控制点（边 + 角） -->
    <template v-if="!maximized">
      <span class="th-fab-resize n"  @pointerdown.stop="onResizeStart($event,'n')"></span>
      <span class="th-fab-resize s"  @pointerdown.stop="onResizeStart($event,'s')"></span>
      <span class="th-fab-resize e"  @pointerdown.stop="onResizeStart($event,'e')"></span>
      <span class="th-fab-resize w"  @pointerdown.stop="onResizeStart($event,'w')"></span>
      <span class="th-fab-resize ne" @pointerdown.stop="onResizeStart($event,'ne')"></span>
      <span class="th-fab-resize nw" @pointerdown.stop="onResizeStart($event,'nw')"></span>
      <span class="th-fab-resize se" @pointerdown.stop="onResizeStart($event,'se')"></span>
      <span class="th-fab-resize sw" @pointerdown.stop="onResizeStart($event,'sw')"></span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { setupStatusBar, getWorldSnapshot, openNpcFromSnapshot, openGalleryFromSnapshot, snapExtraAttrColor, snapUserBagHover, snapHoverTipHide, snapViewImage, snapClothingHover, type WorldSnapshot } from './status-bar-init';
import statusBarRawHtml from './status-bar.html?raw';
// 悬浮球形象：已抠背景的 Q 版少女胸像（256×256，浅蓝发 / 蓝瞳 / JK 水手服）。
// 三套皮肤是**三张预先调好色的图**，不用 CSS filter —— 实测把 saturate/brightness
// 写在带透明通道的 <img> 上，Chrome 会在头像外面渲染出一整块方形浅底（像贴了张纸），
// 换纯 saturate 一样出现，所以不是参数问题而是这条路本身不干净。
// 用 PIL 在 HSV 上调好再出图，alpha 原样保留，边缘绝不会脏。
// `?url` 走 webpack 的 asset/inline，打包后是 data URL，单文件预览里不产生外链。
import BALL_ART from './assets/fab-art.webp?url';
import BALL_ART_INK from './assets/fab-art-ink.webp?url';
import BALL_ART_GLASS from './assets/fab-art-glass.webp?url';
// 两颗卫星的角色形象（同一批生成的 Q 版简笔画，已抠白底 256×256）
import MEGUMIN_ART from './assets/fab-megumin.webp?url';
import DARKNESS_ART from './assets/fab-darkness.webp?url';
import { getWorldConfig } from './lib/world/world-store';
import { saveWStateConfig } from './lib/world/world-state-store';
import { setWorldClock } from './lib/world/world-clock';
import { saveEvoConfig } from './lib/world/evolution-store';
import { getPendingCount, subscribeReview } from './lib/variable-review';
import { setBackfeedMode, getBackfeedOption, type BackfeedQuickMode } from './lib/world/backfeed-kit';
import { thToast, thConfirm, thPrompt } from './lib/world/ui-kit';
import {
  buildTapSummary,
  tapPanelHtml,
  tapToggle,
  tapSetMode,
  tapSetAppAll,
  tapSetAppModeAll,
  tapCloseAll,
  tapToggleScopeItem,
  tapToggleScopeAll,
  tapDeleteStashItem,
  tapDeleteCustomSeg,
  tapMountPersist,
  tapQuickMountSingle,
  tapEmbedToFloor,
  tapQuickEmbedSingle,
  tapWriteFloor,
  tapSyncWorldbook,
  tapUndo,
  tapCreateQuickPersist,
  tapCreateCustomSegment,
  updatePersistMount,
  removePersistMount,
  setPersistDefaults,
  uninjectWorld,
  editMessageTailExtra,
  removeMessageTailExtra,
  scrollToChatFloor,
  listSyncEntries,
  setSyncEntryEnabled,
  deleteSyncEntry,
  getSyncEntryContent,
  updateSyncEntryContent,
  removeFloorLedger,
  setPromptOverride,
  resetPrompt,
  setAppWbConfig,
  resetAppWbConfig,
  lastReceipt,
  type TapSummary,
  type TapUi,
  type TapTab,
  type SegmentKind,
  type PersistRole,
} from './lib/world/inject-tap';

// ─── 宿主 window（脚本运行在后台 iframe，必须用 parent） ───
const hostWindow: Window = (() => {
  try { const w = window.parent as Window; if (w) return w; } catch (e) { void e; }
  return window;
})();
const hostStorage: Storage | null = (() => {
  try { return hostWindow.localStorage; } catch (e) { void e; return null; }
})();

// ─── 常量 ───
// 注意：key 末尾 _v2 防止和其他悬浮球脚本共享 localStorage（避免两边互相覆盖状态）
const STORAGE_KEY = '_th_fab_state_v2';
const EDGE_GAP = 8;       // 距视口边缘最小距离
const BALL_SIZE = 64;   // 原 48 的渐变圆球 → 64 的 Q 版胸像：细节（眼睛/呆毛）在 48 下会糊
const PANEL_MIN_W = 360;
const PANEL_MIN_H = 420;
const DEFAULT_W = 880;
const DEFAULT_H = 640;
const DRAG_THRESHOLD = 3;
// 速览卡四角缩放下限（比面板小：卡片本身是浮层，允许收得更窄当便签用）
const SNAP_MIN_W = 320;
const SNAP_MIN_H = 200;

// ─── 视口尺寸（监听 resize 保持边界 clamp） ───
const winW = ref(hostWindow.innerWidth);
const winH = ref(hostWindow.innerHeight);
function syncWinSize() {
  const viewport = hostWindow.visualViewport;
  winW.value = viewport?.width || hostWindow.innerWidth;
  winH.value = viewport?.height || hostWindow.innerHeight;
  clampAll();
}

// ─── 持久化的状态 ───
interface PersistState {
  ballX: number;
  ballY: number;
  panelX: number;
  panelY: number;
  panelW: number;
  panelH: number;
  panelOpen: boolean;
  maximized: boolean;
  lastNormalRect?: { x: number; y: number; w: number; h: number } | null;
  // 速览卡用户拖过的尺寸；null = 没拖过，走自动尺寸（1080 宽 / 视口 86% 高）
  snapW?: number | null;
  snapH?: number | null;
}
function defaultState(): PersistState {
  const w = Math.min(DEFAULT_W, Math.max(PANEL_MIN_W, hostWindow.innerWidth - 80));
  const h = Math.min(DEFAULT_H, Math.max(PANEL_MIN_H, hostWindow.innerHeight - 80));
  return {
    ballX: Math.max(EDGE_GAP, hostWindow.innerWidth - BALL_SIZE - 20),
    ballY: Math.max(EDGE_GAP, Math.round(hostWindow.innerHeight * 0.35)),
    panelX: Math.max(EDGE_GAP, Math.round((hostWindow.innerWidth - w) / 2)),
    panelY: Math.max(EDGE_GAP, Math.round((hostWindow.innerHeight - h) / 2)),
    panelW: w,
    panelH: h,
    panelOpen: false,
    maximized: false,
    lastNormalRect: null,
    snapW: null,
    snapH: null,
  };
}
function loadState(): PersistState {
  const def = defaultState();
  if (!hostStorage) return def;
  try {
    const raw = hostStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const obj = JSON.parse(raw) as Partial<PersistState>;
    return {
      ballX: Number.isFinite(obj.ballX) ? (obj.ballX as number) : def.ballX,
      ballY: Number.isFinite(obj.ballY) ? (obj.ballY as number) : def.ballY,
      panelX: Number.isFinite(obj.panelX) ? (obj.panelX as number) : def.panelX,
      panelY: Number.isFinite(obj.panelY) ? (obj.panelY as number) : def.panelY,
      panelW: Number.isFinite(obj.panelW) ? (obj.panelW as number) : def.panelW,
      panelH: Number.isFinite(obj.panelH) ? (obj.panelH as number) : def.panelH,
      panelOpen: !!obj.panelOpen,
      maximized: !!obj.maximized,
      lastNormalRect: (obj.lastNormalRect && typeof obj.lastNormalRect === 'object') ? obj.lastNormalRect as PersistState['lastNormalRect'] : null,
      snapW: Number.isFinite(obj.snapW) ? (obj.snapW as number) : null,
      snapH: Number.isFinite(obj.snapH) ? (obj.snapH as number) : null,
    };
  } catch (e) { void e; return def; }
}
let __saveTimer: number | null = null;
let __storageWarned = false;
function persistState() {
  try {
    hostStorage?.setItem(STORAGE_KEY, JSON.stringify({
      ballX: ballX.value, ballY: ballY.value,
      panelX: panelX.value, panelY: panelY.value,
      panelW: panelW.value, panelH: panelH.value,
      panelOpen: panelOpen.value,
      maximized: maximized.value,
      lastNormalRect: lastNormalRect.value,
      snapW: snapW.value, snapH: snapH.value,
    }));
    __storageWarned = false;
  } catch (e) {
    void e;
    if (!__storageWarned) {
      __storageWarned = true;
      try { thToast('悬浮球位置未保存，当前页面内仍保留；请稍后重试。', 'error'); } catch { /* UI may already be unmounted */ }
    }
  }
}
function saveState() {
  if (!hostStorage) return;
  if (__saveTimer !== null) { try { hostWindow.clearTimeout(__saveTimer); } catch(e){ void e; } }
  __saveTimer = hostWindow.setTimeout(() => {
    persistState();
    __saveTimer = null;
  }, 200);
}

// ─── 响应式状态 ───
const init = loadState();
const ballX = ref(init.ballX);
const ballY = ref(init.ballY);
const panelX = ref(init.panelX);
const panelY = ref(init.panelY);
const panelW = ref(init.panelW);
const panelH = ref(init.panelH);
const panelOpen = ref(init.panelOpen);
const maximized = ref(init.maximized);
const lastNormalRect = ref<PersistState['lastNormalRect']>(init.lastNormalRect);
// 速览卡尺寸：null = 自动（贴球那侧的可用宽 / 视口 86% 高）；非 null = 用户四角拖过的固定值
const snapW = ref<number | null>(init.snapW ?? null);
const snapH = ref<number | null>(init.snapH ?? null);

// ─── clamp 工具 ───
function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
function clampBall() {
  const maxX = Math.max(EDGE_GAP, winW.value - BALL_SIZE - EDGE_GAP);
  const maxY = Math.max(EDGE_GAP, winH.value - BALL_SIZE - EDGE_GAP);
  ballX.value = clamp(ballX.value, EDGE_GAP, maxX);
  ballY.value = clamp(ballY.value, EDGE_GAP, maxY);
}
function clampPanelSize() {
  panelW.value = clamp(panelW.value, PANEL_MIN_W, Math.max(PANEL_MIN_W, winW.value - EDGE_GAP * 2));
  panelH.value = clamp(panelH.value, PANEL_MIN_H, Math.max(PANEL_MIN_H, winH.value - EDGE_GAP * 2));
}
function clampPanelPos() {
  const maxX = Math.max(EDGE_GAP, winW.value - panelW.value - EDGE_GAP);
  const maxY = Math.max(EDGE_GAP, winH.value - panelH.value - EDGE_GAP);
  panelX.value = clamp(panelX.value, EDGE_GAP, maxX);
  panelY.value = clamp(panelY.value, EDGE_GAP, maxY);
}
function clampAll() {
  clampBall();
  if (maximized.value) {
    panelX.value = EDGE_GAP; panelY.value = EDGE_GAP;
    panelW.value = Math.max(PANEL_MIN_W, winW.value - EDGE_GAP * 2);
    panelH.value = Math.max(PANEL_MIN_H, winH.value - EDGE_GAP * 2);
  } else {
    clampPanelSize();
    clampPanelPos();
  }
}

// ─── 样式 ───
const dockStyle = computed(() => ({ left: `${ballX.value}px`, top: `${ballY.value}px`, width: `${BALL_SIZE}px`, height: `${BALL_SIZE}px` }));
const panelStyle = computed(() => ({
  left: `${panelX.value}px`,
  top: `${panelY.value}px`,
  width: `${panelW.value}px`,
  height: `${panelH.value}px`,
}));

// 指针捕获：鼠标拖出窗口外仍能收到 pointerup/pointercancel，避免拖拽态卡死。
function capturePointer(e: PointerEvent) {
  try { (e.currentTarget as Element | null)?.setPointerCapture(e.pointerId); } catch (err) { void err; }
}

// ─── 悬浮球：拖动 + 点击展开 ───
const ballDragging = ref(false);
let ballDragStart = { x: 0, y: 0 };
let ballDragBase = { x: 0, y: 0 };
let ballMoved = false;
let ballPointerId: number | null = null;
let ballRaf = 0;
let ballLast = { x: 0, y: 0 };
function applyBallDragPosition(x: number, y: number): void {
  const dx = x - ballDragStart.x;
  const dy = y - ballDragStart.y;
  if (!ballMoved && Math.abs(dx) <= DRAG_THRESHOLD && Math.abs(dy) <= DRAG_THRESHOLD) return;
  ballMoved = true;
  ballDragging.value = true;
  ballX.value = ballDragBase.x + dx;
  ballY.value = ballDragBase.y + dy;
  clampBall();
}
function onBallPointerDown(e: PointerEvent) {
  if (e.button !== 0) return;
  e.preventDefault();
  ballMoved = false;
  ballDragStart = { x: e.clientX, y: e.clientY };
  ballDragBase = { x: ballX.value, y: ballY.value };
  ballPointerId = e.pointerId;
  ballLast = { x: e.clientX, y: e.clientY };
  capturePointer(e);
  hostWindow.addEventListener('pointermove', onBallPointerMove);
  hostWindow.addEventListener('pointerup', onBallPointerUp);
  hostWindow.addEventListener('pointercancel', onBallPointerUp);
  hostWindow.addEventListener('blur', onBallPointerUp);
}
function onBallPointerMove(e: PointerEvent) {
  if (ballPointerId !== e.pointerId) return;
  ballLast = { x: e.clientX, y: e.clientY };
  if (ballRaf) return;
  ballRaf = hostWindow.requestAnimationFrame(() => {
    ballRaf = 0;
    applyBallDragPosition(ballLast.x, ballLast.y);
  });
}
function onBallPointerUp(e: Event) {
  const pointer = 'pointerId' in e ? e as PointerEvent : null;
  if (pointer && ballPointerId !== pointer.pointerId) return;
  if (ballRaf) { hostWindow.cancelAnimationFrame(ballRaf); ballRaf = 0; if (pointer) applyBallDragPosition(pointer.clientX, pointer.clientY); }
  ballPointerId = null;
  hostWindow.removeEventListener('pointermove', onBallPointerMove);
  hostWindow.removeEventListener('pointerup', onBallPointerUp);
  hostWindow.removeEventListener('pointercancel', onBallPointerUp);
  hostWindow.removeEventListener('blur', onBallPointerUp);
  ballDragging.value = false;
  if (!ballMoved && e.type === 'pointerup') {
    panelOpen.value = true;
  }
  hostWindow.setTimeout(() => { ballMoved = false; }, 0);
  saveState();
}
function onBallClick() {
  if (!ballMoved) panelOpen.value = true;
}

// ─── 悬浮球皮肤（跟随世界套件「主题外观」设置，事件实时换肤）───
const ballSkin = ref('crystal');
// 三套皮肤 = 三张图（见文件头 import 处说明），id 与 world-store 里存的保持一致
const ballArtSrc = computed(() =>
  ballSkin.value === 'ink' ? BALL_ART_INK : ballSkin.value === 'glass' ? BALL_ART_GLASS : BALL_ART
);
function syncBallSkin() {
  try { ballSkin.value = getWorldConfig().ballSkin || 'crystal'; } catch (e) { void e; }
}

// ─── 悬停下滑的「世界」卫星入口 ───
const satOpen = ref(false);
let satTimer: number | null = null;
function satEnter() {
  if (satTimer !== null) { try { hostWindow.clearTimeout(satTimer); } catch (e) { void e; } satTimer = null; }
  satOpen.value = true;
  // 卫星一露出来就顺手把注入台数字算好（角标要显示已开项数），之后的刷新由注入台自己控
  ensureTapReady();
}
function satLeave() {
  // 小延时：允许指针从球滑到卫星图标之间的空隙不收起
  satTimer = hostWindow.setTimeout(() => { satOpen.value = false; satTimer = null; }, 150);
}
async function openWorldFromBall() {
  satOpen.value = false;
  // 不再连带展开主面板：面板常驻渲染（折叠态透明不拦截），世界 overlay 可直接弹出。
  await nextTick();
  try { (window as any).__th_world_app__?.openWorldApp?.(); } catch (e) { void e; }
}

// ─── 变量审核角标 + 悬停世界速览卡 ───
// 角标：已更新但还没在「变量审核」里处理（pending）的条目数。
// 悬停球时弹「世界速览卡」：世界信息 + 主角状态 + 在场角色全量字段。
const reviewPending = ref(0);
const reviewHover = ref(false);
let reviewUnsub: (() => void) | null = null;
let reviewHoverTimer: number | null = null;
function refreshReviewBadge() {
  try { reviewPending.value = getPendingCount(); } catch (e) { void e; reviewPending.value = 0; }
}
// 世界速览快照（hover 时现读一次）
const EMPTY_SNAP: WorldSnapshot = { world: [], user: { name: '', avatar: '', initial: '', color: '', headline: [], moodTags: [], fields: [], attrs: [], metrics: [], counts: [], status: [], clothing: [], galleryCount: 0, money: 0, itemCount: 0, skillCount: 0 }, present: [], hasData: false };
const snapshot = ref<WorldSnapshot>(EMPTY_SNAP);
function refreshSnapshot() {
  try { snapshot.value = getWorldSnapshot(); } catch (e) { void e; snapshot.value = EMPTY_SNAP; }
}
function onSnapNpcClick(name: string) {
  try { openNpcFromSnapshot(name); } catch (e) { void e; }
}
function onSnapGalleryClick(name: string) {
  try { openGalleryFromSnapshot(name); } catch (e) { void e; }
}
// 点立绘 → 复用状态栏大图查看器（详情走旁边的「详情」钮，不再跳转）
const brokenAvatars = ref<Record<string, true>>({});
function markBrokenAvatar(url: string) {
  if (url && !brokenAvatars.value[url]) brokenAvatars.value = { ...brokenAvatars.value, [url]: true };
}
function onSnapAvatarView(url: string) {
  if (!url) return;
  try { snapViewImage(url); } catch (e) { void e; }
}
// 主角背包/技能：明细复用状态栏现成 hover 浮窗（现读变量，不进快照）
function onSnapBagEnter(e: MouseEvent, kind: 'item' | 'skill') {
  const el = (e.currentTarget as HTMLElement) || null;
  if (!el) return;
  try { snapUserBagHover(el, kind); } catch (err) { void err; }
}
function onSnapBagLeave() {
  try { snapHoverTipHide(); } catch (e) { void e; }
}
// 点击速览卡背包/技能胶囊 → 展开面板并直达对应弹窗
function onSnapBagJump(kind: 'item' | 'skill') {
  onSnapBagLeave();
  closeSnap();
  if (!panelOpen.value) panelOpen.value = true;
  hostWindow.setTimeout(() => {
    try {
      const doc = hostWindow.document;
      const sel = kind === 'item' ? '.th-mini-btn.th-mini-bag, .th-mini-btn[data-type="bag"], .th-btn-user-bag' : '.th-mini-btn.th-mini-skill, .th-mini-btn[data-type="skill"], .th-btn-user-skill';
      const btn = doc.querySelector<HTMLElement>(sel);
      if (btn) { btn.click(); return; }
      const btns = Array.from(doc.querySelectorAll<HTMLElement>('.th-mini-actions button'));
      const hit = btns.find(b => (b.textContent || '').includes(kind === 'item' ? '背包' : '技能'));
      hit?.click();
    } catch { /* ignore */ }
  }, 80);
}
// 衣物小卡悬停 → 复用状态栏衣物浮窗（外观详情/衣物状态/评价 现读，不进快照）。npcName 空串=主角
function onSnapClothEnter(e: MouseEvent, npcName: string, clothingName: string) {
  const el = (e.currentTarget as HTMLElement) || null;
  if (!el) return;
  try { snapClothingHover(el, npcName, clothingName); } catch (err) { void err; }
}
// 钉住：鼠标离开不自动收起，长文可选中复制。
const snapPinned = ref(false);
function toggleSnapPin() { snapPinned.value = !snapPinned.value; }
function closeSnap() { snapPinned.value = false; reviewHover.value = false; }
function reviewEnter() {
  if (reviewHoverTimer !== null) { try { hostWindow.clearTimeout(reviewHoverTimer); } catch (e) { void e; } reviewHoverTimer = null; }
  // 注入台作为居中 PC 弹窗打开时不弹速览卡重叠
  if (tapOpen.value) return;
  refreshSnapshot();
  reviewHover.value = true;
}
function reviewLeave() {
  if (snapPinned.value) return;
  // 卡片收起时顺手关掉背包/技能浮窗（浮窗 portal 在 body 上，不会随卡片一起消失）
  reviewHoverTimer = hostWindow.setTimeout(() => { reviewHover.value = false; reviewHoverTimer = null; onSnapBagLeave(); }, 160);
}

// ─── 速览卡表现层小工具（纯展示派生，不引入新数据源）───
// 表头世界胶囊图标：按 label 走已有四项（日期/时间/天气/所处区域/具体位置）。
const SNAP_W_ICON: Record<string, string> = {
  日期: 'M8 2v4M16 2v4M3 9h18M4 5h16v16H4z',
  时间: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  天气: 'M5 17a4 4 0 0 1 .6-8A6 6 0 0 1 17 9.5a3.75 3.75 0 0 1-.4 7.5z',
  所处区域: 'M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  具体位置: 'M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
};
function snapWIcon(f: { label: string }): string { return SNAP_W_ICON[f.label] || SNAP_W_ICON['所处区域']; }
// 主角栏是否有内容（双栏布局：无内容时右栏独占整宽）
const snapHasUser = computed(() => {
  const u = snapshot.value.user;
  return u.headline.length > 0 || u.fields.length > 0 || u.attrs.length > 0 || u.status.length > 0 || u.clothing.length > 0;
});
// 昼夜氛围：从世界「时间」字段取小时，给表头一层极淡的晨/昼/暮/夜色；解析失败不加 class（降级安全）。
const snapDaypart = computed(() => {
  const t = snapshot.value.world.find(w => w.label === '时间')?.value || '';
  const h = Number((t.match(/(\d{1,2})\s*[:：时点]/) || [])[1]);
  if (!Number.isFinite(h)) return '';
  if (h < 5 || h >= 21) return 'dp-night';
  if (h < 9) return 'dp-dawn';
  if (h < 17) return 'dp-day';
  return 'dp-dusk';
});
// 长文本字段：内心想法走引文样式，其余走「小标题在上、正文整宽在下」。
function snapFieldCls(label: string): string {
  if (label === '内心想法') return 'th-fab-snap-field-quote';
  return label === '身体状态' || label === '本能渴望' || label === '姿态动作' ? 'th-fab-snap-field-long' : '';
}
// 属性胶囊：自身即进度条（stop 在 pct%），自定义属性（cls 空）沿用现成调色板。
function snapAttrStyle(a: { pct: number; cls: string }, i: number): Record<string, string> {
  const st: Record<string, string> = { '--p': `${a.pct}%` };
  if (!a.cls) st['--ac'] = snapExtraAttrColor(i);
  return st;
}
// 衣物破损色阶：四档枚举 → 四个类，完好也有自己的色（绿），别再和"未知"共用中性色。
// 键跟 status-bar-init 的 CLOTHING_DMG_ORDER 一一对应，改枚举要同步这里。
const SNAP_DMG_CLS: Record<string, string> = { 完好无缺: 'dmg0', 轻微破损: 'dmg1', 中度破损: 'dmg2', 严重破坏: 'dmg3' };
function snapDmgCls(dmg: string): string { return SNAP_DMG_CLS[dmg] || 'dmg0'; }
// 情感氛围光：五值合成 NPC 卡外缘光色 —— 情欲/兴奋高→桃红，羞耻高→冷蓝，心动高→暖粉。
function snapNpcStyle(n: { metrics: { key: string; value: number }[] }, idx: number): Record<string, string> {
  const v = (k: string) => n.metrics.find(m => m.key === k)?.value || 0;
  const heat = Math.max(v('情欲值'), v('兴奋值'));
  const shy = v('羞耻值');
  const love = v('心动值');
  const peak = Math.max(heat, shy, love);
  const hue = heat >= shy && heat >= love ? '340, 92%, 62%' : shy > love ? '224, 76%, 64%' : '350, 100%, 74%';
  return { '--aura': `hsla(${hue}, ${(0.05 + (peak / 100) * 0.3).toFixed(3)})`, '--stagger': `${Math.min(idx, 6) * 40}ms` };
}
// NPC 卡 ref 表 + 导航条点击滚动。
const snapBodyEl = ref<HTMLElement | null>(null);
const snapEl = ref<HTMLElement | null>(null);   // 速览卡根节点（四角缩放起拖时读实际尺寸）
const npcEls: (HTMLElement | null)[] = [];
function setNpcRef(el: any, idx: number) { npcEls[idx] = (el as HTMLElement) || null; }
function scrollToNpc(idx: number) {
  const el = npcEls[idx];
  const box = snapBodyEl.value;
  if (!el || !box) return;
  box.scrollTo({ top: Math.max(0, el.offsetTop - box.offsetTop - 8), behavior: 'smooth' });
}
// 速览卡贴边方向：球在视口右半 → 卡出现在球左侧；球在左半 → 出现在右侧。垂直方向 clamp 进视口。
const SNAP_GAP = 14;  // 卡与球水平间距（卡宽见 CSS：双栏 1080px / max-width 94vw）
const snapOnLeft = computed(() => (ballX.value + BALL_SIZE / 2) > winW.value / 2);
// 贴球那一侧的可用宽/高（四角缩放的上限，也是自动尺寸的夹取上限）
const snapAvailW = computed(() => Math.max(SNAP_MIN_W, Math.round(snapOnLeft.value
  ? ballX.value - SNAP_GAP - EDGE_GAP
  : winW.value - (ballX.value + BALL_SIZE) - SNAP_GAP - EDGE_GAP)));
const snapAvailH = computed(() => Math.max(SNAP_MIN_H, winH.value - EDGE_GAP * 2));
const snapStyle = computed(() => {
  // 水平：贴对侧
  const horiz: Record<string, string> = snapOnLeft.value
    ? { right: `${BALL_SIZE + SNAP_GAP}px`, left: 'auto' }
    : { left: `${BALL_SIZE + SNAP_GAP}px`, right: 'auto' };
  // 垂直：以球中心为锚，clamp 让卡完整落在视口内（EDGE_GAP 边距）
  // 用户拖过尺寸就用它（夹进可用范围），没拖过走原来的自动档
  const cardH = snapH.value !== null
    ? clamp(snapH.value, SNAP_MIN_H, snapAvailH.value)
    : Math.min(snapAvailH.value, Math.round(winH.value * 0.86));
  const ballCenterY = ballY.value + BALL_SIZE / 2;
  let topPx = ballCenterY - cardH / 2;
  topPx = clamp(topPx, EDGE_GAP, Math.max(EDGE_GAP, winH.value - cardH - EDGE_GAP));
  // 卡相对 dock 定位，故换算成相对球顶的偏移
  const size: Record<string, string> = snapW.value !== null
    ? { width: `${clamp(snapW.value, SNAP_MIN_W, snapAvailW.value)}px`, maxWidth: `${snapAvailW.value}px` }
    // 宽度仍由 CSS 的 1080/94vw 决定，这里只夹一次实际可用宽（CSS 的 94vw 不算球占位）
    : { maxWidth: `${snapAvailW.value}px` };
  return {
    ...horiz,
    ...size,
    top: `${Math.round(topPx - ballY.value)}px`,
    // 拖过高度就写死 height（不然内容少时卡不会真的变矮）；没拖过仍只给上限，让卡按内容自适应
    ...(snapH.value !== null ? { height: `${cardH}px` } : {}),
    maxHeight: `${cardH}px`,
  };
});
// ─── 速览卡：四角缩放 ───
// 卡贴在球的对侧、以 right/left 锚定，所以「靠球那一角」拖动改的是尺寸而非位置——
// 四个角都只算 dw/dh，符号按角的方向取，位置交给 snapStyle 重新居中。
type SnapResizeDir = 'nw' | 'ne' | 'sw' | 'se';
const snapResizing = ref(false);
let snapResizeBase = { x: 0, y: 0, w: 0, h: 0, dir: 'se' as SnapResizeDir };
let snapResizePointerId: number | null = null;
function onSnapResizeStart(e: PointerEvent, dir: SnapResizeDir) {
  if (e.button !== 0) return;
  e.preventDefault();
  const el = snapEl.value;
  const r = el ? el.getBoundingClientRect() : null;
  snapResizeBase = {
    x: e.clientX, y: e.clientY,
    w: r ? Math.round(r.width) : (snapW.value ?? 1080),
    h: r ? Math.round(r.height) : (snapH.value ?? 600),
    dir,
  };
  snapResizePointerId = e.pointerId;
  snapResizing.value = true;
  snapPinned.value = true;  // 缩放期间鼠标必然离开过卡片，先钉住免得半路收起
  capturePointer(e);
  hostWindow.addEventListener('pointermove', onSnapResizeMove);
  hostWindow.addEventListener('pointerup', onSnapResizeEnd);
  hostWindow.addEventListener('pointercancel', onSnapResizeEnd);
  hostWindow.addEventListener('blur', onSnapResizeEnd);
}
let snapResizeRaf = 0;
let snapResizeLast = { x: 0, y: 0 };
function applySnapResize(clientX: number, clientY: number) {
  const dx = clientX - snapResizeBase.x;
  const dy = clientY - snapResizeBase.y;
  const d = snapResizeBase.dir;
  const wSign = snapOnLeft.value ? -1 : 1;
  const hSign = (d === 'nw' || d === 'ne') ? -2 : 2;
  snapW.value = clamp(snapResizeBase.w + dx * wSign, SNAP_MIN_W, snapAvailW.value);
  snapH.value = clamp(snapResizeBase.h + dy * hSign, SNAP_MIN_H, snapAvailH.value);
}
function onSnapResizeMove(e: PointerEvent) {
  if (!snapResizing.value || snapResizePointerId !== e.pointerId) return;
  snapResizeLast = { x: e.clientX, y: e.clientY };
  if (snapResizeRaf) return;
  snapResizeRaf = hostWindow.requestAnimationFrame(() => {
    snapResizeRaf = 0;
    applySnapResize(snapResizeLast.x, snapResizeLast.y);
  });
}
function onSnapResizeEnd(e: Event) {
  const pointer = 'pointerId' in e ? e as PointerEvent : null;
  if (pointer && snapResizePointerId !== pointer.pointerId) return;
  if (snapResizeRaf) {
    hostWindow.cancelAnimationFrame(snapResizeRaf);
    snapResizeRaf = 0;
    if (pointer) applySnapResize(pointer.clientX, pointer.clientY);
  }
  snapResizePointerId = null;
  hostWindow.removeEventListener('pointermove', onSnapResizeMove);
  hostWindow.removeEventListener('pointerup', onSnapResizeEnd);
  hostWindow.removeEventListener('pointercancel', onSnapResizeEnd);
  hostWindow.removeEventListener('blur', onSnapResizeEnd);
  snapResizing.value = false;
  saveState();
}
// 双击任一角：清掉用户尺寸，回到自动档
function resetSnapSize() { snapW.value = null; snapH.value = null; saveState(); }


// ─── 面板：顶栏拖动（v2 起拖动手柄 = 状态栏 .th-topbar 的空白处，外框窄条已删） ───
// 顶栏里塞满了按钮 / 搜索框 / 标题 / 皇冠，全都要先放过去，只有真正的空白才起拖。
const DRAG_IGNORE = [
  'button', 'input', 'select', 'textarea', 'a',
  '.th-topbar-title', '.th-title-crown', '.th-icon-btn',
  '.th-npc-filter-btn', '.th-npc-search-wrap', '.th-menu-popover',
].join(',');
const panelDragging = ref(false);
let panelDragStart = { x: 0, y: 0 };
let panelDragBase = { x: 0, y: 0 };
let panelMoved = false;
let panelPointerId: number | null = null;
let panelRaf = 0;
let panelLast = { x: 0, y: 0 };
function applyPanelDragPosition(x: number, y: number): void {
  const dx = x - panelDragStart.x;
  const dy = y - panelDragStart.y;
  if (!panelMoved && Math.abs(dx) <= DRAG_THRESHOLD && Math.abs(dy) <= DRAG_THRESHOLD) return;
  panelMoved = true;
  panelDragging.value = true;
  panelX.value = panelDragBase.x + dx;
  panelY.value = panelDragBase.y + dy;
  clampPanelPos();
}
function onPanelPointerDown(e: PointerEvent) {
  if (e.button !== 0) return;
  if (maximized.value) return; // 最大化时禁止拖动
  // 顶栏内按钮 / 控件不触发拖动
  const target = e.target as HTMLElement;
  if (target.closest(DRAG_IGNORE)) return;
  e.preventDefault();
  panelMoved = false;
  panelDragStart = { x: e.clientX, y: e.clientY };
  panelDragBase = { x: panelX.value, y: panelY.value };
  panelPointerId = e.pointerId;
  panelLast = { x: e.clientX, y: e.clientY };
  capturePointer(e);
  hostWindow.addEventListener('pointermove', onPanelPointerMove);
  hostWindow.addEventListener('pointerup', onPanelPointerUp);
  hostWindow.addEventListener('pointercancel', onPanelPointerUp);
  hostWindow.addEventListener('blur', onPanelPointerUp);
}
function onPanelPointerMove(e: PointerEvent) {
  if (panelPointerId !== e.pointerId) return;
  panelLast = { x: e.clientX, y: e.clientY };
  if (panelRaf) return;
  panelRaf = hostWindow.requestAnimationFrame(() => {
    panelRaf = 0;
    applyPanelDragPosition(panelLast.x, panelLast.y);
  });
}
function onPanelPointerUp(e: Event) {
  const pointer = 'pointerId' in e ? e as PointerEvent : null;
  if (pointer && panelPointerId !== pointer.pointerId) return;
  if (panelRaf) { hostWindow.cancelAnimationFrame(panelRaf); panelRaf = 0; if (pointer) applyPanelDragPosition(pointer.clientX, pointer.clientY); }
  panelPointerId = null;
  hostWindow.removeEventListener('pointermove', onPanelPointerMove);
  hostWindow.removeEventListener('pointerup', onPanelPointerUp);
  hostWindow.removeEventListener('pointercancel', onPanelPointerUp);
  hostWindow.removeEventListener('blur', onPanelPointerUp);
  panelDragging.value = false;
  saveState();
}

// ─── 面板：8 方向缩放 ───
type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const resizeDir = ref<ResizeDir | ''>('');
let resizePointerId: number | null = null;
let resizeStart = { x: 0, y: 0 };
let resizeBase = { x: 0, y: 0, w: 0, h: 0 };
function onResizeStart(e: PointerEvent, dir: ResizeDir) {
  if (e.button !== 0) return;
  if (maximized.value) return;
  e.preventDefault();
  resizeDir.value = dir;
  resizeStart = { x: e.clientX, y: e.clientY };
  resizeBase = { x: panelX.value, y: panelY.value, w: panelW.value, h: panelH.value };
  resizePointerId = e.pointerId;
  capturePointer(e);
  hostWindow.addEventListener('pointermove', onResizeMove);
  hostWindow.addEventListener('pointerup', onResizeEnd);
  hostWindow.addEventListener('pointercancel', onResizeEnd);
  hostWindow.addEventListener('blur', onResizeEnd);
}
function applyResizePosition(x: number, y: number): void {
  if (!resizeDir.value) return;
  const dx = x - resizeStart.x;
  const dy = y - resizeStart.y;
  let nx = resizeBase.x, ny = resizeBase.y, nw = resizeBase.w, nh = resizeBase.h;
  const d = resizeDir.value;
  if (d.includes('e')) nw = resizeBase.w + dx;
  if (d.includes('s')) nh = resizeBase.h + dy;
  if (d.includes('w')) { nw = resizeBase.w - dx; nx = resizeBase.x + dx; }
  if (d.includes('n')) { nh = resizeBase.h - dy; ny = resizeBase.y + dy; }
  const maxW = Math.max(PANEL_MIN_W, winW.value - EDGE_GAP * 2);
  const maxH = Math.max(PANEL_MIN_H, winH.value - EDGE_GAP * 2);
  if (nw < PANEL_MIN_W) { if (d.includes('w')) nx = resizeBase.x + (resizeBase.w - PANEL_MIN_W); nw = PANEL_MIN_W; }
  if (nw > maxW) { if (d.includes('w')) nx = resizeBase.x + (resizeBase.w - maxW); nw = maxW; }
  if (nh < PANEL_MIN_H) { if (d.includes('n')) ny = resizeBase.y + (resizeBase.h - PANEL_MIN_H); nh = PANEL_MIN_H; }
  if (nh > maxH) { if (d.includes('n')) ny = resizeBase.y + (resizeBase.h - maxH); nh = maxH; }
  nx = clamp(nx, EDGE_GAP, Math.max(EDGE_GAP, winW.value - nw - EDGE_GAP));
  ny = clamp(ny, EDGE_GAP, Math.max(EDGE_GAP, winH.value - nh - EDGE_GAP));
  panelX.value = nx; panelY.value = ny; panelW.value = nw; panelH.value = nh;
}
let resizeRaf = 0;
let resizeLast = { x: 0, y: 0 };
function onResizeMove(e: PointerEvent) {
  if (resizePointerId !== e.pointerId) return;
  if (!resizeDir.value) return;
  resizeLast = { x: e.clientX, y: e.clientY };
  if (resizeRaf) return;
  resizeRaf = hostWindow.requestAnimationFrame(() => {
    resizeRaf = 0;
    applyResizePosition(resizeLast.x, resizeLast.y);
  });
}
function onResizeEnd(e: Event) {
  const pointer = 'pointerId' in e ? e as PointerEvent : null;
  if (pointer && resizePointerId !== pointer.pointerId) return;
  if (resizeRaf) { hostWindow.cancelAnimationFrame(resizeRaf); resizeRaf = 0; if (pointer) applyResizePosition(pointer.clientX, pointer.clientY); }
  resizePointerId = null;
  hostWindow.removeEventListener('pointermove', onResizeMove);
  hostWindow.removeEventListener('pointerup', onResizeEnd);
  hostWindow.removeEventListener('pointercancel', onResizeEnd);
  hostWindow.removeEventListener('blur', onResizeEnd);
  resizeDir.value = '';
  saveState();
}

// ─── 最大化 / 还原 ───
function toggleMaximize() {
  if (!maximized.value) {
    lastNormalRect.value = { x: panelX.value, y: panelY.value, w: panelW.value, h: panelH.value };
    maximized.value = true;
    panelX.value = EDGE_GAP; panelY.value = EDGE_GAP;
    panelW.value = Math.max(PANEL_MIN_W, winW.value - EDGE_GAP * 2);
    panelH.value = Math.max(PANEL_MIN_H, winH.value - EDGE_GAP * 2);
  } else {
    maximized.value = false;
    const r = lastNormalRect.value;
    if (r) {
      panelX.value = r.x; panelY.value = r.y;
      panelW.value = r.w; panelH.value = r.h;
    }
    clampPanelSize(); clampPanelPos();
  }
  saveState();
}

function collapseToBall() {
  panelOpen.value = false;
  saveState();
}

// ─── 外框功能平移到状态栏顶栏 ───
// 顶栏是 innerHTML 注入的静态骨架（非 Vue 模板），所以这里用原生 addEventListener 绑，
// 而不是 @click；注入只发生一次（mountStatusBar 之后），无需解绑重绑。
//   · 空白处 pointerdown → 拖动面板
//   · 「此间天地」click   → 收起为悬浮球
//   · 左皇冠 click        → 全屏 / 还原（stopPropagation，不冒泡触发标题的收起）
function bindTopbarControls() {
  const host = bodyRef.value;
  if (!host) return;
  const topbar = host.querySelector('.th-topbar') as HTMLElement | null;
  if (!topbar) return;
  topbar.addEventListener('pointerdown', onPanelPointerDown as EventListener);
  const title = topbar.querySelector('.th-topbar-title') as HTMLElement | null;
  title?.addEventListener('click', () => { collapseToBall(); });
  const crownL = topbar.querySelector('.th-title-crown-l') as HTMLElement | null;
  crownL?.addEventListener('click', (e: Event) => { e.stopPropagation(); toggleMaximize(); });
  // 皇冠 tooltip 跟随最大化状态（DOM 在 Vue 之外，用 watch 手动同步）
  let stopCrownWatch: (() => void) | null = null;
  const syncCrown = () => {
    crownL?.setAttribute('title', maximized.value ? '点击还原窗口' : '点击全屏');
    crownL?.classList.toggle('is-max', maximized.value);
  };
  syncCrown();
  stopCrownWatch = watch(maximized, syncCrown);
  statusBarLifecycle.signal.addEventListener('abort', () => { try { stopCrownWatch?.(); } catch (e) { void e; } }, { once: true });
}

// 右皇冠折叠正文（状态栏内部行为）→ 面板高度跟着收成"只剩顶栏"。
// 不去改 panelH（那会污染用户拖过的尺寸、还要跟 PANEL_MIN_H 打架），
// 改挂 .folded 让 height:auto 生效，展开时自动回到 panelH。
const panelFolded = ref(false);
function onPanelFold(e: Event) {
  panelFolded.value = !!(e as CustomEvent).detail?.folded;
}

// ─── 状态栏挂载 ───
const bodyRef = ref<HTMLElement | null>(null);
let statusBarDestroy: (() => void) | null = null;
let statusBarMounted = false;
const statusBarLifecycle = new AbortController();

function extractStatusBarBody(): string {
  const m = statusBarRawHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  return m ? m[1] : statusBarRawHtml;
}

async function mountStatusBar() {
  if (statusBarLifecycle.signal.aborted) return;
  if (statusBarMounted) return;
  if (!bodyRef.value) return;
  bodyRef.value.innerHTML = extractStatusBarBody();
  statusBarMounted = true;
  // 先绑外框平移的三件事（拖动/收起/全屏），再跑状态栏自己的初始化：
  // 两边监听器互不覆盖（不同元素 / 不同阶段），顺序只影响首帧 title 文案。
  bindTopbarControls();
  try {
    const { destroy } = await setupStatusBar(statusBarLifecycle.signal);
    if (statusBarLifecycle.signal.aborted) { destroy(); return; }
    statusBarDestroy = destroy;
  } catch (e) {
    if (statusBarLifecycle.signal.aborted) return;
    console.error('[前端悬浮球V1] 状态栏初始化失败:', e);
  }
}

// 视口大小变化
onMounted(async () => {
  hostWindow.addEventListener('resize', syncWinSize);
  syncBallSkin();
  window.addEventListener('th-appearance-change', syncBallSkin);
  window.addEventListener('th:panel-fold', onPanelFold as EventListener);
  clampAll();
  await nextTick();
  if (statusBarLifecycle.signal.aborted) return;
  // 状态栏一次性挂载（之后通过 v-show 切换显示，DOM 不销毁）
  await mountStatusBar();
  if (statusBarLifecycle.signal.aborted) return;
  // 订阅变量审核队列变化，实时更新角标
  refreshReviewBadge();
  try { reviewUnsub = subscribeReview(() => refreshReviewBadge()); } catch (e) { void e; }
});

onUnmounted(() => {
  statusBarLifecycle.abort();
  if (__saveTimer !== null) persistState();
  hostWindow.removeEventListener('resize', syncWinSize);
  hostWindow.removeEventListener('pointermove', onBallPointerMove);
  hostWindow.removeEventListener('pointermove', onPanelPointerMove);
  hostWindow.removeEventListener('pointermove', onResizeMove);
  hostWindow.removeEventListener('pointermove', onSnapResizeMove);
  for (const handler of [onBallPointerUp, onPanelPointerUp, onResizeEnd, onSnapResizeEnd]) {
    hostWindow.removeEventListener('pointerup', handler);
    hostWindow.removeEventListener('pointercancel', handler);
    hostWindow.removeEventListener('blur', handler);
  }
  for (const raf of [ballRaf, panelRaf, resizeRaf, snapResizeRaf]) {
    if (raf) hostWindow.cancelAnimationFrame(raf);
  }
  ballRaf = panelRaf = resizeRaf = snapResizeRaf = 0;
  for (const timer of [__saveTimer, satTimer, reviewHoverTimer]) {
    if (timer !== null) hostWindow.clearTimeout(timer);
  }
  __saveTimer = satTimer = reviewHoverTimer = null;
  hostWindow.removeEventListener('keydown', onTapKeydown);
  window.removeEventListener('th-appearance-change', syncBallSkin);
  window.removeEventListener('th:panel-fold', onPanelFold as EventListener);
  try {
    delete (window as any).__th_open_tap__;
    delete (hostWindow as any).__th_open_tap__;
  } catch (e) { void e; }
  try { reviewUnsub?.(); } catch(e){ void e; }
  try { statusBarDestroy?.(); } catch(e){ void e; }
});

watch([panelOpen, maximized, ballX, ballY, panelX, panelY, panelW, panelH], saveState);

/* ══════════════════════════════════════════════════════════════════════════
   注入台（悬浮球第二颗卫星点击打开的 PC 居中主控工作台）
   ──────────────────────────────────────────────────────────────────────────
   数据与渲染在 lib/world/inject-tap.ts；此处负责开合、事件委托与异步写入协调。
   ══════════════════════════════════════════════════════════════════════════ */
const tapOpen = ref(false);
const tapSummary = ref<TapSummary | null>(null);
const tapUi = ref<TapUi>({
  tab: 'stage',
  mode: null,
  appId: null,
  popFor: null,
  q: '',
  openSeg: null,
  pv: false,
  showBlank: false,
  targetFloorId: null,
  editingMountId: null,
  openSysMountId: null,
  editingExtraKey: null,
  newPersistOpen: false,
  newCustomOpen: false,
  wbEntries: null,
  wbLoading: false,
  receipt: null,
});
const tapPanelEl = ref<HTMLElement | null>(null);
const tapHtml = computed(() => (tapSummary.value ? tapPanelHtml(tapSummary.value, tapUi.value) : ''));
const tapBadge = computed(() => {
  const s = tapSummary.value;
  if (!s) return 0;
  return s.activePersistCount > 0 ? s.activePersistCount : s.totalSegs;
});
const tapTitle = computed(() => {
  const s = tapSummary.value;
  if (!s) return '注入台 · 点击打开';
  return `注入台 · 持续生效 ${s.activePersistCount} 项 · 已选 ${s.totalSegs} 项`;
});
const satVisible = computed(() => satOpen.value || tapOpen.value);

let tapBuiltAt = 0;

function refreshTap() {
  tapUi.value.receipt = lastReceipt();
  try {
    tapSummary.value = buildTapSummary();
  } catch (e) {
    void e;
  }
  tapBuiltAt = Date.now();
}

function ensureTapReady(force = false) {
  if (force || !tapSummary.value || Date.now() - tapBuiltAt > 2000) refreshTap();
}

async function loadTapWorldbookEntries() {
  tapUi.value.wbLoading = true;
  try {
    tapUi.value.wbEntries = await listSyncEntries();
  } catch {
    tapUi.value.wbEntries = [];
  } finally {
    tapUi.value.wbLoading = false;
  }
}

function openTap(focusAppId?: string) {
  if (focusAppId) {
    tapUi.value.tab = 'stage';
    tapUi.value.appId = focusAppId;
  }
  refreshTap();
  tapOpen.value = true;
  // 打开注入台时收起悬停速览卡
  if (reviewHoverTimer !== null) {
    try { hostWindow.clearTimeout(reviewHoverTimer); } catch (e) { void e; }
    reviewHoverTimer = null;
  }
  snapPinned.value = false;
  reviewHover.value = false;
  if (tapUi.value.tab === 'archive') void loadTapWorldbookEntries();
}

function closeTap() {
  tapOpen.value = false;
  tapUi.value.popFor = null;
  tapUi.value.pv = false;
}

function toggleTap() {
  if (tapOpen.value) closeTap();
  else openTap();
}

function splitKey(key: string): [string, string] {
  const i = key.indexOf('|');
  return i < 0 ? [key, ''] : [key.slice(0, i), key.slice(i + 1)];
}

async function runTapAction(kind: string) {
  const summary = tapSummary.value;
  if (!summary) return;
  if (kind === 'persist') {
    const r = tapMountPersist(summary);
    thToast(r.msg, r.ok ? 'success' : 'error');
  } else if (kind === 'tail') {
    const chars = summary.byMode['previous-message-tail'].chars;
    if (!chars) {
      thToast('没有勾选「嵌入楼层」的片段', 'info');
      return;
    }
    const targetFloor =
      tapUi.value.targetFloorId != null && summary.floors.some(f => f.messageId === tapUi.value.targetFloorId)
        ? tapUi.value.targetFloorId
        : (summary.floors[0]?.messageId ?? null);
    if (targetFloor == null) {
      thToast('当前没有可嵌入的 AI 正文楼层', 'warning');
      return;
    }
    const ok = await thConfirm({
      title: `嵌入第 ${targetFloor} 楼正文`,
      message: `将以干净的 <world_extra> 标签把 ${chars} 字嵌入第 ${targetFloor} 楼末尾，并记录该楼层编号。后续可在「楼层与世界书」随时编辑或撤回。继续吗？`,
      confirmText: '确认嵌入',
      cancelText: '取消',
    });
    if (!ok) return;
    const r = await tapEmbedToFloor(summary, targetFloor);
    thToast(r.msg, r.ok ? 'success' : 'error');
  } else if (kind === 'worldbook') {
    const r = await tapSyncWorldbook(summary);
    thToast(r.msg, r.ok ? 'success' : 'error');
    if (r.ok && tapUi.value.wbEntries !== null) void loadTapWorldbookEntries();
  } else if (kind === 'floor') {
    const r = tapWriteFloor();
    thToast(r.msg, r.ok ? 'success' : 'error');
  }
  refreshTap();
}

async function tapDoUndo() {
  const rec = tapUi.value.receipt;
  if (!rec) return;
  const r = await tapUndo(rec);
  thToast(r.msg, r.ok ? 'success' : 'error');
  refreshTap();
  if (tapUi.value.tab === 'archive') void loadTapWorldbookEntries();
}

function onTapInput(e: Event) {
  const el = e.target as HTMLInputElement | null;
  if (!el || !el.classList || !el.classList.contains('th-tap-input')) return;
  const ev = e as InputEvent;
  if (ev.isComposing) return;
  const q = el.value;
  const pos = el.selectionStart ?? q.length;
  if (tapUi.value.q === q) return;
  tapUi.value.q = q;
  tapUi.value.openSeg = null;
  nextTick(() => {
    const box = tapPanelEl.value;
    const next = box ? (box.querySelector('.th-tap-input') as HTMLInputElement | null) : null;
    if (!next) return;
    next.focus();
    try { next.setSelectionRange(pos, pos); } catch (err) { void err; }
  });
}

function onTapChange(e: Event) {
  const el = e.target as HTMLElement | null;
  if (!el) return;
  const qmSel = el.closest('[data-tap-quickmode]') as HTMLSelectElement | null;
  if (qmSel) {
    const next = setBackfeedMode(qmSel.value as BackfeedQuickMode);
    thToast(`各应用「加入注入」默认动作已切换为：${getBackfeedOption(next).label}`, 'success');
    refreshTap();
    return;
  }
  const floorSel = el.closest('[data-tap-targetfloor]') as HTMLSelectElement | null;
  if (floorSel) {
    const n = Number(floorSel.value);
    tapUi.value.targetFloorId = Number.isFinite(n) && floorSel.value !== '' ? n : null;
    return;
  }
  const wbAppSel = el.closest('[data-tap-wbcfg-app]') as HTMLSelectElement | null;
  if (wbAppSel) {
    tapUi.value.wbCfgAppId = wbAppSel.value || null;
  }
}

function onTapClick(e: MouseEvent) {
  const el = e.target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return;
  const hit = (sel: string) => el.closest(sel) as HTMLElement | null;

  // ── 预览覆盖层优先 ──
  if (hit('[data-tap-pvclose]')) { tapUi.value.pv = false; return; }
  const copyBtn = hit('[data-tap-copy]');
  if (copyBtn) {
    const id = copyBtn.getAttribute('data-tap-copy') || '';
    const pre = tapPanelEl.value?.querySelector(`[data-pv-src="${id}"]`) as HTMLElement | null;
    const txt = pre?.textContent || '';
    if (txt) {
      void navigator.clipboard?.writeText(txt).then(
        () => thToast('已复制该段完整注入文本', 'success'),
        () => thToast('复制失败，请手动全选复制', 'warning'),
      );
    }
    return;
  }
  if (hit('[data-tap-pvopen]')) {
    tapUi.value.pv = true;
    tapUi.value.popFor = null;
    return;
  }
  if (tapUi.value.pv) return;

  // ── 顶栏关闭 / 刷新 / 切 Tab ──
  if (hit('[data-tap-close]')) { closeTap(); return; }
  if (hit('[data-tap-refresh]')) {
    refreshTap();
    if (tapUi.value.tab === 'archive') void loadTapWorldbookEntries();
    thToast('已刷新状态', 'info');
    return;
  }
  const tabBtn = hit('[data-tap-tab]');
  if (tabBtn) {
    const nextTab = tabBtn.getAttribute('data-tap-tab') as TapTab | null;
    if (nextTab && tapUi.value.tab !== nextTab) {
      tapUi.value.tab = nextTab;
      tapUi.value.popFor = null;
      refreshTap();
      if (nextTab === 'archive') void loadTapWorldbookEntries();
    }
    return;
  }

  // ── 搜索清空 / 暂无内容展开 ──
  if (hit('[data-tap-clearsearch]')) {
    tapUi.value.q = '';
    nextTick(() => {
      const next = tapPanelEl.value?.querySelector('.th-tap-input') as HTMLInputElement | null;
      next?.focus();
    });
    return;
  }
  if (hit('[data-tap-blank]')) { tapUi.value.showBlank = !tapUi.value.showBlank; return; }

  // ── 装填台：勾选 / 切通道 / 批量切 / 范围 / 暂存删除 / 自定义片段 / 快捷直注 ──
  const toggle = hit('[data-tap-toggle]');
  if (toggle) {
    const [a, s] = splitKey(toggle.getAttribute('data-tap-toggle') || '');
    if (a && s) tapToggle(a, s);
    tapUi.value.popFor = null;
    refreshTap();
    return;
  }
  const setModeBtn = hit('[data-tap-setmode]');
  if (setModeBtn) {
    const [a, s] = splitKey(setModeBtn.getAttribute('data-tap-setmode') || '');
    const mode = setModeBtn.getAttribute('data-mode') as 'persist' | 'previous-message-tail' | 'worldbook' | 'floor' | null;
    if (a && s && mode) tapSetMode(a, s, mode);
    tapUi.value.popFor = null;
    refreshTap();
    return;
  }
  const modeBtn = hit('[data-tap-modebtn]');
  if (modeBtn) {
    const key = modeBtn.getAttribute('data-tap-modebtn') || '';
    tapUi.value.popFor = tapUi.value.popFor === key ? null : key;
    return;
  }
  const appModeBtn = hit('[data-tap-appmode]');
  if (appModeBtn && tapSummary.value) {
    const aid = appModeBtn.getAttribute('data-tap-appmode') || '';
    const mode = appModeBtn.getAttribute('data-mode') as 'persist' | 'previous-message-tail' | 'worldbook' | 'floor' | null;
    if (aid && mode) {
      tapSetAppModeAll(tapSummary.value, aid, mode);
      refreshTap();
      thToast(`已将该应用全部片段切为对应通道`, 'success');
    }
    return;
  }
  const appBtn = hit('[data-tap-app]');
  if (appBtn) {
    tapUi.value.appId = appBtn.getAttribute('data-tap-app') || null;
    tapUi.value.popFor = null;
    tapUi.value.openSeg = null;
    tapUi.value.newCustomOpen = false;
    return;
  }
  const modeTab = hit('[data-tap-mode]');
  if (modeTab) {
    const m = modeTab.getAttribute('data-tap-mode') as 'persist' | 'previous-message-tail' | 'worldbook' | 'floor' | null;
    tapUi.value.mode = tapUi.value.mode === m ? null : m;
    tapUi.value.popFor = null;
    tapUi.value.openSeg = null;
    return;
  }
  const scopeAll = hit('[data-tap-scopeall]');
  if (scopeAll) {
    const [a, s] = splitKey(scopeAll.getAttribute('data-tap-scopeall') || '');
    if (a && s) tapToggleScopeAll(a, s, scopeAll.getAttribute('data-val') === '1');
    refreshTap();
    return;
  }
  const scopeItem = hit('[data-tap-scopeitem]');
  if (scopeItem) {
    const [a, s] = splitKey(scopeItem.getAttribute('data-tap-scopeitem') || '');
    const itemId = scopeItem.getAttribute('data-item') || '';
    if (a && s && itemId) tapToggleScopeItem(a, s, itemId);
    refreshTap();
    return;
  }
  const stashDel = hit('[data-tap-stashdel]');
  if (stashDel) {
    const [a, itemId] = splitKey(stashDel.getAttribute('data-tap-stashdel') || '');
    if (a && itemId) {
      tapDeleteStashItem(a, itemId);
      refreshTap();
      thToast('已从暂存夹移除该条目', 'success');
    }
    return;
  }
  const customDel = hit('[data-tap-customdel]');
  if (customDel) {
    const [a, segId] = splitKey(customDel.getAttribute('data-tap-customdel') || '');
    if (a && segId) {
      tapDeleteCustomSeg(a, segId);
      if (tapUi.value.openSeg === `${a}|${segId}`) tapUi.value.openSeg = null;
      refreshTap();
      thToast('已删除自定义片段', 'success');
    }
    return;
  }
  const quickPersist = hit('[data-tap-quickpersist]');
  if (quickPersist) {
    const [a, s] = splitKey(quickPersist.getAttribute('data-tap-quickpersist') || '');
    if (a && s) {
      const r = tapQuickMountSingle(a, s);
      thToast(r.msg, r.ok ? 'success' : 'error');
      refreshTap();
    }
    return;
  }
  const quickEmbed = hit('[data-tap-quickembed]');
  if (quickEmbed && tapSummary.value) {
    const [a, s] = splitKey(quickEmbed.getAttribute('data-tap-quickembed') || '');
    if (a && s) {
      void tapQuickEmbedSingle(a, s, tapSummary.value, tapUi.value.targetFloorId).then(r => {
        thToast(r.msg, r.ok ? 'success' : 'error');
        refreshTap();
      });
    }
    return;
  }
  if (hit('[data-tap-newcustom-toggle]')) {
    tapUi.value.newCustomOpen = !tapUi.value.newCustomOpen;
    return;
  }
  const cfSave = hit('[data-tap-cf-save]');
  if (cfSave) {
    const aid = cfSave.getAttribute('data-tap-cf-save') || '';
    const form = tapPanelEl.value?.querySelector('[data-tap-customform]') as HTMLElement | null;
    const name = (form?.querySelector('[data-tap-cf-name]') as HTMLInputElement | null)?.value || '';
    const kind = ((form?.querySelector('[data-tap-cf-kind]') as HTMLSelectElement | null)?.value || 'state') as SegmentKind;
    const body = (form?.querySelector('[data-tap-cf-body]') as HTMLTextAreaElement | null)?.value || '';
    const r = tapCreateCustomSegment(aid, name, body, kind);
    thToast(r.msg, r.ok ? 'success' : 'warning');
    if (r.ok) {
      tapUi.value.newCustomOpen = false;
      refreshTap();
    }
    return;
  }
  const expand = hit('[data-tap-expand]');
  if (expand) {
    const key = expand.getAttribute('data-tap-expand') || '';
    tapUi.value.openSeg = tapUi.value.openSeg === key ? null : key;
    tapUi.value.popFor = null;
    return;
  }
  const allBtn = hit('[data-tap-all]');
  if (allBtn && tapSummary.value) {
    tapSetAppAll(tapSummary.value, allBtn.getAttribute('data-tap-all') || '', allBtn.getAttribute('data-next') === '1');
    refreshTap();
    return;
  }
  if (hit('[data-tap-closeall]') && tapSummary.value) {
    tapCloseAll(tapSummary.value);
    refreshTap();
    thToast('已清空所有勾选', 'success');
    return;
  }

  // ── 装填台底栏：默认持续注入深度/角色/扫描 + 主执行 + 撤销 ──
  const defDepth = hit('[data-tap-defdepth]');
  if (defDepth) {
    setPersistDefaults({ depth: Number(defDepth.getAttribute('data-tap-defdepth') || 1) });
    refreshTap();
    return;
  }
  const defRole = hit('[data-tap-defrole]');
  if (defRole) {
    setPersistDefaults({ role: (defRole.getAttribute('data-tap-defrole') || 'system') as PersistRole });
    refreshTap();
    return;
  }
  if (hit('[data-tap-defscan]') && tapSummary.value) {
    setPersistDefaults({ shouldScan: !tapSummary.value.persistDefaults.shouldScan });
    refreshTap();
    return;
  }
  const act = hit('[data-tap-act]');
  if (act) {
    void runTapAction(act.getAttribute('data-tap-act') || '');
    return;
  }
  if (hit('[data-tap-undo]')) {
    void tapDoUndo();
    return;
  }

  // ── Tab 2 持续生效：新建 / 启停 / 深度 / 角色 / 扫描 / 编辑保存 / 删除 / 系统卸载 ──
  if (hit('[data-tap-newpersist-toggle]')) {
    tapUi.value.newPersistOpen = !tapUi.value.newPersistOpen;
    return;
  }
  if (hit('[data-tap-np-save]')) {
    const form = tapPanelEl.value?.querySelector('[data-tap-npform]') as HTMLElement | null;
    const title = (form?.querySelector('[data-tap-np-title]') as HTMLInputElement | null)?.value || '';
    const depth = Number((form?.querySelector('[data-tap-np-depth]') as HTMLSelectElement | null)?.value || 1);
    const role = ((form?.querySelector('[data-tap-np-role]') as HTMLSelectElement | null)?.value || 'system') as PersistRole;
    const body = (form?.querySelector('[data-tap-np-body]') as HTMLTextAreaElement | null)?.value || '';
    const shouldScan = !!(form?.querySelector('[data-tap-np-scan]') as HTMLInputElement | null)?.checked;
    const r = tapCreateQuickPersist({ title, body, depth, role, shouldScan });
    thToast(r.msg, r.ok ? 'success' : 'warning');
    if (r.ok) {
      tapUi.value.newPersistOpen = false;
      refreshTap();
    }
    return;
  }
  const mToggle = hit('[data-tap-mtoggle]');
  if (mToggle && tapSummary.value) {
    const id = mToggle.getAttribute('data-tap-mtoggle') || '';
    const cur = tapSummary.value.persistMounts.find(x => x.id === id);
    if (cur) {
      updatePersistMount(id, { enabled: !cur.enabled });
      refreshTap();
      thToast(!cur.enabled ? '已恢复持续生效' : '已暂停该条注入', 'success');
    }
    return;
  }
  const mDepth = hit('[data-tap-mdepth]');
  if (mDepth) {
    const id = mDepth.getAttribute('data-tap-mdepth') || '';
    const val = Number(mDepth.getAttribute('data-val') || 1);
    updatePersistMount(id, { depth: val });
    refreshTap();
    thToast(`已调整注入深度至 D${val}`, 'success');
    return;
  }
  const mRole = hit('[data-tap-mrole]');
  if (mRole) {
    const id = mRole.getAttribute('data-tap-mrole') || '';
    const val = (mRole.getAttribute('data-val') || 'system') as PersistRole;
    updatePersistMount(id, { role: val });
    refreshTap();
    thToast(`已切换注入角色为 ${val}`, 'success');
    return;
  }
  const mScan = hit('[data-tap-mscan]');
  if (mScan && tapSummary.value) {
    const id = mScan.getAttribute('data-tap-mscan') || '';
    const cur = tapSummary.value.persistMounts.find(x => x.id === id);
    if (cur) {
      updatePersistMount(id, { shouldScan: !cur.shouldScan });
      refreshTap();
    }
    return;
  }
  const mEdit = hit('[data-tap-medit]');
  if (mEdit) {
    const id = mEdit.getAttribute('data-tap-medit') || '';
    tapUi.value.editingMountId = tapUi.value.editingMountId === id ? null : id;
    return;
  }
  const mSave = hit('[data-tap-msave]');
  if (mSave) {
    const id = mSave.getAttribute('data-tap-msave') || '';
    const card = tapPanelEl.value?.querySelector(`[data-mount-id="${id}"]`) as HTMLElement | null;
    const title = (card?.querySelector('[data-tap-me-title]') as HTMLInputElement | null)?.value || '';
    const body = (card?.querySelector('[data-tap-me-body]') as HTMLTextAreaElement | null)?.value || '';
    if (!body.trim()) {
      thToast('正文不能为空', 'warning');
      return;
    }
    updatePersistMount(id, { title, body });
    tapUi.value.editingMountId = null;
    refreshTap();
    thToast('已保存并热更新到主聊', 'success');
    return;
  }
  const mDel = hit('[data-tap-mdel]');
  if (mDel) {
    const id = mDel.getAttribute('data-tap-mdel') || '';
    removePersistMount(id);
    if (tapUi.value.editingMountId === id) tapUi.value.editingMountId = null;
    refreshTap();
    thToast('已删除并卸载该条持续注入', 'success');
    return;
  }
  const sysOpen = hit('[data-tap-sysopen]');
  if (sysOpen) {
    const id = sysOpen.getAttribute('data-tap-sysopen') || '';
    tapUi.value.openSysMountId = tapUi.value.openSysMountId === id ? null : id;
    return;
  }
  const sysDel = hit('[data-tap-sysdel]');
  if (sysDel) {
    const id = sysDel.getAttribute('data-tap-sysdel') || '';
    const ok = uninjectWorld(id);
    // 双向同步：卸载系统挂载时通过正规 Store 接口关闭源头配置开关，避免类型污染与静默复活
    try {
      if (id === 'th_world_wstate') {
        saveWStateConfig({ injectOn: false });
      } else if (id === 'th_world_date') {
        setWorldClock({ injectDate: false });
      } else if (id.startsWith('th_world_evo_')) {
        saveEvoConfig({ injectRecent: 0 });
      }
    } catch (e) { void e; }
    refreshTap();
    thToast(ok ? '已卸载该系统挂载项并关闭源开关' : '卸载失败', ok ? 'success' : 'warning');
    return;
  }

  // ── Tab 3 楼层与世界书：定位 / 编辑写回 / 撤回 / 世界书条目管理 ──
  const flJump = hit('[data-tap-fljump]');
  if (flJump) {
    const floor = Number(flJump.getAttribute('data-tap-fljump'));
    const ok = scrollToChatFloor(floor);
    if (ok) closeTap();
    thToast(ok ? `已定位到第 ${floor} 楼` : `当前页面未渲染第 ${floor} 楼`, ok ? 'success' : 'info');
    return;
  }
  const flEdit = hit('[data-tap-fledit]');
  if (flEdit) {
    const key = flEdit.getAttribute('data-tap-fledit') || '';
    tapUi.value.editingExtraKey = tapUi.value.editingExtraKey === key ? null : key;
    return;
  }
  const flSave = hit('[data-tap-flsave]');
  if (flSave) {
    const key = flSave.getAttribute('data-tap-flsave') || '';
    const [mStr, batchId] = splitKey(key);
    const messageId = Number(mStr);
    const expectedBeforeHash = flSave.getAttribute('data-hash') || '';
    const card = tapPanelEl.value?.querySelector(`[data-extra-key="${key}"]`) as HTMLElement | null;
    const nextBody = (card?.querySelector('[data-tap-fle-body]') as HTMLTextAreaElement | null)?.value || '';
    void editMessageTailExtra({ messageId, batchId, nextBody, expectedBeforeHash }).then(r => {
      thToast(r.ok ? `已更新第 ${messageId} 楼嵌入正文` : r.message || '写回失败', r.ok ? 'success' : 'error');
      if (r.ok) {
        tapUi.value.editingExtraKey = null;
        refreshTap();
      }
    });
    return;
  }
  const flDel = hit('[data-tap-fldel]');
  if (flDel) {
    const key = flDel.getAttribute('data-tap-fldel') || '';
    const [mStr, batchId] = splitKey(key);
    const messageId = Number(mStr);
    void thConfirm({
      title: `撤回第 ${messageId} 楼嵌入内容`,
      message: `将从第 ${messageId} 楼安全移除该 <world_extra> 块，楼层原有剧情正文不受影响。继续吗？`,
      confirmText: '确认撤回',
      cancelText: '取消',
      danger: true,
    }).then(ok => {
      if (!ok) return;
      void removeMessageTailExtra({ messageId, batchId }).then(r => {
        if (r.ok) removeFloorLedger(batchId);
        thToast(r.ok ? `已撤回第 ${messageId} 楼的嵌入内容` : r.message || '撤回失败', r.ok ? 'success' : 'error');
        refreshTap();
      });
    });
    return;
  }
  if (hit('[data-tap-wbrefresh]')) {
    void loadTapWorldbookEntries();
    return;
  }
  const wbToggle = hit('[data-tap-wbtoggle]');
  if (wbToggle) {
    const memKey = wbToggle.getAttribute('data-tap-wbtoggle') || '';
    const next = wbToggle.getAttribute('data-val') === '1';
    void setSyncEntryEnabled(memKey, next).then(ok => {
      thToast(ok ? (next ? '已启用该世界书条目' : '已停用该世界书条目') : '切换失败', ok ? 'success' : 'error');
      void loadTapWorldbookEntries();
    });
    return;
  }
  const wbEdit = hit('[data-tap-wbedit]');
  if (wbEdit) {
    const memKey = wbEdit.getAttribute('data-tap-wbedit') || '';
    const name = wbEdit.getAttribute('data-name') || '世界书条目';
    void getSyncEntryContent(memKey).then(async cur => {
      if (cur == null) { thToast('读取条目内容失败', 'error'); return; }
      const txt = await thPrompt({
        title: `编辑「${name}」`,
        message: '修改后将直接写回角色卡主世界书该条目。',
        value: cur,
        multiline: true,
        rows: 14,
      });
      if (txt == null) return;
      const ok = await updateSyncEntryContent(memKey, String(txt));
      thToast(ok ? '已保存世界书条目' : '保存失败', ok ? 'success' : 'error');
      if (ok) void loadTapWorldbookEntries();
    });
    return;
  }
  const envSave = hit('[data-tap-envsave]');
  if (envSave) {
    const eid = envSave.getAttribute('data-tap-envsave') || '';
    const box = envSave.closest('[data-tap-envbox]') as HTMLElement | null;
    const ta = box?.querySelector('[data-tap-envtext]') as HTMLTextAreaElement | null;
    if (eid && ta) {
      setPromptOverride(eid, ta.value);
      refreshTap();
      thToast('已保存该片段的注入封套', 'success');
    }
    return;
  }
  const envReset = hit('[data-tap-envreset]');
  if (envReset) {
    const eid = envReset.getAttribute('data-tap-envreset') || '';
    if (eid) {
      resetPrompt(eid);
      refreshTap();
      thToast('已恢复默认封套', 'success');
    }
    return;
  }
  const wbCfgSave = hit('[data-tap-wbcfg-save]');
  if (wbCfgSave) {
    const aid = wbCfgSave.getAttribute('data-tap-wbcfg-save') || '';
    const box = wbCfgSave.closest('[data-tap-wbcfgbox]') as HTMLElement | null;
    if (aid && box) {
      const strategy = ((box.querySelector('[data-tap-wbcfg-strat]') as HTMLSelectElement | null)?.value || 'constant') as 'constant' | 'selective';
      const positionType = ((box.querySelector('[data-tap-wbcfg-pos]') as HTMLSelectElement | null)?.value || 'before_character_definition') as any;
      const depth = Math.max(0, Number((box.querySelector('[data-tap-wbcfg-depth]') as HTMLInputElement | null)?.value || 4) || 0);
      const order = Math.max(0, Number((box.querySelector('[data-tap-wbcfg-order]') as HTMLInputElement | null)?.value || 100) || 0);
      setAppWbConfig(aid, { strategy, positionType, depth, order });
      thToast('已保存应用世界书写入参数', 'success');
    }
    return;
  }
  const wbCfgReset = hit('[data-tap-wbcfg-reset]');
  if (wbCfgReset) {
    const aid = wbCfgReset.getAttribute('data-tap-wbcfg-reset') || '';
    if (aid) {
      resetAppWbConfig(aid);
      refreshTap();
      thToast('已恢复默认世界书写入参数', 'success');
    }
    return;
  }
  const wbDel = hit('[data-tap-wbdel]');
  if (wbDel) {
    const memKey = wbDel.getAttribute('data-tap-wbdel') || '';
    const name = wbDel.getAttribute('data-name') || memKey || '该世界书条目';
    void thConfirm({
      title: '删除世界书条目',
      message: `确定从角色卡主世界书中永久删除「${name}」？此操作不可撤销。`,
      confirmText: '确认删除',
      cancelText: '取消',
      danger: true,
    }).then(confirmed => {
      if (!confirmed) return;
      void deleteSyncEntry(memKey).then(ok => {
        thToast(ok ? '已删除该世界书条目' : '删除失败', ok ? 'success' : 'error');
        if (ok) void loadTapWorldbookEntries();
      });
    });
    return;
  }

  // 点空白收起去向弹层
  if (tapUi.value.popFor) tapUi.value.popFor = null;
}

function onTapKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  if (!tapOpen.value) return;
  if (hostWindow.document?.querySelector('.th-dlg-overlay')) return;
  if (tapUi.value.pv) { tapUi.value.pv = false; return; }
  if (tapUi.value.popFor) { tapUi.value.popFor = null; return; }
  closeTap();
}
hostWindow.addEventListener('keydown', onTapKeydown);
try {
  const openBridge = (appId?: string) => openTap(appId);
  (window as any).__th_open_tap__ = openBridge;
  (hostWindow as any).__th_open_tap__ = openBridge;
} catch (e) { void e; }
</script>

<style scoped lang="scss" src="./shell-scoped.scss"></style>

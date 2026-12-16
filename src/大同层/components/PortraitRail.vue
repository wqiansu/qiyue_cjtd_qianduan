<template>
  <aside
    id="dtc-shrine-shell"
    class="dtc-root dtc-dossier"
    :class="['aura-' + shrineAuraTone, { 'narrow-open': narrowOpen }]"
    aria-label="人物光锥殿堂与全量变量台"
  >
    <!-- 外缘 9 秒缓流玫瑰金星辉描边（Shine Border · 随角色主情绪变幻微光） -->
    <div class="dtc-shine-rim" aria-hidden="true"></div>

    <!-- 1. 顶部卡司切换带（悬停其他角色立现暗金速览浮卡，点击切换） -->
    <div id="dtc-cast-strip" class="dtc-cast-strip" @mouseleave="hideHoverPeek">
      <div class="dtc-cast-list" role="tablist" aria-label="切换画境角色">
        <button
          id="dtc-cast-user"
          type="button"
          role="tab"
          class="dtc-cast-ava"
          :class="{ on: activeEntry.isUser }"
          :aria-selected="activeEntry.isUser"
          @mouseenter="!activeEntry.isUser && showActorPeek(snapshot.user, true, $event)"
          @mouseleave="hideHoverPeek"
          @click="selectManual('__user__')"
        >
          <span class="dtc-ava-ring">
            <img v-if="snapshot.user.avatar" :src="snapshot.user.avatar" :alt="snapshot.user.name" />
            <em v-else>{{ (snapshot.user.name || '主').slice(0, 1) }}</em>
          </span>
          <span class="dtc-ava-lbl">{{ snapshot.user.name || '主角' }}</span>
        </button>

        <button
          v-for="npc in presentNpcs"
          :key="actorKey(npc.name, false)"
          type="button"
          role="tab"
          class="dtc-cast-ava"
          :class="{ on: activeEntry.key === actorKey(npc.name, false) }"
          :aria-selected="activeEntry.key === actorKey(npc.name, false)"
          @mouseenter="activeEntry.key !== actorKey(npc.name, false) && showActorPeek(npc, false, $event)"
          @mouseleave="hideHoverPeek"
          @click="selectManual(actorKey(npc.name, false))"
        >
          <span class="dtc-ava-ring">
            <img v-if="npc.avatar" :src="npc.avatar" :alt="npc.name" />
            <em v-else>{{ npc.name.slice(0, 1) }}</em>
            <i class="dtc-ava-live" aria-hidden="true"></i>
          </span>
          <span class="dtc-ava-lbl">{{ npc.name }}</span>
        </button>
      </div>

      <select
        v-if="absentNpcs.length"
        id="dtc-absent-picker"
        class="dtc-absent-sel"
        aria-label="查阅离场角色"
        :value="isAbsentSelected ? activeEntry.key : ''"
        @change="onPickAbsent"
      >
        <option value="">离场 {{ absentNpcs.length }}</option>
        <option v-for="npc in absentNpcs" :key="actorKey(npc.name, false)" :value="actorKey(npc.name, false)">
          {{ npc.name }}
        </option>
      </select>

      <button
        id="dtc-cast-pin"
        type="button"
        class="dtc-cast-pin"
        :class="{ on: pinned }"
        :title="pinned ? '已锁定当前角色（新回复不自动切换），点击恢复自动跟随发言者' : '当前自动跟随最新发言角色，点击锁定此角色'"
        @click="$emit('toggle-pin')"
      >
        <DtcIcon :name="pinned ? 'pin' : 'pin-off'" :size="12" />
      </button>
    </div>

    <!-- 2. 光锥英雄殿堂（左收藏光锥 × 右名帖封号/心绪晶石 + 底部五维星环仪） -->
    <section id="dtc-hero-card" class="dtc-hero-card" aria-label="角色实时概览">
      <div class="dtc-hero-top">
        <!-- 3D 陀螺视差切角光锥立绘卡（随光标倾斜 + 全息星辉反光 + 滚轮切图 + 点击直入鉴赏剧场） -->
        <div
          id="dtc-hero-portrait"
          class="dtc-lightcone-frame"
          :class="{ clickable: hasAvatar, tilting: portraitTilting }"
          :style="portraitTiltStyle"
          :title="hasAvatar ? (galleryTotal > 1 ? '悬停滚轮切图 · 点击进入高清立绘剧场' : '点击进入高清立绘剧场') : '点击打开人物典藏全览'"
          @pointermove="onPortraitMove"
          @pointerleave="onPortraitLeave"
          @wheel="onPortraitWheel"
          @click="hasAvatar ? openGalleryStage(displayedPortraitUrl) : openArchive('overview')"
        >
          <div class="dtc-lc-holo" aria-hidden="true"></div>
          <img
            v-if="hasAvatar"
            :key="activeEntry.key + ':' + displayedPortraitUrl"
            class="dtc-lc-img"
            :src="displayedPortraitUrl"
            :alt="activeActor.name"
            @error="onImgError"
          />
          <div v-else class="dtc-lc-mono" aria-hidden="true">{{ monogram }}</div>

          <!-- 双层鎏金切角光锥边线 -->
          <svg class="dtc-lc-svg" viewBox="0 0 116 156" preserveAspectRatio="none" aria-hidden="true">
            <polygon points="10,1 115,1 115,146 106,155 1,155 1,10" fill="none" stroke="currentColor" stroke-width="1.25" opacity="0.88" />
            <polygon points="13,4.5 111.5,4.5 111.5,143 103,151.5 4.5,151.5 4.5,13" fill="none" stroke="currentColor" stroke-width="0.6" opacity="0.44" />
          </svg>

          <span class="dtc-lc-state" :class="activeEntry.isUser ? 'user' : activeActor.present ? 'here' : 'away'">
            <i></i>{{ activeEntry.isUser ? '主角' : activeActor.present ? '在场' : '离场' }}
          </span>

          <div class="dtc-lc-ctrls" @click.stop>
            <button v-if="needsGalleryRegrant" type="button" class="dtc-lc-pill" @click="$emit('regrant-gallery')">
              恢复图库
            </button>
            <button v-if="galleryTotal > 1" type="button" class="dtc-lc-pill" title="切换本地立绘" @click="cycleLocalPortrait">
              {{ galleryIdx + 1 }}/{{ galleryTotal }}
            </button>
            <button
              v-if="hasAvatar"
              id="dtc-btn-zoom-portrait"
              type="button"
              class="dtc-lc-jewel"
              aria-label="进入高清立绘鉴赏剧场"
              title="立绘鉴赏剧场"
              @click="openGalleryStage(displayedPortraitUrl)"
            >
              <DtcIcon name="zoom-in" :size="13" />
            </button>
          </div>
        </div>

        <!-- 右侧名帖、鎏金封号/坐标、心绪晶石与活跃状态印记 -->
        <div class="dtc-hero-side">
          <div class="dtc-hs-head">
            <h2 class="dtc-hs-name">{{ activeActor.name }}</h2>
            <span v-if="!activeEntry.isUser && heroSubBadge" class="dtc-hs-badge">{{ heroSubBadge }}</span>
            <span v-else-if="activeEntry.isUser && userOverallRank" class="dtc-hs-badge user-rank">
              {{ userOverallRank.roman }}阶 · {{ userOverallRank.title }}
            </span>
            <button
              id="dtc-btn-hero-edit"
              type="button"
              class="dtc-hs-edit"
              title="在线编辑当前角色属性、五维、衣物、物品与状态"
              @click="openArchive('overview', true)"
            >
              <DtcIcon name="sliders" :size="11" />
            </button>
          </div>

          <!-- ① NPC 身份：香槟金切角主封号绶带 + 悬停即展 / 点击锁定全量封号印章 -->
          <div
            v-if="!activeEntry.isUser && parsedIdentity.primary"
            class="dtc-identity-wrap"
            @mouseenter="parsedIdentity.extras.length && (identityHovered = true)"
            @mouseleave="identityHovered = false"
          >
            <div class="dtc-identity-row">
              <span class="dtc-title-ribbon" :title="parsedIdentity.primary">
                <DtcIcon name="crown" :size="11" class="dtc-tr-ico" />
                <span class="dtc-tr-txt">{{ parsedIdentity.primary }}</span>
              </span>
              <button
                v-if="parsedIdentity.extras.length"
                id="dtc-identity-toggle"
                type="button"
                class="dtc-title-seal"
                :class="{ open: identityExpanded || identityHovered }"
                :aria-expanded="identityExpanded || identityHovered"
                title="悬停速览 · 点击锁定展开全部封号"
                @click="identityExpanded = !identityExpanded"
              >
                <span>+{{ parsedIdentity.extras.length }} 封号</span>
                <DtcIcon :name="identityExpanded || identityHovered ? 'chevron-up' : 'chevron-down'" :size="11" />
              </button>
            </div>

            <Transition name="dtc-fold">
              <div v-if="(identityExpanded || identityHovered) && parsedIdentity.extras.length" id="dtc-identity-roster" class="dtc-title-roster">
                <span v-for="extra in parsedIdentity.extras" :key="extra" class="dtc-tr-extra">
                  <DtcIcon name="diamond" :size="10" />
                  <span>{{ extra }}</span>
                </span>
              </div>
            </Transition>
          </div>

          <!-- ② NPC：三枚发光心绪共鸣晶石 + 单行释义语 -->
          <div v-if="!activeEntry.isUser && moodCrystals.length" id="dtc-mood-crystals" class="dtc-mood-block">
            <div class="dtc-crystal-row" role="tablist" aria-label="角色当前心绪晶石">
              <button
                v-for="(c, ci) in moodCrystals"
                :key="c.full"
                :id="'dtc-mood-crystal-' + ci"
                type="button"
                role="tab"
                class="dtc-crystal"
                :class="['tone-' + c.tone, { on: activeMoodIdx === ci }]"
                :aria-selected="activeMoodIdx === ci"
                :title="c.full"
                @click="activeMoodIdx = ci"
                @mouseenter="activeMoodIdx = ci"
              >
                <i class="dtc-cr-gem" aria-hidden="true"></i>
                <span class="dtc-cr-core">{{ c.core }}</span>
              </button>
            </div>
            <p v-if="activeMoodCrystal" id="dtc-mood-reveal" class="dtc-mood-reveal">
              {{ activeMoodCrystal.full }}
            </p>
          </div>

          <!-- ②-B NPC：活跃状态 Buff/Debuff 快捷符文条（悬停立现暗金详卡，点击直达状态页签） -->
          <div v-if="!activeEntry.isUser && activeActor.status.length" class="dtc-hero-status-strip">
            <button
              v-for="st in activeActor.status.slice(0, 3)"
              :key="st.name"
              type="button"
              class="dtc-hs-status-chip"
              :class="heroStatusTone(st.effect)"
              @mouseenter="showStatusPeek(st, $event)"
              @mouseleave="hideHoverPeek"
              @click="jumpToStatus(st.name)"
            >
              <DtcIcon name="status" :size="10" />
              <span>{{ st.name }}</span>
              <em v-if="st.duration">{{ st.duration }}</em>
            </button>
          </div>

          <!-- 主角专属 Hero：所在坐标绶带 + 鎏金财帛匣 + 活跃状态符文条（零重复下栏页签） -->
          <template v-if="activeEntry.isUser">
            <div class="dtc-user-loc-ribbon" :title="userLocationFull">
              <DtcIcon name="map" :size="12" class="dtc-ul-ico" />
              <span class="dtc-ul-txt">{{ userLocationFull }}</span>
            </div>

            <button
              v-if="activeActor.currencies.length"
              id="dtc-user-treasury"
              type="button"
              class="dtc-user-treasury"
              title="点击查看完整财帛与行囊"
              @click="activeDeck = 'bag'"
            >
              <span class="dtc-ut-gem"><DtcIcon name="coin" :size="14" /></span>
              <div class="dtc-ut-list">
                <div v-for="cur in activeActor.currencies.slice(0, 2)" :key="cur.label" class="dtc-ut-item">
                  <span class="dtc-ut-k">{{ cur.label }}</span>
                  <strong class="dtc-ut-v">{{ cur.value }}</strong>
                </div>
              </div>
            </button>

            <div id="dtc-user-status-bar" class="dtc-user-status-bar">
              <template v-if="activeActor.status.length">
                <button
                  v-for="st in activeActor.status.slice(0, 3)"
                  :key="st.name"
                  type="button"
                  class="dtc-hs-status-chip"
                  :class="heroStatusTone(st.effect)"
                  @mouseenter="showStatusPeek(st, $event)"
                  @mouseleave="hideHoverPeek"
                  @click="jumpToStatus(st.name)"
                >
                  <DtcIcon name="status" :size="10" />
                  <span>{{ st.name }}</span>
                  <em v-if="st.duration">{{ st.duration }}</em>
                </button>
              </template>
              <button
                v-else
                type="button"
                class="dtc-user-calm-chip"
                title="点击检视主角状态与身姿体态"
                @click="activeDeck = 'body'"
              >
                <i class="dtc-uc-dot" aria-hidden="true"></i>
                <span>气韵澄明 · 无异常状态</span>
                <DtcIcon name="chevron-right" :size="11" />
              </button>
            </div>
          </template>

          <!-- NPC 双计数 -->
          <div v-if="!activeEntry.isUser && activeActor.counts.length" class="dtc-hero-counts">
            <button
              v-for="cnt in activeActor.counts"
              :key="cnt.label"
              type="button"
              class="dtc-hc-chip"
              :class="{ lit: cnt.value > 0 }"
              title="点击查看完整记录"
              @click="activeDeck = 'skills'"
            >
              <span>{{ cnt.label.replace('次数', '') }}</span>
              <strong>{{ cnt.value }}</strong>
            </button>
          </div>
        </div>
      </div>

      <!-- ③ 全宽五维星环仪（悬停即时联动下方星盘预演，点击锁定） -->
      <div
        v-if="arcaneRings.length"
        id="dtc-arcane-rings"
        class="dtc-arcane-strip"
        role="group"
        :aria-label="activeEntry.isUser ? '主角核心五维星环' : '角色五维情绪星环'"
        @mouseleave="clearAxisHover"
      >
        <button
          v-for="(ring, ri) in arcaneRings"
          :key="ring.key"
          :id="'dtc-ring-' + ring.key"
          type="button"
          class="dtc-ring-btn"
          :class="{ on: ring.active, high: ring.pct >= 80 }"
          :style="{ '--ring-c': ring.color, '--ring-glow': ring.glow }"
          :title="ring.label + '：' + ring.display + '（悬停预演 · 点击锁定）'"
          @mouseenter="onHoverRing(ring, ri)"
          @click="onClickRing(ring, ri)"
        >
          <span class="dtc-ring-dial">
            <svg class="dtc-ring-svg" viewBox="0 0 48 48" aria-hidden="true">
              <circle class="dtc-ring-track" cx="24" cy="24" r="19" fill="none" stroke-width="3.2" />
              <circle
                class="dtc-ring-arc"
                cx="24"
                cy="24"
                r="19"
                fill="none"
                stroke-width="3.4"
                stroke-linecap="round"
                :stroke-dasharray="RING_CIRC"
                :stroke-dashoffset="ringDashOffset(ring.pct)"
              />
            </svg>
            <strong class="dtc-ring-val">{{ ring.display }}</strong>
          </span>
          <span class="dtc-ring-lab">{{ ring.label }}</span>
        </button>
      </div>
    </section>

    <!-- 3. 六曜星盘切角秘匣导航（RPG 雕花宝石铭牌，零 Emoji） -->
    <nav id="dtc-shrine-grid" class="dtc-dock-grid" role="tablist" aria-label="角色全变量交互宫格">
      <button
        v-for="tab in deckItems"
        :key="tab.id"
        :id="'dtc-dock-' + tab.id"
        type="button"
        role="tab"
        class="dtc-dock-tile"
        :class="{ on: activeDeck === tab.id }"
        :aria-selected="activeDeck === tab.id"
        @pointermove="onSpotMove"
        @click="activeDeck = tab.id"
      >
        <span class="dtc-dt-socket" aria-hidden="true">
          <DtcIcon :name="tab.icon" :size="13" class="dtc-dt-ico" />
        </span>
        <span class="dtc-dt-label">{{ tab.label }}</span>
        <em v-if="tab.badge !== ''" class="dtc-dt-cnt">{{ tab.badge }}</em>
        <i class="dtc-dt-beam" aria-hidden="true"></i>
      </button>
    </nav>

    <!-- 4. 下方星穹鉴赏舞台（含 1999 式舒展分隔线 + 典藏大视窗一键展开钮） -->
    <section id="dtc-shrine-stage" class="dtc-shrine-stage" aria-live="polite">
      <div class="dtc-shrine-head">
        <i class="dtc-sh-rule" aria-hidden="true"></i>
        <span class="dtc-sh-title">{{ currentDeckTitle }}</span>
        <i class="dtc-sh-rule" aria-hidden="true"></i>
        <button
          id="dtc-btn-open-archive"
          type="button"
          class="dtc-sh-expand"
          title="在居中典藏大视窗中展开全部变量"
          @click="openArchive(deckToArchiveTab(activeDeck))"
        >
          <DtcIcon name="expand" :size="12" />
          <span>全览</span>
        </button>
      </div>

      <div class="dtc-shrine-scroll">
        <!-- 分幕 A：情绪心声 / 主角档案 -->
        <div v-if="activeDeck === 'emotion'" id="dtc-deck-emotion-panel" class="dtc-deck">
          <template v-if="!activeEntry.isUser">
            <!-- ④ Galgame 逐句心动心声剧场（优先置顶，打开即见沉浸心语） -->
            <HeartbeatWhisper
              v-if="npcThoughtText || npcDesireText"
              :actor-name="activeActor.name"
              :thought="npcThoughtText"
              :desire="npcDesireText"
              :pulse-level="heartbeatPulse"
            />

            <div class="dtc-beam-box">
              <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
              <EmotionRadar
                v-if="emotionRadarAxes.length"
                :axes="emotionRadarAxes"
                :selected-index="displayEmotionIdx"
                @hover="onEmotionRadarHover"
                @select="selectedEmotionIdx = $event; hoveredEmotionIdx = -1"
              />
              <div v-if="activeEmotionAxis && activeEmotionStage" class="dtc-stage-inline">
                <span class="dtc-sp-roman">{{ activeEmotionStage.roman }}</span>
                <div class="dtc-sp-main">
                  <div class="dtc-sp-top">
                    <strong>{{ activeEmotionAxis.label }} · {{ activeEmotionStage.title }}</strong>
                    <span class="dtc-sp-num">{{ activeEmotionAxis.val }} / 100</span>
                  </div>
                  <p class="dtc-sp-flavor">{{ activeEmotionStage.flavor }}</p>
                </div>
              </div>
            </div>
          </template>

          <template v-else>
            <!-- 主角专属：此间行者·命途总览殿堂 -->
            <div id="dtc-user-dossier" class="dtc-user-dossier">
              <!-- A. 综合修为星枢匣（总分/均分 + 双绝擅长 + 待精进项） -->
              <div v-if="userOverallRank" class="dtc-beam-box dtc-ud-crest">
                <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
                <div class="dtc-ud-crest-top">
                  <span class="dtc-ud-roman">{{ userOverallRank.roman }}</span>
                  <div class="dtc-ud-cmeta">
                    <strong>行者星枢 · {{ userOverallRank.title }}</strong>
                    <span>{{ activeActor.attrs.length }} 项修为总计 {{ userOverallRank.total }} · 均分 {{ userOverallRank.avg }}</span>
                  </div>
                  <button type="button" class="dtc-ud-link" @click="activeDeck = 'attrs'">
                    <span>星盘</span>
                    <DtcIcon name="chevron-right" :size="11" />
                  </button>
                </div>

                <div v-if="userPeakAttrs.length" class="dtc-ud-peaks">
                  <button
                    v-for="pk in userPeakAttrs"
                    :key="pk.name"
                    type="button"
                    class="dtc-ud-peak"
                    @click="jumpToAttr(pk.name)"
                  >
                    <DtcIcon name="crown" :size="11" />
                    <span>擅长 · {{ pk.name }}</span>
                    <strong>{{ pk.value }}</strong>
                  </button>
                  <button
                    v-if="userWeakestAttr"
                    type="button"
                    class="dtc-ud-peak weak"
                    @click="jumpToAttr(userWeakestAttr.name)"
                  >
                    <DtcIcon name="star" :size="11" />
                    <span>精进 · {{ userWeakestAttr.name }}</span>
                    <strong>{{ userWeakestAttr.value }}</strong>
                  </button>
                </div>
              </div>

              <!-- B. 主角此刻活跃状态直显卡（增益/减益零埋藏） -->
              <section v-if="activeActor.status.length" class="dtc-ud-status-box" aria-label="主角活跃状态">
                <div class="dtc-ud-sec-head">
                  <span><DtcIcon name="status" :size="11" /> 生效中的状态</span>
                  <button type="button" class="dtc-ud-more" @click="activeDeck = 'body'">全部详情</button>
                </div>
                <div class="dtc-ud-status-list">
                  <button
                    v-for="st in activeActor.status"
                    :key="st.name"
                    type="button"
                    class="dtc-ud-st-card"
                    :class="heroStatusTone(st.effect)"
                    @click="jumpToStatus(st.name)"
                  >
                    <div class="dtc-ud-st-top">
                      <strong>{{ st.name }}</strong>
                      <em v-if="st.duration">{{ st.duration }}</em>
                    </div>
                    <p v-if="st.effect">{{ st.effect }}</p>
                    <span v-if="st.source">来源：{{ st.source }}</span>
                  </button>
                </div>
              </section>

              <!-- C. 天时地候 · 此间全卷（完整展示全部世界信息，包含未截断长天气文案与扩展字段） -->
              <section v-if="snapshot.world.length" id="dtc-user-world-scroll" class="dtc-ud-world" aria-label="当前天时地候全卷">
                <div class="dtc-ud-sec-head">
                  <span><DtcIcon name="globe" :size="11" /> 天时地候 · 此间全卷</span>
                  <em>在场 {{ snapshot.present.length }} 人</em>
                </div>
                <div class="dtc-ud-world-grid">
                  <div
                    v-for="w in snapshot.world"
                    :key="w.label"
                    class="dtc-ud-wcell"
                    :class="{ wide: w.value.length > 12 || w.label === '天气' }"
                  >
                    <span>{{ w.label }}</span>
                    <strong>{{ w.value }}</strong>
                  </div>
                </div>
              </section>

              <!-- D. 此刻身姿 · 体态双签（直接切看主角姿态动作 / 身体状态） -->
              <section v-if="userPoseField || userBodyField" class="dtc-ud-body-card" aria-label="主角当前姿态与体态">
                <div class="dtc-ud-btabs" role="tablist">
                  <button
                    v-if="userPoseField"
                    type="button"
                    role="tab"
                    class="dtc-ud-btab"
                    :class="{ on: userBodyTab === 'pose' }"
                    @click="userBodyTab = 'pose'"
                  >
                    <DtcIcon name="feather" :size="11" />
                    <span>此刻姿态</span>
                  </button>
                  <button
                    v-if="userBodyField"
                    type="button"
                    role="tab"
                    class="dtc-ud-btab"
                    :class="{ on: userBodyTab === 'body' }"
                    @click="userBodyTab = 'body'"
                  >
                    <DtcIcon name="body" :size="11" />
                    <span>身体状态</span>
                  </button>
                </div>
                <p class="dtc-ud-btext">
                  {{ userBodyTab === 'body' && userBodyField ? userBodyField.value : (userPoseField?.value || userBodyField?.value) }}
                </p>
              </section>

              <HeartbeatWhisper
                v-if="npcThoughtText || npcDesireText"
                :actor-name="activeActor.name"
                :thought="npcThoughtText"
                :desire="npcDesireText"
                :pulse-level="45"
              />

              <!-- E. 主角扩展隐藏变量提示（若有） -->
              <section v-if="activeActor.extra.length" class="dtc-ud-extra-box">
                <div class="dtc-ud-sec-head">
                  <span><DtcIcon name="seal" :size="11" /> 隐藏扩展变量</span>
                  <em>{{ activeActor.extra.length }} 项</em>
                </div>
                <div v-for="ex in activeActor.extra" :key="ex.label" class="dtc-ud-ex-row">
                  <span>{{ ex.label }}</span>
                  <strong>{{ ex.value }}</strong>
                </div>
              </section>
            </div>
          </template>
        </div>

        <!-- 分幕 B：十维属性（星象星盘 + 固有特技高光 + 罗马星阶 5 格晶石铭牌矩阵） -->
        <div v-else-if="activeDeck === 'attrs'" id="dtc-deck-attrs-panel" class="dtc-deck">
          <div v-if="!activeActor.attrs.length" class="dtc-deck-empty">暂无属性数据</div>
          <template v-else>
            <div v-if="attrRadarGroups.length > 1" class="dtc-radar-switch" role="tablist" aria-label="属性星盘切换">
              <button
                v-for="(grp, gi) in attrRadarGroups"
                :key="grp.id"
                type="button"
                role="tab"
                class="dtc-rs-btn"
                :class="{ on: attrRadarPage === gi }"
                :aria-selected="attrRadarPage === gi"
                @click="attrRadarPage = gi"
              >
                <DtcIcon :name="gi === 0 ? 'star' : 'blush'" :size="12" />
                <span>{{ grp.label }}</span>
              </button>
            </div>

            <div class="dtc-beam-box">
              <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
              <EmotionRadar
                v-if="currentAttrAxes.length"
                :axes="currentAttrAxes"
                :selected-index="displayAttrIdx"
                @hover="onAttrRadarHover"
                @select="selectedAttrIdx = $event; hoveredAttrIdx = -1"
              />
              <div v-if="activeAttrAxis && activeAttrStage" class="dtc-stage-inline">
                <span class="dtc-sp-roman">{{ activeAttrStage.roman }}</span>
                <div class="dtc-sp-main">
                  <div class="dtc-sp-top">
                    <strong>{{ activeAttrAxis.label }} · {{ activeAttrStage.title }}</strong>
                    <span class="dtc-sp-num">{{ activeAttrAxis.val }} / 300</span>
                  </div>
                  <p class="dtc-sp-flavor">{{ activeAttrStage.flavor }}</p>
                </div>
              </div>
            </div>

            <!-- 固有特技星纹陈列（非标准十维的专属能力单独鎏金高光） -->
            <div v-if="specialAttrItems.length" id="dtc-special-attrs" class="dtc-special-band">
              <div class="dtc-sb-eyebrow">
                <DtcIcon name="crown" :size="11" />
                <span>固有特技 · 专属天赋</span>
              </div>
              <div class="dtc-special-list" @mouseleave="clearAttrHover">
                <button
                  v-for="sp in specialAttrItems"
                  :key="sp.name"
                  type="button"
                  class="dtc-special-card"
                  :class="{ on: activeAttrAxis?.label === sp.name }"
                  @mouseenter="hoverAttrByName(sp.name)"
                  @click="focusAttrByName(sp.name)"
                >
                  <span class="dtc-spc-rank">{{ sp.stage.roman }}</span>
                  <div class="dtc-spc-body">
                    <div class="dtc-spc-row">
                      <strong>{{ sp.name }}</strong>
                      <em>{{ sp.value }}</em>
                    </div>
                    <div class="dtc-pip-row" aria-hidden="true">
                      <span v-for="n in 5" :key="n" class="dtc-pip gold" :class="{ lit: sp.litPips >= n }"></span>
                    </div>
                  </div>
                </button>
              </div>
            </div>

            <!-- 标准十维星阶晶石铭牌矩阵（滑览即显 · 点击锁定） -->
            <div id="dtc-stat-plaques" class="dtc-all-attrs-grid" @mouseleave="clearAttrHover">
              <button
                v-for="st in standardAttrItems"
                :key="st.name"
                type="button"
                class="dtc-stat-plaque"
                :class="['tier-' + st.stage.tier, { on: activeAttrAxis?.label === st.name }]"
                :title="st.name + ' · ' + st.stage.title + '（' + st.value + ' / 300）'"
                @mouseenter="hoverAttrByName(st.name)"
                @click="focusAttrByName(st.name)"
              >
                <div class="dtc-sq-head">
                  <span class="dtc-sq-rank">{{ st.stage.roman }}</span>
                  <span class="dtc-sq-name">{{ st.name }}</span>
                  <strong class="dtc-sq-val">{{ st.value }}</strong>
                </div>
                <div class="dtc-sq-foot">
                  <div class="dtc-pip-row" aria-hidden="true">
                    <span
                      v-for="n in 5"
                      :key="n"
                      class="dtc-pip"
                      :class="{ lit: st.litPips >= n }"
                      :style="st.litPips >= n ? { background: attrGemGrad(st.name) } : undefined"
                    ></span>
                  </div>
                  <span class="dtc-sq-stage">{{ st.stage.title }}</span>
                </div>
              </button>
            </div>
          </template>
        </div>

        <!-- 分幕 C：状态与身姿 -->
        <MindConstellation
          v-else-if="activeDeck === 'body'"
          :actor="activeActor"
          :is-user="activeEntry.isUser"
          :focus-status-name="focusedStatusName"
          default-node="pose"
        />

        <!-- 分幕 D：衣橱图鉴 -->
        <WardrobeSlots v-else-if="activeDeck === 'wardrobe'" :actor="activeActor" />

        <!-- 分幕 E：随身行囊 -->
        <VaultInventory v-else-if="activeDeck === 'bag'" :actor="activeActor" mode="bag" />

        <!-- 分幕 F：技艺密录 -->
        <VaultInventory v-else :actor="activeActor" mode="skills" />
      </div>
    </section>
  </aside>

  <!-- ⑥ 越界免裁切暗金悬浮速览浮卡（卡司头像悬停偷看 / 活跃状态悬停详卡） -->
  <Transition name="dtc-peek">
    <aside
      v-if="hoverPeek"
      id="dtc-hover-peek"
      class="dtc-root dtc-hover-peek"
      :style="hoverPeekStyle"
      role="tooltip"
      aria-hidden="true"
    >
      <!-- 角色悬停速览 -->
      <template v-if="hoverPeek.kind === 'actor'">
        <div class="dtc-pk-head">
          <span class="dtc-pk-ava">
            <img v-if="hoverPeek.actor.avatar" :src="hoverPeek.actor.avatar" :alt="hoverPeek.actor.name" />
            <em v-else>{{ (hoverPeek.actor.name || '此').slice(0, 1) }}</em>
          </span>
          <div class="dtc-pk-hmeta">
            <div class="dtc-pk-row">
              <strong>{{ hoverPeek.actor.name }}</strong>
              <span class="dtc-pk-role">{{ hoverPeek.isUser ? '主角' : hoverPeek.actor.present ? '在场' : '离场' }}</span>
            </div>
            <span v-if="hoverPeek.primaryTitle" class="dtc-pk-title">{{ hoverPeek.primaryTitle }}</span>
          </div>
        </div>

        <div v-if="hoverPeek.crystals.length" class="dtc-pk-crystals">
          <span v-for="c in hoverPeek.crystals" :key="c.full" class="dtc-pk-gem" :class="'tone-' + c.tone">{{ c.core }}</span>
        </div>

        <div v-if="hoverPeek.highlights.length" class="dtc-pk-stats">
          <div v-for="h in hoverPeek.highlights" :key="h.label" class="dtc-pk-stat">
            <span>{{ h.label }}</span>
            <strong>{{ h.value }}</strong>
          </div>
        </div>

        <p v-if="hoverPeek.quote" class="dtc-pk-quote">「{{ hoverPeek.quote }}」</p>
        <div class="dtc-pk-foot">点击头像切换至该角色殿堂</div>
      </template>

      <!-- 状态符文悬停详卡 -->
      <template v-else>
        <div class="dtc-pk-st-head" :class="heroStatusTone(hoverPeek.status.effect)">
          <DtcIcon name="status" :size="13" />
          <strong>{{ hoverPeek.status.name }}</strong>
          <em v-if="hoverPeek.status.duration">{{ hoverPeek.status.duration }}</em>
        </div>
        <p class="dtc-pk-st-body">{{ hoverPeek.status.effect || '当前处于该特殊状态影响之中。' }}</p>
        <div v-if="hoverPeek.status.source" class="dtc-pk-st-src">来源：{{ hoverPeek.status.source }}</div>
        <div class="dtc-pk-foot">点击符文跳转至「状态」页签</div>
      </template>
    </aside>
  </Transition>

  <!-- 居中典藏全览大模态框（与左侧栏同级挂载，规避 backdrop-filter 固定定位包含块限制） -->
  <CharacterArchiveModal
    v-if="archiveOpen"
    :actor="activeActor"
    :is-user="activeEntry.isUser"
    :portrait-url="displayedPortraitUrl"
    :initial-tab="archiveInitialTab"
    :initial-edit-mode="archiveEditMode"
    @close="archiveOpen = false"
    @changed="$emit('changed')"
    @open-lightbox="openGalleryStage"
  />

  <!-- ⑤ 全屏星穹暗金立绘鉴赏剧场（与左侧栏同级挂载，确保全视口覆盖） -->
  <PortraitGalleryStage
    v-if="galleryStageUrl"
    :actor="activeActor"
    :is-user="activeEntry.isUser"
    :initial-url="galleryStageUrl"
    :gallery-key="targetGalleryKey"
    :gallery-total="galleryTotal"
    @close="galleryStageUrl = ''"
  />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import EmotionRadar, { type RadarAxis } from './EmotionRadar.vue';
import MindConstellation from './MindConstellation.vue';
import WardrobeSlots from './WardrobeSlots.vue';
import VaultInventory from './VaultInventory.vue';
import HeartbeatWhisper from './HeartbeatWhisper.vue';

const CharacterArchiveModal = defineAsyncComponent(
  () => import(/* webpackChunkName: "archive-modal" */ './CharacterArchiveModal.vue'),
);
const PortraitGalleryStage = defineAsyncComponent(
  () => import(/* webpackChunkName: "portrait-gallery" */ './PortraitGalleryStage.vue'),
);
import {
  getLocalGalleryCount,
  getLocalGalleryPage,
  type LocalGalleryState,
  type SnapActor,
  type SnapStatus,
  type WorldSnapshot,
} from '../lib/v1-bridge';
import { actorKey } from '../lib/theater-state';
import {
  attrGemGrad,
  evaluateAxisStage,
  parseIdentityTitles,
  parseMoodCrystals,
  splitHeartbeatBeats,
  type MoodCrystal,
} from '../lib/dossier-actions';

type DeckId = 'emotion' | 'attrs' | 'body' | 'wardrobe' | 'bag' | 'skills';
type ArchiveTab = 'overview' | 'wardrobe' | 'vault' | 'gallery';

type ArcaneRingItem = {
  key: string;
  label: string;
  display: number;
  pct: number;
  color: string;
  glow: string;
  active: boolean;
  kind: 'metric' | 'attr';
};

const RING_CIRC = +(2 * Math.PI * 19).toFixed(2);

const METRIC_RING_PALETTE: Record<string, { color: string; glow: string }> = {
  heart:  { color: '#f486a5', glow: 'rgba(244, 134, 165, 0.45)' },
  lust:   { color: '#e45c84', glow: 'rgba(228, 92, 132, 0.48)' },
  excite: { color: '#f0b872', glow: 'rgba(240, 184, 114, 0.45)' },
  sense:  { color: '#b992f2', glow: 'rgba(185, 146, 242, 0.45)' },
  shame:  { color: '#f595a3', glow: 'rgba(245, 149, 163, 0.48)' },
};

const ATTR_RING_PALETTE: Record<string, { color: string; glow: string }> = {
  实力: { color: '#ea8598', glow: 'rgba(234, 133, 152, 0.42)' },
  魅力: { color: '#f48eb8', glow: 'rgba(244, 142, 184, 0.42)' },
  智慧: { color: '#8ebce2', glow: 'rgba(142, 188, 226, 0.42)' },
  专注: { color: '#b992f2', glow: 'rgba(185, 146, 242, 0.42)' },
  学识: { color: '#7cc8db', glow: 'rgba(124, 200, 219, 0.42)' },
};

const props = defineProps<{
  snapshot: WorldSnapshot;
  selectedKey: string;
  localGallery: LocalGalleryState;
  pinned?: boolean;
  narrowOpen?: boolean;
}>();

const emit = defineEmits<{
  (e: 'select-actor', key: string): void;
  (e: 'regrant-gallery'): void;
  (e: 'toggle-pin'): void;
  (e: 'changed'): void;
}>();

const activeDeck = ref<DeckId>('emotion');
const attrRadarPage = ref(0);
const selectedEmotionIdx = ref(0);
const hoveredEmotionIdx = ref(-1);
const selectedAttrIdx = ref(0);
const hoveredAttrIdx = ref(-1);
const identityExpanded = ref(false);
const identityHovered = ref(false);
const activeMoodIdx = ref(0);
const focusedStatusName = ref('');
const userBodyTab = ref<'pose' | 'body'>('pose');

// 3D 光锥立绘视差倾角与全息高光坐标
const portraitTilting = ref(false);
const tiltX = ref(0);
const tiltY = ref(0);
const holoX = ref(50);
const holoY = ref(35);
let lastPortraitWheelAt = 0;

// 越界免裁切悬浮速览浮卡（卡司头像偷看 / 活跃状态详卡）
type HoverPeekState =
  | {
      kind: 'actor';
      actor: SnapActor;
      isUser: boolean;
      primaryTitle: string;
      crystals: MoodCrystal[];
      highlights: Array<{ label: string; value: string }>;
      quote: string;
      x: number;
      y: number;
    }
  | {
      kind: 'status';
      status: SnapStatus;
      x: number;
      y: number;
    };

const hoverPeek = ref<HoverPeekState | null>(null);
let peekTimer: ReturnType<typeof setTimeout> | null = null;

const archiveOpen = ref(false);
const archiveInitialTab = ref<ArchiveTab>('overview');
const archiveEditMode = ref(false);

const brokenUrl = ref('');
const galleryStageUrl = ref('');
const galleryIdx = ref(0);
const galleryOverrideUrl = ref('');

const presentNpcs = computed(() => props.snapshot.present);
const absentNpcs = computed(() => props.snapshot.absent);

const activeEntry = computed<{ key: string; isUser: boolean; actor: SnapActor }>(() => {
  if (props.selectedKey === '__user__') return { key: '__user__', isUser: true, actor: props.snapshot.user };
  const hit = [...props.snapshot.present, ...props.snapshot.absent].find(
    n => actorKey(n.name, false) === props.selectedKey,
  );
  if (hit) return { key: actorKey(hit.name, false), isUser: false, actor: hit };
  if (props.snapshot.present.length) {
    const first = props.snapshot.present[0];
    return { key: actorKey(first.name, false), isUser: false, actor: first };
  }
  return { key: '__user__', isUser: true, actor: props.snapshot.user };
});

const activeActor = computed<SnapActor>(() => activeEntry.value.actor);
const isAbsentSelected = computed(() => absentNpcs.value.some(n => actorKey(n.name, false) === activeEntry.value.key));
const targetGalleryKey = computed(() => (activeEntry.value.isUser ? 'user' : `npc:${activeActor.value.name}`));

const galleryTotal = computed(() => {
  void props.localGallery.thumbCachedCount;
  try {
    return getLocalGalleryCount(targetGalleryKey.value);
  } catch {
    return 0;
  }
});

const displayedPortraitUrl = computed(() => (galleryOverrideUrl.value || activeActor.value.avatar || '').trim());
const hasAvatar = computed(() => {
  const u = displayedPortraitUrl.value;
  return !!u && u !== brokenUrl.value;
});
const needsGalleryRegrant = computed(() => !!props.localGallery.needsPermission);
const monogram = computed(() => (activeActor.value.name || '此').trim().slice(0, 1));

const heroSubBadge = computed(() => {
  const bday = activeActor.value.headline.find(h => h.label === '生日' && h.value && h.value !== '未知')?.value;
  if (bday) return bday;
  const loc = activeActor.value.headline.find(h => h.label === '位置' && h.value)?.value;
  return loc ? loc.slice(0, 8) : '';
});

const heroIdentityLine = computed(() => {
  const id = activeActor.value.headline.find(h => h.label === '身份')?.value;
  if (id) return id;
  return activeActor.value.headline.find(h => h.label === '位置')?.value || '';
});

const parsedIdentity = computed(() => parseIdentityTitles(heroIdentityLine.value));

const moodCrystals = computed(() => parseMoodCrystals(activeActor.value.moodTags).slice(0, 3));
const activeMoodCrystal = computed(() => moodCrystals.value[activeMoodIdx.value] || moodCrystals.value[0] || null);

const userTopAttrs = computed(() => activeActor.value.attrs.slice(0, 5));

const arcaneRings = computed<ArcaneRingItem[]>(() => {
  if (!activeEntry.value.isUser) {
    return activeActor.value.metrics.slice(0, 5).map((m, idx) => {
      const pal = METRIC_RING_PALETTE[m.cls] || METRIC_RING_PALETTE.heart;
      return {
        key: m.key,
        label: m.label,
        display: m.value,
        pct: Math.max(0, Math.min(100, m.value)),
        color: pal.color,
        glow: pal.glow,
        active: activeDeck.value === 'emotion' && selectedEmotionIdx.value === idx,
        kind: 'metric',
      };
    });
  }
  return userTopAttrs.value.map(a => {
    const pal = ATTR_RING_PALETTE[a.name] || { color: '#e6b88e', glow: 'rgba(230, 184, 142, 0.40)' };
    return {
      key: a.name,
      label: a.name,
      display: a.value,
      pct: Math.max(0, Math.min(100, a.pct)),
      color: pal.color,
      glow: pal.glow,
      active: activeDeck.value === 'attrs' && activeAttrAxis.value?.label === a.name,
      kind: 'attr',
    };
  });
});

const heartbeatPulse = computed(() => {
  const heart = activeActor.value.metrics.find(m => m.cls === 'heart' || m.label.includes('心动'))?.value ?? 45;
  const excite = activeActor.value.metrics.find(m => m.cls === 'excite' || m.label.includes('兴奋'))?.value ?? 35;
  const shame = activeActor.value.metrics.find(m => m.cls === 'shame' || m.label.includes('羞耻'))?.value ?? 30;
  return Math.round(Math.max(heart, excite, shame * 0.85));
});

const deckItems = computed<Array<{ id: DeckId; icon: DtcIconName; label: string; title: string; badge: string | number }>>(() => {
  const a = activeActor.value;
  return [
    {
      id: 'emotion',
      icon: activeEntry.value.isUser ? 'scroll' : 'heart',
      label: activeEntry.value.isUser ? '档案' : '心声',
      title: activeEntry.value.isUser ? '此间行者 · 命途档案' : '情绪心声 · 五维星盘',
      badge: activeEntry.value.isUser ? props.snapshot.world.length : a.metrics.length,
    },
    { id: 'attrs', icon: 'star', label: '属性', title: '十维属性 · 星阶铭刻', badge: a.attrs.length },
    {
      id: 'body',
      icon: 'status',
      label: '状态',
      title: '活跃状态 · 身姿体态',
      badge: a.status.length ? `${a.status.length}态` : a.fields.length,
    },
    { id: 'wardrobe', icon: 'top', label: '衣橱', title: '衣橱图鉴 · 织物赏析', badge: a.clothing.length },
    { id: 'bag', icon: 'bag', label: '行囊', title: '随身行囊 · 珍宝鉴赏', badge: a.items.length },
    { id: 'skills', icon: 'skills', label: '技艺', title: '技艺密录 · 秘境刻痕', badge: a.skills.length + a.extra.length },
  ];
});

const currentDeckTitle = computed(() => deckItems.value.find(d => d.id === activeDeck.value)?.title || '角色档案');

const emotionRadarAxes = computed<RadarAxis[]>(() =>
  activeActor.value.metrics.map(m => ({ label: m.label, val: m.value, pct: Math.min(100, Math.max(0, m.value)) })),
);
const displayEmotionIdx = computed(() =>
  hoveredEmotionIdx.value >= 0 && hoveredEmotionIdx.value < emotionRadarAxes.value.length
    ? hoveredEmotionIdx.value
    : selectedEmotionIdx.value,
);
const activeEmotionAxis = computed(() => emotionRadarAxes.value[displayEmotionIdx.value] || emotionRadarAxes.value[0] || null);
const activeEmotionStage = computed(() =>
  activeEmotionAxis.value ? evaluateAxisStage(activeEmotionAxis.value.label, activeEmotionAxis.value.pct, 'metric') : null,
);

// 动态神龛情绪辉光（随当前主角或 NPC 主导情绪轻柔变幻外缘微光）
const shrineAuraTone = computed<'gold' | 'crimson' | 'amethyst' | 'rose'>(() => {
  if (activeEntry.value.isUser) return 'gold';
  const map = Object.fromEntries(activeActor.value.metrics.map(m => [m.cls, m.value]));
  if ((map.shame ?? 0) >= 75) return 'crimson';
  if ((map.lust ?? 0) >= 75 || (map.sense ?? 0) >= 75) return 'amethyst';
  if ((map.heart ?? 0) >= 70) return 'rose';
  return 'gold';
});

const portraitTiltStyle = computed(() => ({
  '--tilt-x': `${tiltX.value.toFixed(2)}deg`,
  '--tilt-y': `${tiltY.value.toFixed(2)}deg`,
  '--holo-x': `${holoX.value}%`,
  '--holo-y': `${holoY.value}%`,
}));

const hoverPeekStyle = computed(() => {
  if (!hoverPeek.value) return {};
  return {
    left: `${hoverPeek.value.x}px`,
    top: `${hoverPeek.value.y}px`,
  };
});

const npcThoughtText = computed(() => activeActor.value.fields.find(f => f.label === '内心想法')?.value || '');
const npcDesireText = computed(() => {
  const v = activeActor.value.fields.find(f => f.label === '本能渴望' || f.label === '当前本能渴望')?.value || '';
  return v && v !== '无' ? v : '';
});

const CORE_ATTR_SET = new Set(['实力', '魅力', '智慧', '专注', '学识']);
const LIFE_ATTR_SET = new Set(['交流', '文艺', '经营', '手工', '家务']);

const enrichedAttrs = computed(() =>
  activeActor.value.attrs.map(a => {
    const pct = Math.min(100, Math.max(0, a.pct));
    const stage = evaluateAxisStage(a.name, pct, 'attr');
    const litPips = Math.max(1, Math.min(5, Math.ceil(pct / 20)));
    const isSpecial = !CORE_ATTR_SET.has(a.name) && !LIFE_ATTR_SET.has(a.name);
    return { ...a, pct, stage, litPips, isSpecial };
  }),
);
const standardAttrItems = computed(() => enrichedAttrs.value.filter(x => !x.isSpecial));
const specialAttrItems = computed(() => enrichedAttrs.value.filter(x => x.isSpecial));

const userOverallRank = computed(() => {
  const list = activeActor.value.attrs;
  if (!list.length) return null;
  const total = list.reduce((acc, a) => acc + a.value, 0);
  const avg = Math.round(total / list.length);
  const avgPct = Math.round(list.reduce((acc, a) => acc + Math.min(100, Math.max(0, a.pct)), 0) / list.length);
  const stage = evaluateAxisStage('综合', avgPct, 'attr');
  return { total, avg, roman: stage.roman, title: stage.title };
});

const userPeakAttrs = computed(() =>
  [...activeActor.value.attrs].sort((a, b) => b.value - a.value).slice(0, 2),
);

const userWeakestAttr = computed(() => {
  if (activeActor.value.attrs.length < 3) return null;
  const sorted = [...activeActor.value.attrs].sort((a, b) => a.value - b.value);
  return sorted[0] || null;
});

const userLocationFull = computed(() => {
  const selfLoc = activeActor.value.headline.find(h => h.label === '位置' && h.value && h.value !== '未知地点')?.value;
  const region = props.snapshot.world.find(w => w.label === '所处区域')?.value || '';
  const place = props.snapshot.world.find(w => w.label === '具体位置')?.value || '';
  if (selfLoc && region && !selfLoc.includes(region)) return `${region} · ${selfLoc}`;
  if (selfLoc) return selfLoc;
  return [region, place].filter(Boolean).join(' · ') || '此间天地';
});

const userPoseField = computed(() => activeActor.value.fields.find(f => f.label === '姿态动作' && f.value.trim()) || null);
const userBodyField = computed(() => activeActor.value.fields.find(f => f.label === '身体状态' && f.value.trim()) || null);

function heroStatusTone(effect: string): string {
  const s = (effect || '').toLowerCase();
  if (/负面|debuff|虚弱|痛|损|羞|乱|寒|毒|疲|倦|失/.test(s)) return 'warn';
  if (/增益|buff|愉|喜|护|暖|明|盛|愈|福/.test(s)) return 'good';
  return 'lav';
}

function jumpToStatus(name: string) {
  focusedStatusName.value = name;
  activeDeck.value = 'body';
}

const attrRadarGroups = computed<Array<{ id: string; label: string; axes: RadarAxis[] }>>(() => {
  const attrs = activeActor.value.attrs;
  if (!attrs.length) return [];
  if (attrs.length <= 6) {
    return [{ id: 'all', label: '属性星盘', axes: attrs.map(x => ({ label: x.name, val: x.value, pct: Math.min(100, Math.max(0, x.pct)) })) }];
  }
  const core = attrs.filter(x => CORE_ATTR_SET.has(x.name));
  const life = attrs.filter(x => LIFE_ATTR_SET.has(x.name));
  const special = attrs.filter(x => !CORE_ATTR_SET.has(x.name) && !LIFE_ATTR_SET.has(x.name));
  const groups: Array<{ id: string; label: string; axes: RadarAxis[] }> = [];
  if (core.length) groups.push({ id: 'core', label: '核心五维', axes: core.map(x => ({ label: x.name, val: x.value, pct: Math.min(100, Math.max(0, x.pct)) })) });
  if (life.length || special.length) {
    groups.push({
      id: 'life',
      label: special.length ? '生活与特技' : '生活五维',
      axes: [...life, ...special].map(x => ({ label: x.name, val: x.value, pct: Math.min(100, Math.max(0, x.pct)) })),
    });
  }
  return groups;
});

const currentAttrAxes = computed<RadarAxis[]>(() => {
  const g = attrRadarGroups.value[attrRadarPage.value] || attrRadarGroups.value[0];
  return g ? g.axes : [];
});
const displayAttrIdx = computed(() =>
  hoveredAttrIdx.value >= 0 && hoveredAttrIdx.value < currentAttrAxes.value.length
    ? hoveredAttrIdx.value
    : selectedAttrIdx.value,
);
const activeAttrAxis = computed(() => currentAttrAxes.value[displayAttrIdx.value] || currentAttrAxes.value[0] || null);
const activeAttrStage = computed(() =>
  activeAttrAxis.value ? evaluateAxisStage(activeAttrAxis.value.label, activeAttrAxis.value.pct, 'attr') : null,
);

function pickPeakIndex(list: RadarAxis[]): number {
  let best = 0;
  let bestPct = -1;
  list.forEach((a, i) => {
    if (a.pct > bestPct) {
      bestPct = a.pct;
      best = i;
    }
  });
  return best;
}

watch(
  () => activeEntry.value.key,
  () => {
    brokenUrl.value = '';
    galleryIdx.value = 0;
    galleryOverrideUrl.value = '';
    attrRadarPage.value = 0;
    identityExpanded.value = false;
    identityHovered.value = false;
    activeMoodIdx.value = 0;
    hoveredEmotionIdx.value = -1;
    hoveredAttrIdx.value = -1;
    hideHoverPeek();
    focusedStatusName.value = '';
    userBodyTab.value = userPoseField.value ? 'pose' : 'body';
    selectedEmotionIdx.value = pickPeakIndex(emotionRadarAxes.value);
    selectedAttrIdx.value = pickPeakIndex(currentAttrAxes.value);
    if (!activeEntry.value.isUser && activeDeck.value === 'attrs' && !activeActor.value.attrs.length) activeDeck.value = 'emotion';
  },
  { immediate: true },
);

watch(
  () => [attrRadarPage.value, currentAttrAxes.value.length],
  () => {
    if (selectedAttrIdx.value >= currentAttrAxes.value.length) selectedAttrIdx.value = pickPeakIndex(currentAttrAxes.value);
  },
);

watch(() => activeActor.value.avatar, () => { brokenUrl.value = ''; });
watch(() => moodCrystals.value.length, len => {
  if (activeMoodIdx.value >= len) activeMoodIdx.value = 0;
});

function ringDashOffset(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return +(RING_CIRC * (1 - clamped / 100)).toFixed(2);
}

function onClickRing(ring: ArcaneRingItem, idx: number) {
  hoveredEmotionIdx.value = -1;
  hoveredAttrIdx.value = -1;
  if (ring.kind === 'metric') {
    selectedEmotionIdx.value = idx;
    activeDeck.value = 'emotion';
  } else {
    jumpToAttr(ring.label);
  }
}

function onHoverRing(ring: ArcaneRingItem, idx: number) {
  if (ring.kind === 'metric') {
    hoveredEmotionIdx.value = idx;
  } else {
    hoverAttrByName(ring.label);
  }
}

function clearAxisHover() {
  hoveredEmotionIdx.value = -1;
  hoveredAttrIdx.value = -1;
}

function onEmotionRadarHover(idx: number) {
  hoveredEmotionIdx.value = idx;
}

function onAttrRadarHover(idx: number) {
  hoveredAttrIdx.value = idx;
}

function hoverAttrByName(name: string) {
  for (let gi = 0; gi < attrRadarGroups.value.length; gi++) {
    const idx = attrRadarGroups.value[gi].axes.findIndex(a => a.label === name);
    if (idx >= 0) {
      if (attrRadarPage.value !== gi) attrRadarPage.value = gi;
      hoveredAttrIdx.value = idx;
      return;
    }
  }
}

function clearAttrHover() {
  hoveredAttrIdx.value = -1;
}

function focusAttrByName(name: string) {
  hoveredAttrIdx.value = -1;
  for (let gi = 0; gi < attrRadarGroups.value.length; gi++) {
    const idx = attrRadarGroups.value[gi].axes.findIndex(a => a.label === name);
    if (idx >= 0) {
      attrRadarPage.value = gi;
      selectedAttrIdx.value = idx;
      return;
    }
  }
}
function jumpToAttr(name: string) { activeDeck.value = 'attrs'; focusAttrByName(name); }

function onPortraitMove(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement | null;
  if (!el) return;
  const r = el.getBoundingClientRect();
  const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
  const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
  portraitTilting.value = true;
  tiltY.value = (nx - 0.5) * 14;
  tiltX.value = (0.5 - ny) * 12;
  holoX.value = Math.round(nx * 100);
  holoY.value = Math.round(ny * 100);
}

function onPortraitLeave() {
  portraitTilting.value = false;
  tiltX.value = 0;
  tiltY.value = 0;
  holoX.value = 50;
  holoY.value = 35;
}

function onPortraitWheel(e: WheelEvent) {
  if (galleryTotal.value <= 1) return;
  if (Math.abs(e.deltaY) < 8) return;
  e.preventDefault();
  const now = Date.now();
  if (now - lastPortraitWheelAt < 220) return;
  lastPortraitWheelAt = now;
  const total = galleryTotal.value;
  const next = e.deltaY > 0 ? (galleryIdx.value + 1) % total : (galleryIdx.value - 1 + total) % total;
  const page = getLocalGalleryPage(targetGalleryKey.value, next, 1);
  const item = page.items[0];
  galleryIdx.value = next;
  if (item && (item.thumbUrl || item.fullRef)) {
    brokenUrl.value = '';
    galleryOverrideUrl.value = item.thumbUrl || item.fullRef;
  }
}

function computePeekAnchor(el: HTMLElement | null, estimatedH: number): { x: number; y: number } {
  const hostWin = (() => {
    try { return window.parent && window.parent !== window ? window.parent : window; } catch { return window; }
  })();
  const railEl = el?.closest('#dtc-shrine-shell') as HTMLElement | null;
  const railRect = railEl?.getBoundingClientRect();
  const r = el?.getBoundingClientRect();
  const rawX = (railRect ? railRect.right : (r ? r.right : 390)) + 12;
  const rawY = r ? r.top : 72;
  const maxX = Math.max(12, hostWin.innerWidth - 284);
  const maxY = Math.max(12, hostWin.innerHeight - estimatedH - 16);
  return {
    x: Math.round(Math.min(rawX, maxX)),
    y: Math.round(Math.max(12, Math.min(rawY, maxY))),
  };
}

function showActorPeek(actor: SnapActor, isUser: boolean, e: MouseEvent) {
  if (peekTimer) clearTimeout(peekTimer);
  const target = e.currentTarget as HTMLElement | null;
  peekTimer = setTimeout(() => {
    const pos = computePeekAnchor(target, 210);
    const idLine = actor.headline.find(h => h.label === '身份')?.value || actor.headline.find(h => h.label === '位置')?.value || '';
    const primaryTitle = parseIdentityTitles(idLine).primary || (isUser ? '此间行者' : '');
    const crystals = parseMoodCrystals(actor.moodTags).slice(0, 3);
    const highlights: Array<{ label: string; value: string }> = isUser
      ? [
          ...(actor.currencies.length ? [{ label: actor.currencies[0].label, value: actor.currencies[0].value }] : []),
          ...[...actor.attrs].sort((a, b) => b.value - a.value).slice(0, 2).map(a => ({ label: a.name, value: String(a.value) })),
        ].slice(0, 3)
      : [...actor.metrics].sort((a, b) => b.value - a.value).slice(0, 3).map(m => ({ label: m.label, value: String(m.value) }));
    const rawThought = actor.fields.find(f => f.label === '内心想法')?.value || actor.fields.find(f => f.label === '姿态动作')?.value || '';
    const firstBeat = rawThought ? (splitHeartbeatBeats(rawThought)[0] || rawThought) : '';
    const quote = firstBeat.length > 44 ? `${firstBeat.slice(0, 42)}…` : firstBeat;
    hoverPeek.value = { kind: 'actor', actor, isUser, primaryTitle, crystals, highlights, quote, x: pos.x, y: pos.y };
    peekTimer = null;
  }, 110);
}

function showStatusPeek(status: SnapStatus, e: MouseEvent) {
  if (peekTimer) clearTimeout(peekTimer);
  const target = e.currentTarget as HTMLElement | null;
  peekTimer = setTimeout(() => {
    const pos = computePeekAnchor(target, 150);
    hoverPeek.value = { kind: 'status', status, x: pos.x, y: pos.y };
    peekTimer = null;
  }, 85);
}

function hideHoverPeek() {
  if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
  hoverPeek.value = null;
}

onBeforeUnmount(() => hideHoverPeek());

function deckToArchiveTab(d: DeckId): ArchiveTab {
  if (d === 'wardrobe') return 'wardrobe';
  if (d === 'bag' || d === 'skills') return 'vault';
  return 'overview';
}
function openArchive(initial: ArchiveTab, edit = false) {
  archiveInitialTab.value = initial;
  archiveEditMode.value = edit;
  archiveOpen.value = true;
}

function onSpotMove(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement | null;
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--sx', `${Math.round(e.clientX - r.left)}px`);
  el.style.setProperty('--sy', `${Math.round(e.clientY - r.top)}px`);
}

function cycleLocalPortrait() {
  const total = galleryTotal.value;
  if (total <= 1) return;
  const next = (galleryIdx.value + 1) % total;
  const page = getLocalGalleryPage(targetGalleryKey.value, next, 1);
  const item = page.items[0];
  galleryIdx.value = next;
  if (item && (item.thumbUrl || item.fullRef)) {
    brokenUrl.value = '';
    galleryOverrideUrl.value = item.thumbUrl || item.fullRef;
  }
}

function selectManual(key: string) { emit('select-actor', key); }
function onPickAbsent(e: Event) { const val = (e.target as HTMLSelectElement).value; if (val) emit('select-actor', val); }
function onImgError() { brokenUrl.value = displayedPortraitUrl.value; }

function openGalleryStage(url: string) {
  if (!url) return;
  galleryStageUrl.value = url;
}

defineExpose({
  setDeck: (deck: DeckId) => {
    activeDeck.value = deck;
  },
  openArchive,
});
</script>

<style scoped lang="scss">
.dtc-dossier {
  position: fixed;
  top: var(--dtc-st-top, 0px);
  left: 0;
  bottom: 0;
  width: var(--dtc-left-w, 382px);
  z-index: 2350;
  display: flex;
  flex-direction: column;
  background: var(--dtc-panel-bg);
  -webkit-backdrop-filter: blur(24px) saturate(1.18);
  backdrop-filter: blur(24px) saturate(1.18);
  border-right: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  overflow: clip;
}

.dtc-shine-rim {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 2px;
  pointer-events: none;
  background: var(--dtc-shine-grad);
  background-size: 300% 300%;
  animation: dtcShinePan 9s linear infinite;
  opacity: 0.78;
  z-index: 6;
}
@media (prefers-reduced-motion: reduce) { .dtc-shine-rim { animation: none; } }

/* 1. 卡司切换带 */
.dtc-cast-strip {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px 6px;
  border-bottom: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
}
.dtc-cast-list {
  display: flex;
  align-items: center;
  gap: 10px;
  overflow-x: auto;
  scrollbar-width: none;
  flex: 1;
  min-width: 0;
}
.dtc-cast-list::-webkit-scrollbar { display: none; }

.dtc-cast-ava {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 1px 2px;
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--dtc-muted);
  transition: color 160ms;
}
.dtc-cast-ava.on { color: var(--dtc-accent-ink); }

.dtc-ava-ring {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  padding: 2px;
  border: 1.5px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  display: grid;
  place-items: center;
  transition: border-color 180ms, box-shadow 180ms, transform 180ms;
}
.dtc-cast-ava.on .dtc-ava-ring {
  border-color: var(--dtc-accent);
  box-shadow: 0 0 0 3px var(--dtc-accent-soft);
  transform: translateY(-1px);
}
.dtc-ava-ring img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; object-position: center top; }
.dtc-ava-ring em { font-style: normal; font-family: var(--dtc-font-serif); font-size: 12px; font-weight: 700; color: var(--dtc-gold-hi); }
.dtc-ava-live {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dtc-mint);
  border: 1.5px solid var(--dtc-surface);
}
.dtc-ava-lbl { font-size: 10px; font-weight: 600; max-width: 44px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dtc-absent-sel {
  flex: none;
  height: 26px;
  max-width: 76px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-size: 10.5px;
  padding: 0 7px;
  cursor: pointer;
}

.dtc-cast-pin {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: border-color 150ms, color 150ms, background 150ms, transform 150ms;
}
.dtc-cast-pin:hover {
  border-color: var(--dtc-gold-hi);
  color: var(--dtc-gold-hi);
  transform: translateY(-1px);
}
.dtc-cast-pin.on {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}

/* 2. 光锥英雄殿堂 */
.dtc-hero-card {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 11px 12px 10px;
  border-bottom: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
}
.dtc-hero-top {
  display: flex;
  gap: 11px;
  align-items: stretch;
}

.dtc-lightcone-frame {
  position: relative;
  flex: none;
  width: 116px;
  height: 156px;
  clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
  background: var(--dtc-surface-2);
  overflow: hidden;
  box-shadow: 0 12px 26px rgba(0, 0, 0, 0.30);
  transform: perspective(620px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
  transition: transform 320ms var(--dtc-ease), box-shadow 260ms var(--dtc-ease);
  will-change: transform;
}
.dtc-lightcone-frame.tilting {
  transition: transform 60ms linear, box-shadow 220ms ease;
  box-shadow: 0 18px 34px rgba(0, 0, 0, 0.44), 0 0 22px rgba(244, 214, 184, 0.20);
}
@media (prefers-reduced-motion: reduce) {
  .dtc-lightcone-frame { transform: none !important; }
}
.dtc-lc-holo {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle 92px at var(--holo-x, 50%) var(--holo-y, 35%),
    rgba(255, 240, 222, 0.34) 0%,
    rgba(229, 122, 149, 0.16) 42%,
    transparent 74%
  );
  mix-blend-mode: screen;
  transition: opacity 220ms ease;
}
.dtc-lightcone-frame.tilting .dtc-lc-holo { opacity: 1; }
.dtc-lightcone-frame.clickable { cursor: pointer; }
.dtc-lc-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
  display: block;
  transition: transform 600ms var(--dtc-ease);
}
.dtc-lightcone-frame:hover .dtc-lc-img { transform: scale(1.05); }
.dtc-lightcone-frame::before {
  content: "";
  position: absolute;
  inset: 0;
  width: 250%;
  height: 250%;
  pointer-events: none;
  z-index: 3;
  background-image: linear-gradient(-35deg, transparent 58%, var(--dtc-glare) 68%, transparent 78%);
  transform: translate(60%, 60%);
  transition: transform 680ms ease-in-out;
}
.dtc-lightcone-frame:hover::before { transform: translate(-60%, -60%); }
.dtc-lc-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--dtc-gold-hi);
  pointer-events: none;
  z-index: 4;
}
.dtc-lc-mono { width: 100%; height: 100%; display: grid; place-items: center; font-family: var(--dtc-font-serif); font-size: 46px; color: var(--dtc-gold); opacity: 0.35; }

.dtc-lc-state {
  position: absolute;
  top: 7px;
  left: 7px;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(14, 10, 20, 0.72);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(232, 195, 160, 0.44);
  color: #fbf2ee;
  font-size: 9px;
  letter-spacing: 0.08em;
}
.dtc-lc-state i { width: 5px; height: 5px; border-radius: 50%; background: #a899aa; }
.dtc-lc-state.here i { background: #6fd8b4; box-shadow: 0 0 8px #6fd8b4; }
.dtc-lc-state.user i { background: #f29bb2; }

.dtc-lc-ctrls {
  position: absolute;
  right: 7px;
  bottom: 7px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 4px;
}
.dtc-lc-pill {
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(232, 195, 160, 0.45);
  background: rgba(14, 10, 20, 0.76);
  color: #f9ebe2;
  font-size: 9.5px;
  cursor: pointer;
}
.dtc-lc-pill:hover { background: var(--dtc-accent); border-color: var(--dtc-gold-hi); color: #fff; }

/* 悬停鎏金放大宝石钮（取代生硬的“大图”文字框） */
.dtc-lc-jewel {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1px solid rgba(244, 214, 184, 0.62);
  background: rgba(16, 11, 24, 0.74);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  color: #f8e0c2;
  display: grid;
  place-items: center;
  cursor: pointer;
  opacity: 0.16;
  transform: scale(0.92);
  transition: opacity 180ms, transform 180ms, background 160ms, border-color 160ms;
}
.dtc-lightcone-frame:hover .dtc-lc-jewel,
.dtc-lc-jewel:focus-visible {
  opacity: 1;
  transform: scale(1);
}
.dtc-lc-jewel:hover {
  background: var(--dtc-accent);
  border-color: #fff;
  color: #fff;
}

/* 右侧名帖与封号/晶石 */
.dtc-hero-side {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
  justify-content: center;
}
.dtc-hs-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.dtc-hs-edit {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-gold);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: border-color 150ms, color 150ms, background 150ms;
}
.dtc-hs-edit:hover {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}
.dtc-hs-name {
  margin: 0;
  font-family: var(--dtc-font-serif);
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dtc-hs-badge {
  flex: none;
  font-family: var(--dtc-font-num);
  font-size: 10px;
  color: var(--dtc-gold-hi);
  padding: 1.5px 7px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
}

/* ① 鎏金封号绶带 + 展开印章 */
.dtc-identity-wrap { display: flex; flex-direction: column; gap: 5px; }
.dtc-identity-row { display: flex; align-items: center; gap: 5px; min-width: 0; }
.dtc-title-ribbon {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  max-width: 100%;
  padding: 3px 9px 3px 7px;
  clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 50%, calc(100% - 6px) 100%, 0 100%);
  background: linear-gradient(90deg, rgba(214, 168, 130, 0.28), rgba(229, 122, 149, 0.16));
  border-left: 2px solid var(--dtc-gold-hi);
  color: var(--dtc-gold-hi);
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
}
.dtc-title-ribbon.user {
  background: linear-gradient(90deg, rgba(185, 146, 242, 0.24), rgba(214, 168, 130, 0.18));
  border-left-color: var(--dtc-accent-2);
  color: var(--dtc-gold-hi);
}
.dtc-user-rank-tag {
  flex: none;
  font-family: var(--dtc-font-serif);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
}
.dtc-tr-ico { flex: none; color: var(--dtc-gold-hi); }
.dtc-tr-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dtc-title-seal {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 21px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink-2);
  font-size: 9.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms, color 150ms, background 150ms;
}
.dtc-title-seal:hover,
.dtc-title-seal.open {
  border-color: var(--dtc-gold-hi);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
}

.dtc-title-roster {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
}
.dtc-tr-extra {
  display: inline-flex;
  align-items: flex-start;
  gap: 5px;
  font-size: 10.5px;
  line-height: 1.45;
  color: var(--dtc-ink-2);
}
.dtc-tr-extra :deep(svg) { margin-top: 2px; color: var(--dtc-gold); }

/* ② 三枚心绪共鸣晶石 + 诗意释义语 */
.dtc-mood-block { display: flex; flex-direction: column; gap: 5px; }
.dtc-crystal-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.dtc-crystal {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 23px;
  padding: 0 8px;
  clip-path: polygon(5px 0, calc(100% - 5px) 0, 100% 50%, calc(100% - 5px) 100%, 5px 100%, 0 50%);
  border: none;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: transform 160ms var(--dtc-ease), filter 160ms;
}
.dtc-cr-gem {
  width: 5px;
  height: 5px;
  transform: rotate(45deg);
  background: currentColor;
  opacity: 0.85;
}
.dtc-crystal.tone-rose {
  background: rgba(229, 122, 149, 0.22);
  color: #f8b4c5;
}
.dtc-crystal.tone-gold {
  background: rgba(214, 168, 130, 0.22);
  color: #f7dab6;
}
.dtc-crystal.tone-amethyst {
  background: rgba(185, 146, 242, 0.22);
  color: #dbc2fc;
}
.dtc-crystal.tone-crimson {
  background: rgba(218, 68, 102, 0.28);
  color: #ffb2c3;
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-crystal.tone-rose { color: #9c3150; }
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-crystal.tone-gold { color: #8c5a28; }
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-crystal.tone-amethyst { color: #67439c; }
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-crystal.tone-crimson { color: #a12344; }

.dtc-crystal:hover { transform: translateY(-1px); filter: brightness(1.12); }
.dtc-crystal.on {
  transform: translateY(-1px);
  filter: brightness(1.22);
  box-shadow: inset 0 0 0 1px currentColor;
}
.dtc-mood-reveal {
  margin: 0;
  padding: 4px 8px;
  border-radius: 6px;
  border-left: 2px solid var(--dtc-accent);
  background: var(--dtc-surface-2);
  font-family: var(--dtc-font-kai);
  font-size: 11px;
  line-height: 1.48;
  color: var(--dtc-ink-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dtc-hero-counts { display: flex; gap: 6px; margin-top: 1px; }
.dtc-hc-chip {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-size: 10px;
  cursor: pointer;
}
.dtc-hc-chip strong { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; color: var(--dtc-accent-ink); font-size: 11px; }
.dtc-hc-chip.lit { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }

/* Hero 活跃状态快捷符文条（NPC 与主角统一规格） */
.dtc-hero-status-strip,
.dtc-user-status-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.dtc-hs-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 2.5px 7px;
  clip-path: polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px);
  border: 1px solid rgba(185, 146, 242, 0.44);
  background: var(--dtc-lav-soft);
  color: var(--dtc-lav);
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 140ms, filter 140ms;
}
.dtc-hs-status-chip:hover { transform: translateY(-1px); filter: brightness(1.12); }
.dtc-hs-status-chip.good { border-color: rgba(111, 216, 180, 0.48); background: var(--dtc-mint-soft); color: var(--dtc-mint); }
.dtc-hs-status-chip.warn { border-color: rgba(238, 125, 141, 0.52); background: var(--dtc-danger-soft); color: var(--dtc-danger); }
.dtc-hs-status-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-hs-status-chip em { font-style: normal; font-size: 9px; opacity: 0.82; flex: none; }

/* 主角专属 Hero：坐标绶带 + 财帛金库 + 澄明状态 */
.dtc-hs-badge.user-rank {
  border-color: rgba(244, 214, 184, 0.52);
  background: linear-gradient(135deg, rgba(214, 168, 130, 0.24), rgba(185, 146, 242, 0.16));
  color: var(--dtc-gold-hi);
  font-family: var(--dtc-font-serif);
  font-weight: 700;
}
.dtc-user-loc-ribbon {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px 4px 7px;
  clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 50%, calc(100% - 6px) 100%, 0 100%);
  border-left: 2px solid var(--dtc-accent-2);
  background: linear-gradient(90deg, rgba(185, 146, 242, 0.20), rgba(214, 168, 130, 0.12));
  color: var(--dtc-ink);
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 600;
}
.dtc-ul-ico { flex: none; color: var(--dtc-gold-hi); }
.dtc-ul-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dtc-user-treasury {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid rgba(244, 214, 184, 0.44);
  background: linear-gradient(125deg, rgba(214, 168, 130, 0.22), rgba(40, 29, 54, 0.66));
  cursor: pointer;
  transition: transform 150ms, border-color 150ms;
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-user-treasury {
  background: linear-gradient(125deg, rgba(196, 149, 110, 0.18), rgba(255, 250, 246, 0.94));
}
.dtc-user-treasury:hover { transform: translateY(-1px); border-color: var(--dtc-gold-hi); }
.dtc-ut-gem {
  width: 26px;
  height: 26px;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  background: rgba(214, 168, 130, 0.26);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
  flex: none;
}
.dtc-ut-list { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dtc-ut-item { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
.dtc-ut-k { font-size: 10.5px; color: var(--dtc-muted); }
.dtc-ut-v {
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 14px;
  font-weight: 700;
  color: var(--dtc-gold-hi);
}

.dtc-user-calm-chip {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px dashed var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-size: 10.5px;
  cursor: pointer;
  transition: border-color 150ms, color 150ms;
}
.dtc-user-calm-chip:hover { border-color: var(--dtc-mint); color: var(--dtc-ink); }
.dtc-user-calm-chip :deep(svg) { margin-left: auto; }
.dtc-uc-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dtc-mint); box-shadow: 0 0 7px var(--dtc-mint); flex: none; }

/* ③ 全宽五维星环仪 */
.dtc-arcane-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
  padding-top: 8px;
  border-top: 1px solid var(--dtc-line);
}
.dtc-ring-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 4px 2px 3px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.02);
  cursor: pointer;
  transition: transform 160ms var(--dtc-ease), border-color 160ms, background 160ms;
}
.dtc-ring-btn:hover {
  transform: translateY(-1px);
  border-color: var(--dtc-gold-line);
  background: var(--dtc-surface-2);
}
.dtc-ring-btn.on {
  border-color: var(--ring-c, var(--dtc-accent));
  background: var(--dtc-accent-soft);
}

.dtc-ring-dial {
  position: relative;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
}
.dtc-ring-svg {
  width: 44px;
  height: 44px;
  transform: rotate(-90deg);
  overflow: visible;
}
.dtc-ring-track {
  stroke: var(--dtc-dot);
}
.dtc-ring-arc {
  stroke: var(--ring-c, var(--dtc-accent));
  filter: drop-shadow(0 0 4px var(--ring-glow, rgba(229, 122, 149, 0.35)));
  transition: stroke-dashoffset 520ms var(--dtc-ease);
}
.dtc-ring-btn.high .dtc-ring-arc {
  filter: drop-shadow(0 0 7px var(--ring-glow, rgba(245, 149, 163, 0.65)));
  animation: dtcRingGlow 2.8s ease-in-out infinite;
}
@keyframes dtcRingGlow {
  0%, 100% { opacity: 0.88; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) { .dtc-ring-btn.high .dtc-ring-arc { animation: none; } }

.dtc-ring-val {
  position: absolute;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--dtc-ink);
  line-height: 1;
}
.dtc-ring-btn.high .dtc-ring-val { color: var(--ring-c, var(--dtc-accent-ink)); }
.dtc-ring-lab {
  font-family: var(--dtc-font-serif);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--dtc-ink-2);
  letter-spacing: 0.04em;
  line-height: 1.1;
}
.dtc-ring-btn.on .dtc-ring-lab { color: var(--dtc-accent-ink); }

/* 3. 六曜星盘切角秘匣导航（RPG 雕花宝石铭牌） */
.dtc-dock-grid {
  flex: none;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--dtc-gold-line);
  background:
    radial-gradient(80% 120% at 50% 0%, rgba(214, 168, 130, 0.08), transparent 72%),
    var(--dtc-surface);
}
.dtc-dock-tile {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 7px 0 6px;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  border: 1px solid var(--dtc-gold-line);
  background: linear-gradient(155deg, rgba(36, 26, 48, 0.90), rgba(20, 14, 29, 0.92));
  color: var(--dtc-ink-2);
  font-family: var(--dtc-font-serif);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: border-color 180ms, transform 150ms, color 180ms, background 180ms;
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-dock-tile {
  background: linear-gradient(155deg, rgba(255, 252, 250, 0.96), rgba(246, 235, 238, 0.92));
}
.dtc-dock-tile::before {
  content: "";
  position: absolute;
  inset: 0;
  width: 240%;
  height: 240%;
  pointer-events: none;
  background-image: linear-gradient(-35deg, transparent 58%, var(--dtc-glare) 68%, transparent 78%);
  transform: translate(65%, 65%);
  transition: transform 620ms ease-in-out;
}
.dtc-dock-tile:hover::before { transform: translate(-65%, -65%); }
.dtc-dock-tile::after {
  content: "";
  position: absolute;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  left: var(--sx, 50%);
  top: var(--sy, 50%);
  transform: translate(-50%, -50%);
  background: radial-gradient(circle, var(--dtc-spot) 0%, transparent 70%);
  opacity: 0;
  transition: opacity 200ms;
  pointer-events: none;
}
.dtc-dock-tile:hover::after { opacity: 1; }
.dtc-dock-tile:hover {
  border-color: var(--dtc-gold-hi);
  color: var(--dtc-ink);
  transform: translateY(-1px);
}
.dtc-dock-tile.on {
  border-color: var(--dtc-gold-hi);
  background: linear-gradient(135deg, rgba(229, 122, 149, 0.28) 0%, rgba(185, 146, 242, 0.24) 55%, rgba(214, 168, 130, 0.22) 100%);
  color: var(--dtc-ink);
  box-shadow: inset 0 0 0 1px rgba(244, 214, 184, 0.28);
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-dock-tile.on {
  background: linear-gradient(135deg, rgba(201, 88, 116, 0.18), rgba(157, 116, 214, 0.16));
  color: var(--dtc-accent-ink);
}

.dtc-dt-socket {
  position: relative;
  z-index: 1;
  flex: none;
  width: 24px;
  height: 24px;
  clip-path: polygon(5px 0, calc(100% - 5px) 0, 100% 5px, 100% calc(100% - 5px), calc(100% - 5px) 100%, 5px 100%, 0 calc(100% - 5px), 0 5px);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
  transition: background 180ms, color 180ms;
}
.dtc-dock-tile.on .dtc-dt-socket {
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
  box-shadow: 0 0 10px rgba(229, 122, 149, 0.45);
}
.dtc-dt-ico, .dtc-dt-label, .dtc-dt-cnt { position: relative; z-index: 1; }
.dtc-dt-label { flex: 1; min-width: 0; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-dt-cnt {
  flex: none;
  font-style: normal;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--dtc-gold);
  opacity: 0.9;
}
.dtc-dock-tile.on .dtc-dt-cnt { color: var(--dtc-gold-hi); opacity: 1; }
.dtc-dt-beam {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  background: var(--dtc-signature);
  opacity: 0;
  transform: scaleX(0.3);
  transition: opacity 200ms, transform 220ms var(--dtc-ease);
}
.dtc-dock-tile.on .dtc-dt-beam { opacity: 1; transform: scaleX(1); }

/* 4. 下方星穹鉴赏舞台 */
.dtc-shrine-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 8px 12px 10px;
}
.dtc-shrine-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.dtc-sh-rule {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--dtc-gold), transparent);
  transform-origin: center;
  animation: dtcDrawRule 600ms var(--dtc-ease) both;
}
.dtc-sh-title { font-family: var(--dtc-font-serif); font-size: 11px; font-weight: 700; letter-spacing: 0.16em; color: var(--dtc-gold-hi); }
.dtc-sh-expand {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-gold-hi);
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms, color 150ms;
}
.dtc-sh-expand:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-shrine-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 3px;
  scrollbar-width: thin;
  scrollbar-color: var(--dtc-gold-line) transparent;
}
.dtc-shrine-scroll::-webkit-scrollbar { width: 4px; }
.dtc-shrine-scroll::-webkit-scrollbar-thumb { background: var(--dtc-gold-line); border-radius: 99px; }

.dtc-deck { display: flex; flex-direction: column; gap: 10px; }
.dtc-deck-empty { text-align: center; font-size: 12px; color: var(--dtc-faint); padding: 20px 8px; }

/* Border Beam 巡游光束星盘匣 */
.dtc-beam-box {
  position: relative;
  border-radius: 12px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-elev);
  box-shadow: var(--dtc-shadow-sm);
  padding: 10px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dtc-beam-ring {
  position: absolute;
  inset: -1px;
  border-radius: 12px;
  padding: 1.4px;
  overflow: hidden;
  pointer-events: none;
  mask-image: linear-gradient(#fff 0 0), linear-gradient(#fff 0 0);
  mask-clip: content-box, border-box;
  mask-composite: exclude;
  -webkit-mask-composite: xor;
}
.dtc-beam-light {
  position: absolute;
  width: 90px;
  height: 90px;
  offset-path: rect(0 auto auto 0 round 12px);
  background: linear-gradient(to left, var(--dtc-beam-from), var(--dtc-beam-mid), transparent);
  animation: dtcBeamOrbit 5.8s linear infinite;
}
@media (prefers-reduced-motion: reduce) { .dtc-beam-light, .dtc-sh-rule { animation: none !important; } }

.dtc-stage-inline {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--dtc-line);
}
.dtc-sp-roman {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
  font-family: var(--dtc-font-serif);
  font-size: 12.5px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
.dtc-sp-main { flex: 1; min-width: 0; }
.dtc-sp-top { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
.dtc-sp-top strong { font-family: var(--dtc-font-serif); font-size: 12.5px; color: var(--dtc-ink); }
.dtc-sp-num { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 11.5px; font-weight: 700; color: var(--dtc-accent-ink); }
.dtc-sp-flavor { margin: 2px 0 0; font-family: var(--dtc-font-kai); font-size: 12px; line-height: 1.52; color: var(--dtc-ink-2); }

.dtc-radar-switch { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; }
.dtc-rs-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-muted);
  font-family: var(--dtc-font-serif);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  cursor: pointer;
  transition: border-color 160ms, background 160ms, color 160ms;
}
.dtc-rs-btn.on {
  border-color: var(--dtc-gold-hi);
  background: linear-gradient(135deg, var(--dtc-accent-soft), rgba(214, 168, 130, 0.16));
  color: var(--dtc-gold-hi);
}

/* 主角名帖档案典籍 */
.dtc-user-dossier { display: flex; flex-direction: column; gap: 9px; }
.dtc-ud-crest { gap: 9px; }
.dtc-ud-crest-top { display: flex; align-items: center; gap: 10px; }
.dtc-ud-roman {
  flex: none;
  width: 34px;
  height: 34px;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  background: linear-gradient(145deg, var(--dtc-gold-hi), var(--dtc-accent));
  color: #1a1024;
  font-family: var(--dtc-font-serif);
  font-size: 14px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
.dtc-ud-cmeta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dtc-ud-cmeta strong { font-family: var(--dtc-font-serif); font-size: 13px; color: var(--dtc-ink); }
.dtc-ud-cmeta span { font-size: 10.5px; color: var(--dtc-muted); font-variant-numeric: tabular-nums; }
.dtc-ud-link {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-gold-hi);
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-ud-link:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-ud-peaks { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 7px; border-top: 1px solid var(--dtc-line); }
.dtc-ud-peak {
  flex: 1 1 112px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 10.5px;
  cursor: pointer;
}
.dtc-ud-peak.weak {
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
}
.dtc-ud-peak:hover { border-color: var(--dtc-gold-hi); color: var(--dtc-ink); }
.dtc-ud-peak strong { margin-left: auto; font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 12px; color: var(--dtc-ink); }

.dtc-ud-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--dtc-gold-hi);
}
.dtc-ud-sec-head span { display: inline-flex; align-items: center; gap: 5px; }
.dtc-ud-sec-head em { font-style: normal; font-size: 10px; color: var(--dtc-muted); }
.dtc-ud-more {
  border: none;
  background: transparent;
  color: var(--dtc-accent-ink);
  font-size: 10.5px;
  cursor: pointer;
}

.dtc-ud-status-box { display: flex; flex-direction: column; gap: 6px; }
.dtc-ud-status-list { display: flex; flex-direction: column; gap: 5px; }
.dtc-ud-st-card {
  text-align: left;
  padding: 8px 10px;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dtc-ud-st-card.good { border-left: 2.5px solid var(--dtc-mint); }
.dtc-ud-st-card.warn { border-left: 2.5px solid var(--dtc-danger); }
.dtc-ud-st-card.lav { border-left: 2.5px solid var(--dtc-lav); }
.dtc-ud-st-top { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
.dtc-ud-st-top strong { font-family: var(--dtc-font-serif); font-size: 12px; color: var(--dtc-ink); }
.dtc-ud-st-top em { font-style: normal; font-size: 10px; color: var(--dtc-gold-hi); }
.dtc-ud-st-card p { margin: 0; font-size: 11.5px; line-height: 1.54; color: var(--dtc-ink-2); }
.dtc-ud-st-card span { font-size: 10px; color: var(--dtc-muted); }

/* 天时地候 · 此间全卷 */
.dtc-ud-world {
  padding: 9px 11px;
  border-radius: 11px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.dtc-ud-world-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.dtc-ud-wcell {
  padding: 6px 8px;
  border-radius: 7px;
  background: var(--dtc-surface-2);
  border: 1px solid var(--dtc-line);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dtc-ud-wcell.wide { grid-column: 1 / -1; }
.dtc-ud-wcell span { font-size: 9.5px; color: var(--dtc-gold); letter-spacing: 0.06em; }
.dtc-ud-wcell strong { font-size: 11.5px; line-height: 1.5; color: var(--dtc-ink); font-weight: 600; }

/* 此刻身姿 · 体态双签 */
.dtc-ud-body-card {
  border-radius: 11px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  overflow: hidden;
}
.dtc-ud-btabs { display: flex; border-bottom: 1px solid var(--dtc-line); background: var(--dtc-surface-2); }
.dtc-ud-btab {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  border: none;
  background: transparent;
  font-family: var(--dtc-font-serif);
  font-size: 11px;
  font-weight: 600;
  color: var(--dtc-muted);
  cursor: pointer;
}
.dtc-ud-btab.on { background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }
.dtc-ud-btext {
  margin: 0;
  padding: 10px 12px;
  font-family: var(--dtc-font-kai);
  font-size: 12.5px;
  line-height: 1.72;
  color: var(--dtc-ink-2);
  max-height: 170px;
  overflow-y: auto;
}

.dtc-ud-extra-box {
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dtc-ud-ex-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  padding-top: 5px;
  border-top: 1px dashed var(--dtc-line);
}
.dtc-ud-ex-row span { color: var(--dtc-muted); }
.dtc-ud-ex-row strong { color: var(--dtc-ink); text-align: right; }

/* 固有特技星纹陈列 */
.dtc-special-band {
  padding: 8px 10px;
  border-radius: 11px;
  border: 1px solid rgba(244, 214, 184, 0.44);
  background: linear-gradient(145deg, rgba(214, 168, 130, 0.14), rgba(32, 23, 44, 0.72));
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.dtc-sb-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--dtc-font-serif);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dtc-gold-hi);
}
.dtc-special-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.dtc-special-card {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 8px;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  border: 1px solid rgba(244, 214, 184, 0.42);
  background: rgba(18, 12, 28, 0.65);
  text-align: left;
  cursor: pointer;
  transition: border-color 150ms, transform 140ms;
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-special-card { background: rgba(255, 250, 246, 0.90); }
.dtc-special-card:hover { border-color: var(--dtc-gold-hi); transform: translateY(-1px); }
.dtc-special-card.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-spc-rank {
  flex: none;
  width: 24px;
  height: 24px;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  background: linear-gradient(135deg, #f4d6b8, #d69868);
  color: #1c1224;
  font-family: var(--dtc-font-serif);
  font-size: 10.5px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
.dtc-spc-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dtc-spc-row { display: flex; align-items: baseline; justify-content: space-between; gap: 4px; }
.dtc-spc-row strong { font-size: 11px; color: var(--dtc-gold-hi); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dtc-spc-row em { font-style: normal; font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 11.5px; font-weight: 700; color: var(--dtc-ink); }

/* 标准十维星阶晶石铭牌矩阵 */
.dtc-all-attrs-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.dtc-stat-plaque {
  position: relative;
  padding: 7px 9px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  cursor: pointer;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 5px;
  transition: border-color 150ms, transform 130ms, background 150ms;
}
.dtc-stat-plaque:hover { border-color: var(--dtc-gold-hi); transform: translateY(-1px); }
.dtc-stat-plaque.on {
  border-color: var(--dtc-accent);
  background: linear-gradient(145deg, var(--dtc-accent-soft), rgba(185, 146, 242, 0.14));
}
.dtc-sq-head { display: flex; align-items: center; gap: 6px; }
.dtc-sq-rank {
  flex: none;
  width: 20px;
  height: 20px;
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  background: var(--dtc-surface-2);
  border: 1px solid var(--dtc-gold-line);
  color: var(--dtc-gold-hi);
  font-family: var(--dtc-font-serif);
  font-size: 9.5px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
.dtc-stat-plaque.tier-5 .dtc-sq-rank {
  background: linear-gradient(135deg, #f4d6b8, #d69868);
  color: #1a1024;
}
.dtc-stat-plaque.tier-4 .dtc-sq-rank {
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}
.dtc-sq-name { font-family: var(--dtc-font-serif); font-size: 11.5px; font-weight: 600; color: var(--dtc-ink); }
.dtc-sq-val {
  margin-left: auto;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--dtc-accent-ink);
}
.dtc-sq-foot { display: flex; align-items: center; gap: 6px; }
.dtc-pip-row { flex: 1; display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; }
.dtc-pip {
  height: 4px;
  border-radius: 2px;
  background: var(--dtc-dot);
}
.dtc-pip.lit { box-shadow: 0 0 6px rgba(229, 122, 149, 0.35); }
.dtc-pip.gold.lit { background: linear-gradient(90deg, #d6a882, #f8deb8); box-shadow: 0 0 6px rgba(244, 214, 184, 0.45); }
.dtc-sq-stage { flex: none; font-size: 9.5px; color: var(--dtc-muted); }

/* 动态情绪神龛微光映射 */
.dtc-dossier.aura-crimson .dtc-shine-rim {
  background: radial-gradient(transparent, transparent, #f58ba3, #d84b70, #f4d6b8, transparent, transparent);
  background-size: 300% 300%;
}
.dtc-dossier.aura-amethyst .dtc-shine-rim {
  background: radial-gradient(transparent, transparent, #c7a2f8, #e57a95, #f4d6b8, transparent, transparent);
  background-size: 300% 300%;
}
.dtc-dossier.aura-rose .dtc-shine-rim {
  background: radial-gradient(transparent, transparent, #f6a0b6, #f4d6b8, #c7a2f8, transparent, transparent);
  background-size: 300% 300%;
}

/* 封号悬停展开柔缓过渡 */
.dtc-fold-enter-active,
.dtc-fold-leave-active { transition: opacity 160ms var(--dtc-ease), transform 160ms var(--dtc-ease); }
.dtc-fold-enter-from,
.dtc-fold-leave-to { opacity: 0; transform: translateY(-4px); }

/* ⑥ 越界免裁切暗金悬浮速览浮卡 */
.dtc-hover-peek {
  position: fixed;
  z-index: 2560;
  width: 268px;
  padding: 11px 13px;
  clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
  border: 1px solid rgba(244, 214, 184, 0.44);
  background: linear-gradient(155deg, rgba(28, 19, 39, 0.96), rgba(16, 11, 25, 0.95));
  -webkit-backdrop-filter: blur(22px) saturate(1.22);
  backdrop-filter: blur(22px) saturate(1.22);
  box-shadow: 0 20px 52px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 226, 210, 0.14);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
:root:not([data-dtc-dark="1"]):not([data-th-dark="1"]) .dtc-hover-peek {
  background: linear-gradient(155deg, rgba(255, 252, 250, 0.97), rgba(247, 236, 239, 0.96));
  border-color: rgba(196, 149, 110, 0.52);
  box-shadow: 0 18px 42px rgba(96, 40, 60, 0.18);
}

.dtc-pk-head { display: flex; align-items: center; gap: 9px; }
.dtc-pk-ava {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  padding: 2px;
  border: 1.5px solid var(--dtc-gold-hi);
  background: var(--dtc-surface-2);
  display: grid;
  place-items: center;
  overflow: hidden;
}
.dtc-pk-ava img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; object-position: center top; }
.dtc-pk-ava em { font-style: normal; font-family: var(--dtc-font-serif); font-size: 14px; font-weight: 700; color: var(--dtc-gold-hi); }
.dtc-pk-hmeta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dtc-pk-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.dtc-pk-row strong { font-family: var(--dtc-font-serif); font-size: 14px; color: var(--dtc-ink); }
.dtc-pk-role {
  font-size: 9.5px;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
}
.dtc-pk-title { font-size: 10.5px; color: var(--dtc-gold); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dtc-pk-crystals { display: flex; flex-wrap: wrap; gap: 4px; }
.dtc-pk-gem {
  font-size: 10px;
  font-weight: 700;
  padding: 1.5px 7px;
  clip-path: polygon(4px 0, calc(100% - 4px) 0, 100% 50%, calc(100% - 4px) 100%, 4px 100%, 0 50%);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}
.dtc-pk-gem.tone-gold { background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); }
.dtc-pk-gem.tone-amethyst { background: var(--dtc-lav-soft); color: var(--dtc-lav); }
.dtc-pk-gem.tone-crimson { background: var(--dtc-danger-soft); color: var(--dtc-danger); }

.dtc-pk-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
.dtc-pk-stat {
  padding: 4px 6px;
  border-radius: 6px;
  background: var(--dtc-surface-2);
  border: 1px solid var(--dtc-line);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.dtc-pk-stat span { font-size: 9.5px; color: var(--dtc-muted); }
.dtc-pk-stat strong { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 12px; color: var(--dtc-gold-hi); }

.dtc-pk-quote { margin: 0; font-family: var(--dtc-font-kai); font-size: 11.5px; line-height: 1.58; color: var(--dtc-ink-2); }
.dtc-pk-foot { font-size: 9.5px; color: var(--dtc-faint); padding-top: 5px; border-top: 1px solid var(--dtc-line); letter-spacing: 0.06em; }

.dtc-pk-st-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--dtc-line);
  color: var(--dtc-lav);
}
.dtc-pk-st-head.good { color: var(--dtc-mint); }
.dtc-pk-st-head.warn { color: var(--dtc-danger); }
.dtc-pk-st-head strong { font-family: var(--dtc-font-serif); font-size: 13px; color: var(--dtc-ink); }
.dtc-pk-st-head em { margin-left: auto; font-style: normal; font-size: 10px; color: var(--dtc-gold-hi); }
.dtc-pk-st-body { margin: 0; font-size: 12px; line-height: 1.62; color: var(--dtc-ink-2); }
.dtc-pk-st-src { font-size: 10.5px; color: var(--dtc-gold); }

.dtc-peek-enter-active,
.dtc-peek-leave-active { transition: opacity 150ms var(--dtc-ease), transform 150ms var(--dtc-ease); }
.dtc-peek-enter-from,
.dtc-peek-leave-to { opacity: 0; transform: translateX(-6px) scale(0.98); }
</style>

<template>
  <aside id="dtc-shrine-shell" class="dtc-root dtc-dossier" aria-label="人物光锥殿堂与全量变量台">
    <!-- 外缘 9 秒缓流玫瑰金星辉描边（Shine Border） -->
    <div class="dtc-shine-rim" aria-hidden="true"></div>

    <!-- 1. 顶部卡司切换带 -->
    <div id="dtc-cast-strip" class="dtc-cast-strip">
      <div class="dtc-cast-list" role="tablist" aria-label="切换画境角色">
        <button
          id="dtc-cast-user"
          type="button"
          role="tab"
          class="dtc-cast-ava"
          :class="{ on: activeEntry.isUser }"
          :aria-selected="activeEntry.isUser"
          :title="snapshot.user.name || '主角'"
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
          :title="npc.name + '（此刻在场）'"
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
    </div>

    <!-- 2. 光锥英雄殿堂（左收藏光锥 × 右名帖封号/心绪晶石 + 底部五维星环仪） -->
    <section id="dtc-hero-card" class="dtc-hero-card" aria-label="角色实时概览">
      <div class="dtc-hero-top">
        <!-- 切角光锥立绘卡（点击直入立绘鉴赏剧场，悬停浮现鎏金放大宝石钮） -->
        <div
          id="dtc-hero-portrait"
          class="dtc-lightcone-frame"
          :class="{ clickable: hasAvatar }"
          :title="hasAvatar ? '点击进入立绘鉴赏剧场' : '点击打开人物典藏全览'"
          @click="hasAvatar ? openGalleryStage(displayedPortraitUrl) : openArchive('overview')"
        >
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

        <!-- 右侧名帖、鎏金封号绶带、三枚心绪晶石与双计数 -->
        <div class="dtc-hero-side">
          <div class="dtc-hs-head">
            <h2 class="dtc-hs-name">{{ activeActor.name }}</h2>
            <span v-if="heroSubBadge" class="dtc-hs-badge">{{ heroSubBadge }}</span>
          </div>

          <!-- ① 身份：香槟金切角主封号绶带 + 可展开全量封号印章（NPC/主角统一鎏金规格） -->
          <div v-if="parsedIdentity.primary || activeEntry.isUser" class="dtc-identity-wrap">
            <div class="dtc-identity-row">
              <span class="dtc-title-ribbon" :class="{ user: activeEntry.isUser }" :title="parsedIdentity.primary || '此间行者'">
                <DtcIcon :name="activeEntry.isUser ? 'star' : 'crown'" :size="11" class="dtc-tr-ico" />
                <span class="dtc-tr-txt">{{ parsedIdentity.primary || '此间行者' }}</span>
              </span>
              <button
                v-if="parsedIdentity.extras.length"
                id="dtc-identity-toggle"
                type="button"
                class="dtc-title-seal"
                :class="{ open: identityExpanded }"
                :aria-expanded="identityExpanded"
                title="点击展开全部身份封号"
                @click="identityExpanded = !identityExpanded"
              >
                <span>+{{ parsedIdentity.extras.length }} 封号</span>
                <DtcIcon :name="identityExpanded ? 'chevron-up' : 'chevron-down'" :size="11" />
              </button>
              <span v-else-if="activeEntry.isUser && userOverallRank" class="dtc-user-rank-tag">
                修为 {{ userOverallRank.roman }} 阶
              </span>
            </div>

            <div v-if="identityExpanded && parsedIdentity.extras.length" id="dtc-identity-roster" class="dtc-title-roster">
              <span v-for="extra in parsedIdentity.extras" :key="extra" class="dtc-tr-extra">
                <DtcIcon name="diamond" :size="10" />
                <span>{{ extra }}</span>
              </span>
            </div>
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

          <!-- ② 主角专属：鎏金财帛印匣 + 快捷资产脉冲条 -->
          <template v-if="activeEntry.isUser">
            <button
              v-if="activeActor.currencies.length"
              id="dtc-user-treasury"
              type="button"
              class="dtc-user-treasury"
              title="点击展开随身行囊与财帛明细"
              @click="activeDeck = 'bag'"
            >
              <span class="dtc-ut-gem"><DtcIcon name="coin" :size="14" /></span>
              <span class="dtc-ut-k">{{ activeActor.currencies[0].label }}</span>
              <strong class="dtc-ut-v">{{ activeActor.currencies[0].value }}</strong>
            </button>

            <div id="dtc-user-pulse" class="dtc-user-pulse" role="group" aria-label="主角实时资产脉搏">
              <button type="button" class="dtc-up-chip" @click="activeDeck = 'body'">
                <DtcIcon name="status" :size="11" />
                <span>状态</span>
                <strong>{{ activeActor.status.length }}</strong>
              </button>
              <button type="button" class="dtc-up-chip" @click="activeDeck = 'wardrobe'">
                <DtcIcon name="top" :size="11" />
                <span>霓裳</span>
                <strong>{{ activeActor.clothing.length }}</strong>
              </button>
              <button type="button" class="dtc-up-chip" @click="activeDeck = 'bag'">
                <DtcIcon name="bag" :size="11" />
                <span>行囊</span>
                <strong>{{ activeActor.items.length }}</strong>
              </button>
              <button type="button" class="dtc-up-chip" @click="activeDeck = 'skills'">
                <DtcIcon name="skills" :size="11" />
                <span>技艺</span>
                <strong>{{ activeActor.skills.length }}</strong>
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

      <!-- ③ 全宽五维星环仪（NPC 五维情绪 / 主角核心五维属性，SVG 发光圆环 + >=80 高亮脉冲） -->
      <div v-if="arcaneRings.length" id="dtc-arcane-rings" class="dtc-arcane-strip" role="group" :aria-label="activeEntry.isUser ? '主角核心五维星环' : '角色五维情绪星环'">
        <button
          v-for="(ring, ri) in arcaneRings"
          :key="ring.key"
          :id="'dtc-ring-' + ring.key"
          type="button"
          class="dtc-ring-btn"
          :class="{ on: ring.active, high: ring.pct >= 80 }"
          :style="{ '--ring-c': ring.color, '--ring-glow': ring.glow }"
          :title="ring.label + '：' + ring.display + '（点击联动星盘详情）'"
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
                :selected-index="selectedEmotionIdx"
                @select="selectedEmotionIdx = $event"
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
            <!-- 主角专属：此间行者典籍名帖总览 -->
            <div id="dtc-user-dossier" class="dtc-user-dossier">
              <div v-if="userOverallRank" class="dtc-beam-box dtc-ud-crest">
                <div class="dtc-beam-ring" aria-hidden="true"><div class="dtc-beam-light"></div></div>
                <div class="dtc-ud-crest-top">
                  <span class="dtc-ud-roman">{{ userOverallRank.roman }}</span>
                  <div class="dtc-ud-cmeta">
                    <strong>综合修为 · {{ userOverallRank.title }}</strong>
                    <span>{{ activeActor.attrs.length }} 项属性总计 {{ userOverallRank.total }} · 均分 {{ userOverallRank.avg }}</span>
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
                </div>
              </div>

              <!-- 典藏名帖印记网格 -->
              <div v-if="activeActor.headline.length" class="dtc-ud-seals">
                <div v-for="h in activeActor.headline" :key="h.label" class="dtc-ud-seal">
                  <span class="dtc-uds-k">
                    <DtcIcon :name="headlineIcon(h.label)" :size="11" />
                    <span>{{ h.label }}</span>
                  </span>
                  <strong class="dtc-uds-v">{{ h.value }}</strong>
                </div>
              </div>

              <!-- 行者此刻身姿/状态速写 -->
              <button
                v-if="userLivePosePreview"
                type="button"
                class="dtc-ud-snapshot"
                @click="activeDeck = 'body'"
              >
                <div class="dtc-ud-sn-head">
                  <span><DtcIcon name="feather" :size="11" /> {{ userLivePosePreview.label }}</span>
                  <em>查看身姿体态 <DtcIcon name="chevron-right" :size="10" /></em>
                </div>
                <p>{{ userLivePosePreview.value }}</p>
              </button>

              <HeartbeatWhisper
                v-if="npcThoughtText || npcDesireText"
                :actor-name="activeActor.name"
                :thought="npcThoughtText"
                :desire="npcDesireText"
                :pulse-level="45"
              />

              <div v-if="!activeActor.headline.length && !userOverallRank && !npcThoughtText" class="dtc-deck-empty">
                主角基础档案已尽数呈现于上方名帖与十维星盘
              </div>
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
                :selected-index="selectedAttrIdx"
                @select="selectedAttrIdx = $event"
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
              <div class="dtc-special-list">
                <button
                  v-for="sp in specialAttrItems"
                  :key="sp.name"
                  type="button"
                  class="dtc-special-card"
                  :class="{ on: activeAttrAxis?.label === sp.name }"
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

            <!-- 标准十维星阶晶石铭牌矩阵 -->
            <div id="dtc-stat-plaques" class="dtc-all-attrs-grid">
              <button
                v-for="st in standardAttrItems"
                :key="st.name"
                type="button"
                class="dtc-stat-plaque"
                :class="['tier-' + st.stage.tier, { on: activeAttrAxis?.label === st.name }]"
                :title="st.name + ' · ' + st.stage.title + '（' + st.value + ' / 300）'"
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

        <!-- 分幕 C：身姿体态 -->
        <MindConstellation v-else-if="activeDeck === 'body'" :actor="activeActor" default-node="pose" />

        <!-- 分幕 D：衣橱图鉴 -->
        <WardrobeSlots v-else-if="activeDeck === 'wardrobe'" :actor="activeActor" />

        <!-- 分幕 E：随身行囊 -->
        <VaultInventory v-else-if="activeDeck === 'bag'" :actor="activeActor" mode="bag" />

        <!-- 分幕 F：技艺密录 -->
        <VaultInventory v-else :actor="activeActor" mode="skills" />
      </div>
    </section>
  </aside>

  <!-- 居中典藏全览大模态框（与左侧栏同级挂载，规避 backdrop-filter 固定定位包含块限制） -->
  <CharacterArchiveModal
    v-if="archiveOpen"
    :actor="activeActor"
    :is-user="activeEntry.isUser"
    :portrait-url="displayedPortraitUrl"
    :initial-tab="archiveInitialTab"
    @close="archiveOpen = false"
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
import { computed, defineAsyncComponent, ref, watch } from 'vue';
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
  type WorldSnapshot,
} from '../lib/v1-bridge';
import { actorKey } from '../lib/theater-state';
import {
  attrGemGrad,
  evaluateAxisStage,
  parseIdentityTitles,
  parseMoodCrystals,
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
}>();

const emit = defineEmits<{
  (e: 'select-actor', key: string): void;
  (e: 'regrant-gallery'): void;
}>();

const activeDeck = ref<DeckId>('emotion');
const attrRadarPage = ref(0);
const selectedEmotionIdx = ref(0);
const selectedAttrIdx = ref(0);
const identityExpanded = ref(false);
const activeMoodIdx = ref(0);

const archiveOpen = ref(false);
const archiveInitialTab = ref<ArchiveTab>('overview');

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

const deckItems = computed<Array<{ id: DeckId; icon: DtcIconName; label: string; badge: string | number }>>(() => {
  const a = activeActor.value;
  return [
    { id: 'emotion', icon: activeEntry.value.isUser ? 'scroll' : 'heart', label: activeEntry.value.isUser ? '名帖档案' : '情绪心声', badge: activeEntry.value.isUser ? a.headline.length : a.metrics.length },
    { id: 'attrs', icon: 'star', label: '十维属性', badge: a.attrs.length },
    { id: 'body', icon: 'body', label: '身姿体态', badge: a.status.length ? `${a.status.length}态` : a.fields.length },
    { id: 'wardrobe', icon: 'top', label: '衣橱图鉴', badge: a.clothing.length },
    { id: 'bag', icon: 'bag', label: '随身行囊', badge: a.items.length },
    { id: 'skills', icon: 'skills', label: '技艺密录', badge: a.skills.length + a.extra.length },
  ];
});

const currentDeckTitle = computed(() => deckItems.value.find(d => d.id === activeDeck.value)?.label || '角色档案');

const emotionRadarAxes = computed<RadarAxis[]>(() =>
  activeActor.value.metrics.map(m => ({ label: m.label, val: m.value, pct: Math.min(100, Math.max(0, m.value)) })),
);
const activeEmotionAxis = computed(() => emotionRadarAxes.value[selectedEmotionIdx.value] || emotionRadarAxes.value[0] || null);
const activeEmotionStage = computed(() =>
  activeEmotionAxis.value ? evaluateAxisStage(activeEmotionAxis.value.label, activeEmotionAxis.value.pct, 'metric') : null,
);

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

const userLivePosePreview = computed(() => {
  const pose = activeActor.value.fields.find(f => f.label === '姿态动作' && f.value.trim());
  if (pose) return pose;
  const body = activeActor.value.fields.find(f => f.label === '身体状态' && f.value.trim());
  return body || null;
});

function headlineIcon(label: string): DtcIconName {
  if (/身份|封号/.test(label)) return 'crown';
  if (/位置|地点/.test(label)) return 'map';
  if (/生日|生辰/.test(label)) return 'star';
  return 'scroll';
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
      axes: [...life, ...special].slice(0, 6).map(x => ({ label: x.name, val: x.value, pct: Math.min(100, Math.max(0, x.pct)) })),
    });
  }
  return groups;
});

const currentAttrAxes = computed<RadarAxis[]>(() => {
  const g = attrRadarGroups.value[attrRadarPage.value] || attrRadarGroups.value[0];
  return g ? g.axes : [];
});
const activeAttrAxis = computed(() => currentAttrAxes.value[selectedAttrIdx.value] || currentAttrAxes.value[0] || null);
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
    activeMoodIdx.value = 0;
    selectedEmotionIdx.value = pickPeakIndex(emotionRadarAxes.value);
    selectedAttrIdx.value = pickPeakIndex(currentAttrAxes.value);
    if (activeEntry.value.isUser && activeDeck.value === 'emotion') activeDeck.value = 'attrs';
    else if (!activeEntry.value.isUser && activeDeck.value === 'attrs' && !activeActor.value.attrs.length) activeDeck.value = 'emotion';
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
  if (ring.kind === 'metric') {
    selectedEmotionIdx.value = idx;
    activeDeck.value = 'emotion';
  } else {
    jumpToAttr(ring.label);
  }
}

function focusAttrByName(name: string) {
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

function deckToArchiveTab(d: DeckId): ArchiveTab {
  if (d === 'wardrobe') return 'wardrobe';
  if (d === 'bag' || d === 'skills') return 'vault';
  return 'overview';
}
function openArchive(initial: ArchiveTab) {
  archiveInitialTab.value = initial;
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
}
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
.dtc-hs-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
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

/* 主角专属：鎏金财帛印匣 + 资产脉搏芯片 */
.dtc-user-treasury {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
  border: 1px solid rgba(244, 214, 184, 0.42);
  background: linear-gradient(125deg, rgba(214, 168, 130, 0.20), rgba(40, 29, 54, 0.65));
  cursor: pointer;
  transition: transform 150ms, border-color 150ms;
}
.dtc-user-treasury:hover { transform: translateY(-1px); border-color: var(--dtc-gold-hi); }
.dtc-ut-gem {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid rgba(244, 214, 184, 0.48);
  background: rgba(214, 168, 130, 0.22);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
  flex: none;
}
.dtc-ut-k { font-size: 10.5px; color: var(--dtc-muted); }
.dtc-ut-v {
  margin-left: auto;
  font-family: var(--dtc-font-num);
  font-variant-numeric: tabular-nums;
  font-size: 14px;
  font-weight: 700;
  color: var(--dtc-gold-hi);
}

.dtc-user-pulse {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.dtc-up-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5px;
  padding: 4px 2px;
  border-radius: 7px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  cursor: pointer;
  transition: border-color 150ms, transform 140ms, color 150ms;
}
.dtc-up-chip:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); transform: translateY(-1px); }
.dtc-up-chip span { font-size: 9px; line-height: 1.1; }
.dtc-up-chip strong { font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 11px; color: var(--dtc-ink); line-height: 1.1; }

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

.dtc-ud-peaks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; padding-top: 7px; border-top: 1px solid var(--dtc-line); }
.dtc-ud-peak {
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
.dtc-ud-peak:hover { border-color: var(--dtc-gold-hi); }
.dtc-ud-peak strong { margin-left: auto; font-family: var(--dtc-font-num); font-variant-numeric: tabular-nums; font-size: 12px; color: var(--dtc-ink); }

.dtc-ud-seals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.dtc-ud-seal {
  padding: 8px 10px;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dtc-uds-k { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; color: var(--dtc-gold); letter-spacing: 0.06em; }
.dtc-uds-v { font-family: var(--dtc-font-serif); font-size: 12px; color: var(--dtc-ink); line-height: 1.4; }

.dtc-ud-snapshot {
  text-align: left;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  cursor: pointer;
  transition: border-color 150ms;
}
.dtc-ud-snapshot:hover { border-color: var(--dtc-accent); }
.dtc-ud-sn-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10.5px;
  color: var(--dtc-gold-hi);
  margin-bottom: 5px;
}
.dtc-ud-sn-head span, .dtc-ud-sn-head em { display: inline-flex; align-items: center; gap: 4px; font-style: normal; }
.dtc-ud-sn-head em { font-size: 10px; color: var(--dtc-muted); }
.dtc-ud-snapshot p {
  margin: 0;
  font-family: var(--dtc-font-kai);
  font-size: 12px;
  line-height: 1.62;
  color: var(--dtc-ink-2);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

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
</style>

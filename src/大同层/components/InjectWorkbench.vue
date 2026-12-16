<template>
  <section class="dtc-root dtc-iw" aria-label="注入台 V2">
    <!-- 顶栏：Token 雷达 + 下一轮最终投喂总览 -->
    <header class="dtc-iw-head">
      <div class="dtc-iw-brand">
        <span class="dtc-iw-logo" aria-hidden="true"><DtcIcon name="layers" :size="15" /></span>
        <span class="dtc-iw-title">注入台</span>
        <div class="dtc-iw-radar" :class="budgetLevel.cls" :title="budgetLevel.hint">
          <span>下轮投喂</span>
          <span class="dtc-iw-radar-num">{{ snap.finalStack.length }} 项</span>
          <span>·</span>
          <span class="dtc-iw-radar-num">~{{ formatNum(snap.totalActiveTokens) }} tok</span>
          <span class="dtc-iw-radar-bar" aria-hidden="true">
            <i class="dtc-iw-radar-fill" :style="{ width: budgetPct + '%' }"></i>
          </span>
          <span class="dtc-iw-radar-tag">{{ budgetLevel.label }}</span>
        </div>
      </div>

      <div class="dtc-iw-hacts">
        <button
          type="button"
          class="dtc-btn"
          :class="{ soft: previewOpen }"
          :aria-expanded="previewOpen"
          @click="previewOpen = !previewOpen"
        >
          {{ previewOpen ? '收起总览' : '最终投喂总览' }}
        </button>
        <button type="button" class="dtc-btn" title="重新扫描素材与字数" @click="refreshAll">
          刷新
        </button>
        <button
          v-if="closable"
          type="button"
          class="dtc-btn icon-only"
          aria-label="关闭注入台"
          title="关闭（Esc）"
          @click="$emit('close')"
        >
          <DtcIcon name="close" :size="15" />
        </button>
      </div>
    </header>

    <!-- 操作反馈 + 撤销条 -->
    <div v-if="notice" class="dtc-iw-notice" :class="{ err: !notice.ok }" role="status" aria-live="polite">
      <span>{{ notice.msg }}</span>
      <div class="dtc-card-acts">
        <button v-if="notice.undo" type="button" class="dtc-btn sm" @click="runUndo">撤销</button>
        <button type="button" class="dtc-btn sm" @click="notice = null">知道了</button>
      </div>
    </div>

    <!-- 下一轮最终投喂预览抽屉（按注入深度 D0→D8 排序） -->
    <div v-if="previewOpen" class="dtc-iw-preview-drawer">
      <div class="dtc-iw-pv-head">
        <strong>下一轮真正送给 AI 的完整注入栈（按深度 D0 → D8 排序）</strong>
        <span>共 {{ snap.finalStack.length }} 项 · {{ formatNum(snap.totalActiveChars) }} 字 · 约 {{ formatNum(snap.totalActiveTokens) }} tokens</span>
      </div>
      <div v-if="!snap.finalStack.length" class="dtc-empty">
        当前没有任何生效中的注入项，下一轮将只发送原有角色卡、世界书与聊天记录。
      </div>
      <div v-else class="dtc-iw-pv-list">
        <article v-for="item in snap.finalStack" :key="item.track + ':' + item.id" class="dtc-iw-pv-item">
          <div class="dtc-iw-pv-meta">
            <span class="dtc-pill" :class="item.track === 'oneshot' ? 'rose' : item.track === 'persist' ? 'lav' : 'sky'">
              {{ item.trackLabel }}
            </span>
            <span class="dtc-pill">D{{ item.depth }}</span>
            <span class="dtc-pill">{{ item.role }}</span>
            <strong>{{ item.title }}</strong>
            <span class="dtc-pill">{{ item.sourceName }}</span>
            <span class="dtc-pill">~{{ item.tokens }} tok</span>
          </div>
          <pre class="dtc-iw-pv-body">{{ item.body }}</pre>
        </article>
      </div>
    </div>

    <!-- 主体两栏：左栏素材池 / 右栏三轨生命周期 -->
    <div class="dtc-iw-body">
      <!-- 左栏：素材来源池 -->
      <aside class="dtc-iw-pool" aria-label="素材来源池">
        <div class="dtc-iw-search-row">
          <input
            v-model="rawQuery"
            type="search"
            class="dtc-input"
            placeholder="搜索导演模板、世界 App 或片段…"
            @compositionstart="imeComposing = true"
            @compositionend="onCompositionEnd"
          />
          <button
            type="button"
            class="dtc-btn"
            :class="composerOpen ? 'soft' : 'primary'"
            @click="composerOpen = !composerOpen"
          >
            {{ composerOpen ? '收起手写' : '+ 手写指令' }}
          </button>
        </div>

        <!-- 手写快捷指令卡 -->
        <section v-if="composerOpen" class="dtc-sec-card" aria-label="手写新注入">
          <div class="dtc-sec-title">
            <span>手写新指令 / 剧情补充</span>
            <span class="dtc-pill">~{{ draftTokens }} tok</span>
          </div>
          <div class="dtc-compose-grid">
            <input v-model="draft.title" type="text" class="dtc-input" placeholder="标题（如：今晚下雨偶遇、放慢对话节奏）" />
            <textarea
              v-model="draft.body"
              class="dtc-textarea"
              placeholder="输入想让 AI 记住或本轮执行的内容…"
            ></textarea>
            <div class="dtc-compose-opts">
              <label>
                深度
                <select v-model.number="draft.depth" class="dtc-select">
                  <option v-for="d in DEPTH_OPTIONS" :key="d" :value="d">D{{ d }}</option>
                </select>
              </label>
              <label>
                身份
                <select v-model="draft.role" class="dtc-select">
                  <option value="system">system</option>
                  <option value="user">user</option>
                  <option value="assistant">assistant</option>
                </select>
              </label>
              <label class="dtc-switch">
                <input v-model="draft.shouldScan" type="checkbox" />
                <span>触发世界书扫描</span>
              </label>
            </div>
            <div class="dtc-compose-acts">
              <button type="button" class="dtc-btn primary" @click="submitDraft('oneshot')">加入仅本轮</button>
              <button type="button" class="dtc-btn soft" @click="submitDraft('persist')">加入持续生效</button>
              <button type="button" class="dtc-btn" @click="submitDraft('input')">塞进输入框</button>
            </div>
          </div>
        </section>

        <!-- 常用导演指令模板 -->
        <section class="dtc-sec-card">
          <div class="dtc-sec-title">
            <span>常用导演指令</span>
            <span class="dtc-pill">{{ filteredPresets.length }} 条</span>
          </div>
          <div v-if="!filteredPresets.length" class="dtc-empty">没有匹配的模板</div>
          <div v-else class="dtc-preset-list">
            <div v-for="p in filteredPresets" :key="p.id" class="dtc-preset-item">
              <div class="dtc-preset-top">
                <span class="dtc-preset-name">{{ p.title }}</span>
                <span class="dtc-pill">{{ p.tag }}</span>
              </div>
              <div class="dtc-preset-desc">{{ p.body }}</div>
              <div class="dtc-card-acts">
                <button type="button" class="dtc-btn sm primary" @click="quickAddPreset(p, 'oneshot')">+ 仅本轮</button>
                <button type="button" class="dtc-btn sm soft" @click="quickAddPreset(p, 'persist')">+ 持续</button>
                <button type="button" class="dtc-btn sm" @click="fillDraftFromPreset(p)">改写后用</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 世界 App 动态素材（默认只展开非空 App） -->
        <section class="dtc-sec-card">
          <div class="dtc-sec-title">
            <span>世界 App 动态素材</span>
            <span class="dtc-pill">{{ filteredFilledApps.length }} 个有内容</span>
          </div>

          <div v-if="!filteredFilledApps.length" class="dtc-empty">
            {{ activeQuery ? '没有匹配的世界 App 片段' : '暂无已产出的世界 App 动态内容；在世界平板里游玩后会自动出现在这里。' }}
          </div>

          <details
            v-for="app in filteredFilledApps"
            :key="app.appId"
            class="dtc-app-group"
            open
          >
            <summary class="dtc-app-sum">
              <span>{{ app.appName }}</span>
              <span class="dtc-card-acts">
                <span class="dtc-pill rose">{{ app.filledCount }} 项 · {{ formatNum(app.totalChars) }} 字</span>
                <button
                  type="button"
                  class="dtc-btn sm"
                  title="将该应用已产出内容写入角色世界书"
                  @click.stop.prevent="onArchiveAppWb(app.appId, app.appName)"
                >
                  存世界书
                </button>
              </span>
            </summary>
            <div class="dtc-app-segs">
              <div v-for="seg in app.segments.filter(s => s.hasContent)" :key="seg.segId" class="dtc-seg-row">
                <div class="dtc-seg-top">
                  <strong>{{ seg.name }}</strong>
                  <span class="dtc-pill">{{ formatNum(seg.chars) }} 字</span>
                </div>
                <div class="dtc-seg-body">{{ seg.body }}</div>
                <div class="dtc-card-acts">
                  <button type="button" class="dtc-btn sm primary" @click="quickAddSeg(seg, 'oneshot')">+ 仅本轮</button>
                  <button type="button" class="dtc-btn sm soft" @click="quickAddSeg(seg, 'persist')">+ 持续</button>
                  <button type="button" class="dtc-btn sm" @click="quickAddSeg(seg, 'input')">写输入框</button>
                </div>
              </div>
            </div>
          </details>

          <details v-if="snap.emptyApps.length && !activeQuery" class="dtc-empty-apps">
            <summary>另有 {{ snap.emptyApps.length }} 个当前暂无内容的世界 App（点击查看）</summary>
            <div style="margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px;">
              <span v-for="e in snap.emptyApps" :key="e.appId" class="dtc-pill">{{ e.appName }}</span>
            </div>
          </details>
        </section>
      </aside>

      <!-- 右栏：三轨生命周期 -->
      <main class="dtc-iw-tracks" aria-label="生效轨道管理">
        <nav class="dtc-track-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="dtc-track-tab"
            :class="{ on: activeTrack === 'oneshot' }"
            :aria-selected="activeTrack === 'oneshot'"
            @click="activeTrack = 'oneshot'"
          >
            <span>仅本轮生效</span>
            <span class="dtc-count-badge">{{ snap.activeOneShotCount }}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="dtc-track-tab"
            :class="{ on: activeTrack === 'persist' }"
            :aria-selected="activeTrack === 'persist'"
            @click="activeTrack = 'persist'"
          >
            <span>持续生效</span>
            <span class="dtc-count-badge">{{ snap.activePersistCount }}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="dtc-track-tab"
            :class="{ on: activeTrack === 'archive' }"
            :aria-selected="activeTrack === 'archive'"
            @click="openArchiveTrack"
          >
            <span>永久归档</span>
            <span class="dtc-count-badge">{{ snap.embeddedExtras.length + wbEntries.length }}</span>
          </button>
        </nav>

        <!-- 轨 1：仅本轮生效 -->
        <div v-if="activeTrack === 'oneshot'" class="dtc-track-pane" role="tabpanel">
          <div class="dtc-track-hint">
            这里的指令会在你发送下一条消息时送给 AI，<strong>收到真实 AI 回复后自动卸除</strong>；如果 API 报错或中途点停止，会稳稳保留在这里方便重试。
          </div>

          <div v-if="!snap.oneshots.length" class="dtc-empty">
            暂无「仅本轮生效」条目。可以从左侧一键加入导演指令、世界 App 素材，或点击「+ 手写指令」。
          </div>

          <article
            v-for="item in snap.oneshots"
            :key="item.id"
            class="dtc-card"
            :class="{ paused: !item.enabled }"
          >
            <div class="dtc-card-head">
              <div class="dtc-card-meta">
                <label class="dtc-switch">
                  <input
                    type="checkbox"
                    :checked="item.enabled"
                    @change="onToggleOneShot(item.id, !item.enabled)"
                  />
                </label>
                <span class="dtc-card-title">{{ item.title }}</span>
                <span class="dtc-pill rose">D{{ item.depth }}</span>
                <span class="dtc-pill">{{ item.role }}</span>
                <span class="dtc-pill">{{ item.sourceName }}</span>
                <span class="dtc-pill">~{{ estimateTokens(item.body) }} tok</span>
              </div>
              <div class="dtc-card-acts">
                <button type="button" class="dtc-btn sm" @click="startEdit('oneshot', item)">
                  {{ editingKey === 'oneshot:' + item.id ? '取消编辑' : '编辑' }}
                </button>
                <button type="button" class="dtc-btn sm soft" @click="onPromote(item.id)">转持续</button>
                <button type="button" class="dtc-btn sm" @click="onDraftAppend(item.title, item.body)">写输入框</button>
                <button
                  type="button"
                  class="dtc-btn sm danger"
                  @click="requestDelete('oneshot:' + item.id, () => onDeleteOneShot(item.id))"
                >
                  {{ pendingDeleteKey === 'oneshot:' + item.id ? '确认删除' : '删除' }}
                </button>
              </div>
            </div>

            <div v-if="editingKey === 'oneshot:' + item.id" class="dtc-compose-grid">
              <input v-model="editForm.title" type="text" class="dtc-input" />
              <textarea v-model="editForm.body" class="dtc-textarea"></textarea>
              <div class="dtc-compose-opts">
                <label>
                  深度
                  <select v-model.number="editForm.depth" class="dtc-select">
                    <option v-for="d in DEPTH_OPTIONS" :key="d" :value="d">D{{ d }}</option>
                  </select>
                </label>
                <label>
                  身份
                  <select v-model="editForm.role" class="dtc-select">
                    <option value="system">system</option>
                    <option value="user">user</option>
                    <option value="assistant">assistant</option>
                  </select>
                </label>
                <label class="dtc-switch">
                  <input v-model="editForm.shouldScan" type="checkbox" />
                  <span>触发世界书扫描</span>
                </label>
                <button type="button" class="dtc-btn sm primary" @click="saveEdit('oneshot', item.id)">保存修改</button>
              </div>
            </div>
            <pre v-else class="dtc-card-body">{{ item.body }}</pre>
          </article>
        </div>

        <!-- 轨 2：持续生效 -->
        <div v-else-if="activeTrack === 'persist'" class="dtc-track-pane" role="tabpanel">
          <div class="dtc-track-hint">
            这里的设定每轮自动生效，与原注入台共享同一份持久化数据，可随时暂停、改字或调整深度。
          </div>

          <div v-if="!snap.persists.length" class="dtc-empty">
            暂无持续生效的常驻注入。需要长期提醒 AI 的设定或剧情约定可以放这里。
          </div>

          <article
            v-for="m in snap.persists"
            :key="m.id"
            class="dtc-card"
            :class="{ paused: !m.enabled }"
          >
            <div class="dtc-card-head">
              <div class="dtc-card-meta">
                <label class="dtc-switch">
                  <input
                    type="checkbox"
                    :checked="m.enabled"
                    @change="onTogglePersist(m.id, !m.enabled)"
                  />
                </label>
                <span class="dtc-card-title">{{ m.title }}</span>
                <span class="dtc-pill lav">D{{ m.depth }}</span>
                <span class="dtc-pill">{{ m.role }}</span>
                <span class="dtc-pill">{{ m.sourceName }}</span>
                <span class="dtc-pill">~{{ estimateTokens(m.body) }} tok</span>
              </div>
              <div class="dtc-card-acts">
                <button type="button" class="dtc-btn sm" @click="startEdit('persist', m)">
                  {{ editingKey === 'persist:' + m.id ? '取消编辑' : '编辑' }}
                </button>
                <button type="button" class="dtc-btn sm" @click="onDemote(m.id)">转仅本轮</button>
                <button
                  type="button"
                  class="dtc-btn sm danger"
                  @click="requestDelete('persist:' + m.id, () => onDeletePersist(m.id))"
                >
                  {{ pendingDeleteKey === 'persist:' + m.id ? '确认删除' : '删除' }}
                </button>
              </div>
            </div>

            <div v-if="editingKey === 'persist:' + m.id" class="dtc-compose-grid">
              <input v-model="editForm.title" type="text" class="dtc-input" />
              <textarea v-model="editForm.body" class="dtc-textarea"></textarea>
              <div class="dtc-compose-opts">
                <label>
                  深度
                  <select v-model.number="editForm.depth" class="dtc-select">
                    <option v-for="d in DEPTH_OPTIONS" :key="d" :value="d">D{{ d }}</option>
                  </select>
                </label>
                <label>
                  身份
                  <select v-model="editForm.role" class="dtc-select">
                    <option value="system">system</option>
                    <option value="user">user</option>
                    <option value="assistant">assistant</option>
                  </select>
                </label>
                <label class="dtc-switch">
                  <input v-model="editForm.shouldScan" type="checkbox" />
                  <span>触发世界书扫描</span>
                </label>
                <button type="button" class="dtc-btn sm primary" @click="saveEdit('persist', m.id)">保存修改</button>
              </div>
            </div>
            <pre v-else class="dtc-card-body">{{ m.body }}</pre>
          </article>

          <!-- 系统/应用后台自动挂载（透明可见、可一键卸载） -->
          <details v-if="snap.systemMounts.length" class="dtc-sec-card">
            <summary class="dtc-app-sum" style="padding: 0;">
              <span>世界模块后台自动挂载（{{ snap.systemMounts.length }} 项）</span>
            </summary>
            <div style="margin-top: 10px; display: flex; flex-direction: column; gap: 8px;">
              <article v-for="s in snap.systemMounts" :key="s.id" class="dtc-card">
                <div class="dtc-card-head">
                  <div class="dtc-card-meta">
                    <span class="dtc-card-title">{{ s.title }}</span>
                    <span class="dtc-pill sky">D{{ s.depth }}</span>
                    <span class="dtc-pill">{{ s.source }}</span>
                    <span class="dtc-pill">{{ formatNum(s.chars) }} 字</span>
                  </div>
                  <button
                    type="button"
                    class="dtc-btn sm danger"
                    @click="requestDelete('sys:' + s.id, () => onRemoveSysMount(s.id))"
                  >
                    {{ pendingDeleteKey === 'sys:' + s.id ? '确认卸载' : '卸载' }}
                  </button>
                </div>
                <pre class="dtc-card-body">{{ s.content }}</pre>
              </article>
            </div>
          </details>
        </div>

        <!-- 轨 3：永久归档（楼层嵌入 + 世界书条目） -->
        <div v-else class="dtc-track-pane" role="tabpanel">
          <div class="dtc-track-hint">
            将重要剧情补充、手机事件或档案永久写入指定 AI 楼层或角色世界书；每步均可定位查看与撤回。
          </div>

          <!-- 嵌入指定楼层 -->
          <section class="dtc-sec-card">
            <div class="dtc-sec-title">
              <span>嵌入指定 AI 楼层</span>
              <span class="dtc-pill">已嵌入 {{ snap.embeddedExtras.length }} 条</span>
            </div>
            <div class="dtc-compose-grid">
              <div class="dtc-compose-opts">
                <label>
                  目标楼层
                  <select v-model="floorForm.targetId" class="dtc-select">
                    <option value="">最新 AI 楼层</option>
                    <option v-for="f in snap.floors" :key="f.messageId" :value="String(f.messageId)">
                      #{{ f.messageId }} · {{ f.snippet }}
                    </option>
                  </select>
                </label>
                <input v-model="floorForm.title" type="text" class="dtc-input" style="flex: 1; min-width: 160px;" placeholder="归档标题（如：雨夜电话记录）" />
              </div>
              <textarea v-model="floorForm.body" class="dtc-textarea" placeholder="要永久嵌入该楼层尾部的补充正文…"></textarea>
              <div class="dtc-compose-acts">
                <button type="button" class="dtc-btn primary" :disabled="busy" @click="onEmbedToFloor">嵌入楼层</button>
              </div>
            </div>

            <div v-if="snap.embeddedExtras.length" style="margin-top: 10px; display: flex; flex-direction: column; gap: 8px;">
              <article v-for="ex in snap.embeddedExtras" :key="ex.messageId + ':' + ex.batchId" class="dtc-card">
                <div class="dtc-card-head">
                  <div class="dtc-card-meta">
                    <span class="dtc-pill rose">#{{ ex.messageId }} 楼</span>
                    <span class="dtc-card-title">{{ ex.title || '楼层补充' }}</span>
                    <span class="dtc-pill">{{ formatNum(ex.body.length) }} 字</span>
                  </div>
                  <div class="dtc-card-acts">
                    <button type="button" class="dtc-btn sm" @click="locateFloor(ex.messageId)">定位</button>
                    <button
                      type="button"
                      class="dtc-btn sm"
                      @click="startFloorEdit(ex.messageId, ex.batchId, ex.body)"
                    >
                      {{ editingFloorKey === ex.messageId + ':' + ex.batchId ? '取消' : '编辑' }}
                    </button>
                    <button
                      type="button"
                      class="dtc-btn sm danger"
                      @click="requestDelete('fl:' + ex.messageId + ':' + ex.batchId, () => onDeleteFloorExtra(ex.messageId, ex.batchId))"
                    >
                      {{ pendingDeleteKey === 'fl:' + ex.messageId + ':' + ex.batchId ? '确认撤回' : '撤回' }}
                    </button>
                  </div>
                </div>
                <div v-if="editingFloorKey === ex.messageId + ':' + ex.batchId" class="dtc-compose-grid">
                  <textarea v-model="floorEditBody" class="dtc-textarea"></textarea>
                  <button type="button" class="dtc-btn sm primary" :disabled="busy" @click="saveFloorEdit(ex.messageId, ex.batchId)">
                    保存楼层正文
                  </button>
                </div>
                <pre v-else class="dtc-card-body">{{ ex.body }}</pre>
              </article>
            </div>
          </section>

          <!-- 世界书同步条目 -->
          <section class="dtc-sec-card">
            <div class="dtc-sec-title">
              <span>角色世界书同步条目</span>
              <button type="button" class="dtc-btn sm" :disabled="wbLoading" @click="reloadWbEntries">
                {{ wbLoading ? '读取中…' : '刷新条目' }}
              </button>
            </div>
            <div v-if="wbLoading" class="dtc-empty">正在读取角色世界书中的同步条目…</div>
            <div v-else-if="!wbEntries.length" class="dtc-empty">
              暂无注入台写入的世界书条目；点击左栏任意世界 App 旁的「存世界书」即可归档。
            </div>
            <div v-else style="display: flex; flex-direction: column; gap: 8px;">
              <article v-for="en in wbEntries" :key="en.memKey || en.uid" class="dtc-card" :class="{ paused: !en.enabled }">
                <div class="dtc-card-head">
                  <div class="dtc-card-meta">
                    <label class="dtc-switch">
                      <input
                        type="checkbox"
                        :checked="en.enabled"
                        @change="onToggleWb(en.memKey, !en.enabled)"
                      />
                    </label>
                    <span class="dtc-card-title">{{ en.name }}</span>
                    <span class="dtc-pill">{{ formatNum(en.chars) }} 字</span>
                  </div>
                  <div class="dtc-card-acts">
                    <button type="button" class="dtc-btn sm" @click="openWbEdit(en.memKey)">
                      {{ editingWbKey === en.memKey ? '收起' : '查看/编辑' }}
                    </button>
                    <button
                      type="button"
                      class="dtc-btn sm danger"
                      @click="requestDelete('wb:' + en.memKey, () => onDeleteWb(en.memKey))"
                    >
                      {{ pendingDeleteKey === 'wb:' + en.memKey ? '确认删除' : '删除' }}
                    </button>
                  </div>
                </div>
                <div v-if="editingWbKey === en.memKey" class="dtc-compose-grid">
                  <textarea v-model="wbEditBody" class="dtc-textarea"></textarea>
                  <button type="button" class="dtc-btn sm primary" :disabled="busy" @click="saveWbEdit(en.memKey)">
                    写回世界书
                  </button>
                </div>
              </article>
            </div>
          </section>
        </div>
      </main>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import {
  DIRECTOR_PRESETS,
  addOneShot,
  addPersistItem,
  archiveAppToWorldbook,
  archiveToFloor,
  collectInjectV2Snapshot,
  deleteFloorExtra,
  deletePersistItem,
  demotePersistToOneShot,
  estimateTokens,
  installInjectV2Lifecycle,
  loadSyncedWbEntries,
  locateFloor,
  patchPersistItem,
  promoteOneShotToPersist,
  readSyncedWbEntry,
  removeOneShot,
  removeSyncedWbEntry,
  removeSystemMount,
  saveSyncedWbEntry,
  sendToInputDraft,
  subscribeInjectV2,
  toggleSyncedWbEntry,
  updateFloorExtra,
  updateOneShot,
  type ActionNotice,
  type DirectorPreset,
  type InjectV2Snapshot,
  type OneShotItem,
  type PoolSegmentView,
} from '../lib/inject-v2-store';
import type { PersistMount, PersistRole, WbSyncEntryLite } from '../lib/v1-bridge';
import { pushDtcNotice } from '../lib/notice-bus';
import DtcIcon from './DtcIcon.vue';

withDefaults(defineProps<{ closable?: boolean }>(), { closable: true });
defineEmits<{ (e: 'close'): void }>();

const DEPTH_OPTIONS = [0, 1, 2, 3, 4, 6, 8] as const;

const snap = ref<InjectV2Snapshot>(collectInjectV2Snapshot());
const activeTrack = ref<'oneshot' | 'persist' | 'archive'>('oneshot');
const previewOpen = ref(false);
const composerOpen = ref(false);
const busy = ref(false);
const notice = ref<ActionNotice | null>(null);

// 中文输入法安全搜索
const rawQuery = ref('');
const activeQuery = ref('');
const imeComposing = ref(false);
function onCompositionEnd() {
  imeComposing.value = false;
  activeQuery.value = rawQuery.value.trim().toLowerCase();
}
// 非组合输入态同步搜索词
const queryNorm = computed(() => (imeComposing.value ? activeQuery.value : rawQuery.value.trim().toLowerCase()));

// 新建手写表单
const draft = reactive<{
  title: string;
  body: string;
  depth: number;
  role: PersistRole;
  shouldScan: boolean;
}>({
  title: '',
  body: '',
  depth: 1,
  role: 'system',
  shouldScan: false,
});
const draftTokens = computed(() => estimateTokens(draft.body));

// 行内编辑状态
const editingKey = ref<string | null>(null);
const editForm = reactive<{
  title: string;
  body: string;
  depth: number;
  role: PersistRole;
  shouldScan: boolean;
}>({
  title: '',
  body: '',
  depth: 1,
  role: 'system',
  shouldScan: false,
});

// 两步安全删除防误触
const pendingDeleteKey = ref<string | null>(null);
let deleteResetTimer: ReturnType<typeof setTimeout> | null = null;
function requestDelete(key: string, action: () => void | Promise<void>) {
  if (pendingDeleteKey.value !== key) {
    pendingDeleteKey.value = key;
    if (deleteResetTimer) clearTimeout(deleteResetTimer);
    deleteResetTimer = setTimeout(() => {
      if (pendingDeleteKey.value === key) pendingDeleteKey.value = null;
    }, 3500);
    return;
  }
  pendingDeleteKey.value = null;
  if (deleteResetTimer) {
    clearTimeout(deleteResetTimer);
    deleteResetTimer = null;
  }
  void action();
}

// 归档：楼层与世界书状态
const floorForm = reactive({ targetId: '', title: '', body: '' });
const editingFloorKey = ref<string | null>(null);
const floorEditBody = ref('');
const wbEntries = ref<WbSyncEntryLite[]>([]);
const wbLoading = ref(false);
const editingWbKey = ref<string | null>(null);
const wbEditBody = ref('');

// Token 雷达等级
const budgetPct = computed(() => Math.min(100, Math.round((snap.value.totalActiveTokens / 2400) * 100)));
const budgetLevel = computed(() => {
  const t = snap.value.totalActiveTokens;
  if (t <= 600) return { cls: 'lv-ok', label: '清爽', hint: '注入量轻盈，几乎不占上下文预算' };
  if (t <= 1400) return { cls: 'lv-mid', label: '适中', hint: '注入量健康，可放心发送' };
  if (t <= 2400) return { cls: 'lv-warn', label: '偏高', hint: '注入字数偏多，建议打开「最终投喂总览」检查是否可精简' };
  return { cls: 'lv-high', label: '注意精简', hint: '当前注入占用较高 Token，建议暂停暂时不用的常驻项' };
});

const filteredPresets = computed(() => {
  const q = queryNorm.value;
  if (!q) return DIRECTOR_PRESETS;
  return DIRECTOR_PRESETS.filter(
    p => p.title.toLowerCase().includes(q) || p.tag.toLowerCase().includes(q) || p.body.toLowerCase().includes(q),
  );
});

const filteredFilledApps = computed(() => {
  const q = queryNorm.value;
  if (!q) return snap.value.filledApps;
  return snap.value.filledApps
    .map(app => {
      if (app.appName.toLowerCase().includes(q)) return app;
      const segs = app.segments.filter(
        s => s.hasContent && (s.name.toLowerCase().includes(q) || s.body.toLowerCase().includes(q)),
      );
      return segs.length ? { ...app, segments: segs, filledCount: segs.length } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
});

function formatNum(n: number): string {
  return n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString('en-US');
}

function showNotice(res: ActionNotice) {
  notice.value = res;
  pushDtcNotice({ kind: res.ok ? 'success' : 'warn', message: res.msg });
}

async function runUndo() {
  const fn = notice.value?.undo;
  if (!fn) return;
  try {
    await fn();
    notice.value = { ok: true, msg: '已撤销上一步操作' };
  } catch (e: any) {
    notice.value = { ok: false, msg: `撤销失败：${e?.message || e}` };
  }
  refreshAll();
}

function refreshAll() {
  snap.value = collectInjectV2Snapshot();
}

function submitDraft(target: 'oneshot' | 'persist' | 'input') {
  const title = draft.title.trim() || '手写指令';
  const body = draft.body.trim();
  if (!body) {
    showNotice({ ok: false, msg: '请先输入要注入的正文内容' });
    return;
  }
  if (target === 'oneshot') {
    showNotice(addOneShot({ title, body, sourceName: '手写', depth: draft.depth, role: draft.role, shouldScan: draft.shouldScan }));
    activeTrack.value = 'oneshot';
  } else if (target === 'persist') {
    showNotice(addPersistItem({ title, body, sourceName: '手写', depth: draft.depth, role: draft.role, shouldScan: draft.shouldScan }));
    activeTrack.value = 'persist';
  } else {
    showNotice(sendToInputDraft(title, body));
  }
  draft.title = '';
  draft.body = '';
  composerOpen.value = false;
  refreshAll();
}

function quickAddPreset(p: DirectorPreset, target: 'oneshot' | 'persist') {
  if (target === 'oneshot') {
    showNotice(addOneShot({ title: p.title, body: p.body, sourceName: '导演模板', depth: p.depth, role: p.role }));
    activeTrack.value = 'oneshot';
  } else {
    showNotice(addPersistItem({ title: p.title, body: p.body, sourceName: '导演模板', depth: p.depth, role: p.role }));
    activeTrack.value = 'persist';
  }
  refreshAll();
}

function fillDraftFromPreset(p: DirectorPreset) {
  draft.title = p.title;
  draft.body = p.body;
  draft.depth = p.depth;
  draft.role = p.role;
  composerOpen.value = true;
}

function quickAddSeg(seg: PoolSegmentView, target: 'oneshot' | 'persist' | 'input') {
  const title = `${seg.appName}·${seg.name}`;
  if (target === 'oneshot') {
    showNotice(addOneShot({ title, body: seg.body, sourceName: seg.appName, depth: 1, role: 'system' }));
    activeTrack.value = 'oneshot';
  } else if (target === 'persist') {
    showNotice(addPersistItem({ title, body: seg.body, source: seg.appId, sourceName: seg.appName, kind: seg.kind }));
    activeTrack.value = 'persist';
  } else {
    showNotice(sendToInputDraft(title, seg.body));
  }
  refreshAll();
}

async function onArchiveAppWb(appId: string, appName: string) {
  busy.value = true;
  try {
    showNotice(await archiveAppToWorldbook(appId, appName));
    if (activeTrack.value === 'archive') await reloadWbEntries();
  } finally {
    busy.value = false;
  }
}

function startEdit(kind: 'oneshot' | 'persist', item: OneShotItem | PersistMount) {
  const key = `${kind}:${item.id}`;
  if (editingKey.value === key) {
    editingKey.value = null;
    return;
  }
  editingKey.value = key;
  editForm.title = item.title;
  editForm.body = item.body;
  editForm.depth = item.depth;
  editForm.role = item.role;
  editForm.shouldScan = item.shouldScan;
}

function saveEdit(kind: 'oneshot' | 'persist', id: string) {
  if (!editForm.body.trim()) {
    showNotice({ ok: false, msg: '正文不能为空' });
    return;
  }
  const ok =
    kind === 'oneshot'
      ? updateOneShot(id, { ...editForm })
      : patchPersistItem(id, { ...editForm });
  editingKey.value = null;
  showNotice({ ok, msg: ok ? '已保存修改并同步到下一轮' : '保存失败' });
  refreshAll();
}

function onToggleOneShot(id: string, enabled: boolean) {
  updateOneShot(id, { enabled });
  refreshAll();
}
function onDeleteOneShot(id: string) {
  removeOneShot(id);
  showNotice({ ok: true, msg: '已移除该本轮指令' });
  refreshAll();
}
function onPromote(id: string) {
  showNotice(promoteOneShotToPersist(id));
  refreshAll();
}
function onDraftAppend(title: string, body: string) {
  showNotice(sendToInputDraft(title, body));
}

function onTogglePersist(id: string, enabled: boolean) {
  patchPersistItem(id, { enabled });
  refreshAll();
}
function onDeletePersist(id: string) {
  deletePersistItem(id);
  showNotice({ ok: true, msg: '已删除该持续生效条目' });
  refreshAll();
}
function onDemote(id: string) {
  showNotice(demotePersistToOneShot(id));
  refreshAll();
}
function onRemoveSysMount(id: string) {
  const ok = removeSystemMount(id);
  showNotice({ ok, msg: ok ? '已卸载该自动挂载项' : '卸载失败' });
  refreshAll();
}

// 归档操作
async function openArchiveTrack() {
  activeTrack.value = 'archive';
  if (!wbEntries.value.length) await reloadWbEntries();
}

async function reloadWbEntries() {
  wbLoading.value = true;
  try {
    wbEntries.value = await loadSyncedWbEntries();
  } finally {
    wbLoading.value = false;
  }
}

async function onEmbedToFloor() {
  if (!floorForm.body.trim()) {
    showNotice({ ok: false, msg: '请输入要嵌入楼层的正文内容' });
    return;
  }
  busy.value = true;
  try {
    const tid = floorForm.targetId ? Number(floorForm.targetId) : null;
    const res = await archiveToFloor({
      title: floorForm.title.trim() || '楼层归档',
      body: floorForm.body,
      targetFloorId: Number.isFinite(tid) ? tid : null,
    });
    showNotice(res);
    if (res.ok) {
      floorForm.title = '';
      floorForm.body = '';
      refreshAll();
    }
  } finally {
    busy.value = false;
  }
}

function startFloorEdit(messageId: number, batchId: string, body: string) {
  const key = `${messageId}:${batchId}`;
  if (editingFloorKey.value === key) {
    editingFloorKey.value = null;
    return;
  }
  editingFloorKey.value = key;
  floorEditBody.value = body;
}

async function saveFloorEdit(messageId: number, batchId: string) {
  busy.value = true;
  try {
    showNotice(await updateFloorExtra(messageId, batchId, floorEditBody.value));
    editingFloorKey.value = null;
    refreshAll();
  } finally {
    busy.value = false;
  }
}

async function onDeleteFloorExtra(messageId: number, batchId: string) {
  busy.value = true;
  try {
    showNotice(await deleteFloorExtra(messageId, batchId));
    refreshAll();
  } finally {
    busy.value = false;
  }
}

async function onToggleWb(memKey: string, enabled: boolean) {
  await toggleSyncedWbEntry(memKey, enabled);
  await reloadWbEntries();
}

async function onDeleteWb(memKey: string) {
  const ok = await removeSyncedWbEntry(memKey);
  showNotice({ ok, msg: ok ? '已从世界书删除该同步条目' : '删除失败' });
  if (editingWbKey.value === memKey) editingWbKey.value = null;
  await reloadWbEntries();
}

async function openWbEdit(memKey: string) {
  if (editingWbKey.value === memKey) {
    editingWbKey.value = null;
    return;
  }
  editingWbKey.value = memKey;
  wbEditBody.value = await readSyncedWbEntry(memKey);
}

async function saveWbEdit(memKey: string) {
  busy.value = true;
  try {
    const ok = await saveSyncedWbEntry(memKey, wbEditBody.value);
    showNotice({ ok, msg: ok ? '已写回角色世界书' : '写回失败' });
    editingWbKey.value = null;
    await reloadWbEntries();
  } finally {
    busy.value = false;
  }
}

let unsub: (() => void) | null = null;
onMounted(() => {
  installInjectV2Lifecycle();
  unsub = subscribeInjectV2(refreshAll);
  refreshAll();
});
onBeforeUnmount(() => {
  unsub?.();
  if (deleteResetTimer) clearTimeout(deleteResetTimer);
});
</script>

<style scoped lang="scss" src="./inject-workbench.scss"></style>

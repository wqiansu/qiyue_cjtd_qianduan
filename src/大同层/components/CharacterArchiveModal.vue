<template>
  <div
    id="dtc-modal-archive"
    class="dtc-arch-mask"
    role="dialog"
    aria-modal="true"
    :aria-label="actor.name + ' 人物典藏全览'"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-arch-dialog" :style="dialogStyle">
      <div class="dtc-arch-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <!-- 顶栏（支持拖动窗口 + 双击还原） -->
      <header class="dtc-arch-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-ah-title-grp">
          <span class="dtc-ah-crest"><DtcIcon name="star" :size="15" /></span>
          <div>
            <h2 class="dtc-ah-name">{{ actor.name }} · 人物典藏档案</h2>
            <p class="dtc-ah-sub">{{ headerSub }}</p>
          </div>
        </div>

        <nav class="dtc-arch-tabs" role="tablist" aria-label="典藏档案分区">
          <button
            v-for="t in archiveTabs"
            :key="t.id"
            :id="'dtc-arch-tab-' + t.id"
            type="button"
            role="tab"
            class="dtc-atab"
            :class="{ on: tab === t.id }"
            :aria-selected="tab === t.id"
            @click="tab = t.id"
          >
            <DtcIcon :name="t.icon" :size="13" />
            <span>{{ t.label }}</span>
          </button>
        </nav>

        <div class="dtc-ah-actions">
          <button
            id="dtc-arch-edit-btn"
            type="button"
            class="dtc-arch-edit"
            :class="{ on: editMode }"
            @click="editMode = !editMode"
          >
            <DtcIcon name="sliders" :size="12" />
            <span>{{ editMode ? '完成编辑' : '编辑变量' }}</span>
          </button>
          <button type="button" class="dtc-arch-close" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-arch-close" type="button" class="dtc-arch-close" aria-label="关闭典藏档案" @click="$emit('close')">
            <DtcIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <!-- 主体双栏 -->
      <div class="dtc-arch-body">
        <!-- 左侧：大画幅切角光锥收藏卡 + 实时总览 -->
        <aside class="dtc-arch-left">
          <div
            id="dtc-arch-portrait"
            class="dtc-arch-cone"
            :class="{ clickable: !!portraitUrl }"
            title="点击查看高清原图"
            @click="portraitUrl && $emit('open-lightbox', portraitUrl)"
          >
            <img v-if="portraitUrl" :src="portraitUrl" :alt="actor.name" />
            <div v-else class="dtc-arch-mono">{{ (actor.name || '此').slice(0, 1) }}</div>
            <svg class="dtc-arch-cone-svg" viewBox="0 0 220 310" preserveAspectRatio="none" aria-hidden="true">
              <polygon points="16,1 219,1 219,294 204,309 1,309 1,16" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.88" />
              <polygon points="20,6 214,6 214,290 200,304 6,304 6,20" fill="none" stroke="currentColor" stroke-width="0.6" opacity="0.45" />
            </svg>
            <button
              v-if="!isUser"
              type="button"
              class="dtc-arch-presence clickable"
              :class="actor.present ? 'here' : 'away'"
              title="点击切换该角色在场/离场状态"
              @click.stop="onTogglePresence"
            >
              <i></i>{{ actor.present ? '此刻在场' : '暂离此地' }}
            </button>
            <span v-else class="dtc-arch-presence user"><i></i>主角</span>
          </div>

          <!-- 编辑模式下：自定义头像上传/清除 -->
          <div v-if="editMode" class="dtc-arch-ava-acts">
            <label class="dtc-arch-mini-btn">
              <DtcIcon name="gallery" :size="12" />
              <span>替换立绘头像</span>
              <input type="file" accept="image/*" hidden @change="onUploadAvatar" />
            </label>
            <button type="button" class="dtc-arch-mini-btn" @click="onClearAvatar">恢复默认</button>
          </div>

          <div v-if="titleInfo.primary" class="dtc-arch-titles">
            <span class="dtc-at-badge">
              <DtcIcon name="crown" :size="11" />
              <span>{{ titleInfo.primary }}</span>
            </span>
            <span v-for="t in titleInfo.extras" :key="t" class="dtc-at-sub">{{ t }}</span>
          </div>

          <div v-if="moodCrystals.length" class="dtc-arch-moods">
            <span
              v-for="m in moodCrystals"
              :key="m.full"
              class="dtc-am-chip"
              :class="'tone-' + m.tone"
              :title="m.full"
            >
              {{ m.core }}
            </span>
          </div>

          <div v-if="!isUser && actor.metrics.length" class="dtc-arch-metrics">
            <div v-for="m in actor.metrics" :key="m.key" class="dtc-am-bar">
              <span class="dtc-amb-k">{{ m.label }}</span>
              <input
                v-if="editMode"
                type="range"
                min="0"
                max="100"
                class="dtc-amb-range"
                :value="m.value"
                @change="onEditMetric(m.key, ($event.target as HTMLInputElement).value)"
              />
              <span v-else class="dtc-amb-tr"><i :style="{ width: m.value + '%', background: metricGem(m.cls).grad }"></i></span>
              <strong class="dtc-amb-v">{{ m.value }}</strong>
            </div>
          </div>

          <div v-if="actor.currencies.length" class="dtc-arch-curr">
            <div v-for="c in actor.currencies" :key="c.label" class="dtc-ac-row">
              <DtcIcon name="coin" :size="14" />
              <span>{{ c.label }}</span>
              <input
                v-if="editMode && isUser"
                type="text"
                class="dtc-ac-inp"
                :value="c.value"
                @change="onEditCurrency(c.label, ($event.target as HTMLInputElement).value)"
              />
              <strong v-else>{{ c.value }}</strong>
            </div>
          </div>

          <div v-if="actor.headline.length" class="dtc-arch-kv">
            <div v-for="h in actor.headline" :key="h.label" class="dtc-akv-row">
              <span>{{ h.label }}</span>
              <strong>{{ h.value }}</strong>
            </div>
          </div>
        </aside>

        <!-- 右侧：宽屏全量变量展厅（支持在线增删改） -->
        <section class="dtc-arch-right">
          <!-- 分区 1：全量属性、状态与心体 -->
          <div v-if="tab === 'overview'" class="dtc-arch-pane">
            <div v-if="actor.attrs.length" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="star" :size="13" />
                <span>全量属性维度（共 {{ actor.attrs.length }} 项）</span>
              </div>
              <div class="dtc-arch-attr-grid">
                <div v-for="a in actor.attrs" :key="a.name" class="dtc-aag-cell">
                  <div class="dtc-aag-top">
                    <span>{{ a.name }}</span>
                    <em class="dtc-aag-roman">{{ evaluateAxisStage(a.value, 'attr').roman }}</em>
                    <input
                      v-if="editMode"
                      type="number"
                      class="dtc-aag-num"
                      :value="a.value"
                      @change="onEditAttr(a.name, ($event.target as HTMLInputElement).value)"
                    />
                    <strong v-else>{{ a.value }}</strong>
                  </div>
                  <div class="dtc-aag-bar"><i :style="{ width: a.pct + '%', background: attrGemGrad(a.name) }"></i></div>
                </div>
              </div>
            </div>

            <div class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="status" :size="13" />
                <span>当前状态印记（{{ actor.status.length }} 项）</span>
                <button v-if="editMode" type="button" class="dtc-as-add" @click="toggleAdder('status')">
                  {{ adderKind === 'status' ? '收起' : '+ 新增状态' }}
                </button>
              </div>
              <div v-if="editMode && adderKind === 'status'" class="dtc-adder-box">
                <input v-model.trim="addForm.name" type="text" placeholder="状态名称（如：微醺）" />
                <input v-model.trim="addForm.a" type="text" placeholder="效果描述" />
                <input v-model.trim="addForm.b" type="text" placeholder="持续时间（如：半日）" />
                <button type="button" class="dtc-as-save" @click="submitAdder">写入</button>
              </div>
              <div v-if="actor.status.length" class="dtc-arch-status-grid">
                <article v-for="st in actor.status" :key="st.name" class="dtc-ast-card">
                  <div class="dtc-ast-top">
                    <strong>{{ st.name }}</strong>
                    <span>{{ st.duration || '长期' }}</span>
                    <button
                      v-if="editMode"
                      type="button"
                      class="dtc-ast-del"
                      title="移除此状态"
                      @click="onDeleteEntry('status', st.name)"
                    >
                      <DtcIcon name="close" :size="11" />
                    </button>
                  </div>
                  <p v-if="st.effect">{{ st.effect }}</p>
                  <em v-if="st.source">来源：{{ st.source }}</em>
                </article>
              </div>
            </div>

            <div v-if="actor.fields.length" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="body" :size="13" />
                <span>心声、姿态与容貌档案</span>
              </div>
              <div class="dtc-arch-field-grid">
                <article v-for="f in actor.fields" :key="f.label" class="dtc-af-card" :class="{ kai: f.label === '内心想法' || f.label === '本能渴望' }">
                  <header>{{ f.label }}</header>
                  <textarea
                    v-if="editMode"
                    class="dtc-af-ta"
                    :value="f.value"
                    rows="3"
                    @change="onEditField(f.label, ($event.target as HTMLTextAreaElement).value)"
                  ></textarea>
                  <p v-else>{{ f.value }}</p>
                </article>
              </div>
            </div>

            <div v-if="actor.extra.length" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="spark" :size="13" />
                <span>隐藏与扩展变量（{{ actor.extra.length }} 项）</span>
              </div>
              <div class="dtc-arch-field-grid">
                <article v-for="ex in actor.extra" :key="ex.label" class="dtc-af-card">
                  <header>{{ ex.label }}</header>
                  <p>{{ ex.value }}</p>
                </article>
              </div>
            </div>
          </div>

          <!-- 分区 2：衣橱典藏（编辑态支持一键穿着/破损切换与增删） -->
          <div v-else-if="tab === 'wardrobe'" class="dtc-arch-pane">
            <div v-if="editMode" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="top" :size="13" />
                <span>在线衣橱管理（一键切换穿着与破损状态）</span>
                <button type="button" class="dtc-as-add" @click="toggleAdder('clothing')">
                  {{ adderKind === 'clothing' ? '收起' : '+ 新增衣物' }}
                </button>
              </div>
              <div v-if="adderKind === 'clothing'" class="dtc-adder-box">
                <input v-model.trim="addForm.name" type="text" placeholder="衣物名称（如：月白真丝睡裙）" />
                <input v-model.trim="addForm.a" type="text" placeholder="部位（上衣/下装/内衣/袜饰/头饰/连衣裙）" />
                <input v-model.trim="addForm.b" type="text" placeholder="款式与材质描述" />
                <button type="button" class="dtc-as-save" @click="submitAdder">写入</button>
              </div>
              <div class="dtc-edit-list">
                <div v-for="c in actor.clothing" :key="c.name" class="dtc-el-row">
                  <strong>{{ c.name }}</strong>
                  <span class="dtc-el-part">{{ c.part || '衣物' }}</span>
                  <button type="button" class="dtc-el-chip" @click="onToggleClothing(c.name, '穿着情况')">
                    {{ c.wearing || '穿着' }}
                  </button>
                  <button type="button" class="dtc-el-chip" @click="onToggleClothing(c.name, '破损状态')">
                    {{ c.damage || '完好无缺' }}
                  </button>
                  <button type="button" class="dtc-ast-del" @click="onDeleteEntry('clothing', c.name)">
                    <DtcIcon name="close" :size="11" />
                  </button>
                </div>
              </div>
            </div>
            <WardrobeSlots :actor="actor" />
          </div>

          <!-- 分区 3：行囊与技艺密录 -->
          <div v-else-if="tab === 'vault'" class="dtc-arch-pane">
            <div v-if="editMode" class="dtc-arch-sec">
              <div class="dtc-as-head">
                <DtcIcon name="bag" :size="13" />
                <span>行囊与技艺在线增删</span>
                <button type="button" class="dtc-as-add" @click="toggleAdder('item')">+ 新增物品</button>
                <button type="button" class="dtc-as-add" @click="toggleAdder('skill')">+ 新增技艺</button>
              </div>
              <div v-if="adderKind === 'item' || adderKind === 'skill'" class="dtc-adder-box">
                <input v-model.trim="addForm.name" type="text" :placeholder="adderKind === 'item' ? '物品名称' : '技艺名称'" />
                <input v-model.trim="addForm.a" type="text" :placeholder="adderKind === 'item' ? '数量（默认 1）' : '等级（如：精通）'" />
                <input v-model.trim="addForm.b" type="text" placeholder="简短描述" />
                <button type="button" class="dtc-as-save" @click="submitAdder">写入</button>
              </div>
              <div class="dtc-edit-list">
                <div v-for="it in actor.items" :key="'it:' + it.name" class="dtc-el-row">
                  <strong>{{ it.name }}</strong>
                  <span class="dtc-el-part">物品 ×{{ it.qty ?? 1 }}</span>
                  <button type="button" class="dtc-ast-del" @click="onDeleteEntry('item', it.name)">
                    <DtcIcon name="close" :size="11" />
                  </button>
                </div>
                <div v-for="sk in actor.skills" :key="'sk:' + sk.name" class="dtc-el-row">
                  <strong>{{ sk.name }}</strong>
                  <span class="dtc-el-part">技艺 · {{ sk.level || '已习得' }}</span>
                  <button type="button" class="dtc-ast-del" @click="onDeleteEntry('skill', sk.name)">
                    <DtcIcon name="close" :size="11" />
                  </button>
                </div>
              </div>
            </div>
            <div class="dtc-arch-split">
              <VaultInventory :actor="actor" mode="bag" />
              <VaultInventory :actor="actor" mode="skills" />
            </div>
          </div>

          <!-- 分区 4：角色本地画廊 -->
          <div v-else class="dtc-arch-pane">
            <div v-if="!galleryItems.length" class="dtc-arch-empty">
              当前角色暂无额外本地画廊立绘，可在「本地图库」中添加多张立绘自动归档展示。
            </div>
            <div v-else class="dtc-arch-gallery">
              <button
                v-for="(g, gi) in galleryItems"
                :key="g.fileName + ':' + gi"
                type="button"
                class="dtc-ag-card"
                @click="$emit('open-lightbox', g.thumbUrl || g.fullRef)"
              >
                <img v-if="g.thumbUrl" :src="g.thumbUrl" :alt="g.fileName" loading="lazy" />
                <span v-else class="dtc-ag-wait">缩略图载入中</span>
                <span class="dtc-ag-cap">{{ g.fileName }}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import DtcIcon, { type DtcIconName } from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import WardrobeSlots from './WardrobeSlots.vue';
import VaultInventory from './VaultInventory.vue';
import { useModalWindow } from '../lib/modal-window';
import { getLocalGalleryPage, type LocalGalleryPageItem, type SnapActor } from '../lib/v1-bridge';
import {
  attrGemGrad,
  evaluateAxisStage,
  METRIC_GEM_MAP,
  parseIdentityTitles,
  parseMoodCrystals,
  type GemMeta,
} from '../lib/dossier-actions';
import {
  addActorEntryLive,
  deleteActorEntryLive,
  saveCustomAvatarLive,
  toggleClothingFieldLive,
  toggleNpcPresenceLive,
  updateActorAttrLive,
  updateActorTextFieldLive,
  updateNpcMetricLive,
  updateUserCurrencyLive,
  type EditableEntryKind,
} from '../lib/mvu-editor';

type ArchiveTab = 'overview' | 'wardrobe' | 'vault' | 'gallery';

const props = defineProps<{
  actor: SnapActor;
  isUser: boolean;
  portraitUrl: string;
  initialTab?: ArchiveTab;
  initialEditMode?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'changed'): void;
  (e: 'open-lightbox', url: string): void;
}>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 540,
  minH: 400,
});

const tab = ref<ArchiveTab>(props.initialTab || 'overview');
const editMode = ref<boolean>(!!props.initialEditMode);
const adderKind = ref<EditableEntryKind | null>(null);
const addForm = reactive({ name: '', a: '', b: '' });

const archiveTabs: Array<{ id: ArchiveTab; label: string; icon: DtcIconName }> = [
  { id: 'overview', label: '全量档案', icon: 'star' },
  { id: 'wardrobe', label: '衣橱典藏', icon: 'top' },
  { id: 'vault', label: '行囊技艺', icon: 'bag' },
  { id: 'gallery', label: '角色画廊', icon: 'gallery' },
];

const headerSub = computed(
  () => props.actor.headline.map(h => `${h.label}：${h.value}`).join(' · ') || '全量状态与变量典藏总览',
);

const titleInfo = computed(() => {
  const idRow = props.actor.headline.find(h => h.label === '身份');
  return parseIdentityTitles(idRow?.value || '');
});

const moodCrystals = computed(() => parseMoodCrystals(props.actor.moodTags));

const galleryItems = computed<LocalGalleryPageItem[]>(() => {
  try {
    const key = props.isUser ? 'user' : `npc:${props.actor.name}`;
    return getLocalGalleryPage(key, 0, 24).items;
  } catch {
    return [];
  }
});

function metricGem(cls: string): GemMeta {
  return METRIC_GEM_MAP[cls] || METRIC_GEM_MAP.heart;
}

function onTogglePresence() {
  if (toggleNpcPresenceLive(props.actor.name)) emit('changed');
}

function onEditMetric(key: string, val: string) {
  if (updateNpcMetricLive(props.actor.name, key, Number(val))) emit('changed');
}

function onEditAttr(name: string, val: string) {
  if (updateActorAttrLive(props.actor.name, props.isUser, name, Number(val))) emit('changed');
}

function onEditCurrency(label: string, val: string) {
  if (updateUserCurrencyLive(label, val)) emit('changed');
}

function onEditField(label: string, val: string) {
  if (updateActorTextFieldLive(props.actor.name, props.isUser, label, val)) emit('changed');
}

function onToggleClothing(name: string, field: '穿着情况' | '破损状态') {
  if (toggleClothingFieldLive(props.actor.name, props.isUser, name, field)) emit('changed');
}

function onDeleteEntry(kind: EditableEntryKind, name: string) {
  if (deleteActorEntryLive(props.actor.name, props.isUser, kind, name)) emit('changed');
}

function toggleAdder(kind: EditableEntryKind) {
  adderKind.value = adderKind.value === kind ? null : kind;
  addForm.name = '';
  addForm.a = '';
  addForm.b = '';
}

function submitAdder() {
  if (!adderKind.value || !addForm.name) return;
  const kind = adderKind.value;
  const payload =
    kind === 'status'
      ? { 效果: addForm.a, 持续时间: addForm.b || '短期', 来源: '手动添加' }
      : kind === 'clothing'
        ? { 部位: addForm.a || '上衣', 款式颜色: addForm.b, 穿着情况: '穿着', 破损状态: '完好无缺' }
        : kind === 'item'
          ? { 数量: Math.max(1, Number(addForm.a) || 1), 描述: addForm.b, 来源: '手动添加' }
          : { 等级: addForm.a || '熟练', 描述: addForm.b };
  if (addActorEntryLive(props.actor.name, props.isUser, kind, addForm.name, payload)) {
    adderKind.value = null;
    emit('changed');
  }
}

function onUploadAvatar(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const targetKey = props.isUser ? 'user' : `npc:${props.actor.name}`;
    if (typeof reader.result === 'string' && saveCustomAvatarLive(targetKey, reader.result)) {
      emit('changed');
    }
  };
  reader.readAsDataURL(file);
}

function onClearAvatar() {
  const targetKey = props.isUser ? 'user' : `npc:${props.actor.name}`;
  if (saveCustomAvatarLive(targetKey, '')) emit('changed');
}
</script>

<style scoped lang="scss">
.dtc-arch-mask {
  position: fixed;
  inset: 0;
  z-index: 2580;
  background: rgba(8, 5, 14, 0.72);
  -webkit-backdrop-filter: blur(14px);
  backdrop-filter: blur(14px);
  display: grid;
  place-items: center;
  padding: 20px;
}

.dtc-arch-dialog {
  position: relative;
  width: min(980px, 94vw);
  height: min(780px, 88dvh);
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-arch-shine {
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1.5px;
  pointer-events: none;
  background: var(--dtc-shine-grad);
  background-size: 300% 300%;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask-composite: xor;
  animation: dtcShinePan 10s linear infinite;
  z-index: 3;
}

.dtc-arch-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 18px;
  border-bottom: 1px solid var(--dtc-line);
  background: linear-gradient(180deg, var(--dtc-gold-soft), transparent);
  cursor: move;
  user-select: none;
}
.dtc-ah-title-grp { display: flex; align-items: center; gap: 10px; min-width: 0; }
.dtc-ah-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
  flex: none;
}
.dtc-ah-name { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; letter-spacing: 0.08em; }
.dtc-ah-sub { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }

.dtc-arch-tabs { display: flex; gap: 5px; }
.dtc-atab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-muted);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-atab.on {
  border-color: var(--dtc-accent);
  background: var(--dtc-accent-soft);
  color: var(--dtc-accent-ink);
}

.dtc-ah-actions { display: flex; align-items: center; gap: 6px; flex: none; }
.dtc-arch-edit {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-arch-edit.on {
  border-color: transparent;
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
}
.dtc-arch-close {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.dtc-arch-close:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-arch-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 248px 1fr;
  overflow: hidden;
}
@media (max-width: 760px) { .dtc-arch-body { grid-template-columns: 1fr; overflow-y: auto; } }

.dtc-arch-left {
  padding: 15px;
  border-right: 1px solid var(--dtc-line);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.dtc-arch-cone {
  position: relative;
  width: 100%;
  aspect-ratio: 220 / 304;
  clip-path: polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px);
  background: var(--dtc-surface-3);
  overflow: hidden;
}
.dtc-arch-cone.clickable { cursor: zoom-in; }
.dtc-arch-cone img { width: 100%; height: 100%; object-fit: cover; object-position: center top; display: block; }
.dtc-arch-cone-svg { position: absolute; inset: 0; width: 100%; height: 100%; color: var(--dtc-gold-hi); pointer-events: none; z-index: 4; }
.dtc-arch-mono { width: 100%; height: 100%; display: grid; place-items: center; font-family: var(--dtc-font-serif); font-size: 64px; color: var(--dtc-gold); opacity: 0.35; }
.dtc-arch-presence {
  position: absolute;
  left: 10px;
  top: 10px;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(14, 10, 20, 0.78);
  border: 1px solid rgba(232, 195, 160, 0.45);
  color: #f9efec;
  font-size: 10.5px;
}
.dtc-arch-presence.clickable { cursor: pointer; }
.dtc-arch-presence i { width: 6px; height: 6px; border-radius: 50%; background: #a899aa; }
.dtc-arch-presence.here i { background: #6fd8b4; box-shadow: 0 0 8px #6fd8b4; }
.dtc-arch-presence.user i { background: #f29bb2; }

.dtc-arch-ava-acts { display: flex; gap: 6px; }
.dtc-arch-mini-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  font-size: 11px;
  cursor: pointer;
}

.dtc-arch-titles { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-at-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 6px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 11px;
  font-weight: 700;
}
.dtc-at-sub { padding: 3px 7px; border-radius: 6px; border: 1px solid var(--dtc-line); background: var(--dtc-card-bg); color: var(--dtc-muted); font-size: 10.5px; }

.dtc-arch-moods { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-am-chip { font-size: 10.5px; padding: 2px 8px; border-radius: 4px; background: var(--dtc-accent-soft); border-left: 2px solid var(--dtc-accent); color: var(--dtc-accent-ink); }
.dtc-am-chip.tone-mint { background: rgba(98, 206, 166, 0.14); border-left-color: #62cea6; color: #7be2bc; }
.dtc-am-chip.tone-lav { background: rgba(185, 146, 242, 0.14); border-left-color: #b992f2; color: #d6beff; }
.dtc-am-chip.tone-amber { background: rgba(240, 184, 114, 0.14); border-left-color: #f0b872; color: #f6cf94; }
.dtc-am-chip.tone-sky { background: rgba(142, 188, 226, 0.14); border-left-color: #8ebce2; color: #b5d6f2; }

.dtc-arch-metrics { display: flex; flex-direction: column; gap: 6px; }
.dtc-am-bar { display: flex; align-items: center; gap: 7px; font-size: 11px; }
.dtc-amb-k { width: 28px; color: var(--dtc-ink-2); }
.dtc-amb-range { flex: 1; accent-color: var(--dtc-accent); }
.dtc-amb-tr { flex: 1; height: 5px; border-radius: 999px; background: var(--dtc-dot); overflow: hidden; }
.dtc-amb-tr i { display: block; height: 100%; border-radius: 999px; }
.dtc-amb-v { width: 24px; text-align: right; font-family: var(--dtc-font-num); color: var(--dtc-accent-ink); }

.dtc-arch-curr { display: flex; flex-direction: column; gap: 5px; }
.dtc-ac-row { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); font-size: 11.5px; }
.dtc-ac-row strong { margin-left: auto; font-family: var(--dtc-font-num); color: var(--dtc-ink); }
.dtc-ac-inp { margin-left: auto; width: 84px; padding: 2px 6px; border-radius: 5px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface); color: var(--dtc-ink); text-align: right; font-size: 11.5px; }

.dtc-arch-kv { display: flex; flex-direction: column; gap: 5px; }
.dtc-akv-row { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; padding: 5px 8px; border-radius: 6px; background: var(--dtc-card-bg); border: 1px solid var(--dtc-line); }
.dtc-akv-row span { color: var(--dtc-muted); flex: none; }
.dtc-akv-row strong { color: var(--dtc-ink); text-align: right; }

.dtc-arch-right { padding: 18px 20px; overflow-y: auto; }
.dtc-arch-pane { display: flex; flex-direction: column; gap: 16px; }
.dtc-arch-split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
@media (max-width: 720px) { .dtc-arch-split { grid-template-columns: 1fr; } }

.dtc-arch-sec { display: flex; flex-direction: column; gap: 9px; }
.dtc-as-head { display: flex; align-items: center; gap: 7px; font-family: var(--dtc-font-serif); font-size: 12.5px; font-weight: 700; letter-spacing: 0.1em; color: var(--dtc-gold-hi); }
.dtc-as-add {
  margin-left: auto;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 11px;
  cursor: pointer;
}
.dtc-as-add + .dtc-as-add { margin-left: 4px; }

.dtc-adder-box {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr auto;
  gap: 6px;
  padding: 9px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
}
.dtc-adder-box input {
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface);
  color: var(--dtc-ink);
  font-size: 12px;
}
.dtc-as-save {
  height: 30px;
  padding: 0 12px;
  border-radius: 7px;
  border: none;
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.dtc-arch-attr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(145px, 1fr)); gap: 8px; }
.dtc-aag-cell { padding: 8px 10px; border-radius: 9px; border: 1px solid var(--dtc-line); background: var(--dtc-card-bg); display: flex; flex-direction: column; gap: 5px; }
.dtc-aag-top { display: flex; align-items: center; gap: 5px; font-size: 12px; }
.dtc-aag-roman { margin-left: auto; font-style: normal; font-family: var(--dtc-font-serif); font-size: 10px; font-weight: 700; color: var(--dtc-gold); }
.dtc-aag-top strong { font-family: var(--dtc-font-num); color: var(--dtc-ink); }
.dtc-aag-num { width: 52px; padding: 1px 5px; border-radius: 5px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface); color: var(--dtc-ink); font-size: 11.5px; text-align: right; }
.dtc-aag-bar { height: 4px; border-radius: 999px; background: var(--dtc-dot); overflow: hidden; }
.dtc-aag-bar i { display: block; height: 100%; border-radius: 999px; }

.dtc-arch-status-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
.dtc-ast-card { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-card-bg); display: flex; flex-direction: column; gap: 4px; }
.dtc-ast-top { display: flex; align-items: center; gap: 6px; }
.dtc-ast-top strong { font-size: 12.5px; color: var(--dtc-ink); }
.dtc-ast-top span { margin-left: auto; font-size: 10.5px; color: var(--dtc-gold); }
.dtc-ast-card p { margin: 0; font-size: 11.5px; line-height: 1.55; color: var(--dtc-ink-2); }
.dtc-ast-card em { font-style: normal; font-size: 10.5px; color: var(--dtc-muted); }
.dtc-ast-del {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 1px solid var(--dtc-line);
  background: transparent;
  color: var(--dtc-danger);
  display: grid;
  place-items: center;
  cursor: pointer;
}

.dtc-arch-field-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 9px; }
.dtc-af-card { padding: 11px 13px; border-radius: 11px; border: 1px solid var(--dtc-line); background: var(--dtc-card-bg); display: flex; flex-direction: column; gap: 5px; }
.dtc-af-card header { font-size: 11px; font-weight: 700; color: var(--dtc-gold); }
.dtc-af-card p { margin: 0; font-size: 12.5px; line-height: 1.65; color: var(--dtc-ink); white-space: pre-wrap; }
.dtc-af-card.kai p { font-family: var(--dtc-font-kai); }
.dtc-af-ta { width: 100%; padding: 6px 8px; border-radius: 7px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface); color: var(--dtc-ink); font-size: 12px; font-family: inherit; resize: vertical; }

.dtc-edit-list { display: flex; flex-direction: column; gap: 6px; }
.dtc-el-row { display: flex; align-items: center; gap: 8px; padding: 7px 11px; border-radius: 9px; border: 1px solid var(--dtc-line); background: var(--dtc-card-bg); font-size: 12px; }
.dtc-el-part { font-size: 11px; color: var(--dtc-muted); margin-right: auto; }
.dtc-el-chip { height: 24px; padding: 0 9px; border-radius: 999px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); font-size: 11px; cursor: pointer; }

.dtc-arch-empty { text-align: center; padding: 48px 16px; color: var(--dtc-muted); font-size: 13px; }
.dtc-arch-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
.dtc-ag-card { display: flex; flex-direction: column; gap: 5px; padding: 6px; border-radius: 10px; border: 1px solid var(--dtc-line); background: var(--dtc-card-bg); cursor: pointer; text-align: left; }
.dtc-ag-card img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; object-position: center top; border-radius: 7px; }
.dtc-ag-wait { height: 140px; display: grid; place-items: center; font-size: 11px; color: var(--dtc-muted); }
.dtc-ag-cap { font-size: 10.5px; color: var(--dtc-ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>

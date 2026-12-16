<template>
  <div
    id="dtc-modal-summarize"
    class="dtc-root dtc-sm-mask"
    role="dialog"
    aria-modal="true"
    aria-label="AI 剧情总结与记忆提炼中心"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-sm-dialog" :style="dialogStyle">
      <div class="dtc-sm-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <header class="dtc-sm-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-sm-brand">
          <span class="dtc-sm-crest"><DtcIcon name="spark" :size="15" /></span>
          <div>
            <h2>AI 剧情总结 · 记忆提炼工坊</h2>
            <p>读取当前聊天最近楼层，自动提炼精炼剧情摘要并支持直写世界书或挂载注入台 V2</p>
          </div>
        </div>

        <div class="dtc-sm-hright">
          <span class="dtc-sm-floor-badge">当前共 {{ totalFloors }} 楼</span>
          <button type="button" class="dtc-sm-icon" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-sm-close" type="button" class="dtc-sm-icon" aria-label="关闭总结工坊" @click="$emit('close')">
            <DtcIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <div class="dtc-sm-body">
        <!-- 左栏：提取配置与生成控制台 -->
        <aside class="dtc-sm-left">
          <div class="dtc-sm-card">
            <div class="dtc-sc-title">
              <DtcIcon name="layers" :size="12" />
              <span>提取楼层范围</span>
            </div>
            <div class="dtc-sm-presets">
              <button
                v-for="n in [6, 12, 20, 36]"
                :key="n"
                type="button"
                class="dtc-sm-chip"
                :class="{ on: floorCount === n }"
                @click="floorCount = n"
              >
                最近 {{ n }} 楼
              </button>
            </div>
            <div class="dtc-sm-range">
              <input v-model.number="floorCount" type="range" min="2" :max="Math.max(40, totalFloors || 40)" step="1" />
              <strong>{{ floorCount }} 楼</strong>
            </div>
            <div class="dtc-sm-excerpt-stat">
              <span>已采样原文：{{ excerptText.length }} 字</span>
              <em>约 {{ Math.ceil(excerptText.length / 2.2) }} tok</em>
            </div>
          </div>

          <div class="dtc-sm-card">
            <div class="dtc-sc-title">
              <DtcIcon name="scroll" :size="12" />
              <span>模板与文风</span>
            </div>
            <label class="dtc-sm-lab">
              <span>提示词模板</span>
              <select v-model="selectedPromptId">
                <option value="__plot_summary__">内置 · 剧情脉络与关键事件摘要</option>
                <option v-for="p in promptList" :key="p.id" :value="p.id">{{ p.label }}</option>
              </select>
            </label>
            <label class="dtc-sm-lab">
              <span>文风约束</span>
              <select v-model="selectedStyleId" @change="onStyleChange">
                <option v-for="st in styleList" :key="st.id" :value="st.id">{{ st.name }}</option>
              </select>
            </label>
            <label class="dtc-sm-lab">
              <span>补充要求（可选）</span>
              <textarea
                v-model="extraNote"
                rows="3"
                placeholder="例如：重点记录清惜的承诺、时间节点变化与未解伏笔…"
              ></textarea>
            </label>
          </div>

          <button
            id="dtc-sm-run"
            type="button"
            class="dtc-sm-run-btn"
            :disabled="generating || !excerptText"
            @click="onGenerate"
          >
            <DtcIcon name="spark" :size="14" />
            <span>{{ generating ? 'AI 提炼中，请稍候…' : '立即生成剧情总结' }}</span>
          </button>

          <details class="dtc-sm-fold">
            <summary>预览采样楼层原文（{{ excerptText.length }} 字）</summary>
            <pre class="dtc-sm-raw">{{ excerptText || '暂无可读取的聊天记录' }}</pre>
          </details>
        </aside>

        <!-- 右栏：总结编辑台与本存档历史记录 -->
        <section class="dtc-sm-right">
          <div class="dtc-sm-editor-card">
            <div class="dtc-se-top">
              <input v-model.trim="resultTitle" type="text" class="dtc-se-title" placeholder="总结条目名称（如：剧情摘要·第12幕）" />
              <span class="dtc-se-len">{{ resultText.length }} 字</span>
            </div>
            <textarea
              v-model="resultText"
              class="dtc-se-ta"
              rows="11"
              placeholder="点击左侧「立即生成剧情总结」后，AI 提炼结果会展示在这里，可自由润色后写回世界书或挂载注入台…"
            ></textarea>
            <div class="dtc-se-acts">
              <button type="button" class="dtc-sm-btn primary" :disabled="!resultText.trim()" @click="onSaveToHistory">
                <DtcIcon name="check" :size="12" />
                <span>存入历史</span>
              </button>
              <button type="button" class="dtc-sm-btn" :disabled="!resultText.trim() || busy" @click="onWriteToWorldbook">
                <DtcIcon name="scroll" :size="12" />
                <span>写入角色世界书</span>
              </button>
              <button type="button" class="dtc-sm-btn" :disabled="!resultText.trim()" @click="onMountToInject">
                <DtcIcon name="bolt" :size="12" />
                <span>挂载至注入台 V2</span>
              </button>
              <button type="button" class="dtc-sm-btn" :disabled="!resultText.trim()" @click="onCopyResult">
                <span>复制正文</span>
              </button>
            </div>
          </div>

          <div class="dtc-sm-hist">
            <div class="dtc-sh-head">
              <span>本存档总结记录</span>
              <em>{{ history.length }} 条</em>
            </div>
            <div v-if="!history.length" class="dtc-sh-empty">暂无历史总结，生成后点击「存入历史」即可归档。</div>
            <div v-else class="dtc-sh-list">
              <article v-for="rec in history" :key="rec.id" class="dtc-sh-item">
                <div class="dtc-shi-top">
                  <strong>{{ rec.title }}</strong>
                  <span>{{ formatTime(rec.ts) }} · {{ rec.floors }} 楼</span>
                  <button type="button" class="dtc-sm-mini" @click="loadHistoryItem(rec)">载入编辑</button>
                  <button type="button" class="dtc-sm-mini danger" @click="deleteHistoryItem(rec.id)">删除</button>
                </div>
                <p>{{ rec.content }}</p>
              </article>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import { pushDtcNotice } from '../lib/notice-bus';
import { addPersistItem } from '../lib/inject-v2-store';
import {
  chatGenerate,
  clearEntryCache,
  getAiStyleId,
  getAiStyleList,
  getAiStyleSuffix,
  getAllPrompts,
  getTavernChatId,
  getTavernFloorCount,
  readTavernFloors,
  resolveActiveBoundWorldbook,
  safeUpdateWorldbookWith,
  setAiStyleId,
} from '../lib/v1-bridge';

interface SummaryRecord {
  id: string;
  ts: number;
  title: string;
  floors: number;
  content: string;
}

defineEmits<{ (e: 'close'): void }>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 600,
  minH: 440,
});

const totalFloors = ref(0);
const floorCount = ref(12);
const selectedPromptId = ref('__plot_summary__');
const selectedStyleId = ref(getAiStyleId());
const extraNote = ref('');
const generating = ref(false);
const busy = ref(false);

const resultTitle = ref('');
const resultText = ref('');
const history = ref<SummaryRecord[]>([]);

const promptList = computed(() => {
  try {
    return getAllPrompts();
  } catch {
    return [];
  }
});

const styleList = computed(() => {
  try {
    return getAiStyleList();
  } catch {
    return [];
  }
});

const excerptText = computed(() => {
  try {
    return readTavernFloors(floorCount.value) || '';
  } catch {
    return '';
  }
});

function historyKey(): string {
  const cid = getTavernChatId() || 'default';
  return `dtc_summary_history_v1::${cid}`;
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(historyKey());
    const arr = raw ? JSON.parse(raw) : [];
    history.value = Array.isArray(arr) ? arr : [];
  } catch {
    history.value = [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(historyKey(), JSON.stringify(history.value.slice(0, 30)));
  } catch {
    /* ignore */
  }
}

function onStyleChange() {
  try {
    setAiStyleId(selectedStyleId.value);
  } catch {
    /* ignore */
  }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

async function onGenerate() {
  const raw = excerptText.value.trim();
  if (!raw || generating.value) return;
  generating.value = true;
  try {
    const pickedPrompt = promptList.value.find(p => p.id === selectedPromptId.value);
    const styleSuffix = (() => {
      try {
        return getAiStyleSuffix() || '';
      } catch {
        return '';
      }
    })();

    const sysParts = [
      pickedPrompt?.template ||
        '你是《此间天地》专业剧情编纂官。请将以下对话与剧情浓缩为条理清晰、保真度高的中文剧情摘要，列出：时间地点、关键事件推进、人物关系与情感变化、重要承诺与待解伏笔。不要编造原文没有的内容。',
      styleSuffix,
      extraNote.value.trim() ? `补充要求：${extraNote.value.trim()}` : '',
    ].filter(Boolean);

    const out = await chatGenerate({
      systemPrompt: sysParts.join('\n\n'),
      userPrompt: `以下是最近 ${floorCount.value} 楼剧情记录，请提炼摘要：\n\n${raw}`,
      appTag: 'dtc-summarize',
    });

    const text = String(out || '').trim();
    if (!text) {
      pushDtcNotice({ kind: 'warn', message: 'AI 返回内容为空，请检查主接口或副 API 配置' });
      return;
    }
    resultText.value = text;
    if (!resultTitle.value) {
      resultTitle.value = `剧情摘要 · 至第 ${totalFloors.value || floorCount.value} 楼`;
    }
    pushDtcNotice({ kind: 'success', message: `剧情总结已生成（${text.length} 字）` });
  } catch (err: any) {
    pushDtcNotice({ kind: 'warn', message: `总结生成失败：${err?.message || String(err)}` });
  } finally {
    generating.value = false;
  }
}

function onSaveToHistory() {
  const text = resultText.value.trim();
  if (!text) return;
  const rec: SummaryRecord = {
    id: `sum_${Date.now().toString(36)}`,
    ts: Date.now(),
    title: resultTitle.value.trim() || `剧情摘要 · ${formatTime(Date.now())}`,
    floors: floorCount.value,
    content: text,
  };
  history.value = [rec, ...history.value].slice(0, 30);
  saveHistory();
  pushDtcNotice({ kind: 'success', message: `已归档至本存档历史：${rec.title}` });
}

function loadHistoryItem(rec: SummaryRecord) {
  resultTitle.value = rec.title;
  resultText.value = rec.content;
}

function deleteHistoryItem(id: string) {
  history.value = history.value.filter(r => r.id !== id);
  saveHistory();
}

async function onWriteToWorldbook() {
  const text = resultText.value.trim();
  if (!text) return;
  const book = resolveActiveBoundWorldbook();
  if (!book) {
    pushDtcNotice({ kind: 'warn', message: '当前角色卡未绑定世界书' });
    return;
  }
  busy.value = true;
  try {
    const entryName = `[总结]${resultTitle.value.trim() || formatTime(Date.now())}`;
    await safeUpdateWorldbookWith(book, entries => {
      const hit = entries.find(e => String(e.name || '') === entryName);
      if (hit) {
        hit.content = text;
        hit.enabled = true;
      } else {
        entries.push({
          uid: Date.now(),
          name: entryName,
          enabled: true,
          strategy: { type: 'constant', keys: [], keys_secondary: { logic: 'and_any', keys: [] }, scan_depth: 'same_as_global' },
          position: { type: 'before_character_definition', role: 'system', depth: 4, order: 120 },
          content: text,
          probability: 100,
          recursion: { prevent_incoming: false, prevent_outgoing: false, delay_until: null },
          effect: { sticky: null, cooldown: null, delay: null },
        } as unknown as WorldbookEntry);
      }
      return entries;
    });
    clearEntryCache();
    pushDtcNotice({ kind: 'success', message: `已作为蓝灯常驻条目写入世界书《${book}》` });
  } catch (err: any) {
    pushDtcNotice({ kind: 'warn', message: err?.message || '写入世界书失败' });
  } finally {
    busy.value = false;
  }
}

function onMountToInject() {
  const text = resultText.value.trim();
  if (!text) return;
  addPersistItem({
    title: resultTitle.value.trim() || '剧情前情摘要',
    body: text,
    sourceName: 'AI 剧情总结',
    depth: 2,
    role: 'system',
  });
  pushDtcNotice({ kind: 'success', message: '已挂载到「注入台 V2 · 持续生效轨」（深度 D2）' });
}

async function onCopyResult() {
  try {
    await navigator.clipboard.writeText(resultText.value);
    pushDtcNotice({ kind: 'success', message: '已复制到剪贴板' });
  } catch {
    pushDtcNotice({ kind: 'warn', message: '当前环境不支持自动复制，请手动框选复制' });
  }
}

onMounted(() => {
  try {
    totalFloors.value = getTavernFloorCount();
    if (totalFloors.value > 0 && totalFloors.value < floorCount.value) {
      floorCount.value = Math.max(2, totalFloors.value);
    }
  } catch {
    totalFloors.value = 0;
  }
  loadHistory();
});
</script>

<style scoped lang="scss">
.dtc-sm-mask {
  position: fixed;
  inset: 0;
  z-index: 2560;
  background: rgba(8, 5, 14, 0.72);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  display: grid;
  place-items: center;
  padding: 18px;
}

.dtc-sm-dialog {
  position: relative;
  width: min(1040px, 95vw);
  height: min(84vh, 780px);
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-sm-shine {
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1.3px;
  pointer-events: none;
  background: var(--dtc-shine-grad);
  background-size: 300% 300%;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask-composite: xor;
  animation: dtcShinePan 11s linear infinite;
  z-index: 3;
}

.dtc-sm-head {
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
.dtc-sm-brand { display: flex; align-items: center; gap: 10px; }
.dtc-sm-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-sm-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; letter-spacing: 0.08em; }
.dtc-sm-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }

.dtc-sm-hright { display: flex; align-items: center; gap: 7px; }
.dtc-sm-floor-badge {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  font-size: 11.5px;
  font-family: var(--dtc-font-num);
  font-weight: 700;
}
.dtc-sm-icon {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.dtc-sm-icon:hover { border-color: var(--dtc-accent); color: var(--dtc-accent-ink); }

.dtc-sm-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 340px 1fr;
  overflow: hidden;
}
@media (max-width: 780px) { .dtc-sm-body { grid-template-columns: 1fr; overflow-y: auto; } }

.dtc-sm-left {
  padding: 14px;
  border-right: 1px solid var(--dtc-line);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.dtc-sm-card {
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.dtc-sc-title { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--dtc-gold-hi); }

.dtc-sm-presets { display: flex; flex-wrap: wrap; gap: 5px; }
.dtc-sm-chip {
  height: 26px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-muted);
  font-size: 11px;
  cursor: pointer;
}
.dtc-sm-chip.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-sm-range { display: flex; align-items: center; gap: 10px; }
.dtc-sm-range input { flex: 1; accent-color: var(--dtc-accent); }
.dtc-sm-range strong { font-family: var(--dtc-font-num); font-size: 12.5px; color: var(--dtc-gold-hi); min-width: 44px; text-align: right; }

.dtc-sm-excerpt-stat { display: flex; justify-content: space-between; font-size: 11px; color: var(--dtc-muted); }
.dtc-sm-excerpt-stat em { font-style: normal; font-family: var(--dtc-font-num); color: var(--dtc-gold); }

.dtc-sm-lab { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--dtc-muted); }
.dtc-sm-lab select,
.dtc-sm-lab textarea {
  width: 100%;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 12px;
  font-family: inherit;
}

.dtc-sm-run-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 38px;
  border-radius: 999px;
  border: none;
  background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2));
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(229, 122, 149, 0.32);
}
.dtc-sm-run-btn:disabled { opacity: 0.55; cursor: not-allowed; }

.dtc-sm-fold {
  border-radius: 10px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  padding: 8px 10px;
  font-size: 11.5px;
  color: var(--dtc-muted);
}
.dtc-sm-fold summary { cursor: pointer; font-weight: 600; color: var(--dtc-ink-2); }
.dtc-sm-raw {
  margin: 8px 0 0;
  max-height: 160px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 11px;
  line-height: 1.55;
  color: var(--dtc-ink-2);
}

.dtc-sm-right {
  padding: 14px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dtc-sm-editor-card {
  padding: 13px;
  border-radius: 13px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dtc-se-top { display: flex; align-items: center; gap: 10px; }
.dtc-se-title {
  flex: 1;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-family: var(--dtc-font-serif);
  font-size: 13.5px;
  font-weight: 700;
}
.dtc-se-len { font-size: 11px; font-family: var(--dtc-font-num); color: var(--dtc-gold); }
.dtc-se-ta {
  width: 100%;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 12.5px;
  line-height: 1.7;
  font-family: inherit;
  resize: vertical;
}
.dtc-se-acts { display: flex; flex-wrap: wrap; gap: 7px; }
.dtc-sm-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-sm-btn.primary { border-color: transparent; background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }
.dtc-sm-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.dtc-sm-hist { display: flex; flex-direction: column; gap: 8px; }
.dtc-sh-head { display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; color: var(--dtc-gold-hi); }
.dtc-sh-head em { font-style: normal; font-family: var(--dtc-font-num); }
.dtc-sh-empty { padding: 20px; text-align: center; font-size: 12px; color: var(--dtc-muted); border: 1px dashed var(--dtc-line); border-radius: 10px; }
.dtc-sh-list { display: flex; flex-direction: column; gap: 8px; }
.dtc-sh-item {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.dtc-shi-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dtc-shi-top strong { font-size: 12.5px; color: var(--dtc-ink); }
.dtc-shi-top span { font-size: 11px; color: var(--dtc-muted); margin-right: auto; }
.dtc-sh-item p {
  margin: 0;
  font-size: 11.5px;
  color: var(--dtc-ink-2);
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.dtc-sm-mini {
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink-2);
  font-size: 11px;
  cursor: pointer;
}
.dtc-sm-mini.danger { color: var(--dtc-danger); }
</style>

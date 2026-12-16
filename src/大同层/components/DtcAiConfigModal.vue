<template>
  <div
    id="dtc-modal-ai-config"
    class="dtc-root dtc-ac-mask"
    role="dialog"
    aria-modal="true"
    aria-label="独立副 API 与提示词工坊"
    @pointerdown.self="$emit('close')"
  >
    <div ref="dialogRef" class="dtc-ac-dialog" :style="dialogStyle">
      <div class="dtc-ac-shine" aria-hidden="true"></div>
      <DtcWindowHandles @resize="startResize" />

      <header class="dtc-ac-head" @pointerdown="startDrag" @dblclick="resetGeometry">
        <div class="dtc-ac-brand">
          <span class="dtc-ac-crest"><DtcIcon name="bolt" :size="15" /></span>
          <div>
            <h2>独立副 API · 提示词模板工坊</h2>
            <p>与世界平板和 AI 剧情总结共享同一套 API 预设池与提示词模板注册表</p>
          </div>
        </div>

        <nav class="dtc-ac-tabs" role="tablist">
          <button type="button" role="tab" class="dtc-ac-tab" :class="{ on: tab === 'api' }" @click="tab = 'api'">
            <DtcIcon name="bolt" :size="12" />
            <span>副 API 接口与测速</span>
          </button>
          <button type="button" role="tab" class="dtc-ac-tab" :class="{ on: tab === 'prompts' }" @click="tab = 'prompts'">
            <DtcIcon name="scroll" :size="12" />
            <span>提示词模板 ({{ prompts.length }})</span>
          </button>
        </nav>

        <div class="dtc-ac-hright">
          <button type="button" class="dtc-ac-icon" :title="maximized ? '还原窗口' : '最大化'" @click="toggleMaximize">
            <DtcIcon name="expand" :size="14" />
          </button>
          <button id="dtc-ac-close" type="button" class="dtc-ac-icon" aria-label="关闭 API 与提示词工坊" @click="$emit('close')">
            <DtcIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <!-- Tab 1: 独立副 API 设置与测速 -->
      <section v-if="tab === 'api'" class="dtc-ac-split">
        <aside class="dtc-ac-left">
          <div class="dtc-acl-top">
            <span>API 预设池</span>
            <button type="button" class="dtc-ac-mini primary" @click="onAddPreset">+ 新建预设</button>
          </div>
          <div class="dtc-acl-list">
            <button
              v-for="p in presets"
              :key="p.name"
              type="button"
              class="dtc-acl-row"
              :class="{ on: editingName === p.name }"
              @click="selectPreset(p.name)"
            >
              <div class="dtc-aclr-top">
                <strong>{{ p.name }}</strong>
                <span v-if="activeName === p.name" class="dtc-aclr-on">当前启用</span>
              </div>
              <span class="dtc-aclr-sub">{{ p.model || '沿用酒馆主模型' }} · {{ p.source }}</span>
            </button>
          </div>
        </aside>

        <div class="dtc-ac-right">
          <div class="dtc-acr-head">
            <input v-model.trim="apiForm.name" type="text" class="dtc-acr-name" placeholder="预设名称" />
            <button type="button" class="dtc-ac-mini" :class="{ on: activeName === editingName }" @click="onSetActive">
              {{ activeName === editingName ? '已设为当前启用' : '设为当前启用' }}
            </button>
            <button type="button" class="dtc-ac-mini danger" :disabled="presets.length <= 1" @click="onDeletePreset">
              删除
            </button>
          </div>

          <div class="dtc-acr-grid">
            <label class="dtc-ac-lab">
              <span>接口类型</span>
              <select v-model="apiForm.source">
                <option value="openai">OpenAI 兼容（含反代 / DeepSeek / 中转）</option>
                <option value="claude">Anthropic Claude</option>
                <option value="google">Google Gemini</option>
                <option value="custom">自定义兼容接口</option>
              </select>
            </label>

            <label class="dtc-ac-lab">
              <span>模型名称</span>
              <input v-model.trim="apiForm.model" type="text" placeholder="留空则回退酒馆当前主接口（如 gpt-4o-mini）" />
            </label>

            <label class="dtc-ac-lab wide">
              <span>API Base URL（留空则直接调用酒馆主接口）</span>
              <input v-model.trim="apiForm.apiurl" type="url" placeholder="https://api.openai.com/v1" />
            </label>

            <label class="dtc-ac-lab wide">
              <span>API Key</span>
              <div class="dtc-key-wrap">
                <input
                  v-model.trim="apiForm.key"
                  :type="showKey ? 'text' : 'password'"
                  placeholder="sk-..."
                  autocomplete="off"
                />
                <button type="button" class="dtc-ac-mini" @click="showKey = !showKey">
                  <DtcIcon :name="showKey ? 'eye-off' : 'eye'" :size="12" />
                </button>
              </div>
            </label>

            <label class="dtc-ac-lab">
              <span>温度（Temperature，留空继承预设）</span>
              <input v-model.trim="apiForm.tempText" type="text" placeholder="如 0.7 或留空" />
            </label>

            <label class="dtc-ac-lab">
              <span>最大输出 Token（留空继承预设）</span>
              <input v-model.trim="apiForm.maxTokText" type="text" placeholder="如 2048 或留空" />
            </label>
          </div>

          <label class="dtc-ac-check">
            <input v-model="apiForm.should_stream" type="checkbox" />
            <span>允许流式传输（适用于支持的副 API 接口）</span>
          </label>

          <div v-if="pingStatus" class="dtc-ping-box" :class="pingStatus.ok ? 'ok' : 'warn'">
            <strong>{{ pingStatus.ok ? '连通测试成功' : '连通测试失败' }}</strong>
            <span>{{ pingStatus.msg }}</span>
          </div>

          <div class="dtc-acr-foot">
            <button type="button" class="dtc-ac-btn" :disabled="testing" @click="onTestPing">
              <DtcIcon name="bolt" :size="12" />
              <span>{{ testing ? '测速中…' : '测试连通延迟' }}</span>
            </button>
            <button type="button" class="dtc-ac-btn primary" @click="onSavePreset">
              <DtcIcon name="check" :size="12" />
              <span>保存预设并同步世界平板</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Tab 2: 提示词模板工坊 -->
      <section v-else class="dtc-ac-split">
        <aside class="dtc-ac-left">
          <div class="dtc-acl-top">
            <input v-model.trim="promptQuery" type="search" class="dtc-acl-search" placeholder="筛选模板…" />
            <button type="button" class="dtc-ac-mini primary" @click="onNewPrompt">+ 新建</button>
          </div>
          <div class="dtc-acl-list">
            <button
              v-for="p in filteredPrompts"
              :key="p.id"
              type="button"
              class="dtc-acl-row"
              :class="{ on: selectedPromptId === p.id && !creatingPrompt }"
              @click="selectPrompt(p)"
            >
              <div class="dtc-aclr-top">
                <strong>{{ p.label }}</strong>
                <span v-if="p.overridden" class="dtc-aclr-on">已覆写</span>
                <span v-else-if="!p.builtin" class="dtc-aclr-cust">自定义</span>
              </div>
              <span class="dtc-aclr-sub">{{ p.kind }} · {{ p.template.length }} 字</span>
            </button>
          </div>
        </aside>

        <div class="dtc-ac-right">
          <div v-if="!selectedPromptId && !creatingPrompt" class="dtc-ac-empty">
            从左侧选择一条内置或自定义提示词模板进行查看与定制
          </div>
          <template v-else>
            <div class="dtc-acr-head">
              <input v-model.trim="promptForm.label" type="text" class="dtc-acr-name" placeholder="模板显示名称" />
              <select v-model="promptForm.kind" class="dtc-ac-sel" :disabled="promptForm.builtin">
                <option value="location">地点</option>
                <option value="event">事件簿</option>
                <option value="stash-item">物品</option>
                <option value="stash-skill">技艺</option>
                <option value="stash-clothing">衣物</option>
                <option value="stash-status">状态</option>
                <option value="free">自由摘要</option>
              </select>
              <button v-if="promptForm.builtin && promptForm.overridden" type="button" class="dtc-ac-mini" @click="onResetPrompt">
                恢复内置默认
              </button>
              <button v-if="!promptForm.builtin && !creatingPrompt" type="button" class="dtc-ac-mini danger" @click="onDeletePrompt">
                删除
              </button>
            </div>

            <label class="dtc-ac-lab grow">
              <span>提示词模板正文（{{ promptForm.template.length }} 字）</span>
              <textarea v-model="promptForm.template" rows="13" placeholder="编写发送给 AI 的系统提示词模板…"></textarea>
            </label>

            <div class="dtc-acr-foot">
              <button type="button" class="dtc-ac-btn primary" @click="onSavePrompt">
                <DtcIcon name="check" :size="12" />
                <span>{{ creatingPrompt ? '创建自定义模板' : '保存模板修改' }}</span>
              </button>
            </div>
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import DtcIcon from './DtcIcon.vue';
import DtcWindowHandles from './DtcWindowHandles.vue';
import { useModalWindow } from '../lib/modal-window';
import { pushDtcNotice } from '../lib/notice-bus';
import {
  chatGenerate,
  deletePrompt,
  getAllPrompts,
  resetBuiltin,
  savePrompt,
  type AiSummaryPromptKind,
  type PromptEntry,
} from '../lib/v1-bridge';

interface StoredApiPreset {
  name: string;
  source: string;
  apiurl: string;
  key: string;
  model: string;
  should_stream: boolean;
  temperature: 'same_as_preset' | 'unset' | number;
  max_tokens: 'same_as_preset' | 'unset' | number;
  top_p?: 'same_as_preset' | 'unset' | number;
  frequency_penalty?: 'same_as_preset' | 'unset' | number;
  presence_penalty?: 'same_as_preset' | 'unset' | number;
  top_k?: 'same_as_preset' | 'unset' | number;
}

const LS_PRESETS = '_th_api_presets_v1';
const LS_ACTIVE = '_th_api_active_v1';

const DEFAULT_PRESET: StoredApiPreset = {
  name: '默认',
  source: 'openai',
  apiurl: '',
  key: '',
  model: '',
  should_stream: false,
  temperature: 'same_as_preset',
  max_tokens: 'same_as_preset',
};

const props = defineProps<{ initialTab?: 'api' | 'prompts' }>();
defineEmits<{ (e: 'close'): void }>();

const dialogRef = ref<HTMLElement | null>(null);
const { dialogStyle, maximized, startDrag, startResize, toggleMaximize, resetGeometry } = useModalWindow(dialogRef, {
  minW: 580,
  minH: 430,
});

const tab = ref<'api' | 'prompts'>(props.initialTab || 'api');
const presets = ref<StoredApiPreset[]>([]);
const activeName = ref('默认');
const editingName = ref('默认');
const showKey = ref(false);
const testing = ref(false);
const pingStatus = ref<{ ok: boolean; msg: string } | null>(null);

const apiForm = reactive({
  name: '默认',
  source: 'openai',
  apiurl: '',
  key: '',
  model: '',
  should_stream: false,
  tempText: '',
  maxTokText: '',
});

const prompts = ref<PromptEntry[]>([]);
const promptQuery = ref('');
const selectedPromptId = ref('');
const creatingPrompt = ref(false);
const promptForm = reactive({
  id: '',
  label: '',
  kind: 'free' as AiSummaryPromptKind,
  template: '',
  builtin: false,
  overridden: false,
});

const filteredPrompts = computed(() => {
  const q = promptQuery.value.toLowerCase();
  if (!q) return prompts.value;
  return prompts.value.filter(p => `${p.label} ${p.kind} ${p.template.slice(0, 120)}`.toLowerCase().includes(q));
});

function loadApiStore() {
  try {
    const raw = localStorage.getItem(LS_PRESETS);
    const arr = raw ? JSON.parse(raw) : [];
    presets.value = Array.isArray(arr) && arr.length ? arr : [{ ...DEFAULT_PRESET }];
  } catch {
    presets.value = [{ ...DEFAULT_PRESET }];
  }
  activeName.value = localStorage.getItem(LS_ACTIVE) || presets.value[0].name;
  selectPreset(activeName.value);
}

function persistApiStore() {
  try {
    localStorage.setItem(LS_PRESETS, JSON.stringify(presets.value));
    localStorage.setItem('_th_world_api_v1', JSON.stringify(presets.value));
    localStorage.setItem(LS_ACTIVE, activeName.value);
    localStorage.setItem('_th_world_api_active_v1', JSON.stringify(activeName.value));
  } catch {
    /* ignore */
  }
}

function selectPreset(name: string) {
  const hit = presets.value.find(p => p.name === name) || presets.value[0];
  if (!hit) return;
  editingName.value = hit.name;
  pingStatus.value = null;
  apiForm.name = hit.name;
  apiForm.source = hit.source || 'openai';
  apiForm.apiurl = hit.apiurl || '';
  apiForm.key = hit.key || '';
  apiForm.model = hit.model || '';
  apiForm.should_stream = !!hit.should_stream;
  apiForm.tempText = typeof hit.temperature === 'number' ? String(hit.temperature) : '';
  apiForm.maxTokText = typeof hit.max_tokens === 'number' ? String(hit.max_tokens) : '';
}

function onAddPreset() {
  const nm = `预设_${presets.value.length + 1}`;
  presets.value = [...presets.value, { ...DEFAULT_PRESET, name: nm }];
  persistApiStore();
  selectPreset(nm);
}

function onSetActive() {
  activeName.value = editingName.value;
  persistApiStore();
  pushDtcNotice({ kind: 'success', message: `已切换当前启用 API 预设：${activeName.value}` });
}

function onSavePreset() {
  const nextName = apiForm.name.trim() || editingName.value;
  const parsedTemp = apiForm.tempText !== '' && Number.isFinite(Number(apiForm.tempText)) ? Number(apiForm.tempText) : 'same_as_preset';
  const parsedTok = apiForm.maxTokText !== '' && Number.isFinite(Number(apiForm.maxTokText)) ? Number(apiForm.maxTokText) : 'same_as_preset';
  const idx = presets.value.findIndex(p => p.name === editingName.value);
  const nextObj: StoredApiPreset = {
    ...(idx >= 0 ? presets.value[idx] : DEFAULT_PRESET),
    name: nextName,
    source: apiForm.source,
    apiurl: apiForm.apiurl,
    key: apiForm.key,
    model: apiForm.model,
    should_stream: apiForm.should_stream,
    temperature: parsedTemp,
    max_tokens: parsedTok,
  };
  if (idx >= 0) presets.value.splice(idx, 1, nextObj);
  else presets.value.push(nextObj);
  if (activeName.value === editingName.value) activeName.value = nextName;
  editingName.value = nextName;
  persistApiStore();
  pushDtcNotice({ kind: 'success', message: `API 预设「${nextName}」已保存并双向同步至世界平板` });
}

function onDeletePreset() {
  if (presets.value.length <= 1) return;
  const del = editingName.value;
  presets.value = presets.value.filter(p => p.name !== del);
  if (activeName.value === del) activeName.value = presets.value[0].name;
  persistApiStore();
  selectPreset(presets.value[0].name);
  pushDtcNotice({ kind: 'info', message: `已删除预设「${del}」` });
}

async function onTestPing() {
  onSavePreset();
  testing.value = true;
  pingStatus.value = null;
  const t0 = performance.now();
  try {
    const reply = await chatGenerate({
      systemPrompt: '只回复 OK 两个字母。',
      userPrompt: 'ping',
      appTag: 'dtc-api-ping',
    });
    const ms = Math.round(performance.now() - t0);
    pingStatus.value = { ok: true, msg: `耗时 ${ms} ms · 返回：${String(reply || '').slice(0, 40)}` };
  } catch (err: any) {
    const ms = Math.round(performance.now() - t0);
    pingStatus.value = { ok: false, msg: `耗时 ${ms} ms · ${err?.message || String(err)}` };
  } finally {
    testing.value = false;
  }
}

function reloadPrompts() {
  try {
    prompts.value = getAllPrompts();
  } catch {
    prompts.value = [];
  }
}

function selectPrompt(p: PromptEntry) {
  creatingPrompt.value = false;
  selectedPromptId.value = p.id;
  promptForm.id = p.id;
  promptForm.label = p.label;
  promptForm.kind = p.kind;
  promptForm.template = p.template;
  promptForm.builtin = p.builtin;
  promptForm.overridden = !!p.overridden;
}

function onNewPrompt() {
  creatingPrompt.value = true;
  selectedPromptId.value = '';
  promptForm.id = `custom_${Date.now().toString(36)}`;
  promptForm.label = '';
  promptForm.kind = 'free';
  promptForm.template = '';
  promptForm.builtin = false;
  promptForm.overridden = false;
}

function onSavePrompt() {
  if (!promptForm.label.trim() || !promptForm.template.trim()) {
    pushDtcNotice({ kind: 'warn', message: '请填写模板名称与正文' });
    return;
  }
  savePrompt({
    id: promptForm.id,
    kind: promptForm.kind,
    label: promptForm.label.trim(),
    template: promptForm.template,
    builtin: promptForm.builtin,
  });
  creatingPrompt.value = false;
  reloadPrompts();
  const hit = prompts.value.find(p => p.id === promptForm.id);
  if (hit) selectPrompt(hit);
  pushDtcNotice({ kind: 'success', message: `提示词模板「${promptForm.label}」已保存` });
}

function onResetPrompt() {
  if (!promptForm.builtin) return;
  resetBuiltin(promptForm.id);
  reloadPrompts();
  const hit = prompts.value.find(p => p.id === promptForm.id);
  if (hit) selectPrompt(hit);
  pushDtcNotice({ kind: 'info', message: '已恢复该内置模板的默认正文' });
}

function onDeletePrompt() {
  if (promptForm.builtin || !promptForm.id) return;
  deletePrompt(promptForm.id);
  selectedPromptId.value = '';
  reloadPrompts();
  pushDtcNotice({ kind: 'info', message: '已删除自定义模板' });
}

onMounted(() => {
  loadApiStore();
  reloadPrompts();
  if (prompts.value.length) selectPrompt(prompts.value[0]);
});
</script>

<style scoped lang="scss">
.dtc-ac-mask {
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

.dtc-ac-dialog {
  position: relative;
  width: min(980px, 95vw);
  height: min(84vh, 760px);
  border-radius: 18px;
  background: var(--dtc-surface);
  border: 1px solid var(--dtc-gold-line);
  box-shadow: var(--dtc-shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dtc-ink);
}

.dtc-ac-shine {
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

.dtc-ac-head {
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
.dtc-ac-brand { display: flex; align-items: center; gap: 10px; }
.dtc-ac-crest {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-gold-soft);
  color: var(--dtc-gold-hi);
  display: grid;
  place-items: center;
}
.dtc-ac-brand h2 { margin: 0; font-family: var(--dtc-font-serif); font-size: 16px; letter-spacing: 0.08em; }
.dtc-ac-brand p { margin: 2px 0 0; font-size: 11px; color: var(--dtc-muted); }

.dtc-ac-tabs { display: flex; gap: 6px; }
.dtc-ac-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-muted);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-ac-tab.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }

.dtc-ac-hright { display: flex; align-items: center; gap: 6px; }
.dtc-ac-icon {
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

.dtc-ac-split { flex: 1; min-height: 0; display: grid; grid-template-columns: 280px 1fr; overflow: hidden; }
@media (max-width: 760px) { .dtc-ac-split { grid-template-columns: 1fr; overflow-y: auto; } }

.dtc-ac-left { display: flex; flex-direction: column; border-right: 1px solid var(--dtc-line); min-height: 0; }
.dtc-acl-top { display: flex; align-items: center; justify-content: space-between; gap: 7px; padding: 10px 12px; border-bottom: 1px solid var(--dtc-line); font-size: 12px; font-weight: 700; color: var(--dtc-gold-hi); }
.dtc-acl-search { flex: 1; min-width: 0; height: 28px; padding: 0 9px; border-radius: 999px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2); color: var(--dtc-ink); font-size: 11.5px; }
.dtc-acl-list { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.dtc-acl-row {
  text-align: left;
  padding: 9px 10px;
  border-radius: 9px;
  border: 1px solid var(--dtc-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dtc-acl-row.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-aclr-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12.5px; }
.dtc-aclr-on { padding: 1px 6px; border-radius: 999px; background: rgba(111, 216, 180, 0.18); color: #7ae5c0; font-size: 10px; font-weight: 700; }
.dtc-aclr-cust { padding: 1px 6px; border-radius: 999px; background: var(--dtc-gold-soft); color: var(--dtc-gold-hi); font-size: 10px; font-weight: 700; }
.dtc-aclr-sub { font-size: 10.5px; color: var(--dtc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.dtc-ac-right { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.dtc-ac-empty { flex: 1; display: grid; place-items: center; color: var(--dtc-muted); font-size: 13px; }
.dtc-acr-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.dtc-acr-name {
  flex: 1;
  min-width: 160px;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-family: var(--dtc-font-serif);
  font-size: 14px;
  font-weight: 700;
}
.dtc-ac-sel { height: 32px; padding: 0 9px; border-radius: 8px; border: 1px solid var(--dtc-gold-line); background: var(--dtc-surface-2); color: var(--dtc-ink); font-size: 12px; }

.dtc-acr-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.dtc-ac-lab { display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; color: var(--dtc-gold); }
.dtc-ac-lab.wide { grid-column: 1 / -1; }
.dtc-ac-lab.grow { flex: 1; }
.dtc-ac-lab input,
.dtc-ac-lab select,
.dtc-ac-lab textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-surface-2);
  color: var(--dtc-ink);
  font-size: 12.5px;
  font-family: inherit;
}
.dtc-ac-lab textarea { flex: 1; min-height: 220px; line-height: 1.65; resize: vertical; }
.dtc-key-wrap { display: flex; gap: 6px; }
.dtc-key-wrap input { flex: 1; }

.dtc-ac-check { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dtc-ink-2); cursor: pointer; }
.dtc-ac-check input { accent-color: var(--dtc-accent); }

.dtc-ping-box {
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--dtc-gold-line);
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.dtc-ping-box.ok { background: rgba(111, 216, 180, 0.14); border-color: rgba(111, 216, 180, 0.4); color: #84ecc7; }
.dtc-ping-box.warn { background: rgba(240, 123, 138, 0.14); border-color: rgba(240, 123, 138, 0.4); color: #f6b2be; }

.dtc-acr-foot { margin-top: auto; padding-top: 10px; border-top: 1px solid var(--dtc-line); display: flex; justify-content: flex-end; gap: 8px; }
.dtc-ac-mini {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink-2);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-ac-mini.on { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); color: var(--dtc-accent-ink); }
.dtc-ac-mini.primary { border-color: transparent; background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }
.dtc-ac-mini.danger { color: var(--dtc-danger); }

.dtc-ac-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--dtc-gold-line);
  background: var(--dtc-card-bg);
  color: var(--dtc-ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dtc-ac-btn.primary { border-color: transparent; background: linear-gradient(135deg, var(--dtc-accent), var(--dtc-accent-2)); color: #fff; }
</style>

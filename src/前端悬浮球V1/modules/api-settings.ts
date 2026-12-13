import { esc, escAttr, qs, qsa } from '../lib/dom-utils';
import { openModal2, closeModal2 } from '../lib/status-bar-bridge';
import { centerNav, registerCenterPage } from '../lib/settings-center';
import { thConfirm, thPrompt } from '../lib/world/ui-kit';
import {
  getPresetEnvPersist, setPresetEnvPersist, resolveGenerateApiConfig,
  getApiPresetNames, envTestPing,
} from '../lib/preset-env';

export { resolveGenerateApiConfig };

const LS_PRESETS = '_th_api_presets_v1';
const LS_ACTIVE = '_th_api_active_v1';

export interface ApiPreset {
  name: string;
  source: string;
  apiurl: string;
  key: string;
  model: string;
  should_stream: boolean;
  temperature: 'same_as_preset'|'unset'|number;
  max_tokens: 'same_as_preset'|'unset'|number;
  top_p: 'same_as_preset'|'unset'|number;
  frequency_penalty: 'same_as_preset'|'unset'|number;
  presence_penalty: 'same_as_preset'|'unset'|number;
  top_k: 'same_as_preset'|'unset'|number;
  proxy_preset?: string;
  wire_schema_mode?: 'auto'|'strict'|'off';
  reasoning_effort?: ''|'low'|'medium'|'high';
  thinking_budget?: 'unset'|number;
  timeout_sec?: number;
  custom_include_body?: string;
}

const DEFAULT_PRESET: ApiPreset = {
  name:'默认', source:'openai', apiurl:'', key:'', model:'', should_stream:false,
  temperature:'same_as_preset', max_tokens:'same_as_preset', top_p:'same_as_preset',
  frequency_penalty:'same_as_preset', presence_penalty:'same_as_preset', top_k:'same_as_preset',
};

function loadPresets(): ApiPreset[] {
  try {
    const raw = localStorage.getItem(LS_PRESETS);
    if(!raw) return [ { ...DEFAULT_PRESET } ];
    const arr = JSON.parse(raw);
    if(!Array.isArray(arr)||!arr.length) return [ { ...DEFAULT_PRESET } ];
    return arr;
  } catch(e){ void e; return [ { ...DEFAULT_PRESET } ]; }
}
function savePresets(arr: ApiPreset[]): void {
  try {
    localStorage.setItem(LS_PRESETS, JSON.stringify(arr));
    // 双向镜像到世界套件 API 预设池（统一预设池，无需再手动导入）
    const worldArr = arr.map(p => ({
      name: p.name, source: p.source, apiurl: p.apiurl, key: p.key, model: p.model,
      temperature: p.temperature, max_tokens: p.max_tokens, top_p: p.top_p,
      frequency_penalty: p.frequency_penalty, presence_penalty: p.presence_penalty, top_k: p.top_k,
      proxy_preset: p.proxy_preset || undefined,
      wire_schema_mode: p.wire_schema_mode || 'auto',
      reasoning_effort: p.reasoning_effort || '',
      thinking_budget: p.thinking_budget ?? 'unset',
      timeout_sec: p.timeout_sec,
      custom_include_body: p.custom_include_body || undefined,
    }));
    localStorage.setItem('_th_world_api_v1', JSON.stringify(worldArr));
  } catch(e){ void e; }
}
function loadActive(): string {
  try { return localStorage.getItem(LS_ACTIVE) || loadPresets()[0].name; } catch(e){ void e; return '默认'; }
}
function saveActive(name: string): void {
  try {
    localStorage.setItem(LS_ACTIVE, name);
    localStorage.setItem('_th_world_api_active_v1', JSON.stringify(name));
  } catch(e){ void e; }
}

function getGetModelList(): ((cfg:{apiurl:string;key?:string})=>Promise<string[]>)|null {
  try {
    const w = window as any;
    if(typeof w.getModelList==='function') return w.getModelList.bind(w);
    const p = window.parent as any;
    if(p && typeof p.getModelList==='function') return p.getModelList.bind(p);
  } catch(e){ void e; }
  return null;
}

interface PanelState {
  presets: ApiPreset[];
  active: string;
  editing: string;
  showKey: boolean;
  models: string[];
  testing: boolean;
  aiPresetName: string;
  selPreset: string;
  onceOnly: boolean;
}
let st: PanelState|null = null;

export function openApiSettings(): void {
  const presets = loadPresets();
  const active = loadActive();
  const pe = getPresetEnvPersist();
  st = { presets, active, editing: active, showKey:false, models:[], testing:false, aiPresetName: pe.aiPresetName, selPreset: pe.presetName, onceOnly: pe.onceOnly };
  const cur = presets.find(p=>p.name===active) || presets[0];
  st.editing = cur.name;
  openModal2(`<i class="fa-solid fa-key"></i> API`, renderApiPanel(), { maxWidth:'min(680px,94vw)', reset: true, revive: openApiSettings, nav: centerNav('api') });
  setTimeout(()=>bindApiEvents(), 60);
}

function curPreset(): ApiPreset|null {
  if(!st) return null;
  return st.presets.find(p=>p.name===st!.editing) || null;
}

function renderApiPanel(): string {
  if(!st) return '';
  const p = curPreset();
  if(!p) return '';
  return `<div class="th-api">
    <div class="th-api-preset-bar">
      <select class="th-api-preset-select th-edit-select" id="th-api-preset">
        ${st.presets.map(pp=>`<option value="${escAttr(pp.name)}" ${pp.name===st!.editing?'selected':''}>${esc(pp.name)}${pp.name===st!.active?' (活动)':''}</option>`).join('')}
      </select>
      <button class="th-btn-sm th-api-preset-new" type="button" title="新建预设"><i class="fa-solid fa-plus"></i></button>
      <button class="th-btn-sm th-api-preset-rename" type="button" title="重命名"><i class="fa-solid fa-pen"></i></button>
      <button class="th-btn-sm th-api-preset-del" type="button" title="删除预设" ${st.presets.length<=1?'disabled':''}><i class="fa-solid fa-trash"></i></button>
      <button class="th-btn-sm th-btn-primary th-api-preset-activate" type="button" ${p.name===st.active?'disabled':''}>设为活动</button>
    </div>

    <div class="th-api-group">
      <div class="th-api-group-label"><i class="fa-solid fa-plug"></i> 连接</div>
      <div class="th-api-form-grid">
        <label class="th-api-field">API 源<input class="th-edit-input" id="th-api-source" list="th-api-source-list" value="${escAttr(p.source)}" placeholder="openai">
          <datalist id="th-api-source-list"><option value="openai"></option><option value="claude"></option><option value="makersuite"></option><option value="vertexai"></option><option value="deepseek"></option><option value="openrouter"></option><option value="custom"></option></datalist>
        </label>
        <label class="th-api-field">Base URL<input class="th-edit-input" id="th-api-apiurl" value="${escAttr(p.apiurl)}" placeholder="https://api.example.com/v1"></label>
        <label class="th-api-field th-api-field-key">API Key
          <div class="th-api-key-row">
            <input class="th-edit-input" id="th-api-key" type="${st.showKey?'text':'password'}" value="${escAttr(p.key)}" placeholder="sk-...">
            <button class="th-icon-btn th-api-key-toggle" type="button" title="${st.showKey?'隐藏':'显示'}"><i class="fa-solid fa-eye${st.showKey?'-slash':''}"></i></button>
          </div>
        </label>
      </div>
      <div class="th-api-test-row">
        <button class="th-btn-sm th-api-test" type="button" ${st.testing?'disabled':''}><i class="fa-solid ${st.testing?'fa-spinner fa-spin':'fa-plug-circle-check'}"></i> ${st.testing?'获取中…':'获取模型'}</button>
        <span class="th-api-test-result" id="th-api-test-result"></span>
      </div>
    </div>

    <div class="th-api-group">
      <div class="th-api-group-label"><i class="fa-solid fa-microchip"></i> 模型</div>
      <div class="th-api-model-row">
        ${st.models.length
          ? `<select class="th-edit-select th-api-model-select" id="th-api-model-sel">${st.models.map(m=>`<option value="${escAttr(m)}" ${m===p.model?'selected':''}>${esc(m)}</option>`).join('')}</select>`
          : `<input class="th-edit-input" id="th-api-model-manual" value="${escAttr(p.model)}" placeholder="手填模型名,如 gpt-4o">`}
      </div>
    </div>

    <div class="th-api-group">
      <div class="th-api-group-label"><i class="fa-solid fa-sliders"></i> 采样参数</div>
      <div class="th-api-sampling">
        ${samplingRow('temperature','温度',p.temperature,0,2,0.1)}
        ${samplingRow('max_tokens','最大 tokens',p.max_tokens,64,128000,256)}
        ${samplingRow('top_p','top_p',p.top_p,0,1,0.05)}
        ${samplingRow('frequency_penalty','频率惩罚',p.frequency_penalty,-2,2,0.1)}
        ${samplingRow('presence_penalty','存在惩罚',p.presence_penalty,-2,2,0.1)}
        ${samplingRow('top_k','top_k',p.top_k,0,500,1)}
      </div>
    </div>

    <div class="th-api-group">
      <div class="th-api-group-label"><i class="fa-solid fa-stream"></i> 流式与高级模型适配</div>
      <label class="th-api-stream-row">
        <span>should_stream(流式传输)</span>
        <label class="th-appearance-switch"><input type="checkbox" id="th-api-stream" ${p.should_stream?'checked':''}><span class="th-appearance-switch-track"><span class="th-appearance-switch-thumb"></span></span></label>
      </label>
      <details class="th-api-adv" style="margin-top:8px;padding:8px 10px;border:1px solid var(--dv,#f0e3ec);border-radius:10px;background:rgba(255,255,255,.65)">
        <summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--tx)">高级模型适配（4H / 推理模型 / Schema / 反代 / 超时）</summary>
        <div style="display:grid;gap:8px;margin-top:8px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <span style="font-size:11px;color:var(--tx3)">针对 4H / Gemini-4 / 思考模型，可一键套用稳态参数（防空回、免惩罚参数 400、防思考挤占输出）。</span>
            <button class="th-btn-sm th-api-apply-4h" type="button"><i class="fa-solid fa-wand-magic-sparkles"></i> 套用 4H 稳态参数</button>
          </div>
          <div class="th-api-form-grid">
            <label class="th-api-field">结构化 Schema 模式
              <select class="th-edit-select" id="th-api-wireschema">
                <option value="auto" ${(p.wire_schema_mode||'auto')==='auto'?'selected':''}>自动（支持则用，400/空回自动降级）</option>
                <option value="strict" ${p.wire_schema_mode==='strict'?'selected':''}>强制开启原生 json_schema</option>
                <option value="off" ${p.wire_schema_mode==='off'?'selected':''}>关闭原生 Schema（纯提示词约束，推荐 4H/反代）</option>
              </select>
            </label>
            <label class="th-api-field">推理强度 (reasoning_effort)
              <select class="th-edit-select" id="th-api-reasoning">
                <option value="" ${!p.reasoning_effort?'selected':''}>默认（不传）</option>
                <option value="low" ${p.reasoning_effort==='low'?'selected':''}>low</option>
                <option value="medium" ${p.reasoning_effort==='medium'?'selected':''}>medium</option>
                <option value="high" ${p.reasoning_effort==='high'?'selected':''}>high</option>
              </select>
            </label>
            <label class="th-api-field">思考预算 (thinking_budget，留空=不传)
              <input class="th-edit-input" id="th-api-thinkbudget" type="number" min="0" max="65536" step="256" value="${typeof p.thinking_budget==='number'?p.thinking_budget:''}" placeholder="留空不传">
            </label>
            <label class="th-api-field">单次请求超时（秒）
              <input class="th-edit-input" id="th-api-timeout" type="number" min="15" max="600" step="15" value="${p.timeout_sec||120}">
            </label>
            <label class="th-api-field">反代预设名 (proxy_preset)
              <input class="th-edit-input" id="th-api-proxy" value="${escAttr(p.proxy_preset||'')}" placeholder="可选，留空不传">
            </label>
            <label class="th-api-field">附加请求体 JSON (custom_include_body)
              <input class="th-edit-input" id="th-api-incbody" value="${escAttr(p.custom_include_body||'')}" placeholder='可选，如 {"seed":42}'>
            </label>
          </div>
        </div>
      </details>
    </div>

    <div class="th-api-group th-api-group-ai">
      <div class="th-api-group-label"><i class="fa-solid fa-diagram-project"></i> AI 总结 API 预设</div>
      <div class="th-api-ai-api">
        <span class="th-api-ai-mode-lbl">使用哪个 API 预设</span>
        <select class="th-edit-select" id="th-api-aipreset">
          <option value="" ${st.aiPresetName===''?'selected':''}>用活动预设（${esc(st.active)}）</option>
          ${getApiPresetNames().map(n=>`<option value="${escAttr(n)}" ${n===st!.aiPresetName?'selected':''}>${esc(n)}</option>`).join('')}
        </select>
        <button class="th-btn-sm th-api-env-test" type="button" title="测试当前 AI 环境可用性"><i class="fa-solid fa-flask"></i> 测试</button>
      </div>
      <div class="th-api-ai-saved-snapshot" id="th-api-ai-snapshot">${renderSavedSnapshot()}</div>
      <div class="th-api-ai-actions">
        <button class="th-btn-sm th-btn-primary th-api-ai-save" type="button"><i class="fa-solid fa-floppy-disk"></i> 保存</button>
        <button class="th-btn-sm th-api-ai-clear" type="button"><i class="fa-solid fa-eraser"></i> 清除选择</button>
      </div>
      <div style="font-size:11px;color:var(--tx3)">提示词编排、提取风格与模板请在设置中心「提示词」页面中统一管理。</div>
    </div>

    <div class="th-api-actions">
      <span class="th-api-active-hint">活动预设：<b>${esc(st.active)}</b>（主面板与世界接口自动同步）</span>
      <button class="th-btn-sm th-btn-primary th-api-done" type="button"><i class="fa-solid fa-floppy-disk"></i> 保存预设</button>
    </div>
    <div class="th-api-hint"><i class="fa-solid fa-circle-info"></i> 主面板 AI 总结与卡片润色统一使用此处选定的 API 预设（自动适配不同模型采样与 Schema 约束）。</div>
  </div>`;
}

function renderSavedSnapshot(): string {
  const pe = getPresetEnvPersist();
  const api = pe.aiPresetName || '(活动预设)';
  return `<span class="th-api-ai-snap-lbl">当前已保存：</span><b>API=${esc(api)}</b>`;
}

function samplingRow(field:string, label:string, val:'same_as_preset'|'unset'|number, min:number, max:number, step:number): string {
  const isNum = typeof val === 'number';
  const mode = isNum ? 'custom' : (val as string);
  const num = isNum ? (val as number) : min;
  return `<div class="th-api-sample-row" data-sample="${field}">
    <span class="th-api-sample-label">${esc(label)}</span>
    <select class="th-edit-select th-api-sample-mode" data-sample-mode="${field}">
      <option value="same_as_preset" ${mode==='same_as_preset'?'selected':''}>同预设</option>
      <option value="unset" ${mode==='unset'?'selected':''}>不设置</option>
      <option value="custom" ${mode==='custom'?'selected':''}>自定义</option>
    </select>
    <input class="th-edit-input th-api-sample-num" type="number" data-sample-num="${field}" min="${min}" max="${max}" step="${step}" value="${num}" ${isNum?'':'style="display:none"'}>
  </div>`;
}

function bindApiEvents(): void {
  if(!st) return;
  const refresh = ()=>{ const body=qs('.th-modal-body-2'); if(body){ body.innerHTML=renderApiPanel(); setTimeout(()=>bindApiEvents(),40); } };

  qs('#th-api-preset')?.addEventListener('change',function(this:HTMLSelectElement){
    if(!st) return;
    const prev = curPreset();
    if (prev) { collectFormToPreset(prev); savePresets(st.presets); }
    st.models = [];
    st.editing = this.value;
    refresh();
  });
  qs('.th-api-preset-new')?.addEventListener('click',()=>{
    if(!st) return;
    let n='预设'+(st.presets.length+1);
    while(st.presets.some(p=>p.name===n)) n='预设'+(Math.floor(Math.random()*9000)+1000);
    st.presets.push({ ...DEFAULT_PRESET, name:n });
    st.models = [];
    st.editing=n; savePresets(st.presets); refresh();
  });
  qs('.th-api-preset-rename')?.addEventListener('click',async()=>{
    if(!st) return; const p=curPreset(); if(!p) return;
    const n=(await thPrompt({title:'重命名预设',value:p.name,placeholder:'新名称'})||'').trim(); if(!n||n===p.name) return;
    if(st.presets.some(x=>x.name===n)){ toastr?.warning?.('该名称已存在'); return; }
    const old=p.name; p.name=n;
    if(st.active===old) { st.active=n; saveActive(n); }
    if(st.aiPresetName===old) { st.aiPresetName=n; setPresetEnvPersist({ presetName: st.selPreset, onceOnly: st.onceOnly, aiPresetName: n }); }
    st.editing=n; savePresets(st.presets); refresh();
  });
  qs('.th-api-preset-del')?.addEventListener('click',async function(this:HTMLButtonElement){
    if(!st||this.disabled) return; if(st.presets.length<=1) return;
    const p=curPreset(); if(!p) return;
    if(!await thConfirm({title:'删除预设',message:`确定要删除预设「${p.name}」吗？`,confirmText:'删除',danger:true})) return;
    st.presets = st.presets.filter(x=>x.name!==p.name);
    if(st.active===p.name){ st.active=st.presets[0].name; saveActive(st.active); }
    if(st.aiPresetName===p.name){ st.aiPresetName=''; setPresetEnvPersist({ presetName: st.selPreset, onceOnly: st.onceOnly, aiPresetName: '' }); }
    st.models = [];
    st.editing=st.presets[0].name; savePresets(st.presets); refresh();
  });
  qs('.th-api-preset-activate')?.addEventListener('click',function(this:HTMLButtonElement){
    if(!st||this.disabled) return; const p=curPreset(); if(!p) return;
    collectFormToPreset(p);
    st.active=p.name; saveActive(p.name); savePresets(st.presets);
    toastr?.success?.(`已设「${p.name}」为活动预设`);
    refresh();
  });

  bindInput('#th-api-source', v=>{ const p=curPreset(); if(p){ p.source=v; savePresets(st!.presets); } });
  bindInput('#th-api-apiurl', v=>{ const p=curPreset(); if(p){ p.apiurl=v; savePresets(st!.presets); } });
  bindInput('#th-api-key', v=>{ const p=curPreset(); if(p){ p.key=v; savePresets(st!.presets); } });
  qs('.th-api-key-toggle')?.addEventListener('click',()=>{ if(st){ st.showKey=!st.showKey; refresh(); } });
  bindInput('#th-api-model-manual', v=>{ const p=curPreset(); if(p){ p.model=v; savePresets(st!.presets); } });
  qs('#th-api-model-sel')?.addEventListener('change',function(this:HTMLSelectElement){
    const p=curPreset(); if(p){ p.model=this.value; savePresets(st!.presets); }
  });
  qs('#th-api-stream')?.addEventListener('change',function(this:HTMLInputElement){
    const p=curPreset(); if(p){ p.should_stream=this.checked; savePresets(st!.presets); }
  });
  qs('#th-api-wireschema')?.addEventListener('change',function(this:HTMLSelectElement){
    const p=curPreset(); if(p){ p.wire_schema_mode=(this.value as any)||'auto'; savePresets(st!.presets); }
  });
  qs('#th-api-reasoning')?.addEventListener('change',function(this:HTMLSelectElement){
    const p=curPreset(); if(p){ p.reasoning_effort=(this.value as any)||''; savePresets(st!.presets); }
  });
  qs('#th-api-thinkbudget')?.addEventListener('change',function(this:HTMLInputElement){
    const p=curPreset(); if(p){ const v=this.value.trim(); p.thinking_budget=v===''?'unset':Math.max(0,Number(v)||0); savePresets(st!.presets); }
  });
  qs('#th-api-timeout')?.addEventListener('change',function(this:HTMLInputElement){
    const p=curPreset(); if(p){ const v=Number(this.value); p.timeout_sec=Number.isFinite(v)&&v>=15?Math.min(600,Math.round(v)):120; savePresets(st!.presets); }
  });
  bindInput('#th-api-proxy', v=>{ const p=curPreset(); if(p){ p.proxy_preset=v.trim()||undefined; savePresets(st!.presets); } });
  bindInput('#th-api-incbody', v=>{ const p=curPreset(); if(p){ p.custom_include_body=v.trim()||undefined; savePresets(st!.presets); } });
  qs('.th-api-apply-4h')?.addEventListener('click',()=>{
    const p=curPreset(); if(!p||!st) return;
    collectFormToPreset(p);
    p.temperature = 1.0;
    p.top_p = 0.95;
    p.max_tokens = 8192;
    p.frequency_penalty = 'unset';
    p.presence_penalty = 'unset';
    p.top_k = 'unset';
    p.wire_schema_mode = 'off';
    p.timeout_sec = 150;
    savePresets(st.presets);
    toastr?.success?.(`已为「${p.name}」套用 4H 稳态参数（max_tokens=8192 · 禁用惩罚参数 · 关闭易错原生 Schema · 超时 150s）`);
    refresh();
  });
  const SAMPLING_DEFAULTS: Record<string, number> = {
    temperature: 0.7, max_tokens: 4096, top_p: 0.9, frequency_penalty: 0, presence_penalty: 0, top_k: 40,
  };
  qsa('[data-sample-mode]').forEach(sel=>sel.addEventListener('change',function(this:HTMLSelectElement){
    if(!st) return; const field=this.getAttribute('data-sample-mode') as keyof ApiPreset;
    const p=curPreset(); if(!p) return;
    const numInput = qs<HTMLInputElement>(`[data-sample-num="${field}"]`);
    if(this.value==='custom'){
      const defVal = SAMPLING_DEFAULTS[String(field)] ?? 0;
      const cur = (p as any)[field];
      const nextNum = typeof cur === 'number' ? cur : defVal;
      if(numInput){ numInput.style.display=''; numInput.value = String(nextNum); }
      (p as any)[field] = nextNum;
    } else {
      if(numInput) numInput.style.display='none';
      (p as any)[field] = this.value as any;
    }
    savePresets(st.presets);
  }));
  qsa('[data-sample-num]').forEach(inp=>inp.addEventListener('change',function(this:HTMLInputElement){
    if(!st) return; const field=this.getAttribute('data-sample-num') as keyof ApiPreset;
    const p=curPreset(); if(!p) return;
    (p as any)[field] = Number(this.value)||0; savePresets(st.presets);
  }));

  qs('.th-api-test')?.addEventListener('click', async (ev: Event) => {
    const btn = ev.currentTarget as HTMLButtonElement | null;
    if (!st || !btn || btn.disabled) return;
    const p=curPreset(); if(!p) return;
    collectFormToPreset(p);
    if(!p.apiurl){ toastr?.warning?.('请先填写 Base URL'); return; }
    btn.disabled=true;
    const oldHtml=btn.innerHTML; btn.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> 获取中…';
    const fn=getGetModelList();
    const resultEl=qs('#th-api-test-result');
    const refreshModelGroup = ()=>{
      const row=qs('.th-api-model-row');
      if(row){
        if (st!.models.length && !st!.models.includes(p.model)) {
          p.model = st!.models[0];
          savePresets(st!.presets);
        }
        row.innerHTML = st!.models.length
          ? `<select class="th-edit-select th-api-model-select" id="th-api-model-sel">${st!.models.map(m=>`<option value="${escAttr(m)}" ${m===p.model?'selected':''}>${esc(m)}</option>`).join('')}</select>`
          : `<input class="th-edit-input" id="th-api-model-manual" value="${escAttr(p.model)}" placeholder="手填模型名,如 gpt-4o">`;
        qs('#th-api-model-manual')?.addEventListener('input',function(this:HTMLInputElement){ const pp=curPreset(); if(pp){ pp.model=this.value; savePresets(st!.presets); } });
        qs('#th-api-model-sel')?.addEventListener('change',function(this:HTMLSelectElement){ const pp=curPreset(); if(pp){ pp.model=this.value; savePresets(st!.presets); } });
      }
    };
    if(!fn){
      btn.disabled=false; btn.innerHTML=oldHtml;
      if(resultEl) resultEl.innerHTML='<span class="th-api-fail">当前环境无 getModelList 接口</span>';
      return;
    }
    try{
      const models=await fn({ apiurl:p.apiurl, key:p.key||undefined });
      st.models=Array.isArray(models)?models:[];
      btn.disabled=false; btn.innerHTML=oldHtml;
      if(resultEl) resultEl.innerHTML=`<span class="th-api-ok"><i class="fa-solid fa-circle-check"></i> 成功,${st.models.length} 个模型</span>`;
      toastr?.success?.(`连接成功,获取到 ${st.models.length} 个模型`);
      refreshModelGroup();
    }catch(e){
      st.models=[];
      btn.disabled=false; btn.innerHTML=oldHtml;
      const msg=(e as Error)?.message||String(e);
      if(resultEl) resultEl.innerHTML=`<span class="th-api-fail"><i class="fa-solid fa-circle-xmark"></i> ${esc(msg)}</span>`;
      toastr?.error?.('连接失败: '+msg);
    }
  });

  qs('#th-api-aipreset')?.addEventListener('change',function(this:HTMLSelectElement){
    if(!st) return; st.aiPresetName = this.value;
  });
  qs('.th-api-env-test')?.addEventListener('click',()=>{
    if(!st) return;
    const p = curPreset();
    if (p) collectFormToPreset(p);
    savePresets(st.presets);
    const btn = qs<HTMLButtonElement>('.th-api-env-test');
    const old = btn?.innerHTML;
    if(btn){ btn.disabled=true; btn.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> 测试中'; }
    const targetName = st.aiPresetName || st.active || p?.name;
    envTestPing(targetName).then(t=>{
      toastr?.success?.('连接正常：'+String(t).slice(0,80));
    }).catch(e=>{
      toastr?.error?.('测试失败：'+(e instanceof Error?e.message:String(e)));
    }).finally(()=>{
      if(btn){ btn.disabled=false; btn.innerHTML=old||''; }
    });
  });
  qs('.th-api-ai-save')?.addEventListener('click',()=>{
    if(!st) return;
    setPresetEnvPersist({ presetName: st.selPreset, onceOnly: st.onceOnly, aiPresetName: st.aiPresetName });
    const snap = qs('#th-api-ai-snapshot'); if(snap) snap.innerHTML = renderSavedSnapshot();
    toastr?.success?.('已保存 AI 总结来源设置');
  });
  qs('.th-api-ai-clear')?.addEventListener('click',()=>{
    if(!st) return;
    st.aiPresetName=''; st.selPreset=''; st.onceOnly=true;
    setPresetEnvPersist({ presetName: '', onceOnly: true, aiPresetName: '' });
    const sel = qs<HTMLSelectElement>('#th-api-aipreset'); if(sel) sel.value='';
    const snap = qs('#th-api-ai-snapshot'); if(snap) snap.innerHTML = renderSavedSnapshot();
    toastr?.info?.('已清除 AI 总结来源选择');
  });

  qs('.th-api-done')?.addEventListener('click',()=>{
    const p=curPreset(); if(p){ collectFormToPreset(p); savePresets(st!.presets); }
    setPresetEnvPersist({ presetName: st!.selPreset, onceOnly: st!.onceOnly, aiPresetName: st!.aiPresetName });
    closeModal2();
  });
}

function collectFormToPreset(p: ApiPreset): void {
  const g = (id:string)=>{ const el=qs<HTMLInputElement|HTMLSelectElement>(id); return el?el.value:''; };
  p.source=g('#th-api-source'); p.apiurl=g('#th-api-apiurl'); p.key=g('#th-api-key');
  const modelSel=qs<HTMLSelectElement>('#th-api-model-sel');
  const modelInp=qs<HTMLInputElement>('#th-api-model-manual');
  p.model = modelSel?modelSel.value:(modelInp?modelInp.value:p.model);
  const stream=qs<HTMLInputElement>('#th-api-stream'); if(stream) p.should_stream=stream.checked;
  const ws=qs<HTMLSelectElement>('#th-api-wireschema'); if(ws) p.wire_schema_mode=(ws.value as any)||'auto';
  const re=qs<HTMLSelectElement>('#th-api-reasoning'); if(re) p.reasoning_effort=(re.value as any)||'';
  const tb=qs<HTMLInputElement>('#th-api-thinkbudget'); if(tb){ const v=tb.value.trim(); p.thinking_budget=v===''?'unset':Math.max(0,Number(v)||0); }
  const to=qs<HTMLInputElement>('#th-api-timeout'); if(to){ const v=Number(to.value); p.timeout_sec=Number.isFinite(v)&&v>=15?Math.min(600,Math.round(v)):120; }
  const pr=qs<HTMLInputElement>('#th-api-proxy'); if(pr) p.proxy_preset=pr.value.trim()||undefined;
  const ib=qs<HTMLInputElement>('#th-api-incbody'); if(ib) p.custom_include_body=ib.value.trim()||undefined;
}

function bindInput(sel:string, cb:(v:string)=>void): void {
  const el = qs<HTMLInputElement>(sel);
  if (!el) return;
  let timer = 0;
  el.addEventListener('change',function(this:HTMLInputElement){
    if (timer) { window.clearTimeout(timer); timer = 0; }
    cb(this.value);
  });
  el.addEventListener('input',function(this:HTMLInputElement){
    const v = this.value;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => { timer = 0; cb(v); }, 180);
  });
}

// 登记到设置中心导航（lib/settings-center 的 registry，避免反向 import）
registerCenterPage('api', openApiSettings);

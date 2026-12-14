// 世界书识别器 modal + 条目编辑器。
// 依赖主文件保留的世界书/managed 状态工具与二级弹窗基元。
// ================================================================
import { MANAGED_CFG } from '../lib/config';
import { type InspectorEntry } from '../lib/managed-store';
import { esc, escAttr, qs, qsa, clamp } from '../lib/dom-utils';
import { safeGetWorldbook } from '../lib/tavern-api';
import {
  openModal2,
  closeModal2,
} from '../lib/status-bar-bridge';
import { centerNav, registerCenterPage } from '../lib/settings-center';
import {
  loadInspectorEntries,
  sortInspectorEntries,
  strategyLabel,
  positionLabel,
  updateInspectorEntry,
  refreshManagedStatesAfterWorldbookEdit,
  parseManagedEntryName,
  keysToText,
  textToKeys,
  numberFromInput,
  nullableNumberFromInput,
  boolFromSelect,
} from './managed-modal';

let wbLastSearch = '';
let wbLastScrollTop = 0;

export async function openWorldbookInspectorModal(filter='') {
  wbLastSearch = filter;
  let entries:InspectorEntry[]=[];
  try { entries=await loadInspectorEntries(); }
  catch(e){ console.warn('[此间天地] 世界书读取失败',e); toastr?.warning?.('世界书读取失败，请确认当前角色卡已绑定世界书'); entries=[]; }
  entries=sortInspectorEntries(entries);
  wbEntries=entries;
  let h=`<div class="th-wb-tools"><input class="th-wb-search th-edit-input" id="th-wb-search" placeholder="搜索世界书、条目名或内容..." value="${escAttr(filter)}"><button class="th-wb-refresh" id="th-wb-refresh"><i class="fa-solid fa-rotate"></i> 刷新</button></div>`;
  h+=renderWorldbookInspectorBody(entries,filter);
  openModal2(`<i class="fa-solid fa-book-open"></i> 世界书识别`,h,{ reset:true, revive:()=>{ void openWorldbookInspectorModal(wbLastSearch); }, nav:centerNav('worldbook') });
  setTimeout(()=>{
    bindWorldbookInspectorEvents(filter, entries);
    if(wbLastScrollTop > 0){
      const bodyWrap = qs('.th-modal-body-2') || qs('.th-modal-body');
      if(bodyWrap) bodyWrap.scrollTop = wbLastScrollTop;
    }
  },60);
}

// IME 组字标志：避免 input 事件在拼音组字过程中触发搜索重渲染导致输入中断。
// 模块闭包变量（单实例，无并发需求）。
let wbSearchComposing = false;
let wbSearchTimer: ReturnType<typeof setTimeout> | null = null;

// 570 条条目时最痛的是「一眼望不到头」：这里按世界书分组（可折叠）+ 快捷筛选，
// 折叠状态存在模块闭包里，搜索/快捷筛选重渲染后依然保持。
type WbQuick = 'all'|'on'|'off'|'raw';
let wbQuick: WbQuick = 'all';
const wbCollapsedBooks = new Set<string>();
let wbEntries: InspectorEntry[] = [];

const WB_QUICKS: [WbQuick, string][] = [['all','全部'],['on','已启用'],['off','未启用'],['raw','无前缀']];

function wbPassQuick(item:InspectorEntry): boolean {
  if(wbQuick==='on') return !!item.entry.enabled;
  if(wbQuick==='off') return !item.entry.enabled;
  if(wbQuick==='raw') return !item.managedKind;
  return true;
}

function renderWorldbookInspectorBody(entries:InspectorEntry[], filter:string): string {
  const q=filter.trim().toLowerCase();
  const hit=q?entries.filter(item=>`${item.worldbookName} ${item.entry.name} ${item.entry.content}`.toLowerCase().includes(q)):entries;
  if(!entries.length) return `<div class="th-wb-body"><div class="th-empty"><i class="fa-solid fa-book-open"></i> 当前角色卡没有可读取的世界书条目</div></div>`;
  const filteredRaw=hit.filter(wbPassQuick);
  const filtered=[...filteredRaw.filter(i=>!!i.entry.enabled), ...filteredRaw.filter(i=>!i.entry.enabled)];
  /* 统计条按设计稿 .scan-cards / .scan-rate（L1626-1641）：先是四个数字格，
     再是一条识别率进度条。数字全部由 entries 现算，不写死。 */
  const total=entries.length;
  const bound=entries.filter(item=>!!item.managedKind).length;
  const books=new Set(entries.map(item=>item.worldbookName)).size;
  const rate=total?Math.round((bound/total)*1000)/10:0;
  const quicks=WB_QUICKS.map(([id,label])=>{
    const cnt=id==='all'?entries.length:id==='on'?entries.filter(i=>i.entry.enabled).length
      :id==='off'?entries.filter(i=>!i.entry.enabled).length:total-bound;
    return `<button class="th-wb-quick ${wbQuick===id?'on':''}" data-wb-quick="${id}">${label}<b>${cnt}</b></button>`;
  }).join('');
  return `<div class="th-wb-body">
    <div class="th-wb-scan">
      <div class="th-wb-sc"><b>${total}</b><em>世界书条目</em></div>
      <div class="th-wb-sc ok"><b>${bound}</b><em>带前缀</em></div>
      <div class="th-wb-sc"><b>${total-bound}</b><em>无前缀</em></div>
      <div class="th-wb-sc"><b>${books}</b><em>世界书</em></div>
    </div>
    <div class="th-wb-rate"><span>前缀识别率</span><b>${rate}%</b><i><u style="width:${rate}%"></u></i></div>
    <div class="th-wb-bar">
      <div class="th-wb-quicks">${quicks}</div>
      <div class="th-wb-all"><button data-wb-all="open" title="展开全部分组">展开</button><button data-wb-all="close" title="折叠全部分组">折叠</button></div>
    </div>
    <div class="th-wb-summary"><i class="fa-solid fa-book"></i> 已读取 ${total} 个角色卡世界书条目，当前显示 ${filtered.length} 个</div>
    <div class="th-wb-list">${filtered.length?renderWorldbookInspectorList(filtered):'<div class="th-wb-none"><i class="fa-regular fa-face-meh"></i> 没有符合条件的条目，换个筛选或搜索结果试试</div>'}</div>
  </div>`;
}

function wbRowHtml(item:InspectorEntry): string {
  const e=item.entry;
  const managed=item.managedKind?`<span class="th-wb-prefix ${item.managedKind}">${MANAGED_CFG[item.managedKind].prefix}</span>`:'';
  const strategy=e.strategy?.type||'constant';
  const pos=e.position||{} as WorldbookEntry['position'];
  const bm=e.enabled?`<span class="th-bm" data-st="on" aria-hidden="true"></span>`:'';
  return `<div class="th-wb-row${e.enabled?'':' is-off'}" data-wb="${escAttr(item.worldbookName)}" data-uid="${e.uid}">
      <div class="th-wb-row-main">
        <span class="th-bm-slot">${bm}</span>
        <div class="th-wb-row-title"><span class="th-wb-name">${managed}${esc(e.name)}</span><span class="th-wb-book">order ${esc(pos.order??0)}</span></div>
      </div>
      <div class="th-wb-row-actions">
        <button class="th-wb-switch-mini ${e.enabled?'on':'off'}" data-wb-action="toggle" title="${e.enabled?'点击关闭':'点击开启'}" aria-label="开关"><span class="th-wb-switch-mini-track"><span class="th-wb-switch-mini-thumb"></span></span></button>
        <button class="th-wb-chip strategy ${strategy}" data-wb-action="strategy">${strategyLabel(strategy)}</button>
        <span class="th-wb-chip pos">${esc(positionLabel(pos.type))}</span>
        <button class="th-wb-detail-btn" data-wb-action="detail"><i class="fa-solid fa-pen-to-square"></i> 详情</button>
      </div>
    </div>`;
}

function renderWorldbookInspectorList(items:InspectorEntry[]): string {
  // 按世界书分组（保持 sortInspectorEntries 的组内顺序），每组给计数与启用数。
  const order: string[]=[]; const bucket=new Map<string,InspectorEntry[]>();
  for(const it of items){
    let arr=bucket.get(it.worldbookName);
    if(!arr){ arr=[]; bucket.set(it.worldbookName,arr); order.push(it.worldbookName); }
    arr.push(it);
  }
  return order.map(name=>{
    const arr=bucket.get(name)!;
    const on=arr.filter(it=>it.entry.enabled).length;
    const collapsed=wbCollapsedBooks.has(name);
    return `<div class="th-wb-grp" data-wb-grp="${escAttr(name)}" data-collapsed="${collapsed?'true':'false'}">
      <button class="th-wb-grp-head" data-wb-grp-toggle="${escAttr(name)}" aria-expanded="${collapsed?'false':'true'}">
        <i class="fa-solid fa-chevron-down th-wb-grp-caret"></i>
        <span class="th-wb-grp-name">${esc(name)}</span>
        <span class="th-wb-grp-cnt">${arr.length} 条</span>
        <span class="th-wb-grp-on">${on} 启用</span>
      </button>
      <div class="th-wb-grp-body">${arr.map(wbRowHtml).join('')}</div>
    </div>`;
  }).join('');
}

function bindWorldbookInspectorEvents(filter:string, entries:InspectorEntry[]) {
  qs('#th-wb-refresh')?.addEventListener('click',()=>{ void openWorldbookInspectorModal((qs<HTMLInputElement>('#th-wb-search')?.value ?? filter)); });
  qs('#th-wb-search')?.addEventListener('compositionstart',()=>{ wbSearchComposing=true; });
  qs('#th-wb-search')?.addEventListener('compositionend',function(this:HTMLInputElement){
    wbSearchComposing=false;
    if(wbSearchTimer) clearTimeout(wbSearchTimer);
    wbSearchTimer=setTimeout(()=>renderWorldbookSearchBody(entries,this.value),220);
  });
  qs('#th-wb-search')?.addEventListener('input',function(this:HTMLInputElement){
    if(wbSearchComposing) return;
    if(wbSearchTimer) clearTimeout(wbSearchTimer);
    wbSearchTimer=setTimeout(()=>renderWorldbookSearchBody(entries,this.value),220);
  });
  bindWorldbookRows(filter);
}

function renderWorldbookSearchBody(entries:InspectorEntry[], value:string) {
  wbLastSearch = value;
  const body=qs('.th-wb-body');
  if(body) body.outerHTML=renderWorldbookInspectorBody(entries,value);
  bindWorldbookRows(value);
}

function bindWorldbookRows(filter:string) {
  // 分组折叠：只改属性，不重渲染（保住滚动位置与搜索框焦点）
  qsa('.th-wb-grp-head').forEach(hd=>hd.addEventListener('click',function(this:HTMLElement,e:Event){
    e.stopPropagation();
    const name=this.getAttribute('data-wb-grp-toggle')||'';
    const grp=this.closest<HTMLElement>('.th-wb-grp');
    if(!grp) return;
    const next=grp.getAttribute('data-collapsed')==='true'?'false':'true';
    grp.setAttribute('data-collapsed',next);
    this.setAttribute('aria-expanded',next==='true'?'false':'true');
    if(next==='true') wbCollapsedBooks.add(name); else wbCollapsedBooks.delete(name);
  }));
  qsa('[data-wb-all]').forEach(btn=>btn.addEventListener('click',function(this:HTMLElement,e:Event){
    e.stopPropagation();
    const close=this.getAttribute('data-wb-all')==='close';
    qsa('.th-wb-grp').forEach(grp=>{
      const name=grp.getAttribute('data-wb-grp')||'';
      grp.setAttribute('data-collapsed',close?'true':'false');
      const hd=grp.querySelector<HTMLElement>('.th-wb-grp-head');
      if(hd) hd.setAttribute('aria-expanded',close?'false':'true');
      if(close) wbCollapsedBooks.add(name); else wbCollapsedBooks.delete(name);
    });
  }));
  qsa('[data-wb-quick]').forEach(btn=>btn.addEventListener('click',function(this:HTMLElement,e:Event){
    e.stopPropagation();
    const v=this.getAttribute('data-wb-quick') as WbQuick;
    if(!v||v===wbQuick) return;
    wbQuick=v;
    const body=qs('.th-wb-body');
    const val=qs<HTMLInputElement>('#th-wb-search')?.value ?? filter;
    if(body) body.outerHTML=renderWorldbookInspectorBody(wbEntries, val);
    bindWorldbookRows(val);
  }));
  qsa('.th-wb-row').forEach(row=>row.addEventListener('click',async function(this:HTMLElement,e:Event){
    const action=(e.target as HTMLElement).closest<HTMLElement>('[data-wb-action]')?.getAttribute('data-wb-action')||'';
    if(!action) return;
    e.stopPropagation();
    const worldbookName=this.getAttribute('data-wb')||'';
    const uid=Number(this.getAttribute('data-uid'));
    if(!worldbookName||isNaN(uid)) return;
    if(action==='detail'){
      const sInp = qs<HTMLInputElement>('#th-wb-search');
      if(sInp) wbLastSearch = sInp.value;
      const bodyWrap = qs('.th-modal-body-2') || qs('.th-modal-body');
      wbLastScrollTop = bodyWrap?.scrollTop || 0;
      await openWorldbookEntryDetail(worldbookName,uid);
      return;
    }
    if(action==='toggle'){
      await updateInspectorEntry(worldbookName,uid,entry=>({...entry,enabled:!entry.enabled}));
    } else if(action==='strategy'){
      await updateInspectorEntry(worldbookName,uid,entry=>{
        const current=entry.strategy?.type||'constant';
        const next=current==='constant'?'selective':'constant';
        const fallback=parseManagedEntryName(entry.name).name||entry.name;
        return {...entry,strategy:{...entry.strategy,type:next,keys:next==='selective'&&(!entry.strategy.keys||!entry.strategy.keys.length)?[fallback]:entry.strategy.keys}};
      });
    }
    const bodyWrap = qs('.th-modal-body-2') || qs('.th-modal-body');
    wbLastScrollTop = bodyWrap?.scrollTop || 0;
    await refreshManagedStatesAfterWorldbookEdit();
    void openWorldbookInspectorModal((qs<HTMLInputElement>('#th-wb-search')?.value ?? filter));
  }));
}

// 导出供 init-manager 面板「编辑」按钮复用（按 worldbook+uid 打开同款条目编辑器）
export async function openWorldbookEntryDetail(worldbookName:string, uid:number) {
  const entries=await safeGetWorldbook(worldbookName);
  const entry=entries.find(e=>e.uid===uid);
  if(!entry){ toastr?.warning?.('条目不存在，可能已被修改或删除'); return; }
  const h=renderWorldbookEntryEditor(worldbookName,entry);
  openModal2(`<i class="fa-solid fa-pen-to-square"></i> 世界书条目设置`,h);
  setTimeout(()=>bindWorldbookEntryEditor(worldbookName,uid),60);
}

function renderSelect(name:string, value:string, options:[string,string][]): string {
  return `<select class="th-wb-field th-edit-select" data-wb-field="${name}">${options.map(([v,l])=>`<option value="${escAttr(v)}" ${v===value?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
}
function renderInput(name:string,value:any,type='text'): string { return `<input class="th-wb-field th-edit-input" data-wb-field="${name}" type="${type}" value="${escAttr(value??'')}">`; }
function renderTextarea(name:string,value:any,rows=3): string { return `<textarea class="th-wb-field th-edit-textarea" data-wb-field="${name}" rows="${rows}">${esc(value??'')}</textarea>`; }
// 布尔字段用 galgame 滑动开关(隐藏 checkbox + slider)
function renderBool(name:string,value:boolean): string {
  const checked=value?'checked':'';
  return `<label class="th-wb-switch"><input type="checkbox" class="th-wb-field th-wb-switch-input" data-wb-field="${escAttr(name)}" ${checked}><span class="th-wb-switch-track"><span class="th-wb-switch-thumb"></span></span></label>`;
}
// 分组小标题(可折叠)
function renderGroupHeader(title:string, icon:string, collapsed=false): string {
  return `<div class="th-wb-group-header" data-wb-group-toggle="${escAttr(title)}" data-collapsed="${collapsed?'true':'false'}"><i class="${icon}"></i><span>${esc(title)}</span><i class="fa-solid fa-chevron-down th-wb-group-caret"></i></div>`;
}

function renderWorldbookEntryEditor(worldbookName:string, entry:WorldbookEntry): string {
  const s=entry.strategy||{} as WorldbookEntry['strategy'];
  const p=entry.position||{} as WorldbookEntry['position'];
  const r=entry.recursion||{} as WorldbookEntry['recursion'];
  const ef=entry.effect||{} as WorldbookEntry['effect'];
  return `<div class="th-wb-editor" data-wb="${escAttr(worldbookName)}" data-uid="${entry.uid}">
    <div class="th-wb-editor-meta"><span><i class="fa-solid fa-book"></i> ${esc(worldbookName)}</span><span>order ${esc(entry.position?.order??0)}</span></div>

    <label class="th-wb-name-row">条目名称${renderInput('name',entry.name)}</label>

    ${renderGroupHeader('激活策略','fa-solid fa-key',false)}
    <div class="th-wb-group-body" data-wb-group="激活策略">
    <div class="th-wb-form-grid">
      <label>启用状态${renderBool('enabled',entry.enabled)}</label>
      <label>激活策略${renderSelect('strategy.type',s.type||'constant', [['constant','蓝灯 / 常量'],['selective','绿灯 / 关键词'],['vectorized','向量化']])}</label>
      <label>激活概率%${renderInput('probability',entry.probability??100,'number')}</label>
      <label>扫描深度${renderInput('strategy.scan_depth',s.scan_depth==='same_as_global'?'':s.scan_depth??'','number')}</label>
      <label>次要逻辑${renderSelect('strategy.keys_secondary.logic',s.keys_secondary?.logic||'and_any', [['and_any','任一满足'],['and_all','全部满足'],['not_all','不全满足'],['not_any','全部不满足']])}</label>
    </div>
    <div class="th-wb-form-wide">
      <label>主要关键词（逗号或换行分隔）${renderTextarea('strategy.keys',keysToText(s.keys||[]),3)}</label>
      <label>次要关键词（逗号或换行分隔）${renderTextarea('strategy.keys_secondary.keys',keysToText(s.keys_secondary?.keys||[]),3)}</label>
    </div>
    </div>

    ${renderGroupHeader('插入位置','fa-solid fa-arrows-to-dot',false)}
    <div class="th-wb-group-body" data-wb-group="插入位置">
    <div class="th-wb-form-grid">
      <label>插入位置${renderSelect('position.type',p.type||'after_character_definition', [['before_character_definition','角色定义前'],['after_character_definition','角色定义后'],['before_example_messages','示例消息前'],['after_example_messages','示例消息后'],['before_author_note','作者注释前'],['after_author_note','作者注释后'],['at_depth','指定深度'],['outlet','出口']])}</label>
      <label>插入身份${renderSelect('position.role',p.role||'system', [['system','system'],['assistant','assistant'],['user','user']])}</label>
      <label>插入深度${renderInput('position.depth',p.depth??4,'number')}</label>
      <label>排序 order${renderInput('position.order',p.order??100,'number')}</label>
    </div>
    </div>

    ${renderGroupHeader('递归','fa-solid fa-rotate',true)}
    <div class="th-wb-group-body" data-wb-group="递归">
    <div class="th-wb-form-grid">
      <label>递归延迟${renderInput('recursion.delay_until',r.delay_until??'','number')}</label>
      <label>禁止入递归${renderBool('recursion.prevent_incoming',!!r.prevent_incoming)}</label>
      <label>禁止出递归${renderBool('recursion.prevent_outgoing',!!r.prevent_outgoing)}</label>
    </div>
    </div>

    ${renderGroupHeader('效果','fa-solid fa-bolt',true)}
    <div class="th-wb-group-body" data-wb-group="效果">
    <div class="th-wb-form-grid">
      <label>黏性 sticky${renderInput('effect.sticky',ef.sticky??'','number')}</label>
      <label>冷却 cooldown${renderInput('effect.cooldown',ef.cooldown??'','number')}</label>
      <label>延迟 delay${renderInput('effect.delay',ef.delay??'','number')}</label>
    </div>
    </div>

    ${renderGroupHeader('内容与扩展','fa-solid fa-align-left',false)}
    <div class="th-wb-group-body" data-wb-group="内容与扩展">
    <div class="th-wb-form-wide">
      <label>条目内容${renderTextarea('content',entry.content||'',8)}</label>
      <label>额外数据 extra（JSON，可留空）${renderTextarea('extra',entry.extra?JSON.stringify(entry.extra,null,2):'',4)}<div class="th-wb-extra-tools"><button type="button" class="th-wb-extra-btn" data-wb-extra="format"><i class="fa-solid fa-wand-magic-sparkles"></i> 格式化</button><button type="button" class="th-wb-extra-btn" data-wb-extra="validate"><i class="fa-solid fa-circle-check"></i> 校验</button></div></label>
    </div>
    </div>

    <div class="th-wb-editor-actions"><button class="th-wb-save" id="th-wb-entry-save"><i class="fa-solid fa-floppy-disk"></i> 保存修改</button><button class="th-wb-cancel" id="th-wb-entry-cancel"><i class="fa-solid fa-xmark"></i> 取消</button></div>
  </div>`;
}

function getWbFieldValue(field:string): string {
  const el=qs<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>(`[data-wb-field="${field}"]`);
  if(!el) return '';
  // 滑动开关是 checkbox,读 checked 转 'true'/'false'(兼容 boolFromSelect); 跨 iframe 用 tagName 而非 instanceof
  if(el.tagName==='INPUT' && (el as HTMLInputElement).type==='checkbox') return (el as HTMLInputElement).checked?'true':'false';
  return el.value||'';
}
function bindWorldbookEntryEditor(worldbookName:string, uid:number) {
  qs('#th-wb-entry-cancel')?.addEventListener('click',closeModal2);

  // 分组折叠
  qsa('.th-wb-group-header').forEach(hd=>hd.addEventListener('click',function(this:HTMLElement){
    const collapsed=this.getAttribute('data-collapsed')==='true';
    this.setAttribute('data-collapsed',collapsed?'false':'true');
    const body=this.nextElementSibling as HTMLElement|null;
    if(body) body.style.display=collapsed?'':'none';
    const caret=this.querySelector('.th-wb-group-caret');
    if(caret) caret.setAttribute('style',collapsed?'':'transform:rotate(-90deg)');
  }));

  // extra JSON 格式化 / 校验
  qsa('[data-wb-extra]').forEach(btn=>btn.addEventListener('click',function(this:HTMLElement,e:Event){
    e.preventDefault();
    const op=this.getAttribute('data-wb-extra');
    const ta=qs<HTMLTextAreaElement>('[data-wb-field="extra"]');
    if(!ta) return;
    const raw=ta.value.trim();
    if(op==='format'){
      if(!raw){ toastr?.info?.('extra 为空，无需格式化'); return; }
      try{ ta.value=JSON.stringify(JSON.parse(raw),null,2); toastr?.success?.('JSON 已格式化'); }
      catch(err){ toastr?.error?.('JSON 格式错误，无法格式化：'+(err as Error).message); }
    } else if(op==='validate'){
      if(!raw){ toastr?.info?.('extra 为空（合法）'); return; }
      try{ JSON.parse(raw); toastr?.success?.('JSON 格式正确'); }
      catch(err){ toastr?.error?.('JSON 格式错误：'+(err as Error).message); }
    }
  }));

  qs('#th-wb-entry-save')?.addEventListener('click',async()=>{
    try{
      await updateInspectorEntry(worldbookName,uid,entry=>{
        const extraRaw=getWbFieldValue('extra').trim();
        let extra:any=undefined;
        if(extraRaw) extra=JSON.parse(extraRaw);
        const strategyType=getWbFieldValue('strategy.type') as WorldbookEntry['strategy']['type'];
        const keys=textToKeys(getWbFieldValue('strategy.keys'));
        const fallback=parseManagedEntryName(getWbFieldValue('name')).name||getWbFieldValue('name');
        return {
          ...entry,
          name:getWbFieldValue('name').trim()||entry.name,
          enabled:boolFromSelect(getWbFieldValue('enabled')),
          probability:clamp(numberFromInput(getWbFieldValue('probability'),entry.probability??100),0,100),
          content:getWbFieldValue('content'),
          extra,
          strategy:{
            ...entry.strategy,
            type:strategyType,
            keys:strategyType==='selective'&&!keys.length?[fallback]:keys,
            scan_depth:getWbFieldValue('strategy.scan_depth').trim()?numberFromInput(getWbFieldValue('strategy.scan_depth'),1):'same_as_global',
            keys_secondary:{
              logic:getWbFieldValue('strategy.keys_secondary.logic') as WorldbookEntry['strategy']['keys_secondary']['logic'],
              keys:textToKeys(getWbFieldValue('strategy.keys_secondary.keys')),
            },
          },
          position:{
            ...entry.position,
            type:getWbFieldValue('position.type') as WorldbookEntry['position']['type'],
            role:getWbFieldValue('position.role') as WorldbookEntry['position']['role'],
            depth:numberFromInput(getWbFieldValue('position.depth'),entry.position?.depth??4),
            order:numberFromInput(getWbFieldValue('position.order'),entry.position?.order??100),
          },
          recursion:{
            prevent_incoming:boolFromSelect(getWbFieldValue('recursion.prevent_incoming')),
            prevent_outgoing:boolFromSelect(getWbFieldValue('recursion.prevent_outgoing')),
            delay_until:nullableNumberFromInput(getWbFieldValue('recursion.delay_until')),
          },
          effect:{
            sticky:nullableNumberFromInput(getWbFieldValue('effect.sticky')),
            cooldown:nullableNumberFromInput(getWbFieldValue('effect.cooldown')),
            delay:nullableNumberFromInput(getWbFieldValue('effect.delay')),
          },
        };
      });
      await refreshManagedStatesAfterWorldbookEdit();
      toastr?.success?.('世界书条目已保存');
      // 先关闭编辑器弹栈（自动触发父级识别器 revive，携带最新 wbLastSearch 并恢复 wbLastScrollTop）
      closeModal2();
    }catch(e){ console.warn('[此间天地] 保存世界书条目失败',e); toastr?.error?.('保存失败：请检查 extra JSON 或字段内容'); }
  });
}

// 登记到设置中心导航
registerCenterPage('worldbook', () => { void openWorldbookInspectorModal(''); });

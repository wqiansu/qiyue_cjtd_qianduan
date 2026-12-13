// 初始卡片层 · 可视化编辑器（init-visual-editor）。
// 编辑「初始卡片层」内存 map（不碰世界书与实时卡片）：
//   ① 储藏间固定 4 类 desc 为结构化 JSON，可视化拆成独立字段输入框；
//   ② location/event/dlc 保留 desc 纯文本 + 关联字段；
//   ③ 支持复制、删除、新增，保存后整组写回初始层。
// 命令式 innerHTML + openModal2 + data 委托，不引 Vue。
// ================================================================
import type { ManagedKind } from '../lib/config';
import { qs, qsa, esc, escAttr, __doc } from '../lib/dom-utils';
import { openModal2, closeModal2 } from '../lib/status-bar-bridge';
import type { ManagedItemV2 } from '../lib/managed-store';

const STASH_KIND_ORDER: ManagedKind[] = ['stash-item', 'stash-skill', 'stash-status', 'stash-clothing', 'stash-uncategorized'];

type FieldSpec = {
  order: string[];
  num: Set<string>;
  enum_: Record<string, string[]>;
  long: Set<string>;
};
const STASH_FIELD_SPEC: Partial<Record<ManagedKind, FieldSpec>> = {
  'stash-item': { order: ['数量', '简介', '效果', '评价'], num: new Set(['数量']), enum_: {}, long: new Set(['简介', '效果', '评价']) },
  'stash-skill': { order: ['等级', '简介', '效果', '评价'], num: new Set(['等级']), enum_: {}, long: new Set(['简介', '效果', '评价']) },
  'stash-status': { order: ['效果', '来源', '持续时间'], num: new Set(), enum_: {}, long: new Set(['效果']) },
  'stash-clothing': {
    order: ['穿着部位', '穿着情况', '破损状态', '外观详情', '衣物状态', '评价'],
    num: new Set(),
    enum_: { '穿着情况': ['穿着', '脱下'], '破损状态': ['完好无缺', '轻微破损', '中度破损', '严重破坏'] },
    long: new Set(['外观详情', '衣物状态', '评价']),
  },
};

function isStructuredKind(kind: string): boolean {
  return kind === 'stash-item' || kind === 'stash-skill' || kind === 'stash-status' || kind === 'stash-clothing';
}

type VCard = {
  name: string;
  tags: string[];
  inject?: string;
  descFlat?: string;
  fields?: Record<string, string | number>;
  links?: { locations?: string[]; events?: string[]; dlcs?: string[] };
};

function toVCard(raw: any): VCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name ?? '').trim();
  if (!name) return null;
  const tags = Array.isArray(raw.tags) ? raw.tags.map((t: any) => String(t).trim()).filter(Boolean) : [];
  const inject = (typeof raw.inject === 'string' && raw.inject.trim()) ? raw.inject.trim() : undefined;
  const card: VCard = { name, tags, inject };
  const desc = String(raw.desc ?? '');
  if (desc.trim().startsWith('{')) {
    try {
      const obj = JSON.parse(desc);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        card.fields = {};
        for (const [k, v] of Object.entries(obj)) card.fields[k] = (typeof v === 'number') ? v : String(v ?? '');
        return card;
      }
    } catch { /* 非法 JSON：降级为纯文本 */ }
  }
  card.descFlat = desc;
  let links: VCard['links'];
  if (raw.links && typeof raw.links === 'object') {
    links = {};
    if (Array.isArray(raw.links.locations)) links.locations = raw.links.locations.map(String).filter(Boolean);
    if (Array.isArray(raw.links.events)) links.events = raw.links.events.map(String).filter(Boolean);
    if (Array.isArray(raw.links.dlcs)) links.dlcs = raw.links.dlcs.map(String).filter(Boolean);
    if (!links.locations && !links.events && !links.dlcs) links = undefined;
    card.links = links;
  }
  return card;
}

function renderCardHead(name: string): string {
  return `<div class="th-init-ved-card-head">
    <input class="th-edit-input th-init-ved-name" type="text" value="${escAttr(name)}" placeholder="卡片名（必填）" data-vf="name">
    <button class="th-icon-btn th-init-ved-copy" type="button" title="复制该卡片（插入同值副本）" data-ved-act="copy"><i class="fa-solid fa-copy"></i></button>
    <button class="th-icon-btn th-init-ved-del" type="button" title="删除该卡片" data-ved-act="del"><i class="fa-solid fa-trash"></i></button>
  </div>`;
}

function renderCardFooter(c: VCard): string {
  const tagsStr = (c.tags || []).join(', ');
  return `<div class="th-init-ved-row">
      <span class="th-init-ved-lbl"><i class="fa-solid fa-tags"></i> 标签</span>
      <input class="th-edit-input th-init-ved-tags" type="text" value="${escAttr(tagsStr)}" placeholder="逗号分隔，留空则无标签" data-vf="tags">
    </div>
    <div class="th-init-ved-row">
      <span class="th-init-ved-lbl"><i class="fa-solid fa-syringe"></i> 注入</span>
      <input class="th-edit-input th-init-ved-inject" type="text" value="${escAttr(c.inject || '')}" placeholder="可选注入模板（留空则用类别默认）" data-vf="inject">
    </div>`;
}

function renderStructField(f: string, val: string | number | undefined, spec: FieldSpec): string {
  const raw = val === undefined || val === null ? '' : String(val);
  if (spec.enum_[f]) {
    const opts = spec.enum_[f].map(o => `<option value="${escAttr(o)}" ${o === raw ? 'selected' : ''}>${esc(o)}</option>`).join('');
    return `<div class="th-init-ved-row"><span class="th-init-ved-lbl">${esc(f)}</span><select class="th-edit-select th-init-ved-field" data-vf-field="${escAttr(f)}">${opts}</select></div>`;
  }
  if (spec.long.has(f)) {
    return `<div class="th-init-ved-row"><span class="th-init-ved-lbl">${esc(f)}</span></div>
      <textarea class="th-edit-textarea th-init-ved-field" placeholder="${escAttr(f)}（可直接输入）" data-vf-field="${escAttr(f)}" rows="2">${esc(raw)}</textarea>`;
  }
  const t = spec.num.has(f) ? 'number' : 'text';
  return `<div class="th-init-ved-row"><span class="th-init-ved-lbl">${esc(f)}</span><input class="th-edit-input th-init-ved-field" type="${t}" value="${escAttr(raw)}" placeholder="${escAttr(f)}" data-vf-field="${escAttr(f)}"></div>`;
}

function renderLinksInputs(ll: { locations?: string[]; events?: string[]; dlcs?: string[] }): string {
  return `<div class="th-init-ved-links">
    <div class="th-init-ved-row"><span class="th-init-ved-lbl"><i class="fa-solid fa-map-pin"></i> 关联地点</span><input class="th-edit-input" type="text" value="${escAttr((ll.locations || []).join(', '))}" placeholder="逗号分隔的地点名（可空）" data-vf="links.locations"></div>
    <div class="th-init-ved-row"><span class="th-init-ved-lbl"><i class="fa-solid fa-flag"></i> 关联事件</span><input class="th-edit-input" type="text" value="${escAttr((ll.events || []).join(', '))}" placeholder="逗号分隔的事件名（可空）" data-vf="links.events"></div>
    <div class="th-init-ved-row"><span class="th-init-ved-lbl"><i class="fa-solid fa-folder-plus"></i> 关联DLC</span><input class="th-edit-input" type="text" value="${escAttr((ll.dlcs || []).join(', '))}" placeholder="逗号分隔的DLC名（可空）" data-vf="links.dlcs"></div>
  </div>`;
}

function renderVCard(c: VCard, grp: string): string {
  const common = `class="th-init-ved-card" data-ved-grp="${escAttr(grp)}"`;
  if (isStructuredKind(grp)) {
    const spec = STASH_FIELD_SPEC[grp as ManagedKind]!;
    const fieldsHtml = spec.order.map(f => renderStructField(f, c.fields?.[f], spec)).join('');
    return `<div ${common}>
      ${renderCardHead(c.name)}
      <div class="th-init-ved-fields" data-vf-group>${fieldsHtml}</div>
      ${renderCardFooter(c)}
    </div>`;
  }
  if (grp === 'stash-uncategorized' || (grp !== '__default__' && !STASH_KIND_ORDER.includes(grp as ManagedKind))) {
    return `<div ${common}>
      ${renderCardHead(c.name)}
      <div class="th-init-ved-row">
        <span class="th-init-ved-lbl"><i class="fa-solid fa-align-left"></i> 简介</span>
      </div>
      <textarea class="th-edit-textarea th-init-ved-desc-flat" placeholder="简介（普通文本，可直接输入）" data-vf="desc-flat" rows="2">${esc(c.descFlat ?? '')}</textarea>
      ${renderCardFooter(c)}
    </div>`;
  }
  const ll = c.links || {};
  return `<div ${common}>
    ${renderCardHead(c.name)}
    <div class="th-init-ved-row">
      <span class="th-init-ved-lbl"><i class="fa-solid fa-align-left"></i> 简介</span>
    </div>
    <textarea class="th-edit-textarea th-init-ved-desc-flat" placeholder="简介（必填，普通文本）" data-vf="desc-flat" rows="2">${esc(c.descFlat ?? '')}</textarea>
    ${renderCardFooter(c)}
    ${renderLinksInputs(ll)}
  </div>`;
}

function bindCardActs(cardEl: HTMLElement): void {
  const del = cardEl.querySelector('.th-init-ved-del');
  const copy = cardEl.querySelector('.th-init-ved-copy');
  del?.addEventListener('click', () => cardEl.remove());
  copy?.addEventListener('click', () => {
    const clone = cardEl.cloneNode(true) as HTMLElement;
    // cloneNode(true) 不会复制 textarea/select/input 的实时编辑值，须显式同步并为副本名称追加后缀防覆盖原卡
    const origCtrls = cardEl.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
    const cloneCtrls = clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
    origCtrls.forEach((src, i) => {
      const dst = cloneCtrls[i];
      if (!dst) return;
      if (dst.getAttribute('data-vf') === 'name' && src.value.trim()) dst.value = `${src.value.trim()} (副本)`;
      else dst.value = src.value;
    });
    cardEl.parentNode?.insertBefore(clone, cardEl.nextSibling);
    bindCardActs(clone);
  });
}

function emptyCardFor(grp: string): VCard {
  if (isStructuredKind(grp)) {
    const spec = STASH_FIELD_SPEC[grp as ManagedKind]!;
    const fields: Record<string, string | number> = {};
    for (const f of spec.order) fields[f] = spec.num.has(f) ? 0 : '';
    return { name: '', tags: [], inject: undefined, fields };
  }
  const c: VCard = { name: '', tags: [], inject: undefined, descFlat: '' };
  if (grp === '__default__') c.links = undefined;
  return c;
}

function parseCsv(str: string): string[] {
  return str.split(/[,，]/).map(s => s.trim()).filter(Boolean);
}

type InitVKind = 'location' | 'event' | 'dlc' | 'stash-item' | 'stash-skill' | 'stash-status' | 'stash-clothing';
const INITV_LABEL: Record<InitVKind, string> = {
  location: '地点', event: '事件', dlc: 'DLC',
  'stash-item': '物品', 'stash-skill': '技能', 'stash-status': '状态', 'stash-clothing': '衣物',
};

function initMapToVCards(map: Record<string, ManagedItemV2>): VCard[] {
  return Object.entries(map).map(([name, it]) => {
    const raw = { name, desc: it.desc, tags: it.tags, inject: it.inject, links: it.links };
    return toVCard(raw);
  }).filter(Boolean) as VCard[];
}

function vCardToInit(c: VCard, prev?: ManagedItemV2): ManagedItemV2 {
  const desc = (c.fields && Object.keys(c.fields).length) ? JSON.stringify(c.fields) : (c.descFlat ?? '');
  const out: ManagedItemV2 = { ...(prev || { desc: '', tags: [] }), desc, tags: c.tags ?? [] };
  if (c.inject) out.inject = c.inject; else delete out.inject;
  if (c.links && (c.links.locations?.length || c.links.events?.length || c.links.dlcs?.length)) out.links = c.links;
  else delete out.links;
  return out;
}

function renderInitVCard(c: VCard, kind: InitVKind): string {
  return renderVCard(c, isStructuredKind(kind) ? kind : '__default__');
}

export function openInitLayerVisualEditor(
  kind: InitVKind,
  getMap: () => Record<string, ManagedItemV2>,
  saveMap: (map: Record<string, ManagedItemV2>) => void,
  onClose?: () => void,
): void {
  const prevMap = getMap();
  const cards = initMapToVCards(prevMap);
  const grp = isStructuredKind(kind) ? kind : '__default__';
  const cardsHtml = cards.map(c => renderInitVCard(c, kind)).join('');
  const title = `<i class="fa-solid fa-pen-ruler"></i> 可视化编辑初始卡片 · ${INITV_LABEL[kind]}`;
  const body = `<div class="th-init-ved">
    <div class="th-init-ved-tip">编辑「初始卡片层（基线）」——不影响实时卡片与世界书。增删改/复制后点「保存」整组覆盖写回初始层。</div>
    <div class="th-init-ved-grps">
      <div class="th-init-ved-grp" data-ved-grp="${escAttr(grp)}">
        <div class="th-init-ved-cards">${cardsHtml}</div>
        <button class="th-btn-sm th-init-ved-add" data-ved-grp="${escAttr(grp)}" type="button"><i class="fa-solid fa-plus"></i> 新增卡片</button>
      </div>
    </div>
    <div class="th-init-ved-footer">
      <button class="th-btn" id="th-ived-cancel" type="button"><i class="fa-solid fa-xmark"></i> 取消</button>
      <button class="th-btn th-btn-primary" id="th-ived-save" type="button"><i class="fa-solid fa-floppy-disk"></i> 保存到初始层</button>
    </div>
  </div>`;
  openModal2(title, body, { maxWidth: 'min(920px,94vw)' });
  setTimeout(() => {
    qsa('.th-init-ved-card').forEach(cardEl => bindCardActs(cardEl as HTMLElement));
    qsa('.th-init-ved-add[data-ved-grp]').forEach(btn => {
      btn.addEventListener('click', () => {
        const g = btn.getAttribute('data-ved-grp') || '__default__';
        const cardsWrap = btn.closest('.th-init-ved-grp')?.querySelector('.th-init-ved-cards');
        if (!cardsWrap) return;
        const div = __doc.createElement('div');
        div.innerHTML = renderInitVCard(emptyCardFor(g), kind);
        const cardEl = div.firstElementChild as HTMLElement;
        if (cardEl) { cardsWrap.appendChild(cardEl); bindCardActs(cardEl); }
      });
    });
    qs('#th-ived-cancel')?.addEventListener('click', () => { closeModal2(); onClose?.(); });
    qs('#th-ived-save')?.addEventListener('click', () => {
      const grpEl = qs(`.th-init-ved-grp[data-ved-grp="${grp}"]`);
      if (!grpEl) { closeModal2(); return; }
      const next: Record<string, ManagedItemV2> = {};
      let blank = false; let dupName = ''; let order = 0;
      (grpEl.querySelectorAll('.th-init-ved-card') as NodeListOf<HTMLElement>).forEach(el => {
        if (dupName) return;
        const name = (el.querySelector<HTMLInputElement>('.th-init-ved-name')?.value || '').trim();
        if (!name) { blank = true; return; }
        if (Object.prototype.hasOwnProperty.call(next, name)) { dupName = name; return; }
        const tags = parseCsv(el.querySelector<HTMLInputElement>('.th-init-ved-tags')?.value || '');
        const inject = (el.querySelector<HTMLInputElement>('.th-init-ved-inject')?.value || '').trim() || undefined;
        const card: VCard = { name, tags, inject };
        if (isStructuredKind(kind)) {
          const spec = STASH_FIELD_SPEC[kind as ManagedKind]!;
          const fields: Record<string, string | number> = {};
          el.querySelectorAll('[data-vf-field]').forEach(inp => {
            const f = inp.getAttribute('data-vf-field') || '';
            const v = (inp as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value;
            fields[f] = spec.num.has(f) ? (Number(v) || 0) : v;
          });
          card.fields = fields;
        } else {
          card.descFlat = (el.querySelector<HTMLTextAreaElement>('[data-vf="desc-flat"]')?.value || '').trim();
          const ll = el.querySelector('.th-init-ved-links');
          if (ll) {
            const locations = parseCsv(ll.querySelector<HTMLInputElement>('[data-vf="links.locations"]')?.value || '');
            const events = parseCsv(ll.querySelector<HTMLInputElement>('[data-vf="links.events"]')?.value || '');
            const dlcs = parseCsv(ll.querySelector<HTMLInputElement>('[data-vf="links.dlcs"]')?.value || '');
            if (locations.length || events.length || dlcs.length) card.links = { locations, events, dlcs };
          }
        }
        next[name] = vCardToInit(card, prevMap[name]);
        next[name].order = order++;
      });
      if (dupName) { toastr?.warning?.(`存在重名卡片「${dupName}」，请先改名后再保存`); return; }
      if (blank) { toastr?.warning?.('存在空名称卡片，已忽略未命名项'); }
      saveMap(next);
      toastr?.success?.(`已保存 ${Object.keys(next).length} 张初始卡片`);
      closeModal2();
      onClose?.();
    });
  }, 50);
}

// ============================================================================
// map-books-settings-ui.ts — 云海舆图设置抽屉与已开世界书总览模板（从 map-modal.ts 独立拆出）
// ============================================================================
import { esc, escAttr, safeImgUrl } from '../../lib/dom-utils';
import { getMapCfg, getMapArt, type MapCfg } from '../../lib/world/map-store';
import type { MapNode } from '../../lib/world/map-geo';

export type MapLocEntry = { book: string; uid: number; name: string; enabled: boolean };

export function renderMapSettingsHtml(allNodes: MapNode[]): string {
  const cfg = getMapCfg();
  const art = getMapArt();
  const on = (v: boolean) => (v ? 'checked' : '');
  const tierOpt = (v: MapCfg['perfTier'], label: string) =>
    `<option value="${v}"${String(cfg.perfTier) === String(v) ? ' selected' : ''}>${label}</option>`;
  const artCell = (p: MapNode): string => {
    const u = safeImgUrl(art[p.full] || '');
    const thumb = u
      ? `<img class="thm-set-thumb" src="${escAttr(u)}" alt="" data-thm-thumb="1">`
      : `<span class="thm-set-thumb thm-set-none">未上色</span>`;
    const del = u ? `<button class="thm-set-btn danger" data-art="del" title="清空这张">清空</button>` : '';
    return `<div class="thm-set-art" data-art-key="${esc(p.full)}">
      ${thumb}<span class="thm-set-art-name" title="${esc(p.full)}">${esc(p.short)}</span>
      <button class="thm-set-btn" data-art="url" title="贴图片 URL">贴图</button>
      <button class="thm-set-btn" data-art="gen" title="AI 生成立绘">生成</button>${del}</div>`;
  };
  const painted = allNodes.filter(p => !!art[p.full]);
  const blank = allNodes.filter(p => !art[p.full]);
  const artRows = painted.length
    ? painted.map(artCell).join('')
    : `<div class="thm-set-note">还没有地点上过色。展开下面「未上色」，贴一张图或让 AI 画一张。</div>`;
  return `<div class="thm-set-head"><b>地图设置</b><button class="thm-set-btn" data-cfg-act="close" title="关闭">✕</button></div>
  <div class="thm-set-body">
    <div class="thm-set-sec">
      <div class="thm-set-label">世界</div>
      <div class="thm-set-row"><span>位置同步</span><em>移动即自动写「当前所处区域/具体位置/主角.位置」</em></div>
      <label class="thm-set-row"><input type="checkbox" data-cfg="confirmGo" ${on(cfg.confirmGo)}><span>前往细分</span><em>点前往弹「只改变量/兼顾/只注入」,关则默认兼顾</em></label>
    </div>
    <div class="thm-set-sec">
      <div class="thm-set-label">氛围</div>
      <label class="thm-set-row"><input type="checkbox" data-cfg="phaseSkin" ${on(cfg.phaseSkin)}><span>时辰皮肤</span><em>昼夜四相接色,关则定格白昼</em></label>
      <label class="thm-set-row"><input type="checkbox" data-cfg="breath" ${on(cfg.breath)}><span>呼吸</span><em>节点与云海的轻浮动画</em></label>
      <label class="thm-set-row"><input type="checkbox" data-cfg="weather" ${on(cfg.weather)}><span>天气层</span><em>按季节落雨雪薄纱</em></label>
      <label class="thm-set-row"><input type="checkbox" data-cfg="festival" ${on(cfg.festival)}><span>节庆挂彩</span><em>当日有节时相关地点挂灯笼</em></label>
    </div>
    <div class="thm-set-sec">
      <div class="thm-set-label">画质</div>
      <label class="thm-set-row"><span>地图档位</span><select data-cfg="perfTier">${tierOpt('auto', '自动')}${tierOpt(2, '高画质')}${tierOpt(1, '节能')}</select><em>手动选档锁定,节能关云海等重特效</em></label>
    </div>
    <div class="thm-set-sec">
      <div class="thm-set-label">布局</div>
      <div class="thm-set-actbar">
        <button class="thm-set-btn" data-cfg-act="edit">进入编辑模式</button>
        <button class="thm-set-btn" data-cfg-act="reset">重置坐标回种子</button>
      </div>
    </div>
    <div class="thm-set-sec">
      <div class="thm-set-label">立绘管理 · ${painted.length}/${allNodes.length}</div>
      <div class="thm-set-artlist">${artRows}</div>
      ${blank.length ? `<details class="thm-set-fold">
        <summary>未上色的 ${blank.length} 处</summary>
        <div class="thm-set-artlist">${blank.map(artCell).join('')}</div>
      </details>` : ''}
    </div>
    <div class="thm-set-sec">
      <div class="thm-set-label">清空地图数据</div>
      <div class="thm-set-actbar thm-set-actbar-col">
        <button class="thm-set-btn danger" data-cfg-act="wipe-layout" title="保存的拖拽坐标">清空布局(坐标)</button>
        <button class="thm-set-btn danger" data-cfg-act="wipe-log">清空日志</button>
        <button class="thm-set-btn danger" data-cfg-act="wipe-art">清空立绘</button>
      </div>
    </div>
  </div>`;
}

export function renderMapBooksHtml(rows: MapLocEntry[], idx: Record<string, MapNode>, searchIconSvg: string): string {
  const list = rows.map(r => {
    const p = idx[r.name];
    const fly = p ? `<button class="thm-set-btn" data-bk="fly" title="在地图上定位">定位</button>` : '';
    return `<div class="thm-books-row" data-bk-book="${esc(r.book)}" data-bk-uid="${r.uid}" data-bk-name="${esc(r.name)}">
      <span class="thm-bm" data-st="on" aria-hidden="true"></span>
      <span class="thm-books-name" title="${esc(r.name)}">${esc(r.name)}</span>
      ${fly}<button class="thm-set-btn danger" data-bk="off" title="关闭这条世界书">关闭</button>
    </div>`;
  }).join('');
  const body = rows.length
    ? `<div class="thm-books-list">${list}</div>
       <div class="thm-books-empty" hidden>没有匹配的地点</div>`
    : `<div class="thm-books-empty">还没有开着的地点世界书。<br>在地点卡右上角点「世界书」即可开启。</div>`;
  return `<div class="thm-set-head"><b>已开世界书${rows.length ? `<span class="thm-books-count">${rows.length}</span>` : ''}</b>
    <span class="thm-books-headbtns">
      ${rows.length ? `<button class="thm-set-btn danger" data-bk="offall" title="关闭全部地点世界书">全部关闭</button>` : ''}
      <button class="thm-set-btn" data-bk="close" title="关闭">✕</button>
    </span></div>
  <div class="thm-set-body">
    ${rows.length ? `<label class="mk-bksearch">${searchIconSvg}<input data-bk-q type="search" placeholder="搜地点名…" autocomplete="off"></label>` : ''}
    ${body}
  </div>`;
}

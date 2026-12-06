import iframe_srcdoc from './iframe_srcdoc.html';

export async function loadReadme(url: string): Promise<boolean> {
  const readme = await fetch(url);
  if (!readme.ok) {
    return false;
  }
  const readme_text = await readme.text();
  replaceScriptInfo(readme_text);
  return true;
}

export function teleportStyle(
  append_to: JQuery.Selector | JQuery.htmlString | JQuery.TypeOrArray<Element | DocumentFragment> | JQuery = 'head',
): { destroy: () => void } {
  const scriptId = getScriptId();
  const target = $(append_to as any)[0] as Element | undefined;
  const srcStyles = Array.from(document.querySelectorAll('head > style'));
  if (!target || !srcStyles.length) {
    return { destroy: () => {} };
  }
  const doc = target.ownerDocument || document;
  const merged = doc.createElement('style');
  merged.setAttribute('script_id', scriptId);
  merged.textContent = srcStyles.map(s => s.textContent || '').join('\n');
  target.appendChild(merged);
  // 宿主已接管样式，清理隐藏 iframe 内重复节点以降低双份 CSSOM 解析内存
  if (doc !== document) {
    for (const s of srcStyles) { try { s.remove(); } catch { /* ignore */ } }
  }

  return {
    destroy: () => { try { merged.remove(); } catch { /* ignore */ } },
  };
}

export function createScriptIdIframe(): JQuery<HTMLIFrameElement> {
  return $(`<iframe>`).attr({
    script_id: getScriptId(),
    frameborder: 0,
    srcdoc: iframe_srcdoc,
  }) as JQuery<HTMLIFrameElement>;
}

export function createScriptIdDiv(): JQuery<HTMLDivElement> {
  return $('<div>').attr('script_id', getScriptId()) as JQuery<HTMLDivElement>;
}

export function reloadOnChatChange(): EventOnReturn {
  let chat_id = SillyTavern.getCurrentChatId();
  return eventOn(tavern_events.CHAT_CHANGED, new_chat_id => {
    if (chat_id !== new_chat_id) {
      chat_id = new_chat_id;
      window.location.reload();
    }
  });
}

const LINK_PREVIEW_HOSTS_STORAGE_KEY = "HTML-JavaScript-LinkLists.linkPreviewHosts";

const linkPreview = (() => {
  const windows = [];
  let selected = null;
  let stage;
  let tray;
  let gesture = null;

  const icons = {
    new: '<rect x="2" y="3" width="16" height="13" rx="2"/><path d="M2 7h16M10 9v5m-2.5-2.5h5"/>',
    replace: '<path d="M7 7V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-1M2 10h12m-3-3 3 3-3 3"/>'
  };

  function previewUrl(value){
    try {
      const url = new URL(value);
      if((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password){
        return url;
      }
    } catch {}
    return null;
  }

  function hostnameFromInput(value){
    const input = value.trim();
    if(!input || input.startsWith("/")) return null;
    const url = previewUrl(input.includes("://") ? input : "https://" + input);
    const hostname = url && normalizedHostname(url);
    return hostname && !/[*%]/.test(hostname) && hostname.split(".").every(Boolean) ? hostname : null;
  }

  function normalizedHostname(url){
    return url.hostname.replace(/\.$/, "");
  }

  function isValidAllowedHosts(value){
    return Array.isArray(value) && value.every(host =>
      typeof host === "string" && host === hostnameFromInput(host)
    );
  }

  function getAllowedHosts(){
    try {
      const hosts = JSON.parse(localStorage.getItem(LINK_PREVIEW_HOSTS_STORAGE_KEY));
      return isValidAllowedHosts(hosts) ? hosts : [];
    } catch {
      return [];
    }
  }

  function saveAllowedHosts(text){
    const hosts = new Set();
    for(const line of text.split(/\r?\n/)){
      if(!line.trim()) continue;
      const host = hostnameFromInput(line);
      if(!host) throw new Error("ドメイン名または Web ページのURLを1行ずつ入力してください。");
      hosts.add(host);
    }
    const saved = [...hosts];
    localStorage.setItem(LINK_PREVIEW_HOSTS_STORAGE_KEY, JSON.stringify(saved));
    return saved;
  }

  function renderButtons(url, name, allowedHosts){
    const target = previewUrl(url);
    if(!target || !allowedHosts.has(normalizedHostname(target))) return "";
    const attributes = ' data-preview-url="' + escapeHtml(url) + '" data-preview-name="' + escapeHtml(name) + '"';
    return '<span class="link_preview_actions">'
      + renderButton("new", "新しい小窓で開く", attributes)
      + renderButton("replace", "選択中の小窓で開く", attributes)
      + '</span>';
  }

  function renderButton(action, label, attributes){
    return '<button type="button" data-preview-action="' + action + '" aria-label="' + label + '" title="' + label + '"' + attributes + '>'
      + '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'
      + icons[action] + '</svg></button>';
  }

  function select(preview){
    selected = preview;
    if(preview){
      windows.splice(windows.indexOf(preview), 1);
      windows.push(preview);
    }
    for(const [index, item] of windows.entries()){
      const active = item === selected;
      item.panel.classList.toggle("selected", active);
      item.title.setAttribute("aria-pressed", String(active));
      item.panel.style.zIndex = index + 1;
    }
    document.body.classList.toggle("has_selected_preview", selected !== null);
  }

  function clamp(value, min, max){
    return Math.min(Math.max(value, min), max);
  }

  function setBounds(preview, {x, y, width, height}){
    const maxWidth = stage.clientWidth;
    const maxHeight = stage.clientHeight;
    width = clamp(width, Math.min(280, maxWidth), maxWidth);
    height = clamp(height, Math.min(160, maxHeight), maxHeight);
    x = clamp(x, 0, maxWidth - width);
    y = clamp(y, 0, maxHeight - height);
    preview.bounds = {x, y, width, height};
    Object.assign(preview.panel.style, {left:x + "px", top:y + "px", width:width + "px", height:height + "px"});
  }

  function installDrag(preview, handle, horizontal, vertical){
    handle.addEventListener("pointerdown", event => {
      if(gesture || !event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      select(preview);
      gesture = {id:event.pointerId, x:event.clientX, y:event.clientY, bounds:preview.bounds, preview, horizontal, vertical};
      stage.classList.add("dragging");
      handle.setPointerCapture(event.pointerId);
    });
  }

  function moveDrag(event){
    if(gesture?.id !== event.pointerId) return;
    const {preview, horizontal, vertical, bounds:{x, y, width, height}} = gesture;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if(horizontal === 0 && vertical === 0){
      setBounds(preview, {x:x + dx, y:y + dy, width, height});
      return;
    }
    const minWidth = Math.min(280, stage.clientWidth);
    const minHeight = Math.min(160, stage.clientHeight);
    const left = horizontal < 0 ? clamp(x + dx, 0, x + width - minWidth) : x;
    const right = horizontal > 0 ? clamp(x + width + dx, x + minWidth, stage.clientWidth) : x + width;
    const top = vertical < 0 ? clamp(y + dy, 0, y + height - minHeight) : y;
    const bottom = vertical > 0 ? clamp(y + height + dy, y + minHeight, stage.clientHeight) : y + height;
    setBounds(preview, {x:left, y:top, width:right - left, height:bottom - top});
  }

  function endDrag(event){
    if(!gesture || (event.type !== "blur" && gesture.id !== event.pointerId)) return;
    gesture = null;
    stage.classList.remove("dragging");
  }

  function loadLink(preview, url, name){
    preview.title.textContent = name;
    preview.title.title = name;
    preview.frame.title = name;
    preview.restore.textContent = name;
    preview.restore.title = name;
    preview.external.href = url;
    preview.frame.src = url;
  }

  function createWindow(url, name, launcher){
    const panel = document.createElement("section");
    panel.className = "link_preview_window";
    panel.innerHTML = '<header class="link_preview_bar">'
      + '<button type="button" class="link_preview_title" aria-pressed="false"></button>'
      + '<span class="link_preview_selected" aria-hidden="true">選択中</span>'
      + '<a target="_blank" rel="noopener noreferrer" aria-label="登録したURLを別タブで開く" title="登録したURLを別タブで開く">↗</a>'
      + '<button type="button" class="link_preview_minimize" aria-label="最小化" title="最小化">−</button>'
      + '<button type="button" class="link_preview_close" aria-label="閉じる" title="閉じる">×</button>'
      + '</header><iframe sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"></iframe>';
    const restore = document.createElement("button");
    restore.type = "button";
    restore.hidden = true;
    const preview = {
      panel, restore, title:panel.querySelector(".link_preview_title"),
      external:panel.querySelector("a"), frame:panel.querySelector("iframe")
    };
    stage.append(panel);
    tray.append(restore);
    const offset = windows.length % 6 * 24;
    setBounds(preview, {
      x:Math.max(12, (stage.clientWidth - 700) / 2) + offset,
      y:44 + offset,
      width:Math.min(700, stage.clientWidth - 24),
      height:Math.min(500, stage.clientHeight - 60)
    });
    windows.push(preview);
    loadLink(preview, url, name);
    select(preview);
    preview.title.focus();
    function focusNext(){
      select(windows.findLast(item => !item.panel.hidden) ?? null);
      (selected?.title ?? launcher).focus();
    }
    panel.addEventListener("pointerdown", () => {
      if(selected !== preview) select(preview);
    });
    preview.title.addEventListener("click", () => select(preview));
    panel.querySelector(".link_preview_minimize").addEventListener("click", () => {
      panel.hidden = true;
      restore.hidden = false;
      tray.hidden = false;
      select(windows.findLast(item => !item.panel.hidden) ?? null);
      restore.focus();
    });
    restore.addEventListener("click", () => {
      restore.hidden = true;
      tray.hidden = !windows.some(item => !item.restore.hidden);
      panel.hidden = false;
      setBounds(preview, preview.bounds);
      select(preview);
      preview.title.focus();
    });
    panel.querySelector(".link_preview_close").addEventListener("click", () => {
      windows.splice(windows.indexOf(preview), 1);
      panel.remove();
      restore.remove();
      focusNext();
    });
    installDrag(preview, preview.title, 0, 0);
    for(const [corner, horizontal, vertical] of [["nw", -1, -1], ["ne", 1, -1], ["sw", -1, 1], ["se", 1, 1]]){
      const handle = document.createElement("span");
      handle.className = "link_preview_resize " + corner;
      handle.setAttribute("aria-hidden", "true");
      panel.append(handle);
      installDrag(preview, handle, horizontal, vertical);
    }
  }

  function init(){
    stage = document.getElementById("link_preview_stage");
    tray = document.getElementById("link_preview_tray");
    window.addEventListener("pointermove", moveDrag);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("blur", endDrag);
    document.getElementById("areaD").addEventListener("click", event => {
      const button = event.target.closest("button[data-preview-action]");
      if(!button) return;
      const url = previewUrl(button.dataset.previewUrl);
      if(!url || !getAllowedHosts().includes(normalizedHostname(url))) return;
      const name = button.dataset.previewName || url.href;
      if(button.dataset.previewAction === "replace"){
        if(selected) loadLink(selected, url.href, name);
      }else{
        createWindow(url.href, name, button);
      }
    });
    window.addEventListener("resize", () => {
      for(const preview of windows){
        if(!preview.panel.hidden) setBounds(preview, preview.bounds);
      }
    });
  }

  return {init, renderButtons, getAllowedHosts, saveAllowedHosts, isValidAllowedHosts};
})();

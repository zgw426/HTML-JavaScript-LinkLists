const LINK_BACKGROUNDS_STORAGE_KEY = "HTML-JavaScript-LinkLists.registeredBackgrounds";
const addedJapaneseBackgrounds = new Map([
  ["yagasuri.svg", "矢絣"],
  ["kikko.svg", "亀甲"],
  ["ajiro.svg", "網代"]
]);
const defaultLinkBackgrounds = new Map([
  ["blue-gray-diagonal.svg", "青灰色の斜線"],
  ["sage-gray-diagonal.svg", "緑灰色の斜線"],
  ["blue-lavender-diagonal.svg", "水色と薄紫の斜線"],
  ["paper-dashes.svg", "生成りの短い横線"],
  ["mist-dots.svg", "淡い水色のドット"],
  ["seigaiha.svg", "青海波"],
  ["shippo.svg", "七宝"],
  ["asanoha.svg", "麻の葉"],
  ["ichimatsu.svg", "市松"],
  ...addedJapaneseBackgrounds
]);

function isLinkBackgroundName(name){
  return typeof name === "string" && name === name.trim() && /.+\.svg$/i.test(name)
    && !/[<>:"/\\|?*\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(name);
}

function isLinkBackgroundTitle(title){
  return typeof title === "string" && title.trim() !== "" && !/[\u0000-\u001f\u007f]/.test(title);
}

function validLinkBackgroundEntries(data){
  return Array.isArray(data) && (data.every(isLinkBackgroundName)
    || data.every(entry => entry && isLinkBackgroundName(entry.name) && isLinkBackgroundTitle(entry.title)));
}

function validLinkBackgroundCatalog(data){
  return validLinkBackgroundEntries(data) || (data?.version === 1 && validLinkBackgroundEntries(data.registered));
}

function defaultLinkBackgroundTitle(name){
  return defaultLinkBackgrounds.get(name) ?? name.slice(0, -4);
}

function linkBackgroundCatalogFromEntries(entries){
  return new Map(entries.map(entry => typeof entry === "string"
    ? [entry, defaultLinkBackgroundTitle(entry)]
    : [entry.name, entry.title.trim()]));
}

function linkBackgroundCatalogEntries(catalog){
  return [...catalog].map(([name, title]) => ({name, title}));
}

function serializeLinkBackgroundCatalog(catalog){
  return JSON.stringify({version:1, registered:linkBackgroundCatalogEntries(catalog)});
}

function readLinkBackgroundCatalog(raw = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY)){
  try {
    const data = JSON.parse(raw ?? "null");
    if(validLinkBackgroundEntries(data)){
      // Existing lists gain the new patterns while keeping their edited titles.
      const catalog = linkBackgroundCatalogFromEntries(data);
      for(const [name, title] of addedJapaneseBackgrounds){
        if(!catalog.has(name)) catalog.set(name, title);
      }
      return catalog;
    }
    if(validLinkBackgroundCatalog(data)) return linkBackgroundCatalogFromEntries(data.registered);
  } catch {
    // Use the supplied backgrounds if the saved catalog cannot be read.
  }
  return new Map(defaultLinkBackgrounds);
}

function mergeLinkBackgroundNames(raw, collections){
  const registered = readLinkBackgroundCatalog(raw ?? null);
  const originalCount = registered.size;
  for(const {info} of collections){
    const name = info.background;
    if(isLinkBackgroundName(name) && !registered.has(name)) registered.set(name, defaultLinkBackgroundTitle(name));
  }
  return registered.size === originalCount ? raw : serializeLinkBackgroundCatalog(registered);
}

function linkBackgroundLabel(name, catalog = readLinkBackgroundCatalog()){
  return name ? catalog.get(name) ?? defaultLinkBackgroundTitle(name) : "背景なし";
}

function linkBackgroundPath(name){
  return "background/" + encodeURIComponent(name).replace(/['()]/g, char => "%" + char.charCodeAt(0).toString(16));
}

function countLinkBackgrounds(names, {includeNone = false} = {}){
  const counts = new Map();
  for(const name of names){
    if(isLinkBackgroundName(name) || (includeNone && name === "")) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

function renderLinkBackgroundChoices(current, {focusCurrent = false, usage} = {}){
  const catalog = readLinkBackgroundCatalog();
  const choices = new Set(["", ...catalog.keys()]);
  if(isLinkBackgroundName(current)) choices.add(current);
  return [...choices].map(name => `
    <button type="button" data-background-choice="${escapeHtml(name)}" aria-pressed="${name === current}" ${focusCurrent && name === current ? "autofocus" : ""}>
      ${name ? `<img src="${linkBackgroundSource(name)}" alt="">` : '<span class="link_background_blank" aria-hidden="true"></span>'}
      <span>${escapeHtml(linkBackgroundLabel(name, catalog))}</span>
      ${usage ? `<small>使用中のリンク集 ${usage.get(name) ?? 0} 件</small>` : ""}
    </button>`).join("");
}

function initLinkBackgroundCatalog(panel){
  const format = "HTML-JavaScript-LinkLists.backgrounds";
  const query = panel.querySelector("[data-background-query]");
  const form = panel.querySelector("[data-background-register]");
  const filename = form.elements.backgroundFilename;
  const initialTitle = form.elements.backgroundTitle;
  const list = panel.querySelector("[data-background-catalog]");
  const message = panel.querySelector("[data-background-catalog-message]");
  const importButton = panel.querySelector("[data-background-import]");
  const fileInput = panel.querySelector("[data-background-import-file]");
  const searchName = name => name.normalize("NFKC").toLowerCase();

  function usageCounts(){
    return countLinkBackgrounds(linkListKeys.map(key => getLinkDataFromStorage(key)?.info.background));
  }

  function saveCatalog(before, catalog, status){
    const after = serializeLinkBackgroundCatalog(catalog);
    saveLinkEditorChanges([{key:LINK_BACKGROUNDS_STORAGE_KEY, before, after}]);
    render();
    message.textContent = status;
  }

  function remove(name){
    if(!confirm("「" + name + "」の登録を削除しますか？")) return;
    try {
      if(usageCounts().has(name)) throw new Error("使用中の背景です。リンク集の背景を変更してから削除してください。");
      const before = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY);
      const catalog = readLinkBackgroundCatalog(before);
      if(!catalog.delete(name)) throw new Error("この背景画像は登録されていません。");
      saveCatalog(before, catalog, name + " の登録を削除しました。");
      query.focus();
    } catch(error) {
      message.textContent = error.message;
    }
  }

  function renderTitleEditor(name, currentTitle){
    const editForm = document.createElement("form");
    editForm.className = "background_title_editor";
    editForm.innerHTML = '<input type="text" required><button type="submit" disabled>保存</button>';
    const input = editForm.querySelector("input");
    const save = editForm.querySelector("button");
    input.setAttribute("aria-label", name + " のタイトル");
    input.value = currentTitle;
    input.addEventListener("input", () => {
      const title = input.value.trim();
      save.disabled = !isLinkBackgroundTitle(title) || title === currentTitle;
    });
    editForm.addEventListener("submit", event => {
      event.preventDefault();
      if(save.disabled) return;
      try {
        const title = input.value.trim();
        if(!isLinkBackgroundTitle(title)) throw new Error("タイトルを入力してください。");
        const before = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY);
        const catalog = readLinkBackgroundCatalog(before);
        if(catalog.get(name) !== currentTitle) throw new Error("登録内容が変更されました。背景画像タブを開き直してください。");
        catalog.set(name, title);
        saveCatalog(before, catalog, name + " のタイトルを保存しました。");
        query.focus();
      } catch(error) {
        message.textContent = error.message;
      }
    });
    return editForm;
  }

  function render(){
    const counts = usageCounts();
    const catalog = readLinkBackgroundCatalog();
    const term = searchName(query.value.trim());
    const matches = [...catalog].filter(([name, title]) => searchName(name).includes(term) || searchName(title).includes(term));
    list.replaceChildren();
    for(const [name, label] of matches){
      const card = document.createElement("li");
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.src = linkBackgroundSource(name);
      image.addEventListener("error", () => {
        const missing = document.createElement("small");
        missing.textContent = "画像ファイルが見つかりません";
        image.replaceWith(missing);
      }, {once:true});
      const fileLabel = document.createElement("span");
      fileLabel.textContent = name;
      const count = counts.get(name) ?? 0;
      const usage = document.createElement("small");
      usage.textContent = "使用中のリンク集 " + count + " 件";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "削除";
      button.setAttribute("aria-label", name + " の登録を削除");
      button.disabled = count > 0;
      if(count > 0) button.title = "リンク集の背景を変更してから削除してください。";
      button.addEventListener("click", () => remove(name));
      card.append(image, renderTitleEditor(name, label), fileLabel, usage, button);
      list.append(card);
    }
    if(!matches.length){
      const empty = document.createElement("li");
      empty.textContent = "該当する背景画像はありません。";
      list.append(empty);
    }
  }

  query.addEventListener("input", render);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const name = filename.value.trim();
    try {
      if(!isLinkBackgroundName(name)) throw new Error("拡張子 .svg を含むファイル名を入力してください。");
      const title = initialTitle.value.trim() || defaultLinkBackgroundTitle(name);
      if(!isLinkBackgroundTitle(title)) throw new Error("タイトルの形式が正しくありません。");
      const before = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY);
      const catalog = readLinkBackgroundCatalog(before);
      if(catalog.has(name)) throw new Error("同じファイル名はすでに登録されています。");
      catalog.set(name, title);
      query.value = name;
      saveCatalog(before, catalog, name + " を登録しました。");
      form.reset();
    } catch(error) {
      message.textContent = error.message;
    }
    filename.focus();
  });

  panel.querySelector("[data-background-export]").addEventListener("click", () => {
    try {
      const data = {format, version:2, registered:linkBackgroundCatalogEntries(readLinkBackgroundCatalog())};
      downloadTextFile("LinkLists-backgrounds.json", JSON.stringify(data, null, 2), "application/json");
      message.textContent = "背景画像一覧をJSON出力しました。";
    } catch(error) {
      message.textContent = error.message;
    }
  });
  importButton.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    if(!file) return;
    importButton.disabled = true;
    try {
      const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      if(data?.format !== format || ![1, 2].includes(data.version) || !validLinkBackgroundEntries(data.registered)){
        throw new Error("背景画像タブから出力したJSONファイルを選択してください。");
      }
      if(!confirm("背景画像の登録一覧を置き換えますか？ 使用中の背景画像は残ります。")) return;
      const before = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY);
      const current = readLinkBackgroundCatalog(before);
      const imported = linkBackgroundCatalogFromEntries(data.registered);
      for(const name of data.registered.filter(isLinkBackgroundName)){
        if(current.has(name)) imported.set(name, current.get(name));
      }
      for(const name of usageCounts().keys()){
        if(!imported.has(name)) imported.set(name, linkBackgroundLabel(name, current));
      }
      query.value = "";
      saveCatalog(before, imported, "背景画像一覧を取り込みました。");
    } catch(error) {
      message.textContent = "JSONを取り込めませんでした。 " + error.message;
    } finally {
      fileInput.value = "";
      importButton.disabled = false;
    }
  });
  return render;
}

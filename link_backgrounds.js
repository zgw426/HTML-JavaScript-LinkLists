const LINK_BACKGROUNDS_STORAGE_KEY = "HTML-JavaScript-LinkLists.registeredBackgrounds";
const defaultLinkBackgrounds = new Map([
  ["blue-gray-diagonal.svg", "青灰色の斜線"],
  ["sage-gray-diagonal.svg", "緑灰色の斜線"],
  ["blue-lavender-diagonal.svg", "水色と薄紫の斜線"],
  ["paper-dashes.svg", "生成りの短い横線"],
  ["mist-dots.svg", "淡い水色のドット"],
  ["seigaiha.svg", "青海波"],
  ["shippo.svg", "七宝"],
  ["asanoha.svg", "麻の葉"],
  ["ichimatsu.svg", "市松"]
]);

function isLinkBackgroundName(name){
  return typeof name === "string" && name === name.trim() && /.+\.svg$/i.test(name)
    && !/[<>:"/\\|?*\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(name);
}

function validLinkBackgroundNames(names){
  return Array.isArray(names) && names.every(isLinkBackgroundName);
}

function readLinkBackgroundNames(raw = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY)){
  try {
    const names = JSON.parse(raw ?? "null");
    if(validLinkBackgroundNames(names)) return new Set(names);
  } catch {
    // Use the supplied backgrounds if the saved catalog cannot be read.
  }
  return new Set(defaultLinkBackgrounds.keys());
}

function mergeLinkBackgroundNames(raw, collections){
  const registered = readLinkBackgroundNames(raw ?? null);
  const originalCount = registered.size;
  for(const {info} of collections){
    if(isLinkBackgroundName(info.background)) registered.add(info.background);
  }
  return registered.size === originalCount ? raw : JSON.stringify([...registered]);
}

function linkBackgroundLabel(name){
  return name ? defaultLinkBackgrounds.get(name) ?? name : "背景なし";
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
  const choices = readLinkBackgroundNames();
  if(isLinkBackgroundName(current)) choices.add(current);
  return ["", ...choices].map(name => `
    <button type="button" data-background-choice="${escapeHtml(name)}" aria-pressed="${name === current}" ${focusCurrent && name === current ? "autofocus" : ""}>
      ${name ? `<img src="${linkBackgroundPath(name)}" alt="">` : '<span class="link_background_blank" aria-hidden="true"></span>'}
      <span>${escapeHtml(linkBackgroundLabel(name))}</span>
      ${usage ? `<small>使用中のリンク集 ${usage.get(name) ?? 0} 件</small>` : ""}
    </button>`).join("");
}

function initLinkBackgroundCatalog(panel, refreshAssignment){
  const format = "HTML-JavaScript-LinkLists.backgrounds";
  const query = panel.querySelector("[data-background-query]");
  const form = panel.querySelector("[data-background-register]");
  const filename = form.elements.backgroundFilename;
  const list = panel.querySelector("[data-background-catalog]");
  const message = panel.querySelector("[data-background-catalog-message]");
  const importButton = panel.querySelector("[data-background-import]");
  const fileInput = panel.querySelector("[data-background-import-file]");
  const searchName = name => name.normalize("NFKC").toLowerCase();

  function usageCounts(){
    return countLinkBackgrounds(linkListKeys.map(key => getLinkDataFromStorage(key)?.info.background));
  }

  function saveNames(before, names, status){
    saveLinkEditorChanges([{key:LINK_BACKGROUNDS_STORAGE_KEY, before, after:JSON.stringify([...names])}]);
    render();
    refreshAssignment();
    message.textContent = status;
  }

  function remove(name){
    if(!confirm("「" + name + "」の登録を削除しますか？")) return;
    try {
      if(usageCounts().has(name)) throw new Error("使用中の背景です。リンク集の背景を変更してから削除してください。");
      const before = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY);
      const names = readLinkBackgroundNames(before);
      if(!names.delete(name)) throw new Error("この背景画像は登録されていません。");
      saveNames(before, names, name + " の登録を削除しました。");
      query.focus();
    } catch(error) {
      message.textContent = error.message;
    }
  }

  function render(){
    const counts = usageCounts();
    const names = readLinkBackgroundNames();
    const term = searchName(query.value.trim());
    const matches = [...names].filter(name => searchName(name).includes(term) || searchName(linkBackgroundLabel(name)).includes(term));
    list.replaceChildren();
    for(const name of matches){
      const card = document.createElement("li");
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.src = linkBackgroundPath(name);
      image.addEventListener("error", () => {
        const missing = document.createElement("small");
        missing.textContent = "画像ファイルが見つかりません";
        image.replaceWith(missing);
      }, {once:true});
      const title = document.createElement("span");
      title.textContent = name;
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
      card.append(image, title, usage, button);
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
      const before = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY);
      const names = readLinkBackgroundNames(before);
      if(names.has(name)) throw new Error("同じファイル名はすでに登録されています。");
      names.add(name);
      query.value = name;
      saveNames(before, names, name + " を登録しました。");
      form.reset();
    } catch(error) {
      message.textContent = error.message;
    }
    filename.focus();
  });

  panel.querySelector("[data-background-export]").addEventListener("click", () => {
    try {
      const data = {format, version:1, registered:[...readLinkBackgroundNames()]};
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
      if(data?.format !== format || data.version !== 1 || !validLinkBackgroundNames(data.registered)){
        throw new Error("背景画像タブから出力したJSONファイルを選択してください。");
      }
      if(!confirm("背景画像の登録一覧を置き換えますか？ 使用中の背景画像は残ります。")) return;
      const before = storage.getItem(LINK_BACKGROUNDS_STORAGE_KEY);
      query.value = "";
      saveNames(before, new Set([...data.registered, ...usageCounts().keys()]), "背景画像一覧を取り込みました。");
    } catch(error) {
      message.textContent = "JSONを取り込めませんでした。 " + error.message;
    } finally {
      fileInput.value = "";
      importButton.disabled = false;
    }
  });
  return render;
}

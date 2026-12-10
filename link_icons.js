const LINK_HIDDEN_ICONS_STORAGE_KEY = "HTML-JavaScript-LinkLists.hiddenIcons";
const LINK_REGISTERED_ICONS_STORAGE_KEY = "HTML-JavaScript-LinkLists.registeredIcons";

const linkIcons = (() => {
  const backupFormat = "HTML-JavaScript-LinkLists.icons";
  const defaultIcon = "no-image.jpg";
  const isIconName = name => typeof name === "string" && name === name.trim()
    && !/[<>:"/\\|?*\u0000-\u001f\u007f]/.test(name)
    && /.+\.(?:apng|avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i.test(name);
  const validIconNames = icons => Array.isArray(icons) && icons.every(isIconName);
  const imagePath = name => "icon/" + encodeURIComponent(name);
  const iconName = name => typeof name === "string" && name.trim() ? name : defaultIcon;

  function parseIconNames(raw){
    try {
      const names = JSON.parse(raw);
      return new Set(Array.isArray(names) ? names.filter(isIconName) : []);
    } catch {
      return new Set();
    }
  }

  function readIconNames(key){
    return parseIconNames(storage.getItem(key));
  }

  function collectIconNames(collections){
    const names = new Set();
    for(const {list} of collections){
      for(const item of list){
        if(!item) continue;
        const name = iconName(item.icon);
        if(isIconName(name)) names.add(name);
      }
    }
    return [...names].sort();
  }

  function collectImportedIconNames(collections){
    return [...collectIconNames(collections), ...collections.flatMap(data => data.iconNames ?? [])];
  }

  function mergeRegisteredIcons(raw, names){
    const registered = parseIconNames(raw);
    const originalSize = registered.size;
    const bundled = new Set(iconCatalog.icons);
    for(const name of names){
      if(isIconName(name) && !bundled.has(name)) registered.add(name);
    }
    return registered.size === originalSize ? raw : JSON.stringify([...registered].sort());
  }

  function catalog(collections){
    const names = [...iconCatalog.icons.filter(isIconName), ...readIconNames(LINK_REGISTERED_ICONS_STORAGE_KEY)];
    const counts = new Map(names.map(name => [name, 0]));
    for(const {list} of collections){
      for(const item of list){
        if(!item) continue;
        const icon = iconName(item.icon);
        if(isIconName(icon)) counts.set(icon, (counts.get(icon) || 0) + 1);
      }
    }
    return [...counts.entries()].sort(([first], [second]) => first.localeCompare(second));
  }

  function availableIcons(collections){
    const hidden = readIconNames(LINK_HIDDEN_ICONS_STORAGE_KEY);
    return catalog(collections).map(([name]) => name).filter(name => !hidden.has(name));
  }

  const searchName = name => name.normalize("NFKC").toLowerCase();

  async function choose(names, current){
    const choices = [...new Set(isIconName(current) ? [current, ...names] : names)];
    let selection = null;
    const dialog = document.createElement("dialog");
    dialog.className = "link_picker_dialog link_icon_dialog";
    dialog.setAttribute("aria-label", "アイコンを選択");
    dialog.innerHTML = `
      <div class="link_picker_content">
        <div class="link_picker_heading">
          <h3>アイコンを選択</h3>
          <button type="button" data-picker-close aria-label="アイコン選択を閉じる" title="閉じる">×</button>
        </div>
        <label>ファイル名で検索<input type="search" data-icon-picker-query autofocus></label>
        <p data-icon-picker-status role="status"></p>
        <div class="link_icon_choices" role="group" aria-label="アイコンの候補"></div>
        <button type="button" data-icon-clear>既定のアイコンに戻す</button>
      </div>`;
    const input = dialog.querySelector("[data-icon-picker-query]");
    const choicesArea = dialog.querySelector(".link_icon_choices");
    const status = dialog.querySelector("[data-icon-picker-status]");
    function select(name){
      selection = name;
      dialog.close();
    }

    function render(){
      const term = searchName(input.value.trim());
      const matches = choices.filter(name => searchName(name).includes(term));
      const items = matches.map(name => {
        const button = document.createElement("button");
        button.type = "button";
        button.title = name;
        const active = name === current;
        if(active){
          button.classList.add("current_icon");
          button.setAttribute("aria-label", name + "（現在のアイコン）");
        }
        const image = document.createElement("img");
        image.alt = "";
        image.src = imagePath(name);
        image.loading = "lazy";
        const label = document.createElement("span");
        label.textContent = name;
        button.append(image, label);
        button.addEventListener("click", () => select(name));
        return button;
      });
      choicesArea.replaceChildren(...items);
      choicesArea.scrollTop = 0;
      status.textContent = matches.length ? matches.length + " 件" : "該当するアイコンがありません。";
    }

    input.addEventListener("input", render);
    dialog.querySelector("[data-icon-clear]").addEventListener("click", () => select(defaultIcon));
    render();
    await openLinkPicker(dialog);
    return selection;
  }

  function setAvailable(name, available){
    const hidden = readIconNames(LINK_HIDDEN_ICONS_STORAGE_KEY);
    if(available) hidden.delete(name);
    else hidden.add(name);
    storage.setItem(LINK_HIDDEN_ICONS_STORAGE_KEY, JSON.stringify([...hidden].sort()));
  }

  function notifyParent(){
    if(parent !== window){
      parent.postMessage({type:"HTML-JavaScript-LinkLists.iconsUpdated"},
        location.protocol === "file:" ? "*" : location.origin);
    }
  }

  function initManager(root){
    const input = root.querySelector("[data-icon-query]");
    const results = root.querySelector("[data-icon-results]");
    const status = root.querySelector("[data-icon-count]");
    const message = root.querySelector("[data-icon-message]");
    const form = root.querySelector("[data-icon-register]");
    const filename = form.elements.iconFilename;
    const fileInput = root.querySelector("[data-icon-import-file]");
    const importButton = root.querySelector("[data-icon-import]");
    const readCollections = () => linkListKeys.map(getLinkDataFromStorage).filter(Boolean);
    let entries = [];

    function removeRegistration(name){
      try {
        const registeredBefore = storage.getItem(LINK_REGISTERED_ICONS_STORAGE_KEY);
        const registered = parseIconNames(registeredBefore);
        if(!registered.delete(name)) throw new Error("このアイコンは登録されていません。");
        if(!confirm("「" + name + "」の登録を削除しますか？")) return;
        if(catalog(readCollections()).some(([icon, count]) => icon === name && count > 0)){
          throw new Error("使用中のアイコンです。リンクから外してから削除してください。");
        }
        const changes = [{
          key:LINK_REGISTERED_ICONS_STORAGE_KEY,
          before:registeredBefore,
          after:JSON.stringify([...registered])
        }];
        const hiddenBefore = storage.getItem(LINK_HIDDEN_ICONS_STORAGE_KEY);
        const hidden = parseIconNames(hiddenBefore);
        if(hidden.delete(name)){
          changes.push({key:LINK_HIDDEN_ICONS_STORAGE_KEY, before:hiddenBefore, after:JSON.stringify([...hidden])});
        }
        saveLinkEditorChanges(changes);
        refresh();
        notifyParent();
        message.textContent = name + " の登録を削除しました。";
        input.focus();
      } catch(error) {
        message.textContent = error.message;
      }
    }

    function render(){
      const term = searchName(input.value.trim());
      const matches = entries.filter(([name]) => searchName(name).includes(term));
      const hidden = readIconNames(LINK_HIDDEN_ICONS_STORAGE_KEY);
      const registered = readIconNames(LINK_REGISTERED_ICONS_STORAGE_KEY);
      results.replaceChildren();
      for(const [name, count] of matches){
        const card = document.createElement("li");
        const image = document.createElement("img");
        image.alt = "";
        image.src = imagePath(name);
        image.loading = "lazy";
        const title = document.createElement("span");
        title.textContent = name;
        const usage = document.createElement("small");
        usage.textContent = count + " 件のリンク";
        const label = document.createElement("label");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = !hidden.has(name);
        checkbox.setAttribute("aria-label", name + " を選択候補に表示");
        checkbox.addEventListener("change", () => {
          try {
            setAvailable(name, checkbox.checked);
            message.textContent = name + " の設定を保存しました。";
            notifyParent();
          } catch(error) {
            checkbox.checked = !readIconNames(LINK_HIDDEN_ICONS_STORAGE_KEY).has(name);
            message.textContent = "設定を保存できませんでした。 " + error.message;
          }
        });
        label.append(checkbox, " 選択候補に表示");
        card.append(image, title, usage, label);
        if(registered.has(name) && !iconCatalog.icons.includes(name)){
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "削除";
          remove.setAttribute("aria-label", name + " の登録を削除");
          remove.disabled = count > 0;
          if(count > 0) remove.title = "リンクから外してから削除してください。";
          remove.addEventListener("click", () => removeRegistration(name));
          card.append(remove);
        }
        results.append(card);
      }
      status.textContent = matches.length ? matches.length + " 件" : "該当するアイコンがありません。";
    }

    function refresh(){
      entries = catalog(readCollections());
      message.textContent = "";
      render();
    }

    function resetForm(){
      form.reset();
      message.textContent = "";
      filename.focus();
    }

    root.querySelector("[data-icon-export]").addEventListener("click", () => {
      const settings = {
        format:backupFormat,
        version:1,
        registered: [...readIconNames(LINK_REGISTERED_ICONS_STORAGE_KEY)],
        hidden: [...readIconNames(LINK_HIDDEN_ICONS_STORAGE_KEY)]
      };
      try {
        downloadTextFile("LinkLists-icons.json", JSON.stringify(settings, null, 2), "application/json");
        message.textContent = "アイコン設定をJSON出力しました。";
      } catch(error) {
        message.textContent = "JSONを出力できませんでした。 " + error.message;
      }
    });
    importButton.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files[0];
      if(!file) return;
      importButton.disabled = true;
      try {
        const settings = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
        if(settings?.format !== backupFormat || settings.version !== 1
          || !validIconNames(settings.registered) || !validIconNames(settings.hidden)){
          throw new Error("アイコン管理から出力したJSONファイルを選択してください。");
        }
        const changes = [
          {key:LINK_REGISTERED_ICONS_STORAGE_KEY, names:settings.registered.filter(name => !iconCatalog.icons.includes(name))},
          {key:LINK_HIDDEN_ICONS_STORAGE_KEY, names:settings.hidden}
        ].map(({key, names}) => ({
          key, before:storage.getItem(key), after:JSON.stringify([...new Set(names)].sort())
        }));
        if(!confirm("アイコンのファイル名の登録と候補表示の設定を、選択したJSONの内容に置き換えますか？")) return;
        saveLinkEditorChanges(changes);
        input.value = "";
        refresh();
        notifyParent();
        message.textContent = "アイコン設定を取り込みました。";
      } catch(error) {
        message.textContent = "JSONを取り込めませんでした。 " + error.message;
      } finally {
        fileInput.value = "";
        importButton.disabled = false;
      }
    });

    form.querySelector("[data-icon-cancel]").addEventListener("click", resetForm);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const name = filename.value.trim();
      if(!isIconName(name)){
        message.textContent = "拡張子を含む画像ファイル名を入力してください。";
        filename.focus();
        return;
      }
      try {
        const registered = readIconNames(LINK_REGISTERED_ICONS_STORAGE_KEY);
        if(iconCatalog.icons.includes(name) || registered.has(name)){
          message.textContent = "同じファイル名はすでに登録されています。";
          filename.focus();
          return;
        }
        registered.add(name);
        storage.setItem(LINK_REGISTERED_ICONS_STORAGE_KEY, JSON.stringify([...registered].sort()));
        input.value = name;
        resetForm();
        refresh();
        notifyParent();
        message.textContent = name + " を登録しました。";
      } catch(error) {
        message.textContent = "登録できませんでした。 " + error.message;
      }
    });
    input.addEventListener("input", render);
    return refresh;
  }

  return {availableIcons, collectIconNames, collectImportedIconNames, mergeRegisteredIcons,
    iconName, imagePath, isIconName, validIconNames, initManager, choose};
})();

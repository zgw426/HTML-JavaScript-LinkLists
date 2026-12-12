function getSearchIconEnhancement(){
  return getEnhancementDataFromStorage() ?? {
    type:"function_enhancement", originalId, operationLogMax,
    key_highlight:Object.fromEntries(Object.entries(key_highlight)),
    key_icon:Object.fromEntries(Object.entries(key_icon)), targetDateList, targetWeekList
  };
}

function initSearchIconManager(panel){
  const list = panel.querySelector("[data-search-icon-list]");
  const add = panel.querySelector("[data-search-icon-add]");
  const message = panel.querySelector("[data-search-icon-message]");
  const readIcons = data => new Map(Object.entries(data.key_icon));

  function saveIcons(original, previousQuery, name, query){
    const before = storage.getItem(ENHANCEMENT_STORAGE_KEY);
    const data = getSearchIconEnhancement();
    const icons = readIcons(data);
    if(original !== null && (!icons.has(original) || String(icons.get(original) ?? "") !== previousQuery)){
      throw new Error("設定が変更されました。タブを開き直してください。");
    }
    if(name !== null && name !== original && icons.has(name)) throw new Error("この画像は検索アイコンに登録済みです。");
    if(name === null) icons.delete(original);
    const entries = [...icons].map(([icon, keyword]) => icon === original ? [name, query] : [icon, keyword]);
    if(original === null) entries.push([name, query]);
    saveLinkEditorChanges([{key:ENHANCEMENT_STORAGE_KEY, before, after:JSON.stringify({...data, key_icon:Object.fromEntries(entries)})}]);
    notifyEnhancementChanged();
  }

  function chooseIcon(current){
    const collections = linkListKeys.map(getLinkDataFromStorage).filter(Boolean);
    const registered = readIcons(getSearchIconEnhancement());
    const icons = linkIcons.availableIcons(collections).filter(name => !registered.has(name));
    return linkIcons.choose(icons, current, {allowReset:false});
  }

  function renderCard(original, previousQuery, name = original){
    const card = document.createElement("li");
    card.innerHTML = `
      <img alt="">
      <span data-search-icon-name></span>
      <form class="search_icon_card_form">
        <label>検索語 <input type="text" required></label>
        <div class="search_icon_card_actions">
          <button type="button" data-search-icon-choose>アイコンを差し替え</button>
          <button type="submit">保存</button>
          <button type="button" data-search-icon-remove></button>
        </div>
      </form>`;
    const form = card.querySelector("form");
    const input = form.querySelector("input");
    const save = form.querySelector('[type="submit"]');
    const remove = form.querySelector("[data-search-icon-remove]");
    const image = card.querySelector("img");
    input.value = previousQuery;

    function updateSave(){
      save.disabled = !input.value.trim() || (name === original && input.value.trim() === previousQuery);
    }

    function showIcon(){
      image.src = linkIcons.isIconName(name) ? linkIcons.imagePath(name) : "icon/" + name;
      card.querySelector("[data-search-icon-name]").textContent = name;
      remove.textContent = original === null ? "取消" : "削除";
      updateSave();
    }

    form.querySelector("[data-search-icon-choose]").addEventListener("click", async () => {
      const chosen = await chooseIcon(name);
      if(chosen === null || !card.isConnected) return;
      name = chosen;
      showIcon();
    });
    input.addEventListener("input", updateSave);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if(save.disabled) return;
      try {
        const query = input.value.trim();
        saveIcons(original, previousQuery, name, query);
        if(original === null) add.disabled = false;
        original = name;
        previousQuery = input.value = query;
        showIcon();
        message.textContent = "アイコン検索の設定を保存しました。";
      } catch(error) {
        message.textContent = error.message;
      }
    });
    remove.addEventListener("click", () => {
      if(original === null){
        add.disabled = false;
      }else{
        if(!confirm("この検索アイコンを左側の一覧から削除しますか？")) return;
        try {
          saveIcons(original, previousQuery, null);
          message.textContent = "検索アイコンを削除しました。";
        } catch(error) {
          message.textContent = error.message;
          return;
        }
      }
      card.remove();
    });
    showIcon();
    return card;
  }

  add.addEventListener("click", async () => {
    add.disabled = true;
    const name = await chooseIcon();
    if(name === null || panel.hidden){
      add.disabled = false;
      return;
    }
    const card = renderCard(null, "", name);
    list.append(card);
    card.querySelector("input").focus();
  });

  return () => {
    list.replaceChildren(...[...readIcons(getSearchIconEnhancement())].map(([name, query]) => renderCard(name, String(query ?? ""))));
    add.disabled = false;
    message.textContent = "";
  };
}

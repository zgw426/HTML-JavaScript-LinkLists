const tagManager = (() => {
  let root;
  let form;
  let message;
  let refreshResults;
  let index = new Map();
  const drafts = new Map();

  function readCollections(){
    return linkListKeys.flatMap(listKey => {
      const key = getLinkStorageKey(listKey);
      const before = storage.getItem(key);
      try {
        const data = JSON.parse(before);
        return isValidLinkData(data) ? [{key, before, data}] : [];
      } catch {
        return [];
      }
    });
  }

  function snapshot(){
    const {before, tags} = linkTags.catalogSnapshot();
    const collections = readCollections();
    return {before, collections, index:linkTags.buildIndex(collections.map(({data}) => data), tags)};
  }

  function refresh(){
    index = snapshot().index;
    refreshResults();
  }

  function openForm(){
    form.hidden = false;
    message.textContent = "";
    form.elements.tagName.focus();
  }

  function closeForm(){
    form.reset();
    form.hidden = true;
  }

  function notifyParent(){
    if(parent !== window){
      parent.postMessage({type:"HTML-JavaScript-LinkLists.tagsUpdated"},
        location.protocol === "file:" ? "*" : location.origin);
    }
  }

  function saveTag(editor, editingId = null){
    const replacement = {
      key:editor.elements.tagName.value.trim(),
      kana:editor.elements.tagReading.value.trim()
    };
    if(!replacement.key){
      message.textContent = "タグ名を入力してください。";
      editor.elements.tagName.focus();
      return;
    }
    try {
      const current = snapshot();
      const id = linkTags.tagId(replacement);
      const previous = current.index.get(editingId);
      if(editingId && !previous) throw new Error("タグの登録内容が変更されました。開き直してください。");
      if(id === editingId) return;
      if(current.index.has(id)) throw new Error("同じタグ名とよみのタグがすでにあります。");

      const changes = [];
      if(previous){
        current.index.delete(editingId);
        for(const {key, before, data} of current.collections){
          let changed = false;
          const list = data.list.map(item => {
            if(!Array.isArray(item.category)
              || !item.category.some(tag => linkTags.validTag(tag) && linkTags.tagId(tag) === editingId)) return item;
            changed = true;
            const category = item.category.map(tag => linkTags.validTag(tag) && linkTags.tagId(tag) === editingId
              ? {...tag, ...replacement} : tag);
            return {...item, category};
          });
          if(changed) changes.push({key, before, after:JSON.stringify({...data, list})});
        }
      }
      current.index.set(id, replacement);
      changes.push(linkTags.catalogChange(current.before, current.index));
      saveLinkEditorChanges(changes);
      if(editingId === null) closeForm();
      else drafts.delete(editingId);
      refresh();
      notifyParent();
      message.textContent = "タグを保存しました。";
    } catch(error) {
      message.textContent = error.message;
    }
  }

  function remove(id){
    try {
      const current = snapshot();
      const tag = current.index.get(id);
      if(!tag) throw new Error("タグの登録内容が変更されました。一覧を更新してください。");
      if(tag.count) throw new Error("使用中のタグです。リンクから外してから削除してください。");
      if(!confirm("「" + linkTags.text(tag) + "」をタグ一覧から削除しますか？")) return;
      current.index.delete(id);
      saveLinkEditorChanges([linkTags.catalogChange(current.before, current.index)]);
      drafts.delete(id);
      refresh();
      notifyParent();
      message.textContent = "タグを削除しました。";
    } catch(error) {
      message.textContent = error.message;
    }
  }

  function renderCard(id, tag){
    const card = document.createElement("li");
    const editor = document.createElement("form");
    editor.className = "tag_manager_card_form";
    editor.innerHTML = `
      <label>タグ名 <input type="text" name="tagName" required></label>
      <label>よみ <input type="text" name="tagReading"></label>
      <small></small>
      <div class="tag_manager_actions">
        <button type="submit" disabled>保存</button>
        <button type="button">削除</button>
      </div>`;
    const {tagName, tagReading} = editor.elements;
    const save = editor.querySelector('[type="submit"]');
    const trash = editor.querySelector('[type="button"]');
    const draft = drafts.get(id) ?? tag;
    tagName.value = draft.key;
    tagReading.value = draft.kana;
    editor.querySelector("small").textContent = tag.count + " 件のリンク";
    trash.disabled = tag.count > 0;
    trash.addEventListener("click", () => remove(id));
    const updateSaveButton = () => {
      const key = tagName.value.trim();
      save.disabled = !key || linkTags.tagId({key, kana:tagReading.value.trim()}) === id;
    };
    updateSaveButton();
    editor.addEventListener("input", () => {
      const {value:key} = tagName;
      const {value:kana} = tagReading;
      if(key === tag.key && kana === tag.kana) drafts.delete(id);
      else drafts.set(id, {key, kana});
      updateSaveButton();
    });
    editor.addEventListener("submit", event => {
      event.preventDefault();
      if(!save.disabled) saveTag(editor, id);
    });
    card.append(editor);
    return card;
  }

  function init(){
    root = document.getElementById("tags_panel");
    form = root.querySelector("form");
    message = root.querySelector("[data-tag-manager-message]");
    refreshResults = linkTags.connectSearch(root, () => index, renderCard);
    root.querySelector("[data-tag-new]").addEventListener("click", openForm);
    form.querySelector("[data-tag-cancel]").addEventListener("click", closeForm);
    form.addEventListener("submit", event => {
      event.preventDefault();
      saveTag(form);
    });
  }

  return {init, refresh};
})();

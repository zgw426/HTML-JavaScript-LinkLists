const tagManager = (() => {
  let root;
  let form;
  let heading;
  let message;
  let refreshResults;
  let index = new Map();
  let editingId = null;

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

  function openForm(id, tag){
    editingId = id;
    form.elements.tagName.value = tag?.key || "";
    form.elements.tagReading.value = tag?.kana || "";
    heading.textContent = id ? "タグを編集" : "タグを新規作成";
    form.hidden = false;
    message.textContent = "";
    form.elements.tagName.focus();
  }

  function closeForm(){
    form.reset();
    form.hidden = true;
    editingId = null;
  }

  function notifyParent(){
    if(parent !== window){
      parent.postMessage({type:"HTML-JavaScript-LinkLists.tagsUpdated"},
        location.protocol === "file:" ? "*" : location.origin);
    }
  }

  function save(event){
    event.preventDefault();
    const replacement = {
      key:form.elements.tagName.value.trim(),
      kana:form.elements.tagReading.value.trim()
    };
    if(!replacement.key){
      message.textContent = "タグ名を入力してください。";
      form.elements.tagName.focus();
      return;
    }
    try {
      const current = snapshot();
      const id = linkTags.tagId(replacement);
      const previous = current.index.get(editingId);
      if(editingId && !previous) throw new Error("タグの登録内容が変更されました。開き直してください。");
      if(id === editingId){
        closeForm();
        return;
      }
      if(current.index.has(id)) throw new Error("同じタグ名とよみのタグがすでにあります。");
      if(previous?.count && !confirm("「" + linkTags.text(previous) + "」を使用している " + previous.count
        + " 件のリンクも更新しますか？")) return;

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
      closeForm();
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
      if(editingId === id) closeForm();
      refresh();
      notifyParent();
      message.textContent = "タグを削除しました。";
    } catch(error) {
      message.textContent = error.message;
    }
  }

  function renderRow(id, tag){
    const row = document.createElement("div");
    row.className = "tag_manager_row";
    const name = document.createElement("span");
    name.textContent = linkTags.text(tag);
    const count = document.createElement("span");
    count.textContent = tag.count + " 件のリンク";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "編集";
    edit.addEventListener("click", () => openForm(id, tag));
    const trash = document.createElement("button");
    trash.type = "button";
    trash.textContent = "削除";
    trash.disabled = tag.count > 0;
    trash.addEventListener("click", () => remove(id));
    row.append(name, count, edit, trash);
    return row;
  }

  function init(){
    root = document.getElementById("tags_panel");
    form = root.querySelector("form");
    heading = form.querySelector("h3");
    message = root.querySelector("[data-tag-manager-message]");
    refreshResults = linkTags.connectSearch(root, () => index, renderRow);
    root.querySelector("[data-tag-new]").addEventListener("click", () => openForm(null));
    form.querySelector("[data-tag-cancel]").addEventListener("click", closeForm);
    form.addEventListener("submit", save);
  }

  return {init, refresh};
})();

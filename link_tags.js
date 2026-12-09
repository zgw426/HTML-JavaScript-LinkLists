const LINK_TAG_CATALOG_STORAGE_KEY = "HTML-JavaScript-LinkLists.tagCatalog";

const linkTags = (() => {
  const recentKey = "HTML-JavaScript-LinkLists.recentTags";
  const pageSize = 25;
  const reading = tag => typeof tag.kana === "string" ? tag.kana : "";
  const tagId = tag => JSON.stringify([tag.key, reading(tag)]);
  const validTag = tag => typeof tag?.key === "string" && !!tag.key.trim();
  const validCatalog = tags => Array.isArray(tags) && tags.every(tag =>
    validTag(tag) && typeof tag.kana === "string");

  function readArray(raw){
    try {
      const value = JSON.parse(raw);
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function catalogSnapshot(){
    const before = storage.getItem(LINK_TAG_CATALOG_STORAGE_KEY);
    return {before, tags:readArray(before).filter(validTag)};
  }

  function buildIndex(collections, registered){
    const index = new Map();
    function register(tag){
      const id = tagId(tag);
      if(!index.has(id)){
        index.set(id, {key:tag.key, kana:reading(tag), count:0});
      }
      return id;
    }
    for(const tag of registered) register(tag);
    for(const {list} of collections){
      for(const item of list){
        if(!Array.isArray(item.category)) continue;
        const ids = new Set(item.category.filter(validTag).map(register));
        for(const id of ids) index.get(id).count++;
      }
    }
    return index;
  }

  function catalogChange(before, index){
    const after = JSON.stringify([...index.values()].map(({key, kana}) => ({key, kana})));
    return {key:LINK_TAG_CATALOG_STORAGE_KEY, before, after};
  }

  function normalize(value){
    return value.normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g, char =>
      String.fromCharCode(char.charCodeAt(0) - 0x60));
  }

  const collator = new Intl.Collator("ja", {numeric:true});

  function search(index, input, recent){
    const query = normalize(input.trim());
    const ranks = new Map(recent.map((id, rank) => [id, rank]));
    return [...index.entries()].map(([id, tag]) => {
      const terms = [normalize(tag.key), normalize(tag.kana)];
      const rank = !query ? (ranks.get(id) ?? recent.length)
        : terms.includes(query) ? 0 : terms.some(term => term.startsWith(query)) ? 1
        : terms.some(term => term.includes(query)) ? 2 : -1;
      return {id, tag, rank};
    }).filter(({rank}) => rank >= 0).sort((a, b) => a.rank - b.rank
      || collator.compare(a.tag.kana || a.tag.key, b.tag.kana || b.tag.key)
      || collator.compare(a.tag.key, b.tag.key));
  }

  function connectSearch(root, getIndex, renderRow, getRecent = () => []){
    const input = root.querySelector("[data-tag-query]");
    const results = root.querySelector("[data-tag-results]");
    const status = root.querySelector("[data-tag-status]");
    const more = root.querySelector("[data-tag-more]");
    let limit = pageSize;
    let matches = [];

    function appendRows(){
      for(const match of matches.slice(results.children.length, limit)){
        results.append(renderRow(match.id, match.tag));
      }
      more.hidden = limit >= matches.length;
      status.textContent = matches.length
        ? matches.length + "件中 " + Math.min(limit, matches.length) + "件を表示"
        : "該当するタグがありません。";
    }

    function refresh(){
      limit = pageSize;
      matches = search(getIndex(), input.value, getRecent());
      results.replaceChildren();
      appendRows();
      results.scrollTop = 0;
    }

    input.addEventListener("input", refresh);
    more.addEventListener("click", () => {
      const firstNew = results.children.length;
      limit += pageSize;
      appendRows();
      results.children[firstNew]?.querySelector("input, button")?.focus();
    });
    return refresh;
  }

  function text(tag){
    return tag.kana && tag.kana !== tag.key ? tag.key + "（" + tag.kana + "）" : tag.key;
  }

  function recentTags(){
    return readArray(storage.getItem(recentKey)).filter(id => typeof id === "string");
  }

  function remember(ids){
    const updated = [...new Set([...ids, ...recentTags()])].slice(0, pageSize);
    storage.setItem(recentKey, JSON.stringify(updated));
  }

  function choose(index, assigned){
    const selected = new Set(assigned.filter(validTag).map(tagId));
    const original = new Set(selected);
    const dialog = document.createElement("dialog");
    dialog.className = "link_tag_dialog";
    dialog.setAttribute("aria-label", "タグを選択");
    dialog.innerHTML = `
      <form method="dialog">
        <h3>タグを選択</h3>
        <label>タグ名・よみで検索<input type="search" data-tag-query autofocus></label>
        <p data-tag-status role="status"></p>
        <div data-tag-results role="group" aria-label="タグの候補"></div>
        <button type="button" data-tag-more hidden>もっと表示</button>
        <div class="link_tag_dialog_actions">
          <span data-tag-selected aria-live="polite"></span>
          <button type="submit" value="cancel">取消</button>
          <button type="submit" value="commit">選択を反映</button>
        </div>
      </form>`;
    const searchInput = dialog.querySelector("[data-tag-query]");
    searchInput.addEventListener("keydown", event => {
      if(event.key === "Enter" && !event.isComposing) event.preventDefault();
    });
    const selectedCount = dialog.querySelector("[data-tag-selected]");
    const showCount = () => { selectedCount.textContent = selected.size + "件を選択中"; };
    const refresh = connectSearch(dialog, () => index, (id, tag) => {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selected.has(id);
      checkbox.addEventListener("change", () => {
        if(checkbox.checked) selected.add(id);
        else selected.delete(id);
        showCount();
      });
      label.append(checkbox, " " + text(tag));
      return label;
    }, recentTags);
    refresh();
    showCount();
    return new Promise(resolve => {
      dialog.addEventListener("close", () => {
        const tags = dialog.returnValue === "commit"
          ? assigned.filter(tag => !validTag(tag) || selected.has(tagId(tag)))
            .concat([...selected].filter(id => !original.has(id)).map(id => {
              const {key, kana} = index.get(id);
              return {key, kana};
            }))
          : null;
        dialog.remove();
        resolve(tags);
      }, {once:true});
      document.body.appendChild(dialog);
      dialog.showModal();
    });
  }

  return {tagId, validTag, validCatalog, catalogSnapshot, buildIndex, catalogChange, connectSearch, text, remember, choose};
})();

const linkBatchEditor = (() => {
  let session = null;
  let area;
  let sidebar;
  let editButton;
  let applyButton;
  let cancelButton;
  let status;
  let draggedCollection;
  let dropCollection;
  const html = value => escapeHtml(value ?? "");
  const field = (name, label, value) =>
    '<label>' + label + '<input type="text" data-field="' + name + '" value="' + html(value) + '"></label>';
  const cardAnchor = ({listKey, index}) => listKey + ":" + index;
  const backgroundName = name => isLinkBackgroundName(name) ? name : "";
  const backgroundUrl = name => backgroundName(name) ? "url(" + linkBackgroundSource(name) + ")" : "";
  const backgroundStyle = name => {
    const url = backgroundUrl(name);
    return url ? ' style="--collection-background:' + url + '"' : "";
  };
  const collectionBackground = collection => backgroundName(collection?.background ?? collection?.data.info.background);

  async function chooseBackground(current){
    const usage = countLinkBackgrounds([...session.collections.values()]
      .filter(collection => !collection.deleted).map(collectionBackground), {includeNone:true});
    const dialog = document.createElement("dialog");
    dialog.className = "link_picker_dialog link_background_dialog";
    dialog.setAttribute("aria-labelledby", "link-background-picker-title");
    dialog.innerHTML = `
      <div class="link_picker_content">
        <div class="link_picker_heading">
          <h3 id="link-background-picker-title">背景を選択</h3>
          <button type="button" data-picker-close aria-label="背景選択を閉じる" title="閉じる">×</button>
        </div>
        <div class="link_background_choices" role="group" aria-label="背景の候補">
          ${renderLinkBackgroundChoices(current, {focusCurrent:true, usage})}
        </div>
      </div>`;
    let selection = null;
    dialog.querySelector(".link_background_choices").addEventListener("click", event => {
      const button = event.target.closest("[data-background-choice]");
      if(!button) return;
      selection = button.dataset.backgroundChoice;
      dialog.close();
    });
    await openLinkPicker(dialog);
    return selection;
  }

  function captureScroll(){
    const scrollTop = area.scrollTop;
    if(!scrollTop) return {scrollTop, anchors:[]};
    const top = area.getBoundingClientRect().top + area.clientTop;
    const cards = [...area.querySelectorAll("[data-link-anchor]")];
    const index = cards.findIndex(card => card.getBoundingClientRect().bottom > top);
    if(index < 0) return {scrollTop, anchors:[]};
    const card = cards[index];
    const offset = card.getBoundingClientRect().top - top;
    const anchors = [...cards.slice(index), ...cards.slice(0, index).reverse()]
      .map(card => card.dataset.linkAnchor);
    const parts = offset < 0 ? [...card.querySelectorAll("[data-scroll-part]")].map(part => {
      const rect = part.getBoundingClientRect();
      return {
        name:part.dataset.scrollPart, offset:rect.top - top,
        distance:Math.max(rect.top - top, top - rect.bottom, 0)
      };
    }).sort((first, second) => first.distance - second.distance) : [];
    return {scrollTop, anchors, offset, parts};
  }

  function restoreScroll({scrollTop, anchors, offset, parts}, positions){
    const cards = new Map([...area.querySelectorAll("[data-link-anchor]")].map(card => [card.dataset.linkAnchor, card]));
    for(const anchor of anchors){
      const key = positions?.has(anchor) ? positions.get(anchor) : anchor;
      const card = cards.get(key);
      if(!card) continue;
      const top = area.getBoundingClientRect().top + area.clientTop;
      if(anchor === anchors[0]){
        for(const part of parts){
          const element = card.querySelector('[data-scroll-part="' + part.name + '"]');
          if(!element) continue;
          const rect = element.getBoundingClientRect();
          area.scrollTop += rect.top - top - Math.max(part.offset, 1 - rect.height);
          return;
        }
      }
      const rect = card.getBoundingClientRect();
      const visibleOffset = anchor === anchors[0] ? Math.max(offset, 1 - rect.height) : Math.max(offset, 0);
      area.scrollTop += rect.top - top - visibleOffset;
      return;
    }
    area.scrollTop = scrollTop;
  }

  function setEditing(editing){
    editButton.hidden = editing;
    applyButton.hidden = cancelButton.hidden = !editing;
    document.getElementById("areaC").inert = editing;
    document.querySelector(".areaA_main_controls").inert = editing;
  }

  function begin(){
    if(session) return;
    const tagFilters = [...document.querySelectorAll("#areaC input[name='areaC1']:checked")].map(input => input.value);
    const scroll = captureScroll();
    refreshLoadArrFromStorage();
    set_List();
    const collections = new Map(load_arr.map(data => {
      const {listKey, before} = linkCollectionSources.get(data);
      return [listKey, {data, before}];
    }));
    const visibility = new Map([
      [LINK_VISIBILITY_STORAGE_KEY, [...visibleLinkIds]],
      [AREA_B_VISIBILITY_STORAGE_KEY, [...getStartupSelectedLinkIds()]],
      [AREA_B_ORDER_STORAGE_KEY, readAreaBOrder()]
    ].map(([key, ids]) => [key, {ids, before:storage.getItem(key)}]));
    const catalog = linkTags.catalogSnapshot();
    const tags = linkTags.buildIndex(load_arr, catalog.tags);
    const iconChoices = linkIcons.availableIcons(load_arr);
    const originalOrder = orderAreaBLinks(load_arr, data => data.info.ID).map(data => data.info.ID);
    loadEnhancementDataFromStorage(false);
    const searchIcons = {before:storage.getItem(ENHANCEMENT_STORAGE_KEY), data:getEnhancementDataFromStorage() ?? JSON.parse(defaultEnhancementSnapshot), order:Object.keys(key_icon)};
    session = {collections, tagFilters, visibility, catalog, tags, iconChoices, originalOrder, searchIcons, cards:[], catalogChanged:false, mounted:false, saving:false};
    setEditing(true);
    status.textContent = "";
    if(document.getElementById("iFrameArea")) showAreaC(1, tagFilters);
    refreshSidebar();
    session.originalGroups = readSidebarGroups();
    showAreaD();
    applyButton.focus({preventScroll:true});
    restoreScroll(scroll);
  }

  function finish(message, scroll, positions, membership){
    const {tagFilters} = session;
    endCollectionDrag();
    session = null;
    setEditing(false);
    refreshLoadArrFromStorage();
    if(membership?.changesVisibility){
      loadVisibleLinkIds();
      const registeredIds = new Set(load_arr.map(data => data.info.ID));
      b1key = [...new Set([...b1key, ...membership.enabled])]
        .filter(id => registeredIds.has(id) && !membership.disabled.has(id));
      isAreaBFilterActive = true;
    }
    set_List();
    refreshSidebar();
    showAreaC(1, tagFilters);
    showAreaD();
    status.textContent = message;
    editButton.focus({preventScroll:true});
    restoreScroll(scroll, positions);
  }

  function refreshSidebar(){
    const scrollTop = sidebar.scrollTop;
    showAreaB();
    sidebar.scrollTop = scrollTop;
    if(!session) return;
    bindSearchIconOrder(sidebar.querySelector("#areaB_search_icons"));
    for(const row of sidebar.querySelectorAll("[data-edit-collection]")){
      bindCollectionFields(row);
    }
    sidebar.querySelector('[data-collection-action="add"]').disabled = !availableCollectionKey();
  }

  function bindCollectionFields(row){
    const collection = session.collections.get(row.dataset.editCollection);
    collection.fields = {
      Title:row.querySelector('[data-collection-field="Title"]'),
      NOTE:row.querySelector('[data-collection-field="NOTE"]'),
      startup:row.querySelector('[data-collection-field="startup"]'),
      backgroundButton:row.querySelector('[data-collection-action="choose-background"]'),
      groupButton:row.querySelector('[data-collection-action="move-group"]')
    };
    return collection;
  }

  function renderCollectionToolbar(){
    return '<div class="link_batch_add"><button type="button" data-collection-action="add">＋ リンク集を新規作成</button></div>';
  }

  function renderCollection(listKey, info, checkbox = "", frequent = true){
    const background = collectionBackground(session.collections.get(listKey));
    const startup = session.collections.get(listKey).before === null || session.visibility.get(AREA_B_VISIBILITY_STORAGE_KEY).ids.includes(info.ID);
    return '<div class="div_f1 link_batch_collection" data-edit-collection="' + listKey + '"' + backgroundStyle(background) + '>'
      + '<button type="button" class="link_collection_drag" data-collection-drag draggable="true" title="ドラッグまたは上下キーで並べ替え" aria-label="上下キーでリンク集を並べ替え">⠿</button>'
      + checkbox
      + '<button type="button" data-collection-action="delete">リンク集を削除</button>'
      + '<span data-collection-delete-status hidden> 削除予定</span>'
      + '<label>タイトル<input type="text" data-collection-field="Title" value="' + html(info.Title) + '"></label>'
      + '<label>サブタイトル<input type="text" data-collection-field="NOTE" value="' + html(info.NOTE) + '"></label>'
      + '<label><input type="checkbox" data-collection-field="startup"' + (startup ? ' checked' : '') + (frequent ? '' : ' disabled') + '> 常時表示</label>'
      + '<button type="button" data-collection-action="move-group">' + (frequent ? "その他へ移動" : "よく使うへ移動") + '</button>'
      + '<div class="link_collection_background"><button type="button" data-collection-action="choose-background">背景を選択</button>'
      + '<span data-collection-background-name>' + html(linkBackgroundLabel(background)) + '</span></div></div>';
  }

  function collectionValues({data:{info}, fields}){
    return fields ? {Title:fields.Title.value, NOTE:fields.NOTE.value} : info;
  }

  function collectionLabel(collection){
    const {Title, NOTE} = collectionValues(collection);
    return (Title || "（Title未設定）") + (NOTE ? " — " + NOTE : "") + (collection.deleted ? "（削除予定）" : "");
  }

  function collectionChanged(collection){
    const {Title, NOTE} = collectionValues(collection);
    const {info} = collection.data;
    return !!collection.fields && (Title !== String(info.Title ?? "") || NOTE !== String(info.NOTE ?? "")
      || collectionBackground(collection) !== backgroundName(info.background));
  }

  function availableCollectionKey(){
    return linkListKeys.find(key => !session.collections.has(key) && storage.getItem(getLinkStorageKey(key)) === null);
  }

  function renderToolbar(){
    return '<div class="link_batch_add"><button type="button" data-edit-action="add">＋ リンクを追加</button></div>';
  }

  function renderTags(tags){
    return "タグ " + tags.map((tag, index) => {
      if(!linkTags.validTag(tag)) return "";
      return '<span class="link_batch_tag_chip">' + html(tag.key)
        + '<button type="button" data-edit-action="remove-tag" data-tag-index="' + index
        + '" aria-label="' + html(linkTags.text(tag) + "を外す") + '" title="' + html(linkTags.text(tag) + "を外す") + '">×</button></span>';
    }).join("") + '<button type="button" data-edit-action="choose-tags">＋ タグを選択</button>';
  }

  function noteValue(item){
    return (item.note || "").replace(/\r\n?/g, "\n");
  }

  function renderCard(item, source = null){
    const index = session.cards.length;
    const anchor = source ? cardAnchor(source) : "new:" + index;
    const tags = Array.isArray(item.category) ? item.category : [];
    session.cards.push({item, source, anchor, tags, deleted:false, accountRows:null, opening:false});
    const available = [...session.collections].filter(([, collection]) => !collection.deleted);
    const selectedKey = source?.listKey || (b1key.length === 1
      ? available.find(([, {data}]) => data.info.ID === b1key[0])?.[0]
      : null) || (available.length === 1 ? available[0][0] : "");
    const options = [...session.collections].map(([key, collection]) =>
      '<option value="' + key + '"' + (key === selectedKey ? ' selected' : collection.deleted ? ' disabled' : '') + '>'
      + html(collectionLabel(collection)) + '</option>').join("");
    const currentIcon = linkIcons.iconName(item.icon);
    const iconSrc = linkIcons.isIconName(currentIcon) ? ' src="' + html(linkIcons.imagePath(currentIcon)) + '"' : " hidden";
    const note = noteValue(item);
    const noteRows = note.split("\n").length + 1;
    const lockedAccountFields = item.encryptedAccounts
      ? '<fieldset class="link_batch_account" data-account-placeholder disabled>'
        + '<label>Account ID<input type="text" placeholder="ロック中"></label>'
        + '<label>Password<input type="password" placeholder="ロック中"></label>'
        + '<label>アカウントの説明<input type="text" placeholder="ロック中"></label></fieldset>'
      : "";
    const background = collectionBackground(session.collections.get(selectedKey));
    return '<article class="link_batch_card" data-edit-card="' + index + '" data-link-anchor="' + anchor + '"' + backgroundStyle(background) + '>'
      + '<div class="link_batch_icon"><img data-edit-icon alt=""' + iconSrc + '>'
      + '<div class="link_batch_icon_control"><input type="hidden" data-field="icon" value="' + html(currentIcon) + '">'
      + '<button type="button" data-edit-action="choose-icon">アイコンを選択</button>'
      + '<small data-edit-icon-name>' + html(currentIcon) + '</small></div></div>'
      + '<div class="link_batch_content">'
      + '<fieldset class="link_batch_fields">'
      + '<div class="link_batch_identity"><div data-scroll-part="title">'
      + field("kana", "よみ", item.kana) + field("Name", "リンク名", item.Name) + '</div>'
      + '<div data-scroll-part="url">' + field("URL", "URL", item.URL) + '</div></div>'
      + '<div data-scroll-part="accounts"><button type="button" data-edit-action="open-accounts">'
      + (item.encryptedAccounts ? "アカウント情報のロックを解除" : "アカウントを編集") + '</button>'
      + '<div data-edit-accounts>' + lockedAccountFields + '</div></div>'
      + '<label>メモ<textarea rows="' + noteRows + '" data-field="note" data-scroll-part="note">\n' + html(note) + '</textarea></label>'
      + '<label class="link_batch_inline_field">所属するリンク集<select data-field="collection"><option value="">選択してください</option>' + options + '</select></label>'
      + '<p data-link-collection-removed' + (session.collections.get(selectedKey)?.deleted ? '' : ' hidden')
      + '>このリンク集は削除予定です。リンクを残すには所属先を変更してください。</p>'
      + '<div class="link_batch_tags" data-scroll-part="tags">' + renderTags(tags) + '</div>'
      + '</fieldset><p class="link_batch_error" role="status"></p>'
      + '<div class="link_batch_card_actions"><span data-delete-status hidden>削除予定</span>'
      + '<button type="button" data-edit-action="delete" aria-label="リンクを削除" title="リンクを削除">'
      + '<img src="icon/z_garbage_can.png" alt=""><span hidden>元に戻す</span></button></div></div></article>';
  }

  function addAccount(record, account = {}){
    const row = document.createElement("fieldset");
    row.className = "link_batch_account";
    row.innerHTML = '<label>Account ID<input type="text" data-account="accountId" autocomplete="off"></label>'
      + '<label>Password<input type="password" data-account="password" autocomplete="off"></label>'
      + '<button type="button" data-edit-action="show-password" aria-label="パスワードを表示" aria-pressed="false">' + renderPasswordEye() + '</button>'
      + '<label>アカウントの説明<input type="text" data-account="description"></label>'
      + '<button type="button" data-edit-action="delete-account">アカウントを削除</button>';
    for(const input of row.querySelectorAll("[data-account]")){
      input.value = account[input.dataset.account] ?? "";
    }
    record.accountRows.set(row, account);
    record.card.querySelector("[data-edit-accounts]").append(row);
    return row;
  }

  function showAccountFields(record, accounts){
    record.accountRows = new Map();
    record.originalAccounts = accounts;
    record.card.querySelector("[data-account-placeholder]")?.remove();
    for(const account of accounts) addAccount(record, account);
    if(!accounts.length) addAccount(record);
    const button = record.card.querySelector('[data-edit-action="open-accounts"]');
    button.dataset.editAction = "add-account";
    button.textContent = "アカウントを追加";
  }

  function showUnlockedAccountFields(current){
    if(session !== current || current.saving) return;
    const ready = current.cards.flatMap(record => {
      if(record.accountRows || record.opening || !record.item.encryptedAccounts) return [];
      const accounts = accountVault.cached(record.item.encryptedAccounts);
      return accounts.length ? [{record, accounts}] : [];
    });
    if(!ready.length) return;
    const scroll = captureScroll();
    for(const {record, accounts} of ready) showAccountFields(record, accounts);
    restoreScroll(scroll);
  }

  function togglePassword(button){
    const visible = button.getAttribute("aria-pressed") === "false";
    button.closest(".link_batch_account").querySelector('[data-account="password"]').type = visible ? "text" : "password";
    button.setAttribute("aria-pressed", String(visible));
    button.setAttribute("aria-label", visible ? "パスワードを隠す" : "パスワードを表示");
    button.innerHTML = renderPasswordEye(visible);
  }

  async function openAccounts(record, button){
    const current = session;
    record.opening = true;
    button.disabled = true;
    applyButton.disabled = true;
    const errorMessage = record.card.querySelector(".link_batch_error");
    errorMessage.textContent = "";
    try {
      const accounts = record.item.encryptedAccounts
        ? await accountVault.run(() => accountVault.open(record.item.encryptedAccounts, storedAccountEnvelopes()))
        : accountVault.plaintext(record.item);
      if(session !== current) return;
      showAccountFields(record, accounts);
      showUnlockedAccountFields(current);
      record.card.querySelector("[data-account]").focus();
    } catch(error) {
      if(session === current) errorMessage.textContent = error.message;
    } finally {
      record.opening = false;
      button.disabled = false;
      if(session === current) applyButton.disabled = current.cards.some(card => card.opening);
    }
  }

  function readAccountEdits(record){
    if(!record.accountRows) return null;
    const accounts = [...record.accountRows].map(([row, original]) => {
      const account = {...original};
      for(const input of row.querySelectorAll("[data-account]")){
        const key = input.dataset.account;
        if(input.value !== String(original[key] ?? "")) account[key] = input.value;
      }
      return account;
    }).filter(account => account.accountId || account.password);
    return JSON.stringify(accounts) === JSON.stringify(record.originalAccounts) ? null : accounts;
  }

  function getCardFields(record){
    return Object.fromEntries([...record.card.querySelectorAll("[data-field]")].map(input => [input.dataset.field, input]));
  }

  function matchesOriginal(record, fields){
    return record.source && fields.collection.value === record.source.listKey
      && JSON.stringify(record.tags) === JSON.stringify(record.item.category || [])
      && fields.note.value === noteValue(record.item)
      && fields.icon.value === linkIcons.iconName(record.item.icon)
      && ["Name", "kana", "URL"].every(key => fields[key].value === (record.item[key] || ""));
  }

  function hasChanges(){
    return session.catalogChanged || !!planSidebarOrder() || searchIconOrderChanged() || startupSelectionChanged(readSidebarStartupIds())
      || [...session.collections.values()].some(collection => collection.before === null
      ? !collection.deleted : collection.deleted || collectionChanged(collection))
      || session.cards.some(record => record.deleted ? !!record.source
      : !matchesOriginal(record, getCardFields(record)) || readAccountEdits(record) !== null);
  }

  function searchIconOrderChanged(){
    return !sameSearchIconOrder(readSearchIconOrder(sidebar.querySelector("#areaB_search_icons")), session.searchIcons.order);
  }

  function readCard(record){
    const fields = getCardFields(record);
    const values = Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]));
    const accountEdits = readAccountEdits(record);
    if(matchesOriginal(record, fields) && accountEdits === null) return null;

    const error = !values.Name.trim() ? ["Name", "リンク名を入力してください。"]
      : !session.collections.has(values.collection) ? ["collection", "所属するリンク集を選んでください。"]
      : session.collections.get(values.collection).deleted ? ["collection", "削除予定のリンク集以外を選んでください。"] : null;
    if(error){
      record.card.querySelector(".link_batch_error").textContent = error[1];
      fields[error[0]].focus({preventScroll:true});
      throw new Error(error[1]);
    }
    const item = {...record.item, category:record.tags};
    for(const key of ["Name", "kana", "URL"]){
      if(values[key] !== (record.item[key] || "") || !record.source) item[key] = values[key].trim();
    }
    if(values.note !== noteValue(record.item) || !record.source) item.note = values.note;
    item.icon = linkIcons.iconName(values.icon);
    if(accountEdits !== null){
      delete item.encryptedAccounts;
      delete item.accountId;
      delete item.password;
      delete item.accounts;
      if(accountEdits.length) item.accounts = accountEdits;
    }
    return {item, listKey:values.collection};
  }

  function planChanges(){
    const changed = new Map();
    const recent = new Set();
    function changeFor(listKey){
      if(!changed.has(listKey)){
        changed.set(listKey, {replacements:new Map(), appended:[]});
      }
      return changed.get(listKey);
    }

    for(const [listKey, collection] of session.collections){
      if(collection.deleted){
        if(collection.before !== null) changeFor(listKey).remove = true;
        continue;
      }
      if(collection.before !== null && !collectionChanged(collection)) continue;
      const {Title, NOTE} = collectionValues(collection);
      if(!Title.trim()){
        collection.fields.Title.focus();
        throw new Error("リンク集のタイトルを入力してください。");
      }
      const info = {...collection.data.info, Title:Title.trim(), NOTE};
      const background = collectionBackground(collection);
      if(background && background !== collection.data.info.background && !readLinkBackgroundCatalog().has(background)){
        collection.fields.backgroundButton.focus();
        throw new Error("選択した背景画像の登録が削除されました。別の背景を選択してください。");
      }
      if(background) info.background = background;
      else delete info.background;
      changeFor(listKey).info = info;
    }

    for(const record of session.cards){
      record.card.querySelector(".link_batch_error").textContent = "";
      const {source} = record;
      const deletingSource = source && session.collections.get(source.listKey).deleted;
      if(record.deleted){
        if(source && !deletingSource) changeFor(source.listKey).replacements.set(source.index, null);
        continue;
      }
      if(deletingSource && getCardFields(record).collection.value === source.listKey) continue;
      const edit = readCard(record);
      if(!edit) continue;
      const originalTags = new Set((record.item.category || []).filter(linkTags.validTag).map(linkTags.tagId));
      for(const tag of record.tags.filter(linkTags.validTag)){
        const id = linkTags.tagId(tag);
        if(!originalTags.has(id)) recent.add(id);
      }
      if(source && !deletingSource){
        changeFor(source.listKey).replacements.set(source.index, edit.listKey === source.listKey ? edit.item : null);
      }
      if(!source || edit.listKey !== source.listKey){
        changeFor(edit.listKey).appended.push({item:edit.item, anchor:record.anchor});
      }
    }
    return {changed, recent};
  }

  function planMembership(changed){
    const added = [];
    const removed = new Set();
    for(const [listKey, change] of changed){
      const {data, before} = session.collections.get(listKey);
      if(change.remove) removed.add(data.info.ID);
      else if(before === null) added.push(data.info.ID);
    }
    const groups = readSidebarGroups();
    const frequent = new Set(groups[0]);
    const originalFrequent = session.visibility.get(LINK_VISIBILITY_STORAGE_KEY).ids;
    const startup = readSidebarStartupIds();
    const originalStartup = session.visibility.get(AREA_B_VISIBILITY_STORAGE_KEY).ids;
    const nextOrder = planSidebarOrder(removed, groups);
    const changesVisibility = added.length > 0 || removed.size > 0
      || originalFrequent.length !== frequent.size || originalFrequent.some(id => !frequent.has(id))
      || startupSelectionChanged(startup);
    if(!changesVisibility && !nextOrder) return null;
    const changes = [];
    for(const [key, {ids, before}] of session.visibility){
      if(key === AREA_B_ORDER_STORAGE_KEY){
        const next = nextOrder ?? ids.filter(id => !removed.has(id));
        if(nextOrder || next.length !== ids.length){
          changes.push({key, before, after:JSON.stringify(next)});
        }
      }else if(changesVisibility){
        const next = key === LINK_VISIBILITY_STORAGE_KEY ? [...frequent] : [...startup];
        changes.push({key, before, after:JSON.stringify(next)});
      }
    }
    const checks = [...session.visibility].map(([key, {before}]) => ({key, before}));
    const enabled = [...startup].filter(id => !originalStartup.includes(id));
    const disabled = new Set(originalStartup.filter(id => !startup.has(id)));
    return {enabled, disabled, changes, checks, changesVisibility};
  }

  function readSidebarStartupIds(){
    const checked = sidebar.querySelectorAll('[data-order-group="frequent"] [data-collection-field="startup"]:checked:enabled');
    return new Set([...checked].map(input => session.collections.get(input.closest('[data-edit-collection]').dataset.editCollection).data.info.ID));
  }

  function startupSelectionChanged(startup){
    const original = session.visibility.get(AREA_B_VISIBILITY_STORAGE_KEY).ids;
    return original.length !== startup.size || original.some(id => !startup.has(id));
  }

  function readSidebarGroups(){
    return [...sidebar.querySelectorAll("[data-order-group]")].map(group =>
      [...group.children].map(row => session.collections.get(row.dataset.editCollection))
        .filter(collection => !collection.deleted).map(({data}) => data.info.ID));
  }

  function planSidebarOrder(removed = new Set(), groups = readSidebarGroups()){
    const changed = groups.filter((group, index) => {
      const original = session.originalGroups[index].filter(id => !removed.has(id));
      return group.length !== original.length || group.some((id, position) => id !== original[position]);
    });
    if(!changed.length) return null;

    // Keep each group in its existing slots among collections outside that group.
    const queues = new Map();
    for(const group of changed){
      const queue = [...group];
      for(const id of group) queues.set(id, queue);
    }
    const order = session.originalOrder.filter(id => !removed.has(id)).map(id => {
      const queue = queues.get(id);
      return queue ? queue.shift() : id;
    });
    for(const queue of new Set(queues.values())) order.push(...queue);
    return order;
  }

  function chooseDeletionBackup(collections){
    const names = collections.map(({data}) => "「" + (data.info.Title || "タイトル未設定") + "」").join("、");
    return requestAccountExportMode({
      title:"バックアップしますか？",
      description:names + " を削除します。削除前に登録済みの内容をJSONで保存できます。"
        + (collections.length > 1 ? " 対象を1つのバックアップファイルにまとめます。" : ""),
      allowSkip:true
    });
  }

  async function prepareDeletionBackup(collections, mode){
    const backgroundImages = await collectBackgroundImages(collections.map(({data}) => data.info.background));
    if(collections.length === 1){
      const {data} = collections[0];
      const exported = await prepareAccountExport(data, mode);
      return {fileName:makeJsonFileName(data), content:serializeLinkExport(exported, mode, 2, backgroundImages)};
    }
    const entries = {};
    const ids = new Set(collections.map(({data}) => data.info.ID));
    for(const {listKey, data} of collections){
      const exported = await prepareAccountExport(data, mode);
      entries[getLinkStorageKey(listKey)] = serializeLinkExport(exported, mode);
    }
    for(const key of [LINK_VISIBILITY_STORAGE_KEY, AREA_B_VISIBILITY_STORAGE_KEY]){
      entries[key] = JSON.stringify(session.visibility.get(key).ids.filter(id => ids.has(id)));
    }
    return makeStorageBackupDownload(entries, false, {backgroundImages});
  }

  async function apply(){
    if(!session || session.saving || session.cards.some(card => card.opening)) return;
    const scroll = captureScroll();
    try {
      const {changed, recent} = planChanges();
      const positions = new Map();
      const appendedPositions = new Map();
      const membership = planMembership(changed);
      const searchIconChange = searchIconOrderChanged()
        ? makeSearchIconOrderChange(session.searchIcons.before, session.searchIcons.data, readSearchIconOrder(sidebar.querySelector("#areaB_search_icons")))
        : null;
      const drafts = [...changed].map(([listKey, change]) => ({listKey, ...session.collections.get(listKey), ...change}));
      const deletions = drafts.filter(draft => draft.remove);
      const tagChange = session.catalogChanged || drafts.some(draft => draft.remove || draft.replacements.size || draft.appended.length)
        ? linkTags.catalogChange(session.catalog.before, session.tags) : null;
      const tagChecks = tagChange ? [tagChange] : [];
      validateLinkEditorChanges([
        ...drafts.map(({listKey, before}) => ({key:getLinkStorageKey(listKey), before})),
        ...(membership?.checks || []), ...tagChecks, ...(searchIconChange ? [searchIconChange] : [])
      ]);
      session.saving = true;
      sidebar.inert = area.inert = applyButton.disabled = cancelButton.disabled = true;
      const backupMode = deletions.length ? await chooseDeletionBackup(deletions) : "skip";
      if(!backupMode){
        status.textContent = "反映を中止しました。";
        return;
      }
      status.textContent = "保存しています。";
      await accountVault.run(async () => {
        const changes = [];
        const backup = backupMode === "skip" ? null : await prepareDeletionBackup(deletions, backupMode);
        for(const {listKey, data, before} of deletions){
          changes.push({key:getLinkStorageKey(listKey), before, after:null});
          for(const index of data.list.keys()) positions.set(cardAnchor({listKey, index}), null);
        }
        for(const {listKey, data, before, replacements, appended, info, remove} of drafts){
          if(remove) continue;
          if(!replacements.size && !appended.length){
            changes.push({key:getLinkStorageKey(listKey), before, after:JSON.stringify({...data, info})});
            continue;
          }
          const next = [];
          for(const [index, original] of data.list.entries()){
            const item = replacements.has(index) ? replacements.get(index) : original;
            const anchor = cardAnchor({listKey, index});
            positions.set(anchor, item === null ? null : cardAnchor({listKey, index:next.length}));
            if(item !== null) next.push(item);
          }
          for(const {item, anchor} of appended){
            appendedPositions.set(anchor, cardAnchor({listKey, index:next.length}));
            next.push(item);
          }
          const preferred = data.list.find(item => item.encryptedAccounts)?.encryptedAccounts;
          const needsEncryption = next.some(item => accountVault.plaintext(item).length);
          const updated = {...data, info:info || data.info, list:next};
          const saved = needsEncryption
            ? await accountVault.sealLinks(updated, preferred || storedAccountEnvelopes()[0])
            : updated;
          changes.push({key:getLinkStorageKey(listKey), before, after:JSON.stringify(saved)});
        }
        changes.push(...(membership?.changes || []));
        if(searchIconChange) changes.push(searchIconChange);
        if(tagChange && tagChange.before !== tagChange.after) changes.push(tagChange);
        validateLinkEditorChanges([...changes, ...(membership?.checks || []), ...tagChecks]);
        if(backup) downloadTextFile(backup.fileName, backup.content, "application/json");
        saveLinkEditorChanges(changes);
        if(backup){
          try {
            recordOperationLog("JSON出力", backup.fileName);
          } catch(error) {
            console.warn("バックアップ出力を操作ログに記録できませんでした。", error);
          }
        }
      });
      if(recent.size){
        try {
          linkTags.remember(recent);
        } catch(error) {
          console.warn("最近使ったタグを記録できませんでした。", error);
        }
      }
      for(const [anchor, position] of appendedPositions) positions.set(anchor, position);
      if(searchIconChange) loadEnhancementDataFromStorage(false);
      finish(changed.size || membership || searchIconChange || session.catalogChanged ? "変更を反映しました。" : "編集を終了しました。", scroll, positions, membership);
    } catch(error) {
      status.textContent = error.message;
      restoreScroll(scroll);
    } finally {
      if(session) session.saving = false;
      sidebar.inert = area.inert = applyButton.disabled = cancelButton.disabled = false;
    }
  }

  function cancel(){
    if(!session || session.saving) return;
    const scroll = captureScroll();
    if(hasChanges() && !confirm("未反映の編集内容を破棄して、通常の一覧に戻りますか？")) return;
    finish("編集を取り消しました。", scroll);
  }

  function mount(){
    const current = session;
    const pending = [];
    for(const card of area.querySelectorAll("[data-edit-card]")){
      const record = current.cards[Number(card.dataset.editCard)];
      record.card = card;
      const envelope = record.item.encryptedAccounts;
      const accounts = envelope ? accountVault.cached(envelope) : accountVault.plaintext(record.item);
      if(accounts.length) showAccountFields(record, accounts);
      else if(envelope) pending.push(envelope);
    }
    current.mounted = true;
    if(pending.length){
      accountVault.run(() => accountVault.openAvailable(pending)).then(() => showUnlockedAccountFields(current));
    }
  }

  function updateCollectionChoice(select, key){
    const collection = session.collections.get(key);
    const option = [...select.options].find(candidate => candidate.value === key);
    if(option){
      option.textContent = collectionLabel(collection);
      option.disabled = !!collection.deleted && select.value !== key;
    }else{
      select.add(new Option(collectionLabel(collection), key));
    }
  }

  function updateCardCollection(select){
    const card = select.closest("[data-edit-card]");
    const collection = session.collections.get(select.value);
    card.querySelector("[data-link-collection-removed]").hidden = !collection?.deleted;
    card.style.setProperty("--collection-background", backgroundUrl(collectionBackground(collection)));
  }

  function updateCollectionChoices(key){
    for(const select of area.querySelectorAll('select[data-field="collection"]')){
      updateCollectionChoice(select, key);
      updateCardCollection(select);
    }
  }

  async function handleCollectionAction(event){
    const button = event.target.closest("button[data-collection-action]");
    if(!button || !session || session.saving) return;
    if(button.dataset.collectionAction === "add"){
      const listKey = availableCollectionKey();
      if(!listKey) return;
      const info = {ID:Number(listKey.slice(4)), Title:"", NOTE:""};
      session.collections.set(listKey, {data:{info, list:[]}, before:null});
      const container = sidebar.querySelector('[data-order-group="frequent"]');
      container.closest("details").open = true;
      container.insertAdjacentHTML("beforeend", renderCollection(listKey, info));
      bindCollectionFields(container.lastElementChild).fields.Title.focus();
      updateCollectionChoices(listKey);
      button.disabled = !availableCollectionKey();
      return;
    }
    const row = button.closest("[data-edit-collection]");
    const key = row.dataset.editCollection;
    const collection = session.collections.get(key);
    if(button.dataset.collectionAction === "move-group"){
      const frequent = row.parentElement.dataset.orderGroup === "frequent";
      const destination = sidebar.querySelector(frequent ? '[data-order-group="other"]' : '[data-order-group="frequent"]');
      destination.parentElement.open = true;
      destination.append(row);
      collection.fields.startup.disabled = frequent;
      if(frequent) collection.fields.startup.checked = false;
      button.textContent = frequent ? "よく使うへ移動" : "その他へ移動";
      button.focus();
      return;
    }
    if(button.dataset.collectionAction === "choose-background"){
      const current = session;
      const background = await chooseBackground(collectionBackground(collection));
      if(session !== current || background === null || collection.deleted || session.saving) return;
      collection.background = background;
      row.style.setProperty("--collection-background", backgroundUrl(background));
      row.querySelector("[data-collection-background-name]").textContent = linkBackgroundLabel(background);
      for(const select of area.querySelectorAll('select[data-field="collection"]')){
        if(select.value === key) updateCardCollection(select);
      }
      return;
    }
    collection.deleted = !collection.deleted;
    for(const field of Object.values(collection.fields)) field.disabled = collection.deleted;
    collection.fields.startup.disabled = collection.deleted || row.parentElement.dataset.orderGroup === "other";
    const handle = row.querySelector("[data-collection-drag]");
    handle.draggable = !collection.deleted;
    handle.disabled = collection.deleted;
    row.classList.toggle("pending_delete", collection.deleted);
    row.querySelector("[data-collection-delete-status]").hidden = !collection.deleted;
    button.textContent = collection.deleted ? "元に戻す" : "リンク集を削除";
    updateCollectionChoices(key);
  }

  function clearCollectionDrop(){
    if(dropCollection) delete dropCollection.dataset.collectionDrop;
    dropCollection = null;
  }

  function endCollectionDrag(){
    clearCollectionDrop();
    draggedCollection?.classList.remove("dragging");
    draggedCollection = null;
  }

  function startCollectionDrag(event){
    const handle = event.target.closest("[data-collection-drag]");
    if(!handle || !session || session.saving || !handle.draggable) return;
    draggedCollection = handle.closest("[data-edit-collection]");
    draggedCollection.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-linklists-collection", draggedCollection.dataset.editCollection);
  }

  function findCollectionDrop(event){
    const target = event.target.closest("[data-edit-collection]");
    if(!draggedCollection || !target || target === draggedCollection
      || target.parentElement !== draggedCollection.parentElement || target.classList.contains("pending_delete")) return null;
    return target;
  }

  function markCollectionDrop(event){
    clearCollectionDrop();
    const target = findCollectionDrop(event);
    if(!target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const bounds = target.getBoundingClientRect();
    target.dataset.collectionDrop = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
    dropCollection = target;
  }

  function moveCollection(event){
    if(!draggedCollection) return;
    event.preventDefault();
    const target = findCollectionDrop(event);
    if(target){
      const bounds = target.getBoundingClientRect();
      if(event.clientY < bounds.top + bounds.height / 2) target.before(draggedCollection);
      else target.after(draggedCollection);
    }
    endCollectionDrag();
  }

  function updateTagControls(record, tags){
    record.tags = tags;
    const controls = record.card.querySelector(".link_batch_tags");
    controls.innerHTML = renderTags(tags);
    controls.querySelector('[data-edit-action="choose-tags"]').focus({preventScroll:true});
  }

  async function handleAction(event){
    const button = event.target.closest("button[data-edit-action]");
    if(!button || !session || session.saving) return;
    const action = button.dataset.editAction;
    if(action === "add"){
      const toolbar = button.closest(".link_batch_add");
      toolbar.insertAdjacentHTML("afterend", renderCard({}));
      const record = session.cards.at(-1);
      record.card = toolbar.nextElementSibling;
      record.card.querySelector("[data-field='Name']").focus();
      return;
    }
    const card = button.closest("[data-edit-card]");
    const record = session.cards[Number(card.dataset.editCard)];
    if(action === "delete"){
      record.deleted = !record.deleted;
      card.classList.toggle("pending_delete", record.deleted);
      card.querySelector(".link_batch_fields").disabled = record.deleted;
      card.querySelector('[data-edit-action="choose-icon"]').disabled = record.deleted;
      card.querySelector("[data-delete-status]").hidden = !record.deleted;
      for(const revealed of card.querySelectorAll('[data-edit-action="show-password"][aria-pressed="true"]')){
        togglePassword(revealed);
      }
      const label = record.deleted ? "元に戻す" : "リンクを削除";
      button.querySelector("img").hidden = record.deleted;
      button.querySelector("span").hidden = !record.deleted;
      button.setAttribute("aria-label", label);
      button.title = label;
    }else if(action === "open-accounts"){
      openAccounts(record, button);
    }else if(action === "add-account"){
      addAccount(record).querySelector("[data-account]").focus();
    }else if(action === "delete-account"){
      const row = button.closest(".link_batch_account");
      record.accountRows.delete(row);
      row.remove();
      card.querySelector("[data-edit-action='add-account']").focus();
    }else if(action === "show-password"){
      togglePassword(button);
    }else if(action === "choose-icon"){
      const current = session;
      const field = card.querySelector('[data-field="icon"]');
      const icon = await linkIcons.choose(current.iconChoices, field.value);
      if(session === current && icon !== null){
        field.value = icon;
        const image = card.querySelector("[data-edit-icon]");
        image.hidden = !icon;
        if(icon) image.src = linkIcons.imagePath(icon);
        else image.removeAttribute("src");
        card.querySelector("[data-edit-icon-name]").textContent = icon;
      }
    }else if(action === "choose-tags"){
      const current = session;
      const selection = await linkTags.choose(current.tags, record.tags);
      if(session === current && selection){
        for(const [id, tag] of selection.created) current.tags.set(id, tag);
        if(selection.created.size) current.catalogChanged = true;
        updateTagControls(record, selection.tags);
      }
    }else if(action === "remove-tag"){
      const index = Number(button.dataset.tagIndex);
      updateTagControls(record, record.tags.filter((_, tagIndex) => tagIndex !== index));
    }
  }

  function init(){
    area = document.getElementById("areaD");
    sidebar = document.getElementById("areaB");
    editButton = document.getElementById("link_batch_edit");
    applyButton = document.getElementById("link_batch_apply");
    cancelButton = document.getElementById("link_batch_cancel");
    status = document.getElementById("link_batch_status");
    editButton.addEventListener("click", begin);
    applyButton.addEventListener("click", apply);
    cancelButton.addEventListener("click", cancel);
    sidebar.addEventListener("input", event => {
      const row = event.target.closest("[data-edit-collection]");
      if(!row || !session) return;
      updateCollectionChoices(row.dataset.editCollection);
    });
    sidebar.addEventListener("click", handleCollectionAction);
    sidebar.addEventListener("keydown", event => {
      const handle = event.target.closest("[data-collection-drag]");
      if(!handle || !session || session.saving || handle.disabled) return;
      if(event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const row = handle.closest("[data-edit-collection]");
      const rows = [...row.parentElement.children].filter(item => !item.classList.contains("pending_delete"));
      const up = event.key === "ArrowUp";
      const target = rows[rows.indexOf(row) + (up ? -1 : 1)];
      if(!target) return;
      if(up) target.before(row);
      else target.after(row);
      handle.focus();
    });
    sidebar.addEventListener("dragstart", startCollectionDrag);
    sidebar.addEventListener("dragover", markCollectionDrop);
    sidebar.addEventListener("dragleave", event => {
      if(!sidebar.contains(event.relatedTarget)) clearCollectionDrop();
    });
    sidebar.addEventListener("drop", moveCollection);
    sidebar.addEventListener("dragend", endCollectionDrag);
    area.addEventListener("click", handleAction);
    area.addEventListener("change", event => {
      if(event.target.dataset.field === "collection") updateCardCollection(event.target);
    });
    window.addEventListener("beforeunload", event => {
      if(session && (session.saving || hasChanges())){
        event.preventDefault();
        event.returnValue = "";
      }
    });
  }

  return {init, active:() => !!session, mounted:() => !!session?.mounted, renderToolbar, renderCard, renderCollection, renderCollectionToolbar, mount, cardAnchor, backgroundStyle};
})();

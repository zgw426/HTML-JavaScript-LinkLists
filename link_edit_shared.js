function validateLinkEditorChanges(changes){
  if(changes.some(({key, before}) => storage.getItem(key) !== before)){
    throw new Error("登録内容が変更されました。編集を開き直してください。");
  }
}

function saveLinkEditorChanges(changes){
  validateLinkEditorChanges(changes);
  const written = [];
  try {
    for(const change of changes){
      if(change.after === null) storage.removeItem(change.key);
      else storage.setItem(change.key, change.after);
      written.push(change);
    }
  } catch(error) {
    for(const {key, before} of written.reverse()){
      if(before === null) storage.removeItem(key);
      else storage.setItem(key, before);
    }
    throw error;
  }
}

function parseCategoryInput(categoryInput){
  const categoryList = [];
  for(const line of categoryInput.split("\n")){
    const [, key, , kana = ""] = line.split('"');
    if(key){
      categoryList.push({key, kana:kana ? kana[0].normalize("NFD")[0] + kana.slice(1) : ""});
    }
  }
  return categoryList;
}

function openLinkPicker(dialog){
  function clickedBackdrop(event){
    if(event.target !== dialog) return false;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
  }

  let pressedBackdrop = false;
  dialog.addEventListener("pointerdown", event => {
    pressedBackdrop = clickedBackdrop(event);
  });
  dialog.addEventListener("click", event => {
    if(pressedBackdrop && clickedBackdrop(event)) dialog.close("cancel");
    pressedBackdrop = false;
  });
  dialog.querySelector("[data-picker-close]").addEventListener("click", () => dialog.close("cancel"));
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue);
    }, {once:true});
    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

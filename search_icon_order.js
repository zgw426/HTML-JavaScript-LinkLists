function readSearchIconOrder(container){
  return [...container.querySelectorAll("[data-search-icon-order]")].map(item => item.dataset.searchIconOrder);
}

function sameSearchIconOrder(first, second){
  return first.length === second.length && first.every((name, index) => name === second[index]);
}

function makeSearchIconOrderChange(before, data, order){
  const icons = data.key_icon;
  if(order.length !== Object.keys(icons).length || new Set(order).size !== order.length
    || order.some(name => !Object.hasOwn(icons, name))){
    throw new Error("検索アイコンの設定が変更されました。画面を開き直してください。");
  }
  const key_icon = Object.fromEntries(order.map(name => [name, icons[name]]));
  return {key:ENHANCEMENT_STORAGE_KEY, before, after:JSON.stringify({...data, key_icon})};
}

function bindSearchIconOrder(container, onChange){
  let dragged;
  let marked;
  const item = "[data-search-icon-order]";
  const handle = "[data-search-icon-drag]";
  function clear(){
    marked?.removeAttribute("data-search-icon-drop");
    marked = null;
  }
  function endDrag(){
    clear();
    dragged?.classList.remove("search_icon_dragging");
    dragged = null;
  }
  function targetFor(event){
    const target = event.target.closest(item);
    return dragged && target?.parentElement === container && target !== dragged ? target : null;
  }
  function beforeTarget(event, target){
    const bounds = target.getBoundingClientRect();
    return event.clientX < bounds.left + bounds.width / 2;
  }

  container.addEventListener("dragstart", event => {
    const source = event.target.closest(handle);
    if(!source) return;
    dragged = source.closest(item);
    if(!dragged){
      event.preventDefault();
      return;
    }
    dragged.classList.add("search_icon_dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", dragged.dataset.searchIconOrder);
  });
  container.addEventListener("dragover", event => {
    clear();
    const target = targetFor(event);
    if(!target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    target.dataset.searchIconDrop = beforeTarget(event, target) ? "before" : "after";
    marked = target;
  });
  container.addEventListener("dragleave", event => {
    if(!container.contains(event.relatedTarget)) clear();
  });
  container.addEventListener("drop", event => {
    const target = targetFor(event);
    if(!target) return;
    event.preventDefault();
    if(beforeTarget(event, target)) target.before(dragged);
    else target.after(dragged);
    endDrag();
    onChange?.();
  });
  container.addEventListener("dragend", endDrag);
  container.addEventListener("keydown", event => {
    const source = event.target.closest(handle);
    const current = source?.closest(item);
    if(!current || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    const items = [...container.querySelectorAll(item)];
    const left = event.key === "ArrowLeft";
    const target = items[items.indexOf(current) + (left ? -1 : 1)];
    if(!target) return;
    if(left) target.before(current);
    else target.after(current);
    source.focus();
    onChange?.();
  });
}

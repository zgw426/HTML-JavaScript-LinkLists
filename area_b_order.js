const AREA_B_ORDER_STORAGE_KEY = "HTML-JavaScript-LinkLists.areaBOrder";
const AREA_B_OTHER_OPEN_STORAGE_KEY = "HTML-JavaScript-LinkLists.areaBOtherOpen";

function readAreaBOrder(){
  try {
    const order = JSON.parse(storage.getItem(AREA_B_ORDER_STORAGE_KEY));
    return Array.isArray(order) ? order : [];
  } catch {
    return [];
  }
}

function orderAreaBLinks(items, getLinkId){
  const ranks = new Map();
  for(const id of readAreaBOrder()){
    if(!ranks.has(id)) ranks.set(id, ranks.size);
  }
  return [...items].sort((a, b) =>
    (ranks.get(getLinkId(a)) ?? ranks.size) - (ranks.get(getLinkId(b)) ?? ranks.size)
  );
}

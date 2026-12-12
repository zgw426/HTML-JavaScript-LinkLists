const LINK_BACKGROUND_IMAGES_STORAGE_KEY = "HTML-JavaScript-LinkLists.backgroundImages";
let savedBackgroundSource = null;
let savedBackgroundImages = new Map();
const backgroundImageUrls = new Map();

function isBackgroundSvg(svg){
  if(typeof svg !== "string" || /[\uD800-\uDFFF]/u.test(svg)) return false;
  const document = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = document.documentElement;
  return root.localName === "svg" && root.namespaceURI === "http://www.w3.org/2000/svg"
    && !document.querySelector("parsererror");
}

function validBackgroundImages(images){
  return Array.isArray(images) && images.every(image => image && isLinkBackgroundName(image.name) && isBackgroundSvg(image.svg))
    && new Set(images.map(image => image.name)).size === images.length;
}

function readBackgroundImages(raw){
  try {
    const images = JSON.parse(raw ?? "[]");
    if(Array.isArray(images)) return new Map(images.filter(image => image && isLinkBackgroundName(image.name)
      && typeof image.svg === "string").map(({name, svg}) => [name, svg]));
  } catch {
    // Older backups may contain no saved images.
  }
  return new Map();
}

function backgroundImageEntries(images){
  return [...images].map(([name, svg]) => ({name, svg}));
}

function mergeBackgroundImages(raw, images){
  if(!images.length) return raw;
  const saved = readBackgroundImages(raw);
  for(const {name, svg} of images) saved.set(name, svg);
  return JSON.stringify(backgroundImageEntries(saved));
}

function linkBackgroundSource(name){
  const raw = storage.getItem(LINK_BACKGROUND_IMAGES_STORAGE_KEY);
  if(savedBackgroundSource !== raw){
    for(const url of backgroundImageUrls.values()) URL.revokeObjectURL(url);
    backgroundImageUrls.clear();
    savedBackgroundSource = raw;
    savedBackgroundImages = readBackgroundImages(raw);
  }
  if(!savedBackgroundImages.has(name)) return linkBackgroundPath(name);
  if(!backgroundImageUrls.has(name)){
    const source = new Blob([savedBackgroundImages.get(name)], {type:"image/svg+xml"});
    backgroundImageUrls.set(name, URL.createObjectURL(source));
  }
  return backgroundImageUrls.get(name);
}

async function collectBackgroundImages(names){
  const saved = readBackgroundImages(storage.getItem(LINK_BACKGROUND_IMAGES_STORAGE_KEY));
  const sources = await Promise.all([...new Set(names.filter(isLinkBackgroundName))].map(async name => {
    if(saved.has(name)) return [name, saved.get(name)];
    if(location.protocol !== "file:"){
      try {
        const response = await fetch(linkBackgroundPath(name));
        if(response.ok){
          const svg = await response.text();
          if(isBackgroundSvg(svg)) return [name, svg];
        }
      } catch {
        // Fall back to bundled SVG data or a file picked by the user.
      }
    }
    return [name, bundledBackgroundSvgs.get(name)];
  }));
  const images = new Map(sources.filter(([, svg]) => svg));
  const missing = sources.filter(([, svg]) => !svg).map(([name]) => name);
  if(!missing.length) return images;

  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "バックアップに含める背景画像");
  dialog.innerHTML = `<form method="dialog">
    <p>次の背景画像を読み込むには、元のSVGファイルを選んでください。</p>
    <p data-missing-backgrounds></p>
    <label>SVGファイル <input type="file" accept=".svg,image/svg+xml" multiple></label>
    <p data-background-file-status role="status"></p>
    <button type="submit" value="cancel">取消</button>
    <button type="submit" value="export">出力を続ける</button>
    </form>`;
  const remaining = new Set(missing);
  const missingLabel = dialog.querySelector("[data-missing-backgrounds]");
  const fileInput = dialog.querySelector("input");
  const status = dialog.querySelector("[data-background-file-status]");
  const proceed = dialog.querySelector('[value="export"]');
  function showRemaining(){
    missingLabel.textContent = [...remaining].join("、");
    status.textContent = remaining.size ? "未選択の画像はファイル名だけを出力します。" : "すべての背景画像を含めて出力できます。";
  }
  showRemaining();
  fileInput.addEventListener("change", async () => {
    proceed.disabled = fileInput.disabled = true;
    try {
      for(const file of fileInput.files){
        if(!remaining.has(file.name)) continue;
        const svg = await file.text();
        if(!isBackgroundSvg(svg)) continue;
        images.set(file.name, svg);
        remaining.delete(file.name);
      }
      showRemaining();
    } catch(error) {
      status.textContent = "画像を読み込めませんでした。 " + error.message;
    } finally {
      proceed.disabled = fileInput.disabled = false;
      fileInput.value = "";
    }
  });
  const action = await new Promise(resolve => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue);
    }, {once:true});
    document.body.appendChild(dialog);
    dialog.showModal();
  });
  if(action !== "export") throw new Error("背景画像の確認で出力を取り消しました。");
  return images;
}

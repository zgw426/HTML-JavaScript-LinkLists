const linkBackgroundChoices = new Map([
  ["", "背景なし"],
  ["blue-gray-diagonal.svg", "青灰色の斜線"],
  ["sage-gray-diagonal.svg", "緑灰色の斜線"],
  ["blue-lavender-diagonal.svg", "水色と薄紫の斜線"],
  ["paper-dashes.svg", "生成りの短い横線"],
  ["mist-dots.svg", "淡い水色のドット"],
  ["seigaiha.svg", "青海波"],
  ["shippo.svg", "七宝"],
  ["asanoha.svg", "麻の葉"],
  ["ichimatsu.svg", "市松"]
]);

function renderLinkBackgroundChoices(current, focusCurrent = false){
  return [...linkBackgroundChoices].map(([name, label]) => `
    <button type="button" data-background-choice="${name}" aria-pressed="${name === current}" ${focusCurrent && name === current ? "autofocus" : ""}>
      ${name ? `<img src="background/${name}" alt="">` : '<span class="link_background_blank" aria-hidden="true"></span>'}
      <span>${label}</span>
    </button>`).join("");
}

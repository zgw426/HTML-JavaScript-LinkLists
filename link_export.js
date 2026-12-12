function serializeLinkExport(linkData, mode, indentation, backgroundImages){
  const {background} = linkData.info;
  const info = {...linkData.info, background:isLinkBackgroundName(background) ? background : ""};
  const exported = {...linkData, info, iconNames:linkIcons.collectIconNames([linkData])};
  if(backgroundImages?.has(background)) exported.backgroundImage = {name:background, svg:backgroundImages.get(background)};
  if(mode === "encrypted" || mode === "plain"){
    return JSON.stringify(exported, null, indentation);
  }
  return JSON.stringify(exported, (key, value) => {
    if(key === "accounts" || key === "accountId" || key === "password" || key === "encryptedAccounts"){
      return undefined;
    }
    return value;
  }, indentation);
}

function requestAccountExportMode({title = "JSON出力の設定", description = "", allowSkip = false} = {}){
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", title);
  dialog.innerHTML = `
    <form method="dialog">
      <h3 hidden></h3>
      <p class="link_export_description" hidden></p>
      <fieldset><legend>アカウント情報（ID・パスワード・説明）</legend>
        <label><input type="radio" name="accountMode" value="omit" ${allowSkip ? "" : "checked"}>含めない</label><br>
        <label><input type="radio" name="accountMode" value="encrypted" ${allowSkip ? "checked" : ""}>暗号化して含める</label><br>
        <label><input type="radio" name="accountMode" value="plain">平文で含める</label>
      </fieldset>
      <p>平文ファイルに含まれるパスワードは、そのファイルを開ける人が読めます。</p>
      <button type="submit" value="cancel">キャンセル</button>
      ${allowSkip ? '<button type="submit" value="skip">バックアップせず削除</button>' : ""}
      <button type="submit" value="export">${allowSkip ? "JSONを出力して削除" : "出力"}</button>
    </form>`;
  const form = dialog.querySelector("form");
  if(description){
    const heading = form.querySelector("h3");
    heading.textContent = title;
    heading.hidden = false;
    const note = form.querySelector(".link_export_description");
    note.textContent = description;
    note.hidden = false;
  }
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      const action = dialog.returnValue;
      const mode = action === "export" ? form.elements.accountMode.value : action === "skip" ? "skip" : null;
      dialog.remove();
      resolve(mode);
    }, {once:true});
    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

async function chooseAccountExport(exportData){
  const mode = await requestAccountExportMode();
  if(!mode) return;
  try {
    await exportData(mode);
  } catch(error) {
    alert("JSONを出力できませんでした。\n" + error.message);
  }
}

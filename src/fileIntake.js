// 讀進使用者自己的 PDF：整個視窗都可拖放，或用角落的「載入 PDF」選檔；檔案只留在瀏覽器記憶體。
// 由 src/main.js 的 bindControls 呼叫一次；拿到檔案後交回 onFile，非 PDF 交回 onReject。
// 這裡沒有手感數值。

const isPdf = (file) => /\.pdf$/i.test(file.name) || file.type === "application/pdf";

export function bindFileIntake({ dropZone, input, onFile, onReject }) {
  // dragenter／dragleave 會在每個子元素各觸發一次，用深度計數才知道游標是否真的離開視窗。
  let dragDepth = 0;
  const setOver = (over) => dropZone.classList.toggle("is-file-over", over);

  window.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepth += 1;
    setOver(true);
  });
  window.addEventListener("dragover", (e) => {
    if (dragDepth > 0) e.preventDefault();
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setOver(false);
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    setOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (isPdf(file)) onFile(file);
    else onReject();
  });
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    await onFile(file);
    // 清掉選取值，之後再選同一個檔案仍會觸發 change。
    input.value = "";
  });
}

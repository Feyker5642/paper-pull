// 放大細讀燈箱：用原生 2D 畫布高解析重畫當前頁，完全不經過 WebGL。
// 由 src/main.js 建立；雙擊紙張、按 Z 或點角落「放大」開啟，換頁時 main 呼叫 refresh()。
// 放大寬度在 src/paperConfig.js 的 RENDER.zoomCssWidth。
import { padPageNo } from "./pdfExtract.js";

export function createZoomView({ modal, label, canvas, prev, next, close, renderer, getState, beforeOpen }) {
  const isOpen = () => !modal.hidden;

  async function refresh() {
    if (!isOpen()) return;
    const { fileName, currentPage, totalPages } = getState();
    label.textContent = `${fileName} · ${padPageNo(currentPage, totalPages)} / ${padPageNo(totalPages, totalPages)}`;
    prev.disabled = currentPage <= 1;
    next.disabled = currentPage >= totalPages;
    await renderer.renderZoomCanvas(currentPage, canvas);
  }

  function open() {
    if (!renderer.doc) return;
    beforeOpen();
    modal.hidden = false;
    refresh();
  }

  function shut() {
    modal.hidden = true;
  }

  close.addEventListener("click", shut);
  // 點燈箱空白處（不是工具列或紙面）也能關閉。
  modal.addEventListener("click", (e) => {
    if (e.target === modal) shut();
  });

  return {
    open,
    close: shut,
    refresh,
    toggle: () => (isOpen() ? shut() : open()),
    get isOpen() { return isOpen(); },
  };
}

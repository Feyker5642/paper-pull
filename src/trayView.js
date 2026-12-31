// 已抽出頁面的下載卡清單：先插卡（帶現成縮圖），PDF 打包好再補上下載連結與檔案大小。
// 由 src/main.js 建立；卡片逐張增刪而不整批重畫，飛行中的卡片才不會被打斷。
// 縮圖寬度 THUMB_CSS_WIDTH 要與 styles-tray.css 的 .tray-thumb 寬度一致。
import { formatByteSize } from "./pdfExtract.js";

const THUMB_CSS_WIDTH = 32;
const DOWNLOAD_SVG =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8.25M4.75 7.75 8 11l3.25-3.25M3 13.25h10"/></svg>';

// 把一份位元組當成檔案交給瀏覽器下載（合併 PDF 用）。
export function saveBytes(bytes, fileName) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function createTray({ section, list, foot, mergeBtn, onChange }) {
  const items = [];
  const cards = new Map();

  function sync() {
    section.hidden = items.length === 0;
    foot.hidden = items.length < 2;
    if (items.length >= 2) mergeBtn.textContent = `合併已抽出 ${items.length} 頁 (.pdf) ↓`;
    onChange?.();
  }

  function buildCard(entry, aspect) {
    const el = document.createElement("li");
    el.className = "tray-card";
    el.innerHTML = `
      <canvas class="tray-thumb" role="img"></canvas>
      <div class="tray-info"><span class="tray-title"></span><span class="tray-meta"></span></div>
      <div class="tray-card-actions">
        <button type="button" class="rm-btn" aria-label="移出清單" title="移出">×</button>
        <a class="dl-btn" aria-label="下載單頁 PDF" title="下載單頁 PDF" aria-disabled="true">${DOWNLOAD_SVG}</a>
      </div>`;
    const thumb = el.querySelector(".tray-thumb");
    const dpr = Math.max(2, window.devicePixelRatio || 1);
    thumb.width = Math.round(THUMB_CSS_WIDTH * dpr);
    thumb.height = Math.round(thumb.width / aspect);
    thumb.setAttribute("aria-label", `第 ${entry.pageNo} 頁縮圖`);
    // 縮圖先佔位但不可見，等飛行的紙落到這個框才顯現。
    thumb.style.visibility = "hidden";
    el.querySelector(".tray-title").textContent = entry.fileName;
    el.querySelector(".tray-meta").textContent = entry.sizeLabel;
    el.querySelector(".rm-btn").addEventListener("click", () => remove(entry.id));
    return { el, thumb };
  }

  // drawThumb(canvas)：由呼叫端把該頁畫到縮圖畫布上。
  function add(entry, aspect, drawThumb) {
    const card = buildCard(entry, aspect);
    drawThumb(card.thumb);
    items.unshift(entry);
    cards.set(entry.id, card);
    list.prepend(card.el);
    sync();
    return card;
  }

  function finalize(id, bytes) {
    const entry = items.find((e) => e.id === id);
    const card = cards.get(id);
    if (!entry || !card) return;
    entry.blobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    entry.sizeLabel = `1 page · ${formatByteSize(bytes.byteLength)}`;
    const link = card.el.querySelector(".dl-btn");
    link.href = entry.blobUrl;
    link.download = entry.fileName;
    link.removeAttribute("aria-disabled");
    card.el.querySelector(".tray-meta").textContent = entry.sizeLabel;
  }

  function remove(id) {
    const index = items.findIndex((e) => e.id === id);
    if (index < 0) return;
    const [entry] = items.splice(index, 1);
    if (entry.blobUrl) URL.revokeObjectURL(entry.blobUrl);
    cards.get(id)?.el.remove();
    cards.delete(id);
    sync();
  }

  function clear() {
    [...items].forEach((entry) => remove(entry.id));
  }

  return { items, add, finalize, remove, clear, pages: () => new Set(items.map((e) => e.pageNo)) };
}

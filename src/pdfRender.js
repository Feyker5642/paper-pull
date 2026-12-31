// PDF 頁面渲染與快取（pdfjs-dist 本地 worker，零外部 CDN）：每頁直接產出與螢幕物理像素 1:1 的畫布。
// 由 src/main.js 呼叫；產出的畫布同時給 DOM 靜止層貼上與 WebGL 當貼圖，不再經過 PNG 編解碼。
// 貼圖寬度上限、快取頁數、放大倍率在 src/paperConfig.js 的 RENDER；紙色在 PAPER.tintHex。
import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PAPER, RENDER } from "./paperConfig.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

// 不支援 device-pixel-content-box 的瀏覽器（Safari）用四捨五入近似。
export function measureDeviceSize(el) {
  const rect = el.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  return { w: Math.round(rect.width * dpr), h: Math.round(rect.height * dpr) };
}

// 回報元素內容區「精確的整數物理像素」；縮放或換螢幕時也會重新回報。
export function observeDeviceSize(el, onSize) {
  const observer = new ResizeObserver((entries) => {
    const box = entries[0].devicePixelContentBoxSize?.[0];
    const size = box ? { w: box.inlineSize, h: box.blockSize } : measureDeviceSize(el);
    if (size.w > 0 && size.h > 0) onSize(size.w, size.h);
  });
  try {
    observer.observe(el, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(el);
  }
  return () => observer.disconnect();
}

function releaseCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

export class PdfRenderer {
  constructor() {
    this.doc = null;
    this.rawBytes = null;
    this.pageCount = 0;
    this.aspectRatio = 148 / 210;
    this.target = { w: 0, h: 0 };
    this.epoch = 0;
    this.cache = new Map();
    this.pending = new Map();
  }

  async load(arrayBuffer) {
    this.dispose();
    // 保存一份乾淨副本供 pdf-lib 無損拆頁；pdfjs 會 transfer 傳入的 buffer。
    const masterCopy = new Uint8Array(arrayBuffer.slice(0));
    const renderCopy = new Uint8Array(arrayBuffer.slice(0));
    const doc = await pdfjsLib.getDocument({ data: renderCopy, useSystemFonts: true }).promise;
    this.doc = doc;
    this.rawBytes = masterCopy;
    this.pageCount = doc.numPages;
    const vp = (await doc.getPage(1)).getViewport({ scale: 1 });
    this.aspectRatio = vp.width / vp.height;
    return { pageCount: this.pageCount, aspectRatio: this.aspectRatio };
  }

  #dropCache() {
    this.epoch += 1;
    this.cache.forEach(releaseCanvas);
    this.cache.clear();
    this.pending.clear();
  }

  dispose() {
    this.#dropCache();
    if (this.doc) {
      this.doc.destroy().catch(() => {});
      this.doc = null;
    }
    this.rawBytes = null;
    this.pageCount = 0;
  }

  // 設定紙張的物理像素尺寸；有變才清快取並回傳 true。超寬螢幕鎖上限防手機 VRAM 爆掉。
  setTarget(devW, devH) {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const cap = coarse ? RENDER.maxWidthMobile : RENDER.maxWidthDesktop;
    const k = Math.min(1, cap / devW);
    const w = Math.round(devW * k);
    const h = Math.round(devH * k);
    if (w === this.target.w && h === this.target.h) return false;
    this.target = { w, h };
    this.#dropCache();
    return true;
  }

  // 同步取已渲染好的頁面畫布；沒有就回 null（呼叫端據此決定能不能立刻翻頁）。
  peek(pageNo) {
    const canvas = this.cache.get(pageNo);
    if (!canvas) return null;
    this.cache.delete(pageNo);
    this.cache.set(pageNo, canvas);
    return canvas;
  }

  getPageCanvas(pageNo) {
    if (!this.doc || !this.target.w) return Promise.reject(new Error("尚未載入 PDF"));
    const cached = this.peek(pageNo);
    if (cached) return Promise.resolve(cached);
    if (this.pending.has(pageNo)) return this.pending.get(pageNo);
    const epoch = this.epoch;
    const promise = this.#paint(pageNo, this.target.w, this.target.h).then((canvas) => {
      // 渲染途中尺寸或文件換了：結果照樣回傳給當初的呼叫者，但不進快取以免蓋掉新尺寸的頁面。
      if (epoch !== this.epoch) return canvas;
      this.pending.delete(pageNo);
      this.cache.set(pageNo, canvas);
      if (this.cache.size > RENDER.cachePages) {
        const [oldest, stale] = this.cache.entries().next().value;
        this.cache.delete(oldest);
        releaseCanvas(stale);
      }
      return canvas;
    }, (err) => {
      if (epoch === this.epoch) this.pending.delete(pageNo);
      throw err;
    });
    this.pending.set(pageNo, promise);
    return promise;
  }

  // 預先渲染鄰頁；回傳的 Promise 在全部完成後結束（失敗的頁面略過）。
  prewarmAround(pageNo) {
    if (!this.doc) return Promise.resolve();
    const neighbors = [pageNo + 1, pageNo - 1, pageNo + 2].filter((p) => p >= 1 && p <= this.pageCount);
    return Promise.all(neighbors.map((p) => this.getPageCanvas(p).catch(() => null)));
  }

  // 用已快取的頁面畫布縮成縮圖，不必為了一張小圖再跑一次 PDF 渲染。
  drawThumb(pageNo, target) {
    const source = this.cache.get(pageNo);
    if (!source) return false;
    const ctx = target.getContext("2d", { alpha: false });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, target.width, target.height);
    return true;
  }

  async renderZoomCanvas(pageNo, targetCanvas) {
    if (!this.doc) return;
    const page = await this.doc.getPage(pageNo);
    const baseVp = page.getViewport({ scale: 1 });
    const dpr = Math.max(window.devicePixelRatio || 1, 2);
    const vp = page.getViewport({ scale: (RENDER.zoomCssWidth / baseVp.width) * dpr });
    targetCanvas.width = Math.round(vp.width);
    targetCanvas.height = Math.round(vp.height);
    const ctx = targetCanvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  }

  async #paint(pageNo, w, h) {
    const page = await this.doc.getPage(pageNo);
    const base = page.getViewport({ scale: 1 });
    const fit = Math.min(w / base.width, h / base.height);
    // 版面比例與輸出倍率分開（PDF.js 建議做法）：1 個輸出像素剛好對 1 個螢幕物理像素。
    const out = window.devicePixelRatio || 1;
    const viewport = page.getViewport({ scale: fit / out });
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    const ox = Math.round((w - base.width * fit) / 2);
    const oy = Math.round((h - base.height * fit) / 2);
    await page.render({ canvasContext: ctx, viewport, transform: [out, 0, 0, out, ox, oy] }).promise;
    // 把暖紙白直接乘進點陣：DOM 顯示與 WebGL 貼圖讀的是同一批像素，交接時不可能偏色。
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = PAPER.tintHex;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    return canvas;
  }
}

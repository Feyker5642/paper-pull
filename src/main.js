// Paper Pull 輕量總控：載入 PDF、換頁、抽出、放大、快捷鍵與拖放；紙張互動本身交給 paperStage。
// 由 index.html 載入；組裝 pdfRender（頁面畫布）、paperStage（手勢＋WebGL）、flipLanding、trayView、pageTabs。
// 提示文字在下方 HINTS；手感數值一律在 src/paperConfig.js。
import { bindFileIntake } from "./fileIntake.js";
import { createWheelTurner } from "./gestureMachine.js";
import { playFlip, sheetScreenRect } from "./flipLanding.js";
import { createPageTabs } from "./pageTabs.js";
import { createPaperStage } from "./paperStage.js";
import { buildBundleFilename, buildExtractFilename, extractSinglePageBytes, mergeSelectedPagesBytes, padPageNo } from "./pdfExtract.js";
import { PdfRenderer, measureDeviceSize, observeDeviceSize } from "./pdfRender.js";
import { createTray, saveBytes } from "./trayView.js";
import { createZoomView } from "./zoomView.js";

const DEFAULT_SAMPLE_URL = "./sample-field-spec.pdf";
const DEFAULT_SAMPLE_NAME = "Feyker Spec 01.pdf";
const HINTS = {
  idle: "← 左右輕滑翻書 · 按住半秒捏緊抽出 →",
  holding: "手指捏緊蓄力中…",
  armed: "已捏緊離疊 · 向外拉出 ↓",
  pull: "拉出中 →",
  "pull-ready": "放開抽出 ↓",
  turn: "翻書中",
  "turn-ready": "放開翻頁",
  "first-page": "已是第 1 頁 · 按住半秒可抽出",
};

const $ = (id) => document.getElementById(id);
const dom = {
  dropZone: $("drop-zone"), fileInput: $("pdf-file-input"), btnSample: $("btn-sample"), statusBanner: $("status-banner"),
  stack: $("paper-stack"), thickness: $("stack-thickness"), tabs: $("page-tabs"), activeSheet: $("active-sheet"),
  domWrap: $("dom-wrap"), currCanvas: $("sheet-canvas-curr"), underCanvas: $("under-canvas"), underEmpty: $("under-empty"),
  glCanvas: $("paper-gl"), earLayer: $("ear-layer"), activeEar: $("active-ear"), loading: $("sheet-loading"),
  docName: $("doc-name"), counter: $("page-counter"), pullHintBtn: $("btn-pull-now"), pullHint: $("pull-hint"),
  btnPrev: $("btn-prev"), btnNext: $("btn-next"), btnZoom: $("btn-zoom"),
  traySection: $("tray-section"), trayList: $("tray-list"), trayFoot: $("tray-foot"),
  btnMergeAll: $("btn-merge-all"), btnClearTray: $("btn-clear-tray"),
  zoomModal: $("zoom-modal"), zoomLabel: $("zoom-label"), zoomCanvas: $("zoom-canvas"),
  zoomPrev: $("zoom-prev"), zoomNext: $("zoom-next"), zoomPull: $("zoom-pull"), zoomClose: $("zoom-close"),
};

const renderer = new PdfRenderer();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wheel = createWheelTurner();
const state = { fileName: DEFAULT_SAMPLE_NAME, currentPage: 1, totalPages: 0, isCustomFile: false, renderToken: 0, dev: { w: 0, h: 0 } };

const refreshTabs = () => tabs.render(state.currentPage, state.totalPages, tray.pages());
const tray = createTray({
  section: dom.traySection, list: dom.trayList, foot: dom.trayFoot, mergeBtn: dom.btnMergeAll,
  onChange: () => state.totalPages && refreshTabs(),
});
const tabs = createPageTabs({ nav: dom.tabs, ear: dom.activeEar, onGo: (page) => goToPage(page), isBusy: () => stage.busy });
const stage = createPaperStage({
  els: { stack: dom.stack, sheet: dom.activeSheet, domWrap: dom.domWrap, glCanvas: dom.glCanvas, earLayer: dom.earLayer },
  pages: {
    current: () => state.currentPage,
    total: () => state.totalPages,
    canvas: (pageNo) => renderer.peek(pageNo),
    devSize: () => state.dev,
  },
  on: {
    turn: (dir) => showPage(state.currentPage + dir),
    extract: (matrix) => extractCurrentPage(matrix),
    tap: (pointerType) => {
      // 手機沒有懸停，輕點紙面用來開合右側紙耳。
      if (pointerType === "touch") dom.stack.dataset.tabsOpen = dom.stack.dataset.tabsOpen === "true" ? "false" : "true";
    },
    hint: (kind) => {
      dom.pullHint.textContent = HINTS[kind] || HINTS.idle;
      dom.pullHintBtn.classList.toggle("is-ready", kind.endsWith("ready") || kind === "armed");
      if (kind !== "idle") dom.stack.dataset.tabsOpen = "false";
    },
  },
  reducedMotion,
});
const zoom = createZoomView({
  modal: dom.zoomModal, label: dom.zoomLabel, canvas: dom.zoomCanvas, prev: dom.zoomPrev, next: dom.zoomNext, close: dom.zoomClose,
  renderer, getState: () => state, beforeOpen: () => stage.flush(),
});

function showError(msg) {
  dom.statusBanner.textContent = msg;
  dom.statusBanner.hidden = !msg;
}

function blit(target, source) {
  if (target.width !== source.width || target.height !== source.height) {
    target.width = source.width;
    target.height = source.height;
  }
  target.getContext("2d", { alpha: false }).drawImage(source, 0, 0);
}

function updateMeta() {
  const { currentPage, totalPages } = state;
  dom.docName.textContent = state.fileName;
  dom.counter.textContent = `${padPageNo(currentPage, totalPages)} / ${padPageNo(totalPages, totalPages)}`;
  dom.btnPrev.disabled = currentPage <= 1;
  dom.btnNext.disabled = currentPage >= totalPages;
  dom.btnSample.hidden = !state.isCustomFile;
  // 底下還剩幾張就多厚：一路翻或抽下去，看得出紙疊真的變薄。
  const below = totalPages - currentPage;
  const depth = below <= 0 ? 0 : Math.min(10, 1.5 + below * 1.3);
  dom.stack.style.setProperty("--stack-depth", `${depth.toFixed(1)}px`);
}

async function updateUnderSheet(page, token) {
  const next = page < state.totalPages ? page + 1 : 0;
  dom.underEmpty.hidden = next !== 0;
  dom.underCanvas.hidden = next === 0;
  if (!next) return;
  const canvas = renderer.peek(next) || await renderer.getPageCanvas(next).catch(() => null);
  if (canvas && token === state.renderToken) blit(dom.underCanvas, canvas);
}

// 換頁核心：頁面已在快取時整段同步完成（翻頁動畫收尾靠這點做到無閃交接），否則等渲染。
async function showPage(targetPage) {
  if (!state.totalPages) return;
  const page = Math.max(1, Math.min(state.totalPages, targetPage));
  const token = ++state.renderToken;
  state.currentPage = page;
  updateMeta();
  refreshTabs();
  const canvas = renderer.peek(page) || await renderer.getPageCanvas(page).catch(() => null);
  if (!canvas || token !== state.renderToken) return;
  blit(dom.currCanvas, canvas);
  dom.loading.hidden = true;
  updateUnderSheet(page, token);
  renderer.prewarmAround(page);
  stage.prewarmSoon();
  zoom.refresh();
}

function goToPage(targetPage) {
  stage.flush();
  return showPage(targetPage);
}

// 方向鍵、微鍵、滾輪：相鄰頁優先播放捲曲翻頁；動畫播到一半又按，就直接收尾並換頁。
function stepPage(dir) {
  const target = state.currentPage + dir;
  if (target < 1 || target > state.totalPages) return;
  if (!zoom.isOpen && stage.animateTurn(dir)) return;
  stage.flush();
  showPage(state.currentPage + dir);
}

// 抽出不等 pdf-lib：先插卡、量落點、起飛，下載連結與檔案大小打包好再補。
function extractCurrentPage(matrix = null) {
  if (!renderer.rawBytes || !state.totalPages) return;
  stage.flush();
  const pageNo = state.currentPage;
  const source = renderer.peek(pageNo);
  const bytes = renderer.rawBytes;
  const entry = {
    id: `${pageNo}-${Date.now()}`, pageNo, blobUrl: null, sizeLabel: "1 page · …",
    fileName: buildExtractFilename(state.fileName, pageNo, state.totalPages),
  };
  const card = tray.add(entry, renderer.aspectRatio, (thumb) => renderer.drawThumb(pageNo, thumb));
  const first = sheetScreenRect(dom.activeSheet.getBoundingClientRect(), matrix);
  showPage(pageNo < state.totalPages ? pageNo + 1 : pageNo);
  playFlip({ source, first, thumb: card.thumb, card: card.el, reduced: reducedMotion });
  extractSinglePageBytes(bytes, pageNo - 1)
    .then((single) => tray.finalize(entry.id, single))
    .catch((err) => {
      tray.remove(entry.id);
      showError(`抽出第 ${pageNo} 頁失敗：${err.message || err}`);
    });
}

async function mergeAndDownloadExtracted() {
  if (tray.items.length < 2 || !renderer.rawBytes) return;
  const pageNums = [...tray.items].reverse().map((e) => e.pageNo);
  const bytes = await mergeSelectedPagesBytes(renderer.rawBytes, pageNums.map((n) => n - 1));
  saveBytes(bytes, buildBundleFilename(state.fileName, pageNums));
}

// 紙張的物理像素尺寸變了（視窗縮放、換螢幕、瀏覽器縮放）：頁面重畫成新的 1:1 尺寸。
function onDeviceSize(w, h) {
  const changed = renderer.setTarget(w, h);
  state.dev = { w, h };
  stage.flush();
  stage.layout();
  if (changed) showPage(state.currentPage);
}

async function loadPdfBuffer(arrayBuffer, fileName, isCustom) {
  showError("");
  stage.flush();
  dom.loading.hidden = false;
  tray.clear();
  try {
    const info = await renderer.load(arrayBuffer);
    Object.assign(state, { fileName, totalPages: info.pageCount, isCustomFile: isCustom });
    const safeAspect = Math.max(0.55, Math.min(1.5, info.aspectRatio));
    document.documentElement.style.setProperty("--sheet-aspect", safeAspect.toFixed(4));
    const size = measureDeviceSize(dom.currCanvas);
    renderer.setTarget(size.w, size.h);
    state.dev = size;
    stage.layout();
    await showPage(1);
  } catch (err) {
    dom.loading.hidden = true;
    const isPassword = /password/i.test(String(err?.name || err?.message));
    showError(isPassword
      ? "這份 PDF 有密碼保護，本工具不破解加密檔案；請先以系統檢視器解鎖後再拖入。"
      : `無法讀取此 PDF（請確認檔案未損毀）：${err?.message || err}`);
  }
}

async function loadFromUrl(url, displayName, isCustom = false) {
  dom.loading.hidden = false;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`載入檔案失敗（HTTP ${res.status}）`);
  await loadPdfBuffer(await res.arrayBuffer(), displayName, isCustom);
}

function onKeydown(e) {
  if (e.key === "Tab") document.documentElement.classList.add("kb-intent");
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key === "Escape") zoom.close();
  if (!["ArrowLeft", "ArrowRight", "e", "z"].includes(key)) return;
  e.preventDefault();
  if (key === "ArrowLeft") stepPage(-1);
  if (key === "ArrowRight") stepPage(1);
  if (key === "e") { zoom.close(); extractCurrentPage(); }
  if (key === "z") zoom.toggle();
}

function bindControls() {
  dom.btnPrev.addEventListener("click", () => stepPage(-1));
  dom.btnNext.addEventListener("click", () => stepPage(1));
  dom.pullHintBtn.addEventListener("click", () => extractCurrentPage());
  dom.btnZoom.addEventListener("click", zoom.open);
  dom.activeSheet.addEventListener("dblclick", zoom.open);
  dom.btnMergeAll.addEventListener("click", mergeAndDownloadExtracted);
  dom.btnClearTray.addEventListener("click", () => tray.clear());
  dom.btnSample.addEventListener("click", () => loadFromUrl(DEFAULT_SAMPLE_URL, DEFAULT_SAMPLE_NAME, false));
  dom.zoomPrev.addEventListener("click", () => stepPage(-1));
  dom.zoomNext.addEventListener("click", () => stepPage(1));
  dom.zoomPull.addEventListener("click", () => { zoom.close(); extractCurrentPage(); });
  dom.tabs.addEventListener("pointerenter", () => stage.setTabScrub(true));
  dom.tabs.addEventListener("pointerleave", () => stage.setTabScrub(false));
  // 水平滾輪／觸控板雙指只翻頁，永遠不會抽出；攔下水平捲動以免觸發瀏覽器的上一頁手勢。
  dom.stack.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    const dir = wheel.feed({ deltaX: e.deltaX, deltaY: e.deltaY, t: e.timeStamp });
    if (dir) stepPage(dir);
  }, { passive: false });
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("pointerdown", () => document.documentElement.classList.remove("kb-intent"), true);
  window.addEventListener("resize", () => stage.layout());
  bindFileIntake({
    dropZone: dom.dropZone, input: dom.fileInput,
    onFile: async (file) => loadPdfBuffer(await file.arrayBuffer(), file.name, true),
    onReject: () => showError("請拖放 .pdf 檔案。"),
  });
}

async function boot() {
  bindControls();
  observeDeviceSize(dom.currCanvas, onDeviceSize);
  // 驗收與除錯用的唯讀狀態窗口（不影響任何行為）。
  window.__paperPull = { stats: () => ({ ...stage.stats(), page: state.currentPage, total: state.totalPages, dev: state.dev }) };
  const params = new URLSearchParams(window.location.search);
  const customSrc = params.get("src");
  if (customSrc && !/^[a-z]+:/i.test(customSrc) && !customSrc.startsWith("//")) {
    try {
      await loadFromUrl(customSrc, params.get("name") || customSrc.split("/").pop() || "document.pdf", true);
      return;
    } catch (err) {
      showError(`指定文件載入失敗，已切回範例手冊：${err.message}`);
    }
  }
  await loadFromUrl(DEFAULT_SAMPLE_URL, DEFAULT_SAMPLE_NAME, false);
}

boot();

// 純資料 PDF 無損拆頁與合併引擎：不碰 DOM，供瀏覽器與 Node 單元測試共用。
// 由 src/main.js 與 tests/pdf-extract.test.mjs 呼叫；完全依賴本地打包的 pdf-lib。
// 若需調整抽出檔名規則或檔案大小格式，於下方工具函式修改。
import { PDFDocument } from "pdf-lib";

export function stripPdfExtension(name) {
  return String(name || "document").replace(/\.pdf$/i, "").trim() || "document";
}

export function padPageNo(pageNo, totalPages = 99) {
  const width = Math.max(2, String(Math.max(1, totalPages)).length);
  return String(pageNo).padStart(width, "0");
}

export function buildExtractFilename(originalName, pageNo, totalPages) {
  const base = stripPdfExtension(originalName);
  return `${base} — ${padPageNo(pageNo, totalPages)}.pdf`;
}

export function buildBundleFilename(originalName, pageNumbers) {
  const base = stripPdfExtension(originalName);
  const tag = pageNumbers.length <= 4
    ? pageNumbers.map((n) => padPageNo(n, 99)).join("-")
    : `${pageNumbers.length}pages`;
  return `${base} — extracted-${tag}.pdf`;
}

export function formatByteSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export async function extractSinglePageBytes(sourceBytes, pageIndex0) {
  const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: false });
  const total = srcDoc.getPageCount();
  if (!Number.isInteger(pageIndex0) || pageIndex0 < 0 || pageIndex0 >= total) {
    throw new RangeError(`頁碼超出範圍：${pageIndex0 + 1} / ${total}`);
  }
  const outDoc = await PDFDocument.create();
  const [copied] = await outDoc.copyPages(srcDoc, [pageIndex0]);
  outDoc.addPage(copied);
  return outDoc.save();
}

export async function mergeSelectedPagesBytes(sourceBytes, pageIndices0) {
  if (!Array.isArray(pageIndices0) || pageIndices0.length === 0) {
    throw new Error("至少需要選取 1 頁才能合併");
  }
  const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: false });
  const total = srcDoc.getPageCount();
  for (const idx of pageIndices0) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= total) {
      throw new RangeError(`合併頁碼超出範圍：${idx + 1} / ${total}`);
    }
  }
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, pageIndices0);
  copied.forEach((page) => outDoc.addPage(page));
  return outDoc.save();
}

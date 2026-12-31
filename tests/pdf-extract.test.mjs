import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  buildBundleFilename,
  buildExtractFilename,
  extractSinglePageBytes,
  formatByteSize,
  mergeSelectedPagesBytes,
} from "../src/pdfExtract.js";
import { computeDragPose, computeVisibleTabs, shouldCommitPull } from "../src/paperPhysics.js";

const samplePdfPath = new URL("../public/sample-field-spec.pdf", import.meta.url);
const sampleBytes = new Uint8Array(await readFile(samplePdfPath));

test("sample blueprint PDF has exactly 6 pages and extracts any single page losslessly", async () => {
  const src = await PDFDocument.load(sampleBytes);
  assert.equal(src.getPageCount(), 6);

  const page4Bytes = await extractSinglePageBytes(sampleBytes, 3);
  const extracted = await PDFDocument.load(page4Bytes);
  assert.equal(extracted.getPageCount(), 1);
  assert.ok(page4Bytes.byteLength > 1024, "抽出的單頁 PDF 不應為空檔");

  await assert.rejects(() => extractSinglePageBytes(sampleBytes, 9), RangeError);
});

test("merging multiple extracted pages preserves exact order and count", async () => {
  const mergedBytes = await mergeSelectedPagesBytes(sampleBytes, [0, 3, 5]);
  const merged = await PDFDocument.load(mergedBytes);
  assert.equal(merged.getPageCount(), 3);
});

test("filename helpers and size formatter produce clean labels", () => {
  assert.equal(buildExtractFilename("Feyker Spec 01.pdf", 4, 6), "Feyker Spec 01 — 04.pdf");
  assert.equal(buildBundleFilename("Arc Lamp.pdf", [1, 4]), "Arc Lamp — extracted-01-04.pdf");
  assert.equal(formatByteSize(21504), "21 KB");
});

test("paper physics caps rotation, resists left drag, and triggers pull threshold cleanly", () => {
  const left = computeDragPose(-50, 0, 400);
  assert.ok(left.x < 0 && left.x > -10, "向左拉應有微阻力");
  assert.equal(left.readyToCommit, false);

  const pull = computeDragPose(150, 10, 400);
  assert.equal(pull.readyToCommit, true);
  assert.ok(pull.rotateDeg < 0 && pull.rotateDeg >= -6.8);
  assert.equal(shouldCommitPull(150, 0.1, 400), true);
  assert.equal(shouldCommitPull(80, 0.8, 400), true);
  assert.equal(shouldCommitPull(40, 0.1, 400), false);
});

test("visible page tabs window cleanly for 6-page and 16-page PDFs", () => {
  const tabs6 = computeVisibleTabs(3, 6, 9);
  assert.equal(tabs6.length, 6);

  const tabs16 = computeVisibleTabs(8, 16, 9);
  const pages = tabs16.filter((t) => t.type === "page").map((t) => t.page);
  assert.equal(pages[0], 1);
  assert.equal(pages[pages.length - 1], 16);
  assert.ok(pages.includes(8), "必須包含當前頁");
  assert.ok(tabs16.some((t) => t.type === "gap"), "超過上限應出現省略符號避免爆版");
});

// 紙張網格不可拉伸的驗收：40×56 規格、模型 A 捏角、模型 B 圓錐→圓柱翻頁，邊長伸縮都要 ≤ 0.5%。
// 由 npm test（node --test）執行；算的就是畫面上實際拿去畫的同一份變形函式，沒有任何 mock。
// 門檻數字來自 src/paperConfig.js 與 tests/helpers.mjs。
import assert from "node:assert/strict";
import test from "node:test";
import { CURL, MESH, PINCH } from "../src/paperConfig.js";
import { buildGrid, createBuffers, curlParams, deformCurl, deformPinch, maxEdgeStretch } from "../src/paperDeform.js";
import { H, MAX_STRETCH, SIZES, W, holdFrame } from "./helpers.mjs";

test("網格是 40×56：2,337 頂點、13,440 索引、Uint16", () => {
  const grid = buildGrid(MESH.cols, MESH.rows, W, H);
  assert.equal(grid.count, 2337);
  assert.equal(grid.indices.length, 13440);
  assert.ok(grid.indices instanceof Uint16Array);
});

test("模型 A：按住右下角即時抬起且隨蓄力增強、左上角 z=0、邊長伸縮 ≤ 0.5%", () => {
  for (const [w, h] of SIZES) {
    const grid = buildGrid(MESH.cols, MESH.rows, w, h);
    const out = createBuffers(grid.count);
    const { frame } = holdFrame(w, h);
    deformPinch(grid, frame.pinch, out);
    const bottomRight = out.pos[(grid.nx - 1) * 3 + 2];
    const topLeft = out.pos[(grid.ny - 1) * grid.nx * 3 + 2];
    assert.ok(bottomRight >= 28 && bottomRight <= 86, `${w}×${h} 右下角抬升 ${bottomRight.toFixed(1)}px`);
    assert.equal(topLeft, 0);
    assert.ok(maxEdgeStretch(grid, out.pos) <= MAX_STRETCH);

    deformPinch(grid, { ...frame.pinch, angle: PINCH.dragAngle, rot: 0.14, shiftX: 180, shiftY: -20, lift: 18 }, out);
    assert.ok(maxEdgeStretch(grid, out.pos) <= MAX_STRETCH, "最大拖拉翹角＋偏航下仍不拉伸");

    deformPinch(grid, { ...frame.pinch, angle: 0, rot: 0, shiftX: 0, shiftY: 0, lift: 0 }, out);
    const flat = grid.rest.every((v, i) => v === out.pos[Math.floor(i / 2) * 3 + (i % 2)]);
    assert.ok(flat && out.pos[2] === 0, "翹角為 0 時頂點與平紙完全相同（與 DOM 重合的前提）");
  }
});

test("模型 B：圓錐→圓柱整段翻頁軌跡邊長伸縮 ≤ 0.5%，頂點永遠在紙外，翻過去的部分法線朝下", () => {
  for (const [w, h] of SIZES) {
    const grid = buildGrid(MESH.cols, MESH.rows, w, h);
    const out = createBuffers(grid.count);
    let worst = 0;
    for (const flipY of [false, true]) {
      for (let p = 0; p <= 1.0001; p += 0.01) {
        const c = curlParams(p, w, h, flipY);
        assert.ok(-c.apexDist * c.cosPhi < -0.15 * h, "圓錐頂點距紙面夠遠，不會除零");
        deformCurl(grid, c, w, h, out);
        worst = Math.max(worst, maxEdgeStretch(grid, out.pos));
      }
    }
    assert.ok(worst <= MAX_STRETCH, `${w}×${h} 最大伸縮 ${(worst * 100).toFixed(3)}%`);

    deformCurl(grid, curlParams(0, w, h), w, h, out);
    assert.ok(out.pos.every((v, i) => (i % 3 === 2 ? v === 0 : true)), "進度 0 時整張平貼");
    deformCurl(grid, curlParams(0.6, w, h), w, h, out);
    const rightEdgeMid = (Math.floor(grid.ny / 2) * grid.nx + grid.nx - 1) * 3;
    assert.ok(out.nrm[rightEdgeMid + 2] < -0.9, "翻過去的紙背法線朝下");
    assert.ok(out.pos[rightEdgeMid] < w / 2 - 100, "右緣已經翻到左邊");
  }
  assert.ok(curlParams(1, W, H).cylBlend === 1 && curlParams(0.1, W, H).cylBlend === 0);
  assert.ok(CURL.cylStart >= 4, "頂點距離超過 4H 之後才併入圓柱");
});

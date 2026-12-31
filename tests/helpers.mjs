// 兩份測試檔共用的紙張尺寸、伸縮率上限，以及「按住右下角若干秒」的模擬小工具。
// 誰呼叫：gesture-and-physics.test.mjs、paper-mesh.test.mjs（檔名不含 .test，不會被當成測試執行）。
// 伸縮率上限 0.5% 是規格書的驗收標準；要換測試用紙張尺寸改 SIZES。
import { createPaperSim } from "../src/paperSim.js";

export const W = 392;
export const H = 556;
export const MAX_STRETCH = 0.005;
export const SIZES = [[392, 556], [312, 443], [556, 392]];

export function holdFrame(w, h, seconds = 0.7) {
  const sim = createPaperSim();
  sim.begin({ W: w, H: h, gx: w / 2 - 10, gy: -h / 2 + 12 });
  let frame;
  for (let i = 0; i < seconds * 60; i += 1) frame = sim.step(1 / 60);
  return { sim, frame };
}

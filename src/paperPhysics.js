// 純函式物理工具：二階阻尼彈簧、翻頁／抽出門檻、姿態矩陣、無 WebGL 時的 2D 姿態與紙耳視窗。
// 由 src/paperSim.js、src/gestureMachine.js、src/paperStage.js、src/pageTabs.js 呼叫；兩份測試都會驗。
// 門檻與彈簧數值在 src/paperConfig.js（GESTURE／SPRING）；本檔底部 2D 姿態只給降級模式用。
import { GESTURE } from "./paperConfig.js";

const MAX_ROTATE_DEG = 6.8;

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// 半隱式 Euler 並切成 ≤1/120 秒小步：掉幀時彈簧也不會爆衝。
export function stepSpring(state, target, k, zeta, dt) {
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  const c = 2 * zeta * Math.sqrt(k);
  for (let i = 0; i < steps; i += 1) {
    state.v += (k * (target - state.x) - c * state.v) * h;
    state.x += state.v * h;
  }
  return state;
}

export function shouldCommitPull(dx, velocityX, sheetWidth) {
  const safeWidth = Math.max(220, sheetWidth || 360);
  if (dx >= safeWidth * GESTURE.pullCommitRatio) return true;
  return dx >= safeWidth * GESTURE.pullFlickRatio && velocityX >= GESTURE.pullFlick;
}

// dir = +1 往左翻下一頁、-1 左緣往右掀回上一頁；甩動也必須朝正確方向才算。
export function shouldCommitTurn(dx, velocityX, sheetWidth, dir) {
  const safeWidth = Math.max(220, sheetWidth || 360);
  const along = -dir * dx;
  if (along <= 0) return false;
  return along >= safeWidth * GESTURE.turnCommitRatio || -dir * velocityX >= GESTURE.turnFlick;
}

// 把紙身姿態（繞抓點旋轉＋平移＋抬升放大）換成 CSS matrix，原點在紙中心、y 朝下。
// pose = { tx, ty, rot, pivotX, pivotY, scale }，其中 ty、pivotY、rot 是 y 朝上的物理座標。
export function poseToMatrix(pose) {
  const s = pose.scale || 1;
  const th = -pose.rot;
  const cos = Math.cos(th);
  const sin = Math.sin(th);
  const gx = pose.pivotX;
  const gy = -pose.pivotY;
  return {
    a: s * cos,
    b: s * sin,
    c: -s * sin,
    d: s * cos,
    e: s * (gx - (cos * gx - sin * gy) + pose.tx),
    f: s * (gy - (sin * gx + cos * gy) - pose.ty),
    deg: (th * 180) / Math.PI,
    scale: s,
  };
}

export function matrixCss(m) {
  return `matrix(${m.a.toFixed(5)}, ${m.b.toFixed(5)}, ${m.c.toFixed(5)}, ${m.d.toFixed(5)}, ${m.e.toFixed(2)}, ${m.f.toFixed(2)})`;
}

// 降級模式（無 WebGL 或 prefers-reduced-motion）用的 2D 姿態：向左只有微阻力，向右流暢拉開。
export function computeDragPose(dx, dy, sheetWidth) {
  const safeWidth = Math.max(220, sheetWidth || 360);
  const effectiveX = dx < 0 ? dx * 0.14 : dx;
  const effectiveY = clamp(dy * 0.18, -26, 26);
  const progress = clamp(effectiveX / (safeWidth * 0.72), 0, 1.35);
  const rotateDeg = clamp(-effectiveX * 0.015, -MAX_ROTATE_DEG, 1.2);
  return {
    x: Number(effectiveX.toFixed(2)),
    y: Number(effectiveY.toFixed(2)),
    rotateDeg: Number(rotateDeg.toFixed(2)),
    progress: Number(progress.toFixed(3)),
    readyToCommit: effectiveX >= safeWidth * GESTURE.pullCommitRatio,
  };
}

// 超過 10 頁時以滑動視窗顯示鄰近標籤，避免 16 頁或 80 頁 PDF 右側標籤擠成一團。
export function computeVisibleTabs(currentPage1, totalPages, maxTabs = 9) {
  if (totalPages <= maxTabs) {
    return Array.from({ length: totalPages }, (_, i) => ({ type: "page", page: i + 1 }));
  }
  const items = [];
  const innerSlots = maxTabs - 2;
  let start = Math.max(2, currentPage1 - Math.floor(innerSlots / 2));
  let end = start + innerSlots - 1;
  if (end >= totalPages) {
    end = totalPages - 1;
    start = Math.max(2, end - innerSlots + 1);
  }
  items.push({ type: "page", page: 1 });
  if (start > 2) items.push({ type: "gap", id: "gap-start" });
  for (let p = start; p <= end; p += 1) {
    items.push({ type: "page", page: p });
  }
  if (end < totalPages - 1) items.push({ type: "gap", id: "gap-end" });
  items.push({ type: "page", page: totalPages });
  return items;
}

// 不可拉伸紙張幾何：40×56 網格、模型 A（捏角圓弧＋切平面）、模型 B（Hong-Card-Chen 圓錐→圓柱捲曲）。
// 由 src/paperWebGL.js 每幀呼叫算頂點，tests/gesture-and-physics.test.mjs 用同一份函式驗邊長伸縮率。
// 手感數值都在 src/paperConfig.js（PINCH／CURL）；本檔只放公式。
import { CURL } from "./paperConfig.js";

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function axis(n, size, skirt) {
  const out = skirt ? [-size / 2 - skirt] : [];
  for (let i = 0; i <= n; i += 1) out.push(-size / 2 + (size * i) / n);
  if (skirt) out.push(size / 2 + skirt);
  return out;
}

// 原點在紙中心、+y 朝上、單位 CSS px；skirt 是陰影網格往外多長的一圈（半影落腳處）。
export function buildGrid(cols, rows, W, H, skirt = 0) {
  const xs = axis(cols, W, skirt);
  const ys = axis(rows, H, skirt);
  const nx = xs.length;
  const ny = ys.length;
  const rest = new Float32Array(nx * ny * 2);
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      rest[(j * nx + i) * 2] = xs[i];
      rest[(j * nx + i) * 2 + 1] = ys[j];
    }
  }
  const indices = new Uint16Array((nx - 1) * (ny - 1) * 6);
  let k = 0;
  for (let j = 0; j < ny - 1; j += 1) {
    for (let i = 0; i < nx - 1; i += 1) {
      const a = j * nx + i;
      indices.set([a, a + 1, a + nx + 1, a, a + nx + 1, a + nx], k);
      k += 6;
    }
  }
  return { rest, indices, nx, ny, count: nx * ny };
}

export function createBuffers(count) {
  return { pos: new Float32Array(count * 3), nrm: new Float32Array(count * 3), aux: new Float32Array(count * 2) };
}

// 模型 A：折線以內貼桌，折線帶走精確圓弧，過帶後維持筆直切面；弧長處處守恆所以不會像橡膠。
// p = { hx, hy, dx, dy, band, angle, pivotX, pivotY, rot, shiftX, shiftY, lift }
export function deformPinch(grid, p, out) {
  const { rest, count } = grid;
  const bent = p.angle > 1e-4;
  const R = bent ? p.band / p.angle : 0;
  const cr = Math.cos(p.rot);
  const sr = Math.sin(p.rot);
  const sigma = p.band * 0.22;
  for (let i = 0; i < count; i += 1) {
    let x = rest[i * 2];
    let y = rest[i * 2 + 1];
    let z = 0;
    let nx = 0;
    let ny = 0;
    let nz = 1;
    let fold = 0;
    let tension = 0;
    const rx = x - p.hx;
    const ry = y - p.hy;
    const s = rx * p.dx + ry * p.dy;
    if (bent && s > 0) {
      const w = -rx * p.dy + ry * p.dx;
      const a = Math.min(s, p.band) / R;
      const over = Math.max(0, s - p.band);
      const u = R * Math.sin(a) + over * Math.cos(a);
      z = R * (1 - Math.cos(a)) + over * Math.sin(a);
      x = p.hx + u * p.dx - w * p.dy;
      y = p.hy + u * p.dy + w * p.dx;
      nx = -Math.sin(a) * p.dx;
      ny = -Math.sin(a) * p.dy;
      nz = Math.cos(a);
      // 捏角的折線帶又寬又緩，自遮蔽只給三成，否則整片翹角會灰成一塊。
      if (s < p.band) fold = 0.3 * Math.sin((a / p.angle) * Math.PI);
      // 對角張力線：脊線兩側一亮一暗的反對稱輪廓，不挖洞只給極淡明暗。
      const g = w / sigma;
      tension = 2.33 * g * Math.exp(-g * g) * smoothstep(0, p.band, s) * Math.min(1, p.angle / 0.24);
    }
    const qx = x - p.pivotX;
    const qy = y - p.pivotY;
    out.pos[i * 3] = p.pivotX + cr * qx - sr * qy + p.shiftX;
    out.pos[i * 3 + 1] = p.pivotY + sr * qx + cr * qy + p.shiftY;
    out.pos[i * 3 + 2] = z + p.lift;
    if (out.nrm) {
      out.nrm[i * 3] = cr * nx - sr * ny;
      out.nrm[i * 3 + 1] = sr * nx + cr * ny;
      out.nrm[i * 3 + 2] = nz;
    }
    if (out.aux) {
      out.aux[i * 2] = fold;
      out.aux[i * 2 + 1] = tension;
    }
  }
}

// 翻頁進度 0→1 對應的折線位置、傾角、圓錐頂點距離與圓柱混合比。
export function curlParams(progress, W, H, flipY = false) {
  const p = clamp(progress, 0, 1);
  const phi = CURL.tiltStart * (1 - smoothstep(0, CURL.tiltEnd, p));
  const radius = clamp(CURL.radiusRatio * W, CURL.radiusMin, CURL.radiusMax);
  const apexDist = H * (CURL.apexNear + CURL.apexGrow * p * p);
  const sinG = Math.min(0.7071, radius / (apexDist + 0.5 * H));
  return {
    foldX: W * (1 - CURL.travel * p),
    sinPhi: Math.sin(phi),
    cosPhi: Math.cos(phi),
    apexDist,
    sinG,
    cosG: Math.sqrt(1 - sinG * sinG),
    radius,
    cylBlend: smoothstep(CURL.cylStart * H, CURL.cylEnd * H, apexDist),
    fade: 1 - smoothstep(CURL.fadeStart, 1, p),
    flipY,
  };
}

// 折脊暗帶集中在紙剛離開桌面的那一側（接觸處最暗），捲到頂之後就沒有遮蔽。
const foldShade = (beta) => (beta < Math.PI ? Math.sin(beta) * (1 - (0.75 * beta) / Math.PI) : 0);

// 圓錐區：頂點在紙外，紙面每點到頂點距離 R 恆大於 0；過了 β=π 改走切平面保持剛體無拉伸。
function conePoint(bx, by, c, o) {
  const ax = c.foldX - c.apexDist * c.sinPhi;
  const ay = -c.apexDist * c.cosPhi;
  const rx = bx - ax;
  const ry = by - ay;
  const ru = rx * c.sinPhi + ry * c.cosPhi;
  const rv = rx * c.cosPhi - ry * c.sinPhi;
  const phi = Math.atan2(rv, ru);
  if (phi <= 0) return false;
  const R = Math.hypot(ru, rv);
  const sg = c.sinG;
  const cg = c.cosG;
  const beta = phi / sg;
  const b = Math.min(beta, Math.PI);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const tR = [sg * sb, cg * cg + sg * sg * cb, cg * sg * (1 - cb)];
  const tP = [cb, -sg * sb, cg * sb];
  let lx = R * tR[0];
  let ly = R * tR[1];
  let lz = R * tR[2];
  if (beta > Math.PI) {
    const d = phi - Math.PI * sg;
    const cd = Math.cos(d);
    const sd = Math.sin(d);
    lx = R * (cd * tR[0] + sd * tP[0]);
    ly = R * (cd * tR[1] + sd * tP[1]);
    lz = R * (cd * tR[2] + sd * tP[2]);
  }
  const mx = tP[1] * tR[2] - tP[2] * tR[1];
  const my = tP[2] * tR[0] - tP[0] * tR[2];
  o.x = ax + lx * c.cosPhi + ly * c.sinPhi;
  o.y = ay - lx * c.sinPhi + ly * c.cosPhi;
  o.z = lz;
  o.nx = mx * c.cosPhi + my * c.sinPhi;
  o.ny = -mx * c.sinPhi + my * c.cosPhi;
  o.nz = tP[0] * tR[1] - tP[1] * tR[0];
  o.fold = foldShade(beta);
  return true;
}

// 圓柱區：頂點拉到很遠時的極限形狀，沒有頂點所以沒有大數相減的精度問題。
function cylPoint(bx, by, c, o) {
  const rx = bx - c.foldX;
  const s = rx * c.cosPhi - by * c.sinPhi;
  if (s <= 0) return false;
  const w = rx * c.sinPhi + by * c.cosPhi;
  const r = c.radius;
  const a = Math.min(s / r, Math.PI);
  const u = s < Math.PI * r ? r * Math.sin(a) : -(s - Math.PI * r);
  o.x = c.foldX + u * c.cosPhi + w * c.sinPhi;
  o.y = -u * c.sinPhi + w * c.cosPhi;
  o.z = r * (1 - Math.cos(a));
  o.nx = -Math.sin(a) * c.cosPhi;
  o.ny = Math.sin(a) * c.sinPhi;
  o.nz = Math.cos(a);
  o.fold = foldShade(s / r);
  return true;
}

const flatPoint = (bx, by, o) => Object.assign(o, { x: bx, y: by, z: 0, nx: 0, ny: 0, nz: 1, fold: 0 });
const A = {};
const B = {};

// 模型 B：c 來自 curlParams；flipY 代表從上半部抓（頂點改在紙上方，整個形狀上下鏡射）。
export function deformCurl(grid, c, W, H, out) {
  const { rest, count } = grid;
  const t = c.cylBlend;
  for (let i = 0; i < count; i += 1) {
    const bx = rest[i * 2] + W / 2;
    const by = c.flipY ? H / 2 - rest[i * 2 + 1] : rest[i * 2 + 1] + H / 2;
    if (t < 1 && !conePoint(bx, by, c, A)) flatPoint(bx, by, A);
    if (t > 0 && !cylPoint(bx, by, c, B)) flatPoint(bx, by, B);
    const P = t <= 0 ? A : B;
    if (t > 0 && t < 1) {
      for (const k of ["x", "y", "z", "nx", "ny", "nz", "fold"]) B[k] = A[k] + (B[k] - A[k]) * t;
    }
    out.pos[i * 3] = P.x - W / 2;
    out.pos[i * 3 + 1] = c.flipY ? H / 2 - P.y : P.y - H / 2;
    out.pos[i * 3 + 2] = P.z;
    if (out.nrm) {
      const len = Math.hypot(P.nx, P.ny, P.nz) || 1;
      out.nrm[i * 3] = P.nx / len;
      out.nrm[i * 3 + 1] = ((c.flipY ? -1 : 1) * P.ny) / len;
      out.nrm[i * 3 + 2] = P.nz / len;
    }
    if (out.aux) {
      out.aux[i * 2] = P.fold;
      out.aux[i * 2 + 1] = 0;
    }
  }
}

// 驗收用：所有三角形邊（橫、直、斜）變形後長度相對原長的最大偏差比例。
export function maxEdgeStretch(grid, pos) {
  const { rest, nx, ny } = grid;
  let worst = 0;
  const len = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  const base = (a, b) => Math.hypot(rest[a * 2] - rest[b * 2], rest[a * 2 + 1] - rest[b * 2 + 1]);
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const a = j * nx + i;
      const pairs = [];
      if (i < nx - 1) pairs.push(a + 1);
      if (j < ny - 1) pairs.push(a + nx);
      if (i < nx - 1 && j < ny - 1) pairs.push(a + nx + 1);
      for (const b of pairs) worst = Math.max(worst, Math.abs(len(a, b) / base(a, b) - 1));
    }
  }
  return worst;
}

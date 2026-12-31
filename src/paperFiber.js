// 開機烘焙一張 256×256 可無縫平鋪的道林紙纖維貼圖（RG＝纖維法線、B＝吸墨濃淡），零外部圖檔。
// 由 src/paperWebGL.js 建立與 context 恢復時上傳；在 CPU 以雙精度算，各家 GPU 結果一致。
// 纖維長寬比改下方 LAYERS 的格數；擾動強度在 src/paperConfig.js 的 PAPER.fiberStrength。

const fract = (v) => v - Math.floor(v);

// Dave Hoskins「Hash without Sine」（MIT）：不用 sin，避免不同裝置出現條紋。
function hash12(x, y) {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}

// 格點座標對週期取餘數，所以貼圖左右、上下邊界能無縫相接。
function tileNoise(u, v, px, py, seed) {
  const x = u * px;
  const y = v * py;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const h = (i, j) => hash12(((i % px) + px) % px + seed * 17.13, ((j % py) + py) % py + seed * 31.7);
  const top = h(ix, iy) + (h(ix + 1, iy) - h(ix, iy)) * sx;
  const bot = h(ix, iy + 1) + (h(ix + 1, iy + 1) - h(ix, iy + 1)) * sx;
  return top + (bot - top) * sy;
}

// [橫向格數, 縱向格數, 權重]：前兩層是拉長的木漿纖維（一橫一直交錯），後兩層是均勻紙齒微粒。
// 長纖維權重合計不超過一半：再高的話側光下會連成一條條髮絲紋，像拉絲金屬而不是紙。
const LAYERS = [[24, 150, 0.24], [130, 22, 0.2], [56, 56, 0.32], [112, 112, 0.24]];

function heightField(size) {
  const h = new Float32Array(size * size);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      let sum = 0;
      LAYERS.forEach(([px, py, w], n) => { sum += w * tileNoise(i / size, j / size, px, py, n + 1); });
      h[j * size + i] = sum;
    }
  }
  return h;
}

export function bakeFiberTexture(size = 256) {
  const h = heightField(size);
  const at = (i, j) => h[((j + size) % size) * size + ((i + size) % size)];
  const gx = new Float32Array(size * size);
  const gy = new Float32Array(size * size);
  let sumSq = 0;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      // Sobel 3×3 梯度：比單純相鄰差分平滑，不會把雜訊顆粒放大成砂紙。
      const x = at(i + 1, j - 1) + 2 * at(i + 1, j) + at(i + 1, j + 1) - at(i - 1, j - 1) - 2 * at(i - 1, j) - at(i - 1, j + 1);
      const y = at(i - 1, j + 1) + 2 * at(i, j + 1) + at(i + 1, j + 1) - at(i - 1, j - 1) - 2 * at(i, j - 1) - at(i + 1, j - 1);
      gx[j * size + i] = x;
      gy[j * size + i] = y;
      sumSq += x * x + y * y;
    }
  }
  const norm = 1 / (2.5 * Math.sqrt(sumSq / (2 * size * size)) || 1);
  const out = new Uint8Array(size * size * 4);
  for (let k = 0; k < size * size; k += 1) {
    const i = k % size;
    const j = Math.floor(k / size);
    const nx = Math.max(-1, Math.min(1, -gx[k] * norm));
    const ny = Math.max(-1, Math.min(1, -gy[k] * norm));
    const mottle = 0.6 * tileNoise(i / size, j / size, 6, 6, 9) + 0.4 * tileNoise(i / size, j / size, 13, 13, 11);
    out[k * 4] = Math.round((nx * 0.5 + 0.5) * 255);
    out[k * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    out[k * 4 + 2] = Math.round(mottle * 255);
    out[k * 4 + 3] = 255;
  }
  return out;
}

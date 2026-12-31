// GLSL ES 1.00 著色器字串（WebGL1／WebGL2 通用）：紙面啞光材質與貼著曲面走的解析軟陰影。
// 由 src/paperWebGL.js 編譯；頂點位置已由 src/paperDeform.js 在 CPU 算好，這裡只做投影與上色。
// 材質強度由 uniform 傳入，數值在 src/paperConfig.js 的 PAPER／SHADOW。

// 透視與斜視位移都只跟抬升高度有關：z=0 時兩者都不作用，平紙與 DOM 畫布逐像素重合。
export const PAPER_VS = `
precision highp float;
attribute vec3 aPos;
attribute vec2 aRest;
attribute vec3 aNrm;
attribute vec2 aAux;
uniform vec2 uSize;
uniform vec2 uCenter;
uniform vec2 uCanvas;
uniform float uDpr;
uniform float uFocal;
uniform float uDepth;
uniform float uTilt;
varying vec2 vUv;
varying vec3 vNrm;
varying vec2 vAux;
void main() {
  vUv = aRest / uSize + 0.5;
  vNrm = aNrm;
  vAux = aAux;
  float persp = uFocal / max(1.0, uFocal - aPos.z);
  vec2 dev = uCenter + (aPos.xy * persp + vec2(0.0, aPos.z * uTilt)) * uDpr;
  gl_Position = vec4(dev / uCanvas * 2.0 - 1.0, -aPos.z / uDepth, 1.0);
}`;

// Fujii 改良 Oren-Nayar（公開公式）：只有漫射、沒有鏡面項，所以不會出現游標亮斑或塑膠油光。
// uFlatGain 把平紙亮度歸一成 1；纖維法線只在紙面傾斜時才介入，平貼閱讀時等於原圖。
export const PAPER_FS = `
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uFiber;
uniform vec2 uSize;
uniform vec3 uLight;
uniform vec3 uBack;
uniform float uRough;
uniform float uFlatGain;
uniform float uAmbient;
uniform float uFiberAmt;
uniform float uFiberTile;
uniform float uBleed;
uniform float uAoFront;
uniform float uAoBack;
uniform float uTension;
uniform float uEdge;
uniform float uAlpha;
varying vec2 vUv;
varying vec3 vNrm;
varying vec2 vAux;

float fujii(vec3 N, vec3 L, vec3 V, float r) {
  float ndl = max(dot(N, L), 0.0);
  float ndv = max(dot(N, V), 0.0);
  float s = dot(L, V) - ndl * ndv;
  float t = s <= 0.0 ? 1.0 : max(ndl, ndv);
  float A = 1.0 / (3.14159265 + r * (1.57079633 - 0.66666667));
  return 3.14159265 * ndl * (A + r * A * (s / max(t, 1e-4)));
}

void main() {
  bool front = gl_FrontFacing;
  // 背面一定要把法線翻過來，否則翻過去的紙背會全黑。
  vec3 N = normalize(front ? vNrm : -vNrm);
  vec4 fiber = texture2D(uFiber, vUv * uSize / uFiberTile);
  float tilt = smoothstep(0.003, 0.09, 1.0 - N.z);
  float amt = uFiberAmt * (front ? tilt : max(tilt, 0.35));
  N = normalize(N + vec3((fiber.xy * 2.0 - 1.0) * amt, 0.0));
  float lit = fujii(N, uLight, vec3(0.0, 0.0, 1.0), uRough) * uFlatGain;
  float shade = uAmbient + (1.0 - uAmbient) * lit;
  // 迎光面只准微亮，避免白紙過曝成一片死白。
  shade = shade > 1.0 ? 1.0 + (shade - 1.0) * 0.2 : shade;
  vec3 ink = texture2D(uTex, vUv, -0.4).rgb;
  vec3 base;
  if (front) {
    base = ink * (1.0 - uAoFront * vAux.x) * (1.0 + uTension * vAux.y);
  } else {
    // 從背面看同一個 UV 天生就是鏡像，所以直接取樣就是「鏡像透墨」；只讓深色墨跡微微壓暗。
    float dark = 1.0 - dot(ink, vec3(0.299, 0.587, 0.114));
    base = uBack * (1.0 - uBleed * dark) * (1.0 + (fiber.b - 0.5) * 0.036) * (1.0 - uAoBack * vAux.x);
  }
  float edge = min(min(vUv.x, 1.0 - vUv.x) * uSize.x, min(vUv.y, 1.0 - vUv.y) * uSize.y);
  base *= 1.0 - uEdge * (1.0 - smoothstep(0.0, 0.9, edge));
  gl_FragColor = vec4(base * shade * uAlpha, uAlpha);
}`;

// 陰影網格＝紙面網格外加一圈裙邊，跟著同一個變形壓平到桌面；深度固定在離桌 0.6px，
// 所以會落在桌面、底頁與同一張紙還貼桌的部分，但被抬起來的紙面本身擋掉。
export const SHADOW_VS = `
precision highp float;
attribute vec3 aPos;
attribute vec2 aRest;
uniform vec2 uCenter;
uniform vec2 uCanvas;
uniform vec2 uOffset;
uniform float uDpr;
uniform float uDepth;
uniform float uCast;
varying vec2 vRest;
varying float vZ;
void main() {
  vRest = aRest;
  vZ = aPos.z;
  vec2 p = aPos.xy + uCast * max(aPos.z, 0.0) * uOffset;
  vec2 dev = uCenter + p * uDpr;
  gl_Position = vec4(dev / uCanvas * 2.0 - 1.0, -0.6 / uDepth, 1.0);
}`;

// Evan Wallace（CC0）解析方框陰影：在「紙面座標」裡紙永遠是矩形，erf 直接給出高斯軟邊，
// 半影寬度與濃度再跟著該處抬升高度 vZ 變化；z=0 時陰影為零，所以平紙與 DOM 完全相同。
export const SHADOW_FS = `
precision highp float;
uniform vec2 uHalf;
uniform vec4 uAo;
uniform vec4 uCs;
uniform float uMaxSigma;
uniform float uCast;
uniform float uAlpha;
varying vec2 vRest;
varying float vZ;

vec4 erf4(vec4 x) {
  vec4 s = sign(x);
  vec4 a = abs(x);
  x = 1.0 + (0.278393 + (0.230389 + 0.078108 * (a * a)) * a) * a;
  x *= x;
  return s - s / (x * x);
}

float boxShadow(vec2 lo, vec2 hi, vec2 p, float sigma) {
  vec4 q = vec4(p - lo, hi - p);
  vec4 i = 0.5 + 0.5 * erf4(q * (0.70710678 / max(sigma, 0.5)));
  return i.x * i.y * i.z * i.w;
}

void main() {
  float z = max(vZ, 0.0);
  bool isCast = uCast > 0.5;
  vec4 k = isCast ? uCs : uAo;
  float sigma = min(k.z + k.w * z, uMaxSigma);
  float lifted = 1.0 - exp(-z / (isCast ? 9.0 : 3.5));
  float a = k.x * lifted / (1.0 + z / k.y) * boxShadow(-uHalf, uHalf, vRest, sigma) * uAlpha;
  gl_FragColor = vec4(vec3(0.059, 0.09, 0.165) * a, a);
}`;

// 單一真相來源：紙色、材質、彈簧、手勢門檻、陰影與翻頁軌跡的全部手感數值。
// 由 src 內所有 paper*／gesture*／pdfRender／flipLanding 模組與 tests 共同讀取。
// 要調手感只改這一檔；每個數值旁標了安全範圍，超出會回到橡膠／塑膠感。

export const PAPER = {
  tintHex: "#FCFBF9", // DOM 與 WebGL 共用的暖紙白（烘進頁面點陣，兩邊像素天生一致）
  backRgb: [247, 245, 240], // 紙背啞白 #F7F5F0
  roughness: 0.71, // Fujii Oren-Nayar 粗糙度 0.68–0.74；更低會泛塑膠光
  ambient: 0.72, // 環境光占比；低於 0.6 時翻起的紙背會暗成金屬／塑膠管
  light: [-0.36, 0.44, 0.82], // 左上桌燈方向
  fiberStrength: 0.07, // 纖維法線擾動 0.07–0.11；平貼時自動歸零不干擾細字，過強會像拉絲金屬
  fiberTilePx: 128, // 一張 256 纖維貼圖鋪多少 CSS px
  bleedInk: 0.045, // 紙背透墨 0.035–0.05
  foldAoBack: 0.26, // 折脊內側自遮蔽
  foldAoFront: 0.16, // 正面折角微暗，讓手指捏緊的張力更立體
  tensionShade: 0.11, // 對角張力明暗線，清楚區分「用力捏紙」與「輕滑翻書」
  edgeLine: 0.095, // 紙緣髮絲線
};

// viewTilt：像坐在桌前略微斜看，抬高 1px 的地方在畫面上往上移 0.32px；z=0 時完全沒有位移。
export const MESH = { cols: 40, rows: 56, shadowSkirt: 44, focal: 1800, depthRange: 700, viewTilt: 0.32 };

export const PINCH = {
  band: 0.26, // 折線帶寬占紙對角長 0.16–0.34
  holdAngle: 0.32, // 按下瞬間起手翹角 rad（零延遲觸覺）
  armedAngle: 0.52, // 按滿 0.62 秒蓄滿張力的翹角 rad（手感更明顯且仍維持不可拉伸）
  dragAngle: 0.56, // 拖拉最大翹角 rad
  cornerReach: 1.38, // 折線距角落＝band 的幾倍
  minStrength: 0.62, // 按在紙中央時的翹角比例
  nudge: 0.32, // 死區內游標微動對折線方向的影響
};

export const SPRING = {
  kPos: 240, // 位置剛性 s⁻²（180–380；低於 110 像果凍）
  kRot: 170,
  kPinch: 200,
  kFlatten: 520, // 鎖定翻頁時把捏角平順攤平
  kTurnDrag: 100, // 拖曳翻書時的柔和跟手剛性（像真紙空氣阻力，不生硬瞬跳）
  kTurn: 62, // 鬆手後自然翻書補間（約 750–850ms，優雅不閃眼也不拖尾）
  zeta: 0.88, // 阻尼比 0.78–1.05；低於 0.65 會像矽膠尺回晃
  zetaTurn: 1.0,
};

export const BODY = {
  rotMax: 0.14, // 慣性滯後偏航上限 rad
  rotStatic: 0.075, // 拉出越遠的靜態偏航
  rotArmed: 0.028, // 按滿 0.62 秒剛離疊時的細微鬆脫偏角
  lagGain: 0.0022, // 每 px 滯後量換多少偏航
  lagBend: 0.0035, // 每 px 滯後量加多少翹角
  pullBend: 0.08,
  liftArmed: 10, // 按滿 0.62 秒整張離疊微浮 px（讓人一眼就感覺「捏起來可以抽了」）
  liftBase: 9, // 抽出時整張抬升 px
  liftPull: 10,
  leftResist: 0.14, // 抽出模式反推回左邊的阻力（只會回彈，不會翻頁）
  yFollow: 0.3,
  yMax: 40,
};

export const CURL = {
  radiusRatio: 0.15, // 捲曲半徑占紙寬（太小時 40×56 網格的斜邊弦長誤差會破 0.5%）
  radiusMin: 36,
  radiusMax: 66,
  tiltStart: 0.5, // 起手折線傾角 rad（從抓的那一角先掀）
  tiltEnd: 0.74, // 進度到多少時折線轉正
  travel: 1.12, // 折線總行程占紙寬
  apexNear: 1.2, // 圓錐頂點起始距離（×H）；越小越像圓錐但靠頂點處半徑越小、誤差越大
  apexGrow: 30,
  cylStart: 14, // 頂點距離超過幾倍 H 才併入圓柱（太早併會讓兩種曲面差太多而拉伸紙面）
  cylEnd: 22,
  fadeStart: 0.84, // 翻過去後淡出的起點（延後讓整段翻書弧線更完整）
  dragSpan: 0.92, // 拖多少紙寬＝整頁翻完
  noTurnMax: 0.14, // 沒有上／下一頁時只給掀一點再回彈
  maxFlickVel: 2.4, // 鬆手甩動上限，防止翻書太快閃眼
};

export const GESTURE = {
  deadzone: { mouse: 10, touch: 14 },
  cone: { mouse: 1.25, touch: 1.3 }, // |dx| ≥ cone × |dy| 才鎖定水平意圖
  edgeZone: { mouse: 28, touch: 32 },
  holdExtractMs: 620, // 按住不放 0.62 秒即蓄滿張力解鎖抽出（不拖泥帶水、輕滑仍穩鎖翻書）
  holdingHintMs: 160, // 按超過 160ms 即提示正在捏緊蓄力
  turnCommitRatio: 0.22,
  turnFlick: 0.35, // px/ms（輕撥即可翻書）
  pullCommitRatio: 0.28,
  pullFlickRatio: 0.14,
  pullFlick: 0.48,
  staleMs: 90, // 停住超過這麼久再鬆手，不算甩動
  wheelThreshold: 90,
  wheelCooldownMs: 420,
  wheelIdleMs: 400,
};

export const SHADOW = {
  ao: 0.33, aoZ: 24, aoSigma: [2.4, 0.16], // 接觸影：用力捏住紙角時底影深淺更立體
  cast: 0.21, castZ: 110, castSigma: [6.8, 0.45], castMaxSigma: 30, // 投射影：抬越高越散
  offset: [0.3, -0.36], // 每抬 1px 陰影往右下偏多少
};

export const SETTLE = { frames: 3, z: 0.15, shift: 0.25, rot: 0.001, vel: 0.5 };

export const RENDER = {
  maxWidthDesktop: 2048,
  maxWidthMobile: 1536,
  cachePages: 8,
  zoomCssWidth: 960,
  bleed: { top: 110, bottom: 130, left: 260, right: 300 }, // WebGL 出血區 CSS px
};

export const FLIP = { ms: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", revealAt: 0.85 };

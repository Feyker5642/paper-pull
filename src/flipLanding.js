// 真實 FLIP 落地：抽出的紙從它在螢幕上的實際位置，等比縮小飛進下載卡的縮圖框（First→Last→Invert→Play）。
// 由 src/main.js 在抽出瞬間呼叫；computeFlipInvert／sheetScreenRect 是純函式，測試直接驗矩陣。
// 飛行時間、緩動與「最後 15% 行程才顯現縮圖」在 src/paperConfig.js 的 FLIP。
import { FLIP } from "./paperConfig.js";

// first＝紙張當下的中心與寬高；last＝縮圖框矩形。回傳把縮圖框「倒推」回紙張位置所需的位移與等比倍率。
export function computeFlipInvert(first, last) {
  return {
    dx: first.cx - (last.left + last.width / 2),
    dy: first.cy - (last.top + last.height / 2),
    scale: Math.min(first.width / last.width, first.height / last.height),
  };
}

// 紙張靜止矩形＋拖曳姿態矩陣（平移、旋轉、抬升放大）→ 鬆手那一刻的實際螢幕位置。
export function sheetScreenRect(rect, matrix) {
  const m = matrix || { e: 0, f: 0, scale: 1, deg: 0 };
  return {
    cx: rect.left + rect.width / 2 + m.e,
    cy: rect.top + rect.height / 2 + m.f,
    width: rect.width * m.scale,
    height: rect.height * m.scale,
    deg: m.deg,
  };
}

function makeGhost(source, last) {
  const ghost = document.createElement("canvas");
  ghost.className = "flip-ghost";
  ghost.width = source.width;
  ghost.height = source.height;
  ghost.getContext("2d", { alpha: false }).drawImage(source, 0, 0);
  Object.assign(ghost.style, {
    left: `${last.left}px`, top: `${last.top}px`, width: `${last.width}px`, height: `${last.height}px`,
  });
  document.body.appendChild(ghost);
  return ghost;
}

// source＝該頁畫布；first＝sheetScreenRect 的結果；thumb／card＝剛插進清單的縮圖與卡片。
export function playFlip({ source, first, thumb, card, reduced }) {
  const land = () => {
    thumb.style.visibility = "visible";
    card.classList.add("is-landed");
  };
  if (reduced || !source || typeof thumb.animate !== "function") {
    land();
    return Promise.resolve();
  }
  const last = thumb.getBoundingClientRect();
  const { dx, dy, scale } = computeFlipInvert(first, last);
  const ghost = makeGhost(source, last);
  // 緩動掛在整段動畫上，所以 offset 指的是「行程」而非時間：0.85＝飛完 85% 的距離。
  const timing = { duration: FLIP.ms, easing: FLIP.easing, fill: "both" };
  const late = [{ opacity: 0, offset: 0 }, { opacity: 0, offset: FLIP.revealAt }, { opacity: 1, offset: 1 }];
  const flight = ghost.animate([
    { transform: `translate3d(${dx}px, ${dy}px, 0) rotate(${first.deg}deg) scale(${scale})`, opacity: 1, offset: 0 },
    { opacity: 1, offset: FLIP.revealAt },
    { transform: "translate3d(0px, 0px, 0) rotate(0deg) scale(1)", opacity: 0, offset: 1 },
  ], timing);
  thumb.style.visibility = "visible";
  const reveals = [thumb, ...card.querySelectorAll(".tray-info, .tray-card-actions")].map((el) => el.animate(late, timing));
  return flight.finished.catch(() => {}).then(() => {
    land();
    reveals.forEach((a) => a.cancel());
    ghost.remove();
  });
}

// 右側紙耳索引：滑鼠移近才滑出，懸停片刻就跳頁；並同步「黏在活動紙上」那片紙耳的頁碼與高度。
// 由 src/main.js 建立，每次換頁或抽出後呼叫 render()。
// 懸停防抖時間 TAB_HOVER_MS 與一次最多顯示幾片 MAX_TABS 在下方常數。
import { padPageNo } from "./pdfExtract.js";
import { computeVisibleTabs } from "./paperPhysics.js";

const TAB_HOVER_MS = 95;
const MAX_TABS = 9;
const TABS_TOP_PX = 24;

export function createPageTabs({ nav, ear, onGo, isBusy }) {
  let hoverTimer = 0;
  const cancelHover = () => window.clearTimeout(hoverTimer);

  function buildTab(page, current, total, extracted) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "page-tab";
    if (page === current) btn.classList.add("is-active");
    if (extracted.has(page)) btn.classList.add("is-extracted");
    btn.dataset.page = String(page);
    btn.textContent = padPageNo(page, total);
    btn.setAttribute("aria-label", `跳至第 ${page} 頁`);
    btn.setAttribute("aria-current", page === current ? "page" : "false");
    btn.addEventListener("pointerenter", () => {
      cancelHover();
      // 正在拖紙時不准因為游標掃過紙耳而跳頁。
      if (page === current || isBusy()) return;
      hoverTimer = window.setTimeout(() => onGo(page), TAB_HOVER_MS);
    });
    btn.addEventListener("pointerleave", cancelHover);
    btn.addEventListener("click", () => {
      cancelHover();
      onGo(page);
    });
    return btn;
  }

  function render(current, total, extracted) {
    nav.innerHTML = "";
    computeVisibleTabs(current, total, MAX_TABS).forEach((entry) => {
      if (entry.type === "page") {
        nav.appendChild(buildTab(entry.page, current, total, extracted));
        return;
      }
      const gap = document.createElement("span");
      gap.className = "page-tab-gap";
      gap.textContent = "·";
      gap.setAttribute("aria-hidden", "true");
      nav.appendChild(gap);
    });
    const active = nav.querySelector(".page-tab.is-active");
    ear.textContent = padPageNo(current, total);
    if (active) ear.style.setProperty("--ear-top", `${TABS_TOP_PX + active.offsetTop}px`);
  }

  return { render, cancelHover };
}

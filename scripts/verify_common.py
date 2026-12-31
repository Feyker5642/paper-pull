# 驗收腳本共用工具：開頁等待、量紙張位置、截圖比對像素、拖曳、數 rAF 次數。
# 誰呼叫：verify_desktop.py、verify_variants.py（由 verify_v2.py 當入口，不單獨執行）。
# 要改網址或截圖輸出位置改 URL／OUT；INIT_JS 是塞進頁面數 requestAnimationFrame 與指標事件的探針。
import base64
import io
import json
import sys
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

URL = "http://localhost:4177/"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "verify-out")
OUT.mkdir(parents=True, exist_ok=True)
REPORT = {}

INIT_JS = """
(() => {
  // 獨立於 app 之外計數 requestAnimationFrame 呼叫，用來證明靜止時真的 0 rAF。
  window.__rafCount = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { window.__rafCount += 1; return raf(cb); };
  // 記錄 FLIP 飛行分身每一刻的位置（用 setInterval 取樣，不佔 rAF 計數）。
  window.__ghost = [];
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (!n.classList || !n.classList.contains('flip-ghost')) continue;
      const anim = n.getAnimations()[0];
      window.__ghostStart = anim ? anim.effect.getKeyframes()[0].transform : null;
      const timer = setInterval(() => {
        if (!n.isConnected) { clearInterval(timer); return; }
        const r = n.getBoundingClientRect();
        window.__ghost.push({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height, t: performance.now() });
      }, 4);
    }
  }).observe(document, { childList: true, subtree: true });
})();
"""


def watch(page, bucket):
    page.on("console", lambda m: bucket["console"].append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: bucket["console"].append(f"pageerror: {e}"))
    page.on("requestfailed", lambda r: bucket["http"].append(f"failed {r.url}"))
    page.on("response", lambda r: bucket["http"].append(f"{r.status} {r.url}") if r.status >= 400 else None)


def ready(page):
    page.wait_for_function("window.__paperPull && window.__paperPull.stats().total === 6 && document.getElementById('sheet-loading').hidden")
    page.wait_for_timeout(900)


def stats(page):
    return page.evaluate("window.__paperPull.stats()")


def sheet(page):
    return page.evaluate("(() => { const r = document.getElementById('active-sheet').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()")


def layers(page):
    return page.evaluate("({ dom: document.getElementById('dom-wrap').style.visibility || 'visible', gl: getComputedStyle(document.getElementById('paper-gl')).visibility })")


def shot(page, clip):
    return Image.open(io.BytesIO(page.screenshot(clip=clip))).convert("RGB")


def center_clip(s, size=200):
    return {"x": round(s["x"] + s["w"] / 2 - size / 2), "y": round(s["y"] + s["h"] / 2 - size / 2), "width": size, "height": size}


def diff(a, b):
    d = ImageChops.difference(a, b)
    mean_a, mean_b = ImageStat.Stat(a).mean, ImageStat.Stat(b).mean
    return {"mean_delta": [round(abs(x - y), 3) for x, y in zip(mean_a, mean_b)], "max_pixel_delta": max(hi for _, hi in d.getextrema())}


def drag(page, x0, y0, dx, dy=0, steps=14, pause=12):
    for i in range(1, steps + 1):
        page.mouse.move(x0 + dx * i / steps, y0 + dy * i / steps)
        page.wait_for_timeout(pause)


def settle(page, timeout=3000):
    page.wait_for_function("!window.__paperPull.stats().looping && window.__paperPull.stats().mode === 'idle'", timeout=timeout)
    page.wait_for_timeout(80)


def tray_count(page):
    return page.evaluate("document.querySelectorAll('.tray-card').length")


def raf_idle(page, ms=1000):
    a = page.evaluate("window.__rafCount")
    page.wait_for_timeout(ms)
    return page.evaluate("window.__rafCount") - a

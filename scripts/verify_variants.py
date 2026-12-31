# 其他環境的驗收：DPR 1.5／2 的像素對齊、390×844 手機觸控、prefers-reduced-motion 純 DOM 降級。
# 誰呼叫：verify_v2.py。截圖 06 在 mobile() 裡拍。
# 觸控用 CDP 的 Input.dispatchTouchEvent 送真的觸控事件，不是用滑鼠假裝。
from verify_common import *  # noqa: F401,F403


def dpr_identity(browser, dpr):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=dpr)
    ctx.add_init_script(INIT_JS)
    page = ctx.new_page()
    page.goto(URL)
    ready(page)
    s = sheet(page)
    cc = center_clip(s)
    rest = shot(page, cc)
    info = page.evaluate("(() => { const c = document.getElementById('sheet-canvas-curr'); const r = c.getBoundingClientRect(); return { canvas: [c.width, c.height], css_times_dpr: [r.width * devicePixelRatio, r.height * devicePixelRatio] }; })()")
    page.mouse.move(s["x"] + s["w"] - 14, s["y"] + s["h"] - 16)
    page.mouse.down()
    page.wait_for_timeout(400)
    held = shot(page, cc)
    lay = layers(page)
    page.mouse.up()
    settle(page)
    REPORT[f"dpr_{dpr}"] = {**info, "layers_while_held": lay, "center_200_gl_vs_dom": diff(rest, held), "raf_calls_in_1s_idle": raf_idle(page)}
    ctx.close()


def mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.add_init_script(INIT_JS)
    page = ctx.new_page()
    log = {"console": [], "http": []}
    watch(page, log)
    page.goto(URL)
    ready(page)
    page.screenshot(path=str(OUT / "06_mobile_390.png"))
    cdp = ctx.new_cdp_session(page)
    out = REPORT["06_mobile"] = {"sheet_css": sheet(page), "console": log["console"], "http_failures": log["http"]}

    def swipe(fx, fy, dx, dy, steps=12):
        # 每次都重新量紙張位置：前一次垂直滑動可能已經把頁面捲動了。
        s = sheet(page)
        x0, y0 = s["x"] + s["w"] * fx, s["y"] + s["h"] * fy
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0}]})
        for i in range(1, steps + 1):
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 + dx * i / steps, "y": y0 + dy * i / steps}]})
            time.sleep(0.016)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    out["overflow"] = page.evaluate("({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth, canvasPx: [document.getElementById('sheet-canvas-curr').width, document.getElementById('sheet-canvas-curr').height] })")
    out["webgl"] = stats(page)["webgl"]
    swipe(0.9, 0.85, -170, 4)
    settle(page)
    out["page_after_swipe_left"] = stats(page)["page"]
    swipe(0.5, 0.4, 3, 150)
    page.wait_for_timeout(700)
    out["after_vertical_swipe"] = {"page": stats(page)["page"], "tray": tray_count(page), "mode": stats(page)["mode"], "scrollY": page.evaluate("window.scrollY")}
    swipe(0.08, 0.5, 170, 3)
    settle(page)
    out["page_after_left_edge_swipe_right"] = stats(page)["page"]
    swipe(0.5, 0.5, 60, 2)
    settle(page)
    out["short_swipe_right_tray"] = tray_count(page)
    swipe(0.5, 0.5, 150, 6)
    page.wait_for_function("document.querySelector('.tray-card.is-landed')", timeout=4000)
    out["tray_after_swipe_right"] = tray_count(page)
    out["no_horizontal_overflow_after_extract"] = page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
    ctx.close()


def reduced(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    ctx.add_init_script(INIT_JS)
    page = ctx.new_page()
    log = {"console": [], "http": []}
    watch(page, log)
    page.goto(URL)
    ready(page)
    s = sheet(page)
    webgl = stats(page)["webgl"]
    x0, y0 = s["x"] + 250, s["y"] + 300
    page.mouse.move(x0, y0)
    page.mouse.down()
    drag(page, x0, y0, -180)
    page.mouse.up()
    page.wait_for_timeout(300)
    turned = stats(page)["page"]
    page.mouse.move(x0, y0)
    page.mouse.down()
    drag(page, x0, y0, 160)
    page.mouse.up()
    page.wait_for_function("document.querySelector('.tray-card.is-landed') && document.querySelector('.dl-btn[href]')", timeout=4000)
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(300)
    REPORT["reduced_motion"] = {"webgl": webgl, "page_after_drag_left": turned, "tray_after_drag_right": tray_count(page), "page_after_arrow": stats(page)["page"], "raf_total": page.evaluate("window.__rafCount"), "console": log["console"]}
    ctx.close()

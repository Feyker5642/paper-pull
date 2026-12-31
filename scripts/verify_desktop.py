# 桌機 1280×900 主驗收：靜止態、捏角像素差、翻頁、30 次誤觸、抽出、FLIP 落地、context 遺失恢復、快捷鍵。
# 誰呼叫：verify_v2.py。截圖 01–05 在這裡拍。
# 拖曳距離與等待毫秒都寫在各步驟旁；數據一律寫進 REPORT，不在這裡判定通過與否。
from verify_common import *  # noqa: F401,F403


def desktop(browser):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=1)
    ctx.add_init_script(INIT_JS)
    page = ctx.new_page()
    log = {"console": [], "http": []}
    watch(page, log)
    page.goto(URL)
    ready(page)
    s = sheet(page)
    grab = (s["x"] + s["w"] - 14, s["y"] + s["h"] - 16)
    cc = center_clip(s)
    full = {"x": s["x"], "y": s["y"], "width": s["w"], "height": s["h"]}
    # 左上 200×200：按住右下角時這一塊保證完全平貼，用來驗 WebGL 與 DOM 是否逐像素相同。
    flat = {"x": round(s["x"]) + 8, "y": round(s["y"]) + 8, "width": 200, "height": 200}

    # 01 靜止
    page.screenshot(path=str(OUT / "01_rest_dom.png"))
    rest_center, rest_full, rest_flat = shot(page, cc), shot(page, full), shot(page, flat)
    REPORT["01_rest"] = {
        "stats": stats(page), "layers": layers(page), "raf_calls_in_1s_idle": raf_idle(page),
        "dom_canvas_px": page.evaluate("[document.getElementById('sheet-canvas-curr').width, document.getElementById('sheet-canvas-curr').height]"),
        "expected_px": [round(s["w"]), round(s["h"])], "sheet_css": s,
        "hint": page.inner_text("#pull-hint"),
    }

    # 02 按住右下角
    page.mouse.move(*grab)
    page.wait_for_timeout(150)
    page.mouse.down()
    handoff = []
    for _ in range(4):
        c, f = shot(page, cc), shot(page, flat)
        handoff.append({"center": diff(rest_center, c), "flat_region": diff(rest_flat, f), "layers": layers(page)})
    page.wait_for_timeout(450)
    page.screenshot(path=str(OUT / "02_pinch_hold_bottom_right.png"))
    hold_center = shot(page, cc)
    corner = shot(page, {"x": s["x"] + s["w"] - 60, "y": s["y"] + s["h"] - 60, "width": 60, "height": 60})
    rest_corner = rest_full.crop((int(s["w"]) - 60, int(s["h"]) - 60, int(s["w"]), int(s["h"])))
    REPORT["02_pinch_hold"] = {
        "stats": stats(page), "layers": layers(page), "first_4_frames_after_pointerdown": handoff,
        "center_200_vs_rest": diff(rest_center, hold_center),
        "flat_top_left_200_gl_vs_dom": diff(rest_flat, shot(page, flat)),
        "corner_60_changed_max_delta": diff(rest_corner, corner)["max_pixel_delta"],
        "ear_opacity": page.evaluate("getComputedStyle(document.getElementById('active-ear')).opacity"),
    }
    page.mouse.up()
    settle(page)
    REPORT["02_after_release"] = {
        "layers": layers(page), "center_200_vs_rest": diff(rest_center, shot(page, cc)),
        "full_sheet_max_delta": diff(rest_full, shot(page, full))["max_pixel_delta"], "raf_calls_in_1s_idle": raf_idle(page),
    }

    # 03 往左翻頁中段＋反推回右邊不得抽出
    page.mouse.move(*grab)
    page.mouse.down()
    drag(page, *grab, -175, -10)
    page.wait_for_timeout(260)
    page.screenshot(path=str(OUT / "03_turn_page_left_curl.png"))
    mid = stats(page)
    drag(page, grab[0] - 175, grab[1] - 10, 175 + 230, 10)
    page.wait_for_timeout(200)
    pushed = stats(page)
    page.mouse.up()
    settle(page)
    REPORT["03_turn"] = {"mid": mid, "after_push_right": pushed, "page_after_release": stats(page)["page"], "tray_cards": tray_count(page)}

    # 混合誤觸測試：10 次死區微晃點擊、10 次左掀中途右推、10 次右拉中途左推
    wrong_extract, wrong_turn = 0, 0
    for i in range(10):
        page.mouse.move(s["x"] + 80 + i * 20, s["y"] + 200 + i * 15)
        page.mouse.down()
        drag(page, s["x"] + 80 + i * 20, s["y"] + 200 + i * 15, 6 - i % 3 * 5, 4, steps=3)
        page.mouse.up()
        settle(page)
        wrong_extract += tray_count(page)
        wrong_turn += stats(page)["page"] - 1
    for i in range(10):
        x0, y0 = s["x"] + s["w"] - 20 - i * 25, s["y"] + s["h"] - 30 - i * 30
        page.mouse.move(x0, y0)
        page.mouse.down()
        drag(page, x0, y0, -60 - i * 9, 5, steps=6, pause=8)
        drag(page, x0 - 60 - i * 9, y0 + 5, 200 + i * 25, -5, steps=8, pause=8)
        assert stats(page)["gesture"] == "TURN_PAGE"
        page.mouse.up()
        settle(page)
        wrong_extract += tray_count(page)
        wrong_turn += stats(page)["page"] - 1
    for i in range(10):
        x0, y0 = s["x"] + 120 + i * 22, s["y"] + 120 + i * 30
        page.mouse.move(x0, y0)
        page.mouse.down()
        drag(page, x0, y0, 70 + i * 4, 3, steps=6, pause=8)
        drag(page, x0 + 70 + i * 4, y0 + 3, -(260 + i * 10), 0, steps=8, pause=8)
        assert stats(page)["gesture"] == "PULL_EXTRACT"
        page.mouse.up()
        settle(page)
        wrong_extract += tray_count(page)
        wrong_turn += stats(page)["page"] - 1
    REPORT["mis_touch_30"] = {"wrong_extracts": wrong_extract, "wrong_page_turns": wrong_turn}

    # 真的翻頁：往左拉過門檻；再從左緣往右掀回上一頁；滾輪與方向鍵
    page.mouse.move(*grab)
    page.mouse.down()
    drag(page, *grab, -190)
    page.mouse.up()
    settle(page)
    after_next = stats(page)["page"]
    edge = (s["x"] + 12, s["y"] + s["h"] - 80)
    page.mouse.move(*edge)
    page.mouse.down()
    drag(page, *edge, 200)
    page.mouse.up()
    settle(page)
    after_prev = stats(page)["page"]
    page.mouse.move(s["x"] + 200, s["y"] + 200)
    page.mouse.wheel(120, 0)
    page.wait_for_timeout(120)
    page.mouse.wheel(120, 0)
    settle(page)
    after_wheel = stats(page)["page"]
    page.keyboard.press("ArrowLeft")
    settle(page)
    REPORT["turning"] = {
        "drag_left_commit_page": after_next, "left_edge_drag_right_page": after_prev, "wheel_page": after_wheel,
        "arrow_left_page": stats(page)["page"], "tray_cards": tray_count(page),
        "center_200_vs_rest_after_roundtrip": diff(rest_center, shot(page, cc)),
    }

    # 04 往右抽出中段
    pull = (s["x"] + s["w"] - 46, s["y"] + s["h"] - 70)
    page.mouse.move(*pull)
    page.mouse.down()
    drag(page, *pull, 150, 8, steps=10, pause=10)
    page.screenshot(path=str(OUT / "04_pull_extract_right.png"))
    ear = page.evaluate("(() => { const e = document.getElementById('active-ear'); const r = e.getBoundingClientRect(); return { opacity: getComputedStyle(e).opacity, left: r.left, top: r.top }; })()")
    REPORT["04_pull"] = {"stats": stats(page), "layers": layers(page), "ear": ear, "ear_rest_left_would_be": s["x"] + s["w"] - 1, "hint": page.inner_text("#pull-hint")}

    # 05 鬆手 FLIP 落地
    pre = page.evaluate("""(() => {
      const m = new DOMMatrix(getComputedStyle(document.getElementById('ear-layer')).transform);
      const r = document.getElementById('active-sheet').getBoundingClientRect();
      window.__ghost = [];
      return { cx: r.left + r.width / 2 + m.e, cy: r.top + r.height / 2 + m.f };
    })()""")
    page.mouse.up()
    page.wait_for_function("document.querySelector('.tray-card.is-landed') && document.querySelector('.dl-btn[href]')", timeout=4000)
    page.wait_for_timeout(200)
    page.screenshot(path=str(OUT / "05_extracted_after_flip.png"))
    flip = page.evaluate("""(() => {
      const t = document.querySelector('.tray-thumb').getBoundingClientRect();
      const g = window.__ghost;
      const last = g[g.length - 1], first = g[0];
      return { samples: g.length, first, last, thumb: { cx: t.left + t.width / 2, cy: t.top + t.height / 2, w: t.width, h: t.height },
        duration_ms: g.length ? last.t - first.t : 0, ghost_left: document.querySelectorAll('.flip-ghost').length,
        thumb_visibility: getComputedStyle(document.querySelector('.tray-thumb')).visibility };
    })()""")
    start = page.evaluate("(() => { const m = new DOMMatrix(window.__ghostStart.replace(/ rotate.*$/, '')); return [m.e, m.f]; })()")
    takeoff = [round(flip["thumb"]["cx"] + start[0] - pre["cx"], 2), round(flip["thumb"]["cy"] + start[1] - pre["cy"], 2)]
    sheet_after = sheet(page)
    b64 = page.evaluate("""async () => {
      const buf = new Uint8Array(await (await fetch(document.querySelector('.dl-btn').href)).arrayBuffer());
      let s = ''; for (const b of buf) s += String.fromCharCode(b); return btoa(s);
    }""")
    pdf = base64.b64decode(b64)
    REPORT["05_flip"] = {
        "tray_cards": tray_count(page), "page_now": stats(page)["page"], "counter": page.inner_text("#page-counter"),
        "title": page.inner_text(".tray-title"), "meta": page.inner_text(".tray-meta"), "download_attr": page.get_attribute(".dl-btn", "download"),
        "pdf_header": pdf[:5].decode("latin1"), "pdf_bytes": len(pdf), "pdf_pages": len(PdfReader(io.BytesIO(pdf)).pages),
        "takeoff_center_vs_pulled_sheet_center_px": takeoff,
        "ghost_last_sample_vs_thumb_center_px": [round(flip["last"]["cx"] - flip["thumb"]["cx"], 2), round(flip["last"]["cy"] - flip["thumb"]["cy"], 2)] if flip["samples"] else None,
        "sheet_moved_by_tray_px": [round(sheet_after["x"] - s["x"], 2), round(sheet_after["y"] - s["y"], 2)],
        "flip": flip, "layers": layers(page),
    }

    # WebGL context 遺失（按住紙的當下）→ 退回 DOM → 恢復後繼續翻頁
    before = len(log["console"])
    page.mouse.move(*grab)
    page.mouse.down()
    page.wait_for_timeout(200)
    page.evaluate("(() => { const c = document.getElementById('paper-gl'); const gl = c.getContext('webgl2') || c.getContext('webgl'); window.__lose = gl.getExtension('WEBGL_lose_context'); window.__lose.loseContext(); })()")
    page.wait_for_timeout(300)
    lost = {"stats": stats(page), "layers": layers(page)}
    page.mouse.up()
    page.wait_for_timeout(200)
    page.evaluate("window.__lose.restoreContext()")
    page.wait_for_timeout(600)
    restored = stats(page)
    p0 = restored["page"]
    page.mouse.move(*grab)
    page.mouse.down()
    page.wait_for_timeout(200)
    regl = {"stats": stats(page), "layers": layers(page)}
    drag(page, *grab, -190)
    page.mouse.up()
    settle(page)
    REPORT["context_lost"] = {
        "while_lost": lost, "after_restore": restored, "pinch_after_restore": regl, "turn_after_restore_page": [p0, stats(page)["page"]],
        "console_during": log["console"][before:],
    }

    # 快捷鍵 E／Z 與 ?src=&name= 載入
    page.keyboard.press("e")
    page.wait_for_function("document.querySelectorAll('.tray-card.is-landed').length === 2", timeout=4000)
    page.keyboard.press("z")
    page.wait_for_timeout(300)
    zoom_open = page.evaluate("!document.getElementById('zoom-modal').hidden")
    page.keyboard.press("Escape")
    merge_visible = page.evaluate("!document.getElementById('tray-foot').hidden")
    page.goto(URL + "?src=sample-field-spec.pdf&name=Custom%20Name.pdf")
    ready(page)
    REPORT["misc"] = {"key_e_cards": 2, "key_z_opens_zoom": zoom_open, "merge_link_visible": merge_visible, "url_param_doc_name": page.inner_text("#doc-name")}
    REPORT["desktop_console"] = log["console"]
    REPORT["desktop_http_failures"] = log["http"]
    ctx.close()

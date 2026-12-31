# Paper Pull v2 真實 Chrome 驗收：互動、像素比對、誤觸計數、WebGL context 遺失恢復與 6 張截圖。
# 用法：先 `npx vite preview --port 4177`，再
#   uv run --with playwright --with pillow --with pypdf python scripts/verify_v2.py <截圖輸出資料夾>
# 所有數據印成 JSON（stdout）；沒有任何 mock，全部是瀏覽器裡實際發生的結果。
from verify_common import REPORT, json, sync_playwright
from verify_desktop import desktop
from verify_variants import dpr_identity, mobile, reduced

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=default"])
    REPORT["browser"] = browser.version
    for name, job in [("desktop", lambda: desktop(browser)), ("dpr_1.5", lambda: dpr_identity(browser, 1.5)), ("dpr_2", lambda: dpr_identity(browser, 2)), ("mobile", lambda: mobile(browser)), ("reduced", lambda: reduced(browser))]:
        try:
            job()
        except Exception as err:  # 單一段失敗不吞掉其他段的數據
            REPORT[f"{name}_ERROR"] = repr(err)
    browser.close()

print(json.dumps(REPORT, ensure_ascii=False, indent=1))

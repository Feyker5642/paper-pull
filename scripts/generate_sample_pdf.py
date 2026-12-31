from pathlib import Path
from playwright.sync_api import sync_playwright

OUT_PDF = Path(__file__).resolve().parent.parent / "public" / "sample-field-spec.pdf"
OUT_PDF.parent.mkdir(parents=True, exist_ok=True)

HTML = """<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<style>
@page { size: 148mm 210mm; margin: 0; }
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0;
  background: #FFFFFF; color: #0A1D4D;
  font-family: "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", system-ui, -apple-system, sans-serif;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.mono { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-variant-numeric: tabular-nums; }
.sheet {
  width: 148mm; height: 210mm;
  padding: 13mm 13mm 11mm;
  display: flex; flex-direction: column; justify-content: space-between;
  page-break-after: always; break-after: page;
  position: relative; overflow: hidden; background: #FFFFFF;
}
.sheet:last-child { page-break-after: auto; break-after: auto; }
.top {
  display: flex; justify-content: space-between; align-items: baseline;
  border-bottom: 0.75pt solid #DCE6F7; padding-bottom: 3.5mm;
}
.title-lg { font-size: 16pt; font-weight: 800; letter-spacing: -0.02em; margin: 0; }
.sub-tag { font-size: 7.5pt; color: #5C729E; letter-spacing: 0.1em; text-transform: uppercase; }
.canvas-box {
  flex: 1; display: flex; align-items: center; justify-content: center;
  padding: 4mm 0;
}
.canvas-box svg { width: 100%; height: auto; max-height: 128mm; display: block; }
.specs {
  border-top: 0.75pt solid #0A1D4D; padding-top: 3.5mm;
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm;
}
.spec-k { font-size: 6.5pt; color: #5C729E; letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 1mm; }
.spec-v { font-size: 9.5pt; font-weight: 700; color: #0A1D4D; margin: 0; }
.foot {
  display: flex; justify-content: space-between; align-items: center;
  margin-top: 3.5mm; font-size: 7pt; color: #5C729E;
}
.swatch-grid {
  width: 100%; display: grid; grid-template-columns: 1.25fr 1fr; gap: 5mm; align-items: stretch;
}
.brushed {
  border: 0.75pt solid #C5D5EE; height: 52mm; position: relative;
  background: #EFF4FB; overflow: hidden;
}
.swatch-col { display: grid; grid-template-rows: 1fr 1fr; gap: 4mm; }
.cobalt-block { background: #1E4BFF; border: 0.75pt solid #1E4BFF; }
.yellow-block { background: #FFF038; border: 0.75pt solid #E6D820; display: flex; align-items: flex-end; padding: 3mm; font-size: 7pt; font-weight: 700; }
.note-grid {
  width: 100%; margin-top: 5mm; display: grid; grid-template-columns: 1fr 1fr; gap: 6mm;
  border-top: 0.75pt solid #DCE6F7; padding-top: 4mm;
}
.note-grid h4 { margin: 0 0 1.5mm; font-size: 8.5pt; font-weight: 700; }
.note-grid p { margin: 0; font-size: 7.5pt; line-height: 1.65; color: #5C729E; }
.checklist {
  width: 100%; list-style: none; margin: 0; padding: 0;
  border-top: 0.75pt solid #0A1D4D;
}
.checklist li {
  display: grid; grid-template-columns: 10mm 1fr 18mm; align-items: center; gap: 3mm;
  padding: 4.2mm 0; border-bottom: 0.6pt solid #DCE6F7; font-size: 8.5pt;
}
.chk-no { color: #1E4BFF; font-weight: 700; }
.chk-badge {
  text-align: center; font-size: 7pt; font-weight: 700; padding: 1mm 2mm;
  border: 0.75pt solid #0A1D4D; color: #0A1D4D;
}
.chk-badge.ok { background: #0A1D4D; color: #FFFFFF; }
</style>
</head>
<body>

<!-- PAGE 01: Architecture -->
<section class="sheet">
  <header class="top">
    <h1 class="title-lg">Spec 01</h1>
    <span class="sub-tag mono">Architecture · AI Workflow</span>
  </header>
  <div class="canvas-box">
    <svg viewBox="0 0 360 360" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Dimension rails -->
      <line x1="28" y1="40" x2="28" y2="320" stroke="#9BB3DE" stroke-width="0.8"/>
      <line x1="23" y1="40" x2="33" y2="40" stroke="#9BB3DE" stroke-width="0.8"/>
      <line x1="23" y1="320" x2="33" y2="320" stroke="#9BB3DE" stroke-width="0.8"/>
      <text x="20" y="184" fill="#5C729E" font-size="8" font-family="Consolas,monospace" transform="rotate(-90 20 184)" text-anchor="middle">3-LAYER GATE · 280</text>

      <!-- Layer 1 -->
      <rect x="64" y="42" width="256" height="62" stroke="#0A1D4D" stroke-width="1.4" fill="#FFFFFF"/>
      <rect x="64" y="42" width="6" height="62" fill="#1E4BFF"/>
      <text x="84" y="66" fill="#1E4BFF" font-size="8.5" font-family="Consolas,monospace" font-weight="700">01 / READ · LLM PARSER</text>
      <text x="84" y="86" fill="#0A1D4D" font-size="11" font-weight="700">非結構語料讀懂＋附原文錨句</text>

      <!-- Connector 1-2 -->
      <line x1="192" y1="104" x2="192" y2="146" stroke="#1E4BFF" stroke-width="1.2" stroke-dasharray="3 3"/>
      <circle cx="192" cy="125" r="4" fill="#FFF038" stroke="#0A1D4D" stroke-width="1.2"/>

      <!-- Layer 2 -->
      <rect x="64" y="146" width="256" height="72" stroke="#1E4BFF" stroke-width="1.8" fill="#F4F7FF"/>
      <text x="84" y="171" fill="#1E4BFF" font-size="8.5" font-family="Consolas,monospace" font-weight="700">02 / VETO · DETERMINISTIC CODE</text>
      <text x="84" y="191" fill="#0A1D4D" font-size="11.5" font-weight="800">規則否決層：缺漏留 null、衝突拒代選</text>
      <text x="84" y="207" fill="#5C729E" font-size="8.5">SHA-256 · Schema · Path Allowlist · Secret Scan</text>

      <!-- Connector 2-3 -->
      <line x1="192" y1="218" x2="192" y2="258" stroke="#0A1D4D" stroke-width="1.2"/>
      <polygon points="192,258 188,250 196,250" fill="#0A1D4D"/>

      <!-- Layer 3 -->
      <rect x="64" y="258" width="256" height="62" stroke="#0A1D4D" stroke-width="1.4" fill="#0A1D4D"/>
      <text x="84" y="282" fill="#FFF038" font-size="8.5" font-family="Consolas,monospace" font-weight="700">03 / HUMAN · VERIFIED RECEIPT</text>
      <text x="84" y="302" fill="#FFFFFF" font-size="11" font-weight="700">人工核可簽收，輸出離線可回查證據</text>
    </svg>
  </div>
  <div>
    <div class="specs">
      <div><p class="spec-k mono">Layers</p><p class="spec-v">3-Stage Split</p></div>
      <div><p class="spec-k mono">Runtime</p><p class="spec-v">Zero Upload</p></div>
      <div><p class="spec-k mono">License</p><p class="spec-v">MIT · Offline</p></div>
    </div>
    <footer class="foot mono"><span>System Elevation · Feyker Spec</span><span>01</span></footer>
  </div>
</section>

<!-- PAGE 02: Exploded Gate Diagram -->
<section class="sheet">
  <header class="top">
    <h1 class="title-lg">Verification</h1>
    <span class="sub-tag mono">Construction · 4 Defenses</span>
  </header>
  <div class="canvas-box">
    <svg viewBox="0 0 360 360" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Vertical center axis -->
      <line x1="138" y1="30" x2="138" y2="332" stroke="#9BB3DE" stroke-width="0.9" stroke-dasharray="4 3"/>

      <!-- Stacked isometric rings -->
      <g stroke="#0A1D4D" stroke-width="1.2">
        <!-- Ring 1 -->
        <ellipse cx="138" cy="72" rx="68" ry="20" fill="#FFFFFF"/>
        <ellipse cx="138" cy="72" rx="22" ry="6.5" stroke="#1E4BFF" fill="#F4F7FF"/>
        <line x1="206" y1="72" x2="236" y2="72" stroke="#5C729E" stroke-width="0.8"/>
        <text x="242" y="75" fill="#0A1D4D" font-size="9" font-family="Consolas,monospace" stroke="none">1  Secrets Scan</text>

        <!-- Ring 2 -->
        <ellipse cx="138" cy="144" rx="76" ry="22" fill="#FFFFFF"/>
        <ellipse cx="138" cy="144" rx="44" ry="12" stroke="#1E4BFF" stroke-dasharray="3 2"/>
        <circle cx="138" cy="144" r="4" fill="#1E4BFF" stroke="none"/>
        <line x1="214" y1="144" x2="236" y2="144" stroke="#5C729E" stroke-width="0.8"/>
        <text x="242" y="147" fill="#0A1D4D" font-size="9" font-family="Consolas,monospace" stroke="none">2  Real Tests</text>

        <!-- Ring 3 -->
        <ellipse cx="138" cy="218" rx="82" ry="24" fill="#F4F7FF" stroke="#1E4BFF" stroke-width="1.5"/>
        <rect x="116" y="210" width="44" height="16" rx="2" fill="#FFF038" stroke="#0A1D4D"/>
        <line x1="220" y1="218" x2="236" y2="218" stroke="#5C729E" stroke-width="0.8"/>
        <text x="242" y="221" fill="#0A1D4D" font-size="9" font-family="Consolas,monospace" stroke="none">3  Path Policy</text>

        <!-- Ring 4 Base -->
        <ellipse cx="138" cy="296" rx="86" ry="24" fill="#FFFFFF"/>
        <path d="M52 296 v12 c0 13 38 24 86 24 s86 -11 86 -24 v-12" fill="#FFFFFF"/>
        <line x1="224" y1="296" x2="236" y2="296" stroke="#5C729E" stroke-width="0.8"/>
        <text x="242" y="299" fill="#0A1D4D" font-size="9" font-family="Consolas,monospace" stroke="none">4  SHA-256 Lock</text>
      </g>
    </svg>
  </div>
  <div>
    <div class="specs">
      <div><p class="spec-k mono">Leak Fix</p><p class="spec-v mono">471 → 0</p></div>
      <div><p class="spec-k mono">Scan Speed</p><p class="spec-v mono">19 ms</p></div>
      <div><p class="spec-k mono">Gate Suite</p><p class="spec-v mono">120 Pass</p></div>
    </div>
    <footer class="foot mono"><span>Exploded Defense Assembly</span><span>02</span></footer>
  </div>
</section>

<!-- PAGE 03: Dual Orbit Geometry -->
<section class="sheet">
  <header class="top">
    <h1 class="title-lg">Orbit 03</h1>
    <span class="sub-tag mono">Dimensions · Dual Track</span>
  </header>
  <div class="canvas-box">
    <svg viewBox="0 0 360 360" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Outer dashed precision ring -->
      <circle cx="178" cy="180" r="134" stroke="#DCE6F7" stroke-width="1" stroke-dasharray="3 4"/>
      <!-- Outer track -->
      <circle cx="178" cy="180" r="118" stroke="#9BB3DE" stroke-width="1.2"/>
      <!-- Inner track -->
      <circle cx="178" cy="180" r="74" stroke="#1E4BFF" stroke-width="2.2"/>
      <!-- Center crosshair -->
      <line x1="168" y1="180" x2="188" y2="180" stroke="#0A1D4D" stroke-width="1"/>
      <line x1="178" y1="170" x2="178" y2="190" stroke="#0A1D4D" stroke-width="1"/>

      <!-- Radius callout -->
      <line x1="178" y1="180" x2="94" y2="264" stroke="#1E4BFF" stroke-width="0.9"/>
      <text x="122" y="220" fill="#1E4BFF" font-size="8.5" font-family="Consolas,monospace" transform="rotate(-45 122 220)">R 118 / R 74</text>

      <!-- Focus beam at 3 o'clock -->
      <line x1="252" y1="180" x2="342" y2="180" stroke="#1E4BFF" stroke-width="1.5"/>
      <circle cx="252" cy="180" r="19" fill="#FFF038"/>
      <circle cx="252" cy="180" r="10" fill="#FFFFFF" stroke="#1E4BFF" stroke-width="1.8"/>
      <circle cx="252" cy="180" r="4" fill="#1E4BFF"/>

      <!-- Inner nodes -->
      <circle cx="201" cy="110" r="4.5" fill="#0A1D4D"/>
      <circle cx="118" cy="136" r="4.5" fill="#0A1D4D"/>
      <circle cx="118" cy="224" r="4.5" fill="#0A1D4D"/>
      <circle cx="201" cy="250" r="4.5" fill="#0A1D4D"/>

      <!-- Outer nodes -->
      <circle cx="296" cy="180" r="4.5" fill="#FFFFFF" stroke="#0A1D4D" stroke-width="1.5"/>
      <circle cx="215" cy="68" r="4.5" fill="#FFFFFF" stroke="#0A1D4D" stroke-width="1.5"/>
      <circle cx="82" cy="110" r="4.5" fill="#FFFFFF" stroke="#0A1D4D" stroke-width="1.5"/>
      <circle cx="82" cy="250" r="4.5" fill="#FFFFFF" stroke="#0A1D4D" stroke-width="1.5"/>
      <circle cx="215" cy="292" r="4.5" fill="#FFFFFF" stroke="#0A1D4D" stroke-width="1.5"/>

      <!-- Angle ticks -->
      <text x="178" y="34" fill="#5C729E" font-size="8" font-family="Consolas,monospace" text-anchor="middle">90°</text>
      <text x="178" y="336" fill="#5C729E" font-size="8" font-family="Consolas,monospace" text-anchor="middle">270°</text>
      <text x="26" y="183" fill="#5C729E" font-size="8" font-family="Consolas,monospace" text-anchor="middle">180°</text>
      <text x="334" y="172" fill="#1E4BFF" font-size="8.5" font-family="Consolas,monospace" font-weight="700" text-anchor="end">0° LOCK</text>
    </svg>
  </div>
  <div>
    <div class="specs">
      <div><p class="spec-k mono">Inner Track</p><p class="spec-v">5 Real Work</p></div>
      <div><p class="spec-k mono">Outer Track</p><p class="spec-v">5 Prototypes</p></div>
      <div><p class="spec-k mono">Snap Ease</p><p class="spec-v mono">420 ms</p></div>
    </div>
    <footer class="foot mono"><span>White Cosmos Telemetry</span><span>03</span></footer>
  </div>
</section>

<!-- PAGE 04: Materials & Trust Boundary -->
<section class="sheet">
  <header class="top">
    <h1 class="title-lg">Boundary</h1>
    <span class="sub-tag mono">Surface &amp; Privacy Spec</span>
  </header>
  <div class="canvas-box" style="flex-direction:column;justify-content:center;">
    <div class="swatch-grid">
      <div class="brushed">
        <svg viewBox="0 0 200 180" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;" xmlns="http://www.w3.org/2000/svg">
          <rect width="200" height="180" fill="#F1F5FB"/>
          <path d="M0 10h200M0 20h200M0 30h200M0 40h200M0 50h200M0 60h200M0 70h200M0 80h200M0 90h200M0 100h200M0 110h200M0 120h200M0 130h200M0 140h200M0 150h200M0 160h200M0 170h200" stroke="#DCE6F7" stroke-width="0.9"/>
          <path d="M0 15h200M0 35h200M0 55h200M0 75h200M0 95h200M0 115h200M0 135h200M0 155h200" stroke="#FFFFFF" stroke-width="0.7" opacity="0.8"/>
          <line x1="18" y1="18" x2="182" y2="162" stroke="#C5D5EE" stroke-width="0.6" stroke-dasharray="3 3"/>
        </svg>
        <span class="mono" style="position:absolute;bottom:3mm;left:3mm;font-size:7pt;color:#0A1D4D;font-weight:700;">LOCAL MEMORY BUFFER</span>
      </div>
      <div class="swatch-col">
        <div class="cobalt-block"></div>
        <div class="yellow-block mono">FOCAL · #FFF038</div>
      </div>
    </div>
    <div class="note-grid">
      <div>
        <h4>純瀏覽器記憶體拆頁</h4>
        <p>使用 pdf.js 渲染與 pdf-lib 無損重組，原始 PDF 全程不離開本機瀏覽器，零上傳、零追蹤、免登入。</p>
      </div>
      <div>
        <h4>誠實安全邊界</h4>
        <p>不繞過加密權限、不偽造憑證；若文件設密碼保護即明確提示先解鎖，只承諾可驗證的本機處理。</p>
      </div>
    </div>
  </div>
  <div>
    <div class="specs">
      <div><p class="spec-k mono">Upload Bytes</p><p class="spec-v mono">0 B</p></div>
      <div><p class="spec-k mono">External CDN</p><p class="spec-v mono">None</p></div>
      <div><p class="spec-k mono">Output Format</p><p class="spec-v">Lossless PDF</p></div>
    </div>
    <footer class="foot mono"><span>Privacy &amp; Material Palette</span><span>04</span></footer>
  </div>
</section>

<!-- PAGE 05: Telemetry Benchmark -->
<section class="sheet">
  <header class="top">
    <h1 class="title-lg">Telemetry</h1>
    <span class="sub-tag mono">12-Case Blind Evaluation</span>
  </header>
  <div class="canvas-box">
    <svg viewBox="0 0 360 320" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Grid lines -->
      <line x1="40" y1="48" x2="332" y2="48" stroke="#DCE6F7" stroke-width="0.8"/>
      <line x1="40" y1="112" x2="332" y2="112" stroke="#DCE6F7" stroke-width="0.8"/>
      <line x1="40" y1="176" x2="332" y2="176" stroke="#DCE6F7" stroke-width="0.8"/>
      <line x1="40" y1="240" x2="332" y2="240" stroke="#0A1D4D" stroke-width="1.2"/>

      <!-- Y labels -->
      <text x="30" y="51" fill="#5C729E" font-size="8" font-family="Consolas,monospace" text-anchor="end">12</text>
      <text x="30" y="115" fill="#5C729E" font-size="8" font-family="Consolas,monospace" text-anchor="end">8</text>
      <text x="30" y="179" fill="#5C729E" font-size="8" font-family="Consolas,monospace" text-anchor="end">4</text>
      <text x="30" y="243" fill="#5C729E" font-size="8" font-family="Consolas,monospace" text-anchor="end">0</text>

      <!-- Group 1: Proactive Recall 4 -> 12 -->
      <rect x="74" y="176" width="38" height="64" fill="#DCE6F7"/>
      <rect x="118" y="48" width="38" height="192" fill="#1E4BFF"/>
      <text x="93" y="168" fill="#5C729E" font-size="9" font-family="Consolas,monospace" text-anchor="middle">4/12</text>
      <text x="137" y="40" fill="#1E4BFF" font-size="9.5" font-family="Consolas,monospace" font-weight="700" text-anchor="middle">12/12</text>
      <text x="115" y="264" fill="#0A1D4D" font-size="9.5" font-weight="700" text-anchor="middle">主動查先例</text>

      <!-- Group 2: Complete Answer 6 -> 9 -->
      <rect x="214" y="144" width="38" height="96" fill="#DCE6F7"/>
      <rect x="258" y="96" width="38" height="144" fill="#0A1D4D"/>
      <text x="233" y="136" fill="#5C729E" font-size="9" font-family="Consolas,monospace" text-anchor="middle">6/12</text>
      <text x="277" y="88" fill="#0A1D4D" font-size="9.5" font-family="Consolas,monospace" font-weight="700" text-anchor="middle">9/12</text>
      <text x="255" y="264" fill="#0A1D4D" font-size="9.5" font-weight="700" text-anchor="middle">全要點達標</text>

      <!-- Honest cost callout -->
      <rect x="40" y="284" width="292" height="24" fill="#FFF038"/>
      <text x="186" y="300" fill="#0A1D4D" font-size="8.5" font-family="Consolas,monospace" font-weight="700" text-anchor="middle">COST: CONTROL +2 QUERIES · MEDIAN 20.2s → 23.1s</text>
    </svg>
  </div>
  <div>
    <div class="specs">
      <div><p class="spec-k mono">Control Set</p><p class="spec-v mono">4 Anti-Cases</p></div>
      <div><p class="spec-k mono">MCP Median</p><p class="spec-v mono">58 ms</p></div>
      <div><p class="spec-k mono">Rule Delta</p><p class="spec-v mono">+42 Chars</p></div>
    </div>
    <footer class="foot mono"><span>Before / After Blind Bench</span><span>05</span></footer>
  </div>
</section>

<!-- PAGE 06: Delivery Checklist -->
<section class="sheet">
  <header class="top">
    <h1 class="title-lg">Handover</h1>
    <span class="sub-tag mono">Acceptance · 06 Checks</span>
  </header>
  <div class="canvas-box">
    <ul class="checklist">
      <li><span class="chk-no mono">01</span><span>HiDPI 向量清晰渲染（2× 起跳，細字無糊邊）</span><span class="chk-badge ok mono">PASS</span></li>
      <li><span class="chk-no mono">02</span><span>右側實體分頁標籤防抖平滑翻頁（零瞬閃）</span><span class="chk-badge ok mono">PASS</span></li>
      <li><span class="chk-no mono">03</span><span>向右抓紙帶偏角與陰影抽離，露出真實次頁</span><span class="chk-badge ok mono">PASS</span></li>
      <li><span class="chk-no mono">04</span><span>單擊快抽＋鍵盤快捷鍵（兼顧人體工學）</span><span class="chk-badge ok mono">PASS</span></li>
      <li><span class="chk-no mono">05</span><span>支援拖放任意本機 PDF、單頁下載與多頁合併</span><span class="chk-badge ok mono">PASS</span></li>
      <li><span class="chk-no mono">06</span><span>純前端零外連、零上傳，保護機密文件隱私</span><span class="chk-badge ok mono">PASS</span></li>
    </ul>
  </div>
  <div>
    <div class="specs">
      <div><p class="spec-k mono">Try Now</p><p class="spec-v">Pull Any Page</p></div>
      <div><p class="spec-k mono">Bundle Mode</p><p class="spec-v">Multi-Extract</p></div>
      <div><p class="spec-k mono">Source</p><p class="spec-v">feyker.dev</p></div>
    </div>
    <footer class="foot mono"><span>Handover Specification</span><span>06</span></footer>
  </div>
</section>

</body>
</html>
"""

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page()
    page.set_content(HTML, wait_until="networkidle")
    page.pdf(
        path=str(OUT_PDF),
        width="148mm",
        height="210mm",
        print_background=True,
        margin={"top": "0", "right": "0", "bottom": "0", "left": "0"},
    )
    browser.close()

print(f"GENERATED: {OUT_PDF} ({OUT_PDF.stat().st_size} bytes)")

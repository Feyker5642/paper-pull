// 紙張互動總控：指標事件 → 手勢狀態機 → 模擬 → WebGL；並負責「靜止用 DOM、互動用 WebGL」的 0ms 原子交接。
// 由 src/main.js 建立；翻頁完成、抽出、輕點、提示文字都透過 on.* 回呼交還 main 處理。
// 沒有 WebGL 或使用者要求減少動態時 fx 為 null，改用 CSS 位移的 2D 模式，功能不變。
import { MODE, classifyZone, createGesture } from "./gestureMachine.js";
import { GESTURE } from "./paperConfig.js";
import { computeDragPose, matrixCss, poseToMatrix, shouldCommitPull, shouldCommitTurn } from "./paperPhysics.js";
import { createPaperSim } from "./paperSim.js";
import { createPaperGL } from "./paperWebGL.js";

const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 60));

export function createPaperStage({ els, pages, on, reducedMotion }) {
  const gesture = createGesture();
  const sim = createPaperSim();
  const events = new AbortController();
  const run = {
    raf: 0, last: 0, frames: 0, gl: false, hideDom: true, texPage: 0,
    pointerId: null, pointerType: "mouse", geom: null, matrix: null, canNext: false, canPrev: false,
    holdHintTimer: 0, holdArmTimer: 0,
  };
  let fx = null;

  const setMode = (name) => { els.stack.dataset.mode = name; };
  const clearHoldTimers = () => {
    if (run.holdHintTimer) { window.clearTimeout(run.holdHintTimer); run.holdHintTimer = 0; }
    if (run.holdArmTimer) { window.clearTimeout(run.holdArmTimer); run.holdArmTimer = 0; }
  };
  const sheetGeom = () => {
    const rect = els.sheet.getBoundingClientRect();
    return { rect, W: rect.width, H: rect.height };
  };

  // 把頁面畫布送上 GPU；回傳這一頁現在能不能用 WebGL 畫。
  function glReady(pageNo) {
    if (!fx || fx.lost) return false;
    return fx.setTexture(pageNo, pages.canvas(pageNo)) && fx.ready;
  }

  function prewarm() {
    if (run.raf || !fx || fx.lost) return;
    const p = pages.current();
    if (glReady(p)) fx.retain([p, p - 1]);
  }

  function layout() {
    const dev = pages.devSize();
    if (fx && dev.w) fx.layout(els.sheet.getBoundingClientRect(), dev.w, dev.h);
    prewarm();
  }

  function applyMatrix(matrix, moveSheet) {
    run.matrix = matrix;
    const css = matrix ? matrixCss(matrix) : "";
    els.earLayer.style.transform = css;
    els.sheet.style.transform = moveSheet ? css : "";
  }

  // 原子切回靜止態：同一個工作階段內顯示 DOM、藏 WebGL、停掉 rAF，之後不再有任何每幀工作。
  function toDom() {
    clearHoldTimers();
    if (run.raf) cancelAnimationFrame(run.raf);
    run.raf = 0;
    els.domWrap.style.visibility = "visible";
    els.glCanvas.style.visibility = "hidden";
    if (gesture.active) gesture.cancel(1);
    run.pointerId = null;
    run.gl = false;
    sim.reset();
    applyMatrix(null, false);
    setMode("idle");
    on.hint("idle");
    idle(prewarm);
  }

  function settle(finished) {
    if (finished === "turn-next") on.turn(1);
    if (finished === "turn-prev") on.turn(-1);
    toDom();
  }

  function tick(now) {
    run.raf = 0;
    const dt = run.last ? Math.min(0.034, (now - run.last) / 1000) : 1 / 60;
    run.last = now;
    const frame = sim.step(dt);
    run.frames += 1;
    // draw() 內含 gl.flush()；畫完這一幀才在同一個 rAF 裡交換兩層的可見性，所以不會有空白或雙影幀。
    if (!fx.draw(frame, run.texPage)) return toDom();
    els.glCanvas.style.visibility = "visible";
    els.domWrap.style.visibility = run.hideDom ? "hidden" : "visible";
    applyMatrix(poseToMatrix(frame.pose), false);
    if (frame.finished) return settle(frame.finished);
    run.raf = requestAnimationFrame(tick);
    return undefined;
  }

  function startLoop() {
    if (run.raf) return;
    run.last = 0;
    run.raf = requestAnimationFrame(tick);
  }

  // 有翻頁動畫還沒跑完就被打斷（連按方向鍵、點紙耳）：先把該翻的頁翻完再切回 DOM。
  function flush() {
    if (sim.kind === "idle" && !run.raf && !gesture.active) return;
    const dir = sim.willTurn ? sim.turnDir : 0;
    if (dir) on.turn(dir);
    toDom();
  }

  function onDown(e) {
    if (e.button !== 0 || !e.isPrimary || gesture.active || pages.total() === 0) return;
    flush();
    const g = sheetGeom();
    const p = pages.current();
    const localX = e.clientX - g.rect.left;
    const zone = classifyZone(localX, e.pointerType);
    const canPrev = p > 1 && !!pages.canvas(p - 1);
    run.canPrev = canPrev;
    run.canNext = p < pages.total() && !!pages.canvas(p + 1);
    gesture.start({
      x: e.clientX, y: e.clientY, t: e.timeStamp, pointerType: e.pointerType, zone,
      canTurnNext: run.canNext, canTurnPrev: canPrev,
    });
    Object.assign(run, { pointerId: e.pointerId, pointerType: e.pointerType, geom: g, texPage: p, hideDom: true });
    // 按下就由紙張外殼抓住指標。觸控預設會被「手指底下的畫布」隱性抓住，而那張畫布下一幀就會被藏起來，
    // 瀏覽器會因此丟出 lostpointercapture 把手勢打斷；垂直捲動不受影響（touch-action: pan-y 仍由瀏覽器接手並發 pointercancel）。
    els.sheet.setPointerCapture(e.pointerId);
    els.stack.style.setProperty("--grip-x", `${localX.toFixed(1)}px`);
    els.stack.style.setProperty("--grip-y", `${(e.clientY - g.rect.top).toFixed(1)}px`);
    setMode("pinch");
    clearHoldTimers();
    run.holdHintTimer = window.setTimeout(() => {
      if (gesture.mode === MODE.PINCH_HOLD && !gesture.armed) on.hint("holding");
    }, GESTURE.holdingHintMs);
    run.holdArmTimer = window.setTimeout(() => {
      if (gesture.arm()) {
        if (run.gl) sim.setArmed(true);
        setMode("armed");
        on.hint("armed");
      }
    }, GESTURE.holdExtractMs);
    run.gl = glReady(p);
    if (!run.gl) return;
    sim.begin({
      W: g.W, H: g.H, gx: localX - g.W / 2, gy: g.H / 2 - (e.clientY - g.rect.top),
      pinch: true,
    });
    startLoop();
  }

  function lock(m) {
    clearHoldTimers();
    if (m.mode === MODE.PULL_EXTRACT) {
      setMode("pull");
      if (run.gl) sim.lockPull();
      return;
    }
    setMode("turn");
    if (!run.gl) return;
    if (m.turnDir < 0) {
      if (!run.canPrev) {
        // 第 1 頁沒有上一頁：不切換不存在的第 0 頁貼圖，只做小幅彈性阻尼並提示長按抽出。
        sim.lockTurn(-1, false);
        return;
      }
      // 掀回上一頁：WebGL 畫的是上一頁那張紙，蓋在仍然可見的當前頁（DOM）上飛回來。
      run.texPage = pages.current() - 1;
      run.hideDom = false;
      glReady(run.texPage);
    }
    sim.lockTurn(m.turnDir, m.turnDir > 0 ? run.canNext : run.canPrev);
  }

  function showHint(m) {
    if (m.mode === MODE.PULL_EXTRACT) {
      on.hint(shouldCommitPull(m.dx, 0, run.geom.W) ? "pull-ready" : "pull");
      return;
    }
    if (m.turnDir < 0 && !run.canPrev) {
      on.hint("first-page");
      return;
    }
    const allowed = m.turnDir > 0 ? run.canNext : run.canPrev;
    on.hint(allowed && shouldCommitTurn(m.dx, 0, run.geom.W, m.turnDir) ? "turn-ready" : "turn");
  }

  // 2D 降級模式：抽出時整張紙用 CSS 跟手；翻頁不做位移，鬆手直接換頁。
  function dragDom(m) {
    if (m.mode !== MODE.PULL_EXTRACT) return;
    const pose = computeDragPose(m.dx, m.dy, run.geom.W);
    applyMatrix(poseToMatrix({
      tx: pose.x, ty: -pose.y, rot: (-pose.rotateDeg * Math.PI) / 180,
      pivotX: -0.16 * run.geom.W, pivotY: -0.22 * run.geom.H, scale: 1,
    }), true);
  }

  function onMove(e) {
    if (e.pointerId !== run.pointerId) return;
    const m = gesture.move({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (!m) return;
    if (m.yielded) {
      finish({ type: "none", dir: 0, vx: 0 });
      return;
    }
    if (m.locked) lock(m);
    if (m.mode === MODE.PINCH_HOLD) {
      if (run.gl) sim.nudge(m.dx, -m.dy, gesture.deadzone);
      return;
    }
    if (run.gl) sim.drag(m.dx, m.dy);
    else dragDom(m);
    showHint(m);
  }

  function finish(out) {
    clearHoldTimers();
    run.pointerId = null;
    on.hint("idle");
    if (out.type === "tap") on.tap(run.pointerType);
    if (out.type === "extract-commit") {
      on.extract(run.matrix);
      toDom();
      return;
    }
    if (run.gl) {
      sim.release(out.type === "turn-commit", out.vx);
      return;
    }
    if (out.type === "turn-commit") on.turn(out.dir);
    toDom();
  }

  const onUp = (e) => {
    if (e.pointerId === run.pointerId) finish(gesture.release({ t: e.timeStamp }, run.geom.W));
  };
  const onCancel = (e) => {
    // 只認紙張外殼自己的事件：子元素的隱性抓取被換掉時也會冒泡上來，那不是取消。
    if (e.pointerId === run.pointerId && e.target === els.sheet) finish(gesture.cancel(run.geom.W));
  };

  // 鍵盤、滾輪、微鍵觸發的整頁翻動；回傳 false 代表現在不適合播動畫，呼叫端改成直接換頁。
  function animateTurn(dir) {
    const p = pages.current();
    const target = p + dir;
    if (run.raf || gesture.active || target < 1 || target > pages.total() || !pages.canvas(target)) return false;
    const texPage = dir > 0 ? p : target;
    if (!glReady(texPage)) return false;
    const g = sheetGeom();
    Object.assign(run, { gl: true, texPage, hideDom: dir > 0, geom: g });
    sim.autoTurn({ W: g.W, H: g.H, dir });
    setMode("turn");
    startLoop();
    return true;
  }

  if (!reducedMotion) {
    fx = createPaperGL(els.glCanvas, { onLost: toDom, onRestored: () => idle(layout) });
  }
  const opts = { signal: events.signal };
  els.sheet.addEventListener("pointerdown", onDown, opts);
  els.sheet.addEventListener("pointermove", onMove, opts);
  els.sheet.addEventListener("pointerup", onUp, opts);
  els.sheet.addEventListener("pointercancel", onCancel, opts);
  els.sheet.addEventListener("lostpointercapture", onCancel, opts);
  els.stack.addEventListener("pointerenter", prewarm, opts);
  setMode("idle");

  return {
    layout, flush, animateTurn,
    prewarmSoon: () => idle(prewarm),
    setTabScrub: (inside) => (inside ? gesture.enterTabs() : gesture.leaveTabs()),
    get busy() { return gesture.active || !!run.raf; },
    stats: () => ({ looping: !!run.raf, frames: run.frames, mode: els.stack.dataset.mode, gesture: gesture.mode, armed: gesture.armed, webgl: !!fx && !fx.lost }),
    destroy() {
      toDom();
      events.abort();
      fx?.destroy();
      fx = null;
    },
  };
}

// 手勢零誤觸與紙張物理的純邏輯驗收：死區、模式防翻轉鎖、鬆手門檻、滾輪、彈簧、模擬收斂、FLIP 矩陣。
// 由 npm test（node --test）執行；直接匯入 src 內實際上線的同一份函式，沒有任何 mock。
// 門檻數字來自 src/paperConfig.js；網格不可拉伸的驗收在 paper-mesh.test.mjs。
import assert from "node:assert/strict";
import test from "node:test";
import { GESTURE, PINCH, SPRING } from "../src/paperConfig.js";
import { computeFlipInvert, sheetScreenRect } from "../src/flipLanding.js";
import { MODE, classifyZone, createGesture, createWheelTurner } from "../src/gestureMachine.js";
import { poseToMatrix, stepSpring } from "../src/paperPhysics.js";
import { createPaperSim } from "../src/paperSim.js";
import { H, W, holdFrame } from "./helpers.mjs";

function press(opts = {}) {
  const g = createGesture();
  g.start({ x: 300, y: 400, t: 0, pointerType: "mouse", zone: "body", canTurnNext: true, canTurnPrev: true, ...opts });
  return g;
}
const moveTo = (g, dx, dy, t) => g.move({ x: 300 + dx, y: 400 + dy, t });

test("死區內不鎖模式：未按滿 1.1 秒往左右滑都鎖翻書，按滿 1.1 秒才解鎖抽出", () => {
  const mouse = press();
  assert.equal(moveTo(mouse, 9, 2, 16).mode, MODE.PINCH_HOLD);
  assert.equal(moveTo(mouse, -9, -3, 32).mode, MODE.PINCH_HOLD, "死區內來回晃可以反悔");
  const quickRight = moveTo(mouse, 14, 2, 48);
  assert.equal(quickRight.mode, MODE.TURN_PAGE, "未長按直接往右滑＝翻回上一頁");
  assert.equal(quickRight.turnDir, -1);

  const armed = press();
  moveTo(armed, 2, 1, GESTURE.holdExtractMs + 50);
  assert.equal(armed.armed, true, "按滿 1.1 秒解鎖抽出");
  assert.equal(moveTo(armed, 18, 2, GESTURE.holdExtractMs + 80).mode, MODE.PULL_EXTRACT);

  const touch = press({ pointerType: "touch" });
  assert.equal(moveTo(touch, -13, 0, 16).mode, MODE.PINCH_HOLD, "觸控死區是 14px");
  assert.equal(moveTo(touch, -16, 0, 32).mode, MODE.TURN_PAGE);
});

test("角度錐：不夠水平時滑鼠留在捏角、觸控把垂直滑動還給瀏覽器", () => {
  const mouse = press();
  assert.equal(moveTo(mouse, 20, 17, 16).mode, MODE.PINCH_HOLD, "20/17 < 1.25 不鎖");
  assert.equal(moveTo(mouse, 60, 17, 32).mode, MODE.TURN_PAGE, "未長按水平明確即翻頁");

  const touch = press({ pointerType: "touch" });
  const out = moveTo(touch, 4, 30, 16);
  assert.equal(out.yielded, true);
  assert.equal(touch.mode, MODE.IDLE);
  assert.equal(GESTURE.cone.touch, 1.3);
});

test("模式鎖：鎖入翻頁後往右反推只會取消，30 次混合測試誤抽出 0 次", () => {
  let wrong = 0;
  for (let i = 0; i < 30; i += 1) {
    const g = press({ pointerType: i % 2 ? "touch" : "mouse" });
    moveTo(g, -40 - i, 3, 16);
    assert.equal(g.mode, MODE.TURN_PAGE);
    const back = moveTo(g, 60 + i * 12, -4, 200);
    assert.equal(back.mode, MODE.TURN_PAGE, "反推超過原點仍是翻頁模式");
    const out = g.release({ t: 210 }, W);
    if (out.type.startsWith("extract")) wrong += 1;
    assert.equal(out.type, "turn-cancel");
  }
  assert.equal(wrong, 0);
});

test("模式鎖：按滿 1.1 秒鎖入抽出後往左反推只會取消，絕不翻頁", () => {
  for (let i = 0; i < 20; i += 1) {
    const g = press();
    g.arm();
    moveTo(g, 30 + i, 2, GESTURE.holdExtractMs + 20);
    assert.equal(g.mode, MODE.PULL_EXTRACT);
    assert.equal(moveTo(g, -80 - i * 15, 5, GESTURE.holdExtractMs + 200).mode, MODE.PULL_EXTRACT);
    assert.equal(g.release({ t: GESTURE.holdExtractMs + 210 }, W).type, "extract-cancel");
  }
});

test("全紙面直接往右滑＝回上一頁；第一頁沒有上一頁時不誤抽、只回彈", () => {
  assert.equal(classifyZone(20, "mouse"), "left-edge");
  assert.equal(classifyZone(30, "mouse"), "body");
  assert.equal(classifyZone(31, "touch"), "left-edge");

  const prev = press({ zone: "body" });
  const lockedPrev = moveTo(prev, 30, 0, 16);
  assert.equal(lockedPrev.mode, MODE.TURN_PAGE);
  assert.equal(lockedPrev.turnDir, -1);
  moveTo(prev, 150, 0, 300);
  assert.equal(prev.release({ t: 500 }, W).type, "turn-commit");

  const firstPage = press({ zone: "body", canTurnPrev: false });
  assert.equal(moveTo(firstPage, 120, 0, 80).mode, MODE.TURN_PAGE);
  assert.equal(firstPage.release({ t: 100 }, W).type, "turn-cancel", "第 1 頁短右滑絕不誤抽");
});

test("鬆手門檻：輕滑翻頁、長按蓄力後拉出；最後一頁不能翻、停住再放不算甩", () => {
  const far = press();
  moveTo(far, -0.25 * W, 0, 400);
  assert.equal(far.release({ t: 600 }, W).type, "turn-commit");

  const short = press();
  moveTo(short, -40, 0, 400);
  assert.equal(short.release({ t: 600 }, W).type, "turn-cancel");

  const flick = press();
  moveTo(flick, -20, 0, 16);
  moveTo(flick, -60, 0, 32);
  assert.equal(flick.release({ t: 40 }, W).type, "turn-commit", "快速往左甩也算翻頁");

  const lastPage = press({ canTurnNext: false });
  moveTo(lastPage, -200, 0, 400);
  assert.equal(lastPage.release({ t: 410 }, W).type, "turn-cancel");

  const pull = press();
  pull.arm();
  moveTo(pull, 0.31 * W, 0, GESTURE.holdExtractMs + 400);
  assert.equal(pull.release({ t: GESTURE.holdExtractMs + 600 }, W).type, "extract-commit");

  const pullFlick = press();
  pullFlick.arm();
  moveTo(pullFlick, 30, 0, GESTURE.holdExtractMs + 16);
  moveTo(pullFlick, 0.16 * W, 0, GESTURE.holdExtractMs + 48);
  assert.equal(pullFlick.release({ t: GESTURE.holdExtractMs + 56 }, W).type, "extract-commit");

  const stale = press();
  stale.arm();
  moveTo(stale, 30, 0, GESTURE.holdExtractMs + 16);
  moveTo(stale, 0.16 * W, 0, GESTURE.holdExtractMs + 48);
  assert.equal(stale.release({ t: GESTURE.holdExtractMs + 400 }, W).type, "extract-cancel", "停住超過 90ms 再放不算甩動");

  const tap = press();
  assert.equal(tap.release({ t: 80 }, W).type, "tap");
});

test("滾輪／雙指：累積水平 90px 翻一頁，冷卻內不連翻，垂直為主不理會", () => {
  const wheel = createWheelTurner();
  assert.equal(wheel.feed({ deltaX: 30, deltaY: 80, t: 0 }), 0);
  assert.equal(wheel.feed({ deltaX: 40, deltaY: 2, t: 10 }), 0);
  assert.equal(wheel.feed({ deltaX: 40, deltaY: 2, t: 20 }), 0);
  assert.equal(wheel.feed({ deltaX: 40, deltaY: 2, t: 30 }), 1);
  for (let t = 40; t < 30 + GESTURE.wheelCooldownMs; t += 10) {
    assert.equal(wheel.feed({ deltaX: 60, deltaY: 0, t }), 0, "慣性尾巴在冷卻內被吃掉");
  }
  assert.equal(wheel.feed({ deltaX: -120, deltaY: 0, t: 30 + GESTURE.wheelCooldownMs + 50 }), -1);
  const outputs = new Set();
  for (let i = 0; i < 200; i += 1) outputs.add(createWheelTurner().feed({ deltaX: i * 7 - 700, deltaY: 0, t: i }));
  assert.deepEqual([...outputs].sort(), [-1, 0, 1], "滾輪只會回報翻頁方向，沒有抽出這條路");
});

test("彈簧阻尼比落在真紙範圍：回彈俐落、過衝 < 2%、0.6 秒內停穩", () => {
  assert.ok(SPRING.zeta >= 0.78 && SPRING.zeta <= 1.05);
  for (const k of [SPRING.kPos, SPRING.kRot]) {
    const s = { x: 0, v: 0 };
    let peak = 0;
    for (let i = 0; i < 36; i += 1) {
      stepSpring(s, 1, k, SPRING.zeta, 1 / 60);
      peak = Math.max(peak, s.x);
    }
    assert.ok(peak < 1.02, `過衝 ${((peak - 1) * 100).toFixed(2)}%`);
    assert.ok(Math.abs(s.x - 1) < 0.01);
  }
});

test("模擬：捏角放手後連續停穩才回報 rest；抽出時抓點 1:1 跟手、遠角滯後成偏航", () => {
  const { sim } = holdFrame(W, H, 0.3);
  sim.release(false);
  let frames = 0;
  let frame;
  do {
    frame = sim.step(1 / 60);
    frames += 1;
  } while (!frame.finished && frames < 240);
  assert.equal(frame.finished, "rest");
  assert.ok(frame.maxZ < 0.15 && frames < 120, `${frames} 幀內回到平貼`);

  const pull = holdFrame(W, H, 0.2).sim;
  pull.lockPull();
  for (let i = 1; i <= 12; i += 1) {
    pull.drag(i * 14, 0);
    frame = pull.step(1 / 60);
  }
  assert.equal(frame.pose.tx, 168, "抓點不落後游標");
  assert.ok(frame.pose.rot > 0.02 && frame.pose.rot <= 0.14, "抓下緣往右拉，上緣落後形成逆時針偏航");
  assert.ok(frame.pinch.angle > PINCH.holdAngle && frame.pinch.angle <= PINCH.dragAngle);
  pull.drag(-300, 0);
  frame = pull.step(1 / 60);
  assert.equal(frame.mode, "pinch", "抽出模式往左推不會變成翻頁幾何");
  assert.ok(frame.pose.tx > -300 * 0.2, "往左只有阻力回彈");
});

test("模擬：翻頁鎖定後先攤平捏角再捲；達標放手翻到底，未達標回原頁，往右反推不產生位移", () => {
  const run = (commit) => {
    const { sim } = holdFrame(W, H, 0.2);
    sim.lockTurn(1, true);
    let frame;
    for (let i = 1; i <= 20; i += 1) {
      sim.drag(-i * 8, 0);
      frame = sim.step(1 / 60);
    }
    assert.equal(frame.mode, "curl");
    sim.drag(240, 0);
    for (let i = 0; i < 30; i += 1) frame = sim.step(1 / 60);
    assert.equal(frame.pose.tx, 0, "翻頁模式永遠沒有抽出位移");
    sim.drag(-160, 0);
    sim.release(commit, commit ? -0.6 : 0);
    let guard = 0;
    do {
      frame = sim.step(1 / 60);
      guard += 1;
    } while (!frame.finished && guard < 400);
    return frame.finished;
  };
  assert.equal(run(true), "turn-next");
  assert.equal(run(false), "rest");

  const auto = createPaperSim();
  auto.autoTurn({ W, H, dir: -1 });
  let frame = auto.step(1 / 60);
  assert.ok(frame.alpha < 0.05, "上一頁從左邊近乎透明地淡入飛回");
  for (let i = 0; i < 400 && !frame.finished; i += 1) frame = auto.step(1 / 60);
  assert.equal(frame.finished, "turn-prev");

  // 回歸防護：按住微翹後馬上往右輕滑翻上一頁，第一幀絕不可平貼閃出上一頁（alpha 必須近 0）。
  const { sim: rev } = holdFrame(W, H, 0.2);
  rev.lockTurn(-1, true);
  const firstRev = rev.step(1 / 60);
  assert.equal(firstRev.mode, "curl", "往右回上一頁直接進圓錐，不走 flatten 閃現");
  assert.ok(firstRev.alpha < 0.05, `首幀不可閃現完整上一頁，實得 alpha=${firstRev.alpha}`);

  // 回歸防護：第 1 頁沒有上一頁（canTurn=false）時往右撥，紙張必須保持實心不透明（alpha=1），絕不可變透明露出底下第 2 頁。
  const { sim: p1 } = holdFrame(W, H, 0.15);
  p1.lockTurn(-1, false);
  p1.drag(60, 0);
  const p1Frame = p1.step(1 / 60);
  assert.equal(p1Frame.mode, "pinch", "第 1 頁往右撥維持 pinch 阻尼，不進 curl");
  assert.equal(p1Frame.alpha, 1, "第 1 頁往右撥必須維持 alpha=1，絕不可露出底下第 2 頁");
  assert.ok(p1Frame.pose.tx >= 0 && p1Frame.pose.tx <= 14, "僅給極小彈性阻力位移");
  p1.release(false, 0);
  let p1End = p1Frame;
  for (let i = 0; i < 200 && !p1End.finished; i += 1) p1End = p1.step(1 / 60);
  assert.equal(p1End.finished, "rest", "放手後平穩回到第 1 頁靜止態");
});

test("FLIP：等比倍率取較小邊、位移對齊兩者中心；姿態矩陣讓抓點在純旋轉下不動", () => {
  const first = { cx: 640, cy: 420, width: 392, height: 556 };
  const last = { left: 470, top: 760, width: 32, height: 45.4 };
  const inv = computeFlipInvert(first, last);
  assert.equal(inv.scale, Math.min(392 / 32, 556 / 45.4));
  assert.equal(last.left + last.width / 2 + inv.dx, first.cx);
  assert.equal(last.top + last.height / 2 + inv.dy, first.cy);
  assert.ok(last.width * inv.scale <= first.width + 1e-9 && last.height * inv.scale <= first.height + 1e-9, "不放大超過原紙、不壓扁");

  const pose = { tx: 150, ty: -12, rot: 0.1, pivotX: 180, pivotY: -260, scale: 1 };
  const m = poseToMatrix(pose);
  const gx = pose.pivotX;
  const gy = -pose.pivotY;
  assert.ok(Math.abs(m.a * gx + m.c * gy + m.e - (gx + 150)) < 1e-9, "抓點只平移、不被旋轉帶走");
  assert.ok(Math.abs(m.b * gx + m.d * gy + m.f - (gy + 12)) < 1e-9);
  const rect = sheetScreenRect({ left: 444, top: 100, width: 392, height: 556 }, m);
  assert.ok(Math.abs(rect.cx - (640 + m.e)) < 1e-9 && rect.deg < 0, "螢幕上逆時針＝CSS 負角度");
  assert.deepEqual(sheetScreenRect({ left: 0, top: 0, width: 10, height: 20 }, null), { cx: 5, cy: 10, width: 10, height: 20, deg: 0 });
});

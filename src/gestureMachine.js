// 零誤觸手勢狀態機：直接往左／往右滑＝像翻書一樣翻下一頁／上一頁；按住至少 1.1 秒捏緊紙角才解鎖抽出。
// 由 src/paperStage.js 餵指標事件、src/main.js 餵滾輪事件；tests/gesture-and-physics.test.mjs 驗鎖定規則。
// 死區、角度錐、長按蓄力門檻（holdExtractMs）、滾輪門檻都在 src/paperConfig.js 的 GESTURE。
import { GESTURE } from "./paperConfig.js";
import { shouldCommitPull, shouldCommitTurn } from "./paperPhysics.js";

export const MODE = Object.freeze({
  IDLE: "IDLE",
  PINCH_HOLD: "PINCH_HOLD",
  TURN_PAGE: "TURN_PAGE",
  PULL_EXTRACT: "PULL_EXTRACT",
  TAB_SCRUB: "TAB_SCRUB",
});

const inputKind = (pointerType) => (pointerType === "touch" ? "touch" : "mouse");

// 保留區域工具函式供單元測試與語意查詢。
export function classifyZone(localX, pointerType) {
  return localX <= GESTURE.edgeZone[inputKind(pointerType)] ? "left-edge" : "body";
}

export function createGesture() {
  let mode = MODE.IDLE;
  let s = null;

  function start({ x, y, t, pointerType, zone = "body", canTurnNext = true, canTurnPrev = false }) {
    const kind = inputKind(pointerType);
    s = { x0: x, y0: y, x, y, t0: t, t, vx: 0, kind, zone, canTurnNext, canTurnPrev, turnDir: 0, armed: false };
    mode = MODE.PINCH_HOLD;
    return mode;
  }

  function arm() {
    if (!s || mode !== MODE.PINCH_HOLD || s.armed) return false;
    s.armed = true;
    return true;
  }

  // 未滿 1.1 秒長按就直接滑動＝翻書（往左下一頁、往右上一頁）；按滿 1.1 秒蓄力解鎖後滑動＝抽出此頁。
  function lockIntent(dx) {
    if (s.armed) {
      return MODE.PULL_EXTRACT;
    }
    s.turnDir = dx < 0 ? 1 : -1;
    return MODE.TURN_PAGE;
  }

  function move({ x, y, t }) {
    if (!s) return null;
    const dt = Math.max(8, t - s.t);
    s.vx = 0.6 * ((x - s.x) / dt) + 0.4 * s.vx;
    Object.assign(s, { x, y, t });
    if (mode === MODE.PINCH_HOLD && !s.armed && t - s.t0 >= GESTURE.holdExtractMs) {
      s.armed = true;
    }
    const dx = x - s.x0;
    const dy = y - s.y0;
    let locked = false;
    if (mode === MODE.PINCH_HOLD && Math.hypot(dx, dy) > GESTURE.deadzone[s.kind]) {
      if (Math.abs(dx) >= GESTURE.cone[s.kind] * Math.abs(dy)) {
        // 模式只在這裡決定一次；之後往哪個方向反悔都只能取消，不會中途換成另一種動作。
        mode = lockIntent(dx);
        locked = true;
      } else if (s.kind === "touch" && !s.armed) {
        // 未蓄力時的手機垂直滑動交還給瀏覽器捲頁；滑鼠或已捏緊狀態不中斷。
        s = null;
        mode = MODE.IDLE;
        return { mode, locked: false, yielded: true, armed: false, dx, dy, vx: 0, turnDir: 0 };
      }
    }
    return { mode, locked, yielded: false, armed: s.armed, dx, dy, vx: s.vx, turnDir: s.turnDir };
  }

  function finish(t, width, cancelled) {
    if (!s) return { type: "none", dir: 0, dx: 0, vx: 0, armed: false };
    const dx = s.x - s.x0;
    const vx = t - s.t > GESTURE.staleMs ? 0 : s.vx;
    const dir = s.turnDir;
    const armed = s.armed;
    let type = cancelled ? "none" : armed ? "extract-cancel" : "tap";
    if (mode === MODE.TURN_PAGE) {
      const allowed = dir > 0 ? s.canTurnNext : s.canTurnPrev;
      type = !cancelled && allowed && shouldCommitTurn(dx, vx, width, dir) ? "turn-commit" : "turn-cancel";
    } else if (mode === MODE.PULL_EXTRACT) {
      type = !cancelled && shouldCommitPull(dx, vx, width) ? "extract-commit" : "extract-cancel";
    }
    s = null;
    mode = MODE.IDLE;
    return { type, dir, dx, vx, armed };
  }

  return {
    get mode() { return mode; },
    get active() { return s !== null; },
    get armed() { return !!s?.armed; },
    get kind() { return s ? s.kind : "mouse"; },
    get deadzone() { return GESTURE.deadzone[s ? s.kind : "mouse"]; },
    start,
    arm,
    move,
    release: ({ t }, width) => finish(t, width, false),
    cancel: (width) => finish(Infinity, width, true),
    enterTabs() { if (mode === MODE.IDLE) mode = MODE.TAB_SCRUB; },
    leaveTabs() { if (mode === MODE.TAB_SCRUB) mode = MODE.IDLE; },
  };
}

// 觸控板雙指／水平滾輪：只累積水平為主的位移，達門檻翻一頁後進冷卻；這條路永遠只翻頁、不抽出。
export function createWheelTurner() {
  let acc = 0;
  let coolUntil = -Infinity;
  let lastT = -Infinity;
  return {
    feed({ deltaX, deltaY, t }) {
      if (t < coolUntil) {
        acc = 0;
        return 0;
      }
      if (Math.abs(deltaX) <= Math.abs(deltaY)) return 0;
      if (t - lastT > GESTURE.wheelIdleMs) acc = 0;
      lastT = t;
      acc += deltaX;
      if (Math.abs(acc) < GESTURE.wheelThreshold) return 0;
      const dir = acc > 0 ? 1 : -1;
      acc = 0;
      coolUntil = t + GESTURE.wheelCooldownMs;
      return dir;
    },
  };
}

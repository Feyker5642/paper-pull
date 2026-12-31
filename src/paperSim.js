// 紙張動態模擬：把「手勢目標」經二階阻尼彈簧變成每幀的捏角角度、紙身平移／偏航、翻頁進度。
// 由 src/paperStage.js 每幀呼叫 step()；不碰 DOM 與 WebGL，tests/gesture-and-physics.test.mjs 直接驗。
// 手感數值在 src/paperConfig.js（PINCH／SPRING／BODY／CURL／SETTLE）。
import { BODY, CURL, GESTURE, MESH, PINCH, SETTLE, SPRING } from "./paperConfig.js";
import { clamp, curlParams, smoothstep } from "./paperDeform.js";
import { stepSpring } from "./paperPhysics.js";

const spring = () => ({ x: 0, v: 0 });

// 角落實際抬升高度：圓弧段＋過帶後的筆直切面段。
export function cornerLift(band, angle) {
  if (angle < 1e-4) return 0;
  const R = band / angle;
  return R * (1 - Math.cos(angle)) + (PINCH.cornerReach - 1) * band * Math.sin(angle);
}

export function createPaperSim() {
  const s = { kind: "idle" };

  // gx, gy：抓點（紙中心為原點、y 朝上）；按住期間隨 holdTime 持續蓄積紙角張力。
  function begin({ W, H, gx, gy, pinch = true }) {
    const diag = Math.hypot(W, H);
    const cx = gx >= 0 ? W / 2 : -W / 2;
    const cy = gy > 0 ? H / 2 : -H / 2;
    const near = 1 - clamp(Math.hypot(gx - cx, gy - cy) / (0.5 * diag), 0, 1);
    const strength = pinch ? PINCH.minStrength + (1 - PINCH.minStrength) * smoothstep(0, 1, near) : 0;
    Object.assign(s, {
      kind: "pinch", held: true, armed: false, resist: false, holdTime: 0, nudgeBoost: 0, W, H, diag, gx, gy, cx, cy, strength,
      band: PINCH.band * diag, dir0: [cx / (0.5 * diag), cy / (0.5 * diag)], dir: [cx / (0.5 * diag), cy / (0.5 * diag)],
      angle: spring(), angleGoal: PINCH.holdAngle * strength, lift: spring(), rot: spring(),
      px: spring(), py: spring(), lx: spring(), ly: spring(), tx: 0, ty: 0,
      prog: spring(), progGoal: 0, turnDir: 0, canTurn: true, flipY: gy > 0, stable: 0,
    });
  }

  // 死區內的微動：只改折線方向與微加翹角，不移動紙也不鎖模式。
  function nudge(mx, my, deadzone) {
    const k = PINCH.nudge / deadzone;
    const x = s.dir0[0] + mx * k;
    const y = s.dir0[1] + my * k;
    const len = Math.hypot(x, y) || 1;
    s.dir = [x / len, y / len];
    s.nudgeBoost = 0.14 * Math.min(1, Math.hypot(mx, my) / deadzone);
  }

  function setArmed(on) {
    s.armed = !!on;
  }

  function lockPull() {
    s.armed = true;
    s.kind = "pull";
  }

  function lockTurn(dir, canTurn) {
    s.armed = false;
    s.turnDir = dir;
    s.canTurn = canTurn;
    // 第 1 頁沒有上一頁（dir < 0 且 !canTurn）：絕不可進 turn(prog=1, alpha=0)，否則第 1 頁會整張變透明露出底下第 2 頁。
    // 改留在 pinch 模式給極小彈性阻力，維持 alpha=1 實心不閃跳。
    if (dir < 0 && !canTurn) {
      s.resist = true;
      s.kind = "pinch";
      s.angleGoal = PINCH.holdAngle * 0.45 * s.strength;
      return;
    }
    s.resist = false;
    s.angleGoal = 0;
    s.prog.x = dir > 0 ? 0 : 1;
    s.progGoal = s.prog.x;
    // 往右翻回上一頁時貼圖已換成 p-1：絕不能走 flatten 把整張 p-1 平貼閃一幀，直接進 turn（prog=1, alpha=0）從左邊柔順帶入。
    if (dir < 0) {
      s.angle.x = 0;
      s.angle.v = 0;
      s.lift.x = 0;
      s.lift.v = 0;
      s.kind = "turn";
      return;
    }
    // 往左翻下一頁畫的仍是當前頁 p：先把捏角快速攤平再接圓錐捲曲。
    s.kind = s.angle.x > 0.02 ? "flatten" : "turn";
  }

  // 鍵盤／滾輪／微鍵觸發的整頁翻動：像真的翻書一樣柔和完成。
  function autoTurn({ W, H, dir }) {
    begin({ W, H, gx: W / 2, gy: -H / 2, pinch: false });
    lockTurn(dir, true);
    s.held = false;
    s.progGoal = dir > 0 ? 1 : 0;
  }

  // dx、dy 是螢幕座標位移（dy 朝下為正）。
  function drag(dx, dy) {
    if (s.kind === "pull") {
      s.tx = dx >= 0 ? dx : dx * BODY.leftResist;
      s.ty = clamp(-dy * BODY.yFollow, -BODY.yMax, BODY.yMax);
      return;
    }
    if (s.resist) {
      // 第一頁沒有上一頁：往右輕撥只給小幅阻尼位移，紙張保持實心（alpha=1）絕不露出底下第 2 頁。
      s.tx = clamp(dx * 0.06, 0, 14);
      s.ty = clamp(-dy * 0.04, -6, 6);
      return;
    }
    const along = clamp((-s.turnDir * dx) / (CURL.dragSpan * s.W), 0, s.canTurn ? 1 : CURL.noTurnMax);
    s.progGoal = s.turnDir > 0 ? along : 1 - along;
  }

  // commit=true：翻頁補到終點；false：全部回原位。限制初速上限避免翻書過快閃眼。
  function release(commit, vx = 0) {
    s.held = false;
    s.armed = false;
    s.resist = false;
    s.angleGoal = 0;
    s.tx = 0;
    s.ty = 0;
    if (s.kind === "flatten" || s.kind === "turn") {
      s.progGoal = commit === (s.turnDir > 0) ? 1 : 0;
      const cap = CURL.maxFlickVel;
      s.prog.v = clamp((-vx * 1000) / (CURL.dragSpan * s.W), -cap, cap);
    }
  }

  function stepBody(dt) {
    const pulling = s.kind === "pull" && s.held;
    const pinching = s.kind === "pinch" && s.held && !s.resist;
    if (pinching) {
      s.holdTime += dt;
      const charge = smoothstep(0, GESTURE.holdExtractMs / 1000, s.holdTime);
      const baseAngle = PINCH.holdAngle + (PINCH.armedAngle - PINCH.holdAngle) * charge;
      s.angleGoal = Math.min(PINCH.dragAngle, baseAngle * s.strength * (1 + s.nudgeBoost));
    }
    if (pulling) {
      // 抓點 1:1 跟手（不飄）；另一組彈簧只記「紙身落後多少」，用來驅動偏航與翹角。
      s.px.v = (s.tx - s.px.x) / dt;
      s.py.v = (s.ty - s.py.x) / dt;
      s.px.x = s.tx;
      s.py.x = s.ty;
      stepSpring(s.lx, s.tx, SPRING.kPos, SPRING.zeta, dt);
      stepSpring(s.ly, s.ty, SPRING.kPos, SPRING.zeta, dt);
    } else {
      stepSpring(s.px, s.tx, SPRING.kPos, SPRING.zeta, dt);
      stepSpring(s.py, s.ty, SPRING.kPos, SPRING.zeta, dt);
      Object.assign(s.lx, s.px);
      Object.assign(s.ly, s.py);
    }
    const lagX = s.px.x - s.lx.x;
    const lagY = s.py.x - s.ly.x;
    const pull = clamp(s.px.x / (0.5 * s.W), 0, 1);
    const rx = -s.gx / (0.5 * s.diag);
    const ry = -s.gy / (0.5 * s.diag);
    const armedRot = s.armed && !pulling ? BODY.rotArmed * (s.cy < 0 ? 1 : -1) : 0;
    const rotGoal = clamp(
      armedRot + BODY.rotStatic * pull * clamp(ry * 2, -1, 1) + BODY.lagGain * (ry * lagX - rx * lagY),
      -BODY.rotMax, BODY.rotMax,
    );
    stepSpring(s.rot, rotGoal, SPRING.kRot, SPRING.zeta, dt);
    const liftGoal = pulling ? BODY.liftBase + BODY.liftPull * pull : s.armed ? BODY.liftArmed : 0;
    stepSpring(s.lift, liftGoal, SPRING.kPos, SPRING.zeta, dt);
    if (pulling) {
      const bend = PINCH.armedAngle * s.strength + BODY.lagBend * Math.hypot(lagX, lagY) + BODY.pullBend * pull;
      s.angleGoal = Math.min(PINCH.dragAngle, bend);
    }
    const flattening = s.kind === "flatten";
    stepSpring(s.angle, s.angleGoal, flattening ? SPRING.kFlatten : SPRING.kPinch, flattening ? 1 : SPRING.zeta, dt);
    s.angle.x = clamp(s.angle.x, 0, PINCH.dragAngle);
    if (flattening && s.angle.x < 0.02) {
      s.angle.x = 0;
      s.kind = "turn";
    }
  }

  function bodyFrame() {
    const reach = s.band * PINCH.cornerReach;
    const maxZ = s.lift.x + cornerLift(s.band, s.angle.x);
    const still = maxZ < SETTLE.z && Math.hypot(s.px.x, s.py.x) < SETTLE.shift && Math.abs(s.rot.x) < SETTLE.rot
      && Math.hypot(s.px.v, s.py.v) < SETTLE.vel && Math.abs(s.angle.v) * s.band < SETTLE.vel;
    return {
      mode: "pinch", alpha: 1, maxZ, still,
      pinch: {
        hx: s.cx - s.dir[0] * reach, hy: s.cy - s.dir[1] * reach, dx: s.dir[0], dy: s.dir[1],
        band: s.band, angle: s.angle.x, pivotX: s.gx, pivotY: s.gy,
        rot: s.rot.x, shiftX: s.px.x, shiftY: s.py.x, lift: s.lift.x,
      },
    };
  }

  function turnFrame(dt) {
    const k = s.held ? SPRING.kTurnDrag : SPRING.kTurn;
    stepSpring(s.prog, s.progGoal, k, SPRING.zetaTurn, dt);
    s.prog.x = clamp(s.prog.x, 0, 1);
    const curl = curlParams(s.prog.x, s.W, s.H, s.flipY);
    const still = Math.abs(s.prog.x - s.progGoal) < 0.006 && Math.abs(s.prog.v) < 0.04;
    return { mode: "curl", alpha: curl.fade, maxZ: s.prog.x > 0 ? curl.radius * 2 : 0, still, curl };
  }

  // 回傳一幀的幾何參數；finished 非空代表可以原子切回 DOM（連續 SETTLE.frames 幀停穩才算）。
  function step(dt) {
    const turning = s.kind === "turn";
    if (!turning) stepBody(dt);
    const frame = s.kind === "turn" ? turnFrame(turning ? dt : 0) : bodyFrame();
    s.stable = !s.held && frame.still ? s.stable + 1 : 0;
    frame.finished = null;
    if (s.stable >= SETTLE.frames) {
      const turned = s.kind === "turn" && s.canTurn && s.progGoal === (s.turnDir > 0 ? 1 : 0);
      frame.finished = turned ? (s.turnDir > 0 ? "turn-next" : "turn-prev") : "rest";
    }
    frame.kind = s.kind;
    frame.turnDir = s.turnDir;
    frame.pose = {
      tx: s.px.x, ty: s.py.x + s.lift.x * MESH.viewTilt, rot: s.rot.x, pivotX: s.gx, pivotY: s.gy,
      scale: MESH.focal / (MESH.focal - s.lift.x),
    };
    return frame;
  }

  return {
    begin, nudge, setArmed, lockPull, lockTurn, autoTurn, drag, release, step,
    get kind() { return s.kind; },
    get held() { return !!s.held; },
    get armed() { return !!s.armed; },
    get turnDir() { return s.turnDir; },
    get willTurn() { return s.kind !== "idle" && !s.held && s.canTurn && s.turnDir !== 0 && s.progGoal === (s.turnDir > 0 ? 1 : 0); },
    reset() { s.kind = "idle"; s.held = false; s.armed = false; },
  };
}

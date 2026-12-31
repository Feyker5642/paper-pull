// 零依賴 WebGL2（自動降級 WebGL1）紙張渲染器：透明出血畫布、40×56 可展網格、頁面貼圖、context 遺失恢復。
// 由 src/paperStage.js 建立並每幀呼叫 draw()；回傳 null 代表此裝置沒有 WebGL，上層改走純 DOM。
// 出血區大小在 src/paperConfig.js 的 RENDER.bleed，材質與陰影強度在 PAPER／SHADOW。
import { MESH, PAPER, RENDER, SHADOW } from "./paperConfig.js";
import { buildGrid, createBuffers, deformCurl, deformPinch } from "./paperDeform.js";
import { bakeFiberTexture } from "./paperFiber.js";
import { bindAttribs, createProgram, makeBuffer, setUniforms } from "./glUtil.js";
import { PAPER_FS, PAPER_VS, SHADOW_FS, SHADOW_VS } from "./paperShaders.js";

const CTX = { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: false };
const FIBER_SIZE = 256;
let fiberPixels = null;

function paperConstants() {
  const [lx, ly, lz] = PAPER.light;
  const len = Math.hypot(lx, ly, lz);
  const light = [lx / len, ly / len, lz / len];
  // 平紙正視時 Fujii 模型的回傳值；取倒數當增益，平紙亮度就嚴格等於 1。
  const flat = (Math.PI * light[2]) / (Math.PI + PAPER.roughness * (Math.PI / 2 - 2 / 3));
  return {
    uLight: light, uFlatGain: 1 / flat, uRough: PAPER.roughness, uAmbient: PAPER.ambient,
    uBack: PAPER.backRgb.map((v) => v / 255), uFiberAmt: PAPER.fiberStrength, uFiberTile: PAPER.fiberTilePx,
    uBleed: PAPER.bleedInk, uAoFront: PAPER.foldAoFront, uAoBack: PAPER.foldAoBack,
    uTension: PAPER.tensionShade, uEdge: PAPER.edgeLine, uFocal: MESH.focal, uDepth: MESH.depthRange, uTilt: MESH.viewTilt,
  };
}

export function createPaperGL(canvas, { onLost, onRestored } = {}) {
  let gl = canvas.getContext("webgl2", CTX);
  const isGL2 = !!gl;
  if (!gl) gl = canvas.getContext("webgl", CTX);
  if (!gl) return null;

  const st = { lost: false, W: 0, H: 0, dpr: 1, center: [0, 0], size: [1, 1], textures: new Map() };
  const consts = paperConstants();
  const events = new AbortController();
  let res = null;

  function build() {
    // DOM 畫布是 sRGB；兩邊色域講好同一種，交接那一幀才不會偏色。
    if ("drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = "srgb";
    if ("unpackColorSpace" in gl) gl.unpackColorSpace = "srgb";
    const paper = createProgram(gl, PAPER_VS, PAPER_FS, ["aPos", "aRest", "aNrm", "aAux"]);
    const shadow = createProgram(gl, SHADOW_VS, SHADOW_FS, ["aPos", "aRest"]);
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    const aniso = ext ? { ext, max: Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) } : null;
    fiberPixels = fiberPixels || bakeFiberTexture(FIBER_SIZE);
    const fiber = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, fiber);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, FIBER_SIZE, FIBER_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, fiberPixels);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const err = gl.getError();
    if (err) console.warn("[paper-pull] WebGL 初始化回報錯誤碼", err);
    return { paper, shadow, aniso, fiber, mesh: null, skirt: null };
  }

  function makeMesh(grid, withNormals) {
    const out = createBuffers(grid.count);
    if (!withNormals) {
      out.nrm = null;
      out.aux = null;
    }
    return {
      grid, out,
      rest: makeBuffer(gl, gl.ARRAY_BUFFER, grid.rest, gl.STATIC_DRAW),
      pos: makeBuffer(gl, gl.ARRAY_BUFFER, out.pos, gl.DYNAMIC_DRAW),
      nrm: withNormals ? makeBuffer(gl, gl.ARRAY_BUFFER, out.nrm, gl.DYNAMIC_DRAW) : null,
      aux: withNormals ? makeBuffer(gl, gl.ARRAY_BUFFER, out.aux, gl.DYNAMIC_DRAW) : null,
      index: makeBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, grid.indices, gl.STATIC_DRAW),
    };
  }

  function freeMesh(m) {
    if (m) [m.rest, m.pos, m.nrm, m.aux, m.index].forEach((b) => b && gl.deleteBuffer(b));
  }

  function buildMeshes() {
    freeMesh(res.mesh);
    freeMesh(res.skirt);
    res.mesh = makeMesh(buildGrid(MESH.cols, MESH.rows, st.W, st.H), true);
    res.skirt = makeMesh(buildGrid(MESH.cols, MESH.rows, st.W, st.H, MESH.shadowSkirt), false);
  }

  // rect＝紙張的 DOMRect；devW/devH＝它的整數物理像素。出血量取整數物理像素，
  // 所以紙在 WebGL 畫布裡的偏移也是整數，z=0 時與 DOM 畫布 1:1 重合。
  function layout(rect, devW, devH) {
    const dpr = devW / rect.width;
    const vw = document.documentElement.clientWidth;
    const b = RENDER.bleed;
    const fit = (want, room) => Math.max(0, Math.min(Math.round(want * dpr), Math.floor(room * dpr)));
    const bl = fit(b.left, rect.left);
    const br = fit(b.right, vw - rect.right);
    const bt = Math.round(b.top * dpr);
    const bb = Math.round(b.bottom * dpr);
    const cw = devW + bl + br;
    const ch = devH + bt + bb;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    Object.assign(canvas.style, { left: `${-bl / dpr}px`, top: `${-bt / dpr}px`, width: `${cw / dpr}px`, height: `${ch / dpr}px` });
    const W = rect.width;
    const H = devH / dpr;
    const resized = Math.abs(W - st.W) > 0.01 || Math.abs(H - st.H) > 0.01;
    Object.assign(st, { W, H, dpr, center: [bl + devW / 2, bb + devH / 2], size: [cw, ch] });
    if (resized && res && !st.lost) buildMeshes();
  }

  // 來源畫布沒換就不重傳；尺寸相同時用 texSubImage2D 覆寫，避免重新配置造成停頓。
  function setTexture(key, source) {
    if (st.lost || !res || !source) return false;
    let t = st.textures.get(key);
    if (t && t.source === source) return true;
    if (!t) {
      t = { tex: gl.createTexture(), w: 0, h: 0 };
      st.textures.set(key, t);
    }
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (t.w === source.width && t.h === source.height) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // WebGL1 不能替非 2 次方貼圖做 mipmap（會整張變黑），所以只有 WebGL2 才開。
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isGL2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (isGL2) gl.generateMipmap(gl.TEXTURE_2D);
    if (res.aniso && res.aniso.max > 1) gl.texParameterf(gl.TEXTURE_2D, res.aniso.ext.TEXTURE_MAX_ANISOTROPY_EXT, res.aniso.max);
    Object.assign(t, { source, w: source.width, h: source.height });
    return true;
  }

  // 只留清單內的頁面貼圖，其餘立即釋放 VRAM。
  function retain(keys) {
    for (const [key, t] of st.textures) {
      if (keys.includes(key)) continue;
      gl.deleteTexture(t.tex);
      st.textures.delete(key);
    }
  }

  function deform(m, frame) {
    if (frame.mode === "curl") deformCurl(m.grid, frame.curl, st.W, st.H, m.out);
    else deformPinch(m.grid, frame.pinch, m.out);
    for (const name of ["pos", "nrm", "aux"]) {
      if (!m[name]) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, m[name]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.out[name]);
    }
  }

  function drawMesh(prog, m, attribs, uniforms) {
    gl.useProgram(prog.program);
    setUniforms(gl, prog, { uCenter: st.center, uCanvas: st.size, uDpr: st.dpr, uDepth: MESH.depthRange, ...uniforms });
    bindAttribs(gl, attribs);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.index);
    gl.drawElements(gl.TRIANGLES, m.grid.indices.length, gl.UNSIGNED_SHORT, 0);
  }

  // 先畫紙（寫深度）再畫陰影（只讀深度）：陰影自然落在桌面與貼桌的紙上，被抬起的部分擋掉。
  function draw(frame, key) {
    const t = st.textures.get(key);
    if (st.lost || !res || !res.mesh || !t) return false;
    const { mesh, skirt } = res;
    deform(mesh, frame);
    deform(skirt, frame);
    gl.viewport(0, 0, st.size[0], st.size[1]);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, res.fiber);
    gl.useProgram(res.paper.program);
    gl.uniform1i(res.paper.loc.uTex, 0);
    gl.uniform1i(res.paper.loc.uFiber, 1);
    drawMesh(res.paper, mesh, [[mesh.pos, 3], [mesh.rest, 2], [mesh.nrm, 3], [mesh.aux, 2]],
      { ...consts, uSize: [st.W, st.H], uAlpha: frame.alpha });

    gl.depthMask(false);
    gl.disableVertexAttribArray(2);
    gl.disableVertexAttribArray(3);
    const shadowUniforms = {
      uHalf: [st.W / 2, st.H / 2], uOffset: SHADOW.offset, uAlpha: frame.alpha, uMaxSigma: SHADOW.castMaxSigma,
      uAo: [SHADOW.ao, SHADOW.aoZ, ...SHADOW.aoSigma], uCs: [SHADOW.cast, SHADOW.castZ, ...SHADOW.castSigma],
    };
    for (const cast of [0, 1]) {
      drawMesh(res.shadow, skirt, [[skirt.pos, 3], [skirt.rest, 2]], { ...shadowUniforms, uCast: cast });
    }
    gl.flush();
    return true;
  }

  function clear() {
    if (st.lost) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    // 不呼叫 preventDefault 的話瀏覽器不會再給 restored 事件。
    event.preventDefault();
    st.lost = true;
    st.textures.clear();
    res = null;
    onLost?.();
  }, { signal: events.signal });

  canvas.addEventListener("webglcontextrestored", () => {
    try {
      res = build();
      st.lost = false;
      if (st.W) buildMeshes();
      onRestored?.();
    } catch (err) {
      console.warn("[paper-pull] WebGL 恢復失敗，維持純 DOM 模式", err);
    }
  }, { signal: events.signal });

  try {
    res = build();
  } catch (err) {
    console.warn("[paper-pull] WebGL 不可用，改用純 DOM 模式", err);
    return null;
  }

  return {
    layout, setTexture, retain, draw, clear,
    hasTexture: (key) => st.textures.has(key),
    get lost() { return st.lost; },
    get ready() { return !st.lost && !!res && !!res.mesh; },
    destroy() {
      events.abort();
      if (st.lost || !res) return;
      retain([]);
      freeMesh(res.mesh);
      freeMesh(res.skirt);
      gl.deleteTexture(res.fiber);
      gl.deleteProgram(res.paper.program);
      gl.deleteProgram(res.shadow.program);
      res = null;
    },
  };
}

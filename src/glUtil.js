// WebGL 小工具：編譯連結著色器、依型別設定 uniform、建立頂點緩衝。
// 只由 src/paperWebGL.js 呼叫；失敗一律丟例外並清掉半成品，讓上層退回純 DOM 模式。
// 這裡沒有手感數值。

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`著色器編譯失敗：${log}`);
  }
  return shader;
}

// attribs 的順序就是固定的 attribute 位置，兩支程式共用同一組緩衝綁定。
export function createProgram(gl, vsSource, fsSource, attribs) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  attribs.forEach((name, i) => gl.bindAttribLocation(program, i, name));
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`著色器連結失敗：${log}`);
  }
  const loc = {};
  const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < total; i += 1) {
    const { name } = gl.getActiveUniform(program, i);
    loc[name] = gl.getUniformLocation(program, name);
  }
  return { program, loc, attribCount: attribs.length };
}

export function setUniforms(gl, prog, values) {
  for (const [name, v] of Object.entries(values)) {
    const l = prog.loc[name];
    if (l == null) continue;
    if (typeof v === "number") gl.uniform1f(l, v);
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
  }
}

export function makeBuffer(gl, target, data, usage) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(target, buffer);
  gl.bufferData(target, data, usage);
  return buffer;
}

// 依序把 [buffer, 每頂點幾個分量] 綁到 attribute 0、1、2…
export function bindAttribs(gl, list) {
  list.forEach(([buffer, size], i) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
  });
}

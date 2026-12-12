// Compare *every* sun depth texel with a full redraw on a different target, at exactly the same pose.
// The reference pass must leave the cached map intact across bot movement, removal and quality changes.
// Run with node tools/qa/submit.mjs perf tools/qa/suites/perf_shadowrect.json --nowait
(() => {
  const g = window.__game, R = g.renderer, r = R.renderer, gl = r.getContext();
  const cache = g.shadowCache, sun = g.level.sun, sm = r.shadowMap;
  const actors = g.bots.map((b) => b.model).filter(Boolean);
  g.paused = true;
  const rows = [], errors = [], check = (ok, label) => { if (!ok) errors.push(label); };
  const prog = gl.createProgram();
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s); gl.deleteShader(s);
  }
  shader(gl.VERTEX_SHADER, `#version 300 es
    void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`);
  shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    uniform highp sampler2D cached;
    uniform highp sampler2D reference;
    out vec4 color;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy) * 8;
      vec3 n = vec3(0.0);
      for (int y=0;y<8;y++) for(int x=0;x<8;x++) {
        float a = texelFetch(cached, p + ivec2(x,y), 0).r;
        float b = texelFetch(reference, p + ivec2(x,y), 0).r;
        n += vec3(a != b, a < 1.0, b < 1.0);
      }
      color = vec4(n / 255.0, 1.0);
    }`);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
  const fbo = gl.createFramebuffer(), output = gl.createTexture(), samp = gl.createSampler();
  gl.samplerParameteri(samp, gl.TEXTURE_COMPARE_MODE, gl.NONE);
  gl.samplerParameteri(samp, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.samplerParameteri(samp, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, output);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 512, 512);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, output, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('incomplete readback target');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  r.resetState();
  function compare(a, b) {
    const w = a.width / 8, h = a.height / 8;
    const ta = r.properties.get(a.depthTexture).__webglTexture, tb = r.properties.get(b.depthTexture).__webglTexture;
    if (!ta || !tb || ta === tb) throw Error('independent depth textures required');
    gl.bindVertexArray(null); gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DITHER);
    gl.colorMask(true, true, true, true); gl.viewport(0, 0, w, h);
    for (const [idx, tex, name] of [[0, ta, 'cached'], [1, tb, 'reference']]) {
      gl.activeTexture(gl.TEXTURE0 + idx); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindSampler(idx, samp); gl.uniform1i(gl.getUniformLocation(prog, name), idx);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixels = new Uint8Array(w*h*4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindSampler(0, null); gl.bindSampler(1, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DITHER);
    r.resetState();
    const err = gl.getError();
    if (err) throw Error('GL error ' + err);
    let different = 0, filled = 0;
    for (let i = 0; i < pixels.length; i += 4) { different += pixels[i]; filled += pixels[i+1]; }
    return { different, filled };
  }
  let counts;
  const render = sm.render;
  sm.render = function (...args) {
    const before = r.info.render.calls, t = r.info.render.triangles;
    const result = render.apply(this, args);
    counts = { calls: r.info.render.calls - before, triangles: r.info.render.triangles - t };
    return result;
  };
  const ref = sun.shadow.map.clone();
  check(actors.length > 0, 'live roster');
  const start = cache.bakes;
  function pass(name, expectBake, expectMotion = false) {
    const n = cache.bakes;
    R.primeShadows();
    const map = sun.shadow.map, size = map.width, drawn = counts;
    const restored = cache.restoredPixels, bakes = cache.bakes - start;
    check(cache.bakes === n + Number(expectBake), name + ' bake count');
    const changed = expectMotion ? compare(map, ref).different : undefined;
    if (expectMotion) check(changed > 0, name + ' actual motion');
    const dirty = cache.dirty;
    try {
      sun.shadow.map = ref;
      cache.enabled = false;
      R.primeShadows();
    } finally {
      sun.shadow.map = map;
      cache.enabled = true; cache.dirty = dirty;
    }
    const { different, filled } = compare(map, ref);
    rows.push({ name, size, bakes, restored, ratio: restored/(size*size), drawn, full: counts, changed, different, filled });
    check(!different && filled > 0 && filled < size * size, name + ' depth');
    if (!expectBake) check(restored > 0 && restored < size*size && drawn.triangles < counts.triangles, name + ' reduced work');
  }
  cache.invalidate();
  pass('bake', true);
  pass('warm', false);
  for (let i = 0; i < actors.length; i++) {
    actors[i].root.position.set(-9 + i * 1.75, 0.35, 12 - 5 * (i % 3));
    actors[i].pivot.rotation.x += 0.1 * (i % 4);
  }
  pass('moved', false, true);
  for (const actor of actors) actor.root.visible = false;
  pass('disappeared', false, true);
  for (const actor of actors) actor.root.visible = true;
  pass('returned', false, true);
  sun.shadow.mapSize.set(1024, 1024);
  pass('low', true); pass('lowWarm', false);
  sun.shadow.mapSize.set(4096, 4096);
  pass('high', true); pass('highWarm', false);
  sm.render = render;
  ref.dispose(); gl.deleteFramebuffer(fbo); gl.deleteTexture(output); gl.deleteSampler(samp); gl.deleteProgram(prog);
  return { ok: !errors.length, errors, backend: R.gpuInfo?.name, bots: actors.length, rows };
})()

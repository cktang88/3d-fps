// Compare the actual foreground and its sun shadow at each of six Range poses.
// Both arms use the same cameras and lighting. Only rigid culling changes.
(async () => {
  const g = window.__game, view = g.renderer, vm = g.viewmodel, r = view.renderer;
  const gl = r.getContext(), scene = vm.viewScene, cam = vm.viewCam, shadow = vm.vmSun.shadow;
  const check = (ok, label) => { if (!ok) throw Error('Foreground culling: ' + label); };
  check(!g.started && g.paused && g.menu.isOpen && !g.match.gallery, 'expected fresh menu');
  check(view.features.name === 'Medium' && view.upscaling === 'off' && !view.gpuTimer.enabled &&
    g.currentWeapon.id === 'm4' && g.inventory[1]?.id === 'p226', 'unexpected preset, timer or loadout');
  const { width, height } = view.composer.inputBuffer;
  const original = {
    update: g.update, own: Object.hasOwn(g, 'update'), skip: window.__qaSkipRender, fixed: window.__qaFixedDt,
    direct: r.renderBufferDirect, background: scene.background, auto: r.autoClear, alpha: r.getClearAlpha(),
    clear: r.getClearColor(vm.vmSun.color.clone()), target: r.getRenderTarget(),
    face: r.getActiveCubeFace(), mip: r.getActiveMipmapLevel(), needs: r.shadowMap.needsUpdate,
    dither: gl.isEnabled(gl.DITHER),
  };
  const rigid = new Set(), rows = [], targets = [];
  const program = gl.createProgram(), sampler = gl.createSampler();
  let active, originalMap, output;
  function shader(type, text) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s);
    gl.attachShader(program, s); gl.deleteShader(s);
  }
  // Compare before quantization. A nearest sampler disables shadow comparison
  // without touching the production PCF texture settings.
  function initComparison() {
    shader(gl.VERTEX_SHADER, `#version 300 es
      void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0., 1.); }`);
    shader(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      uniform highp sampler2D a, b;
      uniform bool depthPass;
      out vec4 result;
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        vec4 x = texelFetch(a, p, 0), y = texelFetch(b, p, 0);
        bool bad = any(isnan(x)) || any(isinf(x)) || any(isnan(y)) || any(isinf(y));
        result = vec4(any(notEqual(x,y)), depthPass ? x.r < 1. : x.a > 0.,
                      depthPass ? y.r < 1. : y.a > 0., !bad);
      }`);
    gl.linkProgram(program);
    check(gl.getProgramParameter(program, gl.LINK_STATUS), gl.getProgramInfoLog(program));
    gl.samplerParameteri(sampler, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  function compare(a, b, depth) {
    const w = a.width, h = a.height, key = depth ? 'depthTexture' : 'texture';
    const textures = [a, b].map(t => r.properties.get(t[key]).__webglTexture);
    check(w === b.width && h === b.height && textures.every(Boolean) && textures[0] !== textures[1],
      'expected separate initialized ' + key + ' targets');
    const pixels = new Uint8Array(w * h * 4);
    try {
      r.setRenderTarget(output);
      gl.bindVertexArray(null); gl.useProgram(program); gl.viewport(0, 0, w, h);
      for (const cap of [gl.CULL_FACE, gl.DEPTH_TEST, gl.BLEND, gl.SCISSOR_TEST, gl.DITHER]) gl.disable(cap);
      gl.colorMask(true, true, true, true);
      textures.forEach((texture, i) => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.bindSampler(i, sampler); gl.uniform1i(gl.getUniformLocation(program, i ? 'b' : 'a'), i);
      });
      gl.uniform1i(gl.getUniformLocation(program, 'depthPass'), +depth);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      check(!gl.getError() && !gl.isContextLost(), 'readback failed for ' + key);
    } finally {
      gl.bindSampler(0, null); gl.bindSampler(1, null);
      if (original.dither) gl.enable(gl.DITHER);
      r.resetState();
    }
    let changed = 0, covered = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] || pixels[i+1] !== pixels[i+2]) changed++;
      if (pixels[i+1]) covered++;
      if (!pixels[i+3]) throw Error('Non-finite or unreadable ' + key);
    }
    return { changed, covered };
  }
  function draw(pair, live) {
    const pass = () => ({ draws: 0, triangles: 0, rigid: 0, rigidTriangles: 0, skins: 0 });
    active = { color: pass(), shadow: pass() };
    try {
      if (!live) for (const o of rigid) o.frustumCulled = false;
      shadow.map = pair.shadow;
      r.setRenderTarget(pair.color); r.setClearColor(0, 0); r.clear();
      r.render(scene, cam);
      check(shadow.map === pair.shadow && r.getRenderTarget() === pair.color, 'unexpected target replacement');
      return active;
    } finally {
      active = null;
      shadow.map = originalMap;
      if (!live) for (const o of rigid) o.frustumCulled = true;
    }
  }
  try {
    g.update = () => {};
    window.__qaSkipRender = true;
    window.__qaFixedDt = 1 / 60;
    g.menu.close();
    await g.startMatch('range');
    g.paused = false;
    const rig = vm.rig, start = g.frame;
    rig.root.traverse(o => {
      if (o.isMesh && !o.isSkinnedMesh && o.frustumCulled && Object.hasOwn(o, 'intersectsFrustum') &&
          [o.material].flat().every(m => !m.transparent)) rigid.add(o);
    });
    check(rigid.size && !r.info.autoReset && r.shadowMap.enabled, 'missing cull candidates or shadow support');
    initComparison();
    const stats = r.info.render;
    r.renderBufferDirect = function (camera, scene, geometry, material, object) {
      const pass = active && (camera === cam ? active.color : camera === shadow.camera ? active.shadow : null);
      const calls = stats.calls, triangles = stats.triangles;
      const result = original.direct.apply(this, arguments);
      if (pass) {
        const n = stats.calls - calls, tris = stats.triangles - triangles;
        pass.draws += n;
        pass.triangles += tris;
        if (object.isSkinnedMesh) pass.skins += n;
        if (rigid.has(object)) { pass.rigid += n; pass.rigidTriangles += tris; }
      }
      return result;
    };
    scene.background = null; r.autoClear = false;
    const clone = source => { const rt = source.clone(); targets.push(rt); return rt; };
    const full = { color: clone(vm.scopeRT) }, live = { color: clone(vm.scopeRT) };
    for (const p of [full, live]) p.color.setSize(width, height);
    for (let tick = 1; tick <= 6; tick++) {
      original.update.call(g, 1 / 60);
      const frame = g.frame, time = g.time;
      check(frame === start + tick && g.mode.range && vm.rig === rig && vm.holder.visible &&
        vm.vmSun.castShadow && !document.hidden, 'invalid Range pose ' + tick);
      if (tick === 1) {
        // Let Three allocate the native PCF map if the menu has never used it.
        if (!shadow.map) { r.setRenderTarget(full.color); r.render(scene, cam); }
        originalMap = shadow.map;
        check(originalMap?.depthTexture, 'missing sun depth texture');
        full.shadow = clone(originalMap); live.shadow = clone(originalMap);
        output = clone(originalMap);
        output.depthTexture = null; output.depthBuffer = false;
        output.setSize(Math.max(width, originalMap.width), Math.max(height, originalMap.height));
      }
      const row = { tick };
      if (tick % 2) { row.full = draw(full, false); row.live = draw(live, true); }
      else { row.live = draw(live, true); row.full = draw(full, false); }
      check(g.frame === frame && g.time === time, 'pose advanced during comparison');
      for (const key of ['color', 'shadow']) {
        const a = row.full[key], b = row.live[key];
        check(a.rigid > 0 && a.skins > 0 && a.skins === b.skins &&
          a.draws - b.draws === a.rigid - b.rigid && a.triangles - b.triangles === a.rigidTriangles - b.rigidTriangles &&
          a.rigid >= b.rigid && a.rigidTriangles >= b.rigidTriangles, 'unmatched ' + key + ' draws at ' + tick);
        row[key] = compare(full[key], live[key], key === 'shadow');
        check(!row[key].changed, key + ' mismatch at ' + tick + ': ' + row[key].changed);
      }
      rows.push(row);
    }
    for (const key of ['color', 'shadow']) {
      check(rows.some(row => row[key].covered), 'empty ' + key + ' comparison');
    }
    check(rows.some(row => row.live.color.rigid < row.full.color.rigid), 'no foreground culling exercised');
    return { width, height, shadowSize: [originalMap.width, originalMap.height], candidates: rigid.size, rows };
  } finally {
    r.renderBufferDirect = original.direct;
    scene.background = original.background; r.autoClear = original.auto;
    r.shadowMap.needsUpdate = original.needs;
    r.setClearColor(original.clear, original.alpha);
    r.setRenderTarget(original.target, original.face, original.mip);
    for (const t of targets) t.dispose();
    gl.deleteSampler(sampler); gl.deleteProgram(program);
    if (original.own) g.update = original.update; else delete g.update;
    window.__qaSkipRender = original.skip; window.__qaFixedDt = original.fixed;
    g.paused = true;
  }
})();

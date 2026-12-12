// Compare the production layouts on the same software renderer, without
// advancing the live weather or involving opaque scenery and postprocessing.
(() => {
  const g = window.__game, view = g.renderer, r = view.renderer, gl = r.getContext();
  const check = (ok, label) => { if (!ok) throw Error('Weather geometry: ' + label); };
  check(!document.hidden && !g.started && g.paused && g.menu.isOpen, 'expected fresh menu');
  check(view.gpuInfo.software && view.features.name === 'Medium' && view.upscaling === 'off' &&
    !view.gpuTimer.enabled && !r.info.autoReset, 'expected software Medium without GPU timing');
  const source = view.composer.inputBuffer, { width, height } = source;
  check(source.depthTexture?.renderTarget === source && width === 478 && height === 269, 'world HDR target');
  const target = source.clone(), camera = view.camera.clone(false), ambient = g.ambience;
  const saved = {
    target: r.getRenderTarget(), face: r.getActiveCubeFace(), mip: r.getActiveMipmapLevel(),
    clear: r.getClearColor(g.level.sun.color.clone()), alpha: r.getClearAlpha(), auto: r.autoClear,
    shadow: r.shadowMap.autoUpdate, needs: r.shadowMap.needsUpdate, time: ambient.weather.time,
  };
  const seed = 0x80624, names = ['rain', 'motes', 'embers', 'splashes'];
  const counts = [[500, 150, 20, 0], [2200, 400, 40, 250], [4000, 700, 70, 450], [6000, 1000, 90, 650]];
  const scenes = [], rows = [], coverage = [0, 0, 0, 0];
  const pixels = [0, 1].map(() => new Float32Array(width * height * 4));
  const [a, b] = pixels.map(p => new Uint32Array(p.buffer));
  function build(software) {
    const scene = new view.scene.constructor(), settings = { quality: 1 };
    scenes.push(scene);
    scene.fog = view.scene.fog;
    const game = { settings, level: g.level, renderer: { scene, camera, gpuInfo: { software } } };
    const random = Math.random;
    let state = seed, weather;
    try {
      Math.random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
      weather = new ambient.weather.constructor({ game, scene, camera });
    } finally { Math.random = random; }
    const buffers = names.map((name, i) => {
      const mesh = weather[name], geo = mesh.geometry;
      mesh.layers.set(i + 1);
      check(mesh.material.isShaderMaterial && !!geo.isInstancedBufferGeometry === !software &&
        !!geo.attributes.iSeed.isInstancedBufferAttribute === !software, name + ' layout');
      return [geo, geo.index, geo.attributes.position, geo.attributes.iSeed];
    });
    return { scene, settings, weather, buffers };
  }
  function validateLayout(base, expanded, i) {
    const [, idx, pos, seeds] = base.buffers[i], [, ix, p, s] = expanded.buffers[i];
    const n = counts[3][i], name = names[i];
    check(pos.count === 4 && idx.count === 6 && seeds.count === n && ix.count === n * 6 &&
      p.count === n * 4 && s.count === p.count && s.itemSize === 4 && seeds.itemSize === 4 &&
      pos.itemSize === 3 && p.itemSize === 3, name + ' capacity');
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < 6; k++) check(ix.array[6*j+k] === 4*j + idx.array[k], name + ' index');
      for (let k = 0; k < 12; k++) check(p.array[12*j+k] === pos.array[k], name + ' position');
      for (let k = 0; k < 16; k++) check(s.array[16*j+k] === seeds.array[4*j+k%4], name + ' seed');
    }
  }
  function draw(scene, index, calls, triangles, label) {
    const stats = r.info.render, c = stats.calls, t = stats.triangles;
    r.setRenderTarget(target); r.setClearColor(0, 0); r.clear();
    r.render(scene, camera);
    check(stats.calls - c === calls && stats.triangles - t === triangles, label + ' submissions ' + index);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels[index]);
    check(!gl.getError() && !gl.isContextLost() && !document.hidden, label + ' HDR readback');
  }
  try {
    const pair = [build(false), build(true)];
    names.forEach((_, i) => validateLayout(pair[0], pair[1], i));
    r.autoClear = r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
    camera.fov = 65; camera.aspect = width / height; camera.updateProjectionMatrix();
    const ctx = { camera, wind: ambient.windBase.clone(), light: ambient.light };
    // Disable splashes then restore the full buffer, including the last quad.
    for (const [quality, yaw, pitch, x, z, y = 1.65] of [
      [1, 0, -18, 0, -32], [0, 90, 16, 0, -32], [3, -80, -31, 0, 35],
      // Above the roof masks for the sparse airborne layers, then look
      // down over exposed ground for a positive splash control.
      [3, 15, 3, 0, 0, 23], [3, 155, -8, 0, 0, 23], [3, -80, 0, 0, 0, 23],
      [3, 180, -42, 0, 45],
      [2, 147, -8, 0, 35], [1, 35, 12, 0, 5],
    ]) {
      camera.position.set(x, y, z);
      camera.rotation.set(pitch * Math.PI / 180, yaw * Math.PI / 180, 0, 'YXZ');
      camera.updateMatrixWorld(true);
      const expected = counts[quality];
      for (const { settings, weather, buffers } of pair) {
        settings.quality = quality;
        weather.update(0.75, ctx);
        names.forEach((name, i) => {
          const mesh = weather[name], geo = mesh.geometry, [orig, idx, pos, seeds] = buffers[i];
          const n = geo.isInstancedBufferGeometry ? geo.instanceCount : geo.drawRange.count / 6;
          check(geo === orig && geo.index === idx && geo.attributes.position === pos &&
            geo.attributes.iSeed === seeds && seeds.version === 0 && geo.drawRange.start === 0 &&
            n === expected[i] && mesh.visible === (n > 0), name + ' preset ' + quality);
        });
      }
      // Check each layer independently, then include transparent draw order.
      for (const [i, name] of [...names, 'combined'].entries()) {
        const combined = i === names.length, label = name + '/' + quality + '/' + yaw;
        camera.layers.mask = combined ? 30 : 1 << (i + 1);
        const active = combined ? expected : [expected[i]], calls = active.filter(Boolean).length;
        const triangles = 2 * active.reduce((n, x) => n + x, 0);
        for (const index of rows.length % 2 ? [1, 0] : [0, 1]) draw(pair[index].scene, index, calls, triangles, label);
        let covered = 0, changed = 0;
        const p = pixels[0];
        for (let j = 0; j < a.length; j += 4) {
          if (!Number.isFinite(p[j] + p[j+1] + p[j+2] + p[j+3]) ||
              a[j] !== b[j] || a[j+1] !== b[j+1] || a[j+2] !== b[j+2] || a[j+3] !== b[j+3]) changed++;
          if (p[j] > 0 || p[j+1] > 0 || p[j+2] > 0) covered++;
        }
        check(!changed && (calls || !covered), label + ' changed ' + changed + ' pixels, covered ' + covered);
        if (!combined) coverage[i] += covered;
        rows.push({ quality, yaw, pitch, name, calls, triangles, covered, changed });
      }
    }
    [500, 20, 5, 5].forEach((min, i) => check(coverage[i] >= min, names[i] + ' coverage, totals ' + coverage));
    check(ambient.weather.time === saved.time, 'live weather advanced');
    return { width, height, seed, coverage: Object.fromEntries(names.map((n, i) => [n, coverage[i]])), rows };
  } finally {
    r.autoClear = saved.auto; r.shadowMap.autoUpdate = saved.shadow; r.shadowMap.needsUpdate = saved.needs;
    r.setClearColor(saved.clear, saved.alpha);
    r.setRenderTarget(saved.target, saved.face, saved.mip);
    target.dispose();
    for (const scene of scenes) scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  }
})();

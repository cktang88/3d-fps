// Run with tools/qa/submit.mjs perf in a fresh page. This measures images, never timing.
(async () => {
  const g = window.__game, q = window.__qa, vm = g.viewmodel, r = g.renderer.renderer;
  const gl = r.getContext(), target = vm.scopeRT.clone(), scene = vm.viewScene, cam = vm.viewCam;
  const check = (ok, msg) => { if (!ok) throw Error('Foreground: ' + msg); };
  const old = { skip: window.__qaSkipRender, paused: g.paused, god: g.settings.godMode, primary: g.settings.loadout.primary };
  const rows = [];
  function draw(on, h) {
    const rig = vm.rig, detail = rig.detail, w = Math.round(cam.aspect * h);
    const oldTarget = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const bg = scene.background, ac = r.autoClear, cc = r.getClearColor(vm.vmSun.color.clone()), ca = r.getClearAlpha();
    const before = r.info.render;
    const calls = before.calls, tris = before.triangles;
    const rgba = new Float32Array(w * h * 4);
    try {
      target.setSize(w, h); r.setRenderTarget(target);
      scene.background = null; r.autoClear = false; r.setClearColor(0, 0); r.clear(true, true, false);
      if (!on) rig.detail = () => detail(cam, null);
      r.render(scene, cam);
      check(r.getRenderTarget() === target && !r.info.autoReset, 'target or counter reset');
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, rgba);
      check(!gl.getError() && !gl.isContextLost(), 'HDR readback');
      return { rgba, w, calls: before.calls - calls, tris: before.triangles - tris };
    } finally {
      rig.detail = detail;
      scene.background = bg; r.autoClear = ac; r.setClearColor(cc, ca);
      r.setRenderTarget(oldTarget, face, mip);
    }
  }
  function pair(label, h = 269, shouldReduce = true) {
    const id = g.currentWeapon.id, frame = g.frame, time = g.time, first = !!(rows.length % 2);
    const a = draw(first, h), b = draw(!first, h);
    const [full, live] = first ? [b, a] : [a, b];
    check(frame === g.frame && time === g.time, 'simulation moved');
    check(full.calls === live.calls && full.calls > 2, 'draw counts');
    check(shouldReduce ? live.tris + 10000 < full.tris : full.tris === live.tris, id + '/' + label + ' triangle budget: ' + full.tris + '/' + live.tris);
    let covered = 0, changed = 0, visible = 0, peak = 0, sum = 0, center = 0, silhouette = 0;
    for (let i = 0; i < a.rgba.length; i += 4) {
      let max = 0;
      for (let j = 0; j < 3; j++) max = Math.max(max, Math.abs(a.rgba[i+j] - b.rgba[i+j]));
      check(Number.isFinite(max), 'non-finite HDR value');
      if (a.rgba[i+3] > 0 || b.rgba[i+3] > 0) covered++;
      if (Math.abs(a.rgba[i+3] - b.rgba[i+3]) > 0.5) silhouette++;
      if (max > 0) changed++;
      if (max > 0.01) {
        visible++;
        const p = i / 4;
        if (Math.hypot(p % a.w + 0.5 - a.w / 2, Math.floor(p / a.w) + 0.5 - h / 2) < h * 0.03) center++;
      }
      peak = Math.max(peak, max); sum += max;
    }
    check(covered > 1000 && (shouldReduce || !changed), 'empty or unstable control');
    // Include the silhouette and off-center detail. A clean center alone
    // could mask a damaged UV seam or missing edges during motion.
    check(visible < covered * 0.01 && silhouette < covered * 0.005, id + '/' + label + ' surface drift');
    const marker = vm.rig.aim.reticle;
    if (label === 'zoom') {
      check(g.currentWeapon.adsT > 0.99 && marker.visible && marker.material.opacity > 0.95, id + ' marker not settled');
      check(center === 0, id + ' visible center difference at ' + h + ': ' + center);
    }
    rows.push({id, label, w:a.w, h, calls:a.calls, zoom:+g.currentWeapon.adsT.toFixed(4),
      marker:+marker.material.opacity.toFixed(4), full:full.tris, live:live.tris, covered, changed,
      over001:visible, center, silhouette, peak:+peak.toFixed(5), mean:+(sum/covered).toFixed(7)});
  }
  try {
    window.__qaSkipRender = true;
    g.menu.close(); await g.startMatch('range'); g.paused = false; q.god();
    check(g.started && vm.lightQ === 0 && !document.hidden && !gl.getError(), 'setup');
    for (const id of ['m4', 'mp5', 'rpk']) {
      q.releaseAll();
      if (g.currentWeapon.id !== id) await q.loadoutReady(id, 'p226');
      q.place([31.5, 0.06, 3.5], 1.57, 0.25); q.sim(1.2, 1/60);
      check(g.currentWeapon.id === id && typeof vm.rig.detail === 'function', id + ' setup');
      pair('idle');
      q.down('Mouse2'); q.sim(g.currentWeapon.stats.ads * 0.5, 1/60);
      check(g.currentWeapon.adsT > 0.3 && g.currentWeapon.adsT < 0.7, 'transition missing');
      pair('partial');
      q.sim(1.1, 1/60);
      pair('zoom'); pair('zoom', 540);
      q.releaseAll(); q.sim(0.6); q.tap('KeyI'); q.sim(0.7);
      check(vm._inspectWeight > 0, 'inspection missing');
      pair('inspect', 269, false);
    }
    return { rows };
  } finally {
    target.dispose(); q.releaseAll(); g.settings.loadout.primary = old.primary;
    window.__qaSkipRender = old.skip; g.paused = old.paused; q.god(old.god);
  }
})()

// Isolate the live avatar so terrain and foreground geometry cannot hide lost pixels.
(async () => {
  const g = window.__game, view = g.renderer, r = view.renderer, gl = r.getContext();
  const cam = view.camera, world = view.scene, input = g.input, dt = 1 / 60;
  const check = (ok, label) => { if (!ok) throw Error('Local body: ' + label); };
  check(!g.started && g.paused && g.menu.isOpen && !g.match.gallery, 'expected fresh menu');
  check(view.features.name === 'Medium' && view.upscaling === 'off' && !view.gpuTimer.enabled &&
    g.currentWeapon.id === 'm4' && g.inventory[1]?.id === 'p226', 'unexpected settings');
  // Clone world color and its float depth attachment. The scope target
  // has the same HDR format but uses a lower precision depth buffer.
  const source = view.composer.inputBuffer, { width, height } = source;
  check(source.depthTexture?.renderTarget === source, 'missing private world depth attachment');
  const saved = {
    update: g.update, own: Object.hasOwn(g, 'update'), skip: window.__qaSkipRender, fixed: window.__qaFixedDt,
    direct: r.renderBufferDirect, auto: r.autoClear, clear: r.getClearColor(g.level.sun.color.clone()),
    alpha: r.getClearAlpha(), target: r.getRenderTarget(), face: r.getActiveCubeFace(),
    mip: r.getActiveMipmapLevel(), needs: r.shadowMap.needsUpdate,
  };
  const target = source.clone(), scene = new world.constructor(), sun = g.level.sun.clone(false);
  const pixels = [0, 1].map(() => new Float32Array(width * height * 4));
  const meshes = new Map(), rows = [];
  let active;
  function draw(full) {
    active = { draws: 0, triangles: 0, shadows: [] };
    try {
      if (full) for (const o of meshes.keys()) o.frustumCulled = false;
      r.shadowMap.needsUpdate = true;
      r.setRenderTarget(target); r.setClearColor(0, 0); r.clear();
      r.render(scene, cam);
      check(r.getRenderTarget() === target && sun.shadow.map?.depthTexture, 'missing color or shadow target');
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels[+full]);
      check(!gl.getError() && !gl.isContextLost(), 'HDR readback');
      return active;
    } finally {
      active = null;
      if (full) for (const [o, flag] of meshes) o.frustumCulled = flag;
    }
  }
  try {
    g.update = () => {};
    window.__qaFixedDt = dt; window.__qaSkipRender = true;
    g.menu.close(); await g.startMatch('range'); g.paused = false;
    const step = n => { for (let i = 0; i < n; i++) saved.update.call(g, dt); };
    step(1);
    const ch = g.viewmodel.body?.ch, root = ch?.root, proxy = ch?.model.userData.mergedShadowProxy;
    check(root?.visible && root.parent === world && proxy?.castShadow &&
      r.shadowMap.enabled && sun.castShadow && !r.info.autoReset, 'missing player or shadow support');
    root.traverse(o => { if (o.isMesh) meshes.set(o, o.frustumCulled); });
    const candidates = [...meshes.values()].filter(Boolean).length;
    check(candidates && !meshes.get(proxy), 'unexpected cull candidates');
    // Borrow the posed player without reparenting it. Give the sun its own
    // shadow target so these isolated draws cannot overwrite the world cache.
    scene.fog = world.fog; scene.environment = world.environment;
    scene.environmentIntensity = world.environmentIntensity;
    scene.environmentRotation.copy(world.environmentRotation);
    scene.add(sun, sun.target);
    scene.children.push(root);
    world.traverseVisible(o => {
      if (o.isLight && !o.castShadow && o.layers.test(cam.layers)) scene.children.push(o);
    });
    r.autoClear = false;
    const stats = r.info.render;
    r.renderBufferDirect = function (camera, scene, geometry, material, object) {
      const calls = stats.calls, tris = stats.triangles;
      const result = saved.direct.apply(this, arguments);
      if (!active || !meshes.has(object) || calls === stats.calls) return result;
      const n = stats.calls - calls, triangles = stats.triangles - tris;
      if (camera === cam) { active.draws += n; active.triangles += triangles; }
      if (camera === sun.shadow.camera) active.shadows.push([object.id, geometry.id, n, triangles]);
      return result;
    };
    const p = g.player, crouch = input.bindings.crouch[0], prone = input.bindings.prone[0];
    for (const stance of ['standing', 'crouch', 'prone']) {
      if (stance === 'crouch') { input.pressed.add(crouch); input.down.add(crouch); }
      if (stance === 'prone') { input.down.delete(crouch); input.pressed.add(prone); }
      for (const pitch of [0, 68, -80]) {
        p.pitch = pitch * Math.PI / 180;
        step(pitch ? 2 : 45);
        const frame = g.frame, time = g.time, label = stance + '/' + pitch;
        check(!document.hidden && g.mode.range && root.visible && p.grounded &&
          p.crouching === (stance !== 'standing') && p.proneAmount === +(stance === 'prone') &&
          Math.abs(cam.getWorldDirection(p.velocity.clone()).y - Math.sin(p.pitch)) < 0.03, 'pose ' + label);
        const first = rows.length % 2 === 0;
        const a = draw(first), b = draw(!first), full = first ? a : b, live = first ? b : a;
        check(g.frame === frame && g.time === time && full.draws > 0 && full.draws >= live.draws &&
          full.triangles >= live.triangles, 'draws ' + label);
        check(full.shadows.some(([id, , , n]) => id === proxy.id && n > 0) &&
          JSON.stringify(full.shadows) === JSON.stringify(live.shadows), 'shadow submissions ' + label);
        let changed = 0, covered = 0;
        const [x, y] = pixels;
        for (let i = 0; i < x.length; i += 4) {
          if (!Number.isFinite(x[i] + x[i+1] + x[i+2] + x[i+3]) ||
              x[i] !== y[i] || x[i+1] !== y[i+1] || x[i+2] !== y[i+2] || x[i+3] !== y[i+3]) changed++;
          if (y[i+3] > 0) covered++;
        }
        check(!changed, label + ' changed ' + changed + ' pixels');
        if (pitch < 0 && stance !== 'prone') check(covered > 0, 'empty down control ' + label);
        rows.push({ stance, pitch, changed, covered, full, live, skipped: full.draws - live.draws,
          skippedTriangles: full.triangles - live.triangles });
      }
    }
    check(rows.some(row => row.skipped > 0), 'no culling exercised');
    return { width, height, candidates, rows };
  } finally {
    input.down.delete(input.bindings.crouch[0]);
    r.renderBufferDirect = saved.direct;
    r.autoClear = saved.auto; r.shadowMap.needsUpdate = saved.needs;
    r.setClearColor(saved.clear, saved.alpha);
    r.setRenderTarget(saved.target, saved.face, saved.mip);
    target.dispose(); sun.dispose();
    if (saved.own) g.update = saved.update; else delete g.update;
    window.__qaSkipRender = saved.skip; window.__qaFixedDt = saved.fixed;
    g.paused = true;
  }
})();

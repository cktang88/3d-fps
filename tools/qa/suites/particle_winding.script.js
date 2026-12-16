// A real front-sided ember, isolated from live particles and scene occlusion.
(() => {
  const g = window.__game, view = g.renderer, r = view.renderer, gl = r.getContext();
  const source = g.ambience.fires.embers.mesh, size = 64;
  const check = (ok, msg) => { if (!ok) throw Error('Particle winding: ' + msg); };
  check(source.material.side === 0 && source.material.uniforms.stretch.value > 0, 'expected stretched FrontSide');
  check(!gl.isContextLost() && !gl.getError(), 'prior WebGL error');
  const scene = new view.scene.constructor(), eye = new view.camera.constructor(60, 1, 0.1, 10);
  const target = new g.viewmodel.scopeRT.constructor(size, size, { depthBuffer: false });
  const geo = source.geometry.clone(), mesh = new source.constructor(geo, source.material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  geo.instanceCount = 1;
  const a = geo.attributes;
  a.iPos.setXYZ(0, 0, 0, -4);
  a.iMisc.setXYZ(0, 0.9, 0, 0);
  a.iCol.setXYZW(0, 1, 0, 0, 1);
  a.iEmi.setXYZ(0, 0, 0, 0);
  const pixels = new Uint8Array(size * size * 4);
  function draw(x, z) {
    if (x !== undefined) {
      a.iVel.setXYZ(0, x, 0, z);
      a.iVel.needsUpdate = true;
    }
    const { calls, triangles } = r.info.render;
    r.clear(true, false, false);
    r.render(scene, eye);
    check(r.info.render.calls === calls + 1 && r.info.render.triangles === triangles + 2, 'expected one quad');
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    check(!gl.getError() && !gl.isContextLost(), 'readback failed');
    let lit = 0, sumX = 0, width = 0, height = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (pixels[(y * size + x) * 4] < 32) continue;
      lit++;
      sumX += x + 0.5;
      if (y === size / 2) width++;
      if (x === size / 2) height++;
    }
    return { lit, width, height, cx: lit ? sumX / lit : null };
  }
  const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  const sm = r.shadowMap, { autoUpdate, needsUpdate } = sm;
  const color = r.getClearColor(source.material.uniforms.fogColor.value.clone()), alpha = r.getClearAlpha();
  try {
    sm.autoUpdate = sm.needsUpdate = false;
    r.setClearColor(0, 0);
    r.setRenderTarget(target);
    const horizontal = draw(15, 0), parallel = draw(0, 15);
    // Distant streaks share the stretched shader with near fading disabled.
    // Hold the same projected size inside the local fade distance.
    mesh.position.z = 3.75;
    eye.zoom = 1 / 16;
    eye.updateProjectionMatrix();
    check(draw(15, 0).lit === 0, 'local particles must fade near the eye');
    mesh.material = g.ambience.battle.tracers.mat;
    check(mesh.material.side === 0 && mesh.material.uniforms.nearFade.value === 0, 'expected no near fade');
    const distant = draw(15, 0);
    check(distant.height >= 4 && distant.width > 2 * distant.height, 'distant streak');
    mesh.material = source.material;
    mesh.position.z = 0;
    eye.zoom = 1;
    eye.updateProjectionMatrix();
    // Reverse only the cloned triangles. A double-sided workaround would fail here.
    geo.index.array.reverse();
    geo.index.needsUpdate = true;
    const reversed = draw(15, 0);
    check(horizontal.height >= 4 && horizontal.width > 2 * horizontal.height, 'horizontal streak');
    check(parallel.width >= 4 && parallel.height > 1.5 * parallel.width, 'view-axis fallback');
    check(reversed.lit === 0, 'back face was visible');
    // One falling streak above the map, with fixed lighting and time.
    const rain = g.ambience.weather.rain;
    const streak = new rain.constructor(rain.geometry.clone(), rain.material.clone());
    scene.remove(mesh);
    scene.add(streak);
    try {
      const u = streak.material.uniforms;
      eye.position.y = 26;
      u.camPos.value.copy(eye.position);
      u.windDrift.value.set(0, 0, 0);
      u.time.value = 0;
      u.amount.value = u.flash.value = 1;
      u.vel.value.set(0, -9, 0);
      streak.frustumCulled = false;
      const instanced = streak.geometry.isInstancedBufferGeometry;
      if (instanced) streak.geometry.instanceCount = 1;
      else {
        streak.geometry.setIndex([0, 1, 2, 0, 2, 3]);
        streak.geometry.setDrawRange(0, 6);
      }
      function setSeed(x, y, z, w) {
        const seed = streak.geometry.attributes.iSeed;
        for (let i = 0; i < (instanced ? 1 : 4); i++) seed.setXYZW(i, x, y, z, w);
        seed.needsUpdate = true;
      }
      // First inspect the shipping streak. At 4 m a 28 mm droplet is
      // subpixel in a 64px target. Zoom in and centre its shortened trail.
      eye.zoom = 10;
      eye.updateProjectionMatrix();
      setSeed(0, 25.84 / 26, 0.9, 0.25);
      const actual = draw();
      check(actual.width >= 2 && actual.height > 4 * actual.width,
        'near rain shape ' + JSON.stringify(actual));
      eye.zoom = 1;
      eye.updateProjectionMatrix();
      // Enlarge both axes for coverage and wind tests, keeping the centre
      // scanline inside the falling streak at all five test positions.
      u.width.value = 0.3;
      u.len.value = 3.0;
      setSeed(0, 25.5 / 26, 0.9, 0.25);
      const falling = draw();
      check(falling.width >= 3 && falling.height > 1.5 * falling.width, 'rain streak ' + JSON.stringify(falling));
      u.windDrift.value.x = 1;
      const drifted = draw();
      check(drifted.lit >= 8 && Math.abs(drifted.cx - falling.cx - 10) < 2, 'rain drift');
      u.windDrift.value.x = 0;
      streak.geometry.index.array.reverse();
      streak.geometry.index.needsUpdate = true;
      check(draw().lit === 0, 'back of rain streak was visible');
      streak.geometry.index.array.reverse();
      streak.geometry.index.needsUpdate = true;
      // Place the same streak in world space, holding projection constant.
      function rainAt(x, y, z) {
        eye.position.set(x, y + 0.5, z + 4);
        u.camPos.value.copy(eye.position);
        const wrap = a => a - Math.floor(a);
        setSeed(wrap(x / 40), wrap(y / 26), wrap(z / 40), 0.25);
        return draw().lit;
      }
      const covered = [
        rainAt(34.5, 4.5, 0), rainAt(34.5, 1, 4), rainAt(-48, 5.85, -40),
        rainAt(26, 1, -10), rainAt(0, 2, 5), rainAt(-38.5, 1.65, -42), rainAt(-2.4, 1.65, 31.3),
      ];
      const open = [rainAt(34.5, 4.5, 4), rainAt(0, 2, 1), rainAt(5, 2, 5), rainAt(-48, 8, -40), rainAt(-2.4, 1.65, 29.5)];
      check(covered.every(n => n === 0), 'rain under cover ' + covered);
      check(open.every(n => n >= 8), 'rain missing in the open ' + open);
      // Low normally hides splashes. Exercise its shader on this same
      // single quad. At time and seed zero it lies at the volume corner.
      const splash = g.ambience.weather.splashMat.clone();
      const rainMaterial = streak.material;
      try {
        streak.material = splash;
        const v = splash.uniforms;
        v.time.value = 0;
        v.amount.value = 1;
        v.lightCol.value.setRGB(2, 2, 2);
        setSeed(0, 0, 0, 0);
        function splashAt(x, z, distance) {
          v.camPos.value.set(x + 9, 0, z + 9);
          eye.position.set(x, 0.06, z + distance);
          eye.zoom = distance * 9;
          eye.updateProjectionMatrix();
          return draw().lit;
        }
        const splashes = [splashAt(0, 5, 1), splashAt(0, 1, 1), splashAt(0, 1, 9.5)];
        check(!splashes[0] && splashes[1] >= 8 && !splashes[2], 'splash coverage ' + splashes);
        return { checked: true, horizontal, parallel, distant, reversed, falling, drifted, covered, open, splashes };
      } finally {
        streak.material = rainMaterial;
        splash.dispose();
      }
    } finally {
      streak.geometry.dispose();
      streak.material.dispose();
    }
  } finally {
    sm.autoUpdate = autoUpdate; sm.needsUpdate = needsUpdate;
    r.setRenderTarget(prev, face, mip);
    r.setClearColor(color, alpha);
    geo.dispose(); target.dispose();
  }
})()

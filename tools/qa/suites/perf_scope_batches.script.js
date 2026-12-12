// node tools/qa/submit.mjs perf tools/qa/suites/perf_scope_batches.json
// Alternate order within frozen pairs. Readbacks synchronize the GPU, so compare calls and images only.
(async () => {
  const g = window.__game, q = window.__qa, vm = g.viewmodel, r = g.renderer.renderer;
  const rt = vm.scopeRT, gl = r.getContext(), sm = r.shadowMap, production = q.expectScopeSkip;
  const direct = r.renderBufferDirect, render = r.render, skip = window.__qaSkipRender;
  const auto = sm.autoUpdate, needs = sm.needsUpdate, god = g.settings.godMode, paused = g.paused;
  const rows = [], restore = [], omitted = new Set(), returned = new Set();
  const check = (ok, msg) => { if (!ok) throw Error('Scope batches: ' + msg); };
  const interrupt = Error('Expected interrupted scope'), probe = { isBatchedMesh: true, _multiDrawCount: 0 };
  const stats = () => ({ bindTexture: 0, bindVertexArray: 0, useProgram: 0, activeTexture: 0 });
  const totals = { off: stats(), on: stats() };
  let counting;
  function replace(object, key, fn) {
    const old = Object.getOwnPropertyDescriptor(object, key);
    Object.defineProperty(object, key, { configurable: true, writable: true, value: fn });
    restore.push(() => old ? Object.defineProperty(object, key, old) : delete object[key]);
  }

  function draw(on, fail = false, prepare = false) {
    const target = r.getRenderTarget(), out = { forwarded: 0, sequence: [] };
    function spy(camera, scene, geometry, material, object) {
      if (object === probe) return probe;
      out.forwarded++;
      return direct.apply(this, arguments);
    }
    r.renderBufferDirect = spy;
    r.render = function (scene, cam) {
      if (cam !== vm.scopeCam) return render.apply(this, arguments);
      const installed = r.renderBufferDirect;
      check((installed !== spy) === production, 'unexpected production skip setting');
      check(scene === g.renderer.scene && r.getRenderTarget() === rt && !sm.autoUpdate && !sm.needsUpdate, 'pass setup');
      if (fail) {
        // Stop before entering Three's render stack. A nested camera/target must still forward.
        check(installed.call(r, g.renderer.camera, scene, {}, null, probe) === probe, 'nested camera');
        r.setRenderTarget(target);
        try { check(installed.call(r, cam, scene, {}, null, probe) === probe, 'nested target'); }
        finally { r.setRenderTarget(rt); }
        throw interrupt;
      }
      out.pose = [...cam.position.toArray(), ...cam.quaternion.toArray(), ...cam.projectionMatrix.elements];
      const info = r.info.render, calls = info.calls, tris = info.triangles;
      r.renderBufferDirect = function (camera, world, geo, mat, obj, group) {
        if (camera !== cam || r.getRenderTarget() !== rt) return installed.apply(this, arguments);
        const n = obj.isBatchedMesh ? obj._multiDrawCount : obj.isInstancedMesh ? obj.count
          : geo.isInstancedBufferGeometry ? geo.instanceCount : null;
        out.sequence.push([obj.id, geo.id, mat.id, group?.start, n, geo.drawRange.start, geo.drawRange.count]);
        const before = out.forwarded, empty = n === 0;
        // Bypass the production wrapper for off. On older builds simulate only the missing skip.
        if (!on || production || !empty) (on ? installed : spy).apply(this, arguments);
        check(out.forwarded - before === Number(!on || !empty), 'wrong forwarding for object ' + obj.id);
        if (!prepare && on && empty) omitted.add(obj.id);
        if (!prepare && on && n > 0 && omitted.has(obj.id)) returned.add(obj.id);
      };
      counting = prepare ? null : totals[on ? 'on' : 'off'];
      try { render.apply(this, arguments); }
      finally { counting = null; r.renderBufferDirect = installed; }
      out.calls = info.calls - calls;
      out.tris = info.triangles - tris;
      check(r.getRenderTarget() === rt && rt.width === 160 && rt.height === 160 && rt.texture.type === 1016, 'target');
      out.rgba = new Float32Array(rt.width * rt.height * 4);
      gl.readPixels(0, 0, rt.width, rt.height, gl.RGBA, gl.FLOAT, out.rgba);
      check(!gl.getError() && !gl.isContextLost(), 'readback failed');
    };

    vm._scopeFresh = false;
    window.__qaSkipRender = false;
    try {
      try { vm._updateOptic(vm.rig, { weapon: g.currentWeapon }, 0); }
      catch (error) { if (!fail || error !== interrupt) throw error; out.interrupted = true; }
      check(!!out.interrupted === fail && vm._scopeFresh === !fail, 'scope validity');
      check(r.renderBufferDirect === spy && r.getRenderTarget() === target && sm.autoUpdate && !sm.needsUpdate, 'renderer leaked');
      return out;
    } finally {
      r.render = render;
      r.renderBufferDirect = direct;
      if (r.getRenderTarget() !== target) r.setRenderTarget(target);
      window.__qaSkipRender = true;
    }
  }

  try {
    check(typeof production === 'boolean', 'set expectScopeSkip in the job');
    window.__qaSkipRender = true;
    g.menu.close();
    await g.startMatch('tdm');
    g.paused = false;
    check(g.started && g.currentWeapon?.id === 'vss' && vm.rig?.aim?.lens, 'expected active VSS');
    q.god(); q.releaseAll(); q.place([31.5, 0.06, 3.5], 1.57, 0.25); q.sim(1.1);
    const stamp = performance.now();
    replace(performance, 'now', () => stamp);
    check(!document.hidden && !gl.isContextLost() && !gl.getError(), 'page or GL state');
    for (const key of Object.keys(totals.on)) {
      const fn = gl[key];
      check(typeof fn === 'function', 'missing WebGL method ' + key);
      replace(gl, key, function (...args) { if (counting) counting[key]++; return fn.apply(this, args); });
    }
    sm.autoUpdate = true;
    sm.needsUpdate = false;
    q.down('Mouse2');
    for (const [label, pos, yaw, pitch, seconds = 0.35] of [
      ['entry', [31.5, 0.06, 3.5], 1.57, 0.25, 1 / 15],
      ['high', [31.5, 0.06, 3.5], 1.57, 1.29, 0.5],
      ['horizon', [7, 0.08, -23.5], 2.84, 0.02],
      ['turn', [7, 0.08, -23.5], 3.4, 0.23, 0.3],
      ['down', [3.7, 0.06, -8.3], 2.7, -0.78],
      ['yard', [-5, 0.08, 31.5], -0.22, 0.25],
      ['edge', [-27.5, 0.07, -4.4], -1.93, 0.43],
      ['pole', [31.5, 0.06, 3.5], -0.01, 1.53],
      ['return', [31.5, 0.06, 3.5], 1.57, 0.25],
    ]) {
      q.place(pos, yaw, pitch); q.sim(seconds, 1 / 15);
      if (g.currentWeapon.adsT <= 0.16) q.sim(0.2, 1 / 15);
      check(g.player.alive && g.currentWeapon.adsT > 0.16, label + ' inactive');
      const frame = g.frame, time = g.time, onFirst = rows.length % 2 === 0;
      if (label === 'turn') draw(true, true);
      // A new particle atlas can force one offscreen draw. Compare both
      // versions after that preparation and check the initial image too.
      const initial = draw(true, false, true);
      const first = draw(onFirst), second = draw(!onFirst);
      const [off, on] = onFirst ? [second, first] : [first, second];
      check(frame === g.frame && time === g.time && off.pose.every((x, i) => x === on.pose[i]), label + ' motion');
      check(off.calls > 0 && off.tris > 0 && off.calls === on.calls && off.tris === on.tris &&
        JSON.stringify(off.sequence) === JSON.stringify(on.sequence), label + ' unequal submissions');
      const a = new Uint32Array(off.rgba.buffer), b = new Uint32Array(on.rgba.buffer);
      check(off.rgba.every(Number.isFinite) && off.rgba.some((x, i) => i % 4 !== 3 && x > 0), label + ' invalid image');
      const warm = new Uint32Array(initial.rgba.buffer);
      check(initial.pose.every((x, i) => x === on.pose[i]), label + ' preparation motion');
      check(warm.every((x, i) => x === b[i]), label + ' changed after preparation');
      const mismatch = a.findIndex((x, i) => x !== b[i]);
      check(mismatch < 0, label + ' differing pixel ' + Math.floor(mismatch / 4));
      rows.push({ label, onFirst, cell: g.pvs?.cell, initialCalls: initial.calls, skipped: off.forwarded - on.forwarded, calls: on.calls, tris: on.tris });
    }
    const skipped = rows.reduce((n, row) => n + row.skipped, 0);
    check(skipped && returned.size, 'no empty batches or reactivation');
    return { checked: true, production, pixels: rows.length * rt.width * rt.height, skipped,
      unique: omitted.size, reactivated: returned.size, bindings: totals, rows };
  } finally {
    for (const undo of restore.reverse()) undo();
    sm.autoUpdate = auto; sm.needsUpdate = needs;
    q.releaseAll(); g.settings.godMode = god; g.paused = paused;
    vm._scopeFresh = false; vm.scopeLensMat.uniforms.fade.value = 0;
    window.__qaSkipRender = skip;
  }
})()

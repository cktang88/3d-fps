// node tools/qa/submit.mjs perf tools/qa/suites/view_pass.json
// Inspect actual foreground GL submissions in both compositors, including shadows.
// Counts only. The error checks can synchronize the GPU and invalidate timings.
(async () => {
  const g = window.__game, Q = window.__qa, vm = g.viewmodel;
  const engine = g.renderer, r = engine.renderer, sm = r.shadowMap, gl = r.getContext();
  const check = (ok, message) => { if (!ok) throw Error('View pass: ' + message); };
  const saved = { ...g.settings }, skip = window.__qaSkipRender, rows = [], restore = [];
  const parts = new Map(), fsr = engine.fsrPass;
  const hook = (object, key, fn) => {
    const old = Object.getOwnPropertyDescriptor(object, key);
    Object.defineProperty(object, key, { value: fn, configurable: true, writable: true });
    restore.push(() => old ? Object.defineProperty(object, key, old) : delete object[key]);
  };
  let frame, inside, part, depthMaterial;
  function observe() {
    const render = r.render, shadows = sm.render, direct = r.renderBufferDirect;
    hook(r, 'render', function (scene, camera) {
      if (scene !== engine.viewScene) return render.apply(this, arguments);
      const target = this.getRenderTarget(), size = frame.output ? engine.outputSize : engine.internalSize;
      frame.views++;
      check(camera === vm.viewCam && target?.height === size.h && target.width === size.w, 'target size');
      check(frame.output ? target === fsr.vmRT :
        target === engine.composer.inputBuffer || target === engine.composer.outputBuffer, 'target identity');
      frame.width = target.width; frame.height = target.height;
      inside = true;
      try { return render.apply(this, arguments); } finally { inside = false; }
    });
    hook(sm, 'render', function (lights) {
      if (inside && this.enabled && (this.needsUpdate || this.autoUpdate) && lights.includes(vm.vmSun)) frame.maps++;
      return shadows.apply(this, arguments);
    });
    hook(r, 'renderBufferDirect', function (camera, scene, geometry, material, object) {
      if (!inside) return direct.apply(this, arguments);
      if (object === engine.viewPass.screen) {
        check(frame.tris === 0 && engine.viewPass.getDepthTexture(), 'missing or late depth copy');
        frame.depth++;
      }
      const shadow = camera === vm.vmSun.shadow.camera;
      if (parts.has(object)) {
        check(shadow || camera === vm.viewCam, 'unexpected auxiliary camera');
        check((geometry === parts.get(object)) === (shadow || frame.full), 'wrong detail in ' + frame.label);
        part = { shadow, count: geometry.index.count };
      }
      depthMaterial = shadow && material?.isMeshDepthMaterial;
      try { return direct.apply(this, arguments); } finally { part = null; depthMaterial = false; }
    });
    // Measure driver requests, including the ordinary first encounter of each index.
    for (const name of ['drawElements', 'bufferData', 'bufferSubData', 'compileShader', 'linkProgram']) {
      const original = gl[name];
      hook(gl, name, function (a, b, c) {
        if (inside) {
          if (frame.label === 'shadowSettle' && (name === 'compileShader' || name === 'linkProgram'))
            check(depthMaterial, 'unexpected color program on High repeat');
          if (name === 'drawElements' && part) {
            check(a === gl.TRIANGLES && b === part.count, 'unexpected element range');
            frame[part.shadow ? 'shadowTris' : 'tris'] += b / 3;
          } else if (name === 'compileShader') frame.compiles++;
          else if (name === 'linkProgram') frame.links++;
          else if ((name === 'bufferData' || name === 'bufferSubData') && a === gl.ELEMENT_ARRAY_BUFFER) {
            const data = name === 'bufferData' ? b : c;
            frame.indexBytes += data.byteLength ?? data;
            if (part) frame.partBytes += data.byteLength ?? data;
          }
        }
        return original.apply(this, arguments);
      });
    }
  }

  function draw(label, warm = false) {
    const output = g.settings.fsrViewmodel === 'output', high = g.settings.quality > 0;
    const hidden = label === 'hidden', h = (output ? engine.outputSize : engine.internalSize).h;
    const full = high || h > 720 || label === 'inspect';
    frame = { label, quality: g.settings.quality, output, full, views: 0, maps: 0, depth: 0,
      tris: 0, shadowTris: 0, indexBytes: 0, partBytes: 0, compiles: 0, links: 0 };
    // Force direct sun even under a roof so the shadow positive control is deterministic.
    vm._sunK = vm._sunTarget = 1; vm._lightTimer = 1;
    window.__qaSkipRender = false;
    if (hidden) engine.render(1/60, 0, false);
    else g.update(1/60);
    const info = () => JSON.stringify(frame);
    check(frame.views === Number(!hidden) && frame.maps === Number(high && !hidden), info());
    check(frame.depth === Number(!hidden) && !engine.viewPass.screen.visible, info());
    check(frame.tris === (hidden ? 0 : full ? 40304 : 17389), info());
    check(frame.shadowTris === (high && !hidden ? 40304 : 0), info());
    if (high && !hidden) check(vm.vmSun.shadow.map?.width === engine.features.vmShadow, 'shadow size');
    check(!!fsr.viewmodel === output && engine.viewPass.enabled !== output, 'compositor routing leaked');
    // The first inspection can submit both original Uint16 index buffers.
    // It uses the existing color programs. A new preset can need new programs.
    if (warm && label === 'inspect') {
      check(frame.indexBytes === frame.partBytes && (!frame.partBytes || frame.partBytes === 40304 * 6)
        && !frame.links && !frame.compiles, 'unexpected inspection work ' + info());
    } else if (warm && high) {
      check(!frame.indexBytes, 'index upload on preset change ' + info());
    } else if (!warm) {
      const settle = label === 'shadowSettle';
      check(!frame.indexBytes && frame.compiles <= (settle ? 4 : 0) && frame.links <= (settle ? 2 : 0),
        'unexpected cold work ' + info());
    }
    check(!gl.getError() && !gl.isContextLost(), 'WebGL error ' + info());
    rows.push(frame);
  }
  function set(quality, upscaling, fsrViewmodel) {
    Object.assign(g.settings, {quality, upscaling, fsrViewmodel, renderScale: 1});
    engine.applySettings();
    check(vm.lightQ === quality && (upscaling === 'off' || engine.internalSize.h < engine.outputSize.h), 'preset');
  }
  try {
    await Q.ready();
    Q.god(); Q.freezeBots(); Q.releaseAll(); Q.sim(3);
    check(!document.hidden && g.currentWeapon.id === 'mp5' && vm.lightQ === 0 && vm.rig.detail, 'missing Low bake');
    vm.models.src.optics.getObjectByName('HoloGeometry').traverse(o => {
      if (o.isMesh) parts.set(vm.rig.aim.optic.getObjectByName(o.name), o.geometry);
    });
    check(parts.size === 2 && !parts.has(undefined), 'expected both opaque pieces');
    observe();
    // First use of both index buffers, then repeat the same transition with warm resources.
    draw('idle', true);
    for (const warm of [true, false]) {
      window.__qaSkipRender = true; Q.tap('KeyI'); Q.sim(0.6);
      check(vm.inspectT > 0 && vm._inspectWeight > 0, 'inspection missing');
      draw('inspect', warm);
      window.__qaSkipRender = true; Q.tap('KeyI'); Q.sim(0.6);
      check(!vm.inspectT && !vm._inspectWeight, 'inspection did not settle');
      draw('idle');
    }
    for (const [q, mode, route, warm] of [[0, 'balanced', 'output'], [2, 'off', 'internal', true],
      [2, 'balanced', 'output'], [0, 'balanced', 'internal']]) {
      set(q, mode, route);
      draw('switch', warm);
      // Three renders shadows before refreshing light counts. On the first
      // switch to High the rigid and skinned depth keys settle one frame later.
      if (warm) draw('shadowSettle');
      draw('repeat'); draw('hidden'); draw('resume');
    }
    // Switching the preset again must reuse the warmed color and depth programs.
    set(2, 'off', 'internal'); draw('again'); draw('repeat');
    set(0, 'balanced', 'internal'); draw('back');
    // Exercise the real resize path. At 721p only the lower-resolution internal
    // target may still use reduced detail. Keep the world at half resolution.
    hook(window, 'innerWidth', 960); hook(window, 'innerHeight', 720); hook(window, 'devicePixelRatio', 1);
    set(0, 'performance', 'output'); draw('edge');
    hook(window, 'innerHeight', 721);
    engine.resize(); draw('above');
    set(0, 'performance', 'internal'); draw('inside');
    check(rows.at(-3).height === 720 && rows.at(-2).height === 721 && rows.at(-1).height === 361, 'resize boundary');
    return rows;
  } finally {
    for (const undo of restore.reverse()) undo();
    window.__qaSkipRender = skip;
    Object.assign(g.settings, saved);
    engine.applySettings();
    Q.releaseAll(); Q.cleanup();
  }
})()

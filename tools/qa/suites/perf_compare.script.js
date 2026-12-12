// Put the built reference game (including baked assets) in tools/qa/build/baseline-main/.
// node tools/qa/submit.mjs compare tools/qa/suites/perf_compare.json --nowait
// node tools/qa/submit.mjs compare tools/qa/suites/perf_compare_reverse.json --nowait
// Both return before/after columns in baseline/current order, even when the current build runs first.
// A single QA job. Two builds, identical fixed-step game.update calls, no elapsed-time sampling.
// One output-pixel read at the END of each batch drains submitted GL work, never per frame.
(async () => {
  const width = 320, height = 180, dt = 1 / 60, count = 12, seed = 0x1534cde;
  const historicalProbe = window.__compareHistoricalProbe === true;
  const runOrder = window.__compareReverse ? ['after', 'before'] : ['before', 'after'];
  const snapshots = { before: '../baseline-main/?compare=before', after: './?compare=after' };
  // Match the original depot's nearest exit, including the original tie break. New spawn-screen
  // geometry changes several west-facing angles. Keep all sixteen team slots fixed in this fixture.
  const teamSlots = [
    { x: -53, exit: -50, gaps: [-36, -24, 0, 25.5, 36] },
    { x: 55, exit: 51.5, gaps: [-36, -7.5, 9, 36] },
  ].map(({ x, exit, gaps }) => Array.from({ length: 8 }, (_, i) => {
    const z = -30 + i * 8.5;
    const nearest = gaps.reduce((a, b) => Math.abs(b - z) < Math.abs(a - z) ? b : a);
    return { x, z, yaw: Math.atan2(-(exit - x), -(nearest - z)) };
  }));
  const views = [
    { name: 'courtyard', pos: [0, 0, 20], yaw: 0.3, pitch: 0.02 },
    { name: 'sun', pos: [2, 0, -8], yaw: 2.68, pitch: 0.06 },
  ];
  const startedAt = performance.now(), budgetMs = 240000, bakes = {};
  const check = (ok, why) => { if (!ok) throw new Error(why); };
  const remaining = () => {
    const ms = budgetMs - (performance.now() - startedAt);
    check(ms > 0, 'Comparison exceeded its 240 s script budget');
    return ms;
  };
  const pause = ms => new Promise(done => setTimeout(done, ms));
  const bounded = (promise, label, ms = 30000) => {
    ms = Math.min(ms, remaining());
    let timeout;
    return Promise.race([promise, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error(label + ' timed out')), ms);
    })]).finally(() => clearTimeout(timeout));
  };
  const frame = () => bounded(new Promise(done => requestAnimationFrame(done)), 'requestAnimationFrame');
  const round = x => +x.toFixed(3);
  const average = arr => round(arr.reduce((a, b) => a + b, 0) / arr.length);
  const parentGame = window.__game, oldUpdate = parentGame.update;
  const storage = localStorage.getItem('ironline.settings');
  const restoreSettings = () => storage == null ? localStorage.removeItem('ironline.settings') : localStorage.setItem('ironline.settings', storage);

  async function verifyBakes(label, w, g) {
    // Use the iframe's snapshot URL even when this helper runs in the parent realm.
    const read = async file => {
      const r = await fetch(new URL('./assets/' + file, w.location.href));
      if (!r.ok) return { bytes: 0, hash: null };
      const bytes = await r.arrayBuffer();
      const data = file.endsWith('.json') ? JSON.parse(new TextDecoder().decode(bytes)) : {};
      return { bytes: bytes.byteLength, hash: data.hash, targets: data.targets };
    };
    const [pv, nav, bin] = await bounded(Promise.all([
      read('pvs/level.json'), read('nav/level.json'), read('nav/level.bin')
    ]), label + ' bake metadata', 10000);
    const live = w.__pvsLib.pvsTargets(g.level);
    const p = g.pvs, n = g.nav;
    const info = bakes[label] = {
      pvsEnabled: p?.enabled === true, pvsHash: pv.hash, pvsInput: live.hash,
      pvsTargets: pv.targets, liveTargets: live.targets.length, pvsBytes: pv.bytes,
      pvsRowsBytes: p?.rows?.byteLength || 0,
      navBaked: n?.baked === true, navHash: nav.hash, navInput: n.inputHash(), navBytes: bin.bytes,
    };
    check(info.pvsEnabled && info.pvsRowsBytes > 0 && pv.hash === live.hash &&
      pv.targets === live.targets.length && pv.targets === p.targets.length, label + ' disabled or stale PVS');
    check(info.navBaked && info.navBytes > 0 && nav.hash === info.navInput, label + ' missing or stale baked navigation');
    return info;
  }

  async function run(label, url) {
    const begin = performance.now(), iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;top:0;left:0;border:0;width:320px;height:180px;z-index:2147483647';
    iframe.src = new URL(url, location.href).href;
    iframe.onload = () => {
      const w = iframe.contentWindow;
      w.__qaSkipRender = true;
      w.__qaFixedDt = dt;
    };
    document.body.append(iframe);
    const w = iframe.contentWindow;
    try {
      while (!w.__game?.menu) {
        remaining();
        const status = w.document.querySelector('#loading .msg')?.textContent || '';
        check(!status.startsWith('Failed to load') && performance.now() - begin < 100000, label + ' boot failed ' + status);
        await pause(40);
      }
      const g = w.__game, R = g.renderer, rr = R.renderer, gl = rr.getContext(), timer = R.gpuTimer;
      check(w.location.href === iframe.src, label + ' incorrect snapshot');
      w.__qaFixedDt = dt;
      w.__qaSkipRender = true;
      // Keep the browser's native rAF loop alive, but own every update including the warmup.
      g.perf.install();
      const step = g.update.bind(g);
      g.update = () => {};
      await verifyBakes(label, w, g);
      g.menu.close();
      Object.assign(g.settings, { quality: 2, renderScale: 1, upscaling: 'off', qualityAuto: false,
        upscalingAuto: false, adaptiveQuality: false, adaptiveLevel: 0, dynamicRes: false,
        fxGodRays: true, fov: 100, godMode: true, botCount: 6 });
      // Only the historical fixture opts into readbacks on software. This override
      // belongs to the disposable iframe, outside the saved manual preset.
      const presetProbe = R.computeFeatures().probe;
      const forceProbe = historicalProbe && R.gpuInfo.software && presetProbe === 0;
      if (forceProbe) R.bench.probe = 2;
      R.applySettings();
      if (!g._rigsReady) {
        // Current builds also prepare shared geometry. Older snapshots only loaded the assets.
        if (g._prepareRigs) await bounded(g._prepareRigs(), label + ' geometry', 60000);
        else {
          await bounded(g.gunModels.loadRest(), label + ' assets', 60000);
          g._rigsReady = true;
        }
      }
      let state = seed;
      w.Math.random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296);
      g.time = g.frame = 0;
      // A single global seed is insufficient: incidental allocations consume random numbers.
      // Use the same authored team spawn slots, without score or jitter. Keep nav projection
      // and the normal spawn path. Independent streams prevent one bot affecting later bots.
      for (const [team, slots] of teamSlots.entries()) {
        const actual = g.level.spawns[team];
        check(actual?.length === slots.length, label + ' team slot count ' + team);
        for (const [index, fixed] of slots.entries()) {
          const slot = actual[index];
          check(slot.pos.x === fixed.x && slot.pos.z === fixed.z, label + ' team slot moved ' + team + '/' + index);
          slot.yaw = fixed.yaw;
        }
      }
      const slotIndex = actor => actor === g.player ? 5 : g.bots.indexOf(actor) - (actor.team === 1 ? 5 : 0);
      const add = g.addBot, spawn = g.spawnBot, pick = g.match.pickSpawn;
      const stream = index => { state = (seed + Math.imul(index + 1, 0x9e3779b9)) >>> 0; };
      g.addBot = function (...args) { stream(this.bots.length); return add.apply(this, args); };
      g.spawnBot = function (bot) { stream(32 + this.bots.indexOf(bot)); return spawn.call(this, bot); };
      g.match.pickSpawn = actor => {
        const index = slotIndex(actor);
        const slot = g.level.spawns[actor.team][index];
        check(index >= 0 && index < 6 && slot, label + ' missing team spawn ' + index);
        actor.spawnTime = g.time;
        return { pos: slot.pos.clone().setY(slot.pos.y + 0.05), yaw: slot.yaw };
      };
      try { await bounded(g.startMatch('tdm'), label + ' start match'); }
      finally { g.addBot = add; g.spawnBot = spawn; g.match.pickSpawn = pick; }
      stream(64);
      g.paused = false;
      g.hud.show(false);
      // The spawn handler initializes the actor. The first pose update places the rendered model.
      check(g.bots.length === 11, label + ' expected eleven bots and a player');
      const spawnYaws = [...g.bots, g.player].map(actor => {
        const index = slotIndex(actor);
        const fixed = teamSlots[actor.team][index];
        check(Math.abs(actor.yaw - fixed.yaw) < 1e-8, label + ' wrong actor yaw ' + actor.team + '/' + index);
        return [actor.team, index, round(actor.yaw)];
      });
      for (const bot of g.bots) {
        bot.model.update(dt, bot);
        bot.model.root.updateMatrixWorld(true);
        bot.update = () => {};
      }
      const placed = () => g.bots.every(b => b.model.root.parent === R.scene &&
        b.model.root.position.distanceToSquared(b.position) < 1e-8);
      check(placed(), label + ' model root differs from spawn');
      const getDimensions = () => [w.innerWidth, w.innerHeight, gl.drawingBufferWidth, gl.drawingBufferHeight,
        R.internalSize.w, R.internalSize.h, R.outputSize.w, R.outputSize.h];
      const checkSize = () => check(getDimensions().every((n, i) => n === (i % 2 ? height : width)) && w.devicePixelRatio === 1, label + ' resize ' + getDimensions());
      checkSize();
      const result = {
        snapshot: w.location.pathname, entry: w.document.querySelector('script[type=module]').src.split('/').pop(),
        presetProbe, forceProbe,
        gpu: R.gpuInfo.name, readyMs: Math.round(performance.now() - begin),
        settings: { dpr: w.devicePixelRatio, dimensions: getDimensions(), quality: R.features.name,
          upscaling: R.upscaling, fov: g.settings.fov, primary: g.settings.loadout.primary, bots: g.bots.length,
          features: {...R.features} },
        spawnYaws,
        spawns: g.bots.map(b => b.position.toArray().map(round)),
        roster: g.bots.map(b => [b.team, round(b.yaw), b.weapon.id]),
        modelRoots: g.bots.map(b => b.model.root.position.toArray().map(round)),
        views: {},
      };
      let target = views[0], rayCalls = 0, rayUpdates = 0;
      const camUpdate = g.fpcam.update.bind(g.fpcam);
      g.fpcam.update = (...args) => {
        camUpdate(...args);
        R.camera.position.set(target.pos[0], 1.6, target.pos[2]);
        R.camera.rotation.set(target.pitch, target.yaw, 0, 'YXZ');
        R.camera.fov = g.fpcam.vfov(100, width / height);
        R.camera.updateProjectionMatrix();
      };
      const updateRays = R.godRays.update.bind(R.godRays);
      R.godRays.update = (...args) => {
        const before = rr.info.render.calls;
        const ret = updateRays(...args);
        rayUpdates++;
        rayCalls += rr.info.render.calls - before;
        return ret;
      };
      const resetPose = () => {
        const p = g.player;
        p.position.set(...target.pos);
        p.velocity.set(0, 0, 0);
        p._syncBody();
        p.yaw = target.yaw;
        p.pitch = target.pitch;
      };
      const drain = () => {
        check(rr.getRenderTarget() === null, label + ' expected canvas output');
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new w.Uint8Array(4));
        check(!gl.isContextLost() && gl.getError() === gl.NO_ERROR, label + ' GL error');
      };
      const warm = async (view, n) => {
        target = view;
        const programs = [rr.info.programs.length];
        for (let i = 0; i < n; i++) {
          await frame(); resetPose(); step(dt);
          programs.push(rr.info.programs.length);
        }
        return programs;
      };
      const vm = g.viewmodel, sampleRate = vm.probeEvery;
      const finishProbe = async () => {
        const t0 = performance.now();
        while (vm._probeBusy) {
          remaining();
          check(performance.now() - t0 < 30000, label + ' light probe readback timeout');
          await pause(10);
        }
        check(!vm._probeErr && vm.shTarget, label + ' light probe readback failed');
      };
      // The first presented frame after skipped simulation only primes the offscreen passes.
      for (let i = 0; i < 75; i++) { resetPose(); step(dt); }
      timer.enabled = false;
      w.__qaSkipRender = false;
      await warm(views[1], 1);
      // Warm every probe orientation from each camera. Draining the canvas alone does not
      // await the lighting readback. Keep this accelerated cadence outside sampling.
      const disabled = !historicalProbe && R.gpuInfo.software && presetProbe === 0;
      check(sampleRate === (disabled ? 0 : 2) && R.features.probe === sampleRate && !vm._probeBusy,
        label + ' unexpected initial probe state');
      result.warmPrograms = {};
      if (sampleRate) vm.probeEvery = 1;
      for (const view of [views[1], views[0]]) {
        vm.probeFace = vm._probeTick = vm.probeTimer = 0;
        const previousSH = vm.shTarget;
        result.warmPrograms[view.name] = await warm(view, 6);
        drain();
        if (disabled) {
          check(!vm._probeBusy && !vm.shTarget, label + ' unexpected probe activity ' + view.name);
          continue;
        }
        await finishProbe();
        check(vm.probeFace === 0 && vm.shTarget !== previousSH, label + ' incomplete probe warmup ' + view.name);
      }
      vm.probeEvery = sampleRate;
      for (const view of views) {
        const settling = await warm(view, 2);
        drain();
        await frame();
        if (view === views[0]) {
          // Start the entire tour at a fresh capture cycle. Let each implementation determine
          // all subsequent updates, including the second view and its settling frames.
          vm.probeFace = vm.probeTimer = vm._probeTick = 0;
        }
        check(timer.pending.length === 0, label + ' stale timer queries');
        timer.reset();
        timer.enabled = true;
        const knownPrograms = new Set(rr.info.programs), progs = rr.info.programs.length;
        const frames = [], started = performance.now();
        for (let i = 0; i < count; i++) {
          if (i) await frame();
          resetPose();
          rayCalls = rayUpdates = 0;
          const captured = g.perf.capture();
          try { step(dt); }
          catch (error) { captured.catch(() => {}); throw error; }
          const f = await bounded(captured, label + ' ' + view.name + ' capture ' + i);
          checkSize();
          check(g.pvs.enabled && g.pvs.stats.row >= 0 && g.pvs.stats.cell === g.pvs.cellOf(R.camera.position),
            label + ' ' + view.name + ' missing visibility row');
          check(g.nav.baked === true, label + ' lost baked navigation');
          check(placed(), label + ' model moved away from spawn');
          check(f.passes.world?.calls > 0 && f.passes.viewmodel?.calls > 0, label + ' missing game render');
          frames.push({ calls: f.total.calls, tris: f.total.tris, rayCalls, rayUpdates,
            probe: f.passes.vm_light_probe?.n || 0, programs: rr.info.programs.length,
            known: rr.info.programs.every(p => knownPrograms.has(p)),
            camera: [...R.camera.matrixWorld.elements, R.camera.fov].map(round),
            angleDot: round(R.camera.getWorldDirection(R.sunDir.clone()).dot(R.sunDir)) });
        }
        timer.enabled = false;
        drain();
        const batchMs = performance.now() - started;
        // The original timer counted partial frames. Require every query from this batch to land.
        for (let k = 0; k < 45 && timer.pending.length; k++) { await pause(10); timer.poll(); }
        const gpu = timer.window();
        const complete = timer.available && !timer.pending.length && !gpu.disjoint && gpu.frames === count &&
          Number.isFinite(gpu.total) && gpu.total > 0 && gpu.ms.world > 0 && gpu.ms.viewmodel > 0;
        const samples = key => frames.map(f => f[key]);
        result.views[view.name] = {
          visibility: { ...g.pvs.stats },
          frames: frames.length, meanDraws: average(samples('calls')), meanTriangles: average(samples('tris')),
          rayDraws: samples('rayCalls'), rayInvocations: samples('rayUpdates'),
          probeFrames: samples('probe').reduce((a, b) => a + b, 0),
          sunDot: [...new Set(samples('angleDot'))],
          camera: frames[0].camera,
          cameraStable: samples('camera').every(c => c.every((x, i) => Number.isFinite(x) && x === frames[0].camera[i])),
          settlingPrograms: settling, samplePrograms: samples('programs'),
          programsBefore: progs, programsAfter: rr.info.programs.length,
          stablePrograms: settling.slice(-2).every(n => n === progs) && frames.every(f => f.known && f.programs === progs),
          batchMs: round(batchMs), drainedMsPerFrame: round(batchMs / count),
          gpuMs: complete ? gpu.total : null, passMs: complete ? gpu.ms : null,
          gpuFrames: gpu.frames, gpuPending: timer.pending.length, gpuDisjoint: gpu.disjoint,
        };
        check(timer.pending.length === 0, label + ' GPU queries failed to drain');
      }
      result.elapsedMs = Math.round(performance.now() - begin);
      return result;
    } finally {
      iframe.remove();
      restoreSettings();
    }
  }

  try {
    parentGame.update = () => {};
    // A stale current build invalidates the pair. Stop before spending time measuring the baseline.
    if (!parentGame.pvs?.enabled || !parentGame.nav?.baked) await verifyBakes('after', window, parentGame);
    const reference = new URL('../baseline-main/index.html', location.href);
    const ready = await bounded(fetch(reference, { method: 'HEAD' }), 'Baseline snapshot lookup', 10000);
    check(ready.ok, 'Missing tools/qa/build/baseline-main/index.html');
    const builds = {};
    for (const label of runOrder) {
      if (label !== runOrder[0]) await frame();
      builds[label] = await run(label, snapshots[label]);
    }
    const { before, after } = builds;
    remaining();
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const sides = [before, after], all = sides.flatMap(b => Object.values(b.views));
    const measuredFrames = sides.map(b => Object.values(b.views).reduce((n, v) => n + v.frames, 0));
    const checks = {
      expectedSamples: count === 12 && all.length === 4 && measuredFrames.every(n => n === 24) &&
        all.every(v => [v.frames, v.gpuFrames, v.samplePrograms.length, v.rayDraws.length, v.rayInvocations.length].every(n => n === 12)),
      bakedVisibility: Object.values(bakes).every(b => b.pvsEnabled && b.pvsHash === b.pvsInput) &&
        all.every(v => v.visibility.row >= 0),
      bakedNavigation: Object.values(bakes).every(b => b.navBaked && b.navHash === b.navInput),
      differentBundles: before.entry !== after.entry,
      sameSettings: same(before.settings, after.settings), sameGPU: before.gpu === after.gpu,
      sameSpawns: same(before.spawns, after.spawns),
      sameRoster: same(before.roster, after.roster),
      fixedSpawnYaws: before.spawnYaws.length === 12 && same(before.spawnYaws, after.spawnYaws),
      modelsAtSpawns: sides.every(b => b.modelRoots.length === 11 && same(b.modelRoots, b.spawns)),
      sameCamera: all.every(v => v.cameraStable) && views.every(v => same(before.views[v.name].camera, after.views[v.name].camera)),
      equalFrames: all.every(v => v.frames === count),
      completeProbeCycle: sides.every(b => {
        const faces = b.views.courtyard.probeFrames + b.views.sun.probeFrames;
        return b.settings.features.probe ? faces >= 6 : faces === 0;
      }),
      oneRayUpdatePerFrame: all.every(v => v.rayInvocations.every(n => n === 1)),
      shadersStable: all.every(v => v.stablePrograms),
      completeGpuTimers: all.every(v => v.gpuMs !== null),
      sunPositions: sides.every(b => b.views.courtyard.sunDot.every(x => x < 0) && b.views.sun.sunDot.every(x => x > .9)),
      raysSkippedBehindOnly: before.views.courtyard.rayDraws.every(n => n > 0) &&
        after.views.courtyard.rayDraws.every(n => n === 0) &&
        sides.every(b => b.views.sun.rayDraws.every(n => n > 0)),
    };
    const fails = Object.keys(checks).filter(key => !checks[key]);
    const timingComparable = fails.length === 0;
    const means = key => sides.map(b => average(views.map(v => b.views[v.name][key])));
    const totals = {
      drawsPerFrame: means('meanDraws'), trianglesPerFrame: means('meanTriangles'),
      drainedMsPerFrame: means('drainedMsPerFrame'), gpuMs: checks.completeGpuTimers ? means('gpuMs') : null
    };
    return { runOrder, samplesBeforeAfter: measuredFrames, dt, countPerView: count, historicalProbe,
      warmup: 'One prime render, six per view (one face each if probes are enabled), two settling renders before each sample. Probe cadence starts fresh on the first measured frame.',
      checks, fails, bakes, budgetMs, timingComparable, totalsBeforeAfter: timingComparable ? totals : null, before, after,
      caveat: 'Sequential rendering on two equally weighted fixed cameras. Eleven bots posed once at fixed team spawn slots with original yaw, AI frozen. Includes one final GL read per batch. Small samples, probe cadence and browser caches can bias timings. No hardware FPS inference or isolation of individual changes.' };
  } catch (error) {
    return { runOrder, fails: [error.message], timingComparable: false, totalsBeforeAfter: null,
      bakes, budgetMs, elapsedMs: Math.round(performance.now() - startedAt), countPerView: count };
  } finally { parentGame.update = oldUpdate; restoreSettings(); }
})()

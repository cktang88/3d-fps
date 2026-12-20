// Run on fresh pages with gate=false and true. Both poll the same fence after
// update 3. Only the gated run skips updates (including input) until it signals.
// perf_range_body_medium.json instead gates after update 1. Compare live,
// full and tiny on separate pages, keeping all six updates and shadow passes.
// perf_range_look_down_medium.json turns toward the local body on update 3.
// These are wall times to observe completion, not GPU or presentation timestamps.
(async () => {
  const g = window.__game, view = g.renderer, r = view.renderer, gl = r.getContext();
  const gate = window.__qa.gate, dt = 1 / 60, info = r.info;
  const mode = window.__qa.rangeBody, probe = mode !== undefined;
  const lookDown = window.__qa.rangeLookDown ?? false, downPitch = -1.32;
  const check = (ok, why) => { if (!ok) throw Error('Range queue: ' + why); };
  check(typeof gate === 'boolean' && !g.started && g.paused && g.menu.isOpen && !g.match.gallery, 'expected fresh menu');
  check(view.features.name === 'Medium' && view.upscaling === 'off' && !view.gpuTimer.enabled &&
    g.currentWeapon.id === 'm4' && g.inventory[1]?.id === 'p226', 'unexpected preset, timer or models');
  if (probe) check(gate && ['live', 'full', 'tiny'].includes(mode) && view.gpuInfo.software &&
    !view.features.probe && [view.internalSize, view.outputSize].every(s => s.w === 478 && s.h === 269),
    'body probe requires gated 478x269 software Medium');
  check(lookDown === false || (lookDown === true && probe && mode !== 'tiny'), 'look-down requires live or full body');
  const parts = new Set();
  let body, proxy, sample;
  const update = g.update, own = Object.hasOwn(g, 'update'), direct = r.renderBufferDirect;
  const skip = window.__qaSkipRender, fixed = window.__qaFixedDt;
  const now = () => performance.now(), ms = t => +t.toFixed(2);
  const frames = [], fences = new Set(), timings = {}, polls = {};
  let fail, pending = false, mid, signalMs, skips = 0, panelDraws = 0;
  const failure = new Promise((_, reject) => { fail = reject; });
  const bounded = async (work, label, limit = 35000) => {
    const timer = setTimeout(() => fail(Error('Timeout during ' + label)), limit);
    try { return await Promise.race([work, failure]); }
    finally { clearTimeout(timer); }
  };
  const lost = () => fail(Error('WebGL context lost'));
  const visibility = () => { if (document.hidden) fail(Error('Page hidden during capture')); };
  const healthy = () => check(!document.hidden && !gl.isContextLost() && info === r.info &&
    !g.recovery.failures && !g.recovery.blocked, 'invalid or interrupted frame');
  const drain = label => new Promise((resolve, reject) => {
    const start = now(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    check(sync, 'missing fence');
    const job = { sync, timer: null };
    fences.add(job);
    polls[label] = 0;
    gl.flush();
    const poll = () => {
      try {
        healthy();
        polls[label]++;
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.TIMEOUT_EXPIRED && now() - start < 30000) {
          job.timer = setTimeout(poll, 8);
          return;
        }
        check(status === gl.CONDITION_SATISFIED || status === gl.ALREADY_SIGNALED, 'failed fence ' + label);
        timings[label] = ms(now() - start);
        gl.deleteSync(sync);
        fences.delete(job);
        resolve();
      } catch (e) { reject(e); }
    };
    poll();
  });
  try {
    healthy();
    document.addEventListener('visibilitychange', visibility);
    g.canvas.addEventListener('webglcontextlost', lost);
    g.update = () => {};
    window.__qaSkipRender = true;
    window.__qaFixedDt = dt;
    await bounded(Promise.all([g._rigsLoading, g.gunModels.loadRest()]), 'model loading', 45000);
    check(g._rigsReady && g.gunModels.manifest.every(k => g.gunModels.fp[k]), 'incomplete model load');
    await bounded(drain('beforeMs'), 'pre-launch drain');
    check(!gl.getError(), 'preexisting GL error');
    const programsBefore = info.programs.length, play = now();
    g.menu.close();
    await bounded(g.startMatch('range'), 'Range startup');
    g.paused = false;
    const launched = now(), gallery = g.match.gallery.root;
    timings.launchMs = ms(launched - play);
    if (probe) {
      const ch = g.viewmodel.body?.ch;
      body = ch?.root;
      proxy = ch?.model.userData.mergedShadowProxy;
      check(body?.parent === view.scene && proxy?.castShadow && !proxy.frustumCulled, 'missing body or shadow');
      body.traverse(o => { if (o.isMesh && o.frustumCulled && !o.castShadow) parts.add(o); });
      check(parts.size > 0, 'no body culling candidates');
      if (mode !== 'live') for (const part of parts) part.frustumCulled = false;
    }
    r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      if (sample && (object === proxy || (camera === view.camera && parts.has(object)))) {
        const shadow = object === proxy;
        check(shadow ? camera === g.level.sun.shadow.camera : scene === view.scene &&
          this.getRenderTarget() === view.composer.inputBuffer, 'wrong body pass');
        const tiny = !shadow && mode === 'tiny' && frames.length === 0;
        const { start, count } = geometry.drawRange, { calls, triangles } = info.render;
        // Keep the real attributes, material, buffers and draw call. Limit
        // only this color submission, even if the geometry is shared.
        try {
          if (tiny) geometry.setDrawRange(Math.max(start, group?.start ?? 0), 3);
          return direct.apply(this, arguments);
        } finally {
          if (tiny) geometry.setDrawRange(start, count);
          sample[shadow ? 'shadowDraws' : 'draws'] += info.render.calls - calls;
          sample[shadow ? 'shadowTriangles' : 'triangles'] += info.render.triangles - triangles;
        }
      }
      if (object !== gallery || camera !== view.camera) return direct.apply(this, arguments);
      check(scene === view.scene && this.getRenderTarget() === view.composer.inputBuffer, 'wrong gallery pass');
      const before = info.render.calls;
      const result = direct.apply(this, arguments);
      panelDraws += info.render.calls - before;
      return result;
    };
    window.__qaSkipRender = false;
    await bounded(new Promise((resolve, reject) => {
      g.update = function (d, ...args) {
        if (frames.length === 6) return;
        if (gate && pending) { skips++; return; }
        try {
          const enter = now(), previous = frames.at(-1), tick = g.frame;
          if (previous) previous.gap = ms(enter - launched - previous.exit);
          check(d === dt && !g.paused && g.mode.range && !document.hidden, 'missed live update');
          panelDraws = 0;
          if (probe) sample = { draws: 0, triangles: 0, shadowDraws: 0, shadowTriangles: 0 };
          const down = lookDown && frames.length >= 2;
          if (lookDown && frames.length === 2) g.player.pitch = downPitch;
          update.call(this, d, ...args);
          const exit = now(), { calls: draws, triangles } = info.render;
          check(g.frame === tick + 1 && draws > 0 && (down || panelDraws > 0), 'missing live frame or gallery draw');
          frames.push({ n: frames.length + 1, enter: ms(enter - launched), exit: ms(exit - launched),
            elapsed: ms(exit - enter), draws, triangles, panelDraws, programs: info.programs.length });
          if (sample) {
            const tiny = mode === 'tiny' && frames.length === 1;
            const pitch = down ? downPitch : 0;
            check(body.visible && Math.abs(g.player.pitch - pitch) < 1e-4 && Math.abs(view.camera.rotation.x - pitch) < 1e-4 &&
              sample.shadowDraws && sample.shadowTriangles, 'unexpected pitch or missing body shadow');
            if (lookDown) sample.cameraPitch = view.camera.rotation.x;
            if (down) check(sample.draws > 0 && sample.triangles > sample.draws, 'missing visible body draw');
            if (mode === 'live') check(down ? sample.draws <= parts.size : sample.draws === 0, 'invalid live body draws');
            else check(sample.draws === parts.size &&
              (tiny ? sample.triangles === sample.draws : sample.triangles > sample.draws), 'invalid body submissions');
            frames.at(-1).body = sample;
            sample = null;
          }
          if (frames.length === (probe ? 1 : 3)) {
            pending = true;
            mid = drain('midDrainMs').then(() => { pending = false; signalMs = ms(now() - launched); }, fail);
          }
          if (frames.length === 6) resolve();
        } catch (e) { reject(e); }
      };
    }), 'six live updates', 60000);
    window.__qaSkipRender = true;
    timings.throughFramesMs = ms(now() - play);
    await bounded(drain('finalDrainMs'), 'final drain');
    timings.playThroughDrainMs = ms(now() - play);
    await bounded(mid, 'mid drain');
    healthy();
    check(!gl.getError() && signalMs != null, 'GL error or missing mid signal');
    return { gate, frames, skips, polls, signalMs, timings, programsBefore, programsAfter: info.programs.length,
      ...(probe && { rangeBody: mode, candidates: parts.size }), ...(lookDown && { rangeLookDown: true }) };
  } finally {
    if (own) g.update = update;
    else delete g.update;
    r.renderBufferDirect = direct;
    if (probe && mode !== 'live') for (const part of parts) part.frustumCulled = true;
    window.__qaSkipRender = skip;
    window.__qaFixedDt = fixed;
    document.removeEventListener('visibilitychange', visibility);
    g.canvas.removeEventListener('webglcontextlost', lost);
    for (const job of fences) { clearTimeout(job.timer); gl.deleteSync(job.sync); }
  }
})()

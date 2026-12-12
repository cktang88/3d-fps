// Run on fresh pages with gate=false and true. Both poll the same fence after
// update 3. Only the gated run skips updates (including input) until it signals.
// These are wall times to observe completion, not GPU or presentation timestamps.
(async () => {
  const g = window.__game, view = g.renderer, r = view.renderer, gl = r.getContext();
  const gate = window.__qa.gate, dt = 1 / 60, info = r.info;
  const check = (ok, why) => { if (!ok) throw Error('Range queue: ' + why); };
  check(typeof gate === 'boolean' && !g.started && g.paused && g.menu.isOpen && !g.match.gallery, 'expected fresh menu');
  check(view.features.name === 'Medium' && view.upscaling === 'off' && !view.gpuTimer.enabled &&
    g.currentWeapon.id === 'm4' && g.inventory[1]?.id === 'p226', 'unexpected preset, timer or models');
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
    await bounded(Promise.all([g._rigsLoading, g.gunModels._rest]), 'model loading', 45000);
    check(g._rigsReady && g.gunModels.manifest.every(k => g.gunModels.fp[k]), 'incomplete model load');
    await bounded(drain('beforeMs'), 'pre-launch drain');
    check(!gl.getError(), 'preexisting GL error');
    const programsBefore = info.programs.length, play = now();
    g.menu.close();
    await bounded(g.startMatch('range'), 'Range startup');
    g.paused = false;
    const launched = now(), gallery = g.match.gallery.root;
    timings.launchMs = ms(launched - play);
    r.renderBufferDirect = function (camera, scene, geometry, material, object) {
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
          update.call(this, d, ...args);
          const exit = now(), { calls: draws, triangles } = info.render;
          check(g.frame === tick + 1 && panelDraws > 0 && draws > 0, 'missing live gallery draw');
          frames.push({ n: frames.length + 1, enter: ms(enter - launched), exit: ms(exit - launched),
            elapsed: ms(exit - enter), draws, triangles, panelDraws, programs: info.programs.length });
          if (frames.length === 3) {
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
    return { gate, frames, skips, polls, signalMs, timings, programsBefore, programsAfter: info.programs.length };
  } finally {
    if (own) g.update = update;
    else delete g.update;
    r.renderBufferDirect = direct;
    window.__qaSkipRender = skip;
    window.__qaFixedDt = fixed;
    document.removeEventListener('visibilitychange', visibility);
    g.canvas.removeEventListener('webglcontextlost', lost);
    for (const job of fences) { clearTimeout(job.timer); gl.deleteSync(job.sync); }
  }
})()

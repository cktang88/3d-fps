// Fresh paused menu, through activation only. Timings around the synchronous
// bot calls include any GC and scheduling delays. Frame counts measure
// animation callbacks, not presented frames. No GPU timers.
// Optional setup: window.__qaRosterTiming = true. Observe the existing
// upload / preview / fence path without adding GL queries, waits or draws.
(async () => {
  const g = window.__game;
  if (g.started || !g.paused || !g.menu.isOpen || g.renderer.features.name !== 'Low' ||
      g.bots.length || g.settings.botCount !== 8) throw Error('Expected a fresh Low menu');
  const restore = [], events = [], bursts = [], added = new Set(), spawned = new Set();
  const seed = 11245, random = Math.random, now = () => performance.now();
  let state = seed, timer, frameMarker, current, start, early = false;
  let frames = 0, counter, frameTimes;
  const countFrame = () => {
    frames++;
    frameTimes?.push(now() - start);
    counter = requestAnimationFrame(countFrame);
  };
  const clearMarkers = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frameMarker);
  };
  const next = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const round = n => Math.round(n * 1000) / 1000;
  const check = () => {
    if ((g.started || g.match.state === 'live') && (added.size !== 15 || spawned.size !== 15)) {
      early = true;
    }
  };
  function observeLaunch() {
    const view = g.renderer, r = view.renderer, info = r.info, gl = r.getContext();
    if (document.hidden || !window.__qaSkipRender || view.gpuTimer.enabled || g._benchRunning) {
      throw Error('Expected visible, idle launch without concurrent rendering');
    }
    const wrap = (object, key, make) => {
      const old = Object.getOwnPropertyDescriptor(object, key), hook = make(object[key]);
      restore.push(() => old ? Object.defineProperty(object, key, old) : delete object[key]);
      object[key] = hook;
      if (object[key] !== hook) throw Error('Cannot observe ' + key);
    };
    const at = () => now() - start, ticks = [], periodMs = 25;
    frameTimes = [];
    const beat = setInterval(() => ticks.push(at()), periodMs);
    restore.push(() => clearInterval(beat));
    let interrupted = false;
    const interrupt = () => { interrupted = true; };
    for (const [target, name] of [[document, 'visibilitychange'], [g.canvas, 'webglcontextlost']]) {
      target.addEventListener(name, interrupt);
      restore.push(() => target.removeEventListener(name, interrupt));
    }
    const textures = { calls: 0, allocated: 0, initMs: 0, maxInitMs: 0, imageCalls: 0, imageMs: 0 };
    let player, inInit = false, preview, fence, sync, activation;
    wrap(g, 'spawnPlayer', fn => function () {
      const enter = at(), result = fn.apply(this, arguments);
      player = { enter, exit: at() };
      return result;
    });
    wrap(g.hud, 'show', fn => function (show) {
      if (show) activation = at();
      return fn.apply(this, arguments);
    });
    // Calls include resident maps. Image submission time is nested in
    // initMs. Neither duration measures when the GPU finished the upload.
    wrap(r, 'initTexture', fn => function () {
      if (!player || preview) return fn.apply(this, arguments);
      const enter = at(), count = info.memory.textures;
      inInit = true;
      try { return fn.apply(this, arguments); }
      finally {
        inInit = false;
        const exit = at(), ms = exit - enter;
        textures.first ??= enter;
        textures.last = exit;
        textures.calls++;
        textures.allocated += info.memory.textures - count;
        textures.initMs += ms;
        textures.maxInitMs = Math.max(textures.maxInitMs, ms);
      }
    });
    for (const key of ['texImage2D', 'texSubImage2D']) wrap(gl, key, fn => function () {
      if (!inInit) return fn.apply(this, arguments);
      const enter = now(), result = fn.apply(this, arguments);
      textures.imageMs += now() - enter;
      textures.imageCalls++;
      return result;
    });
    wrap(r, 'render', fn => function (scene) {
      const target = r.getRenderTarget();
      if (!player || !target || scene === view.scene || !scene.children.includes(g.bots[0].model.root)) {
        return fn.apply(this, arguments);
      }
      if (preview) throw Error('Repeated actor preview');
      const { calls, triangles } = info.render;
      preview = { enter: at(), width: target.width, height: target.height };
      const result = fn.apply(this, arguments);
      preview.exit = at();
      preview.draws = info.render.calls - calls;
      preview.triangles = info.render.triangles - triangles;
      return result;
    });
    // Match by native sync identity. A deleted sync with no observed
    // signal is a timeout or interrupted wait, not evidence of completion.
    wrap(gl, 'fenceSync', fn => function () {
      if (!preview?.exit || fence) return fn.apply(this, arguments);
      fence = { enter: at(), polls: 0, pollMs: 0, maxPollGapMs: 0, status: 'unpolled' };
      sync = fn.apply(this, arguments);
      if (!sync) fence.status = 'missing';
      return sync;
    });
    wrap(gl, 'clientWaitSync', fn => function (s) {
      if (!sync || s !== sync) return fn.apply(this, arguments);
      const enter = at(), status = fn.apply(this, arguments), exit = at();
      fence.firstPoll ??= enter;
      fence.maxPollGapMs = Math.max(fence.maxPollGapMs, enter - (fence.lastPoll ?? enter));
      fence.lastPoll = exit;
      fence.polls++;
      fence.pollMs += exit - enter;
      fence.status = status === gl.TIMEOUT_EXPIRED ? 'pending'
        : status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED ? 'signaled' : 'failed';
      return status;
    });
    wrap(gl, 'deleteSync', fn => function (s) {
      const result = fn.apply(this, arguments);
      if (sync && s === sync) { fence.exit = at(); sync = null; }
      return result;
    });
    return total => {
      if (interrupted || document.hidden || gl.isContextLost() || info !== r.info || g.recovery.failures ||
          g.recovery.blocked || !player || activation == null || sync) throw Error('Interrupted roster timing');
      const intervals = [];
      let from = 0;
      const until = (label, to) => {
        if (to == null) return;
        let last = from, gap = 0, count = 0;
        for (const t of ticks) if (t > from && t <= to) { gap = Math.max(gap, t - last); last = t; count++; }
        intervals.push({ label, startMs: from, ms: to - from, timerTicks: count,
          maxTimerGapMs: Math.max(gap, to - last), callbacks: frameTimes.filter(t => t > from && t <= to).length });
        from = to;
      };
      until('preRoster', events[0].beforeMs);
      until('botAssembly', events.at(-1).beforeMs + events.at(-1).ms);
      until('throughPlayerSpawn', player.exit);
      until('beforeTextures', textures.first);
      until('textureSpan', textures.last);
      until('beforePreview', preview?.enter);
      until('previewRender', preview?.exit);
      until('beforeFence', fence?.enter);
      until('fenceSpan', fence?.exit);
      until('beforeActivation', activation);
      until('activation', total);
      const result = { periodMs, intervals, player, textures, preview: preview ?? null, fence: fence ?? null };
      return JSON.parse(JSON.stringify(result, (_, value) => typeof value === 'number' ? round(value) : value));
    };
  }
  try {
    const finish = window.__qaRosterTiming === true ? observeLaunch() : null;
    for (const key of ['addBot', 'spawnBot']) {
      const old = Object.getOwnPropertyDescriptor(g, key), fn = g[key];
      restore.push(() => old ? Object.defineProperty(g, key, old) : delete g[key]);
      g[key] = function (...args) {
        check();
        // A frame can precede a ready timer. Queue both markers before
        // the game's yield so a frame or a fallback timer ends this burst.
        if (!current) {
          const burst = { events: 0, cpuMs: 0, frame: frames };
          current = burst;
          bursts.push(burst);
          const finish = () => {
            if (current !== burst) return;
            clearMarkers();
            current = null;
            check();
          };
          frameMarker = requestAnimationFrame(finish);
          timer = setTimeout(finish, 0);
        }
        Math.random = next;
        const before = now();
        let value;
        try { value = fn.apply(this, args); } finally { Math.random = random; }
        const ms = now() - before;
        check();
        const bot = key === 'addBot' ? value : args[0];
        (key === 'addBot' ? added : spawned).add(bot);
        events.push({ key, bot: g.bots.indexOf(bot), burst: bursts.length, beforeMs: round(before - start), ms: round(ms) });
        current.events++;
        current.cpuMs += ms;
        return value;
      };
    }
    counter = requestAnimationFrame(countFrame);
    start = now();
    await g.startMatch('control', new AbortController().signal);
    const totalMs = now() - start;
    if (early) throw Error('Activated an incomplete roster');
    if (!g.started || g.match.state !== 'live' || !g.mode.control || !g.player.alive ||
        g.bots.length !== 15 || g.actors.length !== 16 || events.length !== 30 ||
        !g.bots.every(b => added.has(b) && spawned.has(b) && b.alive && b.agent && b.weapon &&
          b.model?.root.parent === g.renderer.scene && b.spareModel)) throw Error('Invalid Control roster');
    return { seed, frames, rosterFrames: bursts.at(-1).frame - bursts[0].frame,
      totalMs: round(totalMs), botMs: round(bursts.reduce((s, b) => s + b.cpuMs, 0)),
      maxBurstMs: round(Math.max(...bursts.map(b => b.cpuMs))), bots: g.bots.map(b => b.weapon.id),
      bursts: bursts.map(b => ({ frame: b.frame, events: b.events, cpuMs: round(b.cpuMs) })), events,
      ...(finish && { postSpawn: finish(totalMs) }) };
  } finally {
    current = null;
    clearMarkers();
    cancelAnimationFrame(counter);
    for (const undo of restore.reverse()) undo();
  }
})();

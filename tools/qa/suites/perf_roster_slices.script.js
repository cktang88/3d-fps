// Fresh paused menu, through activation only. Timings around the synchronous
// bot calls include any GC and scheduling delays. Frame counts measure
// animation callbacks, not presented frames. No GPU timers.
(async () => {
  const g = window.__game;
  if (g.started || !g.paused || !g.menu.isOpen || g.renderer.features.name !== 'Low' ||
      g.bots.length || g.settings.botCount !== 8) throw Error('Expected a fresh Low menu');
  const restore = [], events = [], bursts = [], added = new Set(), spawned = new Set();
  const seed = 11245, random = Math.random, now = () => performance.now();
  let state = seed, timer, frameMarker, current, start, early = false;
  let frames = 0, counter;
  const countFrame = () => {
    frames++;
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
  try {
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
      bursts: bursts.map(b => ({ frame: b.frame, events: b.events, cpuMs: round(b.cpuMs) })), events };
  } finally {
    current = null;
    clearMarkers();
    cancelAnimationFrame(counter);
    for (const undo of restore.reverse()) undo();
  }
})();

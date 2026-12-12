// Lose one real request on tab resume, then its first live successor.
// Keep native timers, the real worker and the regular callback queue.
(async () => {
  const g = window.__game, timing = g.perf.timing;
  const check = (ok, msg) => { if (!ok) throw Error('Worker wake: ' + msg); };
  check(timing.watch && !document.hidden, 'expected a visible tab with a worker');
  g.menu.close();
  await g.startMatch('range');
  g.paused = false;
  const request = window.requestAnimationFrame, update = g.update;
  const fixed = window.__qaFixedDt, skip = window.__qaSkipRender;
  const lost = [], alarms = [], steps = [], started = performance.now(), initial = g.frame;
  let timer;
  const observe = ({ data }) => {
    if (!data.historical && !data.response && data.phase === 'waitingForFrame') {
      alarms.push({ frame: data.frame, ms: data.observedGapMs });
    }
  };
  try {
    timing.watch.addEventListener('message', observe);
    delete window.__qaFixedDt;
    delete window.__qaSkipRender;
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Worker wake timeout ' + JSON.stringify({ alarms, steps }))), 20000);
      let dropWake = false;
      window.requestAnimationFrame = callback => {
        if (dropWake) {
          dropWake = false;
          lost.push(callback);
          return 0;
        }
        if (lost.length !== 1) return request.call(window, callback);
        // Let the probe and replacement run. Only the game tick queues
        // itself from inside its own callback. Drop that next request.
        return request.call(window, time => {
          const intercept = window.requestAnimationFrame;
          window.requestAnimationFrame = next => {
            if (next !== callback || lost.length !== 1) return intercept(next);
            lost.push(next);
            return 0;
          };
          try { callback(time); } finally { window.requestAnimationFrame = intercept; }
        });
      };
      g.update = function (dt) {
        window.__qaSkipRender = true;
        try {
          update.call(g, dt);
          steps.push(dt);
          if (steps.length === 3) resolve();
        } catch (error) { reject(error); }
        finally { delete window.__qaSkipRender; }
      };
      dropWake = true;
      document.dispatchEvent(new Event('resume'));
    });
    check(!g.recovery.blocked && !g.recovery.failures && !document.hidden, 'unhealthy session');
    check(alarms.length === 2 && alarms.every((a, i) => a.frame === initial + i && a.ms >= 5000),
      'missing worker alarms ' + JSON.stringify(alarms));
    check(steps[0] === 0 && steps[1] === 0 && steps[2] > 0 && g.frame === initial + 3, 'unexpected time steps');
    for (const cb of lost) cb(performance.now());
    check(g.frame === initial + 3 && lost.length === 2, 'late callback advanced play');
    return { alarms, steps, elapsedMs: Math.round(performance.now() - started), lateIgnored: lost.length };
  } finally {
    clearTimeout(timer);
    timing.watch.removeEventListener('message', observe);
    window.requestAnimationFrame = request;
    g.update = update;
    window.__qaFixedDt = fixed;
    window.__qaSkipRender = skip;
    g.paused = true;
    timing.reset();
  }
})();

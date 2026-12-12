// Drop scheduled callbacks on a fresh Range page. The clock and lifecycle events are synthetic.
(async () => {
  const g = window.__game, input = g.input;
  const check = (ok, why) => { if (!ok) throw Error('lost-rAF: ' + why); };
  g.menu.close();
  await g.startMatch('range');
  g.paused = false;
  const request = window.requestAnimationFrame.bind(window), queue = new Map(), restore = [];
  const dt = [], cases = [], cancelled = [], oldUpdate = g.update;
  let hidden = false, now = 0, id = 0;
  const replace = (obj, name, props) => {
    const previous = Object.getOwnPropertyDescriptor(obj, name);
    restore.push(() => previous ? Object.defineProperty(obj, name, previous) : delete obj[name]);
    if (props) Object.defineProperty(obj, name, { configurable: true, ...props });
    else delete obj[name];
  };
  const only = label => {
    check(queue.size === 1, label + ': expected one pending frame, got ' + queue.size);
    return queue.entries().next().value;
  };
  const take = label => { const [key, run] = only(label); queue.delete(key); return run; };
  const tick = (label, expected) => {
    const old = dt.length, before = g.frame;
    now += 16;
    take(label)(now);
    check(dt.length === old + 1 && g.frame === before + 1 && !g.recovery.failures, label + ': update failed or duplicated');
    if (expected != null) check(Math.abs(dt.at(-1) - expected) < 1e-7, label + ': dt=' + dt.at(-1));
    only(label + ' successor');
  };
  const key = (repeat = false) => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', repeat }));
  const click = () => g.canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  const show = persisted => dispatchEvent(new PageTransitionEvent('pageshow', { persisted }));
  const resume = () => document.dispatchEvent(new Event('resume'));
  const visibility = on => { hidden = !on; document.dispatchEvent(new Event('visibilitychange')); };
  const recover = (label, trigger, inputWake = false) => {
    const [lost] = only(label), stale = take(label);
    const before = g.frame, stamps = dt.length;
    trigger();
    const [active] = only(label + ' wake');
    check(active !== lost, label + ': lost request reused');
    if (inputWake) {
      key(); click();
      check(only(label + ' extra input')[0] === active, label + ': second rearm');
    }
    stale(now);
    check(g.frame === before && dt.length === stamps && only(label + ' late callback')[0] === active, label + ': stale callback advanced game');
    tick(label + ' return', 0);
    tick(label + ' regular', 0.016);
    cases.push(label);
  };
  try {
    // Keep the runner's clock and skip flag until the native callback hands off.
    replace(window, 'requestAnimationFrame', { value: callback => { const key = id++; queue.set(key, callback); return key; } });
    replace(window, 'cancelAnimationFrame', { value: key => { cancelled.push(key); queue.delete(key); } });
    await new Promise(resolve => request(resolve));
    only('native handoff');
    check(!document.hidden && !g.paused && g.started, 'Range inactive');
    now = performance.now();
    replace(document, 'hidden', { get: () => hidden });
    replace(document, 'visibilityState', { get: () => hidden ? 'hidden' : 'visible' });
    replace(performance, 'now', { value: () => now });
    replace(window, '__qaFixedDt'); replace(window, '__qaSkipRender');
    replace(g, 'update', { value(delta) {
      dt.push(delta);
      // Keep the production frame driver on real step semantics. Suppress only GPU work.
      window.__qaSkipRender = true;
      try { return oldUpdate.call(g, delta); } finally { delete window.__qaSkipRender; }
    } });
    input._press('KeyW', now); input._press('ShiftLeft', now); input.mouseDX = 7; input.wheel = -1;
    recover('visible', () => {
      visibility(false);
      check(!input.down.size && !input.pressed.size && !input.mouseDX && !input.wheel && input.wasCleared, 'held input survived hide');
      now += 7200;
      visibility(true);
    });
    const healthy = only('healthy')[0];
    show(false); key(); click();
    check(only('healthy input')[0] === healthy, 'healthy request replaced');
    recover('pageshow', () => { now += 6100; show(true); });
    recover('resume', () => { now += 6100; resume(); });
    const young = only('near threshold')[0];
    now += 4990; key(); click();
    check(only('under five seconds')[0] === young, 'rearmed too soon');
    now += 20; key(true);
    check(only('repeat key')[0] === young, 'repeat rearmed');
    recover('key', () => key(), true);
    recover('pointer', () => { now += 5010; click(); }, true);
    check(!g.recovery.blocked && !g.paused && !g.renderer.renderer.getContext().isContextLost(), 'recovery or context loss');
    return { cases, dt, inputCleared: true, pending: queue.size, requests: id, cancelled, simulationFrames: dt.length };
  } finally {
    g.paused = true; input.clear();
    for (const reset of restore.reverse()) reset();
    // The fresh page is closed by runner.mjs, including on failure.
    if (queue.size === 1) take('cleanup')(performance.now());
  }
})()

// node --test tools/perf/visibility.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { Input } from '../../src/core/Input.js';

// Load the browser entry point without creating DOM menus, WebGL or physics.
registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  if (url.endsWith('/src/ui/Menu.js')) return { format: 'module', shortCircuit: true, source: `
    export class Menu { open() {} }
    export function loadSettings() { return { dynamicRes: true, fpsCounter: true }; }
    export function saveSettings() {}
  ` };
  return next(url, ctx);
} });
globalThis.window = {};
const { Game } = await import('../../src/game/Game.js');
const { Renderer } = await import('../../src/render/Renderer.js');
const { AdaptiveQuality } = await import('../../src/render/Adaptive.js');
const { Perf } = await import('../../src/render/Perf.js');
const { HUD } = await import('../../src/ui/HUD.js');

test('tab suspension does not advance gameplay or penalize frame pacing', async t => {
  let now = 100, frame, dt, resizes = 0, holds = 0;
  const fps = { style: {} };
  globalThis.performance = { now: () => now };
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, getElementById: () => ({ querySelector: () => ({}), remove() {} }),
  });
  globalThis.addEventListener = () => {};
  globalThis.requestAnimationFrame = cb => { frame = cb; };
  t.mock.method(Game.prototype, 'init', function () {
    this.input = {};
    this.audio = { pausePendingActions: () => holds++ };
    this.renderer = Object.assign(Object.create(Renderer.prototype), {
      settings: this.settings, dynScale: 1, resize: () => resizes++,
    });
    this.hud = Object.assign(Object.create(HUD.prototype), { game: this, el: { fps } });
    this.hud.resetFrameTiming();
    this.adaptive = new AdaptiveQuality(this);
  });
  t.mock.method(Game.prototype, 'update', function (elapsed) {
    dt = elapsed;
    this.renderer._updateDynRes();
    this.adaptive.update(true);
    this.hud._updateFps(now);
  });
  await import('../../src/main.js');
  const { renderer, adaptive } = window.__game;
  const tick = (n, hz = 60) => { for (let i = 0; i < n; i++) frame(now += 1000 / hz); };
  function suspend(ms) {
    const previous = holds;
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(holds, previous + 1, 'audio must pause even without a frame');
    now += ms; // the browser delivers no frames while the tab is hidden
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    tick(1);
    assert.equal(holds, previous + 1);
  }

  for (const gap of [400, 3000]) {
    tick(36);
    const liveMs = adaptive.liveMs;
    suspend(gap);
    assert.equal(dt, 0);
    assert.equal(adaptive.liveMs, liveMs);
    assert.equal(renderer.dynScale, 1);
    assert.equal(resizes, 0);
    assert.match(fps.textContent, /^60 FPS /);
  }
  tick(36);
  assert.ok(Math.abs(dt - 1 / 60) < 1e-9);
  assert.match(fps.textContent, /^60 FPS /);
  tick(30, 30);
  assert.ok(renderer.dynScale < 1, 'genuine sustained slow frames still reduce resolution');
  const previous = renderer.dynScale;
  suspend(3000);
  assert.equal(renderer.dynScale, previous, 'resume preserves a reduced resolution too');
  window.__qaFixedDt = 0.05;
  suspend(2000);
  assert.equal(dt, 0.05, 'fixed QA steps retain precedence');
  assert.equal(renderer.dynScale, 1, 'QA still bypasses dynamic resolution');
});

test('a lost wake callback can be replaced without running a second animation loop', async t => {
  let now = 12, id = 0, resets = 0;
  const events = new EventTarget(), pending = new Map(), calls = [];
  globalThis.performance = { now: () => now };
  globalThis.window = {};
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, getElementById: () => ({ querySelector: () => ({}), remove() {} }),
  });
  let mouseDown;
  globalThis.addEventListener = (type, handler) => {
    if (type === 'mousedown') mouseDown = handler;
    events.addEventListener(type, handler);
  };
  globalThis.requestAnimationFrame = cb => {
    assert.equal(pending.size, 0, 'two pending frames');
    pending.set(id, cb);
    return id++;
  };
  globalThis.cancelAnimationFrame = handle => pending.delete(handle);
  t.mock.method(Game.prototype, 'init', function () {
    this.input = {};
    this.perf = new Perf(this);
    const timing = this.perf.timing;
    const clearTiming = timing.reset.bind(timing);
    timing.reset = () => { resets++; clearTiming(); };
    this.renderer = { resetFrameTiming() {}, internalSize: { w: 640, h: 360, scale: 1 },
      renderer: { info: { programs: [], render: { calls: 1, triangles: 1 } } } };
    this.started = true; this.paused = false;
  });
  t.mock.method(Game.prototype, 'update', function (dt) { this.frame++; this.perf.timing.render(); calls.push(dt); });
  await import('../../src/main.js?wake');
  const tick = () => {
    const [key, cb] = pending.entries().next().value;
    pending.delete(key);
    cb(now += 16);
  };
  const audio = window.__game.audio = { running: false, resume: t.mock.fn() };
  mouseDown({ isTrusted: false });
  mouseDown({ isTrusted: true, repeat: true });
  assert.equal(audio.resume.mock.callCount(), 0);
  mouseDown({ isTrusted: true });
  audio.running = true;
  mouseDown({ isTrusted: true });
  assert.equal(audio.resume.mock.callCount(), 1);
  assert.equal(id, 1, 'audio recovery must not restart a responsive loop');
  const old = pending.get(0);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  now += 6000;
  events.dispatchEvent(new Event('pointerdown'));
  assert.equal(id, 1);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  old(now);
  assert.equal(id, 2);
  tick(); tick();
  for (const resume of [
    () => events.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })),
    () => document.dispatchEvent(new Event('resume')),
  ]) {
    const lost = pending.values().next().value;
    pending.clear();
    resume();
    lost(now);
    tick(); tick();
  }
  assert.deepEqual(calls, [0, 0.016, 0, 0.016, 0, 0.016]);
  const count = resets;
  for (const type of ['keydown', 'pointerdown']) {
    const n = id;
    now += 4999;
    events.dispatchEvent(new Event(type));
    now += 1;
    events.dispatchEvent(Object.assign(new Event('keydown'), { repeat: true }));
    assert.equal(id, n);
    const stale = pending.values().next().value;
    events.dispatchEvent(new Event(type));
    now += 6000;
    events.dispatchEvent(new Event(type));
    assert.equal(id, n + 1, 'retry once until a frame arrives');
    stale(now);
    tick(); tick();
    assert.deepEqual(calls.slice(-2), [0, 0.016]);
    assert.equal(resets, count, 'keep diagnostics for a long visible gap');
  }

  // The profile and the main loop can both lose their next callback.
  const { perf } = window.__game;
  pending.clear();
  const before = perf.timing.report();
  const profile = perf.cpuProfile(2);
  const abort = t.mock.method(perf, 'interrupt');
  assert.equal(window.__qaSkipRender, true);
  pending.clear();
  now += 5000;
  events.dispatchEvent(new Event('keydown'));
  assert.equal(abort.mock.callCount(), 1);
  await assert.rejects(profile, /profiling interrupted/);
  assert.equal(window.__qaSkipRender, undefined);
  assert.equal(window.__qaFixedDt, undefined);
  assert.equal(resets, count);
  tick(); tick();
  assert.deepEqual(calls.slice(-2), [0, 0.016]);
  const report = perf.timing.report();
  assert.equal(report.frames, before.frames + 2);
  assert.equal(report.atLeast250ms, before.atLeast250ms + 1);
  assert.equal(report.recent.at(-1).gapMs, 5016);
  assert.deepEqual(report.recent.slice(0, -1), before.recent);
});

test('only a current worker alert can recover a lost callback without input', async t => {
  let now = 0, id = 0;
  const pending = new Map(), calls = [];
  globalThis.window = new EventTarget();
  globalThis.addEventListener = window.addEventListener.bind(window);
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, getElementById: () => ({ querySelector: () => ({}), remove() {} }),
  });
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = cb => { pending.set(++id, cb); return id; };
  globalThis.cancelAnimationFrame = key => pending.delete(key);
  globalThis.Worker = class { postMessage() {} };
  t.after(() => { delete globalThis.Worker; });
  t.mock.method(Game.prototype, 'init', function () {
    this.input = {};
    this.renderer = { resetFrameTiming() {}, internalSize: { w: 640, h: 360, scale: 1 },
      renderer: { info: { programs: [], memory: {}, render: { calls: 1, triangles: 1 } } } };
    this.perf = new Perf(this);
    this.started = true; this.paused = false;
  });
  t.mock.method(Game.prototype, 'update', function (dt) { this.frame++; this.perf.timing.render(); calls.push(dt); });
  await import('../../src/main.js?watch');
  const g = window.__game, timing = g.perf.timing;
  const tick = () => {
    now += 16;
    for (const [key, cb] of [...pending]) if (pending.delete(key)) cb(now);
  };
  const alert = (extra = {}) => timing.watch.onmessage({ data: {
    phase: 'waitingForFrame', at: timing.watchSince + now, frame: g.frame, observedGapMs: 5000, ...extra,
  } });
  tick();
  alert(); // a stale report received just after a healthy callback
  now += 10000;
  alert({ historical: true }); // another tab can save a matching frame number
  assert.equal(timing.report().lastUnresponsiveFrame.frame, g.frame);
  assert.ok(!('historical' in timing.report().lastUnresponsiveFrame));
  alert({ phase: 'render' });
  alert({ response: 'progress' });
  alert({ at: timing.watchSince - 1 });
  alert({ frame: g.frame - 1 });
  g.paused = true; alert(); g.paused = false;
  assert.equal(pending.size, 1);
  alert(); alert();
  assert.equal(pending.size, 2, 'one probe behind a slow frame');
  tick();
  assert.equal(calls.at(-1), 0.1, 'slow frame still uses the clamped elapsed time');
  assert.equal(pending.size, 1);

  const lost = pending.values().next().value;
  pending.clear();
  now += 5000;
  alert(); alert();
  tick(); // only the probe arrives
  lost(now); // a late game callback cannot restart its old loop
  alert();
  assert.equal(pending.size, 1);
  tick(); tick();
  assert.deepEqual(calls.slice(1), [0.1, 0, 0.016]);
  assert.equal(timing.report().recent.at(-1).gapMs, 5032);

  // Losing the automatic replacement must not disable the input fallback.
  pending.clear();
  now += 5000;
  alert(); tick();
  assert.equal(pending.size, 1);
  pending.clear();
  now += 5000;
  window.dispatchEvent(new Event('pointerdown'));
  assert.equal(pending.size, 1);
  tick();

  // A match change invalidates the alert even if the old callback was lost.
  pending.clear();
  now += 5000;
  alert();
  timing.newMatch();
  tick();
  assert.equal(pending.size, 0);
  window.dispatchEvent(new Event('pointerdown'));
  tick();
  assert.equal(pending.size, 1, 'fresh input still recovers the loop');

  // A first callback lost on tab return must not require an earlier
  // finished frame, and the gap is never a simulation sample.
  g.match = { state: 'live' };
  const markers = [];
  timing.watch.postMessage = data => markers.push(data);
  for (const wake of [
    () => document.dispatchEvent(new Event('resume')),
    () => { timing.reset(); timing.watchFirstFrame(); },
    () => { timing.begin(); timing.newMatch(); timing.finish(); },
  ]) {
    wake();
    assert.equal(markers.at(-1), g.frame * 8 + 4);
    const frames = timing.frames;
    pending.clear();
    now += 5100;
    alert({ at: timing.watchSince - 1 });
    assert.equal(pending.size, 0, 'earlier wait on the same frame');
    alert();
    tick(); tick();
    assert.equal(pending.size, 1);
    assert.equal(calls.at(-1), 0);
    assert.equal(timing.frames, frames);
    assert.equal(timing.firstWait, null);
  }
  timing.reset();
  timing.watchFirstFrame();
  g.paused = true;
  timing.reset();
  assert.equal(markers.at(-1), -1);
  now += 6000;
  alert();
  assert.equal(pending.size, 1);

  // A failed first update has no completed timing sample. Its successor
  // still needs a watch in case the browser drops the scheduled callback.
  g.paused = false;
  g.input = new Input(new EventTarget());
  t.mock.method(console, 'error', () => {});
  for (const drop of [false, true]) {
    timing.newMatch();
    timing.watchFirstFrame();
    g.input.pressed.add('Space');
    g.input.released.add('KeyW');
    g.update = () => { g.frame++; timing.render(); throw Error('transient frame error'); };
    tick();
    delete g.update;
    assert.equal(g.recovery.failures, 1);
    assert.equal(g.input.pressed.size + g.input.released.size, 0);
    assert.deepEqual(markers.slice(-2), [-1, g.frame * 8 + 4]);
    assert.equal(pending.size, 1);
    const successor = pending.values().next().value, before = calls.length;
    if (drop) pending.clear();
    now += 5100;
    alert(); alert();
    assert.equal(pending.size, drop ? 1 : 2, 'one probe behind the original request');
    tick();
    if (drop) {
      successor(now); // The late callback must not start a second loop.
      assert.equal(calls.length, before);
      tick();
    }
    assert.deepEqual(calls.slice(before), [drop ? 0 : 0.1]);
    assert.equal(timing.frames, 0, 'discard the incomplete interval');
    assert.equal(g.recovery.failures, 0);
    assert.equal(pending.size, 1);
    tick();
    assert.equal(calls.at(-1), 0.016);
    assert.equal(timing.frames, 1);
  }
});

test('an input probe preserves slow benchmark frames and recovers two missing callbacks', async t => {
  const { runBenchmark } = await import('../../src/render/Benchmark.js');
  const { GpuTimer } = await import('../../src/render/GpuTimer.js');
  let now = 0, id = 0;
  const pending = new Map(), gl = { getExtension: () => null };
  globalThis.window = new EventTarget();
  globalThis.addEventListener = window.addEventListener.bind(window);
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, getElementById: () => ({ querySelector: () => ({}), remove() {} }),
  });
  globalThis.devicePixelRatio = 1;
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = cb => { pending.set(++id, cb); return id; };
  globalThis.cancelAnimationFrame = key => pending.delete(key);
  t.mock.method(Game.prototype, 'init', function () {
    this.settings = { quality: 1, loadout: { primary: 'scar' } };
    this.input = { down: new Set() };
    this.match = { state: 'idle' };
    this.startMatch = () => { this.started = true; this.match.state = 'live'; };
    this.renderer = {
      gpuTimer: new GpuTimer(gl), applySettings() {}, resetFrameTiming() {},
      renderer: { getContext: () => gl, info: { render: { calls: 1 } }, compileAsync() {} },
    };
  });
  const updates = t.mock.method(Game.prototype, 'update', () => {});
  await import('../../src/main.js?benchmark');
  const g = window.__game, turn = () => new Promise(resolve => setImmediate(resolve));
  async function tick() {
    now += 16;
    for (const [key, callback] of [...pending]) {
      if (pending.delete(key)) callback(now);
      await turn(); // the browser drains promises between callbacks
    }
  }
  const press = () => window.dispatchEvent(new Event('pointerdown'));
  for (const drop of [false, true]) {
    const tour = runBenchmark(g, { steps: [0], framesPerView: 1, warmupFramesPerView: 0 });
    await turn();
    await tick();
    assert.equal(pending.size, 2);
    const stale = [...pending.values()];
    if (drop) pending.clear();
    now += 10000;
    press(); press();
    if (drop) assert.equal(pending.size, 1, 'one probe across repeated input');
    for (let i = 0; i < 8 && g._benchRunning; i++) await tick();
    assert.equal(g._benchRunning, false);
    const result = await tour;
    if (drop) {
      assert.match(result.error, /interrupted/i);
      const count = updates.mock.callCount();
      for (const callback of stale) callback(now);
      await turn();
      assert.equal(updates.mock.callCount(), count);
    } else {
      assert.equal(result.steps[0].frames, 5);
      assert.equal(result.steps[0].maxMs, 10016);
    }
    assert.equal(pending.size, 1);
  }

  // A lifecycle wake takes precedence, even with a probe already queued.
  g._benchRunning = true;
  now += 5000;
  press();
  const late = [...pending.values()];
  assert.equal(late.length, 2);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  for (const callback of late) callback(now);
  assert.equal(pending.size, 1);
  now += 5000;
  press();
  const [scheduled, probe] = pending.entries();
  g.recovery.panel = {};
  pending.delete(probe[0]);
  probe[1](now);
  press();
  assert.deepEqual([...pending], [scheduled], 'recovery stays in control');
  g.recovery.panel = null;
  g._benchRunning = false;
});

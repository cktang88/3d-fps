// node --test tools/perf/benchmark_draws.test.mjs
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { Shutter } from '../../src/render/Sensor.js';
import { PerspectiveCamera, Vector3 } from 'three';
import { WebGLInfo } from 'three/src/renderers/webgl/WebGLInfo.js';
import { GpuTimer } from '../../src/render/GpuTimer.js';

// The HUD imports CSS. Drive the real benchmark and frame boundaries without a browser.
registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
globalThis.window = { __qaSkipRender: true };
globalThis.devicePixelRatio = 1;
globalThis.document = Object.assign(new EventTarget(), {
  hidden: false, getElementById: () => ({ querySelector: () => ({}) }),
});
const { Game } = await import('../../src/game/Game.js');
const { Renderer, GradeEffect } = await import('../../src/render/Renderer.js');
const { runBenchmark, benchText } = await import('../../src/render/Benchmark.js');
const { Menu, DEFAULT_SETTINGS } = await import('../../src/ui/Menu.js');

test('the benchmark button is available between matches and cannot disturb a paused match', () => {
  let clicks = 0;
  const game = { started: false, paused: true, renderer: {}, audio: { ui() { clicks++; } } };
  const button = new EventTarget();
  const menu = Object.assign(Object.create(Menu.prototype), {
    game, s: DEFAULT_SETTINGS,
    main: { querySelector: key => key === '[data-bench]' ? button : null, querySelectorAll: () => [] },
  });
  assert.match(menu.settingsHtml(), /<button data-bench>Run graphics benchmark/);
  menu.bindPage();
  game.started = true;
  const paused = menu.settingsHtml();
  assert.match(paused, /<button data-bench disabled[^>]*>Available between matches/);
  assert.equal(paused.match(/\bdisabled\b/g)?.length, 1);
  button.dispatchEvent(new Event('click')); // A stale handler cannot start a tour either.
  assert.equal(clicks, 0);
  assert(!game._benchRunning && game.paused);
});

test('benchmark counts offscreen and composer draws exactly once for each presented update', async () => {
  const noop = () => {}, hudCalls = [];
  const gl = { TRIANGLES: 4, getExtension: () => null };
  const info = new WebGLInfo(gl);
  info.autoReset = false;
  info.programs = [];
  const draw = n => { for (let i = 0; i < n; i++) info.update(3, gl.TRIANGLES, 1); };
  const g = new Game(null, { quality: 2, loadout: { primary: 'scar' } });
  const engine = g.renderer = Object.assign(Object.create(Renderer.prototype), {
    renderer: { info, getContext: () => gl, shadowMap: {}, compileAsync: noop },
    gpuTimer: new GpuTimer(gl), camera: new PerspectiveCamera(), scene: {}, lastFrameCalls: 0,
    internalSize: { w: 320, h: 180 }, outputSize: { w: 320, h: 180 },
    applySettings: noop, _updateDynRes: noop, _updateSun: noop, ads: 0, damagePulse: 0,
    chroma: { offset: { set: noop } }, vignette: {}, grade: new GradeEffect(),
    lens: { shutter: new Shutter() },
    worldPass: { clearPass: {} }, viewPass: { prepareDepth: noop, screen: {}, enabled: true }, fsrPass: { viewmodel: null },
    composer: { render: () => draw(7) },
  });
  Object.assign(g, {
    started: true, player: { alive: true, health: 100, position: new Vector3(), velocity: new Vector3() },
    input: { down: new Set(), consumeMouse: noop, justReleased: noop, endFrame: noop },
    physics: { step: noop }, fpcam: { update: noop },
    hud: { update: () => hudCalls.push(engine.lastFrameCalls), show: noop },
    audio: { updateListener: noop, setMuffle: noop }, effects: { update: noop }, botOcclusion: { update: noop },
    viewmodel: { holder: {}, update() {
      if (window.__qaSkipRender) return;
      if (engine.bench.probe !== 0) draw(3);
      if (g.input.down.has('Mouse2')) draw(5);
    } },
  });
  globalThis.requestAnimationFrame = cb => setImmediate(() => {
    g.paused = true; // Exercise the camera, viewmodel and composer without match simulation.
    g.update(1 / 60);
    cb(performance.now());
  });

  draw(31);
  g.update(1 / 60);
  assert.equal(info.render.calls, 31, 'simulation-only updates preserve the last presented count');
  const out = await runBenchmark(g, { framesPerView: 2, warmupFramesPerView: 1, steps: [0, 7] });
  assert.equal(out.error, undefined);
  assert.deepEqual(out.steps.map(s => s.views.map(v => v.calls)), [[10, 10, 10, 10, 15], [7, 7, 7, 7, 12]]);
  assert.deepEqual(out.steps.map(s => s.calls), [11, 8]);
  assert.deepEqual(hudCalls.slice(0, 3), [0, 0, 10], 'HUD sees only completed frames');
  assert.equal(hudCalls.at(-1), 12, 'the previous scope pass remains visible while a new frame is submitted');
  assert.equal(window.__qaSkipRender, true);
});

test('tab suspension invalidates a benchmark while a long visible frame stays in the sample', async t => {
  const gl = { getExtension: () => null }, update = () => {};
  const gpuTimer = new GpuTimer(gl);
  gpuTimer.enabled = true;
  const profile = { quality: 2, godMode: false, loadout: { primary: 'm4', secondary: 'p226' } };
  const saved = structuredClone(profile);
  const g = {
    started: true, paused: true, update, bots: [{ update }], input: { down: new Set() },
    settings: profile, currentWeapon: { id: profile.loadout.primary },
    applyLoadoutChange() { this.currentWeapon = { id: this.settings.loadout.primary }; },
    renderer: {
      renderer: { getContext: () => gl, compileAsync() {}, info: { render: { calls: 1 } } },
      gpuTimer, applySettings() {},
    },
  };
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  function visibility(hidden) {
    document.hidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  async function run(opts, gapAt, suspend) {
    let frame = 0, during;
    globalThis.cancelAnimationFrame = clearImmediate;
    globalThis.requestAnimationFrame = callback => {
      // main.js saves its original settings reference on unload, even mid-tour.
      during ??= { profile: structuredClone(profile), model: g.currentWeapon.id, practice: g.settings.godMode };
      // Both visibility changes happen between updates, including the final drain.
      if (++frame === gapAt) setImmediate(() => {
        if (suspend) visibility(true);
        now += 10000;
        if (suspend) visibility(false);
      });
      return setImmediate(() => {
        now += 16;
        g.update(1 / 60);
        callback(now);
      });
    };
    const out = await runBenchmark(g, { steps: [0], ...opts });
    if (frame) assert.deepEqual(during, { profile: saved, model: 'scar', practice: true });
    assert.equal(g.settings, profile);
    assert.deepEqual(profile, saved);
    assert.equal(g.currentWeapon.id, saved.loadout.primary);
    assert.equal(getEventListeners(document, 'visibilitychange').length, 0);
    assert.equal(g.update, update);
    assert.equal(g.bots[0].update, update);
    assert.equal(g.paused, true);
    assert.equal(g._benchRunning, false);
    assert.equal(gpuTimer.enabled, true);
    assert.equal(window.__qaSkipRender, true);
    return out;
  }
  const fixed = { framesPerView: 1, warmupFramesPerView: 0 };
  visibility(true);
  const hidden = await run(fixed);
  visibility(false);
  assert.match(benchText(hidden), /tab.*hidden/i);
  assert.doesNotMatch(benchText(hidden), /undefined/);
  assert.deepEqual(hidden.steps, []);
  for (const [opts, gap] of [[fixed, 2], [fixed, 6], [{ stepMs: 80, settleMs: 0 }, 2]]) {
    const out = await run(opts, gap, true);
    assert.match(out.error ?? '', /tab.*hidden/i);
    assert.deepEqual(out.steps, []);
  }
  const partial = await run({ ...fixed, steps: [0, 1] }, 8, true);
  assert.match(partial.error, /tab.*hidden/i);
  assert.deepEqual(partial.steps.map(s => s.p99), [16], 'preserve completed steps only');
  const visible = await run(fixed, 2, false);
  assert.equal(visible.error, undefined);
  assert.equal(visible.steps[0].p99, 10016);
  assert.equal(visible.steps[0].maxMs, 10016);
});

test('hiding during compilation restores play before a late shader result or rejection', async () => {
  const gl = { getExtension: () => null }, update = () => {};
  const turn = () => new Promise(resolve => setImmediate(resolve));
  for (const reject of [false, true]) {
    const shader = Promise.withResolvers();
    const profile = { quality: 2, loadout: { primary: 'scar' } };
    let compiles = 0, restores = 0;
    const g = {
      started: false, paused: true, match: { state: 'idle' }, update, bots: [{ update }],
      startMatch() { this.started = true; this.match.state = 'live'; },
      input: { down: new Set() }, settings: profile, menu: { open() { restores++; } },
      renderer: {
        gpuTimer: new GpuTimer(gl), dynScale: 0.75, applySettings() {},
        renderer: { getContext: () => gl, compileAsync() { compiles++; return shader.promise; } },
      },
    };
    const tour = runBenchmark(g, { steps: [0] });
    await turn();
    assert.equal(compiles, 2);
    assert.notEqual(g.update, update);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    document.hidden = false;
    await turn();
    assert.equal(g._benchRunning, false, 'cleanup is waiting for the GPU');
    assert.match((await tour).error, /tab.*hidden/i);
    assert.equal(g.update, update);
    assert.equal(g.bots[0].update, update);
    assert.equal(g.settings, profile);
    assert.equal(g.started, false);
    assert.equal(g.paused, true);
    assert.equal(restores, 1);

    g.startMatch();
    g.paused = false;
    g.renderer.dynScale = 0.9;
    if (reject) shader.reject(new Error('late compile failure'));
    else shader.resolve();
    await turn();
    assert.equal(g.started, true);
    assert.equal(g.paused, false);
    assert.equal(g.renderer.dynScale, 0.9);
    assert.equal(restores, 1);
  }
});

// The first update starts the clock. Each subsequent callback closes one
// supplied interval, including the last one after sampling has stopped.
function benchmarkFixture(t, mapId) {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const buttons = { '[data-bcopy]': {}, '[data-bclose]': {} };
  const ui = { querySelector: key => buttons[key] };
  t.mock.method(document, 'getElementById', () => ui);
  t.after(() => { delete globalThis.requestAnimationFrame; });
  const run = async (intervals, opts = {}, gpu = {}, onFrame) => {
    const gpuTimer = {
      available: true, enabled: false, pending: [], reset() {}, poll() {},
      window: () => ({ frames: intervals.length, disjoint: 0, total: 1.25, ms: { world: 1.25 }, ...gpu }),
    };
    const g = {
      mapId, started: true, paused: true, update() { now += 2; }, input: { down: new Set() },
      settings: { quality: 2, loadout: { primary: 'scar' } },
      renderer: {
        renderer: { getContext: () => ({ getExtension: () => null }), compileAsync() {}, info: { render: { calls: 7 } } },
        gpuInfo: { name: 'GPU <mock>' }, gpuTimer, applySettings() {},
        fastRender: { enabled: false, batch: false, triangles: true, cullClusters: false },
      },
    };
    let frame = 0;
    globalThis.requestAnimationFrame = cb => setImmediate(() => {
      if (frame) now += (intervals[frame - 1] ?? 16) - 2;
      frame++;
      onFrame?.(frame, g.renderer);
      g.update(1 / 60);
      cb(now);
    });
    return runBenchmark(g, { warmupFramesPerView: 0, steps: [0], settleMs: 0, ...opts });
  };
  return { run, buttons, ui };
}

test('the FastRender comparison replays identical Tideway views and restores every live switch', async t => {
  const { run, ui } = benchmarkFixture(t, 'tideway');
  let live;
  const out = await run([], { compareFastRender: true, framesPerView: 2, steps: undefined }, {}, (_, R) => {
    live = R.fastRender;
    const counts = R.renderer.info.render;
    counts.calls = live.enabled && live.batch ? 4 : 6;
    counts.triangles = !live.enabled || !live.cullClusters ? 300 : live.triangles ? 100 : 200;
  });
  assert.equal(out.error, undefined);
  assert.deepEqual(out.steps.map(r => [r.frames, r.calls, r.triangles]), [
    [10,6,300], [10,4,300], [10,4,200], [10,4,100], [10,6,300],
  ]);
  for (const row of out.steps) {
    assert.deepEqual(row.views.map(v => v.name), ['ferry','walk','tram','kiosk','scope']);
    assert.ok(row.views.every(v => v.frames === 2 && v.triangles === row.triangles));
  }
  assert.equal(out.steps[2].fastRender.triangles, false);
  assert.equal(out.steps[3].fastRender.triangles, true);
  assert.deepEqual(live, { enabled: false, batch: false, triangles: true, cullClusters: false });
  assert.deepEqual(out.env.fastRender, live);
  for (const text of [ui.innerHTML, benchText(out)]) {
    assert.match(text, /FastRender off \(repeat\)/);
    assert.match(text, /4 draws · 200 triangles/);
    assert.doesNotMatch(text, /undefined|NaN/);
  }
  const normal = await run([], { framesPerView: 1 });
  assert.match(benchText(normal), /FastRender · off/);
  assert.equal(normal.steps[0].name, 'Baseline (current settings)');
});

test('FastRender tour preserves preferences on cancellation or a change between steps', async t => {
  const { run } = benchmarkFixture(t);
  t.mock.method(console, 'error', () => {});
  for (const cancel of [true, false]) {
    let live;
    const out = await run([], { compareFastRender:true, framesPerView:1, steps:[0,3] }, {}, (_, R) => {
      live = R.fastRender;
      if (cancel && live.enabled) document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
      else R.internalSize = { w:live.enabled ? 640 : 800, h:360 };
    });
    assert.match(out.error, cancel ? /cancelled/i : /between FastRender steps/);
    assert.equal(out.steps.length, 1);
    assert.deepEqual(live, { enabled:false, batch:false, triangles:true, cullClusters:false });
  }
});

test('median, strict stall counts, slowest views and clipboard reflect the same completed intervals', async t => {
  const { run, buttons, ui } = benchmarkFixture(t);
  const out = await run([16, 8, 250, 300, 5001, 50, 51, 90, 25, 20], { framesPerView: 2 });
  const [r] = out.steps;
  assert.equal(r.medianMs, 50.5);
  assert.equal(r.p90, 5001);
  assert.equal(r.p10Fps, 0.2);
  assert.equal(r.over50, 5);
  assert.equal(r.over250, 2);
  assert.equal(r.views[2].over250, 1);
  assert.deepEqual(r.worstFrames, [
    { frame: 5, view: 'warehouse', ms: 5001, cpuMs: 2, gapMs: 4999 },
    { frame: 4, view: 'sun', ms: 300, cpuMs: 2, gapMs: 298 },
    { frame: 3, view: 'sun', ms: 250, cpuMs: 2, gapMs: 248 },
  ]);
  assert(r.gpuValid && r.gpuMs === 1.25);
  assert.match(ui.innerHTML, /GPU &lt;mock&gt;/);
  assert.doesNotMatch(ui.innerHTML, /<mock>/);
  let copied;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: s => { copied = s; } } });
  t.after(() => { delete navigator.clipboard; });
  await buttons['[data-bcopy]'].onclick({ target: {} });
  assert.equal(copied, benchText(out));
  for (const text of [ui.innerHTML, copied]) {
    assert.match(text, /50\.5 ms median/);
    assert.match(text, /0\.2 fps P10/);
    assert.match(text, /5 over 50 ms .*2 over 250 ms/);
    assert.match(text, /#5 warehouse\s+5001 \/ 2 \/ 4999 ms/);
    assert.match(text, /p99 is the longest/);
    assert.doesNotMatch(text, /undefined|NaN/);
  }
});

test('slow timed tours show skipped cameras and withhold partial or disjoint GPU measurements', async t => {
  const { run } = benchmarkFixture(t);
  for (const gpu of [{ frames: 1 }, { disjoint: 1 }, { total: 0 }, { ms: { world: NaN } }]) {
    const out = await run([275, 40], { stepMs: 200 }, gpu);
    const [r] = out.steps;
    assert.equal(r.frames, 2);
    assert.equal(r.medianMs, 157.5);
    assert.deepEqual(r.views.map(v => v.frames), [1, 1, 0, 0, 0]);
    assert.equal(r.views[4].medianMs, null);
    assert.equal(r.gpuValid, false);
    assert.equal(r.gpuMs, null);
    assert.equal(r.gpuPasses, null);
    assert.match(benchText(out), /Missed warehouse, containers, scope/);
    assert.match(benchText(out), /GPU timing omitted/);
    assert.doesNotMatch(benchText(out), /NaN|undefined|GPU 1\.25/);
  }
  const empty = await run([], { stepMs: 0 });
  assert.equal(empty.steps[0].ms, null);
  assert.match(benchText(empty), /No samples/);
});

test('long fixed tours retain tail samples without the small-sample warning', async t => {
  const { run } = benchmarkFixture(t);
  const intervals = Array.from({ length: 105 }, (_, i) => i + 3);
  const out = await run(intervals, { framesPerView: 21 });
  const [r] = out.steps;
  assert.deepEqual([r.medianMs, r.p95, r.p99, r.maxMs], [55, 102, 106, 107]);
  assert.equal(r.worstFrames[0].frame, 105);
  assert.doesNotMatch(benchText(out), /p99 is the longest|missed views|partial/i);
});

test('a resolution change invalidates the current step in either sampling mode', async t => {
  const { run } = benchmarkFixture(t);
  t.mock.method(console, 'error', () => {});
  for (const opts of [{ stepMs: 100 }, { framesPerView: 1 }]) {
    const out = await run([16, 16], opts, {}, (frame, renderer) => {
      renderer.internalSize = { w: frame === 1 ? 640 : 800, h: 360 };
    });
    assert.deepEqual(out.steps, []);
    assert.match(benchText(out), /Resolution changed/);
  }
});

test('context loss, Escape and update errors interrupt a pending benchmark', { timeout: 4000 }, async t => {
  const logs = t.mock.method(console, 'error', () => {});
  for (const phase of ['compile', 'drain', 'escape', 'error']) {
    const shader = Promise.withResolvers(), hooks = [], hdr = {}, prior = {}, after = {};
    const turn = () => new Promise(resolve => setImmediate(resolve));
    const gl = { getExtension: () => null }, canvas = new EventTarget();
    const update = () => { if (phase === 'error') throw Error('bad frame'); };
    const settings = { quality: 1, loadout: { primary: 'scar' } };
    let bound = [prior, 2, 3], applies = 0, frames = 0, reopened = false;
    const g = {
      canvas, started: false, paused: true, match: { state: 'idle' }, update, bots: [{ update }],
      startMatch() { this.started = true; this.match.state = 'live'; },
      input: { down: new Set() }, settings, menu: { open() { reopened = true; } },
      renderer: {
        gpuTimer: new GpuTimer(gl), dynScale: 0.75, applySettings() { applies++; },
        composer: { inputBuffer: hdr },
        renderer: {
          getContext: () => gl, info: { programs: [], render: { calls: 5 } },
          getRenderTarget: () => bound[0], getActiveCubeFace: () => bound[1], getActiveMipmapLevel: () => bound[2],
          setRenderTarget(...args) { bound = args; },
          compileAsync() { hooks.push(bound[0]); return shader.promise; },
        },
      },
    };
    globalThis.requestAnimationFrame = cb => {
      if (frames === 5) return; // No further animation callback after the final sample.
      setImmediate(() => { g.update(1 / 60); frames++; cb(); });
    };
    const tour = runBenchmark(g, { steps: [0], framesPerView: 1, warmupFramesPerView: 0 });
    await turn();
    assert.equal(hooks.length, 2);
    assert.ok(hooks.every(target => target === hdr));
    assert.ok(bound[0] === prior && bound[1] === 2 && bound[2] === 3);
    bound = [after, 4, 5];
    if (phase === 'drain') {
      shader.resolve();
      for (let i = 0; i < 10 && frames < 5; i++) await turn();
      assert.equal(frames, 5);
    }
    assert.equal(g._benchRunning, true);
    const recover = phase === 'escape' || phase === 'error';
    if (phase === 'error') assert.throws(() => g.update(1 / 60), /bad frame/);
    else if (phase === 'escape') document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    else canvas.dispatchEvent(new Event('webglcontextlost'));
    const out = await tour;
    assert.match(out.error, phase === 'error' ? /bad frame/ : recover ? /cancelled/i : /graphics context was lost/i);
    if (phase !== 'drain') shader.reject(new Error('late shader failure'));
    await turn();
    assert.ok(bound[0] === after && applies === (recover ? 2 : 1));
    assert.equal(getEventListeners(document, 'keydown').length, 0);
    assert.ok(reopened === recover && !g._benchRunning && !g.renderer.benchRunning && g.paused && !g.started);
    assert.ok(g.settings === settings && g.update === update && g.bots[0].update === update);
    assert.equal(getEventListeners(canvas, 'webglcontextlost').length, 0);
    assert.equal(getEventListeners(document, 'visibilitychange').length, 0);
  }
  assert.equal(logs.mock.callCount(), 1);
});

test('a visible wake or a lost callback releases a running tour and its hooks', async t => {
  const saved = {
    window, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  t.after(() => Object.assign(globalThis, saved));
  globalThis.window = Object.assign(new EventTarget(), { __qaSkipRender: true });
  const gl = { getExtension: () => null }, update = () => {};
  for (const cause of ['resume', 'pageshow', 'tour', 'game']) {
    let next = Promise.withResolvers(), cancelled = false, reopened = 0;
    globalThis.requestAnimationFrame = cb => { next.resolve(cb); return 0; };
    globalThis.cancelAnimationFrame = () => { cancelled = true; };
    const settings = { quality: 1, loadout: { primary: 'scar' } };
    const g = {
      started: false, paused: true, match: { state: 'idle' }, update, bots: [{ update }],
      startMatch() { this.started = true; this.match.state = 'live'; },
      input: { down: new Set() }, settings, menu: { open() { reopened++; } },
      renderer: {
        gpuTimer: new GpuTimer(gl), dynScale: 0.75, applySettings() {},
        renderer: { getContext: () => gl, info: { render: { calls: 5 } }, compileAsync() {} },
      },
    };
    g.renderer.gpuTimer.enabled = true;
    const tour = runBenchmark(g, { steps: [0], settleMs: 0 });
    const first = await next.promise;
    next = Promise.withResolvers();
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
    g.update(1 / 60);
    first();
    const pending = await next.promise;
    assert.equal(g._benchRunning, true);
    if (cause === 'resume') document.dispatchEvent(new Event('resume'));
    if (cause === 'pageshow') window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    if (cause === 'tour') { g.update(1 / 60); g.update(1 / 60); }
    if (cause === 'game') pending();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(g._benchRunning, false, cause);
    const out = await tour;
    assert.match(out.error, /interrupted/i);
    assert.deepEqual(out.steps, []);
    assert.equal(cancelled, cause !== 'game');
    pending(); // Late delivery cannot resume a discarded tour.
    await Promise.resolve();
    assert.equal(reopened, 1);
    assert.ok(g.renderer.gpuTimer.enabled && !g.input.down.has('Mouse2'));
    assert.ok(window.__qaSkipRender && !g.renderer.benchRunning && g.paused && !g.started);
    assert.ok(g.update === update && g.bots[0].update === update && g.settings === settings);
    assert.equal(getEventListeners(document, 'resume').length, 0);
    assert.equal(getEventListeners(window, 'pageshow').length, 0);
  }
});

for (const [id, first] of [['caldera', 'gallery'], ['saffron', 'stalls'], ['tideway', 'ferry']]) {
  test(id + ' benchmark uses local camera positions and reports the right map', async t => {
    const { run } = benchmarkFixture(t, id);
    const out = await run([72, 15, 14, 13, 12], { framesPerView: 1 });
    assert.equal(out.env.map, id);
    assert.equal(out.steps[0].views[0].name, first);
    assert.equal(out.steps[0].views.at(-1).name, 'scope');
    assert(benchText(out).includes('Map · ' + id));
  });
}

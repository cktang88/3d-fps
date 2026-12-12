// node --test tools/perf/benchmark_draws.test.mjs
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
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
const { Renderer } = await import('../../src/render/Renderer.js');
const { runBenchmark, benchText } = await import('../../src/render/Benchmark.js');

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
    chroma: { offset: { set: noop } }, vignette: {}, grade: { uniforms: new Map([['saturation', {}]]) },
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
  const g = {
    started: true, paused: true, update, bots: [{ update }], input: { down: new Set() },
    settings: { quality: 2, loadout: { primary: 'scar' } },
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
    let frame = 0;
    globalThis.cancelAnimationFrame = clearImmediate;
    globalThis.requestAnimationFrame = callback => {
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

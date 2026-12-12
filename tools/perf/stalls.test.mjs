// node --test tools/perf/stalls.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { FrameStalls } from '../../src/render/FrameStalls.js';
import { Perf } from '../../src/render/Perf.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('live frame timings follow the preceding render and exclude interrupted intervals', async t => {
  // Drive the real entry point and Game.update with a virtual clock and a stubbed GPU.
  registerHooks({ load(url, ctx, next) {
    if (url.endsWith('/src/ui/Menu.js')) return { format: 'module', shortCircuit: true, source: `
      export class Menu { open() {} }
      export function loadSettings() { return {}; }
      export function saveSettings() {}
    ` };
    return next(url, ctx);
  } });
  const { g, equip } = await inputFixture(['m4']);
  equip();
  let now = 0, frame, updateMs = 4, renderMs = 6;
  t.mock.method(performance, 'now', () => now);
  globalThis.requestAnimationFrame = callback => { frame = callback; };
  document.getElementById = () => ({ querySelector: () => ({}), remove() {} });
  window.__qaSkipRender = false;
  const info = g.renderer.renderer.info;
  info.reset = () => {};
  info.programs = [1, 2];
  info.render.calls = 170;
  info.render.triangles = 290000;
  g.hud.resetFrameTiming = g.renderer.resetFrameTiming = () => {};
  g.adaptive = { update() { now += updateMs; } };
  g.renderer.internalSize = { w: 640, h: 360, scale: 1 };
  g.renderer.render = () => {
    now += renderMs;
    if (renderMs === 40) {
      g.viewmodel._probeBusy = true;
      info.programs.push(3);
      g.renderer.internalSize = { w: 320, h: 180, scale: 0.5 };
    }
  };
  t.mock.method(g.constructor.prototype, 'init', function () {
    Object.assign(this, g);
    this.perf = window.__perf = new Perf(this);
  });
  await import('../../src/main.js');
  const { __game: game, __perf: perf } = window;
  function tick(gap = 6) { now += gap; frame(now); }
  tick(0);
  updateMs = 12; renderMs = 40;
  tick();
  assert.deepEqual(perf.stalls, []);
  updateMs = 4; renderMs = 6;
  game.viewmodel._probeBusy = false; // The pending read resolves between callbacks.
  tick(8);
  assert.deepEqual(perf.stalls, [{
    frame: 2, atMs: 16, frameMs: 60, updateMs: 12, renderMs: 40, gapMs: 8,
    renderScale: 0.5, resized: true, probeReadPending: true, programs: 3, programDelta: 1,
    size: [320, 180], draws: 170, triangles: 290000,
    updateStagesMs: { playerAndMatch: 0, bots: 0, navigation: 0, worldPhysics: 0,
      cameraAndVisibility: 0, hands: 0, effects: 0, hudAndSettings: 12 },
  }]);
  assert.equal(perf.timing.report().worst.probeReadPending, true);
  tick(260);
  assert.equal(perf.stalls[1].frameMs, 270, 'keep wall time beyond the 100 ms simulation cap');
  assert.equal(perf.stalls[1].gapMs, 260);
  assert.equal(perf.timing.report().recent[1].probeReadPending, false);
  assert.equal(perf.stalls[1].resized, false);
  assert.equal(perf.stalls[1].programDelta, 0);
  assert.equal(perf.timing.report().frames, 3);
  assert.equal(perf.timing.report().elapsedMs, 346);
  assert.equal(perf.timing.report().atLeast250ms, 1);

  for (const [obj, key, value] of [[game, 'paused', true], [game, 'started', false],
    [game, '_benchRunning', true], [window, '__qaFixedDt', 1 / 60], [window, '__qaSkipRender', true]]) {
    const old = obj[key];
    obj[key] = value; tick(300);
    obj[key] = old; tick(300);
    assert.equal(perf.stalls.length, 2, key + ' generated a false stall');
  }
  for (const hidden of [true, false]) {
    document.hidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  tick(3000);
  assert.equal(perf.stalls.length, 2, 'hidden tab generated a false stall');
  const snapshot = perf.stalls;
  for (let i = 0; i < 20; i++) tick(40);
  assert.deepEqual(perf.stalls.map(s => s.frame), Array.from({ length: 16 }, (_, i) => game.frame - 16 + i));
  assert.equal(snapshot.length, 2);
  assert.deepEqual(perf.timing.report().worst, snapshot[1], 'retain biggest hitch beyond ring capacity');
  assert.equal(perf.timing.report().atLeast50ms, 22);
  assert.equal(perf.timing.report().peakMs, 270);

  // Force a stall inside just one stage, separate from the callback wait.
  const nav = game.nav;
  game.nav = { update() { now += 5000; } };
  tick();
  game.nav = nav;
  tick();
  const worst = perf.timing.report().worst;
  assert.equal(worst.updateStagesMs.navigation, 5000);
  assert.equal(worst.updateMs, 5004);
  assert.equal(worst.gapMs, 6);
  assert.equal(snapshot[1].updateStagesMs.navigation, 0);
  const recordedMode = perf.timing.report().mode;
  game.mode.key = 'ffa'; // Preparing a different mode may still be cancelled.
  assert.equal(perf.timing.report().mode, recordedMode);
  assert.equal(perf.timing.report().worst.updateMs, 5004);
  perf.timing.newMatch();
  assert.equal(perf.timing.report().mode, 'ffa');
  tick();
  assert.equal(perf.timing.report().worst, null);
  assert.equal(perf.timing.report().frames, 0);
  assert.deepEqual(perf.stalls, []);
});

test('the match report snapshots software fallback without exposing a device name', () => {
  const game = { renderer: {} };
  const timing = new FrameStalls(game);
  assert.equal(timing.report().softwareRendererDetected, null);
  game.renderer.gpuInfo = { name: 'private-device-id', software: true };
  timing.newMatch();
  game.renderer.gpuInfo.software = false;
  assert.equal(timing.report().softwareRendererDetected, true);
  assert(!JSON.stringify(timing.report()).includes('private-device-id'));
  timing.newMatch();
  assert.equal(timing.report().softwareRendererDetected, false);
});

test('pacing attributes the actual slowest tenth below 50 ms and expires old frames', t => {
  const g = { started: true, frame: 0,
    renderer: { renderer: { info: { render: {} } }, internalSize: {} } };
  const timing = new FrameStalls(g);
  globalThis.window = {};
  globalThis.document = {};
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const frame = (bots, draw, gap) => {
    g.frame++;
    now += bots;
    timing.stage('bots');
    timing.render();
    now += draw;
    timing.finish();
    now += gap;
    timing.begin();
  };
  timing.begin();
  frame(15, 12, 13);
  frame(5, 13, 12);
  for (let i = 0; i < 18; i++) frame(3, 2, 5);
  const { pacing, recent } = timing.report();
  assert.equal(recent.length, 0);
  assert.equal(pacing.frames, 20);
  assert.equal(pacing.slowFrames, 2);
  assert.equal(pacing.p10Fps, 33.3);
  assert.equal(pacing.p90Ms, 30);
  assert.equal(pacing.slowest10.meanMs, 35);
  assert.equal(pacing.slowest10.fps, 28.6);
  assert.equal(pacing.slowest10.updateStagesMs.bots, 10);
  assert.equal(pacing.slowest10.renderMs, 12.5);
  assert.equal(pacing.slowest10.gapMs, 12.5);
  for (let i = 0; i < 600; i++) frame(3, 2, 5);
  assert.equal(timing.pacing().frames, 600);
  assert.equal(timing.pacing().p10Fps, 100);
  assert.equal(timing.pacing().slowest10.fps, 100);
  timing.newMatch();
  assert.equal(timing.pacing(), null);
});

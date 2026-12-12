// node --test tools/perf/home_backdrop.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { inputFixture } from '../qa/input_fixture.mjs';

test('pre-match backdrop pacing respects static software pages and hardware animation', async t => {
  const { g, input, equip, lock, mouse } = await inputFixture(['m4']);
  const { Renderer } = await import('../../src/render/Renderer.js');
  const w = equip();
  lock(false);
  g.started = false;
  g.menu = { page: 'home', isOpen: true };
  g.match = { state: 'live', update() {} };
  g.mode.range = true;
  window.__qaSkipRender = false;
  const r = g.renderer;
  let now = 0, draws = 0, ambient = 0, lastDt, fail = false;
  t.mock.method(performance, 'now', () => now);
  g.ambience = { update(dt) { ambient += dt; } };
  r.renderer.info.reset = () => {};
  Object.assign(r, {
    gpuInfo: { software: false }, settings: g.settings, dynScale: 1,
    resetFrameTiming: Renderer.prototype.resetFrameTiming,
    resize() { this.internalSize = { w: 1280, h: 720 }; },
    render(dt) {
      if (fail) throw Error('render failed');
      if (dt > 0) Renderer.prototype._updateDynRes.call(this);
      draws++;
      lastDt = dt;
    },
  });
  const tick = (n = 1, dt = 1 / 60) => {
    const start = draws;
    for (let i = 0; i < n; i++) { now += dt * 1000; g.update(dt); }
    return draws - start;
  };
  for (const rate of [30, 60, 120, 240]) {
    r.resize();
    const before = ambient;
    assert.equal(tick(1, 1 / rate), 1, 'first paint');
    assert.equal(tick(rate * 2 - 1, 1 / rate), 29);
    assert(Math.abs(lastDt - 1 / 15) < 1e-6);
    assert(Math.abs(ambient - before - 2) < 1e-6);
    assert.equal(r.dynScale, 1, 'intentional spacing reduced resolution');
  }

  r.gpuInfo.software = true;
  r.resize();
  assert.equal(tick(20, 0.1), 1, 'software should hold a rendered image');
  input.mouseDX = 50;
  input.pressed.add('Space');
  assert.equal(tick(), 0);
  assert.equal(input.mouseDX, 0);
  assert.equal(input.justPressed('jump'), false);
  g.perf = { _waiters: [() => {}] };
  assert.equal(tick(), 1, 'capture');
  g.perf._waiters.length = 0;
  assert.equal(tick(1, 0), 1, 'visibility or recovery clock reset');
  assert.equal(tick(), 0);
  r.resize();
  fail = true;
  assert.throws(() => tick(), /render failed/);
  fail = false;
  assert.equal(tick(2), 1, 'retry after a failed resize');

  for (const page of ['settings', 'controls', 'gunsmith', 'credits']) {
    g.menu.page = page;
    const before = ambient;
    assert.equal(tick(5, 0.1), 0, page + ' reuses the software backdrop');
    assert(Math.abs(ambient - before - 0.5) < 1e-6);
    r.resize(); // Settings also replaces internalSize when the dimensions stay the same.
    assert.equal(tick(5), 1, page + ' redraws once after invalidation');
  }
  g.menu.page = 'end';
  assert.equal(tick(5), 5, 'post-match scene');
  r.gpuInfo.software = false;
  for (const page of ['settings', 'gunsmith']) {
    g.menu.page = page;
    assert.equal(tick(5), 5, 'hardware ' + page);
  }
  r.gpuInfo.software = true;
  g.menu.page = 'home';
  assert.equal(tick(2), 1);
  g._benchRunning = true;
  assert.equal(tick(5), 5);
  g._benchRunning = false;
  window.__qaFixedDt = 1 / 60;
  assert.equal(tick(5), 5);
  delete window.__qaFixedDt;
  window.__qaSkipRender = true;
  assert.equal(tick(5), 0);
  window.__qaSkipRender = false;
  assert.equal(tick(2), 1);
  g.menu.isOpen = false;
  assert.equal(tick(5), 5);
  g.menu.isOpen = true;
  assert.equal(tick(2), 1);
  g.started = true;
  lock(true);
  assert.equal(tick(5), 5, 'first live frames');
  assert.equal(lastDt, 1 / 60);
  tick(75);
  mouse(2, true);
  tick(60);
  const zoomed = r.camera.fov;
  assert(w.adsT === 1 && zoomed < g.fpcam.hipFov - 1);
  lock(false);
  const paused = g.time;
  assert.equal(tick(100), 1);
  assert.equal(g.time, paused);
  assert.equal(r.camera.fov, zoomed, 'opening the pause menu changed zoom');
  g.started = false;
  assert.equal(tick(), 1, 'first home frame after leaving a match');
  assert.equal(r.camera.fov, g.fpcam.hipFov, 'software held a magnified backdrop');
  assert.equal(w.adsT, 1, 'reframing the menu altered the last pose');
  assert.equal(tick(100), 0, 'an idle menu redrew after leaving a match');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { Perf } from '../../src/render/Perf.js';

test('CPU samples follow model swaps and include reveals outside the bot update', async t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  globalThis.window = { __qaSkipRender: false };
  class Model {
    update() { this.updatePose(); }
    updatePose() { now += 3; }
  }
  const first = new Model(), second = new Model();
  const bot = { model: first, spareModel: second, update() { this.model.update(); } };
  const item = { update() { now++; } }, spare = { update() { now++; } };
  const game = {
    bots: [bot], inventory: [item, spare], currentWeapon: item,
    pvs: { update() { now++; } },
    update() {
      assert(window.__qaSkipRender);
      bot.update();
      this.pvs.update();
      this.currentWeapon.update();
      if (bot.model === second) bot.model.updatePose();
      [bot.model, bot.spareModel] = [bot.spareModel, bot.model];
      this.currentWeapon = spare;
    },
  };
  globalThis.requestAnimationFrame = cb => { game.update(); cb(); };
  const original = game.update, profile = await new Perf(game).cpuProfile(2);
  assert.equal(profile['TOTAL game.update'].msPerFrame, 6.5);
  assert.equal(profile['bots: Character.update'].msPerFrame, 3);
  assert.deepEqual(profile['bots: Character.updatePose'], { msPerFrame: 4.5, callsPerFrame: 1.5, p95call: 3 });
  assert.equal(profile.pvs.callsPerFrame, 1);
  assert.equal(profile.weapon.callsPerFrame, 1);
  assert.equal(game.update, original);
  assert.equal(window.__qaSkipRender, false);
  for (const model of [first, second]) {
    assert(!Object.hasOwn(model, 'update'));
    assert(!Object.hasOwn(model, 'updatePose'));
  }
});

test('detailed draw counts release the profiled roster at frame end', async () => {
  const scene = {}, camera = {}, render = { calls: 0, triangles: 0 };
  const bot = { model: { root: {} }, spareModel: { root: {} } };
  const renderer = {
    info: { render }, shadowMap: { render() {} }, getRenderTarget() {},
    renderBufferDirect() { render.calls++; render.triangles += 5; },
    render() {
      this.renderBufferDirect(camera, scene, {}, {}, { parent: bot.spareModel.root, name: 'body' });
    },
  };
  const g = { bots: [bot], renderer: { renderer, scene, camera }, update: () => renderer.render(scene, camera) };
  const perf = new Perf(g), frame = perf.capture({ detail: true });
  g.update();
  assert.deepEqual((await frame).objects, { 'world | bots | body': { calls: 1, tris: 5 } });
  assert(!perf._botRoots);
});

test('overlapping diagnostics cannot strand a capture or leave rendering disabled', async () => {
  globalThis.window = { __qaSkipRender: false, __qaFixedDt: 0.02 };
  const pending = new Set();
  globalThis.requestAnimationFrame = fn => { pending.add(fn); return fn; };
  globalThis.cancelAnimationFrame = fn => pending.delete(fn);
  const renderer = {
    info: { render: { calls: 0, triangles: 0 } }, shadowMap: { render() {} },
    getRenderTarget() {}, render() { this.info.render.calls++; }, renderBufferDirect() {},
  };
  const g = { renderer: { renderer, camera: {}, scene: {} }, update() {
    if (!window.__qaSkipRender) renderer.render(g.renderer.scene, g.renderer.camera);
  } };
  const original = g.update, perf = g.perf = new Perf(g);
  const active = perf.cpuProfile(5);
  assert(window.__qaSkipRender);
  await assert.rejects(perf.capture(), /already active/);
  await assert.rejects(perf.cpuProfile(), /already active/);
  assert.equal(renderer.__perfWrapped, undefined);
  perf.interrupt();
  await assert.rejects(active, /interrupted/);
  assert.equal(pending.size, 0);
  assert.equal(g.update, original);
  assert.deepEqual(window, { __qaSkipRender: false, __qaFixedDt: 0.02 });

  const first = perf.capture(), second = perf.capture({ detail: true });
  await assert.rejects(perf.cpuProfile(), /already active/);
  perf.interrupt();
  await Promise.all([first, second].map(p => assert.rejects(p, /interrupted/)));
  assert.equal(perf._waiters.length, 0);
  g.recovery = { blocked: true };
  await assert.rejects(perf.capture(), /interrupted/);
  await assert.rejects(perf.cpuProfile(), /interrupted/);
  g.recovery.blocked = false;
  g._benchRunning = true;
  await assert.rejects(perf.capture(), /already active/);
  await assert.rejects(perf.cpuProfile(), /already active/);
  g._benchRunning = false;
  const next = perf.capture();
  g.update();
  assert.equal((await next).total.calls, 1);
});

test('a failed or skipped update cannot publish an empty or partial frame', async () => {
  const renderer = {
    info: { render: { calls: 0, triangles: 0 } }, shadowMap: { render() {} },
    getRenderTarget() {}, render() { this.info.render.calls++; }, renderBufferDirect() {},
  };
  const error = new Error('lost draw');
  const g = { renderer: { renderer, camera: {}, scene: {} }, update(mode) {
    if (mode === 'skip') return;
    renderer.render(g.renderer.scene, g.renderer.camera);
    if (mode === 'fail') throw error;
  } };
  const perf = new Perf(g), pending = perf.capture();
  g.update('skip');
  assert.equal(perf._waiters.length, 1);
  assert.throws(() => g.update('fail'), error);
  await assert.rejects(pending, error);
  assert.equal(perf.lastFrame, null);
  assert.equal(perf._waiters.length, 0);
  const retry = perf.capture();
  g.update();
  assert.equal((await retry).total.calls, 1);
});

test('a lost profiler callback cannot suppress drawing while the game keeps ticking', async () => {
  globalThis.window = { __qaSkipRender: false, __qaFixedDt: 0.025 };
  const pending = new Set();
  globalThis.requestAnimationFrame = fn => { pending.add(fn); return fn; };
  globalThis.cancelAnimationFrame = fn => pending.delete(fn);
  const game = { update() {} }, original = game.update;
  const perf = new Perf(game);
  const profile = perf.cpuProfile(120);
  const [late] = pending;
  game.update();
  assert(window.__qaSkipRender);
  game.update();
  assert.equal(pending.size, 0);
  await assert.rejects(profile, /interrupted/);
  late();
  assert.equal(game.update, original);
  assert.deepEqual(window, { __qaSkipRender: false, __qaFixedDt: 0.025 });
  assert.equal(perf._profiling, false);
});

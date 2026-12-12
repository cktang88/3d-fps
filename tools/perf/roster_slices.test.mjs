// node --test tools/perf/roster_slices.test.mjs
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { Group, Scene, Vector3 } from 'three';
import { Input } from '../../src/core/Input.js';
import { Match } from '../../src/game/Match.js';

globalThis.window = globalThis;
const hooks = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Game } = await import('../../src/game/Game.js');
const { runBenchmark } = await import('../../src/render/Benchmark.js');
hooks.deregister();

function fixture(t, count = 8, { create = 5, spawn = 5 } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = { now: 0, create, spawn }, frames = new Map(), agents = new Set(), shown = [];
  t.mock.method(performance, 'now', () => clock.now);
  let id = 0;
  globalThis.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
  globalThis.cancelAnimationFrame = key => frames.delete(key);
  const win = new EventTarget();
  globalThis.addEventListener = win.addEventListener.bind(win);
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  const g = new Game(new EventTarget(), { botCount: count });
  g.match = new Match(g);
  g.input = new Input(g.canvas);
  g._rigsReady = true;
  g.renderer = { scene: new Scene(), renderer: { info: { reset() {} }, getContext: () => ({ isContextLost: () => false }) } };
  g.hud = { prompt() {}, banner() {}, show: value => shown.push(value) };
  g.inventory = [{ resetForSpawn() {}, equip() {} }];
  g.viewmodel = { setWeapon() {} };
  g.fpcam = { resetForSpawn() {} };
  g.player = { isPlayer: true, spawn(pos) { clock.now += clock.spawn; this.position = pos; this.alive = true; } };
  const pads = x => Array.from({ length: 8 }, (_, i) => ({ pos: new Vector3(x, 0, 4 * i), yaw: 0 }));
  g.level = { spawns: { 0: pads(-20), 1: pads(20), ffa: pads(0) } };
  g.physics = { lineOfSight: () => false };
  // Keep real addBot, Bot.spawn and spawn selection. Charge for both rigs together.
  g.charTemplate = { instance() {
    clock.now += clock.create / 2;
    return { root: new Group(), onSpawn() {}, attachWeapon() {} };
  } };
  g.nav = {
    closest: p => p,
    addAgent() {
      clock.now += clock.spawn;
      const agent = { teleport() {} };
      agents.add(agent);
      return agent;
    },
    removeAgent: a => assert(agents.delete(a)),
    resetCrowd: () => assert.equal(agents.size, 0),
  };
  return { g, clock, frames, agents, shown };
}

test('a small paused launch within budget stays synchronous with a signal', t => {
  const { g, frames, shown } = fixture(t, 1, { create: 1, spawn: 1 });
  assert.equal(g.startMatch('tdm', new AbortController().signal), undefined);
  assert.equal(frames.size, 0);
  assert.equal(g.bots.length, 1);
  assert(g.started && g.match.state === 'live');
  assert.deepEqual(shown, [true]);
});

test('sliced 8v8 launch preserves seeded deployment, clock and held input', { timeout: 5000 }, async t => {
  const { g, frames, agents, shown } = fixture(t);
  let seed = 11245;
  t.mock.method(Math, 'random', () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const deployment = () => g.actors.map(a => [a.team, a.weapon?.id, a.position.toArray()]);
  assert.equal(g.startMatch('tdm'), undefined);
  const expected = deployment(), finalSeed = seed;
  g.started = false;
  shown.length = 0;
  seed = 11245;
  const { signal } = new AbortController();
  const pending = g.startMatch('tdm', signal);
  g.input.down.add('KeyW');
  for (let step = 1; step <= 31; step++) {
    assert(!g.started && g.paused && g.match.state === 'preparing');
    assert.deepEqual(shown, []);
    assert.equal(g.bots.length, Math.min(step, 15));
    assert.equal(agents.size, Math.min(15, Math.max(0, step - 15)));
    assert.equal(frames.size, 1);
    g.input.mouseDX = 9;
    g.input.pressed.add('KeyI');
    if (step < 31) {
      g.update(0.1);
      assert.equal(g.time + g.frame, 0);
      assert.equal(g.input.mouseDX + g.input.pressed.size, 0);
    }
    if (step === 1) {
      t.mock.timers.tick(31);
      await new Promise(setImmediate);
      assert.equal(g.bots.length, 1);
      t.mock.timers.tick(1); // No frame callback. The fallback must cancel it.
    } else {
      const [[key, resume]] = frames;
      frames.delete(key);
      resume(performance.now());
    }
    await new Promise(setImmediate);
  }
  await pending;
  assert.deepEqual(deployment(), expected);
  assert.equal(seed, finalSeed);
  assert.equal(frames.size + getEventListeners(signal, 'abort').length, 0);
  assert(g.started && g.match.state === 'live' && g.input.down.has('KeyW'));
  assert.equal(g.input.mouseDX + g.input.pressed.size, 0);
  assert.deepEqual(shown, [true]);
});

for (const stage of ['bot', 'agent']) {
  test('cancelling after the first ' + stage + ' releases the partial roster before retry', { timeout: 5000 }, async t => {
    const { g, clock, frames, agents, shown } = fixture(t, 8, { create: stage === 'bot' ? 5 : 0 });
    const controller = new AbortController();
    const pending = g.startMatch('tdm', controller.signal);
    assert.equal(g.bots.length, stage === 'bot' ? 1 : 15);
    assert.equal(agents.size, stage === 'bot' ? 0 : 1);
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(g.match.state, 'idle');
    assert(!g.started && g.paused);
    assert.equal(g.bots.length + agents.size + g.renderer.scene.children.length, 0);
    assert.deepEqual(g.actors, [g.player]);
    assert.deepEqual(shown, []);
    assert.equal(frames.size + getEventListeners(controller.signal, 'abort').length, 0);
    clock.create = clock.spawn = 0;
    assert.equal(g.startMatch('tdm', new AbortController().signal), undefined);
    t.mock.timers.tick(100);
    await new Promise(setImmediate);
    assert(g.started && g.match.state === 'live');
    assert.deepEqual([g.bots.length, agents.size, g.renderer.scene.children.length], [15, 15, 15]);
    assert.deepEqual(shown, [true]);
  });
}

for (const cause of ['hidden', 'restored context', 'expired deadline']) {
  test('a sliced launch cannot advance after ' + cause, async t => {
    const { g, clock, frames, agents, shown } = fixture(t);
    const { signal } = new AbortController();
    const pending = g.startMatch('tdm', signal, 20);
    assert.equal(g.match.state, 'preparing');
    assert.equal(await runBenchmark(g), null);
    assert.equal(g.match.state, 'preparing');
    if (cause === 'hidden') document.hidden = true;
    if (cause === 'restored context') g.renderer.renderer.info = {};
    if (cause === 'expired deadline') clock.now = 20;
    t.mock.timers.tick(32);
    await assert.rejects(pending, { name: cause === 'expired deadline' ? 'TimeoutError' : 'AbortError' });
    assert.equal(g.match.state, 'idle');
    assert.equal(g.bots.length + agents.size + g.renderer.scene.children.length, 0);
    assert.equal(frames.size + getEventListeners(signal, 'abort').length, 0);
    assert.deepEqual(shown, []);
  });
}

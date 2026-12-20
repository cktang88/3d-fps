// node --test tools/perf/match_wait.test.mjs
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { Match } from '../../src/game/Match.js';
import { Input } from '../../src/core/Input.js';

globalThis.window = {};
const hooks = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Game } = await import('../../src/game/Game.js');
const { Menu } = await import('../../src/ui/Menu.js');
const { runBenchmark } = await import('../../src/render/Benchmark.js');
hooks.deregister();

// A missed advance of the mock clock would otherwise leave a pending launch forever.
const deadline = { timeout: 5000 };
const flush = () => new Promise(setImmediate);
function fixture() {
  const win = new EventTarget(), canvas = new EventTarget();
  globalThis.addEventListener = win.addEventListener.bind(win);
  globalThis.document = Object.assign(new EventTarget(), { hidden: false, pointerLockElement: null });
  const setLock = value => {
    document.pointerLockElement = value;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  canvas.requestPointerLock = () => setLock(canvas);
  document.exitPointerLock = () => setLock(null);
  const game = new Game(canvas, {});
  game.input = new Input(canvas);
  const waiting = Promise.withResolvers(), starts = [], status = { scrollIntoView() { this.shown = true; } };
  game.gunModels = { loadRest: () => waiting.promise };
  game.charTemplate = { prepareBotModels() {} };
  game.match = { start: key => starts.push(key) };
  game.hud = { show() {} };
  const menu = Object.assign(Object.create(Menu.prototype), {
    game, paused: false, open() { assert.fail('opened a paused match with no roster'); },
    el: { inert: false, classList: { contains: () => !game.started, remove() {} },
      querySelector: key => key === '#menuSub' ? status : { focus() {} } },
  });
  game.renderer = {};
  const listeners = () => [
    getEventListeners(canvas, 'webglcontextlost').length,
    ...['pointerlockchange', 'visibilitychange'].map(key => getEventListeners(document, key).length),
    ...['pagehide', 'keydown'].map(key => getEventListeners(win, key).length),
  ];
  return { win, game, menu, waiting, starts, status, listeners };
}

test('Escape, backgrounding and a deadline release Play without launching a stale round', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const reason of ['escape', 'unlock', 'queued unlock', 'hidden', 'pagehide', 'loss', 'timeout']) {
    const { win, game, menu, waiting, starts, status, listeners } = fixture();
    const before = listeners();
    const pending = menu.play('tdm');
    await flush();
    assert.ok(menu.el.inert && document.pointerLockElement === game.canvas);
    assert.match(status.textContent, /ESC TO CANCEL/);
    assert.ok(status.shown);
    if (reason === 'escape') win.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    if (reason === 'queued unlock') { waiting.resolve(); await flush(); }
    if (reason.endsWith('unlock')) document.exitPointerLock();
    if (reason === 'hidden') {
      document.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      document.hidden = false;
    }
    if (reason === 'loss') game.canvas.dispatchEvent(new Event('webglcontextlost'));
    if (reason === 'pagehide') win.dispatchEvent(new Event('pagehide'));
    if (reason === 'timeout') t.mock.timers.tick(30000);
    await flush();
    assert.ok(!menu.el.inert && !game.started && game.paused, reason);
    assert.equal(document.pointerLockElement, null);
    assert.match(status.textContent, reason === 'timeout' ? /LOADING.*RETRY/ : /CANCELLED/);
    assert.deepEqual(listeners(), before);
    await pending;

    const retry = menu.play('ffa');
    await flush();
    waiting.resolve();
    await flush();
    t.mock.timers.tick(1);
    await retry;
    t.mock.timers.tick(60000);
    assert.deepEqual(starts, ['ffa']);
    assert.ok(game.started && !game.paused && document.pointerLockElement === game.canvas);
    assert.deepEqual(listeners(), before);
  }
});

test('one deadline covers both model preparation and an in-flight selection', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { game, waiting, starts } = fixture();
  const selection = Promise.withResolvers();
  game._loadoutRequest = { ready: selection.promise };
  let error;
  game.startMatch('tdm').catch(e => { error = e; });
  t.mock.timers.tick(29000);
  waiting.resolve();
  await flush();
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(error?.name, 'TimeoutError');
  game._loadoutRequest = null;
  selection.resolve();
  await flush();
  assert.deepEqual(starts, []);
  assert.equal(game.startMatch('control'), undefined);
  assert.deepEqual(starts, ['control']);
});

test('failed background preparation can be retried on the first Play', deadline, async t => {
  const { game, menu, waiting, starts } = fixture();
  const warnings = t.mock.method(console, 'warn', () => {});
  let tries = 0;
  game.charTemplate.prepareBotModels = () => { if (++tries === 1) throw new Error('temporary failure'); };
  game._prepareRigs(); // Game.init starts this before showing the menu.
  waiting.resolve();
  await flush();
  assert.equal(warnings.mock.callCount(), 1);
  assert.ok(!game.started && !game._rigsReady);
  await menu.play('ffa');
  assert.deepEqual(starts, ['ffa']);
});

test('hiding a benchmark while waiting for models cancels the launch and restores the menu', deadline, async () => {
  const { game, waiting, starts, listeners } = fixture();
  const before = listeners();
  document.getElementById = () => ({ querySelector: () => ({}) });
  let restored = 0;
  game.renderer = { gpuTimer: { enabled: false }, renderer: {}, applySettings() {} };
  game.settings.loadout = { primary: 'scar' };
  game.menu = { open() { restored++; } };
  const tour = runBenchmark(game, { steps: [0] });
  await flush();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = false;
  await flush();
  assert.equal(game._benchRunning, false);
  assert.equal(restored, 1);
  assert.match((await tour).error, /tab.*hidden/i);
  waiting.resolve();
  await flush();
  assert.deepEqual(starts, []);
  assert.deepEqual(listeners(), before);
});

function rosterFixture() {
  const f = fixture(), g = f.game, applied = [], posted = [], shown = [];
  const maps = [1, 2, 3].map(id => ({ id, image: { width: 1024, height: 1024 } }));
  const state = { now: 0, cost: 8, lost: false, errorAt: 0 };
  const prop = { isMesh: true, material: { map: maps[0], normalMap: maps[1], specularColorMap: maps[2] } };
  const weaponObj = { traverse(fn) { fn(prop); }, removeFromParent() {} };
  const roots = new Set(), agents = new Set();
  const bot = () => {
    const root = { traverse() {}, removeFromParent() { roots.delete(root); } };
    const agent = {};
    roots.add(root);
    agents.add(agent);
    return { agent, model: { root, weaponObj } };
  };
  g.nav = { removeAgent: a => agents.delete(a), resetCrowd() { assert.equal(agents.size, 0); } };
  g._rigsReady = true;
  g.match = Object.assign(new Match(g), {
    start(key) {
      f.starts.push(key);
      this.state = 'live';
      this._clearRoster();
      if (key !== 'range') g.bots.push(bot(), bot());
      g.actors.push(...g.bots);
    },
  });
  g.renderer = { internalSize: { w: 640, h: 360 }, renderer: {
    info: { programs: [], render: {}, memory: { textures: 8 }, reset() {} },
    getContext() { return { isContextLost: () => state.lost }; },
    initTexture(tex) {
      state.now += state.cost;
      applied.push(tex.id);
      if (state.allocate?.has(tex.id)) this.info.memory.textures++;
      if (state.errorAt === tex.id) throw Error('texture failed');
    },
  } };
  g.hud = { show(on) { shown.push(on); } };
  g.perf = { timing: { newMatch() { shown.push('reset'); }, watch: { postMessage(x) { if (typeof x === 'number') posted.push(x); } } } };
  return { ...f, applied, shown, posted, state, roots, agents, maps };
}

test('only costly roster uploads yield and input drains without advancing the new match', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { game, menu, state, applied, shown, posted, listeners } = rosterFixture();
  t.mock.method(performance, 'now', () => state.now);
  const before = listeners(), pending = menu.play('tdm');
  await flush();
  for (let n = 1; n <= 3; n++) {
    assert.deepEqual(applied, [1, 2, 3].slice(0, n));
    assert.equal(game.match.state, 'preparing');
    assert(!game.started && game.paused && menu.el.inert);
    assert.deepEqual(shown, []);
    assert.equal(posted.at(-1), -1, 'worker armed between batches');
    game.input.mouseDX = 13;
    game.input.pressed.add('KeyW');
    game.update(0.1);
    assert.equal(game.time, 0);
    assert.equal(game.frame, 0);
    assert.equal(game.input.mouseDX, 0);
    assert.equal(game.input.pressed.size, 0);
    if (n === 3) {
      game.input.mouseDX = 100;
      game.input.wheel = 1;
      game.input.pressed.add('KeyI');
      game.input.released.add('KeyI');
      game.input.down.add('KeyW');
    }
    t.mock.timers.tick(1);
    await flush();
  }
  await pending;
  assert.deepEqual(shown, [true, 'reset']);
  assert.deepEqual(game.input.consumeMouse(), { x: 0, y: 0, wheel: 0 });
  assert.equal(game.input.pressed.size + game.input.released.size, 0);
  assert(game.input.down.has('KeyW'));
  assert.equal(game.match.state, 'live');
  assert(game.started && !game.paused && !menu.el.inert);
  assert.deepEqual(listeners(), before);
  assert.equal(game.startMatch('range'), undefined);
  assert.deepEqual(applied, [1, 2, 3]);
  assert.equal(game.startMatch('tdm'), undefined, 'programmatic live restart stays synchronous');
});

test('aborted roster upload stops immediately and a new launch owns its timers', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let state;
  t.mock.method(console, 'error', () => {});
  t.mock.method(performance, 'now', () => state.now);
  for (const reason of ['escape', 'hidden', 'unlock', 'loss', 'timeout', 'first', 'exception']) {
    const f = rosterFixture();
    state = f.state;
    const { game, menu, win, applied, shown, status, listeners } = f;
    if (reason === 'first') state.errorAt = 1;
    const before = listeners(), pending = menu.play('tdm');
    await flush();
    assert.deepEqual(applied, [1]);
    if (reason === 'escape') win.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
    if (reason === 'unlock') document.exitPointerLock();
    if (reason === 'hidden') {
      document.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      document.hidden = false;
    }
    if (reason === 'loss') game.canvas.dispatchEvent(new Event('webglcontextlost'));
    if (reason === 'timeout') { state.now += 30000; t.mock.timers.tick(1); }
    if (reason === 'exception') { state.errorAt = 2; t.mock.timers.tick(1); }
    await pending;
    assert.equal(game.match.state, 'idle', reason);
    assert.equal(f.roots.size + f.agents.size + game.bots.length, 0);
    assert.deepEqual(game.actors, [game.player]);
    assert(!game.started && game.paused && !menu.el.inert);
    assert.equal(document.pointerLockElement, null);
    assert.deepEqual(shown, []);
    assert.deepEqual(listeners(), before);
    assert.match(status.textContent, reason === 'timeout' ? /STILL LOADING/ : state.errorAt ? /FAILED/ : /CANCELLED/);
    assert.deepEqual(applied, reason === 'exception' ? [1, 2] : [1]);
    state.cost = state.errorAt = 0;
    applied.length = 0;
    await menu.play('ffa');
    t.mock.timers.tick(31000);
    await flush();
    assert.deepEqual(applied, [1, 2, 3]);
    assert.deepEqual(shown, [true, 'reset']);
    assert.equal(game.match.state, 'live');
  }
});

test('software batches 8 MiB of new textures and skips small or resident maps', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { game, state, applied, maps } = rosterFixture();
  t.mock.method(performance, 'now', () => state.now);
  state.cost = 0;
  state.allocate = new Set([1, 3]);
  game.renderer.gpuInfo = { software: true };
  const pending = game.startMatch('tdm');
  assert.equal(game.match.state, 'preparing');
  assert.deepEqual(applied, [1, 2, 3], 'the second map was already resident');
  t.mock.timers.tick(1);
  await pending;
  game.started = false;
  state.allocate.clear();
  assert.equal(game.startMatch('tdm'), undefined);
  game.started = false;
  state.allocate = new Set([1, 2, 3]);
  for (const m of maps) m.image = { width: 256, height: 256 };
  assert.equal(game.startMatch('tdm'), undefined);
  assert.equal(game.match.state, 'live');
});

test('a benchmark hidden during texture preparation releases the roster before restoring Settings', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { game, state, applied, roots, agents, shown, listeners } = rosterFixture();
  t.mock.method(performance, 'now', () => state.now);
  const before = listeners();
  document.getElementById = () => ({ querySelector: () => ({}) });
  Object.assign(game.renderer, { gpuTimer: { enabled: false }, applySettings() {} });
  game.settings.loadout = { primary: 'scar' };
  let restored = 0;
  game.menu = { open() { restored++; assert.equal(roots.size + agents.size, 0); } };
  const tour = runBenchmark(game, { steps: [0] });
  assert.equal(game.match.state, 'preparing');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = false;
  assert.match((await tour).error, /tab.*hidden/i);
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(restored, 1);
  assert(!game.started && game.paused && !game._benchRunning);
  assert.deepEqual(applied, [1]);
  assert.deepEqual(shown, [false]);
  assert.deepEqual(listeners(), before);
});

test('a short final upload batch still respects the original launch deadline', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { game, state, shown } = rosterFixture();
  t.mock.method(performance, 'now', () => state.now);
  const pending = game.startMatch('tdm', undefined, 10);
  assert.equal(state.now, 8);
  state.cost = 2;
  t.mock.timers.tick(1);
  await assert.rejects(pending, { name: 'TimeoutError' });
  assert.equal(game.match.state, 'idle');
  assert.deepEqual(shown, []);
});

test('the original deadline covers assembly even with all textures resident', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { game, menu, waiting, state, applied, shown, roots, agents, status } = rosterFixture();
  t.mock.method(performance, 'now', () => state.now);
  game._rigsReady = false;
  state.cost = 0;
  const start = game.match.start.bind(game.match);
  game.match.start = key => { start(key); state.now += 140; };
  const pending = menu.play('tdm');
  await flush();
  state.now = 29990;
  t.mock.timers.tick(29990);
  waiting.resolve();
  await flush();
  t.mock.timers.tick(1);
  await pending;
  assert.match(status.textContent, /STILL LOADING/);
  assert.equal(game.match.state, 'idle');
  assert.equal(roots.size + agents.size + applied.length + shown.length, 0);
  assert(!game.started && game.paused && !menu.el.inert);
  assert.equal(document.pointerLockElement, null);
  assert.equal(game.startMatch('ffa'), undefined);
  assert.equal(game.match.state, 'live');
});

test('a partial roster or HUD failure rolls back and preserves the original error', deadline, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let clock;
  t.mock.method(performance, 'now', () => clock.now);
  for (const step of ['yielded HUD', 'cached HUD', 'assembly']) {
    const { game, state, roots, agents, shown } = rosterFixture();
    clock = state;
    const start = game.match.start.bind(game.match), show = game.hud.show;
    const failure = new Error(step);
    if (step === 'assembly') game.match.start = key => { start(key); throw failure; };
    else game.hud.show = on => { show(on); throw on ? failure : Error('cleanup failed'); };
    if (step === 'yielded HUD') {
      const rejected = assert.rejects(game.startMatch('tdm'), e => e === failure);
      state.cost = 0;
      t.mock.timers.tick(1);
      await rejected;
    } else {
      state.cost = 0;
      assert.throws(() => game.startMatch('tdm'), e => e === failure);
    }
    assert.equal(game.match.state, 'idle');
    assert(!game.started && game.paused);
    assert.equal(roots.size + agents.size + game.bots.length, 0);
    assert.deepEqual(shown, step === 'assembly' ? [] : [true, false]);
    game.match.start = start;
    game.hud.show = show;
    assert.equal(game.startMatch('ffa'), undefined);
    assert(game.started && game.match.state === 'live');
  }
});

test('practice bypasses pending bot programs and missing optional models cannot loop on Play', deadline, async () => {
  const { game, starts } = fixture();
  game._rigsReady = true;
  game.gunModels.src = {};
  game.pendingPropKeys = ['missing'];
  assert.equal(game.startMatch('range'), undefined);
  assert.deepEqual(game.pendingPropKeys, ['missing']);
  game.started = false;
  await game.startMatch('tdm');
  assert.deepEqual(game.pendingPropKeys, []);
  assert.deepEqual(starts, ['range', 'tdm']);
});

test('a launch draws the world once from the spawn eye, after roster setup and before going live', deadline, () => {
  const { game, starts } = fixture();
  const log = [], hdr = {}, previous = {};
  let bound = [previous, 0, 0];
  game._rigsReady = true;
  game.player = {};
  game.match = { start: key => { starts.push(key); log.push('start'); } };
  game.level = { beginConditions() { log.push('conditions'); } };
  game.fpcam = { update(dt, player) { assert.ok(dt === 0 && player === game.player); log.push('eye'); } };
  game.pvs = { update() { log.push('pvs'); } };
  const renderer = {
    info: {}, shadowMap: { needsUpdate: false },
    getRenderTarget: () => bound[0], getActiveCubeFace: () => bound[1], getActiveMipmapLevel: () => bound[2],
    setRenderTarget(...params) { bound = params; },
    clear() { assert.equal(bound[0], hdr); },
    render(scene, camera) {
      assert.ok(scene === game.renderer.scene && camera === game.renderer.camera && bound[0] === hdr);
      assert.equal(renderer.shadowMap.needsUpdate, true, 'a moved sun re-bakes before play');
      log.push('draw');
    },
  };
  game.renderer = { renderer, scene: {}, camera: { updateMatrixWorld() {} }, composer: { inputBuffer: hdr } };
  game.hud = { show: on => log.push(on ? 'live' : 'hidden') };
  assert.equal(game.startMatch('tdm'), undefined);
  assert.deepEqual(log, ['conditions', 'start', 'eye', 'pvs', 'draw', 'live']);
  assert.ok(bound[0] === previous && renderer.shadowMap.needsUpdate === false);
  // The range keeps the current sun and view. QA simulation frames skip GPU work.
  for (const [key, skip, expected] of [['range', false, ['start', 'live']], ['ffa', true, ['conditions', 'start', 'live']]]) {
    log.length = 0;
    game.started = false;
    window.__qaSkipRender = skip;
    try { assert.equal(game.startMatch(key), undefined); } finally { delete window.__qaSkipRender; }
    assert.deepEqual(log, expected);
  }
  assert.deepEqual(starts, ['tdm', 'range', 'ffa']);
});

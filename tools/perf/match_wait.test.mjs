// node --test tools/perf/match_wait.test.mjs
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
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

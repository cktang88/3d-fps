// node --test tools/perf/frame_recovery.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { takeRetry } from '../../src/core/GraphicsRetry.js';
import { BootCompileTimeout } from '../../src/render/BootCompile.js';
import { FrameRecovery } from '../../src/render/FrameRecovery.js';

// Use the real animation loop and Menu.play, with a virtual canvas and lock.
registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  if (url.endsWith('/src/ui/Menu.js')) return { format: 'module', shortCircuit: true, source: `
    import { Menu as RealMenu } from './Menu.js?real';
    export { loadSettings, saveSettings } from './Menu.js?real';
    export class Menu {
      constructor(game) { this.game = game; this.el = { querySelector: () => ({ focus() {} }) }; }
      open(paused) { this.paused = paused; this.isOpen = true; }
      close() { this.isOpen = false; }
      play(action) { return RealMenu.prototype.play.call(this, action); }
    }
  ` };
  return next(url, ctx);
} });

class Dialog extends EventTarget {
  setAttribute() {}
  set innerHTML(html) {
    this.html = html;
    this.retry = html.includes('class="retry"') ? {} : null;
    this.low = html.includes('class="low"') ? {} : null;
    this.reload = {}; this.detail = {};
  }
  querySelector(selector) { return selector === '#recovery-detail' ? this.detail : this[selector.slice(1)]; }
  showModal() {}
  close() {}
  remove() { this.onRemove?.(); }
}

test('recoverable frame failures and WebGL loss keep a single loop and a usable escape route', async t => {
  let panel, nextFrame, elapsed, hiddenFrames = 0, fail = false, allowLock = true;
  let now = 0, drained = 0, cleared = 0, resets = 0, reloads = 0, updates = 0;
  const canvas = new EventTarget();
  globalThis.window = { location: { reload() { reloads++; } } };
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, pointerLockElement: canvas, body: { appendChild(el) { panel = el; el.onRemove = () => panel = null; } }, createElement: () => new Dialog(),
    getElementById: id => id === 'game' ? canvas : { querySelector: () => ({}), remove() {} },
  });
  globalThis.addEventListener = () => {};
  globalThis.requestAnimationFrame = cb => { assert.ok(!nextFrame, 'duplicate frame loop'); nextFrame = cb; return cb; };
  globalThis.cancelAnimationFrame = cb => { if (nextFrame === cb) nextFrame = null; };
  const { Game } = await import('../../src/game/Game.js');
  const logs = t.mock.method(console, 'error', () => {});
  t.mock.method(Game.prototype, 'init', function () {
    this.input = {
      clear() { cleared++; }, endFrame() { drained++; },
      unlock() { document.pointerLockElement = null; this.onLockChange?.(false); },
      async lock() {
        if (!allowLock) return false;
        document.pointerLockElement = canvas;
        this.onLockChange(true);
        return true;
      },
    };
    this.perf = { interrupt: t.mock.fn(), timing: { begin() {}, finish() {}, reset() { resets++; } } };
    this.audio = { pausePendingActions: t.mock.fn() };
    this.renderer = this.hud = { resetFrameTiming() {} };
    this.match = { state: 'live' };
  });
  t.mock.method(Game.prototype, 'update', dt => {
    updates++;
    if (document.hidden) hiddenFrames++;
    if (fail) throw new Error('injected');
    elapsed = dt;
  });
  await import('../../src/main.js');
  const game = window.__game;
  game.started = true; game.paused = false; game.menu.close();
  function tick(bad = false) {
    fail = bad;
    const cb = nextFrame;
    nextFrame = null;
    cb(now += 16);
  }
  tick(true);
  assert.equal(resets, 1);
  assert.equal(game.perf.interrupt.mock.callCount(), 1, 'discard even one failed sample');
  assert.equal(drained, 1);
  tick();
  tick(true); tick(true); tick();
  assert.equal(game.paused, false);
  assert.equal(cleared, 0);
  tick(true); tick(true); tick(true);
  assert.equal(logs.mock.callCount(), 1);
  assert.ok(panel.retry && panel.reload && !panel.low);
  assert.equal(game.audio.pausePendingActions.mock.callCount(), 1);
  assert.ok(game.paused && !document.pointerLockElement);
  assert.equal(cleared, 1);
  assert.equal(panel.dispatchEvent(new Event('cancel', { cancelable: true })), false);
  const stoppedAt = updates;
  tick();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await panel.retry.onclick();
  now += 4000;
  tick();
  assert.equal(updates, stoppedAt);
  assert.equal(hiddenFrames, 0);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await panel.retry.onclick();
  assert.ok(!panel && !game.paused && !game.menu.isOpen);
  assert.equal(document.pointerLockElement, canvas);
  tick();
  assert.equal(elapsed, 0, 'time on the recovery screen must not enter the match');
  tick();
  assert.equal(elapsed, 0.016);

  tick(true); tick(true); tick(true);
  allowLock = false;
  await panel.retry.onclick();
  assert.ok(!panel && game.paused && game.menu.isOpen, 'lock denial leaves the regular menu usable');
  allowLock = true;
  await game.menu.play('resume');
  tick(true); tick(true); tick(true);
  const previous = panel;
  let cancelled = false;
  game._loadoutRequest = { cancel() { cancelled = true; } };
  const loss = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(loss);
  assert.ok(loss.defaultPrevented && game.paused);
  assert.ok(cancelled && !game._loadoutRequest);
  assert.ok(panel !== previous && !panel.retry && panel.reload);
  await previous.retry.onclick();
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  const lostAt = updates;
  tick();
  assert.equal(updates, lostAt);
  assert.equal(reloads, 0);
  panel.reload.onclick();
  assert.equal(reloads, 1);
});

test('boot stops before opening the menu on shader timeout or early context loss', async t => {
  globalThis.window = {};
  const { Game } = await import('../../src/game/Game.js');
  const logs = t.mock.method(console, 'error', () => {});
  let ready, lost;
  t.mock.method(Game.prototype, 'init', function () {
    this.input = { clear() {} };
    this.renderer = { resetFrameTiming() {}, renderer: { getContext: () => ({ isContextLost: () => lost }) } };
    return ready.promise;
  });
  const frame = globalThis.requestAnimationFrame = t.mock.fn();
  for (const reason of ['timeout', 'cancelled', 'lost']) {
    const canvas = new EventTarget(), remove = t.mock.fn();
    let panel;
    globalThis.window = new EventTarget();
    globalThis.addEventListener = window.addEventListener.bind(window);
    globalThis.document = Object.assign(new EventTarget(), {
      body: { appendChild(el) { panel = el; } }, createElement: () => new Dialog(),
      getElementById: id => id === 'game' ? canvas : { querySelector: () => ({}), remove },
    });
    ready = Promise.withResolvers();
    lost = false;
    await import('../../src/main.js?startupFailure=' + reason);
    const game = window.__game;
    // Check both early returns independently, before the browser dispatches
    // its loss event. The compile can cancel or the context can go stale later.
    lost = reason === 'lost';
    if (reason === 'timeout') ready.reject(new BootCompileTimeout());
    else ready.resolve(reason !== 'cancelled');
    await new Promise(setImmediate);
    if (reason === 'timeout') {
      assert.match(panel.html, /Graphics startup timed out/);
    } else {
      assert.equal(panel, undefined);
      canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
      assert.match(panel.html, /Graphics connection lost/);
    }
    assert.ok(game.recovery.blocked && panel.low && panel.reload && !panel.retry);
    assert.equal(game.menu, undefined, reason);
    assert.equal(remove.mock.callCount(), 0, reason);
    assert.equal(frame.mock.callCount(), 0, reason);
  }
  assert.equal(logs.mock.callCount(), 1);
  assert.ok(logs.mock.calls[0].arguments[0] instanceof BootCompileTimeout);
});

test('Low retry survives startup loss and beforeunload once, even without web storage', async t => {
  const { Game } = await import('../../src/game/Game.js');
  const { Renderer } = await import('../../src/render/Renderer.js');
  const { DEFAULT_SETTINGS, Menu, saveSettings } = await import('../../src/ui/Menu.js?real');
  const prior = { page: 'depot', scroll: 120 };
  const history = { state: prior, replaceState(s) { this.state = structuredClone(s); } };
  const profile = { ...DEFAULT_SETTINGS, sensitivity: 8, toggleAds: true, quality: 3,
    qualityAuto: false, upscaling: 'off', upscalingAuto: false, adaptiveLevel: 2 };
  let saved = JSON.stringify(profile), boots = 0, reloads = 0, panel, startupLoss;
  const lose = canvas => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  t.mock.method(Game.prototype, 'init', function () {
    if (startupLoss) lose(this.canvas);
    else this.input = { clear() {} };
  });
  globalThis.localStorage = { getItem: () => saved, setItem(key, value) { saved = value; } };
  async function boot(fail = false) {
    startupLoss = fail;
    panel = null;
    const canvas = new EventTarget();
    globalThis.window = Object.assign(new EventTarget(), {
      history, location: { reload() { reloads++; window.dispatchEvent(new Event('beforeunload')); } },
    });
    globalThis.addEventListener = window.addEventListener.bind(window);
    globalThis.requestAnimationFrame = () => {};
    globalThis.document = Object.assign(new EventTarget(), {
      body: { appendChild(el) { panel = el; } }, createElement: () => new Dialog(),
      getElementById: id => id === 'game' ? canvas : { querySelector: () => ({}), remove() {} },
    });
    await import('../../src/main.js?boot=' + ++boots);
    return window.__game;
  }
  const initial = await boot(true);
  assert.equal(initial.menu, undefined);
  assert.ok(panel.low && !panel.retry);
  assert.equal(reloads, 0);
  panel.low.onclick();
  assert.equal(reloads, 1);
  const retry = await boot(), s = retry.settings;
  assert.deepEqual(history.state, prior);
  const view = { settings: s, renderer: { getContext: () => ({ getExtension() {}, getParameter: () => 'Discrete' }) } };
  Renderer.prototype.autoQuality.call(view);
  assert.deepEqual([s.quality, s.qualityAuto, s.upscaling, s.adaptiveLevel], [0, false, 'performance', 0]);
  assert.equal(s.sensitivity, 8);
  assert.equal(s.toggleAds, true);
  assert.match(Menu.prototype.settingsHtml.call({ s, game: retry, resInfo: () => '' }), /Temporary graphics/);
  s.sensitivity = 6;
  saveSettings(s);
  assert.deepEqual(JSON.parse(saved), { ...profile, sensitivity: 6 });
  s.career.xp = 345;
  lose(retry.canvas);
  panel.reload.onclick();
  assert.deepEqual((await boot()).settings, { ...profile, sensitivity: 6, career: { ...profile.career, xp: 345 } });

  // No storage access. A benchmark can temporarily substitute its own profile.
  for (const key of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, key, { configurable: true, get() { throw Error('denied'); } });
  }
  const game = await boot();
  game.settings.sensitivity = 9;
  game.settings = { ...game.settings, sensitivity: 2 };
  lose(game.canvas);
  panel.low.onclick();
  const once = await boot(true);
  assert.deepEqual([once.settings.sensitivity, once.settings.quality], [9, 0]);
  assert.deepEqual(history.state, prior);
  panel.reload.onclick();
  assert.deepEqual((await boot()).settings, DEFAULT_SETTINGS);

  history.replaceState = () => { throw Error('blocked'); };
  lose(window.__game.canvas);
  const previous = reloads;
  panel.low.onclick();
  assert.ok(panel.low.disabled);
  assert.equal(reloads, previous);
  assert.match(panel.detail.textContent, /unavailable/);
  panel.reload.onclick();
  assert.equal(reloads, previous + 1);
});

test('startup shader timeout offers both reloads and defers to real context loss', t => {
  const canvas = new EventTarget(), reset = t.mock.fn(), reload = t.mock.fn();
  const prior = { menu: 'settings' };
  const history = { state: prior, replaceState(state) { this.state = state; } };
  globalThis.window = { history, location: { reload } };
  let panel;
  globalThis.document = {
    body: { appendChild(el) { assert.ok(!panel); panel = el; el.onRemove = () => panel = null; } },
    createElement: () => new Dialog(),
  };
  // No input, HUD, renderer or menu has to exist for this startup failure.
  const game = { canvas, settings: { quality: 2, sensitivity: 7 } };
  const recovery = new FrameRecovery(game, reset);
  recovery.shaderTimeout();
  assert.ok(recovery.blocked && game.paused && panel.low && panel.reload && !panel.retry);
  assert.match(panel.html, /Graphics startup timed out/);
  assert.match(panel.html, /shaders.*Low for one session/);
  assert.doesNotMatch(panel.html, /WebGL context|frames failed|ends this match/);
  assert.equal(reload.mock.callCount(), 0);
  panel.reload.onclick();
  assert.equal(reload.mock.callCount(), 1);
  assert.equal(history.state, prior);
  panel.low.onclick();
  assert.equal(reload.mock.callCount(), 2);
  assert.deepEqual(JSON.parse(takeRetry()), game.settings);
  assert.equal(history.state, prior);

  const timeout = panel;
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  assert.notEqual(panel, timeout);
  assert.match(panel.html, /Graphics connection lost/);
  const lost = panel;
  recovery.shaderTimeout();
  assert.equal(panel, lost);
  assert.equal(reset.mock.callCount(), 2);
  timeout.low.onclick();
  timeout.reload.onclick();
  assert.equal(reload.mock.callCount(), 2, 'superseded timeout cannot trigger a reload');
  assert.equal(history.state, prior);
});

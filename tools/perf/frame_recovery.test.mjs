// node --test tools/perf/frame_recovery.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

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

test('recoverable frame failures and WebGL loss keep a single loop and a usable escape route', async t => {
  let panel, nextFrame, elapsed, hiddenFrames = 0, fail = false, allowLock = true;
  let now = 0, drained = 0, cleared = 0, resets = 0, reloads = 0, updates = 0;
  const canvas = new EventTarget();
  class Dialog extends EventTarget {
    setAttribute() {}
    set innerHTML(html) { this.retry = html.includes('class="retry"') ? {} : null; this.reload = {}; }
    querySelector(selector) { return selector === '.retry' ? this.retry : this.reload; }
    showModal() { panel = this; }
    close() {}
    remove() { panel = null; }
  }
  globalThis.window = { location: { reload() { reloads++; } } };
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, pointerLockElement: canvas, body: { appendChild() {} }, createElement: () => new Dialog(),
    getElementById: id => id === 'game' ? canvas : { querySelector: () => ({}), remove() {} },
  });
  globalThis.addEventListener = () => {};
  globalThis.requestAnimationFrame = cb => { assert.ok(!nextFrame, 'duplicate frame loop'); nextFrame = cb; };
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
    this.perf = { timing: { begin() {}, finish() {}, reset() { resets++; } } };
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
  assert.equal(drained, 1);
  tick();
  tick(true); tick(true); tick();
  assert.equal(game.paused, false);
  assert.equal(cleared, 0);
  tick(true); tick(true); tick(true);
  assert.equal(logs.mock.callCount(), 1);
  assert.ok(panel.retry && panel.reload);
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

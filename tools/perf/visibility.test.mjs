// node --test tools/perf/visibility.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Load the browser entry point without creating DOM menus, WebGL or physics.
registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  if (url.endsWith('/src/ui/Menu.js')) return { format: 'module', shortCircuit: true, source: `
    export class Menu { open() {} }
    export function loadSettings() { return { dynamicRes: true, fpsCounter: true }; }
    export function saveSettings() {}
  ` };
  return next(url, ctx);
} });
globalThis.window = {};
const { Game } = await import('../../src/game/Game.js');
const { Renderer } = await import('../../src/render/Renderer.js');
const { AdaptiveQuality } = await import('../../src/render/Adaptive.js');
const { HUD } = await import('../../src/ui/HUD.js');

test('tab suspension does not advance gameplay or penalize frame pacing', async t => {
  let now = 100, frame, dt, resizes = 0, holds = 0;
  const fps = { style: {} };
  globalThis.performance = { now: () => now };
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false, getElementById: () => ({ querySelector: () => ({}), remove() {} }),
  });
  globalThis.addEventListener = () => {};
  globalThis.requestAnimationFrame = cb => { frame = cb; };
  t.mock.method(Game.prototype, 'init', function () {
    this.input = {};
    this.audio = { pausePendingActions: () => holds++ };
    this.renderer = Object.assign(Object.create(Renderer.prototype), {
      settings: this.settings, dynScale: 1, resize: () => resizes++,
    });
    this.hud = Object.assign(Object.create(HUD.prototype), { game: this, el: { fps } });
    this.hud.resetFrameTiming();
    this.adaptive = new AdaptiveQuality(this);
  });
  t.mock.method(Game.prototype, 'update', function (elapsed) {
    dt = elapsed;
    this.renderer._updateDynRes();
    this.adaptive.update(true);
    this.hud._updateFps(now);
  });
  await import('../../src/main.js');
  const { renderer, adaptive } = window.__game;
  const tick = (n, hz = 60) => { for (let i = 0; i < n; i++) frame(now += 1000 / hz); };
  function suspend(ms) {
    const previous = holds;
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(holds, previous + 1, 'audio must pause even without a frame');
    now += ms; // the browser delivers no frames while the tab is hidden
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    tick(1);
    assert.equal(holds, previous + 1);
  }

  for (const gap of [400, 3000]) {
    tick(36);
    const liveMs = adaptive.liveMs;
    suspend(gap);
    assert.equal(dt, 0);
    assert.equal(adaptive.liveMs, liveMs);
    assert.equal(renderer.dynScale, 1);
    assert.equal(resizes, 0);
    assert.match(fps.textContent, /^60 FPS /);
  }
  tick(36);
  assert.ok(Math.abs(dt - 1 / 60) < 1e-9);
  assert.match(fps.textContent, /^60 FPS /);
  tick(30, 30);
  assert.ok(renderer.dynScale < 1, 'genuine sustained slow frames still reduce resolution');
  const previous = renderer.dynScale;
  suspend(3000);
  assert.equal(renderer.dynScale, previous, 'resume preserves a reduced resolution too');
  window.__qaFixedDt = 0.05;
  suspend(2000);
  assert.equal(dt, 0.05, 'fixed QA steps retain precedence');
  assert.equal(renderer.dynScale, 1, 'QA still bypasses dynamic resolution');
});

// node tools/qa/hidden_resume_motion.mjs
// Exercise the actual browser frame callback and Menu.play against the flat Rapier fixture.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { inputFixture } from './input_fixture.mjs';

const { g, p, input, equip, key, move, lock } = await inputFixture(['m4']);
const { Menu } = await import('../../src/ui/Menu.js');
g.match.state = 'live';
g.init = g.hud.resetFrameTiming = g.renderer.resetFrameTiming = () => {};
g.menu = {
  game: g, el: { querySelector: () => ({ focus() {} }) },
  open() { this.isOpen = true; }, close() { this.isOpen = false; },
  play: Menu.prototype.play,
};
g.canvas.fixture = g;
document.getElementById = id => id === 'game' ? g.canvas : { querySelector: () => ({}), remove() {} };
document.exitPointerLock = () => lock(false);
// main.js compares input-time performance.now() with the last RAF timestamp
// to recover a stalled tab. Both clocks share an origin in the browser.
// A slow GLB load before virtual frame zero must not look like a lost frame.
let frame, now = performance.now();
performance.now = () => now;
globalThis.requestAnimationFrame = callback => { frame = callback; };

// Reuse the initialized game and omit DOM construction only for the entry point.
const entry = new URL('../../src/main.js', import.meta.url);
const bootstrap = 'data:text/javascript,' + encodeURIComponent(`
  export class Game { constructor(canvas) { return canvas.fixture; } }
  export class Menu { constructor(game) { return game.menu; } }
  export function loadSettings() {}
  export function saveSettings() {}
`);
const hooks = registerHooks({ resolve(name, context, next) {
  if (context.parentURL === entry.href && (name === './game/Game.js' || name === './ui/Menu.js')) {
    return { url: bootstrap, shortCircuit: true };
  }
  return next(name, context);
} });
try { await import(entry.href); } finally { hooks.deregister(); }
assert.equal(window.__game, g);
g.menu.close();

function tick(n = 1) {
  for (let i = 0; i < n; i++) {
    frame(now += 1000 / 60);
    assert.equal(g.recovery.failures, 0);
  }
}
function hide(hidden) {
  document.hidden = hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}
const state = () => [g.time, p.time, p.position.x, p.position.z, p.yaw, p.pitch];

let reference;
for (const mode of ['key up', 'lock retained', 'lock lost']) {
  equip(); tick(60);
  key('KeyW', true); key('ShiftLeft', true); tick(30);
  assert(p.sprinting && p.velocity.z < -4, mode);
  const start = p.position.clone(), frozen = state();
  if (mode === 'key up') {
    key('KeyW', false); key('ShiftLeft', false);
  } else {
    move(40);
    const frameBefore = g.frame;
    hide(true);
    assert.equal(input.down.size, 0);
    if (mode === 'lock lost') lock(false);
    key('KeyD', true); move(80);
    tick(); // A callback already queued when the tab was hidden.
    assert.equal(g.frame, frameBefore, 'simulation ran while hidden');
    now += 3000;
    hide(false);
    tick(); // First visible callback has zero elapsed time.
    assert.deepEqual(state(), frozen, mode);
    // The zero-time contact query can still settle the capsule slightly.
    assert(Math.abs(p.position.y - start.y) < 0.0001, 'vertical drift on resume');
    if (mode === 'lock lost') {
      assert.equal(p.position.y, start.y, 'contact sweep while paused');
      g.canvas.requestPointerLock = () => { throw new Error('denied'); };
      await g.menu.play('resume');
      assert(g.paused && g.menu.isOpen && !input.locked);
      tick(12);
      assert.deepEqual(state(), frozen, 'movement after denied lock');
      assert.equal(p.position.y, start.y, 'vertical motion after denied lock');
      g.canvas.requestPointerLock = () => lock(true);
      await g.menu.play('resume');
    }
    assert(!g.paused && !g.menu.isOpen && input.locked, mode);
  }

  tick();
  assert(!p.sprinting && !p.tacSprint && p.moveIntent.lengthSq() === 0, mode);
  tick(30);
  const travel = p.position.clone().sub(start);
  reference ??= travel;
  assert(travel.distanceTo(reference) < 0.002, mode + ' changed stopping distance');
  assert.equal(p.yaw, frozen.at(-2), mode + ' replayed mouse motion');
  const stopped = p.position.z;
  key('KeyW', true); tick();
  assert(p.position.z < stopped && !p.sprinting, mode + ' lost the next movement');
}
console.log('Hidden-tab sprint release matched ordinary braking with retained and reacquired pointer lock.');

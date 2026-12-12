// Real range resets on a controlled Web Audio clock.
import assert from 'node:assert/strict';
import { Audio } from '../../src/core/Audio.js';
import { Match } from '../../src/game/Match.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, tap } = await inputFixture(['m4']);
const { Renderer } = await import('../../src/render/Renderer.js');
const noop = () => {}, rings = [];
const ctx = {
  state: 'running', currentTime: 0,
  createOscillator() {
    const o = { frequency: {}, connect(n) { this.gain = n.gain; return n; },
      start: noop, stop(at) { this.end = at; } };
    rings.push(o);
    return o;
  },
  createGain: () => ({ connect: noop, gain: {
    setValueAtTime: noop, exponentialRampToValueAtTime: noop,
    cancelAndHoldAtTime(at) { this.held = at; },
    linearRampToValueAtTime(value, at) { this.fade = [value, at]; },
  } }),
};
const audio = g.audio = Object.assign(new Audio(), {
  ctx, updateListener: noop, ui: noop, explosion: noop,
  muffleLP: { frequency: { setTargetAtTime(value) { this.target = value; } } },
});
g.renderer.setDamage = Renderer.prototype.setDamage;
g.renderer.damagePulse = 0;
g.level = { spawns: {} };
g.match = new Match(g);
Object.assign(g.hud, { show: noop, prompt: noop, banner: noop, flash: noop });
g.effects.explosion = noop;
const frame = () => { g.update(1 / 60); ctx.currentTime += 1 / 60; };
g.startMatch('range');
for (let i = 0; i < 180; i++) frame();
audio.concussion(0.6);
g.explode(p.position.clone().setY(0.2), p);
frame();
assert.equal(rings.length, 2);
assert.ok(!p.alive && g.renderer.damagePulse > 0 && audio.muffleLP.frequency.target < 1000);

const now = ctx.currentTime;
tap('KeyF'); frame();
assert.ok(p.alive && p.health === p.maxHealth);
assert.equal(g.renderer.damagePulse, 0);
assert.equal(audio.muffleLP.frequency.target, 20000);
for (const source of rings) {
  assert.equal(source.gain.held, now);
  assert.deepEqual(source.gain.fade, [0, source.end]);
  assert.ok(source.end > now && source.end < ctx.currentTime);
}
tap('KeyF'); frame();
assert.equal(rings[0].gain.held, now, 'second reset extended completed feedback');
assert.equal(audio.muffleLP.frequency.target, 20000);

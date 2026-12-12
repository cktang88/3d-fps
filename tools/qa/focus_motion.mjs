// node tools/qa/focus_motion.mjs
// Replay short clicks and focus changes through the input listeners and game loop.
import assert from 'node:assert/strict';
import { inputFixture } from './input_fixture.mjs';

const { g, p, equip, key, tap, mouse, lock, blur } = await inputFixture(['awm', 'p226']);
g.audio.play = () => {};

for (const hz of [30, 60, 120, 240]) {
  const tick = (frames = 1) => { for (let i = 0; i < frames; i++) g.update(1 / hz); };
  const w = equip();
  tick(hz * 2);
  mouse(2, true); tick(hz / 2);
  const zoom = w.zoom();
  mouse(1, true); mouse(1, false); tick();
  assert.notEqual(w.zoom(), zoom, `${hz} Hz lost a complete middle click between frames`);
  mouse(1, true); tick(hz / 2); mouse(1, false); mouse(2, false);
  assert.equal(w.zoom(), zoom, `${hz} Hz repeated a held middle click`);

  let prompt = '', throws = 0;
  g.hud.prompt = (html) => { prompt = html; };
  g.throwGrenade = () => { throws++; };
  g.grenades = 2;
  for (const loss of ['pause', 'quick relock', 'blur']) {
    key('KeyG', true); tick(hz / 2);
    assert(prompt && g.cook > 0);
    if (loss === 'blur') blur();
    else {
      lock(false);
      if (loss === 'pause') tick(hz / 2);
      lock(true);
    }
    tick(); key('KeyG', false); tick();
    assert.deepEqual([throws, g.grenades, g.cook, prompt], [0, 2, null, ''], `${hz} Hz threw on ${loss}`);
  }
  tap('KeyG'); tick();
  key('KeyG', true); tick(hz / 2); key('KeyG', false); tick();
  assert.deepEqual([throws, g.grenades], [2, 0], `${hz} Hz missed a deliberate release`);

  let hits = 0;
  g._meleeHit = () => { hits++; };
  tap('KeyV'); tick();
  lock(false); tick(hz / 2);
  assert.equal(hits, 0, `${hz} Hz hit while paused`);
  lock(true); tick(Math.ceil(0.16 * hz) - 2);
  assert.equal(hits, 0, `${hz} Hz counted paused time toward the hit`);
  tick();
  assert.equal(hits, 1, `${hz} Hz missed contact at 160 ms of live play`);
  tick(hz);
  tap('KeyV'); tick(); tap('Digit2'); tick(hz);
  assert.equal(g.slot, 1);
  tap('KeyV'); tick(); p.alive = false; g.respawnTimer = 1; tick(hz / 2);
  assert.equal(hits, 1, `${hz} Hz repeated a hit or let it survive a switch or death`);
  console.log(`${hz} Hz passed middle clicks, focus loss and paused or interrupted melee.`);
}

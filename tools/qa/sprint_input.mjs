// node tools/qa/sprint_input.mjs
// Replay sub-frame clicks through Input, Game.update, Rapier movement and the viewmodel.
import assert from 'node:assert/strict';
import { inputFixture } from './input_fixture.mjs';

const { g, input, p, events, equip, key, tap, mouse, blur, lock } = await inputFixture(['m4', 'p226']);

for (const hz of [30, 60, 120, 144, 240]) {
  const tick = (count = 1) => { for (let i = 0; i < count; i++) g.update(1 / hz); };
  // One delayed frame can contain several events. The press interval decides
  // whether this is a double tap, independent of the simulated frame duration.
  for (const ms of [120, 299, 300, 900]) {
    equip(); tick(hz);
    key('KeyW', true);
    key('ShiftLeft', true, 1000); key('ShiftLeft', false, 1080);
    if (ms >= 300) tick();
    key('ShiftRight', true, 1000 + ms); tick();
    assert(p.sprinting && p.tacSprint === (ms < 300), `${hz} Hz mishandled taps ${ms} ms apart`);
  }
  for (const loss of ['blur', 'pause']) {
    equip(); tick(hz);
    key('KeyW', true); tap('ShiftLeft'); tick();
    if (loss === 'blur') blur();
    else { lock(false); tick(5 * hz); lock(true); }
    key('KeyW', true); key('ShiftLeft', true); tick();
    assert(p.sprinting && !p.tacSprint, `${hz} Hz carried a sprint tap across ${loss}`);
  }

  function sprint(slot = 0) {
    const w = equip(slot);
    tick(hz * 2);
    key('KeyW', true); key('ShiftLeft', true);
    tick(hz / 2);
    assert(p.sprinting && w.sprintLock > 0, `${hz} Hz failed to enter sprint`);
    events.actions = 0;
    return w;
  }
  for (const mode of ['held', 'tap', 'aim + tap', 'secondary tap']) {
    const label = `${hz} Hz ${mode}`, w = sprint(mode === 'secondary tap' ? 1 : 0);
    const expected = Math.ceil(w.sprintLock * hz - 1e-8);
    if (mode === 'aim + tap') mouse(2, true);
    mouse(0, true);
    if (mode !== 'held') mouse(0, false); // entire click between updates
    let frames = 0;
    do {
      tick();
      assert(++frames <= expected + 1, label + ' never cleared the sprint transition');
      assert(!p.sprinting, label + ' action left sprint active');
      if (w.sprintLock > 0) assert.equal(events.actions, 0, label + ' skipped the transition');
    } while (w.sprintLock > 0);
    assert(frames >= expected, label + ' shortened the transition');
    assert.equal(events.actions, 1, label + ' missed the first eligible frame');
    tick(hz / 2);
    if (mode === 'held') assert(events.actions > 1, label + ' did not continue');
    else assert.equal(events.actions, 1, label + ' replayed a tap');
    if (mode === 'aim + tap') assert.equal(w.adsT, 1, label + ' interrupted held aim');
  }
  sprint();
  mouse(0, true); mouse(0, false); tick();
  blur();
  tick(hz);
  assert.equal(events.actions, 0, `${hz} Hz replayed a click after losing focus`);
  sprint();
  mouse(0, true); mouse(0, false); tick();
  tap('Digit2'); tick(hz);
  assert.equal(g.slot, 1);
  assert.equal(events.actions, 0, `${hz} Hz carried a click across a slot change`);
  sprint();
  mouse(2, true);
  tap('Digit2'); tick(); tap('Digit1'); tick(hz * 2);
  assert.equal(g.slot, 0, `${hz} Hz lost the last slot request during holster`);
  assert.equal(g.currentWeapon.adsT, 1, `${hz} Hz lost held aim during holster`);

  // These press/release pairs all arrive between the same two updates.
  for (const sequence of ['21', '12', '212', '121']) {
    const w = equip();
    tick(hz);
    w.ammo = 5;
    tap('KeyR'); tick();
    assert.equal(w.state, 'reload');
    for (const digit of sequence) tap('Digit' + digit);
    tick();
    const slot = Number(sequence.at(-1)) - 1;
    const label = `${hz} Hz slot sequence ${sequence}`;
    assert.equal(g.viewmodel.holstering, slot !== 0, label + ' started the wrong transition');
    if (slot === 0) assert.equal(w.state, 'reload', label + ' cancelled the current animation');
    tick(hz);
    assert.equal(g.slot, slot, label + ' lost the final tap');
  }
  sprint();
  tap('Digit2'); tap('Digit1'); mouse(0, true); mouse(0, false); tick(hz);
  assert.equal(events.actions, 1, `${hz} Hz redundant slot taps dropped the buffered click`);
  tap('Digit1'); tap('Digit2'); blur(); tick(hz);
  assert.equal(g.slot, 0, `${hz} Hz replayed slot taps after focus loss`);

  const { fire, aim } = input.bindings;
  input.bindings.fire = ['KeyH']; input.bindings.aim = ['KeyJ'];
  sprint();
  key('KeyJ', true); tap('KeyH'); tick(hz);
  assert.equal(events.actions, 1, `${hz} Hz missed the rebound action`);
  assert.equal(g.currentWeapon.adsT, 1, `${hz} Hz missed the rebound aim`);
  Object.assign(input.bindings, { fire, aim });
  sprint();
  key('Tab', true); mouse(2, true); tap('Digit2'); tick();
  assert(events.scoreboard && g.viewmodel.holstering);
  const pausedAt = g.viewmodel.holsterK;
  lock(false); tick(hz / 2);
  assert(!events.scoreboard && !input.is('aim'), `${hz} Hz held input survived pointer loss`);
  assert.equal(g.viewmodel.holsterK, pausedAt, `${hz} Hz holster advanced during pause`);
  lock(true); tick(hz);
  assert.equal(g.slot, 1);
  assert.equal(g.currentWeapon.adsT, 0, `${hz} Hz resumed with stale held aim`);
  tap('Tab'); tick();
  assert(!events.scoreboard, `${hz} Hz quick Tab tap left the scoreboard open`);
  console.log(`${hz} Hz passed sprint, held input, taps, aim, focus loss, slot priority, rebinding and paused HUD.`);
}

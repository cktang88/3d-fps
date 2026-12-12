// node tools/qa/throw_motion.mjs
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, key, tap, lock, blur } = await inputFixture(['m4', 'p226', 'vss']);
const vm = g.viewmodel;
g.match = { state: 'live', update() {} };
g.hud.prompt = g.audio.play = g.audio.click = g.audio.impact = () => {};

for (const hz of [30, 60, 120, 240]) {
  const tick = (frames = 1) => { for (let i = 0; i < frames; i++) g.update(1 / hz); };
  for (const slot of [0, 1]) {
    const w = equip(slot);
    tick(hz);
    for (const action of ['tap', 'one frame', 'held', 'pause', 'relock', 'blur']) {
      const label = w.id + ' ' + hz + ' Hz ' + action;
      g.grenades = 2;
      tap('KeyI'); tick(hz);
      assert.equal(w.state, 'inspect', label);
      const cancel = ['pause', 'relock', 'blur'].includes(action);
      if (action === 'tap') tap('KeyG');
      else {
        key('KeyG', true);
        tick(action === 'one frame' ? 1 : hz / 2);
        assert.equal(g.grenadeObjs.length, 0, label);
        if (action !== 'one frame') assert.ok(vm.nade?.visible, label);
        if (action === 'blur') blur();
        else if (cancel) {
          lock(false);
          if (action === 'pause') tick(hz / 2);
          lock(true);
        }
        key('KeyG', false);
      }
      tick();
      assert.equal(w.state, 'idle', label);
      assert.equal(g.cook, null, label);
      assert.equal(g.grenades, cancel ? 2 : 1, label);
      assert.equal(g.grenadeObjs.length, cancel ? 0 : 1, label);
      assert.equal(vm.throwPhase, cancel ? 'recover' : 'release', label);
      let peak = 0;
      for (let frame = 0; frame < hz; frame++) {
        assert.ok(!vm.nade?.visible, label + ' kept the in-hand prop');
        if (cancel) assert.notEqual(vm.throwPhase, 'release', label + ' showed a false throw');
        peak = Math.max(peak, vm.throwK);
        tick();
      }
      if (!cancel) assert.ok(peak > 0.9, label + ' skipped the follow-through');
      assert.equal(vm.throwK, 0, label);
      assert.equal(vm.throwPhase, null, label);
      assert.equal(g.grenadeObjs.length, cancel ? 0 : 1, label);
      for (const obj of g.grenadeObjs) obj.mesh.removeFromParent();
      g.grenadeObjs.length = 0;
    }
    // Re-trigger during the first follow-through, when the hand is far from the starting key.
    g.grenades = 2;
    tap('KeyG'); tick(Math.round(0.2 * hz));
    const hand = vm.rig.fp.ik.L.hand;
    const before = new Vector3().setFromMatrixPosition(hand.matrixWorld);
    tap('KeyG'); tick();
    const step = before.distanceTo(new Vector3().setFromMatrixPosition(hand.matrixWorld));
    assert.ok(step * hz < 16, w.id + ' hand snapped on a second tap at ' + hz + ' Hz');
    assert.equal(g.grenadeObjs.length, 2);
    assert.equal(g.grenades, 0);
    tick(hz);
    for (const obj of g.grenadeObjs) obj.mesh.removeFromParent();
    g.grenadeObjs.length = 0;
  }
  // At the widest setting, the arm is visible all the way to the elbow.
  // Re-trigger during the wrist turn, then let the second release finish.
  g.settings.viewmodelFov = 70;
  equip(2); tick(hz);
  g.grenades = 2;
  key('KeyG', true); tick(hz / 2); key('KeyG', false);
  const arm = vm.rig.fp.ik.L, restLength = arm.rest.find(r => r.b === arm.fo).p.length();
  const start = arm.hand.getWorldQuaternion(new Quaternion()), prev = start.clone();
  for (let frame = 0; frame < hz / 2; frame++) {
    if (frame === Math.round(hz * 0.09)) tap('KeyG');
    tick();
    const turn = arm.hand.getWorldQuaternion(new Quaternion());
    assert.ok(Math.abs(arm.fo.position.length() / restLength - 1) < 0.1, 'release stretched the upper arm at ' + hz + ' Hz');
    assert.ok(turn.angleTo(prev) * hz < 20, 'wrist snapped on a second tap at ' + hz + ' Hz');
    if (frame === Math.round(hz * 0.09)) assert.ok(turn.angleTo(start) > 0.4, 'wrist stayed locked on release');
    prev.copy(turn);
  }
  assert.equal(g.grenadeObjs.length, 2);
  for (const obj of g.grenadeObjs) obj.mesh.removeFromParent();
  g.grenadeObjs.length = 0;
  g.settings.viewmodelFov = 52;
  console.log(hz + ' Hz passed inspection interruptions, rapid taps, held release and focus loss.');
}

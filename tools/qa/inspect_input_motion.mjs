// Exercise the key and pause-menu paths on the actual models, including a restart mid-return.
import assert from 'node:assert/strict';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, tap, mouse, lock, p, events } = await inputFixture(['m4', 'm1911']);
g.match = { state: 'live', update() {} };
const vm = g.viewmodel;
let peak = 0;
for (const hz of [30, 60, 120, 240]) {
  const tick = (count = 1) => { for (let i = 0; i < count; i++) g.update(1 / hz); };
  for (const slot of [0, 1]) {
    g.settings.toggleAds = false;
    const w = equip(slot);
    // The HUD and pause menu act on the current slot. A click before the
    // first draw completes must wait for it, never open on another item.
    g.requestInspect();
    tick(hz);
    assert.equal(w.state, 'inspect');
    assert.equal(g.currentWeapon, w);
    tap('KeyI'); tick();
    assert.equal(w.state, 'idle');
    tick(hz);
    assert(vm._inspectPose.every(x => x === 0));
    assert.equal(vm._inspectWeight, 0);
    tap('KeyI'); tick(Math.round(2.36 * hz));
    // This should be a visible turn with both arms engaged, including
    // models with a deliberately small range of motion.
    assert(Math.hypot(...vm._inspectPose.subarray(3)) > 8);
    assert.equal(vm._inspectWeight, 1);
    const pose = vm._inspectPose.slice(), time = w.stateTime;
    lock(false); tick(5);
    assert.deepEqual(vm._inspectPose, pose);
    assert.equal(w.stateTime, time);
    assert.equal(vm._inspectWeight, 1);
    lock(true);
    mouse(2, true); tick();
    assert.equal(w.state, 'idle');
    const outgoing = vm._inspectWeight;
    assert(outgoing > 0.8 && outgoing < 1, 'expected the arms to ease out on zoom');
    mouse(2, false); tap('KeyI');
    const q = vm.rig.root.quaternion.clone();
    tick();
    assert.equal(w.state, 'inspect');
    assert(Math.abs(vm._inspectWeight - outgoing) < 3 / hz, 'arm blend snapped on restart');
    const delta = vm.rig.root.quaternion.angleTo(q) * 180 / Math.PI;
    assert(delta < 600 / hz, w.id + ' ' + hz + ' Hz snapped ' + delta + ' degrees on restart');
    peak = Math.max(peak, delta);
    tick(hz);
    tap(slot ? 'Digit1' : 'Digit2'); tick(Math.ceil(hz * 0.6));
    assert.notEqual(g.currentWeapon, w);
    assert(vm._inspectPose.every(x => x === 0));
    assert.equal(vm._inspectWeight, 0);
    assert.equal(vm.inspK, 0);
    tick(hz);
    g.settings.toggleAds = true;
    mouse(2, true); mouse(2, false); tick(hz);
    assert.equal(g.currentWeapon.adsT, 1);
    tap('KeyI'); tick(hz);
    assert.equal(g.currentWeapon.state, 'inspect');
    assert.equal(g.currentWeapon.adsT, 0);
    tick(hz * 3);
    assert.equal(g.currentWeapon.state, 'idle');
  }
}
equip();
g.requestInspect();
lock(false); lock(true); g.update(0.01);
assert.equal(g.input.inspectWeapon, null);
p.alive = false;
g.requestInspect();
assert.equal(g.input.inspectWeapon, null);
assert.equal(events.actions, 0);
console.log('Inspection start, cancel, pause, switch, zoom and restart at 30–240 Hz. Peak restart step', peak.toFixed(2), 'degrees.');

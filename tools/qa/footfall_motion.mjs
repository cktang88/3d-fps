// node tools/qa/footfall_motion.mjs
// Separate the planted-foot shape from collision and stair smoothing, then
// follow the live camera and sight through a sprint, a mantle and aiming.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';

const { g, p, equip, camera, key, tap, mouse } = await inputFixture(['m4']);
const fp = g.fpcam, vm = g.viewmodel;
const tick = (n = 1) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const close = (a, b, eps, label) => assert(Math.abs(a - b) < eps, label + ' got ' + a + ', expected ' + b);

const weapon = equip();
tick(90);
fp.dip.x = 0;
fp.bobAmount = 1.4;
fp.sprintBob = 1;
function height(phase) {
  p.stepCycle = phase;
  fp.update(0, p, weapon);
  return camera.position.y - p.eyePosition.y - p.stepOffset;
}
const samples = Array.from({ length: 128 }, (_, i) => height(i / 64));
const amplitude = 0.022 * 1.4 * 2;
close(mean(samples), amplitude * 2 / Math.PI - 0.014, 1e-7, 'mean height');
const fundamental = 2 * mean(samples.map((h, i) => h * Math.cos(Math.PI * i / 32)));
close(fundamental, -amplitude * 4 / (3 * Math.PI), 1e-7, 'vertical weight');
for (const phase of [0, 1]) {
  const low = height(phase);
  close(fp.euler.z, (phase ? -1 : 1) * 0.0112, 1e-7, 'alternating roll');
  close(low, Math.min(...samples), 1e-7, 'plant at each step');
  for (const hz of [24, 60, 120, 240]) {
    // At 3.2 steps/s the old sharp reversal grew from 29 to 297 m/s².
    const step = 3.2 / hz;
    const a = (height((phase + 2 - step) % 2) + height(phase + step) - 2 * low) * hz * hz;
    assert(a > 15 && a < 21, hz + ' Hz planted-foot acceleration ' + a);
  }
}

function sightHeight() {
  vm.viewCam.updateMatrixWorld(true);
  return vm.rig.aim.point.clone().applyMatrix4(vm.rig.root.matrixWorld).project(vm.viewCam).y;
}
g.physics.addStaticBox(new Vector3(0, 0.8, -16), new Vector3(4, 0.8, 6));
g.physics.step(1 / 60);
for (const hz of [24, 60, 120]) {
  const w = equip();
  fp.resetForSpawn();
  g.settings.reduceMotion = false;
  tick(90);
  let steps = 0, climbed = false, lowered = false;
  p.events.onStep = () => steps++;
  const contact = [], lift = [];
  key('KeyW', true);
  key('ShiftLeft', true);
  for (let i = 0; i < 3.2 * hz; i++) {
    if (!climbed && p.position.z < -9.39) tap('Space');
    const before = p.stepCycle, count = steps;
    g.update(1 / hz);
    close(fp.bobPhase, p.stepCycle * Math.PI, 1e-9, 'shared stride phase');
    assert.equal(steps - count, +(Math.floor(before) !== Math.floor(p.stepCycle)), 'footstep timing');
    if (p.mantle) {
      climbed = true;
      assert.equal(p.stepCycle, before, 'extra step during climb');
      if (p.mantle.t > 0.5 && p.mantle.t < 0.7) {
        assert(camera.position.y > 2.5 && vm.mantleBlend > 0.9 && sightHeight() < -0.8, 'climb pose');
        lowered = true;
      }
    } else if (i > hz * 0.5 && p.position.z > -8.5) {
      const phase = p.stepCycle % 1;
      const pair = [camera.position.y - p.eyePosition.y - p.stepOffset, sightHeight()];
      if (phase < 0.2) contact.push(pair);
      if (Math.abs(phase - 0.6) < 0.1) lift.push(pair);
    }
  }
  const span = axis => mean(lift.map(pair => pair[axis])) - mean(contact.map(pair => pair[axis]));
  assert(span(0) > 0.03 && span(1) > 0.05, 'eye and sight both drop on the planted foot');
  assert(climbed && lowered && p.grounded && p.position.y > 1.5 && steps >= 7, 'resume stride on ledge');
  mouse(2, true);
  tick(60);
  assert(w.adsT === 1 && fp.bobAmount < 0.1 && Math.abs(sightHeight()) < 0.015, 'recover aim on ledge');
  g.settings.reduceMotion = true;
  tick(45);
  assert(fp.bobAmount < 0.035, 'reduce motion while aiming');
  console.log(hz + ' Hz sprint, steps, mantle and aim passed');
}

// Project each actual moving first-person model into a 1920 × 1080 frame.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Impulse } from '../../src/game/weapons/Impulse.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

for (const rate of [21, 22, 29]) {
  for (const hz of [30, 60, 120, 144, 240]) {
    const pulse = new Impulse(rate);
    pulse.add(1);
    assert(Math.abs(pulse.update(1 / rate) - 1) < 1e-10);
    pulse.reset();
    let t = 0, last = Infinity;
    const impulse = time => rate * time * Math.exp(1 - rate * time);
    for (let i = 0; i < hz * 2; i++) {
      if (i === 0 || i === hz) {
        const held = pulse.x;
        pulse.add(1);
        assert.equal(pulse.x, held);
      }
      const dt = (i % 2 ? 1.25 : 0.75) / hz;
      t += dt;
      const x = pulse.update(dt);
      assert(Math.abs(x - impulse(t) - (t > 1 + 1e-8 ? impulse(t - 1) : 0)) < 2e-6);
      assert(x >= 0);
      if (t > 1 + 1 / rate + dt) assert(x <= last);
      last = x;
    }
    assert.equal(pulse.x, 0);
  }
}

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip, mouse, events } = await inputFixture(ids);
const vm = g.viewmodel;
vm.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url), 'utf8')));
const point = vm.viewCam.position.clone();
for (const [index, id] of ids.entries()) {
  for (const zoom of [false, true]) {
    g.fpcam.resetForSpawn();
    g.aimRecoil.reset();
    const w = equip(index);
    if (zoom) mouse(2, true);
    for (let j = 0; j < 120; j++) g.update(1 / 60);
    assert.equal(w.adsT, Number(zoom));
    const { aim, root } = vm.rig;
    let lastX, lastY, max = 0;
    const before = events.actions;
    for (let i = 0; i <= 120; i++) {
      if (i === 1) mouse(0, true);
      if (i === 58) mouse(0, false);
      g.update(1 / 60);
      vm.viewCam.updateMatrixWorld(true);
      if (zoom && aim.lens) aim.lens.getWorldPosition(point);
      else point.copy(aim.point).applyMatrix4(root.matrixWorld);
      point.project(vm.viewCam);
      if (i) max = Math.max(max, Math.hypot((point.x - lastX) * 960, (point.y - lastY) * 540));
      lastX = point.x; lastY = point.y;
    }
    assert(events.actions > before, id);
    assert(max < (zoom ? 5 : 32), id + ' max step ' + max + ' px, zoom ' + zoom);
    assert.equal(vm.rise.x, 0);
  }
}
console.log(ids.length + ' moving rigs checked in both views, plus five uneven frame schedules');

// The upper bound above also passes if the housing never moves. Measure a
// single tap independently of idle drift, then check the tail and accessibility.
function tapResponse(reduced) {
  g.settings.reduceMotion = reduced;
  g.fpcam.resetForSpawn();
  g.aimRecoil.reset();
  equip(ids.indexOf('m4'));
  mouse(2, true);
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  const { aim, root } = vm.rig;
  const screenY = () => {
    vm.viewCam.updateMatrixWorld(true);
    return point.copy(aim.point).applyMatrix4(root.matrixWorld).project(vm.viewCam).y * 540;
  };
  const initial = screenY();
  let peak = 0, pitch = 0, rise = 0, tail;
  mouse(0, true);
  for (let i = 1; i <= 36; i++) {
    g.update(1 / 60);
    if (i === 1) mouse(0, false);
    peak = Math.max(peak, screenY() - initial);
    pitch = Math.max(pitch, g.fpcam.kick.x.x * 180 / Math.PI);
    rise = Math.max(rise, vm.rise.x);
    if (i === 9) tail = vm.rise.x / rise;
  }
  assert(vm.rise.x < 0.001 && Math.abs(g.fpcam.kick.x.x) < 0.00001);
  return { peak, pitch, tail };
}
const tap = tapResponse(false), reduced = tapResponse(true);
assert(tap.peak > 2 && tap.peak < 5, JSON.stringify(tap));
assert(tap.pitch > 0.035 && tap.pitch < 0.07, JSON.stringify(tap));
assert(tap.tail > 0.30 && tap.tail < 0.45, JSON.stringify(tap));
assert(reduced.pitch < tap.pitch * 0.2 && reduced.peak < tap.peak * 0.5, JSON.stringify(reduced));

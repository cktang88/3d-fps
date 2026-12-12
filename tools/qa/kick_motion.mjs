// Project each actual moving first-person model into a 1920 × 1080 frame.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Impulse } from '../../src/game/weapons/Impulse.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

for (const rate of [21, 22, 29, 36]) {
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
    let lastX, lastY, initialY, max = 0, lift = 0, rim = 0;
    const before = events.actions;
    for (let i = 0; i <= 120; i++) {
      if (i === 1) mouse(0, true);
      if (i === 58) mouse(0, false);
      g.update(1 / 60);
      vm.viewCam.updateMatrixWorld(true);
      if (zoom && aim.lens) aim.lens.getWorldPosition(point);
      else point.copy(aim.point).applyMatrix4(root.matrixWorld);
      point.project(vm.viewCam);
      if (!i) initialY = point.y;
      if (i <= 3) lift = Math.max(lift, (point.y - initialY) * 540);
      rim = Math.max(rim, vm.zoomPulse);
      if (i) max = Math.max(max, Math.hypot((point.x - lastX) * 960, (point.y - lastY) * 540));
      lastX = point.x; lastY = point.y;
    }
    assert(events.actions > before, id);
    assert(max < (zoom ? 28 : 32), id + ' max step ' + max + ' px, zoom ' + zoom);
    if (zoom && !aim.overlay) assert(lift > 12 && lift < 29, id + ' initial zoom lift ' + lift);
    if (zoom && aim.overlay) assert(rim > 0.75 && rim <= 1, 'missing full-screen response');
    if (!zoom) assert.equal(rim, 0);
    assert.equal(vm.rise.x, 0);
    assert.equal(vm.zoomPulse, 0);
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
assert(tap.peak > 14 && tap.peak < 20, JSON.stringify(tap));
assert(tap.pitch > 0.10 && tap.pitch < 0.15, JSON.stringify(tap));
assert(tap.tail > 0.30 && tap.tail < 0.45, JSON.stringify(tap));
assert(reduced.pitch < 0.01 && reduced.peak < 2, JSON.stringify(reduced));

// A large first peak alone can hide saturation for the rest of a burst.
g.settings.reduceMotion = false;
for (const hz of [30, 60, 120, 144, 240]) {
  const w = equip(ids.indexOf('m4'));
  mouse(2, true);
  for (let i = 0; i < hz; i++) g.update(1 / hz);
  mouse(0, true);
  const { aim, root } = vm.rig;
  let low = Infinity, high = -Infinity, minMarker = 1;
  for (let i = 0; i < hz; i++) {
    g.update(1 / hz);
    if (i < hz / 3) continue;
    vm.viewCam.updateMatrixWorld(true);
    const y = point.copy(aim.point).applyMatrix4(root.matrixWorld).project(vm.viewCam).y * 540;
    low = Math.min(low, y);
    high = Math.max(high, y);
    minMarker = Math.min(minMarker, aim.reticle.material.opacity);
  }
  assert(w.ammo < w.stats.mag - 5 && high - low > 6 && high - low < 22, JSON.stringify({ hz, low, high }));
  assert(minMarker > 0.7, JSON.stringify({ hz, minMarker }));
  console.log(hz + ' Hz burst movement (px)', (high - low).toFixed(1), 'minimum marker opacity', minMarker.toFixed(2));
}

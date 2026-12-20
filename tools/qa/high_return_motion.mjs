// Replay a slot change during a raised glove pose, then select the same slot again.
// The elbow can appear stable while the palm takes the long way around. Measure both.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Quaternion, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { inputFixture } from './input_fixture.mjs';
import { measureGlove, surface } from './glove_surface.mjs';

const { g, equip, move, mouse } = await inputFixture(['ak', 'rpk', 'p226']);
const view = g.viewmodel, camera = view.viewCam;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);
g.inventory[0].setLoadout({ ...g.inventory[0].loadout, optic: 'holo', underbarrel: 'agrip' });
g.settings.viewmodelFov = 70;
const point = o => new Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
let turns = 0, peakArm = 0, peakPalm = 0, gap = 0, overlap = 0;
for (const hz of [60, 30, 120, 240]) for (const slot of [0, 1]) {
  for (const u of [0.61, 0.64, 0.71]) {
    g.fpcam.resetForSpawn();
    const w = equip(slot), rig = view.rig, ik = rig.fp.ik.L;
    camera.aspect = u === 0.64 ? 9 / 16 : 21 / 9;
    camera.updateProjectionMatrix();
    const dt = 1 / hz;
    const tick = n => { for (let i = 0; i < n; i++) g.update(dt); };
    tick(hz);
    w.ammo = 0;
    assert(w.reload());
    tick(Math.floor(hz * w.stateDur * u));
    assert(w.state === 'reload' && view.reloading);
    const frame = () => {
      camera.updateMatrixWorld(true);
      const wrist = point(ik.hand);
      gap = Math.max(gap, wrist.distanceTo(point(ik.end)) * 1000);
      return {
        arm: wrist.sub(point(ik.fo)).normalize(),
        palm: camera.getWorldQuaternion(new Quaternion()).invert().multiply(ik.hand.getWorldQuaternion(new Quaternion())),
      };
    };
    let last = frame();
    const label = w.id + ' ' + hz + ' Hz, ' + u;
    const start = g.player.yaw, total = Math.ceil(0.17 * hz);
    g.switchSlot(2);
    for (let i = 0; i < total; i++) {
      assert(view.holstering, label + ' ended early');
      if (i === Math.round(0.05 * hz)) g.switchSlot(slot);
      move(1);
      tick(1);
      assert.equal(g.slot, slot, label);
      const now = frame();
      // Normalize to angular travel over a 60 Hz interval.
      const scale = 180 / Math.PI * hz / 60;
      const arm = last.arm.angleTo(now.arm) * scale, palm = last.palm.angleTo(now.palm) * scale;
      assert(palm < 31 && arm < 28, label + ' frame ' + i + ' arm ' + arm.toFixed(2) + ' palm ' + palm.toFixed(2));
      peakArm = Math.max(peakArm, arm);
      peakPalm = Math.max(peakPalm, palm);
      if (u === 0.61 && hz === 60) {
        overlap = Math.max(overlap, measureGlove(rig, surface(rig), ['L']).overlap);
      }
      last = now;
    }
    assert.equal(w.state, 'idle', label);
    assert(!view.holstering && !view.reloading && start !== g.player.yaw, label + ' camera or return stalled');
    const check = () => {
      camera.updateMatrixWorld(true);
      const home = rig.fp.homeL.p.clone().add(rig.fp.object.position).sub(rig.fp.base).add(rig.fpLeft);
      assert(rig.root.worldToLocal(ik.ctrl.getWorldPosition(new Vector3())).distanceTo(home) < 0.0001, label);
      assert(rig.magazine.position.distanceTo(rig.magHome.p) < 0.0001, label);
    };
    check();
    mouse(2, true); tick(Math.ceil(hz * 0.6)); check();
    assert.equal(w.adsT, 1, label);
    mouse(2, false);
    turns++;
  }
}
assert(gap < 0.01 && overlap < 3, 'wrist gap ' + gap.toFixed(3) + ' mm, overlap ' + overlap.toFixed(2) + ' mm');
console.log(turns, 'reversals. Peak degrees per 60 Hz interval', peakArm.toFixed(2), 'arm,', peakPalm.toFixed(2),
  'palm. Max wrist gap', gap.toFixed(4), 'mm. Targeted overlap', overlap.toFixed(2), 'mm.');

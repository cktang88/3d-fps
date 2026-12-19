// Project the actual knuckles into the forearm plane, including poses
// outside the two holds covered by inspect_arm_motion.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip, key, mouse, move, tap } = await inputFixture(ids);
const view = g.viewmodel, camera = view.viewCam;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);
const pos = bone => new Vector3().setFromMatrixPosition(bone.matrixWorld);
const degrees = 180 / Math.PI;
let count = 0, bend = 0, deviation = 0, elbowFlex = 0, gap = 0;
for (const [slot, id] of ids.entries()) {
  const w = equip(slot), fp = view.rig.fp;
  g.fpcam.resetForSpawn();
  let peak = -Infinity;
  function replay(frames, turning = false) {
    for (let i = 0; i < frames; i++) {
      if (turning) move(24, -6);
      g.update(1 / 60);
      camera.updateMatrixWorld(true);
      for (const side of ['L', 'R']) {
        const ik = fp.ik[side], fingers = fp.fingers[side];
        const glove = pos(ik.hand), elbow = pos(ik.fo), fore = glove.clone().sub(elbow).normalize();
        const middle = pos(fingers.others[0].b).sub(glove).normalize();
        const across = pos(fingers.index[0].b).sub(pos(fingers.others[6].b));
        across.addScaledVector(middle, -across.dot(middle)).normalize();
        const label = id + ' ' + side + ' ' + w.state + ' frame ' + i;
        gap = Math.max(gap, glove.distanceTo(pos(ik.end)));
        bend = Math.max(bend, middle.angleTo(fore) * degrees);
        deviation = Math.max(deviation, Math.abs(Math.asin(across.dot(fore))) * degrees);
        assert(gap < 0.0001 && bend < 50 && deviation < 23, label + ' wrist lost alignment');
        if (id === 'rpk' && w.state === 'reload') {
          assert(Math.abs(camera.fov - 70) < 0.01, 'high reach missed the wide setting');
          if (side === 'L') peak = Math.max(peak, glove.clone().project(camera).y);
          const length = ik.rest.find(r => r.b === ik.fo).p.length();
          assert(Math.abs(ik.fo.position.length() / length - 1) < 0.10, label + ' stretched the sleeve');
        }
        const projected = elbow.clone().project(camera);
        if (Math.max(Math.abs(projected.x), Math.abs(projected.y), Math.abs(projected.z)) < 1) {
          elbowFlex = Math.max(elbowFlex, fore.angleTo(elbow.sub(pos(ik.up))) * degrees);
          assert(elbowFlex < 140, label + ' elbow folded');
        }
        count++;
      }
    }
  }
  replay(75);
  key('KeyW', true); key('ShiftLeft', true); replay(45, true);
  key('ShiftLeft', false); key('KeyW', false);
  mouse(2, true); replay(42);
  mouse(2, false); replay(36);
  // This clip takes the support glove high in the frame, exposing the
  // upper sleeve at the widest user setting on a 16:9 screen.
  g.settings.viewmodelFov = id === 'rpk' ? 70 : 52;
  w.ammo = 0;
  tap('KeyR'); replay(1);
  assert.equal(w.state, 'reload');
  for (let i = 0; i < 600 && w.state === 'reload'; i++) replay(1);
  assert.notEqual(w.state, 'reload', id + ' animation did not finish');
  if (id === 'rpk') assert(peak > 0.25 && peak < 1, 'missing high reach ' + peak);
  g.settings.viewmodelFov = 52;
}
console.log(count, 'poses. Peak wrist bend', bend.toFixed(1), 'degrees, lateral', deviation.toFixed(1),
  'degrees, visible elbow flexion', elbowFlex.toFixed(1), 'degrees, wrist gap', (gap * 1000).toFixed(3), 'mm.');

// Wide views expose the left elbow during the reach and the return.
// Keep the upper sleeve close to its authored length without showing
// its open end, including when the widest setting changes the projection.
g.settings.viewmodelFov = 70;
// Pin the idle sway clock to the phase these RPK checks were tuned at (73.2 s, where the loop above used to end),
// so they don't depend on how long the other guns' reloads took: the elbow-visibility window is only a few frames
// wide, and retiming the MP5 / VSS reloads shifted the phase enough to miss it.
view.time = 73.2;
g.inventory = ['rpk', 'p226'].map(id => g.inventory[ids.indexOf(id)]);
for (const width of [21, 32]) for (const underbarrel of [undefined, 'vgrip']) {
  camera.aspect = width / 9;
  camera.updateProjectionMatrix();
  const primary = g.inventory[0];
  primary.setLoadout({ ...primary.loadout, optic: 'holo', underbarrel });
  for (const cancel of [0, 0.625, 0.685]) {
    const w = equip(0), { ik, mesh, fingers } = view.rig.fp, arm = ik.L;
    const label = 'RPK ' + width + ':9 ' + (underbarrel || 'plain') + (cancel ? ' reverse ' + cancel : ' full');
    g.fpcam.resetForSpawn();
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    w.ammo = 0;
    assert(w.reload());
    const rest = arm.rest.find(r => r.b === arm.fo).p.length();
    // Measure relative rotation of the cloth on either side of the elbow
    // in the skinned mesh, independently of the animated joint angles.
    const { bones, boneInverses } = mesh.skeleton;
    const cuff = bones.find(b => b.name === 'BoneTwist_03L');
    function rotation(bone) {
      const skin = new Matrix4().multiplyMatrices(bone.matrixWorld, boneInverses[bones.indexOf(bone)]);
      return new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(skin));
    }
    let visible = 0, peak = 0, edge = -Infinity, twist = 0, step = 0, last;
    const interrupt = Math.floor(cancel * 60 * w.stateDur) + 1;
    for (let i = 1; i <= (cancel ? interrupt + 30 : 360); i++) {
      // Reverse a real slot change after 50 ms, during the exposed reach.
      if (cancel && i === interrupt) tap('Digit2');
      if (cancel && i === interrupt + 3) tap('Digit1');
      if (cancel && i >= interrupt) move(1);
      g.update(1 / 60);
      if (cancel && i === interrupt + 2) assert(view.holstering, label + ' missed the interruption');
      camera.updateMatrixWorld(true);
      const elbow = pos(arm.fo), e = elbow.clone().project(camera);
      const showing = Math.max(Math.abs(e.x), Math.abs(e.y), Math.abs(e.z)) < 1;
      const window = cancel ? i >= interrupt && i <= interrupt + 4
        : w.stateTime >= 0.78 * w.stateDur && w.stateTime <= 0.82 * w.stateDur;
      if (window && showing) {
        visible++;
        const q = rotation(cuff).multiply(rotation(arm.up).invert());
        const axis = elbow.clone().sub(pos(arm.up)).normalize();
        const axial = axis.dot(new Vector3(q.x, q.y, q.z));
        twist = Math.max(twist, 2 * Math.atan2(Math.abs(axial), Math.abs(q.w)) * degrees);
      }
      const glove = pos(arm.hand), fore = glove.clone().sub(elbow).normalize();
      const palm = pos(fingers.L.others[0].b).sub(glove).normalize();
      const across = pos(fingers.L.index[0].b).sub(pos(fingers.L.others[6].b));
      across.addScaledVector(palm, -across.dot(palm)).normalize();
      const angle = palm.angleTo(fore) * degrees;
      if (last !== undefined) step = Math.max(step, Math.abs(angle - last));
      last = angle;
      assert(angle < 50 && Math.abs(Math.asin(across.dot(fore))) * degrees < 23, label + ' wrist bent too far');
      peak = Math.max(peak, Math.abs(arm.fo.position.length() / rest - 1));
      assert(pos(arm.end).distanceTo(glove) < 0.0001, label + ' detached wrist');
      for (const vertex of arm.sleeve) {
        const p = vertex.arm.clone().applyMatrix4(arm.up.matrixWorld);
        if (vertex.weight) p.lerp(vertex.shoulder.clone().applyMatrix4(arm.up.parent.matrixWorld), vertex.weight);
        p.applyMatrix4(camera.matrixWorldInverse);
        edge = Math.max(edge, Math.min(p.x - p.z / camera.projectionMatrix.elements[0],
          p.y - p.z / camera.projectionMatrix.elements[5]));
      }
      if (!cancel && w.state !== 'reload') break;
    }
    assert(visible >= (cancel ? 3 : 5) && Number.isFinite(edge) && camera.fov > 69.9, label + ' missed the return');
    assert(g.currentWeapon === w && !view.holstering && w.state !== 'reload', label + ' did not finish');
    // 32:9: 0.13 at true size. With the gun drawn 1.2x (FP_TUNE gunScale), the plain reversal at 0.625 reaches its
    // charging handle about 20% further from the true-size shoulder and peaks at 14%.
    assert(edge < 0 && peak < (width === 21 ? 0.10 : 0.15), label + ' sleeve opened or stretched ' + peak);
    assert(twist < (cancel ? 35 : 18) && step < (cancel ? 18 : 10), label + ' crease or wrist jump ' + twist + '/' + step);
    console.log(label, 'upper arm error', (peak * 100).toFixed(2) + '%, twist', twist.toFixed(1),
      'degrees, max wrist step', step.toFixed(1), 'degrees');
  }
}

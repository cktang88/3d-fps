// node tools/qa/inspect_arm_motion.mjs
// Inspect both arm chains on each shipped rig. A stable model transform can
// hide an elbow that moves independently of its shoulder or a detached glove.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip, key } = await inputFixture(ids);
const view = g.viewmodel, camera = view.viewCam;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);

const pos = bone => new Vector3().setFromMatrixPosition(bone.matrixWorld);
const degrees = 180 / Math.PI;
const point = new Vector3();

// Measure on-screen angles as well as bone angles. Project just the last
// part of the forearm since the elbow can be behind the camera.
function screenBend(elbow, wrist, knuckle) {
  const screen = p => {
    const q = p.clone().project(camera);
    return q.set(q.x * camera.aspect, q.y, 0);
  };
  const joint = screen(wrist);
  const sleeve = joint.clone().sub(screen(elbow.clone().lerp(wrist, 0.83)));
  return sleeve.angleTo(screen(pos(knuckle)).sub(joint)) * degrees;
}

function rimVertices(mesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const bones = mesh.skeleton.bones.map(b => b.name);
  const rim = [];
  for (let i = 0; i < skinIndex.count; i++) {
    if (skinWeight.getY(i) > 0.2 && bones[skinIndex.getX(i)].startsWith('UpArm_')
        && bones[skinIndex.getY(i)].startsWith('Arm_')) rim.push(i);
  }
  assert(rim.length > 0);
  return rim;
}
for (const [hz, fov, aspect] of [[60, 52, 16 / 9], [30, 40, 4 / 3], [120, 70, 21 / 9], [30, 52, 9 / 16], [30, 70, 390 / 844], [60, 52, 390 / 844]]) {
  camera.aspect = aspect;
  g.settings.viewmodelFov = fov;
  camera.updateProjectionMatrix();
  let projected = 0, count = 0, stretch = 0, gap = 0, bend = 0, speed = 0, flex = 0;
  for (const [slot, id] of ids.entries()) {
    const w = equip(slot), fp = view.rig.fp;
    for (let i = 0; i < hz; i++) g.update(1 / hz);
    const rim = rimVertices(fp.mesh);
    const arms = ['L', 'R'].map(side => {
      const ik = fp.ik[side];
      return { ik, side, rest: ik.rest.find(r => r.b === ik.fo).p.length(),
        knuckle: fp.fingers[side].others[0].b, previous: null };
    });
    camera.updateMatrixWorld(true);
    for (const { ik, knuckle } of arms) {
      const angle = screenBend(pos(ik.fo), pos(ik.hand), knuckle);
      assert(angle < 28, id + ' resting wrist looks bent by ' + angle.toFixed(1) + '° at aspect ' + aspect);
    }
    // The two longer poses expose the upper arm during the second hold
    // on a tall phone, particularly when a walking step lifts the rig.
    const walking = hz === 60 && aspect < 0.5;
    if (walking) key('KeyW', true);
    w.inspect();
    assert.equal(w.state, 'inspect');
    for (let i = 0; i < hz * 4 && w.state === 'inspect'; i++) {
      g.update(1 / hz);
      camera.updateMatrixWorld(true);
      fp.mesh.skeleton.update();
      for (const j of rim) {
        fp.mesh.getVertexPosition(j, point).applyMatrix4(fp.mesh.matrixWorld).project(camera);
        assert(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) >= 1,
          id + ' exposed an open sleeve edge at frame ' + i + ' at ' + hz + ' Hz');
      }
      for (const arm of arms) {
        const { ik, rest, knuckle } = arm;
        const shoulder = pos(ik.up), elbow = pos(ik.fo), wrist = pos(ik.end), glove = pos(ik.hand);
        const forearm = wrist.clone().sub(elbow);
        const delta = arm.previous ? elbow.distanceTo(arm.previous) * hz : 0;
        arm.previous = elbow;
        const label = id + ' ' + arm.side + ' frame ' + i + ' at ' + hz + ' Hz';
        assert(delta < 3.5, label + ' elbow jumped at ' + delta.toFixed(2) + ' m/s');
        speed = Math.max(speed, delta);
        gap = Math.max(gap, wrist.distanceTo(glove));
        // At the endpoints we blend with the ordinary pose. The arm should
        // have its full authored length throughout the two holds and turn.
        if (view.inspectT < 0.18 || view.inspectT > 0.82) continue;
        count++;
        const lengthError = Math.abs(1 - ik.fo.position.length() / rest);
        const palmBend = pos(knuckle).sub(glove).angleTo(forearm) * degrees;
        const elbowFlex = forearm.angleTo(elbow.clone().sub(shoulder)) * degrees;
        assert(lengthError < 0.02, label + ' changed upper arm length by ' + (100 * lengthError).toFixed(2) + '%');
        projected = Math.max(projected, screenBend(elbow, glove, knuckle));
        assert(projected < 36, label + ' projected bend ' + projected.toFixed(2));
        assert(palmBend < 32, label + ' wrist folded ' + palmBend.toFixed(2) + ' degrees');
        assert(elbowFlex < 135, label + ' elbow folded ' + elbowFlex.toFixed(2) + ' degrees');
        stretch = Math.max(stretch, lengthError);
        bend = Math.max(bend, palmBend);
        flex = Math.max(flex, elbowFlex);
      }
    }
    if (walking) key('KeyW', false);
    assert.equal(w.state, 'idle', id);
  }
  assert(count > ids.length * hz * 3);
  assert(gap < 0.0001, 'detached glove');
  console.log(hz + ' Hz, ' + count + ' arm samples. Max arm length change ' + (stretch * 100).toFixed(2)
    + '%, wrist gap ' + (1000 * gap).toFixed(3) + ' mm, wrist bend ' + bend.toFixed(1)
    + '°, projected ' + projected.toFixed(1) + '°, elbow flexion ' + flex.toFixed(1) + '°, elbow speed ' + speed.toFixed(2) + ' m/s.');
}

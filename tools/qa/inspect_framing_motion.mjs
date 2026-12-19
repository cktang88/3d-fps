// node tools/qa/inspect_framing_motion.mjs
// Replay complete inspections on all shipped first-person rigs without a GPU.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Euler, Matrix4, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip } = await inputFixture(ids);
const view = g.viewmodel, camera = view.viewCam;
const degrees = 180 / Math.PI;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);

// Project a sample of the actual geometry, including the mounted accessories.
function inFrame(rig) {
  const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const point = new Vector3(), matrix = new Matrix4();
  let inside = 0, total = 0;
  rig.gun.traverseVisible((o) => {
    if (!o.isMesh || !o.material.visible || o.material.transparent) return;
    matrix.multiplyMatrices(vp, o.matrixWorld);
    for (let i = 0; i < o.geometry.attributes.position.count; i += 16) {
      o.getVertexPosition(i, point).applyMatrix4(matrix);
      if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) < 1) inside++;
      total++;
    }
  });
  return inside / total;
}

for (const [hz, fov, aspect] of [[60, 52, 16 / 9], [30, 40, 4 / 3], [120, 70, 21 / 9]]) {
  camera.aspect = aspect;
  g.settings.viewmodelFov = fov;
  camera.updateProjectionMatrix();
  let minVisible = 1, peakRate = 0, peakYaw = 0;
  for (const [slot, id] of ids.entries()) {
    const w = equip(slot), rig = view.rig, label = id + ' ' + hz + ' Hz';
    for (let i = 0; i < hz * 1.5; i++) g.update(1 / hz);
    camera.updateMatrixWorld(true);
    const home = rig.root.quaternion.clone(), previous = home.clone(), inverse = home.clone().invert();
    const rest = rig.aim.point.clone().applyMatrix4(rig.root.matrix), last = rest.clone();
    // A long model can extend out of the lower corner at rest. Compare
    // against that same model and viewport as it comes into view.
    const visibleAtRest = inFrame(rig);
    const holds = [0, 0];
    w.inspect();
    assert.equal(w.state, 'inspect');
    for (let frame = 0; frame < hz * 4 && w.state === 'inspect'; frame++) {
      g.update(1 / hz);
      camera.updateMatrixWorld(true);
      const u = view.inspectT, q = rig.root.quaternion;
      const pivot = rig.aim.point.clone().applyMatrix4(rig.root.matrix);
      const rate = previous.angleTo(q) * degrees * hz;
      const turn = new Euler().setFromQuaternion(q.clone().multiply(inverse), 'YXZ');
      const yaw = turn.y * degrees, roll = turn.z * degrees;
      peakRate = Math.max(peakRate, rate);
      peakYaw = Math.max(peakYaw, yaw);
      assert(rate < 80 && last.distanceTo(pivot) * hz < 0.28, label + ' jumped at ' + u);
      assert(yaw >= -2 && yaw < (rig.sidearm ? 39 : 30), label + ' reversed or swung too far at ' + u);
      assert(Math.abs(roll) < 21 && Math.abs(turn.x * degrees) < 18, label + ' twisted at ' + u);
      // Rifle reach: 0.10 m at true size, times FP_TUNE gunScale 1.2. The long AK receiver is inspected further out
      // (FP_TUNE inspectBack) so the larger model stays in frame side-on.
      assert(rest.distanceTo(pivot) < (rig.sidearm ? 0.13 : 0.12), label + ' reached too far at ' + u);
      last.copy(pivot);
      previous.copy(q);
      const hold = u >= 0.30 && u <= 0.45 ? 0 : u >= 0.65 && u <= 0.77 ? 1 : -1;
      if (hold < 0) continue;
      // Roll the same face through the light. The front stays left of
      // centre as it rises on the return, even on the narrowest display.
      assert(yaw > 15 && (hold === 0 ? roll > 4 : roll < -4), label + ' missed the roll at ' + u);
      const tip = rig.muzzle.getWorldPosition(new Vector3()).project(camera);
      assert(tip.x > -0.85 && tip.x < 0 && Math.abs(tip.y) < 0.52, label + ' tip left its arc at ' + u);
      pivot.applyMatrix4(camera.projectionMatrix);
      assert(Math.max(Math.abs(pivot.x), Math.abs(pivot.y)) < 0.8, label + ' off-centre at ' + u);
      if (holds[hold]++ % Math.ceil(hz / 10) === 0) {
        const visible = inFrame(rig);
        minVisible = Math.min(minVisible, visible);
        assert(visible > visibleAtRest - 0.03 && visible > (fov === 40 ? 0.62 : 0.75), label + ' clipped at ' + u);
      }
    }
    assert.equal(w.state, 'idle', label);
    assert(holds.every(count => count / hz > 0.34), label + ' skipped a hold');
    assert(home.angleTo(previous) < 0.03, label + ' did not return to rest');
  }
  console.log(hz + ' Hz, ' + fov + '° FOV, peak yaw ' + peakYaw.toFixed(1) + '°'
    + ', in-frame vertices ' + (100 * minVisible).toFixed(1) + '%, peak ' + peakRate.toFixed(1) + '°/s');
}

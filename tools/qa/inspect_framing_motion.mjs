// node tools/qa/inspect_framing_motion.mjs
// Replay complete inspections on the shipped long-model rigs without a GPU.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const { g, equip } = await inputFixture(PRIMARY_LIST);
const view = g.viewmodel, camera = view.viewCam;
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
  let minFace = 1, minVisible = 1, peakRate = 0;
  for (const [slot, id] of PRIMARY_LIST.entries()) {
    const w = equip(slot), rig = view.rig, label = id + ' ' + hz + ' Hz';
    for (let i = 0; i < hz * 1.5; i++) g.update(1 / hz);
    const home = rig.root.quaternion.clone(), previous = home.clone();
    const last = rig.aim.point.clone().applyMatrix4(rig.root.matrix);
    const holds = [0, 0];
    w.inspect();
    assert.equal(w.state, 'inspect');
    for (let frame = 0; frame < hz * 4 && w.state === 'inspect'; frame++) {
      g.update(1 / hz);
      camera.updateMatrixWorld(true);
      const u = view.inspectT, q = rig.root.quaternion;
      const pivot = rig.aim.point.clone().applyMatrix4(rig.root.matrix);
      const rate = previous.angleTo(q) * 180 / Math.PI * hz;
      peakRate = Math.max(peakRate, rate);
      assert(rate < 190 && last.distanceTo(pivot) * hz < 1.25, label + ' jumped at ' + u);
      if (u >= 0.475 && u <= 0.525) assert(rate > 75, label + ' paused mid-turn');
      last.copy(pivot);
      previous.copy(q);
      const side = u >= 0.19 && u <= 0.33 ? 1 : u >= 0.67 && u <= 0.81 ? -1 : 0;
      if (!side) continue;
      const face = pivot.clone().normalize().negate().applyQuaternion(q.clone().invert()).x;
      minFace = Math.min(minFace, side * face);
      assert(side * face > 0.58, label + ' side obscured at ' + u);
      pivot.applyMatrix4(camera.projectionMatrix);
      assert(Math.max(Math.abs(pivot.x), Math.abs(pivot.y)) < 0.8, label + ' off-centre at ' + u);
      if (holds[side > 0 ? 0 : 1]++ % Math.ceil(hz / 10) === 0) {
        const visible = inFrame(rig);
        minVisible = Math.min(minVisible, visible);
        assert(visible > (fov === 40 ? 0.38 : 0.93), label + ' clipped at ' + u);
      }
    }
    assert.equal(w.state, 'idle', label);
    assert(holds.every(count => count / hz > 0.4), label + ' skipped a hold');
    assert(home.angleTo(previous) < 0.03, label + ' did not return to rest');
  }
  console.log(hz + ' Hz, ' + fov + '° FOV, min side cosine ' + minFace.toFixed(2)
    + ', in-frame vertices ' + (100 * minVisible).toFixed(1) + '%, peak ' + peakRate.toFixed(1) + '°/s');
}

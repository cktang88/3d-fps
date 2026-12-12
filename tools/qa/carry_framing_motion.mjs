// node tools/qa/carry_framing_motion.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip, mouse } = await inputFixture(ids);
const view = g.viewmodel, camera = view.viewCam, models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);

function settle() {
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  camera.updateMatrixWorld(true);
}

for (const [slot, id] of ids.entries()) {
  const item = equip(slot), rig = view.rig;
  settle();
  // Percentage of the unzoomed 16:9 screen from the top left. Measure a
  // consistent point at the forward end, independent of decorative pieces.
  const tip = rig.muzzle.getWorldPosition(new Vector3()).project(camera);
  const x = (1 + tip.x) * 50, y = (1 - tip.y) * 50;
  assert(x > 55 && x < 63 && y > 54 && y < 69, id + ' resting silhouette drifted to ' + x + ', ' + y);
  mouse(2, true);
  settle();
  assert.equal(item.adsT, 1);
  const center = rig.aim.point.clone().applyMatrix4(rig.root.matrixWorld).project(camera);
  assert(Math.hypot(center.x, center.y) < 0.045, id + ' carried its idle offset into zoom');
}

// Check the projected glass in a narrow window as well as the visible
// flare on the mesh. Never change the original shared mesh on a rig clone.
camera.aspect = 4 / 3;
g.settings.viewmodelFov = 40;
camera.updateProjectionMatrix();
equip(ids.indexOf('vss'));
settle();
const rig = view.rig, lens = rig.aim.lens;
const rim = rig.gun.getObjectByName('Body_11');
assert(rim.geometry !== view.models.src.vss.getObjectByName('Body_11').geometry);
assert(rig.owned.has(rim.geometry));
const p = new Vector3();
for (let i = 0; i < lens.geometry.attributes.position.count; i++) {
  lens.getVertexPosition(i, p).applyMatrix4(lens.matrixWorld).project(camera);
  assert(Math.abs(p.x) < 1 && Math.abs(p.y) < 1, 'glass was cropped');
}
mouse(2, true);
settle();
function projectedWidth(mesh) {
  let left = Infinity, right = -Infinity;
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).project(camera);
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
  }
  return right - left;
}
const ratio = projectedWidth(rim) / projectedWidth(lens);
assert(ratio > 1 && ratio < 1.65, 'rim width relative to the visible image ' + ratio);
console.log('Checked', ids.length, 'rest and zoom poses. VSS rim to image ratio', ratio.toFixed(2));

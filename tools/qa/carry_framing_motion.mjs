// node tools/qa/carry_framing_motion.mjs
import assert from 'node:assert/strict';
import { Triangle, Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip, mouse, key } = await inputFixture(ids);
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
  // The MP5 export centers its framing marker between two visible shapes.
  // The lower ring has its own effect anchor. Track the same silhouette here.
  const marker = id === 'mp5' ? rig.gun.getObjectByName('MuzzleSocket') : rig.muzzle;
  const tip = marker.getWorldPosition(new Vector3()).project(camera);
  const x = (1 + tip.x) * 50, y = (1 - tip.y) * 50;
  // A far marker alone cannot detect the rear swinging out to the edge.
  // Extend the projected centreline to the bottom of a 16:9 gameplay frame.
  const axis = new Vector3(0, 0, -1).applyQuaternion(rig.root.quaternion).applyMatrix4(camera.projectionMatrix);
  const nearX = 50 * (1 + tip.x + (tip.x - axis.x) * (-1 - tip.y) / (tip.y - axis.y));
  if (!rig.sidearm) {
    // Rifle hip refs (docs/FP_FRAMING.md: Tarkov, Sandstorm, Delta Force, Gray Zone, MWIII): the receiver enters the
    // bottom edge across 25-40% of the width, its centreline at 66-80%. The larger rifles (FP_TUNE gunScale / gunBack)
    // sit lower-left than the 69% floor the smaller set kept.
    assert(nearX > 66 && nearX < 80, id + ' projected rear at ' + nearX);
    if (id === 'm4') {
      const glass = rig.aim.point.clone().applyMatrix4(rig.root.matrixWorld).project(camera);
      assert(Math.abs(glass.x - 0.30) < 0.03 && Math.abs(glass.y + 0.12) < 0.05,
        'default upper silhouette missed the gameplay reference');
    }
  }
  assert(x > 53 && x < 61 && y > 54 && y < 69, id + ' resting silhouette drifted to ' + x + ', ' + y);
  mouse(2, true);
  settle();
  assert.equal(item.adsT, 1);
  const center = rig.aim.point.clone().applyMatrix4(rig.root.matrixWorld).project(camera);
  assert(Math.hypot(center.x, center.y) < 0.045, id + ' carried its idle offset into zoom');
}

// Check the projected glass in a narrow window as well as the visible
// flare on the mesh. Never change the original shared mesh on a rig clone.
camera.aspect = 5 / 4;
g.settings.viewmodelFov = 40;
camera.updateProjectionMatrix();
equip(ids.indexOf('vss'));
settle();
const rig = view.rig, lens = rig.aim.lens;
const rim = rig.gun.getObjectByName('Body_11');
const source = view.models.src.vss.getObjectByName('Body_11').geometry;
assert(rim.geometry !== source);
assert(rig.owned.has(rim.geometry));
const p = new Vector3();
for (let i = 0; i < lens.geometry.attributes.position.count; i++) {
  lens.getVertexPosition(i, p).applyMatrix4(lens.matrixWorld).project(camera);
  assert(Math.abs(p.x) < 1 && Math.abs(p.y) < 1, 'glass was cropped');
}
for (let frame = 0; frame < 180; frame++) {
  if (frame === 0) key('KeyA', true);
  if (frame === 90) { key('KeyA', false); key('KeyD', true); }
  g.update(1 / 60);
  camera.updateMatrixWorld(true);
  for (let i = 0; i < rim.geometry.attributes.position.count; i++) {
    rim.getVertexPosition(i, p).applyMatrix4(rim.matrixWorld).project(camera);
    assert(p.x < 1, 'outer rim clipped during strafe at ' + frame + ', x = ' + p.x);
  }
}
key('KeyD', false);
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

// Preserve the folds in the original UV-mapped rubber, including the
// little triangles at the bevel where the taper changes most quickly.
const tri = new Triangle(), original = new Vector3(), changed = new Vector3();
function normal(geo, i, target) {
  const indices = geo.index.array;
  return tri.setFromAttributeAndIndices(geo.attributes.position,
    indices[i], indices[i + 1], indices[i + 2]).getNormal(target);
}
for (let i = 0; i < source.index.count; i += 3) {
  normal(source, i, original);
  if (original.lengthSq()) assert(original.dot(normal(rim.geometry, i, changed)) > 0, 'rim face folded over at ' + i);
}

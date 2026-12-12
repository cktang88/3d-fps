// node tools/qa/optic_contact_motion.mjs
// Test the shipped triangles. Whole-object bounds hide gaps under a recessed mesh.
import assert from 'node:assert/strict';
import { Raycaster, Vector3 } from 'three';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { ATTACHMENTS, PRIMARY_LIST, SECONDARY_LIST, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, p } = await inputFixture(ids);
const view = g.viewmodel, models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);

const ray = new Raycaster();
function firstHit(base, targets, x, z, sign) {
  const origin = new Vector3(x, sign, z).applyMatrix4(base.matrixWorld);
  ray.set(origin, new Vector3(0, -sign, 0).transformDirection(base.matrixWorld));
  return ray.intersectObjects(targets, false)[0]?.distance ?? Infinity;
}

function checkWindow(rig, body, label) {
  // Use the actual fully zoomed pose. Sample a disc inside the bevel so
  // decorative edges are allowed, but the body cannot mask the marker.
  rig.root.position.copy(rig.ads);
  rig.root.rotation.copy(rig.adsRot);
  rig.root.updateMatrixWorld(true);
  const pane = rig.aim.glass, radius = pane.geometry.parameters.radius;
  const eye = new Vector3(), point = new Vector3();
  for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) {
    if (x * x + y * y > 9) continue;
    point.set(x * radius * 0.19, y * radius * 0.19, 0).applyMatrix4(pane.matrixWorld);
    ray.set(eye, point.normalize());
    const hit = ray.intersectObjects(body, false)[0];
    assert(!hit, label + ' blocked at ' + [x, y] + ' by ' + hit?.object.name);
  }
}

let count = 0, windows = 0, trimGeometry;
for (const id of ids) {
  const def = WEAPONS[id];
  for (const optic of def.attachments.filter(name => ATTACHMENTS[name].slot === 'optic')) {
    const rig = view.getRig(new Weapon(id, { ...def.defaults, optic }, p));
    const base = rig.gun.getObjectByName('OpticBase'), label = id + '/' + optic;
    const trim = rig.gun.getObjectByName('AwmTrim');
    if (id === 'awm') {
      assert(trim?.isMesh && trim.visible && trim.material.visible, label + ' missing trim');
      trimGeometry ??= trim.geometry;
      assert.equal(trim.geometry, trimGeometry);
      assert(!rig.owned.has(trimGeometry), 'Shared trim would be disposed with one rig');
      rig.root.updateMatrixWorld(true);
      // Sample the height across both rectangular cutouts. A flat strip
      // along the bottom can touch the model while leaving both holes open.
      for (const x of [-0.018, 0, 0.018]) for (const z of [0.10, 0.37]) {
        const top = 1 - firstHit(rig.gun, [trim], x, z, 1) / rig.scale;
        const bottom = firstHit(rig.gun, [trim], x, z, -1) / rig.scale - 1;
        assert(top > 0.15 && bottom < 0.11, label + ' open cutout at ' + [x, z]);
      }
    } else assert(!trim, label + ' inherited AWM trim');
    if (optic === 'irons' || def.fixedOptic) {
      assert(!base, label + ' added an unnecessary mesh');
      continue;
    }
    assert(base?.isMesh && base.visible && base.material.visible, label + ' missing base');
    rig.root.updateMatrixWorld(true);
    const body = [], accessory = [];
    rig.gun.traverseVisible(o => {
      if (!o.isMesh || o === base || o.material.transparent || !o.material.visible) return;
      (rig.aim.optic.getObjectById(o.id) ? accessory : body).push(o);
    });
    // From below and above, measure whether the insert reaches each
    // actual surface at the same projected points across its footprint.
    const span = new Vector3(0, 1, 0).applyMatrix4(base.matrixWorld)
      .distanceTo(new Vector3(0, -1, 0).applyMatrix4(base.matrixWorld));
    for (const x of [-0.008, 0, 0.008]) for (const z of [-0.029, 0, 0.029]) {
      const top = firstHit(base, [base], x, z, 1) + firstHit(base, accessory, x, z, -1);
      const bottom = firstHit(base, [base], x, z, -1) + firstHit(base, body, x, z, 1);
      assert(top < span && bottom < span, label + ' gap at ' + x + ', ' + z);
    }
    if (rig.aim.glass) {
      checkWindow(rig, body, label);
      windows++;
    }
    count++;
  }
}
assert(count > 0);
assert(windows > 0);
console.log(count, 'optional models connected at all nine samples,', windows, 'clear windows');

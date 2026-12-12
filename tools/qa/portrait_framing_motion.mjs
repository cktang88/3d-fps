// Project the shipped rigs through a portrait inspection and back into zoom.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip, mouse, camera, key } = await inputFixture(ids);
const view = g.viewmodel.viewCam, models = new GunModels({});
for (const [id, mesh] of Object.entries(g.viewmodel.models.src)) models._prepGun(id, mesh);
function resize(aspect) {
  camera.aspect = view.aspect = aspect;
  camera.updateProjectionMatrix();
  view.updateProjectionMatrix();
}
function tick(n = 1) {
  while (n-- > 0) g.update(1 / 30);
  view.updateMatrixWorld(true);
}
const point = new Vector3();
resize(390 / 844);
for (const fov of [40, 52, 70]) {
  g.settings.viewmodelFov = fov;
  for (const [slot, id] of ids.entries()) {
    const w = equip(slot), rig = g.viewmodel.rig, label = id + ' at ' + fov + '°';
    const pivotX = () => point.copy(rig.aim.point).applyMatrix4(rig.root.matrixWorld).project(view).x;
    tick(30);
    const rest = pivotX();
    assert(rest > 0 && rest < 0.98, label + ' resting pivot cropped');
    assert(view.getEffectiveFOV() <= 90.001);
    w.inspect();
    assert.equal(w.state, 'inspect');
    for (let i = 0; i < 120 && w.state === 'inspect'; i++) {
      tick();
      const u = g.viewmodel.inspectT;
      if ((u >= 0.30 && u <= 0.45) || (u >= 0.65 && u <= 0.77)) {
        const tip = rig.muzzle.getWorldPosition(point).project(view);
        assert(tip.x > -0.95 && tip.x < 0, label + ' inspection left the frame');
      }
    }
    assert.equal(w.state, 'idle');
  }
}

// The narrower projection should return smoothly. Measure the projected
// image radius directly so a stale nominal FOV in the PiP pass fails here.
g.settings.viewmodelFov = 52;
const w = equip(ids.indexOf('vss')), rig = g.viewmodel.rig;
tick(30);
const restingZoom = view.zoom;
const hipProjection = camera.projectionMatrix.elements[5];
let samples = 0;
mouse(2, true);
for (let frame = 0; frame < 30; frame++) {
  const previous = view.zoom;
  tick();
  assert(view.zoom >= previous && view.zoom <= 1);
  if (w.adsT <= 0.16 || w.adsT >= 0.9) continue;
  const center = rig.aim.lens.getWorldPosition(point).applyMatrix4(view.matrixWorldInverse);
  const y = center.clone().applyMatrix4(view.projectionMatrix).y;
  center.y += rig.aim.lensRadius * rig.scale;
  const radius = center.applyMatrix4(view.projectionMatrix).y - y;
  const magnification = radius * g.viewmodel.scopeCam.projectionMatrix.elements[5] / hipProjection;
  assert(Math.abs(magnification - w.lensZoom()) < 0.001, 'portrait image scale drifted');
  samples++;
}
assert(samples > 0 && w.adsT === 1 && view.zoom === 1);
mouse(2, false);
tick(30);
assert.equal(view.zoom, restingZoom);
for (const aspect of [5 / 4, 4 / 3, 16 / 9]) {
  resize(aspect);
  tick();
  assert.equal(view.zoom, 1);
  assert.equal(view.fov, 52);
}
// The pivot can remain inside while the actual glass clips the right edge.
for (const [aspect, fov] of [[0.38, 70], [390 / 844, 70], [0.53, 70], [9 / 16, 70], [0.65, 70], [9 / 16, 40]]) {
  resize(aspect);
  g.settings.viewmodelFov = fov;
  tick(35);
  const lens = rig.aim.lens;
  key('KeyW', true);
  for (let frame = 0; frame < 30; frame++) {
    tick();
    for (let i = 1; i < lens.geometry.attributes.position.count; i++) {
      lens.getVertexPosition(i, point).applyMatrix4(lens.matrixWorld).project(view);
      assert(Math.max(Math.abs(point.x), Math.abs(point.y)) < 1, 'cropped glass at aspect ' + aspect);
    }
  }
  key('KeyW', false);
}
console.log('Portrait inspection passed on', ids.length, 'rigs and', samples, 'partial zoom samples.');

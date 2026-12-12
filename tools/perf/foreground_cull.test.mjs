import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as T from 'three';
import { cullRigidParts } from '../../src/render/ForegroundCull.js';

function part() {
  const mesh = new T.Mesh(new T.BoxGeometry(0.2, 0.08, 0.06), new T.MeshStandardMaterial());
  mesh.geometry.computeBoundingBox();
  mesh.frustumCulled = false;
  return mesh;
}

function project(camera, out = new T.Frustum()) {
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return out.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

// A plane rejects the entire box only when every corner is beyond it.
function visible(mesh, view) {
  const { min, max } = mesh.geometry.boundingBox;
  const corners = Array.from({ length: 8 }, (_, i) =>
    new T.Vector3(i & 1 ? min.x : max.x, i & 2 ? min.y : max.y, i & 4 ? min.z : max.z)
      .applyMatrix4(mesh.matrixWorld));
  return view.planes.every(p => corners.some(v => p.distanceToPoint(v) >= -0.001));
}

test('mirrored and sheared parts agree with all eight corners in each pass', () => {
  const mesh = part(), parent = new T.Group().add(mesh);
  mesh.geometry.translate(0.06, -0.07, 0.04);
  mesh.rotation.set(-0.37, 0.71, 0.4);
  parent.scale.set(-1.7, 0.5, 1.2);
  cullRigidParts(parent);
  assert.ok(mesh.frustumCulled);
  const cam = new T.PerspectiveCamera(52, 16 / 9, 0.06, 2);
  const light = new T.OrthographicCamera(-0.6, 0.6, 0.6, -0.6, 0.05, 4);
  light.position.set(0.8, 1, 0.2);
  light.lookAt(0, 0, -0.3);
  const view = new T.Frustum(), outcomes = new Set();
  for (let i = 0; i < 128; i++) {
    parent.rotation.set(i * 0.31, -i * 0.13, i * 0.19);
    parent.position.set(Math.sin(i), 0.7 * Math.cos(i * 0.47), 1.4 * Math.sin(i * 0.21) - 0.9);
    parent.updateMatrixWorld(true);
    cam.zoom = 1 + (i % 4) * 0.2;
    cam.setViewOffset(1280, 720, (i % 3) - 1, 0, 1280, 720);
    const pair = [cam, light].map(camera => {
      project(camera, view); // reuse the same Frustum with different planes
      const result = mesh.intersectsFrustum(view);
      assert.equal(result, visible(mesh, view), camera.type + ' pose ' + i);
      return Number(result);
    });
    outcomes.add(pair.join(''));
  }
  assert.deepEqual(outcomes, new Set(['00', '01', '10', '11']));
});

test('edge tolerance keeps grazing geometry and a replacement cannot inherit stale bounds', () => {
  const mesh = part(), view = project(new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 4));
  cullRigidParts(mesh);
  mesh.position.set(1.1005, 0, -1);
  mesh.updateMatrixWorld();
  assert.ok(mesh.intersectsFrustum(view));
  mesh.position.x += 0.002;
  mesh.updateMatrixWorld();
  assert.equal(mesh.intersectsFrustum(view), false);
  assert.ok(mesh.intersectsFrustum(new T.FrustumArray()));
  mesh.geometry = part().geometry.translate(-1, 0, 0);
  assert.ok(mesh.intersectsFrustum(view));
  mesh.geometry.boundingBox = null;
  assert.ok(mesh.intersectsFrustum(view));
});

test('deformed, specialized, unbounded and already culled meshes keep their original policy', () => {
  const base = part(), m = base.material, geo = base.geometry;
  const batch = new T.BatchedMesh(1, 24, 36, m);
  batch.geometry = geo;
  const skip = [new T.SkinnedMesh(geo, m), new T.InstancedMesh(geo, m, 1), batch];
  for (const o of skip) o.frustumCulled = false;
  for (const setup of [
    o => { o.geometry.morphAttributes.position = [geo.attributes.position]; },
    o => { o.morphTargetInfluences = [0]; },
    o => { o.material.transparent = true; },
    o => { o.material.displacementMap = new T.Texture(); },
    o => { o.customDepthMaterial = new T.MeshDepthMaterial(); },
    o => { o.material = new T.ShaderMaterial(); },
    o => { o.material = [m]; },
    o => { o.geometry.boundingBox = null; },
    o => { o.geometry.boundingBox.makeEmpty(); },
    o => { o.frustumCulled = true; o.intersectsFrustum = () => false; },
  ]) {
    const o = part();
    setup(o);
    skip.push(o);
  }
  const policies = skip.map(o => [o.frustumCulled, o.intersectsFrustum]);
  cullRigidParts(new T.Group().add(...skip));
  assert.deepEqual(skip.map(o => [o.frustumCulled, o.intersectsFrustum]), policies);
});

test('the mounted copy keeps the same bounds through real foreground detail swaps', async () => {
  const { inputFixture } = await import('../qa/input_fixture.mjs');
  const { installForegroundDetail } = await import('../../src/render/ForegroundDetail.js');
  const { GunModels } = await import('../../src/game/weapons/GunModels.js');
  const { g, equip } = await inputFixture(['m4']);
  const vm = g.viewmodel, src = vm.models.src.optics;
  GunModels.prototype._prepGun('optics', src);
  const data = await readFile(new URL('../../public/assets/models/foreground.bin', import.meta.url));
  assert.ok(installForegroundDetail(src, Uint8Array.from(data).buffer));
  equip();
  for (let i = 0; i < 70; i++) g.update(1 / 60);
  const { optic } = vm.rig.aim;
  const mesh = optic.getObjectsByProperty('isMesh', true).find(o => o.geometry.index?.count >= 30000);
  assert.ok(mesh?.frustumCulled);
  const full = mesh.geometry, source = src.getObjectByProperty('geometry', full);
  assert.ok(source && !source.frustumCulled);
  const camera = vm.viewCam, view = project(camera);
  const away = project(new T.PerspectiveCamera(52, 16 / 9, 0.01, 10).rotateY(Math.PI));
  vm.viewScene.updateMatrixWorld(true);
  for (const height of [269, 1080, 269]) {
    vm.viewScene.onBeforeRender({ shadowMap: {} }, vm.viewScene, camera, { height });
    assert.equal(mesh.geometry === full, height === 1080);
    assert.equal(mesh.geometry.boundingBox, full.boundingBox);
    assert.ok(mesh.intersectsFrustum(view));
    assert.equal(mesh.intersectsFrustum(away), false);
    assert.equal(source.geometry, full);
    assert.equal(source.frustumCulled, false);
  }
});

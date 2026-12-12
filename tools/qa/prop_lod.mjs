// Exercise the live batched prop geometry and camera changes without a GL context.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadDepot } from './depot_fixture.mjs';
import { consolidateStaticShadows, lodErrors } from '../../src/render/Lod.js';

const { level, renderer: { scene } } = await loadDepot();
const casters = consolidateStaticShadows(level.group);
const cutouts = casters.filter(o => o.name === 'cutoutShadowCaster');
assert(cutouts.length && cutouts.every(o => o.material.alphaTest && o.geometry.attributes.uv));
level.prepareDrawRanges();
scene.updateMatrixWorld(true);
const normal = new THREE.PerspectiveCamera(65, 16 / 9, 0.05, 1000);
const scope = new THREE.PerspectiveCamera(8, 1, 0.05, 1000);
const renderer = { getRenderTarget: () => ({ height: 1080 }) };
const eye = new THREE.Vector3();
let full = 0, far = 0, reduced = 0;
for (const batch of level.propBatches) {
  const select = (camera, distance) => {
    camera.position.copy(eye);
    camera.position.z += distance;
    camera.updateMatrixWorld();
    batch.onBeforeRender(renderer, scene, camera, batch.geometry, batch.material);
    return batch.getGeometryIdAt(0);
  };
  const sphere = batch.getBoundingSphereAt(0, new THREE.Sphere()).applyMatrix4(batch.getMatrixAt(0, new THREE.Matrix4()));
  eye.copy(sphere.center);
  assert.equal(select(normal, 0), 0);
  const distant = select(normal, 100);
  const triangles = id => batch.getGeometryRangeAt(id).indexCount * batch.instanceCount / 3;
  full += triangles(0);
  far += triangles(distant);
  if (!distant) continue;
  reduced++;
  for (let id = 1; id <= distant; id++) {
    const { vertexStart, vertexCount, indexStart, indexCount } = batch.getGeometryRangeAt(id);
    assert(triangles(id) < triangles(id - 1) && indexCount % 3 === 0);
    const indices = batch.geometry.index.array.subarray(indexStart, indexStart + indexCount);
    assert(indices.every(i => i >= vertexStart && i < vertexStart + vertexCount), batch.name);
  }
  const mainLevel = select(normal, 30);
  const scoped = select(scope, 30);
  assert(scoped <= mainLevel, batch.name + ' lost detail when zoomed in');
  assert.equal(select(normal, 30), mainLevel);
  assert.equal(select(normal, 0), 0);
}
assert.deepEqual(lodErrors, []);
assert(reduced > 0 && far < full * 0.65);
console.log(`${reduced} batches simplify. All instances, full detail ${full} triangles, at 100 m ${far}.`);

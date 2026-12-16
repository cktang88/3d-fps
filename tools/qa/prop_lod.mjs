// Exercise the live batched prop geometry and camera changes without a GL context.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadDepot } from './depot_fixture.mjs';
import { consolidateStaticShadows, lodErrors } from '../../src/render/Lod.js';
import { propLevels, removeFoldedFaces } from '../../src/render/PropLod.js';

const { level, renderer: { scene } } = await loadDepot();
const casters = consolidateStaticShadows(level.group);
const cutouts = casters.filter(o => o.name === 'cutoutShadowCaster');
assert(cutouts.length && cutouts.every(o => o.material.alphaTest && o.geometry.attributes.uv));
level.prepareDrawRanges();
scene.updateMatrixWorld(true);
const normal = new THREE.PerspectiveCamera(65, 16 / 9, 0.05, 1000);
const scope = new THREE.PerspectiveCamera(8, 1, 0.05, 1000);
const height = 1080;
const renderer = { getRenderTarget: () => ({ height }) };
const focal = camera => height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
// Level.finalizeProps emits one batch per source part. Recover the production error estimates
// from those same meshes and check that each level matches the geometry actually batched.
const parts = Object.entries(level.propInst).flatMap(([key, list]) => list.length ? level.props[key].parts : []);
assert.equal(parts.length, level.propBatches.length);
let full = 0, far = 0, reduced = 0, instances = 0, maxPixels = 0;
for (const [b, batch] of level.propBatches.entries()) {
  const { geo, mat } = parts[b];
  assert.equal(batch.material, mat, batch.name);
  const levels = propLevels(geo, mat);
  const span = Math.max(...geo.boundingBox.getSize(new THREE.Vector3()).toArray());
  const triangles = id => batch.getGeometryRangeAt(id).indexCount / 3;
  for (const [id, { geo: mesh, error }] of levels.entries()) {
    const { vertexStart, vertexCount, indexStart, indexCount } = batch.getGeometryRangeAt(id);
    assert.equal(indexCount, mesh.index.count, batch.name);
    if (mat.side === THREE.DoubleSide && (id || mesh.userData.lodOf)) {
      const index = mesh.index;
      removeFoldedFaces(mesh);
      assert.equal(mesh.index, index, batch.name + ' still has folded faces at LOD ' + id);
    }
    if (!id) continue;
    // A single surviving reduction can be either budget. With both, the first is the finer one.
    const cap = id === 1 && levels.length === 3 ? Math.min(0.010, span * 0.012) : Math.min(0.024, span * 0.030);
    assert(error > 0 && error <= cap + 1e-7, `${batch.name} LOD ${id}: ${error} m outside (0, ${cap}]`);
    assert(triangles(id) < triangles(id - 1) && indexCount % 3 === 0);
    const indices = batch.geometry.index.array.subarray(indexStart, indexStart + indexCount);
    assert(indices.every(i => i >= vertexStart && i < vertexStart + vertexCount), batch.name);
  }
  let simplified = false;
  for (let i = 0; i < batch.instanceCount; i++) {
    const matrix = batch.getMatrixAt(i, new THREE.Matrix4()).premultiply(batch.matrixWorld);
    const sphere = batch.getBoundingSphereAt(0, new THREE.Sphere()).applyMatrix4(matrix);
    const scale = matrix.getMaxScaleOnAxis();
    const pixelDistance = (id, camera) => levels[id].error * scale * focal(camera);
    const select = (camera, distance) => {
      camera.position.copy(sphere.center);
      camera.position.z += distance;
      camera.updateMatrixWorld();
      batch.onBeforeRender(renderer, scene, camera, batch.geometry, batch.material);
      const id = batch.getGeometryIdAt(i);
      if (id) {
        const nearest = sphere.distanceToPoint(camera.position);
        const pixels = pixelDistance(id, camera) / nearest;
        assert(nearest > 0 && pixels <= 1 + 1e-6, `${batch.name}[${i}] LOD ${id}: ${pixels} px`);
        maxPixels = Math.max(maxPixels, pixels);
      }
      return id;
    };
    assert.equal(select(normal, 0), 0);
    const distant = select(normal, 100);
    instances++;
    full += triangles(0);
    far += triangles(distant);
    if (!distant) continue;
    simplified = true;
    // Approach the one-pixel threshold from far away, then reverse through the 12% dead band.
    const limit = pixelDistance(1, normal);
    assert(select(normal, sphere.radius + limit * 1.01) > 0);
    assert.equal(select(normal, sphere.radius + limit * 0.99), 0);
    assert.equal(select(normal, sphere.radius + limit * 1.01), 0);
    assert(select(normal, sphere.radius + limit * 1.13) > 0);
    const mainLevel = select(normal, 30);
    assert(select(scope, 30) <= mainLevel, batch.name + ' lost detail when zoomed in');
    assert.equal(select(normal, 30), mainLevel);
    assert.equal(select(normal, 0), 0);
  }
  if (simplified) reduced++;
}
assert.deepEqual(lodErrors, []);
assert(reduced > 0 && far < full * 0.65);
console.log(`${reduced} batches simplify. ${instances} instances, full detail ${full} triangles, at 100 m ${far}. Largest sampled projected error: ${maxPixels.toFixed(3)} px.`);

// node tools/qa/static_batch.mjs — check static draw ranges with real depot meshes, without WebGL.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { loadDepot } from './depot_fixture.mjs';

const { level, renderer } = await loadDepot();
consolidateStaticShadows(level.group);
const batches = level.staticBatches.filter(({ mesh }) => !mesh.castShadow);
const signature = (index) => Array.from({ length: index.count / 3 }, (_, i) =>
  index.array.subarray(3 * i, 3 * i + 3).join(',')).sort();
const original = batches.map(({ mesh }) => signature(mesh.geometry.index));
level.prepareDrawRanges();
batches.forEach(({ mesh }, i) => {
  // Reordering may move triangles but must preserve winding and multiplicity.
  assert.deepEqual(signature(mesh.geometry.index), original[i], 'Changed triangles in ' + mesh.name);
});

const clip = new THREE.Matrix4(), view = new THREE.Frustum();
const box = new THREE.Box3(), vertex = new THREE.Vector3();
let checked = 0;
function draw(camera) {
  camera.updateMatrixWorld();
  view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let before = 0, after = 0, culled = 0, trimmed = 0;
  for (const { mesh } of batches) {
    if (!view.intersectsObject(mesh)) continue; // Three's original whole-mesh test
    const { geometry: g, material } = mesh;
    const { index, attributes: { position } } = g;
    const version = index.version;
    before += index.count / 3;
    let start = 0, end = 0;
    if (mesh.intersectsFrustum(view)) {
      mesh.onBeforeRender(null, renderer.scene, camera, g, material);
      start = g.drawRange.start;
      end = Math.min(index.count, start + g.drawRange.count);
      assert(start >= 0 && start < end && start % 3 === 0 && end % 3 === 0, 'Invalid draw range in ' + mesh.name);
      if (end - start < index.count) trimmed++;
      after += (end - start) / 3;
      mesh.onAfterRender(null, renderer.scene, camera, g, material);
    } else culled++;
    assert.deepEqual(g.drawRange, { start: 0, count: Infinity }, 'Stale draw range in ' + mesh.name);
    assert(g.index === index && index.version === version, 'Index upload during draw in ' + mesh.name);

    // Independent of tile membership, test the actual bounds of every omitted triangle.
    for (let i = 0; i < index.count; i += 3) {
      if (i >= start && i < end) continue;
      box.makeEmpty();
      for (let j = i; j < i + 3; j++) {
        box.expandByPoint(vertex.fromBufferAttribute(position, index.getX(j)).applyMatrix4(mesh.matrixWorld));
      }
      assert(!view.intersectsBox(box), `Missing visible triangle ${i / 3} in ${mesh.name}`);
      checked++;
    }
  }
  assert(after > 0 && after < before && trimmed && culled, 'Expected both full and partial batch rejection');
  return { before, after, culled, trimmed };
}

const main = new THREE.PerspectiveCamera(67.67, 16 / 9, 0.05, 1500);
const zoom = new THREE.PerspectiveCamera(10, 1, 0.1, 900);
for (const camera of [main, zoom]) {
  camera.position.set(0, 1.65, 20);
  camera.rotation.set(0.02, 0.3, 0, 'YXZ');
}
const wide = draw(main), narrow = draw(zoom);
assert(narrow.after < wide.after, 'Zoomed camera did not narrow the drawing');
assert.deepEqual(draw(main), wide, 'Zoom changed the next main pass');
main.position.set(2, 1.65, -8);
main.rotation.set(0.06, 2.68, 0, 'YXZ');
const sun = draw(main);
const summary = (r) => `${r.before} → ${r.after}`;
console.log(`${batches.length} batches. Triangles in main ${summary(wide)}, zoom ${summary(narrow)}, sun ${summary(sun)}. Checked ${checked} omitted triangles.`);

// node --test tools/perf/merged_shadow.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { addMergedShadowProxy, lodReady, SHADOW_PROXY_LAYER } from '../../src/render/Lod.js';

for (const skinned of [false, true]) test('merged ' + (skinned ? 'animated' : 'rigid') + ' shadow keeps the original triangles and bounds', async () => {
  await lodReady;
  const root = new THREE.Group(), material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  const joints = [new THREE.Bone(), new THREE.Bone()];
  root.add(...joints);
  const skeleton = new THREE.Skeleton(joints);
  const parts = [0, 1].map(offset => {
    const g = new THREE.BufferGeometry();
    // Interleaved position, unused padding, and a distant vertex omitted by the index.
    const data = new THREE.InterleavedBuffer(new Float32Array([
      0, offset, 0, 42, 100, offset, 0, 42, 1, offset, 0, 42, 0, offset, 1, 42,
    ]), 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
    g.setIndex([2, 3, 0, 0, 3, 2]);
    const mesh = skinned ? new THREE.SkinnedMesh(g, material) : new THREE.Mesh(g, material);
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute([1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0], 4));
      g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute([255, 0, 0, 0, 255, 0, 0, 0, 127, 128, 0, 0, 0, 255, 0, 0], 4, true));
      mesh.bind(skeleton);
    } else mesh.position.z = 5 * offset;
    mesh.castShadow = true;
    root.add(mesh);
    return mesh;
  });
  const proxy = addMergedShadowProxy(root, 100);
  assert.ok(proxy.castShadow && proxy.layers.mask === 1 << SHADOW_PROXY_LAYER);
  assert.equal(proxy.material.side, THREE.DoubleSide);
  assert.ok(parts.every(m => m.visible && !m.castShadow && m.material === material));
  const g = proxy.geometry;
  assert.equal(g.index.count, 12);
  assert.equal(g.attributes.position.count, 6);
  assert.equal(g.boundingBox.max.x, 100);
  assert.ok(g.boundingSphere.radius >= 50);
  if (skinned) {
    assert.ok(proxy.skeleton === skeleton);
    assert.equal(g.attributes.skinIndex.count, 6);
    assert.equal(g.attributes.skinWeight.count, 6);
  }

  const src = new THREE.Vector3(), got = new THREE.Vector3();
  for (const angle of [0, 0.73]) {
    joints[1].rotation.y = angle;
    root.updateMatrixWorld(true);
    let at = 0;
    for (const m of parts) {
      assert.deepEqual([...m.geometry.index.array], [2, 3, 0, 0, 3, 2]);
      for (const i of m.geometry.index.array) {
        m.getVertexPosition(i, src).applyMatrix4(m.matrixWorld);
        proxy.getVertexPosition(g.index.array[at++], got).applyMatrix4(proxy.matrixWorld);
        assert.ok(got.distanceTo(src) < 1e-6, 'indexed vertex changed after merging');
      }
    }
  }
});

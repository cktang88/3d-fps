import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DetailLayer } from '../../src/world/DetailLayer.js';

test('detail batches preserve indexed, non-indexed and custom vertex colors in world coordinates', () => {
  const group = new THREE.Group();
  const d = new DetailLayer({ group, mats: { get: () => ({}), applyUnify() {} } });
  const color = new THREE.Color(0.5,0.25,1);
  d.box(0,1,2, 1,2,3, color,'metal',0.05);
  const post = d.rod([2,0,1], [2,3,1], 0.4, 0xcccccc);
  d.pipe([[0,0,0],[1,1,1],[0,2,2]], 0.06, color);
  d.bolt(1,2,3,0.1,color);
  const g = new THREE.PlaneGeometry(1,2);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(.5), 3));
  d.add(g, color,'light');
  d.finish();
  assert.equal(group.children.length, 2);
  assert.equal(post.boundingBox.max.y, 3);
  assert.equal(group.children[1].geometry.attributes.color.getX(0), 0.25);
  for (const mesh of group.children) {
    const geo = mesh.geometry;
    for (const attr of Object.values(geo.attributes)) assert(attr.array.every(Number.isFinite));
    assert(geo.index.array.every(i => i < geo.attributes.position.count));
    assert.equal(geo.index.count % 3, 0);
    assert(!mesh.castShadow);
    assert.equal(mesh.receiveShadow, mesh.name !== 'detail-light');
  }
});

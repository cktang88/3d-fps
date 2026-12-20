// node --test tools/perf/merged_shadow.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { BotOcclusion } from '../../src/render/Occlusion.js';
import * as THREE from 'three';
import { compactVertices } from '../../src/render/CompactVertices.js';
import { addMergedShadowProxy, lodReady, rigidLodTemplate, SHADOW_PROXY_LAYER } from '../../src/render/Lod.js';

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

test('rigid batches compact visible vertices without moving shading or shadow bounds', async () => {
  await lodReady;
  const src = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  const g = new THREE.BufferGeometry();
  const data = new THREE.InterleavedBuffer(new Float32Array([
    0, 0, 0, 42, 100, 0, 0, 42, 1, 0, 0, 42, 0, 0, 1, 42,
  ]), 4);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
  g.setAttribute('normal', new THREE.Int8BufferAttribute([127, 54, 0, 0, 0, 0, 127, 0, 0, 0, 127, 0], 3, true));
  g.setAttribute('tangent', new THREE.Float32BufferAttribute([1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1], 4));
  g.setAttribute('uv', new THREE.Uint8BufferAttribute([254, 127, 0, 0, 128, 64, 32, 0], 2, true));
  g.setIndex([2, 3, 0, 0, 3, 2]);
  const a = new THREE.Mesh(g, mat), b = new THREE.Mesh(g, mat);
  b.position.y = 2;
  b.rotation.y = Math.PI / 3;
  b.scale.set(1.2, 2, 0.5);
  const other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  src.add(a, b, other);
  src.updateMatrixWorld(true);
  const template = rigidLodTemplate(src, 100, 0.01, null, 100);
  const copy = template.clone(true), proxy = copy.getObjectByName('shadowProxy');
  const mesh = copy.getObjectByName('lodMerged_'), geo = mesh.geometry;
  assert(mesh.visible && !mesh.castShadow && mesh.material === mat && proxy.castShadow);
  const source = template.getObjectByName('shadowProxy');
  assert(proxy.geometry === source.geometry && proxy.material === source.material);
  // Match construction of a single caster, including its effect on seeded replay.
  const random = Math.random;
  let calls = 0;
  try {
    Math.random = () => { calls++; return random(); };
    new THREE.Mesh(source.geometry, source.material);
    const expected = calls;
    calls = 0;
    source.clone();
    assert.equal(calls, expected);
  } finally { Math.random = random; }
  assert(geo === template.getObjectByName('lodMerged_').geometry);
  assert.equal(geo.attributes.position.count, 6);
  assert.equal(geo.index.count, 12);
  for (const bounds of [geo, proxy.geometry]) assert(bounds.boundingBox.max.x === 100);
  let at = 0;
  const value = (attr, i) => new THREE.Vector3().fromBufferAttribute(attr, i);
  for (const part of [a, b]) for (const i of g.index.array) {
    const j = geo.index.array[at++], from = g.attributes, to = geo.attributes;
    const normal = new THREE.Matrix3().getNormalMatrix(part.matrixWorld);
    assert(value(to.position, j).distanceTo(value(from.position, i).applyMatrix4(part.matrixWorld)) < 1e-6);
    assert(value(to.normal, j).distanceTo(value(from.normal, i).applyNormalMatrix(normal)) < 1e-6);
    assert(value(to.tangent, j).distanceTo(value(from.tangent, i).transformDirection(part.matrixWorld)) < 1e-6);
    assert.equal(to.tangent.getW(j), from.tangent.getW(i));
    assert.equal(to.uv.getX(j), Math.fround(from.uv.getX(i)));
    assert.equal(to.uv.getY(j), Math.fround(from.uv.getY(i)));
  }
  assert.equal(g.attributes.position.count, 4);
  assert.deepEqual([...g.index.array], [2, 3, 0, 0, 3, 2]);
});

test('shadow indexing preserves signed zero, every skin influence and element order', () => {
  const g = new THREE.BufferGeometry();
  const n = 180, attr = (size, f) => new THREE.Float32BufferAttribute(
    Array.from({length:n}, (_,i) => f(i % 6)).flat(),size);
  g.setAttribute('position', attr(3,i => [i===4 ? -0 : 0,1,0]));
  g.setAttribute('skinIndex', attr(4,i => [i===1 ? 1 : 0,2,0,0]));
  g.setAttribute('skinWeight', attr(4,i => i===2 ? [.5,.5,0,0] : [.25,.75,0,0]));
  g.setIndex(Array.from({length:n},(_,i) => (i * 7) % n));
  const expand = () => Object.values(g.attributes).map(a => {
    const data = new Uint32Array(a.array.buffer);
    return Array.from(g.index.array,i=>data.slice(i*a.itemSize,(i+1)*a.itemSize));
  });
  const before = expand();
  compactVertices(g);
  assert.equal(g.attributes.position.count,4);
  assert.deepEqual(expand(),before);
});

test('a lone opaque prop gets a shared local caster without losing its visible detail', async () => {
  await lodReady;
  function model(options = {}) {
    const root = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1,2,28,30), new THREE.MeshStandardMaterial(options));
    mesh.name = 'carried';
    mesh.rotation.x = .49;
    mesh.position.set(2,3,-1);
    root.add(mesh);
    return rigidLodTemplate(root, 10000, .006, null, 100);
  }
  const template = model(), instance = template.clone(true);
  const visible = instance.getObjectByName('carried'), depth = instance.getObjectByName('shadowProxy');
  assert.equal(visible.geometry.index.count, 28*30*6);
  assert.equal(depth.parent, visible);
  assert.equal(depth.geometry, template.getObjectByName('shadowProxy').geometry);
  assert.equal(depth.layers.mask, 1 << SHADOW_PROXY_LAYER);
  assert(depth.castShadow && !visible.castShadow);
  assert.deepEqual(Object.keys(depth.geometry.attributes),['position']);
  assert.equal(depth.geometry.index.count, visible.geometry.index.count);
  visible.rotation.y = .45;
  instance.updateMatrixWorld(true);
  assert(depth.matrixWorld.equals(visible.matrixWorld));
  const occlusion = new BotOcclusion({}), bot = { model: {root:instance} };
  occlusion._setHidden(bot,true);
  const draws = [];
  instance.traverseVisible(o => { if (o.isMesh && o.layers.mask) draws.push(o); });
  assert.deepEqual(draws,[depth]);
  occlusion._setHidden(bot,false);
  assert.equal(visible.layers.mask,1);
  assert.equal(visible.visible,true);
  for (const options of [{alphaTest:.1}, {transparent:true}, {shadowSide:THREE.DoubleSide}]) {
    const masked = model(options);
    assert.equal(masked.getObjectByName('shadowProxy'),undefined);
    assert.equal(masked.getObjectByName('carried').castShadow,true);
  }
});

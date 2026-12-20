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

test('shared vertices split at chart edges and slanted faces never collapse to a line', () => {
  const group = new THREE.Group();
  const d = new DetailLayer({ group, mats: { get: () => ({}), applyUnify() {} } });
  const g = new THREE.BufferGeometry();
  // The last face contains the null direction of the old oblique projection.
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0, 1,0,0, 0,1,0, 0,0,1, -0.63,0.74,1,
  ], 3));
  g.setIndex([0,1,2, 0,3,1, 0,2,3, 0,1,4]);
  d.add(g, 0xffffff, 'paint');
  d.finish();
  const { index, attributes: { position, uv } } = group.children[0].geometry;
  assert.equal(index.count, 12);
  assert(position.count > 5);
  for (let j = 0; j < index.count; j += 3) {
    const ids = [0,1,2].map(i => index.getX(i+j));
    const [a,b,c] = ids.map(i => new THREE.Vector3().fromBufferAttribute(position, i));
    const [u,v,w] = ids.map(i => new THREE.Vector2().fromBufferAttribute(uv, i));
    const world = b.sub(a).cross(c.sub(a)).length();
    const atlas = Math.abs(v.sub(u).cross(w.sub(u))) * 1.34 ** 2;
    assert(atlas > world * 0.577 && atlas <= world + 1e-6);
  }
});

test('material finishes share aligned color, normal and roughness scans with independent relief', async () => {
  const { Materials } = await import('../../src/world/Materials.js');
  const { detailMaterial } = await import('../../src/world/DetailLayer.js');
  const maps = new Map();
  const mats = { applyUnify: Materials.prototype.applyUnify, get(name) {
    if (!maps.has(name)) maps.set(name, {
      map: new THREE.Texture(), normalMap: new THREE.Texture(), roughnessMap: new THREE.Texture(),
    });
    return maps.get(name);
  } };
  const scales = new Set();
  for (const kind of ['paint','metal','stone','wood']) {
    const m = detailMaterial({mats}, kind);
    const src = [...maps.values()].find(s => s.map === m.map);
    assert(src && m.roughnessMap === src.roughnessMap && m.normalMap === src.normalMap);
    if (kind==='paint') {
      assert.equal(src,maps.get('metalPainted'));
      assert.equal(m.userData.unify.scanMean,.156);
      const roughness=m.userData.unify.rmin + (1-m.userData.unify.rmin)*.134*m.roughness;
      assert(roughness>.49 && roughness<.62);
    }
    scales.add(m.normalScale.x);
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    m.onBeforeCompile(shader);
    assert(shader.uniforms.uUni2.value.w > 0);
    assert.match(shader.fragmentShader, /grainLuma/);
    assert(!shader.fragmentShader.includes('#include <map_fragment>'));
  }
  assert.equal(scales.size, 4);
});

test('indexed bevels and compact caps retain every original corner and normal', async () => {
  const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
  const group = new THREE.Group();
  const d = new DetailLayer({group, mats:{ get: () => ({}), applyUnify() {} }});
  const box = d.box(0,0,0, 1,2,3, 0xffffff,'metal',0.14);
  const rod = d.rod([0,-1,0], [0,1,0], 0.15, 0xffffff,'metal', 8, 0.08);
  for (const [part, ref] of [[box,new RoundedBoxGeometry(1,2,3,1,0.14)],
    [rod,new THREE.CylinderGeometry(0.08,0.15,2,8)]]) {
    const original = ref.index ? ref.toNonIndexed() : ref;
    assert.equal(part.index.count, original.attributes.position.count);
    for (const key of ['position','normal']) {
      const expected = original.attributes[key].array;
      const actual = part.toNonIndexed().attributes[key].array;
      assert(actual.every((n,i) => Math.abs(n-expected[i]) < 1e-6));
    }
  }
  d.finish();
  const g = group.children[0].geometry;
  assert(g.attributes.normal.normalized);
  assert(g.attributes.color.isFloat16BufferAttribute);
  assert(g.attributes.position.count < 200);
});

test('plain boxes keep independent transforms, standard winding and normals without unused UVs', () => {
  const d = new DetailLayer({});
  const make = () => d.box(1.7, -3.2, 0.53, 0.33, 1.1, 7, 0xffffff, 'paint', 0, 0.6, 0.2, 1.8);
  const first = make();
  first.rotateX(1).translate(20, 20, 20);
  const second = make();
  const expected = new THREE.BoxGeometry(0.33, 1.1, 7)
    .rotateZ(1.8).rotateX(0.2).rotateY(0.6).translate(1.7, -3.2, 0.53);
  for (const key of ['position', 'normal']) {
    assert.deepEqual(second.attributes[key].array, expected.attributes[key].array);
  }
  assert.deepEqual(second.index.array, expected.index.array);
  assert.equal(second.attributes.uv, undefined);
});

test('authored UVs preserve plank grain without changing neighbouring projected parts', () => {
  const group = new THREE.Group();
  const d = new DetailLayer({ group, mats:{get:()=>({}),applyUnify(){}} });
  const plank = new THREE.PlaneGeometry(4,1);
  const authored = plank.attributes.uv;
  for (let i=0;i<authored.count;i++) authored.setXY(i, .15*authored.getY(i), 2*authored.getX(i));
  plank.userData.detailUV = true;
  d.add(plank.rotateX(-Math.PI/2),0xffffff,'wood');
  d.add(new THREE.PlaneGeometry(2,2).translate(7,3,0),0xffffff,'wood');
  d.finish();
  assert.equal(group.children.length,1);
  const {position,uv} = group.children[0].geometry.attributes;
  for(let i=0;i<position.count;i++) {
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
    assert.ok(Math.abs(uv.getX(i)-(x>4 ? x/1.72 : .15*(.5-z)))<1e-5);
    assert.ok(Math.abs(uv.getY(i)-(x>4 ? y/1.72 : 1+x*.5))<1e-5);
  }
});

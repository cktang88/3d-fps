import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BatchedMesh,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';
import { SHADOW_PROXY_LAYER, STATIC_SHADOW_LAYER } from '../../src/render/Lod.js';
import { scan } from './map_overlap.mjs';

const eyes = new Map([['front', new Vector3(0, 0, 3)]]);
const scene = (...meshes) => ({ group: new Group().add(...meshes), mats: { mats: {} } });
function panel(name, options) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 0, 1, 0], 3));
  return new Mesh(geometry, new MeshBasicMaterial({ name, ...options }));
}

test('coincident faces visible to the same eye conflict even with different finishes', () => {
  const a = panel('iron'),
    b = panel('wood');
  const level = scene(a, b);
  const [row] = scan(level, eyes);
  assert.deepEqual(row.slice(0, 3), [2, 'iron', 'wood']);
  assert.equal(row.at(-2), 'front');
  b.rotation.y = Math.PI;
  assert.equal(scan(level, eyes).length, 0);
  b.material.side = DoubleSide;
  assert.equal(scan(level, eyes).length, 1);
  b.material.polygonOffset = true;
  assert.equal(scan(level, eyes).length, 0);
});

test('safe joins and separated planes do not count as competing surfaces', () => {
  const a = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial());
  const b = a.clone();
  const level = scene(a, b);
  b.position.x = 2;
  assert.equal(scan(level).length, 0);
  b.position.set(0, 0, 0.01);
  assert.equal(scan(level).length, 0);
  b.position.set(1.5, 0, 0);
  assert.equal(
    scan(level).reduce((sum, [area]) => sum + area, 0),
    1,
  );
});

test('extended probes distinguish a partly covered seam from a buried one', () => {
  const cover = new Mesh(new PlaneGeometry(3, 3), new MeshBasicMaterial());
  cover.position.z = 1;
  const level = scene(panel('a'), panel('b'), cover);
  assert.equal(scan(level, eyes, true).length, 0);
  cover.scale.x = 0.1;
  assert.equal(scan(level, eyes).length, 0);
  const probes = scan(level, eyes, true);
  assert.equal(probes.length, 1);
  assert.ok(Math.abs(probes[0][3]) > 0.15, 'report the visible edge, not the hidden centre');
  cover.material.userData.windMargin = 0.8;
  assert.equal(scan(level, eyes).length, 1);
  delete cover.material.userData.windMargin;
  cover.material.alphaTest = 0.5;
  assert.equal(scan(level, eyes).length, 1);
});

test('world transforms, instance ranges and batch visibility are applied before clipping', () => {
  const { geometry, material } = panel('steel');
  const batch = new BatchedMesh(2, 6, 0, material);
  const g = batch.addGeometry(geometry);
  const a = batch.addInstance(g),
    b = batch.addInstance(g);
  batch.setVisibleAt(a, false);
  batch.setMatrixAt(b, new Matrix4().makeTranslation(4, 0, 0));
  batch.position.x = -4;
  const inst = new InstancedMesh(geometry, material, 1);
  inst.position.y = 3;
  inst.setMatrixAt(0, new Matrix4().makeTranslation(0, -3, 0));
  const level = scene(batch, inst);
  assert.equal(scan(level, eyes).length, 1);
  batch.setVisibleAt(b, false);
  assert.equal(scan(level, eyes).length, 0);
});

test('translated, rotated panels retain coplanarity across float32 rounding boundaries', () => {
  const plane = (width) =>
    new Mesh(new PlaneGeometry(width, 1).rotateY(0.24).translate(30, 1, 26), new MeshBasicMaterial());
  const a = plane(2),
    b = plane(1);
  const level = scene(a, b);
  assert.ok(scan(level).length > 0);
  b.position.z = 0.001;
  assert.equal(scan(level).length, 0);
});

test('alternate far indices and shadow-only proxies never compete with a camera draw', () => {
  const mesh = panel('tram');
  mesh.geometry.setIndex([0, 1, 2, 0, 1, 2]);
  mesh.userData.mainCount = 3;
  const proxy = panel('proxy'), caster = panel('caster');
  proxy.layers.set(SHADOW_PROXY_LAYER);
  caster.layers.set(STATIC_SHADOW_LAYER);
  const level = scene(mesh, proxy, caster);
  assert.deepEqual(scan(level, eyes), []);
  proxy.layers.enable(0);
  assert.equal(scan(level, eyes).length, 1);
});

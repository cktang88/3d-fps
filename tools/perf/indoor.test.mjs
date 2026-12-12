// node --test tools/perf/indoor.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Pvs } from '../../src/render/Pvs.js';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';
import { buildSidings } from '../../src/world/Sidings.js';
import { Weather } from '../../src/world/ambience/Weather.js';

const scene = new THREE.Scene(), game = { renderer: { scene } };
const materials = new Materials({});
const level = game.level = new Level(game, materials);
const north = new THREE.Vector3(0, 2, -5), south = new THREE.Vector3(0, 2, 15);
const road = new THREE.Vector3(0, 2, 5);

function masked(mat, p) {
  const { inMin, inMax } = mat.uniforms;
  return inMin.value.some((min, i) => new THREE.Box3(min, inMax.value[i]).containsPoint(p));
}

test('both hall wings share a draw and a visibility zone, with the road outside', () => {
  const mat = new THREE.MeshStandardMaterial();
  for (const p of [north, south, road]) {
    level.box(mat, p.x, p.y, p.z, 1, 1, 1, { collide: false, cast: false });
  }
  level.finalize();
  assert.equal(level.group.children.length, 2);
  const hall = level.group.children.find(o => o.userData.chunk === 'I3');
  assert.equal(hall.geometry.index.count, 72);

  const pvs = new Pvs(game);
  pvs.enabled = true;
  pvs._row = 0;
  pvs.rowBytes = 1;
  pvs._byKey = new Map([['I3', [0]], ['E', [1]]]);
  pvs.rows = Uint8Array.of(2);
  for (const p of [north, south, road]) {
    assert.equal(level.isIndoors(p), p !== road);
    assert.equal(pvs.visiblePoint(p), p === road);
  }
});

test('indoor light and particle masks cover all five volumes without shading the road', () => {
  level.applyInteriorOcclusion();
  const u = Materials.unify;
  assert.equal(u.indoorCount.value, 5);
  const weather = new Weather({ scene, game, quality: 1 });
  for (const [i, b] of level.indoorVolumes.entries()) {
    assert(u.indoorMin.value[i].equals(b.min) && u.indoorMax.value[i].equals(b.max));
    assert.deepEqual(u.indoorFill.value[i].toArray(), b.userData.fill);
    const [r, g, blue] = b.userData.fill;
    assert(r > g && g > blue && blue > 0);
  }
  for (const mat of [weather.rainMat, weather.moteMat, weather.emberMat, weather.splashMat]) {
    assert(masked(mat, north) && masked(mat, south) && !masked(mat, road));
  }
});

test('loading canopies only shelter the ground and air beneath them from rain', () => {
  const yard = new Level({ physics: { addStaticBox() {} } }, { get() {}, surface() {} });
  buildSidings(yard);
  assert.equal(yard.rainShelters.length, 4);
  const weather = new Weather({ scene, game: { level: yard }, quality: 1 });
  for (const box of yard.rainShelters) {
    const p = box.getCenter(new THREE.Vector3());
    assert(!yard.isIndoors(p));
    assert(!masked(weather.moteMat, p) && !masked(weather.emberMat, p));
    for (const mat of [weather.rainMat, weather.splashMat]) {
      assert(masked(mat, p) && masked(mat, p.clone().setY(0.025)));
      assert(!masked(mat, p.clone().setY(box.max.y + 0.5)));
      assert(!masked(mat, p.clone().setX(box.max.x + 0.5)));
    }
  }
});

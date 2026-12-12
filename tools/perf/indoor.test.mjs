// node --test tools/perf/indoor.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Pvs } from '../../src/render/Pvs.js';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';
import { buildSidings } from '../../src/world/Sidings.js';
import { buildYardWalkway } from '../../src/world/YardWalkway.js';
import { Weather } from '../../src/world/ambience/Weather.js';

const scene = new THREE.Scene(), game = { renderer: { scene } };
const materials = new Materials({});
const level = game.level = new Level(game, materials);
const north = new THREE.Vector3(0, 2, -5), south = new THREE.Vector3(0, 2, 15);
const road = new THREE.Vector3(0, 2, 5);

function masked(mat, p) {
  const { inMin, inMax, inRect, inTop } = mat.uniforms;
  if (p.y >= inTop.value) return false;
  return inMin.value.some((min, i) => {
    const box = new THREE.Box3(min, inMax.value[i]);
    if (!box.containsPoint(p)) return false;
    const rect = inRect?.value[i - (inMin.value.length - inRect.value.length)];
    if (!rect) return true;
    const d = p.clone().sub(box.getCenter(new THREE.Vector3()));
    return Math.abs(d.x * rect.x + d.z * rect.y) < rect.z && Math.abs(d.z * rect.x - d.x * rect.y) < rect.w;
  });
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

test('outdoor roofs stop rain and splashes without drying the open deck or road', () => {
  const yard = new Level({ physics: { addStaticBox() {}, addTrimesh() {} } }, { get() {}, surface() {} });
  for (const [x, z, angle] of [[26, -10], [34.5, -1], [41, 8], [25, -51.4, -0.04], [-2, 3, -0.85], [6, 16, -0.25]]) {
    yard.container(x, z, angle ?? Math.PI / 2, 'containerRed', 0, true);
  }
  yard.buildTowerTop(-48, -40, 4.2);
  buildYardWalkway(yard);
  buildSidings(yard);
  const weather = new Weather({ scene: new THREE.Scene(), game: { level: yard }, quality: 1 });
  const { rainMat, splashMat, moteMat, emberMat } = weather;
  const dry = [[34.5, 4.5, 0], [34.5, 1.7, 4], [34.5, 1.8, -1], [-48, 5.85, -40],
    [26, 1.8, -10], [41, 1.8, 8], [25, 1.8, -51.4], [-2, 1.8, 3], [0, 1.8, 5]];
  const wet = [[34.5, 4.5, 4], [34.5, 6, 0], [-48, 8, -40], [26, 3.1, -10],
    [0, 1.8, 1], [-4, 1.8, 5], [5, 1.8, 5], [28, 1.8, -10]];
  for (const coords of dry.concat(wet)) {
    const p = new THREE.Vector3(...coords);
    const sheltered = dry.includes(coords);
    assert.equal(masked(rainMat, p), sheltered, String(coords));
    if (p.y < 2) assert.equal(masked(splashMat, p.clone().setY(0.525)), sheltered, String(coords));
    assert(!yard.isIndoors(p) && !masked(moteMat, p) && !masked(emberMat, p));
  }
  // No duplicate test for the containers under the bridge and inside the hall.
  const u = rainMat.uniforms;
  assert.equal(u.inMin.value.length, 16);
  assert.equal(u.inRect.value.length, 2);
  assert.equal(u.inTop.value, Math.max(...u.inMax.value.map(v => v.y)));
  assert.equal(u.inRect, splashMat.uniforms.inRect);
  assert.equal(weather.rain.geometry.instanceCount * weather.rain.geometry.index.count / 3, 4400);
});

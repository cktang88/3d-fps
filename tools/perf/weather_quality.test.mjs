// node --test tools/perf/weather_quality.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Weather } from '../../src/world/ambience/Weather.js';

// In order: rain, motes, embers, splashes.
const expected = [
  [500, 150, 20, 0],
  [2200, 400, 40, 250],
  [4000, 700, 70, 450],
  [6000, 1000, 90, 650],
];

function fixture(quality) {
  const scene = new THREE.Scene();
  const game = { settings: { quality } };
  const weather = new Weather({ scene, game, quality });
  const ctx = {
    camera: new THREE.PerspectiveCamera(), wind: new THREE.Vector3(),
    light: { ambient: new THREE.Color(), sun: new THREE.Color(), sunDir: new THREE.Vector3(0, 1, 0) },
  };
  const meshes = [weather.rain, weather.motes, weather.embers, weather.splashes];
  const seeds = meshes.map(m => m.geometry.getAttribute('iSeed'));
  function check(q) {
    assert.deepEqual(meshes.map(m => m.geometry.instanceCount), expected[q]);
    assert.equal(scene.children.filter(m => m.geometry?.isInstancedBufferGeometry).length, 4);
    for (const [i, mesh] of meshes.entries()) {
      assert.equal(mesh.parent, scene);
      assert.equal(mesh.visible, expected[q][i] > 0);
      assert.equal(mesh.geometry.getAttribute('iSeed'), seeds[i]);
      assert.equal(seeds[i].version, 0);
      assert.ok(mesh.geometry.instanceCount <= seeds[i].count);
      if (mesh.visible) assert.equal(mesh.material.uniforms.time.value, weather.time);
    }
  }
  function change(q) {
    game.settings.quality = q;
    weather.update(1 / 60, ctx);
    check(q);
  }
  return { check, change };
}

test('weather uses the saved preset before the first frame', () => {
  for (const q of expected.keys()) fixture(q).check(q);
});

test('weather lowers and restores draw counts in one frame without reseeding or replacing buffers', () => {
  for (const start of expected.keys()) {
    const f = fixture(start);
    for (const q of [1, 0, 0, 3, 2, 1, 3, 0, start]) f.change(q);
  }
});

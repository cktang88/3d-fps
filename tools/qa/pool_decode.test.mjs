import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { POOL_DECODE, bakedLightsChunk } from '../../src/world/Materials.js';

// LightPool packs a baked lamp as a negative cutoff with its fitting radius
// above the decay. Materials outside the unify pass (glass) must still see an
// ordinary lamp, and unified materials must still see the packed sign.
test('every lit material decodes pooled baked lamps, and the bake chunk decodes them once', () => {
  const plain = THREE.ShaderChunk.lights_fragment_begin;
  assert.equal(plain.split(POOL_DECODE).length - 1, 1);
  const baked = bakedLightsChunk();
  assert.ok(!baked.includes(POOL_DECODE));
  assert.ok(baked.includes('bakedOnly = step( pointLight.distance, -1e-6 )'));
  // The decoding in GLSL terms, checked in JS for the packed values LightPool writes.
  const decode = (distance, decay) => distance < 0 ? [-distance, decay - 4 * Math.floor(decay * 0.25)] : [distance, decay];
  for (const [d, decay, radius] of [[9, 2, 0], [12, 2, 0.35], [6, 1, 3]]) {
    const steps = Math.min(60, Math.round(radius / 0.05));
    assert.deepEqual(decode(-d, decay + 4 * steps), [d, decay]);
    assert.deepEqual(decode(d, decay), [d, decay]);
  }
});

// Probe captures light the pool slots themselves (SceneProbes lightFace).
// They must encode baked lamps exactly as a game frame does.
test('probe captures and game frames encode a baked lamp the same way', async () => {
  const { LightPool, copyToSlot } = await import('../../src/render/LightPool.js');
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const lamp = new THREE.PointLight(0xffaa66, 3, 9, 2);
  lamp.userData.baked = true; lamp.userData.lampRadius = 0.35;
  scene.add(lamp);
  const pool = new LightPool(scene, camera, 1);
  pool.slots[0].src = lamp; pool.slots[0].fade = 1;
  pool._apply(0);
  const game = pool.slots[0].light, probe = new THREE.PointLight();
  copyToSlot(probe, lamp);
  assert.deepEqual([probe.distance, probe.decay, probe.intensity], [game.distance, game.decay, game.intensity]);
  assert.ok(probe.distance < 0);
  assert.equal(probe.decay, 2 + 4 * 7);
});

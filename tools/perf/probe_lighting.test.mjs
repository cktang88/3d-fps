// node --test tools/perf/probe_lighting.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { ViewModel } from '../../src/game/weapons/ViewModel.js';
import { LightPool } from '../../src/render/LightPool.js';

test('probe faces use the world light pool and shader keys while the glove follows local sources', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const game = { renderer: { scene, camera }, settings: { quality: 2 }, physics: { raycast: () => null } };
  const vm = Object.assign(Object.create(ViewModel.prototype), {
    game, viewScene: new THREE.Scene(), viewCam: new THREE.PerspectiveCamera(),
  });
  vm._buildLighting();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  wall.name = 'lvl_wall';
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  const sources = Array.from({ length: 13 }, () => new THREE.PointLight(0xffffff, 0, 12));
  const lamp = sources[0];
  lamp.position.set(0, 0, -2);
  lamp.color.set(0xff7733);
  lamp.intensity = 10;
  scene.add(wall, sun, new THREE.HemisphereLight(), ...sources);
  const pool = game.lightPool = new LightPool(scene, camera, 8);
  pool.adopt();
  vm._tagProbeLayer();

  // A different light count changes the actual WebGL program even with the same material.
  const hdr = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
  let target;
  const renderer = {
    getRenderTarget: () => target, shadowMap: { enabled: true, type: THREE.PCFShadowMap },
    state: { buffers: { depth: { getReversed: () => false } } },
  };
  const extensions = { has: () => false };
  const programs = WebGLPrograms(renderer, { get: () => null }, extensions, { precision: 'highp' },
    {}, { numPlanes: 0, numIntersection: 0 });
  function program(cam) {
    target = cam === camera ? hdr : vm.probeRT;
    assert(wall.layers.test(cam.layers));
    const lights = WebGLLights(extensions), visible = [];
    scene.traverseVisible(o => { if (o.isLight && o.layers.test(cam.layers)) visible.push(o); });
    assert.deepEqual(visible.filter(o => o.isPointLight).map(o => o.id), pool.slots.map(s => s.light.id));
    lights.setup(visible);
    const params = programs.getParameters(wall.material, lights.state, visible.filter(o => o.castShadow), scene, wall, []);
    return programs.getProgramCacheKey(params);
  }

  for (const n of [6, 4, 8, 6]) {
    pool.setActive(n);
    pool.update(1 / 60);
    vm._mirrorLocalLights(camera.position, 2.1); // force the periodic rescan
    const world = program(camera);
    for (const face of vm.probeCams) assert.equal(program(face), world);
    const copy = pool.slots.find(s => s.src === lamp).light;
    assert(copy.position.equals(lamp.position) && copy.color.equals(lamp.color));
    assert.equal(copy.intensity, lamp.intensity);
    assert(vm._lightCache.includes(lamp) && !vm._lightCache.includes(copy));
    assert(vm.vmLocal[0].color.equals(lamp.color) && vm.vmLocal[0].intensity > 0);
    assert.equal(vm.vmLocal[1].intensity, 0);
    lamp.intensity += 2;
  }

  // Borrow a full pool's last slot without changing the light count or
  // programs in either the world or the six probe faces.
  pool.setActive(2);
  const [, steady, pulse] = sources;
  steady.position.set(0, 0, -8);
  steady.intensity = 4;
  pool.update(1 / 60);
  assert(pool.slots[1].src === steady);
  const key = program(camera);
  pulse.userData.transient = true;
  pulse.position.set(0, 0, -3);
  for (const intensity of [100, 25, 0]) {
    pulse.intensity = intensity;
    pool.update(1 / 60);
    assert(pool.slots[0].src === lamp && pool.slots[1].src === (intensity ? pulse : steady));
    for (const cam of [camera, ...vm.probeCams]) assert.equal(program(cam), key);
  }
});

test('camera cuts light the new room on its first frame without a dark gap', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const oldRoom = new THREE.PointLight(0xffbb00, 8, 6);
  const newRoom = new THREE.PointLight(0xccccff, 11, 6);
  oldRoom.position.set(0, 1, -2);
  newRoom.position.set(30, 1, -2);
  scene.add(oldRoom, newRoom);
  const pool = new LightPool(scene, camera, 1);
  pool.adopt();
  pool.update(1 / 60);
  const slot = pool.slots[0];
  assert.equal(slot.src, oldRoom);
  camera.position.x = 30;
  camera.updateMatrixWorld();
  pool.update(1 / 60);
  assert.equal(slot.src, newRoom);
  assert.equal(slot.light.intensity, newRoom.intensity);
  assert.ok(slot.light.position.equals(newRoom.position));
  camera.position.x = 60;
  camera.updateMatrixWorld();
  pool.update(1 / 60);
  assert.equal(slot.light.intensity, 0);
});

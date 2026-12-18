// node tools/qa/explosion_motion.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Effects } from '../../src/render/Effects.js';
import { LightPool } from '../../src/render/LightPool.js';
import { blastTexture } from '../../src/render/BlastTexture.js';
import { AFTERMATH, hazeOpacity } from '../../src/render/Aftermath.js';

// Inspect the actual linear light and coverage of every tile, including the
// transparent gutter that keeps neighbouring flames from showing as seams.
const atlas = blastTexture();
assert.equal(blastTexture(), atlas);
const { data, width } = atlas.image;
const size = width / 2;
assert(atlas.generateMipmaps && data.byteLength <= 256 * 1024);
for (let tile = 0; tile < 4; tile++) {
  let hot = 0, fringe = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = 4 * ((y + (tile >> 1) * size) * width + x + tile % 2 * size);
    if (!x || !y || x === size - 1 || y === size - 1) assert.equal(data[i + 3], 0);
    const power = data[i] * data[i + 3] / 255 ** 2;
    if (power > 0.8) hot++;
    if (power > 0.01 && power < 0.35) fringe++;
  }
  assert(hot > 0 && hot < size ** 2 * 0.07 && fringe > 3 * hot, 'oversized core or missing wisps');
}

// Stub canvas drawing for the unrelated decal textures. Run the real instance
// pools, point lights, floor checks, swap-removal and per-frame attribute writes.
const gradient = () => ({ addColorStop() {} });
const context = {
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  createLinearGradient: gradient, createRadialGradient: gradient, putImageData() {}, fillRect() {},
};
globalThis.document = { createElement: () => ({ getContext: () => context }) };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
let casts = 0, seed, wall = null;
const physics = {
  raycast(o, dir, distance) {
    casts++;
    // Walls: an optional plane x = wall facing -x. Horizontal probes only.
    if (dir.y === 0) {
      if (wall === null || dir.x <= 1e-6) return null;
      const d = (wall - o.x) / dir.x;
      return d > distance ? null : { point: o.clone().addScaledVector(dir, d), normal: new THREE.Vector3(-1, 0, 0), distance: d };
    }
    assert.equal(dir.y, -1);
    return o.y > distance ? null : { point: new THREE.Vector3(o.x, 0, o.z), normal: new THREE.Vector3(0, 1, 0) };
  },
};
const fx = new Effects({ renderer: { scene }, physics, settings: { quality: 0 } });
// Saturate the Low preset. A pulse can temporarily displace the second
// lamp, while the first must remain assigned throughout the handoff.
camera.position.set(0, 1.62, 4);
camera.updateMatrixWorld();
const lamps = [-1, 1].map(x => {
  const lamp = new THREE.PointLight(0xdddddd, 4, 6);
  lamp.position.set(x, 1, -2);
  scene.add(lamp);
  return lamp;
});
const pool = fx.game.lightPool = new LightPool(scene, camera, 2);
pool.adopt();
pool.update(1 / 60);
const [steady, borrowed] = pool.slots;
const pools = [fx.smoke, fx.dust, fx.debris, fx.sparks, fx.fire, fx.flashes, fx.haze];
const objects = scene.children.length, origin = new THREE.Vector3(0, 0.07, 0);
const active = () => pools.reduce((n, sys) => n + sys.count, 0);
assert.equal(fx.fire.mat.uniforms.map.value, atlas);
assert.equal(fx.lights.length, 2);
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
for (const hz of [30, 60, 144, 240]) {
  seed = 26;
  assert(steady.src === lamps[0] && borrowed.src === lamps[1]);
  casts = 0;
  const light = fx.lights[fx.nextLight].light, marks = fx.decals.scorch.mesh.count;
  fx.explosion(origin);
  const particles = active();
  assert(particles <= 90 && pools.every(sys => sys.count > 0));
  assert.equal(fx.decals.scorch.mesh.count, marks + 1);
  assert.equal(fx.emitters.length, Math.min(6, fx.emitters.length));
  assert(light.intensity > 0 && light.intensity < 300);
  let peakArea = 0, peakHaze = 0, previous = light.intensity, lightEnergy = 0, coreEnergy = 0;
  for (let frame = 1; frame <= 19 * hz; frame++) {
    fx.update(1 / hz, camera);
    pool.update(1 / hz);
    assert(steady.src === lamps[0] && steady.light.intensity === lamps[0].intensity);
    if (frame === 1) assert(light.intensity > 0 && borrowed.src === light, 'missed first flash frame');
    if (light.intensity > 0) {
      assert(borrowed.src === light && borrowed.light.intensity === light.intensity);
      lightEnergy += borrowed.light.intensity / hz;
    } else {
      assert(borrowed.src === lamps[1] && borrowed.light.intensity === lamps[1].intensity, 'late lamp restore');
    }
    if (fx.flashes.count) coreEnergy += fx.flashes.geo.attributes.iCol.getW(0) / hz;
    assert(light.intensity <= previous);
    previous = light.intensity;
    let area = 0, haze = 0;
    for (const sys of pools) {
      assert.equal(sys.geo.instanceCount, sys.count);
      for (let i = 0; i < sys.count; i++) {
        const alpha = sys.geo.attributes.iCol.getW(i);
        assert(alpha >= 0 && alpha <= 1);
        if (sys === fx.haze) haze += sys.geo.attributes.iMisc.getX(i) ** 2;
        else area += sys.geo.attributes.iMisc.getX(i) ** 2;
        if (sys.collide[i]) assert(sys.geo.attributes.iPos.getY(i) >= 0);
      }
    }
    peakArea = Math.max(peakArea, area);
    peakHaze = Math.max(peakHaze, haze);
    // A frag's flame is gone in a tenth of a second; the flash sooner.
    if (frame === Math.ceil(hz * 0.2)) assert(!light.intensity && !fx.flashes.count && !fx.fire.count && fx.smoke.count);
    if (frame === hz / 2) {
      assert(!fx.fire.count && fx.smoke.count && fx.dust.count && fx.debris.count);
      // Smoke lifts through the dust layer and the skirt travels outward.
      assert(fx.smoke.geo.attributes.iPos.getY(0) > 1);
      assert(Math.hypot(fx.dust.geo.attributes.iPos.getX(0), fx.dust.geo.attributes.iPos.getZ(0)) > 1);
    }
    if (frame === Math.ceil(hz * 2.2)) assert(!fx.debris.count && fx.smoke.count && fx.haze.count);
    if (frame === Math.ceil(hz * 6.6)) {
      // The blast cloud has gone; the haze lingers, rising, the smoulder still wisps.
      assert(!fx.smoke.count && fx.haze.count >= AFTERMATH.haze && fx.emitters.length);
      for (let i = 0; i < AFTERMATH.haze; i++) assert(fx.haze.geo.attributes.iPos.getY(i) > 0.8);
    }
    if (frame === Math.ceil(hz * 10)) assert(!fx.emitters.length && fx.haze.count >= AFTERMATH.haze && !fx.dust.count);
  }
  assert.equal(casts, 1 + AFTERMATH.rays);
  assert.equal(active(), 0);
  assert(peakArea < 175, 'excess aggregate billboard area');
  assert(peakHaze < 300, 'excess haze billboard area');
  assert(Math.abs(lightEnergy - 210 * 0.12 / 2) < 1e-5, 'light exposure drift');
  assert(Math.abs(coreEnergy - 0.07 * 0.45) < 1e-5, 'core exposure drift');
  console.log(hz + ' Hz', particles, 'particles, peak area', peakArea.toFixed(1), 'haze', peakHaze.toFixed(1),
    'light integral', lightEnergy.toFixed(2), 'core exposure', (1000 * coreEnergy).toFixed(2), 'ms');
}

// The haze never thickens to the smoke grenade's hide threshold (Smoke.js
// HIDE = 0.5): bots see through it, as the player does.
for (let t = 0; t < 18; t += 0.05) assert(hazeOpacity(t) < 0.5, 'aftermath haze would hide a person at ' + t.toFixed(2) + ' s');

// A wall beside the blast takes a scorch sized by its distance.
wall = 1.2;
const before = fx.decals.scorch.mesh.count;
fx.explosion(origin);
assert(fx.decals.scorch.mesh.count >= before + 2, 'ground and wall scorches');
wall = null;
fx.reset();

const marks = fx.decals.scorch.mesh.count;
for (const y of [2.8, 20]) {
  fx.explosion(new THREE.Vector3(0, y, 0));
  assert(fx.fire.count && fx.smoke.count && !fx.dust.count);
  assert.equal(fx.decals.scorch.mesh.count, marks);
}
for (let i = 0; i < 48; i++) fx.explosion(origin);
fx.update(1 / 60, camera);
assert.equal(scene.children.length, objects);
assert(pools.every(sys => sys.count <= sys.max && sys.geo.instanceCount === sys.count));
for (let i = 0; i < 4; i++) fx.update(5, camera);
assert.equal(active(), 0);
assert(fx.emitters.length <= 6);
assert(fx.lights.every(({ light }) => !light.intensity));

// Rematches can interrupt the brightest frame. No previous transform may
// resurface when slot zero is reused, even if an older entry expired first.
const allPools = [...pools, fx.blood];
const resources = () => scene.children.flatMap(o => [
  o, o.geometry, o.material, o.material?.map, o.material?.normalMap,
  o.material?.uniforms?.map?.value, o.instanceMatrix,
]).filter(Boolean);
const original = resources();
let disposals = 0;
for (const resource of new Set(original)) resource.addEventListener?.('dispose', () => disposals++);
const normal = new THREE.Vector3(0, 1, 0);
for (let round = 0; round < 3; round++) {
  fx.explosion(origin);
  fx.blood.spawn({ x: 0, y: 1, z: 0 });
  fx.tracer(origin, new THREE.Vector3(4, 2, -10), 20);
  fx.flashLight(origin, 10, 0.1, { worldOnly: true });
  for (const decal of Object.values(fx.decals)) decal.add(origin, normal);
  fx.shells.spawn(normal, new THREE.Vector3());
  fx.shells.spawn(new THREE.Vector3(2, 1, 0), new THREE.Vector3());
  fx.shells.items[0].life = 12;
  fx.update(1 / 60, camera);
  pool.update(1 / 60);
  assert(allPools.every(sys => sys.count && sys.geo.instanceCount));
  assert(fx.tracerMesh.count && Object.values(fx.decals).every(d => d.mesh.count));
  assert.equal(fx.shells.mesh.count, 1);
  assert.equal(fx.shells.mesh.instanceMatrix.array[12], 2, 'surviving transform missing from the live range');
  assert(pool.slots.every(slot => slot.src.userData.transient));
  fx.reset();
  assert(allPools.every(sys => !sys.count && !sys.geo.instanceCount));
  assert(!fx.tracers.length && !fx.tracerMesh.count);
  assert(Object.values(fx.decals).every(d => !d.next && !d.mesh.count));
  assert(!fx.shells.next && !fx.shells.mesh.count && fx.shells.items.every(item => item === null));
  assert(!fx.nextLight && fx.lights.every(L => !L.life && !L.intensity && !L.light.intensity && !L.light.userData.vmIgnore));
  assert(pool.slots.every(slot => lamps.includes(slot.src) && slot.light.intensity === slot.src.intensity));
  fx.update(1 / 60, camera);
  assert(!active() && !fx.tracerMesh.count && !fx.shells.mesh.count);
  const current = resources();
  assert(current.length === original.length && current.every((obj, i) => obj === original[i]));
  assert.equal(disposals, 0);
}

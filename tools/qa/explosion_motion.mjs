// node tools/qa/explosion_motion.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Effects } from '../../src/render/Effects.js';
import { blastTexture } from '../../src/render/BlastTexture.js';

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
let casts = 0, seed;
const physics = {
  raycast(o, dir, distance) {
    casts++;
    assert.equal(dir.y, -1);
    return o.y > distance ? null : { point: new THREE.Vector3(o.x, 0, o.z), normal: new THREE.Vector3(0, 1, 0) };
  },
};
const fx = new Effects({ renderer: { scene }, physics, settings: { quality: 0 } });
const pools = [fx.smoke, fx.dust, fx.debris, fx.sparks, fx.fire, fx.flashes];
const objects = scene.children.length, origin = new THREE.Vector3(0, 0.07, 0);
const active = () => pools.reduce((n, sys) => n + sys.count, 0);
assert.equal(fx.fire.mat.uniforms.map.value, atlas);
assert.equal(fx.lights.length, 2);
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
for (const hz of [30, 60, 144, 240]) {
  seed = 26;
  casts = 0;
  const light = fx.lights[fx.nextLight].light, marks = fx.decals.scorch.mesh.count;
  fx.explosion(origin);
  const particles = active();
  assert(particles <= 90 && pools.every(sys => sys.count > 0));
  assert.equal(fx.decals.scorch.mesh.count, marks + 1);
  assert(light.intensity > 0 && light.intensity < 300);
  let peakArea = 0, previous = light.intensity;
  for (let frame = 1; frame <= 4.5 * hz; frame++) {
    fx.update(1 / hz, camera);
    assert(light.intensity <= previous);
    previous = light.intensity;
    let area = 0;
    for (const sys of pools) {
      assert.equal(sys.geo.instanceCount, sys.count);
      for (let i = 0; i < sys.count; i++) {
        const alpha = sys.aCol.array[i * 4 + 3];
        assert(alpha >= 0 && alpha <= 1);
        area += sys.aMisc.array[i * 3] ** 2;
        if (sys.collide[i]) assert(sys.aPos.array[i * 3 + 1] >= 0);
      }
    }
    peakArea = Math.max(peakArea, area);
    if (frame === Math.ceil(hz * 0.2)) assert(!light.intensity && !fx.flashes.count && fx.fire.count);
    if (frame === hz / 2) {
      assert(!fx.fire.count && fx.smoke.count && fx.dust.count && fx.debris.count);
      // Smoke lifts through the dust layer and the skirt travels outward.
      assert(fx.smoke.aPos.array[1] > 1);
      assert(Math.hypot(fx.dust.aPos.array[0], fx.dust.aPos.array[2]) > 1);
    }
    if (frame === Math.ceil(hz * 2.2)) assert(active() === fx.smoke.count && active() > 0);
  }
  assert.equal(casts, 1);
  assert.equal(active(), 0);
  assert(peakArea < 175, 'excess aggregate billboard area');
  console.log(hz + ' Hz', particles, 'particles, peak sum of squared billboard sizes', peakArea.toFixed(1));
}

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
fx.update(5, camera);
assert.equal(active(), 0);
assert(fx.lights.every(({ light }) => !light.intensity));

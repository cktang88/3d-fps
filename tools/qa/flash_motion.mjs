// node tools/qa/flash_motion.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Effects } from '../../src/render/Effects.js';
import { muzzleFlashAtlas, muzzleSideTex } from '../../src/render/ProcTex.js';
import { inputFixture } from './input_fixture.mjs';

// No DOM, GPU or image fixtures needed. Inspect exactly what the renderer uploads.
const start = performance.now();
const atlas = muzzleFlashAtlas(), strip = muzzleSideTex();
const bakeMs = performance.now() - start;
assert.equal(muzzleFlashAtlas(), atlas);
assert.equal(muzzleSideTex(), strip);
const bytes = atlas.image.data.byteLength + strip.image.data.byteLength;
assert(bytes < 1024 * 1024);
for (const map of [atlas, strip]) {
  assert(map.generateMipmaps);
  const { data, width, height } = map.image;
  const n = map === atlas ? 2 : 1, w = width / n, h = height / n;
  for (let tile = 0; tile < n * n; tile++) {
    const ox = tile % n * w, oy = Math.floor(tile / n) * h;
    let hot = 0, faint = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = 4 * (ox + x + (oy + y) * width);
      const power = data[p] * data[p + 3] / 255 ** 2;
      if (!x || !y || x === w - 1 || y === h - 1) assert.equal(power, 0, 'visible card seam');
      if (power > 0.7) hot++;
      if (power > 0.01 && power < 0.3) faint++;
    }
    assert(hot > 0 && hot < w * h * 0.03 && faint > hot * 7, 'missing wisps or oversized core');
  }
}

const { g, equip, mouse } = await inputFixture(['m4', 'vss', 'scar', 'awm', 'ak']);
const view = g.viewmodel, burst = view.flash;
equip();
for (let i = 0; i < 90; i++) g.update(1 / 60);
const anchor = view.rig.muzzle;
assert.equal(burst.children.length, 2);
for (const mesh of burst.children) {
  assert.equal(mesh.material.side, THREE.FrontSide);
  assert(mesh.material.depthTest && !mesh.material.depthWrite);
}
const position = new THREE.Vector3(), forward = new THREE.Vector3(), normal = new THREE.Vector3();
const results = [];
const expectedExposure = 0.068 * (0.2 + 0.8 / 3);
for (const hz of [30, 60, 90, 120, 144, 240]) {
  const dt = 1 / hz;
  view.onFire();
  const uv = burst.front.geometry.attributes.uv;
  const version = uv.version;
  let total = 0, previous = Infinity, previousWidth = Infinity, frames = 0;
  for (let i = 0; i < Math.ceil(0.08 * hz); i++) {
    g.update(dt);
    if (!burst.visible) break;
    const tint = burst.front.material.uniforms.tint.value;
    assert(tint.w > 0 && tint.w <= previous + 1e-10, 'pulse brightened during fade');
    assert(burst.front.scale.x < previousWidth, 'flash expanded during fade');
    previousWidth = burst.front.scale.x;
    if (!i) assert(tint.w > 0.78 && tint.w <= 1.00001, 'missing or excessive peak');
    if (hz === 30 && i === 1) assert(tint.w > 0.10 && tint.w < 0.16, 'missing or excessive tail');
    assert(burst.front.material.uniforms.shoulder.value.length() > 0.10);
    assert.equal(burst.side.material.uniforms.shoulder.value.length(), 0);
    assert.equal(version, uv.version, 'texture jumped mid-burst');
    assert(burst.fill.intensity > 0 && burst.fill.intensity < 0.25);
    assert(burst.getWorldPosition(position).distanceTo(anchor.getWorldPosition(normal)) < 1e-6);
    assert(burst.front.getWorldDirection(normal).dot(view.viewCam.getWorldDirection(forward)) < -0.99999);
    previous = tint.w;
    total += dt * tint.w;
    frames++;
  }
  assert(frames >= 2 && !burst.visible && burst.fill.intensity === 0);
  assert(Math.abs(total - expectedExposure) < 0.00002, hz + ' Hz exposure drift');
  results.push(hz + ' Hz ' + (total * 1000).toFixed(2) + ' ms');
}

// At 30 Hz even the second frame should retain a little reflection. A
// full-screen overlay consumes the same energy without drawing extra cards.
for (const hz of [30, 60, 90, 120, 144, 240]) {
  burst.start(1, 1);
  let total = 0;
  for (let i = 0; i < Math.ceil(hz * 0.10); i++) {
    burst.update(1 / hz, anchor, 1, true);
    assert(!burst.visible && !burst.fill.intensity);
    if (i < 2) assert(burst.spill > 0.08);
    total += burst.spill / hz;
  }
  assert.equal(burst.spill, 0);
  assert(Math.abs(total / (0.7 + 0.3 * burst.size) - expectedExposure) < 0.00002);
}
// Reusing either card in Reduce Motion must not retain the extra radiance.
burst.start(1);
burst.update(1 / 30, anchor, 0, false, true);
assert.equal(burst.front.material.uniforms.shoulder.value.length(), 0);
assert(Math.abs(burst.front.material.uniforms.tint.value.w - 13 / 27) < 1e-6);
view.onFire();
g.update(1 / 60);
assert(burst.visible);
equip(1);
assert(!burst.visible && !burst.fill.intensity, 'burst followed the incoming rig');
view.onFire();
g.update(1 / 60);
assert(!burst.visible && !burst.fill.intensity, 'unexpected flash on a suppressed effect');

// Reuse the existing glass for the reflection. It must fade with the pulse,
// including when switching between clear, magnified and suppressed models.
for (const [slot, reduced] of [[0, false], [2, false], [1, false], [0, true]]) {
  equip(slot);
  g.settings.reduceMotion = reduced;
  mouse(2, true);
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  const glass = view.rig.aim.glass;
  if (glass) {
    const shader = { fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} };
    glass.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.flashMap.value, atlas);
    assert.equal(shader.uniforms.flashTile.value, burst.tileCenter);
    assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= lowerGlass\(/);
    assert.match(shader.fragmentShader, /^\s*#define STANDARD/m, 'GLSL directives must start a new line');
    assert.ok('USE_UV' in glass.material.defines);
  }
  const glow = () => glass ? glass.material.emissive.r : view.scopeLensMat.uniforms.spill.value;
  assert.equal(glow(), 0);
  view.onFire();
  g.update(1 / 60);
  assert.equal(glow() > 0, slot !== 1 && !reduced);
  if (burst.visible) {
    const pad = burst.front.material.uniforms.aperture.value;
    const offset = burst.front.material.uniforms.shoulder.value;
    if (reduced) assert.equal(offset.length(), 0);
    else assert(offset.length() > 0.39 && offset.length() < 0.5);
    assert.equal(pad > 0, !!glass && !reduced);
    assert.equal(burst.side.material.uniforms.aperture.value, pad);
    assert.equal(view.scopeLensMat.uniforms.flashTile.value, burst.tileCenter);
  }
  for (let i = 0; i < 4; i++) g.update(1 / 60);
  assert.equal(glow(), 0);
}

for (const [slot, reduced] of [[3, false], [3, true], [4, false], [4, true]]) {
  equip(slot);
  g.settings.reduceMotion = reduced;
  mouse(2, true);
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  mouse(0, true);
  g.update(1 / 60);
  mouse(0, false);
  assert.equal(view.hidden, slot === 3);
  assert.equal(burst.visible, !view.hidden);
  assert.equal(burst.spill > 0, !reduced);
  assert.equal(view.zoomPulse > 0, !reduced);
  if (!view.hidden && !reduced) assert(burst.front.material.uniforms.tint.value.w > 0.95);
  for (let i = 0; i < 6; i++) g.update(1 / 60);
  assert.equal(burst.spill, 0);
  assert(!burst.visible && !burst.fill.intensity);
}

// Reuse the very same pooled light between mirror scans. A world-only flash
// must not double the fill or stop subsequent nonlocal effects being mirrored.
const light = new THREE.PointLight();
g.renderer.scene.add(light);
const pool = { nextLight: 0, lights: [{ light }], flashLight: Effects.prototype.flashLight };
const origin = g.renderer.camera.position;
pool.flashLight(origin, 2, 0.05, { worldOnly: true });
view._mirrorLocalLights(origin, 1 / 60);
assert.equal(view.vmLocal[0].intensity, 0);
pool.flashLight(origin, 2);
view._mirrorLocalLights(origin, 1 / 60);
assert(view.vmLocal[0].intensity > 0);
console.log('Integrated flash exposure', results.join(', '));
console.log('Cached textures', bytes / 1024, 'KiB before mipmaps, baked in', bakeMs.toFixed(1), 'ms');

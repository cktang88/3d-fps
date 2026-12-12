// node --test tools/perf/sky_resources.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { DistantBattle } from '../../src/world/ambience/DistantBattle.js';

test('overlapping skyline effects return cleanly to the precompiled scene without resource churn', t => {
  // The procedural texture painters need a 2D canvas. Keep the real Three scene and materials.
  const painter = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createRadialGradient: () => ({ addColorStop() {} }), putImageData() {}, fillRect() {},
  };
  globalThis.document = { createElement: () => ({ getContext: () => painter }) };
  t.after(() => { delete globalThis.document; });
  const ctx = {
    game: {}, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), quality: 2,
    wind: new THREE.Vector3(), particleScale: 1, audio: { boom() {} },
    light: { ambient: new THREE.Color(), sun: new THREE.Color(), sunDir: new THREE.Vector3(0, 1, 0) },
  };
  const sky = new DistantBattle(ctx);
  for (const key in sky.next) sky.next[key] = Infinity;
  const warmed = new Set();
  ctx.scene.traverse(o => {
    if (o.material) warmed.add(o.material);
    if (o.geometry) warmed.add(o.geometry);
  });
  let disposals = 0;
  for (const resource of warmed) resource.addEventListener('dispose', () => disposals++);
  const step = () => sky.update(1 / 60, ctx);
  const groups = new Set();
  for (let cycle = 0; cycle < 24; cycle++) {
    for (let i = 0; i < 3; i++) sky.launchFlare(0.2 * i, 180);
    step();
    assert.equal(sky.flares.length, 3);
    assert.equal(new Set(sky.flares.map(f => f.core.material)).size, 3);
    for (const f of sky.flares) {
      groups.add(f.g);
      assert.equal(f.g.parent, ctx.scene);
      assert.ok(f.g.visible && !f.chute.visible);
      assert.equal(f.core.position.length(), 0);
      assert.equal(f.halo.material.opacity, 0);
      for (const m of [f.chute, f.core, f.halo]) assert.ok(warmed.has(m.material) && warmed.has(m.geometry));
      f.t = 1.6;
    }
    step();
    for (const f of sky.flares) f.t = f.burn / 2;
    step();
    assert.ok(sky.flareLight.intensity > 0);
    assert.ok(sky.flares.every(f => f.chute.visible && f.halo.material.opacity > 0));
    for (const f of sky.flares) {
      // From the east lane the old source outgrew the entire parachute.
      assert.ok(f.core.scale.x < f.chute.geometry.parameters.radius);
      assert.ok(f.halo.scale.x < 18 && f.halo.material.opacity < 0.15);
      assert.ok(f.core.material.color.r > f.core.material.color.b * 2);
    }
    for (const f of sky.flares) f.t = f.burn;
    step();
    assert.equal(sky.flares.length, 0);
    assert.equal(sky.flareLight.intensity, 0);
    for (const g of groups) assert.equal(g.visible, false);
  }
  assert.equal(groups.size, 3);
  assert.equal(disposals, 0);
});

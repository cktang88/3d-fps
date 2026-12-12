// node tools/qa/rest_glass_motion.mjs
import assert from 'node:assert/strict';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, mouse } = await inputFixture(['m4', 'p226']);
g.inventory[1].setLoadout({ optic: 'reddot' });
const vm = g.viewmodel;
for (const slot of [0, 1]) {
  const w = equip(slot);
  const { aim, owned } = vm.rig;
  const { glass, restGlass, rearAp, frontAp, reticle } = aim;
  assert.ok(restGlass && restGlass.parent === rearAp.parent && restGlass.position.equals(rearAp.position));
  assert.ok(glass.parent === frontAp.parent && glass.position.equals(frontAp.position));
  assert.ok(restGlass.geometry === glass.geometry && restGlass.material === vm.restGlassMat);
  // Even the midpoint of each edge must reach the circular rim.
  const halfAngle = Math.PI / glass.geometry.parameters.segments;
  assert.ok(Math.min(restGlass.scale.x, restGlass.scale.y) * Math.cos(halfAngle) >= 1);
  assert.ok(!owned.has(restGlass.material) && owned.has(glass.geometry));
  assert.ok(restGlass.material.depthTest && !restGlass.material.depthWrite);
  const alpha = restGlass.material.uniforms.opacity;
  let fades = 0;
  function run(frames) {
    for (let i = 0; i < frames; i++) {
      g.update(1 / 60);
      assert.ok(alpha.value >= 0 && alpha.value <= 1);
      assert.equal(restGlass.visible, alpha.value > 0);
      assert.equal(glass.visible, alpha.value < 1);
      if (glass.visible && restGlass.visible) fades++;
      if (reticle.visible || w.adsT >= 0.55) assert.equal(alpha.value, 0);
      if (w.adsT === 0) assert.equal(alpha.value, 1);
    }
  }
  run(60);
  assert.equal(alpha.value, 1);
  mouse(2, true); run(4);
  mouse(2, false); run(30);
  assert.equal(alpha.value, 1);
  mouse(2, true); run(30);
  assert.ok(reticle.visible && !restGlass.visible);
  mouse(2, false); run(30);
  assert.ok(fades > 1 && restGlass.visible && !reticle.visible);
}
console.log('Reflected glass cleared before zoom and returned after interruptions on both slots.');

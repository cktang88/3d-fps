// node --test tools/qa/rain_glass.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { rainGlass, rainGlassUniforms } from '../../src/render/RainGlass.js';

const compile = (material) => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(sh, null);
  return sh;
};
const after = (src, a, b) => src.indexOf(b) > src.indexOf(a) && src.indexOf(a) >= 0;

test('rain glass bends the normal after the normal maps and shares the weather uniforms', () => {
  const m = rainGlass(new THREE.MeshPhysicalMaterial({ transparent: true }), { drops: 0.5, runs: 2 });
  const sh = compile(m);
  assert.equal(sh.uniforms.uGlassRain, rainGlassUniforms.uGlassRain);
  assert.equal(sh.uniforms.uGlassTime, rainGlassUniforms.uGlassTime);
  assert.deepEqual(sh.uniforms.uGlassMix.value.toArray(), [0.5, 2]);
  // The world position comes after worldpos_vertex; the normal and roughness
  // are changed after normal_fragment_maps and before the lights read them.
  assert.ok(after(sh.vertexShader, '#include <worldpos_vertex>', 'vRgW = (modelMatrix * rgP).xyz;'));
  assert.ok(after(sh.fragmentShader, '#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix'));
  assert.ok(after(sh.fragmentShader, 'roughnessFactor = max(roughnessFactor', '#include <lights_physical_fragment>'));
  // flat is a GLSL ES 3.0 keyword.
  assert.doesNotMatch(sh.fragmentShader, /\bbool flat\b/);
  assert.match(m.customProgramCacheKey(), /rainGlass/);
});

test('rain glass keeps an earlier patch, is idempotent and skips unlit materials', () => {
  const m = new THREE.MeshStandardMaterial();
  let calls = 0;
  m.onBeforeCompile = (sh) => { calls++; sh.uniforms.uEarlier = { value: 1 }; };
  m.customProgramCacheKey = () => 'earlier';
  rainGlass(m);
  const patch = m.onBeforeCompile;
  rainGlass(m);
  assert.equal(m.onBeforeCompile, patch);
  const sh = compile(m);
  assert.equal(calls, 1);
  assert.equal(sh.uniforms.uEarlier.value, 1);
  assert.equal(m.customProgramCacheKey(), 'earlier|rainGlass');
  const basic = new THREE.MeshBasicMaterial();
  rainGlass(basic);
  assert.equal(basic.onBeforeCompile, THREE.Material.prototype.onBeforeCompile);
});

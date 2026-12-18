// node --test tools/qa/wire_aa.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { wireAA, wireUniforms } from '../../src/render/WireAA.js';

const compile = (material) => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(sh, null);
  return sh;
};

test('a wire material widens in the vertex shader and fades its coverage', () => {
  const m = wireAA(new THREE.MeshStandardMaterial(), 0.006, 0.8);
  assert.equal(m.transparent, true);
  assert.equal(m.depthWrite, true);
  const sh = compile(m);
  assert.equal(sh.uniforms.uWireH, wireUniforms.uWireH);
  assert.equal(sh.uniforms.uWireR.value, 0.006);
  assert.equal(sh.uniforms.uWireMin.value, 0.8);
  assert.match(sh.vertexShader, /transformed \+= normalize\(objectNormal\) \* \(wireR - uWireR\)/);
  assert.match(sh.vertexShader, /projectionMatrix\[1\]\[1\] \* uWireH/);
  // The widening must come after begin_vertex declares `transformed`.
  assert.ok(sh.vertexShader.indexOf('wireR - uWireR') > sh.vertexShader.indexOf('#include <begin_vertex>'));
  assert.match(sh.fragmentShader, /gl_FragColor\.a \*= vWireCover;/);
  assert.match(m.customProgramCacheKey(), /wireAA/);
});

test('wireAA keeps an earlier shader patch and is idempotent', () => {
  const m = new THREE.MeshStandardMaterial();
  let calls = 0;
  m.onBeforeCompile = (sh) => { calls++; sh.uniforms.uEarlier = { value: 1 }; };
  m.customProgramCacheKey = () => 'earlier';
  wireAA(m);
  const patch = m.onBeforeCompile;
  wireAA(m);
  assert.equal(m.onBeforeCompile, patch);
  const sh = compile(m);
  assert.equal(calls, 1);
  assert.equal(sh.uniforms.uEarlier.value, 1);
  assert.equal(m.customProgramCacheKey(), 'earlier|wireAA');
  assert.equal(sh.vertexShader.match(/vWireCover = /g).length, 1);
});

test('the widened radius covers the minimum width and keeps the energy', () => {
  // The same arithmetic as the shader, for a 6 mm wire on a 612 px target at 70 degrees.
  const r = 0.006, minPx = 0.8, H = 612, p11 = 1 / Math.tan(THREE.MathUtils.degToRad(35));
  for (const depth of [1, 5, 20, 60]) {
    const px = 2 * depth / (p11 * H);
    const R = Math.max(r, 0.5 * minPx * px), cover = r / R;
    assert.ok(2 * R >= minPx * px - 1e-12);
    assert.ok(Math.abs(2 * R * cover - 2 * r) < 1e-12);
    if (depth === 1) assert.equal(cover, 1);
  }
});

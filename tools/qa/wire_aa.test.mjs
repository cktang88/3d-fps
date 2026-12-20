// node --test tools/qa/wire_aa.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { wireAA, wireUniforms } from '../../src/render/WireAA.js';
import { DetailLayer, combineDetail } from '../../src/world/DetailLayer.js';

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

test('a mixed draw preserves physical radius across chart seams at all resolutions', () => {
  const m = wireAA(new THREE.MeshStandardMaterial(), null), sh = compile(m);
  assert.match(sh.vertexShader, /attribute float wireRadius;/);
  assert.match(sh.vertexShader, /float uWireR = wireRadius;/);
  assert.ok(!sh.uniforms.uWireR);
  assert.notEqual(m.customProgramCacheKey(), wireAA(new THREE.MeshStandardMaterial()).customProgramCacheKey());
  const layer = new DetailLayer();
  for (const r of [.001, .0055, .012]) layer.rod([0,0,0],[1,2,3],r,0xffffff,'wire',6);
  layer.pipe([[0,0,0],[1,1,1],[2,1,1]],.003,0xffffff,'wire',6,12);
  const parts = layer.batches.get('wire'), mesh = combineDetail(parts, 'wire');
  const attr = mesh.attributes.wireRadius;
  assert.equal(attr.count, mesh.attributes.position.count);
  let index = 0;
  for (const [i,r] of [.001,.0055,.012,.003].entries()) {
    for (let k=0; k<parts[i].index.count; k++) {
      const packed = attr.getX(mesh.index.getX(index++));
      assert.ok(Math.abs(packed / r - 1) < .001);
    }
    for (const height of [360,612,1080,2160]) for (const depth of [.5,2,4,10,40]) {
      const px = 2*depth*Math.tan(35*Math.PI/180)/height;
      const widened = Math.max(r, .4*px), coverage = r/widened;
      assert.ok(2*widened/px >= .8-1e-7);
      assert.ok(Math.abs(coverage*2*widened-2*r) < 1e-8);
    }
  }
  assert.equal(index, mesh.index.count);
  assert.equal(combineDetail(parts,'metal').attributes.wireRadius, undefined);
});

// Screen-space reflections (src/render/Ssr.js): the HDR-alpha mask survives
// half-float storage, the quality table gates the pass, and the opt-in and
// glass helpers patch the chunks they rely on.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  encodeSsr, decodeSsr, ssrConfig, envBrdf, ssrSurface, ssrWanted, SSR_ROUGH_STEP, SSR_MAX_LEVEL,
} from '../../src/render/Ssr.js';
import { probeGlass, probeEstimateGlsl } from '../../src/render/SceneProbes.js';

globalThis.window ??= {};
const { QUALITY_PRESETS, ADAPTIVE_STEPS } = await import('../../src/render/Renderer.js');

const half = (v) => THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(v));

test('mask round-trips through a half-float target', () => {
  for (let lvl = 0; lvl <= SSR_MAX_LEVEL; lvl++) {
    for (const s of [0.01, 0.5, 1, 1.35, 1.9, 2]) {
      const d = decodeSsr(half(encodeSsr(s, lvl * SSR_ROUGH_STEP)));
      assert.ok(d && !d.water, `level ${lvl}`);
      assert.ok(Math.abs(d.roughness - lvl * SSR_ROUGH_STEP) < 1e-6, `roughness level ${lvl} strength ${s}`);
      assert.ok(Math.abs(d.strength - Math.min(s, 1.97)) < 0.07, `strength ${s} at level ${lvl}: ${d.strength}`);
    }
  }
  const w = decodeSsr(half(encodeSsr(1.1, 0.3, true)));
  assert.ok(w.water && w.roughness === 0.05 && Math.abs(w.strength - 1.1) < 0.07);
  // Plain opaque pixels (alpha 1) and cleared ones never reflect.
  assert.equal(decodeSsr(1), null);
  assert.equal(decodeSsr(0), null);
});

test('quality gating: off at Low, half size at Medium and High, full at Ultra', () => {
  assert.deepEqual(QUALITY_PRESETS.map((p) => p.ssr), [0, 1, 2, 3]);
  assert.equal(ssrConfig(0), null);
  assert.equal(ssrConfig(1).scale, 0.5);
  assert.equal(ssrConfig(2).scale, 0.5);
  assert.equal(ssrConfig(3).scale, 1);
  for (const q of [1, 2, 3]) assert.ok(ssrConfig(q).steps >= 16 && ssrConfig(q).refine >= 4);
  // The first adaptive step drops reflections with ambient occlusion.
  assert.equal(ADAPTIVE_STEPS[0].apply({}, {}).ssr, 0);
});

test('environment BRDF: Fresnel rises toward grazing, falls with roughness', () => {
  assert.ok(envBrdf(0.05, 1) < 0.06);
  assert.ok(envBrdf(0.05, 0.05) > 0.5);
  assert.ok(envBrdf(0.2, 0.3) > envBrdf(0.2, 0.9));
  assert.ok(envBrdf(0.5, 0.1) < envBrdf(0.05, 0.1));
});

function compile(mat) {
  const sh = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  mat.onBeforeCompile(sh, null);
  return sh;
}

test('ssrSurface writes the mask after the opaque output, once, opaque only', () => {
  const m = new THREE.MeshStandardMaterial();
  m.customProgramCacheKey = () => 'base';
  ssrSurface(m, { strength: 1.4, roughness: 0.2 });
  ssrSurface(m, { strength: 0.5 });
  assert.ok(ssrWanted());
  const sh = compile(m);
  assert.equal(sh.fragmentShader.split('float ssrEncode(').length, 2);
  assert.ok(sh.fragmentShader.indexOf('gl_FragColor.a = ssrEncode') > sh.fragmentShader.indexOf('#include <opaque_fragment>'));
  assert.ok(sh.uniforms.uSsrOn);
  assert.match(m.customProgramCacheKey(), /^base\|ssr/);
  const glass = ssrSurface(new THREE.MeshStandardMaterial({ transparent: true }));
  assert.equal(glass.userData.ssr, undefined);
});

test('probeGlass patches the physical chunks and compensates alpha once', () => {
  const g = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.3 });
  probeGlass(g, { strength: 1.2 });
  const sh = compile(g);
  assert.ok(sh.fragmentShader.includes('reflectedLight.indirectSpecular = gEnv * gF'));
  assert.ok(sh.fragmentShader.includes('vec3 glassSpecP = totalSpecular;'));
  assert.ok(sh.fragmentShader.includes('glassSpecP * ( 1.0 / max( diffuseColor.a'));
  assert.ok(g.userData.glassSpec && g.userData.probeGlass);
  assert.match(g.customProgramCacheKey(), /probeGlass/);
  // A pane already given applyGlassSpecular keeps a single compensation.
  const h = new THREE.MeshPhysicalMaterial({ transparent: true });
  h.userData.glassSpec = true;
  probeGlass(h);
  assert.ok(!compile(h).fragmentShader.includes('glassSpecP * ( 1.0'));
  // Without a probe layout the screen pass gets a black estimate.
  assert.match(probeEstimateGlsl('uCam'), /return vec3\(0\.0\)/);
});

// node --test tools/perf/compile_target.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('startup warms the same world and flash programs as the first HDR frame', async () => {
  const { g, equip } = await inputFixture(['m4']);
  equip();
  g.update(1 / 60);
  const R = g.renderer, rr = R.renderer, { flash } = g.viewmodel;
  const world = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  R.scene.add(world);
  R.composer = { inputBuffer: new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }) };
  const uploads = [], warmed = new Map();
  let target = null, face = 0, mip = 0;
  Object.assign(rr, {
    outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping,
    shadowMap: { enabled: true, type: THREE.PCFShadowMap },
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => target, getActiveCubeFace: () => face, getActiveMipmapLevel: () => mip,
    setRenderTarget(rt, f = 0, m = 0) { target = rt; face = f; mip = m; },
    initTexture(texture) { uploads.push(texture); },
    async compileAsync(scene, camera) {
      assert.equal(target, R.composer.inputBuffer);
      warmed.set(scene, programsFor(scene, camera));
    },
  });

  // Use Three's real light state and program keys without creating a GL context.
  const extensions = { has: () => false };
  const programs = WebGLPrograms(rr, { get: () => null }, extensions, { precision: 'highp' },
    {}, { numPlanes: 0, numIntersection: 0 });
  function programsFor(scene, camera) {
    const lights = WebGLLights(extensions), visible = [];
    scene.traverseVisible(o => { if (o.isLight && o.layers.test(camera.layers)) visible.push(o); });
    lights.setup(visible);
    const shadows = visible.filter(l => l.castShadow);
    // compileAsync includes the materials of hidden meshes, including the two flash cards.
    const keys = new Map();
    scene.traverse(o => {
      if (!o.isMesh) return;
      for (const mat of [o.material].flat()) {
        const params = programs.getParameters(mat, lights.state, shadows, scene, o, []);
        keys.set(mat, programs.getProgramCacheKey(params));
      }
    });
    return keys;
  }

  assert.equal(flash.visible, false);
  await g._compileScenes();
  assert.equal(target, null);
  assert.deepEqual(uploads, [flash.front.material.uniforms.map.value, flash.side.material.uniforms.map.value]);
  const viewKeys = warmed.get(R.viewScene);
  const flashKey = viewKeys.get(flash.front.material);
  assert.ok(flashKey);
  assert.equal(viewKeys.get(flash.side.material), flashKey);
  assert.notEqual(programsFor(R.viewScene, R.viewCamera).get(flash.front.material), flashKey,
    'canvas programs must be distinct from HDR programs');
  rr.setRenderTarget(R.composer.inputBuffer);
  assert.deepEqual(programsFor(R.scene, R.camera), warmed.get(R.scene));
  for (let i = 0; i < 2; i++) {
    flash.start(1);
    g.update(1 / 60);
    assert.ok(flash.visible && flash.fill.intensity > 0);
    assert.deepEqual(programsFor(R.viewScene, R.viewCamera), viewKeys);
    flash.reset();
    assert.deepEqual(programsFor(R.viewScene, R.viewCamera), viewKeys);
  }

  const previous = new THREE.WebGLCubeRenderTarget(8);
  rr.setRenderTarget(previous, 3, 1);
  rr.compileAsync = async () => { throw new Error('compile failed'); };
  await assert.rejects(g._compileScenes(), /compile failed/);
  assert.equal(target, previous);
  assert.equal(face, 3);
  assert.equal(mip, 1);
});

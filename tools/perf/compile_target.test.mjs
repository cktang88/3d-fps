// node --test tools/perf/compile_target.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { GodRaysEffect } from 'postprocessing';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('startup warms world, sun rays, flash and both cached models for sun and shade in HDR', async () => {
  const { g, equip } = await inputFixture(['m4', 'p226']);
  const { Renderer } = await import('../../src/render/Renderer.js');
  equip();
  g.update(1 / 60);
  const R = g.renderer, rr = R.renderer, { flash, vmSun } = g.viewmodel;
  const secondary = g.viewmodel.getRig(g.inventory[1]).root;
  g.viewmodel.applyFeatures({ vmShadow: 1024, probe: 0 });
  vmSun.castShadow = false; // initial light has yet to reflect the enabled feature
  const world = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  R.scene.add(world);
  R.composer = { inputBuffer: new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }) };
  const sun = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial());
  sun.position.z = -10;
  R.godRays = new GodRaysEffect(R.camera, sun, { samples: 32 });
  R.compileGodRays = Renderer.prototype.compileGodRays;
  const uploads = [], warmed = new Map(), shade = new Map(), rays = [];
  let target = null, face = 0, mip = 0;
  Object.assign(rr, {
    outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping,
    shadowMap: { enabled: true, type: THREE.PCFShadowMap },
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => target, getActiveCubeFace: () => face, getActiveMipmapLevel: () => mip,
    setRenderTarget(rt, f = 0, m = 0) { target = rt; face = f; mip = m; },
    initTexture(texture) { uploads.push(texture); },
    async compileAsync(scene, camera, targetScene = scene) {
      assert.equal(target, R.composer.inputBuffer);
      if (scene !== R.scene && scene !== R.viewScene && scene !== secondary) {
        rays.push(programsFor(scene, camera, targetScene));
        return;
      }
      if (scene === secondary) {
        assert.ok(camera === R.viewCamera && targetScene === R.viewScene,
          'the detached model must inherit the view lighting and environment');
      }
      const cache = vmSun.castShadow ? warmed : shade;
      assert.ok(!cache.has(scene), 'compile each scene once per lighting state');
      cache.set(scene, programsFor(scene, camera, targetScene));
    },
  });

  // Use Three's real light state and program keys without creating a GL context.
  const extensions = { has: () => false };
  const programs = WebGLPrograms(rr, { get: () => null }, extensions, { precision: 'highp' },
    {}, { numPlanes: 0, numIntersection: 0 });
  function programsFor(scene, camera, targetScene = scene) {
    const lights = WebGLLights(extensions), visible = [];
    targetScene.traverseVisible(o => { if (o.isLight && o.layers.test(camera.layers)) visible.push(o); });
    lights.setup(visible);
    const shadows = visible.filter(l => l.castShadow);
    // compileAsync includes the materials of hidden meshes, including the two flash cards.
    const keys = new Map();
    scene.traverse(o => {
      if (!o.isMesh) return;
      for (const mat of [o.material].flat()) {
        const params = programs.getParameters(mat, lights.state, shadows, targetScene, o, []);
        keys.set(mat, programs.getProgramCacheKey(params));
      }
    });
    return keys;
  }

  R.godRays.initialize(rr, false, THREE.HalfFloatType);
  R.godRays.setDepthTexture(new THREE.DepthTexture(2, 2));
  R.godRays.blendMode.opacity.value = 0;
  assert.equal(flash.visible, false);
  await g._compileScenes();
  assert.equal(target, null);
  assert.equal(sun.parent, null);
  assert.equal(R.godRays.blendMode.opacity.value, 0);
  assert.equal(rays.length, 1);
  // Compare to the subpasses actually issued on the first frame facing the sun.
  const drawn = new Map();
  rr.render = (scene, camera) => {
    for (const [material, key] of programsFor(scene, camera)) drawn.set(material, key);
  };
  R.godRays.update(rr, R.composer.inputBuffer, 1 / 60);
  assert.equal(drawn.size, 5);
  assert.deepEqual(drawn, rays[0]);
  rr.setRenderTarget(null);
  R.godRays._active = false;
  assert.equal(vmSun.castShadow, false);
  vmSun.castShadow = true;
  assert.equal(secondary.parent, null);
  assert.equal(warmed.size, 3);
  assert.equal(shade.size, 2);
  for (const root of [R.viewScene, secondary]) {
    assert.ok(warmed.has(root) && shade.has(root));
    assert.ok([...warmed.get(root)].some(([mat, key]) => shade.get(root).has(mat) && shade.get(root).get(mat) !== key),
      'each model has distinct programs in deep shade');
  }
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

  vmSun.castShadow = false;
  assert.deepEqual(programsFor(R.viewScene, R.viewCamera), shade.get(R.viewScene));
  equip(1);
  for (const [shadows, cache] of [[true, warmed], [false, shade]]) {
    vmSun.castShadow = shadows;
    const live = programsFor(R.viewScene, R.viewCamera);
    for (const [mat, key] of cache.get(secondary)) assert.equal(live.get(mat), key);
  }
  equip(0);
  g.viewmodel.applyFeatures({ vmShadow: 0, probe: 0 });
  // A preset can disable shadows before the first lighting update syncs the light.
  for (const initial of [false, true]) {
    vmSun.castShadow = initial;
    warmed.clear();
    shade.clear();
    await g._compileScenes();
    assert.equal(rays.length, 1, 'disabled sun rays must skip startup compilation');
    assert.equal(warmed.size, 0);
    assert.equal(shade.size, 3);
    assert.ok(shade.has(R.scene) && shade.has(secondary) && shade.has(R.viewScene));
    assert.equal(vmSun.castShadow, initial);
  }

  g.viewmodel.applyFeatures({ vmShadow: 1024, probe: 0 });
  vmSun.castShadow = true;
  const previous = new THREE.WebGLCubeRenderTarget(8);
  rr.setRenderTarget(previous, 3, 1);
  rr.compileAsync = async scene => {
    if (scene === secondary && !vmSun.castShadow) throw new Error('compile failed');
  };
  await assert.rejects(g._compileScenes(), /compile failed/);
  assert.equal(vmSun.castShadow, true);
  assert.equal(target, previous);
  assert.equal(face, 3);
  assert.equal(mip, 1);
});

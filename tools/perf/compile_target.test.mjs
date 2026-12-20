// node --test tools/perf/compile_target.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { GodRaysEffect } from 'postprocessing';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { inputFixture } from '../qa/input_fixture.mjs';
import { smokeFlow } from '../../src/render/SmokeFlow.js';
import { thrownModel } from '../../src/render/ThrownProps.js';

test('startup warms world, smoke, sun rays, flash and both cached models for sun and shade in HDR', async () => {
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
  R.compileDisplay = () => {};
  const smokeKeys = [];
  const propKeys = [], released = thrownModel(), held = thrownModel(false,true);
  const uploads = [], warmed = new Map(), shade = new Map(), rays = [], shadows = [];
  let target = null, face = 0, mip = 0;
  Object.assign(rr, {
    outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping,
    shadowMap: { enabled: true, type: THREE.PCFShadowMap },
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => target, getActiveCubeFace: () => face, getActiveMipmapLevel: () => mip,
    setRenderTarget(rt, f = 0, m = 0) { target = rt; face = f; mip = m; },
    initTexture(texture) { uploads.push(texture); },
    getContext: () => ({}), extensions: { has: () => false },
    compile(scene, camera, targetScene = scene) {
      assert.equal(target, R.composer.inputBuffer);
      if (scene.children[0]?.material?.isMeshDepthMaterial) {
        assert.ok(vmSun.castShadow && targetScene === R.viewScene && camera === R.viewCamera);
        assert.ok(!scene.parent && scene.children.every(o => o.material.map.image === null));
        shadows.push(new Set(programsFor(scene, camera, targetScene).values()));
        return;
      }
      if (scene === g.smoke.pool[0]) {
        assert.ok(camera === R.camera && targetScene === R.scene && !scene.parent);
        assert.equal(scene.material.uniforms.eddies.value, smokeFlow());
        assert.equal(smokeFlow().image.data.byteLength,65536);
        smokeKeys.push(programsFor(scene, camera, targetScene).get(scene.material));
        return;
      }
      if (scene.material === released.material || scene.material === held.material) {
        const hand=scene.material === held.material;
        assert.equal(camera,hand?R.viewCamera:R.camera);
        assert.equal(targetScene,hand?R.viewScene:R.scene);
        assert(!scene.parent);
        propKeys.push(programsFor(scene,camera,targetScene).get(scene.material));
        return;
      }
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
    // compile includes the materials of hidden meshes, including the two flash cards.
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
  assert.deepEqual(uploads, [flash.front.material.uniforms.map.value, flash.side.material.uniforms.map.value,
    smokeFlow(), released.material.map, released.material.roughnessMap]);
  assert.equal(propKeys.length,3);
  assert.equal(released.material,thrownModel(true).material);
  assert.equal(released.material.map,held.material.map);
  assert.notEqual(propKeys[1],propKeys[2]);
  const viewKeys = warmed.get(R.viewScene);
  const flashKey = viewKeys.get(flash.front.material);
  assert.ok(flashKey);
  assert.equal(viewKeys.get(flash.side.material), flashKey);
  assert.notEqual(programsFor(R.viewScene, R.viewCamera).get(flash.front.material), flashKey,
    'canvas programs must be distinct from HDR programs');
  rr.setRenderTarget(R.composer.inputBuffer);
  assert.equal(programsFor(released,R.camera,R.scene).get(released.material),propKeys[0]);
  assert.equal(programsFor(held,R.viewCamera,R.viewScene).get(held.material),propKeys[1]);
  assert.deepEqual(programsFor(R.scene, R.camera), warmed.get(R.scene));
  assert.equal(smokeKeys.length, 1);
  g.smoke.add(new THREE.Vector3(0, 0, -8));
  const cloud = g.smoke.clouds[0].mesh;
  assert.ok(smokeKeys[0]);
  assert.equal(programsFor(R.scene, R.camera).get(cloud.material), smokeKeys[0],
    'the first live cloud must reuse the world HDR program compiled at startup');
  g.smoke.clear();
  // Rebuild the PCF depth materials for the actual rigid model and the
  // two selected skins. Only one of these skins uses corrective morphs.
  assert.equal(shadows.length, 1);
  const casters = new THREE.Group();
  for (const rig of g.viewmodel.rigs.values()) {
    const { geometry, material } = rig.fp.mesh;
    const depth = new THREE.MeshDepthMaterial({ side: material.side, map: material.map });
    casters.add(new THREE.SkinnedMesh(geometry, depth));
  }
  const body = g.viewmodel.rig.root.getObjectByName('Body');
  assert.equal(body.material.side, THREE.FrontSide);
  casters.add(new THREE.Mesh(body.geometry, new THREE.MeshDepthMaterial({ side: THREE.BackSide, map: body.material.map })));
  const spare = secondary.getObjectByName('Body_1');
  assert.equal(spare.material.side, THREE.DoubleSide);
  casters.add(new THREE.Mesh(spare.geometry, new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: spare.material.map })));
  assert.equal(shadows[0].size, 4);
  assert.deepEqual(shadows[0], new Set(programsFor(casters, R.viewCamera, R.viewScene).values()));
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
    assert.equal(shadows.length, 1, 'disabled foreground shadows must skip depth compilation');
    assert.equal(warmed.size, 0);
    assert.equal(shade.size, 3);
    assert.ok(shade.has(R.scene) && shade.has(secondary) && shade.has(R.viewScene));
    assert.equal(vmSun.castShadow, initial);
  }

  g.viewmodel.applyFeatures({ vmShadow: 1024, probe: 0 });
  vmSun.castShadow = true;
  const previous = new THREE.WebGLCubeRenderTarget(8);
  rr.setRenderTarget(previous, 3, 1);
  rr.compile = scene => {
    if (scene === secondary && !vmSun.castShadow) throw new Error('compile failed');
  };
  await assert.rejects(g._compileScenes(), /compile failed/);
  assert.equal(vmSun.castShadow, true);
  assert.equal(target, previous);
  assert.equal(face, 3);
  assert.equal(mip, 1);
});

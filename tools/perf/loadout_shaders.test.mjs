// node --test tools/perf/loadout_shaders.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { keepOriginalMaps, pendingOriginalMaps, prepareBotMaps } from '../../src/render/BotTextures.js';
import { prepareLoadout } from '../../src/render/PrepareFrame.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('menu edits precompile both live HDR lighting variants without waiting for the GPU', async t => {
  const { g, equip } = await inputFixture(['vss', 'p226', 'm4']);
  const vm = g.viewmodel, R = g.renderer, r = R.renderer;
  g.audio.click = () => {};
  g.gunModels = Object.assign(new GunModels(null), vm.models);
  for (const [id, src] of Object.entries(vm.models.src)) g.gunModels._prepGun(id, src);
  const lo = g.settings.loadout = { primary: 'vss', secondary: 'p226', attachments: {} };
  g.buildLoadout();
  vm.applyFeatures({ vmShadow: 1024, probe: 0 });
  vm.vmSun.castShadow = false;
  g.paused = true;
  g.menu = { isOpen: true, el: { inert: false } };
  R.composer = { inputBuffer: new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }) };
  const previous = [new T.WebGLCubeRenderTarget(16), 3, 1];
  let binding = previous, ready = false, deletes = 0;
  const calls = [], linked = new Map(), touched = new Set();
  const gl = {
    isContextLost: () => false, fenceSync: () => ({}), flush() {}, deleteSync() { deletes++; },
    TIMEOUT_EXPIRED: 1, CONDITION_SATISFIED: 2, clientWaitSync: () => ready ? 2 : 1,
  };
  r.info.programs = [];
  Object.assign(r, {
    properties: { get: key => ({ currentProgram: linked.get(key) }) },
    outputColorSpace: T.SRGBColorSpace, toneMapping: T.NoToneMapping, getContext: () => gl,
    shadowMap: { enabled: true, type: T.PCFShadowMap }, extensions: { has: () => false },
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => binding[0], getActiveCubeFace: () => binding[1], getActiveMipmapLevel: () => binding[2],
    setRenderTarget(target, face = 0, mip = 0) { binding = [target, face, mip]; },
    initTexture() { assert.fail('no eager upload'); },
    compile(root, camera, scene = root) {
      assert.equal(binding[0], R.composer.inputBuffer);
      assert.equal(camera, R.viewCamera);
      assert.equal(scene, R.viewScene);
      calls.push([root, vm.vmSun.castShadow]);
      const materials = keys(root);
      for (const key of materials) if (!linked.has(key)) {
        const p = { program: {}, isReady: () => true, getUniforms() { touched.add(key); } };
        linked.set(key, p);
        r.info.programs.push(p);
      }
      return materials;
    },
  });
  const programs = WebGLPrograms(r, { get: () => null }, r.extensions, { precision: 'highp' },
    {}, { numPlanes: 0, numIntersection: 0 });
  function keys(root) {
    const lights = WebGLLights(r.extensions), visible = [], keys = new Set();
    R.viewScene.traverseVisible(o => { if (o.isLight && o.layers.test(R.viewCamera.layers)) visible.push(o); });
    lights.setup(visible);
    const shadows = visible.filter(o => o.castShadow);
    root.traverse(o => {
      if (o.isMesh) for (const m of [o.material].flat()) {
        const p = programs.getParameters(m, lights.state, shadows, R.viewScene, o, []);
        keys.add(programs.getProgramCacheKey(p));
      }
    });
    return keys;
  }
  // A previous program must not trigger an unrelated driver read.
  r.info.programs.push({ program: {}, isReady: () => true, getUniforms() { assert.fail('unrelated program'); } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(performance, 'now', () => 0);
  const tick = async ms => { t.mock.timers.tick(ms); await new Promise(setImmediate); };
  lo.primary = 'm4';
  assert.equal(await g.applyLoadoutChange(), true);
  lo.attachments.m4 = { laser: 'laser' };
  assert.equal(await g.applyLoadoutChange(), true);
  await tick(50);
  const spare = vm.getRig(g.inventory[1]).root;
  assert.deepEqual(calls, [[R.viewScene, false], [spare, false], [R.viewScene, true], [spare, true]]);
  assert.deepEqual(binding, previous);
  assert.equal(vm.vmSun.castShadow, false);
  assert.equal(touched.size, 0);
  // Superseding the request after submission keeps the primary programs
  // alive. Their uniform queries still belong to the replacement selection.
  lo.attachments.p226 = { magazine: 'extmag' };
  assert.equal(await g.applyLoadoutChange(), true);
  await tick(50);
  assert.equal(deletes, 1);
  assert.equal(touched.size, 0);
  ready = true;
  await tick(20);
  assert.equal(deletes, 2);
  assert.deepEqual(touched, new Set(linked.keys()));
  binding = [R.composer.inputBuffer, 0, 0];
  for (const slot of [0, 1]) {
    equip(slot);
    for (const sun of [true, false]) {
      vm.vmSun.castShadow = sun;
      for (const key of keys(R.viewScene)) assert.ok(linked.has(key), 'missing first-draw program');
    }
  }
  binding = previous;
  vm.vmSun.castShadow = true;
  r.compile = () => { throw Error('shader failure'); };
  const error = assert.rejects(prepareLoadout(g), /shader failure/);
  await tick(50);
  await error;
  assert.deepEqual(binding, previous);
  assert.equal(vm.vmSun.castShadow, true);
});

test('idle work stops on resume, hidden tab, timeout, loss and stale selection', async t => {
  globalThis.document ??= {};
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0, reads = 0, compiles = 0, deleted = 0, parallel = true, ready = false, lost = false;
  t.mock.method(performance, 'now', () => now);
  const tick = async ms => { now += ms; t.mock.timers.tick(ms); await new Promise(setImmediate); };
  const gl = { isContextLost: () => lost, TIMEOUT_EXPIRED: 1, fenceSync: () => ({}), flush() {},
    CONDITION_SATISFIED: 2, clientWaitSync: () => ready ? 2 : 1, deleteSync() { deleted++; } };
  const render = () => assert.fail('shader preparation submitted a draw');
  const r = { render, info: { programs: [] }, extensions: { has: () => parallel }, getContext: () => gl,
    properties: { get: () => ({ currentProgram: r.info.programs.at(-1) }) },
    getRenderTarget() {}, getActiveCubeFace() {}, getActiveMipmapLevel() {}, setRenderTarget() {},
    compile() {
      compiles++;
      this.info.programs.push({ program: {}, isReady: () => ready, getUniforms() { reads++; } });
      return [{}];
    } };
  const g = { renderer: { renderer: r, render, composer: { render } }, viewmodel: { vmSun: { castShadow: true },
    vmShadowOn: false, rigs: new Map() }, paused: true, menu: { el: {}, isOpen: true } };
  for (const field of ['_loadoutRequest', '_benchRunning']) {
    g[field] = true; await prepareLoadout(g); g[field] = false;
  }
  const skip = prepareLoadout(g);
  g.menu.el.inert = true;
  await tick(50); await skip;
  assert.equal(compiles, 0);
  g.menu.el.inert = false;
  const warm = prepareLoadout(g);
  await tick(50);
  assert.equal(compiles, 1);
  assert.equal(reads, 0);
  ready = true;
  await tick(20); await warm;
  assert.equal(reads, 1);
  for (const gpu of [true, false]) {
    parallel = gpu;
    for (const stop of ['obsolete', 'resume', 'hidden', 'loss', 'restored', 'timeout']) {
      ready = false;
      const job = prepareLoadout(g);
      await tick(50);
      if (stop === 'obsolete') g.inventory = [];
      if (stop === 'resume') g.paused = false;
      // The next poll would succeed, but backgrounding must skip the driver read.
      if (stop === 'hidden') { document.hidden = true; ready = true; }
      if (stop === 'loss') lost = true;
      if (stop === 'restored') r.info = { programs: [] };
      await tick(stop === 'timeout' ? 2000 : 20);
      await job;
      document.hidden = false;
      g.paused = true;
      lost = false;
      assert.equal(reads, 1);
    }
  }
  assert.equal(deleted, 6);
});

test('paused edits warm only restored images, yield on software and stop on resume', async t => {
  globalThis.document ??= {};
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(performance, 'now', () => 0);
  const tick = async ms => { t.mock.timers.tick(ms); await new Promise(setImmediate); };
  const images = Array.from({ length: 5 }, () => new T.Texture({ width: 1024, height: 1024 }));
  const previous = globalThis.createImageBitmap;
  t.after(() => {
    if (previous) globalThis.createImageBitmap = previous;
    else delete globalThis.createImageBitmap;
  });
  globalThis.createImageBitmap = async () => ({ width: 256, height: 256 });
  const [selected, skipped, onBot] = [new T.Group(), new T.Group(), new T.Group()];
  for (const [root, maps] of [[selected, images.slice(0, 3)], [skipped, [images[0].clone()]], [onBot, images.slice(3)]]) {
    for (const map of maps) {
      map.flipY = false;
      root.add(new T.Mesh(undefined, new T.MeshStandardMaterial({ map })));
    }
    await prepareBotMaps({ gun: root, root }, 256);
    keepOriginalMaps(root);
  }
  const uploads = [];
  let busy = true, deleted = 0;
  const gl = { isContextLost: () => false, TIMEOUT_EXPIRED: 1, fenceSync: () => ({}), flush() {},
    CONDITION_SATISFIED: 2, clientWaitSync: () => busy ? 1 : 2, deleteSync() { deleted++; } };
  const r = {
    info: { programs: [], memory: { textures: 0 } }, getContext: () => gl,
    initTexture(texture) { uploads.push(texture); this.info.memory.textures++; },
    getRenderTarget() {}, getActiveCubeFace() {}, getActiveMipmapLevel() {}, setRenderTarget() {},
    compile: () => [],
  };
  const g = {
    renderer: { renderer: r, composer: {}, gpuInfo: { software: true } },
    viewmodel: { vmSun: { castShadow: false }, rigs: new Map() },
    gunModels: { src: { selected, skipped, onBot } },
    bots: [{ model: { _propSource: onBot } }, { model: { _propSource: selected } }],
    menu: { isOpen: true, el: {} }, paused: true, inventory: [],
  };
  g.inventory = [{ stats: { model: 'onBot' } }];
  const obsolete = prepareLoadout(g);
  g.inventory = [{ stats: { model: 'selected' } }];
  const job = prepareLoadout(g);
  await tick(31);
  assert.equal(uploads.length, 0);
  await tick(1);
  await obsolete;
  assert.equal(uploads.length, 0, 'uploaded while the software queue was busy');
  g.recovery = { blocked: true };
  busy = false;
  await tick(16);
  await job;
  assert.equal(uploads.length, 0, 'uploaded behind a recovery dialog');
  g.recovery.blocked = false;
  const recovered = prepareLoadout(g);
  await tick(32);
  assert.deepEqual(uploads, images.slice(0, 2));
  g.paused = false;
  await tick(1);
  await recovered;
  assert.equal(uploads.length, 2);
  g.paused = true;
  const retry = prepareLoadout(g);
  await tick(32);
  assert.equal(uploads.length, 3);
  await tick(1);
  assert.equal(uploads.length, 5);
  await tick(1);
  await retry;
  assert.equal(pendingOriginalMaps(selected).size, 0);
  assert.equal(pendingOriginalMaps(onBot).size, 0);
  assert.equal(pendingOriginalMaps(skipped).size, 1);
  const done = prepareLoadout(g);
  await tick(32);
  await done;
  assert.deepEqual(uploads, images);
  assert.equal(deleted, 4);
});

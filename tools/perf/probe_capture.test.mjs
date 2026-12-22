// node --test tools/perf/probe_capture.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import { mergeFlatTransparent, stableShaderSource } from '../../src/render/BootCompile.js';
import { probeCapture, setupProbes, probeUniforms, setupLevelProbes, probeEstimateGlsl } from '../../src/render/SceneProbes.js';
import { CubeUVPMREMGenerator } from '../../src/render/CubeUVPMREM.js';
import { probeCacheKey } from '../../src/render/ProbeCache.js';

globalThis.window ??= {};
const hooks = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Game } = await import('../../src/game/Game.js');
hooks.deregister();

const glass = (extra = {}) => new THREE.MeshPhysicalMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, ...extra });

test('only single-facing transparent meshes drop the back-face pass unless the map opts in', () => {
  const scene = new THREE.Scene();
  const panes = glass(), slab = glass(), box = glass(), solid = glass({ depthWrite: true }), instanced = glass(), turned = glass();
  // Two parallel panes in separate meshes, each a single plane.
  const a = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), panes);
  const b = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), panes);
  b.position.z = -3;
  b.rotation.y = Math.PI; // facing the other way is fine: each object draws on its own
  // A pane modelled with both faces needs back-then-front ordering.
  const front = new THREE.PlaneGeometry(1, 1), back = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI).translate(0, 0, -0.01);
  const two = new THREE.BufferGeometry().copy(front);
  two.setIndex([...front.index.array, ...back.index.array.map(i => i + 4)]);
  two.setAttribute('position', new THREE.Float32BufferAttribute([...front.attributes.position.array, ...back.attributes.position.array], 3));
  const c = new THREE.Mesh(two, slab);
  const d = new THREE.Mesh(new THREE.BoxGeometry(), box);
  const e = new THREE.Mesh(new THREE.BoxGeometry(), solid);
  // Instances that turn the plane have several facings in one draw.
  const f = new THREE.InstancedMesh(new THREE.PlaneGeometry(), instanced, 2);
  f.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 0, 4));
  const g = new THREE.InstancedMesh(new THREE.PlaneGeometry(), turned, 2);
  g.setMatrixAt(1, new THREE.Matrix4().makeRotationY(Math.PI / 2));
  scene.add(a, b, c, d, e, f, g);
  assert.deepEqual(mergeFlatTransparent(scene), [panes, instanced]);
  assert.ok(panes.forceSinglePass && !slab.forceSinglePass && !box.forceSinglePass && !turned.forceSinglePass);
  assert.deepEqual(mergeFlatTransparent(scene, true), [slab, box, turned]);
  assert.equal(solid.forceSinglePass, false, 'a depth-writing material keeps its back faces');
});

test('the capture job stops at a pass boundary, slices between frames and leaves the pool as it was', () => {
  setupProbes([{ pos: [0, 1, 0], min: [-5, -1, -5], max: [5, 4, 5] }, { pos: [8, 1, 0], min: [5, -1, -5], max: [12, 4, 5] }], 16);
  const scene = new THREE.Scene();
  const level = { group: new THREE.Group(), sky: null, motions: [] };
  scene.add(level.group);
  const actor = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  scene.add(actor);
  const slot = { light: new THREE.PointLight(0x123456, 3, 7, 2), src: 'lamp', fade: 0.5, fading: true };
  slot.light.position.set(1, 2, 3);
  const pool = { logical: [], slots: [slot], _visibleChain: () => true };
  const renders = [], seen = [];
  let target = null, now = 0;
  const r = {
    coordinateSystem: THREE.WebGLCoordinateSystem, xr: { enabled: false }, autoClear: true,
    info: { autoReset: true, render: { calls: 0 } }, shadowMap: { enabled: false },
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget(t) { target = t; }, clear() {},
    render(s) {
      renders.push(s === scene ? 'face' : 'blit');
      seen.push(actor.visible);
      pvs.during.push(pvs.enabled);
      this.info.render.calls++;
      now += 10;
    },
  };
  const pvs = { enabled: true, during: [], disable() { this.enabled = false; }, enable() { this.enabled = true; } };
  const game = { renderer: { renderer: r, scene }, level, lightPool: pool, pvs };
  // PMREM needs a GL context; stand in for it with a texture.
  const pmrem = CubeUVPMREMGenerator.prototype;
  const original = pmrem.fromCubemap;
  pmrem.fromCubemap = () => { renders.push('pmrem'); return { texture: new THREE.Texture(), dispose() {} }; };
  const realNow = performance.now;
  performance.now = () => now;
  try {
    probeUniforms.uProbeOn.value = 0;
    const job = probeCapture(game);
    assert.equal(job.passSteps, 14);
    assert.equal(job.step(Infinity, job.passSteps), false);
    assert.equal(probeUniforms.uProbeOn.value, 1, 'the first pass is published');
    assert.equal(renders.filter(x => x === 'face').length, 12);
    assert.ok(seen.every(v => v === false), 'only the level draws into a probe');
    assert.ok(actor.visible);
    assert.equal(r.autoClear, true);
    assert.deepEqual([slot.src, slot.fade, slot.fading, slot.light.intensity, slot.light.distance], ['lamp', 0.5, true, 3, 7]);
    assert.deepEqual(slot.light.position.toArray(), [1, 2, 3]);
    assert.ok(!pvs.during.includes(true), 'a probe draws the whole level');
    assert.equal(pvs.enabled, true, 'visibility is back on between slices');
    // A budget smaller than one face still renders one step per call.
    const before = renders.length;
    assert.equal(job.step(0), false);
    assert.equal(renders.length, before + 1);
    let steps = 1;
    while (!job.step(0)) steps++;
    assert.equal(steps + 1, 14);
    assert.equal(job.result.passes, 2);
    assert.equal(job.step(0), true, 'a finished job stays finished');
    // After a restore: one pass of faces only, no prefilter, the atlas kept.
    const atlas = probeUniforms.uProbeAtlas.value;
    renders.length = 0;
    const warm = probeCapture(game, { warm: true, size: 16 });
    assert.equal(warm.passSteps, 6, 'one cube reaches the whole map');
    assert.equal(warm.step(Infinity), true);
    assert.deepEqual([...new Set(renders)], ['face']);
    assert.equal(renders.length, 6);
    assert.equal(probeUniforms.uProbeAtlas.value, atlas);
    assert.equal(warm.result.warm, true);
  } finally {
    pmrem.fromCubemap = original;
    performance.now = realNow;
    setupProbes(null);
  }
});

test('a program sent to the driver carries no material name', () => {
  const sent = [];
  const gl = { shaderSource(shader, text) { sent.push([this, shader, text]); } };
  stableShaderSource(gl);
  stableShaderSource(gl); // idempotent
  const body = '#define STANDARD\nvoid main() {}\n';
  for (const name of ['Barrel_02', 'military_crate_m_01', ''])
    gl.shaderSource('s', `#version 300 es\n#define SHADER_TYPE MeshStandardMaterial\n#define SHADER_NAME ${name}\n` + body);
  assert.equal(new Set(sent.map(s => s[2])).size, 1);
  assert.equal(sent[0][2], '#version 300 es\n#define SHADER_TYPE MeshStandardMaterial\n' + body);
  assert.equal(sent[0][0], gl);
  assert.equal(sent[0][1], 's');
});

test('a cached atlas yields between cells, restores the target and only publishes a complete image', async () => {
  globalThis.__BUILD_STAMP__ = 'restore-test';
  const original = window.__probeCache, before = probeUniforms.uProbeAtlas.value;
  try {
    const cache = await import('../../src/render/ProbeCache.js?restore-test');
    const cells = Array.from({length:3}, (_, i) => ({pos:[i,0,0], min:[-1,-1,-1], max:[3,1,1]}));
    for (const lost of [true, false]) {
      probeUniforms.uProbeAtlas.value = null;
      const { w, h } = setupProbes(cells, 16);
      const old = {};
      let target = old, draws = 0, disposed = 0;
      const r = {
        info:{}, autoClear:true, getRenderTarget:()=>target,
        getActiveCubeFace:()=>4, getActiveMipmapLevel:()=>1,
        getContext:()=>({isContextLost:()=>false}),
        setRenderTarget(t, face, mip) {
          if (t === old) assert.deepEqual([face,mip],[4,1]);
          target = t;
        },
        render(scene) {
          assert.notEqual(target,old);
          assert.equal(probeUniforms.uProbeOn.value,0);
          scene.children[0].material.uniforms.src.value.addEventListener('dispose',()=>disposed++);
          draws++;
        },
      };
      const game = { mapId:'tideway', renderer:{ renderer:r,scene:new THREE.Scene() } };
      window.__probeCache.state.record = {
        desc:cache.probeCacheKey(game), cells:cells.map(()=>new Uint8Array(w*h*4)),
      };
      const done = cache.restoreProbes(game);
      assert.equal(draws,1);
      assert.equal(disposed,1);
      assert.equal(target,old);
      assert.equal(r.autoClear,true);
      if (lost) r.info = {};
      assert.equal(await done,!lost);
      assert.equal(draws,lost ? 1 : 3);
      assert.equal(disposed,draws);
      assert.equal(probeUniforms.uProbeOn.value,lost ? 0 : 1);
    }
  } finally {
    delete globalThis.__BUILD_STAMP__;
    window.__probeCache = original;
    probeUniforms.uProbeAtlas.value = before;
    setupProbes(null);
  }
});

test('no cache key without a build stamp', () => {
  setupProbes([{ pos: [0, 1, 0], min: [-1, -1, -1], max: [1, 1, 1] }], 16);
  try { assert.equal(probeCacheKey({ mapId: 'tideway', renderer: {} }), null); } finally { setupProbes(null); }
});

test('Play waits for a restored load\'s probe warm-up and an update outside the lobby finishes it', async () => {
  globalThis.document ??= Object.assign(new EventTarget(), { hidden: false });
  const game = new Game(new EventTarget(), {});
  let finish;
  game._probeJob = {};
  game._probeWork = new Promise(resolve => { finish = resolve; });
  const starts = [];
  game._beginMatch = key => starts.push(key);
  game.match = { state: 'idle' };
  game._rigsReady = true;
  const pending = game.startMatch('range');
  await new Promise(setImmediate);
  assert.deepEqual(starts, []);
  assert.equal(game._probeWaiters, 1);
  game._probeJob = null;
  finish();
  await pending;
  assert.deepEqual(starts, ['range']);
  assert.equal(game._probeWaiters, 0);

  let finished = 0;
  game._probeJob = {};
  game.finishProbes = () => { finished++; game._probeJob = null; };
  game.menu = { isOpen: true };
  game.input = { consumeMouse() { throw new Error('stop'); } };
  game.renderer = { renderer: { info: { reset() {} } } };
  window.__qaSkipRender = true;
  assert.throws(() => game.update(0.016), /stop/);
  assert.equal(finished, 0, 'the lobby keeps warming up in slices');
  game.menu.isOpen = false;
  assert.throws(() => game.update(0.016), /stop/);
  assert.equal(finished, 1);
  delete window.__qaSkipRender;
});

test('warm captures stay sliced when Play waits and can be discarded on a direct transition', async t => {
  const requested = [];
  const previous = globalThis.requestAnimationFrame;
  t.after(() => {
    if (previous) globalThis.requestAnimationFrame = previous;
    else delete globalThis.requestAnimationFrame;
  });
  globalThis.requestAnimationFrame = cb => { requested.push(cb); };
  for (const software of [false,true]) {
    const budgets = [];
    let released = 0;
    const game = Object.create(Game.prototype);
    game.renderer = {renderer:{info:{},getContext:()=>({})},gpuInfo:{software}};
    game._probeWaiters = 1;
    game._warmProbes({
      step(budget){budgets.push(budget); return false;},
      cancel(){released++;},
    });
    requested.shift()();
    game.finishProbes();
    await game._probeWork;
    requested.shift()();
    assert.deepEqual(budgets,[software ? 0 : 4]);
    assert.equal(released,1);
    assert.equal(game._probeJob,null);
  }
});

test('software reflections fit a quarter-sized atlas while keeping every room and mirror', () => {
  const defs = Array.from({ length: 9 }, (_, i) => ({
    pos: [i, 1, 0], min: [i-1, 0, -1], max: [i+1, 2, 1], mirror: i === 8 ? 7 : undefined
  }));
  try {
    for (const software of [false, true]) {
      const layout = setupLevelProbes(defs, { software });
      const face = software ? 128 : 256;
      assert.deepEqual([layout.size, layout.cols, layout.rows], [face, 2, 4]);
      assert.equal(layout.w * layout.h * 8 * 8, (software ? 12 : 48) * 1024 ** 2);
      assert.equal(probeUniforms.uProbeCount.value, 9);
      assert.equal(probeUniforms.uProbeParam.value[8].z, 1);
      assert.ok(probeEstimateGlsl().includes('#define PROBE_MAX_MIP '+Math.log2(face).toFixed(1)));
    }
    assert.equal(setupLevelProbes(null, { software: true }), null);
  } finally { setupProbes(null); }
});

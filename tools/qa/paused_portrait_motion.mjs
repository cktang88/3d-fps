// Run with node tools/qa/paused_portrait_motion.mjs.
import assert from 'node:assert/strict';
import { Vector2, Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';

const { g, lock, equip } = await inputFixture(['vss']);
const { Renderer, GradeEffect, SharpenEffect } = await import('../../src/render/Renderer.js');
const r = Object.setPrototypeOf(g.renderer, Renderer.prototype);
const view = r.viewCamera,
  world = r.camera;
const size = new Vector2(1280, 720),
  unit = () => ({ setSize() {} });
let pr = 1,
  writes = 0;
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 });
Object.assign(r.renderer, {
  getSize: v => v.copy(size),
  getPixelRatio: () => pr,
  getDrawingBufferSize: v => v.copy(size).multiplyScalar(pr).floor(),
  setDrawingBufferSize(w, h, p) {
    writes++;
    size.set(w, h);
    pr = p;
  },
  setViewport() {},
  setScissor() {},
});
const pass = () => ({ ...unit(), getDepthTexture() {}, setDepthTexture() {} });
Object.assign(r, {
  settings: g.settings,
  upscaling: 'off',
  dynScale: 1,
  features: { pip: 0 },
  worldPass: pass(),
  hdrPass: pass(),
  viewPass: pass(),
  aoPass: {},
  sharpenPass: {},
  fsrPass: { setOutputSize() {} },
  noise: { blendMode: { opacity: { value: 0 } } },
  lens: { uniforms: new Map([['aspect', {}]]) },
  grade: new GradeEffect(),
  sharpen: new SharpenEffect(),
  composer: { inputBuffer: unit(), outputBuffer: unit(), depthRenderTarget: unit(), passes: [] },
  resetFrameTiming() {},
});
r.renderer.info.reset = () => {};
function resize(w, h) {
  globalThis.innerWidth = w;
  globalThis.innerHeight = h;
  r.resize();
}
function tick(n = 1) {
  for (let i = 0; i < n; i++) g.update(1 / 60);
}
g.match = { state: 'live', update() {} };
resize(1280, 720);
assert.equal(r.noise.blendMode.opacity.value, 0.02);
equip();
tick(60);
const fp = g.viewmodel.rig.fp,
  mesh = fp.mesh,
  skeleton = mesh.skeleton;
view.updateMatrixWorld(true);
skeleton.update();
const { skinWeight, skinIndex } = mesh.geometry.attributes,
  rim = [];
for (let i = 0; i < skinIndex.count; i++) {
  const a = skeleton.bones[skinIndex.getX(i)],
    b = skeleton.bones[skinIndex.getY(i)];
  if (skinWeight.getY(i) > 0.2 && a.name.startsWith('UpArm_') && b.name.startsWith('Arm_')) rim.push(i);
}
assert(rim.length);
const state = () => [
  g.time,
  g.frame,
  g.fpcam.time,
  g.fpcam.fovCurrent,
  g.viewmodel.time,
  ...world.position.toArray(),
  ...world.quaternion.toArray(),
  ...view.position.toArray(),
  ...view.quaternion.toArray(),
  ...skeleton.bones.flatMap(b => [
    ...b.position.toArray(),
    ...b.quaternion.toArray(),
    ...b.matrix.elements,
    ...b.matrixWorld.elements,
  ]),
];
const before = state(),
  palette = skeleton.boneMatrices.slice();
const matrix = view.projectionMatrix,
  inverse = view.projectionMatrixInverse,
  ref = skeleton.boneMatrices;
function frozen() {
  assert.equal(view.projectionMatrix, matrix);
  assert.equal(view.projectionMatrixInverse, inverse);
  assert.equal(skeleton.boneMatrices, ref);
  const after = state(),
    delta = Math.max(...after.map((x, i) => Math.abs(x - before[i])));
  assert(delta < 1e-7, 'a camera or skeletal transform persisted ' + delta);
  const diff = Math.max(...palette.map((x, i) => Math.abs(x - ref[i])));
  assert(diff < 1e-7, 'stale skinning matrices after paused redraw ' + diff);
}
const point = new Vector3();
let draws = 0,
  throwOnce = false;
r.render = dt => {
  draws++;
  assert.equal(dt, 0);
  view.updateMatrixWorld(true);
  skeleton.update();
  const expected =
    view.aspect < 1
      ? (Math.tan((52 * Math.PI) / 360) * view.aspect) / (0.36 * 0.7 + 0.3 * Math.tan((52 * Math.PI) / 360))
      : 1;
  assert(Math.abs(view.zoom - expected) < 1e-8, 'stale portrait projection ' + view.zoom);
  for (const i of rim) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(view);
    assert(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) >= 1, 'sleeve boundary visible');
  }
  if (throwOnce) {
    throwOnce = false;
    throw new Error('simulated failure');
  }
};
function checkDraws(count) {
  tick(60);
  assert.equal(draws, count);
  frozen();
}
window.__qaSkipRender = false;
lock(false);
checkDraws(1);
resize(390, 844);
checkDraws(2);
r.settings.fsrViewmodel = 'output';
r.upscaling = 'quality';
globalThis.devicePixelRatio = 2;
resize(390, 844);
assert.equal(r.fsrPass.viewmodel.camera, view);
checkDraws(3);
resize(1280, 720);
checkDraws(4);
resize(390, 844);
throwOnce = true;
assert.throws(() => tick(), /simulated failure/);
frozen();
checkDraws(6);
resize(0, 0);
checkDraws(7);
resize(390, 844);
checkDraws(8);
console.log(
  'Production resize, FSR alias, frozen transforms, skinning palette and retry passed.',
  draws,
  'draw attempts,',
  writes,
  'canvas writes.',
);

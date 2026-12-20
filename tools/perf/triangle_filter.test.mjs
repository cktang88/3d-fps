import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { drawBatchRuns } from '../../src/render/BatchDraws.js';
import { installTriangleFilter } from '../../src/render/TriangleFilter.js';

function fixture() {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([
    -0.5, -0.5, -1, 0.5, -0.5, -1, 0, 0.5, -1,
    2, 0, -1, 3, 0, -1, 2, 1, -1,
    0, 0, -1, 0.001, 0, -1, 0, 0.001, -1,
  ], 3));
  // Front face, its reverse, offscreen face, tiny face between pixel centres.
  g.setIndex([0, 1, 2, 2, 1, 0, 3, 4, 5, 6, 7, 8]);
  const m = new T.MeshStandardMaterial(), o = new T.Mesh(g, m);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  const target = { samples: 0 }, ix = g.index;
  let drawn;
  const renderer = {
    isWebGLRenderer: true,
    getContext: () => ({ getContextAttributes: () => ({ antialias: false }) }),
    getRenderTarget: () => target,
    getCurrentViewport: v => v.set(0, 0, 100, 100),
    renderBufferDirect(camera, scene, geometry) {
      if (this.fail) throw new Error('draw failed');
      const { start, count } = geometry.drawRange;
      drawn.push(...geometry.index.array.slice(start, start + count));
    },
  };
  const stats = installTriangleFilter(renderer, { minTriangles: 1, pixelCenters: true });
  function draw(obj = o, mat = m, group = null) {
    drawn = [];
    renderer.renderBufferDirect(camera, null, g, mat, obj, group);
    assert.equal(g.index, ix);
    return drawn;
  }
  return { g, m, o, ix, renderer, stats, draw, target };
}

test('filter honours winding, mirrors, MSAA and cache invalidation', () => {
  const { draw, stats, target, m, o, ix } = fixture();
  assert.deepEqual(draw(), [0, 1, 2]);
  assert.deepEqual(draw(), [0, 1, 2]);
  assert.equal(stats.reused, 1);
  assert.equal(stats.uploads, 1);
  target.samples = 4;
  assert.deepEqual(draw(), [0, 1, 2, 6, 7, 8]);
  target.samples = 0;
  m.side = T.BackSide;
  assert.deepEqual(draw(), [2, 1, 0]);
  m.side = T.DoubleSide;
  assert.deepEqual(draw(), [0, 1, 2, 2, 1, 0]);
  m.side = T.FrontSide;
  o.matrixWorld.makeScale(-1, 1, 1);
  o.modelViewMatrix.copy(o.matrixWorld);
  assert.deepEqual(draw(), [0, 1, 2]);
  ix.setX(3, 0); ix.setX(5, 2); ix.needsUpdate = true;
  assert.deepEqual(draw(), [0, 1, 2, 0, 1, 2]);
  o.modelViewMatrix.makeTranslation(10, 0, 0);
  assert.deepEqual(draw(), []);
});

test('custom vertices, groups and the disabled switch bypass filtering', () => {
  const { draw, stats, g, m, o, ix } = fixture();
  const all = [...ix.array];
  assert.deepEqual(draw(o, new T.ShaderMaterial()), all);
  assert.deepEqual(draw(o, new T.RawShaderMaterial()), all);
  assert.deepEqual(draw(new T.InstancedMesh(g, m, 1)), all);
  assert.deepEqual(draw(new T.SkinnedMesh(g, m)), all);
  assert.deepEqual(draw(o, m, { start: 0, count: 12 }), all);
  m.onBeforeCompile = () => {};
  assert.deepEqual(draw(), all);
  delete m.onBeforeCompile;
  stats.enabled = false;
  assert.deepEqual(draw(), all);
  assert.equal(stats.tested, 0);
});

test('each tile run uses its own range and restores the original buffers on exceptions', () => {
  const { renderer, draw, o, g, ix } = fixture();
  renderer.renderBufferDirect = drawBatchRuns(renderer.renderBufferDirect);
  o.userData.drawRuns = () => [0, 6, 9, 3];
  g.setDrawRange(0, 12);
  assert.deepEqual(draw(), [0, 1, 2]);
  renderer.fail = true;
  assert.throws(draw, /draw failed/);
  assert.equal(g.index, ix);
  assert.deepEqual(g.drawRange, { start: 0, count: 12 });
});

test('packed staging reuses the draw buffer without changing tile order or selection', () => {
  const { o, ix, renderer, draw, stats, m } = fixture();
  Object.assign(stats, { batch: true, triangles: false, batchPacks: 0, batchReuses: 0, runsMerged: 0 });
  renderer.renderBufferDirect = drawBatchRuns(renderer.renderBufferDirect, stats);
  assert.equal(stats.stagingIndex(o), null);
  o.userData.drawRuns = () => [9, 3, 0, 3];
  o.userData.batchRanges = [];
  m.transparent = true;
  assert.equal(stats.stagingIndex(o), null);
  m.transparent = false;
  const staged = stats.stagingIndex(o);
  assert.notEqual(staged.array, ix.array);
  assert.equal(staged, stats.stagingIndex(o));
  assert.equal(stats.batchPacks, 0);
  assert.deepEqual(draw(), [6,7,8,0,1,2]);
  assert.deepEqual([...staged.array.slice(0,6)], [6,7,8,0,1,2]);
  assert.equal(stats.batchPacks, 1);
  stats.enabled = false;
  assert.equal(stats.stagingIndex(o), null);
});

test('packed tile indices preserve LOD order, invalidate on changes and restore after failure', () => {
  const { g, m, o, ix, renderer, draw, stats } = fixture();
  const runs = [0, 3, 9, 3];
  o.userData.drawRuns = () => runs;
  o.userData.batchRanges = [];
  g.setDrawRange(3, 6);
  Object.assign(stats, { batch: true, triangles: false, batchPacks: 0, batchReuses: 0, runsMerged: 0 });
  renderer.renderBufferDirect = drawBatchRuns(renderer.renderBufferDirect, stats);
  assert.deepEqual(draw(), [0, 1, 2, 6, 7, 8]);
  assert.deepEqual(draw(), [0, 1, 2, 6, 7, 8]);
  assert.equal(stats.batchPacks, 1);
  assert.equal(stats.batchReuses, 1);
  assert.equal(stats.runsMerged, 2);
  assert.equal(stats.tested, 0);
  runs[2] = 6; // A second camera reuses the array with a different tile.
  assert.deepEqual(draw(), [0, 1, 2, 3, 4, 5]);
  ix.setX(6, 4);
  ix.needsUpdate = true;
  assert.deepEqual(draw(), [0, 1, 2, 4, 4, 5]);
  assert.equal(stats.batchPacks, 3);
  stats.triangles = true;
  assert.deepEqual(draw(), [0, 1, 2]);
  renderer.fail = true;
  assert.throws(draw, /draw failed/);
  assert.equal(g.index, ix);
  assert.deepEqual(g.drawRange, { start: 3, count: 6 });
  renderer.fail = false;
  stats.triangles = false;
  const merged = stats.runsMerged;
  m.wireframe = true;
  assert.deepEqual(draw(), [0, 1, 2, 4, 4, 5]);
  m.wireframe = false;
  stats.enabled = false;
  assert.deepEqual(draw(), [0, 1, 2, 4, 4, 5]);
  assert.equal(stats.runsMerged, merged);
});

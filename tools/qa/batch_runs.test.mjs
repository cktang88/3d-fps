import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drawBatchRuns } from '../../src/render/BatchDraws.js';
import { loadMap } from './depot_fixture.mjs';

const clip = new THREE.Matrix4(), view = new THREE.Frustum(), eye = new THREE.Vector3();

function camera(fov, x, z, yawDeg, aspect = 16 / 9) {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.05, 1500);
  c.position.set(x, 1.65, z);
  c.rotation.set(-0.04, yawDeg * Math.PI / 180, 0, 'YXZ');
  c.updateMatrixWorld();
  return c;
}

// Mirrors the bound in visibleRuns: a piece of size s at distance d covers
// s / (d * tan(fov / 2)) of half the viewport height.
const reach = (c) => c.zoom / (0.0056 * Math.tan(THREE.MathUtils.DEG2RAD * c.fov / 2));

test('static batches draw every visible tile run and fewer triangles than one span', async (t) => {
  const game = await loadMap('tideway');
  t.after(() => game.physics.world.free());
  const meshes = [];
  game.level.group.traverse((o) => { if (o.isMesh && o.userData.drawRuns) meshes.push(o); });
  assert(meshes.length > 8, 'Expected tiled detail and level batches');

  const fast = { enabled: true, batch: true, batchPacks: 0, batchReuses: 0, runsMerged: 0 };
  let original, expected, calls;
  const packed = drawBatchRuns((eye, world, geometry) => {
    calls++;
    const { start, count } = geometry.drawRange;
    const submitted = geometry.index.array.subarray(start, start + count);
    let offset = 0;
    for (let i = 0; i < expected.length; i += 2) {
      const first = expected[i], n = expected[i + 1];
      assert.deepEqual(submitted.subarray(offset, offset + n), original.array.subarray(first, first + n));
      offset += n;
    }
    assert.equal(offset, count);
  }, fast);
  const views = [camera(80, -35.9, 0.8, 270), camera(80, 0, 0, 0), camera(80, -12.6, 17.5, 90), camera(12, -12.6, 17.5, 90)];
  for (const cam of views) {
    let runs = 0, drawn = 0, span = 0, lod = 0;
    calls = 0;
    for (const mesh of meshes) {
      const g = mesh.geometry, count = g.index.count, main = mesh.userData.mainCount ?? count;
      const list = [...mesh.userData.drawRuns(cam)];
      original = g.index;
      expected = list;
      const before = calls;
      packed(cam, null, g, mesh.material, mesh, null);
      assert.equal(g.index, original);
      assert.equal(calls - before, list.length ? 1 : 0);
      for (let i = 0; i < list.length; i += 2) {
        const [start, n] = [list[i], list[i + 1]];
        assert(start % 3 === 0 && n % 3 === 0 && n > 0 && start + n <= count, 'Invalid run in ' + mesh.name);
        // Full-detail runs come first; simplified copies only touch them at the region boundary.
        const prev = i ? list[i - 2] + list[i - 1] : -1;
        if (i) assert(start > prev || (start === main && prev === main), 'Overlapping or touching runs in ' + mesh.name);
        assert(start + n <= main || start >= main, 'Run crosses into the simplified copies in ' + mesh.name);
        if (start >= main) lod += n / 3;
        drawn += n / 3;
      }
      runs += list.length / 2;
      assert(list.length <= 48, 'Unbounded draws in ' + mesh.name);
      // Every tile in view and above the size limit lies inside a run.
      clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(mesh.matrixWorld);
      view.setFromProjectionMatrix(clip);
      eye.setFromMatrixPosition(cam.matrixWorld);
      const covers = (a, b) => { for (let i = 0; i < list.length; i += 2) if (a >= list[i] && b <= list[i] + list[i + 1]) return true; return false; };
      const touches = (a, b) => { for (let i = 0; i < list.length; i += 2) if (a < list[i] + list[i + 1] && b > list[i]) return true; return false; };
      for (const r of mesh.userData.batchRanges) {
        if (!view.intersectsBox(r.box) || r.box.distanceToPoint(eye) > r.size * reach(cam)) continue;
        // No visible tile ever draws both in full and as its simplified copy.
        if (r.lodEnd > r.lodStart) assert(!(touches(r.start, r.end) && touches(r.lodStart, r.lodEnd)), `Tile ${r.start}-${r.end} drawn twice in ${mesh.name}`);
        const inside = covers(r.start, r.end) || (r.lodStart !== undefined && covers(r.lodStart, r.lodEnd));
        assert(inside, `Visible tile ${r.start}-${r.end} not drawn in ${mesh.name}`);
      }
      // The single trimmed range the old path drew.
      mesh.onBeforeRender(null, null, cam, g);
      span += Math.min(g.drawRange.count, count - g.drawRange.start) / 3;
      mesh.onAfterRender();
    }
    assert(drawn < span, `Runs drew ${drawn} triangles, the span ${span}`);
    t.diagnostic(`fov ${cam.fov}: ${Math.round(span / 1000)}k → ${Math.round(drawn / 1000)}k triangles (${Math.round(lod / 1000)}k simplified) in ${runs} runs, ${calls} packed draws`);
  }
});

test('the run wrapper issues one draw per run and restores the draw range', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setDrawRange(30, 300);
  const object = { frustumCulled: true, userData: { drawRuns: () => [0, 9, 60, 21] } };
  const calls = [];
  const wrapped = drawBatchRuns(function (eye, world, g) { calls.push([g.drawRange.start, g.drawRange.count, this]); });
  const renderer = {};
  wrapped.call(renderer, {}, {}, geometry, {}, object, null);
  assert.deepEqual(calls, [[0, 9, renderer], [60, 21, renderer]]);
  assert.deepEqual(geometry.drawRange, { start: 30, count: 300 });
  // An empty list draws nothing; groups and unculled meshes keep one draw.
  object.userData.drawRuns = () => [];
  wrapped.call(renderer, {}, {}, geometry, {}, object, null);
  assert.equal(calls.length, 2);
  wrapped.call(renderer, {}, {}, geometry, {}, object, { start: 0, count: 3 });
  object.frustumCulled = false;
  wrapped.call(renderer, {}, {}, geometry, {}, object, null);
  assert.equal(calls.length, 4);
});

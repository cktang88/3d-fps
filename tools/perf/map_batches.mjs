// Node 24. node tools/perf/map_batches.mjs [map] [--clusters] [--original] [--scalar]
// Compare index submission and CPU cost on the shipped meshes.
// This excludes PVS, other objects, WebGL draw overhead and GPU work.
// For actual rendered frames use tools/qa/readme_views.mjs tideway --fast-render.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { detailWorker } from './detail_worker.mjs';
import { moduleWorker } from './module_worker.mjs';
import { queuePages, installPages } from '../../src/render/PageQueue.js';
import { decodeContacts, installContacts } from '../../src/render/ContactAtlas.js';
import { loadMap } from '../qa/depot_fixture.mjs';
import { joins, inspection } from '../qa/map_inspection.mjs';
import { views, cameraPose } from '../../src/world/MapViews.js';
import { drawBatchRuns } from '../../src/render/BatchDraws.js';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { wireUniforms } from '../../src/render/WireAA.js';
import { installTriangleFilter } from '../../src/render/TriangleFilter.js';

const map = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'tideway';
assert(Object.hasOwn(inspection,map),'Unknown map ' + map);
const game = await loadMap(map, {detailWorker});
const file = new URL('../../public/assets/contacts/'+map+'.bin', import.meta.url);
const atlas = decodeContacts(map, gunzipSync(await readFile(file)));
const {installed, expected} = installContacts(game.level.group, atlas);
assert.equal(installed, expected);
consolidateStaticShadows(game.level.group);
game.level.prepareDrawRanges();
if (map === 'tideway' && !process.argv.includes('--original')) {
  const factory = () => moduleWorker(new URL('../../src/render/PageWorker.js',import.meta.url));
  const module = process.argv.includes('--scalar') ? undefined :
    await WebAssembly.compile(await readFile(new URL('../../src/render/PageIndices.wasm', import.meta.url)));
  const stats = installPages(await queuePages(game.level, factory), module);
  console.log('Static page bytes',stats);
  assert(!stats.error && stats.meshes > 0);
}
const group = game.level.group, batches = [];
group.updateMatrixWorld(true);
group.traverse(m => { if (m.isMesh && (m.userData.clusterRun || (m.userData.drawRuns && m.userData.batchRanges))) batches.push(m); });
wireUniforms.uWireH.value = 1080;
const poses = [...(joins[map] ?? []), ...(views[map] ?? []), ...inspection[map]].map(cameraPose);
const aspect = 16/9, fov = 2 * Math.atan(Math.tan(95*Math.PI/360) / aspect) * 180 / Math.PI;
const eye = new THREE.PerspectiveCamera(fov, aspect, .05, 1500);
const frustum = new THREE.Frustum(), clip = new THREE.Matrix4();
let calls, submitted;
const renderer = {
  isWebGLRenderer:true, getContext:()=>({getContextAttributes:()=>({antialias:false})}),
  getRenderTarget:()=>null, getCurrentViewport:v=>v.set(0,0,1920,1080),
  renderBufferDirect(cam, world, g) {
    calls++;
    submitted += Math.min(g.drawRange.count, g.index.count - g.drawRange.start)/3;
  },
};
const f = installTriangleFilter(renderer, {pixelCenters:true, rigid:o=>o.userData.rigidDetail===true});
Object.assign(f, {batch:true, batchPacks:0, batchReuses:0, runsMerged:0, culledTriangles:0});
const draw = drawBatchRuns(renderer.renderBufferDirect, f);
function frame({pos,yaw,pitch}, step) {
  calls = submitted = 0;
  eye.position.set(pos[0]+step*.04, pos[1]+1.65, pos[2]);
  eye.rotation.set(pitch, yaw+step*.006, 0, 'YXZ');
  eye.updateMatrixWorld();
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse));
  for (const m of batches) {
    if (!m.layers.test(eye.layers) || !m.visible || !m.material.visible) continue;
    if (m.frustumCulled && !(m.intersectsFrustum?.(frustum) ?? frustum.intersectsObject(m))) continue;
    m.modelViewMatrix.multiplyMatrices(eye.matrixWorldInverse,m.matrixWorld);
    draw.call(renderer,eye,group,m.geometry,m.material,m,null);
  }
}

const mean = a => Math.round(a.reduce((sum,v)=>sum+v,0)/a.length);
console.log(map,poses.length,'views at native 1080p,',batches.length,'batches including wire');
const rows = [];
let baseline;
const modes = process.argv.includes('--clusters') ? ['batch','default'] : ['off','batch','default','combined'];
for (const mode of modes) {
  Object.assign(f, {enabled:mode!=='off', cullClusters:mode!=='batch', triangles:mode==='combined'});
  const draws = [], triangles = [];
  for (const pose of poses) frame(pose, 0); // build caches
  for (const pose of poses) {
    frame(pose, 0);
    assert(submitted > 0, "Missing batches in " + pose.name);
    draws.push(calls);
    triangles.push(submitted);
  }
  if (mode === 'batch') baseline = triangles;
  if (mode === 'default') triangles.forEach((n,i) => assert(n <= baseline[i], poses[i].name));
  // A thread clock can advance in ticks longer than one frame. Measure
  // the whole sweep, including the cut between successive viewpoints.
  const packs = f.batchPacks, steps = 16;
  const n = steps * poses.length, before = process.threadCpuUsage();
  for (const pose of poses) for (let step=0; step<steps; step++) frame(pose,step);
  const delta = process.threadCpuUsage(before);
  rows.push({ mode, calls:mean(draws), triangles:mean(triangles),
    regularRebuilds:((f.batchPacks-packs)/n).toFixed(1),
    movingCPUms:((delta.user+delta.system)/1000/n).toFixed(3) });
}
console.table(rows);
game.physics.world.free();

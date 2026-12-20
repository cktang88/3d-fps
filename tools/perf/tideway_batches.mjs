// Node 24. Compare index submission and CPU cost on the shipped meshes.
// This excludes PVS, other objects, WebGL draw overhead and GPU work.
// For actual rendered frames use tools/qa/readme_views.mjs tideway --fast-render.
import * as THREE from 'three';
import { loadMap } from '../qa/depot_fixture.mjs';
import { joins, inspection } from '../qa/map_inspection.mjs';
import { views, cameraPose } from '../../src/world/MapViews.js';
import { drawBatchRuns } from '../../src/render/BatchDraws.js';
import { wireUniforms } from '../../src/render/WireAA.js';
import { installTriangleFilter } from '../../src/render/TriangleFilter.js';

const game = await loadMap('tideway');
const group = game.level.group, batches = [];
group.updateMatrixWorld(true);
group.traverse(m => { if (m.isMesh && (m.userData.clusterRun || (m.userData.drawRuns && m.userData.batchRanges))) batches.push(m); });
wireUniforms.uWireH.value = 1080;
const poses = [...joins.tideway, ...views.tideway, ...inspection.tideway].map(cameraPose);
const aspect = 16/9, fov = 2 * Math.atan(Math.tan(95*Math.PI/360) / aspect) * 180 / Math.PI;
const eye = new THREE.PerspectiveCamera(fov, aspect, .05, 1500);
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
  for (const m of batches) {
    m.modelViewMatrix.multiplyMatrices(eye.matrixWorldInverse,m.matrixWorld);
    draw.call(renderer,eye,group,m.geometry,m.material,m,null);
  }
}

const mean = a => Math.round(a.reduce((sum,v)=>sum+v,0)/a.length);
console.log(poses.length,'views at native 1080p,',batches.length,'batches including wire');
const rows = [];
for (const mode of ['off','batch','default','combined']) {
  Object.assign(f, {enabled:mode!=='off', cullClusters:mode!=='batch', triangles:mode==='combined'});
  const draws = [], triangles = [];
  for (const pose of poses) frame(pose, 0); // build caches
  for (const pose of poses) {
    frame(pose, 0);
    draws.push(calls);
    triangles.push(submitted);
  }
  // A thread clock can advance in ticks longer than one frame. Measure
  // the whole sweep, including the cut between successive viewpoints.
  const packs = f.batchPacks, steps = 16;
  const n = steps * poses.length, before = process.threadCpuUsage();
  for (const pose of poses) for (let step=0; step<steps; step++) frame(pose,step);
  const delta = process.threadCpuUsage(before);
  rows.push({ mode, calls:mean(draws), triangles:mean(triangles),
    rebuildsPerFrame:((f.batchPacks-packs)/n).toFixed(1),
    movingCPUms:((delta.user+delta.system)/1000/n).toFixed(3) });
}
console.table(rows);
game.physics.world.free();

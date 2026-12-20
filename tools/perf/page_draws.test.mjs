import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { queuePages, installPages } from '../../src/render/PageQueue.js';
import { drawBatchRuns } from '../../src/render/BatchDraws.js';
import { installTriangleFilter } from '../../src/render/TriangleFilter.js';
import { moduleWorker } from './module_worker.mjs';
import { checkPages } from './check_pages.mjs';

const factory = () => moduleWorker(new URL('../../src/render/PageWorker.js', import.meta.url));

function level(n = 210000) {
  const group = new T.Group(), g = new T.BufferGeometry();
  // A visible triangle, one entirely outside the view, and a backwards
  // face. Each point sits on its own page, 256 pages apart so all three
  // compete for the same CPU projection cache slot.
  const vertices = 1025, ends = Uint32Array.from({length:vertices}, (_, i) => i+1);
  const p = new T.BufferAttribute(new Float32Array(vertices*3), 3);
  p.setXYZ(0, -1,-1,-4);
  p.setXYZ(256, 1,-1,-4);
  p.setXYZ(512, 0,1,-4);
  p.setXYZ(1, 8,0,-4);
  p.setXYZ(2, 7,0,-4);
  p.setXYZ(3, 7,1,-4);
  g.setAttribute('position', p);
  g.setAttribute('normal', new T.BufferAttribute(new Int16Array(vertices*3), 3, true));
  g.setAttribute('color', new T.Float16BufferAttribute(vertices*3, 3));
  g.setAttribute('ironContact', new T.BufferAttribute(new Uint16Array(5+vertices*2).subarray(5),2,true));
  const pattern = [0,256,512, 1,2,3, 0,512,256];
  g.setIndex(new T.BufferAttribute(Uint16Array.from({length:n}, (_, i) => pattern[i%9]),1));
  const o = new T.Mesh(g, new T.MeshStandardMaterial({vertexColors:true}));
  o.name = 'detail-powder';
  Object.assign(o.userData, {detailEnds:ends, rigidDetail:true, batchRanges:[],
    drawRuns:()=>[0,3000,3006,n-3006]});
  group.add(o);
  return {group, o, g, ends};
}

function harness() {
  const camera = new T.PerspectiveCamera(70,16/9,.1,100);
  camera.updateMatrixWorld();
  const chunks = [], materials = [];
  const r = {
    isWebGLRenderer:true, getContext:()=>({getContextAttributes:()=>({antialias:false})}),
    getRenderTarget:()=>null, getCurrentViewport:v=>v.set(0,0,1920,1080),
    renderBufferDirect(eye,scene,g,m) {
      materials.push(m);
      const {start, count} = g.drawRange;
      const ix = g.index.array.slice(start,start+count);
      assert(ix.length%3===0);
      chunks.push(ix);
    },
  };
  const flags = installTriangleFilter(r,{pixelCenters:true, rigid:()=>true});
  Object.assign(flags, {batch:true, batchPacks:0, batchReuses:0, runsMerged:0, culledTriangles:0});
  const draw = drawBatchRuns(r.renderBufferDirect,flags);
  return { flags, chunks, materials, camera, render(o,m=o.material) {
    chunks.length = 0;
    materials.length = 0;
    draw.call(r,camera,null,o.geometry,m,o,null);
    return chunks.flatMap(ix=>[...ix]);
  }};
}

for (const simd of [false,true]) test((simd ? 'SIMD' : 'Scalar') +
    ' page draws retain index order, clipped runs, overrides and switch changes', async () => {
  const scene = level(), {o,g,ends} = scene;
  const {flags, chunks, render, materials} = harness();
  const before = render(o);
  assert(before.length > 0 && before.length < g.index.count/2);
  const result = await queuePages(scene, factory);
  assert.equal(result.error, undefined);
  assert.equal(o.geometry, g, 'wait for glass and lighting');
  assert(g.attributes.position.array.byteLength);
  const module = simd && await WebAssembly.compile(await readFile(new URL('../../src/render/PageIndices.wasm', import.meta.url)));
  const stats = installPages(result, module);
  assert.equal(result.results.length, 0);
  assert.equal(stats.meshes, 1);
  const next = o.geometry;
  const stream = flags.pageStaging(next.pages).index.array;
  assert.equal(stream.byteLength, 768*1024);
  assert.equal(!!stats.arena, simd);
  assert.equal(stream.buffer === next.pages.spans.buffer, simd);
  assert.equal(stream.buffer === next.pages.local.buffer, simd);
  const attrs = Object.fromEntries(Object.entries(g.attributes).map(([k,a]) => [k,a.array]));
  const ids = checkPages(attrs, g.index.array, ends, next.pages);
  assert.deepEqual(render(o).map(id=>id/128), before);
  flags.triangles = false;
  const visible = [...ids.slice(0,3000), ...ids.slice(3006)];
  assert.deepEqual(render(o), visible);
  assert(chunks.every(x=>x.length<=196608));
  flags.enabled = false;
  assert.deepEqual(render(o), visible);
  assert.equal(chunks.length, 3);
  o.frustumCulled = false;
  next.setDrawRange(3,210000);
  const cover = new T.MeshBasicMaterial({side:T.DoubleSide});
  assert.deepEqual(render(o,cover), [...ids.slice(3)]);
  assert.notEqual(materials[0], cover);
  assert.equal(materials[0].side, T.DoubleSide);
  const shader = {vertexShader:'void main() {}', uniforms:{}};
  materials[0].onBeforeCompile(shader);
  assert.match(shader.vertexShader,/readPage\(uint\(gl_VertexID\)/);
  assert.equal(shader.uniforms.pageValues.value.image.data, next.pages.values);
  let disposed = 0;
  materials[0].addEventListener('dispose',()=>disposed++);
  cover.dispose();
  for (const t of Object.values(next.pages.textures)) t.value.addEventListener('dispose',()=>disposed++);
  next.dispose();
  assert.equal(disposed, 3);
  assert.equal(next.index, null);
  assert.deepEqual(next.drawRange,{start:3,count:210000});
});

test('a blocked worker or an unsupported stream retains the full original', async () => {
  const a=level(12000), b=level(12000);
  const fail = () => { throw Error('blocked worker'); };
  const stats = installPages(await queuePages(a,fail));
  assert.match(stats.error,/blocked worker/);
  assert.equal(a.o.geometry,a.g);
  b.g.setAttribute('glass',new T.BufferAttribute(new Uint8Array(b.g.attributes.position.count),1));
  const skipped = installPages(await queuePages(b,fail));
  assert.equal(skipped.error, undefined);
  assert.equal(skipped.meshes,0);
  assert.equal(b.o.geometry,b.g);
});

test('an interrupted streamed draw restores the geometry and range', async () => {
  const a=level(12000);
  assert.equal(installPages(await queuePages(a,factory)).meshes,1);
  const g=a.o.geometry;
  const draw=drawBatchRuns(()=>{throw Error('interrupted');},{enabled:false});
  assert.throws(()=>draw(null,null,g,a.o.material,a.o,null),/interrupted/);
  assert.equal(g.index,null);
  assert.deepEqual(g.drawRange,{start:0,count:Infinity});
});

test('SIMD projection agrees with full precision positions across cameras, winding and near-plane crossings', async () => {
  const a = level(30000);
  const {o, g, ends} = a;
  const h = harness();
  let seed = 17203;
  const random = () => (seed = seed*16807 % 2147483647)/2147483647;
  const xyz = g.attributes.position;
  for (let i=0; i<xyz.count; i++) xyz.setXYZ(i, 24*random()-12, 10*random()-5, 16*random()-12);
  for (let i=0; i<g.index.count; i++) g.index.setX(i, Math.floor(random()*xyz.count));
  // A fifth of triangles are always outside the top plane. This keeps
  // the reference path below its 90% cutoff for skipping a new upload.
  xyz.setXYZ(0,0,100,0);
  for (let i=0; i<g.index.count; i+=15) g.index.array.fill(0,i,i+3);
  // Each page has one vertex, so successive page IDs differ by 128.
  const module = await WebAssembly.compile(await readFile(new URL('../../src/render/PageIndices.wasm', import.meta.url)));
  const job = await queuePages(a, factory);
  assert.equal(ends.length,xyz.count);
  assert.equal(installPages(job, module).meshes,1);
  const compressed = o.geometry;
  for (let k=0; k<21; k++) {
    h.camera.fov = 17+random()*73;
    h.camera.updateProjectionMatrix();
    o.material.side = [T.FrontSide,T.BackSide,T.DoubleSide][k%3];
    o.matrixWorld.makeScale(k%2 ? -1 : 1,1,1);
    o.modelViewMatrix.makeRotationY(random()*6.28).multiply(o.matrixWorld).setPosition(0,0,-2);
    o.geometry = g;
    const expected = h.render(o);
    assert(expected.length > 0 && expected.length < g.index.count * .9);
    o.geometry = compressed;
    assert.deepEqual(h.render(o).map(id => id/128), expected);
  }
});

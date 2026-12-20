import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { detailWorker } from './detail_worker.mjs';
import { lodReady } from '../../src/render/Lod.js';
import { markClusters } from '../../src/render/ClusterBoxes.js';
import { combineDetail } from '../../src/world/DetailLayer.js';
import { finishDetails } from '../../src/world/DetailQueue.js';
import { prepareStaticBatch } from '../../src/world/StaticBatch.js';

function fixture(kind, size, wind = 0) {
  const mesh = new THREE.Mesh();
  mesh.material.transparent = kind === 'wire';
  mesh.material.userData.windMargin = wind;
  const parts = Array.from({length:size}, (_, i) => {
    const g = kind === 'wire' ? new THREE.CylinderGeometry(.006, .006, 3) : new THREE.BoxGeometry(2, 1, 2);
    g.translate(i%12 * 2, 0, -Math.floor(i/12) * 2);
    if (i%2) g.userData.detailUV = true;
    if (i === size-1) g.userData.localGlyph = true;
    if (i === 0) {
      g.deleteAttribute('normal');
      g.setAttribute('color', new THREE.Uint8BufferAttribute(new Uint8Array(g.attributes.position.count*3).fill(190),3,true));
    }
    return {geometry:g, tint:new THREE.Color(2.3, .023, .56)};
  });
  return {mesh, parts, kind};
}

function checkBatch(mesh, reference) {
  const a = mesh.geometry, b = reference.geometry;
  assert.deepEqual(a.index.array, b.index.array);
  assert.deepEqual(a.drawRange, b.drawRange);
  assert.deepEqual(a.boundingSphere, b.boundingSphere);
  assert.deepEqual(a.userData, b.userData);
  assert.deepEqual(Object.keys(a.attributes), Object.keys(b.attributes));
  for (const [key, v] of Object.entries(a.attributes)) {
    const old = b.attributes[key];
    assert.deepEqual(v.array, old.array, key);
    assert.equal(v.isFloat16BufferAttribute, old.isFloat16BufferAttribute);
    assert.equal(v.normalized, old.normalized);
    assert.equal(v.count, old.count);
  }
  for (const key of ['batchRanges','mainCount','drawBounds','clusterRun','rigidDetail'])
    assert.deepEqual(mesh.userData[key], reference.userData[key], key);
  for (const x of [0, 50, -21]) {
    const camera = new THREE.PerspectiveCamera(70,16/9,.1,200);
    camera.position.set(x,2,6);
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    assert.equal(mesh.intersectsFrustum(frustum), reference.intersectsFrustum(frustum));
    assert.deepEqual(mesh.userData.drawRuns?.(camera), reference.userData.drawRuns?.(camera));
  }
}

test('worker preserves detail buffers, LOD, glyphs, wind and ordered wire draws', async () => {
  await lodReady;
  const cases = [['wood',204],['stone',110,.36],['wire',17],['metal',1]];
  const jobs = cases.map(args => fixture(...args));
  const first = jobs[0].parts[0].geometry;
  assert.deepEqual(await finishDetails(jobs,'tideway',detailWorker),{worker:4,local:0});
  assert(first.index.array.byteLength, 'source buffers stay usable');
  assert(jobs[0].mesh.userData.mainCount > 0);
  for (const [i, args] of cases.entries()) {
    const {mesh,parts,kind} = fixture(...args);
    mesh.geometry = combineDetail(parts,kind);
    prepareStaticBatch(mesh,parts,{lod:true});
    markClusters(mesh);
    checkBatch(jobs[i].mesh,mesh);
  }
});

test('a blocked worker or failure on a later job keeps completed and pending meshes', async () => {
  const jobs = [fixture('metal',5),fixture('wire',8),fixture('stone',12)];
  let stopped = 0;
  const stats = await finishDetails(jobs,'tideway',() => {
    const w = detailWorker(), post = w.postMessage, terminate = w.terminate;
    w.postMessage = message => message.kind === 'wire' ? w.onerror({message:'lost'}) : post(message);
    w.terminate = () => { stopped++; terminate(); };
    return w;
  });
  assert.equal(stopped,1);
  assert.deepEqual(stats,{worker:1,local:2,error:'Error: lost'});
  const local = [fixture('metal',5),fixture('wire',8),fixture('stone',12)];
  const failed = await finishDetails(local,'tideway',() => { throw Error('blocked'); });
  assert.equal(failed.local,3);
  jobs.forEach(({mesh},i) => checkBatch(mesh,local[i].mesh));
});

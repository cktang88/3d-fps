import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { markClusters, clusterStep } from '../../src/render/ClusterBoxes.js';
import { drawBatchRuns } from '../../src/render/BatchDraws.js';
import { wireAA, wireUniforms } from '../../src/render/WireAA.js';
import { indexRigid } from '../../src/world/RigidBatch.js';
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

test('fixed batches opt into bounded runs by shape and material on every level', () => {
  const create = () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(8,48,32));
    mesh.material = new THREE.MeshStandardMaterial();
    return mesh;
  };
  const whole = create(), tiled = create(), wire = create();
  tiled.userData.drawRuns = () => [0,120];
  wireAA(wire.material);
  for (const m of [whole,tiled,wire]) markClusters(m);
  assert.deepEqual(whole.userData.clusterRun,[0,whole.geometry.index.count]);
  assert.equal(whole.userData.rigidDetail,true);
  assert.equal(tiled.userData.rigidDetail,true);
  assert.equal(tiled.userData.clusterRun,undefined);
  assert.deepEqual(wire.userData.clusterRun,whole.userData.clusterRun);
  assert.equal(wire.userData.rigidDetail,undefined);
  assert.equal(clusterStep(9000,false),48*3);
  assert.equal(clusterStep(400000,false),96*3);
  assert.equal(clusterStep(400000,true),48*3);
  for (const exclude of [
    m => { m.material.userData.windMargin = .05; },
    m => { m.material.userData.vertexMotion = true; },
    m => { m.material.userData.glassAttach = true; },
    m => { m.material.transparent = true; },
    m => { m.material.displacementMap = new THREE.Texture(); },
    m => { m.material = new THREE.ShaderMaterial(); },
    m => { m.geometry.morphAttributes.position = [m.geometry.attributes.position]; },
    m => { m.geometry = new THREE.BoxGeometry(); },
    m => { m.geometry.setIndex(null); },
  ]) {
    const m = create();
    exclude(m);
    markClusters(m);
    assert.deepEqual(m.userData,{},String(exclude));
  }
});

test('opaque finish indexing preserves all bits across normals, tint and UV seams', () => {
  const g = new THREE.BufferGeometry(), count = 12000;
  for (const [key, size] of [['position',3],['color',3],['normal',3],['uv',2]]) {
    const a = new THREE.BufferAttribute(new Float32Array(count * size),size);
    for (let i=0; i<count; i++) a.setXY(i,i%3,(i%3)*.1);
    g.setAttribute(key,a);
  }
  const {color, normal, uv, position} = g.attributes;
  color.setX(3,.333);
  normal.setZ(6,-1);
  uv.setY(9,1);
  position.setY(12,1e-7);
  position.setX(15,-0);
  const initial = g.clone();
  indexRigid(g);
  assert(g.index.array instanceof Uint16Array);
  assert.equal(g.index.count,count);
  assert(g.attributes.position.count < 30);
  const decoded=g.toNonIndexed();
  for (const [key,attr] of Object.entries(initial.attributes))
    assert.deepEqual(decoded.attributes[key].array,attr.array);
  const index = g.index;
  indexRigid(g);
  assert.equal(g.index,index);
  initial.attributes.uv.count--;
  indexRigid(initial);
  assert(!initial.index);
});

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
  const clustered = { ...fast, cullClusters:true, culledTriangles:0 };
  let submitted;
  const draw = drawBatchRuns((cam, world, geometry) => {
    assert(!submitted, 'Cluster trimming must not add draws');
    const { start, count } = geometry.drawRange;
    submitted = geometry.index.array.subarray(start, start+count);
  }, clustered);
  const point = new THREE.Vector3(), bounds = new THREE.Box3();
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
      // Walk the original triangle stream independently of the clustering.
      // The packed submission must be a subsequence, skipping only triangles
      // whose individual bounding box is entirely outside the frustum.
      const old = clustered.culledTriangles;
      submitted = null;
      draw(cam, null, g, mesh.material, mesh, null);
      assert.equal(g.index, original);
      clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(mesh.matrixWorld);
      view.setFromProjectionMatrix(clip);
      let cursor = 0, skipped = 0;
      const source = original.array;
      for (let i = 0; i < list.length; i += 2) {
        for (let j = list[i], end = j+list[i+1]; j < end; j += 3) {
          if (submitted && submitted[cursor] === source[j] &&
              submitted[cursor+1] === source[j+1] && submitted[cursor+2] === source[j+2]) {
            cursor += 3;
          } else {
            skipped++;
            bounds.makeEmpty();
            for (let k = j; k < j+3; k++) bounds.expandByPoint(point.fromBufferAttribute(g.attributes.position, source[k]));
            assert(!view.intersectsBox(bounds), 'Removed a potentially visible triangle in ' + mesh.name);
          }
        }
      }
      assert.equal(cursor, submitted?.length ?? 0);
      assert.equal(skipped, clustered.culledTriangles - old);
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
  assert(clustered.culledTriangles > 10000, 'Expected tighter frustum tests on Tideway detail');
  const wire = game.level.group.getObjectByName('detail-wire');
  assert(wire.userData.clusterRun && !wire.userData.rigidDetail && wire.material.transparent);
  const reduced = [];
  for (const cam of views) {
    const before = clustered.culledTriangles;
    submitted = null;
    draw(cam, null, wire.geometry, wire.material, wire, null);
    const skipped = clustered.culledTriangles - before;
    assert.equal((submitted?.length ?? 0) + 3 * skipped, wire.geometry.index.count);
    reduced.push(skipped);
  }
  assert(Math.max(...reduced) > wire.geometry.index.count / 6);
  t.diagnostic('Wire triangles removed by view: ' + reduced.join(', '));

  const rigid = [];
  game.level.group.traverse(o=>{
    if (o.userData.clusterRun && o.userData.rigidDetail) rigid.push(o);
  });
  for (const name of ['tidewayCar-paint','tramPaint','tideway-street-print','tideway-hull','tideway-forecourt-cladding'])
    assert(rigid.some(m=>m.name===name),'Missing rigid batch '+name);
  for (const m of rigid) {
    const g=m.geometry, source=g.index;
    for (const a of Object.values(g.attributes)) assert.equal(a.count,g.attributes.position.count,m.name);
    for (const cam of views) {
      submitted=null;
      draw(cam,null,g,m.material,m,null);
      assert.equal(g.index,source);
      clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(m.matrixWorld);
      view.setFromProjectionMatrix(clip);
      let cursor=0;
      for(let j=0; j<source.count; j+=3) {
        if (submitted && submitted[cursor]===source.array[j] &&
            submitted[cursor+1]===source.array[j+1] && submitted[cursor+2]===source.array[j+2]) {
          cursor+=3;
          continue;
        }
        bounds.makeEmpty();
        for(let k=j; k<j+3; k++) bounds.expandByPoint(point.fromBufferAttribute(g.attributes.position, source.array[k]));
        assert(!view.intersectsBox(bounds),'Lost visible triangle in '+m.name);
      }
      assert.equal(cursor,submitted?.length ?? 0);
    }
  }
});

test('wire trimming keeps blend order and covers the full projected radius at the edge', t => {
  const cam = new THREE.PerspectiveCamera(90,1,.05,1500);
  const g = new THREE.BufferGeometry(), positions = [];
  // At 40 m, the fourth cluster sits 5 cm outside the right edge.
  // A 0.8 px wire reaches back into the viewport at 360p but not at 1080p.
  for (const x of [1,-60,2,40.05])
    positions.push(x,0,-40, x+.01,0,-40, x,1,-40);
  const n = 48*3*24;
  const order = new Uint16Array(n*4);
  for (let i=0; i<order.length; i++) order[i] = 3*Math.floor(i/n) + i%3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  const index = new THREE.BufferAttribute(order,1);
  g.setIndex(index);
  const mesh = new THREE.Mesh(g,wireAA(new THREE.MeshStandardMaterial()));
  mesh.userData.clusterRun = [0,index.count];
  const f = { enabled:true, batch:true, cullClusters:true, culledTriangles:0, batchPacks:0, batchReuses:0, runsMerged:0 };
  const sizes = wireUniforms.uWireH, initial = sizes.value;
  t.after(()=>{ sizes.value = initial; });
  const calls = [];
  const draw = drawBatchRuns((c,w,geometry)=>{
    const {start,count} = geometry.drawRange;
    calls.push(Array.from(geometry.index.array.subarray(start,start+count).filter((_,i)=>i%n===0)));
  },f);
  function check(height, expected, group = null) {
    sizes.value = height;
    calls.length = 0;
    draw(cam, null, g, mesh.material, mesh, group);
    assert.deepEqual(calls,[expected]);
    assert.equal(g.index,index);
    assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  }
  check(360,[0,6,9]);
  check(1080,[0,6]);
  check(1080,[0,6]);
  assert.equal(f.batchReuses,1);
  check(1080,[0,3,6,9],{start:0,count:index.count});
  f.cullClusters = false;
  check(1080,[0,3,6,9]);
  f.cullClusters = true;
  mesh.position.x = -5;
  mesh.updateMatrixWorld();
  check(1080,[0,6,9]);
  mesh.material.userData.windMargin = .2;
  check(1080,[0,3,6,9]);
});

test('Tideway clusters respect camera, object transform, mutable buffers and bypass switches', () => {
  const g = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute([0,0,-4, 1,0,-4, 0,1,-4, 20,0,-4, 21,0,-4, 20,1,-4], 3);
  g.setAttribute('position', position);
  const n = 96*24*3, ix = new Uint16Array(n*2);
  for (let i=0; i<ix.length; i++) ix[i] = i%3 + (i>=n ? 3 : 0);
  g.setIndex(new THREE.BufferAttribute(ix,1));
  g.setDrawRange(60,300);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  const cam = new THREE.OrthographicCamera(-2,2,2,-2,.1,30);
  const fast = { enabled:true, batch:true, cullClusters:true, culledTriangles:0 };
  const runs = [3,n*2-6];
  Object.assign(m.userData, {rigidDetail:true, batchRanges:[], drawRuns:()=>runs});
  const direct = drawBatchRuns((c,w,geometry)=>{ ranges.push({...geometry.drawRange}); }, fast);
  const ranges = [];
  function check(start, count) {
    ranges.length = 0;
    direct(cam, null, g, m.material, m, null);
    assert.deepEqual(ranges, count ? [{start,count}] : []);
    assert.deepEqual(g.drawRange, {start:60,count:300});
    assert.deepEqual(runs, [3,n*2-6]);
  }
  check(3,n-3);
  m.position.x = -20;
  m.updateMatrixWorld();
  check(n,n-3);
  cam.position.x = 20;
  cam.updateMatrixWorld();
  check(0,0);
  fast.enabled = false;
  check(3,n*2-6);
  fast.enabled = true;
  m.material.userData.windMargin = .2;
  check(3,n*2-6);
  m.material.userData.windMargin = 0;
  for (let i=3; i<6; i++) position.setX(i,position.getX(i)+20);
  position.needsUpdate = true;
  check(n,n-3);
  ix.fill(3);
  g.index.needsUpdate = true;
  check(3,n*2-6);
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

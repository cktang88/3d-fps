import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { Physics } from '../../src/core/Physics.js';
import { Effects } from '../../src/render/Effects.js';
import { AmbParticles } from '../../src/world/ambience/AmbParticles.js';

function buffers() {
  // Use Three's real range merging, version checks and buffer updates. Only
  // the WebGL storage backing bufferData and bufferSubData is simulated.
  let bound;
  const transfer = { writes: 0, bytes: 0 };
  const gl = {
    ARRAY_BUFFER: 34962, FLOAT: 5126,
    createBuffer: () => ({}),
    bindBuffer(type, buffer) { bound = buffer; },
    bufferData(type, data) { bound.data = data.slice(); },
    bufferSubData(type, offset, data, start = 0, count = data.length) {
      assert.equal(offset, start * data.BYTES_PER_ELEMENT);
      assert.ok(count > 0);
      bound.data.set(data.subarray(start, start + count), start);
      transfer.bytes += count * data.BYTES_PER_ELEMENT;
      transfer.writes++;
    },
  };
  return { gl, gpu: WebGLAttributes(gl), transfer };
}

test('dynamic effect buffers upload only the latest live instances', t => {
  const { gl, gpu, transfer } = buffers();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 3, 5);
  stubCanvas(t);
  const fx = new Effects({ renderer: { scene }, physics: { raycast: () => null } });
  const ambient = new AmbParticles(scene, { max: 64, sort: true });
  const pools = [fx.smoke, fx.dust, fx.sparks, fx.flashes, fx.debris, fx.blood, fx.fire, ambient];
  const sources = pools.map(p => [p.geo.attributes.iPos, () => p.geo.instanceCount]);
  // Four ordinary effects, two puff pools with a soft contact plane, stretched
  // sparks, and ambient smoke with emissive.
  const bytesPerInstance = 4 * 40 + 2 * 56 + 52 + 52 + 2 * 64;
  for (const mesh of [fx.tracerMesh, fx.shells.mesh]) sources.push([mesh.instanceMatrix, () => mesh.count]);
  const update = (dt = 1 / 60) => {
    fx.update(dt, camera);
    ambient.update(dt, null, camera);
  };
  function spawn(x, life) {
    for (const pool of pools) pool.spawn({ x, y: 2, z: 0, vx: 1, life, rot: 0, frame: 0 });
    const p = new THREE.Vector3(x, 2, 0);
    fx.tracer(p, new THREE.Vector3(x, 2, -20), 5);
    fx.shells.spawn(p, new THREE.Vector3());
  }
  function draw(n, dirty) {
    transfer.writes = transfer.bytes = 0;
    for (const [a, count] of sources) {
      assert.equal(count(), n);
      const storage = a.data ?? a;
      assert.ok(storage.updateRanges.length <= 1);
      if (storage.updateRanges.length) assert.equal(storage.updateRanges[0].start, 0);
      gpu.update(a, gl.ARRAY_BUFFER);
      const end = n * (storage.stride ?? a.itemSize);
      assert.deepEqual(gpu.get(a).buffer.data.subarray(0, end), a.array.subarray(0, end));
    }
    assert.equal(transfer.writes, dirty ? sources.length : 0);
    assert.equal(transfer.bytes, dirty ? n * bytesPerInstance : 0);
  }

  draw(0, false); // allocate full storage once
  update(); draw(0, false);
  spawn(1, 1); update();
  spawn(2, 1); spawn(3, 1); update(); draw(3, true);
  draw(3, false); // another camera sees the same upload
  update(20); draw(0, false);
  // Several writes before drawing, including reordering and compacting slots.
  spawn(4, 0.02); spawn(5, 1); spawn(6, 1); update();
  fx.shells.items[3].life = 12;
  fx.tracers[0].d = 100;
  update(); update(); draw(2, true);
  update(20); draw(0, false);
  for (let i = 0; i < 64; i++) spawn(10 + i, 1);
  update(); draw(64, true);
  fx.reset(); ambient.update(20, null, camera); draw(0, false);
  spawn(77, 1); update(); draw(1, true);
  // A prefix may be queued before a long skip reaches zero. The empty pool
  // must never trigger a full write or expose the stale prefix on revival.
  spawn(88, 1); spawn(99, 1); update();
  update(20); transfer.writes = transfer.bytes = 0;
  for (const [a, count] of sources) {
    assert.equal(count(), 0);
    gpu.update(a, gl.ARRAY_BUFFER);
  }
  assert.ok(transfer.bytes <= 3 * bytesPerInstance);
  update(); draw(0, false);
  spawn(123, 1); update(); draw(1, true);
});

test('a sorted billboard uses one live record for every pass, with velocity only on stretched pools', () => {
  const camera = new THREE.PerspectiveCamera();
  for (const stretch of [0, 0.06]) {
    const { gl, gpu, transfer } = buffers();
    const pool = new AmbParticles(new THREE.Scene(), { max: 4, sort: true, atlas: 4, stretch });
    const { iPos, iCol, iEmi, iMisc, iVel } = pool.geo.attributes;
    const bind = () => {
      for (const a of [iPos, iCol, iEmi, iMisc, iVel]) gpu.update(a, gl.ARRAY_BUFFER);
    };
    bind();
    pool.spawn({ x: 0, y: 0, z: -2, size0: 3, frame: 2 });
    pool.spawn({ x: 1, y: 2, z: -20, size0: 5, frame: 9, rot: 1, vx: 2, vy: -1, vz: 3,
      color: [1, 0.5, 0.25], alpha: 0.75, emissive: [2, 4, 1] });
    pool.update(0, null, camera);
    bind();
    bind();
    const live = gpu.get(iPos).buffer.data;
    const expected = [1, 2, -20, 5, 1, 9, 1, 0.5, 0.25, 0.75, 2, 4, 1];
    if (stretch) expected.push(2, -1, 3);
    else {
      assert.equal(iVel.meshPerAttribute, pool.max);
      assert.deepEqual([...gpu.get(iVel).buffer.data], [0, 0, 0]);
    }
    assert.deepEqual([...live.subarray(0, expected.length)], expected);
    assert.equal(iPos.getZ(1), -2);
    assert.equal(iMisc.getZ(1), 2);
    assert.deepEqual(transfer, { writes: 1, bytes: 2 * expected.length * 4 });
  }
});

function stubCanvas(t) {
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: gradient, createRadialGradient: gradient, putImageData() {}, fillRect() {},
  };
  const original = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
}

test('debris sleeps on floors and ramps, only rewriting slots after compaction or reuse', async t => {
  stubCanvas(t);
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  const up = new THREE.Vector3(0, 1, 0);
  const slope = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.6);
  const normal = up.clone().applyQuaternion(slope);
  physics.addStaticBox(new THREE.Vector3(0, -1, 0), new THREE.Vector3(5, 1, 5));
  physics.addStaticBox(new THREE.Vector3(12, 0, 0).sub(normal), new THREE.Vector3(5, 1, 5), slope);
  physics.step(1 / 60);
  let queries = 0;
  const pool = new Effects({
    renderer: { scene: new THREE.Scene() }, audio: { click() {} },
    physics: { raycast(...args) { queries++; return physics.raycast(...args); } },
  }).shells;
  const { mesh } = pool, attr = mesh.instanceMatrix;
  for (const hz of [10, 15, 30, 60, 120, 240]) {
    pool.reset();
    const velocity = new THREE.Vector3(0.01, 0.1, -0.02);
    pool.spawn(new THREE.Vector3(0, 1.4, 0), velocity);
    pool.spawn(new THREE.Vector3(12, 0.6, 0), velocity, true);
    pool.spawn(new THREE.Vector3(0, -0.002, 0), new THREE.Vector3());
    for (let i = 0; i < 2 * hz; i++) pool.update(1 / hz);
    assert.equal(mesh.count, 2, 'discard an embedded piece');
    for (const [i, n] of [up, normal].entries()) {
      const piece = pool.items[i];
      assert.ok(piece.rest, 'still moving at ' + hz + ' Hz on surface ' + i);
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(i, matrix);
      const axis = new THREE.Vector3().setFromMatrixColumn(matrix, 0);
      assert.ok(Math.abs(axis.dot(n)) < 1e-5, 'lies along the surface');
      assert.ok(Math.abs(piece.p.dot(n) - 0.0045 * piece.scale) < 1e-5);
    }
    const version = attr.version, rays = queries, last = attr.array.slice(16, 32);
    for (let i = 0; i < hz; i++) pool.update(1 / hz);
    assert.equal(queries, rays);
    assert.equal(attr.version, version);
    pool.items[0].life = 12;
    pool.update(1 / hz);
    assert.equal(mesh.count, 1);
    assert.equal(queries, rays);
    assert.equal(attr.version, version + 1);
    assert.deepEqual(attr.array.slice(0, 16), last);
    pool.next = 0;
    pool.spawn(new THREE.Vector3(0, 1, 0), velocity);
    pool.update(1 / hz);
    assert.equal(mesh.count, 2);
    assert.equal(queries, rays + 1);
    assert.deepEqual(attr.array.slice(16, 32), last);
    assert.notDeepEqual(attr.array.slice(0, 16), last);
  }
});

test('decal uploads retain only changed ring slots through wraps, skipped draws and rematches', t => {
  stubCanvas(t);
  const fx = new Effects({ renderer: { scene: new THREE.Scene() } });
  const { gl, gpu, transfer } = buffers();
  const point = new THREE.Vector3(), normal = new THREE.Vector3(0, 1, 0);
  for (const pool of Object.values(fx.decals)) {
    const attrs = [pool.mesh.instanceMatrix];
    if (pool.frames) attrs.push(pool.frames);
    const stride = pool.frames ? 68 : 64;
    const add = n => {
      for (let i = 0; i < n; i++) {
        point.x++;
        pool.add(point, normal);
      }
    };
    const draw = slots => {
      transfer.bytes = transfer.writes = 0;
      for (const a of attrs) {
        assert.ok(a.updateRanges.length <= 2);
        gpu.update(a, gl.ARRAY_BUFFER);
        assert.equal(a.updateRanges.length, 0);
        const end = pool.mesh.count * a.itemSize;
        assert.deepEqual(gpu.get(a).buffer.data.subarray(0, end), a.array.subarray(0, end));
      }
      assert.equal(transfer.bytes, slots * stride);
    };
    add(1); draw(0); // initial bufferData
    add(1); draw(1); draw(0);
    add(pool.max - 3); draw(pool.max - 3);
    add(3); draw(3); // last slot and the first two
    add(pool.max * 3 + 6); draw(pool.max);
    add(2); fx.reset(); add(1); draw(1);
    add(2); fx.reset(); draw(2); // reset without overwriting pending data
    add(1); draw(1);
  }
});

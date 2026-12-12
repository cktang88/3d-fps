import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { Effects } from '../../src/render/Effects.js';
import { AmbParticles } from '../../src/world/ambience/AmbParticles.js';

test('dynamic effect buffers upload only the latest live instances', t => {
  // Use Three's real range merging, version checks and buffer updates. Only
  // the WebGL storage backing bufferData and bufferSubData is simulated.
  let bound, writes = 0, bytes = 0;
  const gl = {
    ARRAY_BUFFER: 34962, FLOAT: 5126,
    createBuffer: () => ({}),
    bindBuffer(type, buffer) { bound = buffer; },
    bufferData(type, data) { bound.data = data.slice(); },
    bufferSubData(type, offset, data, start = 0, count = data.length) {
      assert.equal(offset, 0);
      assert.equal(start, 0);
      assert.ok(count > 0);
      bound.data.set(data.subarray(start, start + count));
      bytes += count * data.BYTES_PER_ELEMENT;
      writes++;
    },
  };
  const gpu = WebGLAttributes(gl);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 3, 5);
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: gradient, createRadialGradient: gradient, putImageData() {}, fillRect() {},
  };
  const original = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
  const fx = new Effects({ renderer: { scene }, physics: { raycast: () => null } });
  const ambient = new AmbParticles(scene, { max: 64, sort: true });
  const pools = [fx.smoke, fx.dust, fx.sparks, fx.flashes, fx.debris, fx.blood, fx.fire, ambient];
  const sources = pools.flatMap(p => Object.values(p.geo.attributes)
    .filter(a => a.isInstancedBufferAttribute).map(a => [a, () => p.geo.instanceCount]));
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
    writes = bytes = 0;
    for (const [a, count] of sources) {
      assert.equal(count(), n);
      assert.ok(a.updateRanges.length <= 1);
      gpu.update(a, gl.ARRAY_BUFFER);
      const end = n * a.itemSize;
      assert.deepEqual(gpu.get(a).buffer.data.subarray(0, end), a.array.subarray(0, end));
    }
    assert.equal(writes, dirty ? sources.length : 0);
    assert.equal(bytes, dirty ? n * (7 * 52 + 64 + 2 * 64) : 0);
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
  update(20); writes = bytes = 0;
  for (const [a, count] of sources) {
    assert.equal(count(), 0);
    gpu.update(a, gl.ARRAY_BUFFER);
  }
  assert.ok(bytes <= 3 * (7 * 52 + 64 + 2 * 64));
  update(); draw(0, false);
  spawn(123, 1); update(); draw(1, true);
});

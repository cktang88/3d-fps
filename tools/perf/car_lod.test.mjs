import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Fires } from '../../src/world/ambience/Fires.js';
import { carLodSources, installCarLod, requestCarLod } from '../../src/render/CarLod.js';
import { fingerprint } from '../../src/render/ForegroundDetail.js';
import { lodReady, lodStats, SHADOW_PROXY_LAYER, triCount } from '../../src/render/Lod.js';

test('burnt sedan reuses its shadow reductions and selects color detail per camera', async t => {
  const { self, createImageBitmap } = globalThis;
  t.after(() => {
    if (self) globalThis.self = self; else delete globalThis.self;
    if (createImageBitmap) globalThis.createImageBitmap = createImageBitmap; else delete globalThis.createImageBitmap;
  });
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const dir = new URL('../../public/assets/ambience/models/burnt_car/', import.meta.url);
  const bytes = await readFile(new URL('burnt_car.glb', dir));
  const bin = Uint8Array.from(await readFile(new URL('burnt_car.lod.bin', dir)));
  const load = () => new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
  const [live, baked] = await Promise.all([load(), load(), lodReady, MeshoptDecoder.ready]);

  const { geo } = carLodSources(live.scene).parts[1];
  geo.index.array[0] ^= 1;
  assert.equal(installCarLod(bin.buffer, live.scene), false, 'changed topology');
  geo.index.array[0] ^= 1;
  const p = geo.attributes.position, x = p.getX(0);
  p.setX(0, x + 1);
  assert.equal(installCarLod(bin.buffer, live.scene), false, 'changed vertices');
  p.setX(0, x);
  const damaged = bin.slice();
  damaged[damaged.length - 1] ^= 1;
  assert.equal(installCarLod(damaged.buffer, live.scene), false, 'damaged payload');
  // A valid first mesh followed by a malformed second record must seed neither.
  const incomplete = bin.slice(0, -1);
  new DataView(incomplete.buffer).setUint32(4, fingerprint(incomplete.subarray(8)), true);
  assert.equal(installCarLod(incomplete.buffer, live.scene), false, 'truncated second mesh');

  let signal;
  const fetch = t.mock.method(globalThis, 'fetch', async (_, options) => {
    signal = options.signal;
    return { ok: true, arrayBuffer: () => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }) };
  });
  const stalled = requestCarLod();
  await new Promise(resolve => setImmediate(resolve));
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, './assets/ambience/models/burnt_car/burnt_car.lod.bin');
  assert.equal(options.priority, 'low');
  assert.equal(stalled(live.scene), false, 'late file must not delay the scan');
  assert(signal.aborted);
  fetch.mock.mockImplementation(() => { throw Error('network unavailable'); });
  const offline = requestCarLod();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(offline(live.scene), false, 'optional download unavailable');
  const expected = checkCar(live, 2);
  fetch.mock.mockImplementation(async () => ({ ok: true, arrayBuffer: async () => bin.buffer }));
  const ready = requestCarLod();
  await new Promise(resolve => setImmediate(resolve));
  const before = lodStats.n;
  assert(ready(baked.scene));
  assert.equal(lodStats.n, before, 'installation must not invoke the simplifier');
  assert.deepEqual(checkCar(baked, 0), expected, 'baked color and shadow streams must match runtime meshopt');
});

function checkCar(car, reductions) {
  const before = lodStats.n, root = new THREE.Group();
  root.position.set(33, 0, 44.5);
  root.rotation.y = 0.55;
  let height;
  const renderer = { getRenderTarget: () => ({ height }) };
  const fires = { models: { car }, game: { renderer: { renderer } }, amb: { unify() {} }, _scorch() {}, _collider() {} };
  Fires.prototype._buildCarScan.call(fires, root, { rot: 0.55 }, (...xyz) => new THREE.Vector3(...xyz), { flames: [] });
  root.updateMatrixWorld(true);

  const holder = root.children[0], proxy = holder.getObjectByName('shadowProxy');
  assert(holder.isLOD && holder.autoUpdate && !holder.isGroup);
  const caster = proxy.geometry, parts = [];
  holder.traverseVisible(o => { if (o.material?.name === 'amb_burnt_car') parts.push(o); });
  assert.equal(parts.length, 2);
  assert.equal(lodStats.n - before, reductions, 'unexpected runtime simplification count');
  const stats = { ...lodStats }, full = parts.map(m => m.geometry), materials = parts.map(m => m.material);
  const triangles = () => parts.reduce((sum, m) => sum + triCount(m.geometry), 0);
  // Both UV semantics are present. The two identical sets share one
  // pair of floats in each packed position/normal/UV vertex.
  for (const { attributes: { position, normal, uv, uv1 } } of full) {
    assert(uv.isInterleavedBufferAttribute && uv1.isInterleavedBufferAttribute);
    assert.equal(uv.data.stride, 8);
    assert(uv.data === position.data && uv.data === normal.data && uv.data === uv1.data);
    assert.equal(uv.offset, uv1.offset);
  }
  assert.equal(triangles(), 71434);
  assert.equal(triCount(caster), 5997);

  function select(camera, distance, pixels, reduced) {
    height = pixels;
    camera.position.copy(root.position).z += distance;
    camera.updateMatrixWorld();
    holder.update(camera);
    assert.equal(triangles(), reduced ? triCount(caster) : 71434);
    for (const [i, part] of parts.entries()) {
      assert.equal(part.material, materials[i]);
      assert(part.visible && !part.castShadow && part.receiveShadow);
      assert.equal(part.geometry === full[i], !reduced);
      for (const key of ['position', 'uv', 'uv1', 'normal']) assert.equal(part.geometry.attributes[key], full[i].attributes[key]);
    }
    assert.equal(holder.getObjectByName('shadowProxy'), proxy);
    assert.equal(proxy.geometry, caster);
    assert(proxy.castShadow && proxy.layers.mask === 1 << SHADOW_PROXY_LAYER);
  }

  const main = new THREE.PerspectiveCamera(60), scope = new THREE.PerspectiveCamera(10);
  const ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 150);
  select(main, 73, 360, true);
  const indices = parts.map(m => m.geometry.index.array);
  select(scope, 73, 256, false);
  select(main, 73, 360, true);
  select(ortho, 73, 256, false);
  select(main, 73, 360, true);
  select(main, 73, 1080, false);
  select(main, 25, 135, true);
  select(scope, 73, 256, false);
  select(main, 16.25, 135, true); // Each camera retains its own side of the hysteresis band.
  select(main, 10, 135, false);
  select(main, 16.25, 135, false);
  assert.deepEqual(lodStats, stats, 'camera changes must not invoke the simplifier');
  return { indices, shadow: caster.index.array, positions: caster.attributes.position.array };
}

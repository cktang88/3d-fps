import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Fires } from '../../src/world/ambience/Fires.js';
import { lodReady, lodStats, SHADOW_PROXY_LAYER, triCount } from '../../src/render/Lod.js';

test('burnt sedan reuses its shadow reductions and selects color detail per camera', async t => {
  const { self, createImageBitmap } = globalThis;
  t.after(() => {
    if (self) globalThis.self = self; else delete globalThis.self;
    if (createImageBitmap) globalThis.createImageBitmap = createImageBitmap; else delete globalThis.createImageBitmap;
  });
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const bytes = await readFile(new URL('../../public/assets/ambience/models/burnt_car/burnt_car.glb', import.meta.url));
  const car = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
  await lodReady;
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
  assert.equal(lodStats.n - before, 2, 'one reduction per visible part');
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
});

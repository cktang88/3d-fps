import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { moduleWorker } from './module_worker.mjs';
import { prepareBuildings } from '../../src/render/ShadowSetup.js';
import { consolidateStaticShadows, lodReady, STATIC_SHADOW_LAYER } from '../../src/render/Lod.js';
import { ShadowCover } from '../../src/render/ShadowCover.js';

function scene() {
  const root = new T.Group();
  root.rotation.set(0.1, -0.3, 0.2);
  root.position.set(1, 2, 3);
  const material = new T.MeshStandardMaterial();
  const box = new T.BoxGeometry();
  for (let i = 0; i < 40; i++) {
    const o = new T.Mesh(box, material);
    o.castShadow = true;
    o.name = 'lvl_wall@' + i;
    o.position.set(i % 5, 0.7, 2 * Math.floor(i / 5));
    o.scale.set(-1, 2, 1);
    root.add(o);
  }
  const sphere = new T.Mesh(new T.SphereGeometry(2, 60, 45), new T.MeshStandardMaterial({ side: T.DoubleSide }));
  sphere.castShadow = true;
  sphere.name = 'lvl_sphere';
  root.add(sphere);
  const glass = new T.Mesh(box, new T.MeshStandardMaterial({ transparent: true }));
  glass.castShadow = true;
  glass.name = 'lvl_glass';
  root.add(glass);
  return root;
}

function snapshots(root) {
  return root.children
    .filter((o) => o.layers.isEnabled(STATIC_SHADOW_LAYER))
    .map((o) => {
      const g = o.geometry;
      assert(!g.userData.lodOf);
      assert.deepEqual(Object.keys(g.attributes), ['position']);
      assert(g.index.array instanceof Uint16Array);
      assert.equal(new Set(g.index.array).size, g.attributes.position.count);
      return [
        g.attributes.position.array,
        g.index.array,
        g.boundingSphere,
        o.material.side,
        o.material.shadowSide,
      ];
    });
}

test('solid shadow worker and fallback keep identical draws without detaching world buffers', async () => {
  await lodReady;
  const base = scene();
  consolidateStaticShadows(base);
  const expected = snapshots(base);
  assert.equal(expected.length, 2);
  for (const fail of [false, true]) {
    const group = scene();
    const original = group.children[0].geometry;
    const before = original.attributes.position.array.slice();
    const factory = () => {
      if (fail) throw Error('blocked');
      return moduleWorker(new URL('../../src/render/ShadowWorker.js', import.meta.url));
    };
    const publish = await prepareBuildings(group, factory);
    assert.equal(group.children.length, 42);
    assert(group.children.every((o) => o.castShadow));
    const result = publish();
    assert.equal(result.worker, fail ? 0 : 2);
    assert.equal(result.casters, 2);
    assert.deepEqual(snapshots(group), expected);
    assert.equal(group.getObjectByName('lvl_glass').castShadow, true);
    assert.equal(group.getObjectByName('lvl_wall@0').castShadow, false);
    assert.deepEqual(original.attributes.position.array, before);
  }
});

test('a later bake cancels an unfinished cover read without changing the current target', async () => {
  const cover = new ShadowCover();
  const compile = Promise.withResolvers();
  const renderer = {
    info: {},
    getContext: () => ({ isContextLost: () => false }),
    compileAsync: () => compile.promise,
    setRenderTarget: () => assert.fail('stale render'),
  };
  const task = cover._read(renderer, { width: 1024 }, 0);
  cover.invalidate();
  compile.resolve();
  await task;
  assert.equal(cover.data, null);
  assert.equal(cover.requested, false);
});

test('a missing sample, an open tile or a coplanar caster prevents occlusion rejection', () => {
  const cover = new ShadowCover(),
    side = 64;
  const box = new T.Box3(new T.Vector3(-0.22, -0.23, 0), new T.Vector3(0.1, 0.15, 0.3));
  assert(!cover.hides(box));
  cover.data = new Uint8Array(side * side * 4);
  cover.size = side;
  cover.padding = 0.5;
  assert(!cover.hides(box));
  for (let i = 0; i < cover.data.length; i += 4) cover.data.set([32, 0, 255, 255], i);
  assert(cover.hides(box));
  const k = 4 * (side * 32 + 32);
  cover.data.set([255, 255, 255, 255], k);
  assert(!cover.hides(box));
  cover.data.set([127, 254, 255, 255], k);
  assert(!cover.hides(box));
  cover.data.set([0, 0, 0, 0], k);
  assert(!cover.hides(box));
});

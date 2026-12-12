// node --test tools/perf/texture_budget.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, MeshStandardMaterial, Texture } from 'three';
import { Assets } from '../../src/core/Assets.js';

const renderer = { capabilities: { getMaxAnisotropy: () => 4 } };

test('texture budgets limit decoded source sizes and preserve shared images and UV conventions', async (t) => {
  const original = globalThis.createImageBitmap, requests = [];
  t.after(() => {
    if (original) globalThis.createImageBitmap = original;
    else delete globalThis.createImageBitmap;
  });
  globalThis.createImageBitmap = async (image, options) => {
    requests.push(options);
    if (image.fail) throw new Error('resizing not supported');
    return { width: options.resizeWidth, height: options.resizeHeight };
  };
  const low = new Assets(renderer, { quality: 0 });
  assert.equal(low.reducedTextures, true);
  assert.equal(low.bitmaps.options.imageOrientation, 'flipY');
  low.bitmaps.loadAsync = async () => ({ width: 1024, height: 2048 });
  const [a, b] = await Promise.all([low.texture('wall'), low.texture('wall')]);
  assert.equal(a, b);
  assert.deepEqual(a.image, { width: 256, height: 512 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].imageOrientation, undefined);
  assert.equal(requests[0].premultiplyAlpha, 'none');
  low.bitmaps.loadAsync = async () => { throw new Error('unsupported decoder'); };
  low.tex.loadAsync = async () => new Texture({ width: 1024, height: 2048 });
  assert.equal((await low.texture('fence/ColorA.webp')).image.height, 1024);
  assert.equal(requests.at(-1).imageOrientation, 'flipY');

  const glb = async (assets, path, fail = false) => {
    let closed = 0;
    const map = new Texture({ width: 2048, height: 1024, fail, close: () => closed++ });
    map.flipY = false;
    const clone = map.clone();
    assets.gltf.loadAsync = async () => ({ scene: new Mesh(undefined, new MeshStandardMaterial({ map, aoMap: clone })) });
    const model = await assets.model('fixture', path);
    assert.ok(model);
    assert.equal(map.image, clone.image);
    return [map.image.width, map.image.height, closed];
  };
  const prop = 'models/props/crate.glb', closeUp = 'models/fp/fixture.glb';
  assert.deepEqual(await glb(low, prop), [512, 256, 1]);
  assert.equal(requests.at(-1).imageOrientation, undefined);
  assert.deepEqual(await glb(low, closeUp), [1024, 512, 1]);
  assert.deepEqual(await glb(low, prop, true), [2048, 1024, 0]);
  const auto = new Assets(renderer, { quality: 1, qualityAuto: true });
  assert.deepEqual(await glb(auto, prop), [512, 256, 1]);
  assert.deepEqual(await glb(auto, closeUp), [2048, 1024, 0]);
  for (const quality of [1, 2, 3]) {
    const full = new Assets(renderer, { quality, qualityAuto: false });
    assert.equal(full.reducedTextures, false);
    assert.deepEqual(await glb(full, prop), [2048, 1024, 0]);
  }
});

// node --test tools/perf/shared_arm_maps.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { ImageBitmapLoader, TextureLoader, Texture } from 'three';
import { Assets } from '../../src/core/Assets.js';

// Let the real glTF parser choose the decoder, resolve relative URLs and clone
// textures. Only replace the final network / image decode step.
const json = JSON.stringify({
  asset: { version: '2.0' }, scenes: [{}],
  images: [{ uri: 'arms_basecolor.webp' }, { uri: 'arms_normal.webp' }],
  textures: [{ source: 0 }, { source: 1 }],
});
for (const bitmaps of [true, false]) {
  test('FP models share external images with ' + (bitmaps ? 'ImageBitmapLoader' : 'TextureLoader'), async (t) => {
    const { self, createImageBitmap } = globalThis;
    t.after(() => {
      if (self) globalThis.self = self; else delete globalThis.self;
      if (createImageBitmap) globalThis.createImageBitmap = createImageBitmap; else delete globalThis.createImageBitmap;
    });
    globalThis.self = globalThis;
    globalThis.createImageBitmap = bitmaps ? () => {} : undefined;
    const assets = new Assets({ capabilities: { getMaxAnisotropy: () => 1 } });
    const decoder = bitmaps ? ImageBitmapLoader : TextureLoader;
    const load = t.mock.method(decoder.prototype, 'loadAsync', async (url) => {
      const image = { url, width: 1024, height: 1024 };
      return bitmaps ? image : new Texture(image);
    });
    async function model(path = './assets/models/fp/') {
      const { parser } = await assets.gltf.parseAsync(json, path);
      return Promise.all([0, 1].map((id) => parser.getDependency('texture', id)));
    }
    const pairs = await Promise.all(Array.from({ length: 10 }, () => model()));
    pairs.push(await model());
    assert.equal(load.mock.callCount(), 2);
    assert.equal(new Set(pairs.flat().map((map) => map.source)).size, 2);
    assert.equal(new Set(pairs.flat()).size, 22);
    pairs[0][0].repeat.x = 3;
    assert.equal(pairs[1][0].repeat.x, 1);
    assert.equal(pairs[0][0].flipY, false);
    assert.notEqual((await model('./other/'))[0].source, pairs[0][0].source);
    assert.equal(load.mock.callCount(), 4);
  });
}

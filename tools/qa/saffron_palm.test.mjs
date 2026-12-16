import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Assets } from '../../src/core/Assets.js';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { pvsTargets } from '../../src/render/Pvs.js';
import { loadMap } from './depot_fixture.mjs';

test('Saffron keeps palm cutouts and baked visibility if the frond texture fails to decode', async t => {
  // Assets.texture returns null after both browser decoders fail.
  const texture = Assets.prototype.texture;
  t.mock.method(Assets.prototype, 'texture', async function (path, ...options) {
    if (path === 'textures/Saffron/palm.webp') return null;
    return texture.call(this, path, ...options);
  });
  const { level, physics } = await loadMap('saffron');
  t.after(() => physics.world.free());
  assert.equal(level.saffronPalm, null);
  const palm = level.group.children.find(mesh => mesh.material?.name === 'datePalm');
  assert(palm, 'lost the datePalm batch');
  const { map, emissiveMap, alphaTest } = palm.material;
  assert.equal(map, emissiveMap);
  assert(map.isDataTexture && alphaTest > 0);
  const pixels = map.image.data;
  assert(pixels.some((value, i) => i % 4 === 3 && value === 0), 'missing gaps');
  assert(pixels.some((value, i) => i % 4 === 3 && value === 255), 'missing leaflets');

  consolidateStaticShadows(level.group);
  level.prepareDrawRanges();
  const { hash, targets } = pvsTargets(level);
  const baked = JSON.parse(await readFile(new URL('../../public/assets/pvs/saffron.json', import.meta.url)));
  assert.equal(hash, baked.hash);
  assert.equal(targets.length, baked.targets);
});

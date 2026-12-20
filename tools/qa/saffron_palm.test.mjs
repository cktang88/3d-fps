import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Assets } from '../../src/core/Assets.js';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { pvsTargets } from '../../src/render/Pvs.js';
import { loadMapTextures } from '../../src/world/maps/MapTextures.js';
import { loadMap } from './depot_fixture.mjs';

test('Saffron keeps its bark relief linear and its gazanias on a clamped color atlas', async () => {
  const level={mapId:'saffron'};
  await loadMapTextures(level,{texture:(path,srgb,repeat)=>[path,srgb,repeat]});
  assert.deepEqual(level.saffronBark,['textures/Saffron/bark.webp',true,true]);
  assert.deepEqual(level.saffronBarkNormal,['textures/Saffron/bark_normal.webp',false,true]);
  assert.deepEqual(level.saffronGazania,['textures/Saffron/gazania.webp',true,false]);
});

test('Saffron keeps cutouts and baked visibility if the planter textures fail to decode', async t => {
  // Assets.texture returns null after both browser decoders fail.
  const texture = Assets.prototype.texture;
  t.mock.method(Assets.prototype, 'texture', async function (path, ...options) {
    if (/^textures\/Saffron\/(palm|bark|bark_normal|gazania)\.webp$/.test(path)) return null;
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

  const bloom = level.group.children.find(mesh => mesh.material?.name === 'gazania');
  assert(bloom?.material.map.isDataTexture && bloom.material.alphaTest>0);
  const atlas = bloom.material.map.image;
  for (const [x,y] of [[190,843],[519,873],[48,588],[752,672],[948,595],[734,779],[0,0]]) {
    const i=Math.floor(atlas.width*x/1024), j=atlas.height-1-Math.floor(atlas.height*y/1024);
    assert.equal(atlas.data[4*(i+atlas.width*j)+3],x?255:0);
  }
  const trunk = level.group.children.find(mesh => mesh.material?.name === 'palmBark');
  assert(trunk && !trunk.material.map && !trunk.material.normalMap);

  consolidateStaticShadows(level.group);
  level.prepareDrawRanges();
  const { hash, targets } = pvsTargets(level);
  const baked = JSON.parse(await readFile(new URL('../../public/assets/pvs/saffron.json', import.meta.url)));
  assert.equal(hash, baked.hash);
  assert.equal(targets.length, baked.targets);
});

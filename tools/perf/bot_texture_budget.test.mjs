import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Mesh, MeshStandardMaterial, SkinnedMesh, Texture } from 'three';
import { Assets } from '../../src/core/Assets.js';
import { pendingOriginalMaps, keepOriginalMaps, lockBotMaps, prepareBotMaps } from '../../src/render/BotTextures.js';

function fixture(t) {
  const previous = globalThis.createImageBitmap;
  t.after(() => {
    if (previous) globalThis.createImageBitmap = previous;
    else delete globalThis.createImageBitmap;
  });
  const resized = [];
  globalThis.createImageBitmap = async (image, options) => {
    if (image.fail) throw Error('resize unavailable');
    const copy = { width: options.resizeWidth, height: options.resizeHeight, closed: 0,
      close() { this.closed++; } };
    resized.push(copy);
    return copy;
  };
  const map = new Texture({ width: 1024, height: 512 });
  map.flipY = false;
  const ao = map.clone();
  ao.channel = 1;
  ao.offset.set(0.2, 0.3);
  const arm = new Texture({ width: 1024, height: 1024 });
  arm.flipY = false;
  const material = new MeshStandardMaterial({ roughnessMap: map, metalnessMap: map, aoMap: ao, normalMap: arm.clone() });
  const gun = new Mesh(undefined, material), body = new SkinnedMesh(undefined, new MeshStandardMaterial({ map: arm }));
  const fp = { gun, root: new Group().add(body, gun) };
  return { fp, map, ao, arm, material, resized };
}

for (const [quality, expected] of [[0, 256], [1, 512]]) test(`Auto preset ${quality} caps unselected bot maps at ${expected} px and preserves player sources`, async t => {
  const { fp, map, ao, arm, material, resized } = fixture(t);
  const assets = (quality, qualityAuto = true) => new Assets({ capabilities: { getMaxAnisotropy: () => 1 } },
    { quality, qualityAuto });
  for (const tier of [2, 3]) await prepareBotMaps(fp, assets(tier).textureBudget?.bot);
  for (const tier of [1, 2, 3]) await prepareBotMaps(fp, assets(tier, false).textureBudget?.bot);
  assert.equal(resized.length, 0);
  const full = map.source, armSource = arm.source, armVersion = armSource.version;
  const version = material.version, key = material.customProgramCacheKey();
  const limit = assets(quality).textureBudget.bot;
  assert.equal(limit, expected);
  assert.equal(assets(0, false).textureBudget.bot, 256);
  await Promise.all([prepareBotMaps(fp, limit), prepareBotMaps(fp, limit)]);
  lockBotMaps(fp.gun);
  assert.equal(resized.length, 1);
  assert.equal(map.image.width, limit);
  assert.equal(map.image.height, limit / 2);
  assert.equal(map.source, ao.source);
  assert.equal(ao.channel, 1);
  assert.deepEqual(ao.offset.toArray(), [0.2, 0.3]);
  assert.equal(material.normalMap.source, armSource);
  assert.equal(armSource.version, armVersion);
  const compact = map.source;
  let disposed = 0;
  for (const tex of [map, ao]) tex.addEventListener('dispose', () => {
    assert.equal(tex.source, compact);
    assert.equal(resized[0].closed, 0);
    disposed++;
  });
  keepOriginalMaps(fp.gun);
  const pending = pendingOriginalMaps(fp.gun);
  assert.deepEqual(pending, new Set([map, ao]));
  pending.delete(map);
  keepOriginalMaps(fp.gun);
  assert.equal(pendingOriginalMaps(fp.gun), pending);
  assert.deepEqual(pending, new Set([ao]));
  await prepareBotMaps(fp, limit);
  assert.equal(disposed, 2);
  assert.equal(resized.length, 1);
  assert.equal(resized[0].closed, 1);
  assert.equal(map.source, full);
  assert.equal(ao.source, full);
  assert.equal(map.image.width, 1024);
  assert.equal(material.version, version);
  assert.equal(material.customProgramCacheKey(), key);
});

test('selected models and unsupported decodes keep original maps', async t => {
  for (const selected of [true, false]) {
    const { fp, map, resized } = fixture(t);
    const source = map.source;
    if (selected) keepOriginalMaps(fp.gun);
    else map.image.fail = true;
    await prepareBotMaps(fp, 256);
    assert.equal(map.source, source);
    assert.equal(resized.length, 0);
  }
});

test('late bitmaps are closed once without changing a displayed bot or a newly chosen rig', async t => {
  for (const firstUse of [keepOriginalMaps, lockBotMaps]) {
    const { fp, map } = fixture(t);
    const source = map.source, request = Promise.withResolvers();
    let closed = 0;
    globalThis.createImageBitmap = () => request.promise;
    const pending = prepareBotMaps(fp, 256);
    firstUse(fp.gun);
    request.resolve({ close() { closed++; } });
    await pending;
    assert.equal(map.source, source);
    assert.equal(closed, 1);
  }
});

test('selection promotes a partially resized bot and ignores a late second image', async t => {
  const { fp, map, ao } = fixture(t);
  const second = new Texture({ width: 1024, height: 1024 });
  fp.gun.add(new Mesh(undefined, new MeshStandardMaterial({ map: second })));
  second.flipY = false;
  const secondSource = second.source, firstSource = map.source;
  const next = Promise.withResolvers(), waiting = Promise.withResolvers();
  const closes = [0, 0];
  const image = i => ({ width: 256, height: 256, close() { closes[i]++; } });
  globalThis.createImageBitmap = async original => {
    if (original === firstSource.data) return image(0);
    waiting.resolve();
    return next.promise;
  };
  const start = prepareBotMaps(fp, 256);
  await waiting.promise;
  lockBotMaps(fp.gun);
  const held = fp.gun.clone(), dropped = fp.gun.clone();
  assert.equal(held.material.roughnessMap.image.width, 256);
  assert.equal(dropped.material.aoMap.source, map.source);
  keepOriginalMaps(fp.gun);
  assert.equal(held.material.roughnessMap.source, firstSource);
  assert.equal(dropped.material.aoMap.source, firstSource);
  assert.deepEqual(closes, [1, 0]);
  next.resolve(image(1));
  await start;
  assert.deepEqual(closes, [1, 1]);
  assert.equal(ao.source, firstSource);
  assert.equal(second.source, secondSource);
});

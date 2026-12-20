import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ActorShadows, casterKey } from '../../src/render/ActorShadows.js';
import { fingerprint } from '../../src/render/ForegroundDetail.js';
import { actorCasterSources } from './bake_actor_shadows.mjs';

const bytes = Uint8Array.from(
  await readFile(new URL('../../public/assets/models/characters/shadows.bin', import.meta.url))
);

test('each equipped model uses a shared, bounded caster and switches ranges without rebuilding', async () => {
  const lib = new ActorShadows();
  const sources = await actorCasterSources();
  const original = sources.get('body');
  const unchanged = original.geometry;
  lib.setResolution(1024);
  assert.equal(lib.bind(original), false);
  assert.equal(original.geometry, unchanged);
  assert(lib.install(bytes.buffer));
  assert.equal(lib.levels.size, sources.size);
  assert.equal(lib.install(bytes.buffer), false);
  const impostor = original.clone();
  impostor.geometry = unchanged.clone();
  impostor.geometry.attributes.skinIndex.array[0] ^= 1;
  assert.notEqual(casterKey(unchanged), casterKey(impostor.geometry));
  assert.equal(lib.bind(impostor), false);
  assert.equal(lib.bind({ castShadow: true, geometry: unchanged }), false);
  const badRig = original.clone();
  badRig.skeleton = new THREE.Skeleton();
  assert.equal(lib.bind(badRig), false);
  for (const [name, proxy] of sources) {
    const clone = proxy.clone();
    const before = proxy.geometry;
    const skin = proxy.skeleton;
    lib.setResolution(2048);
    assert(lib.bind(proxy), name);
    const geo = proxy.geometry;
    assert.notEqual(geo, before);
    assert.equal(proxy.skeleton, skin);
    assert.equal(geo.drawRange.start, 0);
    const small = geo.drawRange.count;
    assert(small / 3 >= 180 && small / 3 <= 200, name);
    assert(lib.bind(clone));
    assert.equal(clone.geometry, geo);
    assert.equal(geo.index.version, 0);
    if (skin) {
      assert.equal(geo.attributes.skinIndex.count, geo.attributes.position.count);
      assert.equal(geo.attributes.skinWeight.count, geo.attributes.position.count);
      proxy.updateMatrixWorld(true);
      for (let i = 0; i < geo.attributes.position.count; i++) {
        assert(Number.isFinite(proxy.getVertexPosition(i, new THREE.Vector3()).lengthSq()));
      }
    } else assert.deepEqual(Object.keys(geo.attributes), ['position']);
    lib.setResolution(4096);
    assert.equal(clone.geometry.drawRange.start, small);
    assert.equal(geo.drawRange.count + small, geo.index.count);
    assert(geo.drawRange.count > small && geo.drawRange.count / 3 <= (skin ? 900 : 600));
    lib.setResolution(1024);
    assert.deepEqual(geo.drawRange, { start: 0, count: small });
    assert.equal(geo.index.version, 0);
    assert.equal(geo.attributes.position.version, 0);
  }
  assert.equal(lib.used, sources.size);
});

test('truncated, corrupt or structurally invalid data leaves the entire fallback intact', () => {
  const lib = new ActorShadows();
  for (const invalid of [null, new ArrayBuffer(0), bytes.slice(0, -4).buffer, new ArrayBuffer(164000)]) {
    assert.equal(lib.install(invalid), false);
  }
  const copy = bytes.slice();
  copy[100] ^= 8;
  assert.equal(lib.install(copy.buffer), false);
  function mutate(offset, value) {
    const data = bytes.slice();
    const view = new DataView(data.buffer);
    view.setUint32(offset, value, true);
    view.setUint32(4, fingerprint(data.subarray(8)), true);
    assert.equal(lib.install(data.buffer), false);
    assert.equal(lib.levels.size, 0);
  }
  mutate(0, 2);
  mutate(8, 65);
  mutate(16, 300);
  mutate(20, 4097);
  mutate(24, 603);
  mutate(28, 2701);
  mutate(32, 0x7fc00000);
  mutate(bytes.length - 4, 0xffffffff);
  assert(lib.install(bytes.buffer));
});

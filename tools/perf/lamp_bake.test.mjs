// node --test tools/perf/lamp_bake.test.mjs
// A lamp bake restored from its cache record (world/LampBake.js, render/BakeCache.js) must leave the
// light exactly as a fresh bake: textures, exposure meter and light flags. A changed input must bake afresh.
import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleWorker } from './module_worker.mjs';
import { loadMap } from '../qa/depot_fixture.mjs';
import { bakeIrradianceAt, bakeLamps, bakeLampsForPlay, lampBakeStats, bakeUniforms, decodeLampBake, encodeLampBake, lampBakeCpu, stageLampBake } from '../../src/world/LampBake.js';

const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);

test('the bake record round-trips every bit', () => {
  const n = [5, 3, 4], N = 60;
  const A = new Uint16Array(N * 4), B = new Uint16Array(N * 4), lumA = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 4; c++) { A[i * 4 + c] = (i * 7919 + c * 104729) & 0xffff; B[i * 4 + c] = (65535 - i * 31 * (c + 1)) & 0xffff; }
    lumA[i] = i % 7 ? Math.exp(i - 30) : 0;
  }
  const record = encodeLampBake({ hash: 'fedcba9876543210', n, A, B, lumA });
  const back = decodeLampBake(record);
  assert.equal(back.hash, 'fedcba9876543210');
  assert.deepEqual(back.n, n);
  assert(bytes(back.A).equals(bytes(A)) && bytes(back.B).equals(bytes(B)) && bytes(back.lumA).equals(bytes(lumA)));
  // A record read back from IndexedDB lands in a buffer of its own, at any offset.
  const shifted = new Uint8Array(record.length + 3); shifted.set(record, 3);
  assert(bytes(decodeLampBake(shifted.subarray(3)).lumA).equals(bytes(lumA)));
  assert.equal(decodeLampBake(new Uint8Array(40)), null);
  assert.equal(decodeLampBake(record.subarray(0, record.length - 1)), null);
});

test('Tideway: a restored bake leaves the fresh light exactly', async (t) => {
  const game = await loadMap('tideway');
  const { level } = game;
  const lights = [];
  level.group.traverse(o => { if (o.isPointLight) lights.push(o); });
  const flags = () => lights.map(l => [l.userData.baked ?? null, l.userData.lampRadius ?? null]);
  const probes = [[0, 1.6, 0], [26.6, 1.6, 0], [0, 1.6, 18], [-15.5, 1.9, 21.5], [5.3, 1.7, -14.2]];

  const fresh = bakeLamps(level, level.lampBake);
  assert.equal(fresh.restored, null);
  const A = bakeUniforms.uBakeA.value.image.data.slice(), B = bakeUniforms.uBakeB.value.image.data.slice();
  const { lumA, n } = lampBakeCpu(), lum = lumA.slice();
  const meter = probes.map(p => bakeIrradianceAt(...p));
  const marks = flags(), lamps = level.lamps.length;
  assert(marks.some(([b]) => b), 'some point light is baked');

  const worker = () => moduleWorker(new URL('../../src/world/LampWorker.js', import.meta.url));
  const threaded = await bakeLampsForPlay(level, level.lampBake, worker);
  assert.equal(lampBakeStats().worker, true, lampBakeStats().error);
  assert.equal(threaded.evals, fresh.evals);
  assert.equal(threaded.hash, fresh.hash);
  assert(bytes(bakeUniforms.uBakeA.value.image.data).equals(bytes(A)));
  assert(bytes(bakeUniforms.uBakeB.value.image.data).equals(bytes(B)));
  assert(bytes(lampBakeCpu().lumA).equals(bytes(lum)));
  assert.deepEqual(flags(), marks);
  assert.deepEqual(probes.map(p => bakeIrradianceAt(...p)), meter);

  // What the menu would store, read back as the next load would.
  assert(stageLampBake('tideway', encodeLampBake({ hash: fresh.hash, n, A, B, lumA: lum })));
  for (const l of lights) { delete l.userData.baked; delete l.userData.lampRadius; }
  let starts = 0;
  const blocked = () => { starts++; throw Error('blocked'); };
  const restored = await bakeLampsForPlay(level, level.lampBake, blocked);
  assert.equal(starts,0);
  assert.equal(restored.restored, 'cache');
  assert.equal(restored.evals, 0);
  assert.equal(restored.hash, fresh.hash);
  assert(bytes(bakeUniforms.uBakeA.value.image.data).equals(bytes(A)) && bytes(bakeUniforms.uBakeB.value.image.data).equals(bytes(B)));
  assert(bytes(lampBakeCpu().lumA).equals(bytes(lum)));
  assert.deepEqual([0, 1, 2].map(i => bakeUniforms.uBakeA.value.image[['width', 'height', 'depth'][i]]), n);
  assert.deepEqual(probes.map(p => bakeIrradianceAt(...p)), meter);
  assert.deepEqual(flags(), marks);
  assert.equal(level.lamps.length, lamps);

  // A record of another map, or of a level that no longer matches, is not used.
  stageLampBake('depot', encodeLampBake({ hash: fresh.hash, n, A, B, lumA: lum }));
  const local = await bakeLampsForPlay(level, level.lampBake, blocked);
  assert.equal(starts,1);
  assert.equal(lampBakeStats().worker,false);
  assert.equal(local.restored,null);
  assert(bytes(bakeUniforms.uBakeA.value.image.data).equals(bytes(A)));
  assert(bytes(bakeUniforms.uBakeB.value.image.data).equals(bytes(B)));
  assert(bytes(lampBakeCpu().lumA).equals(bytes(lum)));
  stageLampBake('tideway', encodeLampBake({ hash: fresh.hash, n, A, B, lumA: lum }));
  const again = bakeLamps(level, { ...level.lampBake, eps: 0.004000001 });
  assert.equal(again.restored, null);
  assert.notEqual(again.hash, fresh.hash);
  t.diagnostic(`fresh ${Math.round(fresh.ms)} ms, restored ${Math.round(restored.ms)} ms`);
});

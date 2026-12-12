// node --test tools/perf/lod_persistence.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry } from 'three';

// Drive the public LOD paths while controlling idle time and transaction commits.
async function fixture(t, name, idle = true) {
  const lod = await import('../../src/render/Lod.js?' + name);
  await lod.lodReady;
  const db = new Map(), tasks = [], writes = [];
  const clock = { now: 0, cost: 0, fail: false };
  const request = result => {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  };
  const connection = { transaction(table, mode) {
    assert.equal(table, 'idx');
    if (mode === 'readonly') return { objectStore: () => ({
      getAllKeys: () => request([...db.keys()]), getAll: () => request([...db.values()]),
    }) };
    const pending = new Map();
    const tx = {
      pending,
      objectStore: () => ({ put(value, key) {
        if (clock.fail) throw new Error('clone failed');
        clock.now += clock.cost;
        pending.set(key, structuredClone(value));
      } }),
      commit() { for (const [key, value] of pending) db.set(key, value); tx.oncomplete(); },
      abort() { tx.onabort?.(); },
    };
    writes.push(tx);
    return tx;
  } };
  globalThis.indexedDB = { open: () => request(connection) };
  if (idle) globalThis.requestIdleCallback = fn => tasks.push(fn);
  t.after(() => { delete globalThis.indexedDB; delete globalThis.requestIdleCallback; });
  t.mock.method(performance, 'now', () => clock.now);
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    if (ms !== 1500) tasks.push(fn); // ignore the successful open's timeout
  });
  await lod.lodCacheLoad();
  const add = (id, bytes = 64, error = 0) => lod.cachedPropIndices(
    Uint32Array.of(0, 1, 2), Float32Array.of(id, 0, 0), Float32Array.of(0),
    () => [{ index: new Uint32Array(bytes / 4), error }],
  );
  function run(remaining = 10) {
    assert.equal(tasks.length, 1, 'expected exactly one scheduled batch');
    tasks.shift()(idle ? { timeRemaining: () => remaining, didTimeout: remaining === 0 } : undefined);
    return writes.at(-1);
  }
  return { lod, add, run, db, tasks, writes, clock };
}

test('a cold load yields between bounded LOD cache transactions', async t => {
  const { lod, add, run, db, tasks, writes } = await fixture(t, 'cold');
  // The depot and all character variants produce ~149 records, including one
  // 1.2 MB static shadow index. Exercise both group arrays and prop levels.
  lod.simplifiedGeometry(new BoxGeometry(2, 2, 2, 8, 8, 8), 100);
  for (let i = 0; i < 148; i++) add(i, i === 64 ? 1206756 : i % 3 ? 4096 : 24576);
  lod.lodCacheSave();
  lod.lodCacheSave();
  assert.equal(writes.length, 0, 'timer must not synchronously clone the backlog');
  while (tasks.length) {
    const tx = run();
    lod.lodCacheSave();
    assert.equal(tasks.length, 0, 'another write started before the commit');
    const values = [...tx.pending.values()];
    const bytes = values.flat().reduce((n, level) => n + (level.index ?? level).byteLength, 0);
    assert(values.length > 0 && values.length <= 12);
    assert(bytes <= 192 * 1024 || values.length === 1, 'large index shared its slice');
    tx.commit();
  }
  assert.equal(db.size, 149);
  assert.equal([...db.values()][0].length, 6, 'material groups lost');
  lod.lodCacheSave();
  assert.equal(tasks.length, 0);
});

test('idle deadlines, elapsed time and replacement during an outstanding save', async t => {
  const { lod, add, run, db, tasks, clock } = await fixture(t, 'deadline');
  for (let i = 0; i < 7; i++) add(i);
  lod.lodCacheSave();
  const first = run(0.25);
  assert.equal(first.pending.size, 1);
  const key = [...first.pending.keys()][0];
  const replacement = add(0, 32, 0.125);
  first.commit();
  clock.cost = 0.55;
  const next = run(0); // idle timeout must make progress even without spare time
  assert.equal(next.pending.size, 2);
  next.commit();
  while (tasks.length) run().commit();
  assert.equal(db.size, 7);
  assert.deepEqual(db.get(key), replacement);
});

test('fallback timer retries aborted transactions and clone failures on the next save', async t => {
  const { lod, add, run, db, tasks, clock } = await fixture(t, 'retry', false);
  const original = add(42);
  lod.lodCacheSave();
  run().abort();
  assert.equal(tasks.length, 0, 'abort caused a busy retry');
  clock.fail = true;
  lod.lodCacheSave();
  run();
  assert.equal(tasks.length, 0, 'clone failure caused a busy retry');
  clock.fail = false;
  lod.lodCacheSave();
  run().commit();
  assert.deepEqual([...db.values()], [original]);
  await lod.lodCacheLoad();
  assert.deepEqual(add(42, 32, 1), original);
  assert.equal(lod.lodStats.cacheHits, 1);
});

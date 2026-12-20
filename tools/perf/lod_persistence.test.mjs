// node --test tools/perf/lod_persistence.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, PlaneGeometry } from 'three';

// Drive the public LOD paths while controlling idle time and transaction commits.
async function fixture(t, name, idle = true) {
  const lod = await import('../../src/render/Lod.js?' + name);
  await lod.lodReady;
  const db = new Map(), tasks = [], writes = [], connections = [];
  const clock = { now: 0, cost: 0, fail: false };
  const request = result => {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  };
  const connection = { close() { this.closed = true; }, transaction(table, mode) {
    if (this.closed) { this.reused = true; throw new Error('closed'); }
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
  globalThis.indexedDB = { open() {
    const handle = { ...connection };
    connections.push(handle);
    return request(handle);
  } };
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
  return { lod, add, run, db, tasks, writes, clock, connections };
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

test('cached reductions follow group boundaries, independent of the material slots', async t => {
  const { lod, run } = await fixture(t, 'group-layout');
  function reduce(split, slot = 0) {
    const g = new PlaneGeometry(1, 1, 16, 16);
    g.addGroup(0, split, slot);
    g.addGroup(split, g.index.count - split, 1);
    return lod.simplifiedGeometry(g, 100, 0.1);
  }
  const original = reduce(384);
  lod.lodCacheSave();
  run().commit();
  await lod.lodCacheLoad();
  reduce(1152);
  assert.equal(lod.lodStats.cacheHits, 0, 'different ranges reused old triangles');
  const same = reduce(384, 2);
  assert.equal(lod.lodStats.cacheHits, 1);
  assert.deepEqual(same.index.array, original.index.array);
  assert.equal(same.groups[0].materialIndex, 2);
});

test('LOD startup shares one deadline across opening and both reads, ignoring late results', async t => {
  const lod = await import('../../src/render/Lod.js?delayed');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const reads = [];
  const request = () => {
    const req = { result: [] };
    reads.push(req);
    return req;
  };
  let open, aborted = 0, closed = 0, saves = 0;
  const connection = {
    transaction: () => ({
      objectStore: () => ({ getAllKeys: request, getAll: request }),
      abort() { aborted++; },
    }),
    close() { closed++; },
  };
  globalThis.indexedDB = { open: () => (open = { result: connection }) };
  globalThis.requestIdleCallback = () => { saves++; };
  t.after(() => { delete globalThis.indexedDB; delete globalThis.requestIdleCallback; });

  let ready = false;
  const startup = lod.lodCacheLoad().then(() => { ready = true; });
  t.mock.timers.tick(900);
  open.onsuccess();
  await flush();
  assert.equal(reads.length, 2);
  reads[0].onsuccess();
  t.mock.timers.tick(599);
  await flush();
  assert.equal(ready, false);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(ready, true, 'stalled read blocked level construction past 1.5 s');
  await startup;
  assert.equal(aborted, 1);
  assert.equal(closed, 1);
  reads[1].onsuccess();
  await flush();
  lod.cachedPropIndices(Uint32Array.of(0, 1, 2), Float32Array.of(1, 0, 0), Float32Array.of(0), () => []);
  lod.lodCacheSave();
  assert.equal(saves, 0, 'late results enabled writes on a closed connection');

  const delayedOpen = lod.lodCacheLoad();
  t.mock.timers.tick(1500);
  await delayedOpen;
  open.onsuccess();
  await flush();
  assert.equal(closed, 2, 'late open leaked its database connection');
  assert.equal(reads.length, 2, 'late open started a new transaction');

  const interrupted = lod.lodCacheLoad();
  open.onsuccess();
  await flush();
  connection.onversionchange?.();
  reads[2].onsuccess();
  reads[3].onsuccess();
  await interrupted;
  lod.cachedPropIndices(Uint32Array.of(0, 1, 2), Float32Array.of(1, 0, 0), Float32Array.of(0), () => []);
  lod.lodCacheSave();
  assert.equal(saves, 0, 'read published a connection after a version change');
});

test('version changes finish active writes and retain queued reductions for a compatible reload', async t => {
  const { lod, add, run, db, tasks, connections } = await fixture(t, 'version');
  for (let i = 0; i < 14; i++) add(i);
  lod.lodCacheSave();
  const active = run();
  const replacement = add(0, 32, 0.125);
  connections[0].onversionchange?.();
  assert.ok(connections[0].closed);
  active.commit();
  assert.equal(db.size, 12);
  assert.equal(tasks.length, 0, 'commit queued another write after close');

  await lod.lodCacheLoad();
  lod.lodCacheSave();
  connections[1].onversionchange?.();
  assert.ok(connections[1].closed);
  tasks.shift()({ didTimeout: true });
  assert.ok(!connections[1].reused, 'idle callback tried to write to a closed database');

  await lod.lodCacheLoad();
  lod.lodCacheSave();
  run().commit();
  assert.equal(db.size, 14);
  assert.deepEqual(db.get(active.pending.keys().next().value), replacement);
});

test('live play defers queued LOD batches until the menu allows writes again', async t => {
  const { lod, add, run, db, tasks, writes } = await fixture(t, 'menu-only');
  for (let i = 0; i < 20; i++) add(i);
  let menu = false;
  const allowed = () => menu;
  lod.lodCacheSave(allowed);
  assert.equal(tasks.length, 0, 'scheduled a write during play');
  menu = true;
  lod.lodCacheSave(allowed);
  // A launch starts while the idle callback is still queued.
  menu = false;
  assert.equal(run(), undefined, 'cloned records after play started');
  assert.equal(writes.length, 0);
  lod.lodCacheSave(allowed);
  assert.equal(tasks.length, 0);
  // The next menu resumes the chain where it stopped and finishes the backlog.
  menu = true;
  lod.lodCacheSave(allowed);
  while (tasks.length) run().commit();
  assert.equal(db.size, 20);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { exercisePhysics, warmPhysics } from '../../src/core/PhysicsWarmup.js';
import { Physics } from '../../src/core/Physics.js';

test('physics warm-up cannot insert temporary bodies in the game world', async () => {
  const game = await Physics.create();
  try {
    const floor = game.addStaticBox({x: 0, y: 0, z: 0}, {x: 3, y: 0.5, z: 3});
    await exercisePhysics();
    assert.equal(game.world.bodies.len(), 1);
    assert.equal(game.world.colliders.len(), 1);
    assert.equal(game.world.getCollider(floor.handle), floor);
    assert.equal(game.stepsTotal, 0);
    game.step(0);
    assert.equal(game.stepsTotal, 1);
  } finally {
    game.world.free();
  }
});

test('only warm from a fresh, reusable copy of the physics module', async t => {
  const devices = {hardwareConcurrency: 4, connection: {saveData: false}};
  const requests = [], workers = [];
  function stub(key, value) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  stub('navigator', devices);
  stub('Worker', class {
    constructor(entry, options) { workers.push({entry, options}); }
  });
  let policy, age = 0;
  t.mock.method(globalThis, 'fetch', async (entry, options) => {
    requests.push(entry);
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.cache, 'only-if-cached');
    if (!policy) throw Error('cache miss');
    return new Response(null, {headers: {
      'cache-control': policy, age: String(age), date: new Date().toUTCString(),
    }});
  });
  await warmPhysics();
  for (policy of ['no-cache, max-age=600', 'max-age=0', 'no-store', 'private']) await warmPhysics();
  policy = 'public, max-age=600, immutable';
  age = 598;
  await warmPhysics();
  assert.equal(workers.length, 0);
  age = 5;
  await warmPhysics();
  assert.equal(workers.length, 1);
  assert.equal(workers[0].entry, requests.at(-1));
  assert.equal(workers[0].options.type, 'module');
  const count = requests.length;
  devices.connection.saveData = true;
  await warmPhysics();
  devices.connection.saveData = false;
  devices.hardwareConcurrency = 2;
  await warmPhysics();
  assert.equal(requests.length, count);
  assert.equal(workers.length, 1);
});

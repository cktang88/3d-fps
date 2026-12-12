import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { G, Physics } from '../../src/core/Physics.js';
import { Match } from '../../src/game/Match.js';

test('visibility keeps the world mask and endpoint allowance without calculating impact normals', async t => {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  const at = x => new Vector3(x, 1, 0);
  const half = new Vector3(0.25, 1, 1);
  physics.addStaticBox(at(1), half, null, {}, G.BOT);
  const wall = physics.addStaticBox(at(3), half);
  physics.step(1 / 60);
  const casts = t.mock.method(physics.world.broadPhase, 'castRay');
  const normals = t.mock.method(physics.world.broadPhase, 'castRayAndGetNormal');
  const origin = at(0);
  assert(physics.lineOfSight(origin, origin));
  assert(physics.lineOfSight(origin, at(2)));
  assert(physics.lineOfSight(origin, at(2.78)));
  assert(!physics.lineOfSight(origin, at(2.85)));
  assert.equal(normals.mock.callCount(), 0);
  assert.equal(casts.mock.callCount(), 3);
  for (const call of casts.mock.calls) {
    assert(!call.arguments.some(arg => typeof arg === 'function'), 'mask-only queries need no JS collider predicate');
  }
  const dir = new Vector3(1, 0, 0);
  const hit = physics.raycast(origin, dir, 5);
  assert.equal(hit.distance, 2.75);
  assert(!physics.raycast(origin, dir, 5, G.WORLD, wall));
  assert.equal(physics.raycast(origin, dir, 5, G.BOT).distance, 0.75);
  assert.equal(normals.mock.callCount(), 3);
  for (const call of normals.mock.calls) {
    assert(!call.arguments.some(arg => typeof arg === 'function'), 'mask and exclusion need no JS collider predicate');
  }
});

test('spawn selection skips beaten pads and still evaluates ties with unchanged random draws', t => {
  const pos = x => new Vector3(x, 0, 0);
  const pads = [20, 25, 1, 40].map(x => ({ pos: pos(x), yaw: 0, lastUsed: -Infinity }));
  const actors = [1, 2].map(x => ({ alive: true, position: pos(x), eye: pos(x) }));
  const queries = [];
  const game = {
    mode: { teams: false }, level: { spawns: { ffa: pads } }, actors, time: 8,
    physics: { lineOfSight(from, to) { queries.push(to.x); return to.x === 25; } },
  };
  const random = t.mock.method(Math, 'random', () => 0.5);
  const result = new Match(game).pickSpawn({ isPlayer: true });
  assert.equal(result.pos.x, 40);
  assert.equal(random.mock.callCount(), 3 * pads.length);
  assert.deepEqual(queries, [20, 20, 20, 20, 25, 40, 40, 40, 40]);
});

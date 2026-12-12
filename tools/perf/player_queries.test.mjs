import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';

const dt = 1 / 60;
async function fixture(t) {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  const player = new Player({ physics, settings: {} });
  physics.addStaticBox(new Vector3(0, -1, 0), new Vector3(10, 1, 10));
  physics.addStaticBox(new Vector3(0, 0.8, -1), new Vector3(1, 0.8, 1));
  physics.step(dt);
  return player;
}

test('idle sweeps still land without unpacking contacts, moving sweeps stop at walls', async t => {
  const player = await fixture(t), k = player.kcc;
  const moves = t.mock.method(k, 'computedMovement').mock;
  const grounded = t.mock.method(k, 'computedGrounded').mock;
  const counts = t.mock.method(k, 'numComputedCollisions').mock;
  const details = t.mock.method(k, 'computedCollision').mock;
  const tick = moveY => {
    player.update(dt, { moveX: 0, moveY });
    player.phys.step(dt);
  };
  player.spawn(new Vector3(0, 0.4, 1), 0);
  for (let i = 0; i < 30; i++) tick(0);
  assert(player.grounded && Math.abs(player.position.y - 0.02) < 0.005);
  assert.equal(moves.callCount(), 30);
  assert.equal(grounded.callCount(), 30);
  assert.equal(counts.callCount(), 0);
  assert.equal(details.callCount(), 0);

  for (let i = 0; i < 30; i++) tick(1);
  assert(details.callCount() > 0);
  assert(player.position.z > MOVE.radius && player.position.z < MOVE.radius + 0.05);
  assert(Math.abs(player.velocity.z) < 0.01);
  const targets = new Set(moves.calls.map(c => c.result));
  assert.equal(targets.size, 2, 'reuse distinct movement and step probe outputs');
});

test('standing and mantle clearance stop at the first blocking shape', async t => {
  const player = await fixture(t), { world } = player.phys;
  const first = t.mock.method(world, 'intersectionWithShape').mock;
  const all = t.mock.method(world, 'intersectionsWithShape').mock;
  player.phys.addStaticBox(new Vector3(3, 1.5, 1), new Vector3(1, 0.1, 1));
  player.phys.step(dt);
  player.spawn(new Vector3(3, 0.03, 1), 0);
  player.setHeight(MOVE.crouchHeight);
  assert(player.canStand(MOVE.crouchHeight));
  assert(!player.canStand());

  player.spawn(new Vector3(0, 0.03, 0.8), 0);
  assert(player.canStand() && player.tryMantle(true));
  player.phys.addStaticBox(new Vector3(0, 2.75, -1), new Vector3(1, 0.1, 1));
  player.phys.step(dt);
  player.spawn(new Vector3(0, 0.03, 0.8), 0);
  assert(!player.tryMantle(true));
  assert.equal(all.callCount(), 0);
  assert(first.callCount() >= 5);
});

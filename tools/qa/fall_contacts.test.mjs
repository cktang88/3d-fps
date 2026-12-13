import assert from 'node:assert/strict';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { G, Physics } from '../../src/core/Physics.js';
import { FallContacts } from '../../src/game/bots/FallContacts.js';
import { Level } from '../../src/world/Level.js';

const v = (x, y, z) => new Vector3(x, y, z);
async function scene(t) {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  return physics;
}

function check(contacts, point, supported, expected = point.clone()) {
  assert.equal(contacts.resolve(point, 0.1), supported);
  assert(point.distanceTo(expected) < 1e-6, `${point.toArray()} expected ${expected.toArray()}`);
}

test('a roof fall reaches the floor and a rotated wall provides no ground friction', async t => {
  const physics = await scene(t);
  const wall = v(1, 1, 0), q = new Quaternion().setFromAxisAngle(v(0, 1, 0), Math.PI / 4);
  physics.addStaticBox(v(0, -0.25, 0), v(10, 0.25, 10));
  physics.addStaticBox(wall, v(0.1, 1, 1), q);
  physics.step(physics.world.timestep);
  const contacts = new FallContacts(physics, v(0, 9, 0));
  check(contacts, v(0, 6, 0), false);
  check(contacts, v(0, -0.02, 0), true, v(0, 0.1, 0));
  check(contacts, v(0, 0.102, 0), true);
  check(contacts, v(0, 0.11, 0), false);
  const at = x => v(x, 0, 0).applyQuaternion(q).add(wall);
  check(contacts, at(0.12), false, at(0.2));
});

test('the stair mesh has a continuous slope and a separate underside', async t => {
  const physics = await scene(t);
  const level = new Level({ physics }, { get: id => id, surface: () => 'metal' });
  level.stairs('steel', 0, 0, 0, 2, 2, 4, 0, { open: true });
  physics.step(physics.world.timestep);
  const contacts = new FallContacts(physics, v(0, 1, 2));
  const normal = v(0, 2, -1).normalize();
  for (const x of [-0.01, 0, 0.01]) {
    const at = distance => v(x, 1, 2).addScaledVector(normal, distance);
    check(contacts, at(0.03), true, at(0.1));
    check(contacts, at(-0.02), true, at(0.1));
  }
  check(contacts, v(0, 0.8, 2), false, v(0, 0.8, 2).addScaledVector(normal, -0.1));
  check(contacts, v(0, 0.4, 2), false);
});

test('visual falls ignore actors, sensors and moving bodies and leave Rapier unchanged', async t => {
  const physics = await scene(t);
  const { world, R } = physics;
  physics.addStaticBox(v(0, -0.25, 0), v(2, 0.25, 2));
  physics.addStaticBox(v(-1, 1, 0), v(0.2, 0.2, 0.2), null, {}, G.PLAYER);
  world.createCollider(R.ColliderDesc.cuboid(0.2, 0.2, 0.2).setTranslation(0, 1, 0).setSensor(true));
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(1, 1, 0));
  world.createCollider(R.ColliderDesc.cuboid(0.2, 0.2, 0.2), body);
  physics.step(world.timestep);
  const before = world.takeSnapshot();
  const contacts = new FallContacts(physics, v(0, 0, 0));
  for (const x of [-1, 0, 1]) check(contacts, v(x, 1.15, 0), false);
  check(contacts, v(0, 0.03, 0), true, v(0, 0.1, 0));
  assert.deepEqual(world.takeSnapshot(), before);
});

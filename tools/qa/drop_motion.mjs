// node tools/qa/drop_motion.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';

// Start at full speed, then delay one tick at the lip. The controller may
// follow the edge down, but cannot acquire more energy than the full drop.
for (const [height, delayAt, delay, jump] of [
  [3.4, -1], [3.4, 0, 0.05], [3.4, 0, 0.1],
  [3.02, 7, 0.1], [3.34, -1], [3.4, 0, 0.1, true],
]) {
  const physics = await Physics.create();
  physics.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(10, 0.5, 20));
  physics.addStaticBox(new Vector3(0, height - 0.25, 4), new Vector3(5, 0.25, 4));
  physics.step(1 / 60);
  const hurt = [], land = [];
  const p = new Player({ physics, settings: {}, onPlayerDamaged: hp => hurt.push(hp) });
  p.spawn(new Vector3(0.132, height + 0.03, 0.36), 0);
  p.spawnProtect = 0;
  for (let i = 0; i < 10; i++) {
    p.update(1 / 60, { moveX: 0, moveY: 0 });
    physics.step(1 / 60);
  }
  assert(p.grounded);
  p.velocity.z = -MOVE.sprint;
  p.events.onLand = speed => land.push(speed);
  for (let i = 0; i < 360; i++) {
    const dt = i === delayAt ? delay : 1 / 240;
    p.update(dt, { moveX: 0, moveY: 1, sprint: true, jumpPressed: jump && i === 1 });
    physics.step(dt);
    if (p.grounded && p.position.y < 0.1) break;
  }
  assert(p.grounded && p.position.y < 0.1);
  assert.equal(land.length, 1);
  const speed = land[0];
  if (jump) assert(speed > 12, 'coyote jump must retain its extra height');
  else assert(speed <= Math.sqrt(2 * MOVE.gravity * height) + 0.005, 'delayed exit added impact speed');
  if (height === 3.4) assert(speed > 11 && p.health < p.maxHealth);
  else assert.equal(p.health, p.maxHealth);
  assert.deepEqual(hurt, p.health === p.maxHealth ? [] : [p.maxHealth - p.health]);
  physics.world.free();
}

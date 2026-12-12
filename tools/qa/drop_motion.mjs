// node tools/qa/drop_motion.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';

// Start at full speed, then delay one tick at the lip. The controller may
// follow the edge down, but cannot acquire more energy than the full drop.
for (const [height, delayAt, delay, jump, z = 0.36] of [
  // A 100 ms first tick used to cost one point here despite full
  // health at a steady rate. Keep both approaches on the same edge.
  [3.1, -1, 0, false, 0.2], [3.1, 0, 0.1, false, 0.2],
  [3.4, -1], [3.4, 0, 0.05], [3.4, 0, 0.1],
  [3.02, 7, 0.1], [3.34, -1], [3.4, 0, 0.1, true],
]) {
  const physics = await Physics.create();
  physics.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(10, 0.5, 20));
  physics.addStaticBox(new Vector3(0, height - 0.25, 4), new Vector3(5, 0.25, 4));
  physics.step(1 / 60);
  const hurt = [], land = [];
  const p = new Player({ physics, settings: {}, onPlayerDamaged: hp => hurt.push(hp) });
  p.spawn(new Vector3(0.132, height + 0.03, z), 0);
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
    if (jump && i === 1) assert(!p.grounded, 'jump should start after losing support');
    p.update(dt, { moveX: 0, moveY: 1, sprint: true, jumpPressed: jump && i === 1 });
    physics.step(dt);
    if (p.grounded && p.position.y < 0.1) break;
  }
  assert(p.grounded && p.position.y < 0.1);
  assert.equal(land.length, 1);
  const speed = land[0];
  if (jump) assert(speed > 12, 'coyote jump must retain its extra height');
  else assert(speed <= Math.sqrt(2 * MOVE.gravity * height) + 0.005, 'delayed exit added impact speed');
  if (height === 3.34) assert(speed > 11 && (speed - 11) * 9 < 0.5, 'exercise zero rounded damage');
  if (height === 3.4) assert(speed > 11 && p.health < p.maxHealth);
  else assert.equal(p.health, p.maxHealth);
  if (height === 3.4 && !jump) assert(p.health >= 97, 'hitch added more than two points over a steady exit');
  assert.deepEqual(hurt, p.health === p.maxHealth ? [] : [p.maxHealth - p.health]);
  physics.world.free();
}

// Delay the impact itself, including a drop straight off a narrow mantle.
for (const [hz, mantle] of [[120, false], [120, true], [30, true]]) {
  const physics = await Physics.create();
  const dt = 1 / hz, run = { moveX: 0, moveY: 1, sprint: true };
  physics.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(10, 0.5, 20));
  physics.addStaticBox(new Vector3(0, mantle ? 0.75 : 2.75, 4), new Vector3(5, 0.25, 4));
  if (mantle) physics.addStaticBox(new Vector3(0, 2, -0.155), new Vector3(5, 1, 0.155));
  physics.step(1 / 60);
  const p = new Player({ physics, settings: {} });
  function tick(t, cmd) {
    p.update(t, cmd);
    physics.step(t);
  }
  p.spawn(new Vector3(0.132, mantle ? 1.03 : 3.03, mantle ? 0.8 : 0.36), 0);
  p.spawnProtect = 0;
  for (let i = 0; i < 10; i++) tick(1 / 60, { moveX: 0, moveY: 0 });
  assert(p.grounded);
  p.velocity.z = -MOVE.sprint;
  if (mantle) {
    tick(dt, { ...run, jumpPressed: true });
    assert.equal(p.mantle?.type, 'mantle');
    for (let i = 0; p.mantle && i < hz; i++) tick(dt, run);
    assert(!p.mantle && p.grounded && Math.abs(p.position.y - 3) < 0.01);
  }
  let speed = null;
  p.events.onLand = v => { speed = v; };
  for (let i = 0; i < hz && p.position.y > (hz === 30 ? 0.45 : 0.15); i++) {
    tick(dt, run);
    if (!i && mantle) assert(!p.grounded, 'expected an immediate drop after the mantle');
  }
  assert(!p.grounded && speed === null);
  tick(0.1, run);
  assert(p.grounded && p.position.y < 0.1);
  assert(speed > 10 && speed < 11, 'delayed impact exceeded the drop');
  assert.equal(p.health, p.maxHealth);
  physics.world.free();
}

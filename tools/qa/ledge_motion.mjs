// node tools/qa/ledge_motion.mjs
// Approaching a platform edge at any frame rate should still carry the
// player forward. The same movement must respect an actual wall.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';

for (const [height, offset, speed, dt, wall] of [
  [2.85, 0.92, MOVE.sprint, 1 / 60, false],
  [4.2, 0.92, MOVE.walk, 1 / 60, false],
  [3.4, 0.36, MOVE.walk, 1 / 120, false],
  [3.4, 0.36, MOVE.slowWalk, 1 / 240, false],
  [1.2, 0.73, MOVE.sprint, 0.1, false],
  [3.4, 0.12, MOVE.sprint, 0.1, false],
  [2.85, 0.01, MOVE.walk, 0.05, false],
  [2.85, 0.01, MOVE.slowWalk, 0.1, false],
  [3.4, 0.12, MOVE.sprint, 1 / 60, true],
  [3.4, 0.12, MOVE.sprint, 0.1, true],
]) {
  const physics = await Physics.create();
  physics.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(10, 0.5, 20));
  physics.addStaticBox(new Vector3(0, height - 0.25, 4), new Vector3(5, 0.25, 4));
  if (wall) physics.addStaticBox(new Vector3(0, 3, -0.6), new Vector3(4, 3, 0.1));
  physics.step(1 / 60);
  const player = new Player({ physics, settings: {} });
  player.spawn(new Vector3(0.132, height + 0.03, offset), 0);
  function tick(t, cmd) {
    player.update(t, cmd);
    physics.step(t);
  }
  for (let i = 0; i < 10; i++) tick(1 / 60, { moveX: 0, moveY: 0 });
  assert(player.grounded);
  const z = player.position.z;
  player.velocity.z = -speed;
  const cmd = { moveX: 0, moveY: 1, sprint: speed === MOVE.sprint, walk: speed === MOVE.slowWalk };
  tick(dt, cmd);
  if (wall) {
    for (let i = 0; i < 10; i++) {
      assert(player.position.z >= -0.5 + MOVE.radius - 0.005, 'crossed a wall');
      tick(dt, cmd);
    }
  } else {
    assert(z - player.position.z > 0.95 * speed * dt, 'flat contact stalled the ledge exit');
    // The first ordinary frame after a hitch can stick too.
    for (let i = 0; i < 72; i++) {
      const before = player.position.z;
      tick(1 / 60, cmd);
      if (before > 0) assert(before - player.position.z > 0.95 * speed / 60, 'stalled before the lip');
    }
    assert(player.grounded && Math.abs(player.position.y) < 0.05, 'missed the landing');
  }
  physics.world.free();
}

// The wide Depot floor alone used to deflect a straight walk sideways.
// A wall along the same route must still stop both movement and velocity.
for (const wall of [false, true]) {
  const physics = await Physics.create();
  physics.addStaticBox(new Vector3(0, -0.25, 0), new Vector3(150, 0.25, 150));
  if (wall) physics.addStaticBox(new Vector3(-1.55, 1.5, 36), new Vector3(1, 1.5, 0.05));
  const player = new Player({ physics, settings: {} });
  physics.step(1 / 60);
  player.spawn(new Vector3(-1.55, 0.05, 38), 0);
  const hz = 120;
  function tick(moveY) {
    player.update(1 / hz, { moveX: 0, moveY });
    physics.step(1 / hz);
  }
  for (let i = 0; i < 3 * hz; i++) tick(0);
  const start = player.position.clone();
  for (let i = 0; i < hz; i++) {
    tick(1);
    assert(Math.abs(player.velocity.x) < 0.01, 'flat floor added sideways speed');
    assert(Math.abs(player.position.x - start.x) < 0.003, 'straight walk drifted sideways');
  }
  if (wall) {
    assert(Math.abs(player.position.z - (36.05 + MOVE.radius + 0.02)) < 0.01, 'missed wall');
    assert(Math.abs(player.velocity.z) < 0.01, 'kept moving into wall');
  } else assert(start.z - player.position.z > 4.2, 'flat floor stopped a straight walk');
  physics.world.free();
}

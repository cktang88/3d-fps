// node tools/qa/ground_drift_motion.mjs
// A second flat-floor contact can arrive after a spurious tilted one.
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { MOVE, Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { physics } = game, player = game.player = new Player(game);
const rest = { moveX: 0, moveY: 0 }, walk = { moveX: 0, moveY: 1 };

function straight(hz = 144, wait = 30, x = 31.5, z = -34.2, alternate = false) {
  const dt = 1 / hz;
  player.spawn(new Vector3(x, 0.05, z), Math.PI / 2);
  for (let i = 0; i < wait; i++) {
    player.update(dt, rest);
    physics.step(dt);
  }
  const start = player.position.clone();
  for (let i = 0; i < hz; i++) {
    const step = alternate ? dt * (i % 2 ? 1.5 : 0.5) : dt;
    player.update(step, walk);
    physics.step(step);
    assert(player.grounded, 'lost ground');
    assert(Math.abs(player.position.z - start.z) < 0.01, 'straight walk drifted');
  }
  return start.x - player.position.x;
}

for (const args of [[], [143], [145], [144, 29], [144, 31], [144, 30, 31.51], [144, 30, 31.5, -34.21]]) {
  assert(straight(...args) > 4.2, 'flat floor stopped the player');
}

// A delayed tick on clear, level ground must not lift or sidestep the
// player. One isolated hitch and one stuttering start both used to hop.
const approach = [1 / 120, 1 / 90, 1 / 144, 1 / 30, 0.05];
const stutter = [...approach, 0.1];
for (const [z, steps, wallYaw, wallX = 30.44] of [
  [-34, [...Array(48).fill(1 / 240), 0.085]],
  [-34.201, [...Array(84).fill(1 / 240), 0.075]],
  // These sweeps can stay grounded while lifting and shoving the capsule sideways.
  [-34.2, [...approach, 0.085]],
  [-34.2, stutter, 0, 30.70],
  [-34.2, stutter],
  [-34.2, stutter, 0],
  [-34.2, stutter, 0.2],
  // Closer walls also appear in the original upward sweep.
  [-34.2, stutter, 0, 30.60],
  [-34.2, stutter, 0.2, 30.47],
]) {
  const wall = wallYaw !== undefined && physics.addStaticBox(
    new Vector3(wallX, 0.75, z), new Vector3(0.025, 0.75, 0.6),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), wallYaw));
  player.spawn(new Vector3(31.5, 0.05, z), Math.PI / 2);
  for (let i = 0; i < 30; i++) {
    player.update(1 / 60, rest);
    physics.step(1 / 60);
  }
  const start = player.position.clone();
  for (const dt of steps) {
    const x = player.position.x;
    player.update(dt, walk);
    physics.step(dt);
    if (wall && dt === 0.1) {
      const gap = player.collider.contactCollider(wall, 0.1)?.distance;
      assert(Math.abs(gap - 0.02) < 0.001, 'hitch did not stop at wall clearance');
      const c = Math.cos(wallYaw), s = Math.sin(wallYaw), v = player.velocity;
      assert(Math.abs(c * v.x - s * v.z) < 0.01, 'kept speed into wall during a hitch');
      assert(Math.abs(s * v.x + c * v.z + MOVE.walk * s) < 0.01, 'lost glancing speed');
    } else if (dt >= 0.075) assert(x - player.position.x > dt * 4, 'hitch lost forward travel');
    assert(player.grounded && Math.abs(player.position.y - start.y) < 0.01, 'flat-ground hop');
    assert(Math.abs(player.position.z - start.z) < 0.01, 'sideways step during a hitch');
  }
  if (wall) physics.world.removeRigidBody(wall.parent());
}

// A nearby step may miss the delayed sweep by a few centimetres. Keep
// the usual approach so the next tick can climb without clipping the lip.
for (const [height, yaw] of [[0.35, -0.2], [0.45, 0.1]]) {
  const step = physics.addStaticBox(new Vector3(30.42, height / 2, -34.2),
    new Vector3(0.025, height / 2, 0.6), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw));
  physics.step(1 / 60);
  player.spawn(new Vector3(31.5, 0.05, -34.2), Math.PI / 2);
  for (let i = 0; i < 30; i++) {
    player.update(1 / 60, rest);
    physics.step(1 / 60);
  }
  for (const dt of [...stutter, ...Array(54).fill(1 / 60)]) {
    player.update(dt, walk);
    physics.step(dt);
    const gap = player.collider.contactCollider(step, 0.1)?.distance;
    assert(gap == null || gap >= -0.001, 'clipped a nearby step after a hitch');
  }
  if (height < MOVE.stepHeight) assert(player.position.x < 30, 'blocked by a walkable step after a hitch');
  physics.world.removeRigidBody(step.parent());
}

// A false steep normal near a triangle seam used to redirect both
// sideways and forward velocity halfway up the office staircase.
const stair = game.level.stairsAudit.find(s => s.start[0] === 8 && s.top === 3.4);
assert(stair);
player.spawn(new Vector3(...stair.start), Math.atan2(-stair.dir[0], -stair.dir[1]));
for (let i = 0; i < 30; i++) {
  player.update(1 / 60, rest);
  physics.step(1 / 60);
}
for (let i = 0; i < 540; i++) {
  const dt = i % 2 ? 1 / 120 - 0.004 : 0.004;
  player.update(dt, walk);
  physics.step(dt);
  assert(Math.abs(player.velocity.x) < 0.05, 'ramp contact redirected a straight climb');
  assert(Math.abs(player.position.x - stair.start[0]) < 0.01, 'drifted across the stairs');
}
assert(player.grounded && Math.abs(player.position.y - stair.top) < 0.05);

// The ramp side screen is also a triangle mesh. It must clip inward
// velocity on contact, even during a smooth uphill step.
const north = game.level.stairsAudit.find(s => s.name === 'Yard north ramp');
const screen = game.level.bridgeDeck.x - game.level.bridgeDeck.halfWidth + 0.12;
const start = new Vector3(...north.start);
start.x -= 0.81;
player.spawn(start, -Math.PI);
for (let i = 0; i < 30; i++) {
  player.update(1 / 60, rest);
  physics.step(1 / 60);
}
let touches = 0;
for (let i = 0; i < 45; i++) {
  player.update(1 / 60, { moveX: 0.18, moveY: 1 });
  physics.step(1 / 60);
  if (player.position.y > 0.45 && player.position.x - screen < MOVE.radius + 0.021) {
    assert(player.velocity.x > -0.1, 'retained speed into the ramp screen');
    touches++;
  }
}
assert(touches > 5 && player.position.y > 0.9, 'did not climb alongside the screen');

// Same surface material as the ground. Its vertical face must still block.
physics.addStaticBox(new Vector3(27.8, 1.5, -34.2), new Vector3(0.05, 1.5, 1), null, { surface: 'dirt' });
physics.step(1 / 60);
straight();
assert(Math.abs(player.position.x - (27.85 + MOVE.radius + 0.02)) < 0.01, 'missed wall');
assert(Math.abs(player.velocity.x) < 0.01, 'kept moving into wall');
// Walk parallel to a side wall and stop at the perpendicular face.
physics.addStaticBox(new Vector3(29.9, 1.5, -34.621), new Vector3(2.1, 1.5, 0.05));
physics.step(1 / 60);
straight(120, 30, 31.5, -34.2, true);
assert(Math.abs(player.position.x - (27.85 + MOVE.radius + 0.02)) < 0.01, 'missed wall with uneven steps');

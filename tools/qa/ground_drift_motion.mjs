// node tools/qa/ground_drift_motion.mjs
// A second flat-floor contact can arrive after a spurious tilted one.
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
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

// Walk straight at both three-pallet stacks, including the off-centre
// and long-face approaches where only a delayed update used to climb.
for (const [x, z, nx, nz, offset = 0] of [
  [12.6, -22, -1, 0], [12.6, -22, -1, 0, -0.6], [29.5, 6, 1, 0], [29.5, 6, 0, 1],
]) {
  const pallet = physics.raycast(new Vector3(x, 0.6, z), new Vector3(0, -1, 0), 0.3);
  const top = 3 * 0.144; // Three EPAL decks, including their runners.
  assert(pallet && Math.abs(pallet.point.y - top) < 0.001);
  const outward = new Vector3(nx, 0, nz).applyQuaternion(pallet.collider.rotation());
  const origin = new Vector3().copy(pallet.collider.translation());
  const half = pallet.collider.halfExtents();
  origin.y += half.y + 0.03;
  origin.addScaledVector(outward, nx ? half.x : half.z);
  origin.addScaledVector(new Vector3(-outward.z, 0, outward.x), offset * half.z).addScaledVector(outward, 1.125);
  const floor = physics.raycast(origin, new Vector3(0, -1, 0), 0.65);
  const start = floor.point.add(new Vector3(0, 0.05, 0));
  for (const hz of [0, 30, 60, 120, 240]) {
    player.spawn(start, Math.atan2(outward.x, outward.z));
    for (let i = 0; i < 30; i++) {
      player.update(1 / 60, rest);
      physics.step(1 / 60);
    }
    const steps = hz ? Array(Math.ceil(0.66 * hz)).fill(1 / hz) : [...stutter, ...Array(16).fill(1 / 60)];
    let reached = false;
    for (const dt of steps) {
      player.update(dt, walk);
      physics.step(dt);
      const gap = player.collider.contactCollider(pallet.collider, 0.1)?.distance;
      assert(gap == null || gap >= -0.001, 'capsule clipped the pallet lip');
      reached ||= player.grounded && Math.abs(player.position.y - (top + 0.02)) < 0.01;
    }
    assert(reached && player.health === 100, `failed to climb pallets at ${x},${z} (${hz || 'delay'})`);
    if (!hz) assert(player.grounded && Math.abs(player.position.y - (top + 0.02)) < 0.01, 'failed to stay on the pallets');
  }
}

// A delayed approach to the stacked crates must stop at the same lip
// as a steady walk. At the step-height limit the player must still climb.
function approachLip(body, world, start, yaw, steps, box, stop = 0.755) {
  body.spawn(start.clone(), yaw);
  for (let i = 0; i < 30; i++) {
    body.update(1 / 60, rest);
    world.step(1 / 60);
  }
  for (const dt of steps) {
    body.update(dt, walk);
    world.step(dt);
    if (box) {
      const gap = body.collider.contactCollider(box, 0.1)?.distance;
      assert(gap == null || gap >= -0.001, 'clipped a step at the height limit');
    } else {
      assert(body.position.distanceTo(start) < stop + 0.035, 'capsule clipped the crate lip');
      assert(body.position.y < 0.10, 'player climbed through stacked crates');
    }
  }
  if (box) assert(body.position.z < -0.5, 'failed to walk up the maximum step');
  else assert(body.position.distanceTo(start) > stop - 0.035, 'stopped short of the crates');
}
const delayed = [...stutter, ...Array(28).fill(1 / 60)];
for (const steps of [Array(40).fill(1 / 60), delayed]) {
  approachLip(player, physics, new Vector3(26.159830546, 0.05, -24.604269956), -1.991592601, steps);
  // The ordinary sweep can lift the capsule onto a corner taller than the step limit.
  approachLip(player, physics, new Vector3(-27.713849121, 0.05, 14.103507184), -1.37079633, steps, null, 0.675);
  // A single face can produce several contacts on the same steep lip.
  approachLip(player, physics, new Vector3(-9.677124324, 0.05, 21.432489203), -0.970796295, steps, null, 0.675);
  // The manual down sweep can catch a taller lip with little side slip.
  approachLip(player, physics, new Vector3(45.617134394, 0.05, 5.124087773), 0.149999997, steps, null, 0.675);
  approachLip(player, physics, new Vector3(29.441568015, 0.05, -23.483402084), 1.150000052, steps, null, 0.795);
  // An auto-step during the across sweep must not embed the capsule in the upper crate.
  approachLip(player, physics, new Vector3(26.233, 0.05, -24.572), -1.992, steps, null, 0.675);
  approachLip(player, physics, new Vector3(-7.282007, 0.05, 22.33305), 0.6, steps, null, 0.795);
}
const flat = await Physics.create();
flat.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(8, 0.5, 8));
const halfStep = MOVE.stepHeight / 2;
const tread = flat.addStaticBox(new Vector3(0, halfStep, -1.5), new Vector3(3, halfStep, 1.5));
flat.step(1 / 60);
const walker = new Player({ physics: flat, settings: {} });
approachLip(walker, flat, new Vector3(0.15, 0.05, 1.125), 0, delayed, tread);
const startAtLimit = new Vector3(0, 0.05, 1.129);
approachLip(walker, flat, startAtLimit, 0, delayed, tread);
// A 435 mm pallet raised 20 mm has its top above the 450 mm limit.
flat.world.removeRigidBody(tread.parent());
flat.addStaticBox(new Vector3(0, 0.02 + 0.435 / 2, -1.5), new Vector3(3, 0.435 / 2, 1.5));
flat.step(1 / 60);
approachLip(walker, flat, startAtLimit, 0, delayed, null, startAtLimit.z - MOVE.radius - 0.02);
flat.world.free();

// A 435 mm box raised 20 mm above the approach exceeds the step limit.
// Vary run-up and gap to cover a native step, a manual probe after
// hitting the wall and a sweep that first reports only floor contact.
for (const [gap, z] of [[0.25, 1.125], [0.25, 1.075], [0.25, 1.175], [0.335, 1.175]]) {
  const edge = await Physics.create();
  edge.addStaticBox(new Vector3(0, -0.5, 2 + gap), new Vector3(4, 0.5, 2));
  edge.addStaticBox(new Vector3(0, 0.02 + 0.435 / 2, -0.05), new Vector3(4, 0.435 / 2, 0.05));
  edge.step(1 / 60);
  const approachGap = new Player({ physics: edge, settings: {} });
  approachGap.spawn(new Vector3(0.15, 0.05, z), 0);
  for (let i = 0; i < 56; i++) {
    const dt = i < 30 ? 1 / 60 : 1 / 30;
    approachGap.update(dt, i < 30 ? rest : walk);
    edge.step(dt);
    assert(approachGap.position.z >= MOVE.radius, `climbed a raised lip across gap ${gap} from ${z}`);
  }
  assert(approachGap.position.z < 0.5, 'did not reach the gap');
  edge.world.free();
}

// At 120 Hz the feet can straddle the approach edge when the capsule
// centre crosses a 375 mm gap. Keep the supported 435 mm walk-up.
const seam = await Physics.create();
seam.addStaticBox(new Vector3(0, -0.5, 2.375), new Vector3(4, 0.5, 2));
const lip = seam.addStaticBox(new Vector3(0, 0.435 / 2, -1.5), new Vector3(4, 0.435 / 2, 1.5));
seam.step(1 / 60);
approachLip(new Player({ physics: seam, settings: {} }), seam,
  new Vector3(0.15, 0.05, 1.129), 0, Array(94).fill(1 / 120), lip);
seam.world.free();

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

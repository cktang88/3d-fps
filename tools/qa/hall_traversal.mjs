// node tools/qa/hall_traversal.mjs [30 60 120]
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const rates = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [30, 60, 120];
assert(rates.every((n) => Number.isInteger(n) && n >= 20 && n <= 500), 'Expected 20–500 Hz');
const game = await loadDepot();
const { physics, nav } = game;
const player = game.player = new Player(game);
const point = (x, z) => new Vector3(x, 0.05, z);
const fmt = (p) => [p.x, p.z].map((n) => n.toFixed(2)).join(', ');
const lanes = [];
function bothWays(a, b) {
  lanes.push([a, b], [b, a]);
}
// Independent approaches to the actual openings, including both shoulders of the road.
for (const side of [-1, 1]) for (const z of [-2.75, 0, 3.75, 8]) {
  bothWays(point(side * 17.5, z), point(side * 12.5, z));
}
for (const x of [-12.25, -11.25, -10.9, -10.25, 0.8, 3.3, 5.8]) {
  bothWays(point(x, -12.5), point(x, -7));
}
for (const x of [-5.8, -3.3, -0.8, 11.3, 12.3, 12.35, 13.3]) {
  bothWays(point(x, 22), point(x, 17.5));
}

// The KCC can dip a few centimetres into the ground at 20 Hz. Leave the
// lowest 5 cm clear while probing the full width and headroom of each actor.
const halfHeight = (MOVE.standHeight - 0.05) / 2;
const shape = new physics.R.Capsule(halfHeight - MOVE.radius, MOVE.radius);
const rotation = { x: 0, y: 0, z: 0, w: 1 };
function clearance(p, label) {
  const center = { x: p.x, y: p.y + MOVE.standHeight - halfHeight, z: p.z };
  let hit;
  physics.world.intersectionsWithShape(center, rotation, shape, (other) => {
    if (other.contactShape(shape, center, rotation, 0)?.distance < -0.01) hit = other;
    return !hit;
  }, undefined, groups(0xffff, G.WORLD), player.collider);
  if (hit) throw Error(`${label} clips (${fmt(hit.translation())}) at (${fmt(p)})`);
}

const idle = { moveX: 0, moveY: 0 };
const walk = { moveX: 0, moveY: 1 };
function cross(from, to, hz, blocked = false) {
  const label = `${hz} Hz (${fmt(from)}) to (${fmt(to)})`;
  const dir = to.clone().sub(from).normalize();
  player.spawn(from, Math.atan2(-dir.x, -dir.z));
  const p = player.position;
  const settle = Math.ceil(hz * 0.2);
  for (let frame = -settle; frame < hz * 2; frame++) {
    player.update(1 / hz, frame < 0 ? idle : walk);
    physics.step(1 / hz);
    clearance(p, label);
    if (frame < 0) continue;
    // The controller can lose floor contact for a single tick at low rates.
    assert((player.grounded || player.wasGrounded) && Math.abs(p.y) < 0.1 && player.height === MOVE.standHeight,
      label + ' unstable at ' + fmt(p));
    if (!blocked && player.grounded && p.distanceTo(to) <= MOVE.radius) return;
    if (blocked) {
      // Both wall faces must stop the capsule before it reaches the corner.
      assert(Math.abs(p.x) + MOVE.radius < Math.abs(to.x) && Math.abs(p.z) + MOVE.radius < Math.abs(to.z),
        label + ' escaped the corner at ' + fmt(p));
    }
  }
  assert(blocked && p.distanceTo(to) < 1.3, label + ' stalled at ' + fmt(p));
}

const options = { halfExtents: { x: 0.4, y: 0.5, z: 0.4 } };
function navigation(from, to, kind) {
  const direct = kind === 'lane';
  const label = `Detour (${fmt(from)}) to (${fmt(to)})`;
  const a = nav.query.findNearestPoly(from, options);
  assert(a.nearestRef && from.distanceTo(a.nearestPoint) < 0.2, label + ' missing start');
  const ray = nav.query.raycast(a.nearestRef, a.nearestPoint, to);
  assert(ray.success && (direct ? ray.t > 1 : ray.t < 1), label + ' unexpected wall crossing');
  if (kind === 'corner') return;
  // Detour can return success for a partial path. Check where it actually ends.
  const { success, path } = nav.query.computePath(from, to, options);
  assert(success && path.length && to.distanceTo(path.at(-1)) < 0.2, label + ' incomplete');
  const length = path.reduce((sum, p, i) => i ? sum + new Vector3().copy(p).distanceTo(path[i - 1]) : 0, 0);
  assert(length < from.distanceTo(to) + (direct ? 0.5 : 10), label + ' detour of ' + length.toFixed(2) + ' m');
}

// A diagonal between the two narrow doors is obstructed. Let a production
// Crowd agent round the cover and check its actual path against Rapier.
function diagonal(from, to, hz) {
  const label = `Crowd ${hz} Hz (${fmt(from)}) to (${fmt(to)})`;
  const agent = nav.addAgent(from);
  try {
    agent.requestMoveTarget(to);
    for (let i = 0; i < hz * 15; i++) {
      nav.update(1 / hz);
      const pos = agent.position();
      clearance(pos, label);
      if (to.distanceTo(pos) < MOVE.radius) return;
    }
    throw Error(label + ' stopped at ' + fmt(agent.position()));
  } finally { nav.removeAgent(agent); }
}

for (const [from, to] of lanes) {
  navigation(from, to, 'lane');
  for (const hz of rates) cross(from, to, hz);
}
for (const x of [-15, 15]) for (const z of [-9.8, 19.8]) {
  const from = point(x - Math.sign(x) * 1.5, z - Math.sign(z) * 1.5), corner = point(x, z);
  navigation(from, corner, 'corner');
  for (const hz of rates) cross(from, corner, hz, true);
}
const nw = point(-11.25, -12.5), se = point(12.3, 22);
for (const [from, to] of [[nw, se], [se, nw]]) {
  navigation(from, to, 'diagonal');
  for (const hz of rates) diagonal(from, to, hz);
}
console.log(`Transfer hall passed ${lanes.length} crossings, four blocked corners at ${rates.join('/')} Hz and both Detour diagonals. Nav ${nav.inputHash()}.`);

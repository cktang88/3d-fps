// Real Rapier player and Recast/Detour tests, without a browser or WebGL.
// node tools/qa/building_traversal.mjs          # 30, 60 and 120 Hz
// node tools/qa/building_traversal.mjs 60 144   # specific simulation rates
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const rates = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [30, 60, 120];
assert(rates.every((hz) => Number.isInteger(hz) && hz >= 10 && hz <= 500), 'Expected frame rates from 10 to 500 Hz');
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const format = (v) => [v.x, v.y, v.z].map((n) => +n.toFixed(2)).join(', ');

const game = await loadDepot();
const { physics, level, nav } = game;
const player = game.player = new Player(game);
const view = new FPCamera(game.renderer.camera, new THREE.PerspectiveCamera(), { fov: 100, viewmodelFov: 65 });
const eyeProbe = new physics.R.Ball(0.08);
const rotation = { x: 0, y: 0, z: 0, w: 1 };
function checkEye(eye) {
  assert(!physics.world.intersectionWithShape(eye, rotation, eyeProbe, undefined, groups(0xffff, G.WORLD), player.collider),
    'Camera intersects the world at ' + format(eye));
}
physics.step(1 / 60);
const windows = level.windows.filter((w) => w.vaultable);
const groundWindows = windows.filter((w) => w.y0 === 0);
const narrowDoors = level.doors.filter((d) => d.w <= 1.7);
const stairs = level.stairsAudit;
const ramps = stairs.filter((s) => s.ramp);
assert(level.doors.length >= 33 && windows.length >= 22 && stairs.length >= 6 && ramps.length === 2,
  'Depot opening/flight registry is incomplete');
const failures = [];
let checks = 0;
function check(name, fn) {
  checks++;
  try { fn(); } catch (e) {
    failures.push(name + ': ' + e.message);
    console.error('FAIL', failures.at(-1));
  }
}

// Check the capsule throughout scripted vaults too. A clear endpoint can hide a clipped
// lintel. Rapier reports near contacts here, so verify penetration against the live collider.
function checkCapsule() {
  const body = player.collider;
  let hit;
  physics.world.intersectionsWithShape(body.translation(), body.rotation(), body.shape, (other) => {
    if (body.contactCollider(other, 0)?.distance < -0.01) hit = other;
    return !hit;
  }, undefined, groups(0xffff, G.WORLD), body);
  if (hit) throw Error(`capsule at (${format(player.position)}) height ${player.height} clips collider at (${format(hit.translation())})`);
}

const idle = { moveX: 0, moveY: 0 };
const forward = { moveX: 0, moveY: 1 };
function tick(dt, input) {
  player.update(dt, input);
  physics.step(dt);
  checkCapsule();
  view.update(dt, player);
  checkEye(view.camera.position);
}
function start(dt, position, direction) {
  player.spawn(position, Math.atan2(-direction.x, -direction.z));
  view.resetForSpawn();
  checkCapsule();
  for (let i = 0; i < Math.ceil(0.3 / dt); i++) tick(dt, idle);
  assert(player.grounded && Math.abs(player.position.y - position.y) < 0.15, 'No stable footing at ' + format(position));
}

function crossOpening(dt, opening, sign, offset = 0) {
  const { x, y0, z, nx, nz, vaultable } = opening;
  const center = V(x, y0 + 0.05, z);
  const dir = V(nx * sign, 0, nz * sign);
  const left = V(dir.z, 0, -dir.x);
  const from = center.clone().addScaledVector(dir, -1).addScaledVector(left, offset);
  const corner = !vaultable && offset !== 0;
  // Enter at a shallow angle, release sprint, then lean toward the jamb while straightening.
  const approach = corner ? dir.clone().addScaledVector(left, -0.35 * Math.sign(offset)) : center.clone().sub(from);
  start(dt, from, approach);
  if (vaultable && offset) for (let i = 0; i < Math.round(0.1 / dt); i++) tick(dt, forward);
  let crossed = false;
  for (let frame = 0; frame < 2 / dt; frame++) {
    if (corner) {
      if (frame === Math.round(0.22 / dt)) player.yaw = Math.atan2(-dir.x, -dir.z);
      tick(dt, { ...forward, sprint: frame * dt < 0.11, leanLeft: offset > 0, leanRight: offset < 0 });
    } else tick(dt, vaultable ? { ...forward, jumpPressed: frame === 0, jumpHeld: true } : forward);
    const along = (player.position.x - x) * dir.x + (player.position.z - z) * dir.z;
    if (!crossed && along >= 0) {
      const lateral = Math.abs((player.position.x - x) * dir.z - (player.position.z - z) * dir.x);
      assert(lateral + MOVE.radius <= opening.w / 2, 'Bypassed the opening');
      if (vaultable) {
        assert(player.position.y >= y0 + opening.sill - 0.01, 'Feet below sill');
        assert(player.position.y + player.height <= y0 + opening.top + 0.01, 'Head above opening');
      }
      crossed = true;
    }
    if (crossed && along >= 0.8 && !player.mantle && player.grounded) {
      assert(player.alive && player.canStand(), 'No standing room on far side');
      if (!vaultable) assert(Math.abs(player.position.y - y0) < 0.15, 'Unexpected step in doorway');
      return;
    }
  }
  throw Error('Did not cross and land, stopped at ' + format(player.position));
}

// Crawl under the warehouse stairs. The real underside has zones where only prone fits,
// then crouching fits, and finally full standing height is possible again.
function crawlUnderStairs(dt) {
  start(dt, V(-16.4, 0.05, -42.5), V(0, 0, 1));
  tick(dt, { ...idle, pronePressed: true });
  for (let i = 0; i < 5 / dt && player.position.z < -39.9; i++) tick(dt, forward);
  assert(player.prone && player.position.z >= -39.9 && !player.canStand(MOVE.crouchHeight), 'Did not reach low clearance');
  const highEye = player.position.clone().add(V(0, MOVE.eyeStand, 0));
  player.constrainEye(highEye);
  assert(highEye.y < player.position.y + MOVE.crouchHeight, 'Standing camera escaped through the stair ramp');
  checkEye(highEye);
  for (const button of ['jumpPressed', 'crouchPressed', 'pronePressed']) {
    tick(dt, { ...idle, [button]: true });
    assert(player.prone && !player.mantle && player.height === MOVE.proneHeight, button + ' stood through the ramp');
  }
  player.yaw += Math.PI;
  for (let i = 0; i < 3 / dt && player.position.z > -40.7; i++) tick(dt, forward);
  tick(dt, { ...idle, pronePressed: true });
  assert(!player.prone && player.crouching && player.height === MOVE.crouchHeight, 'Did not recover to crouch under ramp');
  for (let i = 0; i < 2 / dt && player.position.z > -42; i++) tick(dt, forward);
  tick(dt, { ...idle, crouchPressed: true });
  assert(!player.crouching && player.height === MOVE.standHeight, 'Could not stand after clearing the ramp');
}

function climbAndReturn(dt, stair, side = 0) {
  const foot = V(...stair.start);
  const dir = V(stair.dir[0], 0, stair.dir[1]);
  const left = V(dir.z, 0, -dir.x);
  // Sprint diagonally onto the first tread, then align with the flight.
  const from = foot.clone().addScaledVector(left, side * 0.38);
  start(dt, from, dir.clone().addScaledVector(left, -side * 0.3));
  let landed = null;
  for (let i = 0; i < 5 / dt; i++) {
    if (side && i === Math.round(0.2 / dt)) player.yaw = Math.atan2(-dir.x, -dir.z);
    tick(dt, side && i * dt < 0.2 ? { ...forward, sprint: true } : forward);
    if (player.grounded && Math.abs(player.position.y - stair.top) < 0.05) {
      landed ??= player.position.clone();
      if (player.position.distanceTo(landed) >= 0.65) break;
    }
  }
  assert(landed && player.grounded && Math.abs(player.position.y - stair.top) < 0.05 &&
    player.position.distanceTo(landed) >= 0.65, 'Did not walk onto landing, stopped at ' + format(player.position));
  // Reverse from the landing actually reached by the player, without teleporting.
  for (let i = 0; i < Math.ceil(0.3 / dt); i++) tick(dt, idle);
  player.yaw += Math.PI;
  for (let i = 0; i < 5 / dt; i++) {
    tick(dt, forward);
    if (player.grounded && player.position.clone().sub(foot).dot(dir) < 0.15 && Math.abs(player.position.y - foot.y) < 0.15) {
      assert.equal(player.health, player.maxHealth, 'Took damage on the stairs');
      return;
    }
  }
  throw Error('Could not descend to foot, stopped at ' + format(player.position));
}

// Two walkable levels share the same XZ coordinates. Check the full deck under
// the canopy and the independent ground routes through the steel supports.
function walkYard(dt, from, dir, distance, deck = 0) {
  start(dt, from, dir);
  for (let i = 0; i < (distance / 3 + 1) / dt; i++) {
    tick(dt, forward);
    const p = player.position;
    if (deck && Math.abs(p.z) < 4.5) assert(Math.abs(p.y - deck) < 0.1, 'Left the raised deck');
    if (!deck) assert(p.y < 0.3, 'Unexpected climb in the underpass');
    if (p.clone().sub(from).dot(dir) >= distance && player.grounded) {
      assert(player.health === player.maxHealth && p.y < 0.3 && player.canStand(), 'Unstable yard exit');
      return;
    }
  }
  throw Error('Yard route stopped at ' + format(player.position));
}

function label(o) { return o.name + ' (' + format(V(o.x, o.y0, o.z)) + ')'; }
for (const hz of rates) {
  for (const door of level.doors) for (const direction of [-1, 1]) {
    check(`${hz} Hz door ${label(door)} direction ${direction}`, () => crossOpening(1 / hz, door, direction));
  }
  for (const door of narrowDoors) for (const direction of [-1, 1]) for (const side of [-1, 1]) {
    // A straight approach here overlaps the jamb by 13 cm. The diagonal must clear it.
    const offset = side * (door.w / 2 - MOVE.radius + 0.13);
    check(`${hz} Hz corner ${label(door)} direction ${direction} side ${side}`, () => crossOpening(1 / hz, door, direction, offset));
  }
  for (const s of stairs) for (const side of [0, -1, 1]) {
    check(`${hz} Hz stairs ${s.name} side ${side}`, () => climbAndReturn(1 / hz, s, side));
  }
  const x = ramps[0].start[0];
  const span = V(...ramps[0].start).distanceTo(V(...ramps[1].start));
  for (const r of ramps) for (const offset of [-0.75, 0, 0.75]) {
    const from = V(...r.start).add(V(offset, 0, 0));
    check(`${hz} Hz bridge from ${r.name} offset ${offset}`, () =>
      walkYard(1 / hz, from, V(r.dir[0], 0, r.dir[1]), span - 0.2, r.top));
  }
  for (const z of [-7, 3.8]) for (const sign of [-1, 1]) {
    check(`${hz} Hz underpass z=${z} direction ${sign}`, () =>
      walkYard(1 / hz, V(x - sign * 3.3, 0.05, z), V(sign, 0, 0), 6.4));
  }
  check(`${hz} Hz enter open container`, () => walkYard(1 / hz, V(x, 0.05, -6.6), V(0, 0, 1), 5.5));
  check(`${hz} Hz crawl under warehouse stairs`, () => crawlUnderStairs(1 / hz));
  for (const w of windows) for (const offset of [0, -0.2, 0.2]) {
    check(`${hz} Hz window exit ${label(w)} offset ${offset}`, () => crossOpening(1 / hz, w, 1, offset));
  }
  for (const w of groundWindows) check(`${hz} Hz window entry ${label(w)}`, () => crossOpening(1 / hz, w, -1));
}

// Detour may report success for a partial route, so compare the final polygon.
function nearest(point) {
  const result = nav.query.findNearestPoly(point, { halfExtents: { x: 0.8, y: 0.6, z: 0.8 } });
  assert(result.nearestRef, 'No navmesh at ' + format(point));
  return result;
}
function route(from, to) {
  const a = nearest(from), b = nearest(to);
  const r = nav.query.findPath(a.nearestRef, b.nearestRef, a.nearestPoint, b.nearestPoint);
  try {
    assert(r.success && r.polys.size && r.polys.get(r.polys.size - 1) === b.nearestRef, 'Incomplete route to ' + format(to));
  } finally { r.polys.destroy(); }
}

const buildings = {
  warehouse: [[-12, 0, -34], [0, 4, -46]],
  office: [[1, 0, 36], [0, 3.4, 37]],
  'western ruins': [[-44, 0, -16], [-42, 0, 18], [-38, 0, 34]],
  'pump house': [[15, 0, -16]],
  'guard tower': [[-48, 4.2, -40]],
  'transfer hall': [[3.3, 0, -6], [-3.3, 0, 15]],
  'loading dock': [[13, 1.2, -24.5]],
  'yard bridge': ramps.map((s) => s.landing),
};
for (const [name, targets] of Object.entries(buildings)) {
  for (const point of targets) check('Detour ' + name + ' ' + point, () => {
    route(V(0, 0, 0), V(...point));
    route(V(...point), V(0, 0, 0));
  });
}
for (const d of level.doors) check('Detour door ' + label(d), () => {
  const a = V(d.x - d.nx, d.y0, d.z - d.nz), b = V(d.x + d.nx, d.y0, d.z + d.nz);
  route(a, b);
  const { success, path } = nav.query.computePath(a, b, { halfExtents: { x: 0.8, y: 0.6, z: 0.8 } });
  assert(success && path.length, 'No local route');
  const length = path.reduce((sum, p, i) => i ? sum + V(p.x, p.y, p.z).distanceTo(path[i - 1]) : sum, 0);
  assert(length <= 3.5, `2 m door crossing takes ${length.toFixed(1)} m, likely a detour`);
});

console.log(`${checks - failures.length}/${checks} checks passed at ${rates.join('/')} Hz. ${level.doors.length} doors both ways, ${narrowDoors.length} narrow doors from both corners, ${stairs.length} stair/ramp round trips straight and diagonal, yard bridge and underpasses, ${windows.length} window exits, ${groundWindows.length} window entries, ${Object.keys(buildings).length} Detour groups. Nav ${nav.inputHash()}.`);
if (failures.length) process.exitCode = 1;

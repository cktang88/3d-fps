// node tools/qa/bot_decisions.mjs
// Simulate both rosters on the real Depot navmesh without a browser or rendering.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { Match } from '../../src/game/Match.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
let seed = 31415;
Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
game.mode = { teams: true, score: [0, 0], scoreLimit: 45 };
game.player = { team: 0, position: new THREE.Vector3() };
game.time = 0;
game.audio = { footstep() {} };
const match = new Match(game);
const dt = 1 / 30;

function deploy(team, { pos, yaw }) {
  const b = new Bot(game, team);
  const start = game.nav.closest(pos);
  b.agent = game.nav.addAgent(start);
  b.spawn(start, yaw);
  return b;
}

function roster(...teams) {
  for (const b of game.bots ?? []) game.nav.removeAgent(b.agent);
  game.bots = game.actors = teams.flatMap((team) => game.level.spawns[team].slice(1, 7).map((slot) => deploy(team, slot)));
  return game.bots;
}

function step(updateControl = true) {
  game.time += dt;
  game.nav.update(dt);
  for (const b of game.bots) b.update(dt);
  if (updateControl && game.mode.control) match.updateControl(dt);
}

for (const team of [0, 1]) {
  const c = game.mode.control = match.beginControl();
  const bots = roster(team);
  for (let i = 0; i < 30; i++) step();
  assert(bots.every((b) => b.goal === 'control' && c.contains(b.moveTarget)), 'open point ignored');
  const distinct = new Set(bots.map((b) => b.moveTarget.toArray().map(Math.round).join(',')));
  assert(distinct.size >= 5, 'team assigned overlapping slots');
  let first = null, held = 0, supporting = 0;
  for (let i = 0; i < 40 / dt; i++) {
    step();
    if (bots.some((b) => c.contains(b.position))) first ??= i * dt + 1;
    if (bots.filter((b) => c.contains(b.position)).length >= 2) held += dt;
    if (bots.some((b) => b.controlRole === 'support' && b.moveTarget && !c.contains(b.moveTarget))) supporting += dt;
  }
  console.log(`Team ${team} reached the point after ${first?.toFixed(1)}s, occupied by two for ${held.toFixed(1)}s, supported for ${supporting.toFixed(1)}s.`);
  assert(first && first < 30 && held > 5 && supporting > 5, 'team failed to secure the point');
  c.status = 'contested';
  for (const b of bots) { b.think(); b.update(dt); }
  assert(bots.every((b) => b.controlRole === 'capture' && c.contains(b.moveTarget)), 'support did not return to contest');
}

// Isolate movement decisions from eliminations. Both teams should still enter the point
// after noticing one another instead of permanently stopping on the outside lanes.
seed = 31415;
game.mode.control = match.beginControl();
for (const b of roster(0, 1)) {
  b.weapon.update = () => [];
  b.grenades = 0;
}
let contest = 0;
for (let i = 0; i < 36 / dt; i++) {
  step();
  if (game.mode.control.status === 'contested') contest += dt;
}
assert(contest > 5, 'the two teams abandoned the zone as soon as they met');
console.log(`Both teams contested the zone for ${contest.toFixed(1)}s in a 36s run without eliminations.`);

game.mode.control = null;
const bots = roster(0);
for (let i = 0; i < 30; i++) step();
assert(new Set(bots.map((b) => b.moveTarget.toArray().map(Math.round).join(','))).size >= 4, 'patrol clumped');
const [listener, reporter] = bots;
const hidden = { alive: true,
  get position() { throw Error('read hidden position'); },
  get health() { throw Error('read hidden health'); },
};
const report = reporter._newRec(new THREE.Vector3(0, 0, 0));
report.spotted = true;
reporter.target = hidden;
reporter.memory.set(hidden, report);
assert.equal(listener._teamReport(), report.lastPos);
listener.think();
assert(listener.moveTarget.distanceTo(report.lastPos) < 15 && !listener.target && !listener.memory.size,
  'team report should redirect a patrol without revealing an actor');
assert.equal(bots[2]._teamReport(), null, 'multiple patrols abandoned their routes for a single report');
const destination = listener.moveTarget.clone();
report.lastPos.set(32, 0, 0);
listener.think();
assert(listener.moveTarget.equals(destination), 'unseen movement continuously redirected the route');
listener._startRoute(destination);
listener.reportUntil = 0;
game.mode.teams = false;
assert.equal(listener._teamReport(), null, 'free-for-all shared reports');
game.mode.teams = true;
game.time += 2;
assert.equal(listener._teamReport(), null, 'stale reports were shared');
listener.hear(hidden, new THREE.Vector3(5, 0, 3));
listener.selectTarget();
assert.equal(listener.target, hidden);
listener.setGoal('engage');
listener.thinkTimer = 0.4;
listener.update(dt); // still between decisions, only the remembered location is available
game.time += 9;
listener.perceive(dt);
listener.selectTarget();
assert.equal(listener.target, null, 'stale memory remained active');
console.log('Patrol spacing, team reports, free-for-all isolation and hidden-contact memory passed.');

// A call from the upper office is close in space but far by the stairwell. A refreshed
// report must not turn the volunteer around on the stairs or recruit an extra patrol.
const [runner, lookout, reserve] = roster(0);
const at = (x, y, z) => game.nav.closest(new THREE.Vector3(x, y, z));
runner.spawn(at(-9, 0, 36), 0);
lookout.spawn(at(-6, 3.4, 35.5), 0);
reserve.spawn(at(-11.5, 0, 35.5), 0);
const upstairs = new THREE.Vector3(-9, 3.4, 36.65);
const call = lookout._newRec(upstairs);
lookout.target = hidden;
lookout.memory.set(hidden, call);
call.spotted = true;
assert(runner._patrolPoint().distanceTo(runner.position) >= 8, 'ordinary patrol stayed in the current room');
assert.equal(runner._patrolPoint(new THREE.Vector3(55, 8, 52)), null, 'out-of-area report sent a patrol elsewhere');
game.mode.control = match.beginControl();
assert.equal(runner._teamReport(), null, 'report interrupted the objective');
game.mode.control = null;
runner.think();
const route = runner.moveTarget;
assert(route && route.distanceTo(upstairs) < 0.5, 'selected the room beneath the report');
let arrived = false;
for (let i = 0; i < 25 / dt; i++) {
  game.time += dt;
  call.lastTime = game.time;
  runner.update(dt);
  game.nav.update(dt);
  if (runner.position.distanceTo(route) < 1) { arrived = true; break; }
  assert.equal(runner.moveTarget, route, 'replaced a live route before reaching the upper office');
  assert.equal(reserve._teamReport(), null, 'a second volunteer abandoned patrol on refresh');
}
assert(arrived && game.time > runner.reportUntil, 'did not complete a response beyond its cooldown');
assert(!runner.target && !runner.memory.size, 'the report exposed a hidden actor');
runner.update(dt);
assert(!runner.responding, 'volunteer still assigned after arrival');
console.log('Single volunteer reached the upper office from the room below.');

// Only the public status is supplied here. No opposing actor exists to query.
const zone = game.mode.control = match.beginControl();
const defenders = roster(1);
defenders[0].spawn(at(3, 0, 3), 0);
defenders[1].spawn(at(4, 0, 6), 0);
const container = new THREE.Vector3(-2, 0.16, 3);
const checking = (b) => b.moveTarget?.distanceToSquared(container) < 0.25;
zone.status = 'contested';
for (let i = 0; i < 6 / dt; i++) {
  step(false);
  const count = defenders.filter(checking).length;
  assert(count <= 1 && (i * dt >= 4.9 || !count), 'team crowded the container or searched too early');
}
assert.equal(defenders.filter(checking).length, 1, 'no volunteer after a sustained contest');
assert(defenders.every((b) => !b.target && !b.memory.size), 'contest invented a contact');
zone.status = 'enemy';
step();
assert(!defenders.some(checking), 'continued a search after the contest ended');

// A silent player against the back wall used to freeze the score for over 75s
// in this 1v1. Exercise actual sight checks, movement and control membership.
roster();
seed = 2991;
game.mode.control = match.beginControl();
const occupant = game.player = new Player(game);
occupant.spawn(new THREE.Vector3(-4.17, 0.18, 1.62), 0);
game.physics.step(dt);
const seeker = deploy(1, { pos: game.level.spawns[1][3].pos, yaw: 0 });
game.bots = [seeker];
game.actors = [occupant, seeker];
let entered, checked = false;
for (let i = 0; i < 40 / dt; i++) {
  step();
  if (game.mode.control.status === 'contested') entered ??= game.time;
  checked ||= checking(seeker);
  if (seeker.memory.get(occupant)?.spotted) break;
}
assert(checked && seeker.memory.get(occupant)?.spotted && game.time - entered < 15, 'silent occupant deadlocked the point');
console.log(`One volunteer checked the container. Solo bot spotted the occupant after ${(game.time - entered).toFixed(1)}s of contest.`);

// Use live Crowd speed limits with fixed occupancy and no new perception ticks.
for (const team of [0, 1]) {
  const c = game.mode.control = match.beginControl();
  const [b] = roster(team);
  const ally = { team, alive: false, position: c.center };
  const rival = { team: 1 - team, alive: true, position: c.center };
  game.actors = [b, ally, rival];
  b.setGoal('control');
  b.moveTarget = c.center.clone();
  b.thinkTimer = b.perceiveTimer = 1;
  const run = 3.3 * b.weapon.stats.mobility;
  const sprint = MOVE.sprint * Math.min(1, b.weapon.stats.mobility);
  const expectSpeed = (speed, reason) => {
    match.updateControl(0);
    b.update(dt);
    assert(Math.abs(b.agent.maxSpeed - speed) < 1e-5, reason);
  };
  b.stats.deaths = 1;
  expectSpeed(run, 'sped up before both teams entered');
  ally.alive = true;
  expectSpeed(run, 'sped up during a contest');
  ally.alive = false;
  b.stats.deaths = 0;
  expectSpeed(run, 'sped up on the initial trip');
  b.stats.deaths = 1;
  expectSpeed(sprint, 'did not speed up on a long return');
  b.suppression = 0.5;
  expectSpeed(run, 'continued sprinting under pressure');
  b.suppression = 0;
  b.attention.until = game.time + 1;
  expectSpeed(run, 'sprinted while reacting to a cue');
  b.attention.until = -1;
  rival.alive = false;
  expectSpeed(run, 'sprinted to an open point');
  ally.alive = true;
  expectSpeed(run, 'sprinted to a friendly point');
  ally.alive = false;
  rival.alive = true;
  expectSpeed(sprint, 'did not resume the long return');
  b.position.copy(c.center).x += c.radius + 10;
  expectSpeed(run, 'continued sprinting on the final approach');
}

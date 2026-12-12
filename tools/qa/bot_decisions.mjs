// node tools/qa/bot_decisions.mjs
// Simulate both rosters on the real Depot navmesh without a browser or rendering.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { Match } from '../../src/game/Match.js';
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

function roster(...teams) {
  for (const b of game.bots ?? []) game.nav.removeAgent(b.agent);
  game.bots = game.actors = teams.flatMap((team) => game.level.spawns[team].slice(1, 7).map(({ pos, yaw }) => {
    const b = new Bot(game, team);
    const start = game.nav.closest(pos);
    b.agent = game.nav.addAgent(start);
    b.spawn(start, yaw);
    return b;
  }));
  return game.bots;
}

function step() {
  game.time += dt;
  game.nav.update(dt);
  for (const b of game.bots) b.update(dt);
  if (game.mode.control) match.updateControl(dt);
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

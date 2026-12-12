// node tools/qa/witness_motion.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { notifyAllyLoss } from '../../src/game/bots/Witness.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p } = await inputFixture([]);
g.time = 10;
const events = [];
function place(name, x, z, yaw = 0, team = 0) {
  const b = new Bot(g, team);
  b.spawn(new Vector3(x, 0, z), yaw);
  b.spawnProtect = 0;
  b.noticeLoss = (...args) => {
    events.push([name, ...args]);
    Bot.prototype.noticeLoss.apply(b, args);
  };
  g.bots.push(b);
  return b;
}

// Low wall on the left, full wall on the right. Exercise the actual Rapier queries.
g.physics.addStaticBox(new Vector3(-3, 0.7, 0), new Vector3(0.1, 0.7, 1));
g.physics.addStaticBox(new Vector3(1.5, 1.5, 0), new Vector3(0.1, 1.5, 1));
g.physics.step(1 / 60);
const victim = place('victim', 0, 0);
const other = place('other team', 0, -2, Math.PI, 1);
const observer = place('facing', 0, 14);
place('low wall', -6, 0, -Math.PI / 2);
const listener = place('back turned', 0, 6, Math.PI);
place('near wall', 2.5, 0, Math.PI / 2);
place('far wall', 6, 0, Math.PI / 2);
place('outside hearing', 0, 12, Math.PI);
place('outside view', 0, 27);
place('dead', 0, 4).alive = false;
g.actors = g.bots;
g.match.onKill = () => events.push(['score']);

// Deliberately make ordinary memory disagree with the last perception tick.
victim.perceive(0.12);
victim.selectTarget();
assert.equal(victim.target, other);
const seen = other.position.clone();
other.position.set(10, 0, -20);
const rec = victim.memory.get(other);
rec.lastPos.set(4, 0, -7);
g.time += 0.1;
victim.takeDamage(200, other);
assert.deepEqual(events.map(e => e[0]), ['facing', 'low wall', 'back turned', 'near wall', 'score']);
for (const [name, position, report, witnessed] of events.slice(0, -1)) {
  assert(position.equals(victim.position) && position !== victim.position);
  assert.equal(witnessed, name === 'facing' || name === 'low wall');
  if (witnessed) assert(report?.equals(seen) && report !== rec.lastVisualPos);
  else assert.equal(report, null);
}
for (const [b, expected] of [[observer, seen], [listener, victim.position]]) {
  assert(b.attention.point.clone().setY(0).equals(expected));
  assert(b.attention.at > g.time && b.attention.until > b.attention.at);
  assert(!b.attention.source && !b.memory.size && !b.target);
}

// Unconfirmed, heard, expired and player losses can only report the location of the loss.
g.bots = [observer];
const noReport = (actor = victim) => {
  events.length = 0;
  notifyAllyLoss(g, actor);
  assert.deepEqual(events, [['facing', actor.position, null, true]]);
};
for (const change of [{ visible: false }, { heard: true }, { spotted: false }, { lastVisualTime: 9 }]) {
  victim.memory.set(other, { ...rec, ...change });
  noReport();
}
p.team = victim.team;
p.position.copy(victim.position);
noReport(p);
events.length = 0;
g.mode.teams = false;
notifyAllyLoss(g, victim);
assert.equal(events.length, 0);
console.log('Ally loss cues passed sight, sound, occlusion, snapshot and team checks.');

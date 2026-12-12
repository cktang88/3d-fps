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
const nearest = place('low wall', -6, 0, -Math.PI / 2);
// Deterministic rolls for two witnesses to the same event.
observer._rollReaction = () => 0.5;
nearest._rollReaction = () => 0.3;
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
assert.deepEqual(events.at(-1), ['score']);
assert.deepEqual(events.slice(0, -1).map(e => e[0]).sort(), ['back turned', 'facing', 'low wall', 'near wall']);
for (const [name, position, report, witnessed] of events.slice(0, -1)) {
  assert(position.equals(victim.position) && position !== victim.position);
  assert.equal(witnessed, name === 'facing' || name === 'low wall');
  if (name === 'low wall') assert(report?.equals(seen) && report !== rec.lastVisualPos);
  else assert.equal(report, null);
}
assert(nearest.attention.at < observer.attention.at);
for (const [b, expected] of [[nearest, seen], [observer, victim.position], [listener, victim.position]]) {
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
g.mode.teams = true;

// A second loss cannot instantly redirect a glance or skip its own reaction delay.
const first = observer.attention.point.clone(), second = new Vector3(4, 0, 8);
observer.noticeLoss(second, null, true);
assert(observer.attention.point.equals(first));
g.time += 0.7;
observer.noticeLoss(second, null, true);
assert(observer.attention.at > g.time && observer.attention.point.clone().setY(0).equals(second));

// Walk through the event while still alert. Looking back at its changing relative
// position used to produce nearly a full rotation over the course of the glance.
g.actors = g.bots;
g.audio.footstep = () => {};
for (const hz of [30, 60, 120, 240]) {
  observer.spawn(new Vector3(10, 0, 0), 0);
  observer.velocity.set(0, 0, -3);
  observer._startRoute(new Vector3(10, 0, -20));
  p.position.set(10.8, 0, -1.6);
  notifyAllyLoss(g, p);
  p.position.set(-4, 0, 8);
  nearest.noticeLoss(p.position, null, true);
  let peak = 0;
  for (let frame = 1; frame <= 2 * hz; frame++) {
    g.time += 1 / hz;
    observer.position.z = -3 * frame / hz;
    observer.update(1 / hz);
    peak = Math.max(peak, Math.abs(observer.yaw));
    assert(Math.abs(observer.pitch) < 0.25);
  }
  assert(Math.abs(peak - Math.atan2(0.8, 1.6)) < 0.01 && Math.abs(observer.yaw) < 0.02);
}
console.log('Ally loss cues passed sight, sound, snapshot, team, timing and movement checks.');

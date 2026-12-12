// node tools/qa/blast_awareness_motion.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { Match, MODES } from '../../src/game/Match.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p } = await inputFixture([]);
const noop = () => {};
Object.assign(g.audio, { ui: noop, explosion: noop, concussion: noop });
Object.assign(g.effects, { explosion: noop, decals: { blood: { add: noop } } });
Object.assign(g.hud, { hitmarker: noop, score: noop, medal: noop, killConfirm: noop, streak: noop });
let feed, report;
g.hud.killfeed = (killer, victim) => { feed = [killer, victim]; };
g.physics.addStaticBox(new Vector3(-5, 1.5, 0), new Vector3(0.2, 1.5, 12));
g.physics.step(1 / 60);

const listener = new Bot(g, 1), witness = new Bot(g, 1);
witness.noticeLoss = (pos, snapshot, seen) => {
  report = snapshot;
  Bot.prototype.noticeLoss.call(witness, pos, snapshot, seen);
};

function reset(x = -18) {
  g.time = 10;
  g.mode = { ...MODES.tdm, score: [0, 0] };
  g.match = new Match(g);
  g.matchStats = { hits: 0, headshots: 0, damage: 0, bestStreak: 0, medals: {} };
  feed = report = undefined;
  p.spawn(new Vector3(x, 0, 0), 0);
  p.team = 0;
  p.stats = { assists: 0, score: 0, kills: 0, deaths: 0 };
  listener.spawn(new Vector3(), 0);
  listener.spawnProtect = 0;
  listener._startRoute(new Vector3(0, 0, -20));
  witness.spawn(new Vector3(0, 0, 12), 0);
  g.bots = [listener, witness];
  g.actors = [p, ...g.bots];
  for (const bot of g.bots) assert(!g.physics.lineOfSight(bot.eye, p.head));
}

// Full Game.explode dispatch. Moving or losing the owner behind a wall
// cannot change where the listener turns or give its teammates a report.
for (const [x, alive] of [[-18, true], [-32, true], [-18, false]]) {
  reset(x);
  p.alive = alive;
  const event = new Vector3(6, 1.1, 0);
  g.explode(event, p);
  event.x = -6;
  assert(listener.health > 0 && listener.health < listener.maxHealth);
  assert.equal(listener.damageLog.get(p), listener.maxHealth - listener.health);
  assert.equal(listener.attention.point.x, 6);
  assert.equal(listener.attention.source, null);
  assert.equal(listener.lastAttacker, null);
  for (let i = 0; i < 60; i++) {
    g.time += 1 / 60;
    listener.update(1 / 60);
    assert(!listener.memory.size && !listener.target && !witness._teamReport());
  }
  assert(Math.abs(listener.yaw + Math.PI / 2) < 0.001);
}

reset();
g.explode(new Vector3(8, 1.1, 0), p); // Rounded damage at the outer edge is zero.
assert.equal(listener.health, listener.maxHealth);
assert(!listener.damageLog.size && !listener.memory.size && !listener.lastAttacker);
assert.equal(listener.suppression, 0);
assert(listener.attention.until > g.time && !listener.attention.source, 'expected ambient cue only');

reset();
p.team = listener.team;
g.explode(new Vector3(3, 1.1, 0), p);
assert.equal(listener.health, listener.maxHealth);
assert(!listener.damageLog.size && !listener.attention.source && !listener.memory.size);

reset();
g.explode(new Vector3(3, 1.1, 0), p);
assert.equal(report, null, 'an unseen owner appeared in the loss report');
assert(!witness.target && !witness.memory.size && !witness.attention.source);
assert(feed[0] === p && feed[1] === listener);
assert.equal(p.stats.kills, 1);
assert.deepEqual(g.mode.score, [1, 0]);

// A dying teammate can still share a real sighting from moments earlier.
reset();
const seen = new Vector3(0, 0, -6);
p.position.copy(seen);
listener.perceive(1);
listener.selectTarget();
p.position.set(-18, 0, 0);
g.time += 0.1;
g.explode(new Vector3(3, 1.1, 0), p);
assert(report?.equals(seen), 'the owner replaced the previous visual snapshot');
assert(!witness.memory.size && !witness.target);

reset();
g.explode(new Vector3(6, 1.1, 0), p);
const second = new Bot(g, 0);
second.spawn(new Vector3(-24, 0, 0), 0);
g.actors.push(second);
g.bots.push(second);
g.explode(new Vector3(6, 1.1, 0), second);
assert.equal(report, null);
assert.equal(second.stats.kills, 1);
assert.equal(p.stats.assists, 1);
assert.equal(p.stats.score, 25);
console.log('Anonymous blast direction, zero damage, witness privacy, kills and assists passed.');

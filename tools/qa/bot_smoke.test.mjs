import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { notifyAllyLoss } from '../../src/game/bots/Witness.js';
import { assist } from '../../src/game/bots/Squad.js';

const point = (x, z) => new Vector3(x, 0, z);
function fixture() {
  const g = {
    time: 20, mode: { teams: true }, bots: [], actors: [], physics: { lineOfSight: () => true },
    level: { patrolPoints: [point(0, -20)] }, player: { position: point(80, 80), team: 0 },
    nav: { closest: p => p.clone(), query: { computePath: (a, b) => ({ success: true, path: [a, b] }) } },
    smoke: { blocks: () => false },
  };
  const add = (team, x, z) => {
    const b = new Bot(g, team);
    b.spawn(point(x, z), 0);
    b.spawnProtect = 0;
    b.weapon.state = 'idle';
    g.actors.push(b);
    g.bots.push(b);
    return b;
  };
  const bot = add(0, 0, 0), other = add(1, 0, -12), friend = add(0, 0, 5);
  return { g, bot, other, friend };
}

test('a cloud blocks acquisition, interrupts active tracking between perception ticks and allows reacquisition', () => {
  const { g, bot, other } = fixture();
  g.smoke.blocks = () => true;
  bot.perceive(1);
  assert(!bot.memory.has(other));
  g.smoke.blocks = () => false;
  bot.perceive(1);
  bot.think();
  const rec = bot.memory.get(other);
  assert(rec.visible && rec.spotted);
  const sample = rec.lastVisualPos.clone();
  other.position.x = 2;
  g.smoke.blocks = () => true;
  bot.thinkTimer = bot.perceiveTimer = 0.1;
  bot.trackTime = 1;
  g.time += 1 / 60;
  bot.update(1 / 60);
  assert(!rec.visible && !bot.trackTime);
  assert.deepEqual(rec.lastVisualPos, sample);
  bot.hear(other, other.position);
  assert(rec.heard && !rec.visible);
  assert.deepEqual(rec.lastVisualPos, sample);
  assert.notDeepEqual(rec.lastPos, other.position);
  g.smoke.blocks = () => false;
  bot.perceive(1);
  assert(rec.visible && !rec.heard);
  assert.deepEqual(rec.lastVisualPos, other.position);
});

test('new smoke invalidates a cached team report and a witness relay without muting a nearby cry', () => {
  const { g, bot, other, friend } = fixture();
  bot.perceive(1);
  bot.selectTarget();
  assert.equal(bot.target, other);
  assert.deepEqual(friend._teamReport(), other.position);
  g.smoke.blocks = (_, to) => to.z < -6;
  assert.equal(friend._teamReport(), null);
  assert.equal(assist(friend, null), null);
  let event;
  friend.noticeLoss = (...args) => { event = args; };
  notifyAllyLoss(g, bot);
  assert.deepEqual(event, [bot.position, null, true]);
  g.smoke.blocks = () => true;
  notifyAllyLoss(g, bot);
  assert.deepEqual(event, [bot.position, null, false]);
});

test('bots spend one smoke per life, avoid duplicate throws and keep the current route', () => {
  const { g, bot, friend } = fixture();
  const sent = [];
  g.throwSmoke = (owner, from, to) => {
    sent.push(owner);
    owner.smokes--;
    assert.equal(from.y, owner.eye.y);
    assert(to.distanceTo(owner.position) > 0);
    return true;
  };
  const destination = bot.moveTarget = point(0, -20);
  bot.think();
  assert.equal(sent.length, 0);
  for (const b of [bot, friend]) {
    b.health = 40;
    b.lastHitTime = g.time;
  }
  g.smoke.blocks = () => true;
  bot.think();
  assert.equal(bot.smokes, 1);
  g.smoke.blocks = () => false;
  bot.think();
  friend.think();
  assert.deepEqual(sent, [bot]);
  assert.equal(bot.moveTarget, destination);
  assert.equal(bot.grenades, 1);
  assert.equal(bot.smokes, 0);
  g.time += 11;
  bot.lastHitTime = friend.lastHitTime = g.time;
  bot.think();
  friend.think();
  assert.deepEqual(sent, [bot, friend]);
  bot.spawn(point(5, 10), 0);
  assert.equal(bot.smokes, 1);
});

test('a live bot smoke effect hides both sides, leaves sounds audible and clears', async t => {
  const { inputFixture } = await import('./input_fixture.mjs');
  const { g } = await inputFixture([]);
  t.after(() => g.physics.world.free());
  g.mode.teams = true;
  g.time = 20;
  g.audio = { click() {}, impact() {} };
  const bot = new Bot(g, 0), other = new Bot(g, 1);
  g.actors = g.bots = [bot, other];
  bot.spawn(point(0, 0), 0);
  other.spawn(point(0, -12), Math.PI);
  bot.spawnProtect = 0;
  bot.health = 55;
  bot.lastHitTime = g.time;
  bot.weapon.state = 'idle';
  bot.perceive(1);
  other.perceive(1);
  bot.think();
  assert.equal(bot.smokes, 0);
  assert.equal(g.grenadeObjs.length, 1);
  assert(g.grenadeObjs[0].smoke);
  for (let i = 0; i < 210; i++) {
    g.time += 1 / 60;
    g._updateGrenades(1 / 60);
  }
  assert.equal(g.smoke.clouds.length, 1);
  bot.perceive(0.12);
  other.perceive(0.12);
  assert(!bot.memory.get(other).visible && !other.memory.get(bot).visible);
  bot.hear(other, other.position);
  assert(bot.memory.get(other).heard);
  g.smoke.update(30);
  bot.perceive(1);
  assert(bot.memory.get(other).visible);
});

// node --test tools/qa/spawn_protection.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { SPAWN_PROTECT } from '../../src/game/SpawnProtect.js';
import { inputFixture } from './input_fixture.mjs';

const noop = () => {};
const point = (x, z) => new Vector3(x, 0, z);

function botFixture() {
  const shots = [];
  const g = {
    time: 20, mode: { teams: true }, bots: [], actors: [], physics: { lineOfSight: () => true },
    level: { patrolPoints: [point(0, -20)] }, player: { position: point(80, 80), team: 0 },
    nav: { closest: p => p.clone(), query: { computePath: (a, b) => ({ success: true, path: [a, b] }) } },
    smoke: { blocks: () => false },
    ballistics: { fire: owner => shots.push(owner) },
    effects: { muzzleFlash: noop }, audio: { gunshot: noop, shot: noop }, alertBots: noop,
  };
  const add = (team, x, z, yaw) => {
    const b = new Bot(g, team);
    b.spawn(point(x, z), yaw);
    b.weapon.state = 'idle';
    g.actors.push(b);
    g.bots.push(b);
    return b;
  };
  const run = (seconds, ...bots) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      g.time += 1 / 60;
      for (const b of bots) b.update(1 / 60);
    }
  };
  return { g, shots, add, run };
}

test('a fresh bot takes no damage for the protection window but returns fire at once', () => {
  const { g, shots, add, run } = botFixture();
  const fresh = add(0, 0, 0, 0);
  const camper = add(1, 0, -12, Math.PI);
  camper.spawnProtect = 0;
  assert.equal(fresh.spawnProtect, SPAWN_PROTECT);
  assert.equal(fresh.takeDamage(500, camper, { weapon: 'ak' }), 0);
  assert(fresh.alive && fresh.health === fresh.maxHealth);
  // Spot the camper and keep firing. Shooting never ends protection early.
  fresh.perceive(1);
  fresh.perceive(1);
  fresh.think();
  assert.equal(fresh.target, camper);
  run(1.5, fresh);
  assert(shots.includes(fresh), 'the protected bot shot back');
  assert(fresh.spawnProtect > 0);
  assert.equal(fresh.takeDamage(40, camper, { weapon: 'ak' }), 0);
  run(SPAWN_PROTECT, fresh);
  assert(!(fresh.spawnProtect > 0));
  assert.equal(fresh.takeDamage(40, camper, { weapon: 'ak' }), 40);
});

test('bots hold fire on a protected spawn and turn to anyone they can hurt', () => {
  const { g, shots, add, run } = botFixture();
  const camper = add(0, 0, 0, 0);
  camper.spawnProtect = 0;
  const fresh = add(1, 0, -12, Math.PI);
  camper.perceive(1);
  camper.perceive(1);
  camper.think();
  assert.equal(camper.target, fresh);
  run(1, camper);
  assert(!shots.includes(camper), 'no shots wasted on a protected target');
  assert(camper.memory.get(fresh).visible, 'still tracking it');
  // Once a second, unprotected enemy is in view, the camper turns to it.
  const exposed = add(1, 3, -12, Math.PI);
  exposed.spawnProtect = 0;
  camper.perceive(1);
  camper.perceive(1);
  camper.selectTarget();
  assert.equal(camper.target, exposed);
  // When protection runs out, the original target can be engaged.
  exposed.alive = false;
  fresh.spawnProtect = 0;
  camper.selectTarget();
  assert.equal(camper.target, fresh);
  run(1.5, camper);
  assert(shots.includes(camper));
});

test('the player can fire through protection, which still blocks damage and ends on time', async t => {
  const { g, p, equip, mouse } = await inputFixture(['m4']);
  t.after(() => g.physics.world.free());
  let fired = 0;
  g.ballistics.fire = () => fired++;
  g.viewmodel.worldPoint = () => null;
  Object.assign(g.audio, { ui: noop, play: noop });
  g.hud.prompt = noop;
  g.onPlayerDamaged = noop;
  g.onActorKilled = noop;
  equip();
  assert.equal(p.spawnProtect, SPAWN_PROTECT);
  // A trigger held through death waits a moment before the first shot.
  mouse(0, true);
  g.update(1 / 60);
  assert.equal(fired, 0);
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  mouse(0, false);
  assert(fired > 0, 'fired while protected');
  assert(p.spawnProtect > 0, 'firing did not end protection');
  const before = p.health;
  const camper = { team: 1, alive: true };
  assert.equal(p.takeDamage(500, camper, { weapon: 'ak' }), 0);
  assert.equal(p.health, before);
  assert.equal(p.takeDamage(10, null, { type: 'fall' }), 10, 'falls still hurt');
  assert.equal(p.takeDamage(10, p, { type: 'grenade' }), 10, 'your own grenade still hurts');
  for (let i = 0; i < 60 * SPAWN_PROTECT; i++) g.update(1 / 60);
  assert(!(p.spawnProtect > 0));
  assert.equal(p.takeDamage(20, camper, { weapon: 'ak' }), 20);
});

test('hitting a protected enemy shows a shield marker without a hit, score or blood', async t => {
  const { g, p } = await inputFixture([]);
  t.after(() => g.physics.world.free());
  const marks = [], sounds = [];
  g.hud.hitmarker = kind => marks.push(kind);
  g.audio.ui = kind => sounds.push(kind);
  g.effects.decals = { blood: { add: () => assert.fail('blood on a protected target') } };
  g.matchStats = g.constructor.freshStats();
  g.mode.teams = true;
  p.team = 0;
  const bot = new Bot(g, 1);
  bot.spawn(point(0, -8), 0);
  g.onActorHit(bot, 40, p, { weapon: 'm4', point: bot.center, dir: new Vector3(0, 0, -1) });
  g.onActorHit(bot, 40, p, { weapon: 'm4', point: bot.center, dir: new Vector3(0, 0, -1) });
  assert.deepEqual(marks, ['shield', 'shield']);
  assert.deepEqual(sounds, ['shield'], 'one sound per frame');
  assert.equal(bot.health, bot.maxHealth);
  assert.equal(g.matchStats.hits, 0);
  bot.spawnProtect = 0;
  g.effects.decals.blood.add = noop;
  g.frame++;
  g.onActorHit(bot, 40, p, { weapon: 'm4', point: bot.center });
  assert.deepEqual(marks.at(-1), 'hit');
  assert.equal(bot.health, bot.maxHealth - 40);
});

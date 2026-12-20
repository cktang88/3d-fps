// Teammates stop rounds like any body. Friendly fire only decides the damage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Ballistics, applySpread } from '../../src/game/Ballistics.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

// A standing body on the ground: legs, torso and head capsules around its position.
function body(name, team, x, z) {
  const position = new Vector3(x, 0, z);
  const at = (y) => new Vector3(position.x, y, position.z);
  return {
    name, team, position, alive: true, spawnProtect: 0,
    get center() { return at(1.1); },
    get head() { return at(1.65); },
    getHitboxes: () => [
      { part: 'head', a: at(1.6), b: at(1.7), r: 0.12, mult: 1 },
      { part: 'torso', a: at(0.9), b: at(1.45), r: 0.25, mult: 1 },
      { part: 'legs', a: at(0.1), b: at(0.9), r: 0.16, mult: 1 },
    ],
  };
}

function setup({ friendlyFire = false, teams = true } = {}) {
  const shooter = body('shooter', 0, 0, 0);
  const ally = body('ally', 0, 0, -10);
  const enemy = body('enemy', 1, 0, -20);
  const log = { hits: [], impacts: [], sounds: 0 };
  const game = {
    mode: { teams, friendlyFire }, player: shooter, actors: [shooter, ally, enemy], bots: [],
    physics: { raycast: () => null },
    effects: { impact: (point, _n, kind) => log.impacts.push({ point: point.clone(), kind }), tracer() {} },
    audio: { has: () => true, play: () => log.sounds++, whiz() {} },
    onActorHit: (actor, dmg, attacker) => log.hits.push({ actor, dmg, attacker }),
  };
  return { sim: new Ballistics(game), game, shooter, ally, enemy, log };
}

const chest = (from, to) => to.clone().setY(1.2).sub(from).normalize();
const run = (sim, b) => { for (let i = 0; i < 120 && !b.dead; i++) sim.update(1 / 60); };

for (const id of ['m4', 'awm']) test(`${id}: an ally stops the round without damage and shields the enemy behind`, () => {
  const { sim, shooter, ally, enemy, log } = setup();
  const stats = new Weapon(id, WEAPONS[id].defaults).stats;
  // The eye sits inside the shooter's own capsule. It must never hit itself.
  const eye = new Vector3(0, 1.2, 0);
  const b = sim.fire(shooter, eye, chest(eye, enemy.position), stats);
  run(sim, b);
  assert(b.dead, 'bullet passed through the ally');
  assert.equal(log.hits.length, 0, 'ally or enemy took a hit');
  assert.equal(log.impacts.length, 1);
  assert.equal(log.impacts[0].kind, 'flesh');
  assert(Math.abs(log.impacts[0].point.z - ally.position.z) < 0.3, 'impact was not on the ally');
  assert.equal(log.sounds, 1, 'no body impact sound');
  assert(b.pen === stats.penetration, 'penetration was spent on a body');
});

test('friendly fire on: the ally takes the hit instead of the enemy', () => {
  const { sim, shooter, ally, enemy, log } = setup({ friendlyFire: true });
  const eye = new Vector3(0, 1.2, 0);
  run(sim, sim.fire(shooter, eye, chest(eye, enemy.position), new Weapon('m4', WEAPONS.m4.defaults).stats));
  assert.equal(log.hits.length, 1);
  assert.equal(log.hits[0].actor, ally);
  assert(log.hits[0].dmg > 0);
});

test('free-for-all: everyone else is a target', () => {
  const { sim, shooter, ally, enemy, log } = setup({ teams: false });
  const eye = new Vector3(0, 1.2, 0);
  run(sim, sim.fire(shooter, eye, chest(eye, enemy.position), new Weapon('m4', WEAPONS.m4.defaults).stats));
  assert.deepEqual(log.hits.map((h) => h.actor), [ally]);
});

test('the shooter is never hit and a clear line still reaches the enemy', () => {
  const { sim, shooter, ally, enemy, log } = setup();
  ally.position.x = 3;
  const eye = new Vector3(0, 1.2, 0);
  run(sim, sim.fire(shooter, eye, chest(eye, enemy.position), new Weapon('m4', WEAPONS.m4.defaults).stats));
  assert.deepEqual(log.hits.map((h) => h.actor), [enemy]);
});

test('bot rounds stop on bot teammates too', () => {
  const { sim, game, shooter, log } = setup();
  // Team 1 shoots back at the player through its own teammate.
  const bot = body('bot', 1, 0, -30), mate = body('mate', 1, 0, -20);
  game.actors = [shooter, mate, bot];
  const eye = new Vector3(0, 1.2, -30);
  run(sim, sim.fire(bot, eye, chest(eye, shooter.position), new Weapon('ak', WEAPONS.ak.defaults).stats));
  assert.equal(log.hits.length, 0);
  assert.equal(log.impacts.length, 1);
  assert(Math.abs(log.impacts[0].point.z + 20) < 0.3);
});

test('a spawn-protected ally still blocks, with the shield effect', () => {
  const { sim, shooter, ally, enemy, log } = setup();
  ally.spawnProtect = 2;
  const eye = new Vector3(0, 1.2, 0);
  run(sim, sim.fire(shooter, eye, chest(eye, enemy.position), new Weapon('m4', WEAPONS.m4.defaults).stats));
  assert.equal(log.hits.length, 0);
  assert.deepEqual(log.impacts.map((i) => i.kind), ['shield']);
});

test('shotgun pellets stop one by one', () => {
  const { sim, shooter, enemy, game, log } = setup();
  const wide = body('wide', 1, 1.6, -20);
  game.actors.push(wide);
  const stats = new Weapon('m870', WEAPONS.m870.defaults).stats;
  const eye = new Vector3(0, 1.2, 0);
  // One pellet into the ally's back, one past their shoulder into a second enemy.
  for (const target of [enemy.position, wide.position]) {
    run(sim, sim.fire(shooter, eye, chest(eye, target), stats, { pellet: true }));
  }
  assert.deepEqual(log.hits.map((h) => h.actor), [wide]);
  assert.equal(log.impacts.filter((i) => i.kind === 'flesh').length, 2);
  // A full spread at the ally's back: nothing reaches the enemy directly behind.
  log.hits.length = 0;
  for (let i = 0; i < 40; i++) {
    run(sim, sim.fire(shooter, eye, applySpread(chest(eye, enemy.position), 0.6), stats, { pellet: true }));
  }
  assert(!log.hits.some((h) => h.actor === enemy), 'a pellet passed through the ally');
});

test('bots hold fire with a teammate in the line, briefly, and never on enemies in the way', () => {
  const ally = body('ally', 0, 0, -10), enemy = body('enemy', 1, 0, -20), other = body('other', 1, 0, -5);
  const game = { time: 0, mode: { teams: true, friendlyFire: false }, actors: [] };
  const bot = { game, team: 0, target: enemy, alive: true };
  game.actors = [bot, ally, enemy, other];
  const eye = new Vector3(0, 1.55, 0), aim = new Vector3(0, 1.2, -20);
  const blocked = (dt = 1 / 60) => { const v = Bot.prototype._allyInLine.call(bot, eye, aim, dt); game.time += dt; return v; };
  assert.equal(blocked(), true, 'shot through a teammate');
  // An enemy in the line (not the target) doesn't hold the shot.
  ally.alive = false; game.time += 0.2;
  assert.equal(blocked(), false);
  // Behind the target doesn't count either.
  ally.alive = true; ally.position.z = -25; game.time += 0.2;
  assert.equal(blocked(), false);
  // A teammate that never moves only delays the shot.
  ally.position.z = -10; game.time += 0.2;
  let held = 0;
  while (blocked() && held < 600) held++;
  assert(held > 30 && held < 120, `held fire for ${held} frames`);
  // Free-for-all has no teammates.
  game.mode.teams = false; bot._allyWait = 0; game.time += 0.2;
  assert.equal(blocked(), false);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const at = (x, z) => new Vector3(x, 0, z);
const hidden = { alive: true, get position() { throw Error('accessed unseen actor'); } };
const dt = 1 / 30;
function team(world = {}) {
  const game = {
    mode: { teams: true }, time: 10, player: { position: at(80, 80), team: 0 },
    audio: { footstep() {} }, physics: { lineOfSight: () => true },
    nav: { closest: p => p.clone(), query: { computePath: (a, b) => ({ success: true, path: [a, b] }) } },
    level: { patrolPoints: [at(2, 0)] }, ...world,
  };
  const actors = game.actors = game.bots = [];
  for (const [x, z] of [[-25, 4], [-28, 5], [-29, 4]]) {
    const b = new Bot(game, 1);
    const p = game.nav.closest(at(x, z));
    b.agent = game.nav.addAgent?.(p);
    b.spawn(p, -Math.PI / 2);
    b.spawnProtect = 0;
    b.weapon.state = 'idle';
    actors.push(b);
  }
  return game;
}
function sighting(b, point = at(-13, 4)) {
  const rec = b._newRec(point);
  b.target = hidden;
  b.memory.set(hidden, rec);
  return Object.assign(rec, { visible: true, spotted: true, lastVisualPos: point.clone(), lastVisualTime: b.game.time });
}
function tick(b) { b.game.time += dt; b.update(dt); b.game.nav.update?.(dt); }

test('one patrol takes a reachable side route on the real Depot crowd using a frozen report', async t => {
  let seed = 0;
  t.mock.method(Math, 'random', () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32);
  const { nav, physics, level } = await loadDepot();
  t.after(() => physics.world.free());
  const g = team({ nav, physics, level });
  const [observer, helper, reserve] = g.bots;
  const rec = sighting(observer);
  assert(physics.lineOfSight(observer.eye, rec.lastVisualPos.clone().setY(1.5)));
  helper.think();
  reserve.think();
  assert.equal(helper.assignment?.role, 'flank');
  assert(!reserve.assignment && !reserve.responding);
  const plan = helper.assignment;
  assert(Math.abs(plan.point.z - observer.position.z) >= 4);
  rec.lastVisualPos.set(29, 0, -29);
  rec.lastPos.copy(rec.lastVisualPos);
  for (let i = 0; i < 270 && !helper.holdUntil; i++) {
    tick(helper);
    assert.equal(helper.assignment, plan);
    assert.equal(helper.memory.size, 0);
    assert.equal(helper.target, null);
  }
  assert(helper.holdUntil && helper.position.distanceTo(plan.point) < 1);
  assert.deepEqual(plan.focus, at(-13, 4));
  t.diagnostic('Depot arrival after ' + (g.time - 10).toFixed(2) + ' s');
  for (let i = 0; i < 60 && helper.assignment; i++) tick(helper);
  assert.equal(helper.assignment, null);
});

test('one guard covers the open rear of a vulnerable ally, then yields to personal perception', () => {
  for (const player of [false, true]) {
    const g = team();
    const [ally, helper, reserve] = g.bots;
    if (player) {
      g.player = ally;
      ally.isPlayer = true;
      g.currentWeapon = ally.weapon;
      g.bots = [helper, reserve];
    }
    ally.weapon.state = 'reload';
    helper.think();
    reserve.think();
    assert.equal(helper.assignment?.role, 'guard');
    assert(!reserve.assignment);
    for (let i = 0; i < 28; i++) tick(helper);
    assert(Math.sin(helper.yaw) > 0.98 && Math.sin(ally.yaw) < -0.98);
    assert.equal(helper.target, null);
    sighting(helper);
    helper.think();
    assert.equal(helper.goal, 'engage');
    assert(!helper.assignment && !helper.moveTarget);
  }
});

test('support regroups with a separated ally and releases the assignment on loss, respawn or contest', () => {
  for (const reason of ['loss', 'loss on decision tick', 'respawn', 'contest']) {
    const g = team(), [ally, helper] = g.bots;
    ally.position.x = -20;
    ally.suppression = 0.6;
    helper.think();
    assert.equal(helper.assignment?.role, 'guard');
    assert(Math.abs(helper.moveTarget.distanceTo(ally.position) - 3) < 0.001);
    if (reason.startsWith('loss')) {
      // Spawn staggers decisions. A decision tick can start the next patrol
      // immediately, while an intervening movement tick only drops the task.
      const rethink = reason === 'loss on decision tick';
      helper.thinkTimer = rethink ? 0 : 2 * dt;
      ally.alive = false;
      tick(helper);
      assert.equal(helper.goal, 'patrol');
      assert.equal(helper.assignment, null);
      if (rethink) {
        assert.deepEqual(helper.moveTarget, g.level.patrolPoints[0]);
        continue;
      }
    }
    if (reason === 'respawn') helper.spawn(at(1, 2), 0);
    if (reason === 'contest') {
      g.mode.control = { status: 'contested' };
      helper.think();
      assert.equal(helper.goal, 'control');
    }
    assert(!helper.assignment && !helper.moveTarget);
  }
});

test('reject partial paths, forced paths through the reported position, stale sightings and FFA', () => {
  for (const reason of ['partial', 'through', 'heard', 'old', 'ffa', 'other team', 'indirect']) {
    const g = team(), [ally, helper] = g.bots;
    const rec = sighting(ally);
    if (reason === 'partial') g.nav.query.computePath = a => ({ success: true, path: [a] });
    if (reason === 'through') g.nav.query.computePath = (a, b) => ({ success: true, path: [a, rec.lastPos, b] });
    if (reason === 'heard') rec.heard = true;
    if (reason === 'old') g.time += 2;
    if (reason === 'ffa') g.mode.teams = false;
    if (reason === 'other team') ally.team = 0;
    if (reason === 'indirect') { rec.visible = false; ally.goal = 'cover'; g.physics.lineOfSight = () => false; }
    helper.think();
    assert(!helper.assignment && !helper.target && !helper.memory.size, reason);
  }
});

test('a witnessed loss changes the side selection temporarily, a sound alone does not', () => {
  const run = (loss, witnessed, delay = 0) => {
    const g = team(), [ally, helper] = g.bots;
    if (loss) helper.noticeLoss(loss, null, witnessed);
    g.time += delay;
    sighting(ally);
    helper.think();
    return helper.assignment.point;
  };
  const normal = run(null);
  assert(normal.distanceTo(run(normal, true)) > 8);
  assert.deepEqual(run(normal, false), normal);
  assert.deepEqual(run(normal, true, 11), normal);
});

test('two listeners take different approaches only after each has reacted to the same area', () => {
  const g = team(), [ally, helper, reserve] = g.bots;
  ally.hear(hidden, at(-14, 5));
  ally.think();
  assert.equal(ally.goal, 'investigate');
  helper.hear(hidden, at(-14, 4));
  const personal = helper.memory.get(hidden);
  helper.think();
  assert(!helper.assignment && !personal.spotted);
  g.time += 0.8;
  helper.think();
  assert.equal(helper.assignment?.role, 'flank');
  assert.deepEqual(helper.assignment.focus, personal.lastPos);
  assert(!personal.spotted && !personal.visible);
  reserve.think();
  assert(!reserve.assignment && !reserve.responding && !reserve.memory.size);
});

test('a following patrol checks the open shoulder without discarding its existing route', () => {
  for (const blocked of [true, false]) {
    const g = team(), [ally, helper] = g.bots;
    ally.velocity.x = helper.velocity.x = 3;
    helper.goalTimer = 4;
    helper.moveTarget = at(8, 0);
    const point = helper.moveTarget;
    helper.agent = {};
    if (blocked) g.level.doors = [{ x: -28, z: 5 }];
    helper.think();
    helper.agent = null;
    if (blocked) { assert(!helper.watch); continue; }
    assert.equal(helper.watch?.ally, ally);
    for (let i = 0; i < 20; i++) tick(helper);
    assert(Math.sin(helper.yaw) > 0.4);
    for (let i = 0; i < 60; i++) tick(helper);
    assert(helper.watch === null && helper.moveTarget === point && Math.sin(helper.yaw) < -0.99);
  }
});

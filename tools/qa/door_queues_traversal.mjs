// node tools/qa/door_queues_traversal.mjs
// Two teammates on either side of a player in a one-person doorway.
// Reproduce the simultaneous release and a walk through the waiting queue.
import assert from 'node:assert/strict';
import { setRandomSeed } from '@recast-navigation/core';
import { Vector3 } from 'three';
import { MOVE, Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot(), { nav, physics, level } = game;
const player = game.player = new Player(game);
Object.assign(game, { mode: { teams: true }, audio: { footstep() {} } });
const doors = level.doors.filter(d => d.y0 === 0 && (
  (d.x === -9.5 && d.z === 44) || (d.x === 10 && d.z === 42)));
assert.equal(doors.length, 2);
const rest = { moveX: 0, moveY: 0 }, walk = { moveX: 0, moveY: 1 };
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) - 2 * MOVE.radius;

function check(d, sign, hz, mode, brief = false, startSeed = 1, cancel = null, shift = 0) {
  const dt = 1 / hz, dx = d.nx * sign, dz = d.nz * sign;
  const at = n => new Vector3(d.x + n * dx, d.y0 + 0.05, d.z + n * dz);
  const yaw = Math.atan2(-dx, -dz), label = [mode, d.x, d.z, sign, hz, brief ? 'brief' : shift ? 'shift ' + shift : 'held'].join(' ');
  let seed = startSeed;
  setRandomSeed(seed);
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  nav.resetCrowd();
  game.time = 0;
  player.spawn(at(0), yaw);
  for (let i = 0; i < hz / 2; i++) { player.update(dt, rest); physics.step(dt); }
  const start = player.position.clone();
  const goals = [2.4, -2.4, 1.2, -1.2].map(n => nav.closest(at(n)));
  const bots = game.bots = [-1.2, 1.2, -2.4, 2.4].map((n, i) => {
    const p = nav.closest(at(n)), bot = new Bot(game, 0);
    bot.agent = nav.addAgent(p);
    bot.spawn(p, i % 2 ? yaw + Math.PI : yaw);
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';
    if (!brief) bot._startRoute(goals[i]);
    return bot;
  });
  game.actors = [player, ...bots];
  const [leader, , rear] = bots, arrived = bots.map(() => false);
  const release = Math.ceil((brief ? 0.5 : 2.5) * hz) + shift;
  const walking = mode === 'walk' || mode === 'back';
  const stride = mode === 'back' ? { moveX: 0, moveY: -1 } : walk;
  for (let frame = 0; frame < release + 7 * hz; frame++) {
    const elapsed = (frame - release) * dt;
    game.time = frame * dt;
    if (elapsed >= 0 && !walking) player.alive = false;
    else player.update(dt, elapsed >= 0 && player.position.distanceTo(start) < 3 ? stride : rest);
    if (frame === release) {
      assert.equal(rear._doorLeader, leader, label + ' did not queue behind its own leader');
      if (mode === 'removed') {
        // Detour can reuse an index before the old bot leaves the roster.
        nav.removeAgent(leader.agent);
        const replacement = nav.addAgent(leader.position);
        assert.equal(replacement.agentIndex, leader.agent.agentIndex);
      }
      if (mode === 'turn') leader._startRoute(nav.closest(at(-3)));
      if (mode === 'retreat') rear._startRoute(nav.closest(at(-3)));
      if (mode === 'respawn') {
        rear.spawn(rear.position.clone(), yaw);
        assert.equal(rear._doorLeader, null);
        assert.equal(rear._yieldDoor, null);
        return;
      }
    }
    if (cancel && rear._rearUntil > rear.time) {
      const peer = bots[3];
      if (cancel === 'peer') {
        nav.removeAgent(peer.agent);
        const replacement = nav.addAgent(peer.position);
        assert.equal(replacement.agentIndex, peer.agent.agentIndex);
      } else if (cancel === 'turn') peer._startRoute(nav.closest(at(3)));
      else rear._startRoute(nav.closest(at(-3)));
      rear.update(dt);
      assert.equal(rear._moveMode, 'path', cancel + ' kept stale rear yield');
      assert.equal(rear._rearDoor, null);
      return;
    }
    for (const [i, b] of bots.entries()) {
      if (elapsed >= 0 && b === leader && (mode === 'removed' || mode === 'stopped')) {
        if (mode === 'stopped') b.agent.requestMoveVelocity({ x: 0, y: 0, z: 0 });
        continue;
      }
      if (!frame && brief) b._startRoute(goals[i]);
      b.update(dt);
      if (player.alive) assert(gap(b.position, player.position) >= -0.005, label + ' player overlap');
      if (elapsed < 0) {
        const depth = (b.position.x - d.x) * dx + (b.position.z - d.z) * dz;
        assert(depth * (i % 2 ? 1 : -1) > 0.65, label + ' entered occupied doorway');
      }
      if (mode === 'gone' || walking) {
        assert.equal(b.moveTarget, goals[i], label + ' changed destination');
        if (b.position.distanceTo(goals[i]) < 0.45) arrived[i] = true;
      }
      for (let j = 0; j < i; j++) {
        assert(gap(b.position, bots[j].position) >= -0.005, label + ' teammate overlap');
      }
    }
    if (elapsed >= 0 && !walking && mode !== 'gone') {
      if (mode !== 'stopped' || rear._moveMode === 'path') {
        assert.equal(rear._moveMode, 'path', label + ' kept waiting for stale leader');
        assert.equal(rear._doorLeader, null);
        return;
      }
      assert(elapsed < 2.1, label + ' waited forever for a stationary leader');
    }
    if (arrived.every(Boolean)) {
      assert(!cancel, 'rear yield never activated');
      // The temporary reservation must go away when the player leaves.
      if (nav.portalAgent) {
        player.alive = false;
        nav.update(dt);
        nav.update(dt);
        assert.equal(nav.portalAgent, null, label + ' retained a player after departure');
      }
      return;
    }
    nav.update(dt);
    physics.step(dt);
  }
  assert.fail(label + ' failed to resume ' + arrived);
}

const random = Math.random;
try {
  for (const d of doors) for (const hz of [30, 60, 120]) for (const sign of [-1, 1]) {
    for (const mode of ['gone', 'walk']) check(d, sign, hz, mode);
  }
  // A quick exit can meet a queue before the first bot steps aside.
  // Inside the offices a desk can stop the player near the lead's goal.
  const brief = doors.find(d => d.x === 10);
  const desks = level.doors.filter(d => d.y0 === 0 && (
    (d.x === -4 && d.z === 35.25) || (d.x === -8.65 && d.z === 38)));
  assert.equal(desks.length, 2);
  for (const hz of [30, 60, 120]) {
    check(brief, 1, hz, 'walk', true);
    for (const d of desks) check(d, -1, hz, 'walk');
  }
  // A follower waiting beside the check-in desk must stay clear of the corner.
  const counter = level.doors.find(d => d.y0 === 0 && d.z === 38 && Math.abs(d.x + 1.55) < 0.01);
  check(counter, -1, 120, 'walk', false, 777);
  check(counter, -1, 160, 'walk', false, 5213);
  // One follower can still straddle the sill after its center crosses.
  const upper = level.doors.find(d => d.y0 === 3.4 && d.z === 38 && Math.abs(d.x + 1.55) < 0.01);
  check(upper, -1, 30, 'walk', false, 777);
  check(upper, -1, 160, 'walk', false, 5213);
  check(upper, -1, 160, 'gone', false, 5213);
  // A quick release must still let a moving follower step aside.
  check(brief, 1, 60, 'gone', true);
  // One follower can catch its still-moving leader in the opening
  // just as the stationary fallback would otherwise expire.
  const crossing = level.doors.find(d => d.y0 === 0 && d.z === 32 && Math.abs(d.x + 2.4) < 0.01);
  check(crossing, 1, 60, 'walk');
  // After a backward exit, the last follower can stall at the jamb
  // even though the player has left and the other three have arrived.
  check(crossing, -1, 45, 'back', false, 12018);
  // A follower can enter while the opposite lead is still stepping in
  // from the jamb. Cover the blocked handoff and its adjacent ticks.
  for (const shift of [-1, 0, 1]) check(crossing, -1, 46, 'back', false, 12018, null, shift);
  // Opposing rear bots retain their goals after the leaders leave the door.
  for (const [sign, hz, mode, seed] of [
    [1, 60, 'walk', 777], [1, 120, 'walk', 777], [1, 30, 'gone', 777],
    [1, 60, 'gone', 777], [-1, 120, 'gone', 2029],
  ]) check(crossing, sign, hz, mode, false, seed);
  for (const cancel of ['peer', 'turn', 'retreat']) check(crossing, 1, 60, 'gone', false, 777, cancel);
  for (const mode of ['removed', 'turn', 'retreat', 'respawn', 'stopped']) check(doors[0], 1, 60, mode);
} finally { Math.random = random; }
console.log('49 four-bot doorway replays and 8 queue transitions passed.');

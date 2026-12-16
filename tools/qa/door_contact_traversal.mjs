// node tools/qa/door_contact_traversal.mjs
// The narrow office openings pass one player at a time. A teammate must
// wait outside an occupied opening, then continue without a new order.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Match } from '../../src/game/Match.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot(), { nav, level } = game;
const player = game.player = new Player(game);
Object.assign(game, { mode: { teams: true }, audio: { footstep() {} } });
const doors = level.doors.filter(d => d.w <= 1.7 && d.x >= -14 && d.x <= 10 && d.z >= 32 && d.z <= 44);
assert(doors.length >= 14 && doors.some(d => d.y0 > 0));
const rest = { moveX: 0, moveY: 0 }, walk = { moveX: 0, moveY: 1 };

function officeDoor(x, z) {
  const door = doors.find(d => d.y0 === 0 && Math.hypot(d.x - x, d.z - z) < 0.01);
  assert(door, `Missing office door at ${x}, ${z}`);
  return door;
}

function check(d, sign, hz, mode, assignInOrder = false) {
  const dx = d.nx * sign, dz = d.nz * sign, yaw = Math.atan2(-dx, -dz);
  const at = z => new Vector3(d.x + dx * z, d.y0, d.z + dz * z);
  const label = [mode, hz + ' Hz', at(0).toArray(), sign].join(' ') + (assignInOrder ? ' ordered' : '');
  const third = mode === 'two against one';
  const opposite = third || mode === 'opposite' || mode === 'walk out';
  const dt = 1 / hz, blocked = opposite || ['through', 'target', 'queue', 'patrol', 'corner'].includes(mode);
  const queue = mode === 'queue';
  game.time = 0;
  nav.resetCrowd();
  player.spawn(at(0).setY(d.y0 + 0.05), yaw);
  for (let i = 0; i < hz / 2; i++) { player.update(dt, rest); game.physics.step(dt); }
  if (mode === 'other floor') player.position.y += d.y0 ? -3.4 : 3.4;
  if (mode === 'beside') player.position.add(new Vector3(dz * 1.35, 0, -dx * 1.35));
  if (mode === 'empty') player.alive = false;
  const start = player.position.clone();
  const ends = third ? [2.4, -1.2, 1.2] : opposite ? [1.2, -1.2] : queue ? [1.5, 0.45]
    : [mode === 'target' ? 0 : mode === 'retreat' ? -2.4 : 1.2];
  const goals = ends.map(z => nav.closest(at(z)));
  // The second door is on the same wall in both cases. The first corner
  // tells the agent whether it needs to cross the occupied sill.
  const nextDoor = mode === 'corner' ? officeDoor(-4, 41.15)
    : mode === 'parallel' ? officeDoor(-2.4, 32) : null;
  if (nextDoor) goals[0] = nav.closest(new Vector3(nextDoor.x, nextDoor.y0, nextDoor.z));
  const bots = game.bots = goals.map((target, i) => {
    const oncoming = opposite && i === 1;
    const p = nav.closest(at(oncoming ? 1.2 : i ? -2.4 : -1.2));
    const b = new Bot(game, 0);
    b.agent = nav.addAgent(p);
    b.spawn(p, oncoming ? yaw + Math.PI : yaw);
    b.thinkTimer = b.perceiveTimer = Infinity;
    b.goal = mode === 'patrol' ? 'patrol' : 'investigate';
    if (!assignInOrder) b.moveTarget = target;
    return b;
  });
  game.actors = [player, ...bots];
  const arrival = bots.map(() => false), release = 2.5;
  for (let i = 0; i < hz * (nextDoor ? 9 : blocked ? 6 : 1.5); i++) {
    const t = game.time = i * dt;
    // Isolate a simultaneous release, then repeat with the player walking out.
    if ((third || mode === 'opposite') && t >= release) player.alive = false;
    else if (blocked) player.update(dt, t >= release && player.position.distanceTo(start) < 2.1 ? walk : rest);
    for (const [j, b] of bots.entries()) {
      if (assignInOrder && i === 0) b.moveTarget = goals[j];
      if (nextDoor && i === 1) {
        assert(b.agent.raw.ncorners > 0, label + ' missing first corner');
        const c = b.agent.nextTargetInPath();
        const depth = (c.x - d.x) * dx + (c.z - d.z) * dz;
        const lateral = Math.abs((c.x - d.x) * dz - (c.z - d.z) * dx);
        if (blocked) assert(depth > 0.1 && lateral < d.w / 2, label + ' path missed the occupied door');
        else assert(depth < 0 && lateral > d.w / 2, label + ' expected a path along the wall');
      }
      b.update(dt);
      if (nextDoor && i === 0) assert.equal(b._moveMode, 'path', label + ' failed to request a route');
      if ((blocked || nextDoor) && player.alive)
        assert(b.position.distanceTo(player.position) >= 2 * MOVE.radius - 0.005, label + ' player overlap');
      if (blocked) {
        if (t < release) {
          assert.equal(b.moveTarget, goals[j], label + ' abandoned route while waiting');
          if (opposite) {
            const side = (b.position.x - d.x) * dx + (b.position.z - d.z) * dz;
            assert((j === 1 ? side : -side) > 0.65, label + ' entered an occupied door');
          } else if (mode !== 'corner' || i > 0) assert.equal(b._moveMode, 'idle', label + ' did not wait');
        }
      } else assert.equal(b._moveMode, 'path', label + ' blocked a clear route');
      // Patrol picks its next destination within 2 m. Check the original route
      // starts moving again before that normal retarget.
      if (mode === 'patrol') {
        if (t >= release && b._moveMode === 'path' && b.position.distanceTo(goals[j]) < 2.2) return;
      } else if (b.position.distanceTo(goals[j]) < 0.45) arrival[j] = true;
    }
    for (let a = 1; a < bots.length; a++) for (let b = 0; b < a; b++) {
      assert(bots[a].position.distanceTo(bots[b].position) >= 2 * MOVE.radius - 0.005, label + ' queue overlap');
    }
    nav.update(dt);
    game.physics.step(dt);
    if (arrival.every(Boolean)) return;
  }
  assert.fail(label + ' failed to resume');
}

// Patrol and Control must not keep the only available slot in the queue
// forever. Exercise their normal goal timers through a full 36-second hold.
function sustained(d, sign, goal) {
  game.mode.control = goal === 'control' ? new Match(game).beginControl() : null;
  const dx = sign * d.nx, dz = sign * d.nz;
  const at = t => new Vector3(d.x + dx * t, d.y0 + 0.04, d.z + dz * t);
  const yaw = Math.atan2(-dx, -dz);
  const label = goal + ' hold at ' + at(0).toArray() + ' toward ' + sign;
  game.time = 0;
  nav.resetCrowd();
  player.spawn(at(0), yaw);
  const dt = 1 / 30;
  for (let i = 0; i < 15; i++) { player.update(dt, rest); game.physics.step(dt); }
  const bot = new Bot(game, 0), p = nav.closest(at(-1.2));
  game.bots = [bot];
  game.actors = [player, bot];
  bot.agent = nav.addAgent(p);
  bot.spawn(p, yaw);
  bot.goal = goal;
  bot.controlRole = 'capture';
  bot._startRoute(game.mode.control?.center ?? nav.closest(at(1.2)));
  let idle = 0;
  for (let i = 0; i < 36 * 30; i++) {
    game.time = i * dt;
    player.update(dt, rest);
    bot.update(dt);
    nav.update(dt);
    game.physics.step(dt);
    idle = bot._moveMode === 'idle' ? idle + 1 : 0;
    assert(idle < 5 * 30, label + ' no alternate route');
    assert(bot.position.distanceTo(player.position) >= 2 * MOVE.radius - 0.005, label + ' passed through player');
  }
}

const random = Math.random;
let count = 0;
try {
  let seed = 1;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (const d of doors) for (const sign of [1, -1]) {
    for (const mode of ['through', 'target', 'queue', 'patrol', 'empty', 'beside', 'retreat', 'other floor']) {
      check(d, sign, 60, mode);
      count++;
    }
  }
  for (const hz of [30, 120]) for (const mode of ['through', 'target', 'queue', 'patrol']) {
    check(doors[0], 1, hz, mode);
    count++;
  }
  for (const hz of [30, 60, 120]) {
    check(officeDoor(-4, 35.25), -1, hz, 'corner');
    check(officeDoor(5.7, 32), 1, hz, 'parallel');
    count += 2;
  }
  for (const goal of ['patrol', 'control']) {
    for (const sign of [-1, 1]) {
      seed = 1;
      sustained(doors[0], sign, goal);
      count++;
    }
  }
  game.mode.control = null;
  for (const hz of [30, 60, 120]) for (const d of doors) for (const sign of [-1, 1]) {
    // A fixed preference lets the follower overtake a yielding leader.
    // Mirror both original problem doors so each approach has the extra bot.
    if (d.y0 === 0 && ((d.x === 10 && d.z === 42) || (d.x === -9.5 && d.z === 44))) {
      seed = 1;
      check(d, sign, hz, 'two against one');
      count++;
    }
    for (const mode of ['opposite', 'walk out']) {
      seed = 1;
      check(d, sign, hz, mode);
      count++;
      // In a live update the first bot can learn about the oncoming
      // route one tick later, changing when the pair reaches the sill.
      if (d.x === 10 && d.y0 === 0 && d.z === 42) {
        seed = 1;
        check(d, sign, hz, mode, true);
        count++;
      }
    }
  }
} finally { Math.random = random; }
console.log(count, 'doorway replays passed at 30, 60 and 120 Hz.');

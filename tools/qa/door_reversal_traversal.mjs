// node tools/qa/door_reversal_traversal.mjs
// Replay a stationary queue, a return across a parked bot, and a route
// change that sends a bot back through the same doorway.
import assert from 'node:assert/strict';
import { setRandomSeed } from '@recast-navigation/core';
import { Vector3 } from 'three';
import { Input } from '../../src/core/Input.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { physics, nav, level } = game;
const checkIn = y => level.doors.find(d => d.y0 === y && d.z === 38 && Math.abs(d.x + 1.55) < 0.01);
const canvas = new EventTarget(), keyboard = new EventTarget();
globalThis.window = globalThis;
globalThis.addEventListener = keyboard.addEventListener.bind(keyboard);
globalThis.document = Object.assign(new EventTarget(), { pointerLockElement: canvas }, globalThis.document);
const input = game.input = new Input(canvas);
document.dispatchEvent(new Event('pointerlockchange'));
assert(input.locked);
const player = game.player = new Player(game);
player.team = 0;
Object.assign(game, { mode: { teams: true }, audio: { footstep() {} }, time: 0 });
const commands = [
  { hz: 30, forward: 22, side: 'KeyA', start: 102, sideLength: 5, backLength: 14 },
  { hz: 120, forward: 88, side: 'KeyD', start: 408, sideLength: 17, backLength: 55 },
];
const diameter = 2 * MOVE.radius;
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) - diameter;
const round = x => Math.round(x * 1e4) / 1e4;
const failures = [];
const random = Math.random;

function replay(command, shift, mode, initialSeed = 777) {
  const { hz, forward, side, start, sideLength, backLength, pair = false, sign = -1, watch = false,
    offsetX = 0, yawOffset = 0 } = command;
  const door = checkIn(pair ? 3.4 : 0);
  assert(door);
  const patrol = mode !== 'fixed';
  const seconds = watch ? 18 : patrol ? 14 : 7;
  const dt = 1 / hz, hold = Math.round(2.5 * hz);
  const label = (pair ? 'upstairs pair ' : '') + mode + ' direction ' + sign + ' seed ' + initialSeed + ' ' + hz + ' Hz ' + (yawOffset ? 'yaw ' + yawOffset + ' ' : offsetX ? 'X ' + offsetX + ' ' : '') + (shift === null ? 'straight' : side + ' shift ' + shift);
  let seed = initialSeed;
  setRandomSeed(seed);
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  input.clear();
  nav.resetCrowd();
  game.time = 0;
  const dx = sign * door.nx, dz = sign * door.nz;
  const at = n => new Vector3(door.x + n * dx, door.y0 + 0.05, door.z + n * dz);
  const yaw = Math.atan2(-dx, -dz);
  const spawn = at(0);
  spawn.x += offsetX;
  player.spawn(spawn, yaw + yawOffset);
  game.bots = [];
  game.actors = [player];
  for (let i = 0; i < hz / 2; i++) {
    player.update(dt, { moveX: 0, moveY: 0 });
    physics.step(dt);
  }
  const goals = (pair ? [1.2, -1.2] : [2.4, -2.4, 1.2, -1.2]).map(n => nav.closest(at(n)));
  const bots = game.bots = (pair ? [-1.2, 1.2] : [-1.2, 1.2, -2.4, 2.4]).map((n, i) => {
    const p = nav.closest(at(n)), bot = new Bot(game, 0);
    bot.agent = nav.addAgent(p);
    bot.spawn(p, yaw + i * Math.PI);
    // Keep the same queue before release. No script rewrites a target once play starts.
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';
    bot._startRoute(goals[i]);
    return bot;
  });
  game.actors = [player, ...bots];
  const arrivals = bots.map(() => null), changed = bots.map(() => null);
  let minPlayer = Infinity, minPeer = Infinity, closest = null, held = 0, overlaps = 0;
  let reservations = 0, hadDoor = false;
  const progress = watch && bots.map(b => ({ anchor: b.position.clone(), frame: 0 }));
  function key(code, down, frame) {
    if (input.down.has(code) === down) return;
    const e = Object.assign(new Event(down ? 'keydown' : 'keyup'), { code });
    Object.defineProperty(e, 'timeStamp', { value: (frame + hold) * dt * 1000 });
    keyboard.dispatchEvent(e);
    assert.equal(input.down.has(code), down);
  }
  // A patrol can cross the player again after the original queue clears.
  for (let f = -hold; f < seconds * hz; f++) {
    game.frame = f + hold;
    game.time = (f + hold) * dt;
    if (patrol && f === (mode === 'spawn' ? -hold : 0)) {
      for (const bot of bots) {
        // In the replan case let think() choose the next goal itself.
        if (mode !== 'replan') bot.goal = 'patrol';
        bot.thinkTimer = bot.perceiveTimer = 0;
      }
    }
    const local = shift === null ? -1 : f - start - shift;
    key('KeyW', f >= 0 && f < forward, f);
    key(side, local >= 0 && local < sideLength, f);
    key('KeyS', local >= 0 && local < backLength, f);
    player.update(dt, {
      moveX: Number(input.is('right')) - Number(input.is('left')),
      moveY: Number(input.is('forward')) - Number(input.is('back')),
    });
    input.endFrame();
    for (const [i, b] of bots.entries()) {
      b.update(dt);
      // Re-selecting a distant patrol point does not count as movement.
      if (progress && f >= 0) {
        const step = progress[i];
        if (b.position.distanceToSquared(step.anchor) >= 0.25 ** 2) {
          step.anchor.copy(b.position);
          step.frame = f;
        }
        if (b.moveTarget && b.position.distanceToSquared(b.moveTarget) > 2 ** 2) {
          assert(f - step.frame < 6 * hz, label + ' bot ' + i + ' stalled for six seconds');
        }
      }
      if (b.moveTarget !== goals[i]) changed[i] ??= round(f * dt);
      if (b._passDoor === door) hadDoor = true;
      const p = b.position;
      const along = ((p.x - door.x) * dx + (p.z - door.z) * dz) * (i % 2 ? -1 : 1);
      if (f < 0 && along > -0.65) held++;
      if (f >= 0 && p.distanceTo(goals[i]) < 0.45) arrivals[i] ??= round(f * dt);
      const clearance = gap(p, player.position);
      if (clearance < -0.005) overlaps++;
      if (clearance < minPlayer) {
        minPlayer = clearance;
        closest = {
          i, frame: f, t: round(f * dt), player: player.position.toArray().map(round), bot: p.toArray().map(round),
          state: b.goal, exitRoute: b._doorExit === b.moveTarget && !!b.moveTarget,
          temporaryPlayer: !!nav.portalAgent, firstRouteChange: changed[i],
        };
      }
      for (let j = 0; j < i; j++) minPeer = Math.min(minPeer, gap(p, bots[j].position));
    }
    const previous = nav.portalAgent;
    nav.update(dt);
    if (nav.portalAgent && nav.portalAgent !== previous) reservations++;
    physics.step(dt);
  }
  assert.equal(input.down.size, 0);
  if (patrol) {
    // The reservation must expire on leaving the opening or changing floors.
    assert(hadDoor, label);
    assert(reservations <= 2 * bots.length, label + ' repeatedly created the player obstacle (' + reservations + ')');
    if (mode === 'spawn') player.position.y += 3.4;
    else player.position.copy(at(8));
    game.time += dt;
    game.frame++;
    for (const b of bots) b.update(dt);
    nav.update(dt);
    assert(bots.every(b => b._passDoor !== door));
    assert(!nav.portalAgent, 'unexpected player reservation after departure');
  }

  const invalidPath = patrol ? !changed.some(t => t !== null)
    : arrivals.includes(null) || changed.some(t => t !== null);
  if (minPlayer < -0.005 || minPeer < -0.005 || held || invalidPath) {
    failures.push({ label, arrivals, changed, playerMm: round(minPlayer * 1000),
      peerMm: round(minPeer * 1000), overlaps, closest, held });
  }
}
try {
  for (const mode of ['fixed', 'release', 'spawn', 'replan']) {
    for (const cmd of commands) for (const shift of [null, -1, 0, 1]) replay(cmd, shift, mode);
  }
  // With one long crowd step, an approaching bot can cross the stationary
  // player's footprint before the navigation response is visible.
  replay({ ...commands[0], side: 'KeyD', sideLength: 4 }, 0, 'release', 1);
  // Turn while walking past the lead bot. Replay the mirrored input to
  // catch a follower moving into a clear lane when it should just wait.
  for (const side of ['KeyD', 'KeyA']) {
    replay({ hz: 30, forward: 22, side, start: 6, sideLength: 5, backLength: 0 }, 0, 'fixed');
    replay({ hz: 120, forward: 86, side, start: 24, sideLength: 17, backLength: 0 }, 0, 'fixed');
  }
  // The crowd reservation expires before the last follower reaches
  // the door. It must round the jamb and still reach the original goal.
  replay({ hz: 30, forward: 22, side: 'KeyD', start: 9, sideLength: 4, backLength: 0 }, 0, 'fixed');
  // A later turn means the player can stop across the waiting position
  // beside the desk. The follower needs room to turn around them.
  replay({ hz: 30, forward: 22, side: 'KeyD', start: 13, sideLength: 4, backLength: 0 }, 0, 'fixed');
  // A small change in heading or starting position still puts the player
  // on course for the follower. A wider diagonal already clears the queue.
  const angled = { hz: 30, forward: 22, side: 'KeyD', start: 13, sideLength: 4, backLength: 0 };
  replay({ ...angled, yawOffset: 0.025 }, 0, 'fixed');
  replay({ ...angled, start: 15, offsetX: -0.1 }, 0, 'fixed');
  replay({ ...angled, yawOffset: -0.025 }, null, 'fixed');
  replay({ ...angled, start: 16, yawOffset: 0.07 }, 0, 'fixed');
  // The player can change lanes from either side. Keep room for a late
  // turn toward the waiting bot or a reversal while it is crossing.
  replay({ ...angled, yawOffset: 0.05 }, 0, 'fixed');
  replay({ ...angled, side: 'KeyA', start: 15, offsetX: 0.2 }, 0, 'fixed');
  replay({ ...angled, side: 'KeyA', start: 15, yawOffset: -0.075 }, 0, 'fixed');
  // Cover the handoff from the early sidestep to waiting by the counter.
  replay({ ...angled, side: 'KeyA', start: 12, offsetX: 0.2 }, 0, 'fixed');
  replay({ ...angled, side: 'KeyA', start: 15, offsetX: 0.225 }, 0, 'fixed');
  replay({ ...angled, start: 9, offsetX: -0.12, yawOffset: 0.075 }, 0, 'fixed');
  // A shallow diagonal can meet the follower even without a sidestep.
  // In the other direction a late turn can leave it pinned by the desk.
  for (const start of [15, 16, null]) {
    replay({ ...angled, start: start ?? 0, offsetX: -0.12, yawOffset: -0.075 },
      start == null ? null : 0, 'fixed');
  }
  replay({ ...angled, start: 16, offsetX: -0.12, yawOffset: 0.075 }, 0, 'fixed');
  for (const start of [9, 13, 15, 16]) {
    replay({ ...angled, start, yawOffset: 0.11 }, 0, 'fixed');
  }
  replay({ ...angled, start: 15, offsetX: 0.225 }, 0, 'fixed');
  replay({ ...angled, side: 'KeyA', start: 15, yawOffset: -0.09 }, 0, 'fixed');
  // The player can turn into the rear bot before the crowd has space
  // to react. Start each turn on an integer tick after the initial hold.
  for (const shift of [-1, 0, 1]) {
    replay({ hz: 30, forward: 22, side: 'KeyD', start: 15, sideLength: 4, backLength: 0 }, shift, 'fixed');
  }
  replay({ hz: 50, forward: 36, side: 'KeyD', start: 24, sideLength: 7, backLength: 0 }, 0, 'fixed', 4533);
  replay({ hz: 75, forward: 54, side: 'KeyD', start: 38, sideLength: 10, backLength: 0 }, 0, 'fixed', 4533);
  // Late crossing beside the rear bot, including one tick on either side.
  for (const shift of [-1, 0, 1]) {
    replay({ hz: 120, forward: 87, side: 'KeyD', start: 58, sideLength: 17, backLength: 0 }, shift, 'fixed');
  }
  // A bot can keep choosing the same route past a stopped player.
  // Also reverse across the queue with patrols active at release or spawn.
  const exit = { hz: 60, forward: 44, side: 'KeyD', start: 204, sideLength: 8, backLength: 28, watch: true };
  replay(exit, null, 'release', 5213);
  // The last actor in the queue can still face a parked player after
  // both leaders have passed. A wide time step changes the stopping point.
  replay({ ...exit, hz: 50, forward: 37 }, null, 'release', 4523);
  replay({ ...exit, hz: 120, forward: 88 }, null, 'release', 2029);
  replay(exit, 0, 'release', 2029);
  replay(exit, 0, 'spawn', 5213);
  // Cross from the opposite side of the same four-person queue.
  replay({ hz: 30, forward: 22, side: 'KeyD', start: 6, sideLength: 5, backLength: 0, sign: 1 }, 0, 'fixed');
  // Only one actor approaches from each side. Reserving an extra
  // passing lane here made the first actor miss the seven-second deadline.
  replay({ hz: 30, forward: 22, side: 'KeyD', start: 6, sideLength: 5, backLength: 0, pair: true, sign: 1 }, 0, 'fixed');
} finally {
  Math.random = random;
}
assert.deepEqual(failures, []);
console.log('74 doorway checks passed with fixed routes and patrols at 30, 50, 60, 75 and 120 Hz.');

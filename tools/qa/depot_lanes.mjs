// node tools/qa/depot_lanes.mjs          # 54 spawn-offset runs at 60 Hz
// node tools/qa/depot_lanes.mjs --full   # 270 runs at 30, 60, 120, 144 and 240 Hz
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const rates = process.argv.includes('--full') ? [30, 60, 120, 144, 240] : [60];
const game = await loadDepot();
const { level, nav, physics } = game;
Object.assign(game, { time: 0, player: { position: new Vector3() }, mode: { teams: true }, actors: [], audio: { footstep() {} } });

// Match depot_map.mjs. Vary the starting pad only, as in Match.pickSpawn.
const lanes = [
  ['Warehouse', 0, [[-18, -34], [0, -36], [18, -36]]],
  ['Courtyard', 3, [[0, 0]]],
  ['Office', 7, [[-14, 35.5], [0, 40], [10, 42]]],
];
const offsets = [-0.75, 0, 0.75];
const torso = new physics.R.Capsule(0.34, 0.29);
const center = new Vector3(), rotation = { x: 0, y: 0, z: 0, w: 1 };
const world = groups(0xffff, G.WORLD);
let frames = 0, runs = 0;

function traverse([name, pad, via], team, dx, dz, hz) {
  const label = `${name} from ${team ? 'east' : 'west'} offset (${dx}, ${dz}) at ${hz} Hz`;
  const start = level.spawns[team][pad], end = level.spawns[1 - team][pad];
  const stops = via.map(([x, z]) => new Vector3(x, 0, z));
  if (team) stops.reverse();
  stops.unshift(start.pos.clone().add(new Vector3(dx, 0.05, dz)));
  stops.push(end.pos);
  const points = stops.map(stop => {
    const point = nav.closest(stop);
    assert(point && point.distanceTo(stop) < 0.6, `${label} missing nav at ${stop.toArray()}`);
    return point;
  });

  const bot = new Bot(game, team), dt = 1 / hz;
  bot.agent = nav.addAgent(points[0]);
  try {
    bot.spawn(points[0], start.yaw);
    // Keep the real movement and crowd steering. Hold the goal at each waypoint.
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';
    const previous = bot.position.clone();
    let next = 1, distance = 0, depth = 0;
    // Rapier also reports near contacts. Check signed penetration and let
    // the physics query finish before raising an assertion.
    const checkContact = other => {
      depth = -(other.contactShape(torso, center, rotation, 0)?.distance ?? 0);
      return depth <= 0.001;
    };
    for (let i = 0; i < 80 * hz && next < points.length; i++) {
      bot.moveTarget = stops[next];
      game.time += dt;
      bot.update(dt);
      nav.update(dt);
      frames++;
      center.copy(bot.position).y += 0.94;
      depth = 0;
      physics.world.intersectionsWithShape(center, rotation, torso, checkContact, undefined, world);
      if (depth > 0.001) assert.fail(`${label} clips by ${depth.toFixed(3)} m at ${bot.position.toArray()}`);
      assert(Math.abs(previous.y - bot.position.y) <= 4 * dt + 1e-5, label + ' abrupt height change');
      distance += previous.distanceTo(bot.position);
      previous.copy(bot.position);
      if (bot.position.distanceTo(points[next]) < 0.45) next++;
    }
    assert.equal(next, points.length, `${label} stalled at ${bot.position.toArray()}`);
    assert(distance <= 140, `${label} detoured ${distance.toFixed(1)} m`);
    runs++;
  } finally { nav.removeAgent(bot.agent); }
}

const random = Math.random;
try {
  for (const hz of rates) {
    let seed = 777;
    Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    for (const lane of lanes) for (const team of [0, 1]) {
      for (const dx of offsets) for (const dz of offsets) traverse(lane, team, dx, dz, hz);
    }
  }
} finally { Math.random = random; }
console.log(`${runs} Depot lane runs passed at ${rates.join('/')} Hz. Checked ${frames} frames on nav ${nav.inputHash()}.`);

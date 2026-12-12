// node tools/qa/bot_traversal.mjs [30 60 120]
// Exercise the actual Bot and Detour Crowd, including turns beyond the landings.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const rates = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [30, 60, 120];
assert(rates.every((n) => Number.isInteger(n) && n >= 20 && n <= 500), 'Expected 20–500 Hz');
const V = (x, y, z) => new Vector3(x, y, z);
const game = await loadDepot();
const { nav, physics, level } = game;
Object.assign(game, { time: 0, player: { position: V(0, 0, 0) }, mode: { teams: true }, actors: [], audio: { footstep() {} } });

// A torso above the feet leaves room for stepping over the stair treads.
// A path can be complete yet cut through a rail as the Crowd rounds a corner.
const torso = new physics.R.Capsule(0.34, 0.29);
const rotation = { x: 0, y: 0, z: 0, w: 1 };
const center = new Vector3();
function checkClearance(pos, label) {
  center.copy(pos).y += 0.94;
  let hit;
  physics.world.intersectionsWithShape(center, rotation, torso, (other) => {
    if (other.contactShape(torso, center, rotation, 0)?.distance < -0.035) hit = other.translation();
    return !hit;
  }, undefined, groups(0xffff, G.WORLD));
  if (hit) throw Error(`${label} clips (${hit.x}, ${hit.y}, ${hit.z}) at ${pos.toArray()}`);
}

const routes = [];
function bothWays(name, stops, limit) {
  routes.push({ name, stops, limit }, { name: name + ' reverse', stops: [...stops].reverse(), limit });
}
// Same three through-routes as depot_map.mjs. The bot must reach each waypoint.
const [west, east] = [level.spawns[0], level.spawns[1]];
bothWays('Warehouse', [west[0].pos, V(-18, 0, -34), V(0, 0, -36), V(18, 0, -36), east[0].pos], 140);
bothWays('Courtyard', [west[3].pos, V(0, 0, 0), east[3].pos], 140);
bothWays('Office', [west[7].pos, V(-14, 0, 35.5), V(0, 0, 40), V(10, 0, 42), east[7].pos], 140);
// Turn through the staggered passages and rejoin each street from its back aisle.
bothWays('West crossover', [V(-24, 0, -34), V(-24, 0, -3.5), V(-24, 0, 34.9)], 90);
bothWays('West warehouse siding', [V(-48, 0, -46), V(-30, 0, -45), V(-26, 0, -34)], 43);
bothWays('East warehouse siding', [V(48, 0, -46), V(30, 0, -45), V(26, 0, -34)], 43);
bothWays('West office alley', [V(-48, 0, 47), V(-35.5, 0, 42), V(-21, 0, 37), V(-14, 0, 35.5)], 47);
bothWays('East office alley', [V(48, 0, 46), V(35, 0, 40), V(22, 0, 37), V(10, 0, 42)], 50);
const landings = new Map([[4, V(-16.4, 4, -46.1)], [3.4, V(8, 3.4, 41.5)], [4.2, V(-48, 4.2, -39.8)], [1.2, V(14.65, 1.2, -24.5)]]);
const stairs = level.stairsAudit.filter((s) => !s.ramp);
assert.equal(stairs.length, landings.size);
for (const stair of stairs) {
  const start = V(...stair.start);
  bothWays(stair.name, [start, landings.get(stair.top)], 15);
  if (stair.top === 3.4) bothWays('Office railing turn', [start, V(3, 3.4, 35)], 22);
}
const ramps = level.stairsAudit.filter((s) => s.ramp);
assert.equal(ramps.length, 2);
for (const { name, start, landing } of ramps) bothWays(name, [V(...start), V(...landing)], 13);
const [north, south] = ramps;
bothWays('Yard bridge', [V(...north.start), V(...north.landing), V(...south.landing), V(...south.start)], 32);
assert(level.doors.length >= 27);
for (const { x, z, y0, nx, nz } of level.doors) {
  bothWays(`Door (${x}, ${y0}, ${z})`, [V(x - nx, y0, z - nz), V(x + nx, y0, z + nz)], 3.5);
}

function walk({ name, stops, limit }, hz) {
  const label = name + ' at ' + hz + ' Hz';
  const dt = 1 / hz;
  const points = stops.map((stop) => {
    const p = nav.closest(stop);
    assert(p && p.distanceTo(stop) < 0.6, label + ' missing nav at ' + stop.toArray());
    return p;
  });
  const bot = new Bot(game, 0);
  bot.agent = nav.addAgent(points[0]);
  bot.spawn(points[0], 0);
  // Freeze goal selection. Patrol would pick a different point 2 m before a door.
  bot.thinkTimer = bot.perceiveTimer = Infinity;
  bot.goal = 'investigate';
  let index = 1, length = 0;
  const prior = bot.position.clone();
  for (let frame = 0; frame < (limit / 1.8 + 2) * hz && index < points.length; frame++) {
    bot.moveTarget = stops[index];
    game.time += dt;
    bot.update(dt);
    nav.update(dt);
    checkClearance(bot.position, label);
    assert(Math.abs(prior.y - bot.position.y) <= 4 * dt + 1e-5, label + ' abrupt height change');
    length += prior.distanceTo(bot.position);
    prior.copy(bot.position);
    if (bot.position.distanceTo(points[index]) < 0.45) index++;
  }
  nav.removeAgent(bot.agent);
  assert.equal(index, points.length, label + ' stalled at ' + bot.position.toArray());
  assert(length <= limit, label + ' detour of ' + length.toFixed(2) + ' m');
}

const random = Math.random;
try {
  for (const hz of rates) {
    let seed = 777;
    Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    for (const route of routes) walk(route, hz);
    console.log(`${routes.length} bot traversals passed at ${hz} Hz. Nav ${nav.inputHash()}.`);
  }
} finally { Math.random = random; }

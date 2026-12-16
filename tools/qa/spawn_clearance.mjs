// node tools/qa/spawn_clearance.mjs — check Depot spawn jitter against scenery and a full roster.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { spawnJitter } from '../../src/game/SpawnView.js';
import { Match } from '../../src/game/Match.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { physics, nav, level: { spawns } } = game;
const all = Object.values(spawns).flat();
assert.deepEqual([spawns[0].length, spawns[1].length, spawns.ffa.length], [8, 8, 16]);

// Sweeping the standing capsule over the entire jitter square gives a rounded cuboid.
// Query signed distances because Rapier also reports objects close to the boundary.
const height = MOVE.standHeight;
const rotation = { x: 0, y: 0, z: 0, w: 1 }, down = { x: 0, y: -1, z: 0 };
let samples = 0;
for (const pad of all) {
  const { pos } = pad, jitter = spawnJitter(pad);
  const hull = new physics.R.RoundCuboid(jitter, height / 2 - MOVE.radius, jitter, MOVE.radius);
  const center = pos.clone().setY(pos.y + 0.05 + height / 2);
  let blocked;
  physics.world.intersectionsWithShape(center, rotation, hull, (other) => {
    if (other.contactShape(hull, center, rotation, 0)?.distance < 0) blocked = other.translation();
    return !blocked;
  }, undefined, groups(0xffff, G.WORLD));
  assert(!blocked, `Spawn (${pos.x}, ${pos.z}) overlaps ${JSON.stringify(blocked)}`);
  // Ground support, including the edges and corners, at most 5 cm apart.
  for (let ix = -15; ix <= 15; ix++) for (let iz = -15; iz <= 15; iz++) {
    const start = new THREE.Vector3(pos.x + ix * jitter / 15, pos.y + 0.18, pos.z + iz * jitter / 15);
    const hit = physics.raycast(start, down, 0.35, G.WORLD);
    assert(hit && Math.abs(hit.point.y - pos.y) < 0.045 && hit.normal.y > 0.9, `Uneven spawn floor at (${start.x}, ${start.z})`);
    samples++;
  }
}
console.log(`${all.length} spawn volumes clear, ${samples} ground samples supported.`);

// Use the match's own picker for an 8v8 deployment and the next player respawn after
// the reuse cooldown expires. Also force seven allies to occupy seven of the eight pads.
const match = game.match = new Match(game);
const player = game.player = new Player(game);
game.mode = { teams: true };
let attempts = 0, closest = Infinity;
function deploy() {
  const spawn = match.pickSpawn(player);
  player.spawn(spawn.pos, spawn.yaw);
  const p = player.position;
  assert(all.some(pad => Math.max(Math.abs(pad.pos.x - p.x), Math.abs(pad.pos.z - p.z)) <= spawnJitter(pad)),
    'Spawn exceeded jitter bounds');
  for (const actor of game.bots) {
    const distance = Math.hypot(p.x - actor.position.x, p.z - actor.position.z);
    closest = Math.min(closest, distance);
    assert(distance >= MOVE.radius + 0.4, `Player spawned ${distance.toFixed(3)} m from bot at (${p.x}, ${p.z})`);
  }
  attempts++;
}
const random = Math.random;
let seed = 777;
try {
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (const team of [0, 1]) {
    player.team = team;
    game.bots = Array.from({ length: 15 }, (_, i) => new Bot(game, i < 7 ? team : 1 - team));
    game.actors = [player, ...game.bots];
    for (let run = 0; run < 16; run++) {
      game.time = 0;
      for (const sp of all) sp.lastUsed = -Infinity;
      player.alive = false;
      for (const bot of game.bots) bot.alive = false;
      for (const bot of game.bots) {
        const sp = match.pickSpawn(bot);
        bot.spawn(nav.closest(sp.pos) ?? sp.pos, sp.yaw);
      }
      deploy();
      game.time += 6;
      player.alive = false;
      deploy();
      game.time += 6;
      player.alive = false;
      for (const [i, bot] of game.bots.entries()) {
        const index = i < 7 ? (i + run) % 8 : i - 7;
        bot.spawn(spawns[bot.team][index].pos, 0);
      }
      deploy();
    }
  }
} finally { Math.random = random; }
console.log(`${attempts} crowded team deployments, closest bot ${closest.toFixed(2)} m away.`);

// A distant enemy sees only the jittered position, beyond the old 110 m cutoff.
// Even a large ally bonus must not outweigh a clear alternative.
{
  const point = (x, z) => ({ pos: new THREE.Vector3(x, 0, z), yaw: 0, lastUsed: -Infinity });
  const pads = [point(-56, 0), point(-56, 32)];
  const enemy = { alive: true, team: 1, position: point(56, 0).pos, eye: new THREE.Vector3(56, 1.65, 0) };
  const allies = Array.from({ length: 7 }, (_, i) => ({ team: 0, alive: true, position: point(-53, -i).pos }));
  const game = {
    actors: [enemy, ...allies], level: { spawns: { 0: pads, 1: [point(56, 0)], ffa: [] } },
    mode: { teams: true }, time: 10,
    physics: { lineOfSight: (from, to) => from.x === 56 && to.z > 0.1 && to.z < 1 && to.y > 1.6 },
  };
  try {
    Math.random = () => 0.9;
    const match = new Match(game), actor = { isPlayer: true, team: 0 };
    assert(match.pickSpawn(actor).pos.z > 30, 'A visible jittered pad beat a protected deployment');
    game.physics.lineOfSight = () => true;
    assert(match.pickSpawn(actor).pos.isVector3, 'No fallback when all pads are contested');
  } finally { Math.random = random; }
}

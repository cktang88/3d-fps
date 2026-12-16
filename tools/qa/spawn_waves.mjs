// node tools/qa/spawn_waves.mjs          # 18 waves, two per scenario
// node tools/qa/spawn_waves.mjs --full   # 216 waves
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Group, PerspectiveCamera } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { FFA_MIN_DISTANCE } from '../../src/game/SpawnView.js';
import { Match } from '../../src/game/Match.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { loadDepot } from './depot_fixture.mjs';

const depot = await loadDepot();
// Only presentation is skipped. Game.startMatch and both Game.spawn methods
// still use the real actors, pad choice, Recast projection and Rapier world.
globalThis.window = {};
const hook = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Game } = await import('../../src/game/Game.js');
hook.deregister();
const game = Object.assign(new Game(null, {}), depot, {
  settings: { botCount: 8, botDifficulty: 'regular', fov: 100 },
  _rigsReady: true, input: {}, hud: { show() {}, banner() {}, prompt() {} }, viewmodel: { setWeapon() {} },
  charTemplate: { instance() { return { tpl: this, root: new Group(), onSpawn() {}, attachWeapon() {}, update() {} }; } },
});
const { level, physics, nav } = game;
const player = game.player = new Player(game);
game.inventory = [new Weapon('m4', {}, player)];
game.fpcam = new FPCamera(game.renderer.camera, new PerspectiveCamera(), game.settings);
const dt = 1 / 30;
const body = new physics.R.Capsule(MOVE.standHeight / 2 - MOVE.radius, MOVE.radius);
const rotation = { x: 0, y: 0, z: 0, w: 1 };
const format = (p) => p.toArray().map((n) => +n.toFixed(3)).join(',');
const selected = new Map();
let waves = 0, deployments = 0, closest = Infinity, label;
function checkNeighbors(actor, position, head, chest, phase) {
  for (const other of game.actors) {
    if (other === actor || !other.alive) continue;
    const distance = position.distanceTo(other.position);
    closest = Math.min(closest, distance);
    const fail = (reason) => {
      throw Error(`${label} ${phase} at (${format(position)}) ${reason} actor at (${format(other.position)})`);
    };
    if (game.mode.key === 'ffa' && distance < FFA_MIN_DISTANCE) fail('too close to');
    if (distance < 0.8) fail('overlaps');
    if (game.mode.teams && actor.team === other.team) continue;
    const eye = other.isPlayer ? other.eyePosition : other.eye;
    if (physics.lineOfSight(eye, head) || physics.lineOfSight(eye, chest)) fail('visible to');
  }
}
class AuditedMatch extends Match {
  pickSpawn(actor) {
    const choice = super.pickSpawn(actor);
    const p = actor.isPlayer ? choice.pos : nav.closest(choice.pos) ?? choice.pos;
    checkNeighbors(actor, p, p.clone().setY(p.y + 1.7), p.clone().setY(p.y + 1.08), 'chosen');
    selected.set(actor, p.clone());
    return choice;
  }
}
game.match = new AuditedMatch(game);

function checkWave(expected) {
  assert.equal(selected.size, expected, label + ' incomplete deployment');
  for (const [actor, chosen] of selected) {
    assert(actor.alive && chosen.distanceTo(actor.position) < 0.001, label + ' missed choice ' + format(chosen));
    checkNeighbors(actor, actor.position, actor.head, actor.center, 'spawned');
  }
  // Allow gravity and local avoidance to settle without intentional movement.
  for (const bot of game.bots) {
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';
    bot.moveTarget = null;
  }
  for (let i = 0; i < 10; i++) {
    game.time += dt;
    player.update(dt, { moveX: 0, moveY: 0 });
    for (const bot of game.bots) bot.update(dt);
    nav.update(dt);
    physics.step(dt);
  }
  for (const [actor, chosen] of selected) {
    const p = actor.position;
    assert(Math.hypot(p.x - chosen.x, p.z - chosen.z) < 0.02 && Math.abs(p.y - chosen.y) < 0.08,
      `${label} shifted from (${format(chosen)}) to (${format(p)})`);
    checkNeighbors(actor, p, actor.head, actor.center, 'settled');
    const center = p.clone().setY(p.y + MOVE.standHeight / 2);
    let blocked;
    physics.world.intersectionsWithShape(center, rotation, body, (other) => {
      if (other.contactShape(body, center, rotation, 0)?.distance < -0.01) blocked = other.translation();
      return !blocked;
    }, undefined, groups(0xffff, G.WORLD));
    assert(!blocked, `${label} at (${format(p)}) clips scenery ${JSON.stringify(blocked)}`);
  }
  deployments += selected.size;
  waves++;
}

function respawn(partial, run) {
  const survivors = [];
  for (const [i, bot] of game.bots.entries()) {
    if (!partial || i % 2 === run % 2) {
      bot.alive = false;
      bot.respawnTimer = 0;
      continue;
    }
    // Put the surviving half of the roster at distinct mid-match patrol points.
    const points = level.patrolPoints;
    let p;
    for (let n = 0; n < 40; n++) {
      p = nav.closest(points[Math.floor(Math.random() * points.length)]);
      if (p && survivors.every((q) => p.distanceTo(q) >= 1.5)) break;
      p = null;
    }
    assert(p, label + ' no free patrol point');
    survivors.push(p);
    bot.position.copy(p);
    bot.agent.teleport(p);
  }
  player.alive = false;
  game.time += 6;
  game.match.update(dt);
  game.spawnPlayer();
  return game.actors.length - survivors.length;
}

const count = process.argv.includes('--full') ? 24 : 2;
const random = Math.random;
let seed = 12345;
try {
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (const mode of ['tdm', 'control', 'ffa']) for (const kind of ['initial', 'simultaneous', 'partial']) {
    for (let run = 0; run < count; run++) {
      label = `${mode} ${kind} wave ${run + 1}`;
      selected.clear();
      if (kind === 'initial') {
        const previousCrowd = nav.crowd, previousMesh = nav.navMesh;
        const rematch = game.bots.length > 0;
        await game.startMatch(mode);
        if (rematch) assert.notEqual(nav.crowd, previousCrowd, 'rematch inherited crowd state');
        assert.equal(nav.navMesh, previousMesh, 'rematch rebuilt static mesh');
        assert.equal(nav.crowd.getActiveAgentCount(), game.bots.length);
        checkWave(mode === 'ffa' ? 10 : 16);
      } else checkWave(respawn(kind === 'partial', run));
    }
  }
} finally { Math.random = random; }
console.log(`${waves} waves, ${deployments} deployments clear, nearest actor ${closest.toFixed(2)} m away. Nav ${nav.inputHash()}.`);

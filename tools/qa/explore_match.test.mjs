import assert from 'node:assert/strict';
import test from 'node:test';
import { Object3D, Scene, Vector3 } from 'three';
import { G } from '../../src/core/Physics.js';
import { Match, MODES } from '../../src/game/Match.js';
import { Player } from '../../src/game/Player.js';
import { MAPS } from '../../src/world/Maps.js';
import { loadMap } from './depot_fixture.mjs';

test('Explore clears a live roster, stays unscored and returns to a timed match', () => {
  const scene = new Scene(), removed = [], results = [];
  const g = {
    mapId: 'depot', mode: {}, settings: { botCount: 2 }, player: {}, actors: [], bots: [],
    level: { spawns: {} }, renderer: { scene }, inventory: [{}],
    constructor: { freshStats: () => ({ hits: 0 }) },
    nav: { removeAgent: agent => removed.push(agent) },
    hud: { banner(title) { this.title = title; } },
    addBot(team) {
      const root = new Object3D();
      scene.add(root);
      const bot = { team, stats: { kills: 0 }, agent: {}, model: { root } };
      this.bots.push(bot);
      this.actors.push(bot);
    },
    spawnBot(bot) { bot.alive = true; },
    spawnPlayer() { this.player.alive = true; },
    onMatchEnd(result) { results.push(result); },
  };
  const match = new Match(g);
  match.start('control');
  const oldBots = g.bots.slice();
  assert.equal(oldBots.length, 3);
  assert.ok(match.controlRing.visible);
  match.streak = 5;
  g.uavTime = 15;
  match.start('explore');
  assert.deepEqual(removed, oldBots.map(b => b.agent));
  assert.ok(oldBots.every(b => !b.model.root.parent));
  assert.deepEqual(g.actors, [g.player]);
  assert.equal(g.bots.length, 0);
  assert.equal(g.mode.key, 'explore');
  assert.equal(g.mode.range, null);
  assert.equal(g.mode.control, null);
  assert.equal(match.controlRing.visible, false);
  assert.equal(g.hud.title, '');
  match.update(3600);
  match.onKill(g.player, null, { type: 'fall' });
  match.end();
  assert.equal(match.state, 'live');
  assert.equal(g.mode.timeLeft, 0);
  assert.deepEqual(g.mode.score, [0, 0]);
  assert.deepEqual(g.player.stats, { kills: 0, deaths: 0, assists: 0, score: 0 });
  assert.equal(match.combat.length, 0);
  assert.equal(match.streak, 0);
  assert.equal(g.uavTime, 0);
  assert.deepEqual(results, []);

  match.abandon();
  assert.equal(match.state, 'idle');
  assert.equal(g.mode.key, undefined);
  assert.equal(g.currentWeapon, g.inventory[0]);
  match.start('ffa');
  assert.equal(g.bots.length, 3);
  assert.equal(g.mode.timeLeft, MODES.ffa.time);
  match.update(MODES.ffa.time);
  assert.equal(match.state, 'ended');
  assert.equal(results.length, 1);
});

for (const mapId of Object.keys(MAPS)) test(mapId + ' Explore start has floor support and an open view', async t => {
  const g = await loadMap(mapId);
  t.after(() => g.physics.world.free());
  g.mode = { key: 'explore' };
  g.time = 12;
  const player = new Player(g), match = new Match(g);
  const { pos, yaw } = match.pickSpawn(player);
  player.spawn(pos, yaw);
  assert.equal(player.spawnTime, g.time);
  assert.ok(player.canStand());
  const floor = g.physics.raycast(pos, new Vector3(0, -1, 0), 0.15, G.WORLD);
  assert.ok(floor && floor.normal.y > .9);
  assert.ok(!g.physics.raycast(player.eyePosition, player.forward(), 3, G.WORLD));
  assert.deepEqual(match.pickSpawn(player), { pos, yaw });
});

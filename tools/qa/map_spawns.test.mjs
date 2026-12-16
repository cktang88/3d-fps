import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { FFA_MIN_DISTANCE, spawnJitter, spawnView } from '../../src/game/SpawnView.js';
import { deploymentRoute } from '../../src/game/bots/Deployment.js';
import { Match } from '../../src/game/Match.js';
import { MAPS } from '../../src/world/Maps.js';
import { loadMap } from './depot_fixture.mjs';

for (const id of Object.keys(MAPS)) test(id + ' spawns face a clear opening after jitter', async t => {
  const game = await loadMap(id);
  const { level, physics } = game;
  t.after(() => physics.world.free());
  assert.equal(level.spawns.ffa.length, MAPS[id].ffa ? 16 : 0);
  for (const side of [0, 1]) {
    const starts = level.spawns[side];
    assert.equal(starts.length, 8);
    game.bots = starts.map(pad => ({ team: side, position: pad.pos, stats: { deaths: 0 }, game }));
    game.mode = { key: 'tdm', teams: true };
    const routes = game.bots.map(deploymentRoute);
    assert.equal(new Set(routes.slice(0, 3).map(r => r.lane)).size, 3);
    for (const route of routes) {
      assert.equal(Math.sign(route.point.x), side ? 1 : -1);
      const z = route.point.z;
      assert(route.lane === 0 ? Math.abs(z) < 11 : route.lane === 1 ? z < -5 : z > 10);
    }
    const third = game.bots[2];
    third.stats.deaths++;
    assert.notEqual(deploymentRoute(third).lane, routes[2].lane);
    assert.equal(deploymentRoute({ ...third }), null, 'unrostered actor');
    game.mode = { key: 'rotation', teams: true };
    for (const index of [0, 1, 2]) {
      game.mode.control = { index };
      const [lead, second, alternate] = game.bots.map(deploymentRoute);
      assert(!lead && !second);
      assert.equal(alternate.site, index);
      assert.notEqual(alternate.lane, index);
      third.position = new Vector3(-27, 0, 53.5);
      assert.equal(deploymentRoute(third), null, 'fallback spawn outside the home room');
      third.position = starts[2].pos;
    }
    for (const [i, a] of starts.entries()) for (const b of starts.slice(i + 1)) {
      const gap = a.pos.distanceTo(b.pos);
      const margin = Math.SQRT2 * (spawnJitter(a) + spawnJitter(b));
      assert(gap - margin >= 0.8 && gap + margin <= 8, id + ' squad spacing ' + gap);
      const eye = new Vector3(0, 1.55, 0);
      assert(physics.lineOfSight(a.pos.clone().add(eye), b.pos.clone().add(eye)), id + ' divider within team start');
    }
  }
  let lowest = Infinity, turned = 0, samples = 0;
  const dir = new Vector3(), eye = new Vector3();
  for (const pad of Object.values(level.spawns).flat()) {
    const r = spawnJitter(pad);
    for (const x of [-r, 0, r]) for (const z of [-r, 0, r]) {
      const pos = pad.pos.clone().add(new Vector3(x,0,z));
      const yaw = spawnView(physics, pos, pad.yaw);
      if (yaw !== pad.yaw) turned++;
      eye.copy(pos).y += 1.62;
      const hit = physics.raycast(eye, dir.set(-Math.sin(yaw), 0, -Math.cos(yaw)), 6);
      lowest = Math.min(lowest, hit?.distance ?? 6);
      samples++;
    }
  }
  t.diagnostic(`${turned}/${samples} turns, shortest open view ${lowest.toFixed(2)} m`);
  assert(lowest >= 3, 'Facing nearby wall at ' + lowest + ' m');
});


test('FFA rejects unsupported maps before changing the roster', () => {
  for (const id of Object.keys(MAPS)) if (!MAPS[id].ffa) {
    const g = { mapId: id, mode: { key: 'tdm' } };
    assert.throws(() => new Match(g).start('ffa'), /solo starts/);
    assert.equal(g.mode.key, 'tdm');
  }
});

test('solo spawns respect distance after jitter and navigation projection', t => {
  const pad = x => ({ pos: new Vector3(x, 0, 0), yaw: 0, jitter: 0.5 });
  const actor = { isPlayer: true };
  const other = { alive: true, position: new Vector3(), eye: new Vector3(0, 1.6, 0) };
  const g = {
    actors: [actor, other], time: 1, physics: { lineOfSight: () => false }, mode: { key: 'ffa', teams: false },
    level: { spawns: { ffa: [pad(FFA_MIN_DISTANCE)] } },
  };
  const match = new Match(g);
  const random = t.mock.method(Math, 'random', () => 0);
  assert.equal(match.pickSpawn(actor), null, 'inward jitter must not violate the radius');
  random.mock.mockImplementation(() => .9);
  assert(match.pickSpawn(actor).pos.x > FFA_MIN_DISTANCE);
  actor.isPlayer = false;
  g.nav = { closest: p => p.clone().setX(FFA_MIN_DISTANCE - .5) };
  assert.equal(match.pickSpawn(actor), null, 'projected position was too close');
  other.alive = false;
  assert(match.pickSpawn(actor));
});

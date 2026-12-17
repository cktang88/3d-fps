// node --test tools/qa/spawn_zones.test.mjs
// Each team's spawn room is closed to the other team: the player stops at its
// edge, and bots plan and walk around it, while every lane, objective and
// patrol route outside stays open to both sides.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { entrances } from '../../src/game/bots/Deployment.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { rotationSites } from '../../src/game/Rotation.js';
import { claimSpawnZones, closedZones, enemyZone, fenceMove, spawnRooms } from '../../src/world/SpawnZones.js';
import { loadMap } from './depot_fixture.mjs';

const MAPS = ['depot', 'caldera', 'saffron', 'orchard', 'keel', 'tideway'];
const fmt = p => [p.x, p.y, p.z].map(x => +x.toFixed(2)).join(',');
const inBox = (zone, p, margin = 0) => p.x > zone.min.x - margin && p.x < zone.max.x + margin
  && p.z > zone.min.z - margin && p.z < zone.max.z + margin && p.y >= zone.min.y && p.y <= zone.max.y;

test('fenceMove stops at the edge, keeps motion along it and never pushes deeper', () => {
  const zone = { team: 1, side: 1, min: new Vector3(0, -1, 0), max: new Vector3(4, 3, 4) };
  const r = 0.4;
  // Straight in from the west stops a radius short of the wall.
  let p = new Vector3(-1, 0, 2), m = { x: 1, y: 0, z: 0 };
  assert.deepEqual(fenceMove([zone], 0, p, m, r), { x: -1, z: 0 });
  assert.ok(Math.abs(p.x + m.x - (-r)) < 1e-9);
  // A diagonal keeps its slide along the face.
  p = new Vector3(-r, 0, 2); m = { x: 0.3, y: 0, z: 0.25 };
  fenceMove([zone], 0, p, m, r);
  assert.ok(Math.abs(m.x) < 1e-9 && Math.abs(m.z - 0.25) < 1e-9);
  // Its owners and other floors pass.
  m = { x: 1, y: 0, z: 0 };
  assert.equal(fenceMove([zone], 1, new Vector3(-1, 0, 2), m, r), null);
  assert.equal(fenceMove([zone], 0, new Vector3(-1, 3.5, 2), m, r), null);
  assert.equal(m.x, 1);
  // Inside already: moving out is allowed, deeper is not, and nothing jumps.
  p = new Vector3(0.5, 0, 2);
  m = { x: -0.1, y: 0, z: 0.1 };
  fenceMove([zone], 0, p, m, r);
  assert.deepEqual([m.x, m.z], [-0.1, 0.1]);
  m = { x: 0.1, y: 0, z: 0.1 };
  fenceMove([zone], 0, p, m, r);
  assert.deepEqual([m.x, m.z], [0, 0.1]);
  // The corner holds from both sides.
  p = new Vector3(-0.5, 0, -0.5);
  m = { x: 0.2, y: 0, z: 0.21 };
  fenceMove([zone], 0, p, m, r);
  assert.ok(!inBox(zone, new Vector3(p.x + m.x, 0, p.z + m.z), r - 1e-9));
});

test('rooms are open between free-for-all players and follow swapped starts', () => {
  const pads = x => [{ pos: new Vector3(x, 0, 0) }];
  const level = { spawns: { 0: pads(-38), 1: pads(38), ffa: [] }, spawnZones: spawnRooms('caldera', { 0: pads(-38), 1: pads(38) }) };
  claimSpawnZones(level);
  assert.deepEqual(level.spawnZones.map(z => z.team), [0, 1]);
  [level.spawns[0], level.spawns[1]] = [level.spawns[1], level.spawns[0]];
  claimSpawnZones(level);
  assert.deepEqual(level.spawnZones.map(z => z.team), [1, 0]);
  assert.equal(closedZones({ level, mode: { teams: false } }).length, 0);
  assert.equal(enemyZone(closedZones({ level, mode: { teams: true } }), 0, new Vector3(-38, 0, 0)), level.spawnZones[0]);
});

for (const mapId of MAPS) {
  test(mapId + ': enemies stay out of each spawn room and every route outside stays open', async (t) => {
    const game = await loadMap(mapId);
    try {
      const { level, nav } = game;
      game.mode = { teams: true };
      claimSpawnZones(level);
      nav.updateTeamFilters();
      const zones = level.spawnZones;
      assert.equal(zones.length, 2);

      // Every start is in its own room, and nothing either side needs is in one.
      for (const team of [0, 1]) {
        for (const pad of level.spawns[team]) {
          assert.ok(inBox(zones[team], pad.pos, -MOVE.radius), `${team} pad ${fmt(pad.pos)} outside its room`);
        }
        assert.equal(zones[team].team, team);
      }
      // A solo start in a room serves only its owners: Match.pickSpawn never
      // offers a team an alternate start within 14 m of the enemy's.
      for (const zone of zones) {
        for (const { pos } of level.spawns.ffa.filter(s => inBox(zone, s.pos, 1.5))) {
          assert.ok(level.spawns[zone.team].some(pad => pad.pos.distanceTo(pos) < 14), `solo start ${fmt(pos)} is open to the enemy`);
        }
      }
      const needed = [
        ...(entrances[mapId] ?? []).flat().map(([x, z]) => ['lane entrance', nav.closest(new Vector3(x, 0, z))]),
        ...rotationSites(mapId).map(s => ['objective', s.center]),
      ];
      for (const [what, p] of needed) {
        for (const zone of zones) assert.ok(!inBox(zone, p, 1.5), `${what} ${fmt(p)} is inside a spawn room`);
      }
      for (const site of rotationSites(mapId)) {
        for (const zone of zones) {
          const dx = Math.max(zone.min.x - site.center.x, 0, site.center.x - zone.max.x);
          const dz = Math.max(zone.min.z - site.center.z, 0, site.center.z - zone.max.z);
          assert.ok(Math.hypot(dx, dz) > site.radius + 2, site.name + ' overlaps a spawn room');
        }
      }

      // Enemy floor reaches at most a threshold into the room.
      for (const zone of zones) {
        const enemy = nav.filters[nav.teamFilter(1 - zone.team)];
        let deepest = 0;
        for (let x = zone.min.x; x <= zone.max.x; x += 0.1) {
          for (let z = zone.min.z; z <= zone.max.z; z += 0.1) {
            const p = new Vector3(x, level.spawns[zone.team][0].pos.y, z);
            const hit = nav.query.findClosestPoint(p, { halfExtents: { x: 0.02, y: 0.8, z: 0.02 }, filter: enemy });
            if (!hit.success || !hit.polyRef || Math.hypot(hit.point.x - x, hit.point.z - z) > 0.01) continue;
            deepest = Math.max(deepest, Math.min(x - zone.min.x, zone.max.x - x, z - zone.min.z, zone.max.z - z));
          }
        }
        t.diagnostic(`room ${zone.side}: enemy floor reaches ${deepest.toFixed(2)} m inside`);
        assert.ok(deepest < 0.5, `enemy floor ${deepest.toFixed(2)} m inside room ${zone.side}`);
      }

      // Both teams still reach every lane, objective and open patrol point.
      for (const team of [0, 1]) {
        const filter = nav.filters[nav.teamFilter(team)];
        const from = nav.query.findNearestPoly(level.spawns[team][0].pos, { halfExtents: { x: 0.5, y: 0.6, z: 0.5 }, filter });
        assert.ok(from.success && from.nearestRef, `team ${team} start is off its floor`);
        const goals = [...needed.map(([, p]) => p), ...level.patrolPoints.filter(p => !enemyZone(zones, team, p))];
        for (const goal of goals) {
          const to = nav.query.findNearestPoly(goal, { halfExtents: { x: 0.5, y: 0.6, z: 0.5 }, filter });
          if (!to.nearestRef) {
            // A point on floor closed by a doorway polygon has to be next to the room.
            const unfiltered = nav.query.findNearestPoly(goal, { halfExtents: { x: 0.5, y: 0.6, z: 0.5 } });
            assert.ok(!unfiltered.nearestRef || enemyZone(zones, team, goal, 3), `team ${team} cannot stand at ${fmt(goal)}`);
            continue;
          }
          const { success, polys } = nav.query.findPath(from.nearestRef, to.nearestRef, from.nearestPoint, to.nearestPoint, { filter });
          try {
            assert.ok(success && polys.size && polys.get(polys.size - 1) === to.nearestRef, `team ${team} cannot reach ${fmt(goal)}`);
          } finally { polys.destroy(); }
        }
      }

      // A bot sent into the enemy room waits at its door.
      for (const zone of zones) {
        const team = 1 - zone.team;
        const target = level.spawns[zone.team][3].pos;
        const outside = needed.filter(([what]) => what === 'lane entrance').map(([, p]) => p)
          .sort((a, b) => a.distanceToSquared(target) - b.distanceToSquared(target))[0];
        const agent = nav.addAgent(outside);
        agent.queryFilterType = nav.teamFilter(team);
        assert.ok(nav.requestMove(agent, target));
        let closest = Infinity;
        for (let i = 0; i < 30 * 25; i++) {
          nav.update(1 / 30);
          const p = new Vector3().copy(agent.position());
          assert.ok(!inBox(zone, p, -0.35), `team ${team} bot walked to ${fmt(p)} in room ${zone.side}`);
          closest = Math.min(closest, p.distanceTo(target));
        }
        nav.removeAgent(agent);
        t.diagnostic(`bot of team ${team} held ${closest.toFixed(1)} m from the room's start`);
      }

      // The player is stopped by the same edge.
      const player = game.player = new Player(game);
      player.team = 1;
      const room = zones[0];
      const door = level.spawns[0][3].pos;
      const outside = nav.closest(new Vector3(room.max.x + 6, door.y, (room.min.z + room.max.z) / 2));
      // Head for the far end of the room along the nearest route a bot would take.
      const path = nav.query.computePath(outside, door).path.map(p => new Vector3(p.x, p.y, p.z));
      player.spawn(outside, 0);
      const dt = 1 / 60;
      let index = 1, deepest = -Infinity;
      for (let i = 0; i < 60 * 20 && index < path.length; i++) {
        const p = player.position, aim = path[index];
        if (Math.hypot(aim.x - p.x, aim.z - p.z) < 0.4) { index++; continue; }
        player.yaw = Math.atan2(-(aim.x - p.x), -(aim.z - p.z));
        player.update(dt, { moveX: 0, moveY: 1, sprint: true });
        game.physics.step(dt);
        deepest = Math.max(deepest, Math.min(p.x - room.min.x, room.max.x - p.x, p.z - room.min.z, room.max.z - p.z) + MOVE.radius);
      }
      assert.ok(deepest <= 1e-6, `player reached ${deepest.toFixed(3)} m into the room at ${fmt(player.position)}`);
      assert.ok(deepest > -0.1, `player never reached the room (${deepest.toFixed(2)} m short)`);
      assert.ok(player.time - player.fencedAt < 0.8, 'the HUD was not told why the player stopped');
      assert.ok(player.closedAt(door) && !player.closedAt(outside));
      game.mode.teams = false;
      assert.ok(!player.closedAt(door));
    } finally {
      game.physics.world.free();
    }
  });
}

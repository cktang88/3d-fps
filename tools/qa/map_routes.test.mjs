// Generate plans and check playability with node tools/qa/map_routes.test.mjs --write [mapId].
// Normal test runs also check for stale navigation, visibility and diagram files.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { floodFillPruneNavMesh, getNavMeshPositionsAndIndices } from '@recast-navigation/core';
import { G, groups } from '../../src/core/Physics.js';
import { Match } from '../../src/game/Match.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { PVS_GRID, pvsTargets } from '../../src/render/Pvs.js';
import { loadMap } from './depot_fixture.mjs';
import { drawPlan } from './map_plan.mjs';

// Authored waypoints [x, z, elevation] give each route an identity. Every
// connecting line on the plan comes from the live Detour pathfinder.
const maps = {
  caldera: { halfWidth: 42, halfDepth: 26, crossover: [[0, -21], [0, -14], [0, 0], [0, 14], [0, 20]], lanes: [
    ['North ravine', [-23, -21], [0, -21], [23, -21]],
    ['High gallery', [-21, -10], [0, -10, 3.6], [21, -10]],
    ['Turbine hall', [-18, 0], [0, 0], [18, 0]],
    ['Boiler tunnel', [-21, 20], [0, 20], [21, 20]],
  ] },
  saffron: { halfWidth: 42, halfDepth: 31, crossover: [[0, -22, 2.8], [0, -13.1], [0, 0], [0, 21]], lanes: [
    ['Cistern walk', [-22, -22], [0, -22, 2.8], [22, -22]],
    ['Fountain court', [-22, 0], [0, 0], [22, 0]],
    ['Silk souk', [-19, 21], [0, 21], [19, 21]],
  ] },
  tideway: { halfWidth: 41, halfDepth: 26, crossover: [[0, -24], [0, -20], [0, -14], [0, 0], [0, 18]], lanes: [
    ['Promenade', [-21, -20], [-9, -20, 3], [0, -18.45, 3], [9, -20, 3], [21, -20]],
    ['Quayside', [-24, -15], [-12, -14], [0, -14], [12, -14], [24, -15]],
    ['Concourse', [-16, 0], [-10, 0], [0, 0], [10, 0], [16, 0]],
    ['Tram lane', [-23, 18], [-10, 18], [0, 18], [10, 18], [23, 18]],
  ] },
};

const fmt = p => [p.x, p.y, p.z].map(x => +x.toFixed(2)).join(',');
const length = path => path.reduce((n, p, i) => n + (i ? p.distanceTo(path[i - 1]) : 0), 0);
const offsets = [-0.75, 0, 0.75];

function nearest(query, p) {
  const n = query.findNearestPoly(p, { halfExtents: { x: 0.5, y: 0.6, z: 0.5 } });
  assert(n.success && n.nearestRef && p.distanceTo(n.nearestPoint) < 0.5, 'No walkable surface at ' + fmt(p));
  return n;
}

function route(query, stops) {
  const points = stops.map(p => nearest(query, p));
  const path = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const { success, polys } = query.findPath(a.nearestRef, b.nearestRef, a.nearestPoint, b.nearestPoint);
    try {
      const label = fmt(stops[i - 1]) + ' to ' + fmt(stops[i]);
      // A partial path also reports success. Verify both the polygon and endpoint.
      assert(success && polys.size && polys.get(polys.size - 1) === b.nearestRef, 'Disconnected ' + label);
      const r = query.findStraightPath(a.nearestPoint, b.nearestPoint, polys, { straightPathOptions: 2 });
      try {
        assert(r.success && r.straightPathCount, label);
        for (let j = path.length ? 3 : 0; j < r.straightPathCount * 3; j += 3) {
          const arr = r.straightPath;
          path.push(new Vector3(arr.get(j), arr.get(j + 1), arr.get(j + 2)));
        }
        assert(path.at(-1).distanceTo(b.nearestPoint) < 0.05, 'Partial ' + label);
      } finally {
        r.straightPath.destroy();
        r.straightPathFlags.destroy();
        r.straightPathRefs.destroy();
      }
    } finally { polys.destroy(); }
  }
  return path;
}

// Replay movement through Rapier. A connected navmesh alone misses solid
// decoration crossing a doorway, or a ramp with an impassable landing lip.
function walk(game, name, path) {
  const player = game.player ??= new Player(game);
  player.spawn(path[0], 0);
  const dt = 1 / 60;
  let index = 1;
  for (let i = 0; i < 60 * 45; i++) {
    const p = player.position;
    while (index < path.length && Math.hypot(path[index].x - p.x, path[index].z - p.z) < 0.36) {
      assert(Math.abs(path[index].y - p.y) < 0.85, name + ' wrong floor at ' + fmt(p));
      index++;
    }
    if (index === path.length) return;
    const target = path[index];
    player.yaw = Math.atan2(p.x - target.x, p.z - target.z);
    player.update(dt, { moveX: 0, moveY: 1 });
    game.physics.step(dt);
  }
  assert.fail(name + ' blocked at ' + fmt(player.position) + ' approaching ' + fmt(path[index]));
}

// Independent of the navigation input, sample every playable storey with
// the standing player body. A disconnected room is a failure even if none
// of our route waypoints are inside it. Check stair pitches separately.
function floorCoverage(t, { physics: ph, nav, level }, { halfWidth, halfDepth }) {
  const step = 0.4, nx = Math.floor(halfWidth / step), nz = Math.floor(halfDepth / step);
  const stride = nx * 2 + 3; // extra empty columns prevent east/west wraparound
  const center = new Vector3(), down = new Vector3(0, -1, 0), rotation = { x: 0, y: 0, z: 0, w: 1 };
  const mask = groups(0xffff, G.WORLD);
  const body = new ph.R.Capsule(MOVE.standHeight / 2 - MOVE.radius, MOVE.radius);
  const options = { halfExtents: { x: 1.5, y: 0.55, z: 1.5 } };
  const stairs = level.footSurfaces.filter(s => s.steps);
  for (const y of new Set([0, ...stairs.map(s => s.y + s.rise)])) {
    let furthest = 0;
    const cells = new Map();
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
      const p = new Vector3(i * step, y + 0.18, j * step);
      const floor = ph.raycast(p, down, 0.35, G.WORLD);
      if (!floor || Math.abs(floor.point.y - y) > 0.04 || floor.normal.y < 0.9) continue;
      p.y = floor.point.y;
      // A trimesh is a shell. A capsule inserted entirely inside a closed
      // stair wedge misses its triangles. Keep underpasses on open stairs.
      if (stairs.some(s => {
        const dx = p.x - s.x, dz = p.z - s.z, along = dx * s.dx + dz * s.dz;
        return !s.lip && s.y === y && along >= 0 && along <= s.run && Math.abs(dx * s.dz - dz * s.dx) <= s.width / 2;
      })) continue;
      center.copy(p).y += MOVE.standHeight / 2 + 0.02;
      if (ph.world.intersectionWithShape(center, rotation, body, undefined, mask)) continue;
      const n = nav.query.findNearestPoly(p, options);
      const d = n.nearestRef ? p.distanceTo(n.nearestPoint) : Infinity;
      // Small recesses at the perimeter can accommodate a standing player
      // even when Detour has eroded the floor near the two adjacent walls.
      assert(d < 1.3, 'No nearby route to control at ' + fmt(p));
      furthest = Math.max(furthest, d);
      cells.set(i + j * stride, p);
    }
    assert(cells.size > 0, 'No playable floor at ' + y);
    t.diagnostic(cells.size + ' standing points at ' + y + ' m, max distance to connected mesh ' + furthest.toFixed(2) + ' m');
    const queue = [cells.keys().next().value];
    while (queue.length) {
      const k = queue.pop();
      if (cells.delete(k)) queue.push(k - 1, k + 1, k - stride, k + stride);
    }
    if (cells.size) assert.fail('Disconnected floor near ' + fmt(cells.values().next().value));
  }
}

function spawnChecks(game, triangles, halfWidth, lanes) {
  const { physics: ph, nav: { query }, level: { spawns } } = game;
  const errors = [];
  const height = MOVE.standHeight;
  const hull = new ph.R.RoundCuboid(0.75, height / 2 - MOVE.radius, 0.75, MOVE.radius);
  const rotation = { x: 0, y: 0, z: 0, w: 1 }, down = { x: 0, y: -1, z: 0 };
  const pads = [];
  for (const team of [0, 1, 'ffa']) {
    assert.equal(spawns[team].length, team === 'ffa' ? 16 : 8);
    for (const [i, { pos }] of spawns[team].entries()) {
      const tag = team + '/' + i + ' [' + fmt(pos) + ']';
      const center = pos.clone().setY(pos.y + 0.05 + height / 2);
      ph.world.intersectionsWithShape(center, rotation, hull, other => {
        if (other.contactShape(hull, center, rotation, 0)?.distance < 0) {
          errors.push(tag + ' blocked by ' + fmt(other.translation()));
          return false;
        }
        return true;
      }, undefined, groups(0xffff, G.WORLD));
      const eyes = [];
      for (const dx of offsets) for (const dz of offsets) {
        const p = new Vector3(pos.x + dx, pos.y + 0.18, pos.z + dz);
        const floor = ph.raycast(p, down, 0.35, G.WORLD);
        if (!floor || Math.abs(floor.point.y - pos.y) > 0.045 || floor.normal.y < 0.9) errors.push(tag + ' unsupported at ' + fmt(p));
        p.y = pos.y + 0.05;
        for (const lane of lanes) {
          try { route(query, [p, lane.mid]); } catch (e) { errors.push(tag + ' ' + e.message); break; }
        }
        eyes.push(p.addScaledVector(down, -MOVE.eyeStand));
      }
      pads.push({ team, tag, pos, eyes });
    }
  }
  // Both ends of an opening sightline can be jittered. Check all nine
  // sample points against each other, including the 5 cm eye-to-head
  // offset and the FFA fallback candidates eligible in Match.pickSpawn.
  const head = new Vector3();
  const visible = (u, v) => {
    head.copy(v).y += 0.05;
    return ph.lineOfSight(head, u);
  };
  for (const [i, a] of pads.entries()) for (const b of pads.slice(i + 1)) {
    if (a.team === b.team && a.team !== 'ffa') continue;
    if (a.team !== 'ffa' && b.team === 'ffa' && spawns[a.team].some(s => s.pos.distanceTo(b.pos) < 14)) continue;
    if (a.eyes.some(u => b.eyes.some(v => ph.lineOfSight(u, v) || visible(u, v) || visible(v, u)))) {
      errors.push(a.tag + ' sees ' + b.tag);
    }
  }
  // Scan the vertices and centroids of every reachable triangle on every floor.
  const vertices = new Map();
  const points = triangles.map(([a, b, c]) => {
    for (const p of [a, b, c]) vertices.set(p.toArray().join(','), p);
    return a.clone().add(b).add(c).multiplyScalar(1 / 3);
  });
  points.push(...vertices.values());
  const eye = new Vector3();
  for (const pad of pads.filter(p => p.team !== 'ffa')) {
    let far = halfWidth, source;
    for (const p of points) {
      eye.copy(p).y += MOVE.eyeStand;
      for (const v of pad.eyes) {
        if (v.distanceToSquared(eye) <= far * far || !ph.lineOfSight(eye, v)) continue;
        far = v.distanceTo(eye);
        source = p;
      }
    }
    if (source) errors.push(pad.tag + ' visible from ' + fmt(source) + ' at ' + far.toFixed(1) + 'm');
  }
  assert.equal(errors.length, 0, [...new Set(errors)].join('\n'));
}

async function checkAssets({ nav, level, mapId }) {
  const asset = name => readFile(new URL('../../public/assets/' + name, import.meta.url));
  const meta = JSON.parse(await asset('nav/' + mapId + '.json'));
  assert.equal(meta.hash, nav.inputHash(), 'stale nav hash');
  assert((await asset('nav/' + mapId + '.bin')).equals(nav.exportBaked().bin), 'stale nav binary');
  consolidateStaticShadows(level.group);
  level.prepareDrawRanges();
  const { targets, hash } = pvsTargets(level);
  const pvs = JSON.parse(await asset('pvs/' + mapId + '.json'));
  assert.equal(pvs.hash, hash, 'stale visibility data');
  assert.equal(pvs.targets, targets.length);
  assert.deepEqual(pvs.grid, PVS_GRID);
  assert.equal(pvs.cellRow.length, PVS_GRID.nx * PVS_GRID.ny * PVS_GRID.nz);
  const rows = Buffer.from(pvs.rows, 'base64').length / Math.ceil(targets.length / 8);
  assert(Number.isInteger(rows) && rows > 0);
  assert(pvs.cellRow.every(i => Number.isInteger(i) && i >= -1 && i < rows));
}

const write = process.argv.includes('--write');
const only = process.argv.find(key => Object.hasOwn(maps, key));
for (const [id, map] of Object.entries(maps)) {
  if (only && only !== id) continue;
  test(id + ' routes, spawns and overhead plan', async t => {
    const game = await loadMap(id);
    const { nav, level } = game, { query } = nav;
    t.after(() => game.physics.world.free());
    if (!write) await t.test('shipping bakes match geometry', () => checkAssets(game));
    // The surrounding terrain is only scenery. Prune disconnected triangles
    // on this test copy AFTER comparing the shipped binary.
    const control = new Match(game).beginControl();
    const center = control.center;
    assert(center.equals(new Vector3()) && control.radius === 6, 'Control geometry differs from map overlay');
    floodFillPruneNavMesh(nav.navMesh, [nearest(query, center).nearestRef]);
    const [vertices, indices] = getNavMeshPositionsAndIndices(nav.navMesh, 0xffff);
    const triangles = [];
    for (let i = 0; i < indices.length; i += 3) {
      triangles.push(indices.slice(i, i + 3).map(j => new Vector3().fromArray(vertices, j * 3)));
    }
    assert(triangles.some(tri => tri.every(p => p.y > 1.5)), 'no reachable upper floor');
    const lanes = map.lanes.map(([name, ...via]) => {
      const stops = via.map(([x, z, y = 0]) => new Vector3(x, y, z));
      const mid = stops[Math.floor(stops.length / 2)];
      const pad = team => level.spawns[team].map(s => s.pos).sort((a, b) => Math.abs(a.z - mid.z) - Math.abs(b.z - mid.z))[0];
      const endpoints = [pad(0), ...stops, pad(1)];
      const path = route(query, endpoints);
      const reverse = route(query, endpoints.reverse());
      const metres = length(path);
      t.diagnostic(name + ' ' + metres.toFixed(1) + ' m');
      assert(Math.max(metres, length(reverse)) < map.halfWidth * 3, name + ' excessive detour');
      return { name, path, reverse, mid, metres };
    });
    await t.test('spawn clearance, coverage and routes to every lane', () => spawnChecks(game, triangles, map.halfWidth, lanes));
    await t.test('full standing footprint and every staircase', t => {
      floorCoverage(t, game, map);
      for (const s of level.footSurfaces.filter(s => s.steps)) {
        const base = new Vector3(s.x, s.y + 0.05, s.z), dir = new Vector3(s.dx, 0, s.dz);
        const bottom = base.clone().addScaledVector(dir, -0.65);
        const top = base.clone().addScaledVector(dir, s.run + 0.65);
        top.y += s.rise;
        const path = route(query, [bottom, top]);
        assert(length(path) < bottom.distanceTo(top) + 1, 'Detour bypasses stairs at ' + fmt(base));
        walk(game, 'ascending', path);
        walk(game, 'descending', path.reverse());
      }
    });
    await t.test('patrol destinations and doors connect to the objective', () => {
      assert(level.doors.length > 0 && level.patrolPoints.length > 0);
      for (const p of level.patrolPoints) route(query, [p, center]);
      for (const { name, x, z, y0, nx, nz } of level.doors) {
        const points = [-1.1, 1.1].map(t => new Vector3(x + nx * t, y0 + 0.05, z + nz * t));
        route(query, [center, ...points]);
        walk(game, name, points);
        walk(game, name, points.reverse());
      }
      t.diagnostic(level.doors.length + ' doorways crossed both ways, ' + level.patrolPoints.length + ' patrol positions');
    });
    if (id === 'tideway') await t.test('a sprint jump from the promenade cannot escape onto the sea', () => {
      const player = game.player ??= new Player(game);
      for (const sprintDoubleTap of [false, true]) {
        player.spawn(new Vector3(-1.65, 3.055, -18), 0);
        let jumped = false;
        for (let i = 0; i < 125; i++) {
          const jumpPressed = !jumped && player.position.z <= -22.3;
          jumped ||= jumpPressed;
          player.update(1 / 60, { moveX: 0, moveY: i >= 8 ? 1 : 0, sprint: true,
            sprintPressed: i === 8, sprintDoubleTap, jumpPressed, jumpHeld: jumped });
          game.physics.step(1 / 60);
          assert(player.position.z > -25.85, 'Off the quay at ' + fmt(player.position));
        }
        assert(jumped, 'Did not reach the edge of the deck');
        player.yaw = Math.PI;
        for (let i = 0; i < 60; i++) {
          player.update(1 / 60, { moveX: 0, moveY: 1 });
          game.physics.step(1 / 60);
        }
        assert(player.grounded && player.position.z > -22, 'Trapped beside the seawall at ' + fmt(player.position));
      }
    });
    for (const lane of lanes) await t.test(lane.name + ' player crossing in both directions', () => {
      walk(game, lane.name, lane.path);
      walk(game, lane.name, lane.reverse);
    });
    const stops = map.crossover.map(([x, z, y = 0]) => new Vector3(x, y, z));
    const crossover = route(query, stops);
    await t.test('cross the lanes and control point both ways', () => {
      assert(length(crossover) < 75, 'crossover detours past main lanes');
      assert(crossover.some(p => control.contains(p)), 'crossing misses the scoring area');
      walk(game, 'north to south', crossover);
      walk(game, 'south to north', route(query, stops.reverse()));
    });
    const file = new URL('../../docs/maps/' + id + '.svg', import.meta.url);
    const plan = drawPlan(game, triangles, lanes, crossover);
    if (write) await writeFile(file, plan);
    else assert(plan === await readFile(file, 'utf8'), 'Run node tools/qa/map_routes.test.mjs --write ' + id);
  });
}

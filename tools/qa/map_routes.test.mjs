// Generate plans and check playability with node tools/qa/map_routes.test.mjs --write [mapId].
// Normal test runs also check for stale navigation, visibility and diagram files.
// Add --all-starts to replay the player controller from every home pad to every rotating site.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { floodFillPruneNavMesh, getNavMeshPositionsAndIndices } from '@recast-navigation/core';
import { G, groups } from '../../src/core/Physics.js';
import { spawnJitter } from '../../src/game/SpawnView.js';
import { Match } from '../../src/game/Match.js';
import { rotationSites, selectSite } from '../../src/game/Rotation.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { PVS_GRID, pvsTargets } from '../../src/render/Pvs.js';
import { loadMap } from './depot_fixture.mjs';
import { drawPlan } from './map_plan.mjs';
import { cameraPose } from '../../src/world/MapViews.js';
import scaleViews from './scale_views.json' with { type: 'json' };

// Authored waypoints [x, z, elevation] give each route an identity. Every
// connecting line on the plan comes from the live Detour pathfinder.
const maps = {
  caldera: { halfWidth: 42, halfDepth: 36, landings: [[-16,1.8,-10],[16,1.8,-10]], crossover: [[0, -21], [-9, -14], [0, -7.86], [0, 0], [10, 7.85], [0, 14], [0, 20]], lanes: [
    ['Cold Run', [-23, -21], [-16, -23], [0, -21], [16, -33], [23, -21]],
    ['High gallery', [-21, -10], [0, -10, 3.6], [21, -10]],
    ['Turbine hall', [-18, 0], [0, 0], [18, 0]],
    ['Boiler tunnel', [-25, 20], [-17, 29], [0, 20], [3.1, 20], [21, 20]],
  ] },
  saffron: { halfWidth: 42, halfDepth: 31, landings: [[-12,2.8*12/17,-22],[12,2.8*12/17,-22]], crossover: [[0, -22, 2.8], [0, -13.1], [0, 0], [0, 21]], lanes: [
    ['Cistern walk', [-21, -23.6], [-3.4, -22, 2.8], [0, -22, 2.8], [22, -21]],
    ['Fountain court', [-21, 2.4], [0, 0], [21, -2.4]],
    ['Silk souk', [-19, 21], [0, 21], [2.6, 21], [19, 21]],
  ] },
  tideway: { halfWidth: 41, halfDepth: 26, crossover: [[0, -24], [0, -20], [0, -14], [3.1, -10], [0, 0], [-3.1, 10], [-3.8, 12.2], [-4, 17.8], [0, 18]], lanes: [
    ['Promenade', [-21, -20], [-9, -20, 3], [0, -18.45, 3], [9, -20, 3], [21, -20]],
    ['Quayside', [-20, -6.4], [-15.6, -10], [-12, -12.3], [0, -14], [12, -14], [18.9, -16.5], [22, -20.1], [27, -19.4]],
    ['Concourse', [-20, 5.9], [-11.7, -3.05], [0, 0], [11.7, 3.05], [20, -5.9]],
    ['Tram lane', [-23, 21], [-18, 24.2], [-5, 24.2], [0, 18], [10, 18], [23, 18]],
  ] },
  orchard: { halfWidth: 33, halfDepth: 32, landings: [[-14.5,1.5,-13],[14.5,1.5,-13]], crossover: [[0, -13, 3], [0, 0], [-10.75, 6.5], [-10.75, 9.5], [0, 15]],
    circuits: [
      ['Outer estate', 173, [-21, -13], [0, -13, 3], [21, -13], [21.5, 0], [21.5, 12],
        [19, 17], [17, 24.5], [12, 28], [7, 25], [6.85, 18.2], [0, 15], [-18, 15], [-21.5, 12], [-21.5, 0]],
      ['Press court', 35, [0, -3.9], [2.1, -1.89], [5.4, 0.45], [5.3, 2.95], [1.4, 4.15],
        [-1.35, 5.5], [-2.71, 1.4], [-5, -0.6], [-3.4, -2.9]],
    ],
    lanes: [
      ['Cellar loft', [-21, -13], [-2, -13, 3], [21, -13]],
      ['Wine court', [-15.7, 1.73], [0, 0], [15.7, -1.73]],
      ['Vine arbour', [-24, 14.6], [-18, 15], [-12, 15], [-8, 15], [-4, 15], [4.5, 15.7],
        [6.85, 18.2], [7, 25], [12, 28], [17, 24.5], [19, 17]],
    ],
  },
  keel: { halfWidth: 45, halfDepth: 34, landings: [[-15.25,1.7,-21],[15.25,1.7,-21],[-9.12,1.7,-13.85]], crossover: [[0, -27], [2.6, -21], [1.6, -8.5], [0, 0], [-1.6, 8.5], [-8.4, 14], [-5, 21], [-2.6, 22], [0, 29]], lanes: [
    ['Ice ridge', [-27.6, -23], [-26.3, -28], [-22.2, -27.8], [-20.8, -21], [-6, -23, 3.4], [0, -21, 3.4], [6, -19, 3.4], [24, -21]],
    ['Rib yard', [-21, -5.9], [-10.8, -5.8], [0, 0], [10.8, 5.8], [21, 5.9]],
    ['Machine hall', [-24, 22], [-10, 25], [-2.6, 22], [9, 19.8], [16.1, 22], [16.7, 28.2], [23.4, 28.2], [24, 22]],
  ] },
};

const fmt = p => [p.x, p.y, p.z].map(x => +x.toFixed(2)).join(',');
const length = path => path.reduce((n, p, i) => n + (i ? p.distanceTo(path[i - 1]) : 0), 0);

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
// Highest kerb or ramp lip a standing player steps over between two
// samples, well inside the controller's autostep (MOVE.stepHeight).
const LINK_RISE = 0.3;

// The sealed triangular shop has enough space for a member of staff.
// Require a continuous physical boundary before treating any point as
// staff-only. Every point on the wall lies within half a grid diagonal
// of a sample. Shrink the probe by that much, so a passing ball proves
// that even between samples a player's radius would touch a solid.
function lockedInterior(ph, { name, floor, ceiling, corners }, omit) {
  assert.equal(corners.length, 3);
  assert(ceiling - floor > MOVE.standHeight);
  const step = 0.2, ball = new ph.R.Ball(MOVE.radius - step * Math.SQRT1_2);
  const q = { x: 0, y: 0, z: 0, w: 1 }, mask = groups(0xffff, G.WORLD);
  const solid = col => {
    const data = ph.dataOf(col);
    return col.handle !== omit && !data?.clip && !data?.glass && !col.isSensor() && col.parent()?.isFixed();
  };
  const edges = corners.map(([x, z], i) => {
    const [u, v] = corners[(i + 1) % 3], dx = u - x, dz = v - z;
    const [a, b] = corners[(i + 2) % 3];
    const side = (px, pz) => dx * (pz - z) - dz * (px - x);
    const sign = Math.sign(side(a, b));
    assert(sign, name + ' has a degenerate perimeter');
    const cols = Math.ceil(Math.hypot(dx, dz) / step), rows = Math.ceil((ceiling - floor) / step);
    for (let j = 0; j <= cols; j++) for (let k = 0; k <= rows; k++) {
      const p = new Vector3(x + dx * j / cols, floor + (ceiling - floor) * k / rows, z + dz * j / cols);
      const hit = ph.world.intersectionWithShape(p, q, ball, undefined, mask, undefined, undefined, solid);
      assert(hit, name + ' has an open boundary at ' + fmt(p));
    }
    return p => sign * side(p.x, p.z) > 0;
  });
  return p => edges.every(inside => inside(p));
}

function floorCoverage(t, game, { halfWidth, halfDepth, landings=[] }) {
  const {physics:ph, nav, level}=game;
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
    const locked = (level.lockedFloors ?? []).filter(room => room.floor === y).map(room => lockedInterior(ph, room));
    const staff = new Map();
    // Kerbs, raised stops and their ramps join stretches of this storey: a
    // standing player walks over them, so they link cells without being
    // floor of this storey themselves.
    const links = new Map();
    const standsOver = (q) => {
      for (const lift of [0.02, LINK_RISE]) {
        center.copy(q).y += MOVE.standHeight / 2 + lift;
        if (!ph.world.intersectionWithShape(center, rotation, body, undefined, mask)) return true;
      }
      return false;
    };
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
      const p = new Vector3(i * step, y + 0.18, j * step);
      const floor = ph.raycast(p, down, 0.35, G.WORLD);
      if (!floor || Math.abs(floor.point.y - y) > 0.04 || floor.normal.y < 0.9) {
        const raised = ph.raycast(p.set(i * step, y + 0.5, j * step), down, 0.5, G.WORLD);
        if (!raised || raised.normal.y < 0.8 || raised.point.y - y > LINK_RISE || raised.point.y - y <= 0.04) continue;
        if (standsOver(raised.point)) links.set(i + j * stride, raised.point.y);
        continue;
      }
      // The press head is within 40 mm of the rest on the two
      // opposite stairs. Check the fixture, then leave it out of the
      // flood through the 1.5 m floor. The approach still needs a route.
      if (floor.data?.fixture === 'winepress') {
        assert.equal(floor.data.surface, 'wood');
        assert(Math.hypot(p.x-4,p.z-5) <= .832 && Math.abs(floor.point.y-1.46)<.001);
        continue;
      }
      p.y = floor.point.y;
      // A trimesh is a shell. A capsule inserted entirely inside a closed
      // stair wedge misses its triangles. Keep underpasses on open stairs.
      if (stairs.some(s => {
        const dx = p.x - s.x, dz = p.z - s.z, along = dx * s.dx + dz * s.dz;
        return !s.lip && s.y === y && along >= 0 && along <= s.run && Math.abs(dx * s.dz - dz * s.dx) <= s.width / 2;
      })) continue;
      center.copy(p).y += MOVE.standHeight / 2 + 0.02;
      if (ph.world.intersectionWithShape(center, rotation, body, undefined, mask)) {
        // Hard against a kerb face the body only clears it once stepped up.
        if (standsOver(p)) links.set(i + j * stride, p.y);
        continue;
      }
      const n = nav.query.findNearestPoly(p, options);
      if (locked.some(inside => inside(p))) {
        assert(!n.nearestRef || !locked.some(inside => inside(n.nearestPoint)), 'Navigation enters locked shop at ' + fmt(p));
        staff.set(i + j * stride, p);
        continue;
      }
      const d = n.nearestRef ? p.distanceTo(n.nearestPoint) : Infinity;
      // Small recesses at the perimeter can accommodate a standing player
      // even when Detour has eroded the floor near the two adjacent walls.
      assert(d < 1.3, 'No nearby route to control at ' + fmt(p));
      furthest = Math.max(furthest, d);
      cells.set(i + j * stride, p);
    }
    assert(cells.size > 0, 'No playable floor at ' + y);
    t.diagnostic(cells.size + ' standing points at ' + y + ' m, max distance to connected mesh ' + furthest.toFixed(2) + ' m');
    const height = (k) => cells.get(k)?.y ?? links.get(k);
    for (const [k, p] of staff) for (const n of [k - 1, k + 1, k - stride, k + stride]) {
      assert(height(n) === undefined, 'Public floor connects to locked shop at ' + fmt(p));
    }
    if (staff.size) t.diagnostic(staff.size + ' standing points inside sealed staff space at ' + y + ' m');
    const seen = new Set();
    // Two landings at one height can connect by another deck. Flood
    // each one from its own centre and walk the connecting path, including
    // the ramps. Every other grid cell must be reachable from a seed.
    const anchors = landings.filter(p=>p[1]===y).map(([x,,z])=>{
      const k=Math.round(x/step)+stride*Math.round(z/step);
      assert(cells.has(k), 'No landing under '+[x,y,z]);
      return k;
    });
    if(anchors.length>1) {
      const path=route(nav.query,anchors.map(k=>cells.get(k)));
      walk(game,'cross from landing',path);
      walk(game,'return to landing',path.reverse());
    }
    const queue = anchors.length ? anchors : [cells.keys().next().value];
    while (queue.length) {
      const k = queue.pop();
      if (seen.has(k)) continue;
      seen.add(k);
      const h = height(k);
      cells.delete(k);
      for (const n of [k - 1, k + 1, k - stride, k + stride]) {
        const hn = height(n);
        if (hn !== undefined && !seen.has(n) && Math.abs(hn - h) <= LINK_RISE) queue.push(n);
      }
    }
    if (cells.size) assert.fail('Disconnected floor near ' + fmt(cells.values().next().value));
  }
}

function spawnChecks(game, triangles, halfWidth, lanes) {
  const { physics: ph, nav: { query }, level: { spawns } } = game;
  const errors = [];
  const height = MOVE.standHeight;
  const rotation = { x: 0, y: 0, z: 0, w: 1 }, down = { x: 0, y: -1, z: 0 };
  const pads = [];
  assert.equal(spawns.ffa.length, 0);
  for (const team of [0, 1]) {
    assert.equal(spawns[team].length, 8);
    for (const [i, { pos }] of spawns[team].entries()) {
      const radius = spawnJitter(spawns[team][i]);
      const offsets = [-radius, 0, radius];
      const hull = new ph.R.RoundCuboid(radius, height / 2 - MOVE.radius, radius, MOVE.radius);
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
  // offset. These maps only have shared team starts.
  const head = new Vector3();
  const visible = (u, v) => {
    head.copy(v).y += 0.05;
    return ph.lineOfSight(head, u);
  };
  for (const [i, a] of pads.entries()) for (const b of pads.slice(i + 1)) {
    if (a.team === b.team) continue;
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
  for (const pad of pads) {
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

// Check every home pad reaches every site, including those on a different
// storey from the main route at that x,z. Walk the preferred approach from
// both teams and check the actual player's feet end on the scoring floor.
function rotationChecks(t, game, sites) {
  const { nav: { query }, level: { spawns } } = game;
  const state = new Match(game).beginControl(true);
  assert.deepEqual(state.sites, sites);
  assert.equal(sites.length, 3);
  let walks = 0;
  for (const [index, { name, center }] of sites.entries()) {
    selectSite(state, index, spawns);
    const totals = [0, 0];
    for (const team of [0, 1]) {
      for (const [i, pad] of spawns[team].entries()) {
        const path = route(query, [pad.pos, center]);
        totals[team] += length(path);
        if (!allStarts && pad !== state.preferred[team][0]) continue;
        walk(game, name + ' from ' + team + '/' + i, path);
        const p = game.player.position;
        assert(state.contains(p), name + ' finished outside ring at ' + fmt(p));
        walks++;
      }
    }
    const mean = totals.map((sum, side) => (sum / spawns[side].length).toFixed(1));
    t.diagnostic(name + ' from west/east starts ' + mean.join('/') + ' m');
  }
  assert.equal(walks, (allStarts ? 16 : 2) * sites.length);
  t.diagnostic(walks + ' player walks to ' + sites.length + ' scoring areas');
}

// Probe an exposed map boundary from an elevated approach, holding jump to
// include auto-mantle. A successful landing must also let the player leave.
function jumpAtBoundary(game, start, takeoff, edge) {
  const player = game.player ??= new Player(game);
  const sign = Math.sign(edge);
  for (const sprintDoubleTap of [false, true]) {
    player.spawn(start, sign > 0 ? Math.PI : 0);
    let jumped = false;
    for (let i = 0; i < 125; i++) {
      const jumpPressed = !jumped && i >= 12 && player.position.z * sign >= takeoff * sign;
      jumped ||= jumpPressed;
      player.update(1 / 60, { moveX: 0, moveY: i >= 8 ? 1 : 0, sprint: true,
        sprintPressed: i === 8, sprintDoubleTap, jumpPressed, jumpHeld: jumped });
      game.physics.step(1 / 60);
      assert(player.position.z * sign < Math.abs(edge) && player.position.y > -0.1,
        'Escaped map at ' + fmt(player.position));
    }
    assert(jumped, 'Did not reach the edge from ' + fmt(start));
    player.yaw += Math.PI;
    for (let i = 0; i < 60; i++) {
      player.update(1 / 60, { moveX: 0, moveY: 1 });
      game.physics.step(1 / 60);
    }
    assert(player.grounded && player.position.z * sign < takeoff * sign,
      'Trapped beside perimeter at ' + fmt(player.position));
  }
}

function cameraChecks(t, game, id) {
  return t.test('standing inspection cameras clear the scenery and sit on a walkable floor', () => {
    const player = game.player ??= new Player(game);
    for (const pose of scaleViews[id]) {
      const { pos, yaw, name } = cameraPose(pose);
      const feet = new Vector3(...pos);
      player.spawn(feet, yaw);
      assert(player.canStand(), name + ' overlaps an obstacle');
      for (let i=0; i<45; i++) player.update(1/60, {moveX:0,moveY:0});
      assert(player.grounded && player.canStand(), name + ' cannot settle upright');
      assert(feet.distanceTo(player.position)<.012, name + ' moved away from its camera');
    }
  });
}

const write = process.argv.includes('--write');
const allStarts = process.argv.includes('--all-starts');
const only = process.argv.find(key => key === 'depot' || Object.hasOwn(maps, key));
if (!only || only === 'depot') test('depot rotating objectives from both teams', async t => {
  const game = await loadMap('depot');
  t.after(() => game.physics.world.free());
  await cameraChecks(t,game,'depot');
  rotationChecks(t, game, rotationSites('depot'));
});
for (const [id, map] of Object.entries(maps)) {
  if (only && only !== id) continue;
  test(id + ' routes, spawns and overhead plan', async t => {
    const game = await loadMap(id);
    const { nav, level } = game, { query } = nav;
    t.after(() => game.physics.world.free());
    if (!write) await t.test('shipping bakes match geometry', () => checkAssets(game));
    await cameraChecks(t,game,id);
    // The surrounding terrain is only scenery. Prune disconnected triangles
    // on this test copy AFTER comparing the shipped binary.
    const control = new Match(game).beginControl();
    const center = control.center;
    const sites = rotationSites(id);
    assert(center.equals(sites[0].center), 'Control geometry differs from map overlay');
    floodFillPruneNavMesh(nav.navMesh, [nearest(query, center).nearestRef]);
    const [vertices, indices] = getNavMeshPositionsAndIndices(nav.navMesh, 0xffff);
    const triangles = [];
    for (let i = 0; i < indices.length; i += 3) {
      triangles.push(indices.slice(i, i + 3).map(j => new Vector3().fromArray(vertices, j * 3)));
    }
    assert(triangles.some(tri => tri.every(p => p.y > 1.5)), 'no reachable upper floor');
    const lanes = map.lanes.map(([name, ...via]) => {
      const stops = via.map(([x, z, y = 0]) => new Vector3(x, y, z));
      // Label a route at its scoring stop even when the site is off-centre.
      const mid = stops.find(p => sites.some(site => p.equals(site.center)))
        ?? stops.reduce((near, p) => Math.abs(p.x) < Math.abs(near.x) ? p : near);
      const pad = team => level.spawns[team].map(s => s.pos).sort((a, b) => Math.abs(a.z - mid.z) - Math.abs(b.z - mid.z))[0];
      const endpoints = [pad(0), ...stops, pad(1)];
      const path = route(query, endpoints);
      const reverse = route(query, endpoints.reverse());
      const metres = length(path);
      t.diagnostic(name + ' ' + metres.toFixed(1) + ' m');
      // Outer routes now begin at a shared team room. Bound the actual
      // crossing separately from the walk to the two lane entrances.
      const approach = pad(0).distanceTo(stops[0]) + pad(1).distanceTo(stops.at(-1));
      assert(length(route(query, stops)) < map.halfWidth * 3, name + ' excessive crossing');
      assert(Math.max(metres, length(reverse)) < map.halfWidth * 2.5 + 1.5 * approach, name + ' excessive detour');
      return { name, path, reverse, mid, metres };
    });
    for (const [name, limit, ...via] of map.circuits ?? []) {
      await t.test(name + ' loop in both directions', () => {
        const stops = via.map(([x, z, y = 0]) => new Vector3(x, y, z));
        stops.push(stops[0]);
        for (const order of [stops, stops.toReversed()]) {
          const path = route(query, order);
          assert(length(path) < limit, name + ' detours outside the loop');
          walk(game, name, path);
        }
      });
    }
    await t.test('spawn clearance, coverage and routes to every lane', () => spawnChecks(game, triangles, map.halfWidth, lanes));
    await t.test('rotating objectives from both teams', t => rotationChecks(t, game, sites));
    if (id === 'tideway') await t.test('an opening in the newsagent frontage invalidates its floor reservation', () => {
      const { physics: ph } = game, [news] = level.lockedFloors;
      assert.equal(news.name, 'Harbour News');
      const inside = lockedInterior(ph, news);
      assert(inside(new Vector3(7.2, 0, 8.8)));
      assert(!inside(new Vector3(7.65, 0, 5.87)));
      const [x, z] = news.corners[0], [u, v] = news.corners[2];
      const middle = new Vector3((x + u) / 2, 1.2, (z + v) / 2);
      const wall = ph.world.intersectionWithShape(middle, { x: 0, y: 0, z: 0, w: 1 }, new ph.R.Ball(0.02),
        undefined, groups(0xffff, G.WORLD));
      assert(wall, 'missing shopfront');
      assert.throws(() => lockedInterior(ph, news, wall.handle), /open boundary/);
    });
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
      jumpAtBoundary(game, new Vector3(-1.65, 3.055, -18), -22.3, -25.85);
    });
    if (id === 'orchard') await t.test('sprint jumps cannot mantle over the southern vineyard wall', () => {
      jumpAtBoundary(game, new Vector3(12, 0.045, 27), 30, 32);
      jumpAtBoundary(game, new Vector3(3, 0.695, 20), 21, 23);
    });
    if (id === 'keel') await t.test('chained jumps off the ice ridge stay inside the shipyard', () => {
      const player = game.player ??= new Player(game);
      for (const side of [-1, 1]) {
        player.spawn(new Vector3(side * 10, 3.45, -20), -side * 0.24);
        let jumps = 0, launch = 0;
        for (let i = 0; i < 240; i++) {
          const z = player.position.z;
          const jumpPressed = jumps === 0 && z <= -22.5 ||
            jumps === 1 && player.grounded && i > launch + 7 && z < -29;
          if (jumpPressed) { jumps++; launch = i; }
          if (jumps === 1 && z < -27.4) player.yaw = 0;
          player.update(1 / 60, { moveX: 0, moveY: i >= 8 ? 1 : 0, sprint: true,
            sprintPressed: i === 8, sprintDoubleTap: true, jumpPressed, jumpHeld: jumps > 0 });
          game.physics.step(1 / 60);
          assert(player.position.z > -33.56 && player.position.y > -0.1,
            'Escaped over the ice at ' + fmt(player.position));
        }
        assert(jumps, 'Failed to reach the end of the ridge');
      }
    });
    if (id === 'keel') await t.test('west machinery cannot be used to jump over the crew berths', () => {
      const player = game.player ??= new Player(game);
      player.spawn(new Vector3(-20, 0.055, 16), Math.PI / 2);
      // Chain a jump from the machinery onto the berth divider, then try
      // to mantle over the perimeter wall from the roof above the spawns.
      let machinery = 0, roof = 0;
      for (let i = 0; i < 340; i++) {
        if (player.grounded && player.position.y >= 2.5) machinery ||= i + 8;
        if (player.grounded && player.position.y >= 4.8 && player.position.x < -36) roof ||= i + 24;
        const jumpPressed = i === 15 || i === machinery || i === roof;
        player.update(1 / 60, { moveX: 0, moveY: i >= 8 ? 1 : 0, sprint: true,
          sprintPressed: i === 8, sprintDoubleTap: true, jumpPressed, jumpHeld: i >= 15 });
        game.physics.step(1 / 60);
        assert(player.position.x > -44.48, 'Escaped western edge at ' + fmt(player.position));
      }
      assert(machinery, 'Failed to reach the machinery');
      assert(!roof, 'Jumped onto the crew berth roof over the spawn pads');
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
    const plan = drawPlan(game, triangles, lanes, crossover, sites);
    if (write) await writeFile(file, plan);
    else assert(plan === await readFile(file, 'utf8'), 'Run node tools/qa/map_routes.test.mjs --write ' + id);
  });
}

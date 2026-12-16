// node tools/qa/spawn_sightlines.mjs [grid spacing in metres] [jitter subdivisions] [map ID] [--ffa]
// Scan team pads from every navigable floor, including ramps and balconies.
// Add --ffa to scan the surrounding field for the free-for-all pads as well.
import assert from 'node:assert/strict';
import { floodFillPruneNavMesh, getNavMeshPositionsAndIndices } from '@recast-navigation/core';
import { Vector3 } from 'three';
import { spawnJitter } from '../../src/game/SpawnView.js';
import { MOVE } from '../../src/game/Player.js';
import { loadMap } from './depot_fixture.mjs';

const step = Number(process.argv[2] ?? 1);
const divisions = Number(process.argv[3] ?? 2);
assert(step >= 0.1 && step <= 2 && Number.isInteger(divisions) && divisions > 0 && divisions % 2 === 0);
const id = process.argv[4] ?? 'depot';
const cutoff = { depot: 55, caldera: 42, saffron: 42, tideway: 41, orchard: 33, keel: 45 }[id];
assert(Number.isFinite(cutoff), 'Unknown map ' + id);
const { physics, level, nav } = await loadMap(id);
if (!level.isDepot) {
  // Exclude disconnected scenic terrain beyond the playable boundary.
  const center = nav.query.findNearestPoly(new Vector3());
  assert(center.nearestRef);
  floodFillPruneNavMesh(nav.navMesh, [center.nearestRef]);
}
const [vertices, indices] = getNavMeshPositionsAndIndices(nav.navMesh, level.isDepot ? undefined : 0xffff);
const vertex = (i) => new Vector3().fromArray(vertices, indices[i] * 3);
const points = new Map();
function add(x, y, z) {
  points.set([x, y, z].map((v) => Math.round(v * 1000)).join(','), new Vector3(x, y, z));
}

// Rasterize each triangle separately, interpolating height rather than snapping all
// samples at a given (x, z) to one storey. Keep even slivers missed by the lattice.
for (let i = 0; i < indices.length; i += 3) {
  const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
  const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
  if (!det) continue;
  const loX = Math.ceil(Math.min(a.x, b.x, c.x) / step);
  const loZ = Math.ceil(Math.min(a.z, b.z, c.z) / step);
  let sampled = false;
  for (let ix = loX; ix * step <= Math.max(a.x, b.x, c.x); ix++) {
    for (let iz = loZ; iz * step <= Math.max(a.z, b.z, c.z); iz++) {
      const x = ix * step, z = iz * step;
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / det;
      const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / det;
      const w = 1 - u - v;
      if (Math.min(u, v, w) < -1e-6) continue;
      add(x, a.y * u + b.y * v + c.y * w, z);
      sampled = true;
    }
  }
  if (!sampled) add((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3);
}
const raised = [...points.values()].filter((p) => p.y > 0.8).length;
assert(raised && points.size > (level.isDepot ? 2000 : 500) && level.spawns[0].length === 8 && level.spawns[1].length === 8);
console.log(`Nav ${nav.inputHash()}. ${points.size} floor points at ${step} m spacing, including ${raised} raised.`);

const heights = { stand: MOVE.eyeStand, crouch: MOVE.eyeCrouch, prone: MOVE.eyeProne };
const poses = Object.entries(heights);
const offsets = Array.from({ length: divisions + 1 }, (_, i) => 2 * i / divisions - 1);
const eye = new Vector3(), head = new Vector3(), direction = new Vector3();
const bases = new Map();
let checks = 0, failures = 0;
function visible(source, pad) {
  // Match Player.head (eyes + 5 cm) and the initial 5 cm lift in Match.pickSpawn.
  eye.copy(source).y += MOVE.eyeStand;
  head.copy(pad).y += MOVE.eyeStand + 0.05;
  const distance = direction.subVectors(eye, head).length();
  const hit = physics.raycast(head, direction.divideScalar(distance), distance - 0.05);
  if (!hit) return 'stand→stand';
  // All nine segments share an XZ projection. If an upright box at the standing
  // hit extends below both prone endpoints' line there, it blocks all nine poses.
  const box = hit.collider;
  if (!bases.has(box.handle)) {
    const q = box.rotation();
    const upright = box.shapeType() === physics.R.ShapeType.Cuboid && q.x === 0 && q.z === 0;
    bases.set(box.handle, upright ? box.translation().y - box.halfExtents().y : Infinity);
  }
  if (hit.distance < distance - 0.1 && hit.point.y - (MOVE.eyeStand - MOVE.eyeProne) > bases.get(box.handle) + 0.001) return;
  for (const [from, a] of poses) for (const [to, b] of poses) {
    if (from === 'stand' && to === 'stand') continue;
    eye.y = source.y + a;
    head.y = pad.y + b + 0.05;
    if (physics.lineOfSight(head, eye)) return from + '→' + to;
  }
}

const fmt = (p) => p.toArray().map((v) => +v.toFixed(2)).join(',');
const samples = pad => {
  const { pos } = pad, r = spawnJitter(pad);
  return offsets.flatMap(dx => offsets.map(dz =>
    new Vector3(pos.x + dx * r, pos.y + 0.05, pos.z + dz * r)));
};
const teams = [0, 1].map((team) => level.spawns[team].map(samples));
const ffa = level.spawns.ffa.map(samples);
assert.equal(ffa.length, level.isDepot ? 16 : 0);

// Spawn-to-spawn checks have no range cutoff. Swapping positions changes which
// endpoint gets the extra 5 cm of head height, so trace both directions.
let pairChecks = 0, exposed = 0, mixed = 0;
function checkPair(name, a, b) {
  let first;
  for (const u of a) for (const v of b) {
    const forward = visible(u, v), reverse = visible(v, u);
    pairChecks++;
    if (forward || reverse) first ??= forward
      ? `${forward} from (${fmt(u)}) into (${fmt(v)})`
      : `${reverse} from (${fmt(v)}) into (${fmt(u)})`;
  }
  if (first) {
    exposed++;
    console.error(name + ' ' + first);
  }
}
for (const [i, west] of teams[0].entries()) {
  for (const [j, east] of teams[1].entries()) checkPair(`West[${i}] ↔ East[${j}]`, west, east);
}
for (const [i, points] of ffa.entries()) {
  for (let j = 0; j < i; j++) checkPair(`FFA[${i}] ↔ FFA[${j}]`, points, ffa[j]);
  for (const team of [0, 1]) {
    // Match.pickSpawn excludes fallback points within 14 m of any opposing home pad.
    const fallback = level.spawns.ffa[i].pos;
    if (level.spawns[team].some(({ pos }) => pos.distanceToSquared(fallback) < 14 ** 2)) continue;
    for (const [j, home] of teams[team].entries()) {
      mixed++;
      checkPair(`FFA[${i}] ↔ ${team ? 'East' : 'West'}[${j}]`, points, home);
    }
  }
}
console.log(`64 team pairs, ${ffa.length * (ffa.length - 1) / 2} FFA pairs, ${mixed} eligible fallback pairs. ${pairChecks} jitter combinations in both directions, ${exposed} exposed pad pairs.`);

const strips = [['West', teams[0]], ['East', teams[1]]];
if (process.argv.includes('--ffa')) strips.push(['FFA', ffa]);
const total = strips.reduce((n, [, pads]) => n + pads.length, 0);
for (const [label, stripPads] of strips) for (const [index, pads] of stripPads.entries()) {
  const results = new Map();
  for (const pad of pads) {
    for (const source of points.values()) {
      const d2 = source.distanceToSquared(pad);
      if (d2 <= cutoff ** 2) continue;
      checks++;
      const stance = visible(source, pad);
      if (!stance) continue;
      const strip = level.isDepot && (pad.x > 0 ? source.x >= 51.5 : source.x <= -50);
      const side = source.y > 0.8 ? 'raised' : strip ? 'strip' : 'field';
      const key = side + ' ' + stance;
      const entry = results.get(key) ?? { n: 0, max: 0 };
      entry.n++;
      if (d2 > entry.max) Object.assign(entry, { max: d2, source, pad });
      results.set(key, entry);
    }
  }
  if (!results.size) continue;
  failures++;
  for (const [key, { n, max, source, pad }] of results) {
    console.error(`${label}[${index}] ${key} ×${n}, up to ${Math.sqrt(max).toFixed(1)} m from (${fmt(source)}) into (${fmt(pad)})`);
  }
}
console.log(`${id} · ${total - failures}/${total} pads clear beyond ${cutoff} m. ${checks} position pairs, ${offsets.length ** 2} offsets per pad, standing/crouched/prone.`);
if (failures || exposed) process.exitCode = 1;

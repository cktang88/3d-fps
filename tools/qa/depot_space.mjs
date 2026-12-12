// node tools/qa/depot_space.mjs — compare approximate ground-level spacing between layouts.
import { G, groups } from '../../src/core/Physics.js';
import { loadDepot } from './depot_fixture.mjs';

const { level, nav, physics } = await loadDepot();
const step = 0.25, size = Math.round(2 * level.bounds / step);
const coord = (i) => (i + 0.5) * step - level.bounds;
const offNav = new Uint8Array(size * size), solid = new Uint8Array(size * size);
const halfExtents = { x: 0.1, y: 0.65, z: 0.1 };
const rotation = { x: 0, y: 0, z: 0, w: 1 };
const world = groups(0xffff, G.WORLD);
// Sample the entire cell so even a thin wall between grid centres is counted.
// This measures physical obstacles (including fences), independent of visibility.
const low = 0.75, high = 1.72;
const slice = new physics.R.Cuboid(step / 2, (high - low) / 2, step / 2);
for (let i = 0; i < offNav.length; i++) {
  const x = coord(i % size), z = coord(Math.floor(i / size));
  const { nearestRef, nearestPoint: p } = nav.query.findNearestPoly({ x, y: 0, z }, { halfExtents });
  // Reject horizontal snapping to the other side of a navmesh edge.
  offNav[i] = !nearestRef || p.y > halfExtents.y || Math.abs(p.x - x) > 0.001 || Math.abs(p.z - z) > 0.001;
  const center = { x, y: (high + low) / 2, z };
  solid[i] = !!physics.world.intersectionWithShape(center, rotation, slice, undefined, world);
}

// First find the nearest marked cell in each row. Then check adjacent rows
// until their vertical distance alone exceeds the nearest distance so far.
function distanceTo(mask) {
  const dx = new Uint16Array(mask.length);
  for (let start = 0; start < mask.length; start += size) {
    let left = start - size, right = start + 2 * size;
    for (let i = start; i < start + size; i++) {
      if (mask[i]) left = i;
      dx[i] = i - left;
    }
    for (let i = start + size - 1; i >= start; i--) {
      if (mask[i]) right = i;
      dx[i] = Math.min(dx[i], right - i);
    }
  }
  return (i) => {
    let best = dx[i] ** 2;
    for (let dz = 1; dz * dz < best; dz++) {
      const offset = dz * size;
      if (i >= offset) best = Math.min(best, dx[i - offset] ** 2 + dz ** 2);
      if (i + offset < dx.length) best = Math.min(best, dx[i + offset] ** 2 + dz ** 2);
    }
    return Math.sqrt(best) * step;
  };
}

const toEdge = distanceTo(offNav), toSolid = distanceTo(solid);
let walkable = 0, open = 0, peak = 0, index = 0;
for (let i = 0; i < offNav.length; i++) {
  if (offNav[i]) continue;
  walkable++;
  if (toSolid(i) > 5) open++;
  const radius = toEdge(i);
  if (radius > peak) { peak = radius; index = i; }
}
const area = (cells) => Math.round(cells * step * step);
console.log(`Nav ${nav.inputHash()}. Estimates on a ${step} m grid using cell-centre distances.`);
console.log(`Largest circle on ground-level navmesh has radius ≈${peak.toFixed(1)} m at x ${coord(index % size).toFixed(1)}, z ${coord(Math.floor(index / size)).toFixed(1)}.`);
console.log(`≈${area(open)} of ${area(walkable)} m² walkable ground is over 5 m from a physical obstacle in the ${low}–${high} m height band.`);

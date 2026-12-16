// Offline layout comparison, in metres. Run on both revisions with the same
// probe positions. Uses only surfaces reachable from the main control point.
// node tools/qa/lane_access.mjs [--floors /tmp/layout] [--json /tmp/lanes.json] [map ...]
// --write refreshes picker thumbnails. --check verifies them after geometry changes.
// --floors writes raw portable graymaps. White is reachable ground.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { getNavMeshPositionsAndIndices, floodFillPruneNavMesh } from '@recast-navigation/core';
import { rotationSites } from '../../src/game/Rotation.js';
import { loadMap } from './depot_fixture.mjs';

const step = 0.25;
const maxDrift = 2;
// Sample the central part of the map between the two spawn strips.
// The three Z coordinates follow the objective routes, including the lower
// waterfront at Tideway and the courtyard entrance on Depot.
const layouts = {
  depot:   [46, -36, 0, 40],
  caldera: [34, -21, 0, 20],
  saffron: [34, -22, 0, 21],
  orchard: [26, -13, 0, 15],
  keel:    [36, -21, 0, 22],
  tideway: [33, -14, 0, 18],
};

function project(nav, start, bound) {
  const ref = nav.query.findNearestPoly(start).nearestRef;
  assert(ref, 'Missing control floor');
  floodFillPruneNavMesh(nav.navMesh, [ref]);
  const [points, indices] = getNavMeshPositionsAndIndices(nav.navMesh, 0xffff);
  const size = Math.ceil(2 * bound / step);
  const floor = new Uint8Array(size * size);
  const points2 = Array.from({length: points.length / 3}, (_, i) =>
    [(points[3 * i] + bound) / step, (points[3 * i + 2] + bound) / step]);
  // Rasterize triangle interiors at cell centres. Stacked storeys form
  // a union. This may overestimate shortcuts, e.g. under an overpass.
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [points2[indices[i]], points2[indices[i + 1]], points2[indices[i + 2]]];
    const zz = tri.map(p => p[1]);
    const stop = Math.min(size, Math.ceil(Math.max(...zz) - .5));
    for (let j = Math.max(0, Math.ceil(Math.min(...zz) - .5)); j < stop; j++) {
      let left = size, right = 0;
      for (let k = 0; k < 3; k++) {
        const [x, z] = tri[k], [x2, z2] = tri[(k + 1) % 3];
        if ((z > j + .5) === (z2 > j + .5)) continue;
        const a = Math.ceil(x + (x2 - x) * (j + .5 - z) / (z2 - z) - .5);
        left = Math.min(left, a);
        right = Math.max(right, a);
      }
      if (right > left && left < size && right > 0) floor.fill(1, j * size + Math.max(0, left), j * size + Math.min(size, right));
    }
  }
  return {floor, size, bound};
}

// Is there any continuous floor across the middle 60% of the gap between
// two lanes, without going more than two metres west or east of this x?
// Start from every cell along the near edge. Four neighbours only, so
// touching corners cannot create a connection.
function crossing({floor, size, bound}, x, from, to) {
  const start = Math.floor((from + bound) / step) * size;
  const end = Math.floor((to + bound) / step) * size;
  const left = Math.round((x + bound - maxDrift) / step);
  const width = 2 * maxDrift / step;
  const seen = new Set(), queue = [];
  const visit = i => {
    if (floor[i] && !seen.has(i)) { seen.add(i); queue.push(i); }
  };
  for (let i = 0; i < width; i++) visit(start + left + i);
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    if (i >= end) return true;
    if (i % size > left) visit(i - 1);
    if (i % size < left + width - 1) visit(i + 1);
    if (i >= start + size) visit(i - size);
    visit(i + size);
  }
  return false;
}

// Keep the picker independent of Three.js and the level loader. The PNG
// contains just the occupied pixels of the projected walkable surface.
async function thumbnail(id, {floor, size}, write) {
  const path = fileURLToPath(new URL('../../public/assets/maps/' + id + '-floor.png', import.meta.url));
  const raw = {width: size, height: size, channels: 1};
  const pixels = floor.map(v => v * 255);
  const image = sharp(pixels, {raw}).trim({ threshold: 1, lineArt: true }).greyscale();
  if (write) return image.png().toFile(path);
  const decode = img => img.greyscale().raw().toBuffer({ resolveWithObject: true });
  const current = await decode(image), saved = await decode(sharp(path));
  assert(current.info.width === saved.info.width && current.info.height === saved.info.height &&
    current.data.equals(saved.data), 'Stale layout, run node tools/qa/lane_access.mjs --write ' + id);
}

const { positionals, values } = parseArgs({
  options: {
    floors: { type: 'string' }, json: { type: 'string' },
    write: { type: 'boolean' }, check: { type: 'boolean' },
  },
  allowPositionals: true,
});
assert(!(values.check && values.write), 'Use either --check or --write');
if (values.floors) await mkdir(values.floors, { recursive: true });
const result = {};
for (const id of positionals.length ? positionals : Object.keys(layouts)) {
  assert(Object.hasOwn(layouts, id), 'Unknown map ' + id);
  const [span, north, mid, south] = layouts[id];
  const {nav, physics, level} = await loadMap(id);
  try {
    const ground = project(nav, rotationSites(id)[0].center, Math.max(60, level.bounds));
    if (values.write || values.check) await thumbnail(id, ground, values.write);
    if (values.floors) {
      const header = Buffer.from(`P5\n${ground.size} ${ground.size}\n255\n`);
      const pixels = ground.floor.map(v => v * 255);
      await writeFile(join(values.floors, id + '.pgm'), Buffer.concat([header, pixels]));
    }
    assert(ground.bound > span + maxDrift && north < mid && mid < south);
    const strips = [[north, mid], [mid, south]].map(([a, b]) => {
      const from = a + .2 * (b - a), to = b - .2 * (b - a);
      const cuts = [];
      for (let x = -span; x <= span; x++) if (crossing(ground, x, from, to)) cuts.push(x);
      return {from, to, cuts};
    });
    // A crossing of both strips must be a single connected path. Two
    // independent crossings can be separated by a building in the middle.
    const through = [];
    for (let x = -span; x <= span; x++) {
      if (crossing(ground, x, strips[0].from, strips[1].to)) through.push(x);
    }
    // Keep the central 24 m free of full cuts. A separate controller
    // replay in map_routes.test.mjs verifies the intended turning links.
    if (values.check) {
      const middle = through.filter(x => Math.abs(x) <= 12);
      assert.deepEqual(middle, [], id + ' has a direct crossing through the middle');
    }
    result[id] = {
      area: ground.floor.reduce((a, b) => a + b, 0) * step * step,
      probes: 2 * (span * 2 + 1),
      crossings: strips[0].cuts.length + strips[1].cuts.length,
      strips, through,
    };
    const {area, probes, crossings} = result[id];
    assert(area > 0 && through.every(x => strips.every(s => s.cuts.includes(x))));
    console.log(id, area.toFixed(0), 'm² projected floor,', crossings + '/' + probes, 'local lane changes,', through.length + '/' + (2 * span + 1), 'full crossings');
  } finally { physics.world.free(); }
}
if (values.json) await writeFile(values.json, JSON.stringify(result, null, 2) + '\n');

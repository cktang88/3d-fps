// node tools/qa/depot_map.mjs          # regenerate the plan from the current level
// node tools/qa/depot_map.mjs --check  # verify the routes and committed drawing
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { getNavMeshPositionsAndIndices } from '@recast-navigation/core';
import { loadDepot } from './depot_fixture.mjs';
import { approachLimit, depotStreets, streetLimit } from './depot_streets.mjs';

const { level, nav } = await loadDepot();
const { query } = nav;
const [positions, indices] = getNavMeshPositionsAndIndices(nav.navMesh);
const point = (x, z, y = 0) => ({ x, z, y });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const length = (path) => path.reduce((d, p, i) => i ? d + distance(p, path[i - 1]) : d, 0);
const coords = (p) => '(' + p.x.toFixed(1) + ', ' + p.z.toFixed(1) + ')';

function nearest(p) {
  const n = query.findNearestPoly(p, { halfExtents: { x: 0.5, y: 0.6, z: 0.5 } });
  assert(n.success && n.nearestRef && distance(p, n.nearestPoint) < 0.5, 'Missing walkable surface near ' + coords(p));
  return n;
}

// Detour can report a successful partial route. Require the requested end polygon and position.
function leg(start, end) {
  const a = nearest(start), b = nearest(end);
  const corridor = query.findPath(a.nearestRef, b.nearestRef, a.nearestPoint, b.nearestPoint);
  const label = coords(start) + ' to ' + coords(end);
  try {
    const { polys } = corridor;
    assert(corridor.success && polys.size && polys.get(polys.size - 1) === b.nearestRef, 'Incomplete corridor ' + label);
    // On ramps retain the polygon crossings so the measured path follows the slope.
    const crossings = start.y > 0.8 || end.y > 0.8;
    const r = query.findStraightPath(a.nearestPoint, b.nearestPoint, polys, { straightPathOptions: crossings ? 2 : 0 });
    try {
      const path = [];
      for (let i = 0; i < 3 * r.straightPathCount; i += 3) {
        path.push({ x: r.straightPath.get(i), y: r.straightPath.get(i + 1), z: r.straightPath.get(i + 2) });
      }
      assert(r.success && path.length && distance(path.at(-1), b.nearestPoint) < 0.05, 'Incomplete path ' + label);
      return path;
    } finally {
      r.straightPath.destroy();
      r.straightPathFlags.destroy();
      r.straightPathRefs.destroy();
    }
  } finally { corridor.polys.destroy(); }
}

function route(stops, maxLength) {
  const path = [];
  for (let i = 1; i < stops.length; i++) {
    const section = leg(stops[i - 1], stops[i]);
    if (path.length) assert(distance(path.at(-1), section[0]) < 0.05, 'Discontinuous route');
    path.push(...section.slice(path.length ? 1 : 0));
  }
  const d = length(path);
  assert(d <= maxLength, `Detour from ${coords(path[0])} to ${coords(path.at(-1))} takes ${d.toFixed(1)} m (limit ${maxLength} m)`);
  return path;
}

// Trace both directions independently. The illustrated halves run from each spawn to x = 0.
function bothWays(stops, limit) {
  const forward = route(stops, limit);
  route([...stops].reverse(), limit);
  return forward;
}

const lanes = depotStreets.map((lane, i) => ({ ...lane, color: ['#ffc75a', '#52e4bd', '#ff87a0'][i],
  target: lane.via[Math.floor(lane.via.length / 2)] }));
for (const lane of lanes) {
  // Measure the back street independently to catch blocked side exits.
  lane.sides = [0, 1].map((team) => {
    const start = level.spawns[team][lane.spawn].pos;
    if (lane.via.length === 1) return bothWays([start, lane.target], streetLimit);
    const [gate, door] = team ? lane.via.toReversed() : lane.via;
    const approach = bothWays([start, gate], approachLimit);
    return [...approach, ...bothWays([gate, door, lane.target], streetLimit).slice(1)];
  });
  lane.path = [...lane.sides[0], ...lane.sides[1].slice(0, -1).reverse()];
  const [west, east] = lane.sides.map(length);
  console.log(`${lane.name} ${coords(lane.target)}   west ${west.toFixed(1)} m   east ${east.toFixed(1)} m   total ${(west + east).toFixed(1)} m`);
}

// A complete route alone misses exits that Recast erosion closes. Check both central spawn rows
// and test each staggered gap against a nearby point on the opposite side of the screen.
for (const team of [0, 1]) bothWays([level.spawns[team][4].pos, lanes[1].target], 70);
const exits = [[0, -24, -38], [0, 0, -38], [0, 25.5, -40], [1, -7.5, 43], [1, 9, 41]];
const exitDistances = exits.map(([team, z, end]) => {
  const x = team ? 55 : -53;
  const ends = [point(x, z), point(end, z)];
  const outward = route(ends, 28), inward = route([...ends].reverse(), 28);
  for (const path of [outward, inward]) {
    const atWall = crossing(path, team === 0 ? -50 : 51.5);
    assert(Math.abs(atWall.z - z) < 1.6, 'Bypassed spawn exit at z = ' + z);
  }
  return length(outward);
});
console.log('Local spawn exits (m)', exitDistances.map((n) => n.toFixed(1)).join(' / '));

// Intersect the actual route polyline with a north–south line.
function crossing(path, x) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if ((a.x <= x && b.x > x) || (a.x > x && b.x <= x)) {
      const t = (x - a.x) / (b.x - a.x);
      return point(x, a.z + (b.z - a.z) * t, a.y + (b.y - a.y) * t);
    }
  }
  throw Error('No lane crossing at x = ' + x);
}
const crossovers = [-24, 20].map((x) => {
  const stops = lanes.map(({ path }) => crossing(path, x));
  const path = bothWays(stops, 95);
  console.log(`Crossover at x = ${x}   ${length(path).toFixed(1)} m`);
  return { stops, path };
});

const stairs = level.stairsAudit.filter((s) => !s.ramp);
const ramps = level.stairsAudit.filter((s) => s.ramp).sort((a, b) => a.start[2] - b.start[2]);
assert.equal(ramps.length, 2, 'Expected a ramp at each end of the yard bridge');
const xyz = ([x, y, z]) => point(x, z, y);
const bridge = bothWays([ramps[0].start, ramps[0].landing, ramps[1].landing, ramps[1].start].map(xyz), 30);
console.log(`Yard bridge via both ramps   ${length(bridge).toFixed(1)} m`);

// Orthographic plan. X increases east, Z increases south. Every navigation triangle is drawn at
// its world position. The office upper floor has a separate inset to keep its doors unambiguous.
const format = (x) => +x.toFixed(2);
const main = { x: 536, z: 606, scale: 8 };
const inset = { x: 1344, z: 389.25, scale: 14.4 };
const xy = (p, view = main) => [format(view.x + p.x * view.scale), format(view.z + p.z * view.scale)];
const poly = (path, view) => 'M' + path.map((p) => xy(p, view).join(' ')).join(' ');
const terrain = { ground: [], raised: [], upper: [] };
for (let i = 0; i < indices.length; i += 3) {
  const tri = indices.slice(i, i + 3).map((index) => {
    const j = 3 * index;
    return point(positions[j], positions[j + 2], positions[j + 1]);
  });
  const high = tri.reduce((n, p) => n + p.y, 0) / 3 > 0.65;
  const layer = !high ? 'ground' : tri[0].z > 25 ? 'upper' : 'raised';
  terrain[layer].push(poly(tri, layer === 'upper' ? inset : main) + 'Z');
}
assert(terrain.upper.length && terrain.raised.length && terrain.ground.length, 'Missing floor elevations');

const ink = '#0e1d26', paper = '#eff6f0', dim = '#a6bdc3', land = '#2c4651';
const svg = [];
const add = (s) => svg.push(s);
function text(x, y, message, size, color = paper, weight = 500, anchor = 'start', extra = '') {
  add(`<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" ${extra}>${message}</text>`);
}
function rect(x, y, w, h, fill, extra = '') {
  add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`);
}
function line(d, color, width, extra = '') {
  add(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`);
}
function dot(x, y, r, fill, border = ink, stroke = 2) {
  add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${border}" stroke-width="${stroke}"/>`);
}
function use(symbol, x, y, angle = 0, scale = 1) {
  add(`<use xlink:href="#${symbol}" transform="translate(${x} ${y}) rotate(${format(angle)}) scale(${scale})"/>`);
}
function label(x, z, name, size = 16) {
  const [u, v] = xy(point(x, z));
  text(u, v, name, size, paper, 700, 'middle', 'class="place"');
}
function badge(x, y, lane) {
  dot(x, y, 14, lane.color);
  text(x, y + 6, lane.id, 17, ink, 800, 'middle');
}
const windows = level.windows.filter((w) => w.vaultable);
const upperDoors = level.doors.filter((d) => d.y0 > 0);
const upperWindows = windows.filter((w) => w.y0 > 0);
function openings(upper) {
  for (const [symbol, items] of [['door', level.doors], ['window', windows]]) {
    for (const o of items) {
      if ((o.y0 > 0) !== upper) continue;
      const view = upper ? inset : main, [x, y] = xy(o, view);
      const angle = Math.abs(o.nx) > 0.5 ? 90 : 0;
      const half = format(Math.max(5, (o.w * view.scale - 1) * 0.5));
      add(`<g transform="translate(${x} ${y}) rotate(${angle})">`);
      if (o.w > 8) {
        // Bracket the road portals without painting a wall across the route.
        for (const sign of [-1, 1]) {
          const edge = sign * half;
          line(`M${edge} -5V5M${edge} 0h${-sign * 10}`, paper, 3);
        }
        add('</g>');
        continue;
      }
      rect(-half - 1, -4, 2 * half + 2, 8, ink);
      if (symbol === 'door') {
        line(`M-${half} -4V4M${half} -4V4M-${half} 0H${half}`, paper, 3);
      } else {
        line(`M-${half} -2H${half}M-${half} 2H${half}`, '#80ceff', 2.5);
      }
      add('</g>');
    }
  }
}

add(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1600" height="1160" viewBox="0 0 1600 1160" role="img" aria-labelledby="title desc">
<title id="title">Ironline Depot walking routes</title>
<desc id="desc">North is up. The warehouse route turns through the west repair shed. The courtyard route passes under the east yard bridge. The office route bends through Parcels on the east. Dotted crossovers join these three streets. The office upper floor is drawn separately.</desc>
<style>
text {font-family: 'DejaVu Sans',Arial,sans-serif}
.place {paint-order:stroke;stroke:#162831;stroke-width:5;stroke-linejoin:round;letter-spacing:1px}
.section {letter-spacing:2px}
.num {font-family:'DejaVu Sans Mono',monospace}
</style>
<defs>
  <pattern id="grid" x="56" y="126" width="80" height="80" patternUnits="userSpaceOnUse">
    <path d="M80 0H0V80" fill="none" stroke="#8eb4bc" stroke-opacity=".23" stroke-width="1"/>
  </pattern>
  <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse">
    <rect width="8" height="8" fill="#45616d"/>
    <path d="M-2 2L2 -2M0 8L8 0M6 10L10 6" stroke="#8ba5ae" stroke-width="2"/>
  </pattern>
  <clipPath id="yard"><rect x="72" y="142" width="928" height="928"/></clipPath>
  <g id="door" stroke-linecap="square">
    <path d="M-6 0H6" stroke="#0b1c25" stroke-width="8"/>
    <path d="M-6 -3V3M6 -3V3M-6 0H6" stroke="#f8f8e8" stroke-width="3"/>
  </g>
  <g id="window">
    <rect x="-6" y="-4" width="12" height="8" fill="#0a1a24"/>
    <path d="M-6 -2H6M-6 2H6" stroke="#80ceff" stroke-width="2.5"/>
  </g>
  <g id="stairs" fill="none" stroke="#f1f6f6" stroke-width="2">
    <rect x="-8" y="-13" width="16" height="26" fill="#152731" stroke-width="1"/>
    <path d="M-5 8H5M-5 4H5M-5 0H5M-4 -5L0 -9L4 -5"/>
  </g>
  <g id="ramp" fill="none" stroke="#dfccff" stroke-width="3">
    <rect x="-8" y="-13" width="16" height="26" fill="#152731" stroke-width="1"/>
    <path d="M-5 0L0 -6L5 0M-5 7L0 1L5 7"/>
  </g>
</defs>`);
rect(0, 0, 1600, 1160, ink);
text(70, 78, 'IRONLINE DEPOT', 48, paper, 800);
text(73, 110, 'ON-FOOT ROUTES   /   116 × 116 m', 17, dim, 600, 'start', 'class="section"');
for (let i = 0; i < 3; i++) {
  rect(739 + 80 * i, 88, 80, 7, i === 1 ? '#4a6470' : paper);
  text(739 + 80 * i, 78, String(i * 10), 15, dim, 600, 'middle');
}
text(979, 78, '30 m', 15, dim, 600, 'middle');
text(656, 62, 'N', 19, paper, 800, 'middle');
add('<path d="M656 68L644 102L656 95L668 102Z" fill="#eff6f0"/><path d="M656 68V95L668 102Z" fill="#78909b"/>');

add('<g clip-path="url(#yard)">');
rect(72, 142, 928, 928, '#142832');
add(`<path d="${terrain.ground.join('')}" fill="${land}"/>`);
rect(72, 142, 928, 928, 'url(#grid)');
line('M536 142V1070', '#77939e', 1.5, 'stroke-dasharray="8 6" opacity=".52"');
// The minimap footprints distinguish actual structures from the clearance around them.
for (const s of level.minimapShapes) {
  if (/,(0|0\.0)\)$/.test(s.fill)) continue;
  const [x, y] = xy(s), w = format(s.w * main.scale), h = format(s.d * main.scale);
  const a = format(-s.rot * 180 / Math.PI);
  rect(-w / 2, -h / 2, w, h, '#0c1c25', `transform="translate(${x} ${y}) rotate(${a})" stroke="#536e78" stroke-width="1"`);
}
add(`<path d="${terrain.raised.join('')}" fill="url(#hatch)"/>`);
for (const team of [0, 1]) {
  const pads = level.spawns[team].map(({ pos }) => xy(pos));
  const xs = pads.map(p => p[0]), ys = pads.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  rect(x - 8, y - 8, Math.max(...xs) - x + 16, Math.max(...ys) - y + 16, '#8daab9', 'fill-opacity=".2" stroke="#92b0bb" stroke-dasharray="5 5" rx="7"');
}
add('<g stroke-linecap="round" stroke-linejoin="round">');
for (const { path } of crossovers) {
  line(poly(path), ink, 6);
  line(poly(path), '#bfd4de', 3.5, 'stroke-dasharray="3 8"');
}
for (const lane of lanes) {
  line(poly(lane.path), ink, 11);
  line(poly(lane.path), lane.color, 6);
}
for (const team of [0, 1]) for (const [i, { pos }] of level.spawns[team].entries()) {
  const lane = lanes.find(l => l.spawn === i);
  if (lane) dot(...xy(pos), 4.9, ink, lane.color, 2.5);
  else dot(...xy(pos), 3.7, paper, ink, 1.25);
}
for (const { stops } of crossovers) for (const p of stops) dot(...xy(p), 4, ink, paper, 2);
// The continuous upper deck passes over the ground route to the courtyard.
line(poly(bridge), ink, 9);
line(poly(bridge), '#dfccff', 4);
add('</g>');
openings(false);
for (const s of level.stairsAudit) {
  const heading = Math.atan2(s.dir[0], -s.dir[1]) * 180 / Math.PI;
  const p = point(s.start[0] + 2 * s.dir[0], s.start[2] + 2 * s.dir[1]);
  use(s.ramp ? 'ramp' : 'stairs', ...xy(p), heading);
}
for (const lane of lanes) dot(...xy(lane.target), 6, lane.color, ink, 2);
for (const [i, z] of [-52.5, -4.75, 48.5].entries()) {
  const lane = lanes[i];
  const [x, y] = xy(point(0, z));
  const width = 58 + 14 * lane.name.length;
  rect(x - width / 2, y - 18, width, 36, ink, 'rx="4"');
  badge(x - width / 2 + 18, y, lane);
  text(x + 14, y + 6, lane.name.toUpperCase(), 18, paper, 800, 'middle');
}
line('M152 237V277M665 410H684L694 398H734', '#bbd1d5', 1.5);
label(-44, -47.5, 'TOWER  +4.2 m');
label(-26.5, -47, 'WEST SIDING', 14);
label(33, -47, 'EAST SIDING', 14);
label(-39.5, -29.5, 'REPAIR', 13);
label(0, -42.4, 'CATWALK  +4.0 m', 14);
label(33.5, -25.3, 'DOCK  +1.2 m');
label(11.4, -19.8, 'PUMP HOUSE', 14);
label(-39, 9.5, 'RUINS');
label(-1.5, 13, 'CRANE HALL', 14);
label(ramps[0].start[0], ramps[0].start[2] - 3, `BRIDGE  +${ramps[0].top} m`, 14);
label(36.5, 18.7, 'CONTAINERS');
label(30.7, 33.3, 'PARCELS', 14);
label(-28, 47, 'WEST ALLEY', 14);
label(21.5, 47, 'EAST ALLEY', 14);
add('</g>');
rect(72, 142, 928, 928, 'none', 'stroke="#78949d" stroke-width="2"');
text(0, 0, 'WEST SPAWN', 17, dim, 700, 'middle', 'transform="translate(43 606) rotate(-90)" class="section"');
text(0, 0, 'EAST SPAWN', 17, dim, 700, 'middle', 'transform="translate(1039 606) rotate(90)" class="section"');

const left = 1093, right = 1538;
const rule = (y) => line(`M${left} ${y}H${right}`, '#3f5963', 1.5);
const heading = (y, name) => text(left, y, name, 17, '#bdd0d3', 700, 'start', 'class="section"');
const column = (x, y, s, bold = false) => text(x, y, s, 18, bold ? paper : dim, bold ? 700 : 500, 'end', 'class="num"');
heading(78, 'DISTANCE BY ROUTE');
text(left, 112, 'Metres from each spawn ring to the centre dot', 17, dim);
rule(141);
for (const [i, name] of ['West', 'East', 'Total'].entries()) column(1372 + i * 83, 174, name);
for (const [i, lane] of lanes.entries()) {
  const y = 218 + 59 * i;
  badge(left + 15, y - 5, lane);
  text(left + 43, y + 1, lane.name, 19, paper, 700);
  const [west, east] = lane.sides.map(length);
  [west, east, west + east].forEach((n, k) => column(1372 + k * 83, y, n.toFixed(1), k === 2));
  rule(y + 21);
}
text(left, 390, 'Totals use unrounded distances.', 16, dim);
heading(449, 'MAP KEY');
rule(469);
function key(row, col, name, draw) {
  const x = left + 19 + col * 226, y = 504 + 54 * row;
  draw(x, y);
  text(x + 32, y + 6, name, 17);
}
key(0, 0, 'Walkable area', (x, y) => rect(x - 16, y - 10, 32, 20, land, 'stroke="#607d86"'));
key(0, 1, 'Raised platform', (x, y) => rect(x - 16, y - 10, 32, 20, 'url(#hatch)'));
key(1, 0, 'Crossover', (x, y) => line(`M${x - 16} ${y}h32`, '#bfd4de', 4, 'stroke-dasharray="4 5"'));
key(1, 1, 'Stairs / ramp', (x, y) => { use('stairs', x - 10, y); use('ramp', x + 11, y); });
key(2, 0, 'Doorway', (x, y) => use('door', x, y, 0, 1.6));
key(2, 1, 'Vault window', (x, y) => use('window', x, y, 0, 1.6));
key(3, 0, 'Spawn point', (x, y) => dot(x, y, 6, paper));
key(3, 1, 'Route start', (x, y) => dot(x, y, 8, ink, lanes[0].color, 4));
rule(703);
text(left, 737, `${level.doors.length} doors  /  ${windows.length} vault windows  /  ${stairs.length} stairs  /  ${ramps.length} ramps`, 16, dim);
heading(799, 'OFFICE UPPER FLOOR');
text(right, 799, '+3.4 m', 19, paper, 700, 'end');
rect(1093, 824, 445, 245, '#172932', 'stroke="#455f6a"');
add(`<path d="${terrain.upper.join('')}" fill="#45616d"/>`);
openings(true);
for (const s of stairs.filter((s) => s.top === 3.4)) {
  use('stairs', ...xy(point(s.start[0] + 2 * s.dir[0], s.start[2] + 2 * s.dir[1]), inset), 180);
}
text(1315, 1055, `${upperDoors.length} doors   /   ${upperWindows.length} window exits`, 15, dim, 500, 'middle');
const [westLink, eastLink] = crossovers.map(({ path }) => length(path).toFixed(1));
text(72, 1120, `West crossover ${westLink} m     /     East crossover ${eastLink} m     /     Yard bridge with ramps ${length(bridge).toFixed(1)} m`, 17, dim);
text(right, 1120, `Recast mesh  ${nav.inputHash()}`, 16, dim, 500, 'end', 'class="num"');
add('</svg>');

const file = new URL('../../docs/depot-routes.svg', import.meta.url);
const drawing = svg.join('\n') + '\n';
if (process.argv.includes('--check')) {
  assert(await readFile(file, 'utf8') === drawing, 'Map is stale. Run node tools/qa/depot_map.mjs');
} else {
  await writeFile(file, drawing);
}
console.log(`Verified ${indices.length / 3} triangles and routes on ${nav.inputHash()}. ${file.pathname}`);

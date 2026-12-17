// Stainless hardware at the promenade and passenger deck. World space,
// metres. The stair ramp and handrail centre lines belong to Level.stairs.
import * as THREE from 'three';
import { platformPosts, quayAds, stopFloor, tramAds } from './TidewayFinish.js';

const zinc = 0xb2c3c6, dark = 0x152431, steel = 0x728897, ivory = 0xebecdf;
const sides = [-1, 1];
const face = s => s > 0 ? 0 : Math.PI;
const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const rust = 0x5e2c15, undercoat = 0x6f7f8c, bare = 0x8f979a, wet = 0x101a24;

// A flat patch laid on a vertical face: points in (u, y) metres, counter-
// clockwise seen from outside. The face is centred on c with outward
// normal n at distance off; u runs to the right as seen from outside.
function facePatch(d, pts, c, n, off, color, kind = 'powder') {
  const ux = n[2], uz = -n[0], pos = [], nrm = [];
  const at = ([u, y]) => [c[0] + n[0] * off + ux * u, y, c[1] + n[2] * off + uz * u];
  for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) {
    pos.push(...at(p));
    nrm.push(n[0], 0, n[2]);
  }
  d.add(geometry(pos, nrm), color, kind);
}
// The same on a level surface: points counter-clockwise in (x, z) with z
// drawn upward.
function floorPatch(d, pts, y, color, kind = 'powder') {
  const pos = [], nrm = [];
  for (let i = 1; i + 1 < pts.length; i++) for (const [x, z] of [pts[0], pts[i + 1], pts[i]]) {
    pos.push(x, y, z);
    nrm.push(0, 1, 0);
  }
  d.add(geometry(pos, nrm), color, kind);
}
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
function geometry(pos, nrm) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}
// An irregular chip: seven points round (u, v), radius r, squashed by k.
function chip(u, v, r, k, seed) {
  return Array.from({ length: 7 }, (_, i) => {
    const a = i / 7 * Math.PI * 2 + rnd(seed, i) * 0.6, q = r * (0.55 + 0.45 * rnd(seed, i + 9));
    return [u + q * Math.cos(a), v + q * k * Math.sin(a)];
  });
}
// A run of rust or water from (u, y) down a face: wide at its source,
// tapering to a point, with a bead where a drip stopped.
function streak(u, y, w, len, bead = 0) {
  const b = y - len;
  return bead ? [[u - w / 2, y], [u - w * 0.18, b + bead], [u - bead * 0.6, b], [u + bead * 0.6, b], [u + w * 0.18, b + bead], [u + w / 2, y]]
    : [[u - w / 2, y], [u - w * 0.1, b], [u + w * 0.1, b], [u + w / 2, y]];
}

// Painted steel columns under the gantry: worn bright on the arrises where
// trolleys and bags catch them, chipped through to primer and rust, rust
// running from the bolts on the kick plate and collar, and dark runs of
// water down from the deck. c is the centre, hw the half widths (x, z),
// h the height and collar the collar's height.
function columnWear(d, c, hw, h, collar, seed) {
  const faces = [[[1, 0, 0], hw[0], hw[1]], [[-1, 0, 0], hw[0], hw[1]], [[0, 0, 1], hw[1], hw[0]], [[0, 0, -1], hw[1], hw[0]]];
  faces.forEach(([n, off, half], f) => {
    const k = seed * 13 + f * 7;
    // Arris wear at both vertical edges, in short worn lengths.
    for (const e of sides) for (let j = 0; j < 4; j++) {
      const y0 = 0.55 + rnd(k + e, j) * (h - 0.9), len = 0.05 + 0.3 * rnd(k + e, j + 4) ** 2, w = 0.006 + 0.008 * rnd(k, j + e);
      const u = e * (half - w / 2);
      facePatch(d, [[u - w / 2, y0], [u + w / 2, y0], [u + w / 2, y0 + len], [u - w / 2, y0 + len]], c, n, off + 0.0015,
        rnd(k, j + 20) < 0.6 ? bare : undercoat, rnd(k, j + 20) < 0.6 ? 'metal' : 'powder');
    }
    // Chips through to primer, some rusting at their centre; most low down.
    for (let j = 0; j < 3; j++) {
      const u = (rnd(k, j + 30) - 0.5) * 2 * (half - 0.06), v = 0.6 + (h - 1) * rnd(k, j + 33) ** 1.8, r = 0.012 + 0.03 * rnd(k, j + 36);
      facePatch(d, chip(u, v, r, 0.6 + 0.6 * rnd(k, j + 39), k + j), c, n, off + 0.0015, undercoat);
      if (rnd(k, j + 42) < 0.6) facePatch(d, chip(u, v, r * 0.5, 0.8, k + j + 50), c, n, off + 0.0025, rust);
    }
    // Bolts on the kick plate and the collar, each with its rust run.
    for (const e of sides) {
      const u = e * Math.min(0.18, half - 0.08);
      for (const [y, o, len] of [[0.3, off + 0.025, 0.24], [collar, off + 0.02, 0.18 + 0.4 * rnd(k, e + 60)]]) {
        const p = [c[0] + n[0] * o + n[2] * u, y, c[1] + n[2] * o - n[0] * u];
        d.bolt(p[0], p[1], p[2], 0.014, 0x7d8486, n[0], 0, n[2]);
        // From the collar the run goes down the paint below it.
        const top = y > 1 ? y - 0.05 : y - 0.012;
        facePatch(d, streak(u, top, 0.03, len * (0.6 + 0.4 * rnd(k, e + 70))), c, n, (y > 1 ? off : o) + 0.0012, rust);
      }
    }
    // Water from the deck soffit runs down and dries in dark tide marks.
    for (let j = 0; j < 3; j++) {
      const u = (rnd(k, j + 80) - 0.5) * 2 * (half - 0.05), len = 0.25 + 0.7 * rnd(k, j + 83);
      if (h - len < collar + 0.1 && h - len > collar - 0.1) continue;
      facePatch(d, streak(u, h - 0.02, 0.012 + 0.02 * rnd(k, j + 86), len, 0.008), c, n, off + 0.0015, wet, 'enamel');
    }
  });
}

function stairs(d, put, s, t) {
  const side = -20 + t * 2.1, rail = side + t * 0.05;
  const xAt = i => s * (18 - 8 * i / 15);
  // Three folded sheets span the four existing posts. The diagonal seam
  // stays just below the sawtooth so it never hides the edge markers.
  for (let i = 0; i < 3; i++) {
    const a = 5*i, start = xAt(a), end = xAt(a+5), z = side + 0.009*t;
    const g = new THREE.PlaneGeometry(1, 1);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const u = p.getX(j) * t * s > 0 ? 0 : 1;
      p.setXYZ(j, u ? end : start, p.getY(j) > 0 ? i + u + 0.01 : 0.009, z);
    }
    g.computeVertexNormals();
    d.add(g, i === 1 ? 0x445a66 : 0x384e5e);
    d.box((start+end)/2, i+0.53, z+0.017*t, Math.hypot(end-start,1), 0.077, 0.042, steel, 'metal', 0, 0, 0, -s*Math.atan(3/8));
    if (i) {
      d.box(start, i/2, z + 0.016*t, 0.063, i, 0.034, steel, 'metal');
      put('spray', (start+end)/2, i/2, z+0.007*t, 2.64, i, face(t),
        {mirror:i === 1, crop:[i === 1 ? 0.06 : 0.61, 0.03, 0.31, 0.89]});
    }
    put('spray', (start+end)/2, 0.077, z+0.01*t, 2.65, 0.13, face(t), {mirror:s===t, crop:[0, 0.66, 0.88, 0.34]});
  }
  // Separate tubular sleeves and end ferrules leave the original rail
  // centre lines and anchor points intact. Offset the pads onto the stringer.
  d.rod([xAt(0), 1, rail], [xAt(15), 4, rail], 0.046, zinc, 'metal', 10);
  d.rod([xAt(0), 0.52, rail], [xAt(15), 3.52, rail], 0.028, zinc, 'metal', 8);
  // The handrail runs on level for 0.25 m past each end, then bends down
  // on a 0.1 m radius so no open tube end faces a passer-by.
  for (const [x, y, out] of [[xAt(0), 1, s], [xAt(15), 4, -s]]) {
    const pts = [[x - out * 0.12, y + out * s * 0.045, rail], [x, y, rail], [x + out * 0.12, y - 0.005, rail], [x + out * 0.25, y - 0.01, rail]];
    for (let k = 1; k <= 4; k++) {
      const a = k / 4 * Math.PI / 2;
      pts.push([x + out * (0.25 + 0.1 * Math.sin(a)), y - 0.11 + 0.1 * Math.cos(a), rail]);
    }
    pts.push([x + out * 0.35, y - 0.2, rail]);
    d.pipe(pts, 0.046, zinc, 'metal', 8, 14);
  }
  for (let i=0; i<=3; i++) {
    const x = xAt(5*i);
    d.rod([x, i+0.012, rail], [x, i+1.01, rail], 0.042, zinc, 'metal', 9);
    // Fillet weld where the post meets the underside of the handrail.
    d.add(new THREE.TorusGeometry(0.044, 0.005, 3, 12).rotateX(Math.PI/2).translate(x, i+0.955, rail), zinc, 'metal');
    d.box(x, i+0.024, side, 0.19, 0.044, 0.31, steel, 'metal');
    d.rod([x, i+0.037, rail], [x, i+0.108, rail], 0.078, zinc, 'metal', 8);
    for (const k of sides) d.bolt(x+0.066*k, i+0.045, rail-0.135*t, 0.022, zinc, 0, 1, 0);
  }
  // Edge strips and recessed lamp backs. Cover the entire run with a
  // separate tread skin and dirty only the exposed nosing and riser.
  for (let i=0; i<15; i++) {
    const x = xAt(i), y = 0.2*(i+1);
    const tone = (i+3*s+t)%4 === 0 ? 0x738493 : 0x657480;
    d.add(new THREE.PlaneGeometry(0.424, 2.075).rotateX(-Math.PI/2)
      .translate(x-s*0.293, y+0.004, -20+t*1.044), tone, 'metal');
    treadWear(d, s, t, i, x, y);
    d.box(x+0.003*s, y-0.052, -20+t*1.52, 0.021, 0.099, 1.03, dark);
    if (i%3) put('spray', x+0.019*s, y-0.035, -20+t*1.52, 0.95, 0.05, s*Math.PI/2, {mirror:!!(i%2)});
    d.add(new THREE.CircleGeometry(0.024, 6).rotateY(face(t))
      .translate(xAt(i+0.55), y-0.164, side+t*0.013), zinc, 'metal');
  }
}

// Wear on one tread of the promenade stairs (front nosing at x, top y):
// carborundum inserts in the aluminium nosing, worn through where feet land,
// the paint scuffed to bare steel in the two walking lines, grit swept to
// the back against the next riser, and below the nosing on the stringer,
// rust from the bolt and a run of water.
function treadWear(d, s, t, i, x, y) {
  const z0 = -20 + t * 0.03, z1 = -20 + t * 2.08, k = (s + 2) * 100 + (t + 2) * 30 + i;
  const lines = [-20 + t * 0.55, -20 + t * 1.6];
  for (const du of [-0.024, 0.016]) {
    // Each insert stops short of the two worn landings.
    const cuts = [z0, ...lines.flatMap(z => [z - t * 0.18, z + t * 0.18]), z1];
    for (let j = 0; j < cuts.length; j += 2) {
      const a = Math.min(cuts[j], cuts[j + 1]), b = Math.max(cuts[j], cuts[j + 1]), xa = x - s * 0.02 + du * s;
      floorPatch(d, rect(xa - 0.006, xa + 0.006, a, b), y + 0.0125, 0x1c1d1e, 'rubber');
    }
  }
  // Paint worn to bare steel where feet land: a few small scuffs near the
  // nosing on each walking line.
  for (const [j, z] of lines.entries()) for (let m = 0; m < 3; m++) {
    const q = j * 3 + m, u = x - s * (0.06 + 0.16 * rnd(k, q)), w = 0.018 + 0.03 * rnd(k, q + 20);
    floorPatch(d, chip(u, z + t * (rnd(k, q + 30) - 0.5) * 0.3, w, 1.4 + rnd(k, q + 40), k * 7 + q), y + 0.0048, 0x7d878c, 'metal');
  }
  // Grit and leaves at the back of the tread.
  const xb = x - s * 0.49;
  for (let j = 0; j < 3; j++) {
    const a = -20 + t * (0.05 + j * 0.68), b = a + t * 0.66, w = 0.02 + 0.03 * rnd(k, j + 6);
    floorPatch(d, rect(xb - w, xb + w, Math.min(a, b), Math.max(a, b)), y + 0.0052, 0x2a2822, 'powder');
  }
  // On the outer stringer, below the bolt and the nosing.
  const side = -20 + t * 2.1, n = [0, 0, t], c = [0, side];
  const ub = t * (s * (18 - 8 * (i + 0.55) / 15));
  facePatch(d, streak(ub, y - 0.19, 0.03, 0.1 + 0.25 * rnd(k, 9)), c, n, 0.012, rust);
  // The stringer's top edge runs 0.19 m below each nosing.
  if (rnd(k, 11) < 0.7) facePatch(d, streak(t * (x - s * 0.04 * rnd(k, 12)), y - 0.2, 0.016, 0.15 + 0.35 * rnd(k, 13), 0.007), c, n, 0.0115, wet, 'enamel');
}

// The quay's timber deck (|x| < 28.5, z -25.8 to -17) lies in boards
// 0.222 m wide running out to the cope, the first joint at x 0.117. Some
// boards have been renewed and are paler, screwed down with new bright
// screws; steel access hatches over the service duct have rusted round
// their bolts; oil and gum mark the walking lines.
const BOARD = 2 / 9, BOARD0 = 0.117;
function quayDeck(d) {
  const top = 0.0155;
  // Renewed boards: [board index, z start, length].
  const renewed = [[-118, -25.7, 2.6], [-117, -24.1, 1.9], [-96, -22.4, 3.1], [-84, -25.5, 1.6], [-61, -25.6, 2.2], [-60, -24.3, 2.1],
    [-29, -25.4, 2.4], [-12, -25.6, 1.8], [17, -24.9, 2.3], [28, -25.6, 2.1], [52, -25.3, 2.8], [53, -23.6, 1.5], [83, -25.6, 2.0], [104, -21.6, 3.4], [119, -25.1, 2.2]];
  renewed.forEach(([k, z0, len], i) => {
    const x0 = BOARD0 + k * BOARD + 0.006, x1 = x0 + BOARD - 0.012, tone = 0.85 + 0.3 * rnd(i, 1);
    d.box((x0 + x1) / 2, top + 0.002, z0 + len / 2, x1 - x0, 0.004, len, new THREE.Color(0x6a5a46).multiplyScalar(tone), 'wood');
    // Two bright screws at each joist, 0.6 m apart.
    for (let z = z0 + 0.3; z < z0 + len - 0.1; z += 0.6) for (const u of [0.05, BOARD - 0.062]) {
      d.add(new THREE.CircleGeometry(0.007, 6).rotateX(-Math.PI / 2).translate(x0 + u, top + 0.0045, z), zinc, 'metal');
    }
  });
  // Access hatches: chequer plate in a frame worn bright, four bolts with
  // rust bleeding into the timber, and two lifting slots.
  for (const [x, z] of [[12.6, -23.6], [-12.6, -23.9], [25.2, -20.6], [-25.2, -21.2], [-5.4, -23.4]]) {
    const k = Math.round(x * 10 + z);
    floorPatch(d, chip(x, z, 0.56, 0.7, k), top + 0.0008, 0x3a2416);
    d.box(x, top + 0.003, z, 0.98, 0.006, 0.68, 0x8a9194, 'metal');
    d.box(x, top + 0.0045, z, 0.9, 0.006, 0.6, 0x4b5154, 'metal');
    for (const a of sides) for (const b of sides) {
      const bx = x + a * 0.4, bz = z + b * 0.25;
      floorPatch(d, chip(bx, bz, 0.035 + 0.03 * rnd(k, a + b * 3), 1, k + a + 2 * b), top + 0.0077, rust);
      d.add(new THREE.CircleGeometry(0.011, 6).rotateX(-Math.PI / 2).translate(bx, top + 0.0079, bz), 0x6d7275, 'metal');
    }
    for (const a of sides) floorPatch(d, rect(x + a * 0.3 - 0.025, x + a * 0.3 + 0.025, z - 0.007, z + 0.007), top + 0.0077, 0x060707, 'laminate');
  }
  // Oil drips where vans stood and dark wet patches, and trodden-in gum.
  for (let i = 0; i < 9; i++) {
    const x = (rnd(i, 3) - 0.5) * 54, z = -25.3 + 7.8 * rnd(i, 4);
    if (Math.abs(Math.abs(x) - 14) < 4.5 && z > -22.5) continue;
    floorPatch(d, chip(x, z, 0.15 + 0.3 * rnd(i, 5), 0.5 + 0.5 * rnd(i, 6), i + 300), top + 0.0006, 0x15120f);
  }
  for (let i = 0; i < 40; i++) {
    const x = (rnd(i, 7) - 0.5) * 20, z = -25.2 + 2.5 * rnd(i, 8) + (rnd(i, 9) < 0.5 ? 0 : 5.5);
    floorPatch(d, chip(x, z, 0.008 + 0.01 * rnd(i, 10), 1, i + 400), top + 0.0006, 0x55575a);
  }
}

// Gangway control cabinets over the three navy blocks on the quay (1.4 by
// 2.8 m, 1.24 high, a gold band at 1.1). Dark grey powder-coated doors with
// hinges, locks and louvres, a hazard-striped plinth and band, a weather
// lid, bolted feet, the operator's panel with its screen and status lamps
// on the side facing the walkway, and the supply conduit down into a duct
// to the cope. Everything stays within 5 cm of the block.
const cabinetGrey = 0x3a454c;
const faceRect = (u0, u1, y0, y1) => [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
function faceStripes(d, c, n, off, u0, u1, y0, y1, pitch = 0.16) {
  const h = y1 - y0, clampU = u => Math.min(u1, Math.max(u0, u));
  for (let u = u0 - h; u < u1; u += pitch) {
    const q = [[u, y0], [u + pitch / 2, y0], [u + pitch / 2 + h, y1], [u + h, y1]].map(([a, y]) => [clampU(a), y]);
    if (q[1][0] - q[0][0] < 1e-3 && q[2][0] - q[3][0] < 1e-3) continue;
    facePatch(d, q, c, n, off, 0x141414);
  }
}
function controlCabinet(d, x, z, s, seed) {
  const c = [x, z], half = { x: 0.7, z: 1.4 };
  const faces = [[[1, 0, 0], half.x, 2.8], [[-1, 0, 0], half.x, 2.8], [[0, 0, 1], half.z, 1.4], [[0, 0, -1], half.z, 1.4]];
  const world = (n, off, u, y) => [x + n[0] * off + n[2] * u, y, z + n[2] * off - n[0] * u];
  for (const [n, h, w] of faces) {
    const front = n[0] === -s;
    // Plinth: galvanised kick with yellow and black stripes.
    facePatch(d, faceRect(-w / 2 - 0.004, w / 2 + 0.004, 0, 0.12), c, n, h + 0.004, 0xc99a24);
    faceStripes(d, c, n, h + 0.0055, -w / 2 - 0.004, w / 2 + 0.004, 0, 0.12);
    // Stripes over the gold band too, so it reads as a warning band.
    faceStripes(d, c, n, h + 0.0115, -w / 2 - 0.01, w / 2 + 0.01, 1.035, 1.165);
    facePatch(d, faceRect(-w / 2, w / 2, 1.165, 1.22), c, n, h + 0.004, cabinetGrey);
    // Doors with 12 mm shadow gaps; the navy block shows in the gaps.
    const count = w > 2 ? 3 : 1, dw = (w - 0.04) / count;
    for (let k = 0; k < count; k++) {
      const u0 = -w / 2 + 0.02 + k * dw + 0.006, u1 = u0 + dw - 0.012, id = seed * 10 + k + n[0] * 3 + n[2] * 5;
      const tone = new THREE.Color(cabinetGrey).multiplyScalar(0.9 + 0.2 * rnd(id, 1));
      facePatch(d, faceRect(u0, u1, 0.135, 1.02), c, n, h + 0.004, tone);
      // Road grime splashed up the bottom of each door.
      facePatch(d, [[u0, 0.135], [u1, 0.135], [u1, 0.24 + 0.08 * rnd(id, 2)], [(u0 + u1) / 2, 0.3 + 0.1 * rnd(id, 3)], [u0, 0.22 + 0.08 * rnd(id, 4)]], c, n, h + 0.0045, 0x262b2c);
      // Three hinges on the left, a quarter-turn lock on the right.
      for (const y of [0.25, 0.58, 0.91]) d.rod(world(n, h + 0.012, u0 + 0.012, y - 0.04), world(n, h + 0.012, u0 + 0.012, y + 0.04), 0.008, 0x8a9194, 'metal', 6);
      const [lx, , lz] = world(n, h + 0.016, u1 - 0.05, 0.62);
      d.box(lx, 0.62, lz, Math.abs(n[2]) * 0.03 + 0.012, 0.11, Math.abs(n[0]) * 0.03 + 0.012, 0xb9c0c3, 'stainless', 0.005);
      // Louvres near the top of the long-side doors.
      if (w > 2) for (let j = 0; j < 5; j++) {
        const [vx, , vz] = world(n, h + 0.01, (u0 + u1) / 2, 0.86 + j * 0.025);
        d.box(vx, 0.86 + j * 0.025, vz, Math.abs(n[2]) * 0.32 + 0.008, 0.006, Math.abs(n[0]) * 0.32 + 0.008, 0x262d31, 'powder', 0, 0, n[2] * 0.5, -n[0] * 0.5);
      }
      // A rust run from the bottom fixing.
      if (rnd(id, 5) > 0.4) {
        const u = u0 + 0.05 + (u1 - u0 - 0.1) * rnd(id, 6);
        d.bolt(...world(n, h + 0.006, u, 0.16), 0.008, 0x7a8287, ...n);
        facePatch(d, streak(u, 0.15, 0.014, 0.05 + 0.05 * rnd(id, 7), 0.003), c, n, h + 0.0075, rust);
      }
    }
    // Cleats bolting the cabinet to the deck at each end of the face.
    for (const e of sides) {
      const [fx, , fz] = world(n, h + 0.022, e * (w / 2 - 0.08), 0.03);
      d.box(fx, 0.03, fz, Math.abs(n[2]) * 0.1 + 0.04, 0.03, Math.abs(n[0]) * 0.1 + 0.04, 0x8a9194, 'metal');
      d.bolt(...world(n, h + 0.03, e * (w / 2 - 0.08), 0.048), 0.011, 0x9aa1a5, 0, 1, 0);
    }
    if (!front) continue;
    // Operator's panel on the middle door: a framed window over the screen,
    // status lamps, a label and an emergency stop on a yellow plate.
    const o = h + 0.004;
    facePatch(d, faceRect(-0.23, 0.23, 0.64, 0.98), c, n, o + 0.006, 0x1e2427);
    facePatch(d, faceRect(-0.2, 0.2, 0.67, 0.95), c, n, o + 0.009, 0x0b1013, 'glass');
    facePatch(d, faceRect(-0.16, 0.06, 0.74, 0.88), c, n, o + 0.01, new THREE.Color(0x5ec8ff).multiplyScalar(1.5), 'light');
    facePatch(d, faceRect(-0.15, 0.05, 0.84, 0.87), c, n, o + 0.0105, new THREE.Color(0xdff4ff).multiplyScalar(2.2), 'light');
    for (let j = 0; j < 4; j++) facePatch(d, faceRect(-0.14, -0.02 - 0.03 * (j % 2), 0.765 + j * 0.018, 0.773 + j * 0.018), c, n, o + 0.0105, new THREE.Color(0xbfe8ff).multiplyScalar(1.8), 'light');
    [[0x46ff7a, 3], [0xffb43a, 2.4], [0xff3b2a, 0.25 + 2 * (seed === 1)]].forEach(([hex, k], j) => {
      const [px, , pz] = world(n, o + 0.016, 0.13, 0.86 - j * 0.05);
      d.box(px, 0.86 - j * 0.05, pz, 0.022, 0.022, 0.022, new THREE.Color(hex).multiplyScalar(k), 'light', 0.008);
    });
    facePatch(d, faceRect(-0.18, 0.12, 0.99, 1.012), c, n, o + 0.003, 0xe4e4dc);
    for (let j = 0; j < 4; j++) facePatch(d, faceRect(-0.17 + j * 0.07, -0.12 + j * 0.07, 0.996, 1.006), c, n, o + 0.0035, 0x1a1c1e);
    facePatch(d, [[0.15, 0.99], [0.21, 0.99], [0.18, 1.017]], c, n, o + 0.003, 0xe2b11a);
    facePatch(d, faceRect(-0.07, 0.07, 0.42, 0.56), c, n, o + 0.006, 0xe2b11a);
    const [ex, , ez] = world(n, o + 0.024, 0, 0.49);
    d.rod([ex - n[0] * 0.016, 0.49, ez - n[2] * 0.016], [ex + n[0] * 0.016, 0.49, ez + n[2] * 0.016], 0.034, 0xc4201a, 'enamel', 14);
  }
  // Weather lid, 30 mm proud all round.
  d.box(x, 1.232, z, 1.46, 0.026, 2.86, cabinetGrey, 'powder', 0.008);
  if (z > -20) return;
  // Supply conduit down the seaward face, clipped every 0.3 m, into a
  // steel duct cover that runs to the cope.
  const cx = x + s * 0.5, cz = z - half.z - 0.026;
  d.rod([cx, 1.0, cz], [cx, 0.05, cz], 0.022, 0x9aa3a6, 'metal', 10);
  for (let y = 0.25; y < 1; y += 0.3) d.box(cx, y, cz + 0.008, 0.06, 0.02, 0.04, 0x7d8589, 'metal');
  d.box(cx, 0.035, cz - 0.02, 0.07, 0.04, 0.07, 0x7d8589, 'metal', 0.01);
  d.box(cx, 0.03, cz - 0.31, 0.18, 0.03, 0.54, 0x6c7377, 'metal', 0.004);
  for (let k = 0; k < 4; k++) d.bolt(cx + (k % 2 ? 0.07 : -0.07), 0.046, cz - 0.1 - 0.4 * (k >> 1), 0.008, 0x9aa1a5, 0, 1, 0);
}

// Profiled steel sheet over the fixed bay doors under the deck, modelled
// rather than textured so its ridges hold up close: 76 mm pitch, 18 mm
// deep, painted dark slate, with a lap joint at mid height and screw rows
// on the crests along both rails. Faces +z or -z (nz), centred on x, y, z.
function corrugatedSheet(d, x, y, z, w, h, nz, color = 0x3f4b55) {
  const pitch = 0.076, amp = 0.009, k = 2 * Math.PI / pitch, n = Math.round(w / pitch) * 4;
  const f = u => amp * Math.sin(k * (u + w / 2)), df = u => amp * k * Math.cos(k * (u + w / 2));
  const pos = [], nrm = [];
  const P = (u, v) => [x + u, y + v, z + nz * f(u)];
  const N = u => { const a = -df(u), l = Math.hypot(a, 1); return [a / l, 0, nz / l]; };
  for (let i = 0; i < n; i++) {
    const u0 = -w / 2 + i * w / n, u1 = u0 + w / n;
    const quad = [[u0, -h / 2], [u1, -h / 2], [u1, h / 2], [u0, h / 2]];
    const order = nz > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const j of order) { pos.push(...P(...quad[j])); nrm.push(...N(quad[j][0])); }
  }
  d.add(geometry(pos, nrm), color, 'powder');
  // The lap: the upper sheet's edge, a shade lighter, over the lower one.
  d.box(x, y + 0.05, z + nz * (amp + 0.003), w, 0.012, 0.004, 0x4a5761, 'powder');
  // Screws on every second crest along the rails and the lap.
  for (const v of [-h / 2 + 0.06, 0.03, h / 2 - 0.06]) {
    for (let u = -w / 2 + pitch * 0.25; u < w / 2 - 0.02; u += pitch * 2) {
      const b = [x + u, y + v, z + nz * (amp + 0.002)];
      d.bolt(...b, 0.0065, 0x9aa1a5, 0, 0, nz);
    }
  }
  // Rust bleeds from a few of the bottom screws.
  for (let i = 0; i < 8; i++) {
    const u = -w / 2 + pitch * 0.25 + pitch * 2 * Math.floor(rnd(i, w * 10) * (w / pitch / 2 - 1));
    const len = 0.05 + 0.12 * rnd(i, 3);
    d.box(x + u, y - h / 2 + 0.06 - len / 2, z + nz * (amp + 0.0015), 0.006, len, 0.002, rust, 'powder');
  }
}

export function pierFittings(d, put) {
  for (const s of sides) for (const t of sides) corrugatedSheet(d, s * 6.19, 1.29, -18.2 + t * 0.233, 4.7, 2.33, t);
  quayDeck(d);
  let cab = 0;
  for (const [x, z, s] of [[21, -23.8, 1], [-21, -23.8, -1], [-22.15, -15.5, -1]]) controlCabinet(d, x, z, s, cab++);
  // The painted columns under the gantry and the larger quay pylons.
  let seed = 0;
  for (const x of [-8.9, -3.48, 3.48, 8.9]) for (const z of [-21.8, -18.2]) columnWear(d, [x, z], [0.25, 0.25], 2.72, 1.877, seed++);
  for (const s of sides) columnWear(d, [s * 2, -20 - s], [0.57, 0.7], 2.67, 1.843, seed++);
  // The seaward windbreak and its fittings are gone: the quay railing in
  // TidewayHarbour stands on the cope instead.
  for (const s of sides) for (const t of sides) stairs(d, put, s, t);
  // LED panels under the passenger deck light the quay below. They face
  // down, so the lamp bake cannot leak through the deck onto its top.
  for (const s of sides) {
    const x = s * 5.6, y = 2.72;
    d.box(x, y - 0.03, -20, 0.36, 0.06, 1.3, 0x3a4248, 'metal');
    d.add(new THREE.PlaneGeometry(0.3, 1.2).rotateX(Math.PI / 2).translate(x, y - 0.061, -20),
      new THREE.Color(0xdfeeff).multiplyScalar(16), 'light');
    for (const k of sides) d.box(x, y - 0.062, -20 + k * 0.6, 0.32, 0.004, 0.02, 0x2a3036, 'metal');
  }
}

// A cast channel with slotted covers. Keep the upper flange flush with
// the platform markers. Covers share a narrow cell on the paperwork sheet.
// y lifts it onto the raised tram platform.
function drain(d, put, x, z, count, y = 0) {
  const width=count*0.52;
  d.box(x, y + 0.012, z, width, 0.013, 0.17, steel, 'metal');
  for (let i=0; i<count; i++) put.flat('drain', x-width/2+0.26+i*0.52, y + 0.019, z, 0.14, 0.518, Math.PI/2);
}

export function platformFittings(d, put) {
  // Narrow aluminium canopies shade each bank of tram lights. The end
  // caps interrupt the pink diffuser at the replaceable tube joints.
  d.box(0,4.883,10.528,41,.036,.108,steel,'metal');
  d.box(0,4.814,10.525,41,.019,.078,dark,'metal');
  for (let j=-8; j<=8; j++) {
    d.box(j*2.4,4.85,10,.102,.134,1.135,steel,'metal');
  }
  // Hooded fluorescent cases light the wall maps and advertising bays.
  for (const s of sides) {
    for (const bay of [7.9,12.98]) {
      const x = s*bay;
      d.box(x,3.694,10.367,3.04,.128,.378,dark);
      d.box(x,3.629,10.486,2.874,.064,.096,steel,'metal');
      d.box(x,3.61,10.447,2.796,.058,.187,new THREE.Color(0xffe0ae).multiplyScalar(2.8),'light');
    }
    d.level.interiorLight(11.55*s,3.15,11.62,0xffce97,9.8,6.4);
    d.level.interiorLight(17.46*s,3.17,11.27,0xffdfb8,7.3,5.9);
  }
  // The platform drain runs along the raised stop's level stretch.
  drain(d, put, 0, 13.84, 81, stopFloor(0, 13.84));
  for (const s of sides) {
    drain(d, put, 14*s, -17.386, 16);
    for (const k of sides) {
      // Platform-facing steel splash guards. Rust runs from the returns,
      // while the middle catches lighter abrasion from passengers' bags.
      const x = k*7.9, z = 10.21*s;
      put('spray', x, 0.446, z, 3.88, 0.876, face(s), {mirror:k===s});
      put('spray', x, 4.219, z, 3.88, 1.18, face(s), {mirror:k!==s, crop:[0, 0, 0.94, 0.62]});
      for (const dx of [-1.25, 0, 1.25]) d.box(x+dx, 0.452, z, 0.019, 0.883, 0.013, steel);
      d.box(x, 0.873, z, 3.95, 0.046, 0.129, zinc, 'metal');
      d.box(x, 0.086, z, 3.91, 0.142, 0.061, steel, 'metal');
      // Stainless splash guards either side of the gate hall entrances. The
      // lobby side stays clean; the rust spray and hazard chevrons belong on
      // the platform face, outside the lobby.
      {
        const centre=9*k, w=4, wall=33.25*s, outside=32.75*s;
        d.box(33*s, 0.007, centre, 0.93, 0.014, w, dark, 'metal');
        for (let j=-3; j<=3; j++) d.box(33*s+j*0.116, 0.015, centre, 0.014, 0.007, w-0.03, steel);
        for (const t of sides) {
          const u=centre+t*(w/2+0.35);
          d.box(wall+s*0.021, 0.388, u, 0.066, 0.752, 0.636, steel, 'metal');
          d.box(outside-s*0.015, 0.388, u, 0.03, 0.752, 0.636, steel, 'metal');
          put('spray', outside-s*0.032, 0.388, u, 0.631, 0.741, -s*Math.PI/2, {mirror:k!==t,
            crop: t===k ? [0.05, 0.22, 0.37, 0.78] : [0.66, 0.02, 0.34, 0.96]});
          d.box(wall+s*0.012, 2.163, u+t*0.021, 0.031, 2.689, 0.028, steel, 'metal');
          const corner=centre+t*(w/2+0.05);
          put('edge', outside-s*0.006, 0.946, corner, 0.284, 0.076, -s*Math.PI/2, {roll:Math.PI/2});
          for (const h of [0.794, 2.996]) d.add(new THREE.CircleGeometry(0.023, 6)
            .rotateY(s*Math.PI/2).translate(wall+s*0.038, h, corner), zinc, 'metal');
        }
        // A shared lip, light diffuser and the contactless ticket pictogram.
        d.box(wall+s*0.068, 3.751, centre, 0.198, 0.069, w+0.204, dark);
        d.box(wall+s*0.096, 3.713, centre, 0.124, 0.024, w-0.04, ivory, 'light');
        const reader=33.25*s, u=centre+k*(w/2+0.799);
        d.box(reader+s*0.048, 1.317, u, 0.116, 0.537, 0.364, steel, 'metal');
        d.box(reader+s*0.117, 1.317, u, 0.041, 0.481, 0.302, dark);
        put('tap', reader+s*0.141, 1.358, u, 0.247, 0.247, s*Math.PI/2);
        d.box(reader+s*0.145, 1.173, u, 0.038, 0.035, 0.213, 0x6fffd5, 'light');
        d.box(reader+s*0.015, 0.559, u, 0.043, 1.01, 0.068, steel, 'metal');
      }
    }
    for (const u of platformPosts) {
      d.box(u, 0.474, 10.278*s, 0.578, 0.924, 0.039, steel, 'metal');
      put('spray', u, 0.474, 10.302*s, 0.565, 0.912, face(s), {mirror:u<0});
    }
    for (const [x, z] of [...tramAds(s), ...quayAds(s)]) {
      // Totems on the raised tram platform stand on its floor.
      const y = stopFloor(x, z);
      for (const f of sides) {
        const front=x+f*0.23;
        put('spray', front+f*0.032, y + 0.126, z, 1.557, 0.22, f*Math.PI/2, {mirror:s===f});
        for (const k of sides) {
          d.box(front, y + 1.58, z+k*0.701, 0.038, 2.607, 0.034, steel, 'metal');
          d.add(new THREE.CircleGeometry(0.028, 6)
            .rotateY(f*Math.PI/2).translate(front+f*0.035, y + 0.116, z+k*0.614), zinc, 'metal');
        }
      }
    }
  }
}

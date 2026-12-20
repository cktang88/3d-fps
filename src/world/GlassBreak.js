// Breakable glazing on every map.
//
// After the level is built, every mesh drawn with a glass material is split
// into its panes: connected pieces of geometry, merged with the thin edge
// faces and back faces that share their slab. A pane keeps its world-space
// triangles for exact ray tests, the vertex ranges it occupies in the merged
// batch, and any glass collider that stands in it. Nothing in the built level
// changes at load, so the visibility bake, the lamp bake and the probe caches
// see the same scene as before.
//
// A hit leaves a crack decal (annealed glass: a hole with radial cracks;
// tempered and laminated glass: a spider web) and spends the pane's strength.
// At zero the pane shatters: its vertices collapse to a point in the merged
// buffer (one bufferSubData of its range), its colliders are disabled, shards
// or tempered cubes fall from it, a jagged border stays in the frame and a
// break sounds. Every pool is created and drawn once while loading, so live
// play creates no program, texture or render target. A new match restores
// every pane.
//
// Panes wider than a curtain-wall light are often a single quad in the batch.
// Those carry an overlay of cells (same material, same attributes, one extra
// draw), collapsed until the first cell breaks, so one shot never drops a
// whole facade.
import * as THREE from 'three';
import { brokenProfile, edgeGlass, edgeStrip, looseChip } from './GlazingEdge.js';
import { G, groups } from '../core/Physics.js';
import { instanceUpdates } from '../render/InstanceUpdates.js';
import { MOVE } from '../game/Player.js';

// hp: strength in weapon damage. A rifle round does 17-36, a buckshot pellet
// up to 18 (eight a shot), a sniper round 80-130.
export const GLASS_TYPES = {
  // Annealed float glass: shop fronts, curtain walls, house and depot windows.
  // A round punches a clean hole ringed by radial cracks; it falls as blades.
  plate: { hp: 80, frame: 0, decal: [0.26, 0.4], shards: 1, cubes: 0, teeth: 1, tint: [0.86, 0.94, 0.95] },
  // Toughened safety glass: car side and rear lights, tram saloon windows,
  // glass door leaves. A hit spiders it; it crumbles into small cubes.
  tempered: { hp: 44, frame: 1, decal: [0.3, 0.46], shards: 0.15, cubes: 1, teeth: 0.12, tint: [0.82, 0.92, 0.9] },
  // Laminated glass: windscreens and the tram cab fronts. Spiders widely and
  // takes many rounds; it gives way in sheets with a ragged edge.
  laminated: { hp: 120, frame: 2, decal: [0.34, 0.52], shards: 0.7, cubes: 0.5, teeth: 0.6, tint: [0.8, 0.9, 0.88] },
  // Thin interior glazing: vending fronts, cases, covers, broken remnants.
  thin: { hp: 26, frame: 3, decal: [0.14, 0.22], shards: 0.8, cubes: 0, teeth: 0.8, tint: [0.9, 0.95, 0.96] },
};

const FITTING = /lens|tail|lamp|light|bulb|reflector|indicator/i;
const NAME_RULES = [
  [/screen(?!-cover)|windscreen/i, 'laminated'],
  [/car|privacy|tram|leaf|exit|door/i, 'tempered'],
  [/vend|cover|case|cabinet/i, 'thin'],
  [/glass|glaz|window|ridgeView/i, 'plate'],
];
const MIN_AREA = 0.012; // m²: smaller glass pieces are lamp lenses and beads
// A single quad larger than this is cut into curtain-wall cells.
const CELL_U = 2.2, CELL_V = 2.6;
const MAX_TRIS = 4000;
const BEHIND_GAP = 0.45; // m: a solid box this close behind a window is the wall it is set in
const BEHIND_MIN_AREA = 0.3; // m²
const SAMPLES = [[0, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
const BEHIND_REACH = 3; // m: how far behind the glass to collect boxes for the walk
const THROUGH_DEPTH = 1.0; // m: a host box thinner than this is cut right through by a broken pane
const EMBED = 2.4; // m past a solid impact to look for glass set inside that solid
const SOLID_MAX_TRIS = 6000; // an unbatched level mesh larger than this is not probed for room depth
const DEPTH_REACH = 14; // m to look for a room's back wall
const DEPTH_BUDGET_MS = 1; // per frame, for the background room-depth probes
// A broken window a body fits through: wide enough to line a crouched body
// (0.7 m) up in, tall enough for it lifted over the sill, with a sill a vault
// reaches from the floor in front (Level.wall's rule for open windows).
const CLIMB_W = 0.9;
const CLIMB_H = MOVE.crouchHeight + 0.16;
const CLIMB_SILL = 1.25;
const CLIMB_STEP = 0.3; // m: a sill this low is stepped over, not vaulted
const VEHICLE = /car|tram|bus|van\b|truck|lorry|vehicle/i;

/** Mark a material as breakable glass of a type, or `null` to keep it out. */
export function markGlass(material, type = 'plate', opts = {}) {
  if (!material) return material;
  material.userData.glass = type === null ? false : { type, ...opts };
  return material;
}

/** The breakable type of a material, or null. */
export function glassTypeOf(material, surfaceOf) {
  if (!material) return null;
  const mark = material.userData?.glass;
  if (mark === false) return null;
  if (mark) return mark.type;
  const name = material.name || '';
  const glass = surfaceOf?.get?.(material) === 'glass' || /glass|glaz/i.test(name);
  if (!glass || FITTING.test(name)) return null;
  for (const [re, type] of NAME_RULES) if (re.test(name)) return type;
  return 'plate';
}

// ------------------------------------------------------------------ geometry

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
const _m = new THREE.Matrix4(), _quat = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const _col = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);
const _spin = new THREE.Quaternion();

function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// Möller-Trumbore, either face. Returns t or -1.
function rayTri(o, d, tris, k) {
  const ax = tris[k], ay = tris[k + 1], az = tris[k + 2];
  const e1x = tris[k + 3] - ax, e1y = tris[k + 4] - ay, e1z = tris[k + 5] - az;
  const e2x = tris[k + 6] - ax, e2y = tris[k + 7] - ay, e2z = tris[k + 8] - az;
  const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return -1;
  const inv = 1 / det;
  const tx = o.x - ax, ty = o.y - ay, tz = o.z - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
  if (v < 0 || u + v > 1) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}

// rayTri over an indexed position array (a, b, c: offsets of the corners).
function rayIdx(o, d, p, a, b, c) {
  const ax = p[a], ay = p[a + 1], az = p[a + 2];
  const e1x = p[b] - ax, e1y = p[b + 1] - ay, e1z = p[b + 2] - az;
  const e2x = p[c] - ax, e2y = p[c + 1] - ay, e2z = p[c + 2] - az;
  const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return -1;
  const inv = 1 / det;
  const tx = o.x - ax, ty = o.y - ay, tz = o.z - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
  if (v < 0 || u + v > 1) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}

function rayBox(o, d, box, maxD) {
  let t0 = 0, t1 = maxD;
  for (const ax of ['x', 'y', 'z']) {
    const inv = 1 / d[ax];
    let a = (box.min[ax] - o[ax]) * inv, b = (box.max[ax] - o[ax]) * inv;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return false;
  }
  return true;
}

// Connected pieces of a triangle range. Indexed geometry joins along shared
// vertices; triangle soup joins along coincident positions.
function components(geo, start, count) {
  const pos = geo.attributes.position, index = geo.index;
  const parent = new Int32Array(pos.count).map((_, i) => i);
  const find = a => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  const vert = t => (index ? index.getX(t) : t);
  if (!index) {
    const seen = new Map();
    for (let t = start; t < start + count; t++) {
      const i = vert(t);
      const key = Math.round(pos.getX(i) * 2000) + ',' + Math.round(pos.getY(i) * 2000) + ',' + Math.round(pos.getZ(i) * 2000);
      const j = seen.get(key);
      if (j === undefined) seen.set(key, i); else join(j, i);
    }
  }
  for (let t = start; t + 2 < start + count; t += 3) { join(vert(t), vert(t + 1)); join(vert(t), vert(t + 2)); }
  const groups = new Map();
  for (let t = start; t + 2 < start + count; t += 3) {
    const r = find(vert(t));
    let g = groups.get(r);
    if (!g) groups.set(r, g = []);
    g.push(vert(t), vert(t + 1), vert(t + 2));
  }
  return [...groups.values()];
}

// World-space triangles and a fitted frame for one piece.
function measure(mesh, corners) {
  const pos = mesh.geometry.attributes.position, world = mesh.matrixWorld;
  const tris = new Float32Array(corners.length * 3);
  let nx = 0, ny = 0, nz = 0, area = 0;
  let xx=0, xy=0, xz=0, yy=0, yz=0, zz=0;
  for (let i = 0; i < corners.length; i++) {
    _a.fromBufferAttribute(pos, corners[i]).applyMatrix4(world);
    tris[i * 3] = _a.x; tris[i * 3 + 1] = _a.y; tris[i * 3 + 2] = _a.z;
  }
  for (let k = 0; k < tris.length; k += 9) {
    _a.fromArray(tris, k); _b.fromArray(tris, k + 3); _c.fromArray(tris, k + 6);
    _e1.subVectors(_b, _a); _e2.subVectors(_c, _a); _p.crossVectors(_e1, _e2);
    const A = _p.length() / 2;
    area += A;
    // Area-weighted normal second moment. Opposite faces contribute
    // equally and the narrow perpendicular returns do not tilt a slab.
    if (A>1e-12) {
      const {x,y,z}=_p, w=.25/A;
      xx+=x*x*w; xy+=x*y*w; xz+=x*z*w;
      yy+=y*y*w; yz+=y*z*w; zz+=z*z*w;
    }
    // Faces of a slab point both ways. Fold them onto one side.
    if (nx * _p.x + ny * _p.y + nz * _p.z < 0) _p.negate();
    nx += _p.x; ny += _p.y; nz += _p.z;
  }
  const n = new THREE.Vector3(nx, ny, nz);
  if (n.lengthSq() < 1e-12) n.set(0, 0, 1);
  n.normalize();
  // Refine the folded mean only if a single family of parallel faces
  // dominates. Keep the mean on curved glass and complex assemblies.
  if (area>1e-12 && tris.length>18) {
    for (let i=0;i<7;i++) {
      const {x,y,z}=n;
      _a.set(xx*x+xy*y+xz*z,xy*x+yy*y+yz*z,xz*x+yz*y+zz*z);
      if (_a.dot(n) < .85*area) break;
      n.copy(_a).normalize();
    }
  }
  const u = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0).addScaledVector(n, -n.x).normalize() : new THREE.Vector3().crossVectors(UP, n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < tris.length; k += 3) {
    _a.fromArray(tris, k);
    const d = [_a.dot(u), _a.dot(v), _a.dot(n)];
    for (let j = 0; j < 3; j++) { if (d[j] < lo[j]) lo[j] = d[j]; if (d[j] > hi[j]) hi[j] = d[j]; }
  }
  const c = new THREE.Vector3().addScaledVector(u, (lo[0] + hi[0]) / 2).addScaledVector(v, (lo[1] + hi[1]) / 2).addScaledVector(n, (lo[2] + hi[2]) / 2);
  return { tris, n, u, v, c, hu: (hi[0] - lo[0]) / 2, hv: (hi[1] - lo[1]) / 2, hn: (hi[2] - lo[2]) / 2, area };
}

function inside(f, p, pad = 0.03, padN = 0.06) {
  _v.subVectors(p, f.c);
  return Math.abs(_v.dot(f.u)) <= f.hu + pad && Math.abs(_v.dot(f.v)) <= f.hv + pad && Math.abs(_v.dot(f.n)) <= f.hn + padN;
}

// Is p inside an opening region (see _opening), with some slack?
function inRegion(r, p, pad = 0) {
  const dx = p.x - r.c.x, dy = p.y - r.c.y, dz = p.z - r.c.z;
  const s = dx * r.n.x + dy * r.n.y + dz * r.n.z;
  if (s < r.lo - pad || s > r.hi + pad) return false;
  return Math.abs(dx * r.u.x + dy * r.u.y + dz * r.u.z) <= r.hu + pad && Math.abs(dx * r.v.x + dy * r.v.y + dz * r.v.z) <= r.hv + pad;
}

const thick = (he, ax, n) => 2 * (he[0] * Math.abs(ax[0].dot(n)) + he[1] * Math.abs(ax[1].dot(n)) + he[2] * Math.abs(ax[2].dot(n)));

// Entry and exit distances [t0, t1] of the ray o + d * side * t (box-local,
// unit d) through the box of half extents he, or null if it misses or
// starts inside.
function slab(o, d, side, he) {
  let t0 = 0, t1 = Infinity;
  const O = [o.x, o.y, o.z], D = [d.x * side, d.y * side, d.z * side];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(D[k]) < 1e-9) { if (Math.abs(O[k]) > he[k]) return null; continue; }
    let a = (-he[k] - O[k]) / D[k], b = (he[k] - O[k]) / D[k];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0 > 0 ? [t0, t1] : null;
}

function boxOf(tris) {
  const box = new THREE.Box3();
  for (let k = 0; k < tris.length; k += 3) box.expandByPoint(_a.fromArray(tris, k));
  return box.expandByScalar(0.004);
}

// ------------------------------------------------------------------ textures

// Four 256 px crack frames in a 512 px atlas: a hole with radial cracks
// (annealed), a spider web (tempered), a wide laminated web, a small star.
function crackAtlas() {
  const S = 256, W = S * 2, a = new Float32Array(W * W), w = new Float32Array(W * W);
  const plot = (ox, oy, x, y, alpha, white) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (oy + (y | 0)) * W + ox + (x | 0);
    if (alpha > a[i]) { a[i] = alpha; w[i] = white; }
  };
  const line = (ox, oy, x0, y0, x1, y1, width, alpha, white = 1) => {
    const len = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(len * 1.5));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      const r = Math.max(0.5, width);
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= r + 0.5) plot(ox, oy, x + dx, y + dy, alpha * Math.min(1, r + 0.5 - d), white);
      }
    }
  };
  const crack = (ox, oy, rnd, ang, r0, r1, width, alpha, branch) => {
    let x = S / 2 + Math.cos(ang) * r0, y = S / 2 + Math.sin(ang) * r0, a0 = ang;
    const seg = 7 + rnd() * 6;
    for (let r = r0; r < r1; r += seg) {
      a0 += (rnd() - 0.5) * 0.35;
      const nx = x + Math.cos(a0) * seg, ny = y + Math.sin(a0) * seg;
      const k = 1 - (r - r0) / (r1 - r0);
      line(ox, oy, x, y, nx, ny, width * (0.4 + 0.6 * k), alpha * (0.45 + 0.55 * k));
      if (branch && rnd() < 0.12) crack(ox, oy, rnd, a0 + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.5), r, Math.min(r1, r + (r1 - r) * 0.5), width * 0.6, alpha * 0.8, false);
      x = nx; y = ny;
    }
  };
  const rings = (ox, oy, rnd, spokes, radii, alpha) => {
    for (const R of radii) {
      for (let i = 0; i < spokes.length; i++) {
        if (rnd() < 0.25) continue;
        const a0 = spokes[i], a1 = spokes[(i + 1) % spokes.length] + (i + 1 === spokes.length ? Math.PI * 2 : 0);
        const r0 = R * (0.9 + rnd() * 0.2), r1 = R * (0.9 + rnd() * 0.2);
        // A web strand sags inward between two spokes.
        const mid = (a0 + a1) / 2, rm = (r0 + r1) / 2 * (0.86 + rnd() * 0.08);
        line(ox, oy, S / 2 + Math.cos(a0) * r0, S / 2 + Math.sin(a0) * r0, S / 2 + Math.cos(mid) * rm, S / 2 + Math.sin(mid) * rm, 0.7, alpha);
        line(ox, oy, S / 2 + Math.cos(mid) * rm, S / 2 + Math.sin(mid) * rm, S / 2 + Math.cos(a1) * r1, S / 2 + Math.sin(a1) * r1, 0.7, alpha);
      }
    }
  };
  const disc = (ox, oy, rnd, r, alpha, white, ragged) => {
    for (let y = -r - 3; y <= r + 3; y++) for (let x = -r - 3; x <= r + 3; x++) {
      const ang = Math.atan2(y, x), edge = r * (1 + ragged * Math.sin(ang * 7 + rnd() * 0.3) * 0.5);
      const d = Math.hypot(x, y);
      if (d < edge + 1) plot(ox, oy, S / 2 + x, S / 2 + y, alpha * Math.min(1, edge + 1 - d), white);
    }
  };
  const frames = [
    (ox, oy, rnd) => { // annealed: frosted cone, dark hole, 7-11 radial cracks and a partial ring
      disc(ox, oy, rnd, 15, 0.75, 0.9, 0.25);
      const n = 7 + ((rnd() * 5) | 0), spokes = [];
      for (let i = 0; i < n; i++) spokes.push((i + rnd() * 0.6) / n * Math.PI * 2);
      for (const s of spokes) crack(ox, oy, rnd, s, 12, 70 + rnd() * 52, 1.3, 0.95, true);
      rings(ox, oy, rnd, spokes, [26 + rnd() * 8], 0.55);
      disc(ox, oy, rnd, 6, 1, 0.05, 0.2);
    },
    (ox, oy, rnd) => { // tempered: dense spokes, many rings, frosted centre
      disc(ox, oy, rnd, 11, 0.85, 0.95, 0.3);
      const n = 16 + ((rnd() * 6) | 0), spokes = [];
      for (let i = 0; i < n; i++) spokes.push((i + rnd() * 0.5) / n * Math.PI * 2);
      for (const s of spokes) crack(ox, oy, rnd, s, 8, 110 + rnd() * 15, 1.1, 0.9, true);
      rings(ox, oy, rnd, spokes, [16, 26, 38, 52, 68, 86, 104], 0.6);
      disc(ox, oy, rnd, 4, 1, 0.08, 0.2);
    },
    (ox, oy, rnd) => { // laminated: a star and wide concentric web, no hole through the interlayer
      disc(ox, oy, rnd, 18, 0.9, 1, 0.35);
      const n = 12 + ((rnd() * 5) | 0), spokes = [];
      for (let i = 0; i < n; i++) spokes.push((i + rnd() * 0.6) / n * Math.PI * 2);
      for (const s of spokes) crack(ox, oy, rnd, s, 14, 100 + rnd() * 25, 1.5, 0.95, true);
      rings(ox, oy, rnd, spokes, [24, 34, 48, 66, 90], 0.7);
      disc(ox, oy, rnd, 5, 1, 0.15, 0.2);
    },
    (ox, oy, rnd) => { // thin: a small star
      disc(ox, oy, rnd, 9, 0.7, 0.9, 0.3);
      const n = 5 + ((rnd() * 4) | 0);
      for (let i = 0; i < n; i++) crack(ox, oy, rnd, (i + rnd() * 0.7) / n * Math.PI * 2, 8, 60 + rnd() * 50, 1.1, 0.9, false);
      disc(ox, oy, rnd, 4, 1, 0.05, 0.2);
    },
  ];
  frames.forEach((draw, k) => draw((k % 2) * S, (k >> 1) * S, seeded(97 + k * 31)));
  const data = new Uint8Array(W * W * 4);
  for (let i = 0; i < W * W; i++) {
    const c = Math.round(255 * (0.12 + 0.88 * w[i]));
    data[i * 4] = c; data[i * 4 + 1] = Math.min(255, c + 4); data[i * 4 + 2] = Math.min(255, c + 6);
    data[i * 4 + 3] = Math.round(255 * a[i]);
  }
  const t = new THREE.DataTexture(data, W, W);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Backing patches use an affine unit triangle in XY.
function unitTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0.5, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  return g;
}

// ------------------------------------------------------------------ pools

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), IDENTITY = new THREE.Matrix4();

class InstancePool {
  constructor(scene, geometry, material, max, name, extra) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.name = name;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, ZERO); this.mesh.setColorAt(i, _col.setRGB(1, 1, 1)); }
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 4;
    this.max = max;
    this.mesh.count = 0;
    this.uploadMatrices = instanceUpdates(this.mesh.instanceMatrix);
    this.uploadExtra = instanceUpdates(extra ?? this.mesh.instanceColor);
    this.dirty = false;
    scene.add(this.mesh);
  }

  set(i, m, color) {
    this.mesh.setMatrixAt(i, m);
    if (color) this.mesh.setColorAt(i, color);
    this.dirty = true;
  }

  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.uploadMatrices(this.mesh.count);
    this.uploadExtra(this.mesh.count);
  }
}

const sheetGauge = type => type === 'laminated' ? .006 : type === 'thin' ? .002 : .004;

// Distance from the pivot to the lowest cut, including half the sheet
// thickness. Rotate up into local space and project the four corners of
// GlazingEdge.looseChip instead of colliding a point at the pivot.
function chipSupport({q,s,split}) {
  _v.copy(UP).applyQuaternion(_quat.copy(q).conjugate()).multiply(s);
  const {x,y,z}=_v;
  return .5*Math.abs(z)-Math.min(x*split.x-.5*y, .5*x+y*split.y, x*split.z+.5*y, -.5*x+y*split.w);
}

// Falling pieces: CPU integrated, packed into the instance range each frame.
class FallPool extends InstancePool {
  constructor(scene, geometry, material, max, name) {
    super(scene, geometry, material, max, name);
    this.uploadExtra = instanceUpdates(this.mesh.instanceColor, geometry.attributes.split);
    this.items = [];
  }

  spawn(p, vel, spin, sx, sy, sz, floor, color, life, basis) {
    if (this.items.length >= this.max) this.items.shift();
    const q = new THREE.Quaternion().setFromAxisAngle(Z_AXIS, Math.random()*Math.PI*2);
    if (basis) q.premultiply(basis);
    const shift = () => .88*(Math.random()-.5);
    const split = new THREE.Vector4(shift(),shift(),shift(),shift());
    this.items.push({ p: p.clone(), v: vel.clone(), w: spin.clone(), q, split, s: new THREE.Vector3(sx, sy, sz),
      floor, color: color.clone(), life, age: 0, flat: false, rest: false, slot: -1 });
  }

  update(dt) {
    const items = this.items;
    let n = 0, matrices = false, colors = false;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.age += dt;
      if (it.age > it.life) continue;
      // Sleeping shards still age. Refresh their transforms when they start
      // shrinking or when an expired or evicted piece shifts the packed slots.
      const fade = Math.min(1, (it.life - it.age) / 1.2);
      if (it.rest && it.slot === n && fade === 1) {
        items[n++] = it;
        continue;
      }
      if (!it.rest) {
        if (!it.flat) it.v.y -= 9.81 * dt;
        it.v.multiplyScalar(Math.exp((it.flat ? -18 : -.15)*dt));
        it.p.addScaledVector(it.v, dt);
        const w = it.w.length();
        if (w > 1e-4) it.q.premultiply(_quat.setFromAxisAngle(_v.copy(it.w).divideScalar(w), w * dt));
        const clearance=it.flat ? 0 : chipSupport(it);
        if (!it.flat && it.p.y < it.floor + clearance) {
          it.p.y = it.floor + clearance;
          if (Math.abs(it.v.y) < 1.2) {
            // Tip onto whichever face is closer, keeping the landing heading.
            _v.copy(Z_AXIS).applyQuaternion(it.q);
            if (_v.y < 0) _v.negate();
            it.q.premultiply(_quat.setFromUnitVectors(_v, UP)).normalize();
            it.v.y = 0;
            it.w.set(0, 0, 0);
            it.flat=true;
          } else {
            it.v.y *= -0.25; it.v.x *= 0.4; it.v.z *= 0.4; it.w.multiplyScalar(0.5);
          }
        }
      }
      _s.copy(it.s).multiplyScalar(fade);
      if (it.flat) {
        it.p.y=it.floor+.5*_s.z;
        it.rest=it.v.lengthSq()<.0004;
      }
      _m.compose(it.p, it.q, _s);
      this.mesh.setMatrixAt(n, _m);
      matrices = true;
      if (it.slot !== n) {
        this.mesh.setColorAt(n, it.color);
        const s=it.split;
        this.mesh.geometry.attributes.split.setXYZW(n,s.x,s.y,s.z,s.w);
        it.slot = n;
        colors = true;
      }
      items[n++] = it;
    }
    items.length = n;
    this.mesh.count = n;
    if (matrices) this.uploadMatrices(n);
    if (colors) this.uploadExtra(n);
    return n;
  }

  clear() { this.items.length = 0; this.mesh.count = 0; }
}

// ------------------------------------------------------------------ the system

export class GlassBreak {
  constructor(game, { scene = game.renderer?.scene, level = game.level, physics = game.physics } = {}) {
    this.game = game;
    this.scene = scene;
    this.level = level;
    this.physics = physics;
    this.panes = [];
    this.sheets = [];
    this.skipped = { fittings: 0, tiny: 0, trims: 0 };
    this.cells = new Map();
    this._stamp = 0;
    this._dirtyAttrs = new Set();
    this.broken = 0;
    this.hits = 0;
    // Broken windows a body can climb through: vault entries read by
    // Player._tryWindow, and the solid boxes cut around their openings.
    this.climbs = [];
    this._cuts = new Map(); // host handle -> { col, data, holes, pieces }
    this._pieceHost = new Map(); // piece handle -> host handle
    this._build();
    this._riders();
    this._linkColliders();
    this._hosts();
    // Room depths for holes in solids and for the doorways a body may climb.
    this._depthQueue = this.panes.filter(p => p.openings || p.colliders.length).reverse();
    this._index();
    this._twins();
    this._makePools();
    this._loadSounds();
    if (typeof window !== 'undefined') window.__glass = this;
  }

  // -------------------------------------------------------------- registry
  _build() {
    const root = this.level?.group;
    if (!root) return;
    root.updateMatrixWorld(true);
    const surfaceOf = this.level.mats?.surfaceOf;
    const meshes = [];
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || !o.geometry?.attributes?.position) return;
      if (/^prop_/.test(o.name) || o.userData.glassCells) return;
      if (o.geometry.attributes.position.isInterleavedBufferAttribute) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m, mi) => {
        const detail = o.name === 'detail-glass';
        const type = detail ? 'plate' : glassTypeOf(m, surfaceOf);
        if (!type) return;
        const geo = o.geometry, total = geo.index ? Math.min(geo.index.count, o.userData.mainCount ?? Infinity) : geo.attributes.position.count;
        const ranges = Array.isArray(o.material) ? geo.groups.filter(g => g.materialIndex === mi).map(g => [g.start, Math.min(g.count, total - g.start)]) : [[0, total]];
        meshes.push({ mesh: o, material: m, type, detail, ranges, opts: m.userData?.glass || {} });
      });
    });
    // Opaque level surfaces, for finding the back wall of a room seen
    // through a hole cut in a coarse collider (see _depths).
    this.solids = [];
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || !o.geometry?.index || Array.isArray(o.material)) return;
      if (/^prop_/.test(o.name) || o.userData.glassCells || o.name === 'detail-glass') return;
      const m = o.material, pos = o.geometry.attributes.position;
      if (!pos || pos.isInterleavedBufferAttribute || m.transparent || m.alphaTest > 0 || glassTypeOf(m, surfaceOf)) return;
      const tiles = o.userData.batchRanges;
      const count = Math.min(o.geometry.index.count, o.userData.mainCount ?? Infinity);
      if (!tiles && count > SOLID_MAX_TRIS * 3) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const world = !o.matrixWorld.equals(IDENTITY);
      this.solids.push({ mesh: o, tiles: tiles ?? [{ box: o.geometry.boundingBox, start: 0, end: count }], world,
        box: world ? o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld) : o.geometry.boundingBox });
    });
    for (const src of meshes) this._split(src);
    // Films and marks printed on a pane go with it.
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position || Array.isArray(o.material)) return;
      if (!(o.material.userData?.glassAttach || /manifestation/.test(o.material.name || ''))) return;
      this._attach(o);
    });
  }

  _attach(mesh) {
    const geo = mesh.geometry, total = geo.index ? Math.min(geo.index.count, mesh.userData.mainCount ?? Infinity) : geo.attributes.position.count;
    for (const corners of components(geo, 0, total)) {
      const f = measure(mesh, corners);
      const pane = this.panes.find(p => inside(p, f.c, 0.02, 0.03 + p.hn));
      if (!pane) continue;
      (pane.attached ??= []).push({ attr: geo.attributes.position, verts: new Uint32Array([...new Set(corners)]).sort(), orig: null, mesh });
    }
  }

  _split({ mesh, material, type, detail, ranges, opts }) {
    const geo = mesh.geometry, color = geo.attributes.color;
    const pieces = [];
    for (const [start, count] of ranges) {
      for (const corners of components(geo, start, count)) {
        if (corners.length / 3 > MAX_TRIS) { this.skipped.trims++; continue; }
        const f = measure(mesh, corners);
        // The detail layer's glossy finish is also used for polished metal.
        // Only its dark, flat, sheet-sized pieces are glazing.
        if (detail) {
          let lum = 0;
          if (color) for (const i of corners) lum += 0.2126 * color.getX(i) + 0.7152 * color.getY(i) + 0.0722 * color.getZ(i);
          lum /= corners.length;
          if (!color || lum > 0.035 || f.hn > 0.004 || f.area < 0.08 || Math.min(f.hu, f.hv) < 0.12) { this.skipped.trims++; continue; }
        }
        pieces.push({ corners, f });
      }
    }
    // Thin edge faces and back faces belong to the slab they bound.
    pieces.sort((a, b) => b.f.area - a.f.area);
    const groups = [];
    for (const piece of pieces) {
      const pf = piece.f;
      const host = groups.find(g => {
        if (!inside(g.f, pf.c)) return false;
        const facing = Math.abs(pf.n.dot(g.f.n));
        // A back face or duplicate of the same light.
        if (facing > 0.9) return pf.hu <= g.f.hu + 0.03 && pf.hv <= g.f.hv + 0.03 && pf.area <= g.f.area * 1.05;
        // An edge face, as wide as the slab is thick.
        return Math.min(pf.hu, pf.hv) <= 0.06;
      });
      if (host) { host.parts.push(piece); continue; }
      groups.push({ f: pf, parts: [piece] });
    }
    for (const g of groups) {
      const area = g.f.area;
      if (area < MIN_AREA) { this.skipped.tiny++; continue; }
      const corners = g.parts.flatMap(p => p.corners);
      const f = g.parts.length > 1 ? measure(mesh, corners) : g.f;
      // Slabs report both faces; the pane's area is one face.
      const faceArea = g.parts.length > 1 ? Math.max(...g.parts.map(p => p.f.area)) : area;
      const verts = new Uint32Array([...new Set(corners)]).sort();
      const refs = [{ attr: geo.attributes.position, verts, orig: null, mesh }];
      const pane = this._pane({ type: opts.type ?? type, f, area: faceArea, refs, material, mesh, opts, flat: f.hn < 0.05 });
      // One quad across several lights: give it cells.
      const quads = !detail && pane.flat && (f.hu * 2 > CELL_U * 1.2 || f.hv * 2 > CELL_V * 1.15) ? this._quads(mesh, g.parts, pane) : null;
      if (quads?.length) this._sheet(pane, mesh, quads);
      else this.panes.push(pane);
    }
  }

  _pane({ type, f, area, refs, material, mesh, opts, flat }) {
    const def = GLASS_TYPES[type] ?? GLASS_TYPES.plate;
    return {
      id: -1, type, def, ...f, area, refs, material, mesh, flat, backed: opts.backed, tint: opts.tint,
      box: boxOf(f.tris), hp: def.hp * (opts.strength ?? 1), maxHp: def.hp * (opts.strength ?? 1),
      broken: false, colliders: [], decals: [], teeth: null, sheet: null,
    };
  }

  // The four-corner faces of a slab that lie in its plane, each with its
  // corners ordered (-u,-v) (+u,-v) (-u,+v) (+u,+v) and its source winding.
  // Edge faces are left out: they vanish with the source quad.
  _quads(mesh, parts, pane) {
    const pos = mesh.geometry.attributes.position, world = mesh.matrixWorld, out = [];
    for (const part of parts) {
      if (Math.abs(part.f.n.dot(pane.n)) < 0.95) continue;
      const unique = [...new Set(part.corners)];
      if (unique.length !== 4 || part.corners.length !== 6) return null;
      const uv = unique.map(i => { _a.fromBufferAttribute(pos, i).applyMatrix4(world).sub(pane.c); return [_a.dot(pane.u), _a.dot(pane.v), i]; });
      const pick = (su, sv) => uv.reduce((best, q) => (q[0] * su + q[1] * sv > best[0] * su + best[1] * sv ? q : best))[2];
      const order = [pick(-1, -1), pick(1, -1), pick(-1, 1), pick(1, 1)];
      if (new Set(order).size !== 4) return null;
      // Does (c00, c10, c11) wind like the source's first triangle?
      const [i0, i1, i2] = part.corners;
      _a.fromBufferAttribute(pos, i0); _b.fromBufferAttribute(pos, i1); _c.fromBufferAttribute(pos, i2);
      const src = new THREE.Vector3().crossVectors(_e1.subVectors(_b, _a), _e2.subVectors(_c, _a));
      _a.fromBufferAttribute(pos, order[0]); _b.fromBufferAttribute(pos, order[1]); _c.fromBufferAttribute(pos, order[3]);
      const ours = new THREE.Vector3().crossVectors(_e1.subVectors(_b, _a), _e2.subVectors(_c, _a));
      out.push({ order, flip: ours.dot(src) < 0 });
    }
    return out;
  }

  // Cut a single big quad (and its back face) into cells. The overlay
  // starts collapsed; the source quad draws until the first cell breaks.
  _sheet(pane, mesh, quads) {
    const geo = mesh.geometry, mark = pane.material.userData.glass || {};
    const cols = Math.max(1, mark.cols ?? Math.round(pane.hu * 2 / CELL_U + 0.25));
    const rows = Math.max(1, mark.rows ?? Math.round(pane.hv * 2 / CELL_V + 0.25));
    if (cols * rows === 1) return this.panes.push(pane);
    const names = Object.keys(geo.attributes);
    const out = Object.fromEntries(names.map(k => [k, []]));
    const index = [];
    const cells = Array.from({ length: cols * rows }, () => ({ verts: [], tris: [] }));
    for (const { order: [c00, c10, c01, c11], flip } of quads) {
      const lerp = (k, fu, fv) => {
        const a = geo.attributes[k], r = [];
        const integer = !(a.array instanceof Float32Array || a.array instanceof Float64Array);
        for (let j = 0; j < a.itemSize; j++) {
          const x00 = a.array[c00 * a.itemSize + j], x10 = a.array[c10 * a.itemSize + j];
          const x01 = a.array[c01 * a.itemSize + j], x11 = a.array[c11 * a.itemSize + j];
          const x = (x00 * (1 - fu) + x10 * fu) * (1 - fv) + (x01 * (1 - fu) + x11 * fu) * fv;
          r.push(integer ? Math.round(x) : x);
        }
        return r;
      };
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const cell = cells[r * cols + q], base = out.position.length / 3;
        for (const [fu, fv] of [[q / cols, r / rows], [(q + 1) / cols, r / rows], [q / cols, (r + 1) / rows], [(q + 1) / cols, (r + 1) / rows]]) {
          for (const k of names) out[k].push(...lerp(k, fu, fv));
        }
        const tri = flip ? [[0, 3, 1], [0, 2, 3]] : [[0, 1, 3], [0, 3, 2]];
        for (const t of tri) { index.push(base + t[0], base + t[1], base + t[2]); cell.tris.push(base + t[0], base + t[1], base + t[2]); }
        cell.verts.push(base, base + 1, base + 2, base + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    for (const k of names) {
      const a = geo.attributes[k];
      g.setAttribute(k, new THREE.BufferAttribute(new a.array.constructor(out[k]), a.itemSize, a.normalized));
    }
    g.setIndex(index);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const overlay = new THREE.Mesh(g, mesh.material);
    overlay.name = 'glassCells:' + mesh.name;
    overlay.userData.glassCells = true;
    overlay.matrixAutoUpdate = false;
    overlay.renderOrder = mesh.renderOrder;
    overlay.receiveShadow = mesh.receiveShadow;
    overlay.castShadow = false;
    overlay.layers.mask = mesh.layers.mask;
    overlay.onBeforeRender = mesh.onBeforeRender;
    overlay.onAfterRender = mesh.onAfterRender;
    overlay.raycast = () => {};
    // A child follows the batch's visibility (PVS) and transform.
    mesh.add(overlay);
    overlay.updateMatrixWorld(true);
    const sheet = { pane, overlay, cells: [], cols, rows, split: false };
    const P = g.attributes.position;
    const faces = quads.length;
    for (const cell of cells) {
      const f = measure(overlay, cell.tris);
      const sub = this._pane({ type: pane.type, f, area: f.area / faces, refs: [{ attr: P, verts: new Uint32Array(cell.verts), orig: null, mesh: overlay }],
        material: pane.material, mesh: overlay, opts: mark, flat: true });
      sub.sheet = sheet;
      sub.cell = sheet.cells.length;
      sheet.cells.push(sub);
      this.panes.push(sub);
      // Start collapsed: the source quad draws.
      this._collapse(sub.refs, sub.c);
    }
    this.sheets.push(sheet);
  }

  // Glass colliders that stand in a pane break with it. A collider across
  // several panes is cut into one piece per pane (and solid pieces where
  // no pane is), before the first physics step.
  _linkColliders() {
    const ph = this.physics;
    if (!ph?.colliderData) return;
    const list = [];
    for (const [handle, data] of ph.colliderData) {
      if (data.surface !== 'glass') continue;
      const col = ph.world.getCollider(handle);
      if (!col || col.shapeType() !== ph.R.ShapeType.Cuboid) continue;
      list.push({ col, data });
    }
    this.unlinked = 0;
    for (const { col, data } of list) {
      const t = col.translation(), r = col.rotation(), h = col.halfExtents();
      const c = new THREE.Vector3(t.x, t.y, t.z), q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
      const ax = [new THREE.Vector3(1, 0, 0).applyQuaternion(q), new THREE.Vector3(0, 1, 0).applyQuaternion(q), new THREE.Vector3(0, 0, 1).applyQuaternion(q)];
      const he = [h.x, h.y, h.z];
      // A blocker box can stand a little proud of the glass it stands for
      // (tram windscreens): allow more slack across its thin axis.
      const thinAx = he.indexOf(Math.min(...he));
      const touching = this.panes.filter(p => {
        _v.subVectors(p.c, c);
        for (let k = 0; k < 3; k++) if (Math.abs(_v.dot(ax[k])) > he[k] + (k === thinAx ? 0.45 : 0.15)) return false;
        return true;
      });
      const near = touching.filter(p => !p.ridesOn || !touching.includes(p.ridesOn));
      if (!near.length) { this.unlinked++; continue; }
      if (near.length === 1) {
        data.glass = true; data.glassPanes = near;
        near[0].colliders.push(col);
        continue;
      }
      // Cut across the two broad axes.
      const thin = he.indexOf(Math.min(...he)), A = (thin + 1) % 3, B = (thin + 2) % 3;
      const span = (p, k) => {
        _v.subVectors(p.c, c);
        const m = _v.dot(ax[k]), e = Math.abs(p.u.dot(ax[k])) * p.hu + Math.abs(p.v.dot(ax[k])) * p.hv;
        return [Math.max(-he[k], m - e), Math.min(he[k], m + e)];
      };
      const cuts = k => {
        const iv = near.map(p => span(p, k)).sort((a, b) => a[0] - b[0]), merged = [];
        for (const s of iv) { const last = merged[merged.length - 1]; if (last && s[0] < last[1] - 0.02) last[1] = Math.max(last[1], s[1]); else merged.push([...s]); }
        const edges = [-he[k]];
        for (let i = 1; i < merged.length; i++) edges.push((merged[i - 1][1] + merged[i][0]) / 2);
        edges.push(he[k]);
        return edges;
      };
      const ea = cuts(A), eb = cuts(B);
      ph.world.removeRigidBody(col.parent());
      ph.colliderData.delete(col.handle);
      for (let i = 0; i + 1 < ea.length; i++) for (let j = 0; j + 1 < eb.length; j++) {
        const a0 = ea[i], a1 = ea[i + 1], b0 = eb[j], b1 = eb[j + 1];
        const mid = c.clone().addScaledVector(ax[A], (a0 + a1) / 2).addScaledVector(ax[B], (b0 + b1) / 2);
        const half = [0, 0, 0]; half[thin] = he[thin]; half[A] = (a1 - a0) / 2; half[B] = (b1 - b0) / 2;
        const owners = near.filter(p => { const sa = span(p, A), sb = span(p, B); return sa[0] < a1 - 0.01 && sa[1] > a0 + 0.01 && sb[0] < b1 - 0.01 && sb[1] > b0 + 0.01; });
        const piece = ph.addStaticBox(mid, new THREE.Vector3(...half), q, { ...data, ...(owners.length ? { glass: true, glassPanes: owners } : {}) });
        if (data.clip) ph.colliderData.get(piece.handle).clip = true;
        for (const p of owners) p.colliders.push(piece);
      }
    }
  }

  // Glass set into a solid collider (car bodies, booth boxes, a façade wall
  // with no room behind it): the round stops in the solid, but it still
  // breaks the pane it passes on the way in. Remember which solids hold
  // each pane so bullet() can look that far past the impact.
  _hosts() {
    const ph = this.physics;
    if (!ph?.colliderData || !this.panes.length) return;
    // Plain box tests: the query pipeline may not hold the level's colliders
    // before the first world step.
    const behind = [];
    const pts = this.panes.map(p => {
      const t = p.tris;
      return [p.c, new THREE.Vector3((t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3)];
    });
    const q = new THREE.Quaternion(), qr = new THREE.Quaternion(), c = new THREE.Vector3();
    const ax = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const [handle, data] of ph.colliderData) {
      if (data.clip || data.glass) continue;
      const col = ph.world.getCollider(handle);
      if (!col || col.shapeType() !== ph.R.ShapeType.Cuboid) continue;
      const t = col.translation(), r = col.rotation(), h = col.halfExtents();
      c.set(t.x, t.y, t.z); qr.set(r.x, r.y, r.z, r.w); q.copy(qr).invert();
      ax[0].set(1, 0, 0).applyQuaternion(qr); ax[1].set(0, 1, 0).applyQuaternion(qr); ax[2].set(0, 0, 1).applyQuaternion(qr);
      const he = [h.x, h.y, h.z], reach = Math.hypot(h.x, h.y, h.z);
      this.panes.forEach((p, i) => {
        if (p.c.distanceTo(c) > reach + 2) return;
        for (const pt of pts[i]) {
          _v.subVectors(pt, c).applyQuaternion(q);
          if (Math.abs(_v.x) <= h.x && Math.abs(_v.y) <= h.y && Math.abs(_v.z) <= h.z) {
            (p.hosts ??= new Set()).add(handle);
            (p.openings ??= []).push({ handle, region: this._opening(p, c, ax, he) });
            return;
          }
        }
        // A window whose wall collider stands flush behind it, or a hand's
        // breadth back (a recessed shop door, hall glazing drawn on the face
        // of the wall box): the hole goes through that wall too. Display
        // glass (cases, vending fronts, covers) and small lights keep their wall.
        if (p.type === 'thin' || p.area < BEHIND_MIN_AREA || Math.abs(p.n.y) > 0.5) return;
        // Rays from the middle and from four points across the pane: a wall
        // is cut where any of them meets it; a deep block only if it stands
        // behind the whole pane (it stands for a room, not a pillar).
        _q.copy(p.n).applyQuaternion(q);
        const deep = thick(he, ax, p.n) > THROUGH_DEPTH;
        for (const side of [1, -1]) {
          let t0 = Infinity, t1 = -Infinity, n = 0;
          for (const [a, b] of SAMPLES) {
            _v.copy(p.c).addScaledVector(p.u, a * p.hu).addScaledVector(p.v, b * p.hv).sub(c).applyQuaternion(q);
            const hit = slab(_v, _q, side, he);
            if (!hit || hit[0] > BEHIND_REACH) continue;
            n++; t0 = Math.min(t0, hit[0]); t1 = Math.max(t1, hit[1]);
          }
          if (n && (!deep || n === SAMPLES.length)) (behind[i] ??= []).push({ handle, side, t0, t1, deep });
        }
      });
    }
    // Walk out from each face of the glass: a wall within a hand's breadth
    // is cut through, and so is the next one behind it (a shop's front wall,
    // then the block standing for the shop's interior). A deep block is
    // opened on its near face only: a round goes in and meets its far side.
    behind.forEach((list, i) => {
      if (!list) return;
      const p = this.panes[i];
      for (const side of [1, -1]) {
        const mine = list.filter(b => b.side === side).sort((a, b) => a.t0 - b.t0);
        let reach = BEHIND_GAP, wall = 0;
        for (const b of mine) {
          if (b.t0 > reach) break;
          const far = b.deep ? Math.max(b.t0, wall) + 0.06 : b.t1 + 0.03;
          (p.hosts ??= new Set()).add(b.handle);
          (p.openings ??= []).push({ handle: b.handle, region: { c: p.c, u: p.u, v: p.v, n: p.n, hu: p.hu + 0.01, hv: p.hv + 0.01, lo: side > 0 ? -0.06 : -far, hi: side > 0 ? far : 0.06 } });
          if (b.deep) break;
          wall = Math.max(wall, b.t1);
          reach = Math.max(reach, b.t1 + BEHIND_GAP);
        }
      }
    });
  }

  // The hole a broken pane leaves in the solid box that holds it, as a slab
  // across the pane's rectangle: [lo, hi] along its normal from its plane.
  // A thin host (a façade wall, a tram bulkhead, a booth partition) is cut
  // right through. A deep one (a car body) only from the pane out to its
  // nearer face, so the round enters the cabin and meets the far side.
  _opening(p, c, ax, he) {
    const m = _p.subVectors(c, p.c).dot(p.n);
    let R = 0;
    for (let k = 0; k < 3; k++) R += he[k] * Math.abs(ax[k].dot(p.n));
    const pad = 0.03, deep = 2 * R > THROUGH_DEPTH;
    let lo = m - R - pad, hi = m + R + pad;
    if (deep) { if (hi < -lo) lo = -0.06; else hi = 0.06; }
    return { c: p.c, u: p.u, v: p.v, n: p.n, hu: p.hu + 0.01, hv: p.hv + 0.01, lo, hi };
  }

  // Distance from the pane's plane to the drawn surfaces behind it on each
  // side ([+n, -n]), probed through five points of the pane. A side where
  // fewer than three probes meet anything is open (Infinity).
  _depths(pane) {
    const gen = this._depthsGen(pane);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return r.value;
  }

  // The same as a generator that yields every few thousand triangles, so
  // update() can spread the probes over frames.
  *_depthsGen(pane) {
    const out = [];
    const o = new THREE.Vector3(), d = new THREE.Vector3();
    for (const side of [1, -1]) {
      let far = 0, n = 0;
      for (const [a, b] of SAMPLES) {
        o.copy(pane.c).addScaledVector(pane.u, a * pane.hu).addScaledVector(pane.v, b * pane.hv).addScaledVector(pane.n, side * 0.05);
        d.copy(pane.n).multiplyScalar(side);
        const t = yield* this._visualRay(o, d, DEPTH_REACH);
        if (t !== null) { n++; far = Math.max(far, t + 0.05); }
      }
      out.push(n >= 3 ? far : Infinity);
    }
    return out;
  }

  // First opaque level triangle along the ray, by the static batches' tiles.
  *_visualRay(origin, dir, maxD) {
    let work = 0;
    let best = null;
    const lo = new THREE.Vector3(), ld = new THREE.Vector3(), inv = new THREE.Matrix4();
    for (const { mesh, tiles, world, box } of this.solids ?? []) {
      if (!rayBox(origin, dir, box, best ?? maxD)) continue;
      // In a moved mesh's own space the direction keeps its length, so t
      // stays a world distance.
      let o = origin, d = dir;
      if (world) {
        inv.copy(mesh.matrixWorld).invert();
        o = lo.copy(origin).applyMatrix4(inv);
        d = ld.copy(origin).add(dir).applyMatrix4(inv).sub(o);
      }
      const pos = mesh.geometry.attributes.position.array, idx = mesh.geometry.index.array;
      for (const r of tiles) {
        const lim = best ?? maxD;
        if ((work += 8) >= 2000) { work = 0; yield; }
        if (!rayBox(o, d, r.box, lim)) continue;
        for (let k = r.start; k + 2 < r.end; k += 3) {
          const t = rayIdx(o, d, pos, idx[k] * 3, idx[k + 1] * 3, idx[k + 2] * 3);
          if (t > 1e-4 && t < (best ?? maxD)) best = t;
          if (++work >= 2000) { work = 0; yield; }
        }
      }
    }
    return best;
  }

  // Small glass mounted on a bigger pane (a notice case on a shelter wall)
  // rides on it: it goes when its host shatters, and it does not hold the
  // host's collider shut.
  _riders() {
    const P = this.panes, ext = (o, ax) => Math.abs(o.u.dot(ax)) * o.hu + Math.abs(o.v.dot(ax)) * o.hv;
    for (const p of P) {
      const r = Math.hypot(p.hu, p.hv);
      for (const o of P) {
        if (o === p || o.area > 0.6 * p.area || (o.sheet && o.sheet === p.sheet)) continue;
        _v.subVectors(o.c, p.c);
        if (_v.lengthSq() > r * r || Math.abs(_v.dot(p.n)) > 0.25 || Math.abs(o.n.dot(p.n)) < 0.98) continue;
        if (Math.abs(_v.dot(p.u)) + ext(o, p.u) > p.hu + 0.05 || Math.abs(_v.dot(p.v)) + ext(o, p.v) > p.hv + 0.05) continue;
        (p.riders ??= []).push(o);
        o.ridesOn = p;
      }
    }
  }

  // Coincident duplicates (one window modelled twice by two builders) break
  // together, or the survivor would keep the opening shut.
  _twins() {
    for (const p of this.panes) {
      const key = (Math.floor(p.c.x / 4) + 4096) * 8192 + (Math.floor(p.c.z / 4) + 4096);
      for (const o of this.cells.get(key) ?? []) {
        if (o === p || o.sheet !== p.sheet && (o.sheet || p.sheet)) continue;
        if (o.c.distanceTo(p.c) > 0.1 || Math.abs(o.n.dot(p.n)) < 0.98) continue;
        if (Math.abs(o.area - p.area) > 0.15 * Math.max(o.area, p.area)) continue;
        // Closely spaced doors can enclose a solid backing. Breaking one
        // cover leaves the one facing the other side of the case intact.
        if (p.material.userData?.glass?.independent || o.material.userData?.glass?.independent) continue;
        (p.twins ??= []).push(o);
      }
    }
  }

  _index() {
    this.panes.forEach((p, i) => (p.id = i));
    this.cells.clear();
    for (const p of this.panes) {
      const x0 = Math.floor(p.box.min.x / 4), x1 = Math.floor(p.box.max.x / 4);
      const z0 = Math.floor(p.box.min.z / 4), z1 = Math.floor(p.box.max.z / 4);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const key = (x + 4096) * 8192 + (z + 4096);
        (this.cells.get(key) ?? this.cells.set(key, []).get(key)).push(p);
      }
    }
    this._seen = new Uint32Array(this.panes.length);
  }

  _makePools() {
    const scene = this.scene;
    if (!scene) return;
    const crackMap = crackAtlas();
    // The cracks catch light like the glass: low roughness, a faint
    // emissive floor so they read at night.
    this.crackMat = new THREE.MeshStandardMaterial({
      name: 'glassCrack', map: crackMap, emissiveMap: crackMap, emissive: new THREE.Color(0.06, 0.065, 0.07),
      transparent: true, depthWrite: false, roughness: 0.18, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const crackGeo = new THREE.PlaneGeometry(1, 1);
    this.crackFrames = new THREE.InstancedBufferAttribute(new Float32Array(256), 1).setUsage(THREE.DynamicDrawUsage);
    crackGeo.setAttribute('iFrame', this.crackFrames);
    this.crackMat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float iFrame;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vec2 glassFrame = vec2(mod(iFrame, 2.0), floor(iFrame / 2.0));
          #ifdef USE_MAP
            vMapUv = (vMapUv + glassFrame) * 0.5;
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = (vEmissiveMapUv + glassFrame) * 0.5;
          #endif`);
    };
    this.crackMat.customProgramCacheKey = () => 'glassCrack';
    // Crack colour stays white. Only transforms and atlas frames change.
    this.cracks = new InstancePool(scene, crackGeo, this.crackMat, 256, 'glassCracks', this.crackFrames);
    this.cracks.mesh.renderOrder = 5;
    this.crackOwner = new Int32Array(256).fill(-1);
    this.crackNext = 0;

    this.shardMat = edgeGlass(false,true);
    this.shardMat.name = 'glassShard';
    this.level?.mats?.surfaceOf?.set?.(this.shardMat, 'glass');
    // The dark of an unlit room behind a broken facade light.
    this.backMat = new THREE.MeshStandardMaterial({
      name:'glassBacking', color:new THREE.Color(.2,.23,.24), roughness:.64, transparent:true,
      opacity:.93, depthWrite:false, side:THREE.DoubleSide,
    });
    this.backMat.forceSinglePass=true;
    this.level?.mats?.surfaceOf?.set?.(this.backMat, 'glass');
    this.shards = new FallPool(scene, looseChip(480), this.shardMat, 480, 'glassShards');
    this.cubes = new FallPool(scene, looseChip(640), this.shardMat, 640, 'glassCubes');
    const strip = edgeStrip(1024);
    this.teeth = new InstancePool(scene, strip, edgeGlass(true), 1024, 'glassTeeth');
    this.teeth.uploadExtra = instanceUpdates(this.teeth.mesh.instanceColor, strip.attributes.inset);
    this.level?.mats?.surfaceOf?.set?.(this.teeth.mesh.material, 'glass');
    this.backing = new InstancePool(scene, unitTriangle(), this.backMat, 128, 'glassBacking');
    this.teethNext = 0; this.backNext = 0;
    this.teethOwner = new Int32Array(1024).fill(-1);
    this.backOwner = new Int32Array(128).fill(-1);
    this.pools = [this.cracks, this.shards, this.cubes, this.teeth, this.backing];
    // Drawn (and compiled) while loading; hidden while empty from the first update.
    this._armed = false;
  }

  _loadSounds() {
    const a = this.game.audio;
    if (!a?.load || typeof fetch === 'undefined') return;
    for (let i = 0; i < 4; i++) {
      a.load('glass_shatter', `./assets/audio/impacts/glass_shatter_00${i}.ogg`);
      a.load('glass_tinkle', `./assets/audio/impacts/glass_tinkle_00${i}.ogg`);
    }
  }

  // -------------------------------------------------------------- queries
  /** Panes crossed by a segment, nearest first: [{ pane, t }]. */
  trace(origin, dir, maxD, out = []) {
    out.length = 0;
    if (!this.panes.length || !(maxD > 0)) return out;
    const ex = origin.x + dir.x * maxD, ez = origin.z + dir.z * maxD;
    const x0 = Math.floor(Math.min(origin.x, ex) / 4), x1 = Math.floor(Math.max(origin.x, ex) / 4);
    const z0 = Math.floor(Math.min(origin.z, ez) / 4), z1 = Math.floor(Math.max(origin.z, ez) / 4);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 400) return this._traceAll(origin, dir, maxD, out);
    const stamp = ++this._stamp;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const list = this.cells.get((x + 4096) * 8192 + (z + 4096));
      if (!list) continue;
      for (const p of list) {
        if (this._seen[p.id] === stamp) continue;
        this._seen[p.id] = stamp;
        this._test(p, origin, dir, maxD, out);
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }

  _traceAll(origin, dir, maxD, out) {
    for (const p of this.panes) this._test(p, origin, dir, maxD, out);
    return out.sort((a, b) => a.t - b.t);
  }

  _test(p, origin, dir, maxD, out) {
    if (p.broken || !rayBox(origin, dir, p.box, maxD)) return;
    // An unsplit sheet is hit through its cells.
    let best = -1;
    for (let k = 0; k < p.tris.length; k += 9) {
      const t = rayTri(origin, dir, p.tris, k);
      if (t >= 0 && t <= maxD && (best < 0 || t < best)) best = t;
    }
    if (best >= 0) out.push({ pane: p, t: best });
  }

  // -------------------------------------------------------------- damage
  /**
   * Ballistics hook: a bullet segment [origin, origin + dir * maxD) passes
   * through glass. Each pane takes the round's damage at that range and
   * cracks or shatters. The round loses a little energy and flies on.
   * Return the aperture at the impact so the invisible part of the
   * host collider does not add a second hit effect or sound.
   */
  bullet(b, origin, dir, maxD, damageAt, wall = null) {
    const hit = wall?.collider?.handle;
    const host = this._pieceHost.get(hit) ?? hit; // a piece of a box cut around another window
    const reach = host !== undefined ? maxD + EMBED : maxD;
    const hits = this.trace(origin, dir, reach, this._hits ??= []);
    let inside = false, aperture = null;
    for (const { pane, t } of hits) {
      if (pane.broken) continue;
      const opening = pane.hosts?.has(host) && pane.openings?.find(o =>
        o.handle === host && inRegion(o.region, wall.point, 0.05));
      if (t > maxD) {
        // Only a pane whose hole the impact is in (the window of the car
        // door that was hit, not the one across the cabin), and only one.
        if (inside || !opening) continue;
        inside = true;
      }
      // A flush light can be just in front of the wall face as well.
      if (opening) aperture = opening.region;
      const point = origin.clone().addScaledVector(dir, t);
      const dmg = (damageAt && b.stats ? damageAt(b.stats, (b.travelled ?? 0) + t) : 30) * (b.dmgMul ?? 1);
      this.hits++;
      this.damage(pane, dmg, point, dir, { bullet: b });
      b.dmgMul = (b.dmgMul ?? 1) * 0.94;
      if (b.pen !== undefined) b.pen = Math.max(0, b.pen - 0.02);
    }
    return aperture;
  }

  // The tolerance used to catch grazing shots must not suppress
  // impacts on the solid rim, including on the way out.
  masksImpact(aperture, point) {
    return inRegion(aperture, point);
  }

  damage(pane, dmg, point, dir, { bullet = null, silent = false } = {}) {
    if (pane.broken) return false;
    pane.hp -= dmg;
    const n = _q.copy(pane.n);
    if (dir && n.dot(dir) > 0) n.negate(); // face the shooter
    if (pane.hp <= 0) {
      this.shatter(pane, point, dir, dmg);
      return true;
    }
    this._crack(pane, point, n);
    if (!silent) this.game.onBulletImpact?.(point, n.clone(), 'glass', dir, bullet);
    // Spall off the far face.
    const fx = this.game.effects;
    if (fx?.debris && dir) {
      for (let i = 0; i < 4; i++) {
        fx.debris.spawn({
          x: point.x, y: point.y, z: point.z,
          vx: dir.x * (1 + Math.random() * 2) + (Math.random() - 0.5), vy: dir.y * 2 + Math.random() * 0.8, vz: dir.z * (1 + Math.random() * 2) + (Math.random() - 0.5),
          life: 0.5 + Math.random() * 0.6, size0: 0.006 + Math.random() * 0.01, alpha: 1, color: pane.def.tint, gravity: 9.8, drag: 0.6,
        });
      }
    }
    return false;
  }

  _crack(pane, point, n) {
    if (!this.cracks) return;
    const d = pane.def, rnd = Math.random;
    const size = d.decal[0] + rnd() * (d.decal[1] - d.decal[0]);
    // Both faces: the round crazes the whole thickness.
    const gap = pane.flat ? Math.min(0.03, pane.hn * 2) : 0;
    for (const side of [1, -1]) {
      const i = this.crackNext;
      this.crackNext = (i + 1) % this.cracks.max;
      const prev = this.crackOwner[i];
      if (prev >= 0) { const o = this.panes[prev]; if (o) o.decals = o.decals.filter(x => x !== i); }
      const nn = _v.copy(n).multiplyScalar(side);
      _quat.setFromUnitVectors(Z_AXIS, nn).multiply(_spin.setFromAxisAngle(Z_AXIS, rnd() * Math.PI * 2));
      _p.copy(point).addScaledVector(n, side > 0 ? 0.0015 : -(gap + 0.0015));
      _m.compose(_p, _quat, _s.set(size, size, size));
      this.cracks.set(i, _m);
      this.crackFrames.array[i] = d.frame;
      this.cracks.mesh.count = Math.max(this.cracks.mesh.count, i + 1);
      this.crackOwner[i] = pane.id;
      pane.decals.push(i);
    }
    this.cracks.flush();
  }

  /** Grenade blast: every pane in reach with a clear line to the blast. */
  explosion(pos, radius = 7) {
    if (!this.panes.length) return 0;
    let n = 0;
    const r2 = (radius + 3) * (radius + 3);
    for (const p of this.panes) {
      if (p.broken || p.c.distanceToSquared(pos) > r2) continue;
      // Nearest point of the pane rectangle.
      _v.subVectors(pos, p.c);
      const cu = THREE.MathUtils.clamp(_v.dot(p.u), -p.hu, p.hu), cv = THREE.MathUtils.clamp(_v.dot(p.v), -p.hv, p.hv);
      const near = _a.copy(p.c).addScaledVector(p.u, cu).addScaledVector(p.v, cv);
      const d = near.distanceTo(pos);
      if (d > radius) continue;
      if (d > 0.3 && this.physics) {
        _b.subVectors(near, pos).divideScalar(d);
        const hit = this.physics.raycast(pos, _b, d - 0.05, G.WORLD, undefined, true);
        if (hit && !hit.data?.glass) continue;
      }
      const dmg = 320 * (1 - d / radius) + 20;
      if (dmg >= p.hp) { this.shatter(p, near.clone(), _b.subVectors(near, pos).normalize().clone(), dmg); n++; }
      else this.damage(p, dmg, near.clone(), _b.subVectors(near, pos).normalize().clone(), { silent: true });
    }
    return n;
  }

  /** Break everything a thrown object passes through this step. */
  pierce(origin, dir, maxD, dmg = 200) {
    const hits = this.trace(origin, dir, maxD, this._hits ??= []);
    for (const { pane, t } of hits) this.damage(pane, dmg, origin.clone().addScaledVector(dir, t), dir, { silent: false });
    return hits.length;
  }

  /** Can a ray pass a glass collider it reports? (all its panes are broken) */
  passable(data) {
    return !!data?.glass && data.glassPanes?.every(p => p.broken);
  }

  // -------------------------------------------------------------- shatter
  shatter(pane, point = pane.c, dir = null, energy = 60, twin = false) {
    if (pane.broken) return;
    pane.broken = true;
    this.broken++;
    if (pane.twins) for (const o of pane.twins) this.shatter(o, point, dir, energy, true);
    if (pane.riders) for (const o of pane.riders) this.shatter(o, o.c, dir, energy * 0.5);
    const sheet = pane.sheet;
    if (sheet && !sheet.split) {
      // The first broken cell takes the whole quad out and shows the rest.
      sheet.split = true;
      this._collapse(sheet.pane.refs, sheet.pane.c);
      for (const cell of sheet.cells) if (!cell.broken) this._restore(cell.refs);
    }
    this._collapse(pane.refs, pane.c);
    if (pane.attached) this._collapse(pane.attached, pane.c);
    for (const i of pane.decals) { this.cracks?.set(i, ZERO); this.crackOwner[i] = -1; }
    pane.decals.length = 0;
    if (this.cracks) {
      // Leave interior holes at zero scale so ring ownership and alpha order
      // stay intact. The next write uploads the whole prefix if it grows.
      const mesh = this.cracks.mesh;
      while (mesh.count && this.crackOwner[mesh.count - 1] < 0) mesh.count--;
      this.cracks.flush();
    }
    for (const col of pane.colliders) {
      const data = this.physics?.colliderData.get(col.handle);
      if (!data?.glassPanes || data.glassPanes.every(p => p.broken)) col.setEnabled(false);
    }
    if (pane.colliders.length && this.physics) this.physics._dirty = true;
    // Glass set inside a solid box leaves a hole in it for rays (shots,
    // sight, sound). Bodies still meet the box: the hole is never a doorway.
    if (pane.openings && this.physics?.addOpening) {
      // The room behind a coarse wall box often has no collision of its own:
      // stop rays at its drawn back wall instead of letting them fly on.
      if (!pane.stops && this._depthJob?.pane === pane) this._depthJob = null;
      const [pos, neg] = pane.stops ??= this._depths(pane);
      for (const o of pane.openings) {
        o.region.stopPos = pos; o.region.stopNeg = neg;
        this.physics.addOpening(o.handle, o.region);
        // A box already cut around another broken window: its pieces too.
        for (const piece of this._cuts.get(o.handle)?.pieces ?? []) this.physics.addOpening(piece.handle, o.region);
      }
    }
    if (twin) return;
    // A window a body fits through opens to movement as well.
    if (this.physics?.world) {
      this._openForBodies(pane);
      for (const o of pane.twins ?? []) o.climb = pane.climb;
    }
    this._debris(pane, point, dir, energy);
    this._border(pane, point);
    const a = this.game.audio;
    if (a?.play && a.has?.('glass_shatter')) {
      const big = Math.min(1, 0.45 + pane.area * 0.18);
      a.play('glass_shatter', { pos: pane.c.clone(), volume: big, ref: 3, rolloff: 1.1, pitch: pane.type === 'tempered' ? 1.08 : pane.area < 0.5 ? 1.15 : 0.95 });
      if (a.has('glass_tinkle')) a.play('glass_tinkle', { pos: _p.copy(pane.c).setY(pane._floor ?? pane.c.y - 1).clone(), volume: big * 0.7, ref: 2, rolloff: 1.4, when: 0.22 + Math.random() * 0.2 });
    }
  }

  // ------------------------------------------------------------ climbing
  // Whether the hole a broken pane leaves lets a body through, and from which
  // sides. Returns { sides: [{ s, floor, sill }], ... } or { why } when it stays
  // closed to movement: display and vehicle glass, small or high lights, a
  // pane set in a deep block (a car body, a booth, a shop's solid interior),
  // and an opening with something in the way.
  climbable(p) {
    const ph = this.physics;
    if (!ph?.world) return { why: 'physics' };
    if (Math.abs(p.n.y) > 0.2) return { why: 'tilted' };
    if (p.type === 'thin') return { why: 'display' };
    if (VEHICLE.test(p.material?.name || '') || VEHICLE.test(p.mesh?.name || '')) return { why: 'vehicle' };
    const n = new THREE.Vector3(p.n.x, 0, p.n.z).normalize(), a = new THREE.Vector3(n.z, 0, -n.x);
    const ext = ax => Math.abs(p.u.dot(ax)) * p.hu + Math.abs(p.v.dot(ax)) * p.hv;
    const halfW = ext(a), halfH = ext(UP), bottom = p.c.y - halfH, top = p.c.y + halfH;
    if (2 * halfW < CLIMB_W) return { why: 'narrow' };
    if (top - bottom < CLIMB_H) return { why: 'short' };
    // The slab a body crosses: the pane, its own glass colliders and the
    // boxes it is set in, all of which must be cut right through.
    let lo = -0.03, hi = 0.03;
    const exclude = new Set(), hosts = [];
    const span = col => {
      const t = col.translation(), r = col.rotation(), h = col.halfExtents();
      _quat.set(r.x, r.y, r.z, r.w);
      let R = 0;
      for (const [k, e] of [[0, h.x], [1, h.y], [2, h.z]]) R += e * Math.abs(_e1.set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).applyQuaternion(_quat).dot(p.n));
      const m = _e2.set(t.x, t.y, t.z).sub(p.c).dot(p.n);
      return [m - R, m + R];
    };
    const fixed = col => !col.parent() || col.parent().isFixed();
    for (const q of [p, ...(p.twins ?? []), ...(p.riders ?? [])]) {
      for (const col of q.colliders) {
        if (!fixed(col)) return { why: 'moving' };
        exclude.add(col.handle);
        if (q !== p) continue;
        const [l, h] = span(col);
        lo = Math.min(lo, l); hi = Math.max(hi, h);
      }
    }
    for (const o of p.openings ?? []) {
      const col = ph.world.getCollider(o.handle);
      if (!col) continue;
      if (!fixed(col)) return { why: 'moving' };
      const [l, h] = span(col);
      if (o.region.lo > l + 1e-3 || o.region.hi < h - 1e-3) return { why: 'deep' };
      lo = Math.min(lo, l); hi = Math.max(hi, h);
      if (!hosts.includes(o.handle)) hosts.push(o.handle);
      exclude.add(o.handle);
      for (const piece of this._cuts.get(o.handle)?.pieces ?? []) exclude.add(piece.handle);
    }
    // Glass with no collision of its own or around it (a counter screen, the
    // glazing of an opening the level already leaves open) never stopped a body.
    if (!hosts.length && !p.colliders.length) return { why: 'no collider' };
    const centre = p.c.clone().addScaledVector(p.n, (lo + hi) / 2), half = (hi - lo) / 2;
    // A floor on either side within a vault of the sill (right under the
    // window, and a step back: a bench or sill box under it, and the floor
    // in front of that), then a crouched body swept over the sill and
    // through, as Player._tryWindow does.
    const shape = this._crouchShape ??= new ph.R.Capsule(MOVE.crouchHeight / 2 - MOVE.radius, MOVE.radius);
    const skip = c => !exclude.has(c.handle);
    const sides = [];
    let why = 'no floor', by = null;
    for (const s of [1, -1]) {
      const floors = [];
      for (const d of [0.45, 1.05]) {
        const o = centre.clone().addScaledVector(n, s * (half + d)).setY(p.c.y);
        const hit = ph.raycast(o, _c.set(0, -1, 0), p.c.y - bottom + CLIMB_SILL + 6, G.WORLD);
        if (!hit || hit.normal.y < 0.7) { if (!hit && why === 'no floor') why = 'high'; continue; }
        if (!floors.some(f => Math.abs(f - hit.point.y) < 0.15)) floors.push(hit.point.y);
      }
      for (const floor of floors) {
        const sill = bottom - floor;
        if (sill > CLIMB_SILL) { if (why === 'no floor') why = 'high'; continue; }
        if (top - Math.max(bottom, floor) < CLIMB_H) { why = 'short'; continue; }
        const y = Math.max(bottom, floor) + 0.14 + MOVE.crouchHeight / 2;
        const from = centre.clone().addScaledVector(n, s * (half + MOVE.radius + 0.1)).setY(y);
        const to = centre.clone().addScaledVector(n, -s * (half + MOVE.radius + 0.15)).setY(y);
        const blocked = ph.world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, _e1.subVectors(to, from), shape, 0, 1, true,
          ph.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.WORLD), undefined, undefined, skip);
        if (blocked) { why = 'blocked'; by = blocked.collider; continue; }
        sides.push({ s, floor, sill: Math.max(0, sill) });
      }
    }
    if (!sides.length) return by ? { why, by } : { why };
    // A coarse façade box often stands for a room with no collision of its
    // own: a body that climbed in would walk through its drawn walls. Each
    // side must meet a collider no further than the drawn surfaces there.
    const [pos, neg] = p.stops ??= this._depths(p);
    const mid = _p.copy(centre).setY((Math.max(bottom, Math.min(...sides.map(x => x.floor))) + top) / 2);
    for (const s of [1, -1]) {
      const drawn = s > 0 ? pos : neg;
      if (!(drawn < Infinity)) continue;
      // Straight past the boxes being cut (still in the query tree until the next step).
      const ray = new ph.R.Ray(mid, _c.copy(n).multiplyScalar(s));
      if (!ph.world.castRay(ray, drawn + 0.6, true, ph.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.WORLD), undefined, undefined, skip)) return { why: 'room' };
    }
    return { sides, hosts, centre, n, a, w: 2 * halfW, thick: hi - lo, bottom, top };
  }

  // Open a broken pane to movement when a body fits through: cut its boxes
  // around the opening and add a vault entry per side it is reached from.
  _openForBodies(p) {
    const c = this.climbable(p);
    p.climb = c;
    if (!c.sides) return;
    for (const h of c.hosts) this._cut(h, p, true);
    const entry = (s, only) => ({
      name: 'broken glass', pane: p, x: c.centre.x, z: c.centre.z, nx: c.n.x, nz: c.n.z,
      y0: s.floor, sill: s.sill, top: c.top - s.floor, w: c.w, thick: c.thick, glass: 'broken', vaultable: true, snap: true,
      only, // _tryWindow moves along side * n: from the +n side that is -1; 0 for either side
    });
    // A sill this low is stepped over: a doorway now, walked or crouched through.
    const vaults = c.sides.filter(s => s.sill > CLIMB_STEP);
    for (const s of vaults) {
      const across = vaults.find(o => o.s === -s.s && Math.abs(o.floor - s.floor) < 0.15);
      if (across && s.s < 0) continue; // the same floor both sides: one entry
      this.climbs.push(entry(s, across ? 0 : -s.s));
    }
  }

  // Rebuild a solid box as the pieces around every hole cut in it: columns
  // across its broad face, each split around the holes that span it.
  _cut(handle, pane, add) {
    const ph = this.physics;
    let e = this._cuts.get(handle);
    if (!e) {
      const col = ph.world.getCollider(handle);
      if (!col) return;
      e = { col, data: ph.colliderData.get(handle), holes: [], pieces: [] };
      this._cuts.set(handle, e);
    }
    if (add) { if (!e.holes.includes(pane)) e.holes.push(pane); } else e.holes = e.holes.filter(h => h !== pane);
    for (const piece of e.pieces) {
      this._pieceHost.delete(piece.handle);
      ph.colliderData.delete(piece.handle);
      ph.openings.delete(piece.handle);
      const body = piece.parent();
      ph.world.removeCollider(piece, false);
      if (body) ph.world.removeRigidBody(body);
    }
    e.pieces = [];
    ph._dirty = true;
    if (!e.holes.length) { e.col.setEnabled(true); return; }
    e.col.setEnabled(false);
    const t = e.col.translation(), r = e.col.rotation(), h = e.col.halfExtents();
    const c = new THREE.Vector3(t.x, t.y, t.z), q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const ax = [new THREE.Vector3(1, 0, 0).applyQuaternion(q), new THREE.Vector3(0, 1, 0).applyQuaternion(q), new THREE.Vector3(0, 0, 1).applyQuaternion(q)];
    const he = [h.x, h.y, h.z];
    const n = e.holes[0].n;
    const thin = [0, 1, 2].reduce((b, k) => Math.abs(ax[k].dot(n)) > Math.abs(ax[b].dot(n)) ? k : b, 0);
    const A = (thin + 1) % 3, B = (thin + 2) % 3;
    const rects = e.holes.map(p => {
      const sp = k => {
        const m = _v.subVectors(p.c, c).dot(ax[k]), x = Math.abs(p.u.dot(ax[k])) * p.hu + Math.abs(p.v.dot(ax[k])) * p.hv;
        return [Math.max(-he[k], m - x), Math.min(he[k], m + x)];
      };
      return [sp(A), sp(B)];
    });
    const xs = [...new Set([-he[A], he[A], ...rects.flatMap(([[a0, a1]]) => [a0, a1])])].sort((x, y) => x - y);
    const cols = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const x0 = xs[i], x1 = xs[i + 1];
      if (x1 - x0 < 0.004) continue;
      const cover = rects.filter(([[a0, a1]]) => a0 <= x0 + 1e-4 && a1 >= x1 - 1e-4).map(([, b]) => b).sort((x, y) => x[0] - y[0]);
      const free = [];
      let y = -he[B];
      for (const [b0, b1] of cover) { if (b0 > y) free.push([y, b0]); y = Math.max(y, b1); }
      if (y < he[B]) free.push([y, he[B]]);
      const last = cols[cols.length - 1];
      const same = last && Math.abs(last.x1 - x0) < 1e-4 && last.free.length === free.length && last.free.every((f, j) => Math.abs(f[0] - free[j][0]) < 1e-4 && Math.abs(f[1] - free[j][1]) < 1e-4);
      if (same) last.x1 = x1; else cols.push({ x0, x1, free });
    }
    const groupsOf = e.col.collisionGroups(), friction = e.col.friction(), restitution = e.col.restitution();
    for (const { x0, x1, free } of cols) {
      for (const [y0, y1] of free) {
        if (y1 - y0 < 0.004) continue;
        const mid = c.clone().addScaledVector(ax[A], (x0 + x1) / 2).addScaledVector(ax[B], (y0 + y1) / 2);
        const half = [0, 0, 0]; half[thin] = he[thin]; half[A] = (x1 - x0) / 2; half[B] = (y1 - y0) / 2;
        const piece = ph.addStaticBox(mid, new THREE.Vector3(...half), q, { ...e.data, cutFrom: handle });
        piece.setCollisionGroups(groupsOf); piece.setFriction(friction); piece.setRestitution(restitution);
        e.pieces.push(piece);
        this._pieceHost.set(piece.handle, handle);
        // Rays keep the holes of every pane broken in the box.
        for (const reg of ph.openings.get(handle) ?? []) ph.addOpening(piece.handle, reg);
      }
    }
  }

  // Every cut box whole again, every vault entry gone.
  _uncut() {
    const ph = this.physics;
    for (const [, e] of this._cuts) {
      for (const piece of e.pieces) {
        ph.colliderData.delete(piece.handle);
        const body = piece.parent();
        ph.world.removeCollider(piece, false);
        if (body) ph.world.removeRigidBody(body);
      }
      e.col.setEnabled(true);
    }
    if (this._cuts.size) ph._dirty = true;
    this._cuts.clear();
    this._pieceHost.clear();
    this.climbs.length = 0;
  }

  _floorBelow(pane) {
    if (pane._floor !== undefined) return pane._floor;
    const bottom = _a.copy(pane.c).addScaledVector(pane.v, -pane.hv);
    let floor = bottom.y - 3;
    if (this.physics) {
      // An upstairs opening has a landing on one side and may have a
      // drop to the street on the other. Two rays shared by all pieces.
      const support = side => {
        const o = _b.copy(pane.c).addScaledVector(pane.n, side*.36).setY(bottom.y + .09);
        const hit = this.physics.raycast(o, _c.set(0, -1, 0), 24, G.WORLD, undefined, true);
        return hit?.normal.y>.55 && hit.distance>.001 ? hit.point.y+.0004 : undefined;
      };
      const pos=support(1), neg=support(-1);
      floor=pos ?? neg ?? floor;
      pane._reverseFloor=neg ?? floor;
    }
    return (pane._floor = floor);
  }

  _debris(pane, point, dir, energy) {
    const d = pane.def, floor = this._floorBelow(pane), rnd = Math.random;
    const tint = _col.setRGB(...(pane.tint ?? d.tint));
    const landing = velocity => velocity.dot(pane.n)<0 ? pane._reverseFloor ?? floor : floor;
    const basis = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(pane.u,pane.v,pane.n));
    const gauge = sheetGauge(pane.type);
    const push = new THREE.Vector3();
    if (dir) push.copy(dir).multiplyScalar(Math.min(4, 0.8 + energy / 60));
    // Area sampling matters for a box. Its four narrow cut edges can
    // outnumber the triangles of its two broad faces.
    const cumulative = new Float32Array(pane.tris.length/9);
    let total=0;
    for (let k=0; k<pane.tris.length; k+=9) {
      _a.fromArray(pane.tris,k);
      _e1.fromArray(pane.tris,k+3).sub(_a);
      _e2.fromArray(pane.tris,k+6).sub(_a);
      cumulative[k/9]=total+=_e1.cross(_e2).length();
    }
    const sample = () => {
      let lo=0, hi=cumulative.length-1;
      const r=rnd()*total;
      while (lo<hi) {
        const mid=(lo+hi)>>1;
        if (cumulative[mid]<r) lo=mid+1;
        else hi=mid;
      }
      const k=lo*9;
      let u = rnd(), v = rnd();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      return new THREE.Vector3(pane.tris[k], pane.tris[k + 1], pane.tris[k + 2])
        .addScaledVector(_e1.set(pane.tris[k + 3] - pane.tris[k], pane.tris[k + 4] - pane.tris[k + 1], pane.tris[k + 5] - pane.tris[k + 2]), u)
        .addScaledVector(_e2.set(pane.tris[k + 6] - pane.tris[k], pane.tris[k + 7] - pane.tris[k + 1], pane.tris[k + 8] - pane.tris[k + 2]), v);
    };
    const shards = Math.round(Math.min(40, Math.max(5, pane.area * 14)) * d.shards);
    for (let i = 0; i < shards && this.shards; i++) {
      const p = sample();
      const near = point ? Math.max(0, 1 - p.distanceTo(point) / 1.5) : 0;
      const vel = new THREE.Vector3((rnd() - 0.5) * 0.8, rnd() * 0.6, (rnd() - 0.5) * 0.8).addScaledVector(push, 0.3 + near).addScaledVector(pane.n, (rnd() - 0.5) * 0.8);
      const spin = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(14);
      // Small chips and occasional slivers. Tempered lights break into
      // compact fragments. Laminated sheets retain larger sections.
      const cap = pane.type==='thin' ? .072 : pane.type==='laminated' ? .205 : pane.type==='tempered' ? .022 : .156;
      const s = Math.min(.4*Math.min(pane.hu,pane.hv),.012+(cap-.012)*rnd()**2);
      this.shards.spawn(p,vel,spin,s*(.22+.62*rnd()),s,gauge,landing(vel),tint,9+rnd()*6,basis);
    }
    const cubes = Math.round(Math.min(110, Math.max(24, pane.area * 70)) * d.cubes);
    for (let i = 0; i < cubes && this.cubes; i++) {
      const p = sample();
      const vel = new THREE.Vector3((rnd() - 0.5) * 1.2, rnd() * 0.8, (rnd() - 0.5) * 1.2).addScaledVector(push, 0.2 + rnd() * 0.5);
      const spin = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(20);
      const s = .005 + rnd() * .009;
      this.cubes.spawn(p,vel,spin,s,s*(.72+rnd()*.45),gauge,landing(vel),tint,8+rnd()*5,basis);
    }
    const fx = this.game.effects;
    if (fx?.debris) {
      // Glitter and a breath of powdered glass.
      for (let i = 0; i < 26; i++) {
        const p = sample();
        fx.debris.spawn({ x: p.x, y: p.y, z: p.z, vx: push.x * 0.4 + (rnd() - 0.5) * 2, vy: rnd() * 1.5, vz: push.z * 0.4 + (rnd() - 0.5) * 2,
          life: 0.8 + rnd() * 1, size0: 0.006 + rnd() * 0.012, alpha: 1, color: [1.3, 1.4, 1.45], gravity: 9.8, drag: 0.4, collide: floor });
      }
      for (let i = 0; i < 3; i++) {
        const p = sample();
        fx.dust?.spawn({ x: p.x, y: p.y, z: p.z, vx: push.x * 0.2 + (rnd() - 0.5) * 0.4, vy: rnd() * 0.3, vz: push.z * 0.2 + (rnd() - 0.5) * 0.4,
          life: 0.9 + rnd() * 0.6, size0: 0.08, size1: 0.5, alpha: 0.12, color: [0.85, 0.9, 0.92], drag: 3, gravity: 0.1 });
      }
    }
  }

  // A cut across an unframed joint can only hold while the neighbouring
  // cell exists. Find the local bottom, right, top and left supports.
  _supports({ sheet, cell, u, v }) {
    if (!sheet) return [];
    const { cells, cols, rows, pane } = sheet;
    const x = cell % cols, y = Math.floor(cell / cols);
    const along = (dx, dy) => {
      const i = x + dx, j = y + dy;
      return i < 0 || i >= cols || j < 0 || j >= rows ? null : cells[j*cols+i];
    };
    const du = Math.sign(u.dot(pane.u)), dv = Math.sign(v.dot(pane.v));
    return [along(0,-dv), along(du,0), along(0,dv), along(-du,0)];
  }

  _border(pane, point) {
    if (!this.teeth || !pane.flat) return;
    const d = pane.def, rnd = seeded(pane.id * 7919 + this.broken);
    const { c, u, v, n, hu, hv } = pane;
    const tint = _col.setRGB(...(pane.tint ?? d.tint));
    const at = (x, y, out) => out.copy(c).addScaledVector(u, x).addScaledVector(v, y);
    const pool = this.teeth, mesh = pool.mesh;
    const supports = this._supports(pane);
    for (const other of supports) if (other?.broken) {
      for (const [p,i,support] of other.teeth ?? []) {
        if (p !== pool || support !== pane || this.teethOwner[i] !== other.id) continue;
        pool.set(i,ZERO);
        this.teethOwner[i] = -1;
      }
    }
    const offset = _a.subVectors(point,c);
    const hit = { x: offset.dot(u), y: offset.dot(v) };
    const thickness = sheetGauge(pane.type);
    // Leave a clear lower edge where the player can climb.
    brokenProfile(hu,hv,d.teeth,rnd,(x,y,X,Y,a,b,side) => {
      if (supports[side]?.broken) return;
      if (pane.climb && side === 0) return;
      const i = this.teethNext;
      this.teethNext = (i + 1) % pool.max;
      this.teethOwner[i] = pane.id;
      (pane.teeth ??= []).push([pool, i, supports[side]]);
      mesh.count = Math.max(mesh.count, i+1);
      const A = at(x,y,_a), B = at(X,Y,_b);
      _m.makeBasis(_e1.subVectors(B,A), _e2.subVectors(c,A), _q.copy(n).multiplyScalar(thickness));
      mesh.geometry.attributes.inset.setXY(i,a,b);
      pool.set(i, _m.setPosition(A), tint);
    },hit);
    pool.flush();
    // Backing: a solid wall within a hand's breadth behind either face.
    const back = this._backing(pane);
    if (back !== null) {
      const off = n.clone().multiplyScalar(back);
      const k = _col.setRGB(0.012, 0.013, 0.015);
      const p00 = at(-hu, -hv, new THREE.Vector3()).add(off), p10 = at(hu, -hv, new THREE.Vector3()).add(off);
      const p01 = at(-hu, hv, new THREE.Vector3()).add(off), p11 = at(hu, hv, new THREE.Vector3()).add(off);
      this._backFace(pane, p00, p10, p11, n, k);
      this._backFace(pane, p00, p11, p01, n, k);
      this.backing.flush();
    }
  }

  // Map the unit triangle onto A, B, C: x -> B - A, y -> C - (A + B) / 2.
  _backFace(pane, A, B, C, n, color) {
    const pool = this.backing, i = this.backNext;
    this.backNext = (i + 1) % pool.max;
    this.backOwner[i] = pane.id;
    (pane.teeth ??= []).push([pool, i]);
    if (pool.mesh.count <= i) pool.mesh.count = i + 1;
    const X = _e1.subVectors(B, A), Y = _e2.copy(C).sub(_p.copy(A).add(B).multiplyScalar(0.5));
    const Z = _q.copy(n).multiplyScalar(0.004);
    _m.set(X.x, Y.x, Z.x, A.x, X.y, Y.y, Z.y, A.y, X.z, Y.z, Z.z, A.z, 0, 0, 0, 1);
    pool.set(i, _m, color);
  }

  _backing(pane) {
    if (pane.backed === false || !this.physics) return pane.backed === true ? -0.02 : null;
    // A pane inside a blocker box (shop fronts in a façade collider, car
    // bodies) has modelled space behind it, not a wall.
    if (pane.hosts?.size && pane.backed !== true) return null;
    for (const side of [-1, 1]) {
      const o = _a.copy(pane.c).addScaledVector(pane.n, -side * 0.02);
      const hit = this.physics.raycast(o, _b.copy(pane.n).multiplyScalar(side), 0.4, G.WORLD, undefined, true);
      if (hit && hit.distance > 0.001 && !hit.data?.glass) return side * Math.max(0.005, hit.distance - 0.025);
    }
    return null;
  }

  // -------------------------------------------------------------- render state
  _collapse(refs, c) {
    for (const r of refs) {
      const a = r.attr, arr = a.array;
      if (!r.orig) { r.orig = new Float32Array(r.verts.length * 3); r.verts.forEach((i, k) => { r.orig[k * 3] = arr[i * 3]; r.orig[k * 3 + 1] = arr[i * 3 + 1]; r.orig[k * 3 + 2] = arr[i * 3 + 2]; }); }
      // Collapse in the attribute's own space.
      const p = r.local ??= (r.mesh && !r.mesh.matrixWorld.equals(IDENTITY) ? c.clone().applyMatrix4(r.mesh.matrixWorld.clone().invert()) : c.clone());
      for (const i of r.verts) { arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z; }
      this._touch(a, r.verts);
    }
  }

  _restore(refs) {
    for (const r of refs) {
      if (!r.orig) continue;
      const arr = r.attr.array;
      r.verts.forEach((i, k) => { arr[i * 3] = r.orig[k * 3]; arr[i * 3 + 1] = r.orig[k * 3 + 1]; arr[i * 3 + 2] = r.orig[k * 3 + 2]; });
      this._touch(r.attr, r.verts);
    }
  }

  _touch(attr, verts) {
    // One range per contiguous run of the piece's vertices.
    let s = verts[0], e = verts[0];
    for (let k = 1; k <= verts.length; k++) {
      const i = verts[k];
      if (k < verts.length && i === e + 1) { e = i; continue; }
      attr.addUpdateRange(s * 3, (e - s + 1) * 3);
      s = e = i;
    }
    attr.needsUpdate = true;
  }

  update(dt) {
    // Probe room depths for the holes a break would cut, a little each frame
    // (a probe is several ms; a break that comes first probes on the spot).
    if (this._depthQueue?.length || this._depthJob) {
      const t0 = performance.now();
      while (performance.now() - t0 < DEPTH_BUDGET_MS) {
        if (!this._depthJob) {
          const p = this._depthQueue.pop();
          if (!p) break;
          if (p.stops) continue;
          this._depthJob = { pane: p, gen: this._depthsGen(p) };
        }
        const r = this._depthJob.gen.next();
        if (r.done) { this._depthJob.pane.stops ??= r.value; this._depthJob = null; }
      }
    }
    if (!this.pools) return;
    if (!this._armed) {
      // The pools were drawn while loading. From here an empty pool skips its draw.
      this._armed = true;
    }
    this.shards.update(dt);
    this.cubes.update(dt);
    for (const pool of this.pools) pool.mesh.visible = pool.mesh.count > 0;
  }

  /** A new match: every pane whole, every collider back, no debris. */
  reset() {
    for (const sheet of this.sheets) {
      if (!sheet.split) continue;
      sheet.split = false;
      this._restore(sheet.pane.refs);
      for (const cell of sheet.cells) this._collapse(cell.refs, cell.c);
    }
    let colliders = false;
    for (const p of this.panes) {
      if (p.broken && !p.sheet) this._restore(p.refs);
      if (p.broken && p.attached) this._restore(p.attached);
      p.broken = false;
      p.hp = p.maxHp;
      p.decals.length = 0;
      p.teeth = null;
      p.climb = null;
      for (const col of p.colliders) { if (!col.isEnabled()) { col.setEnabled(true); colliders = true; } }
    }
    if (colliders && this.physics) this.physics._dirty = true;
    if (this.physics?.world) this._uncut();
    this.physics?.clearOpenings?.();
    this.broken = 0;
    this.hits = 0;
    if (!this.pools) return;
    this.crackOwner.fill(-1); this.teethOwner.fill(-1); this.backOwner.fill(-1);
    for (const pool of [this.cracks, this.teeth, this.backing]) {
      for (let i = 0; i < pool.max; i++) pool.mesh.setMatrixAt(i, ZERO);
      // The next write replaces the entire submitted prefix.
      pool.mesh.count = 0;
      pool.dirty = false;
    }
    this.crackNext = this.teethNext = this.backNext = 0;
    this.shards.clear(); this.cubes.clear();
  }

  /** Coverage per material for QA: panes found and panes with a working break path. */
  coverage() {
    const byMat = {};
    for (const p of this.panes) {
      const k = p.material.name || p.mesh.name;
      const e = byMat[k] ??= { type: p.type, panes: 0, cells: 0, area: 0, colliders: 0 };
      if (p.sheet) e.cells++; else e.panes++;
      e.area += p.area;
      e.colliders += p.colliders.length;
    }
    for (const e of Object.values(byMat)) e.area = +e.area.toFixed(1);
    return { panes: this.panes.length, sheets: this.sheets.length, byMat, skipped: this.skipped, unlinkedColliders: this.unlinked ?? 0 };
  }
}

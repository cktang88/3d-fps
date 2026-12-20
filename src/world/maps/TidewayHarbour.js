import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Materials } from '../Materials.js';
import { ssrSurface } from '../../render/Ssr.js';
import { probeGlass } from '../../render/SceneProbes.js';
import { rainGlass } from '../../render/RainGlass.js';
import { gateOffset, platformPosts } from './TidewayFinish.js';
import { vesselName } from './TidewayService.js';
import { marksFor } from './TidewayArtwork.js';
import { strokeMesh } from './TidewayLettering.js';

// Sculpted visual detail for the quay, promenade, ferry, cranes, sea and
// skyline. Everything here is visual only: it goes into the shared detail
// layer `d` (one draw per finish), never into colliders.
//
// References: Viking Line Amorella and Mariella at Helsinki and Stockholm
// (hull, superstructure, davits, funnel), Trelleborg tee bollards and
// chain-hung cylindrical fenders, Stothert & Pitt level-luffing dock cranes,
// Victoria Harbour at night (dark water, stretched reflections, towers).

const sides = [-1, 1], halfPi = Math.PI / 2, tau = Math.PI * 2;
const clamp01 = t => Math.min(1, Math.max(0, t));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
// Integer hash in [0,1): stable placement of lit windows, rust and wear.
const hash = (i, k = 0) => {
  let h = Math.imul(i | 0, 374761393) + Math.imul(k | 0, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const linear = hex => new THREE.Color(hex);
const glow = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

// A dark navy, not black: the floodlit side must still read at night.
const hullBlack = 0x2c3746, bootRed = 0x84231b, shipWhite = 0xe6e9e3, seam = 0xc4c8c3;
const deckGrey = 0x5d6568, steel = 0x556a74, zinc = 0xb2c3c6;
const rubber = 0x141516, lifeOrange = 0xf06a1c, coral = 0xed266b, ivory = 0xe6eef0;
const concrete = 0x8b8f8f, castIron = 0x1b1c1d, galv = 0x9aa5a8, craneRed = 0xa83c1e;
const craneGrey = 0xb9b6aa, warmLamp = 0xffd49b;

// ---------------------------------------------------------------- helpers

// A (cols x rows) quad sheet. `at(u, v, out, i, j)` writes a point; the
// winding gives +u x +v as the outward side. Optional per-vertex colour.
function sheet(cols, rows, at, paint) {
  const n = (cols + 1) * (rows + 1), pos = new Float32Array(n * 3);
  const col = paint ? new Float32Array(n * 3) : null;
  const p = [0, 0, 0], c = new THREE.Color();
  for (let j = 0, k = 0; j <= rows; j++) for (let i = 0; i <= cols; i++, k++) {
    at(i / cols, j / rows, p, i, j);
    pos[3*k] = p[0]; pos[3*k+1] = p[1]; pos[3*k+2] = p[2];
    if (col) { paint(p, c, i, j); col[3*k] = c.r; col[3*k+1] = c.g; col[3*k+2] = c.b; }
  }
  const index = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, e = a + cols + 1, f = e + 1;
    index.push(a, b, e, b, f, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // A row gathered to a point leaves its last vertex only degenerate
  // triangles; borrow its neighbour's normal so shading never sees zero.
  const nrm = g.attributes.normal;
  for (let k = 0; k < n; k++) {
    if (Math.hypot(nrm.getX(k), nrm.getY(k), nrm.getZ(k)) > 1e-6) continue;
    const o = k % (cols + 1) ? k - 1 : k + 1;
    nrm.setXYZ(k, nrm.getX(o), nrm.getY(o), nrm.getZ(o));
  }
  return g;
}

// Box-section member between two points, like a rolled or fabricated beam.
// Frame of a straight member from p to q: local z runs along it, centred.
function barFrame(p, q) {
  const a = p.isVector3 ? p.clone() : V(...p), b = q.isVector3 ? q.clone() : V(...q);
  const dir = b.clone().sub(a), len = dir.length();
  if (len < 1e-6) return null;
  dir.normalize();
  const ref = Math.abs(dir.y) > 0.95 ? V(1, 0, 0) : UP;
  const x = V(0, 0, 0).crossVectors(ref, dir).normalize(), y = V(0, 0, 0).crossVectors(dir, x);
  return { len, x, y, m: new THREE.Matrix4().makeBasis(x, y, dir).setPosition(a.add(b).multiplyScalar(0.5)) };
}
function bar(d, p, q, w, h, color, kind = 'paint', roll = 0) {
  const f = barFrame(p, q);
  if (!f) return null;
  const g = new THREE.BoxGeometry(w, h, f.len);
  if (roll) g.rotateZ(roll);
  g.applyMatrix4(f.m);
  g.deleteAttribute('uv');
  return d.add(g, color, kind);
}

// Profile of revolution, cross-sections from foot to rim in local metres.
function lathe(d, x, y, z, profile, color, kind = 'metal', segments = 16, sx = 1, sz = 1) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments);
  g.deleteAttribute('uv');
  return d.add(g.scale(sx, 1, sz).translate(x, y, z), color, kind);
}

function roundRect(w, h, r, path = new THREE.Shape()) {
  const a = w / 2, b = h / 2;
  r = Math.min(r, a, b);
  path.moveTo(-a + r, -b);
  path.lineTo(a - r, -b); path.quadraticCurveTo(a, -b, a, -b + r);
  path.lineTo(a, b - r); path.quadraticCurveTo(a, b, a - r, b);
  path.lineTo(-a + r, b); path.quadraticCurveTo(-a, b, -a, b - r);
  path.lineTo(-a, -b + r); path.quadraticCurveTo(-a, -b, -a + r, -b);
  return path;
}

// Horizontal rails and panel seams terminate at the standing members.
function panelRuns(start, end, count, bar, margin, add) {
  const pitch = (end - start) / count;
  for (let i = 0; i < count; i++) {
    const a = start + i * pitch + (i ? bar / 2 : margin);
    const b = start + (i + 1) * pitch - (i === count - 1 ? margin : bar / 2);
    add(a, b);
  }
}

// Catenary rope or cable between two points.
function rope(d, p, q, sag, radius, color, kind = 'laminate', radial = 6, steps = 18) {
  const a = V(...p), b = V(...q), pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0)));
  }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, radius, radial);
  g.deleteAttribute('uv');
  d.add(g, color, kind);
  return t => pts[0].clone().lerp(pts[8], t).add(V(0, -sag * 4 * t * (1 - t), 0));
}

// Short-link chain. Alternate links turn a quarter so the strand reads as
// chain, not rope, even at a few metres.
let linkTemplate;
// Stud-less galvanised chain: oval links alternating through 90 degrees.
// Coarse links are for chains only seen from across the water.
const linkTemplates = {};
function chain(d, p, q, sag, pitch = 0.075, color = galv, coarse = false) {
  const link = linkTemplates[coarse] ??= (() => {
    const g = new THREE.TorusGeometry(0.03, 0.008, 3, 6).scale(1.6, 1, 1);
    g.deleteAttribute('uv');
    return g;
  })();
  const a = V(...p), b = V(...q);
  const at = t => a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0));
  const len = a.distanceTo(b) * (1 + 2.6 * (sag / Math.max(a.distanceTo(b), 0.01)) ** 2);
  const count = Math.max(2, Math.round(len / pitch));
  const m = new THREE.Matrix4(), dir = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0);
  for (let i = 0; i < count; i++) {
    const t0 = i / count, t1 = (i + 1) / count, c = at((t0 + t1) / 2);
    dir.copy(at(t1)).sub(at(t0)).normalize();
    side.crossVectors(dir, Math.abs(dir.y) > 0.98 ? V(1, 0, 0) : UP).normalize();
    up.crossVectors(side, dir);
    if (i % 2) m.makeBasis(dir, side, up.negate());
    else m.makeBasis(dir, up, side);
    m.setPosition(c);
    // Wire finish: links under a pixel stay a continuous faint strand.
    d.add(link.clone().applyMatrix4(m), color, 'wire');
  }
}
// A bow shackle: a U of round bar and its pin, hung from an eye.
function shackle(d, x, y, z, yaw = 0) {
  const g = new THREE.TorusGeometry(0.035, 0.009, 5, 10, Math.PI).rotateZ(Math.PI).rotateY(yaw).translate(x, y, z);
  d.add(g, galv, 'metal');
  const u = V(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(0.05);
  d.rod([x - u.x, y, z - u.z], [x + u.x, y, z + u.z], 0.008, galv, 'metal', 5);
}

// Flat painted lettering: each glyph is a set of strokes on a unit-high
// grid, laid onto a surface by `onto(u, v)`.
// Eight chords per quadrant keep the maximum arc sag under 0.25%
// of cap height. The face union also subdivides each curve across rows.
const arc = (cx, cy, rx, ry, a0, a1) => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (halfPi / 8)));
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = a0 + (a1 - a0) * k / n;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });
};
const spline = pts => new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(x, y, 0)), false, 'centripetal')
  .getPoints(pts.length * 2).map(v => [v.x, v.y]);
const glyphs = {
  T: [0.7, [[0, 1], [0.7, 1]], [[0.35, 1], [0.35, 0]]],
  I: [0, [[0, 0], [0, 1]]],
  D: [0.72, [[0.3, 0], [0, 0], [0, 1], [0.3, 1], ...arc(0.3, 0.5, 0.42, 0.5, halfPi, -halfPi)]],
  E: [0.58, [[0.58, 1], [0, 1], [0, 0], [0.58, 0]], [[0, 0.5], [0.48, 0.5]]],
  W: [0.94, [[0, 1], [0.23, 0], [0.47, 0.72], [0.71, 0], [0.94, 1]]],
  A: [0.72, [[0, 0], [0.36, 1], [0.72, 0]], [[0.14, 0.36], [0.58, 0.36]]],
  Y: [0.7, [[0, 1], [0.35, 0.48], [0.7, 1]], [[0.35, 0.48], [0.35, 0]]],
  S: [0.62, spline([[0.6, 0.86], [0.48, 0.97], [0.3, 1], [0.11, 0.94], [0.03, 0.78], [0.1, 0.61], [0.32, 0.51],
    [0.53, 0.42], [0.62, 0.24], [0.55, 0.07], [0.33, 0], [0.13, 0.03], [0, 0.15]])],
  R: [0.62, [[0, 0], [0, 1], [0.36, 1], ...arc(0.36, 0.765, 0.25, 0.235, halfPi, -halfPi), [0, 0.53]], [[0.32, 0.53], [0.62, 0]]],
  O: [0.72, arc(0.36, 0.5, 0.36, 0.5, halfPi, halfPi - tau)],
  L: [0.52, [[0, 1], [0, 0], [0.52, 0]]],
  P: [0.6, [[0, 0], [0, 1], [0.36, 1], ...arc(0.36, 0.765, 0.24, 0.235, halfPi, -halfPi), [0, 0.53]]],
  N: [0.68, [[0, 0], [0, 1], [0.68, 0], [0.68, 1]]],
  F: [0.55, [[0.55, 1], [0, 1], [0, 0]], [[0, 0.52], [0.45, 0.52]]],
  H: [0.62, [[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.5], [0.62, 0.5]]],
  X: [0.62, [[0, 0], [0.62, 1]], [[0, 1], [0.62, 0]]],
  K: [0.58, [[0, 0], [0, 1]], [[0.56, 1], [0, 0.4]], [[0.2, 0.6], [0.58, 0]]],
  C: [0.62, arc(0.36, 0.5, 0.36, 0.5, 0.8, tau - 0.8)],
  M: [0.78, [[0, 0], [0, 1], [0.39, 0.38], [0.78, 1], [0.78, 0]]],
  0: [0.56, arc(0.28, 0.5, 0.28, 0.5, halfPi, halfPi - tau)],
  4: [0.56, [[0.42, 0], [0.42, 1], [0, 0.32], [0.56, 0.32]]],
  5: [0.56, [[0.54, 1], [0.07, 1], [0.04, 0.56], ...spline([[0.04, 0.56], [0.3, 0.63], [0.52, 0.5], [0.55, 0.26], [0.42, 0.05], [0.22, 0], [0.02, 0.1]])]],
  6: [0.58, spline([[0.52, 0.92], [0.36, 1], [0.16, 0.94], [0.04, 0.7], [0, 0.36], [0.08, 0.1], [0.29, 0], [0.5, 0.08], [0.58, 0.3],
    [0.5, 0.52], [0.29, 0.6], [0.1, 0.52], [0.01, 0.36]])],
  1: [0.3, [[0.02, 0.8], [0.26, 1], [0.26, 0]]],
  2: [0.56, [...spline([[0.04, 0.78], [0.15, 0.95], [0.31, 1], [0.48, 0.92], [0.54, 0.73], [0.45, 0.5], [0.02, 0]]), [0.56, 0]]],
  3: [0.56, [...spline([[0.04, 0.9], [0.25, 1], [0.47, 0.94], [0.52, 0.75], [0.38, 0.58], [0.2, 0.55]]),
    ...spline([[0.2, 0.55], [0.43, 0.5], [0.56, 0.3], [0.48, 0.08], [0.26, 0], [0.02, 0.1]])]],
  7: [0.54, [[0, 1], [0.54, 1], [0.18, 0]]],
  8: [0.56, arc(0.28, 0.76, 0.23, 0.24, -halfPi, -halfPi + tau), arc(0.28, 0.26, 0.28, 0.26, halfPi, halfPi - tau)],
  ' ': [0.35],
};

// Join the pen strokes in the letter plane, then conform each vertex to
// the plating. Each character keeps its colour and original spacing.
function lettering(text, height, stroke, gap, onto, emit, outline = false) {
  let width = -gap;
  for (const ch of text) width += glyphs[ch][0] + gap;
  let cursor = (stroke - width * height) / 2;
  [...text].forEach((ch, index) => {
    const [w, ...lines] = glyphs[ch];
    if (lines.length) {
      const { points, indices, edges } = strokeMesh(lines, stroke / height, { outline });
      const map = ([u, v]) => [cursor + u * height, v * height];
      const pos = points.flatMap(p => onto(...map(p)));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      emit(g, index, edges, map);
    }
    cursor += (w + gap) * height;
  });
}

function letters(d, text, height, stroke, color, onto, kind = 'enamel', gap = 0.3) {
  lettering(text, height, stroke, gap, onto, g => d.add(g, color, kind));
}

// Quads as flat triangles, each turned to face its own outward direction.
// Entries are [p0, p1, p2, p3, out] with points as [x, y, z].
function quadMesh(list) {
  const pos = [];
  const tri = (p, q, r, o) => {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-9) return;
    if (nx * o[0] + ny * o[1] + nz * o[2] < 0) pos.push(...p, ...r, ...q);
    else pos.push(...p, ...q, ...r);
  };
  for (const [p0, p1, p2, p3, o] of list) { tri(p0, p1, p2, o); tri(p0, p2, p3, o); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Channel letters on a wall facing -z: lit acrylic faces on returns that
// stand `depth` deep, read left to right from the -z side. `paint(index)`
// gives each character's face colour. Returns the stroke feet in world x,
// where rain off the fixings stains the wall.
function channelLetters(d, text, height, stroke, x0, y0, zFace, depth, paint, sides, gap) {
  const feet = [], walls = [], zb = zFace + depth;
  const at = (u, v, z = zFace) => [x0 - u, y0 + v, z];
  lettering(text, height, stroke, gap, at, (g, index, edges, map) => {
    d.add(g, paint(index), 'light');
    // Only the exposed perimeter needs a side return. World x opposes u.
    for (const [a, b] of edges) {
      const p = map(a), q = map(b), outward = [p[1] - q[1], p[0] - q[0], 0];
      walls.push([at(...p), at(...q), at(...q, zb), at(...p, zb), outward]);
      if (p[1] < 0.06 * height) feet.push(x0 - p[0]);
    }
  }, true);
  d.add(quadMesh(walls), sides, 'powder');
  return feet;
}

// ---------------------------------------------------------------- the ferry
// A 76 m ro-pax lies starboard side to the quay, bow to the east. Only the
// quay-facing half of the hull is lofted; the far side is never in view.
export const SHIP = { zc: -39.6, half: 7.1, wl: -1, deckA: 4.93, deckB: 7.65, porthole: 2.6 };
const ZC = SHIP.zc, HB = SHIP.half, WL = SHIP.wl, BOOT = -0.25;
// The shell runs up to the vehicle deck amidships and sweeps up forward
// into the forecastle bulwark, so the bow is all hull, flared and raked,
// with the white casing set in above it.
const sheer = a => 3.6 + 5.9 * smooth(9, 27, a) + 0.45 * smooth(27, 39, a) + 0.4 * smooth(-24, -37, a);
// The stem rakes forward above the waterline and tucks into a bulb below.
const stemA = y => y >= WL ? 35 + 0.42 * (y - WL) : 35 - 1.4 * ((WL - y) / 3.2) ** 2;
const sternA = y => y >= WL ? -37 + 0.1 * (y - WL) : -37 + 3.4 * ((WL - y) / 3.2) ** 1.5;
// Fine entry at the waterline, fuller (flared) sections higher up, and a
// stern that cuts up below the water towards the propellers.
function halfBreadth(a, y) {
  const deep = clamp01((WL - y) / 3.2);
  const entry = 22 - 9 * smooth(WL, 5.5, y) + 7 * deep;
  const t = clamp01((stemA(y) - a) / entry);
  const bow = (1 - (1 - t) ** 2.4) ** 0.62;
  const s = clamp01((a - sternA(y)) / (8 + 6 * deep));
  return HB * bow * (1 - (0.1 + 0.4 * deep) * (1 - s) ** 2);
}
// Columns stay at fixed stations along the parallel body so frames line
// up vertically; only the end bays stretch to follow the stem and stern.
const COLS = 360;
function station(i, y) {
  const a = -37 + i * 0.2;
  if (a < -29) return lerp(sternA(y), -29, (a + 37) / 8);
  if (a > 24) return lerp(24, stemA(y), (a - 24) / 11);
  return a;
}
// Frames every 0.8 m pull the shell plating in slightly between strakes
// ("hungry horse"), which shows in grazing light along the parallel body.
const strakes = [BOOT, 0.95, 3.2];
function dish(a, y, top) {
  const seams = [...strakes, top];
  let k = 0;
  while (k < seams.length - 2 && y > seams[k + 1]) k++;
  const plate = Math.sin(Math.PI * clamp01((y - seams[k]) / (seams[k + 1] - seams[k])));
  return 0.03 * (0.5 - 0.5 * Math.cos(tau * a / 0.8)) * plate * smooth(-29, -26, a) * smooth(23, 20, a);
}
// Yaw that turns a +z facing plate onto the side shell at (a, y).
// Head and stern line chocks: stations along the hull and their height,
// set into the bulwark below the sheer.
// Midships chocks take the breast lines and springs to the quay bollards.
const CHOCKS = [33.2, 29.4, -35.6, -31.6, 18.5, 7.5, -7.5, -19.5];
const chockY = a => sheer(a) - 0.3;
const hullYaw = (a, y) => Math.atan2(-(halfBreadth(a + 0.1, y) - halfBreadth(a - 0.1, y)) / 0.2, 1);

// The shell plating goes into its own gloss mesh. Matte powder paint on a
// dark hull gives no lamp highlight, so the side reads as a hole in the
// night; a glossy topcoat shows the lamps and the plate dish between frames.
const hullParts = [];
function tube(points, r, radial, steps) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p))), steps, r, radial);
}
function hullPart(g, color = 0xffffff, list = hullParts) {
  g.deleteAttribute('uv');
  if (!g.attributes.color) {
    const c = linear(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) c.toArray(a, 3 * k);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  list.push(g);
  return g;
}
// Deck scuppers along the sheer strake, stations in metres.
// Only along the vehicle deck: forward of it the shell runs up to the bow.
const SCUPPERS = Array.from({ length: 15 }, (_, k) => -31 + k * 2.9 + 1.1 * hash(k, 3));
const SCUPPER_Y = 3.42;
// Weld beads catch the floodlights as fine lines, and rust runs from each
// scupper in a few broken streaks. Both are in the shader: they are too
// fine for the shell's vertices.
const HULL_GLSL = /* glsl */`
  {
    vec3 hp = vUWP;
    float fy = max(fwidth(hp.y), 1e-4), fx = max(fwidth(hp.x), 1e-4);
    // Bead profile: a 12 mm ridge. Its slope tilts the normal across it.
    float ty = 0., tx = 0.;
    // Strake seams every 2.25 m up the side from 0.95 m (the upper two
    // only where the shell rises to the forecastle) and butts every 7.2 m.
    // Each bead is a dark root line, never under a pixel, with its crown
    // catching the light a bead's width above it, so the plating still
    // reads as a grid of plates across the berth.
    float line = 0., crown = 0.;
    for (int i = 0; i < 4; i++) {
      float c = hp.y - (.95 + 2.25 * float(i));
      ty += -c / 3.6e-5 * exp(-c * c / 3.6e-5);
      line = max(line, exp(-c * c / max(1e-5, fy * fy * 2.)));
      float cc = c - max(.01, fy * 1.1);
      crown = max(crown, exp(-cc * cc / max(4e-5, fy * fy * 1.2)));
    }
    float cb = hp.x + 28.8 - 7.2 * floor((hp.x + 28.8) / 7.2 + .5);
    if (hp.x > -35.5 && hp.x < 34.) {
      tx += -cb / 3.6e-5 * exp(-cb * cb / 3.6e-5);
      line = max(line, exp(-cb * cb / max(1e-5, fx * fx * 2.)));
      float cc = cb + max(.01, fx * 1.1);
      crown = max(crown, .7 * exp(-cc * cc / max(4e-5, fx * fx * 1.2)));
    }
    // Fade the bead before it is finer than a pixel; keep a faint line.
    ty *= .012 * (1. - smoothstep(.004, .02, fy));
    tx *= .012 * (1. - smoothstep(.004, .02, fx));
    // Hungry horse: the plates dish in between the frames, every 0.8 m
    // along the parallel body, deepest midway between the seams. The
    // floods raking along the side pick it out as soft vertical ribs.
    float sk = hp.y < .95 ? 0. : hp.y < 3.2 ? 1. : 2. + floor((hp.y - 3.2) / 2.25);
    float sy0 = sk < .5 ? -.25 : .95 + 2.25 * (sk - 1.), sy1 = sk < .5 ? .95 : sy0 + 2.25;
    float plateH = sin(3.1416 * clamp((hp.y - sy0) / (sy1 - sy0), 0., 1.));
    float para = smoothstep(-29., -26., hp.x) * (1. - smoothstep(20., 23., hp.x)) * (1. - smoothstep(.015, .05, fx));
    tx += .3 * sin(6.2832 * hp.x / .8) * plateH * para;
    normal = normalize(normal + (viewMatrix * vec4(tx, ty, 0., 0.)).xyz * .35);
    // Dirt holds in the bead's lee, a dark hairline at any distance.
    diffuseColor.rgb *= (1. - .55 * line) * (1. + 1.1 * crown * (1. - line));
    // Each plate was faired and touched up on its own, so the paint steps
    // a shade at every seam and butt; salt and grime run down in streaks.
    float pk = floor((hp.x + 28.8) / 7.2);
    float pr = fract(sin(pk * 12.9898 + sk * 78.233) * 43758.5453);
    diffuseColor.rgb *= .8 + .4 * pr;
    roughnessFactor = clamp(roughnessFactor + .2 * (fract(pr * 17.3) - .5), .2, .9);
    // Small repairs are rolled on within a plate. Leave a margin at the
    // welds and feather the brush edge at least one projected pixel.
    vec2 pl = vec2(hp.x + 28.8 - 7.2 * pk, hp.y - sy0);
    vec2 ts = vec2(.28, .10) + vec2(.52, .18) * fract(pr * vec2(3.1, 5.3));
    vec2 margin = ts + .18;
    vec2 tc = mix(margin, vec2(7.2, sy1 - sy0) - margin, fract(pr * vec2(31.7, 7.9)));
    vec2 brush = texture2D(uNoise, hp.xy * .79).rg - .5;
    vec2 tq = abs(pl - tc) - ts + brush * .058;
    float edge = max(.015, max(fx, fy));
    float touch = step(.55, fract(pr * 13.7)) * (1. - smoothstep(-edge, edge, max(tq.x, tq.y)));
    touch *= 1. - smoothstep(.05, .15, edge);
    diffuseColor.rgb *= 1. + (.09 + .05 * brush.y) * touch;
    roughnessFactor = max(.2, roughnessFactor - .045 * touch);
    float hStreak = texture2D(uNoise, vec2(hp.x * 1.3, hp.y * .05 + .3)).g;
    diffuseColor.rgb *= .84 + .32 * hStreak;
    roughnessFactor = mix(roughnessFactor, roughnessFactor + .2, 1. - hStreak);
    // Salt dries pale in a ragged band above the boot-top, where the wash
    // of the harbour reaches.
    float salt = smoothstep(-.15, .1, hp.y) * (1. - smoothstep(.35, 1.4, hp.y + .5 * texture2D(uNoise, vec2(hp.x * .21, .7)).r));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .17, .17), .45 * salt * texture2D(uNoise, vec2(hp.x * .6, hp.y * .3 + .1)).b);
    // Rust from the scuppers: three runs each, wandering and broken by
    // the noise, fading down the side.
    float rust = 0.;
    if (hp.y < ${SCUPPER_Y.toFixed(2)} && hp.y > ${(BOOT + 0.1).toFixed(2)}) {
      float fall = ${SCUPPER_Y.toFixed(2)} - hp.y;
      for (int i = 0; i < ${SCUPPERS.length}; i++) {
        float d = hp.x - uScupper[i];
        if (abs(d) > .5) continue;
        for (int k = 0; k < 3; k++) {
          float o = (float(k) - 1.) * .07 + .02 * sin(float(i * 7 + k) * 1.7);
          float w = .012 + .02 * fall / (1. + fall) + .006 * float(k == 1);
          float len = 1.1 + 1.4 * fract(sin(float(i * 3 + k) * 12.9) * 43758.5);
          float wob = .015 * sin(hp.y * 7.3 + float(i + k)) + .008 * sin(hp.y * 19.1 + float(k));
          float offset = (d - o - wob) / w;
          float r = exp(-offset * offset - fall / len) * (k == 1 ? 1. : .6);
          rust = max(rust, r);
        }
      }
      rust *= .55 + .9 * texture2D(uNoise, vec2(hp.x * .9, hp.y * .12)).a;
      rust *= smoothstep(.0, .06, fall);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .075, .03), clamp(rust, 0., 1.) * .8);
    roughnessFactor = mix(roughnessFactor, .75, clamp(rust, 0., 1.));
  }
`;
function hullMesh(level) {
  if (!hullParts.length) return;
  // A satin topcoat: a sharper clearcoat mirrored the scene probe's signs
  // as a cyan marbling over the whole side.
  const m = new THREE.MeshPhysicalMaterial({ name: 'tideway-hull', vertexColors: true, metalness: 0,
    roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.34 });
  level.mats.surfaceOf.set(m, 'metal');
  level.mats.applyUnify(m, { grime: 0.05, wet: 0.5, rmin: 0.3, sat: 1, contact: 0.3, streaks: 0.15 });
  const unify = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.customProgramCacheKey = () => key.call(m) + '|tideway-hull';
  m.onBeforeCompile = (shader, renderer) => {
    unify.call(m, shader, renderer);
    shader.uniforms.uScupper = { value: SCUPPERS };
    shader.fragmentShader = `uniform float uScupper[${SCUPPERS.length}];\n` + shader.fragmentShader
      .replace('#include <lights_physical_fragment>', HULL_GLSL + '#include <lights_physical_fragment>');
  };
  const mesh = new THREE.Mesh(mergeGeometries(hullParts.splice(0)), m);
  mesh.name = 'tideway-hull';
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.receiveShadow = true;
  level.group.add(mesh);
}

function hull(d) {
  const black = linear(hullBlack), red = linear(bootRed), rust = linear(0x5a2a17), grime = linear(0x2e2b22);
  const scrape = linear(0x5b5a55);
  const scuppers = SCUPPERS;
  const onHull = (a, y, lift = 0.012) => [a, y, ZC + halfBreadth(a, y) + lift];
  // Topsides from the boot-top to the sheer.
  hullPart(sheet(COLS, 22, (u, v, out, i) => {
    let y = lerp(BOOT, sheer(-37 + i * 0.2), v);
    for (let k = 0; k < 3; k++) y = lerp(BOOT, sheer(station(i, y)), v);
    const a = station(i, y), top = sheer(a);
    out[0] = a; out[1] = y; out[2] = ZC + halfBreadth(a, y) - dish(a, y, top);
  }, ([a, y], c) => {
    c.copy(black).multiplyScalar(0.97 + 0.06 * hash(Math.round(a * 1.25), 7));
    // Rust weeps from the deck scuppers and the fender contact points.
    for (const s of scuppers) {
      const w = 1 - Math.abs(a - s) / 0.16;
      if (w > 0 && y < 3.4) c.lerp(rust, 0.5 * w * Math.exp(-(3.4 - y) / 1.6));
    }
    // Scrapes where the dolphins' panels and the floating fenders bear.
    for (const [s, yc, half] of [[-13, 1.5, 1.6], [13, 1.5, 1.6], [-8, 0.15, 2.6], [8, 0.15, 2.6]]) {
      const w = clamp01(1 - Math.abs(a - s) / half) * clamp01(1 - Math.abs(y - yc) / 1.2);
      if (w > 0) c.lerp(hash(Math.round(a * 7), Math.round(y * 9)) > 0.45 ? scrape : rust, 0.55 * w);
    }
    // Salt dries pale up the bow flare where the spray reaches.
    c.lerp(scrape, 0.22 * smooth(22, 32, a) * smooth(1.5, 4.5, y) * (0.6 + 0.4 * hash(Math.round(a * 3), Math.round(y * 2))));
    c.lerp(grime, 0.55 * smooth(0.35, BOOT, y));
  }));
  // Scupper openings under the sheer strake, each with a lip.
  for (const a of scuppers) {
    const b = halfBreadth(a, SCUPPER_Y), yaw = hullYaw(a, SCUPPER_Y);
    d.box(a, SCUPPER_Y, ZC + b + 0.004, 0.26, 0.09, 0.008, 0x050506, 'metal', 0.02, yaw);
    d.box(a, SCUPPER_Y - 0.055, ZC + b + 0.02, 0.3, 0.02, 0.04, 0x2a2b2c, 'metal', 0, yaw);
  }
  // Half-round weld seams along the strakes, with plate butts every 7.2 m.
  for (const y of [0.95, 3.2]) {
    const pts = [];
    for (let a = -33; a <= 30.01; a += 0.9) pts.push([a, y, ZC + halfBreadth(a, y) - dish(a, y, sheer(a)) + 0.002]);
    hullPart(tube(pts, 0.006, 3, pts.length), hullBlack);
  }
  for (let a = -28.8; a < 26; a += 7.2) {
    const pts = [];
    for (let y = BOOT + 0.05; y < sheer(a) - 0.1; y += 0.4) pts.push([a, y, ZC + halfBreadth(a, y) + 0.002]);
    hullPart(tube(pts, 0.006, 3, pts.length * 2), hullBlack);
  }
  // The upper strakes of the bow, where the shell rises to the forecastle.
  for (const y of [5.45, 7.7]) {
    const pts = [];
    for (let a = 5; a <= 36; a += 0.7) if (sheer(a) > y + 0.2 && halfBreadth(a, y) > 1) pts.push([a, y, ZC + halfBreadth(a, y) + 0.002]);
    if (pts.length > 2) hullPart(tube(pts, 0.006, 3, pts.length * 2), hullBlack);
  }
  // Draught marks at stem and stern: metric figures 0.1 m high on every
  // 0.2 m, the whole metres marked M, white on the hull and the bottom paint.
  for (const a of [32.9, -35.4]) {
    for (let k = 0; k <= 15; k++) {
      const y = -1.0 + k * 0.2, dm = 4 + Math.floor(k / 5), dec = (k % 5) * 2;
      const txt = dec ? String(dec) : dm + 'M';
      letters(d, txt, 0.1, 0.02, 0xeef0ea, (u, v) => onHull(a + u + (dec ? 0 : 0.05), y + v), 'enamel', 0.25);
    }
  }
  // Bottom paint from below the waterline to the boot-top. The basin water
  // is opaque, so the shell stops 0.7 m under it.
  // Red antifouling shows above the water at this light draught, under a
  // black boot-top band with a hard line between them.
  const rows = [-1.7, -1.3, -1, -0.63, -0.6, BOOT];
  const boot = linear(0x121416);
  hullPart(sheet(COLS / 2, rows.length - 1, (u, v, out, i, j) => {
    const y = rows[j], a = station(i * 2, y);
    out[0] = a; out[1] = y; out[2] = ZC + halfBreadth(a, y);
  }, ([a, y], c) => {
    if (y > -0.61) return c.copy(boot);
    c.copy(red).multiplyScalar((y > -1.05 ? 1 : 0.7) * (0.9 + 0.2 * hash(Math.round(a * 0.6), 11)));
  }));
  // The sloping transom closes the whole stern behind the vehicle door.
  const transom = [...rows, ...Array.from({ length: 8 }, (_, k) => lerp(0.3, sheer(-37), k / 7))];
  hullPart(sheet(1, transom.length - 1, (u, v, out, i, j) => {
    const y = transom[j], a = sternA(y);
    out[0] = a; out[1] = y; out[2] = ZC + (2 * u - 1) * halfBreadth(a, y);
  }, ([, y], c) => c.copy(y < -0.61 ? red : y < BOOT + 0.01 ? boot : black)));
  // The closed stern door, frame and seven hinges follow that rake.
  const rake = new THREE.Matrix4().makeShear(0, 0, sternA(1) - sternA(0), 0, 0, 0).setPosition(sternA(0), 0, ZC);
  d.box(-0.006, 2.155, 0, 0.012, 3.4, 4.73, hullBlack, 'enamel').applyMatrix4(rake);
  for (const b of [-2.4, 2.4]) d.box(-0.03, 2.155, b, 0.06, 3.4, 0.07, 0x2a2d2f, 'metal').applyMatrix4(rake);
  for (const y of [0.42, 3.89]) d.box(-0.03, y, 0, 0.06, 0.07, 4.87, 0x2a2d2f, 'metal').applyMatrix4(rake);
  for (let k = -3; k <= 3; k++) {
    d.rod([-0.08, 0.42, k * 0.7 - 0.15], [-0.08, 0.42, k * 0.7 + 0.15], 0.07, steel, 'metal', 8).applyMatrix4(rake);
  }

  // Sheer: a rounded gunwale bar caps the bulwark along its whole length.
  const sheerPts = [];
  for (let a = -36.6; a <= 39.2; a += a < 28 ? 1.85 : 0.55) {
    const y = sheer(a) + 0.02;
    sheerPts.push([a, y, ZC + halfBreadth(a, y - 0.05) - 0.02]);
  }
  sheerPts.push([stemA(sheer(39.6)), sheer(39.6) + 0.02, ZC + 0.02]);
  d.pipe(sheerPts, 0.055, 0x1e2328, 'enamel', 6, sheerPts.length * 3);
  // Half-round steel belting at two heights, faired into the shell at the ends.
  for (const [y, r, a0, a1] of [[0.48, 0.085, -33.5, 29], [2.85, 0.1, -34.5, 30]]) {
    const pts = [];
    for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / 24) {
      const end = Math.min(a - a0, a1 - a) < 0.5 ? 0.13 : 0;
      pts.push([a, y, ZC + halfBreadth(a, y) + r * 0.35 - end]);
    }
    d.pipe(pts, r, 0x1e2022, 'enamel', 8, 50);
  }
  // The ship's name high on the bow flare, under the forecastle.
  // Welded bead letters, painted: each stands proud of the plating and
  // throws a thin shadow down and aft under the deck floods.
  const vessel = vesselName.toUpperCase();
  letters(d, vessel, 0.72, 0.12, 0x0b0d10, (u, v) => onHull(u + 25.6 - 0.022, v + 6.1 - 0.03, 0.008));
  letters(d, vessel, 0.72, 0.12, 0xe4e6e0, (u, v) => onHull(u + 25.6, v + 6.1, 0.016));
  // The bow has had a few winters: rust weeps from the bulwark's freeing
  // ports and the mooring chocks down past the name.
  for (let k = 0; k < 18; k++) {
    const a = 20.5 + 12 * hash(k, 71), len = 0.4 + 1.6 * hash(k, 72), y = sheer(a) - 0.45 - len / 2;
    d.box(a, y, ZC + halfBreadth(a, y) + 0.011, 0.012 + 0.016 * hash(k, 73), len, 0.003, k % 3 ? 0x4a2414 : 0x6b3a20, 'powder', 0, hullYaw(a, y));
  }
  letters(d, vessel, 0.5, 0.085, 0xeef0ea, (u, v) => [sternA(v + 2.35) - 0.018, v + 2.35, ZC + u]);
  // A circular thruster mark in the local tangent plane. Orthogonalise
  // the two tangents before draping the ring and its cross over the flare.
  for (const a of [31.4, -33.2]) {
    const yaw = hullYaw(a, 0.55), right = V(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = V(0, 1, (halfBreadth(a, 0.65) - halfBreadth(a, 0.45)) / 0.2);
    up.addScaledVector(right, -right.dot(up)).normalize();
    const paint = g => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), v = p.getY(i);
        p.setXYZ(i, ...onHull(a + u * right.x + v * up.x, 0.55 + v * up.y));
      }
      g.computeVertexNormals();
      d.add(g, 0xeef0ea, 'enamel');
    };
    paint(new THREE.RingGeometry(0.36, 0.46, 20));
    const s = 0.31 * Math.SQRT1_2;
    const { points, indices } = strokeMesh([[[-s, -s], [s, s]], [[-s, s], [s, -s]]], 0.07, { squareCaps: false });
    const cross = new THREE.BufferGeometry();
    cross.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, y]) => [x, y, 0]), 3));
    cross.setIndex(indices);
    paint(cross);
  }
  // Load line mark amidships.
  {
    const a = 0.6, b = halfBreadth(a, 0.2) + 0.01;
    d.add(new THREE.RingGeometry(0.2, 0.235, 18).translate(a, 0.16, ZC + b), 0xeef0ea, 'enamel');
    d.box(a, 0.16, ZC + b, 0.62, 0.035, 0.006, 0xeef0ea, 'enamel');
    d.box(a + 0.65, 0.36, ZC + b, 0.035, 0.58, 0.006, 0xeef0ea, 'enamel');
    for (const y of [0.1, 0.24, 0.38, 0.52]) d.box(a + 0.83, y, ZC + b, 0.32, 0.03, 0.006, 0xeef0ea, 'enamel');
  }
  // Anchor in its pocket under the flare, with the hawse lip.
  {
    const a = 32.3, y = 7.3, b = halfBreadth(a, y);
    const yaw = hullYaw(a, y);
    // The pocket: a recess shaded from its lit lip to black at the back,
    // with a white-painted rim so it reads from the quay.
    const pocket = new THREE.CircleGeometry(0.62, 24).scale(1.2, 1, 1);
    {
      const pp = pocket.attributes.position, pc = [];
      for (let i = 0; i < pp.count; i++) {
        const r = Math.hypot(pp.getX(i) / 1.2, pp.getY(i)) / 0.62, g = 0.012 + 0.09 * r ** 3;
        pc.push(g, g * 0.95, g * 0.9);
      }
      pocket.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
    }
    d.add(pocket.rotateY(yaw).translate(a, y, ZC + b + 0.01), 0xffffff, 'metal');
    d.add(new THREE.TorusGeometry(0.62, 0.05, 5, 24).scale(1.2, 1, 1).rotateY(yaw).translate(a, y, ZC + b + 0.02), 0xd9dbd6, 'enamel');
    // The stockless anchor housed in it: the shank up into the hawse pipe,
    // a link of cable above it, the crown and its two flukes spread across
    // the bottom of the pocket.
    d.box(a, y + 0.02, ZC + b + 0.1, 0.16, 0.95, 0.14, 0x2a2624, 'metal', 0.03, yaw);
    d.add(new THREE.TorusGeometry(0.11, 0.035, 5, 10).scale(1, 1.5, 1).rotateY(yaw + halfPi).translate(a, y + 0.55, ZC + b + 0.08), 0x2a2624, 'metal');
    d.box(a, y - 0.42, ZC + b + 0.13, 0.42, 0.2, 0.22, 0x2a2624, 'metal', 0.05, yaw);
    for (const k of sides) {
      const outline = [[0, -0.1], [0.5, -0.16], [0.56, 0.12], [0.12, 0.1]].map(([u, v]) => new THREE.Vector2(k * u, v));
      const fluke = new THREE.Shape(k < 0 ? outline.reverse() : outline);
      const g = new THREE.ExtrudeGeometry(fluke, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
      g.deleteAttribute('uv');
      d.add(g.rotateZ(k * 0.35).rotateY(yaw).translate(a + k * 0.12, y - 0.46, ZC + b + 0.08), 0x2f2a26, 'metal');
    }
    // Rust bleeds down from the hawse.
    for (const k of [-0.2, 0, 0.25]) {
      const g = new THREE.PlaneGeometry(0.09, 1.6, 1, 2);
      g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2], 3));
      g.rotateY(hullYaw(a + k, y - 1.35)).translate(a + k, y - 1.35, ZC + halfBreadth(a + k, y - 1.35) + 0.013);
      d.add(g, 0x4a2414, 'enamel');
    }
  }
  // Side shell mooring openings and a pilot door with its hinges.
  for (const a of [21, -25.5]) {
    const b = halfBreadth(a, 2.55) + 0.01;
    d.add(new THREE.CircleGeometry(0.33, 16).scale(1.5, 1, 1).translate(a, 2.55, ZC + b), 0x060708, 'metal');
    d.add(new THREE.TorusGeometry(0.33, 0.06, 6, 18).scale(1.5, 1, 1).translate(a, 2.55, ZC + b + 0.02), 0x2b2e30, 'metal');
  }
  {
    const a = 16.5, b = halfBreadth(a, 1.6) + 0.01, outline = roundRect(1.12, 1.82, 0.2);
    outline.holes.push(roundRect(1.0, 1.7, 0.15, new THREE.Path()));
    const frame = new THREE.ExtrudeGeometry(outline, { depth: 0.025, bevelEnabled: false, curveSegments: 3 });
    frame.deleteAttribute('uv');
    d.add(frame.rotateY(hullYaw(a, 1.6)).translate(a, 1.6, ZC + b), 0x26292b, 'enamel');
    for (const y of [1.0, 2.2]) d.box(a - 0.6, y, ZC + b + 0.03, 0.09, 0.2, 0.05, 0x26292b, 'metal');
  }
  // No portholes: a ro-pax hull is vehicle deck from the boot-top to the
  // sheer. Its plating carries only the shell doors, the scuppers, and the
  // rust and salt the harbour leaves.
  // The company's name, modest and white, aft on the hull.
  letters(d, 'TIDEWAY', 1.2, 0.2, 0x0b0d10, (u, v) => onHull(u - 13.9 - 0.03, v + 1.2 - 0.04, 0.008));
  letters(d, 'TIDEWAY', 1.2, 0.2, 0xeceee8, (u, v) => onHull(u - 13.9, v + 1.2, 0.016));
  // Livery: a coral band with a mint pinstripe under it follows the sheer
  // the length of the ship and sweeps up the bow to the stem.
  for (const [o0, o1, color] of [[-0.5, -0.26, coral], [-0.64, -0.58, 0x3ec9c1]]) {
    d.add(sheet(240, 1, (u, v, out) => {
      const a = lerp(-34.6, 38.4, u), y = sheer(a) + lerp(o0, o1, v);
      out[0] = a; out[1] = y; out[2] = ZC + halfBreadth(a, y) - dish(a, y, sheer(a)) + 0.013;
    }), color, 'enamel');
  }
  // Forecastle deck a metre inside the bow bulwark, and the rail along it.
  d.add(sheet(30, 2, (u, v, out) => {
    const a = lerp(21.6, 39.2, u), y = sheer(a) - 1.0;
    out[0] = a; out[1] = y; out[2] = ZC + (1 - 2 * v) * Math.max(0.05, halfBreadth(a, y) - 0.03);
  }), 0x4e5953, 'paint');
  const bowRail = [];
  for (let a = 23.4; a <= 38.6; a += 1.4) bowRail.push([a, sheer(a) + 0.05, ZC + halfBreadth(a, sheer(a)) - 0.07]);
  railing(d, bowRail, 1.0, shipWhite, 1.4);
}

// ---------------------------------------------------------------- superstructure
// A modern ro-pax after the night ferries at Belfast and Dublin: a slab-sided
// white casing over the vehicle decks, flush with the hull, carries the
// name; three decks of passenger and crew space step back above it, each
// wrapped in a continuous band of tinted glazing. Decks are 2.8 m apart.

// Deck house plan: rounded front (ellipse), radiused aft corners.
function plan(a0, a1, w, front, aft = 0.6, chords = 128, corner = aft) {
  const s = new THREE.Shape();
  s.moveTo(a0 + aft, -w);
  if (front > 0) {
    // The front is set out point by point, so the glazing that wraps it
    // sits on a smooth round; the corners stay coarse.
    for (let k = 0; k <= chords; k++) {
      const t = -halfPi + Math.PI * k / chords;
      s.lineTo(a1 - front + front * Math.cos(t), w * Math.sin(t));
    }
  } else if (corner) {
    s.lineTo(a1 - corner, -w); s.quadraticCurveTo(a1, -w, a1, -w + corner);
    s.lineTo(a1, w - corner); s.quadraticCurveTo(a1, w, a1 - corner, w);
  } else {
    s.lineTo(a1, -w);
    s.lineTo(a1, w);
  }
  if (aft) {
    s.lineTo(a0 + aft, w); s.quadraticCurveTo(a0, w, a0, w - aft);
    s.lineTo(a0, -w + aft); s.quadraticCurveTo(a0, -w, a0 + aft, -w);
  } else s.lineTo(a0, w);
  return s;
}

// The extrusion's bevel stands 40 mm proud of the plan all round.
const BEVEL = 0.04;
function house(d, a0, a1, w, y0, y1, front, color = shipWhite, aft = 0.6) {
  const g = new THREE.ExtrudeGeometry(plan(a0, a1, w, front, aft), {
    depth: y1 - y0 - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL,
    bevelSegments: 1, curveSegments: front > 0 ? 6 : 3,
  });
  g.deleteAttribute('uv');
  g.rotateX(halfPi).translate(0, y1 - BEVEL, ZC);
  return d.add(g, color, 'powder');
}

// The deck edge plating stands proud of the house front as a drip band.
function deckEdge(d, a0, a1, w, y, front, color = shipWhite) {
  // Amidships the band butts squarely into the wider aft block and
  // forward lounge. Only a free end gets a return around the corner.
  const over = 0.08;
  let start = a0 - over, end = a1 + over, aft = 0.66, corner = 0.66;
  for (const [lo, hi, breadth, , deck] of HOUSES) {
    if (deck !== y || breadth <= w) continue;
    if (lo < a0 && a0 < hi) { start = hi + over; aft = 0; }
    if (lo < a1 && a1 < hi) { end = lo - over; corner = 0; }
  }
  const g = new THREE.ExtrudeGeometry(plan(start, end, w + over, front > 0 ? front + over : 0, aft, 64, corner), {
    depth: 0.2, bevelEnabled: false, curveSegments: front > 0 ? 6 : 3,
  });
  g.deleteAttribute('uv');
  g.rotateX(halfPi).translate(0, y + 0.02, ZC);
  d.add(g, color, 'powder');
}

const DECK = { casing: 9.2, d7: 12.0, d8: 14.8, d9: 17.6 };
// [a0, a1, half breadth, y0, y1, front radius]. The casing sits just
// inside the shell, which covers it forward. Deck 7 is the boat deck: its
// house stands back 2 m from the side between an aft block and the
// forward lounge, so the lifeboats hang at the deck edge in the open, and
// deck 8 steps back with it. Deck 9 carries the bridge.
const HOUSES = [
  [-32, 24, 6.98, 3.4, DECK.casing, 2.5],
  [-28, 8.6, 4.9, DECK.casing, DECK.d7, 0],
  [-28.2, -24.2, 6.95, DECK.casing, DECK.d7, 0],
  [8.4, 21, 6.95, DECK.casing, DECK.d7, 4],
  [-24, 8.6, 4.8, DECK.d7, DECK.d8, 0],
  [8.4, 19, 6.2, DECK.d7, DECK.d8, 3.6],
  [8.6, 17, 5.0, DECK.d8, DECK.d9, 2.2],
];
// Glazing bands: the house each runs along, its centre height, where it
// starts aft (and stops), the rooms behind it (0 lounge, 1 cabins, 2 crew,
// 3 bridge), the share of panes lit, a hash key and how far round the
// front it wraps; pane size and pitch where they differ from the
// continuous bands. Deck 9 turns into the bridge forward of `bridge`.
// Bands at one height share a pitch, so the sea mirrors them as one row.
const PANE_W = 1.2, PANE_H = 1.3;
const BANDS = [
  { house: 0, y: 7.85, a0: -24.6, a1: 16.8, kind: 1, lit: 0.64, key: 601, w: 1.0, h: 0.72, pitch: 2.4, out: 0.018, round: true },
  { house: 1, y: 10.6, a0: -24.0, a1: 8.4, kind: 0, key: 701 },
  { house: 3, y: 10.6, a0: 8.4, kind: 0, key: 711, wrap: 0.3, h: 1.6 },
  { house: 4, y: 13.4, a0: -22.8, a1: 8.4, kind: 1, lit: 0.62, key: 801 },
  { house: 5, y: 13.4, a0: 8.4, kind: 0, key: 811, wrap: 0.3, h: 1.5 },
  { house: 6, y: 16.25, a0: 9.2, kind: 2, lit: 0.55, key: 901, wrap: -0.9, bridge: 12.2 },
];

// Blackbody tint (Tanner Helland's fit) for lamp colour temperatures.
function kelvin(K) {
  const t = K / 100, c = v => clamp01(v / 255);
  const g = t <= 66 ? 99.4708 * Math.log(t) - 161.1196 : 288.1222 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177 * Math.log(t - 10) - 305.0448;
  return new THREE.Color().setRGB(1, c(g), c(b), THREE.SRGBColorSpace);
}
// Lamps from 2700 to 4200 K, each pane at 0.35 to 1.0 of full. Lounges are
// lit in runs of five panes with the odd one off; cabins and crew rooms
// one by one, about three in five occupied. A room nobody is in still
// glows faintly from its corridor or a reading lamp, so no pane is a black
// hole. The bridge is kept dark for the watch's night vision, but its
// consoles and chart table give off a dim cool glow.
const white = new THREE.Color(1, 1, 1);
function paneLamp(band, j, kind) {
  if (kind === 3) return kelvin(7500).multiplyScalar(0.09 + 0.06 * hash(j, 907));
  const zone = band.kind === 0 ? Math.floor(j / 5) : j;
  const on = band.kind === 0 ? hash(zone, band.key) < 0.8 && hash(j, band.key + 3) < 0.9 : hash(j, band.key) < band.lit;
  const K = 2700 + 1500 * hash(zone, band.key + 1);
  if (!on) return hash(j, band.key + 4) < 0.92 ? kelvin(2600).multiplyScalar(0.1 + 0.1 * hash(j, band.key + 6)) : null;
  return kelvin(K).lerp(white, 0.12).multiplyScalar(0.35 + 0.65 * hash(j, band.key + 2));
}
// The panes of a band: one per 1.2 m along the berth side, then chords of
// the same width round the house's elliptical front.
function bandPanes(band) {
  const [, a1, w0, , , f0] = HOUSES[band.house], end = Math.min(band.a1 ?? Infinity, a1 - f0), w = w0 + BEVEL, front = f0 + BEVEL, out = [];
  const pw = band.w ?? PANE_W, ph = band.h ?? PANE_H, pitch = band.pitch ?? pw;
  let j = 0;
  for (let a = band.a0 + pitch / 2; a <= end - pitch / 2 + 1e-6; a += pitch) {
    out.push({ x: a, z: ZC + w + (band.out ?? 0.012), yaw: 0, kind: band.bridge !== undefined && a > band.bridge ? 3 : band.kind, j: j++, side: true });
  }
  const pt = t => [a1 - f0 + front * Math.cos(t), w * Math.sin(t)];
  if (band.wrap !== undefined && f0 > 0) for (let t = halfPi; ;) {
    const [x0, b0] = pt(t);
    let lo = t - 1.5, hi = t;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2, [x1, b1] = pt(m);
      if (Math.hypot(x1 - x0, b1 - b0) > pw) lo = m; else hi = m;
    }
    if (hi < band.wrap) break;
    const [x1, b1] = pt(hi), l = Math.hypot(x1 - x0, b1 - b0), nx = (b0 - b1) / l, nb = (x1 - x0) / l;
    // A flat pane on a round front: set it out by the arc's rise over the
    // chord, or the wall swallows its middle and leaves only the mullions.
    const [xm, bm] = pt((t + hi) / 2), rise = (xm - (x0 + x1) / 2) * nx + (bm - (b0 + b1) / 2) * nb + 0.016;
    out.push({ x: (x0 + x1) / 2 + nx * rise, z: ZC + (b0 + b1) / 2 + nb * rise, yaw: Math.atan2(nx, nb),
      kind: band.bridge !== undefined ? 3 : band.kind, j: j++, side: false });
    t = hi;
  }
  // The bridge windows rake out at the top, 12 degrees, against glare.
  return out.map(p => ({ ...p, y: band.y, w: pw, h: ph, seed: hash(p.j, band.key + 5), lamp: paneLamp(band, p.j, p.kind), tilt: p.kind === 3 ? 0.21 : 0 }));
}

// Glazing rows on the berth side for the sea shader: centre height,
// spacing and the lamp of every pane. Bands at one height are one row,
// with dark slots where a house steps back or a gap falls.
export function shipRows() {
  const rows = new Map();
  for (const band of BANDS) {
    const panes = bandPanes(band).filter(p => p.side);
    if (!panes.length) continue;
    const pitch = band.pitch ?? band.w ?? PANE_W, pw = band.w ?? PANE_W, ph = band.h ?? PANE_H;
    const row = rows.get(band.y) ?? { y: band.y, hh: ph / 2 - 0.05, pitch, hw: pw / 2 - 0.04, panes: [] };
    row.panes.push(...panes);
    rows.set(band.y, row);
  }
  return [...rows.values()].map(({ panes, ...row }) => {
    const a0 = Math.min(...panes.map(p => p.x)), n = Math.round((Math.max(...panes.map(p => p.x)) - a0) / row.pitch) + 1;
    const lit = new Array(n).fill(null);
    for (const p of panes) lit[Math.round((p.x - a0) / row.pitch)] = p.lamp;
    return { ...row, a0, lit };
  });
}

// Each pane is one quad of the glazing mesh carrying its room: half width
// and height, a seed, the room kind, its axis along the band and its lamp.
const glazing = [];
function paneGeometry(p) {
  const pw = p.w ?? PANE_W, ph = p.h ?? PANE_H;
  const g = new THREE.PlaneGeometry(pw, ph);
  g.deleteAttribute('uv');
  const pos = g.attributes.position, n = pos.count, lamp = p.lamp ?? new THREE.Color(0, 0, 0);
  const m = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z);
  const axis = V(1, 0, 0).transformDirection(m), local = [], room = [], ax = [], lit = [];
  for (let i = 0; i < n; i++) {
    local.push(pos.getX(i), pos.getY(i));
    room.push(pw / 2, ph / 2, p.seed, p.kind);
    ax.push(axis.x, axis.y, axis.z);
    lit.push(lamp.r, lamp.g, lamp.b);
  }
  // A raked pane leans its head out over its sill.
  if (p.tilt) g.rotateX(p.tilt).translate(0, 0, Math.sin(p.tilt) * ph / 2);
  g.setAttribute('aLocal', new THREE.Float32BufferAttribute(local, 2));
  g.setAttribute('aRoom', new THREE.Float32BufferAttribute(room, 4));
  g.setAttribute('aAxis', new THREE.Float32BufferAttribute(ax, 3));
  g.setAttribute('aLamp', new THREE.Float32BufferAttribute(lit, 3));
  glazing.push(g.applyMatrix4(m));
}

// Tinted glass with the rooms behind it. The view ray is cast into one
// continuous deck, so neighbouring panes look into the same space: the
// ceiling with its rows of downlights or cabin panels, the back wall, the
// floor, rows of lounge seats, and blinds let down part way just behind
// the glass. Each pane's own lamp lights what is seen through it. The
// glass mirrors the quay, the terminal and the lamps.
const glazingGlsl = () => /* glsl */`
  varying vec2 vLocal; varying vec4 vRoom; varying vec3 vAxis, vLamp, vCabW, vCabN;
  float cHash(float x) { return fract(sin(x * 91.7) * 43758.5453); }
  float cBand(float c, float hw, float fw) { return 1. - smoothstep(hw - fw, hw + fw, abs(c)); }
  // A quay lamp in the glass: the lens and its halo in the rain.
  vec3 cGlint(vec3 P, vec3 R, vec3 L, float k) {
    vec3 v = L - P;
    float dist = length(v), c = dot(R, v / dist);
    if (c < .99) return vec3(0.);
    float w = .5 * pow(.22 / dist, 2.);
    return vec3(1., .9, .78) * k * (exp((c - 1.) / w) + .04 * exp((c - 1.) / (w * 60.)));
  }
  // What the berth-side glass mirrors: the wet quay, the terminal's glazed
  // band and sign, the town's towers and the sky glow.
  vec3 cEnv(vec3 P, vec3 R, vec3 hz, float pix) {
    vec3 env = mix(hz * 1.3, vec3(.006, .0065, .008), smoothstep(0., .45, R.y));
    if (R.y < 0.) env = vec3(.014, .012, .01) + vec3(.05, .04, .03) * smoothstep(-.6, -.1, R.y);
    if (R.z > .05) {
      float tf = (-10.2 - P.z) / R.z;
      vec3 q = P + R * tf;
      float f = tf * pix;
      if (abs(q.x) < 20.6 && q.y > 0. && q.y < 6.3) {
        env = vec3(.02, .02, .022) + vec3(1., .86, .66) * .3 * cBand(q.y - 4.17, .6, f) * (1. - .7 * cBand(fract(q.x / 1.3 + .5) - .5, .04, f / 1.3));
        env += vec3(1., .95, .88) * 1.5 * cBand(q.y - 4.8, .03, f) * step(abs(q.x), 20.);
        env += mix(vec3(.55, 1., .95), vec3(1., .95, .87), step(-2.4, q.x)) * .8 * cBand(q.y - 5.79, .3, f) * step(abs(q.x), 7.4) * step(.4, fract(q.x / .52));
      } else if (q.y > 6.3) {
        float tw = (30. - P.z) / R.z;
        vec3 w = P + R * tw;
        float block = floor(w.x / 14.), top = 18. + 24. * cHash(block * 3.1 + 1.);
        if (w.y < top && abs(w.x) < 70.) {
          vec2 bay = floor(vec2(w.x / 1.4, w.y / 2.8));
          float fw = tw * pix, on = step(.75, cHash(bay.x * 7.31 + bay.y * 1.97));
          float pane = cBand(fract(w.x / 1.4) - .5, .3, fw / 1.4) * cBand(fract(w.y / 2.8) - .5, .28, fw / 2.8);
          env = vec3(.005, .005, .006) + mix(vec3(1., .8, .55), vec3(.7, .85, 1.), step(.8, cHash(bay.x + bay.y * 13.))) * .6 * on * pane;
        }
      }
    }
    ${glintCalls('env += cGlint(P, R')}
    return env;
  }
  vec3 glazing(vec3 hz) {
    vec3 N = normalize(vCabN), T = normalize(vAxis - N * dot(vAxis, N)), B = cross(N, T);
    vec3 ray = normalize(vCabW - cameraPosition);
    vec3 rd = vec3(dot(ray, T), dot(ray, B), min(dot(ray, N), -.002));
    // A level sightline through the pane still needs a nonzero divisor.
    rd.xy = (2. * step(vec2(0.), rd.xy) - 1.) * max(abs(rd.xy), vec2(1e-4));
    vec2 p = vLocal;
    float hw = vRoom.x, hh = vRoom.y, seed = vRoom.z, kind = vRoom.w;
    float along = dot(vCabW, T) - p.x, pix = length(fwidth(ray));
    float D = kind < .5 ? 6. : kind < 1.5 ? 3. : 3.6, C = hh + .35, F = -hh - .85;
    float tz = -D / rd.z, ty = ((rd.y > 0. ? C : F) - p.y) / rd.y, t = min(tz, ty);
    vec3 h = vec3(p, 0.) + rd * t;
    float wx = along + h.x, fw = t * pix;
    vec3 lamp = vLamp * 3.;
    float lit = step(.001, vLamp.r + vLamp.g + vLamp.b);
    vec3 col;
    if (t == ty && rd.y > 0.) {
      // Ceiling: two rows of downlights in the lounges, one panel a cabin.
      float g = kind < .5 ? cBand(fract(wx / 1.8) - .5, .05, fw / 1.8) * cBand(abs(h.z + 2.4) - 1.2, .07, fw)
        : cBand(fract((wx + 2.4 * cHash(seed + 4.)) / 2.4) - .5, .12, fw / 2.4) * cBand(h.z + 1.4, .22, fw);
      col = lamp * (.16 + 6. * g) * (1. - .5 * smoothstep(1., D, -h.z)) + vec3(.004);
    } else if (t == ty) {
      col = lamp * .05 * (1. - .6 * smoothstep(.5, D, -h.z)) + vec3(.003);
    } else {
      float up = clamp((h.y - F) / (C - F), 0., 1.);
      vec3 wall = kind < .5 ? vec3(.42, .38, .33) : kind < 1.5 ? vec3(.5, .48, .45) : vec3(.4, .42, .44);
      // Cabin doors on the corridor wall; a servery counter in the lounge.
      float door = kind > .5 ? cBand(fract((wx + 3.7 * cHash(floor(along / 9.6))) / 2.4) - .5, .18, fw / 2.4) * step(h.y, F + 2.05) : 0.;
      float counter = kind < .5 ? step(h.y, F + 1.05) * step(.6, cHash(floor(wx / 4.8) + 3.)) : 0.;
      col = wall * lamp * .2 * (.4 + .6 * up) * (1. - .55 * door) * (1. - .5 * counter) + vec3(.004);
    }
    // Seat backs in two rows across the lounge, in blocks of three.
    if (kind < .5) for (int r = 0; r < 2; r++) {
      float ts = (-1.3 - 2.3 * float(r)) / rd.z;
      if (ts >= t) continue;
      vec2 q = p + rd.xy * ts;
      float x = along + q.x + 1.1 * float(r), top = F + 1. + .12 * step(.5, cHash(floor(x / 1.9) + float(r) * 7.));
      if (q.y < top && fract(x / 1.9) < .93) {
        col = vec3(.12, .14, .2) * (lamp * .3 + .004) * (.5 + .5 * smoothstep(F + .4, top, q.y));
        t = ts;
      }
    }
    // Blinds let down part way just behind the glass, lit through.
    float pick = cHash(seed + 5.), drop = pick < (kind < .5 ? .25 : kind < 2.5 ? .5 : 0.) ? (.12 + .88 * cHash(seed + 6.)) * 2. * hh : 0.;
    float tb = -.06 / rd.z;
    vec2 hb = p + rd.xy * tb;
    if (drop > 0. && hb.y > hh - drop && tb < t) {
      vec3 cloth = cHash(seed + 8.) < .55 ? vec3(.6, .56, .48) : cHash(seed + 9.) < .5 ? vec3(.42, .44, .46) : vec3(.3, .36, .45);
      float slat = kind > 1.5 ? .8 + .2 * cBand(fract(hb.y / .05) - .5, .3, tb * pix / .05) : 1.;
      col = cloth * slat * (lamp * .4 + vec3(.012));
    }
    col += (1. - lit) * vec3(.003, .0035, .004);
    // Tinted glass passes about half.
    col *= vec3(.48, .53, .55);
    float fres = .05 + .95 * pow(1. - clamp(-dot(ray, N), 0., 1.), 5.);
    vec3 R = reflect(ray, N);
    vec3 glass = col * (1. - fres) + cEnv(vCabW, R, hz, pix) * fres;
    // Mullion at each joint, head and sill rails.
    float fx = fwidth(p.x) + 1e-4, fy = fwidth(p.y) + 1e-4;
    float frame = max(smoothstep(hw - .035 - fx, hw - .035 + fx, abs(p.x)), smoothstep(hh - .045 - fy, hh - .045 + fy, abs(p.y)));
    return mix(glass, vec3(.016, .017, .019), frame);
  }
`;
function glazingMesh(level) {
  if (!glazing.length) return;
  const g = mergeGeometries(glazing.splice(0));
  const m = new THREE.MeshStandardMaterial({ name: 'shipGlass', color: 0x040506, roughness: 0.05, metalness: 0 });
  m.userData.noUnify = true;
  level.mats.surfaceOf.set(m, 'glass');
  m.customProgramCacheKey = () => 'tideway-ship-glazing';
  m.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec2 aLocal; attribute vec4 aRoom; attribute vec3 aAxis, aLamp;
      varying vec2 vLocal; varying vec4 vRoom; varying vec3 vAxis, vLamp, vCabW, vCabN;
` + shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vLocal = aLocal; vRoom = aRoom; vAxis = aAxis; vLamp = aLamp;
      vCabW = (modelMatrix * vec4(transformed, 1.)).xyz; vCabN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = glazingGlsl() + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_FOG
        vec3 cHz = fogColor;
      #else
        vec3 cHz = vec3(.03, .028, .03);
      #endif
      totalEmissiveRadiance += glazing(cHz);`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'tideway-ship-glazing';
  mesh.receiveShadow = false;
  level.group.add(mesh);
}

// Weathertight steel door: radiused leaf, coaming, dogs and a small light.
function shipDoor(d, x, y, z, yaw = 0) {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const leaf = new THREE.ExtrudeGeometry(roundRect(0.78, 1.82, 0.16), { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1, curveSegments: 3 });
  leaf.deleteAttribute('uv');
  d.add(leaf.translate(0, 0.95, 0).applyMatrix4(m), 0xdfe2dc, 'enamel');
  for (const [u, v] of [[-0.3, 0.35], [-0.3, 1.55], [0.32, 0.4], [0.32, 0.95], [0.32, 1.5]]) {
    d.add(new THREE.BoxGeometry(0.1, 0.03, 0.03).translate(u, v, 0.06).applyMatrix4(m), 0x3c4246, 'metal');
  }
  d.add(new THREE.CircleGeometry(0.11, 12).translate(0, 1.42, 0.05).applyMatrix4(m), 0x0c1216, 'glass');
  d.add(new THREE.BoxGeometry(0.14, 0.09, 0.08).translate(0, 2.0, 0.05).applyMatrix4(m), glow(warmLamp, 3.2), 'light');
}

// Stanchion rails with three courses, following deck-edge points.
function railing(d, pts, height = 1.05, color = shipWhite, spacing = 1.45, kind = 'enamel', welds = false) {
  const path = pts.map(p => V(...p));
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k], b = path[k + 1], len = a.distanceTo(b), n = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i <= n; i++) {
      if (i === n && k + 2 < path.length) continue;
      const p = a.clone().lerp(b, i / n);
      d.rod(p, p.clone().setY(p.y + height), 0.021, color, kind, 5);
      if (welds) for (const h of [0.45, 0.85, height]) d.add(new THREE.SphereGeometry(0.03, 5, 3).translate(p.x, p.y + h, p.z), color, kind);
    }
    for (const [h, r] of [[0.42, 0.013], [0.78, 0.013], [height, 0.026]]) {
      d.rod(a.clone().setY(a.y + h), b.clone().setY(b.y + h), r, color, kind, h === height ? 7 : 5);
    }
  }
}

// White liferaft canisters lying across an inclined rack, each held by two
// yellow straps to the hydrostatic release, the rack sloping outboard.
function canisterRack(d, a0, count, y, b) {
  const p0 = a0 - 0.55, p1 = a0 + (count - 1) * 0.85 + 0.55, frame = 0x7b8487;
  for (const [o, h] of [[-0.55, 0.32], [0.55, 0.14]]) {
    bar(d, [p0, y + h, ZC + b + o], [p1, y + h, ZC + b + o], 0.08, 0.08, frame, 'metal');
    for (const a of [p0 + 0.05, (p0 + p1) / 2, p1 - 0.05]) bar(d, [a, y, ZC + b + o], [a, y + h, ZC + b + o], 0.06, 0.06, frame, 'metal');
  }
  const tilt = Math.atan2(0.18, 1.1), profile = [[0, -0.76], [0.2, -0.74], [0.3, -0.66], [0.33, -0.48], [0.33, -0.03], [0.35, -0.02], [0.35, 0.02], [0.33, 0.03], [0.33, 0.48], [0.3, 0.66], [0.2, 0.74], [0, 0.76]];
  for (let i = 0; i < count; i++) {
    const a = a0 + i * 0.85, cy = y + 0.6, cz = ZC + b;
    lathe(d, 0, 0, 0, profile, 0xf2f2ec, 'enamel', 12).rotateX(halfPi).rotateX(tilt).translate(a, cy, cz);
    for (const s of [-0.38, 0.38]) {
      d.add(new THREE.TorusGeometry(0.336, 0.012, 4, 16).translate(0, 0, s).rotateX(tilt).translate(a, cy, cz), 0xd8b22a, 'laminate');
    }
    d.box(a, cy - 0.38, cz + 0.62, 0.12, 0.1, 0.06, 0x2f3438, 'metal');
  }
}

// Marine evacuation system stowage: a white box with its red band, hinged
// side door and the chute's handle in a glazed case.
function mesBox(d, a, y, z, k) {
  d.box(a, y + 1.15, z, 2.2, 2.3, 1.7, 0xeeefe9, 'enamel', 0.06);
  d.box(a, y + 1.75, z + k * 0.856, 2.0, 0.28, 0.01, 0xc8261c, 'enamel');
  d.box(a, y + 0.95, z + k * 0.856, 1.5, 1.3, 0.01, 0xd8dbd6, 'enamel', 0.03);
  d.box(a + 0.62, y + 0.95, z + k * 0.866, 0.18, 0.06, 0.03, 0x3a3f44, 'metal');
  d.box(a - 0.75, y + 1.95, z + k * 0.858, 0.34, 0.26, 0.012, 0x0e2a1c, 'glass');
  d.box(a, y + 0.05, z, 2.3, 0.1, 1.8, 0x7b8487, 'metal');
}

// Deck floodlight: a black LED housing on a short bracket, tipped toward
// what it lights, with a 4000 K lens. `aim` is the direction it faces.
function shipFlood(d, x, y, z, aim) {
  const dir = V(...aim).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir);
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(x, y, z);
  d.add(new THREE.BoxGeometry(0.34, 0.26, 0.12).applyMatrix4(m), 0x23272a, 'powder');
  for (let f = -2; f <= 2; f++) d.add(new THREE.BoxGeometry(0.01, 0.22, 0.05).translate(f * 0.06, 0, -0.08).applyMatrix4(m), 0x1a1d1f, 'metal');
  d.add(new THREE.PlaneGeometry(0.28, 0.2).translate(0, 0, 0.061).applyMatrix4(m), glow(0xfff0e0, 9), 'light');
  d.add(new THREE.BoxGeometry(0.04, 0.04, 0.22).translate(0, -0.15, -0.1).applyMatrix4(m), 0x2a2e30, 'metal');
}
// The ship's deck floods: fitting, facing and where its pool falls.
const SHIP_FLOODS = [
  // High on deck 8's side, one over each boat on the boat deck below.
  ...[-20.2, -11.6, -3.0, 4.6].map(a => [[a, DECK.d8 - 0.35, ZC + 4.92], [0, -0.75, 0.66], [a, DECK.casing + 1.9, ZC + 7.2], 5]),
  [[13, DECK.d8 - 0.35, ZC + 6.32], [0, -0.8, 0.6], [13, DECK.d7 + 1.2, ZC + 7.4], 5],
  // The open deck aft of deck 7, the stern mooring deck and the forecastle.
  [[-28.3, DECK.d7 - 0.5, ZC + 5.2], [-0.6, -0.8, 0.1], [-30.6, DECK.casing + 1.1, ZC + 5.2], 5],
  [[-32.1, DECK.casing - 0.6, ZC + 5.6], [-0.6, -0.8, 0.1], [-34.6, 5.9, ZC + 4.6], 6],
  [[20.8, DECK.casing + 1.2, ZC + 3.6], [0.6, -0.8, 0.1], [27.0, 9.6, ZC + 3.2], 6],
  [[20.9, DECK.d7 - 0.45, ZC + 2.2], [0.6, -0.8, 0.1], [22.8, DECK.casing + 1.0, ZC + 2.4], 4],
  // Under the starboard bridge wing.
  [[15.2, DECK.d8 - 0.05, ZC + 6.9], [0, -1, 0.2], [15.2, DECK.d8 - 1.4, ZC + 7.6], 4],
];
// The funnel's floodlights on deck 8, aimed up its side.
const FUNNEL = { x: -18.2, y: DECK.d8 };
const funnelNavy = 0x263c5c;
const FUNNEL_BANDS = [[0, 2.95, funnelNavy], [2.95, 3.12, coral], [3.12, 4.58, 0xeef0ea], [4.58, 4.72, 0x3ec9c1], [4.72, 5.6, funnelNavy], [5.6, 6.3, 0x121314]];

function funnel(d) {
  const y0 = FUNNEL.y, ac = y => FUNNEL.x - 0.19 * (y - y0), n = 2.6;
  const at = (theta, y, grow = 0) => {
    const c = Math.cos(theta), s = Math.sin(theta), taper = 1 - 0.07 * (y - y0) / 6.3;
    return [ac(y) + (3.3 * taper + grow) * Math.sign(c) * Math.abs(c) ** (2 / n), y, ZC + (1.65 * taper + grow) * Math.sign(s) * Math.abs(s) ** (2 / n)];
  };
  // The company's colours, as on the hull: a navy funnel with a broad white
  // band edged in coral below and mint above, the house mark on the band,
  // and a black top.
  for (const [h0, h1, color] of FUNNEL_BANDS) {
    d.add(sheet(40, 2, (u, v, out) => out.splice(0, 3, ...at(-u * tau, y0 + lerp(h0, h1, v)))), color, 'enamel');
  }
  // Rolled rim and the top plate with uptakes and their rain caps.
  const yt = y0 + 6.3;
  d.add(sheet(40, 1, (u, v, out) => out.splice(0, 3, ...at(-u * tau, yt + v * 0.02, 0.05 * Math.sin(v * Math.PI)))), 0x121314, 'enamel');
  const top = new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: 40 }, (_, k) => {
    const [x, , z] = at(k / 40 * tau, yt - 0.1);
    return new THREE.Vector2(x, -(z - ZC));
  })));
  top.rotateX(-halfPi).translate(0, yt - 0.1, ZC);
  d.add(top, 0x0e0f10, 'metal');
  for (const [u, r, h] of [[-1.1, 0.42, 1.0], [0.4, 0.36, 0.8], [1.5, 0.26, 0.6]]) {
    lathe(d, ac(yt) + u, yt - 0.15, ZC + 0.2, [[r, 0], [r, h], [r + 0.06, h], [r + 0.06, h + 0.08], [r - 0.03, h + 0.08], [r - 0.03, h - 0.1]], 0x2a2a2a, 'metal', 14);
  }
  // Louvred intake on the funnel casing.
  for (let k = 0; k < 7; k++) {
    const y = y0 + 0.7 + k * 0.17, [x, , z] = at(halfPi, y);
    d.box(x + 0.3, y, z + 0.03, 1.9, 0.05, 0.1, 0x27313d, 'enamel', 0, 0, 0.5);
  }
  // House mark on the white band: a navy roundel ringed in mint with a
  // white T, lit with the band by the floods below.
  const ym = y0 + 3.85, [, , zf] = at(halfPi, ym), xm = ac(ym) + 0.4;
  d.add(new THREE.CircleGeometry(0.62, 28).translate(xm, ym, zf + 0.03), glow(0x3ec9c1, 0.42), 'light');
  d.add(new THREE.CircleGeometry(0.53, 28).translate(xm, ym, zf + 0.034), glow(0x1d2a3c, 0.5), 'light');
  letters(d, 'T', 0.6, 0.15, glow(0xf2f6f2, 0.5), (u, v) => [xm + u, ym - 0.3 + v, zf + 0.038], 'light');
  // Access ladder up the aft edge.
  const back = at(Math.PI, y0 + 0.3)[0] - 0.12;
  for (const k of [-0.22, 0.22]) d.rod([back + 0.04, y0 + 0.05, ZC + k], [back - 1.12, yt - 0.05, ZC + k], 0.022, 0x9aa3a6, 'metal', 5);
  for (let i = 0; i < 18; i++) {
    const y = y0 + 0.3 + i * 0.33;
    d.rod([back - 0.19 * (y - y0), y, ZC - 0.22], [back - 0.19 * (y - y0), y, ZC + 0.22], 0.012, 0x9aa3a6, 'metal', 4);
  }
  // Two floods at its foot light the berth side. The lamp bake stops below
  // the funnel, so the wash is drawn as a pre-lit skin a centimetre out:
  // the paint's colour times the floods' narrow beams, which fade with
  // height and round the curve.
  const floods = [-1.6, 1.6].map(u => V(ac(y0) + u, y0 + 0.25, ZC + 2.55));
  for (const u of [-1.6, 1.6]) shipFlood(d, ac(y0) + u, y0 + 0.25, ZC + 2.55, [0, 1, -0.35]);
  // The wash is held to about half the paint's own colour at its brightest,
  // so the white band reads lit and the navy body stays dark; at full
  // strength the old coral glowed as if it were neon.
  const aim = V(0, 1, -0.35).normalize(), L = V(0, 0, 0), nf = V(0, 0, 0), warm = linear(0xfff0e0);
  for (const [h0, h1, color] of FUNNEL_BANDS) {
    const base = linear(color).multiply(warm);
    d.add(sheet(24, 6, (u, v, out) => out.splice(0, 3, ...at(-lerp(0.53, 0.97, u) * tau, y0 + lerp(h0, h1, v), 0.012)), (p, c) => {
      nf.set(p[0] - ac(p[1]), 0, (p[2] - ZC) * 4).normalize();
      let e = 0.07;
      for (const f of floods) {
        L.set(p[0] - f.x, p[1] - f.y, p[2] - f.z);
        const d2 = L.lengthSq() + 0.6;
        L.normalize();
        e += 4 * Math.max(L.dot(aim), 0) ** 5 * Math.max(-L.dot(nf), 0) / d2;
      }
      c.copy(base).multiplyScalar(0.55 * Math.min(e, 1) ** 0.8);
    }), glow(0xffffff, 1), 'light');
  }
}

// Made fast to the quay with the passenger gangway in place. The
// navigation lenses catch light from the berth, with their bulbs off.
function lantern(d, x, y, z, color, r = 0.12, h = 0.3) {
  d.add(new THREE.CylinderGeometry(r * 1.15, r * 1.25, 0.06, 12).translate(x, y + 0.03, z), 0x2a2c2e, 'metal');
  const lens = new THREE.CylinderGeometry(r, r, h, 16, 3, true);
  lens.deleteAttribute('uv');
  d.add(lens.translate(x, y + 0.06 + h / 2, z), color, 'glass');
  for (const f of [0.3, 0.7]) d.add(new THREE.TorusGeometry(r * 1.02, 0.008, 3, 16).rotateX(halfPi).translate(x, y + 0.06 + h * f, z), 0x1e2022, 'metal');
  d.add(new THREE.CylinderGeometry(r * 0.6, r * 1.15, 0.08, 12).translate(x, y + 0.1 + h, z), 0x1e2022, 'metal');
}

// Main mast on the bridge top, kept short and stout as on the Irish Sea
// ro-paxes, so that from the forecourts it stands clear of the bridge
// front: a tapered pole on a tripod, two radar platforms with their
// slotted-array scanners, the yard with the halyards, and the (after)
// masthead light in its lantern on top.
const MAST = { x: 12.6, y: DECK.d9, top: 3.35 };
const FOREMAST_TOP = 13.4;
function mast(d) {
  const { x, y: yb, top } = MAST, zc = ZC;
  d.rod([x, yb, zc], [x, yb + top, zc], 0.19, shipWhite, 'enamel', 12, 0.1);
  for (const k of sides) bar(d, [x - 1.5, yb + 0.02, zc + k * 1.0], [x, yb + 2.2, zc], 0.1, 0.1, shipWhite, 'enamel');
  // Radar platforms with slotted-array scanners and their turning units.
  for (const [y, len, yaw, u] of [[yb + 1.05, 4.2, 0.55, 0.55], [yb + 2.15, 2.8, -0.4, -0.45]]) {
    d.box(x + u, y, zc, 1.7, 0.08, 1.6, shipWhite, 'enamel');
    lathe(d, x + u, y + 0.04, zc, [[0.3, 0], [0.3, 0.32], [0.2, 0.4], [0, 0.42]], 0x2c3134, 'enamel', 12);
    d.box(x + u, y + 0.52, zc, len, 0.28, 0.12, 0xdfe2de, 'enamel', 0.04, yaw);
    railing(d, [[x + u - 0.8, y + 0.04, zc - 0.78], [x + u - 0.8, y + 0.04, zc + 0.78], [x + u + 0.8, y + 0.04, zc + 0.78]], 0.9, shipWhite, 0.8);
  }
  // Yard with signal halyards and a deck flood under each arm; the
  // masthead light on its platform on top.
  d.rod([x, yb + 2.85, zc - 2.0], [x, yb + 2.85, zc + 2.0], 0.06, shipWhite, 'enamel', 6);
  for (const k of [-1.8, 1.8]) rope(d, [x, yb + 2.85, zc + k], [x - 3.6, yb + 0.05, zc + k * 1.3], 0.12, 0.006, 0x8e8f86, 'wire', 3, 8);
  for (const k of sides) shipFlood(d, x + 0.2, yb + 2.65, zc + k * 1.4, [0.6, -0.8, k * 0.25]);
  d.box(x, yb + top + 0.02, zc, 0.55, 0.05, 0.55, shipWhite, 'enamel');
  lantern(d, x, yb + top + 0.05, zc, 0x818788, 0.14, 0.34);
  // Whip aerials and a satellite dome on the bridge top.
  for (const [u, w] of [[9.6, -3.6], [15.6, 3.2], [9.4, 2.6]]) d.rod([u, yb, zc + w], [u, yb + 4.2, zc + w], 0.03, 0xd9dcd7, 'enamel', 5, 0.012);
  lathe(d, 10.4, yb, zc - 2.6, [[0.5, 0], [0.42, 0.35], [0.62, 0.42], [0.62, 0.5], [0, 0.52]], shipWhite, 'enamel', 14);
  d.add(new THREE.SphereGeometry(0.66, 16, 10, 0, tau, 0, Math.PI * 0.6).translate(10.4, yb + 0.45, zc - 2.6), 0xf1f2ef, 'enamel');
  // A second radome to starboard, over the bridge wing.
  lathe(d, 11.2, yb, zc + 3.4, [[0.36, 0], [0.3, 0.28], [0.45, 0.34], [0.45, 0.4], [0, 0.42]], shipWhite, 'enamel', 12);
  d.add(new THREE.SphereGeometry(0.48, 14, 8, 0, tau, 0, Math.PI * 0.6).translate(11.2, yb + 0.36, zc + 3.4), 0xf1f2ef, 'enamel');
}

// Signal mast abaft the funnel: a pole on a stayed base with a yard and
// halyards, whip aerials, a small radar, and two floods on the yard that
// light the decks aft. It stands against the sky glow from the forecourt.
function aftMast(d) {
  const x = -22.9, yb = DECK.d8, top = 5.6, zc = ZC;
  d.box(x, yb + 0.3, zc, 0.6, 0.6, 0.6, shipWhite, 'enamel', 0.04);
  d.rod([x, yb + 0.6, zc], [x, yb + top, zc], 0.15, shipWhite, 'enamel', 10, 0.07);
  for (const k of sides) bar(d, [x + 1.3, yb + 0.02, zc + k * 0.9], [x, yb + 2.6, zc], 0.08, 0.08, shipWhite, 'enamel');
  const yy = yb + top - 0.9;
  d.rod([x, yy, zc - 1.7], [x, yy, zc + 1.7], 0.05, shipWhite, 'enamel', 6);
  for (const k of [-1.5, 1.5]) rope(d, [x, yy, zc + k], [x - 0.9, yb + 0.05, zc + k * 2.6], 0.1, 0.006, 0x8e8f86, 'wire', 3, 8);
  for (const k of sides) shipFlood(d, x - 0.15, yy - 0.2, zc + k * 1.2, [-0.5, -0.8, k * 0.3]);
  d.box(x + 0.45, yb + 2.75, zc, 1.2, 0.07, 1.2, shipWhite, 'enamel');
  lathe(d, x + 0.45, yb + 2.79, zc, [[0.22, 0], [0.22, 0.26], [0.15, 0.32], [0, 0.34]], 0x2c3134, 'enamel', 10);
  d.box(x + 0.45, yb + 3.2, zc, 2.4, 0.22, 0.1, 0xdfe2de, 'enamel', 0.03, 0.3);
  for (const k of sides) d.rod([x, yy, zc + k * 1.6], [x, yy + 2.4, zc + k * 1.6], 0.025, 0xd9dcd7, 'enamel', 5, 0.01);
  d.add(new THREE.CylinderGeometry(0.09, 0.12, 0.25, 10).translate(x, yb + top + 0.12, zc), 0x2a2c2e, 'metal');
}

// Totally enclosed lifeboat, 7.0 x 2.5 m, after the boats on the Irish Sea
// and Northern Isles ro-pax davits: an orange GRP hull with a white
// rubbing strake, a domed canopy with a row of side windows, hatches and
// reflective tape on top, the coxswain's raised conning position aft, and
// the boat's number on the bow. `a` along the ship, keel at `y0`, centre
// line `b` out from the ship's. Returns the two lifting points.
const BOAT = { L: 7.0, B: 2.5, D: 1.1 };
function lifeboat(d, a, y0, b, num) {
  const { L, B, D } = BOAT, yg = y0 + D, cz = ZC + b;
  const hb = u => B / 2 * Math.max(0, 1 - Math.abs(2 * u - 1) ** 2.6) ** 0.5;
  const depth = u => D * (0.25 + 0.75 * Math.max(0, 1 - Math.abs(2 * u - 1) ** 3) ** 0.4);
  const top = u => 1.2 * Math.max(0, 1 - Math.abs(2 * u - 1) ** 2.2) ** 0.45;
  const orange = linear(0xf0631a), grime = linear(0x9a4216);
  const cols = 30, hullRows = 12, canopyRows = 10;
  const hull = sheet(cols, hullRows, (u, v, out) => {
    const phi = (v - 0.5) * Math.PI, c = Math.max(0, Math.cos(phi));
    out[0] = a + (u - 0.5) * L; out[1] = yg - depth(u) * c ** 0.5; out[2] = cz + hb(u) * Math.sin(phi);
  }, ([, y], c) => c.copy(orange).lerp(grime, 0.45 * smooth(yg - 0.5, y0, y)));
  d.add(hull, 0xffffff, 'enamel');
  const canopy = sheet(cols, canopyRows, (u, v, out) => {
    const psi = v * Math.PI, s = Math.max(0, Math.sin(psi));
    out[0] = a + (u - 0.5) * L * 0.985; out[1] = yg + top(u) * s ** 0.55; out[2] = cz + hb(u) * 0.97 * Math.cos(psi);
  });
  d.add(canopy, 0xf47a2a, 'enamel');
  // Sample the actual folded sheet triangles. A flat label at a fixed z
  // slices into the bow on one side and floats clear of it on the other.
  const onSkin = (g, rows, u, v) => {
    const x = u * cols, y = v * rows;
    const i = Math.min(cols - 1, Math.floor(x)), j = Math.min(rows - 1, Math.floor(y));
    const s = x - i, t = y - j, k = j * (cols + 1) + i;
    const point = p => V().fromBufferAttribute(g.attributes.position, p);
    if (s + t <= 1) return point(k).multiplyScalar(1 - s - t)
      .addScaledVector(point(k + 1), s).addScaledVector(point(k + cols + 1), t);
    return point(k + cols + 2).multiplyScalar(s + t - 1)
      .addScaledVector(point(k + 1), 1 - t).addScaledVector(point(k + cols + 1), 1 - s);
  };
  // Rubbing strake round the gunwale.
  const strake = [];
  for (let k = 0; k <= 40; k++) {
    const t = k / 40, u = t < 0.5 ? 2 * t : 2 - 2 * t, s = t < 0.5 ? 1 : -1;
    strake.push([a + (u - 0.5) * L, yg + 0.02, cz + s * (hb(u) + 0.03)]);
  }
  d.pipe(strake, 0.045, 0xe8e8e2, 'enamel', 5, 80);
  // A loose grab line between successive eyes on the outboard strake.
  const eye = u => [a + (u - 0.5) * L, yg + 0.006, cz + hb(u) + 0.056];
  for (let i = 0; i < 7; i++) rope(d, eye(0.15 + i * 0.067), eye(0.15 + (i + 1) * 0.067), 0.28, 0.012, 0x504634, 'laminate', 4, 6);
  // Glazing follows the canopy radius. The tape and raised hatch covers
  // sit directly on the crown on either side of the conning dome.
  const patch = (u, v, w, h, lift) => sheet(4, 2, (s, t, out) => {
    const p = onSkin(canopy, canopyRows, u + (s - 0.5) * w / (L * 0.985), v + (t - 0.5) * h);
    p.y += lift * Math.sin(v * Math.PI);
    p.z += lift * Math.cos(v * Math.PI);
    p.toArray(out);
  });
  for (let k = 0; k < 5; k++) {
    const u = 0.27 + k * 0.115;
    d.add(patch(u, 0.15, 0.45, 0.08, 0.006), 0x323434, 'rubber');
    d.add(patch(u, 0.15, 0.4, 0.065, 0.01), 0x16212a, 'glass');
  }
  for (const u of [0.33, 0.6]) d.box(a + (u - 0.5) * L, yg + top(u) - 0.02, cz, 0.7, 0.08, 0.8, 0xe66420, 'enamel', 0.03);
  for (const u of [0.2, 0.45, 0.72]) d.add(patch(u, 0.35, 0.3, 0.025, 0.004), 0xf4f4ee, 'enamel');
  const cu = 0.22, cx = a + (cu - 0.5) * L, cy = yg + top(cu);
  d.box(cx, cy + 0.12, cz, 0.7, 0.36, 0.7, 0xf47a2a, 'enamel', 0.12);
  d.box(cx, cy + 0.18, cz, 0.72, 0.12, 0.72, 0x16212a, 'glass', 0.04);
  // The number and vessel name follow the first strake below the rub rail.
  const stencil = (centre, drop) => (x, y) => {
    const u = centre + x / L, band = depth(u) * Math.sqrt(Math.sin(Math.PI / hullRows));
    const p = onSkin(hull, hullRows, u, 1 - (drop - y) / (band * hullRows));
    return [p.x, p.y, p.z + 0.006];
  };
  letters(d, String(num), 0.29, 0.05, 0x18191a, stencil(0.83, 0.45));
  letters(d, vesselName.toUpperCase(), 0.092, 0.016, 0x18191a, stencil(0.71, 0.28));
  return [0.15, 0.85].map(u => V(a + (u - 0.5) * L, yg + top(u), cz));
}

// Gravity davit for one end of a boat: a white box-section arm rising from
// a cradle on the boat deck to a head over the boat, with its strut, the
// sheave block and the falls down to the boat's hook.
function davit(d, a, hook, foot = 5.2) {
  const y = DECK.casing, knee = V(a, y + 3.35, ZC + foot + 0.45), head = V(a, y + 4.05, ZC + hook.z - ZC + 0.2);
  d.box(a, y + 0.12, ZC + foot + 0.55, 0.36, 0.24, 1.5, 0xd9dcd6, 'enamel', 0.02);
  bar(d, [a, y + 0.2, ZC + foot], knee, 0.24, 0.3, shipWhite, 'enamel');
  bar(d, knee, head, 0.2, 0.26, shipWhite, 'enamel');
  bar(d, [a, y + 0.2, ZC + foot + 1.15], knee.clone().lerp(head, 0.35), 0.12, 0.14, shipWhite, 'enamel');
  d.add(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 12).rotateZ(halfPi).translate(head.x, head.y - 0.1, head.z + 0.05), 0x3a3e41, 'metal');
  d.rod(head.clone().setY(head.y - 0.2), hook, 0.012, 0x8e8f88, 'wire', 4);
  d.rod(head.clone().setY(head.y - 0.2).setX(a + Math.sign(hook.x - a) * 0.12), hook.clone().setX(hook.x + Math.sign(hook.x - a) * 0.1), 0.012, 0x8e8f88, 'wire', 4);
  d.box(hook.x, hook.y + 0.06, hook.z, 0.12, 0.16, 0.08, 0x2a2c2e, 'metal');
}

// Fast rescue boat in its cradle on the boat deck: a grey hull with an
// orange collar tube, a console amidships, the outboard on its transom,
// and a single-arm slewing davit beside it.
function rescueBoat(d, a, y0, b) {
  const L = 5.6, B = 2.2, cz = ZC + b, a0 = a - L / 2;
  const hb = u => B / 2 * Math.max(0, 1 - u ** 2.4) ** 0.55 * (0.88 + 0.12 * Math.min(1, u * 6));
  d.add(sheet(20, 8, (u, v, out) => {
    const phi = (v - 0.5) * Math.PI, c = Math.max(0, Math.cos(phi));
    out[0] = a0 + u * L; out[1] = y0 + 0.62 - (0.5 + 0.12 * (1 - u)) * c ** 0.8 * (1 - 0.6 * u ** 3); out[2] = cz + hb(u) * 0.85 * Math.sin(phi);
  }), 0x5b6266, 'enamel');
  const collar = [];
  for (let k = 0; k <= 36; k++) {
    const t = k / 36, u = t < 0.5 ? 2 * t : 2 - 2 * t, s = t < 0.5 ? 1 : -1;
    collar.push([a0 + 0.1 + u * (L - 0.15), y0 + 0.72, cz + s * Math.max(0.02, hb(u) - 0.24)]);
  }
  d.pipe(collar, 0.24, 0xe25a1c, 'rubber', 8, 72);
  d.box(a + 0.2, y0 + 0.95, cz, 0.6, 0.6, 0.5, 0x2c3134, 'enamel', 0.04);
  d.box(a + 0.42, y0 + 1.35, cz, 0.04, 0.3, 0.55, 0x1a2630, 'glass', 0, 0, 0, -0.3);
  d.box(a0 - 0.15, y0 + 0.95, cz, 0.36, 0.8, 0.42, 0x1b1c1d, 'enamel', 0.06);
  // Cradle chocks on the deck.
  for (const u of [0.25, 0.7]) d.box(a0 + u * L, DECK.casing + 0.18, cz, 0.24, 0.36, 1.5, 0x5a6266, 'metal');
  // Slewing davit aft of it: pedestal, column and jib, the fall to the hook.
  const px = a0 - 0.6, pz = ZC + b - 0.8;
  d.box(px, DECK.casing + 0.25, pz, 0.8, 0.5, 0.8, 0xd9dcd6, 'enamel', 0.04);
  d.rod([px, DECK.casing + 0.5, pz], [px, DECK.casing + 3.7, pz], 0.16, shipWhite, 'enamel', 12, 0.13);
  bar(d, [px, DECK.casing + 3.6, pz], [a + 0.2, DECK.casing + 3.9, cz], 0.18, 0.24, shipWhite, 'enamel');
  d.rod([a + 0.2, DECK.casing + 3.75, cz], [a + 0.2, y0 + 1.25, cz], 0.012, 0x8e8f88, 'wire', 4);
}

function superstructure(d, put) {
  for (const [a0, a1, w, y0, y1, front] of HOUSES) {
    house(d, a0, a1, w, y0, y1, front);
    deckEdge(d, a0, a1, w, y1, front);
  }
  // A dark bulkhead line where each deck house meets the deck below.
  for (const [a0, a1, w, y0, , front] of HOUSES.slice(1)) {
    const g = new THREE.ExtrudeGeometry(plan(a0 - 0.01, a1 + 0.01, w + 0.05, front > 0 ? front + 0.05 : 0, 0.62, 64), { depth: 0.05, bevelEnabled: false, curveSegments: front > 0 ? 6 : 3 });
    g.deleteAttribute('uv');
    d.add(g.rotateX(halfPi).translate(0, y0 + 0.08, ZC), 0x8d948f, 'enamel');
  }
  // The casing's side over the vehicle deck: dished plates on frames,
  // seams every 2.5 m up and butts every 7.2 m along. The shell plating
  // covers it forward, where the sheer sweeps up.
  const side = ZC + HOUSES[0][2] + BEVEL;
  plating(d, -31.4, 21.4, 3.62, 9.12, side);
  for (const y of [6.1, 8.6]) d.rod([-31.4, y, side + 0.007], [21.4, y, side + 0.007], 0.004, seam, 'wire', 4);
  for (let a = -28.8; a < 21.4; a += 7.2) d.rod([a, 3.7, side + 0.007], [a, 9.08, side + 0.007], 0.004, seam, 'wire', 4);
  // Vehicle deck vents: louvred openings along the casing, each with the
  // grime that weeps from its sill.
  for (const a of [-25.5, -21.8, -7.4, -3.7, 6.2, 9.9]) {
    d.box(a, 5.3, side + 0.004, 2.6, 0.9, 0.012, 0x24292c, 'metal');
    for (let k = 0; k < 7; k++) d.box(a, 4.93 + k * 0.122, side + 0.03, 2.5, 0.03, 0.05, 0xd5d8d3, 'powder', 0, 0, -0.6);
    for (const u of [-0.9, 0.2, 1.0]) stain(d, a + u, 4.84, side + 0.016, 0.03, 0.4 + 0.7 * hash(Math.round(a * 10 + u * 10), 9));
  }
  // Grey weeps down the casing from the scuppers along its deck edge,
  // between the cabin windows.
  for (let k = 0; k < 20; k++) {
    const a = k < 3 ? -31 + k * 2.1 : -22.2 + (k - 3) * 2.4 + 0.6 * (hash(k, 41) - 0.5);
    if (a > -28.2 && a < -26.2) continue;
    stain(d, a, 9.1, side + 0.017, 0.035 + 0.04 * hash(k, 42), 0.7 + 2.6 * hash(k, 43) ** 1.5);
  }
  // The passenger door the gangway docks to.
  const { x, y } = shipThreshold;
  d.box(x, y + 1.15, side + 0.006, 1.5, 2.45, 0.012, 0x1b1e20, 'metal');
  d.box(x, y + 1.15, side + 0.01, 1.3, 2.3, 0.012, 0xcfd2cc, 'enamel', 0.04);

  // Glazing bands with their head and sill rails; the casing's cabin
  // windows each in a radiused frame under a rain lip, rust tears from the
  // odd corner.
  const ring = new THREE.Shape();
  roundRect(1.14, 0.86, 0.16, ring);
  ring.holes.push(roundRect(1.0, 0.72, 0.11, new THREE.Path()));
  for (const band of BANDS) {
    for (const p of bandPanes(band)) {
      paneGeometry(p);
      if (band.round) {
        const g = new THREE.ExtrudeGeometry(ring, { depth: 0.03, bevelEnabled: false, curveSegments: 3 });
        g.deleteAttribute('uv');
        d.add(g.translate(p.x, p.y, p.z - 0.02), 0x2a2e31, 'enamel');
        d.box(p.x, p.y + 0.5, p.z + 0.01, 1.24, 0.035, 0.07, 0xd9dcd6, 'enamel');
        if (hash(p.j, 603) > 0.6) stain(d, p.x + (hash(p.j, 604) > 0.5 ? 0.45 : -0.45), p.y - 0.42, p.z - 0.003, 0.025, 0.5 + 0.9 * hash(p.j, 605));
        continue;
      }
      for (const k of sides) {
        // The head rail of a raked pane spans out from the wall to its head.
        const o = k > 0 ? Math.sin(p.tilt) * p.h : 0;
        d.box(p.x + o / 2 * Math.sin(p.yaw), band.y + k * (p.h / 2 + 0.045), p.z + o / 2 * Math.cos(p.yaw), p.side ? p.w : p.w + 0.01, 0.09, 0.06 + o, 0x2a2e31, 'metal', 0, p.yaw);
      }
    }
  }
  // The white sides weather like any ship's: a shadow band and rain weeps
  // under each deck edge down to the window heads, and longer weeps from
  // the sills down to the deck. Berth side only.
  for (const [n, band] of BANDS.entries()) {
    if (band.round) continue;
    const [h0, h1, w, y0, y1, front] = HOUSES[band.house], z = ZC + w + BEVEL + 0.006, hh = (band.h ?? PANE_H) / 2 + 0.09;
    const a0 = Math.max(h0 + 0.7, band.a0 - 0.6), a1 = Math.min(band.a1 ?? Infinity, h1 - front - 0.2);
    grimeBand(d, a0, a1, z, y1 - 0.19, y1 - 0.2 - band.y - hh, 431 + n);
    grimeBand(d, a0, a1, z, band.y - hh - 0.005, band.y - hh - 0.01 - y0, 451 + n);
  }
  grimeBand(d, -27.6, -24.4, ZC + HOUSES[2][2] + BEVEL + 0.006, DECK.d7 - 0.19, DECK.d7 - 0.2 - DECK.casing, 471);
  // The boat deck: three lifeboats and the rescue boat at the deck edge,
  // the rail broken at each, warm bulkhead lamps on the house behind.
  // Odd numbers on the starboard bank, starting at the bow.
  for (const [a, num] of [[-20.2, 5], [-11.6, 3], [-3.0, 1]]) {
    const hooks = lifeboat(d, a, DECK.casing + 0.35, 6.4, num);
    davit(d, a - 3.2, hooks[0]);
    davit(d, a + 3.2, hooks[1]);
  }
  rescueBoat(d, 4.6, DECK.casing + 0.38, 6.1);
  for (const [a0, a1] of [[-16.6, -15.2], [-8.0, -6.6], [0.75, 1.75], [7.5, 8.35]]) {
    railing(d, [[a0, DECK.casing, ZC + 6.95], [a1, DECK.casing, ZC + 6.95]], 1.05, shipWhite, 0.7);
  }
  for (let a = -22.4; a < 8; a += 4.3) {
    d.box(a, DECK.d7 - 0.45, ZC + HOUSES[1][2] + BEVEL + 0.05, 0.2, 0.12, 0.1, 0x2a2e31, 'metal', 0.02);
    d.box(a, DECK.d7 - 0.47, ZC + HOUSES[1][2] + BEVEL + 0.108, 0.16, 0.08, 0.004, glow(warmLamp, 1.3), 'light');
  }
  // Enclosed bridge wings over the side on knees, with their windows, and
  // the sidelights in screened boxes: green to starboard (the berth side),
  // red to port.
  for (const k of sides) {
    house(d, 13.6, 16.8, 1.2, DECK.d8 + 0.05, DECK.d9 - 0.05, 0, shipWhite, 0.25).translate(0, 0, k * 6.15);
    for (const a of [14.1, 16.3]) bar(d, [a, DECK.d8, ZC + k * 6.0], [a, DECK.d8 - 1.2, ZC + k * 6.25], 0.12, 0.3, shipWhite, 'enamel');
    // The wing's sun visor over its windows, and the sidelight in a black
    // screened box at its forward outboard corner: a lantern 0.3 m high,
    // screened inboard so it shows only from ahead and abeam.
    d.box(15.25, DECK.d9 - 0.02, ZC + k * 6.25, 3.55, 0.06, 2.55, shipWhite, 'enamel', 0.02);
    d.box(16.15, DECK.d9 + 0.3, ZC + k * 7.02, 1.0, 0.56, 0.06, 0x141618, 'metal', 0.01);
    d.box(16.15, DECK.d9 + 0.03, ZC + k * 7.18, 1.0, 0.04, 0.38, 0x141618, 'metal');
    lantern(d, 16.42, DECK.d9 + 0.05, ZC + k * 7.2, k > 0 ? 0x196742 : 0x7c2923, 0.12, 0.3);
  }
  for (const [x, z, yaw] of [[14.6, ZC + 7.4 + 0.012, 0], [15.85, ZC + 7.4 + 0.012, 0], [16.85, ZC + 5.55, halfPi], [16.85, ZC + 6.75, halfPi]]) {
    paneGeometry({ x, y: 16.25, z, yaw, kind: 3, seed: hash(Math.round(x * 10 + z), 905), lamp: paneLamp(null, Math.round(x * 7 + z), 3), tilt: 0.21 });
  }
  // Sun visor over the bridge front and sides, standing 0.45 m out over
  // the raked windows.
  {
    const [a0, a1, w, , y1, front] = HOUSES[6];
    const g = new THREE.ExtrudeGeometry(plan(a0 + 2.6, a1 + 0.45, w + 0.45, front + 0.45, 0.4, 64), { depth: 0.07, bevelEnabled: false, curveSegments: 6 });
    g.deleteAttribute('uv');
    d.add(g.rotateX(halfPi).translate(0, y1 - 0.2, ZC), shipWhite, 'powder');
  }
  // Rails round the open decks.
  railing(d, [[-31.9, DECK.casing, ZC - 6.95], [-31.9, DECK.casing, ZC + 6.95], [-28.3, DECK.casing, ZC + 6.95]]);
  railing(d, [[-28.0, DECK.d7, ZC - 6.85], [-28.0, DECK.d7, ZC + 6.88], [-24.3, DECK.d7, ZC + 6.88]]);
  railing(d, [[8.6, DECK.d7, ZC + 6.88], [17, DECK.d7, ZC + 6.88]]);
  railing(d, [[-23.9, DECK.d8, ZC - 4.72], [-23.9, DECK.d8, ZC + 4.72], [8.4, DECK.d8, ZC + 4.72]]);
  railing(d, [[8.6, DECK.d8, ZC + 6.12], [13.4, DECK.d8, ZC + 6.12]]);
  railing(d, [[-36.4, sheer(-36.4), ZC + 6.2], [-32.2, sheer(-32.2), ZC + 6.95]], 1.0);
  // Liferaft racks on the deck 8 roof and the evacuation chutes aft of it.
  for (const a0 of [-13.2, -5.4]) canisterRack(d, a0, 6, DECK.d8, 3.85);
  for (const k of sides) mesBox(d, -26.1, DECK.d7, ZC + k * 5.4, k);
  // Deck floods.
  for (const [p, aim] of SHIP_FLOODS) shipFlood(d, ...p, aim);
  funnel(d);
  mast(d);
  aftMast(d);
  // Foremast on the forecastle: a tapered pole on a stayed tabernacle, a
  // ladder up its after side, a crosstree with the forward deck flood, and
  // the forward masthead light on its platform. Then the white stern light
  // on its post at the taffrail.
  {
    const x = 34.2, y0 = sheer(34.2) - 1.0, top = FOREMAST_TOP;
    d.box(x, y0 + 0.4, ZC, 0.5, 0.8, 0.5, shipWhite, 'enamel', 0.04);
    d.rod([x, y0 + 0.8, ZC], [x, top, ZC], 0.13, shipWhite, 'enamel', 10, 0.07);
    for (let y = y0 + 1.1; y < top - 0.4; y += 0.32) d.rod([x - 0.16, y, ZC - 0.17], [x - 0.16, y, ZC + 0.17], 0.012, 0xc9ccc8, 'metal', 4);
    for (const k of sides) d.rod([x - 0.16, y0 + 1.0, ZC + k * 0.17], [x - 0.16, top - 0.4, ZC + k * 0.17], 0.016, 0xc9ccc8, 'metal', 4);
    for (const k of sides) rope(d, [x, top - 1.2, ZC], [x - 3.2, sheer(x - 3.2) + 0.05, ZC + k * 2.4], 0.05, 0.008, 0x8e8f86, 'wire', 3, 8);
    d.rod([x, top - 1.6, ZC - 0.9], [x, top - 1.6, ZC + 0.9], 0.04, shipWhite, 'enamel', 6);
    shipFlood(d, x + 0.25, top - 1.75, ZC, [0.5, -0.8, 0]);
    d.box(x, top + 0.02, ZC, 0.5, 0.04, 0.5, shipWhite, 'enamel');
    lantern(d, x, top + 0.04, ZC, 0x818788, 0.13, 0.32);
    const xs = -36.4, ys = sheer(xs) + 1.05;
    d.rod([xs, sheer(xs), ZC], [xs, ys, ZC], 0.05, shipWhite, 'enamel', 6);
    d.box(xs + 0.12, ys + 0.2, ZC, 0.04, 0.42, 0.34, 0x141618, 'metal');
    lantern(d, xs - 0.04, ys, ZC, 0x818788, 0.12, 0.3);
  }
  // Closed chocks, 0.40 x 0.25 m castings set into the bulwark, for the
  // head and stern lines; the dark opening runs through the plating.
  const chock = new THREE.Shape();
  roundRect(0.4, 0.25, 0.1, chock);
  chock.holes.push(new THREE.Path().absellipse(0, 0, 0.13, 0.065, 0, tau, false));
  for (const a of CHOCKS) {
    const y = chockY(a), b = halfBreadth(a, y);
    const g = new THREE.ExtrudeGeometry(chock, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 });
    g.deleteAttribute('uv');
    d.add(g.rotateY(hullYaw(a, y)).translate(a, y, ZC + b - 0.03), 0x2a2e31, 'metal');
    d.add(new THREE.CircleGeometry(0.13, 16).scale(1, 0.5, 1).rotateY(hullYaw(a, y)).translate(a, y, ZC + b - 0.025), 0x070809, 'metal');
  }
  void put;
}

// A thin grey run below a window or scupper, fading into the paint.
// A rust weep running down from a window corner or fitting.
function stain(d, x, y, z, w, len) {
  const g = new THREE.PlaneGeometry(w, len, 1, 3), top = linear(0x7a4a2e), foot = linear(shipWhite).multiplyScalar(0.9);
  const col = [];
  for (let j = 0; j <= 3; j++) for (let i = 0; i <= 1; i++) {
    const c = top.clone().lerp(foot, (j / 3) ** 0.7);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  d.add(g.translate(x, y - len / 2, z), 0xffffff, 'powder');
}

// Shell plating laid over a straight house side: plates dish 5 mm between
// frames at 0.7 m, and a grey grime band hangs under the deck edge above.
function plating(d, a0, a1, y0, y1, z) {
  const white = linear(shipWhite), grime = linear(0xb9bbb2);
  const cols = Math.ceil((a1 - a0) / 0.233), rows = Math.max(3, Math.ceil((y1 - y0) / 0.5));
  d.add(sheet(cols, rows, (u, v, out) => {
    const a = lerp(a0, a1, u), y = lerp(y0, y1, v), f = 0.5 + 0.5 * Math.cos(tau * (a - a0) / 0.7);
    out[0] = a; out[1] = y; out[2] = z + 0.006 - 0.004 * (1 - f) * Math.sin(Math.PI * v);
  }, ([a, y], c, i) => {
    c.copy(white).multiplyScalar(0.95 + 0.06 * hash(Math.floor((a - a0) / 2.4), 61));
    c.lerp(grime, 0.75 * smooth(y1 - 0.25, y1 - 0.02, y));
    c.lerp(grime, 0.35 * smooth(y0 + 0.2, y0, y));
    // Rain runs down from the deck edge in clusters of streaks of
    // different lengths, fading as they go.
    const k = Math.floor(i / 4), f = (i % 4) / 4, len = lerp(hash(k, 62), hash(k + 1, 62), f) ** 2 * (0.5 + 1.8 * hash(i, 63));
    c.lerp(grime, 0.4 * clamp01(1 - (y1 - y) / Math.max(0.1, len)) * (0.4 + 0.6 * hash(i, 64)));
  }), 0xffffff, 'powder');
}

// Grime under a deck edge on a white house side: a soft shadow band in the
// overhang, and weeps of uneven length running down from the drip edge and
// the window sills in clusters. A sheet of vertex colour 6 mm proud of the
// side, white at its foot so it blends into the paint.
function grimeBand(d, a0, a1, z, y1, drop, seed) {
  const cols = Math.max(2, Math.ceil((a1 - a0) / 0.12)), white = linear(shipWhite), grime = linear(0x9a9c94), dark = linear(0x6c6e68);
  const len = [];
  for (let i = 0; i <= cols; i++) {
    const k = Math.floor(i / 3), f = (i % 3) / 3;
    len.push(lerp(hash(k, seed), hash(k + 1, seed), f) ** 2 * (0.35 + 0.65 * hash(i, seed + 1)));
  }
  d.add(sheet(cols, 5, (u, v, out) => {
    out[0] = lerp(a0, a1, u); out[1] = y1 - drop * (1 - v); out[2] = z;
  }, ([, y], c, i) => {
    const t = (y1 - y) / drop, ao = Math.exp(-t * 6) * (1 - t);
    c.copy(white).lerp(grime, 0.55 * clamp01(1 - t / Math.max(0.05, len[i])) * (1 - t) + 0.25 * ao).lerp(dark, 0.3 * ao);
  }), 0xffffff, 'powder');
}

export function ferry(d, put) {
  hull(d);
  superstructure(d, put);
}

// ---------------------------------------------------------------- the berth

// Cast tee bollard after the Trelleborg pattern: bolted base plate, a
// filleted stem and a crowned two-horned head. Rust gathers under the
// horns and round the bolts. `yaw` turns the horns along the line pull.
// Cast tee bollard after the Trelleborg pattern. A teardrop base plate
// with grouted bolt pockets, a filleted stem, and a head whose plan is a
// round body with two horns (tips r 0.09 reaching 0.36): 35 degree
// undersides drooping under the horns, a 0.07 m vertical rim with 20 mm
// rounded edges and a flat crown. Yellow, or black with a band polished
// bright where the ropes run. Sizes are in units of `scale`.
const tan35 = Math.tan(35 * Math.PI / 180), tan15 = Math.tan(15 * Math.PI / 180);
// Plan radius of the tee head: the convex hull of a 0.17 body and two
// horn tips of radius 0.09 centred 0.27 out, joined by tangent flats.
function bollardPlan(theta) {
  const R = 0.17, c = 0.27, rl = 0.09, phi = Math.asin((R - rl) / c);
  const a = Math.abs(Math.atan2(Math.sin(theta), Math.abs(Math.cos(theta))));
  const tipEnd = Math.atan2(rl * Math.cos(phi), c + rl * Math.sin(phi));
  if (a >= halfPi - phi) return R;
  if (a > tipEnd) return R / Math.sin(a + phi);
  const sn = c * Math.sin(a);
  return c * Math.cos(a) + Math.sqrt(rl * rl - sn * sn);
}
// Smooth 3D value noise in [0, 1), for rust and wear laid over castings.
function vnoise(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi), w = smooth(0, 1, z - zi);
  const h = (i, j, k) => hash((xi + i) * 73856093 ^ (yi + j) * 19349663 ^ (zi + k) * 83492791, seed);
  return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
// Old cast iron as at Portree: black paint worn through to a brown, pitted
// rust over most of the casting, the paint holding on in islands, bright
// bare metal only where the ropes work. Takes a local point in metres.
const ironPaint = linear(0x1f2022), ironRust = linear(0x5a3020), ironDeep = linear(0x3a1e12), ironOrange = linear(0x7a4424);
function castIronColour(c, x, y, z, worn = 0) {
  const n = vnoise(x * 7, y * 7, z * 7, 41) * 0.6 + vnoise(x * 19, y * 19, z * 19, 42) * 0.4;
  const rust = smooth(0.46, 0.7, n + 0.2 * worn);
  c.copy(ironPaint).lerp(ironRust, rust).lerp(ironDeep, 0.5 * smooth(0.55, 0.85, vnoise(x * 31, y * 31, z * 31, 43)) * rust);
  return c.lerp(ironOrange, 0.35 * rust * smooth(0.6, 0.9, vnoise(x * 11 + 3, y * 11, z * 11, 44)));
}
function teeBollard(d, x, y, z, scale = 1, yaw = 0, finish = 'yellow', stem = 1, far = false) {
  const s = scale, lift = 0.3 * (stem - 1), yellow = finish === 'yellow';
  const paint = linear(yellow ? 0xe8c21a : castIron), rust = linear(0x6b3a1f), bare = linear(0x5d554c);
  const place = g => g.rotateY(-yaw).translate(x, y, z);
  // The black bollards are old castings, rusted and pitted (the paint
  // scan's grain); the yellow ones are kept painted.
  const kind = yellow ? 'powder' : 'paint';
  const old = (c, px, py, pz, worn = 0) => yellow ? c : castIronColour(c, px / s + x * 0.37, py / s, pz / s + z * 0.29, worn);
  // Base plate: a teardrop pointing along the pull, with six bolts sunk
  // in grouted pockets.
  const plate = new THREE.Shape();
  plate.absarc(0, 0, 0.3 * s, -0.75 * Math.PI, 0.75 * Math.PI, false);
  plate.lineTo(-0.48 * s, 0);
  plate.closePath();
  const base = new THREE.ExtrudeGeometry(plate, { depth: 0.045 * s, bevelEnabled: true, bevelThickness: 0.012 * s, bevelSize: 0.012 * s, bevelSegments: 1, curveSegments: far ? 5 : 8 });
  base.deleteAttribute('uv');
  base.rotateX(-halfPi).translate(0, 0.012 * s, 0);
  // Rust creeps in from the plate's edge and its bevel.
  {
    const bp = base.attributes.position, bc = [], plateCol = linear(yellow ? 0xc9a820 : castIron);
    for (let i = 0; i < bp.count; i++) {
      const rad = Math.hypot(bp.getX(i), bp.getZ(i)) / s;
      const c = old(plateCol.clone(), bp.getX(i), bp.getY(i), bp.getZ(i), 0.6).lerp(rust, 0.6 * smooth(0.24, 0.31, rad) * (0.6 + 0.4 * hash(i, 17)));
      bc.push(c.r, c.g, c.b);
    }
    base.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  }
  d.add(place(base), 0xffffff, kind);
  if (!far) for (let k = 0; k < 6; k++) {
    const a = (k + 0.5) * tau / 6, u = 0.22 * s * Math.cos(a), w = 0.22 * s * Math.sin(a);
    d.add(place(new THREE.CircleGeometry(0.045 * s, 10).rotateX(-halfPi).translate(u, 0.07 * s, w)), 0x55534e, 'stone');
    d.add(place(new THREE.CylinderGeometry(0.022 * s, 0.025 * s, 0.03 * s, 6).translate(u, 0.085 * s, w)), 0x2a2420, 'metal');
  }
  // Stem, filleted into the plate; the rope band is polished on black ones.
  const rimY = (0.39 + lift) * s, prof = [[0.2, 0.06], [0.165, 0.08], [0.145, 0.12], [0.138, 0.18], [0.135, 0.3 + lift], [0.135, 0.38 + lift]];
  const stemG = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r * s, h * s)), far ? 8 : 20);
  stemG.deleteAttribute('uv');
  const sp = stemG.attributes.position, scol = [];
  for (let i = 0; i < sp.count; i++) {
    const h = sp.getY(i) / s, c = old(paint.clone(), sp.getX(i), sp.getY(i), sp.getZ(i), 0.3);
    if (!yellow && h > 0.2 + lift && h < 0.33 + lift) c.lerp(bare, 0.6);
    if (h < 0.1) c.lerp(rust, 0.65);
    scol.push(c.r, c.g, c.b);
  }
  stemG.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3));
  d.add(place(stemG), 0xffffff, kind);
  // Head rows: underside from the stem out to the rim, the rounded rim, the crown.
  const cols = far ? 10 : 48;
  const head = sheet(cols, 8, (u, v, out, i, j) => {
    const theta = -u * tau, r = bollardPlan(theta), drop = tan35 * (r - 0.14);
    // The horns droop 15 degrees past the stem and the crown domes 40 mm.
    let [rr, yy] = [[0.14, -drop], [(0.14 + r) / 2, -drop / 2], [r - 0.01, 0], [r, 0.02], [r, 0.05],
      [r - 0.006, 0.064], [r - 0.02, 0.07], [0.55 * r, 0.073 + 0.028], [0, 0.075 + 0.04]][j];
    yy -= tan15 * Math.max(rr - 0.15, 0);
    out[0] = rr * s * Math.cos(theta); out[1] = rimY + yy * s; out[2] = rr * s * Math.sin(theta);
  }, ([px, py, pz], c, i, j) => {
    const tip = smooth(0.2, 0.34, Math.hypot(px, pz) / s);
    old(c.copy(paint), px, py, pz, j < 3 ? 0.5 : 0.15 + 0.3 * tip);
    if (j < 3) c.lerp(rust, (yellow ? 0.55 : 0.2) * (0.5 + 0.5 * hash(i, j + 9)));
    // Rope wear takes the paint off the rim edge first.
    else if (j < 6) c.lerp(yellow ? rust : bare, (yellow ? 0.4 : 0.3) * (0.55 + 0.45 * Math.sin(i * tau / cols * 5 + j)));
    // Chipped paint at the horn tips, worn smooth on the black crown; both
    // vary slowly round the head so the crown shows no radial streaks.
    else if (yellow) c.lerp(rust, 0.3 * tip * (0.6 + 0.4 * Math.sin(i * tau / cols * 3 + 1)));
    else if (j > 5) c.lerp(bare, 0.1);
  });
  // Close the seam where the head wraps round, and keep the crown flat
  // rather than creased toward its centre point.
  const hn = head.attributes.normal, n = V(0, 0, 0);
  for (let j = 0; j <= 8; j++) {
    const a = j * (cols + 1), b = a + cols;
    n.set(hn.getX(a) + hn.getX(b), hn.getY(a) + hn.getY(b), hn.getZ(a) + hn.getZ(b)).normalize();
    hn.setXYZ(a, n.x, n.y, n.z); hn.setXYZ(b, n.x, n.y, n.z);
    if (j > 7) for (let i = 0; i <= cols; i++) hn.setXYZ(a + i, 0, 1, 0);
  }
  d.add(place(head), 0xffffff, kind);
}

// Galvanised post with a ball top and a cast eye for the chain.
function chainPost(d, x, y, z, h = 0.95) {
  lathe(d, x, y, z, [[0.09, 0], [0.09, 0.02], [0.05, 0.04], [0.045, 0.06], [0.045, h - 0.02], [0.05, h], [0.035, h + 0.02]], galv, 'metal', 10);
  d.add(new THREE.SphereGeometry(0.055, 10, 6).translate(x, y + h + 0.05, z), galv, 'metal');
  d.add(new THREE.TorusGeometry(0.035, 0.01, 4, 8).translate(x, y + h - 0.1, z), galv, 'metal');
}

// Lifebuoy cabinet: a red moulded housing with rounded edges, open to the
// quay. The ring hangs on a stainless hook 0.12 m off the back with its
// grab line festooned round it, and the heaving line hangs coiled in the
// ring's eye.
function lifebuoyCabinet(d, x, y, z, yaw = 0, post = true) {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const place = g => { g.deleteAttribute?.('uv'); return g.applyMatrix4(m); };
  if (post) d.add(place(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8).translate(0, 0.42, -0.08)), galv, 'metal');
  const shell = 0xc0281e, back = -0.12, cy = 1.29, R = 0.29;
  // One moulded frame. The 752 mm clear opening leaves room for the grab
  // line, and the back panel sits behind its lip.
  const frame = roundRect(0.824, 0.884, 0.075);
  frame.holes.push(roundRect(0.768, 0.816, 0.047, new THREE.Path()));
  const body = new THREE.ExtrudeGeometry(frame, {
    depth: 0.264, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 4,
  });
  d.add(place(body.translate(0, 1.295, -0.132)), shell, 'enamel');
  place(d.box(0, 1.295, back, 0.78, 0.82, 0.02, 0x8a1d16, 'enamel'));
  // Hook: a backing plate, a 16 mm stainless pin with an upturned end.
  const hy = cy + R - 0.05, zr = back + 0.075;
  place(d.box(0, hy, back + 0.012, 0.08, 0.1, 0.006, 0xb9bec2, 'stainless'));
  place(d.rod([0, hy, back + 0.01], [0, hy, back + 0.12], 0.008, 0xc4c9cd, 'stainless', 6));
  place(d.rod([0, hy, back + 0.12], [0, hy + 0.035, back + 0.125], 0.008, 0xc4c9cd, 'stainless', 6));
  // The ring: orange with four white reflective bands, resting on the pin.
  const ring = new THREE.TorusGeometry(R, 0.05, 6, 28);
  const col = [], p = ring.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getY(i), p.getX(i));
    const white = Math.abs(((a / halfPi) % 1 + 1) % 1 - 0.5) < 0.12;
    const c = linear(white ? 0xf2f2ee : 0xf26214);
    col.push(c.r, c.g, c.b);
  }
  ring.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  d.add(place(ring.translate(0, cy, zr)), 0xffffff, 'laminate');
  // Grab line, seized to the ring at the white bands and drooping between.
  const grab = [];
  for (let k = 0; k <= 48; k++) {
    const a = k / 48 * tau, bulge = Math.abs(Math.cos(2 * a));
    const r = R + 0.052 + 0.02 * bulge;
    grab.push([r * Math.cos(a), cy + r * Math.sin(a) - 0.025 * bulge, zr]);
  }
  place(d.pipe(grab, 0.005, 0xe6e2d6, 'laminate', 3, 36));
  // Heaving line: four loose turns hanging from the pin, its tail tied to the ring.
  const coil = [];
  for (let t = 0; t <= 4; t += 1 / 14) {
    const a = t * tau, k = Math.floor(t), w = 0.07 * (1 + 0.07 * k), h = 0.13 * (1 + 0.05 * k);
    coil.push([w * Math.sin(a), hy - 0.012 - h * (1 - Math.cos(a)), zr + 0.035 + 0.004 * t]);
  }
  coil.push([0.05, hy - 0.2, zr + 0.06], [0.14, cy - R + 0.06, zr + 0.04], [0.12, cy - R - 0.03, zr]);
  place(d.pipe(coil, 0.006, 0xe8c34a, 'laminate', 3, 64));
  // Two brackets carry the rescue placard over the opening.
  for (const u of [-0.135, 0.135]) {
    place(d.box(u, 1.81, -0.032, 0.024, 0.15, 0.014, galv, 'metal'));
    place(d.rod([u, 1.86, -0.015], [u, 1.86, -0.012], 0.006, galv, 'metal', 6));
  }
  place(d.box(0, 1.88, -0.02, 0.36, 0.24, 0.01, 0x1d7a46, 'enamel'));
  const ink = 0xf4f4ef;
  for (let k = 0; k < 4; k++) {
    const arc = new THREE.RingGeometry(0.05, 0.084, 6, 1, k * halfPi - 0.61, 1.22);
    d.add(place(arc.translate(0, 1.88, -0.014)), ink, 'enamel');
  }
  d.add(place(new THREE.RingGeometry(0.092, 0.098, 24).translate(0, 1.88, -0.014)), ink, 'enamel');
}

// Cylindrical rubber fender hung on two chains from eye plates.
// Rubber goes on black with a grey salt bloom on its upper faces and a
// darker, wet lower third. Call on geometry already in world space.
// Rubber at the waterline: salt bloom dries pale on the upward faces, the
// lower third stays wet and dark, and a green-black algae band grows
// through the tidal splash zone (the basin sits at y -1) with a ragged top.
function rubberize(g, y0, y1) {
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, col = [];
  const base = linear(0x161616), salt = linear(0x7d7f7a), algae = linear(0x26301f);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const c = base.clone().lerp(salt, 0.45 * smooth(0.4, 0.95, n.getY(i)) * (0.7 + 0.3 * hash(i, 13)));
    if (y < lerp(y0, y1, 1 / 3)) c.multiplyScalar(0.6);
    const top = -0.62 + 0.1 * Math.sin(x * 3.1 + z * 2.3) + 0.05 * Math.sin(x * 11.7 - z * 7.9);
    c.lerp(algae, 0.85 * smooth(-1.3, -1.08, y) * smooth(top + 0.12, top - 0.04, y));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// Floating pneumatic fender, 1.5 m across and 2.6 m long, against the
// quay face: black rubber with rounded ends, salt on top, weed at the
// waterline and grey scuffs where hulls have rubbed along it, hung by
// chains from eye plates on the cope face to swivels on its end fittings.
function pneumaticFender(d, x) {
  const R = 0.75, len = 2.6, cap = 0.42, y = -0.62, z = edgeZ - R - 0.06, prof = [];
  for (let k = 0; k <= 6; k++) { const a = k / 6 * halfPi; prof.push([R * Math.sin(a) + 0.001, cap * (1 - Math.cos(a))]); }
  for (let k = 6; k >= 0; k--) { const a = k / 6 * halfPi; prof.push([R * Math.sin(a) + 0.001, len - cap * (1 - Math.cos(a))]); }
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), 20);
  g.deleteAttribute('uv');
  g.rotateZ(-halfPi).translate(x - len / 2, y, z);
  rubberize(g, y - R, y + R);
  const p = g.attributes.position, col = g.attributes.color, scuff = linear(0x6e706c);
  for (let i = 0; i < p.count; i++) {
    const out = (z - p.getZ(i)) / R, band = Math.sin(p.getY(i) * 23 + hash(Math.round(p.getX(i) * 4), 5) * 3);
    const k = 0.55 * smooth(0.3, 0.8, out) * smooth(0.2, 0.9, band) * smooth(y - 0.5, y + 0.1, p.getY(i));
    col.setXYZ(i, lerp(col.getX(i), scuff.r, k), lerp(col.getY(i), scuff.g, k), lerp(col.getZ(i), scuff.b, k));
  }
  d.add(g, 0xffffff, 'rubber');
  for (const k of sides) {
    const ex = x + k * (len / 2 + 0.05);
    d.rod([x + k * (len / 2 - 0.02), y, z], [ex + k * 0.12, y, z], 0.06, galv, 'metal', 10);
    shackle(d, ex + k * 0.16, y + 0.05, z, 0);
    d.box(ex + k * 0.1, -0.22, edgeZ - 0.02, 0.18, 0.2, 0.04, 0x3b4246, 'metal');
    chain(d, [ex + k * 0.1, -0.27, edgeZ - 0.05], [ex + k * 0.16, y + 0.1, z], 0.06, 0.075, galv, true);
  }
}

// Floating pneumatic fender of the sling type, 1.5 m across and 3.2 m
// long, riding against the ship's side in the water off the quay between
// the breasting dolphins: a black rubber body with rounded ends, a third
// immersed and below the cope, salt on top, weed at the waterline, grey
// chafe where the hull bears on it, and end hubs moored back to eye plates
// on the quay face by pendant chains that dip into the water.
function yokohamaFender(d, x) {
  const R = 0.75, len = 3.2, cap = 0.5, zc = SHIP.zc + SHIP.half + R + 0.03, yc = -0.72, prof = [];
  for (let k = 0; k <= 6; k++) { const a = k / 6 * halfPi; prof.push([R * Math.sin(a) + 0.001, cap * (1 - Math.cos(a))]); }
  for (let k = 6; k >= 0; k--) { const a = k / 6 * halfPi; prof.push([R * Math.sin(a) + 0.001, len - cap * (1 - Math.cos(a))]); }
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), 22);
  g.deleteAttribute('uv');
  g.rotateZ(-halfPi).translate(x - len / 2, yc, zc);
  rubberize(g, yc - R, yc + R);
  const p = g.attributes.position, col = g.attributes.color, scuff = linear(0x6a6c68);
  for (let i = 0; i < p.count; i++) {
    // Grey chafe in bands on the face toward the hull.
    const toHull = (zc - p.getZ(i)) / R, band = Math.sin(p.getY(i) * 17 + hash(Math.round(p.getX(i) * 3), 5) * 4);
    const k = 0.5 * smooth(0.55, 0.95, toHull) * smooth(-0.2, 0.8, band) * smooth(yc - 0.3, yc + 0.2, p.getY(i));
    col.setXYZ(i, lerp(col.getX(i), scuff.r, k), lerp(col.getY(i), scuff.g, k), lerp(col.getZ(i), scuff.b, k));
  }
  d.add(g, 0xffffff, 'rubber');
  // Two sling ropes round the body, as it is lifted on board.
  for (const u of [-0.75, 0.75]) d.add(new THREE.TorusGeometry(R + 0.02, 0.025, 4, 20).rotateY(halfPi).translate(x + u, yc, zc), 0x3a3a36, 'rubber');
  // End hubs, swivels and the pendant chains back to the quay face.
  for (const k of sides) {
    const ex = x + k * (len / 2 + 0.02);
    d.rod([x + k * (len / 2 - 0.05), yc, zc], [ex + k * 0.1, yc, zc], 0.13, 0x2a2d2e, 'metal', 10);
    shackle(d, ex + k * 0.16, yc, zc, 0);
    d.box(ex + k * 0.3, -0.22, edgeZ - 0.02, 0.2, 0.22, 0.04, 0x3b4246, 'metal');
    chain(d, [ex + k * 0.3, -0.28, edgeZ - 0.05], [ex + k * 0.2, yc + 0.05, zc], 0.7, 0.075, galv, true);
  }
}

// Recessed quay ladder with yellow grab hoops above the coping.
// Quay ladder: galvanised stringers and rungs down the face, and two
// grab hoops in yellow 42 mm tube arching 1.05 m over the coping.
function quayLadder(d, x, yTop, z, out = -1, depth = 3.2, far = false) {
  const yellow = linear(0xf2b705), rust = linear(0x6b3a1e);
  for (const k of sides) {
    d.box(x + k * 0.22, yTop - depth / 2, z + out * 0.06, 0.06, depth, 0.016, galv, 'metal');
    const pts = [V(x + k * 0.22, yTop - 0.05, z + out * 0.06), V(x + k * 0.22, yTop + 0.85, z + out * 0.06)];
    for (let i = 1; i < 12; i++) {
      const t = i / 12 * Math.PI;
      pts.push(V(x + k * 0.22, yTop + 0.85 + 0.2 * Math.sin(t), z - out * 0.14 + out * 0.2 * Math.cos(t)));
    }
    pts.push(V(x + k * 0.22, yTop + 0.85, z - out * 0.34), V(x + k * 0.22, yTop, z - out * 0.34));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), far ? 8 : 22, 0.021, far ? 3 : 6);
    g.deleteAttribute('uv');
    const p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const c = yellow.clone().lerp(rust, 0.8 * smooth(yTop + 0.15, yTop, p.getY(i)) * (0.6 + 0.4 * hash(i, 5)));
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    d.add(g, 0xffffff, 'powder');
  }
  for (let y = yTop - 0.3; y > yTop - depth; y -= far ? 0.6 : 0.3) d.rod([x - 0.22, y, z + out * 0.06], [x + 0.22, y, z + out * 0.06], 0.017, galv, 'metal', far ? 3 : 5);
}

const ledge = { z0: -25.98, z1: -27.3, x: 41 };
const dolphins = [-13, 13].map(x => ({ x, z: -30.55, top: 1.8 }));

// Mooring hawser from a ship's chock to the eye splice round a bollard
// stem. It hangs in a catenary (sag about L squared over 200). Within 2.2 m
// of the splice its three strands are modelled as a 0.22 m lay; farther
// out the same lay is carried by the vertex normals only. It darkens with
// dirt toward the quay. Returns a point along the line, 0 at the ship.
const ropeClean = linear(0xb7ad97), ropeDirty = linear(0x8e8573);
function hawser(d, p, [bx, by, bz, bs], r0 = 0.034) {
  const eyeY = by + 0.26 * bs, re = 0.135 * bs + r0 * 0.85;
  const a = V(...p), toShip = V(a.x - bx, 0, a.z - bz).normalize(), side = V(-toShip.z, 0, toShip.x);
  // The splice throat sits 0.9 m from the stem; two legs run from it round
  // the stem.
  const throat = V(bx, eyeY + 0.05, bz).addScaledVector(toShip, 0.9 + re);
  // A working line under light tension sags about 4% of its span.
  const len = a.distanceTo(throat), sag = 0.04 * len;
  const at = t => a.clone().lerp(throat, t).add(V(0, -sag * 4 * t * (1 - t), 0));
  const ts = [];
  for (let u = 0; u < len; ) { ts.push(u / len); u += len - u > 2.2 ? 0.25 : 0.055; }
  ts.push(1);
  const radial = 9, pos = [], nrm = [], col = [], index = [];
  const T = V(0, 0, 0), N = V(0, 0, 0), B = V(0, 0, 0), q = V(0, 0, 0), n = V(0, 0, 0);
  ts.forEach((t, i) => {
    T.copy(at(Math.min(1, t + 0.002))).sub(at(Math.max(0, t - 0.002))).normalize();
    N.crossVectors(T, UP).normalize(); B.crossVectors(N, T);
    const s = t * len, near = smooth(len - 2.2, len - 1.9, s), splice = smooth(len - 0.5, len, s);
    const c = ropeClean.clone().lerp(ropeDirty, smooth(len - 2.5, len, s) * 0.8 + 0.08 * hash(i, 3));
    const centre = at(t);
    for (let k = 0; k <= radial; k++) {
      const th = k / radial * tau, phase = 3 * th - tau * s / 0.22, lay = Math.cos(phase);
      const r = r0 * (1 + 0.12 * near * lay + 0.3 * splice);
      q.copy(N).multiplyScalar(Math.cos(th)).addScaledVector(B, Math.sin(th));
      pos.push(centre.x + q.x * r, centre.y + q.y * r, centre.z + q.z * r);
      // The lay tilts the normal across each strand.
      n.copy(q).addScaledVector(T, 0.35 * Math.sin(phase) * (1 - near * 0.4)).normalize();
      nrm.push(n.x, n.y, n.z);
      col.push(c.r * (0.9 + 0.1 * lay), c.g * (0.9 + 0.1 * lay), c.b * (0.9 + 0.1 * lay));
    }
    if (i) for (let k = 0; k < radial; k++) {
      const o = (i - 1) * (radial + 1) + k, m = o + radial + 1;
      index.push(o, m, o + 1, o + 1, m, m + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  d.add(g, 0xffffff, 'rubber');
  // Chafed fibres stand out of the lay over the last few metres, where the
  // line works against the cope and the bollard.
  for (let k = 0; k < 18; k++) {
    const t = 1 - (0.3 + 2.6 * hash(k, 91)) / len, c = at(t);
    T.copy(at(Math.min(1, t + 0.002))).sub(at(Math.max(0, t - 0.002))).normalize();
    N.crossVectors(T, UP).normalize(); B.crossVectors(N, T);
    const th = hash(k, 92) * tau, l = 0.015 + 0.035 * hash(k, 93);
    q.copy(N).multiplyScalar(Math.cos(th)).addScaledVector(B, Math.sin(th));
    const root = c.clone().addScaledVector(q, r0 * 0.9), tip = root.clone().addScaledVector(q, l).addScaledVector(T, l * (hash(k, 94) - 0.5)).add(V(0, -l * 0.3, 0));
    d.rod(root.toArray(), tip.toArray(), 0.0018, hash(k, 95) > 0.5 ? ropeClean.getHex() : ropeDirty.getHex(), 'rubber', 3);
  }
  // Eye legs: from the throat they open round the stem, a hand's width
  // clear of it at the sides, and meet behind it, where the eye bears on
  // the casting and rides a little lower. Laid rope like the line, rust-
  // stained where it chafes on the iron.
  const wrap = Math.acos(Math.min(1, re / (0.9 + re)));
  const around = [];
  for (let k = 0; k <= 16; k++) {
    const ang = wrap + k / 16 * (tau - 2 * wrap), back = 0.5 - 0.5 * Math.cos(ang);
    const rr = re + 0.06 * bs * Math.sin(ang) ** 2 * (1 - 0.5 * back);
    around.push(V(bx, eyeY - 0.06 * bs * back * back, bz).addScaledVector(toShip, rr * Math.cos(ang)).addScaledVector(side, rr * Math.sin(ang)));
  }
  const legs = [throat.clone().addScaledVector(toShip, 0.05), ...around, throat.clone().addScaledVector(toShip, 0.05)];
  const stain = linear(0x5b4330);
  laidRope(d, legs, r0 * 0.85, (c, s, u) => c.copy(ropeClean).lerp(ropeDirty, 0.75 + 0.2 * hash(Math.floor(s * 9), 61))
    .lerp(stain, 0.55 * smooth(0.25, 0.4, u) * smooth(0.75, 0.6, u)));
  return at;
}

// Laid rope along a smooth path: a tube whose normals tilt across three
// strands, so it catches the light as rope, not hose. tone(c, s, u) sets
// the colour at arc length s (u = s over the length).
function laidRope(d, pts, r, tone, radial = 8, perM = 40) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : V(...p)));
  const L = curve.getLength(), segs = Math.max(4, Math.ceil(L * perM));
  const g = new THREE.TubeGeometry(curve, segs, r, radial, false);
  g.deleteAttribute('uv');
  const nr = g.attributes.normal, col = [], T = V(0, 0, 0), n = V(0, 0, 0), c = new THREE.Color();
  for (let i = 0; i <= segs; i++) {
    curve.getTangentAt(i / segs, T);
    const s = i / segs * L;
    tone(c, s, s / L);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j, phase = 3 * j / radial * tau - tau * s / (5.5 * r), lay = Math.cos(phase);
      n.fromBufferAttribute(nr, k).addScaledVector(T, 0.4 * Math.sin(phase)).normalize();
      nr.setXYZ(k, n.x, n.y, n.z);
      const f = 0.84 + 0.16 * lay;
      col.push(c.r * f, c.g * f, c.b * f);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  d.add(g, 0xffffff, 'rubber');
}

// Rat guard: a galvanised dished disc, 0.6 m across with a rolled bead,
// clamped on the line by a collar. A 30 mm slot runs from the hub to the
// rim so it can be fitted over the rope. Concave side toward the shore.
function ratGuard(d, c, dir) {
  const front = [], back = [];
  for (const r of [0.045, 0.14, 0.225, 0.288]) {
    const h = 0.05 * (r / 0.3) ** 2;
    front.push([r, h + 0.0015]); back.unshift([r, h - 0.0015]);
  }
  const bead = [];
  for (let k = 0; k <= 3; k++) {
    const ang = -halfPi + k / 3 * Math.PI;
    bead.push([0.294 + 0.006 * Math.cos(ang), 0.05 + 0.006 * Math.sin(ang)]);
  }
  const profile = [...front, ...bead, ...back].map(([r, h]) => new THREE.Vector2(r, h));
  const g = new THREE.LatheGeometry(profile, 32, 0.05, tau - 0.1);
  g.deleteAttribute('uv');
  // Keep the slot's sides parallel: re-spread each ring's angles so the gap
  // is 30 mm wide at every radius.
  const pa = g.attributes.position;
  for (let k = 0; k < pa.count; k++) {
    const x = pa.getX(k), z = pa.getZ(k), r = Math.hypot(x, z), phi = Math.atan2(x, z);
    const u = ((phi - 0.05) % tau + tau) % tau / (tau - 0.1), half = Math.asin(Math.min(1, 0.015 / r));
    const ang = half + u * (tau - 2 * half);
    pa.setXYZ(k, r * Math.sin(ang), pa.getY(k), r * Math.cos(ang));
  }
  g.computeVertexNormals();
  const collar = new THREE.CylinderGeometry(0.048, 0.048, 0.09, 12).translate(0, -0.02, 0);
  collar.deleteAttribute('uv');
  const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir)).setPosition(c);
  d.add(g.applyMatrix4(m), 0xa9b0ae, 'metal');
  d.add(collar.applyMatrix4(m), 0x8d9492, 'metal');
}

// The berth's furniture, x along the quay: the railing's gates, the new
// bollards 0.5 m in from the edge, the cone fenders and floodlight masts.
const ladders = [-38, -27, -3, 3, 27, 38];
const gates = [-27, -13, -3, 3, 13, 27];
const quayBollards = [-24.5, -17, -8.4, 6, 16, 24.5];
const coneFenders = [-33, -20.5, -7, 7, 20.5, 33];
// Low berth floods on the quay face, between the fenders and ladders, that
// light the ship's side from below.
const hullFloods = [-25, -16.5, -5, 5, 16.5, 25];
// Floodlight masts along the working berth, clear of the ladders, gates,
// bollards and the dolphins' catwalks. 4000 K LED.
const ledMasts = [-34, -15, 15, 34], ledMastZ = -26.45, MAST_H = 13.5, ledWhite = 0xfff0e2;
const shoreLampZ = ledMastZ + 0.31, lampTilt = 1;
const edgeZ = ledge.z1, bollardZ = ledge.z1 + 0.5, copeTop = 0.02;

// Galvanised quay railing on the cope: 48 mm posts at 2 m on base plates,
// a top rail at 1.1 m and two intermediate rails, with chained gates at the
// ladders and the dolphin walkways. It stands where the old windbreak
// did, whose collider still holds the edge.
function quayRailing(d) {
  const z = -25.85, rails = [[1.1, 0.024], [0.73, 0.017], [0.37, 0.017]];
  const posts = [];
  for (let x = -40; x <= 40; x += 2) if (!gates.some(g => Math.abs(g - x) < 1.05)) posts.push(x);
  for (const g of gates) posts.push(g - 0.6, g + 0.6);
  posts.sort((a, b) => a - b);
  const bare = linear(galvanised), dull = linear(0x7f8789), rust = linear(0x6b3a1f);
  posts.forEach((x, i) => {
    const c = bare.clone().lerp(dull, 0.5 * hash(i, 31)).lerp(rust, 0.25 * smooth(0.7, 1, hash(i, 32)));
    d.rod([x, copeTop + 0.012, z], [x, 1.1, z], 0.024, c.getHex(), 'metal', 8);
    d.add(new THREE.SphereGeometry(0.026, 8, 4, 0, tau, 0, halfPi).translate(x, 1.1, z), c.getHex(), 'metal');
    d.box(x, copeTop + 0.006, z, 0.16, 0.012, 0.16, 0x8a9294, 'metal');
    for (const u of sides) for (const v of sides) d.bolt(x + u * 0.055, copeTop + 0.014, z + v * 0.055, 0.009, 0x6d7275, 0, 1, 0);
    // Rust bleeds from the foot onto the cope.
    if (hash(i, 33) > 0.5) d.box(x + 0.03, copeTop + 0.0015, z - 0.11, 0.05, 0.003, 0.08 + 0.1 * hash(i, 34), 0x4a2a17, 'stone');
    const next = posts[i + 1];
    if (next === undefined || gates.some(g => x < g && next > g)) return;
    for (const [y, r] of rails) d.rod([x, y, z], [next, y, z], r, galvanised, 'metal', 8);
  });
  // The gates: two chains across each opening, the top one with a plate.
  for (const g of gates) {
    for (const y of [1.0, 0.6]) {
      chain(d, [g - 0.58, y, z], [g + 0.58, y, z], 0.07, 0.075, galv);
      for (const k of sides) shackle(d, g + k * 0.58, y + 0.01, z, halfPi);
    }
    d.box(g, 0.84, z + 0.012, 0.34, 0.16, 0.006, 0xf2c118, 'enamel', 0.01);
    for (const k of sides) d.box(g + k * 0.12, 0.84, z + 0.016, 0.04, 0.12, 0.002, 0x151515, 'enamel', 0, 0, 0, k * 0.6);
  }
  // Berth numbers on the railing, facing the quay.
  for (const x of [-30, -20, 20, 30]) {
    d.box(x, 0.86, z + 0.03, 0.7, 0.42, 0.012, 0x0d2233, 'enamel', 0.01);
    for (const y of [0.73, 1.0]) for (const k of sides) d.box(x + k * 0.25, y, z + 0.022, 0.04, 0.06, 0.006, galv, 'metal');
    d.box(x, 0.7, z + 0.037, 0.6, 0.03, 0.004, 0xf2c14a, 'enamel');
    letters(d, '06', 0.22, 0.04, 0xf1f3ee, (u, v) => [x + u, 0.76 + v, z + 0.038]);
  }
}

// Spare line dropped on the cope by hand: a loose coil of uneven loops,
// each a little off round and off centre with the twist the hand puts in
// it, or a figure-8 flake whose crossings pile up in the middle. Each
// stretch of rope lies on the stone or drapes over the turns already
// down, and the tail is led off across the stone. Render only: under
// 0.25 m high.
function ropeCoil(d, x, z, r, R, loops, tail, seed, eight = false) {
  const per = 64, pts = [];
  for (let L = 0; L < loops; L++) {
    const rad = R * (0.84 + 0.24 * hash(L, seed * 7)), ecc = 0.08 + 0.14 * hash(L, seed * 7 + 1);
    const rot = eight ? seed + 0.35 * (hash(L, seed * 7 + 2) - 0.5) : seed + L * 0.9 + 1.4 * hash(L, seed * 7 + 2);
    const cx = x + 0.09 * (hash(L, seed * 7 + 3) - 0.5), cz = z + 0.09 * (hash(L, seed * 7 + 4) - 0.5);
    const kink = 0.05 * hash(L, seed * 7 + 5), kp = tau * hash(L, seed * 7 + 6);
    for (let t = 0; t < per; t++) {
      const a = t / per * tau;
      let u, w;
      if (eight) { u = rad * Math.sin(a); w = rad * 0.6 * Math.sin(2 * a) * (1 + ecc * Math.cos(a + kp)); }
      else {
        const m = rad * (1 + ecc * Math.cos(2 * a + kp) + kink * Math.sin(3 * a + kp));
        u = m * Math.cos(a); w = m * Math.sin(a);
      }
      pts.push(V(cx + u * Math.cos(rot) - w * Math.sin(rot), 0, cz + u * Math.sin(rot) + w * Math.cos(rot)));
    }
  }
  // The tail comes off the top turn and runs out over the coil's edge.
  const end = pts.at(-1), lead = V(tail[0], 0, tail[1]);
  for (let k = 1; k <= 16; k++) pts.push(end.clone().lerp(lead, k / 16).add(V(0.04 * Math.sin(k * 0.8 + seed), 0, 0.04 * Math.cos(k * 0.6 + seed))));
  // Drape: each point lies on the stone or on the rope laid before it.
  const h = pts.map(() => 0), d2 = 4 * r * r;
  pts.forEach((p, i) => {
    let top = 0;
    for (let j = 0; j < i - 6; j++) {
      const q = pts[j], dd = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (dd < d2) top = Math.max(top, h[j] + Math.sqrt(d2 - dd));
    }
    h[i] = top;
  });
  // A rope bends; it does not step. Ramp up to each crossing.
  for (let it = 0; it < 6; it++) for (let i = 1; i < h.length - 1; i++) h[i] = Math.max(h[i], 0.5 * (h[i - 1] + h[i + 1]) - 0.0005);
  pts.forEach((p, i) => { p.y = copeTop + r * 0.96 + h[i]; });
  const wet = linear(0x5c5546);
  laidRope(d, pts, r, (c, s, u) => c.copy(ropeClean).lerp(ropeDirty, 0.35 + 0.5 * vnoise(s * 1.3, 0, 0, seed * 13))
    .lerp(wet, 0.45 * (1 - u) * (1 - u)), 7, 26);
}

// Cut diagonal strips to the band's ends while keeping a true 45° pitch.
// A service plinth carries a single wrap with adjacent black and gold runs.
// On a painted fender only the dark stripes need adding.
function hazardStripes(d, w, h, place, n, pitch = 0.2, backing = null) {
  const pos = [], nrm = [], tint = [], step = pitch / 2;
  const clip = (points, x, side) => {
    const poly = [];
    let p = points.at(-1);
    for (const q of points) {
      const a = side * (p[0] - x), b = side * (q[0] - x);
      if (a * b < 0) poly.push([x, lerp(p[1], q[1], a / (a - b))]);
      if (b >= 0) poly.push(q);
      p = q;
    }
    return poly;
  };
  for (let i = 0; i * step < w + h; i++) {
    if (i % 2 && backing === null) continue;
    const c = linear(i % 2 ? backing : 0x151515), u = i * step - h;
    const strip = [[u, 0], [u + step, 0], [u + step + h, h], [u + h, h]];
    const poly = clip(clip(strip, 0, 1), w, -1);
    for (let j = 2; j < poly.length; j++) for (const k of [0, j - 1, j]) {
      pos.push(...place(...poly[k]));
      nrm.push(...n);
      tint.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  d.add(g, 0xffffff, 'powder');
}

// Cone fender on the quay face: a 1.2 m rubber cone on its base flange,
// a steel frontal frame with polyethylene face pads, and the chains that
// hang and tension it from eye plates on the cope. The frame is safety
// yellow with hazard stripes along its top, so it reads from the quay.
function coneFender(d, x) {
  const y = -0.6, out = 1.15, face = edgeZ - out;
  const cone = new THREE.LatheGeometry([[0.66, 0], [0.66, 0.05], [0.6, 0.06], [0.52, 0.4], [0.44, 0.86], [0.5, 0.88], [0.5, 0.94], [0, 0.94]]
    .map(([r, h]) => new THREE.Vector2(r, h)), 24);
  cone.deleteAttribute('uv');
  d.add(rubberize(cone.rotateX(-halfPi).translate(x, y, edgeZ), y - 0.66, y + 0.66), 0xffffff, 'rubber');
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * tau / 8;
    d.bolt(x + 0.6 * Math.cos(a), y + 0.6 * Math.sin(a), edgeZ - 0.055, 0.018, 0x5a5f61, 0, 0, -1);
  }
  // Frame: a 1.7 x 1.5 m box section, painted and rust-streaked.
  const top = 0, bot = -1.5, cy = (top + bot) / 2, w = 1.7, fz = face - 0.1;
  d.box(x, cy, fz, w, top - bot, 0.2, 0xc99a24, 'powder', 0.02);
  hazardStripes(d, w - 0.04, 0.18, (u, v) => [x - w / 2 + 0.02 + u, top + 0.0015, fz + 0.09 - v], [0, 1, 0]);
  hazardStripes(d, w - 0.04, 0.22, (u, v) => [x - w / 2 + 0.02 + u, top - 0.24 + v, fz + 0.1015], [0, 0, 1]);
  // Weed and grime on the half that the tide covers.
  d.box(x, (bot + y - 0.35) / 2, fz + 0.1012, w - 0.02, y - 0.35 - bot, 0.002, 0x2c2a1a, 'powder');
  for (const u of [-0.42, 0.42]) for (const v of [-0.36, 0.36]) {
    d.box(x + u, cy + v, fz - 0.115, 0.74, 0.64, 0.03, 0x232526, 'rubber', 0.015);
    for (const a of sides) for (const b of sides) d.add(new THREE.CircleGeometry(0.02, 8).rotateY(Math.PI).translate(x + u + a * 0.3, cy + v + b * 0.25, fz - 0.131), 0x0c0d0d, 'metal');
  }
  for (const k of sides) d.box(x + k * 0.6, top - 0.02, fz - 0.06, 0.14, 0.05, 0.1, 0x3b4246, 'metal');
  // Rust runs down the frame from the chain lugs.
  for (const k of [-0.6, -0.2, 0.25, 0.6]) d.box(x + k, cy - 0.25, fz - 0.101, 0.03 + 0.03 * hash(Math.round(x * 10 + k * 10), 2), 0.9, 0.002, 0x5a2a14, 'powder');
  // Tension chains to eye plates on the cope face, and a weight chain.
  for (const k of sides) {
    d.box(x + k * 0.75, -0.2, edgeZ - 0.02, 0.14, 0.18, 0.04, 0x3b4246, 'metal');
    chain(d, [x + k * 0.75, -0.24, edgeZ - 0.05], [x + k * 0.6, top - 0.05, fz + 0.06], 0.08, 0.075, galv, true);
  }
  chain(d, [x, -0.25, edgeZ - 0.05], [x, bot + 0.15, fz + 0.08], 0.25, 0.075, galv, true);
}

// Working-berth lighting on the cope: a 13.5 m galvanised mast on a
// flanged base, with a headframe carrying three 4000 K LED floods, two
// tipped down at the ship's side and one at the quay deck. The lamp bake
// throws their pools; a hand hole and a feeder box sit at the foot.
function ledMast(d, x) {
  const z = ledMastZ, H = MAST_H;
  d.box(x, copeTop + 0.015, z, 0.56, 0.03, 0.56, 0x7d8588, 'metal');
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * tau / 8;
    d.bolt(x + 0.23 * Math.cos(a), copeTop + 0.03, z + 0.23 * Math.sin(a), 0.016, 0x6d7275, 0, 1, 0);
  }
  lathe(d, x, copeTop + 0.03, z, [[0.19, 0], [0.19, 0.26], [0.15, 0.33], [0.125, H * 0.45], [0.09, H - 0.25], [0.08, H - 0.2], [0.08, H]], galvanised, 'metal', 12);
  lathe(d, x, H, z, [[0.1, 0], [0.1, 0.06], [0, 0.1]], 0x8a9294, 'metal', 10);
  d.box(x, 0.8, z + 0.153, 0.13, 0.36, 0.012, 0x8a9294, 'metal', 0.01);
  d.box(x, 1.25, z + 0.15, 0.08, 0.18, 0.06, 0x8a9294, 'metal');
  d.box(x, 1.25, z + 0.25, 0.28, 0.36, 0.14, 0x9aa1a4, 'powder', 0.012);
  d.rod([x, 1.07, z + 0.25], [x, copeTop, z + 0.25], 0.018, 0x2a2d2f, 'rubber', 6);
  // Headframe: a box-section crossarm with the floods on yokes below it.
  d.box(x, H - 0.12, z, 1.9, 0.1, 0.12, 0x8a9294, 'metal');
  // Carry the quay lamp clear of the post on its own short arm.
  d.box(x, H - 0.12, z + 0.195, 0.06, 0.08, 0.27, 0x8a9294, 'metal');
  for (const [u, yaw] of [[-0.62, Math.PI], [0.62, Math.PI], [0, 0]]) {
    const lampZ = u === 0 ? shoreLampZ : z;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lampTilt, yaw, 0, 'YXZ')).setPosition(x + u, H - 0.42, lampZ);
    d.add(new THREE.BoxGeometry(0.56, 0.42, 0.07).applyMatrix4(m), 0x3a3f42, 'powder');
    for (let f = -3; f <= 3; f++) d.add(new THREE.BoxGeometry(0.01, 0.36, 0.05).translate(f * 0.075, 0, -0.06).applyMatrix4(m), 0x2a2e30, 'metal');
    d.add(new THREE.PlaneGeometry(0.48, 0.34).translate(0, 0, 0.036).applyMatrix4(m), glow(ledWhite, 16), 'light');
    // The lens is a grid of LED optics behind the glass.
    for (const v of [-0.06, 0.06]) d.add(new THREE.PlaneGeometry(0.48, 0.012).translate(0, v, 0.037).applyMatrix4(m), 0x2a2e30, 'metal');
    const top = u === 0 ? H - 0.16 : H - 0.17, foot = H - 0.39;
    d.box(x + u, (top + foot) / 2, lampZ, 0.04, top - foot, 0.04, 0x8a9294, 'metal');
  }
}

// The cope as wet granite: a tone per 1.25 m block, a 300 mm safety-yellow
// band along the sea edge, worn through in patches, water standing in
// irregular hollows over about a seventh of it (still pools that take the
// rain rings), and weed and grime down the face. It goes through the
// shared weathering first, fully wet, with a low roughness floor, so a
// soaked crown sits near 0.3; no rain streaks on a level surface.
const COPE_GLSL = /* glsl */`
{
  vec3 cP = vUWP;
  float cUp = smoothstep(.7, .9, normalize(vUWN).y);
  float blk = floor((cP.x + 41.) / 1.25);
  diffuseColor.rgb *= .86 + .18 * fract(sin(blk * 12.9898) * 43758.5453);
  float toSea = cP.z + 27.3;
  vec4 cn = texture2D(uNoise, cP.xz * vec2(.9, 1.7) + .21);
  float weed = (1. - cUp) * (1. - smoothstep(-.6, -.04, cP.y)) * smoothstep(.3, .7, cn.g);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .042, .024), weed * .75);
  roughnessFactor = mix(roughnessFactor, .18, weed * .5);
  // The yellow edge band, wet and grimy, the stone showing where boots and
  // lines have worn it off.
  vec4 cw = texture2D(uNoise, cP.xz * vec2(1.1, 2.3) + .37);
  float band = cUp * (1. - smoothstep(.29, .305, toSea));
  // Wear: scuffs drawn out along the edge where lines and boots run, not
  // blotches; the paint thins before it goes, so the stone shows softly.
  float scuffs = texture2D(uNoise, cP.xz * vec2(.35, 4.) + .5).r;
  float worn = smoothstep(.56, .8, scuffs * .55 + cw.g * .2 + cn.b * .1 + .2 * (1. - smoothstep(0., .06, toSea)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .34, .02) * (.8 + .25 * cn.r) * (1. - .3 * worn), band * (1. - .75 * worn));
  roughnessFactor = mix(roughnessFactor, .26, band * (1. - worn));
  vec2 cdx = dFdx(cP.xz), cdy = dFdy(cP.xz);
  vec2 cq = cP.xz * .45 + .57;
  cq += .35 * vec2(texture2D(uNoise, cP.xz * .23 + .11).g, texture2D(uNoise, cP.xz * .23 + .71).r);
  // Standing water: each block has settled its own way, tilted a little
  // and dished where traffic wore it, so water lies at its low side, in
  // its hollow or along a sunken joint, and a third of the blocks shed it
  // all. Soft, damp margins rather than hard-edged patches.
  float cbx = fract((cP.x + 41.) / 1.25), cbz = clamp(toSea / 1.64, 0., 1.);
  vec3 cbh = fract(sin(blk * vec3(78.233, 39.425, 17.131)) * 43758.5453);
  float dish = (1. - 4. * (cbx - .5) * (cbx - .5)) * (1. - 4. * (cbz - .5) * (cbz - .5));
  float sunk = -dot(vec2(cbx, cbz) - .5, (cbh.xy - .5) * vec2(1.6, 1.2)) + dish * (cbh.z - .3) * 1.2;
  float joint = 1. - smoothstep(0., .04, min(cbx, 1. - cbx));
  float lie = .46 + .45 * sunk + .3 * (texture2D(uNoise, cq).b - .5) + .1 * (texture2D(uNoise, cP.xz * 1.9 + .3).r - .5) + .25 * joint * cbh.y;
  float lieW = fwidth(lie) + .03;
  float cWet = cUp * smoothstep(.15, .5, uWet);
  float pool = smoothstep(.66 - lieW, .66 + lieW, lie) * cWet * step(.32, toSea);
  float damp = smoothstep(.53, .66, lie) * cWet;
  diffuseColor.rgb *= mix(1., .82, damp);
  roughnessFactor = mix(roughnessFactor, roughnessFactor * .75, damp);
  vec2 crp = uRain > 0. ? uRipple(cP.xz, uTime, sqrt(max(dot(cdx, cdx), dot(cdy, cdy)))) * uRain * .2 : vec2(0.);
  diffuseColor.rgb *= mix(1., .62, pool);
  roughnessFactor = mix(roughnessFactor, .07, pool);
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(normalize(vec3(crp.x, 1., crp.y)), 0.)).xyz), pool));
}`;
function copeMaterial(level) {
  const src = level.mats.get('concreteDirty');
  // About 40% darker than the dry stone it replaced.
  const m = new THREE.MeshStandardMaterial({
    name: 'tideway-cope', color: linear(0x8f9290).multiplyScalar(0.6), metalness: 0, roughness: 0.55,
    map: src?.map ?? null, normalMap: src?.normalMap ?? null, roughnessMap: src?.roughnessMap ?? null,
    normalScale: new THREE.Vector2(0.87, 0.87),
  });
  level.mats.applyUnify(m, { grime: 0.39, wet: 1, rmin: 0.26, sat: 0.94, contact: 0.8, streaks: 0, scanMean: 0.25 });
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', COPE_GLSL + '\n#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|cope';
  level.mats.surfaceOf.set(m, 'concrete');
  return m;
}

function berth(d, put) {
  // Granite cope in 1.25 m blocks from the railing line to the sea edge,
  // its top 20 mm proud of the deck, with a steel angle nosing on the
  // edge and dark sealant in the joints.
  const z0 = -25.66, z1 = edgeZ, cw = z0 - z1, blocks = [];
  for (let x = -ledge.x; x < ledge.x - 0.01; x += 1.25) {
    const len = Math.min(1.25, ledge.x - x) - 0.008;
    blocks.push(new THREE.BoxGeometry(len, copeTop + 0.62, cw).translate(x + len / 2 + 0.004, (copeTop - 0.62) / 2, (z0 + z1) / 2));
    d.box(x, copeTop - 0.002, (z0 + z1) / 2, 0.008, 0.006, cw, 0x1c1f20, 'stone');
  }
  d.level.mesh(copeMaterial(d.level), mergeGeometries(blocks), { worldUV: 2.35, cast: false });
  // The steel nosing is painted with the edge band.
  d.box(0, copeTop + 0.005, z1 + 0.05, 2 * ledge.x, 0.01, 0.1, 0xc99a1e, 'paint');
  d.box(0, copeTop - 0.06, z1 - 0.005, 2 * ledge.x, 0.16, 0.01, 0xb8901f, 'paint');
  for (let x = -40; x <= 40; x += 0.8) d.box(x, copeTop - 0.06, z1 - 0.011, 0.04 + 0.05 * hash(Math.round(x * 5), 8), 0.14, 0.002, 0x5a2a14, 'metal');
  // Quay wall below with the tidal stain, weed line and wet sheen.
  d.add(sheet(82, 6, (u, v, out) => {
    out[0] = lerp(ledge.x, -ledge.x, u); out[1] = [-3.4, -1.6, -1.25, -0.95, -0.78, -0.68, -0.62][Math.round(v * 6)]; out[2] = ledge.z1;
  }, ([x, y], c, i) => {
    const streak = 0.85 + 0.3 * hash(i, 77);
    c.setRGB(0.32, 0.33, 0.32).multiplyScalar(streak * (y > -0.7 ? 1 : y > -0.97 ? 0.6 : 0.3));
    if (y < -0.75 && y > -1.3) c.lerp(linear(0x1c2617), 0.6);
  }), 0xffffff, 'stone');
  // D-fenders along the face between the ladders and the cone fenders.
  const dShape = new THREE.Shape();
  dShape.moveTo(0, -0.12); dShape.lineTo(0.06, -0.12); dShape.absarc(0.06, 0, 0.12, -halfPi, halfPi, false); dShape.lineTo(0, 0.12); dShape.lineTo(0, -0.12);
  const cuts = [...ladders.map(x => [x, 0.7]), ...coneFenders.map(x => [x, 1.0])].sort((a, b) => a[0] - b[0]);
  const runs = [-ledge.x + 0.6, ...cuts.flatMap(([x, h]) => [x - h, x + h]), ledge.x - 0.6];
  for (let k = 0; k < runs.length; k += 2) {
    const [x0, x1] = [runs[k], runs[k + 1]];
    if (x1 - x0 < 1) continue;
    const g = new THREE.ExtrudeGeometry(dShape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 8 });
    g.deleteAttribute('uv');
    d.add(rubberize(g.rotateY(halfPi).translate(x0, -0.34, ledge.z1), -0.46, -0.22), 0xffffff, 'rubber');
  }
  for (const x of ladders) quayLadder(d, x, copeTop, ledge.z1);
  for (const x of coneFenders) coneFender(d, x);
  for (const x of [-36, 0, 36]) pneumaticFender(d, x);
  for (const x of [-8, 8]) yokohamaFender(d, x);
  quayRailing(d);
  // Safety chain on posts along the edge in front of the promenade.
  const posts = [];
  for (let x = -9.6; x <= 9.61; x += 2.4) posts.push(x);
  const clear = x => !dolphins.some(f => Math.abs(f.x - x) < 2.2);
  posts.forEach((x, k) => {
    if (!clear(x)) return;
    chainPost(d, x, copeTop, ledge.z1 + 0.22);
    const next = posts[k + 1];
    if (next !== undefined && clear(next) && !ladders.some(l => l > x && l < next)) {
      chain(d, [x + 0.06, 0.82, ledge.z1 + 0.22], [next - 0.06, 0.82, ledge.z1 + 0.22], 0.25);
      for (const e of [x + 0.03, next - 0.03]) shackle(d, e, 0.83, ledge.z1 + 0.22, halfPi);
    }
  });
  // Lifebuoys, floodlight masts and mooring bollards on the cope.
  // Bollards stand 0.5 m in from the edge on their own base plates.
  for (const x of [-30, -6, 18]) lifebuoyCabinet(d, x, copeTop, -26.62, 0);
  // Berth floods: a galvanised bracket under the cope, a cast housing tipped
  // up at the hull and a toughened-glass lens with its rim.
  for (const x of hullFloods) {
    const z = ledge.z1;
    d.box(x, -0.22, z - 0.01, 0.34, 0.26, 0.02, 0x8a9194, 'metal');
    for (const k of sides) d.bolt(x + k * 0.13, -0.12, z - 0.02, 0.012, 0x9aa1a5, 0, 0, -1);
    d.box(x, -0.26, z - 0.06, 0.06, 0.08, 0.1, 0x7a8287, 'metal');
    d.box(x, -0.26, z - 0.17, 0.38, 0.22, 0.14, 0x2c3134, 'powder', 0.02, 0, 0.35);
    d.box(x, -0.235, z - 0.24, 0.32, 0.17, 0.012, glow(0xffe6c4, 6), 'light', 0, 0, 0.35);
    d.box(x, -0.237, z - 0.233, 0.36, 0.2, 0.008, 0x3a3f42, 'metal', 0, 0, 0.35);
  }
  for (const x of ledMasts) ledMast(d, x);
  // Each shore bollard records where the eye of its line sits on the stem.
  const shore = { bow: [39.2, copeTop, bollardZ], stern: [-39.4, copeTop, bollardZ], fwd: [30.5, copeTop, bollardZ], aft: [-31.5, copeTop, bollardZ] };
  for (const [x, , z] of Object.values(shore)) teeBollard(d, x, copeTop, z, 1.25, 0, 'black');
  for (const x of quayBollards) teeBollard(d, x, copeTop, bollardZ, 1.1, 0, 'black');
  // A heaving line dropped in a loose coil by the midships bollard and a
  // spare mooring line flaked down in figure-8s by the aft breast bollards.
  ropeCoil(d, 7.4, -26.35, 0.022, 0.27, 6, [6.5, -26.3], 0.7);
  ropeCoil(d, -21, -26.4, 0.03, 0.36, 4, [-20.1, -26.95], 3.05, true);

  // Breasting dolphins: concrete caps on steel piles with a cone fender
  // and a steel frontal panel bearing on the ship's side.
  for (const f of dolphins) {
    d.box(f.x, f.top - 0.55, f.z, 3.2, 1.1, 2.6, 0x8a8f8e, 'stone', 0.05);
    for (const [u, w] of [[-1.15, -0.85], [1.15, -0.85], [-1.15, 0.85], [1.15, 0.85]]) {
      d.rod([f.x + u, f.top - 1.1, f.z + w], [f.x + u, -4, f.z + w], 0.4, 0x2b2622, 'paint', 14);
      // Weed and rust band at the waterline.
      d.rod([f.x + u, -1.35, f.z + w], [f.x + u, -0.55, f.z + w], 0.412, 0x1b2116, 'stone', 14);
    }
    const face = f.z - 1.3;
    const cone = new THREE.LatheGeometry([[0.55, 0], [0.62, 0.04], [0.45, 0.42], [0.38, 0.5], [0.0, 0.5]].map(([r, h]) => new THREE.Vector2(r, h)), 18);
    cone.deleteAttribute('uv');
    d.add(rubberize(cone.rotateX(-halfPi).translate(f.x, 0.9, face), 0.28, 1.52), 0xffffff, 'rubber');
    d.box(f.x, 0.9, face - 0.57, 2.3, 2.0, 0.14, 0x2a2f33, 'paint', 0.02);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) d.box(f.x - 0.75 + i * 0.75, 0.42 + j * 0.95, face - 0.66, 0.62, 0.8, 0.05, 0x1c1e20, 'laminate');
    for (const k of sides) chain(d, [f.x + k * 1.0, f.top - 0.3, face], [f.x + k * 1.05, 1.75, face - 0.52], 0.03, 0.075, galv, true);
    teeBollard(d, f.x + 0.6, f.top, f.z - 0.35, 1.3, halfPi, 'yellow');
    // Catwalk from the ledge: two channel stringers, grating and rails.
    const z0 = ledge.z1 + 0.05, z1 = f.z + 1.3, x = f.x - 0.9;
    for (const k of sides) bar(d, [x + k * 0.45, f.top - 0.12, z0], [x + k * 0.45, f.top - 0.12, z1], 0.08, 0.2, 0x3b4246, 'paint');
    d.box(x, f.top - 0.02, (z0 + z1) / 2, 0.86, 0.03, z0 - z1, 0x50585c, 'metal');
    for (let z = z0 - 0.2; z > z1; z -= 0.3) d.box(x, f.top, z, 0.86, 0.012, 0.02, 0x6b7478, 'metal');
    for (const k of sides) railing(d, [[x + k * 0.45, f.top, z0], [x + k * 0.45, f.top, z1 - 0.9]], 1.05, 0xd8b52c, 1.2, 'paint', true);
    // Landing over the ledge, steps down to it and a trestle underneath.
    d.box(x + 0.28, f.top - 0.02, z0 + 0.45, 1.45, 0.04, 0.95, 0x50585c, 'metal');
    for (let i = 0; i < 6; i++) d.box(x + 1.15 + i * 0.28, f.top - 0.3 - i * 0.29, z0 + 0.55, 0.26, 0.03, 0.8, 0x50585c, 'metal');
    for (const k of sides) bar(d, [x + 0.75, f.top - 0.1, z0 + 0.55 + k * 0.4], [x + 2.6, -0.05, z0 + 0.55 + k * 0.4], 0.06, 0.18, 0x3b4246, 'paint');
    for (const k of sides) bar(d, [x + k * 0.45, f.top - 0.2, z0 - 0.3], [x + k * 0.45, 0, z0 - 0.3], 0.1, 0.1, 0x3b4246, 'paint');
    lifebuoyCabinet(d, f.x - 1.3, f.top, f.z - 0.3, halfPi, true);
  }

  // Mooring lines: polyester ropes from the fairleads to the bollards,
  // with eye splices over the bollards and rat guards near the ship.
  const fair = a => [a, chockY(a), ZC + halfBreadth(a, chockY(a)) + 0.02];
  const onShore = ([x, , z]) => [x, copeTop, z, 1.25];
  const onQuay = x => [x, copeTop, bollardZ, 1.1];
  const lines = [
    [fair(33.2), onShore(shore.bow)],
    [fair(29.4), onShore(shore.fwd)],
    [[21, 2.55, ZC + halfBreadth(21, 2.55) + 0.05], [13.6, 1.8, -30.9, 1.3]],
    [[-25.5, 2.55, ZC + halfBreadth(-25.5, 2.55) + 0.05], [-12.4, 1.8, -30.9, 1.3]],
    [fair(-31.6), onShore(shore.aft)],
    [fair(-35.6), onShore(shore.stern)],
    // Breast lines and springs from the midships chocks.
    [fair(18.5), onQuay(24.5)],
    [fair(7.5), onQuay(6)],
    [fair(-7.5), onQuay(-8.4)],
    [fair(-19.5), onQuay(-24.5)],
    [fair(-19.5), onQuay(-17)],
  ];
  for (const [p, bollard] of lines) {
    // 80 mm polyester lines.
    const at = hawser(d, p, bollard, 0.04);
    // Rat guard 2 m down the line from the chock.
    const total = V(...p).distanceTo(at(1)), t = 2 / total;
    ratGuard(d, at(t), at(t + 0.01).sub(at(t - 0.01)).normalize());
  }

  // The first landing turns ninety degrees so the bellows can seal
  // square against the ship. Both ramps end level with their thresholds.
  const door = shipThreshold, block = TERRACE_SPEC[transferBlock.kind];
  const end = V(-45 + block.P, storeys(block, transferBlock.top)[transferFloor][0], transferBlock.zc);
  const elbow = V(door.x, door.y, end.z), tower = V(-36.6, (door.y + end.y) / 2, end.z);
  landing(d, elbow, 1.25, true);
  landing(d, tower, 1.35, false);
  gangway(d, put, elbow.x - 1.25, tower.x + 1.35, elbow.y, tower.y, end.z);
  gangway(d, put, tower.x - 1.35, end.x, tower.y, end.y, end.z);
  // Trestle under the fixed landing and a telescoping pedestal under
  // the ship end so the ramp can follow the tide.
  d.rod([elbow.x, -3.5, end.z], [elbow.x, 4.4, end.z], 0.49, 0x444a4e, 'paint', 12);
  d.rod([elbow.x, 4.35, end.z], [elbow.x, elbow.y - 0.25, end.z], 0.38, zinc, 'metal', 12);
  d.box(elbow.x, elbow.y - 0.23, end.z, 1.65, 0.14, 1.65, 0x4a5356, 'paint');
  for (const u of sides) for (const w of sides) {
    d.rod([tower.x + u * 1.1, tower.y - 0.16, end.z + w * 1.1], [tower.x + u * 1.1, -3.5, end.z + w * 1.1], 0.17, 0x4a5356, 'paint', 10);
  }
  for (let y = -0.6; y < 6; y += 2.2) {
    for (const k of sides) {
      bar(d, [tower.x - 1.1, y, tower.z + k * 1.1], [tower.x + 1.1, y + 2.1, tower.z + k * 1.1], 0.08, 0.08, 0x4a5356, 'paint');
      bar(d, [tower.x + k * 1.1, y, tower.z - 1.1], [tower.x + k * 1.1, y + 2.1, tower.z + 1.1], 0.08, 0.08, 0x4a5356, 'paint');
    }
  }
  // A full sleeve between the folded weather seals at the ship's door.
  const gap = elbow.z - 1.25 - door.z;
  d.box(door.x, door.y + 1.15, door.z + gap / 2, 1.82, 2.5, gap, 0x33383b, 'rubber');
  for (let k = 0; k < 8; k++) {
    d.box(door.x, door.y + 1.15, door.z + (k + 0.5) * gap / 8, 1.96, 2.62, 0.064, 0x1b1d20, 'rubber');
  }
}

function landing(d, p, r, turns) {
  const { x, y, z } = p;
  d.box(x, y - 0.08, z, r * 2, 0.16, r * 2, deckGrey, 'paint');
  d.box(x, y + 2.61, z, r * 2, 0.18, r * 2, 0x929fa0, 'enamel');
  d.box(x, y + 1.26, z + r - 0.07, r * 2, 2.52, 0.14, 0xb5bbbb, 'enamel');
  if (turns) {
    // End wall and two returns, leaving the ship's doorway clear.
    d.box(x + r - 0.07, y + 1.26, z - 0.07, 0.14, 2.52, 2 * r - 0.14, 0xb5bbbb, 'enamel');
    d.box(x, y + 2.43, z - r + 0.07, 1.6, 0.18, 0.14, 0xb5bbbb, 'enamel');
    for (const s of sides) {
      const a = s < 0 ? -r : 0.8, b = s < 0 ? -0.8 : r - 0.14;
      d.box(x + (a + b) / 2, y + 1.26, z - r + 0.07, b - a, 2.52, 0.14, 0xb5bbbb, 'enamel');
    }
  } else {
    d.box(x, y + 1.26, z - r + 0.07, r * 2, 2.52, 0.14, 0xb5bbbb, 'enamel');
    // The fixed landing is 400 mm wider than the ramps. Close the
    // return at each jamb against the end of the adjacent mullion.
    for (const u of sides) for (const v of sides)
      d.box(x + u * (r - 0.055), y + 1.26, z + v * (r - 0.19), 0.11, 2.52, 0.1, 0x67747a, 'powder');
  }
  // Drip edges and the vertical laps of the cladding.
  d.box(x, y + 2.54, z + r + 0.02, 2 * r, 0.08, 0.04, galv, 'metal');
  for (const u of [-r + 0.05, 0, r - 0.05]) {
    d.box(x + u, y + 1.25, z + r + 0.012, 0.045, 2.5, 0.024, galv, 'metal');
  }
}

// The lamps are on the ceiling. Looking up through a wet pane, the rail
// moves past the lit rear lining and only a narrow diffuser can clip white.
function gangway(d, put, x0, x1, y0, y1, z) {
  const length = x0 - x1, n = Math.round(length / 1.4), bay = length / n;
  const slope = (y1 - y0) / (x1 - x0);
  const world = new THREE.Matrix4().makeShear(slope, 0, 0, 0, 0, 0).setPosition(x0, y0, z);
  const at = (u, y, o) => V(-u, y, o).applyMatrix4(world);
  const box = (u, y, o, w, h, depth, color, kind = 'enamel') =>
    d.box(-u, y, o, w, h, depth, color, kind).applyMatrix4(world);
  const mid = length / 2;
  box(mid, -0.08, 0, length, 0.16, 2.3, deckGrey, 'paint');
  box(mid, 2.56, 0, length, 0.16, 2.45, 0xb4baba);
  box(mid, 1.24, -1.08, length, 2.48, 0.14, 0xc9cfcf);
  box(mid, 0.45, 1.08, length, 0.9, 0.14, 0xc9cfcf);
  box(mid, 2.29, 1.08, length, 0.38, 0.14, 0xc9cfcf);
  for (const y of [0.91, 2.09]) box(mid, y, 1.16, length, 0.09, 0.04, 0x67747a, 'powder');
  for (const s of sides) {
    d.rod(at(0.02, 1.09, s * 0.91), at(length - 0.02, 1.09, s * 0.91), 0.022, 0xd8ad45, 'powder', 6);
    // Alternating braces carry each window bay down to a lower chord.
    box(mid, -0.76, s, length, 0.12, 0.1, 0x50595c, 'paint');
    // End posts tie the projecting half bay back to the floor beam.
    const post = 0.086;
    for (const u of [post / 2, length - post / 2])
      box(u, -0.43, s, post, 0.54, 0.092, 0x50595c, 'paint');
    for (let i = 0; i < 2 * n; i++) {
      // Plumb cuts meet at the nodes. Cut the first and last members
      // back to the inside faces of the posts along the same rake.
      const rise = (i % 2 ? -1.2 : 1.2) / bay, rake = slope + rise;
      const cut = i === 0 ? post : i === 2 * n - 1 ? -post : 0;
      const centre = at(((i + 0.5) * bay + cut) / 2, -0.44 - rise * cut / 2, s);
      const m = new THREE.Matrix4().makeShear(rake, 0, 0, 0, 0, 0).setPosition(centre);
      d.box(0, 0, 0, bay / 2 - Math.abs(cut), 0.066 * Math.hypot(1, rake), 0.066, 0x50595c, 'paint').applyMatrix4(m);
    }
  }
  for (let i = 0; i <= n; i++) {
    const u = i * bay + (i === 0 ? 0.065 : i === n ? -0.065 : 0);
    box(u, 1.5, 1.08, 0.13, 1.2, 0.14, 0x748187);
    for (const s of sides) box(u, 1.06, s * 0.96, 0.03, 0.042, 0.108, 0x656e73, 'powder');
    if (i === n) continue;
    const c = (i + 0.5) * bay, centre = at(c, 1.5, 1.072);
    // The rolled pane shifts sideways by up to 41 mm at its corners.
    // Leave 18 mm each side of the joint behind the 130 mm upright.
    put('drizzle', centre.x, centre.y, centre.z, bay - 0.036, 1.21, 0, { roll: Math.atan(slope), mirror: !!(i % 2) });
    if (i % 2 === 0) {
      box(c, 2.45, 0, 1.14, 0.06, 0.2, 0x60696c, 'powder');
      const diffuser = new THREE.PlaneGeometry(1.08, 0.15).rotateX(halfPi).translate(-c, 2.416, 0);
      d.add(diffuser.applyMatrix4(world), glow(0xffefdc, 4), 'light');
    }
  }
}

// ---------------------------------------------------------------- quay inside

// Shore service pillar, in the gangway cabinets' dark grey powder coat:
// a concrete plinth with a hazard-striped kick, a hinged front door with
// its lock and rubber gasket, a warning label, vent louvres, two shore
// power sockets under spring covers on the seaward side, a water outlet,
// a status lamp, and grime splashed up the foot. It fills the old
// bollard's collision proxy (0.43 x 1.1 m) exactly.
function servicePillar(d, x, z, id) {
  const w = 0.43, h = 1.1, face = z + w / 2, grey = 0x46525a;
  d.box(x, 0.04, z, w + 0.02, 0.08, w + 0.02, 0x77797a, 'stone', 0.008);
  for (const n of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]) {
    const off = w / 2 + 0.0115, ux = n[2], uz = -n[0];
    hazardStripes(d, off * 2, 0.07, (u, v) => [
      x + n[0] * off + ux * (u - off), 0.005 + v, z + n[2] * off + uz * (u - off),
    ], n, 0.08, 0xd8ab22);
  }
  d.box(x, 0.08 + (h - 0.12) / 2, z, w, h - 0.12, w, grey, 'powder', 0.008);
  d.box(x, h - 0.02, z, w + 0.03, 0.04, w + 0.03, 0x3a454c, 'powder', 0.01);
  for (const k of sides) for (const j of sides) d.bolt(x + k * 0.2, 0.082, z + j * 0.2, 0.01, 0x8d9497, 0, 1, 0);
  // Front door: a panel 6 mm proud inside a black gasket, two hinges, a
  // quarter-turn lock with a key flap.
  d.box(x, 0.56, face + 0.002, 0.39, 0.86, 0.004, 0x16181a, 'rubber');
  d.box(x, 0.56, face + 0.006, 0.374, 0.844, 0.006, new THREE.Color(grey).multiplyScalar(1.06), 'powder', 0.004);
  for (const y of [0.3, 0.85]) d.rod([x - 0.2, y - 0.04, face + 0.006], [x - 0.2, y + 0.04, face + 0.006], 0.009, 0x8d9497, 'metal', 6);
  d.rod([x + 0.15, 0.62, face + 0.009], [x + 0.15, 0.62, face + 0.022], 0.018, 0xb9c0c3, 'stainless', 12);
  d.box(x + 0.15, 0.62, face + 0.024, 0.008, 0.026, 0.004, 0x1b1c1d, 'metal');
  // Warning label: a yellow triangle, black border and a flash.
  const tri = r => new THREE.ShapeGeometry(new THREE.Shape([0, 1, 2].map(i => new THREE.Vector2(r * Math.sin(i * tau / 3), r * Math.cos(i * tau / 3)))));
  d.add(tri(0.055).translate(x - 0.06, 0.9, face + 0.0095), 0x141414, 'enamel');
  d.add(tri(0.042).translate(x - 0.06, 0.898, face + 0.0098), 0xf2c118, 'enamel');
  const bolt = [[0, 0.026], [0.007, 0.026], [-0.002, 0.005], [0.009, 0.007], [-0.006, -0.018], [-0.002, 0.001], [-0.013, -0.002]];
  const flash = new THREE.Shape(bolt.map(([u, v]) => new THREE.Vector2(u, v)));
  d.add(new THREE.ShapeGeometry(flash).translate(x - 0.06, 0.9, face + 0.0101), 0x141414, 'enamel');
  // Operators number the two runs outwards from the centre of the berth.
  d.box(x + 0.055, 0.9, face + 0.0095, 0.1, 0.05, 0.001, 0xe6e6de, 'enamel');
  letters(d, id, 0.026, 0.005, 0x202528, (u, v) => [x + 0.053 + u, 0.887 + v, face + 0.0106]);
  // Vent louvres low on the door.
  for (let i = 0; i < 5; i++) d.box(x, 0.2 + i * 0.03, face + 0.011, 0.24, 0.008, 0.008, 0x2a3036, 'powder', 0, 0, -0.5);
  // Shore power sockets on the seaward face under hinged covers, and a
  // water outlet with its cap.
  const back = z - w / 2;
  for (const [dx, hex] of [[-0.09, 0xf2c118], [0.09, 0x2e6fd0]]) {
    d.box(x + dx, 0.64, back - 0.006, 0.12, 0.12, 0.012, 0x2a3036, 'powder', 0.01);
    d.rod([x + dx, 0.64, back - 0.01], [x + dx, 0.64, back - 0.034], 0.04, hex, 'enamel', 14);
    d.box(x + dx, 0.69, back - 0.038, 0.09, 0.024, 0.01, hex, 'enamel', 0.004, 0, 0.5);
  }
  d.rod([x, 0.36, back - 0.004], [x, 0.36, back - 0.04], 0.022, 0x9aa1a5, 'metal', 10);
  d.rod([x, 0.36, back - 0.04], [x, 0.36, back - 0.048], 0.028, 0x1f5fb0, 'enamel', 10);
  // The innermost west pillar is isolated. Hang a tag from its lock
  // so the unlit pilot lamp makes sense even in the dark.
  const live = id !== 'W1';
  if (!live) {
    d.rod([x + 0.15, 0.62, face + 0.026], [x + 0.15, 0.57, face + 0.02], 0.002, 0x34302c, 'wire', 4);
    d.box(x + 0.15, 0.53, face + 0.02, 0.072, 0.09, 0.003, 0xa9211f, 'enamel');
    letters(d, 'OFF', 0.018, 0.0035, 0xf5f4ed, (u, v) => [x + 0.148 + u, 0.521 + v, face + 0.022]);
  }
  d.rod([x + 0.12, h - 0.08, face], [x + 0.12, h - 0.08, face + 0.02], 0.022, 0x1d1f20, 'metal', 10);
  d.rod([x + 0.12, h - 0.08, face + 0.02], [x + 0.12, h - 0.08, face + 0.024], 0.016, live ? glow(0x4cff7a, 2.2) : 0x1b2a1e, live ? 'light' : 'glass', 10);
  // Splash grime up the foot of each face.
  for (const n of [[0, 0, 1], [1, 0, 0], [-1, 0, 0]]) {
    const off = w / 2 + (n[2] ? 0.0098 : 0.0065);
    d.box(x + n[0] * off, 0.13, z + n[2] * off, Math.abs(n[2]) * (w - 0.02) + 0.001, 0.1, Math.abs(n[0]) * (w - 0.02) + 0.001, 0x2b2f30, 'powder');
  }
}

function quayInside(d, put) {
  // The old bollard proxies on the quay become shore service pillars; the
  // bollards themselves stand on the cope beyond the railing.
  for (const s of sides) for (const [i, x] of [s * 7, s * 16, s * 23].entries()) servicePillar(d, x, -24.8, (s < 0 ? 'W' : 'E') + (i + 1));
  // Slot drain along the railing foot, flush with the deck.
  d.box(0, 0.008, -25.58, 80, 0.016, 0.16, 0x2a3034, 'metal');
  d.box(0, 0.017, -25.58, 80, 0.004, 0.03, 0x0a0c0d, 'metal');
  for (let x = -39; x < 40; x += 1) d.box(x, 0.0185, -25.58, 0.02, 0.003, 0.16, 0x4a5256, 'metal');
  // Ladder cable tray along the soffit on the sea side, above head height.
  for (const z of [-22.35]) {
    for (const k of sides) d.box(0, 2.52, z + k * 0.15, 19.6, 0.06, 0.012, 0x9aa3a6, 'metal');
    for (let x = -9.6; x <= 9.6; x += 0.3) d.box(x, 2.495, z, 0.025, 0.012, 0.3, 0x9aa3a6, 'metal');
    for (let x = -9; x <= 9; x += 1.5) d.box(x, 2.62, z, 0.03, 0.2, 0.36, 0x6c767a, 'metal');
    for (const [y, c] of [[2.53, 0x1d1f20], [2.545, 0x2a2b2c], [2.54, 0x3b2f22]]) d.rod([-9.6, y, z - 0.08 + (c & 7) * 0.02], [9.6, y, z - 0.08 + (c & 7) * 0.02], 0.018, c, 'laminate', 6);
  }
  arcadeSigns(d);
}

// The covered walk under the gantry is signed as a route: a lit blade
// hung from the deck beams at each end points on to the stairs and the
// pier, and back to the terminal; where it meets the quay edge the gates
// in the railing carry the berth's staff-only plates, so the view out from
// under the deck ends at a marked boundary rather than at the ship.
function arcadeSigns(d) {
  const navy = 0x0f2a3d, ink = glow(0xf3f6f0, 2.2), gold = glow(0xffc23a, 2.4);
  // An arrow in the sign's plane, centred at (u, v), s across, pointing
  // at angle a (0 to the viewer's right, pi/2 up); wound to face out.
  const arrow = (onto, u, v, s, a, color) => {
    const pts = [[-0.5, 0.12], [0.1, 0.12], [0.1, 0.34], [0.5, 0], [0.1, -0.34], [0.1, -0.12], [-0.5, -0.12]]
      .map(([p, q]) => [u + s * (p * Math.cos(a) - q * Math.sin(a)), v + s * (p * Math.sin(a) + q * Math.cos(a))]);
    const pos = [];
    for (const [i, j, k] of [[0, 1, 5], [0, 5, 6], [2, 3, 4]]) {
      const [p, q, r] = [pts[i], pts[j], pts[k]], ccw = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]) > 0;
      for (const e of ccw ? [p, q, r] : [p, r, q]) pos.push(...onto(...e));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    d.add(g, color, 'light');
  };
  for (const s of sides) {
    // Blade signs 1.5 x 0.28 m, their foot 2.3 m up, hung on two rods from
    // the deck beam at x = 6.75, facing people walking along the arcade.
    const x = s * 6.75, z = -20, yb = 2.29, yt = 2.57;
    d.box(x, (yb + yt) / 2, z, 0.05, yt - yb, 1.5, navy, 'powder', 0.008);
    d.box(x, yb + 0.012, z, 0.056, 0.012, 1.5, 0x8c9396, 'metal');
    for (const k of sides) d.rod([x, yt, z + k * 0.6], [x, 2.59, z + k * 0.6], 0.008, 0x8c9396, 'metal', 6);
    for (const f of sides) {
      // f: the face's side in x. u runs to its viewer's right, which is -z
      // for a face toward +x.
      const onto = (u, v) => [x + f * 0.0262, yb + v, z - f * u];
      if (f !== s) {
        // Toward the middle: straight on to the stairs and the pier.
        arrow(onto, -0.56, 0.14, 0.2, halfPi, ink);
        letters(d, 'STAIRS', 0.1, 0.016, ink, (u, v) => onto(u + 0.08, v + 0.15), 'light');
        letters(d, 'PIER 06', 0.065, 0.011, gold, (u, v) => onto(u + 0.08, v + 0.04), 'light');
      } else {
        // Coming back: the terminal lies to the left (+z).
        arrow(onto, -0.56, 0.14, 0.2, Math.PI, ink);
        letters(d, 'TERMINAL', 0.1, 0.016, ink, (u, v) => onto(u + 0.1, v + 0.15), 'light');
        letters(d, 'EXIT', 0.065, 0.011, gold, (u, v) => onto(u + 0.1, v + 0.04), 'light');
      }
    }
  }
  // Staff-only plates on the two gates at the walk's seaward end, sized to
  // be read from the far end of the walk (BS 5499 sets 1 mm of letter per
  // 250 mm of reading distance from about 8 m, so 115 mm capitals): white
  // enamel 1.1 by 0.62 m with a red head carrying STAFF ONLY in white, the
  // no-entry roundel and NO ACCESS in black below. Two galvanised flat bars
  // clamped to the gate posts carry it above the top rail.
  for (const g of [-3, 3]) {
    const z = -25.82, yb = 1.14, w = 1.1, h = 0.62, onto = (u, v, o = 0) => [g + u, yb + v, z + o];
    for (const k of sides) {
      d.box(g + k * 0.6, (0.62 + yb + h - 0.04) / 2, z - 0.015, 0.04, yb + h - 0.66, 0.012, 0x8c9396, 'metal');
      for (const y of [0.72, 0.98]) d.box(g + k * 0.6, y, z - 0.03, 0.07, 0.035, 0.062, 0x7d8588, 'metal');
    }
    d.box(g, yb + h / 2, z, w, h, 0.008, 0xeceee8, 'enamel', 0.006);
    d.box(g, yb + h - 0.135, z + 0.0045, w - 0.03, 0.24, 0.001, 0xb01f1a, 'enamel');
    letters(d, 'STAFF ONLY', 0.115, 0.022, 0xf6f6f2, (u, v) => onto(u, v + h - 0.1925, 0.0052), 'enamel', 0.22);
    d.add(new THREE.CircleGeometry(0.12, 32).translate(g - 0.38, yb + 0.19, z + 0.0048), 0xb01f1a, 'enamel');
    d.box(g - 0.38, yb + 0.19, z + 0.0052, 0.16, 0.042, 0.001, 0xf6f6f2, 'enamel');
    letters(d, 'NO ACCESS', 0.09, 0.018, 0x141618, (u, v) => onto(u + 0.13, v + 0.145, 0.0052), 'enamel', 0.25);
  }
}

// ---------------------------------------------------------------- the far quay and cranes

// Tapering lattice boom: four chords with alternating diagonals on every
// face and solid end frames.
// An open-ended prism between two points: lattice members are seen from
// tens of metres away, so three or four sides and no caps are enough.
function strut(d, a, b, r, color, sides = 3) {
  const axis = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, axis.length(), sides, 1, true);
  g.deleteAttribute('uv');
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, axis.clone().normalize()));
  d.add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color, 'powder');
}
function lattice(d, p, q, w0, w1, color, chordR = 0.07, braceR = 0.035, up = UP) {
  const axis = q.clone().sub(p), len = axis.length();
  axis.normalize();
  const side = V(0, 0, 0).crossVectors(axis, up).normalize(), norm = V(0, 0, 0).crossVectors(side, axis).normalize();
  const corner = (i, t) => {
    const w = lerp(w0, w1, t / len) / 2;
    return p.clone().addScaledVector(axis, t).addScaledVector(side, (i === 1 || i === 2 ? 1 : -1) * w).addScaledVector(norm, (i > 1 ? 1 : -1) * w);
  };
  for (let i = 0; i < 4; i++) strut(d, corner(i, 0), corner(i, len), chordR, color, 4);
  const bays = Math.max(2, Math.round(len / (Math.max(w0, w1) * 1.5)));
  for (let j = 0; j < bays; j++) {
    const t0 = j * len / bays, t1 = (j + 1) * len / bays;
    for (let f = 0; f < 4; f++) {
      const a = f, b = (f + 1) % 4;
      strut(d, corner(j % 2 ? a : b, t0), corner(j % 2 ? b : a, t1), braceR, color);
      strut(d, corner(a, t1), corner(b, t1), braceR * 0.9, color);
    }
  }
  return corner;
}

// Bolted field splice on a box member, at fraction t of its length: a
// 0.9 x 0.6 m cover plate on each face, with 24 bolts (4 x 6, split either
// side of the butt) on the faces the terminal sees. Heads are 3-sided cones.
function splice(d, f, t, w, color) {
  const zc = (t - 0.5) * f.len, heads = [];
  for (const [nx, ny] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    // Faces turned away from the terminal are never seen.
    const n = f.x.clone().multiplyScalar(nx).add(f.y.clone().multiplyScalar(ny));
    if (n.z < -0.1) continue;
    const off = w / 2 + 0.008;
    const g = new THREE.BoxGeometry(nx ? 0.016 : 0.6, ny ? 0.016 : 0.6, 0.9).translate(nx * off, ny * off, zc);
    g.deleteAttribute('uv');
    d.add(g.applyMatrix4(f.m), color, 'powder');
    if (n.z < 0.2) continue;
    for (const u of [-0.21, -0.07, 0.07, 0.21]) for (const v of [-0.36, -0.24, -0.12, 0.12, 0.24, 0.36]) {
      const cone = new THREE.ConeGeometry(0.02, 0.018, 3, 1, true);
      cone.rotateX(nx ? 0 : (ny > 0 ? 0 : Math.PI)).rotateZ(nx ? -nx * halfPi : 0);
      heads.push(cone.translate(nx * (off + 0.017) + (nx ? 0 : u), ny * (off + 0.017) + (ny ? 0 : u), zc + v));
    }
  }
  if (heads.length) {
    const g = mergeGeometries(heads.map(h => (h.deleteAttribute('uv'), h)));
    d.add(g.applyMatrix4(f.m), 0x5a2516, 'powder');
  }
}
// Vertical web stiffeners every 1.2 m on both faces of a box girder.
function stiffeners(d, f, w, h, color) {
  const n = Math.floor(f.len / 1.2);
  for (let k = 1; k <= n; k++) {
    const zc = -f.len / 2 + k * f.len / (n + 1);
    for (const s of sides) {
      if (f.x.z * s < -0.3) continue;
      const g = new THREE.BoxGeometry(0.08, h - 0.04, 0.016).translate(s * (w / 2 + 0.04), 0, zc);
      g.deleteAttribute('uv');
      d.add(g.applyMatrix4(f.m), color, 'powder');
    }
  }
}

// Level-luffing portal crane on rails: portal legs and bogies, slewing
// house with cab, A-frame, lattice jib, ropes, hook block and lights.
function portalCrane(d, x, z, slew, luff, seed) {
  const red = craneRed, grey = craneGrey, y0 = 0.6;
  const rot = (u, w) => [x + u * Math.cos(slew) - w * Math.sin(slew), z + u * Math.sin(slew) + w * Math.cos(slew)];
  const P = (u, y, w) => { const [px, pz] = rot(u, w); return V(px, y, pz); };
  // Portal: four raking legs, top girders, bracing and travelling bogies.
  const feet = [[-4.4, -5.25], [4.4, -5.25], [-4.4, 5.25], [4.4, 5.25]];
  // Box legs and girders are flat painted plate; only the house is clad
  // in profiled sheet.
  for (const [u, w] of feet) {
    const leg = [[x + u, y0 + 0.9, z + w], [x + u * 0.55, 9.2, z + w * 0.5]];
    bar(d, ...leg, 0.8, 0.8, red, 'powder');
    splice(d, barFrame(...leg), (4.6 - y0 - 0.9) / (9.2 - y0 - 0.9), 0.8, red);
    d.box(x + u, y0 + 0.45, z + w, 2.6, 0.7, 0.9, 0x2d3133, 'powder');
    for (const k of sides) d.rod([x + u + k * 0.85, y0 + 0.3, z + w - 0.5], [x + u + k * 0.85, y0 + 0.3, z + w + 0.5], 0.32, 0x1a1c1d, 'metal', 6);
  }
  for (const [a, b] of [[0, 1], [2, 3], [0, 2], [1, 3]]) {
    const [ua, wa] = feet[a], [ub, wb] = feet[b];
    const girder = [[x + ua * 0.55, 9.2, z + wa * 0.5], [x + ub * 0.55, 9.2, z + wb * 0.5]];
    bar(d, ...girder, 0.9, ua === ub ? 0.98 : 1.0, red, 'powder');
    stiffeners(d, barFrame(...girder), 0.9, 1.0, red);
    bar(d, [x + ua * 0.8, 5.4, z + wa * 0.78], [x + ub * 0.8, 5.4, z + wb * 0.78], 0.25, 0.3, red, 'powder');
  }
  lathe(d, x, 9.7, z, [[3.0, 0], [3.0, 0.5], [2.6, 0.6], [0, 0.6]], 0x2d3133, 'powder', 20);
  // Access ladder with hoops up one portal leg.
  const [lu, lw] = feet[0];
  for (const k of sides) d.rod([x + lu + 0.6 + k * 0.2, y0, z + lw - 0.6], [x + lu * 0.55 + 0.6 + k * 0.2, 9.2, z + lw * 0.5 - 0.6], 0.025, grey, 'paint', 4);
  // Slewing house with cab, ribbed cladding and a walkway.
  const hy = 10.3, hc = P(-1.0, hy + 2.1, 0);
  const houseG = new THREE.BoxGeometry(7.4, 4.2, 4.8);
  houseG.deleteAttribute('uv');
  d.add(houseG.rotateY(-slew).translate(hc.x, hc.y, hc.z), grey, 'paint');
  for (let k = -3; k <= 3; k++) for (const s of sides) {
    // Ribs on the side turned from the terminal are never seen.
    if (s * Math.cos(slew) < -0.3) continue;
    const p0 = P(-1.0 + k * 1.1, hy + 2.1, s * 2.43);
    d.box(p0.x, p0.y, p0.z, 0.06, 4.0, 0.06, 0xa9a69b, 'paint', 0, -slew);
  }
  // Shallow 8 degree roof with a 0.3 m overhang all round; the gable
  // infill is part of the same section.
  const local = new THREE.Matrix4().makeRotationY(-slew).setPosition(P(-1.0, hy + 4.2, 0));
  const pitch = Math.tan(8 * Math.PI / 180), ridge = 2.4 * pitch, eave = -0.3 * pitch;
  const roofShape = new THREE.Shape([[-2.4, 0], [2.4, 0], [2.7, eave], [2.7, eave + 0.08], [0, ridge + 0.08], [-2.7, eave + 0.08], [-2.7, eave]].map(([w, y]) => new THREE.Vector2(w, y)));
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 8, bevelEnabled: false });
  roof.deleteAttribute('uv');
  d.add(roof.translate(0, 0, -4).rotateY(halfPi).applyMatrix4(local), 0x8f8c84, 'paint');
  // Rust runs from the eaves and the roof fixings.
  for (let k = 0; k < 6; k++) {
    const u = -4.2 + 6.4 * hash(k, seed * 50 + 3), w = k % 2 ? 2.405 : -2.405, len = 0.8 + 1.6 * hash(k, 7);
    const run = new THREE.PlaneGeometry(0.06 + 0.06 * hash(k, 9), len).rotateY(w > 0 ? 0 : Math.PI).translate(u, 4.2 - len / 2, w);
    d.add(run.applyMatrix4(new THREE.Matrix4().makeRotationY(-slew).setPosition(x, hy, z)), 0x6a3a20, 'paint');
  }
  const louvre = P(-3.8, hy + 2.6, 2.42);
  d.box(louvre.x, louvre.y, louvre.z, 1.6, 1.2, 0.05, 0x343638, 'metal', 0, -slew);
  // Driver's cab: the front glazing rakes out 15 degrees in three panes,
  // with a door and window on the quay side.
  const rake = 2.4 * Math.tan(15 * Math.PI / 180);
  const cabG = new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], [2.0, 0], [2.0 + rake, 2.4], [0, 2.4]].map(([u, y]) => new THREE.Vector2(u, y))), { depth: 1.9, bevelEnabled: false });
  const cabAt = new THREE.Matrix4().makeRotationY(-slew).setPosition(P(2.25, hy + 0.4, 0.65));
  cabG.deleteAttribute('uv');
  d.add(cabG.applyMatrix4(cabAt), grey, 'paint');
  const visor = new THREE.BoxGeometry(2.2 + rake, 0.1, 2.0);
  visor.deleteAttribute('uv');
  d.add(visor.translate(1.0 + rake / 2, 2.45, 0.95).applyMatrix4(cabAt), 0x6c6a64, 'paint');
  const raked = new THREE.Matrix4().makeRotationZ(-15 * Math.PI / 180);
  for (let k = 0; k < 3; k++) {
    const pane = new THREE.PlaneGeometry(0.56, 1.5).rotateY(halfPi).applyMatrix4(raked).translate(2.02 + 0.5 * rake + 0.12 * Math.tan(15 * Math.PI / 180), 1.35, 0.33 + k * 0.62);
    d.add(pane.applyMatrix4(cabAt), glow(0xffcf8f, 1.4 + seed), 'light');
    if (k) d.add(new THREE.BoxGeometry(0.06, 1.6, 0.06).applyMatrix4(raked).translate(2.02 + 0.5 * rake + 0.12 * Math.tan(15 * Math.PI / 180), 1.35, 0.02 + k * 0.62).applyMatrix4(cabAt), 0x202224, 'metal');
  }
  const sideWin = new THREE.PlaneGeometry(0.8, 0.9).translate(1.45, 1.6, 1.905);
  d.add(sideWin.applyMatrix4(cabAt), glow(0xffcf8f, 1.1 + seed), 'light');
  const door = new THREE.PlaneGeometry(0.75, 1.95).translate(0.55, 1.0, 1.904);
  d.add(door.applyMatrix4(cabAt), 0x4a4944, 'paint');
  railing(d, [P(-4.6, hy - 0.05, -2.7), P(-4.6, hy - 0.05, 2.7), P(2.6, hy - 0.05, 2.7)].map(v => [v.x, v.y, v.z]), 1.0, 0xe0b52a, 1.4, 'paint');
  // Counterweight on the tail.
  const cw = P(-5.4, hy + 0.8, 0);
  d.box(cw.x, cw.y, cw.z, 1.8, 2.2, 3.6, red, 'powder', 0, -slew);
  // A yellow warning band across the tail at slewing height.
  const band = P(-6.31, hy + 0.2, 0);
  d.box(band.x, band.y, band.z, 0.02, 0.35, 3.4, 0xe0b52a, 'powder', 0, -slew);
  // A-frame with the luffing sheaves at the apex.
  const apex = P(-2.2, 24.5, 0);
  for (const s of sides) {
    bar(d, P(-4.2, hy + 4.3, s * 2.2), apex.clone().add(V(0, 0, 0)).addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.5), 0.55, 0.55, red, 'powder');
    bar(d, P(1.2, hy + 4.3, s * 2.2), apex.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.5), 0.45, 0.45, red, 'powder');
  }
  d.rod(apex.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), -0.8), apex.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), 0.8), 0.45, 0x2d3133, 'metal', 14);
  // Main jib (lattice) and the jib head with its sheaves.
  const foot = P(2.6, hy + 2.6, 0);
  const jibDir = V(Math.cos(slew) * Math.cos(luff), Math.sin(luff), Math.sin(slew) * Math.cos(luff));
  const head = foot.clone().addScaledVector(jibDir, 27);
  lattice(d, foot, head, 1.5, 0.8, red, 0.075, 0.035);
  const nose = head.clone().addScaledVector(V(Math.cos(slew), 0, Math.sin(slew)), 3.2).setY(head.y - 0.6);
  bar(d, head, nose, 0.7, 0.9, red, 'powder');
  for (const s of sides) d.rod(nose.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.28 - 0.1), nose.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.28 + 0.1), 0.42, 0x2d3133, 'metal', 12);
  // Luffing ropes from the apex to the jib, and the hoist falls.
  const tie = foot.clone().addScaledVector(jibDir, 17);
  for (const s of sides) d.rod(apex.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.35), tie.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.35), 0.03, 0x2a2a2a, 'metal', 4);
  const hookY = nose.y - 6 - 9 * seed;
  for (const s of sides) d.rod(nose.clone().add(V(0, -0.2, 0)).addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.12), V(nose.x, hookY + 1.1, nose.z).addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.12), 0.028, 0x2a2a2a, 'metal', 4);
  lathe(d, nose.x, hookY, nose.z, [[0.1, -0.2], [0.35, 0], [0.42, 0.5], [0.3, 1.1], [0.1, 1.2]], 0xd2a21c, 'paint', 12);
  d.add(new THREE.TorusGeometry(0.22, 0.07, 6, 12, Math.PI * 1.5).rotateY(slew).translate(nose.x, hookY - 0.42, nose.z), 0x2d3133, 'metal');
  // One red obstruction light at the crane's highest point (the jib head
  // when luffed up, else the A-frame), and the jib floodlights.
  // The light itself flashes slowly (flashingLights, from roofs); its
  // lamp housing is a short dark can on a bracket.
  const beacon = nose.y + 0.7 > apex.y + 0.6 ? nose.clone().setY(nose.y + 0.7) : apex.clone().setY(apex.y + 0.6);
  d.rod([beacon.x, beacon.y - 0.75, beacon.z], [beacon.x, beacon.y - 0.25, beacon.z], 0.05, 0x2d3133, 'metal', 6);
  d.rod([beacon.x, beacon.y - 0.3, beacon.z], [beacon.x, beacon.y - 0.18, beacon.z], 0.2, 0x2d3133, 'metal', 10);
  for (const t of [0.35, 0.7]) {
    const p = foot.clone().addScaledVector(jibDir, 27 * t).add(V(0, -0.8, 0));
    d.box(p.x, p.y, p.z, 0.5, 0.18, 0.4, glow(0xfff1cf, 7), 'light', 0, -slew);
  }
  for (const [u, w] of [[-2.3, -2.8], [2.3, 2.8]]) d.box(x + u, 9.9, z + w, 0.45, 0.2, 0.35, glow(0xfff1cf, 6), 'light');
  return [beacon];
}

// ISO 20 ft box: corrugated walls inside a frame of rails, corner posts
// and castings, with the door gear on the end that faces the basin. The
// 0.27 m trapezoid corrugation is shaded in containerMesh, not modelled.
const boxParts = [];
function container(x, y0, z, color, door, seed, hidden = false) {
  const L = 6.058, H = 2.591, W = 2.438, yc = y0 + H / 2, front = z + W / 2;
  const paint = new THREE.Color(color).multiplyScalar(0.9 + 0.2 * hash(seed, 3));
  const frame = paint.clone().multiplyScalar(0.62).getHex(), cast = 0x3a3836;
  const put = (g, c, rib = 0) => {
    hullPart(g, c, boxParts);
    g.setAttribute('aRib', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(rib), 1));
  };
  const box = (w, h, dz, px, py, pz, c, rib) => put(new THREE.BoxGeometry(w, h, dz).translate(px, py, pz), c, rib);
  box(L - 0.1, H - 0.2, W - 0.06, x, yc, z, paint.getHex(), 1);
  // Top and bottom side rails, then the posts and castings on the quay side.
  if (!hidden) box(L - 0.36, 0.16, 0.1, x, y0 + 0.08, front - 0.05, frame);
  if (!hidden) box(L - 0.36, 0.12, 0.1, x, y0 + H - 0.06, front - 0.05, frame);
  if (!hidden) for (const e of sides) {
    const ex = x + e * (L / 2 - 0.089);
    box(0.15, H - 0.236, 0.15, x + e * (L / 2 - 0.08), yc, front - 0.08, frame);
    for (const cy of [y0 + 0.059, y0 + H - 0.059]) box(0.178, 0.118, 0.162, ex, cy, front - 0.081, cast);
  }
  // Door end: header and sill, four lock rods with their cam keepers and
  // handles, and the dark gap between the two leaves.
  const dx = x + door * (L / 2 - 0.05), face = door > 0 ? halfPi : -halfPi;
  const strip = (w, h, py, pz, out, c) => put(new THREE.PlaneGeometry(w, h).rotateY(face).translate(dx + door * out, py, pz), c);
  box(0.1, 0.2, W - 0.3, dx, y0 + H - 0.1, z, frame);
  box(0.1, 0.16, W - 0.3, dx, y0 + 0.08, z, frame);
  strip(0.022, H - 0.36, yc, z, 0.004, 0x151617);
  for (const off of [-0.88, -0.3, 0.3, 0.88]) {
    const rz = z + off * door;
    strip(0.034, H - 0.42, yc, rz, 0.045, 0x8e8f8b);
    for (const ky of [y0 + 0.27, y0 + H - 0.29]) strip(0.08, 0.09, ky, rz, 0.03, 0x4a4b49);
    strip(0.035, 0.36, y0 + 1.05, rz + 0.17 * Math.sign(off) * door, 0.06, 0x8e8f8b);
  }
}
function containerMesh(level) {
  if (!boxParts.length) return;
  const m = new THREE.MeshStandardMaterial({ name: 'tideway-boxes', vertexColors: true, metalness: 0, roughness: 0.55 });
  level.mats.surfaceOf.set(m, 'metal');
  level.mats.applyUnify(m, { grime: 0.25, wet: 0.6, rmin: 0.3, sat: 0.92, contact: 0.5, streaks: 0.45 });
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|tideway-boxes';
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.vertexShader = 'attribute float aRib; varying float vRib; varying vec3 vBoxW, vBoxN;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vRib = aRib; vBoxW = (modelMatrix * vec4(transformed, 1.)).xyz; vBoxN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = 'varying float vRib; varying vec3 vBoxW, vBoxN;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      // Trapezoid corrugation, 0.27 m pitch: 70 mm flats and 65 mm flanks.
      // Side walls rib along x, end walls along z; fades out once a rib is
      // smaller than about two pixels.
      if (vRib > .5 && abs(vBoxN.y) < .5) {
        bool side = abs(vBoxN.z) > .5;
        float u = (side ? vBoxW.x : vBoxW.z) / .27, fw = max(fwidth(u), 1e-4);
        float e = .5 * fw + .015, f = fract(u), g = fract(u - .5);
        float tilt = smoothstep(.26 - e, .26 + e, f) - smoothstep(.5 - e, .5 + e, f)
          - smoothstep(.26 - e, .26 + e, g) + smoothstep(.5 - e, .5 + e, g);
        tilt *= .55 * (1. - smoothstep(.2, .45, fw));
        vec3 dn = side ? vec3(tilt * sign(vBoxN.z), 0., 0.) : vec3(0., 0., tilt * sign(vBoxN.x));
        normal = normalize(normal + mat3(viewMatrix) * dn);
      }`);
  };
  const mesh = new THREE.Mesh(mergeGeometries(boxParts.splice(0)), m);
  mesh.name = 'tideway-boxes';
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.receiveShadow = true;
  level.group.add(mesh);
}

function farQuay(d, lights) {
  // Cargo piers either side of the basin; their faces look back at the terminal.
  for (const s of sides) {
    const x0 = s * 28, x1 = s * 112, xc = (x0 + x1) / 2, w = Math.abs(x1 - x0);
    // The tidal lining owns the front face. Recess the deck and its
    // end return behind it, with the coping bridging the joint.
    d.box(xc, 0.25, -65.05, w, 0.7, 32.9, 0x6f7473, 'stone');
    // Coping with a chamfer, the quay face and its tidal band.
    d.box(xc, 0.55, -48.75, w, 0.3, 0.5, 0x9a9f9e, 'stone', 0.06);
    d.add(sheet(40, 3, (u, v, out) => {
      out[0] = lerp(x0, x1, s > 0 ? u : 1 - u); out[1] = [-3, -1.25, -0.6, 0.4][Math.round(v * 3)]; out[2] = -48.5;
    }, ([, y], c, i) => c.setRGB(0.3, 0.31, 0.3).multiplyScalar((y > -0.65 ? 1 : 0.45) * (0.85 + 0.3 * hash(i, 5)))), 0xffffff, 'stone');
    d.box(s * 28.25, -1.55, -65.05, 0.5, 2.9, 32.9, 0x4c5150, 'stone');
    // Cell fenders with steel panels, and ladders between them.
    for (let k = 0; k < 7; k++) {
      const fx = s * (32 + k * 12);
      const cell = new THREE.LatheGeometry([[0.45, 0], [0.6, 0.05], [0.6, 0.8], [0.45, 0.85]].map(([r, h]) => new THREE.Vector2(r, h)), 14);
      cell.deleteAttribute('uv');
      d.add(rubberize(cell.rotateX(halfPi).translate(fx, -0.4, -48.5), -1, 0.2), 0xffffff, 'rubber');
      d.box(fx, -0.4, -47.55, 1.6, 2.2, 0.16, 0x1e2124, 'paint');
      quayLadder(d, fx + s * 5, 0.7, -48.5, 1, 3.3, true);
      teeBollard(d, fx + s * 2.5, 0.6, -49.2, 1.6, 0, 'black', 1, true);
    }
    // Crane rails, containers and a high-mast floodlight.
    for (const zr of [-50.75, -61.25]) d.box(xc, 0.62, zr, w, 0.05, 0.18, 0x55585a, 'metal');
    // Parked jibs point inland or along the quay, away from the ferry.
    const out = s > 0 ? 0 : Math.PI;
    const slews = [-halfPi + s * 0.3, out + s * 0.15, -halfPi - s * 0.4, out - s * 0.2];
    for (let k = 0; k < 4; k++) {
      for (const p of portalCrane(d, s * (34 + k * 13.5), -56, slews[k], 0.98 + 0.22 * hash(k, s + 7), hash(k, s + 3))) lights.push({ p, color: 0xff2a18, k: 0.5 });
    }
    // City waterfront wall closing the basin between the cargo piers.
    if (s > 0) {
      d.box(0, 0.25, -85, 56, 0.7, 7, 0x6f7473, 'stone');
      d.box(0, 0.55, -81.55, 56, 0.3, 0.5, 0x9a9f9e, 'stone', 0.06);
      d.box(0, -1.2, -81.4, 56, 3.6, 0.3, 0x3e4342, 'stone');
    }
    const palette = [0x2c5f8a, 0xa8321e, 0xd8d6cf, 0x2f6b3a, 0x8a5a22, 0x414a52, 0xb2862a];
    for (let k = 0; k < 14; k++) {
      const cx = s * (36 + (k % 7) * 8.4), cz = -68 - Math.floor(k / 7) * 3.1;
      for (let h = 0; h < 1 + (k * 7 + 3) % 3; h++) {
        const color = palette[(k * 5 + h * 3 + (s > 0 ? 2 : 0)) % palette.length];
        // A back-row box below the top of the stack in front shows only its door.
        const hidden = k >= 7 && h < 1 + ((k - 7) * 7 + 3) % 3;
        container(cx, 0.6 + h * 2.6 + 0.005, cz, color, -s, k * 3 + h, hidden);
      }
    }
    const mx = s * 96, mz = -60;
    lattice(d, V(mx, 0.6, mz), V(mx, 30, mz), 1.8, 0.9, 0x8d9497, 0.09, 0.04, V(1, 0, 0));
    d.box(mx, 30.2, mz, 2.6, 0.3, 2.6, 0x5b6164, 'metal');
    for (let k = 0; k < 6; k++) {
      const a = k * tau / 6;
      d.box(mx + 1.1 * Math.cos(a), 29.8, mz + 1.1 * Math.sin(a), 0.55, 0.35, 0.3, glow(0xffd9a0, 8), 'light', 0, -a);
    }
    lights.push({ p: V(mx, 29.8, mz + 1.1), color: 0xffd9a0, k: 6 });
  }
  // Side quays along the basin under the flanking buildings.
  for (const s of sides) {
    d.box(s * 45.2, -1.2, -37.5, 0.5, 3.6, 22, 0x4c5150, 'stone');
    d.box(s * 45.0, 0.3, -37.5, 0.4, 0.3, 22, 0x9a9f9e, 'stone', 0.05);
    // Vertical rubber strips on the wall, seen only from across the basin.
    for (let z = -29; z > -47; z -= 4) d.add(rubberize(new THREE.BoxGeometry(0.25, 1.5, 0.3).translate(s * 44.83, -0.45, z), -1.2, 0.3), 0xffffff, 'rubber');
  }
}

// ---------------------------------------------------------------- skyline

// Night towers: podiums, setback shafts and crowns, varied in footprint
// and height. `tiers` stack upward; each is [width, depth, height].
export const skyline = (() => {
  const out = [];
  const tower = (x, z, w, dpt, h, seed, kind) => {
    const tiers = [];
    let bw = w, bd = dpt, rest = h, y = 0;
    const steps = h > 34 ? 3 : h > 20 ? 2 : 1;
    for (let k = 0; k < steps; k++) {
      const th = k + 1 === steps ? rest : rest * (0.45 + 0.2 * hash(seed, k));
      tiers.push([x, y + th / 2, z, bw, th, bd]);
      y += th; rest -= th;
      bw *= 0.72 + 0.14 * hash(seed, k + 11); bd *= 0.7 + 0.16 * hash(seed, k + 21);
    }
    out.push({ tiers, top: y, x, z, w: tiers.at(-1)[3], d: tiers.at(-1)[5], seed, kind });
  };
  // Seaward city across the harbour, two rows for depth.
  for (let k = 0; k < 24; k++) {
    const x = -112 + k * 9.6 + 2.4 * hash(k, 1), w = 7 + 6 * hash(k, 2);
    tower(x, -92 - 6 * hash(k, 3), w, 14 + 8 * hash(k, 4), 12 + 26 * hash(k, 5) ** 1.6, k, k % 3 ? 0 : 1);
  }
  for (let k = 0; k < 11; k++) {
    const x = -95 + k * 19 + 6 * hash(k, 31);
    tower(x, -122 - 10 * hash(k, 32), 12 + 8 * hash(k, 33), 14 + 6 * hash(k, 34), 34 + 34 * hash(k, 35), 100 + k, k % 2);
  }
  // City behind the tram street.
  for (let i = -10; i <= 10; i++) {
    const h = 11 + ((30 + i) * 17 % 23), x = i * 10, z = 36 + ((21 + i) * 7 % 11);
    tower(x, z, 8 + 3 * hash(i, 41), 14 + 2 * hash(i, 42), h + 6 * hash(i, 43), 200 + i, i % 3 ? 0 : 1);
  }
  return out;
})();

// Obstruction lights that flash: a 2 s cycle, all in step, on for just
// under half of it with a short rise and fall. The red matches the cranes'.
// Each point is [position, radius, period s, phase 0-1, share of the
// cycle on]: the tower's medium-intensity light flashes about 30 times a
// minute, the cranes' jib-head lights slowly and each in its own time. A
// lamp never quite goes out between flashes: the LED driver's afterglow
// keeps a dim red dot where the light is.
function flashingLights(level, pts) {
  // Each light is a small core and a shell four times its size whose glow
  // falls off to its rim (a soft halo that flashes with it, as the haze
  // round a real obstruction light does). Both add over the night sky and
  // are not fogged out: at 100 m and more through rain these lights still
  // read, where the bloom alone left a pixel.
  const parts = pts.flatMap(([p, r, period, phase, duty]) => [[r, 1], [r * 4, 0.09]].map(([rr, gain]) => {
    const g = new THREE.SphereGeometry(rr, gain < 1 ? 12 : 8, gain < 1 ? 8 : 6).translate(p.x, p.y, p.z);
    g.deleteAttribute('uv');
    g.setAttribute('aFlash', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [1 / period, phase, duty, gain]).flat(), 4));
    return g;
  }));
  const m = new THREE.MeshBasicMaterial({ color: glow(0xff2a18, 7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  m.userData.noUnify = true;
  m.customProgramCacheKey = () => 'tideway-flashing';
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = Materials.unify.uTime;
    sh.vertexShader = 'attribute vec4 aFlash;\nvarying vec4 vFlash;\nvarying float vFlF;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vFlash = aFlash;
      vFlF = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));`);
    sh.fragmentShader = 'uniform float uTime;\nvarying vec4 vFlash;\nvarying float vFlF;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float t = fract(uTime * vFlash.x + vFlash.y), on = smoothstep(0., .06, t) * (1. - smoothstep(vFlash.z - .07, vFlash.z, t));
        float shell = vFlash.w < .99 ? vFlash.w * pow(vFlF, 3.) : 1.;
        diffuseColor.rgb *= shell * (vFlash.w < .99 ? on : .14 + .86 * on); }`);
  };
  const mesh = new THREE.Mesh(mergeGeometries(parts), m);
  mesh.name = 'tideway-flashing-lights';
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 2;
  level.group.add(mesh);
}

function roofs(d, lights) {
  const plant = 0x5a5f61, dark = 0x1e2224;
  // Only the tallest tower across the water carries an aviation mast, its
  // light flashing; the cranes' jib lights are the only other reds. Lower
  // blocks keep their roofs clear of masts (CAA: lights on structures over
  // 150 m or near an aerodrome, not on every block).
  const tallest = new Set([...skyline].sort((a, b) => b.top - a.top).slice(0, 1)), flashing = [];
  for (const b of skyline) {
    const [x, , z, w, , dp] = b.tiers.at(-1), y = b.top, s = b.seed;
    // Parapet upstand under a pale metal coping that catches the light.
    // The long runs cover both corners. Fit each return between them,
    // including the 30 mm overhang on either side of the coping.
    for (const k of sides) {
      const px = x + k * (w / 2 - 0.125), pz = z + k * (dp / 2 - 0.125);
      d.box(x, y + 0.45, pz, w, 0.9, 0.25, dark, 'stone');
      d.box(x, y + 0.92, pz, w + 0.06, 0.06, 0.31, 0x7a8084, 'metal');
      d.box(px, y + 0.45, z, 0.25, 0.9, dp - 0.5, dark, 'stone');
      d.box(px, y + 0.92, z, 0.31, 0.06, dp - 0.56, 0x7a8084, 'metal');
    }
    // A plant room set back on the roof: louvred bands on the faces seen
    // from the harbour and the street, under a flat lid.
    const ph = 3.2 + 1.4 * hash(s, 7), rx = x + w * 0.18, rz = z + dp * 0.2, rw = w * 0.32, rd = dp * 0.32;
    d.box(rx, y + ph / 2, rz, rw, ph, rd, 0x2a2f32, 'metal');
    d.box(rx, y + ph + 0.05, rz, rw + 0.2, 0.1, rd + 0.2, 0x5c6266, 'metal');
    for (const k of [-1, 1]) for (let j = 0; j < 4; j++) {
      d.box(rx, y + 0.7 + j * (ph - 1.2) / 3, rz + k * (rd / 2 + 0.02), rw * 0.82, 0.14, 0.04, 0x4c5357, 'metal');
    }
    // Setback ledges carry a coping too.
    for (const [tx, ty, tz, tw, th, td] of b.tiers.slice(0, -1)) d.box(tx, ty + th / 2 + 0.05, tz, tw + 0.2, 0.1, td + 0.2, 0x6d7478, 'metal');
    // Lift overrun, chillers with fan discs, a water tank on legs. Behind
    // the tram street only the overrun shows above the parapet from below.
    d.box(x + (hash(s, 1) - 0.5) * w * 0.4, y + 1.6, z + (hash(s, 2) - 0.5) * dp * 0.3, 2.6, 3.2, 3.4, 0x2c3134, 'stone');
    const cx = x - w * 0.2, cz = z + dp * 0.18, seaward = z < 0;
    if (seaward) d.box(cx, y + 0.8, cz, 2.2, 1.4, 4.2, plant, 'metal');
    if (seaward) for (let k = 0; k < 3; k++) d.add(new THREE.CircleGeometry(0.55, 8).rotateX(-halfPi).translate(cx, y + 1.52, cz - 1.35 + k * 1.35), 0x15181a, 'metal');
    if (seaward && hash(s, 3) > 0.45) {
      const tx = x + w * 0.22, tz = z - dp * 0.22;
      for (const [u, v] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) d.rod([tx + u, y, tz + v], [tx + u, y + 2.2, tz + v], 0.06, plant, 'metal', 3);
      lathe(d, tx, y + 2.2, tz, [[1.1, 0], [1.1, 2.4], [0.9, 2.7], [0, 2.8]], 0x3c4245, 'metal', 8);
    }
    // The tallest tower's mast on its plant room, with the flashing light.
    // Other tall blocks carry short whip aerials and a dish on the plant
    // room instead: dark, below any sign, and with no red light.
    if (tallest.has(b)) {
      const mx = x + w * 0.3, mz = z + dp * 0.3, mh = 4 + 6 * hash(s, 4), top = V(mx, y + ph + mh + 0.1, mz);
      d.rod([mx, y + ph, mz], [mx, y + ph + mh, mz], 0.08, 0x3a3f42, 'metal', 5, 0.04);
      flashing.push([top, 0.45, 2, 0, 0.42]);
    } else if (y > 26) {
      for (let k = 0; k < 2; k++) {
        const ax = rx + (k - 0.5) * rw * 0.6, az = rz - rd * 0.3;
        d.rod([ax, y + ph + 0.1, az], [ax, y + ph + 1.4 + 0.8 * hash(s, 30 + k), az], 0.03, 0x3a3f42, 'metal', 4, 0.012);
      }
      d.add(new THREE.CircleGeometry(0.45, 10).rotateY(Math.PI * hash(s, 33)).rotateX(-0.25).translate(rx, y + ph + 0.55, rz + rd * 0.3), 0x8a9094, 'metal');
    }
  }
  // The cranes' jib-head lights (farQuay lists them first among the reds).
  lights.filter(l => l.color === 0xff2a18).forEach(({ p }, k) => flashing.push([p, 0.42, 3.1 + 0.4 * hash(k, 5), hash(k, 6), 0.55]));
  flashingLights(d.level, flashing);
  // A few lit names high on towers facing the water, on dark raceways.
  for (const [seed, text, h, hex, k] of [[14, 'MARINA', 1.1, 0x7fefff, 3], [104, 'NORDPORT', 1.2, 0xfff1dc, 2.6], [109, 'KESTREL', 1.1, 0xff3a2a, 3.2], [194, 'ASTORIA', 1.0, 0xffc56a, 3], [197, 'LIDO', 1.2, 0xff4a6a, 3]]) {
    const b = skyline.find(t => t.seed === seed);
    if (!b) continue;
    const [x, , z, , , dp] = b.tiers.at(-1), yb = b.top - 2.1 - h, toWater = z < 0 ? 1 : -1, fz = z + toWater * (dp / 2 + 0.12);
    d.box(x, yb + h / 2, z + toWater * (dp / 2 + 0.05), h * 0.7 * text.length, 0.16, 0.1, 0x16191b, 'metal');
    letters(d, text, h, h * 0.16, glow(hex, k), (u, v) => [x + toWater * u, yb + v, fz], 'light');
    lights.push({ p: V(x, yb + h / 2, fz), color: hex, k: 0.5 });
  }
  quayTerrace(d);
}

// ---------------------------------------------------------------- quayside terrace

// The low blocks either side of the basin: tideway.js puts in their masses
// (x ±52, 14 m deep, 10 m along the quay, tops at 0.54 h). Here they get
// real frontages on the faces seen from the quay and the promenade, after
// Albert Dock, Dundee and Aberdeen harbours: brick warehouses with loading
// doors, a hoist beam and a gable, a 1970s office in precast with ribbon
// windows, flats with balconies and a stair lit on every landing, a glazed
// office, a small hotel and a pair of shops under a slate roof. Each
// frontage stands a different depth proud of its mass, so the terrace
// steps, and the two sides of the basin are different streets. Windows are
// modelled: reveals, sills, frames and glazing bars, dark glass, and about
// a quarter lit by lamps of 2700 to 4000 K, some through curtains, nets or
// blinds, one or two by a television. The lit panes are a mesh of their
// own, out of the lamp bake (they would light the forecourts) and under
// the halo threshold.
const TERRACE_KINDS = { [-1]: ['office', 'warehouse', 'flats', 'glazed', 'gable', 'brick', 'office'],
  [1]: ['gable', 'flats', 'office', 'warehouse', 'shops', 'hotel', 'brick'] };
const terraceBlocks = sides.flatMap(s => Array.from({ length: 7 }, (_, k) => {
  const i = k - 4, h = 11 + ((30 + i) * 17 % 23);
  return { s, i, zc: i * 10, top: h * 0.54, kind: TERRACE_KINDS[s][k] };
}));
// A converted loading bay on the west warehouse serves the gangway.
const transferBlock = terraceBlocks.find(b => b.s < 0 && b.zc === -30);
const transferFloor = 2;
const shipThreshold = V(-27.2, 6.3, ZC + HOUSES[0][2] + BEVEL + 0.016);
// Lamp colours, linear: 2700, 3000, 3500 and 4000 K, an office LED panel
// and a television.
const ROOM = { k27: [1, 0.6, 0.31], k30: [1, 0.7, 0.44], k35: [1, 0.79, 0.59], k40: [1, 0.86, 0.73], led: [0.84, 0.91, 1], tv: [0.3, 0.45, 1] };
// Per kind: ground storey, upper storey, bay, window [w, h, sill], how far
// the frontage stands proud of the mass, the glass's reveal, wall colour,
// glazing bars [up, across], frame colour, the share of rooms lit, who
// uses them and the parapet's height.
const TERRACE_SPEC = {
  warehouse: { g: 3.8, h: 3.3, bay: 2, win: [1.0, 1.75, 0.85], P: 0.55, rv: 0.28, wall: 0x6e3829, bars: [2, 2], frame: 0x24282a, p: 0.27, use: 'home', parapet: 1.0 },
  gable: { g: 3.5, h: 3.2, bay: 2, win: [1.0, 1.65, 0.85], P: 0.45, rv: 0.26, wall: 0x7d4630, bars: [2, 2], frame: 0x1f2a24, p: 0.25, use: 'home' },
  brick: { g: 3.3, h: 2.9, bay: 2, win: [0.95, 1.45, 0.85], P: 0.3, rv: 0.2, wall: 0x9b7a55, bars: [1, 1], frame: 0xd9d8d0, p: 0.3, use: 'home', parapet: 0.7 },
  flats: { g: 3.4, h: 2.95, bay: 2.5, win: [1.5, 1.5, 0.9], P: 0.4, rv: 0.18, wall: 0xb9b6ac, bars: [1, 0], frame: 0x30353a, p: 0.3, use: 'home', parapet: 1.1 },
  office: { g: 3.6, h: 3.45, bay: 1.25, win: [1.13, 1.55, 1.0], P: 0.65, rv: 0.14, wall: 0x9d998e, bars: [0, 0], frame: 0x2c3134, p: 0.13, use: 'work', parapet: 0.6 },
  glazed: { g: 4.2, h: 3.6, bay: 1.25, win: [1.19, 3.0, 0.3], P: 0.9, rv: 0.04, wall: 0x2c3134, bars: [0, 0], frame: 0x2c3134, p: 0.14, use: 'work', parapet: 1.2 },
  hotel: { g: 4.0, h: 3.0, bay: 1.667, win: [1.05, 1.5, 0.8], P: 0.35, rv: 0.2, wall: 0xc4c1b6, bars: [1, 0], frame: 0xd7d7d0, p: 0.42, use: 'home', parapet: 0.9 },
  shops: { g: 3.9, h: 2.9, bay: 2.5, win: [1.1, 1.4, 0.85], P: 0.25, rv: 0.18, wall: 0x6a3a2c, bars: [1, 1], frame: 0xdcdcd4, p: 0.32, use: 'home' },
};

// Floors from the ground storey up to a band under the roof.
function storeys(S, top, band = 0.5) {
  const n = Math.max(1, Math.floor((top - S.g - band) / S.h + 0.35)), h = (top - S.g - band) / n, out = [[0, S.g]];
  for (let k = 0; k < n; k++) out.push([S.g + k * h, S.g + (k + 1) * h]);
  out.push([top - band, top]);
  return out;
}

function quayTerrace(d) {
  const glowParts = [];
  let seed = 11;
  const rnd = k => hash(seed, k);
  // One face: the mass's face at `plane` on `axis` ('x' or 'z') facing `n`
  // along it; u runs along the other axis, o metres out from the mass.
  const kit = F => {
    const box = (u0, u1, y0, y1, o0, o1, color, kind = 'stone') => {
      if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
      const c = F.plane + F.n * (o0 + o1) / 2, t = Math.abs(o1 - o0), um = (u0 + u1) / 2, uw = u1 - u0;
      if (F.axis === 'x') d.box(c, (y0 + y1) / 2, um, t, y1 - y0, uw, color, kind);
      else d.box(um, (y0 + y1) / 2, c, uw, y1 - y0, t, color, kind);
    };
    // A quad facing out; its uv runs left to right and up as seen.
    const quad = (u0, u1, y0, y1, o, seg = 1) => {
      const g = new THREE.PlaneGeometry(Math.abs(u1 - u0), y1 - y0, seg, seg);
      g.rotateY(F.axis === 'x' ? F.n * halfPi : F.n > 0 ? 0 : Math.PI);
      const c = F.plane + F.n * o, um = (u0 + u1) / 2, ym = (y0 + y1) / 2;
      return F.axis === 'x' ? g.translate(c, ym, um) : g.translate(um, ym, c);
    };
    const at = (u, y, o) => F.axis === 'x' ? [F.plane + F.n * o, y, u] : [u, y, F.plane + F.n * o];
    // A sloping member from (ua, ya) to (ub, yb) in the face, o0 to o1 out.
    const rake = (ua, ya, ub, yb, o0, o1, w, color, kind = 'metal') => {
      const L = Math.hypot(ub - ua, yb - ya), c = F.plane + F.n * (o0 + o1) / 2, t = Math.abs(o1 - o0);
      // Cut both ends plumb so the two rake stones meet at the ridge.
      const width = Math.abs(ub - ua), slope = (yb - ya) / (ub - ua);
      const g = new THREE.BoxGeometry(width, w * L / width, t);
      g.deleteAttribute('uv');
      g.applyMatrix4(new THREE.Matrix4().makeShear(slope, 0, 0, 0, 0, 0));
      const um = (ua + ub) / 2, ym = (ya + yb) / 2;
      if (F.axis === 'x') g.rotateY(-halfPi).translate(c, ym, um);
      else g.translate(um, ym, c);
      d.add(g, color, kind);
    };
    return { F, box, quad, at, rake };
  };
  // Two triangles over four points, wound so the normal passes `want`.
  const facing = (q, want) => {
    const g = new THREE.BufferGeometry(), n = new THREE.Vector3();
    for (const order of [[0, 1, 2, 0, 2, 3], [0, 2, 1, 0, 3, 2]]) {
      g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap(i => q[i]), 3));
      g.computeVertexNormals();
      if (want(n.fromBufferAttribute(g.attributes.normal, 0))) break;
    }
    return g;
  };
  const glowPane = (g, f) => {
    const uv = g.attributes.uv, col = [];
    for (let i = 0; i < uv.count; i++) col.push(...f(uv.getX(i), uv.getY(i)));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    glowParts.push(g);
  };
  const tint = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  // One window, u0..u1 by y0..y1, its glass o out from the mass. Either
  // dark glass (now and then a curtain drawn), or a room: lit from the
  // ceiling or by a lamp in one corner, sometimes through curtains drawn
  // to the sides, nets, a blind let part way down, or the blue of a set.
  const win = (K, u0, u1, y0, y1, o, S, { on, lamp, bars = S.bars, frame = S.frame } = {}) => {
    seed++;
    const lit = on ?? rnd(1) < S.p;
    if (!lit) {
      d.add(K.quad(u0, u1, y0, y1, o), new THREE.Color(0x0b0f13).multiplyScalar(0.8 + 0.5 * rnd(2)), 'glass');
      if (S.use === 'home' && rnd(3) < 0.2) {
        const c = [0x5b4c3d, 0x414d50, 0x685d4e, 0x4c322c][Math.floor(rnd(4) * 4)];
        for (const k of sides) {
          const w = (u1 - u0) * (0.2 + 0.2 * rnd(5 + k));
          d.add(K.quad(k < 0 ? u0 : u1 - w, k < 0 ? u0 + w : u1, y0, y1, o + 0.003), c, 'powder');
        }
      }
    } else {
      const work = S.use === 'work', pick = rnd(6);
      const c = lamp ?? (work ? (pick < 0.55 ? ROOM.led : pick < 0.85 ? ROOM.k40 : ROOM.k35)
        : pick < 0.45 ? ROOM.k27 : pick < 0.75 ? ROOM.k30 : pick < 0.87 ? ROOM.k35 : pick < 0.93 ? ROOM.k40 : ROOM.tv);
      const tv = c === ROOM.tv, b = tv ? 0.22 + 0.12 * rnd(7) : (work ? 0.45 : 0.22) + (work ? 0.3 : 0.48) * rnd(7);
      const corner = !work && !tv && !on && rnd(8) < 0.45, cx = rnd(9) < 0.5 ? 0.18 : 0.82;
      glowPane(K.quad(u0, u1, y0, y1, o, 2), (qx, qy) => tint(c, b * (corner
        ? 0.3 + 0.8 * Math.exp(-3.5 * ((qx - cx) ** 2 + (qy - 0.2) ** 2))
        : tv ? 0.7 + 0.3 * qy : 0.5 + 0.5 * qy * qy)));
      const cover = on ? 1 : rnd(10);
      if (!work && !tv && cover < 0.3) {
        // Curtains drawn to the sides, lit through in their own colour.
        const cloth = [[0.8, 0.25, 0.16], [0.85, 0.64, 0.3], [0.3, 0.55, 0.55], [0.9, 0.84, 0.7]][Math.floor(rnd(11) * 4)];
        for (const k of sides) {
          const w = (u1 - u0) * (0.16 + 0.22 * rnd(12 + k));
          glowPane(K.quad(k < 0 ? u0 : u1 - w, k < 0 ? u0 + w : u1, y0, y1, o + 0.004), () => tint(cloth, b * 0.42 * c[1]));
        }
      } else if (!work && !tv && cover < 0.5) {
        // Nets across the whole pane.
        glowPane(K.quad(u0, u1, y0, y1, o + 0.004), (qx, qy) => tint([0.95, 0.9, 0.8], b * (0.42 + 0.18 * qy) * c[1]));
      } else if (cover < (work ? 0.35 : 0.62)) {
        // A blind let part way down.
        const y = y1 - (y1 - y0) * (0.2 + 0.55 * rnd(14));
        glowPane(K.quad(u0, u1, y, y1, o + 0.004), () => tint(work ? [0.8, 0.82, 0.8] : [0.9, 0.8, 0.62], b * 0.5 * c[1]));
      }
    }
    // Glazing bars, just proud of the glass.
    const [nu, nv] = bars;
    for (let k = 1; k <= nu; k++) {
      const u = lerp(u0, u1, k / (nu + 1));
      K.box(u - 0.022, u + 0.022, y0, y1, o, o + 0.03, frame, 'powder');
    }
    for (let k = 1; k <= nv; k++) {
      const y = lerp(y0, y1, k / (nv + 1));
      panelRuns(u0, u1, nu + 1, 0.044, 0, (a, b) => {
        K.box(a, b, y - 0.022, y + 0.022, o, o + 0.03, frame, 'powder');
      });
    }
  };

  // A wall of punched windows: floors [y0, y1], bays across u0..u1. Piers
  // run floor to floor; each opening has the wall under and over it.
  // `open(b, f, uc, fy0, fy1)` may fill a bay itself and return the
  // opening it made, [a, e, y0, y1].
  const punched = (K, S, u0, u1, floors, { bays, open } = {}) => {
    const n = bays ?? Math.max(1, Math.round((u1 - u0) / S.bay)), bw = (u1 - u0) / n;
    const [ww, wh, sill] = S.win, P = S.P, o = P - S.rv;
    floors.forEach(([fy0, fy1], f) => {
      let prev = u0;
      for (let b = 0; b < n; b++) {
        const uc = u0 + (b + 0.5) * bw, own = open?.(b, f, uc, fy0, fy1);
        const wy0 = fy0 + sill, [a, e, y0, y1] = own ?? [uc - ww / 2, uc + ww / 2, wy0, Math.min(fy1 - 0.25, wy0 + wh)];
        K.box(prev, a, fy0, fy1, 0.01, P, S.wall);
        K.box(a, e, fy0, y0, 0.01, P, S.wall);
        K.box(a, e, y1, fy1, 0.01, P, S.wall);
        if (!own) {
          win(K, a, e, y0, y1, o, S);
          if (S.sill) K.box(a - 0.06, e + 0.06, y0 - 0.08, y0, P - 0.02, P + 0.05, S.sill);
        }
        prev = e;
      }
      K.box(prev, u1, fy0, fy1, 0.01, P, S.wall);
    });
  };
  for (const B of terraceBlocks) {
    const { s, zc, top, kind } = B, S = { ...TERRACE_SPEC[kind] };
    seed = 1000 + (s + 1) * 500 + (B.i + 4) * 60;
    S.wall = new THREE.Color(S.wall).multiplyScalar(0.88 + 0.24 * hash(seed, 1));
    S.sill = ['warehouse', 'gable', 'brick', 'shops'].includes(kind) ? 0xb3ab98 : kind === 'hotel' ? 0xa9a69c : null;
    const F = { axis: 'x', plane: s * 45, n: -s }, K = kit(F);
    const u0 = zc - 5, u1 = zc + 5, P = S.P, um = zc;
    const all = storeys(S, top), upper = all.slice(1, -1), [gy0, gy1] = all[0], band = all.at(-1);
    // The louvred crown has a recessed backing. Its blades run from the
    // back of the recess to the drip edge, clear of the end returns.
    K.box(u0, u1, band[0], band[1], 0.01, kind === 'glazed' ? P - 0.2 : P, kind === 'glazed' ? 0x24292c : S.wall);
    if (kind === 'office' || kind === 'glazed') {
      // Ribbon glazing between precast spandrels; on the glazed office the
      // spandrels are dark glass and only the slab edges show.
      const n = 8, bw = 1.25, pre = kind === 'office';
      for (const [fy0, fy1] of upper) {
        const y0 = fy0 + (pre ? 1.0 : 0.35), y1 = fy1 - (pre ? 0.3 : 0.12);
        K.box(u0, u1, fy0, y0, 0.01, P, pre ? S.wall : 0x1b2024, pre ? 'stone' : 'glass');
        K.box(u0, u1, y1, fy1, 0.01, P, pre ? 0x3a3f42 : 0x24292c, pre ? 'stone' : 'metal');
        // Late work: a run of two to four bays lit on some floors, the rest
        // dark but for an odd desk.
        seed += 3;
        const run0 = Math.floor(rnd(31) * 8), runN = rnd(32) < 0.45 ? 2 + Math.floor(rnd(33) * 3) : 0;
        for (let b = 0; b < n; b++) {
          const a = u0 + b * bw, e = b === n - 1 ? u1 - 0.07 : a + bw;
          K.box(a, a + 0.07, y0, y1, 0.01, P + 0.06, S.frame, 'powder');
          win(K, a + 0.07, e, y0, y1, P - S.rv, S, { on: (b >= run0 && b < run0 + runN) || hash(seed, b + 40) < 0.05 });
        }
        K.box(u1 - 0.07, u1, y0, y1, 0.01, P + 0.06, S.frame, 'powder');
      }
      if (!pre) {
        // A crown of louvres over the top floor, lit from within at its foot.
        for (let k = 0; k < 4; k++) K.box(u0, u1, band[0] + 0.08 + k * 0.1, band[0] + 0.12 + k * 0.1, P - 0.2, P + 0.02, 0x3a4044, 'metal');
        glowPane(K.quad(u0, u1, band[0] - 0.035, band[0], P + 0.07), () => [0.5, 0.56, 0.62]);
      }
    } else {
      // Punched walls. The warehouses keep a loading-door bay in the middle
      // (doors on the lower floors, the top one now a flat's window with a
      // rail); the flats put French windows behind balconies on alternate
      // bays, and their stair is lit on every landing in an end bay.
      const loading = kind === 'warehouse' || kind === 'gable', nb = Math.max(1, Math.round(10 / S.bay));
      const stairBay = kind === 'flats' ? (s > 0 ? 0 : nb - 1) : -1;
      punched(K, S, u0, u1, upper, { bays: nb, open: (b, f, uc, fy0, fy1) => {
        if (loading && b === Math.floor(nb / 2)) {
          // Flush threshold into the gangway, with a pair of shut steel
          // doors while the delayed sailing is held.
          if (B === transferBlock && f + 1 === transferFloor) {
            K.box(uc - 0.9, uc + 0.9, fy0, fy0 + 0.012, P - 0.06, P, galv, 'metal');
            for (const side of sides) {
              const centre = uc + side * 0.45;
              K.box(centre - 0.445, centre + 0.445, fy0, fy0 + 2.35, P - 0.11, P - 0.06, 0x43545c, 'powder');
              K.box(centre - 0.15, centre + 0.15, fy0 + 1.2, fy0 + 1.9, P - 0.06, P - 0.044, 0x15252c, 'glass');
            }
            return [uc - 0.9, uc + 0.9, fy0, fy0 + 2.35];
          }
          const a = uc - 0.8, e = uc + 0.8, y0 = fy0 + 0.12, y1 = Math.min(fy1 - 0.3, fy0 + 2.6), o = P - S.rv;
          if (f === upper.length - 1 || hash(seed + f, 90) < 0.3) {
            win(K, a, e, y0, y1, o, S, { bars: [1, 2] });
            K.box(a - 0.05, e + 0.05, y0 + 1.0, y0 + 1.04, P, P + 0.12, 0x1d2022, 'metal');
          } else {
            const timber = [0x26392d, 0x33291f, 0x2b3237][Math.floor(hash(seed + f, 91) * 3)];
            K.box(a, uc - 0.01, y0, y1, o, o + 0.05, timber, 'powder');
            K.box(uc + 0.01, e, y0, y1, o, o + 0.05, timber, 'powder');
            K.box(a, e, (y0 + y1) / 2 - 0.02, (y0 + y1) / 2 + 0.02, o + 0.05, o + 0.07, 0x1a1c1d, 'metal');
          }
          K.box(a - 0.1, e + 0.1, y0 - 0.12, y0, P - 0.02, P + 0.08, S.sill);
          return [a, e, y0, y1];
        }
        if (b === stairBay) {
          // The stair: a tall narrow light on each landing, always lit.
          const a = uc - 0.35, e = uc + 0.35, y0 = fy0 + 1.2, y1 = fy1 - 0.2;
          win(K, a, e, y0, y1, P - S.rv, S, { on: true, lamp: ROOM.k40, bars: [0, 1] });
          return [a, e, y0, y1];
        }
        if (kind === 'flats' && b % 2 === (s > 0 ? 1 : 0)) {
          // French windows onto a balcony: a slab, a frosted glass front
          // under a rail, and glass cheeks.
          const a = uc - 0.75, e = uc + 0.75, y0 = fy0 + 0.05, y1 = Math.min(fy1 - 0.25, fy0 + 2.3);
          win(K, a, e, y0, y1, P - S.rv, S, { bars: [1, 0] });
          const b0 = a - 0.35, b1 = e + 0.35, out = 1.35;
          K.box(b0, b1, fy0 - 0.2, fy0, P, P + out, 0xa9a69c);
          d.add(K.quad(b0 + 0.01, b1 - 0.01, fy0, fy0 + 1.05, P + out - 0.04), 0x56636a, 'glass');
          K.box(b0, b1, fy0 + 1.05, fy0 + 1.09, P + out - 0.07, P + out - 0.01, 0x9aa1a4, 'metal');
          for (const u of [b0, b1]) K.box(u - 0.01, u + 0.01, fy0, fy0 + 1.05, P, P + out - 0.04, 0x56636a, 'glass');
          return [a, e, y0, y1];
        }
        return null;
      } });
    }
    // Ground storey: a pair of shops (one a café still open, one behind its
    // shutter), or a lit entrance under a canopy between dark windows.
    const fascia = gy1 - 0.75;
    if (kind === 'shops') {
      K.box(u0, u1, fascia, gy1, 0.01, P + 0.1, 0x1d2a33, 'powder');
      K.box(u0, u0 + 0.3, gy0, fascia, 0.01, P, S.wall);
      K.box(um - 0.25, um + 0.25, gy0, fascia, 0.01, P, S.wall);
      K.box(u1 - 0.3, u1, gy0, fascia, 0.01, P, S.wall);
      [[u0 + 0.3, um - 0.25], [um + 0.25, u1 - 0.3]].forEach(([a, e], k) => {
        K.box(a, e, gy0, 0.55, 0.01, P - 0.1, 0x2a2d2f);
        K.box(a, e, fascia - 0.1, fascia, 0.01, P - 0.1, 0x1a1c1d, 'metal');
        if (k === (s > 0 ? 0 : 1)) {
          win(K, a, e, 0.55, fascia - 0.1, P - 0.15, S, { on: true, lamp: ROOM.k30, bars: [1, 0], frame: 0x1a1c1d });
          glowPane(K.quad(a + 0.2, e - 0.2, fascia + 0.25, fascia + 0.5, P + 0.105), () => [0.9, 0.62, 0.3]);
        } else {
          K.box(a, e, 0.55, fascia - 0.1, 0.01, P - 0.12, 0x5c6366, 'metal');
          for (let y = 0.7; y < fascia - 0.15; y += 0.1) K.box(a, e, y, y + 0.012, P - 0.12, P - 0.105, 0x3c4245, 'metal');
        }
      });
    } else {
      const door = kind === 'hotel' ? um : s > 0 ? u0 + 1.6 : u1 - 1.6, head = fascia + 0.35;
      const openings = [[door - 0.9, door + 0.9, true], ...[u0 + 0.9, um + 1.2, u1 - 1.0].filter(u => Math.abs(u - door) > 2.2).map(u => [u - 0.7, u + 0.7, false])].sort((p, q) => p[0] - q[0]);
      K.box(u0, u1, head, gy1, 0.01, P, S.wall);
      let prev = u0;
      for (const [a, e, lobby] of openings) {
        K.box(prev, a, gy0, head, 0.01, P, S.wall);
        prev = e;
        if (lobby) {
          win(K, a, e, 0.03, 2.5, P - 0.3, S, { on: true, lamp: ROOM.k35, bars: [1, 0], frame: 0x2a2e31 });
          K.box(a, e, 2.5, head, 0.01, P, S.wall);
          // A canopy over the door with a downlight under it.
          K.box(a - 0.3, e + 0.3, 2.75, 2.85, P, P + 1.1, 0x2c3134, 'metal');
          glowPane(new THREE.PlaneGeometry(0.28, 0.28).rotateX(halfPi).translate(...K.at(door, 2.745, P + 0.55)), () => [1.3, 1.1, 0.85]);
        } else {
          K.box(a, e, gy0, 1.0, 0.01, P, S.wall);
          win(K, a, e, 1.0, fascia, P - S.rv, S);
        }
      }
      K.box(prev, u1, gy0, head, 0.01, P, S.wall);
    }
    // Roofline.
    if (kind === 'gable') {
      // A gable to the quay with a stone coping on its rakes, a hoist beam
      // at the apex, a slate roof back over the mass and a chimney stack.
      const rise = 5 * Math.tan(0.66), apex = top + rise;
      const tri = new THREE.BufferGeometry();
      for (const q of [[K.at(u0, top, P), K.at(u1, top, P), K.at(um, apex, P)], [K.at(u1, top, P), K.at(u0, top, P), K.at(um, apex, P)]]) {
        tri.setAttribute('position', new THREE.Float32BufferAttribute(q.flat(), 3));
        tri.computeVertexNormals();
        if (tri.attributes.normal.getX(0) * F.n > 0) break;
      }
      d.add(tri, S.wall, 'stone');
      for (const ua of [u0 - 0.15, u1 + 0.15]) K.rake(ua, top - 0.1, um, apex + 0.05, P - 0.25, P + 0.08, 0.2, 0xb3ab98, 'stone');
      for (const ue of [u0 - 0.25, u1 + 0.25]) {
        d.add(facing([K.at(ue, top - 0.15, P + 0.05), K.at(um, apex + 0.08, P + 0.05), K.at(um, apex + 0.08, -14), K.at(ue, top - 0.15, -14)], v => v.y > 0), 0x3a3e42, 'stone');
      }
      K.box(um - 0.12, um + 0.12, apex - 1.35, apex - 1.1, P, P + 1.3, 0x2a2622, 'powder');
      d.rod(K.at(um, apex - 1.35, P + 1.15), K.at(um, apex - 2.2, P + 1.15), 0.012, 0x1d1f20, 'metal', 4);
      K.box(u1 - 2.2, u1 - 1.4, top, apex + 1.2, -9, -8.3, S.wall);
      for (const k of [0, 1]) d.rod(K.at(u1 - 2.0 + k * 0.4, apex + 1.2, -8.65), K.at(u1 - 2.0 + k * 0.4, apex + 1.55, -8.65), 0.1, 0x8a4f35, 'stone', 6);
    } else if (kind === 'shops') {
      // A slate roof pitched up from the quay, two dormers and a stack.
      const rise = 3.2, ridge = -4.5;
      d.add(facing([K.at(u0, top, P + 0.3), K.at(u1, top, P + 0.3), K.at(u1, top + rise, ridge), K.at(u0, top + rise, ridge)], v => v.y > 0), 0x34383c, 'stone');
      K.box(u0 - 0.05, u1 + 0.05, top - 0.25, top, P, P + 0.35, 0x1d2022, 'metal');
      for (const uc of [um - 2.6, um + 2.6]) {
        const yb = top + 0.9, oz = P + 0.3 - (0.9 / rise) * (P + 0.3 - ridge);
        K.box(uc - 0.75, uc - 0.5, yb - 0.3, yb + 1.3, oz - 1.6, oz, S.wall);
        K.box(uc + 0.5, uc + 0.75, yb - 0.3, yb + 1.3, oz - 1.6, oz, S.wall);
        K.box(uc - 0.5, uc + 0.5, yb - 0.3, yb, oz - 1.6, oz, S.wall);
        K.box(uc - 0.85, uc + 0.85, yb + 1.3, yb + 1.42, oz - 1.7, oz + 0.1, 0x34383c);
        win(K, uc - 0.5, uc + 0.5, yb, yb + 1.3, oz - 0.08, S);
      }
      K.box(um - 0.4, um + 0.4, top + 1.5, top + rise + 1.0, ridge - 0.4, ridge + 0.4, S.wall);
    } else {
      const ph = S.parapet ?? 0.9;
      K.box(u0, u1, top, top + ph, 0.01, P, kind === 'glazed' ? 0x2c3134 : S.wall);
      K.box(u0, u1, top + ph, top + ph + 0.06, P - 0.4, P + 0.05, 0x7a8084, 'metal');
      // A lift overrun set back on the roof; plant behind louvres on the
      // offices and the hotel; aerials on the tall.
      const back = -3 - 2 * hash(seed, 3), lu = s > 0 ? u0 + 2 + 3 * hash(seed, 4) : u1 - 2 - 3 * hash(seed, 4), lh = 2.8 + 0.6 * hash(seed, 5);
      K.box(lu - 1.2, lu + 1.2, top, top + lh, back - 2.6, back, 0x4c5153);
      K.box(lu - 1.25, lu + 1.25, top + lh, top + lh + 0.15, back - 2.65, back + 0.05, 0x6a7073, 'metal');
      if (kind === 'office' || kind === 'hotel') {
        const pu = um + s * 1.5;
        K.box(pu - 2, pu + 2, top, top + 1.8, -6.5, -2.2, 0x3e4447, 'metal');
        for (let k = 0; k < 6; k++) K.box(pu - 1.9, pu + 1.9, top + 0.25 + k * 0.25, top + 0.29 + k * 0.25, -2.25, -2.17, 0x5d6467, 'metal');
      }
      if (kind === 'flats' || kind === 'brick') {
        d.add(new THREE.CircleGeometry(0.35, 10).rotateY(F.n * halfPi).translate(...K.at(lu + 1.7, top + ph + 0.3, -0.6)), 0x9ba0a2, 'metal');
      }
      if (top > 15) for (let k = 0; k < 2; k++) {
        const au = lu + (k - 0.5) * 1.2;
        d.rod(K.at(au, top + lh, back - 1.3), K.at(au, top + lh + 2 + k, back - 1.3), 0.03, 0x3a3f42, 'metal', 4, 0.012);
      }
      if (kind === 'hotel') letters(d, 'PORTSIDE', 0.58, 0.08, glow(0xffe2b8, 1.25), (u, v) => K.at(um - F.n * u, top + 0.14 + v, P + 0.02), 'light');
    }
    // Where a neighbour is lower, the side shows: a plain return in the
    // same wall with a few windows in its front half.
    for (const k of sides) {
      const nb = terraceBlocks.find(o => o.s === s && o.i === B.i + k);
      const from = !nb ? 0 : nb.top + (nb.kind === 'gable' || nb.kind === 'shops' ? 0.25 : (TERRACE_SPEC[nb.kind].parapet ?? 0.9) + 0.1);
      const cap = top + (kind === 'gable' || kind === 'shops' ? 0 : S.parapet ?? 0.9);
      if (from >= top - 0.5) continue;
      const KS = kit({ axis: 'z', plane: zc + k * 5, n: k });
      const front = s * 45, mid = s * 51, back = s * 59;
      KS.box(Math.min(mid, back), Math.max(mid, back), from, cap, 0.01, 0.2, S.wall);
      const rows = upper.filter(([y0]) => y0 >= from - 0.01), lo = rows.length ? rows[0][0] : cap, hi = rows.length ? rows.at(-1)[1] : cap;
      const [fa, fb] = [Math.min(front, mid), Math.max(front, mid)];
      KS.box(fa, fb, from, lo, 0.01, 0.2, S.wall);
      KS.box(fa, fb, hi, cap, 0.01, 0.2, S.wall);
      if (rows.length) punched(KS, { ...S, P: 0.2, rv: 0.12, bars: [1, 0], win: [Math.min(S.win[0], 1.1), Math.min(S.win[1], 1.5), 0.9] }, fa, fb, rows, { bays: 2 });
    }
  }
  if (glowParts.length) {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true });
    m.userData.noUnify = true;
    m.userData.noBake = true;
    const mesh = new THREE.Mesh(mergeGeometries(glowParts), m);
    mesh.name = 'tideway-terrace-windows';
    mesh.matrixAutoUpdate = false;
    d.level.group.add(mesh);
  }
}

// ---------------------------------------------------------------- glass

// The seaward parapet: grey precast concrete (the warm wall scan read as
// timber). Water sheds off the glass shoe at each post and runs down the
// inner face, and the foot stays wet where the deck drains against it.
export function parapetMaterial(level) {
  const src = level.mats.get('concreteWall'), m = src.clone();
  m.name = 'parapet'; m.color.setHex(0x8f918d); m.roughness = 0.8;
  delete m.userData.unify;
  level.mats.mats.parapet = m; level.mats.surfaceOf.set(m, level.mats.surface(src));
  level.mats.applyUnify(m, { grime: 0.2, wet: 0.9, rmin: 0.4, sat: 0.3, contact: 0.25, streaks: 0.3 });
  const unify = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.customProgramCacheKey = () => key.call(m) + '|tideway-parapet';
  m.onBeforeCompile = (shader, renderer) => {
    unify.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', /* glsl */`
      {
        vec3 pp = vUWP; float face = smoothstep(.5, .9, abs(vUWN.z));
        float post = floor(pp.x * .5 + .5), dx = pp.x - 2. * post;
        float h = fract(sin(post * 12.9898) * 43758.5453);
        // Two soft runs per post that spread as they fall, inside a faint
        // fan of staining, all fading out before the deck.
        float runs = 0.;
        for (int k = 0; k < 2; k++) {
          float off = (k == 0 ? -.07 : .09) + .05 * (h - .5) + .004 * sin(pp.y * 9. + post * 3.1 + float(k));
          float w = .02 + .05 * (.95 - pp.y);
          runs = max(runs, (1. - smoothstep(0., w, abs(dx - off))) * smoothstep(.05, .6, pp.y) * (k == 0 ? 1. : .6 + .4 * h));
        }
        float fan = exp(-dx * dx / .03) * smoothstep(.1, .85, pp.y) * .5;
        runs = max(runs, fan) * face * (1. - smoothstep(.9, 1.02, pp.y));
        float foot = (1. - smoothstep(.09, .15, pp.y + .015 * sin(pp.x * 7.3))) * face;
        float wetK = max(runs, foot);
        diffuseColor.rgb *= 1. - .24 * wetK;
        roughnessFactor = mix(roughnessFactor, .28, wetK * (.5 + .5 * uRain));
      }
      #include <lights_physical_fragment>`);
  };
  return m;
}

// Lit fittings on the promenade side that mirror in the windbreak, as
// segments [x0, y0, z0, x1, y1, z1, radius, radiance]: the gantry's sea
// face LED line and sign bars, the lift crown, the bay door lines, the
// soffit fittings and the waist-height bars on the parapet. A negative
// radiance marks a fitting that faces down, seen only from below it.
const GLASS_Z = -25.85;
const glassLights = [
  [-10.02, 2.68, -22.79, 10.02, 2.68, -22.79, 0.028, 1.5],
  ...sides.map(s => [6 * s - 3.43, 3.96, -22.78, 6 * s + 3.43, 3.96, -22.78, 0.023, 1.5]),
  [-1.3, 5.5, -20.7, 1.3, 5.5, -20.7, 0.06, 1.5],
  ...sides.map(s => [6.19 * s - 2.33, 2.36, -18.45, 6.19 * s + 2.33, 2.36, -18.45, 0.028, 1.5]),
  ...[-9, -4.5, 0, 4.5, 9].map(x => [x, 2.44, -20.77, x, 2.44, -19.23, 0.03, -7]),
  ...Array.from({ length: 11 }, (_, i) => [i * 8 - 40.5, 1.05, -25.675, i * 8 - 39.5, 1.05, -25.675, 0.025, 1.2]),
];

// Rain on glass, shared by the windbreak and the terminal's curtain wall.
// Needs uTime. Rivulets: each 7 cm column may carry a thin wandering stream
// with beads sliding down it. Fades out before it would alias.
const GLASS_RAIN_GLSL = /* glsl */`
  float gHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float rivulets(vec2 p, float footprint) {
    float fade = 1. - smoothstep(.004, .012, footprint);
    if (fade <= 0.) return 0.;
    float col = floor(p.x / .07);
    float h = gHash(vec2(col, 3.1));
    if (h < .55) return 0.;
    float x = p.x - (col + .5) * .07 - .018 * sin(p.y * (3. + 4. * h) + h * 20.) - .008 * sin(p.y * 17. + h * 7.);
    float line = 1. - smoothstep(.0008, .0024, abs(x));
    float bead = fract(p.y * (1.2 + h) + uTime * (.35 + .5 * h) + h * 9.);
    line *= .45 + .9 * smoothstep(.82, .97, bead);
    return line * fade * smoothstep(.62, .75, h + .1 * sin(p.y * .7 + h * 30.));
  }
  // Beads on the outer pane, one per 3 cm cell with most missing. Returns
  // coverage in x and a highlight on the top of each bead in y. A bead
  // shows only while it spans a few pixels; any further off the beads merge
  // into their mean, a faint mist, so they never form a regular dot grid.
  vec2 droplets(vec2 p, float footprint) {
    vec2 c = floor(p / .03), f = fract(p / .03) - .5;
    float r = .1 + .2 * gHash(c + 5.);
    vec2 o = (vec2(gHash(c + 9.), gHash(c + 3.)) - .5) * (.8 - 2. * r);
    vec2 v = (f - o) / r;
    float fw = footprint / .03 / r, near = 1. - smoothstep(.0012, .0035, footprint);
    float bead = (1. - smoothstep(1. - fw, 1. + fw, length(v * vec2(1., .85)))) * step(.62, gHash(c + 17.));
    float hl = bead * smoothstep(.2, .7, -v.y * .8 + v.x * .3) * (1. - smoothstep(.4, 1., length(v + vec2(.2, -.35))));
    return mix(vec2(.035, .003), vec2(bead, hl), near);
  }
`;

// The windbreak: clear laminated glass with fresnel reflection, a faint
// green edge tint, and rain running down it in wandering rivulets. The
// promenade's lit fittings mirror in it as sharp glints.
export function windbreakGlass(level) {
  const m = new THREE.MeshPhysicalMaterial({
    name: 'windbreakGlass', color: 0x1f2c30, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.1,
    depthWrite: false, side: THREE.DoubleSide,
  });
  m.userData.noUnify = true;
  level.mats.surfaceOf.set(m, 'glass');
  m.customProgramCacheKey = () => 'tideway-windbreak';
  m.onBeforeCompile = shader => {
    shader.uniforms.uTime = Materials.unify.uTime;
    shader.uniforms.uRain = Materials.unify.uRain;
    // Each fitting reflected through the glass plane.
    const mirror = ([x0, y0, z0, x1, y1, z1, r, k]) => [new THREE.Vector4(x0, y0, 2 * GLASS_Z - z0, r), new THREE.Vector4(x1, y1, 2 * GLASS_Z - z1, k)];
    shader.uniforms.uGlintA = { value: glassLights.map(l => mirror(l)[0]) };
    shader.uniforms.uGlintB = { value: glassLights.map(l => mirror(l)[1]) };
    shader.vertexShader = 'varying vec3 vGlassWorld;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vGlassWorld = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = /* glsl */`
      varying vec3 vGlassWorld;
      uniform float uTime; uniform float uRain;
      #define GLINTS ${glassLights.length}
      uniform vec4 uGlintA[GLINTS], uGlintB[GLINTS];
      // Mirror images of the promenade fittings. The view ray continues
      // through the glass to the reflected segment; the image is as wide as
      // the fitting, softened by the float glass's slight waviness and by
      // the pixel's own spread so that it never aliases.
      vec3 glints(vec3 eye, vec3 dir, vec3 p, float pixel) {
        vec3 sum = vec3(0.);
        for (int i = 0; i < GLINTS; i++) {
          vec3 a = uGlintA[i].xyz, u = uGlintB[i].xyz - a, w = eye - a;
          float b = dot(dir, u), c = dot(u, u), denom = max(c - b * b, 1e-6);
          float s = clamp((dot(u, w) - b * dot(dir, w)) / denom, 0., 1.);
          vec3 q = a + s * u;
          // The light path from the glass back to the fitting: a downlight
          // is unseen from above, and the gantry deck hides what is under it.
          vec3 real = vec3(q.xy, ${(2 * GLASS_Z).toFixed(2)} - q.z);
          float k = uGlintB[i].w;
          if (k < 0. && p.y > real.y) continue;
          float f = (2.86 - p.y) / (real.y - p.y);
          vec3 x = mix(p, real, f);
          if (f > 0. && f < 1. && abs(x.x) < 10. && x.z > -22.75 && x.z < -17.25) continue;
          float t = max(dot(q - eye, dir), 0.);
          float dist = length(eye + t * dir - q), r = uGlintA[i].w;
          float blur = t * (.002 + pixel);
          float cover = (1. - smoothstep(r - blur, r + blur, dist)) * min(1., r / max(blur, 1e-4));
          sum += cover * abs(k);
        }
        return sum * vec3(.716, .831, 1.);
      }
      ${GLASS_RAIN_GLSL}
      ` + shader.fragmentShader
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
        vec3 gEye = normalize(cameraPosition - vGlassWorld);
        float gFacing = abs(gEye.z);
        // Fresnel (F0 0.04): edge-on glass turns mirror-like. It only
        // takes on a slight green from its edge tint, never an opaque teal.
        float gFres = .04 + .96 * pow(clamp(1. - gFacing, 0., 1.), 5.);
        float gFoot = length(fwidth(vGlassWorld.xy));
        float gWater = rivulets(vGlassWorld.xy, gFoot) * clamp(uRain * 1.5 + .25, 0., 1.);
        // Droplets of 0.5 to 2.5 mm, jittered in two layers of cells, each
        // fading out once it shrinks below the pixel.
        float gDrop = 0.;
        for (int k = 0; k < 2; k++) {
          float cs = k == 0 ? .011 : .0067;
          vec2 q = vGlassWorld.xy / cs + float(k) * 3.7, c = floor(q);
          float h = gHash(c);
          if (h < .6) continue;
          float r = (.0005 + .002 * fract(h * 7.31)) / cs;
          vec2 dv = fract(q) - .5 - (vec2(gHash(c + 1.3), gHash(c + 2.9)) - .5) * max(0., 1. - 2. * r);
          float aa = gFoot / cs / r;
          gDrop = max(gDrop, (1. - smoothstep(1. - aa, 1. + aa, length(dv) / r)) * (1. - smoothstep(.5, 2., aa)));
        }
        // What the glass passes is cut by its reflectance; the reflection
        // itself is added in the emissive pass.
        float gBase = diffuseColor.a;
        diffuseColor.a = clamp(gBase + .35 * gWater + .25 * gDrop + (1. - gBase) * (gFres - .04), 0., .95);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .2, .19), .15 * gFres);
        // Opacity gained edge-on is reflection, not a lit surface: keep the
        // tint's diffuse share at its head-on level, or the lamps would
        // paint the glass solid teal at grazing angles.
        diffuseColor.rgb *= gBase / max(diffuseColor.a, 1e-3);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(.05, .06, .065) * (gWater + .6 * gDrop);
        // The night beyond, as the fog colour, reflected with the Fresnel term.
        #ifdef USE_FOG
          vec3 gEnv = fogColor;
        #else
          vec3 gEnv = vec3(.1, .12, .15);
        #endif
        totalEmissiveRadiance += gEnv * gFres / max(diffuseColor.a, .1);
        // Two glass faces reflect about 8 percent head-on. The blend
        // multiplies by alpha, so divide it back out.
        if (cameraPosition.z > ${GLASS_Z.toFixed(2)}) {
          vec3 gDir = -gEye;
          float gF = .08 + .92 * pow(clamp(1. - gFacing, 0., 1.), 5.);
          vec3 gGlint = glints(cameraPosition, gDir, vGlassWorld, length(fwidth(gDir))) * gF;
          totalEmissiveRadiance += min(gGlint / max(diffuseColor.a, .1), vec3(40.));
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .02, gWater);`);
  };
  return m;
}

// ---------------------------------------------------------------- sea

// Night harbour water is nearly black: what you see is what it reflects.
// Rather than render a mirror camera, the shader traces the reflected ray
// against the ferry's berth side and the fronts of the far towers, and adds
// every fixed lamp as a glint. Wave slopes too fine for a pixel widen the
// glint lobe, so distant lamps smear into the long streaks of a real harbour.
const SEA_GLSL = /* glsl */`
  varying vec3 vSea;
  uniform sampler2D uSeaData; uniform int uSeaLights; uniform int uSeaNear; uniform int uSeaTowers;
  uniform float uTime; uniform float uRain;
  float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec4 seaTexel(int x, int y) { return texelFetch(uSeaData, ivec2(x, y), 0); }

  // The ferry's berth side, stepped like its casing and deck houses, with
  // the funnel standing over deck 8.
  float shipSheer(float a) {
    return 3.6 + 5.9 * smoothstep(9., 27., a) + .45 * smoothstep(27., 39., a) + .4 * (1. - smoothstep(-37., -24., a));
  }
  float shipTop(float a, float y) {
    if (a < -37. + .1 * max(y + 1., 0.) || a > 35. + .42 * max(y + 1., 0.)) return -9.;
    float sheer = shipSheer(a);
    if (a < -32. || a > 24.) return sheer;
    if (a < -28.2 || a > 21.) return max(9.2, sheer);
    if (a > -21.5 && a < -14.9) return 21.1;
    // Aft block, the deck 9 bridge house, the forward lounge and deck 8.
    if (a < -24.) return 12.;
    if (a > 8.6 && a < 17.) return 17.6;
    return a > 19. ? 12. : 14.8;
  }
  // Lamplight falling on the hull's side, so the gap mirrors its lit
  // patches and not a black wall.
  vec3 hullLit(vec3 h) {
    vec3 e = vec3(0.);
    for (int i = 0; i < 48; i++) {
      if (i >= uSeaNear) break;
      vec4 l = seaTexel(i, 0);
      vec3 L = l.xyz - h;
      float d2 = max(dot(L, L), .25);
      e += seaTexel(i, 1).rgb * l.w * max(L.z, 0.) * inversesqrt(d2) / d2;
    }
    return e * 4.;
  }
  vec3 shipSide(vec3 h, float blur) {
    float a = h.x, y = h.y;
    float sheer = shipSheer(a);
    // The floodlit white casing and houses are what the water mirrors most
    // brightly; the navy hull shows where the lamps light it, with the
    // coral livery band under the sheer and the red bottom paint.
    vec3 c = y < -.6 ? vec3(.035, .006, .004) + hullLit(h) * vec3(.8, .2, .15)
      : y < -.25 ? vec3(.003) + hullLit(h) * .3
      : y < sheer - .5 ? vec3(.005, .0055, .006) + hullLit(h) * .8
      : y < sheer - .26 ? vec3(.09, .01, .03) + hullLit(h) * vec3(.9, .15, .35)
      : y < sheer ? vec3(.005, .0055, .006) + hullLit(h) * .8 : vec3(.3, .31, .3);
    // The orange lifeboats hanging over the boat deck's edge.
    float boat = min(min(abs(a + 20.2), abs(a + 11.6)), abs(a + 3.));
    if (boat < 3.4 && y > 9.6 && y < 11.9) c = vec3(.4, .1, .025);
    for (int i = 0; i < 4; i++) {
      vec4 r = seaTexel(i, 2), q = seaTexel(i, 3);
      float j = floor((a - r.z) / r.w + .5);
      if (j < 0. || j >= q.x) continue;
      vec2 off = abs(vec2(a - r.z - j * r.w, y - r.x));
      vec2 m = 1. - smoothstep(vec2(q.z, r.y) - blur, vec2(q.z, r.y) + blur, off);
      c += seaTexel(int(q.y + j), 4).rgb * m.x * m.y;
    }
    return c;
  }
  // The lit office windows, as the facade shader draws them.
  vec3 officeGlow(vec3 f, float blur) {
    vec2 bay = vec2(f.x + f.z, f.y) / vec2(1.08, 2.64);
    vec2 pane = fract(bay), tower = floor(f.xz * .01) * 17.;
    float tenancy = sHash(vec2(floor(bay.x / 5.), floor(bay.y)) + tower);
    float occupied = sHash(floor(bay) + tower);
    float on = min(step(.72, tenancy) * step(.3, occupied) + step(.965, occupied), 1.);
    vec2 open = 1. - smoothstep(vec2(.36, .3) - blur, vec2(.36, .3) + blur, abs(pane - .5));
    vec3 tint = fract(tenancy * 37.) < .7 ? vec3(1., .7, .4) : vec3(.72, .84, 1.);
    return step(3., f.y) * on * open.x * open.y * (.3 + .7 * fract(occupied * 53.)) * (.18 + .5 * pane.y) * tint + vec3(.004);
  }
  // Gradient noise with its analytic derivative: (value, d/dx, d/dy).
  vec3 seaGrad(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
    float ha = 6.2832 * sHash(i), hb = 6.2832 * sHash(i + vec2(1., 0.));
    float hc = 6.2832 * sHash(i + vec2(0., 1.)), hd = 6.2832 * sHash(i + 1.);
    vec2 ga = vec2(cos(ha), sin(ha)), gb = vec2(cos(hb), sin(hb)), gc = vec2(cos(hc), sin(hc)), gd = vec2(cos(hd), sin(hd));
    float va = dot(ga, f), vb = dot(gb, f - vec2(1., 0.)), vc = dot(gc, f - vec2(0., 1.)), vd = dot(gd, f - 1.);
    float k = va - vb - vc + vd;
    return vec3(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k,
      ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va));
  }
  // Wind chop: wave trains from the south-west, each dropped (and its slope
  // variance handed to the glint lobe) once it is shorter than a few pixels.
  vec2 seaChop(vec2 p, float foot, out float lost) {
    vec2 s = vec2(0.);
    lost = 0.;
    // Twelve trains from 2.8 m swell down to 3 cm ripples.
    for (int k = 0; k < 12; k++) {
      float fk = float(k), len = 2.8 * pow(.662, fk), kw = 6.2832 / len;
      float ang = .6 + 1.1 * sin(fk * 2.3);
      vec2 dir = vec2(cos(ang), sin(ang));
      float keep = 1. - smoothstep(.06, .16, foot / len);
      float ph = kw * dot(dir, p) - sqrt(9.81 * kw) * uTime + fk * 1.7;
      float amp = .04 * pow(.88, fk);
      s += dir * cos(ph) * amp * keep;
      lost += amp * amp * .5 * (1. - keep);
    }
    // Wind-roughened facets: every 4 cm cell gets a hashed tilt, plus a
    // finer 2.3 cm set turned across it, together sigma 0.12 per axis. The
    // tilt is the slope of smooth gradient noise, so it has no flat plateaus
    // (which drew lamp glints as outlines) and each lamp breaks into sparks.
    vec2 pd = p + vec2(.11, .05) * uTime;
    const mat2 rA = mat2(.878, .479, -.479, .878), rB = mat2(.174, .985, -.985, .174);
    float keepA = 1. - smoothstep(.3, .7, foot / .04), keepB = 1. - smoothstep(.3, .7, foot / .023);
    if (keepA > 0.) s += (seaGrad(rA * pd / .04).yz * rA) * (.1 / .62) * keepA;
    if (keepB > 0.) s += (seaGrad(rB * pd / .023 + 17.).yz * rB) * (.066 / .62) * keepB;
    lost += .02 * (1. - keepA) + .0088 * (1. - keepB);
    return s;
  }
  // Smooth value noise for the floating scum.
  float seaNoise(vec2 p) {
    vec2 c = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(sHash(c), sHash(c + vec2(1., 0.)), f.x), mix(sHash(c + vec2(0., 1.)), sHash(c + 1.), f.x), f.y);
  }
  // Raindrop rings in two layers of jittered cells, each ring spreading to
  // a quarter of its cell. Rings too fine for the pixel only roughen the
  // water: the share lost is returned for the glint lobe.
  vec2 seaRain(vec2 p, float foot, out float lost) {
    vec2 acc = vec2(0.);
    lost = 0.;
    for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? .12 : .08;
      float fade = 1. - smoothstep(.02, .05, foot / cell);
      lost += .5 * (1. - fade);
      if (fade <= 0.) continue;
      vec2 q = p / cell + float(k) * 7.31, c = floor(q), f = fract(q) - .5;
      float h = sHash(c);
      // Sparse: most cells are between drops at any moment.
      if (sHash(c + floor(uTime * (1.3 + .5 * h) + h * 7.) * 1.37) > .35) continue;
      vec2 dv = f - (vec2(sHash(c + 1.7), sHash(c + 4.3)) - .5) * .4;
      float life = fract(uTime * (1.3 + .5 * h) + h * 7.), d = length(dv);
      float w = (d - life * .25) * 60.;
      acc += dv / max(d, 1e-3) * sin(w) * exp(-w * w * .08) * (1. - life) * (1. - life) * fade;
    }
    return acc * .12;
  }
`;

export function seaMaterial(level, base) {
  const W = 128, data = new Float32Array(W * 6 * 4);
  const texel = (x, y, v) => data.set(v, (y * W + x) * 4);
  const lights = (level.harbourLights ?? []).slice(0, W);
  lights.forEach(({ p, color, k }, i) => {
    const c = linear(color);
    texel(i, 0, [p.x, p.y, p.z, k]);
    texel(i, 1, [c.r, c.g, c.b, 0]);
  });
  let offset = 0;
  shipRows().forEach((r, i) => {
    texel(i, 2, [r.y, r.hh, r.a0, r.pitch]);
    texel(i, 3, [r.lit.length, offset, r.hw, 0]);
    r.lit.forEach((c, j) => c && texel(offset + j, 4, [c.r, c.g, c.b, 1]));
    offset += r.lit.length;
  });
  const fronts = skyline.filter(b => b.z < -80);
  fronts.forEach((b, i) => {
    const [x, , z, w, , dpt] = b.tiers[0];
    texel(i, 5, [x, w / 2, b.top, z + dpt / 2]);
  });
  const table = new THREE.DataTexture(data, W, 6, THREE.RGBAFormat, THREE.FloatType);
  table.needsUpdate = true;

  const m = new THREE.MeshStandardMaterial({ name: 'harbour', color: 0x080d0f, metalness: 0, roughness: 0.15, ...base });
  m.userData.noUnify = true;
  m.customProgramCacheKey = () => 'tideway-sea';
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uTime: Materials.unify.uTime, uRain: Materials.unify.uRain, uSeaData: { value: table },
      uSeaLights: { value: lights.length }, uSeaNear: { value: Math.min(level.harbourNear ?? 0, lights.length) }, uSeaTowers: { value: fronts.length },
    });
    shader.vertexShader = 'varying vec3 vSea;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vSea = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = SEA_GLSL + shader.fragmentShader
      // Roughness is read before the normal, so the chop is evaluated there.
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 sP = vSea, sV = normalize(cameraPosition - vSea);
        float sFoot = length(fwidth(vSea.xz)), sLost, sRainLost;
        // Wind slicks: drifting oily lanes where the chop lies down to a
        // near mirror, between rougher catspaws that smear the lamps long.
        float sSlick = mix(.3, 1.25, smoothstep(.32, .72, seaNoise(sP.xz * vec2(.06, .16) + vec2(uTime * .012, 0.))));
        vec2 sSlope = seaChop(sP.xz, sFoot, sLost) * sSlick + seaRain(sP.xz, sFoot, sRainLost) * uRain;
        sLost *= sSlick * sSlick;
        float sA2 = .0003 + sLost + .003 * uRain * sRainLost;
        roughnessFactor = clamp(.15 + 1.5 * sLost, .15, .32);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 sN = normalize(inverseTransformDirection(normal, viewMatrix) + vec3(-sSlope.x, 0., -sSlope.y));
        normal = normalize((viewMatrix * vec4(sN, 0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Fixed lamps as glints. The ferry hides those beyond it from the
        // water on the quay side. The same lamps light the murky water and
        // the scum of foam and litter the wind packs against the hull and
        // the quay wall, which is what shows the water's edge at night.
        vec3 sLit = vec3(0.), sMurk = vec3(0.);
        for (int i = 0; i < ${W}; i++) {
          if (i >= uSeaLights) break;
          vec4 l = seaTexel(i, 0);
          if (sP.z > -32.5 && l.z < -32.6) {
            vec3 q = mix(sP, l.xyz, (-32.55 - sP.z) / (l.z - sP.z));
            if (q.y < shipTop(q.x, q.y)) continue;
          }
          vec3 L = l.xyz - sP;
          float dist2 = dot(L, L);
          L *= inversesqrt(dist2);
          sLit += seaTexel(i, 1).rgb * l.w * max(L.y, 0.) / dist2;
          // The berth lights also glow in the silty water itself, softly,
          // so the gap reads as lit water rather than a void.
          if (i < uSeaNear) sMurk += seaTexel(i, 1).rgb * l.w * max(L.y, 0.) / (dist2 + 4.);
          vec3 H = normalize(L + sV + vec3(0., 1e-4, 0.));
          float c2 = max(dot(sN, H), 1e-3);
          c2 *= c2;
          float D = exp((c2 - 1.) / (c2 * sA2)) / (3.1416 * sA2 * c2 * c2);
          float F = .02 + .98 * pow(1. - clamp(dot(sV, H), 0., 1.), 5.);
          totalEmissiveRadiance += seaTexel(i, 1).rgb * l.w * 60. * D * F / (4. * max(dot(sN, sV), .05) * dist2);
        }
        // Distance to the hull's parallel body and to the quay wall face.
        float sHullD = sP.x > -29. && sP.x < 24. ? max(-32.55 - sP.z, 0.) + max(sP.z + 32.55, 0.) : 9.;
        float sWallD = abs(sP.x) < 41. ? abs(sP.z + 27.45) : 9.;
        float sD = min(sHullD, sWallD), sScum = 0.;
        if (sD < 2.5) {
          // Ridged, domain-warped noise gives 2 to 6 cm filaments that drift
          // with the surface; a 12 cm rim of foam hugs the wall itself.
          vec2 w = sP.xz * 1.6 + vec2(uTime * .04, 0.);
          w += 1.3 * vec2(seaNoise(w * .7), seaNoise(w * .7 + 5.2)) - .65;
          float fb = .5 * seaNoise(w) + .25 * seaNoise(w * 2.03 + 3.1) + .125 * seaNoise(w * 4.1 + 7.7) + .0625 * seaNoise(w * 8.3 + 1.9);
          float ridge = 1. - abs(2. * fb / .9375 - 1.);
          float fil = mix(smoothstep(.93, .98, ridge), .06, smoothstep(.006, .02, sFoot));
          // Litter gathers in drifts, so the filaments come and go in patches
          // rather than running as one unbroken net.
          fil *= smoothstep(.4, .75, seaNoise(sP.xz * .55 + vec2(3.3, 8.1) + vec2(uTime * .02, 0.)));
          float rim = (1. - smoothstep(.08, .18, sD)) * smoothstep(.25, .55, seaNoise(sP.xz * vec2(4., 9.)));
          sScum = max(fil * exp(-sD / .9), rim);
        }
        // Wave slap: the chop runs up the quay wall and falls back, leaving
        // a line of broken foam that brightens and spreads as each sea comes
        // in along the face, then thins.
        float sSlap = 0.;
        if (sWallD < .6) {
          float surge = .5 + .5 * sin(uTime * 1.7 - sP.x * .9 + 2. * seaNoise(vec2(sP.x * .3, uTime * .2)));
          float reach = .1 + .22 * surge;
          float froth = smoothstep(.25, .7, .7 * seaNoise(sP.xz * vec2(5., 11.) + vec2(0., uTime * .3)) + .3 * seaNoise(sP.xz * 23.));
          sSlap = (1. - smoothstep(reach * .4, reach, sWallD)) * froth * (.45 + .55 * surge);
        }
        // Flotsam: a crumb of polystyrene, a bottle, a clump of weed every
        // few metres along the hull and the wall, drifting with the water.
        float sJunk = 0.;
        vec3 sJunkC = vec3(0.);
        if (sD < 1.8) {
          vec2 jp = (sP.xz + vec2(uTime * .03, 0.)) / .6, jc = floor(jp);
          float jh = sHash(jc + 31.7);
          if (jh > .72) {
            float ja = 6.2832 * sHash(jc + 9.9), kind = fract(jh * 17.);
            vec2 jq = (fract(jp) - .5 - (vec2(sHash(jc + 2.1), sHash(jc + 5.3)) - .5) * .5) * .6;
            jq = mat2(cos(ja), sin(ja), -sin(ja), cos(ja)) * jq;
            vec2 size = kind < .4 ? vec2(.07, .04) : kind < .7 ? vec2(.14, .04) : vec2(.12, .09);
            sJunk = (1. - smoothstep(.75, 1.05 + 20. * sFoot, length(jq / size))) * exp(-sD / 1.2);
            sJunkC = kind < .4 ? vec3(.5, .5, .46) : kind < .7 ? vec3(.1, .17, .1) : vec3(.08, .065, .03);
          }
        }
        // Murky harbour water: silt and the run-off keep it a little lit
        // under the lamps, never a clean black.
        // The flared hull overhangs and shadows the strip of water beside it.
        float sShade = mix(.3, 1., smoothstep(0., 2.4, sHullD));
        vec3 sAlbedo = mix(vec3(.007, .009, .01), vec3(.22, .23, .21), sScum);
        sAlbedo = mix(mix(sAlbedo, sJunkC, sJunk), vec3(.3, .31, .3), sSlap);
        float sCover = max(sScum, max(sJunk, sSlap));
        // What floats on the water catches the berth lights' glow as well
        // as their direct light, so it reads paler than the water round it.
        // It floats out from under the flare, so the hull shades it less.
        totalEmissiveRadiance += sAlbedo * (sLit * 4. + sMurk * 5. * sCover) * mix(sShade, 1., .6 * sCover) + vec3(.62, .7, .72) * sMurk * (1. - sCover) * sShade;
        // Keep the brightest glints inside the half-float bloom chain.
        totalEmissiveRadiance = min(totalEmissiveRadiance, vec3(40.));`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        // What the reflected ray meets: the ferry first, then the towers.
        vec3 sR = reflect(-sV, sN);
        sR.y = max(sR.y, .01);
        if (sR.z < -.01) {
          float t = (-32.55 - sP.z) / sR.z;
          vec3 h = sP + sR * t;
          float top = shipTop(h.x, h.y), soft = .02 + t * (.02 + sqrt(sA2));
          if (sP.z > -32.55 && h.y < top + soft) {
            radiance = mix(radiance, shipSide(h, soft), 1. - smoothstep(top - soft, top + soft, h.y));
            // The hull's image is drawn here: screen reflections only above it.
            ssrK *= smoothstep(top - soft, top + soft, h.y);
          } else {
            float best = 1e5;
            vec3 hit;
            for (int i = 0; i < 64; i++) {
              if (i >= uSeaTowers) break;
              vec4 b = seaTexel(i, 5);
              float s = (b.w - sP.z) / sR.z;
              vec3 g = sP + sR * s;
              if (s > 0. && s < best && abs(g.x - b.x) < b.y && g.y < b.z) { best = s; hit = g; }
            }
            if (best < 1e5) radiance = officeGlow(hit, min(.5, best * (.004 + sqrt(sA2))));
          }
        }
        // Foam and litter are rough: they mirror nothing.
        radiance *= 1. - .85 * sCover;
        ssrK *= 1. - .85 * sCover;`);
  };
  // Screen-space reflections of the quay, its lamps and the ferry's upper
  // works (Ssr.js); the pass ripples the still water itself.
  return ssrSurface(m, { water: true, strength: 1.1 });
}

// ---------------------------------------------------------------- terminal facade
// The hall's harbour wall dressed as a ferry terminal at night, after
// Helsinki's West Terminal 2, Vartahamnen and Portsmouth: a curtain wall lit
// from the concourse over precast concrete, a deep parapet with the name in
// channel letters, plant on the roof and a proper entrance. Visual only:
// below 2.1 m nothing stands more than 0.15 m off the wall face.

// Outer face of the wall, the navy post casings' half width, the clerestory
// band, the soffit under the parapet, the parapet face and its top and ends.
const TW = { face: -10.2, cas: 0.27, sill: 3.56, clr: 3.62, head: 4.78, soffit: 4.82, para: -10.82, top: 6.3, x: 20.66 };
const glassZ = TW.face - 0.003;
// Top of the hall roof on its harbour slope (ridge 7.75 m, members 0.18 m).
const roofY = z => 7.842 + 0.22326 * z;
const anodised = 0x2c3134, galvanised = 0x9aa3a6, plantGrey = 0xaab0ac;

// Box-filtered lines for procedural detail: a pulse of half width hw seen
// over a pixel footprint fw, and the same repeating every p (its mean once
// the period shrinks under a pixel).
const LINES_GLSL = /* glsl */`
  float tPulse(float c, float hw, float fw) {
    fw = max(fw, 1e-4);
    return clamp((min(c + .5 * fw, hw) - max(c - .5 * fw, -hw)) / fw, 0., 1.);
  }
  float tLines(float c, float p, float hw, float fw) {
    float m = 2. * hw / p;
    if (fw > .5 * p) return m;
    c -= p * floor(c / p + .5);
    return mix(tPulse(c, hw, fw), m, smoothstep(.25 * p, .5 * p, fw));
  }
`;

// Curtain wall runs between the post casings. The entrance bay keeps its
// doorway and lit sign, and the west door's bay glazes only east of its
// sign. The bay beside the entrance is glazed full height; the rest carry
// a clerestory band over the concrete.
function facadeRuns() {
  const e = [-19.85, ...platformPosts.flatMap(p => [p - TW.cas, p + TW.cas]), 19.85], runs = [];
  for (let i = 0; i < e.length; i += 2) {
    const bay = i / 2, full = bay === 3, x0 = bay === 1 ? -13.5 : e[i], x1 = e[i + 1];
    if (bay === 4) continue;
    const n = Math.max(1, Math.round((x1 - x0) / 1.3));
    runs.push({ x0, x1, full, y0: full ? 0.42 : TW.clr, y1: TW.head, rails: full ? [2.62, TW.clr - 0.03] : [],
      mullions: Array.from({ length: n + 1 }, (_, k) => x0 + k * (x1 - x0) / n) });
  }
  return runs;
}

// A rectangle less a set of rectangular holes, as rows of merged cells.
function rectsMinus(x0, x1, y0, y1, holes) {
  const cut = (lo, hi, k) => [...new Set([lo, hi, ...holes.flatMap(h => [h[k], h[k + 1]])])]
    .filter(v => v >= lo && v <= hi).sort((a, b) => a - b);
  const xs = cut(x0, x1, 0), ys = cut(y0, y1, 2), out = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const cy = (ys[j] + ys[j + 1]) / 2;
    let run = null;
    for (let i = 0; i + 1 < xs.length; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const solid = !holes.some(([a, b, c, e]) => cx > a && cx < b && cy > c && cy < e);
      if (solid && run) run[1] = xs[i + 1];
      else if (solid) run = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
      else if (run) { out.push(run); run = null; }
    }
    if (run) out.push(run);
  }
  return out;
}

// Weathering painted once and sampled in world space across the facade and
// parapet: R dirt, G rust, B damp, A algae. 4 cm by 2.5 cm texels; the
// shader breaks the streaks up further with fine noise.
const WX = { x0: -TW.x, w: 2 * TW.x, h: 6.4, cols: 1024, rows: 256 };
function facadeWeather(runs, pipes, feet) {
  const { x0: X0, w: SX, h: SY, cols: W, rows: H } = WX;
  const [dirt, rust, wet, algae] = [0, 1, 2, 3].map(() => new Float32Array(W * H));
  const ci = x => (x - X0) / SX * W - 0.5, rj = y => y / SY * H - 0.5;
  const xAt = i => X0 + (i + 0.5) / W * SX, yAt = j => (j + 0.5) / H * SY;
  const add = (c, i, j, v) => {
    if (i < 0 || i >= W || j < 0 || j >= H || !(v > 0)) return;
    const k = j * W + i;
    c[k] = 1 - (1 - c[k]) * (1 - Math.min(1, v));
  };
  // Water running down from (x, top): it wanders, spreads and thins out. A
  // streak finer than a texel fades instead of dropping between texels.
  const streak = (c, x, top, len, k, w0, w1, seed) => {
    for (let j = Math.max(0, Math.ceil(rj(top - len))); j <= Math.min(H - 1, Math.floor(rj(top))); j++) {
      const y = yAt(j), t = (top - y) / len;
      if (t < 0 || t > 1) continue;
      const w = w0 + (w1 - w0) * Math.sqrt(t), we = Math.max(w, 0.035);
      const cx = x + 0.012 * Math.sin(y * 9.1 + seed * 7.3) + 0.007 * Math.sin(y * 23.7 + seed * 3.1);
      const v = k * (1 - t) ** 1.3 * (0.72 + 0.28 * Math.sin(y * 13.3 + seed * 11.1)) * w / we;
      for (let i = Math.floor(ci(cx - 2.5 * we)); i <= Math.ceil(ci(cx + 2.5 * we)); i++) {
        add(c, i, j, v * Math.exp(-(((xAt(i) - cx) / we) ** 2)));
      }
    }
  };
  let seed = 1;
  const rnd = () => hash(seed++, 977);
  // Dirt washed off the sill flashings, heaviest under each mullion where
  // the water gathers.
  for (const r of runs) {
    const top = r.y0 - 0.06, reach = r.full ? 0.36 : 3.4;
    for (const x of r.mullions) streak(dirt, x, top, Math.min(reach, 0.9 + 1.8 * rnd()), 0.45 + 0.3 * rnd(), 0.02, 0.06, rnd() * 9);
    for (let i = 0, n = Math.round((r.x1 - r.x0) * 1.8); i < n; i++) {
      const h = rnd();
      streak(dirt, lerp(r.x0 + 0.06, r.x1 - 0.06, rnd()), top, Math.min(reach, 0.25 + 2.2 * h * h), 0.12 + 0.3 * rnd(), 0.012, 0.035, rnd() * 9);
    }
  }
  // Sign boxes drip from their bottom edges and their fixings bleed rust.
  for (const x of [-7.9, 7.9, 12.98]) {
    for (const k of sides) streak(dirt, x + k * 1.42, 0.94, 0.55 + 0.3 * rnd(), 0.45, 0.02, 0.05, rnd() * 9);
    for (let i = 0; i < 5; i++) streak(dirt, x + (rnd() - 0.5) * 2.6, 0.94, 0.2 + 0.45 * rnd(), 0.18 + 0.2 * rnd(), 0.015, 0.03, rnd() * 9);
    for (const k of sides) streak(rust, x + k * 1.1, 0.94, 0.3 + 0.35 * rnd(), 0.5, 0.008, 0.02, rnd() * 9);
  }
  // The canopy stay's wall plate.
  streak(rust, gateOffset + 1.83, 2.72, 1.35, 0.85, 0.014, 0.04, 3);
  streak(rust, gateOffset + 1.89, 2.72, 0.7, 0.5, 0.008, 0.02, 5);
  streak(dirt, gateOffset + 1.83, 2.72, 1.8, 0.3, 0.03, 0.08, 7);
  // Downpipes: damp behind the pipe, a leaking rainwater head, rust under
  // each clip and algae where the shoe splashes.
  for (const x of pipes) {
    for (let j = 0; j <= Math.floor(rj(3.2)); j++) for (let i = Math.floor(ci(x - 0.14)); i <= Math.ceil(ci(x + 0.14)); i++) {
      add(wet, i, j, (0.28 + 0.12 * Math.sin(yAt(j) * 3.1 + x)) * (1 - smooth(0.06, 0.14, Math.abs(xAt(i) - x))));
    }
    streak(dirt, x, 3.22, 1.6, 0.55, 0.07, 0.16, x);
    streak(algae, x, 3.22, 0.9, 0.35, 0.05, 0.1, x + 1);
    for (const y of [0.95, 2.15]) for (const k of sides) streak(rust, x + k * 0.085, y - 0.02, 0.35 + 0.25 * rnd(), 0.55, 0.008, 0.02, rnd() * 9);
    for (let j = 0; j <= Math.floor(rj(1)); j++) for (let i = Math.floor(ci(x - 0.6)); i <= Math.ceil(ci(x + 0.6)); i++) {
      const y = yAt(j), reachY = 0.95 - 1.1 * Math.abs(xAt(i) - x) + 0.08 * Math.sin(xAt(i) * 17);
      add(algae, i, j, 0.75 * (1 - smooth(reachY - 0.2, reachY, y)) * (0.6 + 0.4 * hash(i, j >> 1)));
      add(wet, i, j, 0.5 * (1 - smooth(reachY - 0.3, reachY + 0.1, y)));
    }
  }
  // The foot of the wall: wet to a ragged line, rain splash above it.
  for (let i = 0; i < W; i++) {
    const x = xAt(i), line = 0.24 + 0.05 * Math.sin(x * 2.3) + 0.03 * Math.sin(x * 7.9 + 1) + 0.02 * (hash(i >> 2, 11) - 0.5);
    for (let j = 0; j <= Math.ceil(rj(0.7)); j++) {
      const y = yAt(j);
      add(wet, i, j, 1 - smooth(line - 0.03, line + 0.03, y));
      add(dirt, i, j, 0.32 * (1 - smooth(line, 0.68, y)) * (hash(i, j) > 0.5 ? 1 : 0.45));
    }
  }
  // Parapet: grime under the coping's drip and at every joint between its
  // sections, fine drips between them, rust from the joint straps and the
  // letters' fixings, and a line where the reveal sheds water.
  for (let i = 0; i < W; i++) for (let j = Math.floor(rj(6.12)); j <= Math.ceil(rj(TW.top)); j++) {
    const y = yAt(j);
    add(dirt, i, j, 0.38 * smooth(6.12, 6.28, y) * (0.7 + 0.3 * hash(i >> 1, 5)));
    add(wet, i, j, 0.22 * smooth(6.14, 6.28, y));
    add(algae, i, j, 0.25 * smooth(6.18, 6.29, y) * hash(i >> 3, 9));
  }
  for (let k = 1; k < 14; k++) {
    const x = -TW.x + k * WX.w / 14;
    streak(dirt, x + 0.03 * (rnd() - 0.5), 6.26, 0.8 + 0.6 * rnd(), 0.7, 0.025, 0.08, k);
    if (rnd() > 0.4) streak(rust, x + 0.07, 6.24, 0.5 + 0.6 * rnd(), 0.75, 0.01, 0.03, k + 3);
  }
  for (let x = -TW.x + 0.05; x < TW.x; x += 0.15) if (rnd() > 0.45) {
    const h = rnd();
    streak(dirt, x + 0.1 * rnd(), 6.25, 0.15 + 0.9 * h * h, 0.12 + 0.28 * rnd(), 0.012, 0.03, x);
  }
  for (let x = -TW.x + 0.1; x < TW.x; x += 0.3) if (rnd() > 0.55) streak(dirt, x + 0.15 * rnd(), 5.235, 0.1 + 0.3 * rnd(), 0.22, 0.012, 0.025, x + 2);
  for (const x of feet) if (rnd() > 0.82) streak(rust, x, 5.47, 0.25 + 0.4 * rnd(), 0.5 + 0.3 * rnd(), 0.007, 0.02, x);
  for (let i = 0; i < W; i++) for (let j = Math.floor(rj(TW.soffit)); j <= Math.ceil(rj(4.95)); j++) {
    add(dirt, i, j, 0.28 * (1 - smooth(TW.soffit, 4.95, yAt(j))));
  }
  // Broad mottling, so that no two panels weather alike.
  for (let i = 0; i < W; i++) {
    const x = xAt(i), m = 0.05 * (1 + Math.sin(x * 1.3) * Math.sin(x * 0.37 + 1));
    for (let j = 0; j < H; j++) add(dirt, i, j, m * (0.6 + 0.4 * Math.sin(yAt(j) * 0.9 + x)));
  }
  const data = new Uint8Array(W * H * 4);
  [dirt, rust, wet, algae].forEach((c, k) => { for (let i = 0; i < W * H; i++) data[4 * i + k] = Math.round(255 * c[i]); });
  const tex = new THREE.DataTexture(data, W, H);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Light precast concrete for the wall skin and the parapet, weathered from
// the painted map, with panel joints and the soffit light's wash at the top.
function facadeMaterial(level, weather, joints) {
  const src = level.mats.get('concreteWall'), m = src.clone();
  m.name = 'terminalFacade'; m.color.setHex(0x939290); m.roughness = 0.85;
  delete m.userData.unify;
  level.mats.mats.terminalFacade = m; level.mats.surfaceOf.set(m, level.mats.surface(src));
  // Keep the scan's grain but not its brushed board marks or brown cast:
  // smooth precast reads as a flat light grey.
  level.mats.applyUnify(m, { grime: 0.12, wet: 0.8, rmin: 0.4, sat: 0.35, contact: 0.3, streaks: 0.1, scanMean: 0.29 });
  m.normalScale.set(0.4, 0.4);
  const unify = m.onBeforeCompile, key = m.customProgramCacheKey;
  const uJoint = { value: Array.from({ length: 16 }, (_, i) => joints[i] ?? 1e3) };
  m.customProgramCacheKey = () => key.call(m) + '|tideway-facade';
  m.onBeforeCompile = (shader, renderer) => {
    unify.call(m, shader, renderer);
    // The baked lamp light is a 1 m grid: the soffit and the wall face fall
    // between cells in the hall and cells on the quay, so the hall's lamps
    // leaked out onto them. Read the quay's air at least 0.8 m out instead.
    shader.fragmentShader = shader.fragmentShader.replace('bakeIrradiance(vUWP,', `bakeIrradiance(vec3(vUWP.xy, min(vUWP.z, ${(TW.face - 0.8).toFixed(2)})),`);
    Object.assign(shader.uniforms, { uWeather: { value: weather }, uJoint });
    shader.fragmentShader = 'uniform sampler2D uWeather; uniform float uJoint[16];\n' + LINES_GLSL + shader.fragmentShader
      .replace('#include <lights_physical_fragment>', /* glsl */`
      {
        vec3 pp = vUWP;
        vec4 W = texture2D(uWeather, vec2((pp.x - ${WX.x0.toFixed(2)}) / ${WX.w.toFixed(2)}, pp.y / ${WX.h.toFixed(1)}));
        // Fronts and the parapet's returns weather; the soffit stays clean.
        float faceK = max(smoothstep(.4, .8, -vUWN.z), .6 * smoothstep(.4, .8, abs(vUWN.x)));
        float fine = texture2D(uNoise, vec2(pp.x * 1.9, pp.y * .07)).a;
        float dirt = W.r * (.6 + .8 * fine) * faceK, rust = W.g * (.7 + .6 * fine) * faceK;
        diffuseColor.rgb *= 1. - .55 * clamp(dirt, 0., 1.);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29, .13, .05), clamp(rust, 0., 1.) * .85);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.74, .84, .6), W.a * faceK);
        float wetK = W.b * faceK;
        diffuseColor.rgb *= 1. - .4 * wetK;
        roughnessFactor = mix(roughnessFactor, .2, wetK * (.45 + .55 * uRain));
        // Precast joints: under the clerestory mullions and along the plinth
        // and transom lines on the wall, at each coping section above.
        float fx = fwidth(pp.x), fy = fwidth(pp.y), joint = 0.;
        if (pp.y < ${TW.soffit.toFixed(2)}) {
          for (int i = 0; i < 16; i++) joint = max(joint, tPulse(pp.x - uJoint[i], .006, fx));
          joint = max(joint, max(tPulse(pp.y - .42, .006, fy), tPulse(pp.y - 2.62, .006, fy)));
        } else joint = tLines(pp.x + ${TW.x.toFixed(2)}, ${(WX.w / 14).toFixed(4)}, .006, fx);
        diffuseColor.rgb *= 1. - .55 * joint * faceK;
        // Each precast unit came from a different pour and sits a shade
        // apart: units run between the joints below the soffit and one
        // coping length each on the parapet.
        float unit = 0.;
        if (pp.y < ${TW.soffit.toFixed(2)}) {
          for (int i = 0; i < 16; i++) unit += step(uJoint[i], pp.x);
          unit += 17. * (step(.42, pp.y) + step(2.62, pp.y));
        } else unit = 60. + floor((pp.x + ${TW.x.toFixed(2)}) / ${(WX.w / 14).toFixed(4)});
        float pour = fract(sin(unit * 12.9898 + 4.1) * 43758.5453);
        diffuseColor.rgb *= mix(vec3(.94, .945, .95), vec3(1.05, 1.04, 1.02), pour);
        // The soffit's linear light grazes the top of the wall.
        float wash = pp.y < ${TW.soffit.toFixed(2)} ? exp(-(${TW.soffit.toFixed(2)} - pp.y) / .8) : 0.;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .9, .76) * (.4 * wash * faceK);
      }
      #include <lights_physical_fragment>`);
  };
  return m;
}

// What the curtain wall shows of the concourse, laid out as the hall
// itself is: boxes as min, max, albedo and kind. Kinds: 0 plain, 1 check-in
// pylon in its aluminium lining with two screens a face, 2 the hung
// departure board, 3 a timetable case with its lightbox and print, 4 beam
// seating, 5 the café's slatted timber counter, 6 the café hood and its
// lit sign, 7 an advertising totem, 8 the menu wall behind the counter,
// 9 check-in desks. The service blocks stand right behind the wall.
const hallBoxes = [
  [[4.62, 0, -9.805], [11.52, 4.16, -7.405], [0.016, 0.03, 0.05], 0],
  [[10.04, 0, -7.405], [11.52, 4.24, -5.275], [0.016, 0.03, 0.05], 0],
  [[4.4, 3.16, -7.54], [10.2, 4.08, -5.1], [0.03, 0.032, 0.034], 0],
  [[5.6, 0, -3.53], [7, 6.2, -0.97], [0.3, 0.3, 0.29], 1],
  [[-7.4, 0, 0.97], [-6, 6.2, 3.53], [0.3, 0.3, 0.29], 1],
  [[-0.27, 2.95, -2.23], [0.27, 5.15, 2.23], [0.03, 0.032, 0.035], 2],
  [[-3.51, 0, -5.835], [2.43, 3.12, -5.285], [0.035, 0.037, 0.04], 3],
  [[-2.43, 0, 5.285], [3.51, 3.12, 5.835], [0.035, 0.037, 0.04], 3],
  [[0.2, 0.42, 4.45], [3.4, 0.58, 5.2], [0.025, 0.026, 0.028], 4],
  [[0.2, 0.58, 5.12], [3.4, 1.05, 5.24], [0.025, 0.026, 0.028], 4],
  [[-9.98, 0, 5.27], [-4.62, 1.12, 7.37], [0.3, 0.15, 0.065], 5],
  [[-9.965, 1.12, 5.285], [-9.615, 3.16, 7.355], [0.035, 0.037, 0.04], 0],
  [[-4.985, 1.12, 5.285], [-4.635, 3.16, 7.355], [0.035, 0.037, 0.04], 0],
  [[-10.2, 3.16, 5.1], [-4.4, 4.08, 7.54], [0.035, 0.037, 0.04], 6],
  [[-9.2, 1.19, 7.06], [-5.4, 3.33, 7.22], [0.016, 0.03, 0.05], 8],
  [[-11.52, 0, 7.405], [-4.62, 4.16, 9.805], [0.016, 0.03, 0.05], 0],
  [[9.975, 0, -1.15], [10.425, 2.95, 0.39], [0.03, 0.032, 0.035], 7],
  [[-10.425, 0, -0.39], [-9.975, 2.95, 1.15], [0.03, 0.032, 0.035], 7],
  [[7.275, 0, -2.9], [9.805, 1.1, -1.6], [0.42, 0.42, 0.4], 9],
  [[-9.805, 0, 1.6], [-7.275, 1.1, 2.9], [0.42, 0.42, 0.4], 9],
  // Wheeled cases beside the people waiting (see T_FIG).
  [[-2.02, 0, -1.26], [-1.64, 0.64, -1.02], [0.2, 0.025, 0.03], 0],
  [[4.46, 0, -4.36], [4.72, 0.56, -3.96], [0.02, 0.09, 0.11], 0],
  [[-6.86, 0, 4.12], [-6.5, 0.6, 4.34], [0.05, 0.05, 0.055], 0],
];

// Fixed lights on the quay that the glass mirrors: the floods on their
// masts, as position and strength.
const quayGlints = ledMasts.flatMap(x => [[x, MAST_H - 0.5, shoreLampZ, 4], [x, MAST_H - 0.5, ledMastZ - 0.25, 3]]);
function glintCalls(head) {
  return quayGlints.map(([x, y, z, k]) => `${head}, vec3(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}), ${k.toFixed(1)});`).join('\n    ');
}

// The glass casts each view ray into the hall and shades what it meets, in
// the hall's own finishes at about its brightness, which sits below the
// forecourt lamps: warm terrazzo with the LED lines blurred in its polish,
// the anthracite roof and trusses, ivory walls under the fascia's washers,
// the lit café and shop band on the far side and the boxes between. It
// mirrors the night: the town's glow, the wet quay, the gantry, the ferry's
// windows and the quay lanterns as sharp glints.
const TERMINAL_GLSL = /* glsl */`
  varying vec3 vTermW;
  uniform float uTime; uniform float uRain; uniform float uTInterior;
  #define TBOX ${hallBoxes.length}
  uniform vec3 uTBoxMin[TBOX]; uniform vec3 uTBoxMax[TBOX]; uniform vec4 uTBoxTint[TBOX];
  ${LINES_GLSL}
  ${GLASS_RAIN_GLSL}
  const vec3 T_LAMP = vec3(1., .93, .82), T_WARM = vec3(1., .7, .42);
  const float T_CEIL = 7.66, T_SLOPE = .2233, T_E = .4;
  // The LED lines run the length of the hall in two rows, broken at each truss.
  float tLums(vec2 q, float fw) {
    return tPulse(abs(q.y) - 4.73, .05, fw) * (1. - tLines(q.x, 4., .15, fw));
  }
  // Light at a point: the rows overhead, less towards the roof, and the
  // café's warm pool under its hood.
  float tLightRows(float z) {
    float d = abs(z) - 4.73;
    return exp(-d * d / 8.);
  }
  vec3 tLight(vec3 h, float rows) {
    vec3 d = h - vec3(-7.3, 2.4, 5.);
    return vec3(T_E) * (.6 + .4 * rows) * (1. - .45 * smoothstep(3.5, 7., h.y))
      + T_WARM * .55 / (1. + .5 * dot(d, d));
  }
  // Prints and signs are seen from outside, from behind: a poster's back is
  // plain paper with its header colour faintly showing through.
  vec3 tPrint(vec2 q, vec3 tint, float fw) {
    vec3 c = vec3(.78, .76, .71) * .36;
    return mix(c, mix(c, tint * .5, .3), step(.78, q.y));
  }
  // A lightbox's back: a grey powder-coated tray with a folded edge, and
  // light leaking only at the seam round its face.
  vec3 tLightbox(vec2 q, vec2 size, vec3 tint, float fw) {
    vec2 e = min(q, size - q);
    float rim = tPulse(min(e.x, e.y) - .035, .012, fw), seam = 1. - smoothstep(0., .012 + fw, min(e.x, e.y));
    vec3 c = vec3(.055, .058, .062) * (.85 + .15 * smoothstep(0., .4, q.y / size.y));
    c = mix(c, vec3(.11, .115, .12), rim);
    return c + tint * .35 * seam;
  }
  // A lightbox seen from its face: an opal panel lit from behind, a touch
  // brighter at its middle, in a thin aluminium frame; a coloured block at
  // the left carries a white arrow, and two lines of dark lettering run to
  // the right of it, broken into words. q runs left to right and up as
  // the face is seen; style picks the arrow's way and the wording.
  vec3 tSign(vec2 q, vec2 size, vec3 tint, float style, float fw) {
    vec2 e = min(q, size - q), c = q / size - .5;
    float frame = 1. - smoothstep(.022, .022 + fw, min(e.x, e.y));
    vec3 col = vec3(.93, .94, .92) * (1.08 - .5 * dot(c, c));
    float bh = size.y - .12, bx = q.x - .06;
    float blk = step(0., bx) * step(bx, bh) * step(.06, q.y) * step(q.y, size.y - .06);
    col = mix(col, tint * .9, blk);
    // The arrow: a shaft and a head, pointing right or left.
    vec2 p = vec2(bx / bh - .5, (q.y - .5 * size.y) / bh) * 2.;
    p.x *= style > .5 ? -1. : 1.;
    float pf = 2. * fw / bh;
    float arrow = max(tPulse(p.y, .11, pf) * tPulse(p.x + .12, .4, pf),
      tPulse(p.x - .28, .26, pf) * (1. - smoothstep(-pf, pf, abs(p.y) - .62 * (.54 - p.x))));
    col = mix(col, vec3(1.), arrow * blk);
    // Lettering: a heavy first line and a lighter second, each a run of
    // words; letters merge into a grey bar once they are under a pixel.
    float tx = q.x - bh - .2, run = size.x - bh - .36;
    float word = 1. - tLines(tx + .07 * style, .34 + .06 * style, .03, fw);
    float glyph = .55 + .45 * tLines(tx, .052, .017, fw);
    float l1 = tPulse(q.y - .64 * size.y, .11 * size.y, fw) * step(0., tx) * step(tx, run * (.78 + .2 * style));
    float l2 = tPulse(q.y - .3 * size.y, .065 * size.y, fw) * step(0., tx) * step(tx, run * (.55 + .3 * fract(style * 7.)));
    col *= 1. - .85 * max(l1, .8 * l2) * word * glyph * (1. - blk);
    return mix(col, vec3(.08, .085, .09), frame);
  }
  // The far wall: the navy fascia and its washers' line, navy post casings,
  // advertising bays, the lit lightbox over the tram-link exit and, through
  // the exit, the stop outside.
  vec3 tBack(vec3 h, float fw, vec3 E) {
    float ax = abs(h.x);
    if (h.y > 5.28) return vec3(.03, .031, .033) * E;
    if (h.y > 4.84) return vec3(.016, .03, .05) * E;
    vec3 col = vec3(.3, .285, .255) * E * (1. + 1.4 * exp((h.y - 4.84) / .7));
    col *= 1. - .5 * step(h.y, .1);
    float post = max(max(tPulse(ax - 18., .27, fw), tPulse(ax - 11., .27, fw)), max(tPulse(ax - 5.55, .27, fw), tPulse(h.x - .6, .27, fw)));
    col = mix(col, vec3(.016, .03, .05) * E, post);
    float bay = ax < 10. ? 7.9 : 12.98, bw = ax < 10. ? 1.08 : .595;
    if (abs(ax - bay) < 1.445 && h.y > .945 && h.y < 3.435) {
      col = vec3(.016, .03, .05) * E;
      if (abs(ax - bay) < bw && h.y > 1.085 && h.y < 3.255) {
        vec2 q = vec2((ax - bay + bw) / (2. * bw), (h.y - 1.085) / 2.17);
        col = ax < 10. ? vec3(.8, .78, .72) * .5 * (1. - .7 * tPulse(q.x - .5, .012, fw)) : tPrint(q, h.x > 0. ? vec3(.2, .7, .65) : vec3(1., .45, .2), fw);
      }
    }
    // The exit to the tram stop: the wet paving under the canopy, the lit
    // saloon of a tram beyond, and the dark street.
    if (abs(h.x + 3.1) < 1.675 && h.y < 2.8) {
      col = vec3(.008, .009, .012);
      col += vec3(.06, .05, .035) * (1. - smoothstep(0., .35, h.y));
      col += vec3(.55, .62, .6) * .22 * tPulse(h.y - 1.55, .45, fw) * (1. - tLines(h.x, 1.1, .08, fw));
      col = mix(col, vec3(.05, .055, .06) * E, max(tPulse(abs(h.x + 3.1) - 1.675, .06, fw), tPulse(h.y - 2.77, .04, fw)));
    }
    if (abs(h.x + 3.1) < 2.225 && abs(h.y - 4.16) < .49) col = tSign(vec2(-.875 - h.x, h.y - 3.67), vec2(4.45, .98), vec3(.93, .18, .42), 1., fw);
    return col;
  }
  // A few passengers in the hall at night: x, z, height scale and coat.
  // Each is legs, a coat and a head, shaded by the light where they stand;
  // two face the board, two queue at the café, one checks in, two walk.
  #define TFIG 7
  const vec4 T_FIG[TFIG] = vec4[TFIG](vec4(-2.45, -.95, 1., 0.), vec4(-1.72, -1.52, .93, 1.), vec4(4.18, -4.62, 1.04, 2.),
    vec4(-6.22, 4.62, .97, 3.), vec4(-5.5, 4.4, 1.02, 4.), vec4(8.52, -3.38, .99, 5.), vec4(1.25, 3.3, 1.03, 2.));
  vec3 tCoat(float k) {
    return k < .5 ? vec3(.035, .045, .08) : k < 1.5 ? vec3(.24, .19, .13) : k < 2.5 ? vec3(.05, .05, .055)
      : k < 3.5 ? vec3(.26, .05, .045) : k < 4.5 ? vec3(.08, .09, .05) : vec3(.06, .085, .14);
  }
  vec3 tFigures(vec3 col, vec3 o, vec3 rd, float t, float pix) {
    for (int i = 0; i < TFIG; i++) {
      vec4 f = T_FIG[i];
      vec2 c = f.xy;
      float tr = dot(c - o.xz, rd.xz) / dot(rd.xz, rd.xz);
      if (tr <= 0. || tr >= t) continue;
      vec3 q = o + rd * tr;
      float y = q.y / f.z, d = length(q.xz - c), fw = tr * pix / f.z;
      vec3 E = tLight(vec3(c.x, 1.3, c.y), tLightRows(c.y));
      // Legs to 0.84 m in dark trousers, the coat to 1.44 m with its
      // shoulders rounded off, and the head.
      float legs = step(0., y) * step(y, .86) * (1. - smoothstep(.12 - fw, .12 + fw, d));
      float rc = .2 - .05 * smoothstep(1.32, 1.46, y);
      float coat = step(.78, y) * (1. - smoothstep(1.44 - fw, 1.46 + fw, y)) * (1. - smoothstep(rc - fw, rc + fw, d));
      vec3 hc = vec3(c.x, 1.58 * f.z, c.y), w = o - hc;
      float th = -dot(w, rd) / dot(rd, rd);
      float hd = length(o + rd * th - hc), head = th > 0. && th < t ? 1. - smoothstep(.1 - th * pix, .1 + th * pix, hd) : 0.;
      float top = .7 + .6 * smoothstep(.9, 1.42, y);
      vec3 fig = mix(vec3(.018, .019, .022) * E, tCoat(f.w) * E * top, step(.8, y));
      col = mix(col, fig, max(legs, coat));
      col = mix(col, vec3(.2, .15, .12) * E * (f.w == 1. ? .4 : 1.), head);
    }
    return col;
  }
  // Ray against a vertical rod at c from y0 to y1; coverage over the colour.
  vec3 tRod(vec3 col, vec3 o, vec3 rd, float t, float pix, vec2 c, float y0, float y1, float r, vec3 tint) {
    float tr = dot(c - o.xz, rd.xz) / dot(rd.xz, rd.xz);
    if (tr <= 0. || tr >= t) return col;
    vec3 q = o + rd * tr;
    if (q.y < y0 || q.y > y1) return col;
    float f = tr * pix;
    return mix(col, tint, 1. - smoothstep(r - f, r + f, length(q.xz - c)));
  }
  vec3 tHall(vec3 o, vec3 rd, float pix) {
    rd = vec3(rd.x >= 0. ? max(rd.x, 1e-5) : min(rd.x, -1e-5), rd.y >= 0. ? max(rd.y, 1e-5) : min(rd.y, -1e-5), max(rd.z, 1e-3));
    // The middle hall runs between the ticket controls; the ends are rooms of their own.
    float x0 = -11.52, x1 = 11.52;
    bool wing = false;
    if (o.x < -11.7) { x0 = -19.81; x1 = -11.88; wing = true; } else if (o.x > 11.7) { x0 = 11.88; x1 = 19.81; wing = true; }
    float t = (9.8 - o.z) / rd.z;
    int id = 1, box = 0;
    vec3 n = vec3(0., 0., -1.);
    float ts = ((rd.x > 0. ? x1 : x0) - o.x) / rd.x;
    if (ts < t) { t = ts; id = 2; n = vec3(-sign(rd.x), 0., 0.); }
    if (rd.y < 0.) { float tf = -o.y / rd.y; if (tf < t) { t = tf; id = 3; n = vec3(0., 1., 0.); } }
    float d1 = rd.y - T_SLOPE * rd.z, d2 = rd.y + T_SLOPE * rd.z;
    if (d1 > 0.) { float tc = (T_CEIL + T_SLOPE * o.z - o.y) / d1; if (tc < t && o.z + tc * rd.z <= 0.) { t = tc; id = 4; n = vec3(0., -.976, .218); } }
    if (d2 > 0.) { float tc = (T_CEIL - T_SLOPE * o.z - o.y) / d2; if (tc < t && o.z + tc * rd.z > 0.) { t = tc; id = 4; n = vec3(0., -.976, -.218); } }
    if (!wing) for (int i = 0; i < TBOX; i++) {
      vec3 a = (uTBoxMin[i] - o) / rd, b = (uTBoxMax[i] - o) / rd, lo = min(a, b), hi = max(a, b);
      float tn = max(max(lo.x, lo.y), lo.z), tx = min(min(hi.x, hi.y), hi.z);
      if (tn > 0. && tn < tx && tn < t) {
        t = tn; id = 5; box = i;
        n = tn == lo.x ? vec3(-sign(rd.x), 0., 0.) : tn == lo.y ? vec3(0., -sign(rd.y), 0.) : vec3(0., 0., -1.);
      }
    }
    vec3 h = o + rd * t;
    float fw = t * pix / max(abs(dot(rd, n)), .08);
    float rows = tLightRows(h.z);
    vec3 E = tLight(h, rows), col;
    if (id == 3) {
      // Warm terrazzo in 1.2 m slabs; its aggregate fades out with distance.
      float joint = max(tLines(h.x, 1.2, .003, fw), tLines(h.z + .6, 1.2, .003, fw));
      float speck = gHash(floor(h.xz / .014)) - .5, fine = 1. - smoothstep(.006, .025, fw);
      col = vec3(.36, .315, .26) * (1. + .1 * (gHash(floor(h.xz / 1.2)) - .5)) * (1. + .45 * fine * speck) * (1. - .45 * joint);
      // Contact shadow round everything that stands on the floor, and under the seats.
      float ao = 1.;
      if (!wing) for (int i = 0; i < TBOX; i++) {
        vec3 mn = uTBoxMin[i], mx = uTBoxMax[i];
        vec2 q = max(abs(h.xz - .5 * (mn.xz + mx.xz)) - .5 * (mx.xz - mn.xz), 0.);
        float dd = length(q);
        ao *= mn.y < .01 ? 1. - .5 * exp(-dd / .22) : mn.y < 1. ? 1. - .6 * exp(-dd / .12) : 1.;
      }
      if (!wing) for (int i = 0; i < TFIG; i++) ao *= 1. - .45 * exp(-max(length(h.xz - T_FIG[i].xy) - .12, 0.) / .16);
      col *= E * ao;
      // The LED lines and the café's sign blur in the polish.
      float tm = 5.32 / -rd.y;
      col += T_LAMP * .9 * tLums(h.xz + rd.xz * tm, fw + tm * (.06 + pix));
      vec2 sg = h.xz + rd.xz * (3.62 / -rd.y);
      col += vec3(1., .4, .6) * .12 * tPulse(sg.x + 7.3, 1.8, .4) * tPulse(sg.y - 5.1, .3, .5);
    } else if (id == 4) {
      // The roof deck between purlins, anthracite like the trusses.
      float purlin = tLines(abs(h.z) - .4, 1., .035, fw);
      col = vec3(.035, .036, .038) * (1. + .6 * purlin) * E;
    } else if (id == 1) {
      col = tBack(h, fw, E);
    } else if (id == 2) {
      if (wing) col = vec3(.016, .03, .05) * E;
      else {
        // The ticket-control walls, ivory to 4.82 m with a doorway each; the
        // end rooms show dimly through it under their lit lightbox.
        float s = sign(h.x);
        col = h.y < 4.82 ? vec3(.3, .285, .255) * (1. - .3 * tLines(h.z, 1.2, .004, fw)) * E : vec3(.03, .031, .033) * E;
        if (abs(h.z - 3.05 * s) < 1.56 && h.y < 3.) col = vec3(.02, .02, .022) + vec3(.06, .05, .04) * (1. - smoothstep(0., .4, h.y));
        if (abs(h.z - 3.05 * s) < 1.795 && abs(h.y - 3.86) < .455) col = tSign(vec2(s * h.z - 3.05 + 1.795, h.y - 3.405), vec2(3.59, .91), s > 0. ? vec3(.12, .62, .58) : vec3(.95, .62, .12), s > 0. ? 0. : 1., fw);
      }
    } else {
      vec3 mn = uTBoxMin[box], mx = uTBoxMax[box];
      vec4 k = uTBoxTint[box];
      int kind = int(k.w + .5);
      bool side = abs(n.x) > .5, north = n.z < -.5;
      // Horizontal position across the face hit, from its left edge as seen from the quay.
      float u = side ? h.z - mn.z : h.x - mn.x, uw = side ? mx.z - mn.z : mx.x - mn.x;
      col = k.rgb * E * (n.y > .5 ? 1. : n.y < -.5 ? .45 : .8);
      if (kind == 1) {
        // Aluminium lining in 0.7 m panels with a satin band, two screens a face.
        col *= (1. - .35 * tLines(u - .5 * uw, .7, .004, fw)) * (1. - .3 * tPulse(h.y - 2.1, .003, fw));
        col = mix(col, vec3(.55) * E, tPulse(h.y - 4.22, .05, fw));
        col *= 1. - .8 * step(h.y, .12);
        float sx = abs(abs(u - .5 * uw) - .3 * min(uw, 1.4));
        if (n.y == 0. && sx < .24 && abs(h.y - 1.8) < .5) {
          col = vec3(.01, .025, .06) + vec3(1., .86, .6) * .45 * tLines(h.y - 1.8, .085, .016, fw) * step(abs(h.y - 1.8), .4) * (1. - tLines(u, .23, .025, fw));
          col += vec3(.2, .5, 1.) * .3 * tPulse(h.y - 2.22, .03, fw);
        }
      } else if (kind == 2) {
        if (side && abs(h.z) < 2.1 && abs(h.y - 4.05) < 1.0) {
          // The split-flap board: rows of times in white, places in amber and a green status.
          float row = tLines(h.y - 4.05, .13, .037, fw) * step(abs(h.y - 3.97), .84);
          float c = (h.z * -n.x + 2.1) / 4.2;
          vec3 ink = c < .14 ? vec3(1.) : c > .82 ? vec3(.3, 1., .45) : vec3(1., .72, .3);
          col = vec3(.008, .015, .04) + ink * .85 * row * (1. - tLines(c * 4.2, .11, .028, fw)) * step(.02, abs(c - .15));
          col += vec3(1.) * .9 * tPulse(h.y - 4.84, .08, fw) * tPulse(c - .3, .25, fw / 4.2);
        } else if (!side && n.y == 0.) {
          // The housing's end: a dark powder-coated cap with a vent grille,
          // the screens' spill only a faint line at its two front edges.
          col = vec3(.022, .024, .028) * E * (1. - .35 * tLines(h.y, .05, .012, fw) * step(abs(h.y - 4.05), .5));
          col += vec3(.8, .7, .5) * .04 * tPulse(abs(h.x) - .26, .008, fw) * step(abs(h.y - 4.05), 1.);
        } else if (n.y < -.5) {
          // Its underside, a shade lighter where the floor's light reaches.
          col = vec3(.03, .032, .036) * E;
        }
      } else if (kind == 3) {
        col = mix(col, vec3(.4) * E, tPulse(h.y - 3.08, .04, fw));
        if (north) {
          bool south = mn.z > 0.;
          vec2 lb = south ? vec2(.06, 3.18) : vec2(-3.18, -.06), pr = south ? vec2(-1.87, -.19) : vec2(.61, 1.45);
          if (h.x > lb.x && h.x < lb.y && abs(h.y - 2.15) < .39) col = tSign(vec2(lb.y - h.x, h.y - 1.76), vec2(3.12, .78), south ? vec3(.93, .18, .42) : vec3(.1, .2, .45), south ? .3 : .6, fw);
          if (h.x > pr.x && h.x < pr.y && abs(h.y - 1.78) < .84) {
            vec2 q = vec2((h.x - pr.x) / (pr.y - pr.x), (h.y - .94) / 1.68);
            col = south ? vec3(.85, .83, .78) * .5 * (1. - .8 * tPulse(q.x - .35, .012, fw / 1.68)) : vec3(.8, .78, .72) * .5 * (1. - .6 * tLines(q.y, .06, .008, fw / 1.68) * step(q.y, .8));
          }
        }
      } else if (kind == 4) {
        // Pressed-steel seats: a sheen along the front edges.
        col += vec3(.05) * E * tPulse(h.y - mx.y + .01, .01, fw);
      } else if (kind == 5) {
        col *= 1. - .55 * tLines(u, .06, .006, fw);
        if (h.y > 1.06) col = vec3(.5) * E;
        if (h.y < .1) col = vec3(.01);
      } else if (kind == 6) {
        col = mix(col, vec3(.45) * E, tPulse(h.y - 3.17, .03, fw));
        if (north && abs(h.x + 7.3) < 1.78 && abs(h.y - 3.62) < .43) col = tSign(vec2(-5.52 - h.x, h.y - 3.19), vec2(3.56, .86), vec3(.42, .2, .1), .45, fw);
        if (n.y < -.5) col += T_WARM * .8 * tPulse(fract((h.x + 7.3) / 1.2 + .5) - .5, .06, fw) * tPulse(h.z - 6.32, .06, fw);
      } else if (kind == 7) {
        if (side && abs(h.z - .5 * (mn.z + mx.z)) < .67 && abs(h.y - 1.58) < 1.255) {
          vec2 q = vec2((h.z - mn.z - .1) / 1.34, (h.y - .325) / 2.51);
          col = tPrint(q, mn.x > 0. ? vec3(1., .42, .5) : vec3(.2, .72, .7), fw);
        }
        col = mix(col, vec3(.4) * E, step(h.y, .24));
      } else if (kind == 8) {
        if (north && abs(h.x + 8.24) < .825 && abs(h.y - 2.16) < .825) {
          float line = tLines(h.y - 2.1, .14, .028, fw) * step(abs(h.y - 2.05), .55);
          col = vec3(.012) + vec3(1., .95, .85) * .6 * line * (step(h.x, -8.5) + step(-7.75, h.x) * step(h.x, -7.55));
          col += vec3(1., .95, .85) * .8 * tPulse(h.y - 2.75, .07, fw) * tPulse(h.x + 8.24, .5, fw);
        }
        if (north && abs(h.x + 6.36) < .425 && abs(h.y - 2.16) < .825) col = tPrint(vec2((h.x + 6.785) / .85, (h.y - 1.335) / 1.65), vec3(.3, .5, 1.), fw);
      } else if (kind == 9) {
        col *= 1. - .3 * tLines(u, .625, .004, fw);
        if (h.y < .1) col = vec3(.01);
      }
    }
    // The board hangs on two rods from the roof.
    if (!wing) for (int j = 0; j < 2; j++) col = tRod(col, o, rd, t, pix, vec2(0., j == 0 ? -2. : 2.), 6.28, T_CEIL - T_SLOPE * 2., .03, vec3(.06) * T_E);
    if (!wing) col = tFigures(col, o, rd, t, pix);
    // The LED lines and the anthracite trusses between the glass and that
    // surface, laid over it from the far side in.
    float tl = (5.32 - o.y) / rd.y;
    bool lum = tl > 0. && tl < t;
    float dir = sign(rd.x), k0 = dir > 0. ? floor((o.x + 20.) / 4.) + 1. : ceil((o.x + 20.) / 4.) - 1.;
    for (int i = 5; i >= 0; i--) {
      float xk = -20. + 4. * (k0 + dir * float(i)), tk = (xk - o.x) / rd.x;
      if (tk <= 0. || tk >= t) continue;
      if (lum && tl > tk) {
        col = mix(col, T_LAMP * 5., tLums(o.xz + rd.xz * tl, tl * pix / max(rd.y, .05)));
        lum = false;
      }
      vec3 p = o + rd * tk;
      float az = abs(p.z), yb = 6.03 - .099 * az, yc = T_CEIL - T_SLOPE * az - .06;
      // The members are solid: a ray at a glance crosses a chord's width
      // over a span of heights, so seen edge-on a truss reads as a dark beam.
      float span = .11 / abs(rd.x), sy = abs(rd.y) * span, sz = rd.z * span;
      if (p.y < yb - .1 - sy || p.y > yc + sy) continue;
      float f = tk * pix * 1.5;
      float web = mix(yb, yc - .18, 1. - abs(2. * fract(az * .5) - 1.));
      float c = max(max(tPulse(p.y - yb, .09 + sy, f), tPulse(p.y - yc + .1, .1 + sy, f)), max(tPulse(p.y - web, .045 + .3 * sy, f), tLines(az, 2., min(.035 + .3 * sz, .5), f)));
      col = mix(col, vec3(.045, .046, .05) * tLight(p, tLightRows(p.z)) / T_E * .6, c);
    }
    if (lum) col = mix(col, T_LAMP * 5., tLums(o.xz + rd.xz * tl, tl * pix / max(rd.y, .05)));
    return col;
  }
  // A lamp seen in the glass: a sharp image of its lens and a soft halo
  // in the rain, unless the gantry stands between.
  vec3 tGlint(vec3 P, vec3 R, vec3 L, float k) {
    vec3 v = L - P;
    float dist = length(v), c = dot(R, v / dist);
    if (c < .99) return vec3(0.);
    vec3 g = mix(P, L, (-17.22 - P.z) / v.z);
    float ax = abs(g.x);
    if ((ax < 10.02 && g.y > 2.72 && g.y < 3.05) || (ax > 2.55 && ax < 9.45 && g.y > 2.99 && g.y < 4.06) || (ax < 1.25 && g.y > 2.98 && g.y < 5.52)) return vec3(0.);
    float w = .5 * pow(.22 / dist, 2.);
    return vec3(1., .82, .6) * k * (exp((c - 1.) / w) + .04 * exp((c - 1.) / (w * 60.)));
  }
  vec3 tEnv(vec3 P, vec3 R, float pix, vec3 hz) {
    // The town's glow on the cloud base, brightest at the horizon.
    vec3 col = mix(hz * 1.3, vec3(.006, .0065, .008), smoothstep(0., .45, R.y));
    if (R.y < 0.) {
      // The wet quay: dark, brighter near the wall under the soffit light.
      vec3 q = P + R * (-P.y / R.y);
      col = vec3(.012, .011, .01) + vec3(.07, .055, .04) * exp((q.z + 10.2) * .45);
    }
    // The gantry's face: the navy fascia and its aqua line, the boarding
    // signs over it and the lift housing; open below the deck.
    float tg = (-17.22 - P.z) / R.z;
    vec3 g = P + R * tg;
    float ax = abs(g.x), f = tg * pix * 1.5;
    bool gantry = false;
    if (ax < 10.02 && g.y > 2.72 && g.y < 3.05) {
      gantry = true;
      // The fascia's navy band, its aqua line and the gold rail over it.
      col = vec3(.012, .02, .03) + vec3(.25, 1., .92) * 1.3 * tPulse(g.y - 2.75, .029, f + .01) + vec3(.9, .65, .25) * .25 * tPulse(g.y - 2.99, .03, f);
    } else if (ax > 2.55 && ax < 9.45 && g.y > 2.99 && g.y < 4.06) {
      gantry = true;
      // The lit 06 BOARDING signs: a gold block with the number and a
      // line of white capitals on navy, mirrored.
      float sg = tPulse(ax - 6., 1.7, f) * tPulse(g.y - 3.52, .42, f);
      float gold = tPulse(ax - 4.62, .3, f), word = tPulse(g.y - 3.52, .16, f) * tPulse(ax - 6.45, 1.1, f) * (.55 + .45 * tLines(ax, .11, .035, f));
      col = vec3(.01, .018, .03) + sg * (vec3(.012, .03, .07) + vec3(1., .66, .12) * 1.3 * gold + vec3(1.) * 1.5 * word) + vec3(.9, .7, .3) * .3 * tPulse(g.y - 4.05, .03, f);
    } else if (ax < 1.25 && g.y > 2.98 && g.y < 5.52) {
      gantry = true;
      col = vec3(.01, .018, .03) + vec3(.25, 1., .92) * 1.5 * tPulse(g.y - 5.5, .06, f);
    } else if (g.y > 0. && g.y < 2.72 && (abs(ax - 3.48) < .25 || abs(ax - 8.9) < .25)) {
      gantry = true;
      col = vec3(.01, .02, .035);
    }
    // The ferry's side: dark hull, the white casing and houses under the
    // floodlights and their bands of glazing, about half the panes lit.
    float tsh = (-32.55 - P.z) / R.z;
    vec3 s = P + R * tsh;
    if (!gantry && s.x > -37. && s.x < 35. && s.y > -1. && s.y < 17.6) {
      float dx = abs(s.x) - 20.;
      float fs = tsh * pix, flood = exp(-dx * dx / 40.);
      col = s.y < 3.6 ? vec3(.006, .008, .012) * (1. + 4. * flood) : vec3(.022, .023, .024) * (1. + 2. * flood);
      ${BANDS.map(b => [b.y, b.a0, b.key]).map(([y, a0, key]) => `{
        float a = (s.x - ${a0.toFixed(2)}) / 1.2, cell = floor(a);
        float band = tPulse(s.y - ${y.toFixed(2)}, .6, fs) * step(0., a);
        float lit = step(.5, gHash(vec2(cell, ${key.toFixed(1)}))) * tPulse((fract(a) - .5) * 1.2, .55, fs);
        col = mix(col, vec3(.012, .014, .016) + vec3(1., .84, .64) * (.07 + .1 * gHash(vec2(cell, 7.))) * lit, band);
      }`).join('\n      ')}
    }
    ${glintCalls('col += tGlint(P, R')}
    return col;
  }
  vec3 terminalGlass(vec3 P, vec3 hz) {
    vec3 rd = normalize(P - cameraPosition);
    float pix = length(fwidth(rd)), foot = length(fwidth(P.xy));
    // Double glazing: four faces mirror about 8% head on, most at a glance.
    float F = .1 + .9 * pow(1. - clamp(rd.z, 0., 1.), 5.);
    vec3 col = tHall(P, rd, pix);
    // Frosted safety bands across the full-height panes.
    float band = P.y < 2.6 ? max(tPulse(P.y - 1.04, .04, foot), tPulse(P.y - 1.46, .04, foot)) : 0.;
    col = mix(col, vec3(.1, .104, .104) + .3 * col, .4 * band);
    col *= (1. - F) * vec3(.8, .84, .82) * uTInterior;
    vec3 env = tEnv(P, vec3(rd.xy, -rd.z), pix, hz);
    // Rain blown in under the parapet runs down the lower panes and beads
    // the rest; each bead scatters the hall light and catches the lamps.
    float wet = clamp(uRain * 1.5 + .25, 0., 1.);
    float water = rivulets(P.xy, foot) * wet * (1. - smoothstep(2.2, 3.6, P.y));
    vec2 drop = droplets(P.xy + vec2(0., .4 * floor(P.x / 1.4)), foot) * wet * (.35 + .65 * (1. - smoothstep(3.2, 5.6, P.y)));
    col = mix(col, col * .7 + vec3(.012, .013, .014) + env * .25, drop.x);
    col += (vec3(.05, .06, .065) + .15 * T_LAMP) * water + (col * .8 + env * .15) * drop.y;
    return col + env * F;
  }
`;
function terminalGlass(level) {
  const m = new THREE.MeshStandardMaterial({ name: 'terminalGlass', color: 0x05070a, roughness: 0.05, metalness: 0 });
  m.userData.noUnify = true;
  level.mats.surfaceOf.set(m, 'glass');
  m.customProgramCacheKey = () => 'tideway-terminal-glass';
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uTime: Materials.unify.uTime, uRain: Materials.unify.uRain, uTInterior: { value: 1 },
      uTBoxMin: { value: hallBoxes.map(b => V(...b[0])) }, uTBoxMax: { value: hallBoxes.map(b => V(...b[1])) },
      uTBoxTint: { value: hallBoxes.map(b => new THREE.Vector4(...b[2], b[3])) },
    });
    shader.vertexShader = 'varying vec3 vTermW;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vTermW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = TERMINAL_GLSL + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_FOG
        vec3 tHz = fogColor;
      #else
        vec3 tHz = vec3(.03, .028, .03);
      #endif
      totalEmissiveRadiance += min(terminalGlass(vTermW, tHz), vec3(40.));`);
  };
  // The quay and its lamps mirror in the bands (Fresnel, from the quay's
  // probe), broken up by the rain beading and running on the outer face.
  return rainGlass(probeGlass(m, { f0: 0.045, strength: 1.15 }), { drops: 0.9, runs: 1.2 });
}

// Mullions with deep caps so the lit glass is cut into bays by shadow
// lines, transoms between them, a head channel under the soffit and a
// flashing with a drip under each run.
function curtainWall(d, runs) {
  const z = glassZ, plate = 0.025;
  for (const r of runs) {
    const h = r.y1 - r.y0, cy = (r.y0 + r.y1) / 2, n = r.mullions.length - 1;
    r.mullions.forEach((x, k) => {
      if (k === 0 || k === n) d.box(x + (k ? -0.03 : 0.03), cy, z - 0.04, 0.06, h, 0.08, anodised, 'powder');
      else {
        d.box(x, cy, z - plate / 2, 0.07, h, plate, anodised, 'powder');
        d.box(x, cy, z - plate - 0.0475, 0.045, h, 0.095, anodised, 'powder');
      }
    });
    for (const y of [r.y0 + 0.035, ...r.rails]) for (let k = 0; k < n; k++) {
      const a = r.mullions[k] + (k === 0 ? 0.06 : 0.035), b = r.mullions[k + 1] - (k === n - 1 ? 0.06 : 0.035);
      const ac = r.mullions[k] + (k === 0 ? 0.06 : 0.0225), bc = r.mullions[k + 1] - (k === n - 1 ? 0.06 : 0.0225);
      d.box((a + b) / 2, y, z - plate / 2, b - a, 0.07, plate, anodised, 'powder');
      d.box((ac + bc) / 2, y, z - plate - 0.03, bc - ac, 0.045, 0.06, anodised, 'powder');
    }
    const cx = (r.x0 + r.x1) / 2, w = r.x1 - r.x0;
    d.box(cx, (r.y1 + TW.soffit) / 2, z - 0.04, w, TW.soffit - r.y1, 0.08, anodised, 'powder');
    d.box(cx, r.y0 - 0.02, TW.face - 0.06, w + 0.02, 0.04, 0.12, 0x8c9396, 'metal');
    d.box(cx, r.y0 - 0.055, TW.face - 0.115, w + 0.02, 0.03, 0.01, 0x8c9396, 'metal');
  }
}

// The parapet in front of the eave: a lower band, a shadow reveal and the
// sign band, the soffit back to the wall and returns at both ends.
function parapetFaces() {
  const g = [], L = 2 * TW.x, z = TW.para, back = TW.face - z;
  const front = (y0, y1, zz) => g.push(new THREE.PlaneGeometry(L, y1 - y0).rotateY(Math.PI).translate(0, (y0 + y1) / 2, zz));
  front(TW.soffit, 5.24, z);
  front(5.24, 5.28, z + 0.025);
  front(5.28, TW.top, z);
  g.push(new THREE.PlaneGeometry(L, 0.025).rotateX(-halfPi).translate(0, 5.24, z + 0.0125));
  g.push(new THREE.PlaneGeometry(L, 0.025).rotateX(halfPi).translate(0, 5.28, z + 0.0125));
  g.push(new THREE.PlaneGeometry(L, back).rotateX(halfPi).translate(0, TW.soffit, z + back / 2));
  for (const s of sides) g.push(new THREE.PlaneGeometry(back, TW.top - TW.soffit).rotateY(s * halfPi)
    .translate(s * TW.x, (TW.soffit + TW.top) / 2, z + back / 2));
  return g;
}

// Folded aluminium coping in 2.95 m sections with joint straps, a front
// drip clear of the face, and air terminals for the lightning protection.
function coping(d) {
  const n = 14, L = 2 * TW.x / n, zc = TW.para + 0.1, y = TW.top;
  for (let k = 0; k < n; k++) {
    const x = -TW.x + (k + 0.5) * L;
    d.box(x, y + 0.018, zc, L - 0.006, 0.036, 0.32, galvanised, 'metal');
    d.box(x, y - 0.049, TW.para - 0.06, L - 0.006, 0.098, 0.01, galvanised, 'metal');
    d.box(x, y - 0.029, zc + 0.155, L - 0.006, 0.058, 0.01, galvanised, 'metal');
    if (k) {
      d.box(x - L / 2, y + 0.02, zc, 0.12, 0.044, 0.34, 0x7d8588, 'metal');
      d.box(x - L / 2, y - 0.052, TW.para - 0.067, 0.12, 0.1, 0.014, 0x7d8588, 'metal');
    }
    if (k % 2) {
      d.rod([x, y + 0.036, zc], [x, y + 0.56, zc], 0.008, 0xa8784a, 'metal', 5);
      d.box(x, y + 0.05, zc, 0.07, 0.03, 0.07, 0x6d7275, 'metal');
    }
  }
}

// The soffit's linear wall-washer between the posts.
function soffitLight(d) {
  const stops = [-TW.x + 0.3, ...platformPosts.flatMap(p => [p - 0.33, p + 0.33]), TW.x - 0.3];
  for (let i = 0; i < stops.length; i += 2) {
    const a = stops[i], b = stops[i + 1], cx = (a + b) / 2;
    d.box(cx, TW.soffit - 0.015, -10.4, b - a, 0.03, 0.09, 0xd8dbd8, 'powder');
    d.box(cx, TW.soffit - 0.031, -10.4, b - a - 0.02, 0.002, 0.05, glow(0xffe6c4, 2.2), 'light');
  }
}

// The quay entrance: an aluminium fascia and gutter round the canopy slab,
// a slatted soffit with six downlights, a portal frame round the opening
// with the sliding doors' operator housing and sensor, and four in-ground
// uplighters flush with the paving in front of it.
function entrance(d) {
  const x = gateOffset, z0 = -13.02, z1 = TW.face, alu = 0xa9b0b3, side0 = z0, side1 = TW.face - 0.13;
  d.box(x, 3.86, z0 - 0.025, 4.3, 0.38, 0.05, alu, 'glass');
  for (const s of sides) d.box(x + s * 2.125, 3.86, (side0 + side1) / 2, 0.05, 0.38, side1 - side0, alu, 'glass');
  d.box(x, 3.99, z0 + 0.1, 4.16, 0.08, 0.14, 0x5d6468, 'metal');
  for (let i = 0; i < 27; i++) d.box(x, 3.727, z1 - 0.06 - i * 0.1, 4.14, 0.018, 0.07, 0xc9ced0, 'powder');
  for (const zz of [-10.98, -12.3]) for (const dx of [-1.05, 0, 1.05]) {
    d.rod([x + dx, 3.705, zz], [x + dx, 3.718, zz], 0.08, 0xd5d9da, 'stainless', 16);
    d.rod([x + dx, 3.7, zz], [x + dx, 3.705, zz], 0.058, glow(0xfff0d8, 3.4), 'light', 16);
  }
  for (const s of sides) d.box(x + s * 1.455, 1.67, TW.face - 0.03, 0.13, 3.34, 0.06, 0x8e969a, 'glass');
  d.box(x, 3.395, TW.face - 0.03, 3.04, 0.11, 0.06, 0x8e969a, 'glass');
  d.box(x, 3.515, TW.face - 0.06, 3.04, 0.13, 0.12, 0x33383b, 'powder');
  d.box(x, 3.44, TW.face - 0.09, 0.16, 0.03, 0.05, 0x111314, 'laminate');
  d.box(x + 0.05, 3.4235, TW.face - 0.1, 0.012, 0.003, 0.012, glow(0x3cff6a, 2), 'light');
  // The canopy stay's wall plate, whose bolts weep rust down the concrete.
  d.box(x + 1.83, 2.87, TW.face - 0.01, 0.2, 0.3, 0.02, 0x4a4f53, 'metal');
  for (const u of sides) for (const v of sides) d.bolt(x + 1.83 + u * 0.065, 2.87 + v * 0.1, TW.face - 0.02, 0.012, 0x6d7275, 0, 0, -1);
  // In-ground wall grazers at the foot of the frontage, out of the walking
  // line: one each side of the doors on the precast and one at the foot of
  // each post casing, 0.25 m off the wall. A dark recess ring, a stainless
  // bezel 4 mm proud, a toughened lens set just below it and the lamp's
  // bright core under the glass; each washes the wall above it (a baked
  // light held out from the face, so the wash is broad, not a hot spot).
  for (const p of [0.6, 1.28, 4.89, 5.55]) {
    const z = TW.face - 0.25;
    d.rod([p, -0.002, z], [p, 0.002, z], 0.115, 0x0b0c0d, 'rubber', 24);
    d.add(new THREE.RingGeometry(0.078, 0.104, 28).rotateX(-halfPi).translate(p, 0.004, z), 0xb9c0c3, 'stainless');
    d.rod([p, 0.001, z], [p, 0.0042, z], 0.104, 0x9ea4a6, 'stainless', 28);
    d.add(new THREE.CircleGeometry(0.078, 28).rotateX(-halfPi).translate(p, 0.0045, z), 0x1d2a30, 'glass');
    d.add(new THREE.CircleGeometry(0.03, 16).rotateX(-halfPi).translate(p, 0.0047, z), glow(0xfff1dc, 7), 'light');
    d.add(new THREE.RingGeometry(0.03, 0.06, 20).rotateX(-halfPi).translate(p, 0.0046, z), glow(0xffe8c8, 1.4), 'light');
    d.level.interiorLight(p, 1.5, z - 0.35, 0xfff1dc, 1.4, 3.2);
  }
}

// A cast downpipe from a rainwater head under the sill flashing (fed
// through the wall from the roof gutter) to a back-inlet gully at the foot,
// clipped to the wall at each socket.
function downpipe(d, x) {
  const z = TW.face - 0.075, r = 0.055, c = 0x3a4246, clip = 0x2a2f32;
  d.box(x, 3.36, z - 0.01, 0.3, 0.26, 0.2, c, 'metal');
  d.box(x, 3.5, z - 0.01, 0.34, 0.03, 0.22, c, 'metal');
  lathe(d, x, 3.1, z, [[r, 0], [r, 0.02], [0.1, 0.13], [0.1, 0.14]], c, 'metal', 14);
  d.rod([x, 0.06, z], [x, 3.1, z], r, c, 'metal', 14);
  for (const y of [0.95, 2.15]) {
    d.rod([x, y - 0.03, z], [x, y + 0.05, z], r + 0.008, c, 'metal', 14);
    d.rod([x, y - 0.01, z], [x, y + 0.03, z], r + 0.014, clip, 'metal', 14);
    d.box(x, y + 0.01, TW.face - 0.008, 0.2, 0.05, 0.016, clip, 'metal');
    d.box(x, y + 0.01, TW.face - 0.0175, 0.03, 0.03, 0.007, clip, 'metal');
    for (const s of sides) d.bolt(x + s * 0.08, y + 0.01, TW.face - 0.016, 0.009, 0x6d7275, 0, 0, -1);
  }
  d.rod([x, 0.014, z], [x, 0.07, z], r + 0.02, c, 'metal', 14);
  d.box(x, 0.007, TW.face - 0.15, 0.32, 0.014, 0.3, 0x1f2224, 'metal');
  for (let i = -3; i <= 3; i++) d.box(x + i * 0.04, 0.0145, TW.face - 0.16, 0.018, 0.002, 0.24, 0x070808, 'laminate');
}

// An air handling unit on levelled dunnage, its maintenance walkway and
// guardrail on the open side, and the supply duct dropping into the roof.
function ahu(d, x, z0, L, W, H, seed) {
  const z1 = z0 + W, zc = z0 + W / 2, yb = roofY(z1) + 0.3, top = yb + H;
  for (const zz of [z0 + 0.2, z1 - 0.2]) {
    d.box(x, yb - 0.08, zz, L + 0.4, 0.16, 0.1, galvanised, 'metal');
    for (const u of [-L / 2, 0, L / 2]) {
      const yr = roofY(zz);
      d.box(x + u, (yr + yb - 0.16) / 2, zz, 0.1, yb - 0.16 - yr, 0.1, galvanised, 'metal');
      d.box(x + u, yr + 0.01, zz, 0.26, 0.02, 0.26, galvanised, 'metal');
    }
  }
  d.box(x, yb + 0.05, zc, L + 0.02, 0.1, W + 0.02, 0x3b4043, 'powder');
  d.box(x, yb + 0.1 + (H - 0.1) / 2, zc, L, H - 0.1, W, plantGrey, 'powder');
  d.box(x, top + 0.02, zc, L + 0.1, 0.04, W + 0.1, 0x9da39f, 'powder');
  // Panel seams, access doors with handles and hinges, an intake louvre at
  // the west end, a lamp over the doors and the fan's discharge on top.
  const n = Math.max(3, Math.round(L / 1.05)), pw = L / n, zf = z0 - 0.006, mid = yb + 0.1 + (H - 0.1) / 2;
  for (let i = 1; i < n; i++) d.box(x - L / 2 + i * pw, mid, zf, 0.022, H - 0.14, 0.012, 0x737975, 'powder');
  panelRuns(x - L / 2, x + L / 2, n, 0.022, 0.02, (a, b) => {
    d.box((a + b) / 2, yb + 0.1 + (H - 0.1) * 0.55, zf, b - a, 0.02, 0.012, 0x737975, 'powder');
  });
  for (let i = 1; i < n; i++) if (hash(i, seed) > 0.4) {
    const cx = x - L / 2 + (i + 0.5) * pw;
    for (const y of [yb + 0.45, top - 0.35]) {
      d.box(cx + pw / 2 - 0.12, y, z0 - 0.02, 0.035, 0.16, 0.03, 0x1e2122, 'metal');
      d.box(cx - pw / 2 + 0.05, y, z0 - 0.015, 0.04, 0.12, 0.02, 0x4d5356, 'metal');
    }
  }
  const lx = x - L / 2 + pw / 2;
  d.box(lx, mid, z0 - 0.03, pw - 0.1, H - 0.3, 0.05, 0x24292b, 'powder');
  for (let k = 0; k < Math.floor((H - 0.4) / 0.1); k++) d.box(lx, yb + 0.3 + k * 0.1, z0 - 0.075, pw - 0.14, 0.012, 0.09, 0x9aa09d, 'powder', 0, 0, -0.6);
  d.box(x - L / 2 + pw * 1.5, top - 0.18, z0 - 0.04, 0.22, 0.12, 0.07, 0x2a2e30, 'powder');
  d.box(x - L / 2 + pw * 1.5, top - 0.18, z0 - 0.0765, 0.17, 0.075, 0.003, glow(0xffd9a0, 2.4), 'light');
  const fx = x + L / 2 - 0.7;
  d.rod([fx, top + 0.04, zc], [fx, top + 0.4, zc], 0.38, 0x8f9694, 'metal', 20);
  d.rod([fx, top + 0.4, zc], [fx, top + 0.405, zc], 0.34, 0x0e1011, 'laminate', 20);
  d.rod([fx, top + 0.405, zc], [fx, top + 0.44, zc], 0.385, 0x6d7472, 'metal', 20);
  // Supply duct: out of the east end, insulated and clad, down to a curb.
  const ex = x + L / 2, dy = yb + 0.75, yr = roofY(zc - 0.36);
  d.box(ex + 0.35, dy, zc, 0.7, 0.5, 0.7, 0xa3aaab, 'metal');
  d.box(ex + 1.0, (yr + dy + 0.26) / 2, zc, 0.6, dy + 0.26 - yr, 0.72, 0xa3aaab, 'metal');
  d.box(ex + 1.0, yr + 0.15, zc, 0.82, 0.3, 0.92, 0x7e8687, 'metal');
  for (const u of [0.25, 0.65]) d.box(ex + u, dy, zc, 0.03, 0.52, 0.72, 0xc2c8c9, 'metal');
  // Walkway and guardrail.
  const wz0 = z0 - 1, wz1 = z0 - 0.08, wy = yb - 0.02, wx0 = x - L / 2 - 0.3, wx1 = x + L / 2 + 0.3;
  d.box(x, wy - 0.02, (wz0 + wz1) / 2, wx1 - wx0, 0.04, wz1 - wz0, 0x737b7e, 'metal');
  d.box(x, wy - 0.095, wz0 + 0.03, wx1 - wx0, 0.11, 0.06, galvanised, 'metal');
  for (let px = wx0 + 0.1; px <= wx1; px += 1.5) for (const zz of [wz0 + 0.05, wz1 - 0.05]) {
    const yr2 = roofY(zz);
    d.box(px, (yr2 + wy - 0.15) / 2, zz, 0.07, wy - 0.15 - yr2, 0.07, galvanised, 'metal');
  }
  const path = [[wx0, wz1], [wx0, wz0], [wx1, wz0], [wx1, wz1]];
  for (let i = 0; i < 3; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], len = Math.hypot(bx - ax, bz - az), m = Math.ceil(len / 1.2);
    for (let k = i ? 1 : 0; k <= m; k++) d.box(lerp(ax, bx, k / m), wy + 0.55, lerp(az, bz, k / m), 0.045, 1.1, 0.045, galvanised, 'metal');
    bar(d, [ax, wy + 1.1, az], [bx, wy + 1.1, bz], 0.048, 0.048, galvanised, 'metal');
    bar(d, [ax, wy + 0.55, az], [bx, wy + 0.55, bz], 0.034, 0.034, galvanised, 'metal');
    bar(d, [ax, wy + 0.075, az], [bx, wy + 0.075, bz], 0.012, 0.15, galvanised, 'metal');
  }
}

// An air-cooled condenser bank: a low cabinet of finned coils on rails,
// three fans under round guards on top, and the refrigerant lines in an
// insulated bundle to a roof penetration. Its silhouette is low and
// toothed where the air handler's is a tall box with a guardrail.
function condensers(d, x, z0, L, W, H) {
  const zc = z0 + W / 2, yb = roofY(z0 + W) + 0.22, top = yb + H;
  for (const zz of [z0 + 0.15, z0 + W - 0.15]) {
    d.box(x, yb - 0.06, zz, L + 0.3, 0.12, 0.12, galvanised, 'metal');
    for (const u of [-L / 2 + 0.2, L / 2 - 0.2]) {
      const yr = roofY(zz);
      d.box(x + u, (yr + yb - 0.12) / 2, zz, 0.1, yb - 0.12 - yr, 0.1, galvanised, 'metal');
    }
  }
  d.box(x, yb + 0.06, zc, L, 0.12, W, 0x5e6466, 'powder');
  d.box(x, top - 0.05, zc, L, 0.1, W, 0xb7bcb8, 'powder');
  // Coil faces: dark fins behind a light frame, with corner posts.
  for (const k of sides) {
    const zf = zc + k * (W / 2 - 0.02);
    d.box(x, (yb + 0.12 + top - 0.1) / 2, zf, L - 0.1, H - 0.22, 0.03, 0x2b3032, 'metal');
    for (let i = 0; i < Math.round(L / 0.06); i++) d.box(x - L / 2 + 0.08 + i * 0.06, (yb + 0.12 + top - 0.1) / 2, zf + k * 0.018, 0.012, H - 0.26, 0.008, 0x4d5458, 'metal');
    for (const u of [-L / 2, -L / 6, L / 6, L / 2]) d.box(x + u, (yb + top) / 2, zf, 0.05, H, 0.06, 0xb7bcb8, 'powder');
  }
  for (const u of sides) d.box(x + u * L / 2, (yb + top) / 2, zc, 0.03, H, W, 0xaeb3af, 'powder');
  // Fans: a spun shroud, the dark opening and a wire guard over it.
  for (let i = 0; i < 3; i++) {
    const fx = x + (i - 1) * L / 3;
    lathe(d, fx, top, zc, [[0.52, 0], [0.5, 0.06], [0.48, 0.2], [0.5, 0.22]], 0xa9aeab, 'metal', 24);
    d.add(new THREE.CircleGeometry(0.47, 24).rotateX(-halfPi).translate(fx, top + 0.12, zc), 0x111314, 'laminate');
    for (const r of [0.16, 0.32, 0.46]) d.add(new THREE.TorusGeometry(r, 0.006, 3, 24).rotateX(halfPi).translate(fx, top + 0.22, zc), 0x8c9296, 'metal');
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 4;
      d.rod([fx - 0.48 * Math.cos(a), top + 0.22, zc - 0.48 * Math.sin(a)], [fx + 0.48 * Math.cos(a), top + 0.22, zc + 0.48 * Math.sin(a)], 0.006, 0x8c9296, 'metal', 4);
    }
  }
  // Refrigerant lines: an insulated bundle off the west end, down to a
  // weathered penetration box on the roof.
  const px = x - L / 2 - 0.45, pz = zc + 0.2, yr = roofY(pz);
  d.pipe([[x - L / 2, yb + 0.35, zc], [px + 0.1, yb + 0.35, zc], [px, yb + 0.1, pz - 0.1], [px, yr + 0.3, pz]], 0.06, 0x1c1e1f, 'rubber', 8, 12);
  d.box(px, yr + 0.12, pz, 0.36, 0.24, 0.36, 0x7e8687, 'metal');
}

// A sectional GRP cold water tank on its steel base: 1 m moulded panels
// with their dimples and flanges, a lid with an access hatch, the vent
// and overflow, and a cat ladder up one side.
function panelTank(d, x, z, n, m, h) {
  const yb = roofY(z + m / 2) + 0.32, top = yb + h, grp = 0x8d9a92;
  for (const zz of [z - m / 2 + 0.2, z, z + m / 2 - 0.2]) {
    d.box(x, yb - 0.08, zz, n + 0.2, 0.16, 0.12, 0x4c5356, 'metal');
    const yr = roofY(zz);
    for (const u of [-n / 2, n / 2]) d.box(x + u, (yr + yb - 0.16) / 2, zz, 0.12, yb - 0.16 - yr, 0.12, 0x4c5356, 'metal');
  }
  d.box(x, (yb + top) / 2, z, n, h, m, grp, 'powder');
  // Panel flanges on a 1 m grid on the faces seen from the quay and sides.
  for (let i = 1; i < n; i++) d.box(x - n / 2 + i, (yb + top) / 2, z - m / 2 - 0.02, 0.05, h, 0.04, 0x7c8881, 'powder');
  panelRuns(x - n / 2, x + n / 2, n, 0.05, 0, (a, b) => {
    for (let j = 1; j < h; j++) d.box((a + b) / 2, yb + j, z - m / 2 - 0.02, b - a, 0.05, 0.04, 0x7c8881, 'powder');
  });
  for (let i = 0; i < n; i++) for (let j = 0; j < Math.ceil(h); j++) {
    const cy = yb + Math.min(h, j + 0.5);
    if (cy > top - 0.2) continue;
    d.box(x - n / 2 + i + 0.5, cy, z - m / 2 - 0.006, 0.6, 0.6, 0.012, 0x95a29a, 'powder', 0.004);
  }
  for (const k of sides) d.box(x + k * (n / 2 + 0.02), (yb + top) / 2, z, 0.04, h, m, 0x86928b, 'powder');
  d.box(x, top + 0.03, z, n + 0.06, 0.06, m + 0.06, 0x7c8881, 'powder');
  d.box(x + n / 4, top + 0.09, z, 0.6, 0.06, 0.6, 0x6f7a74, 'powder');
  d.rod([x - n / 4, top + 0.06, z], [x - n / 4, top + 0.5, z], 0.05, 0xd4d8d4, 'laminate', 10);
  lathe(d, x - n / 4, top + 0.5, z, [[0.05, 0], [0.12, 0.02], [0.1, 0.08], [0, 0.1]], 0xd4d8d4, 'laminate', 10);
  // Cat ladder on the east end.
  for (const k of sides) d.box(x + n / 2 + 0.12, (yb + top + 0.9) / 2, z + k * 0.2, 0.04, top + 0.9 - yb, 0.04, galvanised, 'metal');
  for (let y = yb + 0.25; y < top + 0.85; y += 0.28) d.rod([x + n / 2 + 0.12, y, z - 0.2], [x + n / 2 + 0.12, y, z + 0.2], 0.012, galvanised, 'metal', 4);
}

// Plant on the harbour slope of the roof, tall enough to show over the
// parapet from the promenade: an air handler west, a condenser bank and a
// water tank east (different outlines, not a mirrored pair), extract fans
// on upstands, a cluster of flues with rain caps and guys, and a mast
// with antennas.
function roofPlant(d) {
  ahu(d, -8.3, -6.6, 4.8, 1.7, 1.75, 1);
  condensers(d, 7.4, -7.6, 4.4, 1.3, 1.05);
  panelTank(d, 11.6, -6.4, 2, 2, 1.6);
  for (const [x, z] of [[-2.6, -8.1], [1.6, -7.4], [13.4, -8.5], [-13.8, -7.7]]) {
    const yb = roofY(z - 0.35), top = roofY(z + 0.35) + 0.5;
    d.box(x, (yb + top) / 2, z, 0.72, top - yb, 0.72, 0x8b9293, 'metal');
    lathe(d, x, top, z, [[0.2, 0], [0.2, 0.32], [0.44, 0.34], [0.46, 0.4], [0.38, 0.56], [0.2, 0.64], [0, 0.66]], galvanised, 'metal', 20);
  }
  for (const [x, z, h, r] of [[3.3, -3.4, 2.8, 0.09], [3.75, -3.6, 3.3, 0.12], [4.2, -3.3, 2.4, 0.075]]) {
    const y0 = roofY(z), y1 = y0 + h;
    lathe(d, x, y0, z, [[r + 0.12, 0], [r + 0.02, 0.18], [r + 0.01, 0.2]], 0x6d7477, 'metal', 14);
    d.rod([x, y0, z], [x, y1, z], r, 0xc5cbcc, 'stainless', 14);
    lathe(d, x, y1 + 0.06, z, [[0.012, -0.06], [r * 2.4, 0], [r * 2.4, 0.03], [0, 0.15]], 0xc5cbcc, 'stainless', 14);
    for (const s of sides) d.rod([x + s * r * 0.7, y1 - 0.01, z], [x + s * r * 0.7, y1 + 0.07, z], 0.006, 0xc5cbcc, 'stainless', 4);
    for (let k = 0; k < 3; k++) {
      const a = k * tau / 3 + x, gx = x + 1.3 * Math.cos(a), gz = z + 1.3 * Math.sin(a);
      d.rod([x, y0 + h * 0.7, z], [gx, roofY(gz) + 0.02, gz], 0.006, galvanised, 'wire', 4);
    }
  }
  // The antenna mast stands at the east end, where it no longer stands in
  // front of the ASTORIA sign seen from the promenade, and carries no red
  // light: at 12 m it needs none (the cranes' and the tallest tower's are
  // the only reds left).
  const mx = 15.2, mz = -3.6, my = roofY(mz);
  d.box(mx, my + 0.06, mz, 0.7, 0.12, 0.7, 0x5a6164, 'metal');
  d.rod([mx, my, mz], [mx, my + 4.6, mz], 0.05, galvanised, 'metal', 10);
  for (let k = 0; k < 3; k++) {
    const a = k * tau / 3 + 0.3;
    d.box(mx + 0.17 * Math.cos(a), my + 4.0, mz + 0.17 * Math.sin(a), 0.16, 1, 0.07, 0xd9dcda, 'powder', 0, -a);
  }
  d.rod([mx, my + 4.6, mz], [mx, my + 4.7, mz], 0.06, 0x6d7275, 'metal', 10);
}

// Ductile iron cover in the pavement, measured out from the H marker.
// Clipped corners, lifting key socket and raised treads in worn yellow.
function hydrantCover(d, x, z) {
  const plate = (w, h, y, color) => {
    const cut = 0.033;
    const corners = [[-w + cut, -h], [w - cut, -h], [w, -h + cut], [w, h - cut],
      [w - cut, h], [-w + cut, h], [-w, h - cut], [-w, -h + cut]];
    const shape = new THREE.Shape(corners.map(([u, v]) => new THREE.Vector2(u, v)));
    d.add(new THREE.ShapeGeometry(shape).rotateX(-halfPi).translate(x, y, z), color, 'metal');
  };
  plate(0.147, 0.224, 0.001, castIron);
  plate(0.136, 0.212, 0.002, 0xb28532);
  const iron = 0x4a4035;
  letters(d, 'FH', 0.072, 0.015, iron, (u, v) => [x + u, 0.003, z - 0.086 - v], 'metal');
  d.add(new THREE.CircleGeometry(0.022, 12).rotateX(-halfPi).translate(x, 0.003, z), 0x141414, 'metal');
  for (const s of sides) d.box(x, 0.003, z + s * 0.029, 0.012, 0.002, 0.017, castIron, 'metal');
  for (const v of [-0.177, -0.116, -0.055, 0.055, 0.184]) for (const s of sides) {
    d.box(x + s * 0.064, 0.0035, z - v, 0.104, 0.003, 0.014, iron, 'metal', 0, 0.25 * s);
  }
}

// What a working frontage collects between its posters: the fire brigade's
// dry riser inlet by the west door with the alarm sounder over it, the
// electricity intake's meter cabinet, a defibrillator cabinet, a hydrant
// plate at the east corner, and two clerestory panes given over to
// louvred smoke vents. All within 0.13 m of the wall below 2.1 m.
function facadeServices(d) {
  const z0 = TW.face;
  // u runs to the right of someone facing the wall from the quay (-x).
  const face = (x, yb, dz) => (u, v) => [x - u, yb + v, z0 - dz];
  {
    // Dry riser inlet: a white steel cabinet with a wired-glass window onto
    // its two brass inlets, lettered in red.
    const x = -13.1, yb = 0.55, w = 0.62, h = 0.56, dep = 0.11;
    d.box(x, yb + h / 2, z0 - dep / 2, w, h, dep, 0xe6e6e0, 'powder', 0.006);
    d.box(x, yb + h / 2, z0 - dep - 0.001, w - 0.03, h - 0.03, 0.002, 0xd9d9d2, 'powder');
    d.box(x, yb + 0.17, z0 - dep - 0.0025, 0.44, 0.22, 0.002, 0x24292c, 'glass');
    for (const k of sides) {
      d.add(new THREE.CircleGeometry(0.05, 18).rotateY(Math.PI).translate(x + k * 0.11, yb + 0.17, z0 - dep - 0.004), 0xb08a3e, 'metal');
      d.add(new THREE.CircleGeometry(0.026, 14).rotateY(Math.PI).translate(x + k * 0.11, yb + 0.17, z0 - dep - 0.0046), 0x5d4a22, 'metal');
    }
    d.box(x + 0.27, yb + 0.33, z0 - dep - 0.006, 0.02, 0.05, 0.008, 0x2a2d2f, 'metal');
    letters(d, 'DRY RISER', 0.07, 0.012, 0xb3231d, face(x, yb + 0.43, dep + 0.0026));
    letters(d, 'INLET', 0.07, 0.012, 0xb3231d, face(x, yb + 0.33, dep + 0.0026));
    // The sounder: a red bell housing on a white base, above the door head.
    const sx = -12.72, sy = 3.06;
    d.box(sx, sy, z0 - 0.006, 0.2, 0.2, 0.012, 0xe2e2dc, 'powder', 0.01);
    d.add(new THREE.CylinderGeometry(0.085, 0.09, 0.06, 20).rotateX(halfPi).translate(sx, sy, z0 - 0.042), 0xa31c16, 'paint');
    d.add(new THREE.CircleGeometry(0.03, 12).rotateY(Math.PI).translate(sx, sy, z0 - 0.0725), 0x6e120e, 'paint');
  }
  {
    // The electricity intake's meter cabinet, semi-recessed GRP.
    const x = -9.86, yb = 0.58, w = 0.44, h = 0.58;
    d.box(x, yb + h / 2, z0 - 0.03, w, h, 0.06, 0xd3cfc2, 'laminate', 0.01);
    d.box(x, yb + h / 2, z0 - 0.061, w - 0.04, h - 0.04, 0.002, 0xc9c5b8, 'laminate');
    d.box(x, yb + 0.4, z0 - 0.063, 0.14, 0.07, 0.002, 0x2a3033, 'glass');
    d.box(x + 0.16, yb + 0.27, z0 - 0.064, 0.026, 0.026, 0.004, 0x3a3d3f, 'metal');
    letters(d, 'ELECTRIC', 0.03, 0.006, 0x3a3a36, face(x, yb + 0.18, 0.0625));
  }
  {
    // Public-access defibrillator: a green cabinet with a white heart and
    // cross, a window onto the unit, its status lamp and the letters.
    const x = 15.85, yb = 1.05, w = 0.42, h = 0.56, dep = 0.12, green = 0x0e7a44;
    d.box(x, yb + h / 2, z0 - dep / 2, w, h, dep, green, 'powder', 0.012);
    d.box(x, yb + 0.21, z0 - dep - 0.0015, 0.3, 0.24, 0.002, 0x1b2a24, 'glass');
    d.box(x, yb + 0.21, z0 - dep - 0.003, 0.16, 0.12, 0.002, 0xd8b21c, 'enamel');
    const hy = yb + 0.43, white = 0xf2f4ef;
    // A single die-cut heart. The green cross is the cabinet behind it.
    const heart = new THREE.Shape();
    heart.moveTo(0, 0.031);
    heart.bezierCurveTo(-0.027, 0.075, -0.093, 0.038, -0.063, -0.008);
    heart.lineTo(0, -0.07);
    heart.lineTo(0.063, -0.008);
    heart.bezierCurveTo(0.093, 0.038, 0.027, 0.075, 0, 0.031);
    heart.holes.push(new THREE.Path([
      [-8, -25], [8, -25], [8, -8], [25, -8], [25, 8], [8, 8],
      [8, 25], [-8, 25], [-8, 8], [-25, 8], [-25, -8], [-8, -8],
    ].map(([u, v]) => new THREE.Vector2(u / 1000, (v - 2) / 1000))));
    d.add(new THREE.ShapeGeometry(heart, 6).rotateY(Math.PI).translate(x, hy, z0 - dep - 0.002), white, 'enamel');
    letters(d, 'AED', 0.045, 0.009, white, face(x, yb + 0.035, dep + 0.002));
    d.box(x + 0.17, yb + h - 0.04, z0 - dep - 0.002, 0.012, 0.012, 0.004, glow(0x3cff7a, 2), 'light');
  }
  {
    // Hydrant plate: yellow, a black H with the main size over the bar and
    // the distance under it.
    const x = 19.05, yb = 0.62, ink = 0x141414, f = face(x, yb, 0.009), distance = 4;
    d.box(x, yb + 0.095, z0 - 0.004, 0.15, 0.19, 0.008, 0xefc11a, 'enamel', 0.006);
    for (const k of sides) d.box(x + k * 0.045, yb + 0.095, z0 - 0.0085, 0.018, 0.13, 0.001, ink, 'enamel');
    d.box(x, yb + 0.095, z0 - 0.0085, 0.072, 0.016, 0.001, ink, 'enamel');
    letters(d, '100', 0.026, 0.005, ink, (u, v) => f(u, v + 0.112));
    letters(d, String(distance), 0.026, 0.005, ink, (u, v) => f(u, v + 0.052));
    hydrantCover(d, x, z0 - distance);
  }
  // Smoke vents: one clerestory pane in each of two bays is a louvre, its
  // blades sloped out to shed the rain over a dark insulated back.
  for (const [a, b] of [[-8.275, -7.0475], [13.854, 15.146]]) {
    const x = (a + b) / 2, w = b - a - 0.07, y0 = TW.clr + 0.07, y1 = TW.head - 0.01;
    d.box(x, (y0 + y1) / 2, glassZ - 0.003, w, y1 - y0, 0.002, 0x0d0f10, 'laminate');
    for (let y = y0 + 0.05; y < y1 - 0.03; y += 0.1) d.box(x, y, glassZ - 0.05, w, 0.095, 0.006, 0x3b4144, 'powder', 0, 0, 0.75);
  }
}

function cctv(d, x, y, yaw) {
  const z = TW.para;
  d.box(x, y, z - 0.01, 0.1, 0.16, 0.02, 0xdfe2e0, 'powder');
  d.box(x, y, z - 0.17, 0.05, 0.05, 0.32, 0xdfe2e0, 'powder');
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.45, yaw, 0, 'YXZ')).setPosition(x, y - 0.08, z - 0.4);
  d.add(new THREE.BoxGeometry(0.12, 0.12, 0.34).applyMatrix4(m), 0xe9ebe8, 'powder');
  d.add(new THREE.BoxGeometry(0.16, 0.012, 0.42).translate(0, 0.07, -0.03).applyMatrix4(m), 0xe9ebe8, 'powder');
  d.add(new THREE.BoxGeometry(0.075, 0.075, 0.01).translate(0, 0, -0.172).applyMatrix4(m), 0x050607, 'glass');
}

// Small spots on short arms under the name, tipped up at the parapet,
// and the scallop each throws on it: an additive glow bright just over the
// fitting and widening and fading as it climbs.
function fasciaSpots(d, xs, y, z, top) {
  const pos = [], wash = [], h = top - y;
  for (const x of xs) {
    d.box(x, y - 0.02, z - 0.11, 0.03, 0.03, 0.22, 0x2c3134, 'powder');
    const m = new THREE.Matrix4().makeRotationX(0.42).setPosition(x, y + 0.02, z - 0.24);
    d.add(new THREE.CylinderGeometry(0.04, 0.045, 0.12, 10).applyMatrix4(m), 0x2c3134, 'powder');
    d.add(new THREE.CircleGeometry(0.032, 10).rotateX(-halfPi).translate(0, 0.061, 0).applyMatrix4(m), glow(0xffe4c4, 6), 'light');
    // One quad per fitting; the scallop is worked out per pixel from its
    // local (u metres across, v up the throw), so it shades as a smooth
    // gradient rather than a fan of Gouraud wedges.
    for (const [u, v] of [[-1.3, 0], [1.3, 0], [1.3, 1], [-1.3, 0], [1.3, 1], [-1.3, 1]]) {
      pos.push(x + u, y + v * h, z);
      wash.push(u, v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('wash', new THREE.Float32BufferAttribute(wash, 2));
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  m.userData.noUnify = true;
  m.customProgramCacheKey = () => 'tideway-fascia-wash';
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute vec2 wash;\nvarying vec2 vWash;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWash = wash;');
    // A 25 degree beam with a wide penumbra: a soft bright core just over
    // the lamp, spreading and fading as it climbs, its rim only a little
    // brighter than its middle.
    sh.fragmentShader = 'varying vec2 vWash;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float u = vWash.x, v = vWash.y, sig = .12 + .44 * v;
        float f = smoothstep(0., .14, v) * pow(max(1. - v, 0.), 1.6);
        float rim = (abs(u) - sig * 1.3) / .2;
        float k = .15 * f * exp(-u * u / (2. * sig * sig)) * (1. + .3 * exp(-rim * rim));
        diffuseColor.rgb = vec3(1., .86, .7) * k;
      }`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'tideway-fascia-wash';
  mesh.renderOrder = 2;
  d.level.group.add(mesh);
}

function terminalFacade(level, d) {
  const runs = facadeRuns(), pipes = [-12, -10.45, -6.15, 6.15, 10.45, 15.2];
  // The name in channel letters, TIDEWAY in the port's teal: face-lit
  // opal acrylic faces on dark returns, so each letter glows evenly and its
  // sides stay dark. Small spots under it wash the fascia in scallops.
  // Faces about half their first setting (the white under the halo
  // threshold, so the rain adds no glow round them), strokes slimmer (66 mm),
  // shallow 50 mm returns and the letters spaced wider (0.4 of the cap
  // height), so bloom and the returns seen edge-on from under the parapet
  // leave the counters and gaps of TERMINAL open.
  const feet = channelLetters(d, 'TIDEWAY FERRY TERMINAL', 0.6, 0.066, 0, 5.49, TW.para - 0.075, 0.05,
    i => i < 7 ? glow(0x46e6d6, 2.2) : glow(0xfff1df, 1.6), 0x0a0b0c, 0.4);
  fasciaSpots(d, Array.from({ length: 9 }, (_, i) => -6.6 + i * 1.65), 4.95, TW.para - 0.006, TW.top - 0.06);
  for (const x of [-4.5, 0, 4.5]) level.interiorLight(x, 5.4, TW.para - 0.5, 0xffe8cc, 2.2, 4);
  // Rain drips off the parapet's lower edge along the frontage, in front of
  // the glazing people walk past. Run east to west so the outer side of the
  // edge is tried first.
  (level.dripLines ??= []).push([TW.x, TW.para, -TW.x, TW.para, TW.soffit]);
  const mat = facadeMaterial(level, facadeWeather(runs, pipes, feet), runs.filter(r => !r.full).flatMap(r => r.mullions.slice(1, -1)));
  // The precast skin, 3 mm proud of the wall, cut round the glazing, the
  // doorways, the signs, the post casings and the service bays.
  const holes = [
    ...runs.map(r => [r.x0, r.x1, r.y0, r.y1]),
    ...platformPosts.map(p => [p - TW.cas, p + TW.cas, 0, TW.soffit]),
    [gateOffset - 1.4, gateOffset + 1.4, 0, 3.35], [-17, -14.2, 0, 3.15],
    [0.765, 5.435, 3.6, 4.69], [-17.42, -13.78, 3.725, 4.635],
    ...[-7.9, 7.9, 12.98].map(x => [x - 1.445, x + 1.445, 0.945, 3.435]),
    [-19.01, -17.69, 0, 3.82], [16.44, 17.76, 0, 3.82],
  ];
  const skin = rectsMinus(-20, 20, 0, TW.soffit, holes).map(([a, b, c, e]) =>
    new THREE.PlaneGeometry(b - a, e - c).rotateY(Math.PI).translate((a + b) / 2, (c + e) / 2, glassZ));
  level.mesh(mat, mergeGeometries([...skin, ...parapetFaces()]), { worldUV: 2, cast: false });
  // The full-height bay is real glass into the concourse (TidewayHall
  // quayGlazing), so only the clerestory bands keep the drawn interior.
  const panes = runs.filter(r => !r.full).map(r => new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0).rotateY(Math.PI)
    .translate((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, glassZ));
  level.mesh(terminalGlass(level), mergeGeometries(panes), { cast: false });
  // The full-height bay is a glazed screen on the walkway: a frosted
  // broken line at both Approved Document K heights (7.4c allows a band of
  // broken lines for both), 925 mm and 1.5 m, rather than a row of
  // identical logos (TidewayArtwork).
  for (const r of runs.filter(r => r.full)) for (const floor of [0, 0.575]) marksFor(level).pane(new THREE.Matrix4().makeTranslation(0, 0, glassZ),
    (r.x0 + r.x1) / 2, r.x1 - r.x0, { floor, logos: false, skip: r.mullions.map(x => [x - 0.06, x + 0.06]) });
  curtainWall(d, runs);
  coping(d);
  soffitLight(d);
  entrance(d);
  roofPlant(d);
  for (const x of pipes) downpipe(d, x);
  for (const x of [-6.6, 6.6]) cctv(d, x, 5.95, x * 0.05);
  facadeServices(d);
  // A slot drain along the foot of the full-height glazing.
  const full = runs.find(r => r.full), cx = (full.x0 + full.x1) / 2, w = full.x1 - full.x0 - 0.1;
  d.box(cx, 0.006, TW.face - 0.09, w, 0.012, 0.16, 0x1f2224, 'metal');
  for (let i = 0, n = Math.floor(w / 0.1); i < n; i++) d.box(cx - w / 2 + (i + 0.5) * w / n, 0.0125, TW.face - 0.09, 0.05, 0.002, 0.1, 0x070808, 'laminate');
}

// ---------------------------------------------------------------- forecourt facades
// The hall's gable walls on the two forecourts were bare navy between
// the doors, the lit route board and the fins. They get trapezoidal
// profiled steel in mid blue-grey as ferry terminal sheds are clad, with
// laps, fixings and the rust that runs from a few of them, 3000 K
// wall-packs that pool light on the wall and paving, a floodlight over
// each forecourt, downpipes with shoes into a slot drain along the foot,
// a camera, a fire exit and its signs. Nothing below 2.1 m stands more
// than 0.15 m off the wall.
const FORE = { face: 20.19, y0: 0.556, y1: 5.13 };
// Solid runs of each gable between its doors (as dressed in TidewayDetail),
// the oak fins either side of the route board, and the board's frame.
const foreRuns = s => s > 0 ? [[-9.98, -7.73], [-4.07, 9.98]] : [[-9.98, -7.92], [-4.88, 4.07], [7.73, 9.98]];
const foreSign = s => s > 0 ? [-2.185, 2.185, 1.49, 2.75] : [-2.185, 2.185, 0.97, 3.27];
const foreFins = [-2.768, 2.768];
const forePacks = s => s > 0 ? [-8.85, -3.35, 6.3] : [-8.95, -3.75, 8.85];
const foreExit = s => s > 0 ? 6.3 : 8.85;
const forePipes = s => s > 0 ? [-9.4, 9.35] : [-9.4, 3.35];

function foreZones(s) {
  const zones = [];
  for (const [a, b] of foreRuns(s)) {
    // Clear of the opal posts that close each run.
    let parts = [[a + 0.345, b - 0.345]];
    for (const f of foreFins) parts = parts.flatMap(([u, v]) => f + 0.2 <= u || f - 0.2 >= v ? [[u, v]]
      : [[u, f - 0.2], [f + 0.2, v]].filter(([p, q]) => q - p > 0.1));
    zones.push(...parts);
  }
  return zones;
}

// One rectangle of profiled sheet on a gable, a to b along the wall and
// c to e up, its troughs `off` metres out. Ribs are on a world grid, so they
// line up across the openings; each 0.9 m sheet is a shade apart and the odd
// one is a newer replacement. The sheet is cut into rows so its vertex
// colours carry the weathering: a splash of dirt at the foot, grime under
// the closer, dirt washed down the troughs from the fixings, the shadow under
// the end lap, and the darker web where one sheet rides over the next (it
// was a 4 mm box, which broke into dashes at any distance). Parts go to
// `parts` for the cladding's own material.
function cladRect(parts, s, a, b, c, e, { off = 0.004, tone = RIB.color, seed = 0, lapAbove = false } = {}) {
  const out = x => s * (FORE.face + x), P = RIB.pitch, W = 4 * P;
  const n = Math.max(1, Math.ceil((e - c) / 0.35));
  const ys = [...new Set([c, e, ...Array.from({ length: n - 1 }, (_, i) => c + (i + 1) * (e - c) / n),
    ...foreRails.flatMap(y => [y - 0.035, y + 0.01]), foreLap - 0.035, foreLap + 0.015, FORE.y0 + 0.2])]
    .filter(y => y >= c && y <= e).sort((p, q) => p - q);
  // Dirt carried down a trough from the fixings at each rail above it.
  const washed = (k, y) => {
    const h = hash(k * 3 + 1, s * 17 + 211 + seed);
    if (h < 0.45) return 0;
    const len = 0.35 + 1.1 * hash(k, s * 5 + 97 + seed), amp = 0.1 + 0.32 * (h - 0.45) / 0.55;
    let w = 0;
    for (const r of foreRails) if (r === lapRail || k % 2 === 0) {
      const dd = r - 0.02 - y;
      if (dd > -0.02 && dd < len) w = Math.max(w, amp * (1 - Math.max(dd, 0) / len) ** 1.4);
    }
    return w;
  };
  // Long dark runs from the head flashing where the gutter overflows or
  // the flashing's joints leak, set by place along the wall (not by sheet)
  // so they carry on across the lap: each 0.5 m may hold one, 5 to 50 cm
  // wide, 0.8 m long to full height, wandering a little as it falls.
  const headRuns = (u, y) => {
    let w = 0;
    for (let m = Math.floor(u / 0.5) - 2; m <= Math.floor(u / 0.5) + 2; m++) {
      const h = hash(m, s * 13 + 307);
      if (h < 0.42) continue;
      const len = 0.8 + 3.8 * hash(m, s * 13 + 308) ** 1.6, dd = FORE.y1 - 0.05 - y;
      if (dd < 0 || dd > len) continue;
      const sig = 0.05 + 0.2 * hash(m, s * 13 + 309) ** 2, uc = (m + 0.15 + 0.7 * hash(m, s * 13 + 310)) * 0.5 + 0.04 * Math.sin(dd * 2.1 + m);
      const amp = 0.1 + 0.36 * (h - 0.42) / 0.58, t = dd / len;
      w = Math.max(w, amp * Math.exp(-(((u - uc) / (sig * (1 + 0.6 * t))) ** 2)) * (1 - t) ** 1.3 * smooth(0, 0.12, dd));
    }
    return w;
  };
  for (let sh = Math.floor(a / W); sh * W < b; sh++) {
    const sa = Math.max(a, sh * W), sb = Math.min(b, (sh + 1) * W), pos = [], nrm = [], col = [];
    if (sb - sa < 1e-4) continue;
    // Sheets differ more than a shade: some have chalked pale and flat in
    // the weather, the odd replacement is still deep and glossy, and each
    // carries its own share of the grime.
    const base = new THREE.Color(tone).multiplyScalar(0.84 + 0.26 * hash(sh, s + 71 + seed));
    const chalk = hash(sh, s * 7 + 977 + seed), fresh = hash(sh, s * 3 + 913 + seed) > 0.86, dirt = 0.6 + 0.8 * hash(sh, s * 11 + 431 + seed);
    if (fresh) base.lerp(new THREE.Color(tone).offsetHSL(0.01, 0.08, -0.01), 0.85);
    else if (chalk > 0.68) base.lerp(new THREE.Color(0x8b9196), 0.15 + 0.9 * (chalk - 0.68));
    for (let k = Math.floor(sa / P); k * P < sb; k++) for (let i = 0; i + 1 < RIB.prof.length; i++) {
      const [p0, q0] = RIB.prof[i], [p1, q1] = RIB.prof[i + 1], u0 = k * P + p0, u1 = k * P + p1;
      if (u1 <= sa || u0 >= sb) continue;
      const depth = u => off + RIB.depth * (q0 + (q1 - q0) * (u - u0) / (u1 - u0));
      const v0 = Math.max(u0, sa), v1 = Math.min(u1, sb), h0 = depth(v0), h1 = depth(v1);
      const len = Math.hypot(v1 - v0, h1 - h0), nx = s * (v1 - v0) / len, nz = -(h1 - h0) / len;
      // The falling web of each sheet's first rib is the lapped edge.
      const lap = i === 3 && ((k % 4) + 4) % 4 === 0 ? 0.62 : 1;
      const shade = (u, q, y) => {
        const trough = q < 0.5 ? washed(u - k * P > 0.15 ? k + 1 : k, y) : 0.3 * washed(k, y);
        const foot = 0.3 * (1 - smooth(FORE.y0, FORE.y0 + 0.5, y)), head = 0.16 * smooth(FORE.y1 - 0.4, FORE.y1, y);
        const under = lapAbove ? 0.38 * smooth(foreLap - 0.035, foreLap, y) : 0;
        // Broad drift over metres and a finer mottle, both noise, so no
        // two bays of the wall match.
        const drift = 0.3 * (vnoise(u / 2.6, y / 1.8, s * 3, 61) - 0.5) + 0.14 * (vnoise(u * 1.6, y * 1.2, s * 3 + seed, 62) - 0.5);
        const fresh2 = fresh ? 0.4 : 1;
        return lap * (1 - trough) * (1 - foot * dirt * fresh2) * (1 - head * dirt) * (1 - under) * (1 + drift) * (1 - fresh2 * dirt * headRuns(u, y));
      };
      for (let j = 0; j + 1 < ys.length; j++) {
        const y0 = ys[j], y1 = ys[j + 1];
        const A = [out(h0), y0, v0, q0, v0], B = [out(h1), y0, v1, q1, v1], C = [out(h1), y1, v1, q1, v1], D = [out(h0), y1, v0, q0, v0];
        for (const tri of [[A, B, C], [A, C, D]]) {
          // Wound to face along the web's own normal.
          const [p, q, r] = tri, cx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]);
          const cz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
          for (const v of cx * nx + cz * nz < 0 ? [p, r, q] : tri) {
            const f = shade(v[4], v[3], v[1]);
            pos.push(v[0], v[1], v[2]); nrm.push(nx, 0, nz); col.push(base.r * f, base.g * f, base.b * f);
          }
        }
      }
    }
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    parts.push(g);
  }
}
// Polyester-coated steel: satin, with the shared grime, rain streaks and
// wetness, and none of the container scan's rust blotches.
function cladMesh(level, parts) {
  const m = new THREE.MeshStandardMaterial({ name: 'tideway-cladding', vertexColors: true, metalness: 0.15, roughness: 0.5 });
  level.mats.applyUnify(m, { grime: 0.3, wet: 0.75, rmin: 0.28, sat: 0.95, contact: 0.6, streaks: 0.5 });
  level.mats.surfaceOf.set(m, 'metal');
  const mesh = new THREE.Mesh(mergeGeometries(parts), m);
  mesh.name = 'tideway-forecourt-cladding';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  level.group.add(mesh);
}
// A run of rust from a fixing, spreading and wandering as it goes down the
// trough and fading into the paint below it. It was a 12 mm ruled strip,
// thinner than a pixel from the forecourt.
function rustRun(d, s, z, y, len, off = 0.004, paint = RIB.color) {
  const g = new THREE.PlaneGeometry(1, len, 1, 5), top = linear(0x6a3a1e), foot = linear(paint).multiplyScalar(0.92);
  const pos = g.attributes.position, col = [], wob = hash(Math.round(z * 100), Math.round(y * 10));
  for (let j = 0; j <= 5; j++) for (let i = 0; i <= 1; i++) {
    const t = j / 5, c = top.clone().lerp(foot, t ** 0.7), w = 0.012 + 0.022 * t ** 0.8;
    pos.setX(j * 2 + i, (i - 0.5) * w + 0.006 * Math.sin(t * 4.5 + wob * 6.3) * t);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  d.add(g.rotateY(s * halfPi).translate(s * (FORE.face + off + 0.0015), y - len / 2, z), 0xffffff, 'powder');
}
// 32 mm ribs at 225 mm pitch: a 100 mm trough, 30 mm webs and a 65 mm
// crest. Rails behind the sheet carry the fixings; the end lap is at 2.9 m.
const RIB = { pitch: 0.225, depth: 0.032, color: 0x5a6470, prof: [[0, 0], [0.1, 0], [0.13, 1], [0.195, 1], [0.225, 0]] };
// One fixing rail at the lap, fastened on every trough.
const foreLap = 2.9, lapRail = foreLap + 0.05;
const foreRails = [0.85, 1.9, lapRail, 4.05];

function forecourtFacades(level, d) {
  const lamp = kelvin(3000), parts = [], bricks = [];
  // Cut [z0, z1] around the given gaps.
  const spans = (z0, z1, gaps) => {
    let runs = [[z0, z1]];
    for (const [g0, g1] of gaps) runs = runs.flatMap(([p, q]) => g1 <= p || g0 >= q ? [[p, q]] : [[p, g0], [g1, q]].filter(([u, v]) => v - u > 0.02));
    return runs;
  };
  for (const s of sides) {
    const xf = s * FORE.face, out = x => s * (FORE.face + x);
    const [sz0, sz1, sy0, sy1] = foreSign(s), door = foreExit(s);
    const holes = [[sz0, sz1, sy0, sy1], [door - 0.6, door + 0.6, 0, 2.3]];
    // The two gables were mirror copies. The east keeps profiled sheet full
    // height, the upper sheets lapped 4.5 mm proud over the lower at 2.9 m.
    // The west is the older end: a brick plinth wall to 2.83 m under a
    // precast coping, with weep vents and air bricks, and juniper-green
    // sheet above it.
    const west = s < 0, sheet = west ? 0x4a594d : RIB.color, split = west ? 2.83 : foreLap;
    for (const [z0, z1] of foreZones(s)) {
      for (const [a, b, c, e] of rectsMinus(z0, z1, FORE.y0, FORE.y1, holes)) {
        const lo = [c, Math.min(e, split)], hi = [Math.max(c, foreLap), e];
        if (lo[1] > lo[0] + 1e-4) {
          if (west) bricks.push(new THREE.PlaneGeometry(b - a, lo[1] - lo[0]).rotateY(s * halfPi).translate(out(0.03), (lo[0] + lo[1]) / 2, (a + b) / 2));
          // Carried 40 mm up behind the upper sheet, so the lap has no gap.
          else cladRect(parts, s, a, b, c, e > foreLap ? Math.min(e, foreLap + 0.04) : e, { lapAbove: e > foreLap });
        }
        if (hi[1] > hi[0] + 1e-4) cladRect(parts, s, a, b, hi[0], hi[1], west ? { tone: sheet, seed: 5 } : { off: 0.0085 });
        // Fixings in the troughs at each rail, every other trough and every
        // one along the lap; rust runs from one in ten (fewer on the west's
        // newer sheet).
        for (const y of foreRails) {
          if (y < c + 0.04 || y > e - 0.04 || (west && y < foreLap)) continue;
          const sheetOff = !west && y > foreLap ? 0.0085 : 0.004;
          for (let k = Math.ceil((a - 0.05) / RIB.pitch); k * RIB.pitch + 0.05 < b - 0.02; k++) {
            const u = k * RIB.pitch + 0.05;
            if (u < a + 0.02 || (y !== lapRail && k % 2)) continue;
            // Most heads galvanised, some painted out with the sheet, some
            // rusted brown, the odd one gone and its hole left dark.
            const fh = hash(k * 5 + Math.round(y * 10), s * 9 + 57);
            if (fh < 0.04) d.box(out(sheetOff + 0.0012), y, u, 0.0024, 0.008, 0.008, 0x0b0c0d, 'rubber');
            else d.box(out(sheetOff + 0.005), y, u, 0.01, 0.018, 0.018, fh < 0.2 ? new THREE.Color(sheet).multiplyScalar(0.9) : fh < 0.3 ? 0x5a3a26 : 0x8d9497, fh < 0.2 ? 'powder' : 'metal');
            if (hash(k * 7 + Math.round(y * 10), s + 41) > (west ? 0.94 : 0.9)) rustRun(d, s, u, y - 0.012, 0.16 + 0.5 * hash(k, Math.round(y * 10) + 3), sheetOff, sheet);
          }
        }
      }
      // Flashings: a drip over the brass cap (on the west, over the coping),
      // a closer under the lintel and an angle down each end of the sheet.
      const zc = (z0 + z1) / 2, w = z1 - z0, foot = west ? foreLap : FORE.y0;
      d.box(out(0.024), foot + 0.02, zc, 0.048, 0.04, w, 0x3e464e, 'paint');
      d.box(out(0.022), FORE.y1 - 0.02, zc, 0.044, 0.04, w, 0x3e464e, 'paint');
      for (const [z, k] of [[z0, 1], [z1, -1]]) d.box(out(0.023), (foot + FORE.y1) / 2, z + k * 0.02, 0.046, FORE.y1 - foot - 0.08, 0.04, 0x3e464e, 'paint');
      if (!west) continue;
      // The coping in metre units a shade apart, stopped at the route
      // board's frame and notched round the downpipes.
      const gaps = [...holes.filter(h => h[2] < split && h[3] > foreLap).map(h => [h[0], h[1]]), ...forePipes(s).map(z => [z - 0.065, z + 0.065])];
      for (const [p, q] of spans(z0, z1, gaps)) {
        const units = Math.max(1, Math.round((q - p) / 0.9));
        for (let i = 0; i < units; i++) {
          const t = new THREE.Color(0x8f8b83).multiplyScalar(0.9 + 0.16 * hash(Math.round((p + i) * 10), 517));
          d.box(out(0.036), split + 0.035, p + (i + 0.5) * (q - p) / units, 0.072, 0.07, (q - p) / units - 0.003, t, 'stone');
        }
      }
      // Weep vents above the brass cap and an air brick to the void.
      for (let z = z0 + 0.3; z < z1 - 0.1; z += 0.9) {
        if (z > door - 0.65 && z < door + 0.65) continue;
        d.box(out(0.0315), FORE.y0 + 0.17, z, 0.003, 0.065, 0.012, 0x242628, 'rubber');
      }
      if (w > 1.2 && zc < 0) {
        const z = z0 + 0.45, y = 0.78;
        d.box(out(0.032), y, z, 0.005, 0.078, 0.225, 0x7a4a33, 'stone');
        for (let r = -1; r <= 1; r++) d.box(out(0.0346), y + r * 0.022, z, 0.002, 0.012, 0.19, 0x1c1410, 'stone');
      }
    }
    // The west door's galvanised lintel in the brick over the frame.
    if (s < 0) d.box(out(0.032), 2.315, door, 0.006, 0.03, 1.36, 0x7a8083, 'metal');
    // A slot drain along the foot of each solid run, which the downpipes'
    // shoes discharge into.
    for (const [a, b] of foreRuns(s)) {
      const w = b - a - 0.1, n = Math.floor(w / 0.1);
      d.box(out(0.17), 0.005, (a + b) / 2, 0.16, 0.01, w, 0x1f2224, 'metal');
      for (let i = 0; i < n; i++) d.box(out(0.17), 0.0105, a + 0.05 + (i + 0.5) * w / n, 0.1, 0.002, 0.05, 0x070808, 'laminate');
    }
    // A floodlight over each half of the forecourt above the lintel, on a
    // short arm, tilted down at the bays, and the pool it throws (baked).
    for (const z of [-5.2, 5.2]) {
      const y = 5.75, tilt = -s * 0.6;
      d.box(out(0.01), y, z, 0.02, 0.22, 0.16, 0x2b3034, 'metal');
      d.rod([out(0.02), y, z], [out(0.2), y, z], 0.025, 0x2b3034, 'metal', 8);
      d.box(out(0.3), y - 0.05, z, 0.14, 0.32, 0.42, 0x30363a, 'powder', 0.015, 0, 0, tilt);
      const [lx, ly] = [out(0.3 + 0.075 * Math.cos(0.6)), y - 0.05 - 0.075 * Math.sin(0.6)];
      d.box(lx, ly, z, 0.004, 0.26, 0.36, glow(0xfff3e2, 6), 'light', 0, 0, 0, tilt);
      level.interiorLight(out(3.2), 4.2, z, 0xfff3e2, 9, 13);
    }
    // Wall-packs: a cast housing with a prismatic lens angled at the
    // paving, a cable gland, and the light they throw (baked).
    for (const z of forePacks(s)) {
      const y = 3.3;
      d.box(out(0.042), y, z, 0.012, 0.3, 0.24, 0x24282b, 'powder');
      d.box(out(0.11), y + 0.03, z, 0.13, 0.2, 0.3, 0x2e3337, 'powder', 0.02);
      d.box(out(0.1), y - 0.09, z, 0.13, 0.03, 0.26, 0x2e3337, 'powder', 0, 0, 0, s * 0.35);
      d.add(new THREE.PlaneGeometry(0.24, 0.11).rotateX(halfPi).rotateZ(s * 0.35).translate(out(0.11), y - 0.108, z), glow(lamp.getHex(), 5), 'light');
      d.rod([out(0.048), y + 0.15, z], [out(0.048), y + 0.32, z], 0.012, 0x1b1d1f, 'metal', 6);
      // Held out from the wall and lower, so the pool on the cladding is
      // broad and soft rather than a hot spot under the fitting. The lens
      // faces down: baked into the half-space below (LampBake userData.down),
      // so the annex canopy beside it no longer burns out.
      level.interiorLight(out(0.85), y - 0.45, z, lamp.getHex(), 11, 11).userData.down = true;
      // Rain runs off the housing's front lip; listed so the outer side
      // comes first.
      (level.dripLines ??= []).push([out(0.17), z + s * 0.14, out(0.17), z - s * 0.14, y - 0.11]);
    }
    // Spill from the lobby glazing across the forecourt fills the wider
    // gaps between the pools, so the cladding never drops to black.
    const stops = [-10, ...forePacks(s), 10].sort((a, b) => a - b);
    for (let i = 0; i + 1 < stops.length; i++) {
      if (stops[i + 1] - stops[i] > 3) level.interiorLight(out(3.4), 2.4, (stops[i] + stops[i + 1]) / 2, 0xffe6c8, 4.5, 10);
    }
    // Fire exit: a steel leaf in a pressed frame, set out in front of the
    // skirting band, the sign above it and keep-clear lettering on the leaf.
    {
      const z = door, w = 1.0, h = 2.15;
      d.box(out(0.002), 1.15, z, 0.004, 2.3, w + 0.2, 0x1e2124, 'powder');
      for (const k of sides) d.box(out(0.07), h / 2, z + k * (w / 2 + 0.035), 0.13, h, 0.07, 0x50565a, 'powder');
      d.box(out(0.07), h + 0.035, z, 0.13, 0.07, w + 0.14, 0x50565a, 'powder');
      d.box(out(0.085), h / 2 - 0.005, z, 0.016, h - 0.02, w - 0.01, 0x4b5a52, 'powder');
      d.box(out(0.0945), 0.15, z, 0.003, 0.22, w - 0.06, 0x8e9599, 'metal');
      for (const y of [0.35, 1.05, 1.8]) d.box(out(0.1), y, z - s * (w / 2 - 0.02), 0.04, 0.12, 0.03, 0x2a2e30, 'metal');
      const onto = (yb, dx) => (u, v) => [out(dx), yb + v, z - s * u];
      letters(d, 'FIRE EXIT', 0.07, 0.013, 0xf3f1e8, onto(1.5, 0.0935));
      letters(d, 'KEEP CLEAR', 0.07, 0.013, 0xf3f1e8, onto(1.36, 0.0935));
      // The running-figure sign, back-lit green.
      d.box(out(0.06), 2.45, z, 0.05, 0.18, 0.44, 0xd5d9d6, 'powder', 0.01);
      d.box(out(0.0865), 2.45, z, 0.003, 0.15, 0.41, glow(0x19c25a, 2.2), 'light');
      d.box(out(0.0885), 2.45, z - s * 0.1, 0.002, 0.1, 0.07, glow(0xffffff, 2.2), 'light');
      d.box(out(0.0885), 2.45, z + s * 0.09, 0.002, 0.025, 0.14, glow(0xffffff, 2.2), 'light');
    }
    // The drop-off bays' sign under the middle wall-pack, all above 2.1 m:
    // a blue enamel plate with a white border on two rails across the
    // crests.
    {
      const z = s > 0 ? -3.35 : -3.65, yc = 2.45;
      for (const y of [yc - 0.22, yc + 0.22]) d.box(out(0.043), y, z, 0.014, 0.03, 0.5, 0x8c9396, 'metal');
      d.box(out(0.053), yc, z, 0.006, 0.64, 0.44, 0xeceee8, 'enamel', 0.01);
      d.box(out(0.0565), yc, z, 0.002, 0.6, 0.4, 0x1f4fa0, 'enamel');
      const onto = (yb, dx) => (u, v) => [out(dx), yb + v, z - s * u];
      letters(d, 'P', 0.24, 0.045, 0xf3f1e8, onto(yc - 0.03, 0.0578));
      letters(d, 'DROP OFF', 0.045, 0.009, 0xf3f1e8, onto(yc - 0.14, 0.0578));
      letters(d, '5 MIN', 0.05, 0.01, 0xf3f1e8, onto(yc - 0.25, 0.0578));
    }
    // A camera over the route board on a short arm, tilted at the bays.
    {
      const y = 4.45, tilt = -s * 0.32, white = 0xe2e4e0;
      d.box(out(0.044), y, 0, 0.016, 0.16, 0.12, white, 'powder', 0.01);
      d.rod([out(0.05), y, 0], [out(0.26), y, 0], 0.018, white, 'powder', 8);
      d.box(out(0.36), y - 0.05, 0, 0.3, 0.1, 0.11, white, 'powder', 0.02, 0, 0, tilt);
      d.box(out(0.37), y + 0.012, 0, 0.36, 0.012, 0.14, white, 'powder', 0, 0, 0, tilt);
      const nose = [out(0.36 + 0.152 * Math.cos(0.32)), y - 0.05 - 0.152 * Math.sin(0.32), 0];
      d.add(new THREE.CircleGeometry(0.036, 16).rotateY(s * halfPi).rotateZ(tilt).translate(...nose), 0x08090a, 'glass');
      d.box(nose[0], nose[1] + 0.03, 0.04, 0.006, 0.008, 0.008, glow(0xff2a1a, 2), 'light');
    }
    // Downpipes from hoppers under the lintel, clipped to the crests, each
    // ending in a shoe over the slot drain.
    for (const z of forePipes(s)) {
      // Held 0.09 m off the wall to clear the skirting band.
      const px = out(0.09), r = 0.045, c = 0x2a3034;
      d.box(out(0.1), FORE.y1 - 0.2, z, 0.2, 0.26, 0.3, c, 'metal');
      lathe(d, px, FORE.y1 - 0.52, z, [[r, 0], [r, 0.02], [0.095, 0.13], [0.095, 0.19]], c, 'metal', 14);
      d.rod([px, 0.25, z], [px, FORE.y1 - 0.52, z], r, c, 'metal', 14);
      for (const y of [1.2, 2.6, 4.0]) {
        d.rod([px, y - 0.01, z], [px, y + 0.03, z], r + 0.012, 0x1f2326, 'metal', 14);
        d.box(out(0.042), y + 0.01, z, 0.012, 0.05, 0.2, 0x1f2326, 'metal');
        d.box(out(0.058), y + 0.01, z, 0.024, 0.03, 0.03, 0x1f2326, 'metal');
      }
      d.rod([px, 0.25, z], [out(0.105), 0.075, z], r, c, 'metal', 14);
      d.rod([out(0.105), 0.075, z], [out(0.106), 0.06, z], r + 0.006, c, 'metal', 14);
    }
    void xf;
  }
  cladMesh(level, parts);
  level.mesh('brick', mergeGeometries(bricks), { worldUV: 2, cast: false });
}

export function harbourDetail(level, d, put) {
  const lights = [];
  ferry(d, put);
  glazingMesh(level);
  hullMesh(level);
  berth(d, put);
  // The mast floods' throw onto the ship's side and the quay deck, as
  // logical lights a few metres down their beams: baked, with live
  // highlights on the hull. The berth floods under the cope light the
  // boot topping and the gap.
  for (const x of ledMasts) {
    // The western flood meets the gangway roof before it reaches the
    // ship. Keep its light in the open, 3 m down the tilted beam.
    const overLink = x < shipThreshold.x;
    const y = overLink ? MAST_H - 0.42 - 3 * Math.sin(lampTilt) : 7.2;
    const z = overLink ? ledMastZ - 3 * Math.cos(lampTilt) : -29.4;
    level.interiorLight(x, y, z, 0xffeedd, 18, 13);
    level.interiorLight(x, 7.5, -22.2, 0xffeedd, 34, 17);
  }
  for (const x of hullFloods) level.interiorLight(x, 0.4, ledge.z1 - 1.4, 0xffdcb0, 14, 8);
  // The LED strips along the tops of the boarding walls light the deck
  // between them in a row of soft pools rather than one hot spot.
  for (const s of sides) for (const x of [-9, -3, 3, 9]) level.interiorLight(x, 4.3, -20 + s * 2.2, 0xeef4ff, 4, 5);
  // The ship's deck floods, each a pool where its beam lands.
  for (const [, , pool, k] of SHIP_FLOODS) level.interiorLight(...pool, 0xfff0e0, k, 8);
  quayInside(d, put);
  farQuay(d, lights);
  containerMesh(level);
  roofs(d, lights);
  terminalFacade(level, d);
  forecourtFacades(level, d);
  // The sea shader reflects these fixed lights as stretched glints. The
  // ones near the hull come first: the gap's water also mirrors the hull
  // where they light it.
  const near = [];
  for (const x of ledMasts) for (const u of [-0.62, 0.62]) near.push({ p: V(x + u, MAST_H - 0.6, ledMastZ - 0.25), color: ledWhite, k: 2.2 });
  for (const x of hullFloods) near.push({ p: V(x, -0.24, ledge.z1 - 0.25), color: 0xffe6c4, k: 0.8 });
  for (const x of ledMasts) near.push({ p: V(x, MAST_H - 0.6, shoreLampZ), color: ledWhite, k: 1.2 });
  for (const [p] of SHIP_FLOODS) near.push({ p: V(...p), color: 0xfff0e0, k: 0.9 });
  // Only the working deck and berth lamps throw glints while alongside.
  level.harbourNear = ledMasts.length * 2 + hullFloods.length;
  level.harbourLights = [...near, ...lights];
}

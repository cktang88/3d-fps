import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Materials } from '../Materials.js';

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

const hullBlack = 0x1b2330, bootRed = 0x84231b, shipWhite = 0xe6e9e3, seam = 0xc4c8c3;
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
    d.add(link.clone().applyMatrix4(m), color, 'metal');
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
// Curved strokes are sampled finely (16 segments a quarter turn) so the
// bowls stay round at 1.45 m letter height.
const arc = (cx, cy, rx, ry, a0, a1) => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (halfPi / 16)));
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = a0 + (a1 - a0) * k / n;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });
};
const spline = pts => new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(x, y, 0)), false, 'centripetal')
  .getPoints(pts.length * 6).map(v => [v.x, v.y]);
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
  M: [0.78, [[0, 0], [0, 1], [0.39, 0.38], [0.78, 1], [0.78, 0]]],
  0: [0.56, arc(0.28, 0.5, 0.28, 0.5, halfPi, halfPi - tau)],
  4: [0.56, [[0.42, 0], [0.42, 1], [0, 0.32], [0.56, 0.32]]],
  5: [0.56, [[0.54, 1], [0.07, 1], [0.04, 0.56], ...spline([[0.04, 0.56], [0.3, 0.63], [0.52, 0.5], [0.55, 0.26], [0.42, 0.05], [0.22, 0], [0.02, 0.1]])]],
  6: [0.58, spline([[0.52, 0.92], [0.36, 1], [0.16, 0.94], [0.04, 0.7], [0, 0.36], [0.08, 0.1], [0.29, 0], [0.5, 0.08], [0.58, 0.3],
    [0.5, 0.52], [0.29, 0.6], [0.1, 0.52], [0.01, 0.36]])],
  ' ': [0.35],
};

// Each stroke is one strip with mitred joins (clamped at twice the half
// width, so sharp vertices like the W's stay blunt) and square open ends.
function letters(d, text, height, stroke, color, onto, kind = 'enamel', gap = 0.3) {
  let width = 0;
  for (const ch of text) width += (glyphs[ch][0] + gap) * height;
  width -= gap * height;
  let cursor = -width / 2;
  const half = stroke / 2;
  for (const ch of text) {
    const [w, ...strokes] = glyphs[ch];
    for (const line of strokes) {
      const pts = [];
      for (const [x, y] of line) {
        const u = cursor + x * height + half, v = y * height;
        if (!pts.length || Math.hypot(u - pts.at(-1)[0], v - pts.at(-1)[1]) > 1e-5) pts.push([u, v]);
      }
      const closed = pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1e-4;
      if (closed) pts.pop();
      const n = pts.length;
      if (n < 2) continue;
      const dir = (i, j) => {
        const [x0, y0] = pts[i], [x1, y1] = pts[j], l = Math.hypot(x1 - x0, y1 - y0);
        return [(x1 - x0) / l, (y1 - y0) / l];
      };
      const pos = [];
      for (let i = 0; i < n; i++) {
        const prev = closed || i > 0 ? dir((i - 1 + n) % n, i) : null;
        const next = closed || i < n - 1 ? dir(i, (i + 1) % n) : null;
        const t0 = prev ?? next, t1 = next ?? prev;
        let mx = -(t0[1] + t1[1]), my = t0[0] + t1[0];
        const ml = Math.hypot(mx, my) || 1;
        mx /= ml; my /= ml;
        const scale = half / Math.max(0.5, mx * -t0[1] + my * t0[0]);
        let [u, v] = pts[i];
        if (!prev) { u -= t1[0] * half; v -= t1[1] * half; }
        if (!next) { u += t0[0] * half; v += t0[1] * half; }
        pos.push(...onto(u + mx * scale, v + my * scale), ...onto(u - mx * scale, v - my * scale));
      }
      const index = [];
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = 2 * i, b = 2 * ((i + 1) % n);
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      d.add(g, color, kind);
    }
    cursor += (w + gap) * height;
  }
}

// ---------------------------------------------------------------- the ferry
// A 76 m ro-pax lies starboard side to the quay, bow to the east. Only the
// quay-facing half of the hull is lofted; the far side is never in view.
export const SHIP = { zc: -39.6, half: 7.1, wl: -1, deckA: 4.93, deckB: 7.65, porthole: 2.6 };
const ZC = SHIP.zc, HB = SHIP.half, WL = SHIP.wl, BOOT = -0.25;
const sheer = a => 3.6 + 1.75 * smooth(4, 38.6, a) ** 1.6 + 0.4 * smooth(-24, -37, a);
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
const strakes = [BOOT, 0.85, 2.05];
function dish(a, y, top) {
  const seams = [...strakes, top];
  let k = 0;
  while (k < seams.length - 2 && y > seams[k + 1]) k++;
  const plate = Math.sin(Math.PI * clamp01((y - seams[k]) / (seams[k + 1] - seams[k])));
  return 0.022 * (0.5 - 0.5 * Math.cos(tau * a / 0.8)) * plate * smooth(-29, -26, a) * smooth(23, 20, a);
}
// Yaw that turns a +z facing plate onto the side shell at (a, y).
// Head and stern line chocks: stations along the hull and their height,
// set into the bulwark below the sheer.
const CHOCKS = [33.2, 29.4, -35.6, -31.6];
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
function hullMesh(level) {
  if (!hullParts.length) return;
  const m = new THREE.MeshPhysicalMaterial({ name: 'tideway-hull', vertexColors: true, metalness: 0,
    roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.12 });
  level.mats.surfaceOf.set(m, 'metal');
  level.mats.applyUnify(m, { grime: 0.05, wet: 0.5, rmin: 0.3, sat: 1, contact: 0.3, streaks: 0.15 });
  const mesh = new THREE.Mesh(mergeGeometries(hullParts.splice(0)), m);
  mesh.name = 'tideway-hull';
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.receiveShadow = true;
  level.group.add(mesh);
}

// No portholes behind the painted name: one in a letter's gap reads as a dot.
const portholeAt = i => Math.abs(i * 2.2 + 0.5) >= 6.5;

function hull(d) {
  const black = linear(hullBlack), red = linear(bootRed), rust = linear(0x5a2a17), grime = linear(0x2e2b22);
  const scrape = linear(0x5b5a55);
  const scuppers = Array.from({ length: 15 }, (_, k) => -31 + k * 4.1 + 1.3 * hash(k, 3));
  // Topsides from the boot-top to the sheer.
  hullPart(sheet(COLS, 16, (u, v, out, i) => {
    let y = lerp(BOOT, sheer(-37 + i * 0.2), v);
    for (let k = 0; k < 3; k++) y = lerp(BOOT, sheer(station(i, y)), v);
    const a = station(i, y), top = sheer(a);
    out[0] = a; out[1] = y; out[2] = ZC + halfBreadth(a, y) - dish(a, y, top);
  }, ([a, y], c) => {
    c.copy(black).multiplyScalar(0.92 + 0.16 * hash(Math.round(a * 1.25), 7));
    // Rust weeps from the deck scuppers and the fender contact points.
    for (const s of scuppers) {
      const w = 1 - Math.abs(a - s) / 0.16;
      if (w > 0 && y < 3.4) c.lerp(rust, 0.5 * w * Math.exp(-(3.4 - y) / 1.6));
    }
    for (const s of [-13, 13]) {
      const w = clamp01(1 - Math.abs(a - s) / 1.6) * clamp01(1 - Math.abs(y - 1.5) / 1.2);
      if (w > 0) c.lerp(hash(Math.round(a * 7), Math.round(y * 9)) > 0.45 ? scrape : rust, 0.55 * w);
    }
    c.lerp(grime, 0.55 * smooth(0.35, BOOT, y));
  }));
  // Half-round weld seams along the strakes, and plate butts every 9.6 m.
  for (const y of [0.85, 2.05, 3.25]) {
    const pts = [];
    for (let a = -33; a <= 30.01; a += 0.9) pts.push([a, y, ZC + halfBreadth(a, y) - dish(a, y, sheer(a)) + 0.002]);
    hullPart(tube(pts, 0.006, 3, pts.length), hullBlack);
  }
  for (let a = -28.8; a < 26; a += 9.6) {
    const pts = [];
    for (let y = BOOT + 0.05; y < sheer(a) - 0.1; y += 0.4) pts.push([a, y, ZC + halfBreadth(a, y) + 0.002]);
    hullPart(tube(pts, 0.006, 3, pts.length * 2), hullBlack);
  }
  // Draught marks at stem and stern, metres in 0.1 m figures.
  for (const [a, off] of [[33.7, 0.3], [-35.2, -0.3]]) {
    for (const [txt, y] of [['4M', -0.2], ['5', 0.8], ['6', 1.8]]) {
      letters(d, txt, 0.1, 0.018, 0xeef0ea, (u, v) => [a + off + u, y + v, ZC + halfBreadth(a + off + u, y + v) + 0.012]);
    }
  }
  // Bottom paint from below the waterline to the boot-top. The basin water
  // is opaque, so the shell stops 0.7 m under it.
  const rows = [-1.7, -1.3, -1, -0.65, BOOT];
  hullPart(sheet(COLS / 2, rows.length - 1, (u, v, out, i, j) => {
    const y = rows[j], a = station(i * 2, y);
    out[0] = a; out[1] = y; out[2] = ZC + halfBreadth(a, y);
  }, ([, y], c) => c.copy(red).multiplyScalar(y > -1.05 ? 1 : 0.7)));
  // Transom: a flat plate from the centreline to the side shell.
  const transom = [...rows, ...Array.from({ length: 8 }, (_, k) => lerp(0.3, sheer(-37), k / 7))];
  hullPart(sheet(1, transom.length - 1, (u, v, out, i, j) => {
    const y = transom[j], a = sternA(y);
    out[0] = a; out[1] = y; out[2] = ZC + u * halfBreadth(a, y);
  }, ([, y], c) => c.copy(y < BOOT ? red : black)));
  // Stern door, closed: a heavy plate framed by hinges and locking cleats.
  const sx = sternA(1.6) - 0.03;
  for (const [b, w] of [[2.4, 0.07], [-2.4, 0.07]]) d.box(sx, 2.2, ZC + b, 0.06, 3.6, w, 0x2a2d2f, 'metal');
  d.box(sx, 0.42, ZC, 0.06, 0.07, 4.8, 0x2a2d2f, 'metal');
  for (let k = -3; k <= 3; k++) d.rod([sx - 0.05, 0.42, ZC + k * 0.7 - 0.15], [sx - 0.05, 0.42, ZC + k * 0.7 + 0.15], 0.07, steel, 'metal', 8);

  // Sheer: a rounded gunwale bar caps the bulwark along its whole length.
  const sheerPts = [];
  for (let a = -36.6; a <= 37.4; a += 1.85) {
    const y = sheer(a) + 0.02;
    sheerPts.push([a, y, ZC + halfBreadth(a, y - 0.05) - 0.02]);
  }
  sheerPts.push([stemA(sheer(38)), sheer(38) + 0.02, ZC + 0.02]);
  d.pipe(sheerPts, 0.055, shipWhite, 'enamel', 6, sheerPts.length * 3);
  // Half-round steel belting at two heights, faired into the shell at the ends.
  for (const [y, r, a0, a1] of [[0.48, 0.085, -33.5, 29], [3.12, 0.07, -34.5, 25]]) {
    const pts = [];
    for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / 24) {
      const end = Math.min(a - a0, a1 - a) < 0.5 ? 0.13 : 0;
      pts.push([a, y, ZC + halfBreadth(a, y) + r * 0.35 - end]);
    }
    d.pipe(pts, r, 0x1e2022, 'enamel', 8, 50);
  }
  // Painted name amidships and the ship's name at the bow.
  const onHull = off => (u, v) => {
    const a = u, y = v;
    return [a, y, ZC + halfBreadth(a, y) + off];
  };
  letters(d, 'TIDEWAY', 1.45, 0.26, 0xeef0ea, (u, v) => onHull(0.012)(u - 6, v + 0.75));
  letters(d, 'STELLA NORD', 0.42, 0.075, 0xeef0ea, (u, v) => onHull(0.012)(u + 27.5, v + 3.45));
  letters(d, 'STELLA NORD', 0.34, 0.06, 0xeef0ea, (u, v) => [sternA(2.6) - 0.012, v + 2.55, ZC + u], 'enamel');
  // Bow thruster warning: a white disc with a cross, above the boot-top.
  for (const a of [31.4, -33.2]) {
    const b = halfBreadth(a, 0.55) + 0.012;
    const yaw = hullYaw(a, 0.55);
    d.add(new THREE.RingGeometry(0.36, 0.46, 20).rotateY(yaw).translate(a, 0.55, ZC + b), 0xeef0ea, 'enamel');
    for (const k of sides) d.box(a, 0.55, ZC + b, 0.62, 0.07, 0.006, 0xeef0ea, 'enamel', 0, yaw, 0, k * Math.PI / 4);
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
    const a = 31.3, y = 3.05, b = halfBreadth(a, y);
    const yaw = hullYaw(a, y);
    d.add(new THREE.CircleGeometry(0.62, 18).scale(1.2, 1, 1).rotateY(yaw).translate(a, y, ZC + b + 0.01), 0x08090a, 'metal');
    d.add(new THREE.TorusGeometry(0.62, 0.05, 5, 18).scale(1.2, 1, 1).rotateY(yaw).translate(a, y, ZC + b + 0.02), 0x202224, 'enamel');
    d.box(a, y - 0.1, ZC + b + 0.12, 0.16, 1.0, 0.14, 0x222426, 'metal', 0.03, yaw);
    for (const k of sides) d.box(a + k * 0.28, y - 0.6, ZC + b + 0.12, 0.62, 0.22, 0.2, 0x222426, 'metal', 0.05, yaw, 0, k * 0.5);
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
  // Lit portholes along the crew deck in the hull.
  for (let i = -9; i <= 9; i++) {
    if (!portholeAt(i)) continue;
    const a = i * 2.2, y = SHIP.porthole, b = halfBreadth(a, y);
    d.add(new THREE.TorusGeometry(0.2, 0.04, 4, 14).translate(a, y, ZC + b + 0.015), 0x3a3e40, 'metal');
    const on = (i * 5 + 11) % 7 < 4;
    d.add(new THREE.CircleGeometry(0.17, 14).translate(a, y, ZC + b + 0.008),
      on ? glow(i % 3 ? 0xffc27a : 0xcfe0ff, 1.3 + 0.6 * hash(i, 41)) : 0x0b0f12, on ? 'light' : 'glass');
  }
}

// ---------------------------------------------------------------- superstructure

// Deck house plan: rounded front (ellipse), radiused aft corners.
function plan(a0, a1, w, front, aft = 0.6, chords = 128) {
  const s = new THREE.Shape();
  s.moveTo(a0 + aft, -w);
  if (front > 0) {
    // The front is set out point by point, 128 chords on the house, so the
    // long curved windows sit on a smooth round; the corners stay coarse.
    for (let k = 0; k <= chords; k++) {
      const t = -halfPi + Math.PI * k / chords;
      s.lineTo(a1 - front + front * Math.cos(t), w * Math.sin(t));
    }
  } else {
    s.lineTo(a1 - aft, -w); s.quadraticCurveTo(a1, -w, a1, -w + aft);
    s.lineTo(a1, w - aft); s.quadraticCurveTo(a1, w, a1 - aft, w);
  }
  s.lineTo(a0 + aft, w); s.quadraticCurveTo(a0, w, a0, w - aft);
  s.lineTo(a0, -w + aft); s.quadraticCurveTo(a0, -w, a0 + aft, -w);
  return s;
}

function house(d, a0, a1, w, y0, y1, front, color = shipWhite, aft = 0.6) {
  const bevel = 0.04;
  const g = new THREE.ExtrudeGeometry(plan(a0, a1, w, front, aft), {
    depth: y1 - y0 - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 1, curveSegments: front > 0 ? 6 : 3,
  });
  g.deleteAttribute('uv');
  g.rotateX(halfPi).translate(0, y1 - bevel, ZC);
  return d.add(g, color, 'powder');
}

// The deck edge plating stands proud of the house front as a drip band.
function deckEdge(d, a0, a1, w, y, front, color = shipWhite) {
  const g = new THREE.ExtrudeGeometry(plan(a0 - 0.08, a1 + 0.08, w + 0.08, front > 0 ? front + 0.08 : 0, 0.66, 64), {
    depth: 0.2, bevelEnabled: false, curveSegments: front > 0 ? 6 : 3,
  });
  g.deleteAttribute('uv');
  g.rotateX(halfPi).translate(0, y + 0.02, ZC);
  d.add(g, color, 'powder');
}

// Window template cache: an extruded frame ring and its glazing.
const windowCache = new Map();
function windowParts(w, h, r) {
  const key = [w, h, r].join();
  if (!windowCache.has(key)) {
    // A 35 mm light alloy frame round the glazing.
    const ring = roundRect(w + 0.07, h + 0.07, r + 0.035);
    ring.holes.push(roundRect(w, h, r, new THREE.Path()));
    const solid = new THREE.ExtrudeGeometry(ring, { depth: 0.03, bevelEnabled: false, curveSegments: 3 });
    // Drop the back lid, which lies against the plating.
    const pos = solid.attributes.position, nrm = solid.attributes.normal, keep = [[], []];
    for (let i = 0; i < pos.count; i += 3) {
      if (nrm.getZ(i) < -0.99 && Math.abs(pos.getZ(i)) < 1e-6) continue;
      for (let k = i; k < i + 3; k++) { keep[0].push(pos.getX(k), pos.getY(k), pos.getZ(k)); keep[1].push(nrm.getX(k), nrm.getY(k), nrm.getZ(k)); }
    }
    const frame = new THREE.BufferGeometry();
    frame.setAttribute('position', new THREE.Float32BufferAttribute(keep[0], 3));
    frame.setAttribute('normal', new THREE.Float32BufferAttribute(keep[1], 3));
    const pane = new THREE.ShapeGeometry(roundRect(w, h, r), 3);
    pane.deleteAttribute('uv');
    windowCache.set(key, { frame, pane });
  }
  return windowCache.get(key);
}

// One ship window: frame, glazing and (when lit) curtains and a ceiling
// glow that falls off towards the sill. `state` 0 dark, 1 warm, 2 cool.
// Which cabins are lit: 0 dark, 1 warm lamp, 2 cool screen light. The sea
// shader reads the same rows so the reflections match the windows.
const cabinState = (i, key, dark, cool) => {
  const seed = hash(i, key);
  return seed < dark ? 0 : seed < cool ? 2 : 1;
};
const cabinGlow = (state, seed) => state ? glow(state === 1 ? (seed > 0.5 ? 0xffe2b8 : 0xffd6a0) : 0xcfe0ff, (state === 1 ? 0.9 : 0.8) + 0.7 * seed) : null;
const doors = [-17.4, -2.2, 12.4];
const cabinRows = [
  // y, half height, first a, pitch, count, half width, hash keys, dark and cool cut-offs
  { y: SHIP.deckA, hh: 0.37, a0: -29.4, pitch: 1.9, n: 26, hw: 0.5, key: 101, dark: 0.36, cool: 0.5, skip: a => doors.some(x => Math.abs(x - a) < 0.9) },
  { y: SHIP.deckB, hh: 0.66, a0: -25.1, pitch: 2.5, n: 18, hw: 1.0, key: 201, dark: 0.12, cool: 0.24, first: 1 },
  { y: 10.35, hh: 0.45, a0: -25, pitch: 2.25, n: 15, hw: 0.575, key: 501, dark: 0.4, cool: 0.55 },
];

// Window rows on the berth side for the sea shader: centre heights, spacing
// and the glow of every pane, portholes first.
export function shipRows() {
  const rows = [{ y: SHIP.porthole, hh: 0.17, a0: -19.8, pitch: 2.2, hw: 0.17, lit: [] }];
  for (let i = -9; i <= 9; i++) rows[0].lit.push(portholeAt(i) && (i * 5 + 11) % 7 < 4 ? glow(i % 3 ? 0xffc27a : 0xcfe0ff, 1.3 + 0.6 * hash(i, 41)) : null);
  for (const r of cabinRows) {
    const lit = [];
    for (let j = 0; j < r.n; j++) {
      const i = j + (r.first ?? 0), a = r.a0 + j * r.pitch;
      lit.push(r.skip?.(a) ? null : cabinGlow(cabinState(i, r.key, r.dark, r.cool), hash(i, r.key + 1)));
    }
    rows.push({ ...r, lit });
  }
  return rows;
}

function shipWindow(d, x, y, z, yaw, w, h, r, state, seed, tilt = 0) {
  const { frame, pane } = windowParts(w, h, r);
  const m = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(x, y, z);
  d.add(frame.clone().applyMatrix4(m), 0xc9ccc6, 'enamel');
  cabinPane(pane, m, w, h, state, seed);
}

// Cabins seen through the glass. Every pane carries its own room: the
// shader casts the view ray into a box 2.4 m deep and shades what it meets
// (ceiling and its light strip 0.6 m in, back wall, floor, bronze side
// walls), with pleated curtains 0.15 m and blinds 0.06 m behind the glass.
// The pane itself is dark gloss glass 12 mm proud, so it mirrors the night.
const cabinPanes = [];
function cabinPane(pane, m, w, h, state, seed) {
  const g = pane.clone(), p = g.attributes.position, n = p.count;
  const axis = V(1, 0, 0).transformDirection(m), lamp = cabinGlow(state, seed) ?? new THREE.Color(0, 0, 0);
  const local = [], room = [], ax = [], lit = [];
  for (let i = 0; i < n; i++) {
    local.push(p.getX(i), p.getY(i));
    room.push(w / 2, h / 2, seed, state);
    ax.push(axis.x, axis.y, axis.z);
    lit.push(lamp.r, lamp.g, lamp.b);
  }
  g.setAttribute('aLocal', new THREE.Float32BufferAttribute(local, 2));
  g.setAttribute('aRoom', new THREE.Float32BufferAttribute(room, 4));
  g.setAttribute('aAxis', new THREE.Float32BufferAttribute(ax, 3));
  g.setAttribute('aLamp', new THREE.Float32BufferAttribute(lit, 3));
  cabinPanes.push(g.applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.012))));
}
const CABIN_GLSL = /* glsl */`
  varying vec2 vLocal; varying vec4 vRoom; varying vec3 vAxis, vLamp, vCabW, vCabN;
  float cHash(float x) { return fract(sin(x * 91.7) * 43758.5453); }
  vec3 cabin() {
    vec3 N = normalize(vCabN), T = normalize(vAxis - N * dot(vAxis, N)), B = cross(N, T);
    vec3 ray = normalize(vCabW - cameraPosition);
    vec3 rd = vec3(dot(ray, T), dot(ray, B), min(dot(ray, N), -.002));
    rd.xy = sign(rd.xy) * max(abs(rd.xy), vec2(1e-4));
    vec3 ro = vec3(vLocal, 0.);
    float seed = vRoom.z, RW = vRoom.x + .7, F = -vRoom.y - .75, C = vRoom.y + .45, D = 2.4;
    float tx = ((rd.x > 0. ? RW : -RW) - ro.x) / rd.x;
    float ty = ((rd.y > 0. ? C : F) - ro.y) / rd.y;
    float tz = (-D - ro.z) / rd.z;
    float t = min(tx, min(ty, tz));
    vec3 h = ro + rd * t;
    float up = clamp((h.y - F) / (C - F), 0., 1.);
    vec3 bronze = vec3(.434, .254, .122), wall = vec3(.584, .434, .254);
    vec3 col;
    if (t == tz) {
      col = wall * .5 * (.35 + .8 * up);
      // A framed print on some back walls: a dark frame round a muted canvas.
      if (cHash(seed + 3.) < .5) {
        vec2 q = abs(h.xy - vec2(.5 * (cHash(seed) - .5) * RW, .15));
        float frame = (1. - smoothstep(.3, .315, q.x)) * (1. - smoothstep(.2, .215, q.y));
        float canvas = (1. - smoothstep(.26, .275, q.x)) * (1. - smoothstep(.16, .175, q.y));
        vec3 print = mix(vec3(.18, .24, .3), vec3(.4, .3, .2), cHash(seed + 9.)) * (.6 + .4 * smoothstep(-.16, .16, h.y - .15));
        col = mix(mix(col, col * .25, frame), print * .45, canvas);
      }
    } else if (t == ty && rd.y > 0.) {
      float strip = (1. - smoothstep(.05, .09, abs(h.z + .6))) * (1. - smoothstep(RW - .5, RW - .3, abs(h.x)));
      col = vec3(1., .871, .686) * 6. * strip + wall * .25;
    } else if (t == ty) {
      col = bronze * .15 * (1. - .5 * smoothstep(-.4, -2.4, h.z));
    } else {
      col = bronze * .45 * (.3 + .7 * up) * (1. - .4 * smoothstep(-.5, -2.4, h.z));
    }
    // Pleated curtains, back-lit by the room: drawn to the jambs, or
    // closed across the glass in some cabins. Pleats fade out before they
    // would alias.
    float tc = (-.15 - ro.z) / rd.z;
    vec2 hc = ro.xy + rd.xy * tc;
    // Only cabins draw their curtains shut, never the wide lounge windows.
    float closed = step(.88, seed) * step(vRoom.x, .6);
    float cw = mix(vRoom.x * (.16 + .26 * cHash(seed + 7.)), vRoom.x + 1., closed);
    if (seed > .25 && abs(hc.x) > vRoom.x - cw && tc < t) {
      float pick = cHash(seed + 11.);
      vec3 fabric = pick < .45 ? vec3(.62, .52, .38) : pick < .7 ? vec3(.42, .42, .4) : pick < .88 ? vec3(.2, .26, .36) : vec3(.42, .16, .1);
      float pleat = hc.x * 69.8, aa = 1. - smoothstep(.6, 1.6, fwidth(pleat));
      float fold = .82 + .18 * sin(pleat) * aa;
      // The overlap seam where closed curtains meet.
      fold *= 1. - .5 * closed * (1. - smoothstep(.006, .02, abs(hc.x - .1 * (cHash(seed + 2.) - .5))));
      // Light through fabric loses some of the lamp's warmth. Closed ones
      // are a back-lit sheer that glows evenly with the room behind it.
      col = fabric * .35 * fold * mix(vec3(1.), vec3(.8, 1.05, 1.35), .5);
      col = mix(col, (vec3(.624, .565, .462) * .55 + col * .3) * fold, closed);
      t = tc;
    }
    // A lowered blind with its slats on some.
    float tb = (-.06 - ro.z) / rd.z;
    vec2 hb = ro.xy + rd.xy * tb;
    float drop = 2. * vRoom.y * (.15 + .5 * cHash(seed + 5.));
    if (seed < .4 && hb.y > vRoom.y - drop && tb < t) col = vec3(.48, .42, .33) * .3 * (.8 + .2 * step(.5, fract(hb.y / .05)));
    // Unlit cabins still catch a little spill from the corridor and deck.
    vec3 light = vLamp * 3.5 + vec3(.012, .014, .018);
    // Warm lamps on warm walls go orange; pull the room back toward neutral.
    col = mix(vec3(dot(col, vec3(.2126, .7152, .0722))), col, .7);
    float fres = .04 + .96 * pow(1. - clamp(-dot(ray, N), 0., 1.), 5.);
    // The pane reflects the night: a faint sky glow and the lit terminal
    // along the horizon, which is all a dark cabin shows.
    vec3 R = reflect(ray, N);
    vec3 env = mix(vec3(.006, .008, .012), vec3(.03, .034, .045), smoothstep(-.1, .5, R.y));
    float band = smoothstep(-.14, -.03, R.y) * (1. - smoothstep(.02, .16, R.y));
    env += band * vec3(1., .82, .6) * (.3 + .7 * smoothstep(.45, .6, fract(R.x * 7. + R.z * 5.)));
    return col * light * (1. - fres) + env * fres;
  }
`;
function cabinMesh(level) {
  if (!cabinPanes.length) return;
  const g = mergeGeometries(cabinPanes.splice(0));
  const m = new THREE.MeshStandardMaterial({ name: 'cabinGlass', color: 0x040506, roughness: 0.04, metalness: 0 });
  m.userData.noUnify = true;
  level.mats.surfaceOf.set(m, 'glass');
  m.customProgramCacheKey = () => 'tideway-cabins';
  m.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec2 aLocal; attribute vec4 aRoom; attribute vec3 aAxis, aLamp;
      varying vec2 vLocal; varying vec4 vRoom; varying vec3 vAxis, vLamp, vCabW, vCabN;
` + shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vLocal = aLocal; vRoom = aRoom; vAxis = aAxis; vLamp = aLamp;
      vCabW = (modelMatrix * vec4(transformed, 1.)).xyz; vCabN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = CABIN_GLSL + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += cabin();`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'tideway-cabins';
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

function lifeboat(d, x, y, z) {
  const hull = [[0, 0], [0.315, 0.063], [0.81, 0.303], [1.155, 0.749], [1.26, 1.09], [1.226, 1.214], [1.05, 1.23], [0, 1.256]];
  const canopy = [[1.185, 0], [1.037, 0.265], [0.935, 0.794], [0.779, 1.184], [0.45, 1.349], [0, 1.395]];
  lathe(d, x, y, z, hull, lifeOrange, 'enamel', 20, 2.94);
  lathe(d, x, y + 1.03, z, [[1.266, 0], [1.302, 0.081], [1.295, 0.229], [1.17, 0.278]], 0x161616, 'enamel', 20, 2.94);
  lathe(d, x, y + 1.26, z, canopy, lifeOrange, 'enamel', 20, 2.9);
  // Coxswain's cupola, hatches and the release hooks fore and aft.
  lathe(d, x - 1.9, y + 2.55, z, [[0.42, 0], [0.4, 0.22], [0.28, 0.36], [0, 0.4]], lifeOrange, 'enamel', 14);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * tau;
    d.box(x - 1.9 + 0.36 * Math.cos(a), y + 2.72, z + 0.36 * Math.sin(a), 0.16, 0.1, 0.03, 0x101418, 'glass', 0, -a + halfPi);
  }
  for (const k of sides) {
    lathe(d, x + k * 2.75, y + 2.45, z, [[0.07, 0], [0.07, 0.32], [0.11, 0.34], [0.0, 0.4]], 0x2d3134, 'metal', 8);
    d.add(new THREE.TorusGeometry(0.1, 0.025, 5, 10, Math.PI * 1.4).rotateY(halfPi).translate(x + k * 2.75, y + 2.88, z), 0x2d3134, 'metal');
  }
  for (let i = -2; i <= 2; i++) {
    const u = x + i * 1.12, r = 0.95, v = z + r * Math.sqrt(1 - (i * 1.12 / (r * 2.9)) ** 2);
    const m = new THREE.Matrix4().makeRotationX(-0.2).setPosition(u, y + 1.86, v + 0.02);
    d.add(new THREE.ShapeGeometry(roundRect(0.82, 0.48, 0.12), 2).applyMatrix4(m), 0xf3e8cb, 'enamel');
    d.add(new THREE.ShapeGeometry(roundRect(0.7, 0.38, 0.09), 2).applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.012))), 0x0b0f12, 'glass');
  }
  // Grab line looped along the gunwale.
  const line = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, u = (t - 0.5) * 6.4, r = 1.3 * Math.sqrt(Math.max(0, 1 - (u / 3.78) ** 2));
    line.push([x + u, y + 0.85 - 0.12 * Math.abs(Math.sin(t * Math.PI * 8)), z + r + 0.02]);
  }
  d.pipe(line, 0.014, 0xd9d4c4, 'laminate', 4, 48);
}

// Gravity davit: a deck plate and inclined track against the house wall,
// an arm that rises and turns outboard over the boat, and the falls.
function davit(d, a, hookY, boatB) {
  const z = b => ZC + b, white = 0xe0e2dc;
  d.box(a, 9.05, z(5.95), 0.34, 0.1, 1.45, 0xd6d8d2, 'enamel');
  bar(d, [a, 9.1, z(5.3)], [a, 9.85, z(6.25)], 0.2, 0.24, white, 'enamel');
  // Box-section arm, 220 mm wide and tapering from 340 mm deep, in three
  // straight lengths, with lightening holes through the upright.
  const arm = [[9.35, 5.42], [11.1, 5.47], [12.45, 5.85], [12.95, boatB + 0.05]];
  for (let k = 0; k < 3; k++) {
    const [y0, b0] = arm[k], [y1, b1] = arm[k + 1], depth = 0.34 - 0.04 * k;
    const upright = Math.abs(y1 - y0) > 0.95 * Math.hypot(y1 - y0, b1 - b0);
    bar(d, [a, y0 - (k ? 0.08 : 0), z(b0)], [a, y1 + (k < 2 ? 0.08 : 0), z(b1)], upright ? depth : 0.22, upright ? 0.22 : depth, white, 'enamel');
  }
  for (const y of [9.85, 10.35, 10.85]) for (const k of sides) {
    d.add(new THREE.CircleGeometry(0.07, 10).rotateY(k * halfPi).translate(a + k * 0.112, y, z(5.445)), 0x1a1d1f, 'metal');
  }
  d.rod([a - 0.13, 12.95, z(boatB + 0.08)], [a + 0.13, 12.95, z(boatB + 0.08)], 0.16, 0x8f979a, 'metal', 12);
  for (const k of [-0.06, 0.06]) d.rod([a + k, 12.86, z(boatB + 0.1)], [a + k, hookY, z(boatB)], 0.012, 0x6c7477, 'metal', 4);
  // Winch drum on the house wall at the foot of the arm.
  d.rod([a - 0.32, 9.55, z(5.36)], [a + 0.32, 9.55, z(5.36)], 0.17, 0x4d565b, 'metal', 10);
}

function liferafts(d, a0, count, y, b) {
  for (let i = 0; i < count; i++) {
    const a = a0 + i * 1.2;
    // Inclined cradle with a hydrostatic release strap.
    bar(d, [a - 0.45, y + 0.05, ZC + b - 0.55], [a - 0.45, y + 0.3, ZC + b + 0.45], 0.06, 0.08, 0x7b8487, 'metal');
    bar(d, [a + 0.45, y + 0.05, ZC + b - 0.55], [a + 0.45, y + 0.3, ZC + b + 0.45], 0.06, 0.08, 0x7b8487, 'metal');
    const c = V(a, y + 0.55, ZC + b);
    lathe(d, 0, 0, 0, [[0, -0.78], [0.2, -0.76], [0.3, -0.68], [0.33, -0.5], [0.33, -0.03], [0.35, -0.02], [0.35, 0.02], [0.33, 0.03], [0.33, 0.5], [0.3, 0.68], [0.2, 0.76], [0, 0.78]], 0xf2f2ec, 'enamel', 10)
      .rotateZ(halfPi).translate(c.x, c.y, c.z);
    d.add(new THREE.TorusGeometry(0.335, 0.012, 4, 14).rotateY(halfPi).translate(c.x - 0.36, c.y, c.z), 0xd8b22a, 'laminate');
    d.add(new THREE.TorusGeometry(0.335, 0.012, 4, 14).rotateY(halfPi).translate(c.x + 0.36, c.y, c.z), 0xd8b22a, 'laminate');
  }
}

function funnel(d) {
  const ac = y => -20.2 - 0.19 * (y - 11.7), n = 2.6;
  const at = (theta, y, grow = 0) => {
    const c = Math.cos(theta), s = Math.sin(theta), taper = 1 - 0.07 * (y - 11.7) / 6.3;
    return [ac(y) + (3.3 * taper + grow) * Math.sign(c) * Math.abs(c) ** (2 / n), y, ZC + (1.65 * taper + grow) * Math.sign(s) * Math.abs(s) ** (2 / n)];
  };
  // Bands: coral body, ivory company band, coral, black top.
  for (const [y0, y1, color] of [[11.7, 15.1, coral], [15.1, 15.72, ivory], [15.72, 17.25, coral], [17.25, 18.0, 0x121314]]) {
    d.add(sheet(40, 2, (u, v, out) => out.splice(0, 3, ...at(-u * tau, lerp(y0, y1, v)))), color, 'enamel');
  }
  // Rolled rim and the top plate with uptakes and their rain caps.
  d.add(sheet(40, 1, (u, v, out) => out.splice(0, 3, ...at(-u * tau, 18.0 + v * 0.02, 0.05 * Math.sin(v * Math.PI)))), 0x121314, 'enamel');
  const top = new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: 40 }, (_, k) => {
    const [x, , z] = at(k / 40 * tau, 17.9);
    return new THREE.Vector2(x, -(z - ZC));
  })));
  top.rotateX(-halfPi).translate(0, 17.9, ZC);
  d.add(top, 0x0e0f10, 'metal');
  for (const [u, r, h] of [[-1.1, 0.42, 1.0], [0.4, 0.36, 0.8], [1.5, 0.26, 0.6]]) {
    const x = ac(17.9) + u;
    lathe(d, x, 17.85, ZC + 0.2, [[r, 0], [r, h], [r + 0.06, h], [r + 0.06, h + 0.08], [r - 0.03, h + 0.08], [r - 0.03, h - 0.1]], 0x2a2a2a, 'metal', 14);
  }
  // Louvred intake on the funnel casing.
  for (let k = 0; k < 7; k++) {
    const y = 12.4 + k * 0.17, [x, , z] = at(halfPi, y);
    d.box(x + 0.3, y, z + 0.03, 1.9, 0.05, 0.1, 0xc81e5a, 'enamel', 0, 0, 0.5);
  }
  // Company mark on the ivory band: a mint roundel with a T.
  const [, , zf] = at(halfPi, 16.4);
  d.add(new THREE.CircleGeometry(0.5, 20).translate(ac(16.4) + 0.4, 16.45, zf + 0.04), 0x3ec9c1, 'enamel');
  letters(d, 'T', 0.58, 0.14, 0xf2f6f2, (u, v) => [ac(16.4) + 0.4 + u, 16.16 + v, zf + 0.05]);
  // Access ladder up the aft edge.
  const back = at(Math.PI, 12)[0] - 0.12;
  for (const k of [-0.22, 0.22]) d.rod([back + 0.04, 11.75, ZC + k], [back - 1.12, 17.95, ZC + k], 0.022, 0x9aa3a6, 'metal', 5);
  for (let i = 0; i < 18; i++) {
    const y = 12.0 + i * 0.33;
    d.rod([back - 0.19 * (y - 11.7), y, ZC - 0.22], [back - 0.19 * (y - 11.7), y, ZC + 0.22], 0.012, 0x9aa3a6, 'metal', 4);
  }
}

function mast(d) {
  const x = 13.4, zc = ZC;
  d.rod([x, 14.4, zc], [x, 21.8, zc], 0.17, shipWhite, 'enamel', 10, 0.075);
  for (const k of sides) bar(d, [x - 1.4, 14.42, zc + k * 0.9], [x, 18.4, zc], 0.08, 0.08, shipWhite, 'enamel');
  // Radar platforms with slotted-array scanners and their turning units.
  for (const [y, len, yaw] of [[16.9, 4.4, 0.55], [19.3, 3.0, -0.4]]) {
    d.box(x + 0.5, y, zc, 1.6, 0.08, 1.5, shipWhite, 'enamel');
    lathe(d, x + 0.5, y + 0.04, zc, [[0.3, 0], [0.3, 0.32], [0.2, 0.4], [0, 0.42]], 0x2c3134, 'enamel', 12);
    d.box(x + 0.5, y + 0.52, zc, len, 0.28, 0.12, 0xdfe2de, 'enamel', 0.04, yaw);
    railing(d, [[x - 0.3, y + 0.04, zc - 0.75], [x - 0.3, y + 0.04, zc + 0.75], [x + 1.3, y + 0.04, zc + 0.75]], 0.9, shipWhite, 0.75);
  }
  // Yard with signal halyards and the navigation lights.
  d.rod([x, 20.6, zc - 1.8], [x, 20.6, zc + 1.8], 0.05, shipWhite, 'enamel', 6);
  for (const k of [-1.6, 1.6]) rope(d, [x, 20.6, zc + k], [x - 3.5, 14.45, zc + k * 1.3], 0.15, 0.006, 0x8e8f86, 'laminate', 3, 8);
  d.add(new THREE.SphereGeometry(0.11, 8, 6).translate(x, 21.95, zc), glow(0xfff4dc, 9), 'light');
  d.add(new THREE.SphereGeometry(0.09, 8, 6).translate(x, 20.85, zc + 1.6), glow(0xfff4dc, 7), 'light');
  // Whip aerials and a satellite dome on the bridge top.
  for (const [u, w] of [[9, -4.6], [16.6, 4.2], [8.2, 3.1]]) d.rod([u, 14.4, zc + w], [u, 18.6, zc + w], 0.03, 0xd9dcd7, 'enamel', 5, 0.012);
  lathe(d, 9.4, 14.4, zc - 3, [[0.5, 0], [0.42, 0.35], [0.62, 0.42], [0.62, 0.5], [0, 0.52]], shipWhite, 'enamel', 14);
  d.add(new THREE.SphereGeometry(0.66, 16, 10, 0, tau, 0, Math.PI * 0.6).translate(9.4, 14.85, zc - 3), 0xf1f2ef, 'enamel');
}

function superstructure(d, put) {
  // Five deck houses stepping back towards the bridge.
  const blocks = [
    [-31, 23.5, 7.0, 3.6, 6.3, 4.5], [-29, 22, 7.0, 6.3, 9.0, 4.2], [-26, 9, 5.2, 9.0, 11.7, 0],
    [9, 20.5, 7.0, 9.0, 11.7, 3.8], [7, 19.5, 6.2, 11.7, 14.4, 2.6], [-9, 7, 4.6, 11.7, 14.05, 0],
  ];
  for (const [a0, a1, w, y0, y1, front] of blocks) {
    house(d, a0, a1, w, y0, y1, front);
    deckEdge(d, a0, a1, w, y1, front);
  }
  // A dark bulkhead line where each deck house meets the deck below.
  for (const [a0, a1, w, y0, , front] of blocks) {
    if (y0 < 4) continue;
    const g = new THREE.ExtrudeGeometry(plan(a0 - 0.01, a1 + 0.01, w + 0.05, front > 0 ? front + 0.05 : 0, 0.62, 64), { depth: 0.05, bevelEnabled: false, curveSegments: front > 0 ? 6 : 3 });
    g.deleteAttribute('uv');
    d.add(g.rotateX(halfPi).translate(0, y0 + 0.08, ZC), 0x8d948f, 'enamel');
  }
  // Dished plating on the berth side, with 6 mm weld beads at the butts.
  plating(d, -30.3, 18.9, 3.68, 6.22, ZC + 7.04);
  plating(d, -28.3, 17.7, 6.38, 8.92, ZC + 7.04);
  plating(d, 9.7, 16.6, 9.08, 11.62, ZC + 7.04);
  for (const [a0, a1, y0, y1, pitch] of [[-30.4, 18.6, 3.7, 6.2, 2.4], [-28.4, 17.5, 6.4, 8.9, 2.5]]) {
    for (let a = a0 + 1.2; a < a1; a += pitch) d.rod([a, y0, ZC + 7.046], [a, y1, ZC + 7.046], 0.003, seam, 'powder', 4);
  }
  for (const y of [5.05 + 0.95, 7.65 + 1.0]) d.rod([-30.2, y, ZC + 7.046], [18.6, y, ZC + 7.046], 0.003, seam, 'powder', 4);
  // Deck A: cabin windows.
  for (let i = 0; i < 26; i++) {
    const a = -29.4 + i * 1.9;
    if (doors.some(x => Math.abs(x - a) < 0.9)) continue;
    shipWindow(d, a, SHIP.deckA, ZC + 7.04, 0, 1.0, 0.74, 0.14, cabinState(i, 101, 0.36, 0.5), hash(i, 102));
    if (hash(i, 103) > 0.45) stain(d, a + (hash(i, 104) > 0.5 ? 0.5 : -0.5), SHIP.deckA - 0.38, ZC + 7.048, 0.03, 0.4 + 1.0 * hash(i, 105));
  }
  for (const a of doors) shipDoor(d, a, 3.62, ZC + 7.04);
  // Deck B: panoramic lounge windows.
  for (let i = 1; i < 19; i++) {
    const a = -27.6 + i * 2.5;
    shipWindow(d, a, SHIP.deckB, ZC + 7.04, 0, 2.0, 1.32, 0.2, cabinState(i, 201, 0.12, 0.24), hash(i, 202));
    if (hash(i, 203) > 0.45) stain(d, a + (hash(i, 204) > 0.5 ? 1.0 : -1.0), SHIP.deckB - 0.68, ZC + 7.048, 0.03, 0.4 + 1.0 * hash(i, 205));
  }
  // Forward lounge: windows wrap round the rounded front of deck B and C.
  for (const [a1, w, front, y, n, ww, hh] of [[22, 7.0, 4.2, SHIP.deckB, 7, 1.5, 1.3], [20.5, 7.0, 3.8, 10.35, 7, 1.35, 1.2]]) {
    for (let k = 0; k < n; k++) {
      const phi = -1.25 + k * 2.5 / (n - 1);
      const a = a1 - front + front * Math.cos(phi), b = w * Math.sin(phi);
      if (b < -2) continue;
      const nx = Math.cos(phi) / front, nz = Math.sin(phi) / w;
      shipWindow(d, a + nx * 0.03 / Math.hypot(nx, nz), y, ZC + b + nz * 0.03 / Math.hypot(nx, nz), Math.atan2(nx, nz), ww, hh, 0.18, hash(k, 301 + y | 0) < 0.2 ? 0 : 1, hash(k, 302));
    }
  }
  for (let i = 0; i < 3; i++) shipWindow(d, 10.2 + i * 2.3, 10.35, ZC + 7.04, 0, 1.6, 1.2, 0.18, 1, hash(i, 401));
  // Boat deck house behind the lifeboats.
  for (let i = 0; i < 15; i++) {
    shipWindow(d, -25 + i * 2.25, 10.35, ZC + 5.24, 0, 1.15, 0.9, 0.14, cabinState(i, 501, 0.4, 0.55), hash(i, 502));
  }
  for (const a of [-23.9, 7.6]) shipDoor(d, a, 9.02, ZC + 5.24);
  // Officers' deck behind the bridge.
  for (let i = 0; i < 8; i++) shipWindow(d, -7.6 + i * 1.85, 12.95, ZC + 4.64, 0, 0.8, 0.66, 0.12, hash(i, 601) < 0.5 ? 0 : 1, hash(i, 602));
  // Wheelhouse: dark raked windows and two instrument glows. Bridges stay
  // dark at night so the watch keeps its night vision.
  for (let k = 0; k < 7; k++) {
    const phi = -1.2 + k * 0.4, front = 2.6, w = 6.2;
    const a = 19.5 - front + front * Math.cos(phi), b = w * Math.sin(phi);
    if (b < -2.6) continue;
    const nx = Math.cos(phi) / front, nz = Math.sin(phi) / w, l = Math.hypot(nx, nz);
    shipWindow(d, a + 0.04 * nx / l, 13.2, ZC + b + 0.04 * nz / l, Math.atan2(nx, nz), 1.25, 1.15, 0.08, 0, 0, 0.2);
  }
  for (let i = 0; i < 4; i++) shipWindow(d, 8.4 + i * 1.6, 13.2, ZC + 6.24, 0, 1.25, 1.1, 0.08, 0, 0);
  d.box(18.2, 12.62, ZC + 3.2, 0.6, 0.03, 0.4, glow(0x6dff9a, 0.5), 'light');
  d.box(18.0, 12.6, ZC + 1.2, 0.4, 0.03, 0.3, glow(0xff9a40, 0.45), 'light');
  // Enclosed starboard bridge wing, carried on knees over the side.
  house(d, 15.6, 19.0, 0.86, 11.75, 14.38, 0, shipWhite, 0.3).translate(0, 0, 7.04);
  for (const a of [16.2, 18.4]) bar(d, [a, 11.75, ZC + 6.3], [a, 10.2, ZC + 7.0], 0.12, 0.3, shipWhite, 'enamel');
  for (let i = 0; i < 2; i++) shipWindow(d, 16.5 + i * 1.65, 13.2, ZC + 7.94, 0, 1.3, 1.1, 0.08, 0, 0);
  shipWindow(d, 19.03, 13.2, ZC + 7.04, halfPi, 1.2, 1.1, 0.08, 0, 0);
  // Starboard sidelight in its screened box on the wing.
  d.box(18.6, 14.62, ZC + 7.7, 0.45, 0.4, 0.08, 0x141618, 'metal');
  d.add(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10).translate(18.6, 14.62, ZC + 7.81), glow(0x30ff7a, 7), 'light');
  // Rails along the open boat deck between the boats and round the tops.
  const boats = [-19.8, -11.4, -3, 5.4];
  railing(d, [[-26, 9.0, ZC + 6.95], [-23.8, 9.0, ZC + 6.95]]);
  railing(d, [[-30.9, 6.3, ZC + 7.0], [-30.9, 6.3, ZC - 7.0]]);
  railing(d, [[-28.9, 9.0, ZC + 7.0], [-28.9, 9.0, ZC - 7.0]]);
  railing(d, [[-25.9, 11.7, ZC - 5.1], [-25.9, 11.7, ZC + 5.1], [-9.2, 11.7, ZC + 5.1]]);
  railing(d, [[7.4, 14.4, ZC + 6.1], [17.0, 14.4, ZC + 6.1]], 1.0);
  railing(d, [[-8.8, 14.05, ZC + 4.5], [6.8, 14.05, ZC + 4.5]], 1.0);
  railing(d, [[-36.4, sheer(-36.4), ZC + 6.2], [-31.2, sheer(-31.2), ZC + 6.95]], 1.0);
  // Lifeboats in their gravity davits, outboard of the boat deck.
  for (const a of boats) {
    lifeboat(d, a, 9.55, ZC + 6.55);
    for (const k of sides) davit(d, a + k * 2.75, 12.42, 6.55);
    // Gripe straps hold each boat against its chocks.
    for (const k of [-1.3, 1.3]) d.pipe([[a + k, 12.3, ZC + 5.6], [a + k, 11.9, ZC + 6.6], [a + k, 10.6, ZC + 7.85], [a + k, 9.6, ZC + 7.4]], 0.02, 0x3a3f44, 'laminate', 4, 12);
  }
  liferafts(d, -25.6, 3, 9.0, 6.25);
  liferafts(d, 10.0, 4, 11.7, 6.6);
  // Marine evacuation chute container on the aft deck.
  d.box(-30.0, 7.55, ZC + 5.6, 1.6, 2.4, 2.0, 0xf0f0ea, 'enamel', 0.06);
  d.box(-30.0, 8.2, ZC + 6.62, 1.2, 0.3, 0.03, 0xd22a1e, 'enamel');
  // Deck floodlights under the boat deck overhang.
  for (const a of [-23, -15.6, -7.2, 1.2, 8.3]) {
    d.box(a, 8.86, ZC + 6.75, 0.36, 0.1, 0.24, 0x3a3f42, 'metal');
    d.box(a, 8.8, ZC + 6.75, 0.3, 0.02, 0.18, glow(0xfff0d0, 2.4), 'light');
  }
  funnel(d);
  mast(d);
  // Foremast with the anchor light, and the stern light.
  d.rod([34.2, sheer(34.2), ZC], [34.2, 11.8, ZC], 0.11, shipWhite, 'enamel', 8, 0.06);
  d.add(new THREE.SphereGeometry(0.1, 8, 6).translate(34.2, 11.95, ZC), glow(0xfff4dc, 8), 'light');
  d.rod([-36.2, sheer(-36.2), ZC + 1.5], [-36.2, sheer(-36.2) + 2.4, ZC + 1.5], 0.06, shipWhite, 'enamel', 6);
  d.add(new THREE.SphereGeometry(0.09, 8, 6).translate(-36.2, sheer(-36.2) + 2.5, ZC + 1.5), glow(0xfff4dc, 7), 'light');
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
function teeBollard(d, x, y, z, scale = 1, yaw = 0, finish = 'yellow', stem = 1, far = false) {
  const s = scale, lift = 0.3 * (stem - 1), yellow = finish === 'yellow';
  const paint = linear(yellow ? 0xe8c21a : castIron), rust = linear(0x6b3a1f), bare = linear(0x77746c);
  const place = g => g.rotateY(-yaw).translate(x, y, z);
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
      const c = plateCol.clone().lerp(rust, 0.6 * smooth(0.24, 0.31, rad) * (0.6 + 0.4 * hash(i, 17)));
      bc.push(c.r, c.g, c.b);
    }
    base.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  }
  d.add(place(base), 0xffffff, 'powder');
  if (!far) for (let k = 0; k < 6; k++) {
    const a = (k + 0.5) * tau / 6, u = 0.22 * s * Math.cos(a), w = 0.22 * s * Math.sin(a);
    d.add(place(new THREE.CircleGeometry(0.045 * s, 10).rotateX(-halfPi).translate(u, 0.07 * s, w)), 0x55534e, 'stone');
    d.add(place(new THREE.CylinderGeometry(0.022 * s, 0.025 * s, 0.03 * s, 6).translate(u, 0.085 * s, w)), 0x2a2420, 'metal');
  }
  // Stem, filleted into the plate; the rope band is polished on black ones.
  const rimY = (0.39 + lift) * s, prof = [[0.2, 0.06], [0.165, 0.08], [0.145, 0.12], [0.138, 0.18], [0.135, 0.3 + lift], [0.135, 0.38 + lift]];
  const stemG = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r * s, h * s)), far ? 8 : 14);
  stemG.deleteAttribute('uv');
  const sp = stemG.attributes.position, scol = [];
  for (let i = 0; i < sp.count; i++) {
    const h = sp.getY(i) / s, c = paint.clone();
    if (!yellow && h > 0.2 + lift && h < 0.33 + lift) c.lerp(bare, 0.75);
    if (h < 0.1) c.lerp(rust, 0.65);
    scol.push(c.r, c.g, c.b);
  }
  stemG.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3));
  d.add(place(stemG), 0xffffff, 'powder');
  // Head rows: underside from the stem out to the rim, the rounded rim, the crown.
  const cols = far ? 10 : 32;
  const head = sheet(cols, 8, (u, v, out, i, j) => {
    const theta = -u * tau, r = bollardPlan(theta), drop = tan35 * (r - 0.14);
    // The horns droop 15 degrees past the stem and the crown domes 40 mm.
    let [rr, yy] = [[0.14, -drop], [(0.14 + r) / 2, -drop / 2], [r - 0.01, 0], [r, 0.02], [r, 0.05],
      [r - 0.006, 0.064], [r - 0.02, 0.07], [0.55 * r, 0.073 + 0.028], [0, 0.075 + 0.04]][j];
    yy -= tan15 * Math.max(rr - 0.15, 0);
    out[0] = rr * s * Math.cos(theta); out[1] = rimY + yy * s; out[2] = rr * s * Math.sin(theta);
  }, ([px, , pz], c, i, j) => {
    c.copy(paint);
    const tip = smooth(0.2, 0.34, Math.hypot(px, pz) / s);
    if (j < 3) c.lerp(rust, (yellow ? 0.55 : 0.35) * (0.5 + 0.5 * hash(i, j + 9)));
    // Rope wear takes the paint off the rim edge first.
    else if (j < 6) c.lerp(rust, (yellow ? 0.4 : 0.25) * (0.55 + 0.45 * Math.sin(i * tau / cols * 5 + j)));
    // Chipped paint at the horn tips, worn smooth on the black crown; both
    // vary slowly round the head so the crown shows no radial streaks.
    else if (yellow) c.lerp(rust, 0.3 * tip * (0.6 + 0.4 * Math.sin(i * tau / cols * 3 + 1)));
    else if (j > 5) c.lerp(bare, 0.12);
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
  d.add(place(head), 0xffffff, 'powder');
}

// Galvanised post with a ball top and a cast eye for the chain.
function chainPost(d, x, y, z, h = 0.95) {
  lathe(d, x, y, z, [[0.09, 0], [0.09, 0.02], [0.05, 0.04], [0.045, 0.06], [0.045, h - 0.02], [0.05, h], [0.035, h + 0.02]], galv, 'metal', 10);
  d.add(new THREE.SphereGeometry(0.055, 10, 6).translate(x, y + h + 0.05, z), galv, 'metal');
  d.add(new THREE.TorusGeometry(0.035, 0.01, 4, 8).translate(x, y + h - 0.1, z), galv, 'metal');
}

// Harbour lantern: a cast base, fluted collar, tapering shaft, gallery,
// glazed lantern (lit) and a ventilated cap with a finial.
function lampPost(d, x, y, z, height = 5) {
  const iron = 0x24302c, h = height - 0.75;
  lathe(d, x, y, z, [[0.2, 0], [0.2, 0.06], [0.17, 0.1], [0.17, 0.32], [0.13, 0.38], [0.125, 0.55], [0.15, 0.58], [0.15, 0.64], [0.11, 0.7],
    [0.085, h - 0.1], [0.1, h - 0.06], [0.1, h], [0.06, h + 0.04]], iron, 'paint', 10);
  // Flutes on the collar.
  for (let k = 0; k < 8; k++) {
    const a = k * tau / 8;
    d.box(x + 0.172 * Math.cos(a), y + 0.21, z + 0.172 * Math.sin(a), 0.02, 0.2, 0.02, iron, 'paint', 0, -a);
  }
  const top = y + h + 0.04;
  lathe(d, x, top, z, [[0.06, 0], [0.16, 0.05], [0.19, 0.07], [0.19, 0.1], [0.17, 0.11]], iron, 'paint', 10);
  lathe(d, x, top + 0.11, z, [[0.13, 0], [0.16, 0.36], [0, 0.36]], glow(warmLamp, 4.2), 'light', 12);
  for (let k = 0; k < 4; k++) {
    const a = k * tau / 4 + Math.PI / 4;
    d.rod([x + 0.14 * Math.cos(a), top + 0.1, z + 0.14 * Math.sin(a)], [x + 0.165 * Math.cos(a), top + 0.47, z + 0.165 * Math.sin(a)], 0.012, iron, 'paint', 4);
  }
  lathe(d, x, top + 0.46, z, [[0.2, 0], [0.22, 0.03], [0.12, 0.15], [0.06, 0.2], [0.07, 0.23], [0.02, 0.32], [0, 0.34]], iron, 'paint', 10);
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
  for (const [u, v, w, h] of [[0, 0.87, 0.84, 0.05], [0, 1.72, 0.84, 0.05], [-0.395, 1.295, 0.05, 0.9], [0.395, 1.295, 0.05, 0.9]]) {
    place(d.box(u, v, 0, w, h, 0.28, shell, 'enamel', 0.025));
  }
  place(d.box(0, 1.295, back, 0.74, 0.8, 0.02, 0x8a1d16, 'enamel'));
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
    const r = R + 0.052 + 0.03 * bulge;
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
  // Pictogram plate above.
  place(d.box(0, 1.88, -0.02, 0.36, 0.24, 0.01, 0x1d7a46, 'enamel'));
  d.add(place(new THREE.RingGeometry(0.055, 0.085, 14).translate(0, 1.88, -0.013)), 0xf4f4ef, 'enamel');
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
// Chain-hung cylindrical fender with an open bore and a bar through it.
function cylinderFender(d, x, y, z, len = 1.8, od = 0.7, out = -1) {
  const ri = od * 0.22, ro = od * 0.5;
  const g = new THREE.LatheGeometry([[ri, len], [ri, 0], [ro - 0.03, 0], [ro, 0.03], [ro, len - 0.03], [ro - 0.03, len], [ri, len]].map(([r, h]) => new THREE.Vector2(r, h)), 14);
  g.deleteAttribute('uv');
  g.rotateZ(-halfPi).translate(x - len / 2, y, z + out * od * 0.5);
  d.add(rubberize(g, y - ro, y + ro), 0xffffff, 'rubber');
  d.rod([x - len / 2 - 0.12, y, z + out * od * 0.5], [x + len / 2 + 0.12, y, z + out * od * 0.5], 0.05, galv, 'metal', 8);
  for (const k of sides) {
    const ex = x + k * (len / 2 + 0.08);
    d.box(ex, y + 0.75, z + out * 0.01, 0.16, 0.16, 0.03, galv, 'metal');
    chain(d, [ex, y + 0.72, z + out * 0.05], [ex, y + 0.02, z + out * od * 0.5], 0.02, 0.075, galv, true);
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
  const len = a.distanceTo(throat), sag = len * len / 200;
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
  // Eye legs: from the throat out to the stem and round its far side,
  // under a dark chafe sleeve where they bear on the cast iron.
  const wrap = Math.acos(Math.min(1, re / (0.9 + re)));
  const around = [];
  for (let k = 0; k <= 10; k++) {
    const ang = wrap + k / 10 * (tau - 2 * wrap);
    around.push(V(bx, eyeY, bz).addScaledVector(toShip, re * Math.cos(ang)).addScaledVector(side, re * Math.sin(ang)));
  }
  const legs = [throat.clone().addScaledVector(toShip, 0.05), ...around, throat.clone().addScaledVector(toShip, 0.05)];
  const eye = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(legs), 24, r0 * 0.8, 7);
  eye.deleteAttribute('uv');
  d.add(eye, ropeDirty.getHex(), 'rubber');
  const sleeve = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(around.slice(1, -1)), 12, r0 * 1.05, 6);
  sleeve.deleteAttribute('uv');
  d.add(sleeve, 0x2b2c2a, 'rubber');
  return at;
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
  const g = new THREE.LatheGeometry(profile, 48, 0.05, tau - 0.1);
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

function berth(d, put) {
  // Precast coping units on the outer ledge, chamfered at the sea edge
  // and joined with dark sealant.
  const profile = new THREE.Shape([[-ledge.z0, 0], [-ledge.z1 - 0.1, 0], [-ledge.z1, -0.1], [-ledge.z1, -0.62], [-ledge.z0, -0.62]].map(([u, v]) => new THREE.Vector2(u, v)));
  for (let x = -ledge.x; x < ledge.x - 0.01; x += 2.5) {
    const len = Math.min(2.5, ledge.x - x) - 0.012;
    const g = new THREE.ExtrudeGeometry(profile, { depth: len, bevelEnabled: false });
    g.deleteAttribute('uv');
    d.add(g.rotateY(halfPi).translate(x + 0.006, 0, 0), 0x8e9393, 'stone');
    d.box(x, -0.06, (ledge.z0 + ledge.z1) / 2, 0.012, 0.1, 1.3, 0x1c1f20, 'stone');
  }
  // Galvanised nosing angle along the chamfer.
  d.rod([-ledge.x, -0.05, ledge.z1 - 0.03], [ledge.x, -0.05, ledge.z1 - 0.03], 0.03, galv, 'metal', 6);
  // Quay wall below with the tidal stain, weed line and wet sheen.
  d.add(sheet(82, 6, (u, v, out) => {
    out[0] = lerp(ledge.x, -ledge.x, u); out[1] = [-3.4, -1.6, -1.25, -0.95, -0.78, -0.68, -0.62][Math.round(v * 6)]; out[2] = ledge.z1;
  }, ([x, y], c, i) => {
    const streak = 0.85 + 0.3 * hash(i, 77);
    c.setRGB(0.32, 0.33, 0.32).multiplyScalar(streak * (y > -0.7 ? 1 : y > -0.97 ? 0.6 : 0.3));
    if (y < -0.75 && y > -1.3) c.lerp(linear(0x1c2617), 0.6);
  }), 0xffffff, 'stone');
  // D-fenders along the coping face between the ladders.
  const ladders = [-38, -27, -3, 3, 27, 38];
  const dShape = new THREE.Shape();
  dShape.moveTo(0, -0.12); dShape.lineTo(0.06, -0.12); dShape.absarc(0.06, 0, 0.12, -halfPi, halfPi, false); dShape.lineTo(0, 0.12); dShape.lineTo(0, -0.12);
  const runs = [-ledge.x + 0.6, ...ladders.flatMap(x => [x - 0.7, x + 0.7]), ledge.x - 0.6];
  for (let k = 0; k < runs.length; k += 2) {
    const [x0, x1] = [runs[k], runs[k + 1]];
    if (x1 - x0 < 1) continue;
    const g = new THREE.ExtrudeGeometry(dShape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 8 });
    g.deleteAttribute('uv');
    d.add(rubberize(g.rotateY(halfPi).translate(x0, -0.34, ledge.z1), -0.46, -0.22), 0xffffff, 'rubber');
  }
  for (const x of ladders) quayLadder(d, x, 0, ledge.z1);
  for (let x = -36; x <= 36; x += 9) if (!ladders.some(l => Math.abs(l - x) < 2) && !dolphins.some(f => Math.abs(f.x - x) < 2.5)) cylinderFender(d, x, -0.82, ledge.z1);
  // Safety chain on posts along the edge in front of the promenade.
  const posts = [];
  for (let x = -9.6; x <= 9.61; x += 2.4) posts.push(x);
  const clear = x => !dolphins.some(f => Math.abs(f.x - x) < 2.2);
  posts.forEach((x, k) => {
    if (!clear(x)) return;
    chainPost(d, x, 0, ledge.z1 + 0.22);
    const next = posts[k + 1];
    if (next !== undefined && clear(next) && !ladders.some(l => l > x && l < next)) {
      chain(d, [x + 0.06, 0.8, ledge.z1 + 0.22], [next - 0.06, 0.8, ledge.z1 + 0.22], 0.25);
      for (const e of [x + 0.03, next - 0.03]) shackle(d, e, 0.81, ledge.z1 + 0.22, halfPi);
    }
  });
  // Lanterns, lifebuoys and mooring bollards on the ledge.
  for (const x of [-34, -22, -10, 10, 22, 34]) lampPost(d, x, 0, -26.75, 5.2);
  for (const x of [-30, -6, 18]) lifebuoyCabinet(d, x, 0, -26.62, 0);
  // Each shore bollard records where the eye of its line sits on the stem.
  const shore = { bow: [39.2, 0.5, -26.72], stern: [-39.4, 0.5, -26.72], fwd: [30.5, 0.5, -26.72], aft: [-31.5, 0.5, -26.72] };
  for (const [x, , z] of Object.values(shore)) {
    d.box(x, 0.06, z, 0.9, 0.12, 0.9, 0x7c8180, 'stone', 0.03);
    teeBollard(d, x, 0.12, z, 1.25, 0, 'black');
  }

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
  const onShore = ([x, , z]) => [x, 0.12, z, 1.25];
  const lines = [
    [fair(33.2), onShore(shore.bow)],
    [fair(29.4), onShore(shore.fwd)],
    [[21, 2.55, ZC + halfBreadth(21, 2.55) + 0.05], [13.6, 1.8, -30.9, 1.3]],
    [[-25.5, 2.55, ZC + halfBreadth(-25.5, 2.55) + 0.05], [-12.4, 1.8, -30.9, 1.3]],
    [fair(-31.6), onShore(shore.aft)],
    [fair(-35.6), onShore(shore.stern)],
  ];
  for (const [p, bollard] of lines) {
    const at = hawser(d, p, bollard);
    // Rat guard 2 m down the line from the chock.
    const total = V(...p).distanceTo(at(1)), t = 2 / total;
    ratGuard(d, at(t), at(t + 0.01).sub(at(t - 0.01)).normalize());
  }

  // Passenger gangway from the aft side door to the west building, on a
  // trestle tower standing in the water.
  const door = V(-27.2, 6.3, ZC + 7.12), tower = V(-36.6, 6.6, -29.9), wall = V(-45.1, 6.6, -29.6);
  gangway(d, door, V(tower.x + 1.25, 6.6, tower.z));
  gangway(d, V(tower.x - 1.25, 6.6, tower.z), wall);
  d.box(tower.x, 7.95, tower.z, 2.7, 2.9, 2.7, 0xb5bbbb, 'enamel', 0.04);
  for (const [u, w] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) d.rod([tower.x + u, 6.5, tower.z + w], [tower.x + u, -3.5, tower.z + w], 0.17, 0x4a5356, 'paint', 10);
  for (let y = -0.6; y < 6; y += 2.2) {
    for (const k of sides) {
      bar(d, [tower.x - 1.1, y, tower.z + k * 1.1], [tower.x + 1.1, y + 2.1, tower.z + k * 1.1], 0.08, 0.08, 0x4a5356, 'paint');
      bar(d, [tower.x + k * 1.1, y, tower.z - 1.1], [tower.x + k * 1.1, y + 2.1, tower.z + 1.1], 0.08, 0.08, 0x4a5356, 'paint');
    }
  }
  // Bellows at the ship's door.
  for (let k = 0; k < 6; k++) bar(d, [door.x - 0.4 - k * 0.12, 6.25, door.z + 0.02 + k * 0.05], [door.x - 0.4 - k * 0.12, 9.15, door.z + 0.02 + k * 0.05], 2.5, 0.05, 0x161718, 'laminate');
  void put;
}

// Enclosed gangway tube: ribbed cladding, a lit window band on the quay
// side, a crowned roof and a lattice girder underneath.
function gangway(d, p, q) {
  const dir = q.clone().sub(p).setY(0).normalize(), len = p.distanceTo(q);
  const side = V(0, 0, 0).crossVectors(dir, UP).normalize();
  const out = side.z > 0 ? side : side.clone().negate();
  const at = (t, o, y) => p.clone().lerp(q, t).addScaledVector(out, o).setY(lerp(p.y, q.y, t) + y);
  bar(d, at(0, 0, 1.45), at(1, 0, 1.45), 2.3, 2.7, 0xc9cfcf, 'enamel');
  bar(d, at(0, 0, 2.85), at(1, 0, 2.85), 2.45, 0.14, 0xb4baba, 'enamel');
  const n = Math.max(1, Math.round(len / 1.4));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, c = at(t, 1.16, 1.55), yaw = Math.atan2(out.x, out.z);
    const g = new THREE.PlaneGeometry(len / n - 0.22, 0.85, 1, 2);
    const col = [];
    for (let k = 0; k < g.attributes.position.count; k++) {
      const v = (g.attributes.position.getY(k) + 0.425) / 0.85, c2 = glow(0xe8f1ff, 1.1 + 1.2 * v);
      col.push(c2.r, c2.g, c2.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    d.add(g.rotateY(yaw).translate(c.x, c.y, c.z), 0xffffff, 'light');
    const m = at(i / n, 1.17, 1.45);
    bar(d, m.clone().setY(m.y - 1.3), m.clone().setY(m.y + 1.3), 0.08, 0.06, 0x8d9595, 'enamel');
  }
  for (const y of [0.98, 2.02]) bar(d, at(0, 1.18, y), at(1, 1.18, y), 0.04, 0.08, 0x8d9595, 'enamel');
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2);
    bar(d, at(t, 1.16, -0.05), at(Math.min(1, t + 0.5 / n), 1.16, -0.75), 0.07, 0.07, 0x50595c, 'paint');
  }
  bar(d, at(0, 1.16, -0.78), at(1, 1.16, -0.78), 0.1, 0.12, 0x50595c, 'paint');
}

// ---------------------------------------------------------------- quay inside

function quayInside(d, put) {
  // The old quay posts become cast tee bollards on chamfered plinths.
  // The plinth sits inside the existing collision proxy.
  for (const s of sides) for (const x of [s * 7, s * 16, s * 23]) {
    d.box(x, 0.225, -24.8, 0.5, 0.45, 0.5, 0x8d9190, 'stone', 0.035);
    d.box(x, 0.452, -24.8, 0.42, 0.01, 0.42, 0x6d7171, 'stone');
    teeBollard(d, x, 0.455, -24.8, 0.72, 0, 'yellow', 2.1);
    // A spare line hangs from the head and lies coiled on the deck.
    d.add(new THREE.TorusGeometry(0.13, 0.02, 5, 14).rotateX(1.25).translate(x, 0.86, -24.7), 0x2c5a92, 'laminate');
    const coil = [];
    for (let t = 0; t <= 1; t += 1 / 40) {
      const a = t * 4.6 * tau, r = 0.09 + 0.2 * t;
      coil.push([x + 0.62 * s + r * Math.cos(a), 0.022, -24.55 + r * Math.sin(a)]);
    }
    coil.push([x + 0.3 * s, 0.25, -24.66], [x + 0.08 * s, 0.7, -24.7]);
    d.pipe(coil, 0.02, 0x2c5a92, 'laminate', 4, 46);
  }
  // Slot drain along the parapet foot, flush with the deck.
  d.box(0, 0.008, -25.58, 80, 0.016, 0.16, 0x2a3034, 'metal');
  d.box(0, 0.017, -25.58, 80, 0.004, 0.03, 0x0a0c0d, 'metal');
  for (let x = -39; x < 40; x += 1) d.box(x, 0.0185, -25.58, 0.02, 0.003, 0.16, 0x4a5256, 'metal');
  // Precast coping on the parapet: 0.38 x 0.12 with eased arrises, 2 m
  // units jointed between the posts, and a drip groove under each overhang.
  d.box(0, 0.955, -25.85, 81.2, 0.12, 0.38, 0x9a9c97, 'stone', 0.015);
  for (let x = -39; x < 40; x += 2) d.box(x, 0.955, -25.85, 0.012, 0.122, 0.384, 0x4b4d4b, 'stone');
  for (const z of [-26.025, -25.675]) d.box(0, 0.8935, z, 81.2, 0.004, 0.008, 0x262826, 'stone');
  // Glazing: a 50 x 20 mm pressure cap on the sea face of each mullion,
  // black EPDM gaskets where the glass meets it, and along the transoms.
  for (let x = -40; x <= 40; x += 2) {
    d.box(x, 4.65, -25.92, 0.05, 7.3, 0.02, 0x2e3639, 'powder');
    for (const k of sides) d.box(x + k * 0.033, 4.65, -25.85, 0.006, 7.3, 0.075, 0x0c0d0d, 'rubber');
  }
  for (const y of [3.7, 8.3]) for (const k of sides) d.box(0, y + k * 0.043, -25.85, 81.2, 0.006, 0.075, 0x0c0d0d, 'rubber');
  // Ladder cable tray along the soffit on the sea side, and berth signs on
  // brackets from the mullions, both well above head height.
  for (const z of [-22.35]) {
    for (const k of sides) d.box(0, 2.52, z + k * 0.15, 19.6, 0.06, 0.012, 0x9aa3a6, 'metal');
    for (let x = -9.6; x <= 9.6; x += 0.3) d.box(x, 2.495, z, 0.025, 0.012, 0.3, 0x9aa3a6, 'metal');
    for (let x = -9; x <= 9; x += 1.5) d.box(x, 2.62, z, 0.03, 0.2, 0.36, 0x6c767a, 'metal');
    for (const [y, c] of [[2.53, 0x1d1f20], [2.545, 0x2a2b2c], [2.54, 0x3b2f22]]) d.rod([-9.6, y, z - 0.08 + (c & 7) * 0.02], [9.6, y, z - 0.08 + (c & 7) * 0.02], 0.018, c, 'laminate', 6);
  }
  for (const x of [-30, -20, 20, 30]) {
    // A 60 mm arm off the mullion carries a spreader; the sign hangs from
    // it on two 40 x 8 mm flat bars with a clevis and pin at each end.
    d.box(x, 3.55, -25.72, 0.06, 0.06, 0.3, galv, 'metal');
    d.box(x, 3.53, -25.6, 0.62, 0.04, 0.04, galv, 'metal');
    for (const k of sides) {
      const hx = x + k * 0.25;
      d.box(hx, 3.35, -25.6, 0.04, 0.2, 0.008, galv, 'metal');
      for (const [y, flip] of [[3.48, 1], [3.235, -1]]) {
        for (const e of sides) d.box(hx, y + flip * 0.012, -25.6 + e * 0.011, 0.045, 0.045, 0.006, galv, 'metal');
        d.rod([hx, y, -25.62], [hx, y, -25.58], 0.006, 0xb9bec2, 'stainless', 6);
      }
    }
    d.box(x, 3.0, -25.6, 0.7, 0.42, 0.04, 0x0d2233, 'enamel', 0.01);
    d.box(x, 2.84, -25.578, 0.6, 0.03, 0.004, 0xf2c14a, 'enamel');
    letters(d, '06', 0.22, 0.04, 0xf1f3ee, (u, v) => [x + u, 2.9 + v, -25.577]);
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
    bar(d, ...girder, 0.9, 1.0, red, 'powder');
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
  for (const s of sides) d.rod(nose.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.25 - 0.1), nose.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.25 + 0.1), 0.42, 0x2d3133, 'metal', 12);
  // Luffing ropes from the apex to the jib, and the hoist falls.
  const tie = foot.clone().addScaledVector(jibDir, 17);
  for (const s of sides) d.rod(apex.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.35), tie.clone().addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.35), 0.03, 0x2a2a2a, 'metal', 4);
  const hookY = nose.y - 6 - 9 * seed;
  for (const s of sides) d.rod(nose.clone().add(V(0, -0.2, 0)).addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.12), V(nose.x, hookY + 1.1, nose.z).addScaledVector(V(-Math.sin(slew), 0, Math.cos(slew)), s * 0.12), 0.028, 0x2a2a2a, 'metal', 4);
  lathe(d, nose.x, hookY, nose.z, [[0.1, -0.2], [0.35, 0], [0.42, 0.5], [0.3, 1.1], [0.1, 1.2]], 0xd2a21c, 'paint', 12);
  d.add(new THREE.TorusGeometry(0.22, 0.07, 6, 12, Math.PI * 1.5).rotateY(slew).translate(nose.x, hookY - 0.42, nose.z), 0x2d3133, 'metal');
  // Red obstruction lights and the jib floodlights.
  for (const p of [apex.clone().setY(apex.y + 0.6), nose.clone().setY(nose.y + 0.7)]) d.add(new THREE.SphereGeometry(0.2, 8, 6).translate(p.x, p.y, p.z), glow(0xff2a18, 10), 'light');
  for (const t of [0.35, 0.7]) {
    const p = foot.clone().addScaledVector(jibDir, 27 * t).add(V(0, -0.8, 0));
    d.box(p.x, p.y, p.z, 0.5, 0.18, 0.4, glow(0xfff1cf, 7), 'light', 0, -slew);
  }
  for (const [u, w] of [[-2.3, -2.8], [2.3, 2.8]]) d.box(x + u, 9.9, z + w, 0.45, 0.2, 0.35, glow(0xfff1cf, 6), 'light');
  return [apex.clone().setY(apex.y + 0.6), nose.clone().setY(nose.y + 0.7)];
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
    d.box(xc, 0.25, -65, w, 0.7, 33, 0x6f7473, 'stone');
    // Coping with a chamfer, the quay face and its tidal band.
    d.box(xc, 0.55, -48.75, w, 0.3, 0.5, 0x9a9f9e, 'stone', 0.06);
    d.add(sheet(40, 3, (u, v, out) => {
      out[0] = lerp(x0, x1, s > 0 ? u : 1 - u); out[1] = [-3, -1.25, -0.6, 0.4][Math.round(v * 3)]; out[2] = -48.5;
    }, ([, y], c, i) => c.setRGB(0.3, 0.31, 0.3).multiplyScalar((y > -0.65 ? 1 : 0.45) * (0.85 + 0.3 * hash(i, 5)))), 0xffffff, 'stone');
    d.box(s * 28.25, -1.2, -65, 0.5, 3.6, 33, 0x4c5150, 'stone');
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

function roofs(d, lights) {
  const plant = 0x5a5f61, dark = 0x1e2224;
  for (const b of skyline) {
    const [x, , z, w, , dp] = b.tiers.at(-1), y = b.top, s = b.seed;
    // Parapet upstand.
    for (const [px, pz, pw, pd] of [[x, z - dp / 2 + 0.12, w, 0.25], [x, z + dp / 2 - 0.12, w, 0.25], [x - w / 2 + 0.12, z, 0.25, dp], [x + w / 2 - 0.12, z, 0.25, dp]]) {
      d.box(px, y + 0.45, pz, pw, 0.9, pd, dark, 'stone');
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
    // Masts with red aviation lights on the taller towers, white strobes on the tallest.
    if (y > 26) {
      const mx = x + w * 0.3, mz = z + dp * 0.3, mh = 4 + 6 * hash(s, 4);
      d.rod([mx, y, mz], [mx, y + mh, mz], 0.08, 0x3a3f42, 'metal', 5, 0.04);
      d.add(new THREE.OctahedronGeometry(0.22).translate(mx, y + mh + 0.1, mz), glow(0xff2414, 9), 'light');
      lights.push({ p: V(mx, y + mh + 0.1, mz), color: 0xff2414, k: 0.4 });
      for (const [u, v] of [[-w / 2, -dp / 2], [w / 2, -dp / 2]]) {
        d.add(new THREE.OctahedronGeometry(0.16).translate(x + u, y + 1.05, z + v), glow(0xff2414, 6), 'light');
      }
    }
    // A lit crown band on some towers.
    if (b.kind && y > 30) {
      d.box(x, y - 0.6, z - dp / 2 - 0.05, w * 0.9, 0.18, 0.05, glow(0xdfefff, 2.2), 'light');
    }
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
        runs = max(runs, fan) * face * smoothstep(1.02, .9, pp.y);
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

// The windbreak: clear laminated glass with fresnel reflection, a faint
// green edge tint, and rain running down it in wandering rivulets. The
// promenade's lit fittings mirror in it as sharp glints.
export function windbreakGlass(level) {
  const m = new THREE.MeshPhysicalMaterial({
    name: 'windbreakGlass', color: 0x1f2c30, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.1,
    envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide,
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
      float gHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      // Rivulets: each 7 cm column may carry a thin wandering stream with
      // beads sliding down it. Fades out before it would alias.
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
  uniform sampler2D uSeaData; uniform int uSeaLights; uniform int uSeaTowers;
  uniform float uTime; uniform float uRain;
  float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec4 seaTexel(int x, int y) { return texelFetch(uSeaData, ivec2(x, y), 0); }

  // The ferry's berth side, stepped like its deck houses.
  float shipTop(float a, float y) {
    if (a < -37. + .1 * max(y + 1., 0.) || a > 35. + .42 * max(y + 1., 0.)) return -9.;
    float sheer = 3.6 + 1.75 * pow(smoothstep(4., 38.6, a), 1.6) + .4 * smoothstep(-24., -37., a);
    if (a < -31. || a > 23.5) return sheer;
    if (a < -29. || a > 22.) return 6.3;
    if (a < -26. || a > 20.5) return 9.;
    if (a < -9. || a > 19.5) return 11.7;
    return 14.4;
  }
  vec3 shipSide(vec3 h, float blur) {
    float a = h.x, y = h.y;
    float sheer = 3.6 + 1.75 * pow(smoothstep(4., 38.6, a), 1.6) + .4 * smoothstep(-24., -37., a);
    // The floodlit white houses are what the water mirrors most brightly.
    vec3 c = y < -.25 ? vec3(.035, .006, .004) : y < sheer - .2 ? vec3(.005, .0055, .006) : vec3(.3, .31, .3);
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

  const m = new THREE.MeshStandardMaterial({ name: 'harbour', color: 0x0b1412, metalness: 0, roughness: 0.15, ...base });
  m.userData.noUnify = true;
  m.customProgramCacheKey = () => 'tideway-sea';
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uTime: Materials.unify.uTime, uRain: Materials.unify.uRain, uSeaData: { value: table },
      uSeaLights: { value: lights.length }, uSeaTowers: { value: fronts.length },
    });
    shader.vertexShader = 'varying vec3 vSea;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vSea = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = SEA_GLSL + shader.fragmentShader
      // Roughness is read before the normal, so the chop is evaluated there.
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 sP = vSea, sV = normalize(cameraPosition - vSea);
        float sFoot = length(fwidth(vSea.xz)), sLost, sRainLost;
        vec2 sSlope = seaChop(sP.xz, sFoot, sLost) + seaRain(sP.xz, sFoot, sRainLost) * uRain;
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
        vec3 sLit = vec3(0.);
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
          float rim = (1. - smoothstep(.06, .12, sD)) * smoothstep(.3, .6, seaNoise(sP.xz * vec2(4., 9.)));
          sScum = max(fil * exp(-sD / .9), rim);
        }
        vec3 sAlbedo = mix(vec3(.004, .007, .006), vec3(.22, .23, .21), sScum);
        totalEmissiveRadiance += sAlbedo * sLit * 4.;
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
        }`);
  };
  return m;
}

export function harbourDetail(level, d, put) {
  const lights = [];
  ferry(d, put);
  cabinMesh(level);
  hullMesh(level);
  berth(d, put);
  quayInside(d, put);
  farQuay(d, lights);
  containerMesh(level);
  roofs(d, lights);
  // Quay lamps, the ferry's deck floodlights and masthead lights.
  for (const x of [-34, -22, -10, 10, 22, 34]) lights.push({ p: V(x, 4.75, -26.75), color: warmLamp, k: 3 });
  for (const a of [-23, -15.6, -7.2, 1.2, 8.3]) lights.push({ p: V(a, 8.8, ZC + 6.75), color: 0xfff0d0, k: 1.6 });
  lights.push({ p: V(13.4, 21.95, ZC), color: 0xfff4dc, k: 2 }, { p: V(13.4, 20.85, ZC + 1.6), color: 0xfff4dc, k: 1.5 });
  // The sea shader reflects these fixed lights as stretched glints.
  level.harbourLights = lights;
}

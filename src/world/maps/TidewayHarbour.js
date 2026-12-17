import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Materials } from '../Materials.js';
import { gateOffset, platformPosts } from './TidewayFinish.js';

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
  F: [0.55, [[0.55, 1], [0, 1], [0, 0]], [[0, 0.52], [0.45, 0.52]]],
  X: [0.62, [[0, 0], [0.62, 1]], [[0, 1], [0.62, 0]]],
  K: [0.58, [[0, 0], [0, 1]], [[0.56, 1], [0, 0.4]], [[0.2, 0.6], [0.58, 0]]],
  C: [0.62, arc(0.36, 0.5, 0.36, 0.5, 0.8, tau - 0.8)],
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
// The outlines are centred on u = 0; `index` is the character's position.
function strokeOutlines(text, height, stroke, gap = 0.3) {
  let width = 0;
  for (const ch of text) width += (glyphs[ch][0] + gap) * height;
  width -= gap * height;
  let cursor = -width / 2;
  const half = stroke / 2, out = [];
  [...text].forEach((ch, index) => {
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
      const a = [], b = [];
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
        a.push([u + mx * scale, v + my * scale]);
        b.push([u - mx * scale, v - my * scale]);
      }
      out.push({ a, b, closed, index });
    }
    cursor += (w + gap) * height;
  });
  return out;
}
function letters(d, text, height, stroke, color, onto, kind = 'enamel', gap = 0.3) {
  for (const { a, b, closed } of strokeOutlines(text, height, stroke, gap)) {
    const n = a.length, pos = [], index = [];
    for (let i = 0; i < n; i++) pos.push(...onto(...a[i]), ...onto(...b[i]));
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p = 2 * i, q = 2 * ((i + 1) % n);
      index.push(p, p + 1, q + 1, p, q + 1, q);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    d.add(g, color, kind);
  }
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
// With halo, the letters are reverse-lit: LEDs in their backs throw a soft
// ring of light onto the wall round each stroke, halo(index) giving its
// colour, and the faces take paint(index) as an ordinary material kind.
function channelLetters(d, text, height, stroke, x0, y0, zFace, depth, paint, sides, halo = null, faceKind = 'light') {
  const feet = [], faces = new Map(), walls = [], ring = [], tint = [];
  const at = ([u, v], z) => [x0 - u, y0 + v, z], zb = zFace + depth;
  for (const { a, b, closed, index } of strokeOutlines(text, height, stroke)) {
    const n = a.length, face = [];
    const span = (p, q) => {
      const o = [0, 0, 0];
      // From side b to side a in world space (x runs against u).
      for (const [s, t] of [[a[p], b[p]], [a[q], b[q]]]) { o[0] += t[0] - s[0]; o[1] += s[1] - t[1]; }
      return o;
    };
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      face.push([at(a[i], zFace), at(a[j], zFace), at(b[j], zFace), at(b[i], zFace), [0, 0, -1]]);
      const o = span(i, j);
      walls.push([at(a[i], zFace), at(a[j], zFace), at(a[j], zb), at(a[i], zb), o]);
      walls.push([at(b[i], zFace), at(b[j], zFace), at(b[j], zb), at(b[i], zb), [-o[0], -o[1], 0]]);
    }
    if (!closed) for (const [i, k] of [[0, 1], [n - 1, n - 2]]) {
      const m = at([(a[i][0] + b[i][0]) / 2, (a[i][1] + b[i][1]) / 2], 0);
      const r = at([(a[k][0] + b[k][0]) / 2, (a[k][1] + b[k][1]) / 2], 0);
      walls.push([at(a[i], zFace), at(b[i], zFace), at(b[i], zb), at(a[i], zb), [m[0] - r[0], m[1] - r[1], 0]]);
    }
    for (const p of [...a, ...b]) if (p[1] < 0.06 * height) feet.push(x0 - p[0]);
    if (!faces.has(index)) faces.set(index, []);
    faces.get(index).push(...face);
    if (halo) {
      // A ribbon each side of the stroke, bright at the letter's edge and
      // gone 0.6 stroke widths out; the open ends get a cap.
      const c = halo(index), w = stroke * 0.9, zw = zb + 0.018;
      const quad = (p, q, pn, qn) => {
        const po = [p[0] + pn[0] * w, p[1] + pn[1] * w], qo = [q[0] + qn[0] * w, q[1] + qn[1] * w];
        ring.push(...[p, q, qo, p, qo, po].flatMap(e => at(e, zw)));
        for (const k of [1, 1, 0, 1, 0, 0]) tint.push(c.r * k, c.g * k, c.b * k);
      };
      const dir = (p, q) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [(p[0] - q[0]) / l, (p[1] - q[1]) / l]; };
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n;
        quad(a[i], a[j], dir(a[i], b[i]), dir(a[j], b[j]));
        quad(b[j], b[i], dir(b[j], a[j]), dir(b[i], a[i]));
      }
      if (!closed) for (const [i, k] of [[0, 1], [n - 1, n - 2]]) {
        const t = dir([(a[i][0] + b[i][0]) / 2, (a[i][1] + b[i][1]) / 2], [(a[k][0] + b[k][0]) / 2, (a[k][1] + b[k][1]) / 2]);
        quad(b[i], a[i], t, t);
      }
    }
  }
  for (const [index, list] of faces) d.add(quadMesh(list), paint(index), typeof faceKind === 'function' ? faceKind(index) : faceKind);
  d.add(quadMesh(walls), sides, 'powder');
  if (ring.length) {
    // Additive, so the ring lightens whatever wall is behind it and its
    // outer edge fades to nothing; it faces both ways as winding varies.
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    m.userData.noUnify = true;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'tideway-letter-halo';
    mesh.renderOrder = 2;
    d.level.group.add(mesh);
  }
  return feet;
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
const SCUPPERS = Array.from({ length: 15 }, (_, k) => -31 + k * 4.1 + 1.3 * hash(k, 3));
const SCUPPER_Y = 3.42;
// Weld beads catch the floodlights as fine lines, and rust runs from each
// scupper in a few broken streaks. Both are in the shader: they are too
// fine for the shell's vertices.
const HULL_GLSL = /* glsl */`
  {
    vec3 hp = vUWP;
    float fy = max(fwidth(hp.y), 1e-4), fx = max(fwidth(hp.x), 1e-4);
    // Bead profile: a 12 mm ridge. Its slope tilts the normal across it.
    float tilt = 0., ty = 0., tx = 0.;
    for (int i = 0; i < 3; i++) {
      float c = hp.y - (i == 0 ? .85 : i == 1 ? 2.05 : 3.25);
      ty += -c / 3.6e-5 * exp(-c * c / 3.6e-5);
    }
    float cb = hp.x + 28.8 - 9.6 * floor((hp.x + 28.8) / 9.6 + .5);
    if (hp.x > -33. && hp.x < 26.) tx += -cb / 3.6e-5 * exp(-cb * cb / 3.6e-5);
    // Fade the bead before it is finer than a pixel; keep a faint line.
    ty *= .012 * (1. - smoothstep(.004, .02, fy));
    tx *= .012 * (1. - smoothstep(.004, .02, fx));
    normal = normalize(normal + (viewMatrix * vec4(tx, ty, 0., 0.)).xyz * .35);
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
          float r = exp(-pow((d - o - wob) / w, 2.)) * exp(-fall / len) * (k == 1 ? 1. : .6);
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
  const m = new THREE.MeshPhysicalMaterial({ name: 'tideway-hull', vertexColors: true, metalness: 0,
    roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.12 });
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

// No portholes behind the painted name: one in a letter's gap reads as a dot.
const portholeAt = i => Math.abs(i * 2.2 + 0.5) >= 6.5;

function hull(d) {
  const black = linear(hullBlack), red = linear(bootRed), rust = linear(0x5a2a17), grime = linear(0x2e2b22);
  const scrape = linear(0x5b5a55);
  const scuppers = SCUPPERS;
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
  // Scupper openings under the sheer strake, each with a lip.
  for (const a of scuppers) {
    const b = halfBreadth(a, SCUPPER_Y), yaw = hullYaw(a, SCUPPER_Y);
    d.box(a, SCUPPER_Y, ZC + b + 0.004, 0.26, 0.09, 0.008, 0x050506, 'metal', 0.02, yaw);
    d.box(a, SCUPPER_Y - 0.055, ZC + b + 0.02, 0.3, 0.02, 0.04, 0x2a2b2c, 'metal', 0, yaw);
  }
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
  letters(d, 'STELLA NORD', 0.42, 0.075, 0xcfd0c8, (u, v) => onHull(0.012)(u + 27.5, v + 3.45));
  // The bow name has had a few winters: rust weeps from the plate seam
  // and the fender scrapes under the letters.
  for (let k = 0; k < 14; k++) {
    const a = 27.4 + 3.6 * hash(k, 71), len = 0.25 + 0.9 * hash(k, 72), y = 3.42 - len / 2;
    d.box(a, y, ZC + halfBreadth(a, y) + 0.011, 0.012 + 0.014 * hash(k, 73), len, 0.003, k % 3 ? 0x4a2414 : 0x6b3a20, 'powder', 0, hullYaw(a, y));
  }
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
// Blackbody tint (Tanner Helland's fit) for lamp colour temperatures.
function kelvin(K) {
  const t = K / 100, c = v => clamp01(v / 255);
  const g = t <= 66 ? 99.4708 * Math.log(t) - 161.1196 : 288.1222 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177 * Math.log(t - 10) - 305.0448;
  return new THREE.Color().setRGB(1, c(g), c(b), THREE.SRGBColorSpace);
}
// Cabin lamps run from warm 2700 K to 3400 K; the cooler state is 4200 to
// 5200 K LED. The tint is eased toward white, as the walls are. Brightness
// varies two to one: a reading lamp only in some, the ceiling on in others.
const cabinGlow = (state, seed) => state
  ? kelvin(state === 1 ? 2700 + 700 * seed : 4200 + 1000 * seed).lerp(new THREE.Color(1, 1, 1), 0.2).multiplyScalar(state === 1 ? 0.7 + 0.9 * ((seed * 7.3) % 1) : 0.6 + 0.8 * ((seed * 5.1) % 1))
  : null;
const doors = [-17.4, -2.2, 12.4];
const cabinRows = [
  // y, half height, first a, pitch, count, half width, hash keys, dark and cool cut-offs
  { y: SHIP.deckA, hh: 0.37, a0: -29.4, pitch: 1.9, n: 26, hw: 0.5, key: 101, dark: 0.44, cool: 0.64, skip: a => doors.some(x => Math.abs(x - a) < 0.9) },
  { y: SHIP.deckB, hh: 0.66, a0: -25.1, pitch: 2.5, n: 18, hw: 1.0, key: 207, dark: 0.45, cool: 0.64, first: 1 },
  { y: 10.35, hh: 0.45, a0: -25, pitch: 2.25, n: 15, hw: 0.575, key: 501, dark: 0.46, cool: 0.66 },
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
// Built when the material compiles: the lamp glints come from the berth
// furniture declared further down.
const cabinGlsl = () => /* glsl */`
  varying vec2 vLocal; varying vec4 vRoom; varying vec3 vAxis, vLamp, vCabW, vCabN;
  float cHash(float x) { return fract(sin(x * 91.7) * 43758.5453); }
  float cBand(float c, float hw, float fw) { return 1. - smoothstep(hw - fw, hw + fw, abs(c)); }
  // A quay lamp in the glass: the lens and its halo in the rain.
  vec3 cGlint(vec3 P, vec3 R, vec3 L, float k) {
    vec3 v = L - P;
    float dist = length(v), c = dot(R, v / dist);
    if (c < .99) return vec3(0.);
    float w = .5 * pow(.22 / dist, 2.);
    return vec3(1., .82, .6) * k * (exp((c - 1.) / w) + .04 * exp((c - 1.) / (w * 60.)));
  }
  // What the berth-side glass mirrors: the quay lit by its lanterns, the
  // terminal's glazed band and sign, the town's towers and the sky glow.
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
          float fw = tw * pix, on = step(.68, cHash(bay.x * 7.31 + bay.y * 1.97));
          float pane = cBand(fract(w.x / 1.4) - .5, .3, fw / 1.4) * cBand(fract(w.y / 2.8) - .5, .28, fw / 2.8);
          env = vec3(.005, .005, .006) + mix(vec3(1., .8, .55), vec3(.7, .85, 1.), step(.8, cHash(bay.x + bay.y * 13.))) * .7 * on * pane;
        }
      }
    }
    ${glintCalls('env += cGlint(P, R')}
    return env;
  }
  vec3 cabin(vec3 hz) {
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
    // Fit-outs differ by refit: warm veneer, grey laminate, pale blue or white.
    float fit = cHash(seed + 31.);
    vec3 bronze = vec3(.434, .254, .122), wall = fit < .4 ? vec3(.584, .434, .254) : fit < .65 ? vec3(.42, .42, .41) : fit < .85 ? vec3(.36, .42, .48) : vec3(.6, .6, .58);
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
    // Nearly half the dark cabins have them shut, or the blinds down.
    float dark = step(vRoom.w, .5), pick = cHash(seed + 21.), shut = dark * step(pick, .45);
    float closed = max(step(.88, seed), shut) * step(vRoom.x, .6), glowing = closed * (1. - dark), front = 0.;
    float cw = mix(vRoom.x * (.16 + .26 * cHash(seed + 7.)), vRoom.x + 1., closed);
    if ((seed > .25 || closed > .5) && abs(hc.x) > vRoom.x - cw && tc < t) {
      float pick = cHash(seed + 11.);
      vec3 fabric = pick < .45 ? vec3(.62, .52, .38) : pick < .7 ? vec3(.42, .42, .4) : pick < .88 ? vec3(.2, .26, .36) : vec3(.42, .16, .1);
      float pleat = hc.x * 69.8, aa = 1. - smoothstep(.6, 1.6, fwidth(pleat));
      float fold = .82 + .18 * sin(pleat) * aa;
      // The overlap seam where closed curtains meet.
      fold *= 1. - .5 * closed * (1. - smoothstep(.006, .02, abs(hc.x - .1 * (cHash(seed + 2.) - .5))));
      // Light through fabric loses some of the lamp's warmth. Closed ones
      // are a back-lit sheer that glows evenly with the room behind it.
      col = fabric * .35 * fold * mix(vec3(1.), vec3(.8, 1.05, 1.35), .5);
      col = mix(col, (vec3(.624, .565, .462) * .55 + col * .3) * fold, glowing);
      t = tc; front = 1.;
    }
    // A lowered blind with its slats on some.
    float tb = (-.06 - ro.z) / rd.z;
    vec2 hb = ro.xy + rd.xy * tb;
    float lowered = shut * step(.6, vRoom.x);
    float drop = 2. * vRoom.y * mix(.15 + .5 * cHash(seed + 5.), .93, lowered);
    if ((seed < .4 || lowered > .5) && hb.y > vRoom.y - drop && tb < t) {
      float slat = fract(hb.y / .05);
      col = vec3(.48, .42, .33) * .3 * (.8 + .2 * step(.5, slat)) * (1. + .8 * dark * (1. - smoothstep(.1, .3, slat)));
      front = 1.;
    }
    // Unlit cabins are dim, not black: light under the door and from the
    // deck. Curtains and blinds just behind the glass catch the floodlights
    // and quay lanterns; one in five has the bathroom light on behind a
    // door left ajar, or a set left on standby.
    vec3 outside = vec3(.13, .115, .095) * (.45 + 1.4 * exp(-pow(abs(vCabW.x) - 20., 2.) / 70.));
    vec3 light = vLamp * 3.5 + vec3(.04, .045, .055) * (.6 + .5 * cHash(seed + 13.)) + outside * front * mix(.25, 1., dark);
    vec3 emit = vec3(0.);
    float hpx = fwidth(h.x);
    if (dark > .5 && pick > .8 && t == tz) {
      float ajar = cBand(h.x - RW + .32, .012 + .02 * cHash(seed + 17.), hpx);
      emit = vec3(1., .78, .5) * .3 * ajar * step(F + .05, h.y) * step(h.y, C - .5);
      emit += vec3(1., .12, .05) * 1.6 * cBand(length(h.xy - vec2(-.35 * RW, F + .55)), .012, hpx);
    }
    // Warm lamps on warm walls go orange; pull the room back toward neutral.
    col = mix(vec3(dot(col, vec3(.2126, .7152, .0722))), col, .7);
    float fres = .05 + .95 * pow(1. - clamp(-dot(ray, N), 0., 1.), 5.);
    vec3 R = reflect(ray, N);
    return (col * light + emit) * (1. - fres) + cEnv(vCabW, R, hz, length(fwidth(ray))) * fres;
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
    shader.fragmentShader = cabinGlsl() + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_FOG
        vec3 cHz = fogColor;
      #else
        vec3 cHz = vec3(.03, .028, .03);
      #endif
      totalEmissiveRadiance += cabin(cHz);`);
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
  for (const k of [-1.6, 1.6]) rope(d, [x, 20.6, zc + k], [x - 3.5, 14.45, zc + k * 1.3], 0.15, 0.006, 0x8e8f86, 'wire', 3, 8);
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
    for (let a = a0 + 1.2; a < a1; a += pitch) d.rod([a, y0, ZC + 7.046], [a, y1, ZC + 7.046], 0.003, seam, 'wire', 4);
  }
  // Seen from the quay these are under a pixel: the wire finish keeps them
  // whole lines rather than dashes.
  for (const y of [5.05 + 0.95, 7.65 + 1.0]) d.rod([-30.2, y, ZC + 7.046], [18.6, y, ZC + 7.046], 0.003, seam, 'wire', 4);
  // Deck A: cabin windows.
  for (let i = 0; i < 26; i++) {
    const a = -29.4 + i * 1.9;
    if (doors.some(x => Math.abs(x - a) < 0.9)) continue;
    shipWindow(d, a, SHIP.deckA, ZC + 7.04, 0, 1.0, 0.74, 0.14, cabinState(i, 101, 0.44, 0.64), hash(i, 102));
    if (hash(i, 103) > 0.45) stain(d, a + (hash(i, 104) > 0.5 ? 0.5 : -0.5), SHIP.deckA - 0.38, ZC + 7.048, 0.03, 0.4 + 1.0 * hash(i, 105));
  }
  for (const a of doors) shipDoor(d, a, 3.62, ZC + 7.04);
  // Deck B: panoramic lounge windows.
  for (let i = 1; i < 19; i++) {
    const a = -27.6 + i * 2.5;
    shipWindow(d, a, SHIP.deckB, ZC + 7.04, 0, 2.0, 1.32, 0.2, cabinState(i, 207, 0.45, 0.64), hash(i, 208));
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
    shipWindow(d, -25 + i * 2.25, 10.35, ZC + 5.24, 0, 1.15, 0.9, 0.14, cabinState(i, 501, 0.46, 0.66), hash(i, 502));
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

// The berth's furniture, x along the quay: the railing's gates, the new
// bollards 0.5 m in from the edge, the cone fenders and floodlight masts.
const ladders = [-38, -27, -3, 3, 27, 38];
const gates = [-27, -13, -3, 3, 13, 27];
const quayBollards = [-24.5, -17, -8.4, 6, 16, 24.5];
const coneFenders = [-33, -20.5, -7, 7, 20.5, 33];
// Low berth floods on the quay face, between the fenders and ladders, that
// light the ship's side from below.
const hullFloods = [-25, -16.5, -5, 5, 16.5, 25];
const floodMasts = [-20, 20];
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

// Black hazard stripes at 45 degrees over a painted band, w by h in the
// band's own (u, v) metres; place maps them to world space and n is the
// face normal. Each stripe is cut to the band, so none overhangs its edge.
function hazardStripes(d, w, h, place, n, pitch = 0.2) {
  const pos = [], nrm = [];
  for (let u = -h; u < w; u += pitch) {
    const quad = [[u, 0], [u + pitch / 2, 0], [u + pitch / 2 + h, h], [u + h, h]].map(([a, v]) => [THREE.MathUtils.clamp(a, 0, w), v]);
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...place(...quad[k]));
      nrm.push(...n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  d.add(g, 0x151515, 'powder');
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

// A floodlight mast on the outer ledge: a tapered galvanised pole on a
// flanged base, a headframe with two 4000 K projectors aimed down at the
// ship's side so the lamp bake lights the hull, and a service ladder.
function floodMast(d, x) {
  const z = -26.45, H = 9.2;
  d.box(x, copeTop + 0.015, z, 0.5, 0.03, 0.5, 0x7d8588, 'metal');
  for (let k = 0; k < 8; k++) {
    const a = k * tau / 8;
    d.bolt(x + 0.2 * Math.cos(a), copeTop + 0.035, z + 0.2 * Math.sin(a), 0.014, 0x6d7275, 0, 1, 0);
  }
  lathe(d, x, copeTop + 0.03, z, [[0.16, 0], [0.16, 0.3], [0.13, 0.36], [0.085, H - 0.2], [0.07, H]], galvanised, 'metal', 14);
  d.box(x, H - 0.05, z - 0.25, 1.4, 0.08, 0.08, 0x8a9294, 'metal');
  d.box(x, H - 0.05, z - 0.08, 0.1, 0.1, 0.4, 0x8a9294, 'metal');
  // Projectors: housings tilted down toward the hull, lens on the front.
  const tilt = 0.9, aim = new THREE.Euler(tilt, Math.PI, 0, 'YXZ');
  for (const k of sides) {
    const m = new THREE.Matrix4().makeRotationFromEuler(aim).setPosition(x + k * 0.42, H - 0.3, z - 0.42);
    d.add(new THREE.BoxGeometry(0.52, 0.42, 0.18).applyMatrix4(m), 0x3a3f42, 'powder');
    d.add(new THREE.BoxGeometry(0.56, 0.03, 0.3).translate(0, 0.23, 0.06).applyMatrix4(m), 0x3a3f42, 'powder');
    for (let f = -2; f <= 2; f++) d.add(new THREE.BoxGeometry(0.012, 0.36, 0.06).translate(f * 0.09, 0, -0.12).applyMatrix4(m), 0x2a2e30, 'metal');
    d.add(new THREE.PlaneGeometry(0.44, 0.34).translate(0, 0, 0.092).applyMatrix4(m), glow(0xffd9b4, 14), 'light');
    d.add(new THREE.BoxGeometry(0.06, 0.06, 0.3).translate(0, -0.25, 0).applyMatrix4(m), 0x2a2e30, 'metal');
  }
  // Rest-platform ladder: stiles and rungs on the quay side of the pole.
  for (const k of sides) d.box(x + k * 0.17, H / 2 + 0.4, z + 0.19, 0.03, H - 1.4, 0.05, galvanised, 'metal');
  for (let y = 0.6; y < H - 0.5; y += 0.3) d.rod([x - 0.17, y, z + 0.19], [x + 0.17, y, z + 0.19], 0.012, galvanised, 'metal', 4);
}

// The cope as wet granite: a tone per 1.25 m block, water standing in the
// worn hollows (still pools that take the rain rings), and weed and grime
// on the last few centimetres to the sea edge and down the face. It goes
// through the shared weathering first, fully wet, with a low roughness
// floor, so a soaked crown sits near 0.3.
const COPE_GLSL = /* glsl */`
{
  vec3 cP = vUWP;
  float cUp = smoothstep(.7, .9, normalize(vUWN).y);
  float blk = floor((cP.x + 41.) / 1.25);
  diffuseColor.rgb *= .86 + .18 * fract(sin(blk * 12.9898) * 43758.5453);
  float toSea = cP.z + 27.3;
  vec4 cn = texture2D(uNoise, cP.xz * vec2(.9, 1.7) + .21);
  float weed = (1. - smoothstep(.03, .14 + .16 * cn.r, toSea)) * cUp
    + (1. - cUp) * (1. - smoothstep(-.6, -.04, cP.y)) * smoothstep(.3, .7, cn.g);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .042, .024), weed * .75);
  roughnessFactor = mix(roughnessFactor, .18, weed * .5);
  vec2 cdx = dFdx(cP.xz), cdy = dFdy(cP.xz);
  float lie = texture2D(uNoise, cP.xz * vec2(.5, .62) + .57).b * .7 + cn.a * .3;
  float lieW = fwidth(lie) + .01;
  float pool = smoothstep(.6 - lieW, .6 + lieW, lie) * cUp * smoothstep(.15, .5, uWet) * step(.06, toSea);
  vec2 crp = uRain > 0. ? uRipple(cP.xz, uTime, sqrt(max(dot(cdx, cdx), dot(cdy, cdy)))) * uRain * .35 : vec2(0.);
  diffuseColor.rgb *= mix(1., .55, pool);
  roughnessFactor = mix(roughnessFactor, .03, pool);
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
  level.mats.applyUnify(m, { grime: 0.39, wet: 1, rmin: 0.2, sat: 0.94, contact: 0.8, streaks: 0.4, scanMean: 0.25 });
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
  d.box(0, copeTop + 0.005, z1 + 0.05, 2 * ledge.x, 0.01, 0.1, 0x3d4244, 'metal');
  d.box(0, copeTop - 0.06, z1 - 0.005, 2 * ledge.x, 0.16, 0.01, 0x3d4244, 'metal');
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
  for (const x of [-36, 0, 36]) cylinderFender(d, x, -0.82, ledge.z1);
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
  // Lanterns, lifebuoys, floodlight masts and mooring bollards on the
  // cope. Bollards stand 0.5 m in from the edge on their own base plates.
  for (const x of [-34, -22, -10, 10, 22, 34]) lampPost(d, x, copeTop, -26.75, 5.2);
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
  for (const x of floodMasts) floodMast(d, x);
  // Each shore bollard records where the eye of its line sits on the stem.
  const shore = { bow: [39.2, copeTop, bollardZ], stern: [-39.4, copeTop, bollardZ], fwd: [30.5, copeTop, bollardZ], aft: [-31.5, copeTop, bollardZ] };
  for (const [x, , z] of Object.values(shore)) teeBollard(d, x, copeTop, z, 1.25, 0, 'black');
  for (const x of quayBollards) teeBollard(d, x, copeTop, bollardZ, 1.1, 0, 'black');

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

// Shore service pillar, in the gangway cabinets' dark grey powder coat:
// a concrete plinth with a hazard-striped kick, a hinged front door with
// its lock and rubber gasket, a warning label, vent louvres, two shore
// power sockets under spring covers on the seaward side, a water outlet,
// a status lamp, and grime splashed up the foot. It fills the old
// bollard's collision proxy (0.43 x 1.1 m) exactly.
function servicePillar(d, x, z, seed) {
  const w = 0.43, h = 1.1, face = z + w / 2, grey = 0x46525a;
  d.box(x, 0.04, z, w + 0.02, 0.08, w + 0.02, 0x77797a, 'stone', 0.008);
  for (const n of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]) {
    const off = w / 2 + 0.0115, ux = n[2], uz = -n[0];
    d.box(x + n[0] * (off - 0.001), 0.04, z + n[2] * (off - 0.001), Math.abs(n[2]) * (w + 0.02) + 0.002, 0.07, Math.abs(n[0]) * (w + 0.02) + 0.002, 0xd8ab22, 'powder');
    hazardStripes(d, w + 0.02, 0.07, (u, v) => [x + n[0] * off + ux * (u - (w + 0.02) / 2), 0.005 + v, z + n[2] * off + uz * (u - (w + 0.02) / 2)], n, 0.08);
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
  d.box(x - 0.06, 0.894, face + 0.0101, 0.008, 0.034, 0.001, 0x141414, 'enamel', 0, 0, 0, 0.45);
  d.box(x + 0.04, 0.9, face + 0.0095, 0.12, 0.05, 0.001, 0xe6e6de, 'enamel');
  for (let i = 0; i < 3; i++) d.box(x + 0.02 + i * 0.02, 0.9, face + 0.0101, 0.014, 0.008, 0.001, 0x2a2c2e, 'enamel');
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
  // Status lamp: green on the live pillars.
  const live = hash(seed, 71) > 0.3;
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
  for (const s of sides) for (const [i, x] of [s * 7, s * 16, s * 23].entries()) servicePillar(d, x, -24.8, i * 2 + (s > 0));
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

// Obstruction lights that flash: a 2 s cycle, all in step, on for just
// under half of it with a short rise and fall. The red matches the cranes'.
function flashingLights(level, pts) {
  const parts = pts.map(p => {
    const g = new THREE.SphereGeometry(0.3, 8, 6).translate(p.x, p.y, p.z);
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    return g;
  });
  const m = new THREE.MeshBasicMaterial({ color: glow(0xff2a18, 10) });
  m.userData.noUnify = true;
  m.customProgramCacheKey = () => 'tideway-flashing';
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = Materials.unify.uTime;
    sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float t = fract(uTime * .5); diffuseColor.rgb *= .03 + .97 * smoothstep(0., .06, t) * (1. - smoothstep(.4, .47, t)); }`);
  };
  const mesh = new THREE.Mesh(mergeGeometries(parts), m);
  mesh.name = 'tideway-flashing-lights';
  mesh.matrixAutoUpdate = false;
  level.group.add(mesh);
}

function roofs(d, lights) {
  const plant = 0x5a5f61, dark = 0x1e2224;
  // The three tallest towers carry flashing lights on their masts.
  const tallest = new Set([...skyline].sort((a, b) => b.top - a.top).slice(0, 3)), flashing = [];
  for (const b of skyline) {
    const [x, , z, w, , dp] = b.tiers.at(-1), y = b.top, s = b.seed;
    // Parapet upstand under a pale metal coping that catches the light.
    for (const [px, pz, pw, pd] of [[x, z - dp / 2 + 0.12, w, 0.25], [x, z + dp / 2 - 0.12, w, 0.25], [x - w / 2 + 0.12, z, 0.25, dp], [x + w / 2 - 0.12, z, 0.25, dp]]) {
      d.box(px, y + 0.45, pz, pw, 0.9, pd, dark, 'stone');
      d.box(px, y + 0.92, pz, pw + 0.06, 0.06, pd + 0.06, 0x7a8084, 'metal');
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
    // Masts on the plant rooms of the taller towers: steady red obstruction
    // lights, flashing on the three tallest, and steady ones on the
    // parapet corners.
    if (y > 26) {
      const mx = x + w * 0.3, mz = z + dp * 0.3, mh = 4 + 6 * hash(s, 4), top = V(mx, y + ph + mh + 0.1, mz);
      d.rod([mx, y + ph, mz], [mx, y + ph + mh, mz], 0.08, 0x3a3f42, 'metal', 5, 0.04);
      if (tallest.has(b)) flashing.push(top);
      else {
        d.add(new THREE.SphereGeometry(0.22, 8, 6).translate(top.x, top.y, top.z), glow(0xff2a18, 9), 'light');
        lights.push({ p: top, color: 0xff2a18, k: 0.4 });
      }
      for (const [u, v] of [[-w / 2, -dp / 2], [w / 2, -dp / 2]]) {
        d.add(new THREE.SphereGeometry(0.16, 8, 6).translate(x + u, y + 1.05, z + v), glow(0xff2a18, 6), 'light');
      }
    }
  }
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
  // Beads on the outer pane, one per 3 cm cell with some missing. Returns
  // coverage in x and a highlight on the top of each bead in y; far off the
  // beads merge into their mean, a faint mist.
  vec2 droplets(vec2 p, float footprint) {
    vec2 c = floor(p / .03), f = fract(p / .03) - .5;
    float r = .1 + .2 * gHash(c + 5.);
    vec2 o = (vec2(gHash(c + 9.), gHash(c + 3.)) - .5) * (.8 - 2. * r);
    vec2 v = (f - o) / r;
    float fw = footprint / .03 / r, near = 1. - smoothstep(.008, .03, footprint);
    float bead = (1. - smoothstep(1. - fw, 1. + fw, length(v * vec2(1., .85)))) * step(.4, gHash(c + 17.));
    float hl = bead * smoothstep(.2, .7, -v.y * .8 + v.x * .3) * (1. - smoothstep(.4, 1., length(v + vec2(.2, -.35))));
    return mix(vec2(.07, .006), vec2(bead, hl), near);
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
  [[-7, 0, 0.97], [-5.6, 6.2, 3.53], [0.3, 0.3, 0.29], 1],
  [[-0.27, 3.575, -2.73], [0.27, 6.285, 2.73], [0.03, 0.032, 0.035], 2],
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
];

// Fixed lights on the quay that the glass mirrors: the lanterns on the cope
// and the floodlights on their masts, as position and strength.
const quayGlints = [
  ...[-34, -22, -10, 10, 22, 34].map(x => [x, 4.75, -26.75, 2.5]),
  ...floodMasts.map(x => [x, 8.9, -26.9, 6]),
];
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
  vec3 tLight(vec3 h, float rows) {
    vec3 d = h - vec3(-7.3, 2.4, 5.);
    return vec3(T_E) * (.6 + .4 * rows) * (1. - .45 * smoothstep(3.5, 7., h.y))
      + T_WARM * .55 / (1. + .5 * dot(d, d));
  }
  // Type at a distance: a row of letters cap high, each a hashed stem and
  // bar shape, with word spaces. Past a few pixels a letter it fades to the
  // average ink, so the line reads as grey text rather than shimmering.
  float tType(vec2 q, float cap, float len, float seed, float fw) {
    float pitch = .66 * cap, lx = q.x / pitch, li = floor(lx), g = fract(lx) / .74;
    if (q.y < 0. || q.y > cap || lx < 0. || lx > len / pitch || g > 1.) return 0.;
    float h = gHash(vec2(li, seed));
    if (gHash(vec2(li, seed + 3.)) < .16) return 0.;
    float y = q.y / cap, sw = .2;
    float sl = step(g, sw), sr = step(1. - sw, g), bt = step(1. - sw * .8, y), bb = step(y, sw * .8), bm = step(abs(y - .5), sw * .4);
    float ink = h < .3 ? max(max(sl, sr), bm) : h < .55 ? max(sl, max(bt, max(bm, bb))) : h < .8 ? max(max(sl, sr), max(bt, bb)) : max(sl, max(bb, step(abs(g - .5), sw * .5)));
    return mix(ink, .42, smoothstep(.12, .5, fw / cap));
  }
  // A lit print: a pale ground, a coloured header with a dark title, and
  // timetable rows under it.
  vec3 tPrint(vec2 q, vec3 tint, float fw) {
    vec3 c = mix(vec3(.78, .76, .71) * .42, tint * .8, step(.78, q.y));
    c = mix(c, vec3(.03, .04, .07), tType(q - vec2(.08, .84), .08, .7, 31., fw));
    float rows = step(.08, q.y) * step(q.y, .72) * tPulse(fract(q.y / .07) - .5, .22, fw / .07) * step(.08, q.x) * step(q.x, .92);
    return mix(c, vec3(.12, .13, .16), rows * mix(.85, .35, smoothstep(.01, .04, fw)) * step(.2, gHash(floor(q / vec2(.21, .07)))));
  }
  // A lightbox: navy face, a coloured square at its left end with a dark
  // letter, and a white name with a smaller line under it.
  vec3 tLightbox(vec2 q, vec2 size, vec3 tint, float fw) {
    vec3 c = vec3(.02, .045, .11) * 1.4;
    float sq = step(q.x, size.y);
    c = mix(c, tint * 1.3, sq);
    vec2 l = (q - vec2(.5 * size.y)) / size.y;
    float lf = fw / size.y, glyph = max(tPulse(length(l) - .23, .06, lf) * step(-.08, l.x), tPulse(l.x + .12, .06, lf) * step(abs(l.y), .29));
    c = mix(c, vec3(.02, .03, .06), glyph * sq);
    float x0 = size.y * 1.25, cap = .34 * size.y;
    float text = tType(q - vec2(x0, .42 * size.y), cap, size.x * .78 - x0, 7. + size.x, fw);
    text = max(text, .8 * tType(q - vec2(x0, .14 * size.y), .14 * size.y, size.x * .5 - x0, 19. + size.x, fw));
    return mix(c, vec3(1.15), text * (1. - sq));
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
    if (abs(h.x + 3.1) < 2.225 && abs(h.y - 4.16) < .49) col = tLightbox(vec2(-.875 - h.x, h.y - 3.67), vec2(4.45, .98), vec3(1., .35, .6), fw);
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
    float rows = exp(-pow(abs(h.z) - 4.73, 2.) / 8.);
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
        if (abs(h.z - 3.05 * s) < 1.795 && abs(h.y - 3.86) < .455) col = tLightbox(vec2(s * h.z - 3.05 + 1.795, h.y - 3.405), vec2(3.59, .91), s > 0. ? vec3(.5, 1., .92) : vec3(1., .78, .35), fw);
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
        if (side && abs(h.z) < 2.6 && abs(h.y - 4.93) < 1.255) {
          // The split-flap board: rows of times in white, places in amber and a green status.
          float row = tLines(h.y - 4.93, .16, .045, fw) * step(abs(h.y - 4.83), 1.05);
          float c = (h.z * -n.x + 2.6) / 5.2;
          vec3 ink = c < .14 ? vec3(1.) : c > .82 ? vec3(.3, 1., .45) : vec3(1., .72, .3);
          col = vec3(.008, .015, .04) + ink * .85 * row * (1. - tLines(c * 5.2, .11, .028, fw)) * step(.02, abs(c - .15));
          col += vec3(1.) * .9 * tPulse(h.y - 5.95, .1, fw) * tPulse(c - .3, .25, fw / 5.2);
        } else if (!side && n.y == 0.) {
          // The housing's end, with the screens' light at its bezels.
          col += vec3(.8, .7, .5) * .5 * tPulse(abs(h.x) - .25, .012, fw) * step(abs(h.y - 4.93), 1.25);
        }
      } else if (kind == 3) {
        col = mix(col, vec3(.4) * E, tPulse(h.y - 3.08, .04, fw));
        if (north) {
          bool south = mn.z > 0.;
          vec2 lb = south ? vec2(.06, 3.18) : vec2(-3.18, -.06), pr = south ? vec2(-1.87, -.19) : vec2(.61, 1.45);
          if (h.x > lb.x && h.x < lb.y && abs(h.y - 2.15) < .39) col = tLightbox(vec2(south ? h.x - lb.x : lb.y - h.x, h.y - 1.76), vec2(3.12, .78), south ? vec3(1., .35, .6) : vec3(1., .78, .35), fw);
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
        if (north && abs(h.x + 7.3) < 1.78 && abs(h.y - 3.62) < .43) col = tLightbox(vec2(-5.52 - h.x, h.y - 3.19), vec2(3.56, .86), vec3(1., .3, .55), fw);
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
      col = mix(col, vec3(.045, .046, .05) * tLight(p, exp(-pow(az - 4.73, 2.) / 8.)) / T_E * .6, c);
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
    if ((ax < 10.02 && g.y > 2.49 && g.y < 3.05) || (ax > 2.55 && ax < 9.45 && g.y > 2.99 && g.y < 4.06) || (ax < 1.25 && g.y > 2.98 && g.y < 5.52)) return vec3(0.);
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
    if (ax < 10.02 && g.y > 2.49 && g.y < 3.05) {
      gantry = true;
      col = vec3(.012, .02, .03) + vec3(.25, 1., .92) * 2.5 * tPulse(g.y - 2.68, .029, f);
    } else if (ax > 2.55 && ax < 9.45 && g.y > 2.99 && g.y < 4.06) {
      gantry = true;
      col = vec3(.01, .018, .03) + vec3(.9, .88, .8) * .6 * tPulse(ax - 6., 1.7, f) * tPulse(g.y - 3.52, .42, f) + vec3(.9, .7, .3) * .3 * tPulse(g.y - 4.05, .03, f);
    } else if (ax < 1.25 && g.y > 2.98 && g.y < 5.52) {
      gantry = true;
      col = vec3(.01, .018, .03) + vec3(.25, 1., .92) * 1.5 * tPulse(g.y - 5.5, .06, f);
    } else if (g.y > 0. && g.y < 2.49 && (abs(ax - 3.48) < .25 || abs(ax - 8.9) < .25)) {
      gantry = true;
      col = vec3(.01, .02, .035);
    }
    // The ferry's side: dark hull, the white superstructure under the
    // floodlights and its rows of cabin windows, most of them lit.
    float tsh = (-32.55 - P.z) / R.z;
    vec3 s = P + R * tsh;
    if (!gantry && s.x > -37. && s.x < 35. && s.y > -1. && s.y < 13.) {
      float fs = tsh * pix, flood = exp(-pow(abs(s.x) - 20., 2.) / 40.);
      col = s.y < 4.6 ? vec3(.006, .008, .012) * (1. + 4. * flood) : vec3(.03, .031, .032) * (1. + 2. * flood);
      ${[[SHIP.deckA, 0.37, -29.4, 1.9, 0.5, 101], [SHIP.deckB, 0.66, -25.1, 2.5, 1.0, 201], [10.35, 0.45, -25, 2.25, 0.575, 501]].map(([y, hh, a0, p, hw, key]) => `{
        float a = (s.x - ${a0.toFixed(2)}) / ${p.toFixed(2)} + .5, cell = floor(a);
        float lit = step(.4, gHash(vec2(cell, ${key.toFixed(1)}))) * tPulse((fract(a) - .5) * ${p.toFixed(2)}, ${hw.toFixed(3)}, fs) * tPulse(s.y - ${y.toFixed(2)}, ${hh.toFixed(2)}, fs);
        col = mix(col, vec3(1., .82, .58) * (.8 + .5 * gHash(vec2(cell, 7.))), lit);
      }`).join('\n      ')}
    }
    ${glintCalls('col += tGlint(P, R')}
    return col;
  }
  vec3 terminalGlass(vec3 P, vec3 hz) {
    vec3 rd = normalize(P - cameraPosition);
    float pix = length(fwidth(rd)), foot = length(fwidth(P.xy));
    // Double glazing: four faces mirror about 8% head on, most at a glance.
    float F = .08 + .92 * pow(1. - clamp(rd.z, 0., 1.), 5.);
    vec3 col = tHall(P, rd, pix);
    // Frosted safety bands across the full-height panes.
    float band = P.y < 2.6 ? max(tPulse(P.y - 1.04, .04, foot), tPulse(P.y - 1.46, .04, foot)) : 0.;
    col = mix(col, vec3(.1, .104, .104) + .3 * col, .4 * band);
    col *= (1. - F) * vec3(.8, .84, .82) * uTInterior;
    vec3 env = tEnv(P, vec3(rd.xy, -rd.z), pix, hz);
    // Rain blown in under the parapet runs down the lower panes and beads
    // the rest; each bead scatters the hall light and catches the lamps.
    float wet = clamp(uRain * 1.5 + .25, 0., 1.);
    float water = rivulets(P.xy, foot) * wet * smoothstep(3.6, 2.2, P.y);
    vec2 drop = droplets(P.xy + vec2(0., .4 * floor(P.x / 1.4)), foot) * wet * (.35 + .65 * smoothstep(5.6, 3.2, P.y));
    col = mix(col, col * .7 + vec3(.012, .013, .014) + env * .25, drop.x);
    col += (vec3(.05, .06, .065) + .15 * T_LAMP) * water + (col * .8 + env * .5) * drop.y;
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
  return m;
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
    d.box(cx, TW.head + 0.02, z - 0.04, w, 0.06, 0.08, anodised, 'powder');
    d.box(cx, r.y0 - 0.02, TW.face - 0.06, w + 0.02, 0.04, 0.12, 0x8c9396, 'metal');
    d.box(cx, r.y0 - 0.05, TW.face - 0.115, w + 0.02, 0.04, 0.01, 0x8c9396, 'metal');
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
    d.box(x, y - 0.04, TW.para - 0.06, L - 0.006, 0.116, 0.01, galvanised, 'metal');
    d.box(x, y - 0.02, zc + 0.155, L - 0.006, 0.076, 0.01, galvanised, 'metal');
    if (k) {
      d.box(x - L / 2, y + 0.02, zc, 0.12, 0.044, 0.34, 0x7d8588, 'metal');
      d.box(x - L / 2, y - 0.04, TW.para - 0.067, 0.12, 0.124, 0.014, 0x7d8588, 'metal');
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
  const x = gateOffset, z0 = -13.02, z1 = TW.face, alu = 0xa9b0b3, side0 = z0 - 0.045, side1 = TW.face - 0.13;
  d.box(x, 3.86, z0 - 0.025, 4.3, 0.38, 0.05, alu, 'glass');
  for (const s of sides) d.box(x + s * 2.125, 3.86, (side0 + side1) / 2, 0.05, 0.38, side1 - side0, alu, 'glass');
  d.box(x, 3.99, z0 + 0.1, 4.16, 0.08, 0.14, 0x5d6468, 'metal');
  for (let i = 0; i < 27; i++) d.box(x, 3.727, z1 - 0.06 - i * 0.1, 4.14, 0.018, 0.07, 0xc9ced0, 'powder');
  for (const zz of [-10.98, -12.3]) for (const dx of [-1.05, 0, 1.05]) {
    d.rod([x + dx, 3.705, zz], [x + dx, 3.718, zz], 0.08, 0xd5d9da, 'stainless', 16);
    d.rod([x + dx, 3.7, zz], [x + dx, 3.705, zz], 0.058, glow(0xfff0d8, 3.4), 'light', 16);
  }
  for (const s of sides) d.box(x + s * 1.46, 1.725, TW.face - 0.03, 0.12, 3.45, 0.06, 0x8e969a, 'glass');
  d.box(x, 3.4, TW.face - 0.03, 3.04, 0.1, 0.06, 0x8e969a, 'glass');
  d.box(x, 3.515, TW.face - 0.06, 3.04, 0.13, 0.12, 0x33383b, 'powder');
  d.box(x, 3.44, TW.face - 0.09, 0.16, 0.03, 0.05, 0x111314, 'laminate');
  d.box(x + 0.05, 3.4235, TW.face - 0.1, 0.012, 0.003, 0.012, glow(0x3cff6a, 2), 'light');
  // The canopy stay's wall plate, whose bolts weep rust down the concrete.
  d.box(x + 1.83, 2.87, TW.face - 0.01, 0.2, 0.3, 0.02, 0x4a4f53, 'metal');
  for (const u of sides) for (const v of sides) d.bolt(x + 1.83 + u * 0.065, 2.87 + v * 0.1, TW.face - 0.02, 0.012, 0x6d7275, 0, 0, -1);
  // In-ground uplighters in front of the canopy, washing its fascia: a
  // dark recess ring, a stainless bezel 4 mm proud, a toughened lens set
  // just below it and the lamp's bright core under the glass. Under the
  // canopy the haze is too thin to show a shaft: each grazes the fascia
  // (a baked light) and nothing more.
  for (const dx of [-1.8, -0.6, 0.6, 1.8]) {
    const p = x + dx, z = -13.55;
    d.rod([p, -0.002, z], [p, 0.002, z], 0.115, 0x0b0c0d, 'rubber', 24);
    d.add(new THREE.RingGeometry(0.078, 0.104, 28).rotateX(-halfPi).translate(p, 0.004, z), 0xb9c0c3, 'stainless');
    d.rod([p, 0.001, z], [p, 0.0042, z], 0.104, 0x9ea4a6, 'stainless', 28);
    d.add(new THREE.CircleGeometry(0.078, 28).rotateX(-halfPi).translate(p, 0.0045, z), 0x1d2a30, 'glass');
    d.add(new THREE.CircleGeometry(0.03, 16).rotateX(-halfPi).translate(p, 0.0047, z), glow(0xfff1dc, 7), 'light');
    d.add(new THREE.RingGeometry(0.03, 0.06, 20).rotateX(-halfPi).translate(p, 0.0046, z), glow(0xffe8c8, 1.4), 'light');
    // Set up the beam's path so its pool lands on the fascia, not the paving.
    d.level.interiorLight(p, 1.8, z + 0.15, 0xfff1dc, 1.4, 3.2);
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
  d.box(x, yb + 0.1 + (H - 0.1) * 0.55, zf, L - 0.04, 0.02, 0.012, 0x737975, 'powder');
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
  d.box(ex + 0.65, dy, zc, 1.3, 0.5, 0.7, 0xa3aaab, 'metal');
  d.box(ex + 1.0, (yr + dy + 0.26) / 2, zc, 0.6, dy + 0.26 - yr, 0.72, 0xa3aaab, 'metal');
  d.box(ex + 1.0, yr + 0.15, zc, 0.82, 0.3, 0.92, 0x7e8687, 'metal');
  for (const u of [0.25, 0.65]) d.box(ex + u, dy, zc, 0.03, 0.52, 0.72, 0xc2c8c9, 'metal');
  // Walkway and guardrail.
  const wz0 = z0 - 1, wz1 = z0 - 0.08, wy = yb - 0.02, wx0 = x - L / 2 - 0.3, wx1 = x + L / 2 + 0.3;
  d.box(x, wy - 0.02, (wz0 + wz1) / 2, wx1 - wx0, 0.04, wz1 - wz0, 0x737b7e, 'metal');
  d.box(x, wy - 0.09, wz0 + 0.03, wx1 - wx0, 0.12, 0.06, galvanised, 'metal');
  for (let px = wx0 + 0.1; px <= wx1; px += 1.5) for (const zz of [wz0 + 0.05, wz1 - 0.05]) {
    const yr2 = roofY(zz);
    d.box(px, (yr2 + wy - 0.15) / 2, zz, 0.07, wy - 0.15 - yr2, 0.07, galvanised, 'metal');
  }
  const path = [[wx0, wz1], [wx0, wz0], [wx1, wz0], [wx1, wz1]];
  for (let i = 0; i < 3; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], len = Math.hypot(bx - ax, bz - az), m = Math.ceil(len / 1.2);
    for (let k = 0; k <= m; k++) d.box(lerp(ax, bx, k / m), wy + 0.55, lerp(az, bz, k / m), 0.045, 1.1, 0.045, galvanised, 'metal');
    bar(d, [ax, wy + 1.1, az], [bx, wy + 1.1, bz], 0.048, 0.048, galvanised, 'metal');
    bar(d, [ax, wy + 0.55, az], [bx, wy + 0.55, bz], 0.034, 0.034, galvanised, 'metal');
    bar(d, [ax, wy + 0.075, az], [bx, wy + 0.075, bz], 0.012, 0.15, galvanised, 'metal');
  }
}

// Plant on the harbour slope of the roof, tall enough to show over the
// parapet from the promenade: two air handlers, extract fans on upstands,
// a cluster of flues with rain caps and guys, and a mast with antennas.
function roofPlant(d) {
  ahu(d, -8.3, -6.6, 4.8, 1.7, 1.75, 1);
  ahu(d, 8, -7.4, 4.2, 1.5, 1.6, 2);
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
  const mx = -15.6, mz = -4.2, my = roofY(mz);
  d.box(mx, my + 0.06, mz, 0.7, 0.12, 0.7, 0x5a6164, 'metal');
  d.rod([mx, my, mz], [mx, my + 4.6, mz], 0.05, galvanised, 'metal', 10);
  for (let k = 0; k < 3; k++) {
    const a = k * tau / 3 + 0.3;
    d.box(mx + 0.17 * Math.cos(a), my + 4.0, mz + 0.17 * Math.sin(a), 0.16, 1, 0.07, 0xd9dcda, 'powder', 0, -a);
  }
  d.rod([mx, my + 4.6, mz], [mx, my + 4.72, mz], 0.035, glow(0xff2a1a, 3), 'light', 10);
}

// CCTV on the parapet watching the quay: wall plate, arm and a housing
// tilted down, with its sunshield and dark lens.
function cctv(d, x, y, yaw) {
  const z = TW.para;
  d.box(x, y, z - 0.01, 0.1, 0.16, 0.02, 0xdfe2e0, 'powder');
  d.box(x, y, z - 0.17, 0.05, 0.05, 0.32, 0xdfe2e0, 'powder');
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.45, yaw, 0, 'YXZ')).setPosition(x, y - 0.08, z - 0.4);
  d.add(new THREE.BoxGeometry(0.12, 0.12, 0.34).applyMatrix4(m), 0xe9ebe8, 'powder');
  d.add(new THREE.BoxGeometry(0.16, 0.012, 0.42).translate(0, 0.07, -0.03).applyMatrix4(m), 0xe9ebe8, 'powder');
  d.add(new THREE.BoxGeometry(0.075, 0.075, 0.01).translate(0, 0, -0.172).applyMatrix4(m), 0x050607, 'glass');
}

// A soft additive glow on a wall, bright over x0..x1 at height y and
// fading out over 0.7 m round it.
function fasciaWash(d, x0, x1, y, z) {
  const xs = [x0 - 1.2, x0, x1, x1 + 1.2], ys = [y - 0.75, y - 0.3, y + 0.3, y + 0.6], pos = [], col = [];
  const k = (i, j) => (i === 1 || i === 2) && (j === 1 || j === 2) ? 1 : 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) {
      pos.push(xs[a], ys[b], z);
      const v = 0.045 * k(a, b);
      col.push(v, v * 0.93, v * 0.82);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  m.userData.noUnify = true;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'tideway-fascia-wash';
  mesh.renderOrder = 2;
  d.level.group.add(mesh);
}

function terminalFacade(level, d) {
  const runs = facadeRuns(), pipes = [-12, -10.45, -6.15, 6.15, 10.45, 15.2];
  // The name in channel letters, TIDEWAY in the port's teal.
  // Halo-lit: dark teal and brushed-metal faces on 25 mm stand-offs, with
  // the LEDs in their backs washing the fascia round each letter.
  const feet = channelLetters(d, 'TIDEWAY FERRY TERMINAL', 0.6, 0.085, 0, 5.49, TW.para - 0.105, 0.08,
    i => i < 7 ? 0x1f4f4b : 0x6f7476, 0x1c2023,
    i => i < 7 ? new THREE.Color(0.25, 1.1, 1.0) : new THREE.Color(1.25, 1.05, 0.82), i => i < 7 ? 'enamel' : 'stainless');
  // The halo's spill: a soft glow on the fascia round the whole name, and a
  // logical light so the coping and soffit pick it up.
  fasciaWash(d, -6.6, 6.6, 5.79, TW.para - 0.008);
  for (const x of [-4.5, 0, 4.5]) level.interiorLight(x, 5.8, TW.para - 0.5, 0xfff0dc, 1.6, 4);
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
  const panes = runs.map(r => new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0).rotateY(Math.PI)
    .translate((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, glassZ));
  level.mesh(terminalGlass(level), mergeGeometries(panes), { cast: false });
  curtainWall(d, runs);
  coping(d);
  soffitLight(d);
  entrance(d);
  roofPlant(d);
  for (const x of pipes) downpipe(d, x);
  for (const x of [-6.6, 6.6]) cctv(d, x, 5.95, x * 0.05);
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
// c to e up, its troughs off metres out. Ribs are on a world grid, so they
// line up across the openings; each 0.9 m sheet is a shade apart. Parts go
// to `parts` for the cladding's own material.
function cladRect(parts, s, a, b, c, e, off = 0.004, tone = null) {
  const out = x => s * (FORE.face + x), P = RIB.pitch, W = 4 * P;
  for (let sh = Math.floor(a / W); sh * W < b; sh++) {
    const sa = Math.max(a, sh * W), sb = Math.min(b, (sh + 1) * W), pos = [], nrm = [];
    if (sb - sa < 1e-4) continue;
    for (let k = Math.floor(sa / P); k * P < sb; k++) for (let i = 0; i + 1 < RIB.prof.length; i++) {
      const [p0, q0] = RIB.prof[i], [p1, q1] = RIB.prof[i + 1], u0 = k * P + p0, u1 = k * P + p1;
      if (u1 <= sa || u0 >= sb) continue;
      const depth = u => off + RIB.depth * (q0 + (q1 - q0) * (u - u0) / (u1 - u0));
      const v0 = Math.max(u0, sa), v1 = Math.min(u1, sb), h0 = depth(v0), h1 = depth(v1);
      const len = Math.hypot(v1 - v0, h1 - h0), nx = s * (v1 - v0) / len, nz = -(h1 - h0) / len;
      const A = [out(h0), c, v0], B = [out(h1), c, v1], C = [out(h1), e, v1], D = [out(h0), e, v0];
      for (const tri of [[A, B, C], [A, C, D]]) {
        // Wound to face along the web's own normal.
        const [p, q, r] = tri, cx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]);
        const cz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        for (const v of cx * nx + cz * nz < 0 ? [p, r, q] : tri) { pos.push(...v); nrm.push(nx, 0, nz); }
      }
    }
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry(), c3 = new THREE.Color(tone ?? RIB.color).multiplyScalar(tone ? 1 : 0.9 + 0.18 * hash(sh, s + 71));
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => [c3.r, c3.g, c3.b]).flat(), 3));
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
// A run of rust from a fixing, fading into the paint below it.
function rustRun(d, s, z, y, len) {
  const g = new THREE.PlaneGeometry(0.012, len, 1, 3), top = linear(0x6a3a1e), foot = linear(RIB.color);
  const col = [];
  for (let j = 0; j <= 3; j++) for (let i = 0; i <= 1; i++) {
    const c = top.clone().lerp(foot, (j / 3) ** 0.6);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  d.add(g.rotateY(s * halfPi).translate(s * (FORE.face + 0.0047), y - len / 2, z), 0xffffff, 'powder');
}
// 32 mm ribs at 225 mm pitch: a 100 mm trough, 30 mm webs and a 65 mm
// crest. Rails behind the sheet carry the fixings; the end lap is at 2.9 m.
const RIB = { pitch: 0.225, depth: 0.032, color: 0x5a6470, prof: [[0, 0], [0.1, 0], [0.13, 1], [0.195, 1], [0.225, 0]] };
const foreRails = [0.85, 1.9, 2.96, 4.05], foreLap = 2.9;

function forecourtFacades(level, d) {
  const lamp = kelvin(3000), parts = [];
  for (const s of sides) {
    const xf = s * FORE.face, out = x => s * (FORE.face + x);
    const [sz0, sz1, sy0, sy1] = foreSign(s), door = foreExit(s);
    const holes = [[sz0, sz1, sy0, sy1], [door - 0.6, door + 0.6, 0, 2.3]];
    for (const [z0, z1] of foreZones(s)) {
      for (const [a, b, c, e] of rectsMinus(z0, z1, FORE.y0, FORE.y1, holes)) {
        cladRect(parts, s, a, b, c, e);
        // The end lap: the upper sheet's edge, a dark line on the profile.
        if (foreLap > c && foreLap < e) cladRect(parts, s, a, b, foreLap - 0.004, foreLap + 0.004, 0.0055, 0x262b30);
        // Side laps: the edge of each sheet where it rides over the next.
        for (let u = Math.ceil(a / (4 * RIB.pitch)) * 4 * RIB.pitch + 0.195; u < b - 0.01; u += 4 * RIB.pitch) {
          d.box(out(0.004 + RIB.depth + 0.001), (c + e) / 2, u, 0.002, e - c, 0.004, 0x2a3036, 'powder');
        }
        // Fixings in the troughs at each rail, every other trough and every
        // one along the lap; rust runs from one in ten.
        for (const y of [...foreRails, foreLap + 0.05]) {
          if (y < c + 0.04 || y > e - 0.04) continue;
          for (let k = Math.ceil((a - 0.05) / RIB.pitch); k * RIB.pitch + 0.05 < b - 0.02; k++) {
            const u = k * RIB.pitch + 0.05;
            if (u < a + 0.02 || (y !== foreLap + 0.05 && k % 2)) continue;
            d.box(out(0.009), y, u, 0.01, 0.018, 0.018, 0x8d9497, 'metal');
            if (hash(k * 7 + Math.round(y * 10), s + 41) > 0.9) rustRun(d, s, u, y - 0.012, 0.12 + 0.45 * hash(k, Math.round(y * 10) + 3));
          }
        }
      }
      // Flashings: a drip over the brass cap, a closer under the lintel and
      // an angle down each end of the run.
      const zc = (z0 + z1) / 2, w = z1 - z0;
      d.box(out(0.024), FORE.y0 + 0.02, zc, 0.048, 0.04, w, 0x3e464e, 'paint');
      d.box(out(0.022), FORE.y1 - 0.02, zc, 0.044, 0.04, w, 0x3e464e, 'paint');
      for (const [z, k] of [[z0, 1], [z1, -1]]) d.box(out(0.023), (FORE.y0 + FORE.y1) / 2, z + k * 0.02, 0.046, FORE.y1 - FORE.y0, 0.04, 0x3e464e, 'paint');
    }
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
      d.box(out(0.042), y, z, 0.012, 0.3, 0.26, 0x24282b, 'powder');
      d.box(out(0.11), y + 0.03, z, 0.13, 0.2, 0.3, 0x2e3337, 'powder', 0.02);
      d.box(out(0.1), y - 0.09, z, 0.13, 0.03, 0.26, 0x2e3337, 'powder', 0, 0, 0, s * 0.35);
      d.add(new THREE.PlaneGeometry(0.24, 0.11).rotateX(halfPi).rotateZ(s * 0.35).translate(out(0.11), y - 0.108, z), glow(lamp.getHex(), 5), 'light');
      d.rod([out(0.048), y + 0.15, z], [out(0.048), y + 0.32, z], 0.012, 0x1b1d1f, 'metal', 6);
      // Held out from the wall and lower, so the pool on the cladding is
      // broad and soft rather than a hot spot under the fitting.
      level.interiorLight(out(0.85), y - 0.45, z, lamp.getHex(), 11, 11);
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
      for (const k of sides) d.box(out(0.07), (h + 0.05) / 2, z + k * (w / 2 + 0.035), 0.13, h + 0.05, 0.07, 0x50565a, 'powder');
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
}

export function harbourDetail(level, d, put) {
  const lights = [];
  ferry(d, put);
  cabinMesh(level);
  hullMesh(level);
  berth(d, put);
  // The floodlights' throw onto the ship's side, as logical lights a few
  // metres down their beams: baked, with live highlights on the hull.
  for (const x of floodMasts) level.interiorLight(x, 6.95, -28.4, 0xffd9b4, 40, 12);
  // Each quay lantern throws a pool on the deck and reaches the hull; the
  // deck floods under the boat deck wash the white house front, and the
  // starboard sidelight tints the wing.
  for (const x of [-34, -22, -10, 10, 22, 34]) level.interiorLight(x, 4.55, -26.6, warmLamp, 10, 10);
  for (const x of hullFloods) level.interiorLight(x, 0.4, ledge.z1 - 1.4, 0xffdcb0, 14, 8);
  // The LED strips along the tops of the boarding walls light the deck
  // between them in a row of soft pools rather than one hot spot.
  for (const s of sides) for (const x of [-9, -3, 3, 9]) level.interiorLight(x, 4.3, -20 + s * 2.2, 0xeef4ff, 4, 5);
  for (const a of [-23, -15.6, -7.2, 1.2, 8.3]) level.interiorLight(a, 8.45, ZC + 7.45, 0xfff0d0, 9, 8);
  level.interiorLight(18.6, 14.6, ZC + 8.1, 0x30ff7a, 2.5, 5);
  quayInside(d, put);
  farQuay(d, lights);
  containerMesh(level);
  roofs(d, lights);
  terminalFacade(level, d);
  forecourtFacades(level, d);
  // Quay lamps, the ferry's deck floodlights and masthead lights.
  for (const x of [-34, -22, -10, 10, 22, 34]) lights.push({ p: V(x, 4.75, -26.75), color: warmLamp, k: 3 });
  for (const a of [-23, -15.6, -7.2, 1.2, 8.3]) lights.push({ p: V(a, 8.8, ZC + 6.75), color: 0xfff0d0, k: 1.6 });
  for (const x of hullFloods) lights.push({ p: V(x, -0.24, ledge.z1 - 0.25), color: 0xffe6c4, k: 0.8 });
  lights.push({ p: V(13.4, 21.95, ZC), color: 0xfff4dc, k: 2 }, { p: V(13.4, 20.85, ZC + 1.6), color: 0xfff4dc, k: 1.5 });
  for (const x of floodMasts) lights.push({ p: V(x, 8.9, -26.9), color: 0xffd9b4, k: 2.5 });
  // The sea shader reflects these fixed lights as stretched glints.
  level.harbourLights = lights;
}

// Stainless hardware at the promenade and passenger deck. World space,
// metres. The stair ramp and handrail centre lines belong to Level.stairs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer } from '../DetailLayer.js';
import { rainGlass } from '../../render/RainGlass.js';
import { platformPosts, stopFloor } from './TidewayFinish.js';
import { laidRope } from './TidewayHarbour.js';

const zinc = 0xb2c3c6, dark = 0x152431, steel = 0x728897, ivory = 0xebecdf;
const sides = [-1, 1];
const face = s => s > 0 ? 0 : Math.PI;
const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const rust = 0x5e2c15, undercoat = 0x6f7f8c, bare = 0x8f979a, wet = 0x101a24;

// A flat patch laid on a vertical face: points in (u, y) metres, counter-
// clockwise seen from outside. The face is centred on c with outward
// normal n at distance off; u runs to the right as seen from outside.
function faceGeometry(pts, c, n, off) {
  const ux = n[2], uz = -n[0], pos = [], nrm = [];
  const at = ([u, y]) => [c[0] + n[0] * off + ux * u, y, c[1] + n[2] * off + uz * u];
  for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) {
    pos.push(...at(p));
    nrm.push(n[0], 0, n[2]);
  }
  return geometry(pos, nrm);
}
function facePatch(d, pts, c, n, off, color, kind = 'powder') {
  d.add(faceGeometry(pts, c, n, off), color, kind);
}
// Panes that take the shared rain beads and runs, each set one draw: the
// annex's glazed bays (dark, opaque) and the clear covers over the gangway
// cabinets' screens. Collected while the fittings are built.
const rainPanes = { bays: [], covers: [] };
// Behind the annex's glazed bays: a dim service corridor, painted
// blockwork lit to about 30 lux by one bulkhead fitting on the back wall,
// a steel door and a green exit sign over it. Cast per pixel from the
// glass, 2.2 m deep, 2.8 m wide and 3.6 m high, one room per bay.
const annexRoomGlsl = () => /* glsl */`
{
  vec3 aP = vAnnex, aV = normalize(aP - cameraPosition);
  float inX = sign(${ANNEX.x.toFixed(3)} - aP.x), zc = ${ANNEX.z.toFixed(3)} + 2.69 * sign(aP.z - (${ANNEX.z.toFixed(3)}));
  vec3 r = vec3(aV.x * inX, aV.y, aV.z);
  float tB = 2.2 / max(r.x, 1e-3);
  float tS = ((r.z > 0. ? zc + 1.4 : zc - 1.4) - aP.z) / (abs(r.z) > 1e-4 ? r.z : 1e-4);
  float tF = r.y < 0. ? -aP.y / r.y : 1e4, tC = r.y > 0. ? (3.6 - aP.y) / r.y : 1e4;
  float t = min(min(tB, tS), min(tF, tC));
  vec3 h = vec3(r.x * t, aP.y + r.y * t, aP.z + r.z * t - zc);
  float fw = t * length(fwidth(aV)) + .002;
  vec3 lamp = vec3(2.15, 2.45, -.55);
  vec3 L = lamp - h;
  float E = .08 + .7 / (1. + 2.5 * dot(L, L));
  vec3 c;
  if (t == tB) {
    // Blockwork 440 x 215 mm, a door with its push bar, the exit sign and
    // the bulkhead's lens with its cage.
    vec2 b = vec2(h.z / .45 + .5 * floor(h.y / .225), h.y / .225);
    vec2 m = .5 - abs(fract(b) - .5);
    float joint = smoothstep(.004, .004 + fw, min(m.x * .45, m.y * .225));
    c = vec3(.46, .47, .43) * E * (.8 + .2 * joint);
    if (abs(h.z - .55) < .45 && h.y < 2.1) c = vec3(.2, .23, .25) * E * (1. - .5 * step(abs(h.y - 1.05), .03) * step(abs(h.z - .55), .36));
    if (abs(h.z - .55) < .2 && abs(h.y - 2.38) < .1) {
      // Green exit sign (ISO 7010 E002 with its arrow): a white doorway,
      // the running man going into it (green where he crosses the door)
      // and an arrow pointing the same way, all edges antialiased.
      #define ANX_SEG(p, a, b) length((p) - (a) - ((b) - (a)) * clamp(dot((p) - (a), (b) - (a)) / dot((b) - (a), (b) - (a)), 0., 1.))
      vec2 e = vec2(h.z - .55, h.y - 2.38), fm = e - vec2(.03, 0.);
      float dM = length(fm - vec2(.035, .056)) - .014;
      dM = min(dM, ANX_SEG(fm, vec2(.022, .036), vec2(-.004, -.008)) - .012);
      dM = min(dM, min(ANX_SEG(fm, vec2(.02, .03), vec2(.042, .012)), ANX_SEG(fm, vec2(.042, .012), vec2(.064, .022))) - .0065);
      dM = min(dM, min(ANX_SEG(fm, vec2(.016, .03), vec2(-.012, .024)), ANX_SEG(fm, vec2(-.012, .024), vec2(-.03, .004))) - .0065);
      dM = min(dM, min(ANX_SEG(fm, vec2(-.004, -.008), vec2(.028, -.032)), ANX_SEG(fm, vec2(.028, -.032), vec2(.024, -.072))) - .009);
      dM = min(dM, min(ANX_SEG(fm, vec2(-.004, -.008), vec2(-.026, -.04)), ANX_SEG(fm, vec2(-.026, -.04), vec2(-.058, -.046))) - .009);
      vec2 dq = abs(e - vec2(.125, .002)) - vec2(.048, .078);
      float dD = length(max(dq, 0.)) + min(max(dq.x, dq.y), 0.);
      float dA = min(max(abs(e.y) - .011, abs(e.x + .15) - .045), max(abs(e.y) - .8 * (-.06 - e.x), -.11 - e.x) * .78);
      #undef ANX_SEG
      float aa = fw * .5;
      float man = 1. - smoothstep(-aa, aa, dM), door = 1. - smoothstep(-aa, aa, dD), arw = 1. - smoothstep(-aa, aa, dA);
      c = mix(vec3(.08, .95, .35) * 1.1, vec3(1.3), max(arw, abs(man - door)));
    }
    vec2 q = vec2(h.z - lamp.z, h.y - lamp.y) / vec2(.15, .09);
    if (dot(q, q) < 1.) c = vec3(1.6, 1.45, 1.2) * (1. - .7 * step(abs(fract(q.x * 2.5) - .5), .08));
    else if (dot(q, q) < 1.3) c = vec3(.3, .3, .28) * E;
  } else if (t == tS) {
    c = vec3(.44, .45, .41) * E;
  } else if (t == tF) {
    // Grey epoxy floor with the lamp's sheen and a yellow edge line.
    c = vec3(.07, .075, .075) * E + vec3(.6, .55, .45) * .02 / (1. + 8. * dot(L.xz, L.xz));
    if (abs(h.x - 2.05) < .05) c = vec3(.5, .4, .05) * E;
  } else {
    c = vec3(.25, .26, .25) * E * .7;
  }
  totalEmissiveRadiance += c * vec3(.5, .56, .58);
}`;
function rainPaneMeshes(level) {
  const add = (list, params, rain, interior) => {
    if (!list.length) return;
    const base = new THREE.MeshStandardMaterial(params);
    if (interior) {
      base.onBeforeCompile = sh => {
        sh.vertexShader = 'varying vec3 vAnnex;\n' + sh.vertexShader.replace('#include <worldpos_vertex>',
          '#include <worldpos_vertex>\n vAnnex = (modelMatrix * vec4(transformed, 1.)).xyz;');
        sh.fragmentShader = 'varying vec3 vAnnex;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' + interior);
      };
      base.customProgramCacheKey = () => 'tideway-annex-room';
    }
    const m = rainGlass(base, rain);
    m.userData.noUnify = true;
    level.mats.surfaceOf.set(m, 'glass');
    level.mesh(m, mergeGeometries(list), { cast: false });
    list.length = 0;
  };
  add(rainPanes.bays, { name: 'tideway-annex-glass', color: 0x0c1216, metalness: 0.5, roughness: 0.06 }, undefined, annexRoomGlsl());
  add(rainPanes.covers, { name: 'tideway-screen-cover', color: 0x0a0e10, metalness: 0, roughness: 0.05,
    transparent: true, opacity: 0.12, depthWrite: false });
}
// The same on a level surface: points counter-clockwise in (x, z) with z
// drawn upward.
function floorPatch(d, pts, y, color, kind = 'powder') {
  const pos = [], nrm = [];
  // A scuff may be concave. A fan from its first tip can double back on
  // itself. Keep the four-point tread strips on the inexpensive path.
  const triangles = pts.length === 4 ? [[0, 1, 2], [0, 2, 3]]
    : THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  for (const [a, b, c] of triangles) for (const [x, z] of [pts[a], pts[c], pts[b]]) {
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
  // Start the triangle fan at the neck. A larger bead can project past
  // either side, so a fan from the top would fold back over the drip.
  return bead ? [[u - w * 0.18, b + bead], [u - bead * 0.6, b], [u + bead * 0.6, b], [u + w * 0.18, b + bead], [u + w / 2, y], [u - w / 2, y]]
    : [[u - w / 2, y], [u - w * 0.1, b], [u + w * 0.1, b], [u + w / 2, y]];
}

// Painted steel columns under the gantry. Wear is driven from the
// arrises, where trolleys and bags catch them: the paint goes in ragged
// strips that wrap round each corner (both faces share one profile), with
// small flakes just in from the edge down to dark bare steel or the grey
// primer. Rust bleeds from the bolts on the kick plate and collar in runs
// that wander, taper and fade into the paint, and water from the deck
// leaves dark tide marks. c is the centre of the rectangular column.
// hw gives the half widths (x, z), h the height and collar the collar's height.
const navyPaint = 0x123a51, bareSteel = 0x3a3f43, primer = 0x59656b;
// One face's patches, triangles in (u, y) gathered by colour and drawn as
// one geometry each; colours may vary per vertex (a run fading out).
function faceBatch(c, n, off) {
  const ux = n[2], uz = -n[0], lists = new Map();
  const at = (u, y, o) => [c[0] + n[0] * (off + o) + ux * u, y, c[1] + n[2] * (off + o) + uz * u];
  return {
    // A triangle (u, y) counter-clockwise from outside, o metres proud,
    // with a linear colour per corner.
    tri(key, kind, o, p, q, r, cols, tint = key) {
      if (!lists.has(key)) lists.set(key, { kind, tint, pos: [], nrm: [], col: [] });
      const L = lists.get(key);
      const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
      const pts = area >= 0 ? [p, q, r] : [p, r, q], cs = area >= 0 ? cols : [cols[0], cols[2], cols[1]];
      pts.forEach((v, i) => { L.pos.push(...at(v[0], v[1], o)); L.nrm.push(n[0], 0, n[2]); L.col.push(cs[i].r, cs[i].g, cs[i].b); });
    },
    flush(d) {
      for (const [key, L] of lists) {
        const g = geometry(L.pos, L.nrm);
        g.setAttribute('color', new THREE.Float32BufferAttribute(L.col, 3));
        d.add(g, L.tint, L.kind);
      }
    },
  };
}
const WHITE = new THREE.Color(1, 1, 1);
// Paint lost along an arris at u = e * half: a strip whose width into the
// face follows the corner's own ragged profile, gone over most of its
// height and widest at trolley height.
function arrisWidth(seed, y) {
  const a = rnd(seed, 1) * 9, b = rnd(seed, 2) * 9, c = rnd(seed, 3) * 9;
  const n = 0.5 + 0.3 * Math.sin(y * 6.3 + a) + 0.2 * Math.sin(y * 15.7 + b) + 0.13 * Math.sin(y * 39.1 + c) + 0.07 * Math.sin(y * 93.7 + a * 2);
  const zone = 0.35 + 0.65 * Math.exp(-(((y - 0.75) / 0.5) ** 2)) + 0.4 * Math.exp(-(((y - 0.1) / 0.12) ** 2));
  return 0.028 * zone * Math.max(0, n - 0.58) / 0.6;
}
function arrisWear(fb, e, half, y0, y1, seed) {
  const steps = Math.ceil((y1 - y0) / 0.01);
  for (let i = 0; i < steps; i++) {
    const ya = y0 + (y1 - y0) * i / steps, yb = y0 + (y1 - y0) * (i + 1) / steps;
    const wa = arrisWidth(seed, ya), wb = arrisWidth(seed, yb);
    if (wa < 4e-4 && wb < 4e-4) continue;
    // Primer shows in a halo round the bare steel at the edge.
    for (const [k, key, o] of [[1.6, primer, 0.0012], [1, bareSteel, 0.0016]]) {
      const ue = e * half, ua = e * (half - k * wa), ub = e * (half - k * wb);
      fb.tri(key, 'powder', o, [ue, ya], [ue, yb], [ub, yb], [WHITE, WHITE, WHITE]);
      fb.tri(key, 'powder', o, [ue, ya], [ub, yb], [ua, ya], [WHITE, WHITE, WHITE]);
    }
  }
}
// A run from (u, y) down the face: it wanders, tapers to nothing and
// fades from rust into the paint, with a bead where it last stopped.
function rustTrail(fb, u, y, w0, len, seed, from = 0x5e2c15, to = navyPaint, o = 0.0018, kind = 'powder') {
  const steps = Math.max(6, Math.ceil(len / 0.02)), A = linearColour(from), B = linearColour(to);
  const ph = rnd(seed, 5) * 9, amp = 0.004 + 0.008 * rnd(seed, 6);
  const centre = t => u + amp * Math.sin(t * len * 9 + ph) + 0.5 * amp * Math.sin(t * len * 23 + ph * 2) + 0.006 * (rnd(seed, 7) - 0.5) * t;
  const width = t => w0 * (1 - t) ** 0.8 * (0.75 + 0.25 * Math.sin(t * len * 31 + ph)) + (t > 0.86 && t < 0.96 ? w0 * 0.25 : 0);
  for (let i = 0; i < steps; i++) {
    const ta = i / steps, tb = (i + 1) / steps, ya = y - ta * len, yb = y - tb * len;
    const ca = A.clone().lerp(B, ta ** 0.7), cb = A.clone().lerp(B, tb ** 0.7);
    const ua = centre(ta), ub = centre(tb), wa = width(ta) / 2, wb = width(tb) / 2;
    fb.tri('trail-' + kind, kind, o, [ua - wa, ya], [ub - wb, yb], [ub + wb, yb], [ca, cb, cb], 0xffffff);
    fb.tri('trail-' + kind, kind, o, [ua - wa, ya], [ub + wb, yb], [ua + wa, ya], [ca, cb, ca], 0xffffff);
  }
}
const linearColour = hex => new THREE.Color(hex);
// A small flake of paint just in from an arris: an irregular polygon,
// longer than wide, fanned from its centre.
function flake(fb, u, v, r, k, seed, key) {
  const pts = chip(u, v, r, k, seed);
  for (let i = 0; i < pts.length; i++) fb.tri(key, 'powder', 0.0017, [u, v], pts[i], pts[(i + 1) % pts.length], [WHITE, WHITE, WHITE]);
}
function columnWear(d, c, hw, h, collar, seed) {
  const faces = [[[1, 0, 0], hw[0], hw[1]], [[-1, 0, 0], hw[0], hw[1]], [[0, 0, 1], hw[1], hw[0]], [[0, 0, -1], hw[1], hw[0]]];
  faces.forEach(([n, off, half], f) => {
    const k = seed * 13 + f * 7, fb = faceBatch(c, n, off);
    // Both faces at a corner key the corner by its world position, so the
    // worn strip wraps the arris.
    for (const e of sides) {
      const ux = n[2], uz = -n[0];
      const cx = c[0] + n[0] * off + ux * e * half, cz = c[1] + n[2] * off + uz * e * half;
      arrisWear(fb, e, half, 0.52, h - 0.08, Math.round(cx * 37) * 7 + Math.round(cz * 37));
      // Flakes a few centimetres in from the edge, most at bag height.
      for (let j = 0; j < 3; j++) {
        const v = 0.35 + 1.1 * rnd(k + e, j + 30) ** 1.4, inset = 0.012 + 0.05 * rnd(k + e, j + 31) ** 2;
        flake(fb, e * (half - inset), v, 0.005 + 0.014 * rnd(k + e, j + 33), 1.4 + rnd(k + e, j + 34), k + e * 5 + j, rnd(k, j + 35) < 0.7 ? bareSteel : primer);
        if (rnd(k + e, j + 36) < 0.35) rustTrail(fb, e * (half - inset), v - 0.006, 0.006, 0.06 + 0.12 * rnd(k + e, j + 37), k + j + e * 11);
      }
    }
    // A couple of knocks out in the face, small and dark.
    for (let j = 0; j < 2; j++) {
      const u = (rnd(k, j + 40) - 0.5) * 2 * (half - 0.1), v = 0.4 + 0.6 * rnd(k, j + 41);
      flake(fb, u, v, 0.004 + 0.006 * rnd(k, j + 42), 1.2, k + 60 + j, bareSteel);
    }
    // Bolts on the kick plate and the collar, each bleeding a run of rust.
    for (const e of sides) {
      const u = e * Math.min(0.18, half - 0.08);
      for (const [y, o, len] of [[0.3, off + 0.025, 0.2], [collar, off + 0.02, 0.22 + 0.4 * rnd(k, e + 60)]]) {
        const p = [c[0] + n[0] * o + n[2] * u, y, c[1] + n[2] * o - n[0] * u];
        d.bolt(p[0], p[1], p[2], 0.014, 0x7d8486, n[0], 0, n[2]);
        // From the collar the run goes down the paint below it; on the
        // kick plate it streaks the steel.
        if (y > 1) rustTrail(fb, u + 0.004 * e, y - 0.05, 0.022, len * (0.6 + 0.4 * rnd(k, e + 70)), k + e * 3 + 1);
        else rustTrail(fb, u, y - 0.012, 0.018, len * (0.6 + 0.4 * rnd(k, e + 70)), k + e * 3 + 2, 0x5e2c15, 0x8e9497, 0.0262);
      }
    }
    // The box section's welds: a bead down one arris of each face and a
    // shop splice across it, painted over.
    const t = [n[2], 0, -n[0]], at = (o, u, y) => [c[0] + n[0] * o + t[0] * u, y, c[1] + n[2] * o + t[2] * u];
    d.rod(at(off - 0.004, half - 0.004, 0.5), at(off - 0.004, half - 0.004, h - 0.04), 0.007, 0x22364c, 'powder', 4);
    d.rod(at(off + 0.002, -half + 0.02, 1.32), at(off + 0.002, half - 0.02, 1.32), 0.0055, 0x22364c, 'powder', 4);
    // Base plate 25 mm thick, 90 mm proud of the kick, with an anchor bolt,
    // washer and nut near each end, and rust bleeding from round them.
    const pc = at(off + 0.065, 0, 0.0155 + 0.0125);
    // Butt the short returns against the two through plates at each corner.
    const run = 2 * half + (n[0] ? 0.22 : 0.04);
    d.box(pc[0], pc[1], pc[2], Math.abs(t[0]) * run + Math.abs(n[0]) * 0.09, 0.025, Math.abs(t[2]) * run + Math.abs(n[2]) * 0.09, 0x5d6567, 'metal');
    for (const e of sides) {
      const [bx, , bz] = at(off + 0.07, e * (half - 0.07), 0);
      floorPatch(d, chip(bx, bz, 0.03 + 0.03 * rnd(k, e + 90), 0.8, k + e + 91), 0.0412, rust);
      d.box(bx, 0.043, bz, 0.06, 0.004, 0.06, 0x7d8486, 'metal');
      d.bolt(bx, 0.05, bz, 0.019, 0x6d7275, 0, 1, 0);
      d.rod([bx, 0.045, bz], [bx, 0.06, bz], 0.009, 0x8a8f90, 'metal', 6);
    }
    // Water from the deck soffit runs down and dries in dark tide marks.
    for (let j = 0; j < 3; j++) {
      const u = ((j + 0.25 + 0.5 * rnd(k, j + 80)) / 3 - 0.5) * 2 * (half - 0.05), len = 0.25 + 0.7 * rnd(k, j + 83);
      if (h - len < collar + 0.1 && h - len > collar - 0.1) continue;
      rustTrail(fb, u, h - 0.02, 0.012 + 0.02 * rnd(k, j + 86), len, k + j + 200, wet, navyPaint, 0.0014, 'enamel');
    }
    fb.flush(d);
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
    const q = j * 3 + m, u = x - s * (0.06 + 0.16 * rnd(k, q)), w = 0.018 + 0.017 * rnd(k, q + 20);
    floorPatch(d, chip(u, z + t * ((m - 1) * 0.12 + (rnd(k, q + 30) - 0.5) * 0.012), w, 1.2 + 0.3 * rnd(k, q + 40), k * 7 + q), y + 0.0048, 0x7d878c, 'metal');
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
  deckEdge(d);
}

// Where the asphalt meets the timber (z -17, the planks 7.5 mm proud of
// it): a precast edge beam 120 mm wide cast flush with the deck, and a
// galvanised steel angle 65 mm over the boards' ends, screwed down every
// 450 mm and worn bright where the walking lines cross it, dull and rusting
// elsewhere. A black sealant line runs between the two. Grit and leaf dirt
// washed along the asphalt lie in a ragged band against the beam, and rust
// bleeds from the odd screw onto the concrete. It stops short of the
// service bays, the annex and the cabinet that stand across the line.
function deckEdge(d) {
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const z = -17, yd = 0.0075, galv = new THREE.Color(0x8e979a), dull = new THREE.Color(0x60686b), rusty = new THREE.Color(0x5e3a22);
  const skip = [[-28.5, -28.5], [-9.66, -8.14], [8.14, 9.66], [-22.95, -21.35], [19.9, 26.05], [28.5, 28.5]].sort((a, b) => a[0] - b[0]);
  const runs = [];
  for (let i = 0; i + 1 < skip.length; i++) if (skip[i + 1][0] - skip[i][1] > 0.2) runs.push([skip[i][1], skip[i + 1][0]]);
  // Walking lines across the joint: the arcade's openings and the stairs.
  const trodden = x => Math.max(...[-12.6, -5.2, 0, 5.2, 12.6].map(c => 1 - smooth(0.6, 2.2, Math.abs(x - c))));
  let k = 0;
  for (const [a, b] of runs) {
    // Beam z -16.996..-16.876 in precast units of about 1.2 m with open
    // joints, top 7.2 mm over the asphalt: wet, dirty concrete, each unit a
    // shade apart and the odd one rust-stained; the sealant on its back
    // edge; the angle's flat over the board ends and its upstand.
    const nb = Math.max(1, Math.round((b - a) / 1.2)), Lb = (b - a) / nb;
    for (let i = 0; i < nb; i++) {
      const t = new THREE.Color(0x4e4d49).multiplyScalar(0.82 + 0.3 * rnd(i + 31 * k, 41));
      if (rnd(i + 31 * k, 42) > 0.8) t.lerp(new THREE.Color(0x4a3a2c), 0.35);
      d.box(a + (i + 0.5) * Lb, -0.0024, z + 0.064, Lb - 0.008, 0.0192, 0.12, t, 'stone');
    }
    // Match the precast breaks. Long sub-pixel sides of the seal can
    // produce stray fragments at the opposite end of the concourse.
    d.add(new THREE.PlaneGeometry(b-a,0.01,nb).rotateX(-Math.PI/2)
      .translate((a+b)/2,0.0076,z+0.009),0x0c0d0e,'rubber');
    // The angle in lengths of about 0.9 m, each its own state of wear.
    const n = Math.max(1, Math.round((b - a) / 0.9)), L = (b - a) / n;
    for (let i = 0; i < n; i++, k++) {
      const x = a + (i + 0.5) * L, wear = trodden(x);
      const c = dull.clone().lerp(rusty, 0.55 * smooth(0.55, 1, rnd(k, 3)) * (1 - wear)).lerp(galv, 0.25 + 0.65 * wear);
      d.box(x, 0.0093, z - 0.0305, L - 0.004, 0.0028, 0.069, c, 'metal');
      d.box(x, 0.0042, z + 0.0025, L - 0.004, 0.0074, 0.003, c, 'metal');
      for (let u = -L / 2 + 0.22; u < L / 2; u += 0.45) {
        const sx = x + u;
        d.add(new THREE.CircleGeometry(0.0065, 6).rotateX(-Math.PI / 2).translate(sx, 0.0109, z - 0.035), 0x9aa1a4, 'metal');
        if (rnd(k * 7 + Math.round(u * 10), 4) > 0.82) floorPatch(d, chip(sx + 0.01, z + 0.06, 0.025 + 0.02 * rnd(k, 5), 1.3, k * 13 + 700), 0.0079, 0x5a3420);
      }
    }
    // Grit against the beam: a ragged dark band of patches with pale
    // chippings and the odd leaf in it, thickest away from the walking lines.
    for (let x = a + 0.1; x < b - 0.1; x += 0.13) {
      k++;
      const thick = (1 - 0.8 * trodden(x)) * (0.5 + 0.5 * rnd(k, 6));
      if (thick < 0.25) continue;
      floorPatch(d, chip(x, z + 0.155 + 0.02 * rnd(k, 7), 0.03 + 0.035 * thick, 0.45, k + 900), 0.0006, new THREE.Color(0x1c1a17).multiplyScalar(0.8 + 0.4 * rnd(k, 8)));
      for (let j = 0; j < 3; j++) if (rnd(k, 10 + j) < thick) {
        floorPatch(d, chip(x + 0.1 * (rnd(k, 13 + j) - 0.5), z + 0.14 + 0.05 * rnd(k, 16 + j), 0.006 + 0.008 * rnd(k, 19 + j), 1, k * 3 + j + 1300), 0.0012, j ? 0x77736a : 0x4c443c);
      }
      if (rnd(k, 22) > 0.93) floorPatch(d, chip(x, z + 0.18, 0.035, 0.5, k + 1700), 0.0013, 0x4a3518);
    }
  }
}

// Gangway control cabinets over the three navy blocks on the quay (1.4 by
// 2.8 m, 1.24 high, a gold band at 1.1). Light grey (RAL 7035) powder-coated
// doors with hinges, lever handles, louvres and yellow electrical warning
// labels, a galvanised plinth with hazard tape on its corners only, a grey
// drip rail over the band, a weather lid, bolted feet, the operator's panel
// with its screen and status lamps on the side facing the walkway, and the
// supply conduit down into a duct to the cope. Everything stays within 5 cm
// of the block, so no cable drum stands beside it.
const cabinetGrey = 0xc3c7c3;
// A yellow warning triangle with a black border and lightning flash,
// side a metres, centred at (u, y) on a face.
function voltLabel(d, c, n, off, u, y, a = 0.12) {
  const h = a * 0.866, tri = k => [[u - k * a / 2, y - k * h / 3], [u + k * a / 2, y - k * h / 3], [u, y + k * 2 * h / 3]];
  facePatch(d, tri(1), c, n, off, 0x111213);
  facePatch(d, tri(0.8), c, n, off + 0.0005, 0xf2c118);
  // The flash in two strokes, each wound counter-clockwise.
  const ccw = pts => {
    let area = 0;
    pts.forEach(([x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; area += x0 * y1 - x1 * y0; });
    return area > 0 ? pts : pts.reverse();
  };
  for (const stroke of [[[0.07, 0.3], [-0.08, -0.02], [0.03, -0.02]], [[-0.03, 0.03], [0.08, 0.03], [-0.06, -0.22]]]) {
    facePatch(d, ccw(stroke.map(([p, q]) => [u + p * a, y + q * a])), c, n, off + 0.001, 0x111213);
  }
}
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
    // Plinth: a galvanised kick, with hazard tape only round its corners
    // where trolleys catch it.
    facePatch(d, faceRect(-w / 2 - 0.004, w / 2 + 0.004, 0, 0.12), c, n, h + 0.004, 0x858c8e, 'metal');
    for (const e of sides) {
      const u0 = e > 0 ? w / 2 - 0.24 : -w / 2 - 0.004, u1 = e > 0 ? w / 2 + 0.004 : -w / 2 + 0.24;
      facePatch(d, faceRect(u0, u1, 0.01, 0.11), c, n, h + 0.005, 0xe0b11e);
      faceStripes(d, c, n, h + 0.0058, u0, u1, 0.01, 0.11, 0.1);
    }
    // A grey drip rail over the gold band, and the grey head above it.
    facePatch(d, faceRect(-w / 2 - 0.01, w / 2 + 0.01, 1.035, 1.165), c, n, h + 0.0115, 0xa9aeab);
    facePatch(d, faceRect(-w / 2 - 0.01, w / 2 + 0.01, 1.035, 1.045), c, n, h + 0.012, 0x6f7472);
    facePatch(d, faceRect(-w / 2, w / 2, 1.165, 1.22), c, n, h + 0.004, cabinetGrey);
    // Doors with 12 mm shadow gaps; the navy block shows in the gaps.
    const count = w > 2 ? 3 : 1, dw = (w - 0.04) / count;
    for (let k = 0; k < count; k++) {
      const u0 = -w / 2 + 0.02 + k * dw + 0.006, u1 = u0 + dw - 0.012, id = seed * 10 + k + n[0] * 3 + n[2] * 5;
      const tone = new THREE.Color(cabinetGrey).multiplyScalar(0.9 + 0.2 * rnd(id, 1));
      facePatch(d, faceRect(u0, u1, 0.135, 1.02), c, n, h + 0.004, tone);
      // Road grime splashed up the bottom of each door.
      facePatch(d, [[u0, 0.135], [u1, 0.135], [u1, 0.24 + 0.08 * rnd(id, 2)], [(u0 + u1) / 2, 0.3 + 0.1 * rnd(id, 3)], [u0, 0.22 + 0.08 * rnd(id, 4)]], c, n, h + 0.0045, 0x5d6260);
      // Three hinges on the left, a lever handle on an escutcheon on the right.
      for (const y of [0.25, 0.58, 0.91]) d.rod(world(n, h + 0.012, u0 + 0.012, y - 0.04), world(n, h + 0.012, u0 + 0.012, y + 0.04), 0.008, 0x8a9194, 'metal', 6);
      const [lx, , lz] = world(n, h + 0.012, u1 - 0.05, 0.62);
      d.box(lx, 0.62, lz, Math.abs(n[2]) * 0.035 + 0.008, 0.13, Math.abs(n[0]) * 0.035 + 0.008, 0x2a2e30, 'powder', 0.004);
      const [hx, , hz] = world(n, h + 0.026, u1 - 0.085, 0.645);
      d.box(hx, 0.645, hz, Math.abs(n[2]) * 0.09 + 0.016, 0.016, Math.abs(n[0]) * 0.09 + 0.016, 0xb9c0c3, 'stainless', 0.006);
      // A yellow electrical warning label on each door.
      if (!(w <= 2 && n[0] === -s) && !(w > 2 && k === 1 && n[0] === -s)) voltLabel(d, c, n, h + 0.0048, (u0 + u1) / 2, w > 2 ? 0.7 : 0.82);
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
    // A clear cover over the screen, beaded by the rain.
    rainPanes.covers.push(faceGeometry(faceRect(-0.17, 0.07, 0.73, 0.89), c, n, o + 0.0125));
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
  const screwCount = Math.ceil((w - 0.02 - pitch * 0.25) / (pitch * 2));
  const marks = Math.min(8, screwCount);
  for (let i = 0; i < marks; i++) {
    const u = -w / 2 + pitch * 0.25 + pitch * 2 * Math.floor((i + rnd(i, w * 10)) * screwCount / marks);
    const len = 0.05 + 0.12 * rnd(i, 3);
    d.box(x + u, y - h / 2 + 0.06 - len / 2, z + nz * (amp + 0.0015), 0.006, len, 0.002, rust, 'powder');
  }
}

// The east baggage annex (tideway.js): a 5.92 by 7.46 m block, 4.51 high,
// centred on (22.96, -13.93), with cargo shutters in both ends and a sign
// and fins on both long sides. It is clad as a small terminal outbuilding:
// a precast plinth with a galvanised drip flashing, fibre-cement rainscreen
// panels in 1.2 m bays with open joints and riveted corners, corner trims,
// two glazed bays behind the fins on each long side, powder-coated laths
// in the shutter frames, and a flat entrance canopy at each end on tie
// rods with downlights. All of it within 5 cm of the walls below 2.1 m.
const ANNEX = { x: 22.96, z: -13.93, hx: 2.96, hz: 3.73, top: 4.42 };
function annexFace(n) {
  const along = n[0] !== 0, half = along ? ANNEX.hx : ANNEX.hz, len = along ? 2 * ANNEX.hz : 2 * ANNEX.hx;
  // World point at u along the face (right as seen from outside), height y,
  // off metres out from the wall.
  const at = (u, y, off) => [ANNEX.x + n[0] * (half + off) + n[2] * u, y, ANNEX.z + n[2] * (half + off) - n[0] * u];
  const box = (d, u, y, off, w, h, t, color, kind, r = 0) => {
    const [x, , z] = at(u, y, off);
    d.box(x, y, z, along ? t : w, h, along ? w : t, color, kind, r);
  };
  return { n, half, len, at, box };
}
// Rainscreen panels over a rectangle of a face, in bays near 1.2 by 0.95 m
// with 14 mm open joints and a rivet at each corner.
function cladPanels(d, f, u0, u1, y0, y1, seed) {
  const cols = Math.max(1, Math.round((u1 - u0) / 1.2)), rows = Math.max(1, Math.round((y1 - y0) / 0.95));
  const pw = (u1 - u0) / cols, ph = (y1 - y0) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const u = u0 + (i + 0.5) * pw, y = y0 + (j + 0.5) * ph, k = seed * 97 + i * 13 + j;
    const tone = new THREE.Color(0x56616a).multiplyScalar(0.92 + 0.14 * rnd(k, 1));
    f.box(d, u, y, 0.009, pw - 0.014, ph - 0.014, 0.012, tone, 'powder');
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      d.bolt(...f.at(u + a * (pw / 2 - 0.04), y + b * (ph / 2 - 0.04), 0.016), 0.006, 0x8d9497, ...f.n);
    }
    // Rain streaks from the lower rivets on some panels.
    if (rnd(k, 2) > 0.6) facePatch(d, streak((rnd(k, 3) > 0.5 ? 1 : -1) * (pw / 2 - 0.04), y - ph / 2 + 0.035, 0.02, 0.1 + 0.25 * rnd(k, 4)).map(([a, v]) => [a + u, v]),
      [ANNEX.x, ANNEX.z], f.n, f.half + 0.0156, 0x3c4349);
  }
}
function baggageAnnex(d) {
  const faces = [[-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]].map(annexFace);
  faces.forEach((f, fi) => {
    const L = f.len / 2, side = f.n[0] !== 0;
    // Precast plinth and the drip flashing over it.
    f.box(d, 0, 0.225, 0.02, f.len + (side ? 0.08 : 0), 0.45, 0.04, 0x6f716e, 'stone');
    f.box(d, 0, 0.47, 0.03, f.len + (side ? 0.11 : 0), 0.03, 0.05, 0x8c9396, 'metal');
    // A flashing under the coping and one aluminium angle on each corner.
    f.box(d, 0, ANNEX.top - 0.01, 0.025, f.len, 0.03, 0.03, 0x2a2f33, 'metal');
    for (const e of [-1, 1]) f.box(d, e * (L - 0.03), (0.475 + ANNEX.top) / 2, 0.02, 0.06, ANNEX.top - 0.525, 0.04, 0x9aa1a5, 'metal');
    if (side) {
      // Fins shade two glazed bays flanking a solid panel.
      cladPanels(d, f, -L + 0.03, L - 0.03, 0.5, 0.95, fi * 5);
      cladPanels(d, f, -L + 0.03, L - 0.03, 3.55, ANNEX.top - 0.03, fi * 5 + 1);
      cladPanels(d, f, -1.93, 1.93, 0.95, 3.55, fi * 5 + 2);
      for (const e of [-1, 1]) {
        cladPanels(d, f, e > 0 ? 3.45 : -L + 0.03, e > 0 ? L - 0.03 : -3.45, 0.95, 3.55, fi * 5 + 3 + (e > 0));
        const c = e * 2.69, w = 1.52;
        // Dark glass in two lights with a transom, set in an aluminium frame,
        // a pressed sill flashing and a head flashing.
        const [gx, , gz] = f.at(c, 2.25, 0.004);
        rainPanes.bays.push(new THREE.BoxGeometry(f.n[0] ? 0.008 : w, 2.6, f.n[0] ? w : 0.008).translate(gx, 2.25, gz).toNonIndexed());
        for (const y of [0.97, 2.25, 3.53]) f.box(d, c, y, 0.02, w + 0.05, 0.05, 0.04, 0x9aa1a5, 'metal');
        for (const du of [-w / 2, 0, w / 2]) for (const y of [1.61, 2.89]) {
          f.box(d, c + du, y, 0.02, 0.05, 1.23, 0.04, 0x9aa1a5, 'metal');
        }
        f.box(d, c, 0.93, 0.035, w + 0.1, 0.025, 0.07, 0x8c9396, 'metal');
        f.box(d, c, 3.57, 0.03, w + 0.06, 0.02, 0.06, 0x8c9396, 'metal');
        // A dim baggage hall behind the glass: the ceiling line and the top
        // of a belt, seen through the lower light.
        f.box(d, c, 3.3, 0.009, w - 0.1, 0.02, 0.002, new THREE.Color(0xfff0d8).multiplyScalar(0.6), 'light');
      }
      return;
    }
    // Ends: cladding beside and above the shutter frame.
    for (const e of [-1, 1]) cladPanels(d, f, e > 0 ? 2.28 : -L + 0.03, e > 0 ? L - 0.03 : -2.28, 0.5, 3.585, fi * 5 + (e > 0));
    cladPanels(d, f, -L + 0.03, L - 0.03, 3.585, ANNEX.top - 0.03, fi * 5 + 2);
    // Shutter: one sheet bent into 77 mm curved laths, so the joints read
    // through the shading rather than as hairline gaps that shimmer at a
    // distance. Then a bottom rail with its seal and a locking box.
    const y0 = 0.37, y1 = 3.3, sh = y1 - y0, nl = Math.round(sh / 0.077), pitch = sh / nl;
    // Galvanised grey, each lath a shade apart: road grime splashed up the
    // bottom laths, soot under the box, rust run up from the bottom rail.
    // Columns only where the rust runs: its edges and middle.
    const rust = [[-1.62, 0.7], [-0.55, 0.4], [0.38, 0.9], [1.71, 0.55]].map(([u, k]) => [u + (fi % 2) * 0.17, k]);
    const cols = [-2.145, ...rust.flatMap(([u]) => [u - 0.12, u, u + 0.12]), 2.145];
    const lath = new THREE.PlaneGeometry(4.29, sh, cols.length - 1, nl * 6), lp = lath.attributes.position, lc = [];
    for (let i = 0; i < lp.count; i++) {
      lp.setX(i, cols[i % cols.length]);
      const u = lp.getX(i), h = lp.getY(i) + sh / 2, t = ((h / pitch) % 1 + 1) % 1;
      lp.setZ(i, 0.009 * Math.sin(Math.PI * t) ** 0.6 - 0.003);
      let g = (0.84 + 0.16 * rnd(fi * 57 + Math.floor(h / pitch), 7)) * (1 - 0.42 * Math.max(0, 1 - h / 0.7) ** 1.5);
      g *= 1 - 0.2 * Math.max(0, 1 - (sh - h) / 0.35);
      let r = 0;
      for (const [ru, k] of rust) r = Math.max(r, k * Math.max(0, 1 - Math.abs(u - ru) / 0.12) * Math.max(0, 1 - h / (0.4 + k)));
      lc.push(g * (1 - 0.25 * r), g * (1 - 0.55 * r), g * (1 - 0.7 * r));
    }
    lath.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
    lath.computeVertexNormals();
    const [lx, , lz] = f.at(0, 0, 0.13);
    d.add(lath.rotateY(Math.atan2(f.n[0], f.n[2])).translate(lx, (y0 + y1) / 2, lz), 0x7c8286, 'powder');
    f.box(d, 0, y0 - 0.02, 0.14, 4.3, 0.05, 0.04, 0x5b6166, 'metal');
    f.box(d, 0, y0 - 0.05, 0.145, 4.28, 0.015, 0.03, 0x151617, 'rubber');
    f.box(d, 0.9, 0.62, 0.15, 0.16, 0.18, 0.04, 0x3a3f42, 'metal', 0.01);
    d.rod(f.at(0.9, 0.62, 0.17), f.at(0.9, 0.62, 0.185), 0.022, 0xb9c0c3, 'stainless', 10);
    // Entrance canopy: a flat steel deck on two tie rods, an aluminium
    // fascia with its gutter, a soffit with three downlights. The forecourt
    // end projects 1.5 m, the quay end 1.1 m.
    const D = fi === 2 ? 1.5 : 1.1, w = 4.84;
    f.box(d, 0, 3.69, (D - 0.06) / 2, w, 0.12, D - 0.06, 0xc9ccce, 'powder');
    f.box(d, 0, 3.72, D - 0.03, w + 0.06, 0.24, 0.06, 0x8f979b, 'metal');
    for (const e of [-1, 1]) f.box(d, e * (w / 2 + 0.01), 3.72, (D - 0.06) / 2, 0.04, 0.24, D - 0.06, 0x8f979b, 'metal');
    f.box(d, 0, 3.594, D - 0.03, w + 0.072, 0.012, 0.07, 0x5b6166, 'metal');
    f.box(d, 0, 3.86, 0.02, w, 0.06, 0.04, 0x8c9396, 'metal');
    for (const e of [-1, 1]) {
      d.rod(f.at(e * 2.1, 3.84, D - 0.1), f.at(e * 2.1, 4.3, 0.02), 0.018, 0xb9c0c3, 'stainless', 8);
      f.box(d, e * 2.1, 4.3, 0.012, 0.12, 0.16, 0.024, 0x8c9396, 'metal');
      // Amber beacons on the shutter jambs, under the canopy.
      d.rod(f.at(e * 2.212, 3.36, 0.24), f.at(e * 2.212, 3.48, 0.24), 0.055, new THREE.Color(0xffa21a).multiplyScalar(1.1), 'light', 10);
      d.rod(f.at(e * 2.212, 3.48, 0.24), f.at(e * 2.212, 3.52, 0.24), 0.06, 0x2a2d30, 'metal', 10);
    }
    for (const u of [-1.6, 0, 1.6]) {
      const [x, , z] = f.at(u, 3.625, D * 0.55);
      d.add(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 14).translate(x, 3.623, z), new THREE.Color(0xffe2b8).multiplyScalar(3.2), 'light');
      d.add(new THREE.CylinderGeometry(0.095, 0.095, 0.01, 14).translate(x, 3.628, z), 0xb9c0c3, 'stainless');
    }
    // The name board stands on the fascia (tideway.js puts it 5 cm behind
    // the front, so the canopy does not hide it from the paving): a closed
    // tray behind the face, two posts off the deck and a stay to each.
    const sb = D - 0.05;
    f.box(d, 0, 4.12, sb - 0.06, 2.0, 0.5, 0.03, 0x23272a, 'metal');
    for (const du of [-0.7, 0.7]) {
      d.rod(f.at(du, 3.75, sb - 0.1), f.at(du, 4.33, sb - 0.1), 0.018, 0x8c9396, 'metal', 8);
      d.rod(f.at(du, 4.2, sb - 0.1), f.at(du, 3.75, sb - 0.55), 0.012, 0x8c9396, 'metal', 6);
    }
    // Rain runs off the canopy's front edge, outer side first.
    const [ax, , az] = f.at(-w / 2, 3.6, D), [bx, , bz] = f.at(w / 2, 3.6, D);
    (d.level.dripLines ??= []).push([ax, az, bx, bz, 3.6]);
  });
}

const lit = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
// Sheffield stands on the promenade. No invisible wall between the open hoops.
export function bikeStands(d) {
  const zA = -10.45, zB = -11.2, steel = 0x9aa1a5;
  for (const x of [11.3, 12.1]) {
    const pts = [[x, 0, zA], [x, 0.68, zA], [x, 0.78, zA - 0.1], [x, 0.8, zA - 0.375], [x, 0.78, zB + 0.1], [x, 0.68, zB], [x, 0, zB]];
    d.pipe(pts, 0.024, steel, 'stainless', 8, 24);
    for (const z of [zA, zB]) d.rod([x, 0, z], [x, 0.012, z], 0.04, 0x6c7377, 'metal', 10);
  }
  // Build around the contact patch before leaning against the nearer hoop.
  // Only the bike moves. The shackle hangs vertically over both tubes.
  const bike = new DetailLayer();
  commuter(bike);
  const lean = new THREE.Matrix4().makeRotationZ(.102).setPosition(11.42,0,-10.62);
  for (const [kind,parts] of bike.batches) for (const {geometry,tint} of parts)
    d.add(geometry.applyMatrix4(lean),tint,kind);
  const u = -11.04;
  d.pipe([[11.398,.826,u],[11.264,.826,u],[11.228,.807,u],
    [11.228,.745,u],[11.264,.724,u],[11.398,.724,u]],.0065,0x383938,'metal',8,24);
  d.rod([11.396,.702,u],[11.396,.848,u],.015,0xc18c27,'enamel',12);
  for (const h of [.703,.842]) d.rod([11.396,h,u],[11.396,h+.006,u],.0155,0x282a29,'rubber');
}

// 700 × 28 commuter with a 1.04 m wheelbase. All dimensions in metres.
function commuter(d) {
  const x = 0, rear = 0, front = -1.04, y = .339;
  const rubber = 0x191b1d, frame = 0x2b5367, alloy = 0xa1a6a5, iron = 0x454744;
  const tube = (a,b,r,c=frame,m='enamel') => d.rod(a,b,r,c,m,8);
  const cross = (a,b,y,z,r,c=alloy) => d.rod([x+a,y,z],[x+b,y,z],r,c,'metal',12);
  const ring = (cx,cy,cz,r,t,c,k='metal') => d.add(new THREE.TorusGeometry(r,t,8,r>.3?64:40)
    .rotateY(Math.PI / 2).translate(cx,cy,cz),c,k);
  for (const z of [rear, front]) {
    ring(x,y,z,.325,.014,rubber,'rubber');
    // Extruded double-wall rim, narrow inner bed and flat pad tracks.
    const rim = [[.29,-.006],[.291,-.007],[.300,-.0105],[.311,-.0105],
      [.312,-.009],[.312,.009],[.311,.0105],[.300,.0105],[.291,.007],[.29,.006],[.29,-.006]];
    d.add(new THREE.LatheGeometry(rim.map(([r,a])=>new THREE.Vector2(r,a)),64)
      .rotateZ(Math.PI/2).translate(x,y,z),alloy,'metal');
    cross(-.057,.057,y,z,.009);
    cross(-.031,.031,y,z,.015,iron);
    for (const s of sides) cross(s*.028,s*.032,y,z,.024);
    // Each spoke runs from a hub flange to the inner rim, with tangential lacing.
    for (let k=0; k<32; k++) {
      const a = k*Math.PI/16, b = a+(k&2 ? 1 : -1)*1.06;
      d.rod([x+(k&1 ? .030 : -.030),y+.021*Math.sin(b),z+.021*Math.cos(b)],
        [x,y+.292*Math.sin(a),z+.292*Math.cos(a)],.001,0xa8aca9,'wire',4);
    }
  }

  const crankZ = rear-.429, crankY = .273, bb = [x,crankY,crankZ];
  const seat = [x,.807,rear-.263], crown = [x,.727,front+.117], head = [x,.856,front+.155];
  tube(bb,seat,.0143);
  tube(bb,crown,.016);
  tube(seat,[x,.83,front+.147],.014);
  tube(crown,head,.017);
  cross(-.038,.038,crankY,crankZ,.021,iron);
  cross(-.047,.047,.718,crown[2]-.003,.016,frame);
  for (const s of sides) {
    const hub = [x+s*.054,y,rear], blade = [x+s*.041,.705,front+.11];
    // The paired stays go around the tire and only converge beyond its tread.
    d.pipe([hub,[x+s*.034,.288,rear-.321],[x+s*.023,crankY,crankZ]],.009,frame,'enamel',6,6);
    d.pipe([hub,[x+s*.030,.705,rear-.205],seat],.007,frame,'enamel',6,8);
    d.pipe([[x+s*.048,y,front],[x+s*.045,.426,front+.042],blade,
      [x+s*.036,.72,crown[2]]],.011,frame,'enamel',8,8);
    cross(s*.053,s*.063,y,rear,.011);
    cross(s*.05,s*.059,y,front,.011);
  }

  // The right-hand 44/17 drivetrain clears the right chainstay.
  const chainX = x+.048;
  for (const [cy,cz,r] of [[crankY,crankZ,.089],[y,rear,.034]]) ring(chainX,cy,cz,r,.004,iron);
  for (let i=0; i<5; ++i) {
    const a = 2*Math.PI*i/5;
    tube([chainX,crankY,crankZ],[chainX,crankY+.089*Math.sin(a),crankZ+.089*Math.cos(a)],.006,alloy,'metal');
  }
  for (const s of sides) {
    // With the pedal down and aft on the left, the stand remains clear.
    const cy = crankY+s*.136, cz = crankZ-s*.102, armX = x+s*.071;
    cross(s*.036,s*.075,crankY,crankZ,.014);
    tube([armX,crankY,crankZ],[armX,cy,cz],.012,steel,'metal');
    cross(s*.069,s*.162,cy,cz,.007,iron);
    // Open flats. Amber reflectors sit between the teeth on each edge.
    for (const sign of sides) {
      const edge = cz+sign*.036;
      d.box(x+s*.125,cy,edge,.085,.016,.009,0x2d2c2b,'metal',.002);
      d.box(x+s*.125,cy,edge+sign*.005,.061,.008,.0025,0xb1671d,'laminate');
      d.box(x+s*.125+sign*.038,cy,cz,.009,.015,.069,iron,'metal',.002);
      for (const t of [-.03,-.01,.01,.03])
        d.rod([x+s*.125+t,cy-.010,edge],[x+s*.125+t,cy+.010,edge],.0018,alloy,'metal',5);
    }
    const slope = (y-crankY+s*(.034-.089)) / (rear-crankZ);
    const point = (py,pz,r) => [chainX,py+s*r,pz-s*r*slope];
    tube(point(crankY,crankZ,.089),point(y,rear,.034),.003,0x333333,'metal');
  }
  tube([x,.8,rear-.265],[x,.924,rear-.227],.013,alloy,'metal');
  saddle(d,x,rear);
  // A bridge brazed between the seatstays carries the rear brake bolt.
  cross(-.032,.032,.698,rear-.201,.0075,frame);
  const barZ = front+.099;
  tube(head,[x,.976,front+.19],.0119,steel,'metal');
  tube([x,.973,front+.19],[x,.989,barZ],.0145,iron,'metal');
  cross(-.183,.183,.989,barZ,.0111);
  for (const s of sides) {
    const grip = [x+s*.287,.997,barZ+.036];
    tube([x+s*.166,.989,barZ],grip,.016,rubber,'rubber');
    tube([x+s*.156,.989,barZ],[x+s*.166,.976,barZ-.044],.008,iron,'metal');
    tube([x+s*.166,.976,barZ-.044],[x+s*.241,.968,barZ-.033],.005,iron,'metal');
    const end = caliper(d,s<0 ? front : rear,s);
    const lever = [x+s*.16,.979,barZ-.039];
    const hose = (path,steps) => d.pipe(path,.0024,rubber,'rubber',5,steps);
    if (s<0) {
      hose([lever,[x-.079,.95,barZ-.118],[x-.03,.859,front-.025],
        [end[0],end[1]+.036,end[2]],end],17);
    } else {
      // Split the runs at the ferrules. One long spline bows across
      // the head tube and lets the housing leave its guides.
      const clips = [-.809,-.355].map(z=>{
        const cy = .807+(.83-.807)*(z-seat[2])/(front+.147-seat[2]);
        d.box(x+.0135,cy-.010,z,.012,.011,.014,frame,'enamel');
        tube([x+.017,cy-.012,z-.008],[x+.017,cy-.012,z+.008],.0043,alloy,'metal');
        return [x+.017,cy-.012,z];
      });
      hose([lever,[x+.091,.922,barZ-.105],[x+.045,.836,front+.011],
        [x+.029,.816,front+.16],clips[0]],16);
      tube(...clips,.0024,rubber,'rubber');
      hose([clips[1],[x+.024,.794,-.284],[end[0],end[1]+.04,end[2]-.015],end],10);
    }
  }
}

// Revolve each caliper's local up axis from the wheel centre to the
// bridge. Pads follow the tangent of the braking track, clear of the tyre.
function caliper(d,z,side) {
  const angle = side<0 ? .286 : -.51, c = Math.cos(angle), s = Math.sin(angle);
  const p = (x,r,out=.036) => [x, .339 + c*r - s*out*side, z+s*r+c*out*side];
  const metal = 0x686a68, silver = 0xb4b8b7;
  const pivot = p(0,.367);
  d.rod(p(0,.404,0),p(0,.367,.03),.007,metal,'metal',8);
  d.rod(p(0,.367,.024),p(0,.367,.049),.0075,silver,'metal',8);
  for (const a of sides) {
    const pad = p(a*.0155,.303);
    d.box(...pad,.008,.009,.044,0x232424,'rubber',.001,0,angle);
    d.rod(p(a*.018,.303),p(a*.035,.303),.0047,silver,'metal',6);
    const reach = a<0 ? .030 : .042;
    d.pipe([p(a*.028,.301),p(a*.028,.342,reach),p(a*.015,.363,reach),
      pivot,p(-a*.034,a===side?.349:.385)],.0054,metal,'metal',7,11);
  }
  // Barrel, exposed inner cable and pinch bolt. Route the housing
  // to the centre of the ferrule on the lever side.
  const top = p(side*.034,.398);
  d.rod(p(side*.034,.38),top,.0045,silver,'metal',7);
  d.rod(p(side*.034,.38),p(side*.034,.336),.0008,silver,'metal',4);
  d.rod(p(side*.034,.349,.03),p(side*.034,.349,.043),.004,silver,'metal',6);
  return top;
}

// Closed 265 × 143 mm cover with a relieved centre, a narrow nose and
// rolled lower edges. Sections from front to back in millimetres.
function saddle(d,x,rear) {
  const sections = [
    [-375,6,954,945],[-371,14,959,940],[-362,19,962,937],
    [-327,22,963,935],[-283,25,961,934],[-251,32,960,932],
    [-218,51,962,931],[-193,68,965,933],[-173,71.5,967,936],
    [-149,69,970,939],[-126,60,974,945],[-114,42,974,949],[-110,18,971,956],
  ];
  const vertices = [], indices = [], n = 24;
  for (const [z,width,hi,lo] of sections) {
    const start = vertices.length/3;
    for (let j=0;j<n;j++) {
      const a=2*Math.PI*j/n, v=Math.sin(a), u=Math.cos(a);
      const relief=v>0 ? Math.exp(-u*u*9) * width*.095 : 0;
      const rise=Math.sign(v)*Math.pow(Math.abs(v),.68);
      vertices.push(x+u*width*.001,((hi+lo+(hi-lo)*rise)/2-relief)*.001,rear+z*.001);
      const i=start+j, k=start+(j+1)%n;
      if (start) indices.push(i-n,k-n,i, i,k-n,k);
    }
  }
  const end=vertices.length/3-n;
  for (let j=1;j<n-1;j++) indices.push(0,j+1,j,end,end+j,end+j+1);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  d.add(g,0x292925,'rubber');
  d.box(x,.917,rear-.227,.056,.013,.031,0x424340,'metal',.003);
  for (const sign of sides) {
    const p=(offset,y,z)=>[x+sign*offset,y,rear-z];
    d.pipe([p(.010,.944,.330),p(.019,.921,.299),p(.022,.917,.262),
      p(.022,.917,.208),p(.032,.925,.176),p(.039,.945,.157)],.0035,0x838785,'metal',7,14);
  }
}

// Grabline in ring coordinates, measured in metres from the centre of
// the shell. The upper length folds over the face. The two side bights
// sag at their bottom ends. All four lengths are 767 ± 1 mm.
function grabline() {
  const mirror=points=>points.map(([x,y,z])=>[-x,y,z]);
  const bow=points=>[...points,...mirror(points.slice(0,-1)).reverse()];
  // Enter each web loop tangent to the rim. The two ends start a
  // fraction above the combined thickness of the tape and weld.
  const end=(a,b,sign)=>[0,.012,.019].map(t=>{
    const r=Math.SQRT2*.265, angle=Math.atan2(b,a)+sign*t/r;
    return [(r+.054*t)*Math.cos(angle),(r+.054*t)*Math.sin(angle),0];
  });
  const top=bow([...end(1,1,1),[.239,.293,.011],[.226,.287,.035],[.207,.253,.060],
    [.174,.196,.069],[.106,.1497,.072],[.053,.1163,.064],[0,.1124,.059]]);
  const side=[...end(1,1,-1),[.3403,.199,.006],[.4009,.093,.008],[.4129,-.067,.013],
    [.4099,-.204,.017],[.3819,-.29,.022],[.355,-.297,.018],[.33,-.276,.009],
    [.318,-.253,.004],[.298,-.243,.002],...end(1,-1,1).reverse()];
  const bottom=bow([...end(1,-1,-1),[.239,-.303,.008],[.229,-.349,.013],[.171,-.433,.027],
    [.081,-.4807,.028],[0,-.4907,.026]]);
  return [top,side,bottom,mirror(side)];
}

// A 20 mm return of 1.5 mm webbing, folded over the 10 mm line and
// anchored on both sides of it. The axis of the opening is tangential.
function keeper(angle,local,s) {
  const inner=.0064, outer=.0079, foot=-.0084;
  const path=new THREE.Shape();
  path.moveTo(outer,foot);
  path.lineTo(outer,0);
  path.absarc(0,0,outer,0,Math.PI,false);
  path.lineTo(-outer,foot);
  path.lineTo(-inner,foot);
  path.lineTo(-inner,0);
  path.absarc(0,0,inner,Math.PI,0,true);
  path.lineTo(inner,foot);
  path.closePath();
  const g=new THREE.ExtrudeGeometry(path,{depth:.020,curveSegments:6,bevelEnabled:false});
  const a=Math.cos(angle),b=Math.sin(angle);
  const frame=new THREE.Matrix4().makeBasis(new THREE.Vector3(0,0,1),
    new THREE.Vector3(a,b,0),new THREE.Vector3(-b,a,0));
  const r=Math.SQRT2*.265;
  return g.translate(0,0,-.010).applyMatrix4(frame).rotateY(s*Math.PI/2)
    .translate(...local([a*r,b*r,0]));
}

// Keep a single skin under the tape. Concentrate a few rows on the
// outside parting line of the two half shells. A full circular wire
// here would read as a second rope in profile.
function buoyShell(r, len, band) {
  const steps=band?6:30, rows=32, tau=Math.PI*2;
  const g=new THREE.TorusGeometry(r,.063,rows,steps,len);
  const {position,normal}=g.attributes, colors=[], n=new THREE.Vector3();
  const lip=[0,.012,.023], slope=[0,.24,.09], bead=[.00032,.00016,0];
  const hem=.0014/r;
  for(let j=0;j<=rows;j++){
    const edge=Math.min(j,rows-j), sign=j<=rows/2?1:-1;
    const v=edge<3?sign*lip[edge]:.071+(tau-.142)*(j-3)/(rows-6);
    const a=edge<3?sign*slope[edge]:v;
    const height=bead[edge]||0;
    for(let i=0;i<=steps;i++){
      const k=j*(steps+1)+i;
      const raised=band && i>0 && i<steps;
      const u=raised?hem+(len-2*hem)*(i-1)/(steps-2):len*i/steps;
      const d=raised ? .00036 : 0, h=r+(.063+d)*Math.cos(v)+height;
      const x=Math.cos(u), y=Math.sin(u);
      position.setXYZ(k,h*x,h*y,(.056+d)*Math.sin(v));
      n.set(x*Math.cos(a),y*Math.cos(a),.063/.056*Math.sin(a));
      if(band && (i===1 || i===steps-1)){
        const tilt=i===1 ? .16 : -.16;
        n.x+=tilt*y; n.y-=tilt*x;
      }
      n.normalize();
      normal.setXYZ(k,n.x,n.y,n.z);
      const seam=edge===2 ? .895 : 1, folded=band && !raised ? .72 : 1;
      const f=seam*folded;
      colors.push(f,f,f);
    }
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return g;
}

// A 738 mm throw ring at each end of the walk. Each tape edge meets
// the adjacent shell even at the fine parting line.
export function lifebuoys(d) {
  const z=-21.8, y=1.27, r=.306, tape=.051/r, quarter=Math.PI/2;
  const steel=0x929b9f, white=0xdad9cc;
  for (const s of sides) {
    const x=8.9*s, out=u=>x+s*u;
    const local=([a,b,c])=>[out(.337+c),y+b,z-s*a];
    const arc=(a,len,tint,band=false)=>d.add(buoyShell(r,len,band)
      .rotateZ(a).rotateY(s*quarter)
      .translate(...local([0,0,0])),tint,'powder');
    for(let i=0;i<4;i++) {
      const angle=(i+.5)*quarter;
      arc(angle-tape/2,tape,white,true);
      arc(angle+tape/2,quarter-tape,0xcd491e);
      d.add(keeper(angle,local,s),white,'powder');
    }
    // Three strands, a groove every 27.5 mm and five samples per groove.
    // Darken the short length trapped against each folded keeper.
    const line=new THREE.Color(0xd0c3a9);
    for(const points of grabline()) laidRope(d,points.map(local),.005,
      (c,t,u)=>c.copy(line).multiplyScalar(.69+.31*THREE.MathUtils.smoothstep(Math.min(u,1-u),0,.06)),
      9,182);
    // Open 4 mm bracket. The top of the shelf meets the inner edge at
    // 1.513 m. Leave room for a hand to lift the buoy over the return.
    d.box(out(.254),1.44,z,.008,.215,.097,steel,'metal',.002);
    for(const h of [1.37,1.521]) d.bolt(out(.258),h,z,.008,0x70787d,s,0,0);
    d.box(out(.332),1.511,z,.151,.004,.074,steel,'metal');
    d.box(out(.406),1.533,z,.004,.046,.074,steel,'metal',.0015);
  }
}

// Recessed downlights in the deck soffit illuminate the terminal approach.
// The bay shutters borrow this light.
function arcadeLights(d) {
  const ys = 2.72, zDl = -17.85, down = Math.PI / 2;
  for (const x of [-7.875, -5.625, -2.75, -1.125, 1.125, 2.75, 5.625, 7.875]) {
    d.add(new THREE.RingGeometry(0.072, 0.095, 24).rotateX(down).translate(x, ys - 0.0016, zDl), 0xd9dcdc, 'powder');
    d.add(new THREE.RingGeometry(0.05, 0.072, 24).rotateX(down).translate(x, ys - 0.0013, zDl), 0x141618, 'metal');
    d.add(new THREE.CircleGeometry(0.05, 20).rotateX(down).translate(x, ys - 0.001, zDl), lit(0xfff0dc, 3.2), 'light');
    d.level.interiorLight(x, ys - 0.15, zDl, 0xfff0e0, 1.6, 4.2).userData.down = true;
  }
}

export function pierFittings(d, put) {
  lifebuoys(d);
  arcadeLights(d);
  bikeStands(d);
  baggageAnnex(d);
  for (const s of sides) for (const t of sides) corrugatedSheet(d, s * 6.19, 1.29, -18.2 + t * 0.233, 4.7, 2.33, t);
  quayDeck(d);
  let cab = 0;
  for (const [x, z, s] of [[21, -23.8, 1], [-21, -23.8, -1], [-22.15, -15.5, -1]]) controlCabinet(d, x, z, s, cab++);
  rainPaneMeshes(d.level);
  // The painted columns under the gantry and the larger quay pylons.
  let seed = 0;
  for (const x of [-8.9, -3.48, 3.48, 8.9]) for (const z of [-21.8, -18.2]) columnWear(d, [x, z], [0.25, 0.25], 2.72, 1.877, seed++);
  for (const s of sides) columnWear(d, [s * 2, -20 - s], [0.57, 0.7], 2.67, 1.843, seed++);
  // The seaward windbreak and its fittings are gone: the quay railing in
  // TidewayHarbour stands on the cope instead.
  for (const s of sides) for (const t of sides) stairs(d, put, s, t);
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
      // Stainless splash guards either side of the gate hall entrances. The lobby
      // side stays clean. Sea spray reaches the platform face.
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
          for (const h of [0.794, 2.996]) d.add(new THREE.CircleGeometry(0.023, 6)
            .rotateY(s*Math.PI/2).translate(wall+s*0.038, h, corner), zinc, 'metal');
        }
        // A shared lip, light diffuser and the contactless ticket pictogram.
        d.box(wall+s*0.068, 3.751, centre, 0.198, 0.069, w+0.204, dark);
        d.box(wall+s*0.096, 3.713, centre, 0.124, 0.024, w-0.04, ivory, 'light');
        const reader=33.25*s, u=centre+k*(w/2+0.799);
        d.box(reader+s*.027, 1.079, u, .057, .236, .156, steel, 'metal', .01);
        d.box(reader+s*.059, 1.079, u, .022, .224, .146, dark, 'rubber', .009);
        put('tap', reader+s*.0715, 1.101, u, .090, .090, s*Math.PI/2);
        d.box(reader+s*.070, 1.006, u, .005, .005, .064, 0x75ccac, 'light');
        d.box(reader+s*.009, .505, u, .023, .965, .032, steel, 'metal');
      }
    }
    for (const u of platformPosts) {
      d.box(u, 0.474, 10.278*s, 0.578, 0.924, 0.039, steel, 'metal');
      put('spray', u, 0.474, 10.302*s, 0.565, 0.912, face(s), {mirror:u<0});
    }
  }
}

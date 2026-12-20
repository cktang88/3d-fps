import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { WIPER } from './TidewayDetail.js';
import { rainGlass } from '../../render/RainGlass.js';
import { addShadowProxy } from '../../render/Lod.js';
import { CONTACT_WIRE, STREET_NEAR } from './TidewayStreet.js';
import { strokeMesh } from './TidewayLettering.js';

// Two stopped articulated low-floor streetcars. The 15.1 m body length
// takes its cue from the Pragoimex VarioLF. Here both ends have cabs,
// the floor stays 0.30 m above the rail throughout, and there are three
// 1.3 m double doors per side. Passengers can board through the open
// doors. The seats and cab bulkheads give cover, and the windows are open
// to sight and fire but too shallow to climb through.
export const TRAM = {
  z: 21.5, half: 7.55, width: 2.5, floor: 0.3, sill: 1.15, transom: 2.05, head: 2.5,
  doorTop: 2.41, ceiling: 2.62, roof: 3.06, cab: 6.05, doors: [-5.3, 0, 5.3], door: 1.3,
};
// Carriage bays between the doors, as car-local [start, end] along the body.
const BAYS = [[-4.65, -0.65], [0.65, 4.65]];
const sides = [-1, 1], halfPi = Math.PI / 2;

// ---- Body form ----
// The visible body is sculpted from its cross-section: vertical below the
// waist, leaning in 3.5 degrees above it, a 0.2 m cantrail radius and a 4 m
// roof crown. The skirt stops 0.12 m above the rail with a 50 mm turn-under,
// leaving a shadow gap over the track.
// Each cab front is lofted from plan curves: a shallow bow with 0.3 m corner
// radii, a windscreen raked 12 degrees that wraps round 0.3 m corners, and
// a brow that domes down from the crown.
const HW = TRAM.width / 2, LEAN = Math.tan(3.5 * Math.PI / 180), WAIST = 1.1;
const FOOT = 0.12, TURN = 0.05, WALL = 0.06;
const RAKE = 12 * Math.PI / 180, RAKE_TAN = Math.tan(RAKE);
const PILLAR = 7.12, NOSE_TOP = 1.0, GLASS_TOP = 2.89;
// Bogies sit under the outer seat bays: 0.54 m resilient wheels on a
// 1.05 m wheelbase, one under each seat, behind fairings with an arch
// over each wheel.
const BOGIES = [-3.7, 3.7], AXLE = 0.525, WHEEL = 0.255, ARCH = 0.29, FAIR = 0.88, FAIR_TOP = 0.8;
// Articulations: rubber bellows 0.34 m wide split the body into three
// modules, at the middle of each seat bay between the facing seat pairs.
const JOINTS = [-2.6, 2.6], JOINT = 0.17, FLANGE = 0.022;
// Air-conditioning units on the end modules, clear of the bellows.
const HVAC = [-3.85, 3.85];
// Spans [a, b] with the bellows (and `pad` either side) cut out.
function skipJoints(spans, pad = 0) {
  let out = spans;
  for (const j of JOINTS) {
    const a = j - JOINT - pad, b = j + JOINT + pad;
    out = out.flatMap(([p, q]) => (q <= a || p >= b) ? [[p, q]] : [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([m, n]) => n - m > 0.02));
  }
  return out;
}
// Window piers that carry a vertical panel joint in the lower side.
const GROOVES = [-6.0, -4.6, -0.7, 0.7, 4.6, 6.0];
// Centre-line profile of the nose below the windscreen: the skirt, a bumper
// swelling 5 cm at 0.48 m and the lamp band.
const NOSE = [[FOOT, 7.42], [0.14, 7.465], [0.165, 7.487], [0.2, 7.495], [0.26, 7.5], [0.31, 7.515],
  [0.36, 7.535], [0.42, 7.548], [0.48, 7.552], [0.54, 7.545], [0.58, 7.53], [0.62, 7.512],
  [0.66, 7.505], [0.8, 7.503], [0.9, 7.501], [NOSE_TOP, 7.499]];

const maroon = 0x8e1527, ivory = 0xe6e2d6, roofGrey = 0xa7adb0, skirt = 0x2a2d31;
const black = 0x0b0e11, rubber = 0x15181b, steel = 0x7d8a90, chrome = 0xb7c4c9;
const pinstripe = 0xff4d86, seatBlue = 0x2c3f66, shell = 0x9aa0a4, panel = 0xd8dbd7;
const ceilingWhite = 0xe2e3de, floorGrey = 0x34393e, yellow = 0xf0bd2c;
const frame = 0x1b1f23, lining = 0xc6c9c3, dirt = 0x3b2c24, alu = 0xa9b2b6, darkGrey = 0x2e3338;

const sideAt = y => y <= WAIST ? HW : HW - (y - WAIST) * LEAN;
const pillarAt = y => PILLAR - Math.max(0, y - TRAM.sill) * RAKE_TAN;

// Cantrail arc tangent to the leaning side and to the crown, solved once.
const ROOF = (() => {
  const rc = 0.2, Rr = 4, phi = Math.atan(LEAN);
  const n = [Math.cos(phi), Math.sin(phi)], dir = [-Math.sin(phi), Math.cos(phi)];
  const cc = [0, TRAM.roof - Rr];
  const A = [HW - n[0] * rc - cc[0], WAIST - n[1] * rc - cc[1]];
  const ad = A[0] * dir[0] + A[1] * dir[1];
  const s = -ad + Math.sqrt(ad * ad - (A[0] ** 2 + A[1] ** 2) + (Rr - rc) ** 2);
  const ca = [HW + dir[0] * s - n[0] * rc, WAIST + dir[1] * s - n[1] * rc];
  const beta = Math.atan2(ca[1] - cc[1], ca[0] - cc[0]);
  // Half contour (v, y) from the cantrail tangent over to the crown.
  const pts = [];
  for (let i = 0; i <= 6; i++) { const a = phi + (beta - phi) * i / 6; pts.push([ca[0] + rc * Math.cos(a), ca[1] + rc * Math.sin(a)]); }
  for (let i = 1; i <= 8; i++) { const a = beta + (halfPi - beta) * i / 8; pts.push([cc[0] + Rr * Math.cos(a), cc[1] + Rr * Math.sin(a)]); }
  pts[pts.length - 1] = [0, TRAM.roof];
  return { pts, top: pts[0][1], crown: pts[6][1], rc, Rr, ca, cc };
})();

// Half-width of the body at height y, from the skirt foot to the crown.
function halfWidth(y) {
  if (y < FOOT + TURN) return HW - TURN + Math.sqrt(Math.max(0, TURN ** 2 - (FOOT + TURN - y) ** 2));
  if (y <= ROOF.top) return sideAt(y);
  if (y <= ROOF.crown) return ROOF.ca[0] + Math.sqrt(Math.max(0, ROOF.rc ** 2 - (y - ROOF.ca[1]) ** 2));
  return Math.sqrt(Math.max(0, ROOF.Rr ** 2 - (y - ROOF.cc[1]) ** 2));
}

// Monotone cubic through [y, u] pairs.
function spline(pts, y) {
  let i = 0;
  while (i < pts.length - 2 && y > pts[i + 1][0]) i++;
  const slope = j => { const p = pts[Math.max(0, j - 1)], q = pts[Math.min(pts.length - 1, j + 1)]; return (q[1] - p[1]) / (q[0] - p[0]); };
  const [y0, a] = pts[i], [y1, b] = pts[i + 1], h = y1 - y0, s = Math.min(1, Math.max(0, (y - y0) / h));
  const m0 = slope(i) * h, m1 = slope(i + 1) * h;
  return (2 * s ** 3 - 3 * s * s + 1) * a + (s ** 3 - 2 * s * s + s) * m0 + (-2 * s ** 3 + 3 * s * s) * b + (s ** 3 - s * s) * m1;
}

// Front of the car on its centre line: nose, raked windscreen, then a
// quadratic brow that meets the crown at the pillar line.
function frontAt(y) {
  if (y <= NOSE_TOP) return spline(NOSE, y);
  const u0 = NOSE[NOSE.length - 1][1];
  if (y <= GLASS_TOP) return u0 - (y - NOSE_TOP) * RAKE_TAN;
  const a = u0 - (GLASS_TOP - NOSE_TOP) * RAKE_TAN, b = a - (TRAM.roof - GLASS_TOP) * RAKE_TAN, e = pillarAt(TRAM.roof);
  const s = 1 - Math.sqrt(Math.max(0, (TRAM.roof - y) / (TRAM.roof - GLASS_TOP)));
  return (1 - s) ** 2 * a + 2 * s * (1 - s) * b + s * s * e;
}

// Plan curve of the cab end at height y, as [u, v] from the side to the
// centre line: the side, a corner fillet, then the bow. The bumper carries a
// 4.5 m bow with 0.45 m corners; below the lamp band the nose tucks in 50 mm
// a side. The glass eases to a 12 m bow with 0.3 m corners, so it wraps
// into the sides while the wipers' flat sweep stays on the pane. Below the
// roof the side skin stops where the fillet starts, which may lie behind
// the A-pillar line; the brow keeps its fillet ahead of the pillar.
const FILLET = 12, BOW_STEPS = 10;
const bowAt = y => 4.5 + 7.5 * smooth(1.0, 1.25, y);
const cornerAt = y => 0.45 - 0.15 * smooth(0.62, 1.2, y);
const tuckAt = y => 0.05 * (1 - smooth(0.5, 0.62, y));
function planCurve(y) {
  const w = halfWidth(y), uf = frontAt(y), R = bowAt(y), pillar = pillarAt(y);
  let rc = Math.max(1e-4, Math.min(cornerAt(y), 0.92 * w));
  if (y >= ROOF.top) rc = Math.max(1e-4, Math.min(rc, 0.9 * (uf - pillar - w * w / (2 * R))));
  const bc = uf - R, fv = w - rc;
  const fu = bc + Math.sqrt(Math.max(0, (R - rc) ** 2 - fv * fv));
  const tb = Math.atan2(fv, fu - bc), uS = Math.min(pillar, fu);
  const half = [[uS, w]];
  for (let i = 0; i <= FILLET; i++) { const a = halfPi - (halfPi - tb) * i / FILLET; half.push([fu + rc * Math.cos(a), fv + rc * Math.sin(a)]); }
  for (let i = 1; i <= BOW_STEPS; i++) { const a = tb * (1 - i / BOW_STEPS); half.push([bc + R * Math.cos(a), R * Math.sin(a)]); }
  // The tuck narrows the plan towards the front without moving the seam.
  const tuck = tuckAt(y);
  if (tuck > 0) for (const p of half) p[1] -= tuck * smooth(uS, uS + 0.35, p[0]) * Math.min(1, p[1] / Math.max(1e-6, w));
  return half;
}
// Where the flat side skin meets the lofted nose.
const seamAt = y => planCurve(y)[0][0];
const planRow = y => { const h = planCurve(y); return [...h.map(([u, v]) => [u, -v]), ...h.slice(0, -1).reverse()]; };

// Position along the car of the cab surface at height y and offset v.
function noseU(y, v) {
  const h = planCurve(y), a = Math.abs(v);
  for (let i = h.length - 1; i > 0; i--) {
    const [u0, v0] = h[i], [u1, v1] = h[i - 1];
    if (a <= v1 + 1e-9) return u0 + (u1 - u0) * (a - v0) / Math.max(1e-9, v1 - v0);
  }
  return h[0][0];
}
// Outward normal of the cab surface u = f(y, v), for the +u end.
function noseNormal(y, v) {
  const e = 0.003;
  return new THREE.Vector3(1, -(noseU(y + e, v) - noseU(y - e, v)) / (2 * e),
    -(noseU(y, v + e) - noseU(y, v - e)) / (2 * e)).normalize();
}

// ---- Geometry kit ----
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tints = new Map();
const col = hex => { if (!tints.has(hex)) tints.set(hex, new THREE.Color(hex)); return tints.get(hex); };
const glow = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
// Road dirt darkens paint towards the rail.
const grime = (hex, y) => col(hex).clone().lerp(col(dirt), 0.55 * (1 - smooth(0.08, 0.62, y)));
const livery = (u, y, cy) => cy < 0.26 ? grime(skirt, y) : cy < WAIST ? grime(maroon, y)
  : cy < WAIST + 0.025 ? col(pinstripe) : cy < TRAM.head + 0.03 ? col(black) : col(ivory);

// Brake dust and road spray: brown within 0.35 m of each bogie fairing.
const brakeDust = new THREE.Color(0x5a4030);
function wear(base, u, y) {
  let k = 0;
  for (const ub of BOGIES) {
    const gap = Math.hypot(Math.max(0, Math.abs(Math.abs(u) - Math.abs(ub)) - FAIR), Math.max(0, y - FAIR_TOP));
    k = Math.max(k, 0.45 * (1 - smooth(0, 0.35, gap)) * (1 - 0.35 * smooth(0.25, 0.8, y)));
  }
  return k > 0 ? base.clone().lerp(brakeDust, k) : base;
}

// Road film: a brown haze over everything below 0.5 m, and brake and rail
// dust that browns the lowest 30 cm towards the skirt foot.
const roadFilm = new THREE.Color(0x5a4636), spray = new THREE.Color(0x4a3a2e).multiplyScalar(0.6);
const film = (base, y) => {
  const k = 0.3 * (1 - smooth(0.4, 0.55, y)), s = 0.5 * (1 - smooth(0.12, 0.42, y)) ** 1.2;
  let out = k > 0 ? base.clone().lerp(roadFilm, k) : base;
  if (s > 0) out = out.clone().lerp(spray, s);
  return out;
};

// An unlit tail lens: deep red moulding, six 1.5 mm Fresnel rings.
function ridgedLens(r) {
  const R = 0.85 * r, z = q => -0.006 - 0.0038 * (q / R) ** 2, out = [[0, z(0)]];
  for (let i = 0; i < 6; i++) {
    const a = R * i / 6, b = R * (i + 1) / 6;
    out.push([(a + b) / 2, z((a + b) / 2) + 0.0015], [b, z(b)]);
  }
  return out;
}
const lenses = new WeakMap();
function redLens(level) {
  if (!lenses.has(level)) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x6e1212, metalness: 0, roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.08 });
    m.name = 'tramTailLens';
    level.mats?.applyUnify?.(m, { grime: 0.03, wet: 0.3, rmin: 0.1, sat: 1, contact: 0.2, streaks: 0 });
    level.mats?.surfaceOf?.set(m, 'glass');
    lenses.set(level, m);
  }
  return lenses.get(level);
}

// Polished wheel tyres that catch the light under the skirts.
const tyres = new WeakMap();
function tyreSteel(level) {
  if (!tyres.has(level)) {
    const m = new THREE.MeshStandardMaterial({ color: 0xc9ced0, metalness: 1, roughness: 0.2 });
    m.name = 'tramTyre';
    level.mats?.applyUnify?.(m, { grime: 0.03, wet: 0.15, rmin: 0.16, sat: 1, contact: 0.3, streaks: 0 });
    level.mats?.surfaceOf?.set(m, 'metal');
    tyres.set(level, m);
  }
  return tyres.get(level);
}

// Clear float glass with a slight tint (F0 0.04). Reflection rises towards
// grazing angles, so at night the panes mirror the street lamps instead of
// reading as empty holes.
const panes = new WeakMap();
// Outside panes take the shared rain-on-glass layer (`rain`).
function paneGlass(level, tint, { env = 1.5, opacity = 0.25, rain = false } = {}) {
  if (!panes.has(level)) panes.set(level, new Map());
  const set = panes.get(level), key = `${tint}/${env}/${opacity}/${rain}`;
  // Seen from inside a lit saloon at night the outside panes act as dark
  // mirrors: the reflection of the car rises from about 0.04 head on to
  // 0.2 at 60 degrees and adds over the street, which shows dimmer. The
  // blend weights the pane's own light by its alpha, so the reflection is
  // divided back out to keep it at full strength.
  const night = rain ? `
        if (abs(cameraPosition.z - ${TRAM.z.toFixed(2)}) < 1.15 && abs(abs(cameraPosition.x) - 12.6) < 7.4 && cameraPosition.y > 0.2 && cameraPosition.y < 2.8) {
          float c = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
          float schlick = 0.04 + 0.96 * pow(1.0 - c, 5.0), mirror = 0.04 + 0.96 * pow(1.0 - c, 2.4);
          diffuseColor.a = max(diffuseColor.a, 0.5);
          outgoingLight += reflectedLight.indirectSpecular * (mirror / schlick / diffuseColor.a - 1.0);
        } else {
          // From the street the pane mirrors the street: the probe's, with
          // the near trams, shopfronts, canopy and lamp lenses traced over
          // it (TidewayStreet STREET_NEAR), under Fresnel with both faces
          // of the sheet (F0 0.08). Lamps and lit signs, far brighter than
          // the range holds, are lifted a little as on the windscreen, so
          // they show head on. Beads of rain show their rims.
          vec3 vv = normalize(-vViewPosition);
          float c = clamp(abs(dot(vv, normal)), 0.0, 1.0);
          float schlick = 0.04 + 0.96 * pow(1.0 - c, 5.0), F = 0.08 + 0.92 * pow(1.0 - c, 5.0);
          vec3 pw = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
          vec4 near = streetNear(pw, inverseTransformDirection(reflect(vv, normal), viewMatrix));
          vec3 env = mix(reflectedLight.indirectSpecular / schlick, near.rgb, near.a) + near.rgb * (1.0 - near.a);
          vec3 mirror = env * F + max(env - vec3(0.6), vec3(0.0)) * (0.04 + 0.4 * F);
          float rim = smoothstep(0.08, 0.45, length(normal - nonPerturbedNormal));
          diffuseColor.a = clamp(max(diffuseColor.a, 0.6 * F + 0.4 * diffuseColor.a) + rim * 0.12, 0.0, 0.95);
          outgoingLight += (mirror - reflectedLight.indirectSpecular + rim * vec3(0.03)) / diffuseColor.a;
        }` : '';
  if (!set.has(key)) {
    const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.03, metalness: 0, ior: 1.5, envMapIntensity: env,
      transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    m.name = 'tramPane';
    m.customProgramCacheKey = () => 'tram-pane' + (rain ? '-out2' : '');
    m.onBeforeCompile = shader => {
      if (rain) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>' + STREET_NEAR);
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float graze = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 4.0);
        diffuseColor.a = mix(diffuseColor.a, 0.9, graze);${night}
        #include <opaque_fragment>`);
    };
    level.mats?.surfaceOf?.set(m, 'glass');
    if (rain) rainGlass(m);
    set.set(key, m);
  }
  return set.get(key);
}
const SIDE_GLASS = 0x2f3a3c, SCREEN_GLASS = 0x3a4a44;
// Outside side lights mirror the street harder than the panes indoors.
const WET = { rain: true, env: 2.3 };

// The windscreen: laminated glass, so two air-glass faces each mirror 4%
// of the street head on, about 8% in all, rising to nearly all of it at
// grazing angles round the wrapped corners. The reflection lies over the
// dark cab at full strength, and transmission falls as it rises. Street
// lamps and lit signs stand thousands of times brighter than the night
// around them, more than the scene's range holds, so whatever in the
// reflection is brighter than the lit street is lifted: the lamps and
// signs show as bright curved streaks while the sky stays dark. A few
// beads of rain sit on the glass between sweeps of the wipers, each a
// small lens that breaks the lamps into points.
const screens = new WeakMap();
function screenGlass(level) {
  if (!screens.has(level)) {
    const m = new THREE.MeshPhysicalMaterial({ color: SCREEN_GLASS, roughness: 0.02, metalness: 0, ior: 1.5, envMapIntensity: 1.6,
      transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
    m.name = 'tramScreen';
    m.customProgramCacheKey = () => 'tram-screen';
    m.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        {
          float c = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
          float schlick = 0.04 + 0.96 * pow(1.0 - c, 5.0), F = 0.08 + 0.92 * pow(1.0 - c, 5.0);
          vec3 env = reflectedLight.indirectSpecular / schlick;
          vec3 mirror = env * F + max(env - vec3(0.4), vec3(0.0)) * (0.4 + 1.2 * F);
          diffuseColor.a = clamp(max(diffuseColor.a, F), 0.0, 0.95);
          outgoingLight += mirror / diffuseColor.a - reflectedLight.indirectSpecular;
        }
        #include <opaque_fragment>`);
    };
    level.mats?.surfaceOf?.set(m, 'glass');
    rainGlass(m, { drops: 0.4, runs: 0 });
    screens.set(level, m);
  }
  return screens.get(level);
}

function surface(pos, idx, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(idx ?? Array.from({ length: pos.length / 3 }, (_, i) => i));
  g.computeVertexNormals();
  return g;
}

// Reverse the winding when most of the area faces away from `want`, a
// direction or a function of a triangle's centre and first vertex.
function face(g, want) {
  const p = g.attributes.position, ix = g.index.array;
  const a = V(), b = V(), c = V(), m = V();
  let score = 0;
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]);
    m.copy(a).add(b).add(c).divideScalar(3);
    b.sub(a); c.sub(a); b.cross(c);
    score += b.dot(typeof want === 'function' ? want(m, ix[i]) : want);
  }
  if (score < 0) {
    for (let i = 0; i < ix.length; i += 3) { const s = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = s; }
    g.index.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}

function flip(g) {
  const ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) { const s = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = s; }
  g.computeVertexNormals();
  return g;
}

function inflate(g, dist) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * dist, p.getY(i) + n.getY(i) * dist, p.getZ(i) + n.getZ(i) * dist);
  g.computeVertexNormals();
  return g;
}

// A quad grid through rows x cols points.
function grid(rows, cols, at, tip) {
  const pos = [], idx = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) pos.push(...at(i, j));
  for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, e = c + 1;
    idx.push(a, b, e, a, e, c);
  }
  // At the crown the entire last row converges to one point. Close
  // the strip with a fan instead of a row of zero-width quads.
  if (tip) {
    const end = rows * cols;
    pos.push(...tip);
    for (let i = end - cols; i < end - 1; i++) idx.push(i, i + 1, end);
  }
  return surface(pos, idx);
}

// Top faces only, [x, y, z, w, depth], for low ribs and slots seen from above.
function flats(list) {
  return tiles(list.map(([x, y, z, w, dz]) => [V(x, y, z), V(0, 1, 0), w, dz]));
}
// Flat rectangles [centre, normal, w, h], or squares of `size`; the width
// runs level, the height up the face (or along z when facing up).
function tiles(list, size) {
  const pos = [], idx = [], a = V(), b = V();
  for (const [p, n, w = size, h = size] of list) {
    if (Math.abs(n.y) > 0.9) { a.set(1, 0, 0); b.set(0, 0, 1); } else { a.set(0, 1, 0).cross(n).normalize(); b.crossVectors(n, a); }
    const base = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(p.x + a.x * i * w / 2 + b.x * j * h / 2, p.y + a.y * i * w / 2 + b.y * j * h / 2, p.z + a.z * i * w / 2 + b.z * j * h / 2);
    }
    // Wind each one to face along n.
    const up = V().crossVectors(a, b).dot(n) > 0;
    idx.push(...(up ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]));
  }
  return surface(pos, idx);
}

// A painted patch on the side skin over the grid us x ys, coloured per vertex.
function patch(c, t, lift, us, ys, colorAt, map = sideMap(c, t, lift)) {
  const pos = [], colors = [], idx = [], n = ys.length;
  for (const u of us) for (const y of ys) {
    pos.push(...map(u, y));
    const k = colorAt(u, y);
    colors.push(k.r, k.g, k.b);
  }
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < n; j++) {
    const a = i * n + j;
    idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
  }
  return face(surface(pos, idx, colors), V(0, 0, t));
}

// Add points along the long edges of a closed outline.
function resample(poly, step) {
  const out = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let j = 0; j < n; j++) out.push([p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n]);
  });
  return out;
}

// Slats of a grille: a front face and both cheeks per slat, open behind.
function louvres(xs, y0, y1, z, t, w = 0.018, depth = 0.006) {
  const pos = [], idx = [];
  for (const x of xs) {
    const k = pos.length / 3, zf = z - t * depth;
    for (const [px, pz] of [[x - w / 2, z], [x - w / 2, zf], [x + w / 2, zf], [x + w / 2, z]]) pos.push(px, y0, pz, px, y1, pz);
    for (let j = 0; j < 3; j++) { const a = k + 2 * j; idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  }
  return surface(pos, idx);
}

// Sweep a cross-section along a path. Each station is [point, across, out]
// and each profile point is [across, out] in metres. A shut profile faces
// away from its own centre, an open one along `towards`.
function sweep(path, profile, { loop = false, shut = false, towards = [0, 1] } = {}) {
  const pos = [], idx = [], m = profile.length, n = path.length;
  const mid = profile.reduce((s, [a, b]) => [s[0] + a / m, s[1] + b / m], [0, 0]);
  for (const [p, s, o] of path) for (const [a, b] of profile) {
    pos.push(p.x + s.x * a + o.x * b, p.y + s.y * a + o.y * b, p.z + s.z * a + o.z * b);
  }
  for (let i = 0; i < (loop ? n : n - 1); i++) for (let j = 0; j < (shut ? m : m - 1); j++) {
    const i2 = (i + 1) % n, j2 = (j + 1) % m;
    idx.push(i * m + j, i2 * m + j, i2 * m + j2, i * m + j, i2 * m + j2, i * m + j2);
  }
  const g = surface(pos, idx);
  return face(g, (c, vi) => {
    const [p, s, o] = path[Math.floor(vi / m)];
    if (shut) return c.clone().sub(p).addScaledVector(s, -mid[0]).addScaledVector(o, -mid[1]);
    return s.clone().multiplyScalar(towards[0]).addScaledVector(o, towards[1]);
  });
}

// Round the corners of a polygon; radii per corner or one for all.
function roundPoly(pts, radii, seg = 4) {
  const n = pts.length, out = [];
  const push = q => { const l = out[out.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-6) out.push(q); };
  for (let i = 0; i < n; i++) {
    const p = pts[i], r = Array.isArray(radii) ? radii[i] : radii;
    if (!r) { push(p); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    let ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    ax /= la; ay /= la; bx /= lb; by /= lb;
    const half = Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by))) / 2;
    const t = Math.min(r / Math.tan(half), la / 2, lb / 2), rr = t * Math.tan(half);
    let mx = ax + bx, my = ay + by;
    const lm = Math.hypot(mx, my); mx /= lm; my /= lm;
    const cx = p[0] + mx * rr / Math.sin(half), cy = p[1] + my * rr / Math.sin(half);
    const s0 = Math.atan2(p[1] + ay * t - cy, p[0] + ax * t - cx);
    let ds = Math.atan2(p[1] + by * t - cy, p[0] + bx * t - cx) - s0;
    while (ds > Math.PI) ds -= 2 * Math.PI;
    while (ds < -Math.PI) ds += 2 * Math.PI;
    for (let k = 0; k <= seg; k++) push([cx + rr * Math.cos(s0 + ds * k / seg), cy + rr * Math.sin(s0 + ds * k / seg)]);
  }
  const f = out[0], l = out[out.length - 1];
  if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) out.pop();
  return out;
}

// Stations along a counter-clockwise outline drawn on a mapped surface:
// `across` points into the outline, `out` is the surface normal.
function stations(pts, map, normal, loop = true) {
  const n = pts.length;
  return pts.map((p, i) => {
    const q = pts[loop ? (i + 1) % n : Math.min(n - 1, i + 1)], r = pts[loop ? (i + n - 1) % n : Math.max(0, i - 1)];
    let tx = q[0] - r[0], ty = q[1] - r[1];
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const P = V(...map(p[0], p[1]));
    const A = V(...map(p[0] - ty * 0.01, p[1] + tx * 0.01)).sub(P).normalize();
    return [P, A, normal(p[0], p[1])];
  });
}

function clip(poly, axis, val, above) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const pin = above ? p[axis] >= val : p[axis] <= val, qin = above ? q[axis] >= val : q[axis] <= val;
    if (pin) out.push(p);
    if (pin !== qin) { const s = (val - p[axis]) / (q[axis] - p[axis]); out.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]); }
  }
  return out;
}

// Triangulate an outline with holes, then cut the triangles on grid lines
// so a curved or kinked mapping has vertices where it bends.
function slice(outline, holes = [], xs = [], ys = []) {
  // Cut lines must run in order, or a band is emitted twice.
  xs = [...xs].sort((a, b) => a - b); ys = [...ys].sort((a, b) => a - b);
  const v2 = p => new THREE.Vector2(p[0], p[1]);
  const contour = outline.map(v2), hs = holes.map(h => h.map(v2));
  const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = [...contour, ...hs.flat()];
  const GX = [-Infinity, ...xs, Infinity], GY = [-Infinity, ...ys, Infinity];
  const tris = [];
  for (const f of faces) {
    const tri = f.map(i => [all[i].x, all[i].y]);
    const x0 = Math.min(tri[0][0], tri[1][0], tri[2][0]), x1 = Math.max(tri[0][0], tri[1][0], tri[2][0]);
    const y0 = Math.min(tri[0][1], tri[1][1], tri[2][1]), y1 = Math.max(tri[0][1], tri[1][1], tri[2][1]);
    for (let i = 0; i + 1 < GX.length; i++) {
      if (GX[i + 1] <= x0 || GX[i] >= x1) continue;
      for (let j = 0; j + 1 < GY.length; j++) {
        if (GY[j + 1] <= y0 || GY[j] >= y1) continue;
        let poly = tri;
        if (GX[i] > x0) poly = clip(poly, 0, GX[i], true);
        if (GX[i + 1] < x1) poly = clip(poly, 0, GX[i + 1], false);
        if (GY[j] > y0) poly = clip(poly, 1, GY[j], true);
        if (GY[j + 1] < y1) poly = clip(poly, 1, GY[j + 1], false);
        // A cut through a vertex can emit that vertex twice. Cull the
        // resulting lines before projecting them onto the curved cab.
        for (let k = 1; k + 1 < poly.length; k++) {
          const a = poly[0], b = poly[k], c = poly[k + 1];
          const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          if (Math.abs(area) > 1e-11) tris.push([a, b, c]);
        }
      }
    }
  }
  return tris;
}

// Map 2D triangles onto a surface, coloured per vertex by band.
function sheet(tris, map, colorAt) {
  const pos = [], colors = colorAt ? [] : null;
  for (const tri of tris) {
    const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
    for (const [u, y] of tri) {
      pos.push(...map(u, y));
      if (colors) { const c = colorAt(u, y, cy); colors.push(c.r, c.g, c.b); }
    }
  }
  return surface(pos, null, colors);
}

// Turn a profile [[radius, height], ...] about the axis from a towards b.
// Closed profiles face away from their own centre, open ones away from the axis.
function turned(profile, seg, a, b, axial = false) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-5), h)), seg);
  g.deleteAttribute('uv');
  const A = V(...a), dir = V(...b).sub(A).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir));
  g.translate(A.x, A.y, A.z);
  const [f, l] = [profile[0], profile[profile.length - 1]];
  const shut = Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6 || (f[0] < 1e-4 && l[0] < 1e-4);
  const rc = profile.reduce((s, p) => s + p[0], 0) / profile.length, hc = profile.reduce((s, p) => s + p[1], 0) / profile.length;
  return face(g, m => {
    if (axial) return dir;
    const along = m.clone().sub(A).dot(dir), radial = m.clone().sub(A).addScaledVector(dir, -along);
    if (!shut) return radial;
    return m.clone().sub(A).addScaledVector(dir, -hc).addScaledVector(radial.normalize(), -rc);
  });
}

// Smooth shading for bevelled extrusions.
function smoothed(g) {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  return m;
}

// ---- Shared openings in the side skin, in (u, y) ----
const SILL = TRAM.sill + 0.012, HEAD = TRAM.head - 0.012;
function aperture(u0, u1, cab) {
  if (!cab) return roundPoly([[u0 + 0.012, SILL], [u1 - 0.012, SILL], [u1 - 0.012, HEAD], [u0 + 0.012, HEAD]], 0.07);
  // The cab side light follows the windscreen rake at its leading edge.
  const k = Math.sign(u0 + u1), fore = y => k * (pillarAt(y) - 0.075), aft = k > 0 ? u0 + 0.012 : u1 - 0.012;
  return roundPoly(k > 0 ? [[aft, SILL], [fore(SILL), SILL], [fore(HEAD), HEAD], [aft, HEAD]]
    : [[fore(SILL), SILL], [aft, SILL], [aft, HEAD], [fore(HEAD), HEAD]], 0.06);
}
const doorHole = dc => roundPoly([[dc - 0.645, 0.29], [dc + 0.645, 0.29], [dc + 0.645, TRAM.doorTop],
  [dc - 0.645, TRAM.doorTop]], [0, 0, 0.09, 0.09]);
function openings(c, t) {
  const list = [];
  for (const [u0, u1, side, cab] of c.windows) if (side === t) list.push({ cab: !!cab, poly: aperture(u0, u1, cab) });
  for (const dc of TRAM.doors) list.push({ door: dc, poly: doorHole(dc) });
  return list;
}
// Left and right ends of a polygon's cut at height y.
function spanAt(poly, y) {
  const hits = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) hits.push(p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]));
  }
  return [Math.min(...hits), Math.max(...hits)];
}

const sideNormal = (y, t) => y < WAIST ? V(0, 0, t) : V(0, LEAN, t).normalize();
const sideUp = (y, t) => y < WAIST ? V(0, 1, 0) : V(0, 1, -t * LEAN).normalize();
const sideMap = (c, t, a = 0) => (u, y) => {
  const n = sideNormal(y, t);
  return [c.X(u), y + n.y * a, c.Z + t * sideAt(y) + n.z * a];
};

export function streetcar(level, d, put, lit, { cx, open, number, lead }) {
  const { z: Z, half, width, floor: F, sill: S, head: H, ceiling: C, roof: R } = TRAM;
  const W = width / 2, wall = 0.06, inner = W - wall;
  const X = u => cx + u;
  // Invisible colliders. Everything thinner than 0.16 m stays out of the
  // visibility bake's occluders, so nothing behind the glass is culled.
  const solid = (u0, u1, y0, y1, z0, z1, surface = 'metal', nav = true) => level.box('metalDark',
    X((u0 + u1) / 2), (y0 + y1) / 2, (z0 + z1) / 2, u1 - u0, y1 - y0, z1 - z0,
    { render: false, map: false, surface, nav });
  const skin = t => Z + t * (W - wall / 2);
  const span = (u0, u1, y0, y1, t, thick = wall) => solid(u0, u1, y0, y1, skin(t) - thick / 2, skin(t) + thick / 2);

  // ---- Structure: floor, roof, side walls, cab ends ----
  solid(-TRAM.cab, TRAM.cab, 0.07, F, Z - W, Z + W);
  // The roof stays out of the navigation input so it is not a walkable island.
  solid(-half + 0.1, half - 0.1, C, R, Z - W, Z + W, 'metal', false);
  level.box('metalDark', cx, 1.6, Z, 2 * half, 3.1, width,
    { render: false, collide: false, nav: false, mapFill: 'rgba(210,215,220,0.4)' });
  const windows = [];
  for (const t of sides) {
    const doorsOpen = open.includes(t);
    for (const [a, b] of BAYS) {
      const m = (a + b) / 2;
      span(a, b, F, S, t);
      for (const [p, q] of [[a, a + 0.1], [m - 0.06, m + 0.06], [b - 0.1, b]]) span(p, q, S, H, t);
      span(a, b, H, C, t);
      windows.push([a + 0.1, m - 0.06, t], [m + 0.06, b - 0.1, t]);
    }
    for (const k of sides) {
      // The narrow pier between the cab bulkhead and the end door.
      span(k < 0 ? -6.05 : 5.95, k < 0 ? -5.95 : 6.05, F, C, t);
      // Cab side: lower panel, posts and a droplight window.
      const [c0, c1] = k < 0 ? [-7.45, -6.05] : [6.05, 7.45];
      const [w0, w1] = k < 0 ? [-7.2, -6.2] : [6.2, 7.2];
      span(c0, c1, F, S, t);
      span(k < 0 ? -6.2 : 6.05, k < 0 ? -6.05 : 6.2, S, H, t);
      span(k < 0 ? -7.45 : 7.2, k < 0 ? -7.2 : 7.45, S, H, t);
      span(c0, c1, H, C, t);
      windows.push([w0, w1, t, 'cab']);
    }
    for (const c of TRAM.doors) {
      span(c - 0.65, c + 0.65, TRAM.doorTop, C, t);
      // A closed door is a solid leaf in the opening.
      if (!doorsOpen) span(c - 0.65, c + 0.65, F, TRAM.doorTop, t, 0.05);
    }
  }
  // Window transoms leave a lower and an upper light, both lower than a
  // crouching body, so the openings work as firing ports only.
  for (const [u0, u1, t] of windows) span(u0, u1, TRAM.transom - 0.04, TRAM.transom + 0.04, t);
  for (const k of sides) {
    // Cab: a solid nose below the windscreen, a sheet bulkhead behind the
    // driver and a pane of glass across the front.
    const [n0, n1] = k < 0 ? [-half + 0.1, -TRAM.cab] : [TRAM.cab, half - 0.1];
    solid(n0, n1, 0.07, S, Z - W, Z + W);
    // The bulkhead has a glazed light, so the lit saloon shows through the
    // windscreen. The pane stops bullets like the windscreen does.
    const wall0 = k * TRAM.cab, [b0, b1] = [wall0 - 0.03, wall0 + 0.03];
    solid(b0, b1, F, 1.5, Z - inner, Z + inner);
    solid(b0, b1, 2.2, C, Z - inner, Z + inner);
    solid(b0, b1, 1.5, 2.2, Z - inner, Z - 0.8);
    solid(b0, b1, 1.5, 2.2, Z + 0.1, Z + inner);
    solid(b0, b1, 1.5, 2.2, Z - 0.8, Z + 0.1, 'glass', false);
    const front = k * (half - 0.12);
    solid(front - 0.02, front + 0.02, S, C, Z - W, Z + W, 'glass');
  }

  // ---- Seats: single seats in facing pairs along both walls ----
  // The 1.3 m aisle stays wide enough for bots to path through the car.
  const seats = [];
  BAYS.forEach(([a, b]) => {
    for (const start of [a + 0.12, b - 0.12 - 1.66]) {
      for (const t of sides) {
        const z0 = t > 0 ? Z + inner - 0.02 - 0.5 : Z - inner + 0.02;
        const z1 = z0 + 0.5;
        seats.push({ start, z0, z1, t });
        // Cushion blocks and backrests. Leave the knee gap open.
        solid(start + 0.08, start + 0.53, F, F + 0.45, z0, z1, 'fabric');
        solid(start + 1.13, start + 1.58, F, F + 0.45, z0, z1, 'fabric');
        solid(start, start + 0.08, F, F + 1.02, z0, z1, 'fabric');
        solid(start + 1.58, start + 1.66, F, F + 1.02, z0, z1, 'fabric');
      }
    }
  });

  // ---- Visual body, all sculpted and merged through the detail layer ----
  // The bellows take the middle pier of each bay, so the windows beside
  // them end 5 cm short of their frames. The firing ports keep their size.
  const shown = windows.map(([u0, u1, t, cab]) => {
    if (cab) return [u0, u1, t, cab];
    for (const j of JOINTS) {
      if (u1 > j - JOINT - 0.3 && u1 < j + 0.01) u1 = j - JOINT - 0.05;
      if (u0 < j + JOINT + 0.3 && u0 > j - 0.01) u0 = j + JOINT + 0.05;
    }
    return [u0, u1, t];
  });
  const coat = [];
  const c = { level, d: coated(d, coat), put, lit, Z, X, open, number, lead, windows: shown, seats, roof: [] };
  bodyShell(c);
  for (const t of sides) {
    for (const o of openings(c, t)) if (o.door === undefined) glazing(c, t, o.poly, o.cab);
    for (const dc of TRAM.doors) doorway(c, t, dc, open.includes(t));
    for (const ub of BOGIES) fairing(c, t, ub);
    bodyMarks(c, t);
  }
  for (const ub of BOGIES) bogie(c, ub);
  for (const j of JOINTS) bellows(c, j);
  roofEquipment(c);
  const wipers = [];
  for (const k of sides) wipers.push(...cabEnd(c, k));
  saloon(c);
  seating(c);
  // Level.mesh drops vertex colours, so the streaked roof goes in directly.
  const roof = new THREE.Mesh(mergeGeometries(c.roof), roofCoat(level));
  roof.name = 'tramRoof';
  roof.castShadow = roof.receiveShadow = true;
  roof.matrixAutoUpdate = false;
  level.group.add(roof);
  const paint = new THREE.Mesh(paintGeometry(coat), tramPaint(level));
  paint.name = 'tramPaint';
  paint.castShadow = paint.receiveShadow = true;
  paint.matrixAutoUpdate = false;
  level.group.add(paint);
  // Neither shell joins the static shadow cache, so they are drawn into the
  // shadow map every frame: a simplified caster costs a tenth of the full shell.
  addShadowProxy(roof, 1500, 0.02);
  addShadowProxy(paint, 4000, 0.02);
  level.interiorLight(X(-2.6), C - 0.25, Z, 0xfff1dd, 4.2, 6);
  level.interiorLight(X(2.6), C - 0.25, Z, 0xfff1dd, 4.2, 6);
  // Contact shadow under the body.
  put.flat('shadow', cx, 0.005, Z, 2 * half - 0.6, width + 0.3);
  return wipers;
}

// ---- Painted lettering ----
// Stroke glyphs on a 4 x 6 grid (cap height 6), drawn as flat ribbons laid
// straight on the paint. Fleet numbers match the stencilled codes.
const FLEET = { unit0: '2741', unit1: '2716' };
const arc = (cx, cy, rx, ry, a0, a1, steps) => Array.from({ length: steps + 1 }, (_, i) => {
  const a = (a0 + (a1 - a0) * i / steps) * Math.PI / 180;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});
const GLYPHS = {
  0: [arc(2, 3, 1.55, 2.65, 90, 450, 16)],
  1: [[[1.0, 4.7], [2.3, 5.7], [2.3, 0.3]]],
  2: [[...arc(2, 4.25, 1.5, 1.45, 160, -20, 7), [0.5, 0.3], [3.6, 0.3]]],
  3: [[...arc(2, 4.45, 1.35, 1.25, 150, -90, 7), ...arc(2, 1.65, 1.6, 1.45, 90, -150, 8)]],
  4: [[[2.9, 0.3], [2.9, 5.7], [0.4, 1.9], [3.8, 1.9]]],
  6: [[[3.2, 5.3], [2.3, 5.7], [1.3, 5.4], [0.6, 4.2], [0.45, 2.2], ...arc(2, 1.75, 1.55, 1.45, 180, 540, 12)]],
  7: [[[0.4, 5.7], [3.6, 5.7], [1.6, 0.3]]],
  E: [[[3.5, 5.7], [0.5, 5.7], [0.5, 0.3], [3.5, 0.3]], [[0.5, 3], [3, 3]]],
  G: [[...arc(2, 3, 1.6, 2.65, 45, 360, 14), [2.2, 3]]],
  H: [[[0.5, 0.3], [0.5, 5.7]], [[3.5, 0.3], [3.5, 5.7]], [[0.5, 3], [3.5, 3]]],
  I: [[[2, 0.3], [2, 5.7]]],
  L: [[[0.5, 5.7], [0.5, 0.3], [3.5, 0.3]]],
  N: [[[0.5, 0.3], [0.5, 5.7], [3.5, 0.3], [3.5, 5.7]]],
  T: [[[0.3, 5.7], [3.7, 5.7]], [[2, 5.7], [2, 0.3]]],
  // Access symbol, 6 units square: head, back, seat, leg and the wheel.
  wheelchair: [arc(2.7, 5.25, 0.42, 0.42, 0, 360, 8), [[2.55, 4.4], [2.4, 2.7], [4.0, 2.7], [4.7, 0.9], [5.3, 0.9]],
    [[2.5, 3.7], [3.7, 3.7]], arc(2.4, 2.0, 1.55, 1.55, 105, 395, 14)],
  // Warning mark, the door-open arrows and the contactless waves.
  bang: [[[2, 5.0], [2, 2.2]], [[2, 1.2], [2, 0.7]]],
  open: [[[0.2, 3], [1.6, 3]], [[0.9, 3.9], [0.2, 3], [0.9, 2.1]], [[2.4, 3], [3.8, 3]], [[3.1, 3.9], [3.8, 3], [3.1, 2.1]],
    [[2, 0.6], [2, 5.4]]],
  tap: [arc(0.6, 3, 0.9, 1.1, -55, 55, 6), arc(0.6, 3, 1.9, 2.0, -50, 50, 8), arc(0.6, 3, 2.9, 2.9, -45, 45, 10)],
};
// Glyph coordinates are shared across doors, fleets and both cars.
const glyphMeshes = new Map();
// Lay out text, or a list of glyph names, centred on (0, 0) in glyph
// units, 5 units to a character.
function lettering(text, place, weight = 0.42) {
  const pos = [], idx = [], glyphs = Array.isArray(text) ? text : [...text];
  const width = glyphs.length * 5 - 1;
  glyphs.forEach((ch, i) => {
    if (!GLYPHS[ch]) return;
    const key = ch + ':' + weight, base = pos.length / 3;
    if (!glyphMeshes.has(key)) glyphMeshes.set(key, strokeMesh(GLYPHS[ch], weight * 2, { squareCaps: false }));
    const { points, indices } = glyphMeshes.get(key);
    for (const [x, y] of points) pos.push(...place(x + i * 5 - width / 2, y - 3));
    for (const j of indices) idx.push(j + base);
  });
  return surface(pos, idx);
}

// Dot-matrix sign: lit 5 x 7 dots, lines centred on (0, 0), `pitch`
// apart, mapped by `place(x, y)` with x to the reader's right.
const DOTS = {
  N: '10001110011010110011100011000110001', E: '11111100001000011110100001000011111', H: '10001100011000111111100011000110001',
  T: '11111001000010000100001000010000100', S: '01111100001000001110000010000111110', O: '01110100011000110001100011000101110',
  P: '11110100011000111110100001000010000', I: '01110001000010000100001000010001110', R: '11110100011000111110101001001010001',
  0: '01110100011001110101110011000101110', 6: '00110010001000011110100011000101110', ' ': '0'.repeat(35),
};
function dotMatrix(lines, pitch, place) {
  const pos = [], idx = [], r = pitch * 0.36, rows = lines.length * 8 - 1;
  lines.forEach((line, li) => {
    const cols = line.length * 6 - 1;
    [...line].forEach((ch, k) => {
      const bits = DOTS[ch] ?? DOTS[' '];
      for (let i = 0; i < 35; i++) {
        if (bits[i] !== '1') continue;
        const x = (k * 6 + (i % 5) - (cols - 1) / 2) * pitch, y = ((rows - 1) / 2 - li * 8 - Math.floor(i / 5)) * pitch;
        const b = pos.length / 3;
        for (const [dx, dy] of [[-r, -r], [r, -r], [r, r], [-r, r]]) pos.push(...place(x + dx, y + dy));
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    });
  });
  return surface(pos, idx);
}

// ---- Body shell: side skins with their openings, skirt, roof ----
// The three modules between the noses and the bellows, as [u0, u1]; null
// marks a nose end.
const MODULES = [[null, JOINTS[0] - JOINT], [JOINTS[0] + JOINT, JOINTS[1] - JOINT], [JOINTS[1] + JOINT, null]];
// Satin roof paint, wet-matte at roughness 0.45, streaked with grime.
const roofs = new WeakMap();
function roofCoat(level) {
  if (!roofs.has(level)) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.05, roughness: 0.45 });
    m.name = 'tramRoof';
    level.mats?.applyUnify?.(m, { grime: 0.2, wet: 0.35, rmin: 0.4, sat: 0.95, contact: 0.3, streaks: 0.35 });
    level.mats?.surfaceOf?.set(m, 'metal');
    roofs.set(level, m);
  }
  return roofs.get(level);
}
// Body paint: madder and ivory under a full clear coat, glossier than the
// shared enamel. Every enamel part of a car is batched into one mesh.
const coats = new WeakMap();
function tramPaint(level) {
  if (!coats.has(level)) {
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.08, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
    m.name = 'tramPaint';
    level.mats?.applyUnify?.(m, { grime: 0.12, wet: 0.7, rmin: 0.14, sat: 0.97, contact: 0.6, streaks: 0.22 });
    level.mats?.surfaceOf?.set(m, 'metal');
    coats.set(level, m);
  }
  return coats.get(level);
}
// The detail layer with its enamel diverted into `sink`.
function coated(d, sink) {
  const p = Object.create(d);
  p.add = (g, color, kind = 'paint') => {
    if (kind !== 'enamel') return d.add(g, color, kind);
    sink.push([g, new THREE.Color(color)]);
    return g;
  };
  return p;
}
// Merge the diverted parts, their vertex colours times their tints.
function paintGeometry(list) {
  return mergeGeometries(list.map(([g0, tint]) => {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count, src = g.attributes.color, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      out[3 * i] = (src ? src.getX(i) : 1) * tint.r;
      out[3 * i + 1] = (src ? src.getY(i) : 1) * tint.g;
      out[3 * i + 2] = (src ? src.getZ(i) : 1) * tint.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(out, 3));
    g.clearGroups();
    return g;
  }));
}
// Give a geometry one vertex colour, or a colour per vertex from `at`.
function tint(g, color, at) {
  const p = g.attributes.position, out = new Float32Array(p.count * 3), base = col(color);
  for (let i = 0; i < p.count; i++) {
    const k = at ? at(p.getX(i), p.getY(i), p.getZ(i), i) : base;
    out[3 * i] = k.r; out[3 * i + 1] = k.g; out[3 * i + 2] = k.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}
// Rain runs off the roof in streaks: a darkening per 12 cm lane along the
// car that grows towards the gutters.
const lane = u => { const q = Math.sin(Math.floor(u / 0.12) * 12.9898) * 43758.5453; return q - Math.floor(q); };
const roofDirt = new THREE.Color(0x3a3833);
const streaked = (base, u, k) => base.clone().lerp(roofDirt, k * (0.15 + 0.5 * lane(u) ** 2));

function bodyShell(c) {
  const { d, X, Z } = c, bottom = FOOT + TURN;
  // The front edge follows the seam with the nose, row for row.
  const edge = [...NOSE_ROWS.filter(y => y >= bottom - 1e-9), ROOF.top].map(y => [seamAt(y), y]), end = edge[0][0];
  const outlines = MODULES.map(([u0, u1]) => {
    const right = u1 === null ? edge : [[u1, bottom], [u1, ROOF.top]];
    const left = u0 === null ? edge.map(([u, y]) => [-u, y]) : [[u0, bottom], [u0, ROOF.top]];
    const a = left[0][0], b = right[0][0], corners = [[a, bottom, 0]];
    for (const ub of BOGIES) if (ub > a && ub < b) corners.push([ub - FAIR, bottom, 0], [ub - FAIR, FAIR_TOP, 0.08], [ub + FAIR, FAIR_TOP, 0.08], [ub + FAIR, bottom, 0]);
    corners.push(...right.map(([u, y]) => [u, y, 0]), ...left.slice(1).reverse().map(([u, y]) => [u, y, 0]));
    return { a, b, poly: roundPoly(corners.map(p => p.slice(0, 2)), corners.map(p => p[2])) };
  });
  const cuts = [0.2, 0.26, 0.32, 0.4, 0.55, WAIST, WAIST + 0.025, TRAM.head + 0.03];
  // Extra cut lines keep the brake dust within 0.35 m of each fairing.
  const dust = BOGIES.flatMap(ub => [ub - FAIR - 0.35, ub + FAIR + 0.35]);
  const paint = (u, y, cy) => film(wear(livery(u, y, cy), u, y), y);
  // Panel joints: 6 mm V-grooves at the window piers, from 0.26 m (or the
  // fairing top) to the waist. Each is a flat strip whose two halves carry
  // normals tilted toward the groove's walls, darkened along the root.
  const from = p => BOGIES.some(ub => Math.abs(p - ub) < FAIR) ? FAIR_TOP + 0.01 : 0.26;
  const runs = skipJoints([[-end, BOGIES[0] - FAIR], [BOGIES[0] + FAIR, BOGIES[1] - FAIR], [BOGIES[1] + FAIR, end]]);
  for (const t of sides) {
    const holes = openings(c, t), on = sideMap(c, t, 0.0004);
    const pos = [], colors = [], normals = [], idx = [];
    for (const p of GROOVES) for (const e of [-1, 1]) {
      const base = pos.length / 3, y0 = from(p), n = V(-e * 0.4, 0, t).normalize();
      for (const [u, y] of [[p + e * 0.003, y0], [p, y0], [p, WAIST], [p + e * 0.003, WAIST]]) {
        pos.push(...on(u, y));
        const yc = Math.min(y, WAIST - 0.001), k = paint(u, yc, yc).clone().multiplyScalar(u === p ? 0.35 : 0.9);
        colors.push(k.r, k.g, k.b);
        normals.push(n.x, n.y, n.z);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = face(surface(pos, idx, colors), V(0, 0, t));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    d.add(g, 0xffffff, 'enamel');
    for (const { a, b, poly } of outlines) {
      const mine = holes.filter(o => { const us = o.poly.map(p => p[0]); return Math.min(...us) > a && Math.max(...us) < b; }).map(o => o.poly);
      d.add(face(sheet(slice(poly, mine, dust, cuts), sideMap(c, t), paint), V(0, 0, t)), 0xffffff, 'enamel');
    }
    for (const [a, b] of runs) {
      // Turned-under skirt foot, and a black underframe set in behind the
      // gap so it reads as shadow down to the rail.
      const g = grid(6, 2, (i, j) => {
        const th = -halfPi + halfPi * i / 5;
        return [X(j ? b : a), bottom + TURN * Math.sin(th), Z + t * (HW - TURN + TURN * Math.cos(th))];
      });
      d.add(face(g, m => V(0, m.y - bottom, m.z - Z - t * (HW - TURN))), grime(skirt, 0.1), 'enamel');
      d.box(X((a + b) / 2), 0.075, Z + t * (HW - 0.13), b - a - 0.04, 0.11, 0.012, 0x07080a, 'metal');
    }
  }
  // Roof: the cantrails stay in the ivory band, the crown is grey. Both
  // are satin paint, broken by the bellows.
  const P = ROOF.pts, last = P.length - 1;
  const radial = m => V(0, m.y - ROOF.cc[1], m.z - Z);
  // The crown darkens from a pale ridge to the gutters, with carbon dust
  // from the pantograph strips in a 1.6 x 1.4 m patch round its foot, and
  // rain streaks running off to both sides.
  const crownAt = (u, i, v) => {
    const base = col(0x5b5f60).clone().lerp(col(0x8f9698), smooth(0, 1, (i - 6) / (last - 6)));
    const k = 0.5 * (1 - smooth(0.55, 1, Math.hypot((u - 1.1) / 0.8, v / 0.7)));
    return streaked(k > 0 ? base.lerp(col(0x3d3f40), k) : base, u, 0.6 * smooth(0.2, 1.1, Math.abs(v)));
  };
  const span = (u, y) => u === null ? null : u;
  for (const [u0, u1] of MODULES) for (const t of sides) {
    const ends = y => [span(u0, y) ?? -pillarAt(y), span(u1, y) ?? pillarAt(y)];
    // Lanes every 12 cm so the streaks have vertices to vary on.
    const lanes = y => {
      const [a, b] = ends(y), n = Math.max(1, Math.round((b - a) / 0.12));
      return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
    };
    const n0 = lanes(P[0][1]).length;
    for (const [i0, i1, colour] of [[0, 6, null], [6, last, 'crown']]) {
      const pos = [], colors = [], idx = [];
      for (let i = i0; i <= i1; i++) {
        const [v, y] = P[i], [a, b] = ends(y);
        for (let q = 0; q < n0; q++) {
          const u = a + (b - a) * q / (n0 - 1);
          pos.push(X(u), y, Z + t * v);
          const k = colour ? crownAt(u, i, v) : streaked(col(ivory), u, 0.35 * (1 - (i - i0) / 6));
          colors.push(k.r, k.g, k.b);
        }
      }
      for (let i = 0; i < i1 - i0; i++) for (let q = 0; q + 1 < n0; q++) {
        const a = i * n0 + q;
        idx.push(a, a + 1, a + n0 + 1, a, a + n0 + 1, a + n0);
      }
      c.roof.push(face(surface(pos, idx, colors), radial));
    }
  }
  for (const t of sides) {
    // Rain gutter on the cantrail, and the drip strip over the window band,
    // both stopping at the bellows.
    const [v, y] = P[6];
    for (const [a, b] of skipJoints([[-6.75, 6.75]], 0.005)) {
      const path = [a, b].map(u => [V(X(u), y, Z + t * v), V(0, 0, t), V(0, 1, 0)]);
      d.add(sweep(path, [[-0.006, -0.006], [0.024, -0.006], [0.03, 0.02], [0.024, 0.024], [0.019, 0.004], [-0.006, 0.004]], { shut: true }), 0x5d666b, 'metal');
    }
    const yd = TRAM.head + 0.035;
    for (const [a, b] of skipJoints([[-6.7, 6.7]], 0.005)) {
      const drip = [a, b].map(u => [V(X(u), yd, Z + t * sideAt(yd)), sideUp(yd, t), sideNormal(yd, t)]);
      d.add(sweep(drip, [[-0.008, -0.002], [0.006, -0.002], [0.006, 0.012], [-0.004, 0.016]], { shut: true }), black, 'enamel');
    }
  }
  // Roof panel seams: raised lap joints across the crown.
  for (const u of [-5.2, -1.3, 1.3, 5.2]) {
    const path = [];
    for (let i = 6; i <= last; i++) path.push(P[i]);
    for (let i = last - 1; i >= 6; i--) path.push([-P[i][0], P[i][1]]);
    const st = path.map(([v, y]) => [V(X(u), y, Z + v), V(1, 0, 0), V(0, y - ROOF.cc[1], v).normalize()]);
    d.add(sweep(st, [[-0.02, -0.002], [0.02, -0.002], [0.016, 0.005], [-0.016, 0.005]], { shut: true }), 0x7d8384, 'powder');
  }
  // Gritted walkway pads, 0.3 m wide, on the centre line between the units.
  const crownY = v => ROOF.cc[1] + Math.sqrt(ROOF.Rr ** 2 - v * v) + 0.004;
  for (const [a, b] of [[-5.6, -4.92], [-0.63, 0.5], [1.72, 2.36], [4.92, 5.6]]) {
    d.add(face(grid(2, 3, (i, j) => { const v = (j - 1) * 0.15; return [X(i ? b : a), crownY(v), Z + v]; }), V(0, 1, 0)), 0x5e6366, 'stone');
  }
}

// Rubber bellows between two modules: eleven convolutions on a 31 mm
// pitch, 25 to 55 mm in from the skin, from the skirt up over the roof.
// A dark frame closes each module end, and inside, a grey panel covers the
// joint between two frames, with a turntable ring in the floor.
function bellows(c, j) {
  const { d, X, Z } = c;
  const half = [...[FOOT + TURN + 0.02, 0.3, 0.6, 0.9, WAIST, 1.5, 1.9, 2.3].map(y => [halfWidth(y), y]), ...ROOF.pts];
  const loop = [...half.map(([v, y]) => [-v, y]), ...half.slice(0, -1).reverse()];
  const normals = loop.map((p, i) => {
    const a = loop[Math.max(0, i - 1)], b = loop[Math.min(loop.length - 1, i + 1)];
    let nv = b[1] - a[1], ny = a[0] - b[0];
    const l = Math.hypot(nv, ny);
    if (nv * p[0] + ny * (p[1] - 1.0) < 0) { nv = -nv; ny = -ny; }
    return [nv / l, ny / l];
  });
  // Twelve folds at 28 mm, in dark grey rubber so the ribs catch the light.
  const ribs = 12, per = 4, cols = ribs * per + 1, shallow = 0.018, deep = 0.06;
  const g = grid(loop.length, cols, (i, q) => {
    const u = j - JOINT + 2 * JOINT * q / (cols - 1), s = (q % per) / per;
    const inset = deep - (deep - shallow) * (0.5 - 0.5 * Math.cos(2 * Math.PI * s));
    const [v, y] = loop[i], [nv, ny] = normals[i];
    return [X(u), y - ny * inset, Z + v - nv * inset];
  });
  d.add(face(g, m => V(0, m.y - 1.0, m.z - Z)), 0x3a3e41, 'rubber');
  for (const e of sides) {
    const st = loop.map(([v, y], i) => [V(X(j + e * JOINT), y, Z + v), V(e, 0, 0), V(0, normals[i][1], normals[i][0])]);
    d.add(sweep(st, [[0, 0.002], [FLANGE, 0.002], [FLANGE, -0.06], [0, -0.06]], { shut: true }), 0x22272b, 'enamel');
  }
  // Inside: lining frames and the joint panel on both walls, a strip across
  // the ceiling and the turntable ring.
  const F = TRAM.floor, top = 2.52;
  for (const t of sides) {
    const on = sideMap(c, t, -WALL - 0.004);
    d.add(flip(patch(c, t, 0, [j - JOINT, j + JOINT], [F, WAIST, TRAM.sill, top], () => col(0x4e5458), on)), 0xffffff, 'laminate');
    // The bellows lining: pale folds standing 8 mm off the dark joint
    // panel at 28 mm, as the rubber outside.
    const fold = sideMap(c, t, -WALL - 0.012);
    for (let q = 1; q < 12; q++) {
      const u = j - JOINT + 2 * JOINT * q / 12;
      d.add(flip(patch(c, t, 0, [u - 0.007, u + 0.007], [F + 0.05, WAIST, TRAM.sill, top - 0.04], () => col(0x7c8286), fold)), 0xffffff, 'laminate');
    }
    for (const e of sides) {
      const frame = sideMap(c, t, -WALL - 0.012), u = j + e * JOINT;
      const from = u - (e < 0 ? FLANGE : 0.02), to = u + (e > 0 ? FLANGE : 0.02);
      d.add(flip(patch(c, t, 0, [from, to], [F, WAIST, TRAM.sill, top], () => col(0xc9ccc6), frame)), 0xffffff, 'laminate');
    }
  }
  for (const e of sides) d.box(X(j + e * JOINT), 2.6, Z, 0.04, 0.02, 2 * (sideAt(top) - WALL), 0xc9ccc6, 'laminate');
  d.box(X(j), 2.603, Z, 2 * JOINT - 0.04, 0.01, 2 * (sideAt(top) - WALL) - 0.1, 0x6a7074, 'laminate');
  // Turntable: a 1.2 m aluminium plate in a 15 mm rubber gap, with rings of
  // anti-slip grooves, 16 bolts on a darker clamping band near the rim and
  // a domed centre cap held by six more.
  const axis = (y, x = X(j), z = Z) => [[x, F + y, z], [x, F + y + 1, z]];
  d.add(turned([[0, 0.0085], [0.585, 0.0085], [0.6, 0.0065], [0.6, 0.004]], 48, ...axis(0)), 0x7a8185, 'powder');
  d.add(turned([[0.6, 0.004], [0.6, 0.0065], [0.615, 0.0065], [0.615, 0.004]], 48, ...axis(0)), 0x111315, 'rubber');
  for (const r of [0.16, 0.24, 0.32, 0.4, 0.48]) d.add(turned([[r, 0.0092], [r + 0.008, 0.0092]], 48, ...axis(0)), 0x3c4246, 'powder');
  d.add(turned([[0.525, 0.0092], [0.575, 0.0092]], 48, ...axis(0)), 0x5a6165, 'powder');
  d.add(turned([[0, 0.016], [0.06, 0.0145], [0.085, 0.0092]], 24, ...axis(0)), 0x8e969a, 'powder');
  const bolt = (r, n, size, base) => {
    for (let i = 0; i < n; i++) {
      const q = (i + 0.5) / n * Math.PI * 2;
      d.add(turned([[0, base + size * 0.5], [size * 0.8, base + size * 0.4], [size, base - 0.001]], 8, ...axis(0, X(j) + r * Math.cos(q), Z + r * Math.sin(q))), 0xb4bbbe, 'stainless');
    }
  };
  bolt(0.55, 16, 0.011, 0.0094);
  bolt(0.045, 6, 0.006, 0.0152);
}

// ---- Glazing: returns, gaskets, glass, transom, hopper and inner frame ----
const GASKET = [[-0.004, -0.012], [0.012, -0.012], [0.017, -0.017], [0.017, -0.027], [0.012, -0.031], [-0.004, -0.031]];
// The transom is a flat 40 x 20 mm painted bar across the light.
const TRANSOM = [[-0.02, -0.012], [0.02, -0.012], [0.02, -0.032], [-0.02, -0.032]];
const INNER_FRAME = [[-0.05, -0.057], [0.004, -0.057], [0.012, -0.064], [0.004, -0.072], [-0.05, -0.07]];
function glazing(c, t, poly, cab) {
  const { d, level } = c, nrm = (u, y) => sideNormal(y, t), on = sideMap(c, t);
  const st = stations(poly, on, nrm);
  // Black return from the skin to the glass, then a rubber gasket whose
  // bead stands proud of the glass.
  d.add(sweep(st, [[0, 0.001], [0, -0.028]], { loop: true, towards: [1, 0] }), frame, 'enamel');
  d.add(sweep(st, GASKET, { loop: true, shut: true }), rubber, 'enamel');
  // Lower light and upper light either side of the transom.
  const T = TRAM.transom, mid = tri => (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
  const lights = slice(poly, [], [], [T - 0.018, T + 0.018]).filter(tri => Math.abs(mid(tri) - T) > 0.018);
  level.mesh(paneGlass(level, SIDE_GLASS, WET), sheet(lights, sideMap(c, t, -0.022)), { cast: false });
  const [ua, ub] = spanAt(poly, T);
  // The gasket covers the first 12 mm of the light. Follow its rake at
  // the cab end, including at the top and bottom of the transom section.
  const bot = spanAt(poly, T - 0.02), top = spanAt(poly, T + 0.02);
  const ends = [ua, ub].map((u, i) => {
    const up = sideUp(T, t);
    up.x = up.y * (top[i] - bot[i]) / 0.04;
    const inset = 0.012 * Math.hypot(1, up.x);
    return [V(...on(u + (i ? -inset : inset), T)), up, sideNormal(T, t)];
  });
  d.add(sweep(ends, TRANSOM, { shut: true }), 0x202428, 'enamel');
  if (!cab) {
    // The upper light is a top-hung hopper in its own slim frame.
    const hop = roundPoly([[ua + 0.02, T + 0.036], [ub - 0.02, T + 0.036], [ub - 0.02, HEAD - 0.025], [ua + 0.02, HEAD - 0.025]], 0.04, 3);
    d.add(sweep(stations(hop, on, nrm), [[0, -0.016], [0.022, -0.016], [0.022, -0.042], [0, -0.042]], { loop: true, shut: true }), frame, 'metal');
    // Latch on the hopper's lower rail.
    d.box(c.X((ua + ub) / 2), T + 0.05, c.Z + t * (sideAt(T + 0.05) - 0.05), 0.09, 0.02, 0.025, alu, 'metal');
  }
  // Lining return inside and a moulded frame standing off the lining.
  d.add(sweep(st, [[0, -0.03], [0, -WALL - 0.002]], { loop: true, towards: [1, 0] }), lining, 'laminate');
  d.add(sweep(st, INNER_FRAME, { loop: true, shut: true }), 0xe2e4df, 'laminate');
}

// ---- Doorways: portal returns, threshold, plug leaves and seals ----
function doorway(c, t, dc, opened) {
  const { d, level, X, Z } = c, F = TRAM.floor, top = TRAM.doorTop, nrm = (u, y) => sideNormal(y, t);
  const hole = doorHole(dc);
  const portal = [...hole.slice(1), hole[0]];
  d.add(sweep(stations(portal, sideMap(c, t), nrm, false), [[0, 0.001], [0, -WALL - 0.006]], { towards: [1, 0] }), darkGrey, 'enamel');
  // Satin aluminium threshold with a yellow nosing and LED step lights low
  // in both reveals. All matt finishes, so the saloon lights do not flare
  // off the sill onto the platform.
  d.box(X(dc), F - 0.008, Z + t * (HW - 0.032), 1.29, 0.016, 0.07, 0x7d868a, 'powder');
  // The yellow nosing is worn back to aluminium where most feet land.
  const worn = 0x9aa1a4, half = col(yellow).clone().lerp(col(worn), 0.55);
  for (const [a, b, tone] of [[-0.645, -0.24, yellow], [-0.24, -0.19, half], [-0.19, 0.19, worn], [0.19, 0.24, half], [0.24, 0.645, yellow]]) {
    d.box(X(dc + (a + b) / 2), F - 0.005, Z + t * (HW + 0.002), b - a, 0.014, 0.022, tone, 'powder');
  }
  // Ribs 2.5 mm proud on 30 mm centres across the threshold.
  d.add(flats(Array.from({ length: 42 }, (_, i) => [X(dc + (i - 20.5) * 0.03), F + 0.0025, Z + t * (HW - 0.035), 0.012, 0.05])), 0x737b7f, 'powder');
  // Step lights: dim LEDs that pick out the threshold without flooding it.
  for (const s of sides) {
    d.box(X(dc + s * 0.641), F + 0.07, Z + t * (HW - 0.03), 0.008, 0.05, 0.03, glow(0xf4f7ff, opened ? 0.5 : 0.12), 'light');
  }
  // Boarding step: a ribbed aluminium plate under the threshold with its
  // top 20 mm above the platform (0.25 m) and its nosing 30 mm out from
  // the skin, 60 mm short of the platform edge, with a yellow nosing.
  const stepY = 0.27, out = 0.03;
  d.box(X(dc), stepY - 0.012, Z + t * (HW + out / 2 - 0.02), 1.27, 0.024, 0.04 + out, 0x7d868a, 'powder');
  d.box(X(dc), stepY + 0.0005, Z + t * (HW + out - 0.008), 1.27, 0.002, 0.014, yellow, 'powder');
  d.add(flats(Array.from({ length: 24 }, (_, i) => [X(dc + (i - 11.5) * 0.052), stepY + 0.0008, Z + t * (HW + 0.002), 0.008, 0.03])), 0x50575b, 'powder');
  // Door-open lamp and the outside push button.
  const yl = top + 0.06;
  d.box(X(dc), yl, Z + t * (sideAt(yl) + 0.004), 0.16, 0.05, 0.012, 0x15181b, 'enamel');
  d.box(X(dc), yl, Z + t * (sideAt(yl) + 0.011), 0.1, 0.028, 0.006, opened ? glow(0xffa43a, 2.2) : 0x3a2a14, opened ? 'light' : 'enamel');
  // The button sits on a yellow plate with the door-open arrows above it;
  // its LED ring shows green while the doors are released.
  const pb = dc + 0.76, pn = sideNormal(1.1, t), face0 = Z + t * HW, plate = sideMap(c, t, 0.0015);
  d.add(face(sheet(slice(roundPoly([[pb - 0.055, 1.03], [pb + 0.055, 1.03], [pb + 0.055, 1.235], [pb - 0.055, 1.235]], 0.012, 2)), plate), V(0, 0, t)), 0xe3b21a, 'enamel');
  d.add(face(lettering(['open'], (x, y) => sideMap(c, t, 0.0022)(pb + t * x * 0.0075, 1.19 + y * 0.0075), 0.5), V(0, 0, t)), 0x111315, 'enamel');
  d.add(turned([[0, 0], [0.04, 0], [0.042, 0.012], [0.036, 0.02], [0, 0.02]], 16, [X(pb), 1.1, face0], [X(pb) + pn.x, 1.1 + pn.y, face0 + pn.z]), 0x1d2328, 'enamel');
  d.add(turned([[0.0275, 0.0205], [0.0345, 0.0205]], 24, [X(pb), 1.1, face0], [X(pb), 1.1, Z + t * (HW + 1)], true), opened ? glow(0x52ff8a, 1.6) : glow(0x2a7a48, 0.35), 'light');
  d.add(turned([[0, 0.018], [0.024, 0.018], [0.026, 0.024], [0, 0.026]], 16, [X(pb), 1.1, face0], [X(pb), 1.1, Z + t * (HW + 1)], true), 0xc9ccc6, 'enamel');
  // Plug leaves: flush in the opening when shut, swung out and slid along
  // the body when open. Each leaf follows the tumblehome.
  for (const s of sides) leaf(c, t, opened ? dc + s * 0.98 : dc + s * 0.3225, opened ? 0.075 : 0, -s, opened, dc === 0);
  if (opened) {
    // Door rails and the swing arms that carry the leaves out.
    for (const s of sides) {
      const u = dc + s * 0.98, y = top + 0.03;
      d.box(X(u), y, Z + t * (sideAt(y) + 0.045), 0.62, 0.035, 0.05, steel, 'metal');
      d.rod([X(dc + s * 0.62), y, Z + t * sideAt(y)], [X(dc + s * 0.75), y, Z + t * (sideAt(y) + 0.06)], 0.012, darkGrey, 'metal', 8);
    }
  }
}

// One door leaf; `seal` is the direction of its closing edge along u.
function leaf(c, t, uc, lift, seal, opened, access) {
  const { d, level } = c, F = TRAM.floor, top = TRAM.doorTop, nrm = (u, y) => sideNormal(y, t), depth = 0.045;
  const a = uc - 0.318, b = uc + 0.318;
  const outline = roundPoly([[a, F + 0.012], [b, F + 0.012], [b, top - 0.01], [a, top - 0.01]], [0.02, 0.02, 0.035, 0.035], 3);
  const light = roundPoly([[uc - 0.25, 0.68], [uc + 0.25, 0.68], [uc + 0.25, top - 0.11], [uc - 0.25, top - 0.11]], 0.05, 3);
  const cuts = [0.4, 0.64, WAIST], verticals = Array.from({ length: 6 }, (_, i) => a + 0.1 * (i + 0.68));
  const paint = (u, y, cy) => cy < 0.64 ? film(wear(grime(maroon, y + 0.25), u, y), y) : col(0x23282d);
  const tris = slice(outline, [light], verticals, cuts);
  d.add(face(sheet(tris, sideMap(c, t, lift), paint), V(0, 0, t)), 0xffffff, 'enamel');
  d.add(face(sheet(slice(outline, [light], [], cuts), sideMap(c, t, lift - depth)), V(0, 0, -t)), 0x9aa2a8, 'laminate');
  d.add(sweep(stations(outline, sideMap(c, t, lift), nrm), [[0, 0], [0, -depth]], { loop: true, towards: [-1, 0] }), 0x23282d, 'enamel');
  d.add(sweep(stations(light, sideMap(c, t, lift), nrm), [[0, 0], [0, -depth]], { loop: true, towards: [1, 0] }), 0x23282d, 'enamel');
  d.add(sweep(stations(light, sideMap(c, t, lift), nrm), [[-0.004, 0.003], [0.01, 0.003], [0.014, -0.004], [0.014, -0.02], [-0.004, -0.02]], { loop: true, shut: true }), rubber, 'enamel');
  level.mesh(paneGlass(level, SIDE_GLASS, WET), sheet(slice(light), sideMap(c, t, lift - 0.022)), { cast: false });
  if (access) {
    // Access sign on the glass of the middle door: white symbol on blue.
    const s3 = 0.11 / 6, glass = sideMap(c, t, lift - 0.0205), sign = sideMap(c, t, lift - 0.0198);
    d.add(face(sheet(slice(roundPoly([[uc - 0.075, 0.93], [uc + 0.075, 0.93], [uc + 0.075, 1.08], [uc - 0.075, 1.08]], 0.012, 2)), glass), V(0, 0, t)), 0x1f5fbf, 'enamel');
    d.add(face(lettering(['wheelchair'], (x, y) => sign(uc + t * (x - 0.6) * s3, 1.005 + y * s3), 0.55), V(0, 0, t)), 0xf2f2ee, 'enamel');
  }
  // Stickers on the outside of the glass: a yellow warning triangle by the
  // closing edge of every leaf, and the fare notice on the leading leaf.
  const sticker = sideMap(c, t, lift - 0.0198), ink = sideMap(c, t, lift - 0.0192), us = uc + seal * 0.17;
  const tri = (r, y0) => [[us - r, y0], [us + r, y0], [us, y0 + r * 1.73]];
  d.add(face(sheet(slice(roundPoly(tri(0.048, 1.4), 0.008, 2)), sticker), V(0, 0, t)), 0xe8b416, 'enamel');
  d.add(face(sheet(slice(tri(0.044, 1.4035), [tri(0.036, 1.409)]), ink), V(0, 0, t)), 0x141517, 'enamel');
  d.add(face(lettering(['bang'], (x, y) => ink(us + t * x * 0.007, 1.44 + y * 0.007), 0.6), V(0, 0, t)), 0x141517, 'enamel');
  if (seal < 0) {
    const uf = uc - 0.12, y0 = 1.06;
    d.add(face(sheet(slice(roundPoly([[uf - 0.06, y0], [uf + 0.06, y0], [uf + 0.06, y0 + 0.16], [uf - 0.06, y0 + 0.16]], 0.01, 2)), sticker), V(0, 0, t)), 0xeeeee8, 'enamel');
    d.add(face(sheet(slice([[uf - 0.06, y0 + 0.115], [uf + 0.06, y0 + 0.115], [uf + 0.06, y0 + 0.15], [uf - 0.06, y0 + 0.15]]), ink), V(0, 0, t)), maroon, 'enamel');
    d.add(face(lettering(['tap'], (x, y) => ink(uf + t * (x * 0.009 - 0.02), y0 + 0.07 + y * 0.009), 0.45), V(0, 0, t)), 0x1d2328, 'enamel');
    // Small print as grey lines.
    for (let i = 0; i < 3; i++) {
      const y = y0 + 0.022 + i * 0.012, w = [0.085, 0.07, 0.08][i];
      d.add(face(sheet(slice([[uf - w / 2, y], [uf + w / 2, y], [uf + w / 2, y + 0.004], [uf - w / 2, y + 0.004]]), ink), V(0, 0, t)), 0x8a8f93, 'enamel');
    }
  }
  // Soft rubber nosing along the closing edge.
  const ue = seal > 0 ? b : a, on = sideMap(c, t, lift - 0.022);
  const edge = [F + 0.03, WAIST, top - 0.03].map(y => [V(...on(ue, y)), V(seal, 0, 0), sideNormal(y, t)]);
  const bulb = Array.from({ length: 8 }, (_, i) => { const q = i / 8 * Math.PI * 2; return [0.008 + 0.014 * Math.cos(q), 0.012 * Math.sin(q)]; });
  d.add(sweep(edge, bulb, { shut: true }), rubber, 'enamel');
  // Inside grab bar on stand-offs.
  const inside = sideMap(c, t, lift - depth - 0.035), ug = uc + seal * 0.2;
  d.rod(inside(ug, 0.95), inside(ug, 1.6), 0.014, chrome, 'metal', 8);
  for (const y of [0.98, 1.57]) d.rod(inside(ug, y), sideMap(c, t, lift - depth)(ug, y), 0.009, chrome, 'metal', 6);
}

// ---- Bogie fairings: hinged skirt panels ----
// A full skirt over each bogie, a little lower than the body skirt, with a
// 25 mm rubber flap along its foot.
function fairing(c, t, ub) {
  const { d, X, Z } = c, edge = 0.11, nrm = (u, y) => sideNormal(y, t);
  const e0 = ub - FAIR + 0.006, e1 = ub + FAIR - 0.006;
  // A full skirt down to 110 mm over the rail; the bogie frame and wheels
  // show only in the shadow gap under it.
  const pts = [[e0, edge, 0.03], [e1, edge, 0.03], [e1, FAIR_TOP - 0.006, 0.075], [e0, FAIR_TOP - 0.006, 0.075]];
  const outline = roundPoly(pts.map(p => p.slice(0, 2)), pts.map(p => p[2]));
  const lift = 0.02, on = sideMap(c, t, lift);
  const paint = (u, y, cy) => film(wear(cy < 0.26 ? grime(skirt, y) : grime(maroon, y), u, y), y);
  d.add(face(sheet(slice(outline, [], [], [0.18, 0.26, 0.4, 0.55]), on, paint), V(0, 0, t)), 0xffffff, 'enamel');
  d.add(sweep(stations(outline, on, nrm), [[0, 0], [0, -lift - 0.004]], { loop: true, towards: [-1, 0] }), wear(grime(maroon, 0.45), ub, 0.45), 'enamel');
  d.box(X(ub), edge - 0.0125, Z + t * (HW + 0.013), e1 - e0 - 0.02, 0.025, 0.005, rubber, 'leaf');
  // Quarter-turn latches and the hinge along the top edge.
  for (const e of sides) {
    const u = ub + e * (FAIR - 0.08), y = FAIR_TOP - 0.09, p = on(u, y), n = sideNormal(y, t);
    d.add(turned([[0, 0], [0.02, 0], [0.022, 0.004], [0.016, 0.007], [0, 0.007]], 14, p, [p[0] + n.x, p[1] + n.y, p[2] + n.z]), 0xb5bcbf, 'stainless');
  }
  const yh = FAIR_TOP - 0.012;
  d.rod(on(ub - FAIR + 0.05, yh), on(ub + FAIR - 0.05, yh), 0.007, wear(grime(maroon, 0.7), ub, 0.7), 'enamel', 8);
}

// ---- Running gear behind the fairings ----
const WHEEL_DISC = [[0, 0.14], [0.075, 0.14], [0.09, 0.125], [0.13, 0.1], [0.215, 0.095], [0.225, 0.105], [0.225, 0.03], [0.13, 0.035], [0.09, 0.02], [0.075, 0], [0, 0]]
  .map(([r, h]) => [r * 0.9, h]);
const TYRE = [[0.222, 0.108], [0.262, 0.108], [0.272, 0.098], [0.278, 0.03], [0.283, 0.024], [0.3, 0.012], [0.302, 0.004], [0.296, 0], [0.222, 0], [0.222, 0.108]]
  .map(([r, h]) => [r * 0.9, h]);
// Each facing pair shares these fixing lines with the kick band.
const seatRuns = start => [[start + 0.08, start + 0.53, 1], [start + 1.13, start + 1.58, -1]];
// Seat podiums over the wheels: one per seat in the bogie bays, wide
// enough to cover each wheel where it rises above the floor.
function podiumSpans(seats) {
  const out = [];
  for (const { start, t } of seats) {
    if (!BOGIES.some(ub => Math.abs(start + 0.83 - ub) < 0.1)) continue;
    for (const [s0, s1] of seatRuns(start)) out.push({ a: s0 - 0.045, b: s1 + 0.045, t });
  }
  return out;
}
function bogie(c, ub) {
  const { d, level, X, Z } = c;
  for (const t of sides) {
    // Dark wheel well behind the arches up to the floor; the seat podiums
    // close it above, so the saloon is never seen through it.
    const zi = Z + t * 0.6, zo = Z + t * (HW + 0.01), x0 = X(ub - FAIR + 0.01), x1 = X(ub + FAIR - 0.01), y1 = TRAM.floor;
    const quad = (pts, want) => d.add(face(surface(pts.flat(), [0, 1, 2, 0, 2, 3]), want), 0x16191c, 'powder');
    quad([[x0, 0, zi], [x1, 0, zi], [x1, y1, zi], [x0, y1, zi]], V(0, 0, t));
    quad([[x0, 0, zi], [x0, y1, zi], [x0, y1, zo], [x0, 0, zo]], V(1, 0, 0));
    quad([[x1, 0, zi], [x1, y1, zi], [x1, y1, zo], [x1, 0, zo]], V(-1, 0, 0));
    for (const ua of [ub - AXLE, ub + AXLE]) {
      // Bright tyre and flange on a web dusted brown by the brakes. Only
      // the bottom of the wheel shows below the skirt.
      const a = [X(ua), WHEEL, Z + t * 0.655], b = [X(ua), WHEEL, Z + t * 0.8];
      d.add(turned(WHEEL_DISC, 8, a, b), 0x241f1c, 'paint');
      level.mesh(tyreSteel(level), turned(TYRE, 20, a, b), { cast: false });
      // The outer face of the tyre is dull with brake dust; only the tread shines.
      d.add(turned([[0.198, 0.1085], [0.246, 0.1085]], 20, a, b, true), 0x2e2924, 'paint');
      // Outboard axle box behind the skirt.
      d.add(turned([[0, 0], [0.085, 0], [0.085, 0.1], [0.072, 0.125], [0, 0.125]], 8, [X(ua), WHEEL, Z + t * 0.84], [X(ua), WHEEL, Z + t * 0.97]), 0x30353a, 'paint');
    }
    // Side frame between the axle boxes, kept under the floor, and the
    // magnetic track brake hung between the wheels just above the rail.
    d.box(X(ub), TRAM.floor - 0.06, Z + t * 0.905, 2 * AXLE - 0.17, 0.08, 0.12, 0x26292d, 'paint');
    d.box(X(ub), 0.05, Z + t * 0.72, 0.4, 0.06, 0.1, 0x2b2f32, 'paint');
    for (const s of sides) d.rod([X(ub + s * 0.14), 0.08, Z + t * 0.72], [X(ub + s * 0.14), TRAM.floor - 0.06, Z + t * 0.86], 0.012, 0x2b2f32, 'paint', 6);
    // Sand hose aimed at the rail ahead of the outer wheel.
    const us = ub - AXLE - ARCH + 0.05;
    d.pipe([[X(us + 0.02), 0.5, Z + t * 0.84], [X(us + 0.04), 0.25, Z + t * 0.76], [X(us + 0.09), 0.05, Z + t * 0.72]], 0.013, 0x15171a, 'enamel', 6, 8);
  }
}

// ---- Markings on the side ----
function bodyMarks(c, t) {
  const { d, put, lit, X, Z, number } = c;
  const yaw = t > 0 ? 0 : Math.PI;
  // Amber side markers and the fleet number at each end.
  for (const u of [-6.7, -2.25, 2.25, 6.7]) {
    d.add(turned([[0, 0], [0.03, 0], [0.032, 0.006], [0, 0.01]], 12, [X(u), 0.58, Z + t * HW], [X(u), 0.58, Z + t * 2]),
      glow(0xff7a10, 1.1), 'light');
  }
  // Fleet number painted 0.11 m high clear of the open end leaf, and the
  // night-line decal under each cab side window.
  const on = sideMap(c, t, 0.0008), out = V(0, 0, t);
  for (const k of sides) {
    const s = 0.11 / 6, s2 = 0.0055;
    d.add(face(lettering(FLEET[number] ?? '', (x, y) => on(k * 6.86 + t * x * s, 0.86 + y * s)), out), 0xe6e2d6, 'enamel');
    d.add(face(lettering('03 NIGHT LINE', (x, y) => on(k * 6.84 + t * x * s2, 1.04 + y * s2), 0.5), out), 0xe6e2d6, 'enamel');
  }
  const paint = (u, y) => film(wear(livery(u, y, y), u, y), y);
  // Rubbing strip at 0.40 m: 50 x 12 mm black rubber with a 4 mm aluminium
  // insert, carried across the fairings.
  const strip = [[0, -0.025], [0.006, -0.025], [0.012, -0.019], [0.012, 0.019], [0.006, 0.025], [0, 0.025]];
  const insert = [[0.0118, -0.002], [0.0135, -0.0015], [0.0135, 0.0015], [0.0118, 0.002]];
  const runs = [[-6.85, 6.85]];
  const cut = (a, b) => { for (let i = runs.length - 1; i >= 0; i--) { const [p, q] = runs[i]; if (b <= p || a >= q) continue; runs.splice(i, 1, ...[[p, a], [b, q]].filter(([m, n]) => n - m > 0.05)); } };
  for (const dc of TRAM.doors) cut(dc - 0.66, dc + 0.66);
  for (const ub of BOGIES) cut(ub - FAIR, ub + FAIR);
  for (const j of JOINTS) cut(j - JOINT - 0.03, j + JOINT + 0.03);
  const pieces = [...runs.map(r => [...r, 0]), ...BOGIES.map(ub => [ub - FAIR + 0.01, ub + FAIR - 0.01, 0.02])];
  for (const [a, b, lift] of pieces) {
    const m = sideMap(c, t, lift), path = [a, b].map(u => [V(...m(u, 0.4)), V(0, 0, t), V(0, 1, 0)]);
    d.add(sweep(path, strip, { towards: [1, 0] }), 0x0d0f11, 'leaf');
    d.add(sweep(path, insert, { towards: [1, 0] }), 0xb8bfc2, 'stainless');
  }
  // Grime streaks, 60-90 mm wide and 0.9 m long: from the lower window
  // corners, from each gutter end and from under each roof unit foot.
  const dirty = (base, u, u0, w, y, top, len, k) => {
    const across = 1 - smooth(w * 0.25, w * 0.5, Math.abs(u - u0));
    return base.clone().lerp(col(0x3a3026), k * across * (1 - smooth(len * 0.3, len, top - y)));
  };
  const lanes = (u0, w) => [u0 - w / 2, u0 - w / 4, u0 + w / 4, u0 + w / 2];
  c.windows.filter(w => w[2] === t && !w[3]).forEach(([w0, w1], i) => {
    for (const [u0, w] of [[w0 + 0.07, 0.06 + 0.01 * (i % 3)], [w1 - 0.07, 0.09 - 0.01 * (i % 2)]]) {
      const ys = [SILL, WAIST + 0.026, WAIST + 0.024, WAIST + 0.001, WAIST - 0.001, 0.85, 0.55, SILL - 0.9];
      d.add(patch(c, t, 0.0006, lanes(u0, w), ys, (u, y) => dirty(paint(u, y), u, u0, w, y, SILL, 0.9, 0.65)), 0xffffff, 'enamel');
    }
  });
  const top = ROOF.pts[6][1], ring = (u, y) => [X(u), y, Z + t * (halfWidth(y) + 0.003)];
  for (const k of sides) {
    const u0 = k * 6.72;
    const ys = [top, ...ROOF.pts.slice(1, 6).map(p => p[1]).reverse(), ROOF.top, TRAM.head + 0.03];
    d.add(patch(c, t, 0, lanes(u0, 0.08), ys, (u, y) => dirty(col(ivory), u, u0, 0.08, y, top, 0.9, 0.65), ring), 0xffffff, 'enamel');
  }
  // Under the roof units the streaks run down the fairing face.
  const face2 = (u, y) => [X(u), y, Z + t * (sideAt(y) + 0.0024)];
  // They stop at the window head; below it is glass.
  const high = ROOF.top + 0.335;
  for (const ub of HVAC) for (const e of sides) {
    const u0 = ub + e * 0.82, w = 0.07;
    d.add(patch(c, t, 0, lanes(u0, w), [high, ROOF.top, TRAM.head + 0.03], (u, y) => dirty(col(ivory), u, u0, w, y, high, 0.9, 0.65), face2), 0xffffff, 'enamel');
  }
  // A side destination display behind the glass by the middle door.
  const y = 2.33, v = sideAt(y);
  d.box(X(-1.55), y, Z + t * (v - 0.075), 1.0, 0.2, 0.02, black, 'enamel');
  lit('dest', X(-1.55), y, Z + t * (v - 0.062), 0.9, 0.16, yaw);
}

// ---- Cab ends: lofted nose, wrapped windscreen and brow ----
// Heights of the plan rows below the glass. The side skin uses the same
// rows for its front edge, so the seam between them closes exactly.
const NOSE_ROWS = [FOOT, 0.13, 0.145, 0.158, FOOT + TURN, 0.2, 0.26, 0.3, 0.34, 0.38, 0.42, 0.46, 0.5, 0.545, 0.575, 0.605,
  0.617, 0.623, 0.66, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.0, 1.05, WAIST, WAIST + 0.025, 1.16, 1.2];
const noseRows = (a, b) => NOSE_ROWS.filter(y => y >= a - 1e-9 && y <= b + 1e-9);
// Lamp pod layout per side, outward from the centre: v, radius, role.
const LAMPS = [[0.69, 0.045, 'high'], [0.875, 0.058, 'main'], [1.02, 0.05, 'tail']];
const POD = { v0: 0.57, v1: 1.1, y0: 0.785, y1: 0.945, lift: 0.04 };

function cabEnd(c, k) {
  const { d, level, put, lit, X, Z, lead, number } = c;
  const outer = k === lead, ang = k > 0 ? halfPi : -halfPi;
  const centre = V(X(k * 6.4), 1.6, Z), outward = m => m.clone().sub(centre);
  const at = (u, y, v) => [X(k * u), y, Z + v];
  const n = planRow(1).length;
  // A point on the nose from its plan, lifted along the surface normal.
  const onNose = (y, [u, v], lift = 0) => {
    if (!lift) return at(u, y, v);
    const m = noseNormal(y, v);
    return at(u + m.x * lift, y + m.y * lift, v + m.z * lift);
  };
  const zone = (ys, from = 0, to = n - 1, lift = 0) => {
    const plans = ys.map(planRow);
    return face(grid(ys.length, to - from + 1, (i, j) => onNose(ys[i], plans[i][from + j], lift)), outward);
  };
  // A step between the surface and a lifted or sunk band, along one row.
  const step = (y, from, to, lift, want) => {
    const plan = planRow(y);
    return face(grid(2, to - from + 1, (i, j) => onNose(y, plan[from + j], i ? lift : 0)), want);
  };
  const nose = (y, v, lift = 0) => onNose(y, [noseU(y, v), v], lift);
  const normal = (y, v) => { const m = noseNormal(y, v); return V(k * m.x, m.y, m.z); };
  const ys = (a, b) => ROOF.pts.map(p => p[1]).filter(y => y > a + 1e-3 && y < b - 1e-3);

  d.add(zone(noseRows(FOOT, 0.26)), grime(skirt, 0.12), 'enamel');
  // Bumper: a separate ivory moulding from 0.26 to 0.62 m standing 50 mm
  // proud with 30 mm rounded edges. It wraps round the corners and dies
  // into the side. Five aluminium anticlimber ribs across the top, rubber
  // buffers either side and the coupler hatch below.
  const proud = 0.05, rr = 0.03;
  const edge = [[0.26, 0], [0.26, proud - rr], [0.26 + rr * (1 - Math.SQRT1_2), proud - rr * (1 - Math.SQRT1_2)], [0.26 + rr, proud]];
  const rows = [...edge, [0.36, proud], [0.44, proud], [0.52, proud], ...edge.map(([y, l]) => [0.88 - y, l]).reverse()];
  const fade = (y, v) => 1 - smooth(0.72, 0.97, Math.abs(noseNormal(y, v).z));
  const lift = (y, v, l) => l * fade(y, v);
  {
    const pos = [], colors = [], idx = [];
    for (const [y, l] of rows) for (const [u, v] of planRow(y)) {
      pos.push(...onNose(y, [u, v], lift(y, v, l)));
      const k = col(ivory).clone().lerp(col(dirt), 0.32 * (1 - smooth(0.26, 0.58, y)));
      colors.push(k.r, k.g, k.b);
    }
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) {
      const q = i * n + j;
      idx.push(q, q + 1, q + n + 1, q, q + n + 1, q + n);
    }
    d.add(face(surface(pos, idx, colors), outward), 0xffffff, 'enamel');
  }
  const front = (y, v, extra = 0) => nose(y, v, lift(y, v, proud) + extra);
  for (const y of [0.5, 0.52, 0.54, 0.56, 0.58]) {
    const path = [];
    for (let v = -0.44; v <= 0.441; v += 0.11) path.push([V(...front(y, v)), V(0, 1, 0), normal(y, v)]);
    d.add(sweep(path, [[-0.005, 0], [-0.004, 0.006], [0.004, 0.006], [0.005, 0]]), 0xb8bfc2, 'stainless');
  }
  for (const v of [-0.55, 0.55]) {
    const p = front(0.43, v, 0.02), m = normal(0.43, v);
    d.box(p[0], p[1], p[2], 0.04, 0.08, 0.12, rubber, 'leaf', 0.012, Math.atan2(-m.z, m.x));
  }
  // Coupler hatch: shut line, two quarter-turn latches and a tow eye.
  // Resampled every 3 cm so the line follows the bow instead of cutting
  // under it.
  const hatch = resample(ccwLoop(roundPoly([[-0.21, 0.29], [0.21, 0.29], [0.21, 0.47], [-0.21, 0.47]], 0.03, 3)), 0.03);
  d.add(sweep(stations(hatch, (v, y) => front(y, v, 0.0012), (v, y) => normal(y, v)), [[-0.003, 0], [0.003, 0]], { loop: true, towards: [0, 1] }), black, 'enamel');
  for (const v of [-0.16, 0.16]) {
    const p = front(0.44, v), m = normal(0.44, v);
    d.add(turned([[0, 0], [0.014, 0], [0.014, 0.003], [0.011, 0.005], [0, 0.005]], 12, p, [p[0] + m.x, p[1] + m.y, p[2] + m.z]), 0xc4cacc, 'stainless');
  }
  const eye = front(0.33, 0, 0.012);
  d.add(new THREE.TorusGeometry(0.03, 0.007, 6, 16).rotateX(halfPi).translate(...eye), 0xc4cacc, 'stainless');
  d.add(zone([0.62, 0.623]), grime(maroon, 0.55), 'enamel');
  // The windscreen dips to 1.0 m on the centre line, down towards the lamp
  // pods, and rises to 1.2 m at the corners where it meets the side window
  // band. The livery bands under it dip with it. Rows are per column here.
  const ref = planRow(1.05), dip = j => 1 - smooth(0.62, 0.92, Math.abs(ref[j][1]));
  const foot = j => 1.2 - 0.2 * dip(j), waist = j => WAIST - 0.14 * dip(j);
  const warped = (rows, from = 0, to = n - 1, lift = 0) => face(grid(rows.length, to - from + 1, (i, j) => {
    const y = typeof rows[i] === 'number' ? rows[i] : rows[i](from + j);
    return onNose(y, planRow(y)[from + j], lift);
  }), outward);
  d.add(warped(noseRows(0.623, WAIST).map(r => j => 0.623 + (r - 0.623) * (waist(j) - 0.623) / (WAIST - 0.623))), maroon, 'enamel');
  d.add(warped([waist, j => waist(j) + 0.025]), pinstripe, 'enamel');
  d.add(warped([j => waist(j) + 0.025, j => (waist(j) + 0.025 + foot(j)) / 2, foot]), black, 'enamel');
  // Windscreen: one curved pane from pillar to pillar, black frit at the
  // pillars, along the head where the display shows through, and a thin
  // band along the foot where the wiper spindles come through, low enough
  // that the desk shows.
  const glassRows = [foot, j => (foot(j) + 1.45) / 2, 1.45, 1.7, 1.95, 2.2, 2.45, 2.62, ...ys(2.62, GLASS_TOP), GLASS_TOP];
  level.mesh(screenGlass(level), warped(glassRows, 1, n - 2), { cast: false });
  d.add(inflate(warped(glassRows, 0, 1), 0.002), black, 'enamel');
  d.add(inflate(warped(glassRows, n - 2, n - 1), 0.002), black, 'enamel');
  d.add(inflate(zone([2.86, 2.875, GLASS_TOP]), 0.002), black, 'enamel');
  d.add(inflate(warped([foot, j => foot(j) + 0.03, j => foot(j) + 0.06]), 0.002), black, 'enamel');
  d.add(zone([GLASS_TOP, ...ys(GLASS_TOP, ROOF.crown), ROOF.crown]), ivory, 'enamel');
  const brow = [ROOF.crown, ...ys(ROOF.crown, TRAM.roof)], plans = brow.map(planRow);
  d.add(face(grid(brow.length, n, (i, j) => onNose(brow[i], plans[i][j]),
    at(pillarAt(TRAM.roof), TRAM.roof, 0)), outward), 0x8a9193, 'powder');

  const badge = (outline, lift, color, kind = 'enamel', step = 0.05, holes = []) => {
    const vs = outline.map(p => p[0]), hs = outline.map(p => p[1]), xs = [], yy = [];
    for (let v = Math.min(...vs) + step; v < Math.max(...vs); v += step) xs.push(v);
    for (let y = Math.min(...hs) + step; y < Math.max(...hs); y += step) yy.push(y);
    const on = (v, y) => nose(y, v, lift);
    d.add(face(sheet(slice(outline, holes, xs, yy), on), outward), color, kind);
    const st = stations(ccwLoop(outline), on, (v, y) => normal(y, v));
    d.add(sweep(st, [[0, 0], [0, -lift - 0.003]], { loop: true, towards: [-1, 0] }), color, kind);
  };
  // Lamp pods: a black housing 40 mm proud of the nose, each lamp a
  // parabolic reflector 35 mm deep in a stainless bezel with its LED lens
  // at 0.85 r, all under one smoked domed cover; a running-light strip
  // below. Lamp openings are drawn true round on the curved corner.
  // The leading end shows dipped LED headlights, each a bright core in a
  // softly lit lens, with the outer lamps as dim position lights. The
  // trailing end shows the tail lamp and, as the car stands braked at the
  // stop, the brake lamp beside it, both red to the back of the bowl; its
  // headlamps are dark.
  // Saturated red, kept below the level where tone mapping turns it orange.
  const red = k2 => new THREE.Color(1, 0.012, 0.006).multiplyScalar(k2);
  const redLamp = { tail: 1.4, high: 1.15 };
  const lampColour = role => outer
    ? (role === 'tail' ? [0x3a1010, 'enamel'] : [glow(0xeef2ff, role === 'main' ? 1.3 : 0.8), 'light'])
    : (redLamp[role] ? [red(redLamp[role]), 'light'] : [0x121314, 'enamel']);
  // Headlamp bowls read dark when the lamps are off.
  const bowl = outer ? 0xd4d9db : 0x4c5154;
  for (const t of sides) {
    const yc = (POD.y0 + POD.y1) / 2, L = POD.lift;
    const pod = ccwLoop(roundPoly([[t * POD.v0, POD.y0], [t * POD.v1, POD.y0], [t * POD.v1, POD.y1], [t * POD.v0, POD.y1]], 0.06, 3));
    const holes = LAMPS.map(([v, r]) => {
      const sq = Math.abs(noseNormal(yc, t * v).x), ring = [];
      for (let i = 0; i < 16; i++) { const q = i / 16 * Math.PI * 2; ring.push([t * v + r * 1.12 * Math.cos(q) * sq, yc + r * 1.12 * Math.sin(q)]); }
      return ring;
    });
    badge(pod, L, 0x0b0d0f, 'paint', 0.05, holes);
    for (const [v, r, role] of LAMPS) {
      const p = nose(yc, t * v, L), m = normal(yc, t * v), q = [p[0] + m.x, p[1] + m.y, p[2] + m.z];
      const shine = !outer && redLamp[role];
      d.add(turned([[r * 1.12, 0], [r * 1.15, 0.003], [r * 1.06, 0.005], [r, 0.001]], 16, p, q, true), shine ? 0x7a1010 : bowl, 'stainless');
      d.add(turned([[r, 0], [r * 0.86, -0.009], [r * 0.66, -0.02], [r * 0.42, -0.03], [r * 0.25, -0.035]], 16, p, q, true),
        shine ? red(0.4) : bowl, shine ? 'light' : 'stainless');
      const [lens, kind] = lampColour(role);
      if (role === 'tail' && outer) level.mesh(redLens(level), turned(ridgedLens(r), 16, p, q, true), { cast: false });
      else d.add(turned([[0, -0.006], [r * 0.5, -0.0072], [r * 0.85, -0.0098]], 20, p, q, true), lens, kind);
      if (role === 'main' && outer) d.add(turned([[0, -0.0045], [r * 0.3, -0.005], [r * 0.36, -0.0058]], 16, p, q, true), glow(0xf4f7ff, 4), 'light');
    }
    // Smoked cover: 5 mm off the housing at its edge, domed 10 mm more.
    const hw = (POD.v1 - POD.v0) / 2, hh = (POD.y1 - POD.y0) / 2, vc = t * (POD.v0 + POD.v1) / 2;
    const dome = (v, y) => nose(y, v, L + 0.005 + 0.01 * Math.max(0, 1 - ((v - vc) / hw) ** 2) * Math.max(0, 1 - ((y - yc) / hh) ** 2));
    const xs = [], yy = [];
    for (let v = -hw + 0.06; v < hw; v += 0.06) xs.push(vc + v);
    for (let y = POD.y0 + 0.04; y < POD.y1; y += 0.04) yy.push(y);
    level.mesh(paneGlass(level, 0x15181b), face(sheet(slice(pod, [], xs, yy), dome), outward), { cast: false });
    // Running-light strip: white at the front, a red tail strip at the back.
    badge(ccwLoop(roundPoly([[t * 0.7, 0.752], [t * 0.9, 0.752], [t * 0.9, 0.772], [t * 0.7, 0.772]], 0.008, 2)), 0.004,
      outer ? glow(0xf4f7ff, 3) : red(1.6), 'light', 0.1);
    badge(ccwLoop(roundPoly([[t * 0.98, 0.975], [t * 1.1, 0.975], [t * 1.1, 1.01], [t * 0.98, 1.01]], 0.012, 2)), 0.004, glow(0xffa040, 0.5), 'light', 0.04);
    // Roof marker lamps at the brow corners.
    const pm = nose(2.97, t * 0.7, 0.004), nm = normal(2.97, t * 0.7);
    d.add(turned([[0, 0], [0.03, 0], [0.032, 0.01], [0, 0.016]], 12, pm, [pm[0] + nm.x, pm[1] + nm.y, pm[2] + nm.z]),
      outer ? glow(0xffe6c0, 2.5) : red(1.8), 'light');
  }
  const ph = nose(3.0, 0, 0.004), nh = normal(3.0, 0);
  d.add(turned([[0, 0], [0.05, 0], [0.05, 0.012], [0, 0.018]], 16, ph, [ph[0] + nh.x, ph[1] + nh.y, ph[2] + nh.z]),
    outer ? glow(0xfff3dc, 3) : 0x2b2b2b, outer ? 'light' : 'enamel');
  // Fleet number painted on the nose, 0.11 m high, read from the front.
  const s = 0.11 / 6;
  d.add(face(lettering(FLEET[number] ?? '', (x, y) => nose(0.705 + y * s, -k * x * s, 0.0008)), outward), 0xe6e2d6, 'enamel');
  // Black underframe set in under the nose.
  d.box(X(k * 6.92), 0.05, Z, 0.55, 0.07, 2.0, 0x07080a, 'paint');
  // Destination display behind the head of the windscreen, lit at both
  // ends as in service.
  const ud = noseU(2.87, 0) - 0.04;
  d.box(X(k * (ud - 0.04)), 2.74, Z, 0.04, 0.3, 1.7, 0x050607, 'enamel');
  lit('dest', X(k * ud), 2.74, Z, 1.5, 0.25, ang);
  // Mirrors on swan-neck arms at the pillars.
  for (const t of sides) {
    const ua = pillarAt(2.28) - 0.14, base = [X(k * ua), 2.28, Z + t * sideAt(2.28)];
    const tip = [X(k * (ua + 0.05)), 2.3, Z + t * (sideAt(2.28) + 0.28)];
    d.pipe([base, [X(k * (ua - 0.02)), 2.34, Z + t * (sideAt(2.28) + 0.1)], [X(k * (ua + 0.02)), 2.34, Z + t * (sideAt(2.28) + 0.22)], tip], 0.016, black, 'enamel', 8, 10);
    d.box(tip[0], 2.24, tip[2], 0.09, 0.26, 0.15, 0x16191c, 'enamel', 0.04);
    d.box(tip[0] - k * 0.047, 2.24, tip[2], 0.006, 0.22, 0.12, 0x5d6a72, 'glass');
  }
  // The droplet layer is one flat card per half, laid on the chord of the
  // curved glass across the swept area. The blades sweep a flat plane just
  // clear of the glass at the centre line; a spindle boss on the foot frit
  // carries each pivot out to that plane.
  const wipers = [];
  for (const t of sides) {
    const y = 1.85, va = 0.03, vb = 0.98, ua = noseU(y, va), ub = noseU(y, vb), yaw = Math.atan2(ua - ub, vb - va);
    put('drizzle', X(k * ((ua + ub) / 2 + 0.012)), y, Z + t * (va + vb) / 2, (vb - va) / Math.cos(yaw), 1.24, ang - k * t * yaw,
      { mirror: t > 0, wipe: true, pitch: -RAKE });
    const u = frontAt(WIPER.y) + 0.02 + 0.012 * (t > 0);
    wipers.push({ x: X(k * u), y: WIPER.y, z: Z + WIPER.z * t, side: t, tilt: k * RAKE });
    const us = noseU(WIPER.y, WIPER.z), reach = u - us;
    const p = at(us - 0.01, WIPER.y, t * WIPER.z);
    d.add(turned([[0, 0], [0.022, 0], [0.022, reach - 0.002], [0.016, reach + 0.008], [0, reach + 0.008]], 12, p, [p[0] + k, p[1], p[2]]), 0x15181b, 'enamel');
  }
  cabInterior(c, k);
  put.flat('shadow', X(k * (TRAM.half - 0.5)), 0.006, Z, 2.4, 0.9);
  return wipers;
}
const ccwLoop = pts => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a < 0 ? pts.slice().reverse() : pts;
};

// Driver's cab, after the Flexity Swift and Avenio cabs at Manchester,
// Nottingham and Edinburgh: a moulded desk across the cab with a raked
// instrument panel under a glare hood, two displays and a row of LED
// annunciators; the combined power and brake controller, a T-handle under
// the driver's left hand; the radio and its handset on the right; a CCTV
// monitor hung in the right-hand corner; a high-backed driver's seat on an
// air-sprung pedestal; and the bulkhead behind, with the door to the
// saloon. The leading cab is live and its displays light the desk, the
// seat and the back wall. The trailing cab stands dark with only its
// standby lamps lit.
function cabInterior(c, k) {
  const { d, level, X, Z } = c, F = TRAM.floor, C = TRAM.ceiling, inner = HW - WALL;
  const back = k * TRAM.cab, live = k === c.lead;
  // Across the cab, positive to the driver's left.
  const side = v => -k * v;
  const desk = new THREE.Shape([[6.6, 0.95], [7.3, 0.95], [7.36, 1.12], [7.3, 1.19], [7.05, 1.17], [6.72, 1.07]]
    .map(([u, y]) => new THREE.Vector2(X(k * u), y)));
  const g = new THREE.ExtrudeGeometry(desk, { depth: 2.0, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 1 });
  d.add(g.translate(0, 0, Z - 1.0), 0x40464c, 'powder');
  // Instrument panel raked 25 degrees towards the driver. Points on it are
  // given as (s up the slope, v across the cab).
  const rake = 25 * Math.PI / 180, P0 = V(X(k * 6.9), 1.165, Z);
  const up = V(k * Math.cos(rake), Math.sin(rake), 0), out = V(-k * Math.sin(rake), Math.cos(rake), 0);
  const at = (s, v, h = 0) => P0.clone().addScaledVector(up, s).addScaledVector(out, 0.03 + h).add(V(0, 0, v));
  const flat = (s, v, w, dv, h, color, kind) => { const p = at(s, v, h / 2); d.box(p.x, p.y, p.z, w, h, dv, color, kind, 0, 0, 0, k * rake); };
  // The panel is deep enough to sink into the desk top beneath it.
  const body = at(0, 0, -0.06);
  d.box(body.x, body.y, body.z, 0.4, 0.12, 1.36, 0x23282d, 'powder', 0, 0, 0, k * rake);
  // A glare hood over the displays, closed at the front by the binnacle's
  // face: the dark brow seen through the windscreen.
  d.box(X(k * 6.99), 1.305, Z, 0.24, 0.018, 1.1, 0x23282c, 'powder', 0.008);
  d.box(X(k * 7.105), 1.235, Z, 0.014, 0.14, 1.1, 0x2c3237, 'powder');
  // Two displays flush in 12 mm bezels: a near-black interface with thin
  // dim rules and a row of soft keys under each. In the dark cab they sleep.
  for (const v of [side(0.22), side(-0.2)]) {
    flat(0.03, v, 0.224, 0.284, 0.008, 0x111417, 'enamel');
    flat(0.03, v, 0.2, 0.26, 0.0092, live ? glow(0x10222c, 1.5) : 0x07090a, live ? 'light' : 'enamel');
    if (live) {
      for (const [ds, dv, w, dw, tone] of [[0.07, 0, 0.004, 0.22, 0x2a4048], [0.02, -0.05, 0.03, 0.1, 0x1a2a2e], [-0.04, 0.03, 0.004, 0.16, 0x2a4048], [0.02, 0.07, 0.012, 0.05, 0x3a4a2e]]) {
        flat(0.03 + ds, v + dv, w, dw, 0.0096, glow(tone, 1), 'light');
      }
    }
    for (let i = 0; i < 5; i++) flat(-0.088, v - 0.1 + i * 0.05, 0.016, 0.034, 0.006, 0x2a2f34, 'laminate');
  }
  // Annunciators above the displays: square LEDs, mostly green, two amber
  // and a dim red. The trailing desk shows two amber standby lamps.
  const leds = [0x3aff7a, 0x3aff7a, 0xffa22e, 0, 0x3aff7a, 0, 0xff2a1a, 0x3aff7a, 0xffa22e, 0, 0x3aff7a, 0x3aff7a, 0];
  leds.forEach((hue, i) => {
    const v = side(0.45 - i * 0.075), on = hue && (live || i === 2 || i === 8);
    flat(0.172, v, 0.012, 0.016, 0.004, on ? glow(hue, hue === 0xff2a1a ? 0.6 : 1.3) : 0x14171a, on ? 'light' : 'enamel');
  });
  // Push-buttons on two recessed sub-panels: rubber caps in chrome collars,
  // with only three indicator LEDs lit.
  const collar = [[0.022, 0.0005], [0.0165, 0.004]], cap = [[0.016, 0.002], [0.016, 0.008], [0, 0.009]];
  for (const [j, v0] of [[0, side(0.22)], [1, side(-0.2)]]) {
    flat(-0.15, v0, 0.09, 0.3, 0.001, 0x22272c, 'powder');
    for (const [ds, dv, w, dw] of [[0.047, 0, 0.006, 0.31], [-0.047, 0, 0.006, 0.31], [0, 0.153, 0.1, 0.006], [0, -0.153, 0.1, 0.006]]) {
      flat(-0.15 + ds, v0 + dv, w, dw, 0.004, 0x4a525a, 'powder');
    }
    for (let i = 0; i < 5; i++) {
      const v = v0 + (i - 2) * 0.055, a = at(-0.16, v, 0.001).toArray(), b = at(-0.16, v, 1).toArray();
      d.add(turned(collar, 12, a, b), 0xc4cacc, 'stainless');
      d.add(turned(cap, 12, a, b), [0x15181b, 0x2a2f34, 0x5a1414, 0x15181b, 0x1f3a26][(i + j) % 5], 'laminate');
    }
    for (let i = 0; i < (j ? 1 : 2); i++) {
      const v = v0 + (i - 0.5) * 0.11, a = at(-0.122, v, 0.001).toArray();
      d.add(turned([[0.005, 0], [0, 0.002]], 8, a, at(-0.122, v, 1).toArray()), live ? glow([0x3aff7a, 0xffb02e, 0xf4f7ff][i + 2 * j], 1.4) : 0x1a1d20, live ? 'light' : 'laminate');
    }
  }
  // Illuminated push-buttons on the desk top under the windscreen: door
  // release left and right, the bell and the hazard lamps. Lit domes, so
  // they show through the glass as small points of colour.
  for (const [v, hue] of [[0.56, 0x3aff7a], [0.48, 0x3aff7a], [-0.48, 0xffa22e], [-0.56, 0x3aff7a]]) {
    const p = [X(k * 7.2), 1.183, Z + side(v)];
    d.add(turned([[0.016, 0], [0.016, 0.008], [0, 0.008]], 10, p, [p[0], 2, p[2]]), 0x1b1f23, 'powder');
    const q = [p[0], p[1] + 0.008, p[2]], lit = live || v === -0.48;
    d.add(turned([[0.011, 0], [0.011, 0.004], [0.006, 0.008], [0, 0.009]], 10, q, [q[0], 2, q[2]]),
      lit ? glow(hue, live ? 1.2 : 0.7) : 0x2a2e31, lit ? 'light' : 'laminate');
  }
  // Red mushroom stop and the speedometer.
  d.add(turned([[0.012, 0], [0.012, 0.02], [0.03, 0.022], [0.03, 0.03], [0.022, 0.038], [0, 0.04]], 12, at(-0.1, side(0.56)).toArray(), at(-0.1, side(0.56), 1).toArray()), 0xd01818, 'enamel');
  d.add(turned([[0.05, 0], [0.058, 0.004], [0.058, 0.012], [0.05, 0.012]], 16, at(0.04, side(-0.52)).toArray(), at(0.04, side(-0.52), 1).toArray()), 0xd4d9db, 'stainless');
  flat(0.04, side(-0.52), 0.096, 0.096, 0.004, live ? glow(0x0c1214, 1) : 0x0c0e10, live ? 'light' : 'enamel');
  const needle = at(0.04, side(-0.52), 0.006);
  d.rod(needle, needle.clone().addScaledVector(up, 0.03).add(V(0, 0, side(0.02))), 0.002, live ? glow(0xff6a2a, 1.2) : 0x5a2a16, live ? 'light' : 'enamel', 4);
  // Master controller under the driver's left hand: a quadrant housing on
  // the desk wing, a rubber gaiter in the slot and the lever pulled back
  // into the brake notch, topped by a T-grip with its deadman collar.
  const mc = V(X(k * 6.84), 1.13, Z + side(0.72)), slope = k * 0.29;
  d.box(mc.x, mc.y, mc.z, 0.28, 0.07, 0.15, 0x1b1f23, 'powder', 0.025, 0, 0, slope);
  d.box(mc.x - k * 0.01, mc.y + 0.035, mc.z, 0.2, 0.002, 0.018, 0x050607, 'metal', 0, 0, 0, slope);
  const stem = V(mc.x - k * 0.01, mc.y + 0.034, mc.z), grip = V(mc.x - k * 0.06, mc.y + 0.16, mc.z);
  d.rod(stem, stem.clone().lerp(grip, 0.28), 0.028, 0x101214, 'rubber', 10, 0.012);
  d.rod(stem, grip, 0.011, 0xb7bfc3, 'stainless', 8);
  d.rod(grip.clone().lerp(stem, 0.16), grip.clone().lerp(stem, 0.04), 0.015, 0xd9a21c, 'enamel', 10);
  d.rod([grip.x, grip.y, grip.z - 0.07], [grip.x, grip.y, grip.z + 0.07], 0.016, 0x121416, 'leaf', 10);
  // Radio on the right: the control head with its small green display and
  // the handset in a cradle on the desk wing.
  const rv = Z + side(-0.74);
  d.box(X(k * 6.93), 1.13, rv, 0.12, 0.08, 0.15, 0x1d2125, 'powder', 0.01, 0, 0, -k * rake);
  d.box(X(k * 6.874), 1.155, rv, 0.004, 0.025, 0.07, live ? glow(0x8fe07a, 0.45) : 0x0e1210, live ? 'light' : 'enamel', 0, 0, 0, -k * rake);
  d.box(X(k * 6.82), 1.115, rv, 0.22, 0.03, 0.07, 0x15181b, 'powder', 0.008, 0, 0, slope);
  d.box(X(k * 6.815), 1.147, rv, 0.2, 0.036, 0.052, 0x0d0f11, 'laminate', 0.016, 0, 0, slope);
  // CCTV monitor in the right-hand top corner, tilted down at the driver:
  // the door cameras in four panes.
  {
    const M = V(X(k * 6.85), 2.25, Z + side(-0.8));
    const m4 = new THREE.Matrix4().compose(M, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(0.8 * k, -0.4 * k), -0.38, 'YXZ')), V(1, 1, 1));
    const part = (w, h, dx, x, y, z, color, kind) => d.add(new THREE.BoxGeometry(dx, h, w).translate(x, y, z).applyMatrix4(m4), color, kind);
    part(0.3, 0.22, 0.06, 0, 0, 0, 0x16191c, 'powder');
    part(0.26, 0.18, 0.004, 0.031, 0, 0, 0x060708, 'enamel');
    if (live) {
      for (const [i, hue] of [0x47555b, 0x3a464b, 0x424e52, 0x394449].entries()) {
        part(0.124, 0.084, 0.004, 0.0335, (i < 2 ? 1 : -1) * 0.044, (i % 2 ? 1 : -1) * 0.064, glow(hue, 0.55), 'light');
      }
    }
    d.rod([M.x, M.y + 0.06, M.z], [M.x, C - 0.02, M.z], 0.012, 0x2c3238, 'metal', 6);
  }
  // Cab floor, ceiling, side linings and the sun blind cassette.
  // Floor and ceiling plates cut to the plan of the nose, so neither shows
  // through the curved glass.
  const plate = (y, thick, inset) => {
    const row = planRow(y).filter(([u]) => u > TRAM.cab + 0.05), w = halfWidth(y);
    const pts = [[TRAM.cab, -inner], ...row.map(([u, v]) => [u - inset, v * (inner - 0.01) / w]), [TRAM.cab, inner]];
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(ccwLoop(pts).map(([u, v]) => new THREE.Vector2(u, v))), { depth: thick, bevelEnabled: false });
    g.deleteAttribute('uv');
    g.rotateX(halfPi).scale(k, 1, 1).translate(X(0), y + thick / 2, Z);
    g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    const mid = V(X(k * 6.6), y, Z);
    return face(g, m => m.clone().sub(mid));
  };
  d.add(plate(0.43, 0.02, 0.04), 0x23282c, 'stone');
  d.add(plate(C - 0.02, 0.03, 0.05), 0x202529, 'enamel');
  // The back of the destination display hangs below the ceiling at the
  // head of the glass: a grey housing with a vented access cover, two
  // quarter-turn latches and a service label.
  const ud = noseU(2.87, 0) - 0.04;
  d.box(X(k * (ud - 0.13)), C - 0.06, Z, 0.16, 0.06, 1.5, 0x3a4046, 'powder', 0.008);
  for (let i = 0; i < 9; i++) d.box(X(k * (ud - 0.13)), C - 0.0905, Z + (i - 4) * 0.12, 0.09, 0.002, 0.006, 0x0c0e10, 'metal');
  for (const v of [-0.62, 0.62]) d.add(turned([[0.012, 0], [0.012, 0.003], [0, 0.004]], 8, [X(k * (ud - 0.13)), C - 0.09, Z + v], [X(k * (ud - 0.13)), 0, Z + v]), 0xb5bcbf, 'stainless');
  d.box(X(k * (ud - 0.13)), C - 0.0905, Z + 0.68 * k, 0.05, 0.002, 0.08, 0xd8dbd2, 'laminate');
  const ub = noseU(2.58, 0) - 0.07;
  d.rod([X(k * ub), 2.58, Z - 0.95], [X(k * ub), 2.58, Z + 0.95], 0.025, 0x15181b, 'enamel', 8);
  // Sun blinds: dark smoked mesh, the driver's half pulled a quarter down,
  // the other rolled up, each with a bar along its foot.
  d.box(X(k * (ub - 0.01)), 2.47, Z + side(0.42), 0.003, 0.2, 0.98, 0x1d2023, 'rubber');
  d.box(X(k * (ub - 0.01)), 2.365, Z + side(0.42), 0.016, 0.016, 0.98, 0x15181b, 'metal');
  d.box(X(k * (ub - 0.01)), 2.548, Z + side(-0.5), 0.016, 0.016, 0.9, 0x15181b, 'metal');
  // A warm dome light over the desk, off at night so the glass stays dark.
  d.add(turned([[0, -0.012], [0.07, -0.01], [0.085, 0]], 12, [X(k * 6.7), C - 0.035, Z], [X(k * 6.7), C - 1, Z]), 0xd9dcd8, 'laminate');
  d.add(turned([[0, -0.0135], [0.062, -0.0115]], 12, [X(k * 6.7), C - 0.035, Z], [X(k * 6.7), C - 1, Z], true), 0x8d8a80, 'laminate');
  for (const t of sides) {
    const outline = roundPoly([[k * 6.06, 0.43], [k * (pillarAt(0.43) - 0.06), 0.43], [k * (pillarAt(2.52) - 0.06), 2.52], [k * 6.06, 2.52]], 0);
    const win = c.windows.filter(w => w[2] === t && w[3] && Math.sign(w[0]) === k).map(w => aperture(w[0], w[1], true));
    d.add(face(sheet(slice(ccwLoop(outline), win, [], [WAIST]), sideMap(c, t, -WALL)), V(0, 0, -t)), 0x30363b, 'enamel');
  }
  driverSeat(c, k);
  bulkhead(c, k);
  // A route diagram below the cab light at the same 2:1 aspect as the
  // platform map, in a shallow aluminium frame facing into the saloon.
  const mx = X(back - k * 0.046), my = 1.22, mz = Z - 0.35;
  d.box(mx + k * 0.005, my, mz, 0.008, 0.42, 0.84, panel, 'laminate');
  c.lit('netmap', mx, my, mz, 0.84, 0.42, -k * halfPi, undefined, 0.46);
  for (const s of sides) {
    d.box(mx, my + s * 0.22, mz, 0.012, 0.02, 0.84, alu, 'metal');
    d.box(mx, my, mz + s * 0.43, 0.012, 0.46, 0.02, alu, 'metal');
  }
}

// High-backed driver's seat on an air-sprung pedestal, after the Grammer
// and Isringhausen seats in UK tram cabs: charcoal fabric over a moulded
// pan and back with side bolsters, a separate headrest, two flip-up
// armrests and the height lever. The back is raked 12 degrees.
function driverSeat(c, k) {
  const { d, X, Z } = c, base = TRAM.cab + 0.43, floor = 0.44, fabric = 0x2b3035, trim = 0x1b1f23;
  const lean = 12 * Math.PI / 180, x = u => X(k * (base + u));
  d.box(x(0.06), floor + 0.015, Z, 0.4, 0.03, 0.4, 0x24282c, 'metal', 0.01);
  d.rod([x(0.06), floor + 0.03, Z], [x(0.06), floor + 0.26, Z], 0.075, 0x0f1113, 'rubber', 10);
  d.rod([x(0.06), floor + 0.24, Z], [x(0.06), floor + 0.33, Z], 0.05, 0x3a4046, 'metal', 8);
  d.box(x(0.1), floor + 0.35, Z, 0.44, 0.05, 0.44, 0x24282c, 'metal', 0.01);
  d.box(x(0.33), floor + 0.33, Z + 0.24, 0.12, 0.012, 0.02, 0x9aa1a4, 'metal');
  // Seat pan with a raised front edge and bolsters.
  d.box(x(0.13), floor + 0.425, Z, 0.5, 0.1, 0.5, fabric, 'leaf', 0.04);
  for (const e of sides) d.box(x(0.13), floor + 0.47, Z + e * 0.22, 0.46, 0.05, 0.08, trim, 'leaf', 0.022);
  // Back, raked: centre pad, side bolsters standing 50 mm proud, headrest.
  const backAt = (h, fwd = 0) => [x(-0.12 - Math.sin(lean) * h + fwd), floor + 0.47 + Math.cos(lean) * h];
  const [bx, by] = backAt(0.38);
  d.box(bx, by, Z, 0.12, 0.74, 0.5, fabric, 'leaf', 0.045, 0, 0, k * lean);
  for (const e of sides) {
    const [sx, sy] = backAt(0.3, 0.04);
    d.box(sx, sy, Z + e * 0.215, 0.1, 0.56, 0.08, trim, 'leaf', 0.03, 0, 0, k * lean);
  }
  const [hx, hy] = backAt(0.88, 0.01);
  d.box(hx, hy, Z, 0.1, 0.2, 0.3, fabric, 'leaf', 0.04, 0, 0, k * lean);
  for (const e of [-0.09, 0.09]) {
    const [px, py] = backAt(0.76);
    d.rod([px, py, Z + e], [px, py + 0.07, Z + e], 0.006, 0x9aa1a4, 'metal', 6);
  }
  // Armrests on pivots at the back frame.
  for (const e of sides) {
    d.box(x(0.0), floor + 0.68, Z + e * 0.3, 0.3, 0.05, 0.06, trim, 'leaf', 0.02);
    d.box(x(-0.08), floor + 0.6, Z + e * 0.3, 0.05, 0.14, 0.04, 0x2c3238, 'metal');
  }
  // In the live cab the desk displays light the front of the seat: a cool
  // glow on the back pad, the headrest and the cushion.
  if (k === c.lead) {
    const lit = new THREE.Color(0.011, 0.0135, 0.015), n = V(k * Math.cos(lean), Math.sin(lean), 0);
    for (const [[cx, cy], t, h, w, s] of [[backAt(0.38), 0.061, 0.6, 0.38, 1], [backAt(0.88, 0.01), 0.051, 0.12, 0.22, 0.75]]) {
      d.box(cx + n.x * t, cy + n.y * t, Z, 0.002, h, w, lit.clone().multiplyScalar(s), 'light', 0, 0, 0, k * lean);
    }
    d.box(x(0.15), floor + 0.476, Z, 0.36, 0.002, 0.36, lit.clone().multiplyScalar(0.7), 'light');
  }
}

// The cab's back wall. A cab door with a small wired window and a glazed
// light whose roller blind the driver has pulled down for the night, so the
// lit saloon shows through the windscreen only as the door's window. In the
// empty cab at the trailing end the blind is rolled up and the lit saloon
// shows the seat and desk against it from behind. The wall is dark grey
// moulding with an equipment cabinet, a fire extinguisher by the door and
// the driver's high-visibility vest on a hook. Colliders are unchanged: the
// wall stays solid and the light stays glass.
const DOOR = { v0: 0.2, v1: 0.9, top: 2.1 }, PORT = { v0: 0.43, v1: 0.67, y0: 1.5, y1: 1.92 };
const LIGHT = { v0: -0.8, v1: 0.1, y0: 1.5, y1: 2.2 };
const rect = (v0, v1, y0, y1) => [[v0, y0], [v1, y0], [v1, y1], [v0, y1]];
// What lights the back wall of a cab at night: a near-black wall, the cool
// glow of the desk displays in a pool round the seat (which shades it), and
// the CCTV monitor high in the driver's right-hand corner. A dark cab has
// only its standby lamps.
function cabGlow(v, y, k, live) {
  const near = 0.5 / (0.5 + v * v + 1.6 * (y - 1.2) ** 2);
  const shade = 1 - 0.7 * smooth(0.05, 0, Math.max(Math.abs(v) - 0.27, y - 1.84));
  const g = near * near * shade * (live ? 1 : 0.12);
  const m = live ? 0.12 / (0.12 + (v - 0.86 * k) ** 2 + (y - 2.15) ** 2) : 0;
  const dark = 0.0085 + 0.0025 * (1 - smooth(0.6, 2.5, y));
  return new THREE.Color(dark + 0.022 * g + 0.006 * m, dark * 1.03 + 0.026 * g + 0.007 * m, dark * 1.07 + 0.029 * g + 0.0078 * m);
}
function bulkhead(c, k) {
  const { d, level, X, Z } = c, F = TRAM.floor, C = TRAM.ceiling, inner = HW - WALL, back = k * TRAM.cab, live = k === c.lead;
  const wall = (off, a = 0) => (v, y) => [X(back + k * off), y, Z + v + a];
  const cuts = [-1.15, -0.8, -0.4, 0, 0.1, 0.2, 0.43, 0.67, 0.9], rows = [0.8, 1.1, 1.3, 1.5, 1.92, 2.2];
  // Saloon face: pale laminate round the light and the door's window.
  d.add(face(sheet(slice(rect(-inner, inner, F, C), [rect(LIGHT.v0, LIGHT.v1, LIGHT.y0, LIGHT.y1), rect(PORT.v0, PORT.v1, PORT.y0, PORT.y1)]),
    wall(-0.035)), V(-k, 0, 0)), panel, 'laminate');
  // Cab face: lit only by the desk.
  d.add(face(sheet(slice(rect(-inner, inner, F, C), [rect(LIGHT.v0, LIGHT.v1, LIGHT.y0, LIGHT.y1), rect(PORT.v0, PORT.v1, PORT.y0, PORT.y1)], cuts, rows),
    wall(0.035), (v, y) => cabGlow(v, y, k, live)), V(k, 0, 0)), 0xffffff, 'light');
  // Reveals of the glazed light, and its glass.
  for (const y of [LIGHT.y0, LIGHT.y1]) d.box(X(back), y, Z - 0.35, 0.08, 0.04, 0.94, black, 'enamel');
  for (const v of [LIGHT.v0, LIGHT.v1]) d.box(X(back), 1.85, Z + v, 0.08, LIGHT.y1 - LIGHT.y0 - 0.04, 0.04, black, 'enamel');
  level.mesh(paneGlass(level, SIDE_GLASS), new THREE.PlaneGeometry(0.9, 0.7).rotateY(k > 0 ? -halfPi : halfPi).translate(X(back - k * 0.05), 1.85, Z - 0.35), { cast: false });
  // Roller blind on the cab side: cassette, fabric drawn to the sill (or
  // rolled up to 60 mm under the cassette), a weighted bottom bar, guide
  // channels and a pull tab.
  const bv = [LIGHT.v0 - 0.04, LIGHT.v1 + 0.04], foot = live ? LIGHT.y0 + 0.03 : LIGHT.y1 - 0.06;
  d.box(X(back + k * 0.075), LIGHT.y1 + 0.03, Z + (bv[0] + bv[1]) / 2, 0.06, 0.07, bv[1] - bv[0] + 0.04, 0x1d2226, 'powder', 0.012);
  d.add(face(sheet(slice(rect(bv[0] + 0.02, bv[1] - 0.02, foot, LIGHT.y1), [], [-0.4, 0], [1.7, 1.9].filter(y => y > foot)),
    wall(0.062), (v, y) => cabGlow(v, y, k, live).multiplyScalar(1.6)), V(k, 0, 0)), 0xffffff, 'light');
  // Its back, seen through the glass from the saloon.
  d.add(face(sheet(slice(rect(bv[0] + 0.02, bv[1] - 0.02, foot, LIGHT.y1)), wall(0.06)), V(-k, 0, 0)), 0x2b3136, 'laminate');
  d.rod([X(back + k * 0.066), foot, Z + bv[0] + 0.02], [X(back + k * 0.066), foot, Z + bv[1] - 0.02], 0.009, alu, 'metal', 8);
  for (const v of bv) d.box(X(back + k * 0.058), (LIGHT.y0 + LIGHT.y1) / 2, Z + v, 0.03, LIGHT.y1 - LIGHT.y0 + 0.06, 0.02, 0x1d2226, 'powder');
  d.box(X(back + k * 0.07), foot - 0.035, Z - 0.35, 0.008, 0.05, 0.03, 0x15181b, 'leaf', 0.004);
  // Cab door: a flush leaf in a rubber seal, a 0.24 x 0.42 m wired window,
  // lever handle, cylinder lock, hinges and a stainless kick plate.
  const seal = 0.012, leafOff = 0.039;
  for (const side of [-1, 1]) {
    const off = side < 0 ? -leafOff : leafOff, col = side < 0 ? 0xb4bbbf : null;
    const outline = rect(DOOR.v0 + seal, DOOR.v1 - seal, F + 0.01, DOOR.top - seal);
    const g = face(sheet(slice(outline, [rect(PORT.v0, PORT.v1, PORT.y0, PORT.y1)], [PORT.v0, PORT.v1], [1.1, 1.3, PORT.y0, PORT.y1]), wall(off),
      col ? null : (v, y) => cabGlow(v, y, k, live).multiplyScalar(1.25)), V(k * side, 0, 0));
    if (col) d.add(g, col, 'laminate'); else d.add(g, 0xffffff, 'light');
    // The seal: a dark gap round three sides of the leaf.
    const sx = X(back + k * (off + side * 0.0005));
    for (const v of [DOOR.v0 + seal / 2, DOOR.v1 - seal / 2]) d.box(sx, (F + DOOR.top) / 2, Z + v, 0.006, DOOR.top - F, seal, 0x0c0d0e, 'rubber');
    d.box(sx, DOOR.top - seal / 2, Z + (DOOR.v0 + DOOR.v1) / 2, 0.006, seal, DOOR.v1 - DOOR.v0 - 2 * seal, 0x0c0d0e, 'rubber');
    // Window gasket.
    const st = stations(ccwLoop(roundPoly(rect(PORT.v0, PORT.v1, PORT.y0, PORT.y1), 0.015, 2)), wall(off), () => V(k * side, 0, 0));
    d.add(sweep(st, [[-0.004, 0.004], [0.014, 0.004], [0.016, -0.002], [0.016, -0.01], [-0.004, -0.01]], { loop: true, shut: true }), rubber, 'rubber');
  }
  // Window reveal through the wall and its wired glass.
  const rv = stations(ccwLoop(rect(PORT.v0, PORT.v1, PORT.y0, PORT.y1)), wall(0), () => V(k, 0, 0));
  d.add(sweep(rv, [[0, -leafOff], [0, leafOff]], { loop: true, towards: [1, 0] }), 0x2a2f33, 'enamel');
  level.mesh(paneGlass(level, SIDE_GLASS), new THREE.PlaneGeometry(PORT.v1 - PORT.v0, PORT.y1 - PORT.y0).rotateY(k > 0 ? -halfPi : halfPi)
    .translate(X(back), (PORT.y0 + PORT.y1) / 2, Z + (PORT.v0 + PORT.v1) / 2), { cast: false });
  const wires = [];
  for (const e of sides) {
    const x = X(back + e * k * 0.001), n = V(e * k, 0, 0);
    for (let v = PORT.v0 + 0.02; v < PORT.v1; v += 0.025) wires.push([V(x, (PORT.y0 + PORT.y1) / 2, Z + v), n, 0.0012, PORT.y1 - PORT.y0]);
    for (let y = PORT.y0 + 0.02; y < PORT.y1; y += 0.025) wires.push([V(x, y, Z + (PORT.v0 + PORT.v1) / 2), n, PORT.v1 - PORT.v0, 0.0012]);
  }
  d.add(tiles(wires), 0x6c7377, 'metal');
  // Lever handle and lock on the saloon face, a pull handle on the cab face.
  const sal = X(back - k * leafOff), out = V(-k, 0, 0), hv = DOOR.v0 + 0.08, hy = 1.08;
  d.add(turned([[0.028, 0], [0.028, 0.006], [0.02, 0.012], [0, 0.013]], 16, [sal, hy, Z + hv], [sal + out.x, hy, Z + hv]), chrome, 'stainless');
  d.rod([sal - k * 0.01, hy, Z + hv], [sal - k * 0.055, hy, Z + hv], 0.009, chrome, 'stainless', 10);
  d.rod([sal - k * 0.055, hy, Z + hv - 0.005], [sal - k * 0.058, hy - 0.01, Z + hv + 0.12], 0.011, chrome, 'stainless', 10);
  d.add(turned([[0.016, 0], [0.016, 0.008], [0.011, 0.011], [0, 0.011]], 14, [sal, hy - 0.1, Z + hv], [sal + out.x, hy - 0.1, Z + hv]), chrome, 'stainless');
  d.box(sal - k * 0.011, hy - 0.1, Z + hv, 0.002, 0.012, 0.003, 0x15181b, 'metal');
  const cabX = X(back + k * leafOff);
  d.rod([cabX + k * 0.04, hy - 0.1, Z + hv], [cabX + k * 0.04, hy + 0.1, Z + hv], 0.011, 0x3a4046, 'metal', 8);
  for (const dy of [-0.1, 0.1]) d.rod([cabX, hy + dy, Z + hv], [cabX + k * 0.04, hy + dy, Z + hv], 0.008, 0x3a4046, 'metal', 6);
  for (const y of [0.55, 1.2, 1.85]) d.rod([sal, y - 0.06, Z + DOOR.v1 - 0.004], [sal, y + 0.06, Z + DOOR.v1 - 0.004], 0.009, 0x8e979b, 'stainless', 8);
  d.box(sal - k * 0.002, F + 0.13, Z + (DOOR.v0 + DOOR.v1) / 2, 0.003, 0.22, DOOR.v1 - DOOR.v0 - 2 * seal - 0.02, 0xb8bfc2, 'stainless');
  // On the cab face: the equipment cabinet below the light, a louvred door
  // with a square-key lock; the extinguisher in its bracket by the door;
  // and the vest on a hook beside the light, its silver bands catching
  // what light there is.
  const cf = X(back + k * 0.035), shade = (v, y, s) => cabGlow(v, y, k, live).multiplyScalar(s);
  const glowBox = (v, y, dv, h, depth, s) => d.box(cf + k * depth / 2, y, Z + v, depth, h, dv, shade(v, y, s), 'light');
  glowBox(-0.78, 0.92, 0.74, 0.78, 0.03, 1.35);
  for (let i = 0; i < 7; i++) glowBox(-0.78, 0.68 + i * 0.022, 0.5, 0.008, 0.034, 0.35);
  for (const [v, y, dv, h] of [[-0.78, 1.305, 0.74, 0.006], [-0.78, 0.535, 0.74, 0.006], [-1.146, 0.92, 0.006, 0.78], [-0.414, 0.92, 0.006, 0.78]]) glowBox(v, y, dv, h, 0.034, 0.3);
  d.box(cf + k * 0.035, 1.12, Z - 0.48, 0.008, 0.03, 0.03, 0x6c7377, 'metal');
  const ex = [X(back + k * 0.11), F + 0.15, Z + 1.06];
  d.add(turned([[0, 0], [0.055, 0], [0.058, 0.01], [0.058, 0.36], [0.045, 0.4], [0.02, 0.42], [0, 0.42]], 10, ex, [ex[0], 2, ex[2]]), 0xb01a16, 'enamel');
  d.box(ex[0], F + 0.45, ex[2], 0.08, 0.05, 0.03, 0x15181b, 'metal');
  d.rod([ex[0], F + 0.46, ex[2] - 0.01], [ex[0] + k * 0.07, F + 0.32, ex[2] - 0.02], 0.009, 0x101214, 'rubber', 6);
  d.box(cf + k * 0.012, F + 0.3, ex[2], 0.024, 0.06, 0.13, 0x2c3238, 'metal');
  const hook = [cf + k * 0.03, 1.96, Z - 1.0];
  d.rod([cf, hook[1], hook[2]], hook, 0.006, 0x8e979b, 'stainless', 6);
  const vest = (y0, y1, a, b, color, kind, lift) => d.add(face(sheet(slice(roundPoly([[a, y0], [b, y0], [b + 0.02, y1], [a - 0.02, y1]], 0.02, 2)),
    (v, y) => [cf + k * (0.012 + lift + 0.012 * Math.sin((v + 1.0) * 22)), y, Z + v]), V(k, 0, 0)), color, kind);
  vest(1.36, 1.94, -1.12, -0.88, 0x5d6a1c, 'leaf', 0);
  for (const y of [1.48, 1.6]) vest(y, y + 0.045, -1.115, -0.885, 0x6c7275, 'stainless', 0.002);
  // CCTV dome on the saloon ceiling, looking down the car.
  const cam = [X(back - k * 0.2), 2.606, Z - 0.42];
  d.add(turned([[0.07, 0], [0.07, 0.012], [0.058, 0.018], [0, 0.018]], 20, cam, [cam[0], cam[1] - 1, cam[2]]), 0xe9eae6, 'laminate');
  d.add(new THREE.SphereGeometry(0.05, 18, 8, 0, Math.PI * 2, halfPi, halfPi).translate(cam[0], cam[1] - 0.016, cam[2]), 0x0d1013, 'glass');
}

// ---- Roof equipment ----
// Seat the outer edge of each mounting on the actual roof facets.
function roofHeight(v) {
  const i = ROOF.pts.findIndex(p => p[0] <= v);
  const a = ROOF.pts[i - 1], b = ROOF.pts[i];
  return a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]);
}

function insulator(d, x, z, v, top, scale = 1, segments = 10) {
  const y = roofHeight(Math.abs(v) + INSULATOR[0][0] * scale);
  const profile = INSULATOR.map(([r, h]) => [r * scale, h * (top - y) / INSULATOR.at(-1)[1]]);
  d.add(turned(profile, segments, [x, y, z + v], [x, top, z + v]), 0xb9bcb3, 'enamel');
}

function roofEquipment(c) {
  const { d, X, Z } = c;
  for (const u of HVAC) hvac(c, u);
  resistors(c, -1.45);
  roofFairings(c);
  pantograph(d, X(1.1), TRAM.roof, Z);
  // Cab coolers: low faired units over each cab.
  for (const k of sides) {
    const sec = new THREE.Shape(roundPoly([[-0.5, 0], [0.5, 0], [0.42, 0.16], [-0.42, 0.16]], [0.01, 0.01, 0.06, 0.06]).map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(sec, { depth: 0.72, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2, curveSegments: 1 });
    d.add(g.rotateY(halfPi).translate(X(k * 6.15) - 0.36, TRAM.roof - 0.025, Z), 0xd9dad3, 'enamel');
    for (let i = -5; i <= 5; i++) d.box(X(k * 6.15 + i * 0.055), TRAM.roof + 0.156, Z, 0.022, 0.006, 0.6, 0x2a2f33, 'metal');
  }
  // Roof cable from the pantograph to the equipment, on stand-off insulators.
  const y = TRAM.roof + 0.08;
  d.pipe([[X(0.65), TRAM.roof + 0.24, Z + 0.34], [X(0.49), y + 0.03, Z + 0.36],
    [X(0.3), y, Z + 0.38], [X(-0.4), y, Z + 0.38], [X(-0.71), y + 0.04, Z + 0.38]], 0.016, 0x0f1012, 'enamel', 8, 16);
  for (const u of [0.3, -0.4]) insulator(d, X(u), Z, 0.38, y, 0.6);
}

// Air-conditioning unit: rounded housing, louvred condenser sides, two
// fan guards, bolted lid and lifting eyes.
function hvac(c, ub) {
  const { d, X, Z } = c, base = TRAM.roof + 0.05, h = 0.3, len = 1.9, half = 0.8;
  const foot = roofHeight(0.66);
  for (const s of sides) for (const v of [-0.6, 0.6]) d.box(X(ub + s * 0.82), (base + foot) / 2, Z + v, 0.14, base - foot, 0.12, 0x3d4448, 'metal');
  const sec = new THREE.Shape(roundPoly([[-half, 0], [half, 0], [half - 0.06, h], [-half + 0.06, h]], [0.02, 0.02, 0.07, 0.07]).map(p => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(sec, { depth: len - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 1 });
  d.add(g.rotateY(halfPi).translate(X(ub) - (len - 0.06) / 2, base, Z), 0xcfd2cd, 'enamel');
  const top = base + h + 0.03, sideV = y => half + 0.03 - 0.06 * (y - base) / h;
  for (const t of sides) for (const s of sides) {
    // Louvre panel: recessed dark backing, framed, with angled slats.
    const u = ub + s * 0.47, y0 = base + 0.06, y1 = base + 0.25;
    d.box(X(u), (y0 + y1) / 2, Z + t * (sideV((y0 + y1) / 2) + 0.002), 0.76, y1 - y0 + 0.02, 0.006, 0x101315, 'metal', 0, 0, -t * 0.2);
    for (let i = 0; i < 7; i++) {
      const y = y0 + 0.012 + i * 0.027;
      d.box(X(u), y, Z + t * (sideV(y) + 0.012), 0.74, 0.004, 0.03, 0x9aa3a7, 'metal', 0, 0, t * 0.75);
    }
    for (const yy of [y0 - 0.005, y1 + 0.005]) d.box(X(u), yy, Z + t * (sideV(yy) + 0.012), 0.78, 0.012, 0.024, 0xb7bdb9, 'metal');
    for (const e of sides) d.box(X(u + e * 0.385), (y0 + y1) / 2, Z + t * (sideV((y0 + y1) / 2) + 0.012), 0.012, y1 - y0 + 0.02, 0.024, 0xb7bdb9, 'metal', 0, 0, -t * 0.2);
  }
  for (const s of sides) {
    // Condenser fan: dark throat, shroud ring, wire guard and blades.
    const x = X(ub + s * 0.48), r = 0.25;
    d.rod([x, top - 0.004, Z], [x, top + 0.002, Z], r, 0x111315, 'metal', 28);
    d.add(new THREE.TorusGeometry(r + 0.012, 0.016, 4, 20).rotateX(halfPi).translate(x, top + 0.008, Z), 0xb9bfbb, 'metal');
    for (const rr of [0.15]) d.add(new THREE.TorusGeometry(rr, 0.0035, 3, 16).rotateX(halfPi).translate(x, top + 0.03, Z), 0x3a4044, 'metal');
    for (let i = 0; i < 8; i++) {
      const q = i * Math.PI / 4;
      d.rod([x, top + 0.035, Z], [x + Math.cos(q) * r, top + 0.022, Z + Math.sin(q) * r], 0.0035, 0x3a4044, 'metal', 4);
    }
    // Five radial blades with pitch about the long edge, below the guard.
    for (let i = 0; i < 5; i++) {
      const q = i * Math.PI * 2 / 5;
      d.box(x + 0.117 * Math.cos(q), top + 0.01, Z - 0.117 * Math.sin(q), 0.19, 0.003, 0.065, 0x2b3034, 'metal', 0, q, 0.16);
    }
    d.add(turned([[0, 0.04], [0.035, 0.035], [0.04, 0.01], [0.04, 0]], 12, [x, top, Z], [x, top + 1, Z]), 0x30363a, 'metal');
  }
  // Lid joint and lifting eyes.
  d.box(X(ub), top, Z, 0.006, 0.004, 1.25, 0x2a2f33, 'metal');
  for (const s of sides) for (const t of sides) {
    d.add(new THREE.TorusGeometry(0.022, 0.006, 4, 8).translate(X(ub + s * 0.86), top - 0.005, Z + t * 0.66), 0x7c858a, 'metal');
  }
}

// Braking resistor: a perforated stainless box on four insulators.
function resistors(c, u0) {
  const { d, X, Z } = c, base = TRAM.roof + 0.05, h = 0.3, lu = 0.75, lv = 0.65, hole = 0x15181a;
  for (const s of sides) for (const t of sides) {
    insulator(d, X(u0 + s * (lu - 0.12)), Z, t * (lv - 0.12), base, 0.7, 8);
  }
  d.box(X(u0), base + h / 2, Z, 2 * lu, h, 2 * lv, 0xc4cacc, 'stainless', 0.02);
  // Ventilation holes: rows of dark squares on the lid and all four sides.
  const lid = [], walls = [];
  for (let i = 0; i < 17; i++) for (let j = 0; j < 15; j++) lid.push([X(u0 - 0.64 + i * 0.08), base + h + 0.001, Z - 0.56 + j * 0.08, 0.03, 0.03]);
  for (let r = 0; r < 3; r++) {
    const y = base + 0.08 + r * 0.07;
    for (let i = 0; i < 17; i++) for (const t of sides) walls.push([V(X(u0 - 0.64 + i * 0.08), y, Z + t * (lv + 0.001)), V(0, 0, t)]);
    for (let j = 0; j < 15; j++) for (const s of sides) walls.push([V(X(u0 + s * (lu + 0.001)), y, Z - 0.56 + j * 0.08), V(s, 0, 0)]);
  }
  d.add(flats(lid), hole, 'metal');
  d.add(tiles(walls, 0.03), hole, 'metal');
}

// Roof side fairings: flat panels that carry the side wall straight on up
// above the cantrail, flush with it and leaning in with the tumblehome, with
// a tight rolled top edge. One per module, squared off at the bellows and
// faired down at the cab ends. They hide the gutters and the unit feet, and
// are streaked with grime running down from the roll.
function roofFairings(c) {
  const { X, Z } = c, H = 0.34, r = 0.025, y0 = ROOF.top;
  // Profile across the panel, outward and up from its foot on the cantrail.
  const lean = h => 0.001 - h * LEAN, cx = lean(H - r) - r;
  const profile = [[lean(0), 0]];
  for (let i = 0; i <= 3; i++) { const q = halfPi * i / 3; profile.push([cx + r * Math.cos(q), H - r + r * Math.sin(q)]); }
  // The back of the panel drops to the cantrail inside the body.
  const back = cx - 0.018, yRoof = roofHeight(ROOF.pts[0][0] + back);
  profile.push([back, H], [back, yRoof - y0 - 0.01]);
  const m = profile.length, gap = JOINT + 0.004;
  const pieces = [[[-5.4, 0.12], [-5.15, 0.75], [-4.9, 1], [JOINTS[0] - gap, 1]], [[JOINTS[0] + gap, 1], [JOINTS[1] - gap, 1]],
    [[JOINTS[1] + gap, 1], [4.9, 1], [5.15, 0.75], [5.4, 0.12]]];
  for (const t of sides) for (const ends of pieces) {
    // Stations every 0.15 m so the streaks have somewhere to vary.
    const us = [];
    for (let i = 0; i + 1 < ends.length; i++) {
      const [a, ka] = ends[i], [b, kb] = ends[i + 1], n = Math.max(1, Math.round((b - a) / 0.15));
      for (let q = 0; q < n; q++) us.push([a + (b - a) * q / n, ka + (kb - ka) * q / n]);
    }
    us.push(ends[ends.length - 1]);
    const path = us.map(([u, k]) => [V(X(u), y0, Z + t * ROOF.pts[0][0]), V(0, 0, t * k), V(0, k, 0)]);
    const g = sweep(path, profile, { shut: true });
    tint(g, ivory, (x, y, z, i) => {
      const u = us[Math.floor(i / m)][0], h = (y - y0) / H;
      return streaked(col(ivory), u + 0.06, 0.55 * smooth(0.95, 0.2, h));
    });
    c.roof.push(g);
    // Square ends at the bellows are capped.
    for (const [i, end] of [[0, us[0]], [us.length - 1, us[us.length - 1]]]) {
      if (end[1] < 0.99) continue;
      const pos = [], idx = [], base = i * m, p = g.attributes.position;
      for (let j = 0; j < m; j++) pos.push(p.getX(base + j), p.getY(base + j), p.getZ(base + j));
      for (let j = 1; j + 1 < m; j++) idx.push(0, j, j + 1);
      const cap = face(surface(pos, idx), V(i ? 1 : -1, 0, 0));
      c.roof.push(tint(cap, ivory));
    }
  }
  // 4 mm joints between the fairing panels.
  for (const t of sides) {
    const joint = (u, y) => [X(u), y, Z + t * (sideAt(y) + 0.0018)];
    for (const u of [-4.75, -0.95, 0.95, 4.75]) {
      c.d.add(patch(c, t, 0, [u - 0.002, u + 0.002], [y0 + 0.004, y0 + H - r], () => col(0x2c2d2b), joint), 0xffffff, 'enamel');
    }
  }
}

// A box section from a to b, w x h at a tapering to w x h at b, its height
// in the vertical plane through the axis.
function taperedBox(a, b, [wa, ha], [wb, hb]) {
  const A = V(...a), B = V(...b), dir = B.clone().sub(A).normalize();
  const side = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(side).normalize();
  const pos = [];
  for (const [P, w, h] of [[A, wa, ha], [B, wb, hb]]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    pos.push(...P.clone().addScaledVector(side, i * w / 2).addScaledVector(up, j * h / 2).toArray());
  }
  const idx = [];
  for (let q = 0; q < 4; q++) { const r = (q + 1) % 4; idx.push(q, r, r + 4, q, r + 4, q + 4); }
  idx.push(0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7);
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const g = face(surface(pos, idx), m => m.clone().sub(mid)).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

// Shedded insulator profile, 0.2 m tall.
const INSULATOR = [[0.05, 0], [0.05, 0.02], [0.03, 0.03], [0.03, 0.045], [0.066, 0.055], [0.032, 0.07], [0.03, 0.085],
  [0.062, 0.095], [0.032, 0.11], [0.03, 0.125], [0.056, 0.135], [0.032, 0.15], [0.03, 0.17], [0.045, 0.18], [0.045, 0.2]];

// A single-arm pantograph raised to the contact wire at 5.71 m: a channel
// base frame on four shedded insulators, two lifting springs and a damper,
// a box-section lower arm tapering to the knee, a twin-tube upper arm and a
// pan head with two carbon strips, spring boxes and horns.
function pantograph(d, x, roof, z) {
  const base = roof + 0.2, dark = 0x23292d, arm = 0x9aa1a4;
  for (const dx of [-0.45, 0.45]) for (const dz of [-0.42, 0.42]) {
    insulator(d, x + dx, z, dz, base);
  }
  // The middle cross member takes the spring loads. The raised carbon
  // strips bear on the underside of the staggered contact wire.
  for (const dz of [-0.42, 0.42]) d.box(x, base + 0.05, z + dz, 1.1, 0.1, 0.05, arm, 'powder');
  for (const dx of [-0.45, -0.05, 0.45]) d.box(x + dx, base + 0.05, z, 0.05, 0.1, 0.79, arm, 'powder');
  const hinge = [x - 0.55, base + 0.14, z], knee = [x + 0.95, base + 1.25, z];
  const head = [x - 0.1, CONTACT_WIRE.height - CONTACT_WIRE.radius - 0.0425, z];
  // Two lifting springs and a damper from the frame to the arm root.
  const pinX = x - 0.38, pinY = hinge[1] + (knee[1] - hinge[1]) * (pinX - hinge[0]) / (knee[0] - hinge[0]);
  const springLength = Math.hypot(0.33, pinY - base - 0.1);
  d.rod([pinX, pinY, z - 0.16], [pinX, pinY, z + 0.16], 0.017, dark, 'powder', 8);
  for (const dz of [-0.13, 0.13]) {
    const a = [x - 0.05, base + 0.1, z + dz], b = [pinX, pinY, z + dz];
    const coil = Array.from({ length: 17 }, (_, i) => [i % 2 ? 0.028 : 0.022, springLength * i / 16]);
    d.add(turned([[0, 0], ...coil, [0, springLength]], 8, a, b), 0x3c4246, 'powder');
  }
  d.add(turned([[0.026, 0], [0.026, 0.2], [0.012, 0.21], [0.012, springLength], [0, springLength]], 10, [x - 0.05, base + 0.1, z], [pinX, pinY, z]), 0x2b3034, 'powder');
  d.box(x - 0.51, base + 0.12, z, 0.2, 0.12, 0.3, dark, 'powder');
  d.rod([hinge[0], hinge[1], z - 0.17], [hinge[0], hinge[1], z + 0.17], 0.04, 0x4a5257, 'powder', 12);
  d.add(taperedBox(hinge, knee, [0.12, 0.09], [0.07, 0.05]), arm, 'powder');
  d.rod([hinge[0], hinge[1] - 0.03, z + 0.06], [knee[0], knee[1] - 0.03, z + 0.06], 0.012, arm, 'powder', 6);
  d.rod([knee[0], knee[1], z - 0.09], [knee[0], knee[1], z + 0.09], 0.042, dark, 'powder', 12);
  // Upper arm: two tubes spreading from the knee to the head, braced.
  const tube = dz => [head[0], head[1] - 0.1, z + dz];
  for (const s of sides) d.rod([knee[0], knee[1], z + s * 0.05], tube(s * 0.3), 0.02, arm, 'powder', 8);
  for (const f of [0.35, 0.7]) {
    const a = [knee[0] + (tube(0)[0] - knee[0]) * f, knee[1] + (tube(0)[1] - knee[1]) * f];
    d.rod([a[0], a[1], z - (0.05 + 0.25 * f)], [a[0], a[1], z + (0.05 + 0.25 * f)], 0.009, arm, 'powder', 6);
  }
  d.rod(knee, tube(0), 0.008, arm, 'powder', 6);
  // Pan head: cross tube, two carbon strips on aluminium carriers, spring
  // boxes at the ends and horns curving down.
  d.rod([head[0], head[1] - 0.1, z - 0.32], [head[0], head[1] - 0.1, z + 0.32], 0.018, dark, 'powder', 8);
  for (const dx of [-0.09, 0.09]) {
    d.box(head[0] + dx, head[1], z, 0.06, 0.035, 1.3, 0xb9c0c3, 'powder', 0.008);
    d.box(head[0] + dx, head[1] + 0.03, z, 0.035, 0.025, 1.04, 0x1c1c1e, 'enamel', 0.006);
  }
  for (const s of sides) {
    d.box(head[0], head[1] - 0.04, z + s * 0.36, 0.24, 0.06, 0.08, dark, 'powder', 0.015);
    d.rod([head[0], head[1] - 0.1, z + s * 0.32], [head[0], head[1] - 0.04, z + s * 0.36], 0.012, arm, 'powder', 6);
    for (const dx of [-0.09, 0.09]) {
      d.pipe([[head[0] + dx, head[1], z + s * 0.64], [head[0] + dx, head[1] - 0.01, z + s * 0.78],
        [head[0] + dx, head[1] - 0.07, z + s * 0.9], [head[0] + dx, head[1] - 0.17, z + s * 0.95]], 0.011, 0xb9c0c3, 'powder', 6, 10);
    }
  }
}

// ---- Saloon: linings, ceiling, lighting, rails, stanchions, fittings ----
function saloon(c) {
  const { d, lit, X, Z, windows } = c, F = TRAM.floor, C = TRAM.ceiling, cab = TRAM.cab, inner = HW - WALL;
  const top = 2.52;
  // Side linings with the window and door openings.
  const corners = [[-cab + 0.04, F, 0]];
  for (const dc of TRAM.doors) corners.push([dc - 0.645, F, 0], [dc - 0.645, TRAM.doorTop, 0.09], [dc + 0.645, TRAM.doorTop, 0.09], [dc + 0.645, F, 0]);
  corners.push([cab - 0.04, F, 0], [cab - 0.04, top, 0], [-cab + 0.04, top, 0]);
  const outline = roundPoly(corners.map(p => p.slice(0, 2)), corners.map(p => p[2]));
  const tones = (u, y, cy) => cy < F + 0.14 ? col(0x4c5257) : cy < TRAM.sill ? col(lining) : col(0xd5d8d2);
  for (const t of sides) {
    const holes = windows.filter(w => w[2] === t && !w[3]).map(w => aperture(w[0], w[1], false));
    // Terminate the lining at each flange. The folded joint liner spans
    // the gap between them, so there is no continuous wall in the bellows.
    const spans = skipJoints([[-cab + 0.04, cab - 0.04]], FLANGE);
    const tris = slice(outline, holes, spans.flat().slice(1, -1), [F + 0.14, WAIST, TRAM.sill]).filter(tri => {
      const u = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
      return spans.some(([a, b]) => a <= u && u <= b);
    });
    d.add(face(sheet(tris, sideMap(c, t, -WALL), tones), V(0, 0, -t)), 0xffffff, 'laminate');
    // Heater grilles in the kick band between the doors.
    // The 120 mm cantilever plates need solid backing. Stop the grille
    // half a 50 mm slot pitch away from each edge and clear the podiums.
    const fixings = c.seats.filter(s => s.t === t).flatMap(({ start }) => seatRuns(start).map(([a, b]) => (a + b) / 2));
    for (const [a, b] of BAYS) {
      const free = u => BOGIES.every(ub => Math.abs(u - ub) > FAIR + 0.08)
        && JOINTS.every(j => Math.abs(u - j) > JOINT + 0.05)
        && fixings.every(x => Math.abs(u - x) > 0.06 + 0.025);
      const runs = [];
      for (let u = a + 0.15; u < b - 0.1; u += 0.05) if (free(u)) {
        const r = runs[runs.length - 1];
        if (r && u - r[r.length - 1] < 0.06) r.push(u); else runs.push([u]);
      }
      const v = inner - 0.002;
      for (const r of runs) {
        d.box(X((r[0] + r[r.length - 1]) / 2), F + 0.07, Z + t * (v + 0.001), r[r.length - 1] - r[0] + 0.05, 0.1, 0.002, 0x0d0f10, 'metal');
        d.add(face(louvres(r.map(X), F + 0.03, F + 0.11, Z + t * v, t), V(0, 0, -t)), 0x1b1e21, 'metal');
      }
    }
    // Door drive covers over each opening.
    for (const dc of TRAM.doors) {
      d.box(X(dc), 2.5, Z + t * (sideAt(2.5) - WALL - 0.06), 1.4, 0.16, 0.12, 0xcfd2cd, 'laminate');
      d.box(X(dc), 2.45, Z + t * (sideAt(2.45) - WALL - 0.121), 0.12, 0.03, 0.004, glow(0xffa43a, c.open.includes(t) ? 1.8 : 0.2), 'light');
    }
  }
  // Ceiling: an inclined sign cove above the windows, then a near-flat
  // panel with a slight crown.
  const sec = [[sideAt(top) - WALL, top], [1.04, 2.548], [0.96, 2.59], [0.92, 2.598], [0.5, 2.606], [0, 2.61]];
  const full = [...sec, ...sec.slice(0, -1).reverse().map(([v, y]) => [-v, y])];
  d.add(face(grid(full.length, 2, (i, j) => [X(j ? cab - 0.02 : -cab + 0.02), full[i][1], Z + full[i][0]]), V(0, -1, 0)), ceilingWhite, 'laminate');
  for (const t of sides) {
    // One strip above the seats on either side of each articulation.
    // The print follows the cove's slope, held just below it on two rails.
    for (const [a, b] of BAYS) {
      const u = a < 0 ? a + 1 : b - 1;
      const card = new THREE.PlaneGeometry(1.28, 0.12).rotateX(Math.atan2(2, 1)).rotateY(t > 0 ? Math.PI : 0);
      lit.shape('route03', card.translate(X(u), 2.551, Z + t * 1.023), undefined, 0.4);
      for (const [y, v] of [[2.525, 1.077], [2.579, 0.969]]) d.rod([X(u - 0.65), y, Z + t * v], [X(u + 0.65), y, Z + t * v], 0.006, alu, 'metal', 6);
    }
    // A continuous LED line along the top edge of each cove, broken only at
    // the gangways: an opal strip in a slim aluminium channel.
    for (const [a, b] of skipJoints([[-5.75, 5.75]], 0.05)) {
      d.box(X((a + b) / 2), 2.592, Z + t * 0.93, b - a, 0.014, 0.075, alu, 'metal');
      d.box(X((a + b) / 2), 2.584, Z + t * 0.93, b - a - 0.02, 0.004, 0.048, glow(0xfff4e2, 2.2), 'light');
    }
    // Linear slot diffuser for the air, either side of the centre line.
    for (const [a, b] of skipJoints([[-5.6, -0.4], [0.4, 5.6]], 0.05)) {
      d.box(X((a + b) / 2), 2.604, Z + t * 0.07, b - a, 0.01, 0.03, alu, 'metal');
      d.box(X((a + b) / 2), 2.603, Z + t * 0.05, b - a, 0.012, 0.012, 0x101214, 'metal');
    }
  }
  // Return-air grilles by the cab bulkheads.
  for (const k of sides) for (let i = -6; i <= 6; i++) d.box(X(k * (cab - 0.3)), 2.6, Z + i * 0.04, 0.3, 0.012, 0.014, 0x2a2e31, 'metal');
  // Passenger information screens hung across the aisle over the middle
  // door and the bogie bays, clear of the articulations, two-sided so they
  // read along the car both ways: amber dot-matrix current stop signs on a
  // black ground behind smoked glass.
  for (const u of [-3.9, 0, 3.9]) {
    d.box(X(u), C - 0.24, Z, 0.07, 0.24, 0.66, 0x15191d, 'enamel', 0.025);
    for (const f of sides) {
      d.box(X(u) + f * 0.036, C - 0.24, Z, 0.004, 0.15, 0.56, 0x050607, 'glass');
      d.add(dotMatrix(['THIS STOP', 'PIER 06'], 0.0085, (x, y) => [X(u) + f * 0.0385, C - 0.24 + y, Z - f * x]), glow(0xffa53a, 1.6), 'light');
    }
    for (const s of sides) {
      d.rod([X(u), C - 0.12, Z + s * 0.22], [X(u), 2.61, Z + s * 0.22], 0.008, chrome, 'metal', 6);
      d.add(turned([[0, 0], [0.025, 0], [0.025, 0.006], [0, 0.008]], 10, [X(u), 2.61, Z + s * 0.22], [X(u), 0, Z + s * 0.22]), chrome, 'metal');
    }
  }
  // Stainless grab rails over the aisle edges, turning up into the ceiling
  // at both ends, hung on drop rods with ceiling rosettes.
  const rail = 2.22, bright = 0xc4cacc;
  for (const t of sides) {
    const v = t * 0.5;
    d.rod([X(-5.55), rail, Z + v], [X(5.55), rail, Z + v], 0.017, bright, 'stainless', 16);
    for (const k of sides) d.pipe([[X(k * 5.55), rail, Z + v], [X(k * 5.75), rail + 0.04, Z + v], [X(k * 5.85), rail + 0.2, Z + v], [X(k * 5.87), 2.61, Z + v]], 0.017, bright, 'stainless', 16, 7);
    for (let u = -4.5; u <= 4.51; u += 1.8) {
      d.rod([X(u), rail, Z + v], [X(u), 2.6, Z + v], 0.01, bright, 'stainless', 12);
      d.add(turned([[0, 0], [0.028, 0], [0.028, 0.006], [0, 0.012]], 12, [X(u), 2.606, Z + v], [X(u), 0, Z + v]), bright, 'stainless');
      d.add(turned([[0.0105, 0], [0.021, 0.004], [0.021, 0.056], [0.0105, 0.06]], 12, [X(u), rail - 0.03, Z + v], [X(u), rail + 1, Z + v]), 0x8e979b, 'stainless');
    }
    // Hand loops on short straps in the door zones.
    for (const dc of TRAM.doors) for (const du of [-0.24, 0.24]) handLoop(d, X(dc + du), rail, Z + v);
  }
  // Stanchions. Those at the seat bays rise from a floor rosette and bend
  // inward to tee into the aisle rail; those by the doors run floor to
  // ceiling and carry the stop buttons and validators.
  const rosette = (x, z, y = F) => d.add(turned([[0, 0.02], [0.036, 0.01], [0.042, 0]], 24, [x, y, z], [x, y + 1, z]), 0xc4cacc, 'stainless');
  for (const { start, z0, z1, t } of c.seats) for (const u of [start + 0.04, start + 1.62]) {
    const e = (t > 0 ? z0 : z1) - Z - t * 0.04, x = X(u);
    pole(d, x, Z + e, F, 1.86, Math.sign(Z - (Z + e)));
    d.pipe([[x, 1.86, Z + e], [x, 1.98, Z + e - t * 0.004], [x, 2.08, Z + e - t * 0.04], [x, 2.16, Z + t * 0.53], [x, rail, Z + t * 0.505]], 0.017, yellow, 'powder', 8, 8);
    rosette(x, Z + e);
    d.rod([x, rail - 0.025, Z + t * 0.5], [x, rail + 0.025, Z + t * 0.5], 0.023, 0x8e979b, 'stainless', 12);
    stopButton(d, x, 1.5, Z + e, -t);
  }
  // The end doors' outer posts would stand inside the cab bulkheads, so
  // those doors have one post, which carries the validator.
  for (const dc of TRAM.doors) for (const t of sides) for (const k of sides) {
    const u = dc + k * 0.75, zz = Z + t * (inner - 0.32), x = X(u);
    if (Math.abs(u) > cab - 0.05) continue;
    pole(d, x, zz, F, 2.61, Math.sign(Z - zz));
    rosette(x, zz);
    d.add(turned([[0, 0], [0.034, 0], [0.034, 0.006], [0, 0.01]], 12, [x, 2.61, zz], [x, 0, zz]), 0xc4cacc, 'stainless');
    // Two-piece clamp where the pole meets the ceiling: a split collar on
    // a pressed bracket screwed to the ceiling panel.
    d.add(turned([[0.0225, 0], [0.0225, 0.05], [0.019, 0.054]], 12, [x, 2.545, zz], [x, 3, zz]), 0x8e979b, 'stainless');
    d.box(x, 2.57, zz + 0.022, 0.006, 0.05, 0.012, 0x8e979b, 'stainless');
    d.box(x, 2.6, zz, 0.09, 0.012, 0.06, 0xb4bbbe, 'stainless', 0.004);
    for (const e of sides) d.add(turned([[0.006, 0], [0.004, 0.003], [0, 0.0035]], 8, [x + e * 0.033, 2.594, zz], [x + e * 0.033, 0, zz]), 0x5a6165, 'stainless');
    stopButton(d, x, 1.42, zz, -t);
    if (k === (dc > 0 ? -1 : 1)) validator(d, x, zz, -t);
  }
  floor(c);
}

// A yellow powder-coated stanchion, 34 mm across, worn by use: hands
// darken and polish a band from hip to shoulder height, most on the side
// facing the aisle, and boots scuff the foot above the floor rosette.
// The wear is a multiplier in the vertex colours, so each post differs.
const handGrime = new THREE.Color(0.8, 0.76, 0.66), bootScuff = new THREE.Color(0.6, 0.56, 0.5);
function pole(d, x, z, y0, y1, toward, r = 0.017) {
  // The seat poles meet their elbows at 1.86 m, below the last wear
  // sample. Keep the two physical ends independent of the wear bands.
  const samples = [y0 + 0.03, y0 + 0.15, 0.85, 1.05, 1.3, 1.55, 1.75, 1.92];
  const rings = [y0, ...samples.filter(y => y > y0 + 0.01 && y < y1 - 0.01), y1];
  const seed = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453, own = seed - Math.floor(seed);
  const pos = [], nrm = [], colors = [], idx = [], n = 8, c = new THREE.Color();
  for (const y of rings) for (let j = 0; j < n; j++) {
    const a = (j / n) * Math.PI * 2, cx = Math.cos(a), sz = Math.sin(a);
    pos.push(x + r * cx, y, z + r * sz); nrm.push(cx, 0, sz);
    const hands = smooth(0.82, 1.05, y) * (1 - smooth(1.7, 1.95, y)) * (0.55 + 0.45 * Math.max(0, sz * (toward || 1))) * (0.6 + 0.4 * own);
    const boots = (1 - smooth(y0 + 0.03, y0 + 0.16, y)) * (0.6 + 0.4 * Math.max(0, sz * (toward || 1)));
    c.setRGB(1, 1, 1).lerp(handGrime, hands).lerp(bootScuff, 0.6 * boots);
    colors.push(c.r, c.g, c.b);
  }
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n;
    idx.push(a, a + n, b + n, a, b + n, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(idx);
  return d.add(g, yellow, 'powder');
}

// A rounded-triangle hand loop, 0.12 x 0.11 m with a 22 x 12 mm oval
// section, on a strap from a turned sleeve clamped round the rail.
let loopKit;
function handLoop(d, x, rail, z) {
  if (!loopKit) {
    const path = roundPoly([[0, 0], [-0.06, -0.11], [0.06, -0.11]], [0.016, 0.026, 0.026], 3);
    const mid = path.reduce((m, p) => [m[0] + p[0] / path.length, m[1] + p[1] / path.length], [0, 0]);
    const st = path.map((p, i) => {
      const a = path[(i + path.length - 1) % path.length], b = path[(i + 1) % path.length];
      let nx = b[1] - a[1], ny = a[0] - b[0];
      const l = Math.hypot(nx, ny);
      if (nx * (p[0] - mid[0]) + ny * (p[1] - mid[1]) < 0) { nx = -nx; ny = -ny; }
      return [V(p[0], p[1], 0), V(nx / l, ny / l, 0), V(0, 0, 1)];
    });
    const oval = Array.from({ length: 8 }, (_, i) => [0.011 * Math.cos(i * Math.PI / 4), 0.006 * Math.sin(i * Math.PI / 4)]);
    loopKit = {
      loop: sweep(st, oval, { loop: true, shut: true }),
      sleeve: turned([[0.0172, 0], [0.023, 0.004], [0.023, 0.036], [0.0172, 0.04]], 12, [-0.02, 0, 0], [0.02, 0, 0]),
    };
  }
  d.add(loopKit.loop.clone().translate(x, rail - 0.135, z), 0xe3e5e0, 'laminate');
  d.add(loopKit.sleeve.clone().translate(x, rail, z), 0x2b3a5a, 'laminate');
  d.box(x, rail - 0.085, z, 0.026, 0.13, 0.004, 0x2b3a5a, 'laminate');
}

// Red stop button in a slim yellow pod, 45 x 75 x 40 mm with 12 mm
// rounded corners, on a two-piece clamp round the stanchion.
let podKit;
function stopButton(d, x, y, z, toward) {
  if (!podKit) {
    const shape = new THREE.Shape(roundPoly([[-0.0225, -0.0375], [0.0225, -0.0375], [0.0225, 0.0375], [-0.0225, 0.0375]], 0.012, 2).map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false, curveSegments: 1 });
    g.deleteAttribute('uv');
    podKit = g.translate(0, 0, -0.02);
  }
  d.add(podKit.clone().rotateY(toward > 0 ? 0 : Math.PI).translate(x, y, z + toward * 0.038), yellow, 'enamel');
  for (const dy of [-0.03, 0.03]) d.add(turned([[0.021, 0], [0.021, 0.012]], 10, [x, y + dy - 0.006, z], [x, y + dy + 1, z]), 0xd8a81f, 'enamel');
  d.add(turned([[0.015, 0], [0.015, 0.006], [0, 0.009]], 12, [x, y + 0.01, z + toward * 0.058], [x, y + 0.01, z + toward]), 0xc8102e, 'enamel');
}

// Card validator: rounded yellow case, lit screen and reader target.
function validator(d, x, z, toward) {
  const y = 1.3, zz = z + toward * 0.075;
  d.box(x, y, zz, 0.16, 0.28, 0.1, 0xe8c22a, 'enamel', 0.025);
  d.box(x, y + 0.07, zz + toward * 0.051, 0.1, 0.07, 0.004, glow(0x5fd0ff, 1.2), 'light');
  d.add(new THREE.TorusGeometry(0.032, 0.005, 4, 14).translate(x, y - 0.05, zz + toward * 0.052), 0x1d2328, 'enamel');
  d.box(x, y - 0.05, zz + toward * 0.051, 0.03, 0.03, 0.003, glow(0x9fffb0, 0.8), 'light');
  for (const dy of [-0.08, 0.08]) d.box(x, y + dy, z + toward * 0.01, 0.05, 0.03, 0.05, 0x2c3238, 'metal');
}

// Speckled vinyl with welded seams, ribbed rubber in the door zones,
// yellow thresholds and wheel-arch podiums under the bogie seats.
function floor(c) {
  const { d, level, X, Z } = c, F = TRAM.floor, cab = TRAM.cab, inner = HW - WALL, v0 = 0.64;
  // The vinyl is one textured mesh of flat panels; along each wall it stops
  // under the podiums, over the wheels.
  const panels = [[-cab, cab, -v0, v0]];
  const wallEnds = [-cab + 0.04, ...TRAM.doors.flatMap(u => [u - TRAM.door / 2, u + TRAM.door / 2]), cab - 0.04];
  for (const t of sides) {
    const cuts = podiumSpans(c.seats).filter(p => p.t === t).sort((p, q) => p.a - q.a);
    let u0 = -cab;
    for (const u1 of [...cuts.map(p => p.a), cab]) {
      const w = u1 - u0, m = (u0 + u1) / 2;
      if (w > 0.01) {
        panels.push([u0, u1, t * v0, t * inner]);
        d.box(X(m), F + 0.0065, Z + t * 0.665, Math.min(w, 2 * cab - 0.1), 0.001, 0.004, 0x1a1d20, 'stone');
        // Vinyl edging stops at the yellow threshold in each doorway.
        for (let i = 0; i < wallEnds.length; i += 2) {
          const a = Math.max(u0, wallEnds[i]), b = Math.min(u1, wallEnds[i + 1]);
          if (b > a) d.box(X((a + b) / 2), F + 0.0065, Z + t * (inner - 0.04), b - a, 0.001, 0.07, 0x24282c, 'stone');
        }
      }
      u0 = cuts.find(p => p.a === u1)?.b ?? cab;
    }
  }
  // The aisle is a grid fine enough to carry the foot wear in its vertex
  // colours, 10 cm along the car and 8 cm across; the strips along the walls
  // need only 25 cm.
  const pos = [], uv = [], idx = [], colors = [];
  for (const [u0, u1, va, vb] of panels) {
    const [su, sv] = va === -v0 ? [0.1, 0.08] : [0.25, 0.3];
    const nu = Math.max(1, Math.round((u1 - u0) / su)), nv = Math.max(1, Math.round(Math.abs(vb - va) / sv)), base = pos.length / 3;
    for (let i = 0; i <= nu; i++) for (let k = 0; k <= nv; k++) {
      const u = u0 + (u1 - u0) * i / nu, v = va + (vb - va) * k / nv, w = footWear(u, v);
      pos.push(X(u), F + 0.006, Z + v); uv.push(X(u) / 0.6, (Z + v) / 0.6); colors.push(w, w, w * 0.99);
    }
    for (let i = 0; i < nu; i++) for (let k = 0; k < nv; k++) {
      const a = base + i * (nv + 1) + k, b = a + nv + 1;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const g = face(surface(pos, idx, colors), V(0, 1, 0));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(g, vinyl(level));
  mesh.name = 'tramVinyl';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  level.group.add(mesh);
  for (const dc of TRAM.doors) for (const t of sides) {
    d.box(X(dc), F + 0.008, Z + t * (inner - 0.05), TRAM.door, 0.006, 0.09, yellow, 'powder');
    // A flush tread plate inside the doorway: ribbed rubber on 30 mm
    // centres, coarse enough to stay still on screen.
    d.box(X(dc), F + 0.006, Z + t * (inner - 0.37), 1.27, 0.004, 0.5, 0x5f666a, 'powder');
    d.add(flats(Array.from({ length: 42 }, (_, i) => [X(dc + (i - 20.5) * 0.03), F + 0.0085, Z + t * (inner - 0.37), 0.012, 0.48])), 0x52585c, 'powder');
  }
}

// Foot traffic on the vinyl, as a multiplier on its colour: a paler,
// polished path down the middle of the aisle and through each doorway,
// darker heel scuffs where feet rest in front of the seats and grime
// trodden in at the door zones.
function footWear(u, v) {
  const n = (a, b) => 0.5 + 0.25 * Math.sin(a * 7.3 + Math.sin(b * 5.1) * 2) + 0.25 * Math.sin(b * 11.7 + Math.sin(a * 3.7) * 3);
  const door = Math.max(...TRAM.doors.map(dc => 1 - smooth(0.5, 0.9, Math.abs(u - dc))));
  const path = (1 - smooth(0.12, 0.42, Math.abs(v + 0.05 * Math.sin(u * 0.9)))) * (1 - door);
  const feet = smooth(0.3, 0.52, Math.abs(v)) * (1 - smooth(0.6, 0.66, Math.abs(v))) * (1 - door) * smooth(0.35, 0.75, n(u * 2.1, v * 6));
  const tread = door * smooth(0.3, 0.7, n(u * 3.3 + 1.7, v * 2.9));
  return 1 + 0.12 * path * (0.6 + 0.4 * n(u, v)) - 0.2 * feet - 0.16 * tread;
}

// Small tileable textures made in code: speckled floor vinyl and a seat
// moquette with dark piping round the edge of each pad.
const textures = new WeakMap();
function texture(level, key, make) {
  if (!textures.has(level)) textures.set(level, new Map());
  const set = textures.get(level);
  if (!set.has(key)) set.set(key, make());
  return set.get(key);
}
function pixels(n, paint, wrap) {
  const data = new Uint8Array(n * n * 4);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const [r, g, b] = paint(x, y, rand), k = 4 * (y * n + x);
    data[k] = r; data[k + 1] = g; data[k + 2] = b; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = wrap;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
function vinyl(level) {
  return texture(level, 'vinyl', () => {
    // Mid-grey ground with white, black and a few blue flecks; the map is
    // near white so the material colour sets the tone.
    const map = pixels(128, (x, y, rand) => {
      const q = rand(), n = 228 + Math.floor(rand() * 16);
      if (q < 0.045) return [255, 255, 252];
      if (q < 0.09) return [70, 72, 76];
      if (q < 0.1) return [120, 150, 200];
      return [n, n, n];
    }, THREE.RepeatWrapping);
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.6, metalness: 0, vertexColors: true });
    m.color.set(0x6a7175);
    m.name = 'tramVinyl';
    level.mats?.applyUnify?.(m, { grime: 0.03, wet: 0.1, rmin: 0.5, sat: 1, contact: 0.3, streaks: 0 });
    level.mats?.surfaceOf?.set(m, 'concrete');
    return m;
  });
}
function moquette(level) {
  return texture(level, 'moquette', () => {
    // Navy ground, a teal lattice with yellow and red dots, and 4 px of
    // near-black piping round the edge.
    const map = pixels(256, (x, y, rand) => {
      if (x < 4 || y < 4 || x > 251 || y > 251) return [16, 20, 34];
      const n = Math.floor(rand() * 14) - 7, i = (x + 6) % 32, j = (y + 6) % 32;
      if (Math.abs(i - 16) + Math.abs(j - 16) === 9 || Math.abs(i - 16) + Math.abs(j - 16) === 10) return [42 + n, 150 + n, 142 + n];
      if (Math.hypot(i - 16, j - 16) < 2.6) return (Math.floor((x + 6) / 32) + Math.floor((y + 6) / 32)) % 2 ? [236, 186, 48] : [206, 70, 58];
      if ((i === 0 || i === 31) && (j === 0 || j === 31)) return [120, 128, 150];
      return [31 + n, 45 + n, 84 + n];
    }, THREE.ClampToEdgeWrapping);
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    m.name = 'tramMoquette';
    level.mats?.applyUnify?.(m, { grime: 0.04, wet: 0.2, rmin: 0.3, sat: 0.95, contact: 0.35, streaks: 0 });
    level.mats?.surfaceOf?.set(m, 'fabric');
    return m;
  });
}

// ---- Seats: moulded shells with moquette pads ----
let seatKit;
function seatParts() {
  if (seatKit) return seatKit;
  // Side profile of the shell: a rolled front lip, a dished pan, the lumbar
  // curve and a backrest raked 8 degrees, all as one 12 mm moulding.
  const spine = new THREE.SplineCurve([[0.515, 0.395], [0.47, 0.418], [0.3, 0.41], [0.13, 0.405], [0.07, 0.43],
    [0.05, 0.53], [0.035, 0.78], [0.02, 0.98], [0.042, 1.02]].map(p => new THREE.Vector2(...p))).getSpacedPoints(11);
  const strip = (pts, a, b) => {
    const left = [], right = [];
    pts.forEach((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)], r = pts[Math.max(i - 1, 0)];
      const tx = q.x - r.x, ty = q.y - r.y, l = Math.hypot(tx, ty), nx = -ty / l, ny = tx / l;
      // Shape the rim before triangulation: shearing a tessellated cap
      // across the lumbar curve folds long triangles over one another.
      const offset = w => {
        const y = p.y + ny * w;
        return new THREE.Vector2(p.x + nx * w + 0.035 * smooth(0.45, 0.7, y), y);
      };
      left.push(offset(a));
      right.push(offset(b));
    });
    return new THREE.Shape([...left, ...right.reverse()]);
  };
  const extrude = (shape, w, bevel) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: w, steps: 4, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 1, curveSegments: 1 });
    g.translate(0, 0, -w / 2);
    // Wrap the backrest round the sitter and dish the pan.
    const p = g.attributes.position, hw = w / 2 + bevel;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), s = p.getZ(i) / hw;
      p.setX(i, x - 0.035 * (1 - s * s) * smooth(0.45, 0.7, y));
      if (y < 0.47 && x > 0.1) p.setY(i, y - 0.008 * (1 - s * s));
    }
    return smoothed(g);
  };
  const pan = spine.filter(p => p.x > 0.09 && p.y < 0.43);
  const rest = spine.filter(p => p.y > 0.5 && p.y < 0.97);
  const handle = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.04, 0.97, -0.16], [0.03, 1.06, -0.13], [0.025, 1.085, 0],
    [0.03, 1.06, 0.13], [0.04, 0.97, 0.16]].map(p => V(...p))), 8, 0.012, 4);
  handle.deleteAttribute('uv');
  // Each pad maps the whole moquette sheet across its face, so the sheet's
  // dark border reads as piping round the edges.
  const padUV = (g, along) => {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox, p = g.attributes.position, uv = [];
    const ax = along === 'x' ? 0 : 1, lo = min.getComponent(ax), hi = max.getComponent(ax);
    for (let i = 0; i < p.count; i++) uv.push((p.getZ(i) - min.z) / (max.z - min.z), (p.getComponent(i, ax) - lo) / (hi - lo));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  };
  seatKit = {
    shell: extrude(strip(spine, -0.006, 0.006), 0.43, 0.008),
    cushion: padUV(extrude(strip(pan, -0.052, -0.004), 0.39, 0.014), 'x'),
    back: padUV(extrude(strip(rest, -0.034, -0.004), 0.38, 0.012), 'y'),
    handle,
  };
  return seatKit;
}

// Wheel-arch podium: a moulded cover with a rounded nosing on the aisle
// edge. Open against the wall and underneath, so the wheel shows through
// the arch from outside.
function podium(c, t, a, b, v0, v1, top, r = 0.03) {
  const { X, Z } = c, F = TRAM.floor;
  const prof = [[v1, top], ...Array.from({ length: 5 }, (_, i) => {
    const q = halfPi * i / 4;
    return [v0 + r - r * Math.sin(q), top - r + r * Math.cos(q)];
  }), [v0, F]];
  const mid = V(X((a + b) / 2), (F + top) / 2, Z + t * (v0 + v1) / 2);
  const out = m => m.clone().sub(mid);
  const parts = [face(grid(prof.length, 2, (i, j) => [X(j ? b : a), prof[i][1], Z + t * prof[i][0]]), out)];
  const cap = [[v0, F], [v1, F], ...prof.slice(0, -1)];
  for (const u of [a, b]) {
    const pos = cap.flatMap(([v, y]) => [X(u), y, Z + t * v]);
    const idx = [];
    for (let i = 1; i + 1 < cap.length; i++) idx.push(0, i, i + 1);
    parts.push(face(surface(pos, idx), V(u === a ? -1 : 1, 0, 0)));
  }
  return mergeGeometries(parts);
}

function seating(c) {
  const { d, level, X, Z } = c, F = TRAM.floor, inner = HW - WALL, kit = seatParts(), pads = [];
  for (const { start, z0, z1, t } of c.seats) {
    const zc = (z0 + z1) / 2, bogieBay = BOGIES.some(ub => Math.abs(start + 0.83 - ub) < 0.1);
    for (const [s0, s1, facing] of seatRuns(start)) {
      const backU = facing > 0 ? start : start + 1.66;
      const m = new THREE.Matrix4().makeRotationY(facing > 0 ? 0 : Math.PI).setPosition(X(backU), F, zc);
      d.add(kit.shell.clone().applyMatrix4(m), shell, 'laminate');
      pads.push(kit.cushion.clone().applyMatrix4(m), kit.back.clone().applyMatrix4(m));
      d.add(kit.handle.clone().applyMatrix4(m), 0x7d8489, 'laminate');
      const u = (s0 + s1) / 2;
      if (bogieBay) {
        // The seat stands on the wheel-arch podium over the bogie.
        const a = s0 - 0.045, b = s1 + 0.045, v0 = 0.63, v1 = inner;
        d.add(podium(c, t, a, b, v0, v1, 0.6), 0x8d9398, 'laminate');
        d.add(flip(podium(c, t, a + 0.004, b - 0.004, v0 + 0.004, v1, 0.596)), 0x16191c, 'powder');
        // Heater grille: thirty 6 mm slots in a 0.30 x 0.12 m panel.
        const slots = Array.from({ length: 30 }, (_, i) => [V(X(u - 0.145 + i * 0.01), F + 0.16, Z + t * (v0 - 0.0026)), V(0, 0, -t), 0.006, 0.12]);
        d.box(X(u), F + 0.16, Z + t * (v0 - 0.001), 0.31, 0.13, 0.002, 0x5d6368, 'laminate');
        d.add(tiles(slots), 0x111315, 'metal');
        d.box(X(u), 0.65, Z + t * (v0 + v1) / 2, 0.28, 0.1, 0.3, 0x3a3f44, 'metal');
      } else {
        // The pressed bracket butts against the 8 mm fixing plate.
        d.box(X(u), F + 0.37, Z + t * (inner - 0.164), 0.06, 0.05, 0.312, 0x3a3f44, 'metal');
        d.rod([X(u), F + 0.35, Z + t * (inner - 0.28)], [X(u), F + 0.08, Z + t * (inner - 0.01)], 0.014, 0x3a3f44, 'metal', 8);
        d.box(X(u), F + 0.205, Z + t * (inner - 0.004), 0.12, 0.41, 0.008, 0x3a3f44, 'metal');
      }
    }
  }
  level.mesh(moquette(level), mergeGeometries(pads), { cast: true });
}

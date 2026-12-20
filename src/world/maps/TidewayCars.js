import { prepareRigid } from '../RigidBatch.js';
import * as THREE from 'three';
import { runNow } from '../../core/TaskBudget.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rainGlass } from '../../render/RainGlass.js';

// Four cars on the station forecourts, a hatchback, estate, black cab and
// a small parcel van. The two working vehicles face opposite ways. Each is
// lofted from side, plan and section curves. The paint is clear-coated and
// beads the rain on its upper panels; the glass is tinted over a dim cabin.
// Every car keeps the old parked-car collider footprint.

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const UP = V(0, 1, 0);
// The forecourt concrete tops out at 8 mm.
const FLOOR = 0.008;
// Collider footprint of the parked car this replaces: length and width.
const BOX = [4.375, 1.788];
// Half the width of a panel gap.
const SEAM = 0.0026;

// Car-local axes: x forward (nose at +L/2), y up, z to the right (the UK
// driver's side). Curves are [x, value] pairs, eased between points.
const STYLES = {
  hatch: {
    L: 4.3, H: 1.44, axles: [1.27, -1.38], archR: 0.385,
    tyre: { R: 0.315, W: 0.205, rim: 0.205, track: 0.772 },
    top: [[-2.15, 0.975], [-2.03, 0.99], [-1.96, 1.03], [-1.66, 1.385], [-1.5, 1.415], [-0.9, 1.44], [-0.35, 1.44],
      [-0.1, 1.425], [0.0, 1.4], [0.85, 0.93], [1.2, 0.885], [1.8, 0.8], [2.15, 0.72]],
    belt: [[-2.15, 0.93], [-1.6, 0.985], [-0.4, 0.955], [0.9, 0.905], [1.6, 0.82], [2.15, 0.74]],
    bottom: [[-2.15, 0.34], [-1.9, 0.24], [-1.6, 0.175], [1.45, 0.165], [1.9, 0.2], [2.15, 0.22]],
    half: [[-2.15, 0.855], [-1.6, 0.893], [0, 0.9], [1.5, 0.895], [2.15, 0.865]],
    camber: 0.045, insetDeck: 0.1, insetCabin: 0.215, flare: 0.012,
    front: { Rz: 0.34, Ry: 0.05, bow: 0.03, lean: 0.12, y0: 0.45 },
    rear: { Rz: 0.3, Ry: 0.06, bow: 0.02, lean: 0.16, y0: 0.6 },
    windscreen: [0.0, 0.85], rearGlass: [-1.96, -1.66], rearTint: 'privacy',
    // Door glass [rear, front, tint]: privacy glass from the B-pillar back.
    sideGlass: [[-0.28, 0.74, 'clear'], [-1.26, -0.36, 'privacy']],
    // Gloss black: B-pillar, mirror sail, scuttle. [x0, x1, j0, j1]
    black: [[-0.36, -0.28, 12, 17], [0.74, 0.85, 12, 16], [0.85, 0.93, 17, 24]],
    seams: [0.8, -0.32, -1.18], cowlSeam: 0.935,
    head: [1.83, 2.15, 8, 11], tail: [-2.15, -1.87, 8, 12],
    grille: [0.565, 0.645, 0.46], intake: [0.29, 0.39, 0.5], plate: [0.455, 0.64], bumperSeam: 0.55,
    seats: [-0.36, -1.24], dash: [0.32, 0.81], wheel: [0.3, 0.93], mirror: 0.6, handles: [-0.16, -1.04],
    antenna: -1.3, spoiler: true,
  },
  mpv: {
    L: 4.4, H: 1.58, axles: [1.33, -1.33], archR: 0.39,
    tyre: { R: 0.322, W: 0.215, rim: 0.205, track: 0.78 },
    top: [[-2.2, 1.05], [-2.16, 1.08], [-2.1, 1.47], [-2.03, 1.548], [-1.85, 1.572], [-0.6, 1.58], [0.1, 1.565],
      [0.25, 1.53], [1.35, 0.97], [1.62, 0.92], [1.98, 0.84], [2.2, 0.77]],
    belt: [[-2.2, 1.0], [-1.7, 1.03], [-0.2, 0.99], [1.25, 0.95], [1.75, 0.86], [2.2, 0.78]],
    bottom: [[-2.2, 0.38], [-1.95, 0.25], [-1.6, 0.18], [1.55, 0.17], [1.95, 0.2], [2.2, 0.22]],
    half: [[-2.2, 0.865], [-1.7, 0.9], [0, 0.905], [1.5, 0.9], [2.2, 0.865]],
    camber: 0.04, insetDeck: 0.1, insetCabin: 0.16, flare: 0.014,
    front: { Rz: 0.36, Ry: 0.05, bow: 0.03, lean: 0.14, y0: 0.5 },
    rear: { Rz: 0.26, Ry: 0.06, bow: 0.02, lean: 0.06, y0: 0.7 },
    windscreen: [0.25, 1.35], rearGlass: [-2.14, -2.04], rearTint: 'privacy',
    sideGlass: [[-0.12, 1.22, 'clear'], [-1.1, -0.2, 'privacy'], [-1.95, -1.18, 'privacy']],
    black: [[-0.2, -0.12, 12, 17], [-1.18, -1.1, 12, 17], [1.22, 1.35, 12, 16], [1.35, 1.43, 17, 24]],
    clad: true,
    seams: [1.02, -0.16, -1.14], cowlSeam: 1.435,
    head: [1.86, 2.2, 8, 11], tail: [-2.2, -2.03, 7, 13],
    grille: [0.56, 0.7, 0.5], intake: [0.28, 0.4, 0.52], plate: [0.475, 0.78], bumperSeam: 0.6,
    seats: [-0.15, -1.1], dash: [0.7, 1.3], wheel: [0.67, 1.0], mirror: 1.1, handles: [0.02, -0.98],
    rails: [-1.8, -0.1],
  },
  // An estate (Octavia / Golf estate class): the hatch's nose and doors
  // with the roof carried on to a near-upright tailgate, a third side
  // window behind the rear doors and roof rails.
  estate: {
    L: 4.37, H: 1.47, axles: [1.27, -1.42], archR: 0.385,
    tyre: { R: 0.315, W: 0.205, rim: 0.205, track: 0.772 },
    top: [[-2.185, 1.0], [-2.17, 1.05], [-2.12, 1.39], [-2.04, 1.448], [-1.85, 1.462], [-0.6, 1.47], [-0.3, 1.465],
      [-0.1, 1.45], [0.0, 1.425], [0.85, 0.935], [1.2, 0.888], [1.8, 0.802], [2.185, 0.722]],
    belt: [[-2.185, 0.95], [-1.9, 0.99], [-0.4, 0.958], [0.9, 0.905], [1.6, 0.82], [2.185, 0.742]],
    bottom: [[-2.185, 0.36], [-1.95, 0.25], [-1.65, 0.178], [1.45, 0.165], [1.9, 0.2], [2.185, 0.22]],
    half: [[-2.185, 0.858], [-1.7, 0.893], [0, 0.9], [1.5, 0.895], [2.185, 0.865]],
    camber: 0.042, insetDeck: 0.1, insetCabin: 0.2, flare: 0.012,
    front: { Rz: 0.34, Ry: 0.05, bow: 0.03, lean: 0.12, y0: 0.45 },
    rear: { Rz: 0.24, Ry: 0.06, bow: 0.02, lean: 0.07, y0: 0.64 },
    windscreen: [0.0, 0.85], rearGlass: [-2.15, -2.05], rearTint: 'privacy',
    sideGlass: [[-0.28, 0.74, 'clear'], [-1.26, -0.36, 'privacy'], [-1.98, -1.34, 'privacy']],
    black: [[-0.36, -0.28, 12, 17], [-1.34, -1.26, 12, 17], [0.74, 0.85, 12, 16], [0.85, 0.93, 17, 24]],
    seams: [0.8, -0.32, -1.18], cowlSeam: 0.935,
    head: [1.86, 2.185, 8, 11], tail: [-2.185, -2.0, 7, 13],
    grille: [0.565, 0.645, 0.46], intake: [0.29, 0.39, 0.5], plate: [0.455, 0.7], bumperSeam: 0.56,
    seats: [-0.36, -1.24], dash: [0.32, 0.81], wheel: [0.3, 0.93], mirror: 0.6, handles: [-0.16, -1.04],
    antenna: -1.75, rails: [-1.95, -0.35],
  },
  // A small panel van (Berlingo / Transit Connect class): a tall box behind
  // a short bonnet, glass only in the cab doors and the rear doors, black
  // cladding low down and roof bars. It fits the same collider footprint.
  van: {
    L: 4.4, H: 1.82, axles: [1.36, -1.42], archR: 0.4,
    tyre: { R: 0.32, W: 0.205, rim: 0.205, track: 0.8 },
    top: [[-2.2, 1.06], [-2.185, 1.3], [-2.16, 1.7], [-2.08, 1.79], [-1.9, 1.815], [-0.4, 1.82], [0.25, 1.805],
      [0.42, 1.76], [1.3, 1.08], [1.62, 1.0], [1.98, 0.9], [2.2, 0.8]],
    belt: [[-2.2, 1.06], [-1.6, 1.08], [-0.2, 1.06], [1.2, 1.0], [1.75, 0.9], [2.2, 0.8]],
    bottom: [[-2.2, 0.4], [-1.95, 0.27], [-1.6, 0.2], [1.55, 0.19], [1.95, 0.22], [2.2, 0.24]],
    half: [[-2.2, 0.875], [-1.7, 0.9], [0, 0.905], [1.5, 0.9], [2.2, 0.865]],
    camber: 0.035, insetDeck: 0.1, insetCabin: 0.11, flare: 0.012,
    front: { Rz: 0.34, Ry: 0.05, bow: 0.03, lean: 0.14, y0: 0.5 },
    rear: { Rz: 0.14, Ry: 0.05, bow: 0.01, lean: 0.02, y0: 0.62 },
    windscreen: [0.42, 1.3], rearGlass: [-2.17, -2.1], rearTint: 'privacy',
    sideGlass: [[0.02, 1.2, 'clear']],
    black: [[-0.06, 0.02, 12, 17], [1.2, 1.3, 12, 16], [1.3, 1.38, 17, 24]],
    clad: true,
    seams: [1.05, -0.02, -1.0], cowlSeam: 1.39,
    head: [1.88, 2.2, 8, 11], tail: [-2.2, -2.1, 7, 14],
    grille: [0.56, 0.72, 0.5], intake: [0.28, 0.4, 0.54], plate: [0.47, 0.82], bumperSeam: 0.62,
    seats: [-0.05, -1.1], dash: [0.62, 1.25], wheel: [0.62, 1.02], mirror: 1.12, handles: [0.12, -0.9],
    rails: [-1.9, -0.05],
  },
};

// A hackney carriage: the people-carrier body with a lit roof sign in
// place of the rails. The parcel van carries its firm's livery.
STYLES.taxi = { ...STYLES.mpv, rails: null, sign: true };
STYLES.van.livery = true;

// Parking against each hall gable in bays 2.4 m wide and 4.8 m deep, with
// a rubber wheel stop 0.8 m out from the wall in each used bay. The bays
// stay at least 1.2 m clear of the hall entrances and the fire exit door,
// and a hatched keep-clear box 2 m deep fronts each of them. East: three
// bays, the middle one empty. West: two bays either side of a hatched
// walkway. Bays and boxes run along the gable (world z); a box is its
// centre and half width.
export const PARKING = {
  wall: 20.19, depth: 4.8, stop: 0.8, keep: 2,
  bays: { 1: [[-2.8, -0.4], [-0.4, 2], [2, 4.4]], '-1': [[-3.65, -1.25], [0.45, 2.85]] },
  exits: { 1: [[-5.9, 1.83], [6.3, 0.9]], '-1': [[-6.4, 1.52], [5.9, 1.83], [8.85, 0.9]] },
};

// Two cars per forecourt, each a little off square in its bay. Paint,
// rims, seat cloth and plates per car. Plates are fictional registrations.
// All four are parked with their lights off.
// East: the bay by the hall's pedestrian exit stays empty, a dark estate
// reversed into the middle bay and a metallic red hatch nosed into the far
// one. West: a black hackney carriage waiting nose in on the rank by the
// hall door, and a parcel van reversed in, so the two forecourts hold
// different vehicles, parked differently.
// reach preserves the wheel stop alignment. colH preserves the height of
// the old navigation proxy, independently of the visible roof.
const CARS = [
  { s: 1, bay: 2, nose: true, dz: -0.1, skew: -0.045, style: 'hatch', paint: 0x6f2226, rim: 0xb9bec3, steer: 0, seat: 0x45484d, plate: 'TW19 KXR' },
  { s: 1, bay: 1, nose: false, dz: 0.12, skew: 0.035, style: 'estate', paint: 0x23292f, rim: 0x6b7075, steer: 0.12, seat: 0x2a2c2f, plate: 'PH68 NYD', reach: 1.652, colH: 1.58 },
  { s: -1, bay: 0, nose: true, dz: -0.06, skew: 0.05, style: 'taxi', paint: 0x0d0e10, rim: 0x9aa0a5, steer: -0.07, seat: 0x2b2c2e, plate: 'TW71 ZRB', reach: 1.585, colH: 1.44 },
  { s: -1, bay: 1, nose: false, dz: -0.04, skew: -0.022, style: 'van', paint: 0xe9e9e4, rim: 0x8b9095, steer: 0.05, seat: 0x2e3033, plate: 'PE17 VNR' },
];
// The middle of a side's bay along the gable.
export const bayMid = (s, i) => (PARKING.bays[s][i][0] + PARKING.bays[s][i][1]) / 2;
// World pose of a parked car: its front or rear tyres against the stop.
function parked(car) {
  const st = STYLES[car.style], { R } = st.tyre, { wall, stop } = PARKING;
  const reach = car.reach ?? (car.nose ? st.axles[0] + R : R - st.axles[1]);
  const x = car.s * (wall + stop + 0.075 + reach);
  const z = bayMid(car.s, car.bay) + car.dz;
  // Nose towards the wall when nosed in: the east wall lies to -x.
  const towardsWall = car.s > 0 ? Math.PI : 0;
  return { ...car, x, z, yaw: (car.nose ? towardsWall : towardsWall + Math.PI) + car.skew };
}
export const FORECOURT_CARS = CARS.map(parked);

// Monotone cubic through the points: smooth, with no overshoot.
function curve(pts) {
  const n = pts.length, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const h = [], d = [], m = [];
  for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = (ys[i + 1] - ys[i]) / h[i]; }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  }
  return x => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

// ---- Body section ----
// 25 points per half section, from the underbody centre round the right
// side to the roof centre:
//   0-4   underbody, wheel-arch liner and rocker
//   5-11  side wall from sill to shoulder
//   12-17 belt seal, side glass and roof rail
//   18-24 roof (or bonnet, or glass) to the centre line
// 18-20 sit 1.8 mm apart and carry the bonnet shut line.
// The side carries a crease at about door-handle height (0.72).
const SIDE = [[0, -0.02, 0], [0.1, -0.004, 0.6], [0.3, 0, 1], [0.62, -0.001, 1], [0.72, 0.003, 0.6], [0.9, -0.02, 0.2], [1, -0.042, 0]];
const GREEN = [[0.03, 0.12], [0.07, 0.16], [0.5, 0.5], [0.9, 0.86], [0.97, 0.95], [1, 1]];
const NP = 25, J_SIDE = 5, J_BELT = 12, J_ROOF = 17, J_GROOVE = 19;

function rounding(d, R, span) {
  return d < R ? 1 - (R / span) * (1 - Math.sqrt(Math.max(0, 1 - (1 - d / R) ** 2))) : 1;
}

function makeShape(st) {
  const T = curve(st.top), S = curve(st.belt), B = curve(st.bottom), HW = curve(st.half);
  const L2 = st.L / 2, wcy = st.tyre.R - 0.012;
  const archTop = x => {
    let y = -1;
    for (const ax of st.axles) {
      const u = x - ax;
      if (Math.abs(u) < st.archR) y = Math.max(y, wcy + Math.sqrt(st.archR ** 2 - u * u));
    }
    return y;
  };
  const section = x => {
    const t = T(x), b = B(x), hw = HW(x);
    const s = Math.min(S(x), t - 0.045);
    const gh = smooth(0.08, 0.3, t - s);
    const cam = lerp(0.02, st.camber, gh);
    const g = Math.max(t - cam - s, 0.012);
    const zs = hw - 0.042, zr = hw - lerp(st.insetDeck, st.insetCabin, gh);
    const yA = Math.max(b, archTop(x));
    let fl = 0;
    for (const ax of st.axles) fl += st.flare * Math.exp(-(((x - ax) / 0.55) ** 2));
    const P = [[0, b], [hw - 0.33, b], [hw - 0.33, yA], [hw - 0.05, yA], [hw - 0.028, Math.max(b + 0.06, yA + 0.003)]];
    const y0 = b + 0.09;
    SIDE.forEach(([k, dz, f], i) => P.push([hw + dz + fl * f, Math.max(y0 + k * (s - y0), yA + 0.004 * (i + 2))]));
    GREEN.forEach(([fy, fz], i) => P.push([zs + (zr - zs) * fz + (i === 2 ? 0.012 * gh : 0), s + fy * g]));
    for (const z of [zr - 0.04, zr - 0.04 - SEAM, zr - 0.04 - 2 * SEAM, zr * 0.62, zr * 0.36, zr * 0.15, 0]) P.push([z, t - cam * (z / zr) ** 2]);
    // Round the nose and tail in plan and over the top and bottom edges.
    const dF = L2 - x, dR = x + L2, half = (t - b) / 2, yc = (t + b) / 2;
    const sz = Math.min(rounding(dF, st.front.Rz, hw), rounding(dR, st.rear.Rz, hw));
    const sy = Math.min(rounding(dF, st.front.Ry, half), rounding(dR, st.rear.Ry, half));
    for (const p of P) { p[0] *= sz; p[1] = yc + (p[1] - yc) * sy; }
    return P;
  };
  // The bumpers bow forward at the centre and the faces lean back.
  const warp = (x, y, z) => {
    const wf = smooth(L2 - 0.55, L2, x), wr = smooth(-L2 + 0.55, -L2, x), zz = (z / 0.9) ** 2;
    return x - wf * (st.front.bow * zz + st.front.lean * (y - st.front.y0)) + wr * (st.rear.bow * zz + st.rear.lean * (y - st.rear.y0));
  };
  return { T, S: x => Math.min(S(x), T(x) - 0.045), B, HW, section, warp, archTop, wcy };
}

// Loft stations: dense through the end roundings, the arches and the glass,
// with every region edge on a station so no boundary steps.
function stations(st) {
  const L2 = st.L / 2, soft = [], hard = [];
  const add = (list, x) => { if (x >= -L2 - 1e-9 && x <= L2 + 1e-9) list.push(clamp(x, -L2, L2)); };
  for (let k = 0; k <= 46; k++) add(soft, lerp(-L2, L2, k / 46));
  for (const [e, s, end] of [[L2, -1, st.front], [-L2, 1, st.rear]]) {
    for (let k = 0; k <= 10; k++) add(soft, e + s * end.Rz * (1 - Math.cos(k / 10 * Math.PI / 2)));
    for (let k = 1; k <= 4; k++) add(soft, e + s * end.Ry * (1 - Math.cos(k / 4 * Math.PI / 2)));
    add(hard, e);
  }
  for (const ax of st.axles) for (let k = -6; k <= 6; k++) add(Math.abs(k) === 6 ? hard : soft, ax + st.archR * Math.sin(k / 6 * Math.PI / 2));
  for (let k = 1; k < 13; k++) add(soft, lerp(st.windscreen[0], st.windscreen[1], k / 13));
  for (let k = 1; k < 7; k++) add(soft, lerp(st.rearGlass[0], st.rearGlass[1], k / 7));
  for (const [a, b] of [st.windscreen, st.rearGlass, ...st.sideGlass]) for (const x of [a, b, a + 0.03, b - 0.03]) add(hard, x);
  for (const r of [...st.black, st.head, st.tail]) add(hard, r[0]), add(hard, r[1]);
  const seams = [...st.seams, st.cowlSeam, ...bumperSeams(st)];
  const xs = [...hard];
  soft.sort((a, b) => a - b);
  for (const x of soft) if (!xs.some(h => Math.abs(h - x) < 0.012) && !seams.some(s => Math.abs(s - x) < 0.015)) xs.push(x);
  for (const s of seams) xs.push(s - SEAM, s, s + SEAM);
  xs.sort((a, b) => a - b);
  return xs.filter((x, i) => i === 0 || x - xs[i - 1] > 1e-6);
}

const within = (r, x) => x > r[0] && x < r[1];
// Each bumper meets its wing just clear of the wheel arch, from the arch lip
// up to just under the side crease.
const bumperSeams = st => [st.axles[0] + st.archR + 0.045, st.axles[1] - st.archR - 0.045];

function classify(st, shape, x, j) {
  if (j === 0) return 'under';
  if (j <= 2) return 'liner';
  if (j === 3) return shape.archTop(x) > 0 ? 'liner' : 'under';
  if (within(st.head, x) && j >= st.head[2] && j < st.head[3]) return 'head';
  // The tail cluster: red lamps over a clear reversing strip.
  if (within(st.tail, x) && j >= st.tail[2] && j < st.tail[3]) return j === st.tail[2] ? 'tailClear' : 'tail';
  if (st.clad && j < J_SIDE + 1) return 'clad';
  for (const [a, b, tint] of st.sideGlass) {
    if (j < J_BELT || j > J_BELT + 3 || !within([a, b], x)) continue;
    return j > J_BELT && j < J_BELT + 3 && within([a + 0.03, b - 0.03], x) ? tint : 'black';
  }
  for (const [[a, b], tint] of [[st.windscreen, 'screen'], [st.rearGlass, st.rearTint ?? 'clear']]) {
    if (j < J_ROOF || !within([a, b], x)) continue;
    return j > J_ROOF && within([a + 0.03, b - 0.03], x) ? tint : 'black';
  }
  for (const r of st.black) if (within(r, x) && j >= r[2] && j < r[3]) return 'black';
  return 'paint';
}

// Builds the body shell as triangle lists per finish, right half mirrored.
function buildShell(st, shape) {
  const xs = stations(st), nS = xs.length, L2 = st.L / 2;
  const P = new Float32Array(nS * NP * 3), shade = new Float32Array(nS * NP).fill(1);
  const seamKind = new Map(st.seams.map(s => [s, 'door']));
  seamKind.set(st.cowlSeam, 'cowl');
  for (const x of bumperSeams(st)) seamKind.set(x, 'bumper');
  for (let i = 0; i < nS; i++) {
    const x = xs[i], S = shape.section(x), kind = seamKind.get(x);
    for (let j = 0; j < NP; j++) {
      let [z, y] = S[j], k = 1;
      if (kind === 'door' && j >= 4 && j <= J_BELT) { z -= 0.004; k = 0.04; }
      if (kind === 'bumper' && j >= 4 && j <= J_SIDE + 3) { z -= 0.004; k = 0.04; }
      if (kind === 'cowl' && j >= J_ROOF) { y -= 0.004; k = 0.04; }
      if (j === J_GROOVE && x > st.cowlSeam && x < L2 - 0.004) { y -= 0.004; k = 0.04; }
      const o = (i * NP + j) * 3;
      P[o] = shape.warp(x, y, z); P[o + 1] = y; P[o + 2] = z;
      shade[i * NP + j] = k;
    }
  }
  const idx = [];
  for (let i = 0; i < nS - 1; i++) for (let j = 0; j < NP - 1; j++) {
    const a = i * NP + j, b = a + NP;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.BufferAttribute(P, 3));
  grid.setIndex(idx);
  grid.computeVertexNormals();
  const N = grid.attributes.normal.array;
  for (let i = 0; i < nS; i++) for (const j of [0, NP - 1]) {
    const o = (i * NP + j) * 3, l = Math.hypot(N[o], N[o + 1]) || 1;
    N[o] /= l; N[o + 1] /= l; N[o + 2] = 0;
  }

  const out = {};
  const bucket = k => (out[k] ??= { p: [], n: [], s: [] });
  const a = V(), b = V(), c = V();
  const put = (B, vs, side, off) => {
    a.fromArray(P, vs[0] * 3); b.fromArray(P, vs[1] * 3); c.fromArray(P, vs[2] * 3);
    if (b.sub(a).cross(c.sub(a)).lengthSq() < 1e-12) return;
    const order = side > 0 ? vs : [vs[0], vs[2], vs[1]];
    for (const v of order) {
      const o = v * 3;
      B.p.push(P[o] + N[o] * off, P[o + 1] + N[o + 1] * off, (P[o + 2] + N[o + 2] * off) * side);
      B.n.push(N[o], N[o + 1], N[o + 2] * side);
      B.s.push(shade[v]);
    }
  };
  for (let i = 0; i < nS - 1; i++) for (let j = 0; j < NP - 1; j++) {
    const kind = classify(st, shape, (xs[i] + xs[i + 1]) / 2, j);
    const q0 = i * NP + j, q1 = q0 + NP;
    for (const side of [1, -1]) for (const tri of [[q0, q1, q0 + 1], [q1, q1 + 1, q0 + 1]]) {
      put(bucket(kind), tri, side, 0);
      // Behind each lamp lens: a chrome reflector 35 mm deep in the
      // headlamps, and 28 mm deep in the tail clusters, red behind red.
      if (kind === 'head') put(bucket('reflector'), tri, side, -0.035);
      if (kind === 'tail' || kind === 'tailClear') put(bucket(kind === 'tail' ? 'tailBack' : 'reflector'), tri, side, -0.028);
    }
  }
  // Flat caps close the nose and tail inside the bumper faces.
  for (const [i, dir] of [[nS - 1, 1], [0, -1]]) {
    const ring = [];
    for (let j = 0; j < NP; j++) ring.push(V().fromArray(P, (i * NP + j) * 3));
    for (let j = NP - 2; j > 0; j--) ring.push(ring[j].clone().setZ(-ring[j].z));
    const yc = (ring[0].y + ring[NP - 1].y) / 2, C = V(shape.warp(xs[i], yc, 0), yc, 0);
    const B = bucket('paint');
    for (let j = 0; j < ring.length; j++) {
      const p = ring[j], q = ring[(j + 1) % ring.length];
      const n = q.clone().sub(C).cross(p.clone().sub(C));
      if (n.lengthSq() < 1e-12) continue;
      const flip = n.x * dir < 0, tri = flip ? [C, p, q] : [C, q, p];
      n.normalize().multiplyScalar(flip ? -1 : 1);
      for (const v of tri) { B.p.push(v.x, v.y, v.z); B.n.push(n.x, n.y, n.z); B.s.push(1); }
    }
  }
  const geoms = {};
  for (const [k, B] of Object.entries(out)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(B.s, 1));
    geoms[k] = g;
  }
  return { geoms, xs, P, N };
}

// ---- Small geometry helpers ----
// Surface of revolution about +z. The profile runs [radius, depth]; the
// surface faces to the right of its direction of travel.
function revolve(profile, segs) {
  const n = profile.length, pos = [], idx = [];
  for (let i = 0; i < segs; i++) {
    const a = i / segs * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    for (const [r, h] of profile) pos.push(r * c, r * s, h);
  }
  for (let i = 0; i < segs; i++) {
    const i1 = (i + 1) % segs;
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = i1 * n + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

// A six-sided solid from its eight corners: four at each end, in order.
function hexa(c) {
  const faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const pos = [], centre = c.reduce((s, p) => s.add(p), V()).multiplyScalar(1 / 8);
  for (const f of faces) {
    const [p, q, r, s] = f.map(i => c[i]);
    let quad = [p, q, r, s];
    const n = q.clone().sub(p).cross(r.clone().sub(p));
    if (n.dot(p.clone().sub(centre)) < 0) quad = [p, s, r, q];
    for (const i of [0, 1, 2, 0, 2, 3]) pos.push(quad[i].x, quad[i].y, quad[i].z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const box = (cx, cy, cz, sx, sy, sz) => new THREE.BoxGeometry(sx, sy, sz).translate(cx, cy, cz).toNonIndexed();

// ---- Wheels ----
// Tyre section from the inner bead to the outer bead: a bulging sidewall,
// rounded shoulders and a tread with two circumferential grooves.
function tyreGeometry({ R, W, rim }) {
  const w = W / 2, g = 0.007;
  const wall = [[rim + 0.003, 0.84], [rim + 0.03, 0.97], [lerp(rim, R, 0.5), 1.03], [R - 0.035, 0.99], [R - 0.012, 0.91], [R - 0.002, 0.78]];
  const tread = [[R, -0.62], [R, -0.5], [R - g, -0.48], [R - g, -0.36], [R, -0.34], [R, 0.34], [R - g, 0.36], [R - g, 0.48], [R, 0.5], [R, 0.62]];
  const prof = [...wall.map(([r, h]) => [r, -h * w]), ...tread.map(([r, h]) => [r, h * w]), ...wall.slice().reverse().map(([r, h]) => [r, h * w])];
  return revolve(prof, 30);
}

// Moulded sidewall lettering: a 3 x 5 block font, raised 0.8 mm on the
// outer wall, the maker's name over the top and the size lower down.
const FONT = {
  T: '111010010010010', I: '111010010010111', D: '110101101101110', E: '111100110100111', W: '101101101111101',
  A: '010101111101101', Y: '101101010010010', R: '110101110101101', 0: '111101101101111', 1: '010110010010111',
  2: '111001111100111', 5: '111100111001111', 6: '111100111101111', '/': '001001010100100', ' ': '000000000000000',
};
const SIDEWALL_TEXT = [['TIDEWAY', 95, 0.0062], ['205/55 R16', 300, 0.0038]];
function tyreLettering({ R, W, rim }) {
  const w = W / 2, prof = [[rim + 0.003, 0.84], [rim + 0.03, 0.97], [lerp(rim, R, 0.5), 1.03], [R - 0.035, 0.99], [R - 0.012, 0.91], [R - 0.002, 0.78]];
  const face = r => {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, h0] = prof[i], [r1, h1] = prof[i + 1];
      if (r <= r1) return lerp(h0, h1, clamp((r - r0) / (r1 - r0), 0, 1)) * w;
    }
    return prof[prof.length - 1][1] * w;
  };
  const rm = lerp(rim, R, 0.57), pos = [];
  // Text runs clockwise seen from outside, so it reads left to right.
  const put = (tx, ty, th0) => { const th = th0 - tx / rm, r = rm + ty; return [r * Math.cos(th), r * Math.sin(th), face(r) + 0.0008]; };
  for (const [text, deg, cell] of SIDEWALL_TEXT) {
    const th0 = deg * Math.PI / 180, width = (text.length * 4 - 1) * cell;
    [...text].forEach((ch, k) => {
      const bits = FONT[ch] ?? FONT[' '];
      for (let row = 0; row < 5; row++) {
        for (let c = 0; c < 3; c++) {
          if (bits[row * 3 + c] !== '1' || (c > 0 && bits[row * 3 + c - 1] === '1')) continue;
          let e = c;
          while (e < 2 && bits[row * 3 + e + 1] === '1') e++;
          const x0 = (k * 4 + c) * cell - width / 2, x1 = (k * 4 + e + 1) * cell - width / 2;
          const y1 = (2.5 - row) * cell, y0 = y1 - cell;
          const a = put(x0, y0, th0), b = put(x1, y0, th0), cc = put(x1, y1, th0), dd = put(x0, y1, th0);
          pos.push(...a, ...b, ...cc, ...a, ...cc, ...dd);
        }
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Alloy wheel, outer face towards +z: lip, barrel, ten spokes in pairs,
// centre cap and nuts, with the brake disc and caliper behind.
function wheelParts({ W, rim }, flip) {
  const w = W / 2, parts = [];
  const lipR = rim - 0.017;
  parts.push(['alloy', revolve([[rim + 0.006, w * 0.84], [rim + 0.002, w * 0.96], [rim - 0.007, w * 0.99], [lipR, w * 0.94]], 30)]);
  parts.push(['barrel', revolve([[lipR, w * 0.94], [lipR - 0.004, w * 0.7], [lipR - 0.008, -w * 0.6], [lipR - 0.02, -w * 0.85]], 24)]);
  parts.push(['dark', revolve([[lipR - 0.02, -w * 0.85], [0.02, -w * 0.85]], 16)]);
  const face = r => lerp(w * 0.8, w * 0.93, (r - 0.055) / (lipR - 0.055));
  for (let k = 0; k < 5; k++) for (const da of [-0.14, 0.14]) {
    const th = k / 5 * Math.PI * 2 + da + Math.PI / 2, c = Math.cos(th), s = Math.sin(th);
    const at = (r, u, h) => V(r * c - u * s, r * s + u * c, h);
    const r0 = 0.05, r1 = lipR + 0.002, u0 = 0.013, u1 = 0.01, t = 0.028;
    const spoke = hexa([at(r0, -u0, face(r0)), at(r0, u0, face(r0)), at(r0, u0, face(r0) - t), at(r0, -u0, face(r0) - t),
      at(r1, -u1, face(r1)), at(r1, u1, face(r1)), at(r1, u1, face(r1) - t), at(r1, -u1, face(r1) - t)]);
    parts.push(['alloy', spoke]);
  }
  parts.push(['alloy', revolve([[0.07, w * 0.72], [0.066, w * 0.8], [0.032, w * 0.84], [0.03, w * 0.9], [0.0, w * 0.92]], 20)]);
  for (let k = 0; k < 5; k++) {
    const th = (k + 0.5) / 5 * Math.PI * 2 + Math.PI / 2;
    parts.push(['nut', new THREE.CylinderGeometry(0.009, 0.009, 0.014, 6).rotateX(Math.PI / 2)
      .translate(0.045 * Math.cos(th), 0.045 * Math.sin(th), w * 0.82).toNonIndexed()]);
  }
  // Disc and hat, then the caliper behind the axle at the top.
  parts.push(['disc', revolve([[0.152, -w * 0.62], [0.152, -w * 0.32], [0.075, -w * 0.32], [0.072, -w * 0.1], [0.0, -w * 0.1]], 28)]);
  // Mirrored on the left so the caliper stays behind the axle.
  const ca = flip ? Math.PI * 0.28 : Math.PI * 0.72, cc = Math.cos(ca), cs = Math.sin(ca);
  parts.push(['caliper', new THREE.BoxGeometry(0.05, 0.12, 0.05).rotateZ(ca).translate(0.128 * cc, 0.128 * cs, -w * 0.4).toNonIndexed()]);
  return parts;
}

// Four wheels in car-local space: front pair steered, tyres flattened
// where they meet the ground. Returns [surface, geometry, colour].
export function wheelSet(st, shape, steer, rimColor) {
  const { W, track } = st.tyre, out = [];
  const finish = { alloy: ['stainless', rimColor], barrel: ['stainless', 0x55595d], nut: ['stainless', 0x9ca1a6],
    dark: ['rubber', 0x0b0c0d], disc: ['metal', 0x7d7671], caliper: ['powder', 0x2d3033] };
  for (const [ai, ax] of st.axles.entries()) for (const side of [1, -1]) {
    const W4 = new THREE.Matrix4().compose(V(ax, shape.wcy, track * side),
      new THREE.Quaternion().setFromAxisAngle(UP, (side < 0 ? Math.PI : 0) + (ai === 0 ? steer : 0)), V(1, 1, 1));
    const tyre = tyreGeometry(st.tyre).applyMatrix4(W4), p = tyre.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y >= 0.06) continue;
      // Contact patch: flat on the ground, the sidewall bulging over it.
      const bulge = smooth(0.06, 0.0, y) * 0.007, dz = p.getZ(i) - track * side;
      p.setY(i, Math.max(y, 0.0));
      if (Math.abs(dz) > W * 0.3) p.setZ(i, p.getZ(i) + Math.sign(dz) * bulge);
    }
    out.push(['rubber', tyre, 0x18191a]);
    out.push(['rubber', tyreLettering(st.tyre).applyMatrix4(W4), 0x2e2f30]);
    for (const [kind, g] of wheelParts(st.tyre, side < 0)) out.push([finish[kind][0], g.applyMatrix4(W4), finish[kind][1]]);
  }
  return out;
}

// ---- Number plates ----
// One 1024-wide canvas: a row of two 520 x 111 mm plates per car, front
// white, rear yellow, then a last row with the taxi's roof-sign face (left)
// and the parcel firm's name panel (right). The emissive copy lights only
// the roof sign.
function atlasCell(g, col, n) {
  const uv = g.attributes.uv, AH = 128 * (n + 1), v0 = 1 - (n * 128 + 9 + 110) / AH, v1 = 1 - (n * 128 + 9) / AH;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / 2, lerp(v0, v1, uv.getY(i)));
  return g;
}
function plateTexture(cars) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 128 * (cars.length + 1);
  const ctx = canvas.getContext('2d');
  const glow = document.createElement('canvas');
  glow.width = 1024; glow.height = canvas.height;
  const gtx = glow.getContext('2d');
  gtx.fillStyle = '#000'; gtx.fillRect(0, 0, 1024, glow.height);
  const y = cars.length * 128 + 9;
  for (const c of [ctx, gtx]) {
    c.fillStyle = c === ctx ? '#f4c21c' : '#ffd23a';
    c.fillRect(0, y, 512, 110);
    c.fillStyle = '#111';
    c.fillRect(0, y, 512, 8); c.fillRect(0, y + 102, 512, 8);
    c.font = '700 74px "DejaVu Sans", "Liberation Sans", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText?.('TAXI', 256, y + 57, 300);
  }
  // Livery panel: white ground, the name in petrol blue with an orange arrow.
  ctx.fillStyle = '#eceeec'; ctx.fillRect(512, y, 512, 110);
  ctx.fillStyle = '#e46a1c';
  ctx.beginPath(); ctx.moveTo(530, y + 30); ctx.lineTo(580, y + 30); ctx.lineTo(604, y + 55); ctx.lineTo(580, y + 80); ctx.lineTo(530, y + 80); ctx.lineTo(554, y + 55); ctx.fill();
  ctx.fillStyle = '#17485a';
  ctx.font = 'italic 800 44px "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText?.('QUAYSIDE', 618, y + 38, 380);
  ctx.font = '600 30px "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.fillText?.('PARCELS  ·  same day', 620, y + 80, 380);
  cars.forEach((car, i) => {
    for (const [col, fill] of [[0, '#f2f2ee'], [1, '#f1c51c']]) {
      const x = col * 512, y = i * 128 + 9;
      ctx.fillStyle = '#202020';
      ctx.fillRect(x, y, 512, 110);
      ctx.fillStyle = fill;
      ctx.fillRect(x + 3, y + 3, 506, 104);
      ctx.fillStyle = '#121212';
      ctx.font = '700 86px "DejaVu Sans Condensed", "Liberation Sans Narrow", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText?.(car.plate, x + 256, y + 58, 470);
    }
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.userData.glow = new THREE.CanvasTexture(glow);
  map.userData.glow.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// ---- Materials ----
const BEAD_PARS = /* glsl */`
varying vec3 vBeadP;
vec2 beadHash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
// One layer of rain beads on a square grid: the slope of a shallow dome
// inside each bead, flat between them. 'fill' is the share of cells wet.
vec2 beadSlope(vec2 p, float cell, float fill) {
  vec2 q = p / cell, id = floor(q), f = fract(q);
  vec2 h = beadHash(id);
  if (h.x > fill) return vec2(0.0);
  vec2 c = 0.3 + 0.4 * beadHash(id + 17.0);
  vec2 d = (f - c) / (0.16 + 0.16 * h.y);
  float l2 = dot(d, d);
  return l2 < 1.0 ? d * 0.8 / sqrt(max(1.0 - 0.85 * l2, 0.05)) : vec2(0.0);
}
`;
// Beads tilt the clear-coat normal on panels that face the sky. Each layer
// fades out before its cells shrink below a pixel.
const BEAD_APPLY = /* glsl */`
#ifdef USE_CLEARCOAT
{
  vec2 bp = vBeadP.xz;
  float fw = length(fwidth(bp));
  vec3 wN = inverseTransformDirection(clearcoatNormal, viewMatrix);
  float up = smoothstep(0.45, 0.8, wN.y) * (gl_FrontFacing ? 1.0 : 0.0);
  vec2 bs = beadSlope(bp, 0.011, 0.3) * (1.0 - smoothstep(0.002, 0.005, fw))
          + beadSlope(bp + 0.37, 0.026, 0.2) * (1.0 - smoothstep(0.005, 0.012, fw));
  bs *= up;
  if (dot(bs, bs) > 0.0) clearcoatNormal = normalize((viewMatrix * vec4(normalize(wN + vec3(bs.x, 0.0, bs.y)), 0.0)).xyz);
}
#endif
`;
// The inside of the shell is the trim seen through the glass, all matt:
// a pale grey cloth headliner over dark door cards and pillars.
const INSIDE = /* glsl */`
#ifdef USE_CLEARCOAT
if (gl_FrontFacing) {
  // Standing water on the roof, bonnet and boot lid: the paint under a
  // film of rain reads deeper and darker, the beads scattered over it.
  // The beads themselves are in the clear coat's normal (BEAD_APPLY), so
  // they show as points of light, not dark dots in the colour.
  vec3 wN0 = inverseTransformDirection(normal, viewMatrix);
  float wet0 = smoothstep(0.4, 0.85, wN0.y);
  float k0 = 1.0 - wet0 * 0.2;
  material.diffuseColor *= k0;
  material.diffuseContribution *= k0;
}
#endif
if (!gl_FrontFacing) {
  float lining = mix(0.02, 0.15, 1.0 - smoothstep(-0.85, -0.55, inverseTransformDirection(normal, viewMatrix).y));
  material.diffuseColor = vec3(lining);
  material.diffuseContribution = vec3(lining);
  material.metalness = 0.0;
  material.roughness = 0.9;
  material.specularColor = vec3(0.02);
  material.specularColorBlended = vec3(0.02);
  #ifdef USE_CLEARCOAT
    material.clearcoat = 0.0;
  #endif
}
`;

function paintMaterial(level) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide });
  m.name = 'tidewayCarPaint';
  m.customProgramCacheKey = () => 'tideway-car-paint';
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBeadP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBeadP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + BEAD_PARS)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + BEAD_APPLY)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + INSIDE);
  };
  level.mats?.surfaceOf?.set(m, 'metal');
  level.mats?.applyUnify?.(m, { grime: 0.05, wet: 0.25, rmin: 0.12, sat: 1, contact: 0.3, streaks: 0.12 });
  return m;
}

// Forecourt probes in Level.applyInteriorOcclusion already supply the
// reflected scene and compensate specular for transparency. Raise opacity
// towards grazing without adding a second, invented street reflection.
function glassMaterial(level, name, color, opacity) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.03, metalness: 0, ior: 1.5, envMapIntensity: 2,
    transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  m.name = name;
  m.customProgramCacheKey = () => 'tideway-car-glass';
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float cosV = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
      float edge = 1.0 - cosV;
      diffuseColor.a = mix(diffuseColor.a, 0.92, edge * edge * edge * edge);
      #include <opaque_fragment>`);
  };
  level.mats?.surfaceOf?.set(m, 'glass');
  return m;
}

// Red tail lens, clear enough to show the chambers and light guide behind.
function lensMaterial(level, lit) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04,
    emissive: lit ? new THREE.Color(0.24, 0.012, 0.006) : 0x000000, transparent: true, opacity: lit ? 0.7 : 0.6, depthWrite: false });
  m.name = lit ? 'tidewayCarTailLit' : 'tidewayCarTail';
  level.mats?.surfaceOf?.set(m, 'glass');
  level.mats?.applyUnify?.(m, { grime: 0.03, wet: 0.3, rmin: 0.1, sat: 1, contact: 0.2, streaks: 0 });
  return m;
}

function plateMaterial(level, map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.38, metalness: 0,
    emissive: 0xffffff, emissiveMap: map.userData.glow ?? null, emissiveIntensity: map.userData.glow ? 1.6 : 0 });
  m.name = 'tidewayCarPlates';
  level.mats?.surfaceOf?.set(m, 'metal');
  level.mats?.applyUnify?.(m, { grime: 0.08, wet: 0.3, rmin: 0.2, sat: 1, contact: 0.2, streaks: 0 });
  return m;
}

// Contact shadow under each car: sky and street light cannot reach the
// slab under the body, so it darkens hard under the sills and fades out
// a little past them. It also hides the wet reflections there.
function shadowMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0x030303, vertexColors: true, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'tidewayCarShadow';
  return m;
}

// Rings from the core out past the body: offset from the body outline in
// plan, and opacity.
const SHADOW_RINGS = [[-0.5, 0.9], [-0.2, 0.86], [-0.06, 0.74], [0.03, 0.5], [0.1, 0.26], [0.2, 0.09], [0.32, 0]];
function contactShadow(st) {
  const HW = curve(st.half), a = st.L / 2, N = 64, pos = [0, 0, 0], col = [1, 1, 1, SHADOW_RINGS[0][1]], idx = [];
  // A rounded rectangle on the plan, grown by o.
  const outline = (t, o) => {
    const c = Math.cos(t), n = Math.sin(t), e = 2 / 7;
    const x = Math.sign(c) * Math.abs(c) ** e * (a + o);
    return [x, Math.sign(n) * Math.abs(n) ** e * (HW(clamp(x, -a, a)) + o)];
  };
  for (const [o, k] of SHADOW_RINGS) for (let i = 0; i < N; i++) {
    const [x, z] = outline(i / N * Math.PI * 2, o);
    pos.push(x, 0, z); col.push(1, 1, 1, k);
  }
  for (let i = 0; i < N; i++) idx.push(0, 1 + (i + 1) % N, 1 + i);
  for (let r = 0; r + 1 < SHADOW_RINGS.length; r++) for (let i = 0; i < N; i++) {
    const a0 = 1 + r * N + i, a1 = 1 + r * N + (i + 1) % N, b0 = a0 + N, b1 = a1 + N;
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  g.setIndex(idx);
  return g.toNonIndexed();
}

// ---- Bays ----
// Thermoplastic road paint 3 mm proud. Its shoulders are rounded, dirt
// lies along its edges and tyres wear patches of it through to the
// concrete. The glass beads in it shed the rain film, so wet it darkens
// less than the concrete and takes a brighter sheen. vLine.x is the
// line's width, vLine.y runs -1 to 1 across it.
const LINE_FRAG = /* glsl */`
{
  float edge = (1. - abs(vLine.y)) * .5 * vLine.x, ew = fwidth(edge) + 1e-4;
  vec2 wp = vUWP.xz;
  float grit = texture2D(uNoise, wp * 7.3 + .21).r;
  float wn = texture2D(uNoise, wp * .8 + .37).b * .5 + texture2D(uNoise, wp * .9 + .13).g * .3 + grit * .2;
  float wear = smoothstep(.6, .75, wn) * (.45 + .4 * grit);
  float dirt = (1. - smoothstep(.003, .016 + ew, edge)) * (.6 + .4 * grit);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.15, .145, .135) * (.8 + .4 * grit), wear);
  diffuseColor.rgb *= 1. - .45 * dirt;
  roughnessFactor = min(1., roughnessFactor + .2 * wear + .15 * dirt);
  float rain = smoothstep(.15, .5, uWet);
  diffuseColor.rgb *= mix(1., 1.15, rain * (1. - wear));
  roughnessFactor = mix(roughnessFactor, .12 + .2 * wear + .1 * dirt, rain);
  // The shoulders tilt out across the line over the last 4 mm, faded out
  // once a pixel spans them.
  vec3 n0 = normalize(vUWN), dpx = dFdx(vUWP), dpy = dFdy(vUWP);
  vec3 r1 = cross(dpy, n0), r2 = cross(n0, dpx);
  float det = dot(dpx, r1);
  vec3 gv = (r1 * dFdx(vLine.y) + r2 * dFdy(vLine.y)) / (abs(det) > 1e-12 ? det : 1.);
  vec3 side = dot(gv, gv) > 0. ? normalize(gv) * sign(vLine.y) : vec3(0.);
  float tilt = .9 * (1. - smoothstep(0., .004, edge)) * (1. - smoothstep(.002, .006, ew)) * step(.5, n0.y);
  if (tilt > 0.) normal = normalize((viewMatrix * vec4(normalize(n0 + side * tilt), 0.)).xyz);
}
`;
function lineMaterial(level) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.62 });
  m.name = 'tidewayBayLine';
  m.customProgramCacheKey = () => 'tideway-bay-line';
  // Lying on the wet forecourt, lamps streak in it as in the concrete.
  m.userData.probeStreak = true;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLine;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLine = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLine;')
      .replace('#include <lights_physical_fragment>', LINE_FRAG + '#include <lights_physical_fragment>');
  };
  level.mats?.applyUnify?.(m, { grime: 0.15, wet: 0.45, rmin: 0.3, sat: 1, contact: 0.3, streaks: 0 });
  return m;
}
// Each line is laid in runs of half a metre or so, with small breaks and
// a slightly different tone per run.
function worn(b, x0, z0, x1, z1, w, color, seed) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0), tint = new THREE.Color(color);
  let s = seed, t = 0;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  while (t < len - 0.02) {
    const run = Math.min(len - t, 0.4 + 0.4 * rand()), gap = rand() < 0.35 ? 0.02 + 0.05 * rand() : 0;
    if (run <= gap) break;
    const m = (t + (run - gap) / 2) / len;
    const g = new THREE.BoxGeometry(run - gap, 0.003, w).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, w, p.getZ(i) * 2 / w);
    b.push(g.rotateY(ry).translate(lerp(x0, x1, m), FLOOR + 0.0015, lerp(z0, z1, m)), tint.clone().multiplyScalar(0.8 + 0.2 * rand()));
    t += run;
  }
}
function parkingBays(d, cars, line) {
  const { wall, bays, depth, stop, keep, exits } = PARKING, white = 0xd4d5cf, yellow = 0xd6a21e;
  let seed = 11;
  for (const s of [1, -1]) {
    const X = u => s * (wall + u), list = bays[s];
    // Bay lines from the wall out, each with a cross bar at its outer end.
    // Neighbouring bays share a line.
    const lines = [...new Set(list.flat())];
    for (const z of lines) {
      worn(line, X(0.2), z, X(depth - 0.1), z, 0.1, white, seed += 7);
      worn(line, X(depth - 0.05), z - 0.3, X(depth - 0.05), z + 0.3, 0.1, white, seed += 5);
    }
    // Precast rubber wheel stops, black with two yellow reflective bands,
    // in the used bays only: they sit under the parked car.
    for (const car of cars.filter(c => c.s === s)) {
      const zc = bayMid(s, car.bay), xs = X(stop);
      d.box(xs, FLOOR + 0.05, zc, 0.15, 0.1, 1.65, 0x141516, 'rubber', 0.02);
      for (const e of [-1, 1]) d.box(xs, FLOOR + 0.05, zc + e * 0.45, 0.152, 0.102, 0.2, yellow, 'powder', 0.02);
    }
    // Yellow hatching: a keep-clear box in front of each entrance and fire
    // exit, and the walkway between two bays that do not touch (its long
    // sides are the bay lines).
    const hatch = (zc, h, u0, u1, edges) => {
      if (edges) {
        worn(line, X(u0), zc - h, X(u1 - 0.04), zc - h, 0.08, yellow, seed += 3);
        worn(line, X(u0), zc + h, X(u1 - 0.04), zc + h, 0.08, yellow, seed += 3);
      }
      worn(line, X(u1), zc - h, X(u1), zc + h, 0.08, yellow, seed += 3);
      // Diagonals at 45 degrees every 0.5 m, clipped to the box.
      for (let c = -(u1 - u0) - 0.1; c <= 2 * h + 0.1; c += 0.5) {
        const pts = [];
        for (const u of [u0, u1]) { const v = u - u0 + c - h; if (v >= -h && v <= h) pts.push([u, v]); }
        for (const v of [-h, h]) { const u = u0 + v + h - c; if (u > u0 && u < u1) pts.push([u, v]); }
        if (pts.length < 2) continue;
        const [[ua, va], [ub, vb]] = pts, l = Math.hypot(ub - ua, vb - va), k = 0.093 / l;
        if (l < 0.21) continue;
        worn(line, X(lerp(ua, ub, k)), zc + lerp(va, vb, k), X(lerp(ub, ua, k)), zc + lerp(vb, va, k), 0.07, yellow, seed += 3);
      }
    };
    for (const [zc, h] of exits[s]) hatch(zc, h, 0.25, 0.25 + keep, true);
    list.forEach(([, z1], i) => {
      const z2 = list[i + 1]?.[0];
      if (z2 > z1 + 0.5) hatch((z1 + z2) / 2, (z2 - z1) / 2 - 0.05, 0.2, depth - 0.14, false);
    });
  }
}

// ---- One body style, built once in car-local space ----
function buildStyle(st) {
  const shape = makeShape(st);
  const { geoms, xs, P, N } = buildShell(st, shape);
  const L2 = st.L / 2, parts = [];
  // part: [finish, geometry, colour]; finish is a detail surface or one of
  // the car's own: paint (body colour), black, lens, tail, glow.
  const add = (finish, g, color = null) => parts.push([finish, g, color]);
  const sec = x => shape.section(x);
  // Surface points on the side wall and on the top, by height and by z.
  const sideAt = (x, y) => {
    const S = sec(x);
    for (let j = J_SIDE; j < J_ROOF; j++) {
      const [z0, y0] = S[j], [z1, y1] = S[j + 1];
      if (y >= y0 && y <= y1 && y1 > y0) {
        const t = (y - y0) / (y1 - y0);
        return { z: lerp(z0, z1, t), tilt: Math.atan2(z0 - z1, y1 - y0) };
      }
    }
    return { z: S[J_BELT][0], tilt: 0 };
  };
  const topAt = (x, z) => {
    const S = sec(x);
    for (let j = J_ROOF; j < NP - 1; j++) {
      const [z0, y0] = S[j], [z1, y1] = S[j + 1];
      if (z <= z0 && z >= z1) return V(shape.warp(x, y0, z), lerp(y0, y1, (z0 - z) / Math.max(z0 - z1, 1e-6)), z);
    }
    return V(x, S[NP - 1][1], z);
  };
  const onTop = (x, z, lift) => {
    const p = topAt(x, Math.abs(z)), px = topAt(x + 0.01, Math.abs(z)), pz = topAt(x, Math.abs(z) + 0.01);
    const n = pz.sub(p).cross(px.sub(p)).normalize();
    if (n.y < 0) n.negate();
    p.z = z; n.z *= Math.sign(z) || 1;
    return p.addScaledVector(n, lift);
  };

  // Bumpers, grille and plates sit on the flat caps and follow the warp.
  const warpGeom = g => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, shape.warp(p.getX(i), p.getY(i), p.getZ(i)));
    g.computeVertexNormals();
    return g;
  };
  // Grille: gloss louvres tilted to catch the light over a dark recess, in
  // a satin frame with a badge in the middle. Intake: a gloss black mesh
  // in its own surround over a rubber splitter lip, with a fog lamp in a
  // black bezel either side.
  const [g0, g1, gz] = st.grille, [i0, i1, iz] = st.intake, gy = (g0 + g1) / 2, iy = (i0 + i1) / 2;
  add('rubber', warpGeom(box(L2 + 0.002, gy, 0, 0.008, g1 - g0, gz * 2)), 0x08090a);
  const louvres = Math.max(2, Math.round((g1 - g0) / 0.02) - 1);
  for (let k = 1; k <= louvres; k++) {
    const y = lerp(g0, g1, k / (louvres + 1));
    add('black', warpGeom(new THREE.BoxGeometry(0.016, 0.0035, gz * 2 - 0.02).rotateZ(-0.45).translate(L2 + 0.008, y, 0).toNonIndexed()));
  }
  for (const y of [g0 + 0.005, g1 - 0.005]) add('stainless', warpGeom(box(L2 + 0.012, y, 0, 0.008, 0.01, gz * 2)), 0xb7bcc1);
  for (const z of [-1, 1]) add('stainless', warpGeom(box(L2 + 0.012, gy, z * (gz - 0.005), 0.008, g1 - g0, 0.01)), 0xb7bcc1);
  add('stainless', warpGeom(new THREE.CylinderGeometry(1, 1, 0.006, 20).rotateZ(Math.PI / 2).scale(1, 0.02, 0.034).translate(L2 + 0.019, gy, 0).toNonIndexed()), 0xd0d4d8);
  // Hide the backing edges 2 mm behind the grille trim. Extending to
  // the full opening put them on the painted bumper's return.
  add('rubber', warpGeom(box(L2 + 0.003, iy, 0, 0.01, i1 - i0 - .004, iz * 2)), 0x0c0d0e);
  const bars = Math.round(iz * 2 / 0.04);
  for (let k = 1; k < bars; k++) add('black', warpGeom(box(L2 + 0.009, iy, -iz + k * 2 * iz / bars, 0.008, i1 - i0 - 0.01, 0.006)));
  add('black', warpGeom(box(L2 + 0.01, iy, 0, 0.008, 0.006, iz * 2 - 0.01)));
  for (const y of [i0 + 0.004, i1 - 0.004]) add('black', warpGeom(box(L2 + 0.014, y, 0, 0.012, 0.008, iz * 2 + 0.01)));
  add('rubber', warpGeom(box(L2 + 0.012, i0 - 0.022, 0, 0.03, 0.014, iz * 2 + 0.14)), 0x111213);
  for (const z of [-1, 1]) {
    const disc = (r, t, x) => new THREE.CylinderGeometry(r, r, t, 18).rotateZ(Math.PI / 2).translate(x, iy, z * (iz + 0.065)).toNonIndexed();
    add('black', warpGeom(disc(0.04, 0.008, L2 + 0.003)));
    add('laminate', warpGeom(disc(0.027, 0.006, L2 + 0.007)), 0xc9cdd0);
  }
  // Rear: bumper shut line and a black diffuser.
  const rb = shape.B(-L2) + st.rear.Ry;
  add('black', warpGeom(box(-L2 - 0.002, st.bumperSeam, 0, 0.006, 0.004, 1.1)));
  add('rubber', warpGeom(box(-L2 - 0.004, rb + 0.035, 0, 0.012, 0.07, 1.0)), 0x111213);
  // Reversing lamps and reflectors either side of the diffuser.
  for (const z of [-0.44, 0.44]) {
    add('laminate', warpGeom(box(-L2 - 0.006, rb + 0.1, z, 0.008, 0.03, 0.11)), 0xc9cdd0);
    add('tail', warpGeom(box(-L2 - 0.006, rb + 0.1, z * 0.78, 0.008, 0.022, 0.07)));
  }
  // Roof spoiler over the hatch glass, with the high brake lamp under it.
  if (st.spoiler) {
    const x = st.rearGlass[1], y = shape.T(x), zr = sec(x)[J_ROOF][0];
    add('paint', new THREE.BoxGeometry(0.17, 0.024, zr * 2 - 0.03).rotateZ(-0.1).translate(x - 0.06, y + 0.006, 0).toNonIndexed());
    add('tail', box(x - 0.135, y - 0.006, 0, 0.01, 0.012, 0.32));
  }

  // Folded door mirrors, body colour, on gloss black sails.
  {
    const x = st.mirror, y = shape.S(x) + 0.075, { z, tilt } = sideAt(x, y);
    for (const side of [1, -1]) {
      const g = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI).scale(0.115, 0.062, 0.07).rotateX(-tilt).translate(x, y, z + 0.004);
      if (side < 0) g.scale(1, 1, -1);
      add('paint', side < 0 ? flipWinding(g.toNonIndexed()) : g.toNonIndexed());
      const stalk = box(x + 0.1, y - 0.03, (z - 0.01) * side, 0.05, 0.03, 0.03);
      add('black', stalk);
    }
  }
  // Door handles: body-colour pulls over black pockets.
  for (const x of st.handles) {
    const y = shape.S(x) - 0.075, { z } = sideAt(x, y);
    for (const side of [1, -1]) {
      add('black', new THREE.CapsuleGeometry(0.016, 0.1, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 0.2).translate(x, y, (z + 0.001) * side).toNonIndexed());
      add('paint', new THREE.CapsuleGeometry(0.012, 0.11, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 0.55).translate(x, y, (z + 0.008) * side).toNonIndexed());
    }
  }
  // Wipers parked along the scuttle, and the hatch's rear wiper.
  {
    const xw = st.windscreen[1] - 0.06;
    for (const [z0, z1, pz] of [[0.66, 0.06, 0.32], [0.02, -0.56, -0.22]]) {
      let prev = null;
      for (let k = 0; k <= 5; k++) {
        const z = lerp(z0, z1, k / 5), p = onTop(xw - 0.02 * Math.sin(k / 5 * Math.PI), z, 0.012);
        if (prev) add('rubber', rodGeometry(prev, p, 0.007), 0x111214);
        prev = p;
      }
      const pivot = onTop(st.windscreen[1] + 0.03, pz, 0.01), mid = onTop(xw + 0.01, (z0 + z1) / 2, 0.022);
      add('rubber', rodGeometry(pivot, mid, 0.008), 0x151617);
    }
    if (st.antenna !== undefined) {
      const x = st.rearGlass[0] + 0.07, a = onTop(x, 0, 0.015), b = onTop(x + 0.2, 0.16, 0.015);
      add('rubber', rodGeometry(a, b, 0.008), 0x141516);
      add('black', new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.1, 0.05, 0.026).translate(st.antenna, shape.T(st.antenna) - 0.004, 0).toNonIndexed());
    }
  }
  // Roof rails on the people-carrier.
  if (st.rails) {
    const [x0, x1] = st.rails, zr = sec((x0 + x1) / 2)[J_ROOF][0] - 0.07;
    for (const side of [1, -1]) {
      const y = topAt((x0 + x1) / 2, zr).y;
      add('stainless', box((x0 + x1) / 2, y + 0.04, zr * side, x1 - x0, 0.025, 0.035), 0x2b2e31);
      for (const x of [x0 + 0.08, x1 - 0.08]) add('rubber', box(x, topAt(x, zr).y + 0.02, zr * side, 0.1, 0.04, 0.04), 0x151617);
    }
  }
  // Arch lips: black plastic beads round every wheel opening.
  for (const ax of st.axles) {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const x = ax + st.archR * 0.995 * Math.sin((k / 12 - 0.5) * Math.PI), S = sec(x);
      pts.push(V(x, S[4][1] + 0.004, S[J_SIDE + 1][0] - 0.004));
    }
    for (const side of [1, -1]) {
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => p.clone().setZ(p.z * side))), 20, 0.014, 5).toNonIndexed();
      add('rubber', g, 0x161718);
    }
  }
  // Headlamp internals: projectors in chrome rings and an unlit LED strip.
  {
    const [hx0, hx1, j0, j1] = st.head, ids = xs.map((x, i) => i).filter(i => xs[i] > hx0 && xs[i] < hx1);
    const pick = (f, j) => { const i = ids[Math.floor(f * (ids.length - 1))]; return [V().fromArray(P, (i * NP + j) * 3), V().fromArray(N, (i * NP + j) * 3)]; };
    for (const f of [0.35, 0.75]) {
      const [p, n] = pick(f, (j0 + j1) >> 1);
      for (const side of [1, -1]) {
        const c = p.clone().addScaledVector(n, -0.024).multiply(V(1, 1, side)), nn = n.clone().multiply(V(1, 1, side));
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), nn);
        add('glass', new THREE.SphereGeometry(0.024, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).applyQuaternion(q).translate(c.x, c.y, c.z).toNonIndexed(), 0x1b2126);
        add('stainless', new THREE.TorusGeometry(0.027, 0.004, 4, 14).applyQuaternion(q).translate(c.x, c.y, c.z).toNonIndexed(), 0xaab0b6);
      }
    }
    const strip = ids.map(i => V().fromArray(P, (i * NP + j0) * 3).addScaledVector(V().fromArray(N, (i * NP + j0) * 3), -0.012).add(V(0, 0.012, 0)));
    for (const side of [1, -1]) for (let k = 0; k < strip.length - 1; k++) {
      add('drl', rodGeometry(strip[k].clone().multiply(V(1, 1, side)), strip[k + 1].clone().multiply(V(1, 1, side)), 0.006));
    }
  }
  // Tail clusters: an LED light guide 12 mm behind the lens, in a C round
  // the red lamps from the tail face to the side.
  {
    const [tx0, tx1, j0, j1] = st.tail, ids = xs.map((x, i) => i).filter(i => xs[i] >= tx0 && xs[i] <= tx1);
    const at = (i, j) => V().fromArray(P, (i * NP + j) * 3).addScaledVector(V().fromArray(N, (i * NP + j) * 3), -0.012);
    const lo = ids.map(i => at(i, j0 + 1).lerp(at(i, j0 + 2), 0.35)), hi = ids.map(i => at(i, j1).lerp(at(i, j1 - 1), 0.35)).reverse();
    const path = [...lo, ...hi];
    for (const side of [1, -1]) for (let k = 0; k + 1 < path.length; k++) {
      add('guide', rodGeometry(path[k].clone().multiply(V(1, 1, side)), path[k + 1].clone().multiply(V(1, 1, side)), 0.0045));
    }
  }
  // Cabin, seen dimly through the glass: floor, dash, wheel, seats.
  {
    // Seat cloth is per car: 'seat' is replaced when the car is placed.
    const trim = 0x232528, seat = 'seat';
    // Floor between the wheel wells.
    const floorX = [st.axles[1] + st.archR + 0.02, st.axles[0] - st.archR - 0.02];
    add('rubber', box((floorX[0] + floorX[1]) / 2, shape.B(0) + 0.14, 0, floorX[1] - floorX[0], 0.04, 1.6), trim);
    const [d0, d1] = st.dash, dy = shape.S(d1) - 0.07;
    add('round', [(d0 + d1) / 2, dy, 0, d1 - d0, 0.15, 1.46, trim, 'rubber', 0.05, 0]);
    add('round', [d0 + 0.05, dy + 0.1, 0.37, 0.1, 0.07, 0.3, 0x141517, 'rubber', 0.02, 0]);
    const [wx, wy] = st.wheel;
    add('rubber', new THREE.TorusGeometry(0.18, 0.015, 6, 22).rotateY(Math.PI / 2).rotateZ(0.5).translate(wx, wy, 0.37).toNonIndexed(), 0x101112);
    add('rubber', rodGeometry(V(wx, wy, 0.37), V(wx + 0.18, wy - 0.09, 0.37), 0.03), 0x141516);
    const [fx, rx] = st.seats, base = shape.B(0) + 0.3;
    for (const z of [-0.37, 0.37]) {
      add('round', [fx + 0.22, base + 0.06, z, 0.5, 0.12, 0.48, seat, 'rubber', 0.035, 0]);
      add('round', [fx - 0.03, base + 0.4, z, 0.12, 0.62, 0.5, seat, 'rubber', 0.045, 0.22]);
      add('round', [fx - 0.13, base + 0.8, z, 0.1, 0.17, 0.27, seat, 'rubber', 0.035, 0.22]);
    }
    add('round', [rx + 0.3, base + 0.07, 0, 0.48, 0.13, 1.3, seat, 'rubber', 0.04, 0]);
    add('round', [rx, base + 0.4, 0, 0.12, 0.62, 1.32, seat, 'rubber', 0.045, 0.28]);
    for (const z of [-0.45, 0, 0.45]) add('round', [rx - 0.11, base + 0.77, z, 0.09, 0.14, 0.24, seat, 'rubber', 0.03, 0.28]);
    // Parcel shelf or boot floor behind the rear seats.
    const sx0 = -L2 + 0.25, sx1 = rx - 0.08, sy = st.rails ? base + 0.2 : shape.S(sx1) - 0.02;
    add('rubber', box((sx0 + sx1) / 2, sy, 0, sx1 - sx0, 0.025, 1.3), trim);
    const hx = st.windscreen[0] + 0.1;
    add('round', [hx, shape.T(hx) - 0.085, 0, 0.04, 0.06, 0.22, 0x0f1011, 'rubber', 0.012, 0]);
  }
  // The taxi's roof sign: a lit yellow box on a black foot, TAXI on its
  // front and back faces.
  if (st.sign) {
    const x = -0.3, y = shape.T(x) - 0.004;
    add('black', box(x, y + 0.012, 0, 0.17, 0.024, 0.56));
    add('signGlow', box(x, y + 0.075, 0, 0.11, 0.1, 0.52), new THREE.Color(1.2, 0.78, 0.1));
    add('black', box(x, y + 0.128, 0, 0.12, 0.008, 0.53));
    for (const dir of [1, -1]) add('atlas', new THREE.PlaneGeometry(0.5, 0.086).rotateY(dir * Math.PI / 2).translate(x + dir * 0.0565, y + 0.075, 0).toNonIndexed(), 0);
  }
  // The parcel firm's livery on the load area: its name panel on both
  // sides, following the panel, over an orange and petrol-blue band that
  // runs the length of the body.
  if (st.livery) {
    const xc = -1.08, w = 1.72, h = w * 110 / 512, yc = 1.22;
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(w, h, 16, 1).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = xc + p.getX(i), y = yc + p.getY(i);
        p.setXYZ(i, x, y, (sideAt(x, y).z + 0.003) * side);
        if (side < 0) uv.setX(i, 1 - uv.getX(i));
      }
      if (side < 0) for (let i = 0; i < p.count; i += 3) for (const att of [p, uv]) {
        const a = [], b = [];
        for (let k = 0; k < att.itemSize; k++) { a.push(att.array[(i + 1) * att.itemSize + k]); b.push(att.array[(i + 2) * att.itemSize + k]); }
        for (let k = 0; k < att.itemSize; k++) { att.array[(i + 1) * att.itemSize + k] = b[k]; att.array[(i + 2) * att.itemSize + k] = a[k]; }
      }
      g.computeVertexNormals();
      add('atlas', g, 1);
      for (let x = -2.1; x < 1.7; x += 0.2) {
        if (st.axles.some(ax => Math.abs(x + 0.1 - ax) < st.archR + 0.07)) continue;
        for (const [y, c] of [[0.66, 0xd8621c], [0.6, 0x17485a]]) {
          const { z, tilt } = sideAt(x + 0.1, y);
          add('enamel', new THREE.BoxGeometry(0.2, 0.05, 0.002).rotateX(-tilt).translate(x + 0.1, y, (z + 0.002) * side).toNonIndexed(), c);
        }
      }
    }
  }
  return { st, shape, geoms, parts };
}

function rodGeometry(a, b, r, segs = 6) {
  const axis = b.clone().sub(a), len = axis.length();
  const g = new THREE.CylinderGeometry(r, r, len, segs, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, axis.normalize()));
  const c = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(c.x, c.y, c.z).toNonIndexed();
}

function flipWinding(g) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i += 3) for (const att of [p, n]) {
    if (!att) continue;
    const x = att.getX(i + 1), y = att.getY(i + 1), z = att.getZ(i + 1);
    att.setXYZ(i + 1, att.getX(i + 2), att.getY(i + 2), att.getZ(i + 2));
    att.setXYZ(i + 2, x, y, z);
  }
  return g;
}

// Accumulates world-space triangles with vertex colours for one material.
class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; }
  push(g, color, shadeOn = false) {
    const p = g.attributes.position, n = g.attributes.normal, s = g.attributes.shade, uv = g.attributes.uv;
    const col = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      this.p.push(p.getX(i), p.getY(i), p.getZ(i));
      this.n.push(n.getX(i), n.getY(i), n.getZ(i));
      const k = shadeOn && s ? s.getX(i) : 1;
      this.c.push(col.r * k, col.g * k, col.b * k);
      if (uv) this.uv.push(uv.getX(i), uv.getY(i));
    }
  }
  mesh(material, name) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    // The body paint uses world coordinates. Only some of its pieces
    // have UVs, leaving a short, misaligned attribute if concatenated.
    if (this.uv.length && this.uv.length*3 === this.p.length*2) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.matrixAutoUpdate = false;
    m.receiveShadow = true;
    return m;
  }
}

const BLACK = 0x08090a, DRL = 0xd9dde0, CABIN_SHADE = 0.15;
const SHELL_FINISH = {
  under: ['rubber', 0x101112], liner: ['rubber', 0x0c0d0e], clad: ['rubber', 0x1a1b1d],
  reflector: ['stainless', 0x8d9298], tailBack: ['stainless', 0x8a1c1c],
};

// The gameplay shell follows the belt, roof and rake of the windscreen.
// Leave the cabin empty above the sill. GlassBreak can then open the
// individual panes without also exposing the dash or folded mirrors.
// All parts are closed metal cuboids for Physics._boxExit.
function parkedBody(physics, st, shape, M, q) {
  const front = BOX[0] / 2, width = BOX[1] / 2;
  const [a, b] = st.windscreen, roof = st.H, liner = roof - 0.036;
  const bonnet = shape.T(front - 0.65), cowl = shape.T(b);
  const mirror = st.mirror, belt = shape.S(mirror), sill = Math.max(belt, bonnet);
  const shoulder = width - 0.05, inner = 0.71, flank = (shoulder - inner) / 2;
  const add = (p, h, rot = q) => physics.addStaticBox(p.applyMatrix4(M), h, rot,
    { surface: 'metal', mantleProfile: true });
  function block(x0, x1, y0, y1, z = 0, w = width) {
    add(V((x0 + x1) / 2, (y0 + y1) / 2, z), V((x1 - x0) / 2, (y1 - y0) / 2, w));
  }

  // Keep the parking footprint solid at ground level. The shorter bonnet
  // on the van rises above the bottom of the door glass.
  block(-front, mirror + 0.095, -FLOOR, sill);
  block(mirror + 0.095, front, -FLOOR, bonnet);
  block(b - 0.16, front - 0.8, bonnet, cowl);
  const tail = st.rearGlass[1] + 0.07, back = Math.max(-front, st.rearGlass[0] - 0.03);
  block(back, tail, sill, roof);
  if (back + front > 0.1) block(-front, back, sill, shape.T(st.rearGlass[0]));
  block(tail, a, liner, roof);

  // Project the roof-to-cowl line down to the bonnet. Each side box
  // extends to the sill, but only 64 mm backs the glass itself.
  const drop = roof - bonnet, run = (b - a) * drop / (roof - cowl), span = Math.hypot(run, drop);
  const rake = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -Math.atan2(drop, run));
  const pitch = q.clone().multiply(rake);
  function slope(z, w, depth) {
    const offset = V(0, -depth / 2, z).applyQuaternion(rake);
    add(offset.add(V(a + run / 2, (roof + bonnet) / 2, 0)), V(span / 2, depth / 2, w), pitch);
  }
  slope(0, inner, 0.064);
  for (const side of [-1, 1]) {
    const z = side * (shoulder - flank);
    block(tail, a, sill, liner, z, flank);
    slope(z, flank, drop * run / span);
    block(mirror - 0.085, mirror + 0.085, belt + 0.025, belt + 0.125,
      side * (width + shoulder) / 2, (width - shoulder) / 2);
  }
}

export function forecourtCars(level, d, cars) {
  runNow(forecourtSteps(level, d, cars));
}

export function* forecourtSteps(level, d, cars = FORECOURT_CARS) {
  const styles = {};
  const batch = { paint: new Batch(), screen: new Batch(), clear: new Batch(), privacy: new Batch(), lens: new Batch(), tail: new Batch(),
    tailLit: new Batch(), glow: new Batch(), plate: new Batch(), line: new Batch() };
  const shadows = [];
  const physics = level.game?.physics;
  parkingBays(d, cars, batch.line);
  forecourtClutter(level, d);
  for (const [ci, car] of cars.entries()) {
    yield;
    const style = (styles[car.style] ??= buildStyle(STYLES[car.style]));
    const { st, shape, geoms, parts } = style;
    const q = new THREE.Quaternion().setFromAxisAngle(UP, car.yaw);
    const M = new THREE.Matrix4().compose(V(car.x, FLOOR, car.z), q, V(1, 1, 1));
    const world = g => g.clone().applyMatrix4(M);
    for (const [k, g] of Object.entries(geoms)) {
      if (k === 'paint') batch.paint.push(world(g), car.paint, true);
      else if (k === 'black') batch.paint.push(world(g), BLACK, true);
      else if (k === 'clear' || k === 'privacy' || k === 'screen') batch[k].push(world(g), 0xffffff);
      else if (k === 'head') batch.lens.push(world(g), 0xffffff);
      else if (k === 'tail') (car.lit ? batch.tailLit : batch.tail).push(world(g), 0x7a0b0b);
      else if (k === 'tailClear') batch.lens.push(world(g), 0xffffff);
      // A lit car's tail chambers glow behind the lens.
      else if (k === 'tailBack' && car.lit) batch.glow.push(world(g), new THREE.Color(0.5, 0.018, 0.01));
      else if (SHELL_FINISH[k]) d.add(world(g), SHELL_FINISH[k][1], SHELL_FINISH[k][0]);
    }
    for (const [finish, g, color] of parts) {
      if (finish === 'round') {
        // Rounded boxes go through the detail layer's bevelled box.
        const [x, y, z, w, h, dep, col, kind, r, rz] = g, c = V(x, y, z).applyMatrix4(M);
        // Under the roof the cabin gets a fraction of the street's light
        // (the bake does not see the roof): its trim is shaded to match.
        d.box(c.x, c.y, c.z, w, h, dep, new THREE.Color(col === 'seat' ? car.seat ?? 0x2c2e32 : col).multiplyScalar(CABIN_SHADE), kind, r, car.yaw, 0, rz);
      } else if (finish === 'paint') batch.paint.push(world(g), car.paint);
      else if (finish === 'black') batch.paint.push(world(g), BLACK);
      else if (finish === 'drl') (car.lit ? batch.glow.push(world(g), new THREE.Color(1.15, 1.12, 1.05)) : d.add(world(g), DRL, 'laminate'));
      else if (finish === 'tail') (car.lit ? batch.tailLit : batch.tail).push(world(g), 0x7a0b0b);
      else if (finish === 'signGlow') batch.glow.push(world(g), color);
      // Faces printed on the plate atlas's last row: [col] in place of uv.
      else if (finish === 'atlas') batch.plate.push(atlasCell(world(g), color, cars.length), 0xffffff);
      // Unlit, the light guide shows as a frosted pale red line.
      else if (finish === 'guide') (car.lit ? batch.glow.push(world(g), new THREE.Color(1.5, 0.07, 0.04)) : d.add(world(g), 0xc8504a, 'laminate'));
      else d.add(world(g), color, finish);
    }
    for (const [kind, g, color] of wheelSet(st, shape, car.steer, car.rim)) d.add(g.applyMatrix4(M), color, kind);
    for (const ax of st.axles) for (const side of [1, -1]) {
      level.blob?.(...wheelSpot(M, ax, st.tyre.track * side), 0.42, 0.3, car.yaw, FLOOR + 0.008, 1);
    }
    // Plates front and rear.
    for (const [col, dir, y] of [[0, 1, st.plate[0]], [1, -1, st.plate[1]]]) {
      const x = dir * (st.L / 2 + 0.006);
      const g = new THREE.PlaneGeometry(0.52, 0.111).rotateY(dir * Math.PI / 2).translate(x, y, 0).toNonIndexed();
      const uv = g.attributes.uv, AH = 128 * (cars.length + 1), v0 = 1 - (ci * 128 + 9 + 110) / AH, v1 = 1 - (ci * 128 + 9) / AH;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / 2, lerp(v0, v1, uv.getY(i)));
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) pa.setX(i, shape.warp(pa.getX(i), pa.getY(i), pa.getZ(i)) + dir * 0.002);
      batch.plate.push(g.applyMatrix4(M), 0xffffff);
    }
    // Contact shadow under the body.
    shadows.push(contactShadow(st).applyMatrix4(new THREE.Matrix4().compose(V(car.x, FLOOR + 0.0035, car.z), q, V(1, 1, 1))));
    if (physics) parkedBody(physics, st, shape, M, q);
    // Keep the original baked navigation proxy and plan dimensions.
    const H = (car.colH ?? st.H) + FLOOR, centre = V(car.x, H / 2, car.z);
    const proxy = new THREE.BoxGeometry(BOX[0], H, BOX[1]);
    proxy.applyMatrix4(new THREE.Matrix4().compose(centre, q, V(1, 1, 1)));
    level.navGeos?.push(proxy);
    level.minimapShapes?.push({ x: car.x, z: car.z, w: BOX[0], d: BOX[1], rot: car.yaw, fill: 'rgba(210,215,220,0.3)' });
  }
  yield;
  const map = plateTexture(cars);
  const mats = {
    paint: paintMaterial(level),
    // Windscreens pass most of the light, front door glass a little less;
    // everything behind the B-pillars is privacy glass passing about 30%.
    // Parked cars bead with rain all over, windscreens included.
    screen: rainGlass(glassMaterial(level, 'tidewayCarScreen', 0x1f2829, 0.5)),
    clear: rainGlass(glassMaterial(level, 'tidewayCarGlass', 0x1b2322, 0.58)),
    privacy: rainGlass(glassMaterial(level, 'tidewayCarPrivacy', 0x060708, 0.9)),
    lens: glassMaterial(level, 'tidewayCarLens', 0xffffff, 0.12),
    tail: lensMaterial(level, false), tailLit: lensMaterial(level, true),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    plate: plateMaterial(level, map), shadow: shadowMaterial(), line: lineMaterial(level),
  };
  mats.glow.name = 'tidewayCarGlow';
  for (const [k, b] of Object.entries(batch)) {
    const mesh = b.mesh(mats[k], 'tidewayCar-' + k);
    if (mesh && (k === 'paint' || k === 'line')) prepareRigid(mesh);
    if (mesh) level.group.add(mesh);
  }
  if (shadows.length) {
    const mesh = new THREE.Mesh(mergeGeometries(shadows), mats.shadow);
    mesh.name = 'tidewayCar-shadow';
    mesh.matrixAutoUpdate = false;
    level.group.add(mesh);
  }
}

// ---- What has gathered on each forecourt over the years ----
// East: the bay by the hall exit coned off for staff, and a council grit
// bin in the gap before the fire exit. West: a green telecoms cabinet by
// the hall door behind one galvanised guard bollard. Each solid item gets a
// collider and a navigation proxy.
function forecourtClutter(level, d) {
  const physics = level.game?.physics, { wall, bays } = PARKING;
  const block = (x, y, z, w, h, dep, surface = 'metal') => {
    physics?.addStaticBox(V(x, y, z), V(w / 2, h / 2, dep / 2), new THREE.Quaternion(), { surface });
    level.navGeos?.push(new THREE.BoxGeometry(w, h, dep).translate(x, y, z));
  };
  const turned = (pts, x, z, color, kind, segs = 16) =>
    d.add(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs).translate(x, FLOOR, z), color, kind);
  // Road cones, 750 mm: a square rubber base, an orange body with one wide
  // and one narrow white sleeve, each knocked a little out of true.
  const cone = (x, z, lean) => {
    d.box(x, FLOOR + 0.02, z, 0.38, 0.04, 0.38, 0x17181a, 'rubber', 0.012, lean);
    const body = [[0.001, 0.03], [0.175, 0.03], [0.168, 0.06], [0.04, 0.73], [0.03, 0.75], [0.001, 0.752]];
    turned(body, x, z, 0xe0521c, 'laminate');
    for (const [y0, y1] of [[0.4, 0.55], [0.6, 0.66]]) {
      const r = y => 0.168 - (0.128 * (y - 0.06)) / 0.67 + 0.0015;
      turned([[r(y0), y0], [r(y1), y1]], x, z, 0xe9ebe6, 'enamel');
    }
    block(x, 0.38, z, 0.34, 0.76, 0.34);
  };
  {
    const zc = (bays[1][0][0] + bays[1][0][1]) / 2;
    cone(wall + 4.35, zc - 0.62, 0.3);
    cone(wall + 4.2, zc + 0.55, -0.5);
    // Grit bin: yellow GRP, a sloping hinged lid with a lip, a hasp.
    const gz = bays[1].at(-1)[1] + 0.5, gx = wall + 0.29, yellow = 0xd8a417;
    d.box(gx, FLOOR + 0.31, gz, 0.48, 0.6, 0.7, yellow, 'laminate', 0.04);
    d.box(gx, FLOOR + 0.04, gz, 0.44, 0.08, 0.66, 0x8d6a12, 'laminate', 0.02);
    d.box(gx + 0.02, FLOOR + 0.63, gz, 0.53, 0.07, 0.76, yellow, 'laminate', 0.03, 0, 0, -0.12);
    d.box(gx + 0.246, FLOOR + 0.55, gz, 0.012, 0.09, 0.05, 0x4a4c4e, 'metal', 0.003);
    // Dirt and salt streaks down the front.
    for (const [u, len] of [[-0.18, 0.3], [0.05, 0.42], [0.21, 0.22]]) d.box(gx + 0.2425, FLOOR + 0.6 - len / 2, gz + u, 0.002, len, 0.03, 0x7d6a3a, 'laminate');
    block(gx, 0.36, gz, 0.52, 0.72, 0.76);
  }
  {
    // Telecoms cabinet: bottle green, two doors with a lock each, a vent
    // under the lid, an engineer's sticker, on its concrete plinth.
    const cz = bays[-1].at(-1)[1] + 0.62, cx = -(wall + 0.2), green = 0x2d4a37;
    d.box(cx, FLOOR + 0.05, cz, 0.36, 0.1, 0.62, 0x6d6e6a, 'stone', 0.01);
    d.box(cx, FLOOR + 0.66, cz, 0.3, 1.12, 0.56, green, 'paint', 0.015);
    d.box(cx - 0.005, FLOOR + 1.235, cz, 0.34, 0.04, 0.6, green, 'paint', 0.01);
    const fx = cx - 0.151;
    d.box(fx, FLOOR + 0.66, cz, 0.004, 1.02, 0.006, 0x1a241d, 'paint');
    for (const e of [-1, 1]) d.rod([fx, FLOOR + 0.78, cz + e * 0.09], [fx - 0.014, FLOOR + 0.78, cz + e * 0.09], 0.012, 0x9ea3a5, 'metal', 8);
    for (let i = 0; i < 4; i++) d.box(fx, FLOOR + 1.1 - i * 0.03, cz, 0.006, 0.01, 0.42, 0x1a241d, 'paint');
    d.box(fx - 0.001, FLOOR + 0.98, cz - 0.17, 0.002, 0.09, 0.08, 0xd9c24a, 'laminate');
    block(cx, 0.63, cz, 0.36, 1.26, 0.62);
    // Guard bollard, galvanised, with two reflective bands and a dome.
    const bx = cx - 0.7;
    d.rod([bx, FLOOR, cz], [bx, FLOOR + 0.95, cz], 0.07, 0x8e9497, 'metal', 16);
    d.add(new THREE.SphereGeometry(0.07, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(bx, FLOOR + 0.95, cz), 0x8e9497, 'metal');
    for (const y of [0.72, 0.84]) d.rod([bx, FLOOR + y, cz], [bx, FLOOR + y + 0.06, cz], 0.0715, 0xe9ebe6, 'enamel', 16);
    block(bx, 0.5, cz, 0.16, 1.0, 0.16);
  }
}

function wheelSpot(M, ax, z) {
  const p = V(ax, 0, z).applyMatrix4(M);
  return [p.x, p.z];
}

// Exposed for the QA probes.
export const carStyles = () => Object.fromEntries(Object.entries(STYLES).map(([k, st]) => [k, buildStyle(st)]));

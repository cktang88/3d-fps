import * as THREE from 'three';
import { WIPER } from './TidewayDetail.js';

// Two stopped single-section low-floor streetcars. Proportions follow the
// Pragoimex VarioLF: 15.1 m long, 2.5 m wide, 3.06 m to the body roof,
// a 0.30 m floor above the rail, three 1.3 m double doors a side
// and a driving cab at each end. Skirts hide the bogies 70 mm above the
// rail. Passengers can board through the open doors. The seats and cab
// bulkheads give cover, and the windows are open to sight and fire but too
// shallow to climb through.
export const TRAM = {
  z: 21.5, half: 7.55, width: 2.5, floor: 0.3, sill: 1.15, transom: 2.05, head: 2.5,
  doorTop: 2.41, ceiling: 2.62, roof: 3.06, cab: 6.05, doors: [-5.3, 0, 5.3], door: 1.3,
};
// Carriage bays between the doors, as car-local [start, end] along the body.
const BAYS = [[-4.65, -0.65], [0.65, 4.65]];
const sides = [-1, 1], halfPi = Math.PI / 2;
const RAKE = 0.12, RAKE_TAN = Math.tan(RAKE);

const maroon = 0x8e1527, ivory = 0xe6e2d6, roofGrey = 0xb4b9bb, skirt = 0x2a2d31;
const black = 0x0b0e11, rubber = 0x15181b, steel = 0x7d8a90, chrome = 0xb7c4c9;
const pinstripe = 0xff4d86, seatBlue = 0x2c3f66, shell = 0x9aa0a4, panel = 0xd8dbd7;
const ceilingWhite = 0xe2e3de, floorGrey = 0x34393e, yellow = 0xf0bd2c;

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
  // Visual helpers in car-local coordinates. u runs along the car.
  const box = (u, y, z, l, h, w, color, kind = 'enamel', r = 0) => d.box(X(u), y, z, l, h, w, color, kind, r);
  const glass = (u, y, z, l, h, yaw) => level.mesh('glass',
    new THREE.PlaneGeometry(l, h).rotateY(yaw).translate(X(u), y, z), { cast: false });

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

  // ---- Exterior skin ----
  const out = t => Z + t * (W + 0.004), inside = t => Z + t * (inner - 0.004);
  for (const t of sides) {
    const doorsOpen = open.includes(t);
    // Lower body between openings, pinstripe and skirt.
    const lower = [[-half + 0.18, -5.95], ...BAYS, [5.95, half - 0.18]];
    for (const [a, b] of lower) {
      box((a + b) / 2, (0.2 + S) / 2, out(t), b - a, S - 0.2, 0.012, maroon);
      box((a + b) / 2, S - 0.012, out(t) + t * 0.004, b - a, 0.026, 0.006, pinstripe);
    }
    box(0, 0.135, out(t) - t * 0.01, 2 * half - 0.5, 0.13, 0.012, skirt);
    // Window band: black glazing surround and the upper ivory cantrail.
    box(0, (H + C) / 2 + 0.03, out(t), 2 * half - 0.36, C - H + 0.06, 0.012, ivory);
    // Black window posts between the openings, lined grey on the inside.
    const cuts = [...TRAM.doors.map(c => [c - 0.65, c + 0.65]),
      ...windows.filter(w => w[2] === t).map(([u0, u1]) => [u0, u1])].sort((p, q) => p[0] - q[0]);
    let from = -half + 0.18;
    for (const [u0, u1] of [...cuts, [half - 0.18, half]]) {
      if (u0 - from > 0.01) {
        box((from + u0) / 2, (S + H) / 2, out(t) - t * 0.002, u0 - from, H - S, 0.01, black);
        box((from + u0) / 2, (S + H) / 2, inside(t), u0 - from, H - S, 0.006, panel, 'laminate');
      }
      from = Math.max(from, u1);
    }
    box(0, R - 0.02, out(t), 2 * half - 0.4, 0.05, 0.016, roofGrey);
    for (const c of TRAM.doors) {
      // Door portals: yellow nosing at the step, rubber edges, an amber
      // indicator above and the outside push button.
      box(c, F - 0.015, out(t) + t * 0.008, 1.3, 0.03, 0.05, yellow);
      box(c, 0.2, out(t), 1.3, 0.26, 0.012, skirt);
      box(c, TRAM.doorTop + 0.07, out(t) + t * 0.006, 1.34, 0.12, 0.014, black);
      box(c, TRAM.doorTop + 0.07, out(t) + t * 0.012, 0.12, 0.04, 0.01,
        doorsOpen ? new THREE.Color(0xffa43a).multiplyScalar(2.2) : 0x3a2a14, doorsOpen ? 'light' : 'enamel');
      const leaf = (u, offset) => {
        // A red kick panel and a tall glazed light in a black frame.
        const zz = out(t) + t * offset, top = TRAM.doorTop;
        box(u, (F + 1.0) / 2, zz, 0.62, 1.0 - F, 0.04, maroon);
        box(u, 1.03, zz, 0.62, 0.06, 0.04, black);
        box(u, top - 0.04, zz, 0.62, 0.08, 0.04, black);
        for (const e of sides) box(u + e * 0.285, (1.0 + top) / 2, zz, 0.05, top - 1.0, 0.04, black);
        glass(u, (1.06 + top - 0.08) / 2, zz, 0.52, top - 1.14, t > 0 ? 0 : Math.PI);
        box(u, 1.1, zz + t * 0.03, 0.42, 0.025, 0.02, chrome, 'metal');
      };
      for (const k of sides) {
        if (doorsOpen) {
          // Sliding plug leaves stand out from the body beside the opening.
          leaf(c + k * 0.98, 0.07);
          box(c + k * 0.98, TRAM.doorTop + 0.02, out(t) + t * 0.05, 0.3, 0.03, 0.06, steel, 'metal');
        } else leaf(c + k * 0.32, 0.0);
        box(c + k * 0.66, (F + TRAM.doorTop) / 2, out(t) + t * 0.006, 0.03, TRAM.doorTop - F, 0.02, rubber);
      }
      if (doorsOpen) {
        const button = c + 0.75;
        d.rod([X(button), 1.1, out(t)], [X(button), 1.1, out(t) + t * 0.02], 0.04, 0x1d2328, 'enamel', 12);
        d.rod([X(button), 1.1, out(t) + t * 0.02], [X(button), 1.1, out(t) + t * 0.026], 0.028,
          new THREE.Color(0x52ff8a).multiplyScalar(1.4), 'light', 12);
      }
    }
    // Amber side markers and the fleet number at each end.
    for (const u of [-6.7, -2.65, 2.65, 6.7]) {
      box(u, 0.58, out(t) + t * 0.008, 0.12, 0.05, 0.012, new THREE.Color(0xffa040).multiplyScalar(1.6), 'light');
    }
    for (const k of sides) put(number, X(k * 6.55), 0.86, out(t) + t * 0.012, 0.36, 0.16, t > 0 ? 0 : Math.PI);
    // A side destination display behind the glass by the middle door.
    box(-1.55, 2.33, Z + t * (W - 0.04), 1.0, 0.2, 0.02, black);
    lit('dest', X(-1.55), 2.33, Z + t * (W - 0.028), 0.9, 0.16, t > 0 ? 0 : Math.PI);
    // Road dirt darkens the skirt line.
    box(0, 0.27, out(t) + t * 0.004, 2 * half - 0.4, 0.14, 0.006, 0x4a2a26);
  }
  // Glazing for every saloon and cab window, with the hopper bar.
  for (const [u0, u1, t] of windows) {
    const u = (u0 + u1) / 2, l = u1 - u0;
    glass(u, (S + H) / 2, Z + t * (W - 0.035), l, H - S, t > 0 ? 0 : Math.PI);
    box(u, TRAM.transom, Z + t * (W - 0.03), l, 0.07, 0.07, black);
    box(u, S + 0.02, Z + t * (W - 0.03), l, 0.04, 0.09, rubber);
    box(u, H - 0.015, Z + t * (W - 0.03), l, 0.03, 0.075, rubber);
    for (const e of [u0 + 0.015, u1 - 0.015]) box(e, (S + H) / 2, Z + t * (W - 0.03), 0.03, H - S, 0.075, rubber);
  }

  // ---- Roof: rounded shell, equipment pods and the raised pantograph ----
  box(0, R - 0.19, Z, 2 * half - 0.3, 0.38, width + 0.01, roofGrey, 'enamel', 0.14);
  for (const u of [-3.7, 3.7]) {
    box(u, R + 0.17, Z, 1.9, 0.34, 1.6, chrome, 'metal', 0.12);
    for (let j = -5; j <= 5; j++) box(u + j * 0.15, R + 0.2, Z + 0.81, 0.05, 0.2, 0.02, 0x40484d, 'metal');
  }
  box(-1.45, R + 0.16, Z, 1.5, 0.32, 1.3, 0x3d4347, 'metal', 0.05);
  for (let j = -4; j <= 4; j++) box(-1.45 + j * 0.15, R + 0.33, Z, 0.06, 0.02, 1.2, 0x23282b, 'metal');
  pantograph(d, X(1.1), R, Z);
  for (const t of sides) {
    // Gutters along the cantrail drip onto the window band.
    box(0, R - 0.05, Z + t * (W + 0.02), 2 * half - 0.6, 0.04, 0.04, 0x5d666b, 'metal');
  }

  // ---- Cabs ----
  const wipers = [];
  for (const k of sides) {
    const end = k * half, ang = k > 0 ? halfPi : -halfPi;
    const outer = k === lead;
    // Rounded nose with the coupler flap, anticlimber and a black lamp band.
    box(end - k * 0.2, (0.07 + S + 0.05) / 2, Z, 0.4, S + 0.02, width - 0.04, maroon, 'enamel', 0.16);
    box(end - k * 0.02, 0.45, Z, 0.08, 0.6, 0.62, 0x6c1522, 'enamel', 0.03);
    box(end - k * 0.03, 0.73, Z, 0.07, 0.1, width - 0.4, rubber, 'enamel', 0.03);
    box(end - k * 0.05, 0.9, Z, 0.05, 0.26, width - 0.3, black, 'enamel', 0.03);
    box(end - k * 0.06, S - 0.012, Z, 0.06, 0.026, width - 0.2, pinstripe);
    box(end - k * 0.26, 0.135, Z, 0.4, 0.13, width - 0.2, skirt);
    for (const t of sides) {
      const zz = Z + t * 0.82;
      // Main lamp, with the tail lamp beside it. A stopped car shows white
      // at its leading end and red at the other.
      d.rod([X(end - k * 0.07), 0.9, zz], [X(end + k * 0.01), 0.9, zz], 0.085, chrome, 'metal', 16);
      d.rod([X(end + k * 0.01), 0.9, zz], [X(end + k * 0.02), 0.9, zz], 0.068,
        outer ? new THREE.Color(0xfff1d8).multiplyScalar(4) : 0x2a2622, outer ? 'light' : 'enamel', 16);
      d.rod([X(end - k * 0.05), 0.9, Z + t * 1.02], [X(end + k * 0.02), 0.9, Z + t * 1.02], 0.05,
        outer ? 0x3a1010 : new THREE.Color(0xff1a1a).multiplyScalar(2.6), outer ? 'enamel' : 'light', 12);
      // Indicator and marker lamps.
      box(end - k * 0.02, 1.04, Z + t * 1.0, 0.04, 0.05, 0.1, new THREE.Color(0xffa040).multiplyScalar(0.5), 'light');
      box(end - k * 0.12, R - 0.08, Z + t * 1.04, 0.05, 0.05, 0.1,
        outer ? new THREE.Color(0xffe6c0).multiplyScalar(2.5) : new THREE.Color(0xff2020).multiplyScalar(2.2), 'light');
      // Camera pod on a short arm in place of a mirror.
      d.rod([X(end - k * 0.35), 2.35, Z + t * W], [X(end - k * 0.35), 2.35, Z + t * (W + 0.2)], 0.018, black, 'metal', 8);
      box(end - k * 0.33, 2.33, Z + t * (W + 0.24), 0.16, 0.12, 0.09, 0x1d2126, 'enamel', 0.02);
    }
    // Windscreen: one pane in a black surround, wipers parked at the foot,
    // destination display and the high centre lamp above.
    // The windscreen leans back 7 degrees from the sill, under a projecting
    // brow that carries the destination display.
    const pane = end - k * 0.1, base = S + 0.08, lean = y => k * RAKE_TAN * (y - base);
    // A-pillars, sill and the header that carries the destination display.
    for (const t of sides) d.box(X(pane - k * 0.01 - lean((S + 2.64) / 2)), (S + 2.64) / 2, Z + t * 1.18,
      0.09, (2.64 - S) / Math.cos(RAKE), 0.14, black, 'enamel', 0, 0, 0, k * RAKE);
    box(pane - k * 0.01, S + 0.04, Z, 0.09, 0.08, width - 0.06, black);
    box(pane - k * 0.01 - lean(2.56), 2.56, Z, 0.09, 0.16, width - 0.06, black);
    level.mesh('glass', new THREE.PlaneGeometry(2.22, 1.26 / Math.cos(RAKE)).rotateX(-RAKE).rotateY(ang)
      .translate(X(pane + k * 0.012 - lean(1.85)), 1.85, Z), { cast: false });
    for (const t of sides) {
      put('drizzle', X(pane + k * 0.016 - lean(1.85)), 1.85, Z + t * 0.56, 1.08, 1.24, ang, { mirror: t > 0, wipe: true, pitch: -RAKE });
      wipers.push({ x: X(pane + k * (0.05 + 0.012 * (t > 0)) - lean(WIPER.y)), y: WIPER.y, z: Z + WIPER.z * t, side: t, tilt: k * RAKE });
    }
    // Rounded front corners: full-height radiused posts in the body colours.
    // The corner posts carry the livery bands: maroon, black glazing, ivory.
    for (const t of sides) {
      const cz = Z + t * (W - 0.1), cx = end - k * 0.11;
      d.rod([X(cx), 0.2, cz], [X(cx), S, cz], 0.1, maroon, 'enamel', 16);
      d.rod([X(cx), S, cz], [X(cx), H, cz], 0.1, black, 'enamel', 16);
      d.rod([X(cx), H, cz], [X(cx), R - 0.04, cz], 0.1, ivory, 'enamel', 16);
    }
    box(end - k * 0.13, 2.79, Z, 0.08, 0.32, width - 0.12, black);
    lit('dest', X(end - k * 0.088), 2.79, Z, 1.86, 0.3, ang);
    box(end - k * 0.13, R - 0.06, Z, 0.06, 0.07, 0.14,
      outer ? new THREE.Color(0xfff3dc).multiplyScalar(3) : 0x2b2b2b, outer ? 'light' : 'enamel');
    put(number, X(end + k * 0.01), 0.6, Z + 0.62, 0.32, 0.14, ang);
    // Cab interior seen through the windscreen: console, screens and seat.
    const back = k * TRAM.cab;
    box(end - k * 0.45, 1.05, Z, 0.5, 0.28, width - 0.3, 0x1e2329, 'enamel');
    box(end - k * 0.42, 1.24, Z, 0.42, 0.06, width - 0.4, 0x2c333a, 'enamel');
    // Driver displays: dim, mostly dark UI in black bezels.
    for (const t of [-0.45, 0, 0.45]) {
      box(end - k * 0.465, 1.33, Z + t, 0.035, 0.18, 0.28, 0x111417, 'enamel', 0.01);
      box(end - k * 0.485, 1.33, Z + t, 0.01, 0.13, 0.23,
        new THREE.Color(t ? 0x2f5a74 : 0x3f6e58).multiplyScalar(0.55), 'light');
    }
    box(back + k * 0.55, F + 0.5, Z, 0.5, 0.12, 0.5, 0x15191d, 'enamel', 0.03);
    box(back + k * 0.33, F + 0.95, Z, 0.08, 0.8, 0.48, 0x15191d, 'enamel', 0.03);
    box(end - k * 0.22, C - 0.12, Z, 0.25, 0.04, width - 0.4, 0x202529, 'enamel');
    // Bulkhead: pale panel on the saloon side, a door and a glazed light.
    for (const [y0, y1, z0, z1] of [[F, 1.5, -inner, inner], [2.2, C, -inner, inner], [1.5, 2.2, -inner, -0.8], [1.5, 2.2, 0.1, inner]]) {
      box(back - k * 0.035, (y0 + y1) / 2, Z + (z0 + z1) / 2, 0.01, y1 - y0, z1 - z0, panel, 'laminate');
      box(back + k * 0.035, (y0 + y1) / 2, Z + (z0 + z1) / 2, 0.01, y1 - y0, z1 - z0, 0x3b4248, 'enamel');
    }
    for (const y of [1.5, 2.2]) box(back, y, Z - 0.35, 0.08, 0.04, 0.94, black);
    for (const z of [-0.8, 0.1]) box(back, 1.85, Z + z, 0.08, 0.74, 0.04, black);
    box(back - k * 0.042, (F + 2.1) / 2, Z + 0.55, 0.012, 2.1 - F, 0.7, 0x9aa2a8, 'laminate');
    glass(back - k * 0.05, 1.85, Z - 0.35, 0.9, 0.7, -ang);
    box(back - k * 0.045, 1.22, Z + 0.3, 0.02, 0.04, 0.08, chrome, 'metal');
    // Underbody shadow at the nose.
    put.flat('shadow', X(end - k * 0.5), 0.006, Z, 2.4, 0.9);
  }

  // ---- Saloon interior ----
  // Speckled vinyl, yellow door thresholds and the pale lining.
  box(0, F + 0.003, Z, 2 * TRAM.cab, 0.006, 2 * inner, floorGrey, 'stone');
  for (const c of TRAM.doors) for (const t of sides) box(c, F + 0.008, Z + t * (inner - 0.05), 1.3, 0.006, 0.09, yellow);
  for (const t of sides) {
    box(0, (F + S) / 2, inside(t), 2 * TRAM.cab, S - F, 0.006, panel, 'laminate');
    box(0, (H + C) / 2, inside(t), 2 * TRAM.cab, C - H, 0.006, panel, 'laminate');
    // Ceiling coves: continuous light lines and advert frames over the glass.
    box(0, C - 0.03, Z + t * (inner - 0.3), 2 * TRAM.cab - 0.3, 0.025, 0.11,
      new THREE.Color(0xfff4e2).multiplyScalar(2.2), 'light');
    for (const [a, b] of BAYS) for (const f of [0.25, 0.75]) {
      const u = a + (b - a) * f;
      box(u, H + 0.06, Z + t * (inner - 0.03), 1.4, 0.1, 0.012, 0xbfc5c8);
      put(f < 0.5 ? 'fare' : 'flysheets', X(u), H + 0.06, Z + t * (inner - 0.04), 1.3, 0.085, t > 0 ? Math.PI : 0,
        { crop: [0, 0.4, 1, 0.2] });
    }
  }
  box(0, C - 0.004, Z, 2 * TRAM.cab, 0.008, 2 * inner, ceilingWhite, 'laminate');
  // Grab rails over the aisle and stanchions at every seat bay and door.
  for (const t of sides) {
    const zz = Z + t * 0.5;
    d.rod([X(-5.9), F + 1.92, zz], [X(5.9), F + 1.92, zz], 0.017, chrome, 'metal', 8);
    for (let u = -5.4; u <= 5.4; u += 1.8) d.rod([X(u), F + 1.92, zz], [X(u), C, zz], 0.01, chrome, 'metal', 6);
  }
  const pole = (u, zz) => {
    d.rod([X(u), F, zz], [X(u), C, zz], 0.017, yellow, 'enamel', 10);
    d.rod([X(u), 1.5, zz], [X(u), 1.58, zz], 0.026, 0xc8102e, 'enamel', 10);
  };
  for (const { start, z0, z1, t } of seats) {
    const edge = t > 0 ? z0 - 0.04 : z1 + 0.04;
    pole(start + 0.04, edge);
    pole(start + 1.62, edge);
    for (const [s0, s1, facing] of [[start + 0.08, start + 0.53, 1], [start + 1.13, start + 1.58, -1]]) {
      // Moulded shell on a wall cantilever and a slim leg, with a
      // moquette cushion and a backrest raked 8 degrees.
      const u = (s0 + s1) / 2, l = s1 - s0, zc = (z0 + z1) / 2, w = z1 - z0;
      const wallSide = t > 0 ? z1 : z0;
      box(u, F + 0.2, zc, 0.05, 0.4, 0.05, 0x3a3f44, 'metal');
      box(u, F + 0.36, (zc + wallSide) / 2, 0.08, 0.06, w / 2, 0x3a3f44, 'metal');
      box(u, F + 0.39, zc, l, 0.035, w - 0.02, shell, 'laminate', 0.015);
      box(u, F + 0.44, zc, l - 0.03, 0.07, w - 0.05, seatBlue, 'laminate', 0.03);
      const back = facing > 0 ? s0 + 0.01 : s1 - 0.01;
      d.box(X(back - facing * 0.04), F + 0.76, zc, 0.06, 0.6, w - 0.05, seatBlue, 'laminate', 0.03, 0, 0, facing * 0.14);
      d.box(X(back - facing * 0.075), F + 0.76, zc, 0.025, 0.64, w - 0.02, shell, 'laminate', 0.01, 0, 0, facing * 0.14);
      d.rod([X(back - facing * 0.09), F + 1.09, zc - w / 2 + 0.1], [X(back - facing * 0.09), F + 1.09, zc + w / 2 - 0.1], 0.014, chrome, 'metal', 8);
    }
  }
  for (const c of TRAM.doors) for (const t of sides) {
    // Stanchions beside each opening with a validator and stop button.
    for (const k of sides) {
      const u = c + k * 0.75, zz = Z + t * (inner - 0.32);
      pole(u, zz);
      if (k > 0) {
        box(u, 1.38, zz - t * 0.07, 0.15, 0.24, 0.1, 0xe8c22a, 'enamel', 0.02);
        box(u + 0.001, 1.43, zz - t * 0.125, 0.1, 0.08, 0.004, new THREE.Color(0x5fd0ff).multiplyScalar(1.2), 'light');
      }
    }
  }
  // Passenger information screens hang over the middle door.
  for (const f of sides) {
    box(0, C - 0.2, Z + f * 0.02, 0.62, 0.2, 0.04, 0x15191d);
    box(0, C - 0.2, Z + f * 0.043, 0.56, 0.15, 0.004, new THREE.Color(0xffb347).multiplyScalar(0.7), 'light');
  }
  d.rod([X(-0.25), C - 0.1, Z], [X(-0.25), C, Z], 0.008, chrome, 'metal', 6);
  d.rod([X(0.25), C - 0.1, Z], [X(0.25), C, Z], 0.008, chrome, 'metal', 6);
  level.interiorLight(X(-2.6), C - 0.25, Z, 0xfff1dd, 4.2, 6);
  level.interiorLight(X(2.6), C - 0.25, Z, 0xfff1dd, 4.2, 6);
  // Contact shadow under the body.
  put.flat('shadow', cx, 0.005, Z, 2 * half - 0.6, width + 0.3);
  return wipers;
}

// A single-arm pantograph raised to the contact wire at 5.71 m: a frame on
// four insulators, the lower arm and push rod, the upper arm and a pan head
// with carbon strip and horns.
function pantograph(d, x, roof, z) {
  const base = roof + 0.2, dark = 0x23292d, arm = 0x6b7378;
  for (const dx of [-0.45, 0.45]) for (const dz of [-0.42, 0.42]) {
    d.rod([x + dx, roof, z + dz], [x + dx, base, z + dz], 0.045, 0x8a6f4c, 'enamel', 10, 0.04);
  }
  d.box(x, base + 0.03, z, 1.1, 0.06, 0.95, dark, 'metal');
  const hinge = [x - 0.55, base + 0.12, z], knee = [x + 0.95, base + 1.25, z], head = [x - 0.1, 5.62, z];
  for (const dz of [-0.22, 0.22]) {
    d.rod([hinge[0], hinge[1], z + dz], [knee[0], knee[1], z + dz * 0.15], 0.032, arm, 'metal', 8);
  }
  d.rod([hinge[0] + 0.15, hinge[1] - 0.05, z], [knee[0] - 0.12, knee[1] - 0.04, z], 0.012, arm, 'metal', 6);
  d.rod(knee, head, 0.026, arm, 'metal', 8);
  d.rod([knee[0], knee[1], z], [head[0] + 0.15, head[1] - 0.2, z + 0.3], 0.01, arm, 'metal', 6);
  d.rod([knee[0], knee[1], z], [head[0] + 0.15, head[1] - 0.2, z - 0.3], 0.01, arm, 'metal', 6);
  d.box(head[0], head[1], z, 0.12, 0.05, 1.5, dark, 'metal');
  d.box(head[0], head[1] + 0.045, z, 0.05, 0.04, 1.2, 0x2a2a2a, 'enamel');
  for (const t of sides) {
    d.pipe([[head[0], head[1], z + t * 0.75], [head[0], head[1] - 0.04, z + t * 0.9],
      [head[0], head[1] - 0.16, z + t * 0.98]], 0.012, arm, 'metal', 6, 6);
  }
  d.rod([x - 0.3, base + 0.06, z], [x - 0.55, base + 0.12, z], 0.05, 0x4a5257, 'metal', 10);
}

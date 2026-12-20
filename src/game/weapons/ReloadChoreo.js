/**
 * Hand-authored reload choreography for the first-person rigs (docs/FP_FRAMING.md, "Reload").
 *
 * Rifles keep the Free FPS Template's support-hand and magazine tracks (FPAnims, timing: grab 0.084, pouch 0.25,
 * seat 0.6, hand back 0.79) but get their own gun pose: the rifle tilts in and rises a little so the magazine well
 * is on screen (x 50-65 %, y 60-85 %), jolts when the old magazine is stripped, dips and slaps up when the new one
 * seats and, on an empty reload, presents the bolt release (M4 / SCAR) or the charging handle (AK / MP5 / VSS).
 * Pistols are fully procedural (magazine drops free, support hand fetches a new one, palm slap, slide release).
 *
 * Gun keys: [u, x, y, z (cm, camera space, pivot = firing grip), pitch, yaw, roll (deg; + = muzzle up, muzzle
 * left, top left)]. Segments ease in-out, so a repeated value is a hold and a short segment is a snap.
 */

// Tactical rifle reload (template timeline unchanged).
export const RIFLE_TAC = [
  [0.00, 0, 0, 0, 0, 0, 0],
  [0.10, -2.6, 2.8, -1.5, 10, 7, -34], // tilt in: magazine well rolled toward the eye, into the lower frame
  [0.15, -2.6, 1.9, -1.5, 8, 7, -39], // old magazine stripped: the gun is tugged down
  [0.24, -2.8, 2.9, -1.5, 11, 8, -36],
  [0.50, -3.0, 3.1, -1.5, 11.5, 8, -37],
  [0.565, -3.0, 2.2, -1.5, 10, 8, -39], // new magazine pushed up into the well
  [0.60, -3.0, 4.0, -1.5, 13.5, 8, -34], // seat: slap jolts the gun up
  [0.68, -2.8, 3.0, -1.2, 11, 7, -32],
  [0.82, -0.3, 0.3, 0, 1, 1, -3],
  [0.92, 0, 0, 0, 0, 0, 0],
];

/** Empty rifle reload: template part compressed into [0, SEAT_E], then the bolt action. */
export const SEAT_E = 0.56; // u where the template's seated frame (tpl 0.62) is reached
export const TPL_SEAT = 0.62;
const head = RIFLE_TAC.filter((k) => k[0] <= 0.6).map((k) => [k[0] * (SEAT_E / TPL_SEAT), ...k.slice(1)]);

export function rifleEmptyKeys(action, rackRoll = 12) {
  if (action === 'rack') {
    const r = rackRoll;
    return [...head,
      [0.62, -2.6, 2.9, -1.5, 10, 7, (r - 36) / 2],
      [0.66, -2.2, 2.6, -1.5, 9, 5, r],
      [0.71, -1.9, 2.3, -0.3, 8, 5, r], // handle run back: the rifle is tugged toward the shoulder
      [0.735, -2.1, 3.6, -1.5, 11, 5, r * 0.9], // released: bolt slams home
      [0.79, -1.9, 2.3, -1.2, 8, 4, r * 0.6],
      [0.90, -0.3, 0.3, 0, 1, 1, -1],
      [0.97, 0, 0, 0, 0, 0, 0],
    ];
  }
  return [...head, // bolt release
    [0.61, -2.6, 2.9, -1.5, 10, 8, -38],
    [0.655, -2.6, 2.4, -1.5, 9, 9, -40],
    [0.675, -2.6, 3.9, -1.5, 12, 8, -35], // palm hits the release: bolt slams home
    [0.74, -2.2, 2.6, -1.2, 8, 6, -28],
    [0.86, -0.3, 0.3, 0, 1, 1, -3],
    [0.95, 0, 0, 0, 0, 0, 0],
  ];
}

/** Empty-reload hand / bolt phases (u). */
export const BOLT_PHASE = {
  rack: { reach: [SEAT_E, 0.655], pull: [0.66, 0.71], snap: [0.712, 0.728], back: [0.745, 0.9] },
  release: { reach: [SEAT_E, 0.64], pull: [0.645, 0.668], snap: [0.664, 0.678], back: [0.70, 0.88] },
};

// Pistol gun keys (same layout).
export const PISTOL_TAC = [
  [0, 0, 0, 0, 0, 0, 0],
  [0.09, 0.8, 2.1, -3, 10, 3, -42], // tilt in: butt swung toward the support hand, magazine well in frame
  [0.13, 0.8, 2.6, -3, 12, 3, -46], // thumb on the release, magazine drops
  [0.4, 0.6, 2.5, -3, 11, 4, -47],
  [0.52, 0.6, 1.9, -3, 10, 4, -48], // new magazine pushed in
  [0.575, 0.6, 3.5, -3, 14, 4, -42], // palm slap
  [0.66, 0.8, 2.3, -2.5, 10, 3, -36],
  [0.82, -0.1, 0.2, 0, 0.5, 0.5, -2],
  [0.9, 0, 0, 0, 0, 0, 0],
];
export const PISTOL_EMPTY = [
  ...PISTOL_TAC.slice(0, 7),
  [0.705, 1.2, 1.8, -0.8, 4, 3, -30],
  [0.73, 1.2, 2.8, -0.4, 9, 2, -26], // slide release: slide slams forward
  [0.80, -1.0, 1.2, 0.2, 3, 3, -10],
  [0.92, 0, 0, 0, 0, 0, 0],
];
/** Pistol phases: magazine out / gone / new one in hand / seated; hand path keys (offsets, see ViewModel). */
export const PISTOL_PHASE = { drop: [0.11, 0.3], fetch: [0.14, 0.33], bring: [0.33, 0.47], insert: [0.47, 0.565], slap: [0.565, 0.6], home: [0.6, 0.76], slide: [0.712, 0.73] };

/**
 * Named visual events: the frames the reload sounds land on (ReloadCues.js). Rifle marks are template u
 * (fp_rifle_anims.json Reload, frame / 95): strip = the magazine leaves the well (between frames 12 and 13, the first
 * large step of the magazine track), pouch = its farthest point (23), tap = the new magazine's lip at the well, the
 * closest point before the final push (52), seat = home (57, the gun jolt key 0.60). On an empty reload the template
 * part runs compressed (emptyTplU). tools/qa/reload_cues.test.mjs re-derives them from the clip and measures every
 * reload in the real ViewModel.
 */
export const TPL_MARKS = { strip: 12.5 / 95, pouch: 23 / 95, tap: 52 / 95, seat: 57 / 95 };
export const emptyTplU = (u) => u * SEAT_E / TPL_SEAT;
/** Bolt on an empty rifle reload: rack = handle at the rear stop, then home; release = bolt home. */
export const BOLT_MARKS = {
  rack: { rear: BOLT_PHASE.rack.pull[1], home: BOLT_PHASE.rack.snap[1] },
  release: { home: BOLT_PHASE.release.snap[1] },
};
/** Pistol: magazine released, new one out of the pouch, seated, slide home. */
export const PISTOL_MARKS = { release: PISTOL_PHASE.drop[0], pouch: PISTOL_PHASE.fetch[1], seat: PISTOL_PHASE.insert[1], slide: PISTOL_PHASE.slide[1] };
/** Fractions of a weapon state animated in ViewModel: shell pushed into the tube, pump stops, bolt-action cycle. */
export const SHELL_MARKS = { insert: 0.75 };
export const PUMP_MARKS = { rear: 0.45, home: 0.9 };
export const BOLT_CYCLE_MARKS = { up: 0.15, rear: 0.45, home: 0.7, down: 0.85 };

const ease = (t) => t * t * (3 - 2 * t);

/** Sample eased keys at u into out[0..5]. */
export function sampleKeys(keys, u, out = new Array(6)) {
  if (u <= keys[0][0]) { for (let j = 0; j < 6; j++) out[j] = keys[0][j + 1]; return out; }
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (u <= b[0]) {
      const t = ease((u - a[0]) / Math.max(1e-6, b[0] - a[0]));
      for (let j = 0; j < 6; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * t;
      return out;
    }
  }
  const z = keys[keys.length - 1]; for (let j = 0; j < 6; j++) out[j] = z[j + 1];
  return out;
}

/** 0..1 ramp of u over [a, b], eased. */
export function phase(u, ab) { return ease(Math.min(1, Math.max(0, (u - ab[0]) / (ab[1] - ab[0])))); }

// Ease the hands inward, roll the surface through the light and let the
// front rise a little on the way back. Keep the same side facing the eye.
export const INSPECT_RIFLE = [
  [0.00, 0, 0, 0, 0, 0, 0],
  [0.19, -3.4, 2.5, -3, 1, 19, 11],
  [0.32, -5.2, 3.2, -4.5, 2, 26, 16],
  [0.44, -5.5, 3.5, -5, 2.5, 27, 15],
  [0.67, -4.5, 3, -4, 11, 22, -10],
  [0.77, -4, 2.8, -3.5, 10, 20, -9],
  [1.00, 0, 0, 0, 0, 0, 0],
];
export const INSPECT_PISTOL = [
  [0.00, 0, 0, 0, 0, 0, 0],
  [0.19, -2.5, 4, 5, 4, 25, 7],
  [0.32, -3, 5.5, 7, 7, 34, 9],
  [0.44, -3.2, 5.8, 7.5, 7, 35, 7],
  [0.67, -3.5, 5.7, 6, 15, 25, -13],
  [0.77, -3, 5.4, 5.5, 14, 23, -11],
  [1.00, 0, 0, 0, 0, 0, 0],
];

// Keep angular velocity continuous through the roll. Stop each channel
// at its extrema so the hands ease into each change of direction.
function inspectSlope(keys, i, j) {
  const a = keys[i - 1], b = keys[i], c = keys[i + 1];
  if (!a || !c) return 0;
  const l = (b[j] - a[j]) / (b[0] - a[0]), r = (c[j] - b[j]) / (c[0] - b[0]);
  return l * r > 0 ? 2 * l * r / (l + r) : 0;
}

export function sampleInspect(rig, u, out) {
  const keys = rig.sidearm ? INSPECT_PISTOL : INSPECT_RIFLE;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] < u) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0];
  const t = Math.max(0, Math.min(1, (u - a[0]) / h)), w = ease(t);
  for (let j = 1; j <= 6; j++) {
    const l = inspectSlope(keys, i, j), r = inspectSlope(keys, i + 1, j);
    out[j - 1] = a[j] + (b[j] - a[j]) * w + h * t * (1 - t) * ((1 - t) * l - t * r);
  }
  return out;
}

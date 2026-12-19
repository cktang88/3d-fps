// Sidearm shot feel: the visual layers only. Aim recoil (WeaponDefs rc → AimRecoil), spread and damage are
// untouched; this is the snap the player sees and feels (CoD MW2019+, BF 2042/V, Tarkov, Sandstorm, Ready or Not
// handgun breakdowns, and slow-motion range footage).
//
// A handgun shot reads as: the slide slams back in under one 60 Hz frame and runs home a few frames later, the
// muzzle flips up hard about the wrist and comes straight back, the camera takes a short punch, and the flash is a
// small, very bright pop that lights the hands. Rifles keep their own, softer and heavier profile.
//
// Pure data and curves (no THREE) so tests can check the bounds headless.

// Slide travel in WeaponRoot units (FP models are authored at FP_K = 2x scale, so 0.06 is 3.0 cm in view).
// Lock-back holds the slide on the slide stop a few millimetres short of full recoil travel.
export const SLIDE = {
  travel: 0.06,
  lock: 0.054,
  // Whole cycle (s). Real slides cycle in ~20-40 ms; at 60 Hz that would show for one frame at most, so the cycle
  // is stretched just enough to read: fully back on the first frame after the shot, home within four frames.
  cycle: 0.055,
  back: 0.16, // share of the cycle spent travelling back (ease-out slam)
  hold: 0.34, // end of the dwell at the rear (recoil spring compressed), then the run home accelerates into battery
};

/** Slide stroke 0 (in battery) .. 1 (full recoil travel) at cycle fraction u. */
export function slideStroke(u) {
  if (!(u > 0) || u >= 1) return 0;
  if (u < SLIDE.back) { const s = u / SLIDE.back; return 1 - (1 - s) * (1 - s); }
  if (u < SLIDE.hold) return 1;
  const s = (u - SLIDE.hold) / (1 - SLIDE.hold);
  return 1 - s * s;
}

// Viewmodel kick per shot, scaled by sqrt(stats.kick) (P226 1.0, M1911 1.22, capped at maxScale).
//   flip  muzzle rise about the firing grip, degrees (hip / fully aimed). Critically damped at FLIP_RATE:
//         peak at 1 / rate (33 ms), back under 10% by ~160 ms (rifles: 48 ms peak, ~235 ms to 10%).
//   push  rearward travel into the hands, cm (hip / aimed).
//   roll  wrist roll per degree of flip (hip / aimed): the muzzle tips a little toward the thumb side.
//   aimedTravel  share of the kick's translation kept fully aimed (rifles keep 35%): the hands visibly ride up
//         and back with the flip instead of the gun pivoting in place in front of the eye.
// Aimed, a handgun still snaps (BF6 / BF2042 / MW2019 pistol ADS): slide and front sight jump clear of the rear
// notch for two or three frames and land back on the same sight picture. The old aimed 2.05° barely moved it.
export const FLIP_RATE = 30;
export const KICK = {
  flip: [7.4, 4.6],
  push: [1.5, 0.95], // kept at the old hip value: the per-frame step budget (kick_motion) goes to the flip
  roll: [0.14, 0.2],
  aimedTravel: 0.6,
  aimedLift: 0.3, // share of the camera-space aimed lift (ViewModel zoomLift) kept: the flip carries the snap
  maxScale: 1.15, // cap on sqrt(kick): M1911 (1.22) flips ~8.5° at the hip vs the P226's 7.4°
};

// Camera punch (FPCamera.addKick feeds a critically damped spring, k = 625 so ω = 25 /s): the peak angle of a
// velocity impulse v is v / (ω e), reached after 40 ms (the 240 Hz semi-implicit integration lands ~20% under
// that, so 0.75 nominal measures ~0.6°). Rifles measure 0.12-0.13° (M4 / AK); the pistol used to measure 0.16°,
// which read as no punch at all.
export const CAM = {
  pitch: 0.75, // hip
  aimed: 1, // share kept fully aimed: the world takes the same short punch behind the sights (back by ~300 ms)
  roll: 0.35, // roll accent, mostly one way (rand -0.5..1)
};
/** Spring velocity (rad/s) that peaks at `deg` degrees. */
export const camImpulse = (deg) => deg * Math.PI / 180 * 25 * Math.E;

// Muzzle flash: shorter and hotter than a rifle's, and it lights the hands harder.
export const FLASH = {
  size: 1.0, // vs 0.75 before (still under the screen-space cap at the hip)
  duration: 0.046, // s (rifles 0.068)
  heat: 1.3, // core brightness multiplier
  fill: 2.4, // foreground light on the hands and slide
  world: 26, // world light intensity (rifles 18) for…
  worldDur: 0.04, // …seconds (rifles 0.05)
};

// Per-shot smoke: a puff from the muzzle and a thin wisp from the ejection port (world smoke pool, already lit).
export const SMOKE = {
  muzzle: { life: [0.7, 1.1], size0: 0.025, size1: 0.2, alpha: 0.12, drag: 3, vy: [0.15, 0.35], forward: [0.4, 0.9] },
  port: { life: [0.5, 0.8], size0: 0.015, size1: 0.09, alpha: 0.08, drag: 3, vy: [0.25, 0.45] },
};

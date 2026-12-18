import * as THREE from 'three';
import { G } from '../core/Physics.js';

// What a frag grenade leaves behind, after the blast itself (Effects.explosion).
//
// A Composition B filling is oxygen poor: the detonation shows as a flash of
// a few milliseconds and a small, quickly hidden flame, then a cloud of
// dirty grey-black soot and grey-brown dust thrown up from the ground
// (M67 descriptions; slow-motion range footage). The cloud rises a little,
// spreads, leans downwind and thins over some 10 to 20 s; fine dust settles
// out of it, and the scorch smoulders faintly for a few seconds. Games that
// aim for realism (Battlefield V and 2042, Insurgency: Sandstorm, Tarkov)
// show the same: a brief flash, a big dusty cloud and a long thin haze.

export const AFTERMATH = {
  // Lingering haze: large, soft, dark billboards that fade in as the blast
  // cloud thins. Their combined opacity through the middle stays below the
  // smoke grenade's hide threshold (Smoke.js HIDE = 0.5), so bots see
  // through it: only the smoke grenade's dense cloud hides a person.
  haze: 9, hazeLife: [11, 18], hazeAlpha: 0.08, hazeSize: [1.4, 5.2], hazeFadeIn: 0.1,
  hazeColor: [0.1, 0.094, 0.088],
  // Drift: share of the map wind the haze takes; buoyant rise (m/s²).
  hazeWind: 0.45, hazeLift: 0.05,
  // Smoulder at the scorch: dark wisps for some 9 s, a few dull embers.
  smoulder: 9, wispEvery: 0.22, embers: 5,
  // Dust settling out of the cloud.
  settle: 5.5, settleEvery: 0.3,
  // Walls within this reach of the blast take a scorch as well.
  reach: 2.6, rays: 6,
};

/** Spawn options for the lingering haze of one blast at pos over floor y. */
export function hazeSpawns(pos, floorY, rnd = Math.random) {
  const A = AFTERMATH, out = [];
  const base = Math.max(floorY ?? pos.y - 0.2, pos.y - 1.5);
  for (let i = 0; i < A.haze; i++) {
    const a = (i / A.haze) * Math.PI * 2 + rnd() * 0.6, d = 0.3 + rnd() * 1.4;
    const life = A.hazeLife[0] + (A.hazeLife[1] - A.hazeLife[0]) * rnd();
    out.push({
      x: pos.x + Math.cos(a) * d, y: base + 0.9 + rnd() * 1.3, z: pos.z + Math.sin(a) * d,
      vx: Math.cos(a) * (0.35 + rnd() * 0.4), vy: 0.15 + rnd() * 0.3, vz: Math.sin(a) * (0.35 + rnd() * 0.4),
      life, fadeIn: A.hazeFadeIn, drag: 0.35, gravity: -A.hazeLift, rotV: (rnd() - 0.5) * 0.16,
      size0: A.hazeSize[0], size1: A.hazeSize[1] * (0.85 + rnd() * 0.3), alpha: A.hazeAlpha,
      color: A.hazeColor.map(c => c * (0.9 + rnd() * 0.2)), wind: A.hazeWind,
    });
  }
  return out;
}

/**
 * The haze's opacity along a line through the middle of the cloud at age t,
 * counting every card that covers it (each at most hazeAlpha × the life
 * curve the particle pool applies). An upper bound: the atlas puffs are
 * softer than a full card.
 */
export function hazeOpacity(t) {
  const A = AFTERMATH;
  let clear = 1;
  for (let i = 0; i < A.haze; i++) {
    const u = t / A.hazeLife[0];
    if (u >= 1) continue;
    const fi = Math.min(1, u / A.hazeFadeIn);
    clear *= 1 - A.hazeAlpha * fi * (1 - u) * (1 - 0.3 * u);
  }
  return 1 - clear;
}

const _o = new THREE.Vector3(), _d = new THREE.Vector3();

/**
 * Walls near a blast: up to `rays` horizontal probes. Each wall face within
 * reach takes a scorch, larger the closer it stands.
 */
export function wallScorches(physics, pos, rnd = Math.random) {
  const A = AFTERMATH, out = [];
  if (!physics?.raycast) return out;
  const phase = rnd() * Math.PI * 2;
  _o.set(pos.x, pos.y + 0.25, pos.z);
  for (let i = 0; i < A.rays; i++) {
    const a = phase + (i / A.rays) * Math.PI * 2;
    _d.set(Math.cos(a), 0, Math.sin(a));
    const hit = physics.raycast(_o, _d, A.reach, G.WORLD);
    if (!hit || Math.abs(hit.normal.y) > 0.6 || hit.distance < 0.05) continue;
    if (out.some(w => w.normal.dot(hit.normal) > 0.9 && w.point.distanceTo(hit.point) < 1.2)) continue;
    out.push({ point: hit.point.clone(), normal: hit.normal.clone(), size: 1.1 + 1.5 * (1 - hit.distance / A.reach) });
  }
  return out;
}

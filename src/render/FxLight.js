import * as THREE from 'three';
import { bakeIrradianceAt } from '../world/LampBake.js';
import { probeUniforms } from './SceneProbes.js';

// Effect particles have no lighting of their own: a puff drawn at its
// albedo glows in a night street the meter has opened up. Estimate the
// light where an effect starts, once per effect, from what lights the
// world there: the sky fill, the sun outdoors, the image light, the lamp
// bake (world/LampBake.js) and an indoor volume's bounce fill. The result
// is a radiance scale relative to open daylight, which the effect pools
// were tuned under.

// Open-air Depot daylight (overcast) gives about this radiance per unit albedo.
export const DAY_RADIANCE = 0.42;
// The sun lights a puff on one side and through its thin edges; the
// image light reaches most of it; a wall's shade or a roof hides the sun.
const SUN_OUT = 0.55, SUN_IN = 0.04, ENV = 0.7, LO = 0.015, HI = 1.35;
// Lamp light is mostly sodium and warm LED on the maps that bake it.
const LAMP = [1, 0.86, 0.68];

let hemi = null, hemiScene = null;
function hemiOf(scene) {
  if (hemiScene !== scene || !hemi?.parent) {
    hemiScene = scene; hemi = null;
    scene?.traverse?.(o => { if (!hemi && o.isHemisphereLight) hemi = o; });
  }
  return hemi;
}

const _c = new THREE.Color();

/**
 * Light scale at a world point as [r, g, b] (written to out). 1 is the
 * daylight the pools were tuned in; night streets sit well below it
 * except under the lamps.
 */
export function fxLightAt(game, p, out = [1, 1, 1]) {
  const scene = game?.renderer?.scene, level = game?.level;
  if (!scene || !level?.sun) { out[0] = out[1] = out[2] = 1; return out; }
  const box = level.indoorVolumes?.find?.(b => b.containsPoint(p));
  const sun = level.sun, h = hemiOf(scene);
  let r = 0, g = 0, b = 0;
  if (h) {
    _c.copy(h.color).add(h.groundColor).multiplyScalar(0.5 * h.intensity);
    r += _c.r; g += _c.g; b += _c.b;
  }
  const k = sun.intensity * (box ? SUN_IN : SUN_OUT);
  r += sun.color.r * k; g += sun.color.g * k; b += sun.color.b * k;
  const env = (scene.environmentIntensity ?? 1) * (scene.environment ? ENV : 0) * (box ? 0.35 : 1);
  r += env; g += env; b += env;
  r /= Math.PI; g /= Math.PI; b /= Math.PI;
  const lamp = bakeIrradianceAt(p.x, p.y, p.z) / Math.PI;
  r += lamp * LAMP[0]; g += lamp * LAMP[1]; b += lamp * LAMP[2];
  const fill = box?.userData?.fill;
  if (fill) { r += fill[0]; g += fill[1]; b += fill[2]; }
  // The cloud deck's fill on open ground at night (SceneProbes).
  else if (probeUniforms.uProbeCount?.value > 0) {
    const sky = probeUniforms.uProbeSky.value;
    r += sky.r; g += sky.g; b += sky.b;
  }
  out[0] = Math.min(HI, Math.max(LO, r / DAY_RADIANCE));
  out[1] = Math.min(HI, Math.max(LO, g / DAY_RADIANCE));
  out[2] = Math.min(HI, Math.max(LO, b / DAY_RADIANCE));
  return out;
}

/** Whether a point is outside (wind reaches the smoke there). */
export function outdoorsAt(game, p) {
  const vols = game?.level?.indoorVolumes;
  return !vols || !vols.some(b => b.containsPoint(p));
}

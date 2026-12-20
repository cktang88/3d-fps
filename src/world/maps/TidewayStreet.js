import { prepareRigid } from '../RigidBatch.js';
import { PAVING_WIDTH } from '../Paving.js';
import { bulletin, junctionCallingAt, nightLine, salesHours, stops, tramFares } from './TidewayService.js';
import * as THREE from 'three';
import { markGlass } from '../GlassBreak.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STOP, stopFloor, raiseDetail, platformPosts, gateOffset, ticketIslands } from './TidewayFinish.js';
import { signMaterial } from './Signage.js';
import { drinkBottle, drinkCrop, drinkPrint } from './TidewayNews.js';
import { matrixDots } from './TidewayLettering.js';
import { drawKeypad, drawReader, drawTicketScreen, marksFor } from './TidewayArtwork.js';
import { rainGlass } from '../../render/RainGlass.js';
import { probeGlass } from '../../render/SceneProbes.js';

// The street behind the tram stop: a kerbed footway and a row of four- and
// five-storey buildings with shops on the ground floor. Along the west car's
// doors the footway is raised to a boarding kerb 8 cm from the body. The east
// car stands beside a small traction substation yard whose palisade fence
// is set 1.4 m back from the body. Short returns down to the kerb close the
// strip behind the car at both ends, so nobody can walk in behind it.
export const STREET = { kerb: 22.95, face: 25.64, foot: 0.12, x0: -33.25, x1: 33.25, fence: 24.15 };
export const CONTACT_WIRE = { height: 5.71, radius: 0.0065 };
// Two reversing services share the straight track. The east car turns
// back towards Junction, the west car towards Old Port. Use these same
// departures on the cars and on the platform above the ticket machines.
export const tramService = side => {
  const [, destination, , platform] = nightLine.find(row => row[1] === (side > 0 ? stops.at(-1) : stops[0]));
  const via = side > 0 ? junctionCallingAt : stops.slice(1, stops.indexOf('Pier 06')).reverse().join(' · ');
  return { destination, via, platform, cell: 'dest' + platform };
};

const { kerb: KERB, face: FACE, foot: FOOT } = STREET;
// Boarding kerb along the west car's doors: its edge 8 cm from the body and
// 50 mm below the car floor. The footway falls back to 0.12 m at
// 1 in 12 at both ends and toward the shops, and at the ends the edge
// tapers back to the kerb line.
const BOARD = { x0: -19.4, x1: -5.8, edge: 22.83, top: 0.25, back: 24.05 };
const FALL = (BOARD.top - FOOT) * 12;
const clamp01 = t => Math.min(1, Math.max(0, t));
// 0 to 1 along the street: 1 on the level stretch, 0 beyond the end ramps.
const boardAlong = x => clamp01(Math.min(x - (BOARD.x0 - FALL), BOARD.x1 + FALL - x) / FALL);
const boardEdge = x => KERB + (BOARD.edge - KERB) * boardAlong(x);
const boardY = (x, z) => FOOT + (BOARD.top - FOOT) * boardAlong(x) * clamp01((BOARD.back + FALL - z) / FALL);
// The upper floors oversail the shopfront line by 14 cm.
const FRONT = FACE - 0.14;
const END_WALL = 32.61, END_START = 12.9;
const TRACK = { z: 21.5, halfGate: 1.85, head: 6.1, stop: 31 };
const OFFICE = { start: 1.55, counter: 5.17, end: 6.4 };
const officeWidth = OFFICE.counter - OFFICE.start + 0.4, salesWidth = OFFICE.end - OFFICE.counter + 0.5;
const sides = [-1, 1];
const north = Math.PI;
const ground = 4.1;
const { PI, sin, cos, abs, min, max, floor, round, hypot, sqrt, sign } = Math;

// Rain drips off the outer edges of the canopies and awnings built here as
// detail: one segment per edge between two world points [x, y, z], with the
// height the drops leave from. Weather tests each point against physics.
function drip(level, p, q, y) {
  (level.dripLines ??= []).push([p[0], p[2], q[0], q[2], y]);
}

// Outside glass takes the rain: beads and runs on a copy of the map's window
// glass, one copy per level and exposure. Panes under an awning, in a door
// recess or under a canopy catch fewer drops and almost no runs; the thin
// covers over machine screens are clearer so the screen reads through.
const WET_GLASS = {
  open: { drops: 1, runs: 1 },
  sheltered: { drops: 0.45, runs: 0.3 },
  cover: { drops: 0.5, runs: 0.3, opacity: 0.12 },
  // A windbreak and a low-glare notice cover under the same lamp. The
  // lamp still moves across both surfaces, but its reflection spreads
  // over the etched cover. The sheltered side faces the windbreak.
  screen: { drops: 0.45, runs: 0.3, opacity: 0.135, roughness: 0.245 },
  notice: { drops: 0.34, runs: 0.22, opacity: 0.105, roughness: 0.3 },
  noticeDry: { drops: 0.07, runs: 0.025, opacity: 0.105, roughness: 0.3 },
  // Shopfront panes and doors: the street mirrored from the probes, the
  // near trams and lamps traced (STREET_NEAR), grime along the foot.
  shop: { drops: 1, runs: 1, shop: true },
  shopDry: { drops: 0.45, runs: 0.3, shop: true },
};
const wetGlass = new WeakMap();
export function streetGlass(level, exposure = 'open') {
  const set = wetGlass.get(level) ?? wetGlass.set(level, {}).get(level);
  if (!set[exposure]) {
    const { drops, runs, opacity, roughness, shop } = WET_GLASS[exposure], m = level.mats.get('glass').clone();
    m.name = `tideway-glass-${exposure}`;
    if (exposure === 'notice' || exposure === 'noticeDry') markGlass(m, 'thin', { independent: true });
    if (opacity !== undefined) m.opacity = opacity;
    else if (shop) shopGlass(m);
    else nightStreet(m);
    if (roughness !== undefined) {
      m.roughness = roughness;
      m.forceSinglePass = true;
    }
    level.mats.surfaceOf?.set(m, 'glass');
    set[exposure] = rainGlass(m, { drops, runs });
  }
  return set[exposure];
}

// A shop window at night mirrors the street behind the viewer: the lit
// fronts across the road as a band about eye level, broken into windows,
// and the lanterns above them. The probes are too coarse to carry that, so
// the pane adds it, weighted by Schlick's Fresnel and divided by the
// pane's alpha (blending scales it back), so it shows at grazing angles
// and hardly at all head on, where the shop's light wins.
function nightStreet(m) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
      vec3 vv = normalize(-vViewPosition);
      float cosV = clamp(abs(dot(vv, normal)), 0.0, 1.0);
      vec3 rw = inverseTransformDirection(reflect(vv, normal), viewMatrix);
      float fres = 0.04 + 0.96 * pow(1.0 - cosV, 5.0), az = atan(rw.z, rw.x);
      float shopY = (rw.y - 0.08) * 6.0, lampY = (rw.y - 0.32) * 10.0;
      float fronts = exp(-shopY * shopY) * (0.35 + 0.65 * step(0.45, fract(az * 9.0)) * step(0.35, fract(rw.y * 14.0 + 0.2)));
      float lamps = pow(max(sin(az * 5.0 + 1.0), 0.0), 60.0) * exp(-lampY * lampY);
      vec3 env = vec3(0.07, 0.055, 0.04) * fronts + vec3(1.6, 1.3, 0.95) * lamps + vec3(0.018, 0.016, 0.015) * step(0.0, rw.y);
      outgoingLight += env * fres / max(diffuseColor.a, 0.08);
    }
    #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|nightStreet';
}

// What a pane on the street mirrors that the probes cannot place, traced in
// world space: the trams' long sides (lit saloon windows between pillars,
// lit doorways, red body, cream roof band), the lit shopfronts and upper
// windows of the north side, the stop canopy's soffit and LED battens, and
// the lanterns' lenses on the columns and walls. streetNear(p, r) returns
// the radiance along the ray and in .a how much of it is a near surface
// (which hides the probe's far street behind it); lamp lenses only add.
export const STREET_NEAR = /* glsl */`
float snHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float snNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(snHash(i), snHash(i + vec2(1.0, 0.0)), u.x), mix(snHash(i + vec2(0.0, 1.0)), snHash(i + 1.0), u.x), u.y);
}
// Signed distance inside the saloon lights on one half of the car.
// End piers, the two 340 mm articulations and hopper transoms determine
// the openings. Use the same cuts for the second wall across the aisle.
float snWindow(float u, float y) {
  float a = abs(u);
  float x = min(min(a - 0.774, 4.526 - a), abs(a - 2.6) - 0.244);
  float v = min(min(y - 1.174, 2.476 - y), abs(y - 2.05) - 0.022);
  return min(x, v) - (y > 2.05 ? 0.021 : 0.0);
}
// Trace the compartment in car-local metres. d is longitudinal/vertical
// travel per metre into the car. Seat frames, poles and the opposite
// openings therefore move at different rates as the eye walks past.
vec3 snSaloon(vec2 p, vec2 d, float side, float blur) {
  float tx = (6.02 - sign(d.x) * p.x) / max(abs(d.x), 0.0001);
  float ty = (d.y > 0.0 ? 2.604 - p.y : p.y - 0.3) / max(abs(d.y), 0.0001);
  float depth = min(2.31, min(tx, ty));
  vec2 end = p + d * depth;
  float across = side * (1.16 - depth);
  float spread = min(0.07, blur * (1.0 + depth * 0.32));
  vec3 ivory = vec3(0.35, 0.337, 0.304), dark = vec3(0.02, 0.026, 0.033);
  vec3 c;
  if (depth == ty) {
    if (d.y < 0.0) {
      float aisle = 1.0 - smoothstep(0.5, 0.83, abs(across));
      c = vec3(0.1, 0.106, 0.11) * (0.48 + aisle * 0.52);
      float joint = abs(abs(end.x) - 2.6);
      c *= 0.49 + 0.51 * smoothstep(0.11, 0.31, joint);
    } else {
      // Reflected light falls off across the ceiling away from the
      // coves. Each opal strip stops at a gangway or the cab door.
      float dist = abs(abs(across) - 0.93);
      float lit = step(abs(end.x), 5.74) * step(0.22, abs(abs(end.x) - 2.6));
      float led = lit * (1.0 - smoothstep(0.008, 0.018 + spread, dist));
      c = ivory * (1.02 + lit * 0.61 * exp(-dist * 6.0)) + vec3(1.65, 1.5, 1.28) * led;
    }
  } else if (depth == tx) {
    // Glazed light in the locked driver's bulkhead.
    vec2 edge = vec2(0.45, 0.35) - abs(vec2(across + 0.35, end.y - 1.85));
    float gap = min(edge.x, edge.y), win = smoothstep(-spread, spread, gap);
    float jamb = abs(abs(across + 0.35) - 0.55);
    vec3 shell = ivory * (0.24 + 0.28 * end.y) * (0.76 + 0.24 * smoothstep(0.0, 0.21, 1.14 - abs(across)));
    shell *= 0.52 + 0.48 * smoothstep(0.012, 0.035 + spread, jamb);
    float seal = 1.0 - smoothstep(0.009, 0.034 + spread, abs(gap));
    c = mix(mix(shell, dark * (0.4 + end.y * 0.55), win), vec3(0.015), seal);
  } else {
    float door = abs(end.x - clamp(round(end.x / 5.3), -1.0, 1.0) * 5.3);
    float gap = min(0.6 - door, 2.35 - end.y);
    float aperture = max(gap, snWindow(end.x, end.y));
    float win = smoothstep(-spread, spread, aperture);
    vec3 platform = vec3(0.037, 0.047, 0.064) * (0.25 + 0.51 * end.y);
    vec3 wall = ivory * (0.3 + 0.24 * end.y);
    wall *= 0.52 + 0.48 * smoothstep(0.015, 0.08 + spread, abs(aperture));
    c = mix(wall, platform, win);
    c *= 0.34 + 0.66 * smoothstep(0.16, 0.25, abs(abs(end.x) - 2.6));
  }
  // Pair of 34 mm aisle rails, the facing seat backs and stanchions on
  // each side. Project far to near, stopping at the first solid wall.
  float inv = inversesqrt(1.0 + d.x * d.x);
  for (int i = 0; i < 2; i++) {
    float z = i == 0 ? 1.71 : 0.61;
    if (z < depth) {
      vec2 q = p + d * z;
      // The four stanchions on either half lie at .81, 2.39, 2.91,
      // 4.49 m. Allow a partial pixel for grazing rods and seat tops.
      float x = abs(abs(q.x) - 2.65);
      float post = abs(abs(x - 1.05) - 0.79) * inv;
      float chair = (1.0 - smoothstep(0.072, 0.12 + spread, post)) *
        (1.0 - smoothstep(1.25, 1.34, q.y)) * smoothstep(0.52, 0.74, q.y);
      c = mix(c, vec3(0.031, 0.052, 0.105) * (0.37 + 0.53 * q.y), chair);
      float upright = (1.0 - smoothstep(1.95, 2.16, q.y)) *
        (1.0 - smoothstep(0.008, 0.023 + blur, post));
      float lamp = 1.0 - smoothstep(0.004, 0.013 + blur, post);
      c = mix(c, vec3(0.48, 0.267, 0.035) * (0.39 + 0.42 * lamp + 0.2 * q.y), upright);
      vec2 rail = p + d * (i == 0 ? 1.66 : 0.66);
      float grab = 1.0 - smoothstep(0.009, 0.025 + blur, abs(rail.y - 2.22));
      c = mix(c, vec3(0.13, 0.147, 0.16), grab * step(abs(rail.x), 5.55));
    }
  }
  return c;
}
vec3 snTram(float u, float y, bool leavesShut, float halfShift, vec2 d, float side, float blur) {
  float au = abs(u), du = u - clamp(round(u / 5.3), -1.0, 1.0) * 5.3, dd = abs(du);
  float joint = abs(au - 2.6);
  vec3 rubber = vec3(0.013, 0.015, 0.017);
  vec3 red = vec3(0.096, 0.006, 0.014) * (0.38 + 0.7 * smoothstep(0.19, 1.08, y));
  if (joint < 0.17) return rubber * (0.67 + 0.58 * abs(sin(joint * 83.0)));
  if (dd < 0.645 && y < 2.41 && y > 0.3) {
    if (dd > 0.6 || y > 2.36) return rubber;
    if (!leavesShut) return y < 0.36 ? vec3(0.12) : snSaloon(vec2(u,y), d, side, blur);
    if (y < 0.64 && dd > 0.02) return red;
    // Both ends of the ray through the 22 mm reveal must fit inside
    // the same gasket. Test its midpoint plus the half-width.
    float edge = abs(abs(du + halfShift) - 0.3225) + abs(halfShift);
    float clear = min(0.24 - edge, min(y - 0.69, 2.29 - y));
    if (clear < -blur) return rubber;
    // The yellow pinch warnings are bonded to each moving leaf.
    float pinch = min(y - 1.40, 1.483 - y - 1.73 * abs(dd - 0.1525));
    vec3 glazing = vec3(0.014, 0.019, 0.023) + 0.76 * snSaloon(vec2(u,y), d, side, blur);
    glazing *= 0.72 + 0.28 * smoothstep(0.01, 0.085, clear);
    glazing = mix(glazing, vec3(0.28, 0.17, 0.009), smoothstep(-blur, blur, pinch));
    return mix(rubber, glazing, smoothstep(-blur, blur, clear));
  }
  if (y < 0.26) return rubber;
  if (y < 0.8 && abs(au - 3.7) < 0.87) {
    float wheel = length(vec2(abs(au - 3.7) - 0.525, y - 0.255));
    if (wheel < 0.29) return vec3(0.011) + vec3(0.039) * (1.0 - smoothstep(0.15, 0.211, wheel));
    return rubber * (0.68 + 0.6 * y);
  }
  if (y < 1.10) return red;
  if (y < 1.125) return vec3(0.225, 0.032, 0.086);
  if (y > 2.53) return vec3(0.21, 0.205, 0.182) * (1.0 - 0.77 * smoothstep(2.6, 3.06, y));
  if (au > 6.05) {
    float nose = 7.045 - 0.21256 * max(y - 1.15, 0.0);
    if (au < 6.22 || au > nose || y < 1.18 || y > 2.47 || abs(y - 2.05) < 0.022) return rubber;
    return vec3(0.029, 0.034, 0.039) + vec3(0.09, 0.088, 0.08) * smoothstep(1.55, 1.91, y);
  }
  float window = snWindow(u, y);
  if (window < -blur) return rubber;
  vec3 inside = vec3(0.014, 0.019, 0.023) + 0.76 * snSaloon(vec2(u,y), d, side, blur);
  inside *= 0.71 + 0.29 * smoothstep(0.01, 0.11, window);
  return mix(rubber, inside, smoothstep(-blur, blur, window));
}
vec3 snShops(float x, float y) {
  if (y < 0.55) return vec3(0.012);
  if (y < 3.3) {
    vec3 c = x < -24.6 ? vec3(0.3, 0.32, 0.34) : x < -14.2 ? vec3(0.55, 0.56, 0.54) : x < -5.4 ? vec3(0.4, 0.22, 0.1)
      : x < 3.6 ? vec3(0.035, 0.036, 0.038) : x < 21.6 ? vec3(0.018) : vec3(0.42, 0.28, 0.15);
    float mull = step(0.93, fract(x / 1.35)) + step(2.6, y) * step(y, 2.7);
    return c * (1.0 - 0.9 * min(mull, 1.0));
  }
  if (y < 4.1) {
    vec3 f = x < -24.6 ? vec3(0.04, 0.07, 0.14) : x < -14.2 ? vec3(0.05, 0.2, 0.1) : x < -5.4 ? vec3(0.3, 0.06, 0.04)
      : x < 3.6 ? vec3(0.06, 0.24, 0.12) : x < 21.6 ? vec3(0.015) : vec3(0.3, 0.05, 0.04);
    return f;
  }
  vec2 cell = vec2(floor(x / 2.6), floor((y - 4.6) / 3.1));
  vec2 f = vec2(fract(x / 2.6), fract((y - 4.6) / 3.1));
  float win = step(0.28, f.x) * step(f.x, 0.72) * step(0.12, f.y) * step(f.y, 0.68) * step(4.6, y);
  float lit = step(0.62, snHash(cell));
  return mix(vec3(0.016, 0.014, 0.012), mix(vec3(0.012, 0.013, 0.015), vec3(0.3, 0.22, 0.13), lit), win);
}
vec4 streetNear(vec3 p, vec3 r) {
  float best = 1e3;
  vec4 hit = vec4(0.0);
  float blur = clamp(length(fwidth(p) + 3.0 * fwidth(r)) * 0.43, 0.004, 0.04);
  for (int i = 0; i < 2; i++) {
    float cx = i == 0 ? -12.6 : 12.6;
    for (int k = 0; k < 2; k++) {
      float fz = k == 0 ? 22.75 : 20.25, s = k == 0 ? 1.0 : -1.0;
      if ((p.z - fz) * s > 0.0 && r.z * s < -1e-4) {
        float iz = 1.0 / r.z;
        float t = (fz - p.z) * iz;
        vec3 h = p + t * r;
        // Only the east car's street side faces the fenced yard.
        // The glazing is recessed 22 mm and the upper body leans
        // in 3.5 degrees. At a grazing angle this moves the seam.
        bool leavesShut = i == 1 && k == 0;
        t -= s * (0.022 + 0.06116 * max(h.y - 1.10, 0.0)) * iz;
        h = p + t * r;
        float u = h.x - cx;
        if (t < best && abs(u) < 7.45 && h.y > 0.2 && h.y < 3.06) {
          best = t;
          hit = vec4(snTram(u, h.y, leavesShut, 0.011 * r.x * iz, r.xy * abs(iz), s, blur), 1.0);
        }
      }
    }
  }
  if (p.z < 25.4 && r.z > 1e-4) {
    float t = (25.5 - p.z) / r.z;
    vec3 h = p + t * r;
    if (t < best && h.y > 0.0 && h.y < 16.0 && abs(h.x) < 33.0) { best = t; hit = vec4(snShops(h.x, h.y), 1.0); }
  }
  if (r.y > 1e-4 && p.y < 3.6) {
    float t = (3.66 - p.y) / r.y;
    vec3 h = p + t * r;
    if (t < best && abs(h.x) < 3.44 && abs(h.z - 15.1) < 1.76) {
      best = t;
      float led = step(abs(abs(h.z - 15.1) - 0.95), 0.035) * step(abs(h.x), 2.7);
      hit = vec4(mix(vec3(0.05, 0.06, 0.07), vec3(2.2, 2.5, 2.6), led), 1.0);
    }
  }
  if (r.y > 1e-4) {
    for (int i = 0; i < 8; i++) {
      bool pole = i < 4;
      float lx = pole ? (i == 0 ? -23.0 : i == 1 ? -4.0 : i == 2 ? 3.3 : 23.0)
                      : (i == 4 ? -24.6 : i == 5 ? -14.2 : i == 6 ? 12.8 : 30.0);
      vec3 c = pole ? vec3(lx, 8.0, 23.16) : vec3(lx, 4.99, 24.44);
      float t = (c.y - p.y) / r.y;
      if (t <= 0.0 || t > best) continue;
      vec2 q = (p.xz + t * r.xz - c.xz) / (pole ? vec2(0.12, 0.3) : vec2(0.12, 0.24));
      float d2 = dot(q, q);
      hit.rgb += (pole ? vec3(1.0, 0.86, 0.68) * 22.0 : vec3(1.0, 0.8, 0.58) * 9.0) * (1.0 - smoothstep(0.7, 1.0, d2))
        + vec3(0.25, 0.2, 0.15) * exp(-d2 * 0.08);
    }
  }
  return hit;
}`;

// Shop glass: the probe's street (SceneProbes.probeGlass, from the
// viewer's side) with the near street traced over it, both under Schlick's
// Fresnel. A single pane reflects 4 % at each face and a sealed unit twice
// that again, so F0 is 0.15 for the mix of fronts here: head on the shop's
// light still wins, but the trams, lamps and fronts behind the viewer
// show over its darker stock, and toward grazing the pane mirrors the
// street while what is behind it fades. The beads of rain show their
// refracting rims; splash-back dries along the foot of each pane, its top
// ragged, with a few spots above; over the rest the film left by the last
// squeegee and the hands at the door catches the shop's light in smears.
function shopGlass(m) {
  m.roughness = 0.05;
  m.defines = { ...(m.defines ?? {}), USE_UV: '' };
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + STREET_NEAR)
      .replace('#include <opaque_fragment>', `{
      vec3 vv = normalize(-vViewPosition);
      float cosV = clamp(abs(dot(vv, normal)), 0.0, 1.0);
      vec3 pw = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
      vec3 rw = inverseTransformDirection(reflect(vv, normal), viewMatrix);
      float graze = pow(1.0 - cosV, 5.0), fres = 0.15 + 0.85 * graze;
      vec4 near = streetNear(pw, rw);
      float gn = snHash(floor(vec2(vUv.x * 70.0, 0.0))), gs = snHash(floor(vUv * vec2(160.0, 90.0)));
      float grime = (1.0 - smoothstep(0.02, 0.08 + 0.05 * gn, vUv.y)) * (0.6 + 0.4 * gs) + step(0.985, gs) * step(vUv.y, 0.35) * 0.5;
      float rim = smoothstep(0.08, 0.45, length(normal - nonPerturbedNormal));
      vec2 sp = vUv * vec2(5.0, 7.0);
      float smear = smoothstep(0.5, 0.85, 0.65 * snNoise(sp) + 0.35 * snNoise(sp * 3.1 + 7.0)) * (0.5 + 0.5 * snNoise(vec2(vUv.y * 40.0, vUv.x * 2.0)));
      float a0 = diffuseColor.a;
      diffuseColor.a = clamp(a0 + (1.0 - a0) * graze * 0.75 + grime * 0.3 + rim * 0.12 + smear * 0.05, 0.0, 0.97);
      vec3 refl = near.rgb * fres + max(near.rgb - vec3(0.6), vec3(0.0)) * 0.05;
      outgoingLight += (refl - reflectedLight.indirectSpecular * near.a + grime * vec3(0.045, 0.04, 0.034) + rim * vec3(0.03) + smear * vec3(0.035, 0.035, 0.033)) / diffuseColor.a;
    }
    #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|shopGlassSaloon';
  probeGlass(m, { f0: 0.15, strength: 1 });
}

// Shops with a striped canvas awning over their windows, and its colours.
const AWNINGS = { noodle: [0x7e1a14, 0xe9dcc0], grill: [0xb3141c, 0xf2ede4], wash: [0x1e3d6b, 0xf0f0ea] };

// x0, x1, roof height, wall finish, trim stone, ground floor use, then the
// period details: window head, sash pattern, joinery colour, cornice and
// corner treatment, and any balconies as [floor, bay, kind].
const BUILDINGS = [
  { x0: -33.25, x1: -24.6, top: 13.4, wall: 'plasterWhite', trim: 0xd9d3c4, shop: 'wash', no: 47,
    head: 'hood', sash: [2, 2], joinery: 0xecebe6, cornice: 'modillion', quoins: 'rustic', balcony: [[0, 1, 'iron']] },
  { x0: -24.6, x1: -14.2, top: 16.6, wall: 'brick', trim: 0xbdb3a4, shop: 'mart', no: 45,
    head: 'gauged', sash: [2, 2], joinery: 0xe9e7e0, cornice: 'dentil', quoins: 'brick' },
  { x0: -14.2, x1: -5.4, top: 13.6, wall: 'plaster', trim: 0xd8ccb4, shop: 'noodle', no: 43,
    head: 'lintel', sash: 'casement', joinery: 0xf3f3ef, cornice: 'plain', quoins: null, balcony: [[1, 1, 'iron']] },
  { x0: -5.4, x1: 3.6, top: 16.2, wall: 'wornPlaster', trim: 0xc9c2b4, shop: 'pharmacy', no: 41,
    head: 'architrave', sash: [1, 1], joinery: 0x2e3934, cornice: 'modillion', quoins: 'rustic', balcony: [[0, 1, 'stone']] },
  { x0: 3.6, x1: 21.6, top: 10.4, wall: 'brick', trim: 0xa99f92, shop: 'substation', no: 0,
    head: 'segment', sash: 'steel', joinery: 0x3a4440, cornice: 'corbel', quoins: null },
  { x0: 21.6, x1: 33.25, top: 14.2, wall: 'plasterGreen', trim: 0xcfd2c6, shop: 'grill', no: 37,
    head: 'architrave', sash: [2, 2], joinery: 0xf0efe9, cornice: 'dentil', quoins: 'rustic', balcony: [[0, 1, 'iron'], [0, 3, 'iron']] },
];

// ---------------------------------------------------------------------------
// Geometry kit. Everything here is sculpted from profiles and parametric
// surfaces, then placed in world space and merged by the detail layer.

// Indexed geometry from flat arrays. Shared vertices shade smoothly, a
// non-indexed soup shades flat.
function geometry(pos, idx, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (idx) g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Flat quads with per-corner colours, wound to face n.
function quads(list) {
  const pos = [], col = [];
  for (const { p, c, n } of list) {
    const u = p[1].map((v, i) => v - p[0][i]), v = p[2].map((q, i) => q - p[0][i]);
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const forward = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0;
    const order = p.length === 3 ? (forward ? [0, 1, 2] : [0, 2, 1])
      : (forward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    for (const i of order) { pos.push(...p[i]); col.push(...(c[i] ?? c)); }
  }
  return geometry(pos, null, col);
}

// Profiles are [o, h, smooth] polylines. Curves are sampled with their inner
// points marked smooth, so each reads as one surface between crisp fillets.
function curve(n, f) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const [a, b] = f(i / n);
    pts.push([a, b, i > 0 && i < n]);
  }
  return pts;
}
const P = {
  // Cyma recta: concave below, convex above. Crown mouldings.
  recta: (o0, h0, o1, h1, n = 6) => curve(n, t => [o0 + (o1 - o0) * (t - sin(2 * PI * t) / (2 * PI)), h0 + (h1 - h0) * t]),
  // Cyma reversa: convex below, concave above. Bed mouldings.
  reversa: (o0, h0, o1, h1, n = 6) => curve(n, t => [o0 + (o1 - o0) * (t + sin(2 * PI * t) / (2 * PI)), h0 + (h1 - h0) * t]),
  ovolo: (o0, h0, o1, h1, n = 4) => curve(n, t => [o0 + (o1 - o0) * sin(t * PI / 2), h0 + (h1 - h0) * (1 - cos(t * PI / 2))]),
  cavetto: (o0, h0, o1, h1, n = 4) => curve(n, t => [o0 + (o1 - o0) * (1 - cos(t * PI / 2)), h0 + (h1 - h0) * sin(t * PI / 2)]),
  // A half-round bead standing out by r from the face at o.
  torus: (o, h0, h1, r, n = 5) => curve(n, t => [o + r * sin(PI * t), h0 + (h1 - h0) * t]),
};
// Join points and curves, dropping repeated joints (which stay hard).
function prof(...parts) {
  const out = [];
  for (const part of parts) for (const p of typeof part[0] === 'number' ? [part] : part) {
    const last = out.at(-1);
    if (last && abs(last[0] - p[0]) < 1e-6 && abs(last[1] - p[1]) < 1e-6) continue;
    out.push([p[0], p[1], !!p[2]]);
  }
  return out;
}

// Sweep a profile along a path in the xy plane with mitred corners. The
// profile's o offsets to the right of travel and h rises along +z. Closed
// paths make frames; open paths are capped where caps asks.
function sweep(profile, path, closed = false, caps = true) {
  let area = 0;
  for (let i = 0; i < profile.length; i++) {
    const [a, b] = profile[i], [c, e] = profile[(i + 1) % profile.length];
    area += a * e - c * b;
  }
  const pr = area < 0 ? [...profile].reverse() : profile;
  const n = path.length, segs = closed ? n : n - 1;
  const normal = j => {
    const a = path[j], b = path[(j + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy);
    return [dy / l, -dx / l];
  };
  const miter = path.map((_, i) => {
    const prev = closed || i > 0 ? normal((i - 1 + n) % n) : null;
    const next = closed || i < n - 1 ? normal(i) : null;
    if (!prev) return next;
    if (!next) return prev;
    const k = 1 / (1 + prev[0] * next[0] + prev[1] * next[1]);
    return [(prev[0] + next[0]) * k, (prev[1] + next[1]) * k];
  });
  const pos = [], idx = [];
  const vert = (i, p) => (pos.push(path[i][0] + miter[i][0] * p[0], path[i][1] + miter[i][1] * p[0], p[1]), pos.length / 3 - 1);
  for (let j = 0; j < segs; j++) {
    const i1 = (j + 1) % n;
    let prev = null;
    for (let k = 0; k + 1 < pr.length; k++) {
      const a = prev && pr[k][2] ? prev : [vert(j, pr[k]), vert(i1, pr[k])];
      const b = [vert(j, pr[k + 1]), vert(i1, pr[k + 1])];
      idx.push(a[0], a[1], b[1], a[0], b[1], b[0]);
      prev = b;
    }
  }
  const capAt = closed ? [] : [caps === true || caps?.[0] ? 0 : -1, caps === true || caps?.[1] ? n - 1 : -1];
  const tris = capAt.some(i => i >= 0) ? THREE.ShapeUtils.triangulateShape(pr.map(p => new THREE.Vector2(p[0], p[1])), []) : [];
  for (const i of capAt) {
    if (i < 0) continue;
    const j = i === 0 ? 0 : n - 2, s = i === 0 ? -1 : 1;
    const tx = (path[j + 1][0] - path[j][0]) * s, ty = (path[j + 1][1] - path[j][1]) * s;
    const ring = pr.map(p => vert(i, p));
    for (const [a, b, c] of tris) {
      const A = ring[a] * 3, B = ring[b] * 3, C = ring[c] * 3;
      const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2];
      const vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
      // A collinear fillet point can leave a zero-area cap triangle.
      const facing = nx * tx + ny * ty;
      if (abs(facing) > 1e-12) idx.push(...(facing > 0 ? [ring[a], ring[b], ring[c]] : [ring[a], ring[c], ring[b]]));
    }
  }
  return geometry(pos, idx);
}
const rect = (w, h, x = 0, y = 0) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];

// Turn a profile [[r, y, smooth]] about the y axis. Flutes ripple the radius.
function lathe(profile, segs = 16, { flutes = 0, depth = 0, phase = 0, sx = 1, sz = 1 } = {}) {
  const pos = [], idx = [];
  const ring = (r, y) => {
    const start = pos.length / 3;
    for (let i = 0; i < segs; i++) {
      const a = phase + (i / segs) * 2 * PI, rr = r * (1 + (flutes ? depth * cos(flutes * a) : 0));
      pos.push(rr * sin(a) * sx, y, rr * cos(a) * sz);
    }
    return start;
  };
  let prev = null;
  for (let k = 0; k + 1 < profile.length; k++) {
    const a = prev !== null && profile[k][2] ? prev : ring(profile[k][0], profile[k][1]);
    const b = ring(profile[k + 1][0], profile[k + 1][1]);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      idx.push(a + i, a + j, b + i, a + j, b + j, b + i);
    }
    prev = b;
  }
  return geometry(pos, idx);
}

// A block whose face is the convex polygon pts (anticlockwise in x, y),
// standing proud of z = 0 by depth, with a chamfer c round its face.
function inset(pts, c) {
  const n = pts.length;
  const left = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy); return [-dy / l, dx / l]; };
  return pts.map((p, i) => {
    const n1 = left(pts[(i - 1 + n) % n], p), n2 = left(p, pts[(i + 1) % n]);
    const k = c / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}
function block(pts, depth, c = 0) {
  const n = pts.length, inner = c > 0 ? inset(pts, c) : pts, pos = [];
  const tri = (a, b, e) => pos.push(...a, ...b, ...e);
  const quad = (a, b, e, f) => { tri(a, b, e); tri(a, e, f); };
  const at = (q, z) => [q[0], q[1], z];
  for (let i = 1; i + 1 < n; i++) tri(at(inner[0], depth), at(inner[i], depth), at(inner[i + 1], depth));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (c > 0) quad(at(pts[i], depth - c), at(pts[j], depth - c), at(inner[j], depth), at(inner[i], depth));
    quad(at(pts[i], 0), at(pts[j], 0), at(pts[j], depth - c), at(pts[i], depth - c));
  }
  return geometry(pos);
}

// A bracket of convex side profile pts [[z, y]] (z out from the wall)
// and width across x, without the face against the wall.
function prism(pts, width) {
  const pos = [], hw = width / 2, at = (p, x) => [x, p[1], p[0]];
  const cz = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const tri = (a, b, c) => {
    // Wind each face away from the centre of the convex solid.
    const u = b.map((v, i) => v - a[i]), v = c.map((q, i) => q - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const o = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3 - cy, (a[2] + b[2] + c[2]) / 3 - cz];
    pos.push(...a, ...(n[0] * o[0] + n[1] * o[1] + n[2] * o[2] >= 0 ? [...b, ...c] : [...c, ...b]));
  };
  for (const x of [-hw, hw]) for (let i = 1; i + 1 < pts.length; i++) tri(at(pts[0], x), at(pts[i], x), at(pts[i + 1], x));
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    if (p[0] < 1e-6 && q[0] < 1e-6) return;
    tri(at(p, -hw), at(q, -hw), at(q, hw));
    tri(at(p, -hw), at(q, hw), at(p, hw));
  });
  return geometry(pos);
}
// Side profiles of the cornice modillions and the window-hood consoles.
const MODILLION = [[0, 0], [0.08, 0], [0.27, 0.07], [0.27, 0.11], [0, 0.11]];
const HOOD_CONSOLE = [[0, 0], [0.05, 0], [0.11, 0.24], [0.11, 0.34], [0, 0.34]];

// A grid surface y = f(x, z) over w by d, centred on the origin.
function field(w, dep, nx, nz, f, colour) {
  const pos = [], idx = [], col = colour ? [] : null;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = (i / nx - 0.5) * w, z = (j / nz - 0.5) * dep;
    pos.push(x, f(x, z), z);
    if (col) col.push(...colour(x, z));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1;
    idx.push(a, c, b, b, c, e);
  }
  return geometry(pos, idx, col);
}

// Black-body tints for lamp light between 2700 K and 4000 K.
function kelvin(k) {
  const t = k / 100;
  const g = 99.47 * Math.log(t) - 161.12, b = 138.52 * Math.log(t - 10) - 305.04;
  return new THREE.Color(1, min(1, g / 255), min(1, max(0, b / 255)));
}

// Raised lettering: set the string in the browser's font, trace the alpha
// mask with marching squares and simplify each outline. Units are the cap
// height, centred on the origin. Returns [] where no canvas is available.
const outlineCache = new Map();
function outlines(text, font) {
  const key = text + '|' + font;
  if (outlineCache.has(key)) return outlineCache.get(key);
  const px = 120, pad = 12;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  const spec = font.replace('PX', px + 'px');
  ctx.font = spec;
  const width = ctx.measureText?.(text)?.width;
  let result = { loops: [], width: 0 };
  if (width > 0) {
    const W = Math.ceil(width) + 2 * pad, H = Math.ceil(px * 1.4) + 2 * pad;
    canvas.width = W; canvas.height = H;
    ctx.font = spec;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(text, pad, H / 2);
    const data = ctx.getImageData?.(0, 0, W, H)?.data;
    if (data) result = traceMask(data, W, H);
  }
  outlineCache.set(key, result);
  return result;
}
function traceMask(data, W, H) {
  const at = (x, y) => data[(y * W + x) * 4 + 3] / 255 - 0.5;
  const next = new Map(), point = new Map();
  const cross = (ax, ay, bx, by) => {
    const id = bx > ax ? 2 * (ay * W + ax) : 2 * (ay * W + ax) + 1;
    if (!point.has(id)) {
      const va = at(ax, ay), vb = at(bx, by), s = va / (va - vb);
      point.set(id, [ax + (bx - ax) * s, ay + (by - ay) * s]);
    }
    return id;
  };
  for (let y = 0; y + 1 < H; y++) for (let x = 0; x + 1 < W; x++) {
    // Only the contour needs vertices. Skip uniform cells directly
    // in the alpha plane before constructing any arrays or edges.
    const i = (y * W + x) * 4 + 3, j = i + W * 4;
    const ink = data[i] >= 128;
    if ((data[i+4] >= 128) === ink && (data[j] >= 128) === ink && (data[j+4] >= 128) === ink) continue;
    const c = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
    const inside = c.map(([cx, cy]) => at(cx, cy) > 0);
    // Crossings alternate entering and leaving the glyph round the cell;
    // each entry pairs with the following exit, keeping the ink on the left.
    const hits = [];
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      if (inside[k] === inside[k1]) continue;
      const [p, q] = c[k][0] + c[k][1] * W < c[k1][0] + c[k1][1] * W ? [c[k], c[k1]] : [c[k1], c[k]];
      hits.push({ id: cross(p[0], p[1], q[0], q[1]), enter: !inside[k] });
    }
    hits.forEach((h, k) => { if (h.enter) next.set(h.id, hits[(k + 1) % hits.length].id); });
  }
  const loops = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const loop = [];
    let id = start;
    while (next.has(id)) { loop.push(point.get(id)); const n = next.get(id); next.delete(id); id = n; }
    if (loop.length > 6) loops.push(simplify(loop, 0.45));
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const l of loops) for (const [x, y] of l) { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y); }
  const s = 1 / (y1 - y0 || 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { loops: loops.map(l => l.map(([x, y]) => [(x - cx) * s, (cy - y) * s])), width: (x1 - x0) * s };
}
// Ramer-Douglas-Peucker on a closed loop.
function simplify(loop, tol) {
  const rdp = (pts) => {
    if (pts.length < 3) return pts;
    const [ax, ay] = pts[0], [bx, by] = pts.at(-1), l = hypot(bx - ax, by - ay) || 1;
    let best = 0, at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const dd = abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / l;
      if (dd > best) { best = dd; at = i; }
    }
    if (best < tol) return [pts[0], pts.at(-1)];
    return [...rdp(pts.slice(0, at + 1)).slice(0, -1), ...rdp(pts.slice(at))];
  };
  let far = 0, fd = 0;
  for (let i = 1; i < loop.length; i++) { const dd = hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]); if (dd > fd) { fd = dd; far = i; } }
  return [...rdp(loop.slice(0, far + 1)).slice(0, -1), ...rdp([...loop.slice(far), loop[0]]).slice(0, -1)];
}
const loopArea = l => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
function inLoop(l, [x, y]) {
  let inside = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const [xi, yi] = l[i], [xj, yj] = l[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Extruded letters, cap height h and depth dep, centred on the origin and
// facing +z. Returns the face and the returns as separate geometries so a
// face-lit letter can glow while its sides stay painted metal.
function lettering(text, font, h, dep, bevel = 0.003) {
  const { loops, width } = outlines(text, font);
  if (!loops.length) return null;
  const big = loops.reduce((a, l) => (abs(loopArea(l)) > abs(loopArea(a)) ? l : a));
  const outer = sign(loopArea(big));
  const outers = loops.filter(l => sign(loopArea(l)) === outer).map(l => ({ l, holes: [] }));
  for (const hole of loops.filter(l => sign(loopArea(l)) !== outer)) {
    const host = outers.filter(o => inLoop(o.l, hole[0])).sort((a, b) => abs(loopArea(a.l)) - abs(loopArea(b.l)))[0];
    host?.holes.push(hole);
  }
  const v = ([x, y]) => new THREE.Vector2(x * h, y * h);
  const shapes = outers.map(({ l, holes }) => {
    const s = new THREE.Shape(l.map(v));
    s.holes = holes.map(hl => new THREE.Path(hl.map(v)));
    return s;
  });
  const letters = builtUp(shapes, dep, bevel);
  // Browser font outlines differ across platforms. Keep them at the end
  // of each finish so the wall beneath retains the baked coordinates.
  letters.face.userData.localGlyph = letters.sides.userData.localGlyph = true;
  return { ...letters, width: width * h };
}
// Shapes extruded out of the wall by dep, split into the face and the
// returns (the painted sides of a built-up letter or logo).
function builtUp(shapes, dep, bevel = 0.003) {
  const g = new THREE.ExtrudeGeometry(shapes, { depth: dep - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel,
    bevelSize: bevel * 0.7, bevelOffset: -bevel * 0.7, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, bevel);
  // Each shape adds its own pair of groups: caps (material 0), sides (1).
  const part = m => {
    const out = new THREE.BufferGeometry(), keep = g.groups.filter(q => q.materialIndex === m);
    const n = keep.reduce((t, q) => t + q.count, 0);
    for (const name of ['position', 'normal']) {
      const a = g.attributes[name].array, arr = new Float32Array(n * 3);
      let o = 0;
      for (const { start, count } of keep) { arr.set(a.subarray(start * 3, (start + count) * 3), o); o += count * 3; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    }
    return out;
  };
  return { face: part(0), sides: part(1) };
}

// ---------------------------------------------------------------------------
// Fascia, shutter, window, sticker and interior cards share one canvas.
// Lit cards go in an emissive draw, printed matter in a plain one.
function streetAtlas() {
  const W = 2048, H = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  const cells = {};
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const text = (s, x, y, size, c, align = 'center', weight = 'bold', font = 'sans-serif') => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = c; ctx.fillText(s, x, y);
  };
  const grad = (x0, y0, x1, y1, stops) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [t, c] of stops) g.addColorStop(t, c);
    return g;
  };
  const glow = (x, y, r, c) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const disc = (x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const pill = (x, y, w, h, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
  const cell = (id, x, y, w, h, paint) => {
    cells[id] = [x, y, w, h];
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    paint(w, h);
    ctx.restore();
  };
  // Grime: soft streaks and specks so no card is flat colour.
  const age = (w, h, amount = 0.12) => {
    for (let i = 0; i < 60; i++) {
      ctx.globalAlpha = amount * rnd();
      rect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3, rnd() < 0.5 ? '#000' : '#fff');
    }
    for (let i = 0; i < 6; i++) {
      ctx.globalAlpha = amount * 0.5 * rnd();
      rect(rnd() * w, 0, 2 + rnd() * 6, h * (0.3 + rnd() * 0.7), '#1a1410');
    }
    ctx.globalAlpha = 1;
  };

  // ---- Fascia boards, 1024 x 96. The shop names are raised letters. ----
  cell('mart', 0, 0, 1024, 96, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#13744a'], [1, '#0b4d31']]));
    rect(0, 7, w, 2, '#cdad4d'); rect(0, h - 8, w, 2, '#cdad4d');
  });
  cell('noodle', 0, 96, 1024, 96, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#2a1912'], [1, '#140b08']]));
    for (let x = 0; x < w; x += 9) rect(x, 0, 1, h, 'rgba(255,200,140,0.04)');
    rect(0, h - 6, w, 3, '#8a4a22');
  });
  cell('wash', 0, 192, 1024, 96, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#fbfdfd'], [0.5, '#e8eef0'], [1, '#d4dde1']]));
    // Pools of light from the gooseneck lamps above the board.
    for (const x of [220, 512, 804]) glow(x, 0, 170, 'rgba(255,240,215,0.55)');
    age(w, h, 0.18);
  });
  // Painted timber below a trough lamp, with rain marks below the cornice.
  cell('pharmacy', 0, 288, 1024, 96, (w, h) => {
    // An evenly lit board: the trough light above washes it from the top
    // down, a little brighter behind the letters, with no outline glow.
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#2a5c44'], [0.45, '#214d38'], [1, '#1b4230']]));
    ctx.globalAlpha = 0.05;
    for (let y = 0; y < h; y += 2) rect(0, y, w, 1, rnd() < 0.5 ? '#000' : '#5a8a70');
    ctx.globalAlpha = 1;
    ctx.save(); ctx.scale(1, 0.16);
    const pool = ctx.createRadialGradient(w / 2, h * 0.45 / 0.16, 0, w / 2, h * 0.45 / 0.16, w * 0.42);
    pool.addColorStop(0, 'rgba(120,170,140,0.16)'); pool.addColorStop(1, 'rgba(120,170,140,0)');
    ctx.fillStyle = pool; ctx.fillRect(0, 0, w, h / 0.16);
    ctx.restore();
    // Dirt run down from the cornice drip, and splashes along the foot.
    for (let i = 0; i < 40; i++) {
      ctx.globalAlpha = 0.03 + rnd() * 0.07;
      rect(rnd() * w, 0, 1 + rnd() * 3, h * (0.2 + rnd() * 0.8), '#0b120d');
    }
    ctx.globalAlpha = 1;
    rect(0, h - 8, w, 8, grad(0, h - 8, 0, h, [[0, 'rgba(20,18,14,0)'], [1, 'rgba(20,18,14,0.35)']]));
    rect(0, 0, w, 3, '#123222'); rect(0, h - 4, w, 4, '#123222');
    age(w, h, 0.16);
  });
  cell('grill', 0, 384, 1024, 96, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#7d2024'], [1, '#5a181e']]));
    rect(0, h - 7, w, 3, '#ffd27a');
  });
  cell('substation', 0, 480, 512, 128, (w, h) => {
    rect(0, 0, w, h, '#f2f0ea'); rect(6, 6, w - 12, h - 12, '#f2f0ea');
    ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, w - 16, h - 16);
    text('TIDEWAY TRACTION', 256, 40, 34, '#151515');
    text('SUBSTATION No. 2', 256, 80, 34, '#151515');
    text('750 V DC — AUTHORISED PERSONS ONLY', 256, 112, 15, '#7b1a12', 'center', 'normal');
    age(w, h, 0.25);
  });
  cell('danger', 512, 480, 128, 160, (w, h) => {
    rect(0, 0, w, h, '#f4f2ec');
    ctx.fillStyle = '#f5c400'; ctx.strokeStyle = '#111'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(64, 10); ctx.lineTo(118, 102); ctx.lineTo(10, 102); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath();
    ctx.moveTo(70, 34); ctx.lineTo(50, 70); ctx.lineTo(64, 70); ctx.lineTo(56, 96); ctx.lineTo(80, 60); ctx.lineTo(66, 60); ctx.lineTo(76, 34);
    ctx.closePath(); ctx.fill();
    text('DANGER', 64, 122, 20, '#111');
    text('HIGH VOLTAGE', 64, 144, 14, '#111');
    age(w, h, 0.3);
  });
  cell('cross', 640, 480, 128, 128, (w, h) => {
    rect(0, 0, w, h, '#06140c');
    glow(64, 64, 64, 'rgba(40,255,120,0.55)');
    rect(46, 14, 36, 100, '#5dff9a'); rect(14, 46, 100, 36, '#5dff9a');
  });
  cell('plate', 768, 480, 128, 64, (w, h) => {
    rect(0, 0, w, h, '#1b2a44'); ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 3; ctx.strokeRect(5, 5, w - 10, h - 10);
    text('41', 64, 34, 34, '#f0f0f0');
  });
  cell('atm', 896, 480, 128, 128, (w, h) => {
    rect(0, 0, w, h, '#2b3036'); rect(10, 8, 108, 22, '#cf2a2a'); text('CASH', 64, 20, 16, '#fff');
    rect(26, 40, 76, 46, '#59b7ff'); glow(64, 63, 50, 'rgba(120,200,255,0.35)');
    text('WELCOME', 64, 63, 13, '#08243d');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) rect(34 + j * 16, 94 + i * 10, 12, 7, '#8b939b');
  });
  // A street name plate in the London style: black capitals, red district.
  cell('streetName', 768, 544, 128, 64, (w, h) => {
    rect(0, 0, w, h, '#f4f3ee'); ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.strokeRect(4, 4, w - 8, h - 8);
    text('QUAY STREET', 64, 28, 15, '#111');
    text('E14', 64, 48, 12, '#c4281c');
    age(w, h, 0.25);
  });

  // A six-stop strip above the seats.
  cell('route03', 1032, 184, 640, 60, (w, h) => {
    rect(0, 0, w, h, '#f4f2eb'); rect(0, 0, 64, h, '#b33f66');
    text('03', 32, 31, 32, '#fff');
    const space = (w - 160) / (stops.length - 1);
    rect(112, 38, w - 160, 6, '#b33f66');
    stops.forEach((name, i) => {
      const x = 112 + i * space;
      disc(x, 41, 8, '#172935'); disc(x, 41, 5, '#fff');
      text(name, x, 17, 16, '#172935');
    });
  });

  // Use the same 5 × 7 glyphs as the saloon panel. Each lamp has one
  // centre in a 156 × 26 lattice with room for a two-line legend. The
  // atlas is twice as dense vertically as horizontally. Scale to the
  // actual 6:1 panel so the dots read round on the assembled cars.
  for (const side of sides) {
    const { cell: id, destination, via } = tramService(side);
    cell(id, side > 0 ? 1024 : 1536, 0, 512, 168, (w, h) => {
      rect(0, 0, w, h, '#080807');
      ctx.scale(w / 156, h / 26);
      const line = (label, top, size, color) => {
        const start = Math.floor((156 - (6 * label.length - 1) * size) / 2);
        matrixDots(label.toUpperCase(), (column, row) => {
          for (let j = 0; j < size; j++) for (let i = 0; i < size; i++)
            disc(start + column * size + i + 0.5, top + row * size + j + 0.5, 0.39, color);
        });
      };
      line('03 ' + destination, 1, 2, '#ffb341');
      line('Via ' + via, 17, 1, '#ffa72d');
    });
  }

  // The office and the adjoining ticket window share a counter.
  cell('office', 1024, 264, 1024, 256, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#e9e6dc'], [1, '#b7b1a3']]));
    for (let x = 60; x < w; x += 300) glow(x + 90, 10, 200, 'rgba(255,250,235,0.6)');
    rect(0, 185, w, 71, '#3e4a55');
    // Both simulated back walls occupy half the texture. Scale the
    // notice to a landscape A2 sheet on each 3 m high wall.
    const notice = (centre, roomWidth, label, rows) => {
      ctx.save();
      const x = -70;
      ctx.translate(centre, 66);
      ctx.scale(0.594 * 512 / (140 * roomWidth), 0.42 * h / (94 * 3));
      rect(x, 19, 140, 94, '#fbfaf5'); rect(x, 19, 140, 19, '#1d2b3a');
      text(label, x + 70, 29, 11, '#ffffff');
      rows.forEach(([a, b], i) => {
        const y = 46 + 12 * i;
        if (i % 2) rect(x, y - 6, 140, 12, '#e5e8e5');
        text(a, x + 6, y, 10, '#1d2b3a', 'left');
        text(b, x + 134, y, 10, '#1d2b3a', 'right', 'normal');
      });
      ctx.restore();
    };
    notice(140, officeWidth, 'Trams · ' + bulletin, nightLine.map(([time, dest, , p]) => [p + '    ' + time, dest]));
    notice(756, salesWidth, 'Ticket prices', tramFares.map(([n, price]) => [n, price]));
    // No active transactions after closing. A small standby lamp on
    // each display, with a receipt printer on the narrower counter.
    rect(0, 182, w, 5, '#8f8678');
    const display = (x, scale) => {
      rect(x + 17 * scale, 163, 6 * scale, 18, '#343737');
      rect(x + 8 * scale, 180, 24 * scale, 2, '#1b2021');
      rect(x, 142, 40 * scale, 26, '#11161b');
      rect(x + 2 * scale, 144, 36 * scale, 21, '#222c31');
      rect(x + 35 * scale, 166, 2 * scale, 1, '#ffbf3d');
    };
    display(280, 0.42 * 512 / (40 * officeWidth));
    display(760, 0.42 * 512 / (40 * salesWidth));
    rect(614, 166, 70, 16, '#47433d');
    rect(620, 164, 58, 7, '#292e2f');
    rect(626, 169, 46, 1, '#0d1311');
  });
  // A filing unit, ticket printer, in-trays and chair, 1.6 m inside
  // the office. This cut-out is separate from the flats' bookcases.
  cell('desk', 184, 776, 320, 112, () => {
    const shade = grad(0, 45, 0, 111, [[0, '#80898c'], [1, '#545e64']]);
    rect(28, 51, 102, 60, '#27313a');
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
      const x = 30 + i * 50, y = 53 + j * 18;
      rect(x, y, 48, 17, shade);
      rect(x + 17, y + 4, 14, 5, '#3d4a53');
      rect(x + 18, y + 5, 12, 3, '#d9d1bd');
      rect(x + 13, y + 10, 22, 3, '#29343c');
      rect(x + 13, y + 10, 22, 1, '#a1a8a9');
    }
    rect(27, 48, 104, 3, '#a49d8b');
    for (let k = 0; k < 3; k++) {
      const y = 45 - k * 7;
      rect(42, y, 23, 3, '#243749');
      rect(43, y - 3, 19, 3, k ? '#dcd7c6' : '#e2bc74');
    }
    for (const x of [42, 64]) rect(x, 30, 1, 18, '#162c3e');
    rect(95, 32, 21, 16, '#202a31');
    rect(96, 31, 19, 8, '#434c50');
    rect(98, 35, 15, 2, '#0d1419');
    rect(108, 41, 4, 1, '#adb2aa');
    // Chair faces the console, with room to pull it away from the desk.
    rect(186, 79, 4, 28, '#7e8183');
    rect(175, 104, 26, 3, '#222527');
    for (const x of [176, 187, 198]) disc(x, 108, 2, '#161819');
    pill(174, 72, 28, 7, 2, '#1f262a');
    pill(176, 33, 24, 40, 6, '#253541');
    pill(178, 34, 20, 31, 5, '#384b5c');
    for (const x of [172, 201]) rect(x, 62, 2, 13, '#232627');
  });
  cell('deskHours', 8, 776, 168, 112, (w, h) => {
    rect(0, 0, w, h, '#fffef7'); rect(0, 0, w, 32, '#9d2329');
    text('CLOSED', 84, 16, 19, '#fff');
    text('Open ' + salesHours, 84, 49, 13, '#1d2b3a');
    text('Use the machine', 84, 76, 13, '#1d2b3a');
    text('by the window', 84, 95, 13, '#1d2b3a');
  });
  // ---- Shop interiors seen through the glass, 512 x 256 ----
  const palette = ['#c8c3b8', '#b23a2e', '#2f4f7d', '#d9b23c', '#3f6a3a', '#e6e2d8', '#7a2f4f', '#d27a2a', '#5b6d78'];
  // The shop stock is geometry. Use the old shelf picture slot for
  // the two customer-facing screens, separate from the transit fares.
  cell('checkout', 8, 648, 176, 120, (w, h) => {
    rect(0, 0, w, h, '#12222b'); rect(0, 0, w, 30, '#0c633f');
    text('HARBOUR MART', w / 2, 16, 16, '#fff');
    text('Welcome', 11, 47, 14, '#cce7d5', 'left', 'normal');
    text('Total', 11, 72, 14, '#e4eedd', 'left');
    text('£0.00', w - 11, 71, 24, '#fff', 'right');
    rect(10, 90, w - 20, 1, '#73988e');
    text('Cash or card', w / 2, 104, 13, '#bdd7da');
  });
  cell('lottery', 192, 648, 176, 120, (w, h) => {
    rect(0, 0, w, h, '#24183c');
    text('TICKETS', w / 2, 23, 20, '#fff');
    text('& RESULTS', w / 2, 49, 20, '#fcd35e');
    rect(6, 72, w - 12, 42, '#432961');
    text('Ask at till', 16, 93, 15, '#fff', 'left');
    disc(146, 93, 16, '#fdf5df');
    text('18+', 146, 93, 13, '#392150');
  });
  // The printed charity sleeve identifies the tin beside the printer.
  cell('tin', 1568, 648, 136, 112, (w, h) => {
    rect(0, 0, w, h, '#0c2b43'); rect(0, 0, w, 34, '#dc571a');
    text('COASTWATCH', 68, 11, 11, '#fff');
    text('RESCUE', 68, 25, 12, '#fff');
    disc(68, 58, 18, '#fdfaf0'); disc(68, 58, 10, '#0c2b43');
    for (const a of [-1, 1]) for (const b of [-1, 1])
      rect(64 + a * 10, 54 + b * 10, 8, 8, '#e26222');
    text('Thank you', 68, 86, 12, '#fff');
    rect(44, 95, 48, 13, '#e9e4d5'); text('CW 045', 68, 102, 10, '#1d2b3a');
  });
  cell('pinpad', 1712, 648, 72, 112, (w, h) => {
    rect(0, 0, w, h, '#19212a');
    rect(6, 5, w - 12, 31, '#92bbc4');
    text('Ready', 36, 21, 12, '#112a38');
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) {
      const x = 6 + i * 21, y = 40 + j * 14;
      pill(x, y, 17, 11, 3, j === 4 ? ['#cc3535', '#dabb2b', '#2d9863'][i] : '#485765');
      if (j < 4) text(j < 3 ? String(1 + i + j * 3) : ['*', '0', '#'][i], x + 8, y + 6, 8, '#eee');
    }
  });
  // Stocked by flavour. Crimped ends and shelf tickets share the
  // last two free strips on the existing sheet.
  const bars = [
    ['MILK', '#392551', '85p'], ['Dark', '#35201d', '95p'],
    ['MALT', '#812533', '75p'], ['HAZEL', '#81461e', '95p'],
    ['MINT', '#12564e', '65p'], ['Fresh', '#164678', '65p'],
    ['OAT', '#a16329', '85p'], ['Berry', '#8b3450', '85p'],
  ];
  cell('bars', 0, 2016, 1024, 32, () => {
    bars.forEach(([name, c], i) => {
      const x = i * 128;
      rect(x, 0, 128, 32, c);
      const ink = i & 2 ? '#f7d79c' : '#faf5dd';
      for (let j = 0; j < 3; j++) {
        rect(x + 6 + j * 3, 2, 1, 28, '#d4b168');
        rect(x + 121 - j * 3, 2, 1, 28, '#d4b168');
      }
      if (i & 1) { pill(x + 22, 5, 84, 22, 8, ink); text(name, x + 64, 17, 17, c, 'center', 'bold', 'serif'); }
      else { disc(x + 32, 16, 9, ink); disc(x + 32, 16, 6, c); text(name, x + 75, 17, 16, ink); }
      rect(x, 0, 128, 32, grad(0, 0, 0, 32, [[0, '#0005'], [0.23, '#fff3'], [0.5, '#fff0'], [1, '#0005']]));
    });
  });
  cell('prices', 376, 716, 128, 48, () => {
    bars.forEach(([name, , price], i) => {
      const x = (i % 4) * 32, y = floor(i / 4) * 24;
      rect(x, y, 32, 24, i === 2 ? '#f9cd4b' : '#e7e3d7');
      text(name, x + 16, y + 6, 7, '#383333');
      text(price, x + 16, y + 16, 11, '#231d21');
    });
  });
  // Shrink the nearby kiosk's drink atlas into the existing slot. Keep
  // upper-room dressing independent of the contents of either cabinet.
  cell('fridge', 512, 640, 256, 256, (w, h) => {
    ctx.scale(w / 512, h / 512);
    drinkPrint(ctx);
  });
  seed = 1440362536;
  // Keep the three columns at the ratio of their menu cases. At the
  // counter the 18 px type gives about 45 mm high capitals.
  const priceBoard = (w, h, trim, headings, dishes) => {
    const col = (w - 16) / 3;
    rect(0, 0, w, h, '#211e1c');
    rect(0, 0, w, 36, trim);
    for (let j = 0; j < 3; j++) {
      const x = 8 + j * col;
      if (j) rect(x, 6, 1, h - 12, '#806f55');
      text(headings[j], x + 12, 19, 18, '#ffeacc', 'left');
      for (let k = 0; k < 2; k++) {
        const [name, price] = dishes[2 * j + k], y = 36 + (h - 36) * (k + 0.5) / 2;
        text(name, x + 12, y, 18, '#fff7e7', 'left', 'normal');
        text('£' + price.toFixed(2), x + col - 12, y, 18, '#efc895', 'right');
      }
    }
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, 'rgba(255,223,173,0.09)'], [1, 'rgba(0,0,0,0.07)']]));
  };
  cell('menu', 776, 640, 784, 128, (w, h) => {
    priceBoard(w, h, '#5f2d22', ['RAMEN', 'NOODLES', 'SIDES'], [
      ['Shoyu ramen', 11.5], ['Tonkotsu', 13], ['Miso ramen', 12], ['Yaki udon', 11], ['Gyoza (6)', 6.5], ['Edamame', 4],
    ]);
  });
  cell('grillMenu', 776, 772, 896, 120, (w, h) => {
    priceBoard(w, h, '#921c23', ['GRILL', 'TAKEAWAY', 'EXTRAS'], [
      ['Chicken shish', 8.5], ['Mixed grill', 12], ['Doner wrap', 7.5], ['Falafel box', 7], ['Chips', 3], ['Canned drink', 1.5],
    ]);
  });
  // Kitchen printer. Keep these two jobs on the same stock and on
  // the printed atlas. The smaller order needs less roll below the cut.
  const takeaway = [
    [47, 1224, 210, '20:09', ['1 Doner wrap', '  No tomato', '1 Chips', '1 Canned drink']],
    [48, 1380, 150, '20:11', ['1 Falafel box', '  Sauce apart']],
  ];
  for (const [id, x, height, time, items] of takeaway) cell('docket' + id, x, 1160, 144, height, (w, h) => {
    const ink = '#373631';
    rect(0, 0, w, h, '#e9e7dc');
    text('#' + id, 12, 26, 16, ink, 'left', 'bold', 'monospace');
    text(time, w - 12, 26, 10, ink, 'right', 'normal', 'monospace');
    text('TAKEAWAY', 12, 48, 10, ink, 'left', 'bold', 'monospace');
    rect(12, 62, w - 24, 1, ink);
    items.forEach((name, i) => text(name, 12, 83 + 22 * i, 10, ink, 'left', 'normal', 'monospace'));
    rect(12, h - 24, w - 24, 1, ink);
  });
  // The clerk sees the same pending orders as the cook. No payment
  // in progress, so the separate customer pad stays on Ready.
  cell('grillSale', 1544, 1504, 232, 148, (w, h) => {
    rect(0, 0, w, h, '#15212b');
    text('Takeaway', 10, 15, 12, '#dde9ec', 'left');
    pill(w - 91, 5, 84, 20, 4, '#23695e');
    text('+ New order', w - 49, 15, 10, '#f4fcfb');
    takeaway.forEach(([id, , , time, items], i) => {
      const x = 6 + i * 113;
      rect(x, 32, 107, 110, '#dce6ea');
      rect(x, 32, 107, 23, '#375569');
      text('#' + id, x + 7, 44, 12, '#fcfdfd', 'left');
      text(time, x + 100, 44, 10, '#d7e2e9', 'right');
      items.forEach((name, j) => text(name, x + 7, 65 + 14 * j, 10, '#1c2e39', 'left', 'normal'));
      pill(x + 5, 119, 97, 18, 3, '#bdd1d9');
      text('Collect', x + 54, 128, 10, '#213843');
    });
  });
  // Time remaining or the price to start a cycle, on the 177 mm readouts.
  for (const [i, digits, unit] of [[0, '4.00', '£'], [1, '1.00', '£'], [2, '18', 'min'], [3, '06', 'min']])
    cell('cycle' + i, 1032, 1224 + 44 * i, 176, 38, (w, h) => {
      rect(0, 0, w, h, '#171c20');
      text(i % 2 ? 'DRY' : 'WASH', 7, 20, 15, '#b6c1c9', 'left');
      text(digits, 118, 20, 22, '#e77851', 'right', 'bold', 'monospace');
      text(unit, 125, 21, 13, '#e77851', 'left');
      disc(163, 19, 4, i >= 2 ? '#94d09e' : '#45504b');
    });
  cell('laundry', 1792, 640, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#f3f6f7'); rect(0, 0, w, 46, '#1f4f86');
    text('WASHHOUSE', 128, 24, 21, '#ffffff');
    [['Wash', '£4.00'], ['Hot wash', '£5.00'], ['Dry · 10 min', '£1.00']].forEach(([name, price], i) => {
      text(name, 16, 72 + i * 39, 17, '#193553', 'left');
      text(price, 240, 72 + i * 39, 17, '#193553', 'right');
      rect(16, 92 + i * 39, 224, 1, '#c9d3df');
    });
    rect(0, 180, w, 76, '#f7d64a');
    text('£1 coins only', 128, 202, 18, '#1d1d1d');
    text('Change machine below', 128, 232, 15, '#1d1d1d', 'center', 'normal');
  });
  cell('change', 380, 648, 120, 60, (w, h) => {
    rect(0, 0, w, h, '#0b1e32');
    text('CHANGE', 60, 17, 16, '#9ed9eb');
    text('£5 / £10', 60, 43, 13, '#fff');
  });

  // ---- Room back walls, 256 x 256. Neutral paint: lamp colour comes from
  // a per-window tint, so one card reads as warm or cool. A window shows
  // about x 64..192, y 28..180 of the card, so the furniture sits there; a
  // lamp pool and dim corners keep the room from reading as a flat panel. ----
  const roomWall = [['#f1ece2', '#cfc6b6'], ['#e6ebef', '#bcc4ca'], ['#efe7d0', '#c9bc98'], ['#e9e4ea', '#c4bcc6'], ['#e2e8dc', '#b8c2ae'], ['#f3ede8', '#d2c3b8']];
  const frameArt = (x, y, w, h, c) => { rect(x - 3, y - 3, w + 6, h + 6, '#2c241c'); rect(x, y, w, h, c); rect(x, y + h * 0.55, w, h * 0.45, 'rgba(0,0,0,0.18)'); };
  const books = (x, y, wd, n, k) => { for (let b = 0, bx = x; b < n && bx < x + wd - 6; b++) { const bw = 5 + ((b * 7 + k) % 4), bh = 18 + ((b * 5 + k) % 4) * 3; rect(bx, y - bh, bw, bh, palette[(b + k) % 9]); rect(bx, y - bh + 4, bw, 2, 'rgba(255,255,255,0.25)'); bx += bw + 1; } };
  const ROOMS = [
    // Sitting room: a picture over the sofa, cushions, a floor lamp.
    () => { frameArt(96, 62, 70, 48, '#7a8f9e'); frameArt(176, 74, 26, 34, '#b4864e'); pill(60, 148, 136, 52, 10, '#6d4f3e'); pill(54, 160, 22, 44, 8, '#5b4133'); pill(180, 160, 22, 44, 8, '#5b4133'); pill(80, 136, 34, 28, 6, '#c9b48f'); pill(142, 136, 34, 28, 6, '#8c5a4a'); rect(214, 84, 3, 120, '#2a2420'); ctx.fillStyle = '#efe0c0'; ctx.beginPath(); ctx.moveTo(202, 86); ctx.lineTo(228, 86); ctx.lineTo(222, 62); ctx.lineTo(208, 62); ctx.fill(); return [215, 80]; },
    // Study: a full bookcase, the desk with a lit monitor and an angle lamp.
    () => { rect(44, 34, 86, 178, '#5a4434'); for (let r = 0; r < 5; r++) { rect(48, 62 + r * 34, 78, 4, '#3a2b20'); books(50, 62 + r * 34, 74, 14, r * 3); } rect(140, 150, 90, 8, '#6e5844'); rect(146, 158, 6, 50, '#4e3e30'); rect(220, 158, 6, 50, '#4e3e30'); rect(160, 104, 52, 36, '#101418'); rect(163, 107, 46, 30, '#6f9ed8'); glow(186, 122, 50, 'rgba(110,160,255,0.45)'); rect(183, 140, 6, 10, '#222'); ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(222, 150); ctx.lineTo(212, 118); ctx.lineTo(196, 100); ctx.stroke(); return [196, 104]; },
    // Bedroom: wardrobe, headboard with pillows, a mirror.
    () => { rect(150, 36, 74, 176, '#c2a77e'); rect(154, 40, 32, 168, '#b49a72'); rect(190, 40, 30, 168, '#b49a72'); disc(184, 124, 2.5, '#d9c08a'); disc(192, 124, 2.5, '#d9c08a'); pill(46, 146, 96, 40, 12, '#6b5a7a'); pill(52, 168, 36, 18, 6, '#f0ece4'); pill(98, 168, 36, 18, 6, '#f0ece4'); rect(60, 62, 56, 64, '#6b5a4a'); rect(64, 66, 48, 56, grad(64, 66, 112, 122, [[0, '#cfd6dc'], [1, '#8f9aa3']])); return [96, 40]; },
    // Kitchen: wall cupboards, a tiled splashback, the worktop and kettle.
    () => { for (let k = 0; k < 4; k++) { rect(42 + k * 44, 44, 42, 56, '#e9e6dc'); rect(46 + k * 44, 48, 34, 48, '#dedad0'); rect(78 + k * 44 - (k % 2) * 28, 86, 2, 10, '#777'); } for (let y = 102; y < 150; y += 10) for (let x = 42; x < 218; x += 14) rect(x + ((y / 10) % 2) * 7, y, 13, 9, '#dfe6e6'); rect(40, 150, 180, 8, '#3a3a3a'); rect(40, 158, 180, 50, '#c8c4ba'); pill(150, 128, 18, 22, 4, '#c8c8c8'); pill(96, 136, 10, 14, 2, '#b26b3a'); pill(110, 134, 10, 16, 2, '#4a6e3a'); rect(176, 30, 40, 14, '#b9b9b9'); return [128, 30]; },
    // Landing: a panelled door in its frame, coats on pegs, a radiator.
    () => { rect(138, 40, 58, 172, '#f2efe8'); rect(144, 46, 46, 166, '#ddd7cc'); for (const [y, hh] of [[54, 60], [122, 80]]) for (const x of [148, 170]) rect(x, y, 18, hh, '#d2ccc0'); disc(186, 130, 3, '#b59a52'); rect(60, 70, 66, 5, '#6e5844'); for (const [x, c] of [[66, '#2f3a4a'], [86, '#7a3a2e'], [106, '#3f4a38']]) pill(x - 8, 74, 18, 70, 7, c); rect(56, 170, 72, 30, '#e8e8e4'); for (let x = 58; x < 126; x += 5) rect(x, 172, 3, 26, '#d4d4cf'); return [100, 40]; },
    // Living room with the television on: shelves, a plant, the screen glow.
    () => { rect(70, 146, 120, 40, '#4a3a2e'); rect(84, 96, 92, 52, '#0c0e12'); rect(87, 99, 86, 46, grad(87, 99, 87, 145, [[0, '#4f7fbf'], [1, '#2a3f66']])); glow(130, 122, 90, 'rgba(110,150,255,0.35)'); for (let r = 0; r < 3; r++) { rect(196, 60 + r * 40, 44, 4, '#6e5844'); books(198, 60 + r * 40, 40, 6, r + 4); } pill(40, 170, 26, 30, 4, '#7a5a40'); ctx.fillStyle = '#4f7a3a'; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.ellipse(53 + Math.cos(k * 0.7) * 16, 150 - k * 6, 14, 5, k * 0.7, 0, 7); ctx.fill(); } return [130, 30]; },
  ];
  for (let i = 0; i < 6; i++) cell('room' + i, (i % 4) * 256, i < 4 ? 896 : 1408, 256, 256, (w, h) => {
    const [top, bottom] = roomWall[i];
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, top], [1, bottom]]));
    rect(0, 20, w, 4, 'rgba(255,255,255,0.35)'); rect(0, 24, w, 2, 'rgba(0,0,0,0.14)');
    rect(0, h - 22, w, 22, '#8a7a66'); rect(0, h - 26, w, 4, '#efe9dc');
    const [lx, ly] = ROOMS[i]();
    glow(lx, ly, 170, 'rgba(255,250,236,0.32)');
    const v = ctx.createRadialGradient(lx, ly + 40, 50, lx, ly + 40, 230);
    v?.addColorStop?.(0, 'rgba(0,0,0,0)');
    v?.addColorStop?.(1, 'rgba(0,0,0,0.5)');
    rect(0, 0, w, h, v);
    age(w, h, 0.06);
  });
  for (let i = 0; i < 4; i++) cell('dark' + i, 1024 + i * 256, 896, 256, 256, (w, h) => {
    rect(0, 0, w, h, ['#0b0d10', '#101216', '#0d0f0f', '#0a0c12'][i]);
    rect(0, h - 22, w, 22, '#08090a');
    if (i === 1) { rect(40, 50, 60, 44, '#14171c'); rect(150, 150, 100, 80, '#0c0e10'); }
    if (i === 2) glow(200, 160, 90, 'rgba(70,110,200,0.25)');
    if (i === 3) glow(60, 60, 60, 'rgba(80,90,120,0.2)');
  });

  // ---- Roller shutter laths, 512 x 256, with tags and fly posters. The
  // corrugation is geometry; the card carries paint, rust and graffiti. ----
  // Tags are words sprayed in one go. Each letter is its own skewed,
  // wobbling glyph, its stroke a different weight as the can sped up or
  // slowed: a soft overspray halo, a dark outline, the fill, a thin
  // highlight, and runs where paint pooled under the letters. A throw-up
  // is fat and outlined; a handstyle is a quick single colour line.
  const tag = (word, x0, y0, size, fill, line, lean, throwUp) => {
    let x = x0;
    const glyphs = [...word].map(ch => {
      const s = size * (0.85 + rnd() * 0.35);
      const g = { ch, x, y: y0 + (rnd() - 0.5) * size * 0.22, s, rot: lean + (rnd() - 0.5) * 0.22, sk: -0.2 - rnd() * 0.25, wt: 0.6 + rnd() * 0.8 };
      ctx.font = `bold ${round(s)}px sans-serif`;
      x += (ctx.measureText(ch)?.width ?? s * 0.6) * (throwUp ? 0.74 : 0.86) + (rnd() - 0.5) * s * 0.08;
      return g;
    });
    const draw = (fn) => {
      for (const g of glyphs) {
        ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.rot); ctx.transform(1, 0, g.sk, 1, 0, 0);
        ctx.font = `bold ${round(g.s)}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        fn(g); ctx.restore();
      }
    };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalAlpha = 0.16; ctx.shadowColor = fill; ctx.shadowBlur = size * 0.3;
    draw(g => { ctx.strokeStyle = fill; ctx.lineWidth = size * 0.28 * g.wt; ctx.strokeText(g.ch, 0, 0); });
    ctx.shadowBlur = 0;
    if (throwUp) {
      ctx.globalAlpha = 0.95;
      draw(g => { ctx.strokeStyle = line; ctx.lineWidth = size * 0.16 * g.wt; ctx.strokeText(g.ch, 0, 0); });
      ctx.globalAlpha = 1;
      draw(g => { ctx.fillStyle = fill; ctx.fillText(g.ch, 0, 0); });
      ctx.globalAlpha = 0.5;
      draw(g => { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.strokeText(g.ch, -size * 0.03, -size * 0.03); });
    } else {
      ctx.globalAlpha = 0.95;
      draw(g => { ctx.strokeStyle = fill; ctx.lineWidth = size * 0.07 * g.wt; ctx.strokeText(g.ch, 0, 0); });
    }
    // Runs from under the letters, thin and ending in a bead.
    ctx.globalAlpha = 0.85;
    for (const g of glyphs) for (let k = 0; k < 2; k++) if (rnd() < (throwUp ? 0.55 : 0.35)) {
      const px = g.x + g.s * (0.1 + rnd() * 0.45), py = g.y - g.s * 0.05, len = 5 + rnd() * size * 0.7, r = throwUp ? 1.4 : 0.9;
      rect(px - r * 0.6, py, r * 1.2, len, throwUp ? line : fill); disc(px, py + len, r, throwUp ? line : fill);
    }
    ctx.globalAlpha = 1;
  };
  // Rollered grey buff paint over older tags, its edges feathered where
  // the roller ran dry.
  const buff = (x, y, w, h) => {
    ctx.shadowColor = '#7d8287'; ctx.shadowBlur = 10;
    rect(x, y, w, h, '#7d8287');
    for (let i = 0; i < 18; i++) rect(x + w - 4 + rnd() * 10, y + rnd() * h, 4 + rnd() * 8, 3 + rnd() * 8, '#7d8287');
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.25; for (let yy = y; yy < y + h; yy += 5) rect(x, yy, w, 2, '#6c7176'); ctx.globalAlpha = 1;
  };
  // The left shutter is narrow and shows only the first 190 px of its card.
  const shutterTags = [
    [['ROAM', 12, 150, 50, '#e8e4dc', '#141414', -0.05, true], ['kez', 96, 212, 26, '#1a1a1a', null, 0.08, false]],
    [['DOSE', 210, 160, 74, '#e2345c', '#1b1b1b', 0.04, true], ['vek', 40, 210, 30, '#3fb0ff', null, -0.1, false]],
  ];
  for (let k = 0; k < 2; k++) cell('shutter' + k, k * 512, 1152, 512, 256, (w, h) => {
    rect(0, 0, w, h, k ? '#8b9096' : '#9a9fa3');
    for (let y = 0; y < h; y += 8) { rect(0, y, w, 1, '#6f757b'); rect(0, y + 4, w, 1, '#b2b7ba'); }
    age(w, h, 0.35);
    if (k) buff(40, 60, 150, 80); else buff(70, 24, 110, 70);
    for (const t of shutterTags[k]) tag(...t);
    // Weathering: the laths' ridges and seams show through the paint, sun
    // and rain have faded it, overspray speckles round the letters, and the
    // shutter's own grime has settled back over everything.
    ctx.globalAlpha = 0.45;
    for (let y = 0; y < h; y += 8) { rect(0, y, w, 1, '#5d6268'); rect(0, y + 4, w, 1, '#c4c8cb'); }
    ctx.globalAlpha = 0.22; rect(0, 0, w, h, k ? '#8b9096' : '#9a9fa3');
    for (const [word, x0, y0, size, fill] of shutterTags[k]) {
      ctx.globalAlpha = 0.3;
      for (let i = 0; i < 220; i++) rect(x0 - 12 + rnd() * size * word.length * 0.85, y0 - size * 1.1 + rnd() * size * 1.5, 0.8 + rnd() * 1.4, 0.8 + rnd() * 1.4, fill);
    }
    ctx.globalAlpha = 1;
    age(w, h, 0.3);
    // Road grime splashed up the bottom laths, fading upward.
    ctx.fillStyle = grad(0, h - 46, 0, h, [[0, 'rgba(30,24,18,0)'], [1, 'rgba(30,24,18,0.5)']]);
    ctx.fillRect(0, h - 46, w, 46);
  });
  cell('martHours', 1024, 1152, 192, 64, (w, h) => {
    rect(0, 0, w, h, '#f8f6eb');
    text('Open 24 hours', w / 2, h / 2, 21, '#174133');
  });
  cell('louvre', 1536, 1152, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#4c5a55');
    for (let y = 10; y < h - 10; y += 12) { rect(8, y, w - 16, 7, '#2d3733'); rect(8, y + 7, w - 16, 2, '#7e8d87'); }
    rect(0, 0, 8, h, '#38433f'); rect(w - 8, 0, 8, h, '#38433f');
    age(w, h, 0.35);
  });
  // The menu and its separate hardware share the former 256 px square.
  cell('tvm', 1792, 1152, 256, 184, (w, h) => drawTicketScreen(ctx, 0, 0, w, h));
  cell('tvmKeys', 1792, 1336, 86, 72, (w, h) => drawKeypad(ctx, 0, 0, w, h));
  cell('tvmReader', 1878, 1336, 56, 72, (w, h) => drawReader(ctx, 0, 0, w, h));
  cell('tvmCoins', 1934, 1336, 114, 38, (w, h) => {
    rect(0, 0, w, h, '#252c30');
    text('Coins', w / 2, h / 2, 24, '#eef1f2');
  });
  cell('helpFace', 1934, 1374, 114, 34, (w, h) => {
    rect(0, 0, w, h, '#185640');
    text('Help point', w / 2, h / 2, 18, '#f1f5f2');
  });

  // ---- Stickers and window notices, 128 x 128 each ----
  const stickers = [
    (w, h) => { rect(0, 0, w, h, '#ffffff'); rect(6, 6, w - 12, h - 12, '#1a3e8c'); text('CARD', 64, 40, 22, '#fff'); text('CONTACT', 64, 70, 14, '#fff', 'center', 'normal'); text('LESS', 64, 88, 14, '#fff', 'center', 'normal'); for (let i = 0; i < 3; i++) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(40, 112, 8 + i * 6, -0.7, 0.7); ctx.stroke(); } },
    (w, h) => { rect(0, 0, w, h, '#f7f7f2'); text('OPENING', 64, 14, 13, '#111'); text('HOURS', 64, 28, 13, '#111'); ['MON–FRI', 'SAT', 'SUN'].forEach((d, i) => { text(d, 30, 52 + i * 22, 10, '#333', 'center', 'normal'); text(i < 2 ? '7–23' : '9–22', 96, 52 + i * 22, 11, '#111'); }); },
    (w, h) => { rect(0, 0, w, h, '#fde24f'); rect(10, 30, 50, 34, '#111'); rect(56, 38, 14, 18, '#111'); disc(30, 47, 9, '#fde24f'); text('CCTV', 64, 88, 22, '#111'); text('IN OPERATION', 64, 110, 11, '#111', 'center', 'normal'); },
    (w, h) => { rect(0, 0, w, h, '#ffffff'); ctx.strokeStyle = '#d7261e'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(64, 64, 48, 0, 7); ctx.moveTo(30, 30); ctx.lineTo(98, 98); ctx.stroke(); rect(34, 58, 60, 12, '#222'); rect(88, 58, 8, 12, '#d76f1e'); },
    (w, h) => { rect(0, 0, w, h, '#0b0b0b'); ctx.save(); ctx.shadowColor = '#ff2a40'; ctx.shadowBlur = 14; ctx.strokeStyle = '#ff5a6a'; ctx.lineWidth = 5; ctx.strokeRect(12, 30, 104, 68); text('OPEN', 64, 64, 36, '#ff8a96'); ctx.restore(); },
    (w, h) => { rect(0, 0, w, h, '#e9e9e4'); text('PUSH', 64, 64, 34, '#222'); },
    (w, h) => { rect(0, 0, w, h, '#e9e9e4'); text('PULL', 64, 64, 34, '#222'); },
    (w, h) => { rect(0, 0, w, h, '#2b8a3e'); text('BILL', 64, 36, 22, '#fff'); text('PAY', 64, 62, 22, '#fff'); text('TOP-UP · PARCELS', 64, 98, 10, '#e7ffe9', 'center', 'normal'); },
    (w, h) => {
      // A lottery agent's mark: a gold star on a purple disc.
      rect(0, 0, w, h, '#ffffff'); disc(64, 50, 40, '#5b2a86');
      ctx.fillStyle = '#ffcf1f'; ctx.beginPath();
      for (let k = 0; k < 10; k++) { const a = -PI / 2 + (k * PI) / 5, r = k % 2 ? 12 : 30; ctx.lineTo(64 + r * cos(a), 50 + r * sin(a)); }
      ctx.fill();
      text('LOTTERY', 64, 104, 17, '#5b2a86'); text('TICKETS SOLD HERE', 64, 120, 8, '#333', 'center', 'normal');
    },
  ];
  // Eight along one row; the ninth fills the spare cell at its end.
  stickers.forEach((paint, i) => cell('stk' + i, i < 8 ? i * 128 : 1920, 1664, 128, 128, (w, h) => { paint(w, h); age(w, h, 0.1); }));

  // The doors have individual numbers over the glass. The shared 256 px
  // threshold mosaics carry only the tiled border.
  for (let k = 0; k < 2; k++) cell('mosaic' + k, 1024 + k * 256, 1664, 256, 256, (w, h) => {
    const t = 6;
    for (let y = 0; y < h; y += t) for (let x = 0; x < w; x += t) {
      const edge = min(x, y, w - x - t, h - y - t);
      const band = edge < 18 ? (floor((x + y) / t) % 2 ? '#1d1d1f' : '#efe9da') : edge < 30 ? (k ? '#7a2a22' : '#28466a') : '#e8e1cf';
      const j = 0.9 + rnd() * 0.15;
      ctx.fillStyle = band; ctx.globalAlpha = j; ctx.fillRect(x + 0.5, y + 0.5, t - 1, t - 1); ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'multiply';
    rect(0, 0, w, h, 'rgba(120,110,95,0.35)');
    ctx.globalCompositeOperation = 'source-over';
    for (let x = 0; x < w; x += t) rect(x, 0, 1, h, 'rgba(70,62,52,0.55)');
    for (let y = 0; y < h; y += t) rect(0, y, w, 1, 'rgba(70,62,52,0.55)');
    age(w, h, 0.3);
  });

  // Closed counter stock, with metal shutters, recessed pulls and
  // small numbered keys on the staff side.
  cell('gantry', 1024, 1408, 512, 256, (w, h) => {
    rect(0, 0, w, h, '#1a1d1f');
    rect(4, 0, w - 8, 25, '#343c40');
    glow(256, 6, 218, 'rgba(255,255,255,0.15)');
    for (let i = 0; i < 8; i++) {
      const x = 6 + i % 4 * 126, y = 28 + floor(i / 4) * 113;
      rect(x, y, 122, 109, grad(x, y, x, y + 109, [[0, '#35393a'], [0.27, '#676e70'], [1, '#53595e']]));
      for (let j = 0; j < 96; j += 5) rect(x, y + j, 122, 1, '#252a2d');
      rect(x + 41, y + 98, 40, 5, '#202224');
      rect(x + 41, y + 103, 40, 1, '#8c9495');
      rect(x + 6, y + 96, 13, 10, '#e3dfd6');
      text(String(i + 1), x + 12, y + 101, 9, '#2c3436');
      disc(x + 108, y + 101, 3, '#999c99'); disc(x + 108, y + 101, 1.5, '#111618');
    }
  });
  // The machine identifies the service on its own idle display.
  // Use the former advertising space for delivery notes on stock cases.
  ['Dry goods', 'Biscuits', 'Groceries'].forEach((name, k) => {
    cell('outer' + k, 1536 + 160 * k, 1408, 144, 88, (w, h) => {
      rect(0, 0, w, h, '#e9e6d9');
      text('HM 45', 8, 16, 15, '#323333', 'left');
      text('Box ' + (k + 3), 135, 16, 12, '#4e5050', 'right');
      text(name, 8, 36, 13, '#353737', 'left', 'normal');
      for (let x = 8; x < 132; x += 3 + (x * 7 + k) % 5) rect(x, 50, 1 + x % 3, 24, '#353737');
    });
  });

  // ---- Carton fronts, sixteen 64 x 96 designs: a brand band, the product
  // picture, the name and the small print. ----
  const brands = ['OATS', 'CRISP', 'TEA', 'RICE', 'CORN', 'BRAN', 'SOAP', 'MILK', 'PASTA', 'COCOA', 'FLAKE', 'BEANS', 'SUGAR', 'SALT', 'WAFER', 'TABS'];
  const inks = ['#c8102e', '#0a3d91', '#f2b705', '#1e7b34', '#e86a10', '#6b2c91', '#f3efe6', '#1b1b1b', '#8a5a2b', '#0f8fb3', '#d6336c', '#7cb518'];
  cell('packs', 0, 1792, 1024, 96, () => {
    for (let k = 0; k < 16; k++) {
      const x = k * 64, c = inks[k % 12], c2 = inks[(k * 5 + 3) % 12];
      rect(x, 0, 64, 96, c);
      rect(x, 0, 64, 18, c2);
      text(brands[k], x + 32, 9, 11, c2 === '#f3efe6' || c2 === '#f2b705' ? '#1b1b1b' : '#ffffff');
      if (k % 3 === 0) { disc(x + 32, 50, 17, '#f3efe6'); disc(x + 32, 50, 12, c2); }
      else if (k % 3 === 1) { pill(x + 10, 30, 44, 34, 8, '#f3efe6'); for (let i = 0; i < 5; i++) disc(x + 18 + i * 7, 47 + (i % 2) * 5, 4, c2); }
      else { rect(x + 8, 28, 48, 38, 'rgba(255,255,255,0.85)'); rect(x + 14, 40, 36, 16, c2); }
      text(brands[(k + 7) % 16].toLowerCase(), x + 32, 76, 10, c === '#f3efe6' ? '#333' : '#fff', 'center', 'normal');
      rect(x + 6, 86, 52, 3, 'rgba(255,255,255,0.6)');
      ctx.fillStyle = grad(x, 0, x + 64, 0, [[0, 'rgba(0,0,0,0.25)'], [0.35, 'rgba(255,255,255,0.08)'], [1, 'rgba(0,0,0,0.2)']]);
      ctx.fillRect(x, 0, 64, 96);
    }
  });
  // ---- Furniture standing part way into a room, 256 x 128 per design on
  // a clear ground: the interior shader cuts them out by alpha. ----
  cell('furn', 0, 1888, 1024, 128, () => {
    const at = k => k * 256;
    // A sofa seen from behind, a standard lamp beside it.
    pill(at(0) + 40, 64, 150, 64, 12, '#5d4636'); pill(at(0) + 30, 52, 24, 76, 8, '#4f3b2d'); pill(at(0) + 176, 52, 24, 76, 8, '#4f3b2d');
    rect(at(0) + 222, 20, 4, 108, '#2a2420'); pill(at(0) + 206, 6, 36, 22, 4, '#d9c8a6');
    // A dining table with two chair backs and a vase.
    rect(at(1) + 50, 74, 160, 8, '#6e5236'); rect(at(1) + 58, 82, 6, 46, '#5a4430'); rect(at(1) + 196, 82, 6, 46, '#5a4430');
    for (const x of [70, 150]) { rect(at(1) + x, 52, 34, 6, '#4a3626'); rect(at(1) + x, 52, 5, 76, '#4a3626'); rect(at(1) + x + 29, 52, 5, 76, '#4a3626'); rect(at(1) + x + 4, 66, 26, 4, '#4a3626'); }
    pill(at(1) + 122, 54, 14, 20, 5, '#6f8fa6'); disc(at(1) + 129, 50, 7, '#c96a5a');
    // An armchair, a side table with a lamp and a pot plant.
    pill(at(2) + 40, 60, 90, 68, 14, '#3f5a6b'); pill(at(2) + 30, 78, 22, 50, 8, '#344c5b'); pill(at(2) + 120, 78, 22, 50, 8, '#344c5b');
    rect(at(2) + 160, 84, 40, 6, '#5a4430'); rect(at(2) + 176, 90, 6, 38, '#5a4430'); rect(at(2) + 174, 62, 4, 22, '#333'); pill(at(2) + 162, 44, 30, 20, 4, '#e8d8b8');
    pill(at(2) + 214, 100, 22, 28, 4, '#8a5a40'); for (let i = 0; i < 7; i++) { ctx.fillStyle = '#4a7434'; ctx.beginPath(); ctx.ellipse(at(2) + 225 + Math.cos(i) * 10, 92 - i * 7, 10, 4, i * 0.8, 0, 7); ctx.fill(); }
    // A desk chair and a low bookcase.
    rect(at(3) + 30, 40, 100, 88, '#5a4434'); for (let r = 0; r < 3; r++) { rect(at(3) + 34, 66 + r * 28, 92, 3, '#3a2b20'); books(at(3) + 36, 66 + r * 28, 88, 12, r * 5); }
    pill(at(3) + 160, 50, 46, 50, 10, '#26292c'); rect(at(3) + 181, 100, 5, 18, '#26292c'); rect(at(3) + 160, 118, 46, 5, '#26292c');
  });
  // The narrow cases carry the line strip, with the ferry transfer
  // at this stop and both directions in journey order.
  cell('netmap', 512, 1408, 512, 256, (w, h) => {
    rect(0, 0, w, h, '#f6f5f0'); rect(0, 0, w, 44, '#1d2b3a');
    text('03    NIGHT LINE', 20, 23, 22, '#ffffff', 'left');
    text('TIDEWAY TRAMS', w - 20, 23, 16, '#ffcf7a', 'right');
    const x = i => 50 + i * (w - 100) / (stops.length - 1);
    const current = stops.indexOf('Pier 06'), line = '#b33f66';
    text('B   ←', 40, 70, 17, '#1d2b3a'); text('→   A', w - 40, 70, 17, '#1d2b3a');
    rect(x(current) - 3, 126, 6, 58, '#1d5fa8');
    rect(x(0), 120, w - 100, 12, line);
    stops.forEach((place, i) => {
      const here = i === current;
      disc(x(i), 126, here ? 15 : 10, '#1d2b3a'); disc(x(i), 126, here ? 10 : 6, '#ffffff');
      text(place, x(i), i % 2 ? 159 : 95, 16, '#1d2b3a');
    });
    rect(x(current) - 74, 181, 148, 28, '#1d5fa8');
    text('Ferry terminal', x(current), 195, 16, '#fff');
    text('You are here', x(current), 226, 14, '#1d2b3a');
    age(w, h, 0.12);
  });
  cell('fares', 1536, 1664, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#f7f6f0'); rect(0, 0, w, 40, '#ffb02e'); text('FARES', 128, 21, 22, '#1d2b3a');
    tramFares.forEach(([name, price, note], i) => {
      const y = 64 + 51 * i;
      text(name, 18, y, 18, '#1d2b3a', 'left');
      text(price, w - 18, y, 18, '#1d2b3a', 'right');
      text(note, 18, y + 18, 13, '#444e56', 'left', 'normal');
      rect(14, y + 30, w - 28, 1, '#c9c9c4');
    });
    age(w, h, 0.1);
  });
  // ---- Card validator screen ----
  cell('validator', 1792, 1664, 128, 128, (w, h) => {
    rect(0, 0, w, h, '#0d1a26'); rect(10, 10, w - 20, 58, grad(0, 10, 0, 68, [[0, '#2f6db3'], [1, '#173a66']]));
    text('TOUCH IN', 64, 30, 15, '#ffffff'); text('card · phone', 64, 52, 11, '#cfe2f5', 'center', 'normal');
    ctx.strokeStyle = '#ffcf1f'; ctx.lineWidth = 4;
    for (let r = 10; r <= 34; r += 12) { ctx.beginPath(); ctx.arc(64, 112, r, -2.4, -0.7); ctx.stroke(); }
  });
  // ---- The concourse seen through the hall's street windows ----
  // Every window samples this lining at a different offset. A sign or
  // departure display here would promise the same service behind each
  // pane. Use laminate and the oak slats under a stainless cap.
  cell('hallBack', 1024, 1920, 512, 128, (w, h) => {
    const Y = m => h - m * 27.8;
    rect(0, 0, w, Y(2.43), grad(0, 0, 0, Y(2.43), [[0, '#f1e6d2'], [0.35, '#d9d3c7'], [1, '#cfcac0']]));
    rect(0, Y(2.4), w, h - Y(2.4), '#8a9096');
    for (let x = 0; x < w; x += 123) rect(x, Y(2.4), 2, h - Y(2.4), '#4b5055');
    rect(0, Y(2.43), w, 2, '#e8ecee'); rect(0, h - 3, w, 3, '#c3c8cb');
    rect(20, Y(2.4), 170, Y(0.1) - Y(2.4), '#d8c39a');
    for (let x = 22; x < 190; x += 5) rect(x, Y(2.4), 2, Y(0.1) - Y(2.4), '#6d6a64');
    age(w, h, 0.08);
  });
  // Litter prints (stopFurniture litter): a sodden free newspaper opened
  // to an inside spread, a crisp packet and a takeaway coffee cup unrolled.
  cell('news', 1792, 1792, 128, 64, (w, h) => {
    rect(0, 0, w, h, '#7a7871');
    for (const p of [0, 64]) {
      rect(p + 4, 4, 56, 9, '#232323'); rect(p + 4, 15, 40, 2, '#555');
      rect(p + (p ? 30 : 6), 20, 26, 18, p ? '#6d7a86' : '#8a6a58');
      for (let c = 0; c < 3; c++) for (let l = 0; l < 13; l++) {
        const x0 = p + 4 + c * 19, y0 = 20 + l * 3.1;
        if (x0 + 17 > p + (p ? 30 : 6) && x0 < p + (p ? 56 : 32) && y0 < 39) continue;
        rect(x0, y0, 15 + rnd() * 2, 1, '#6a6862');
      }
    }
    rect(63, 0, 2, h, 'rgba(60,55,48,0.4)');
    // Soaked through: grey blotches and the ink of the far side showing.
    for (let i = 0; i < 22; i++) glow(rnd() * w, rnd() * h, 8 + rnd() * 18, 'rgba(52,54,54,0.45)');
    age(w, h, 0.35);
  });
  // A made-up brand: 'Saltmarsh' in a cream script band over sage foil,
  // a heap of crisps drawn below, the flavour in small type.
  cell('crisps', 1920, 1792, 64, 64, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, w, h, [[0, '#7d9a72'], [0.5, '#5d7a55'], [1, '#41583c']]));
    rect(0, 0, w, 6, '#b9bdb4'); rect(0, h - 6, w, 6, '#b9bdb4');
    for (let x = 0; x < w; x += 3) { rect(x, 0, 1, 6, '#80857c'); rect(x, h - 6, 1, 6, '#80857c'); }
    ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.moveTo(0, 14); ctx.quadraticCurveTo(32, 8, 64, 16); ctx.lineTo(64, 28); ctx.quadraticCurveTo(32, 22, 0, 27); ctx.fill();
    text('Saltmarsh', 32, 19, 10, '#3c4f37', 'center', 'italic bold', 'serif');
    for (let i = 0; i < 7; i++) { ctx.fillStyle = ['#d9a441', '#e6b956', '#c98f33'][i % 3]; ctx.beginPath(); ctx.ellipse(18 + (i % 4) * 9, 38 + floor(i / 4) * 6, 6, 3.5, i * 0.7, 0, 7); ctx.fill(); }
    text('sea salt & cider', 32, 54, 7, '#f4f0e4', 'center', 'normal');
    age(w, h, 0.15);
  });
  cell('cup', 1984, 1792, 64, 64, (w, h) => {
    rect(0, 0, w, h, '#ece8de');
    rect(0, 24, w, 20, '#5a4a3c');
    for (let x = 4; x < w; x += 16) { ctx.strokeStyle = '#ece8de'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, 40); ctx.quadraticCurveTo(x + 3, 34, x, 28); ctx.stroke(); }
    rect(0, 0, w, 3, '#d8d2c4');
    age(w, h, 0.2);
  });
  // Concourse furniture seen through the hall windows, four 256 x 120 cut-
  // outs, each spanning a room's width and 2 m high (about 60 px a metre):
  // seating, ticket machines, a departures totem and a coffee kiosk.
  cell('hallFurn', 1024, 520, 1024, 120, () => {
    const Y = m => 120 - m * 60, dark = '#20262c', edge = '#59626a';
    const bench = (x0, x1) => {
      rect(x0, Y(0.47), x1 - x0, 3, edge); rect(x0, Y(0.44), x1 - x0, 2, dark);
      rect(x0 + 2, Y(0.86), x1 - x0 - 4, Y(0.52) - Y(0.86), dark);
      for (let x = x0 + 6; x < x1 - 4; x += 30) rect(x, Y(0.44), 3, Y(0) - Y(0.44), dark);
    };
    const tvm = (x0) => {
      rect(x0, Y(1.75), 38, Y(0) - Y(1.75), dark); rect(x0, Y(1.75), 38, 3, edge);
      rect(x0 + 6, Y(1.48), 26, 18, '#8fc4ff'); rect(x0 + 8, Y(1.48) + 2, 22, 4, '#e6f2ff');
      rect(x0 + 12, Y(1.0), 14, 6, '#0b0d0f'); rect(x0, Y(1.85), 38, Y(1.75) - Y(1.85), '#ffb02e');
    };
    const totem = (x0, w, h, face) => { rect(x0, Y(h), w, Y(0) - Y(h), dark); rect(x0 + 3, Y(h) + 4, w - 6, 18, face); };
    bench(30, 140); rect(150, Y(0.9), 20, Y(0) - Y(0.9), '#15191c'); rect(150, Y(0.9), 20, 3, '#b8913e'); tvm(192);
    tvm(256 + 40); tvm(256 + 88); totem(256 + 180, 22, 2.0, '#ffd200');
    totem(512 + 30, 46, 1.9, '#0b0c0d');
    for (let r = 0; r < 5; r++) rect(512 + 35, Y(1.85) + 4 + r * 5, 22 + (r * 7) % 14, 2, '#ffb02e');
    bench(512 + 110, 512 + 230);
    rect(768 + 30, Y(1.05), 180, Y(0) - Y(1.05), dark); rect(768 + 26, Y(1.08), 188, 4, edge);
    rect(768 + 40, Y(2.0), 160, Y(1.4) - Y(2.0), '#2a2420'); rect(768 + 48, Y(1.9), 144, 22, '#ffd9a0');
    rect(768 + 150, Y(1.35), 24, Y(1.08) - Y(1.35), '#3a3f44');
    for (const x of [768 + 222, 768 + 240]) { rect(x - 7, Y(0.75), 14, 3, edge); rect(x - 1, Y(0.75), 2, Y(0) - Y(0.75), dark); }
  });

  return { canvas, cells, size: [W, H] };
}

// Bottles and cans share the paper atlas. Recover the height down a
// wrap from its UV, leaving the shelf tickets between the two rows dry.
// This is the inverse of place() below, including its one-texel inset.
function chillerFinish(material, atlas) {
  const [W, H] = atlas.size, [u, v, w, h] = atlas.cells.fridge;
  const [, top, , height] = drinkCrop(0);
  const row = (drinkCrop(4)[1] - top) / height;
  const bounds = new THREE.Vector4(
    (u + 1) / W, 1 - (v + 1 + top * (h - 2)) / H,
    W / (w - 2), -H / (height * (h - 2)));
  material.onBeforeCompile = sh => {
    sh.uniforms.uDrinkBounds = { value: bounds };
    sh.uniforms.uDrinkRow = { value: row };
    sh.fragmentShader = `uniform vec4 uDrinkBounds;
      uniform float uDrinkRow;
      ` + sh.fragmentShader.replace('#include <roughnessmap_fragment>', /* glsl */`
        #include <roughnessmap_fragment>
        #ifdef USE_MAP
          vec2 drink = (vMapUv - uDrinkBounds.xy) * uDrinkBounds.zw;
          float lower = step(0.5 * (uDrinkRow + 1.0), drink.y);
          float drop = drink.y - lower * uDrinkRow;
          if (uUnifyMode < 1.5 && abs(drink.x - 0.5) < 0.5 && abs(drop - 0.5) < 0.51) {
            // The common roughness remap and specular AA still run.
            // PET shoulders are glossier than the shrink sleeve or cap.
            float sleeve = smoothstep(0.35, 0.40, drop) * (1.0 - smoothstep(0.75, 0.80, drop));
            float bottle = mix(0.30, mix(0.04, 0.18, sleeve), smoothstep(0.05, 0.09, drop));
            float can = lower * step(0.5, drink.x);
            roughnessFactor = mix(bottle, 0.09, can);
          }
        #endif`);
  };
  material.customProgramCacheKey = () => 'tideway-street-stock';
}

function atlasLayer(level, atlas, name, lit) {
  const pieces = [];
  const [W, H] = atlas.size;
  // Map a plane (with uvs 0..1) onto a card. `tone` scales the card's albedo
  // and glow: a number for a dim office, a colour for lamp temperature.
  const place = (id, g, crop, tone) => {
    const [u, v, a, b] = atlas.cells[id];
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const s = crop[0] + uv.getX(i) * crop[2], t = crop[1] + (1 - uv.getY(i)) * crop[3];
      uv.setXY(i, (u + 1 + s * (a - 2)) / W, 1 - (v + 1 + t * (b - 2)) / H);
    }
    const c = tone?.isColor ? tone : new THREE.Color(tone, tone, tone);
    const col = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    pieces.push(g.index ? g.toNonIndexed() : g);
  };
  const add = (id, x, y, z, w, h, yaw = north, crop = [0, 0, 1, 1], tone = 1) =>
    place(id, new THREE.PlaneGeometry(w, h).rotateY(yaw).translate(x, y, z), crop, tone);
  // Any surface with 0..1 uvs, already in world space.
  add.shape = (id, g, crop = [0, 0, 1, 1], tone = 1) => place(id, g, crop, tone);
  add.finish = map => {
    if (!pieces.length) return;
    const material = new THREE.MeshStandardMaterial({ name, map, roughness: lit ? 0.4 : 0.8, metalness: 0, vertexColors: true,
      ...(lit ? { emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1.15 } : {}) });
    if (lit) {
      // Use the same printed area and card tint for the light cast by the
      // sign as for the visible face. Most of the LED panel is unlit.
      material.userData.sampleEmission = true;
      material.userData.emissiveVertexColors = true;
      material.onBeforeCompile = sh => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
      };
    } else chillerFinish(material, atlas);
    // Printed cards keep a little weathering; backlit ones stay clean.
    level.mats.applyUnify(material, { grime: lit ? 0 : 0.1, wet: lit ? 0 : 0.4, rmin: 0.3, sat: 1, contact: 0, streaks: 0 });
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = !lit;
    if (!lit) prepareRigid(mesh);
    level.group.add(mesh);
  };
  return add;
}

// Rooms behind the upper windows by interior mapping. Each window is one
// quad; its fragments cast the view ray into a box room behind the glass
// and shade whichever face it meets: the back wall from the atlas, a
// ceiling that brightens toward the lamp, the floor and side walls, a
// furniture cut-out part way in and the curtains or blind at the glass.
const ROOM_VERT = /* glsl */`
attribute vec3 roomPos; attribute vec2 roomRight; attribute vec3 roomSize; attribute vec4 roomWin;
attribute vec4 roomBack; attribute vec4 roomFurn; attribute vec4 roomTone; attribute vec4 roomCloth;
varying vec3 vRoomPos; varying vec3 vRoomWorld; varying vec2 vRoomRight; varying vec3 vRoomSize; varying vec4 vRoomWin;
varying vec4 vRoomBack; varying vec4 vRoomFurn; varying vec4 vRoomTone; varying vec4 vRoomCloth;`;
const ROOM_VERT_MAIN = /* glsl */`
vRoomPos = roomPos; vRoomRight = roomRight; vRoomSize = roomSize; vRoomWin = roomWin;
vRoomBack = roomBack; vRoomFurn = roomFurn; vRoomTone = roomTone; vRoomCloth = roomCloth;
vRoomWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const ROOM_FRAG = /* glsl */`
uniform sampler2D uAtlas; uniform vec2 uAtlasSize;
varying vec3 vRoomPos; varying vec3 vRoomWorld; varying vec2 vRoomRight; varying vec3 vRoomSize; varying vec4 vRoomWin;
varying vec4 vRoomBack; varying vec4 vRoomFurn; varying vec4 vRoomTone; varying vec4 vRoomCloth;
// Sample an atlas cell (x, y, w, h in uv) at a mip level that follows the
// footprint of one pixel carried to distance t behind the glass.
vec4 roomCell(vec4 cell, vec2 uv, float metres, float px, float stretch) {
  float texels = cell.z * uAtlasSize.x / metres;
  return textureLod(uAtlas, cell.xy + clamp(uv, .002, .998) * cell.zw, max(0., log2(max(px * stretch * texels, 1e-4))));
}`;
const ROOM_FRAG_MAIN = /* glsl */`
{
  vec3 V = normalize(vRoomWorld - cameraPosition);
  vec2 inward = vec2(vRoomRight.y, -vRoomRight.x);
  vec3 dir = vec3(dot(V.xz, vRoomRight), V.y, max(dot(V.xz, inward), .02));
  dir.x = abs(dir.x) < 1e-4 ? 1e-4 : dir.x;
  dir.y = abs(dir.y) < 1e-4 ? 1e-4 : dir.y;
  vec3 p = vRoomPos;
  float W2 = vRoomSize.x * .5, H = vRoomSize.y, D = vRoomSize.z;
  float px = max(length(dFdx(vRoomPos)), length(dFdy(vRoomPos)));
  float L = max(distance(cameraPosition, vRoomWorld), .1);
  vec3 lim = vec3(dir.x > 0. ? W2 : -W2, dir.y > 0. ? H : 0., D);
  vec3 tt = (lim - p) / dir;
  float t = min(min(tt.x, tt.y), tt.z);
  vec3 h = p + dir * t;
  float on = step(.001, vRoomTone.a);
  vec3 tone = vRoomTone.rgb;
  vec3 lamp = vec3(vRoomWin.w, H - .08, D * .45);
  vec3 dl = h - lamp;
  float pool = 1. / (1. + dot(dl, dl) * .45);
  float stretch = (L + t) / L;
  vec3 back = roomCell(vRoomBack, vec2((h.x + W2) / vRoomSize.x, h.y / H), vRoomSize.x, px, stretch).rgb;
  // The side walls take the back wall's paint from just under its cornice.
  vec3 paint = textureLod(uAtlas, vRoomBack.xy + vec2(.06, .82) * vRoomBack.zw, 3.5).rgb;
  vec3 lit;
  bool hall = vRoomTone.a > 1.5;
  if (hall) {
    // Station concourse: LED battens in rows 1.6 m apart running away from
    // the glass, a grey soffit, terrazzo mirroring the battens, laminate
    // lining and two rows of columns. Light falls off between the rows,
    // toward the side walls and into the depth.
    float rowX = abs(fract((h.x - vRoomWin.w) / 1.6) - .5) * 1.6;
    float drop = H - h.y;
    float rowLight = 1. / (1. + (rowX * rowX + drop * drop * .35) * .9);
    float fall = (.5 + .5 * smoothstep(0., 1.4, W2 - abs(h.x))) * mix(1., .72, h.z / D);
    if (t == tt.z) lit = back * (.5 + .75 * rowLight) * fall;
    else if (t == tt.y && dir.y > 0.) {
      float batten = (1. - smoothstep(.035, .055, rowX)) * step(.1, fract(h.z / 2.4 + .05));
      lit = vec3(.16, .17, .18) * (.55 + .9 * rowLight) * fall + vec3(3.4, 3.5, 3.6) * batten;
    } else if (t == tt.y) {
      float chip = fract(sin(dot(floor(h.xz * 30.), vec2(12.9898, 78.233))) * 43758.5453);
      lit = vec3(.31, .31, .3) * (.88 + .24 * chip) * (.45 + .8 * rowLight) * fall;
      vec2 m = h.xz + dir.xz * (H / max(-dir.y, .02));
      float mrow = abs(fract((m.x - vRoomWin.w) / 1.6) - .5) * 1.6;
      float mirror = (1. - smoothstep(.05, .22, mrow)) * step(.1, fract(m.y / 2.4 + .05)) * step(m.y, D);
      lit += vec3(.9, .95, 1.) * mirror * (.1 + .6 * pow(1. - abs(dir.y), 5.));
    } else {
      float seam = 1. - .5 * (1. - smoothstep(.003, .008, abs(fract(h.z / 1.2 + .5) - .5) * 1.2));
      lit = (h.y < 2.4 ? vec3(.34, .36, .38) * seam : paint * .85) * (.45 + .7 * rowLight) * mix(1., .72, h.z / D);
    }
    // Columns: navy casings on stainless kick plates.
    for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) {
      vec2 c = vec2(vRoomWin.w + (float(j) - .5) * 3., i == 0 ? 3.4 : 7.8);
      vec2 t1 = (c - .24 - p.xz) / dir.xz, t2 = (c + .24 - p.xz) / dir.xz;
      vec2 tn = min(t1, t2), tx = max(t1, t2);
      float a = max(tn.x, tn.y), b = min(tx.x, tx.y);
      vec3 hc = p + dir * a;
      if (a < b && a > 0. && a < t && hc.y > 0. && hc.y < H) {
        float face = tn.x > tn.y ? .55 : 1.;
        lit = hc.y < .15 ? vec3(.5, .52, .54) * face : vec3(.07, .1, .15) * face * (.6 + .5 * smoothstep(1., 4., hc.y));
        t = a;
      }
    }
  } else if (t == tt.z) lit = back * 1.1;
  else if (t == tt.y && dir.y > 0.) {
    // Ceiling: brightest round the fitting, falling to 0.4 at the window.
    lit = vec3(.85) * mix(.4, .9, h.z / D) * (.7 + .5 * pool);
    lit += vec3(2.4) * (1. - smoothstep(.07, .1, length(dl.xz)));
  } else if (t == tt.y) {
    lit = vec3(.102, .067, .044) * (.6 + 1.1 * pool) * (.85 + .3 * fract(h.z / .14 + h.x * .01));
  } else lit = paint * mix(.45, .9, h.z / D) * (.65 + .45 * pool);
  // Furniture stands 1.6 m in, cut out by the atlas alpha; in the
  // concourse it stands 5 m in between the columns and is 2 m high.
  if (vRoomFurn.z > 0.) {
    float fz = hall ? 5. : 1.6, fh = hall ? 2. : 1.35;
    float tf = (fz - p.z) / dir.z;
    vec3 hf = p + dir * tf;
    vec2 fuv = vec2((hf.x + W2) / vRoomSize.x, hf.y / fh);
    if (tf < t && fuv.x > 0. && fuv.x < 1. && fuv.y > 0. && fuv.y < 1.) {
      vec4 f = roomCell(vRoomFurn, fuv, vRoomSize.x, px, (L + tf) / L);
      if (f.a > .5) lit = f.rgb * (hall ? .8 : .6 + .5 * pool);
    }
  }
  vec3 col = on > .5 ? lit * tone : vec3(.0033, .004, .0052) * (1. + 2. * paint) + lit * .01;
  // Window dressing just inside the glass: curtains, a roller or venetian
  // blind, or a net across the lower sash.
  float code = vRoomCloth.a;
  if (code != 0.) {
    vec3 hc = p + dir * (.07 - p.z) / dir.z;
    float w2 = vRoomWin.x * .5, rise = (hc.y - vRoomWin.y) / max(vRoomWin.z - vRoomWin.y, .1);
    float cover = 0., shade = 1.;
    if (code > 0. && code < 1.) {
      cover = step(w2 - code * vRoomWin.x, abs(hc.x));
      shade = .62 + .38 * (.5 + .5 * sin(hc.x * 57.));
    } else if (code < 0. && code > -1.) {
      cover = step(1. + code, rise);
      shade = .85 + .15 * smoothstep(1. + code, 1., rise);
    } else if (code < -1.) {
      cover = 1.;
      shade = .35 + .65 * smoothstep(.2, .7, fract(hc.y / .045));
    } else {
      cover = max(step(rise, .5) * .75, step(w2 * .8, abs(hc.x)));
      shade = .8 + .2 * sin(hc.x * 80.);
    }
    vec3 cloth = vRoomCloth.rgb * shade * (on > .5 ? tone * (.55 + .3 * pool) : vec3(.05));
    col = mix(col, cloth, cover);
  }
  // A dark room shows mostly the sky in its glass.
  float fres = .04 + .96 * pow(1. - dir.z, 5.);
  col += (1. - on) * fres * vec3(.05, .065, .09);
  diffuseColor.rgb = col;
}`;
function roomLayer(level, atlas) {
  const pieces = [];
  const [AW, AH] = atlas.size;
  const cell = (id, crop = [0, 0, 1, 1]) => {
    const [u, v, a, b] = atlas.cells[id];
    return [(u + 1 + crop[0] * (a - 2)) / AW, 1 - (v + 1 + (crop[1] + crop[3]) * (b - 2)) / AH, (crop[2] * (a - 2)) / AW, (crop[3] * (b - 2)) / AH];
  };
  // One window: W wall space, opening x +- w/2 from y0 to y1 at depth z,
  // the room floor at floorY, size [width, height, depth], back wall cell,
  // furniture design (or -1), lamp tone (null when dark) and dressing. A
  // hall room is the station concourse: rows of battens, columns at lampX,
  // and furniture from the hallFurn cell.
  const add = (W, { x, y0, y1, w, z = -0.3, floorY, size, back, crop, furn = -1, tone = null, cloth = null, dress = 0, lampX = 0, hall = false }) => {
    const g = new THREE.PlaneGeometry(w, y1 - y0).translate(x, (y0 + y1) / 2, z).applyMatrix4(W.m);
    const n = g.attributes.position.count, attr = (k, size, f) => {
      const a = new Float32Array(n * size);
      for (let i = 0; i < n; i++) a.set(f(i), i * size);
      g.setAttribute(k, new THREE.BufferAttribute(a, size));
    };
    const local = new THREE.Vector3(), inv = W.m.clone().invert();
    const right = new THREE.Vector3(1, 0, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(W.m));
    attr('roomPos', 3, i => { local.fromBufferAttribute(g.attributes.position, i).applyMatrix4(inv); return [local.x - x, local.y - floorY, 0]; });
    attr('roomRight', 2, () => [right.x, right.z]);
    attr('roomSize', 3, () => size);
    attr('roomWin', 4, () => [w, y0 - floorY, y1 - floorY, lampX]);
    attr('roomBack', 4, () => cell(back, crop));
    attr('roomFurn', 4, () => typeof furn === 'string' ? cell(furn)
      : furn >= 0 ? cell(hall ? 'hallFurn' : 'furn', [furn / 4, 0, 0.25, 1]) : [0, 0, 0, 0]);
    attr('roomTone', 4, () => tone ? [tone.r, tone.g, tone.b, hall ? 2 : 1] : [0, 0, 0, 0]);
    attr('roomCloth', 4, () => cloth ? [cloth.r, cloth.g, cloth.b, dress] : [0, 0, 0, 0]);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    pieces.push(g.toNonIndexed());
  };
  add.finish = map => {
    if (!pieces.length) return;
    const material = new THREE.MeshBasicMaterial({ name: 'tideway-street-rooms' });
    material.onBeforeCompile = sh => {
      sh.uniforms.uAtlas = { value: map };
      sh.uniforms.uAtlasSize = { value: new THREE.Vector2(AW, AH) };
      sh.vertexShader = ROOM_VERT + '\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + ROOM_VERT_MAIN);
      sh.fragmentShader = ROOM_FRAG + '\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + ROOM_FRAG_MAIN);
    };
    material.customProgramCacheKey = () => 'tideway-street-rooms';
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
    mesh.name = 'tideway-street-rooms';
    mesh.matrixAutoUpdate = false;
    level.group.add(mesh);
  };
  return add;
}

// The lit and printed street cards, shared with the streetcars' displays.
export function streetLayers(level) {
  const atlas = streetAtlas();
  const lit = atlasLayer(level, atlas, 'tideway-street-lit', true);
  const print = atlasLayer(level, atlas, 'tideway-street-print', false);
  const rooms = roomLayer(level, atlas);
  const finish = () => {
    const map = new THREE.CanvasTexture(atlas.canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    lit.finish(map);
    print.finish(map);
    rooms.finish(map);
  };
  return { lit, print, rooms, finish };
}

// ---------------------------------------------------------------------------
// Local wall space: x runs to the right as seen from the street, y up and
// z out of the wall face. Facade parts are authored here once and placed on
// the street front and on both end terraces.
function wallSpace(d, ox, oz, yaw) {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(ox, 0, oz);
  const v = new THREE.Vector3();
  const at = (x, y, z) => v.set(x, y, z).applyMatrix4(m).toArray();
  const W = {
    yaw, at, m,
    add: (g, color, kind) => d.add(g.applyMatrix4(m), color, kind),
    box: (x, y, z, w, h, dep, color, kind, r = 0, ry = 0, rx = 0, rz = 0) => { const p = at(x, y, z); return d.box(p[0], p[1], p[2], w, h, dep, color, kind, r, yaw + ry, rx, rz); },
    rod: (a, b, r, color, kind, seg, r2) => d.rod(at(...a), at(...b), r, color, kind, seg, r2),
    pipe: (pts, r, color, kind, radial, steps) => d.pipe(pts.map(p => at(...p)), r, color, kind, radial, steps),
    // A moulding run along a plan path [[x, z], ...] with its profile
    // measured out from the path and up from height y.
    run: (profile, path, y, color, kind, caps = true) =>
      W.add(sweep(profile, path.map(([x, z]) => [x, -z]), false, caps).rotateX(-PI / 2).translate(0, y, 0), color, kind),
    // A moulding round a rectangle in the wall plane, standing out from z.
    frame: (profile, cx, cy, w, h, z, color, kind) => W.add(sweep(profile, rect(w, h, cx, cy), true).translate(0, 0, z), color, kind),
    // A straight moulded bar between two points in the wall plane.
    bar: (profile, a, b, z, color, kind, caps = true) => W.add(sweep(profile, [a, b], false, caps).translate(0, 0, z), color, kind),
    block: (pts, z, dep, c, color, kind) => W.add(block(pts, dep, c).translate(0, 0, z), color, kind),
    turn: (profile, x, y, z, color, kind, segs = 16, opts) => W.add(lathe(profile, segs, opts).translate(x, y, z), color, kind),
    // Atlas card in wall space.
    card: (layer, id, x, y, z, w, h, crop, tone) => { const p = at(x, y, z); layer(id, p[0], p[1], p[2], w, h, yaw, crop, tone); },
  };
  return W;
}

// Side outline of a scroll console: a large volute under the top block, an
// S-curve waist close to the wall and a smaller volute bulging at the foot.
function consoleShape(H, D) {
  const s = new THREE.Shape();
  const r1 = D * 0.36, c1 = [D - r1, H - r1 - H * 0.04];
  const r2 = D * 0.22, c2 = [D * 0.42, r2 + H * 0.03];
  s.moveTo(0, 0);
  s.lineTo(0, H);
  s.lineTo(D, H);
  s.lineTo(D, c1[1]);
  s.absarc(c1[0], c1[1], r1, 0, -PI / 2, true);
  s.bezierCurveTo(c1[0] - D * 0.35, c1[1] - r1, D * 0.2, H * 0.64, D * 0.2, H * 0.48);
  s.bezierCurveTo(D * 0.2, H * 0.3, c2[0] + r2, c2[1] + H * 0.14, c2[0] + r2, c2[1]);
  s.absarc(c2[0], c2[1], r2, 0, -PI / 2, true);
  s.lineTo(D * 0.1, c2[1] - r2);
  s.lineTo(0, 0);
  return { s, c1, r1, c2, r2 };
}
// A console of height H standing out D from the wall and Wd wide, foot at
// the origin, centred on x = 0 and facing +z.
function consoleGeo(H, D, Wd, segs = 5) {
  const { s } = consoleShape(H, D);
  const b = min(0.008, Wd * 0.08);
  const g = new THREE.ExtrudeGeometry(s, { depth: Wd - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.8,
    bevelOffset: -b * 0.8, bevelSegments: 1, curveSegments: segs });
  // Shape x is out of the wall, shape y up, extrusion along -x.
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)));
  return g.translate(Wd / 2 - b, 0, 0);
}
// Raised spiral beads and rosette eyes on both cheeks of a console.
function consoleScrolls(W, x, y, z, H, D, Wd, color, kind) {
  const { c1, r1, c2, r2 } = consoleShape(H, D);
  for (const e of sides) {
    const cx = x + e * (Wd / 2 + 0.002);
    for (const [c, r, turns] of [[c1, r1 * 0.82, 2.2], [c2, r2 * 0.8, 1.6]]) {
      const pts = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18, a = -PI / 2 - t * turns * PI, rr = r * (1 - 0.78 * t);
        pts.push([cx, y + c[1] + rr * sin(a), z + c[0] + rr * cos(a)]);
      }
      W.pipe(pts, r * 0.07, color, kind, 4, 12);
      W.rod([cx - e * 0.004, y + c[1], z + c[0]], [cx + e * 0.006, y + c[1], z + c[0]], r * 0.24, color, kind, 8);
    }
  }
}

export function* tramStreet(level, d, { lit, print, rooms = () => {}, footway = 'paving' }) {
  const trim = { nav: false, collide: false, map: false, cast: false };
  const glassMat = level.mats.get('glass');
  const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k);
  let seed = 31;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[floor(rnd() * a.length)];
  const jitter = (c, k = 0.08) => new THREE.Color(c).multiplyScalar(1 - k + 2 * k * rnd());
  // Upper windows and glass indoors stay plain; the shopfronts pass the wet
  // glass for their exposure.
  const outGlass = streetGlass(level, 'shop'), dryGlass = streetGlass(level, 'shopDry');
  const glass = (W, x, y, z, w, h, mat = glassMat) => level.mesh(mat, new THREE.PlaneGeometry(w, h).translate(x, y, z).applyMatrix4(W.m), { cast: false });
  const S = wallSpace(d, 0, FRONT, north);
  const KELVIN = [2700, 2850, 3000, 3300, 3600, 4000].map(kelvin);

  // A gathered curtain hanging from (0, 0): pleats deepen toward the hem and
  // the back of each fold is shaded.
  const drape = (w, h, colour, pleat = 0.11, amp = 0.022) => {
    const nx = max(4, Math.ceil(w / pleat * 3)), ny = 2, pos = [], col = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, t = j / ny, ph = u * w / pleat * 2 * PI;
      pos.push((u - 0.5) * w, -t * h, amp * (0.55 + 0.45 * t) * sin(ph));
      const k = 0.62 + 0.38 * (0.5 + 0.5 * sin(ph));
      col.push(colour.r * k, colour.g * k, colour.b * k);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
    return geometry(pos, idx, col);
  };

  // ---- Moulding profiles (o out from the wall or opening edge, h up) ----
  const MOULD = {
    // Box-frame lining with a staff bead, round a window opening.
    lining: prof([0.004, -0.06], [0.004, 0], [-0.03, 0], P.torus(-0.03, 0, -0.012, 0.004, 2), [-0.048, -0.012], [-0.048, -0.06]),
    // Sash stile with an ovolo sticking on its inner edge.
    sash: prof([0, -0.03], [0, 0], [-0.034, 0], P.ovolo(-0.034, 0, -0.046, -0.012, 2), [-0.046, -0.03]),
    casement: prof([0.004, -0.05], [0.004, 0.004], P.ovolo(-0.004, 0.012, -0.03, 0.012, 2), [-0.062, 0.012], P.cavetto(-0.062, 0.012, -0.072, 0, 2), [-0.072, -0.05]),
    steel: prof([0.002, -0.03], [0.002, 0], [-0.03, 0], [-0.03, -0.016], [-0.036, -0.016], [-0.036, -0.03]),
    // Stucco architrave: two fasciae, a bead and an ogee back band.
    architrave: prof([0.15, 0], [0.15, 0.012], P.reversa(0.15, 0.012, 0.118, 0.04, 4), [0.11, 0.04], [0.11, 0.046], [0.064, 0.046],
      [0.06, 0.036], [0.022, 0.036], P.torus(0.022, 0.036, 0.012, 0.006, 3), [0, 0.012], [0, 0]),
    // Hood cornice over a window: bed mould, corona, cyma recta crown.
    hood: prof([0, 0], [0.03, 0], P.reversa(0.03, 0, 0.075, 0.05, 4), [0.075, 0.062], [0.16, 0.062], [0.16, 0.13], [0.17, 0.13],
      P.recta(0.17, 0.13, 0.215, 0.2, 5), [0.215, 0.218], [0, 0.245]),
    // Stone sill: weathered top, nosing and a drip groove under it.
    sill: prof([-0.1, 0], [0.002, -0.012], [0.05, -0.017], P.ovolo(0.05, -0.017, 0.058, -0.028, 2), [0.058, -0.07], [0.05, -0.076],
      [0.036, -0.076], [0.036, -0.068], [0.026, -0.068], [0.026, -0.076], [0, -0.076]),
    // Floor band between storeys: weathered top, torus and fillet.
    string: prof([0, 0], [0.025, 0], P.torus(0.025, 0.0, 0.05, 0.018, 4), [0.025, 0.05], [0.055, 0.075], [0.055, 0.13], [0.06, 0.13], [0.06, 0.145], [0, 0.17]),
    // Parapet coping: drips both sides and a ridged top.
    coping: prof([-0.47, 0], [0.065, 0], [0.065, 0.065], [-0.2, 0.105], [-0.47, 0.065]),
  };
  const CORNICE = {
    modillion: prof([0, 0], [0.025, 0], P.reversa(0.025, 0, 0.09, 0.09, 6), [0.09, 0.2], [0.36, 0.2], [0.36, 0.34], [0.375, 0.34],
      [0.375, 0.355], P.recta(0.375, 0.355, 0.5, 0.52, 7), [0.5, 0.55], [0, 0.585]),
    dentil: prof([0, 0], [0.02, 0], P.ovolo(0.02, 0, 0.06, 0.05, 4), [0.06, 0.18], [0.27, 0.18], [0.27, 0.3], [0.285, 0.3],
      P.recta(0.285, 0.3, 0.39, 0.44, 6), [0.39, 0.465], [0, 0.49]),
    plain: prof([0, 0], [0.02, 0], P.cavetto(0.02, 0, 0.1, 0.08, 4), [0.1, 0.16], [0.18, 0.16], [0.18, 0.19], [0.21, 0.21], [0.21, 0.24], [0, 0.26]),
    corbel: prof([0, 0], [0.04, 0], [0.04, 0.075], [0.08, 0.075], [0.08, 0.15], [0.12, 0.15], [0.12, 0.225], [0.16, 0.225], [0.16, 0.3], [0, 0.3]),
  };

  // ---- Footway and kerb ----
  const width = STREET.x1 - STREET.x0;
  level.box(footway, 0, FOOT / 2, (KERB + FACE) / 2, width, FOOT, FACE - KERB, { uv: PAVING_WIDTH, map: false });
  {
    // The raised footway at the boarding kerb: a height field over the level
    // stretch and its falls. Players and bots walk on it; the kerb face in
    // front of it closes the collider down to the road.
    const xs = [];
    for (let k = 0; k <= 6; k++) xs.push(BOARD.x0 - FALL + (FALL * k) / 6);
    for (let k = 1; k < 14; k++) xs.push(BOARD.x0 + ((BOARD.x1 - BOARD.x0) * k) / 14);
    for (let k = 0; k <= 6; k++) xs.push(BOARD.x1 + (FALL * k) / 6);
    const zs = x => [boardEdge(x), BOARD.back, ...[1, 2, 3, 4].map(k => BOARD.back + (FALL * k) / 4)];
    const rows = 6, pos = [], idx = [], face = [];
    for (const x of xs) for (const z of zs(x)) pos.push(x, boardY(x, z) + 0.002, z);
    for (let i = 0; i + 1 < xs.length; i++) {
      for (let j = 0; j + 1 < rows; j++) {
        const a = i * rows + j, b = a + 1, c = a + rows, e = c + 1;
        idx.push(a, b, c, b, e, c);
      }
      const [x0, x1] = [xs[i], xs[i + 1]], [z0, z1] = [boardEdge(x0), boardEdge(x1)], [y0, y1] = [boardY(x0, z0), boardY(x1, z1)];
      face.push(x0, 0, z0, x1, y1, z1, x1, 0, z1, x0, 0, z0, x0, y0, z0, x1, y1, z1);
    }
    const top = new THREE.BufferGeometry();
    top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    top.setIndex(idx);
    top.computeVertexNormals();
    const front = new THREE.BufferGeometry();
    front.setAttribute('position', new THREE.Float32BufferAttribute(face, 3));
    front.computeVertexNormals();
    const solidGeo = mergeGeometries([top.toNonIndexed(), front]);
    level.game.physics.addTrimesh(new THREE.Mesh(solidGeo), { surface: 'concrete' });
    level.navGeos.push(solidGeo);
    level.mesh(footway, top, { worldUV: PAVING_WIDTH, cast: false });
  }

  // ---- Building row ----
  // Rooms behind the windows are interior-mapped boxes 3.6 m deep. Only the
  // first floor, close to the street, keeps modelled curtains and blinds;
  // higher up the room shader draws the dressing at the glass.
  const CLOTH = [[0x8a2f26, 0x2f4a6b, 0xc9b48f, 0x5d6b4a, 0x7a5a7a, 0xd8cfc2], [0xf1ead8, 0xe6e1d4, 0xd9c7a0, 0xb8c4c8], [0xe8e8e2, 0xd8d8d0], [0xf4f1ea]];
  function room(W, x, y0, y1, w, on, tall, first) {
    const floorY = y0 - (tall ? 0.1 : 0.85), height = max(2.7, y1 - floorY + 0.2);
    const tone = on ? pick(KELVIN).clone().multiplyScalar(0.72 + rnd() * 0.36) : null;
    const back = on ? 'room' + floor(rnd() * 6) : 'dark' + floor(rnd() * 4);
    const kind = rnd(), type = kind < 0.38 ? 0 : kind < 0.62 ? 1 : kind < 0.8 ? 2 : 3, furn = rnd() < 0.75 ? floor(rnd() * 4) : -1;
    const dress = first ? 0 : [0.26 + rnd() * 0.12, -(0.2 + rnd() * 0.55), -2, 2][type];
    rooms(W, { x, y0, y1, w, floorY, size: [w + 1.3, height, 3.6], back, furn, tone, cloth: new THREE.Color(pick(CLOTH[type])), dress, lampX: (rnd() - 0.5) * 0.6 });
    if (!first) return;
    // Window dressing.
    const zc = -0.22, top = y1 - 0.06, inner = w - 0.1;
    const cloth = c => on ? new THREE.Color(c).multiply(tone).multiplyScalar(0.55) : new THREE.Color(c).multiplyScalar(0.25);
    const ck = on ? 'light' : 'leaf';
    if (kind < 0.38) {
      // Open curtains on a pole, each panel gathered to a third of the width.
      const c = cloth(pick([0x8a2f26, 0x2f4a6b, 0xc9b48f, 0x5d6b4a, 0x7a5a7a, 0xd8cfc2]));
      const pw = inner * (0.26 + rnd() * 0.12), hang = (tall ? y1 - y0 : y1 - y0 + 0.4) - 0.08;
      for (const e of sides) W.add(drape(pw, hang, c).translate(x + e * (inner / 2 - pw / 2 + 0.04), top, zc), 0xffffff, ck);
      W.rod([x - inner / 2 - 0.08, top + 0.03, zc + 0.03], [x + inner / 2 + 0.08, top + 0.03, zc + 0.03], 0.012, 0x3a3026, 'metal', 6);
    } else if (kind < 0.62) {
      // Roller blind part way down, with its bottom bar and pull cord.
      const drop = (y1 - y0) * (0.2 + rnd() * 0.55), c = cloth(pick([0xf1ead8, 0xe6e1d4, 0xd9c7a0, 0xb8c4c8]));
      W.add(quads([{ p: [[x - inner / 2, top - drop, zc], [x + inner / 2, top - drop, zc], [x + inner / 2, top, zc], [x - inner / 2, top, zc]],
        c: [[c.r * 0.85, c.g * 0.85, c.b * 0.85], [c.r * 0.85, c.g * 0.85, c.b * 0.85], [c.r, c.g, c.b], [c.r, c.g, c.b]], n: [0, 0, 1] }]), 0xffffff, ck);
      W.rod([x - inner / 2, top - drop, zc + 0.01], [x + inner / 2, top - drop, zc + 0.01], 0.008, 0xd8d8d2, 'laminate', 5);
      W.rod([x - inner / 2 - 0.02, top + 0.02, zc], [x + inner / 2 + 0.02, top + 0.02, zc], 0.028, 0xeeeee8, 'laminate', 8);
      W.rod([x + inner / 2 - 0.08, top - drop, zc + 0.012], [x + inner / 2 - 0.08, top - drop - 0.25, zc + 0.012], 0.002, 0xcccccc, 'laminate', 3);
    } else if (kind < 0.8) {
      // Venetian blind: tilted slats glow where the room shows between them.
      const n = floor((y1 - y0) * (0.5 + rnd() * 0.5) / 0.045), list = [];
      const c = on ? [tone.r * 0.75, tone.g * 0.75, tone.b * 0.72] : [0.08, 0.08, 0.085];
      const c2 = on ? [tone.r * 0.35, tone.g * 0.33, tone.b * 0.3] : [0.03, 0.03, 0.03];
      for (let i = 0; i < n; i++) {
        const yy = top - 0.03 - i * 0.045;
        list.push({ p: [[x - inner / 2, yy - 0.022, zc + 0.012], [x + inner / 2, yy - 0.022, zc + 0.012], [x + inner / 2, yy + 0.022, zc - 0.012], [x - inner / 2, yy + 0.022, zc - 0.012]],
          c: [c2, c2, c, c], n: [0, 0, 1] });
      }
      W.add(quads(list), 0xffffff, on ? 'light' : 'laminate');
      W.box(x, top + 0.01, zc, inner + 0.02, 0.04, 0.05, 0xe8e8e2, 'laminate');
    } else {
      // Net curtain across the lower sash, plain drapes at the sides.
      const c = cloth(0xf4f1ea);
      W.add(drape(inner, (y1 - y0) * 0.5, c, 0.075, 0.008).translate(x, y0 + (y1 - y0) * 0.5, -0.2), 0xffffff, ck);
      const d2 = cloth(pick([0x6b2b2b, 0x334455, 0xb39b6f]));
      for (const e of sides) W.add(drape(inner * 0.2, y1 - y0 + 0.3, d2).translate(x + e * (inner / 2 - inner * 0.1 + 0.03), top, zc - 0.03), 0xffffff, ck);
    }
  }

  // Joinery, glazing, sill and head of one opening. (x, y0) is the middle of
  // the opening's foot in wall space.
  function windowBay(W, b, x, y0, w, h, { first = false, tall = false, attic = false, on = false, shallow = false } = {}) {
    const y1 = y0 + h, cy = (y0 + y1) / 2, jc = jitter(b.joinery, 0.04);
    room(W, x, y0, y1, w, on, tall, first);
    const steel = b.sash === 'steel', casement = b.sash === 'casement' || tall;
    if (steel) {
      // Crittall steel. Keep the narrow vertical bars continuous and
      // cut each horizontal to the clear opening between them.
      W.frame(MOULD.steel, x, cy, w, h, -0.1, jc, 'paint');
      const nx = 4, ny = 5, wi = w - 0.072, hi = h - 0.072, bar = 0.014;
      for (let i = 0; i < nx; i++) {
        const u = x - wi / 2 + i * wi / nx;
        if (i) W.box(u, cy, -0.115, bar, hi, 0.024, jc, 'paint');
        const a = u + (i ? bar / 2 : 0), b = u + wi / nx - (i + 1 < nx ? bar / 2 : 0);
        for (let j = 1; j < ny; j++) W.box((a + b) / 2, cy + (j / ny - 0.5) * hi, -0.115, b - a, bar, 0.024, jc, 'paint');
      }
      glass(W, x, cy, -0.12, wi, hi);
      return head(W, b, x, y0, y1, w, first, attic);
    }
    W.frame(MOULD.lining, x, cy, w, h, -0.1, jc, 'enamel');
    const wi = w - 0.096, hi = h - 0.096, x0 = x - wi / 2, yb = y0 + 0.048;
    if (casement) {
      // French doors or replacement casements: two leaves meeting on a
      // central mullion, a fanlight over, timber panels at the foot of doors.
      const fan = tall ? 0.42 : 0.38, leafH = hi - fan - 0.03;
      W.box(x, yb + leafH + 0.015, -0.125, wi, 0.05, 0.06, jc, 'enamel');
      for (const e of sides) {
        const lx = x + e * wi / 4;
        W.frame(MOULD.sash, lx, yb + leafH / 2, wi / 2 - 0.006, leafH, -0.13, jc, 'enamel');
        glass(W, lx, yb + leafH / 2, -0.15, wi / 2 - 0.09, leafH - 0.09);
        if (tall) {
          W.box(lx, yb + 0.25, -0.135, wi / 2 - 0.09, 0.42, 0.02, jc, 'enamel');
          W.frame(prof([0, 0], [0, 0.008], [-0.03, 0.002], [-0.03, 0]), lx, yb + 0.25, wi / 2 - 0.16, 0.32, -0.125, jc, 'enamel');
          for (const k of [0.35, 0.6, 0.85]) W.box(lx, yb + 0.45 + k * (leafH - 0.5), -0.15, wi / 2 - 0.09, 0.018, 0.022, jc, 'enamel');
        } else W.box(lx - e * (wi / 4 - 0.06), yb + leafH * 0.45, -0.11, 0.016, 0.12, 0.02, 0xe8e8e8, 'laminate');
      }
      W.frame(MOULD.sash, x, y1 - 0.048 - fan / 2, wi, fan, -0.13, jc, 'enamel');
      glass(W, x, y1 - 0.048 - fan / 2, -0.15, wi - 0.09, fan - 0.09);
      if (tall) for (const k of [-1, 0, 1]) W.box(x + k * wi / 4, y1 - 0.048 - fan / 2, -0.15, 0.018, fan - 0.09, 0.022, jc, 'enamel');
    } else {
      // Box sash: the upper sash runs on the outside, the lower inside, each
      // with its glazing bars and a deep meeting rail.
      const [nx, ny] = b.sash, hs = hi / 2 + 0.02;
      for (const [sy, sz, upper] of [[y1 - 0.048 - hs / 2, -0.112, true], [yb + hs / 2, -0.15, false]]) {
        W.frame(MOULD.sash, x, sy, wi, hs, sz, jc, 'enamel');
        glass(W, x, sy, sz - 0.016, wi - 0.09, hs - 0.09);
        for (let i = 1; i < nx; i++) W.box(x0 + (i * wi) / nx, sy, sz - 0.008, 0.018, hs - 0.09, 0.024, jc, 'enamel');
        for (let j = 1; j < ny; j++) W.box(x, sy - hs / 2 + (j * hs) / ny, sz - 0.008, wi - 0.09, 0.018, 0.024, jc, 'enamel');
        if (!upper) W.box(x, yb + 0.03, sz - 0.002, wi, 0.06, 0.034, jc, 'enamel');
      }
      W.box(x, cy, -0.13, wi, 0.03, 0.05, jc, 'enamel');
    }
    if (!tall) W.run(MOULD.sill, [[x - w / 2 - 0.11, 0], [x + w / 2 + 0.11, 0]], y0, b.trim, 'stone');
    else W.box(x, y0 + 0.01, -0.06, w, 0.03, 0.12, b.trim, 'stone', 0.006);
    head(W, b, x, y0, y1, w, first, attic);
  }

  // The window head: gauged brick arch, stucco architrave and hood, plain
  // lintel or a segmental relieving arch, after the building's period.
  function head(W, b, x, y0, y1, w, first, attic) {
    const stone = b.trim;
    if (b.head === 'gauged' || b.head === 'segment') {
      const rubbed = () => new THREE.Color().setHSL(0.035 + rnd() * 0.02, 0.42 + rnd() * 0.1, 0.33 + rnd() * 0.07);
      if (b.head === 'gauged') {
        // Flat arch of rubbed bricks radiating from a point below the opening,
        // a stone keystone at the crown.
        const hv = attic ? 0.22 : 0.3, e = 0.1, cyc = y1 - (w / 2) * hv / e;
        const n = 2 * round((w + e) / 0.16) + 1, k = (y1 + hv - cyc) / (y1 - cyc), faces = [];
        // Brick faces stand just proud of a mortar-coloured bed.
        W.block([[x - w / 2, y1], [x + w / 2, y1], [x + (w / 2) * k, y1 + hv], [x - (w / 2) * k, y1 + hv]], 0, 0.01, 0, 0x8a7e72, 'stone');
        for (let i = 0; i < n; i++) {
          if (i === (n - 1) / 2) continue;
          const a = x - w / 2 + (i * w) / n, c = x - w / 2 + ((i + 1) * w) / n, col = rubbed().toArray();
          faces.push({ p: [[a + 0.002, y1, 0.012], [c - 0.002, y1, 0.012], [x + (c - x) * k - 0.002, y1 + hv, 0.012], [x + (a - x) * k + 0.002, y1 + hv, 0.012]], c: [col, col, col, col], n: [0, 0, 1] });
        }
        W.add(quads(faces), 0xffffff, 'stone');
        const kw = w / n;
        W.block([[x - kw * 0.55, y1 - 0.035], [x + kw * 0.55, y1 - 0.035], [x + kw * 0.8, y1 + hv + 0.05], [x - kw * 0.8, y1 + hv + 0.05]], 0, 0.035, 0.008, stone, 'stone');
      } else {
        // Two rings of header bricks on a shallow segment.
        const rise = 0.16, R = (w * w / 4 + rise * rise) / (2 * rise), ccy = y1 + rise - R, half = Math.asin(w / 2 / R);
        const pt = (r, a, z = 0) => [x + r * sin(a), ccy + r * cos(a), z], faces = [];
        for (const [r0, r1] of [[R, R + 0.11], [R + 0.115, R + 0.225]]) {
          const n = round((2 * half * r0) / 0.078), bed = [];
          for (let i = 0; i <= 8; i++) bed.push(-half + (2 * half * i) / 8);
          for (let i = 0; i < 8; i++) W.block([pt(r0, bed[i + 1]), pt(r0, bed[i]), pt(r1, bed[i]), pt(r1, bed[i + 1])].map(q => q.slice(0, 2)).reverse(), 0, 0.008, 0, 0x6e5a4c, 'stone');
          for (let i = 0; i < n; i++) {
            const a0 = -half + (2 * half * i) / n + 0.0025 / r0, a1 = -half + (2 * half * (i + 1)) / n - 0.0025 / r0;
            faces.push({ p: [pt(r0, a0, 0.01), pt(r0, a1, 0.01), pt(r1, a1, 0.01), pt(r1, a0, 0.01)], c: Array(4).fill(rubbed().multiplyScalar(0.85).toArray()), n: [0, 0, 1] });
          }
        }
        W.add(quads(faces), 0xffffff, 'stone');
      }
      return;
    }
    if (b.head === 'lintel') {
      W.block(rect(w + 0.26, 0.2, x, y1 + 0.1), 0, 0.025, 0.008, stone, 'stone');
      return;
    }
    // Stucco: an architrave round the opening, a frieze and hood on the
    // principal floor (on every floor for 'hood'), a keystone elsewhere.
    W.frame(MOULD.architrave, x, (y0 + y1) / 2 + 0.0, w, y1 - y0, 0, stone, 'stone');
    if (first || b.head === 'hood') {
      const hy = y1 + 0.17;
      // The head moulding rises 150 mm. The narrow frieze fills
      // the remaining 20 mm up to the underside of the hood.
      W.box(x, y1 + 0.16, 0.012, w + 0.3, 0.02, 0.024, stone, 'stone');
      W.run(MOULD.hood, [[x - w / 2 - 0.25, 0], [x + w / 2 + 0.25, 0]], hy, stone, 'stone');
      for (const e of sides) W.add(prism(HOOD_CONSOLE, 0.08).translate(x + e * (w / 2 + 0.2), hy - 0.34, 0), stone, 'stone');
    } else {
      W.block([[x - 0.06, y1 - 0.03], [x + 0.06, y1 - 0.03], [x + 0.085, y1 + 0.2], [x - 0.085, y1 + 0.2]], 0, 0.06, 0.008, stone, 'stone');
    }
  }

  // ---- Wall-hung services: air conditioners, dishes and window boxes ----
  // Condensing unit: a pressed-steel casing with a round fan opening, the
  // black chamber behind it with the blades and a ring grille, louvres on
  // the coil side and white trunking for the pipes into the wall. On the
  // first floor it stands on rubber feet on the shop cornice; higher up it
  // hangs on L-brackets. Rust weeps from the bottom fixings.
  const fanFace = (() => {
    const s = new THREE.Shape(rect(0.8, 0.55).map(([a, b]) => new THREE.Vector2(a, b)));
    const hole = new THREE.Path();
    hole.absarc(-0.12, 0, 0.21, 0, 2 * PI, true);
    s.holes.push(hole);
    return new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 20 });
  })();
  function airCon(W, x, yBase, onCornice) {
    const c = 0xe6e4dc, y = yBase + 0.275, fx = x - 0.12, zf = 0.34;
    W.box(x, y, 0.17, 0.8, 0.55, 0.22, c, 'enamel', 0.012);
    W.add(fanFace.clone().translate(x, y, 0.28), c, 'enamel');
    W.add(new THREE.CylinderGeometry(0.2095, 0.2095, 0.06, 20, 1, true).rotateX(PI / 2).translate(fx, y, 0.31), 0x0c0d0e, 'laminate');
    W.add(new THREE.CircleGeometry(0.21, 20).translate(fx, y, 0.2805), 0x08090a, 'laminate');
    W.rod([fx, y, 0.281], [fx, y, 0.31], 0.045, 0x2a2d30, 'metal', 10);
    for (let k = 0; k < 3; k++) W.add(new THREE.BoxGeometry(0.17, 0.08, 0.006).translate(0.1, 0, 0).rotateX(0.35).rotateZ(k * 2 * PI / 3 + 0.4).translate(fx, y, 0.298), 0x3a3e42, 'metal');
    for (const r of [0.07, 0.14, 0.205]) W.add(new THREE.TorusGeometry(r, 0.003, 3, 20).translate(fx, y, zf + 0.002), 0x2a2e31, 'metal');
    for (const t of [PI / 4, -PI / 4]) W.box(fx, y, zf + 0.002, 0.42, 0.006, 0.004, 0x2a2e31, 'metal', 0, 0, 0, t);
    for (let k = 0; k < 7; k++) W.box(x + 0.25, y - 0.17 + k * 0.05, zf + 0.004, 0.2, 0.014, 0.008, 0xcfcdc5, 'enamel');
    // Rust weeping from the two bottom screws down the front panel.
    const rust = new THREE.Color(0x6a3a22).toArray(), clean = new THREE.Color(c).toArray(), runs = [];
    for (const u of [x - 0.37, x + 0.37, x + 0.1]) {
      const w = 0.008 + rnd() * 0.01, top = yBase + 0.06 + rnd() * 0.05;
      runs.push({ p: [[u - w, yBase + 0.005, zf + 0.0015], [u + w, yBase + 0.005, zf + 0.0015], [u + w * 0.6, top, zf + 0.0015], [u - w * 0.6, top, zf + 0.0015]], c: [clean, clean, rust, rust], n: [0, 0, 1] });
    }
    W.add(quads(runs), 0xffffff, 'enamel');
    if (onCornice) for (const a of sides) for (const b of [0.1, 0.25]) W.box(x + a * 0.34, yBase - 0.02, b, 0.05, 0.04, 0.05, 0x151617, 'rubber');
    else for (const e of sides) {
      W.box(x + e * 0.3, yBase - 0.015, 0.17, 0.04, 0.03, 0.34, 0x3a3e40, 'metal');
      W.rod([x + e * 0.3, yBase - 0.03, 0.0], [x + e * 0.3, yBase - 0.25, 0.0], 0.012, 0x3a3e40, 'metal', 4);
      W.rod([x + e * 0.3, yBase - 0.25, 0.0], [x + e * 0.3, yBase - 0.03, 0.3], 0.01, 0x3a3e40, 'metal', 4);
    }
    // Return to the wall above the projecting stone band. The sleeve
    // seals the entry and takes the lower unit's horizontal trunking.
    const ty = yBase + 0.12, white = 0xeeeeea, run = onCornice ? 0.5 : 0;
    W.box(x + 0.46, ty, 0.17, 0.12, 0.06, 0.05, white, 'laminate', 0.004);
    W.box(x + 0.495, ty, 0.1, 0.05, 0.06, 0.09, white, 'laminate', 0.004);
    W.box(x + 0.495 + run / 2, ty, 0.0275, 0.05 + run, 0.06, 0.055, white, 'laminate', 0.004);
    W.box(x + 0.495 + run, ty, 0.005, 0.074, 0.084, 0.01, 0xadaea5, 'metal', 0.003);
  }
  function dish(W, x, y, turn = 0.4) {
    // Offset-fed dish: a paraboloid rim, the feed arm and LNB, the wall arm.
    const f = 0.18, pts = [[0, -0.022], [0.302, 0.121], [0.3, 0.127]];
    for (let i = 6; i >= 0; i--) { const r = (i / 6) * 0.3; pts.push([r, (r * r) / (4 * f), i > 0 && i < 6]); }
    const g = lathe(pts, 18, { sz: 0.92 });
    g.rotateX(PI / 2 - 0.35).rotateY(turn);
    W.add(g.translate(x, y, 0.45), 0xdcdedb, 'enamel');
    const lnb = [x + sin(turn) * 0.35, y - 0.1, 0.45 + cos(turn) * 0.35];
    W.rod([x, y - 0.22, 0.45 + 0.05], lnb, 0.012, 0xd6d8d4, 'enamel', 6);
    W.rod(lnb, [lnb[0] + sin(turn) * 0.06, lnb[1] + 0.03, lnb[2] + cos(turn) * 0.06], 0.025, 0x2a2c2e, 'enamel', 8);
    W.rod([x, y - 0.05, 0.02], [x, y - 0.05, 0.42], 0.022, 0x8c9092, 'metal', 8);
    W.box(x, y - 0.05, 0.015, 0.14, 0.2, 0.012, 0x8c9092, 'metal');
    for (const e of sides) d.bolt(...W.at(x + e * 0.045, y - 0.12, 0.02), 0.008, 0xb0b0b0, ...W.at(0, 0, 1).map((v, i) => v - W.at(0, 0, 0)[i]));
    W.pipe([[x, y - 0.05, 0.03], [x + 0.1, y - 0.4, 0.02], [x + 0.15, y - 1.2, 0.015]], 0.004, 0x111111, 'laminate', 3, 8);
  }

  // ---- Facades ----
  // Dentils as open boxes: front, ends and underside, as the wall and the
  // cornice soffit hide the rest.
  const dentils = (W, a, c, y, color) => {
    const pos = [], z0 = 0.06, z1 = 0.11, b = y - 0.045, t = y + 0.045;
    const q = (A, B, C, D) => pos.push(...A, ...B, ...C, ...A, ...C, ...D);
    for (let x = a; x < c; x += 0.105) {
      const l = x - 0.029, r = x + 0.029;
      q([l, b, z1], [r, b, z1], [r, t, z1], [l, t, z1]);
      q([l, b, z0], [l, b, z1], [l, t, z1], [l, t, z0]);
      q([r, b, z1], [r, b, z0], [r, t, z0], [r, t, z1]);
      q([l, b, z0], [r, b, z0], [r, b, z1], [l, b, z1]);
    }
    W.add(geometry(pos), color, 'stone');
  };
  const quoin = (W, b, xEdge, inward, y0, y1) => {
    // Long and short blocks alternating up the corner: stucco quoins are
    // V-jointed and proud, brick quoins in a darker red sit almost flush.
    const rustic = b.quoins === 'rustic';
    for (let y = y0, i = 0; y + 0.27 < y1; y += 0.3, i++) {
      const len = i % 2 ? 0.26 : 0.44, x = xEdge + inward * len / 2;
      const c = rustic ? jitter(b.trim, 0.04) : new THREE.Color().setHSL(0.03 + rnd() * 0.02, 0.45, 0.3 + rnd() * 0.06);
      W.block(rect(len - 0.012, 0.282, x, y + 0.141), 0, rustic ? 0.026 : 0.007, rustic ? 0.016 : 0, c, 'stone');
    }
  };
  function downpipe(W, x, yTop, yFoot) {
    // Cast-iron rainwater pipe: a flared hopper head fed from the parapet
    // gutter, socketed lengths and a swept offset into the shop cornice.
    const z = 0.11, iron = 0x24282b;
    W.turn(prof([0.05, -0.12], [0.06, -0.06, 1], [0.12, 0.06], [0.13, 0.07], [0.13, 0.1], [0.115, 0.1]), x, yTop - 0.12, z, iron, 'enamel', 4, { phase: PI / 4, sz: 0.75 });
    W.pipe([[x, yTop + 0.05, 0.0], [x, yTop + 0.03, z * 0.6], [x, yTop - 0.02, z]], 0.035, iron, 'enamel', 8, 6);
    W.rod([x, yTop - 0.24, z], [x, yFoot + 0.2, z], 0.048, iron, 'enamel', 12);
    // Socket collars only: the eared fixings are too small to read up here.
    for (let y = yTop - 0.4; y > yFoot + 0.4; y -= 1.83) W.turn(prof([0.048, -0.04], [0.058, -0.035], [0.058, 0.035], [0.048, 0.04]), x, y, z, iron, 'enamel', 10);
    W.pipe([[x, yFoot + 0.25, z], [x, yFoot + 0.1, z + 0.02], [x, yFoot, z + 0.12], [x, yFoot - 0.04, z + 0.15]], 0.048, iron, 'enamel', 12, 10);
  }
  // On the first floor a balcony rests on the shop cornice: no consoles or
  // brackets under it, a thinner slab and a shallower projection.
  function balcony(W, b, x, yFloor, w, kind, low) {
    const stone = b.trim, iron = 0x1c1f21;
    if (kind === 'stone') {
      // Stone balcony on two scroll consoles with a turned balustrade.
      const half = w / 2 + 0.35, proj = low ? 0.45 : 0.62, slab = low ? 0.12 : 0.18, nose = min(0.06, slab / 3);
      W.run(prof([0, -slab], [proj - 0.05, -slab], P.ovolo(proj - 0.05, -slab, proj, -slab + nose, 3), [proj, -0.03], [proj + 0.02, -0.03], [proj + 0.02, 0], [0, 0]),
        [[x - half, 0], [x + half, 0]], yFloor, stone, 'stone');
      for (const e of sides) {
        if (!low) {
          W.add(consoleGeo(0.55, proj - 0.08, 0.16, 4).translate(x + e * (half - 0.15), yFloor - 0.18 - 0.55, 0), stone, 'stone');
          consoleScrolls(W, x + e * (half - 0.15), yFloor - 0.73, 0, 0.55, proj - 0.08, 0.16, stone, 'stone');
        }
        W.box(x + e * (half - 0.1), yFloor + 0.45, proj / 2, 0.18, 0.9, proj - 0.04, stone, 'stone', 0.01);
      }
      W.box(x, yFloor + 0.05, proj / 2 + 0.03, 2 * half - 0.2, 0.08, proj - 0.18, stone, 'stone', 0.01);
      W.run(prof([-0.02, 0], [0.1, 0], [0.1, 0.05], P.cavetto(0.1, 0.05, 0.11, 0.07, 2), [0.11, 0.09], [-0.02, 0.1]),
        [[x - half + 0.18, proj - 0.1], [x + half - 0.18, proj - 0.1]], yFloor + 0.82, stone, 'stone');
      const baluster = prof([0, 0], [0.048, 0], [0.048, 0.04], [0.034, 0.05], [0.03, 0.08], P.recta(0.03, 0.08, 0.058, 0.25, 4),
        P.cavetto(0.058, 0.25, 0.024, 0.47, 4), [0.022, 0.5], [0.036, 0.52], [0.036, 0.55], [0.046, 0.56], [0.046, 0.6], [0, 0.6]);
      const n = floor((2 * half - 0.5) / 0.15);
      for (let i = 0; i < n; i++) W.turn(baluster, x - (n - 1) * 0.075 + i * 0.15, yFloor + 0.13, proj - 0.1, stone, 'stone', 6);
    } else {
      // Iron balconette: a shallow tray on scroll brackets, bars with a band
      // of rings and a moulded top rail.
      const half = w / 2 + 0.12, proj = 0.3, yr = yFloor + 0.95;
      W.box(x, yFloor - 0.02, proj / 2, 2 * half, 0.04, proj, iron, 'paint');
      if (!low) for (const e of sides) {
        const bx = x + e * (half - 0.08), pts = [];
        for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * 1.7 * PI, r = 0.1 * (1 - 0.7 * t); pts.push([bx, yFloor - 0.16 + r * sin(a), 0.14 + r * cos(a)]); }
        W.pipe([[bx, yFloor - 0.04, proj - 0.02], [bx, yFloor - 0.2, 0.15], [bx, yFloor - 0.36, 0.01]], 0.01, iron, 'paint', 4, 8);
        W.pipe(pts, 0.007, iron, 'paint', 4, 14);
      }
      for (const z of [proj]) {
        W.rod([x - half, yr, z], [x + half, yr, z], 0.022, iron, 'paint', 8);
        W.rod([x - half, yFloor + 0.08, z], [x + half, yFloor + 0.08, z], 0.01, iron, 'paint', 4);
        W.rod([x - half, yFloor + 0.62, z], [x + half, yFloor + 0.62, z], 0.008, iron, 'paint', 4);
        W.rod([x - half, yFloor + 0.42, z], [x + half, yFloor + 0.42, z], 0.008, iron, 'paint', 4);
        for (let u = -half; u <= half + 0.001; u += 0.1) W.rod([x + u, yFloor, z], [x + u, yr, z], 0.007, iron, 'paint', 4);
        for (let u = -half + 0.05; u < half; u += 0.1) W.add(new THREE.TorusGeometry(0.05, 0.005, 3, 6).translate(x + u, yFloor + 0.52, z), iron, 'paint');
      }
      for (const e of sides) W.rod([x + e * half, yr, proj], [x + e * half, yr, 0], 0.012, iron, 'paint', 6);
    }
  }

  function facade(b) {
    const W = S, w = b.x1 - b.x0, L0 = -b.x1, L1 = -b.x0, cx = (L0 + L1) / 2;
    const zc = FRONT + 0.2;
    const wallBox = (a, c, y0, y1) => {
      if (c - a > 0.001 && y1 - y0 > 0.001) level.box(b.wall, -(a + c) / 2, (y0 + y1) / 2, zc, c - a, y1 - y0, 0.4, { ...trim, uv: 2 });
    };
    const floors = floor((b.top - 0.9 - ground) / 3.0);
    const bays = max(2, round((w - 1.0) / 2.3));
    const bay = (w - 1.0) / bays, ww = min(1.35, bay - 0.75), wh = 1.7;
    const bx = j => L0 + 0.5 + (j + 0.5) * bay;
    const cornice = b.top - (b.cornice === 'corbel' ? 0.7 : 0.95);
    const rows = [];
    for (let f = 0; f < floors; f++) rows.push({ f, sill: ground + f * 3 + 0.85, h: wh });
    const lastHead = rows.at(-1).sill + wh;
    // A squat attic storey under the cornice where the wall would be blank.
    if (b.shop !== 'substation' && cornice - lastHead > 2.2) rows.push({ f: floors, sill: lastHead + 0.95, h: 1.0, attic: true });
    const tall = new Map((b.balcony ?? []).map(([f, j, kind]) => [f + ':' + j, kind]));
    for (let j = 0; j <= bays; j++) wallBox(j === 0 ? L0 : bx(j - 1) + ww / 2, j === bays ? L1 : bx(j) - ww / 2, ground, b.top);
    wallBox(L0, L1, 3.1, ground);
    for (let j = 0; j < bays; j++) {
      let y = ground;
      for (const r of rows) {
        wallBox(bx(j) - ww / 2, bx(j) + ww / 2, y, tall.has(r.f + ':' + j) ? r.sill - 0.75 : r.sill);
        y = r.sill + r.h;
      }
      wallBox(bx(j) - ww / 2, bx(j) + ww / 2, y, b.top);
    }
    for (const r of rows) for (let j = 0; j < bays; j++) {
      const kind = !r.attic && tall.get(r.f + ':' + j);
      const y0 = kind ? r.sill - 0.75 : r.sill, h = r.h + (kind ? 0.75 : 0);
      const on = rnd() < (b.shop === 'substation' ? 0.15 : 0.4);
      windowBay(W, b, bx(j), y0, ww, h, { first: r.f === 0, tall: !!kind, attic: r.attic, on });
      if (kind) balcony(W, b, bx(j), r.f === 0 ? 4.19 : y0 - 0.1, ww, kind, r.f === 0);
      // Services hung on the wall under some sills.
      if (!kind && !r.attic && b.shop !== 'substation') {
        const extra = rnd();
        if (extra < 0.13) airCon(W, bx(j) + 0.15, r.f === 0 ? 4.19 : y0 - 0.83, r.f === 0);
        else if (extra < 0.2) dish(W, bx(j) + ww / 2 + 0.28, y0 + 0.6, 0.5 - rnd());
        else if (extra < 0.28) {
          W.box(bx(j), y0 + 0.08, 0.12, ww - 0.1, 0.18, 0.2, 0x5b3a26, 'wood', 0.01);
          for (let k = 0; k < 6; k++) W.box(bx(j) - ww / 2 + 0.15 + k * (ww - 0.25) / 5, y0 + 0.24 + rnd() * 0.05, 0.12,
            0.16 + rnd() * 0.06, 0.14 + rnd() * 0.12, 0.16, pick([0x2f5a2a, 0x3d6b2e, 0x4f7a34]), 'leaf', 0, rnd());
          for (let k = 0; k < 5; k++) W.box(bx(j) - ww / 2 + 0.2 + rnd() * (ww - 0.4), y0 + 0.34 + rnd() * 0.06, 0.06 + rnd() * 0.08,
            0.05, 0.05, 0.05, pick([0xc23b4a, 0xf2e6c8, 0xe0a33a]), 'leaf', 0, rnd());
        }
      }
    }
    // Rain washes soot down from every sill, and from the cornice down the
    // piers between the windows: streaks far larger than the wall
    // texture's repeat, so its blotches no longer line up across the front.
    // Each stays on blank wall, short of the window below.
    let ws = 1 + abs(round(b.x0 * 131));
    const wr = () => (ws = (ws * 16807) % 2147483647) / 2147483647;
    const leak = (u, top, w, h) => level.decalA('leak' + floor(wr() * 4), new THREE.Vector3(...W.at(u, top - h / 2, 0)),
      new THREE.Vector3(0, 0, -1), w, h, 0, { flip: wr() < 0.5, lift: 0.006 });
    rows.forEach((r, i) => { for (let j = 0; j < bays; j++) {
      const below = i ? rows[i - 1].sill + rows[i - 1].h + 0.05 : ground + 0.1;
      if (!tall.has(r.f + ':' + j)) leak(bx(j) + (wr() - 0.5) * 0.2, r.sill - 0.04, ww * (0.6 + 0.5 * wr()), min(r.sill - 0.04 - below, 0.5 + wr() * 0.8));
    } });
    for (let j = 0; j < bays - 1; j++) {
      const h = 2 + wr() * 4, w = (bay - ww) * (0.5 + 0.4 * wr());
      if (wr() < 0.7) for (const k of [1, 0.6]) leak(bx(j) + bay / 2, cornice - 0.1, w * k, h * k);
    }
    // Floor bands, quoins, the main cornice, parapet coping and a downpipe.
    const stone = b.trim;
    if (b.wall !== 'brick' || b.shop === 'mart') for (let f = 1; f < floors; f++) {
      W.run(MOULD.string, [[L0, 0], [L1, 0]], ground + f * 3 - 0.1, stone, 'stone');
    }
    if (b.quoins) for (const [edge, inward] of [[L0, 1], [L1, -1]]) quoin(W, b, edge, inward, ground + 0.06, cornice - 0.02);
    W.run(CORNICE[b.cornice], [[L0, 0], [L1, 0]], cornice, b.cornice === 'corbel' ? 0x7a4a36 : stone, 'stone');
    if (b.cornice === 'modillion') {
      for (let x = L0 + 0.25; x < L1 - 0.2; x += 0.46) W.add(prism(MODILLION, 0.075).translate(x, cornice + 0.09, 0.075), stone, 'stone');
    } else if (b.cornice === 'dentil') {
      dentils(W, L0 + 0.06, L1 - 0.05, cornice + 0.135, stone);
    } else if (b.cornice === 'corbel') {
      // A dog-tooth course: bricks set diagonally under the corbelling.
      for (let x = L0 + 0.08; x < L1 - 0.05; x += 0.15) {
        const p = W.at(x, cornice - 0.06, 0);
        d.box(p[0], p[1], p[2], 0.075, 0.07, 0.075, new THREE.Color().setHSL(0.03, 0.4, 0.27 + rnd() * 0.05), 'stone', 0, W.yaw + PI / 4);
      }
      W.box(cx, cornice - 0.14, 0.012, w, 0.04, 0.024, 0x2e2a28, 'stone');
    }
    W.run(MOULD.coping, [[L0, 0], [L1, 0]], b.top, stone, 'stone');
    if (b.shop !== 'substation') downpipe(W, L0 + 0.64, cornice - 0.1, ground + 0.14);
    shopfront(b, L0, L1, cx);
  }
  // Gables where a building rises above its neighbour.
  for (let i = 0; i + 1 < BUILDINGS.length; i++) {
    const a = BUILDINGS[i], b = BUILDINGS[i + 1];
    const tall = a.top > b.top ? a : b, low = Math.min(a.top, b.top);
    const x = a.x1 + (tall === a ? -0.15 : 0.15);
    // Start the gable at the rear face of the upper-storey pier. Its
    // exposed end already covers the first 400 mm of the return.
    const front = FRONT + 0.4, back = FACE + 6.6;
    level.box(tall.wall, x, (low + tall.top) / 2, (front + back) / 2, 0.3, tall.top - low, back - front, { ...trim, uv: 2 });
    d.box(x, tall.top + 0.04, FACE + 3.3, 0.42, 0.08, 6.7, tall.trim, 'stone', 0.01);
  }

  // ---- Shopfronts ----
  // One trading name per shop. Face-lit acrylic for the late businesses,
  // enameled timber under the laundry and pharmacy fittings.
  const FASCIA = {
    mart: { text: 'Harbour Mart', font: 'bold PX sans-serif', cap: 0.194, face: hdr(0xf5f5e9, 1.26), kind: 'light', side: 0xd8d8d2 },
    noodle: { text: 'Nami Noodle Bar', font: 'bold PX serif', cap: 0.165, face: hdr(0xffcf95, 1.25), kind: 'light', side: 0x3a2418 },
    wash: { text: 'Washhouse', font: 'bold PX serif', cap: 0.173, face: 0x1f3f6e, kind: 'enamel', side: 0x1a3358 },
    pharmacy: { text: 'Harbour Chemist', font: 'bold PX serif', cap: 0.171, face: 0xe5e2d7, kind: 'enamel', side: 0xb5afa0 },
    grill: { text: 'Pier Grill', font: 'bold PX sans-serif', cap: 0.192, face: hdr(0xfff3dc, 1.21), kind: 'light', side: 0x7a1016 },
  };
  const letters = (W, f, x, y, z, dep = 0.022) => {
    const L = lettering(f.text, f.font, f.cap, dep);
    if (!L) return;
    W.add(L.face.translate(x, y, z), f.face, f.kind);
    W.add(L.sides.translate(x, y, z), f.side, 'enamel');
  };
  const SHOPP = {
    plinthCap: prof([0, 0], [0.03, 0], P.ovolo(0.03, 0, 0.045, 0.02, 2), [0.045, 0.03], P.cavetto(0.045, 0.03, 0.0, 0.07, 3), [0, 0.07]),
    base: prof([0, 0], [0.035, 0], P.torus(0.035, 0, 0.055, 0.02, 4), [0.025, 0.055], [0.025, 0.065], P.cavetto(0.025, 0.065, 0.0, 0.11, 3), [0, 0.11]),
    capital: prof([0, 0], [0.012, 0], P.torus(0.012, 0, 0.03, 0.01, 3), [0.006, 0.03], [0.006, 0.05], P.ovolo(0.006, 0.05, 0.05, 0.11, 4),
      [0.06, 0.11], [0.06, 0.16], [0.072, 0.16], [0.072, 0.19], [0, 0.19]),
    cornice: prof([0, 0], [0.02, 0], P.ovolo(0.02, 0, 0.08, 0.06, 4), [0.08, 0.07], [0.3, 0.07], [0.3, 0.17], [0.312, 0.17],
      P.recta(0.312, 0.17, 0.37, 0.24, 5), [0.37, 0.258], [0, 0.3]),
    bolection: prof([0.05, -0.03], [0.05, 0.004], P.cavetto(0.05, 0.004, 0.03, 0.03, 3), [0.012, 0.03], P.ovolo(0.012, 0.03, -0.006, 0.006, 2), [-0.006, -0.03]),
    sunk: prof([0.0, 0.0], [-0.012, -0.006], P.ovolo(-0.012, -0.006, -0.03, -0.02, 2), [-0.03, -0.03]),
    mullion: prof([-0.032, -0.05], [-0.032, 0.022], P.cavetto(-0.032, 0.022, -0.014, 0.045, 2), [0.014, 0.045], P.ovolo(0.014, 0.045, 0.032, 0.022, 2), [0.032, -0.05]),
    stallSill: prof([-0.06, 0.0], [0.07, -0.022], P.ovolo(0.07, -0.022, 0.085, -0.045, 2), [0.085, -0.07], [0.07, -0.075], [0.0, -0.075]),
  };
  const timber = { mart: 0x1d3a2b, noodle: 0x2a1a12, wash: 0x1f2f45, pharmacy: 0x183528, grill: 0x2a0d10 };

  // On the closed pharmacy the light washes the painted name.
  function pharmacyLamp(W, cx, fy) {
    const ty = fy + 0.29, tz = 0.31, tw = 3.5;
    W.box(cx, ty, tz, tw, 0.038, 0.056, 0x2b2f2d, 'powder', 0.004);
    W.box(cx, ty - 0.02, tz - 0.007, tw - 0.04, 0.002, 0.022, hdr(0xfff1dc, 1.25), 'light');
    for (const dx of [-1.5, 0, 1.5]) W.box(cx + dx, ty, 0.19, 0.012, 0.019, 0.184, 0x2b2f2d, 'powder');
  }

  // A continuous upright gets one short transom on either side.
  // Use this joint on both the shop row and the two return terraces.
  function shopFrame(W, positions, z, paint) {
    for (const [i, x] of positions.entries()) {
      W.bar(SHOPP.mullion, [x, 0.55], [x, 3.08], z, paint, 'enamel');
      if (i) W.bar(SHOPP.mullion, [positions[i - 1] + 0.032, 2.62], [x - 0.032, 2.62], z, paint, 'enamel');
    }
  }

  function shopfront(b, L0, L1, cx) {
    const W = S, zg = -0.14;
    if (b.shop === 'substation') return substation(b, L0, L1);
    const x0 = L0 + 0.55, x1 = L1 - 0.55, sw = x1 - x0;
    const paint = jitter(timber[b.shop], 0.03), stone = b.trim, rustic = b.quoins === 'rustic';
    // Pilasters: plinth, shaft with a sunk panel or rusticated blocks, a
    // capital and a scroll console flanking the fascia.
    for (const px of [L0 + 0.25, L1 - 0.25]) {
      // At adjoining shops the cap, base and plinth meet on the
      // party line. Return round the edge only at a free end.
      const left = px < cx && BUILDINGS.some(q => q.x0 === b.x1 && q.shop !== 'substation');
      const right = px > cx && BUILDINGS.some(q => q.x1 === b.x0 && q.shop !== 'substation');
      const outline = (r, z) => [
        ...(left ? [[L0, z]] : [[px - r, zg], [px - r, z]]),
        ...(right ? [[L1, z]] : [[px + r, z], [px + r, zg]]),
      ];
      const face = 0.14, path = outline(0.24, face), caps = [!left, !right];
      W.box(px, FOOT + 0.2, (zg + face + 0.03) / 2, 0.496, 0.4, face + 0.03 - zg, 0x2a2c2e, 'stone', 0.008);
      W.run(SHOPP.plinthCap, outline(0.248, face + 0.03), FOOT + 0.4, 0x2a2c2e, 'stone', caps);
      W.run(SHOPP.base, path, FOOT + 0.47, rustic ? stone : paint, rustic ? 'stone' : 'enamel', caps);
      const y0 = FOOT + 0.58, y1 = 2.96;
      if (rustic) {
        for (let y = y0, i = 0; y < y1 - 0.05; y += 0.3, i++) {
          const h = min(0.29, y1 - y - 0.01);
          W.block(rect(0.48, h, px, y + h / 2), zg + 0.01, face - zg - 0.02, 0.012, jitter(stone, 0.03), 'stone');
        }
      } else {
        W.box(px, (y0 + y1) / 2, (zg + face) / 2, 0.48, y1 - y0, face - zg, paint, 'enamel', 0.004);
        W.frame(SHOPP.sunk, px, (y0 + y1) / 2, 0.3, y1 - y0 - 0.3, face, paint, 'enamel');
        W.box(px, (y0 + y1) / 2, face - 0.031, 0.24, y1 - y0 - 0.36, 0.01, jitter(paint, 0.06), 'enamel');
      }
      W.run(SHOPP.capital, path, y1, rustic ? stone : paint, rustic ? 'stone' : 'enamel', caps);
      const cz = 0.0;
      W.add(consoleGeo(0.72, 0.3, 0.2, 4).translate(px, 3.14, cz), rustic ? stone : paint, rustic ? 'stone' : 'enamel');
      consoleScrolls(W, px, 3.14, cz, 0.72, 0.3, 0.2, rustic ? stone : paint, rustic ? 'stone' : 'enamel');
    }
    // Fascia board in a bolection frame, the sign and its raised name.
    const fw = L1 - L0 - 0.98, fy = 3.5;
    W.box(cx, fy, 0.05, fw, 0.68, 0.1, paint, 'enamel', 0.006);
    W.frame(SHOPP.bolection, cx, fy, fw, 0.68, 0.1, paint, 'enamel');
    const cardW = fw - 0.06;
    W.card(lit, b.shop, cx, fy, 0.101, cardW, 0.62, undefined, { wash: 0.34, pharmacy: 0.38 }[b.shop] ?? 0.46);
    letters(W, FASCIA[b.shop], cx, fy, 0.102);
    if (b.shop === 'pharmacy') pharmacyLamp(W, cx, fy);
    // Turn the profile in one sweep. Two straight cornices would put
    // overlapping horizontal ledges at both inside corners.
    // Stop each return at the outer face of the rail door jamb. The
    // matching cornice above the ticket desk ends at the other jamb.
    const cornicePath = [[max(L0, -END_WALL), 0], [min(L1, END_WALL), 0]];
    const paths = [cornicePath];
    const jamb = TRACK.halfGate + 0.15;
    for (const s of sides) if (s < 0 ? L0 < -END_WALL : L1 > END_WALL) {
      const x = s * END_WALL, end = FRONT - TRACK.z;
      const outer = [x, end - jamb];
      if (s < 0) cornicePath.unshift(outer);
      else cornicePath.push(outer);
      const inner = [[x, end + jamb], [x, FRONT - END_START]];
      paths.push(s > 0 ? inner : inner.reverse());
      const lip = (a, b) => drip(level, W.at(x - s * 0.38, 0, a), W.at(x - s * 0.38, 0, b), 4.094);
      lip(0.38, outer[1]);
      lip(end + jamb, FRONT - END_START);
    }
    const flashing = prof([0, 0.3], [0.37, 0.258], [0.37, 0.244], [0.38, 0.244], [0.38, 0.268], [0, 0.312]);
    for (const path of paths) {
      W.run(SHOPP.cornice, path, 3.85, stone, 'stone');
      W.run(flashing, path, 3.85, 0x4a4f52, 'metal');
    }
    drip(level, W.at(max(L0, -END_WALL + 0.38), 0, 0.38), W.at(min(L1, END_WALL - 0.38), 0, 0.38), 4.094);
    // Gooseneck lamps light the painted laundry board.
    if (b.shop === 'wash') for (const u of [0.22, 0.5, 0.78]) {
      const lx = cx - fw / 2 + u * fw, pts = [];
      // The crook leaves a saddle at the cornice and terminates inside
      // the shade. The diffuser sits just below its rolled edge.
      W.box(lx, 3.985, 0.306, 0.062, 0.064, 0.012, 0x1a1d1f, 'enamel', 0.005);
      for (let i = 0; i <= 10; i++) {
        const a = i * PI / 10;
        pts.push([lx, 3.985 + 0.17 * sin(a), 0.5 - 0.2 * cos(a)]);
      }
      W.pipe(pts, 0.008, 0x1a1d1f, 'enamel', 6, 12);
      W.turn(prof([0.019, 0], [0.019, -0.019], [0.084, -0.094], [0.086, -0.099], [0, -0.099]), lx, 3.985, 0.7, 0x1a1d1f, 'enamel', 12);
      W.turn(prof([0.07, -0.1], [0, -0.1]), lx, 3.985, 0.7, hdr(0xfff1d6, 2.3), 'light', 12);
    }

    const open = b.shop !== 'pharmacy';
    const door = b.shop === 'grill' ? x1 - 0.8 : x0 + 0.8;
    const mull = [x0, door - 0.55, door + 0.55, x1];
    for (let x = x0 + 1.6; x < x1 - 1.0; x += 1.6) if (abs(x - door) > 1.0) mull.push(x);
    mull.sort((p, q) => p - q);
    if (!open) return pharmacy(b, x0, x1, door, paint, stone);
    const pane = AWNINGS[b.shop] ? dryGlass : outGlass;
    // Frame: moulded mullions, transom and head rail over a stallriser.
    shopFrame(W, mull, zg, paint);
    W.box(cx, 3.12, zg, sw + 0.06, 0.08, 0.1, paint, 'enamel');
    for (let i = 0; i + 1 < mull.length; i++) {
      const a = mull[i], c = mull[i + 1], mid = (a + c) / 2;
      // Transom lights with a pair of glazing bars.
      glass(W, mid, 2.87, zg - 0.01, c - a - 0.06, 0.44, pane);
      for (const k of [-1, 1]) W.box(mid + k * (c - a) / 6, 2.87, zg + 0.012, 0.016, 0.44, 0.02, paint, 'enamel');
      if (abs(mid - door) < 0.1) continue;
      glass(W, mid, 1.59, zg - 0.01, c - a - 0.06, 2.0, pane);
      stallriser(b, a, c, paint, stone);
    }
    for (const [a, c] of [[x0, door - 0.55], [door + 0.55, x1]]) if (c - a > 0.05) W.run(SHOPP.stallSill, [[a - 0.02, zg], [c + 0.02, zg]], 0.58, stone, 'stone');
    doorway(b, door, paint, stone);
    signs(b, x0, x1, door, paint);
    interior(b, x0, x1, door, mull);
  }

  // Stallriser between two mullions: glazed tiles on the mart and grill,
  // a fielded timber panel on the others.
  function stallriser(b, a, c, paint, stone) {
    const W = S, zg = -0.14, y0 = FOOT, y1 = 0.555;
    if (b.shop === 'mart' || b.shop === 'grill') {
      // Glazed tiles in grout: one face each, its corner normals tipped out
      // so the glaze catches light like a cushioned edge, and street splash
      // dulling the lowest courses.
      W.box((a + c) / 2, (y0 + y1) / 2, zg - 0.025, c - a, y1 - y0, 0.05, 0x1a1a18, 'stone');
      const base = b.shop === 'mart' ? 0x3b8f63 : 0x8a2027, tw = 0.15, th = 0.075, pos = [], nor = [], col = [];
      const dirt = new THREE.Color(0x4a4036), k = 0.32;
      for (let y = y0 + 0.004, r = 0; y + th < y1 + 0.001; y += th, r++) {
        for (let x = a + (r % 2 ? tw / 2 : 0) - tw; x < c; x += tw) {
          const xa = max(a, x) + 0.002, xc = min(c, x + tw) - 0.002, ya = y + 0.002, yc = y + th - 0.002;
          if (xc - xa < 0.02) continue;
          const tile = jitter(base, 0.07);
          const corner = (px, py, sx, sy) => {
            pos.push(px, py, zg + 0.006);
            const l = hypot(sx * k, sy * k, 1);
            nor.push(sx * k / l, sy * k / l, 1 / l);
            const grime = 1 - min(1, max(0, (py - FOOT) / 0.15));
            col.push(...tile.clone().lerp(dirt, 0.55 * grime).toArray());
          };
          for (const [px, py, sx, sy] of [[xa, ya, -1, -1], [xc, ya, 1, -1], [xc, yc, 1, 1], [xa, ya, -1, -1], [xc, yc, 1, 1], [xa, yc, -1, 1]]) corner(px, py, sx, sy);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      W.add(g, 0xffffff, 'enamel');
    } else {
      W.box((a + c) / 2, (y0 + y1) / 2, zg - 0.025, c - a, y1 - y0, 0.05, paint, 'enamel');
      W.frame(SHOPP.sunk, (a + c) / 2, (y0 + y1) / 2 + 0.02, c - a - 0.16, y1 - y0 - 0.14, zg, paint, 'enamel');
      W.block(rect(c - a - 0.26, y1 - y0 - 0.24, (a + c) / 2, (y0 + y1) / 2 + 0.02), zg - 0.03, 0.04, 0.018, paint, 'enamel');
    }
  }

  // Recessed doorway: mosaic threshold, a marble step, panelled reveals,
  // the door with its furniture and a numbered fanlight.
  function doorway(b, door, paint, stone) {
    const W = S, zg = -0.14, zd = zg - 0.75, half = 0.52, aluminium = b.shop === 'mart' || b.shop === 'grill';
    const p = W.at(door, FOOT + 0.003, (zg + zd) / 2);
    print.shape(b.shop === 'noodle' ? 'mosaic1' : 'mosaic0', new THREE.PlaneGeometry(2 * half, zg - zd).rotateX(-PI / 2).rotateY(W.yaw).translate(...p));
    W.run(prof([0, 0], [0.02, 0], P.cavetto(0.02, 0.0, 0.0, 0.022, 2), [0, 0.022]), [[door - half, zg], [door + half, zg]], FOOT - 0.02, 0xd9d6cf, 'stone');
    // Reveals: stallriser panels and glass returning into the recess.
    for (const e of sides) {
      const q = W.at(door + e * half, 0, (zg + zd) / 2), rv = wallSpace(d, q[0], q[2], W.yaw - e * PI / 2);
      rv.box(0, (FOOT + 0.55) / 2, 0.02, 0.75, 0.55 - FOOT, 0.04, paint, 'enamel');
      rv.box(0, 0.58, 0.03, 0.75, 0.05, 0.08, stone, 'stone');
      glass(rv, 0, 1.6, 0.0, 0.7, 2.0, dryGlass);
      rv.box(0, 2.62, 0.02, 0.75, 0.06, 0.06, paint, 'enamel');
    }
    W.box(door, 2.66, (zg + zd) / 2, 2 * half, 0.04, zg - zd, 0xe8e4da, 'laminate');
    W.turn(prof([0.07, 0], [0.06, -0.025], [0, -0.03]), door, 2.64, (zg + zd) / 2, hdr(0xffe7c2, 2.2), 'light', 10);
    // The door: lining, leaf, glazing and furniture.
    W.frame(prof([0.05, -0.04], [0.05, 0], [0, 0], [0, -0.04]), door, (FOOT + 2.6) / 2, 0.96, 2.6 - FOOT, zd, paint, 'enamel');
    const dw = 0.9, dh = 2.32, dy = FOOT + 0.01 + dh / 2, dz = zd - 0.02;
    const head = dy + dh / 2, glassZ = dz - 0.03;
    for (const e of sides) W.box(door + e * 0.466, (FOOT + head) / 2, zd - 0.0325, 0.028, head - FOOT, 0.065, paint, 'enamel');
    W.box(door, (head + 2.6) / 2, zd - 0.0325, 0.96, 2.6 - head, 0.065, paint, 'enamel');
    if (aluminium) {
      W.frame(prof([0, -0.04], [0, 0], [-0.09, 0], [-0.09, -0.04]), door, dy, dw, dh, dz, 0x9ea4a7, 'metal');
      W.box(door, FOOT + 0.14, dz - 0.02, dw - 0.18, 0.2, 0.03, 0x9ea4a7, 'metal');
      glass(W, door, 1.36, glassZ, dw - 0.18, 2, dryGlass);
      const pull = door + (dw - 0.09) / 2;
      W.rod([pull, 0.75, dz + 0.07], [pull, 1.55, dz + 0.07], 0.016, 0xd2d6d8, 'metal', 10);
      for (const y of [0.8, 1.5]) W.rod([pull, y, dz], [pull, y, dz + 0.07], 0.011, 0xd2d6d8, 'metal', 8);
      W.card(print, 'stk6', door + 0.29, 1.3, glassZ + 0.001, 0.084, 0.055);
      if (b.shop === 'mart') W.card(print, 'martHours', door - 0.18, 1.55, glassZ + 0.001, 0.18, 0.06);
      else W.card(print, 'stk1', door - 0.2, 1.55, glassZ + 0.001, 0.16, 0.16);
    } else {
      W.frame(prof([0, -0.045], [0, 0], [-0.1, 0], [-0.1, -0.045]), door, dy, dw, dh, dz, paint, 'enamel');
      W.frame(SHOPP.sunk, door, FOOT + 0.45, dw - 0.32, 0.5, dz, paint, 'enamel');
      W.box(door, FOOT + 0.45, dz - 0.025, dw - 0.2, 0.7, 0.03, paint, 'enamel');
      W.box(door, FOOT + 0.86, dz - 0.01, dw - 0.2, 0.12, 0.04, paint, 'enamel');
      const bottom = FOOT + 0.92, top = head - 0.1;
      glass(W, door, (bottom + top) / 2, glassZ, dw - 0.2, top - bottom, dryGlass);
      W.box(door, (bottom + top) / 2, dz - 0.025, 0.02, top - bottom, 0.025, paint, 'enamel');
      // Brass letter plate with its hinged flap, knob and escutcheon.
      W.box(door, FOOT + 0.88, dz + 0.014, 0.3, 0.075, 0.008, 0xc7a55a, 'metal', 0.002);
      W.box(door, FOOT + 0.88, dz + 0.021, 0.25, 0.035, 0.006, 0xb89547, 'metal', 0.002);
      W.rod([door - 0.4, 1.05, dz], [door - 0.4, 1.05, dz + 0.06], 0.008, 0xc7a55a, 'metal', 8);
      W.rod([door - 0.4, 1.05, dz + 0.06], [door - 0.4, 1.05, dz + 0.075], 0.03, 0xc7a55a, 'metal', 12, 0.022);
      W.box(door - 0.4, 0.95, dz + 0.003, 0.03, 0.06, 0.006, 0xc7a55a, 'metal');
      W.card(print, 'stk1', door + 0.2, 1.62, glassZ + 0.001, 0.16, 0.16);
    }
    // Fanlight with gilt numerals over the door.
    glass(W, door, 2.87, zd + 0.01, 0.92, 0.42, dryGlass);
    const no = lettering(String(b.no), 'bold PX serif', 0.089, 0.004, 0.001);
    if (no) {
      W.add(no.face.translate(door, 2.87, zd + 0.01), 0xd4b25a, 'metal');
      W.add(no.sides.translate(door, 2.87, zd + 0.01), 0xa8873c, 'metal');
    }
  }

  // Stickers, lanterns and awnings.
  function signs(b, x0, x1, door, paint) {
    const W = S, zg = -0.14, iron = 0x17191b;
    const sticker = (id, x, y, s = 0.14, layer = print) => W.card(layer, id, x, y, zg - 0.009, s, s);
    const side = door < (x0 + x1) / 2 ? 1 : -1;
    // Leave the view through the windows open. Hours and pull notices
    // stay on the doors, payment and safety marks beside the entrance.
    const plates = { mart: ['stk0'], noodle: ['stk3'], wash: ['stk2'], grill: ['stk3'] }[b.shop];
    plates.forEach((id, i) => sticker(id, door + side * (0.82 + i * 0.13), 1.42, 0.105));
    if (b.shop === 'noodle') for (const lx of [door - 0.75, door + 0.75]) {
      // Silk lanterns: red panels bulging between fourteen gilt ribs, lit
      // from inside so the cloth glows most at the waist; gilt collars top
      // and bottom and a tassel on a bead.
      W.rod([lx, 3.12, 0.0], [lx, 3.12, 0.34], 0.01, iron, 'paint', 6);
      W.rod([lx, 3.12, 0.34], [lx, 2.949, 0.34], 0.004, iron, 'metal', 4);
      const radius = t => 0.035 + 0.13 * sin(PI * t) ** 0.8, body = [];
      for (let i = 8; i >= 0; i--) { const t = i / 8; body.push([radius(t), -0.42 * t, i > 0 && i < 8]); }
      const g = lathe(body, 28, { flutes: 14, depth: 0.045, phase: PI / 14 });
      const p = g.attributes.position, glow = [], silk = new THREE.Color(0xb8231a);
      for (let i = 0; i < p.count; i++) {
        const t = min(1, max(0, -p.getY(i) / 0.42));
        // The seam behind a brass rib has two layers of fabric. Keep
        // the centre of the lit cloth red even under the night meter.
        const bulge = (hypot(p.getX(i), p.getZ(i)) / radius(t) - 0.955) / 0.09;
        const k = 0.76 * (0.28 + 0.72 * sin(PI * t)) * (0.76 + 0.24 * bulge);
        glow.push(silk.r * k, silk.g * k, silk.b * k);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(glow, 3));
      W.add(g.translate(lx, 2.94, 0.34), 0xffffff, 'light');
      for (let k = 0; k < 14; k++) {
        const a = ((2 * k + 1) * PI) / 14, rib = [];
        for (let i = 0; i <= 8; i++) { const t = i / 8, r = radius(t) * 0.955 + 0.003; rib.push([lx + r * sin(a), 2.94 - 0.42 * t, 0.34 + r * cos(a)]); }
        W.pipe(rib, 0.0025, 0xc9a24a, 'metal', 3, 8);
      }
      for (const [y, r] of [[2.94, 0.05], [2.52, 0.05]]) W.turn(prof([r, -0.018], [r + 0.008, -0.012], [r + 0.008, 0.012], [r, 0.018]), lx, y, 0.34, 0xc9a24a, 'metal', 14);
      W.turn(prof([0, -0.03], [0.016, -0.022, 1], [0.018, -0.01], [0.006, 0.006]), lx, 2.5, 0.34, 0xc9a24a, 'metal', 10);
      W.turn(prof([0.012, 0], [0.03, -0.17, 1], [0, -0.175]), lx, 2.47, 0.34, 0xc8291c, 'leaf', 12, { flutes: 12, depth: 0.25 });
    }
    // Canvas awnings over three of the windows.
    const stripes = AWNINGS[b.shop];
    if (stripes) {
      const [a, c] = door < (x0 + x1) / 2 ? [door + 0.75, x1 - 0.05] : [x0 + 0.05, door - 0.75];
      awning(a, c, 3.06, 1.25, 0.62, stripes);
    }
  }
  function awning(a, c, y, proj, drop, [c1, c2]) {
    // Folding-arm awning: cloth sags between the roller and the front bar,
    // more at mid-span, and ends in a scalloped valance.
    const W = S, z0 = 0.12, len = c - a, nv = 8, sw = len / round(len / 0.25);
    W.run(prof([0, 0], [0.12, 0], P.ovolo(0.12, 0, 0.17, 0.06, 3), [0.17, 0.13], [0, 0.15]), [[a - 0.04, 0.0], [c + 0.04, 0.0]], y - 0.04, 0xd9dad4, 'enamel');
    const pos = [], col = [], idx = [];
    const yf = y - drop;
    const at = (u, v) => {
      const sag = 0.06 * sin(PI * v) * (0.6 + 0.4 * sin(PI * (u - a) / len));
      return [u, y - (y - yf) * v - sag, z0 + proj * v];
    };
    let n = 0;
    for (let s = 0; a + s * sw < c - 0.001; s++) {
      const ua = a + s * sw, ub = ua + sw, colr = new THREE.Color(s % 2 ? c2 : c1);
      for (let j = 0; j <= nv; j++) for (const u of [ua, ub]) {
        pos.push(...at(u, j / nv));
        const k = 0.9 + 0.1 * (j / nv);
        col.push(colr.r * k, colr.g * k, colr.b * k);
      }
      for (let j = 0; j < nv; j++) { const q = n + j * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      n += (nv + 1) * 2;
      // Valance: one scallop per stripe.
      const base = n;
      for (let i = 0; i <= 4; i++) {
        const u = ua + (i / 4) * sw, dip = 0.05 * sqrt(max(0, 1 - ((i / 4) * 2 - 1) ** 2));
        pos.push(u, yf, z0 + proj, u, yf - 0.17 - dip, z0 + proj);
        col.push(colr.r, colr.g, colr.b, colr.r * 0.85, colr.g * 0.85, colr.b * 0.85);
      }
      for (let i = 0; i < 4; i++) { const q = base + i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      n += 10;
    }
    W.add(geometry(pos, idx, col), 0xffffff, 'leaf');
    drip(level, W.at(a, 0, z0 + proj), W.at(c, 0, z0 + proj), yf - 0.17);
    for (const u of [a, c]) drip(level, W.at(u, 0, z0 + proj * 0.5), W.at(u, 0, z0 + proj), (y + yf) / 2 - 0.08);
    W.rod([a - 0.02, yf, z0 + proj - 0.01], [c + 0.02, yf, z0 + proj - 0.01], 0.022, 0xd9dad4, 'enamel', 8);
    for (const u of [a + 0.3, c - 0.3]) {
      const elbow = [u + 0.12, y - 0.34 - drop * 0.4, z0 + proj * 0.5];
      W.box(u, y - 0.38, 0.03, 0.08, 0.16, 0.06, 0x9aa0a2, 'metal', 0.01);
      W.rod([u, y - 0.4, 0.06], elbow, 0.016, 0xbfc3c4, 'metal', 6);
      W.rod(elbow, [u, yf - 0.01, z0 + proj - 0.02], 0.016, 0xbfc3c4, 'metal', 6);
      W.rod([elbow[0], elbow[1] - 0.03, elbow[2]], [elbow[0], elbow[1] + 0.03, elbow[2]], 0.026, 0x8a9092, 'metal', 8);
    }
  }

  // Corrugated roller shutter: the atlas card wrapped over curved laths,
  // a shutter box above, guide channels and a padlocked bottom rail.
  function shutter(W, id, a, c, y0, y1, z) {
    const h = y1 - y0, laths = round(h / 0.077), pitch = h / laths;
    const g = new THREE.PlaneGeometry(c - a, h, 1, laths * 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (((p.getY(i) + h / 2) / pitch) % 1 + 1) % 1;
      p.setZ(i, 0.009 * sin(PI * t) ** 0.6 - 0.003);
    }
    g.computeVertexNormals();
    print.shape(id, g.translate((a + c) / 2, (y0 + y1) / 2, z).applyMatrix4(W.m), [0, 0, min(1, (c - a) / 5), 1]);
    W.run(prof([0, 0], [0.13, 0], P.ovolo(0.13, 0, 0.2, 0.1, 4), [0.2, 0.26], [0, 0.26]), [[a - 0.05, z - 0.02], [c + 0.05, z - 0.02]], y1, 0x80868a, 'paint');
    for (const e of [a, c]) {
      W.box(e, (y0 + y1) / 2, z - 0.005, 0.05, h, 0.012, 0x5d6367, 'metal');
      for (const k of sides) W.box(e + k * 0.03, (y0 + y1) / 2, z + 0.012, 0.01, h, 0.035, 0x5d6367, 'metal');
    }
    W.box((a + c) / 2, y0 + 0.04, z + 0.012, c - a - 0.04, 0.07, 0.03, 0x9aa0a3, 'metal', 0.006);
    W.box((a + c) / 2, y0 + 0.008, z + 0.01, c - a - 0.04, 0.016, 0.025, 0x151618, 'laminate');
    for (const u of [a + 0.35, c - 0.35]) {
      W.box(u, y0 + 0.05, z + 0.032, 0.05, 0.06, 0.012, 0x6b7074, 'metal');
      W.add(new THREE.TorusGeometry(0.016, 0.004, 4, 10, PI).translate(u, y0 + 0.03, z + 0.045), 0xc0c4c6, 'metal');
      W.box(u, y0 + 0.012, z + 0.045, 0.042, 0.036, 0.018, 0xb38f3e, 'metal', 0.005);
    }
  }

  function pharmacy(b, x0, x1, door, paint, stone) {
    // Closed for the night: shutters down in their guides, the cash machine
    // set into a rusticated stone pier between them, the green cross lit.
    const W = S, zg = -0.14, atm = door + 1.6, oy0 = 0.79, oy1 = 1.87, half = 0.38;
    W.box(atm, FOOT + 0.2, 0.01, 1.04, 0.4, 0.34, 0x2a2c2e, 'stone', 0.008);
    for (let y = FOOT + 0.4; y < 3.09;) {
      const h = min(0.27, 3.1 - y), c = jitter(stone, 0.04);
      if (y + h > oy0 + 0.01 && y < oy1 - 0.01) for (const e of sides) W.box(atm + e * (half + 0.06), y + h / 2, 0.01, 0.12, h - 0.012, 0.3, c, 'stone', 0.01);
      else W.box(atm, y + h / 2, 0.01, 1.0, h - 0.012, 0.3, c, 'stone', 0.01);
      y += h;
    }
    for (const [a, c, k] of [[x0, atm - 0.5, 0], [atm + 0.5, x1, 1]]) shutter(W, 'shutter' + k, a, c, FOOT, 2.86, zg + 0.06);
    // The cash machine in its recess: a brushed steel surround, a hooded
    // screen, a keypad between privacy cheeks, a card reader with its lit
    // throat, the receipt slot and the cash shutter in a steel bezel.
    const az = 0.05, ac = (oy0 + oy1) / 2, steel = 0xa4aaae, slot = 0x0b0c0d, go = hdr(0x46f08c, 1.4);
    W.box(atm, ac, az - 0.01, 2 * half, oy1 - oy0, 0.02, 0x2b3036, 'enamel');
    W.frame(prof([0, 0], [0, 0.022], [-0.035, 0.022], [-0.035, 0]), atm, ac, 2 * half, oy1 - oy0, az + 0.012, steel, 'stainless');
    W.card(lit, 'atm', atm, 1.47, az + 0.003, 0.44, 0.44);
    W.box(atm, 1.72, az + 0.05, 0.6, 0.02, 0.1, 0x1d2024, 'enamel', 0.006);
    for (const e of sides) W.box(atm + e * 0.29, 1.47, az + 0.05, 0.02, 0.5, 0.1, 0x1d2024, 'enamel', 0.006);
    W.box(atm, 1.705, az + 0.09, 0.5, 0.008, 0.02, hdr(0xdfefff, 1.4), 'light');
    W.box(atm, 1.15, az + 0.04, 0.5, 0.03, 0.08, steel, 'stainless', 0.008);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) W.box(atm - 0.06 + j * 0.05, 1.06 - i * 0.04, az + 0.006, 0.038, 0.03, 0.012, 0xb7bdc2, 'metal', 0.004);
    for (const x of [-0.105, 0.085]) W.box(atm + x, 1.0, az + 0.03, 0.008, 0.16, 0.05, steel, 'stainless', 0.003);
    W.box(atm + 0.18, 1.04, az + 0.022, 0.11, 0.055, 0.045, 0x1a1c1e, 'powder', 0.012);
    W.box(atm + 0.18, 1.04, az + 0.046, 0.08, 0.007, 0.004, go, 'light');
    W.box(atm - 0.2, 1.04, az + 0.006, 0.1, 0.014, 0.012, slot, 'enamel', 0.003);
    W.box(atm, 0.9, az + 0.012, 0.36, 0.075, 0.024, steel, 'stainless', 0.01);
    W.box(atm, 0.9, az + 0.025, 0.3, 0.026, 0.004, slot, 'enamel');
    W.box(atm, 0.947, az + 0.004, 0.07, 0.006, 0.004, go, 'light');
    // One pharmacy cross parallel to the street. It stays unlit while
    // the shutters are down. Two stays transfer its load to the pier.
    const bx = x1 - 0.33, by = 3.07, bz = 0.42;
    W.box(bx, by, 0.04, 0.07, 0.32, 0.024, 0x2b2f33, 'metal', 0.004);
    for (const j of sides) W.rod([bx, by + j * 0.105, 0.03], [bx, by + j * 0.105, bz - 0.18], 0.011, 0x2b2f33, 'metal', 8);
    W.box(bx, by, bz, 0.047, 0.4, 0.4, 0x15181b, 'enamel', 0.009);
    for (const e of sides) {
      const p = W.at(bx + e * 0.024, by, bz);
      print('cross', p[0], p[1], p[2], 0.378, 0.378, W.yaw + e * PI / 2);
    }
  }

  function substation(b, L0, L1) {
    // Brick ground floor on a blue engineering-brick plinth, louvred steel
    // doors set back in their openings under stone lintels, the enamel plate
    // and warning signs, conduits down into the yard.
    const W = S, x0 = L0 + 0.55, x1 = L1 - 0.55, doors = [-15.0, -10.6, -6.2], dw = 2.44, dh = 2.3, dy = FOOT + dh / 2, zd = -0.1;
    const spans = [];
    let a = x0;
    for (const u of doors) { spans.push([a, u - dw / 2]); a = u + dw / 2; }
    spans.push([a, x1]);
    const brick = (a, c, y0, y1) => level.box(b.wall, -(a + c) / 2, (y0 + y1) / 2, FRONT + 0.2, c - a, y1 - y0, 0.4, { ...trim, uv: 2 });
    for (const [a, c] of spans) brick(a, c, FOOT, 3.1);
    for (const u of doors) brick(u - dw / 2, u + dw / 2, FOOT + dh, 3.1);
    for (const x of [L0 + 0.27, L1 - 0.27]) W.box(x, (FOOT + ground) / 2, 0.0, 0.54, ground - FOOT, 0.3, b.trim, 'stone', 0.015);
    for (const [a, c] of spans) {
      W.box((a + c) / 2, FOOT + 0.25, 0.012, c - a, 0.5, 0.024, 0x2b3038, 'stone', 0.004);
      W.run(prof([0, 0], [0.03, 0], P.ovolo(0.03, 0, 0.0, 0.04, 3), [0, 0.04]), [[a, 0], [c, 0]], FOOT + 0.5, 0x2b3038, 'stone');
    }
    W.run(MOULD.string, [[L0, 0], [L1, 0]], 3.95, b.trim, 'stone');
    for (const u of doors) {
      for (const e of sides) W.card(print, 'louvre', u + e * 0.6, dy, zd, 1.18, dh - 0.04);
      W.frame(prof([0, 0], [0, 0.04], [-0.07, 0.04], [-0.07, 0]), u, dy, dw, dh, zd - 0.02, 0x2e3532, 'metal');
      W.box(u, dy, zd + 0.012, 0.05, dh - 0.1, 0.024, 0x2e3532, 'metal');
      for (const e of sides) for (const y of [0.45, 1.25, 2.05]) W.rod([u + e * 1.13, y - 0.07, zd + 0.015], [u + e * 1.13, y + 0.07, zd + 0.015], 0.016, 0x262a29, 'metal', 8);
      W.block(rect(dw + 0.36, 0.24, u, FOOT + dh + 0.12), 0, 0.03, 0.01, b.trim, 'stone');
      // Hasp and padlock on the meeting stiles.
      W.box(u + 0.08, 1.13, zd + 0.03, 0.12, 0.05, 0.012, 0x4b5154, 'metal');
      W.add(new THREE.TorusGeometry(0.018, 0.005, 4, 10, PI).translate(u + 0.08, 1.085, zd + 0.045), 0xc0c4c6, 'metal');
      W.box(u + 0.08, 1.065, zd + 0.045, 0.048, 0.044, 0.02, 0xb38f3e, 'metal', 0.005);
      W.card(print, 'danger', u - 0.6, 1.6, zd + 0.004, 0.24, 0.3);
    }
    W.card(print, 'substation', -17.75, 1.86, 0.004, 0.8, 0.2);

    for (const x of [-8.35, -12.8, -16.55]) {
      W.rod([x, FOOT, 0.1], [x, 2.9, 0.1], 0.05, 0x6d7375, 'metal', 10);
      W.box(x, 2.92, 0.1, 0.2, 0.2, 0.16, 0x6d7375, 'metal', 0.01);
      for (let y = 0.5; y < 2.8; y += 0.6) W.add(new THREE.TorusGeometry(0.055, 0.008, 4, 10, PI).rotateX(PI / 2).translate(x, y, 0.1), 0x9aa0a2, 'metal');
    }
    // Floodlight over the yard.
    W.box(-12.8, 3.0, 0.25, 0.42, 0.26, 0.2, 0x2a2f33, 'enamel', 0.03);
    for (let k = -3; k <= 3; k++) W.box(-12.8 + k * 0.05, 3.15, 0.25, 0.012, 0.04, 0.18, 0x2a2f33, 'enamel');
    W.box(-12.8, 2.86, 0.27, 0.34, 0.02, 0.1, hdr(0xe9f2ff, 3.2), 'light');
    W.rod([-12.8, 3.1, 0.0], [-12.8, 3.1, 0.18], 0.02, 0x2a2f33, 'metal', 6);
  }

  // ---- Shop interiors ----
  const BRANDS = [0xc8102e, 0x0a3d91, 0xf2b705, 0x1e7b34, 0xe86a10, 0x6b2c91, 0xf3efe6, 0x1b1b1b, 0x8a5a2b, 0x0f8fb3, 0xd6336c, 0x7cb518];
  // Shop floors: one quad each over a small repeating tile texture, tinted
  // per shop. The quads are gathered and drawn as one mesh at the end.
  const floors = [];
  const tileFloor = (W, x0, x1, z0, z1, y, size, tint) => {
    const g = new THREE.PlaneGeometry(x1 - x0, abs(z1 - z0)).rotateX(-PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv, col = [];
    for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / (8 * size), p.getZ(i) / (8 * size)); col.push(...new THREE.Color(tint).toArray()); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    floors.push(g.applyMatrix4(W.m));
  };
  const finishFloors = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const v = 176 + floor(rnd() * 32);
      x.fillStyle = `rgb(${v},${v},${v - 4})`; x.fillRect(i * 32, j * 32, 32, 32);
      for (let k = 0; k < 14; k++) { x.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'; x.fillRect(i * 32 + rnd() * 30, j * 32 + rnd() * 30, 2, 2); }
    }
    x.fillStyle = '#57534d';
    for (let i = 0; i < 8; i++) { x.fillRect(i * 32, 0, 2, 256); x.fillRect(0, i * 32, 256, 2); }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    const material = new THREE.MeshStandardMaterial({ name: 'tideway-street-floors', map, vertexColors: true, roughness: 0.32, metalness: 0 });
    const mesh = new THREE.Mesh(mergeGeometries(floors), material);
    mesh.name = 'tideway-street-floors';
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    level.group.add(mesh);
  };
  // A run of shelf stock: cartons printed from the pack atlas, cans, and
  // bottles with their labels. Each stands up to 10 mm either side of its
  // line and cartons turn up to 5 degrees; a few are knocked over, and
  // about one run in seven has sold out, leaving the shelf bare.
  // A shelf is stocked by category, as a shop plans it: mix holds the
  // shares of cartons and of cartons plus cans, the rest bottles. Facings
  // run wider, and a carton's sides take its front's colour. The draws of
  // the old mixed shelf are still taken from the street's sequence, so the
  // buildings after the shop keep their dressing.
  const DRY = new Proxy({}, { get: (t, k) => (k === 'm' ? new THREE.Matrix4() : () => {}) });
  function stockShelf(W, xa, xb, y, zf, depth, hmax, mix) {
    const s0 = seed;
    stockDraws(DRY, xa, xb, y, zf, depth, hmax);
    const s1 = seed;
    seed = (s0 * 48271) % 2147483647 || 1;
    stock(W, xa, xb, y, zf, depth, hmax, mix);
    seed = s1;
  }
  // Shelf stock as a night shop has it near closing: facings of different
  // packs, sizes and depths, some pulled forward to the edge, some sold down
  // so the next pack stands back in the shelf, gaps where a line has sold
  // out, and a pack or two knocked over. Cartons carry printed fronts, snack
  // bags slump as pillows, tins and cans have labels and rims, jars lids.
  function stock(W, xa, xb, y, zf, depth, hmax, mix = null) {
    const back = () => 0.012 + (rnd() - 0.5) * 0.02;
    const [cartons, cans] = mix ?? [0.5, 0.82];
    // How far a facing's front pack stands back: most at the edge, some
    // pulled right forward, some sold down to a pack well back.
    const setback = room => { const r = rnd(); return r < 0.14 ? -0.006 : r < 0.32 ? room * (0.3 + 0.6 * rnd()) : back(); };
    // A carton's printed front, turned with its box.
    const front = (cx, cy, zc, w, h, bd, ry, crop, lying) => {
      if (W === DRY) return;
      const g = new THREE.PlaneGeometry(w, h);
      if (lying) g.rotateZ(PI / 2);
      print.shape('packs', g.translate(0, 0, bd / 2 + 0.0015).rotateY(ry).translate(cx, cy, zc).applyMatrix4(W.m), crop);
    };
    // A snack bag standing up: a foil pillow, crimped flat top and bottom,
    // slumped a little to one side, its printed face toward the aisle.
    const bag = (cx, cz, w, h, dep, col, crop, lean) => {
      if (W === DRY) return;
      const face = e => {
        const g = new THREE.PlaneGeometry(w, h, 6, 8), q = g.attributes.position;
        for (let i = 0; i < q.count; i++) {
          const u = q.getX(i) / (w / 2), v = q.getY(i) / (h / 2);
          const puff = sqrt(max(0, 1 - u * u)) * max(0, 1 - v ** 8);
          q.setXYZ(i, q.getX(i) * (1 - 0.06 * puff) + lean * (v + 1) * h * 0.08, q.getY(i) * (1 - 0.03 * u * u), e * (0.002 + puff * dep / 2));
        }
        if (e < 0) g.rotateY(PI).scale(-1, 1, -1);
        g.computeVertexNormals();
        return g.translate(cx, y + h / 2, cz);
      };
      print.shape('packs', face(1).applyMatrix4(W.m), crop);
      W.add(face(-1), col, 'laminate');
    };
    let x = xa + 0.01;
    while (x < xb - 0.05) {
      if (rnd() < 0.18) { x += 0.06 + rnd() * 0.24; continue; }
      const type = rnd(), col = new THREE.Color(pick(BRANDS)).multiplyScalar(0.5 + rnd() * 0.35), n = (mix ? 2 : 1) + floor(rnd() * 4);
      if (type < cartons) {
        const crop = [floor(rnd() * 16) / 16, 0, 1 / 16, 1];
        if (mix) col.set(BRANDS[round(crop[0] * 16) % 12]).multiplyScalar(0.75);
        if (rnd() < 0.3 && W !== DRY) {
          // Snack bags.
          const bw = 0.11 + rnd() * 0.07, bh = min(hmax, 0.17 + rnd() * 0.1), dep = 0.05 + rnd() * 0.03;
          for (let k = 0; k < n && x + bw < xb; k++) {
            bag(x + bw / 2, zf - dep / 2 - 0.006 - setback(depth - dep), bw, bh, dep, col, crop, (rnd() - 0.5) * 0.6);
            x += bw * (0.8 + 0.1 * rnd());
          }
        } else {
          const bw = 0.05 + rnd() * 0.08, bh = min(hmax, 0.08 + rnd() * 0.2), bd = depth * (0.4 + rnd() * 0.55);
          for (let k = 0; k < n && x + bw < xb; k++) {
            const ry = (rnd() - 0.5) * 0.1, zc = zf - bd / 2 - setback(depth - bd);
            if (rnd() < 0.08 && bh > 1.3 * bw && x + bh < xb) {
              // Knocked over onto its side.
              W.box(x + bh / 2, y + bw / 2, zc, bh, bw, bd, col, 'laminate', 0, ry);
              front(x + bh / 2, y + bw / 2, zc, bw, bh, bd, ry, crop, true);
              x += bh + 0.006;
            } else {
              W.box(x + bw / 2, y + bh / 2, zc, bw, bh, bd, col, 'laminate', 0, ry);
              front(x + bw / 2, y + bh / 2, zc, bw, bh, bd, ry, crop, false);
              x += bw + 0.004 + rnd() * 0.01;
            }
          }
        }
      } else if (type < cans) {
        // Drinks cans, food tins or squat jars, each with its label.
        const kind = rnd(), jar = kind > 0.72, tin = !jar && kind > 0.45;
        const r = jar ? 0.036 + rnd() * 0.012 : tin ? 0.037 : 0.032, h = min(hmax, jar ? 0.09 + rnd() * 0.07 : tin ? 0.11 : rnd() < 0.5 ? 0.115 : 0.165);
        const label = new THREE.Color(pick([0xf3efe6, 0xe9e1cc, 0xd8c48a, 0xc8102e, 0x1e7b34])), lid = new THREE.Color(pick([0xc9cdd0, 0xd0a83a, 0x1b1b1b, 0xc8102e]));
        for (let k = 0; k < 2 * n && x + 2 * r < xb; k++, x += 2 * r + 0.003 + rnd() * 0.006) {
          const cz = zf - r - setback(depth - 2 * r);
          if (jar) {
            W.turn(prof([0, 0], [r, 0], [r, h * 0.82], [r * 0.86, h * 0.88], [r * 0.86, h * 0.9], [0, h * 0.9]), x + r, y, cz, col.clone().multiplyScalar(0.7), 'glass', 10);
            W.turn(prof([r + 0.001, h * 0.25], [r + 0.001, h * 0.7]), x + r, y, cz, label, 'laminate', 10);
            W.rod([x + r, y + h * 0.88, cz], [x + r, y + h, cz], r * 0.9, lid, 'laminate', 10);
          } else {
            W.rod([x + r, y, cz], [x + r, y + h, cz], r, tin ? 0xb7bcc0 : col, 'laminate', 8);
            W.turn(prof([r + 0.0008, h * (tin ? 0.08 : 0.2)], [r + 0.0008, h * (tin ? 0.92 : 0.78)]), x + r, y, cz, tin ? label : col.clone().lerp(label, 0.35), 'laminate', 8);
            W.rod([x + r, y + h, cz], [x + r, y + h + 0.004, cz], r * 0.92, 0xc9cdd0, 'metal', 8);
          }
        }
      } else {
        // Soft drinks in tinted bottles, sauces and oils in coloured ones;
        // each with a label band and a cap.
        const r = 0.032 + rnd() * 0.012, h = min(hmax, 0.22 + rnd() * 0.1), soft = rnd() < 0.55;
        const bottle = prof([0, 0], [r, 0], [r, h * 0.58], P.cavetto(r, h * 0.58, r * 0.38, h * 0.82, 3), [r * 0.38, h * 0.95], [r * 0.42, h * 0.95], [r * 0.42, h], [0, h]);
        const cap = new THREE.Color(pick([0xe8e8e8, 0xc8102e, 0x1b1b1b, 0xf2b705])), label = soft ? col : new THREE.Color(pick([0xf3efe6, 0xe9e1cc, 0xd8c48a]));
        for (let k = 0; k < n && x + 2 * r < xb; k++, x += 2 * r + 0.004 + rnd() * 0.006) {
          const bz = zf - r - setback(depth - 2 * r);
          W.turn(bottle, x + r, y, bz, soft ? 0x7fb3d5 : col, soft ? 'glass' : 'laminate', 7);
          W.turn(prof([r + 0.0015, h * 0.35], [r + 0.0015, h * 0.55]), x + r, y, bz, label, 'laminate', 7);
          W.rod([x + r, y + h * 0.95, bz], [x + r, y + h + 0.004, bz], r * 0.45, cap, 'laminate', 7);
        }
      }
      x += 0.008 + rnd() * 0.025;
    }
    // A 39 mm data strip on the shelf edge with a price ticket under each
    // line, its price printed dark, the offers on yellow or red card, and
    // now and then a wobbler on a clear stalk.
    W.box((xa + xb) / 2, y - 0.02, zf + 0.012, xb - xa, 0.039, 0.008, 0xe4e6e3, 'laminate');
    for (let t = xa + 0.04 + rnd() * 0.08; t < xb - 0.05; t += 0.12 + rnd() * 0.16) {
      const offer = rnd(), card = offer < 0.18 ? 0xf6d23a : offer < 0.26 ? 0xd8202c : 0xfbfbf8;
      W.box(t, y - 0.02, zf + 0.0165, 0.056, 0.032, 0.002, card, 'laminate');
      W.box(t + 0.008, y - 0.024, zf + 0.018, 0.028, 0.011, 0.001, offer >= 0.18 && offer < 0.26 ? 0xffffff : 0x1d1d1d, 'laminate');
      W.box(t - 0.014, y - 0.011, zf + 0.018, 0.022, 0.004, 0.001, 0x5a5a5a, 'laminate');
      if (offer < 0.07 && W !== DRY) {
        W.box(t, y - 0.004, zf + 0.05, 0.004, 0.004, 0.07, 0xdde4e6, 'glass');
        W.box(t, y + 0.03, zf + 0.085, 0.07, 0.07, 0.002, offer < 0.035 ? 0xf6d23a : 0xd8202c, 'laminate', 0, 0.2);
      }
    }
  }
  // The old shelf's draws, run dry so the street's sequence is unchanged.
  function stockDraws(W, xa, xb, y, zf, depth, hmax, mix = null) {
    const back = () => 0.012 + (rnd() - 0.5) * 0.02;
    const [cartons, cans] = mix ?? [0.5, 0.82];
    // A carton's printed front, turned with its box.
    const front = (cx, cy, zc, w, h, bd, ry, crop, lying) => {
      if (W === DRY) return;
      const g = new THREE.PlaneGeometry(w, h);
      if (lying) g.rotateZ(PI / 2);
      print.shape('packs', g.translate(0, 0, bd / 2 + 0.0015).rotateY(ry).translate(cx, cy, zc).applyMatrix4(W.m), crop);
    };
    let x = xa + 0.01;
    while (x < xb - 0.05) {
      if (rnd() < 0.15) { x += 0.06 + rnd() * 0.2; continue; }
      const type = rnd(), col = new THREE.Color(pick(BRANDS)).multiplyScalar(0.5 + rnd() * 0.35), n = (mix ? 2 : 1) + floor(rnd() * 4);
      if (type < cartons) {
        const bw = 0.05 + rnd() * 0.07, bh = min(hmax, 0.1 + rnd() * 0.16), bd = depth * (0.55 + rnd() * 0.4), crop = [floor(rnd() * 16) / 16, 0, 1 / 16, 1];
        if (mix) col.set(BRANDS[round(crop[0] * 16) % 12]).multiplyScalar(0.75);
        for (let k = 0; k < n && x + bw < xb; k++) {
          const ry = (rnd() - 0.5) * 0.17, zc = zf - bd / 2 - back();
          if (rnd() < 0.1 && bh > 1.3 * bw && x + bh < xb) {
            // Knocked over onto its side.
            W.box(x + bh / 2, y + bw / 2, zc, bh, bw, bd, col, 'laminate', 0, ry);
            front(x + bh / 2, y + bw / 2, zc, bw, bh, bd, ry, crop, true);
            x += bh + 0.006;
          } else {
            W.box(x + bw / 2, y + bh / 2, zc, bw, bh, bd, col, 'laminate', 0, ry);
            front(x + bw / 2, y + bh / 2, zc, bw, bh, bd, ry, crop, false);
            x += bw + 0.004 + rnd() * 0.008;
          }
        }
      } else if (type < cans) {
        const r = 0.032, h = min(hmax, rnd() < 0.5 ? 0.115 : 0.165);
        for (let k = 0; k < 2 * n && x + 2 * r < xb; k++, x += 2 * r + 0.003 + rnd() * 0.004) {
          const cz = zf - r - back();
          W.rod([x + r, y, cz], [x + r, y + h, cz], r, col, 'laminate', 6);
        }
      } else {
        // Soft drinks in tinted bottles, sauces and oils in coloured ones;
        // each with a label band and a cap.
        const r = 0.032 + rnd() * 0.012, h = min(hmax, 0.22 + rnd() * 0.1), soft = rnd() < 0.55;
        const bottle = prof([0, 0], [r, 0], [r, h * 0.58], P.cavetto(r, h * 0.58, r * 0.38, h * 0.82, 3), [r * 0.38, h * 0.95], [r * 0.42, h * 0.95], [r * 0.42, h], [0, h]);
        const cap = new THREE.Color(pick([0xe8e8e8, 0xc8102e, 0x1b1b1b, 0xf2b705])), label = soft ? col : new THREE.Color(pick([0xf3efe6, 0xe9e1cc, 0xd8c48a]));
        for (let k = 0; k < n && x + 2 * r < xb; k++, x += 2 * r + 0.004 + rnd() * 0.006) {
          const bz = zf - r - back();
          W.turn(bottle, x + r, y, bz, soft ? 0x7fb3d5 : col, soft ? 'glass' : 'laminate', 7);
          W.turn(prof([r + 0.0015, h * 0.35], [r + 0.0015, h * 0.55]), x + r, y, bz, label, 'laminate', 7);
          W.rod([x + r, y + h * 0.95, bz], [x + r, y + h + 0.004, bz], r * 0.45, cap, 'laminate', 7);
        }
      }
      x += 0.008 + rnd() * 0.02;
    }
    // A 30 mm clear data strip on the shelf edge with price tickets, each
    // with its price printed dark, a few on yellow offer card.
    W.box((xa + xb) / 2, y - 0.019, zf + 0.012, xb - xa, 0.03, 0.008, 0xd6dada, 'laminate');
    for (let t = xa + 0.05 + rnd() * 0.1; t < xb - 0.05; t += 0.16 + rnd() * 0.22) {
      W.box(t, y - 0.019, zf + 0.0165, 0.05, 0.026, 0.002, rnd() < 0.25 ? 0xf6d23a : 0xfbfbf8, 'laminate');
      W.box(t + 0.006, y - 0.021, zf + 0.018, 0.026, 0.009, 0.001, 0x1d1d1d, 'laminate');
    }
  }
  // Outer cases of stock waiting on top of a run of shelving, taped shut.
  const cases = (W, xa, xb, y, z, deep, tall = 0.32) => {
    for (let x = xa + 0.05; x < xb - 0.3;) {
      const w = 0.28 + rnd() * 0.18, h = min(tall, 0.18 + rnd() * 0.14), dz = min(deep, 0.28 + rnd() * 0.12);
      if (rnd() < 0.25) { x += w * 0.6; continue; }
      const c = jitter(0xb08d5a, 0.06), ry = (rnd() - 0.5) * 0.12;
      W.box(x + w / 2, y + h / 2, z, w, h, dz, c, 'laminate', 0, ry);
      W.box(x + w / 2, y + h + 0.001, z, w + 0.002, 0.002, 0.05, 0x8a6a3a, 'laminate', 0, ry);
      const shift = -w * 0.16, far = dz / 2 + 0.001;
      const p = W.at(x + w / 2 + shift * cos(ry) + far * sin(ry), y + h * 0.54, z + far * cos(ry) - shift * sin(ry));
      print('outer' + floor(abs(x) * 7) % 3, ...p, 0.095, 0.058, W.yaw + ry);
      x += w + 0.02;
    }
  };
  function shelving(W, xa, xb, zBack, depth, levels, top, back = 0x3c4146) {
    // Rear uprights carry cantilever shelves. Keep the kick plate and
    // top continuous and seat each bracket against the backing panel.
    const y0 = FOOT + 0.14, y1 = top - 0.024, cy = (y0 + y1) / 2;
    W.box((xa + xb) / 2, cy, zBack + 0.01, xb - xa, y1 - y0, 0.02, back, 'laminate');
    const bays = max(1, round((xb - xa) / 1.0));
    for (let i = 0; i <= bays; i++) W.box(xa + 0.015 + (i * (xb - xa - 0.03)) / bays, cy, zBack + 0.03, 0.03, y1 - y0, 0.02, 0x2e3236, 'metal');
    W.box((xa + xb) / 2, FOOT + 0.07, zBack + depth / 2, xb - xa, 0.14, depth, 0x2e3236, 'metal');
    W.box((xa + xb) / 2, top - 0.012, zBack + depth / 2, xb - xa, 0.024, depth, 0xd8dadb, 'laminate');
    // Bottled drinks at the foot, cans, then cereals and dry goods, sauces
    // and oils, and snacks at the top.
    const mixes = [[0.1, 0.3], [0.12, 0.9], [0.85, 0.95], [0.3, 0.38], [0.45, 0.97]];
    levels.forEach((y, i) => {
      W.box((xa + xb) / 2, y - 0.012, zBack + (depth + 0.04) / 2, xb - xa, 0.024, depth - 0.04, 0xd8dadb, 'laminate');
      stockShelf(W, xa, xb, y, zBack + depth - 0.01, depth - 0.04, 0.3, mixes[i % mixes.length]);
    });
  }

  // 9 kg commercial stacks. The dry, mostly specular curved door guards
  // span real recesses. Batch all sixteen mouldings as one fixture.
  function laundryBank(W, x0, x1, zb, floorY) {
    const front = zb + 0.91, rear = front - 0.761, depth = front - rear;
    const guard = new THREE.MeshStandardMaterial({ color: 0x616b71, roughness: 0.095,
      metalness: 0.24, transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 1.7 });
    guard.name = 'tideway-drum-guards';
    const steel = 0xb8bfc2, rubber = 0x24282c, white = Array(4).fill([1, 1, 1]), n = 24;
    const last = x0 + 0.9 + 7 * 0.75;
    // Short exhaust risers into a common boxed duct at the back. Keep
    // the cover doors and lint screens on the accessible front.
    W.box((x0 + 0.02 + last + 0.32) / 2, 2.736, zb + 0.247,
      last + 0.3 - x0, 0.316, 0.414, 0xc7cbca, 'powder');
    for (let i = 0; i < 8; i++) {
      const x = x0 + 0.9 + 0.75 * i, middle = rear + depth / 2;
      W.rod([x, 2.105, zb + 0.27], [x, 2.578, zb + 0.27], 0.065, 0x848a8d, 'stainless', 10);
      W.rod([x, 2.064, zb + 0.27], [x, 2.105, zb + 0.27], 0.071, steel, 'stainless', 10);
      W.box(x, (0.14 + floorY) / 2, middle, 0.652, 0.14 - floorY, depth - 0.04, rubber, 'rubber');
      W.box(x, 1.061, middle, 0.69, 0.134, depth - 0.002, steel, 'stainless');
      for (const dry of [false, true]) {
        const low = dry ? 1.128 : 0.14, high = dry ? 2.064 : 0.994, y = dry ? 1.664 : 0.571;
        const running = i === (dry ? 5 : 2);
        const skin = dry ? 0xdce0df : 0xd4dada;
        // Unroll the rectangular face around the circular cutout. Four
        // corners line up with every 6th vertex of the pressed steel rim.
        const face = [], a = 0.346;
        const edge = (k, outer) => {
          const angle = k * 2 * PI / n, u = sin(angle), v = cos(angle);
          if (!outer) return [x + u * 0.242, y + v * 0.242, front];
          const scale = 1 / max(abs(u), abs(v));
          return [x + u * a * scale, y + v * (v > 0 ? high - y : y - low) * scale, front];
        };
        for (let j = 0; j < n; j++) face.push({ p: [edge(j, true), edge(j + 1, true),
          edge(j + 1, false), edge(j, false)], n: [0, 0, 1], c: white });
        for (const sign of sides) {
          const h = sign > 0 ? high : low, side = x + sign * a;
          face.push({ p: [[x - a, h, rear], [x + a, h, rear], [x + a, h, front], [x - a, h, front]], n: [0, sign, 0], c: white },
            { p: [[side, low, rear], [side, high, rear], [side, high, front], [side, low, front]], n: [sign, 0, 0], c: white });
        }
        W.add(quads(face), skin, 'enamel');
        const door = (...profile) => lathe(profile, n).rotateX(PI / 2).translate(x, y, front);
        W.add(door([0.242, 0], [0.242, 0.024], [0.231, 0.038, 1], [0.196, 0.044], [0.186, 0.032]),
          dry ? steel : 0x444c50, 'stainless');
        W.add(door([0.186, 0.032], [0.169, 0.019], [0.176, -0.026]), rubber, 'rubber');
        W.add(door([0.176, -0.026], [0.2, -0.202], [0.152, -0.225], [0, -0.229]), 0x515c62, 'stainless');
        level.mesh(guard, door([0.174, 0.022], [0.132, 0.037, 1], [0, 0.046]).applyMatrix4(W.m), { cast: false });
        W.box(x - 0.241, y, front + 0.012, 0.056, 0.126, 0.024, steel, 'stainless');
        W.box(x + 0.228, y, front + 0.031, 0.04, 0.158, 0.046, rubber, 'rubber');
        W.box(x + 0.218, y, front + 0.055, 0.034, 0.152, 0.014, steel, 'stainless');
        // Detergent drawer above the washer, lint hatch below the dryer.
        const h = dry ? 1.271 : 0.917, u = x + (dry ? 0.178 : -0.202);
        W.box(u, h, front + 0.003, 0.225, 0.098, 0.006, 0xb7bfbe, 'enamel');
        W.box(u, h + 0.012, front + 0.009, 0.139, 0.018, 0.006, 0x4a5256, 'rubber');
        // Low loads in the only two running drums. Squash the fabric
        // against the barrel and crease its upper folds in the wet pile.
        if (running) for (const j of [-1, 0, 1]) {
          const cloth = new THREE.SphereGeometry(1, 14, 9), p = cloth.attributes.position;
          for (let k = 0; k < p.count; k++) {
            const u = p.getX(k), v = p.getY(k), w = p.getZ(k);
            const fold = sin(10 * u + 3 * v + 4 * w + i) * (0.01 + 0.004 * j);
            let a = 0.128 * u + 0.084 * j + v * (dry ? 0.023 : -0.028);
            let b = 0.074 * v - 0.126 + fold + 0.04 * abs(j) + j * (dry ? -0.042 : 0.028);
            const c = 0.078 * w - 0.104 + 0.011 * j + 0.012 * cos(8 * v - 3 * u + j);
            const scale = min(1, (0.173 - 0.132 * c) / Math.hypot(a, b));
            p.setXYZ(k, x + a * scale, y + b * scale, front + c);
          }
          cloth.computeVertexNormals();
          W.add(cloth, j === 0 ? 0xb9aaa4 : j > 0 ? 0xd4d0be : dry ? 0x7f5860 : 0x445261, 'leaf');
        }
        const t = x + (dry ? 0.178 : -0.178);
        W.card(lit, 'cycle' + ((dry ? 1 : 0) + (running ? 2 : 0)), t, 1.061, front + 0.001, 0.177, 0.038, undefined, 0.78);
        W.rod([t + 0.115, 1.061, front - 0.001], [t + 0.115, 1.061, front + 0.021], 0.019, 0x242a30, 'powder', 10);
      }
      // Shared pound coin slot and return between the two controls.
      W.box(x, 1.061, front + 0.002, 0.056, 0.105, 0.006, 0x818988, 'stainless');
      W.box(x, 1.08, front + 0.006, 0.005, 0.031, 0.002, rubber, 'rubber');
      W.box(x, 1.035, front + 0.01, 0.031, 0.013, 0.01, rubber, 'rubber');
    }
  }

  // No. 43 runs as a counter with a separate hot line. The deep sill
  // projects into the kitchen so the server can pass behind all six seats.
  function noodleKitchen(W, x0, x1, zb, floorY, ceiling, walls) {
    const back = zb - 2.22, high = 2.09, low = 1.132, left = x1 - 2.48, right = x1 - 0.86;
    const door = x0 + 1.14, a = door - 0.468, b = door + 0.468, head = floorY + 2.04;
    const centre = (left + right) / 2, steel = 0xbac2c3, iron = 0x292929, trim = 0x342724;
    const panel = (i, j, l = floorY, h = ceiling) =>
      W.box((i + j) / 2, (l + h) / 2, zb + 0.02, j - i, h - l, 0.04, walls, 'laminate');
    panel(x0 + 0.02, a);
    panel(a, b, head);
    const rackA = x0 + 2.46, rackB = rackA + 1.24;
    panel(b, rackA);
    panel(rackA, rackB, floorY, 1.192);
    panel(rackA, rackB, 1.908);
    panel(rackB, left);
    panel(left, right, floorY, low);
    panel(left, right, high);
    panel(right, x1 - 0.02);
    // Trim the existing batten run around both openings.
    for (let x = x0 + 0.1; x < x1; x += 0.12) {
      const tone = jitter(0x8a5a34, 0.1);
      const batten = (l, h) => W.box(x, (l + h) / 2, zb + 0.055, 0.06, h - l, 0.03, tone, 'wood');
      if (x > left - 0.05 && x < right + 0.05) {
        batten(0.5, low - 0.002);
        batten(high + 0.024, 2.7);
      } else if (x > rackA - 0.046 && x < rackB + 0.046) {
        batten(0.5, 1.192);
        batten(1.908, 2.7);
      } else batten(x > a - 0.051 && x < b + 0.051 ? head + 0.024 : 0.5, 2.7);
    }
    // Push through into the kitchen. A stainless kick plate, push plate
    // and hinges are visible from the dining side of the flush leaf.
    for (const u of [a, b]) W.box(u, floorY + 1.02, zb + 0.028, 0.04, 2.04, 0.1, trim, 'wood');
    W.box(door, head + 0.011, zb + 0.06, 0.976, 0.022, 0.04, trim, 'wood');
    W.box(door, floorY + 1.023, zb + 0.019, 0.891, 2.029, 0.042, 0x4a3b34, 'wood');
    W.box(door, floorY + 0.16, zb + 0.0415, 0.87, 0.286, 0.003, steel, 'stainless');
    W.box(door + 0.341, 1.229, zb + 0.042, 0.08, 0.304, 0.004, steel, 'stainless');
    for (const y of [0.38, 1.2, 1.95]) W.rod([a + 0.022, y, zb + 0.042], [a + 0.022, y + 0.094, zb + 0.042], 0.008, steel, 'stainless', 6);
    // Continue the room behind the door and pass. The shelf has a
    // stainless face and a task strip recessed just behind the header.
    const h = ceiling - floorY, z = (zb + back) / 2, w = x1 - x0;
    tileFloor(W, x0, x1, zb, back, floorY, 0.3, 0x4a4745);
    W.box((x1 + x0) / 2, ceiling + 0.025, z, w + 0.04, 0.05, zb - back, 0xe2e2dd, 'laminate');
    W.box((x1 + x0) / 2, floorY + h / 2, back + 0.02, w - 0.04, h, 0.04, 0xbabbb4, 'laminate');
    for (const x of [x0, x1]) W.box(x, floorY + h / 2, z, 0.04, h, zb - back, 0xbabbb4, 'laminate');
    W.box(centre, low + 0.024, zb - 0.112, right - left + 0.04, 0.048, 0.43, steel, 'stainless');
    const jamb = high - 0.006 - (low + 0.048);
    for (const x of [left, right]) W.box(x, low + 0.048 + jamb / 2, zb + 0.02, 0.032, jamb, 0.125, trim, 'wood');
    W.box(centre, high + 0.008, zb + 0.02, right - left + 0.032, 0.028, 0.125, trim, 'wood');
    W.box(centre, high - 0.024, zb - 0.019, right - left - 0.033, 0.036, 0.048, iron, 'powder');
    W.box(centre, high - 0.044, zb - 0.022, right - left - 0.1, 0.004, 0.027, hdr(0xffedd1, 1.7), 'light');
    // Full-depth cooking and wash-up bench. A splashback and canopy
    // extend from the hot end to the return wall. The flue goes up.
    const face = back + 0.04, start = x0 + 2, end = x1 - 0.12, centreRun = (start + end) / 2;
    W.box(centreRun, (floorY + 0.811) / 2, face + 0.31, end - start - 0.036, 0.811 - floorY, 0.62, 0x757c7d, 'powder');
    W.box(centreRun, 0.901, face + 0.631, end - start, 0.18, 0.022, 0x757c7d, 'powder');
    W.box(centreRun, 0.968, face + 0.661, end - start, 0.046, 0.038, steel, 'stainless');
    W.box(centre, 1.618, face + 0.008, 2.96, 1.22, 0.016, 0x969c9d, 'stainless');
    W.box(centre, 2.386, face + 0.49, 2.96, 0.316, 0.98, 0xaab1b0, 'stainless');
    W.box(centre, 2.797, face + 0.31, 0.74, 0.506, 0.46, 0x999d9f, 'metal');
    W.box(centre, 2.188, face + 0.928, 2.96, 0.08, 0.104, 0x737a7e, 'stainless');
    W.box(centre, 2.151, face + 0.868, 2.63, 0.01, 0.016, hdr(0xfff4dd, 1.9), 'light');
    for (let i = 0; i < 10; i++)
      W.box(centre, 2.211, face + 0.087 + i * 0.08, 2.76, 0.034, 0.044, 0x707777, 'stainless');
    // Real waste and hand-wash bowls under the cleanable ceiling light.
    const sink = x0 + 3.02, wash = face + 0.372;
    W.box(sink, 3.035, face + 0.82, 1.24, 0.03, 0.285, steel, 'powder');
    W.box(sink, 3.017, face + 0.82, 1.2, 0.006, 0.238, hdr(0xfff4de, 1.85), 'light');
    const deck = new THREE.Shape(rect(end - start, 0.68, centreRun, -face - 0.34).map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [x, w, d] of [[sink - 0.65, 0.38, 0.33], [sink, 0.57, 0.422]]) {
      const hole = new THREE.Path();
      hole.absellipse(x, -wash, w / 2 - 0.011, d / 2 - 0.011, 0, 2 * PI);
      deck.holes.push(hole);
      W.turn(prof([0.5, 0], [0.478, 0.005], [0.438, 0], [0.36, -0.162], [0.325, -0.176], [0, -0.176]),
        x, 1.008, wash, steel, 'stainless', 12, { sx: w, sz: d });
      W.rod([x, 0.832, wash], [x, 0.835, wash], 0.024, iron, 'metal', 8);
      W.pipe([[x, 1.008, face + 0.08], [x, 1.345, face + 0.08], [x, 1.388, face + 0.157],
        [x, 1.36, face + 0.296], [x, 1.302, face + 0.306]], 0.013, steel, 'stainless', 6, 9);
    }
    W.add(new THREE.ExtrudeGeometry(deck, { depth: 0.017, curveSegments: 6, bevelEnabled: false })
      .rotateX(-PI / 2).translate(0, 0.991, 0), steel, 'stainless');
    W.box(sink - 0.371, 1.122, face + 0.34, 0.006, 0.228, 0.64, steel, 'stainless');
    // Ladles hang within arm's reach on a rail across the splashback.
    const wall = face + 0.107;
    W.rod([centre - 1.32, 1.828, wall], [centre + 1.32, 1.828, wall], 0.012, 0x777c7c, 'stainless', 8);
    for (const x of [centre - 1.27, centre, centre + 1.27])
      W.rod([x, 1.828, face + 0.016], [x, 1.828, wall], 0.01, 0x777c7c, 'stainless', 6);
    for (const [dx, drop, r] of [[-0.48, 0.286, 0.047], [-0.32, 0.316, 0.061], [0.77, 0.276, 0.052]]) {
      const x = centre + dx, base = 1.828 - drop;
      W.pipe([[x, 1.792, wall - 0.019], [x, 1.848, wall - 0.014], [x, 1.844, wall + 0.02], [x, base, wall + 0.044]],
        0.007, 0x50575a, 'stainless', 5, 9);
      W.turn(prof([0, 0], [r * 0.77, r * 0.18, 1], [r, r * 0.69], [r * 0.92, r * 0.69],
        [r * 0.69, r * 0.23, 1], [0, r * 0.09]), x, base - r * 0.61, wall + 0.044 + r * 0.94, steel, 'stainless', 10);
    }
    // Lidded stock pot, two wire baskets on a boiling well, pan handles
    // within reach of the cook. Keep the rest of the worktop free.
    const pot = centre + 0.16, hot = face + 0.396;
    W.box(centre + 0.56, 1.054, hot, 1.496, 0.092, 0.55, 0x525c60, 'stainless');
    W.turn(prof([0.17, 0], [0.176, 0.021], [0.176, 0.302], [0.182, 0.307], [0.16, 0.326], [0, 0.344]),
      pot, 1.1, hot, steel, 'stainless', 18);
    W.rod([pot, 1.444, hot], [pot, 1.475, hot], 0.032, iron, 'powder', 10);
    for (const e of sides) W.box(pot + 0.2 * e, 1.34, hot, 0.067, 0.023, 0.081, iron, 'powder');
    for (const x of [pot + 0.47, pot + 0.68]) {
      W.turn(prof([0.082, 0], [0.088, 0.068], [0.081, 0.068], [0.076, 0.012]), x, 1.1, hot, steel, 'stainless', 12);
      W.turn(prof([0.076, 0], [0, 0]), x, 1.112, hot, iron, 'powder', 12);
      W.rod([x, 1.15, hot + 0.08], [x, 1.374, hot + 0.19], 0.011, 0x694128, 'wood', 6);
    }
    // Nested bowls are at the expediter's end of the pass.
    const bowls = prof([0.045, 0], [0.046, 0.006], [0.094, 0.064, 1], [0.103, 0.091], [0.092, 0.091],
      [0.103, 0.12], [0.092, 0.12], [0.103, 0.149], [0.092, 0.149], [0.103, 0.178], [0.098, 0.178],
      [0.074, 0.121, 1], [0.044, 0.099], [0, 0.097]);
    W.turn(bowls, left + 0.194, 1.18, zb - 0.081, 0xe1ddd3, 'enamel', 16);
    // Recess crockery into the dry end. A projecting shelf would take
    // nearly a third of the server's aisle at shoulder height.
    const dry = rackA + 0.62, deep = zb - 0.274;
    W.box(dry, 1.55, deep, 1.24, 0.716, 0.02, trim, 'wood');
    for (const x of [rackA, rackB]) W.box(x, 1.55, zb - 0.098, 0.024, 0.716, 0.332, trim, 'wood');
    for (const y of [1.204, 1.896]) W.box(dry, y, zb - 0.098, 1.216, 0.024, 0.332, 0x634431, 'wood');
    // Water server, spout, lid and insulated handle. Small ceramic cups
    // stand inverted in two rows away from the clean bowls.
    const jug = rackA + 0.175, y0 = 1.216, q = zb - 0.097;
    W.turn(prof([0.078, 0], [0.079, 0.196], [0.063, 0.236], [0.058, 0.24]), jug, y0, q, steel, 'stainless', 12);
    W.turn(prof([0.061, 0], [0.065, 0.028], [0.042, 0.038], [0, 0.038]), jug, y0 + 0.24, q, iron, 'powder', 12);
    W.pipe([[jug + 0.058, y0 + 0.238, q], [jug + 0.122, y0 + 0.22, q], [jug + 0.123, y0 + 0.134, q],
      [jug + 0.072, y0 + 0.093, q]], 0.012, iron, 'powder', 6, 10);
    W.rod([jug - 0.052, y0 + 0.242, q], [jug - 0.095, y0 + 0.268, q], 0.021, iron, 'powder', 7, 0.012);
    for (let j = 0; j < 6; j++) W.turn(prof([0.04, 0], [0.029, 0.078], [0.023, 0.081], [0, 0.081]),
      dry - 0.16 + (j % 3) * 0.097, y0, q + (j < 3 ? 0.052 : -0.052), 0xe2ded4, 'enamel', 9);
    W.turn(bowls, rackB - 0.219, y0, q, 0xe1ddd3, 'enamel', 16);
  }

  // One caddy per adjacent pair. Leave space for a bowl and the counter
  // service itself. Chopsticks, table soy, chilli oil and a lid.
  function noodleCaddy(W, x, top, z, side) {
    W.box(x, top + 0.006, z, 0.316, 0.012, 0.138, 0x35241c, 'wood');
    const y = top + 0.012, jar = x - side * 0.093;
    W.turn(prof([0.049, 0], [0.054, 0.112], [0.047, 0.112], [0, 0.105]), jar, y, z, 0x272625, 'enamel', 10);
    for (let i = 0; i < 12; i++) {
      const u = sin(i * 5.02) * (0.016 + 0.003 * (i % 5));
      const v = cos(i * 5.02) * (0.016 + 0.003 * (i % 5));
      W.rod([jar + u, y + 0.104, z + v], [jar + u * 1.51, y + 0.23 + 0.006 * (i % 3), z + v * 1.55], 0.0038, 0xc59d68, 'wood', 4);
    }
    W.turn(prof([0.037, 0], [0.038, 0.021], [0.022, 0.107], [0.017, 0.118]), x, y, z, 0x322324, 'glass', 10);
    W.rod([x, y + 0.118, z], [x, y + 0.143, z], 0.026, 0x922b23, 'enamel', 10);
    W.box(x + side * 0.028, y + 0.139, z, 0.028, 0.008, 0.012, 0x922b23, 'enamel');
    W.rod([x + side * 0.09, y, z], [x + side * 0.09, y + 0.057, z], 0.04, 0x84371e, 'glass', 10);
    W.rod([x + side * 0.09, y + 0.057, z], [x + side * 0.09, y + 0.069, z], 0.041, 0x302820, 'powder', 10);
  }

  function interior(b, x0, x1, door, mull) {
    // Leave room for rear services at the laundry and a clear working
    // aisle behind each counter. The kitchen extends beyond the pass.
    const W = S, zf = -0.14, zb = b.shop === 'mart' || b.shop === 'wash' ? -2.98 : b.shop === 'noodle' ? -2.88 : -2.74;
    const cx = (x0 + x1) / 2, w = x1 - x0, lining = zf - 0.05, zm = (lining + zb) / 2;
    const floorY = FOOT + 0.004, ceiling = 3.05, clear = ceiling - floorY;
    const light = { mart: 0xfff4e6, wash: 0xeaf4ff, noodle: 0xffc27a, grill: 0xffe3b8 }[b.shop];
    const walls = { mart: 0xe8e0cc, wash: 0xdfe8ec, noodle: 0x6b3b22, grill: 0xe6ddd0 }[b.shop];
    const floorTint = { mart: 0xcfcbc1, wash: 0x96a4ae, noodle: 0x3f3934, grill: 0x96402e }[b.shop];
    // Stop the tiled floor behind the jambs. The mosaic fills the
    // 1.04 × 0.75 m recess at the street side of the door.
    const tile = b.shop === 'grill' ? 0.15 : 0.3;
    tileFloor(W, x0, door - 0.52, zf, zb, floorY, tile, floorTint);
    tileFloor(W, door - 0.52, door + 0.52, zf - 0.75, zb, floorY, tile, floorTint);
    tileFloor(W, door + 0.52, x1, zf, zb, floorY, tile, floorTint);
    // Local z points out of the shop. Use a positive depth so that the
    // visible plaster faces into the room. Stop the lining and skirting
    // at the backs of the mullions and the timber or tile panels.
    W.box(cx, ceiling + 0.025, zm, w + 0.04, 0.05, lining - zb, 0xe6e6e2, 'laminate');
    for (const e of [x0, x1]) W.box(e, floorY + clear / 2, zm, 0.04, clear, lining - zb, walls, 'laminate');
    if (b.shop === 'grill') {
      // The chiller and price case stay on the original wall. Recess the
      // work run by 900 mm so even the 680 mm deep bench leaves a metre
      // clear behind the counter. The hood needs the full ceiling height.
      const end = x1 - 1.85, hot = x0 + 3.46, back = zb - 0.9;
      W.box((x1 - 0.02 + end) / 2, floorY + clear / 2, zb + 0.02,
        x1 - 0.02 - end, clear, 0.04, walls, 'laminate');
      W.box((hot + end) / 2, (2.115 + ceiling) / 2, zb - 0.41,
        end - hot, ceiling - 2.115, 0.9, walls, 'laminate');
      W.box((x0 + 0.02 + end) / 2, floorY + clear / 2, back + 0.02,
        end - x0 - 0.02, clear, 0.04, walls, 'laminate');
      for (const e of [x0, end + 0.02])
        W.box(e, floorY + clear / 2, back + 0.45, 0.04, clear, 0.9, walls, 'laminate');
      W.box((x0 + end + 0.02) / 2, ceiling + 0.025, back + 0.45,
        end - x0 + 0.06, 0.05, 0.9, 0xe6e6e2, 'laminate');
      tileFloor(W, x0, end, zb, back, floorY, tile, floorTint);
      grillKitchen(W, end, back + 0.04, floorY, ceiling);
    } else if (b.shop === 'noodle') {
      noodleKitchen(W, x0, x1, zb, floorY, ceiling, walls);
    } else W.box(cx, floorY + clear / 2, zb + 0.02, w - 0.04, clear, 0.04, walls, 'laminate');
    for (const e of [x0 + 0.026, x1 - 0.026]) W.box(e, floorY + 0.05, zm + 0.02, 0.012, 0.1, lining - zb - 0.04, 0x2a2a2a, 'laminate');
    // Keep panels out of the entrance fanlight and extractor duct.
    if (b.shop !== 'noodle') {
      for (let x = x0 + 0.9; x < x1 - 0.5; x += 1.8) for (const z of [zf - 0.8, zf - 1.9]) {
        if ((abs(x - door) < 0.85 && z > zf - 1.1) || (b.shop === 'grill' && x < x0 + 1.5 && z < zf - 1.1)) continue;
        W.box(x, 3.035, z, 0.6, 0.006, 0.6, hdr(light, b.shop === 'mart' ? 1.5 : 1.8), 'light');
        W.box(x, 3.044, z, 0.64, 0.012, 0.64, 0xd0d0cc, 'metal');
      }
    }
    if (b.shop === 'mart') mart(W, x0, x1, door, zf, zb, floorY);
    else if (b.shop === 'wash') {
      laundryBank(W, x0, x1, zb, floorY);
      const start = door + 0.72, end = x1 - 1.46, split = end - 1.48;
      W.box((start + split) / 2, 0.57, zf - 0.6, split - start, 0.06, 0.4, 0x8b6a45, 'wood', 0.01);
      for (let x = start + 0.15; x < split; x += 0.65)
        W.box(x, (floorY + 0.54) / 2, zf - 0.6, 0.04, 0.54 - floorY, 0.3, 0x30363a, 'metal');
      // A separate folding table at the end away from the entrance.
      // Keep the frame inside the edges of the wipeable laminate top.
      const table = end - 0.66, run = zf - 0.4725, apron = floorY + 0.872;
      W.box(table, apron + 0.014, run, 1.32, 0.028, 0.635, 0xd7d6cb, 'laminate', 0.006);
      for (const e of sides) {
        W.box(table, apron - 0.022, run + e * 0.249, 1.172, 0.044, 0.026, 0x606668, 'powder');
        W.box(table + e * 0.571, apron - 0.022, run, 0.03, 0.044, 0.472, 0x606668, 'powder');
        for (const f of sides) {
          const x = table + e * 0.571, z = run + f * 0.245;
          W.box(x, floorY + 0.42, z, 0.03, 0.816, 0.03, 0x606668, 'powder');
          W.box(x, floorY + 0.006, z, 0.033, 0.012, 0.033, 0x27272a, 'rubber');
        }
      }
      W.card(lit, 'laundry', x1 - 0.535, 1.68, zb + 0.041, 0.774, 0.774, undefined, 0.8);
      // Self-service after dark. Bolt the changer to the tiled back
      // wall, with a note slot and a recessed tray below the display.
      W.box(x1 - 0.535, 0.79, zb + 0.17, 0.5, 0.7, 0.26, 0x2e5c8a, 'enamel', 0.02);
      W.card(lit, 'change', x1 - 0.535, 1.01, zb + 0.301, 0.2, 0.1);
      W.box(x1 - 0.535, 0.88, zb + 0.305, 0.18, 0.018, 0.01, 0x181b21, 'metal');
      W.box(x1 - 0.535, 0.6, zb + 0.303, 0.24, 0.11, 0.006, 0x181b21, 'metal');
      W.box(x1 - 0.535, 0.545, zb + 0.34, 0.26, 0.018, 0.08, 0x777e83, 'stainless');
    } else if (b.shop === 'noodle') {
      // A six-seat counter with three lamps. Leave the entry and the
      // aisle behind the seats clear. The back bar starts past the door.
      const start = door + 1.18, end = x1 - 0.36, centre = (start + end) / 2;
      const length = end - start, pitch = length / 6, top = 1.18, counterZ = zb + 1.25;
      wallMenu(W, 'menu', centre, zb + 0.07, 2.60, 0.424, 0x3a3029);
      W.box(centre, (floorY + top - 0.06) / 2, counterZ - 0.055, length - 0.12, top - 0.06 - floorY, 0.42, 0x3a2418, 'wood', 0.02);
      W.box(centre, top - 0.03, counterZ, length, 0.06, 0.66, 0x8a5a34, 'wood', 0.008);
      for (let i = 0; i < 6; i++) {
        const x = start + (i + 0.5) * pitch, z = counterZ + 0.53;
        W.turn(prof([0.17, 0], [0.18, 0.015], [0.03, 0.03], [0.022, 0.03], [0.022, 0.62], [0.17, 0.64], [0.17, 0.68], [0, 0.68]), x, floorY, z, 0x2a2a2a, 'metal', 14);
        W.add(new THREE.TorusGeometry(0.15, 0.008, 4, 16).rotateX(PI / 2).translate(x, floorY + 0.26, z), 0x9a9a9a, 'metal');
        W.rod([x - 0.15, floorY + 0.26, z], [x + 0.15, floorY + 0.26, z], 0.007, 0x9a9a9a, 'metal', 6);
        W.turn(prof([0.19, 0], [0.19, 0.04, 1], [0.17, 0.065], [0, 0.07]), x, floorY + 0.68, z, 0x6b2a1c, 'enamel', 14);
        if (i % 2 === 0) {
          const lamp = x + pitch / 2;
          // The shade is opaque. The luminous disk already throws warm
          // light, so place a small downward fill just below each one.
          level.interiorLight(...W.at(lamp, 2.18, counterZ), light, 1.4, 4.6).userData.down = true;
          W.rod([lamp, ceiling, counterZ], [lamp, 2.38, counterZ], 0.004, 0x222222, 'metal', 4);
          W.turn(prof([0.16, 0], [0.15, 0.02], [0.05, 0.16], [0.02, 0.18], [0, 0.18]), lamp, 2.2, counterZ, 0x1b1b1b, 'enamel', 14);
          W.turn(prof([0, 0.005], [0.158, 0.005]), lamp, 2.2, counterZ, hdr(0xffb36b, 2.6), 'light', 12);
          noodleCaddy(W, lamp + (i === 2 ? -0.044 : 0.046), top, counterZ - 0.045, i === 2 ? -1 : 1);
        }
      }
      paymentPad(W, start + 0.121, counterZ + 0.135, top);
      // Split doorway curtain, threaded onto the inside rail.
      W.rod([door - 0.5, 2.6, zf - 0.82], [door + 0.5, 2.6, zf - 0.82], 0.013, 0x1f2229, 'metal', 8);
      for (const e of sides) W.rod([door + e * 0.48, ceiling, zf - 0.82], [door + e * 0.48, 2.6, zf - 0.82], 0.008, 0x1f2229, 'metal', 6);
      for (let k = 0; k < 3; k++) W.add(drape(0.3, 0.55, new THREE.Color(0x1f2f4a), 0.15, 0.01).translate(door - 0.31 + k * 0.31, 2.6, zf - 0.82), 0xffffff, 'leaf');
    } else if (b.shop === 'grill') {
      grillCounter(W, x0, x1, zb, floorY);
      chiller(W, x1 - 1, zb, floorY, 2, 0.65);
      // The narrow window shelf rests on brackets fixed to the uprights.
      const wa = x0 + 0.02, wb = door - 0.57;
      W.box((wa + wb) / 2, 1.05, zf - 0.19, wb - wa, 0.05, 0.28, 0x2b2b2b, 'enamel');
      for (const x of mull) if (x < door && x > x0) {
        W.box(x, 1.015, zf - 0.17, 0.028, 0.02, 0.24, 0x535257, 'metal');
        W.rod([x, 0.83, zf - 0.05], [x, 1.01, zf - 0.26], 0.009, 0x535257, 'metal', 6);
      }
    }
    if (b.shop !== 'noodle') level.interiorLight(-cx, 2.7, FACE + 1.3, light, b.shop === 'mart' ? 10 : 9, 8.5);
  }

  // A wall-mounted menu case, 36 mm deep with a 16 mm surround. The
  // back sits on the noodle bar battens or the grill's plaster lining.
  function wallMenu(W, key, x, wall, w, h, colour) {
    W.box(x, 2.40, wall + 0.018, w + 0.032, h + 0.032, 0.036, colour, 'powder', 0.003);
    W.card(lit, key, x, 2.40, wall + 0.037, w, h);
  }

  function paymentPad(W, px, pz, top = 1.02) {
    // Cable through the swivel stand, chip slot below the PIN pad.
    const ink = 0x161b20, tilt = -0.91;
    W.rod([px, top, pz], [px, top + 0.088, pz], 0.042, ink, 'laminate', 8, 0.019);
    W.box(px, top + 0.1, pz, 0.094, 0.179, 0.042, 0x313a46, 'laminate', 0.008, 0, tilt);
    lit.shape('pinpad', new THREE.PlaneGeometry(0.081, 0.134).translate(0, -0.006, 0.022)
      .rotateX(tilt).translate(px, top + 0.1, pz).applyMatrix4(W.m), undefined, 0.45);
    W.add(new THREE.BoxGeometry(0.063, 0.002, 0.007).translate(0, -0.0905, 0)
      .rotateX(tilt).translate(px, top + 0.1, pz), 0x08090a, 'laminate');
  }

  // Half-size Gastronorm pans. Roll a lip round each corner, then
  // return down the inside of the well. A shallow, scooped bed carries
  // individual pieces cut to the scale of the ingredient.
  function coldPans(W, center, z) {
    const path = [];
    for (const [i, [u, v]] of rect(0.209, 0.269).entries()) for (let j = 0; j <= 2; j++) {
      const a = PI * (1 + i / 2 + j / 4);
      path.push([u + 0.028 * cos(a), v + 0.028 * sin(a)]);
    }
    const rim = sweep(prof([0, 0], [0, 0.035], [-0.003, 0.039], [-0.012, 0.039],
      [-0.015, 0.035], [-0.015, 0.002]), path, true).rotateX(-PI / 2);
    let seed = 128;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Sweetcorn, olives, red cabbage, cucumber, tomato and lettuce.
    const pans = [
      [0xb17616, 0xffda5b, 6, 7], [0x3e391d, 0xa4a260, 5, 6],
      [0x611138, 0xc07489, 6, 7], [0x305d22, 0xd4dc8b, 5, 6],
      [0x780708, 0xe02d13, 4, 5], [0x235815, 0xb0df6f, 5, 6],
    ];
    pans.forEach(([dark, light, cols, rows], i) => {
      const x = center + (i - 2.5) * 0.276, low = new THREE.Color(dark), high = new THREE.Color(light);
      W.add(rim.clone().translate(x, 1.02, z), 0xb8bec0, 'stainless');
      const tone = k => low.clone().lerp(high, k).toArray();
      const dx = (random() - 0.5) * 0.14, dz = (random() - 0.5) * 0.18;
      const height = (u, v) => 1.036 + 0.013 * min(1, hypot(u - dx, v - dz) * 10);
      const grain = i < 2;
      W.add(field(0.235, 0.295, grain ? 11 : 6, grain ? 13 : 7,
        (u, v) => height(u, v) + (grain ? 0.004 - random() * 0.012 : -random() * 0.007),
        () => tone(random() * (grain ? 0.96 : 0.45))).translate(x, 0, z), 0xffffff, 'leaf');
      const cuts = [], vertices = [], colours = [], index = [];
      const face = (p, ...t) => cuts.push({ p, c: t.map(tone), n: [0, 1, 0] });
      for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
        const u = grain ? (random() - 0.5) * 0.211 : ((col + random() * 0.6 + 0.2) / cols - 0.5) * (i === 4 ? 0.21 : 0.194);
        const v = grain ? (random() - 0.5) * 0.27 : ((row + random() * 0.6 + 0.2) / rows - 0.5) * (i === 4 ? 0.26 : 0.25);
        const y = height(u, v), a = random() * 2 * PI, c = cos(a), s = sin(a);
        const at = (r, t, h) => [u + c * r - s * t, y + h, v + s * r + c * t];
        if (i === 4 || i === 5) {
          const l = 0.021 + random() * 0.011, w = 0.013 + random() * 0.006;
          const crest = 0.013 + random() * 0.015, tilt = (random() - 0.5) * 0.015;
          const phase = 2 * PI * random(), shade = 0.65 + random() * 0.35;
          if (i === 4) {
            // Each wedge has a straight core between two flat cuts
            // and a curved skin. Some pieces land skin side up.
            const skinUp = phase < 1.5, beta = skinUp ? 1.56 + 0.5 * phase : 0.03 + 0.5 * cos(phase);
            const core = skinUp ? -0.011 : crest * 0.47 - 0.006 * sin(beta);
            const pulp = new THREE.Color(0xf2a980), seedColour = new THREE.Color(0xd18445);
            // Each strip has its own edge normals. At each end the
            // cross section narrows to a point on the core.
            const strip = section => {
              for (let r = 0; r <= 6; r++) {
                const a = PI * r / 6, arc = sin(a), dx = -cos(a);
                for (let t = 0; t < section.length; t++) {
                  const [radius, angle, body, rib = body] = section[t];
                  const d = radius * w * 2.15 * arc, tint = r === 2 || r === 4 ? rib : body;
                  const h = core + dx * tilt + d * sin(beta - angle);
                  vertices.push(...at((l + 0.003) * dx, d * cos(beta - angle) - w * 0.67, max(1.021 - y, h)));
                  const colour = tint.isColor ? tint.clone() : low.clone().lerp(high, tint);
                  colours.push(...colour.multiplyScalar(shade * (0.47 + arc * 0.53)).toArray());
                  if (!r || !t) continue;
                  const j = vertices.length / 3 - 1, prev = j - section.length;
                  if (r > 1) index.push(prev - 1, prev, j);
                  if (r < 6) index.push(prev - 1, j, j - 1);
                }
              }
            };
            // Pale pith and seed chamber, then the peel and underside.
            strip([[0, 0, pulp], [0.2, 0, 0.87, pulp], [0.34, 0, 0.28, seedColour],
              [0.58, 0, 0.19], [0.8, 0, 0.96], [1, 0, 0.68]]);
            strip([[1, 0, 0.75], [1, 0.42, 0.75], [1, 0.84, 0.56], [1, 1.26, 0.44]]);
            strip([[1, 1.26, 0.49], [0, 1.26, 0.75]]);
            continue;
          }
          // Curled leaf with an uneven edge and a paler vein.
          for (let r = 0; r <= 4; r++) {
            const a = PI * (0.04 + 0.92 * r / 4), arc = sin(a);
            for (let t = 0; t <= 3; t++) {
              const k = t * 2 / 3 - 1, end = t === 0 || t === 3;
              const curl = sin(phase + a * 3 + k) * 0.005, progress = -cos(a);
              const span = w * (0.5 + arc * 0.5) + curl;
              const dy = end ? curl * 1.3 : -0.004;
              const h = (crest + k * tilt + dy + 0.009) * arc - 0.012;
              const color = 0.08 + random() * 0.47 + (end ? 0 : 0.28);
              vertices.push(...at(l * progress, k * span, h));
              colours.push(...tone(color * shade * (0.35 + arc * 0.65)));
              if (r && t) {
                const last = vertices.length / 3 - 1;
                index.push(last - 5, last - 4, last, last - 5, last, last - 1);
              }
            }
          }
        } else if (i === 2) {
          // Narrow folded cabbage shreds.
          const w = 0.004, l = 0.019 + random() * 0.012;
          const crest = 0.008 + random() * 0.008;
          const start = at(-l, 0, -0.011), end = at(l, 0, -0.01), mid = at(0, 0, crest);
          const tint = 0.1 + 0.48 * random();
          for (const sign of sides) {
            const b = at(-0.012, w * sign, crest * random()), e = at(0.012, w * sign, crest * (0.4 + random()));
            face([start, b, mid], 0.1, tint, tint + 0.42);
            face([mid, b, e, end], tint + 0.42, tint, tint / 2, 0.2);
          }
        } else {
          // Scattered kernels and olives, then oblique cucumber discs
          // with a band of skin round the pale cut face.
          const slice = i === 3, count = slice ? 8 : 4, r = slice ? 0.018 : i ? 0.011 : 0.007;
          const thickness = (slice ? 0.008 : 0.001) + random() * 0.006;
          const tilt = slice ? 0.2 + random() * 0.48 : 0.1;
          const edge = (j, top) => {
            const k = j * 2 * PI / count;
            const radius = top && !slice ? r * 0.72 : r;
            return at(radius * cos(k), radius * 0.86 * sin(k), top ? thickness + radius * tilt * cos(k) : -0.011);
          };
          const cut = at(0, 0, thickness + 0.002);
          for (let j = 0; j < count; j++) {
            const b = edge(j, true), e = edge(j + 1, true);
            face([cut, b, e], 0.98, 0.55, 0.55);
            face([b, e, edge(j + 1, false), edge(j, false)], 0.15, 0.15, 0, 0);
          }
        }
      }
      const garnish = vertices.length ? geometry(vertices, index, colours) : quads(cuts);
      W.add(garnish.translate(x, 0, z), 0xffffff, i === 4 ? 'laminate' : 'leaf');
      // The tips sit in the filling. Angle the handles towards the
      // cook and stagger their ends across the row.
      const side = i % 2 ? -1 : 1;
      const reach = [0.178, 0.194, 0.223, 0.207, 0.184, 0.203][i];
      // At z - 151 mm, the shaft centre sits one radius (8 mm for
      // a spoon, 5 mm for a tong) above the rear roll.
      const y = i < 2 ? 1.055 + 0.012 * (reach - 0.008) / 0.143
        : 1.036 + 0.028 * (reach + 0.015) / 0.166;
      const handle = [x - side * (0.034 + random() * 0.081), y, z - reach];
      if (i < 2) {
        W.rod([x, 1.055, z - 0.008], handle, 0.008, 0x2c2524, 'laminate', 6);
        W.turn(prof([0.013, 0], [0.035, 0.022], [0.031, 0.022], [0.013, 0.003]),
          x, 1.036, z + 0.023, 0x2c2524, 'laminate', 8, { sx: 0.75 });
        return;
      }
      const bend = Math.atan2(handle[2] - z - 0.015, handle[1] - 1.036);
      W.add(new THREE.TorusGeometry(0.009, 0.005, 5, 5, PI).rotateX(bend)
        .translate(...handle), 0x42302a, 'laminate');
      for (const s of sides) {
        const a = [x + 0.027 * s, 1.036, z + 0.015];
        W.rod(a, [handle[0] + 0.009 * s, handle[1], handle[2]], 0.005, 0x42302a, 'laminate', 6);
        W.box(a[0], 1.05, z, 0.008, 0.026, 0.048, 0x42302a, 'laminate', 0, 0, 0.57);
      }
    });
  }

  // Work back from the service counter. At the drinks end the first
  // station is hand washing, followed by wash-up, packing and cold prep.
  // All offsets run from that end and the inside face of the rear wall.
  function grillKitchen(W, end, z, floorY, ceiling) {
    const steel = 0xaeb8bb, trim = 0x51595c, ink = 0x202629, white = 0xe5e4db;
    const left = end - 8.6, right = end - 0.06;
    const centre = (left + right) / 2, length = right - left;
    W.box(centre, floorY + 0.05, z + 0.29, length - 0.08, 0.1, 0.58, trim, 'powder');
    W.box(centre, (0.76 + floorY + 0.1) / 2, z + 0.32,
      length - 0.02, 0.76 - floorY - 0.1, 0.64, 0x858b8c, 'metal');
    for (const x of [left + 0.009, right - 0.009])
      W.box(x, 0.88, z + 0.324, 0.018, 0.24, 0.648, steel, 'stainless');
    // Flush pulls and a compressor grille on the refrigerated section.
    const doors = [0.06, 0.61, 1.21, 1.61, 2.25, 2.86, 3.32, 3.99, 4.66, 5.32, 6.43, 7.43, 8.6];
    for (let i = 1; i < doors.length; i++) {
      const a = doors[i - 1], b = doors[i], x = end - (a + b) / 2;
      W.box(x, 0.611, z + 0.651, b - a - 0.005, 0.778, 0.022, steel, 'stainless');
      if (a === 2.86) continue;
      W.box(x, 0.868, z + 0.664, 0.215, 0.038, 0.004, ink, 'powder');
      W.box(x, 0.879, z + 0.676, 0.22, 0.011, 0.02, steel, 'metal');
    }
    for (let i = 0; i < 6; i++)
      W.box(end - 3.09, 0.78 + i * 0.035, z + 0.664, 0.31, 0.009, 0.004, trim, 'metal');

    // Cut the actual sink openings out of the worktop. The rolled lips,
    // bowls and strainers line these holes, with a swan neck at the back.
    const deck = new THREE.Shape(rect(length, 0.64, centre, -z - 0.34).map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [dx, width, depth, drop] of [[0.33, 0.384, 0.333, 0.138],
      [0.93, 0.53, 0.4, 0.2], [4.95, 0.43, 0.43, 0.16]]) {
      const x = end - dx, cz = z + 0.402;
      const hole = new THREE.Path();
      hole.absellipse(x, -cz, width / 2 - 0.011, depth / 2 - 0.011, 0, PI * 2);
      deck.holes.push(hole);
      W.turn(prof([0.5, 0], [0.49, 0.005], [0.45, 0.005], [0.43, -0.012],
        [0.35, -drop + 0.018], [0.29, -drop], [0, -drop]),
      x, 1.02, cz, steel, 'stainless', 12, { sx: width, sz: depth });
      W.rod([x, 1.02 - drop, cz], [x, 1.023 - drop, cz], 0.028, trim, 'metal', 8);
      W.pipe([[x, 1.02, z + 0.121], [x, 1.24, z + 0.121], [x, 1.285, z + 0.18],
        [x, 1.28, z + 0.275], [x, 1.219, z + 0.315]], 0.011, steel, 'stainless', 6, 9);
      W.rod([x, 1.02, z + 0.121], [x, 1.093, z + 0.121], 0.023, trim, 'metal', 7);
      W.rod([x, 1.074, z + 0.121], [x + 0.078, 1.115, z + 0.178], 0.007, steel, 'metal', 5);
    }
    W.add(new THREE.ShapeGeometry(deck, 6).rotateX(-PI / 2).translate(0, 1.02, 0), steel, 'stainless');
    W.box(centre, 1.01, z + 0.67, length, 0.02, 0.02, steel, 'stainless');
    for (let i = 0; i < 7; i++)
      W.box(end - 1.24 - 0.047 * i, 1.022, z + 0.404, 0.009, 0.004, 0.367, steel, 'stainless');
    // Soap and a pull-down towel pack. Wing plates keep spray off the
    // stack of bags and separate the vegetable rinse from hot equipment.
    W.box(end - 0.177, 1.483, z + 0.084, 0.124, 0.219, 0.128, white, 'powder', 0.012);
    W.box(end - 0.177, 1.448, z + 0.15, 0.018, 0.092, 0.004, 0x425866, 'laminate');
    W.box(end - 0.446, 1.652, z + 0.09, 0.257, 0.291, 0.14, 0x37434b, 'powder');
    W.box(end - 0.446, 1.484, z + 0.092, 0.204, 0.045, 0.001, white, 'laminate');
    for (const dx of [0.61, 1.61, 5.32])
      W.box(end - dx, 1.183, z + 0.349, 0.006, 0.326, 0.658, steel, 'stainless');
    // Wipeable back panels. Leave a narrow joint at each change of use.
    const joints = [0.06, 1.61, 2.86, 4.09, 5.32, 6.43, 7.43, 8.6];
    for (let i = 1; i < joints.length; i++) {
      const a = joints[i - 1], b = joints[i], hot = a >= 5.32, height = hot ? 1.24 : 0.845;
      W.box(end - (a + b) / 2, 1.02 + height / 2, z + 0.01, b - a - 0.003,
        height, 0.02, hot ? 0x989da0 : 0xc8d0cf, hot ? 'stainless' : 'enamel');
    }
    // Bracketed packing shelf. A rail grips the order slips above the
    // foil cutter, leaving the area below free for the current order.
    const rack = end - 2.24;
    W.box(rack, 1.517, z + 0.17, 1.2, 0.026, 0.3, steel, 'stainless');
    for (const s of sides) {
      const x = rack + s * 0.518;
      W.box(x, 1.402, z + 0.03, 0.032, 0.204, 0.02, trim, 'powder');
      W.rod([x, 1.318, z + 0.038], [x, 1.5, z + 0.294], 0.008, trim, 'metal', 4);
    }
    W.box(rack, 1.512, z + 0.327, 0.82, 0.024, 0.014, trim, 'metal');
    // 80 mm thermal paper. Tuck the cut edge into the rail and let
    // the free end curl out a little, as it does off a short roll.
    for (const [dx, id, h] of [[-0.208, 47, 0.116], [-0.113, 48, 0.082]]) {
      const slip = new THREE.PlaneGeometry(0.08, h, 1, 3), p = slip.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, (h / 2 - p.getY(i)) ** 2);
      slip.computeVertexNormals();
      print.shape('docket' + id, slip.translate(rack + dx, 1.503 - h / 2, z + 0.326).applyMatrix4(W.m));
    }
    // Stacked kraft cartons. Flared sides end under each locking lid.
    for (let i = 0; i < 4; i++) {
      const x = rack - 0.423 + 0.004 * sin(i * 4), y = 1.53 + 0.044 * i, f = z + 0.164 + 0.005 * cos(i);
      W.add(sweep(prof([-0.009, 0], [0, 0.04]), rect(0.232, 0.246), true)
        .rotateX(-PI / 2).translate(x, y, f), i % 2 ? 0xac8354 : 0xbc9063, 'laminate');
      W.box(x, y + 0.042, f, 0.238, 0.004, 0.252, 0xd2b389, 'laminate');
      W.box(x, y + 0.034, f + 0.124, 0.054, 0.012, 0.004, 0xc09b6c, 'laminate');
    }
    // Flat-handle bags lean into the wall. The gussets tuck in on
    // both sides and open slightly at the folded base on the shelf.
    for (const [dx, h, n] of [[0.231, 0.267, 4], [-0.079, 0.221, 3]]) {
      for (let i = 0; i < n; i++) {
        const x = rack + dx + 0.012 * sin(5 * i), rise = h - i * 0.009;
        const bottom = z + 0.061 + 0.02 * i, top = z + 0.032 + 0.015 * i;
        const path = [[-0.108, -1], [0.108, -1], [0.097, 0],
          [0.108, 1], [-0.108, 1], [-0.097, 0]];
        const bag = sweep(prof([0, 0], [0, rise], [-0.001, rise], [-0.001, 0]),
          path.map(([u, v]) => [u, v * 0.008]), true).rotateX(-PI / 2);
        const p = bag.attributes.position;
        for (let j = 0; j < p.count; j++) {
          const t = p.getY(j) / rise;
          p.setZ(j, p.getZ(j) * (1 - t * 0.5) + bottom + (top - bottom) * t);
        }
        bag.computeVertexNormals();
        W.add(bag.translate(x, 1.53, 0), i % 2 ? 0xbb9161 : 0xcea777, 'laminate');
        for (const s of sides) {
          const handle = [[-0.052, -0.006], [-0.052, 0.037], [-0.042, 0.047],
            [0.042, 0.047], [0.052, 0.037], [0.052, -0.006]];
          W.add(sweep(prof([0.008, 0], [-0.008, 0]), handle, false, false)
            .rotateX(-0.10).translate(x, 1.53 + rise, top + s * 0.003), 0xab8156, 'laminate');
        }
        if (i === n - 1) {
          const flap = [[-0.108, 0], [0.108, 0], [0.068, 0.054], [-0.068, 0.054]];
          const tilt = Math.atan2(top - bottom - 0.004, rise);
          W.add(block(flap, 0.002).rotateX(tilt).translate(x, 1.53, bottom + 0.0078),
            0xb68c5d, 'laminate');
        }
      }
    }
    W.box(rack + 0.19, 1.076, z + 0.126, 0.356, 0.112, 0.165, 0xe5e6da, 'powder');
    W.box(rack + 0.19, 1.113, z + 0.212, 0.342, 0.016, 0.007, trim, 'metal');
    W.box(rack + 0.201, 1.092, z + 0.215, 0.306, 0.026, 0.001, steel, 'stainless');
    // Lidded replenishment tubs, stored clear of a board for vegetables.
    W.box(end - 4.052, 1.032, z + 0.441, 0.605, 0.024, 0.39, 0x42745c, 'laminate');
    for (const [dx, n] of [[3.07, 2], [3.41, 1]]) for (let i = 0; i < n; i++) {
      const y = 1.02 + i * 0.142;
      W.add(sweep(prof([-0.012, 0], [0, 0.111], [0.006, 0.113], [0.006, 0.13], [-0.012, 0.13]),
        rect(0.301, 0.247), true).rotateX(-PI / 2).translate(end - dx, y, z + 0.227),
      i ? 0xc9bea5 : 0xa7b4a0, 'laminate');
      W.box(end - dx, y + 0.136, z + 0.227, 0.324, 0.012, 0.265, 0xe4e6de, 'powder');
    }
    grillHotLine(W, end, z, ceiling);
  }

  function grillHotLine(W, end, z, ceiling) {
    const steel = 0xb8bec0, ink = 0x252c30, plate = end - 5.97, fryer = end - 6.81;
    // Two-zone 615 × 400 mm plate and separate 8-litre baskets. The
    // bucket handles face the cook and stay over the front of the bench.
    W.box(plate, 1.085, z + 0.408, 0.615, 0.13, 0.4, steel, 'stainless');
    W.box(plate, 1.16, z + 0.392, 0.59, 0.02, 0.31, 0x383934, 'metal');
    W.box(plate, 1.1665, z + 0.216, 0.615, 0.033, 0.016, steel, 'stainless');
    W.box(plate, 1.152, z + 0.578, 0.565, 0.004, 0.022, ink, 'metal');
    W.box(fryer, 1.154, z + 0.33, 0.56, 0.268, 0.505, steel, 'stainless');
    W.box(fryer, 1.359, z + 0.138, 0.56, 0.142, 0.118, 0x484f51, 'metal');
    for (const s of sides) {
      const x = fryer + s * 0.133;
      W.box(x, 1.29, z + 0.385, 0.235, 0.004, 0.295, 0x593e1d, 'enamel');
      W.add(sweep(prof([0, 0], [0, 0.039], [0.004, 0.039], [0.004, 0]),
        rect(0.217, 0.274), true).rotateX(-PI / 2).translate(x, 1.292, z + 0.385), steel, 'metal');
      W.rod([x, 1.318, z + 0.518], [x, 1.37, z + 0.572], 0.006, steel, 'metal', 5);
      W.rod([x, 1.37, z + 0.571], [x, 1.39, z + 0.676], 0.015, ink, 'rubber', 6);
      for (const [u, y, v] of [[x, 1.361, 0.197], [plate + s * 0.212, 1.084, 0.608]])
        W.rod([u, y, z + v], [u, y, z + v + 0.026], 0.024, ink, 'powder', 8);
    }
    // Keep a clean landing between the fryer and spit. A folded tray
    // under the skewer catches slices and drippings.
    const sx = end - 7.98, sz = z + 0.398;
    W.box(sx, 1.029, sz, 0.65, 0.018, 0.535, steel, 'stainless');
    W.box(sx, 1.054, sz + 0.264, 0.65, 0.032, 0.007, steel, 'stainless');
    for (const s of sides)
      W.box(sx + s * 0.321, 1.054, sz - 0.0035, 0.008, 0.032, 0.528, steel, 'stainless');
    W.box(sx, 1.502, sz - 0.26, 0.45, 0.928, 0.12, ink, 'metal');
    W.box(sx, 1.522, sz - 0.195, 0.34, 0.77, 0.01, hdr(0xff6a20, 1.6), 'light');
    for (const s of sides)
      W.box(sx + s * 0.181, 1.522, sz - 0.183, 0.022, 0.802, 0.034, steel, 'stainless');
    for (let i = 0; i < 7; i++)
      W.box(sx, 1.204 + i * 0.106, sz - 0.176, 0.34, 0.007, 0.007, 0x7d8080, 'metal');
    W.box(sx, 1.997, sz - 0.12, 0.117, 0.062, 0.388, 0x666c71, 'metal');
    W.rod([sx, 1.038, sz], [sx, 1.966, sz], 0.012, steel, 'metal', 6);
    W.rod([sx, 1.078, sz], [sx, 1.085, sz], 0.106, steel, 'stainless', 12);
    // Successive slices leave a narrow base, uneven ridges of browned
    // edges and a freshly cut flank. Keep the shaft inside the stack.
    const layers = 54, segments = 16, crown = [], roast = [];
    const dark = new THREE.Color(0x321506), light = new THREE.Color(0xc99460), colour = new THREE.Color();
    let seed = 8291;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i <= layers; i++) {
      const t = i / layers;
      const r = 0.076 + 0.073 * (1 - (1 - t) ** 1.4) - 0.039 * t ** 12;
      crown.push([r + 0.006 * (next() - 0.5), 0.785 * t, true]);
    }
    crown.push([0.011, 0.804]);
    const meat = lathe(crown, segments), vertex = meat.attributes.position;
    for (let i = 0; i < vertex.count; i++) {
      const j = i % segments, k = floor(i / segments);
      const a = j * 2 * PI / segments, x = vertex.getX(i), y = vertex.getY(i), v = vertex.getZ(i);
      const ripple = 0.0022 * sin(2 * a + 0.78 * k) + 0.0028 * (next() - 0.5);
      const cut = max(0, cos(a - 0.64)) ** 6;
      const f = 1 + (k === 0 || k > layers ? 0 : 0.042 * (next() - 0.5) - cut * 0.15);
      vertex.setXYZ(i, x * f, y + (k ? 0.004 * cos(2 * a + k * 0.68) + ripple : 0), v * f);
      const brown = 0.45 + 0.18 * cos(3.26 * k + 1.58 * sin(2 * a)) + 0.52 * (next() - 0.58) + cut * 0.22;
      colour.lerpColors(dark, light, max(0, min(1, brown))).toArray(roast, i * 3);
    }
    meat.setAttribute('color', new THREE.Float32BufferAttribute(roast, 3));
    meat.computeVertexNormals();
    W.add(meat.translate(sx, 1.085, sz), 0xffffff, 'laminate');
    // One extractor over the entire hot line. Leave a clear throat
    // behind the turned-down fascia and run the riser to the ceiling.
    const hood = end - 6.95;
    W.box(hood, 2.385, z + 0.545, 3.2, 0.21, 1.05, steel, 'stainless');
    W.box(hood, 2.25, z + 1.055, 3.2, 0.06, 0.03, steel, 'stainless');
    W.box(hood, 2.23, z + 1.074, 3.2, 0.019, 0.008, 0x858b8e, 'stainless');
    W.box(hood, 2.274, z + 0.475, 3.08, 0.012, 0.81, ink, 'metal');
    for (let i = 0; i < 11; i++)
      W.box(hood, 2.251, z + 0.106 + i * 0.073, 3.04, 0.034, 0.036, steel, 'metal');
    W.box(hood, (ceiling + 2.49) / 2, z + 0.322, 0.72, ceiling - 2.49, 0.48, 0x9c9ea2, 'metal');
  }

  function grillCounter(W, x0, x1, zb, floorY) {
    const left = x0 + 1.75, right = x1 - 2.66, mid = (left + right) / 2, width = right - left;
    const z = zb + 1.18, steel = 0xb8bec0, ink = 0x1e2527;
    // Keep a preparation aisle behind the counter. At its right end
    // the clerk can reach the drinks fridge without crossing the queue.
    W.box(mid, (0.98 + floorY) / 2, z, width, 0.98 - floorY, 0.6, 0x676d70, 'metal');
    W.box(mid, 1, z, width + 0.04, 0.04, 0.64, steel, 'stainless', 0.004);
    W.box(mid, floorY + 0.05, z + 0.301, width, 0.1, 0.002, ink, 'laminate');
    for (let i = 1; i < 8; i++) W.box(left + width * i / 8, 0.604, z + 0.301, 0.004, 0.748, 0.002, 0x374043, 'metal');
    // Three covered hot wells closest to the spit. The 325 × 530 mm
    // rims carry pressed lids with a raised grip.
    for (let i = 0; i < 3; i++) {
      const x = left + 0.63 + i * 0.34;
      W.box(x, 1.025, z, 0.325, 0.01, 0.53, 0x62696b, 'metal', 0.004);
      W.box(x, 1.038, z, 0.305, 0.016, 0.51, steel, 'stainless', 0.007);
      W.pipe([[x - 0.055, 1.046, z], [x - 0.055, 1.082, z],
        [x + 0.055, 1.082, z], [x + 0.055, 1.046, z]], 0.006, ink, 'laminate', 5, 5);
    }
    const center = mid + 0.21;
    coldPans(W, center, z);
    // The glass is seated in a channel on the front lip. The same
    // brackets carry a folded stainless shelf clear of the pan grips.
    const end = center + 1.1, start = left + 0.2, xc = (end + start) / 2, length = end - start;
    const base = z + 0.305, angle = 0.27, h = 0.43, seam = base - h * Math.tan(angle);
    const g = new THREE.PlaneGeometry(length, h / cos(angle)).rotateX(-angle)
      .translate(xc, 1.026 + h / 2, (base + seam) / 2).applyMatrix4(W.m);
    level.mesh(glassMat, g, { cast: false });
    W.box(xc, 1.027, base, length, 0.014, 0.018, steel, 'stainless');
    for (const x of [start + 0.014, mid - 1.11, end - 0.014]) {
      W.rod([x, 1.026, base], [x, 1.456, seam], 0.009, steel, 'stainless', 6);
      W.box(x, 1.448, seam - 0.103, 0.021, 0.016, 0.223, steel, 'stainless');
    }
    W.box(xc, 1.462, seam - 0.097, length + 0.02, 0.012, 0.237, 0xd0d4d6, 'metal');
    // A clean wrap station between hot and cold service. Lidded tubs
    // of sauce stay with the cook and clear of the order handover.
    const prep = left + 1.88;
    W.box(prep, 1.029, z + 0.062, 0.54, 0.018, 0.345, 0xdfddcd, 'laminate', 0.005);
    for (const s of sides) {
      const x = prep + 0.078 * s;
      W.turn(prof([0.034, 0], [0.036, 0.155], [0.026, 0.17], [0.018, 0.174]), x, 1.02, z - 0.207, s < 0 ? 0xe4d7ba : 0xb24923, 'laminate', 8);
      W.turn(prof([0.021, 0], [0.021, 0.016], [0.01, 0.018], [0.004, 0.048], [0, 0.048]), x, 1.194, z - 0.207, ink, 'laminate', 8);
    }
    // A single touchscreen faces the clerk. Its back and post face
    // the street, beside the customer card reader and cash drawer.
    const till = right - 0.37;
    // The guest reads the prices while choosing fillings, then pays.
    wallMenu(W, 'grillMenu', right - 1.36, zb + 0.04, 3.05, 0.41, 0x333637);
    W.box(till, 0.876, z - 0.308, 0.414, 0.112, 0.016, ink, 'metal');
    W.box(till, 1.03, z - 0.038, 0.182, 0.02, 0.136, ink, 'laminate');
    W.rod([till, 1.04, z - 0.038], [till, 1.225, z - 0.038], 0.021, ink, 'metal', 8);
    const monitor = g => g.rotateX(0.21).translate(till, 1.225, z - 0.074);
    W.box(till, 1.225, z - 0.074, 0.31, 0.21, 0.042, 0x394147, 'laminate', 0.005, 0, 0.21);
    lit.shape('grillSale', monitor(new THREE.PlaneGeometry(0.282, 0.181).rotateY(PI)
      .translate(0, 0, -0.022)).applyMatrix4(W.m), undefined, 0.38);
    // The tilt plate meets the post. A service loop from the underside
    // returns into a grommet in the base, away from the card reader.
    W.add(monitor(new THREE.BoxGeometry(0.074, 0.061, 0.014).translate(0, -0.008, 0.027)), 0x293035, 'metal');
    for (let i = 0; i < 3; i++)
      W.add(monitor(new THREE.BoxGeometry(0.106, 0.003, 0.003)
        .translate(0, 0.047 + i * 0.009, 0.021)), 0x0c1012, 'laminate');
    W.rod([till + 0.066, 1.039, z - 0.004], [till + 0.066, 1.043, z - 0.004], 0.011, ink, 'rubber', 8);
    W.pipe([[till + 0.057, 1.129, z - 0.084], [till + 0.057, 1.085, z - 0.08],
      [till + 0.064, 1.067, z - 0.015], [till + 0.066, 1.041, z - 0.004]], 0.003, 0x101619, 'rubber', 5, 7);
    paymentPad(W, till - 0.186, z + 0.205);
    // The clerk can tear off the receipt without reaching across the
    // reader. Keep a clear landing between the napkins and glass guard.
    const printer = till - 0.325;
    W.box(printer, 1.077, z - 0.124, 0.127, 0.114, 0.127, 0x343a40, 'powder', 0.006);
    W.box(printer, 1.136, z - 0.104, 0.095, 0.004, 0.014, ink, 'rubber');
    W.box(printer, 1.149, z - 0.107, 0.079, 0.024, 0.001, 0xe2e3d9, 'laminate', 0, 0, -0.19);
    const napkins = till - 0.581;
    W.box(napkins, 1.087, z + 0.138, 0.146, 0.134, 0.107, steel, 'stainless', 0.007);
    W.box(napkins, 1.093, z + 0.193, 0.112, 0.048, 0.003, ink, 'rubber');
    W.box(napkins, 1.092, z + 0.195, 0.098, 0.037, 0.001, 0xe9e5d6, 'laminate');
    W.box(napkins, 1.077, z + 0.2, 0.096, 0.032, 0.001, 0xf3f2e5, 'laminate', 0, 0, -0.31);
  }

  // The gap under a PET base or can rim is too small for the contact
  // grid. Shade the deck itself using the actual footprint of each item.
  // Each ring shares an edge with the surrounding shelf. The underside,
  // empty slots and the shelf ticket do not receive a second surface.
  function coolerDeck(W, cx, y, z, width, liner, feet) {
    const tray = new THREE.BoxGeometry(width, 0.012, 0.472);
    tray.setIndex(Array.from(tray.index.array).filter(i => tray.attributes.normal.getY(i) < 0.5));
    tray.clearGroups();
    W.add(tray.translate(cx, y - 0.006, z), liner, 'powder');
    const edges = rect(width, 0.472, cx, -z).map(([u, v]) => new THREE.Vector2(u, v));
    const holes = feet.map(([u, v]) => Array.from({ length: 8 }, (_, i) => {
      const t = i * PI / 4;
      return new THREE.Vector2(u + 0.045 * cos(t), -v + 0.045 * sin(t));
    }));
    const idx = THREE.ShapeUtils.triangulateShape(edges, holes).flat(), pos = [], tone = [];
    const add = (x, v, k) => { pos.push(x, y, -v); tone.push(k, k, k); };
    for (const { x, y: v } of edges) add(x, v, v + z > 0 ? 0.55 : 0.96);
    for (const loop of holes) for (const p of loop) add(p.x, p.y, 0.92);
    feet.forEach(([u, v], n) => {
      const outer = 4 + n * 8, inner = pos.length / 3;
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8, t = i * PI / 4;
        add(u + 0.031 * cos(t), -v + 0.031 * sin(t), 0.095);
        idx.push(outer + i, outer + j, inner + j, outer + i, inner + j, inner + i);
        if (i > 0 && i < 7) idx.push(inner, inner + i, inner + j);
      }
    });
    W.add(geometry(pos, idx, tone), liner, 'powder');
  }

  // The low compressor, liner and lit door jambs enclose actual shelves.
  // Share the newsagent's bottle shapes and shelf prices. Only the jamb
  // LEDs and thermostat emit light. The stock takes the room lighting.
  function chiller(W, cx, zb, floorY, count, pitch) {
    const w = count * pitch, left = cx - w / 2;
    const base = 0.32, head = 2.08, mid = (base + head) / 2;
    const graphite = 0x43484b, steel = 0xb8bec2, liner = 0xcbd2d0;
    const plinth = floorY + 0.022;
    // The bottom condenser exhausts through a removable grille. Set
    // the plinth back so the cabinet settles on the tiled floor.
    W.box(cx, plinth - 0.011, zb + 0.353, w - 0.02, 0.022, 0.56, 0x222526, 'rubber');
    W.box(cx, (base + plinth) / 2, zb + 0.342, w, base - plinth, 0.604, 0x161818, 'powder');
    W.frame(prof([0, -0.036], [0, 0], [-0.016, 0], [-0.016, -0.036]),
      cx, (base + plinth) / 2, w, base - plinth, zb + 0.68, graphite, 'powder');
    for (let j = 0; j < 5; j++) W.box(cx, plinth + 0.034 + j * 0.026, zb + 0.661,
      w - 0.032, 0.004, 0.032, graphite, 'powder', 0, 0, 0.39);
    W.box(cx, mid, zb + 0.067, w, head - base, 0.054, liner, 'powder');
    W.box(cx, head + 0.058, zb + 0.36, w, 0.116, 0.64, graphite, 'powder', 0.006);
    W.card(lit, 'fridge', left + w - 0.137, 2.14, zb + 0.681, 0.094, 0.043, drinkCrop(-1), 0.67);
    // Narrow folded returns alongside the door seals. The insulated
    // sides have the same satin powder coat as the header and a pale
    // liner facing the shelves. Top and bottom trim are independent.
    for (const e of sides) {
      const x = cx + e * (w / 2 + 0.013);
      W.box(x, (plinth + head) / 2, zb + 0.335, 0.026, head - plinth, 0.59, graphite, 'powder', 0.003);
      W.box(x, head + 0.058, zb + 0.36, 0.026, 0.116, 0.64, graphite, 'powder', 0.003);
      W.box(x, (plinth + head) / 2, zb + 0.655, 0.026, head - plinth, 0.05, 0x32373a, 'powder', 0.003);
      W.box(x - e * 0.014, mid, zb + 0.33, 0.002, head - base, 0.472, liner, 'powder');
    }
    for (let i = 0; i <= count; i++) {
      const x = left + i * pitch;
      W.box(x, mid, zb + 0.609, 0.023, head - base, 0.042, graphite, 'metal');
      if (i < count) W.box(x + 0.017, mid, zb + 0.597, 0.011, head - base - 0.08, 0.014, hdr(0xecf5ff, 1.32), 'light');
    }
    const rows = [[4,4,5], [6,7,6], [2,2,3], [0,1,0], [4,5,4], [0,1,3]];
    for (const [row, labels] of rows.entries()) {
      const y = 0.368 + row * 0.286, feet = [];
      W.box(cx, y - 0.01, zb + 0.571, w - 0.008, 0.032, 0.01, 0x626c70, 'metal');
      for (let i = 0; i < count; i++) {
        const k = labels[i], x = left + (i + 0.5) * pitch;
        W.card(print, 'fridge', x, y - 0.01, zb + 0.577, 0.086, 0.029, drinkCrop(k, true));
        const n = count === 2 ? 6 : 8;
        for (let j = 0; j < n; j++) {
          const seed = row * 41 + i * 11 + j;
          if (seed % 11 === 5) continue;
          const u = x + (j - (n - 1) / 2) * (pitch - 0.08) / n;
          const z = zb + (seed % 7 === 1 ? 0.407 : 0.508) + 0.011 * sin(seed * 4);
          const bottle = drinkBottle(k, 8).rotateY(0.38 * sin(seed)).translate(u, y, z);
          feet.push([u, z]);
          // A few fuller lanes are visible at an angle behind the first
          // rank. Skip the recessed bottles and the gaps left by sales.
          if (count === 2 && i === row % 2 && j === 2 && seed % 7 !== 1) {
            print.shape('fridge', drinkBottle(k, 8).rotateY(-0.47).translate(u, y, z - 0.103)
              .applyMatrix4(W.m), drinkCrop(k));
            feet.push([u, z - 0.103]);
          }
          if (k >= 6 && seed % 4) print.shape('fridge', bottle.clone().translate(0, 0.123, 0).applyMatrix4(W.m), drinkCrop(k));
          print.shape('fridge', bottle.applyMatrix4(W.m), drinkCrop(k));
        }
      }
      if (count === 2) coolerDeck(W, cx, y, zb + 0.33, w - 0.004, liner, feet);
      else W.box(cx, y - 0.006, zb + 0.33, w - 0.004, 0.012, 0.472, liner, 'powder');
    }
    for (let i = 0; i < count; i++) {
      const x = left + (i + 0.5) * pitch, hand = i % 2 ? -1 : 1;
      const stile = x + hand * (pitch / 2 - 0.025), pull = stile - hand * 0.05;
      W.frame(prof([0, -0.03], [0, 0], [-0.027, 0], [-0.027, -0.03]), x, mid, pitch - 0.006, head - base, zb + 0.66, graphite, 'metal');
      glass(W, x, mid, zb + 0.64, pitch - 0.06, head - base - 0.054);
      W.rod([pull, mid - 0.1525, zb + 0.72], [pull, mid + 0.1525, zb + 0.72], 0.011, steel, 'stainless', 8);
      for (const y of [mid - 0.137, mid + 0.137]) W.rod([stile, y, zb + 0.652], [pull, y, zb + 0.72], 0.009, steel, 'stainless', 6);
    }
  }
  // The confectionery rack is fastened to the counter. Slim packets
  // sit on their sides behind the ticket channel in batches of a
  // single flavour. Stocks run down independently along each shelf.
  function tillShelf(W, cx, cz, floorY) {
    const steel = 0x444849;
    for (const s of sides) W.box(cx + s * 0.686, floorY + 0.391, cz + 0.405, 0.012, 0.782, 0.21, steel, 'metal');
    const stock = [[6, 6, 7, 7, 6], [0, 0, 1, 2, 3], [4, 4, 5, 5, 5]];
    stock.forEach((row, i) => {
      const y = 0.381 + i * 0.184, z = cz + 0.398;
      W.box(cx, y - 0.006, z, 1.36, 0.012, 0.165, steel, 'metal');
      W.box(cx, y, z + 0.085, 1.36, 0.038, 0.005, 0x1e2226, 'laminate');
      // Keep the rest of the street on the same seeded sequence.
      const lean = rnd(), gap = floor(rnd() * 10), low = rnd();
      row.forEach((flavour, j) => {
        const x = cx + (j - 2) * 0.27;
        if (j > 0) W.box(x - 0.135, y + 0.047, z, 0.003, 0.094, 0.16, steel, 'metal');
        W.card(print, 'prices', x, y, z + 0.0885, 0.053, 0.034, [flavour % 4 / 4, floor(flavour / 4) / 2, 0.25, 0.5]);
        for (let col = 0; col < 2; col++) {
          const r = rnd(), count = 1 + floor(2 * rnd());
          if (2 * j + col === gap && low < 0.67) continue;
          const setback = 0.04 * r * r;
          for (let k = 0; k < count; k++) {
            // The foil gathers at each end. Carry the printed face
            // over the upper fold where the player looks down at it.
            const g = new THREE.PlaneGeometry(0.126, 0.051, 3, 2);
            const p = g.attributes.position;
            for (let a = 0; a < p.count; a++) {
              const end = a % 4 === 0 || a % 4 === 3, top = a < 4;
              const u = Math.sign(p.getX(a)) * (end ? 0.063 : 0.051);
              const h = a < 8 ? 0.042 : 0;
              const fold = (end ? 0.011 : 0) + (top ? (end ? 0.003 : 0.024) : 0);
              p.setXYZ(a, u, h, -fold - h * (0.11 + 0.05 * lean));
              g.attributes.uv.setXY(a, 0.5 + u / 0.126, top ? 1 : a < 8 ? 0.82 : 0);
            }
            g.computeVertexNormals();
            g.translate(x + (col - 0.5) * 0.131, y + 0.042 * k, z + 0.071 - setback - k * 0.007);
            print.shape('bars', g.applyMatrix4(W.m), [flavour / 8, 0, 0.125, 1]);
          }
        }
      });
    });
  }

  // Harbour Mart: chillers, wall shelving and an island gondola of stock,
  // the counter with its till and lottery terminal, the tobacco gantry.
  function mart(W, x0, x1, door, zf, zb, floorY) {
    const green = 0x1f6b46;
    W.box((x0 + x1) / 2, 2.38, zb + 0.045, x1 - x0 - 0.04, 0.16, 0.01, green, 'laminate');
    const run = zf - 0.05 - (zb + 0.05);
    for (const e of [x0 + 0.025, x1 - 0.025]) W.box(e, 2.38, (zf + zb) / 2, 0.01, 0.16, run, green, 'laminate');
    // Chillers on the back wall by the door.
    chiller(W, x0 + 1.5, zb, floorY, 3, 0.9);
    // Stock waiting to be shelved stays on the rear wall.
    const s0 = x0 + 3.0, s1 = x1 - 3.0;
    shelving(W, s0, s1, zb + 0.04, 0.42, [0.32, 0.68, 1.04, 1.4, 1.76], 2.05);
    cases(W, s0, s1, 2.05, zb + 0.25, 0.38, 0.24);
    // Island gondola facing the window.
    const g0 = x0 + 1.9, g1 = x1 - 3.3, gz = -1.15;
    W.box((g0 + g1) / 2, 0.75, gz, g1 - g0, 1.3, 0.06, 0x3c4146, 'laminate');
    W.box((g0 + g1) / 2, FOOT + 0.07, gz + 0.18, g1 - g0, 0.14, 0.38, 0x2e3236, 'metal');
    [[0.32, [0.2, 0.86]], [0.68, [0.9, 0.96]], [1.04, [0.35, 0.5]]].forEach(([y, mix]) => {
      W.box((g0 + g1) / 2, y - 0.012, gz + 0.2, g1 - g0, 0.024, 0.38, 0xd8dadb, 'laminate');
      stockShelf(W, g0, g1, y, gz + 0.38, 0.34, 0.3, mix);
    });
    W.box((g0 + g1) / 2, 1.41, gz, g1 - g0 + 0.04, 0.03, 0.5, 0xd8dadb, 'laminate');
    // Keep the top of the low gondola open to preserve a sightline
    // from the checkout to the front door and the aisle.
    for (const e of [g0, g1]) {
      W.box(e, (FOOT + 1.395) / 2, gz, 0.04, 1.395 - FOOT, 0.76, 0x2e3236, 'metal');
    }
    // Counter, till, card reader, lottery terminal and a charity box.
    // Leave the middle of the counter free for scanning and bagging.
    const km = x1 - 1.56, kz = zb + 1.58, worktop = 1.02;
    const ink = 0x161b20, dark = 0x30363a, steel = 0x80888a;
    W.box(km, (floorY + 0.98) / 2, kz, 1.72, 0.98 - floorY, 0.6, dark, 'laminate', 0.01);
    W.box(km, 1.0, kz, 1.78, 0.04, 0.66, 0xcfcac0, 'laminate', 0.006);
    W.box(km, FOOT + 0.06, kz + 0.302, 1.72, 0.1, 0.004, ink, 'laminate');
    // The drawer opens to the clerk, below a pair of displays on a
    // shared post. The larger touchscreen tilts back toward the window.
    const till = km + 0.29;
    W.box(till, 0.89, kz - 0.305, 0.43, 0.13, 0.01, ink, 'metal');
    W.box(till, 0.919, kz - 0.318, 0.21, 0.022, 0.016, steel, 'metal');
    W.turn(prof([0.108, 0], [0.108, 0.011], [0.094, 0.018], [0, 0.018]), till, worktop, kz - 0.127, ink, 'laminate', 12);
    W.rod([till, 1.038, kz - 0.127], [till, 1.222, kz - 0.127], 0.022, dark, 'metal', 8);
    W.box(till, 1.222, kz - 0.127, 0.074, 0.048, 0.101, dark, 'metal');
    W.box(till, 1.24, kz - 0.19, 0.33, 0.219, 0.046, dark, 'laminate', 0.006, 0, 0.21);
    W.box(till, 1.237, kz - 0.062, 0.3, 0.207, 0.034, ink, 'laminate', 0.005);
    W.card(lit, 'checkout', till, 1.239, kz - 0.044, 0.274, 0.187, undefined, 0.78);
    // Thermal printer with tear bar facing the clerk. The scanner
    // glass lies just above the worktop beneath the bagging area.
    W.box(km + 0.59, 1.083, kz - 0.142, 0.142, 0.126, 0.174, dark, 'laminate', 0.008);
    W.box(km + 0.59, 1.154, kz - 0.151, 0.126, 0.016, 0.141, ink, 'laminate');
    W.box(km + 0.59, 1.165, kz - 0.194, 0.096, 0.006, 0.011, steel, 'metal');
    W.box(km - 0.11, 1.024, kz - 0.105, 0.262, 0.008, 0.193, steel, 'metal');
    W.box(km - 0.11, 1.029, kz - 0.105, 0.208, 0.002, 0.146, 0x231820, 'glass');
    paymentPad(W, km - 0.24, kz + 0.193);

    // Lottery terminal with the customer display above its ticket reader.
    const lottery = km - 0.644;
    W.box(lottery, 1.17, kz - 0.095, 0.249, 0.3, 0.216, ink, 'laminate', 0.01);
    W.card(lit, 'lottery', lottery, 1.22, kz + 0.014, 0.212, 0.144, undefined, 0.76);
    W.box(lottery, 1.084, kz + 0.015, 0.186, 0.026, 0.004, 0x050508, 'laminate');
    W.box(lottery, 1.065, kz + 0.038, 0.202, 0.012, 0.05, steel, 'metal');
    // Label over the curved tin, a sealed coin lid and a short tether.
    const tin = km + 0.728, depth = kz + 0.192;
    W.rod([tin, worktop, depth], [tin, 1.17, depth], 0.055, 0x112639, 'laminate', 16);
    print.shape('tin', new THREE.CylinderGeometry(0.056, 0.056, 0.134, 10, 1, true, -1.48, 2.96)
      .translate(tin, 1.096, depth).applyMatrix4(W.m));
    W.rod([tin, 1.17, depth], [tin, 1.184, depth], 0.058, 0xdc571a, 'laminate', 16);
    W.box(tin, 1.185, depth, 0.036, 0.002, 0.005, ink, 'laminate');
    W.box(tin + 0.037, 1.185, depth, 0.012, 0.002, 0.049, 0xefe3bd, 'laminate');
    W.pipe([[tin, 1.165, depth - 0.051], [tin + 0.014, 1.139, depth - 0.102],
      [tin + 0.04, 1.027, depth - 0.127], [tin + 0.04, worktop, kz]], 0.003, dark, 'metal', 4, 7);
    tillShelf(W, km, kz, floorY);
    // Tobacco gantry behind the counter.
    const t0 = x1 - 2.5, t1 = x1 - 0.25;
    W.box((t0 + t1) / 2, 1.62, zb + 0.18, t1 - t0 + 0.04, 1.46, 0.3, 0x15181a, 'laminate', 0.01);
    W.card(print, 'gantry', (t0 + t1) / 2, 1.62, zb + 0.332, t1 - t0 - 0.04, 1.4);
    W.box((t0 + t1) / 2, 2.41, zb + 0.2, t1 - t0 + 0.04, 0.12, 0.34, 0x15181a, 'laminate');
    W.box((t0 + t1) / 2, 2.36, zb + 0.372, t1 - t0 - 0.1, 0.02, 0.004, hdr(0xffffff, 1.2), 'light');
    W.box((t0 + t1) / 2, (floorY + 0.89) / 2, zb + 0.22, t1 - t0 + 0.04, 0.89 - floorY, 0.38, 0x2d3439, 'laminate');
    // Three tiers of free papers facing the window on an open rack.
    const stand = x1 - 0.45;
    W.box(stand, (floorY + 0.78) / 2, zf - 0.61, 0.6, 0.78 - floorY, 0.04, 0x2e3236, 'metal');
    for (const e of sides) W.box(stand + e * 0.295, (floorY + 0.8) / 2, zf - 0.42, 0.01, 0.8 - floorY, 0.34, 0x2e3236, 'metal');
    for (let r = 0; r < 3; r++) {
      const y = 0.78 - r * 0.12, z = zf - 0.435 + r * 0.04;
      W.box(stand, y, z, 0.58, 0.012, 0.31, 0x2e3236, 'metal');
      for (let k = -1; k <= 1; k++) {
        const x = stand + k * 0.19;
        W.box(x, y + 0.012, z, 0.18, 0.012, 0.26, pick([0xe9e6dc, 0xf1d8d0, 0xe6e9ef]), 'laminate');
        print.shape('news', new THREE.PlaneGeometry(0.18, 0.26).rotateX(-PI / 2).rotateY(W.yaw).translate(...W.at(x, y + 0.019, z)), [0, 0, 0.5, 1]);
      }
    }
    // Drink crates stacked by the door: moulded plastic with ribbed sides, a
    // rim, a hand hole in each end and bottles standing in the top one.
    const crate = (cx, y0, cz, c, full) => {
      const cw = 0.42, ch = 0.26, cd = 0.3, t = 0.012;
      // Stack on a solid foot. Each side fits between foot and rim.
      // Leave real openings through the end walls for the hand grips.
      const side = ch - 0.02 - 0.016, end = cd - 2 * t, cheek = (end - 0.11) / 2;
      W.box(cx, y0 + 0.01, cz, cw, 0.02, cd, c, 'laminate');
      for (const e of sides) {
        W.box(cx, y0 + 0.02 + side / 2, cz + e * (cd / 2 - t / 2), cw, side, t, c, 'laminate');
        const ex = cx + e * (cw / 2 - t / 2), grip = y0 + ch - 0.06;
        const wall = (a, b) => W.box(ex, (a + b) / 2, cz, t, b - a, end, c, 'laminate');
        wall(y0 + 0.02, grip - 0.017);
        wall(grip + 0.017, y0 + ch - 0.016);
        for (const k of sides) W.box(ex, grip, cz + k * (end - cheek) / 2, t, 0.034, cheek, c, 'laminate');
        W.box(cx, y0 + ch - 0.008, cz + e * (cd / 2 - 0.004), cw + 0.012, 0.016, 0.02, c, 'laminate');
        W.box(cx + e * (cw / 2 - 0.004), y0 + ch - 0.008, cz, 0.02, 0.016, cd - 0.028, c, 'laminate');
        for (let i = 1; i < 8; i++) W.box(cx - cw / 2 + (i * cw) / 8, y0 + ch / 2 - 0.012, cz + e * (cd / 2 + 0.003), 0.012, ch - 0.07, 0.006, c, 'laminate');
      }
      if (full) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const bx = cx - 0.15 + i * 0.1, bz = cz - 0.095 + j * 0.095;
        W.rod([bx, y0 + 0.02, bz], [bx, y0 + ch + 0.05, bz], 0.03, 0x2f4a2a, 'glass', 7, 0.014);
        W.rod([bx, y0 + ch + 0.05, bz], [bx, y0 + ch + 0.065, bz], 0.016, 0xc8a23a, 'metal', 7);
      }
    };
    for (let k = 0; k < 4; k++) crate(door + 0.8, floorY + k * 0.26, zf - 0.41, pick([0x1a5fb4, 0x1a5fb4, 0xc8102e, 0x2e2e2e]), k === 3);

  }

  // ---- Substation yard: a dwarf brick wall with painted railings, a gate
  // and gravel ----
  // The front line stands well back from the east car. Returns run down to
  // the kerb at both ends of the yard and turn along the kerb edge to stop
  // behind the car's nose, 0.2 m from the body, so the strip between the
  // car and the railings cannot be entered from the street or the tracks.
  const fz = STREET.fence, fx0 = 4.2, fx1 = 21.0, fk = KERB + 0.05;
  const fenceRuns = [
    // [start, end, the closed side]
    [[fx0, fz], [fx1, fz], [0, 1]],
    [[fx0, fz], [fx0, FACE], [1, 0]], [[fx1, fz], [fx1, FACE], [-1, 0]],
    [[fx0, fk], [fx0, fz], [1, 0]], [[fx1, fk], [fx1, fz], [-1, 0]],
    [[fx0, fk], [5.6, fk], [0, 1]], [[19.6, fk], [fx1, fk], [0, 1]],
  ];
  for (const [[ax, az], [bx, bz]] of fenceRuns) {
    level.box('metalDark', (ax + bx) / 2, 1.2, (az + bz) / 2, max(0.1, bx - ax), 2.4, max(0.1, bz - az), { render: false, map: false, surface: 'metal' });
  }
  // The facades below were tuned to the random sequence that follows one
  // draw per 155 mm of fence line; keep it.
  for (const [[ax, az], [bx, bz]] of fenceRuns) for (let t = 0.07; t < bx - ax + bz - az - 0.03; t += 0.155) rnd();
  // A one-brick wall with its public face on the collider's face, a stone
  // coping, and black railings on it: square bars on 125 mm centres with
  // spear tops between flat rails, and standards about every 2.5 m. The
  // returns run whole from the kerb to the building; the front and kerb
  // runs stop against them. The gate opening has railings to the ground.
  const wall = { t: 0.23, out: 0.05, h: 0.55 }, inset = wall.t / 2 - wall.out, cope = FOOT + wall.h + 0.06;
  const paint = 0x1b1e20, gate = [15.4, 18.6], gz = fz + inset, top = FOOT + 2.05;
  const spear = new THREE.ConeGeometry(0.022, 0.08, 4).rotateY(PI / 4);
  const runs = [
    [[fx0, fk - wall.out], [fx0, FACE], [1, 0]], [[fx1, fk - wall.out], [fx1, FACE], [-1, 0]],
    [[fx0 + wall.t - wall.out, fz], [fx1 - wall.t + wall.out, fz], [0, 1]],
    [[fx0 + wall.t - wall.out, fk], [5.6, fk], [0, 1]], [[19.6, fk], [fx1 - wall.t + wall.out, fk], [0, 1]],
  ];
  const upright = (x, z, y0) => {
    d.box(x, (y0 + top) / 2, z, 0.016, top - y0, 0.016, paint, 'enamel');
    d.add(spear.clone().translate(x, top + 0.04, z), paint, 'enamel');
  };
  for (const [[ax, az], [bx, bz], [ix, iz]] of runs) {
    const alongX = bz === az, len = alongX ? bx - ax : bz - az;
    const at = t => (alongX ? [ax + t, az + iz * inset] : [ax + ix * inset, az + t]);
    const along = (t0, t1, y, h, w, color, kind, r = 0) => {
      const [cx, cz] = at((t0 + t1) / 2);
      return alongX ? d.box(cx, y, cz, t1 - t0, h, w, color, kind, r) : d.box(cx, y, cz, w, h, t1 - t0, color, kind, r);
    };
    const opening = alongX && az === fz ? [gate[0] - 0.06 - ax, gate[1] + 0.06 - ax] : [len, len];
    for (const [t0, t1] of [[0, opening[0]], [opening[1], len]]) {
      if (t1 - t0 < 0.01) continue;
      const [cx, cz] = at((t0 + t1) / 2);
      level.box('brick', cx, FOOT + wall.h / 2, cz, alongX ? t1 - t0 : wall.t, wall.h, alongX ? wall.t : t1 - t0, { ...trim, uv: 2 });
      // The returns' coping sits a millimetre proud where the runs meet.
      along(t0, t1, FOOT + wall.h + 0.03 + (alongX ? 0 : 0.001), 0.06, wall.t + 0.04, 0xb5afa2, 'stone', 0.008);
      for (const y of [cope + 0.1, FOOT + 1.95]) along(t0, t1, y, 0.04, 0.012, paint, 'enamel');
      for (let t = t0 + 0.06; t < t1 - 0.03; t += 0.125) upright(...at(t), cope);
      const n = max(1, Math.ceil((t1 - t0) / 2.5));
      for (let k = 0; k <= n; k++) {
        const [x, z] = at(t0 + min(max(((t1 - t0) * k) / n, 0.03), t1 - t0 - 0.03));
        d.box(x, (cope + top) / 2, z, 0.05, top - cope, 0.05, paint, 'enamel');
        d.add(new THREE.SphereGeometry(0.04, 8, 5).translate(x, top + 0.04, z), paint, 'enamel');
      }
    }
  }
  // Double gate between two square piers: bars to the ground on three
  // rails, a drop bolt and a padlocked chain at the meeting stiles.
  for (const x of gate) {
    d.box(x, FOOT + 1.1, gz, 0.12, 2.2, 0.12, paint, 'enamel');
    d.add(new THREE.ConeGeometry(0.09, 0.1, 4).rotateY(PI / 4).translate(x, FOOT + 2.25, gz), paint, 'enamel');
  }
  for (const [a, b] of [[gate[0] + 0.08, 16.98], [17.02, gate[1] - 0.08]]) {
    for (const y of [FOOT + 0.15, FOOT + 1.05, FOOT + 1.95]) d.box((a + b) / 2, y, gz, b - a, 0.04, 0.012, paint, 'enamel');
    for (let x = a + 0.03; x < b; x += 0.125) upright(x, gz, FOOT + 0.06);
  }
  d.box(17.0, FOOT + 1.0, gz - 0.02, 0.05, 0.35, 0.02, 0x4b5154, 'metal');
  d.box(17.0, FOOT + 0.98, gz - 0.06, 0.08, 0.1, 0.04, 0x9b7a2a, 'metal', 0.01);
  d.add(new THREE.TorusGeometry(0.025, 0.006, 4, 10, PI).translate(17.0, FOOT + 1.03, gz - 0.06), 0xc0c4c6, 'metal');
  for (let k = 0; k < 7; k++) d.add(new THREE.TorusGeometry(0.018, 0.005, 4, 8).rotateY(k % 2 ? PI / 2 : 0).translate(16.85 + k * 0.03, FOOT + 1.1 - abs(k - 3) * 0.01, gz - 0.035), 0x9aa0a2, 'metal');
  // One warning along the fixed section and one on the opening gate.
  for (const x of [8.2, 16.0]) {
    d.box(x, FOOT + 1.55, gz - 0.013, 0.202, 0.252, 0.012, 0x4b5154, 'metal');
    print('danger', x, FOOT + 1.55, gz - 0.02, 0.2, 0.25);
  }
  // Gravel bed and equipment cabinets in the yard.
  d.box((fx0 + fx1) / 2, FOOT + 0.01, (fz + FACE) / 2, fx1 - fx0 - 0.1, 0.02, FACE - fz - 0.1, 0x6e6a62, 'stone');
  // Feeder pillars: green steel on concrete plinths, a pair of doors on
  // lift-off hinges with a triangle-key lock, louvres low in the doors,
  // the warning label, and road grime splashed up from the base.
  for (const [x, w] of [[6.3, 1.4], [9.0, 1.1], [14.0, 1.6]]) {
    const cz = FACE - 0.75, zf = cz - 0.35, green = 0x4f6157;
    d.box(x, FOOT + 0.07, cz, w + 0.16, 0.14, 0.86, 0x8d8a84, 'stone', 0.012);
    d.box(x, FOOT + 0.92, cz, w, 1.56, 0.7, green, 'enamel', 0.02);
    d.box(x, FOOT + 1.73, cz, w + 0.08, 0.07, 0.8, 0x46574e, 'enamel', 0.02);
    d.box(x, FOOT + 0.93, zf - 0.001, 0.006, 1.44, 0.004, 0x151816, 'laminate');
    for (const e of sides) {
      d.box(x + e * (w / 2 - 0.035), FOOT + 0.93, zf - 0.001, 0.005, 1.44, 0.004, 0x151816, 'laminate');
      for (const y of [0.45, 1.4]) d.rod([x + e * (w / 2 - 0.02), FOOT + y - 0.05, zf - 0.012], [x + e * (w / 2 - 0.02), FOOT + y + 0.05, zf - 0.012], 0.012, 0x39423d, 'metal', 8);
      d.rod([x + e * 0.07, FOOT + 1.02, zf], [x + e * 0.07, FOOT + 1.02, zf - 0.022], 0.022, 0x2b2e2c, 'metal', 3);
      for (let k = 0; k < 6; k++) d.box(x + e * w / 4, FOOT + 0.34 + k * 0.04, zf - 0.004, w * 0.32, 0.012, 0.008, 0x3d4a43, 'enamel', 0, 0, 0.5);
    }
    level.decalA('leak' + (x > 10 ? 2 : 1), new THREE.Vector3(x, FOOT + 0.5, zf), new THREE.Vector3(0, 0, -1), w * 0.95, 0.75, PI, { lift: 0.004 });
    print('danger', x, FOOT + 1.4, zf - 0.006, 0.17, 0.21);
  }
  // Nobody sweeps the closed strip: leaves and grit drift against the wall.
  const drift = [];
  for (let k = 0; k < 160; k++) {
    const h = t => (sin(k * 12.9898 + t * 78.233) * 43758.5453) % 1, u = abs(h(1)), v = abs(h(2)), a = abs(h(3)) * 2 * PI;
    const x = fx0 + 0.2 + u * (fx1 - fx0 - 0.4), z = fz - 0.06 - v * v * 0.9, l = 0.03 + abs(h(4)) * 0.04, w = l * 0.45;
    const c = new THREE.Color([0x6b4a22, 0x8a5a1e, 0xa8782a, 0x5a3a1c, 0x7a6a2a][floor(abs(h(5)) * 5)]).toArray(), c2 = c.map(q => q * 0.7);
    const p = (s0, t0) => [x + s0 * cos(a) - t0 * sin(a), FOOT + 0.004 + 0.003 * abs(s0) / l, z + s0 * sin(a) + t0 * cos(a)];
    drift.push({ p: [p(-l, 0), p(0, -w), p(l, 0), p(0, w)], c: [c2, c, c2, c], n: [0, 1, 0] });
  }
  d.add(quads(drift), 0xffffff, 'leaf');

  // ---- End terraces: the street turns the corner at both ends ----
  const TERRACE = { wall: 'brick', trim: 0xb4aa9c, head: 'gauged', sash: [2, 1], joinery: 0xe8e6df, cornice: 'dentil', quoins: 'brick', top: 13.2, no: 1 };
  // Closed bi-fold doors protect the rail passages below the end terraces.
  // The centre seal parts around the contact wire. The support cable above
  // it terminates at a separate anchor on the lintel.
  function railGate(s) {
    const W = wallSpace(d, s * END_WALL, TRACK.z, -s * PI / 2);
    const { halfGate: half, head } = TRACK;
    const frame = 0x354046, edge = 0x242b2e, strip = 0x101719, zinc = 0x818b8c;
    // The reveal stays dark between the leaves. Its back sits immediately
    // in front of the existing gate hall wall and its gameplay boundary.
    W.box(0, head / 2, -0.125, 2 * half, head, 0.018, strip, 'powder');
    W.box(0, head + 0.25, 0.025, 2 * half + 0.32, 0.54, 0.16, frame, 'powder', 0.009);
    W.box(0, head + 0.49, 0.12, 2 * half + 0.34, 0.035, 0.048, zinc, 'metal', 0.004);
    for (const side of sides) {
      W.box(side * (half + 0.07), head / 2, 0.006, 0.16, head, 0.16, frame, 'powder', 0.006);
      // Hinged pairs open into pockets beyond the building line. Their
      // stiles carry the centre seal and the knuckles of the folding joint.
      for (let k = 0; k < 2; k++) {
        const pitch = half / 2, u = side * (k + 0.5) * pitch;
        const leaf = (a, b, y0, y1) => W.box(side * (a + b) / 2, (y0 + y1) / 2, -0.032,
          b - a, y1 - y0, 0.072, k ? 0x535d60 : 0x596568, 'powder');
        if (k) leaf(pitch + 0.006, half - 0.006, 0.145, head - 0.028);
        else {
          leaf(0.006, pitch - 0.006, 0.145, 5.56);
          leaf(0.13, pitch - 0.006, 5.56, 5.86);
          leaf(0.006, pitch - 0.006, 5.86, head - 0.028);
        }
        // The bottom brush steps up over the pavement on the shop side.
        const kerb = s === side ? KERB - TRACK.z : half;
        const a = k * pitch + 0.006, b = (k + 1) * pitch - 0.006;
        if (kerb > a) W.box(side * (a + min(kerb, b)) / 2, 0.083, -0.032, min(kerb, b) - a, 0.124, 0.06, strip, 'rubber');
        if (kerb < b) W.box(side * (kerb + b) / 2, 0.133, -0.032, b - kerb, 0.024, 0.06, strip, 'rubber');
        W.box(u, 0.31, 0.006, pitch - 0.025, 0.28, 0.004, 0x41494b, 'metal');
        for (const y of [0.53, 1.03, 2.32, 3.08, 3.85, 4.62, 5.39]) {
          W.box(u, y, 0.009, pitch - 0.03, 0.022, 0.012, 0x3b4649, 'powder');
        }
        if (!k) {
          // One narrow vision strip per centre leaf with a rubber reveal.
          W.box(u, 1.69, 0.012, 0.21, 0.98, 0.017, strip, 'rubber', 0.008);
          W.box(u, 1.69, 0.022, 0.172, 0.94, 0.004, 0x192329, 'glass');
        }
      }
      for (const [x, z] of [[half - 0.006, 0.09], [half / 2, 0.02]]) {
        W.box(side * x, head / 2, 0.002, 0.025, head - 0.27, 0.04, edge, 'metal');
        for (const y of [0.42, 1.98, 3.62, 5.72]) {
          W.box(side * x, y, z - 0.006, 0.084, 0.1, 2 * z - 0.015, frame, 'metal');
          W.rod([side * x, y - 0.067, z * 2], [side * x, y + 0.067, z * 2], 0.018, zinc, 'metal', 7);
        }
      }
    }
    for (const [a, b] of [[0.145, 5.55], [5.87, head - 0.024]]) W.box(0, (a + b) / 2, -0.012, 0.046, b - a, 0.057, strip, 'rubber');
    for (const k of sides) {
      W.box(k * 0.13, 5.71, 0.008, 0.018, 0.284, 0.02, strip, 'rubber');
      W.box(0, 5.71 + k * 0.151, 0.008, 0.278, 0.018, 0.02, strip, 'rubber');
    }
    // Red stop aspect while the leaves are shut. Two lenses sit under
    // individual hoods on the ticket-office side of the opening.
    const u = -s * (half + 0.075);
    W.box(u, 2.89, 0.158, 0.194, 0.394, 0.15, 0x14191b, 'powder', 0.014);
    for (const i of sides) {
      const y = 2.89 + i * 0.088;
      W.rod([u, y, 0.227], [u, y, 0.249], 0.074, edge, 'metal', 12);
      W.rod([u, y, 0.249], [u, y, 0.256], 0.06, i > 0 ? hdr(0xff2812, 2.6) : 0x112620, i > 0 ? 'light' : 'glass', 12);
      W.box(u, y + 0.074, 0.278, 0.15, 0.006, 0.099, 0x191d20, 'powder');
    }
  }
  function endTerrace(s) {
    const b = TERRACE, z0 = END_START, len = FACE - z0;
    const W = wallSpace(d, s * END_WALL, z0 + len / 2, -s * PI / 2);
    const lx = u => s * (u - len / 2), top = b.top, cornice = top - 0.75;
    const span = (a, c) => [min(lx(a), lx(c)), max(lx(a), lx(c))];
    const wallBox = (u0, u1, y0, y1) => level.box(b.wall, s * 32.81, (y0 + y1) / 2, z0 + (u0 + u1) / 2, 0.4, y1 - y0, u1 - u0, { ...trim, uv: 2 });
    // The first storey skips the rail opening. The higher floors keep
    // the regular four-bay rhythm. Cut both the wall and string course
    // clear of the door beam and the overhead cable.
    const axis = TRACK.z - z0, left = axis - TRACK.halfGate, right = axis + TRACK.halfGate;
    const { start: g0, counter: g1, end: t1 } = OFFICE, m0 = 0.26, m1 = 1.16, du = len - 1.1;
    const ww = 1.3, bays = Array.from({ length: 4 }, (_, j) => 0.5 + (j + 0.5) * (len - 1) / 4);
    const rows = [[5.45, 1.45, [bays[0], bays[1], 11.42]], [7.95, 1.65, bays], [10.55, 1.45, bays]];
    const holes = [[left, right, 0, TRACK.head], [g0, t1, 0, 3.1], [du - 0.55, du + 0.55, 0, 2.78]];
    for (const [y, h, centres] of rows) for (const u of centres) holes.push([u - ww / 2, u + ww / 2, y, y + h]);
    const cuts = [...new Set([0, top, ...holes.flatMap(r => r.slice(2))])].sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const a = cuts[j - 1], c = cuts[j];
      let x = 0;
      for (const [u, v] of holes.filter(r => r[2] < c && a < r[3]).sort((p, q) => p[0] - q[0])) {
        if (u > x) wallBox(x, u, a, c);
        x = v;
      }
      if (x < len) wallBox(x, len, a, c);
    }
    rows.forEach(([y, h, centres], f) => {
      for (const u of centres) windowBay(W, b, lx(u), y, ww, h, { first: f === 0, on: rnd() < 0.38, shallow: true });
    });
    for (const [a, c] of [[0, left - 0.15], [right + 0.15, len]]) {
      const [x, y] = span(a, c);
      W.run(MOULD.string, [[x, 0], [y, 0]], 5.0, b.trim, 'stone');
    }
    railGate(s);
    for (const [u, inward] of [[0, 1], [len, -1]]) quoin(W, b, lx(u), inward * s, ground + 0.06, cornice - 0.02);
    // At the west corner the main wall starts its moulding at the
    // same height. Butt the return against its 25 mm bottom step.
    const ends = span(0, s < 0 ? FRONT - z0 - 0.025 : len);
    W.run(CORNICE.dentil, ends.map(x => [x, 0]), cornice, b.trim, 'stone');
    dentils(W, -len / 2 + 0.06, len / 2 - 0.05, cornice + 0.135, b.trim);
    W.run(MOULD.coping, [[-len / 2, 0], [len / 2, 0]], top, b.trim, 'stone');
    downpipe(W, lx(len - 0.35), cornice - 0.1, ground + 0.14);

    // The machine sits at the pedestrian end of the office. The
    // opposite pier contains the stair door for the flats.
    for (const [a, c] of [[0, m0], [m1, g0], [t1, left - 0.15], [right + 0.15, du - 0.7], [du + 0.7, len]]) {
      const [p, q] = span(a, c);
      W.box((p + q) / 2, FOOT + 0.22, 0.015, q - p, 0.44, 0.03, 0x2b2f33, 'stone', 0.006);
      W.run(prof([0, 0], [0.03, 0], P.ovolo(0.03, 0, 0, 0.035, 2), [0, 0.035]), [[p, 0], [q, 0]], FOOT + 0.44, 0x2b2f33, 'stone');
    }
    const paint = 0x1d2b3a, [fa, fc] = span(g0, t1);
    // A small desk name above the transaction window. The ferry name
    // belongs on the terminal across the platform.
    const plaque = lx((g1 + t1) / 2);
    W.box(plaque, 3.44, 0.01, 1.114, 0.203, 0.02, paint, 'powder', 0.003);
    letters(W, { text: 'Tram tickets', font: 'bold PX sans-serif', cap: 0.084, face: 0xf2f0df, kind: 'powder', side: 0x797d80 }, plaque, 3.44, 0.02, 0.003);
    // Office window: mullions, transom and a panelled stallriser; behind,
    // the counter and the clerk's wall.
    const og = -0.03, wk = (g1 - g0) / 3;
    shopFrame(W, [g0, g0 + wk, g0 + 2 * wk, g1, t1].map(lx).sort((a, b) => a - b), og, paint);
    W.box((fa + fc) / 2, 3.12, og, fc - fa, 0.08, 0.1, paint, 'enamel');
    glass(W, (fa + fc) / 2, 2.87, og - 0.01, fc - fa, 0.44, outGlass);
    {
      const [a, c] = span(g0, g1);
      // The panel ends at the underside of the 75 mm stone sill.
      W.box((a + c) / 2, (FOOT + 0.505) / 2, og - 0.02, c - a, 0.505 - FOOT, 0.04, paint, 'enamel');
      W.run(SHOPP.stallSill, [[a, og - 0.012], [c, og - 0.012]], 0.58, b.trim, 'stone');
    }
    for (let k = 0; k < 3; k++) {
      const u = g0 + (k + 0.5) * wk;
      W.frame(SHOPP.sunk, lx(u), (FOOT + 0.55) / 2 + 0.01, wk - 0.16, 0.26, og, paint, 'enamel');
      glass(W, lx(u), 1.59, og - 0.01, wk - 0.06, 2.0, outGlass);
    }
    // The office and the booth behind the ticket window are interior-mapped
    // rooms: the gate hall wall stands 0.14 m behind this face.
    const office = KELVIN[5].clone().multiplyScalar(0.45);
    rooms(W, { x: lx((g0 + g1) / 2), y0: 0.59, y1: 3.1, w: g1 - g0, z: -0.13, floorY: FOOT, size: [officeWidth, 3.0, 2.4], back: 'office', crop: [0, 0, 0.5, 1], furn: 'desk', tone: office });
    rooms(W, { x: lx((g1 + t1) / 2), y0: 1.1, y1: 2.6, w: t1 - g1 - 0.06, z: -0.13, floorY: FOOT, size: [salesWidth, 3.0, 1.6], back: 'office', crop: [0.5, 0, 0.5, 1], tone: office });
    W.box(lx((g0 + g1) / 2), 0.95, -0.088, g1 - g0, 0.04, 0.07, 0x8f8678, 'laminate');
    // Ticket window: a counter ledge, a stainless deal tray, a round speech
    // grille in the glass and the hours above it.
    const tu = (g1 + t1) / 2, tw = t1 - g1 - 0.06;
    glass(W, lx(tu), 1.85, og - 0.01, tw, 1.5, outGlass);
    W.box(lx(tu), 1.06, 0.0, tw, 0.04, 0.09, 0xc9cfd2, 'metal', 0.005);
    W.box(lx(tu), 1.03, -0.06, 0.5, 0.06, 0.1, 0xaab0b3, 'metal');
    W.box(lx(tu), 1.06, -0.085, tw, 0.04, 0.08, 0x8f8678, 'laminate');
    W.box(lx(tu), (FOOT + 1.04) / 2, -0.05, tw, 1.04 - FOOT, 0.04, 0x2a3540, 'enamel');
    for (let r = 1; r <= 4; r++) W.add(new THREE.TorusGeometry(0.03 * r, 0.004, 3, 16).translate(lx(tu), 1.55, og - 0.006), 0xc9cfd2, 'metal');
    // The street desk keeps the same hours as the ticket hall. Mount
    // its notice on the glass, clear of the transaction grille.
    W.card(print, 'deskHours', lx(tu), 1.89, og - 0.009, 0.33, 0.22);
    // The ticket machine set flush into the pier, under a small canopy.
    const mu = lx((m0 + m1) / 2);
    W.box(mu, 1.2, 0.02, m1 - m0, 2.0, 0.04, 0x2a3038, 'enamel', 0.01);
    platformMachine(level, W, lit, print, mu, 0);
    W.box(mu, 2.27, 0.117, 0.972, 0.038, 0.242, 0x1d2b3a, 'paint', 0.004);
    drip(level, W.at(mu - 0.486, 0, 0.238), W.at(mu + 0.486, 0, 0.238), 2.251);
    W.add(new THREE.PlaneGeometry(0.572, 0.038).rotateX(PI / 2).translate(mu, 2.25, 0.16), hdr(0xfff2dc, 1.65), 'light');
    // Name the street at the occupied corners, above the house doors.
    W.box(lx(du), 3.59, 0.003, 0.662, 0.342, 0.006, 0x2a2a2a, 'enamel');
    W.card(print, 'streetName', lx(du), 3.59, 0.008, 0.64, 0.32);
    // House door: an architrave, a hood on consoles, a panelled door with
    // its knocker, letter plate and numbered fanlight, a bell push.
    const dx = lx(du), dz = -0.11, dw = 0.92;
    W.frame(MOULD.architrave, dx, (FOOT + 2.78) / 2, 1.1, 2.78 - FOOT, 0, b.trim, 'stone');
    W.run(MOULD.hood, [[dx - 0.8, 0], [dx + 0.8, 0]], 2.98, b.trim, 'stone');
    for (const e of sides) W.add(prism(HOOD_CONSOLE, 0.08).translate(dx + e * 0.72, 2.64, 0), b.trim, 'stone');
    for (const e of sides) W.box(dx + e * 0.505, (FOOT + 2.76) / 2, -0.055, 0.09, 2.76 - FOOT, 0.11, 0x2f2b28, 'stone');
    W.box(dx, 2.78, -0.055, 1.1, 0.04, 0.11, 0x2f2b28, 'stone');
    // A stone step with a bullnosed nosing, its tread dished by wear; the
    // door stands on it.
    const step = 0.17;
    W.run(prof([0, 0], [0.36, 0], [0.36, step - 0.012], P.cavetto(0.36, step - 0.012, 0.348, step, 3), [0.3, step - 0.002], [0.2, step - 0.005, 1], [0.1, step - 0.003, 1], [0, step]),
      [[dx - 0.6, dz], [dx + 0.6, dz]], FOOT, 0x8d8a83, 'stone');
    W.box(dx, (FOOT + step + 2.3) / 2, dz, dw, 2.3 - FOOT - step, 0.04, 0x2a3a31, 'enamel', 0.006);
    for (const [py, ph] of [[0.62, 0.7], [1.6, 0.95]]) for (const e of sides) {
      W.frame(SHOPP.sunk, dx + e * 0.21, py, 0.3, ph, dz + 0.02, 0x2a3a31, 'enamel');
      W.block(rect(0.2, ph - 0.1, dx + e * 0.21, py), dz, 0.032, 0.012, 0x2a3a31, 'enamel');
    }
    W.box(dx, 2.33, dz, dw + 0.04, 0.06, 0.06, 0x2a3a31, 'enamel');
    glass(W, dx, 2.55, dz - 0.01, dw, 0.4, dryGlass);
    const no = lettering(String(s > 0 ? 2 : 1), 'bold PX serif', 0.105, 0.01, 0.002);
    if (no) W.add(no.face.translate(dx, 2.56, dz), 0xd4b25a, 'metal');
    W.box(dx, 1.12, dz + 0.024, 0.28, 0.07, 0.008, 0xc7a55a, 'metal', 0.002);
    W.rod([dx, 1.55, dz + 0.02], [dx, 1.55, dz + 0.041], 0.016, 0xc7a55a, 'metal', 8);
    W.add(new THREE.TorusGeometry(0.05, 0.008, 6, 14).translate(dx, 1.5, dz + 0.035), 0xc7a55a, 'metal');
    W.rod([dx + 0.34, 1.05, dz + 0.02], [dx + 0.34, 1.05, dz + 0.07], 0.022, 0xc7a55a, 'metal', 10, 0.03);
    W.box(dx + s * 0.79, 1.3, 0.008, 0.08, 0.2, 0.016, 0xc9cfd2, 'metal', 0.004);
    for (let k = 0; k < 3; k++) W.rod([dx + s * 0.79, 1.36 - k * 0.05, 0.014], [dx + s * 0.79, 1.36 - k * 0.05, 0.02], 0.008, 0x2a2e31, 'metal', 6);
    W.box(dx, 2.972, 0.1, 0.22, 0.008, 0.1, hdr(0xffd7a0, 2.2), 'light');
  }

  // ---- Kerb, channel, gullies, covers and tactile paving ----
  // Half-battered granite kerb in 915 mm units with open joints, a
  // channel of setts in front and cast-iron gully gratings at the falls.
  const kx0 = -32.6, kx1 = 32.6, units = round((kx1 - kx0) / 0.915), ku = (kx1 - kx0) / units;
  const K = wallSpace(d, 0, KERB, 0);
  const kerbProfile = prof([-0.16, FOOT + 0.003], [-0.024, FOOT + 0.003], [0.004, FOOT - 0.025], [0.004, 0.001], [-0.16, 0.001]);
  // The granite stops where the boarding kerb begins.
  const bx0 = BOARD.x0 - FALL, bx1 = BOARD.x1 + FALL;
  for (let i = 0; i < units; i++) {
    let a = kx0 + i * ku, b = a + ku;
    const c = jitter(0x77797a, 0.07);
    if (a < bx1 && b > bx0) {
      if (a < bx0) b = bx0;
      else if (b > bx1) a = bx1;
      else continue;
    }
    K.run(kerbProfile, [[b - 0.003, 0], [a + 0.003, 0]], 0, c, 'stone');
  }
  {
    // Boarding kerb: precast concrete units with a rounded nosing, two on
    // each ramp, where the top falls and the face swings back to the line.
    const nose = [[0, -0.03]];
    for (let k = 1; k <= 4; k++) { const a = (k / 4) * (PI / 2); nose.push([0.03 - 0.03 * cos(a), -0.03 + 0.03 * sin(a)]); }
    const section = [[0, null], ...nose, [0.32, 0]];
    const ends = [bx0, bx0 + FALL / 2];
    for (let k = 0; k <= 15; k++) ends.push(BOARD.x0 + ((BOARD.x1 - BOARD.x0) * k) / 15);
    ends.push(BOARD.x1 + FALL / 2, bx1);
    const list = [];
    for (let i = 0; i + 1 < ends.length; i++) {
      const xa = ends[i] + 0.003, xb = ends[i + 1] - 0.003, c = jitter(0x9a978f, 0.05).toArray();
      const end = x => { const z = boardEdge(x); return [z, boardY(x, z) + 0.006]; };
      const [za, ta] = end(xa), [zb, tb] = end(xb);
      const at = ([o, h], x, z, t) => [x, h === null ? 0.001 : t + h, z + o];
      for (let k = 0; k + 1 < section.length; k++) {
        const [p, q] = [section[k], section[k + 1]];
        const n = [0, q[0] - p[0], -((q[1] ?? -0.2) - (p[1] ?? -0.2))];
        list.push({ p: [at(p, xa, za, ta), at(p, xb, zb, tb), at(q, xb, zb, tb), at(q, xa, za, ta)], c: [c, c, c, c], n: [0, n[1], n[2]] });
      }
    }
    d.add(quads(list), 0xffffff, 'stone');
  }
  const gullies = [-27.8, -15.2, -1.0, 12.6, 27.4];
  d.box(0, 0.002, KERB - 0.13, kx1 - kx0, 0.004, 0.25, 0x1b1c1d, 'stone');
  // Setts show only their tops: the dark bed between them reads as the
  // joints. Leaves have drifted along the channel against the kerb.
  const setts = [], leaves = [];
  for (const [z, off] of [[KERB - 0.062, 0], [KERB - 0.18, 0.1]]) {
    for (let x = kx0 + off; x < kx1 - 0.2; x += 0.2) {
      if (gullies.some(g => abs(x + 0.1 - g) < 0.36)) continue;
      const y = 0.01 + rnd() * 0.004, c = jitter(0x55585b, 0.14).toArray(), a = x + 0.004, b = x + 0.196;
      if (off === 0 && x + 0.2 > bx0 && x < bx1) continue;
      setts.push({ p: [[a, y, z - 0.052], [b, y, z - 0.052], [b, y, z + 0.052], [a, y, z + 0.052]], c: [c, c, c, c], n: [0, 1, 0] });
    }
  }
  d.add(quads(setts), 0xffffff, 'stone');
  for (let i = 0; i < 90; i++) {
    const g = pick(gullies), x = rnd() < 0.6 ? g + (rnd() - 0.5) * 2.4 : kx0 + rnd() * (kx1 - kx0), z = boardEdge(x) - 0.02 - rnd() * rnd() * 0.22;
    const a = rnd() * 2 * PI, l = 0.035 + rnd() * 0.04, w = l * 0.45, curl = 0.002 + rnd() * 0.003;
    const c = new THREE.Color(pick([0x6b4a22, 0x8a5a1e, 0xa8782a, 0x5a3a1c, 0x7a6a2a])).toArray(), c2 = c.map(v => v * 0.7);
    // Trap leaves at the kerb, keeping them on their actual sett. A
    // curled tip can reach across a joint, clear of the grating.
    const top = setts.find(({ p }) => x > p[0][0] && x < p[2][0] && z > p[0][2] && z < p[2][2]);
    if (!top || z + max(abs(l * sin(a)), abs(w * cos(a))) > boardEdge(x) - 0.004) continue;
    const y = top.p[0][1] + 0.0006;
    const at = (u, v) => [x + u * cos(a) - v * sin(a), y + curl * abs(u) / l, z + u * sin(a) + v * cos(a)];
    leaves.push({ p: [at(-l, 0), at(0, -w), at(l, 0), at(0, w)], c: [c2, c, c2, c], n: [0, 1, 0] });
  }
  d.add(quads(leaves), 0xffffff, 'leaf');
  for (const g of gullies) {
    const z = boardEdge(g) - 0.19;
    d.box(g, 0.008, z, 0.56, 0.016, 0.36, 0x2b2d2f, 'metal', 0.004);
    d.box(g, 0.0165, z, 0.46, 0.001, 0.27, 0x050506, 'laminate');
    // Nine ribs meet the central spine. Seat the surround between
    // the two end bars to leave a single top face at every joint.
    d.box(g, 0.019, z, 0.46, 0.006, 0.022, 0x3a3c3e, 'metal');
    for (const e of sides) {
      for (let k = -4; k <= 4; k++) d.box(g + k * 0.05, 0.019, z + e * 0.073, 0.024, 0.006, 0.124, 0x3a3c3e, 'metal');
      d.box(g + e * 0.24, 0.019, z, 0.02, 0.006, 0.27, 0x3a3c3e, 'metal');
      d.box(g, 0.019, z + e * 0.145, 0.5, 0.006, 0.02, 0x3a3c3e, 'metal');
      d.box(g + e * 0.15, 0.02, z + 0.165, 0.06, 0.01, 0.03, 0x2b2d2f, 'metal');
    }
  }
  // Inspection covers: chequered steel in a recessed frame, and a small
  // round stopcock lid with concentric ribs.
  const cover = (x, z, size) => {
    const y = FOOT;
    for (const e of sides) {
      d.box(x + e * (size / 2 + 0.02), y + 0.003, z, 0.04, 0.006, size + 0.08, 0x4a4c4e, 'metal');
      d.box(x, y + 0.003, z + e * (size / 2 + 0.02), size, 0.006, 0.04, 0x4a4c4e, 'metal');
    }
    d.box(x, y + 0.0025, z, size, 0.005, size, 0x34363a, 'metal');
    const n = 9, p = size / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      d.box(x - size / 2 + (i + 0.5) * p, y + 0.0065, z - size / 2 + (j + 0.5) * p, p * 0.62, 0.003, p * 0.2, 0x45484b, 'metal', 0, (i + j) % 2 ? PI / 2 : 0);
    }
    for (const e of sides) d.box(x + e * size * 0.3, y + 0.0055, z, 0.05, 0.001, 0.018, 0x0b0b0c, 'laminate');
  };
  // One by the shop chiller and one by the chemist's cash machine.
  // Keep the latter away from the valve box in the patched trench
  // and outside the doorway and tactile strip.
  cover(-22.2, 24.45, 0.6);
  cover(1.2, 24.73, 0.39);
  {
    const r = 0.14, pts = [[r + 0.02, FOOT], [r + 0.02, FOOT + 0.006], [r + 0.004, FOOT + 0.006], [r + 0.004, FOOT + 0.003]];
    for (let i = 0; i <= 10; i++) pts.push([r * (1 - i / 10), FOOT + 0.004 + (i % 2) * 0.002]);
    d.add(lathe(prof(...pts), 24).translate(27.6, 0, 25.0), 0x3e4043, 'metal');
  }
  // The platform-edge tactile strip is drawn by the footway shader.

  // ---- Street furniture: bins and bollards ----
  const solid = (x, y, z, w, h, depth, surface = 'metal') =>
    level.box('metalDark', x, y, z, w, h, depth, { render: false, map: false, surface });
  const iron = 0x1c2124, gilt = 0xb8913e;
  // Clear the laundry door return and the catenary plate at x = −4.
  // Leave access to the four bolts and the chemist's cash machine.
  for (const x of [-27.1, -3.25]) {
    // Cast-iron litter bin: a moulded plinth, a fluted barrel, a gilt band,
    // the posting slot and a domed lid with a knob.
    const z = FACE - 0.55, T = (p, c, k, segs = 32, o) => d.add(lathe(p, segs, o).translate(x, FOOT, z), c, k);
    T(prof([0.255, 0], [0.255, 0.035], P.ovolo(0.255, 0.035, 0.226, 0.1, 3), [0.226, 0.12]), iron, 'enamel');
    T(prof([0.226, 0.12], [0.236, 0.3, 1], [0.236, 0.6, 1], [0.228, 0.78]), iron, 'enamel', 48, { flutes: 24, depth: 0.035 });
    T(prof([0.24, 0.78], P.torus(0.24, 0.78, 0.84, 0.012, 4), [0.24, 0.86], [0.205, 0.86]), gilt, 'metal');
    T(prof([0.205, 0.86], [0.205, 0.96]), 0x060708, 'laminate', 24);
    T(prof([0.205, 0.96], [0.255, 0.96], [0.258, 0.97], [0.252, 0.985], P.cavetto(0.252, 0.985, 0.05, 1.035, 5), [0.03, 1.035], P.cavetto(0.03, 1.035, 0, 1.06, 3)), iron, 'enamel');
    for (let k = 0; k < 4; k++) {
      const a = PI / 4 + k * PI / 2;
      d.rod([x + 0.228 * sin(a), FOOT + 0.86, z + 0.228 * cos(a)], [x + 0.228 * sin(a), FOOT + 0.96, z + 0.228 * cos(a)], 0.012, iron, 'enamel', 6);
    }
    d.box(x, FOOT + 0.5, z - 0.246, 0.12, 0.15, 0.012, gilt, 'metal', 0.004);
    solid(x, FOOT + 0.53, FACE - 0.55, 0.5, 1.06, 0.5);
  }
  for (const x of [-30.5, -29.3, 23.8, 25.0]) {
    // Cannon bollard: a flared foot, a tapered barrel with a white band, a
    // bead, a collar and a domed cap with a ball finial.
    const z = KERB + 0.4, T = (p, c, k) => d.add(lathe(p, 16).translate(x, FOOT, z), c, k);
    const ball = curve(6, t => { const a = -1.1 + t * (PI / 2 + 1.1); return [0.032 * cos(a), 0.915 + 0.032 * sin(a)]; });
    T(prof([0.105, 0], [0.105, 0.03], P.ovolo(0.105, 0.03, 0.08, 0.12, 4), [0.072, 0.66], P.torus(0.072, 0.66, 0.7, 0.012, 4),
      [0.066, 0.74], [0.082, 0.745], [0.082, 0.785], [0.07, 0.79], P.cavetto(0.07, 0.79, 0.02, 0.88, 5), ball, [0, 0.947]), 0x15181a, 'enamel');
    T(prof([0.0744, 0.5], [0.0762, 0.5], [0.0755, 0.56], [0.0735, 0.56]), 0xdcdcd4, 'enamel');
    solid(x, FOOT + 0.475, KERB + 0.4, 0.14, 0.95, 0.14);
  }

  // ---- Grooved rails, seals and retractable protection at each gate ----
  // Each rail is laid flush in the asphalt. Across it from the field side:
  // a bitumen seal, the 55 mm head polished by the wheels, the 36 mm groove
  // full of grime, the duller guard lip and another seal.
  const railLen = 2 * (END_WALL + 0.11);
  // The head is a strip of the road surface itself: only its middle 25 mm
  // is bright where the wheels run, dulling to the edges and in patches
  // of brown film along the run, so it reads as a line set in the road.
  // The head is one continuous polished strip where the wheels run, duller
  // toward its edges, with a little brown film on the edges only, so the
  // highlight never breaks into dashes. The groove beside it is rusty on
  // its sides and full of black grime at the bottom.
  const strip = (w, h, paint, srgb) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping; t.repeat.set(railLen / 12, 1);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  let filmSeed = 911;
  const fr = () => (filmSeed = (filmSeed * 16807) % 2147483647) / 2147483647;
  const film = Array.from({ length: 70 }, () => [fr() * 1024, 6 + fr() * 40, fr() < 0.5 ? 0 : 7, 0.25 + fr() * 0.35]);
  const polish = strip(1024, 8, x => {
    x.fillStyle = '#6a6762'; x.fillRect(0, 0, 1024, 8);
    x.fillStyle = '#8f9295'; x.fillRect(0, 1, 1024, 6);
    x.fillStyle = '#b4b8bb'; x.fillRect(0, 2, 1024, 4);
    for (const [u, w, y, a] of film) { x.fillStyle = `rgba(98,68,44,${a})`; x.fillRect(u, y, w, 1); }
  }, true);
  const polishR = strip(1024, 8, x => {
    x.fillStyle = 'rgb(0,120,0)'; x.fillRect(0, 0, 1024, 8);
    x.fillStyle = 'rgb(0,70,0)'; x.fillRect(0, 1, 1024, 6);
    x.fillStyle = 'rgb(0,38,0)'; x.fillRect(0, 2, 1024, 4);
  }, false);
  const railHead = new THREE.MeshStandardMaterial({ name: 'tideway-rail-head', color: 0xffffff, map: polish, roughnessMap: polishR, metalness: 0.85, roughness: 1 });
  level.mats.applyUnify(railHead, { grime: 0.1, wet: 0.4, rmin: 0.1, sat: 1, contact: 0, streaks: 0 });
  // Groove across its 36 mm: rust on both sides, grime in the bottom.
  const groove = new THREE.MeshStandardMaterial({ name: 'tideway-rail-groove', color: 0xffffff, roughness: 0.7, metalness: 0.2,
    map: strip(256, 8, x => {
      x.fillStyle = '#5a3b28'; x.fillRect(0, 0, 256, 8);
      x.fillStyle = '#2a1d15'; x.fillRect(0, 2, 256, 4);
      x.fillStyle = '#0c0b0a'; x.fillRect(0, 3, 256, 2);
    }, true) });
  level.mats.applyUnify(groove, { grime: 0.3, wet: 0.9, rmin: 0.3, sat: 1, contact: 0, streaks: 0 });
  // A long edge only millimetres above the bed projects to almost zero
  // area when viewed along the platform. Split the ribbons before clipping
  // so depth interpolation stays local even beyond the hall. The rubber
  // and inner lip sit flush in adjacent channels. Only their tops show.
  const ribbon = (width,y,z) => new THREE.PlaneGeometry(railLen,width,Math.ceil(railLen))
    .rotateX(-PI/2).translate(0,y,z);
  for (const z of [20.78, 22.22]) {
    const t = Math.sign(z - 21.5);
    level.mesh(railHead,ribbon(0.055,0.002,z),{ cast:false });
    level.mesh(groove,ribbon(0.036,0.0012,z-t*0.0455),{ cast:false });
    d.add(ribbon(0.012,0.002,z-t*0.0695),0x3e4143,'metal');
    for (const e of [0.035,-0.083]) d.add(ribbon(0.015,0.002,z+t*e),0x0a0a0b,'rubber');
  }
  // Each stop folds back into three separate floor pockets. The rails
  // continue through the gaps between them and under the doors. Side
  // bolsters take the outer skirt, the middle pair carry a common shoe.
  const safety = 0xc48a23, black = 0x272c2f, zinc = 0x899195, rubber = 0x1b1e20;
  for (const s of sides) {
    const X = u => s * (TRACK.stop + u);
    for (const offset of [-0.965, 0, 0.965]) {
      const z = TRACK.z + offset, w = offset ? 0.321 : 1.165;
      d.box(X(0.65), 0.006, z, 1.274, 0.012, w, black, 'metal');
      for (const k of sides) {
        d.box(X(0.65), 0.015, z + k * (w / 2 - 0.017), 1.27, 0.006, 0.034, zinc, 'metal');
        for (const u of [0.065, 0.65, 1.235]) d.bolt(X(u), 0.018, z + k * (w / 2 - 0.017), 0.009, 0x767c7a, 0, 1, 0);
      }
      for (const dz of offset ? [0] : [-0.376, 0.376]) {
        const v = z + dz;
        // Main arm pivots at the front. The narrow piston disappears
        // into the rear cylinder as the head folds away from the car.
        const arm = new THREE.Shape([[0.272, 0.062], [0.452, 0.062], [0.739, 0.824], [0.543, 0.866]]
          .map(([u, y]) => new THREE.Vector2(X(u), y)));
        d.add(new THREE.ExtrudeGeometry(arm, { depth: 0.114, bevelEnabled: false }).translate(0, 0, v - 0.057), safety, 'powder');
        for (const u of [0.38, 1.142]) {
          d.box(X(u), 0.063, v, 0.192, 0.102, 0.208, safety, 'powder', 0.007);
          d.rod([X(u), 0.106, v - 0.116], [X(u), 0.106, v + 0.116], 0.042, zinc, 'metal', 8);
        }
        d.rod([X(1.142), 0.106, v], [X(0.851), 0.547, v], 0.052, black, 'metal', 9);
        d.rod([X(0.851), 0.547, v], [X(0.677), 0.811, v], 0.032, zinc, 'metal', 9);
        // Energy absorber and exposed ram behind the impact shoe.
        d.rod([X(0.731), 0.804, v], [X(0.342), 0.804, v], 0.117, safety, 'powder', 12);
        d.rod([X(0.342), 0.804, v], [X(0.093), 0.804, v], 0.075, zinc, 'metal', 11);
      }
      d.box(X(0.093), 0.804, z, 0.052, 0.27, w - 0.028, safety, 'powder', 0.012);
      d.box(X(0.043), 0.804, z, 0.052, 0.211, w - 0.065, rubber, 'rubber', 0.009);
      for (const k of sides) d.box(X(0.042), 0.804, z + k * (w / 2 - 0.071), 0.055, 0.16, 0.025, 0xc5c2ae, 'enamel');
    }
    // Preserve the original cover footprint and the portal boundary.
    solid(X(0.65), 0.55, TRACK.z, 1.3, 1.1, 2.3);
  }

  // ---- Overhead line: staggered contact wire and sagging messenger ----
  const end = END_WALL - 0.7;
  const wire = [[-end, TRACK.z], [-23, 21.72], [-4, 21.28], [3.3, 21.72], [23, 21.28], [end, TRACK.z]];
  const CW = CONTACT_WIRE.height, MW = 6.43, copper = 0x5d4632;
  for (let i = 0; i + 1 < wire.length; i++) {
    const [ax, az] = wire[i], [bx, bz] = wire[i + 1], len = hypot(bx - ax, bz - az), sag = 0.012 * len;
    const at = t => [ax + (bx - ax) * t, MW - 4 * sag * t * (1 - t), az + (bz - az) * t];
    d.rod([ax, CW, az], [bx, CW, bz], CONTACT_WIRE.radius, copper, 'wire', 5);
    const n = Math.ceil(len / 1.0);
    for (let k = 0; k < n; k++) d.rod(at(k / n), at((k + 1) / n), 0.0055, 0x6d5a44, 'wire', 4);
    const m = max(1, round(len / 2.4) - 1);
    for (let k = 1; k <= m; k++) {
      const p = at(k / (m + 1));
      d.rod([p[0], p[1] - 0.012, p[2]], [p[0], CW + 0.018, p[2]], 0.0032, 0x7a6a56, 'wire', 4);
      d.box(p[0], p[1] - 0.012, p[2], 0.03, 0.024, 0.02, 0x8e989b, 'metal');
      d.box(p[0], CW + 0.012, p[2], 0.04, 0.02, 0.022, 0x8e989b, 'metal');
    }
  }
  const lenses = wire.slice(1, -1).map(([u, z], i) => {
    solid(u, 3.5, 24.9, 0.34, 7, 0.34);
    return catenaryPole(d, u, z, 27 + i);
  });
  poleThrow(level, lenses);
  // Wall lanterns light the footway and shopfronts in the long gaps
  // between the lighting columns: on the party walls and the substation's
  // middle pier, above the shop cornices.
  for (const x of [-24.6, -14.2, 12.8, 30.0]) wallLantern(level, d, x, 4.93);
  kitchenExtract(level, d, -13.4, 4.48);
  lockedBike(d, 8.746, 23.93);
  for (const s of sides) {
    // The contact wire passes through the insulating slot. Anchoring
    // the messenger above the lintel leaves the collector's path free.
    const xw = s * (END_WALL - 0.105), z = TRACK.z;
    d.rod([s * end, CW, z], [s * (END_WALL + 0.117), CW, z], CONTACT_WIRE.radius, copper, 'wire', 5);
    d.box(xw - s * 0.012, MW, z, 0.024, 0.246, 0.264, 0x3c4448, 'metal', 0.004);
    for (const a of sides) for (const b of sides) d.bolt(xw - s * 0.024, MW + a * 0.089, z + b * 0.1, 0.012, 0x8a8f92, -s, 0, 0);
    d.rod([xw - s * 0.024, MW, z], [xw - s * 0.15, MW, z], 0.016, zinc, 'metal', 6);
    d.add(new THREE.TorusGeometry(0.03, 0.008, 4, 10).translate(xw - s * 0.18, MW, z), zinc, 'metal');
    d.add(lathe(prof([0.012, 0], [0.018, 0.02], [0.018, 0.14], [0.012, 0.16]), 8).rotateZ(s * PI / 2).translate(xw - s * 0.21, MW, z), 0x9aa0a3, 'metal');
    d.add(insulatorGeo(0.3).rotateZ(s * PI / 2).translate(xw - s * 0.38, MW, z), 0x6e4a32, 'enamel');
    d.rod([xw - s * 0.37, MW, z], [s * end, MW, z], 0.01, zinc, 'metal', 6);
  }

  // ---- The platform shelter's fittings. Its glass screens, posts,
  // canopy and bench are built with the stop; these are visual only. The
  // shelter stands on the raised platform, so all of it is lifted. ----
  const shelter = (d, lift) => {
    // Screens are framed in dark grey anodised aluminium, which stays a
    // dull line at night where bright steel glowed white.
    const sz = 15.1, steelC = 0xc4c9cc, frame = 0x3a3f44, navy = 0x123a51;
    for (const s of sides) {
      const gx = 2.1 * s, z0 = sz - 1.275, z1 = sz + 1.275;
      // The 12 mm screen sits in continuous glazing channels. Carry
      // the head to the canopy and grip both ends of the low rail.
      for (const z of [z0, z1]) {
        d.box(gx, 1.737, z, 0.046, 3.444, 0.036, frame, 'metal', 0.003);
        d.box(gx, 3.444, z, 0.082, 0.012, 0.068, frame, 'metal', 0.002);
        d.box(gx, 0.008, z, 0.096, 0.016, 0.075, frame, 'metal', 0.002);
        for (const e of sides) d.box(gx + e * 0.008, 1.57, z + (z < sz ? 0.02 : -0.02), 0.005, 3.056, 0.005, 0x111213, 'rubber');
      }
      d.box(gx, SHELTER_RAIL, sz, 0.041, 0.042, 2.514, frame, 'metal', 0.003);
      for (const y of [0.021, 3.119]) {
        d.box(gx, y, sz, 0.038, 0.04, 2.514, frame, 'metal', 0.003);
        for (const e of sides) d.box(gx + e * 0.008, y + (y < 1 ? 0.022 : -0.022), sz, 0.005, 0.005, 2.5, 0x111213, 'rubber');
      }
      // Manifestation (TidewayArtwork glassMarks) on both faces of the
      // glass: the whole east screen, and the rear part of the west one,
      // behind the timetable case standing outside its front (stopFurniture,
      // z sz + CASE_Z). Local x runs along the screen (x = sz - z), z out of it.
      const screen = new THREE.Matrix4().makeRotationY(PI / 2).setPosition(gx, lift, sz);
      if (s > 0) marksFor(level).pane(screen, 0, 2.55, { t: 0.0065 });
      else marksFor(level).pane(screen, (1.275 - CASE_Z[0] + 0.04) / 2, 1.275 + CASE_Z[0] - 0.04, { t: 0.0065 });
      // Gutter along the canopy edge, its water channel and a downpipe
      // down the outer face of the post.
      const gz = sz + s * 1.82;
      d.box(0, 3.5, gz, 6.9, 0.1, 0.12, navy, 'powder', 0.03);
      d.box(0, 3.546, gz, 6.86, 0.01, 0.09, 0x0a0c0e, 'laminate');
      d.rod([-3.45, 3.55, gz + s * 0.06], [3.45, 3.55, gz + s * 0.06], 0.011, navy, 'powder', 6);
      for (const e of sides) d.box(e * 3.455, 3.51, gz, 0.012, 0.11, 0.13, navy, 'powder', 0.004);
      const px = 3.0, pz = sz + s * 1.46 + s * 0.091;
      d.pipe([[px, 3.45, gz], [px, 3.3, gz], [px, 3.1, pz], [px, 2.9, pz]], 0.03, navy, 'powder', 10, 8);
      d.rod([px, 2.9, pz], [px, 0.18, pz], 0.03, navy, 'powder', 10);
      d.pipe([[px, 0.18, pz], [px, 0.06, pz + s * 0.03], [px, 0.03, pz + s * 0.12]], 0.03, navy, 'powder', 10, 6);
      for (const y of [0.6, 1.6, 2.6]) d.box(px, y, pz - s * 0.03, 0.065, 0.019, 0.054, navy, 'powder');
    }
    // Soffit ribs under the canopy every 1.1 m.
    for (let x = -3.3; x <= 3.31; x += 1.1) d.box(x, 3.43, sz, 0.05, 0.04, 3.44, navy, 'powder');
    // The four posts as extruded aluminium sections over the stop's plain
    // posts: rounded corners, a cover strip in a channel down each face, a
    // cast shoe on a bolted base plate and a bracket head under the canopy.
    for (const x of [-3, 3]) for (const s of sides) {
      const z = sz + s * 1.46, grey = 0x2c3136;
      d.box(x, 1.98, z, 0.11, 2.94, 0.11, navy, 'powder', 0.009);
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const fx = x + nx * 0.0555, fz = z + nz * 0.0555, ax = nx ? 0.003 : 0.026, az = nz ? 0.003 : 0.026;
        d.box(fx, 1.98, fz, ax, 2.9, az, 0x0b1a24, 'powder');
        d.box(fx + nx * 0.001, 1.98, fz + nz * 0.001, nx ? 0.003 : 0.012, 2.9, nz ? 0.003 : 0.012, 0x1d4a63, 'powder');
      }
      d.box(x, 0.27, z, 0.158, 0.54, 0.158, grey, 'metal', 0.012);
      d.box(x, 0.0075, z, 0.214, 0.015, 0.214, grey, 'metal', 0.003);
      for (const a of sides) for (const b of sides) d.bolt(x + a * 0.091, 0.015, z + b * 0.091, 0.009, 0x8a8f92, 0, 1, 0);
      d.box(x, 3.42, z, 0.146, 0.06, 0.146, navy, 'powder', 0.006);
    }
    // Rounded nosing along the canopy's outer edges.
    for (const s of sides) {
      d.rod([-3.44, 3.65, sz + s * 1.76], [3.44, 3.65, sz + s * 1.76], 0.022, navy, 'powder', 8);
      d.rod([s * 3.44, 3.65, sz - 1.76], [s * 3.44, 3.65, sz + 1.76], 0.022, navy, 'powder', 8);
    }
    // Silt, moss and fallen leaves on the canopy top, banked against the
    // nosings where the water stands, and a few whole leaves lying loose.
    level.mesh(new THREE.MeshStandardMaterial({ name: 'tideway-shelter-silt', map: roofSilt(), transparent: true, depthWrite: false, roughness: 0.6,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    new THREE.PlaneGeometry(6.84, 3.48).rotateX(-PI / 2).translate(0, lift + 3.651, sz), { cast: false });
    for (let i = 0; i < 14; i++) {
      const a = (i * 2.39) % (2 * PI), edge = i % 3 ? 1.6 : 0.6 + (i % 5) * 0.2;
      const lx = ((i * 0.618) % 1 - 0.5) * 6.4, lz = sz + (i % 2 ? 1 : -1) * edge;
      d.add(leafGeo(0.05 + (i % 4) * 0.012).rotateY(a).translate(lx, 3.656 + (i % 3) * 0.002, lz),
        [0x6b4a22, 0x8a5a1e, 0x5a4a1c, 0x7a3a18][i % 4], 'leaf');
    }
    // A card validator on the post by the east screen.
    const vx = 3.055, vz = sz - 1.46;
    d.box(vx + 0.01, 1.2, vz, 0.02, 0.5, 0.1, steelC, 'stainless');
    d.box(vx + 0.065, 1.2, vz, 0.09, 0.34, 0.15, 0xf2c230, 'powder', 0.012);
    d.box(vx + 0.065, 1.41, vz, 0.11, 0.06, 0.17, 0x2a2e31, 'powder', 0.01, 0, 0, -0.25);
    lit('validator', vx + 0.111, lift + 1.25, vz, 0.1, 0.1, PI / 2);
    d.rod([vx + 0.11, 1.1, vz], [vx + 0.114, 1.1, vz], 0.035, 0x2a2e31, 'laminate', 16);
  };
  shelter(raiseDetail(d, STOP.top), STOP.top);

  for (const b of BUILDINGS) {
    yield;
    facade(b);
  }
  for (const s of sides) {
    yield;
    endTerrace(s);
  }
  yield;
  finishFloors();
}

// ---------------------------------------------------------------------------
// The raised tram platform (STOP in TidewayFinish): its paving as a height
// field that players and bots walk on, precast edge units with a rounded
// nosing along the cars, and the yellow line painted on them. What stands
// on the platform is placed by the stop itself, on stopFloor.

// An indexed sheet over a grid of x and z, at height y(x, z), facing up.
function sheet(xs, zs, y) {
  const pos = [], idx = [], n = zs.length;
  for (const x of xs) for (const z of zs) pos.push(x, y(x, z), z);
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < n; j++) {
    const a = i * n + j, b = a + 1, c = a + n, e = c + 1;
    idx.push(a, b, c, b, e, c);
  }
  return geometry(pos, idx);
}
// a to b in n equal steps, both ends included.
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

export function tramStop(level, d, { paving, forecourt, line, edgeUnits }) {
  const { back, edge, end, crossing, run } = STOP, foot = end + run, lip = 0.36;
  // Columns are close where the floor falls to the ends and to the crossing
  // between the cars, a metre apart along the level stretch.
  const half = [...steps(0, crossing, 4), ...steps(crossing, crossing + run, 12), ...steps(crossing + run, end, 17), ...steps(end, foot, 12)];
  const xs = [...new Set(half.map(x => +x.toFixed(4)))].flatMap(x => (x ? [-x, x] : [0])).sort((a, b) => a - b);
  // Rows: the back ramp, the forecourt's edge at z 13, then close rows over
  // the cone of the crossing and the back of the edge units.
  const backRows = [...steps(back, back + run, 10).filter(z => z < 12.95), 13];
  const stopRows = [13, back + run, ...steps(edge - run, edge - lip, 11), edge - lip / 2, edge];
  // Forecourt concrete tops out at 8 mm, so the ramp starts just above it.
  level.mesh(forecourt, sheet(xs, backRows, (x, z) => max(stopFloor(x, z) + 0.003, 0.012)), { worldUV: 1, cast: false });
  level.mesh(paving, sheet(xs, stopRows, (x, z) => stopFloor(x, z) + 0.003), { worldUV: 4, cast: false });
  {
    // Collider: the exact floor and its edge face down to the tramway.
    const top = sheet(xs, [...backRows, ...stopRows.slice(1)], stopFloor);
    const face = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const [x0, x1] = [xs[i], xs[i + 1]], [y0, y1] = [stopFloor(x0, edge), stopFloor(x1, edge)];
      if (y0 || y1) face.push(x0, 0, edge, x1, 0, edge, x1, y1, edge, x0, 0, edge, x1, y1, edge, x0, y0, edge);
    }
    const solid = mergeGeometries([top.toNonIndexed(), geometry(face)]);
    level.game.physics.addTrimesh(new THREE.Mesh(solid), { surface: 'concrete' });
    level.navGeos.push(solid);
  }
  {
    // Precast edge units about a metre long with a 30 mm rounded nosing,
    // three on each fall to the ends and to the crossing.
    const nose = [[0, null], [0, -0.03]];
    for (let k = 1; k <= 4; k++) { const a = (k / 4) * (PI / 2); nose.push([0.03 - 0.03 * cos(a), -0.03 + 0.03 * sin(a)]); }
    const section = [...nose, [lip, 0]];
    const units = [];
    for (const s of sides) {
      const at = [crossing, crossing + run, end, foot].map(x => s * x);
      for (const [a, b, n] of [[at[0], at[1], 3], [at[1], at[2], 17], [at[2], at[3], 3]]) {
        const cut = steps(a, b, n);
        for (let k = 0; k < n; k++) units.push([min(cut[k], cut[k + 1]), max(cut[k], cut[k + 1])]);
      }
    }
    const list = [];
    // Cast in grimy concrete that stays dull in the rain (edgeUnits).
    const c = [1, 1, 1];
    units.forEach(([xa, xb]) => {
      const at = ([o, h], x) => [x, h === null ? 0.001 : max(0.001, stopFloor(x, edge - o) + 0.006 + h), edge - o];
      for (let k = 0; k + 1 < section.length; k++) {
        const [p, q] = [section[k], section[k + 1]];
        const n = [0, q[0] - p[0], (q[1] ?? -0.2) - (p[1] ?? -0.2)];
        list.push({ p: [at(p, xa + 0.003), at(p, xb - 0.003), at(q, xb - 0.003), at(q, xa + 0.003)], c: [c, c, c, c], n });
      }
    });
    level.mesh(edgeUnits, quads(list), { worldUV: 1, cast: false });
  }
  {
    // The platform edge line: one continuous 50 mm band of yellow
    // thermoplastic on the edge units, just in from the nosing, in front of
    // the lozenge strip. Its columns are the units' own joints, so it runs
    // parallel to their flat tops, 3 mm proud and offset in depth so the
    // two never fight; west to east on both sides so the sheet faces up.
    // It stops either side of the crossing.
    const paint = new THREE.MeshStandardMaterial({ name: 'tideway-edge-line', color: 0xffd21a, roughness: 0.5,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    level.mats.applyUnify(paint, { grime: 0.06, wet: 0.35, rmin: 0.35, sat: 1, contact: 0, streaks: 0 });
    const joints = [[crossing, crossing + run, 3], [crossing + run, end, 17], [end, foot, 3]].flatMap(([a, b, n]) => steps(a, b, n));
    const cols = [crossing + 0.1, ...new Set(joints.filter(x => x > crossing + 0.1).map(x => +x.toFixed(4)))];
    // The flat top of a unit runs from the back (edge - lip) to the nosing.
    const unitTop = (u, z) => {
      const t = (z - (edge - lip)) / (lip - 0.03);
      return stopFloor(u, edge - lip) * (1 - t) + stopFloor(u, edge - 0.03) * t + 0.009;
    };
    const runs = sides.map(s => sheet(cols.map(x => s * x).sort((a, b) => a - b), [19.84, 19.89], unitTop));
    level.mesh(paint, mergeGeometries(runs), { cast: false });
  }
}

// ---------------------------------------------------------------------------
// Wall and island machines share the menu, payment hardware and return
// pocket. Only the display and the small reader lamp give off light.
// Datum is the 40 mm face of the existing cabinet in wall space.
function platformMachine(level, W, lit, print, u, floor) {
  const steel = 0x989c9f, black = 0x181c1d, cy = floor + 1.079;
  W.box(u, floor + 0.926, 0.043, 0.586, 0.884, 0.01, 0x767e82, 'paint', 0.004);
  W.box(u, cy, 0.05, 0.418, 0.306, 0.006, black, 'rubber');
  W.frame([[0, 0], [0.021, 0], [0.021, 0.015], [0.018, 0.02], [0, 0.02], [0, 0]],
    u, cy, 0.405, 0.295, 0.048, black, 'powder');
  W.card(lit, 'tvm', u, cy, 0.054, 0.404, 0.294, undefined, 0.51);
  const pane = new THREE.PlaneGeometry(0.405, 0.295).translate(u, cy, 0.059).applyMatrix4(W.m);
  level.mesh(streetGlass(level, 'cover'), pane, { cast: false });

  // Metal keys have printed legends. The 4 x 4 layout follows drawKeypad.
  W.box(u - 0.025, floor + 0.79, 0.05, 0.129, 0.109, 0.006, black, 'powder');
  for (let i = 0; i < 16; i++) {
    const col = i % 4, row = Math.floor(i / 4);
    const x = u - 0.07 + col * 0.03, y = floor + 0.8275 - row * 0.025;
    W.box(x, y, 0.056, 0.026, 0.021, 0.006, 0x65686b, 'metal');
    W.card(print, 'tvmKeys', x, y, 0.0595, 0.026, 0.021, [col / 4 + 0.018, row / 4 + 0.018, 0.214, 0.214]);
  }
  W.box(u + 0.176, floor + 0.791, 0.057, 0.114, 0.146, 0.02, black, 'powder', 0.004);
  W.card(print, 'tvmReader', u + 0.176, floor + 0.791, 0.068, 0.105, 0.137);
  W.box(u + 0.151, floor + 0.844, 0.069, 0.007, 0.003, 0.002, new THREE.Color(0x42f59c).multiplyScalar(0.82), 'light');
  W.box(u - 0.189, floor + 0.805, 0.052, 0.086, 0.056, 0.01, steel, 'metal');
  W.box(u - 0.189, floor + 0.805, 0.058, 0.042, 0.005, 0.004, 0x111214, 'rubber');
  W.card(print, 'tvmCoins', u - 0.189, floor + 0.858, 0.049, 0.078, 0.026);

  W.box(u, floor + 0.6, 0.051, 0.298, 0.094, 0.008, 0x0b0c0c, 'rubber');
  W.box(u, floor + 0.549, 0.072, 0.306, 0.008, 0.051, steel, 'stainless');
  W.box(u, floor + 0.559, 0.095, 0.305, 0.012, 0.005, steel, 'metal');
  for (const s of sides) W.box(u + s * 0.151, floor + 0.575, 0.071, 0.004, 0.044, 0.042, steel, 'stainless');
}

// Two narrow service enclosures project from the station. Equipment is
// exchanged through paired leaves on the outside, away from the map and
// help point. The opening clears the planter and lands on level paving.
// Air enters low through the doors and exits high at the track end.
function weatherLouvre(W, x, y, w, rows, pitch, face, coating) {
  // Folded blades in a rebated surround. In wall space +z is out. The
  // rear edge sits higher than the front hem so water drains outside.
  const h = rows * pitch, outer = face + pitch * 0.78, list = [];
  W.box(x, y, face + 0.003, w, h, 0.006, 0x1f2628, 'rubber');
  W.frame([[0, 0], [0.027, 0], [0.027, outer - face + 0.009], [0, outer - face + 0.009], [0, 0]],
    x, y, w, h, face, coating, 'paint');
  const tint = k => new THREE.Color(coating).multiplyScalar(k).toArray();
  const lip = tint(1), root = tint(0.36), fold = tint(0.66);
  for (let i = 0; i < rows; i++) {
    const y0 = y - h / 2 + pitch * (i + 0.1), y1 = y0 + pitch * 0.65;
    const a = x - w / 2, b = x + w / 2, inner = face + 0.008;
    const p = [a, y0 + 0.008, outer], q = [b, y0 + 0.008, outer];
    list.push({ p: [p, q, [b, y1, inner], [a, y1, inner]], n: [0, 1, 1], c: [lip, lip, root, root] });
    list.push({ p: [[a, y0, outer], [b, y0, outer], q, p], n: [0, 0, 1], c: [fold, fold, lip, lip] });
    list.push({ p: [[a, y0, outer], [b, y0, outer], [b, y1 - 0.006, inner], [a, y1 - 0.006, inner]],
      n: [0, -1, -1], c: [fold, fold, root, root] });
  }
  W.add(quads(list), 0xffffff, 'paint');
}

function equipmentDoor(W) {
  const steel = 0x68767b, paint = 0x8a9698;
  // The frame is set into the cladding. The two leaves meet at a narrow
  // seal, with three exposed hinge barrels each and a single keyed latch.
  W.box(0, 1.336, 0.014, 1.56, 2.152, 0.028, 0x212527, 'rubber');
  W.box(0, 0.262, 0.036, 1.58, 0.023, 0.072, 0x909391, 'metal');
  W.box(0, 2.389, 0.034, 1.58, 0.052, 0.068, steel, 'paint');
  for (const s of sides) {
    W.box(s * 0.765, 1.318, 0.034, 0.05, 2.09, 0.067, steel, 'paint');
    W.box(s * 0.37, 1.319, 0.042, 0.731, 2.075, 0.03, paint, 'paint', 0.003);
    weatherLouvre(W, s * 0.37, 0.719, 0.51, 8, 0.05, 0.057, steel);
    for (const y of [0.485, 1.353, 2.17]) {
      W.rod([s * 0.738, y - 0.049, 0.069], [s * 0.738, y + 0.049, 0.069], 0.011, 0xabb0b2, 'metal', 8);
    }
  }
  W.box(0.076, 1.341, 0.062, 0.055, 0.218, 0.012, 0x333738, 'powder', 0.003);
  W.box(0.076, 1.363, 0.077, 0.026, 0.128, 0.024, 0xa6abad, 'stainless', 0.004);
  W.rod([0.076, 1.261, 0.068], [0.076, 1.261, 0.073], 0.011, 0xb7ae90, 'metal', 8);
  W.box(0.076, 1.261, 0.074, 0.002, 0.012, 0.002, 0x1e2021, 'rubber');
  // A weather hood over the joint. Only its recessed underside emits.
  W.box(0, 2.509, 0.105, 0.334, 0.074, 0.172, 0x41494a, 'paint', 0.009);
  W.add(new THREE.PlaneGeometry(0.279, 0.078).rotateX(PI / 2).translate(0, 2.471, 0.13), new THREE.Color(0xffe6c9).multiplyScalar(3.2), 'light');
  W.box(0, 2.472, 0.182, 0.324, 0.012, 0.014, 0x343a3b, 'paint');
}

export function stopBays(d, bays) {
  const half = 0.66, plinth = 0.48, top = 3.732;
  const stone = 0x494a48, folded = 0x626e72, zinc = 0x969995;
  for (const { x: u, z0, z1 } of bays) {
    const zc = (z0 + z1) / 2, len = z1 - z0, access = 14.41;
    for (const t of sides) {
      const W = wallSpace(d, u + t * half, zc, t * PI / 2);
      const at = z => (zc - z) * t, outer = t === sign(u);
      const panel = (a, b, y0, y1, count) => {
        const w = (b - a) / count;
        for (let i = 0; i < count; i++) {
          const z = a + w * (i + 0.5), tint = 0.96 + 0.054 * sin(z * 17 + u);
          const c = new THREE.Color(zinc).multiplyScalar(tint);
          const edge = w / 2 - 0.006;
          const profile = [[-edge, 0], [edge, 0], [edge, 0.018], [edge - 0.006, 0.024],
            [0.006 - edge, 0.024], [-edge, 0.018], [-edge, 0]];
          W.bar(profile, [at(z), y0], [at(z), y1], 0, c, 'paint');
        }
      };
      // Cladding joints follow the framing. Continue the plinth over the
      // ramp, breaking it only at the double doors on the level run.
      const a = access - 0.79, b = access + 0.79, end = z1 - 0.02;
      const wall = (z, z2, n) => {
        W.box(at((z + z2) / 2), (plinth - 0.02) / 2, 0.016, z2 - z, plinth + 0.02, 0.032, stone, 'stone');
        panel(z, z2, plinth + 0.006, 2.409, n);
        panel(z, z2, 2.421, top, n);
      };
      wall(z0 + 0.004, a, 3);
      if (outer) {
        equipmentDoor(wallSpace(d, u + t * half, access, t * PI / 2));
        panel(a, b, 2.421, top, 2);
      } else {
        wall(a, b, 2);
      }
      wall(b, end, 2);
      // Top extract bank, divided at a mullion to span the two panels.
      const w = (end - b) / 2;
      for (const s of sides) weatherLouvre(W, at(b + w * (1 + s * 0.5)), 2.953, w - 0.163, 11, 0.075, 0.024, folded);
      W.box(at(z0 + 0.036), 1.887, 0.025, 0.068, 3.68, 0.038, 0x787c7a, 'paint');
      W.box(0, top - 0.024, 0.026, len - 0.004, 0.048, 0.052, folded, 'paint');
      W.box(at(z1 + 0.002), (top - 0.02) / 2, 0.014, 0.058, top + 0.02, 0.037, folded, 'paint');
      if (outer) {
        // A flush, key-operated disconnect at arm height on the same
        // approach as the service doors, beyond the planter footprint.
        const x = at(z1 - 0.55);
        W.box(x, 1.54, 0.029, 0.49, 0.632, 0.014, 0x374041, 'rubber');
        W.box(x, 1.54, 0.04, 0.476, 0.617, 0.014, 0x79858a, 'paint', 0.003);
        for (const y of [1.352, 1.728]) {
          W.rod([x + 0.197, y, 0.047], [x + 0.197, y, 0.053], 0.013, 0xbabeb7, 'stainless', 8);
          W.box(x + 0.197, y, 0.054, 0.002, 0.014, 0.002, 0x242424, 'rubber');
        }
      }
    }
    // Help point, camera and rainwater pipe share the short end. A shoe
    // takes runoff proud of the plinth and the high scupper feeds the hopper.
    const W = wallSpace(d, u, z1, 0);
    W.box(0, (plinth - 0.02) / 2, 0.016, 1.314, plinth + 0.02, 0.032, stone, 'stone');
    W.box(0, (top + plinth) / 2, 0.012, 1.32, top - plinth - 0.012, 0.024, zinc, 'paint');
    W.box(0, top - 0.024, 0.027, 1.32, 0.048, 0.054, folded, 'paint');
    W.box(0.2, 1.35, 0.05, 0.24, 0.38, 0.06, 0xc9ced1, 'stainless', 0.008);
    W.box(0.2, 1.47, 0.081, 0.16, 0.05, 0.004, 0x1a1c1e, 'laminate');
    W.rod([0.2, 1.36, 0.08], [0.2, 1.36, 0.095], 0.026, 0xd23a2a, 'enamel', 14);
    W.box(0.2, 1.22, 0.081, 0.12, 0.012, 0.004, new THREE.Color(0x6fffb0).multiplyScalar(0.36), 'light');
    W.box(-0.27, 3.5, 0.102, 0.046, 0.05, 0.164, 0x424849, 'metal');
    W.rod([-0.27, 3.464, 0.171], [-0.27, 3.492, 0.171], 0.071, 0xa7a6a1, 'paint', 12);
    W.add(new THREE.SphereGeometry(0.065, 12, 6, 0, 2 * PI, PI / 2, PI / 2).translate(-0.27, 3.464, 0.171), 0x16181a, 'laminate');
    const x = -0.54, z = 0.085, floorY = stopFloor(u + x, z1 + 0.1);
    W.box(x, 3.609, 0.054, 0.086, 0.212, 0.078, 0x6f7b80, 'paint');
    W.box(x, 3.43, z, 0.157, 0.173, 0.132, folded, 'paint', 0.008);
    W.rod([x, 3.351, z], [x, floorY + 0.2, z], 0.04, folded, 'paint', 12);
    W.pipe([[x, floorY + 0.2, z], [x, floorY + 0.08, z + 0.04], [x, floorY + 0.05, z + 0.14]], 0.04, folded, 'paint', 12, 6);
    for (const y of [0.9, 1.9, 2.9]) {
      W.box(x, y, 0.043, 0.041, 0.022, 0.042, folded, 'metal');
      W.rod([x, y - 0.011, z], [x, y + 0.011, z], 0.044, 0xa2a4a2, 'metal', 10);
    }
  }
}

// One frosted clerestory pane seen from outside, facing +z, as horizontal
// bands of vertex colour: brightest under the ceiling lights, darker where
// lockers stand behind the glass, and in some panes a blind let half down
// whose slats pass only a little light. h (0..1) varies pane to pane.
function pane(w, lo, hi, h) {
  const warm = new THREE.Color(h > 0.82 ? 0xdde6ee : 0xffdcb2).multiplyScalar(0.2 + 0.14 * h);
  const pos = [], col = [], idx = [];
  const band = (ya, yb, ka, kb) => {
    const n = pos.length / 3;
    for (const [y, k] of [[ya, ka], [yb, kb]]) for (const x of [-w / 2, w / 2]) {
      pos.push(x, y, 0);
      warm.clone().multiplyScalar(k).toArray(col, col.length);
    }
    idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  };
  const glow = y => 0.6 + 0.4 * ((y - lo) / (hi - lo)) ** 1.5;
  const cut = h < 0.4 ? hi - (hi - lo) * (0.3 + 0.3 * h) : hi, shelf = lo + (h > 0.55 ? 0.3 : 0.12);
  band(lo, shelf, glow(lo) * 0.45, glow(shelf) * 0.5);
  band(shelf, cut, glow(shelf), glow(cut));
  for (let y = cut; y < hi - 0.01; y += 0.045) band(y, min(hi, y + 0.045), 0.38, 0.22);
  return geometry(pos, idx, col);
}

// ---- The hall's street frontage ----
// The terminal hall's south wall faces the platform at z 10.2. Between its
// posts, entrance and timetable case (tideway.js) it is clad
// as a station front: a granite plinth, precast panels on shadow gaps,
// windows into the lit concourse (interior-mapped rooms), a clerestory
// under the fascia, glazed canopies, downpipes on the posts, louvres,
// and wall lights whose glow the lamp bake spreads over the panels.
// Everything stands proud of the wall; its collider is unchanged.
const HALL_FACE = 10.2;
export function hallFrontage(level, d, { print, rooms }, bays) {
  const F = HALL_FACE, granite = 0x2c2e30, stone = 0x9b968d, frame = 0x3a3f44, pipeC = 0x2a2f33;
  const plinth = 0.36, top = 3.45, sill = 0.95, head = 2.75, cl0 = 3.97, cl1 = 4.8;
  const W = wallSpace(d, 0, F, 0);
  const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k);
  let seed = 53;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Free stretches of the face between the given [from, to] blocks in x.
  const free = blocks => {
    const out = [];
    let a = -19.97;
    for (const [l, r] of blocks.sort((p, q) => p[0] - q[0])) { if (l - a > 0.1) out.push([a, l]); a = max(a, r); }
    if (19.97 - a > 0.1) out.push([a, 19.97]);
    return out;
  };
  const posts = platformPosts.map(x => [x - 0.28, x + 0.28]);
  const service = bays.map(b => [b.x - 0.68, b.x + 0.68]);
  // Solid bays back the equipment enclosures and the ends of the hall.
  const solid = [7.9, 12.98].flatMap(u => [[u - 1.46, u + 1.46], [-u - 1.46, -u + 1.46]]);
  const door = [-gateOffset - 1.42, -gateOffset + 1.42], timetable = [-1.65, -1.19];
  const low = free([...posts, ...service, ...solid, door, timetable]);
  const band = free([...posts, ...service, timetable]);
  // The entrance canopy bears on solid precast above this doorway.
  const clere = free([...posts, door]);

  // Precast panels about 1.2 m wide on 8 mm shadow gaps, each cast a
  // shade apart.
  const slab = (x0, x1, y0, y1) => {
    if (x1 - x0 < 0.06 || y1 - y0 < 0.06) return;
    d.box((x0 + x1) / 2, (y0 + y1) / 2, F + 0.012, x1 - x0 - 0.008, y1 - y0 - 0.008, 0.024,
      new THREE.Color(stone).multiplyScalar(0.93 + 0.14 * rnd()), 'stone');
  };
  const panels = (x0, x1, y0, y1) => {
    const n = max(1, round((x1 - x0) / 1.2)), s = (x1 - x0) / n;
    for (let i = 0; i < n; i++) slab(x0 + i * s, x0 + (i + 1) * s, y0, y1);
  };
  const base = (a, b) => d.box((a + b) / 2, plinth / 2, F + 0.018, b - a, plinth, 0.036, granite, 'stone');
  // Air bricks in the plinth.
  const vent = (x, y, w, h) => {
    d.box(x, y, F + 0.03, w + 0.05, h + 0.05, 0.02, frame, 'metal');
    print('louvre', x, y, F + 0.041, w, h, 0);
  };

  // Street glazing: clear glass of the glass surface kind, so it keeps its
  // full specular and mirrors the street from the probes at grazing angles,
  // with road film along the bottom, rain runs and dried drops.
  const canvas = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); return c; };
  const runs = Array.from({ length: 26 }, () => [rnd() * 128, rnd() * 120, 60 + rnd() * 180, 0.6 + rnd() * 1.6]);
  const film = (x, w, h, clean, road, run) => {
    x.fillStyle = clean; x.fillRect(0, 0, w, h);
    const g = x.createLinearGradient(0, h * 0.7, 0, h);
    g?.addColorStop?.(0, clean); g?.addColorStop?.(1, road);
    x.fillStyle = g; x.fillRect(0, h * 0.7, w, h * 0.3);
    x.fillStyle = run;
    for (const [sx, sy, len, wd] of runs) x.fillRect(sx, sy, wd, len);
    for (let i = 0; i < 40; i++) x.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
  };
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const glazing = new THREE.MeshPhysicalMaterial({ name: 'tideway-hall-glazing', color: 0x7a878c, metalness: 0, roughness: 1,
    map: tex(canvas(128, 256, (x, w, h) => film(x, w, h, 'rgba(120,118,110,0.45)', 'rgba(70,64,54,1)', 'rgba(215,212,204,1)')), true),
    roughnessMap: tex(canvas(128, 256, (x, w, h) => film(x, w, h, 'rgb(0,20,0)', 'rgb(0,150,0)', 'rgb(0,64,0)')), false),
    transparent: true, opacity: 0.32, envMapIntensity: 2.4, depthWrite: false });
  level.mats.surfaceOf?.set(glazing, 'glass');
  // No live rain beads here: the canopies keep the rain off, and the film
  // already carries the runs and dried drops.

  // A window into the concourse: a projecting precast surround for the
  // reveal, a stone sill, an anodised frame with a transom, the glazing,
  // and behind it the lit hall as an interior-mapped room 10 m deep. The
  // windows differ in light and furniture. Three have blinds lowered
  // partway and one office is dimmed for the night.
  const led = new THREE.Color(0.78, 0.87, 1.0);
  let count = 0;
  const opening = (x0, x1) => {
    const cx = (x0 + x1) / 2, w = x1 - x0, k = count++, blind = k === 1 || k === 4 || k === 8;
    panels(x0 - 0.1, x1 + 0.1, plinth, sill - 0.06);
    panels(x0 - 0.1, x1 + 0.1, head + 0.1, top);
    for (const e of [x0 - 0.05, x1 + 0.05]) d.box(e, (sill + head + 0.1) / 2, F + 0.045, 0.1, head + 0.1 - sill, 0.09, stone, 'stone');
    d.box(cx, head + 0.05, F + 0.045, w, 0.1, 0.09, stone, 'stone');
    d.box(cx, sill - 0.03, F + 0.07, w + 0.28, 0.06, 0.14, 0x8a857c, 'stone');
    rooms(W, { x: cx, y0: sill, y1: head, w, z: 0.02, floorY: 0, size: [w + 3.2, 4.6, 10], back: 'hallBack', hall: true, furn: k % 4,
      crop: [rnd() * 0.3, 0, 0.7, 1], tone: led.clone().multiplyScalar(k === 7 ? 0.3 : 0.9 + 0.2 * rnd()), lampX: (rnd() - 0.5) * 1.2,
      cloth: blind ? new THREE.Color(0xd9d6cc) : null, dress: blind ? -(0.4 + rnd() * 0.2) : 0 });
    const g = new THREE.PlaneGeometry(w, head - sill);
    if (k % 2) g.scale(-1, 1, 1);
    level.mesh(glazing, g.translate(cx, (sill + head) / 2, F + 0.026), { cast: false });
    for (const e of [x0 + 0.025, x1 - 0.025]) d.box(e, (sill + head) / 2, F + 0.035, 0.05, head - sill, 0.04, frame, 'metal');
    for (const y of [sill + 0.025, 2.2, head - 0.025]) d.box(cx, y, F + 0.035, w - 0.1, 0.05, 0.04, frame, 'metal');
    if (w > 1.4) for (const [a, b] of [[sill + 0.05, 2.175], [2.225, head - 0.05]]) {
      d.box(cx, (a + b) / 2, F + 0.035, 0.05, b - a, 0.04, frame, 'metal');
    }
  };
  // An up-and-down wall light whose glow washes the panels above and below.
  const wallLight = (x, y) => {
    d.box(x, y, F + 0.035, 0.07, 0.11, 0.07, frame, 'metal');
    d.add(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 16).translate(x, y, F + 0.12), frame, 'metal');
    for (const e of sides) d.add(new THREE.CircleGeometry(0.042, 16).rotateX(-e * PI / 2).translate(x, y + e * 0.111, F + 0.12), hdr(0xffd9a8, 2.4), 'light');
  };
  for (const [a, b] of low) {
    const L = b - a, n = L > 3.2 ? 2 : L > 1.25 ? 1 : 0;
    base(a, b);
    if (!n) {
      panels(a, b, plinth, top);
      // The narrow piers by the bays carry louvred intakes.
      if (L > 0.5) vent((a + b) / 2, 2.6, min(0.45, L - 0.16), 0.6);
      continue;
    }
    const ww = min(1.9, (L - 0.35 * (n + 1)) / n), gap = (L - n * ww) / (n + 1);
    let x = a;
    for (let i = 0; i < n; i++) {
      const x0 = a + gap * (i + 1) + ww * i;
      panels(x, x0 - 0.1, plinth, top);
      opening(x0, x0 + ww);
      vent(x0 + ww / 2, plinth / 2, 0.3, 0.14);
      if (L < 3.2 && L > 1.25) wallLight(x0 + ww / 2, 3.12);
      x = x0 + ww + 0.1;
    }
    panels(x, b, plinth, top);
  }
  for (const [a, b] of solid) { base(a, b); panels(a, b, plinth, top); }
  panels(...door, 3.35, top);
  panels(...door, cl0 - 0.04, cl1 + 0.03);
  for (const [a, b] of band) panels(a, b, top, cl0 - 0.04);

  // Clerestory: frosted panes lit from the concourse in anodised framing.
  for (const [a, b] of clere) {
    const L = b - a, n = max(1, round(L / 1.5)), s = L / n;
    d.box((a + b) / 2, cl0 - 0.02, F + 0.05, L, 0.04, 0.1, frame, 'metal');
    d.box((a + b) / 2, cl1 + 0.015, F + 0.03, L, 0.03, 0.06, frame, 'metal');
    for (let i = 0; i <= n; i++) d.box(a + i * s, (cl0 + cl1) / 2, F + 0.03, 0.05, cl1 - cl0, 0.06, frame, 'metal');
    for (let i = 0; i < n; i++) d.add(pane(s - 0.05, cl0, cl1, rnd()).translate(a + (i + 0.5) * s, 0, F + 0.012), 0xffffff, 'light');
  }

  // Glazed canopies over the two widest runs of windows, on tie rods, with
  // downlights in the frame washing the glass and the panels beneath.
  const canopies = low.filter(([a, b]) => b - a > 3.2);
  for (const [a, b] of canopies) {
    const cx = (a + b) / 2, L = b - a - 0.1, y = 3.14, dep = 1.05;
    d.box(cx, y, F + dep / 2, L, 0.02, dep - 0.11, 0x1d2226, 'glass');
    drip(level, [cx - L / 2, 0, F + dep], [cx + L / 2, 0, F + dep], y - 0.08);
    for (const e of sides) drip(level, [cx + e * L / 2, 0, F + 0.1], [cx + e * L / 2, 0, F + dep], y - 0.01);
    d.box(cx, y - 0.03, F + dep - 0.03, L + 0.02, 0.1, 0.06, frame, 'metal', 0.006);
    d.box(cx, y - 0.01, F + 0.03, L, 0.06, 0.06, frame, 'metal');
    for (const e of [cx - L / 2 + 0.25, cx + L / 2 - 0.25]) {
      d.box(e, y - 0.04, F + dep / 2, 0.05, 0.06, dep - 0.06, frame, 'metal');
      d.box(e, 3.85, F + 0.015, 0.1, 0.14, 0.03, frame, 'metal');
      d.rod([e, 3.85, F + 0.03], [e, y + 0.02, F + dep - 0.06], 0.012, 0x9aa0a3, 'stainless', 8);
    }
    for (const u of [cx - L / 4, cx + L / 4]) {
      d.add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16).translate(u, y - 0.03, F + 0.5), frame, 'metal');
      d.add(new THREE.CircleGeometry(0.045, 16).rotateX(PI / 2).translate(u, y - 0.046, F + 0.5), hdr(0xffd9a8, 3), 'light');
    }
  }
  // Downpipes from the roof gutter run down the post casings to gullies.
  for (const x of [-11, 0.6, 11]) {
    const z = F + 0.145, fy = max(stopFloor(x, z + 0.2), 0.012);
    d.box(x, 4.74, z + 0.02, 0.2, 0.16, 0.2, pipeC, 'powder', 0.01);
    d.rod([x, 4.66, z], [x, fy + 0.2, z], 0.05, pipeC, 'powder', 12);
    d.pipe([[x, fy + 0.2, z], [x, fy + 0.1, z + 0.04], [x, fy + 0.06, z + 0.16]], 0.05, pipeC, 'powder', 12, 6);
    for (let y = 0.9; y < 4.5; y += 1.2) d.box(x, y, z - 0.04, 0.13, 0.035, 0.03, pipeC, 'powder');
    d.box(x, fy, z + 0.26, 0.3, 0.012, 0.26, 0x1b1d1f, 'metal');
  }
  // The camera casing stands clear of the post.
  d.box(5.55, 4.6, F + 0.12, 0.04, 0.05, 0.16, frame, 'metal');
  d.add(new THREE.SphereGeometry(0.065, 12, 6, 0, 2 * PI, PI / 2, PI / 2).translate(5.55, 4.575, F + 0.2), 0x16181a, 'laminate');
}

// UK street litter bins in the galvanised cans' footprints: gloss black
// paint on a rounded plinth, half-round flutes that each pick up a line of
// lamplight, a scuffed gilt band and lettering, apertures front and back
// under a barrel hood, the stainless liner rim inside.
// Sized to the old prop's collider, which tideway.js keeps.
export function litterBins(level, d, spots) {
  const size = level.props?.trashCan?.size ?? { x: 0.77, y: 0.91, z: 0.55 };
  const w = size.x - 0.07, dep = size.z - 0.05, h = size.y + 0.02, black = 0x15181a, gilt = 0xb8913e;
  const label = lettering('LITTER', 'bold PX sans-serif', 0.06, 0.003, 0.0008);
  // Satin powder coat, not lacquer: a glossy coat smeared every reflection
  // along the hood. The shared wet pass leaves a thin sheen on the tops.
  // The hood is half a cylinder lying along the bin, squashed to 6 cm.
  const vault = new THREE.CylinderGeometry(1, 1, w - 0.02, 14, 1, false, 0, PI).rotateZ(PI / 2).scale(1, 0.06, dep / 2 + 0.005);
  let seed = 4127;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [x, z] of spots) {
    const y = stopFloor(x, z), body = h * 0.62, y0 = y + 0.06 + body, y1 = y + h - 0.09;
    d.box(x, y + 0.03, z, w - 0.04, 0.06, dep - 0.04, 0x0c0d0e, 'powder', 0.025);
    d.box(x, y + 0.06 + body / 2, z, w, body, dep, black, 'powder', 0.04);
    for (let i = 1; i < 10; i++) {
      const u = x - w / 2 + (i * w) / 10;
      for (const e of sides) {
        if (abs(u - x) < 0.15 && e > 0) continue;
        const fz = z + e * (dep / 2 - 0.001);
        d.rod([u, y + 0.1, fz], [u, y + 0.06 + body * 0.86, fz], 0.009, black, 'powder', 6);
      }
    }
    d.box(x, y0 - 0.06, z, w + 0.008, 0.035, dep + 0.008, gilt, 'metal', 0.01);
    // Boots and barrow wheels wear the gilt through to the black at the
    // corners; the odd fresh knock shows bright brass.
    const chips = [];
    for (let k = 0; k < 7; k++) {
      const e = rnd() < 0.5 ? -1 : 1, u = x + (rnd() - 0.5) * (w - 0.08), dark = rnd() < 0.7;
      const v = y0 - 0.06 + (rnd() - 0.5) * 0.012, cw = 0.01 + rnd() * 0.05, ch = 0.004 + rnd() * 0.012;
      if (chips.some(c => e === c.side && abs(c.x - u) < (cw + c.width) / 2)) continue;
      chips.push({ side: e, x: u, width: cw });
      d.box(u, v, z + e * (dep / 2 + 0.004), cw, ch, 0.002, dark ? 0x2a2620 : 0xe2c67e, 'metal');
    }
    if (label) d.add(label.face.clone().translate(x, y + 0.06 + body * 0.5, z + dep / 2 + 0.002), gilt, 'metal');
    // The apertures are 12 cm deep, the liner's rolled rim across their sill.
    d.box(x, (y0 + y1) / 2, z, w - 0.1, y1 - y0, dep - 0.24, 0x050506, 'laminate');
    for (const a of sides) {
      d.box(x + a * (w / 2 - 0.02), (y0 + y1) / 2, z, 0.04, y1 - y0, dep - 0.16, black, 'powder');
      for (const b of sides) d.box(x + a * (w / 2 - 0.04), (y0 + y1) / 2, z + b * (dep / 2 - 0.04), 0.08, y1 - y0, 0.08, black, 'powder', 0.02);
    }
    d.box(x, y0 + 0.01, z, w - 0.12, 0.02, dep - 0.1, 0x9aa0a3, 'stainless', 0.008);
    d.box(x, y1 + 0.02, z, w + 0.02, 0.04, dep + 0.02, black, 'powder', 0.018);
    d.add(vault.clone().translate(x, y1 + 0.04, z), black, 'powder');
  }
}

// ---- Platform furniture ----
// Powder-coated steel with a 4 mm punch on an 8 mm pitch. Light can
// pass through the seats, and the stamped edge catches the lamp above.
function perforated() {
  const n = 128, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  x.fillStyle = '#7d8388'; x.fillRect(0, 0, n, n);
  let seed = 4111;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // The coat's orange peel and a little wear: faint mottling.
  for (let i = 0; i < 260; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'; x.fillRect(rnd() * n, rnd() * n, 2 + rnd() * 5, 2 + rnd() * 5); }
  x.fillStyle = '#6c7277';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(16 + 32 * i, 16 + 32 * j, 10.5, 0, 7); x.fill(); }
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(16 + 32 * i, 16 + 32 * j, 8, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = ((i + 0.5) % 32) - 16, dy = ((j + 0.5) % 32) - 16, r = hypot(dx, dy);
    const k = r > 7 && r < 13 ? 0.9 * sin(PI * (r - 7) / 6) : 0;
    const nx = r > 0 ? -dx / r * k : 0, ny = r > 0 ? dy / r * k : 0, l = hypot(nx, ny, 1), o = 4 * (j * n + i);
    data[o] = round(128 + 127 * nx / l); data[o + 1] = round(128 + 127 * ny / l); data[o + 2] = round(255 / l); data[o + 3] = 255;
  }
  const nm = new THREE.DataTexture(data, n, n);
  nm.wrapS = nm.wrapT = THREE.RepeatWrapping;
  nm.generateMipmaps = true;
  nm.minFilter = THREE.LinearMipmapLinearFilter;
  nm.magFilter = THREE.LinearFilter;
  nm.needsUpdate = true;
  t.userData.normal = nm;
  return t;
}
// A pressed pan swept along x from a cross-section of [z, y] points. The
// uvs run in tiles of four pitches across and along the surface, so the
// holes keep their spacing round the bends.
function pan(w, section, tile = 0.032) {
  const pos = [], uv = [], idx = [];
  let run = 0;
  section.forEach(([z, y], j) => {
    if (j) run += hypot(z - section[j - 1][0], y - section[j - 1][1]);
    for (const e of [-0.5, 0.5]) { pos.push(e * w, y, z); uv.push((e * w) / tile, run / tile); }
    if (j) { const a = 2 * j - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = geometry(pos, idx);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
// The seating beside the trams and on the quay uses the same beam
// and five pressed seats. Dimensions in metres from the finished floor.
// The 470 mm dish drains through the perforations. A 12 mm radius turns
// the leading edge back under the seat and over the top of the back.
const arcPts = (cz, cy, r, a0, a1, n) => steps(a0, a1, n).map(a => [cz + r * cos(a), cy + r * sin(a)]);
const SEAT_PAN = [[-0.218, 0.465], [-0.208, 0.478],
  ...steps(0, 1, 8).slice(1).map(t => [-0.208 + t * 0.426, 0.478 - 0.008 * sin(PI * t)]),
  ...arcPts(0.218, 0.466, 0.012, PI / 2, -PI / 2, 8).slice(1), [0.19, 0.454]];
const BACK_PAN = [[-0.303, 0.862], ...arcPts(-0.291, 0.879, 0.012, PI, 0, 8),
  ...steps(0, 1, 8).slice(1).map(t => [-0.279 + 0.072 * t - 0.005 * sin(PI * t), 0.879 - t * 0.372]),
  [-0.213, 0.497], [-0.224, 0.497]];

export function exteriorSeats(detail, benches) {
  const { level } = detail, seats = [];
  const graphite = 0x303a40, zinc = 0x82898c;
  for (const { x, z, dir, y } of benches) {
    const d = raiseDetail(detail, y);
    const at = (dx, h, forward) => [x + dx, h, z + dir * forward];
    d.box(x, 0.365, z, 2.716, 0.072, 0.086, graphite, 'powder', 0.004);
    // Two T-feet anchored through the wearing course, with a saddle
    // under the beam and a pair of bolts per foot.
    for (const e of sides) {
      const u = 0.978 * e;
      d.box(...at(u, 0.011, 0), 0.105, 0.022, 0.456, graphite, 'powder', 0.006);
      d.box(...at(u, 0.169, 0), 0.064, 0.294, 0.075, graphite, 'powder', 0.006);
      d.box(...at(u, 0.322, 0), 0.135, 0.014, 0.1, zinc, 'metal', 0.003);
      for (const side of sides) d.bolt(...at(u, 0.022, side * 0.19), 0.009, zinc, 0, 1, 0);
    }
    for (let i = -2; i <= 2; i++) {
      const u = i * 0.54, yaw = dir < 0 ? PI : 0;
      for (const section of [SEAT_PAN, BACK_PAN]) seats.push(pan(0.502, section).rotateY(yaw).translate(x + u, y, z));
      // Tubular cradles follow the return on the seat back. Short
      // saddles bolt down to the beam below each pressed pan.
      for (const side of sides) {
        const dx = u + side * 0.19;
        d.box(...at(dx, 0.425, 0), 0.032, 0.048, 0.098, graphite, 'powder', 0.004);
        const route = [[0.879, -0.291], [0.812, -0.279], [0.624, -0.246], [0.524, -0.222],
          [0.475, -0.224], [0.456, -0.195], [0.458, 0], [0.46, 0.16], [0.466, 0.216]];
        d.pipe(route.map(([h, f]) => at(dx, h, f)), 0.0115, zinc, 'metal', 7, 15);
      }
    }
    // One rail between every pair and at each free end, with its
    // gripping surface 200 mm above the seat. Keep the front clear.
    for (let i = -2.5; i <= 2.5; i++) {
      const u = i * 0.54;
      d.box(...at(u, 0.414, 0), 0.037, 0.026, 0.356, graphite, 'powder', 0.003);
      const arm = [[0.412, -0.147], [0.602, -0.147], [0.642, -0.136], [0.654, -0.108],
        [0.654, 0.108], [0.642, 0.136], [0.602, 0.147], [0.412, 0.147]];
      d.pipe(arm.map(([h, f]) => at(u, h, f)), 0.016, graphite, 'powder', 8, 18);
    }
    level.blob(x, z, 2.97, 0.79, 0, y + 0.013);
  }
  const perf = perforated();
  level.mesh(new THREE.MeshStandardMaterial({ name: 'tideway-bench-pans', map: perf, normalMap: perf.userData.normal, normalScale: new THREE.Vector2(0.8, 0.8),
    alphaTest: 0.5, metalness: 0, roughness: 0.46, side: THREE.DoubleSide }), mergeGeometries(seats), { cast: false });
}

// A fallen leaf lying flat, about len long: an almond outline with a slight
// curl along the midrib.
function leafGeo(len) {
  const g = new THREE.CircleGeometry(0.5, 8).scale(len * 0.55, len, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, (p.getX(i) / len) ** 2 * len * 0.5);
  g.computeVertexNormals();
  return g.rotateX(-PI / 2);
}
// The shelter canopy top, 512 x 256 over 6.84 x 3.48 m: dried silt in tide
// marks along both nosings and the ends, green algae where it stays wet,
// and scattered leaf litter, all on a clear ground.
function roofSilt() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blot = (u, v, r, col, a) => {
    const g = x.createRadialGradient(u, v, 0, u, v, r);
    g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0));
    x.fillStyle = g; x.fillRect(u - r, v - r, 2 * r, 2 * r);
  };
  // Banks along the long edges (both drain to a gutter) and the ends.
  for (let i = 0; i < 260; i++) {
    const side = rnd() < 0.42 ? 0 : rnd() < 0.72 ? 1 : 2, d = Math.pow(rnd(), 2.2) * 34;
    const [u, v] = side === 0 ? [rnd() * 512, rnd() < 0.5 ? d : 256 - d] : side === 1 ? [rnd() < 0.5 ? d : 512 - d, rnd() * 256] : [rnd() * 512, rnd() * 256];
    const far = side === 2;
    blot(u, v, far ? 10 + rnd() * 22 : 6 + rnd() * 14, rnd() < 0.25 ? 'rgba(84,100,52,A)' : 'rgba(128,114,88,A)', far ? 0.18 + rnd() * 0.15 : 0.45 + rnd() * 0.4);
  }
  // Leaf litter, thickest in the corners.
  for (let i = 0; i < 160; i++) {
    const cu = rnd() < 0.5 ? 0 : 512, cv = rnd() < 0.5 ? 0 : 256, t = rnd() < 0.6 ? Math.pow(rnd(), 1.6) : rnd();
    const u = rnd() < 0.5 ? cu + (cu ? -1 : 1) * t * 300 : rnd() * 512, v = rnd() < 0.5 ? cv + (cv ? -1 : 1) * t * 90 : rnd() * 256;
    x.save(); x.translate(u, v); x.rotate(rnd() * PI);
    x.fillStyle = ['#8b6230', '#a8702a', '#74522a', '#954a22', '#62602c'][floor(rnd() * 5)];
    x.globalAlpha = 0.6 + rnd() * 0.4;
    x.beginPath(); x.ellipse(0, 0, 2 + rnd() * 2.5, 4 + rnd() * 4, 0, 0, 2 * PI); x.fill();
    x.restore();
  }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Litter, sculpted from parametric surfaces. Each piece sits on the floor
// at y and is turned yaw about its own centre.
const litterNoise = (a, b, k) => sin(a * 17.1 + b * 5.3 + k) * cos(b * 13.7 - a * 3.1 + 2 * k);
// A 330 ml can lying on its side, stamped flat in the middle so its wall
// buckles into folds, with its rims and the pull tab.
function crushedCan(d, x, y, z, yaw, color) {
  const R = 0.033, L = 0.115, g = new THREE.CylinderGeometry(R, R, L, 20, 12, true), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i), t = py / L, th = Math.atan2(pz, px);
    const c = Math.exp(-(((t - 0.06) / 0.22) ** 2));
    const fold = 1 + 0.2 * c * sin(6 * th + 10 * t) + 0.04 * litterNoise(th, t, 1.3);
    // Squashed toward the ground (local x becomes height once lying).
    p.setXYZ(i, px * fold * (1 - 0.5 * c), py * (1 - 0.18 * c), pz * fold * (1 + 0.16 * c));
  }
  g.computeVertexNormals();
  const lie = m => m.rotateZ(PI / 2).rotateY(yaw).translate(x, y + R * 0.62, z);
  d.add(lie(g), color, 'enamel');
  for (const e of sides) {
    const rim = new THREE.TorusGeometry(R * 0.93, 0.0028, 4, 18).rotateX(PI / 2).translate(0, e * L / 2, 0);
    const end = new THREE.CircleGeometry(R * 0.9, 18).rotateX(e > 0 ? -PI / 2 : PI / 2).translate(0, e * (L / 2 - 0.004), 0);
    d.add(lie(rim), 0xc9cdd0, 'metal');
    d.add(lie(end), 0xb2b7ba, 'metal');
  }
  d.add(lie(new THREE.BoxGeometry(0.004, 0.003, 0.018).translate(0.006, L / 2 - 0.002, 0)), 0xd5d8da, 'metal');
}
// A free paper, opened and soaked, lying across the paving: the wet spread
// has slumped flat and clings to the slabs in soft wrinkles, the old fold
// flattened to a low ridge; one corner has torn away and the far edge is
// frayed. Soaked paper is darker and greyer.
function wetPaper(print, x, y, z, yaw) {
  const g = new THREE.PlaneGeometry(0.46, 0.3, 30, 20).rotateX(-PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let px = p.getX(i), pz = p.getZ(i), h = 0.0035;
    h += 0.0022 * max(0, litterNoise(px * 9, pz * 9, 0.4)) + 0.0008 * (1 + sin(px * 61 + pz * 13));
    h += 0.0028 * Math.exp(-((px / 0.012) ** 2));
    // The torn corner: its edge pulled in along a ragged line.
    const tear = px * 0.8 + pz - 0.25;
    if (tear > 0) { const k = tear / 1.64 * (0.85 + 0.3 * (0.5 + 0.5 * litterNoise(px * 31, pz * 31, 1.7))); px -= k * 0.8; pz -= k; }
    // A frayed far edge.
    if (pz < -0.13) pz += 0.012 * (0.5 + 0.5 * litterNoise(px * 23, 1, 2.2)) * (pz + 0.13) / -0.02;
    p.setXYZ(i, px, h, pz);
  }
  g.computeVertexNormals();
  print.shape('news', g.rotateY(yaw).translate(x, y, z), undefined, 0.78);
}
// A paper coffee cup trodden flat: a tapered cup squashed to an oval and
// lying on its side, its sleeve still on, the lid knocked off beside it.
function flatCup(d, print, x, y, z, yaw) {
  const g = new THREE.CylinderGeometry(0.044, 0.03, 0.105, 18, 6, true), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / 0.105 + 0.5, flat = 0.2 + 0.18 * t;
    p.setXYZ(i, p.getX(i) * (1 + 0.08 * litterNoise(t, p.getZ(i) * 20, 2)), p.getY(i), p.getZ(i) * flat);
  }
  g.computeVertexNormals();
  const lie = m => m.rotateX(PI / 2).rotateY(yaw).translate(x, y + 0.018, z);
  print.shape('cup', lie(g));
  const lid = new THREE.CylinderGeometry(0.046, 0.046, 0.008, 18).scale(1, 1, 0.9);
  d.add(lid.rotateZ(0.12).translate(x + 0.16 * cos(yaw), y + 0.006, z - 0.16 * sin(yaw)), 0xf0eee8, 'laminate');
}
// A crisp packet screwed up and dropped: the foil pillow is crushed into
// sharp creases running every way, its middle buckled up into a ridge, the
// crimped seals at both ends bent over, and the whole a little twisted.
function crispPacket(print, x, y, z, yaw) {
  const g = new THREE.PlaneGeometry(0.13, 0.18, 18, 24).rotateX(-PI / 2), p = g.attributes.position;
  const folds = [[0.7, 0.35, 0.021, 0.0], [-0.45, 0.9, 0.017, 1.3], [0.95, -0.3, 0.013, 2.1], [0.2, 1, 0.026, 0.4], [-0.9, -0.5, 0.011, 3.3]];
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 0.065, v = p.getZ(i) / 0.09;
    const env = max(0, 1 - u * u * 0.8) * max(0, 1 - (abs(v) / 0.95) ** 4);
    let h = 0;
    // Triangle waves along a few directions: crisp ridges and valleys.
    for (const [a, b, l, ph] of folds) {
      const t = (p.getX(i) * a + p.getZ(i) * b) / l + ph;
      h += (1 - abs(2 * (t - floor(t)) - 1)) * l * 0.42;
    }
    const twist = 0.35 * v;
    const ux = p.getX(i) * cos(twist) * (1 - 0.18 * env), uz = p.getZ(i) * (0.86 + 0.06 * cos(u * 3));
    p.setXYZ(i, ux, 0.003 + env * (0.012 + h) + 0.008 * max(0, abs(v) - 0.8) * (u + 1), uz + p.getX(i) * sin(twist) * 0.25);
  }
  g.computeVertexNormals();
  print.shape('crisps', g.rotateY(yaw).translate(x, y, z));
}

// Battered precast trough on the same footprint as the platform barrier.
// The coping is an open ring. Wet streaks run in the surface of each
// casting from the drip edge, fading as they approach the plinth.
function planter(d, x, y, z, seed) {
  let r = 91 + seed * 17;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  d.box(x, y + 0.025, z, 0.5, 0.05, 1.4, 0x393731, 'stone');
  const stone = new THREE.Color(0x99968d), list = [];
  for (const side of sides) for (const long of [false, true]) {
    const n = long ? 24 : 10;
    const sample = (i, k) => {
      const w = 0.28 + 0.02 * k, t = 2 * i / n - 1;
      return [long ? side * w : t * w, 0.05 + 0.63 * k, long ? t * (w + 0.45) : side * (w + 0.45)];
    };
    const shade = () => {
      const wash = 0.06 + 0.36 * rnd() ** 3;
      return [0.64 + 0.13 * rnd(), 1 - wash * 0.24, 0.96 - wash].map(k => stone.clone().multiplyScalar(k).toArray());
    };
    let c = shade();
    for (let i = 0; i < n; i++) {
      const next = shade();
      for (const [j, lo, hi] of [[0, 0, 0.36], [1, 0.36, 1]]) {
        list.push({ p: [sample(i, lo), sample(i + 1, lo), sample(i + 1, hi), sample(i, hi)],
          n: long ? [side, 0, 0] : [0, 0, side], c: [c[j], next[j], next[j + 1], c[j + 1]] });
      }
      c = next;
    }
  }
  d.add(quads(list).translate(x, y, z), 0xffffff, 'stone');
  const lip = [[-0.042, 0.68], [0.014, 0.68], [0.02, 0.686], [0.02, 0.742], [0.012, 0.75],
    [-0.036, 0.75], [-0.042, 0.744], [-0.042, 0.68]];
  d.add(sweep(lip, rect(0.6, 1.5), true).rotateX(-PI / 2).translate(x, y, z), 0xaca89e, 'stone');
  d.box(x, y + 0.667, z, 0.546, 0.05, 1.446, 0x3b2b1e, 'paint');

  // Split bark. The low ridges sink into the soil at either end.
  const chips = [];
  for (let i = 0; i < 89; i++) {
    const a = rnd() * PI, u = 0.462 * (rnd() - 0.5), v = 1.344 * (rnd() - 0.5), w = 0.005 + rnd() * 0.012;
    const l = 0.009 + 0.016 * rnd(), h = 0.695 + 0.009 * rnd();
    const c = new THREE.Color(0x69492e).multiplyScalar(0.48 + 0.64 * rnd()).toArray();
    const p = (dx, dy, dz) => [u + dx * cos(a) - dz * sin(a), dy, v + dx * sin(a) + dz * cos(a)];
    for (const s of sides) chips.push({ p: [p(0, h, 0), p(-l, 0.69, 0), p(0, 0.69, s * w), p(l, 0.69, 0)],
      n: [0, 1, 0], c: [c, c, c, c] });
  }
  d.add(quads(chips).translate(x, y, z), 0xffffff, 'paint');

  // Hardy sedges in two staggered rows, with older outer leaves bending
  // low. Every ribbon narrows from its buried root to a free tip.
  const pos = [], col = [], idx = [];
  for (let j = 0; j < 13; j++) {
    const x0 = (j % 2 ? 0.074 : -0.074) + (rnd() - 0.5) * 0.094, z0 = (j - 6) * 0.093 + (rnd() - 0.5) * 0.081;
    const size = 0.7 + 0.41 * rnd(), wind = -0.038 + 0.036 * rnd();
    const young = rnd() > 0.55, count = 31 + floor(25 * rnd());
    for (let i = 0; i < count; i++) {
      const a = rnd() * 2 * PI, twist = rnd() - 0.5, spread = sqrt(rnd()), age = spread * spread;
      const height = size * (0.26 + 0.056 * rnd() - 0.078 * age);
      const width = 0.003 + 0.003 * rnd(), reach = size * (0.036 + 0.156 * spread);
      const tone = new THREE.Color(age > 0.84 && rnd() < 0.55 ? 0xa48a52 : young ? 0x98a55e : 0x647846).multiplyScalar(0.56 + 0.62 * rnd());
      const base = pos.length / 3;
      const section = (s, w, light) => {
        const r = reach * (0.14 + 0.86 * s ** 1.65), b = a + twist * 1.65 * s;
        for (const k of w ? sides : [0]) {
          pos.push(x0 + cos(a) * r + wind * s * s - k * width * w * sin(b),
            0.686 + height * (s - 0.42 * age * s ** 3), z0 + sin(a) * r + k * width * w * cos(b));
          tone.clone().multiplyScalar(light).toArray(col, col.length);
        }
      };
      section(0, 1, 0.24);
      section(0.4, 0.91, 0.6);
      section(0.78, 0.58, 1);
      section(1, 0, 1.27);
      for (const v of [base, base + 2]) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      idx.push(base + 4, base + 5, base + 6);
    }
  }
  d.add(geometry(pos, idx, col).translate(x, y, z), 0xffffff, 'leaf');
  if (seed > 0) crushedCan(d, x + 0.15, y + 0.692, z + 0.616, 2.1 + seed, 0x1f8a4c);
}

// A knotted black refuse sack: a lumpy body slumped on a flat base, gathered
// to a neck in pleats, with the tied ears on top. Thin polythene creases
// wherever the rubbish inside presses on it, so the sheen breaks into many
// small soft highlights; it is a rough, low-gloss plastic, not lacquer.
function binBag(d, x, y, z, turn) {
  const g = new THREE.SphereGeometry(1, 44, 30), p = g.attributes.position;
  const ss = THREE.MathUtils.smoothstep;
  for (let i = 0; i < p.count; i++) {
    let [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
    const th = Math.atan2(c, a);
    // The contents: a few big lumps and corners pushing the film out.
    const lump = 1 + 0.1 * sin(5 * a + 3 * b + 0.7) * cos(4 * c + 2 * b) + 0.06 * sin(11 * b + 7 * a + c)
      + 0.05 * max(0, sin(3 * th + 1.1) * cos(4 * b));
    // Pleats gathered into the neck, fading out down the sides.
    const pleat = 1 - 0.05 * ss(b, 0.05, 0.75) * abs(sin(7 * th + 2.3 * b));
    // Creases: sharp folds of the film between the lumps.
    const crease = 1 - 0.022 * abs(sin(13 * a + 9 * b - 6 * c)) - 0.016 * abs(sin(17 * c - 11 * b + 4 * a + 1.7)) - 0.01 * abs(sin(23 * b + 19 * a));
    const neck = 1 - 0.82 * ss(b, 0.45, 1);
    const sag = 1 + 0.18 * ss(-b, 0.2, 0.8);
    const k = lump * pleat * crease * neck * sag;
    p.setXYZ(i, a * k * 0.25, (max(b, -0.8) + 0.8) * 0.3 * (1 - 0.02 * abs(sin(9 * th))), c * k * 0.21);
  }
  g.computeVertexNormals();
  d.add(g.rotateY(turn).translate(x, y, z), 0x101112, 'laminate');
  d.add(new THREE.SphereGeometry(0.035, 10, 8).scale(1, 0.8, 1).translate(x, y + 0.55, z), 0x101112, 'laminate');
  for (const e of sides) {
    const ear = new THREE.ConeGeometry(0.03, 0.12, 7, 2), q = ear.attributes.position;
    for (let i = 0; i < q.count; i++) q.setX(i, q.getX(i) * (1 + 0.25 * sin(q.getY(i) * 40 + e)));
    ear.computeVertexNormals();
    d.add(ear.rotateZ(-e * 0.9).translate(e * 0.05, 0.6, 0).rotateY(turn).translate(x, y, z), 0x121314, 'laminate');
  }
}

// The shelter's timetable case stands just outside the front part of its
// west end screen, from these offsets ahead of the screen's middle (z), so
// it is over half a metre clear of the bench in every direction
// (stopFurniture).
const CASE_Z = [0.1, 1.24];
const SHELTER_RAIL = 0.82;
// A single timetable and the two platform names. Keep a gutter
// between the three cells, including at minified mip levels.
const NOTICE_CELLS = {
  times: [0, 0, 256, 256], platformA: [272, 0, 512, 112], platformB: [272, 128, 512, 112],
};
function noticeSheet() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const x = c.getContext('2d');
  const rect = (a, b, w, h, f) => { x.fillStyle = f; x.fillRect(a, b, w, h); };
  const text = (t, a, b, size, f, weight = 'bold', align = 'left', max) => {
    x.font = `${weight} ${size}px Arial, Helvetica, sans-serif`; x.fillStyle = f; x.textAlign = align; x.fillText(t, a, b, max);
  };
  {
    const [a, b, w, h] = NOTICE_CELLS.times;
    x.save(); x.translate(a, b);
    rect(0, 0, w, h, '#f4f2ea'); rect(0, 0, w, 46, '#1d2b3a');
    text('Tram times', 14, 31, 22, '#ffffff'); text('Tideway', 242, 31, 14, '#ffcf7a', 'normal', 'right');
    [['First tram', '05:30'], ['Mon–Fri day', 'every 7 min'], ['Sat–Sun day', 'every 12 min'], ['After 19:00', 'every 15 min'], ['Last tram', '01:00']].forEach(([k, v], i) => {
      text(k, 14, 84 + i * 34, 17, '#1d2b3a'); text(v, 242, 84 + i * 34, 17, '#3a4a58', 'normal', 'right');
      rect(14, 94 + i * 34, 228, 1, '#c9c4b6');
    });
    x.restore();
  }
  for (const side of sides) {
    const { destination, platform } = tramService(side);
    const [a, b, w, h] = NOTICE_CELLS['platform' + platform];
    x.save(); x.translate(a, b);
    rect(0, 0, w, h, '#1d2b3a');
    rect(24, 17, 78, 78, '#d6d7cb');
    text(platform, 63, 78, 60, '#172637', 'bold', 'center');
    text(destination, 129, 52, 42, '#fff9ec');
    text('Tickets and help point', 130, 88, 24, '#dadddc', 'normal');
    x.restore();
  }
  return c;
}
const noticeMats = new WeakMap();
// Next-tram display: an amber LED matrix, 192 x 48 dots. The text is set
// one texel per dot; the shader draws each dot as a round lamp and, as the
// dots shrink below a pixel, fades to their mean glow (prefiltered with
// fwidth) so the grid never beats against the screen pixels.
const PID_GRID = [192, 48];
function pidLeds() {
  const [W, H] = PID_GRID, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', {willReadFrequently:true});
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
  const line = (t, px, py, size, align) => { x.font = `bold ${size}px Arial, Helvetica, sans-serif`; x.textAlign = align; x.fillText(t, px, py); };
  nightLine.slice(0, 2).forEach(([time, place, , platform], i) => {
    line(platform + '  ' + place, 3, 15 + i * 17, 13, 'left');
    line(time, W - 3, 15 + i * 17, 13, 'right');
  });
  line('Updated ' + bulletin, W / 2, 46, 10, 'center');
  // Each dot is on or off: threshold the type, then colour it amber.
  const img = x.getImageData?.(0, 0, W, H);
  if (img) {
    for (let i = 0; i < img.data.length; i += 4) {
      const on = img.data[i] > 110;
      img.data[i] = on ? 255 : 0; img.data[i + 1] = on ? 170 : 0; img.data[i + 2] = on ? 40 : 0; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const pidMats = new WeakMap();
function pidPanel(level, [px, py, pz], w, h, yaw) {
  if (!pidMats.has(level)) {
    const m = new THREE.MeshStandardMaterial({ name: 'tideway-pid', color: 0x050505, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 1.6, emissiveMap: pidLeds() });
    m.userData.noUnify = true;
    m.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `
        {
          const vec2 grid = vec2(${PID_GRID[0]}.0, ${PID_GRID[1]}.0);
          vec2 g = vEmissiveMapUv * grid;
          vec2 dx = dFdx(vEmissiveMapUv), dy = dFdy(vEmissiveMapUv);
          vec3 led = textureGrad(emissiveMap, (floor(g) + 0.5) / grid, dx, dy).rgb;
          float aa = max(length(fwidth(g)), 1e-4);
          float dotMask = 1.0 - smoothstep(0.38 - aa, 0.38 + aa, length(fract(g) - 0.5));
          // A dot of radius 0.38 covers 45 % of its cell.
          vec3 near = led * dotMask + vec3(0.012, 0.007, 0.002) * dotMask;
          vec3 far = texture2D(emissiveMap, vEmissiveMapUv).rgb * 0.45;
          totalEmissiveRadiance *= mix(near, far, smoothstep(0.3, 0.8, aa));
        }`);
    };
    m.customProgramCacheKey = () => 'tideway-pid';
    pidMats.set(level, m);
  }
  level.mesh(pidMats.get(level), new THREE.PlaneGeometry(w, h).rotateY(yaw).translate(px, py, pz), { cast: false });
}
// Dirt splashed up the foot of a glass screen: dense at the bottom edge,
// thinning upward in uneven runs. One material per level.
const grimeMats = new WeakMap();
function screenGrime(level) {
  if (grimeMats.has(level)) return grimeMats.get(level);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  let seed = 515;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#000'; x.fillRect(0, 0, 256, 64);
  for (let u = 0; u < 256; u += 2) {
    const top = 14 + rnd() * 30 + 10 * sin(u * 0.05);
    const g = x.createLinearGradient(0, 64, 0, 64 - top);
    g.addColorStop(0, '#a0a0a0'); g.addColorStop(0.35, '#606060'); g.addColorStop(1, '#000');
    x.fillStyle = g; x.fillRect(u, 64 - top, 2, top);
  }
  for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(200,200,200,${0.2 + rnd() * 0.4})`; x.fillRect(rnd() * 256, 30 + rnd() * 34, 1 + rnd() * 2, 1 + rnd() * 2); }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ name: 'tideway-screen-grime', color: 0x3a3227, alphaMap: t, transparent: true, depthWrite: false, roughness: 0.9 });
  m.userData.noUnify = true;
  grimeMats.set(level, m);
  return m;
}
// Map the face to the inner texels so filtering cannot pull in the atlas edge.
function notice(level, id, [px, py, pz], w, h, yaw) {
  if (!noticeMats.has(level)) noticeMats.set(level, signMaterial(noticeSheet(), 'tideway-stop-notices', 0.37, 0.64));
  const [a, b, cw, ch] = NOTICE_CELLS[id], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (a + 0.5 + uv.getX(i) * (cw - 1)) / 1024, 1 - (b + 0.5 + (1 - uv.getY(i)) * (ch - 1)) / 256);
  level.mesh(noticeMats.get(level), g.rotateY(yaw).translate(px, py, pz), { cast: false });
}

export function stopFurniture(level, d, { lit, print }, { benches, bins, bags, bays, screens = [] }) {
  const lift = STOP.top, dark = 0x1d2124, steelC = 0xc4c9cc;
  let seed = 2207;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[floor(rnd() * a.length)];

  // The concrete road barriers standing out on the platform (tideway.js
  // keeps their colliders, 1.54 x 0.64 x 0.83 m along z) are drawn instead
  // as precast sedge planters, the kind set out on newer
  // platforms, so the cover stays where it was.
  const barriers = level.propInst?.barrier;
  for (const s of sides) {
    const px = s * 17.3, pz = 16.05;
    const i = barriers?.findIndex(m => abs(m.elements[12] - px) < 0.05 && abs(m.elements[14] - pz) < 0.05) ?? -1;
    if (i < 0) continue;
    barriers.splice(i, 1);
    planter(d, px, stopFloor(px, pz), pz, s);
  }

  // Contact shadow tight round each litter bin's plinth, and the sacks.
  const can = level.props?.trashCan?.size ?? { x: 0.77, z: 0.55 };
  for (const [x, z] of bins) level.blob(x, z, can.x + 0.08, can.z + 0.08, 0, stopFloor(x, z) + 0.013);
  for (const [x, z, turn] of bags) {
    binBag(d, x, stopFloor(x, z), z, turn);
    level.blob(x, z, 0.62, 0.55, turn, stopFloor(x, z) + 0.013);
  }

  // Next-tram displays hung across the canopy ends, read along the platform.
  const sz = 15.1;
  for (const s of sides) {
    const x = s * 2.85, z = sz + 0.75, y = lift + 2.72;
    d.box(x, y, z, 0.12, 0.3, 1.05, dark, 'powder', 0.015);
    for (const e of sides) {
      pidPanel(level, [x + e * 0.061, y, z], 0.96, 0.24, e * PI / 2);
      d.rod([x, y + 0.15, z + e * 0.38], [x, lift + 3.41, z + e * 0.38], 0.012, 0x2a2e31, 'metal', 6);
    }
    // CCTV domes on the canopy soffit, one over each end of the bench.
    const cx = s * 1.6, cz = sz + 1.45;
    d.add(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 16).translate(cx, lift + 3.395, cz), 0xd8dadb, 'powder');
    d.add(new THREE.SphereGeometry(0.065, 12, 6, 0, 2 * PI, PI / 2, PI / 2).translate(cx, lift + 3.38, cz), 0x16181a, 'laminate');
  }
  // A second validator on the west front post, where people board.
  {
    const vx = -3.085, vz = sz + 1.46;
    d.box(vx - 0.01, lift + 1.2, vz, 0.02, 0.5, 0.1, steelC, 'stainless');
    d.box(vx - 0.065, lift + 1.2, vz, 0.09, 0.34, 0.15, 0xf2c230, 'powder', 0.012);
    d.box(vx - 0.065, lift + 1.41, vz, 0.11, 0.06, 0.17, 0x2a2e31, 'powder', 0.01, 0, 0, 0.25);
    lit('validator', vx - 0.111, lift + 1.25, vz, 0.1, 0.1, -PI / 2);
  }
  // A help point on the west back post: a stainless case, green header,
  // speaker grille, the info and emergency buttons and a call lamp.
  {
    const hx = -3.08, hz = sz - 1.46, y = lift + 1.4, f = hx - 0.04;
    d.box(hx - 0.02, y, hz, 0.04, 0.5, 0.26, 0xc9ced1, 'stainless', 0.008);
    d.box(f - 0.001, y + 0.2, hz, 0.004, 0.07, 0.24, 0x1f8a4c, 'enamel');
    for (let i = 0; i < 5; i++) d.box(f - 0.001, y + 0.08 - i * 0.018, hz, 0.003, 0.006, 0.12, 0x1a1c1e, 'laminate');
    d.rod([f, y - 0.06, hz - 0.06], [f - 0.014, y - 0.06, hz - 0.06], 0.022, 0x2fa35a, 'enamel', 12);
    d.rod([f, y - 0.06, hz + 0.06], [f - 0.014, y - 0.06, hz + 0.06], 0.026, 0xd23a2a, 'enamel', 14);
    d.box(f - 0.001, y - 0.16, hz, 0.003, 0.012, 0.1, new THREE.Color(0x6fffb0).multiplyScalar(1.2), 'light');
  }

  // One two-sided optical interface for each laminated pane. Its
  // edges sit inside the four channels. Rendering front and back
  // independently would reflect each point light twice.
  for (const [x, y, z, w, h, dep] of screens) {
    const out = sign(x);
    level.mesh(streetGlass(level, 'screen'), new THREE.PlaneGeometry(dep, h).rotateY(out * PI / 2).translate(x + out * w / 2, y, z), { cast: false });
    // Splashed road dirt dried along the foot of the glass, both faces.
    for (const e of sides) level.mesh(screenGrime(level), new THREE.PlaneGeometry(dep - 0.06, 0.34).rotateY(e * PI / 2).translate(x + e * (w / 2 + 0.002), y - h / 2 + 0.2, z), { cast: false });
  }

  const cover = streetGlass(level, 'cover');
  // Each half of the platform has one ticket machine, on its island. The
  // platform-facing side of each service bay carries the network map and
  // fares in a lit case under a hood, where people come off the forecourt.
  for (const { x: u, z0 } of bays) {
    const t = -sign(u), mz = z0 + 1.15, W = wallSpace(d, u + t * 0.69, mz, (t * PI) / 2), y0 = stopFloor(u + t * 0.7, mz);
    W.box(0, y0 + 1.3, 0.017, 0.9, 1.4, 0.046, 0x2a3038, 'paint', 0.005);
    W.card(lit, 'netmap', 0, y0 + 1.62, 0.041, 0.8, 0.4, undefined, 0.48);
    W.card(lit, 'fares', 0, y0 + 0.98, 0.041, 0.56, 0.56, undefined, 0.48);
    level.mesh(cover, new THREE.PlaneGeometry(0.86, 1.32).translate(0, y0 + 1.3, 0.047).applyMatrix4(W.m), { cast: false });
    W.box(0, y0 + 2.115, 0.115, 0.98, 0.038, 0.243, 0x344044, 'paint', 0.004);
    drip(level, W.at(-0.49, 0, 0.236), W.at(0.49, 0, 0.236), y0 + 2.096);
    W.add(new THREE.PlaneGeometry(0.72, 0.038).rotateX(PI / 2).translate(0, y0 + 2.095, 0.161),
      new THREE.Color(0xfff2dc).multiplyScalar(1.65), 'light');
  }
  // A ticket island on each half of the platform. The side facing the
  // shelter carries the platform name and ticket machine. Staff
  // service the equipment through the rear access panel.
  const graphite = 0x2a3038;
  for (const s of sides) for (const [ix, iz] of ticketIslands(s)) {
    const y0 = stopFloor(ix, iz), out = -s;
    d.box(ix, y0 + 0.05, iz, 0.45, 0.1, 1.54, 0x15181a, 'powder', 0.01);
    d.box(ix, y0 + 1.25, iz, 0.42, 2.3, 1.5, graphite, 'powder', 0.03);
    d.box(ix, y0 + 2.68, iz, 0.45, 0.54, 1.54, 0x1d2b3a, 'powder', 0.03);
    const header = 'platform' + tramService(s).platform;
    notice(level, header, [ix + out * 0.2265, y0 + 2.68, iz], 0.94, 0.206, out * PI / 2);
    // Keep the whole payment face beyond the nearest bench. A user
    // can approach the screen straight on, with room for their feet.
    const W = wallSpace(d, ix + out * 0.17, iz + 0.15, out * PI / 2);
    platformMachine(level, W, lit, print, 0, y0);
    // The help station faces the hall walkway. The short return leaves
    // room for it to work independently of both payment and validation.
    const H = wallSpace(d, ix, iz - 0.75, PI);
    H.box(0, y0 + 1.262, 0.015, 0.307, 0.522, 0.032, 0xb7bdbd, 'paint', 0.006);
    H.card(print, 'helpFace', 0, y0 + 1.445, 0.032, 0.228, 0.068);
    for (let i = 0; i < 5; i++) H.box(0, y0 + 1.353 - i * 0.014, 0.032, 0.114, 0.005, 0.004, 0x16191b, 'rubber');
    for (const k of sides) {
      H.rod([k * 0.067, y0 + 1.18, 0.031], [k * 0.067, y0 + 1.18, 0.045], 0.026,
        k < 0 ? 0x2f9a57 : 0xb63728, 'enamel', 12);
    }
    H.box(0, y0 + 1.075, 0.032, 0.044, 0.006, 0.004, new THREE.Color(0x6fffb0).multiplyScalar(0.45), 'light');
    // Card reader on the end toward the cars.
    const ez = iz + 0.77;
    d.box(ix, y0 + 1.2, ez + 0.06, 0.12, 0.34, 0.12, 0xf2c230, 'powder', 0.015);
    d.box(ix, y0 + 1.41, ez + 0.07, 0.14, 0.06, 0.14, 0x2a2e31, 'powder', 0.01, 0, 0.25);
    lit('validator', ix, y0 + 1.25, ez + 0.121, 0.1, 0.1, 0);
    const back = wallSpace(d, ix - out * 0.21, iz, -out * PI / 2);
    back.box(0, y0 + 1.21, 0.002, 1.323, 2.06, 0.004, 0x15181a, 'powder');
    back.box(0, y0 + 1.21, 0.006, 1.315, 2.052, 0.004, graphite, 'powder');
    for (const k of sides) {
      const yc = y0 + 1.21 + k * 0.81;
      back.rod([0.57, yc, 0.008], [0.57, yc, 0.012], 0.014, 0x8c9697, 'metal', 10);
      back.box(0.57, yc, 0.0125, 0.003, 0.016, 0.001, 0x15181a, 'laminate');
      for (let i = -3; i <= 3; i++) back.box(-0.28, yc + i * 0.021, 0.009, 0.39, 0.009, 0.004, 0x15181a, 'powder', 0, 0, 0.4);
    }
    level.blob(ix, iz, 0.8, 1.9, 0, y0 + 0.013);
  }
  // The stop's timetable case: a double-sided brushed aluminium case on two
  // legs, standing 30 mm outside the front part of the west end screen
  // (CASE_Z), so it is over half a metre clear of the bench arm and the
  // seated end stays glass. Read the same departure, fares and map
  // sheets on the approach and from inside the shelter.
  // Each face is behind a gasketed glass door with a key lock, under a drip
  // cap. The east end is plain glass.
  for (const [x, , z, w] of screens) {
    if (x > 0) continue;
    const out = sign(x), alu = 0x9da3a6, T = 0.06, L = CASE_Z[1] - CASE_Z[0];
    const cx = x + out * (w / 2 + 0.03 + T / 2), cz = z + (CASE_Z[0] + CASE_Z[1]) / 2, fl = stopFloor(cx, cz);
    const y0 = fl + 0.5, y1 = fl + 2.28, cy = (y0 + y1) / 2, H = y1 - y0;
    d.box(cx, cy, cz, T, H, L, alu, 'stainless', 0.008);
    // Both papers are attached to a solid aluminium cabinet. Its front
    // and rear covers can shatter without opening up the shelter screen.
    const solid = (y, z, w, h, depth) =>
      level.box('metalDark', cx, y, z, w, h, depth, { render:false, map:false, nav:false, surface:'metal' });
    solid(cy, cz, T, H, L);
    solid(y1 + 0.008, cz, T + 0.04, 0.016, L + 0.04);
    d.box(cx, y1 + 0.008, cz, T + 0.04, 0.016, L + 0.04, 0x6f7578, 'metal', 0.003);
    drip(level, [cx, 0, cz - L / 2 - 0.02], [cx, 0, cz + L / 2 + 0.02], y1 + 0.016);
    // Legs on base plates. Each side cleat bridges from the outside of
    // the low rail to the edge of the cabinet without covering the print.
    for (const a of sides) {
      const lz = cz + a * (L / 2 - 0.09);
      solid((fl + y0) / 2 + 0.02, lz, 0.04, y0 - fl + 0.04, 0.04);
      solid(fl + 0.006, lz, 0.112, 0.012, 0.112);
      d.box(cx, (fl + y0) / 2 + 0.02, lz, 0.04, y0 - fl + 0.04, 0.04, 0x8f9598, 'stainless', 0.003);
      d.box(cx, fl + 0.006, lz, 0.112, 0.012, 0.112, 0x6f7578, 'metal', 0.003);
      for (const b of sides) d.bolt(cx + b * 0.038, fl + 0.012, lz + b * a * 0.038, 0.006, 0x7c8184, 0, 1, 0);
      const rail = x + out * 0.0205;
      d.box((rail + cx) / 2, fl + SHELTER_RAIL, cz + a * (L / 2 + 0.007), abs(cx - rail), 0.024, 0.014, 0x6f7578, 'metal', 0.001);
    }
    for (const e of sides) {
      const fx = cx + e * (T / 2 + 0.0005);
      // Three sheets clipped to a pale backing, clear of the clamps.
      d.box(fx + e * 0.001, cy, cz, 0.002, 1.6, 1.0, 0xe9e7e0, 'laminate');
      d.box(fx + e * 0.0015, cy + 0.74, cz, 0.002, 0.09, 1.0, 0x1d2b3a, 'laminate');
      lit('netmap', fx + e * 0.003, cy + 0.36, cz, 0.96, 0.48, e * PI / 2, undefined, 0.85);
      notice(level, 'times', [fx + e * 0.003, cy - 0.16, cz - e * 0.245], 0.46, 0.46, e * PI / 2);
      lit('fares', fx + e * 0.003, cy - 0.16, cz + e * 0.245, 0.42, 0.42, e * PI / 2, undefined, 0.85);
      // Glass door: rain-beaded on the outer face, clear toward the screen.
      const door = new THREE.PlaneGeometry(L - 0.054, H - 0.054).rotateY(e * PI / 2).translate(fx + e * 0.012, cy, cz);
      level.mesh(streetGlass(level, e === out ? 'notice' : 'noticeDry'), door, { cast: false });
      // Door frame: a slim black gasket inside an aluminium section.
      for (const a of sides) {
        d.box(fx + e * 0.008, cy + a * (H / 2 - 0.018), cz, 0.018, 0.024, L - 0.012, alu, 'stainless', 0.003);
        d.box(fx + e * 0.008, cy, cz + a * (L / 2 - 0.018), 0.018, H - 0.06, 0.024, alu, 'stainless', 0.003);
        d.box(fx + e * 0.009, cy + a * (H / 2 - 0.032), cz, 0.006, 0.004, L - 0.06, 0x111213, 'rubber');
        d.box(fx + e * 0.009, cy, cz + a * (L / 2 - 0.032), 0.006, H - 0.068, 0.004, 0x111213, 'rubber');
      }
      d.rod([fx + e * 0.014, cy - H / 2 + 0.14, cz + e * (L / 2 - 0.018)], [fx + e * 0.022, cy - H / 2 + 0.14, cz + e * (L / 2 - 0.018)], 0.009, 0x3a3f43, 'metal', 8);
    }
    level.blob(cx, cz, 0.5, L + 0.3, 0, fl + 0.013, 0.5);
  }
  // The other face carries the station plan in tideway.js.
  notice(level, 'times', [-1.42 + 0.282, 1.82, 11.55], 0.88, 0.88, PI / 2);

  // Litter of a wet night: chewing gum trodden flat, cigarette ends round
  // the bins and the shelter, and leaves blown against the kerb and walls.
  const spot = (x0, x1, z0, z1) => { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); return [x, z < KERB ? stopFloor(x, z) : boardY(x, z), z]; };
  const near = ([x, z], r) => spot(x - r, x + r, z - r * 0.6, z + r * 0.6);
  for (let i = 0; i < 260; i++) {
    const [x, y, z] = i < 150 ? near(pick([[0, 16.6], ...benches.map(([bx, bz]) => [bx, bz + 1]), ...bins]), 1.8)
      : i < 210 ? spot(-24, 24, 11.2, 19.4) : spot(-30, 30, KERB + 0.4, FACE - 0.3);
    d.add(new THREE.CircleGeometry(0.006 + rnd() * 0.01, 7).rotateX(-PI / 2).translate(x, y + 0.0015, z), pick([0x2a2b2c, 0x3a3b3c, 0x7f8183, 0x6a6c6e]), 'rubber');
  }
  for (let i = 0; i < 64; i++) {
    const [bx, bz] = i < 26 ? bins[i % bins.length] : i < 46 ? [(rnd() - 0.5) * 6, sz + 1.7] : [(rnd() - 0.5) * 30, 19.2];
    const x = bx + (rnd() - 0.5) * 1.4, z = bz + 0.3 + rnd() * 0.9, y = stopFloor(x, z) + 0.004, a = rnd() * PI;
    const dx = cos(a), dz = sin(a);
    d.rod([x, y, z], [x + dx * 0.022, y, z + dz * 0.022], 0.0038, 0xe6e1d6, 'paint', 5);
    d.rod([x + dx * 0.022, y, z + dz * 0.022], [x + dx * 0.032, y, z + dz * 0.032], 0.004, 0xc98a4a, 'paint', 5);
  }
  // Litter where it gathers: a crushed can and a soaked free paper against
  // the bin plinths, a coffee cup trodden flat by the shelter, a crisp
  // packet blown under the bench, another can in the kerb channel.
  {
    const [wx, wz] = bins[0], [ex, ez] = bins[1] ?? bins[0];
    crushedCan(d, wx + 0.5, stopFloor(wx + 0.5, wz + 0.34), wz + 0.34, 0.7, 0xb3141c);
    crushedCan(d, ex - 0.44, stopFloor(ex - 0.44, ez + 0.36), ez + 0.36, 2.3, 0x2a6fb0);
    crushedCan(d, -2.6, stopFloor(-2.6, KERB - 0.12), KERB - 0.12, 1.52, 0xc8ccd0);
    wetPaper(print, wx - 0.42, stopFloor(wx - 0.42, wz + 0.42), wz + 0.42, -0.35);
    flatCup(d, print, -1.15, stopFloor(-1.15, 16.55), 16.55, 0.9);
    crispPacket(print, 0.75, stopFloor(0.75, 15.92), 15.92, 2.6);
  }
  // The kerb channel has its own raised setts, leaves and grates.
  // Scatter these only across the two continuous paving surfaces.
  for (let i = 0; i < 40; i++) {
    const [x, , z] = i < 22 ? spot(-30, 30, KERB + 0.15, KERB + 0.6) : spot(-24, 24, 10.7, 11.4);
    const g = new THREE.CircleGeometry(0.028 + rnd() * 0.02, 6).scale(1, 0.55, 1).rotateX(-PI / 2).rotateY(rnd() * PI);
    // Follow the top face of the paving on the boarding and stop ramps.
    const p = g.attributes.position, lift = 0.001 + rnd() * 0.002;
    for (let j = 0; j < p.count; j++) {
      const u = x + p.getX(j), v = z + p.getZ(j);
      const floor = v >= KERB ? boardY(u, v) + (boardAlong(u) > 0 ? 0.002 : 0)
        : max(stopFloor(u, v) + 0.003, 0.012);
      p.setY(j, floor + lift);
    }
    g.computeVertexNormals();
    d.add(g.translate(x, 0, z), pick([0x8a5a24, 0x6e4a1e, 0xa8782c, 0x5a3c1a, 0x7a6a2a]), 'paint');
  }
}

// A ribbed insulator along +y: a core with sheds that shed rain.
function insulatorGeo(len = 0.32, n = 5) {
  const p = [[0.022, 0]], s = (len - 0.06) / n;
  for (let i = 0; i < n; i++) {
    const a = 0.03 + i * s;
    p.push([0.022, a], [0.05, a + s * 0.3, 1], [0.052, a + s * 0.45], [0.024, a + s * 0.75]);
  }
  p.push([0.022, len - 0.03], [0.022, len]);
  return lathe(prof(...p), 10);
}

// Tapered steel column on a bolted base plate with gussets, clamp bands
// carrying the bracket tube on its insulator, a stay, the messenger
// saddle and a registration arm holding the contact wire at its stagger.
// As on Metrolink and NET street running, the column is a combined
// OLE and lighting column: above the bracket it steps down to a lighting
// extension and an outreach arm carries an LED lantern out over the kerb
// at 8 m (poleLantern). Returns the lens centre.
function catenaryPole(d, x, wireZ, no) {
  const z = 24.9, grey = 0x465055, steel = 0x8e989b, top = 6.9, y0 = FOOT + 0.03;
  const r = y => 0.165 - (0.055 * (y - y0)) / (top - y0);
  const T = (p, y, c, k, segs = 20, o) => d.add(lathe(p, segs, o).translate(x, y, z), c, k);
  d.box(x, FOOT + 0.015, z, 0.4, 0.03, 0.4, 0x50565a, 'metal', 0.004);
  for (const a of sides) for (const b of sides) {
    const bx = x + a * 0.15, bz = z + b * 0.15;
    d.rod([bx, y0, bz], [bx, y0 + 0.004, bz], 0.028, 0x7d8386, 'metal', 10);
    d.rod([bx, y0 + 0.004, bz], [bx, y0 + 0.026, bz], 0.02, 0x6d7376, 'metal', 6);
    d.rod([bx, y0 + 0.026, bz], [bx, y0 + 0.05, bz], 0.011, 0x8a8f92, 'metal', 6, 0.009);
  }
  for (let k = 0; k < 4; k++) {
    const g = block([[0.163, 0], [0.195, 0], [0.195, 0.012], [0.163, 0.17]], 0.012).translate(0, 0, -0.006).rotateY(k * PI / 2);
    d.add(g.translate(x, y0, z), grey, 'enamel');
  }
  T(prof([0.165, 0], [r(top), top - y0]), y0, grey, 'enamel');
  T(prof([0.165, 0], P.torus(0.165, 0, 0.014, 0.005, 3), [0.165, 0.014]), y0, 0x353c40, 'enamel');
  // A slip joint part way up, then the finial.
  const sj = 3.3, rs = r(sj);
  T(prof([rs + 0.002, 0], [rs + 0.012, 0.02], [rs + 0.012, 0.07], [rs + 0.002, 0.09]), sj, grey, 'enamel');
  // Top collar and a cast reducer up to the lighting extension.
  const rt = r(top), ext = 0.068, extTop = 8.42;
  T(prof([rt + 0.012, 0], [rt + 0.012, 0.05], P.cavetto(rt + 0.012, 0.05, ext + 0.004, 0.16, 5), [ext + 0.004, 0.2]), top, 0x2a2f32, 'enamel');
  T(prof([ext, 0], [ext - 0.008, extTop - top - 0.2]), top + 0.2, grey, 'enamel');
  T(prof([ext + 0.006, 0], [ext + 0.006, 0.03], P.cavetto(ext + 0.006, 0.03, 0, 0.09, 4)), extTop, 0x2a2f32, 'enamel');
  // Access door and the yellow pole number plate on the street side.
  d.box(x, 0.85, z - 0.158, 0.12, 0.4, 0.02, 0x343b3f, 'enamel', 0.006);
  for (const y of [0.67, 1.03]) d.bolt(x, y, z - 0.168, 0.008, 0x8a8f92, 0, 0, -1);
  d.box(x, 2.4, z - r(2.4) - 0.004, 0.1, 0.14, 0.008, 0xf2c230, 'enamel', 0.002);
  const label = lettering(String(no), 'bold PX sans-serif', 0.06, 0.003, 0.0008);
  if (label) d.add(label.face.rotateY(PI).translate(x, 2.4, z - r(2.4) - 0.008), 0x151515, 'enamel');
  const band = (y, h) => {
    const rr = r(y) + 0.008;
    T(prof([rr, 0], [rr + 0.006, 0.006], [rr + 0.006, h - 0.006], [rr, h]), y - h / 2, 0x50565a, 'metal');
    for (const e of sides) d.box(x + e * 0.03, y, z - rr - 0.03, 0.012, h, 0.06, 0x50565a, 'metal');
    for (const yy of [y - h / 4, y + h / 4]) d.rod([x - 0.05, yy, z - rr - 0.035], [x + 0.05, yy, z - rr - 0.035], 0.007, 0x9aa0a3, 'metal', 6);
    return z - rr - 0.06;
  };
  const by = 6.5, zp = band(by, 0.12), zt = band(6.82, 0.08);
  // Bracket tube on its insulator, the stay, the messenger saddle.
  d.add(insulatorGeo().rotateX(-PI / 2).translate(x, by, zp), 0x6e4a32, 'enamel');
  d.rod([x, by, zp + 0.01], [x, by, zp - 0.035], 0.03, 0x8a8f92, 'metal', 8);
  const zb = zp - 0.32, zEnd = wireZ - 0.3;
  d.rod([x, by, zb + 0.03], [x, by, zb - 0.035], 0.03, 0x8a8f92, 'metal', 8);
  d.rod([x, by, zb], [x, by, zEnd], 0.028, steel, 'metal', 10);
  d.rod([x, by, zEnd], [x, by, zEnd - 0.03], 0.034, steel, 'metal', 10);
  d.rod([x, 6.82, zt], [x, by + 0.03, wireZ + 0.6], 0.012, steel, 'metal', 6);
  d.box(x, by + 0.03, wireZ + 0.6, 0.05, 0.05, 0.08, 0x9aa0a3, 'metal', 0.006);
  d.box(x, by - 0.035, wireZ, 0.05, 0.07, 0.08, 0x9aa0a3, 'metal', 0.006);
  d.rod([x - 0.06, by - 0.07, wireZ], [x + 0.06, by - 0.07, wireZ], 0.012, 0x7a8083, 'metal', 6);
  // Registration: a dropper tube from the bracket and a steady arm.
  const zr = wireZ + 0.55;
  d.rod([x, by - 0.02, zr], [x, 5.95, zr], 0.018, steel, 'metal', 8);
  d.box(x, 5.95, zr, 0.05, 0.05, 0.05, 0x7a8083, 'metal', 0.006);
  d.rod([x, 5.95, zr], [x, CONTACT_WIRE.height + 0.025, wireZ + 0.015], 0.013, steel, 'metal', 6);
  d.box(x, CONTACT_WIRE.height + 0.02, wireZ, 0.08, 0.03, 0.05, 0x9aa0a3, 'metal', 0.006);
  // Lighting outreach: a saddle clamp on the extension, the arm rising
  // gently to a 60 mm side-entry spigot over the kerb, and a light stay.
  const ay = 7.8, reach = 1.62;
  T(prof([ext + 0.004, 0], [ext + 0.014, 0.012], [ext + 0.014, 0.13], [ext + 0.004, 0.142]), ay - 0.07, 0x50565a, 'metal');
  const arm = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; arm.push([x, ay + 0.24 * sin((t * PI) / 2) ** 1.4, z - ext - reach * t]); }
  d.pipe(arm, 0.038, grey, 'enamel', 10, 16);
  d.rod([x, ay - 0.42, z - ext], [x, ay + 0.1, z - ext - reach * 0.55], 0.016, grey, 'enamel', 8);
  T(prof([ext + 0.004, 0], [ext + 0.012, 0.01], [ext + 0.012, 0.06], [ext + 0.004, 0.07]), ay - 0.46, 0x50565a, 'metal');
  const end = arm.at(-1);
  d.rod(end, [x, end[1], end[2] - 0.05], 0.042, 0x2a2f32, 'enamel', 10);
  return poleLantern(d, x, end[1] - 0.04, end[2] - 0.05);
}

// A modern LED street lantern on a side-entry spigot, its rear at z0 and
// its nose toward -z: a cast body swept from a superellipse section that
// swells from the spigot neck, flattens and tapers to a rounded nose, with
// a flat glass underneath over rows of LED optics. Returns the lens centre.
const POLE_LAMP = kelvin(4000);
function poleLantern(d, x, y, z0) {
  const L = 0.74, N = 18, M = 24, pos = [], idx = [];
  const half = u => {
    const s = THREE.MathUtils.smoothstep(u, 0, 0.32);
    return u < 0.56 ? 0.06 + 0.11 * s : 0.17 * Math.sqrt(Math.max(0, 1 - ((u - 0.56) / 0.44) ** 2.4)) + 0.004;
  };
  const tall = u => 0.026 + 0.11 * (1 - u) ** 1.25;
  for (let i = 0; i <= N; i++) {
    const u = i / N, w = half(u), h = tall(u), zz = z0 - L * u;
    for (let j = 0; j < M; j++) {
      const a = (j / M) * 2 * PI, c = cos(a), s = sin(a);
      const px = w * sign(c) * abs(c) ** 0.62, py = s >= 0 ? h * s ** 0.7 : -0.012 * abs(s) ** 0.62;
      pos.push(x + px, y + 0.016 + py, zz);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * M + j, b = i * M + (j + 1) % M, c = a + M, e = b + M;
    idx.push(a, c, b, b, c, e);
  }
  // Close the neck round the spigot.
  const ctr = pos.length / 3;
  pos.push(x, y + 0.05, z0);
  for (let j = 0; j < M; j++) idx.push(ctr, j, (j + 1) % M);
  const body = geometry(pos, idx);
  d.add(body, 0x3b4246, 'enamel');
  // A shallow fin along the top over the driver tray, and the gasket line.
  d.box(x, y + 0.016 + tall(0.3) + 0.004, z0 - L * 0.3, 0.012, 0.012, L * 0.34, 0x30363a, 'enamel', 0.004);
  // Underside: a dark bezel round the flat glass, the glass and its LEDs.
  const lz = z0 - L * 0.55, lw = 0.22, ll = 0.44;
  d.box(x, y + 0.002, lz, lw + 0.05, 0.012, ll + 0.05, 0x15181a, 'laminate', 0.004);
  d.add(new THREE.PlaneGeometry(lw, ll).rotateX(PI / 2).translate(x, y - 0.0045, lz), POLE_LAMP.clone().multiplyScalar(3.6), 'light');
  for (let a = 0; a < 3; a++) for (let b = 0; b < 8; b++) {
    const g = new THREE.CircleGeometry(0.011, 8).rotateX(PI / 2);
    d.add(g.translate(x + (a - 1) * 0.062, y - 0.0055, lz + (b - 3.5) * 0.05), POLE_LAMP.clone().multiplyScalar(7), 'light');
  }
  return [x, y - 0.006, lz];
}

// The light the pole lanterns throw. The lamp bake takes it from discs
// just under each lens that are never drawn: Lambertian emitters tipped
// 28 degrees toward the road, so the pool falls on the carriageway, the
// rails and the platform, reaches the shopfronts low down and fades up the
// facade instead of lighting the floors above (a house-side cut-off). Each
// disc is stacked so its radiance stays under the halo threshold while the
// sum carries the lantern's flux. Their specular comes from point lights
// kept out of the bake (they live outside the level group): the light
// pool adds their highlights only, the long streaks on the wet road.
const POLE_THROW = { tilt: 0.4, r: 1.0, stack: 9, emit: 1.75, spec: 40, range: 17 };
function poleThrow(level, lenses) {
  const discs = [];
  for (const [x, y, z] of lenses) {
    for (let k = 0; k < POLE_THROW.stack; k++) {
      // Rows of the bake grid fall every 0.5 m from -1.5: the disc sits just
      // under one, half a metre below the lens.
      discs.push(new THREE.CircleGeometry(POLE_THROW.r, 16).rotateX(PI / 2 + POLE_THROW.tilt).translate(x, y - 0.5, z - 0.2));
    }
  }
  const m = new THREE.MeshStandardMaterial({ name: 'tideway-pole-throw', color: 0, emissive: POLE_LAMP, emissiveIntensity: POLE_THROW.emit, colorWrite: false, depthWrite: false });
  m.userData.noUnify = true;
  level.mesh(m, mergeGeometries(discs), { cast: false });
  if (!level.addMotion || !level.game?.renderer?.scene) return;
  const group = new THREE.Group();
  group.name = 'tideway-pole-specular';
  for (const [x, y, z] of lenses) {
    const l = new THREE.PointLight(POLE_LAMP, POLE_THROW.spec, POLE_THROW.range, 1.7);
    l.position.set(x, y - 0.03, z);
    // Diffuse already baked from the throw discs: the pool adds specular only.
    l.userData.baked = true;
    l.userData.lampRadius = 0.2;
    group.add(l);
  }
  level.addMotion(group, () => {});
}

// The noodle bar's kitchen extract: a louvred stainless terminal on the
// wall over the cornice, breathing steam. The steam is a pair of crossed
// soft cards; two layers of tileable noise scroll up them on the shared
// clock and a mask spreads and fades the plume as it rises.
function steamNoise() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  let seed = 303;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    const u = rnd() * 128, v = rnd() * 128, r = 8 + rnd() * 22, a = 0.15 + rnd() * 0.3;
    for (const ou of [-128, 0, 128]) for (const ov of [-128, 0, 128]) {
      const g = x.createRadialGradient(u + ou, v + ov, 0, u + ou, v + ov, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(u + ou - r, v + ov - r, 2 * r, 2 * r);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function kitchenExtract(level, d, x, y) {
  const z = FRONT, steel = 0xb3b9bc;
  d.box(x, y, z - 0.06, 0.52, 0.34, 0.12, steel, 'stainless', 0.01);
  for (let i = 0; i < 6; i++) d.box(x, y - 0.13 + i * 0.052, z - 0.125, 0.46, 0.012, 0.03, 0x8d9396, 'stainless', 0, 0, 0.6);
  d.box(x, y + 0.19, z - 0.08, 0.58, 0.03, 0.17, steel, 'stainless', 0.006);
  // Grease and soot streaked up the wall from the louvres.
  d.box(x, y + 0.34, z - 0.002, 0.44, 0.3, 0.002, 0x2b2621, 'paint');
  const time = level.mats.constructor.unify?.uTime ?? { value: 0 };
  const m = new THREE.MeshBasicMaterial({ name: 'tideway-steam', map: steamNoise(), color: new THREE.Color(0.11, 0.105, 0.1),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = time;
    sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      {
        vec2 q = vMapUv;
        float a = texture2D(map, vec2(q.x * 0.7 + 0.05 * sin(uTime * 0.4 + q.y * 3.0), q.y * 0.6 - uTime * 0.16)).r;
        float b = texture2D(map, vec2(q.x * 1.1 + 0.31, q.y * 0.9 - uTime * 0.27)).r;
        float width = 0.18 + 0.32 * q.y;
        float mask = (1.0 - smoothstep(width * 0.4, width, abs(q.x - 0.5))) * smoothstep(0.0, 0.06, q.y) * (1.0 - smoothstep(0.35, 1.0, q.y));
        diffuseColor.a *= clamp((a * 1.6 + b) * mask, 0.0, 0.6);
      }`);
  };
  m.customProgramCacheKey = () => 'tideway-steam';
  const plume = [0, PI / 2].map(a => new THREE.PlaneGeometry(1.1, 1.9).translate(0, 0.95, 0).rotateY(a));
  level.mesh(m, mergeGeometries(plume).translate(x, y + 0.12, z - 0.3), { cast: false });
}
// A town bike chained to the yard railings with a D-lock: wheels with
// rims and hubs, a diamond frame, saddle, turned bars and cranks. It leans
// a little against the rail. Visual only.
function lockedBike(d, x, z) {
  const lean = new THREE.Matrix4().makeRotationX(0.06).setPosition(x, FOOT, z);
  const P = (px, py, pz = 0) => new THREE.Vector3(px, py, pz).applyMatrix4(lean);
  const add = (g, c, k) => d.add(g.applyMatrix4(lean), c, k);
  const frame = 0x23424e, black = 0x141516, alloy = 0x9aa0a3;
  const rear = [-0.5, 0.34], front = [0.5, 0.34], bb = [-0.07, 0.28], seat = [-0.2, 0.82], head = [0.36, 0.8], headLow = [0.4, 0.66];
  for (const [ax, ay] of [rear, front]) {
    add(new THREE.TorusGeometry(0.325, 0.018, 6, 28).translate(ax, ay, 0), black, 'rubber');
    add(new THREE.TorusGeometry(0.3, 0.007, 4, 28).translate(ax, ay, 0), alloy, 'metal');
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 8).rotateX(PI / 2).translate(ax, ay, 0), alloy, 'metal');
    for (let k = 0; k < 6; k++) {
      const a = (k * PI) / 3 + (ax > 0 ? 0.3 : 0);
      d.rod(P(ax, ay, 0), P(ax + 0.3 * cos(a), ay + 0.3 * sin(a), 0), 0.0018, alloy, 'metal', 3);
    }
  }
  const tube = (a, b, r = 0.016, oz = 0) => d.rod(P(a[0], a[1], oz), P(b[0], b[1], oz), r, frame, 'enamel', 8);
  tube(bb, seat, 0.017); tube(seat, head, 0.016); tube(bb, headLow, 0.02); tube(headLow, head, 0.02);
  for (const e of sides) { tube(bb, rear, 0.009, e * 0.05); tube(seat, rear, 0.008, e * 0.05); tube(headLow, front, 0.011, e * 0.05); }
  d.rod(P(seat[0], seat[1]), P(-0.24, 0.96), 0.0135, alloy, 'metal', 8);
  add(new THREE.BoxGeometry(0.26, 0.05, 0.13, 2, 1, 2).translate(-0.27, 0.99, 0), black, 'laminate');
  d.rod(P(head[0], head[1]), P(0.34, 0.95), 0.014, alloy, 'metal', 8);
  // Bars turned towards the rail, so the bike lies close along it.
  d.rod(P(0.27, 0.95, -0.18), P(0.41, 0.95, 0.12), 0.011, alloy, 'metal', 8);
  for (const e of sides) {
    const [gx, gz] = e < 0 ? [0.27, -0.18] : [0.41, 0.12];
    d.rod(P(gx, 0.95, gz), P(gx + e * 0.042, 0.95, gz + e * 0.09), 0.016, black, 'rubber', 8);
  }
  // Cranks, chainring and pedals.
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.006, 20).rotateX(PI / 2).translate(bb[0], bb[1], 0.06), alloy, 'metal');
  d.rod(P(bb[0], bb[1], 0.07), P(bb[0] + 0.12, bb[1] - 0.12, 0.07), 0.01, alloy, 'metal', 6);
  d.rod(P(bb[0], bb[1], -0.07), P(bb[0] - 0.12, bb[1] + 0.12, -0.07), 0.01, alloy, 'metal', 6);
  d.rod(P(-0.07, 0.28, 0.06), P(-0.5, 0.34, 0.06), 0.003, 0x3a3c3e, 'metal', 4);
  // The D-lock: its shackle round the seat tube and a railing bar above
  // the dwarf wall, closed by the lock body on the near side.
  const lx = -0.181, ly = 0.74;
  for (const e of sides) d.rod(P(lx + e * 0.03, ly, -0.035), P(lx + e * 0.03, ly, 0.26), 0.007, 0x2b2d2f, 'metal', 6);
  add(new THREE.TorusGeometry(0.03, 0.007, 6, 10, PI).rotateX(PI / 2).translate(lx, ly, 0.26), 0x2b2d2f, 'metal');
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 8).rotateZ(PI / 2).translate(lx, ly, -0.045), 0xc8a032, 'enamel');
}
// Street lighting: full cut-off LED lanterns on wall brackets at first-floor
// level. A wall plate on four bolts, a tube arm with a stay, a shallow cast
// housing and a flat lens facing straight down, so nothing goes upward.
// The lamp bake takes its light from a dim, wide disc under each lens that
// is never drawn: a surface emitter facing down, so the bake throws it as a
// cosine cone onto the footway and road and leaves the floors above dark.
// Its radiance stays under the lamp threshold, so halos and lit rain still
// come from the lens alone.
const LANTERN = kelvin(3500);
const lanternThrow = new WeakMap();
function wallLantern(level, d, x, y) {
  const z0 = FRONT, reach = 0.8, dark = 0x23282b;
  d.box(x, y, z0 - 0.01, 0.16, 0.3, 0.02, dark, 'enamel', 0.006);
  for (const a of sides) for (const b of sides) d.bolt(x + a * 0.05, y + b * 0.11, z0 - 0.02, 0.009, 0x8a8f92, 0, 0, -1);
  const arm = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; arm.push([x, y + 0.05 + 0.09 * sin((t * PI) / 2), z0 - 0.02 - reach * t]); }
  d.pipe(arm, 0.024, dark, 'enamel', 8, 10);
  d.rod([x, y - 0.12, z0 - 0.02], [x, y + 0.1, z0 - 0.02 - reach * 0.6], 0.011, dark, 'enamel', 6);
  const ly = y + 0.1, lz = z0 - 0.02 - reach - 0.24;
  // Seat the housing on its 10 mm bezel, clear of the exposed lens.
  d.box(x, ly + 0.005, lz, 0.3, 0.07, 0.56, dark, 'enamel', 0.03);
  d.box(x, ly + 0.05, lz + 0.04, 0.22, 0.04, 0.36, dark, 'enamel', 0.015);
  d.box(x, ly - 0.035, lz, 0.31, 0.01, 0.57, 0x3a3f43, 'metal', 0.004);
  d.add(new THREE.PlaneGeometry(0.24, 0.48).rotateX(PI / 2).translate(x, ly - 0.041, lz), LANTERN.clone().multiplyScalar(4.5), 'light');
  if (!lanternThrow.has(level)) {
    const m = new THREE.MeshStandardMaterial({ name: 'tideway-lantern-throw', color: 0, emissive: LANTERN, emissiveIntensity: 1.8, colorWrite: false, depthWrite: false });
    m.userData.noUnify = true;
    lanternThrow.set(level, m);
  }
  // Centred out over the footway so none of it reaches behind the facade.
  // The lens (4.99 m) and the disc half a metre below it each sit just
  // under a row of the bake grid (rows every 0.5 m from -1.5, tideway.js
  // lampBake), so the brightest cells are half a metre beneath them and
  // the grid's interpolation does not smear light up the wall.
  level.mesh(lanternThrow.get(level), new THREE.CircleGeometry(1.5, 16).rotateX(PI / 2).translate(x, ly - 0.541, lz - 0.45), { cast: false });
}

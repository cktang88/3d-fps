import * as THREE from 'three';
import { FOG, syncFog } from './glsl.js';
import { rand } from '../../core/MathUtil.js';
import { MAX_INDOOR_VOLUMES as MAXBOX } from '../LevelEnv.js';
import { runNow, runSliced, yieldTask } from '../../core/TaskBudget.js';
import { lampRaySteps, rainLamps, physicsReady } from '../../render/LampHalos.js';
import { rainGlassUniforms } from '../../render/RainGlass.js';
import { bakeActive, bakeUniforms } from '../LampBake.js';
import { G } from '../../core/Physics.js';

// lampRain and drips exist only on night maps with lamps (LampHalos.js).
const PARTICLES = [
  { rain: 500, motes: 150, embers: 20, splashes: 0, lampRain: 400, drips: 120 },
  { rain: 2200, motes: 400, embers: 40, splashes: 250, lampRain: 2000, drips: 360 },
  { rain: 4000, motes: 700, embers: 70, splashes: 450, lampRain: 3200, drips: 560 },
  { rain: 6000, motes: 1000, embers: 90, splashes: 650, lampRain: 4400, drips: 800 },
];

// Seeds for the night-only layers. A private sequence keeps Math.random,
// and so every later random event, the same as on the other maps.
const lcg = (s) => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;

// SwiftShader has a high per-instance cost for these tiny, immutable quads.
// Give it one indexed mesh in the same draw order. Hardware keeps one quad
// and a compact per-instance seed stream. Both paths consume four RNG calls
// per particle, retaining identical weather and subsequent random events.
function weatherQuads(count, centered, expand, rnd = Math.random) {
  const geometry = expand ? new THREE.BufferGeometry() : new THREE.InstancedBufferGeometry();
  const bottom = centered ? -0.5 : 0, top = bottom + 1;
  const quad = [-0.5, bottom, 0, 0.5, bottom, 0, 0.5, top, 0, -0.5, top, 0];
  const face = [0, 1, 2, 0, 2, 3];
  const copies = expand ? count : 1;
  const positions = new Float32Array(copies * 12), indices = new Uint16Array(copies * 6);
  for (let i = 0; i < copies; i++) {
    positions.set(quad, i * 12);
    for (let j = 0; j < 6; j++) indices[i * 6 + j] = i * 4 + face[j];
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  const stride = expand ? 16 : 4, seeds = new Float32Array(count * stride);
  for (let i = 0; i < seeds.length; i += stride) {
    for (let j = 0; j < 4; j++) seeds[i + j] = rnd();
    if (expand) {
      seeds.copyWithin(i + 4, i, i + 4);
      seeds.copyWithin(i + 8, i, i + 8);
    }
  }
  const Seed = expand ? THREE.BufferAttribute : THREE.InstancedBufferAttribute;
  geometry.setAttribute('iSeed', new Seed(seeds, 4));
  return geometry;
}

function setParticleCount(geo, count) {
  if (geo.isInstancedBufferGeometry) geo.instanceCount = count;
  else geo.setDrawRange(0, count * 6);
}

/** Shared GLSL for camera-wrapped particle volumes (rain / motes), with indoor-volume rejection. */
const wrap = ({ inMin, inRect } = {}) => /* glsl */`
  uniform vec3 camPos; uniform vec3 boxSize; uniform float time;
  const int boxCount = ${inMin?.value.length ?? MAXBOX};
  uniform vec3 inMin[boxCount]; uniform vec3 inMax[boxCount]; uniform float inTop;
  ${inRect ? `uniform vec4 inRect[${inRect.value.length}];` : ''}
  vec3 wrapPos(vec3 seedPos, vec3 drift) {
    vec3 lo = camPos - boxSize * 0.5;
    return lo + mod(seedPos * boxSize + drift - lo, boxSize);
  }
  float indoor(vec3 p) {
    if (p.y >= inTop) return 0.0;
    for (int i = 0; i < boxCount; i++) {
      if (all(greaterThan(p, inMin[i])) && all(lessThan(p, inMax[i]))) {
        ${inRect ? `
        // Only refine a hit on an angled roof. Its local axes are perpendicular.
        const int firstRect = boxCount - ${inRect.value.length};
        if (i >= firstRect) {
          vec4 rect = inRect[i - firstRect];
          vec2 d = p.xz - 0.5 * (inMin[i].xz + inMax[i].xz);
          vec2 q = vec2(dot(d, rect.xy), dot(d, vec2(-rect.y, rect.x)));
          if (any(greaterThanEqual(abs(q), rect.zw))) continue;
        }` : ''}
        return 1.0;
      }
    }
    return 0.0;
  }
`;

// Lamp-lit rain (night maps with an emitter list, LampHalos.js): the
// nearest lamps hold a few slots, easing in and out as the camera moves.
// Each lights a drop by power / (1 + d²/4), and most strongly when it
// stands behind the drop. A night photo shows rain mostly there: short
// streaks thick in a lamp's light, splashes in its pool, drips off canopies.
// Rain shows where a lamp lights it (LAMP_RAIN, LAMP_CLOUD, RAIN_GLINT: bright
// in the beams and halos) and next to nothing in the dark (the bake's
// all-round share in bakeLight is small).
const LAMP_SLOTS = 8, LAMP_RAIN = 1.8, LAMP_SPLASH = 0.6, LAMP_CLOUD = 4.0, LAMP_DRIP = 2.0, RAIN_GLINT = 4.0, RAIN_SHOW = 2.5;
const LAMP_GLSL = /* glsl */`
  uniform vec4 lampPos[${LAMP_SLOTS}]; uniform vec3 lampCol[${LAMP_SLOTS}];
  vec3 lampLight(vec3 p, vec3 view, float iso) {
    vec3 lit = vec3(0.0);
    for (int i = 0; i < ${LAMP_SLOTS}; i++) {
      vec3 L = lampPos[i].xyz - p;
      float d2 = dot(L, L);
      float fwd = max(dot(view, L * inversesqrt(max(d2, 1e-4))), 0.0);
      fwd *= fwd;
      lit += lampCol[i] * (lampPos[i].w * (iso + fwd * fwd) / (1.0 + d2 * 0.25));
    }
    return lit;
  }
  // Every lamp, sign and lit window through the lamp bake (LampBake.js). A
  // drop mirrors and bends the light round it, so it shows about the light
  // falling on it over pi: lit under a canopy, all but black against the sky.
  // Light from behind the drop is bent on toward the eye: the bake's L1 band
  // gives where its light comes from, and a drop between the eye and a lamp
  // or a bright sign glints. view: from the eye to the drop.
  #ifdef RAIN_BAKE
    uniform highp sampler3D uBakeA; uniform highp sampler3D uBakeB;
    uniform vec3 uBakeScale; uniform vec3 uBakeOffset; uniform float uBakeGain;
    vec3 bakeLight(vec3 p, vec3 view) {
      vec3 q = p * uBakeScale + uBakeOffset;
      vec3 a = texture(uBakeA, q).rgb, b = texture(uBakeB, q).rgb;
      float l = max(dot(a, vec3(0.2126, 0.7152, 0.0722)), 1e-4), bl = length(b);
      float fwd = bl > 1e-5 ? max(dot(b / bl, view), 0.0) : 0.0;
      return a * (uBakeGain * (0.16 + ${RAIN_GLINT.toFixed(2)} * min(bl / l, 1.0) * fwd * fwd * fwd));
    }
  #else
    vec3 bakeLight(vec3 p, vec3 view) { return vec3(0.0); }
  #endif
`;
const lampUniforms = () => ({
  lampPos: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector4()) },
  lampCol: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Color(0, 0, 0)) },
  // Per slot: radius of the lit drops round the lamp, their top and bottom.
  lampVol: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector4()) },
  // Per slot: the middle of the open sky round the lamp, from the lamp.
  lampOff: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector2()) },
});
const lampRadius = l => THREE.MathUtils.clamp(1.4 + 1.3 * Math.sqrt(l.power), 1.8, 3.6);

/** The rain mask's roof test (indoor() in wrap) on the CPU. */
function covered(mask, x, y, z) {
  if (y >= mask.inTop.value) return false;
  const mins = mask.inMin.value, maxs = mask.inMax.value, rects = mask.inRect?.value ?? [];
  const first = mins.length - rects.length;
  for (let i = 0; i < mins.length; i++) {
    const a = mins[i], b = maxs[i];
    if (!(x > a.x && y > a.y && z > a.z && x < b.x && y < b.y && z < b.z)) continue;
    if (i >= first) {
      const r = rects[i - first], dx = x - (a.x + b.x) / 2, dz = z - (a.z + b.z) / 2;
      if (Math.abs(dx * r.x + dz * r.y) >= r.z || Math.abs(dz * r.x - dx * r.y) >= r.w) continue;
    }
    return true;
  }
  return false;
}

/**
 * How much of a lamp's column of lit rain is under open sky, and the middle
 * of that part. A canopy light lights rain only past the canopy's edge.
 */
function openSky(mask, l) {
  const R = lampRadius(l), ys = [l.pos.y - 0.4, l.pos.y - Math.min(l.drop ?? 8, 9) * 0.5];
  let n = 0, open = 0, x = 0, z = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 12; j++) {
    const r = R * Math.sqrt((i + 0.5) / 6), a = (j + 0.5 * (i & 1)) * Math.PI / 6;
    const ox = r * Math.cos(a), oz = r * Math.sin(a);
    for (const y of ys) {
      n++;
      if (covered(mask, l.pos.x + ox, y, l.pos.z + oz)) continue;
      open++; x += ox; z += oz;
    }
  }
  const k = open ? 1 / open : 0, s = Math.min(1, 0.6 * R / Math.max(Math.hypot(x * k, z * k), 1e-6));
  return { f: open / n, x: x * k * s, z: z * k * s };
}

// Ground under the open sky on a half-metre grid, so splashes land on the
// platform and pavement rather than at y = 0.
// roofAt: the top of whatever stands over a point (roofMap), so no drop
// falls through a roof, a canopy, a tram or a lamp head.
const GROUND_GLSL = /* glsl */`
  uniform sampler2D uGround; uniform vec4 uGroundBox;
  uniform highp sampler2D uRoof; uniform vec4 uRoofBox; uniform vec2 uRoofH;
  float groundAt(vec2 xz) {
    vec2 uv = (xz - uGroundBox.xy) * uGroundBox.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
    return texture2D(uGround, uv).r;
  }
  float roofAt(vec2 xz) {
    vec2 uv = (xz - uRoofBox.xy) * uRoofBox.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return -1e4;
    return uRoofH.x - texture(uRoof, uv).r * uRoofH.y;
  }
`;

/**
 * Rain cover: the height of the highest surface over every 12.5 cm of the
 * lamp bake's box, from one orthographic depth render of the static level
 * looking straight down. Roofs, canopies, the trams, lamp heads and the
 * hall all shelter the air beneath them. Rendered once, after load.
 */
export function roofMap(game, cell = 0.125) {
  const level = game.level, b = level?.lampBake, R = game.renderer, r = R?.renderer;
  if (!b || !r?.isWebGLRenderer || !R.scene) return null;
  const x0 = b.min[0], x1 = b.max[0], z0 = b.min[2], z1 = b.max[2];
  const nx = Math.min(2048, Math.ceil((x1 - x0) / cell)), nz = Math.min(2048, Math.ceil((z1 - z0) / cell));
  const top = b.max[1] + 60, far = top - b.min[1] + 20;
  const target = new THREE.WebGLRenderTarget(nx, nz, { depthBuffer: true, stencilBuffer: false, generateMipmaps: false });
  const depth = target.depthTexture = new THREE.DepthTexture(nx, nz, THREE.FloatType);
  depth.minFilter = depth.magFilter = THREE.NearestFilter;
  // Looking down with -z up the image: x runs along u, z back down v.
  const cam = new THREE.OrthographicCamera(-(x1 - x0) / 2, (x1 - x0) / 2, (z1 - z0) / 2, -(z1 - z0) / 2, 0, far);
  cam.up.set(0, 0, -1);
  cam.position.set((x0 + x1) / 2, top, (z0 + z1) / 2);
  cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
  cam.updateMatrixWorld(true);
  const scene = R.scene, keep = new Set([level.group, ...(level.motions ?? []).map(m => m.root)]);
  const hidden = [];
  const hide = (o) => { if (o.visible) { o.visible = false; hidden.push(o); } };
  // The override writes depth even for invisible lamp emitters. Keep the
  // physical shade and the glass canopy, but let rain through light volumes.
  const noCover = m => m.visible === false || m.blending === THREE.AdditiveBlending ||
    (m.colorWrite === false && m.depthWrite === false);
  const pvsOn = game.pvs?.enabled;
  const over = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  const prev = { target: r.getRenderTarget(), override: scene.overrideMaterial, autoClear: r.autoClear, bg: scene.background, fog: scene.fog };
  try {
    // Disabling the PVS makes every static chunk visible. Filter after it.
    if (pvsOn) game.pvs.disable();
    for (const o of scene.children) if (!keep.has(o) && !o.isLight) hide(o);
    for (const root of keep) root.traverse(o => {
      const m = o.material;
      if (m && (Array.isArray(m) ? m.every(noCover) : noCover(m))) hide(o);
    });
    scene.overrideMaterial = over; scene.background = null; scene.fog = null;
    r.autoClear = true;
    r.setRenderTarget(target);
    r.clear(true, true, true);
    r.render(scene, cam);
  } finally {
    r.setRenderTarget(prev.target);
    scene.overrideMaterial = prev.override; scene.background = prev.bg; scene.fog = prev.fog;
    r.autoClear = prev.autoClear;
    for (const o of hidden) o.visible = true;
    if (pvsOn) game.pvs.enable();
    over.dispose();
  }
  return {
    target,
    uRoof: { value: depth },
    // uv = ((x - x0) / W, (z1 - z) / D): the image's bottom row is z1.
    uRoofBox: { value: new THREE.Vector4(x0, z1, 1 / (x1 - x0), -1 / (z1 - z0)) },
    uRoofH: { value: new THREE.Vector2(top, far) },
  };
}
const SOLID = G.WORLD | G.GLASS;
const DOWN = new THREE.Vector3(0, -1, 0);
/** First solid surface below y within reach, past invisible clip barriers. */
function dropTo(physics, x, y, z, reach) {
  const o = new THREE.Vector3(x, y, z);
  for (let i = 0; i < 4; i++) {
    const h = physics.raycast(o, DOWN, reach - (y - o.y), SOLID);
    if (!h) return null;
    if (!h.data?.clip) return y - h.point.y;
    o.y = h.point.y - 0.02;
  }
  return null;
}
export function groundMap(level, physics) {
  return runNow(groundSteps(level, physics));
}

function* groundSteps(level, physics) {
  const b = level?.lampBake, cell = 0.5;
  if (!b || !physics) return null;
  const nx = Math.ceil((b.max[0] - b.min[0]) / cell) + 1, nz = Math.ceil((b.max[2] - b.min[2]) / cell) + 1;
  const data = new Float32Array(nx * nz), top = b.max[1];
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    if (i === 0) yield;
    const fall = dropTo(physics, b.min[0] + i * cell, top, b.min[2] + k * cell, top - b.min[1]);
    // No ground, or the sea far below the quay: no splash there.
    data[i + nx * k] = fall === null || top - fall < -0.5 ? -100 : top - fall;
  }
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RedFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return {
    uGround: { value: tex },
    uGroundBox: { value: new THREE.Vector4(b.min[0] - cell / 2, b.min[2] - cell / 2, 1 / (nx * cell), 1 / (nz * cell)) },
  };
}

/**
 * Drip points along canopy edges: the level's own drip lines
 * ([x0, z0, x1, z1, y]) plus the edges of its low rain shelters. A point
 * counts only where a drop falls clear to the ground.
 */
export function dripPoints(level, physics, max, rnd) {
  return runNow(dripSteps(level, physics, max, rnd));
}

function* dripSteps(level, physics, max, rnd) {
  if (!physics || !max) return [];
  const lines = [...(level.dripLines ?? [])];
  for (const b of level.rainShelters ?? []) {
    // High roofs have gutters; canopies over walkways drip off their edges.
    if (b.max.y > 4.6 || b.max.y < 2) continue;
    const y = b.max.y - 0.15, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const r = b.footprint;
    const c = r
      ? [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [cx + r.x * r.z * i - r.y * r.w * j, cz + r.y * r.z * i + r.x * r.w * j])
      : [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]];
    for (let i = 0; i < 4; i++) lines.push([...c[i], ...c[(i + 1) % 4], y]);
  }
  const total = lines.reduce((s, [x0, z0, x1, z1]) => s + Math.hypot(x1 - x0, z1 - z0), 0);
  const step = Math.max(0.1, total / max);
  const roofs = [...(level.indoorVolumes ?? []), ...(level.rainShelters ?? [])];
  const pts = [], q = new THREE.Vector3();
  for (const [x0, z0, x1, z1, y] of lines) {
    yield;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.2) continue;
    // Outward from the canopy: away from the middle of its own shelter.
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    for (let s = step * rnd(); s < len; s += step * (0.6 + 0.8 * rnd())) {
      const x = x0 + ux * s, z = z0 + uz * s;
      for (const side of [1, -1]) {
        const px = x - uz * side * 0.05, pz = z + ux * side * 0.05;
        q.set(px, y - 0.3, pz);
        if (roofs.some(bx => !bx.footprint && bx.containsPoint(q))) continue;
        const fall = dropTo(physics, px, y, pz, 12);
        if (fall === null || fall < 0.8) continue;
        pts.push([px, y, pz, fall]);
        break;
      }
      if (pts.length >= max) return pts;
    }
  }
  return pts;
}

function boxUniforms(level, shelters = []) {
  const mins = [], maxs = [], rects = [];
  const vols = level?.indoorVolumes ?? [];
  // Angled roofs form the tail indexed by inRect.
  const roofs = shelters.filter(b => !b.footprint).concat(shelters.filter(b => b.footprint));
  const pad = 0.35;
  let top = 0;
  for (let i = 0; i < MAXBOX + roofs.length; i++) {
    const b = i < MAXBOX ? vols[i] : roofs[i - MAXBOX];
    // Pad in local space, then expand the broad-phase box by that rotated margin.
    const r = b?.footprint;
    const horizontal = r ? pad * (Math.abs(r.x) + Math.abs(r.y)) : pad;
    const margin = new THREE.Vector3(horizontal, pad, horizontal);
    mins.push(b ? b.min.clone().sub(margin) : new THREE.Vector3(1e6, 1e6, 1e6));
    maxs.push(b ? b.max.clone().add(margin) : new THREE.Vector3(1e6 + 1, 1e6 + 1, 1e6 + 1));
    if (b) top = Math.max(top, b.max.y + pad);
    if (r) rects.push(new THREE.Vector4(r.x, r.y, r.z + pad, r.w + pad));
  }
  const mask = { inMin: { value: mins }, inMax: { value: maxs }, inTop: { value: top } };
  if (rects.length) mask.inRect = { value: rects };
  return mask;
}

/**
 * Storm weather: sun-shower drizzle streaks that glint when backlit, wind-blown ash/dust motes that
 * sparkle in the low sun, drifting embers, and lightning (bolt + cloud flash + light + thunder).
 */
export class Weather {
  constructor(amb) {
    this.amb = amb;
    this.game = amb.game;
    this.scene = amb.scene;
    this.time = 0;
    this.windDrift = new THREE.Vector3();
    this.rainAmount = 0.6;
    this._rainTarget = 0.6;
    this._rainT = rand(20, 40);
    this.rainMask = boxUniforms(this.game.level, this.game.level?.rainShelters);
    // Allocate the largest preset once. Changing the draw counts preserves
    // particles already in motion and avoids reallocating their buffers.
    this._expand = this.game.renderer?.gpuInfo?.software === true;
    const level = this.game.level;
    this.lamps = level?.lamps?.length ? rainLamps(level, this.game.physics) : null;
    this._lampT = 0;
    this._lampAt = new THREE.Vector3(1e9, 0, 0);
    if (this.lamps) {
      this.lampU = lampUniforms();
      this.lampDefines = { LAMPS: 1 };
      if (bakeActive()) { Object.assign(this.lampU, bakeUniforms); this.lampDefines.RAIN_BAKE = 1; }
      this.slots = Array.from({ length: LAMP_SLOTS }, () => ({ lamp: null, fade: 0 }));
      this._want = [];
      // The ground under the rain and the drip points need rays, which see
      // nothing before the first physics step. Prepare both on the loader.
      this.groundU = {
        uGround: { value: new THREE.DataTexture(new Float32Array([0]), 1, 1, THREE.RedFormat, THREE.FloatType) },
        uGroundBox: { value: new THREE.Vector4(-1e5, -1e5, 5e-6, 5e-6) },
        // Until roofMap has run: nothing overhead.
        uRoof: { value: new THREE.DataTexture(new Float32Array([1]), 1, 1, THREE.RedFormat, THREE.FloatType) },
        uRoofBox: { value: new THREE.Vector4(-1e5, -1e5, 5e-6, 5e-6) },
        uRoofH: { value: new THREE.Vector2(-1e4, 0) },
      };
      this.groundU.uGround.value.needsUpdate = true;
      this.groundU.uRoof.value.needsUpdate = true;
      this.pxAngle = { value: 0.002 };
      this._rayed = false;
    }
    const max = PARTICLES.at(-1);
    this._buildRain(max.rain);
    this._buildMotes(max.motes, max.embers);
    this._buildSplashes(max.splashes);
    if (this.lamps) {
      this._buildLampRain(max.lampRain, lcg(0x7d1e));
      this._buildDrips(max.drips);
    }
    this._syncQuality();
    this._buildLightning();
    this.nextStrike = rand(9, 16);
  }

  setPrecipitation(wet) {
    this.dry = !wet;
    this.rain.visible = wet;
    this.splashes.visible = wet && PARTICLES[this.quality].splashes > 0;
    if (this.lampRain) this.lampRain.visible = this.drips.visible = wet;
    this.rainAmount = this._rainTarget = wet ? 0.65 : 0;
    if (!wet) {
      this.flash.pulses.length = 0;
      this.bolt.visible = false;
      this.lDir.intensity = this.lHemi.intensity = this.flashLevel = 0;
    }
  }

  _syncQuality() {
    const q = THREE.MathUtils.clamp((this.game.settings?.quality ?? this.amb.quality ?? 2) | 0, 0, PARTICLES.length - 1);
    if (q === this.quality) return;
    this.quality = q;
    const counts = PARTICLES[q];
    setParticleCount(this.rain.geometry, counts.rain);
    setParticleCount(this.motes.geometry, counts.motes);
    setParticleCount(this.embers.geometry, counts.embers);
    setParticleCount(this.splashes.geometry, counts.splashes);
    this.splashes.visible = !this.dry && counts.splashes > 0;
    if (this.lampRain) {
      setParticleCount(this.lampRain.geometry, counts.lampRain);
      setParticleCount(this.drips.geometry, Math.min(counts.drips, this.dripCount));
    }
  }

  _buildRain(count) {
    const geo = weatherQuads(count, false, this._expand);
    // Finer drizzle in the backlit Depot yard. Preserve the particle
    // count and seed sequence across levels and graphics presets.
    const depot = this.game.level?.isDepot;
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: {
        // Night: a smaller box set ahead of the eye (update), so the drops
        // gather where lamps can show them.
        camPos: { value: new THREE.Vector3() }, boxSize: { value: this.lamps ? new THREE.Vector3(28, 18, 28) : new THREE.Vector3(40, 26, 40) }, time: { value: 0 },
        ...this.rainMask,
        windDrift: { value: this.windDrift },
        vel: { value: new THREE.Vector3(1.5, -9, 0.6) }, amount: { value: 0.6 }, len: { value: depot ? 0.53 : 1.0 }, width: { value: depot ? 0.013 : 0.028 },
        lightCol: { value: new THREE.Color(0.6, 0.6, 0.6) }, sunCol: { value: new THREE.Color(1, 0.8, 0.5) }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
        flash: { value: 0 },
        fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogScale: { value: 1 },
        ...(this.lamps ? { ...this.lampU, ...this.groundU, pxAngle: this.pxAngle } : {}),
      },
      defines: this.lamps ? this.lampDefines : {},
      vertexShader: /* glsl */`
        attribute vec4 iSeed;
        uniform vec3 vel; uniform vec3 windDrift; uniform float amount; uniform float len; uniform float width;
        ${wrap(this.rainMask)}
        ${this.lamps ? LAMP_GLSL + GROUND_GLSL + 'varying vec3 vLit; varying float vEnergy; uniform float pxAngle;' : ''}
        varying vec2 vUv; varying float vA; varying float vDepth; varying vec3 vDir;
        void main() {
          if (iSeed.w > amount) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          float sp = 0.8 + 0.4 * iSeed.w;
          vec3 drift = vec3(windDrift.x * 0.8, vel.y * time, windDrift.z * 0.8);
          vec3 p = wrapPos(iSeed.xyz, drift * sp);
          float d = distance(p, cameraPosition);
          float radius = length((p - camPos).xz);
          if (p.y < 0.0 || d <= 0.8 || radius >= boxSize.x * 0.5 || indoor(p) > 0.5) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          #ifdef LAMPS
          // Under a roof, a canopy or a tram no rain falls. Within a pace of
          // the lens a drop is a blur, not a streak: none drawn there.
          if (p.y < roofAt(p.xz) - 0.05 || d < 1.5) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          #endif
          vec3 axis = normalize(vel);
          vec3 toCam = (cameraPosition - p) / max(d, 1e-5);
          // Local Y points opposite the fall direction. Keep the front
          // face toward the eye, with a finite edge-on projection.
          vec3 side = cross(toCam, axis);
          side /= max(length(side), 1e-5);
          #ifdef LAMPS
          // Night: a 1/30 s exposure draws a drop as a streak a few
          // millimetres wide and about 30 cm long. It is never drawn thinner
          // than a pixel; a widened streak keeps its energy, so far rain thins
          // to a fine haze. RAIN_SHOW lifts it over what a film would hold,
          // so rain still reads at game resolution.
          float size = fract(iSeed.w * 37.17 + iSeed.x * 3.1);
          float px = d * pxAngle;
          float w0 = 0.003 + 0.003 * size, l0 = (0.2 + 0.32 * size) * sp;
          // Gusts turn each drop a little, so the streaks never run as one
          // ruled hatch.
          axis = normalize(axis + vec3(iSeed.y - 0.5, 0.0, iSeed.x - 0.5) * 0.16);
          side = cross(toCam, axis);
          side /= max(length(side), 1e-5);
          // Close to the lens a streak is a short dash of 15-25 pixels, not a
          // scratch across the frame: a near drop crosses the shutter in
          // fewer pixels' worth of its fall than its length would draw.
          float w = max(w0, px), trail = clamp(l0, px * 2.5, px * mix(15.0, 25.0, size));
          vEnergy = w0 / w * min(1.0, l0 / trail) * (0.4 + 1.2 * size * size) * ${RAIN_SHOW.toFixed(2)};
          // Seen end-on, looking up into the rain, a streak would become a
          // radial dash: let it go.
          vEnergy *= 1.0 - smoothstep(0.55, 0.9, abs(dot(axis, toCam)));
          #else
          float w = width * (1.0 + d * 0.06);
          // Shorten the exposure close to the lens and taper the trailing end.
          float trail = len * sp * mix(0.24, 0.73, smoothstep(1.0, 11.0, d));
          #endif
          vec3 wp = p - axis * position.y * trail + side * position.x * w * (1.0 - 0.36 * position.y);
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mv;
          vUv = vec2(position.x + 0.5, position.y);
          vDepth = -mv.z;
          #ifdef LAMPS
          vA = smoothstep(1.5, 3.0, d) * (1.0 - smoothstep(boxSize.x * 0.38, boxSize.x * 0.5, radius));
          #else
          vA = smoothstep(0.8, 2.5, d) * (1.0 - smoothstep(boxSize.x * 0.32, boxSize.x * 0.5, radius));
          #endif
          vDir = -toCam;
          #ifdef LAMPS
          vLit = lampLight(p, -toCam, 0.1) * ${LAMP_RAIN.toFixed(2)} + bakeLight(p, -toCam);
          #endif
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 lightCol; uniform vec3 sunCol; uniform vec3 sunDir; uniform float flash;
        ${FOG}
        varying vec2 vUv; varying float vA; varying float vDepth; varying vec3 vDir;
        #ifdef LAMPS
        varying vec3 vLit; varying float vEnergy;
        #endif
        void main() {
          float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
          float a = across * along * vA * 0.6;
          #ifdef LAMPS
          // Night: unlit drops are all but invisible against the dark; the
          // lamps and lightning show them.
          vec3 col = min(vec3(0.004, 0.0037, 0.0034) + vLit + vec3(0.8, 0.85, 1.0) * flash * 2.0, vec3(64.0));
          a *= vEnergy * (1.0 - a_fog(vDepth) * 0.6);
          // A streak is a faint trace (a third at most) of the light the
          // drop catches: next to nothing against the dark, bright only by
          // the lamps and lit windows that light it.
          a = min(a, 0.35);
          if (!(a * max(col.r, max(col.g, col.b)) >= 0.0002)) discard;
          gl_FragColor = vec4(col, a);
          #else
          float glint = pow(max(dot(vDir, sunDir), 0.0), 5.0);
          vec3 col = lightCol * 0.8 + sunCol * glint * 1.18 + vec3(0.8, 0.85, 1.0) * flash * 2.0;
          a *= 0.48 + glint * 0.57 + flash * 0.76;
          a *= 1.0 - a_fog(vDepth) * 0.6;
          // Glints and lightning can combine to push alpha above one.
          a = min(a, 0.31);
          if (a < 0.003) discard;
          gl_FragColor = vec4(col, a);
          #endif
        }`,
      transparent: true, depthWrite: false,
      // Lit drops add light; they never darken what is behind them.
      blending: this.lamps ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.rain = new THREE.Mesh(geo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 14;
    this.scene.add(this.rain);
  }

  _buildMotes(count, emberCount) {
    const mk = (n, additive) => {
      const geo = weatherQuads(n, true, this._expand);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          camPos: { value: new THREE.Vector3() }, boxSize: { value: new THREE.Vector3(26, 14, 26) }, time: { value: 0 },
          ...boxUniforms(this.game.level),
          windDrift: { value: this.windDrift }, lightCol: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
          sunDir: { value: new THREE.Vector3(0, 1, 0) },
          fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogScale: { value: 1 },
        },
        vertexShader: /* glsl */`
          attribute vec4 iSeed;
          uniform vec3 windDrift;
          ${wrap()}
          varying vec2 vUv; varying float vA; varying float vDepth; varying vec3 vDir; varying float vSeed;
          void main() {
            float s = iSeed.w;
            ${additive
              ? 'vec3 drift = windDrift * (0.6 + 0.5 * s) + vec3(0.0, time * (0.15 + 0.3 * s), 0.0);'
              : 'vec3 drift = windDrift * (0.7 + 0.6 * s) + vec3(0.0, -time * (0.1 + 0.25 * s), 0.0);'}
            float ph = s * 60.0;
            drift += vec3(sin(time * 0.9 + ph), sin(time * 1.3 + ph * 1.7) * 0.6, cos(time * 0.7 + ph)) * (0.3 + 0.4 * s);
            vec3 p = wrapPos(iSeed.xyz, drift);
            float d = distance(p, cameraPosition);
            float radius = length((p - camPos).xz);
            if (p.y < 0.05 || radius >= boxSize.x * 0.5 || d <= ${additive ? '2.5' : '1.0'} || indoor(p) > 0.5) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              return;
            }
            float size = ${additive ? '0.022 + 0.02 * s' : '0.012 + 0.022 * s'};
            vec4 mv = viewMatrix * vec4(p, 1.0);
            float c = cos(time * (1.0 + s * 3.0) + ph), sn = sin(time * (1.0 + s * 3.0) + ph);
            mv.xy += mat2(c, sn, -sn, c) * position.xy * vec2(size, size * ${additive ? '1.0' : '0.55'}) * (1.0 + d * 0.025);
            gl_Position = projectionMatrix * mv;
            vUv = position.xy + 0.5; vDepth = -mv.z; vDir = normalize(p - cameraPosition); vSeed = s;
            vA = smoothstep(${additive ? '2.5, 5.0' : '1.0, 2.5'}, d) * (1.0 - smoothstep(boxSize.x * 0.3, boxSize.x * 0.5, radius));
          }`,
        fragmentShader: /* glsl */`
          uniform vec3 lightCol; uniform vec3 sunCol; uniform vec3 sunDir; uniform float time;
          ${FOG}
          varying vec2 vUv; varying float vA; varying float vDepth; varying vec3 vDir; varying float vSeed;
          void main() {
            float r = length(vUv - 0.5) * 2.0;
            float m = 1.0 - smoothstep(0.3, 1.0, r);
            ${additive
              ? `float flick = 0.55 + 0.45 * sin(time * (6.0 + vSeed * 9.0) + vSeed * 40.0);
                 vec3 col = vec3(4.0, 1.4, 0.3) * flick; float a = m * vA * 0.9;`
              : `float scat = pow(max(dot(vDir, sunDir), 0.0), 8.0);
                 vec3 col = lightCol * 0.9 + sunCol * scat * 3.0; float a = m * vA * (0.22 + scat * 0.8);`}
            a *= 1.0 - a_fog(vDepth);
            if (a < 0.003) discard;
            gl_FragColor = vec4(col, a);
          }`,
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 13;
      this.scene.add(mesh);
      return mesh;
    };
    this.motes = mk(count, false);
    this.embers = mk(emberCount, true);
    this.moteMat = this.motes.material;
    this.emberMat = this.embers.material;
  }

  /** Rain splashes: tiny crowns popping on the ground around the player (GPU-cycled, no CPU cost). */
  _buildSplashes(count) {
    const geo = weatherQuads(count, false, this._expand);
    this.splashMat = new THREE.ShaderMaterial({
      uniforms: {
        camPos: { value: new THREE.Vector3() }, boxSize: { value: new THREE.Vector3(18, 1, 18) }, time: { value: 0 },
        ...this.rainMask, amount: { value: 0.6 },
        lightCol: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
        fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogScale: { value: 1 },
        ...(this.lamps ? { ...this.lampU, ...this.groundU } : {}),
      },
      defines: this.lamps ? this.lampDefines : {},
      vertexShader: /* glsl */`
        attribute vec4 iSeed;
        uniform float amount;
        ${wrap(this.rainMask)}
        ${this.lamps ? LAMP_GLSL + GROUND_GLSL + 'varying vec3 vLit;' : ''}
        varying vec2 vUv; varying float vA; varying float vPh; varying float vDepth;
        float h1(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          float rate = 1.6 + iSeed.w;
          float cyc = time * rate + iSeed.z * 10.0;
          float ph = fract(cyc), id = floor(cyc);
          if (iSeed.w > amount || ph > 0.35) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vec2 r = vec2(h1(id * 12.9 + iSeed.x * 78.2), h1(id * 4.1 + iSeed.y * 37.7));
          vec3 lo = camPos - boxSize * 0.5;
          vec3 p = vec3(lo.x + r.x * boxSize.x, 0.025, lo.z + r.y * boxSize.z);
          #ifdef LAMPS
          // Fixed in the world while it lives, however the box moves.
          p.xz = lo.xz + mod(r * boxSize.xz - lo.xz, boxSize.xz);
          p.y += groundAt(p.xz);
          // Nothing splashes under cover.
          if (roofAt(p.xz) > p.y + 0.3) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          #endif
          vec3 toCam = cameraPosition - p; toCam.y = 0.0;
          #ifdef LAMPS
          float radius = length((p - camPos).xz);
          #else
          float radius = length(toCam);
          #endif
          if (radius >= 9.0 || indoor(p + vec3(0.0, 0.5, 0.0)) > 0.5) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-5));
          float s = 0.05 + 0.07 * ph;
          vec3 wp = p + right * position.x * s * 1.6 + vec3(0.0, position.y * s * (1.0 - ph) * 1.4, 0.0);
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mv;
          vUv = vec2(position.x + 0.5, position.y); vPh = ph / 0.35; vDepth = -mv.z;
          vA = 1.0 - smoothstep(5.0, 9.0, radius);
          #ifdef LAMPS
          vLit = lampLight(p + vec3(0.0, 0.05, 0.0), vec3(0.0), 0.5) * ${LAMP_SPLASH.toFixed(2)} + bakeLight(p + vec3(0.0, 0.05, 0.0), normalize(p - cameraPosition));
          #endif
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 lightCol; uniform vec3 sunCol;
        ${FOG}
        varying vec2 vUv; varying float vA; varying float vPh; varying float vDepth;
        #ifdef LAMPS
        varying vec3 vLit;
        #endif
        void main() {
          // Crown: two droplet arcs rising from a central point, fading as it ends.
          float x = vUv.x * 2.0 - 1.0, y = vUv.y;
          float crown = 1.0 - smoothstep(0.0, 0.35, abs(abs(x) - (0.25 + 0.5 * vPh) * (1.0 - y * 0.4)) * 4.0 + y * 0.6);
          float a = crown * vA * (1.0 - vPh) * 0.55;
          if (a < 0.003) discard;
          vec3 col = lightCol * 1.2 + sunCol * 0.4;
          #ifdef LAMPS
          // Night: a splash shows where a lamp lights it.
          col = min(col * 0.2 + vLit, vec3(64.0));
          #endif
          gl_FragColor = vec4(col, a * (1.0 - a_fog(vDepth)));
        }`,
      transparent: true, depthWrite: false,
    });
    const m = new THREE.Mesh(geo, this.splashMat);
    m.frustumCulled = false; m.renderOrder = 13;
    this.splashes = m;
    this.scene.add(m);
  }

  /**
   * Night: the drops a lamp lights. Each lamp slot owns an equal share,
   * falling through a column round the lamp, so the streaks crowd into its
   * light; a fifth of them splash in its pool instead.
   */
  _buildLampRain(count, rnd) {
    const geo = weatherQuads(count, false, this._expand, rnd);
    this.lampRainMat = new THREE.ShaderMaterial({
      uniforms: {
        camPos: { value: new THREE.Vector3() }, boxSize: { value: new THREE.Vector3(1, 1, 1) }, time: { value: 0 },
        ...this.rainMask, ...this.lampU, ...this.groundU, pxAngle: this.pxAngle,
        vel: this.rainMat.uniforms.vel, amount: { value: 0.6 },
        fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogScale: { value: 1 },
      },
      vertexShader: /* glsl */`
        attribute vec4 iSeed;
        uniform vec3 vel; uniform float amount; uniform float pxAngle;
        uniform vec4 lampVol[${LAMP_SLOTS}]; uniform vec2 lampOff[${LAMP_SLOTS}];
        ${wrap(this.rainMask)}
        ${LAMP_GLSL}
        ${GROUND_GLSL}
        varying vec2 vUv; varying vec3 vCol; varying float vDepth; varying float vSplash;
        float h1(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vCol = vec3(0.0); vUv = vec2(0.0); vDepth = 0.0; vSplash = 0.0;
          float fs = iSeed.x * ${LAMP_SLOTS}.0;
          int slot = int(min(fs, ${LAMP_SLOTS - 1}.0));
          vec4 L = lampPos[slot], V = lampVol[slot];
          // The column stands over the open part round the lamp.
          vec2 C = L.xz + lampOff[slot];
          if (!(L.w > 0.0) || iSeed.w > amount) return;
          float size = fract(iSeed.w * 37.17 + iSeed.y * 5.3);
          bool splash = fract(iSeed.w * 91.31 + iSeed.z * 7.7) < 0.2;
          float R = V.x, top = V.y, H = max(V.y - V.z, 0.5);
          vec3 axis = normalize(vel), p;
          float edge;
          if (!splash) {
            // Uniform over a disc round the lamp, blown along by the wind.
            float sp = 0.85 + 0.3 * size;
            float fallen = mod(iSeed.z * H + 9.0 * sp * time, H);
            vec2 o = sqrt(fract(fs)) * R * vec2(cos(iSeed.y * 6.2832), sin(iSeed.y * 6.2832));
            p = vec3(C.x + o.x, top - fallen, C.y + o.y);
            p.xz += axis.xz / max(-axis.y, 0.3) * (fallen - H * 0.5);
            edge = (1.0 - smoothstep(0.55, 1.0, length(o) / R)) * smoothstep(0.0, 0.6, fallen);
          } else {
            float rate = 1.8 + size;
            float cyc = time * rate + iSeed.z * 10.0;
            float ph = fract(cyc), id = floor(cyc);
            if (ph > 0.35) return;
            vec2 r = vec2(h1(id * 12.9 + iSeed.x * 78.2), h1(id * 4.1 + iSeed.y * 37.7));
            vec2 o = sqrt(r.x) * R * 0.8 * vec2(cos(r.y * 6.2832), sin(r.y * 6.2832));
            p = vec3(C.x + o.x, 0.0, C.y + o.y);
            p.y = groundAt(p.xz) + 0.01;
            if (roofAt(p.xz) > p.y + 0.3) return;
            edge = 1.0 - smoothstep(0.5, 0.8, length(o) / R);
            vSplash = 1.0 + ph / 0.35;
          }
          if (p.y < groundAt(p.xz) - 0.02 || indoor(p + vec3(0.0, splash ? 0.4 : 0.0, 0.0)) > 0.5) return;
          if (!splash && p.y < roofAt(p.xz) - 0.05) return;
          float d = distance(p, cameraPosition);
          if (d < 1.5) return;
          vec3 view = (p - cameraPosition) / d;
          // Its own lamp: strongest when the lamp stands behind the drop
          // (forward scatter), and mostly under the lamp head.
          vec3 toL = L.xyz - p;
          float d2 = dot(toL, toL);
          vec3 ldir = toL * inversesqrt(max(d2, 1e-4));
          float fwd = max(dot(view, ldir), 0.0);
          fwd *= fwd; fwd *= fwd;
          float under = mix(0.3, 1.0, smoothstep(-0.3, 0.35, ldir.y));
          vec3 lit = lampCol[slot] * (L.w * ${LAMP_CLOUD.toFixed(2)} * (0.25 + (splash ? 0.4 : 1.6 * fwd)) * under / (1.0 + d2 / (R * R * 0.16)));
          float px = d * pxAngle, energy;
          vec3 wp;
          if (!splash) {
            // A 1/30 s exposure: a streak a few millimetres wide, at least a
            // pixel; a widened one keeps its energy. Lifted as the camera rain.
            vec3 side = cross(-view, axis);
            side /= max(length(side), 1e-5);
            float w0 = 0.003 + 0.003 * size, l0 = 0.2 + 0.32 * size;
            // As the camera rain: never longer than 15-25 pixels.
            float w = max(w0, px), len = clamp(l0, px * 2.5, px * mix(15.0, 25.0, size));
            energy = w0 / w * min(1.0, l0 / len) * (0.4 + 1.2 * size * size) * ${RAIN_SHOW.toFixed(2)};
            energy *= 1.0 - smoothstep(0.55, 0.9, abs(dot(axis, view)));
            wp = p - axis * position.y * len + side * position.x * w * (1.0 - 0.36 * position.y);
          } else {
            vec3 right = normalize(vec3(-view.z, 0.0, view.x) + vec3(1e-5));
            float ph = vSplash - 1.0, s = 0.04 + 0.06 * ph;
            float S = max(s, px * 2.0);
            energy = s / S * 0.5;
            wp = p + right * position.x * S * 1.6 + vec3(0.0, position.y * S * (1.0 - ph) * 1.4, 0.0);
          }
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mv;
          vUv = vec2(position.x + 0.5, position.y);
          vDepth = -mv.z;
          vCol = min(lit * energy * edge * smoothstep(1.5, 3.0, d), vec3(64.0));
        }`,
      fragmentShader: /* glsl */`
        ${FOG}
        varying vec2 vUv; varying vec3 vCol; varying float vDepth; varying float vSplash;
        void main() {
          float a;
          if (vSplash > 0.5) {
            float ph = vSplash - 1.0, x = vUv.x * 2.0 - 1.0, y = vUv.y;
            a = (1.0 - smoothstep(0.0, 0.35, abs(abs(x) - (0.25 + 0.5 * ph) * (1.0 - y * 0.4)) * 4.0 + y * 0.6)) * (1.0 - ph);
          } else {
            float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
            a = across * smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
          }
          vec3 col = vCol * a * (1.0 - a_fog(vDepth));
          // Never let a NaN through: the bloom chain spreads one into a black box.
          if (!(max(col.r, max(col.g, col.b)) >= 0.0002)) discard;
          gl_FragColor = vec4(col, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.lampRain = new THREE.Mesh(geo, this.lampRainMat);
    this.lampRain.frustumCulled = false;
    this.lampRain.renderOrder = 14;
    this.scene.add(this.lampRain);
  }

  /**
   * Night: drops falling off canopy edges, the surest sign of rain. Each
   * drip point lets a drop go every second or two; it falls under gravity,
   * drawn as its 1/30 s streak, and splashes where it lands.
   */
  _buildDrips(capacity) {
    this.dripCount = 0;
    const geo = weatherQuads(capacity, false, this._expand, () => 0);
    this.dripMat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 }, amount: { value: 0.6 }, ...this.lampU, pxAngle: this.pxAngle,
        fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogScale: { value: 1 },
      },
      vertexShader: /* glsl */`
        attribute vec4 iSeed;   // drip point x, y, z and the fall to the ground
        uniform float time; uniform float amount; uniform float pxAngle;
        ${LAMP_GLSL}
        varying vec2 vUv; varying vec3 vCol; varying float vDepth; varying float vSplash; varying vec3 vStr;
        void main() {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vCol = vec3(0.0); vUv = vec2(0.0); vDepth = 0.0; vSplash = 0.0; vStr = vec3(0.0);
          float h = fract(sin(dot(iSeed.xz, vec2(12.9898, 78.233))) * 43758.5453);
          float h2 = fract(h * 91.7);
          // Heavier rain feeds more of the edge.
          if (h2 > 0.25 + amount) return;
          float H = iSeed.w, tf = sqrt(2.0 * H / 9.81);
          float period = tf + 0.35 + 1.5 * h;
          float tc = mod(time + h * 17.0, period);
          vec3 p = iSeed.xyz;
          float energy;
          vec3 wp;
          float d;
          if (fract(h * 53.31 + 0.27) < 0.16 * amount) {
            // Where the edge gathers water it runs off as a steady strand:
            // a drop every few hundredths of a second, drawn whole from the
            // lip to the ground; the fragment shader places the drops.
            vec3 top = p;
            // Close by, a strand drawn whole from lip to ground is a hair on
            // the lens: none within two metres, faint out to four.
            float near = length(cameraPosition.xz - top.xz);
            if (near < 2.0) return;
            vec3 toCam = normalize(cameraPosition - top + vec3(0.0, H * 0.5, 0.0));
            vec3 side = cross(toCam, vec3(0.0, -1.0, 0.0));
            side /= max(length(side), 1e-5);
            float fall = (1.0 - position.y) * (H - 0.01);
            p.y -= fall;
            d = max(distance(p, cameraPosition), 0.61);
            float w0 = 0.005, w = max(w0, d * pxAngle);
            energy = w0 / w * 1.6 * (1.0 - smoothstep(0.55, 0.9, abs(toCam.y))) * smoothstep(2.0, 4.0, near);
            float gap = 0.08 + 0.12 * h2;
            vStr = vec3(fall, mod(time + h * 17.0, gap * 512.0) / gap, gap);
            wp = p + side * position.x * w;
          } else if (tc < tf) {
            p.y -= 4.905 * tc * tc;
            d = distance(p, cameraPosition);
            vec3 toCam = (cameraPosition - p) / max(d, 1e-4);
            vec3 side = cross(toCam, vec3(0.0, -1.0, 0.0));
            side /= max(length(side), 1e-5);
            float px = d * pxAngle;
            float w0 = 0.004, l0 = max(0.02, 9.81 * tc * 0.033);
            // Never longer than 25 pixels: a near drop is a dash, not a scratch.
            float w = max(w0, px), len = clamp(l0, px * 2.0, px * 25.0);
            energy = w0 / w * min(1.0, l0 / len) * 1.6;
            energy *= 1.0 - smoothstep(0.55, 0.9, abs(toCam.y));
            wp = p + vec3(0.0, position.y * len, 0.0) + side * position.x * w;
          } else if (tc < tf + 0.16) {
            float ph = (tc - tf) / 0.16;
            p.y -= H - 0.01;
            d = distance(p, cameraPosition);
            vec3 toCam = (cameraPosition - p) / max(d, 1e-4);
            vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-5));
            float s = 0.04 + 0.07 * ph, S = max(s, d * pxAngle * 2.0);
            energy = s / S * 0.6;
            wp = p + right * position.x * S * 1.6 + vec3(0.0, position.y * S * (1.0 - ph) * 1.4, 0.0);
            vSplash = 1.0 + ph;
          } else return;
          if (d < 1.5) return;
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mv;
          vUv = vec2(position.x + 0.5, position.y);
          vDepth = -mv.z;
          vec3 lit = vec3(0.004) + bakeLight(p, normalize(p - cameraPosition)) + lampLight(p, normalize(p - cameraPosition), 0.25) * ${LAMP_DRIP.toFixed(2)};
          vCol = min(lit * energy * smoothstep(1.5, 3.0, d), vec3(64.0));
        }`,
      fragmentShader: /* glsl */`
        ${FOG}
        varying vec2 vUv; varying vec3 vCol; varying float vDepth; varying float vSplash; varying vec3 vStr;
        float pulses(float x, float duty) { return floor(x) * duty + min(fract(x), duty); }
        void main() {
          float a;
          if (vSplash > 0.5) {
            float ph = vSplash - 1.0, x = vUv.x * 2.0 - 1.0, y = vUv.y;
            a = (1.0 - smoothstep(0.0, 0.35, abs(abs(x) - (0.25 + 0.5 * ph) * (1.0 - y * 0.4)) * 4.0 + y * 0.6)) * (1.0 - ph);
          } else if (vStr.z > 0.0) {
            // Drop k left the lip at k * gap; one is lit here while it passes
            // within the 1/30 s exposure. Box-filtered over the pixel.
            float u = vStr.y - sqrt(vStr.x * 0.2039) / vStr.z, duty = 0.033 / vStr.z;
            float fw = clamp(fwidth(u), 1e-3, 64.0);
            float cov = (pulses(u + fw * 0.5, duty) - pulses(u - fw * 0.5, duty)) / fw;
            float r = fract(sin(floor(u) * 12.9898 + vStr.z * 781.23) * 43758.5453);
            a = (1.0 - abs(vUv.x * 2.0 - 1.0)) * cov * mix(r * r, 0.4, min(fw, 1.0)) * 2.0;
          } else {
            float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
            a = across * smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
          }
          vec3 col = vCol * a * (1.0 - a_fog(vDepth));
          if (!(max(col.r, max(col.g, col.b)) >= 0.0002)) discard;
          gl_FragColor = vec4(col, 1.0);
        }`,
      defines: this.lampDefines,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.drips = new THREE.Mesh(geo, this.dripMat);
    this.drips.frustumCulled = false;
    this.drips.renderOrder = 14;
    this.scene.add(this.drips);
  }

  /** Drip points into the drip particles, shuffled so a lower preset keeps an even spread along every edge. */
  _setDrips(points, rnd) {
    for (let i = points.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [points[i], points[j]] = [points[j], points[i]];
    }
    const attr = this.drips.geometry.getAttribute('iSeed'), stride = this._expand ? 16 : 4;
    const n = Math.min(points.length, attr.array.length / stride);
    for (let i = 0; i < n; i++) for (let c = 0; c < stride; c += 4) attr.array.set(points[i], i * stride + c);
    attr.needsUpdate = true;
    this.dripCount = n;
  }

  /** Once the physics world has stepped: the lamps' ray tests, the ground under the rain and the drip points. */
  async prepareRain() {
    const level = this.game.level, physics = this.game.physics;
    if (!this.lamps || this._rayed || !physicsReady(physics)) return;
    await runSliced(lampRaySteps(level, physics));
    this.lamps = rainLamps(level, physics);
    for (const l of this.lamps) l.rainOpen ??= openSky(this.rainMask, l);
    await yieldTask();
    const g = await runSliced(groundSteps(level, physics));
    if (g) {
      this.groundU.uGround.value.dispose();
      this.groundU.uGround.value = g.uGround.value;
      this.groundU.uGroundBox.value.copy(g.uGroundBox.value);
    }
    const rnd = lcg(0x5d17);
    const points = await runSliced(dripSteps(level, physics, PARTICLES.at(-1).drips, rnd));
    this._setDrips(points, rnd);
    this.quality = -1;
    this._syncQuality();
    this._rayed = true;
  }

  // The depth pass uses the static world buffers. Wait for them to be
  // warm, and keep the draw and its first-use driver work out of update().
  prepareRoof() {
    if (!this._rayed || this.roofTarget) return;
    let roof = null;
    try { roof = roofMap(this.game); } catch (e) { console.warn('Rain cover map failed', e); }
    if (roof) {
      this.roofTarget = roof.target;
      this.groundU.uRoof.value.dispose?.();
      this.groundU.uRoof.value = roof.uRoof.value;
      this.groundU.uRoofBox.value.copy(roof.uRoofBox.value);
      this.groundU.uRoofH.value.copy(roof.uRoofH.value);
    }
    return !!roof;
  }

  _buildLightning() {
    this.lDir = new THREE.DirectionalLight(0xc8d4ff, 0);
    this.lDir.castShadow = false;
    this.lHemi = new THREE.HemisphereLight(0xb8c6ff, 0x30343c, 0);
    this.scene.add(this.lDir, this.lDir.target, this.lHemi);
    this.boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.4, 7), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const g0 = new THREE.BufferGeometry();
    g0.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    this.bolt = new THREE.Mesh(g0, this.boltMat);
    this.bolt.visible = false;
    this.bolt.frustumCulled = false;
    this.bolt.renderOrder = 2;
    this.scene.add(this.bolt);
    this.flash = { t: 99, pulses: [], strength: 0 };
  }

  /** Jagged, branching bolt as camera-facing ribbons. */
  _makeBolt(top, bottomY, camPos) {
    const pos = [];
    const seg = (pts, w) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dir = b.clone().sub(a).normalize();
        const side = dir.clone().cross(camPos.clone().sub(a).normalize()).normalize().multiplyScalar(w * (1 - i / pts.length * 0.5));
        const a0 = a.clone().sub(side), a1 = a.clone().add(side), b0 = b.clone().sub(side), b1 = b.clone().add(side);
        pos.push(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, b1.x, b1.y, b1.z, a0.x, a0.y, a0.z, b1.x, b1.y, b1.z, b0.x, b0.y, b0.z);
      }
    };
    const walk = (start, endY, w, depth) => {
      const pts = [start.clone()];
      const p = start.clone();
      const drift = new THREE.Vector3(rand(-0.6, 0.6), 0, rand(-0.6, 0.6));
      let guard = 0;
      while (p.y > endY && guard++ < 64) {
        const step = rand(6, 16);
        p.add(new THREE.Vector3(rand(-1, 1) * step * 0.7 + drift.x * step, -step, rand(-1, 1) * step * 0.7 + drift.z * step));
        pts.push(p.clone());
        if (depth < 2 && Math.random() < 0.18) walk(p, p.y - rand(25, 70), w * 0.45, depth + 1);
      }
      seg(pts, w);
    };
    walk(top, bottomY, 1.6, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.bolt.geometry.dispose();
    this.bolt.geometry = g;
  }

  strike() {
    const battle = this.amb.battle;
    const az = battle ? battle.frontAz + rand(-1.6, 1.6) : rand(0, Math.PI * 2);
    const d = rand(330, 520), cam = this.amb.camera.position;
    const visibleBolt = Math.random() < 0.65;
    if (visibleBolt) this._makeBolt(new THREE.Vector3(Math.cos(az) * d, rand(230, 300), Math.sin(az) * d), -10, cam);
    this.bolt.visible = visibleBolt;
    const strength = rand(0.6, 1);
    this.flash = { t: 0, strength, pulses: [[0, 0.06], [0.09, 0.05], [0.2, 0.12]].slice(0, 2 + (Math.random() < 0.6 ? 1 : 0)) };
    this.lDir.position.set(Math.cos(az) * 100, 140, Math.sin(az) * 100);
    battle?.pulse(az, { el: 0.3, width: 0.55, intensity: 2.6 * strength, color: [0.7, 0.76, 1], height: 0.5, decay: 9 });
    const delay = (visibleBolt ? d : rand(900, 2500)) / 343;
    const fwd = this.amb.camera.getWorldDirection(new THREE.Vector3());
    const r = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();
    const pan = THREE.MathUtils.clamp(new THREE.Vector3(Math.cos(az), 0, Math.sin(az)).dot(r), -1, 1) * 0.7;
    this.amb.audio.thunder(delay, strength * (visibleBolt ? 1 : 0.6), pan);
  }

  /** The lamps that light the rain round the camera: brightest and nearest first, those in view ahead. */
  _pickLamps(cam, fwd) {
    const best = [], score = [], to = new THREE.Vector3();
    for (const l of this.lamps) {
      const d2 = to.subVectors(l.pos, cam).lengthSq();
      const ahead = fwd ? THREE.MathUtils.smoothstep(to.dot(fwd) / Math.sqrt(d2 + 1e-6), -0.4, 0.5) : 1;
      // A lamp under a roof lights only the rain past its edge.
      const s = l.power / (1 + d2 / 36) * (0.3 + 0.7 * ahead) * (l.rainOpen?.f ?? 1);
      if (!(s > 0)) continue;
      if (best.length === LAMP_SLOTS && s <= score[LAMP_SLOTS - 1]) continue;
      let i = best.length;
      while (i > 0 && score[i - 1] < s) i--;
      best.splice(i, 0, l); score.splice(i, 0, s);
      if (best.length > LAMP_SLOTS) { best.pop(); score.pop(); }
    }
    return best;
  }

  /**
   * A lamp keeps its slot while it stays wanted, so its drops never jump.
   * One no longer wanted fades out, and the slot then takes a newcomer that
   * fades in. A camera cut swaps them all at once.
   */
  _updateSlots(dt, cut) {
    const want = this._want, slots = this.slots, ease = dt / 0.35;
    for (const s of slots) {
      if (s.lamp && want.includes(s.lamp)) { s.fade = cut ? 1 : Math.min(1, s.fade + ease); continue; }
      if (s.lamp && !cut && (s.fade -= ease) > 0) continue;
      s.lamp = want.find(l => !slots.some(o => o.lamp === l)) ?? null;
      s.fade = s.lamp && cut ? 1 : 0;
    }
    const { lampPos, lampCol, lampVol, lampOff } = this.lampU;
    slots.forEach(({ lamp: l, fade }, i) => {
      lampPos.value[i].set(l?.pos.x ?? 0, l?.pos.y ?? -1e3, l?.pos.z ?? 0, l ? l.power * fade : 0);
      if (!l) return;
      lampCol.value[i].copy(l.color);
      // Drops lit within a few metres of the head, down to the ground below it.
      const drop = Math.min(l.drop ?? 8, 9);
      lampVol.value[i].set(lampRadius(l), l.pos.y + 0.6, l.pos.y - drop, 0);
      lampOff.value[i].set(l.rainOpen?.x ?? 0, l.rainOpen?.z ?? 0);
    });
  }

  update(dt, ctx) {
    this._syncQuality();
    // Accumulate gusts once. Multiplying the latest velocity by the full
    // match time would move older particles metres in a single frame.
    this.windDrift.addScaledVector(ctx.wind, dt);
    this.time += dt;
    const t = this.time, cam = ctx.camera.position, L = ctx.light;
    // Drizzle comes and goes.
    if (!this.dry && (this._rainT -= dt) <= 0) { this._rainT = rand(25, 60); this._rainTarget = Math.random() < 0.25 ? rand(0.05, 0.2) : rand(0.4, 0.9); }
    this.rainAmount += (this._rainTarget - this.rainAmount) * Math.min(1, dt * 0.15);
    rainGlassUniforms.uGlassRain.value = this.dry ? 0 : Math.min(1, 0.3 + this.rainAmount);
    rainGlassUniforms.uGlassTime.value = t;
    if (this.lamps) {
      const cut = this._lampAt.distanceToSquared(cam) > 9;
      if (cut || (this._lampT -= dt) <= 0) {
        this._lampT = 0.25;
        this._want = this._pickLamps(cam, ctx.camera.getWorldDirection?.(new THREE.Vector3()));
      }
      this._lampAt.copy(cam);
      this._updateSlots(dt, cut);
      const cam3 = ctx.camera, h = this.game.renderer?.internalSize?.h ?? 720;
      this.pxAngle.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam3.fov ?? 70) / 2) / Math.max(h, 1);
      for (const m of [this.lampRainMat, this.dripMat]) {
        const u = m.uniforms;
        u.time.value = t; u.amount.value = this.rainAmount;
        u.camPos?.value.copy(cam);
        syncFog(m, this.scene);
      }
    }
    const ru = this.rainMat.uniforms;
    ru.time.value = t; ru.camPos.value.copy(cam); ru.amount.value = this.rainAmount;
    if (this.lamps) {
      // The drops sit on a fixed lattice, so moving the box with the view
      // only changes which copy is drawn: nothing in it jumps.
      const ahead = ctx.camera.getWorldDirection?.(this._ahead ??= new THREE.Vector3())?.setY(0).normalize();
      if (ahead) ru.camPos.value.addScaledVector(ahead, 8);
    }
    ru.vel.value.set(ctx.wind.x * 0.8, -9, ctx.wind.z * 0.8);
    ru.lightCol.value.copy(L.ambient); ru.sunCol.value.copy(L.sun); ru.sunDir.value.copy(L.sunDir);
    syncFog(this.rainMat, this.scene);
    for (const m of [this.moteMat, this.emberMat]) {
      const u = m.uniforms;
      u.time.value = t; u.camPos.value.copy(cam);
      u.lightCol.value.copy(L.ambient); u.sunCol.value.copy(L.sun); u.sunDir.value.copy(L.sunDir);
      syncFog(m, this.scene);
    }

    if (this.splashes.visible) {
      const u = this.splashMat.uniforms;
      u.time.value = t; u.camPos.value.copy(cam); u.amount.value = this.rainAmount;
      if (this.lamps && this._ahead) u.camPos.value.addScaledVector(this._ahead, 5);
      u.lightCol.value.copy(L.ambient); u.sunCol.value.copy(L.sun);
      syncFog(this.splashMat, this.scene);
    }
    // Lightning.
    if (!this.dry && (this.nextStrike -= dt) <= 0) { this.strike(); this.nextStrike = rand(16, 42); }
    const f = this.flash;
    f.t += dt;
    let k = 0;
    for (const [s, len] of f.pulses) if (f.t >= s && f.t < s + len + 0.25) k = Math.max(k, f.t < s + len ? 1 : Math.exp(-(f.t - s - len) * 18));
    k *= f.strength;
    this.lDir.intensity = k * 3.2;
    this.lHemi.intensity = k * 1.1;
    this.boltMat.opacity = this.bolt.visible ? k : 0;
    ru.flash.value = k;
    this.flashLevel = k;
  }
}

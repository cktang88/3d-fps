import * as THREE from 'three';
import { runNow } from '../core/TaskBudget.js';
import { G, groups } from '../core/Physics.js';

/**
 * Lamp halos for a foggy, rainy night (Tideway). Light scattered by the mist
 * and rain round each outdoor lamp: a small bright core over the lamp glass,
 * a tight glow a few degrees across, and a faint cone of lit rain under
 * street lamp heads and along the quay floods' beams. All of it is one
 * instanced, additive draw. The lamps come from the level's emitter list
 * (`level.lamps`, Emitters.js).
 *
 * Rain scatters forward: the glow round a lamp is its own light bent a few
 * degrees toward the eye. So a halo is an angle (at most HALO.maxAngle from
 * the glass, near or far), it is as strong as the light the fitting throws
 * toward the eye (full looking into the glass, faint side-on), and a cone
 * glows most seen looking up its beam.
 *
 * There is no scene depth to fade against inside the world pass, so each
 * sprite is drawn a little in front of its lamp (a quarter of the way to the
 * eye, at most 3 m; scaled so it looks the same), clear of the wall or
 * soffit the lamp is fixed to, and the depth test still lets a building
 * between the eye and the lamp hide it. The CPU hides lamps the camera
 * cannot see: a sight line from the camera to the glass, plus a map of which
 * directions round the lamp are walled in (a lamp under a canopy has no halo
 * above the canopy).
 */
export const HALO = {
  core: 0.3,         // radius of the bright glare round the lamp glass (m)
  coreAngle: 0.012,  // ... and never more than this angle (rad) round it
  coreGain: 0.6,
  radius: 1.4,       // radius where the fog glow has faded to 5% (m)
  maxAngle: 0.05,    // ... and never more than this angle (rad, about 3 degrees)
  gain: 0.2,         // peak of the fog glow for a lamp of unit power
  cone: 0.07,        // light cone under street lamp heads and along flood beams
  spray: 0.05,       // splash spray lit a hand's breadth over the ground in their pools
  enclosed: 0,       // lamps walled in all round (a lit tram saloon): their glow stays inside
  sheltered: 0.35,   // lamps under a canopy or shelter roof: dry air round them, little mist
  minPower: 0.12,    // dimmer lamps get no halo
  fogRef: 0.01,      // fog density the gains are set for (Conditions NIGHT.fog)
  pull: 0.6,         // how far each sprite sits in front of its lamp (m), at least
};

const DIRS = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
  if (x || y || z) DIRS.push(new THREE.Vector3(x, y, z).normalize());
}
const AROUND = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4)));
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const SOLID = G.WORLD | G.GLASS;

/**
 * The level's lamps, merged and sorted out once: clusters of one fitting
 * joined, each tagged indoor, enclosed (walls all round and a roof, like a
 * tram saloon) or open, with the drop to the ground below and a mask of the
 * directions walled in within half a metre. Cached on the level; shared with
 * the lit rain (Weather.js).
 *
 * New colliders join the physics broad phase only at the next step, so
 * before the first frame no ray hits anything. The ray tests wait for that
 * step: `rayed` tells whether they have run.
 */
export function physicsReady(physics) {
  return !!physics && !physics._dirty && (physics.stepsTotal ?? 1) > 0;
}
export function lampSet(level, physics) {
  const set = level._lampSet ??= mergeLamps(level);
  if (!set.rayed && physicsReady(physics)) runNow(lampRaySteps(level, physics));
  return set;
}
function mergeLamps(level) {
  const src = (level.lamps ?? []).filter(l => l.power > 0).sort((a, b) => b.power - a.power);
  const lamps = [];
  for (const l of src) {
    const m = lamps.find(m => m.indoor === l.indoor && m.pos.distanceToSquared(l.pos) < 0.36);
    // facing: power-weighted mean of the glass normals (Emitters.js).
    const facing = (l.facing?.clone() ?? new THREE.Vector3()).multiplyScalar(l.power);
    if (!m) {
      lamps.push({ pos: l.pos.clone(), color: l.color.clone(), power: l.power, size: l.size, indoor: l.indoor, facing });
      continue;
    }
    const w = m.power + l.power;
    m.pos.multiplyScalar(m.power).addScaledVector(l.pos, l.power).divideScalar(w);
    m.facing.add(facing);
    m.color.multiplyScalar(m.power).add(l.color.clone().multiplyScalar(l.power)).multiplyScalar(1 / w);
    m.power = w;
    m.size = Math.max(m.size, l.size);
  }
  // Rooms the level marks as still air (a tram saloon, a hall): no mist to glow.
  const still = level.clearAir ?? [];
  for (const m of lamps) {
    m.walled = 0;
    m.drop = 20;
    m.cone = false;
    m.sheltered = false;
    m.enclosed = !m.indoor && still.some(box => box.containsPoint(m.pos));
    // Which way the glass faces (unit), or null for a lamp that shines all
    // round (normals cancelling: a closed lantern).
    const f = m.facing.divideScalar(m.power), spread = f.length();
    m.dir = spread > 0.35 ? f.normalize() : null;
    // A flood: high, strong, its glass tipped down and out (the quay's mast
    // floods; a ferry's deck lights are too weak to count). Its beam runs
    // along dir.
    m.flood = !!m.dir && m.pos.y > 8 && m.power >= 2 && m.dir.y < -0.3 && m.dir.y > -0.97;
  }
  lamps.rayed = false;
  return lamps;
}
export function* lampRaySteps(level, physics) {
  const lamps = level._lampSet ??= mergeLamps(level);
  if (lamps.rayed || !physicsReady(physics)) return;
  // Rays only within the playable bounds: the skyline lamps stand alone.
  // The quay's 13.5 m flood masts stand over the bake's top but count.
  const b = level.lampBake, inside = p => !b || (p.x > b.min[0] && p.x < b.max[0] && p.z > b.min[2] && p.z < b.max[2] && p.y < b.max[1] + 4);
  const ray = (o, d, far) => {
    const h = physics.raycast(o, d, far, SOLID);
    // A ray that starts inside the lamp's own housing reports zero: no answer.
    return h && h.distance > 0.03 ? h.distance : Infinity;
  };
  for (const m of lamps) {
    yield;
    m.outside = !inside(m.pos);
    if (m.outside) continue;
    DIRS.forEach((d, i) => { if (ray(m.pos, d, 0.5) < 0.5) m.walled |= 1 << i; });
    // The nearest contact on a four-metre ray also answers the short test.
    let round = 0, near = 0;
    for (const d of AROUND) {
      const distance = ray(m.pos, d, 4);
      if (distance < 4) round++;
      if (distance < 1.2) near++;
    }
    m.drop = Math.min(20, ray(m.pos, DOWN, 20));
    m.enclosed ||= !m.indoor && round >= 7 && ray(m.pos, UP, 2) < 2;
    m.sheltered = !m.indoor && underRoof(level, m.pos);
    // A lamp head out in the open, high over the ground: a street or quay
    // lamp. Under a canopy no rain falls through its light. A flood's beam
    // runs along its aim to where it lands (out over the berth the water
    // has no collider: it fades out by 14 m).
    m.cone = !m.indoor && !m.enclosed && !m.sheltered && m.pos.y > 3 && near <= 1 && m.power >= 0.3
      && (m.flood || (m.drop > 2.5 && m.drop < 19.5));
    if (m.flood && m.cone) m.beam = Math.min(14, ray(m.pos, m.dir, 20) - 0.3);
  }
  lamps.rayed = true;
}
/** Under one of the level's rain shelters (an angled one by its footprint). */
function underRoof(level, p) {
  return (level.rainShelters ?? []).some((b) => {
    if (p.y > b.max.y + 0.5) return false;
    const r = b.footprint;
    if (!r) return p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z;
    const dx = p.x - (b.min.x + b.max.x) / 2, dz = p.z - (b.min.z + b.max.z) / 2;
    return Math.abs(dx * r.x + dz * r.y) < r.z && Math.abs(dz * r.x - dx * r.y) < r.w;
  });
}

/** Outdoor lamps that light the rain, brightest first. */
export const rainLamps = (level, physics) => lampSet(level, physics).filter(l => !l.indoor && !l.enclosed && l.power >= 0.08);

const vertexShader = /* glsl */`
  attribute vec4 aLamp;   // xyz position, w: 0 halo, 1 cone, 2 splash spray
  attribute vec4 aTint;   // rgb tint, a: halo radius scale, cone length or drop to the ground
  attribute vec4 aAxis;   // xyz: the way the glass faces (0 all round) or a cone's axis; w: cone spread
  attribute float aVis;
  uniform float uGain; uniform float uFog; uniform float uRadius; uniform float uPull;
  uniform float uMaxAngle; uniform float uCore; uniform float uCoreAngle;
  varying vec2 vUv; varying vec3 vCol; varying float vKind; varying float vR; varying float vNear; varying float vCore;
  void main() {
    vec3 P = aLamp.xyz;
    vec3 toCam = cameraPosition - P;
    float d = max(length(toCam), 1e-3);
    vec3 f = toCam / d;
    float k = aVis * uGain * smoothstep(1.0, 3.0, d);
    vKind = aLamp.w;
    vUv = position.xy;
    vR = 1.0;
    vNear = 1.0;
    vCore = 1.0;
    vCol = vec3(0.0);
    // Written so that a NaN also drops the sprite.
    if (!(k > 0.002)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 wp;
    if (aLamp.w < 0.5) {
      // Further off, multiple scattering spreads the glow into the haze.
      float grow = 1.0 + d / 40.0;
      float R = uRadius * 1.15 * grow * aTint.a;
      // Rain scatters forward: the glow is an angle round the glass, a few
      // degrees whether the lamp is near or far, not metres of lit mist.
      R = min(R, d * uMaxAngle);
      // A little in front of the lamp, clear of the wall or soffit it is
      // fixed to, but no further: a building between the eye and the lamp
      // still hides the sprite. A skyline lamp keeps the small pull, so its
      // own building can cover it.
      float pull = min(uPull, max(0.0, d - 1.0) * 0.5);
      if (aTint.a > 0.99) pull = max(pull, min(0.25 * d, 3.0));
      // Camera straight under or over the lamp: any sideways axis will do.
      vec3 side = cross(vec3(0.0, 1.0, 0.0), f);
      float ls = length(side);
      vec3 right = ls > 1e-3 ? side / ls : vec3(1.0, 0.0, 0.0);
      vec3 up = cross(f, right);
      float s = R * max(d - pull, 1e-3) / d;
      wp = P + f * pull + (right * position.x + up * position.y) * s;
      float T = exp(-uFog * uFog * d * d);
      // The glow spreads with distance but its total holds: a far lamp
      // keeps a soft halo in the rain rather than shrinking to a dot.
      k *= (0.3 + 0.7 * T) / grow;
      // As strong as the light the glass throws toward the eye: full
      // looking into it, faint side-on, a trace from behind (light the
      // rain has already scattered once).
      if (dot(aAxis.xyz, aAxis.xyz) > 0.25) k *= mix(0.15, 1.0, smoothstep(-0.1, 0.8, dot(aAxis.xyz, f)));
      vR = max(R, 1e-3);
      vCore = min(uCore, d * uCoreAngle) / vR;
      // The mist's glow builds up along the sight line: a lamp a few metres
      // off (a shelter's strip light) keeps its glare but only a faint veil.
      vNear = 1.0 - exp(-d / 5.0);
    } else if (aLamp.w > 1.5) {
      // Splash spray over the wet ground in the pool: a low band turning
      // round the vertical, a little in front of the pool's centre.
      vec3 G = P - vec3(0.0, aTint.a, 0.0);
      vec3 toG = cameraPosition - G;
      float lh = length(toG.xz);
      vec3 fh = lh > 1e-3 ? vec3(toG.x, 0.0, toG.z) / lh : vec3(0.0, 0.0, 1.0);
      vec3 right = vec3(fh.z, 0.0, -fh.x);
      float t = 0.5 + 0.5 * position.y;
      wp = G + fh * min(0.6, lh * 0.3) + right * position.x * 2.4 + vec3(0.0, t * 0.5, 0.0);
      vUv = vec2(position.x, t);
      // Only a far pool's spray: close to, the flat band and its cuts into
      // the kerbs read as hard bands across the paving (the near splashes
      // are Weather's).
      k *= exp(-uFog * uFog * d * d) * smoothstep(5.0, 10.0, lh);
      vR = 1.0;
    } else {
      // Lit rain along a beam: a card from the lamp along the beam's axis
      // (straight down under a street lamp head, tipped down and out along
      // a flood's), turning round that axis to face the eye.
      vec3 A = aAxis.xyz;
      float H = max(aTint.a, 0.1);
      vec3 C = P + A * (0.5 * H);
      vec3 toC = cameraPosition - C;
      float dc = max(length(toC), 1e-3);
      vec3 side = cross(A, toC);
      float ls = length(side);
      vec3 right = ls > 1e-3 ? side / ls : vec3(1.0, 0.0, 0.0);
      float t = 0.5 - 0.5 * position.y;
      wp = P + right * position.x * mix(0.15, aAxis.w * H, t) * 1.05 + A * (t * H);
      vUv = vec2(position.x, t);
      float T = exp(-uFog * uFog * d * d);
      // Seen from inside the beam the card swings over the camera and the
      // walls round it cut it into wedges: it fades out within about the
      // beam's width (Weather's lit drops carry the near rain).
      float off = length(toC - A * dot(toC, A));
      // Forward scatter (Henyey-Greenstein, g 0.6), against side-on: faint
      // seen across the beam, strong looking up it toward the lamp.
      float mu = dot(A, toC / dc);
      float hg = 0.64 / pow(1.36 - 1.2 * mu, 1.5) / 0.4035;
      k *= T * smoothstep(0.6, 1.4, off / max(aAxis.w * H, 0.5)) * min(0.55 * hg, 2.5);
      vR = H;
    }
    // Cone and spray cards slide toward the eye along their sight lines
    // (scaled about the camera, so the picture is the same), clear of the
    // walls a lamp is fixed to.
    if (aLamp.w > 0.5) wp = cameraPosition + (wp - cameraPosition) * (1.0 - min(0.5 * d, 8.0) / d);
    vCol = max(aTint.rgb * k, vec3(0.0));
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

const fragmentShader = /* glsl */`
  uniform float uCoreGain; uniform float uHalo; uniform float uSigma; uniform float uCone; uniform float uSpray;
  varying vec2 vUv; varying vec3 vCol; varying float vKind; varying float vR; varying float vNear; varying float vCore;
  void main() {
    float e;
    if (vKind > 1.5) {
      float t = clamp(vUv.y, 0.0, 1.0), x = min(abs(vUv.x), 1.0);
      e = uSpray * exp(-3.0 * x * x) * (1.0 - x) * pow(1.0 - t, 2.0) * smoothstep(0.0, 0.08, t);
    } else if (vKind < 0.5) {
      // Core round the glass (vCore: its radius on the sprite); the glow
      // scales with the sprite.
      float u = min(length(vUv), 1.0), c = u / max(vCore, 1e-3), h = u / uSigma;
      e = uCoreGain * exp(-2.5 * c * c) + uHalo * vNear * exp(-0.5 * h * h);
      e *= 1.0 - smoothstep(0.8, 1.0, u);
    } else {
      // Interpolation can overshoot the quad's edge a little: clamp first.
      float t = clamp(vUv.y, 0.0, 1.0), q = min(abs(vUv.x), 1.0);
      // Chord through the cone, brightest near the lamp, gone at the ground.
      float across = sqrt(max(0.0, 1.0 - q * q));
      e = uCone * across * pow(max(1.0 - t, 0.0), 1.3) * smoothstep(0.0, 0.08, t);
    }
    vec3 col = min(vCol * e, vec3(64.0));
    // Never let a NaN through: the bloom chain spreads one into a black box.
    if (!(col.r >= 0.0 && col.g >= 0.0 && col.b >= 0.0) || any(isnan(col))) discard;
    if (max(col.r, max(col.g, col.b)) < 0.0005) discard;
    gl_FragColor = vec4(col, 1.0);
  }`;

export class LampHalos {
  constructor(game) {
    this.game = game;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uGain: { value: 1 }, uFog: { value: HALO.fogRef }, uRadius: { value: HALO.radius }, uPull: { value: HALO.pull },
        uCore: { value: HALO.core }, uCoreGain: { value: HALO.coreGain }, uHalo: { value: HALO.gain },
        uMaxAngle: { value: HALO.maxAngle }, uCoreAngle: { value: HALO.coreAngle },
        uSigma: { value: 1 / Math.sqrt(2 * Math.log(20)) / 1.15 }, uCone: { value: HALO.cone }, uSpray: { value: HALO.spray },
      },
      vertexShader, fragmentShader,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(this._geometry(), this.material);
    this.mesh.name = 'lamp-halos';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    // Stay out of the ambient-occlusion masks: glow does not hide surfaces.
    this.mesh.userData.treatAsOpaque = true;
    game.renderer.scene.add(this.mesh);
    this.cursor = 0;
    this.last = new THREE.Vector3(1e9, 0, 0);
    this._to = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    const ph = game.physics;
    this._ray = new ph.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    this._notGlass = c => ph.dataOf(c)?.surface !== 'glass';
  }

  /** Sprites for every lamp. Until the first physics step only the halos are
   *  known; the cones and sprays follow once the ray tests have run. */
  _geometry() {
    const lamps = lampSet(this.game.level, this.game.physics);
    this.rayed = lamps.rayed;
    const list = [];
    const DOWN4 = [0, -1, 0, 0.75], NONE = [0, 0, 0, 0];
    for (const l of lamps) {
      if (l.indoor || l.power < HALO.minPower) continue;
      // Under a canopy the air round the lamp is dry: a faint glow only.
      const g = (l.enclosed ? HALO.enclosed : l.sheltered ? HALO.sheltered : 1) * THREE.MathUtils.clamp(Math.sqrt(l.power), 0.3, 1.6);
      // Past the playable bounds (the skyline) no ray tells what hides a
      // lamp, so it keeps a tight glow that its own building can cover.
      const far = l.outside ? 0.35 : 1;
      const facing = l.dir ? [l.dir.x, l.dir.y, l.dir.z, 0] : NONE;
      if (g > 0) list.push({ lamp: l, kind: 0, tint: l.color.clone().multiplyScalar(g * (l.outside ? 0.6 : 1)), a: far, axis: facing });
      // A flood's beam runs along its glass's facing, narrower than a
      // street lamp's spread; it lands off to one side, so no spray.
      if (l.cone && l.beam) list.push({ lamp: l, kind: 1, tint: l.color.clone().multiplyScalar(Math.sqrt(l.power) * 1.6), a: l.beam, axis: [l.dir.x, l.dir.y, l.dir.z, 0.42] });
      else if (l.cone) list.push({ lamp: l, kind: 1, tint: l.color.clone().multiplyScalar(Math.sqrt(l.power)), a: Math.min(l.drop, l.pos.y, 8) - 0.05, axis: DOWN4 });
      if (l.cone && !l.beam && l.drop < 12) list.push({ lamp: l, kind: 2, tint: l.color.clone().multiplyScalar(Math.sqrt(l.power)), a: l.drop, axis: NONE });
    }
    this.items = list;
    const n = list.length;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const lamp = new Float32Array(n * 4), tint = new Float32Array(n * 4), axis = new Float32Array(n * 4);
    list.forEach((it, i) => {
      lamp.set([it.lamp.pos.x, it.lamp.pos.y, it.lamp.pos.z, it.kind], i * 4);
      tint.set([it.tint.r, it.tint.g, it.tint.b, it.a], i * 4);
      axis.set(it.axis, i * 4);
    });
    geo.setAttribute('aLamp', new THREE.InstancedBufferAttribute(lamp, 4));
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4));
    geo.setAttribute('aAxis', new THREE.InstancedBufferAttribute(axis, 4));
    this.vis = new Float32Array(n);
    this.target = new Float32Array(n);
    this.visAttr = new THREE.InstancedBufferAttribute(this.vis, 1);
    this.visAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aVis', this.visAttr);
    geo.instanceCount = n;
    return geo;
  }

  /** Can the camera see this lamp? A sight line, and no wall right by the lamp on the camera's side. */
  _sees(i, cam) {
    const l = this.items[i].lamp, to = this._to.subVectors(cam, l.pos);
    const d = to.length();
    if (d > 160) return 1;
    to.divideScalar(d);
    if (l.walled) {
      let best = -2, at = 0;
      DIRS.forEach((v, j) => { const c = v.dot(to); if (c > best) { best = c; at = j; } });
      if (l.walled & (1 << at)) return 0;
    }
    const p = to.multiplyScalar(Math.min(0.3, d * 0.5)).add(l.pos);
    return this._sight(cam, p) ? 1 : 0;
  }

  /** Sight line that looks through glass: the mist glows beyond a window too. */
  _sight(a, b) {
    const ph = this.game.physics, d = this._dir.subVectors(b, a), len = d.length();
    if (len < 0.06) return true;
    d.divideScalar(len);
    this._ray.origin = a;
    this._ray.dir = d;
    return !ph.world.castRay(this._ray, len - 0.05, true, undefined, groups(0xffff, G.WORLD), undefined, undefined, this._notGlass);
  }

  prepare() {
    if (!this.rayed && physicsReady(this.game.physics)) {
      this.mesh.geometry.dispose();
      this.mesh.geometry = this._geometry();
      this.last.set(1e9, 0, 0);
    }
  }

  update(dt) {
    const g = this.game, n = this.items.length, cam = g.renderer.camera.position;
    if (!n) return;
    const fog = g.renderer.scene.fog?.density ?? 0;
    const w = g.ambience?.weather, rain = w && !w.dry ? w.rainAmount : 0;
    const u = this.material.uniforms;
    u.uFog.value = fog;
    u.uGain.value = THREE.MathUtils.clamp(fog / HALO.fogRef, 0, 2) * (0.55 + 0.7 * rain);
    // A jump (spawn, teleport) refreshes every lamp at once; otherwise a
    // few sight lines a frame, and the halos ease in and out.
    const jump = cam.distanceToSquared(this.last) > 9;
    this.last.copy(cam);
    const count = jump ? n : Math.min(n, 32);
    for (let k = 0; k < count; k++) {
      const i = this.cursor = (this.cursor + 1) % n;
      this.target[i] = this._sees(i, cam);
    }
    const ease = jump ? 1 : Math.min(1, Math.max(0, dt || 0) * 6);
    for (let i = 0; i < n; i++) this.vis[i] += (this.target[i] - this.vis[i]) * ease;
    this.visAttr.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/** Halos only where the level has an emitter list (Tideway). */
export function installLampHalos(game) {
  if (!game.level?.lamps?.length) return null;
  return new LampHalos(game);
}

import * as THREE from 'three';
import { cullParticlePool, particleGeometry } from './ParticleGeometry.js';
import { flashProfile } from './FlashBurst.js';
import {
  smokeAtlas, glowTex, tracerTex, bulletHoleTextures, bloodTex, scorchTex, muzzleFlashAtlas,
} from './ProcTex.js';
import { instanceUpdates, ringUpdates } from './InstanceUpdates.js';
import { blastTexture } from './BlastTexture.js';
import { G } from '../core/Physics.js';
import { rand } from '../core/MathUtil.js';
import { impactPlan } from './ImpactLook.js';
import { fxLightAt, outdoorsAt } from './FxLight.js';
import { AFTERMATH, hazeSpawns, wallScorches } from './Aftermath.js';

const ONE = [1, 1, 1], SPARK = [4, 2.3, 0.9], MAX_EMITTERS = 6;
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _refl = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
const _axis = new THREE.Vector3(), _ric = new THREE.Vector3(), _q2 = new THREE.Vector3();
const _tm = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _ts = new THREE.Vector3(), _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tc = new THREE.Vector3(), _tmid = new THREE.Vector3();

// Bound the spark shader's full quad before near-camera shrink. The projected
// speed in either view cannot exceed the magnitude of its world velocity.
function sparkRadius(size, speed, stretch = 1) {
  const width = size * 0.35, length = size + speed * 0.03 * stretch;
  return 0.5 * Math.sqrt(width * width + length * length);
}

/**
 * GPU-instanced camera-facing particle system. All per-particle state lives in typed arrays;
 * one draw call per system. Supports atlas frames, rotation, size/alpha over life, gravity, drag,
 * optional velocity-stretched rendering (sparks).
 */
class ParticleSystem {
  constructor(scene, { max = 1500, texture, atlas = 1, blending = THREE.NormalBlending, stretch = false, lit = false, depthWrite = false, pulse = false, wind = 0, soft = false, solid = 1 }) {
    this.max = max;
    // Lit pools take the light where each effect starts (FxLight.js) as a
    // colour scale; wind (a shared vector, Ambience) carries their puffs.
    this.tint = [1, 1, 1];
    this.windK = wind;
    this.windScale = 1;
    this.windV = null;
    this.wk = new Float32Array(max);
    this.count = 0;
    this.atlas = atlas;
    this.pulse = pulse;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.rotV = new Float32Array(max);
    this.col = new Float32Array(max * 4);
    this.alpha0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.frame = new Float32Array(max);
    this.fadeIn = new Float32Array(max);
    this.collide = new Uint8Array(max);
    this.floor = new Float32Array(max);
    // Opacity over life is (1 - t)^ease: above 1 front-loads the fade.
    this.ease = new Float32Array(max);
    // Contact plane, pre-divided by its fade distance (see spawn).
    this.soft = soft;
    this.pl = soft ? new Float32Array(max * 4) : null;

    const geo = particleGeometry(max, stretch, false, soft);
    this.geo = geo;
    this.upload = instanceUpdates(geo.attributes.iPos.data);

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture },
        atlas: { value: atlas },
        // A number scales the streak length (shards are stubbier than sparks).
        stretch: { value: typeof stretch === 'number' ? stretch : stretch ? 1 : 0 },
        ambient: { value: new THREE.Color(1, 1, 1) },
        fogColor: { value: new THREE.Color() },
        fogDensity: { value: 0 },
        // Lit puffs: 1 fills a puff's body, 0 keeps the atlas's thin falloff.
        solid: { value: solid },
      },
      vertexShader: /* glsl */`
        attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iCol; attribute vec3 iMisc; attribute vec4 iPlane;
        uniform float stretch;
        varying vec2 vUv; varying vec4 vCol; varying float vFog; varying float vSoft;
        uniform float atlas;
        void main() {
          float size = iMisc.x; float rot = iMisc.y; float frame = iMisc.z;
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          vCol = iCol;
          // Fade and shrink large billboards as the camera passes through
          // them. Avoid drawing a stack of full-screen, nearly clear quads.
          if (size > 0.8) {
            float nearFade = mix(1.0, smoothstep(0.0, size, -mv.z), smoothstep(0.8, 1.0, size));
            size *= nearFade;
            vCol.a *= nearFade;
          }
          vec2 corner = position.xy;
          if (stretch > 0.5) {
            vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
            vec2 d = vv.xy; float l = length(d);
            vec2 dir = l > 1e-4 ? d / l : vec2(0.0, 1.0);
            // Right, then up, keeps the stretched quad front-facing.
            vec2 perp = vec2(dir.y, -dir.x);
            float len = size + l * 0.03 * stretch;
            mv.xy += dir * corner.y * len + perp * corner.x * size * 0.35;
          } else {
            float c = cos(rot), s = sin(rot);
            mv.xy += mat2(c, s, -s, c) * corner * size;
          }
          gl_Position = projectionMatrix * mv;
          // Soft contact: a card rising off a wall or the ground fades out
          // toward that surface instead of being cut by it along a hard line.
          // The plane comes pre-scaled by 1 / fade distance; it is affine
          // across the flat card, so per-vertex interpolation is exact.
          // (The world pass writes the depth buffer these cards would need,
          // so they can't read scene depth; the struck face is known instead.)
          vSoft = 1.0;
          if (dot(iPlane.xyz, iPlane.xyz) > 0.0) {
            vec3 world = transpose(mat3(viewMatrix)) * (mv.xyz - viewMatrix[3].xyz);
            vSoft = dot(iPlane.xyz, world) - iPlane.w;
          }
          float fx = mod(frame, atlas), fy = floor(frame / atlas);
          vUv = (uv + vec2(fx, atlas - 1.0 - fy)) / atlas;
          vFog = -mv.z;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 ambient; uniform vec3 fogColor; uniform float fogDensity; uniform float atlas; uniform float solid;
        varying vec2 vUv; varying vec4 vCol; varying float vFog; varying float vSoft;
        void main() {
          vec4 t = texture2D(map, vUv);
          vec4 c = vec4(t.rgb * vCol.rgb * ambient, t.a * vCol.a);
          ${lit ? `// Puffs (the noise atlas): billows light and shade, thin edges catch
          // the light, so a cloud keeps its form against ground of its own tone.
          if (atlas > 1.5) {
            float k = clamp((t.r - 0.6) * 3.2, 0.0, 1.0);
            c.rgb = vCol.rgb * ambient * mix(0.5, 1.35, k) * (0.8 + 0.45 * (1.0 - t.a));
            // The atlas alpha peaks only at a puff's heart: give the body
            // real opacity and keep the feathered rim.
            c.a = vCol.a * mix(t.a, smoothstep(0.0, 0.4, t.a), solid);
          }` : ''}
          c.a *= smoothstep(0.0, 1.0, vSoft);
          float f = 1.0 - exp(-fogDensity * fogDensity * vFog * vFog);
          c.rgb = mix(c.rgb, fogColor, f * ${lit ? '1.0' : '0.0'});
          if (c.a < 0.003) discard;
          gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite,
      blending,
    });
    this.lit = lit;
    this.mesh = new THREE.Mesh(geo, this.mat);
    cullParticlePool(this, sparkRadius, 0.5);
    this.mesh.renderOrder = blending === THREE.AdditiveBlending ? 12 : 10;
    scene.add(this.mesh);
  }

  spawn(o) {
    let i;
    if (this.count < this.max) i = this.count++;
    else i = (Math.random() * this.max) | 0;
    this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx || 0; this.v[i * 3 + 1] = o.vy || 0; this.v[i * 3 + 2] = o.vz || 0;
    this.life[i] = 0;
    this.maxLife[i] = o.life || 1;
    this.size0[i] = o.size0 ?? 0.2;
    this.size1[i] = o.size1 ?? this.size0[i];
    this.rot[i] = o.rot ?? Math.random() * Math.PI * 2;
    this.rotV[i] = o.rotV ?? 0;
    const c = o.color || [1, 1, 1], k = this.lit ? this.tint : ONE;
    this.col[i * 4] = c[0] * k[0]; this.col[i * 4 + 1] = c[1] * k[1]; this.col[i * 4 + 2] = c[2] * k[2];
    this.wk[i] = (o.wind ?? this.windK) * this.windScale;
    this.alpha0[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.frame[i] = o.frame ?? ((Math.random() * this.atlas * this.atlas) | 0);
    this.fadeIn[i] = o.fadeIn ?? 0;
    this.collide[i] = o.collide !== undefined && o.collide !== false ? 1 : 0;
    this.floor[i] = typeof o.collide === 'number' ? o.collide : -1e9;
    this.ease[i] = o.ease ?? 1;
    if (this.pl) {
      // plane: [nx, ny, nz, n·p] with n out of the surface; fade over `soft` m.
      const q = o.plane, k = q ? 1 / (o.soft ?? 0.15) : 0, i4 = i * 4;
      this.pl[i4] = q ? q[0] * k : 0; this.pl[i4 + 1] = q ? q[1] * k : 0;
      this.pl[i4 + 2] = q ? q[2] * k : 0; this.pl[i4 + 3] = q ? q[3] * k : 0;
    }
  }

  update(dt, groundY = null) {
    let n = this.count;
    // Short flashes contribute through their last partial frame. Larger
    // time jumps than the game's frame cap are fast-forwards.
    const pulse = this.pulse && dt > 0 && dt <= 0.1;
    const w = this.windV;
    for (let i = 0; i < n; i++) {
      const age = this.life[i];
      this.life[i] += dt;
      if ((pulse ? age : this.life[i]) >= this.maxLife[i]) {
        // Swap-remove.
        n--;
        this._copy(n, i);
        i--;
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d - this.grav[i] * dt; this.v[i * 3 + 2] *= d;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (w && this.wk[i]) {
        // The air takes a puff once it has left the strike or the blast.
        const k = this.wk[i] * Math.min(1, this.life[i] * 0.7) * dt;
        this.p[i * 3] += w.x * k; this.p[i * 3 + 1] += w.y * k; this.p[i * 3 + 2] += w.z * k;
      }
      if (this.collide[i] && this.p[i * 3 + 1] < this.floor[i]) {
        // Bounce on the floor captured at spawn (cheap, no per-frame raycasts).
        this.p[i * 3 + 1] = this.floor[i];
        this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.45; this.v[i * 3 + 2] *= 0.45;
        this.rotV[i] *= 0.5;
      }
      this.rot[i] += this.rotV[i] * dt;
    }
    this.count = n;
    const { iPos, iVel, iCol, iMisc, iPlane } = this.geo.attributes;
    const pl = this.pl;
    for (let i = 0; i < n; i++) {
      let t = this.life[i] / this.maxLife[i], alpha;
      const i3 = i * 3, i4 = i * 4;
      iPos.setXYZ(i, this.p[i3], this.p[i3 + 1], this.p[i3 + 2]);
      if (iVel.isInterleavedBufferAttribute) iVel.setXYZ(i, this.v[i3], this.v[i3 + 1], this.v[i3 + 2]);
      if (pl) iPlane.setXYZW(i, pl[i4], pl[i4 + 1], pl[i4 + 2], pl[i4 + 3]);
      if (pulse) {
        // Average the usual 0.7 u + 0.3 u² opacity over the frame, where u
        // is remaining life. Sample the expanding card at the midpoint.
        const step = dt / this.maxLife[i];
        const a = Math.min(1, Math.max(0, 1 - t + step)), b = Math.max(0, 1 - t);
        alpha = this.alpha0[i] * (a - b) / step * (0.35 * (a + b) + 0.1 * (a * a + a * b + b * b));
        t = 1 - (a + b) * 0.5;
      } else {
        const fi = this.fadeIn[i] > 0 ? Math.min(1, t / this.fadeIn[i]) : 1;
        const ease = this.ease[i];
        alpha = this.alpha0[i] * fi * (ease === 1 ? 1 - t : (1 - t) ** ease) * (1 - t * 0.3);
      }
      iCol.setXYZW(i, this.col[i4], this.col[i4 + 1], this.col[i4 + 2], alpha);
      iMisc.setXYZ(i, this.size0[i] + (this.size1[i] - this.size0[i]) * Math.sqrt(t), this.rot[i], this.frame[i]);
    }
    this.geo.instanceCount = n;
    this.upload(n);
  }

  _copy(from, to) {
    if (from === to) return;
    for (let k = 0; k < 3; k++) { this.p[to * 3 + k] = this.p[from * 3 + k]; this.v[to * 3 + k] = this.v[from * 3 + k]; }
    for (let k = 0; k < 4; k++) this.col[to * 4 + k] = this.col[from * 4 + k];
    this.life[to] = this.life[from]; this.maxLife[to] = this.maxLife[from];
    this.size0[to] = this.size0[from]; this.size1[to] = this.size1[from];
    this.rot[to] = this.rot[from]; this.rotV[to] = this.rotV[from];
    this.alpha0[to] = this.alpha0[from]; this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
    this.frame[to] = this.frame[from]; this.fadeIn[to] = this.fadeIn[from]; this.collide[to] = this.collide[from]; this.floor[to] = this.floor[from];
    this.wk[to] = this.wk[from]; this.ease[to] = this.ease[from];
    if (this.pl) for (let k = 0; k < 4; k++) this.pl[to * 4 + k] = this.pl[from * 4 + k];
  }
}

/** Ring-buffer of oriented decal quads (instanced) – cheap bullet holes / blood / scorch. */
class DecalPool {
  constructor(scene, material, max = 200, sizeRange = [0.08, 0.12], atlas = 1) {
    this.max = max;
    this.next = 0;
    this.atlas = atlas;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.sizeRange = sizeRange;
    if (atlas > 1) {
      this.frames = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('iFrame', this.frames);
      material.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float iFrame;')
          .replace('#include <uv_vertex>', `#include <uv_vertex>
            float fx = mod(iFrame, ${atlas.toFixed(1)}); float fy = floor(iFrame / ${atlas.toFixed(1)});
            #ifdef USE_MAP
              vMapUv = (vMapUv + vec2(fx, fy)) / ${atlas.toFixed(1)};
            #endif
            #ifdef USE_NORMALMAP
              vNormalMapUv = (vNormalMapUv + vec2(fx, fy)) / ${atlas.toFixed(1)};
            #endif`);
      };
    }
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, 1);
    this._spin = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this.upload = this.frames ? ringUpdates(this.mesh.instanceMatrix, this.frames) : ringUpdates(this.mesh.instanceMatrix);
  }

  /**
   * frame: atlas tile (-1 random); along: the round's path, so a grazing
   * strike's mark stretches (by stretch) along it instead of spinning freely.
   */
  add(point, normal, size, { frame = -1, along = null, stretch = 1 } = {}) {
    const s = size ?? rand(this.sizeRange[0], this.sizeRange[1]);
    this._q.setFromUnitVectors(this._z, normal);
    let angle = Math.random() * Math.PI * 2;
    if (along && stretch > 1.02) {
      // The path in the decal's own plane, measured from its local x axis.
      const x = _q2.set(1, 0, 0).applyQuaternion(this._q), dx = along.dot(x);
      const dy = along.dot(_axis.set(0, 1, 0).applyQuaternion(this._q));
      if (dx * dx + dy * dy > 1e-6) angle = Math.atan2(dy, dx) + rand(-0.12, 0.12);
    }
    const spin = this._spin.setFromAxisAngle(this._z, angle);
    this._q.multiply(spin);
    this._s.set(s * (along ? stretch : 1), s, s);
    const p = this._p.copy(point).addScaledVector(normal, 0.004 + Math.random() * 0.002);
    this._m.compose(p, this._q, this._s);
    const i = this.next;
    this.mesh.setMatrixAt(i, this._m);
    if (this.frames) this.frames.array[i] = frame >= 0 ? frame : (Math.random() * this.atlas * this.atlas) | 0;
    this.upload(i, this.mesh.count === 0);
    this.next = (this.next + 1) % this.max;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }
}

/** Brass casings with cheap custom physics (raycast bounce), instanced. */
// A spent case, 30 mm along +y: rim, extractor groove, body, a slight neck
// and an open mouth with its inner wall (the head is at -y).
const CASE_PROFILE = [
  [0, -0.015], [0.0047, -0.015], [0.0047, -0.0138], [0.0037, -0.0131], [0.0037, -0.0122],
  [0.0045, -0.0114], [0.0045, 0.0095], [0.0042, 0.0128], [0.0042, 0.015], [0.0036, 0.015],
  [0.0036, 0.008], [0, 0.008],
];
function casingGeometry() {
  return new THREE.LatheGeometry(CASE_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 10);
}

// Lathe v runs along the profile above. Tone (sRGB) and roughness per row,
// with a little streaky noise around the case.
function casingMaps() {
  const W = 8, H = 24, tone = new Uint8Array(W * H * 4), rough = new Uint8Array(W * H * 4);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = CASE_PROFILE.length - 1;
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H * n; // profile segment
    const head = v < 5 ? 1 : 0, mouth = THREE.MathUtils.smoothstep(v, 6.4, 8.2);
    const inside = v > 8.6 ? 1 : 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, k = rnd();
      const t = (1 - 0.1 * k) * (1 - 0.12 * head) * (1 - 0.35 * mouth) * (1 - 0.45 * inside);
      tone[i] = 255 * t; tone[i + 1] = 255 * t * (1 - 0.06 * mouth); tone[i + 2] = 255 * t * (1 - 0.1 * mouth); tone[i + 3] = 255;
      const r = Math.min(1, 0.5 + 0.28 * k + 0.25 * head + 0.3 * mouth + 0.35 * inside);
      rough[i] = rough[i + 1] = rough[i + 2] = 255 * r; rough[i + 3] = 255;
    }
  }
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, W, H);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };
  return { map: tex(tone, true), roughnessMap: tex(rough, false) };
}

class ShellPool {
  constructor(scene, physics, audio, max = 80) {
    this.physics = physics;
    this.audio = audio;
    const geo = casingGeometry();
    geo.rotateZ(Math.PI / 2);
    const { map, roughnessMap } = casingMaps();
    // Fired cartridge brass: a pale, slightly greyed yellow, satin rather than
    // mirror, with a sooty mouth, a duller head and faint handling streaks.
    const mat = new THREE.MeshStandardMaterial({ color: 0xc9b07a, metalness: 1, roughness: 0.42, map, roughnessMap });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    this.max = max;
    this.items = new Array(max);
    this.upload = instanceUpdates(this.mesh.instanceMatrix);
    this._up = new THREE.Vector3(0, 1, 0);
    this.reset();
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._s = new THREE.Vector3(1, 1, 1);
  }

  reset() {
    this.items.fill(null);
    this.dirty = false;
    this.next = 0;
    this.mesh.count = 0;
  }

  spawn(pos, vel, big = false) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.items[i] = {
      p: pos.clone(), v: vel.clone(), r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0),
      rv: new THREE.Vector3(rand(-25, 25), rand(-25, 25), rand(-25, 25)), life: 0, bounces: 0, rest: false, slot: -1, scale: big ? 1.6 : 1,
    };
  }

  update(dt) {
    let count = 0;
    // Repeated contacts on a ramp can gain speed from gravity every long tick.
    const settleSpeed = Math.max(0.25, 0.75 * 9.81 * Math.min(dt, 0.1));
    for (let i = 0; i < this.max; i++) {
      const s = this.items[i];
      if (!s) continue;
      s.life += dt;
      if (s.life > 12) { this.items[i] = null; continue; }
      // Sleeping pieces can move to a new packed slot when an older one expires.
      if (s.rest && s.slot === count) { count++; continue; }
      if (!s.rest) {
        s.v.y -= 9.81 * dt;
        const step = _o.copy(s.v).multiplyScalar(dt);
        const len = step.length();
        if (len > 1e-5) {
          const hit = this.physics.raycast(s.p, _d.copy(step).divideScalar(len), len + 0.01, G.WORLD);
          if (hit) {
            // A solid ray starting inside scenery has no surface to bounce off.
            if (hit.distance === 0 && hit.normal.lengthSq() === 0) { this.items[i] = null; continue; }
            s.p.copy(hit.point).addScaledVector(hit.normal, 0.005);
            // Keep the surface direction intact for the rest and slope tests.
            const vn = _refl.copy(hit.normal).multiplyScalar(s.v.dot(hit.normal));
            s.v.sub(vn).multiplyScalar(0.55).addScaledVector(vn, -0.35);
            s.rv.multiplyScalar(0.6);
            if (s.bounces < 3 && vn.length() > 0.6) this.audio.click('shell', s.p, 0.5 / (1 + s.bounces));
            s.bounces++;
            if (hit.normal.y > 0.6 && s.v.lengthSq() < (s.bounces >= 3 ? settleSpeed : 0.25) ** 2) {
              s.rest = true;
              s.v.setScalar(0);
              s.rv.setScalar(0);
              s.p.copy(hit.point).addScaledVector(hit.normal, 0.0045 * s.scale);
              this._q.setFromUnitVectors(this._up, hit.normal);
              this._q.multiply(_tq.setFromAxisAngle(this._up, s.r.y));
              s.r.setFromEuler(this._e.setFromQuaternion(this._q));
            }
          } else s.p.add(step);
        }
        if (!s.rest) s.r.addScaledVector(s.rv, dt);
      }
      this._e.set(s.r.x, s.r.y, s.r.z);
      this._q.setFromEuler(this._e);
      this._s.setScalar(s.scale);
      this._m.compose(s.p, this._q, this._s);
      // Draw only live entries. Old transforms stay outside the active range.
      s.slot = count;
      this.mesh.setMatrixAt(count++, this._m);
      this.dirty = true;
    }
    this.mesh.count = count;
    // Keep pending writes across an interrupted tick until the upload is queued.
    if (this.dirty) this.upload(count);
    this.dirty = false;
  }
}

export class Effects {
  constructor(game) {
    this.game = game;
    const scene = game.renderer.scene;
    this.scene = scene;
    this.smokeTex = smokeAtlas();
    this.glow = glowTex();

    this.smoke = new ParticleSystem(scene, { max: 900, texture: this.smokeTex, atlas: 4, lit: true, wind: 0.3, soft: true });
    // Strike dust keeps the atlas's own falloff: dense cores, see-through rims.
    this.dust = new ParticleSystem(scene, { max: 900, texture: this.smokeTex, atlas: 4, lit: true, wind: 0.25, soft: true, solid: 0 });
    this.sparks = new ParticleSystem(scene, { max: 800, texture: this.glow, blending: THREE.AdditiveBlending, stretch: true });
    this.flashes = new ParticleSystem(scene, { max: 64, texture: muzzleFlashAtlas(), atlas: 2, pulse: true, blending: THREE.AdditiveBlending });
    this.debris = new ParticleSystem(scene, { max: 500, texture: this.glow, lit: true });
    this.blood = new ParticleSystem(scene, { max: 500, texture: this.smokeTex, atlas: 4 });
    this.fire = new ParticleSystem(scene, { max: 400, texture: blastTexture(), atlas: 2, blending: THREE.AdditiveBlending });
    // Velocity-stretched lit streaks: grit, splinters, fibres, soil and
    // droplets. Same program as the lit puffs (stretch is a uniform).
    this.shards = new ParticleSystem(scene, { max: 600, texture: this.glow, lit: true, stretch: 0.55 });
    // Long-lived blast haze (Aftermath.js): few, large, slow cards.
    this.haze = new ParticleSystem(scene, { max: 144, texture: this.smokeTex, atlas: 4, lit: true, soft: true });
    this.litPools = [this.smoke, this.dust, this.debris, this.shards, this.haze];
    // Timed spawners: a blast's smoulder and settling dust (fixed cap).
    this.emitters = [];
    this._tint = [1, 1, 1];
    this._baseTint = [1, 1, 1];
    this._baseWind = 1;

    // Tracers: velocity-stretched additive quads.
    this.tracerTex = tracerTex();
    this.tracers = [];
    const tgeo = new THREE.PlaneGeometry(1, 1);
    tgeo.translate(0.5, 0, 0);
    this.tracerMat = new THREE.MeshBasicMaterial({
      map: this.tracerTex, color: new THREE.Color(1.0, 0.75, 0.45).multiplyScalar(6), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    this.tracerMesh = new THREE.InstancedMesh(tgeo, this.tracerMat, 256);
    this.tracerMesh.count = 0;
    this.uploadTracers = instanceUpdates(this.tracerMesh.instanceMatrix);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.renderOrder = 13;
    scene.add(this.tracerMesh);

    // Decals.
    const holeC = bulletHoleTextures('concrete'), holeM = bulletHoleTextures('metal'), holeW = bulletHoleTextures('wood'), holeD = bulletHoleTextures('dirt');
    const decalMat = (t, rough = 0.9, metal = 0) => new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(1.5, 1.5), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: rough, metalness: metal,
    });
    this.decals = {
      // Ring buffers: the oldest mark is reused once a pool is full.
      concrete: new DecalPool(scene, decalMat(holeC), 240, [0.075, 0.11], 2),
      // Tiles 0-1 dents, 2-3 punched holes (ImpactLook plan.frame).
      metal: new DecalPool(scene, decalMat(holeM, 0.32, 0.85), 140, [0.035, 0.055], 2),
      wood: new DecalPool(scene, decalMat(holeW), 120, [0.05, 0.08], 2),
      dirt: new DecalPool(scene, decalMat(holeD, 1), 100, [0.07, 0.11], 2),
      blood: new DecalPool(scene, new THREE.MeshStandardMaterial({
        map: bloodTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.3,
      }), 60, [0.4, 0.9]),
      scorch: new DecalPool(scene, new THREE.MeshStandardMaterial({
        map: scorchTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1,
      }), 32, [2.5, 3.5]),
    };
    this.shells = new ShellPool(scene, game.physics, game.audio);

    // Pool of point lights for muzzle flashes / explosions (avoid shader recompiles: fixed count).
    this.lights = [];
    // Perf: every PointLight costs every lit fragment even at intensity 0 — pool size by quality (Low 2, else 4).
    const nLights = (game.settings?.quality ?? 2) === 0 ? 2 : 4;
    for (let i = 0; i < nLights; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 9, 2);
      l.castShadow = false;
      scene.add(l);
      this.lights.push({ light: l, life: 0, max: 1, intensity: 0 });
    }
    this.nextLight = 0;
  }

  /** Start a clean match without replacing any pooled GPU resources. */
  reset() {
    for (const sys of [this.smoke, this.dust, this.sparks, this.flashes, this.debris, this.blood, this.fire, this.shards, this.haze]) {
      sys.count = sys.geo.instanceCount = 0;
    }
    this.emitters.length = 0;
    this.tracers.length = this.tracerMesh.count = 0;
    for (const decal of Object.values(this.decals)) decal.next = decal.mesh.count = 0;
    this.shells.reset();
    this.nextLight = 0;
    for (const L of this.lights) {
      L.life = L.intensity = L.light.intensity = 0;
      L.max = 1;
      L.light.userData.vmIgnore = false;
    }
    // Restore any steady room lights displaced by the outgoing match.
    this.game.lightPool?.update(0);
  }

  flashLight(pos, intensity = 30, dur = 0.06, { color = 0xffaa55, range = 9, worldOnly = false } = {}) {
    const L = this.lights[this.nextLight];
    this.nextLight = (this.nextLight + 1) % this.lights.length;
    L.light.position.copy(pos);
    L.light.color.set(color);
    L.light.distance = range;
    // The local player already gets a camera-space fill. Reset on every slot reuse.
    L.light.userData.vmIgnore = worldOnly;
    L.light.userData.transient = true;
    L.light.userData._poolOn = false; // a busy slot can be reused before its previous pulse ends
    L.life = 0; L.max = dur; L.intensity = intensity;
    L.light.intensity = intensity;
  }

  /** World-space muzzle flash (bots / third person). */
  muzzleFlash(pos, dir, scale = 1, suppressed = false, muzzle) {
    const profile = flashProfile(muzzle);
    this._light?.(pos);
    if (!suppressed && profile.light) {
      const size = scale * profile.width;
      this.flashes.spawn({ x: pos.x, y: pos.y, z: pos.z, life: 0.05, size0: 0.35 * size, size1: 0.5 * size, color: [3, 2.4, 1.6] });
      this.flashLight(pos.clone().addScaledVector(dir, 0.2), 25 * scale * profile.light, 0.05);
    }
    for (let i = 0; i < 2; i++) {
      this.smoke.spawn({
        x: pos.x + dir.x * 0.1, y: pos.y + dir.y * 0.1, z: pos.z + dir.z * 0.1,
        vx: dir.x * rand(0.5, 1.5) + rand(-0.2, 0.2), vy: dir.y * 1 + rand(0.1, 0.4), vz: dir.z * rand(0.5, 1.5) + rand(-0.2, 0.2),
        life: rand(0.6, 1.2), size0: 0.08, size1: 0.5, alpha: 0.08, drag: 2.5, gravity: -0.3, color: [0.9, 0.9, 0.9],
      });
    }
    this._light?.(null);
  }

  /**
   * Light and wind for the lit pools' next spawns: those at p, or (null)
   * the camera's, which spawns from other modules (glass, the player's
   * muzzle smoke) use.
   */
  _light(p) {
    const t = p && this.game.level ? fxLightAt(this.game, p, this._tint) : this._baseTint;
    const w = p && this.game.level ? (outdoorsAt(this.game, p) ? 1 : 0) : this._baseWind;
    for (const sys of this.litPools) {
      sys.tint[0] = t[0]; sys.tint[1] = t[1]; sys.tint[2] = t[2];
      sys.windScale = w;
    }
    return t;
  }

  tracer(from, to, speed = 600, width = 0.025) {
    const dir = to.clone().sub(from);
    const len = dir.length();
    if (len < 0.5) return;
    dir.divideScalar(len);
    this.tracers.push({ from: from.clone(), dir, len, d: 0, speed, width });
  }

  /** Floor height under a point (one raycast per effect, used for debris bounce). */
  _floorAt(p) {
    _o.set(p.x, p.y + 0.05, p.z);
    const hit = this.game.physics.raycast(_o, _down, 6, G.WORLD);
    return hit ? hit.point.y + 0.01 : p.y - 6;
  }

  /**
   * A round striking a surface. opts: weight ('light' | 'medium' | 'heavy'
   * metal, Audio.metalWeight), ricochet (Game.onBulletImpact's shared
   * decision), exit (the round leaving the far face). See ImpactLook.js.
   */
  impact(point, normal, surface = 'concrete', dir = null, opts) {
    const n = normal;
    const p = point;
    const refl = _refl.copy(dir ?? n);
    if (dir) refl.reflect(n);
    if (surface === 'flesh') {
      // Red mist + a few heavy droplets.
      for (let i = 0; i < 4; i++) {
        this.blood.spawn({
          x: p.x, y: p.y, z: p.z,
          vx: (dir?.x ?? 0) * rand(0.5, 2) + rand(-0.6, 0.6), vy: rand(-0.2, 0.9), vz: (dir?.z ?? 0) * rand(0.5, 2) + rand(-0.6, 0.6),
          life: rand(0.25, 0.5), size0: 0.06, size1: rand(0.35, 0.55), alpha: 0.75, color: [0.42, 0.02, 0.02], drag: 5, gravity: 1.5,
        });
      }
      for (let i = 0; i < 5; i++) {
        this.debris.spawn({
          x: p.x, y: p.y, z: p.z,
          vx: (dir?.x ?? 0) * rand(1, 3) + rand(-1, 1), vy: rand(0, 2), vz: (dir?.z ?? 0) * rand(1, 3) + rand(-1, 1),
          life: rand(0.3, 0.6), size0: rand(0.01, 0.02), alpha: 1, color: [0.3, 0.01, 0.01], gravity: 9.8, drag: 0.4,
        });
      }
      return;
    }
    if (surface === 'shield') {
      // A spawn-protected body turns the round aside: a pale flash and a few
      // cold sparks, with no blood or decal.
      this.flashes.spawn({ x: p.x + n.x * 0.05, y: p.y + n.y * 0.05, z: p.z + n.z * 0.05, life: 0.06, size0: 0.22, size1: 0.1, color: [1.6, 2.2, 3] });
      for (let i = 0; i < 4; i++) {
        this.sparks.spawn({
          x: p.x, y: p.y, z: p.z, vx: n.x * 2 + rand(-1.2, 1.2), vy: rand(0.2, 1.6), vz: n.z * 2 + rand(-1.2, 1.2),
          life: rand(0.08, 0.18), size0: 0.008, alpha: 1, color: [1.6, 2.4, 3.6], gravity: 4, drag: 3,
        });
      }
      return;
    }
    this._strike(point, normal, surface, dir, opts);
  }

  _strike(p, n, surface, dir, { weight = 'medium', ricochet = false, exit = false } = {}) {
    const dn = dir ? dir.dot(n) : -1;
    const plan = impactPlan(surface, { dn, weight, exit, ricochet });
    const { look: L, name, graze } = plan;
    // Off the face, or on through it for an exit, where the normal is the path.
    const refl = exit && dir ? _refl.copy(dir) : _refl.copy(dir ?? _o.copy(n).negate()).reflect(n);
    if (plan.decal) this.decals[plan.decal].add(p, n, plan.size, { frame: plan.frame, along: dir, stretch: plan.stretch });
    const lit = this._light(p);
    const floor = n.y > 0.7 ? p.y + 0.01 : this._floorAt(p);
    const ox = p.x + n.x * 0.03, oy = p.y + n.y * 0.03, oz = p.z + n.z * 0.03;
    // The ejecta cone opens along the normal head-on and leans toward the
    // reflection as the round skims the face.
    const axis = _axis.copy(n).multiplyScalar(1 - 0.6 * graze).addScaledVector(refl, 0.25 + 0.75 * graze).normalize();
    const cone = (spread, out) => out.set(axis.x + rand(-spread, spread), axis.y + rand(-spread, spread), axis.z + rand(-spread, spread)).normalize();

    // Puffs fade out toward the struck face rather than being cut by it.
    const plane = [n.x, n.y, n.z, n.x * p.x + n.y * p.y + n.z * p.z];
    // Steel throws a brief wisp of paint and lead; timber a short fibrous puff.
    const fast = name === 'metal' ? 0.6 : name === 'wood' ? 0.85 : name === 'dirt' ? 1.1 : 1;
    // 1. The jet (slow-motion range footage): pulverised material blown out of
    // the hole along the ejecta cone in a few ms. Many small cards, each
    // starting just off the face, stop hard, bloom and turn, and are mostly
    // gone within half a second; the front-loaded fade does the thinning.
    for (let i = 0; i < L.burst * 2; i++) {
      const s = rand(2.5, 6.5), off = rand(0.03, 0.08);
      cone(0.4, _d);
      this.dust.spawn({
        x: p.x + _d.x * off, y: p.y + _d.y * off, z: p.z + _d.z * off, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s,
        life: rand(0.35, 0.6) * fast, ease: 1.6, size0: 0.05, size1: rand(0.28, 0.48), alpha: Math.min(0.75, L.alpha * 2.1),
        color: L.dust, drag: 8, gravity: 0.1, rotV: rand(-3, 3), plane, soft: 0.08,
      });
    }
    // 2. What hangs: a few larger, very thin cards that billow away from the
    // face (out along the normal and the reflection), curl and drift off on
    // the air, and are gone in a second or two.
    const hang = L.hang + (exit ? 1 : 0);
    for (let i = 0; i < hang; i++) {
      const s = rand(0.4, 1.1), r = rand(0.1, 0.5), off = rand(0.08, 0.14);
      this.dust.spawn({
        x: p.x + n.x * off, y: p.y + n.y * off, z: p.z + n.z * off,
        vx: n.x * s + refl.x * r + rand(-0.2, 0.2), vy: n.y * s + refl.y * r + rand(0, 0.25), vz: n.z * s + refl.z * r + rand(-0.2, 0.2),
        life: rand(1.2, 2) * fast, ease: 1.4, fadeIn: 0.1, size0: 0.12, size1: rand(0.5, 0.9), alpha: L.alpha * 0.45,
        color: L.dust, drag: 2.5, gravity: name === 'dirt' ? 0.3 : 0.03, rotV: rand(-1, 1), plane, soft: 0.18,
      });
    }
    // Soil throws a narrow column straight up out of the ground.
    if (name === 'dirt' || name === 'water') {
      for (let i = 0; i < (name === 'dirt' ? 3 : 2); i++) {
        this.dust.spawn({
          x: p.x, y: p.y + 0.04, z: p.z, vx: n.x * 1.2 + rand(-0.3, 0.3), vy: rand(2, 3.8), vz: n.z * 1.2 + rand(-0.3, 0.3),
          life: rand(0.45, 0.8), ease: 1.5, size0: 0.05, size1: name === 'dirt' ? 0.32 : 0.22, alpha: name === 'dirt' ? 0.5 : 0.35,
          color: L.dust, drag: 3, gravity: 5, rotV: rand(-2, 2), plane, soft: 0.08,
        });
      }
    }
    // 3. Chips, crumbs and clods: they fall and bounce on the floor below.
    const chips = L.chips + (plan.spall ? 2 : 0);
    for (let i = 0; i < chips; i++) {
      const s = rand(1.5, 4.2);
      cone(0.75, _d);
      const clod = name === 'dirt', flake = plan.spall && i < 2;
      this.debris.spawn({
        x: ox, y: oy, z: oz, vx: _d.x * s, vy: _d.y * s + rand(0.4, 1.8), vz: _d.z * s,
        life: rand(0.7, 1.4), size0: (flake ? rand(0.03, 0.045) : clod ? rand(0.018, 0.034) : rand(0.009, 0.02)),
        alpha: 1, color: L.chip, gravity: 9.8, drag: 0.6, collide: floor, rotV: rand(-12, 12),
      });
    }
    // 4. Streaks: grit off masonry, splinters and fibre off wood, soil, droplets.
    for (let i = 0; i < L.shards; i++) {
      let s, size, life, grav = 9.8, drag = 1, spread = 0.55, alpha = 1;
      if (name === 'wood') { s = rand(2, 6); size = rand(0.018, 0.032); life = rand(0.6, 1.1); drag = 1.4; spread = 0.7; }
      else if (name === 'soft') { s = rand(0.5, 1.6); size = rand(0.008, 0.014); life = rand(1, 1.8); grav = 0.7; drag = 4; spread = 0.9; alpha = 0.8; }
      else if (name === 'dirt') { s = rand(2.5, 5.5); size = rand(0.012, 0.022); life = rand(0.4, 0.8); spread = 0.35; }
      else if (name === 'water') { s = rand(2.5, 6); size = rand(0.012, 0.026); life = rand(0.5, 0.95); drag = 0.4; spread = 0.25; alpha = 0.7; }
      else { s = rand(3, 8); size = rand(0.007, 0.013); life = rand(0.3, 0.65); }
      cone(spread, _d);
      // Columns rise from the ground, not along the cone.
      if (name === 'dirt' || name === 'water') { _d.y = Math.max(_d.y, 0.8); _d.normalize(); }
      this.shards.spawn({
        x: ox, y: oy, z: oz, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s,
        life, size0: size, alpha, color: L.grit, gravity: grav, drag, collide: floor,
      });
    }
    // Wood sheds a few slow fibres that hang a moment.
    if (name === 'wood') {
      for (let i = 0; i < 3; i++) {
        this.shards.spawn({
          x: ox, y: oy, z: oz, vx: n.x * rand(0.4, 1) + rand(-0.4, 0.4), vy: rand(0, 0.6), vz: n.z * rand(0.4, 1) + rand(-0.4, 0.4),
          life: rand(1, 1.8), size0: 0.009, alpha: 0.85, color: L.grit, gravity: 0.6, drag: 4,
        });
      }
    }
    // 5. Sparks: a short, hot fan off steel, tighter along the reflection at a graze.
    const spread = 0.8 - 0.5 * graze;
    for (let i = 0; i < plan.sparks; i++) {
      const s = rand(3, 10) * (1 + 0.6 * graze);
      _d.set(refl.x + rand(-spread, spread), refl.y + rand(-spread * 0.4, spread), refl.z + rand(-spread, spread)).normalize();
      this.sparks.spawn({
        x: p.x, y: p.y, z: p.z, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s,
        life: rand(0.12, 0.42), size0: rand(0.007, 0.012), alpha: 1, color: SPARK, gravity: 9.8, drag: 1.5, collide: floor,
      });
    }
    // 6. Ricochet: the round leaves along the reflection as a fast hot streak.
    if (plan.ricochet) {
      _ric.copy(refl);
      _ric.x += rand(-0.2, 0.2); _ric.y += rand(0, 0.15); _ric.z += rand(-0.2, 0.2);
      _ric.normalize();
      const s = rand(32, 46);
      this.sparks.spawn({
        x: p.x + n.x * 0.02, y: p.y + n.y * 0.02, z: p.z + n.z * 0.02, vx: _ric.x * s, vy: _ric.y * s, vz: _ric.z * s,
        life: rand(0.06, 0.1), size0: 0.014, alpha: 1, color: [5, 3.1, 1.5], gravity: 2, drag: 0.4,
      });
      for (let i = 0; i < 3; i++) {
        const k = rand(6, 14);
        _d.set(_ric.x + rand(-0.25, 0.25), _ric.y + rand(-0.1, 0.3), _ric.z + rand(-0.25, 0.25)).normalize();
        this.sparks.spawn({
          x: p.x, y: p.y, z: p.z, vx: _d.x * k, vy: _d.y * k, vz: _d.z * k,
          life: rand(0.06, 0.16), size0: 0.008, alpha: 1, color: SPARK, gravity: 9.8, drag: 1.5, collide: floor,
        });
      }
    }
    // 7. A tiny hot flash on hard faces; glass catches a cold glint.
    if (L.flash) {
      const size = name === 'metal' ? 0.13 + 0.06 * graze : name === 'glass' ? 0.06 : 0.07 + 0.04 * graze;
      this.flashes.spawn({ x: ox, y: oy, z: oz, life: 0.045, size0: size, size1: size * 0.4, color: L.flash });
    }
    if (name === 'glass') {
      for (let i = 0; i < 2; i++) {
        this.sparks.spawn({
          x: p.x, y: p.y, z: p.z, vx: refl.x * rand(1, 3) + rand(-0.6, 0.6), vy: rand(0.2, 1.4), vz: refl.z * rand(1, 3) + rand(-0.6, 0.6),
          life: rand(0.08, 0.16), size0: 0.006, alpha: 1, color: [2.2, 2.5, 2.8], gravity: 9.8, drag: 2,
        });
      }
    }
    // Sparks light what is round them for a frame or two (the pooled lights).
    if (plan.sparks >= 4 || (plan.ricochet && name !== 'dirt')) {
      this.flashLight(_o.copy(p).addScaledVector(n, 0.12), 2.5 + 0.35 * plan.sparks, 0.05, { color: 0xffb060, range: 2.5 + graze });
    }
    this._light(null);
    return lit;
  }

  /**
   * A frag grenade's detonation (see Aftermath.js for the references): a
   * flash of a few milliseconds and a small flame, a grey-brown cloud of
   * dust and soot that blooms outward, debris, then a dark haze that
   * lingers, drifts with the wind and thins; scorches on the ground and
   * nearby walls, a little smoulder and dust settling out.
   */
  explosion(pos) {
    const { x, y, z } = pos;
    const hit = this.game.physics.raycast(_o.copy(pos).setY(y + 0.1), _down, 6, G.WORLD);
    const floor = hit ? hit.point.y + 0.01 : false;
    const grounded = hit && hit.normal.y > 0.5 && y - floor < 1.25;
    const soil = grounded && /dirt|ground|grass|gravel|sand|mud/.test(hit.data?.surface ?? '');
    // The ground: blast cards fade out toward it instead of cutting into it.
    const gp = grounded ? [hit.normal.x, hit.normal.y, hit.normal.z, hit.normal.dot(hit.point)] : null;
    this._light(pos);

    // A short, warm reflection on the environment and one white-hot core.
    this.flashLight(_o.copy(pos).setY(y + 0.48), 210, 0.12, { color: 0xffb070, range: 14 });
    this.flashes.spawn({ x, y: y + 0.38, z, life: 0.07, size0: 1.7, size1: 2.9, color: [7, 5.6, 3.8] });

    // Little visible flame: a few hot tongues gone within a tenth of a second.
    const phase = rand(0, 2 * Math.PI);
    for (let i = 0; i < 6; i++) {
      const a = phase + i * 2.4, s = rand(3, 6);
      this.fire.spawn({
        x, y: y + 0.24, z, vx: Math.cos(a) * s, vy: rand(1.2, 4), vz: Math.sin(a) * s, drag: 6, rotV: rand(-1.6, 1.6),
        life: rand(0.07, 0.15), fadeIn: 0.05, size0: 0.3, size1: rand(0.85, 1.25), alpha: 0.8, color: [3.4, 1.3, 0.35],
      });
    }
    // The blast cloud: grey-brown dust and dirty soot shoved outward,
    // stopping hard and billowing, the upper lobes rising through the skirt.
    for (let i = 0; i < 12; i++) {
      const a = phase + i * 2.4, high = i % 3 === 0;
      const speed = high ? rand(1, 3) : rand(3.5, 6.5);
      const vx = Math.cos(a) * speed, vz = Math.sin(a) * speed;
      const vy = high ? rand(4, 6.5) : rand(1, 3.2);
      this.smoke.spawn({
        x, y: y + 0.26, z, vx, vy, vz, rotV: rand(-0.6, 0.6), plane: gp, soft: 0.45,
        // Long lives: the linear fade keeps the cloud dense for its first seconds.
        life: high ? rand(5, 6.5) : rand(3.6, 5), fadeIn: 0.04, drag: 2.6, gravity: -0.4,
        size0: 1.3, size1: high ? rand(3.6, 4.4) : rand(3, 3.6), alpha: 0.85,
        color: high ? [0.13, 0.12, 0.11] : [0.32, 0.28, 0.225],
      });
    }

    // Fans of dust stay low and spread past the cloud. Only attach these
    // and the ground scorch to a nearby upward-facing surface.
    if (grounded) {
      this.decals.scorch.add(hit.point, hit.normal);
      for (let i = 0; i < 14; i++) {
        const a = phase + (i + rand(-0.42, 0.42)) * Math.PI / 7;
        const s = rand(4, 10);
        this.dust.spawn({
          x, y: floor + 0.15, z, vx: Math.cos(a) * s, vy: rand(0.3, 1.3), vz: Math.sin(a) * s,
          life: rand(1.3, 2.4), drag: 2.7, rotV: rand(-1, 1), fadeIn: 0.045, plane: gp, soft: 0.2,
          size0: 0.35, size1: rand(1.65, 2.5), alpha: 0.6, color: soil ? [0.4, 0.33, 0.25] : [0.42, 0.38, 0.33],
        });
      }
    }
    for (const w of wallScorches(this.game.physics, pos)) this.decals.scorch.add(w.point, w.normal, w.size);

    // Dark flecks and clods fall back down; a few hot fragments streak at night.
    for (let i = 0; i < (soil ? 26 : 18); i++) {
      const a = rand(0, 2 * Math.PI), s = rand(2, 7);
      this.debris.spawn({
        x, y: y + 0.18, z, vx: Math.cos(a) * s, vy: rand(1.3, 8.5), vz: Math.sin(a) * s,
        life: rand(0.65, 1.65), size0: rand(0.05, 0.12), color: soil ? [0.12, 0.09, 0.065] : [0.07, 0.06, 0.05],
        gravity: 9.8, drag: 0.5, collide: floor,
      });
    }
    for (let i = 0; i < 14; i++) {
      const a = rand(0, 2 * Math.PI), s = rand(6, 16);
      this.sparks.spawn({
        x, y: y + 0.2, z, vx: Math.cos(a) * s, vy: rand(0.5, 8), vz: Math.sin(a) * s,
        life: rand(0.1, 0.38), size0: rand(0.025, 0.045), size1: 0.015, color: [6, 2.8, 0.56],
        gravity: 9.8, drag: 2, collide: floor,
      });
    }

    // The aftermath: a long dark haze, then smoulder and settling dust.
    for (const o of hazeSpawns(pos, floor === false ? null : floor)) this.haze.spawn(gp ? Object.assign(o, { plane: gp, soft: 0.5 }) : o);
    const ground = grounded ? hit.point : null;
    this._emit({
      x, y: ground ? ground.y + 0.05 : y, z, until: AFTERMATH.settle, every: AFTERMATH.settleEvery,
      smoulder: ground ? AFTERMATH.smoulder : 0, wind: this.haze.windScale, tint: this._tint.slice(), floor, plane: gp,
    });
    if (ground) {
      for (let i = 0; i < AFTERMATH.embers; i++) {
        const a = rand(0, 2 * Math.PI), d = rand(0.1, 0.9);
        this.sparks.spawn({
          x: x + Math.cos(a) * d, y: ground.y + 0.02, z: z + Math.sin(a) * d, life: rand(1.2, 2.6),
          size0: rand(0.018, 0.03), size1: 0.01, alpha: 1, color: [1.1, 0.34, 0.08],
        });
      }
    }
    this._light(null);
  }

  // Timed spawners for a blast's aftermath. Fixed cap: the oldest goes.
  _emit(e) {
    if (this.emitters.length >= MAX_EMITTERS) this.emitters.shift();
    e.t = 0; e.acc = 0; e.wisp = 0;
    this.emitters.push(e);
  }

  _runEmitters(dt) {
    const list = this.emitters;
    if (!list.length) return;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      e.t += dt; e.acc += dt; e.wisp += dt;
      if (e.t >= Math.max(e.until, e.smoulder)) { list.splice(i, 1); continue; }
      if (e.acc < e.every || dt > 0.25) continue;
      e.acc %= e.every;
      const wisp = e.wisp >= AFTERMATH.wispEvery;
      if (wisp) e.wisp %= AFTERMATH.wispEvery;
      for (const sys of this.litPools) { sys.tint[0] = e.tint[0]; sys.tint[1] = e.tint[1]; sys.tint[2] = e.tint[2]; sys.windScale = e.wind; }
      const fade = 1 - e.t / Math.max(e.until, e.smoulder);
      // Fine dust drifting down out of the cloud.
      if (e.t < e.until) {
        const a = rand(0, 2 * Math.PI), d = rand(0.3, 2.4);
        this.dust.spawn({
          x: e.x + Math.cos(a) * d, y: e.y + rand(1.2, 2.8), z: e.z + Math.sin(a) * d,
          vx: rand(-0.1, 0.1), vy: rand(-0.35, -0.12), vz: rand(-0.1, 0.1), life: rand(2.6, 3.8), fadeIn: 0.25,
          size0: 0.35, size1: rand(0.8, 1.3), alpha: 0.11 * fade, color: [0.46, 0.42, 0.37], drag: 0.8, gravity: 0.03,
          plane: e.plane, soft: 0.3,
        });
      }
      // Dirty dark smoke rising off the scorch (burnt filler and debris).
      if (wisp && e.t < e.smoulder) {
        const a = rand(0, 2 * Math.PI), d = rand(0, 0.7);
        this.haze.spawn({
          x: e.x + Math.cos(a) * d, y: e.y + 0.08, z: e.z + Math.sin(a) * d,
          vx: rand(-0.08, 0.08), vy: rand(0.25, 0.5), vz: rand(-0.08, 0.08), life: rand(2.4, 3.6), fadeIn: 0.2,
          size0: 0.35, size1: rand(1.4, 2.2), alpha: 0.6 + 0.4 * fade, color: [0.1, 0.094, 0.088],
          drag: 0.6, gravity: -0.35, rotV: rand(-0.4, 0.4), wind: 0.3, plane: e.plane, soft: 0.3,
        });
      }
    }
    this._light(null);
  }

  update(dt, camera) {
    // Particle lighting tint follows scene ambience a bit.
    const fog = this.scene.fog;
    for (const sys of this.litPools) {
      if (fog) { sys.mat.uniforms.fogColor.value.copy(fog.color); sys.mat.uniforms.fogDensity.value = fog.density ?? 0; }
    }
    // The map's wind (Ambience) carries the lit puffs; the camera's light
    // stands for spawns from other modules until the next effect sets its own.
    const wind = this.game.ambience?.wind ?? null;
    for (const sys of this.litPools) sys.windV = wind;
    if (camera && this.game.level) {
      fxLightAt(this.game, camera.position, this._baseTint);
      this._baseWind = outdoorsAt(this.game, camera.position) ? 1 : 0;
      this._light(null);
    }
    this._runEmitters(dt);
    this.smoke.update(dt); this.dust.update(dt); this.sparks.update(dt); this.flashes.update(dt);
    this.debris.update(dt); this.blood.update(dt); this.fire.update(dt);
    this.shards.update(dt); this.haze.update(dt);
    this.shells.update(dt);

    for (const L of this.lights) {
      if (L.light.intensity <= 0) continue;
      // Integrate the linear pulse across this frame, including a partial tail.
      const remaining = L.max - L.life;
      L.life += dt;
      if (remaining <= 0 || dt > 0.1) L.light.intensity = 0;
      else if (dt > 0) {
        const span = Math.min(dt, remaining);
        L.light.intensity = L.intensity * (remaining - 0.5 * span) / L.max * (span / dt);
      }
    }

    // Tracers: segment of length ~ speed*0.04 sliding along path, camera-facing ribbon.
    const m = _tm, q = _tq, s = _ts;
    const camPos = camera.position;
    let n = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.d += t.speed * dt;
      if (t.d - Math.min(t.len, 14) > t.len) { this.tracers.splice(i, 1); continue; }
      if (n >= 256) continue;
      const segLen = Math.min(t.speed * 0.035, 14);
      const head = Math.min(t.d, t.len), tail = Math.max(0, t.d - segLen);
      if (head - tail < 0.01) continue;
      const start = _ta.copy(t.from).addScaledVector(t.dir, tail);
      // Orient: x along dir, plane faces camera.
      const mid = _tmid.copy(start).addScaledVector(t.dir, (head - tail) / 2);
      const toCam = _tc.copy(camPos).sub(mid).normalize();
      const yAxis = _tb.crossVectors(toCam, t.dir).normalize();
      const zAxis = toCam.crossVectors(t.dir, yAxis).normalize();
      m.makeBasis(t.dir, yAxis, zAxis);
      q.setFromRotationMatrix(m);
      const dist = mid.distanceTo(camPos);
      s.set(head - tail, t.width * Math.max(1, dist * 0.04), 1);
      m.compose(start, q, s);
      this.tracerMesh.setMatrixAt(n++, m);
    }
    this.tracerMesh.count = n;
    this.uploadTracers(n);
  }
}

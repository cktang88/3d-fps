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

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _refl = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
const _tm = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _ts = new THREE.Vector3(), _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tc = new THREE.Vector3(), _tmid = new THREE.Vector3();

// Per-surface impact look: dust colour/amount, chip colour/count.
const SURF = {
  concrete: { color: [0.72, 0.7, 0.66], chip: [0.42, 0.41, 0.39], puffs: 4, puffSpeed: 1, alpha: 0.32, size: 1, life: 1, grav: 0.15, chips: 5, chipSize: 1 },
  brick: { color: [0.66, 0.46, 0.38], chip: [0.42, 0.22, 0.16], puffs: 4, puffSpeed: 1, alpha: 0.34, size: 1, life: 1, grav: 0.15, chips: 6, chipSize: 1.1 },
  plaster: { color: [0.86, 0.85, 0.82], chip: [0.8, 0.79, 0.76], puffs: 5, puffSpeed: 1.1, alpha: 0.38, size: 1.1, life: 1.1, grav: 0.1, chips: 5, chipSize: 0.9 },
  wood: { color: [0.55, 0.43, 0.3], chip: [0.45, 0.32, 0.2], puffs: 2, puffSpeed: 0.8, alpha: 0.25, size: 0.8, life: 0.8, grav: 0.3, chips: 7, chipSize: 1.3 },
  metal: { color: [0.6, 0.6, 0.6], chip: [0.3, 0.3, 0.3], puffs: 1, puffSpeed: 0.6, alpha: 0.18, size: 0.6, life: 0.6, grav: 0.1, chips: 0, chipSize: 1 },
  dirt: { color: [0.5, 0.42, 0.32], chip: [0.3, 0.24, 0.17], puffs: 4, puffSpeed: 1.2, alpha: 0.42, size: 1.1, life: 1, grav: 0.8, chips: 7, chipSize: 1.2 },
  glass: { color: [0.85, 0.9, 0.92], chip: [0.7, 0.8, 0.85], puffs: 1, puffSpeed: 0.5, alpha: 0.12, size: 0.5, life: 0.5, grav: 0.1, chips: 8, chipSize: 0.8 },
  fabric: { color: [0.55, 0.5, 0.42], chip: [0.4, 0.36, 0.3], puffs: 3, puffSpeed: 0.8, alpha: 0.3, size: 0.9, life: 1, grav: 0.4, chips: 2, chipSize: 0.8 },
  foliage: { color: [0.35, 0.42, 0.25], chip: [0.2, 0.3, 0.12], puffs: 2, puffSpeed: 0.6, alpha: 0.2, size: 0.8, life: 0.8, grav: 0.5, chips: 6, chipSize: 1.2 },
};

// Bound the spark shader's full quad before near-camera shrink. The projected
// speed in either view cannot exceed the magnitude of its world velocity.
function sparkRadius(size, speed) {
  const width = size * 0.35, length = size + speed * 0.03;
  return 0.5 * Math.sqrt(width * width + length * length);
}

/**
 * GPU-instanced camera-facing particle system. All per-particle state lives in typed arrays;
 * one draw call per system. Supports atlas frames, rotation, size/alpha over life, gravity, drag,
 * optional velocity-stretched rendering (sparks).
 */
class ParticleSystem {
  constructor(scene, { max = 1500, texture, atlas = 1, blending = THREE.NormalBlending, stretch = false, lit = false, depthWrite = false, pulse = false }) {
    this.max = max;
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

    const geo = particleGeometry(max, stretch);
    this.geo = geo;
    this.upload = instanceUpdates(geo.attributes.iPos.data);

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture },
        atlas: { value: atlas },
        stretch: { value: stretch ? 1 : 0 },
        ambient: { value: new THREE.Color(1, 1, 1) },
        fogColor: { value: new THREE.Color() },
        fogDensity: { value: 0 },
      },
      vertexShader: /* glsl */`
        attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iCol; attribute vec3 iMisc;
        uniform float stretch;
        varying vec2 vUv; varying vec4 vCol; varying float vFog;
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
            float len = size + l * 0.03;
            mv.xy += dir * corner.y * len + perp * corner.x * size * 0.35;
          } else {
            float c = cos(rot), s = sin(rot);
            mv.xy += mat2(c, s, -s, c) * corner * size;
          }
          gl_Position = projectionMatrix * mv;
          float fx = mod(frame, atlas), fy = floor(frame / atlas);
          vUv = (uv + vec2(fx, atlas - 1.0 - fy)) / atlas;
          vFog = -mv.z;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 ambient; uniform vec3 fogColor; uniform float fogDensity;
        varying vec2 vUv; varying vec4 vCol; varying float vFog;
        void main() {
          vec4 t = texture2D(map, vUv);
          vec4 c = vec4(t.rgb * vCol.rgb * ambient, t.a * vCol.a);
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
    const c = o.color || [1, 1, 1];
    this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2];
    this.alpha0[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.frame[i] = o.frame ?? ((Math.random() * this.atlas * this.atlas) | 0);
    this.fadeIn[i] = o.fadeIn ?? 0;
    this.collide[i] = o.collide !== undefined && o.collide !== false ? 1 : 0;
    this.floor[i] = typeof o.collide === 'number' ? o.collide : -1e9;
  }

  update(dt, groundY = null) {
    let n = this.count;
    // Short flashes contribute through their last partial frame. Larger
    // time jumps than the game's frame cap are fast-forwards.
    const pulse = this.pulse && dt > 0 && dt <= 0.1;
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
      if (this.collide[i] && this.p[i * 3 + 1] < this.floor[i]) {
        // Bounce on the floor captured at spawn (cheap, no per-frame raycasts).
        this.p[i * 3 + 1] = this.floor[i];
        this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.45; this.v[i * 3 + 2] *= 0.45;
        this.rotV[i] *= 0.5;
      }
      this.rot[i] += this.rotV[i] * dt;
    }
    this.count = n;
    const { iPos, iVel, iCol, iMisc } = this.geo.attributes;
    for (let i = 0; i < n; i++) {
      let t = this.life[i] / this.maxLife[i], alpha;
      const i3 = i * 3, i4 = i * 4;
      iPos.setXYZ(i, this.p[i3], this.p[i3 + 1], this.p[i3 + 2]);
      if (iVel.isInterleavedBufferAttribute) iVel.setXYZ(i, this.v[i3], this.v[i3 + 1], this.v[i3 + 2]);
      if (pulse) {
        // Average the usual 0.7 u + 0.3 u² opacity over the frame, where u
        // is remaining life. Sample the expanding card at the midpoint.
        const step = dt / this.maxLife[i];
        const a = Math.min(1, Math.max(0, 1 - t + step)), b = Math.max(0, 1 - t);
        alpha = this.alpha0[i] * (a - b) / step * (0.35 * (a + b) + 0.1 * (a * a + a * b + b * b));
        t = 1 - (a + b) * 0.5;
      } else {
        const fi = this.fadeIn[i] > 0 ? Math.min(1, t / this.fadeIn[i]) : 1;
        alpha = this.alpha0[i] * fi * (1 - t) * (1 - t * 0.3);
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

  add(point, normal, size) {
    const s = size ?? rand(this.sizeRange[0], this.sizeRange[1]);
    this._q.setFromUnitVectors(this._z, normal);
    const spin = this._spin.setFromAxisAngle(this._z, Math.random() * Math.PI * 2);
    this._q.multiply(spin);
    this._s.set(s, s, s);
    const p = this._p.copy(point).addScaledVector(normal, 0.004 + Math.random() * 0.002);
    this._m.compose(p, this._q, this._s);
    const i = this.next;
    this.mesh.setMatrixAt(i, this._m);
    if (this.frames) this.frames.array[i] = (Math.random() * this.atlas * this.atlas) | 0;
    this.upload(i, this.mesh.count === 0);
    this.next = (this.next + 1) % this.max;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }
}

/** Brass casings with cheap custom physics (raycast bounce), instanced. */
class ShellPool {
  constructor(scene, physics, audio, max = 80) {
    this.physics = physics;
    this.audio = audio;
    const geo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 8);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.28 });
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

    this.smoke = new ParticleSystem(scene, { max: 900, texture: this.smokeTex, atlas: 4, lit: true });
    this.dust = new ParticleSystem(scene, { max: 900, texture: this.smokeTex, atlas: 4, lit: true });
    this.sparks = new ParticleSystem(scene, { max: 800, texture: this.glow, blending: THREE.AdditiveBlending, stretch: true });
    this.flashes = new ParticleSystem(scene, { max: 64, texture: muzzleFlashAtlas(), atlas: 2, pulse: true, blending: THREE.AdditiveBlending });
    this.debris = new ParticleSystem(scene, { max: 500, texture: this.glow, lit: true });
    this.blood = new ParticleSystem(scene, { max: 500, texture: this.smokeTex, atlas: 4 });
    this.fire = new ParticleSystem(scene, { max: 400, texture: blastTexture(), atlas: 2, blending: THREE.AdditiveBlending });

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
    const holeC = bulletHoleTextures('concrete'), holeM = bulletHoleTextures('metal'), holeW = bulletHoleTextures('wood');
    const decalMat = (t, rough = 0.9, metal = 0) => new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(1.5, 1.5), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: rough, metalness: metal,
    });
    this.decals = {
      concrete: new DecalPool(scene, decalMat(holeC), 220, [0.07, 0.11], 2),
      metal: new DecalPool(scene, decalMat(holeM, 0.4, 0.8), 120, [0.04, 0.06], 2),
      wood: new DecalPool(scene, decalMat(holeW), 120, [0.05, 0.08], 2),
      blood: new DecalPool(scene, new THREE.MeshStandardMaterial({
        map: bloodTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.3,
      }), 60, [0.4, 0.9]),
      scorch: new DecalPool(scene, new THREE.MeshStandardMaterial({
        map: scorchTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1,
      }), 20, [2.5, 3.5]),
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
    for (const sys of [this.smoke, this.dust, this.sparks, this.flashes, this.debris, this.blood, this.fire]) {
      sys.count = sys.geo.instanceCount = 0;
    }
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
    if (!suppressed && profile.light) {
      const size = scale * profile.width;
      this.flashes.spawn({ x: pos.x, y: pos.y, z: pos.z, life: 0.05, size0: 0.35 * size, size1: 0.5 * size, color: [3, 2.4, 1.6] });
      this.flashLight(pos.clone().addScaledVector(dir, 0.2), 25 * scale * profile.light, 0.05);
    }
    for (let i = 0; i < 2; i++) {
      this.smoke.spawn({
        x: pos.x + dir.x * 0.1, y: pos.y + dir.y * 0.1, z: pos.z + dir.z * 0.1,
        vx: dir.x * rand(0.5, 1.5) + rand(-0.2, 0.2), vy: dir.y * 1 + rand(0.1, 0.4), vz: dir.z * rand(0.5, 1.5) + rand(-0.2, 0.2),
        life: rand(0.6, 1.2), size0: 0.08, size1: 0.5, alpha: 0.12, drag: 2.5, gravity: -0.3, color: [0.9, 0.9, 0.9],
      });
    }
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

  impact(point, normal, surface = 'concrete', dir = null) {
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
    const decal = this.decals[surface] || this.decals.concrete;
    if (surface !== 'glass' && surface !== 'dirt' && surface !== 'water' && surface !== 'foliage' && surface !== 'fabric') decal.add(p, n);
    else if (surface === 'dirt') this.decals.concrete.add(p, n, 0.05);

    const C = SURF[surface] || SURF.concrete;
    const floor = n.y > 0.7 ? p.y + 0.01 : this._floorAt(p);
    // Initial burst: tight, fast puff along the normal + a slower lingering cloud.
    for (let i = 0; i < C.puffs; i++) {
      const s = rand(0.6, 2.4) * C.puffSpeed;
      this.dust.spawn({
        x: p.x + n.x * 0.04, y: p.y + n.y * 0.04, z: p.z + n.z * 0.04,
        vx: n.x * s + refl.x * 0.6 + rand(-0.35, 0.35), vy: n.y * s + rand(0, 0.45), vz: n.z * s + refl.z * 0.6 + rand(-0.35, 0.35),
        life: rand(0.7, 1.6) * C.life, size0: 0.05, size1: rand(0.35, 0.7) * C.size, alpha: C.alpha, color: C.color, drag: 4, gravity: C.grav,
      });
    }
    // Dirt kicks a vertical spray.
    if (surface === 'dirt' || surface === 'foliage') {
      for (let i = 0; i < 3; i++) this.dust.spawn({ x: p.x, y: p.y + 0.02, z: p.z, vx: rand(-0.4, 0.4), vy: rand(2, 4), vz: rand(-0.4, 0.4), life: rand(0.5, 0.9), size0: 0.06, size1: 0.35, alpha: 0.5, color: C.color, drag: 3, gravity: 5 });
    }
    // Chips / splinters that bounce on the floor.
    for (let i = 0; i < C.chips; i++) {
      const s = rand(1.5, 4.5);
      this.debris.spawn({
        x: p.x + n.x * 0.02, y: p.y + n.y * 0.02, z: p.z + n.z * 0.02,
        vx: n.x * s + rand(-1.4, 1.4), vy: n.y * s + rand(0.6, 2.6), vz: n.z * s + rand(-1.4, 1.4),
        life: rand(0.6, 1.3), size0: rand(0.01, 0.022) * C.chipSize, alpha: 1, color: C.chip, gravity: 9.8, drag: 0.6, collide: floor,
      });
    }
    // Sparks: always on metal, sometimes on concrete/brick.
    const sparks = surface === 'metal' ? (8 + (Math.random() * 6) | 0) : (surface === 'concrete' || surface === 'brick') && Math.random() < 0.3 ? 3 : 0;
    for (let i = 0; i < sparks; i++) {
      const s = rand(3, 10);
      _d.set(refl.x + rand(-0.7, 0.7), refl.y + rand(-0.3, 0.8), refl.z + rand(-0.7, 0.7)).normalize();
      this.sparks.spawn({
        x: p.x, y: p.y, z: p.z, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s,
        life: rand(0.12, 0.4), size0: 0.01, alpha: 1, color: [4, 2.3, 0.9], gravity: 9.8, drag: 1.5, collide: floor,
      });
    }
    // Tiny hot flash on hard surfaces sells the "hit".
    if (surface === 'metal' || surface === 'concrete' || surface === 'brick') {
      this.flashes.spawn({ x: p.x + n.x * 0.03, y: p.y + n.y * 0.03, z: p.z + n.z * 0.03, life: 0.045, size0: surface === 'metal' ? 0.16 : 0.1, size1: 0.05, color: surface === 'metal' ? [3, 2.4, 1.6] : [1.4, 1.2, 1] });
    }
    if (surface === 'metal') this.flashLight(_o.copy(p).addScaledVector(n, 0.1), 3, 0.04, { color: 0xffbb66, range: 2 });
  }

  explosion(pos) {
    const { x, y, z } = pos;
    const hit = this.game.physics.raycast(_o.copy(pos).setY(y + 0.1), _down, 6, G.WORLD);
    const floor = hit ? hit.point.y + 0.01 : false;
    const grounded = hit && hit.normal.y > 0.5 && y - floor < 1.25;

    // A short, warm reflection on the environment and one bright core.
    this.flashLight(_o.copy(pos).setY(y + 0.48), 210, 0.16, { color: 0xffa45c, range: 14 });
    this.flashes.spawn({ x, y: y + 0.38, z, life: 0.095, size0: 2.4, size1: 4, color: [7, 5, 3] });

    // Each hot lobe pulls a darker billow with it. Let the high ones drift up
    // through the low skirt, with the smaller flames cooling to amber first.
    const phase = rand(0, 2 * Math.PI);
    for (let i = 0; i < 10; i++) {
      const a = phase + i * 2.4, high = i % 3 === 0;
      const speed = high ? rand(1, 3) : rand(4, 7);
      const vx = Math.cos(a) * speed, vz = Math.sin(a) * speed;
      const vy = high ? rand(5, 8) : rand(1.1, 4);
      const spin = rand(-1.6, 1.6);
      this.fire.spawn({
        x, y: y + 0.24, z, vx, vy, vz, drag: 4.6, rotV: spin,
        life: high ? rand(0.35, 0.48) : rand(0.2, 0.34), fadeIn: rand(0.02, 0.18),
        size0: 0.38, size1: high ? 1.9 : 1.55, alpha: 0.85, color: high ? [4, 1.55, 0.44] : [3, 0.86, 0.14],
      });
      this.smoke.spawn({
        x, y: y + 0.26, z, vx: vx * 0.53, vy: vy * 0.56, vz: vz * 0.53, rotV: spin * 0.36,
        life: high ? rand(2.9, 4.2) : rand(1.6, 2.8), fadeIn: 0.07, drag: 2, gravity: -0.48,
        size0: 1.05, size1: high ? 4.3 : 3.1, alpha: 0.72, color: high ? [0.16, 0.15, 0.14] : [0.075, 0.066, 0.056],
      });
    }

    // Broken fans of dust stay low and spread past the smoke. Only attach
    // these and the scorch mark to a nearby upward-facing surface.
    if (grounded) {
      this.decals.scorch.add(hit.point, hit.normal);
      for (let i = 0; i < 14; i++) {
        const a = phase + (i + rand(-0.42, 0.42)) * Math.PI / 7;
        const s = rand(4, 10);
        this.dust.spawn({
          x, y: floor + 0.10, z, vx: Math.cos(a) * s, vy: rand(0.3, 1.3), vz: Math.sin(a) * s,
          life: rand(1.1, 2.1), drag: 2.7, rotV: rand(-1, 1), fadeIn: 0.045,
          size0: 0.35, size1: rand(1.65, 2.5), alpha: 0.48, color: [0.38, 0.32, 0.26],
        });
      }
    }

    // Dark flecks fall back down while fine, bright streaks fade sooner.
    for (let i = 0; i < 22; i++) {
      const a = rand(0, 2 * Math.PI), s = rand(2, 7);
      this.debris.spawn({
        x, y: y + 0.18, z, vx: Math.cos(a) * s, vy: rand(1.3, 8.5), vz: Math.sin(a) * s,
        life: rand(0.65, 1.65), size0: rand(0.06, 0.13), color: [0.055, 0.043, 0.03],
        gravity: 9.8, drag: 0.5, collide: floor,
      });
    }
    for (let i = 0; i < 28; i++) {
      const a = rand(0, 2 * Math.PI), s = rand(4, 15);
      this.sparks.spawn({
        x, y: y + 0.2, z, vx: Math.cos(a) * s, vy: rand(1, 12), vz: Math.sin(a) * s,
        life: rand(0.18, 0.72), size0: rand(0.035, 0.065), size1: 0.018, color: [6, 2.8, 0.56],
        gravity: 9.8, drag: 2, collide: floor,
      });
    }
  }

  update(dt, camera) {
    // Particle lighting tint follows scene ambience a bit.
    const fog = this.scene.fog;
    for (const sys of [this.smoke, this.dust, this.debris]) {
      if (fog) { sys.mat.uniforms.fogColor.value.copy(fog.color); sys.mat.uniforms.fogDensity.value = fog.density ?? 0; }
    }
    const groundY = null;
    this.smoke.update(dt); this.dust.update(dt); this.sparks.update(dt, groundY); this.flashes.update(dt);
    this.debris.update(dt); this.blood.update(dt); this.fire.update(dt);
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

import * as THREE from 'three';
import { cullBodyPart } from '../render/BodyCull.js';
import { clamp, damp, lerp, smoothstep } from '../core/MathUtil.js';

/**
 * Full-body awareness for the first-person player: the bots' character rig (same mesh, same
 * retargeted clips and gait-phase locomotion) placed under the camera. The colour pass clips below
 * the eye and along the animated chest, so looking down shows legs, hips and belly. The shadow pass
 * uses the full body.
 */
export class PlayerBody {
  constructor(game) {
    this.game = game;
    const ch = game.charTemplate.instance(0, { player: true });
    ch._lodInterval = () => 0; // always full rate (it's right under the camera)
    this.ch = ch;
    ch.root.visible = false;
    this.clipY = { value: 1e9 };
    this.chestPlane = { value: new THREE.Vector4(0, 1, 0, 1e9) };
    const patched = new Map();
    ch.root.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const patch = (m) => {
        if (!m || m.isMeshDepthMaterial || m.isMeshDistanceMaterial) return m;
        if (patched.has(m)) return patched.get(m);
        const c = m.clone();
        const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
        c.onBeforeCompile = (sh, r) => {
          prev?.call(c, sh, r);
          sh.uniforms.pbClipY = this.clipY;
          sh.uniforms.pbChestPlane = this.chestPlane;
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPBWorldPos;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvPBWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float pbClipY;\nuniform vec4 pbChestPlane;\nvarying vec3 vPBWorldPos;')
            .replace('void main() {', `void main() {
  if (vPBWorldPos.y > pbClipY || dot(pbChestPlane.xyz, vPBWorldPos) > pbChestPlane.w) discard;`);
        };
        c.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|pbclip';
        patched.set(m, c);
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(patch) : patch(o.material);
      cullBodyPart(o, this.clipY);
    });
    game.renderer.scene.add(ch.root);
    this.actor = {
      alive: true, position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, pitch: 0,
      crouch: 0, lean: 0, prone: false, proneAmount: 0, proneBack: 0, travelPosition: null,
      weapon: null, game, aimUp: false, groundContact: false,
      motion: { clip: null, phase: 0, weight: 0, yaw: null },
    };
    this.shoulder = new THREE.Vector3();
    this.torsoUp = new THREE.Vector3();
    this.airTime = 0;
    this.landedAt = -Infinity;
  }

  update(dt) {
    const g = this.game, p = g.player, ch = this.ch;
    if (!p.alive || !g.started) {
      ch.root.visible = false;
      return;
    }
    const a = this.actor;
    a.prone = !!p.prone;
    a.proneAmount = clamp(p.proneAmount ?? (a.prone ? 1 : 0), 0, 1);
    // The prone clip puts the head half a metre ahead of the hips. Keep it under the eye,
    // and use the true travel position so the stance change itself never advances the gait.
    a.travelPosition = p.position;
    const prone = smoothstep(a.proneAmount);
    // Character applies this part after turning the hips, so quick turns keep the head
    // and its shadow centred on the eye even at low frame rates.
    a.proneBack = 0.48 * prone;
    const back = 0.1 * (1 - prone);
    a.position.copy(p.position);
    a.position.x += Math.sin(p.yaw) * back;
    a.position.z += Math.cos(p.yaw) * back;
    a.velocity.copy(p.velocity);
    a.yaw = p.yaw;
    a.lean = p.lean ?? 0; // Already eased and limited by the available space.
    if (!ch.root.visible) {
      this.airTime = 0;
      this.landedAt = -Infinity;
      a.crouch = 0;
      ch.onSpawn(a);
    }
    a.crouch = damp(a.crouch, p.crouching || p.sliding || p.mantle ? 1 : 0, 10, dt);
    a.weapon = g.currentWeapon;
    this._updateMotion(p, a);
    ch.update(dt, a);
    // At ground level the full-body elbows can poke through as isolated fragments during
    // a turn. Only the first-person arms should be visible, while the full shadow remains.
    this.clipY.value = g.renderer.camera.position.y - 0.48 - 0.12 * prone;
    // Tilt the cut with the torso so the raised knee stays visible when the player leans into a slide.
    const { hips, spine2 } = ch.bones;
    if (hips && spine2) {
      const shoulder = this.shoulder.setFromMatrixPosition(spine2.matrixWorld);
      const up = this.torsoUp.setFromMatrixPosition(hips.matrixWorld).negate().add(shoulder).normalize();
      this.chestPlane.value.set(up.x, up.y, up.z, up.dot(shoulder) + 0.02);
    }
  }

  _updateMotion(p, a) {
    const m = a.motion;
    m.clip = null;
    m.weight = 1;
    m.yaw = null;
    a.groundContact = p.grounded && !p.mantle && !p.sliding;
    if (p.mantle) {
      const { type, t, fwd } = p.mantle;
      // Carry a tucked jump pose over a vault; ease the feet down later on a climb.
      const reach = smoothstep(clamp((t - (type === 'vault' ? 0.48 : 0.64)) / 0.36, 0, 1));
      m.clip = 'jumpStart';
      m.phase = lerp(type === 'vault' ? 0.2 : 0.4, 0.88, reach);
      m.yaw = Math.atan2(-fwd.x, -fwd.z);
      this.airTime = 0;
      this.landedAt = -Infinity;
    } else if (p.sliding) {
      m.clip = 'slide';
      m.phase = lerp(0.2, 0.88, smoothstep(clamp(p.slideTimer / 0.22, 0, 1)));
      m.yaw = Math.atan2(-p.slideDir.x, -p.slideDir.z);
      this.airTime = 0;
      this.landedAt = -Infinity;
    } else if (p.prone) {
      // Character blends both full-body prone clips and drives their contact points.
      this.airTime = 0;
      this.landedAt = -Infinity;
    } else if (!p.grounded) {
      const sinceJump = p.time - p.lastJumpTime;
      if (sinceJump < 0.32 && p.velocity.y > 0) {
        m.clip = 'jumpStart';
        m.phase = lerp(0.18, 0.88, sinceJump / 0.32);
      } else {
        m.clip = 'jump';
        m.phase = lerp(0.2, 0.65, clamp(-p.velocity.y / 8, 0, 1));
      }
      m.weight = clamp(p.airTime / 0.075, 0, 1);
      this.airTime = p.airTime;
      this.landedAt = -Infinity;
    } else {
      if (this.airTime >= 0.12) this.landedAt = p.time;
      this.airTime = 0;
      const landing = (p.time - this.landedAt) / 0.3;
      if (landing < 1) {
        m.clip = 'jumpLand';
        m.phase = lerp(0.07, 0.9, landing);
        m.weight = 1 - smoothstep(landing);
      }
    }
  }
}

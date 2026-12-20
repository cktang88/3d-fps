import * as THREE from 'three';
import { Spring, Spring3, damp, DEG, noise1, clamp, lerp, smoothstep } from '../core/MathUtil.js';
import { MOVE } from './Player.js';
import { sampleCurve, CAM_CURVES } from './CamCurves.js';

/**
 * Additive camera layers on top of the player's true view angles:
 *  - visual recoil kick (spring), trauma-based Perlin shake, head bob, landing dip,
 *    lean / slide roll, sprint & ADS FOV.
 */
export class FPCamera {
  constructor(camera, viewCamera, settings) {
    this.camera = camera;
    this.baseNear = camera.near;
    this.viewCamera = viewCamera;
    this.settings = settings;
    this.kick = new Spring3(625, 1); // x=pitch, y=yaw, z=roll (radians)
    this.dip = new Spring(120, 0.6);
    this.trauma = 0;
    this.time = 0;
    this.bobPhase = 0;
    this.bobAmount = this.sprintBob = 0;
    this.roll = 0;
    this.hipFov = this.fovCurrent = this.vfov(settings.fov, camera.aspect);
    this.zoom = 1;
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.shakeOffset = new THREE.Vector3();
    // Mocap-derived head motion layers (CamCurves): landing, slide, mantle.
    this.landCurve = null; // { t, amp }
    this.slideT = -1; this.slideExitT = -1; this.slideEndT = 0; this.slideSide = 1;
    this.curve = [0, 0, 0, 0, 0, 0]; // dx, dy, dz, pitch, yaw, roll (camera space, already scaled)
  }

  addTrauma(t) { this.trauma = Math.min(1, this.trauma + t); }

  addKick(pitch, yaw, roll) { this.kick.impulse(pitch, yaw, roll); }

  resetForSpawn(minHalfWidth) {
    this.kick.x.set(0, 0, 0);
    this.kick.v.set(0, 0, 0);
    this.dip.x = -1.2; // settle-in on deploy
    this.dip.v = 0;
    this.trauma = this.bobAmount = this.sprintBob = this.roll = 0;
    this.slideT = this.slideExitT = -1;
    this.landCurve = null;
    const base = this.vfov(this.settings.fov, this.camera.aspect);
    this.hipFov = this.fovCurrent = this._fitWorld(base, minHalfWidth);
    // The next mouse turn reads the displayed projection before update() runs.
    this.zoom = 1;
    if (this.camera.fov !== this.fovCurrent) {
      this.camera.fov = this.fovCurrent;
      this.camera.updateProjectionMatrix();
    }
  }

  land(fallSpeed) {
    this.dip.impulse(-Math.min(fallSpeed * 0.05, 0.7));
    // Baked landing absorb (NinjaJump_Land): knees take it, head dips and nods, then recovers.
    if (fallSpeed > 2.5) this.landCurve = { t: 0, amp: clamp((fallSpeed - 2.5) / 7, 0.18, 1) };
    if (fallSpeed > 6) this.addTrauma(Math.min(0.4, (fallSpeed - 6) * 0.05));
  }

  /** Evaluate the baked head curves for the current movement state into this.curve. */
  _updateCurves(dt, player) {
    const c = this.curve.fill(0);
    const k = this.settings.reduceMotion ? 0.35 : 1;
    const add = (v, pos, rot, w = 1) => {
      c[0] += v[0] * pos * w; c[1] += v[1] * pos * w; c[2] += v[2] * pos * w;
      c[3] += v[3] * rot * w; c[4] += v[4] * rot * 0.5 * w; c[5] += v[5] * rot * w;
    };
    // Mantle / vault: ClimbUp_1m driven by the move's own progress (pull-up arc, look at the ledge).
    if (player.mantle) add(sampleCurve('ClimbUp_1m', Math.min(1, player.mantle.t)), 0.3 * k, 0.17 * k);
    // Slide: Slide_Start → Slide_Loop (eye height itself is handled by the capsule), then Slide_Exit.
    if (player.sliding) {
      if (this.slideT < 0) { this.slideT = 0; this.slideSide = (player.moveIntent?.x ?? 0) >= 0 ? 1 : -1; }
      this.slideT += dt;
      this.slideExitT = -1;
    } else if (this.slideT >= 0) { this.slideEndT = this.slideT; this.slideT = -1; this.slideExitT = 0; }
    const ss = CAM_CURVES.Slide_Start;
    const slidePose = (time, w) => {
      const st = sampleCurve('Slide_Start', Math.min(1, time / ss.dur), { detrend: false });
      const v = [st[0], 0, st[2], st[3], st[4] * this.slideSide, st[5] * this.slideSide];
      if (time > ss.dur) { const lp = sampleCurve('Slide_Loop', (time - ss.dur) / CAM_CURVES.Slide_Loop.dur, { detrend: false, loop: true }); for (let j = 0; j < 6; j++) v[j] += lp[j]; }
      add(v, 0.1 * k, 0.14 * k, w);
    };
    if (this.slideT >= 0) slidePose(this.slideT, 1);
    if (this.slideExitT >= 0) {
      // Ease the held slide pose out while the exit curve plays (detrended so it ends neutral).
      this.slideExitT += dt;
      const ue = this.slideExitT / CAM_CURVES.Slide_Exit.dur;
      if (ue >= 1) this.slideExitT = -1;
      else {
        const hold = 1 - ue * ue * (3 - 2 * ue);
        slidePose(this.slideEndT, hold);
        const ex = sampleCurve('Slide_Exit', ue);
        add([ex[0], 0, ex[2], ex[3], ex[4] * this.slideSide, ex[5] * this.slideSide], 0.08 * k, 0.1 * k);
      }
    }
    // Landing absorb.
    if (this.landCurve) {
      const L = this.landCurve;
      L.t += dt;
      const u = L.t / CAM_CURVES.NinjaJump_Land.dur;
      if (u >= 1 || player.mantle || player.sliding) this.landCurve = null;
      else add(sampleCurve('NinjaJump_Land', u), 0.22 * L.amp * k, 0.28 * L.amp * k);
    }
  }

  // The slider specifies horizontal degrees at 16:9. Wider windows add
  // peripheral vision. Below 4:3 stop widening the vertical field of view
  // so a tall window cannot turn the world into an extreme wide-angle view.
  vfov(hfov, aspect) {
    const reference = clamp(aspect, 4 / 3, 16 / 9);
    return 2 * Math.atan(Math.tan((hfov * DEG) / 2) / reference) / DEG;
  }

  _fitWorld(base, minHalfWidth) {
    if (!minHalfWidth) return base;
    // Fit the practice lane at rest, capping very narrow windows at 110°.
    return Math.max(base, Math.min(110, 2 * Math.atan(minHalfWidth / this.camera.aspect) / DEG));
  }

  // Reframe without stepping the camera or changing the amount of zoom.
  resizeWorld(minHalfWidth, paused = false) {
    const base = this.vfov(this.settings.fov, this.camera.aspect);
    const hip = this._fitWorld(base, minHalfWidth);
    if (hip !== this.hipFov) {
      const current = paused ? this.camera.fov : this.fovCurrent;
      const ratio = Math.tan(current * DEG / 2) / Math.tan(this.hipFov * DEG / 2);
      this.fovCurrent = 2 * Math.atan(Math.tan(hip * DEG / 2) * ratio) / DEG;
      this.hipFov = hip;
      if (paused) {
        this.camera.fov = this.fovCurrent;
        this.camera.updateProjectionMatrix();
      }
    }
    return base;
  }

  update(dt, player, weapon, minHalfWidth, lobby = false) {
    this.time += dt;
    const s = this.settings;
    const kick = this.kick.update(dt);
    this.dip.update(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.5);

    // Head bob from horizontal speed, synced to footstep cadence.
    const sp = player.grounded && !player.sliding ? Math.hypot(player.velocity.x, player.velocity.z) : 0;
    const aiming = weapon?.adsT ?? 0;
    const target = clamp(sp / MOVE.walk, 0, 1.6) * (1 - aiming * 0.85) * (s.reduceMotion ? 0.3 : 1);
    this.bobAmount = damp(this.bobAmount, target, 8, dt);
    this.bobPhase = player.stepCycle * Math.PI;
    // Blend gait amplitude without changing step timing or the viewmodel's
    // speed envelope. Halving it mid-stride jolts the world camera on zoom.
    this.sprintBob = clamp(this.sprintBob + (player.sprinting ? dt : -dt) / 0.14, 0, 1);
    const amp = 1 + smoothstep(this.sprintBob);
    // Keep the mean and first two harmonics of |sin(phase)|. This rounds
    // the velocity reversal at foot contact without shifting the step.
    const stride = Math.cos(this.bobPhase);
    const step = 2 * stride * stride - 1; // cos(2 * phase)
    const lift = (2 - 4 / 3 * step - 4 / 15 * (2 * step * step - 1)) / Math.PI;
    const bobY = lift * 0.022 * this.bobAmount * amp - 0.01 * this.bobAmount;
    const bobX = stride * 0.012 * this.bobAmount * amp;
    const bobRoll = stride * 0.004 * this.bobAmount * amp;

    // Shake: noise * trauma^2.
    const sh = this.trauma * this.trauma * (s.reduceMotion ? 0.4 : 1);
    const t = this.time * 22;
    const shP = noise1(t) * 2.5 * DEG * sh, shY = noise1(t + 100) * 2.5 * DEG * sh, shR = noise1(t + 200) * 2.5 * DEG * sh;

    // Roll: lean + slide + strafe tilt.
    const right = player.right(this._right || (this._right = new THREE.Vector3()));
    const lateral = player.velocity.dot(right);
    // Lean is already eased and collision limited by the movement tick.
    const leanRoll = -player.lean * MOVE.leanAngle * (s.reduceMotion ? 0.25 : 1);
    let rollT = -clamp(lateral / 6, -1, 1) * 0.6 * DEG;
    if (player.sliding) rollT += 4 * DEG * (player.moveIntent.x >= 0 ? -1 : 1);
    if (!player.alive) rollT = 22 * DEG; // death cam: slump to the side
    this.roll = damp(this.roll, rollT, 9, dt);

    // Mocap head layers (scaled well below the source so they read as weight, never nausea).
    this._updateCurves(dt, player);
    const cv = this.curve;

    // Position.
    const eye = (this._eye || (this._eye = new THREE.Vector3())).copy(player.eyePosition);
    eye.y += this.dip.x * 0.1 + bobY + (player.stepOffset || 0);
    eye.addScaledVector(right, bobX);
    // Curve translation in view space (yaw only, so a nod never swings the eye sideways).
    const fwd = (this._fwd || (this._fwd = new THREE.Vector3())).set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    eye.addScaledVector(right, cv[0]).addScaledVector(fwd, -cv[2]);
    eye.y += cv[1];
    this.euler.set(
      player.pitch + kick.x + shP + cv[3],
      player.yaw + kick.y + shY + cv[4],
      leanRoll + this.roll + kick.z + shR + bobRoll + cv[5],
    );
    this.camera.quaternion.setFromEuler(this.euler);

    // FOV: sprint widens, ADS zooms. zoom = optic magnification.
    let hfov = s.fov;
    if (player.sprinting) hfov += player.tacSprint ? 8 : 5;
    if (player.sliding) hfov += 4;
    const z = weapon && !lobby ? 1 + (weapon.zoom() - 1) * (weapon.adsT ?? 0) : 1;
    // A slider edit or resize changes the base projection, not the amount
    // of zoom in progress. Preserve that ratio through the next update.
    const base = this.resizeWorld(minHalfWidth);
    const vf = hfov === s.fov ? base : this.vfov(hfov, this.camera.aspect);
    const targetFov = 2 * Math.atan(Math.tan((vf * DEG) / 2) / z) / DEG;
    if (lobby) {
      // The last pose can stay aimed after leaving. Software keeps the
      // first menu frame, so show the normal field of view immediately.
      this.fovCurrent = base;
    } else if (base !== this.hipFov) {
      // Ease in the original projection so the same input turns the player
      // through the same angle during sprint and partial zoom.
      const scale = Math.tan(this.hipFov * DEG / 2) / Math.tan(base * DEG / 2);
      const current = 2 * Math.atan(Math.tan(this.fovCurrent * DEG / 2) / scale) / DEG;
      const next = damp(current, targetFov, 18, dt);
      this.fovCurrent = 2 * Math.atan(Math.tan(next * DEG / 2) * scale) / DEG;
    } else {
      this.fovCurrent = damp(this.fovCurrent, targetFov, 18, dt);
    }
    const fov = Math.abs(this.camera.fov - this.fovCurrent) > 0.01 ? this.fovCurrent : this.camera.fov;
    // Sweep a sphere enclosing all four near-plane corners, including during
    // lean and roll. Only shorten the near distance if it cannot fit inside the capsule.
    const halfY = Math.tan(fov * DEG / 2) / this.camera.zoom;
    const halfX = halfY * this.camera.aspect;
    const corner = Math.sqrt(1 + halfX * halfX + halfY * halfY);
    const margin = 0.003;
    const near = Math.min(this.baseNear, (MOVE.radius - margin) / corner);
    if (this.camera.fov !== fov || this.camera.near !== near) {
      this.camera.fov = fov;
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    if (player.alive) player.constrainEye(eye, near * corner + margin);
    this.camera.position.copy(eye);
    this.zoom = z;
    this.updateViewProjection(weapon);
  }

  // Paused resizes need the projection without stepping the camera or its springs.
  updateViewProjection(weapon) {
    const s = this.settings;
    const ads = weapon?.adsT ?? 0;
    const vmFov = s.viewmodelFov - ads * (weapon?.vmAdsFovDrop ?? 10);
    let viewZoom = 1;
    if (this.viewCamera.aspect < 1 && ads < 1) {
      // On phones reserve 40–50° across the foreground as the slider
      // increases. Cap the vertical angle at 90° on very tall screens.
      const halfHeight = Math.tan(s.viewmodelFov * DEG / 2);
      const portraitHeight = Math.min(1, lerp(0.36, halfHeight, 0.3) / this.viewCamera.aspect);
      if (portraitHeight > halfHeight) {
        // Wait for the pose to start moving inward before narrowing the
        // frustum, so the model never surges outward at the start of zoom.
        const blend = smoothstep(Math.min(1, (1 - ads) / 0.85));
        viewZoom = 1 / (1 + (portraitHeight / halfHeight - 1) * blend);
      }
    }
    if (Math.abs(this.viewCamera.fov - vmFov) > 0.01 || this.viewCamera.zoom !== viewZoom) {
      this.viewCamera.zoom = viewZoom;
      this.viewCamera.fov = vmFov;
      this.viewCamera.updateProjectionMatrix();
    }
  }
}

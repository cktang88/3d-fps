import * as THREE from 'three';
import { G, groups } from '../core/Physics.js';
import { clamp, damp, DEG, Spring, smoothstep, easeOutCubic } from '../core/MathUtil.js';
import { SPAWN_PROTECT, shielded } from './SpawnProtect.js';
import { closedZones, enemyZone, fenceMove } from '../world/SpawnZones.js';

// Movement tuning (see docs/DESIGN.md). Units: metres, seconds.
export const MOVE = {
  walk: 4.6,
  slowWalk: 2.3,
  sprint: 6.8,
  tacSprint: 8.2,
  tacSprintDuration: 4,
  tacSprintRecharge: 6,
  crouch: 2.0,
  crawl: 1.05,
  crawlCycle: 0.86,
  groundAccel: 10,
  groundFriction: 6,
  stopSpeed: 2.5,
  airAccel: 1.5,
  airWishCap: 0.9,
  gravity: 20,
  jumpHeight: 1.05,
  slideBoost: 8.5,
  slideFriction: 1.2,
  slideMinSpeed: 3,
  slideCooldown: 1.2,
  radius: 0.35,
  standHeight: 1.8,
  crouchHeight: 1.2,
  proneHeight: 0.8,
  slideHeight: 1.0,
  eyeStand: 1.65,
  eyeCrouch: 1.1,
  eyeProne: 0.52,
  eyeSlide: 0.9,
  stepHeight: 0.45,
  vaultMax: 1.28, // obstacles up to this height can be vaulted (if there's a drop behind)
  leanAngle: 8 * DEG,
  leanOffset: 0.38,
  leanCrouch: 0.31,
};

const GROUND_TICK = 1 / 60, GROUND_SNAP = 0.35, SKIN_WIDTH = 0.02;
const HEAD_RADIUS = 0.13, HEAD_CENTER = 0.05, HEAD_HALF = 0.07;
const TORSO_RADIUS = 0.24, SHOULDER_SHARE = 0.58;
// A grounded sweep can compress the skin by up to one 60 Hz gravity
// half-step (2.78 mm). Keep this allowance below a 5 mm raised lip.
const STEP_SLOP = 0.003;
const speedAfterDrop = (start, dy) => Math.sqrt(start * start + 2 * MOVE.gravity * Math.max(0, dy));
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const WALKABLE_NORMAL_Y = Math.cos(50 * DEG);
const highWall = (hit, feet, R) => Math.abs(hit.normal1.y) < 0.001
  && hit.witness1.y > feet + MOVE.stepHeight && hit.collider?.shapeType() === R.ShapeType.Cuboid;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3();
const _uf = new THREE.Vector3(), _ur = new THREE.Vector3(), _wish = new THREE.Vector3(), _vh = new THREE.Vector3(), _eye = new THREE.Vector3(), _ld = new THREE.Vector3(), _sl = new THREE.Vector3(), _sa = new THREE.Vector3(), _GRAV = new THREE.Vector3(0, -MOVE.gravity, 0);

export class Player {
  constructor(game) {
    this.game = game;
    const phys = game.physics;
    this.phys = phys;
    this.R = phys.R;
    this.team = 0;
    this.fencedAt = -Infinity; // last time an enemy spawn room stopped us
    this.name = 'You';
    this.isPlayer = true;
    this.maxHealth = 100;
    this.health = 100;
    this.alive = true;
    this.lastDamageTime = -99;
    this.spawnProtect = 0;

    this.position = new THREE.Vector3(); // feet
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.height = MOVE.standHeight;
    this.eyeHeight = new Spring(220, 1, MOVE.eyeStand);
    this.grounded = false;
    this.wasGrounded = false;
    this.airTime = 0;
    this._airTicks = 0;
    this.lastGroundedTime = -Infinity;
    this.crouching = false;
    this.crouchOverridesSprint = false;
    this.prone = false;
    this.proneAmount = 0;
    this.sliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.sprinting = false;
    this.tacSprint = false;
    this.tacSprintTime = MOVE.tacSprintDuration;
    this.lastSprintTap = -1;
    this.jumpChain = 0;
    this.lastJumpTime = -99;
    this.lean = 0; // -1..1
    this.leanSpring = new Spring(25 ** 2, 1);
    this.leanShift = new THREE.Vector3();
    this.mantle = null; // active mantle/vault motion
    this.stepCycle = 0;
    this.stepOffset = 0; // visual eye offset that smooths stair transitions
    this._delayedDropY = null;
    this.moveIntent = new THREE.Vector2();
    this.noise = 0; // how loud the player is for AI hearing (m radius)
    this.time = 0;

    const R = this.R;
    const hh = (MOVE.standHeight - 2 * MOVE.radius) / 2;
    // Parentless collider moved directly by the KCC (no rigid body => no step latency).
    this.collider = phys.world.createCollider(
      R.ColliderDesc.capsule(hh, MOVE.radius).setTranslation(0, 5, 0).setCollisionGroups(groups(G.PLAYER, G.WORLD)));
    phys.tag(this.collider, { actor: this });
    phys.playerCollider = this.collider; // for the hang-forensics trace (Physics._trace)
    this.kcc = phys.world.createCharacterController(SKIN_WIDTH);
    this.kccContact = new R.CharacterCollision();
    this.kccWall = new R.CharacterCollision();
    // Step probes may run while the original movement is still needed.
    this.kccMove = new THREE.Vector3();
    this.kccProbe = new THREE.Vector3();
    this.kcc.setUp({ x: 0, y: 1, z: 0 });
    this.kcc.setMaxSlopeClimbAngle(50 * DEG);
    this.kcc.setMinSlopeSlideAngle(55 * DEG);
    this.kcc.enableAutostep(MOVE.stepHeight, 0.15, false);
    this.kcc.enableSnapToGround(GROUND_SNAP);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
    this.kcc.setCharacterMass(80);
    this.standShape = new R.Capsule(hh, MOVE.radius);
    this.crouchShape = new R.Capsule(MOVE.crouchHeight / 2 - MOVE.radius, MOVE.radius);

    this.events = { onLand: null, onStep: null, onJump: null, onMantle: null, onSlide: null };
  }

  get eyePosition() {
    return _v.copy(this.position).setY(this.position.y + this.eyeHeight.x).add(this.leanShift);
  }

  spawn(pos, yaw) {
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw; this.pitch = 0;
    this.health = this.maxHealth;
    this.alive = true;
    this.grounded = this.wasGrounded = false;
    this.lastGroundedTime = -Infinity;
    this.airTime = 0;
    this._airTicks = 0;
    this._delayedDropY = null;
    this.lastDamageTime = -Infinity;
    this.lastFiredTime = undefined;
    this.lastJumpTime = this.lastSprintTap = -Infinity;
    this.crouching = this.sliding = this.prone = this.crouchOverridesSprint = false;
    this.proneAmount = 0;
    this.slideTimer = 0;
    this.moveIntent.set(0, 0);
    this.noise = 0;
    this.mantle = null;
    this._resetLean();
    this.stepOffset = 0; this.tacSprint = false; this.sprinting = false; this.slideCooldown = 0;
    this.stepCycle = 0;
    this.setHeight(MOVE.standHeight);
    this.eyeHeight.x = this.eyeHeight.target = MOVE.eyeStand;
    this.eyeHeight.v = 0;
    this.spawnProtect = SPAWN_PROTECT;
    this.tacSprintTime = MOVE.tacSprintDuration;
    this._syncBody();
  }

  /** Resolve a spawn marker's small gap above the floor before reading movement. */
  settleSpawn() {
    this.kcc.computeColliderMovement(this.collider, { x: 0, y: -0.001, z: 0 },
      this.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.WORLD));
    const floor = this.kcc.computedMovement(this.kccProbe);
    if (!this.kcc.computedGrounded() || Math.abs(floor.y) > 0.04) return;
    this.grounded = this.wasGrounded = true;
    this.lastGroundedTime = this.time;
    this.position.y += floor.y;
    this._syncBody();
  }

  setHeight(h) {
    if (!Number.isFinite(h)) {
      if (!this._nanHReported) { this._nanHReported = true; console.error('Player height non-finite; ignored', new Error().stack); }
      return;
    }
    // Keep the capsule sane: an absurd half-height (e.g. 1e20) makes Rapier panic inside the KCC, and a wasm panic
    // leaves the whole physics world unusable ("recursive use of an object" on every later call).
    h = Math.min(Math.max(h, 2 * MOVE.radius + 0.1), 4);
    if (Math.abs(h - this.height) < 1e-3) return;
    this.height = h;
    this.collider.setHalfHeight(Math.max(0.05, (h - 2 * MOVE.radius) / 2));
    this.phys.traceKcc('hh', h);
    this._syncBody();
  }

  _syncBody() {
    const p = this.position, v = this.velocity;
    // A non-finite translation makes Rapier's broad phase spin forever (seen as a hard page hang).
    // Recover to the last good position and report the source once.
    // Also catch absurd-but-finite values (e.g. 1e30) that blow up the broad phase the same way.
    if (!(Math.abs(p.x) < 1e4 && Math.abs(p.y) < 1e4 && Math.abs(p.z) < 1e4)) {
      if (!this._nanReported) { this._nanReported = true; console.error('Player position non-finite; restored', new Error().stack); }
      if (this._goodPos) p.copy(this._goodPos); else p.set(0, 0, 0);
      v.set(0, 0, 0);
    } else (this._goodPos ||= p.clone()).copy(p);
    if (!(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z))) v.set(0, 0, 0);
    if (!Number.isFinite(this.height)) this.height = MOVE.standHeight;
    const ty = p.y + this.height / 2, l = this._lastSync;
    if (!l) this._lastSync = { x: p.x, y: ty, z: p.z };
    else {
      if (Math.abs(p.x - l.x) + Math.abs(ty - l.y) + Math.abs(p.z - l.z) > 2) this.phys.traceKcc('tp', [l.x, l.y, l.z], [p.x, ty, p.z]);
      l.x = p.x; l.y = ty; l.z = p.z;
    }
    this.collider.setTranslation({ x: p.x, y: ty, z: p.z });
  }

  canStand(height = MOVE.standHeight) {
    const c = { x: this.position.x, y: this.position.y + height / 2 + 0.02, z: this.position.z };
    const shape = height === MOVE.crouchHeight ? this.crouchShape : this.standShape;
    return !this.phys.world.intersectionWithShape(c, { x: 0, y: 0, z: 0, w: 1 }, shape,
      undefined, groups(0xffff, G.WORLD), this.collider);
  }

  forward(out = _fwd) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  right(out = _right) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  // After a crouch or prone input the physics capsule shrinks before the eye spring settles.
  // Sweep from the nearest point on the capsule axis so camera bob and lean can't cross a wall.
  constrainEye(eye, nearRadius = 0) {
    this._bodySweep(eye, Math.max(0.11, nearRadius), 0, true);
  }

  // Fraction of travel from the protected capsule axis to the requested point.
  // Include the ends of the head capsule when testing under a shelf or lintel.
  _bodySweep(point, r, half = 0, constrain = false) {
    const p = this.position;
    const base = _eye.set(p.x, p.y + clamp(point.y - p.y, MOVE.radius, this.height - MOVE.radius), p.z);
    const d = _ld.subVectors(point, base);
    if (d.lengthSq() <= (MOVE.radius - r - half) ** 2) return 1;
    const shape = half
      ? (this._headShape ??= new this.R.Capsule(half, r))
      : (this._eyeShape ??= new this.R.Ball(r));
    shape.radius = r;
    const rotation = this._eyeRotation ??= { x: 0, y: 0, z: 0, w: 1 };
    const hit = this.phys.world.castShape(base, rotation, d,
      shape, 0, 1, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      groups(0xffff, G.WORLD), this.collider);
    if (hit && constrain) point.copy(base).addScaledVector(d, hit.time_of_impact);
    return hit?.time_of_impact ?? 1;
  }

  _resetLean() {
    this.lean = this.leanSpring.x = this.leanSpring.v = this.leanSpring.target = 0;
    this.leanShift.set(0, 0, 0);
  }

  // One pose for visibility, hit tests and both cameras. Sweep the actual pose
  // after moving, including reversals and the first frame of a turn into a wall.
  _updateLean(dt, cmd) {
    const planted = this.grounded || (this.velocity.y <= 0 && this.time - this.lastGroundedTime < 0.08);
    const spring = this.leanSpring;
    spring.target = planted && !this.sprinting && !this.sliding && !this.prone
      ? (cmd.leanRight ? 1 : 0) - (cmd.leanLeft ? 1 : 0) : 0;
    if (!spring.target && !this.lean) return;
    spring.k = spring.target ? 25 ** 2 : 36 ** 2;
    spring.update(dt);
    if (Math.abs(spring.x - spring.target) < 0.001 && Math.abs(spring.v) < 0.025) {
      spring.x = spring.target;
      spring.v = 0;
    }
    if (!spring.x) return this._resetLean();
    const crouch = clamp((MOVE.eyeStand - this.eyeHeight.x) / (MOVE.eyeStand - MOVE.eyeCrouch), 0, 1);
    const reach = THREE.MathUtils.lerp(MOVE.leanOffset, MOVE.leanCrouch, crouch);
    const offset = this.right(this.leanShift).multiplyScalar(reach * spring.x);
    offset.y = -0.08 * spring.x ** 2;
    const y = this.position.y + this.eyeHeight.x;
    const head = _v.copy(this.position).setY(y + HEAD_CENTER).add(offset);
    const headRoom = this._bodySweep(head, HEAD_RADIUS + 0.005, HEAD_HALF);
    const shoulder = _w.copy(this.position).setY(y - 0.25).addScaledVector(offset, SHOULDER_SHARE);
    const room = Math.min(headRoom, this._bodySweep(shoulder, TORSO_RADIUS + 0.005));
    if (room < 1) {
      // Don't store extra travel behind a wall that pops out on clearing it.
      offset.multiplyScalar(room);
      spring.x *= room;
      spring.v = 0;
    }
    this.lean = spring.x;
  }

  look(dx, dy, sens) {
    // Source-style: degrees per count = sens * 0.022.
    this.yaw -= dx * sens * 0.022 * DEG;
    this.pitch -= dy * sens * 0.022 * DEG;
    this.pitch = clamp(this.pitch, -89 * DEG, 89 * DEG);
  }

  // Called only on Retry if the camera or its input became non-finite.
  repairViewMotion() {
    for (const key of ['yaw', 'pitch', 'stepCycle', 'stepOffset']) {
      if (!Number.isFinite(this[key])) this[key] = 0;
    }
    if (!Number.isFinite(this.velocity.lengthSq())) this.velocity.setScalar(0);
    const lean = this.leanSpring, height = this.eyeHeight;
    if (![this.lean, this.leanShift.lengthSq(), lean.x, lean.v, lean.target].every(Number.isFinite)) this._resetLean();
    if (![height.x, height.v, height.target].every(Number.isFinite)) {
      height.x = height.target = this.prone ? MOVE.eyeProne : this.crouching ? MOVE.eyeCrouch : MOVE.eyeStand;
      height.v = 0;
    }
  }

  /** Main movement tick. `cmd` comes from input (or a replay/bot). */
  update(dt, cmd, weapon) {
    this.time += dt;
    // Vaults and climbs return before the normal stride calculation. Their
    // single start cue replaces any continuous noise from the previous tick.
    this.noise = 0;
    if (!this.alive) return;
    if (this.spawnProtect > 0) this.spawnProtect -= dt;
    this.slideCooldown = Math.max(0, this.slideCooldown - dt);

    if (this.mantle) { this._updateMantle(dt); return; }

    const fwd = this.forward(_uf), right = this.right(_ur);
    const wish = _wish.set(0, 0, 0)
      .addScaledVector(fwd, cmd.moveY)
      .addScaledVector(right, cmd.moveX);
    if (wish.lengthSq() > 1) wish.normalize();
    this.moveIntent.set(cmd.moveX, cmd.moveY);

    // --- Sprint / tactical sprint (double tap) ---
    const movingForward = cmd.moveY > 0.5;
    if (cmd.sprintPressed) {
      // Browser input has precise press times. Direct replays only have simulation ticks.
      const doubleTap = cmd.sprintDoubleTap ?? (this.time - this.lastSprintTap < 0.3);
      if (doubleTap && this.tacSprintTime > 0.5) this.tacSprint = true;
      this.lastSprintTap = this.time;
    }
    const wantSprint = cmd.sprint && movingForward && !cmd.aim && !this.crouching && !weapon?.blocksSprint();
    if (!wantSprint) this.tacSprint = false;
    this.sprinting = wantSprint && (this.grounded || this.sprinting);
    if (this.tacSprint && this.sprinting) {
      this.tacSprintTime -= dt;
      if (this.tacSprintTime <= 0) this.tacSprint = false;
    } else {
      this.tacSprintTime = Math.min(MOVE.tacSprintDuration, this.tacSprintTime + dt * (MOVE.tacSprintDuration / MOVE.tacSprintRecharge));
    }

    // --- Crouch / slide ---
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const holdCrouch = this.game.settings.holdCrouch;
    const nearGround = this.grounded || this.time - this.lastGroundedTime < 0.12;
    // A crouch toggle during acceleration (or slide cooldown) wins over an
    // already held Shift. A new sprint press can stand us back up as usual.
    if (!cmd.sprint || cmd.sprintPressed || !this.crouching) this.crouchOverridesSprint = false;
    if (this.sliding && !nearGround) this._endSlide();
    // Z always toggles, even in hold-to-crouch mode. Consume the edge that gets us up
    // so Space never jumps or mantles on the same frame and C never toggles twice.
    const wasProne = this.prone;
    if (cmd.pronePressed && !wasProne && this.grounded && !this.sliding) {
      this.prone = this.crouching = true;
    } else if (wasProne && (cmd.pronePressed || cmd.crouchPressed || cmd.jumpPressed || (cmd.sprintPressed && movingForward))) {
      if (!cmd.crouchPressed && this.canStand()) this.prone = this.crouching = false;
      else if (this.canStand(MOVE.crouchHeight)) this.prone = false;
    }
    this.proneAmount = clamp(this.proneAmount + (this.prone ? 1 : -1) * dt / 0.35, 0, 1);
    const proneInput = wasProne || this.prone;
    // Slide: crouch while sprinting (tolerant of a 1-frame ground flicker / sprint-state lag).
    const slideReady = wantSprint && nearGround
      && horizSpeed > MOVE.sprint * 0.75 * (weapon?.mobility() ?? 1) && this.slideCooldown <= 0;
    if (!proneInput && cmd.crouchPressed && slideReady) {
      this._startSlide(fwd);
    } else if (holdCrouch && !this.sliding && cmd.crouchHeld) {
      this.crouching = true;
    } else if (!proneInput && !holdCrouch && cmd.crouchPressed && !this.sliding) {
      if (this.crouching) { if (this.canStand()) this.crouching = false; }
      else {
        this.crouching = true;
        this.crouchOverridesSprint = !!cmd.sprint;
      }
    }
    const releaseCrouch = holdCrouch ? cmd.crouchHeld === false : cmd.sprint && movingForward && !this.crouchOverridesSprint;
    if (!proneInput && releaseCrouch && this.crouching && !this.sliding && this.canStand()) {
      this.crouching = false;
    }
    if (this.crouching) this.sprinting = this.tacSprint = false;

    // --- Jump / vault / mantle ---
    const coyote = this.time - this.lastGroundedTime < 0.15;
    if (!proneInput && cmd.jumpPressed) {
      if (this.tryMantle(true)) return;
      if (this.sliding && nearGround) {
        this._endSlide();
        if (this.canStand(MOVE.crouchHeight)) this._jump();
      } else if (this.grounded || coyote) {
        if (this.crouching) { if (!(holdCrouch && cmd.crouchHeld) && this.canStand()) this.crouching = false; }
        else this._jump();
      }
    } else if (!proneInput && !this.grounded && cmd.jumpHeld && movingForward && this.velocity.y < 2) {
      // Auto-mantle while airborne and holding jump toward a ledge (Apex / Titanfall feel).
      if (this.tryMantle(false)) return;
    }

    // --- Velocity integration (Quake/Source style) ---
    const weaponMob = weapon?.mobility() ?? 1;
    let maxSpeed;
    if (this.sliding) maxSpeed = 0;
    else if (this.prone) maxSpeed = MOVE.crawl;
    else if (this.crouching) maxSpeed = MOVE.crouch;
    else if (this.sprinting) maxSpeed = this.tacSprint ? MOVE.tacSprint : MOVE.sprint;
    else if (cmd.walk) maxSpeed = MOVE.slowWalk;
    else maxSpeed = MOVE.walk;
    maxSpeed *= weaponMob;
    if (cmd.aim && !this.sprinting) maxSpeed *= weapon?.adsMoveMult() ?? 0.55;
    // Moving backwards/strafing is a bit slower than forward.
    if (cmd.moveY < -0.1) maxSpeed *= 0.85;

    const vh = _vh.set(this.velocity.x, 0, this.velocity.z);
    let dx, dz;
    if (this.grounded) {
      if (this.sliding) {
        this._updateSlide(dt, vh);
      } else {
        // Keep low-speed input (e.g. crouched aim) above the friction floor.
        const stopSpeed = wish.lengthSq() > 0 ? Math.min(MOVE.stopSpeed, maxSpeed) : MOVE.stopSpeed;
        // A long frame must not spend its entire duration at the final speed.
        // Integrate ground motion at most six times (100 ms at 60 Hz), then
        // sweep the capsule once over the combined horizontal displacement.
        const steps = Math.min(6, Math.max(1, Math.ceil(dt / GROUND_TICK)));
        dx = dz = 0;
        for (let i = 0; i < steps; i++) {
          const h = i === steps - 1 ? dt - i * GROUND_TICK : GROUND_TICK;
          this._friction(vh, MOVE.groundFriction, stopSpeed, h);
          this._accelerate(vh, wish, maxSpeed, MOVE.groundAccel, h);
          dx += vh.x * h;
          dz += vh.z * h;
        }
      }
    } else {
      // Air: limited wish speed but normal accel lets players adjust trajectory slightly.
      const wishSpeed = Math.min(maxSpeed, MOVE.airWishCap);
      this._accelerate(vh, wish, wishSpeed, MOVE.airAccel * 8, dt, maxSpeed);
    }
    this.velocity.x = vh.x; this.velocity.z = vh.z;
    // Gravity in two half-steps around the move (exact parabola => true 1.05 m jump at any frame rate).
    this.velocity.y -= MOVE.gravity * dt * 0.5;

    // --- Height (crouch / slide) ---
    // A slide can stop under a stair too low for a normal crouch. Keep the
    // shorter capsule and eye until we move clear, with normal crouch controls.
    const tucked = this.sliding || (this.crouching && this.height === MOVE.slideHeight && !this.canStand(MOVE.crouchHeight));
    const targetH = this.prone ? MOVE.proneHeight : tucked ? MOVE.slideHeight : this.crouching ? MOVE.crouchHeight : MOVE.standHeight;
    if (targetH !== this.height) this.setHeight(targetH);
    this.eyeHeight.target = this.prone ? MOVE.eyeProne : tucked ? MOVE.eyeSlide : this.crouching ? MOVE.eyeCrouch : MOVE.eyeStand;
    this.eyeHeight.update(dt);

    this.stepOffset = damp(this.stepOffset, 0, 16, dt);
    const travel = this._move(dt, dx, dz);
    if (this.alive) this._updateLean(dt, cmd);
    if (!this.grounded) this.velocity.y -= MOVE.gravity * dt * 0.5;
    this._footsteps(travel, dt);

    // Apply the 1 m/s step threshold to actual horizontal travel. Sprint
    // input can stay held while the controller is stopped against a wall.
    if (!this.grounded) this.noise = 4;
    else if (dt > 0 && travel > dt) {
      if (this.sprinting) this.noise = 20;
      else if (!cmd.walk && !this.crouching) this.noise = 8;
    }
  }

  _accelerate(vh, wishDir, wishSpeed, accel, dt, capSpeed = wishSpeed) {
    if (wishDir.lengthSq() < 1e-6) return;
    const dir = _w.copy(wishDir).normalize();
    const cur = vh.dot(dir);
    const add = wishSpeed - cur;
    if (add <= 0) return;
    const accelSpeed = Math.min(accel * Math.max(capSpeed, wishSpeed) * dt, add);
    vh.addScaledVector(dir, accelSpeed);
  }

  _friction(vh, friction, stopSpeed, dt) {
    const speed = vh.length();
    if (speed < 0.01) { vh.set(0, 0, 0); return; }
    const drop = Math.max(speed, stopSpeed) * friction * dt;
    vh.multiplyScalar(Math.max(speed - drop, 0) / speed);
  }

  _jump(mult = 1) {
    // Anti bunny-hop: repeated jumps lose height.
    if (this.time - this.lastJumpTime < 1) this.jumpChain = Math.min(this.jumpChain + 1, 3);
    else this.jumpChain = 0;
    const h = MOVE.jumpHeight * Math.max(0.6, Math.pow(0.85, this.jumpChain)) * mult;
    this.velocity.y = Math.sqrt(2 * MOVE.gravity * h);
    this.grounded = false;
    this.lastJumpTime = this.time;
    this.lastGroundedTime = -99;
    this._delayedDropY = null;
    this.events.onJump?.();
  }

  _startSlide(fwd) {
    this.sliding = true;
    this.crouching = true;
    this.slideTimer = 0;
    const vh = new THREE.Vector3(this.velocity.x, 0, this.velocity.z);
    const dir = vh.lengthSq() > 0.1 ? vh.clone().normalize() : fwd.clone();
    const speed = Math.max(vh.length(), MOVE.slideBoost);
    this.velocity.x = dir.x * speed; this.velocity.z = dir.z * speed;
    this.slideDir = dir;
    this.events.onSlide?.();
  }

  _updateSlide(dt, vh) {
    this.slideTimer += dt;
    // Slope gravity: ground normal from a short downward ray.
    const hit = this.phys.raycast(_sl.copy(this.position).setY(this.position.y + 0.3), DOWN, 0.8, G.WORLD);
    if (hit) {
      const n = hit.normal;
      const slopeAccel = _sa.copy(_GRAV).projectOnPlane(n);
      slopeAccel.y = 0;
      vh.addScaledVector(slopeAccel, dt);
    }
    const speed = vh.length();
    const fr = this.slideTimer > 0.6 ? MOVE.slideFriction * 2.5 : MOVE.slideFriction;
    if (speed > 0) vh.multiplyScalar(Math.max(speed - fr * Math.max(speed, 2) * dt * 0.5, 0) / speed);
    if (vh.length() < MOVE.slideMinSpeed || this.slideTimer > 1.4) this._endSlide();
  }

  _endSlide() {
    this.sliding = false;
    this.slideCooldown = MOVE.slideCooldown;
  }

  _move(dt, dx = this.velocity.x * dt, dz = this.velocity.z * dt) {
    // On the ground the downward half-step only maintains contact. A full
    // 100 ms of gravity here could push the feet 10 cm through a flat floor.
    // Rapier snaps to descending steps. Jumps and falls use full gravity.
    const dy = this.velocity.y * dt;
    const y = this.grounded ? Math.max(dy, -0.5 * MOVE.gravity * GROUND_TICK ** 2) : dy;
    const desired = { x: dx, y, z: dz };
    this.kcc.computeColliderMovement(this.collider, desired, this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      groups(0xffff, G.WORLD));
    const m = this.kcc.computedMovement(this.kccMove);
    const grounded = this.kcc.computedGrounded();
    this.phys.traceKcc('mv', [desired.x, desired.y, desired.z], [m.x, m.y, m.z], grounded);
    this.wasGrounded = this.grounded;
    // For very small upward steps Rapier can still report the floor under the capsule.
    this.grounded = this.velocity.y <= 0 && grounded;

    let vx = this.velocity.x, vz = this.velocity.z;
    // The controller can lose a little travel against the floor at every tick. Only
    // a non-walkable contact should remove horizontal velocity, and only into its normal.
    // At rest the sweep still resolves vertical and slope motion. With no
    // horizontal velocity to clip or step to retry we need no contact details.
    const count = vx === 0 && vz === 0 && dx === 0 && dz === 0 ? 0 : this.kcc.numComputedCollisions();
    let floorOnly = count > 0, floorCollider = null;
    let singleFloor = count === 1;
    const lifted = count > 1 && this.wasGrounded && dy <= 0 && m.y > SKIN_WIDTH;
    const highStep = lifted && this.grounded && m.y > 0.5 * MOVE.stepHeight;
    let retryBase = null, stoppedAtWall = false;
    // Track the first wall separately from the manual retry candidate.
    let wallFace = null, stepFace = null;
    for (let i = 0; i < count; i++) {
      let contact = this.kcc.computedCollision(i, this.kccContact);
      if (!contact) { wallFace = stepFace = null; continue; }
      // A tilted contact on the continuous base can lift the capsule even
      // while still grounded. Finish reading the original sweep before retrying.
      if (this.wasGrounded && dy < 0 && (this.grounded
        ? dt > 3 * GROUND_TICK && m.y > SKIN_WIDTH
        : dt > GROUND_TICK && m.y > 0.01)
        && i === 0 && count <= 2 && contact.normal1.y >= WALKABLE_NORMAL_Y
        && contact.collider === this.game.level?.baseGround
        && Math.abs(this.position.y - SKIN_WIDTH) < 0.005) retryBase = contact.collider;
      const baseOnly = count === 1 || (i === 1 && contact.collider === retryBase && contact.normal1.y >= WALKABLE_NORMAL_Y);
      if (retryBase && (baseOnly || (i === 1 && highWall(contact, this.position.y, this.R)))) {
        // For a grounded floor-only contact, leave the approach to a nearby
        // step alone. Probe one normal tick farther but never move farther.
        const probeScale = this.grounded && baseOnly ? 1 + GROUND_TICK / dt : 1;
        this.kcc.computeColliderMovement(this.collider, { x: dx * probeScale, y: 0, z: dz * probeScale },
          this.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.WORLD), c => c !== retryBase);
        const retry = this.kcc.computedMovement(this.kccProbe);
        const hits = this.kcc.numComputedCollisions();
        const clear = baseOnly && !hits && retry.y === 0
          && (retry.x - dx * probeScale) ** 2 + (retry.z - dz * probeScale) ** 2 < 1e-6 ** 2;
        // A short move must stop against the same wall on both sweeps.
        // Keep the original contact intact if the retry fails.
        const wall = hits === 1 && probeScale === 1 ? this.kcc.computedCollision(0, this.kccWall) : null;
        if (clear || (wall && highWall(wall, this.position.y, this.R) && Math.abs(retry.y) < 1e-5
          && (count === 2 ? wall.collider === contact.collider
            : retry.x * dx + retry.z * dz > 0.9 * (dx * dx + dz * dz)))) {
          if (probeScale === 1) m.copy(retry);
          else m.set(dx, 0, dz);
          this.grounded = true;
          if (wall) { contact = wall; stoppedAtWall = true; }
        }
      }
      // A capsule can roll up or bounce back off a high edge. The
      // rounded contact normal can look walkable even on a vertical box.
      // Keep the first stop only for the same lip with no lateral slide.
      if (lifted && !retryBase) {
        if (wallFace && wallFace === contact.collider && vx * vx + vz * vz < 1e-4
          && contact.normal1.y > 0
          && contact.witness1.y > this.position.y + MOVE.stepHeight - SKIN_WIDTH + STEP_SLOP) {
          if (i === count - 1 && wallFace.shapeType() === this.R.ShapeType.Cuboid) {
            m.copy(this.kccProbe);
            stoppedAtWall = true;
            break;
          }
        } else {
          wallFace = i < count - 1 && Math.abs(contact.normal1.y) < 0.005
            && Math.abs(contact.translationDeltaApplied.y) < 0.005 ? contact.collider : null;
          if (wallFace) this.kccProbe.copy(contact.translationDeltaApplied);
        }
      }
      if (contact.normal1.y < 0.999) floorOnly = false;
      else {
        // A single floor can report two contacts. Require both before omitting it on a retry.
        if (i === 1 && count === 2) singleFloor = !!floorCollider && contact.collider === floorCollider;
        floorCollider = contact.collider;
      }
      if (contact.normal1.y >= WALKABLE_NORMAL_Y) continue;
      // Rapier can report a second, tilted normal for the same flat floor.
      // Keep velocity if that contact allowed the full horizontal sweep.
      if (contact.normal1.y > 0 && this.wasGrounded && this.grounded) {
        if (floorCollider && contact.collider === floorCollider
          && (m.x - dx) ** 2 + (m.z - dz) ** 2 < 1e-6 ** 2) continue;
        // A triangle seam can report a steep normal while the controller
        // climbs straight up a walkable pitch. Leave near-vertical walls
        // alone, including the triangle-mesh screens along the yard ramps.
        if (contact.normal1.y > 0.1 && m.y > 0.001 && m.y < Math.hypot(m.x, m.z)
          && m.x * dx + m.z * dz > 0.7 * (dx * dx + dz * dz)
          && Math.abs(m.x * dz - m.z * dx) < 0.001 * (dx * dx + dz * dz)
          && contact.collider?.shapeType() === this.R.ShapeType.TriMesh) continue;
        // On the continuous base plane a tilted contact can arrive first.
        // Ignore its velocity correction only for a nearly complete level step.
        if (contact.collider && contact.collider === this.game.level?.baseGround
          && Math.abs(m.y) < 0.005 && m.x * dx + m.z * dz > 0.98 * (dx * dx + dz * dz)) continue;
      }
      if (!highStep && this.wasGrounded && dy < 0 && contact.normal1.y >= -0.001) stepFace = contact.collider;
      const { x, z } = contact.normal1;
      const len = Math.hypot(x, z);
      if (len < 0.001) continue;
      const nx = x / len, nz = z / len;
      const into = Math.min(0, vx * nx + vz * nz);
      // Do not let a sloped ceiling wedge the capsule against the floor.
      // Keep lateral travel so the player can strafe along the low edge.
      if (this.wasGrounded && this.grounded && contact.normal1.y < -0.1 && into < 0) {
        const push = Math.min(0, m.x * nx + m.z * nz);
        m.x -= push * nx;
        m.z -= push * nz;
        m.y = Math.max(0, m.y);
      }
      vx -= into * nx;
      vz -= into * nz;
    }

    // Manual step-up (Rapier's autostep is unreliable with capsules on box stairs):
    // if a grounded move was blocked horizontally, retry as up -> across -> down.
    const wantH = Math.hypot(desired.x, desired.z);
    let stepped = false;
    const headOn = vx * vx + vz * vz < 1e-4;
    // Near the step limit Rapier may lift the capsule slightly, or slide
    // backwards off the edge. Retry a head-on stop on that same box.
    let lipFace = null;
    if (stepFace && headOn && stepFace.shape.type === this.R.ShapeType.Cuboid) {
      const height = 2 * stepFace.shape.halfExtents.y;
      if (height > MOVE.stepHeight - SKIN_WIDTH && height <= MOVE.stepHeight) lipFace = stepFace;
    }
    const blockedAtTread = !stoppedAtWall && (m.y <= 1e-4 || lipFace) && wantH > 1e-4
      && Math.hypot(m.x, m.z) < wantH * (lipFace ? 1 : 0.8);
    if (blockedAtTread && (this.grounded || this.wasGrounded) && this.velocity.y <= 0.5) {
      // Even a tiny downward nudge can stall a sweep on a level floor.
      // Retry horizontally before stepping up. Keep only a nearly complete
      // sweep with no climb, allowing the normal snap down over the lip.
      let recovered = false;
      if (this.wasGrounded && this.grounded && floorOnly) {
        this.kcc.computeColliderMovement(this.collider, { x: dx, y: 0, z: dz },
          this.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.WORLD));
        const retry = this.kcc.computedMovement(this.kccProbe);
        if (retry.x * dx + retry.z * dz >= 0.98 * wantH * wantH && retry.y <= 0.005 && retry.y >= -GROUND_SNAP) {
          m.x = retry.x; m.z = retry.z; m.y = retry.y;
          this.grounded = this.kcc.computedGrounded();
          recovered = true;
        }
        // A perfectly flat floor can push the horizontal retry upward too.
        // Probe a body width past the endpoint to leave nearby walls and steps alone.
        // Keep the vertical contact and never move past the requested distance.
        if (!recovered && singleFloor && floorCollider && floorCollider === this.game.level?.baseGround
          && Math.abs(this.position.y - SKIN_WIDTH) < 0.005 && Math.abs(m.y) < 0.005
          && Math.hypot(m.x, m.z) < 0.2 * wantH && retry.x * dx + retry.z * dz > 0.95 * wantH * wantH
          && Math.abs(retry.y) <= SKIN_WIDTH) {
          const reach = 1 + 2 * MOVE.radius / wantH;
          const testX = dx * reach, testZ = dz * reach;
          this.kcc.computeColliderMovement(this.collider, { x: testX, y: 0, z: testZ },
            this.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, G.WORLD), c => c !== floorCollider);
          const across = this.kcc.computedMovement(this.kccProbe);
          if (!this.kcc.numComputedCollisions() && across.y === 0
            && (across.x - testX) ** 2 + (across.z - testZ) ** 2 < 1e-6 ** 2) {
            m.x = dx; m.z = dz;
            recovered = true;
          }
        }
      }
      const st = !recovered && this._tryStep(desired, m, lipFace);
      if (st) { m.x = st.x; m.y = st.y; m.z = st.z; this.grounded = stepped = true; }
    }

    // The other team's spawn room is closed. Stop at its edge as at a wall,
    // keeping motion along it.
    const fence = fenceMove(closedZones(this.game), this.team, this.position, m, MOVE.radius);
    this.position.x += m.x; this.position.y += m.y; this.position.z += m.z;
    this._syncBody();
    const travel = Math.hypot(m.x, m.z);
    if (this.grounded && this.wasGrounded && travel > 1e-4 && Math.abs(m.y) <= MOVE.stepHeight) {
      this.stepOffset = clamp(this.stepOffset - m.y, -0.28, 0.28);
    }

    if (!stepped) { this.velocity.x = vx; this.velocity.z = vz; }
    if (fence) {
      const into = this.velocity.x * fence.x + this.velocity.z * fence.z;
      if (into < 0) {
        this.velocity.x -= fence.x * into; this.velocity.z -= fence.z * into;
        this.fencedAt = this.time;
      }
    }
    if (this.velocity.y > 0 && m.y < desired.y * 0.5) this.velocity.y = 0; // ceiling

    if (this.grounded) {
      if (!this.wasGrounded) {
        let fall = -this.velocity.y;
        const delayed = dt > 2 * GROUND_TICK;
        if (dt > GROUND_TICK && fall > 0 && (delayed || this._delayedDropY === null)) {
          // Gravity is split around the sweep, so fall is the midpoint speed.
          const half = MOVE.gravity * dt * 0.5, start = fall - half;
          const impact = speedAfterDrop(start, -m.y);
          if (delayed && impact > fall) {
            // Late contact can be faster. Grounding can register two skin
            // widths early, and the usual midpoint sample can precede contact
            // by half a tick. Limit the reference cadence to 30–120 Hz.
            const meanTick = this._airTicks ? this.airTime / this._airTicks : GROUND_TICK;
            const sample = clamp(meanTick, GROUND_TICK / 2, 2 * GROUND_TICK);
            const near = Math.min(fall + half, speedAfterDrop(start, -m.y - 2 * SKIN_WIDTH));
            fall = Math.max(fall, near - 0.5 * MOVE.gravity * sample);
          } else fall = Math.min(fall, impact);
        }
        if (this._delayedDropY !== null) {
          // A clamped departure can leave more speed than the drop permits.
          fall = Math.min(fall, speedAfterDrop(0, this._delayedDropY - this.position.y));
          this._delayedDropY = null;
        }
        this.events.onLand?.(fall, this.airTime);
        const damage = Math.round((fall - 11) * 9);
        if (damage > 0) this.takeDamage(damage, null, { type: 'fall' });
      }
      // Each tick's downward sweep keeps ground contact. Carrying fall speed into the
      // next sweep also pushes against ramps, which makes climbing depend on tick rate.
      this.velocity.y = 0;
      this.lastGroundedTime = this.time;
      this.airTime = 0;
      this._airTicks = 0;
    } else {
      // Leaving a mantle can clamp the downward sweep even on a short tick.
      if (this.wasGrounded && dy < y) {
        this._delayedDropY = this.position.y - m.y;
        // A long sweep can skip the supported descent around a platform
        // lip. Estimate it from the lower hemisphere, stopping at the
        // capsule radius. This changes only the impact bound.
        if (dt > 2 * GROUND_TICK && floorOnly && floorCollider && floorCollider !== this.game.level?.baseGround
          && floorCollider.shapeType() === this.R.ShapeType.Cuboid) {
          const edge = floorCollider.projectPoint(this.position, false)?.point;
          if (edge && Math.abs(this._delayedDropY - edge.y - SKIN_WIDTH) < 0.005) {
            const r = MOVE.radius + SKIN_WIDTH;
            const d2 = (edge.x - this.position.x) ** 2 + (edge.z - this.position.z) ** 2;
            this._delayedDropY -= r - Math.sqrt(r * r - Math.min(d2, MOVE.radius ** 2));
          }
        }
      }
      this.airTime += dt;
      if (dt > 0) this._airTicks++;
    }
    if (this.position.y < -50) this.takeDamage(1000, null, { type: 'fall' });
    return travel;
  }

  /** Up/across/down step probe. Returns the total displacement or null if it doesn't help. */
  _tryStep(desired, base, lipFace) {
    const filter = groups(0xffff, G.WORLD), flags = this.R.QueryFilterFlags.EXCLUDE_SENSORS;
    const k = this.kcc, c = this.collider;
    const p0 = this.position, cy = p0.y + this.height / 2;
    // Up.
    k.computeColliderMovement(c, { x: 0, y: MOVE.stepHeight, z: 0 }, flags, filter);
    const up = k.computedMovement(this.kccProbe).y;
    if (up < 0.05) { this._syncBody(); return null; }
    // Across (at least a few cm so slow walking still finds the tread).
    const wantH = Math.hypot(desired.x, desired.z);
    const sc = Math.max(1, 0.04 / wantH);
    c.setTranslation({ x: p0.x, y: cy + up, z: p0.z });
    k.computeColliderMovement(c, { x: desired.x * sc, y: 0, z: desired.z * sc }, flags, filter);
    const a = k.computedMovement(this.kccProbe);
    const ax = a.x / sc, az = a.z / sc, acrossY = a.y;
    if (!Number.isFinite(ax) || !Number.isFinite(az)) { this._syncBody(); return null; }
    const baseH = Math.hypot(base.x, base.z);
    if (Math.hypot(ax, az) <= baseH + 1e-3) { this._syncBody(); return null; }
    // Down.
    c.setTranslation({ x: p0.x + ax, y: cy + up, z: p0.z + az });
    k.computeColliderMovement(c, { x: 0, y: -(up + 0.1), z: 0 }, flags, filter);
    const down = k.computedMovement(this.kccProbe);
    const grounded = k.computedGrounded();
    this._syncBody();
    let rise = up + down.y;
    if (rise > MOVE.stepHeight + 0.01) return null;
    // The down probe's endpoint can be back on the floor. Recover only
    // a backward slide, with support and a clear sweep across the lip.
    const retry = !grounded || rise < SKIN_WIDTH || base.y > 1e-4 || baseH >= wantH * 0.8;
    if (retry && !(lipFace && (grounded || this.grounded) && acrossY === 0 && down.x * ax + down.z * az < 0)) return null;
    const slid = retry || down.x ** 2 + down.z ** 2 > SKIN_WIDTH ** 2;
    let unsupportedLip = false;
    // A blocked sweep can report only floor contact. Check the lip
    // on a large grounded lift even if the wall never clipped velocity.
    if (slid || (this.wasGrounded && this.grounded && rise > MOVE.stepHeight / 2)) {
      const lip = k.computedCollision(0, this.kccContact);
      if (retry && !(lip?.collider === lipFace && lip.normal1.y > 0 && lip.normal1.y < WALKABLE_NORMAL_Y)) return null;
      if (lip?.normal1.y > 0 && lip.collider?.shapeType() === this.R.ShapeType.Cuboid) {
        // Keep small downward settling on the grounded approach. Otherwise
        // a transient gap under the feet increases the available step height.
        const settle = retry ? Math.min(0, base.y, rise)
          : !slid && base.y >= -SKIN_WIDTH ? Math.min(base.y, 0) : 0;
        const tolerance = retry ? 0.001 : STEP_SLOP;
        if (lip.witness1.y > p0.y + settle + up - SKIN_WIDTH + tolerance) {
          if (slid) return null;
          unsupportedLip = true;
        } else if (slid) {
          // A capsule bouncing off a steep lip can stay grounded a few cm
          // above its approach floor. Don't add that gap to the step limit.
          if (retry) {
            let floor = this.phys.raycast(p0, DOWN, MOVE.stepHeight, G.WORLD);
            if (!floor) {
              // On the lip the trailing hemisphere can still touch the approach.
              const back = MOVE.radius / wantH;
              _w.set(p0.x - desired.x * back, p0.y, p0.z - desired.z * back);
              floor = this.phys.raycast(_w, DOWN, MOVE.stepHeight, G.WORLD);
            }
            if (!floor || lip.witness1.y > floor.point.y + MOVE.stepHeight + tolerance) return null;
          }
          const contactRise = up + lip.translationDeltaApplied.y;
          if (contactRise > rise && contactRise <= up) rise = contactRise;
        }
      }
    }
    if (retry && rise <= Math.max(0, base.y)) return null;
    // Must land on a walkable tread.
    _w.set(p0.x + ax, p0.y + rise + 0.1, p0.z + az);
    const gh = this.phys.raycast(_w, DOWN, 0.4, G.WORLD);
    // The across sweep can auto-step a second crate. If the original
    // endpoint has no tread below it, dropping that lift may enter the crate.
    if (gh ? gh.normal.y < 0.7 : unsupportedLip || acrossY > SKIN_WIDTH) return null;
    this.velocity.y = Math.min(this.velocity.y, 0);
    return { x: ax, y: rise, z: az };
  }

  _footsteps(travel, dt) {
    if (!this.grounded || this.sliding || travel < (this.prone ? 0.05 : 0.5) * dt) return;
    const stride = this.prone ? MOVE.crawlCycle * 0.5 : this.sprinting ? 2.0 : this.crouching ? 1.1 : 1.6;
    const next = this.stepCycle + travel / stride;
    if (Math.floor(next) > Math.floor(this.stepCycle)) {
      const hit = this.phys.raycast(_sl.copy(this.position).setY(this.position.y + 0.2), DOWN, 0.6, G.WORLD);
      const surface = hit?.data?.surface ?? 'concrete';
      const vol = this.sprinting ? 0.9 : this.crouching ? 0.25 : 0.55;
      if (!this.prone) this.events.onStep?.(surface, vol);
    }
    this.stepCycle = next % 2;
  }

  /** Whether a body at `p` would reach into another team's spawn room. */
  closedAt(p) {
    return !!enemyZone(closedZones(this.game), this.team, p, MOVE.radius);
  }

  // ---------------- Mantle / vault ----------------
  // The lintel above an open window hides its sill from the normal top-down ledge
  // probe. Sweep the tucked capsule up to the near edge, then through the whole
  // opening. A blocked exit (or furniture on the approach) cancels the move.
  // Broken glass a body fits through adds its own entries (world/GlassBreak.js):
  // those take the body from anywhere in front of the opening and line it up
  // on the way to the sill (`snap`), and may be reached from one side only.
  _tryWindow(fwd) {
    const lists = [this.game.level?.windows, this.game.glass?.climbs];
    for (const list of lists) {
      const r = list?.length ? this._windowIn(list, fwd) : null;
      if (r !== null) return r;
    }
    return null; // No window in reach. A blocked sweep above explicitly vetoes a ledge climb.
  }

  _windowIn(list, fwd) {
    const p = this.position;
    for (const w of list) {
      if (!w.vaultable || p.y < w.y0 - 0.2 || p.y > w.y0 + w.sill + 0.1) continue;
      const dx = p.x - w.x, dz = p.z - w.z;
      const across = dx * w.nz - dz * w.nx, fit = w.w * 0.5 - MOVE.radius - (w.endMargin ?? 0.08);
      if (Math.abs(across) > (w.snap ? w.w * 0.5 - 0.1 : fit)) continue;
      const along = dx * w.nx + dz * w.nz, side = along < 0 ? 1 : -1;
      if (w.only && side !== w.only) continue;
      if (Math.abs(along) > 1.3 || side * (fwd.x * w.nx + fwd.z * w.nz) < 0.65) continue;
      const dir = new THREE.Vector3(side * w.nx, 0, side * w.nz);
      const margin = w.thick / 2 + MOVE.radius + 0.025;
      // Sideways onto the line through the opening (only for `snap` entries).
      const shift = clamp(across, -Math.max(0, fit), Math.max(0, fit)) - across;
      const peak = p.clone().addScaledVector(dir, Math.max(0, Math.abs(along) - margin));
      peak.x += shift * w.nz; peak.z -= shift * w.nx;
      peak.y = w.y0 + w.sill + 0.14;
      const end = peak.clone().addScaledVector(dir, Math.abs(along) - Math.max(0, Math.abs(along) - margin) + margin + (w.runout ?? 0.12));
      const sweep = (a, b) => this.phys.world.castShape(
        { x: a.x, y: a.y + MOVE.crouchHeight / 2, z: a.z }, { x: 0, y: 0, z: 0, w: 1 },
        _v.subVectors(b, a), this.crouchShape, 0, 1, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS,
        groups(0xffff, G.WORLD), this.collider);
      // A sill box or bench standing proud of the wall under a broken pane:
      // rise first, then over it.
      let lift = null;
      if (sweep(p, peak)) {
        // Clear of the face we are pressed against, then straight up.
        lift = w.snap ? p.clone().addScaledVector(dir, -0.05).setY(peak.y) : null;
        if (!lift || sweep(_sl.copy(p).addScaledVector(dir, -0.05), lift) || sweep(lift, peak)) return false;
      }
      if (sweep(peak, end) || this.closedAt(end)) return false;
      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      this._resetLean();
      this.mantle = {
        type: 'vault', window: true, t: 0, duration: clamp(0.51 - speed * 0.017, 0.38, 0.51) + (lift ? 0.1 : 0),
        start: p.clone(), lift, peak, end, fwd: dir, ledgeY: w.y0 + w.sill,
        crouchAfter: this.crouching && !this.sliding, exitSpeed: clamp(speed * 0.78, 2.8, w.exitCap ?? 5.5),
      };
      this.sliding = this.sprinting = this.tacSprint = this.grounded = false;
      this.lastGroundedTime = -Infinity;
      this.velocity.set(0, 0, 0);
      this.stepOffset = 0;
      this.setHeight(MOVE.crouchHeight);
      this.events.onMantle?.('vault', peak.y - p.y);
      return true;
    }
    return null;
  }

  /**
   * Probes the geometry in front of the player:
   *  1) a forward ray at knee/chest height must hit a wall close by,
   *  2) a downward ray just past the wall finds the ledge top,
   *  3) a capsule overlap checks there's room to stand on top,
   *  4) a second downward ray further on decides vault (thin obstacle) vs mantle (onto it).
   */
  tryMantle(fromJumpPress) {
    const fwd = this.forward(new THREE.Vector3());
    const windowVault = this._tryWindow(fwd);
    if (windowVault !== null) return windowVault;
    // A held jump must not chain through a second guard across the
    // flight. Only a fresh press requests a deliberate rail vault.
    if (fromJumpPress && this.game.level?.railVaults) {
      const railVault = this._windowIn(this.game.level.railVaults, fwd);
      if (railVault !== null) return railVault;
    }
    const R = 0.7;
    let wallDist = Infinity;
    for (const h of [0.55, 0.95, 1.4]) {
      const o = this.position.clone().setY(this.position.y + h);
      const hit = this.phys.raycast(o, fwd, R + MOVE.radius, G.WORLD);
      if (hit && Math.abs(hit.normal.y) < 0.4) { wallDist = Math.min(wallDist, hit.distance); }
    }
    if (wallDist === Infinity) return false;

    const probeFwd = wallDist + 0.3;
    const top = this.position.clone().addScaledVector(fwd, probeFwd).setY(this.position.y + 2.5);
    const down = new THREE.Vector3(0, -1, 0);
    const topHit = this.phys.raycast(top, down, 2.5, G.WORLD);
    if (!topHit || (!fromJumpPress && topHit.data?.guard)) return false;
    // On a curved or sloping surface, a point ray locates the panel but
    // places the capsule's uphill side inside it. Check the actual landing
    // footprint against the solid, even if a broken pane now admits rays.
    if (topHit.data?.mantleProfile) {
      const start = top.clone().addScaledVector(fwd, 0.25);
      start.y += MOVE.crouchHeight / 2;
      const landing = this.phys.world.castShape(start, { x: 0, y: 0, z: 0, w: 1 }, down,
        this.crouchShape, 0, 2.5, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS,
        groups(0xffff, G.WORLD), this.collider);
      if (!landing || landing.normal1.y < 0.7 || !this.phys.dataOf(landing.collider)?.mantleProfile) return false;
      topHit.point.y = top.y - landing.time_of_impact + SKIN_WIDTH;
    } else if (topHit.normal.y < 0.7) return false;
    const ledge = topHit.point.y - this.position.y;
    if (ledge < 0.45 || ledge > 2.25) return false;
    // A jump-press at low ledges should just jump if the player is already airborne high enough.
    if (!fromJumpPress && ledge < 0.9) return false;

    // Headroom above ledge (crouch height at least).
    const clear = (p, h) => {
      const hh = Math.max(0.05, (h - 2 * MOVE.radius) / 2);
      const shape = new this.R.Capsule(hh, MOVE.radius - 0.02);
      return !this.phys.world.intersectionWithShape({ x: p.x, y: p.y + h / 2 + 0.05, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, shape,
        undefined, groups(0xffff, G.WORLD), this.collider);
    };
    const ledgePos = topHit.point.clone().addScaledVector(fwd, 0.25);
    if (!clear(ledgePos, MOVE.crouchHeight)) return false;
    if (topHit.data?.guardedLanding) {
      // A floor probe can land beyond a thin guard. Check the whole
      // horizontal leg at the top of the lift before stepping across.
      const start = this.position.clone().setY(ledgePos.y + MOVE.crouchHeight / 2 + 0.05);
      const across = _v.subVectors(ledgePos, this.position).setY(0);
      if (this.phys.world.castShape(start, { x: 0, y: 0, z: 0, w: 1 }, across,
        this.crouchShape, 0, 1, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS,
        groups(0xffff, G.WORLD), this.collider)) return false;
    }

    // Vault: thin obstacle with floor on the far side at about our level.
    let type = ledge > MOVE.vaultMax ? 'mantle' : 'climb';
    let endPos = ledgePos.clone();
    if (ledge <= MOVE.vaultMax) {
      const far = this.position.clone().addScaledVector(fwd, wallDist + 1.15).setY(topHit.point.y + 0.2);
      const farHit = this.phys.raycast(far, down, ledge + 1.5, G.WORLD);
      if (farHit && farHit.point.y < topHit.point.y - 0.3) {
        const land = this.position.clone().addScaledVector(fwd, wallDist + 1.25);
        land.y = farHit.point.y;
        if (clear(land, MOVE.standHeight)) { type = 'vault'; endPos = land; }
      }
    }
    if (this.closedAt(endPos)) return false;
    const standRoom = clear(endPos, MOVE.standHeight);
    const hv = Math.hypot(this.velocity.x, this.velocity.z);
    // Vaults scale with approach speed so a sprint vault stays fluid; mantles scale with height.
    const travel = Math.hypot(endPos.x - this.position.x, endPos.z - this.position.z);
    const duration = type === 'vault' ? clamp(travel / Math.max(hv * 0.95, 4.2), 0.34, 0.52)
      : type === 'climb' ? 0.36 + ledge * 0.06 : 0.5 + (ledge - 1.15) * 0.18;
    this._resetLean();
    this.mantle = {
      type, t: 0, duration,
      start: this.position.clone(),
      peak: new THREE.Vector3(this.position.x + (endPos.x - this.position.x) * 0.5, topHit.point.y + 0.08, this.position.z + (endPos.z - this.position.z) * 0.5),
      ledgeY: topHit.point.y,
      end: endPos,
      exitSpeed: type === 'vault' ? Math.max(hv * 0.92, 3.6) : Math.min(hv * 0.6, 3),
      fwd,
      crouchAfter: !standRoom,
    };
    this.sliding = false;
    this.velocity.set(0, 0, 0);
    this.events.onMantle?.(type, ledge);
    return true;
  }

  _updateMantle(dt) {
    const m = this.mantle;
    this._delayedDropY = null;
    m.t += dt / m.duration;
    const t = Math.min(m.t, 1);
    if (m.window) {
      // Follow the two tested segments. Release beyond the outside face so gravity
      // handles the actual drop, including when leaving an upper floor.
      if (m.lift && t < 0.22) this.position.lerpVectors(m.start, m.lift, 1 - (1 - t / 0.22) ** 2);
      else if (m.lift && t < 0.44) this.position.lerpVectors(m.lift, m.peak, (t - 0.22) / 0.22);
      else if (t < 0.44) this.position.lerpVectors(m.start, m.peak, 1 - (1 - t / 0.44) ** 2);
      else {
        const u = (t - 0.44) / 0.56;
        this.position.lerpVectors(m.peak, m.end, u * u * (2 - u));
      }
    } else if (m.type === 'vault') {
      // Up and over in an arc: horizontal linear, vertical bump peaking above ledge.
      const hor = smoothstep(t);
      const p = m.start.clone().lerp(m.end, hor);
      const arc = Math.sin(Math.PI * Math.min(t * 1.15, 1));
      const base = THREE.MathUtils.lerp(m.start.y, m.end.y, hor);
      p.y = Math.max(base, base + arc * (m.ledgeY + 0.15 - Math.min(m.start.y, m.end.y)) * (t < 0.5 ? 1 : 1));
      if (t < 0.55) p.y = Math.max(p.y, THREE.MathUtils.lerp(m.start.y, m.ledgeY + 0.12, easeOutCubic(t / 0.55)));
      this.position.copy(p);
    } else {
      // Rise first (ease-out), then forward.
      const rise = easeOutCubic(Math.min(t / 0.65, 1));
      const fwdT = smoothstep(clamp((t - 0.4) / 0.6, 0, 1));
      this.position.set(
        THREE.MathUtils.lerp(m.start.x, m.end.x, fwdT),
        THREE.MathUtils.lerp(m.start.y, m.end.y, rise),
        THREE.MathUtils.lerp(m.start.z, m.end.z, fwdT),
      );
    }
    this.eyeHeight.target = m.window ? 0.93 : m.type === 'mantle' ? MOVE.eyeCrouch : MOVE.eyeStand - 0.2;
    this.eyeHeight.update(dt);
    if (m.crouchAfter || m.type === 'mantle') this.setHeight(MOVE.crouchHeight);
    this._syncBody();
    if (m.t >= 1) {
      this.mantle = null;
      this.crouching = m.crouchAfter || (m.window && !this.canStand());
      if (!this.crouching) this.setHeight(MOVE.standHeight);
      this.velocity.copy(m.fwd).multiplyScalar(m.exitSpeed);
      this.velocity.y = -1;
      if (m.window) return;
      this.grounded = true;
      this.lastGroundedTime = this.time;
      this.events.onLand?.(2.5, 0.2);
    }
  }

  // ---------------- Combat ----------------
  takeDamage(amount, attacker, info = {}) {
    if (!this.alive || this.game.mode?.key === 'explore') return 0;
    if (shielded(this, attacker)) return 0;
    if (this.game.settings.godMode && info.type !== 'fall') return 0;
    this.health -= amount;
    this.lastDamageTime = this.time;
    this.game.onPlayerDamaged?.(amount, attacker, info);
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this._resetLean();
      this.game.onActorKilled(this, attacker, info);
    }
    return amount;
  }

  regen(dt) {
    if (!this.alive) return;
    if (this.time - this.lastDamageTime > 4 && this.health < this.maxHealth) {
      this.health = Math.min(this.maxHealth, this.health + 25 * dt);
    }
  }

  // Hitboxes for bot bullets: head sphere + body capsule (+ legs).
  getHitboxes() {
    const p = this.position, h = this.height;
    const head = this.head;
    return [
      { part: 'head', a: head.clone().setY(head.y - HEAD_HALF), b: head.setY(head.y + HEAD_HALF), r: HEAD_RADIUS, mult: 1.5 },
      { part: 'torso', a: new THREE.Vector3(p.x, p.y + h * 0.5, p.z), b: new THREE.Vector3(p.x, p.y + this.eyeHeight.x - 0.25, p.z).addScaledVector(this.leanShift, SHOULDER_SHARE), r: TORSO_RADIUS, mult: 1 },
      { part: 'legs', a: new THREE.Vector3(p.x, p.y + 0.1, p.z), b: new THREE.Vector3(p.x, p.y + h * 0.5, p.z), r: 0.2, mult: 0.85 },
    ];
  }

  get center() { return new THREE.Vector3(this.position.x, this.position.y + this.height * 0.6, this.position.z).addScaledVector(this.leanShift, 0.22); }
  get head() { return this.eyePosition.clone().addScaledVector(UP, HEAD_CENTER); }
}

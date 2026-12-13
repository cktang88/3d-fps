// Player aim recoil: turns per-shot recoil (Weapon._fire -> shot.pitch/yaw) into real aim movement.
//  - Each kick is eased in over ~60 ms (KICK_RATE) instead of teleporting the view between frames.
//  - Nothing returns while the string continues: the shooter pulls down (mouse) to stay on target.
//  - When the trigger pauses, only part of the string's *uncompensated* climb settles back (rc.recS for a
//    single shot, sliding to rc.recL for 10+ shot strings; Insurgency / Tarkov style). Whatever the shooter
//    already pulled down is not "returned" a second time, so compensating never overshoots below the target.
// Pure logic (no THREE / DOM) so tools/spray_sim.mjs can drive it headless.

const KICK_RATE = 38; // 1/s, ~95% of a kick lands within 80 ms
const RETURN_RATE = 7; // 1/s, settle-back speed (scaled by stats.recoveryMul)

// Signed portion of a mouse delta that cancels a pending return.
function consumed(delta, pending) {
  return delta * pending < 0 ? Math.sign(delta) * Math.min(Math.abs(delta), Math.abs(pending)) : 0;
}

export class AimRecoil {
  constructor() { this.reset(); }

  reset() {
    this.pendP = 0; this.pendY = 0; // kick not yet applied to the view
    this.accP = 0; this.accY = 0; // uncompensated climb of the current string
    this.retP = 0; this.retY = 0; // settle-back still to apply
    this.n = 0; // shots in the current string
  }

  /** Register a shot (radians, +pitch = up, +yaw = left). */
  add(pitch, yaw) {
    this.pendP += pitch; this.pendY += yaw;
    this.accP += pitch; this.accY += yaw;
    this.n++;
  }

  /** Player mouse movement this frame (radians). Pulling against the recoil uses up the recoverable part. */
  look(dP, dY) {
    // A new tap can interrupt recovery. Spend the input only once, on
    // the older pending return first, then on the current string.
    const p = consumed(dP, this.retP), y = consumed(dY, this.retY);
    this.retP += p; this.retY += y;
    this.accP += consumed(dP - p, this.accP);
    this.accY += consumed(dY - y, this.accY);
  }

  /** Fraction of a string's climb that settles back by itself, by string length. */
  static settleFrac(rc, n) {
    const t = Math.min(1, Math.max(0, (n - 1) / 9));
    return rc.recS + (rc.recL - rc.recS) * t;
  }

  /** Per-frame: returns the aim change {dp, dy} (radians) to add to the view. */
  update(dt, w, elapsed = w.time - w.lastShotTime) {
    const s = w.stats;
    let dp = 0, dy = 0;
    // Ease pending kick in.
    if (this.pendP || this.pendY) {
      const a = 1 - Math.exp(-KICK_RATE * dt);
      const kp = this.pendP * a, ky = this.pendY * a;
      dp += kp; dy += ky; this.pendP -= kp; this.pendY -= ky;
      if (Math.abs(this.pendP) < 1e-6 && Math.abs(this.pendY) < 1e-6) { dp += this.pendP; dy += this.pendY; this.pendP = this.pendY = 0; }
    }
    // String ended (trigger paused a little longer than the cyclic interval)?
    const interval = 60 / (s.modes.includes('burst') && w.mode === 'burst' ? Math.max(s.rpm, s.burstRpm || 0) : s.rpm);
    const recovering = elapsed - Math.min(0.3, Math.max(0.16, interval * 1.35));
    let returnDt = dt;
    if (this.n > 0) {
      if (recovering <= 0) return { dp, dy };
      returnDt = Math.min(dt, recovering);
      const f = AimRecoil.settleFrac(s.rc, this.n);
      this.retP += this.accP * f; this.retY += this.accY * f;
      this.accP = this.accY = 0; this.n = 0;
    }
    // Settle back.
    if (this.retP || this.retY) {
      const b = 1 - Math.exp(-RETURN_RATE * (s.recoveryMul ?? 1) * returnDt);
      const rp = this.retP * b, ry = this.retY * b;
      dp -= rp; dy -= ry; this.retP -= rp; this.retY -= ry;
      if (Math.abs(this.retP) < 1e-5 && Math.abs(this.retY) < 1e-5) { this.retP = this.retY = 0; }
    }
    return { dp, dy };
  }
}

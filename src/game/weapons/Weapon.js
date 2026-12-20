import { computeStats } from './WeaponDefs.js';
import { clamp, DEG, smoothstep } from '../../core/MathUtil.js';

// Keep input gain in phase with the lens as it fades in and out.
export const lensBlend = ads => smoothstep(clamp((ads - 0.16) / 0.55, 0, 1));

// Spread bloom tuning (shared by player and bots). Each shot adds spreadPerShot*GAIN (cap CAP x spreadMax).
// Recovery starts after one capped shot interval plus DELAY. Every
// follow-up inherits a share of the bloom left by the previous shot.
export const BLOOM = { GAIN: 1.0, CAP: 1.0, ADS: 0.46, DELAY: 0.125, MOVE_ADS: 0.6 };

// Trigger presses that arrive while the weapon is still cycling (fire-rate
// cooldown, burst gap, pump or bolt, the end of a draw or reload) are latched
// and fired the instant it is ready, timed from the previous shot rather than
// the frame. Older presses are dropped so a spammed trigger never fires late.
// 200 ms covers a fast human tap cadence on a 360-420 rpm pistol (a 143-167 ms
// cycle) without a shot arriving noticeably after its click.
export const TAP_BUFFER = 0.2;
const TAP_QUEUE = 3;

// Recoil context modifiers (see docs/RECOIL_RESEARCH.md): hip fire kicks ~1.45x harder vertically and twice as
// wide; crouching braces the shooter; a bipod only works braced (crouched); moving/airborne fire is wild.
export const RECOIL_MOD = { hipV: 1.45, hipH: 2.0, crouchV: 0.85, crouchH: 0.8, bipodV: 0.55, bipodH: 0.45, moveV: 0.15, moveH: 0.4, air: 1.5 };

/**
 * Weapon gameplay logic shared by the player and bots.
 * States: idle | equip | reload | bolt | pump | melee | inspect
 * Handles fire modes (auto / semi / burst / pump / bolt), tac vs empty reload (+1 in chamber),
 * shell-by-shell shotgun loading (interruptible), ADS blend, sprint-to-fire lockout,
 * spread bloom and per-weapon recoil profiles (WeaponDefs rc; aim side in Recoil.js).
 */
export class Weapon {
  constructor(id, loadout = {}, owner = null) {
    this.id = id;
    this.owner = owner;
    this.loadout = { ...loadout };
    this.setLoadout(this.loadout, true);
    this.listeners = {};
    this.vmAdsFovDrop = 10;
    this.laserOn = true;
    this.zoomIndex = 1;
    this.resetForSpawn();
  }

  // Cached slots keep their attachments and preferences across lives, but
  // an action from the previous session must not block the next input.
  resetForSpawn() {
    this.refill();
    this._setState('idle');
    this.cooldown = 0;
    this.burstLeft = 0;
    this.taps = []; // weapon-clock times of latched trigger presses
    this.triggerHeld = false;
    this.adsT = 0; // 0 hip -> 1 fully aimed
    this.sprintT = 0;
    this.sprintLock = 0;
    this.spread = 0; // additive bloom (deg)
    this.shotIndex = 0;
    this.lastShotTime = -9;
    this.bloomRecoveryAt = 0;
    this.patternRecoveryAt = 0;
    this.time = 0;
    this.reloadType = null;
    this.reloadCommitted = false;
    this.reloadStage = null;
    this.ctx = null;
    this.chambered = true;
    this.inspectT = 0;
  }

  setLoadout(loadout, fill = false) {
    this.loadout = { ...loadout };
    const prevMag = this.stats?.mag;
    this.stats = computeStats(this.id, this.loadout);
    this.modeIndex ??= 0;
    this.modeIndex = Math.min(this.modeIndex, this.stats.modes.length - 1);
    if (fill || prevMag === undefined) {
      this.ammo = this.stats.mag;
      this.reserve = this.stats.reserve;
    } else {
      this.ammo = Math.min(this.ammo, this.stats.mag + (this.stats.closedBolt ? 1 : 0));
    }
  }

  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
  emit(evt, ...a) { this.listeners[evt]?.forEach((f) => f(...a)); }

  get mode() { return this.stats.modes[this.modeIndex]; }
  get busy() { return this.state !== 'idle'; }

  cycleMode() {
    if (this.stats.modes.length < 2) return false;
    this.modeIndex = (this.modeIndex + 1) % this.stats.modes.length;
    this.burstLeft = 0;
    this.taps.length = 0;
    this.emit('modeChange', this.mode);
    return true;
  }

  /**
   * Main-camera magnification at full ADS. Compact scopes leave the surrounding
   * world at 1x. The original 3.5x keeps its slight peripheral zoom.
   */
  zoom() {
    const s = this.stats;
    if (s.lensOnly) return 1;
    if (s.scope && !s.overlay) return Math.min(1.3, s.zoomLevel);
    if (s.variable) return s.variable[this.zoomIndex] ?? s.zoomLevel;
    return s.zoomLevel;
  }

  /** Magnification seen through a picture-in-picture lens. */
  lensZoom() { return this.stats.zoomLevel; }

  toggleZoom() {
    if (!this.stats.variable) return;
    this.zoomIndex = (this.zoomIndex + 1) % this.stats.variable.length;
  }

  mobility() { return this.stats.mobility; }
  adsMoveMult() { return this.stats.adsMove ?? 0.55; }
  blocksSprint() { return this.burstLeft > 0 || this.taps.length > 0 || this.time - this.lastShotTime < 0.15; }

  equip() {
    this.sprintLock = this.sprintT = 0;
    this._setState('equip', this.stats.equip);
    this.burstLeft = 0;
    this.taps.length = 0;
    this.adsT = 0;
    this.emit('equip');
  }

  _setState(s, dur = 0) {
    this.state = s;
    this.stateTime = 0;
    this.stateDur = dur;
  }

  canReload() {
    if (this.reserve <= 0) return false;
    const full = this.stats.mag + (this.stats.closedBolt && this.ammo > 0 ? 1 : 0);
    if (this.ammo >= full) return false;
    return this.state === 'idle' || this.state === 'inspect';
  }

  reload() {
    if (!this.canReload()) return false;
    this.burstLeft = 0;
    this.taps.length = 0;
    if (this.stats.tube) {
      this.reloadType = 'shell';
      this._setState('reload', this.stats.shellReload + this.stats.reloadRaise);
      this.reloadStage = 'start';
      this.emit('reloadStart', 'shell');
      return true;
    }
    const empty = this.ammo === 0;
    this.reloadType = empty ? 'empty' : 'tac';
    this.reloadCommitted = false;
    this._setState('reload', empty ? this.stats.emptyReload : this.stats.tacReload);
    this.emit('reloadStart', this.reloadType);
    return true;
  }

  cancelReload() {
    if (this.state !== 'reload') return;
    if (this.stats.tube) { this._setState('idle'); this.emit('reloadEnd', 'cancel'); return; }
    // Cancelling before 80% commit keeps the old count (CoD reload cancel).
    if (!this.reloadCommitted) { this._setState('idle'); this.emit('reloadEnd', 'cancel'); }
  }

  cancelInspect() {
    if (this.state === 'inspect') this._setState('idle');
  }

  inspect() {
    if (this.state !== 'idle') return;
    this._setState('inspect', 3.2);
    this.emit('inspect');
  }

  /**
   * Per frame update.
   * input: { fire (held), firePressed, firePresses (count, default 1 when firePressed), fireReleased,
   *          aim, sprinting, reloadPressed, canFire,
   *          crouched, moveF (0..1+ speed / run speed), airborne }   (stance fields optional)
   * Returns shots in time order: [{ pitch, yaw (rad, aim change; +yaw = left), spread (deg), age (s), ... }]
   */
  update(dt, input) {
    this.time += dt;
    this.ctx = input;
    this.stateTime += dt;
    // Cooldown may go negative within a frame so sustained fire carries the remainder (rpm is
    // frame-rate independent); it is re-clamped to 0 whenever the trigger isn't driving fire.
    this.cooldown -= dt;
    if (Math.abs(this.cooldown) < 1e-9) this.cooldown = 0;
    const s = this.stats;
    const shots = [];

    // ADS blend (hold), blocked while sprinting / equipping / sprint-reload for non-tube.
    const wantAds = input.aim && !input.sprinting && this.state !== 'equip' && this.state !== 'melee' && !input.mantling;
    const adsRate = 1 / Math.max(0.05, s.ads);
    this.adsT = clamp(this.adsT + (wantAds ? adsRate : -adsRate * 1.3) * dt, 0, 1);

    // Sprint pose + lockout.
    this.sprintT = clamp(this.sprintT + (input.sprinting ? 5 : -1 / Math.max(0.05, s.sprintToFire)) * dt, 0, 1);
    if (input.sprinting) this.sprintLock = s.sprintToFire;
    else this.sprintLock = Math.max(0, this.sprintLock - dt);

    // Spread recovery: only once the string has paused (sustained fire keeps blooming).
    const interval = 60 / s.rpm;
    const spread0 = this.spread, index0 = this.shotIndex;
    this._recover(spread0, index0, this.time, dt);

    // ---- State machine ----
    switch (this.state) {
      case 'equip':
        if (this.stateTime >= this.stateDur) this._setState('idle');
        break;
      case 'inspect':
        if (this.stateTime >= this.stateDur || input.fire || input.firePressed || input.aim || input.sprinting) this._setState('idle');
        break;
      case 'melee':
        if (this.stateTime >= this.stateDur) this._setState('idle');
        break;
      case 'bolt':
      case 'pump':
        if (this.stateTime >= this.stateDur) { this._setState('idle'); this.chambered = true; }
        break;
      case 'reload':
        this._updateReload(input);
        break;
    }

    // Auto reload on empty trigger pull.
    if (this.state === 'idle' && this.ammo === 0 && input.firePressed && this.reserve > 0) {
      this.emit('dry');
      this.reload();
    } else if (this.state === 'idle' && this.ammo === 0 && input.firePressed) {
      this.emit('dry');
    }
    if (this.ammo === 0) this.taps.length = 0; // the dry click answers every press

    // ---- Firing ----
    const canShoot = (this.state === 'idle' || (this.state === 'reload' && s.tube && this.ammo > 0 && input.firePressed))
      && this.sprintLock <= 0 && !input.sprinting && input.canFire !== false && this.ammo > 0;
    if (this.state === 'reload' && s.tube && canShoot) { this._setState('idle'); this.emit('reloadEnd', 'cancel'); }

    const mode = this.mode;
    const taps = this.taps;
    // Latch every press. The sprint-out has its own buffer in the caller (a
    // click there must also keep Shift from re-entering the sprint).
    if (input.firePressed && this.ammo > 0 && this.sprintLock <= 0 && !input.sprinting) {
      const n = Math.max(1, input.firePresses ?? 1);
      for (let i = 0; i < n; i++) taps.push(this.time);
    }
    // An automatic trigger that is still held drives fire itself.
    if (mode === 'auto' && input.fire && !input.fireReleased) taps.length = 0;
    while (taps.length && (this.time - taps[0] > TAP_BUFFER || taps.length > TAP_QUEUE)) taps.shift();
    // Time already past the end of the cycle within this tick, and how much of
    // it a latched press may claim: a press from an earlier frame fires at
    // the exact end of the cycle, a fresh one at this frame (never backdated).
    const credit = () => clamp(-this.cooldown, 0, dt);
    const tapAge = () => taps.length ? Math.min(credit(), this.time - taps[0]) : 0;
    const waiting = taps.length > 0 && taps[0] < this.time;
    let want = false;
    // A complete click can arrive between simulation frames. Its press still fires once.
    if (mode === 'auto') {
      want = input.fire || taps.length > 0;
      // Only a continuous hold can have a shot scheduled inside this tick.
      // Bots report firePressed on every held frame. A mouse can release
      // and press again in the same tick, even when it still reads held.
      if ((!this.triggerHeld || !input.fire || input.fireReleased) && !waiting) this.cooldown = Math.max(0, this.cooldown);
    } else if (mode === 'burst') {
      if (taps.length && this.burstLeft === 0 && this.cooldown <= 0 && canShoot) {
        // A fresh click starts now, without credit for the previous frame.
        // A latched one starts exactly at the end of the burst gap.
        this.cooldown = -tapAge();
        taps.shift();
        this.burstLeft = s.burst;
      }
      want = this.burstLeft > 0;
    } else want = taps.length > 0;

    this.triggerHeld = mode === 'auto' && canShoot && !!input.fire;
    let fired = 0;
    while (canShoot && want && this.cooldown <= 0 && this.ammo > 0 && fired < 4) {
      // lastShotTime stays on the delivery frame for animation and bot events.
      // Sustained modes keep their cadence. A fresh click has no credit, as
      // its cooldown was clamped above; a latched one fires at the cycle end.
      const age = mode === 'auto' || mode === 'burst' ? credit() : tapAge();
      if (mode !== 'burst') taps.shift();
      // A latched press can fire partway through a tick. Recover only up to it.
      if (!fired && age > 0) this._recover(spread0, index0, this.time - age, dt - age);
      const shot = this._fire();
      shot.age = age;
      this.bloomRecoveryAt -= shot.age;
      this.patternRecoveryAt = this.time - shot.age + Math.min(0.6, Math.max(0.25, interval * 1.5)) / s.recoveryMul;
      shots.push(shot);
      fired++;
      if (mode === 'burst') {
        this.burstLeft--;
        this.cooldown = 60 / s.burstRpm + (this.burstLeft > 0 ? 0 : s.burstDelay) - shot.age;
      } else {
        this.cooldown = interval - shot.age;
      }
      if (mode === 'bolt' && this.ammo > 0) { this.chambered = false; this._setState('bolt', s.boltTime); this.emit('bolt'); }
      if (mode === 'pump' && this.ammo > 0) { this.chambered = false; this._setState('pump', 60 / s.rpm); this.emit('pump'); }
      // Bolt and pump actions cycle by animation. Other modes may fire
      // several rounds (or latched presses) in one long frame.
      if (mode === 'bolt' || mode === 'pump' || (mode === 'burst' && this.burstLeft === 0)) break;
      want = mode === 'auto' ? input.fire || taps.length > 0 : mode === 'burst' ? this.burstLeft > 0 : taps.length > 0;
    }
    if (!fired && this.burstLeft > 0 && (this.ammo === 0 || !canShoot)) this.burstLeft = 0;
    if (!fired && !(want && canShoot)) this.cooldown = Math.max(0, this.cooldown);

    if (input.reloadPressed) this.reload();
    return shots;
  }

  // Bloom and pattern recovery over the `span` seconds ending at `until`.
  _recover(spread, index, until, span) {
    const s = this.stats;
    // The delay can expire halfway through a frame. Only credit the time after it.
    const recovering = until - this.bloomRecoveryAt;
    this.spread = recovering > 0 ? Math.max(0, spread - s.spreadRecovery * Math.min(recovering, span)) : spread;
    // Like spread, the pattern can begin recovering partway through a tick.
    const patternTime = until - this.patternRecoveryAt;
    this.shotIndex = index;
    if (patternTime > 0 && index > 0) {
      this.shotIndex = Math.max(0, index - Math.min(span, patternTime) * 20);
      // _fire floors the index. Keep rounding noise from skipping a whole step.
      const nearest = Math.round(this.shotIndex);
      if (Math.abs(this.shotIndex - nearest) < 1e-9) this.shotIndex = nearest;
    }
  }

  _updateReload(input) {
    const s = this.stats;
    if (input.sprinting && s.tube) { /* shotgun keeps loading while sprinting */ }
    if (this.reloadType === 'shell') {
      if (this.stateTime >= this.stateDur) {
        if (this.ammo < s.mag && this.reserve > 0) {
          this.ammo++; this.reserve--;
          this.emit('shellIn');
        }
        if (this.ammo >= s.mag || this.reserve <= 0) {
          // Rack if we started empty.
          if (!this.chambered) { this._setState('pump', s.rackTime + 0.15); this.emit('pump'); }
          else { this._setState('idle'); this.emit('reloadEnd', 'done'); }
        } else {
          this._setState('reload', s.shellReload);
          this.emit('shellStart');
        }
      }
      return;
    }
    const t = this.stateTime / this.stateDur;
    if (!this.reloadCommitted && t >= 0.8) {
      this.reloadCommitted = true;
      const plusOne = this.reloadType === 'tac' && s.closedBolt ? 1 : 0;
      const need = s.mag + plusOne - this.ammo;
      const take = Math.min(need, this.reserve);
      this.ammo += take; this.reserve -= take;
      this.emit('reloadCommit');
    }
    if (this.stateTime >= this.stateDur) {
      this._setState('idle');
      this.chambered = true;
      this.emit('reloadEnd', 'done');
    }
  }

  currentSpread(moveFactor = 0, airborne = false, crouched = false) {
    const s = this.stats;
    // A braced bipod (crouched) soaks most of the bloom: the LMG's job is sustained fire from a position.
    const bloom = Math.min(s.spreadMax * BLOOM.CAP, this.spread) * (crouched && s.braced ? 0.5 : 1);
    const aimedBloom = bloom * BLOOM.ADS;
    const hip = (this.laserOn ? s.hipSpread : s.hipSpreadOff) + bloom + moveFactor * 0.6 * 2.2 + (airborne ? 3 : 0);
    const ads = s.adsSpread + aimedBloom + moveFactor * BLOOM.MOVE_ADS + (airborne ? 2 : 0);
    return (hip + (ads - hip) * smoothstep(this.adsT)) * (crouched ? 0.8 : 1);
  }

  /** Stance / ADS / attachment multipliers for the recoil of the next shot: { v, h }. */
  recoilMods(ctx = this.ctx || {}) {
    const s = this.stats, M = RECOIL_MOD, a = this.adsT;
    let v = (M.hipV + (1 - M.hipV) * a) * s.vRecoilMul, h = (M.hipH + (1 - M.hipH) * a) * s.hRecoilMul;
    if (ctx.crouched) {
      if (s.braced) { v *= M.bipodV; h *= M.bipodH; } else { v *= M.crouchV; h *= M.crouchH; }
    }
    const mv = Math.min(1.3, ctx.moveF || 0);
    v *= 1 + M.moveV * mv; h *= 1 + M.moveH * mv;
    if (ctx.airborne) { v *= M.air; h *= M.air; }
    return { v, h };
  }

  /**
   * Recoil of string shot i in degrees [up, right] before stance modifiers: a learnable climb
   * (first-shot jump, build-up over shots 1-5, then settle to `tail`) with a mostly-rightward drift and a
   * per-weapon wander, plus bounded randomness (vertical vj, horizontal jit that grows with sustained fire).
   */
  static recoilShape(rc, i, driftMul = 1, rnd = Math.random) {
    const shape = i === 0 ? rc.first : i <= 5 ? 1 + 0.04 * i : rc.tail + (1.2 - rc.tail) * Math.exp(-(i - 5) / 4);
    const up = rc.up * shape * (1 + rc.vj * (rnd() * 2 - 1));
    const right = rc.h * driftMul + rc.wa * Math.sin((2 * Math.PI * i) / rc.wp + rc.ph)
      + rc.jit * (1 + Math.min(i, 10) * 0.05) * (rnd() * 2 - 1);
    return [up, right];
  }

  _fire() {
    const s = this.stats;
    // Capture pre-shot spread even when this update emits several shots.
    const ctx = this.ctx || {};
    const spread = this.currentSpread(ctx.moveF || 0, !!ctx.airborne, !!ctx.crouched);
    this.ammo--;
    this.lastShotTime = this.time;
    this.bloomRecoveryAt = this.time + BLOOM.DELAY + Math.min(60 / s.rpm, 0.15);
    const idx = Math.floor(this.shotIndex);
    const [up, right] = Weapon.recoilShape(s.rc, idx, s.driftMul ?? 1);
    this.shotIndex += 1;
    const m = this.recoilMods(ctx);
    const pitch = up * m.v * DEG;
    const yaw = -right * m.h * DEG; // +yaw turns left
    const spreadBefore = this.spread;
    this.spread = Math.min(s.spreadMax * BLOOM.CAP, this.spread + s.spreadPerShot * BLOOM.GAIN);
    this.inspectT = 0;
    const shot = { pitch, yaw, spread, spreadBloom: spreadBefore, index: idx, pellets: s.pellets || 1 };
    this.emit('fire', shot);
    if (this.ammo === 0) this.emit('empty');
    return shot;
  }

  melee() {
    if (this.state === 'melee' || this.state === 'equip') return false;
    if (this.state === 'reload') this.cancelReload();
    this._setState('melee', 0.55);
    this.adsT = 0;
    this.emit('melee');
    return true;
  }

  refill() {
    this.ammo = this.stats.mag;
    this.reserve = this.stats.reserve;
  }
}

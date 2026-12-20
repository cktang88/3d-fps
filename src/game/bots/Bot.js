import * as THREE from 'three';
import { deploymentRoute } from './Deployment.js';
import { MOVE } from '../Player.js';
import { Weapon } from '../weapons/Weapon.js';
import { WEAPONS } from '../weapons/WeaponDefs.js';
import { applySpread } from '../Ballistics.js';
import { canSee, reportObscured } from './Sight.js';
import { assist, coveredReport, nearReport, rearCheck } from './Squad.js';
import { G } from '../../core/Physics.js';
import { clamp, damp, DEG, rand, randSign, rayCapsule } from '../../core/MathUtil.js';
import { SPAWN_PROTECT, isProtected, mayFire, shielded } from '../SpawnProtect.js';
import { closedZones, enemyZone } from '../../world/SpawnZones.js';

// Difficulty table (spec §6). Aim error is e0 (fresh) settling to eMin degrees
// over tau seconds; lag is how late, in seconds, a bot reads a change in its
// target's movement.
export const DIFFICULTY = {
  recruit: { reaction: [0.7, 0.15], e0: 6, eMin: 1.5, tau: 1.5, lag: 0.4, head: 0.05, recoilCtl: 0.3, turn: 180, jump: 0, label: 'Recruit' },
  regular: { reaction: [0.45, 0.1], e0: 4.5, eMin: 1.0, tau: 1.0, lag: 0.3, head: 0.15, recoilCtl: 0.55, turn: 300, jump: 0.05, label: 'Regular' },
  hardened: { reaction: [0.3, 0.08], e0: 3, eMin: 0.5, tau: 0.7, lag: 0.22, head: 0.3, recoilCtl: 0.75, turn: 450, jump: 0.08, label: 'Hardened' },
  veteran: { reaction: [0.22, 0.05], e0: 2, eMin: 0.35, tau: 0.5, lag: 0.15, head: 0.45, recoilCtl: 0.9, turn: 600, jump: 0.1, label: 'Veteran' },
};

const BOT_NAMES = ['Viper', 'Ghost', 'Reaper', 'Havoc', 'Nomad', 'Raven', 'Saber', 'Hunter', 'Wolf', 'Kodiak', 'Spectre', 'Bishop', 'Rook', 'Talon', 'Dagger', 'Echo', 'Frost', 'Gunner', 'Jester', 'Mako', 'Onyx', 'Phantom', 'Razor', 'Tank'];
let nameIdx = Math.floor(Math.random() * BOT_NAMES.length);

const LOADOUTS = [
  { w: 'm4', att: { optic: 'reddot', underbarrel: 'vgrip', muzzle: 'flashhider' } },
  { w: 'ak', att: { optic: 'holo', muzzle: 'brake' } },
  { w: 'mp5', att: { optic: 'reddot' } },
  { w: 'vss', att: { optic: 'reddot' } },
  { w: 'scar', att: { optic: 'acog' } },
  { w: 'rpk', att: { optic: 'holo' } },
  { w: 'm870', att: {} },
  { w: 'm24', att: { optic: 'acog' } },
  { w: 'm4', att: { optic: 'holo', muzzle: 'suppressor' } },
];

// Bot sight: half-angles in degrees of the clear cone and of the outer edge,
// where only movement faster than edgeSpeed (m/s, above a crouch or slow
// walk) or gunfire within edgeRange metres is noticed. Anyone within touch
// metres is felt from any side.
export const VIEW = { cone: 50, edge: 75, edgeRange: 25, edgeSpeed: 2.6, touch: 1.5 };

const CORPSE = { alive: false, position: new THREE.Vector3() };
const STOP = new THREE.Vector3();
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3(), _e = new THREE.Vector3();
const wrapYaw = (angle) => THREE.MathUtils.euclideanModulo(angle + Math.PI, 2 * Math.PI) - Math.PI;

// Borrow these only for synchronous calculations. Public position getters
// still return independent vectors, including for actors outside the bot class.
const _center = new THREE.Vector3(), _head = new THREE.Vector3(), _look = new THREE.Vector3();
const _sound = new THREE.Vector3();
const _lof = new THREE.Vector3(), _allyFoot = new THREE.Vector3(), _allyHead = new THREE.Vector3();
// A teammate in the way only delays the shot. After this long, fire anyway.
const ALLY_BLOCK_PATIENCE = 1.2;
const _los = new THREE.Vector3(), _side = new THREE.Vector3(), _up = new THREE.Vector3();
// The courtyard's open container is out of sight of most perimeter slots.
const CONTROL_CONTAINER = new THREE.Vector3(-2, 0.16, 3);

/**
 * Bot = perception + memory + utility-scored goal selection + small action FSM + aim model.
 * Movement is driven through a recast Crowd agent (path following + local avoidance) so bots
 * stay on the navmesh; the bot sets move targets or direct velocities (for strafing).
 */
export class Bot {
  // Several loadouts share the same third-person model.
  static modelKeys = [...new Set(LOADOUTS.map(({ w }) => WEAPONS[w].model))];

  constructor(game, team, difficulty = 'regular') {
    this.game = game;
    this.team = team;
    this.name = BOT_NAMES[nameIdx++ % BOT_NAMES.length];
    this.diffKey = difficulty;
    this.diff = DIFFICULTY[difficulty];
    this.ping = 20 + ((Math.random() * 60) | 0);
    this.maxHealth = 100;
    this.health = 100;
    this.alive = false;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.aimYaw = 0; this.aimPitch = 0;
    this.crouch = 0;
    this.stats = { kills: 0, deaths: 0, assists: 0, score: 0 };
    this.memory = new Map(); // actor -> record
    // A one-shot directional cue can interrupt a look without cancelling a route.
    this.attention = {
      point: new THREE.Vector3(), bearing: new THREE.Vector3(), kind: 'sound',
      source: null, until: -1, weight: 0, at: 0,
    };
    this.target = null;
    this.goal = 'patrol';
    this.goalTimer = 0;
    this.thinkTimer = Math.random() * 0.5;
    this.perceiveTimer = Math.random() * 0.1;
    this.strafeTimer = 0;
    this.strafeDir = 1;
    this.aimErr = new THREE.Vector3();
    this.aimErrT = new THREE.Vector3();
    this.trackVel = new THREE.Vector3(); // the target's movement as this bot has read it
    this.aimErrTimer = 0;
    this.trackTime = 0;
    this.burstCount = 0;
    this.burstPause = 0;
    this.suppression = 0;
    this.lastHitTime = -9;
    this.lastFiredTime = undefined;
    this.moveTarget = null;
    this.coverPos = null;
    this.peekTimer = 0;
    this.repathTimer = 0;
    this.stuckTimer = 0;
    this.patrolAnchor = new THREE.Vector3();
    this.previousPatrol = null;
    this.responding = false;
    this.controlRole = null;
    this.contestTime = this.searchUntil = 0;
    this.holdUntil = this.reportUntil = this.assistAfter = 0;
    this.assignment = null;
    this.lossPoint = new THREE.Vector3();
    this.lossUntil = this.checkAfter = 0;
    this.watch = null;
    this.grenades = 1;
    this.smokes = 1;
    this.lastSmokeAt = -Infinity;
    this.throwUntil = 0;
    this.jumpY = 0; this.jumpV = 0;
    this.time = 0;
    this.damageLog = new Map();
    this.pickLoadout();
  }

  pickLoadout() {
    const lo = LOADOUTS[(Math.random() * LOADOUTS.length) | 0];
    this.weapon = new Weapon(lo.w, lo.att, this);
    this.weapon.laserOn = false;
  }

  get center() { return this._centerAt(new THREE.Vector3()); }
  _centerAt(out) { return out.set(this.position.x, this.position.y + 1.1 - this.crouch * 0.35 + this.jumpY, this.position.z); }
  get head() { return this._headAt(new THREE.Vector3()); }
  _headAt(out) { return out.set(this.position.x, this.position.y + 1.62 - this.crouch * 0.5 + this.jumpY, this.position.z); }
  get eye() { return this._eyeAt(new THREE.Vector3()); }
  _eyeAt(out) { return out.set(this.position.x, this.position.y + 1.55 - this.crouch * 0.5 + this.jumpY, this.position.z); }

  getHitboxes() { return this.model ? this.model.hitboxes(this) : []; }

  spawn(pos, yaw) {
    this.position.copy(pos);
    this.deployment = deploymentRoute(this);
    this.yaw = this.aimYaw = wrapYaw(yaw);
    this.pitch = this.aimPitch = 0;
    this._rcP = this._rcY = 0;
    this.health = this.maxHealth;
    this.alive = true;
    this.memory.clear();
    this.attention.until = -1;
    this.attention.kind = 'sound';
    this.attention.source = this.lastAttacker = null;
    this.lastHitTime = -9;
    this.lastFiredTime = undefined;
    this.target = null;
    // A timed first think should not send the opening group on an
    // unrelated patrol before it has a chance to take the assigned route.
    this.goal = this.game.mode?.control ? 'control' : 'patrol';
    this.goalTimer = this.strafeTimer = this.brakeTimer = this.peekTimer = 0;
    this.repathTimer = this.stuckTimer = this._doorTime = this._step = 0;
    this._stepSide = 1;
    this.previousPatrol = null;
    this.responding = false;
    this.controlRole = null;
    this.contestTime = this.searchUntil = 0;
    this.holdUntil = this.reportUntil = this.assistAfter = 0;
    this.assignment = null;
    this.lossUntil = this.checkAfter = 0;
    this.watch = null;
    this._lastTarget = null;
    this._moveMode = null;
    this._passDoor = this._rearDoor = this._doorExit = this._yieldDoor = this._doorLeader = null;
    this.moveTarget = null;
    this.coverPos = null;
    this.suppression = 0;
    this.crouch = 0;
    this.grenades = 1;
    this.smokes = 1;
    this.throwUntil = 0;
    this.damageLog.clear();
    if (Math.random() < 0.3) this.pickLoadout();
    this.weapon.refill();
    this.weapon.equip();
    this.spawnProtect = SPAWN_PROTECT;
    this.velocity.set(0, 0, 0);
    this.jumpY = 0; this.jumpV = 0;
    this.trackTime = 0;
    if (this.agent) this.agent.teleport(pos);
    // Leave the previous body on the floor: swap to the spare character so the corpse can finish
    // its fall / sink while we respawn elsewhere.
    if (this.model && this.model.deadTime > 0 && this.model.root.visible && this.spareModel) {
      const corpse = this.model;
      this.model = this.spareModel;
      this.spareModel = corpse;
      this.corpse = corpse;
      if (!this.model.root.parent && corpse.root.parent) corpse.root.parent.add(this.model.root);
    }
    this.model?.onSpawn(this);
  }

  // ---------------- Perception ----------------
  perceive(dt) {
    const g = this.game;
    const eye = this._eyeAt(_e);
    const fwd = _w.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    for (const a of g.actors) {
      if (a === this || !a.alive) continue;
      if (g.mode.teams && a.team === this.team) continue;
      const center = a instanceof Bot ? a._centerAt(_center) : a.center;
      const toA = _v.subVectors(center, eye);
      const dist = toA.length();
      if (dist > 90 && !this.memory.has(a)) continue;
      toA.divideScalar(dist || 1);
      const flat = Math.hypot(toA.x, toA.z) > 1e-4 ? _f.set(toA.x, 0, toA.z).normalize() : fwd;
      const cosA = flat.dot(fwd);
      // A clear 100° cone ahead. Further to the side a bot catches only quick
      // movement or a muzzle flash, and only nearby. Behind it, a crouched or
      // slow walker goes unseen until close enough to touch, and unheard.
      const inFov = cosA > Math.cos(VIEW.cone * DEG);
      const speed = Math.hypot(a.velocity?.x ?? 0, a.velocity?.z ?? 0);
      const firing = a.lastFiredTime !== undefined && g.time - a.lastFiredTime < 0.3;
      const inPeriph = !inFov && cosA > Math.cos(VIEW.edge * DEG) && dist < VIEW.edgeRange
        && (speed > VIEW.edgeSpeed || firing);
      const touching = dist < VIEW.touch;
      let rec = this.memory.get(a);
      let visible = false, peekOnly = false;
      if (dist <= 90 && (inFov || inPeriph || touching)) {
        const head = a instanceof Bot ? a._headAt(_head) : a.head;
        if (a.isPlayer && a.lean) {
          // At a corner the player can be visible with the torso still behind cover.
          const bodyVisible = canSee(g, eye, center);
          visible = bodyVisible || canSee(g, eye, head);
          peekOnly = visible && !bodyVisible;
        } else visible = canSee(g, eye, head) || canSee(g, eye, center);
      }
      if (visible) {
        if (!rec) { rec = this._newRec(a.position); this.memory.set(a, rec); }
        rec.peekOnly = peekOnly;
        if (!rec.visible) rec.vel.set(0, 0, 0), rec.lastPos.copy(a.position);
        let factor = inFov ? 1 : touching ? 2 : 0.4;
        if (a.crouching) factor *= 0.75;
        factor *= clamp(1.4 - dist / 80, 0.35, 1.4);
        if (firing) factor *= 2;
        rec.seen += factor * dt;
        // Each fresh sighting rolls its own human-like reaction time (difficulty table).
        if (!rec.spotted && rec.react === undefined) rec.react = this._rollReaction();
        if (rec.seen > rec.react || (dist < 3 && inFov) || touching) {
          if (!rec.spotted) {
            rec.spotted = true; rec.spottedAt = g.time;
            this.thinkTimer = 0;
          }
        }
        rec.vel.subVectors(a.position, rec.lastPos).divideScalar(Math.max(dt, 0.05));
        if (rec.vel.length() > 12) rec.vel.set(0, 0, 0);
        rec.lastPos.copy(a.position);
        rec.lastTime = g.time;
        if (rec.spotted) {
          (rec.lastVisualPos ??= new THREE.Vector3()).copy(rec.lastPos);
          rec.lastVisualTime = g.time;
          rec.sawInjury = a.health < 50;
          if (!rec.visible) this.thinkTimer = 0;
        }
        rec.visible = true;
        rec.heard = false;
      } else if (rec) {
        this._loseSight(a, rec);
        rec.seen = Math.max(0, rec.seen - dt * 0.5);
        // Out of sight for a while: re-acquiring needs a (shorter) reaction again. Pre-aiming a known
        // angle still helps — seen time only partially decays.
        if (rec.spotted && g.time - rec.lastVisualTime > 1.2) { rec.spotted = false; rec.react = this._rollReaction() * 0.6; rec.seen = Math.min(rec.seen, rec.react * 0.4); }
      }
      // Hearing: player footsteps.
      if (!visible && a.noise && dist < a.noise) this.hear(a, a.position, 'step', a.noise);
    }
    // Forget stale.
    for (const [a, rec] of this.memory) {
      if (!a.alive || g.time - rec.lastTime > (rec.heard ? 3.5 : 8)) this.memory.delete(a);
    }
  }

  _rollReaction() {
    const [m, s] = this.diff.reaction;
    // Roughly normal (sum of uniforms), clamped to stay human.
    const n = (Math.random() + Math.random() + Math.random() - 1.5) * 1.4;
    return clamp(m + n * s, m * 0.6, m * 1.8);
  }

  _newRec(pos) {
    return { seen: 0, lastPos: pos.clone(), lastTime: this.game.time, vel: new THREE.Vector3(), visible: false, spotted: false, react: undefined };
  }

  // A perception tick, a sound or the tracking check can discover the same
  // occlusion. Reconsider the target just once when confirmed sight is lost.
  _loseSight(actor, rec) {
    if (actor === this.target && rec.visible && rec.spotted) this.thinkTimer = 0;
    rec.visible = false;
  }

  // The reaction delay is paid once per glance. Repeated sounds from the
  // same place extend it without postponing it or snapping the bot around.
  _notice(point, source, weight, kind = 'sound') {
    const cue = this.attention, now = this.game.time;
    const active = cue.until > now, loss = kind === 'loss';
    // Each loss is a distinct event, even when both cues are anonymous.
    const repeat = active && !loss && cue.kind !== 'loss' && source === cue.source;
    if (active && cue.weight > weight) return;
    if (active && !repeat && weight === cue.weight && now < cue.at + 0.45) return;
    const reaction = loss ? this._rollReaction() : this.diff.reaction[0];
    const start = now + reaction * (weight >= 4 ? 0.18 : 0.32);
    cue.at = repeat ? Math.min(cue.at, start) : start;
    cue.source = source;
    cue.point.copy(point);
    cue.point.y += 1.32;
    cue.kind = kind;
    // Keep the initial glance direction even when the route passes the fallen ally.
    if (loss) cue.bearing.subVectors(cue.point, this.eye);
    // A passing cue gives only a direction. Walking across it must not turn
    // the listener toward the temporary point used to represent that direction.
    if (kind === 'pass') cue.bearing.subVectors(point, this.position);
    cue.weight = weight;
    // Enough time to turn from a rear cue even at recruit difficulty.
    cue.until = now + 180 / this.diff.turn + 0.85;
    this.thinkTimer = Math.min(this.thinkTimer, 0.12);
  }

  noticeLoss(pos, report, witnessed) {
    if (!this.alive) return;
    // Remember the site of the loss only if personally witnessed.
    if (witnessed) {
      this.lossPoint.copy(pos);
      this.lossUntil = this.game.time + 10;
    }
    // A nearby cry draws attention to the teammate, never to an unseen killer.
    this._notice(report || pos, null, report ? 3.5 : witnessed ? 2.5 : 2, 'loss');
  }

  hear(actor, pos, kind = 'shot', radius = Infinity) {
    const g = this.game;
    if (!this.alive || actor === this || (g.mode.teams && actor.team === this.team)) return;
    let rec = this.memory.get(actor);
    const d = this.position.distanceTo(pos);
    if (d > radius) return;
    const weight = kind === 'step' ? 1.5 : kind === 'handling' ? 1 : kind === 'movement' ? 2 : d < 28 ? 3 : 2;
    if (g.time < rec?.listenAfter && weight <= rec.listenWeight) return;
    if (rec?.visible) {
      if (rec.lastTime === g.time && !reportObscured(g, this, rec.lastVisualPos)) return;
      const eye = this.eye;
      if (canSee(g, eye, actor.head) || canSee(g, eye, actor.center)) return;
      this._loseSight(actor, rec);
    }
    // A wall muffles distant events. Only test occlusion once per sound
    // sample, and never spend a ray on an out-of-range or visible source.
    const muffled = d > 2 && !g.physics.lineOfSight(this.eye, _sound.copy(pos).setY(pos.y + 1.25));
    if (muffled && d > radius * (kind === 'step' ? 0.35 : 0.52)) return;
    // A noise gives an approximate area frozen at the instant of the event.
    const cell = Math.max(1, Math.min(8, d * (muffled ? 0.27 : 0.12)));
    _sound.set((Math.floor(pos.x / cell) + 0.5) * cell, pos.y, (Math.floor(pos.z / cell) + 0.5) * cell);
    if (kind !== 'ambient') {
      if (!rec) { rec = this._newRec(_sound); this.memory.set(actor, rec); }
      rec.lastPos.copy(_sound); rec.lastTime = g.time; rec.heard = true;
      rec.listenAfter = g.time + 0.18;
      rec.listenWeight = weight;
      rec.vel.set(0, 0, 0);
    }
    this._notice(_sound, kind === 'ambient' ? null : actor, weight);
  }

  onDamaged(amount, attacker, blastOrigin) {
    this.lastHitTime = this.game.time;
    this.suppression = Math.min(1, this.suppression + 0.4);
    if (blastOrigin) {
      this._notice(blastOrigin, null, 5);
    } else if (attacker && attacker !== this && attacker.alive) {
      this.hear(attacker, attacker.position);
      const rec = this.memory.get(attacker);
      if (rec) {
        if (rec.react === undefined) rec.react = this._rollReaction();
        rec.seen = Math.max(rec.seen, rec.react * 0.6);
        this._notice(rec.lastPos, attacker, 5);
        if (!this.target || !this.memory.get(this.target)?.visible) this.target = attacker;
      }
    }
    this.thinkTimer = Math.min(this.thinkTimer, 0.1);
    this.aimErrTimer = 0;
  }

  onSuppressed(by, amt, direction) {
    if (!this.alive || by === this || (by && this.game.mode.teams && by.team === this.team)) return;
    this.suppression = Math.min(1, this.suppression + amt * 0.25);
    if (!direction && !by) return;
    // Sample a bearing, not the source's position or its distance. A pass
    // alone cannot identify a target or add one to visual memory.
    if (direction) _sound.copy(direction).negate();
    else _sound.subVectors(by.position, this.position).normalize();
    _sound.multiplyScalar(12).add(this.position);
    this._notice(_sound, by, 4, 'pass');
  }

  // ---------------- Decision making ----------------
  selectTarget() {
    let best = null, bestScore = -Infinity;
    for (const [a, rec] of this.memory) {
      if (!a.alive) continue;
      // Rank contacts by the information this bot actually has.
      const d = rec.lastPos.distanceTo(this.position);
      let s = -d * 0.05;
      if (rec.visible && rec.spotted) s += 10;
      else if (a === this.attention.source && this.game.time < this.attention.until) s += 1.25;
      if (this.lastAttacker === a) s += 2;
      s -= (this.game.time - rec.lastTime) * 0.5;
      if (rec.visible && rec.spotted && rec.sawInjury) s += 1;
      // A fresh spawn can't be hurt yet. Turn to anyone who can.
      if (isProtected(a)) s -= 6;
      if (s > bestScore) { bestScore = s; best = a; }
    }
    if (this.target !== best) {
      this.trackTime = this.aimErrTimer = 0;
      this.aimErr.set(0, 0, 0);
      this.trackVel.set(0, 0, 0);
    }
    this.target = best;
  }

  // Once the team owns the point, keep two occupants there. The remaining bots spread
  // around its edge. Stable roster order avoids every occupant leaving on the same tick.
  _controlRole(control) {
    const g = this.game;
    if (control.status !== (this.team === g.player.team ? 'friendly' : 'enemy')) return 'capture';
    let inside = 0;
    for (const ally of g.actors) {
      if (!ally.alive || ally.team !== this.team || !control.contains(ally.position)) continue;
      if (ally === this) break;
      if (++inside >= 2) return 'support';
    }
    return 'capture';
  }

  // Keep two nearby bots committed to the scoring zone when both teams meet.
  // A small head start for bots already en route prevents swapping every decision tick.
  _leadControl(control) {
    const distance = this.position.distanceTo(control.center) - (this.goal === 'control' ? 2 : 0);
    let closer = 0, before = true;
    for (const b of this.game.bots) {
      if (b === this) { before = false; continue; }
      if (!b.alive || b.team !== this.team || b.goal === 'cover') continue;
      const d = b.position.distanceTo(control.center) - (b.goal === 'control' ? 2 : 0);
      if ((d < distance || (before && d === distance)) && ++closer >= 2) return false;
    }
    return true;
  }

  lossPenalty(point) {
    if (this.game.time >= this.lossUntil || Math.abs(point.y - this.lossPoint.y) > 1.5) return 0;
    return Math.max(0, 8 - point.distanceTo(this.lossPoint));
  }

  _spacing(point, radius) {
    let nearest = radius * radius;
    if (!this.game.mode.teams) return radius;
    for (const b of this.game.bots) {
      if (b === this || !b.alive || b.team !== this.team) continue;
      const destination = b.goal === 'engage' ? b.position : b.moveTarget || b.position;
      nearest = Math.min(nearest, point.distanceToSquared(destination));
    }
    return Math.sqrt(nearest);
  }

  _controlPoint(control) {
    const nav = this.game.nav;
    if (!nav) return null;
    const capture = this.controlRole === 'capture';
    const radius = control.radius * (capture ? 0.67 : 1.55);
    const angle = rand(0, Math.PI / 4);
    let best = null, score = -Infinity;
    for (let i = 0; i < 8; i++) {
      const a = angle + i * Math.PI / 4;
      const p = nav.closest(_v.set(Math.sin(a) * radius, 0, Math.cos(a) * radius).add(control.center));
      if (!p || Math.abs(p.y - control.center.y) > 1.2 || control.contains(p) !== capture) continue;
      const d = p.distanceTo(this.position);
      const s = this._spacing(p, 6) - this.lossPenalty(p) - d * 0.12 - (d < 2 ? 4 : 0) + Math.random();
      if (s > score) { best = p; score = s; }
    }
    return best ?? nav.closest(control.center);
  }

  // Team reports only influence the choice of a map waypoint. Never add a teammate's
  // contact to personal memory or follow the unseen actor's current position.
  _teamReport() {
    const g = this.game;
    if (!g.mode.teams || g.mode.control || this.responding || g.time < this.reportUntil) return null;
    for (const b of g.bots) {
      if (b === this || !b.alive || b.team !== this.team || !b.target?.alive || b.position.distanceToSquared(this.position) > 24 ** 2) continue;
      const rec = b.memory.get(b.target);
      if (!rec?.spotted || rec.heard || g.time - rec.lastTime >= 1.2 || reportObscured(g, b, rec.lastPos)) continue;
      // One volunteer per area. Other patrols keep their existing routes.
      if (!coveredReport(this, rec.lastPos)) return rec.lastPos;
    }
    return null;
  }

  _patrolPoint(report) {
    const g = this.game;
    let best = null, score = -Infinity;
    for (const p of g.level.patrolPoints) {
      if (this.closedAt(p)) continue;
      if (report) {
        // A waypoint directly overhead can be a long walk via the stairwell.
        if (nearReport(p, report) && (!best || p.distanceToSquared(report) < best.distanceToSquared(report))) best = p;
        continue;
      }
      const d = p.distanceTo(this.position);
      if (d < 8) continue;
      const interest = -Math.abs(d - 30) * 0.12 - p.length() * 0.065;
      const backtrack = this.previousPatrol?.distanceToSquared(p) < 6 ** 2;
      const s = interest - this.lossPenalty(p) + this._spacing(p, 9) * 0.55 + Math.random() * 4 - (backtrack ? 6 : 0);
      if (s > score) { best = p; score = s; }
    }
    const point = best && g.nav?.closest(best);
    if (report) return point && nearReport(point, report) ? point : null;
    return point ?? g.nav?.randomPatrolPoint(this) ?? null;
  }

  /** Whether `p` is inside a spawn room this bot may not enter. */
  closedAt(p) {
    return !!enemyZone(closedZones(this.game), this.team, p);
  }

  _startRoute(point, responding = false) {
    // A report, diversion or fresh patrol supersedes the initial route.
    this.deployment = null;
    if (this.goal === 'patrol' && this.moveTarget) this.previousPatrol = this.moveTarget;
    this.responding = responding;
    this.moveTarget = point;
    this.holdUntil = this.repathTimer = this.stuckTimer = this.goalTimer = 0;
    this.patrolAnchor.copy(this.position);
  }

  think() {
    this.selectTarget();
    const w = this.weapon;
    const rec = this.target ? this.memory.get(this.target) : null;
    const visible = rec?.visible && rec.spotted;
    const hp = this.health / this.maxHealth;
    const control = this.game.mode.control;
    const role = control && this._controlRole(control);
    const lead = visible && role === 'capture' && this._leadControl(control);
    if (role !== this.controlRole && this.goal === 'control') this.moveTarget = null;
    this.controlRole = role;
    this._considerSmoke();
    const scores = {
      patrol: 0.2,
      control: lead ? 0.92 : role && !visible ? (role === 'capture' ? 0.72 : 0.4) : 0,
      engage: visible ? 0.9 : 0,
      investigate: rec && !visible ? 0.6 : 0,
      cover: (visible || this.suppression > 0.5) && (hp < 0.5 || (w.state === 'reload' && visible)) ? 0.95 : 0,
      reload: !visible && w.ammo < w.stats.mag * 0.4 && w.reserve > 0 ? 0.7 : 0,
      grenade: this.game.time >= this.throwUntil && rec?.spotted && !rec.heard && !visible && this.grenades > 0 && w.state !== 'reload' && this.game.time - rec.lastTime < 3 && rec.lastPos.distanceTo(this.position) < 28 && rec.lastPos.distanceTo(this.position) > 8 ? 0.65 : 0,
    };
    // Capture always outranks the one-use action. Check eligibility before
    // the current goal gets its bonus, then keep the route during the animation.
    const useOnRoute = role === 'capture' && scores.grenade > 0;
    if (this.diffKey === 'recruit') scores.cover *= 0.5;
    // Hysteresis.
    if (!lead && scores[this.goal] !== undefined) scores[this.goal] += 0.1;
    let best = 'patrol', bs = -1;
    for (const k in scores) if (scores[k] > bs) { bs = scores[k]; best = k; }
    // Only free patrols, support players and investigations in the
    // same area can divert. A personal sighting always takes precedence.
    if (!visible && role !== 'capture' && (best === 'patrol' || best === 'control' || best === 'investigate')) {
      const task = this.assignment;
      if (task && this.moveTarget === task.point && task.ally.alive && this.game.mode.teams
        && this.game.time < task.until && (!rec || (task.focus && nearReport(rec.lastPos, task.focus)))) return;
      const plan = assist(this, rec);
      if (plan) {
        this.setGoal('assist');
        this.assignment = plan;
        this._startRoute(plan.point);
        this.reportUntil = plan.until + 2;
        return;
      }
    }
    if (best !== this.goal) this.setGoal(best);
    if (useOnRoute && this.goal === 'control') this.throwGrenade();
    if (this.goal === 'patrol') {
      const report = this._teamReport();
      const point = report && this._patrolPoint(report);
      if (point) {
        this._startRoute(point, true);
        this.reportUntil = this.game.time + rand(5, 8);
        this.watch = null;
      } else if (!this.watch) this.watch = rearCheck(this);
    }
  }

  setGoal(goal) {
    this.watch = null;
    if (this.assignment) {
      this.assignment = null;
      this.holdUntil = 0;
      this.moveTarget = null;
    }
    if (goal !== 'control' && goal !== 'patrol') this.deployment = null;
    this.goal = goal;
    this.responding = false;
    this.contestTime = 0;
    this.goalTimer = 0;
    if (goal === 'cover') this.coverPos = this.findCover();
    if (goal === 'patrol' || goal === 'control') this.moveTarget = null;
    if (goal === 'grenade') this.throwGrenade();
  }

  findCover() {
    const g = this.game, threat = this.target ? this.memory.get(this.target)?.lastPos : null;
    if (!threat || !g.nav) return null;
    const threatEye = threat.clone().setY(threat.y + 1.5);
    let best = null, bestS = -Infinity;
    for (let i = 0; i < 14; i++) {
      const p = g.nav.randomPointAround(this.position, 12, this.agent?.queryFilterType);
      if (!p) continue;
      const chest = p.clone().setY(p.y + 1.0);
      if (g.physics.lineOfSight(threatEye, chest)) continue; // exposed
      const d = p.distanceTo(this.position);
      const dt = p.distanceTo(threat);
      let s = -d * 0.4 - Math.abs(dt - 18) * 0.15;
      // Prefer spots where standing up gives a peek (head visible) – good for peek & shoot.
      if (g.physics.lineOfSight(threatEye, p.clone().setY(p.y + 1.6))) s += 3;
      if (s > bestS) { bestS = s; best = p; }
    }
    return best;
  }

  _considerSmoke() {
    const g = this.game;
    if (!this.smokes || !g.throwSmoke || this.spawnProtect > 0 || g.time < this.throwUntil
      || this.weapon.state !== 'idle' || g.time - this.lastHitTime > 1.5
      || (this.health > 55 && this.suppression < 0.55)) return;
    // One response per squad, even if several nearby bots take damage
    // together. Keep this timestamp across respawns to avoid an immediate repeat.
    if (g.mode.teams && g.bots.some(b => b.team === this.team && g.time - b.lastSmokeAt < 10)) return;
    const from = this.eye;
    const to = from.clone();
    to.x -= Math.sin(this.yaw) * 4;
    to.z -= Math.cos(this.yaw) * 4;
    if (!canSee(g, from, to)) return;
    to.y = this.position.y;
    if (!g.throwSmoke(this, from, to)) return;
    this.lastSmokeAt = g.time;
    this.throwUntil = g.time + 0.8;
  }

  throwGrenade() {
    const rec = this.target && this.memory.get(this.target);
    if (!rec || this.grenades <= 0) return;
    this.grenades--;
    this.throwUntil = this.game.time + 0.8;
    const from = this.eye;
    const to = rec.lastPos.clone();
    this.model?.onThrow?.(this);
    this.game.throwGrenade(this, from, to);
  }

  // Two bodies cannot pass a player centred in a narrow opening. Brake
  // before the sill while they are there. The normal path resumes on exit.
  _doorBlocked(player, dt = 0) {
    const doors = this.game.level?.doors;
    if (!player?.alive || !doors) return null;
    const p = this.position, q = player.position;
    const x = q.x - p.x, z = q.z - p.z;
    const distanceSq = x * x + z * z;
    if (Math.abs(p.y - q.y) > 0.4 || distanceSq > 4 ** 2) return null;
    // A player can walk out before the lead steps aside, or stop near a
    // queued destination. Reuse the hall's temporary crowd slot for the
    // close pass. Once stopped, keep it until the player has room again.
    if (this._doorExit === this.moveTarget && distanceSq < 1.1 ** 2) {
      const nav = this.game.nav, v = player.velocity;
      if (v.lengthSq() < 1) {
        // The next crowd step can move a bot inside the buffer before we read it back.
        const dx = x - dt * this.velocity.x, dz = z - dt * this.velocity.z;
        if (nav.portalAgent || distanceSq < 0.75 ** 2 || dx * dx + dz * dz < 0.75 ** 2) nav.portalPlayer = player;
      } else if (!this._doorLeader && distanceSq < 1) {
        const dx = x + 0.15 * (v.x - this.velocity.x);
        const dz = z + 0.15 * (v.z - this.velocity.z);
        // A bot parked near its destination can still block a player
        // reversing through it after the projected pass has cleared.
        const parked = nav.portalAgent && p.distanceToSquared(this.moveTarget) < distanceSq;
        if (parked || dx * dx + dz * dz < 0.8 ** 2) nav.portalPlayer = player;
      }
    }
    for (const d of doors) {
      if (d.w > 1.7 || Math.abs(q.y - d.y0) > 0.35) continue;
      const dx = q.x - d.x, dz = q.z - d.z;
      if (Math.abs(dx * d.nx + dz * d.nz) > 0.55 || Math.abs(dx * d.nz - dz * d.nx) > d.w / 2) continue;
      const side = (p.x - d.x) * d.nz - (p.z - d.z) * d.nx;
      if (Math.abs(side) > d.w / 2 + 0.25) continue;
      const depth = x * d.nx + z * d.nz;
      const direction = Math.sign(depth);
      // A path can turn in the doorway and end on its original side.
      // Check the next corner and retain that choice while stopped.
      // Detour leaves the previous coordinates in the buffer when empty.
      const sameGoal = this._lastTarget?.distanceToSquared(this.moveTarget) < 0.01;
      const hasCorner = sameGoal && this._moveMode === 'path' && this.agent.raw.ncorners > 0;
      const goal = hasCorner ? this.agent.nextTargetInPath() : this.moveTarget;
      const tx = goal.x - q.x, tz = goal.z - q.z;
      const waiting = this._doorTime > 0 && sameGoal;
      // Leave retreating and parallel routes alone. A target on the
      // player's own footprint must wait even if it stops short of the sill.
      if (!waiting && (tx * d.nx + tz * d.nz) * direction < 0.1 && tx * tx + tz * tz > 1) continue;
      this._doorLeader = this._queuedBehind(d);
      if (this._doorLeader || Math.abs(depth) < 1.75) return d;
      // Stop the next actor with the leader, before crowd separation pushes
      // the pair side by side into an opening only one of them can occupy.
      for (const other of this.game.bots) {
        if (!other.alive || other === this || other._moveMode !== 'idle') continue;
        const b = other.position;
        const ahead = ((b.x - p.x) * d.nx + (b.z - p.z) * d.nz) * direction;
        if (ahead > 0 && ahead < Math.abs(depth) && Math.abs(b.y - p.y) < 0.4 && b.distanceToSquared(p) < 2 ** 2) return d;
      }
    }
    return null;
  }

  // A new route can take a bot back across the player after the queue
  // clears. Stop watching the opening once the player leaves the area.
  _reserveDoorPass(player, desiredVel) {
    const d = this._passDoor, p = this.position, q = player?.position;
    if (!player?.alive || Math.abs(q.y - d.y0) > 0.4 || (q.x - d.x) ** 2 + (q.z - d.z) ** 2 > 4 ** 2) {
      this._passDoor = null;
      return;
    }
    if (Math.abs(p.y - q.y) > 0.4) return;
    // _doorBlocked normally handles the original exit. A sidestep while
    // passing the lead can cut across a waiting bot before it reacts.
    if (!desiredVel && this._doorExit === this.moveTarget) {
      if (this.time >= this._yieldUntil) return;
      const side = (p.x - d.x) * d.nz - (p.z - d.z) * d.nx;
      const lateral = player.velocity.x * d.nz - player.velocity.z * d.nx;
      if (lateral * side <= 0 || Math.abs(lateral) < 0.35) return;
      if (!this.game.nav.portalAgent && Math.abs((q.x - d.x) * d.nx + (q.z - d.z) * d.nz) > 1.35) return;
      // A single pair already has room. Only the two opposing queues
      // can pin a follower while both leads resume.
      if (!this._doorLeader && !this.game.bots.some(b => b.alive && b._yieldDoor === d && b._doorLeader === this)) return;
    }
    // Release farther out than we engage. Toggling at one distance can
    // recreate the crowd obstacle every few steps and pin a bot in place.
    const nav = this.game.nav;
    if (p.distanceToSquared(q) < (nav.portalAgent ? 1.6 : 1.1) ** 2) {
      // Against a stationary player well clear of the sill, a patrol
      // can use the same body-width clearance as a trailing walker.
      const tight = this.goal === 'patrol' && !desiredVel && nav.portalAgent
        && (this.stuckTimer > 1 || nav.bridgeStep) && player.velocity.lengthSq() < .01
        && Math.abs((q.x-d.x)*d.nx+(q.z-d.z)*d.nz) > 1.35;
      if (tight) nav.passedPlayer = player;
      else nav.portalPlayer = player;
    }
  }

  // After a pair on each side is released, the two rear actors can
  // stall facing one another. As on the first pass, the negative side
  // yields once. Both must still be following their original routes.
  _yieldToRear(d) {
    const p = this.position, t = this.moveTarget, { x, z, nx, nz } = d;
    const { player, bots } = this.game;
    const yielding = this._rearUntil > 0;
    if ((yielding ? this.time >= this._rearUntil : this.time > this._yieldUntil + 4)
      || !t || this._doorExit !== t || Math.abs(p.y - d.y0) > 0.4) {
      this._rearDoor = null;
      return null;
    }
    // A follower can stall against the jamb even after the player has
    // moved far enough for their crowd reservation to expire.
    // Retry a blocked approach with separation, just as in the hall.
    if (!yielding && player?.alive && this._moveMode === 'path'
      && Math.abs(player.position.y - p.y) < 0.4 && player.velocity.lengthSq() < 1
      && this.velocity.lengthSq() < 0.35 ** 2) {
      const q = player.position, approach = (p.x - x) * nx + (p.z - z) * nz;
      // A follower can get stuck rounding the jamb on its original side
      // after the player walks through. Keep normal avoidance if they
      // are still in the doorway or the path is already straight.
      const side = (p.x - x) * nz - (p.z - z) * nx;
      const playerDepth = (q.x - x) * nx + (q.z - z) * nz;
      const byJamb = Math.abs(approach) < 0.8 && Math.abs(side) <= d.w / 2 + 0.25;
      const needsRoom = approach * playerDepth > 0
        ? this.game.nav.portalAgent || (byJamb && side * approach > 0 && this.agent.raw.ncorners > 1)
        : this._passDoor === d && byJamb && approach < 0 && side > MOVE.radius
          && playerDepth > 1.6 && this.agent.raw.ncorners > 1;
      if (needsRoom && approach * ((t.x - x) * nx + (t.z - z) * nz) < 0
        && (p.x - q.x) ** 2 + (p.z - q.z) ** 2 > 1.1 ** 2) this.game.nav.steerLocally(this.agent);
    }
    if ((t.x - x) * nx + (t.z - z) * nz < 0.6
      || (player?.alive && p.distanceToSquared(player.position) < 1.6 ** 2)) {
      if (yielding) this._rearDoor = null;
      return null;
    }
    const depth = (p.x - x) * nx + (p.z - z) * nz;
    const side = (p.x - x) * nz - (p.z - z) * nx;
    if (!yielding && (this._moveMode !== 'path' || this.velocity.lengthSq() > 0.35 ** 2
      || depth > 0 || depth < -1.05 || Math.abs(side) > 0.8)) return null;
    for (const b of bots) {
      if (b === this || b._rearDoor !== d || !b.alive || !b.agent || b._moveMode !== 'path'
        || !b.moveTarget || b._doorExit !== b.moveTarget || Math.abs(b.position.y - p.y) > 0.4
        || (b.moveTarget.x - x) * nx + (b.moveTarget.z - z) * nz > -0.6
        || this.game.nav.crowd.getAgent(b.agent.agentIndex) !== b.agent) continue;
      if (!yielding) {
        const q = b.position;
        const peerDepth = (q.x - x) * nx + (q.z - z) * nz;
        // The peer can stall with its capsule still straddling the sill.
        // Only count it when it is ahead and on the other side of the lane.
        if (peerDepth <= 0 && (peerDepth <= -b.agent.radius || peerDepth <= depth
          || ((q.x - x) * nz - (q.z - z) * nx) * side >= 0)) continue;
        if (q.distanceToSquared(p) >= 1.6 ** 2 || b.velocity.lengthSq() > 0.35 ** 2) continue;
        // A peer already over the center only needs a short step to pass.
        this._rearUntil = this.time + (peerDepth <= 0 ? 0.35 : 1);
      }
      const back = clamp(4 * (-1.1 - depth), -2.1, 0);
      const aside = clamp(4 * (1.05 - side), -2.1, 2.1);
      return _v.set(nx * back + nz * aside, 0, nz * back - nx * aside);
    }
    if (yielding) this._rearDoor = null;
    return null;
  }

  // With two crossing routes on each side, the rear actors would fill
  // both passing lanes before the first pair could clear the sill.
  _queuedBehind(d) {
    if (this.game.bots.length < 4) return null;
    const { x, z, nx, nz } = d, p = this.position, t = this.moveTarget;
    const depth = (p.x - x) * nx + (p.z - z) * nz;
    if (Math.abs(depth) < 1.35 || Math.abs(depth) > 3.5
      || ((t.x - x) * nx + (t.z - z) * nz) * Math.sign(depth) > -0.6) return null;
    let same = 0, opposite = 0, leader = null;
    for (const peer of this.game.bots) {
      const a = peer.position, goal = peer.moveTarget;
      if (peer === this || !peer.alive || !peer.agent || !goal || Math.abs(a.y - p.y) > 0.4) continue;
      const dist = (a.x - x) * nx + (a.z - z) * nz;
      if (Math.abs(dist) < 0.65 || Math.abs(dist) > 3.5 || Math.abs((a.x - x) * nz - (a.z - z) * nx) > d.w / 2 + 0.3) continue;
      if (((goal.x - x) * nx + (goal.z - z) * nz) * Math.sign(dist) > -0.6) continue;
      if (dist * depth < 0) opposite++;
      else {
        same++;
        if (Math.abs(dist) < Math.abs(depth) - 0.4) leader = peer;
      }
    }
    return same === 1 && opposite === 2 ? leader : null;
  }

  // Let the player walk out past a pair of opposing queues. Use opposite
  // sides of the sill so the two bots can resume without meeting head-on.
  _queueBesideDoor(d, release) {
    const p = this.position, t = this.moveTarget;
    const { x, z, nx, nz } = d;
    const depth = (p.x - x) * nx + (p.z - z) * nz;
    const sign = -Math.sign(depth);
    const side = (p.x - x) * nz - (p.z - z) * nx;
    const leader = this._doorLeader, player = this.game.player;
    // A follower beside a desk can clear the player but stall before its
    // waiting place. Pushing wider can trap it behind the counter.
    const pinched = release && leader && player?.alive && side * sign < 0.75 && this.velocity.lengthSq() < 0.35 ** 2
      && ((player.position.x - x) * nx + (player.position.z - z) * nz) * sign < 0
      && ((p.x - player.position.x) * nz - (p.z - player.position.z) * nx) * sign >= 2 * MOVE.radius;
    let waitDepth = 2.4, backUp = false;
    let speed = clamp(5 * ((release && !pinched ? 1.15 : 0.83) * sign - side), -2.3, 2.3);
    // The negative side yields in a balanced queue. If the player
    // turns into that lane early, let the follower wait opposite
    // instead of pressing it into the wall. Keep the reservation on the
    // final tick when the leader clears the sill and the queue releases.
    if (release && leader && depth < 0 && player?.alive && this._passDoor === d) {
      const q = player.position, v = player.velocity;
      const distance = (x - q.x) * nx + (z - q.z) * nz;
      const offset = (q.x - x) * nz - (q.z - z) * nx;
      const lateral = v.x * nz - v.z * nx;
      // Use the follower's current depth. Projecting all the way to its
      // retreat point can miss a diagonal crossing before it has moved.
      const retreat = 3.5, turnOffset = 0.14;
      const forward = -(v.x * nx + v.z * nz);
      const ahead = -depth - distance;
      const narrow = side >= 2 * MOVE.radius && side < 0.75 && forward > 1
        && Math.abs(offset) < MOVE.radius && offset + lateral * ahead / forward < turnOffset;
      const nearQueue = distance >= 1.75;
      backUp = narrow && distance > 0.55 && !nearQueue;
      const late = nearQueue && ahead > 0 && side >= 0.65 && side > offset + MOVE.radius;
      const entering = late && ahead > 2 * MOVE.radius
        && (narrow || (lateral > 0.1 && offset > -MOVE.radius));
      const turn = distance > 0 && !nearQueue && offset + 0.15 * lateral > turnOffset;
      // Keep room until the player passes, including a reversal into our lane.
      const passing = this.game.nav.portalAgent && (side < 0.65 || (nearQueue && ahead > 0));
      if (turn || entering || passing) {
        this.game.nav.steerLocally(this.agent, player);
        const stopped = v.lengthSq() < 1;
        // Leave a full body width for a late turn, even before the player stops.
        if (late || (side < 0.65 && lateral < -0.1)) {
          waitDepth = stopped || lateral > 0.1 ? Math.max(retreat, distance + 2 * MOVE.radius) : retreat;
        }
        // Allow an open lane to stay wide instead of turning into the player.
        if (!late || side < 0.83 || this.velocity.x * nz - this.velocity.z * nx < 0) {
          // Once the player stops clear, avoid crowding the opposite jamb.
          const lane = stopped && offset > 2 * MOVE.radius ? 2 * MOVE.radius : 0.83;
          speed = clamp(5 * (-lane - side), -3, 3);
        }
      }
    }
    if (leader) {
      // Keep roughly one place free for the leader. Rejoin the path when
      // they clear the doorway by a body width or either route changes.
      if (release) {
        const a = leader.position, goal = leader.moveTarget;
        if (!leader.alive || !leader.agent || !goal || !this.game.bots.includes(leader)
          || this.game.nav.crowd.getAgent(leader.agent.agentIndex) !== leader.agent
          || Math.abs(a.y - p.y) > 0.4
          || ((goal.x - x) * nx + (goal.z - z) * nz) * sign < 0.6
          || ((t.x - x) * nx + (t.z - z) * nz) * sign < 0.6) return null;
        const cleared = ((a.x - x) * nx + (a.z - z) * nz) * sign;
        if (cleared > 0.8) {
          // Let the opposite lead finish stepping in from the jamb. Two
          // crowd agents cannot pass abreast in a narrow opening.
          if (cleared > 1.35 || d.w >= 4 * this.agent.radius || !player?.alive || this._passDoor !== d
            || ((p.x - player.position.x) * nx + (p.z - player.position.z) * nz) * sign <= 0) return null;
          for (const peer of this.game.bots) {
            const b = peer.position, goal = peer.moveTarget;
            if (!peer.alive || peer._passDoor !== d || !goal || peer._doorExit !== goal
              || peer._moveMode !== 'path' || Math.abs(b.y - p.y) > 0.4) continue;
            const dist = ((b.x - x) * nx + (b.z - z) * nz) * sign;
            const lane = ((b.z - z) * nx - (b.x - x) * nz) * sign;
            if (dist > 0 && dist < 1.35 && lane > d.w / 2 && lane <= d.w / 2 + 0.35
              && ((goal.x - x) * nx + (goal.z - z) * nz) * sign < -0.6
              && (peer.velocity.x * nz - peer.velocity.z * nx) * sign > 0.35
              && peer.agent && this.game.nav.crowd.getAgent(peer.agent.agentIndex) === peer.agent) return STOP;
          }
          return null;
        }
      }
      const toward = backUp ? -2.3 : sign * clamp(3 * (Math.abs(depth) - waitDepth), -1.5, 1.5);
      return _v.set(nx * toward + nz * speed, 0, nz * toward - nx * speed);
    }
    // Pick the longer queue once on release. Otherwise a follower can
    // overtake its yielding leader and block the other side of the sill.
    if (release && this._doorTime > 0) {
      let balance = 0, crossing = 0;
      for (const peer of this.game.bots) {
        const a = peer.position, goal = peer.moveTarget;
        if (!peer.alive || !goal || Math.abs(a.y - p.y) > 0.4) continue;
        const approach = (a.x - x) * nx + (a.z - z) * nz;
        if (Math.abs(approach) > 3.5 || Math.abs((a.x - x) * nz - (a.z - z) * nx) > d.w / 2 + 0.3) continue;
        if (approach * ((goal.x - x) * nx + (goal.z - z) * nz) >= 0) continue;
        balance += Math.sign(approach);
        crossing++;
      }
      if (balance < 0 ? depth < 0 : depth > 0) return null;
      // A slow pair can still be entering at the usual timeout. Keep
      // yielding until the other bot clears the sill, with a short limit.
      if (crossing === 2) this._yieldUntil += 0.6;
    }
    if (Math.abs(depth) < 0.65 || Math.abs(depth) > 1.9) return null;
    if (((t.x - x) * nx + (t.z - z) * nz) * sign < 0.6) return null;
    for (const other of this.game.bots) {
      const b = other.position, goal = other.moveTarget;
      if (!other.alive || !goal || Math.abs(b.y - p.y) > 0.4) continue;
      const across = ((b.x - x) * nx + (b.z - z) * nz) * sign;
      if (across < (release ? -0.4 : 0.65) || across > 1.9) continue;
      if (Math.abs((b.x - x) * nz - (b.z - z) * nx) > d.w / 2 + 0.25) continue;
      if (((goal.x - x) * nx + (goal.z - z) * nz) * sign > -0.6) continue;
      return _v.set(nz * speed, 0, -nx * speed);
    }
    return null;
  }

  // After a sustained hold, try another nearby opening on this floor.
  // Prefer one in the same wall so a detour does not double back.
  _alternateDoor(door) {
    const p = this.position;
    const side = Math.sign((p.x - door.x) * door.nx + (p.z - door.z) * door.nz);
    let best = null, score = Infinity;
    for (const d of this.game.level.doors) {
      if (d === door || d.w > 1.7 || Math.abs(d.y0 - door.y0) > 0.35) continue;
      const depth = ((d.x - door.x) * door.nx + (d.z - door.z) * door.nz) * side;
      if (depth < -0.1) continue;
      const distance = (p.x - d.x) ** 2 + (p.z - d.z) ** 2;
      if (distance < 3 ** 2 || distance > 12 ** 2) continue;
      const weight = distance + (depth > 0.1 ? 144 : 0);
      if (weight >= score) continue;
      const endpoint = _v.set(d.x, d.y0, d.z);
      const query = this.game.nav.query;
      if (!query.findNearestPoly(endpoint).nearestRef) continue;
      const route = query.computePath(p, endpoint);
      if (!route.success || route.path.some(a =>
        ((a.x - door.x) * door.nx + (a.z - door.z) * door.nz) * side < -0.1)) continue;
      best = d;
      score = weight;
    }
    if (best) return this.game.nav.closest(_v.set(best.x, best.y0, best.z));
    // Outside a building the exit may be around a corner. Step along the
    // wall rather than repeatedly choosing the same doorway.
    for (const offset of [6, -6, 3.5, -3.5]) {
      const point = this.game.nav.closest(_v.set(p.x + offset * door.nz, p.y, p.z - offset * door.nx));
      if (!point || Math.abs(point.y - p.y) > 0.35 || p.distanceToSquared(point) < 3 ** 2) continue;
      if (this.game.physics.lineOfSight(this.eye, _w.copy(point).setY(point.y + 1.25))) return point;
    }
    return null;
  }

  // In the transfer hall there is enough pavement to steer around the
  // player. Choose opposite lanes when there is room on both sides.
  _portalAvoidance(player) {
    const doors = this.game.level?.doors;
    if (!player?.alive || !doors) return null;
    const p = this.position, q = player.position, goal = this.moveTarget;
    const x = q.x - p.x, z = q.z - p.z;
    if (Math.abs(p.y - q.y) > 0.4 || x * x + z * z > 3.6 ** 2) return null;
    for (const d of doors) {
      if ((d.name !== 'Crane portal' && d.name !== 'Transfer hall') || Math.abs(q.y - d.y0) > 0.35) continue;
      const { nx, nz } = d;
      const dx = q.x - d.x, dz = q.z - d.z;
      const side = dx * nz - dz * nx;
      if (Math.abs(dx * nx + dz * nz) > 0.8 || Math.abs(side) > d.w / 2) continue;
      const tx = goal.x - q.x, tz = goal.z - q.z;
      if (tx * tx + tz * tz < 0.8 ** 2) return x * x + z * z < 1.6 ** 2 ? STOP : null;
      const depth = tx * nx + tz * nz;
      if (Math.abs(depth) < 0.65 || Math.abs(tx * nz - tz * nx) > Math.abs(depth)) continue;
      const sign = Math.sign(depth);
      const ahead = sign * (x * nx + z * nz);
      const offset = z * nx - x * nz;
      if (ahead < -0.6 || Math.abs(offset) > 1.25) continue;
      // Leave a clear parallel route alone. Finish a pass once committed.
      if (this._moveMode !== 'velocity') {
        const end = tx * nz - tz * nx;
        if (Math.abs(offset) > 0.9 && Math.sign(offset) * end > 0.9) continue;
      }
      this.game.nav.steerLocally(this.agent, player);
      const lateral = player.velocity.x * nz - player.velocity.z * nx;
      const predicted = clamp(0.24 * lateral, -0.7, 0.7);
      const edge = d.w / 2 - 0.65;
      const margin = side + predicted;
      // Near a jamb, pass toward the opening. Else stay on the chosen side.
      const lane = Math.abs(margin) > edge - 0.82 ? -Math.sign(margin)
        : Math.abs(offset) > 0.5 ? Math.sign(offset) : sign;
      const target = clamp(margin + lane * 1.12, -edge, edge);
      const shift = target - side - offset;
      const limit = Math.min(this.agent.maxSpeed, 2.6);
      const across = clamp(6 * shift, -limit, limit);
      // Reserve part of the normal travel speed for the sidestep.
      const speed = Math.sqrt(Math.max(0, this.agent.maxSpeed ** 2 - across * across));
      const forward = sign * speed * clamp(1.45 - Math.abs(shift) + 0.3 * (ahead - 1.3), -0.65, 1);
      return _v.set(nx * forward + nz * across, 0, nz * forward - nx * across);
    }
    return null;
  }

  // Only steer through the flat deck when the route continues past the player.
  // Look ahead far enough to shift lanes before either hull reaches the crossing.
  _bridgeAvoidance(player, dt = 0) {
    const deck = this.game.level?.bridgeDeck;
    if (!deck || !player?.alive) return null;
    const p = this.position, q = player.position;
    if (Math.abs(q.y - deck.top) > 0.35 || Math.abs(p.y - deck.top) > 0.35
      || Math.abs(q.x - deck.x) > deck.halfWidth || Math.abs(p.x - deck.x) > deck.halfWidth
      || Math.abs(q.z) > deck.landing || Math.abs(p.z) > deck.landing) return null;

    // Brake before an occupied destination. A route ending here cannot
    // use the passing lane and must not reserve it against through traffic.
    if (Math.abs(this.moveTarget.z - q.z) < 0.9 && Math.abs(this.moveTarget.x - q.x) < 0.8
      && Math.abs(this.moveTarget.y - deck.top) < 0.35) {
      return Math.abs(p.z - q.z) < 1.55 ? STOP : null;
    }
    const dz = this.moveTarget.z - p.z;
    const sign = Math.sign(dz);
    const ahead = sign * (q.z - p.z);
    if (Math.abs(dz) < 0.55 || ahead < -0.85 || ahead > 3.65 || (this.moveTarget.z - q.z) * sign < 0.55) return null;

    const nav = this.game.nav;
    nav.steerOnBridge(this.agent);
    const across = player.velocity?.x ?? 0;
    const gap = p.x - q.x;
    const closing = across * gap > 0.12;
    const lateralStep = Math.abs(player.velocity?.z ?? 0) < 0.12;
    // An ordinary slot may already be active when a player steps from
    // the far rail. Start braking before the two crowd radii meet.
    const clearance = Math.abs(gap) - 0.95;
    let anticipate = clearance < 0 && (nav.portalAgent ? nav.bridgeStep : Math.abs(across) < MOVE.slowWalk);
    if (closing && nav.portalAgent && ahead > 0 && ahead < 0.55 && clearance >= 0) {
      const horizon = 0.08, speed = this.agent.maxSpeed;
      const lead = Math.abs(across) * horizon, reaction = 2 * dt * speed;
      // Navigation._updatePortal caps the offset at 25 cm. A sideways
      // step can still use that much room if the bot won't draw level
      // within the forecast. Keep the full forecast for diagonal steps.
      const room = lead + reaction <= 0.25 || (lateralStep && ahead > speed * horizon);
      anticipate = clearance < lead && (nav.bridgeStep || (room && ahead > 0.15 + reaction));
    }
    // Once past, reserve only the player's physical radius behind the
    // bot. Keep a gap around the instant they draw level.
    if (closing && anticipate && Math.abs(ahead) < 0.55 && Math.abs(ahead) > (nav.portalAgent && ahead > 0 ? 0.05 : 0.15)
      && Math.abs(player.velocity.z) < Math.abs(across) * 0.5) {
      if (ahead > 0) {
        nav.reserveBridgeStep(player, sign, this.agent.maxSpeed);
        return _v.set(0, 0, -sign * 1.6);
      }
      // Inserting a body mid-contact would shove the bot forwards.
      if (nav.portalAgent || gap * gap + ahead * ahead >= (2 * MOVE.radius) ** 2) nav.passedPlayer = player;
    }
    // Don't drop the slot if the player stops over the middle of the
    // deck and the bot still has to cross to the free side.
    const offset = q.x - deck.x, centerTolerance = 0.003;
    const crossing = nav.portalAgent && gap * offset > 0 && Math.abs(offset) >= centerTolerance
      && Math.abs(offset) < MOVE.radius && lateralStep;
    if ((closing || crossing) && ahead < 1.1 && ahead > (nav.portalAgent ? 0.05 : MOVE.radius)) nav.portalPlayer = player;
    // Anticipate a sidestep with room to brake. Once decelerating, keep
    // following that step instead of swinging back as the gap closes.
    const canBrake = ahead > 0.55 || Math.abs(this.velocity.z) < 0.96 * this.agent.maxSpeed;
    const lateral = canBrake ? across : 0;
    const side = q.x - deck.x + clamp(lateral * 0.2, -0.6, 0.6);
    // Ignore tiny grounding corrections at the centre. Keep the chosen side
    // once past the player, even if they start moving across the deck.
    const middle = Math.abs(side) < centerTolerance;
    const away = ahead < 0 && Math.abs(p.x - deck.x) > 0.45 ? Math.sign(p.x - deck.x)
      : middle ? -1 : -Math.sign(side);
    // A nearer oncoming bot gets the clear side first. Break near ties by
    // direction so both don't step into the same strip or wait on each other.
    if (ahead > 0.8) {
      for (const other of this.game.bots) {
        const b = other.position;
        if (other === this || !other.alive || !other.moveTarget || Math.abs(b.y - deck.top) > 0.35
          || Math.abs(b.x - deck.x) > deck.halfWidth) continue;

        // A queued bot can keep its target while stopped. Only yield to a
        // route that actually continues through the crossing.
        const travel = other.moveTarget.z - b.z;
        if (Math.abs(travel) < 0.55 || (other.moveTarget.z - q.z) * Math.sign(travel) < 0.9) continue;
        const peer = sign * (b.z - q.z);
        if ((other.moveTarget.z - q.z) * sign >= 0) {
          // Give the first bot room to finish before a follower enters.
          if (peer > -ahead + 0.5 && peer < 1 && peer + ahead < 3) {
            return _v.set(0, 0, sign * clamp(2 * (ahead - 1.8), -0.8, 1.5));
          }
          continue;
        }
        if (peer < -ahead + 0.1 || peer > ahead + (sign < 0 ? 0.12 : -0.12)) continue;
        // A passing bot may still occupy the old side after the player cuts
        // across. Leave that bot room to finish before changing sides.
        const waitSide = peer < 0 && Math.abs(b.x - deck.x) > 0.2 ? -Math.sign(b.x - deck.x) : -away;
        return _v.set(clamp(5 * (deck.x + waitSide * 0.46 - p.x), -2, 2), 0,
          sign * clamp(4 * (ahead - 1.45), -1.8, 1.8));
      }
    }
    // The navmesh permits 0.70 m from centre to the edge. Ease off forward
    // motion when moving out of the waiting position into the passing lane.
    const shift = deck.x + away * 0.79 - p.x;
    const speed = ahead > 2 ? 1 : clamp(1.45 - Math.abs(shift) * 2.5, 0.1, 1);
    // Slow before entering the path of a player stepping into our lane.
    if (ahead > 0 && ahead < 1.4 && Math.abs(shift) > 0.8 && lateral * (p.x - q.x) > 0.12) {
      return _v.set(0, 0, -sign * 1.6);
    }
    return _v.set(clamp(6 * shift, -2.5, 2.5), 0, sign * this.agent.maxSpeed * speed);
  }

  // The player isn't in Detour's crowd. On a narrow stair, one occupied
  // landing can leave less than two radii between the player and either rail.
  _stairAvoidance(player) {
    if (!player?.alive) return null;
    const p = this.position, q = player.position;
    const x = q.x - p.x, z = q.z - p.z;
    if (Math.abs(q.y - p.y) > 1.2 || x * x + z * z >= 1.65 ** 2) return null;
    const s = this.game.nav.narrowStairAt(q);
    if (!s) return null;
    // Use the flight direction even when the route turns after the landing.
    const sign = this.moveTarget.y > s.y + s.rise / 2 ? 1 : -1;
    const ahead = sign * (x * s.dx + z * s.dz);
    if (ahead <= -0.4) return null;
    const side = (q.x - s.x) * s.dz - (q.z - s.z) * s.dx;
    // Allow for small floor corrections without switching lanes every frame.
    if (Math.abs(side) < (this._moveMode === 'idle' ? 0.43 : 0.39)) return ahead > 0 ? STOP : null;
    // Move into the open lane before passing the player.
    const lane = (p.x - s.x) * s.dz - (p.z - s.z) * s.dx;
    // When both directions reach the occupied landing together, leave the
    // free half to the descending bot. Wait on the player's side below
    // the landing until that bot passes, keeping crowd separation active.
    if (sign > 0 && ahead > 0.7) {
      for (const b of this.game.bots) {
        if (b === this || !b.alive || !b.agent || !b.moveTarget || b.moveTarget.y >= s.y + s.rise / 2) continue;
        // Local movement and waiting can leave a previous downstairs
        // destination on the bot even though it is no longer descending.
        if (b.goal === 'engage' || b.holdUntil > this.game.time
          || (b.goal === 'patrol' && b.watch?.until > this.game.time)) continue;
        const bx = b.position.x - q.x, bz = b.position.z - q.z;
        const along = bx * s.dx + bz * s.dz;
        if (along > 1.1 || along < -ahead - 0.7 || Math.abs(bx * s.dz - bz * s.dx) > 1.25
          || Math.abs(b.position.y - q.y) > 1.2) continue;
        const up = clamp(4 * (ahead - 1.3), -1.2, 1.2);
        const across = clamp(6 * (Math.sign(side) * 0.4 - lane), -1.8, 1.8);
        this.game.nav.steerLocally(this.agent);
        this.game.nav.steerLocally(b.agent);
        return _v.set(s.dx * up + s.dz * across, 0, s.dz * up - s.dx * across);
      }
    }
    const shift = -Math.sign(side) * 0.36 - lane;
    // Arriving across a landing, the sidestep itself can run through the
    // player. Leave room behind them until we reach the free half.
    const forward = sign * (lane * side > 0
      ? clamp(5 * (ahead - 0.9), -1.8, 0)
      : 1.8 * Math.max(0, 1 - 2.5 * Math.abs(shift)));
    const lateral = clamp(5 * shift, -1.8, 1.8);
    return _v.set(s.dx * forward + s.dz * lateral, 0, s.dz * forward - s.dx * lateral);
  }

  // ---------------- Update ----------------
  update(dt) {
    dt = dt > 0 ? Math.min(dt, 0.1) : 0;
    this.time += dt;
    if (this.corpse) {
      this.corpse.update(dt, CORPSE);
      if (!this.corpse.root.visible) {
        this.corpse.root.removeFromParent();
        this.corpse = null;
      }
    }
    if (!this.alive) { this.model?.update(dt, this); return; }
    if (this.spawnProtect > 0) this.spawnProtect -= dt;
    this.suppression = Math.max(0, this.suppression - dt * 0.4);

    this.perceiveTimer -= dt;
    if (this.perceiveTimer <= 0) { this.perceive(0.12 - this.perceiveTimer); this.perceiveTimer = 0.12; } // ~8 Hz, staggered by the random initial phase
    this.thinkTimer -= dt;
    // A second contact may already be confirmed. Don't stare at the previous
    // one until the next scheduled decision, or skip the new contact's reaction.
    if (this.target && !this.target.alive) this.thinkTimer = 0;
    if (this.thinkTimer <= 0) { this.think(); this.thinkTimer = 0.4 + Math.random() * 0.2; }
    this.goalTimer += dt;

    const g = this.game;
    const rec = this.target ? this.memory.get(this.target) : null;
    const eye = this._eyeAt(_e);
    // A cached sighting can go stale between the staggered perception ticks.
    // Recheck only the selected contact while tracking a moving player.
    if (rec?.visible && rec.spotted && rec.lastTime < g.time && this.target.alive) {
      if (!canSee(g, eye, this.target.head) && !canSee(g, eye, this.target.center)) {
        this._loseSight(this.target, rec);
      }
    }
    const visible = !!(rec?.visible && rec.spotted && this.target.alive);
    const cue = this.attention;
    // A patrol decision can run before the sound reaction is due. Stay on
    // the previous route until the listener can turn toward the new location.
    const waitingForSound = rec?.heard && g.time < cue.until && g.time < cue.at;
    let wantFire = false, wantAim = false, crouchT = 0;
    let lookAt = null;

    // ---- Movement intent per goal ----
    let desiredVel = null; // direct velocity (strafe) when set
    const runSpeed = 3.3 * this.weapon.stats.mobility; // combat run (mocap run cycles are authored ~1.9–2.6 m/s; keep cadence human)
    switch (this.goal) {
      case 'assist': {
        const task = this.assignment;
        if (!task?.ally.alive || this.moveTarget !== task.point || g.time >= task.until ||
          (task.role === 'guard' && task.ally.position.distanceToSquared(task.point) > 9 ** 2)) {
          this.setGoal('patrol');
          this.thinkTimer = 0;
          break;
        }
        if (this.position.distanceToSquared(task.point) < 1) {
          if (!this.holdUntil) this.holdUntil = g.time + (task.role === 'guard' ? 2 : 1.25);
          desiredVel = STOP;
          lookAt = task.look;
          if (g.time >= this.holdUntil) { this.setGoal('patrol'); this.thinkTimer = 0; }
        }
        break;
      }
      case 'patrol': {
        if (this.watch && g.mode.teams && this.watch.ally.alive && g.time < this.watch.until && g.time >= cue.until && !rec) {
          desiredVel = STOP;
          lookAt = this.watch.look;
          break;
        }
        this.watch = null;
        if (!this.moveTarget || this.position.distanceTo(this.moveTarget) < (this.responding ? 1 : 2)
          || this.goalTimer > (this.responding ? 25 : 17)) {
          this._startRoute(!g.mode.control && this.deployment ? this.deployment.point : this._patrolPoint());
        }
        break;
      }
      case 'control': {
        const control = g.mode.control;
        if (!control) { this.setGoal('patrol'); break; }
        this.controlRole ??= this._controlRole(control);
        // Never hold at a lane entrance. Hand off to the active scoring
        // area as soon as we clear it, or immediately if the site changes.
        if (this.deployment) {
          const { point, site } = this.deployment;
          if (site !== (control.index ?? 0) || this.position.distanceToSquared(point) < 4 || this.goalTimer > 13) {
            this.deployment = this.moveTarget = null;
          } else if (!this.moveTarget) {
            this.moveTarget = point;
            this.patrolAnchor.copy(this.position);
          }
        }
        // After a sustained contest without contact, one occupant checks the
        // container. Use the public objective state and a fixed map location.
        const unseenContest = control.status === 'contested' && !visible;
        this.contestTime = unseenContest && control.contains(this.position) ? this.contestTime + dt : 0;
        if (this.contestTime >= 5 && g.level.isDepot !== false) {
          this.contestTime = 0;
          const covered = g.bots.some((b) => b.alive && b.team === this.team
            && (b.searchUntil > g.time || (b.goal === 'control' && b.moveTarget === CONTROL_CONTAINER)));
          if (!covered && control.contains(CONTROL_CONTAINER)) {
            this._startRoute(CONTROL_CONTAINER);
            this.searchUntil = g.time + 12;
          }
        }
        if (!this.moveTarget || this.goalTimer > 25 || (this.holdUntil && g.time >= this.holdUntil)
          || (!unseenContest && this.moveTarget === CONTROL_CONTAINER)) {
          this._startRoute(this._controlPoint(control));
        }
        if (this.moveTarget && this.position.distanceToSquared(this.moveTarget) < 1) {
          if (!this.holdUntil) this.holdUntil = g.time + rand(2, 4);
          desiredVel = STOP;
          // Face out across this sector of the circle while waiting.
          lookAt = _look.copy(eye).add(_w.subVectors(this.moveTarget, control.center).setY(0));
        }
        break;
      }
      case 'investigate': {
        if (rec && !waitingForSound) {
          const predicted = rec.lastPos.clone().addScaledVector(rec.vel, Math.min(1.5, g.time - rec.lastTime));
          this.moveTarget = predicted;
          lookAt = rec.lastPos.clone().setY(rec.lastPos.y + 1.4);
          if (this.position.distanceTo(rec.lastPos) < 2.5) this.memory.delete(this.target);
        }
        break;
      }
      case 'engage': {
        if (!rec) break;
        const contact = visible ? this.target.position : rec.lastPos;
        const dist = contact.distanceTo(this.position);
        lookAt = null;
        wantAim = dist > 12 || this.weapon.stats.cls === 'Sniper Rifle';
        // Close distance with short-range weapons, back off with long-range ones.
        const ideal = this.weapon.stats.range[0] * 0.8;
        // Strafe like a person: commit to a direction for ~0.7–1.8 s, sometimes plant and shoot, and
        // brake (plant the outside foot) for a beat before reversing.
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          const hold = Math.random() < 0.25;
          this.strafeHold = hold;
          this.strafeTimer = hold ? rand(0.4, 1.0) : rand(0.7, 1.8);
          const flip = !hold && Math.random() < 0.6;
          if (flip) { this.strafeDir = -this.strafeDir; this.brakeTimer = 0.14; }
          this.crouchPeek = Math.random() < 0.3 && this.diffKey !== 'recruit';
          if (Math.random() < this.diff.jump && this.jumpY === 0 && !hold) this.jumpV = 5.5;
        }
        if (this.brakeTimer > 0) this.brakeTimer -= dt;
        const toT = _v.subVectors(contact, this.position).setY(0).normalize();
        const side = new THREE.Vector3(-toT.z, 0, toT.x).multiplyScalar(this.strafeDir);
        const approach = dist > ideal * 1.4 ? 0.7 : dist < ideal * 0.5 ? -0.34 : 0; // back off at a backpedal pace (~1.5 m/s)
        // Aimed strafes at a human pace (combat glide ~1 m/s; quicker shuffle when not aiming down sights).
        const lateral = this.strafeHold || this.brakeTimer > 0 ? 0 : wantAim ? 1.1 : 1.7;
        desiredVel = side.multiplyScalar(lateral).addScaledVector(toT, approach * runSpeed * (this.brakeTimer > 0 ? 0.3 : 1));
        if (this.crouchPeek && wantAim) { desiredVel.multiplyScalar(0.3); crouchT = 1; }
        // Under fire people move at a combat pace with the gun up (keeps the legs in the aimed-walk set).
        if (visible && desiredVel.lengthSq() > 1.85 * 1.85) desiredVel.setLength(1.85);
        break;
      }
      case 'cover': {
        if (this.coverPos) {
          this.moveTarget = this.coverPos;
          if (this.position.distanceTo(this.coverPos) < 1.2) {
            crouchT = 1;
            desiredVel = new THREE.Vector3();
            const w = this.weapon;
            if (w.ammo < w.stats.mag && w.state === 'idle') w.reload();
            // Peek after reloading / healing a bit.
            this.peekTimer += dt;
            if (this.peekTimer > 2.5 && w.state !== 'reload') { crouchT = 0; if (this.peekTimer > 4) { this.peekTimer = 0; this.setGoal('engage'); } }
          }
        } else this.setGoal(visible ? 'engage' : 'patrol');
        if (this.goalTimer > 8) this.setGoal('patrol');
        break;
      }
      case 'reload': {
        if (this.weapon.state === 'idle') this.weapon.reload();
        if (this.weapon.state !== 'reload' && this.goalTimer > 0.5) this.setGoal('patrol');
        break;
      }
      case 'grenade': {
        if (this.goalTimer > 0.6) this.setGoal('investigate');
        break;
      }
    }

    // Weapon carry: shouldered when a threat is (or was just) in view, otherwise low ready.
    const alert = !visible && g.time >= cue.at && g.time < cue.until;
    if (alert) lookAt = cue.point;
    this.aimUp = visible || alert || this.goal === 'engage' || this.goal === 'cover'
      || !!(rec && !waitingForSound && g.time - rec.lastTime < 2.5);
    // ---- Aim ----
    if (visible) {
      cue.until = -1;
      this.trackTime += dt;
      // Read the target's movement late. Aim trails a target that starts to
      // move and overshoots one that stops or turns back.
      const seen = this.target.velocity;
      if (seen) {
        const k = 1 - Math.exp(-dt / this.diff.lag);
        this.trackVel.x += (seen.x - this.trackVel.x) * k;
        this.trackVel.z += (seen.z - this.trackVel.z) * k;
      }
      const tgtPt = this._aimPoint(rec);
      lookAt = tgtPt;
      // Aim error tightens exponentially while tracking.
      this.aimErrTimer -= dt;
      if (this.aimErrTimer <= 0) {
        this.aimErrTimer = 0.3;
        // A small, distant target takes longer to settle on, and humans get
        // much worse past ~15 m.
        const dist = tgtPt.distanceTo(eye);
        const settle = Math.exp(-this.trackTime / (this.diff.tau * (1 + dist / 30)));
        let e = this.diff.e0 * settle + this.diff.eMin;
        const tSpeed = Math.hypot(this.target.velocity?.x ?? 0, this.target.velocity?.z ?? 0);
        if (tSpeed > 3) e *= 1.5;
        if (desiredVel && desiredVel.lengthSq() > 1) e *= 1.4;
        if (g.time - this.lastHitTime < 0.4) e *= 1.3;
        e *= 1 + this.suppression;
        const r = Math.tan(e * DEG * (1 + Math.max(0, dist - 15) / 20)) * dist;
        // Early in a track the error sits on a ring (shots go wide, not randomly through centre mass);
        // it fills in as the bot settles. Vertical error is smaller (humans track height well).
        const mag = r * (settle * 0.6 + (1 - settle * 0.6) * Math.sqrt(Math.random()));
        // Offset across the line of sight: error along it would not move the aim.
        const los = _los.subVectors(tgtPt, eye).normalize();
        const side = _side.set(-los.z, 0, los.x).normalize(), up = _up.crossVectors(side, los);
        const x = rand(-1, 1), y = rand(-0.55, 0.55), n = Math.hypot(x, y) || 1;
        this.aimErrT.copy(side).multiplyScalar(x / n * mag).addScaledVector(up, y / n * mag);
      }
      // Error drifts smoothly toward its new target (no snapping between offsets).
      this.aimErr.lerp(this.aimErrT, 1 - Math.exp(-dt * 7));
      lookAt = tgtPt.add(this.aimErr);
      // Fire when aim is close enough.
      const dir = _f.subVectors(lookAt, eye).normalize();
      const fy = Math.atan2(-dir.x, -dir.z), fp = Math.asin(clamp(dir.y, -1, 1));
      const yawErr = Math.abs(((fy - this.aimYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const pitchErr = Math.abs(fp - this.aimPitch);
      const dist = this.target.position.distanceTo(this.position);
      const tol = Math.max(2.5 * DEG, Math.atan(0.6 / dist));
      // Keep tracking a spawn-protected target, but save the magazine until it can be hurt.
      const onTarget = yawErr < tol && pitchErr < tol && this.trackTime > 0.05 && !isProtected(this.target);
      if (onTarget && this._allyInLine(eye, lookAt, dt)) {
        // Rounds stop on teammates. Hold the trigger and move off the line.
        if (this.strafeHold) this.strafeTimer = 0;
      } else if (onTarget) {
        // Burst discipline at range.
        if (dist > 16 && this.weapon.mode === 'auto') {
          if (this.burstPause > 0) this.burstPause -= dt;
          else {
            wantFire = true;
            if (this.weapon.lastShotTime === this.weapon.time) this.burstCount++;
            const burstLen = dist > 35 ? 2 + ((Math.random() * 2) | 0) : 3 + ((Math.random() * 3) | 0);
            if (this.burstCount >= burstLen) { this.burstCount = 0; this.burstPause = 0.3 + Math.random() * 0.3 + Math.min(0.4, dist / 120); }
          }
        } else wantFire = true;
      }
    } else {
      this.trackTime = 0;
      this.aimErrTimer = 0;
    }
    // Follow the same filtered movement as the pose. Individual avoidance corrections
    // can alternate sides frame to frame, especially as the crowd comes to a stop.
    if (!lookAt && this.velocity.lengthSq() > 0.5 * 0.5) lookAt = _look.copy(eye).add(this.velocity);
    if (lookAt) {
      const dir = alert && cue.kind !== 'sound' ? cue.bearing : _f.subVectors(lookAt, eye);
      const ty = Math.atan2(-dir.x, -dir.z);
      const tp = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
      const maxTurn = this.diff.turn * DEG * dt;
      const dy = wrapYaw(ty - this.aimYaw);
      // Smooth spring-like approach capped by turn rate.
      const step = clamp(dy * Math.min(1, dt * 12), -maxTurn, maxTurn);
      this.aimYaw = wrapYaw(this.aimYaw + step);
      this.aimPitch += clamp((tp - this.aimPitch) * Math.min(1, dt * 12), -maxTurn, maxTurn);
    }
    this.yaw = this.aimYaw;
    this.pitch = this.aimPitch;

    // ---- Weapon ----
    const w = this.weapon;
    if (g.time < this.throwUntil) wantFire = wantAim = false;
    const winput = {
      fire: wantFire, firePressed: wantFire && (w.mode !== 'auto' ? (this.time - (this._lastPress ?? 0) > 60 / w.stats.rpm + 0.08 + Math.random() * 0.12) : true),
      aim: wantAim, sprinting: false, reloadPressed: false, canFire: mayFire(this) && g.time >= this.throwUntil,
      crouched: this.crouch > 0.5, moveF: Math.hypot(this.velocity.x, this.velocity.z) / 4.6, airborne: this.jumpY > 0,
    };
    if (winput.firePressed) this._lastPress = this.time;
    if (w.ammo === 0 && w.state === 'idle') w.reload();
    if (!visible && w.ammo < w.stats.mag * 0.25 && w.state === 'idle') w.reload();
    const shots = w.update(dt, winput);
    for (const s of shots) this._shoot(s);

    // ---- Move ----
    const fromX = this.position.x, fromZ = this.position.z;
    this.crouch = damp(this.crouch, crouchT, 8, dt);
    if (this.agent) {
      let maxSpeed = this.goal === 'engage' ? 3.2 : this.goal === 'cover' ? 3.8 : runSpeed;
      // Once both teams have arrived, sprint on long, quiet returns after a respawn.
      const control = g.mode.control;
      if (this.goal === 'control' && this.stats.deaths > 0 && !this.aimUp && this.suppression <= 0.05
        && this.crouch < 0.1 && this.moveTarget && !desiredVel && control?.enteredTeams === 3
        && control.status === (this.team === g.player.team ? 'enemy' : 'friendly')
        && this.position.distanceToSquared(control.center) > (control.radius + 10) ** 2) {
        maxSpeed = MOVE.sprint * Math.min(1, this.weapon.stats.mobility);
      }
      if (this.crouch > 0.5) maxSpeed = Math.min(maxSpeed, 1.5); // crouch-walk pace
      const radius = g.nav.agentRadius(this.position);
      if (Math.abs(this.agent.maxSpeed - maxSpeed) > 0.1 || Math.abs(this.agent.radius - radius) > 0.001) {
        // Recast's bulk setter allocates a native parameter block on every call.
        // These properties write directly into the existing agent.
        this.agent.maxSpeed = maxSpeed;
        this.agent.radius = radius;
      }
      const avoidance = !desiredVel && this.moveTarget && (this._bridgeAvoidance(g.player, dt)
        || this._stairAvoidance(g.player) || this._portalAvoidance(g.player));
      if (this._passDoor) this._reserveDoorPass(g.player, desiredVel);
      if (this._doorExit && this._doorExit !== this.moveTarget) this._doorExit = null;
      const doorWait = !desiredVel && this.moveTarget && !avoidance && this._doorBlocked(g.player, dt);
      if (doorWait) {
        desiredVel = this._queueBesideDoor(doorWait, false);
        this._doorExit = desiredVel ? this.moveTarget : null;
        this._passDoor = doorWait;
        this._rearDoor = this._doorLeader ? doorWait : null;
        this._rearUntil = 0;
        this._yieldDoor = desiredVel ? doorWait : null;
        this._yieldUntil = this.time + (this._doorLeader ? 2 : 1.2);
      } else if (this._yieldDoor) {
        // A moving lead can still be crossing when the fallback expires.
        // Keep the original timeout for a stationary or missing leader.
        const grace = this._doorLeader?.velocity.lengthSq() > 0.5 ** 2 ? 0.75 : 0;
        const step = !desiredVel && !avoidance && this.moveTarget && this.time < this._yieldUntil + grace
          && this._queueBesideDoor(this._yieldDoor, true);
        if (step) desiredVel = step;
        else this._yieldDoor = this._doorLeader = null;
      }
      if (this._rearDoor && !this._yieldDoor && !doorWait) {
        if (desiredVel || avoidance) this._rearDoor = null;
        else desiredVel = this._yieldToRear(this._rearDoor);
      }
      const waiting = avoidance === STOP || doorWait;
      if (avoidance && !waiting) desiredVel = avoidance;
      if (desiredVel) {
        this.agent.requestMoveVelocity({ x: desiredVel.x, y: 0, z: desiredVel.z });
        this._moveMode = 'velocity';
      } else if (this.moveTarget && !waiting) {
        this.repathTimer -= dt;
        if (this._moveMode !== 'path' || this.repathTimer <= 0 || this._lastTarget.distanceToSquared(this.moveTarget) > 1) {
          // The team filter turns a target inside the other spawn room into
          // the nearest open floor outside it.
          if (!g.nav.requestMove(this.agent, this.moveTarget)) this.agent.requestMoveVelocity({ x: 0, y: 0, z: 0 });
          this._lastTarget = this.moveTarget.clone();
          this.repathTimer = 1.5;
          this._moveMode = 'path';
        }
      } else if (this._moveMode !== 'idle') {
        // Detour keeps the previous velocity until explicitly told to stop.
        this.agent.requestMoveVelocity({ x: 0, y: 0, z: 0 });
        this._moveMode = 'idle';
      }
      const p = this.agent.position();
      // Navmesh seams can lift a bot a full step in one frame. Follow ordinary
      // slopes at full speed, limit abrupt height changes, and snap on teleports.
      const heightStep = 4 * dt;
      const y = this.position.distanceToSquared(p) > 0.6 * 0.6 ? p.y
        : this.position.y + clamp(p.y - this.position.y, -heightStep, heightStep);
      this.position.set(p.x, y, p.z);
      // Animation follows the agent's own (smoothed) velocity — position deltas are noisy under avoidance.
      const av = this.agent.velocity();
      const k = 1 - Math.exp(-12 * dt);
      this.velocity.x += (av.x - this.velocity.x) * k;
      this.velocity.y = 0;
      this.velocity.z += (av.z - this.velocity.z) * k;
      // Measure progress from a fixed point. At 120 Hz even a bot running at 3 m/s
      // advances only 2.5 cm per frame, and avoidance can jitter in place.
      const routing = this.goal === 'patrol' || this.goal === 'control' || this.goal === 'assist';
      this._doorTime = doorWait ? this._doorTime + dt : 0;
      if (routing && this._doorTime >= 4) {
        const alternate = this._alternateDoor(doorWait);
        if (alternate) this._startRoute(alternate);
        this._doorTime = 0;
      }
      if (routing && this.moveTarget && !desiredVel && !doorWait) {
        this.stuckTimer += dt;
        if (this.position.distanceToSquared(this.patrolAnchor) >= 0.25 * 0.25) {
          this.patrolAnchor.copy(this.position);
          this.stuckTimer = 0;
        } else if (this.stuckTimer >= 2) {
          // A parked player can block the only approach to several
          // patrol points. Detour to a reachable opening on this side
          // of the wall before trying another long route.
          const blockedExit = this.goal === 'patrol' && this._passDoor && g.nav.portalAgent && g.player.alive
            && Math.abs(this.position.y - g.player.position.y) <= 0.4
            && this.position.distanceToSquared(g.player.position) < 1.6 ** 2;
          if (blockedExit) this.previousPatrol = this.moveTarget;
          this.deployment = this.moveTarget = null;
          const alternate = blockedExit && this._alternateDoor(this._passDoor);
          if (alternate) this._startRoute(alternate);
          // A player can stay on the only exit. Continue patrolling the deck
          // after the usual timeout instead of repeatedly picking ground routes.
          if (!alternate && waiting && this.goal === 'patrol' && this.position.y >= g.player.position.y - 0.2) {
            const deck = g.level.patrolPoints.find(p => Math.abs(p.y - this.position.y) < 0.4
              && p.distanceToSquared(this.position) > 4 ** 2 && p.distanceToSquared(this.position) < 30 ** 2);
            if (deck) this._startRoute(g.nav.closest(deck));
          }
          this.stuckTimer = 0;
        }
      }
    }
    // Simple jump arc (visual + hitbox).
    if (this.jumpV !== 0 || this.jumpY > 0) {
      this.jumpV -= 20 * dt;
      this.jumpY += this.jumpV * dt;
      if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; }
    }
    this._footfalls(dt, this.position.x - fromX, this.position.z - fromZ);
    this.model?.update(dt, this);
  }

  // Measure ground travel even outside the camera frustum. Smoothed crowd
  // velocity can persist against a closed corner after the boots have stopped.
  _footfalls(dt, dx, dz) {
    if (dt <= 0 || this.jumpY > 0) return;
    const distance = Math.hypot(dx, dz);
    if (distance < .45 * dt || distance > 1) return;
    const speed = Math.min(distance / dt, 7);
    const run = clamp((speed - 1.8) / 3.8, 0, 1);
    const stride = this.crouching ? .62 : .78 + .65 * run;
    this._step += Math.min(distance / stride, 4.8 * dt);
    if (this._step < 1) return;
    this._step -= 1;
    this._stepSide *= -1;
    const g = this.game;
    if (!this.crouching && speed > 1) g.alertBots?.(this, speed > 4 ? 16 : 8, 'step');
    if (this.position.distanceToSquared(g.player.position) >= 30 ** 2) return;
    const boot = this.position.clone();
    boot.x += .09 * this._stepSide * Math.cos(this.yaw);
    boot.z -= .09 * this._stepSide * Math.sin(this.yaw);
    const surface = g.level.surfaceAt?.(boot) ?? 'concrete';
    boot.y += .1;
    g.audio.footstep(boot, surface, this.crouching ? .24 : .5 + .4 * run);
  }

  _aimPoint(rec) {
    const t = this.target;
    // Pick head or chest per shot window.
    if (this._aimPart === undefined || Math.random() < 0.02) this._aimPart = Math.random() < this.diff.head ? 'head' : 'chest';
    const p = this._aimPart === 'head' || (t.lean && rec?.peekOnly) ? t.head : t.center;
    // Lead a moving target a bit (veterans better), as far as the bot has
    // read its movement. A change it has not caught up with leaves it behind.
    const lead = this.diffKey === 'veteran' ? 0.06 : this.diffKey === 'hardened' ? 0.04 : 0.02;
    if (t.velocity) {
      const late = this.diff.lag;
      p.x += this.trackVel.x * lead - (t.velocity.x - this.trackVel.x) * late;
      p.z += this.trackVel.z * lead - (t.velocity.z - this.trackVel.z) * late;
    }
    return p;
  }

  // Whether a living teammate stands in the line of fire, nearer than the
  // aim point. Checked every 0.1 s. A shot held this way is released after
  // ALLY_BLOCK_PATIENCE, so a bot never stalls behind a teammate.
  _allyInLine(eye, point, dt) {
    const g = this.game;
    if (!g.mode.teams) return false;
    // Compare both ways: the match clock restarts with each round.
    if (!(Math.abs(g.time - this._allyCheckedAt) < 0.1)) {
      this._allyCheckedAt = g.time;
      const dir = _lof.subVectors(point, eye), length = dir.length();
      dir.divideScalar(length || 1);
      this._allyBlocked = false;
      for (const ally of g.actors) {
        if (ally === this || ally === this.target || !ally.alive || ally.team !== this.team) continue;
        const head = ally._headAt ? ally._headAt(_allyHead) : _allyHead.copy(ally.head);
        const foot = _allyFoot.copy(ally.position).setY(Math.min(head.y, ally.position.y + 0.3));
        const d = rayCapsule(eye, dir, foot, head, 0.4);
        if (d >= 0 && d < length - 0.3) { this._allyBlocked = true; break; }
      }
    }
    if (!this._allyBlocked) { this._allyWait = 0; return false; }
    this._allyWait = (this._allyWait ?? 0) + dt;
    return this._allyWait < ALLY_BLOCK_PATIENCE;
  }

  _shoot(shot) {
    const g = this.game;
    const w = this.weapon;
    this.lastFiredTime = g.time;
    const eye = this.eye;
    const muzzle = this.model?.muzzleWorld(this) ?? eye;
    const [rp, ry] = this._recoilComp(shot);
    const ap = this.aimPitch + rp, ay = this.aimYaw + ry;
    const aimDir = new THREE.Vector3(-Math.sin(ay) * Math.cos(ap), Math.sin(ap), -Math.cos(ay) * Math.cos(ap));
    const spread = shot.spread ?? w.currentSpread(Math.hypot(this.velocity.x, this.velocity.z) / 4.6, this.jumpY > 0, this.crouch > 0.5);
    const pellets = shot.pellets;
    for (let i = 0; i < pellets; i++) {
      const d = applySpread(aimDir, spread);
      g.ballistics.fire(this, eye, d, w.stats, { tracer: i === 0 && Math.random() < 0.5, pellet: pellets > 1, tracerFrom: muzzle });
    }
    g.effects.muzzleFlash(muzzle, aimDir, w.stats.pellets > 1 ? 1.4 : 1, w.stats.suppressed, w.stats.att?.muzzle);
    g.audio.gunshot(w.stats.sound, muzzle);
    g.alertBots(this, w.stats.suppressed ? 15 : 70);
    this.model?.onFire(this);
  }

  takeDamage(amount, attacker, info = {}) {
    if (!this.alive || shielded(this, attacker) || !(amount > 0)) return 0;
    this.health -= amount;
    if (attacker) this.damageLog.set(attacker, (this.damageLog.get(attacker) || 0) + amount);
    // The owner gets score credit. A delayed explosion tells the listener
    // where it went off, even if the owner has since respawned elsewhere.
    const blast = info.type === 'grenade';
    this.lastAttacker = blast ? null : attacker;
    this.onDamaged(amount, this.lastAttacker, blast ? info.origin : null);
    this.model?.onHit(this, info);
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      if (this.agent) this.agent.requestMoveVelocity({ x: 0, y: 0, z: 0 });
      this.game.onActorKilled(this, attacker, info);
    }
    return amount;
  }

  get crouching() { return this.crouch > 0.5; }

  /**
   * Same recoil as the player (Weapon._fire -> shot.pitch/yaw), compensated by skill. The uncompensated part
   * is a muzzle offset the target-tracking loop never sees: it stacks up during a string (better bots hold it down)
   * and settles once the bot pauses. Returns the offset [pitch, yaw] (rad) for THIS shot, then adds
   * this shot's leftover recoil for the next one. recoilCtl: recruit 0.3 ... veteran 0.9.
   */
  _recoilComp(shot) {
    const ctl = this.diff.recoilCtl ?? 0.5;
    const now = this.game.time, gap = now - (this._rcT ?? -99);
    this._rcT = now;
    // Within a string (gap < 0.2 s) only good bots keep the muzzle down; a real pause lets everyone settle.
    const settle = Math.exp(-gap * (gap < 0.2 ? 0.6 + 9 * ctl * ctl : 2 + 10 * ctl));
    const off = [(this._rcP || 0) * settle, (this._rcY || 0) * settle];
    // Leftover: vertical scales with (1 - ctl); horizontal is harder to read, and the misjudge noise grows as skill drops.
    const n = (1 - ctl) * 0.35;
    this._rcP = off[0] + shot.pitch * (1 - ctl) * (1 + n * (Math.random() * 2 - 1));
    this._rcY = off[1] + shot.yaw * (1 - ctl * 0.8) + Math.abs(shot.pitch) * n * (Math.random() * 2 - 1);
    return off;
  }
}

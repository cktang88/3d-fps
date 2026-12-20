import * as THREE from 'three';
import { G } from '../core/Physics.js';
import { rayCapsule, rayPointDistance, DEG } from '../core/MathUtil.js';
import { damageAtDistance } from './weapons/WeaponDefs.js';
import { isProtected } from './SpawnProtect.js';

// Material penetration cost per metre of thickness (BF/CS style). Infinity = stops bullets.
const PEN_COST = { wood: 10, plaster: 8, metal: 30, glass: 2, concrete: Infinity, dirt: Infinity, brick: Infinity, foliage: 0.5, fabric: 2 };
const _dir = new THREE.Vector3();
const _passPoint = new THREE.Vector3(), _toEar = new THREE.Vector3();
const BOT_PASS_RADIUS = 2.5;

// Only test occlusion for listeners whose closest point lies on this part of the path.
function passStrength(physics, head, origin, dir, length, radius) {
  const t = _toEar.subVectors(head, origin).dot(dir);
  if (t <= 0 || t >= length) return 0;
  _toEar.addScaledVector(dir, -t);
  const d2 = _toEar.lengthSq();
  if (d2 >= radius * radius) return 0;
  _passPoint.copy(origin).addScaledVector(dir, t);
  const d = Math.sqrt(d2);
  if (d > 1e-5 && physics.raycast(_passPoint, _toEar.divideScalar(d), d, G.WORLD)) return 0;
  return 1 - d / radius;
}

/**
 * Projectile bullets with gravity drop + travel time. Each frame the segment travelled is
 * raycast against the static world (Rapier) and actor hitboxes (analytic capsules).
 * Supports penetration through thin wood/metal, damage falloff by distance, headshots,
 * near-miss whiz for the local player and suppression.
 */
export class Ballistics {
  constructor(game) {
    this.game = game;
    this.bullets = [];
  }

  /** Spawn a bullet. stats = weapon stats; dir = unit vector. */
  fire(owner, origin, dir, stats, opts = {}) {
    const vel = dir.clone().multiplyScalar(stats.velocity * (opts.velMul ?? 1));
    const b = {
      owner, stats, pos: origin.clone(), vel, travelled: 0, pen: stats.penetration, dmgMul: 1,
      pellet: opts.pellet ?? false, tracer: opts.tracer ?? false, whizzed: false, life: 0,
      tracerFrom: opts.tracerFrom || origin.clone(), practice: opts.practice,
    };
    this.bullets.push(b);
    // Step once immediately so close-range hits are same-frame (feels hitscan up close).
    this._advance(b, 1 / 60);
    return b;
  }

  update(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (b.dead || !this._advance(b, dt)) {
        this.bullets.splice(i, 1);
        if (b.practice) this.game.mode.range?.finish(b.practice);
      }
    }
  }

  // A contact can already have changed the world before an effect fails.
  // Retire this shot on the next pass without repeating that contact.
  _advance(b, dt) {
    try { return this._step(b, dt); }
    catch (error) { b.dead = true; throw error; }
  }

  // Returns false if the bullet is finished.
  _step(b, dt) {
    if (b.dead) return false;
    b.life += dt;
    if (b.life > 2 || b.travelled > 700) return false;
    const start = b.pos.clone();
    b.vel.y -= 9.81 * dt;
    const step = b.vel.clone().multiplyScalar(dt);
    let remaining = step.length();
    const dir = step.divideScalar(remaining);
    let origin = start;
    let guard = 0;
    while (remaining > 0 && guard++ < 4) {
      const worldHit = this._worldHit(origin, dir, remaining);
      const maxD = worldHit ? worldHit.distance : remaining;
      if (b.practice) {
        const session = this.game.mode.range;
        const target = session?.gallery.intersect(origin, dir, maxD);
        if (target) {
          session.contact(this.game, b.practice, target);
          b.dead = true;
          this._finishTracer(b, target.point);
          return false;
        }
      }
      const actorHit = this._hitActors(b, origin, dir, maxD);
      this._whiz(b, origin, dir, actorHit?.distance ?? maxD, actorHit?.actor);
      const aperture = this._throughGlass(b, origin, dir, actorHit?.distance ?? maxD, actorHit ? null : worldHit);
      if (actorHit) {
        this._applyActorHit(b, actorHit, dir);
        b.dead = true;
        this._finishTracer(b, actorHit.point);
        return false;
      }
      if (!worldHit) { b.travelled += remaining; origin = origin.clone().addScaledVector(dir, remaining); break; }
      b.travelled += worldHit.distance;
      const surface = worldHit.data.surface || 'concrete';
      // A wall box may span a window. Keep the same stop and energy
      // rules, but render and sound only the surfaces actually there.
      if (!aperture || !this.game.glass.masksImpact(aperture, worldHit.point)) {
        this.game.onBulletImpact(worldHit.point, worldHit.normal, surface, dir, b);
      }
      // Penetration.
      const cost = PEN_COST[surface] ?? Infinity;
      if (!isFinite(cost) || b.pellet) { b.dead = true; this._finishTracer(b, worldHit.point); return false; }
      const exit = this._findExit(worldHit, dir, 0.6);
      if (!exit) { b.dead = true; this._finishTracer(b, worldHit.point); return false; }
      const thick = exit.distanceTo(worldHit.point);
      const spend = cost * thick;
      if (spend > b.pen) { b.dead = true; this._finishTracer(b, worldHit.point); return false; }
      b.pen -= spend;
      b.dmgMul *= Math.max(0.2, 1 - 0.25 * spend);
      if (!aperture || !this.game.glass.masksImpact(aperture, exit)) {
        this.game.onBulletImpact(exit, dir.clone(), surface, dir, b, true);
      }
      const used = worldHit.distance + thick + 0.01;
      remaining -= used;
      origin = exit.clone().addScaledVector(dir, 0.01);
    }
    b.pos.copy(origin);
    if (b.tracer && !b.tracerSpawned) {
      // Tracers are emitted once along an extrapolated path for cheapness.
      b.tracerSpawned = true;
      const end = this._predictEnd(b);
      this.game.effects.tracer(b.tracerFrom, end, Math.min(b.stats.velocity, 700));
    }
    return true;
  }

  _finishTracer(b, point) {
    if (b.tracer && !b.tracerSpawned) {
      b.tracerSpawned = true;
      this.game.effects.tracer(b.tracerFrom, point, Math.min(b.stats.velocity, 700));
    }
  }

  _predictEnd(b) {
    const d = b.vel.clone().normalize();
    const hit = this._worldHit(b.pos, d, 300);
    return hit ? hit.point : b.pos.clone().addScaledVector(d, 300);
  }

  // Glass (world/GlassBreak.js) never stops a round. Every pane on the
  // segment up to the first solid or body takes the hit, cracks or
  // shatters, and the round flies on with a little less energy. The solid
  // it stops in is passed on: glass set inside that solid still breaks.
  _throughGlass(b, origin, dir, dist, wall) {
    return this.game.glass?.bullet(b, origin, dir, dist, damageAtDistance, wall);
  }

  // The first solid hit along the ray. Clip barriers only keep players
  // out, so a shot passes through them without a mark. Glass colliders
  // are skipped too: _throughGlass handles the panes.
  _worldHit(origin, dir, dist) {
    const hit = this.game.physics.raycast(origin, dir, dist, G.WORLD, undefined, true);
    return hit && !hit.data?.clip ? hit : null;
  }

  _findExit(hit, dir, maxThick) {
    // Cast back from beyond the surface to find the exit face.
    const far = hit.point.clone().addScaledVector(dir, maxThick);
    const back = this.game.physics.raycast(far, dir.clone().negate(), maxThick - 0.005, G.WORLD);
    if (!back) return hit.point.clone().addScaledVector(dir, 0.02);
    // Ensure we're on the same collider, otherwise it's something else behind.
    if (back.collider !== hit.collider) return null;
    return back.point;
  }

  _hitActors(b, origin, dir, maxD) {
    let best = null;
    for (const actor of this.game.actors) {
      // Teammates stop a round like any body. Friendly fire only decides the damage.
      if (!actor.alive || actor === b.owner) continue;
      // Broad phase: bounding sphere.
      const c = actor.center;
      const { dist, t } = rayPointDistance(origin, dir, c);
      if (dist > 1.4 || t > maxD + 1.4) continue;
      for (const hb of actor.getHitboxes()) {
        const d = rayCapsule(origin, dir, hb.a, hb.b, hb.r);
        if (d >= 0 && d <= maxD && (!best || d < best.distance)) {
          best = { actor, hitbox: hb, distance: d, point: origin.clone().addScaledVector(dir, d) };
        }
      }
    }
    return best;
  }

  // A teammate the round can't hurt. Matches the damage rule in Game.onActorHit.
  _harmless(b, actor) {
    const mode = this.game.mode;
    return !!(mode?.teams && !mode.friendlyFire && b.owner && actor.team === b.owner.team);
  }

  _applyActorHit(b, hit, dir) {
    if (this._harmless(b, hit.actor)) {
      // Show the body impact only: no damage, hitmarker, assist, kill feed or blood decal.
      const g = this.game;
      g.effects.impact(hit.point, dir.clone().negate(), isProtected(hit.actor) ? 'shield' : 'flesh', dir);
      const p = g.player;
      if (p && g.audio?.has?.('imp_flesh') && hit.point.distanceTo(p.position) < 30) g.audio.play('imp_flesh', { pos: hit.point, volume: 0.35 });
      return;
    }
    const s = b.stats;
    const dist = b.travelled + hit.distance;
    let dmg = damageAtDistance(s, dist);
    let mult = hit.hitbox.mult;
    if (hit.hitbox.part === 'head') mult = s.headMult;
    else if (hit.hitbox.part === 'legs' || hit.hitbox.part === 'arms') mult = s.legMult ?? 0.85;
    dmg *= mult * b.dmgMul;
    dmg = Math.round(dmg);
    this.game.effects.impact(hit.point, dir.clone().negate(), isProtected(hit.actor) ? 'shield' : 'flesh', dir);
    this.game.onActorHit(hit.actor, dmg, b.owner, {
      part: hit.hitbox.part, point: hit.point, dir: dir.clone(), weapon: s.id, distance: dist, headshot: hit.hitbox.part === 'head',
    });
  }

  _whiz(b, origin, dir, maxD, victim) {
    const g = this.game, p = g.player, owner = b.owner;
    const team = g.mode.teams ? owner?.team : null;
    // The one-shot flag belongs to local audio only. Later segments can still reach bots.
    if (!b.whizzed && p.alive && p !== owner && p !== victim && (team == null || p.team !== team)) {
      const strength = passStrength(g.physics, p.head, origin, dir, maxD, 2.2);
      if (strength) {
        b.whizzed = true;
        g.audio.whiz(_passPoint.clone());
        g.onSuppressed?.(strength);
      }
    }
    // Bot.head creates a vector. Cull distant listeners using their existing ground positions first.
    const endX = origin.x + dir.x * maxD, endZ = origin.z + dir.z * maxD;
    const minX = Math.min(origin.x, endX) - BOT_PASS_RADIUS, maxX = Math.max(origin.x, endX) + BOT_PASS_RADIUS;
    const minZ = Math.min(origin.z, endZ) - BOT_PASS_RADIUS, maxZ = Math.max(origin.z, endZ) + BOT_PASS_RADIUS;
    for (const bot of g.bots) {
      if (!bot.alive || bot === owner || bot === victim || (team != null && bot.team === team)) continue;
      const pos = bot.position;
      if (pos && (pos.x < minX || pos.x > maxX || pos.z < minZ || pos.z > maxZ)) continue;
      const strength = passStrength(g.physics, bot.head, origin, dir, maxD, BOT_PASS_RADIUS);
      if (strength) bot.onSuppressed?.(owner, strength, dir);
    }
  }
}

/** Apply a random cone spread (degrees, half-angle) to a direction. */
export function applySpread(dir, spreadDeg, out = new THREE.Vector3()) {
  if (spreadDeg <= 0) return out.copy(dir);
  // Uniform disc sample (sqrt for uniform area) -> slightly centre-weighted with pow.
  const r = Math.tan(spreadDeg * DEG) * Math.pow(Math.random(), 0.65);
  const a = Math.random() * Math.PI * 2;
  const up = Math.abs(dir.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = _dir.crossVectors(dir, up).normalize();
  const up2 = new THREE.Vector3().crossVectors(right, dir).normalize();
  out.copy(dir).addScaledVector(right, Math.cos(a) * r).addScaledVector(up2, Math.sin(a) * r).normalize();
  return out;
}

import { Matrix4, Quaternion, Vector3 } from 'three';
import { FallContacts } from './FallContacts.js';

// Visual-only position based dynamics. No extra actors, query targets or
// awake rigid bodies in the gameplay world. All distances are in world space.
const STEP = 1 / 90;
const v = () => new Vector3();
const q = () => new Quaternion();
const torque = v(), target = v();
const delta = v(), offset = v(), up = v(), temp = v();
const basis = new Matrix4(), swing = q(), inverse = q(), rotation = q();
const worldRotation = bone => q().setFromRotationMatrix(basis.extractRotation(bone.matrixWorld));

function point(bone, radius, weight, end, fraction) {
  const p = v().setFromMatrixPosition(bone.matrixWorld);
  if (end) p.lerp(temp.setFromMatrixPosition(end.matrixWorld), fraction);
  return { p, radius, weight, last: p.clone(), prev: p.clone(), grounded: false };
}

// Project either a fixed length or a range (bend stop). Only particles
// move in the solve. The actual skeleton retains every authored bone length.
function constrain(a, b, min, max = min) {
  delta.subVectors(b.p, a.p);
  const len = delta.length();
  if (len < 1e-7 || (len >= min && len <= max)) return;
  const s = (1 - (len > max ? max : min) / len) / (a.weight + b.weight);
  a.p.addScaledVector(delta, s * a.weight);
  b.p.addScaledVector(delta, -s * b.weight);
}

// Compute a world rotation relative to the pose on the hit frame, then
// remove the parent's motion before writing a local quaternion.
class Link {
  constructor(bone, a, b) {
    this.bone = bone;
    this.parentInv = worldRotation(bone.parent).invert();
    this.bind = worldRotation(bone);
    this.turn = q();
    this.previous = q();
    this.draw = q();
    this.a = a;
    this.b = b;
    if (b) this.axis = v().subVectors(b.p, a.p).normalize();
  }

  // Transport the last orientation along the moving segment. Swinging
  // afresh from the original pose would flip at the antipodal direction.
  advance() {
    this.previous.copy(this.turn);
    const dir = delta.subVectors(this.b.p, this.a.p).normalize();
    const from = temp.copy(this.axis).applyQuaternion(this.turn);
    swing.setFromUnitVectors(from, dir);
    this.turn.premultiply(swing).normalize();
  }

  pose(parent, alpha) {
    this.draw.slerpQuaternions(this.previous, this.turn, alpha);
    inverse.copy(parent).invert();
    this.bone.quaternion.copy(this.parentInv).multiply(inverse).multiply(this.draw).multiply(this.bind).normalize();
  }
}
const identity = q();

class Limb {
  constructor(bones, points, side, leg, base) {
    this.leg = leg;
    this.side = side === 'l' ? -1 : 1;
    const [a, b, c, tip] = (leg ? ['Up', 'Leg', 'Foot', 'ToeEnd'] : ['Arm', 'Fore', 'Hand', 'Mid'])
      .map(key => bones[side + key]);
    this.base = base;
    this.mid = point(b, leg ? 0.095 : 0.07, 1);
    this.end = point(c, leg ? 0.095 : 0.065, 1.25);
    this.tip = point(tip, leg ? 0.048 : 0.052, 2);
    points.push(this.mid, this.end, this.tip);
    this.upper = new Link(a, base, this.mid);
    this.lower = new Link(b, this.mid, this.end);
    this.distal = new Link(c, this.end, this.tip);
    this.hinge = v().crossVectors(this.upper.axis, this.lower.axis).normalize();
    this.a = base.p.distanceTo(this.mid.p);
    this.b = this.mid.p.distanceTo(this.end.p);
    this.c = this.end.p.distanceTo(this.tip.p);
    this.reach = this.mid.p.distanceTo(this.tip.p);
  }

  solve(forward, lateral) {
    const { base, mid, end, tip, a, b, c, side, leg } = this;
    // Prevent inversion through the knee and keep opposite limbs apart.
    // Bias the elbow outwards, but leave room for a hand to cross the chest.
    const gap = delta.subVectors(mid.p, base.p).dot(lateral) * side;
    if (gap < -0.02) {
      const shift = side * (-0.02 - gap) * 0.42;
      mid.p.addScaledVector(lateral, shift);
      base.p.addScaledVector(lateral, -shift * base.weight);
    }
    if (leg && forward.y > -0.65) {
      const bend = delta.subVectors(mid.p, base.p).addScaledVector(offset.subVectors(base.p, end.p), a / (a + b)).dot(forward);
      if (bend < 0.025 && !mid.grounded && !base.grounded) {
        base.p.addScaledVector(forward, (bend - 0.025) * 0.16 * base.weight);
        mid.p.addScaledVector(forward, (0.025 - bend) * 0.42);
        end.p.addScaledVector(forward, (bend - 0.025) * 0.26);
      }
    }
    constrain(base, end, (a + b) * 0.36, (a + b) * 0.999);
    constrain(mid, tip, this.reach - 0.055, this.reach + 0.055);
    constrain(end, tip, c);
    constrain(mid, end, b);
    constrain(base, mid, a);
  }

  advance() {
    this.upper.advance();
    this.lower.advance();
    this.distal.advance();
    // Rotate the hinge toward the elbow/knee plane. At full extension
    // the plane is ambiguous, so retain the previous twist.
    const axis = delta.subVectors(this.mid.p, this.base.p).normalize();
    const normal = target.crossVectors(axis, offset.subVectors(this.end.p, this.mid.p).normalize());
    const bend = normal.length();
    if (bend < 0.12) return;
    normal.divideScalar(bend);
    this.align(this.upper, axis, normal);
    this.align(this.lower, offset.subVectors(this.end.p, this.mid.p).normalize(), normal);
  }

  align(link, axis, normal) {
    const prior = temp.copy(this.hinge).applyQuaternion(link.turn);
    const angle = Math.atan2(axis.dot(up.crossVectors(prior, normal)), prior.dot(normal));
    const twist = Math.max(-6 * STEP, Math.min(6 * STEP, angle));
    link.turn.premultiply(rotation.setFromAxisAngle(axis, twist));
  }

  pose(turn, alpha) {
    this.upper.pose(turn, alpha);
    this.lower.pose(this.upper.draw, alpha);
    this.distal.pose(this.lower.draw, alpha);
  }
}

export class Ragdoll {
  constructor(character, bot, hit, direction) {
    const b = character.bones;
    this.contacts = new FallContacts(bot.game?.physics, bot.position);

    this.pelvis = new Link(b.hips);
    this.hips = point(b.hips, 0.16, 0.32);
    this.rootOffset = character.root.position.clone().sub(this.hips.p);
    this.chest = point(b.spine2, 0.19, 0.3);
    this.neck = point(b.neck, 0.113, 0.42);
    this.head = point(b.head, 0.14, 0.72, b.headTop, 0.46);
    this.headLink = new Link(b.neck, this.neck, this.head);
    this.headLength = this.neck.p.distanceTo(this.head.p);
    this.lHip = point(b.lUp, 0.105, 0.42);
    this.rHip = point(b.rUp, 0.105, 0.42);
    this.left = point(b.lArm, 0.115, 0.48);
    this.right = point(b.rArm, 0.115, 0.48);
    this.trunk = [this.hips, this.chest, this.neck, this.left, this.right, this.lHip, this.rHip];
    this.points = [...this.trunk, this.head];
    this.limbs = [
      new Limb(b, this.points, 'l', true, this.lHip), new Limb(b, this.points, 'r', true, this.rHip),
      new Limb(b, this.points, 'l', false, this.left), new Limb(b, this.points, 'r', false, this.right),
    ];
    this.center = v();
    this.forward = v();
    this.across = v();
    this.orientation = this.pelvis.turn;
    for (const a of this.trunk) this.center.add(a.p);
    this.center.multiplyScalar(1 / this.trunk.length);
    this.inertia = 0;
    for (const a of this.trunk) {
      a.local = a.p.clone().sub(this.center);
      this.inertia += a.local.lengthSq();
    }
    this.across.subVectors(this.right.p, this.left.p).add(delta.subVectors(this.rHip.p, this.lHip.p)).normalize();
    this.forward.crossVectors(up.subVectors(this.neck.p, this.hips.p), this.across).normalize();
    this.initialSide = this.across.clone();
    this.initialForward = this.forward.clone();
    this.time = this.accum = this.rest = 0;
    this.kick(bot, hit, direction);
  }

  kick(bot, hit, direction) {
    const explosive = hit?.type === 'grenade' || hit?.type === 'explosion';
    const speed = Math.hypot(bot.velocity?.x || 0, bot.velocity?.z || 0);
    const motion = v();
    if (speed > 0) motion.copy(bot.velocity).multiplyScalar(Math.min(0.72, 3.4 / speed));
    motion.y = bot.jumpY > 0 ? bot.jumpV || 0 : -0.18;
    const at = hit?.point ?? (hit?.headshot ? this.head.p : this.chest.p);
    for (const a of this.points) {
      const distance = a.p.distanceToSquared(at);
      const height = Math.max(-0.12, a.p.y - this.hips.p.y);
      const impulse = explosive ? 2.5 : 0.08 + height * 1.55 + 0.86 / (1 + 13 * distance);
      // Planted feet have traction, while the upper body keeps moving.
      const planted = !bot.jumpY && a.p.y < bot.position.y + 0.16;
      a.prev.addScaledVector(motion, planted ? 0 : -STEP).addScaledVector(direction, -STEP * impulse);
      if (explosive) a.prev.y -= STEP * 1.5;
    }
    for (const limb of this.limbs) {
      if (limb.leg) limb.mid.prev.addScaledVector(this.forward, -STEP * 0.85);
      else limb.end.prev.addScaledVector(this.across, -STEP * limb.side * 0.58);
    }
  }

  // Fit the torso as a cluster. Project the angular error around its
  // centroid, preserving linear momentum instead of pivoting on one joint.
  fit() {
    this.center.set(0, 0, 0);
    for (const a of this.trunk) this.center.add(a.p);
    this.center.multiplyScalar(1 / this.trunk.length);
    torque.set(0, 0, 0);
    for (const a of this.trunk) {
      offset.copy(a.local).applyQuaternion(this.orientation);
      target.subVectors(a.p, this.center);
      torque.add(delta.crossVectors(offset, target));
    }
    const k = 0.5 / this.inertia;
    rotation.set(torque.x * k, torque.y * k, torque.z * k, 1).normalize();
    this.orientation.premultiply(rotation).normalize();
    for (const a of this.trunk) a.p.copy(a.local).applyQuaternion(this.orientation).add(this.center);
    this.forward.copy(this.initialForward).applyQuaternion(this.orientation);
    this.across.copy(this.initialSide).applyQuaternion(this.orientation);
  }

  step() {
    this.time += STEP;
    this.pelvis.previous.copy(this.orientation);
    const resting = this.head.grounded || this.hips.grounded || this.chest.grounded || this.left.grounded || this.right.grounded;
    for (const a of this.points) {
      a.last.copy(a.p);
      delta.subVectors(a.p, a.prev).multiplyScalar(0.989);
      if (resting) delta.multiplyScalar(this.head.grounded || this.chest.grounded ? 0.82 : 0.978);
      if (a.grounded) { delta.x *= 0.80; delta.z *= 0.80; }
      a.prev.copy(a.p);
      a.p.add(delta);
      a.p.y -= 9.81 * STEP * STEP;
    }
    for (let pass = 0; pass < 5; pass++) {
      this.fit();
      // When the back lands, let the heels slip out from under the
      // hips. Otherwise ground friction can pin the legs in a deep fold.
      if (this.forward.y > 0.45 && this.time > 0.28 && this.time < 1.5) {
        const down = target.subVectors(this.hips.p, this.neck.p).normalize();
        const amount = (this.forward.y - 0.45) * 0.024;
        for (let i = 0; i < 2; i++) {
          const limb = this.limbs[i];
          const reach = delta.subVectors(limb.end.p, limb.base.p).dot(down);
          if (reach < 0.55) {
            limb.end.p.addScaledVector(down, (0.55 - reach) * amount);
            limb.mid.p.addScaledVector(this.forward, (0.55 - reach) * amount * 0.45);
          }
        }
      }
      // A short neck tether lets the head lag the chest without folding through it.
      constrain(this.neck, this.head, this.headLength);
      constrain(this.chest, this.head, this.headLength + 0.105, this.headLength + 0.18);
      for (const limb of this.limbs) limb.solve(this.forward, this.across);
      for (const limb of this.limbs) {
        if (limb.leg) {
          constrain(this.chest, limb.end, 0.63, Infinity);
          constrain(this.chest, limb.mid, 0.51, Infinity);
        } else {
          constrain(this.chest, limb.end, 0.23, Infinity);
          constrain(this.head, limb.end, 0.22, Infinity);
        }
      }
      constrain(this.limbs[0].mid, this.limbs[1].mid, 0.18, Infinity);
      constrain(this.limbs[0].end, this.limbs[1].end, 0.16, Infinity);
      // The two inner projections can share the preceding contact state.
      if (pass % 2 === 0) {
        for (const a of this.points) a.grounded = this.contacts.resolve(a.p, a.radius);
      }
    }
    this.headLink.advance();
    this.headLink.turn.rotateTowards(this.orientation, Math.max(0, this.headLink.turn.angleTo(this.orientation) - 0.68));
    for (const limb of this.limbs) limb.advance();
    let motion = 0;
    for (const a of this.points) motion = Math.max(motion, a.p.distanceToSquared(a.last));
    this.rest = motion < (STEP * 0.11) ** 2 ? this.rest + STEP : 0;
  }

  update(dt, root) {
    this.accum += dt;
    let done = false;
    while (this.accum + 1e-10 >= STEP) {
      this.step();
      this.accum -= STEP;
      // Sleep on the same physics tick even in a long render frame.
      if (this.rest > 0.18 || this.time >= 2.8) { done = true; break; }
    }
    const alpha = done ? 1 : Math.max(0, this.accum / STEP);
    root.position.lerpVectors(this.hips.last, this.hips.p, alpha).add(this.rootOffset);
    this.pelvis.pose(identity, alpha);
    this.headLink.pose(this.pelvis.draw, alpha);
    for (const limb of this.limbs) limb.pose(this.pelvis.draw, alpha);
    root.updateMatrixWorld(true);
    return done;
  }
}

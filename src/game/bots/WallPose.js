import { Euler, Quaternion, Vector3 } from 'three';
import { Cuboid, QueryFilterFlags } from '@dimforge/rapier3d-compat';
import { G, groups } from '../../core/Physics.js';
import { damp, smoothstep } from '../../core/MathUtil.js';

const WORLD = groups(0xffff, G.WORLD);
const FIXED = QueryFilterFlags.ONLY_FIXED | QueryFilterFlags.EXCLUDE_SENSORS;
const shape = new Cuboid(1, 1, 1);
const raised = new Vector3(), point = new Vector3(), center = new Vector3(), rotation = new Quaternion();
const lowered = new Vector3(), tilt = new Quaternion(), across = new Quaternion(), turn = new Euler(0, 0, 0, 'YXZ');

// Include a little space for the hands and for passing door frames. Extend
// only the leading end for anticipation, so a bot backing up to a wall can
// still hold the prop normally. Rapier tests the whole oriented volume,
// including on thin walls where both ends might lie outside the solid.
function overlap(world, c, q, half, lead = 0, side = 0) {
  shape.halfExtents.x = half.x + 0.015 + side;
  shape.halfExtents.y = half.y + 0.008;
  shape.halfExtents.z = half.z + 0.008 + lead * 0.5;
  point.set(0, 0, -lead * 0.5).applyQuaternion(q).add(c);
  return world.intersectionWithShape(point, q, shape, FIXED, WORLD) !== null;
}

export class WallPose {
  constructor(bounds) {
    this.local = bounds.getCenter(new Vector3());
    this.half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
    this.reset();
  }

  reset() {
    this.yaw = this.crouch = undefined;
    this.edge = 0;
    this.amount = 0;
    this.blocked = false;
  }

  // A visible, low-rate skeleton can move with the root between samples.
  // Only break its hold if this frame's placement would penetrate a solid.
  needsPose(world, root, prop) {
    if (!world?.intersectionWithShape) return false;
    center.copy(this.local).applyQuaternion(prop.quaternion).add(prop.position)
      .applyQuaternion(root.quaternion).add(root.position);
    rotation.multiplyQuaternions(root.quaternion, prop.quaternion);
    return overlap(world, center, rotation, this.half, 0);
  }

  // Called after the normal carry, action and reach adjustments, before
  // either hand is solved. Test that unmodified pose on every sample.
  apply(bot, root, shoulder, prop, position, q, dt) {
    const world = bot.game?.physics?.world;
    if (!world?.intersectionWithShape) return;
    const { half, local } = this;
    raised.copy(local).applyMatrix4(prop.matrixWorld);
    // Allow time for the leading edge to swing around during a fast turn
    // or when stepping sideways into a door frame.
    const { yaw, velocity, crouch } = bot;
    const rate = this.yaw === undefined ? 0 : Math.abs(Math.sin(yaw - this.yaw)) / dt;
    const lateral = Math.abs(velocity.x * Math.cos(yaw) - velocity.z * Math.sin(yaw));
    const side = 0.07 + Math.min(0.34, 0.045 * rate + 0.13 * lateral);
    const approaching = overlap(world, raised, q, half, 0.3, side);
    const duck = crouch > this.crouch && crouch < 0.88;
    let hold = false;
    this.yaw = yaw;
    this.crouch = crouch;
    if (!approaching && !this.edge && (duck || this.amount > 0.65)) {
      // A straight pitch would cut through the upper edge when ducking
      // behind a low obstacle. Look below the raised pose and fold across
      // the chest first. Reverse that arc once clear on standing up.
      center.copy(raised).y -= 0.22;
      if (overlap(world, center, q, half)) {
        // Don't reverse on a small upward bob while still beside the lip.
        center.y = raised.y - 0.04;
        hold = !duck && overlap(world, center, q, half);
        if (!hold) this.edge = duck ? 1 : -1;
      }
    }
    if (!approaching && !this.amount && !this.edge) return;

    // Bring the hands down in front of the chest, rotating about the
    // centre of the item. Keep the lower end off the floor in a crouch.
    tilt.setFromEuler(turn.set(-1.5, yaw + 0.35, 0.83));
    lowered.set(0.085 * Math.cos(yaw) - 0.20 * Math.sin(yaw), 0,
      -0.085 * Math.sin(yaw) - 0.20 * Math.cos(yaw)).add(root.position);
    lowered.y = Math.max(root.position.y + half.z + 0.05, shoulder.matrixWorld.elements[13] - 0.28 + local.z);

    const sample = t => {
      center.lerpVectors(raised, lowered, t);
      rotation.slerpQuaternions(q, tilt, t);
    };
    // Keep an easing distance ahead of the model on approach, tapering
    // it to zero as the arms fold in. Never allow easing to lag a contact.
    let goal = hold ? this.amount : 0;
    if (approaching) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2;
        sample(mid);
        if (overlap(world, center, rotation, half, 0.3 * (1 - mid), side * (1 - mid))) lo = mid;
        else hi = mid;
      }
      goal = hi;
    }
    this.blocked = approaching && overlap(world, raised, q, half);
    let t = damp(this.amount, goal, goal > this.amount ? 34 : 14, dt);
    if (this.edge) {
      t = Math.min(1, Math.max(0, this.amount + this.edge * dt * 4.6));
      const pivot = smoothstep(Math.min(1, 2 * t)), dip = smoothstep(Math.max(0, 2 * t - 1));
      across.setFromEuler(turn.set(0, yaw + Math.PI / 2, 0));
      rotation.slerpQuaternions(q, across, pivot).slerp(tilt, dip);
      center.lerpVectors(raised, lowered, pivot);
      center.y = raised.y + 0.065 * pivot;
      center.y += (lowered.y - center.y) * dip;
      if (!t || t === 1) this.edge = 0;
    } else {
      if (t < 0.001) t = 0;
      sample(t);
    }
    if (overlap(world, center, rotation, half)) {
      // Pull a little closer on a narrow turn before advancing the fold.
      center.x += (root.position.x - center.x) * 0.17;
      center.z += (root.position.z - center.z) * 0.17;
      if (overlap(world, center, rotation, half)) {
        t = goal;
        this.edge = 0;
        sample(t);
      }
    }
    this.amount = t;
    q.copy(rotation);
    position.copy(local).applyQuaternion(q).negate().add(center);
    prop.position.copy(position).sub(root.position).applyQuaternion(rotation.copy(root.quaternion).invert());
    prop.quaternion.multiplyQuaternions(rotation, q);
    prop.updateWorldMatrix(false, false);
  }
}

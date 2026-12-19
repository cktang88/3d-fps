import { Euler, Vector3 } from 'three';
import { G, groups } from '../../core/Physics.js';
import { Spring, clamp, smoothstep } from '../../core/MathUtil.js';

const WORLD = groups(0xffff, G.WORLD);
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const direction = new Vector3(), ORIGIN = new Vector3(), turn = new Euler(0, 0, 0, 'YXZ');

// Measure both ends of the zoom animation at assembly time. Include the
// actual end of the equipped model, including any optional extensions.
export function measureReach(rig) {
  const tip = rig.root.worldToLocal(rig.muzzle.getWorldPosition(new Vector3())).multiplyScalar(rig.scale);
  // The view model draws the gun gunScale x larger than true size (FP_TUNE gunScale). Measure the reach at true size,
  // as before that presentation change, so it can't make walls block zoom or lower the gun earlier.
  // At the hip that is the authored placement; zoomed, the gun is shrunk back about the rear sight at its eye relief.
  const k = 1 / (rig.gunScale ?? 1), sight = rig.aim.point.clone().multiplyScalar(rig.scale);
  const ahead = (rot, about) => direction.copy(tip).sub(about).multiplyScalar(k).add(about).applyEuler(rot).z;
  const hip = -rig.hip.z * (rig.tune.hipPush ?? 1) - ahead(rig.hipRot, ORIGIN);
  const zoom = -rig.ads.z - ahead(rig.adsRot, sight);
  const underside = new Vector3().fromArray(rig.pose.primary)
    .lerp(direction.fromArray(rig.pose.support), 0.4).multiplyScalar(rig.scale);
  underside.y -= 0.08;
  return { tip, underside, reach: Math.max(hip, zoom) };
}

export class WallClearance {
  constructor(physics) {
    this.physics = physics;
    if (physics) this.ball = new physics.R.Ball(0.10);
    this.lower = new Spring();
    this.reset();
  }

  reset() {
    this.distance = Infinity;
    this.depth = 1;
    this.blocked = false;
    this.lower.target = this.lower.x = this.lower.v = 0;
  }

  _sweep(eye, travel, limit) {
    const { world, R } = this.physics;
    return world.castShape(eye, IDENTITY, travel, this.ball, 0, limit,
      true, R.QueryFilterFlags.EXCLUDE_SENSORS, WORLD);
  }

  // Probe from the moving player's eye, before zoom changes. Never probe
  // along the lowered pose or camera bob: they'd alternately hide and reveal
  // a corner every time the animation responded to it.
  check(player, reach) {
    const eye = player.eyePosition;
    const forward = direction.set(0.04, -0.065, -reach).normalize()
      .applyEuler(turn.set(player.pitch, player.yaw, 0));
    const lead = player.sprinting ? 0.32 : 0.16;
    const hit = this._sweep(eye, forward, reach + lead);
    this.distance = hit ? eye.distanceTo(hit.witness1) : Infinity;
    const gap = this.distance - reach;
    this.blocked = gap < (this.blocked ? 0.14 : 0.065);
    this.lower.target = smoothstep(clamp((lead - gap) / (reach + lead - 0.41), 0, 1));
    return this.blocked;
  }

  update(dt) {
    const spring = this.lower;
    if (spring.x === spring.target && !spring.v) return spring.x;
    spring.k = spring.target > spring.x ? 38 ** 2 : 23 ** 2;
    spring.update(dt);
    if (Math.abs(spring.x - spring.target) < 1e-4 && Math.abs(spring.v) < 0.002) {
      spring.x = spring.target;
      spring.v = 0;
    }
    return clamp(spring.x, 0, 1);
  }

  _limit(camera, root, point, limit) {
    direction.copy(point).applyQuaternion(root.quaternion).add(root.position)
      .applyQuaternion(camera.quaternion);
    return this._sweep(camera.position, direction, limit)?.time_of_impact ?? limit;
  }

  // The smooth pose can lag behind a rapid turn, or swing towards a second
  // face at a corner. Fit the actual animated foreground into the remaining
  // depth along its own path. Scaling about the eye preserves every projected
  // point, so an instantaneous limit can't cause a visible pose jump.
  fit(camera, rig, dt) {
    const { root, wall } = rig;
    // When strafing through a doorway the animated front can clear the
    // edge before the hands. Keep the original probe's limit until the
    // eye passes the jamb, then release it over the return animation.
    const room = clamp((this.distance - 0.05) / wall.reach, 0.05, 1);
    let k = this._limit(camera, root, wall.tip, Math.min(room, this.depth + dt * 5));
    // With the hands rolled in, the lower edge can protrude on the
    // opposite side from the tip while turning past a door frame.
    if (this.lower.x > 0) k = this._limit(camera, root, wall.underside, k);
    this.depth = k = Math.max(0.05, k);
    if (k === 1) return 1;
    root.position.multiplyScalar(k);
    root.scale.multiplyScalar(k);
    return k;
  }
}

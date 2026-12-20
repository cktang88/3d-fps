import { MathUtils, Vector3 } from 'three';
import { skyAt } from '../../render/DayMeter.js';
import { G } from '../../core/Physics.js';

// Evaluate the same sky lobe the environment sees, on the part of the
// firearm framed by the hands. The fitted pose already includes wall
// clearance, lean, aiming, spring motion and first-person presentation.
export class ForegroundDaylight {
  constructor() {
    this.point = new Vector3();
    this.offset = new Vector3();
    this.moment = new Vector3();
    this.fill = new Vector3(0, 1, 0);
    this.direction = new Vector3(0, 1, 0);
    this.amount = 0;
    this.visibility = 1;
    this.last = new Vector3(Infinity, 0, 0);
  }

  sample(physics, camera, viewCam, rig, sun, uniforms) {
    const { point, offset, moment, direction } = this;
    const eye = camera.position;
    if (rig) {
      point.fromArray(rig.pose.primary).lerp(offset.fromArray(rig.pose.support), .67);
      viewCam.worldToLocal(rig.root.localToWorld(point));
      point.applyQuaternion(camera.quaternion);
      // The visible hands may be oversized, especially during inspection.
      // Bound reach to arm's length. Never sample behind a thin wall.
      const length = Math.min(.68, point.length());
      const travel = point.normalize();
      const obstacle = length > .025 && physics.raycast(eye, travel, length, G.WORLD, undefined, true);
      const d = obstacle ? Math.max(0, obstacle.distance - .045) : length;
      point.multiplyScalar(d).add(eye);
    } else {
      point.copy(eye);
    }
    const image = uniforms.uDayGrid.value?.image;
    this.amount = image ? uniforms.uDayStrength.value : 0;
    if (this.amount) {
      offset.subVectors(point, uniforms.uDayOrigin.value);
      const sky = skyAt(image, offset.x, offset.y, offset.z, moment);
      this.visibility = Math.min(1, .36 + .84 * sky);
      // With very little sky, quantization noise can turn the estimated
      // direction through a large angle. Fade it towards vertical.
      const weight = MathUtils.smoothstep(moment.length(), .003, .035);
      direction.set(0, 1, 0).lerp(moment.normalize(), weight).normalize();
    }
    if (this.last.distanceToSquared(eye) > 2.25) this.fill.copy(direction);
    this.last.copy(eye);
    const eyeBlocked = physics.raycast(eye, sun, 150, G.WORLD, undefined, true);
    const gripBlocked = point.distanceToSquared(eye) > .025 ** 2
      ? physics.raycast(point, sun, 150, G.WORLD, undefined, true) : eyeBlocked;
    // A single directional light covers both hands. A partial crossing
    // lights a fraction of the model until the other end clears the jamb.
    return .08 + (eyeBlocked ? 0 : .22) + (gripBlocked ? 0 : .70);
  }
}

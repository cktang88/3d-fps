import { Frustum, Matrix4, Vector3 } from 'three';

// Express the eye frustum in the same light clip space as the cache's
// dirty rectangles. A directional shadow keeps x and y constant. Its
// receivers can be anywhere from the caster to the far end of the map.
class ReceiverView {
  constructor() {
    this.frustum = new Frustum();
    this.eye = new Vector3();
    this.matrix = new Matrix4();
  }

  set(camera, worldFromLight, lightFromWorld, distance) {
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(worldFromLight);
    this.frustum.setFromProjectionMatrix(this.matrix);
    this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(lightFromWorld);
    // At normal hip FOV use the base range. Zooming, including through a
    // scope, increases it with the projected height of a standing actor.
    this.range = distance * Math.max(1, camera.projectionMatrix.elements[5] / 1.65);
  }

  test(x0, x1, y0, y1, z0, scale, limit) {
    // Clip the possible receiver depths by every eye plane. Take the
    // most favorable x and y for each plane independently. This can keep
    // a few extra casters at a corner but can't discard a visible shadow.
    let z1 = 1;
    for (const plane of this.frustum.planes) {
      const { x, y, z } = plane.normal;
      const d = x * (x < 0 ? x0 : x1) + y * (y < 0 ? y0 : y1) + plane.constant;
      if (z > 0) z0 = Math.max(z0, -d / z);
      else if (z < 0) z1 = Math.min(z1, -d / z);
      else if (d < 0) return 0;
      if (z0 > z1) return 0;
    }
    if (limit) {
      // Measure to the closest *possible receiver*, never the bot's pivot.
      const p = this.eye;
      const x = Math.max(0, x0 - p.x, p.x - x1) * scale.x;
      const y = Math.max(0, y0 - p.y, p.y - y1) * scale.y;
      const z = Math.max(0, z0 - p.z, p.z - z1) * scale.z;
      if (x*x + y*y + z*z > this.range * this.range) return 1;
    }
    return 2;
  }
}

export class ShadowVisibility {
  constructor() {
    this.main = new ReceiverView();
    this.scope = new ReceiverView();
    this.worldFromLight = new Matrix4();
    this.lightFromWorld = new Matrix4();
    this.scale = new Vector3();
    this.range = true;
  }

  begin(camera, shadow, scope, cover) {
    this.tested = this.offscreen = this.distant = this.covered = 0;
    this.cover = cover;
    const light = shadow.camera;
    if (!camera?.isPerspectiveCamera || camera.isArrayCamera || camera.reversedDepth ||
        !light.isOrthographicCamera || light.reversedDepth) return null;
    const { worldFromLight, lightFromWorld, scale } = this;
    worldFromLight.multiplyMatrices(light.matrixWorld, light.projectionMatrixInverse);
    lightFromWorld.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse);
    scale.setFromMatrixScale(worldFromLight);
    const w = shadow.mapSize.x, h = shadow.mapSize.y;
    if (!(scale.x > 0 && scale.y > 0 && scale.z > 0 && w > 0 && h > 0)) return null;
    // Cover PCF + bilinear taps, normal offset, rounding and one small
    // camera movement between the scope refresh and world draw. The
    // slope correction in SunFilter can reach .0025 per tap per axis.
    const guard = Math.abs(shadow.normalBias) + 0.15;
    const taps = Math.max(4, Math.ceil(shadow.radius) + 1);
    this.dx = 2 * taps / w + guard / scale.x;
    this.dy = 2 * taps / h + guard / scale.y;
    // The outer paired tap is at most 1.5 texels away on Medium,
    // 2.5 on High. Account for slope on both axes.
    const bias = shadow.radius < 0.5 ? 0 : .0025 * (w < 3072 ? 3 : 5);
    this.dz = 2 * (Math.abs(shadow.bias) + bias) + guard / scale.z;
    const distance = w <= 1024 ? 32 : w <= 2048 ? 44 : 70;
    this.main.set(camera, worldFromLight, lightFromWorld, distance);
    this.scoped = !!scope?.isPerspectiveCamera;
    if (this.scoped) this.scope.set(scope, worldFromLight, lightFromWorld, Infinity);
    return this;
  }

  visible(box, actor) {
    const x0 = box.min.x - this.dx, x1 = box.max.x + this.dx;
    const y0 = box.min.y - this.dy, y1 = box.max.y + this.dy;
    const z0 = box.min.z - this.dz;
    this.tested++;
    let hit = this.main.test(x0, x1, y0, y1, z0, this.scale, actor && this.range);
    if (hit !== 2 && this.scoped) hit = Math.max(hit, this.scope.test(x0, x1, y0, y1, z0, this.scale, false));
    if (hit === 2) {
      if (!this.cover?.hides(box)) return true;
      this.covered++;
      return false;
    }
    if (hit === 1) this.distant++;
    else this.offscreen++;
    return false;
  }
}

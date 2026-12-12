import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { prepareSkyRanges } from '../../src/world/StaticBatch.js';

// Clip each omitted triangle against the six world-space planes. This also catches
// triangles spanning the whole viewport without a single vertex inside it.
function intersects(a, b, c, planes) {
  for (const p of planes) {
    if (p.distanceToPoint(a) < 0 && p.distanceToPoint(b) < 0 && p.distanceToPoint(c) < 0) return false;
  }
  let poly = [a, b, c];
  for (const p of planes) {
    const next = [];
    let v = poly.at(-1), d = p.distanceToPoint(v);
    for (const w of poly) {
      const e = p.distanceToPoint(w);
      if ((d < 0) !== (e < 0)) next.push(v.clone().lerp(w, d / (d - e)));
      if (e >= 0) next.push(w);
      v = w;
      d = e;
    }
    if (!next.length) return false;
    poly = next;
  }
  return true;
}

test('sky trims one indexed draw without losing visible triangles across cameras or interrupted passes', () => {
  const sky = new GroundedSkybox(new THREE.Texture(), 14, 600, 48);
  sky.position.y = 13.95;
  const parent = new THREE.Group().add(sky);
  const g = sky.geometry, indices = g.index.array.slice();
  const setRange = prepareSkyRanges(sky);
  sky.onBeforeRender = (r, scene, camera) => setRange(camera);
  const scope = new THREE.PerspectiveCamera(2.7, 1, 0.1, 900);
  const main = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 900);
  const probe = new THREE.OrthographicCamera(-40, 40, 30, -30, 0.1, 1200);

  function check(camera, yaw, pitch, interrupted = false) {
    parent.updateMatrixWorld();
    camera.position.set(31.5, 1.65, 3.5);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    sky.onBeforeRender(null, null, camera, g);
    const { start, count } = g.drawRange;
    const end = Math.min(start + count, indices.length);
    assert.ok(start >= 0 && start <= end && start % 3 === 0 && end % 3 === 0);
    const view = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const pos = g.attributes.position;
    const points = Array.from({ length: pos.count }, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(sky.matrixWorld));
    for (let i = 0; i < indices.length; i += 3) {
      if (i >= start && i < end) continue;
      if (intersects(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]], view.planes)) {
        assert.fail(`lost triangle ${i / 3} for ${camera.type} yaw=${yaw} pitch=${pitch}`);
      }
    }
    if (!interrupted) {
      sky.onAfterRender(null, null, camera, g);
      assert.deepEqual(g.drawRange, { start: 0, count: Infinity });
    }
    return (end - start) / 3;
  }

  const first = check(scope, 1.57, 0.25, true);
  assert.ok(first > 0 && first < indices.length / 6, 'first narrow view saves over half the sky triangles');
  const entry = check(main, 1.57, 0.25, true);
  assert.ok(entry > first && entry < indices.length / 3, 'a wider view restores scope bands and trims invisible faces');
  check(main, -1.2, -0.6);
  check(probe, Math.PI, 0.03);
  scope.fov = 6;
  for (const pitch of [-1.57, -0.03, 0, 0.05, 1.57]) check(scope, Math.PI / 2, pitch);
  parent.rotation.set(0.12, -0.68, 0.04);
  parent.position.set(12, -8, 3);
  parent.scale.set(1.3, 0.85, 0.7);
  scope.setViewOffset(600, 400, 80, 110, 180, 130);
  check(scope, 2.84, 0.23, true);
  check(probe, 0.95, -0.4);
  check(main, 0.3, 0.28);

  // The 120° world slider is horizontal at 16:9. Wider screens keep that vertical FOV.
  const vertical = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 3) / (16 / 9)));
  const wide = new THREE.PerspectiveCamera(vertical, 32 / 9, 0.05, 1500);
  check(scope, 2.84, 0.23, true);
  const upward = check(wide, 2.84, 1.47);
  assert.ok(upward > 0 && upward < indices.length / 3, 'ultrawide view trims a transformed dome after an interrupted scope');
  assert.ok(indices.every((value, i) => g.index.array[i] === value), 'original index order is preserved');
});

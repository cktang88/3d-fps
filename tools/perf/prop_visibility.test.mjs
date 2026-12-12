import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { propBatch } from '../../src/render/PropLod.js';

test('hidden depot batches skip submission and return with any visible instance', () => {
  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 100);
  const view = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  const away = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(
    new THREE.Matrix4().makeRotationY(Math.PI)));
  const material = new THREE.MeshStandardMaterial();
  const geo = new THREE.BoxGeometry();
  const batch = propBatch(geo, material, [-1, 1].map(x => new THREE.Matrix4().makeTranslation(x, 0, -4)), false);
  const check = n => {
    assert.equal(batch.intersectsFrustum(view), n > 0);
    assert.equal(batch.intersectsFrustum(away), false);
    if (!n) return; // No draw callback when Three rejects the batch.
    batch.onBeforeRender({}, null, camera, batch.geometry, material);
    assert.equal(batch._multiDrawCount, n);
  };
  check(2);
  batch.setVisibleAt(1, false);
  check(1);
  assert.equal(batch._indirectTexture.image.data[0], 0);
  batch.setVisibleAt(0, false);
  check(0);
  batch.setVisibleAt(1, true);
  check(1);
  assert.equal(batch._indirectTexture.image.data[0], 1);
  batch.setVisibleAt(0, true);
  check(2);
});

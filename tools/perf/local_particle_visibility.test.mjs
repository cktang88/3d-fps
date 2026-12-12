import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Effects } from '../../src/render/Effects.js';

function stubCanvas(t) {
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: gradient, createRadialGradient: gradient, putImageData() {}, fillRect() {},
  };
  const original = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
}

function frustum(camera) {
  camera.updateMatrixWorld();
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

test('all local particle pools cull per camera and preserve the latest upload across missed draws', t => {
  stubCanvas(t);
  const camera = new THREE.PerspectiveCamera(70, 1.6, 0.05, 100);
  const scope = new THREE.PerspectiveCamera(6, 1, 0.1, 100);
  const wide = frustum(camera), narrow = frustum(scope);
  scope.rotation.y = Math.PI / 2;
  const turned = frustum(scope);
  for (const quality of [0, 1, 2, 3]) {
    const fx = new Effects({ renderer: { scene: new THREE.Scene() }, settings: { quality } });
    const pools = [fx.smoke, fx.dust, fx.sparks, fx.flashes, fx.debris, fx.blood, fx.fire];
    for (const { mesh } of pools) {
      assert(mesh.frustumCulled);
      mesh.onAfterRender(); // An empty preparation draw cannot warm a live atlas.
    }
    for (const pool of pools) pool.spawn({ x: 4, y: 0, z: -8, life: 1 });
    fx.update(0, camera);
    for (const { mesh } of pools) {
      assert(mesh.intersectsFrustum(narrow), 'preserve first live draw');
      assert(mesh.intersectsFrustum(narrow), 'a visibility query is not a draw');
      mesh.onAfterRender();
      assert(!mesh.intersectsFrustum(narrow));
      assert(mesh.intersectsFrustum(wide));
      assert(!mesh.intersectsFrustum(turned));
    }
    for (const pool of pools) pool.spawn({ x: -10, y: 0, z: 2, vz: -10 });
    for (let i = 0; i < 4; i++) fx.update(0.05, camera);
    for (const { mesh, geo } of pools) {
      assert(!mesh.intersectsFrustum(narrow));
      assert(mesh.intersectsFrustum(turned), 'a later card alone reaches the scope');
      assert(mesh.intersectsFrustum(wide), 'the first card remains visible to the main camera');
      const { data } = geo.attributes.iPos;
      assert.equal(geo.instanceCount, 2);
      assert.deepEqual(data.updateRanges, [{ start: 0, count: 2 * data.stride }]);
    }
    fx.reset();
    for (const { mesh } of pools) assert(!mesh.intersectsFrustum(wide));
  }
});

test('local cards retain rotated corners and stretched sparks at a narrow view edge', t => {
  stubCanvas(t);
  const { smoke, sparks } = new Effects({ renderer: { scene: new THREE.Scene() } });
  const camera = new THREE.PerspectiveCamera(2 * Math.atan(0.2) * 180 / Math.PI, 1, 0.1, 50);
  camera.rotation.set(0.15, -1.2, 0.32);
  camera.position.set(25, 1.7, 13);
  const view = frustum(camera); // View spans [-1, 1] in both axes at depth 5.
  function visible(pool, x, y, size0, rot, speed = 0) {
    const p = new THREE.Vector3(x, y, -5).applyMatrix4(camera.matrixWorld);
    const v = new THREE.Vector3(speed, 0, 0).applyQuaternion(camera.quaternion);
    pool.count = 0;
    pool.spawn({ x: p.x, y: p.y, z: p.z, size0, rot, vx: v.x, vy: v.y, vz: v.z });
    pool.update(0);
    pool.mesh.onAfterRender();
    return pool.mesh.intersectsFrustum(view);
  }
  assert(visible(smoke, 1.69, 0, 1, Math.PI / 4));
  assert(!visible(smoke, 1.69, 0, 1, 0));
  assert(visible(smoke, 1.48, 1.48, 1, 0));
  assert(!visible(smoke, 1.48, 1.48, 1, Math.PI / 4));
  assert(visible(sparks, 1.30, 0, 0.02, 0, 20), 'only the stretched tip is visible');
  assert(!visible(sparks, 1.45, 0, 0.02, 0, 20), 'local sparks use the shorter local shader length');
  sparks.mesh.position.x = 1;
  sparks.mesh.updateMatrixWorld();
  assert(sparks.mesh.intersectsFrustum(view), 'defer to drawing for a transformed pool');
  smoke.mat.uniforms.map.value = new THREE.Texture();
  assert(smoke.mesh.intersectsFrustum(view), 'warm a replacement texture');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Perf } from '../../src/render/Perf.js';
import { DistantBattle } from '../../src/world/ambience/DistantBattle.js';
import { Fires } from '../../src/world/ambience/Fires.js';

function canvasFixture(t) {
  const painter = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createRadialGradient: () => ({ addColorStop() {} }), putImageData() {}, fillRect() {},
  };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => painter }) };
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
}

test('fire culling respects the active atlas, stretched corners and per-camera visibility', t => {
  canvasFixture(t);
  const scene = new THREE.Scene(), fires = new Fires({ game: {}, scene, quality: 0 });
  fires.setFlameFlipbook(new THREE.Texture());
  const narrow = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  const main = new THREE.PerspectiveCamera(75, 2, 0.1, 50);
  const perf = Object.assign(Object.create(Perf.prototype), {
    game: { renderer: { scene, viewScene: new THREE.Scene(), renderer: { info: {} }, camera: narrow } },
  });
  const small = new THREE.Frustum().setFromProjectionMatrix(narrow.projectionMatrix);
  const wide = new THREE.Frustum().setFromProjectionMatrix(main.projectionMatrix);
  for (const [pool, corner] of [
    [fires.smoke, { x: 1.70, size0: 1, rot: Math.PI / 4 }],
    [fires.flameP, { x: 1.99, size0: 1, rot: Math.PI / 2 }],
    [fires.embers, { x: 1.30, size0: 0.01, vx: 10 }],
  ]) {
    const { mesh } = pool;
    const tick = () => pool.update(0, null, main, scene, null);
    pool.spawn({ x: 5, y: 0, z: -5 });
    tick();
    assert.ok(mesh.frustumCulled && mesh.intersectsFrustum(small), 'warm the atlas once');
    mesh.userData.perfOwner = 'pool' + mesh.id;
    const inView = () => perf.census().owners[mesh.userData.perfOwner].inView;
    assert.equal(inView(), 1);
    assert.equal(inView(), 1, 'a diagnostic pass cannot warm the atlas');
    mesh.onAfterRender();
    assert.equal(inView(), 0);
    assert.equal(mesh.intersectsFrustum(small), false);
    assert.equal(mesh.intersectsFrustum(wide), true);
    assert.equal(mesh.intersectsFrustum(small), false);
    mesh.position.x = -5;
    mesh.updateMatrixWorld();
    assert.ok(mesh.intersectsFrustum(small), 'transformed mesh remains conservative');
    mesh.position.x = 0;
    mesh.updateMatrixWorld();
    pool.spawn({ y: 0, z: -5, ...corner });
    tick();
    assert.ok(mesh.intersectsFrustum(small), 'offscreen center with visible corners');
    assert.equal(inView(), 1);
    mesh.layers.disable(0);
    assert.equal(inView(), 0);
    mesh.layers.enable(0);
    assert.equal(inView(), 1);
    pool.update(2, null, main, scene, null);
    assert.equal(mesh.intersectsFrustum(small), false);
    pool.setAtlas(new THREE.Texture(), 1);
    assert.ok(mesh.intersectsFrustum(small), 'prepare a replacement atlas');
  }
});

test('distant effects return on a camera cut with the latest live prefix', t => {
  canvasFixture(t);
  const scene = new THREE.Scene(), battle = new DistantBattle({ game: {}, scene, quality: 0 });
  const camera = new THREE.PerspectiveCamera(6, 1, 0.1, 900);
  const forward = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  camera.rotation.y = Math.PI / 2;
  camera.updateMatrixWorld();
  const turn = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const pool of [battle.smoke, battle.tracers, battle.flashes, battle.blasts, battle.fireballs]) {
    const { mesh, geo } = pool;
    pool.count = 0; // Replace any randomized skyline columns with a controlled one.
    const tick = () => pool.update(0, null, camera, scene, null);
    pool.spawn({ x: 0, y: 3, z: -300, size0: 8 });
    tick();
    assert(mesh.frustumCulled && mesh.intersectsFrustum(turn), 'first use prepares the atlas');
    mesh.onAfterRender();
    assert(mesh.intersectsFrustum(forward));
    assert(!mesh.intersectsFrustum(turn));
    pool.spawn({ x: 0, y: 2, z: -250, size0: 6 });
    tick();
    assert(!mesh.intersectsFrustum(turn));
    pool.spawn({ x: -230, y: 1, z: 0, size0: 5 });
    tick();
    assert(mesh.intersectsFrustum(turn), 'a new visible instance revives a skipped pool');
    assert.equal(geo.instanceCount, 3);
    const { data } = geo.attributes.iPos;
    assert.deepEqual(data.updateRanges, [{ start: 0, count: 3 * data.stride }]);
    pool.update(2, null, camera, scene, null);
    assert(!mesh.intersectsFrustum(forward) && !mesh.intersectsFrustum(turn));
  }
});

test('a rotated smoke card can miss a view corner touched by its sphere and bounding box', t => {
  canvasFixture(t);
  const scene = new THREE.Scene(), { smoke } = new Fires({ game: {}, scene, quality: 0 });
  const view = new THREE.Frustum();
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  const zoom = new THREE.PerspectiveCamera(2 * Math.atan(0.2) * 180 / Math.PI, 1, 0.1, 50);
  zoom.rotation.set(0.13, -1.2, 0.25);
  zoom.position.set(31.5, 1.6, 3.5);
  for (const cam of [ortho, zoom]) {
    cam.updateMatrixWorld();
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const inside = (offset, rot) => {
      const { x, y, z } = new THREE.Vector3(offset, offset, -5).applyMatrix4(cam.matrixWorld);
      smoke.count = 0;
      smoke.spawn({ x, y, z, size0: 1, rot });
      smoke.update(0, null, cam, scene, null);
      smoke.mesh.onAfterRender();
      return smoke.mesh.intersectsFrustum(view);
    };
    assert.equal(inside(1.45, Math.PI / 4), false);
    assert.equal(inside(1.35, Math.PI / 4), true);
    assert.equal(inside(1.45, 0), true, 'new rotation reaches the corner');
    cam.projectionMatrix.elements[0] *= -1;
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    assert.equal(inside(1.35, Math.PI / 4), true, 'mirrored camera keeps a visible corner');
  }
});

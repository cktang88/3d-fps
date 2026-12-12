import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Perf } from '../../src/render/Perf.js';
import { Fires } from '../../src/world/ambience/Fires.js';

test('fire culling respects the active atlas, stretched corners and per-camera visibility', t => {
  const painter = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createRadialGradient: () => ({ addColorStop() {} }), putImageData() {}, fillRect() {},
  };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => painter }) };
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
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

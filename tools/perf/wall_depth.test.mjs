// node --test tools/perf/wall_depth.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { N8AOPostPass } from 'n8ao';
import { pvsTargets } from '../../src/render/Pvs.js';
import { Level } from '../../src/world/Level.js';

function walls(options = {}) {
  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial({ name: 'concreteWall', ...options });
  const level = new Level({ renderer: { scene } }, { get: () => material });
  const box = (x, z, w = 1) => level.box(material, x, 1, z, w, 2, 1, { cast: false, collide: false });
  for (let x = -25; x < 25; x++) box(x, 25); // enough boxes to select ranges per camera
  box(0, -5);
  box(0, 30, 36); // global
  level.finalize();
  const hash = pvsTargets(level).hash;
  level.prepareDrawRanges();
  level.prepareDrawRanges();
  scene.updateMatrixWorld(true);
  assert.equal(pvsTargets(level).hash, hash);
  const get = key => level.group.children.find(o => o.userData.chunk === key);
  return { scene, material, outside: get('E'), hall: get('I3'), global: get('G') };
}

test('opaque local walls share depth only, preserve color order and own no geometry', () => {
  const { outside, hall, global, material } = walls();
  assert.equal(global.children.length, 0);
  const depth = outside.children[0].material;
  assert.equal(depth.colorWrite, false);
  assert(depth.depthWrite && depth.depthTest && depth.side === material.side);
  for (const mesh of [outside, hall]) {
    assert.equal(mesh.children.length, 1);
    const [pre] = mesh.children;
    assert(pre.geometry === mesh.geometry && pre.material === depth);
    assert(!pre.castShadow && !pre.receiveShadow && pre.layers.mask === 1);
    assert(pre.renderOrder < mesh.renderOrder && mesh.renderOrder === 0);
    assert(!pre.name.startsWith('lvl_'));
  }
  let disposals = 0;
  depth.addEventListener('dispose', () => disposals++);
  outside.geometry.addEventListener('dispose', () => assert.fail('disposed shared geometry'));
  material.dispose();
  material.dispose();
  assert.equal(disposals, 1);
  for (const opt of [{ alphaTest: 0.5 }, { transparent: true }, { depthWrite: false }, { polygonOffset: true }]) {
    assert.equal(walls(opt).outside.children.length, 0);
  }
});

test('camera changes preserve identical wall draw ranges and reset shared geometry', () => {
  const { outside: mesh } = walls(), [pre] = mesh.children;
  const camera = new THREE.PerspectiveCamera(12, 1, 0.05, 500);
  const view = new THREE.Frustum();
  function draw(o) {
    const g = o.geometry;
    if (!o.intersectsFrustum(view)) return null;
    o.onBeforeRender(null, null, camera, g);
    const range = { ...g.drawRange };
    o.onAfterRender(null, null, camera, g);
    assert.deepEqual(g.drawRange, { start: 0, count: Infinity });
    return range;
  }
  const starts = new Set();
  for (const x of [-18, 18, -18, 70]) {
    camera.position.set(x, 1, 31);
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const range = draw(pre);
    assert.deepEqual(draw(mesh), range);
    if (x === 70) assert.equal(range, null);
    else {
      assert(range.count > 0 && range.count < mesh.geometry.index.count);
      starts.add(range.start);
      mesh.material.visible = false;
      assert.equal(draw(pre), null);
      mesh.material.visible = true;
    }
  }
  assert.equal(starts.size, 2);
});

test('N8AO skips both wall passes and restores previously hidden PVS chunks', () => {
  const { scene, hall, outside } = walls();
  hall.visible = false;
  let passes = 0;
  N8AOPostPass.prototype.renderTransparency.call({
    scene, configuration: {}, depthCopyPass: {
      material: { uniforms: { depthTexture: {}, reverseDepthBuffer: {} } }, render() {},
    },
  }, {
    getClearColor() {}, getClearAlpha() {}, setClearColor() {}, setRenderTarget() {}, clear() {},
    render(s) { passes++; s.traverseVisible(o => assert(!o.isMesh)); },
  });
  assert.equal(passes, 2);
  assert(!hall.visible && hall.children[0].visible);
  assert(outside.visible && outside.children[0].visible);
});

test('transparent level batches reject only empty views and preserve blending order', () => {
  const scene = new THREE.Scene();
  const glass = new THREE.MeshStandardMaterial({ name: 'glass', transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const level = new Level({ renderer: { scene } }, { get: () => glass });
  // Two tiles in reverse spatial order, above the opaque reordering threshold.
  for (const x of [16, -16]) level.mesh(glass, new THREE.PlaneGeometry(2, 3, 12, 12).translate(x, 1, 25));
  level.finalize();
  assert.equal(level.group.children.length, 1);
  const [mesh] = level.group.children, g = mesh.geometry;
  const indices = g.index.array.slice(), hash = pvsTargets(level).hash;
  level.prepareDrawRanges();
  scene.updateMatrixWorld(true);
  assert.equal(pvsTargets(level).hash, hash);
  assert(!mesh.castShadow && !mesh.children.length && mesh.renderOrder === 3);
  assert.deepEqual(g.index.array, indices);
  assert.deepEqual(g.groups, []);

  const camera = new THREE.PerspectiveCamera(10, 1, 0.1, 900);
  const view = new THREE.Frustum();
  function draw(x, visible) {
    camera.position.set(x, 1, 35);
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    assert(view.intersectsObject(mesh), 'expected the broad sphere test to pass');
    assert.equal(mesh.intersectsFrustum(view), visible);
    if (!visible) return;
    mesh.onBeforeRender(null, scene, camera, g, glass);
    assert.deepEqual(g.drawRange, { start: 0, count: Infinity });
    mesh.onAfterRender(null, scene, camera, g, glass);
  }
  draw(0, false);
  draw(16, true);
  draw(14.25, true); // Only the edge of the panel is in view.
  draw(14, false);
  draw(-16, true);
  draw(0, false);
  level.group.position.x = 16;
  scene.updateMatrixWorld(true);
  draw(0, true); // Transformed batches cannot use the original world bounds.
});

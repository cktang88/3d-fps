// node --test tools/perf/shadow_cache.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { WebGLShadowMap } from 'three/src/renderers/webgl/WebGLShadowMap.js';
import { STATIC_SHADOW_LAYER, StaticShadowCache } from '../../src/render/ShadowCache.js';
import { installShadowProxyLayer, SHADOW_PROXY_LAYER } from '../../src/render/Lod.js';

// Run the installed three shadow traversal. The GL stand-in tracks depth at projected vertices,
// so a stale pixel left by a moving or disappearing caster fails the comparison with a fresh map.
function fixture() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), sun = new THREE.DirectionalLight();
  sun.position.set(0, 0, 10);
  sun.shadow.mapSize.set(128, 128);
  scene.add(sun, sun.target);
  const make = (depth, obj = new THREE.Mesh(new THREE.BoxGeometry())) => {
    obj.castShadow = true; obj.frustumCulled = false; obj.userData.depth = depth;
    scene.add(obj); return obj;
  };
  const wall = make(200), mover = make(20);
  wall.layers.set(STATIC_SHADOW_LAYER);
  mover.layers.set(SHADOW_PROXY_LAYER);

  let target, from, to, scissor = true;
  const props = new WeakMap(), stats = { clears: 0, copies: 0, dynamic: 0, statics: 0 };
  const init = (rt) => {
    if (!rt) return null;
    let fb = props.get(rt)?.__webglFramebuffer;
    if (!fb || fb.width !== rt.width || fb.height !== rt.height) {
      fb = { width: rt.width, height: rt.height, pixels: new Map() };
      props.set(rt, { __webglFramebuffer: fb });
    }
    return fb;
  };
  const gl = {
    READ_FRAMEBUFFER: 1, DRAW_FRAMEBUFFER: 2, FRAMEBUFFER: 3, DEPTH_BUFFER_BIT: 4, NEAREST: 5,
    isEnabled: () => scissor, disable() { scissor = false; }, enable() { scissor = true; },
    bindFramebuffer(binding, fb) { if (binding & 1) from = fb; if (binding & 2) to = fb; },
    blitFramebuffer(x0, y0, x1, y1, ...rest) {
      assert.equal(scissor, false);
      assert.deepEqual(rest, [x0, y0, x1, y1, this.DEPTH_BUFFER_BIT, this.NEAREST]);
      assert.equal(from.width, to.width); assert.equal(from.height, to.height);
      const inside = (i) => i % to.width >= x0 && i % to.width < x1 && i >= y0 * to.width && i < y1 * to.width;
      for (const i of to.pixels.keys()) if (inside(i)) to.pixels.delete(i);
      for (const [i, d] of from.pixels) if (inside(i)) to.pixels.set(i, d);
      stats.copies++;
    },
  };
  function sample(obj, pixels) {
    const { camera: cam, map } = sun.shadow;
    const pos = new THREE.Vector3();
    // The batch fixture has one instance with interchangeable geometries.
    const transform = obj.matrixWorld.clone();
    let start = 0, count = obj.geometry.attributes.position.count;
    if (obj.isBatchedMesh) {
      const range = obj.getGeometryRangeAt(obj.getGeometryIdAt(0));
      start = range.vertexStart; count = range.vertexCount;
      transform.multiply(obj.getMatrixAt(0, new THREE.Matrix4()));
    }
    for (let i = start; i < start + count; i++) {
      obj.getVertexPosition(i, pos).applyMatrix4(transform).project(cam);
      const x = Math.floor((pos.x + 1) * map.width / 2), y = Math.floor((pos.y + 1) * map.height / 2);
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const index = y * map.width + x;
      pixels.set(index, Math.min(pixels.get(index) ?? 255, obj.userData.depth));
    }
  }
  const renderer = {
    getContext: () => gl, getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    initRenderTarget: init, properties: { get: (rt) => props.get(rt) ?? {} },
    setRenderTarget(rt) { target = rt; gl.bindFramebuffer(gl.FRAMEBUFFER, init(rt)); },
    state: { setBlending() {}, setScissorTest() {}, viewport() {}, buffers: {
      depth: { getReversed: () => false, setTest() {}, setMask() {} }, color: { setClear() {} }, stencil: { setMask() {} },
    } },
    clear() { to.pixels.clear(); stats.clears++; },
    renderBufferDirect(cam, sc, geo, mat, obj) {
      assert.equal(from, to);
      assert.equal(to, init(target));
      if (obj === wall) stats.statics++; else stats.dynamic++;
      sample(obj, to.pixels);
    },
  };
  const objects = { update(obj) { obj.skeleton?.update(); return obj.geometry; } };
  const sm = renderer.shadowMap = new WebGLShadowMap(renderer, objects, { maxTextureSize: 4096 });
  sm.enabled = true; sm.autoUpdate = false;
  const cache = new StaticShadowCache(renderer, scene, sun);
  installShadowProxyLayer(renderer);
  const { clear, renderBufferDirect } = renderer;
  function frame(excluded = null) {
    scene.updateMatrixWorld(true);
    sm.needsUpdate = true;
    sm.render([sun], scene, camera);
    assert.equal(renderer.clear, clear); assert.equal(renderer.renderBufferDirect, renderBufferDirect);
    assert.equal(camera.layers.mask, 1); assert.equal(scissor, true);
    const expected = new Map();
    scene.traverseVisible((o) => { if (o.isMesh && o.castShadow && o !== excluded) sample(o, expected); });
    assert.deepEqual(init(sun.shadow.map).pixels, expected);
  }
  return { frame, cache, mover, wall, sun, scene, camera, sm, stats, make, renderer, props };
}

test('a turn restores the last visible caster, then leaves the baked buildings alone until it returns', () => {
  const { frame, camera, cache, mover, stats } = fixture();
  cache.viewer = camera;
  camera.position.z = 40;
  camera.updateMatrixWorld();
  frame();
  assert.equal(stats.dynamic,1);
  camera.rotateY(Math.PI);
  camera.updateMatrixWorld();
  frame(mover);
  assert.equal(stats.dynamic,1);
  assert(cache.restoredPixels>0);
  assert.equal(cache.visibility.offscreen,1);
  mover.position.x = 2;
  frame(mover);
  assert.equal(cache.restoredPixels,0);
  assert.equal(stats.dynamic,1);
  camera.rotateY(Math.PI);
  camera.updateMatrixWorld();
  frame();
  assert.equal(stats.dynamic,2);
  assert.equal(stats.statics,1);
  assert.equal(cache.bakes,1);
});

test('restores only previous dynamic writes, even after movement, overlap and removal', () => {
  const { frame, cache, mover, stats, scene, sun, sm, camera } = fixture();
  frame();
  assert.deepEqual(stats, { clears: 1, copies: 1, dynamic: 1, statics: 1 });
  assert.equal(cache.rt.texture.format, THREE.RedFormat);
  mover.position.set(3, 3, 0); frame();
  assert.ok(cache.restoredPixels > 0 && cache.restoredPixels < 128 * 128 / 10);
  mover.visible = false; frame();
  assert.ok(cache.restoredPixels > 0);
  frame(); assert.equal(cache.restoredPixels, 0);
  sm.render([sun], scene, camera); // another pass without needsUpdate
  assert.deepEqual(stats, { clears: 1, copies: 3, dynamic: 2, statics: 1 });
});

test('tracks skinned vertices outside bind-pose bounds and changed buffers', () => {
  const { frame, make, cache, mover } = fixture();
  mover.visible = false;
  const g = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const count = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array(count).fill([0, 1, 0, 0]).flat(), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array(count).fill([0.25, 0.75, 0, 0]).flat(), 4));
  const actor = make(12, new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial()));
  const bones = [new THREE.Bone(), new THREE.Bone(), new THREE.Bone()];
  actor.add(...bones); actor.bind(new THREE.Skeleton(bones));
  bones[2].scale.setScalar(1e6); // no influences, as with the tactical model's unweighted root
  bones[1].position.set(4, -3, 0); frame();
  bones[1].position.set(-4, 3, 0); frame();
  assert.ok(cache.restoredPixels > 0 && cache.restoredPixels < 128 * 128 / 2);
  g.translate(2, 0, 0); frame();
  bones[2].scale.setScalar(1); bones[2].position.set(2, -3, 0);
  for (let i = 0; i < count; i++) g.attributes.skinIndex.setY(i, 2);
  g.attributes.skinIndex.needsUpdate = true;
  frame();
  for (let i = 0; i < count; i++) g.attributes.skinWeight.setY(i, 0.62);
  g.attributes.skinWeight.needsUpdate = true;
  frame();
  actor.visible = false; frame();
});

test('tracks current batched instance transforms and geometry switches', () => {
  const { frame, make, mover, cache } = fixture();
  mover.visible = false;
  const batch = make(23, new THREE.BatchedMesh(1, 48, 72, new THREE.MeshBasicMaterial()));
  const a = batch.addGeometry(new THREE.BoxGeometry());
  const b = batch.addGeometry(new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(1, 0, 0));
  const id = batch.addInstance(a);
  batch.setMatrixAt(id, new THREE.Matrix4().makeTranslation(3, 3, 0));
  frame();
  batch.setGeometryIdAt(id, b);
  batch.setMatrixAt(id, new THREE.Matrix4().makeTranslation(-3, -3, 0));
  frame(); assert.ok(cache.restoredPixels < 128 * 128 / 10);
  batch.visible = false; frame();
});

test('falls back to a full restore for custom vertex shaders', () => {
  const { mover, frame, cache } = fixture();
  mover.customDepthMaterial = new THREE.MeshDepthMaterial();
  frame(); mover.visible = false; frame();
  assert.equal(cache.restoredPixels, 128 * 128);
});

test('draws static and dynamic casters together when the private framebuffer is unavailable', () => {
  const { frame, renderer, cache, stats, sm } = fixture();
  const init = renderer.initRenderTarget;
  renderer.initRenderTarget = () => {};
  frame();
  assert.equal(cache.dirty, true);
  assert.deepEqual(stats, { clears: 2, copies: 0, dynamic: 1, statics: 2 });
  renderer.initRenderTarget = init;
  frame(); assert.equal(cache.bakes, 1);
  sm.type = THREE.BasicShadowMap;
  frame(); assert.equal(cache.dirty, true);
  sm.type = THREE.PCFShadowMap;
  frame(); assert.equal(cache.bakes, 2);
});

test('rebakes immediately on resize, new framebuffers, invalidation, sun changes and re-enable', () => {
  const { sun, frame, cache, wall, props } = fixture();
  let bakes = 0;
  for (const side of [4096, 2048, 1024, 4096]) {
    sun.shadow.mapSize.set(side, side); frame(); frame();
    assert.equal(cache.bakes, ++bakes);
  }
  props.delete(sun.shadow.map); frame(); assert.equal(cache.bakes, ++bakes);
  props.delete(cache.rt); frame(); assert.equal(cache.bakes, ++bakes);
  wall.position.x = 2; cache.invalidate(); frame(); assert.equal(cache.bakes, ++bakes);
  sun.position.x = 2; frame(); assert.equal(cache.bakes, ++bakes);
  sun.shadow.camera.up.set(1, 0, 0); frame(); assert.equal(cache.bakes, ++bakes);
  cache.enabled = false; frame(); cache.enabled = true; frame(); assert.equal(cache.bakes, ++bakes);
});

test('restores hooks and camera layers after an interrupted dynamic pass', () => {
  const { frame, cache, renderer, mover, camera } = fixture();
  frame();
  const { clear, renderBufferDirect } = renderer;
  mover.onBeforeShadow = () => { throw Error('mock shadow error'); };
  assert.throws(frame, /mock shadow error/);
  assert.equal(renderer.clear, clear); assert.equal(renderer.renderBufferDirect, renderBufferDirect);
  assert.equal(camera.layers.mask, 1); assert.equal(cache.dirty, true);
  mover.onBeforeShadow = () => {}; frame(); assert.equal(cache.bakes, 2);
});

test('shadow joint extrema match all eight corners under mirroring, shear or perspective', () => {
  const { cache, sun } = fixture(), camera = sun.shadow.camera;
  const geometry = new THREE.BoxGeometry(3, 5, 7).translate(1, -1, 2), n = geometry.attributes.position.count;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => +(i % 4 === 0)), 4));
  const actor = new THREE.SkinnedMesh(geometry), bone = new THREE.Bone();
  actor.add(bone); actor.bind(new THREE.Skeleton([bone]));
  const m = new THREE.Matrix4().set(-3, 2, 0, 7, -1, -2, 1, -6, 0, 3, 2, 1, 0, 0, 0, 1);
  const depth = new THREE.MeshDepthMaterial(), bounds = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position);
  for (const [perspective, w] of [[0, 1], [0, 0.75], [0.1, 1], [0, -1]]) {
    m.elements[3] = perspective; m.elements[15] = w;
    m.toArray(actor.skeleton.boneMatrices);
    const expected = bounds.clone().applyMatrix4(m.fromArray(actor.skeleton.boneMatrices))
      .expandByPoint(new THREE.Vector3()).applyMatrix4(camera.projectionMatrix);
    cache.writes.reset();
    cache.writes.add(camera, geometry, depth, actor);
    assert(!cache.writes.full && cache.writes.box.equals(expected));
  }
});

test('separated casters restore two compact regions until the groups meet', () => {
  const { frame, cache, make, mover, stats, sun } = fixture();
  sun.shadow.mapSize.set(4096, 4096);
  mover.position.set(-4, -3, 0);
  const peer = make(12);
  peer.position.set(4, 3, 0);
  frame();
  const baked = stats.copies;
  mover.position.set(0, 0, 0);
  peer.visible = false;
  frame();
  assert.equal(stats.copies, baked + 2);
  assert.ok(cache.restoredPixels > 0 && cache.restoredPixels < 2 * 420 ** 2);
  mover.visible = false;
  frame();
  assert.equal(stats.copies, baked + 3);
  frame();
  assert.equal(cache.restoredPixels, 0);
});

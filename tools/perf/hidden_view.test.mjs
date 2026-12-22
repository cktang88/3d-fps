// node --test tools/perf/hidden_view.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BatchedMesh, BoxGeometry, CircleGeometry, DirectionalLight, Group, InstancedBufferGeometry, InstancedMesh, Matrix3, Matrix4, Mesh,
  MeshBasicMaterial, Object3D, PerspectiveCamera, Points, Quaternion, Scene, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { ViewModel } from '../../src/game/weapons/ViewModel.js';

globalThis.window = {};

// Keep the magnified pose across the transition, as can happen when leaving a match.
// Count actual offscreen requests from the optic and cube probe without a GL context.
function fixture(quality = 2) {
  const pip = [256, 384, 512, 768][quality];
  let target = null, calls;
  const renderer = {
    info: { render: { frame: 0 } }, shadowMap: { autoUpdate: false, needsUpdate: false },
    getRenderTarget: () => target, setRenderTarget: rt => { target = rt; },
    render(scene, camera) {
      assert.equal(scene, game.renderer.scene);
      if (camera === vm.scopeCam) { assert.equal(target, vm.scopeRT); calls.scope++; }
      else { assert.ok(vm.probeCams.includes(camera)); assert.equal(target, vm.probeRT); calls.probe++; }
    },
  };
  const game = {
    started: true, player: { alive: true }, settings: { quality },
    level: { sun: new DirectionalLight(), sunDir: new Vector3(0, 1, 0), isIndoors: () => false },
    physics: { raycast: () => null },
    renderer: { renderer, scene: new Scene(), camera: new PerspectiveCamera(), features: { pip, pipEvery: quality >= 2 ? 1 : 2 } },
  };
  const lens = new Object3D();
  lens.position.z = -1;
  const vm = Object.assign(Object.create(ViewModel.prototype), {
    game, viewScene: new Scene(), viewCam: new PerspectiveCamera(), holder: new Group(),
    scopeCam: new PerspectiveCamera(), scopeRT: new WebGLRenderTarget(pip, pip),
    flash: { visible: false },
    scopeLensMat: { uniforms: { fade: {}, spill: { value: 0 }, historyFromCurrent: { value: new Matrix3() } } },
    _scopeOrientation: new Quaternion(), _scopeOrigin: new Vector3(),
    rig: { aim: { lens, lensRadius: 0.01 }, root: new Group(), sightQ: new Quaternion(), scale: 1, stats: { zoomLevel: 2 },
      pose: { primary: [0,-.2,-.35], support: [0,-.2,-.56] } },
  });
  vm._buildLighting();
  const ctx = { player: game.player, weapon: { adsT: 1, zoom: () => 2 } };
  function frames(n) {
    calls = { scope: 0, probe: 0 };
    for (let i = 0; i < n; i++) {
      vm._presented = renderer.info.render.frame !== vm._offFrame;
      vm._updateOptic(vm.rig, ctx, 1 / 60);
      vm._updateLighting(ctx, 1 / 60);
      // Game.update writes the holder flag after these passes, so it lags a transition.
      vm.holder.visible = game.started && game.player.alive;
      renderer.info.render.frame++;
    }
    assert.equal(target, null);
    return calls;
  }
  return { game, frames, vm, ctx };
}

for (const state of ['menu', 'dead']) {
  test(`retained ADS skips scope and light-probe draws while ${state === 'menu' ? 'outside a match' : 'dead'}`, () => {
    const { game, frames, vm } = fixture();
    assert.deepEqual(frames(2), { scope: 2, probe: 1 });
    assert(vm.foregroundDay.point.z < -.48 && vm.foregroundDay.point.z > -.50);
    if (state === 'menu') game.started = false;
    else game.player.alive = false;
    assert.deepEqual(frames(4), { scope: 0, probe: 0 });
    game.started = game.player.alive = true;
    assert.deepEqual(frames(2), { scope: 2, probe: 1 });
  });
}

test('Medium refreshes the scope immediately on returning to a visible pose', () => {
  const { game, frames } = fixture(1);
  assert.equal(frames(2).scope, 2);
  game.started = false;
  assert.equal(frames(2).scope, 0);
  game.started = true;
  assert.equal(frames(1).scope, 1, 'fresh image required even on the normally skipped frame');
});

test('Medium draws all six probe faces between the regular zoom refreshes', async () => {
  const { game, frames } = fixture(1);
  let reads = 0;
  game.renderer.renderer.readRenderTargetPixelsAsync = async () => { reads++; };
  const faces = [], zoom = [];
  for (let frame = 1; frame <= 25; frame++) {
    const { scope, probe } = frames(1);
    if (scope) zoom.push(frame);
    if (probe) faces.push(frame);
  }
  assert.deepEqual(zoom, [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24]);
  assert.deepEqual(faces, [5, 9, 13, 17, 21, 25]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 1);
});

test('a forced zoom refresh cannot keep postponing a scheduled face', () => {
  const { frames, vm } = fixture(1);
  assert.deepEqual(frames(4), { scope: 3, probe: 0 });
  vm.viewCam.zoom = 0.6;
  vm.viewCam.updateProjectionMatrix();
  assert.deepEqual(frames(1), { scope: 1, probe: 1 });
  assert.deepEqual(frames(4), { scope: 2, probe: 1 });
});

test('skipping the intervening render keeps the probe due at the next presentation', () => {
  const { frames } = fixture(1);
  assert.equal(frames(4).probe, 0);
  window.__qaSkipRender = true;
  try { assert.deepEqual(frames(1), { scope: 0, probe: 0 }); }
  finally { window.__qaSkipRender = false; }
  assert.deepEqual(frames(1), { scope: 1, probe: 1 });
});

test('a new life or probe rate drops the pending delay and unzoomed views keep their cadence', () => {
  for (const reset of ['life', 'rate']) {
    const { game, frames, ctx, vm } = fixture(1);
    assert.equal(frames(4).probe, 0);
    if (reset === 'life') {
      game.player.alive = false;
      frames(1);
      game.player.alive = true;
    } else {
      vm.applyFeatures({ probe: 0 });
      vm.applyFeatures({ probe: 4 });
    }
    ctx.weapon.adsT = 0;
    assert.deepEqual(frames(3), { scope: 0, probe: 0 });
    assert.deepEqual(frames(1), { scope: 0, probe: 1 });
  }
});

test('half-rate glass redraws on a projection change and preserves cadence when stable', () => {
  for (const quality of [0, 1]) {
    const { frames, vm } = fixture(quality);
    frames(2);
    vm.viewCam.zoom = 0.6;
    vm.viewCam.updateProjectionMatrix();
    assert.equal(frames(1).scope, 1, 'stale scale after rotating into portrait');
    assert.equal(frames(3).scope, 2);
    vm.viewCam.zoom = 0.62;
    vm.viewCam.updateProjectionMatrix();
    assert.equal(frames(1).scope, 0, 'small variation should still use cached glass');
    frames(1);
    vm.viewCam.zoom = 1;
    vm.viewCam.updateProjectionMatrix();
    assert.equal(frames(1).scope, 1, 'stale scale on return to landscape');
  }
});

test('half-rate motion maps the current view back to the last drawn lens', () => {
  for (const quality of [0, 1]) {
    const { game, frames, vm } = fixture(quality);
    const history = vm.scopeLensMat.uniforms.historyFromCurrent.value;
    game.renderer.camera.rotation.set(0.2, -0.4, 0.1);
    frames(2);
    const previous = vm.scopeCam.clone();
    game.renderer.camera.rotateY(0.0005);
    vm.rig.root.rotateZ(0.015);
    vm.viewCam.zoom = 0.98;
    vm.viewCam.updateProjectionMatrix();
    assert.equal(frames(1).scope, 0, 'small movements should reuse the image');
    // Compare to a world point projected through both cameras, independent of the shader math.
    const point = new Vector3(0.3, -0.2, 0).unproject(vm.scopeCam).project(previous);
    const ray = new Vector3(0.3, -0.2, 1).applyMatrix3(history);
    assert.ok(ray.z > 0 && Math.hypot(ray.x / ray.z - point.x, ray.y / ray.z - point.y) < 1e-6);
    assert.equal(frames(1).scope, 1);
    assert.equal(history.elements[8], 0, 'fresh image still warped');
    game.renderer.camera.position.x += 0.2;
    assert.equal(frames(1).scope, 0);
    assert.equal(history.elements[8], 0, 'translation cannot be corrected with a rotation');
    frames(1);
    vm.rig.aim.lens = vm.rig.aim.lens.clone();
    assert.equal(frames(1).scope, 1, 'another lens inherited the previous image');
  }
});

test('half-rate lenses follow a turn while strafing and refresh beyond the image border', () => {
  for (const quality of [0, 1]) {
    const { game, frames, vm } = fixture(quality);
    const history = vm.scopeLensMat.uniforms.historyFromCurrent.value;
    frames(2);
    const previous = vm.scopeCam.clone();
    const camera = game.renderer.camera;
    camera.position.x += 0.04;
    camera.rotateY(0.06 / vm._scopeScale);
    assert.equal(frames(1).scope, 0, 'small turns still reuse the intermediate frame');
    const centre = new Vector3(0, 0, 1).applyMatrix3(history);
    const oldRay = new Vector3(0, 0, -1).applyQuaternion(vm.scopeCam.quaternion)
      .add(previous.position).project(previous);
    assert(Math.abs(centre.x / centre.z - oldRay.x) < 1e-6, 'turn stuck on the old centre');
    frames(1);
    camera.rotateY(0.25 / vm._scopeScale);
    assert.equal(frames(1).scope, 1, 'turn beyond safe reprojection must use a fresh image');
    assert.equal(history.elements[8], 0);
  }
});

test('switching quality redraws a resized lens before the first half-rate skip', () => {
  const { game, frames, vm } = fixture(0);
  assert.equal(frames(2).scope, 2);
  for (const pip of [384, 256, 384]) {
    game.renderer.features.pip = pip;
    assert.equal(frames(1).scope, 1, 'resizing discarded the previous image');
    assert.equal(vm.scopeRT.width, pip);
    assert.equal(frames(3).scope, 2, 'normal half-rate scheduling resumes');
  }
});

test('respawning restarts a partial light probe at the new camera position', () => {
  const { game, frames, vm } = fixture();
  const eye = game.renderer.camera.position;
  eye.set(-53, 1.6, 0);
  assert.equal(frames(2).probe, 1);
  assert.equal(vm.probeFace, 1);
  game.player.alive = false;
  frames(1);
  eye.set(55, 1.6, 0);
  game.player.alive = true;
  assert.equal(frames(2).probe, 1);
  assert.equal(vm.probeFace, 1, 'first post-respawn draw must be face zero');
  assert.ok(vm.probeCams.every(camera => camera.position.equals(eye)));
});

test('a pending light-probe readback cannot overwrite lighting in a new round', async () => {
  const { game, frames, vm } = fixture();
  const held = Promise.withResolvers();
  const drain = () => new Promise(resolve => setImmediate(resolve));
  game.renderer.renderer.readRenderTargetPixelsAsync = async (rt, x, y, w, h, pixels) => {
    await held.promise;
    pixels.fill(0x3c00); // 1.0 in the probe's half-float texture
  };
  assert.equal(frames(12).probe, 6);
  assert.equal(vm._probeBusy, true);
  game.started = false;
  frames(1);
  game.started = true;
  assert.equal(frames(2).probe, 0, 'preserve the cube while its pixels are being read');
  held.resolve();
  await drain();
  assert.equal(vm._probeBusy, false);
  assert.equal(vm.shTarget, null, 'old capture discarded');
  assert.equal(frames(12).probe, 6);
  await drain();
  assert.ok(vm.shTarget?.coefficients[0].x > 0, 'new round accepts a fresh capture');
});

test('glass only shows a live image after a real draw, including the first frame after simulation-only updates', () => {
  const { vm, frames, ctx, game } = fixture(1);
  const fade = vm.scopeLensMat.uniforms.fade;
  assert.equal(frames(1).scope, 1, 'prime the cache before suspending renders');
  window.__qaSkipRender = true;
  try {
    assert.equal(frames(3).scope, 0);
    assert.equal(fade.value, 0);
  } finally {
    window.__qaSkipRender = false;
  }
  vm._offFrame = game.renderer.renderer.info.render.frame;
  assert.equal(frames(1).scope, 1);
  assert.equal(fade.value, 1);
  ctx.weapon.adsT = 0;
  assert.equal(frames(1).scope, 0);
  assert.equal(fade.value, 0, 'resting lens showed an old image');
  ctx.weapon.adsT = 1;
  game.renderer.features.pip = 0;
  assert.equal(frames(1).scope, 0);
  assert.equal(fade.value, 0);
  game.renderer.features.pip = 384;
  assert.equal(frames(1).scope, 1);
  assert.equal(fade.value, 1);
  vm.rig.aim = { overlay: true };
  assert.equal(frames(1).scope, 0);
  assert.equal(fade.value, 0);
});

test('the foreground light budget follows live preset changes', () => {
  const { game, vm } = fixture(0);
  for (const quality of [3, 0, 1, 2]) {
    game.settings.quality = quality;
    vm.applyFeatures({ vmShadow: 0, probe: 0 });
    assert.equal(vm.lightQ, quality);
  }
});

test('one probe read covers six scissored faces in camera order', async () => {
  const { game, frames, vm } = fixture();
  const r = game.renderer.renderer, rt = vm.probeRT, size = rt.width;
  const render = r.render, tiles = [];
  r.render = (scene, camera) => {
    if (vm.probeCams.includes(camera)) {
      assert.equal(rt.scissorTest, true);
      assert.deepEqual(rt.scissor.toArray(), rt.viewport.toArray());
      tiles.push([vm.probeCams.indexOf(camera), ...rt.viewport.toArray()]);
    }
    render(scene, camera);
  };
  let reads = 0;
  r.readRenderTargetPixelsAsync = async (target, x, y, w, h, data) => {
    assert.equal(target, rt);
    assert.deepEqual([x, y, w, h, data.length], [0, 0, size, size * 6, size * size * 24]);
    reads++;
    // Red on +X, green on +Y and blue on +Z. Negative faces stay dark.
    for (let axis = 0; axis < 3; axis++) {
      const start = axis * 2 * size * size * 4;
      for (let i = 0; i < size * size; i++) data[start + 4 * i + axis] = 0x3c00;
    }
  };
  assert.equal(frames(12).probe, 6);
  assert.deepEqual(tiles, vm.probeCams.map((_, i) => [i, 0, i * size, size, size]));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 1);
  const c = vm.shTarget.coefficients;
  for (const [i, axis] of [3, 1, 2].entries()) {
    assert.ok(c[axis].getComponent(i) > 0.7);
    for (let j = 0; j < 3; j++) if (i !== j) assert.ok(Math.abs(c[axis].getComponent(j)) < 1e-6);
  }
});

test('the scope skips only empty draws after per-camera culling', () => {
  const { game, vm, frames } = fixture();
  const r = game.renderer.renderer, calls = [];
  const batch = new BatchedMesh(1, 24, 36, new MeshBasicMaterial());
  const id = batch.addInstance(batch.addGeometry(new BoxGeometry()));
  const instances = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1);
  const particles = new Mesh(new InstancedBufferGeometry()), points = new Points();
  const direct = r.renderBufferDirect = function (camera, scene, geometry, material, object) {
    assert.equal(this, r);
    calls.push(object.id);
  };
  r.render = (scene, camera) => {
    if (camera !== vm.scopeCam) return;
    const submit = (o, cam = camera) => {
      o.onBeforeRender(r, scene, cam, o.geometry, o.material, null);
      r.renderBufferDirect(cam, scene, o.geometry, o.material, o, null);
    };
    batch.setMatrixAt(id, new Matrix4().makeTranslation(10, 0, -5));
    instances.count = particles.geometry.instanceCount = 0;
    submit(batch); submit(instances); submit(particles); submit(points);
    submit(instances, game.renderer.camera); // nested camera
    r.setRenderTarget(null);
    submit(particles); // nested target
    r.setRenderTarget(vm.scopeRT);
    batch.setMatrixAt(id, new Matrix4().makeTranslation(0, 0, -5));
    instances.count = particles.geometry.instanceCount = 1;
    submit(batch); submit(instances); submit(particles);
  };
  frames(1);
  assert.deepEqual(calls, [points, instances, particles, batch, instances, particles].map(o => o.id));
  assert.equal(r.renderBufferDirect, direct);
});

test('a failed lens draw restores shadows and invalidates stale pixels', () => {
  const { game, frames, vm } = fixture(1);
  const r = game.renderer.renderer, render = r.render;
  frames(1);
  r.shadowMap.autoUpdate = true;
  const direct = r.renderBufferDirect = () => { throw new Error('interrupted pass'); };
  r.render = (scene, camera) => r.renderBufferDirect(camera, scene, {}, {}, {}, null);
  assert.throws(() => frames(1), /interrupted pass/);
  assert.equal(r.renderBufferDirect, direct);
  assert.equal(r.shadowMap.autoUpdate, true);
  assert.equal(r.getRenderTarget(), null);
  assert.equal(vm._scopeFresh, false);
  r.render = render;
  assert.equal(frames(1).scope, 1);
});

test('two consecutive rejected probe reads stop captures until a new life or rate', async t => {
  const { game, frames, vm } = fixture();
  const warn = t.mock.method(console, 'warn', () => {});
  let fail;
  game.renderer.renderer.readRenderTargetPixelsAsync = async (rt, x, y, w, h, pixels) => {
    if (fail) return Promise.reject(); // Three's WAIT_FAILED has no error object.
    pixels.fill(0x3c00);
  };
  async function capture(reject) {
    fail = reject;
    vm.probeTimer = 0;
    assert.equal(frames(6 * vm.probeEvery).probe, 6);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(vm._probeBusy, false);
  }
  await capture(true);
  await capture(false); // An intervening success clears the first error.
  const previous = vm.shTarget;
  assert.ok(previous);
  await capture(true);
  assert.equal(vm.shTarget, previous);
  await capture(true);
  assert.equal(vm.shTarget, null);
  assert.equal(frames(120).probe, 0);
  assert.equal(vm.vmProbe.intensity, 0);
  assert.ok(vm.vmHemi.intensity > 0);
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments.join(' '), /probe disabled/i);
  game.player.alive = false;
  frames(1);
  game.player.alive = true;
  await capture(true);
  await capture(true);
  assert.equal(frames(120).probe, 0);
  vm.applyFeatures({ probe: 4, vmShadow: 512 });
  await capture(false);
  assert.ok(vm.shTarget);
});

test('a delayed, paused, hidden or obsolete probe read cannot trip the failure limit', async t => {
  const { game, frames, vm } = fixture();
  const previous = globalThis.document;
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
  globalThis.document = { hidden: false };
  const held = Promise.withResolvers();
  game.renderer.renderer.readRenderTargetPixelsAsync = () => held.promise;
  assert.equal(frames(12).probe, 6);
  assert.equal(frames(120).probe, 0);
  assert.equal(vm._probeBusy, true);
  game.started = false;
  frames(1);
  game.started = true;
  held.reject();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm._probeErr, 0);
  for (const [owner, key] of [[document, 'hidden'], [game, 'paused']]) {
    vm.probeTimer = 0;
    assert.equal(frames(12).probe, 6);
    owner[key] = true;
    await new Promise(resolve => setImmediate(resolve));
    owner[key] = false;
    assert.equal(vm._probeErr, 0);
  }
  vm.probeTimer = 0;
  assert.equal(frames(12).probe, 6);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm._probeErr, 1);
});

test('a stationary eye reuses the world probe while a turn rotates its lighting', async () => {
  const { game, frames, vm } = fixture();
  const camera = game.renderer.camera;
  let reads = 0;
  game.renderer.renderer.readRenderTargetPixelsAsync = async (target, x, y, w, h, data) => {
    reads++;
    data.fill(0x3c00, 0, w * w * 4); // +X face is white.
  };
  assert.equal(frames(12).probe, 6);
  await new Promise(resolve => setImmediate(resolve));
  frames(1);
  const world = vm.shTarget.coefficients[3].clone();
  assert(world.x > 0.7);
  // The probe's hemisphere light points at the lit +X face.
  const axis = () => vm.vmProbe.position.clone().normalize();
  assert(axis().x > 0.99);
  assert(vm.vmProbe.color.r > vm.vmProbe.groundColor.r);
  camera.rotateY(Math.PI);
  camera.position.y += 0.03;
  assert.equal(frames(100).probe, 0, 'a turn or idle bob caused a fresh capture');
  assert(axis().x < -0.99, 'the turn rotates the probe lighting');
  assert.equal(reads, 1);
  assert.equal(frames(32).probe, 6, 'local scene lights should eventually refresh');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 2);
});

test('movement, an indoor threshold or crossing a shadow ends probe reuse at the normal cadence', async () => {
  for (const quality of [1, 2]) {
    const { game, frames, vm } = fixture(quality);
    game.renderer.renderer.readRenderTargetPixelsAsync = async (target, x, y, w, h, pixels) => pixels.fill(0x3c00);
    const cadence = vm.probeEvery;
    const duration = 6 * cadence;
    // The retained zoom shifts the first Medium face by one frame.
    assert.equal(frames(duration + (quality === 1 ? 1 : 0)).probe, 6);
    for (const change of [
      () => { game.renderer.camera.position.z += 0.2; },
      () => { game.level.isIndoors = () => true; },
      () => { game.physics.raycast = () => ({ distance: 2 }); },
    ]) {
      await new Promise(resolve => setImmediate(resolve));
      const delay = vm.probeInterval * 60;
      assert.equal(frames(delay - 1).probe, 0);
      change();
      assert.equal(frames(duration + 8).probe, 6, 'missed refresh at quality ' + quality);
      assert(vm.probeCams.every(c => c.position.equals(game.renderer.camera.position)));
    }
  }
});

test('a pulse in a middle face refreshes promptly and a clean sweep can rest again', async () => {
  const { game, vm, frames } = fixture();
  const slot = { src: { userData: { transient: true } }, light: { intensity: 0 } };
  game.lightPool = { slots: [slot] };
  game.renderer.renderer.readRenderTargetPixelsAsync = async (rt, x, y, w, h, data) => data.fill(0x3c00);
  assert.equal(frames(4).probe, 2);
  slot.light.intensity = 1;
  assert.equal(frames(2).probe, 1);
  slot.light.intensity = 0;
  assert.equal(frames(6).probe, 3);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(frames(30).probe, 6);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(frames(65).probe, 0);
  assert(vm.shTarget);
});

test('the zoom image uses stable screen buckets and skips invisible transition frames', () => {
  const { game, vm, frames, ctx } = fixture(1);
  const r = game.renderer;
  r.outputSize = { w: 478, h: 269 };
  let resizes = 0;
  vm.scopeRT.addEventListener('dispose', () => resizes++);
  ctx.weapon.adsT = 0.16;
  assert.equal(frames(3).scope, 0);
  assert.equal(resizes, 0);
  ctx.weapon.adsT = 0.17;
  assert.equal(frames(1).scope, 1);
  assert.equal(vm.scopeRT.width, 160);
  assert.ok(vm.scopeLensMat.uniforms.fade.value > 0);
  for (const t of [0.4, 0.7, 1, 0.5, 0.1, 0.5, 1]) {
    r.internalSize = { w: Math.round(478 * t), h: Math.round(269 * t) };
    ctx.weapon.adsT = t;
    frames(1);
  }
  assert.equal(resizes, 1);
  game.settings.viewmodelFov = 40;
  assert.equal(frames(1).scope, 1);
  assert.equal(vm.scopeRT.width, 224);
  r.outputSize.h = 1080;
  assert.equal(frames(1).scope, 1);
  assert.equal(vm.scopeRT.width, 384);
  r.outputSize.h = 120;
  assert.equal(frames(1).scope, 1);
  assert.equal(vm.scopeRT.width, 128);
  r.features.pip = 0;
  assert.equal(frames(2).scope, 0);
});

// A magnified optic held at hip: real glass 30 cm ahead, facing the eye.
function hipFixture(quality = 2) {
  const f = fixture(quality);
  const { vm, game } = f;
  const lens = new Mesh(new CircleGeometry(0.02, 8));
  lens.position.z = -0.3;
  Object.assign(vm.scopeLensMat.uniforms, {
    pupil: { value: new Vector4() }, crop: { value: new Vector2(1, 0) }, collimation: { value: new Vector3() },
  });
  vm.rig.aim = { lens, eyeRelief: 6 };
  vm.rig.stats = { zoomLevel: 3.5, scope: true };
  vm.rigs = new Map([['scoped', vm.rig]]);
  game.renderer.outputSize = { w: 1280, h: 720 };
  f.ctx.weapon.adsT = 0;
  return { ...f, lens };
}

test('an unaimed scope shows a dim exit-pupil image from a smaller, slower draw', () => {
  for (const [quality, every] of [[2, 2], [1, 4]]) {
    const { vm, frames, ctx } = hipFixture(quality);
    const u = vm.scopeLensMat.uniforms, rt = vm.scopeRT;
    const n = 4 * every;
    assert.equal(frames(n).scope, 1 + n / every, 'first image, then every ' + every + ' frames');
    assert.equal(rt.viewport.z, 128, 'about one texel per lens pixel');
    assert.equal(rt.scissorTest, true);
    assert.equal(u.crop.value.x, 128 / rt.width);
    assert.equal(u.fade.value, 0, 'the aimed picture stays hidden');
    const [x, y, radius, light] = u.pupil.value.toArray();
    assert(light > 0 && light < 1 && radius > 0 && radius < 1, 'dimmed lit disc');
    assert(Math.hypot(x, y) < 1e-9, 'an eye on the axis centres the disc');
    // Aiming takes the whole target at once and keeps the existing image.
    ctx.weapon.adsT = 1;
    assert.equal(frames(1).scope, 1);
    assert.equal(rt.viewport.z, rt.width);
    assert.equal(rt.scissorTest, false);
    assert.equal(u.crop.value.x, 1);
    assert.equal(u.fade.value, 1);
    assert.equal(u.pupil.value.w, 0, 'no exit-pupil mask once aimed');
  }
});

test('an eye off the axis moves the lit disc away from it', () => {
  const { vm, frames, game } = hipFixture();
  game.renderer.camera.position.y = 0; // the eye is the view camera
  vm.viewCam.position.set(0.03, 0.02, 0);
  vm.viewCam.updateMatrixWorld();
  frames(1);
  const c = vm.scopeLensMat.uniforms.collimation.value, p = vm.scopeLensMat.uniforms.pupil.value;
  assert(c.x > 1 && c.y > 0.5, 'eye above and right of the axis');
  assert(p.x < 0 && p.y < 0, 'disc shifted down and left');
  assert(Math.hypot(p.x, p.y) + 0.9 * p.z <= 1 + 1e-9, 'disc kept on the glass');
});

test('hip glass skips its draw off screen, turned away, tiny, disabled or unmagnified', () => {
  const cases = {
    'off screen': ({ lens }) => lens.position.set(2, 0, -0.3),
    'turned away': ({ lens }) => lens.rotation.set(0, Math.PI, 0),
    tiny: ({ lens }) => lens.position.set(0, 0, -20),
    disabled: ({ game }) => { game.renderer.features.pipHip = 0; },
    'no PiP': ({ game }) => { game.renderer.features.pip = 0; },
    unmagnified: ({ vm }) => { vm.rig.stats.scope = false; },
  };
  for (const [label, edit] of Object.entries(cases)) {
    const f = hipFixture();
    edit(f);
    assert.equal(f.frames(4).scope, 0, label);
    assert.equal(f.vm.scopeLensMat.uniforms.pupil.value.w, 0, label);
  }
});

test('a scoped loadout allocates its zoom target before the first hip draw', () => {
  const { vm, frames, game } = hipFixture();
  const r = game.renderer.renderer, inits = [];
  let resizes = 0;
  vm.scopeRT.addEventListener('dispose', () => resizes++);
  Object.assign(r, { getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, initRenderTarget: rt => inits.push(rt) });
  assert.equal(vm.prepareScope(), true);
  assert.deepEqual(inits, [vm.scopeRT]);
  assert.equal(vm.scopeRT.width, vm.scopeSize());
  assert.equal(r.getRenderTarget(), null);
  resizes = 0;
  assert.equal(frames(2).scope, 2);
  assert.equal(resizes, 0, 'first draws reallocated the target');
  vm.rigs = new Map();
  assert.equal(vm.prepareScope(), false, 'nothing to prepare without magnified glass');
});

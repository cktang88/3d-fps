import assert from 'node:assert/strict';
import test from 'node:test';
import { Shutter } from '../../src/render/Sensor.js';
import * as T from 'three';
import { N8AOPostPass } from 'n8ao';
import { RenderPass } from 'postprocessing';

globalThis.window = {};
const { Renderer, GradeEffect, WorldAOPass } = await import('../../src/render/Renderer.js');

// Real postprocessing passes, with Three r186's transform update at each draw.
function fixture(Pass = WorldAOPass) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(), group = new T.Group();
  const mesh = (transparent, depthWrite) => new T.Mesh(undefined, new T.MeshBasicMaterial({ transparent, depthWrite }));
  const objects = [mesh(false, true), mesh(true, false), mesh(true, true), mesh(true, false)];
  objects[3].visible = false;
  group.add(...objects);
  scene.add(group, camera);
  const color = new T.Color(0x123456), background = scene.background = new T.Color(0x778899);
  const world = new RenderPass(scene, camera), ao = new Pass(scene, camera, 8, 8);
  const input = new T.WebGLRenderTarget(8, 8), output = input.clone();
  ao.setDepthTexture(new T.DepthTexture(8, 8));
  const passes = [world, ao], draws = [];
  let updates = 0, binding = [null, 0, 0], alpha = 0.42;
  const renderer = {
    xr: { enabled: true }, info: { render: {} }, capabilities: {}, shadowMap: {}, extensions: { has: () => true },
    autoClearColor: true, autoClearDepth: true, clear() {}, setRenderTarget(target, face = 0, mip = 0) { binding = [target, face, mip]; },
    getRenderTarget: () => binding[0], getActiveCubeFace: () => binding[1], getActiveMipmapLevel: () => binding[2],
    getClearColor(c) { return c.copy(color); }, getClearAlpha: () => alpha, setClearColor(c, a) { color.set(c); alpha = a; },
    render(root, eye) {
      if (root.matrixWorldAutoUpdate) root.updateMatrixWorld();
      if (!eye.parent && eye.matrixWorldAutoUpdate) eye.updateMatrixWorld();
      if (root !== scene) return;
      if (root.matrixWorldAutoUpdate) updates++;
      draws.push(objects.map(o => [o.visible, ...o.matrixWorld.elements]));
      if (renderer.fail === draws.length) throw Error('failed draw');
    },
  };
  const engine = Object.assign(Object.create(Renderer.prototype), {
    scene, camera, renderer, worldPass: world, aoPass: ao, damagePulse: 0, ads: 0,
    composer: { passes, render() { for (const p of passes) if (p.enabled) p.render(renderer, input, output); } },
    chroma: { offset: new T.Vector2() }, vignette: {}, grade: new GradeEffect(),
    lens: { shutter: new Shutter() },
    viewPass: { enabled: true, screen: {} }, fsrPass: {}, gpuTimer: { endFrame() {} }, _updateSun() {},
  });
  const draw = () => engine.render(0, 0, false);
  return { engine, scene, ao, group, camera, renderer, objects, passes, draws, color, background, draw, updates: () => updates };
}

test('two N8AO visibility masks share only the preceding world transform update', () => {
  const ref = fixture(N8AOPostPass), fast = fixture();
  for (const f of [ref, fast]) {
    f.draw();
    f.group.rotation.y = 0.6;
    f.objects[1].position.set(2, 1, -1);
    f.objects[2].visible = false;
    f.camera.rotation.x = 0.1;
    f.draw();
    assert.deepEqual(f.draws.slice(0, 3).map(d => d.map(o => o[0])), [
      [true, true, true, false], [false, true, false, false], [false, false, true, false],
    ]);
    assert.equal(f.scene.background, f.background);
    assert.equal(f.color.getHex(), 0x123456);
    assert.ok(f.renderer.autoClearDepth && f.scene.matrixWorldAutoUpdate);
    assert.deepEqual(f.objects.map(o => o.visible), [true, true, false, false]);
  }
  assert.deepEqual(fast.draws, ref.draws);
  assert.equal(ref.updates(), 6);
  assert.equal(fast.updates(), 2);
});

test('standalone, reordered, disabled and failed AO draws never leave updates off', () => {
  const f = fixture();
  f.draw();
  f.ao.renderTransparency(f.renderer);
  assert.equal(f.updates(), 3);
  f.passes.splice(1, 0, { enabled: true, render() { f.group.position.y = 2; } });
  f.draw();
  assert.equal(f.updates(), 6);
  assert.equal(f.draws.at(-1)[1][14], 2);
  f.ao.enabled = false;
  f.draw();
  assert.equal(f.updates(), 7);
  const manual = fixture();
  manual.scene.matrixWorldAutoUpdate = false;
  manual.draw();
  assert.equal(manual.scene.matrixWorldAutoUpdate, false);
  for (const fail of [1, 2, 3]) {
    const broken = fixture();
    broken.renderer.fail = fail;
    const before = broken.objects.map(o => o.visible);
    assert.throws(broken.draw, /failed draw/);
    assert.ok(broken.scene.matrixWorldAutoUpdate);
    assert.equal(broken.ao.reuseWorld, false);
    assert.deepEqual(broken.objects.map(o => o.visible), before);
    assert.equal(broken.scene.background, broken.background);
    assert.ok(broken.renderer.autoClearDepth && broken.renderer.xr.enabled);
    assert.equal(broken.color.getHex(), 0x123456);
    assert.equal(broken.renderer.getClearAlpha(), 0.42);
    if (fail > 1) assert.ok(broken.ao._nodes.every(o => !o));
    broken.renderer.fail = 0;
    broken.draw();
    assert.deepEqual(broken.draws.slice(-3).map(d => d.map(o => o[0])), [
      [true, true, true, false], [false, true, false, false], [false, false, true, false],
    ]);
  }
});

test('AO masks match the dependency for material arrays, overrides and reversed depth', () => {
  const original = fixture(N8AOPostPass), candidate = fixture();
  for (const f of [original, candidate]) {
    for (let flags = 0; flags < 64; flags++) {
      const m = new T.MeshBasicMaterial({ transparent: !!(flags & 1), depthWrite: !!(flags & 2) });
      const mesh = new T.Mesh(undefined, flags & 4 ? [m] : m);
      mesh.userData.treatAsOpaque = !!(flags & 8);
      mesh.userData.cannotReceiveAO = !!(flags & 16);
      mesh.visible = !(flags & 32);
      f.objects.push(mesh);
      f.group.add(mesh);
    }
    f.renderer.capabilities.reversedDepthBuffer = true;
    f.draw();
    const u = f.ao.depthCopyPass.material.uniforms;
    assert.equal(u.reverseDepthBuffer.value, true);
    assert.equal(u.depthTexture.value, f.ao.depthTexture);
  }
  assert.deepEqual(candidate.draws, original.draws);
});

test('half-resolution AO uses both color attachments without a separate depth buffer', () => {
  const { ao, draw } = fixture();
  const check = target => {
    draw();
    assert.equal(ao.depthDownsampleTarget, target);
    assert.equal(target.depthBuffer, false);
    assert.equal(target.depthTexture, null);
    const m = ao.depthDownsampleQuad.material;
    assert.equal(m.depthTest, false);
    assert.equal(m.depthWrite, false);
    assert.equal(m.uniforms.sceneDepth.value, ao.depthTexture);
    const [depth, normal] = target.textures;
    assert.equal(depth.format, T.RedFormat);
    assert.equal(depth.type, T.FloatType);
    assert.equal(normal.format, T.RGBAFormat);
    assert.equal(normal.type, T.HalfFloatType);
    // three r188's setupRenderTarget reads target.texture.mipmaps without a guard.
    assert.equal(target.texture, depth);
    assert(Array.isArray(target.texture.mipmaps));
    assert.equal(ao.effectShaderQuad.material.uniforms.sceneDepth.value, depth);
    assert.equal(ao.effectShaderQuad.material.uniforms.sceneNormal.value, normal);
    assert.equal(ao.poissonBlurQuad.material.uniforms.sceneDepth.value, depth);
    assert.equal(ao.effectCompositerQuad.material.uniforms.downsampledDepth.value, depth);
  };
  ao.configuration.halfRes = true;
  const first = ao.depthDownsampleTarget;
  check(first);
  ao.setSize(15, 9);
  check(first);
  assert.deepEqual([first.width, first.height], [7, 4]);
  ao.configuration.halfRes = false;
  draw();
  assert.equal(ao.depthDownsampleTarget, null);
  assert.equal(ao.effectShaderQuad.material.uniforms.sceneDepth.value, ao.depthTexture);
  ao.configuration.halfRes = true;
  assert.notEqual(ao.depthDownsampleTarget, first);
  check(ao.depthDownsampleTarget);
});

test('AO composites from its write target without binding the accumulation target', () => {
  // N8AO 2.1 skips the accumulation copy unless `accumulate` is on (the game
  // leaves it off), so that full-size target is never allocated on the GPU.
  const { ao, draw, renderer } = fixture();
  assert.equal(ao.configuration.accumulate, false);
  const bound = [], set = renderer.setRenderTarget;
  renderer.setRenderTarget = (target, ...rest) => { bound.push(target); return set(target, ...rest); };
  for (const half of [true, false, true]) {
    ao.configuration.halfRes = half;
    const m = ao.effectCompositerQuad.material;
    assert.equal(m.fragmentShader.includes('#define HALFRES'), half);
    // 2.1 clamps its own half-resolution window to valid texels.
    if (half) assert.match(m.fragmentShader, /ivec2 p = clamp\(base \+ ivec2\(x, y\), ivec2\(0\), halfSize - 1\)/);
    assert.match(m.fragmentShader, /texel\.r = clamp\(texel\.r, 0\.0, 1\.0\)/);
    draw();
    draw();
    assert.equal(m.uniforms.tDiffuse.value, ao.writeTargetInternal.texture);
    assert.equal(ao.readTargetInternal.texture.format, T.RGBAFormat);
    assert.equal(ao.writeTargetInternal.texture.format, T.RGBAFormat);
  }
  assert(bound.length > 0);
  assert(!bound.includes(ao.accumulationRenderTarget), 'the accumulation target was bound');
});

test('a failed AO depth copy restores the incoming render target, cube face and mip', () => {
  const { ao, renderer, objects } = fixture();
  const input = new T.WebGLRenderTarget(8, 8);
  renderer.setRenderTarget(input, 2, 3);
  ao.configuration.transparencyAware = true;
  ao.depthCopyPass.render = () => { throw Error('depth copy'); };
  assert.throws(() => ao.render(renderer, input, input.clone()), /depth copy/);
  assert.equal(renderer.getRenderTarget(), input);
  assert.equal(renderer.getActiveCubeFace(), 2);
  assert.equal(renderer.getActiveMipmapLevel(), 3);
  assert.deepEqual(objects.map(o => o.visible), [true, true, true, false]);
});

test('world batches warm once and skip only empty draws on the primary target', () => {
  const { engine, scene, camera, renderer, draw } = fixture();
  const input = engine.composer.inputBuffer = new T.WebGLRenderTarget(8, 8);
  const calls = [];
  const direct = renderer.renderBufferDirect = function (eye, root, geo, mat, obj, group) {
    assert.equal(this, renderer);
    calls.push(group);
  };
  const batch = { isBatchedMesh: true, _multiDrawCount: 0 };
  engine.composer.render = () => {
    renderer.setRenderTarget(input);
    renderer.renderBufferDirect(camera, scene, {}, null, batch, 'empty');
    renderer.renderBufferDirect(camera, {}, {}, null, batch, 'other scene');
    renderer.renderBufferDirect({}, scene, {}, null, batch, 'shadow');
    renderer.setRenderTarget(null);
    renderer.renderBufferDirect(camera, scene, {}, null, batch, 'other target');
    renderer.setRenderTarget(input);
    batch._multiDrawCount = 1;
    renderer.renderBufferDirect(camera, scene, {}, null, batch, 'revived');
    batch._multiDrawCount = 0;
    renderer.info.render.calls = 1;
  };
  draw();
  assert.deepEqual(calls.splice(0), ['empty', 'other scene', 'shadow', 'other target', 'revived']);
  draw();
  assert.deepEqual(calls, ['other scene', 'shadow', 'other target', 'revived']);
  assert.equal(renderer.renderBufferDirect, direct);
  const render = engine.composer.render;
  engine.composer.render = () => { throw Error('interrupted'); };
  assert.throws(draw, /interrupted/);
  assert.equal(renderer.renderBufferDirect, direct);
  engine._batchesReady = false; // settings change followed by an interrupted preparation
  assert.throws(draw, /interrupted/);
  assert.equal(engine._batchesReady, false);
  engine.composer.render = render;
  calls.length = 0;
  draw();
  assert.equal(calls[0], 'empty');
});

test('empty forward-depth AO mask clears once, preserves array materials and resumes writers', () => {
  const { renderer, ao, objects, draws, draw } = fixture();
  renderer.capabilities.precision = 'highp';
  ao.setDepthTexture(new T.DepthTexture(8, 8, T.FloatType));
  ao.configuration.transparencyAware = true;
  // The cleared target relies on the pinned N8AO depth bias and equality check.
  assert.match(ao.depthCopyPass.material.fragmentShader, /d\s*\+=\s*0\.00001/);
  assert.match(ao.effectCompositerQuad.material.fragmentShader, /trueDepthSample\s*==\s*depthSample/);
  const copies = [], clears = [];
  ao.depthCopyPass.render = () => copies.push(renderer.getRenderTarget());
  renderer.clear = (...flags) => {
    if (renderer.getRenderTarget() === ao.transparencyRenderTargetDWTrue) {
      clears.push(flags);
      assert.equal(renderer.getClearAlpha(), 0);
    }
  };
  const check = skip => {
    draw();
    assert.deepEqual(clears.splice(0), [[true, true, true]]);
    assert.equal(copies.shift(), ao.transparencyRenderTargetDWFalse);
    if (!skip) assert.equal(copies.shift(), ao.transparencyRenderTargetDWTrue);
    assert.equal(copies.length, 0);
    assert.equal(draws.splice(0).length, skip ? 2 : 3);
    assert.equal(renderer.getClearAlpha(), 0.42);
  };
  check(false);
  objects[2].visible = false;
  check(true);
  check(true);
  const material = objects[0].material;
  objects[0].material = [material];
  check(false);
  objects[0].material = material;
  check(true);
  objects[2].visible = true;
  check(false);
  objects[2].visible = false;
  renderer.capabilities.precision = 'mediump';
  check(false);
  renderer.capabilities.precision = 'highp';
  renderer.capabilities.reversedDepthBuffer = true;
  check(false);
});

test('AO writes matching HDR output directly, restores failed draws and falls back on alias', () => {
  const { renderer, ao } = fixture();
  const input = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType }), output = input.clone();
  const copy = ao.copyQuad, stage = ao.outputTargetInternal, mat = ao.effectCompositerQuad.material;
  const depthTest = mat.depthTest, draws = [];
  assert.match(copy.material.fragmentShader, /gl_FragColor\s*=\s*texture2D\(tDiffuse, vUv\)/);
  assert.equal(copy.material.depthWrite, false);
  assert.equal(mat.depthWrite, false);
  ao.reuseWorld = true;
  const draw = copy.render = () => draws.push(['copy', renderer.getRenderTarget()]);
  const inspect = ao.effectCompositerQuad.render = () => draws.push([mat.depthTest, renderer.getRenderTarget()]);
  ao.render(renderer, input, output);
  assert.deepEqual(draws.splice(0), [[copy.material.depthTest, output]]);
  assert.equal(copy.material.uniforms.tDiffuse.value, null);
  const saved = renderer.getRenderTarget();
  ao.effectCompositerQuad.render = () => { throw Error('failed composition'); };
  assert.throws(() => ao.render(renderer, input, output), /failed composition/);
  assert.equal(ao.outputTargetInternal, stage);
  assert.equal(renderer.getRenderTarget(), saved);
  assert.equal(copy.render, draw);
  assert.equal(mat.depthTest, depthTest);
  ao.effectCompositerQuad.render = inspect;
  output.depthTexture = ao.depthTexture;
  ao.render(renderer, input, output);
  assert.deepEqual(draws.splice(0), [[depthTest, stage], ['copy', output]]);
  output.depthTexture = null;
  output.viewport.z = 7;
  ao.render(renderer, input, output);
  assert.deepEqual(draws.splice(0), [[depthTest, stage], ['copy', output]]);
  output.viewport.copy(stage.viewport);
  ao.render(renderer, input, output);
  assert.deepEqual(draws.splice(0), [[copy.material.depthTest, output]]);
  assert.equal(copy.material.uniforms.tDiffuse.value, stage.texture);
});

test('an empty mask binds one texel until a writer needs both full-size attachments', () => {
  const { renderer, ao, objects, draw } = fixture();
  renderer.capabilities.precision = 'highp';
  ao.setDepthTexture(new T.DepthTexture(8, 8, T.FloatType));
  ao.configuration.transparencyAware = true;
  const mask = ao.transparencyRenderTargetDWTrue;
  const bound = [], bind = renderer.setRenderTarget;
  renderer.setRenderTarget = (target, ...args) => {
    if (target === mask) bound.push([target.width, target.height]);
    bind(target, ...args);
  };
  objects[2].visible = false;
  draw();
  ao.setSize(15, 9);
  draw();
  objects[2].visible = true;
  draw();
  objects[2].visible = false;
  draw();
  ao.setSize(10, 8);
  draw();
  assert.deepEqual(bound, [[1, 1], [1, 1], [15, 9], [15, 9], [10, 8]]);
});

test('AO drops only its private targets once and recomputes the first restored frame', () => {
  const { ao, renderer } = fixture();
  ao.configuration.transparencyAware = true;
  ao.configuration.halfRes = true;
  ao.configuration.accumulate = true;
  const input = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType }), output = input.clone();
  const targets = [ao.readTargetInternal, ao.writeTargetInternal, ao.accumulationRenderTarget, ao.depthDownsampleTarget,
    ao.transparencyRenderTargetDWFalse, ao.transparencyRenderTargetDWTrue, ao.outputTargetInternal];
  const released = [];
  for (const rt of [...targets, input, output, ao.depthTexture]) rt.addEventListener('dispose', () => released.push(rt));
  ao.releaseTargets();
  ao.reuseWorld = true;
  ao.render(renderer, input, output);
  ao.render(renderer, input, output);
  assert.ok(ao.frame > 0);
  // N8AO 2.1 builds its depth-mip atlas on the first draw.
  const atlas = ao.depthMipAtlas.target;
  assert.ok(atlas);
  targets.push(atlas);
  atlas.addEventListener('dispose', () => released.push(atlas));
  ao.releaseTargets();
  assert.equal(released.length, 0, 'skip release while the output can be borrowed');
  ao.reuseWorld = false;
  ao.releaseTargets();
  ao.releaseTargets();
  assert.equal(released.length, targets.length);
  assert.ok(targets.every(rt => released.includes(rt)));
  ao.render(renderer, input, output);
  assert.equal(ao.frame, 0);
  assert.equal(ao.needsFrame, false);
  ao.releaseTargets();
  assert.equal(released.length, 2 * targets.length);
});

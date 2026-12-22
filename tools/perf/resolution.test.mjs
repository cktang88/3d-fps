// node --test tools/perf/resolution.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { Shutter } from '../../src/render/Sensor.js';
import { BlendFunction, MipmapBlurPass } from 'postprocessing';
import { DepthTexture, DirectionalLight, PerspectiveCamera, Scene, Vector2, Vector3, WebGLRenderTarget } from 'three';

registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
globalThis.window = {};
globalThis.document = { hidden: false };
const { Renderer, GradeEffect, SharpenEffect, WorldAOPass, LiveBloom } = await import('../../src/render/Renderer.js');
const { FsrPass } = await import('../../src/render/Fsr.js');
const { runBenchmark } = await import('../../src/render/Benchmark.js');
const { GpuTimer } = await import('../../src/render/GpuTimer.js');
const { Menu } = await import('../../src/ui/Menu.js');
const { AdaptiveQuality } = await import('../../src/render/Adaptive.js');

// Exercise the production settings, routing, FSR and render targets without a GPU.
function fixture(settings = {}, width = 1000, height = 600) {
  Object.assign(globalThis, { innerWidth: width, innerHeight: height, devicePixelRatio: 1.5 });
  const size = new Vector2(300, 150), writes = [], internal = [];
  let ratio = 1;
  const renderer = {
    shadowMap: {}, capabilities: { maxTextureSize: 8192 },
    getSize: v => v.copy(size), getPixelRatio: () => ratio,
    getDrawingBufferSize: v => v.copy(size).multiplyScalar(ratio).floor(),
    setDrawingBufferSize(w, h, p) { writes.push([w, h, p]); ratio = p; size.set(w, h); this.setViewport(0, 0, w, h); this.setScissor(0, 0, w, h); },
    setPixelRatio(p) { this.setDrawingBufferSize(size.x, size.y, p); },
    setSize(w, h) { this.setDrawingBufferSize(w, h, ratio); },
    // Like three r188: CSS pixels, rounded to device pixels for the canvas.
    viewport: new Vector2(), scissor: new Vector2(),
    setViewport(x, y, w, h) { this.viewport.set(w, h); },
    setScissor(x, y, w, h) { this.scissor.set(w, h); },
    screenViewport() { return this.viewport.clone().multiplyScalar(ratio).round(); },
  };
  const target = () => new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1) });
  const pass = () => ({ setSize() {}, getDepthTexture() { return this.depth; }, setDepthTexture(t) { this.depth = t; } });
  const worldPass = { enabled: true, setSize: (w, h) => internal.push([w, h]) };
  const hdrPass = { ...pass(), enabled: true, needsSwap: true };
  const fsrPass = new FsrPass(), viewPass = pass(), aaPass = pass(), sharpenPass = pass();
  const effect = () => ({ blendMode: { opacity: {} } });
  const engine = Object.assign(Object.create(Renderer.prototype), {
    settings: { quality: 2, upscaling: 'quality', ...settings }, renderer, dynScale: 1,
    composer: {
      inputBuffer: target(), outputBuffer: target(), depthRenderTarget: target(),
      passes: [worldPass, hdrPass, viewPass, aaPass, sharpenPass, fsrPass],
    },
    camera: new PerspectiveCamera(), viewCamera: new PerspectiveCamera(), scene: new Scene(),
    worldPass, hdrPass, fsrPass, viewPass, aaPass, sharpenPass, noise: effect(), godRays: effect(),
    aoPass: { setQualityMode() {}, releaseTargets() {}, configuration: {} }, bloom: { ...effect(), mipmapBlurPass: {} },
    grade: new GradeEffect(),
    lens: { ...effect(), shutter: new Shutter(), uniforms: new Map([['aspect', {}]]) },
    sharpen: new SharpenEffect(),
  });
  engine.applySettings();
  return { engine, writes, internal };
}

test('automatic size changes replace at most one bloom level per frame and keep sampling current inputs', () => {
  const bloom = new LiveBloom({ mipmapBlur: true, levels: 5 });
  const blur = bloom.mipmapBlurPass;
  const targets = () => [bloom.luminancePass.renderTarget, ...blur.downsamplingMipmaps, ...blur.upsamplingMipmaps];
  const sizes = () => targets().map((t) => [t.width, t.height]);
  const start = (w, h) => {
    bloom.stagger = true;
    bloom.setSize(w, h);
    bloom.stagger = false;
  };
  bloom.setSize(1601, 901);
  const original = sizes(),
    texture = bloom.texture;
  const ref = new LiveBloom({ mipmapBlur: true, levels: 5 });
  ref.setSize(841, 477);
  start(1177, 661);
  assert.deepEqual(sizes(), original);
  bloom.afterFrame();
  bloom.afterFrame();
  start(841, 477);
  for (let i = 0; i < 6; i++) {
    const before = sizes();
    bloom.afterFrame();
    const count = sizes().filter(([w, h], j) => w !== before[j][0] || h !== before[j][1]).length;
    assert(count <= 2 && count > 0);
    assert.equal(bloom.texture, texture);
  }
  assert.equal(bloom.pendingSize, null);
  const b = ref.mipmapBlurPass;
  assert.deepEqual(
    sizes(),
    [ref.luminancePass.renderTarget, ...b.downsamplingMipmaps, ...b.upsamplingMipmaps].map((t) => [
      t.width,
      t.height,
    ])
  );
  start(753, 409);
  bloom.afterFrame();
  bloom.setSize(1601, 901);
  bloom.afterFrame();
  assert.deepEqual(sizes(), original);
  ref.dispose();
  bloom.dispose();
});

test('live quality cuts reuse the linked rays pass, warmed draws and surviving bloom targets', () => {
  const { engine: r } = fixture({ quality: 2, qualityAuto: true, adaptiveLevel: 1 });
  const blur = (r.bloom.mipmapBlurPass = new MipmapBlurPass());
  blur.levels = 7;
  blur.setSize(1201, 663);
  const before = [...blur.downsamplingMipmaps, ...blur.upsamplingMipmaps];
  const keep = new Set([...blur.downsamplingMipmaps.slice(0, 3), ...blur.upsamplingMipmaps.slice(0, 2)]);
  const released = new Set();
  for (const rt of before) rt.addEventListener('dispose', () => released.add(rt));
  const materials = [blur.downsamplingMaterial, blur.upsamplingMaterial];
  for (const m of materials) m.addEventListener('dispose', () => released.add(m));
  r._batchesReady = true;
  r.godRays._blendOn = r.godRays.blendMode.blendFunction = BlendFunction.SCREEN;
  r.godRays.blendMode.opacity.value = 1;
  r.settings.adaptiveLevel = 2;
  r.applySettings({ adaptive: true });
  assert.equal(r.godRays._active, false);
  assert.equal(r.godRays.blendMode.opacity.value, 0);
  assert.equal(r.godRays.blendMode.blendFunction, BlendFunction.SCREEN);
  assert.equal(released.size, 0);
  r.settings.adaptiveLevel = 5;
  r.applySettings({ adaptive: true });
  assert.equal(r._batchesReady, true);
  assert.equal(blur.levels, 3);
  assert.equal(blur.upsamplingMipmaps.length, 2);
  assert.deepEqual([...blur.downsamplingMipmaps, ...blur.upsamplingMipmaps], [...keep]);
  assert.equal(released.size, before.length - keep.size);
  for (const rt of before) assert.equal(released.has(rt), !keep.has(rt));
  r.settings.qualityAuto = false;
  r.applySettings();
  assert.equal(r._batchesReady, false);
  assert.equal(blur.levels, 7);
  assert.equal(r.godRays._active, true);
  blur.dispose();
});

test('changing camera routes local gain and optical spread without resizing targets', () => {
  const { engine: r, internal } = fixture({ cameraProfile: 'phone', sharpness: .8 });
  const spread = () => r.sharpen.uniforms.get('opticalSpread').value;
  const change = settings => { Object.assign(r.settings, settings); r.applySettings(); };
  assert.equal(r.lens.usePhone, true);
  assert.equal(spread(), 0);
  change({ cameraProfile: 'action' });
  assert.equal(r.lens.usePhone, false);
  assert.equal(r.fsrPass.sharpness, .52);
  assert.equal(r.fsrPass.rcas, true);
  assert.equal(spread(), 0);
  change({ sharpness: 0 });
  assert.equal(r.fsrPass.rcas, false);
  change({ sharpness: .8, cameraProfile: 'mirrorless' });
  assert.equal(r.fsrPass.rcas, true);
  assert.equal(r.fsrPass.sharpness, .8);
  assert.equal(internal.length, 1);
  change({ upscaling: 'off' });
  assert.equal(spread(), 0);
  change({ cameraProfile: 'action' });
  assert.equal(spread(), .11);
  change({ sharpness: .01 });
  assert.ok(spread() > 0 && spread() < .001);
  change({ sharpness: 0 });
  assert.equal(spread(), 0);
  assert.equal(r.sharpenPass.enabled, false);
  assert.equal(internal.length, 2);
});

test('resize separates viewport, internal scale and same-size settings updates', t => {
  const { engine: r, writes, internal } = fixture();
  const output = t.mock.method(r.fsrPass, 'setOutputSize');
  assert.deepEqual(writes, [[1000, 600, 1.5]]);
  assert.deepEqual(internal, [[1155, 693]]);
  r.resize();
  r.settings.sharpness = 0.4;
  r.settings.fsrViewmodel = 'output';
  const previousSize = r.internalSize;
  r.applySettings();
  assert.notEqual(r.internalSize, previousSize, 'same-size settings must refresh a still menu backdrop');
  assert.equal(r.fsrPass.sharpness, 0.4);
  assert.equal(r.viewPass.enabled, false);
  assert.equal(r.fsrPass.viewmodel.camera, r.viewCamera);
  assert.equal(internal.length, 1);
  r.dynScale = 0.8;
  r.resize();
  assert.deepEqual(internal[1], [924, 554]);
  assert.equal(output.mock.callCount(), 0);
  assert.equal(writes.length, 1);

  innerWidth = 1200;
  r.resize();
  r.resize();
  assert.deepEqual(writes[1], [1200, 600, 1.5]);
  assert.equal(r.camera.aspect, 2);
  assert.equal(r.viewCamera.aspect, 2);
  assert.equal(r.fsrPass.easuRT.width, 1800);
  devicePixelRatio = 1.25;
  r.resize();
  assert.deepEqual(writes[2], [1200, 600, 1.25]);
  assert.equal(writes.length, 3);
  assert.equal(output.mock.callCount(), 2);
  assert.equal(internal.length, 4);
  for (const buffer of [r.composer.inputBuffer, r.composer.outputBuffer, r.composer.depthRenderTarget]) {
    assert.deepEqual([buffer.width, buffer.height], [924, 462]);
  }
  Object.assign(r.settings, { upscaling: 'off', dynamicRes: false });
  r.applySettings();
  assert.deepEqual(internal.at(-1), [1500, 750]);
  assert.equal(r.viewPass.enabled, true);
  assert.equal(r.fsrPass.enabled, false);
  assert.equal(r.fsrPass.viewmodel, null);
  assert.equal(r.sharpenPass.renderToScreen, true);
  assert.equal(writes.length, 3);
});

test('software Auto Low bounds FSR output across DPR changes without changing the camera or saved settings', t => {
  const { engine: r, writes } = fixture({ quality: 0, qualityAuto: true, upscaling: 'performance' }, 1920, 1080);
  const label = () => Menu.prototype.resInfo.call({ game: { renderer: r } });
  const settings = { ...r.settings };
  r.gpuInfo = { software: true };
  devicePixelRatio = 1;
  r.resize();
  assert.doesNotMatch(label(), /Software/);
  const count = writes.length;
  r.onResolutionChange = t.mock.fn();
  devicePixelRatio = 2;
  r.resize();
  r.resize();
  assert.equal(r.onResolutionChange.mock.callCount(), 1);
  assert.equal(writes.length, count, 'DPR changed without a canvas resize');
  assert.equal(label(), '960×540 → 1920×1080 · FSR Performance · Software limit 1×');
  assert.equal(r.camera.aspect, 16 / 9);
  assert.equal(r.viewCamera.aspect, 16 / 9);
  assert.deepEqual(r.settings, settings);
  r.settings.upscalingAuto = false;
  r.applySettings();
  assert.equal(r.outputSize.pixelRatio, 1, 'reselecting the upscaler preserves the Auto quality limit');
  r.settings.qualityAuto = false;
  r.applySettings();
  assert.equal(label(), '1440×810 → 3840×2160 · FSR Performance');
  r.settings.qualityAuto = true;
  r.gpuInfo.software = false;
  r.applySettings();
  assert.equal(r.outputSize.pixelRatio, 2, 'hardware retains native output');
  r.gpuInfo.software = true;
  r.settings.quality = 1;
  r._batchesReady = true;
  r.applySettings();
  assert.equal(r._batchesReady, false, 'a preset change must warm new material variants');
  assert.equal(r.outputSize.pixelRatio, 2, 'higher presets retain native output');
  r.settings.quality = 0;
  r.renderer.capabilities.maxTextureSize = 1920;
  r.applySettings();
  assert.doesNotMatch(label(), /Software/, 'the device limit already applies');
  r.settings.upscaling = 'off';
  r.applySettings();
  assert.equal(r.outputSize.pixelRatio, 0.75);
  assert.doesNotMatch(label(), /Software/);
});

test('collapsed windows keep valid projections across startup, quality changes and restore', () => {
  const { engine: r } = fixture({}, 0, 0);
  const check = (aspect) => {
    assert.ok(r.outputSize.w >= 1 && r.outputSize.h >= 1);
    assert.ok(r.internalSize.w >= 1 && r.internalSize.h >= 1);
    assert.equal(r.lens.uniforms.get('aspect').value, aspect);
    for (const camera of [r.camera, r.viewCamera]) {
      assert.equal(camera.aspect, aspect);
      assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
      assert.ok(camera.projectionMatrixInverse.elements.every(Number.isFinite));
    }
  };
  check(300 / 150); // Initial canvas size before the viewport becomes available.
  innerWidth = 1280;
  innerHeight = 720;
  r.resize();
  Object.assign(r.settings, { upscaling: 'off', quality: 0, renderScale: 0.5 });
  for (const [w, h] of [[0, 0], [0, 720], [1280, 0], [1, 1], [1024, 768]]) {
    innerWidth = w;
    innerHeight = h;
    r.applySettings();
    check(w && h ? w / h : 16 / 9);
  }
});

test('one-pixel edges never submit a zero-sized ambient occlusion target', () => {
  const { engine: r } = fixture({ quality: 0, upscaling: 'off' });
  const ao = r.aoPass = new WorldAOPass(r.scene, r.camera, 1, 1);
  r.composer.passes.splice(1, 0, ao);
  devicePixelRatio = 1;
  const check = enabled => {
    assert.equal(ao.enabled, enabled);
    assert.equal(r.worldPass.needsDepthBlit, enabled);
    if (enabled) assert.ok(ao.readTargetInternal.width > 0 && ao.readTargetInternal.height > 0);
  };
  innerWidth = 1;
  innerHeight = 24;
  r.settings.quality = 2;
  r.applySettings();
  check(false);
  innerWidth = 24;
  r.resize();
  check(true);
  innerHeight = 1;
  r.resize();
  check(false);
  for (const quality of [3, 1, 0]) {
    r.settings.quality = quality;
    r.applySettings();
    check(quality === 3); // Ultra uses full-resolution targets.
  }
});

test('direct world depth requires a separate HDR destination across resize, FSR and quality changes', t => {
  const { engine: r } = fixture({ quality: 0, upscaling: 'off' });
  const check = direct => {
    const source = direct ? r.composer.inputBuffer : r.composer.depthRenderTarget;
    assert.equal(r.worldPass.needsDepthBlit, !direct);
    assert.equal(r.hdrPass.getDepthTexture(), source.depthTexture);
    assert.equal(r.viewPass.getDepthTexture(), source.depthTexture);
  };
  check(true);
  const rebind = t.mock.method(r.hdrPass, 'setDepthTexture');
  Object.assign(r.settings, { upscaling: 'performance', fsrViewmodel: 'output' });
  r.applySettings();
  innerWidth = 835;
  r.resize();
  assert.ok(r.fsrPass.viewmodel && !r.viewPass.enabled);
  check(true);
  assert.equal(rebind.mock.callCount(), 0);
  r.settings.quality = 1;
  r.applySettings();
  check(false);
  r.settings.adaptiveLevel = 1;
  r.applySettings();
  check(true);
  r.hdrPass.needsSwap = false; // all HDR effects disabled
  r.resize();
  check(false);
  r.hdrPass.needsSwap = true;
  r.hdrPass.enabled = false;
  r.resize();
  check(false);
});

test('a black solar source skips warmup, flare and the ray pass without suppressing lens dirt', () => {
  const color = new DirectionalLight().color;
  const uniforms = new Map([['sunOn',{value:1}], ['sunColor',{value:color.clone()}], ['dirtK',{value:0}]]);
  const r = Object.assign(Object.create(Renderer.prototype), {
    sunSource:{material:{color:color.clone()}}, lens:{ uniforms }, godRays:{ blendMode:{ opacity:{value:1} } },
    bloom:{}, lensOn:true, _applySunShadows() {},
  });
  const dir = new Vector3(1,0,0);
  r.setSun(dir,color.clone().set(0));
  assert.equal(r.darkSun,true);
  r.compileGodRays();
  r.warmGodRays();
  r._updateSun();
  assert.equal(r.godRays.blendMode.opacity.value,0);
  assert.equal(uniforms.get('sunOn').value,0);
  assert(uniforms.get('dirtK').value>0);
  r.setSun(dir,color);
  assert.equal(r.darkSun,false);
});

test('the first sun map honors the saved tier and live changes preserve the texture', t => {
  const { engine: r } = fixture({ adaptiveLevel: 3 });
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.radius = 2.5;
  sun.shadow.mapSize.setScalar(4096);
  r.scene.add(sun);
  r.setSun(new Vector3(0, 1, 0));
  assert.deepEqual(sun.shadow.mapSize.toArray(), [2048, 2048]);
  assert.equal(sun.shadow.radius, 0);
  const rt = sun.shadow.map = new WebGLRenderTarget(2048, 2048);
  const dispose = t.mock.method(rt, 'dispose');
  const traverse = t.mock.method(r.scene, 'traverse');
  r.applySettings();
  assert.equal(traverse.mock.callCount(), 0);
  r.settings.qualityAuto = false;
  r.applySettings();
  assert.deepEqual(sun.shadow.mapSize.toArray(), [4096, 4096]);
  assert.equal(sun.shadow.radius, 2.5);
  r.settings.quality = 0;
  r.applySettings();
  assert.deepEqual(sun.shadow.mapSize.toArray(), [1024, 1024]);
  assert.equal(sun.shadow.radius, 0);
  r.renderer.capabilities.maxTextureSize = 2048;
  r.settings.quality = 3;
  r.applySettings();
  assert.deepEqual(sun.shadow.mapSize.toArray(), [2048, 2048]);
  assert.equal(sun.shadow.radius, 2.5);
  assert.equal(sun.shadow.map, rt);
  assert.equal(dispose.mock.callCount(), 0);
});

test('display compilation separates linear and screen targets and skips disabled stages', () => {
  const { engine: r } = fixture({upscaling:'off', dynamicRes:false, qualityAuto:false});
  const hdr = r.composer.inputBuffer, calls = [];
  let target = hdr;
  Object.assign(r.renderer, {
    getRenderTarget: () => target, getActiveCubeFace: () => 2, getActiveMipmapLevel: () => 1,
    setRenderTarget(t, face, mip) {
      target = t;
      if (t) assert.deepEqual([face,mip], [2,1]);
    },
    compile(scene) { calls.push([target === hdr, ...[scene.children[0].material].flat()]); },
  });
  const stage = (name, enabled = true, renderToScreen = false) =>
    ({ enabled, renderToScreen, fullscreenMaterial:name });
  r.hdrPass = stage('hdr');
  r.gradePass = {...stage('grade'),screen:{geometry:r.fsrPass.screen.geometry}};
  r.aaPass = stage('aa');
  r.sharpenPass = stage('sharp',true,true);
  r.smaa = {edgeDetectionMaterial:'edge',weightsMaterial:'weights'};
  r.bloom = {luminanceMaterial:'lum',mipmapBlurPass:{downsamplingMaterial:'down',upsamplingMaterial:'up'}};
  r.compileDisplay();
  assert.equal(target,hdr);
  assert.deepEqual(calls.splice(0),[
    [true,'hdr','grade','aa','edge','weights','lum','down','up'],[false,'sharp'],
  ]);
  // Dynamic resolution and automatic quality can each cross from native
  // to upscaled even with the other controller off.
  for (const automatic of [false,true]) {
    Object.assign(r.settings,{qualityAuto:automatic,dynamicRes:!automatic});
    r.compileDisplay();
    assert.deepEqual(calls.splice(0),[
      [true,'hdr','grade','aa','sharp','edge','weights','lum','down','up'],[false,'sharp'],
      [true,r.fsrPass.easuMat],[true,r.fsrPass.rcasMat],
    ]);
    assert.equal(target,hdr);
  }
  Object.assign(r.settings,{upscalingAuto:false,dynamicRes:false});
  r.compileDisplay();
  assert.equal(calls.length,2);
  assert(!calls[0].includes('sharp'));
  calls.length=0;
  r.fsrPass.enabled = r.fsrPass.upscale = true;
  r.aaPass.enabled = r.sharpenPass.enabled = r.bloom._active = false;
  r.hdrPass.skipRendering = true;
  r.compileDisplay();
  assert.deepEqual(calls.splice(0),[[true,'grade',r.fsrPass.easuMat],[false,r.fsrPass.rcasMat]]);
  r.renderer.compile = () => { if (!target) throw Error('lost'); };
  assert.throws(() => r.compileDisplay(),/lost/);
  assert.equal(target,hdr);
});

test('scale warm-up compiles only missing programs and never allocates a target', () => {
  const { engine: r } = fixture({ upscaling: 'off' });
  const pass = r.fsrPass, compiled = [];
  const rr = { compile(scene, camera) {
    assert.equal(scene, pass.scene);
    assert.equal(camera, pass.camera);
    compiled.push(scene.children[0].material);
  } };
  const original = pass.fullscreenMaterial;
  pass.prepareScaleChange(rr);
  assert.deepEqual(compiled.splice(0), [pass.easuMat, pass.rcasMat]);
  assert.equal(pass.fullscreenMaterial, original);
  pass.enabled = true;
  pass.prepareScaleChange(rr);
  assert.deepEqual(compiled.splice(0), [pass.easuMat]);
  pass.upscale = true;
  pass.prepareScaleChange(rr);
  assert.deepEqual(compiled, []);
  pass.upscale = pass.enabled = false;
  assert.throws(() => pass.prepareScaleChange({ compile() { throw Error('lost'); } }), /lost/);
  assert.equal(pass.fullscreenMaterial, original);
});

test('crossing native resolution changes grain strength without relinking the grade pass', () => {
  const { engine: r } = fixture({ upscaling: 'off' });
  const grain = r.noise.blendMode;
  let changes = 0;
  Object.defineProperty(grain, 'blendFunction', { set: () => { changes++; } });
  for (const scale of [1, 0.85, 0.92, 1, 0.7, 1]) {
    r.dynScale = scale;
    r.resize();
    assert.equal(grain.opacity.value, scale < 1 ? 0 : 0.02);
    assert.equal(changes, 0);
  }
  r.settings.fxGrain = false;
  r.applySettings();
  assert.equal(changes, 1);
  assert.equal(r.noise._active, false);
});

test('a slow first frame at a larger size holds further probes but permits immediate cuts', t => {
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  for (const delay of [48, 80, 900]) {
    const { engine: r } = fixture({ upscaling: 'dynamic' });
    const tick = (ms, n = 1) => {
      for (let i = 0; i < n; i++) { now += ms; r._updateDynRes(); }
    };
    const opening = r.dynScale;
    for (let i = 0; i < 300 && r.dynScale === opening; i++) tick(16);
    assert.ok(r.dynScale > opening);
    const larger = r.dynScale;
    tick(delay);
    tick(16, 2350);
    if (delay < 50) {
      assert.equal(r.dynScale, 1);
      continue;
    }
    assert.equal(r.dynScale, larger);
    tick(36, 40);
    assert.ok(r.dynScale < larger);
    tick(16, 2300);
    assert.ok(r.dynScale > larger);
  }
});

test('an isolated long frame neither lowers quality nor triggers a scale recovery probe', t => {
  const { engine: r, writes } = fixture();
  const adaptive = new AdaptiveQuality({ settings: r.settings });
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const tick = (ms, n = 1) => {
    for (let i = 0; i < n; i++) {
      now += ms;
      r._updateDynRes();
      adaptive.update(true);
    }
  };
  tick(1000 / 60, 154);
  const live = adaptive.liveMs;
  tick(630);
  assert.equal(adaptive.liveMs, live);
  assert.equal(r.dynScale, 1);
  tick(1000 / 30, 24);
  assert(r.dynScale < 1);
  const reduced = r.dynScale;
  tick(4500);
  tick(1000 / 60, 48);
  assert.equal(r.dynScale, reduced);
  tick(1000 / 60, 180);
  assert(r.dynScale > reduced);
  assert.equal(writes.length, 1);
});

test('reload uses the chosen quality for automatic scaling and respects an explicit scaling choice', () => {
  const modes = ['performance', 'balanced', 'quality', 'off'];
  for (const [name, tier] of [['SwiftShader', 0], ['Intel Iris', 1], ['Discrete GPU', 2]]) {
    const gl = { getExtension: () => null, getParameter: () => name };
    const auto = settings => {
      Renderer.prototype.autoQuality.call({ settings, renderer: { getContext: () => gl } });
      return [settings.quality, settings.upscaling];
    };
    for (let quality = 0; quality < modes.length; quality++) {
      assert.deepEqual(auto({ quality, qualityAuto: false }), [quality, modes[quality]]);
      assert.deepEqual(auto({ quality, qualityAuto: true }), [tier, modes[tier]]);
      assert.deepEqual(auto({ quality, qualityAuto: false, upscalingAuto: false, upscaling: 'dynamic' }), [quality, 'dynamic']);
    }
    assert.deepEqual(auto({ quality: 9, qualityAuto: false }), [tier, modes[tier]]);
  }
});

test('high-DPI output stays within the texture limit in either orientation', () => {
  const { engine: r } = fixture({ upscaling: 'quality' });
  devicePixelRatio = 2;
  for (const [w, h] of [[5120, 1440], [1440, 5120]]) {
    innerWidth = w;
    innerHeight = h;
    r.resize();
    assert.equal(Math.max(r.outputSize.w, r.outputSize.h), 8192);
    assert.equal(Math.min(r.outputSize.w, r.outputSize.h), 2304);
    assert.equal(r.camera.aspect, w / h);
    assert.ok(Math.max(r.internalSize.w, r.internalSize.h) <= 8192);
  }
});

test('repeated severe stalls skip intermediate render target reallocations', t => {
  let now = 500;
  t.mock.method(performance, 'now', () => now);
  for (const [quality, upscaling, dpr] of [[1, 'balanced', 1], [2, 'quality', 1.5], [3, 'off', 1]]) {
    const { engine: r, writes, internal } = fixture({ quality, upscaling }, 1920, 1080);
    devicePixelRatio = dpr;
    r.resize();
    const start = writes.length;
    internal.length = 0;
    const tick = ms => { now += ms; r._updateDynRes(); };
    // Rounded opening callback intervals from a paced Medium replay.
    for (const ms of [0, 100, 20, 753]) tick(ms);
    assert.equal(r.dynScale, 1, 'one long gap should not resize');
    tick(3491);
    assert.equal(r.dynScale, r._dynFloor);
    for (const ms of [3277, 709, 1823, 725, 557]) tick(ms);
    assert.equal(internal.length, 1, upscaling);
    assert.equal(writes.length, start, 'keep the output surface stable');
    for (let i = 0; i < 240; i++) tick(16);
    assert.ok(r.dynScale > r._dynFloor, 'recover after smooth play');
  }
});

test('separated stalls and manual scaling bypass the emergency resolution cut', t => {
  let now = 500;
  t.mock.method(performance, 'now', () => now);
  for (const dynamicRes of [true, false]) {
    const { engine: r } = fixture({ dynamicRes });
    for (const ms of [0, 800, ...(dynamicRes ? [16] : []), 800]) {
      now += ms;
      r._updateDynRes();
    }
    assert.equal(r.dynScale, dynamicRes ? 0.85 : 1);
  }
});

test('sustained visible stalls still reduce resolution and automatic quality', t => {
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  for (const frames of [[251], [400], [2500], [16, 16, 300]]) {
    const { engine: r, writes } = fixture();
    const adaptive = new AdaptiveQuality({ settings: r.settings });
    const step = t.mock.method(adaptive, 'stepDown', () => {});
    for (let i = 0; i < 120; i++) {
      now += frames[i % frames.length];
      r._updateDynRes();
      adaptive.update(true);
    }
    assert.equal(r.dynScale, r._dynFloor, frames.join('/'));
    assert.equal(writes.length, 1, 'keep the output surface stable');
    assert.ok(step.mock.callCount() > 0);
    assert.ok(adaptive.liveMs <= 118 * 700, 'cap the effect of each long frame');
  }
});

test('stall history expires across smooth play, suspension and fixed-step runs', t => {
  const { engine: r } = fixture();
  const adaptive = new AdaptiveQuality({ settings: r.settings });
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  function tick(ms) { now += ms; r._updateDynRes(); adaptive.update(true); }
  tick(16);
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 32; j++) tick(16);
    tick(3000);
  }
  const live = adaptive.liveMs;
  assert.equal(live, 8 * 32 * 16);
  for (const [object, key] of [[document, 'hidden'], [window, '__qaFixedDt']]) {
    const old = object[key];
    try { object[key] = true; tick(3000); tick(3000); }
    finally { object[key] = old; }
    tick(16);
    tick(3000);
    assert.equal(adaptive.liveMs, live);
    assert.equal(r.dynScale, 1);
  }
});

test('a completed or interrupted benchmark restores the live dynamic scale', async t => {
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; delete globalThis.requestAnimationFrame; });
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const gl = { getExtension: () => null };
  for (const interrupt of [false, true]) {
    globalThis.document = Object.assign(new EventTarget(), {
      hidden: false, getElementById: () => ({ querySelector: () => ({}) }),
    });
    const { engine: r, internal, writes } = fixture({ upscaling: 'dynamic', loadout: { primary: 'scar' } });
    r.gpuTimer = new GpuTimer(gl);
    Object.assign(r.renderer, { getContext: () => gl, compileAsync() {}, info: { render: { calls: 1 } } });
    const tick = ms => { now += ms; r._updateDynRes(); };
    for (let i = 0; i < 18; i++) tick(400);
    const before = r.internalSize;
    assert.equal(r.dynScale, r._dynFloor);
    const game = {
      started: true, paused: true, update: () => tick(16), input: { down: new Set() },
      settings: r.settings, renderer: r,
    };
    globalThis.requestAnimationFrame = callback => setImmediate(() => {
      if (interrupt && r.dynScale === 1) {
        document.hidden = true;
        document.dispatchEvent(new Event('visibilitychange'));
        return;
      }
      game.update();
      callback(now);
    });
    const result = await runBenchmark(game, { steps: [0], framesPerView: 1, warmupFramesPerView: 0 });
    assert.equal(!!result.error, interrupt);
    assert.equal(r.dynScale, r._dynFloor);
    assert.deepEqual(r.internalSize, before);
    const count = internal.length;
    document.hidden = false;
    for (let i = 0; i < 18; i++) tick(400);
    assert.equal(internal.length, count, 'avoid scaling back down after the tour');
    assert.equal(writes.length, 1);
  }
});

test('spaced redraws of a paused frame do not lower resolution', t => {
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const { engine: r } = fixture();
  Object.assign(r, {
    damagePulse: 0, ads: 0, chroma: { offset: new Vector2() }, vignette: {},
    _updateSun() {}, gpuTimer: { endFrame() {} },
  });
  r.worldPass.clearPass = {};
  r.viewPass.screen = {};
  r.renderer.info = { render: { calls: 0 } };
  r.composer.render = () => {};
  for (let i = 0; i < 5; i++) {
    now += 1000;
    r.render(0, 0, false);
  }
  assert.equal(r.dynScale, 1);
  for (let i = 0; i < 5; i++) {
    now += 1000;
    r.render(0.05, 0, false);
  }
  assert.ok(r.dynScale < 1);
});

test('Settings follows internal and output size changes only while visible', () => {
  const { engine: r } = fixture();
  let writes = 0, text;
  const row = { get textContent() { return text; }, set textContent(v) { text = v; writes++; } };
  const menu = Object.assign(Object.create(Menu.prototype), {
    game: { renderer: r }, s: r.settings, page: 'settings',
    el: { classList: { remove() {} } },
    main: { querySelector: key => key === '[data-resinfo]' ? row : null, querySelectorAll: () => [] },
  });
  text = menu.resInfo();
  menu.bindPage();
  r.dynScale = 0.8;
  r.resize();
  assert.equal(text, '924×554 → 1500×900 · FSR Quality');
  r.resize();
  r.onResolutionChange();
  assert.equal(writes, 1, 'same text never rewrites the row');

  // One more output pixel can leave the rounded internal size unchanged.
  devicePixelRatio = 1;
  innerWidth = 1001;
  r.settings.upscaling = 'performance';
  r.applySettings();
  innerWidth++;
  r.resize();
  assert.equal(text, '501×300 → 1002×600 · FSR Performance');
  assert.equal(writes, 3);
  menu.close();
  innerWidth++;
  r.resize();
  assert.equal(writes, 3);
  menu.bindPage();
  menu.page = 'controls';
  menu.bindPage();
  assert.equal(r.onResolutionChange, null);
});

for (const qualityAuto of [true, false]) test(`${qualityAuto ? 'Auto' : 'Manual'} Low releases dormant AO after an adaptive cut`, t => {
  const { engine: r } = fixture({ quality: 2, upscaling: 'performance', qualityAuto: true });
  const release = t.mock.method(r.aoPass, 'releaseTargets');
  const size = r.internalSize;
  r.settings.adaptiveLevel = 1;
  r.applySettings();
  assert.equal(r.aoPass.enabled, false);
  r.benchRunning = true;
  Object.assign(r.settings, { quality: 0, qualityAuto, adaptiveLevel: 0 });
  r.applySettings();
  assert.equal(release.mock.callCount(), 0);
  r.benchRunning = false;
  r.applySettings();
  assert.equal(release.mock.callCount(), 1);
  assert.deepEqual(r.internalSize, size);
  r.settings.quality = 2;
  r.applySettings();
  assert.ok(r.aoPass.enabled);
  assert.equal(release.mock.callCount(), 1);
});

test('the screen viewport covers exactly the floored canvas at fractional sizes', () => {
  // 1366 x 650 at the Low cap of 0.75 is 1024.5 x 487.5: three r188 rounds the viewport, the canvas floors.
  const { engine: r } = fixture({ quality: 0, upscaling: 'off' }, 1366, 650);
  Object.assign(globalThis, { devicePixelRatio: 1 });
  r.resize();
  const canvas = r.renderer.getDrawingBufferSize(new Vector2());
  assert.deepEqual(canvas.toArray(), [1024, 487]);
  assert.deepEqual(r.renderer.screenViewport().toArray(), canvas.toArray());
  assert.deepEqual(r.renderer.scissor.clone().multiplyScalar(r.renderer.getPixelRatio()).round().toArray(), canvas.toArray());
});

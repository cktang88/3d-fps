import assert from 'node:assert/strict';
import test from 'node:test';
import { BackSide, BufferAttribute, BufferGeometry, DirectionalLight, DoubleSide, FogExp2, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, SRGBColorSpace, Texture } from 'three';
import { prepareFrame, prepareProbeScene, prepareLateModel, prepareRoster, prepareStreamedProps, waitForUploads } from '../../src/render/PrepareFrame.js';

test('polling yields and releases the GPU fence on completion, failure and timeout', async () => {
  const token = {}, results = [2, 1];
  let removed = 0, polls = 0;
  const gl = {
    TIMEOUT_EXPIRED: 1, flush() {}, fenceSync: () => token,
    clientWaitSync(sync, flags, timeout) {
      polls++;
      assert.equal(sync, token);
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      return results.pop();
    },
    deleteSync(sync) { assert.equal(sync, token); removed++; },
  };
  const wait = waitForUploads(gl);
  assert.equal(polls, 1);
  await wait;
  assert.equal(polls, 2);
  await waitForUploads(gl, 0);
  assert.equal(polls, 2);
  gl.clientWaitSync = () => { throw Error('context lost'); };
  await assert.rejects(waitForUploads(gl), /context lost/);
  gl.fenceSync = () => null;
  await waitForUploads(gl);
  assert.equal(removed, 3);
});

test('a cold probe resolves live programs and unique world maps before a face draws', async () => {
  const group = new Group(), map = new Texture({}), volume = new Texture({}), target = new Texture({});
  target.isRenderTargetTexture = true;
  group.add(new Mesh(undefined, new MeshStandardMaterial({map,roughnessMap:map,normalMap:target})));
  const order = [];
  const gl = {
    fenceSync:()=>({}), flush(){}, clientWaitSync:()=>2, TIMEOUT_EXPIRED:1,
    deleteSync(){order.push('fence');}, isContextLost:()=>false,
  };
  const program = {program:{}, getUniforms(){order.push('program');}};
  const renderer = {
    info:{programs:[program,{program:null,getUniforms(){assert.fail('disposed');}}]},
    properties: { get: () => ({ uniforms: {
      uBakeA:{value:volume}, uShared:{value:map}, uBuffer:{value:target}, uCount:{value:4}
    } }) },
    getContext:()=>gl, initTexture(t){assert.ok(t===map||t===volume); order.push(t===map?'texture':'volume');},
  };
  const game = {renderer:{renderer},level:{group}};
  assert(await prepareProbeScene(game));
  assert.deepEqual(order,['fence','program','texture','volume','fence']);
  order.length = 0;
  program.getUniforms = () => { renderer.info = {}; };
  assert.equal(await prepareProbeScene(game),false);
  assert.deepEqual(order,['fence']);
});

test('cold uploads split heavy buffers, restore ranges before yielding and stop on loss', async () => {
  for (const mode of ['ok', 'lost', 'error']) {
    const group = new Group();
    // An individual geometry larger than the group budget goes alone.
    const geo = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(1100001), 3));
    const index = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
    index.setIndex(new BufferAttribute(new Uint16Array(36000), 1));
    geo.setDrawRange(3, 120);
    const a = new Mesh(geo), b = new Mesh(index);
    const small = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)));
    group.add(a, a.clone(), b, small);
    const old = {}, batches = [];
    let target = old, released = 0;
    function restored() {
      assert.deepEqual(geo.drawRange, { start: 3, count: 120 });
      assert.deepEqual(index.drawRange, { start: 0, count: Infinity });
      assert.equal(target, old);
    }
    const gl = { fenceSync(){restored(); return null;}, isContextLost:()=>mode === 'lost' && batches.length };
    const renderer = {
      info: { programs: [] }, getContext: () => gl,
      getRenderTarget: () => target, getActiveCubeFace: () => 3, getActiveMipmapLevel: () => 2,
      setRenderTarget(t, face, mip) {
        if (t === old) assert.deepEqual([face, mip], [3,2]);
        else if (!batches.length) t.addEventListener('dispose', () => released++);
        target = t;
      },
      render(scene) {
        assert.equal(target.width, 1);
        assert.equal(scene.children.length, 1);
        const mesh = scene.children[0];
        assert.ok(!group.children.includes(mesh));
        assert.equal(mesh.geometry, batches.length ? index : geo);
        assert.equal(mesh.geometry.drawRange.count, 0);
        if (!batches.length) mesh.material.addEventListener('dispose', () => released++);
        batches.push(mesh.geometry);
        if (mode === 'error') throw Error('driver');
      },
    };
    const pending = prepareProbeScene({ renderer: {renderer}, level:{group} });
    if (mode === 'error') await assert.rejects(pending, /driver/);
    else assert.equal(await pending, mode === 'ok');
    assert.equal(batches.length, mode === 'ok' ? 2 : 1);
    restored();
    assert.equal(released, 2);
  }
});

test('compile with world lighting, upload both player slots and defer unused bot textures', async () => {
  const map = new Texture({}), specular = new Texture({}), optional = new Texture({});
  // Team armbands are added per character, outside the template scene.
  const bands = [new MeshStandardMaterial({ name: 'enemyBand' }), new MeshStandardMaterial({ name: 'friendlyBand' })];
  const mesh = (name, texture) => new Mesh(undefined, new MeshStandardMaterial({ name, map: texture }));
  const source = mesh('uniform', null), skin = new MeshStandardMaterial({ map });
  const actor = new Group().add(source);
  const prop = mesh('prop', optional);
  const donor = new Texture({});
  const reloadArms = new Group().add(mesh('donor', donor));
  const primary = new Group().add(mesh('primary', map));
  const secondary = mesh('secondary', map);
  secondary.material.specularColorMap = specular;
  const uploads = [], log = [], scene = new Scene().add(mesh('floor', map));
  const camera = new PerspectiveCamera(), hdr = {}, prev = {};
  let bound = [prev, 2, 3], depth;
  const renderer = {
    shadowMap: { enabled: false },
    getContext: () => ({ fenceSync: () => null }),
    getRenderTarget: () => bound[0], getActiveCubeFace: () => bound[1], getActiveMipmapLevel: () => bound[2],
    setRenderTarget(...params) { bound = params; },
    info: { programs: [{ getUniforms: () => log.push('query') }] },
    initTexture(t) { uploads.push(t); },
    extensions: { has: () => false },
    compile(root, cam, world) {
      assert.equal(bound[0], hdr);
      assert.ok(cam === camera && !root.parent);
      if (world === undefined) { depth = root; return; }
      assert.equal(world, scene);
      assert.ok(root.children[0].material === skin && root.children[1].material === prop.material);
      const gallery = root.children.find(o => o.material?.isMeshBasicMaterial);
      assert.ok(gallery?.material.map?.isTexture);
      assert.equal(gallery.material.map.colorSpace, SRGBColorSpace);
      assert.equal(gallery.material.map.image, null, 'do not allocate target art for other modes');
      assert.equal(gallery.geometry.getAttribute('position').count, 0);
      assert.equal(gallery.geometry.getAttribute('normal'), undefined);
      for (const band of bands) {
        const mesh = root.children.find(o => o.material === band);
        assert.ok(mesh, `${band.name} links before play`);
        assert.equal(mesh.geometry.getAttribute('position').count, 0);
        assert.equal(mesh.geometry.getAttribute('normal').count, 0);
      }
      log.push('compile');
    },
  };
  const g = {
    renderer: { renderer, camera, scene, composer: { inputBuffer: hdr },
      render(dt) { assert.equal(dt, 0); log.push('draw'); }, warmGodRays() { log.push('rays'); },
      resetFrameTiming() { log.push('reset'); } },
    viewmodel: { reloadArms, rigs: new Map([[1, { root: primary }], [2, { root: secondary }]]) },
    gunModels: { src: { prop } }, materials: { applyIndoor(m) { assert.ok(m === skin); } },
    charTemplate: { scene: actor, materials: { enemy: { uniform: skin, __band: bands[0] }, friendly: { __band: bands[1] } } },
  };
  await prepareFrame(g, ['streaming', 'prop']);
  // The god-ray targets are allocated after the first full frame, not in play.
  assert.deepEqual(log, ['compile', 'query', 'draw', 'rays', 'reset']);
  assert.deepEqual(g.pendingPropKeys, ['streaming']);
  assert.equal(depth, undefined);
  assert.ok(bound[0] === prev && bound[1] === 2 && bound[2] === 3);
  assert.ok(source.material !== skin && !prop.parent && scene.children.length === 1);
  g.bots = [];
  prepareRoster(g);
  assert.deepEqual(uploads, [map, specular]);
  g.bots.push({ model: { weaponObj: prop } }, { model: { weaponObj: prop.clone() } });
  prepareRoster(g);
  assert.deepEqual(uploads, [map, specular, optional]);

  assert.ok(!uploads.includes(donor));
  g.gunModels.armsPistol = {}; // A static fallback still needs the reload maps.
  primary.add(reloadArms);
  renderer.shadowMap.enabled = true;
  const sun = new DirectionalLight(), hidden = new DirectionalLight(), otherLayer = new DirectionalLight();
  sun.castShadow = true;
  hidden.visible = false;
  otherLayer.layers.set(4);
  const fog = scene.fog = new FogExp2();
  scene.add(sun, hidden, otherLayer);
  // Geometry completed early with a fallback outside the default roster.
  g._rigsReady = true;
  g.charTemplate.botProps = new Map([['prop', { src: prop }]]);
  await prepareFrame(g, ['streaming']);
  assert.deepEqual(g.pendingPropKeys, []);
  assert.equal(depth.fog, null);
  const lights = depth.children.filter(o => o.isLight);
  assert.ok(lights.length === 1 && lights[0] !== sun && lights[0].castShadow);
  assert.ok(sun.parent === scene && scene.fog === fog && scene.children.length === 4);
  const variants = depth.children.filter(o => o.isMesh).map(o => {
    assert.ok(o.material.isMeshDepthMaterial && o.geometry.attributes.position.count === 0);
    assert.equal(!!o.geometry.attributes.normal, !!o.material.map);
    return [o.isBatchedMesh ? 'BatchedMesh' : o.type, o.material.side, !!o.material.map];
  });
  assert.deepEqual(variants.sort(), [
    ['BatchedMesh', DoubleSide, true], ['SkinnedMesh', BackSide, false],
    ['Mesh', DoubleSide, false], ['Mesh', DoubleSide, true], ['Mesh', BackSide, true],
  ].sort());
  assert.ok(bound[0] === prev && bound[1] === 2 && bound[2] === 3);
  assert.deepEqual(uploads, [map, specular, optional, map, donor, specular]);
  renderer.compile = (root, cam, world) => { if (!world) throw Error('bad program'); };
  await assert.rejects(prepareFrame(g, []), /bad program/);
  assert.ok(bound[0] === prev && bound[1] === 2 && bound[2] === 3);

  // Context loss may be followed by restoration while awaiting the compiler.
  for (const restored of [false, true]) {
    log.length = uploads.length = 0;
    g.recovery = { blocked: false };
    renderer.compile = () => {
      if (restored) renderer.info = { programs: [] };
      else g.recovery.blocked = true;
    };
    await prepareFrame(g, []);
    assert.deepEqual(log, []);
    assert.deepEqual(uploads, []);
  }
});

test('late models finish world programs without uploading images or holding the target across a yield', async () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), hdr = {}, previous = [{}, 2, 1];
  const first = new Mesh(), second = new Mesh();
  const src = { first }, seen = [];
  let bound = previous, current = true, fail = false, reads = 0;
  let status = 2, polls = 0, parallel = false;
  const program = { program: {}, isReady() { return ++polls > 1; }, getUniforms() { reads++; } };
  const renderer = {
    extensions: { has: () => parallel },
    getContext: () => ({ fenceSync: () => ({}), TIMEOUT_EXPIRED: 1, CONDITION_SATISFIED: 2,
      flush() {}, deleteSync() {}, clientWaitSync: () => status }),
    getRenderTarget: () => bound[0], getActiveCubeFace: () => bound[1], getActiveMipmapLevel: () => bound[2],
    setRenderTarget(...args) { bound = args; },
    properties: { get: () => ({ currentProgram: program }) },
    compile(root, cam, world) {
      assert.equal(bound[0], hdr);
      assert.equal(world, scene);
      assert.equal(cam, camera);
      assert.equal(root.children.length, 1);
      const mesh = root.children[0];
      assert.ok(mesh !== first && mesh !== second);
      if (fail) throw Error('compile failure');
      seen.push(mesh.material);
      return [mesh.material, mesh.material];
    },
  };
  const game = { renderer: { renderer, camera, scene, composer: { inputBuffer: hdr } },
    gunModels: { src }, pendingPropKeys: ['first', 'second', 'failed'] };
  const interrupted = prepareStreamedProps(game, () => current);
  assert.deepEqual(bound, previous);
  current = false;
  await interrupted;
  assert.equal(reads, 0);
  assert.deepEqual(game.pendingPropKeys, ['first', 'second', 'failed']);
  fail = true;
  await assert.rejects(prepareStreamedProps(game), /compile failure/);
  assert.deepEqual(bound, previous);
  fail = false;
  await prepareStreamedProps(game);
  assert.equal(reads, 1);
  assert.deepEqual(game.pendingPropKeys, ['second', 'failed']);
  src.second = second;
  game._rigsReady = true;
  await prepareStreamedProps(game);
  await prepareStreamedProps(game);
  assert.deepEqual(game.pendingPropKeys, []);
  assert.deepEqual(seen, [first.material, first.material, second.material]);
  assert.equal(reads, 2);
  assert.ok(!first.parent && !second.parent && !scene.children.length);

  status = 3; // WAIT_FAILED
  game.pendingPropKeys = ['first'];
  await prepareStreamedProps(game);
  assert.equal(reads, 2, 'loader forced a read after a failed fence');
  assert.deepEqual(game.pendingPropKeys, ['first']);
  await prepareStreamedProps(game, () => true, performance.now() + 5000);
  assert.deepEqual(game.pendingPropKeys, [], 'unsupported fence blocked Play');
  assert.equal(reads, 2);
  parallel = true;
  game.pendingPropKeys = ['second'];
  const pending = prepareStreamedProps(game);
  assert.equal(polls, 1);
  assert.equal(reads, 2);
  game.pendingPropKeys.push('first'); // Fallback published during async link.
  await pending;
  assert.equal(polls, 2);
  assert.equal(reads, 3);
  assert.deepEqual(game.pendingPropKeys, ['first']);
  await prepareStreamedProps(game);
  assert.equal(reads, 4);
  assert.deepEqual(game.pendingPropKeys, []);
});

test('Low and Medium software draw the first roster once, offscreen, with cancellable GPU work', async t => {
  const doc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: { hidden: false }, configurable: true });
  t.after(() => {
    if (doc) Object.defineProperty(globalThis, 'document', doc);
    else delete globalThis.document;
  });
  const scene = new Scene(), sun = new DirectionalLight(), camera = new PerspectiveCamera();
  scene.add(sun);
  const bots = [1, 1, 2].map(_propSource => {
    const root = new Group(), weaponObj = new Mesh();
    root.add(weaponObj);
    scene.add(root);
    return { model: { root, weaponObj, _propSource } };
  });
  const clipY = { value: 1e9 };
  const local = { root: new Group(), pivot: new Group() };
  local.root.add(local.pivot);
  local.root.visible = false;
  scene.add(local.root);
  const before = scene.children.slice(), target = [{}, 3, 2];
  let binding = target, stage, draws = 0, disposed = 0, fences = 0, release = 0, mode;
  const abort = new AbortController();
  const gl = {
    TIMEOUT_EXPIRED: 1, CONDITION_SATISFIED: 2, isContextLost: () => false,
    fenceSync() { if (!mode) return null; fences++; return {}; },
    flush() {}, deleteSync() { release++; },
    clientWaitSync(sync, flags, timeout) {
      assert.equal(timeout, 0);
      if (mode === 'abort') { abort.abort(); return 1; }
      if (mode === 'restore') renderer.info = { ...renderer.info };
      return 2;
    },
  };
  const sm = { autoUpdate: true, needsUpdate: true, enabled: true };
  const renderer = {
    info: { programs: [], memory: { textures: 0 } }, shadowMap: sm,
    getContext: () => gl, initTexture() {}, extensions: { has: () => false }, compile() {},
    getRenderTarget: () => binding[0], getActiveCubeFace: () => binding[1], getActiveMipmapLevel: () => binding[2],
    setRenderTarget(...args) { binding = args; }, clear() {},
    render(s, c) {
      draws++;
      stage = s;
      assert.ok(c !== camera && s !== scene && !s.matrixWorldAutoUpdate);
      const localDraw = !mode || mode === 'switch';
      const roster = mode ? [bots[0].model.root, bots[2].model.weaponObj] : [];
      assert.deepEqual(s.children, localDraw ? [sun, local.pivot, ...roster] : [sun, ...roster]);
      assert.equal(clipY.value, localDraw ? 1.24 : 1e9);
      assert.ok(!local.root.visible && local.pivot.parent === local.root);
      assert.ok(!sm.autoUpdate && !sm.needsUpdate && sm.enabled);
      assert.equal(binding[0].width, 24);
      binding[0].addEventListener('dispose', function done() { disposed++; this.removeEventListener('dispose', done); });
      if (mode === 'throw') throw Error('driver failure');
    },
  };
  const view = { scene, camera, renderer, composer: { inputBuffer: { texture: {} } }, gpuInfo: { software: true },
    features: { name: 'Low' }, render() {}, resetFrameTiming() {} };
  const game = { bots, paused: true, renderer: view, viewmodel: { rigs: new Map(), body: { ch: local, clipY } },
    charTemplate: { scene: new Group(), materials: { friendly: {} } } };
  for (const variant of ['hardware', 'high', 'medium', 'switch', 'abort', 'throw', 'restore', 'ok']) {
    mode = null;
    renderer.info = { ...renderer.info };
    view.gpuInfo.software = variant !== 'hardware';
    view.features.name = variant === 'high' ? 'High' : variant === 'medium' ? 'Medium' : 'Low';
    const beforeDraws = draws;
    await prepareFrame(game, []);
    assert.equal(draws - beforeDraws, +(variant === 'medium'));
    assert.equal(clipY.value, 1e9);
    if (variant === 'switch') view.features.name = 'Medium';
    assert.equal(prepareRoster({ ...game, bots: [] }), undefined);
    assert.equal(prepareRoster({ ...game, _benchRunning: true }), undefined);
    assert.equal(prepareRoster({ ...game, started: true, paused: false }), undefined);
    mode = variant;
    const result = prepareRoster(game, abort.signal.aborted ? undefined : abort.signal);
    if (mode === 'hardware' || mode === 'high') {
      assert.equal(result, undefined);
      continue;
    }
    if (mode === 'abort' || mode === 'restore') await assert.rejects(result, { name: 'AbortError' });
    else if (mode === 'throw') await assert.rejects(result, /driver failure/);
    else await result;
    assert.equal(prepareRoster(game), undefined);
    assert.deepEqual(binding, target);
    assert.ok(sm.autoUpdate && sm.needsUpdate && sm.enabled);
    assert.deepEqual(scene.children, before);
    assert.equal(clipY.value, 1e9);
    assert.equal(stage.children.length, 0);
    assert.ok(sun.parent === scene && bots.every(({ model: m }) => m.root.parent === scene && m.weaponObj.parent === m.root));
  }
  assert.deepEqual([draws, disposed, fences, release], [7, 7, 5, 5]);
});

test('a late model compiles on the HDR target, uploads its maps and links only its new programs between frames', async () => {
  const hdr = {}, prev = {}, log = [], world = new Scene(), camera = new PerspectiveCamera();
  const map = new Texture({ width: 4, height: 4 });
  const root = new Group().add(new Mesh(undefined, new MeshStandardMaterial({ map })));
  const old = { program: {}, isReady: () => true, getUniforms() { log.push('old'); } };
  const fresh = [true, false].map((ready, i) => ({ program: {}, ready, isReady() { return this.ready; }, getUniforms() { log.push(`link${i}`); } }));
  let bound = [prev, 1, 2];
  const renderer = {
    info: { programs: [old] },
    getContext: () => ({ isContextLost: () => false }),
    getRenderTarget: () => bound[0], getActiveCubeFace: () => bound[1], getActiveMipmapLevel: () => bound[2],
    setRenderTarget(...params) { bound = params; },
    extensions: { has: key => key === 'KHR_parallel_shader_compile' },
    compile(object, cam, scene) {
      assert.ok(bound[0] === hdr && object === root && cam === camera && scene === world);
      renderer.info.programs.push(...fresh);
      log.push('compile');
    },
    initTexture(texture) { log.push(texture === map ? 'upload' : 'other'); },
  };
  const pending = prepareLateModel({ renderer: { renderer, camera, scene: world, composer: { inputBuffer: hdr } } }, root);
  assert.deepEqual(log, ['compile', 'upload', 'link0'], 'a pending link waits for the driver');
  assert.ok(bound[0] === prev && bound[1] === 1 && bound[2] === 2);
  setTimeout(() => { fresh[1].ready = true; }, 30);
  await pending;
  assert.deepEqual(log, ['compile', 'upload', 'link0', 'link1']);
});

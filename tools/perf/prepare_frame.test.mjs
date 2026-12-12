import assert from 'node:assert/strict';
import test from 'node:test';
import { BackSide, DirectionalLight, DoubleSide, FogExp2, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture } from 'three';
import { prepareFrame, prepareRoster, prepareStreamedProps, waitForUploads } from '../../src/render/PrepareFrame.js';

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

test('compile with world lighting, upload both player slots and defer unused bot textures', async () => {
  const map = new Texture({}), specular = new Texture({}), optional = new Texture({});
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
    async compileAsync(root, cam, world) {
      assert.equal(bound[0], hdr);
      assert.ok(cam === camera && !root.parent);
      if (world === undefined) { depth = root; return; }
      assert.equal(world, scene);
      assert.ok(root.children[0].material === skin && root.children[1].material === prop.material);
      log.push('compile');
    },
  };
  const g = {
    renderer: { renderer, camera, scene, composer: { inputBuffer: hdr },
      render(dt) { assert.equal(dt, 0); log.push('draw'); }, resetFrameTiming() { log.push('reset'); } },
    viewmodel: { reloadArms, rigs: new Map([[1, { root: primary }], [2, { root: secondary }]]) },
    gunModels: { src: { prop } }, materials: { applyIndoor(m) { assert.ok(m === skin); } },
    charTemplate: { scene: actor, materials: { enemy: { uniform: skin }, friendly: {} } },
  };
  await prepareFrame(g, ['streaming', 'prop']);
  assert.deepEqual(log, ['compile', 'query', 'draw', 'reset']);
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
  renderer.compileAsync = async (root, cam, world) => { if (!world) throw Error('bad program'); };
  await assert.rejects(prepareFrame(g, []), /bad program/);
  assert.ok(bound[0] === prev && bound[1] === 2 && bound[2] === 3);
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

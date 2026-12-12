import assert from 'node:assert/strict';
import test from 'node:test';
import { BackSide, DirectionalLight, DoubleSide, FogExp2, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture } from 'three';
import { prepareFrame, prepareRoster, waitForUploads } from '../../src/render/PrepareFrame.js';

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
  const primary = new Group().add(mesh('primary', map), reloadArms);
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
  assert.equal(depth, undefined);
  assert.ok(bound[0] === prev && bound[1] === 2 && bound[2] === 3);
  assert.ok(source.material !== skin && !prop.parent && scene.children.length === 1);
  g.bots = [];
  prepareRoster(g);
  assert.deepEqual(uploads, [map, specular]);
  g.bots.push({ model: { weaponObj: prop } }, { model: { weaponObj: prop.clone() } });
  prepareRoster(g);
  assert.deepEqual(uploads, [map, specular, optional]);

  assert.ok(reloadArms.parent === primary && !uploads.includes(donor));
  g.gunModels.armsPistol = {}; // A static fallback still needs the reload maps.
  renderer.shadowMap.enabled = true;
  const sun = new DirectionalLight(), hidden = new DirectionalLight(), otherLayer = new DirectionalLight();
  sun.castShadow = true;
  hidden.visible = false;
  otherLayer.layers.set(4);
  const fog = scene.fog = new FogExp2();
  scene.add(sun, hidden, otherLayer);
  await prepareFrame(g, ['prop']);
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

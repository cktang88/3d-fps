import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { BotOcclusion } from '../../src/render/Occlusion.js';
import { lodReady, lodStats, SHADOW_PROXY_LAYER } from '../../src/render/Lod.js';

// Mirror Three's projectObject order. The render list retains the geometry pointer
// before mesh.onBeforeRender runs, including on the very first frame of a camera cut.
function collect(scene, camera) {
  camera.updateProjectionMatrix();
  camera.updateWorldMatrix(true, false);
  scene.updateMatrixWorld(true);
  const draws = new Map();
  scene.traverseVisible(o => {
    if (!o.layers.test(camera.layers)) return;
    if (o.isLOD && !o.isGroup && o.autoUpdate) o.update(camera);
    if (o.isMesh) draws.set(o, o.geometry);
  });
  return draws;
}

test('bot detail follows each camera before collection, sharing poses and the merged shadow', async t => {
  const { self, createImageBitmap } = globalThis;
  t.after(() => {
    if (self) globalThis.self = self; else delete globalThis.self;
    if (createImageBitmap) globalThis.createImageBitmap = createImageBitmap; else delete globalThis.createImageBitmap;
  });
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function load(key) {
    const bytes = await readFile(new URL('../../public/assets/models/characters/' + key + '.glb', import.meta.url));
    return loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  }
  await lodReady;
  const base = await load('soldier');
  const tpl = new CharacterTemplate(base, { src: {} }, await load('soldier_tac'));
  const scene = new THREE.Scene(), main = new THREE.PerspectiveCamera(90), scope = main.clone();
  const game = { renderer: { scene, camera: main } }, bot = new Bot(game, 1), occlusion = new BotOcclusion(game);
  tpl.camera = main;
  await tpl.prepareBotModels([]);
  const warm = { ...lodStats };
  const body = bot.model = tpl.instance(1), spare = bot.spareModel = tpl.instance(1);
  spare.root.visible = false;
  scene.add(body.root);
  main.position.z = 30;
  bot.spawn(new THREE.Vector3(), 0);
  body.update(1 / 60, bot);
  const proxy = body.model.getObjectByName('shadowProxy'), caster = proxy.geometry, skin = proxy.skeleton;
  const otherProxy = spare.model.getObjectByName('shadowProxy');
  assert(proxy.isSkinnedMesh && proxy.layers.mask === 1 << SHADOW_PROXY_LAYER);
  assert(otherProxy.geometry === caster && otherProxy.skeleton !== skin);
  assert(body._geoLod.parts.some(([mesh, hi, lo]) => mesh.isSkinnedMesh && hi.index.count > lo.index.count));
  const count = t.mock.method(body.pivot, 'updateMatrixWorld').mock;
  function check(camera, original, replacement) {
    const draws = collect(scene, camera);
    for (const [actor, detail] of [[body, original], [spare, replacement]]) {
      for (const [mesh, hi, lo] of actor._geoLod.parts) {
        const expected = detail === 'far' ? lo : detail === 'near' ? hi : undefined;
        assert(draws.get(mesh) === expected, mesh.name + ' in ' + camera.type);
        assert(hi.attributes.skinWeight === lo.attributes.skinWeight);
      }
    }
    assert(proxy.visible && proxy.castShadow && proxy.geometry === caster && proxy.skeleton === skin);
    assert(!draws.has(proxy));
  }

  scene._botDrawFrame = 1;
  check(main, 'far');
  const rig = new THREE.Group().add(scope);
  rig.position.z = 80;
  scope.position.z = -50; // Parent transforms place both cameras at +30.
  scope.zoom = 2;
  check(scope, 'near');
  rig.remove(scope);
  main.position.z = scope.position.z = 22;
  scope.zoom = 1;
  check(main, 'far');
  check(scope, 'near'); // Same view within the hysteresis band, independent history.
  check(main, 'far');
  check(new THREE.OrthographicCamera(), 'far');
  assert.equal(count.callCount(), 1, 'camera cuts resampled the same skeleton');
  scene._botDrawFrame = undefined;
  occlusion._setHidden(bot, true);
  body.update(1 / 60, bot);
  scene._botDrawFrame = 2;
  assert(body._hidden);
  check(main);
  const shadow = new THREE.OrthographicCamera();
  shadow.layers.set(SHADOW_PROXY_LAYER);
  assert(collect(scene, shadow).get(proxy) === caster, 'the occluded bot lost its shadow');
  main.position.z = 6;
  occlusion._setHidden(bot, false);
  check(main, 'near');
  assert(!body._hidden);
  check(new THREE.PerspectiveCamera(-90), 'near'); // Cube-probe cameras have negative FOV.
  scene._botDrawFrame = undefined;

  body.forceDeathMode = 'topple';
  bot.alive = false;
  bot.update(1 / 30);
  bot.spawn(new THREE.Vector3(0, 0, 25), 0);
  assert(bot.corpse === body && bot.model === spare);
  spare.update(1 / 60, bot);
  scene._botDrawFrame = 3;
  main.position.z = 30;
  check(main, 'far', 'near');
  scope.fov = 15;
  scope.position.z = 30;
  check(scope, 'near', 'near');
  check(main, 'far', 'near');
  assert.deepEqual(lodStats, warm);

  await t.test('faded bot layers skip track evaluation and reactivate on the next crouch', t => {
    const actor = tpl.instance(0), stance = { crouch: 1 };
    actor._animate(1 / 60, stance, 0);
    const actions = [actor.lowerActions.crouchIdle, actor.upperActions.aimCrouch];
    for (const action of actions) assert(action.getEffectiveWeight() > 0);
    stance.crouch = 0;
    for (let i = 0; i < 210; i++) actor._animate(1 / 60, stance, 0);
    const probes = actions.map(a => t.mock.method(a._interpolants[0], 'evaluate').mock);
    actor._animate(1 / 60, stance, 0);
    assert.deepEqual(probes.map(p => p.callCount()), [0, 0]);
    stance.crouch = 1;
    actor._animate(1 / 60, stance, 0);
    assert.deepEqual(probes.map(p => p.callCount()), [1, 1]);
  });

  // The local player and a template without a gameplay camera keep their original pivots.
  assert(!tpl.instance(0, { player: true }).pivot.isLOD);
  const fallback = new CharacterTemplate(base, { src: {} });
  const plain = fallback.instance(0);
  assert(!plain.pivot.isLOD);
  fallback.camera = main;
  const other = fallback.instance(0);
  scene.add(other.root);
  const draws = collect(scene, main);
  assert(other._geoLod.parts.length > 0);
  for (const [mesh, , lo] of other._geoLod.parts) assert(draws.get(mesh) === lo);
});

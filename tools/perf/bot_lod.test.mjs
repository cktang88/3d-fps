import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { FPCamera } from '../../src/game/FPCamera.js';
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

  await t.test('an open-ground turn reveals the moving spare before the first draw, including skipped wall tests', t => {
    game.bots = [bot];
    const clear = t.mock.method(occlusion, '_blocked', () => false).mock;
    const poses = t.mock.method(spare, '_afterPose').mock;
    bot.velocity.set(1.5, 0, 0);
    for (const [distance, skip] of [[20, true], [35, false]]) {
      main.position.copy(bot.position).add(new THREE.Vector3(0, 1.6, distance));
      main.rotation.y = Math.PI;
      main.updateMatrixWorld();
      // The simulation samples the old camera just before a rapid turn.
      for (let i = 0; i < 10; i++) {
        bot.position.x += 0.025;
        spare.update(1 / 60, bot);
      }
      assert(spare._hidden && !spare._occHidden && !spare._footLockOn);
      spare._occFrames = 0;
      occlusion._tick = skip ? 0 : 1;
      const sampled = poses.callCount(), rays = clear.callCount();
      const time = spare.mixer.time + spare._lodAcc;
      main.rotation.y = 0;
      main.updateMatrixWorld();
      occlusion.update();
      assert.equal(clear.callCount() - rays, skip ? 0 : 1);
      assert(!spare._hidden && !spare._occHidden, 'first visible frame still uses the offscreen pose');
      assert.equal(spare._matrixFrame, spare._frame);
      assert.equal(spare._footLockOn, distance === 20);
      scope.position.copy(main.position);
      scene._botDrawFrame = distance;
      collect(scene, scope);
      collect(scene, main);
      scene._botDrawFrame = undefined;
      assert.equal(poses.callCount(), sampled + 1);
      assert(Math.abs(spare.mixer.time - time) < 1e-8, 'animation advanced twice');
    }
  });

  await t.test('32:9 edges keep a visible pose through max FOV and sprint without repeated reveals', t => {
    game.bots = [bot];
    t.mock.method(occlusion, '_blocked', () => false);
    const calls = t.mock.method(spare, 'updatePose').mock;
    const refreshes = t.mock.method(main, 'updateWorldMatrix').mock;
    for (const [side, hfov] of [[-1, 120], [1, 128]]) {
      main.aspect = 16 / 9;
      main.fov = FPCamera.prototype.vfov(hfov, main.aspect);
      main.updateProjectionMatrix();
      // Fix the root at 98% of the distance to either edge after widening.
      main.position.copy(bot.position).add(new THREE.Vector3(-side * 20, 1.6, 10 * main.projectionMatrix.elements[0] / 0.98));
      main.updateMatrixWorld();
      spare.update(1 / 60, bot);
      assert(spare._hidden && !spare._occHidden);
      const before = calls.callCount();
      occlusion.update();
      assert.equal(calls.callCount(), before, 'off-camera actor was reevaluated');
      main.aspect = 32 / 9;
      main.updateProjectionMatrix();
      assert(Math.abs(bot.position.clone().project(main).x - side * 0.98) < 1e-6);
      occlusion.update();
      assert(!spare._hidden && spare._footLockOn, 'visible ultrawide body skipped IK at ' + hfov);
      for (let i = 0; i < 6; i++) {
        spare.update(1 / 60, bot);
        occlusion.update();
        assert(!spare._hidden && spare._footLockOn);
      }
      assert.equal(calls.callCount() - before, 7, 'expected one reveal and six regular updates');
      assert.equal(refreshes.callCount(), 0, 'actor recomputed the current shared eye');
    }
    main.position.set(0, 0, 60);
    main.aspect = 1;
    main.fov = 90;
    main.updateProjectionMatrix();
    main.updateMatrixWorld();
  });

  await t.test('the first draw reuses only the sampled body, never a changed root or prop', t => {
    const scene = new THREE.Scene(), main = new THREE.PerspectiveCamera(90);
    const game = { frame: 101, renderer: { scene, camera: main } };
    const actor = tpl.instance(1), prop = new THREE.Group();
    const b = { game, position: new THREE.Vector3(), velocity: new THREE.Vector3(), alive: true, yaw: 0, pitch: 0, crouch: 0 };
    actor.root.add(prop);
    scene.add(actor.root);
    actor.onSpawn(b);
    const passes = t.mock.method(actor.model, 'updateMatrixWorld').mock;
    function draw(expectBody) {
      ++prop.position.x; // A carried object can move after the final pose.
      const before = passes.callCount();
      scene._botDrawFrame = game.frame;
      try { collect(scene, main); } finally { scene._botDrawFrame = undefined; }
      assert.equal(passes.callCount() - before, Number(expectBody));
      const matrices = [];
      actor.root.traverse(o => matrices.push(o.matrixWorld.clone()));
      THREE.Group.prototype.updateMatrixWorld.call(actor.root, true);
      let n = 0;
      actor.root.traverse(o => assert(o.matrixWorld.equals(matrices[n++]), o.name + ' stale'));
    }
    main.position.set(0, 1.6, 5);
    main.updateMatrixWorld();
    actor.update(1 / 60, b);
    draw(false);
    game.frame++;
    actor.update(1 / 60, b);
    actor.root.position.x += 1;
    draw(true);
    game.frame++;
    main.position.z = -35;
    main.updateMatrixWorld();
    actor.update(1 / 60, b);
    assert(actor._hidden);
    draw(true);
    main.position.z = 35;
    main.updateMatrixWorld();
    scene._botDrawFrame = game.frame;
    try { actor.updatePose(b); } finally { scene._botDrawFrame = undefined; }
    assert(!actor._hidden);
    draw(false);
    // Recycle either a drawn or merely posed actor without advancing the game clock.
    actor.onSpawn(b);
    draw(true);
    game.frame++;
    actor.update(1 / 60, b);
    actor.onSpawn(b);
    draw(true);
  });

  await t.test('held turns carry drawn locals, including the shadow skin, until reveal or respawn', t => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(90);
    const game = { frame: 1, renderer: { scene, camera } };
    const actor = tpl.instance(1), b = new Bot(game, 1);
    b.model = actor;
    scene.add(actor.root);
    const hips = t.mock.method(actor.bones.hips, 'updateMatrix').mock;
    const proxy = actor.model.getObjectByName('shadowProxy');
    const skin = actor._geoLod.parts.find(([mesh]) => mesh.isSkinnedMesh)[0];
    function draw(recompose) {
      const before = hips.callCount();
      scene._botDrawFrame = game.frame;
      try { collect(scene, camera); } finally { scene._botDrawFrame = undefined; }
      assert.equal(hips.callCount() > before, recompose, 'unexpected local composition on frame ' + game.frame);
      // Reconstruct the expected world without priming the next frame's cache.
      const m = new THREE.Matrix4();
      actor.root.traverse(o => {
        m.compose(o.position, o.quaternion, o.scale).premultiply(o.parent.matrixWorld);
        assert(m.equals(o.matrixWorld), 'stale ' + o.name);
      });
      for (const mesh of [skin, proxy]) {
        assert.equal(mesh.bindMode, THREE.AttachedBindMode);
        assert(mesh.bindMatrixInverse.equals(m.copy(mesh.matrixWorld).invert()), mesh.name);
      }
    }
    camera.position.z = 20;
    camera.updateMatrixWorld();
    b.spawn(new THREE.Vector3(), 0);
    actor.update(0, b);
    draw(false);
    camera.position.z = -20;
    camera.updateMatrixWorld();
    game.frame++;
    actor.update(0.1, b); // A hidden mixer sample, with no draw.
    assert(actor._hidden);
    const sampled = actor.mixer.time;
    b.yaw = 2;
    for (const first of [true, false]) {
      game.frame++;
      const heading = actor.root.quaternion.clone();
      b.position.x += 0.03;
      actor.update(1 / 60, b);
      assert(!actor.root.quaternion.equals(heading));
      assert.equal(actor.mixer.time, sampled);
      draw(first); // Only the second hold has a previously drawn pose.
    }
    camera.position.z = 20;
    camera.updateMatrixWorld();
    new BotOcclusion(game)._setHidden(b, false);
    assert(!actor._hidden && actor.mixer.time > sampled);
    draw(false); // Same frame as the held draw.
    b.spawn(new THREE.Vector3(3, 1, -2), -1);
    actor.update(0, b);
    assert(actor.root.position.equals(b.position));
    draw(false);
  });

  await t.test('normal falls are ready on spawn and only a forced legacy pose binds downed', t => {
    const actor = tpl.instance(1);
    const calls = t.mock.method(actor.mixer, 'clipAction').mock;
    for (const mode of ['clip', 'topple', 'downed']) {
      actor.onSpawn(bot);
      actor.playUpper('reload');
      actor.forceDeathMode = mode;
      actor._startDeath(bot);
      assert.equal(calls.callCount(), mode === 'downed' ? 1 : 0);
    }
    assert.equal(actor.dying.poses[0], actor.downedAction);
    assert.equal(actor.downedAction, actor.mixer.existingAction(tpl.downed));
    assert.equal(calls.callCount(), 1);
  });

  await t.test('movement weights stay local and missing crouch cycles share the walk stride', () => {
    const partial = Object.create(tpl);
    partial.mocap = { ...tpl.mocap, crouch: {} };
    const a = partial.instance(1), b = partial.instance(1);
    a.gaitPhase = b.gaitPhase = 0.25;
    for (const angle of [-0.7, 0.9, 2.1, -2.8]) {
      for (const actor of [a, b]) {
        actor.velRel = angle;
        actor._travel = 0.03;
        actor._animate(1 / 60, { crouch: actor === a ? 0.5 : 0 }, 0.8);
      }
      assert.equal(a.gaitPhase, b.gaitPhase);
      assert.deepEqual(a.mocapActions.map(m => m.w), b.mocapActions.map(m => m.w));
    }
  });

  await t.test('faded bot layers skip track evaluation and reactivate on the next crouch', t => {
    const actor = tpl.instance(0), stance = { crouch: 1 };
    actor._animate(1 / 60, stance, 0);
    const actions = [actor.lowerActions.crouchIdle, actor.upperActions.aimCrouch];
    for (const action of actions) assert(action.getEffectiveWeight() > 0);
    stance.crouch = 0;
    for (let i = 0; i < 72; i++) actor._animate(1 / 60, stance, 0);
    const probes = actions.map(a => t.mock.method(a._interpolants[0], 'evaluate').mock);
    actor._animate(1 / 60, stance, 0);
    assert.deepEqual(probes.map(p => p.callCount()), [0, 0]);
    stance.crouch = 1;
    actor._animate(1 / 60, stance, 0);
    assert.deepEqual(probes.map(p => p.callCount()), [1, 1]);
  });

  await t.test('ending bot fades preserves the pose through standing and crouching again', () => {
    // Both actors use the same idle clips. The player keeps the entire fade.
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const hz of [15, 60, 120]) {
      const actor = tpl.instance(0), reference = tpl.instance(0, { player: true });
      for (let i = 0; i < 3.5 * hz; i++) {
        const stance = { crouch: +(i < hz / 2 || i >= 2 * hz) };
        for (const ch of [actor, reference]) {
          ch._animate(1 / hz, stance, 0);
          ch.root.updateMatrixWorld(true);
        }
        if (i === 2 * hz - 1) {
          assert.equal(actor.lowerActions.crouchIdle.getEffectiveWeight(), 0);
          assert(reference.lowerActions.crouchIdle.getEffectiveWeight() > 0);
        }
        for (const key of ['hips', 'head', 'lHand', 'rHand', 'lFoot', 'rFoot']) {
          a.setFromMatrixPosition(actor.bones[key].matrixWorld);
          b.setFromMatrixPosition(reference.bones[key].matrixWorld);
          assert(a.distanceTo(b) < 1e-6, key + ' diverged at ' + hz + ' Hz, frame ' + i);
        }
      }
    }
  });

  await t.test('pose restoration skips unchanged bones and reverses even tiny edits exactly', t => {
    const actor = tpl.instance(0);
    actor._animate(1 / 60, { crouch: 0 }, 0);
    actor._saveProc();
    const { hips, spine, head } = actor.bones;
    const position = hips.position.clone(), rotation = spine.quaternion.clone();
    const unchanged = t.mock.method(head.quaternion, 'copy').mock;
    hips.position.y -= 0.2;
    spine.rotateX(1e-9);
    assert(!spine.quaternion.equals(rotation));
    actor._restoreProc();
    assert(hips.position.equals(position) && spine.quaternion.equals(rotation));
    assert.equal(unchanged.callCount(), 0);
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
  await t.test('draw collection skips only bone branches and still animates those joints', () => {
    for (const template of [tpl, fallback]) {
      const actor = template.instance(1), visible = new Set();
      actor.model.traverseVisible(o => visible.add(o));
      const skipped = [];
      actor.model.traverse(o => {
        if (visible.has(o)) return;
        assert(o.isBone, 'lost attachment ' + o.name);
        skipped.push(o);
      });
      assert(skipped.length > 0 && visible.has(actor.lArmBand) && visible.has(actor.rArmBand));
      const joint = skipped.find(o => o === actor.bones.lHand);
      assert(joint, 'hand branch still visited');
      actor.root.updateMatrixWorld(true);
      const before = joint.matrixWorld.clone();
      actor.bones.lFore.rotateY(0.3);
      actor.root.updateMatrixWorld();
      assert(!joint.matrixWorld.equals(before));
      assert(joint.matrixWorld.equals(new THREE.Matrix4().multiplyMatrices(joint.parent.matrixWorld, joint.matrix)));
    }
  });
  await t.test('only static body leaves cache local transforms, and they follow their parents', () => {
    for (const template of [tpl, fallback]) {
      const actor = template.instance(1), local = new THREE.Matrix4(), world = new THREE.Matrix4();
      const fixed = [];
      actor.model.traverse(o => {
        if (o.matrixAutoUpdate) return;
        assert(!o.children.length && (o.isMesh || o.isBone) && o.matrixWorldAutoUpdate);
        assert(!Object.values(actor.bones).includes(o) && !template.animatedNodes.has(o.name));
        fixed.push(o);
      });
      assert(fixed.includes(actor.lArmBand) && fixed.some(o => o.name === 'shadowProxy'));
      actor.root.position.set(3, 4, -1);
      actor.bones.lArm.rotateX(0.4);
      actor.root.updateMatrixWorld(true);
      for (const o of fixed) {
        local.compose(o.position, o.quaternion, o.scale);
        assert(o.matrixWorld.equals(world.multiplyMatrices(o.parent.matrixWorld, local)), o.name);
      }
    }
  });
  for (const [mesh, , lo] of other._geoLod.parts) assert(draws.get(mesh) === lo);
});

// node --test tools/perf/rematch_resources.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, Matrix4, Skeleton, Vector3 } from 'three';
import { BotOcclusion } from '../../src/render/Occlusion.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { PlayerBody } from '../../src/game/PlayerBody.js';
import { Match } from '../../src/game/Match.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { lodReady } from '../../src/render/Lod.js';
import { inputFixture } from '../qa/input_fixture.mjs';

async function characterGame(tactical = true, ids = ['m4']) {
  const { g } = await inputFixture(ids);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function body(name) {
    const data = await readFile(new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url));
    return loader.parseAsync(Uint8Array.from(data).buffer, '');
  }
  await lodReady;
  g.charTemplate = new CharacterTemplate(await body('soldier'), g.viewmodel.models, tactical ? await body('soldier_tac') : null);
  g.materials = { applyIndoor() {} };
  return g;
}

function skins(root) {
  const list = [];
  root.traverse(o => { if (o.isSkinnedMesh) list.push(o.skeleton); });
  return list;
}

for (const tactical of [true, false]) {
  test((tactical ? 'tactical' : 'fallback') + ' body shares identical skin uploads within one actor', async () => {
    const g = await characterGame(tactical);
    const template = g.charTemplate, player = new PlayerBody(g).ch, bot = template.instance(1);
    const parts = skins(player.root), skin = parts[0], other = skins(bot.root)[0];
    assert(parts.length > 2 && parts.every(s => s === skin), 'body and shadow must share one skin');
    assert(other !== skin && other.bones[0] !== skin.bones[0], 'actors must own independent poses');

    // Compare to Three's unmodified, per-mesh skeleton clones over the same animated pose.
    const reference = clone(template.scene), expected = skins(reference);
    reference.position.copy(player.model.position);
    reference.quaternion.copy(player.model.quaternion);
    reference.scale.copy(player.model.scale);
    for (const s of [skin, other, ...expected]) s.computeBoneTexture();
    const mixers = [reference, player.model].map(root => new AnimationMixer(root));
    for (const mixer of mixers) mixer.clipAction(template.clips.get('aim_idle')).play();
    for (const time of [0, 0.16, 0.42]) {
      for (const mixer of mixers) mixer.setTime(time);
      reference.updateMatrixWorld(true);
      player.root.updateMatrixWorld(true);
      skin.update();
      for (const s of expected) {
        s.update();
        assert.deepEqual(skin.boneTexture.image.data, s.boneTexture.image.data);
      }
    }
    const pose = skin.boneMatrices.slice();
    bot.bones.lArm.rotateX(0.5);
    bot.root.updateMatrixWorld(true);
    other.update();
    assert.notDeepEqual(other.boneMatrices, pose);
    assert.deepEqual(skin.boneMatrices, pose);
    for (const s of [skin, other, ...expected]) s.dispose();

    // Same bone count alone is insufficient for sharing. Change only the
    // order on one mesh and only the inverse bind matrices on another.
    template.scene = clone(template.scene);
    const altered = skins(template.scene);
    altered[1].bones.reverse();
    altered[2].boneInverses = altered[2].boneInverses.slice().reverse();
    const mixed = skins(template.instance(0).root);
    assert(mixed[0] !== mixed[1] && mixed[0] !== mixed[2]);
    assert(mixed[0] === mixed[3]);
  });
}

test('one bot palette per completed draw traversal, even across a same-tick reveal', async t => {
  const g = await characterGame(), { scene, camera } = g.renderer;
  g.charTemplate.camera = camera;
  const b = g.addBot(1), model = b.model, skin = skins(model.root)[0];
  const shadow = model.root.getObjectByName('shadowProxy').skeleton;
  assert(skin === shadow);
  const { uploadRing } = await import('../../src/render/UploadRing.js');
  const enabled = uploadRing.enabled;
  t.after(() => { uploadRing.enabled = enabled; skin.dispose(); });
  uploadRing.enabled = false;
  const original = t.mock.method(Skeleton.prototype, 'update').mock;
  const expected = new Matrix4();
  function verify() {
    const data = new Float32Array(skin.bones.length * 16);
    skin.bones.forEach((bone, i) => expected.multiplyMatrices(bone.matrixWorld, skin.boneInverses[i]).toArray(data, i * 16));
    assert.deepEqual(skin.boneMatrices.subarray(0, data.length), data);
  }
  function draw() {
    scene._botDrawFrame = g.frame;
    try {
      const count = original.callCount();
      scene.updateMatrixWorld(true);
      shadow.update(); // May be the first pass to use this skin.
      skin.update();
      if (!skin.boneTexture) skin.computeBoneTexture();
      const texture = skin.boneTexture, version = texture.version;
      scene.updateMatrixWorld(true);
      skin.update();
      assert.equal(original.callCount(), count + 1);
      assert(skin.boneTexture === texture && texture.version === version);
      assert(skin.boneMatrices === texture.image.data);
      verify();
    } finally { scene._botDrawFrame = undefined; }
  }

  camera.position.set(0, 1.6, 20);
  camera.updateMatrixWorld();
  g.frame = 1;
  b.spawn(new Vector3(), 0);
  model.update(0, b);
  draw();
  const old = skin.boneMatrices.slice(), first = skin.boneTexture;
  const visibility = new BotOcclusion(g);
  visibility._setHidden(b, true);
  b.position.x = 0.1;
  g.frame++;
  model.update(1 / 60, b);
  assert(model._hidden && b.getHitboxes().length);
  draw();
  assert.notDeepEqual(skin.boneMatrices, old);
  uploadRing.enabled = true;
  const moves = uploadRing.stats.bone;
  visibility._setHidden(b, false);
  assert(!model._hidden);
  draw();
  assert(skin.boneTexture !== first);
  const n = uploadRing.size, slots = [first, skin.boneTexture], disposals = Array(n).fill(0);
  for (let i = 2; i <= 3 * n + 1; i++) {
    if (i === n) slots.forEach((texture, j) =>
      texture.addEventListener('dispose', () => disposals[j]++));
    g.frame++;
    b.position.x += 0.02;
    model.update(1 / 60, b);
    draw();
    if (i < n) slots.push(skin.boneTexture);
    else assert(skin.boneTexture === slots[i % n], 'rotated to an unexpected texture');
  }
  assert.equal(new Set(slots.map(t => t.source)).size, n);
  assert.equal(uploadRing.stats.bone, moves + 3 * n + 1);
  assert(disposals.every(x => x === 0));
  skin.dispose();
  assert(disposals.every(x => x === 1), 'release each ring slot exactly once');
  draw(); // Same tick, recreated texture.
  b.spawn(new Vector3(2, 1, -4), 1);
  model.update(0, b);
  draw();
  const count = original.callCount();
  for (let i = 0; i < 2; i++) {
    model.bones.hips.rotateX(0.1);
    scene.updateMatrixWorld(true);
    skin.update();
    verify();
  }
  assert.equal(original.callCount(), count + 2, 'independent renders cannot reuse the game tick');
});

test('rematches release both bot rigs and loose props while keeping shared assets', async () => {
  const g = await characterGame();
  g.level.spawns = {};
  g.settings.botCount = 1;
  g.hud.banner = g.spawnPlayer = g.spawnBot = () => {};
  const match = g.match = new Match(g);
  const scene = g.renderer.scene;
  match.start('tdm');
  const sceneSize = scene.children.length;
  for (let round = 0; round < 2; round++) {
    const bot = g.bots[0], models = [bot.model, bot.spareModel];
    // Model the interval after a respawn when both bodies are still in the scene.
    assert(!bot.spareModel.root.parent);
    scene.add(bot.spareModel.root);
    const owned = new Set(), shared = new Set(), detached = [];
    for (const model of models) {
      model.attachWeapon({ weapon: g.inventory[0] });
      model._dropMag(bot);
      assert.equal(model.magsDropped.length, 1);
      detached.push(model.root, model.weaponObj, model.magsDropped[0].obj);
      owned.add(model.lArmBand.geometry);
      model.root.traverse(o => {
        if (!o.isMesh) return;
        if (!owned.has(o.geometry)) shared.add(o.geometry);
        for (const m of [o.material].flat()) shared.add(m);
        // Exercise the same lazy bone texture allocation as the renderer.
        if (o.isSkinnedMesh) {
          const skeleton = o.skeleton;
          if (!skeleton.boneTexture) skeleton.computeBoneTexture();
          owned.add(skeleton.boneTexture);
        }
      });
    }
    assert.equal(owned.size, 2 * models.length, 'one armband geometry and one bone texture per actor');
    // A fallen character's prop and debug objects can be direct scene children.
    scene.add(bot.model.weaponObj);
    bot.model.debugHitboxes(scene, bot);
    detached.push(bot.model._dbg);
    for (const mesh of bot.model._dbg.children) {
      owned.add(mesh.geometry);
      owned.add(mesh.material);
    }
    const releases = new Map();
    for (const resource of [...owned, ...shared]) {
      resource.addEventListener('dispose', () => releases.set(resource, (releases.get(resource) ?? 0) + 1));
    }
    match.start('tdm');
    for (const resource of owned) assert.equal(releases.get(resource), 1, resource.type + ' disposal count');
    for (const resource of shared) assert(!releases.has(resource), 'disposed a shared ' + resource.type);
    for (const object of detached) assert.ok(object.parent === null, 'stale model or loose prop');
    assert.equal(scene.children.length, sceneSize);
    assert.ok(g.bots[0] !== bot, 'rematch retained a bot from the old roster');
  }
});

test('settled bot retains its bone texture until moved, sinking or reused', async () => {
  const g = await characterGame(),
    { scene, camera } = g.renderer;
  g.charTemplate.camera = camera;
  const bot = g.addBot(1),
    actor = bot.model,
    skin = skins(actor.root)[0];
  const dt = 1 / 30;
  g.frame = 0;
  bot.spawn(new Vector3(0, 0, -4), 0);
  actor.update(dt, bot);
  bot.alive = false;
  const expected = new Matrix4(),
    data = new Float32Array(skin.bones.length * 16);
  function draw() {
    scene._botDrawFrame = ++g.frame;
    try {
      scene.updateMatrixWorld(true);
      skin.update();
      if (!skin.boneTexture) skin.computeBoneTexture();
      skin.bones.forEach((b, i) =>
        expected.multiplyMatrices(b.matrixWorld, skin.boneInverses[i]).toArray(data, i * 16)
      );
      assert.deepEqual(skin.boneMatrices.subarray(0, data.length), data);
      return skin.boneTexture.version;
    } finally {
      scene._botDrawFrame = undefined;
    }
  }
  for (let i = 0; i < 150 && !actor.dying?.still; i++) {
    actor.update(dt, bot);
    draw();
  }
  assert(actor.dying.still);
  const frozen = draw();
  for (let i = 0; i < 30; i++) {
    actor.update(dt, bot);
    assert.equal(draw(), frozen);
  }
  scene.position.x += 0.2;
  assert(draw() > frozen);
  const shifted = draw();
  assert.equal(draw(), shifted);
  actor.deadTime = actor.constructor.CORPSE_TIME;
  actor.update(dt, bot);
  assert(draw() > shifted);
  const sinking = draw();
  actor.onSpawn(bot);
  assert(draw() > sinking);
});

test('detached props age once per actor tick and retire with their owner or model', async () => {
  const g = await characterGame(true, ['scar', 'm4']);
  const bot = g.addBot(1), dt = 1 / 60;
  bot.pickLoadout = () => {};
  bot.weapon = g.inventory[0];
  bot.spawn(bot.position.set(0, 0, -4), 0);
  const body = bot.model;
  body.attachWeapon(bot);
  body.update(dt, bot);
  body._dropMag(bot);
  const [drop] = body.magsDropped;
  const mesh = obj => obj.getObjectByProperty('isMesh', true);
  let disposed = 0;
  for (const resource of [mesh(drop.obj).geometry, ...[mesh(drop.obj).material].flat()]) {
    resource.addEventListener('dispose', () => disposed++);
  }
  body.update(dt, bot);
  assert.equal(drop.t, dt);
  body._occHidden = true;
  body.update(dt, bot);
  assert.equal(drop.t, 2 * dt, 'a skipped pose froze the detached prop');
  body._occHidden = false;
  body.updatePose(bot);
  assert.equal(drop.t, 2 * dt, 'reveal advanced the detached prop twice');
  bot.alive = false;
  for (let i = 0; i < 240; i++) bot.update(dt);
  assert(Math.abs(drop.t - 242 * dt) < 1e-6);
  assert(drop.rest && drop.alive && drop.obj.visible && drop.obj.parent === g.renderer.scene);

  bot.spawn(bot.position, 0);
  assert(bot.corpse === body);
  const active = bot.model;
  active.attachWeapon(bot);
  active._dropMag(bot);
  const [old] = active.magsDropped;
  bot.weapon = g.inventory[1];
  active.attachWeapon(bot);
  assert(!old.alive && !old.obj.visible && !old.obj.parent);
  active._dropMag(bot);
  const [next] = active.magsDropped;
  assert(next !== old && mesh(next.obj).geometry === mesh(active.mag).geometry);

  // A second death keeps both actors ticking until the first leaves the scene.
  bot.alive = false;
  for (let i = 0; i < 360; i++) bot.update(dt);
  assert(!bot.corpse && !body.root.parent);
  assert(!drop.alive && !drop.obj.visible && !drop.obj.parent);
  assert(next.alive && next.obj.visible && next.obj.parent === g.renderer.scene);

  bot.weapon = g.inventory[0];
  bot.spawn(bot.position, 0);
  assert(bot.model === body);
  body.attachWeapon(bot);
  body._dropMag(bot);
  assert(body.magsDropped[0] === drop && drop.alive && drop.obj.parent === g.renderer.scene);
  assert.equal(disposed, 0, 'clones borrow cached geometry and materials');
});

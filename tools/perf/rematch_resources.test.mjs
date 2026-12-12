// node --test tools/perf/rematch_resources.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Match } from '../../src/game/Match.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { lodReady } from '../../src/render/Lod.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('rematches release both bot rigs and loose props while keeping shared assets', async () => {
  const { g } = await inputFixture(['m4']);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function body(name) {
    const data = await readFile(new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url));
    return loader.parseAsync(Uint8Array.from(data).buffer, '');
  }
  await lodReady;
  g.charTemplate = new CharacterTemplate(await body('soldier'), g.viewmodel.models, await body('soldier_tac'));
  g.materials = { applyIndoor() {} };
  g.level.spawns = {};
  g.settings.botCount = 1;
  g.hud.banner = g.spawnPlayer = g.spawnBot = () => {};
  const match = g.match = new Match(g);
  const scene = g.renderer.scene;
  match.start('tdm');
  const sceneSize = scene.children.length;
  for (let round = 0; round < 2; round++) {
    const bot = g.bots[0], models = [bot.model, bot.spareModel];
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
    assert(owned.size > models.length);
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
    for (const object of detached) assert.equal(object.parent, null, 'stale model or loose prop');
    assert.equal(scene.children.length, sceneSize);
    assert.notEqual(g.bots[0], bot);
  }
});

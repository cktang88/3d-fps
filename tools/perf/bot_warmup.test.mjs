// node --test tools/perf/bot_warmup.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { lodReady, lodStats } from '../../src/render/Lod.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('all bot loadouts reuse prepared geometry and the first respawn reuses its spare body', async () => {
  const ids = Bot.modelKeys.map((key) => Object.keys(WEAPONS).find((id) => WEAPONS[id].model === key));
  const { g } = await inputFixture(ids);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function body(name) {
    const data = await readFile(new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url));
    return loader.parseAsync(Uint8Array.from(data).buffer, '');
  }
  await lodReady;
  g.charTemplate = new CharacterTemplate(await body('soldier'), g.viewmodel.models, await body('soldier_tac'));
  g.materials = { applyIndoor() {} };
  let loads = 0, starts = 0;
  g.gunModels = { async loadRest() { loads++; } };
  g.hud.show = () => {};
  g.match.start = () => { assert(g._rigsReady); starts++; };
  const before = lodStats.n;
  const children = g.renderer.scene.children.slice();
  const loading = g._prepareRigs();
  assert.equal(g._prepareRigs(), loading, 'menu started duplicate preparation');
  const match = g.startMatch('tdm');
  assert.equal(starts, 0, 'started before model preparation finished');
  await Promise.all([loading, match]);
  assert.equal(loads, 1);
  assert.equal(starts, 1);
  assert(lodStats.n > before, 'warmup did not prepare any geometry');
  assert.deepEqual(g.renderer.scene.children, children, 'menu attached a temporary rig');
  assert.equal(g.charTemplate.scene.getObjectByName('shadowProxy'), undefined);
  const warmed = lodStats.n;
  const bot = g.addBot(1);
  assert.equal(lodStats.n, warmed, 'first active or spare body built geometry during play');
  assert.equal(g._prepareRigs(), loading, 'preparation restarted after Play');
  assert.equal(loads, 1);
  const active = bot.model, spare = bot.spareModel;
  const shadow = model => model.model.getObjectByName('shadowProxy').geometry;
  assert.ok(shadow(active) === shadow(spare), 'spare body duplicated shadow geometry');
  assert.ok(!spare.root.parent, 'detached spare should skip world traversal');
  assert.equal(spare.root.visible, false);
  const prepared = lodStats.n;
  for (const model of [active, spare]) {
    for (const weapon of g.inventory) {
      model.attachWeapon({ weapon });
      assert(model.weaponObj, weapon.id + ' missing on body');
      assert.equal(lodStats.n, prepared, weapon.id + ' built geometry at first use');
    }
  }
  assert.ok(active.weaponObj !== spare.weaponObj, 'active and spare models share a prop instance');
  active.deadTime = 1;
  active.root.visible = true;
  bot.spawn(new Vector3(), 0);
  assert.ok(bot.corpse === active, 'respawn discarded the previous body');
  assert.ok(bot.model === spare, 'respawn rebuilt the spare body');
  assert.ok(spare.root.parent === g.renderer.scene, 'respawn did not attach the prepared body');
  assert.equal(bot.model.root.visible, true);
  assert.equal(lodStats.n, prepared);

  // A generic placeholder can lack the moving part on the previous visual.
  // Its first and last contact must use the same default anchor.
  await g.charTemplate.prepareBotModels(['shotgun', 'vss']);
  spare.attachWeapon({ weapon: g.inventory.find(w => w.id === 'vss') });
  assert.ok(spare.mag && spare.magGrabLocal);
  bot.weapon = g.inventory.find(w => w.id === 'm4');
  spare.attachWeapon(bot);
  assert.ok(spare.weaponObj && !spare.mag && !spare.magHome && !spare.magGrabLocal);
  bot.weapon.ammo--;
  assert.ok(bot.weapon.reload());
  spare.update(1 / 60, bot);
  assert.deepEqual(spare._reloadKeys[1].p, spare._reloadKeys[6].p);
  assert.equal(lodStats.n, prepared);

  // The permanent night sky has no direct light. Exercise the same
  // templates without creating depth geometry for bodies or weapons.
  g.charTemplate.sunShadows = false;
  await g.charTemplate.prepareBotModels(Bot.modelKeys);
  const night = g.charTemplate.instance(1);
  assert(!night.model.getObjectByName('shadowProxy'));
  for (const weapon of g.inventory) {
    night.attachWeapon({ weapon });
    assert(night.weaponObj);
    assert(!night.weaponObj.getObjectByName('shadowProxy'));
    let color = 0;
    night.weaponObj.traverseVisible(o => { if (o.isMesh && o.layers.mask === 1) color++; });
    assert(color > 0, weapon.id);
  }
});

test('Range parks late bot geometry between batches and Play resumes the same work', { timeout: 5000 }, async () => {
  const { g } = await inputFixture(['m4', 'p226']);
  const models = Promise.withResolvers(), batches = [], starts = [];
  let loads = 0;
  g.gunModels = { src: { m4a1: {}, ak47: {}, vss: {} }, loadRest() { loads++; return models.promise; } };
  g.charTemplate = Object.assign(Object.create(CharacterTemplate.prototype), {
    scene: new Group(), gunModels: g.gunModels,
    prepareBotProp(key) {
      batches.push(key);
      this.botProps.set(key, { src: this.gunModels.src[key] });
      if (batches.length === 1) g.startMatch('range');
    },
  });
  g.hud.show = () => {};
  g.match.start = key => {
    starts.push(key);
    g.mode.range = key === 'range' ? {} : null;
  };
  const warm = g._prepareRigs();
  assert.equal(g.startMatch('range'), undefined);
  models.resolve();
  await warm;
  assert.ok(!g._rigsReady && !g._rigsLoading && !g.charTemplate.botProps);

  // Leaving starts the batches again. Re-enter between two props.
  g.started = false;
  g.paused = true;
  g.mode.range = null;
  g.menu = { isOpen: true, page: 'home' };
  g.update(1 / 60);
  await g._rigsLoading;
  assert.deepEqual(batches, ['m4a1']);
  assert.ok(!g._rigsReady && !g._rigsLoading);

  const abort = new AbortController();
  const play = g.startMatch('tdm', abort.signal);
  abort.abort();
  await assert.rejects(play, { name: 'AbortError' });
  await g._rigsLoading;
  assert.deepEqual(batches, ['m4a1'], 'cancelled launch kept preparing during practice');
  assert.equal(g.startMatch('range'), undefined);
  await g.startMatch('ffa');
  assert.ok(g._rigsReady);
  assert.equal(loads, 1, 'restarted the model grace period');
  assert.deepEqual(batches, ['m4a1', 'ak47', 'vss']);
  assert.deepEqual(starts, ['range', 'range', 'range', 'ffa']);
});

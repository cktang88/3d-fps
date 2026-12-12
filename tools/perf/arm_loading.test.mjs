// node --test tools/perf/arm_loading.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Assets } from '../../src/core/Assets.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { ViewModel } from '../../src/game/weapons/ViewModel.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from '../qa/input_fixture.mjs';

const asset = path => readFile(new URL('../../public/assets/' + path, import.meta.url));
const manifest = await asset('models/fp/manifest.json');
const { ids } = JSON.parse(manifest);

async function fixture(t, body = manifest, failures = []) {
  const { g, equip } = await inputFixture([]);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async path => path.endsWith('manifest.json')
    ? new Response(body, { status: body === null ? 404 : 200 })
    : new Response(await asset('anims/fp_rifle_anims.json')));
  const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const models = new GunModels({
    async model(key, path) {
      calls.push(key);
      if (failures.includes(key)) return null;
      return loader.parseAsync(Uint8Array.from(await asset(path)).buffer, '');
    },
  });
  const arms = () => calls.filter(key => key.startsWith('arms_')).sort();
  function checkRigs() {
    const view = g.viewmodel = new ViewModel(g, models);
    assert(view.reloadArms && view.reloadClips.size, 'missing shared animation donor');
    for (const id of ['m4', 'p226']) {
      const w = new Weapon(id, WEAPONS[id].defaults, g.player);
      g.inventory = [w];
      equip();
      g.update(1 / 60);
      const rig = view.rig;
      if (models.fp[w.stats.model]) assert(rig.fp?.mesh?.isSkinnedMesh);
      else assert(rig.leftArm && rig.rightArm && rig.arms.parent === rig.root, 'missing static arms for ' + id);
    }
  }
  return { g, models, arms, calls, checkRigs };
}

const priority = ['m4a1', 'p226'];
test('complete manifest skips both static arm downloads at startup and during streaming', async t => {
  const { models, arms, calls, checkRigs } = await fixture(t);
  await models.load(priority);
  assert.deepEqual(arms(), ['arms_reload']);
  assert.deepEqual(Object.keys(models.fp).sort(), priority);
  checkRigs();
  await models.loadRest();
  assert(models.has(ids));
  assert(!calls.some(k => k.startsWith('gun_') && k !== 'gun_optics'));
  assert.deepEqual(arms(), ['arms_reload']);
});

test('Play waits for bot models and the current choice, leaving unused downloads in the background', async t => {
  const { g, models, calls } = await fixture(t);
  await models.load(priority);
  g.gunModels = models;
  g.viewmodel = new ViewModel(g, models);
  const lo = g.settings.loadout = { primary: 'm4', secondary: 'p226', attachments: {} };
  g.hud.show = g.audio.click = () => {};
  g.buildLoadout();
  const bot = Promise.withResolvers(), optional = Promise.withResolvers();
  const load = models.assets.model;
  models.assets.model = async (key, path) => {
    if (key === 'fp_ak47') await bot.promise;
    if (key === 'fp_m1911') await optional.promise;
    return load(key, path);
  };
  let prepared = 0;
  g.charTemplate = { async prepareBotModels(keys) {
    assert.deepEqual(keys, Bot.modelKeys);
    assert.ok(models.has(keys));
    prepared++;
  } };
  const starts = [];
  g.match.start = () => starts.push(g.inventory[1].id);
  const preparing = g._prepareRigs();
  const first = g.startMatch('tdm');
  await models.ensure(ids.filter(k => k !== 'ak47' && k !== 'm1911'));
  assert.equal(prepared, 0);
  bot.resolve();
  await models.ensure(Bot.modelKeys);
  await new Promise(setImmediate);
  assert.deepEqual(starts, ['p226'], 'an unused model blocked Play');
  await Promise.all([preparing, first]);
  assert.ok(!models.has(['m1911']));

  // Superseding a selection must release Play even with its download stalled.
  lo.secondary = 'm1911';
  const cancelled = g.applyLoadoutChange();
  const waiting = g.startMatch('control');
  await new Promise(setImmediate);
  assert.equal(starts.length, 1);
  lo.secondary = 'p226';
  assert.equal(await g.applyLoadoutChange(), false);
  await new Promise(setImmediate);
  assert.deepEqual(starts, ['p226', 'p226'], 'Play kept waiting for the cancelled selection');
  await waiting;
  assert.equal(await cancelled, false);

  lo.secondary = 'm1911';
  const selected = g.applyLoadoutChange();
  const next = g.startMatch('ffa');
  await new Promise(setImmediate);
  assert.equal(starts.length, 2, 'the selected model should apply before spawning');
  optional.resolve();
  assert.equal(await selected, true);
  await Promise.all([next, models.loadRest()]);
  assert.deepEqual(starts, ['p226', 'p226', 'm1911']);
  assert.equal(prepared, 1);
  assert.equal(calls.filter(k => k === 'fp_m1911').length, 1);
  assert.ok(models.has(ids));
});

test('cancelling Play mid-response keeps a single download for retry', { timeout: 10000 }, async t => {
  const { g } = await inputFixture([]);
  const assets = new Assets({ capabilities: { getMaxAnisotropy: () => 1 } }, { quality: 2 });
  assets.manager.setURLModifier(path => new URL(path, 'https://game.test/').href);
  assets.manager.addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
  if (!globalThis.ProgressEvent) {
    globalThis.ProgressEvent = Event; // Three's file reader emits progress events in the browser.
    t.after(() => { delete globalThis.ProgressEvent; });
  }
  const bytes = await asset('models/fp/ak47.glb'), partial = Promise.withResolvers();
  const fetch = globalThis.fetch;
  let downloads = 0;
  t.mock.method(globalThis, 'fetch', async req => {
    if (String(req).startsWith('blob:')) return fetch(req);
    assert.equal(req.url, 'https://game.test/assets/models/fp/ak47.glb');
    downloads++;
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(bytes.subarray(0, 4096));
      partial.resolve(() => { controller.enqueue(bytes.subarray(4096)); controller.close(); });
    } }), { headers: { 'Content-Length': String(bytes.length) } });
  });
  g.gunModels = Object.assign(new GunModels(assets), { manifest: ['ak47'], fp: {}, _fpLoading: {} });
  g.charTemplate = { prepareBotModels() { assert.ok(g.gunModels.has(['ak47'])); } };
  const starts = [];
  g.hud.show = () => {};
  g.match.start = key => starts.push(key);
  const launch = new AbortController();
  const first = g.startMatch('tdm', launch.signal);
  const finish = await partial.promise;
  launch.abort();
  await assert.rejects(first, { name: 'AbortError' });
  const retry = g.startMatch('ffa');
  assert.deepEqual(starts, []);
  finish();
  await retry;
  assert.deepEqual(starts, ['ffa']);
  assert.equal(downloads, 1);
});

for (const [name, body, failed, poses] of [
  ['missing manifest', null, [], ['arms_pistol', 'arms_rifle']],
  ['invalid JSON', '{', [], ['arms_pistol', 'arms_rifle']],
  ['partial manifest', JSON.stringify({ ids: ids.filter(k => !['p226', 'm1911'].includes(k)) }), [], ['arms_pistol']],
  ['failed initial model', manifest, ['fp_m4a1'], ['arms_rifle']],
]) {
  test(name + ' loads each necessary static pose once', async t => {
    const { models, arms, checkRigs } = await fixture(t, body, failed);
    await models.load(priority);
    assert.deepEqual(arms(), [...poses, 'arms_reload'].sort());
    checkRigs();
  });
}

test('a failed startup fallback reports the unavailable selection', async t => {
  const { models } = await fixture(t, manifest, ['fp_m4a1', 'arms_rifle']);
  await assert.rejects(models.load(priority), /m4a1/);
  assert(!models.has(['m4a1']));
});

test('optional fallback failure keeps the selected pair usable', async t => {
  const partial = JSON.stringify({ ids: ids.filter(k => k !== 'm1911') });
  const { models, checkRigs } = await fixture(t, partial, ['arms_pistol']);
  await models.load(priority);
  assert(!models.has(['m1911']));
  checkRigs();
});

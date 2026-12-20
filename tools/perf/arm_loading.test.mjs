// node --test tools/perf/arm_loading.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Assets } from '../../src/core/Assets.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { Match } from '../../src/game/Match.js';
import { lodStats } from '../../src/render/Lod.js';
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
      if (models.armsRifle || models.armsPistol) assert.ok(view.reloadArms.parent === rig.root, 'fallback lost its warmup maps');
      else assert.ok(!view.reloadArms.parent);
      if (models.fp[w.stats.model]) assert(rig.fp?.mesh?.isSkinnedMesh);
      else assert(rig.leftArm && rig.rightArm && rig.arms.parent === rig.root, 'missing static arms for ' + id);
    }
  }
  return { g, models, arms, calls, checkRigs, equip };
}

test('the hidden animation donor only follows a full rig during its clip', async t => {
  const { g, models, equip } = await fixture(t);
  await models.load(['m24']);
  const view = g.viewmodel = new ViewModel(g, models);
  const w = new Weapon('m24', { ...WEAPONS.m24.defaults, laser: 'laser' }, g.player);
  g.inventory = [w];
  equip();
  const tick = n => { for (let i = 0; i < n; i++) g.update(1 / 60); };
  tick(60);
  const { rig, reloadArms } = view;
  assert.ok(!reloadArms.parent);
  // Moving a marker or reading an anchor shouldn't pose the entire avatar.
  const update = t.mock.method(rig.fp.mesh, 'updateMatrixWorld');
  w.laserOn = true;
  tick(1);
  assert.ok(view.beam.visible && view.worldPoint(rig.muzzle));
  assert.equal(update.mock.callCount(), 0);
  update.mock.restore();
  w.ammo = 0;
  assert.ok(w.reload());
  tick(3);
  assert.ok(reloadArms.parent === rig.root && !reloadArms.visible && rig.fpA0);
  tick(Math.ceil(w.stateDur * 60) + 30);
  assert.ok(!reloadArms.parent && !rig.fpA0);
});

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

test('preparing the roster skips every model outside it and the player slots', async t => {
  const { models, calls } = await fixture(t);
  await models.load(priority);
  await models.loadRest(Bot.modelKeys);
  const expected = new Set([...priority,...Bot.modelKeys]);
  assert.deepEqual(Object.keys(models.fp).sort(),[...expected].sort());
  for (const k of ids) assert.equal(calls.filter(c => c === 'fp_'+k).length,Number(expected.has(k)),k);
  await models.ensure(['awm','m1911']);
  assert(models.has(['awm','m1911']));
  await models.loadRest();
  for (const k of ids) assert.equal(calls.filter(c => c === 'fp_'+k).length,1,k);
});

test('Play waits for bot models and the current choice, skipping unused downloads', async t => {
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

test('a stalled bot visual can use the fallback without settling a player request', { timeout: 10000 }, async t => {
  const { g, models, calls } = await fixture(t);
  await models.load(priority);
  await models.ensure(ids.filter(k => k !== 'vss'));
  const held = Promise.withResolvers(), load = models.assets.model;
  models.assets.model = async (key, path) => {
    if (key === 'fp_vss') await held.promise;
    return load(key, path);
  };
  g.gunModels = models;
  const prepared = [], starts = [];
  g.charTemplate = { prepareBotModels(keys) { prepared.push(...keys.filter(k => models.src[k])); } };
  g.hud.show = () => {};
  g.match.start = key => starts.push(key);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = g.startMatch('tdm');
  await new Promise(setImmediate);
  let ready = false;
  const selection = models.ensure(['vss']).then(() => { ready = true; });
  t.mock.timers.tick(14999);
  await new Promise(setImmediate);
  assert.deepEqual(starts, []);
  t.mock.timers.tick(1);
  await first;
  await g.startMatch('ffa');
  assert.deepEqual(starts, ['tdm', 'ffa']);
  assert.deepEqual(prepared, Bot.modelKeys.filter(k => k !== 'vss'));
  assert(!ready && !models.has(['vss']));
  held.resolve();
  await Promise.all([selection, models.loadRest()]);
  assert(ready && models.has(['vss']));
  assert.equal(calls.filter(k => k === 'fp_vss').length, 1);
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

for (const file of ['manifest.json', 'fp_rifle_anims.json']) {
  test('optional metadata falls back after a stalled 200 response from ' + file, async t => {
    const { models, checkRigs } = await fixture(t);
    const anims = await asset('anims/fp_rifle_anims.json');
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let stalled, complete;
    globalThis.fetch.mock.mockImplementation(async (url, { signal } = {}) => {
      if (!url.endsWith(file)) {
        complete = signal;
        return new Response(url.endsWith('manifest.json') ? manifest : anims);
      }
      stalled = signal;
      return new Response(new ReadableStream({ start(controller) {
        controller.enqueue(Uint8Array.of(123));
        signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
      } }));
    });
    const loading = models.load(priority);
    await new Promise(setImmediate);
    t.mock.timers.tick(4999);
    assert(!stalled.aborted);
    t.mock.timers.tick(1);
    assert(stalled.aborted);
    await loading;
    t.mock.timers.tick(5000);
    assert(!complete.aborted, 'successful request retained a timer');
    assert.equal(!!models.tplAnims, file === 'manifest.json');
    assert.equal(!!models.fp.m4a1, file !== 'manifest.json');
    checkRigs();
  });
}

test('two stalled metadata requests share one five-second wait', { timeout: 10000 }, async t => {
  const fetchAsset = globalThis.fetch;
  const { models, checkRigs } = await fixture(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = [];
  globalThis.fetch.mock.mockImplementation((url, options) => {
    if (!url.endsWith('.json')) return fetchAsset(url, options);
    const { signal } = options;
    pending.push(signal);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const loading = models.load(priority);
  await new Promise(setImmediate);
  assert.equal(pending.length, 2);
  t.mock.timers.tick(5000);
  assert(pending.every(signal => signal.aborted));
  await loading;
  checkRigs();
});

test('failed optional bot models can recover without cold work on respawn', async t => {
  // The selected primary is outside the usual bot roster. All optional bot files fail once.
  const failed = Bot.modelKeys.map(k => 'fp_' + k);
  const { g, models, calls } = await fixture(t, manifest, failed);
  await models.load(['awm', 'p226']);
  const body = k => models.assets.model(k, 'models/characters/' + k + '.glb');
  g.gunModels = models;
  g.charTemplate = new CharacterTemplate(await body('soldier'), models, await body('soldier_tac'));
  g.materials = { applyIndoor() {} };
  g.viewmodel = new ViewModel(g, models);
  g.hud.show = g.hud.banner = g.hud.prompt = g.audio.click = () => {};
  g.settings.loadout = { primary: 'awm', secondary: 'p226', attachments: {} };
  g.buildLoadout();
  g.settings.botCount = 1;
  g.level.spawns = {};
  g.match = new Match(g);
  g.match.pickSpawn = () => ({ pos: g.player.position.clone(), yaw: 0 });
  g.nav = { closest: p => p, addAgent: () => ({ teleport() {} }) };
  t.mock.method(Bot.prototype, 'pickLoadout', function () { this.weapon = new Weapon('vss', {}, this); });
  // Geometry finished after the first shader pass. Only the published
  // fallback can be drawn by the first roster, not its unavailable choices.
  g.pendingPropKeys = [...Bot.modelKeys];
  g.started = false;
  g.paused = true;
  g.renderer.composer = { inputBuffer: {} };
  let compiled = 0, reads = 0;
  const program = { program: {}, isReady: () => true, getUniforms() { reads++; } };
  Object.assign(g.renderer.renderer, {
    extensions: { has: () => true },
    properties: { get: () => ({ currentProgram: program }) },
    getRenderTarget() {}, getActiveCubeFace() {}, getActiveMipmapLevel() {}, setRenderTarget() {},
    compile(root, camera, scene) {
      assert.ok(!g.started && !g.bots.length);
      assert.ok(camera === g.renderer.camera && scene === g.renderer.scene);
      const fallback = root.children[0];
      assert.equal(root.children.length, 1);
      assert.ok(fallback !== models.src.awm && fallback.name === models.src.awm.name);
      compiled++;
      return [fallback.getObjectByProperty('isMesh', true).material];
    },
  });
  await g._prepareRigs();
  const warm = lodStats.n;
  await g.startMatch('tdm');
  g.nav.removeAgent = () => {};
  g.started = false;
  assert.equal(g.startMatch('tdm'), undefined, 'rematch queued another shader pass');
  assert.equal(compiled, 1);
  assert.equal(reads, 1);
  assert.deepEqual(g.pendingPropKeys, []);
  g.paused = false;
  const bot = g.bots[0], fallback = bot.model.weaponObj;
  assert.ok(fallback && bot.weapon.id === 'vss' && !models.has(['vss']));
  assert.equal(lodStats.n, warm);

  // A cancelled selection may finish in play. Never promote its cold model on spawn.
  failed.length = 0;
  g.settings.loadout.primary = 'vss';
  const cancelled = g.applyLoadoutChange();
  g.cancelLoadoutChange();
  assert.equal(await cancelled, false);
  await models.ensure(['vss']);
  g.spawnBot(bot);
  assert.ok(bot.model.weaponObj === fallback);
  assert.equal(lodStats.n, warm);
  g.paused = true;
  assert.ok(await g.applyLoadoutChange());
  const prepared = lodStats.n;
  assert.ok(prepared > warm && bot.model.weaponObj === fallback);
  g.paused = false;
  g.spawnBot(bot);
  assert.ok(bot.model.weaponObj && bot.model.weaponObj !== fallback && bot.weapon.id === 'vss');
  assert.equal(lodStats.n, prepared);
  for (const key of Bot.modelKeys) assert.equal(calls.filter(c => c === 'fp_' + key).length, key === 'vss' ? 2 : 1);
});

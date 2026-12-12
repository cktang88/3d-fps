// node --test tools/perf/arm_loading.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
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
  return { models, arms, calls, checkRigs };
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

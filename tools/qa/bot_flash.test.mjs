import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { lodReady } from '../../src/render/Lod.js';
import { inputFixture } from './input_fixture.mjs';

// Use only triangles rendered by the bot LOD. The full geometry bounds also
// include unused vertices, merged shadow casters and nearby decorative details.
function visibleEnd(wrap) {
  wrap.updateWorldMatrix(true, true);
  const inverse = wrap.matrixWorld.clone().invert();
  const vertices = [];
  wrap.traverseVisible(o => {
    if (!o.isMesh || o.layers.mask !== 1) return;
    const toWrap = inverse.clone().multiply(o.matrixWorld);
    const { index, attributes: { position } } = o.geometry;
    for (let i = 0; i < (index || position).count; i++) {
      const p = new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i);
      vertices.push(p.applyMatrix4(toWrap));
    }
  });
  const z = new Box3().setFromPoints(vertices).min.z;
  // The compact prop has two separate front rings. The lower one emits the effect.
  const yMax = wrap.getObjectByName('Gun_mp5a5') ? 0.1 : Infinity;
  const end = new Box3().setFromPoints(vertices.filter(v => v.z <= z + 0.0015 && v.y < yMax));
  assert(!end.isEmpty());
  return end.getCenter(new Vector3()).setZ(z);
}

test('bot flash follows the visible prop across rotation, streaming and legacy fallback', async () => {
  const ids = Bot.modelKeys.map(k => Object.keys(WEAPONS).find(id => WEAPONS[id].model === k));
  const { g } = await inputFixture(ids);
  await lodReady;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function load(path) {
    const data = await readFile(new URL('../../public/assets/models/' + path + '.glb', import.meta.url));
    return loader.parseAsync(Uint8Array.from(data).buffer, '');
  }
  const models = g.viewmodel.models;
  const legacy = new GunModels({});
  for (const key of Bot.modelKeys) legacy._prepGun(key, models.src[key]);
  const tpl = new CharacterTemplate(await load('characters/soldier'), models);
  const actor = tpl.instance(0);
  const check = weapon => {
    const bot = { weapon };
    actor.attachWeapon(bot);
    const wrap = actor.weaponObj;
    const end = visibleEnd(wrap);
    actor.root.position.set(7, 1.2, -4);
    actor.root.rotation.y += 0.7;
    wrap.rotation.set(-0.3, 0.08, -0.1);
    const flash = actor.muzzleWorld(bot);
    const gap = flash.distanceTo(wrap.localToWorld(end));
    assert(gap < 0.002, weapon.id + ' flash missed the end by ' + gap + ' m');
    wrap.visible = false;
    assert.equal(actor.muzzleWorld(bot), null);
  };
  const first = g.inventory[0];
  tpl.botProps = new Map([['vss', { src: models.src.vss, pose: 'vss' }]]);
  check(first);
  const placeholder = actor.weaponObj.getObjectByName('Gun_vss');
  const original = models.src.vss.getObjectByName('MuzzleSocket').position;
  assert(Math.abs(actor.boreY - (placeholder.position.y + original.y * placeholder.scale.y)) < 1e-6,
    'adjusting the flash changed the animation pose');
  tpl.botProps = null;
  for (const weapon of g.inventory) check(weapon);
  tpl.gunModels = legacy;
  for (const weapon of g.inventory) {
    const key = weapon.stats.model;
    const { scene } = await load('weapons/' + key);
    legacy.src[key] = key === 'shotgun' ? legacy.normaliseShotgun(scene) : scene;
    legacy._prepGun(key, legacy.src[key]);
    check(weapon);
  }
});
